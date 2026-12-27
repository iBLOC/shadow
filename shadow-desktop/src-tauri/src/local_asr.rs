//! **本机离线识别** —— sherpa-onnx：VAD 切句 ＋ 离线识别（SenseVoice）。
//!
//! ## 为什么从 `wake/` 搬到 crate 根（2026-12-28 桌面语音输入那一刀）
//!
//! ⚠️ 这一份**原来**住在 `wake/asr.rs` ⇒ ⇒ **只有唤醒那条腿**用得上
//! ⇒ ⇒ 聊天语音输入那条腿（`POST /api/encephalon/voice/transcribe`）
//! **够不着**它 ⇒ ⇒ 桌面端明明**已经把这份能力编进二进制**
//! （`sherpa-onnx` 是**直接依赖**，`Cargo.toml` 的 `[dependencies]` 一节）
//! ⇒ ⇒ 却只能眼巴巴看着大脑回
//! `NoRegisteredModel: register at least one ASR model`
//! ⇒ ⇒ 而权重**明明在盘上**（`~/.neuron/models/asr/sensevoice-small/`）
//! ⇒ ⇒ **「失败长得像成功」那一族的近亲**。
//!
//! ⇒ ⇒ 搬上来 ⇒ ⇒ **唤醒那条腿与语音输入那条腿共用同一份实现、同一份
//! 权重、同一个进程内识别器** ⇒ ⇒ **不是「第二份真相源」，是同一份
//! 真相的两个出口**。
//!
//! ## 为什么是本地（不许依赖云端）
//!
//! ⚠️ 用户口径：**唤醒判定本地完成**、**持续录音不上传** ⇒ ⇒ 这里跑的是
//! **进程内**的 sherpa-onnx（桌面端本来就带着 `sherpa` 档 ⇒ ⇒ 二进制里
//! 已有这份能力）⇒ ⇒
//! · 录音**不出这台机器**（连回环都不走）；
//! · 不经过大脑的 ASR 路由 ⇒ ⇒ **不会**被「配了云供应商」那条路带走
//!   （那会把这一段音频发到云上 ⇒ ⇒ 与口径直接冲突）。
//!
//! ## 两段权重从哪儿来
//!
//! · **VAD**（silero）—— 切出「人说了话」的片段；
//! · **识别**（SenseVoice）—— 把那一段变成字。
//!
//! ⚠️ 两者都在**本地模型库**里（与大脑那套同一个库）⇒ ⇒ 找不到时
//! **如实报 `VOICE_MODEL_MISSING`** ⇒ ⇒ 界面说「这台机器还没装本地
//! 语音模型」⇒ ⇒ **不许**静默改成「没听到」（那是失败长得像成功）。
//!
//! ## 权重**不打包**
//!
//! ⚠️ SenseVoice 那份权重有几百 MB ⇒ ⇒ 不塞进安装包 ⇒ ⇒ 走**模型管理页**
//! 下载（与大脑那套同一个库）⇒ ⇒ 这里只**找**，找不到就报缺。

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};

use serde::Serialize;
use sherpa_onnx::{
    OfflineModelConfig, OfflineRecognizer, OfflineRecognizerConfig, OfflineSenseVoiceModelConfig,
    SileroVadModelConfig, VadModelConfig, VoiceActivityDetector,
};

/// **识别用的采样率** —— 与采集那一侧逐字相同。
pub const SAMPLE_RATE: i32 = 16_000;

/// **识别器的名字** —— 回给前端，让「哪条腿出的字」可核对。
pub const ENGINE_ID: &str = "sherpa-sensevoice";

/// **本机识别的失败族** —— 每一族一个**稳定错误码**（前端按码说真话）。
#[derive(Debug, Clone, thiserror::Error)]
pub enum LocalAsrError {
    /// **权重不在盘上** —— 「这台机器还没装本地语音模型」。
    ///
    /// ⚠️ 这是**配置缺口**，不是「没听到声音」⇒ ⇒ 两件事不许混成一句。
    #[error("local speech model is missing: {0}")]
    ModelMissing(String),
    /// **音频不是能认的形状** —— 不是 16 kHz 单声道 16-bit PCM WAV。
    #[error("audio is not a 16 kHz mono 16-bit PCM WAV: {0}")]
    WavInvalid(String),
    /// **识别这一段时炸了**。
    #[error("local recognition failed: {0}")]
    AsrFailed(String),
}

