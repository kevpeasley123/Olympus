//! Private local speech process. No provider or network fallback.
use serde_json::{json, Value};
use std::{path::PathBuf, process::Stdio, sync::Mutex, time::Duration};
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader},
    process::Command,
    sync::oneshot,
};

static ACTIVE: Mutex<Option<(Option<String>, oneshot::Sender<()>)>> = Mutex::new(None);

#[tauri::command]
pub fn cancel_local_speech(request_id: Option<String>) {
    if let Ok(mut active) = ACTIVE.lock() {
        if active.as_ref().is_some_and(|(id, _)| *id != request_id) {
            return;
        }
        if let Some((_, sender)) = active.take() {
            let _ = sender.send(());
        }
    }
}

/// Where the voice runtime is found, first match wins: the environment
/// (`OLYMPUS_VOICE_PYTHON`, `OLYMPUS_VOICE_MODELS`), then `local-voice` in the
/// app data folder, then `.local-voice` in a development checkout. A configured
/// path that no longer exists falls through rather than failing: moving the
/// checkout on November 10 left both the environment and the runtime pointing
/// at a folder that was gone, and speech stopped without saying why.
fn voice_paths(app_data: Option<PathBuf>) -> Result<(PathBuf, PathBuf), String> {
    let dev_root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../.local-voice");
    let roots: Vec<PathBuf> = app_data
        .map(|dir| dir.join("local-voice"))
        .into_iter()
        .chain(cfg!(debug_assertions).then_some(dev_root))
        .collect();
    let find = |key: &str, relative: &str, ok: fn(&PathBuf) -> bool| {
        std::env::var_os(key)
            .map(PathBuf::from)
            .into_iter()
            .chain(roots.iter().map(|root| root.join(relative)))
            .find(ok)
    };
    let python = find("OLYMPUS_VOICE_PYTHON", "runtime/Scripts/python.exe", |p| {
        p.is_file()
    })
    .ok_or("Configure the local Olympus voice Python runtime.")?;
    let models = find("OLYMPUS_VOICE_MODELS", "models", |p| p.is_dir())
        .ok_or("Configure the local Olympus voice model folder.")?;
    Ok((python, models))
}

/// The English Kokoro voices, by accent and gender prefix (`af` American female,
/// `bm` British male). The voices file holds others; these are the ones offered.
pub const VOICES: &[&str] = &[
    "af_heart",
    "af_bella",
    "af_nicole",
    "af_sarah",
    "af_sky",
    "af_nova",
    "af_alloy",
    "af_aoede",
    "af_jessica",
    "af_kore",
    "af_river",
    "am_adam",
    "am_michael",
    "am_eric",
    "am_liam",
    "am_onyx",
    "am_echo",
    "am_fenrir",
    "am_puck",
    "am_santa",
    "bf_emma",
    "bf_isabella",
    "bf_alice",
    "bf_lily",
    "bm_george",
    "bm_lewis",
    "bm_daniel",
    "bm_fable",
];
pub const DEFAULT_VOICE: &str = "af_sarah";

#[tauri::command]
pub async fn local_speech(
    app: tauri::AppHandle,
    kind: String,
    value: String,
    voice: Option<String>,
) -> Result<String, String> {
    use tauri::Manager;
    let voice = voice.unwrap_or_else(|| DEFAULT_VOICE.into());
    if !VOICES.contains(&voice.as_str()) {
        return Err("That local voice is not available.".into());
    }
    let (python, models) = voice_paths(app.path().app_data_dir().ok())?;
    speak_or_transcribe(python, models, kind, value, voice).await
}

async fn speak_or_transcribe(
    python: PathBuf,
    models: PathBuf,
    kind: String,
    value: String,
    voice: String,
) -> Result<String, String> {
    match kind.as_str() {
        "transcribe" if !value.is_empty() && value.len() <= 2_560_000 => {}
        "speak" if !value.trim().is_empty() && value.chars().count() <= 2500 => {}
        _ => return Err("Local speech input is empty or too long.".into()),
    }
    let data = serde_json::to_vec(&json!({"kind":kind,"value":value,"voice":voice}))
        .map_err(|e| e.to_string())?;
    run_worker(python, models, data, None, kind == "speak").await
}

