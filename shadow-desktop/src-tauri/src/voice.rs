//! **桌面端语音输入的「本机腿」** —— 进程内 sherpa-onnx（SenseVoice ＋ Silero VAD）。
//!
//! ## 这一格为什么存在（2026-12-28 桌面语音输入那一刀）
//!
//! ⚠️ 桌面端的语音输入**从来不是自己识别**的 ⇒ ⇒ 它是**大脑那一面**的
//! 薄客户端（`lib/voiceTranscribe.ts` ⇒ `POST /api/encephalon/voice/
//! transcribe`）⇒ ⇒ 而大脑那条解析序的**最后一条**（按语种挑）**只看
//! 注册表**，**不扫盘** ⇒ ⇒ 「权重明明在盘上、模型也下载好了」却回
//! `NoRegisteredModel: register at least one ASR model`
//! ⇒ ⇒ **失败长得像成功**那一族的近亲。
//!
//! ⇒ ⇒ 这一条命令把**已经在二进制里**的那份进程内识别能力
//! （`sherpa-onnx` 是直接依赖；识别器住在 `crate::local_asr`）
//! **接到聊天语音输入那条腿上** ⇒ ⇒
//! · 录音**不出这台机器**；
//! · 不依赖「大脑注册表里有一枚引擎」；
//! · 权重没装 ⇒ ⇒ **明确报 `VOICE_MODEL_MISSING`**（配置缺口）
//!   ⇒ ⇒ 界面给「去下载本地模型」那个**真出口**。
//!
//! ## 与大脑那条腿的关系
//!
//! ⚠️ **本机腿与大脑的本地腿是同一份模型**（同一个模型库、同一个引擎
//! 家族）⇒ ⇒ **不是两份真相** ⇒ ⇒ 区别只在于**认路的方式**：
//! 大脑那条要过「注册表 ＋ 分档默认」两道解析，本机腿直接去模型库找。
//!
//! ⚠️ **脑腿仍然优先**（前端那条解析序在 `lib/voiceTranscribe.ts`）
//! ⇒ ⇒ 用户配了云 ASR 的时候，那条**照旧**走云。

use base64::Engine as _;
use serde::Serialize;

use crate::local_asr::{self, LocalAsrError, ENGINE_ID};

/// **本机转写的结果** —— 文字 ＋ **哪台引擎**（可核对 ⇒ ⇒ 不会「选 A 跑 B」）。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalTranscription {
    /// **认出来的字**（可能是空串 —— 录到的东西里没有说话）。
    pub text: String,
    /// **引擎的名字** —— 永远是 `sherpa-sensevoice`（本机腿只有这一族）。
    pub engine: String,
    /// **切出来几段**（VAD 切句的段数）—— 零段就是「没听到说话」。
    pub segments: usize,
}

/// **本机转写** —— 一段 WAV（base64）⇒ 文字。
///
/// ⚠️ **重活挪到阻塞线程** —— 装载权重 ＋ 跑识别都不是一瞬间的事
/// ⇒ ⇒ 不许占着异步运行时 ⇒ ⇒ `spawn_blocking`。
///
/// ⚠️ **错误体带稳定码**（`VOICE_MODEL_MISSING`／`VOICE_WAV_INVALID`／
/// `VOICE_ASR_FAILED`）⇒ ⇒ 前端按码分族 ⇒ ⇒ 界面那句人才说得准。
#[tauri::command]
pub async fn voice_transcribe_local(wav_base64: String) -> Result<LocalTranscription, LocalAsrError> {
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(wav_base64.as_bytes())
        .map_err(|e| LocalAsrError::WavInvalid(format!("invalid base64 audio: {e}")))?;

    let segments = tauri::async_runtime::spawn_blocking(move || local_asr::transcribe_wav_bytes(&bytes))
        .await
        .map_err(|e| LocalAsrError::AsrFailed(format!("transcription task join failed: {e}")))??;

    // ⚠️ **埋点**：本机腿出了什么字 ＋ 用了几段 —— 「桌面语音输入到底跑没跑」
    // 那一格从此有读数（此前**零命中** ⇒ ⇒ 「日志沉默」没法当「没跑过」）。
    let text = segments.join("").trim().to_string();
    tracing::info!(
        segments = segments.len(),
        chars = text.chars().count(),
        "voice: local transcription done",
    );
    Ok(LocalTranscription {
        text,
        engine: ENGINE_ID.to_string(),
        segments: segments.len(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_result_shape_is_camel_case_and_carries_the_engine() {
        let out = LocalTranscription {
            text: "你好".to_string(),
            engine: ENGINE_ID.to_string(),
            segments: 1,
        };
        let json = serde_json::to_value(&out).expect("must serialize");
        assert_eq!(json["text"], "你好");
        assert_eq!(json["engine"], "sherpa-sensevoice");
        assert_eq!(json["segments"], 1);
    }

    #[tokio::test]
    async fn a_non_base64_payload_is_refused_with_the_wav_code() {
        // ⚠️ 「音频形状不对」与「权重没装」是**两件事** ⇒ ⇒ 码不许混。
        let err = voice_transcribe_local("not base64 !!!".to_string())
            .await
            .expect_err("must refuse");
        assert_eq!(err.code(), "VOICE_WAV_INVALID");
    }
}
