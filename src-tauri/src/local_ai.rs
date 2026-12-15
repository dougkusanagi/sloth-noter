use serde::Serialize;
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Emitter, Manager};

pub const DEFAULT_MODEL_FILENAME: &str = "Sloth-Qwen3.5-0.8B-Q4_K_M.gguf";
pub const DEFAULT_MODEL_URL: &str =
    "https://huggingface.co/dougkira/Sloth-Qwen3.5-0.8B-GGUF/resolve/1e8ae550ac5818cdaa6228d8caba62674670168a/Sloth-Qwen3.5-0.8B-Q4_K_M.gguf";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalAiStatus {
    pub supported: bool,
    pub model_id: String,
    pub model_ready: bool,
    pub model_path: String,
    pub model_size_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DownloadProgress {
    downloaded: u64,
    total: u64,
}

fn model_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("app_data_dir: {e}"))?
        .join("models");
    if let Ok(selected) = fs::read_to_string(dir.join("selected-model.txt")) {
        let path = PathBuf::from(selected);
        if path.is_file() {
            return Ok(path);
        }
    }
    let current = dir.join(DEFAULT_MODEL_FILENAME);
    if current.exists() {
        return Ok(current);
    }
    Ok(app
        .path()
        .app_local_data_dir()
        .map_err(|e| format!("app_local_data_dir: {e}"))?
        .join("models")
        .join(DEFAULT_MODEL_FILENAME))
}

#[tauri::command]
pub fn local_ai_status(app: AppHandle) -> Result<LocalAiStatus, String> {
    let path = model_file_path(&app)?;
    let meta = fs::metadata(&path).ok();
    let size = meta.as_ref().map(|m| m.len()).unwrap_or(0);
    let supported = cfg!(all(
        feature = "local-ai",
        not(any(target_os = "android", target_os = "ios"))
    ));
    Ok(LocalAiStatus {
        supported,
        model_id: path
            .file_stem()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned(),
        model_ready: supported && size > 10_000_000,
        model_path: path.to_string_lossy().to_string(),
        model_size_bytes: size,
    })
}

#[cfg(all(
    feature = "local-ai",
    not(any(target_os = "android", target_os = "ios"))
))]
mod embedded {
    use super::*;
    use llama_cpp_2::context::params::LlamaContextParams;
    use llama_cpp_2::llama_backend::LlamaBackend;
    use llama_cpp_2::llama_batch::LlamaBatch;
    use llama_cpp_2::model::params::LlamaModelParams;
    use llama_cpp_2::model::LlamaModel;
    use llama_cpp_2::sampling::LlamaSampler;
    use std::io::{Read, Write};
    use std::num::NonZeroU32;
    use std::sync::{Mutex, OnceLock};

    struct LoadedModel {
        path: PathBuf,
        model: LlamaModel,
        backend: LlamaBackend,
    }

    static ENGINE: OnceLock<Mutex<Option<LoadedModel>>> = OnceLock::new();