struct BriefStream {
    id: String,
    count: usize,
    send: Box<dyn Fn(Value) -> Result<(), String> + Send + Sync>,
}

fn brief_payload(parts: &[String], voice: &str) -> Result<Vec<u8>, String> {
    if !VOICES.contains(&voice)
        || !(2..=6).contains(&parts.len())
        || parts.iter().any(|part| part.trim().is_empty())
        || parts.iter().map(|part| part.chars().count()).sum::<usize>() + parts.len() - 1 > 2500
    {
        return Err("Invalid local briefing audio request.".into());
    }
    serde_json::to_vec(&json!({"kind":"brief","parts":parts,"voice":voice}))
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn stream_local_brief(
    app: tauri::AppHandle,
    parts: Vec<String>,
    voice: String,
    request_id: String,
    on_part: tauri::ipc::Channel<Value>,
) -> Result<(), String> {
    use tauri::Manager;
    if request_id.is_empty() || request_id.len() > 100 {
        return Err("Invalid speech request identity.".into());
    }
    let data = brief_payload(&parts, &voice)?;
    let (python, models) = voice_paths(app.path().app_data_dir().ok())?;
    let stream = BriefStream {
        id: request_id,
        count: parts.len(),
        send: Box::new(move |part| {
            on_part
                .send(part)
                .map_err(|_| "Speech playback closed.".into())
        }),
    };
    run_worker(python, models, data, Some(stream), true)
        .await
        .map(|_| ())
}

async fn forward_parts(
    reader: impl tokio::io::AsyncRead + Unpin,
    stream: &BriefStream,
) -> Result<(), String> {
    let mut lines = BufReader::new(reader).lines();
    let mut next = 0;
    let mut complete = false;
    while let Some(line) = lines
        .next_line()
        .await
        .map_err(|_| "Local speech stream failed.")?
    {
        let Some(part) = worker_answer(line.as_bytes()) else {
            continue;
        };
        if let Some(error) = part["error"].as_str() {
            return Err(error.into());
        }
        if part["value"] == "complete" {
            complete = true;
            continue;
        }
        if part.get("index").is_none() {
            continue;
        }
        if complete
            || next >= stream.count
            || part["index"].as_u64() != Some(next as u64)
            || !part["audioBase64"]
                .as_str()
                .is_some_and(|clip| clip.starts_with("UklGR") && clip.len() <= 16_000_000)
        {
            return Err("Invalid local speech sequence.".into());
        }
        (stream.send)(part)?;
        next += 1;
    }
    if next != stream.count || !complete {
        return Err("Incomplete local briefing audio.".into());
    }
    Ok(())
}

// At most one unused local synthesizer. It has no text, audio or voice choice.
// Its deadline and cancel handle are independent from active playback and ASR.
struct PreparedVoice {
    key: String,
    python: PathBuf,
    models: PathBuf,
    worker: tokio::process::Child,
}
static PREPARED: Mutex<Option<PreparedVoice>> = Mutex::new(None);
const IDLE_SECONDS: u64 = 90;

fn release_prepared(key: &str) {
    if let Ok(mut slot) = PREPARED.lock() {
        if slot.as_ref().is_some_and(|voice| voice.key == key) {
            slot.take();
        }
    }
}

#[tauri::command]
pub async fn prepare_local_brief_voice(app: tauri::AppHandle, key: String, release: bool) -> Result<(), String> {
    use tauri::Manager;
    if key.is_empty() || key.len() > 100 {
        return Err("Invalid voice preparation key.".into());
    }
    if release {
        release_prepared(&key);
        return Ok(());
    }
    let (python, models) = voice_paths(app.path().app_data_dir().ok())?;
    let mut slot = PREPARED.lock().map_err(|_| "Voice state unavailable")?;
    if slot.is_some() { return Ok(()); }
    let worker = spawn_worker(&python, &models, true)?;
    *slot = Some(PreparedVoice { key: key.clone(), python, models, worker });
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(IDLE_SECONDS)).await;
        release_prepared(&key);
    });
    Ok(())
}

