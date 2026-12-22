//! Parakeet TDT v3 (combined decoder/joint export). Keep inference off the WebView.
use ort::{session::Session, value::Tensor};
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{
    ipc::{InvokeBody, Request},
    AppHandle, Manager,
};

const FILES: [&str; 3] = [
    "encoder-model.int8.onnx",
    "decoder_joint-model.int8.onnx",
    "vocab.txt",
];
const SIZES: [u64; 3] = [652183999, 18202004, 102132];
const DIGESTS: [&str; 3] = [
    "6139d2fa7e1b086097b277c7149725edbab89cc7c7ae64b23c741be4055aff09",
    "eea7483ee3d1a30375daedc8ed83e3960c91b098812127a0d99d1c8977667a70",
    "ba8e4007c65f4bb4358ffe2ecc13d9ccc7a10351151065242b5c3a943e685742",
];
static IMPORT: Mutex<()> = Mutex::new(());
// Voice and text models never run together. The text module (paused) shares this lock.
pub(crate) static INFERENCE: Mutex<()> = Mutex::new(());
fn directory(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_cache_dir()
        .map_err(|e| e.to_string())?
        .join("parakeet-v3"))
}

#[tauri::command]
pub fn voice_ready(app: AppHandle) -> Result<bool, String> {
    let dir = directory(&app)?;
    Ok(FILES
        .iter()
        .zip(SIZES)
        .all(|(file, size)| dir.join(file).metadata().is_ok_and(|m| m.len() == size)))
}

fn raw(request: &Request<'_>) -> Result<Vec<u8>, String> {
    match request.body() {
        InvokeBody::Raw(data) if data.len() <= 4 * 1024 * 1024 => Ok(data.clone()),
        _ => Err("invalid_voice_data".into()),
    }
}

