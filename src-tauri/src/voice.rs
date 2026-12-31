use flate2::read::GzDecoder;
use sha2::{Digest, Sha256};
use std::{fs, io::Read, path::Path, sync::Mutex, time::Duration};
use tauri::Manager;
use tinyasr::{Files, Models, Transcription};

const FILES: [(&str, &str); 2] = [
    (
        "en-es-it-pt.tzf.gz",
        "7f2dcfcf16abd076769291aff538afa48ae08697c1ec69b90c7b9896f28b2e20",
    ),
    (
        "silero_vad.onnx.gz",
        "4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13",
    ),
];
static BUSY: Mutex<()> = Mutex::new(());

fn model(dir: &Path, index: usize, download: bool) -> Result<Vec<u8>, String> {
    let (name, hash) = FILES[index];
    let path = dir.join(name);
    let valid = |data: &[u8]| format!("{:x}", Sha256::digest(data)) == hash;
    let bytes = match fs::read(&path) {
        Ok(data) if valid(&data) => data,
        _ if download => {
            let mut data = Vec::new();
            ureq::get(&format!(
                "https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/{name}"
            ))
            .timeout(Duration::from_secs(180))
            .call()
            .map_err(|_| "download")?
            .into_reader()
            .take(35000000)
            .read_to_end(&mut data)
            .map_err(|_| "download")?;
            if !valid(&data) {
                return Err("checksum".into());
            }
            fs::create_dir_all(dir)
                .and_then(|_| fs::write(path, &data))
                .map_err(|_| "storage")?;
            data
        }
        _ => return Err("missing".into()),
    };
    let mut raw = Vec::new();
    GzDecoder::new(&bytes[..])
        .read_to_end(&mut raw)
        .map_err(|_| "gzip")?;
    Ok(raw)
}

#[tauri::command]
pub async fn voice_recognize(
    app: tauri::AppHandle,
    audio: Option<Vec<i16>>,
    lang: String,
    install: bool,
) -> Result<String, String> {
    let dir = app
        .path()
        .app_local_data_dir()
        .map_err(|_| "storage")?
        .join("tinyasr");
    tauri::async_runtime::spawn_blocking(move || {
        if !install && audio.is_none() {
            return Ok(if FILES.iter().all(|(name, _)| dir.join(name).is_file()) {
                "ready".into()
            } else {
                "missing".into()
            });
        }
        let _lock = BUSY.try_lock().map_err(|_| "busy")?;
        let asr = model(&dir, 0, install)?;
        let vad = model(&dir, 1, install)?;
        let mut models = Models::load(Files {
            asr: &asr,
            vad: &vad,
        })
        .map_err(|_| "model")?;
        models.set_threads(2);
        let Some(samples) = audio else {
            return Ok("ready".into());
        };
        if samples.len() > 480000 {
            return Err("length".into());
        }
        let mut decoder = Transcription::new(&models, &lang, 4)?;
        decoder.push(
            &samples
                .iter()
                .map(|x| *x as f32 / 32768.)
                .collect::<Vec<_>>(),
        );
        decoder.finish();
        let mut text = String::new();
        for word in decoder.flatten() {
            if !word.join && !text.is_empty() {
                text.push(' ')
            }
            text.push_str(&word.text)
        }
        Ok(text)
    })
    .await
    .map_err(|_| "worker".to_string())?
}

#[cfg(target_os = "linux")]
static MIC: Mutex<Option<std::time::Instant>> = Mutex::new(None);

#[tauri::command]
pub fn voice_prepare_mic() {
    #[cfg(target_os = "linux")]
    if let Ok(mut granted) = MIC.lock() {
        *granted = Some(std::time::Instant::now())
    }
}

#[cfg(target_os = "linux")]
pub fn take_mic_request() -> bool {
    MIC.lock()
        .ok()
        .and_then(|mut g| g.take())
        .is_some_and(|time| time.elapsed() < Duration::from_secs(5))
}