impl LocalAsrError {
    /// **稳定错误码**（前端按码分族 ⇒ ⇒ 界面那句人才说得准）。
    pub fn code(&self) -> &'static str {
        match self {
            Self::ModelMissing(_) => "VOICE_MODEL_MISSING",
            Self::WavInvalid(_) => "VOICE_WAV_INVALID",
            Self::AsrFailed(_) => "VOICE_ASR_FAILED",
        }
    }
}

impl Serialize for LocalAsrError {
    fn serialize<S: serde::Serializer>(&self, ser: S) -> Result<S::Ok, S::Error> {
        use serde::ser::SerializeStruct;
        let mut s = ser.serialize_struct("LocalAsrError", 2)?;
        s.serialize_field("code", self.code())?;
        s.serialize_field("message", &self.to_string())?;
        s.end()
    }
}

/// **本地识别器** —— VAD ＋ 离线识别（都在进程内）。
pub struct LocalRecognizer {
    vad: VoiceActivityDetector,
    asr: OfflineRecognizer,
}

impl LocalRecognizer {
    /// **把本地识别器造起来** —— 权重不在就**如实报错**。
    pub fn load() -> Result<Self, LocalAsrError> {
        let root = model_root().ok_or_else(|| {
            LocalAsrError::ModelMissing(
                "no local model library (looked at SHADOW_WAKE_MODEL_ROOT, the app data dir, and ~/.neuron/models)"
                    .to_string(),
            )
        })?;
        let (asr_model, tokens) = find_asr_model(&root).ok_or_else(|| {
            LocalAsrError::ModelMissing(format!(
                "no ASR weights under {}/asr (need model.onnx + tokens.txt)",
                root.display()
            ))
        })?;
        let vad_model = find_vad_model(&root).ok_or_else(|| {
            LocalAsrError::ModelMissing(format!(
                "no VAD weights under {}/vad (need silero_vad.onnx)",
                root.display()
            ))
        })?;

        let vad_config = VadModelConfig {
            silero_vad: SileroVadModelConfig {
                model: Some(vad_model.to_string_lossy().to_string()),
                ..Default::default()
            },
            sample_rate: SAMPLE_RATE,
            // ⚠️ **线程数压到 1** —— 唤醒是后台常驻的 ⇒ ⇒ 不许跟主线程
            // 抢核（机器常常还开着别的推理）。
            num_threads: 1,
            ..Default::default()
        };
        let vad = VoiceActivityDetector::create(&vad_config, 10.0).ok_or_else(|| {
            LocalAsrError::ModelMissing(format!(
                "the VAD weights at {} could not be loaded",
                vad_model.display()
            ))
        })?;

        let recognizer_config = OfflineRecognizerConfig {
            model_config: OfflineModelConfig {
                sense_voice: OfflineSenseVoiceModelConfig {
                    model: Some(asr_model.to_string_lossy().to_string()),
                    language: Some("zh".to_string()),
                    use_itn: true,
                },
                tokens: Some(tokens.to_string_lossy().to_string()),
                num_threads: 1,
                ..Default::default()
            },
            ..Default::default()
        };
        let asr = OfflineRecognizer::create(&recognizer_config).ok_or_else(|| {
            LocalAsrError::ModelMissing(format!(
                "the ASR weights at {} could not be loaded",
                asr_model.display()
            ))
        })?;

        // ⚠️ **埋点：本地识别器就位**（权重在不在，这一行说了算）。
        tracing::info!("local_asr: recognizer loaded");
        Ok(Self { vad, asr })
    }

    /// **喂一段样本进去** —— 吐出这一段里说出的字（可能零句，也可能多句）。
    pub fn transcribe(&self, samples: &[f32]) -> Vec<String> {
        if samples.is_empty() {
            return Vec::new();
        }
        self.vad.accept_waveform(samples);
        let mut out: Vec<String> = Vec::new();
        while let Some(segment) = self.vad.front() {
            let chunk = segment.samples().to_vec();
            self.vad.pop();
            if chunk.is_empty() {
                continue;
            }
            let chunk_started = std::time::Instant::now();
            let text = self.recognize(&chunk);
            let text = text.trim();
            // ⚠️ **埋点：出词与耗时** —— 诊断那一刀发现的缺口（asr 零命中）。
            tracing::info!(
                samples = chunk.len(),
                bytes = chunk.len() * 4,
                elapsed_ms = chunk_started.elapsed().as_millis() as u64,
                text = %text,
                "local_asr: segment transcribed",
            );
            if !text.is_empty() {
                out.push(text.to_string());
            }
        }
        out
    }