    fn engine_slot() -> &'static Mutex<Option<LoadedModel>> {
        ENGINE.get_or_init(|| Mutex::new(None))
    }

    pub(super) fn unload() -> Result<(), String> {
        *engine_slot().lock().map_err(|_| "engine_lock_poisoned")? = None;
        Ok(())
    }

    pub fn download_model(app: &AppHandle) -> Result<LocalAiStatus, String> {
        let dest = app
            .path()
            .app_data_dir()
            .map_err(|e| e.to_string())?
            .join("models")
            .join(DEFAULT_MODEL_FILENAME);
        if let Some(parent) = dest.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("create_dir_all: {e}"))?;
        }
        use sha2::{Digest, Sha256};
        let mut digest = Sha256::new();
        let tmp = dest.with_extension("gguf.part");
        let response = ureq::get(DEFAULT_MODEL_URL)
            .call()
            .map_err(|e| format!("download failed: {e}"))?;
        let total = response
            .header("Content-Length")
            .and_then(|v| v.parse::<u64>().ok())
            .unwrap_or(0);
        let mut reader = response.into_reader();
        let mut file = fs::File::create(&tmp).map_err(|e| format!("create temp file: {e}"))?;
        let mut buf = [0u8; 64 * 1024];
        let mut downloaded: u64 = 0;
        let mut last_emit: u64 = 0;
        loop {
            let n = reader
                .read(&mut buf)
                .map_err(|e| format!("read error: {e}"))?;
            if n == 0 {
                break;
            }
            file.write_all(&buf[..n])
                .map_err(|e| format!("write error: {e}"))?;
            digest.update(&buf[..n]);
            downloaded += n as u64;
            if downloaded - last_emit >= 2 * 1024 * 1024 || (total > 0 && downloaded >= total) {
                last_emit = downloaded;
                let _ = app.emit(
                    "local-ai-download-progress",
                    DownloadProgress { downloaded, total },
                );
            }
        }
        file.flush().map_err(|e| format!("flush error: {e}"))?;
        drop(file);
        if format!("{:x}", digest.finalize())
            != "b13011fcfa77b36041f666a72c5a26c1a3988043e6c0e983c45a71ae578d92e0"
        {
            let _ = fs::remove_file(&tmp);
            return Err("model_checksum_mismatch".into());
        }
        fs::rename(&tmp, &dest).map_err(|e| format!("rename error: {e}"))?;
        local_ai_status(app.clone())
    }

    fn build_prompt(action: &str, text: &str, criterion: &str) -> String {
        let instruction = match action {
            "to-table" => "Converta o texto ou lista abaixo em uma tabela Markdown limpa:",
            "reorder-list" => match criterion {
                "length" => "Reordene a lista abaixo em Markdown do item mais curto ao mais longo, mantendo o formato original:",
                _ => "Reordene a lista abaixo em Markdown por prioridade (#urgente, #prioridade, #segurança, #bug primeiro), mantendo o formato original:",
            },
            "proofread" => "Revise o português e a clareza do texto abaixo preservando toda a formatação Markdown:",
            _ => "Resuma o texto abaixo em uma única frase curta em português do Brasil, em uma só linha, sem tópicos, sem título e sem formatação Markdown:",
        };
        format!(
            "<|im_start|>system\nVocê é o assistente offline do Sloth Note. Responda apenas com o Markdown resultante em português do Brasil, sem explicações.<|im_end|>\n<|im_start|>user\n{instruction}\n\n{text}<|im_end|>\n<|im_start|>assistant\n"
        )
    }

    fn strip_think_block(raw: &str) -> String {
        let trimmed = raw.trim();
        if let Some(rest) = trimmed.strip_prefix("<think>") {
            if let Some(idx) = rest.find("</think>") {
                return rest[idx + "</think>".len()..].trim().to_string();
            }
        }
        trimmed.to_string()
    }

    pub fn generate(
        app: &AppHandle,
        action: &str,
        text: &str,
        criterion: &str,
    ) -> Result<String, String> {
        let path = model_file_path(app)?;
        if !path.exists() {
            return Err("model_not_downloaded".to_string());
        }
        generate_with_model(&path, action, text, criterion)
    }

    pub fn generate_with_model(
        model_path: &std::path::Path,
        action: &str,
        text: &str,
        criterion: &str,
    ) -> Result<String, String> {
        let mut guard = engine_slot()
            .lock()
            .map_err(|_| "engine_lock_poisoned".to_string())?;
        if guard
            .as_ref()
            .is_some_and(|loaded| loaded.path != model_path)
        {
            *guard = None;
        }
        if guard.is_none() {
            let backend = LlamaBackend::init().map_err(|e| format!("llama backend init: {e}"))?;
            let model_params = LlamaModelParams::default();
            #[cfg(feature = "local-ai-vulkan")]
            let model = LlamaModel::load_from_file(
                &backend,
                model_path,
                &LlamaModelParams::default().with_n_gpu_layers(
                    if cfg!(test) && std::env::var_os("SLOTH_BENCH_CPU").is_some() {
                        0
                    } else {
                        1000
                    },
                ),
            )
            .or_else(|_| LlamaModel::load_from_file(&backend, model_path, &model_params));
            #[cfg(not(feature = "local-ai-vulkan"))]
            let model = LlamaModel::load_from_file(&backend, model_path, &model_params);
            let model = model.map_err(|e| format!("load model: {e}"))?;
            *guard = Some(LoadedModel {
                path: model_path.to_path_buf(),
                backend,
                model,
            });
        }
        let loaded = guard.as_ref().unwrap();
        let prompt = build_prompt(action, text, criterion);
        let vocab = loaded.model.vocab();
        let tokens = vocab.tokenize(prompt.as_bytes(), true, true);
        if tokens.len() >= 4096 {
            return Err("input_too_long".into());
        }
        let budget = match action {
            "summarize" => 384,
            _ => (tokens.len() * 2).max(256),
        };
        let max_tokens = budget.min(4096 - tokens.len());
        let ctx_params = LlamaContextParams::default()
            .with_n_ctx(NonZeroU32::new(4096))
            .with_n_batch(4096)
            .with_n_ubatch(128);
        let mut ctx = loaded
            .model
            .new_context(&loaded.backend, ctx_params)
            .map_err(|e| format!("new_context: {e}"))?;

        let mut batch = LlamaBatch::new(tokens.len(), 1);
        let last_index = tokens.len().saturating_sub(1) as i32;
        for (i, token) in tokens.iter().enumerate() {
            let is_last = i as i32 == last_index;
            batch
                .add(*token, i as i32, &[0], is_last)
                .map_err(|e| format!("batch add: {e}"))?;
        }
        ctx.decode(&mut batch)
            .map_err(|e| format!("decode prompt: {e}"))?;

        let mut sampler = LlamaSampler::greedy();

        let mut output_bytes: Vec<u8> = Vec::new();
        let mut n_cur = batch.n_tokens();
        let mut complete = false;
        for _ in 0..max_tokens {
            let token = sampler.sample(&ctx, batch.n_tokens() - 1);
            sampler.accept(token);
            if vocab.is_eog(token) {
                complete = true;
                break;
            }
            let piece = vocab.token_to_piece(token, false, None);
            output_bytes.extend_from_slice(&piece);
            if output_bytes.ends_with(b"<|im_end|>") {
                let new_len = output_bytes.len().saturating_sub(b"<|im_end|>".len());
                output_bytes.truncate(new_len);
                complete = true;
                break;
            }
            batch.clear();
            batch
                .add(token, n_cur, &[0], true)
                .map_err(|e| format!("batch add step: {e}"))?;
            n_cur += 1;
            ctx.decode(&mut batch)
                .map_err(|e| format!("decode step: {e}"))?;
        }
        if !complete {
            return Err("incomplete_response".into());
        }
        Ok(strip_think_block(&String::from_utf8_lossy(&output_bytes)))
    }
}