#[tauri::command]
pub async fn voice_cache(app: AppHandle, request: Request<'_>) -> Result<(), String> {
    let header = |name: &str| {
        request
            .headers()
            .get(name)
            .and_then(|h| h.to_str().ok())
            .and_then(|h| h.parse::<usize>().ok())
            .ok_or("invalid_voice_header")
    };
    let index = header("x-index")?;
    let offset = header("x-offset")?;
    let dir = directory(&app)?;
    let data = raw(&request)?;
    tauri::async_runtime::spawn_blocking(move || {
        write_chunk(&dir, index, offset, &data).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

fn write_chunk(
    dir: &Path,
    index: usize,
    offset: usize,
    data: &[u8],
) -> Result<(), Box<dyn std::error::Error>> {
    use sha2::{Digest, Sha256};
    let _guard = IMPORT.lock().map_err(|_| "voice_cache_lock")?;
    let name = FILES.get(index).ok_or("invalid_voice_file")?;
    fs::create_dir_all(dir)?;
    let tmp = dir.join(format!("{name}.part"));
    let mut file = fs::OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(offset == 0)
        .open(&tmp)?;
    let len = file.metadata()?.len();
    if len != offset as u64 || len + data.len() as u64 > SIZES[index] {
        return Err("invalid_voice_offset".into());
    }
    use std::io::Seek;
    file.seek(std::io::SeekFrom::End(0))?;
    file.write_all(data)?;
    if len + data.len() as u64 == SIZES[index] {
        drop(file);
        let mut digest = Sha256::new();
        std::io::copy(&mut fs::File::open(&tmp)?, &mut digest)?;
        if format!("{:x}", digest.finalize()) != DIGESTS[index] {
            fs::remove_file(tmp)?;
            return Err("incompatible_voice_model".into());
        }
        fs::rename(tmp, dir.join(name))?;
    }
    Ok(())
}

#[tauri::command]
pub async fn voice_decode(app: AppHandle, request: Request<'_>) -> Result<String, String> {
    let dir = directory(&app)?;
    let bytes = raw(&request)?;
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = INFERENCE.lock().map_err(|_| "inference_lock")?;
        #[cfg(all(test, feature = "local-ai"))]
        crate::local_ai::unload_text()?;
        let result = decode(&dir, &bytes).map_err(|e| e.to_string());
        // After dropping the sessions glibc can retain hundreds of MiB in
        // allocator arenas. Return free pages before Qwen can acquire the lock.
        #[cfg(all(target_os = "linux", target_env = "gnu"))]
        unsafe {
            // SAFETY: malloc_trim is thread-safe and takes no pointers.
            libc::malloc_trim(0);
        }
        result
    })
    .await
    .map_err(|e| e.to_string())?
}

fn argmax(values: &[f32]) -> usize {
    values
        .iter()
        .enumerate()
        .max_by(|a, b| a.1.total_cmp(b.1))
        .unwrap()
        .0
}

fn decode(dir: &Path, bytes: &[u8]) -> Result<String, Box<dyn std::error::Error>> {
    const BLANK: usize = 8192;
    let frames = bytes.len() / (128 * 4);
    if !(1..=3000).contains(&frames) || bytes.len() != frames * 128 * 4 {
        return Err("invalid_mel".into());
    }
    let features: Vec<f32> = bytes
        .chunks_exact(4)
        .map(|b| f32::from_le_bytes(b.try_into().unwrap()))
        .collect();
    let vocab = fs::read_to_string(dir.join(FILES[2]))?;
    let tokens: Vec<_> = vocab
        .lines()
        .map(|s| s.rsplit_once(' ').map_or("", |v| v.0))
        .collect();
    if tokens.get(BLANK) != Some(&"<blk>") {
        return Err("invalid_vocabulary".into());
    }
    let mut encoder = Session::builder()?
        .with_intra_threads(2)?
        .commit_from_file(dir.join(FILES[0]))?;
    let output = encoder.run(ort::inputs![
        Tensor::from_array(([1, 128, frames], features))?,
        Tensor::from_array(([1], vec![frames as i64]))?
    ])?;
    let (shape, encoded) = output[0].try_extract_tensor::<f32>()?;
    if shape.len() != 3 || shape[1] != 1024 {
        return Err("invalid_encoder".into());
    }
    let steps = shape[2] as usize;
    let mut decoder = Session::builder()?
        .with_intra_threads(1)?
        .commit_from_file(dir.join(FILES[1]))?;
    let mut prev = BLANK;
    let mut hidden = vec![0f32; 1280];
    let mut cell = hidden.clone();
    let mut text = String::new();
    let (mut t, mut emitted) = (0, 0);
    while t < steps {
        let frame: Vec<_> = (0..1024).map(|d| encoded[d * steps + t]).collect();
        let result = decoder.run(ort::inputs![
            Tensor::from_array(([1, 1024, 1], frame))?,
            Tensor::from_array(([1, 1], vec![prev as i32]))?,
            Tensor::from_array(([1], vec![1i32]))?,
            Tensor::from_array(([2, 1, 640], hidden.clone()))?,
            Tensor::from_array(([2, 1, 640], cell.clone()))?
        ])?;
        let (_, scores) = result[0].try_extract_tensor::<f32>()?;
        if scores.len() != 8198 {
            return Err("invalid_decoder".into());
        }
        let id = argmax(&scores[..=BLANK]);
        let duration = argmax(&scores[BLANK + 1..]);
        if id != BLANK {
            hidden.copy_from_slice(result[2].try_extract_tensor::<f32>()?.1);
            cell.copy_from_slice(result[3].try_extract_tensor::<f32>()?.1);
            prev = id;
            text.push_str(tokens[id]);
            emitted += 1;
        }
        // TDT allows several symbols at one timestamp; bound zero-duration runs.
        if duration > 0 || id == BLANK || emitted >= 10 {
            t += duration.max(1);
            emitted = 0
        }
    }
    Ok(text.replace('▁', " ").trim().to_owned())
}

#[test]
#[ignore = "requires full Parakeet model and 128-band little-endian mel fixtures"]
fn benchmark_parakeet() {
    let dir = PathBuf::from(std::env::var_os("SLOTH_VOICE_DIR").unwrap());
    for file in std::env::split_paths(&std::env::var_os("SLOTH_MEL_FILES").unwrap()) {
        let bytes = fs::read(file).unwrap();
        let start = std::time::Instant::now();
        let result = decode(&dir, &bytes).unwrap();
        println!(
            "decoded {} frames in {:?}: {result}",
            bytes.len() / 512,
            start.elapsed()
        );
        assert!(!result.is_empty());
        std::thread::sleep(std::time::Duration::from_secs(1));
    }
}