    /// **一段样本 ⇒ 一句话**（离线识别）。
    fn recognize(&self, samples: &[f32]) -> String {
        let stream = self.asr.create_stream();
        stream.accept_waveform(SAMPLE_RATE, samples);
        self.asr.decode(&stream);
        stream
            .get_result()
            .map(|r| r.text)
            .unwrap_or_default()
    }
}

/// **进程内共享的那一个识别器** —— 唤醒那条腿与语音输入那条腿**共用**。
///
/// ⚠️ **为什么共享**：SenseVoice 那份权重加载要几百毫秒 ⇒ ⇒ 每条腿各装
/// 一份 ⇒ ⇒ 同一台机器上**两份同样的权重**（内存翻倍）⇒ ⇒ 而且两份
/// **可能不是同一份文件**（用户中途换了模型）⇒ ⇒ 那就是「双份真相源」。
/// ⇒ ⇒ 这里只装**一份**，装好之后一直留着。
///
/// ⚠️ **失败不缓存**：权重是**后下载**的 ⇒ ⇒ 第一次「没装」不许被记住
/// ⇒ ⇒ 下一次调用要能重新试 ⇒ ⇒ 只有**成功**才进缓存。
static RECOGNIZER: OnceLock<Mutex<Option<Arc<LocalRecognizer>>>> = OnceLock::new();

fn recognizer_cache() -> &'static Mutex<Option<Arc<LocalRecognizer>>> {
    RECOGNIZER.get_or_init(|| Mutex::new(None))
}

/// **取那个进程内共享的识别器** —— 没有就装一个（装好了就一直用）。
///
/// ⚠️ **锁横跨装载** —— 两个调用方同时来 ⇒ ⇒ 第二个等第一个装完 ⇒ ⇒
/// **只装一次** ⇒ ⇒ 不会有两个进程内实例。
pub fn shared_recognizer() -> Result<Arc<LocalRecognizer>, LocalAsrError> {
    let mut guard = recognizer_cache().lock().unwrap_or_else(|e| e.into_inner());
    if let Some(existing) = guard.as_ref() {
        return Ok(Arc::clone(existing));
    }
    let loaded = Arc::new(LocalRecognizer::load()?);
    *guard = Some(Arc::clone(&loaded));
    Ok(loaded)
}

/// **本地模型库在哪** —— 三处候选，按顺序找。
///
/// ⚠️ **不许**把模型**打包进安装包** —— 权重由模型管理页下载
/// （与大脑那套同一个库）⇒ ⇒ 这里只**找**，找不到就报缺。
fn model_root() -> Option<PathBuf> {
    // ❶ 显式指定（测试／便携部署）。
    if let Ok(explicit) = std::env::var("SHADOW_WAKE_MODEL_ROOT") {
        let path = PathBuf::from(explicit);
        if path.is_dir() {
            return Some(path);
        }
    }
    // ❷ 桌面端自己的数据根（装在便携目录时模型也可能在这儿）。
    let data_models = crate::data_root::user_data_dir().join("models");
    if data_models.is_dir() {
        return Some(data_models);
    }
    // ❸ 大脑那套模型库（本机默认在这儿）。
    home_dir()
        .map(|home| home.join(".neuron").join("models"))
        .filter(|p| p.is_dir())
}

/// **用户主目录**。
fn home_dir() -> Option<PathBuf> {
    std::env::var("USERPROFILE")
        .ok()
        .or_else(|| std::env::var("HOME").ok())
        .map(PathBuf::from)
}

