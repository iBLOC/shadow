//! 原生麦克风录制的命令面 —— **复用** `wake::capture` 的 WASAPI 采集面。
//!
//! ## 为什么存在（2026-12-21 麦克风刀）
//!
//! 语音钮（`voice-button.tsx`）与长对话条（`LongConversationBar.tsx`）的录音
//! 走 webview 的 `getUserMedia({audio})` ⇒ ⇒ 在 wry 0.55.1（tauri 2.11.2 锁定）
//! 下**恒被拒**（PermissionRequested 只答剪贴板）⇒ ⇒ 语音输入整条是死的。
//! ⇒ ⇒ 录音这一段搬**原生**（与相机刀同构：权限闸在原生层不存在）；
//! ⚠️ 采集本体**不重写**——直接复用唤醒那一刀的 `MicrophoneCapture`
//! （COM 初始化／错误分类／WASAPI 共享模式全都现成）⇒ ⇒ 只加：
//! 命令面 ＋ f32→WAV16k 编码 ＋ **电平事件**（长对话条的 VAD「听到」检测
//! 原来吃 WebAudio 分析节点的振幅 ⇒ ⇒ 现在吃 Rust 每 100ms 发的 RMS）。
//!
//! ## 输出形状
//!
//! 16 kHz 单声道 16-bit PCM WAV（base64）—— 与转写共享实现
//! （`voiceTranscribe.ts`）的下游**同一口径**（它本来就把 webm 转成
//! wav16k 再发）⇒ ⇒ ASR 那一侧看到的字节形状不变。

use base64::Engine as _;
use serde::{Deserialize, Serialize};
use std::sync::{atomic::{AtomicBool, Ordering}, Arc, Mutex};
use tauri::Emitter;

use crate::wake::capture::{CaptureSpec, MicrophoneCapture, SAMPLE_RATE};

/// 电平事件的**间隔**（毫秒）—— 长对话条的 VAD 原来吃 WebAudio 分析节点
/// 的实时振幅 ⇒ ⇒ 原生侧按同样的节奏发 RMS，前端检测器一字不改。
const LEVEL_EMIT_INTERVAL_MS: u64 = 100;

/// 单会话状态 —— 同一时刻只许一条录音（两个录音面共用这把锁）。
#[derive(Default)]
pub struct MicState(pub Mutex<Option<MicSession>>);

/// 一条打开的录音会话：采集本体 ＋ 累积缓冲 ＋ 电平发射线程。
/// ⚠️ 采集本体套 `Arc<Mutex<>>` —— 电平线程与停录命令**共享**同一只麦。
pub struct MicSession {
    capture: Arc<Mutex<MicrophoneCapture>>,
    accumulated: Arc<Mutex<Vec<f32>>>,
    emit_stop: Arc<AtomicBool>,
    emitter: Option<std::thread::JoinHandle<()>>,
}

impl Drop for MicSession {
    fn drop(&mut self) {
        self.emit_stop.store(true, Ordering::SeqCst);
        if let Some(h) = self.emitter.take() {
            let _ = h.join();
        }
        if let Ok(mut c) = self.capture.lock() {
            c.stop();
        }
    }
}

/// 录音结果 —— 16 kHz 单声道 16-bit PCM WAV（base64）。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MicRecording {
    pub wav_b64: String,
    pub sample_rate: u32,
    pub seconds: f64,
}

#[derive(Debug, thiserror::Error)]
pub enum MicError {
    #[error("a recording is already in progress")]
    AlreadyRecording,
    #[error("no recording is in progress")]
    NotRecording,
    #[error("microphone capture failed: {0}")]
    CaptureFailed(String),
}

impl MicError {
    /// 稳定错误码（与 camera／wake 同规矩）。
    pub fn code(&self) -> &'static str {
        match self {
            Self::AlreadyRecording => "MIC_ALREADY_RECORDING",
            Self::NotRecording => "MIC_NOT_RECORDING",
            Self::CaptureFailed(_) => "MIC_CAPTURE_FAILED",
        }
    }
}

impl serde::Serialize for MicError {
    fn serialize<S: serde::Serializer>(&self, ser: S) -> Result<S::Ok, S::Error> {
        use serde::ser::SerializeStruct;
        let mut s = ser.serialize_struct("MicError", 2)?;
        s.serialize_field("code", self.code())?;
        s.serialize_field("message", &self.to_string())?;
        s.end()
    }
}