#[cfg(all(
    test,
    feature = "local-ai",
    not(any(target_os = "android", target_os = "ios"))
))]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::time::Instant;

    #[test]
    #[ignore]
    fn evaluate_gguf() {
        let model = PathBuf::from(std::env::var_os("SLOTH_GGUF").unwrap());
        let input = fs::read_to_string(std::env::var_os("SLOTH_CASES").unwrap()).unwrap();
        for line in input.lines() {
            let case: serde_json::Value = serde_json::from_str(line).unwrap();
            let start = Instant::now();
            let output = embedded::generate_with_model(
                &model,
                case["action"].as_str().unwrap(),
                case["input"].as_str().unwrap(),
                case["criterion"].as_str().unwrap_or("priority"),
            );
            let (output, error) = match output {
                Ok(text) => (text, None),
                Err(reason) if reason == "incomplete_response" => (String::new(), Some(reason)),
                Err(reason) => panic!("{reason}"),
            };
            println!(
                "RESULT {}",
                serde_json::json!({
                    "output": output, "error": error, "seconds": start.elapsed().as_secs_f64()
                })
            );
        }
    }

    #[test]
    #[ignore]
    fn test_qwen_embedded_benchmark() {
        let base = std::env::var("LOCALAPPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(|_| std::env::temp_dir());
        let model_path = base
            .join("dev.slothnote.app")
            .join("models")
            .join(DEFAULT_MODEL_FILENAME);
        if !model_path.exists() {
            if let Some(parent) = model_path.parent() {
                fs::create_dir_all(parent).unwrap();
            }
            println!("Baixando {} ...", DEFAULT_MODEL_URL);
            let t0 = Instant::now();
            let tmp = model_path.with_extension("gguf.part");
            let resp = ureq::get(DEFAULT_MODEL_URL).call().unwrap();
            let mut reader = resp.into_reader();
            let mut file = fs::File::create(&tmp).unwrap();
            let mut buf = [0u8; 64 * 1024];
            let mut total = 0u64;
            loop {
                let n = reader.read(&mut buf).unwrap();
                if n == 0 {
                    break;
                }
                file.write_all(&buf[..n]).unwrap();
                total += n as u64;
            }
            file.flush().unwrap();
            drop(file);
            fs::rename(&tmp, &model_path).unwrap();
            println!(
                "Download concluido: {:.1} MB em {:.1}s",
                total as f64 / 1_048_576.0,
                t0.elapsed().as_secs_f64()
            );
        } else {
            println!("Usando modelo ja baixado em {}", model_path.display());
        }

        let cases = [
            (
                "summarize",
                "priority",
                "# Reunião de produto\n\nDiscutimos o lançamento da versão 1.0 do Sloth Note. O time decidiu priorizar a sincronização criptografada e o modo offline antes de adicionar plugins externos. A Maria vai finalizar os testes no Android até sexta-feira e o João vai revisar o instalador Windows. Ficou combinado também de publicar o guia de migração na segunda.",
            ),
            (
                "proofread",
                "priority",
                "## Ideias pro app\n\nAgent precisa melhorar a velocidade qdo abre notas mt grandes, e tambem corrigir o botao de [[Configurações]] q ta meio torto no celular.",
            ),
            (
                "to-table",
                "priority",
                "- Café: R$ 18,00 (mercado)\n- Internet: R$ 119,90 (fixo)\n- Domínio: R$ 45,00 (anual)\n- Backup nuvem: R$ 29,90 (mensal)",
            ),
            (
                "reorder-list",
                "priority",
                "- [ ] Atualizar cores do tema escuro\n- [ ] Corrigir falha de login no Windows #urgente\n- [ ] Revisar permissões de sincronização #segurança\n- [ ] Limpar logs antigos #bug\n- [ ] Finalizar backup automático #prioridade",
            ),
        ];

        for (action, criterion, input) in cases {
            let start = Instant::now();
            let out = embedded::generate_with_model(&model_path, action, input, criterion)
                .expect("inference failed");
            println!(
                "\n=== ACTION: {action} ({:.2}s) ===",
                start.elapsed().as_secs_f64()
            );
            println!("--- SAIDA ---\n{out}\n-------------");
        }
    }
}