fn spawn_worker(python: &std::path::Path, models: &std::path::Path, preload: bool) -> Result<tokio::process::Child, String> {
    let mut command = Command::new(python);
    command
        .args([
            "-I",
            "-X",
            "utf8",
            "-c",
            include_str!("local_speech.py").trim_start_matches('\u{feff}'),
        ])
        .env("OLYMPUS_VOICE_MODELS", models)
        .env("HF_HUB_OFFLINE", "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    #[cfg(windows)]
    command.creation_flags(0x08000000);
    command.env("OLYMPUS_PRELOAD_TTS", if preload { "1" } else { "0" });
    command.spawn().map_err(|_| "Local speech worker could not start.".into())
}

async fn run_worker(
    python: PathBuf,
    models: PathBuf,
    data: Vec<u8>,
    stream: Option<BriefStream>,
    speaking: bool,
) -> Result<String, String> {
    let (sender, cancel) = oneshot::channel();
    let prepared = if speaking {
        PREPARED.lock().ok().and_then(|mut slot| slot.take())
            .filter(|v| v.python == python && v.models == models)
            .map(|v| v.worker)
            .and_then(|mut child| matches!(child.try_wait(), Ok(None)).then_some(child))
    } else { None };
    let mut child = match prepared {
        Some(worker) => worker,
        _ => spawn_worker(&python, &models, false)?,
    };
    if let Some((_, prior)) = ACTIVE
        .lock()
        .map_err(|_| "Speech state unavailable")?
        .replace((stream.as_ref().map(|s| s.id.clone()), sender))
    {
        let _ = prior.send(());
    }
    let work = async {
        let mut input = child.stdin.take().ok_or("Speech input unavailable")?;
        input
            .write_all(&data)
            .await
            .map_err(|_| "Speech input failed")?;
        drop(input);
        if let Some(stream) = stream {
            let stdout = child
                .stdout
                .take()
                .ok_or("Local speech stream unavailable.")?;
            // Drain stderr in parallel with stdout. Dropping the wait future
            // on cancellation also drops the kill-on-drop process handle.
            let wait = async {
                let result = child
                    .wait_with_output()
                    .await
                    .map_err(|_| "Speech worker failed.".to_string())?;
                if !result.status.success() {
                    return Err(worker_failure(result.status.code(), &result.stderr));
                }
                Ok(())
            };
            tokio::try_join!(forward_parts(stdout, &stream), wait)?;
            return Ok(String::new());
        }
        let output = child
            .wait_with_output()
            .await
            .map_err(|_| "Speech worker failed")?;
        let parsed = worker_answer(&output.stdout)
            .ok_or_else(|| worker_failure(output.status.code(), &output.stderr))?;
        parsed["value"].as_str().map(String::from).ok_or_else(|| {
            parsed["error"]
                .as_str()
                .unwrap_or("Local speech unavailable")
                .to_owned()
        })
    };
    tokio::select! {
        _ = cancel => Err("Local speech cancelled.".into()),
        result = tokio::time::timeout(Duration::from_secs(120),work) => result.map_err(|_|"Local speech timed out.")?,
    }
}

/// The worker's answer: the last stdout line that is a JSON object. A model library
/// may print its own lines first; they are not the answer.
fn worker_answer(stdout: &[u8]) -> Option<Value> {
    String::from_utf8_lossy(stdout)
        .lines()
        .rev()
        .map(str::trim)
        .filter(|line| line.starts_with('{'))
        .find_map(|line| {
            serde_json::from_str::<Value>(line)
                .ok()
                .filter(Value::is_object)
        })
}

/// Why a worker gave no answer, from its exit code and the last lines it wrote to
/// stderr (a Python traceback ends with the exception). Bounded; never the input text.
fn worker_failure(code: Option<i32>, stderr: &[u8]) -> String {
    let text = String::from_utf8_lossy(stderr);
    let tail: Vec<&str> = text
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .collect();
    let tail = tail[tail.len().saturating_sub(2)..].join(" | ");
    let tail: String = tail.chars().take(300).collect();
    match (code, tail.is_empty()) {
        (Some(code), true) => format!("Local speech worker exited with code {code} and no answer."),
        (None, true) => "Local speech worker stopped without an answer.".into(),
        (_, false) => format!("Local speech worker failed: {tail}"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn local_brief_validates_parts_and_completion() {
        assert!(brief_payload(&["One.".into(), "Two.".into()], DEFAULT_VOICE).is_ok());
        assert!(brief_payload(&["".into(), "Two.".into()], DEFAULT_VOICE).is_err());
        assert!(brief_payload(&["One.".into(), "Two.".into()], "unknown").is_err());
        assert!(brief_payload(&["x".repeat(2499), "y".into()], DEFAULT_VOICE).is_err());
        let stream = BriefStream {
            id: "fixture".into(),
            count: 2,
            send: Box::new(|_| Ok(())),
        };
        let first = "{\"index\":0,\"audioBase64\":\"UklGRg==\"}\n";
        let second = "{\"index\":1,\"audioBase64\":\"UklGRg==\"}\n";
        let done = "{\"value\":\"complete\"}\n";
        tauri::async_runtime::block_on(async {
            let complete = format!("library startup\n{first}{second}{done}");
            assert!(forward_parts(complete.as_bytes(), &stream).await.is_ok());
            for bad in [
                format!("{first}{done}"),
                format!("{first}{first}{done}"),
                format!("{second}{first}{done}"),
                format!("{first}{second}"),
                format!("{done}{first}{second}"),
            ] {
                assert!(forward_parts(bad.as_bytes(), &stream).await.is_err());
            }
        });
    }

    #[test]
    #[ignore = "requires installed local voice runtime"]
    fn offline_brief_first_audio() {
        use std::sync::Arc;
        let root = std::env::var_os("APPDATA")
            .map(PathBuf::from)
            .map(|p| p.join("com.projectolympus.commandstation"));
        let (python, models) = voice_paths(root).unwrap();
        let parts = vec![
            "Good morning, sir. I'd take the library up on that six-seat lab for Thursday. They need an answer by noon today.".to_string(),
            "You wanted to see where people get stuck before anyone explains the prototype. In the auditorium, you'd get forty people watching one person try it.".to_string(),
            "In the lab, you could watch six people make their own first attempt. One thought on the garden guide.".to_string(),
            "The volunteers noticed the warning and still picked the only plant we named. What if the problem is the lack of a second choice? That bird study gives us a way to test the idea on one page before we redesign anything.".to_string(),
        ];
        let data = brief_payload(&parts, DEFAULT_VOICE).unwrap();
        let start = std::time::Instant::now();
        let timings = Arc::new(Mutex::new(Vec::new()));
        let observed = timings.clone();
        let stream = BriefStream {
            id: "test-local-brief".into(),
            count: parts.len(),
            send: Box::new(move |part| {
                use base64::{engine::general_purpose::STANDARD, Engine};
                let wav = STANDARD
                    .decode(part["audioBase64"].as_str().unwrap())
                    .unwrap();
                assert_eq!(&wav[..4], b"RIFF");
                let rate = u32::from_le_bytes(wav[24..28].try_into().unwrap());
                observed.lock().unwrap().push((
                    start.elapsed().as_secs_f32(),
                    (wav.len() - 44) as f32 / 2.0 / rate as f32,
                ));
                Ok(())
            }),
        };
        tauri::async_runtime::block_on(run_worker(python, models, data, Some(stream), true)).unwrap();
        let timings = timings.lock().unwrap();
        eprintln!("Clip readiness and duration (seconds): {timings:?}");
        assert_eq!(timings.len(), parts.len());
        assert!(timings[0].0 < timings[parts.len() - 1].0);
    }

    #[test]
    fn the_answer_is_the_last_json_line_and_a_failure_says_why() {
        assert_eq!(
            worker_answer(b"espeak: loaded\r\n{\"value\":\"UklGRg\"}\r\n").unwrap()["value"],
            "UklGRg"
        );
        assert!(worker_answer(b"").is_none() && worker_answer(b"[1,2]\nnot json").is_none());
        assert_eq!(worker_failure(Some(1), b"Traceback (most recent call last):\n  File x\nModuleNotFoundError: No module named 'kokoro_onnx'\n"), "Local speech worker failed: File x | ModuleNotFoundError: No module named 'kokoro_onnx'");
        assert_eq!(
            worker_failure(Some(3), b""),
            "Local speech worker exited with code 3 and no answer."
        );
        assert!(
            worker_failure(None, "x".repeat(900).as_bytes())
                .chars()
                .count()
                < 340
        );
    }

    #[test]
    fn only_offered_voices_are_accepted() {
        assert!(VOICES.contains(&DEFAULT_VOICE) && VOICES.len() == 28);
        assert!(VOICES.iter().all(|voice| voice.len() > 3
            && voice.as_bytes()[2] == b'_'
            && matches!(&voice[..2], "af" | "am" | "bf" | "bm")));
        // The voice lab's list must be exactly this one.
        let offered = include_str!("../../../src/services/voicePreferences.ts");
        assert!(VOICES
            .iter()
            .all(|voice| offered.contains(&format!("\"{voice}\""))));
    }

    #[test]
    fn a_stale_configured_path_falls_through_to_the_app_data_runtime() {
        let data = std::env::temp_dir().join(format!("olympus-voice-{}", std::process::id()));
        let root = data.join("local-voice");
        std::fs::create_dir_all(root.join("runtime/Scripts")).unwrap();
        std::fs::create_dir_all(root.join("models")).unwrap();
        std::fs::write(root.join("runtime/Scripts/python.exe"), "").unwrap();
        std::env::set_var("OLYMPUS_VOICE_PYTHON", data.join("moved-away/python.exe"));
        std::env::set_var("OLYMPUS_VOICE_MODELS", data.join("moved-away/models"));
        let (python, models) = voice_paths(Some(data.clone())).unwrap();
        assert_eq!(
            (python, models),
            (root.join("runtime/Scripts/python.exe"), root.join("models"))
        );
        std::env::remove_var("OLYMPUS_VOICE_PYTHON");
        std::env::remove_var("OLYMPUS_VOICE_MODELS");
        let _ = std::fs::remove_dir_all(&data);
    }
    #[test]
    #[ignore = "requires locally provisioned Whisper and Kokoro models"]
    fn offline_worker_round_trip() {
        use base64::{engine::general_purpose::STANDARD, Engine};
        let rt = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap();
        rt.block_on(async {
            let start = std::time::Instant::now();
            let (python, models) = voice_paths(
                std::env::var_os("APPDATA")
                    .map(|dir| PathBuf::from(dir).join("com.projectolympus.commandstation")),
            )
            .unwrap();
            let result = speak_or_transcribe(
                python.clone(),
                models.clone(),
                "speak".into(),
                "Olympus project review is ready.".into(),
                DEFAULT_VOICE.into(),
            )
            .await
            .unwrap();
            let wav = STANDARD.decode(result).unwrap();
            assert_eq!(&wav[..4], b"RIFF");
            let sample_rate = u32::from_le_bytes(wav[24..28].try_into().unwrap()) as usize;
            let samples: Vec<_> = wav[44..]
                .chunks_exact(2)
                .map(|b| i16::from_le_bytes([b[0], b[1]]))
                .collect();
            let mut resampled = Vec::new();
            for i in 0..samples.len() * 16000 / sample_rate {
                resampled.extend_from_slice(&samples[i * sample_rate / 16000].to_le_bytes());
            }
            let synthesis = start.elapsed();
            let transcript = speak_or_transcribe(
                python,
                models,
                "transcribe".into(),
                STANDARD.encode(resampled),
                DEFAULT_VOICE.into(),
            )
            .await
            .unwrap();
            println!(
                "Local synthesis {:?}; whole round trip {:?}; transcript {}",
                synthesis,
                start.elapsed(),
                transcript
            );
            assert!(transcript
                .to_lowercase()
                .contains("project review is ready"));
        });
    }
}