/// **开录** —— `device_id`／`platform_path` 都可空（空＝系统默认麦）。
/// 缓冲上限配 **10 分钟**（推录通常几秒到几十秒；上限只防消费端卡住时
/// 内存无限涨，不用于截断正常录音）。同时起**电平发射线程**（RMS，
/// `mic://level` 事件，100ms 一拍）—— 长对话条的 VAD 吃这个。
#[tauri::command]
pub async fn mic_record_start(
    app: tauri::AppHandle,
    state: tauri::State<'_, MicState>,
    device_id: Option<String>,
    platform_path: Option<String>,
) -> Result<(), MicError> {
    // ⚠️ **占位与开麦分两段** —— MutexGuard 不许横跨 `.await`（非 Send）。
    //    第一段只查「没在录」；开麦完成后**再锁回填**，两段之间若被并发的
    //    另一条命令抢先 ⇒ 照实报 AlreadyRecording（开好的采集由 Drop 收掉）。
    {
        let guard = state.0.lock().unwrap_or_else(|e| e.into_inner());
        if guard.is_some() {
            return Err(MicError::AlreadyRecording);
        }
    }
    let spec = CaptureSpec {
        device_id: device_id.unwrap_or_default(),
        platform_path,
        // 10 分钟 ＝ 16_000 × 600（f32 样本；≈38 MB——上限只防泄漏，不截正常录）
        max_buffered_samples: SAMPLE_RATE as usize * 600,
    };
    // ⚠️ **埋点：采集开始** —— 2026-12-25 语音链诊断发现的缺口：
    // 日志里 mic/wake/asr **零命中** ⇒ ⇒ 「日志沉默」没法当「没跑过」
    // ⇒ ⇒ 这一行把「选了哪台麦」也带出来（`default` ＝ 不点名 ＝ 系统默认）。
    tracing::info!(
        device_id = %spec.device_id,
        platform_path = spec.platform_path.as_deref().unwrap_or(""),
        "mic: capture start requested",
    );
    let capture = tauri::async_runtime::spawn_blocking(move || MicrophoneCapture::open(spec))
        .await
        .map_err(|e| {
            tracing::error!(error = %e, "mic: capture task join failed");
            MicError::CaptureFailed(format!("task join failed: {e}"))
        })?
        .map_err(|e| {
            tracing::error!(error = ?e, "mic: capture open failed");
            MicError::CaptureFailed(format!("{e:?}"))
        })?;
    let capture = Arc::new(Mutex::new(capture));
    tracing::info!("mic: capture started");

    // 电平发射线程：每拍 drain 一段 ⇒ 累积 ＋ RMS ⇒ emit。⇒ ⇒ 长对话条的
    // 「听到」检测在**原生事件**上继续工作（WebAudio 那一路没有流可分析）。
    let accumulated = Arc::new(Mutex::new(Vec::<f32>::new()));
    let emit_stop = Arc::new(AtomicBool::new(false));
    let emitter = {
        let capture = Arc::clone(&capture);
        let accumulated = Arc::clone(&accumulated);
        let emit_stop = Arc::clone(&emit_stop);
        let app = app.clone();
        Some(std::thread::Builder::new().name("shadow-mic-level".into()).spawn(move || {
            while !emit_stop.load(Ordering::SeqCst) {
                std::thread::sleep(std::time::Duration::from_millis(LEVEL_EMIT_INTERVAL_MS));
                let chunk = capture
                    .lock()
                    .unwrap_or_else(|e| e.into_inner())
                    .drain();
                if chunk.is_empty() {
                    let _ = app.emit("mic://level", 0.0f32);
                    continue;
                }
                let sum_sq: f32 = chunk.iter().map(|s| s * s).sum();
                let rms = (sum_sq / chunk.len() as f32).sqrt();
                accumulated
                    .lock()
                    .unwrap_or_else(|e| e.into_inner())
                    .extend_from_slice(&chunk);
                let _ = app.emit("mic://level", rms.clamp(0.0, 1.0));
            }
        }).map_err(|e| MicError::CaptureFailed(format!("level thread failed: {e}")))?)
    };
    let mut guard = state.0.lock().unwrap_or_else(|e| e.into_inner());
    if guard.is_some() {
        // 两段之间被抢 ⇒ 我们的采集由 Drop 收掉（不许叠两条录音）。
        return Err(MicError::AlreadyRecording);
    }
    *guard = Some(MicSession {
        capture,
        accumulated,
        emit_stop,
        emitter,
    });
    Ok(())
}

