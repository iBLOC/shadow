//! 真机级探针 —— **桌面端大脑的 VAD 面**（2026-12-07）。
//!
//! ## 这一刀钉的是什么
//!
//! 桌面端默认档**已经**带着 neuron's `sherpa` feature ⇒ ⇒ Silero VAD 引擎
//! **在二进制里**（实测：默认档下 neuron 的 feature 集 ＝ candle / face-embedding /
//! sherpa / speaker-embedding / voxcpm）⇒ ⇒ 但「引擎在」≠「那一档能用」：
//! VAD 要**一枚已登记的模型** ⇒ ⇒ 登记有**两条路**：
//!
//! ① **boot 期的自动登记**（neuron `ServerState::new` ⇒ `vad_registry.auto_register_downloaded`）
//!    —— **只看盘上**（`<模型库>/vad/<id>/` 里那张图齐不齐）⇒ ⇒ 权重下载了
//!    就自动登记，**不需要任何环境变量**；
//! ② `NEURON_VAD_RUNTIME=sherpa` 那条硬编码登记 —— ⚠️ **它不看盘** ⇒ ⇒
//!    权重不在时登记了也加载不了 ⇒ ⇒ 「存得进去、用不了」⇒ ⇒ 本探针
//!    **只走①**（那才是产品那条路）。
//!
//! ⇒ ⇒ 这一格量的是：**桌面端默认构建 ＋ 模型库里有那张图 ⇒ ⇒ VAD 面真的切得出
//! 语音区间** ⇒ ⇒ **不是** `ModelNotRegistered`、**不是** `no VAD model registered`。
//!
//! ## 怎么跑
//!
//! * 模型库里没有那张图 ⇒ ⇒ **跳过**（CI 上没有模型，跳过是诚实的）；
//! * 有 ⇒ ⇒ 起**大脑里那一个** neuron（router-only ⇒ 它**自己**没有口）
//!   ⇒ ⇒ 打它的那张 router ⇒ ⇒ 必须拿到**非空区间**。
//!
//! ⚠️ **不许自己起一个 neuron**（2026-11-08 用户拍板：「所有的本地推理任务都
//! 应该由大脑中的 neuron 提供」）⇒ ⇒ 桌面端**连 neuron 这个 crate 都不直接
//! 依赖** ⇒ ⇒ 这里起的是端脑 owns 的那一个。
//!
//! ⚠️ **不设任何环境变量** —— 这一格量的是「**默认构建 ＋ 下载好的权重** ⇒ ⇒
//! 直接能用」⇒ ⇒ 设了变量就变成量那条硬编码登记的路了 ⇒ ⇒ 那一格另有其人。

use std::path::PathBuf;

use axum::body::Body;
use axum::http::Request;
use tower::ServiceExt; // `oneshot` —— 直接打 router，不开第二个口

fn home_dir() -> Option<PathBuf> {
    std::env::var("USERPROFILE")
        .ok()
        .map(PathBuf::from)
        .or_else(|| std::env::var("HOME").ok().map(PathBuf::from))
}

/// **VAD 那一档的模型目录** —— 与 neuron's `resolve_vad_model_dir` **同一口径**
/// （`<模型库>/vad/<id>/` ⇒ ⇒ 那张图 `silero_vad.onnx`）。
///
/// ⚠️ **判「有没有」只看那张图** —— 那正是 neuron's 登记面
/// （`family_dir_status`）用的同一把尺 ⇒ ⇒ 「探针说有」与「运行时说
/// 能登记」**不许分叉**。
fn vad_model_dir() -> Option<PathBuf> {
    // ⚠️ **可以被 env 指路** —— 那一格要能**指到别处**：负控那一跑把权重从
    // **模型库里挪走**、把 env 指到挪走的那份 ⇒ ⇒ 探针仍认为「图在」
    // ⇒ ⇒ 而**运行时登记不上**（登记面只看模型库）⇒ ⇒ ⇒ 回包必须是
    // **ModelNotRegistered** ⇒ ⇒ ⇒ 这一格不是摆设。
    let d = match std::env::var("NEURON_VAD_TEST_MODEL_DIR") {
        Ok(p) if !p.trim().is_empty() => PathBuf::from(p),
        _ => home_dir()?
            .join(".neuron")
            .join("models")
            .join("vad")
            .join("silero-vad"),
    };
    if d.join("silero_vad.onnx").is_file() {
        Some(d)
    } else {
        None
    }
}