#[tauri::command]
pub async fn local_ai_download_model(app: AppHandle) -> Result<LocalAiStatus, String> {
    #[cfg(all(
        feature = "local-ai",
        not(any(target_os = "android", target_os = "ios"))
    ))]
    {
        tauri::async_runtime::spawn_blocking(move || embedded::download_model(&app))
            .await
            .map_err(|e| format!("join error: {e}"))?
    }
    #[cfg(not(all(
        feature = "local-ai",
        not(any(target_os = "android", target_os = "ios"))
    )))]
    {
        let _ = app;
        Err("local_ai_unsupported".to_string())
    }
}

#[tauri::command]
pub async fn local_ai_generate(
    app: AppHandle,
    action: String,
    text: String,
    criterion: Option<String>,
) -> Result<String, String> {
    #[cfg(all(
        feature = "local-ai",
        not(any(target_os = "android", target_os = "ios"))
    ))]
    {
        let crit = criterion.unwrap_or_else(|| "priority".to_string());
        tauri::async_runtime::spawn_blocking(move || {
            let _guard = INFERENCE.lock().map_err(|_| "inference_lock")?;
            embedded::generate(&app, &action, &text, &crit)
        })
        .await
        .map_err(|e| format!("join error: {e}"))?
    }
    #[cfg(not(all(
        feature = "local-ai",
        not(any(target_os = "android", target_os = "ios"))
    )))]
    {
        let _ = (app, action, text, criterion);
        Err("local_ai_unsupported".to_string())
    }
}

#[tauri::command]
pub async fn local_ai_import_model(app: AppHandle) -> Result<LocalAiStatus, String> {
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        use std::io::Read;
        use tauri_plugin_dialog::DialogExt;
        let Some(file) = app
            .dialog()
            .file()
            .add_filter("GGUF", &["gguf"])
            .blocking_pick_file()
        else {
            return local_ai_status(app);
        };
        let path = file.into_path().map_err(|e| e.to_string())?;
        let mut input = fs::File::open(&path).map_err(|e| e.to_string())?;
        let mut header = [0u8; 4];
        input.read_exact(&mut header).map_err(|e| e.to_string())?;
        if &header != b"GGUF" || input.metadata().map_err(|e| e.to_string())?.len() <= 10_000_000 {
            return Err("GGUF inválido".into());
        }
        let dir = app
            .path()
            .app_data_dir()
            .map_err(|e| e.to_string())?
            .join("models");
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        fs::write(
            dir.join("selected-model.txt"),
            path.to_str().ok_or("Caminho inválido")?,
        )
        .map_err(|e| e.to_string())?;
    }
    local_ai_status(app)
}

#[cfg(desktop)]
pub(crate) static INFERENCE: std::sync::Mutex<()> = std::sync::Mutex::new(());

#[cfg(all(desktop, feature = "local-ai"))]
pub(crate) fn unload_text() -> Result<(), String> {
    embedded::unload()
}