/// **停录** —— 收电平线程 ⇒ 停采集 ⇒ 并回剩余样本 ⇒ 编 WAV ⇒ base64。
/// 没在录 ⇒ 照实报 `MIC_NOT_RECORDING`。
#[tauri::command]
pub async fn mic_record_stop(
    state: tauri::State<'_, MicState>,
) -> Result<MicRecording, MicError> {
    let session = state
        .0
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .take()
        .ok_or(MicError::NotRecording)?;
    let mut session = session;
    session.emit_stop.store(true, Ordering::SeqCst);
    if let Some(h) = session.emitter.take() {
        let _ = h.join();
    }
    {
        let mut c = session
            .capture
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        c.stop();
    }
    let tail = session
        .capture
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .drain();
    let samples = {
        let mut acc = session
            .accumulated
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        acc.extend_from_slice(&tail);
        std::mem::take(&mut *acc)
    };
    let seconds = samples.len() as f64 / f64::from(SAMPLE_RATE);
    let wav = samples_to_wav16k(&samples);
    // ⚠️ **埋点：采集停止 ＋ 录音字节数** —— 下一格「转写发出去多少」才接得上。
    tracing::info!(
        samples = samples.len(),
        sample_bytes = samples.len() * 4,
        wav_bytes = wav.len(),
        seconds = seconds,
        "mic: capture stopped",
    );
    Ok(MicRecording {
        wav_b64: base64::engine::general_purpose::STANDARD.encode(&wav),
        sample_rate: SAMPLE_RATE,
        seconds: (seconds * 100.0).round() / 100.0,
    })
}

/// f32（−1.0…1.0）→ 16-bit PCM LE，带 44 字节 RIFF/WAVE 头。
/// ⚠️ **纯函数**（不碰平台）⇒ 单测钉头字节与样本值。
pub fn samples_to_wav16k(samples: &[f32]) -> Vec<u8> {
    let data_len = samples.len() * 2;
    let mut out = Vec::with_capacity(44 + data_len);
    out.extend_from_slice(b"RIFF");
    out.extend_from_slice(&((36 + data_len as u32).to_le_bytes()));
    out.extend_from_slice(b"WAVE");
    out.extend_from_slice(b"fmt ");
    out.extend_from_slice(&16u32.to_le_bytes()); // fmt 块长
    out.extend_from_slice(&1u16.to_le_bytes()); // PCM
    out.extend_from_slice(&1u16.to_le_bytes()); // 单声道
    out.extend_from_slice(&SAMPLE_RATE.to_le_bytes());
    out.extend_from_slice(&(SAMPLE_RATE * 2).to_le_bytes()); // 字节率
    out.extend_from_slice(&2u16.to_le_bytes()); // 块对齐
    out.extend_from_slice(&16u16.to_le_bytes()); // 位深
    out.extend_from_slice(b"data");
    out.extend_from_slice(&(data_len as u32).to_le_bytes());
    for s in samples {
        let clamped = s.clamp(-1.0, 1.0);
        out.extend_from_slice(&((clamped * 32767.0) as i16).to_le_bytes());
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wav_header_bytes_and_sample_roundtrip() {
        let samples = [0.0f32, 0.5, -0.5, 1.0];
        let wav = samples_to_wav16k(&samples);
        assert_eq!(wav.len(), 44 + samples.len() * 2);
        assert_eq!(&wav[0..4], b"RIFF");
        assert_eq!(&wav[8..12], b"WAVE");
        assert_eq!(&wav[36..40], b"data");
        assert_eq!(u32::from_le_bytes(wav[4..8].try_into().unwrap()), 36 + 8);
        assert_eq!(u32::from_le_bytes(wav[40..44].try_into().unwrap()), 8);
        // 0.0 ⇒ 0；0.5 ⇒ ≈16383；−0.5 ⇒ ≈−16383（截断向零）；1.0 ⇒ 32767
        assert_eq!(i16::from_le_bytes(wav[44..46].try_into().unwrap()), 0);
        assert_eq!(i16::from_le_bytes(wav[46..48].try_into().unwrap()), 16383);
        assert_eq!(i16::from_le_bytes(wav[48..50].try_into().unwrap()), -16383);
        assert_eq!(i16::from_le_bytes(wav[50..52].try_into().unwrap()), 32767);
    }

    #[test]
    fn wav_clamps_out_of_range() {
        let wav = samples_to_wav16k(&[2.0, -2.0]);
        assert_eq!(i16::from_le_bytes(wav[44..46].try_into().unwrap()), 32767);
        assert_eq!(i16::from_le_bytes(wav[46..48].try_into().unwrap()), -32767);
    }
}