/// 一段**真语音** —— 与 ASR 探针同一份资产（sherpa 官方那两份）。
fn sample_wav() -> Option<PathBuf> {
    let d = home_dir()?
        .join(".neuron")
        .join("models")
        .join("asr")
        .join("sensevoice-small");
    for name in ["en.wav", "zh.wav"] {
        let p = d.join(name);
        if p.is_file() {
            return Some(p);
        }
    }
    None
}

/// 手搓 multipart 体 —— `/v1/audio/vad` 认的是 `file`（音频字节）＋
/// **可选**的 `model`（点名要哪一枚）。
fn multipart_vad(wav: &[u8], model: &str) -> (String, Vec<u8>) {
    const BOUNDARY: &str = "shadow-vad-boundary";
    let mut body: Vec<u8> = Vec::with_capacity(wav.len() + 512);
    body.extend_from_slice(format!("--{BOUNDARY}\r\n").as_bytes());
    body.extend_from_slice(
        b"Content-Disposition: form-data; name=\"file\"; filename=\"sample.wav\"\r\n",
    );
    body.extend_from_slice(b"Content-Type: audio/wav\r\n\r\n");
    body.extend_from_slice(wav);
    body.extend_from_slice(format!("\r\n--{BOUNDARY}\r\n").as_bytes());
    body.extend_from_slice(b"Content-Disposition: form-data; name=\"model\"\r\n\r\n");
    body.extend_from_slice(model.as_bytes());
    body.extend_from_slice(format!("\r\n--{BOUNDARY}--\r\n").as_bytes());
    (
        format!("multipart/form-data; boundary={BOUNDARY}"),
        body,
    )
}

/// **桌面端大脑的 VAD 面在模型装好后必须真切出语音区间** ——
///
/// ⚠️ **这一格钉的是「不再报 ModelNotRegistered」** —— 那句话是用户逐字
/// （2026-12-07）⇒ ⇒ 断言里逐字点名它 ⇒ ⇒ 免得「换一个错法」也算过。
#[test]
fn the_desktop_brains_vad_face_cuts_real_speech_when_the_model_is_installed() {
    let Some(_model_dir) = vad_model_dir() else {
        eprintln!("skip: 本机模型库里没有 vad/silero-vad/silero_vad.onnx ⇒ ⇒ 这一格没量");
        return;
    };
    let Some(wav) = sample_wav() else {
        eprintln!("skip: 本机没有样例语音 ⇒ ⇒ 这一格没量");
        return;
    };

    let rt = tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
        .expect("tokio runtime");

    let (status, body) = rt.block_on(async move {
        // ⚠️ **大脑里那一个** neuron（端脑 owns 它）—— 不是自己起一个。
        let embed = encephalon::telencephalon::neuron_embed::start_neuron_router_only_default()
            .await
            .expect("the brain's neuron boots");
        assert!(
            embed.addr.is_none(),
            "大脑里的 neuron 自己不该有监听口（router-only）—— 有的话就是第二个入口"
        );
        let router = embed.router();

        let bytes = std::fs::read(&wav).expect("read wav");
        let (content_type, body_bytes) = multipart_vad(&bytes, "silero-vad");
        let request = Request::builder()
            .method("POST")
            .uri("/v1/audio/vad")
            .header("content-type", content_type)
            .body(Body::from(body_bytes))
            .expect("vad request");

        let response = router.oneshot(request).await.expect("vad response");
        let status = response.status();
        let raw = axum::body::to_bytes(response.into_body(), 64 * 1024 * 1024)
            .await
            .unwrap_or_default();
        (status, String::from_utf8_lossy(&raw).to_string())
    });

    // ⚠️ **用户逐字的那句话，逐字钉** —— 「不再报 ModelNotRegistered」⇒ ⇒
    // 换一个错法（没登记／图缺失／加载失败）**也不算过**。
    assert!(
        !body.contains("ModelNotRegistered"),
        "VAD 面还在报 ModelNotRegistered：{status} / {body}"
    );
    assert!(
        !body.contains("no VAD model registered"),
        "VAD 面说没有登记模型：{status} / {body}"
    );
    assert!(status.is_success(), "VAD 面失败：{status} / {body}");
    let v: serde_json::Value = serde_json::from_str(&body).expect("VAD json");
    let ratio = v["speech_ratio"].as_f64().unwrap_or(0.0);
    let segs = v["segments"].as_array().map(|a| a.len()).unwrap_or(0);
    assert!(ratio > 0.0, "VAD 语音占比必须 > 0：{body}");
    assert!(segs >= 1, "VAD 至少切出一段区间：{body}");
    eprintln!(
        "VAD 读数：ratio={ratio} segs={segs} duration={} model={}",
        v["duration"], v["model"]
    );
}
