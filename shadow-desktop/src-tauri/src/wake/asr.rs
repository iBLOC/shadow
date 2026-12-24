//! **本地离线判定** —— sherpa-onnx：VAD 切句 ＋ 离线识别。
//!
//! ## 为什么是本地（不许依赖云端）
//!
//! ⚠️ 这一刀的用户口径：**唤醒判定本地完成**，**持续录音不上传**。
//! ⇒ ⇒ 于是这里跑的是**进程内**的 sherpa-onnx（桌面端本来就带着
//! `sherpa` 档 ⇒ ⇒ 二进制里已有这份能力）⇒ ⇒
//! · 录音**不出这台机器**（连回环都不走）；
//! · 不经过大脑的 ASR 路由 ⇒ ⇒ **不会**被"配了云供应商"那条路带走
//!   （那会把这一段音频发到云上 ⇒ ⇒ 与口径直接冲突）。
//!
//! ## 两段权重从哪儿来
//!
//! · **VAD**（silero）—— 切出"人说了话"的片段；
//! · **识别**（SenseVoice）—— 把那一段变成字。
//!
//! ⚠️ 两者都在**本地模型库**里（与大脑那套同一个库）⇒ ⇒ 找不到时
//! **如实报 `WAKE_MODEL_MISSING`** ⇒ ⇒ 界面说「这台机器还没装本地
//! 语音模型」⇒ ⇒ **不许**静默改成"没听到"（那是失败长得像成功）。

use std::path::{Path, PathBuf};

use sherpa_onnx::{
    OfflineModelConfig, OfflineRecognizer, OfflineRecognizerConfig, OfflineSenseVoiceModelConfig,
    SileroVadModelConfig, VadModelConfig, VoiceActivityDetector,
};

use super::core::WakeErrorKind;

/// **识别用的采样率** —— 与采集那一侧逐字相同。
pub const SAMPLE_RATE: i32 = 16_000;

/// **本地识别器** —— VAD ＋ 离线识别（都在进程内）。
pub struct LocalRecognizer {
    vad: VoiceActivityDetector,
    asr: OfflineRecognizer,
}

impl LocalRecognizer {
    /// **把本地识别器造起来** —— 权重不在就**如实报错**。
    pub fn load() -> Result<Self, WakeErrorKind> {
        let root = model_root().ok_or(WakeErrorKind::ModelMissing)?;
        let (asr_model, tokens) = find_asr_model(&root).ok_or(WakeErrorKind::ModelMissing)?;
        let vad_model = find_vad_model(&root).ok_or(WakeErrorKind::ModelMissing)?;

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
        let vad = VoiceActivityDetector::create(&vad_config, 10.0)
            .ok_or(WakeErrorKind::ModelMissing)?;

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
        let asr = OfflineRecognizer::create(&recognizer_config).ok_or(WakeErrorKind::ModelMissing)?;

        // ⚠️ **埋点：本地识别器就位**（权重在不在，这一行说了算）。
        tracing::info!("asr: local recognizer loaded");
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
                "asr: segment transcribed",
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