/// **找识别模型**（`model.onnx` ＋ `tokens.txt`）。
///
/// ⚠️ **优先 SenseVoice** —— 中文那一档 ⇒ ⇒ 唤醒名多半是中文
/// ⇒ ⇒ 认得准比什么都重要。
fn find_asr_model(root: &Path) -> Option<(PathBuf, PathBuf)> {
    let asr_dir = root.join("asr");
    let mut fallback: Option<(PathBuf, PathBuf)> = None;
    let entries = std::fs::read_dir(&asr_dir).ok()?;
    for entry in entries.flatten() {
        let dir = entry.path();
        if !dir.is_dir() {
            continue;
        }
        let tokens = dir.join("tokens.txt");
        if !tokens.is_file() {
            continue;
        }
        let model = ["model.onnx", "model.int8.onnx"]
            .iter()
            .map(|n| dir.join(n))
            .find(|p| p.is_file());
        let Some(model) = model else {
            continue;
        };
        let name = dir
            .file_name()
            .map(|n| n.to_string_lossy().to_lowercase())
            .unwrap_or_default();
        if name.contains("sensevoice") {
            return Some((model, tokens));
        }
        fallback.get_or_insert((model, tokens));
    }
    fallback
}

/// **找 VAD 权重**（silero）。
fn find_vad_model(root: &Path) -> Option<PathBuf> {
    let vad_dir = root.join("vad");
    // ❶ 标准布局：`vad/silero-vad/silero_vad.onnx`。
    let standard = vad_dir.join("silero-vad").join("silero_vad.onnx");
    if standard.is_file() {
        return Some(standard);
    }
    // ❷ 扫一遍别的布局。
    for entry in std::fs::read_dir(&vad_dir).ok()?.flatten() {
        let dir = entry.path();
        if !dir.is_dir() {
            continue;
        }
        for name in ["silero_vad.onnx", "model.onnx"] {
            let candidate = dir.join(name);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    None
}

// ── WAV 解码 ────────────────────────────────────────────────────────────
//
// ⚠️ **为什么自己解**：采集那一侧（`mic.rs::samples_to_wav16k`）产出的
// 就是 16 kHz 单声道 16-bit PCM WAV ⇒ ⇒ 原样送回来 ⇒ ⇒ **不需要**任何
// 重采样／降混声 ⇒ ⇒ 也就不需要浏览器那趟 WebAudio 往返（它会**再解一遍
// 再编一遍**，而且在打包形态下可能直接失败）。
//
// ⚠️ **为什么严格**：采样率不是 16 kHz 还要硬喂给 sherpa ⇒ ⇒ 出的是
// 「快进／慢放」的胡话 ⇒ ⇒ **失败长得像成功** ⇒ ⇒ 不对就**明确报错**。

/// **16-bit PCM WAV ⇒ f32 样本**（只认 16 kHz 单声道）。
///
/// ⚠️ **纯函数**（不碰平台、不碰权重）⇒ ⇒ 单测能钉住。
pub fn wav_pcm16_mono_to_samples(wav: &[u8]) -> Result<Vec<f32>, LocalAsrError> {
    if wav.len() < 12 {
        return Err(LocalAsrError::WavInvalid("shorter than a WAV header".into()));
    }
    if &wav[0..4] != b"RIFF" || &wav[8..12] != b"WAVE" {
        return Err(LocalAsrError::WavInvalid(
            "missing RIFF/WAVE header".into(),
        ));
    }

    let mut fmt: Option<(u16, u32, u16)> = None; // (声道数, 采样率, 位深)
    let mut data: Option<&[u8]> = None;

    // ⚠️ **按块走**（不许假设 44 字节头）⇒ ⇒ 别的录法（WAVEFORMATEXTENSIBLE
    // 之类的）也能被认出来，而不是「看起来像 WAV 就当它是」。
    let mut cursor = 12usize;
    while cursor + 8 <= wav.len() {
        let id = &wav[cursor..cursor + 4];
        let size = u32::from_le_bytes(wav[cursor + 4..cursor + 8].try_into().unwrap()) as usize;
        let body_start = cursor + 8;
        let body_end = body_start.saturating_add(size);
        if body_end > wav.len() {
            return Err(LocalAsrError::WavInvalid("a chunk runs past the end".into()));
        }
        let body = &wav[body_start..body_end];
        if id == b"fmt " {
            if body.len() < 16 {
                return Err(LocalAsrError::WavInvalid("the fmt chunk is too short".into()));
            }
            let format = u16::from_le_bytes(body[0..2].try_into().unwrap());
            if format != 1 {
                return Err(LocalAsrError::WavInvalid(format!(
                    "audio format {format} is not PCM"
                )));
            }
            let channels = u16::from_le_bytes(body[2..4].try_into().unwrap());
            let sample_rate = u32::from_le_bytes(body[4..8].try_into().unwrap());
            let bits = u16::from_le_bytes(body[14..16].try_into().unwrap());
            fmt = Some((channels, sample_rate, bits));
        } else if id == b"data" {
            data = Some(body);
        }
        // ⚠️ **块长是奇数 ⇒ 有一个补齐字节** ⇒ ⇒ 游标要跳过它。
        cursor = body_end + (size % 2);
    }

    let (channels, sample_rate, bits) = fmt.ok_or_else(|| {
        LocalAsrError::WavInvalid("no fmt chunk (this is not a WAV file)".into())
    })?;
    if channels != 1 {
        return Err(LocalAsrError::WavInvalid(format!(
            "{channels} channels (only mono is accepted)"
        )));
    }
    if sample_rate != SAMPLE_RATE as u32 {
        return Err(LocalAsrError::WavInvalid(format!(
            "{sample_rate} Hz (only {SAMPLE_RATE} Hz is accepted)"
        )));
    }
    if bits != 16 {
        return Err(LocalAsrError::WavInvalid(format!(
            "{bits} bits per sample (only 16 is accepted)"
        )));
    }

    let bytes = data.ok_or_else(|| LocalAsrError::WavInvalid("no data chunk".into()))?;
    if bytes.len() % 2 != 0 {
        return Err(LocalAsrError::WavInvalid(
            "the data chunk is not a whole number of 16-bit samples".into(),
        ));
    }
    let mut samples = Vec::with_capacity(bytes.len() / 2);
    for pair in bytes.chunks_exact(2) {
        samples.push(i16::from_le_bytes([pair[0], pair[1]]) as f32 / 32768.0);
    }
    Ok(samples)
}

/// **一段 WAV 字节 ⇒ 若干句话**（进程内，离线）。
///
/// ⚠️ **这一格是「本机腿」的入口** —— 权重不在 ⇒ ⇒ 如实报缺；音频不对
/// ⇒ ⇒ 如实报形状；都对了 ⇒ ⇒ 出字。
pub fn transcribe_wav_bytes(wav: &[u8]) -> Result<Vec<String>, LocalAsrError> {
    let samples = wav_pcm16_mono_to_samples(wav)?;
    if samples.is_empty() {
        return Ok(Vec::new());
    }
    let recognizer = shared_recognizer()?;
    Ok(recognizer.transcribe(&samples))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// **最小 WAV**（44 字节头 ＋ 样本）—— 与 `mic.rs` 那份编码器同形。
    fn wav(sample_rate: u32, channels: u16, bits: u16, samples: &[i16]) -> Vec<u8> {
        let data_len = samples.len() * 2;
        let mut out = Vec::new();
        out.extend_from_slice(b"RIFF");
        out.extend_from_slice(&((36 + data_len as u32).to_le_bytes()));
        out.extend_from_slice(b"WAVE");
        out.extend_from_slice(b"fmt ");
        out.extend_from_slice(&16u32.to_le_bytes());
        out.extend_from_slice(&1u16.to_le_bytes());
        out.extend_from_slice(&channels.to_le_bytes());
        out.extend_from_slice(&sample_rate.to_le_bytes());
        out.extend_from_slice(&((sample_rate * 2) as u32).to_le_bytes());
        out.extend_from_slice(&2u16.to_le_bytes());
        out.extend_from_slice(&bits.to_le_bytes());
        out.extend_from_slice(b"data");
        out.extend_from_slice(&(data_len as u32).to_le_bytes());
        for s in samples {
            out.extend_from_slice(&s.to_le_bytes());
        }
        out
    }

    #[test]
    fn a_16k_mono_pcm16_wav_decodes_to_samples() {
        let bytes = wav(16_000, 1, 16, &[0, 16384, -16384]);
        let samples = wav_pcm16_mono_to_samples(&bytes).expect("must decode");
        assert_eq!(samples.len(), 3);
        assert!((samples[0] - 0.0).abs() < 1e-6);
        assert!((samples[1] - 0.5).abs() < 1e-4);
        assert!((samples[2] + 0.5).abs() < 1e-4);
    }

    #[test]
    fn the_wrong_sample_rate_is_refused_not_guessed() {
        // ⚠️ 48 kHz 硬喂给 16 kHz 的引擎 ⇒ ⇒ 会出「快进」的胡话
        // ⇒ ⇒ 失败长得像成功 ⇒ ⇒ 必须明确报错。
        let bytes = wav(48_000, 1, 16, &[0, 100]);
        let err = wav_pcm16_mono_to_samples(&bytes).expect_err("must refuse");
        assert_eq!(err.code(), "VOICE_WAV_INVALID");
        assert!(err.to_string().contains("48000 Hz"), "{err}");
    }

    #[test]
    fn stereo_and_8bit_are_refused() {
        let stereo = wav(16_000, 2, 16, &[0, 100]);
        assert_eq!(
            wav_pcm16_mono_to_samples(&stereo).expect_err("must refuse").code(),
            "VOICE_WAV_INVALID"
        );
        let eight_bit = wav(16_000, 1, 8, &[0, 100]);
        assert_eq!(
            wav_pcm16_mono_to_samples(&eight_bit).expect_err("must refuse").code(),
            "VOICE_WAV_INVALID"
        );
    }

    #[test]
    fn a_non_wav_is_refused() {
        let err = wav_pcm16_mono_to_samples(b"not a wav at all").expect_err("must refuse");
        assert_eq!(err.code(), "VOICE_WAV_INVALID");
    }

    /// **44 字节标准头里 `data` 块长的位置**（块头在 36、块长在 40）。
    const DATA_SIZE_AT: usize = 40;

    /// **改 `data` 块的块长** —— ⚠️ **不许拿「倒数第几字节」去乱改**
    /// （上一版就是在这儿改错了位置 ⇒ ⇒ 改坏的是**样本**不是**块长**
    /// ⇒ ⇒ 判据自己测的不是它声明的那一格 ⇒ ⇒ **判据骗自己**）。
    fn set_data_size(wav: &mut [u8], size: u32) {
        assert_eq!(&wav[36..40], b"data", "the fixture must be a canonical WAV");
        wav[DATA_SIZE_AT..DATA_SIZE_AT + 4].copy_from_slice(&size.to_le_bytes());
    }

    #[test]
    fn a_wav_without_a_data_chunk_is_refused() {
        // ⚠️ **「没有 data 块」**（**不是**「data 块长为 0」）⇒ ⇒ 那不是 WAV。
        let mut bytes = wav(16_000, 1, 16, &[0]);
        bytes.truncate(36); // 砍掉 data 块头 ⇒ ⇒ 只剩 fmt 块
        let err = wav_pcm16_mono_to_samples(&bytes).expect_err("must refuse");
        assert_eq!(err.code(), "VOICE_WAV_INVALID");
        assert!(err.to_string().contains("no data chunk"), "{err}");
    }

    #[test]
    fn an_empty_data_chunk_is_not_an_error() {
        // ⚠️ **「用户刚点就停」那一格** —— 录到 0 个样本是**常态**，不是文件损坏
        // ⇒ ⇒ 解出 0 个样本、**不报错** ⇒ ⇒ 上层照实报「没听到声音」
        // ⇒ ⇒ 若把它判成「文件无效」⇒ ⇒ 用户会看到「语音文件无效」⇒ ⇒ 假错。
        let mut bytes = wav(16_000, 1, 16, &[0]);
        set_data_size(&mut bytes, 0);
        let samples = wav_pcm16_mono_to_samples(&bytes)
            .expect("an empty recording is not a broken file");
        assert!(samples.is_empty());
    }

    #[test]
    fn a_chunk_that_runs_past_the_end_is_refused() {
        let mut bytes = wav(16_000, 1, 16, &[0, 1]);
        set_data_size(&mut bytes, 0xFFFF_FFFF);
        let err = wav_pcm16_mono_to_samples(&bytes).expect_err("must refuse");
        assert_eq!(err.code(), "VOICE_WAV_INVALID");
        assert!(err.to_string().contains("runs past the end"), "{err}");
    }

    #[test]
    fn the_error_codes_are_stable() {
        assert_eq!(
            LocalAsrError::ModelMissing("x".into()).code(),
            "VOICE_MODEL_MISSING"
        );
        assert_eq!(
            LocalAsrError::WavInvalid("x".into()).code(),
            "VOICE_WAV_INVALID"
        );
        assert_eq!(LocalAsrError::AsrFailed("x".into()).code(), "VOICE_ASR_FAILED");
    }
}
