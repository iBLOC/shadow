//! **关键词唤醒** —— 桌面端原生那一侧的总装。
//!
//! ## 契约一句话
//!
//! **数字形象存在 ⇒ 关键词唤醒始终开着**（没有第二个开关）；
//! **用户可以改自己的唤醒名字**（一个名字设置，唤醒与会议两条线共用）；
//! **采集走原生**（WASAPI，与 `shadow.devices.v1` 的选择对齐）；
//! **判定在本地**（sherpa-onnx 进程内，不上云、不上传持续录音）。
//!
//! ## 这一层负责什么
//!
//! · **始终开启的语义** —— 形象在不在由 `engine_action`（纯函数，钉在
//!   `core`）判；这一层只负责把判出来的 `Start`／`Stop` 真的做掉。
//! · **三态结局** —— 命中／未命中／超时，各自有事件与状态读数。
//! · **错误族** —— 每族一个稳定错误码（`WAKE_*`）⇒ ⇒ 界面按码说真话。
//!
//! ## 配置从哪儿来
//!
//! ⚠️ **配置真相源在前端**（`shadow.wake.v1`，zustand persist）⇒ ⇒
//! 原生侧只持有一份**运行时副本**，由**任一活着的那一面**推上来
//! （主窗与桌宠窗共享同一个 origin ⇒ ⇒ 同一份 localStorage）。
//! ⇒ ⇒ 原生侧**不落盘**这份配置 ⇒ ⇒ 也就没有"两处配置各说各话"。

pub mod core;
/// **采集面** —— `pub(crate)`：麦克风刀（crate::mic）复用同一只 WASAPI 面
/// （COM 初始化／错误分类现成），不想复制一份采集器。
pub(crate) mod capture;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

use capture::{CaptureSpec, MicrophoneCapture};
use core::{WakeConfig, WakeEngine, WakeErrorKind, WakeOutcome, WakeState};

/// **命中事件** —— 原生侧告诉前端「叫到了」。
pub const WAKE_HIT_EVENT: &str = "wake://hit";

/// **状态事件** —— 状态／结局变了。
pub const WAKE_STATE_EVENT: &str = "wake://state";

/// **静默多久算「超时」**（毫秒）—— 一轮里一直没出声。
pub const SILENCE_TIMEOUT_MS: u64 = 30_000;

/// **监督节奏**（毫秒）—— 「形象在不在」多久问一次。
const SUPERVISE_INTERVAL_MS: u64 = 2_000;

/// **采样轮询间隔**（毫秒）—— 工作线程读样本的节奏。
const WORKER_POLL_MS: u64 = 20;

/// ── 对前端的形状 ────────────────────────────────────────────────────────

/// **唤醒配置**（前端推上来）。
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WakeOptions {
    /// **主名**（用户给的那个名字）。
    pub name: String,
    /// **别名**（额外候选词）。
    #[serde(default)]
    pub aliases: Vec<String>,
    /// **麦克风选择**（`wasapi_in_*` 或哨兵值 `default`）。
    #[serde(default)]
    pub device_id: String,
    /// **平台原生路径**（现场枚举时拿到的 endpoint id）—— 点名用。
    #[serde(default)]
    pub platform_path: Option<String>,
}

impl Default for WakeOptions {
    fn default() -> Self {
        Self {
            name: core::DEFAULT_WAKE_NAME.to_string(),
            aliases: Vec::new(),
            device_id: crate::devices::DEFAULT_DEVICE_ID.to_string(),
            platform_path: None,
        }
    }
}

/// **一次命中** —— 叫到了 ＋ 听到了什么。
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WakeHit {
    /// 命中的那个候选词。
    pub matched: String,
    /// 那一轮听到的原话。
    pub transcript: String,
}

/// **状态读数** —— 界面照它说。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WakeStatus {
    /// **引擎状态**（`idle`／`listening`／`error`）。
    pub state: String,
    /// **引擎在跑吗**。
    pub running: bool,
    /// **数字形象在不在**（这一格是「始终开启」的那把钥匙）。
    pub present: bool,
    /// **当前唤醒名**。
    pub name: String,
    /// **当前别名**。
    pub aliases: Vec<String>,
    /// **当前麦克风选择**。
    pub device_id: String,
    /// **上一轮结局**（`hit`／`miss`／`timeout`）。
    pub last_outcome: Option<String>,
    /// **上一轮命中的词**。
    pub last_matched: Option<String>,
    /// **上一次错**（稳定错误码；**没有错时是 `None`**，不是「成功」）。
    pub last_error_code: Option<String>,
    /// **本地识别权重就位了吗**。
    pub model_ready: bool,
}

/// ── 运行时 ──────────────────────────────────────────────────────────────

/// **进程里那一份唤醒运行时**。
struct WakeRuntime {
    engine: WakeEngine,
    options: WakeOptions,
    running: bool,
    present: bool,
    stop: Option<Arc<AtomicBool>>,
    worker: Option<JoinHandle<()>>,
    pending: Option<WakeHit>,
    last_outcome: Option<String>,
    last_matched: Option<String>,
    last_error: Option<WakeErrorKind>,
    model_ready: bool,
}

impl WakeRuntime {
    fn new() -> Self {
        Self {
            engine: WakeEngine::new(WakeConfig::default()),
            options: WakeOptions::default(),
            running: false,
            present: false,
            stop: None,
            worker: None,
            pending: None,
            last_outcome: None,
            last_matched: None,
            last_error: None,
            model_ready: false,
        }
    }
}

/// **全局那一份**。
fn runtime() -> &'static Mutex<WakeRuntime> {
    static RUNTIME: OnceLock<Mutex<WakeRuntime>> = OnceLock::new();
    RUNTIME.get_or_init(|| Mutex::new(WakeRuntime::new()))
}

/// ── 「形象在不在」 ───────────────────────────────────────────────────────

/// **数字形象在不在** —— **始终开启**那把钥匙。
///
/// ⚠️ **口径：形象看得见才算在**（**可见性**，不是「窗口对象在不在」）
///    —— 2026-12-21 形态那一刀改的：形象**恒在**那只透明小窗里 ⇒ ⇒
///    桌宠窗**进程活着就一直在** ⇒ ⇒ 拿「对象在不在」当口径 ⇒ ⇒
///    **形象收掉了唤醒还开着** ⇒ ⇒ 那一格就破了契约。
///    ⇒ ⇒ 所以这里问 `pet_window::pet_visible`（**一把尺只有一把**：
///    唤醒侧**不许**自己再判一遍「形象在不在」）。
///
/// ⚠️ **不许加第二个开关** —— 用户要的是「不用另外开」；
/// 想停唤醒 ⇒ ⇒ 把形象收掉（那是**形态**那一格管的事）。
fn presence(app: &AppHandle) -> bool {
    crate::pet_window::pet_visible(app)
}

/// ── 监督 ────────────────────────────────────────────────────────────────

/// **起监督** —— 定期问「形象在不在」，据此起停引擎。
pub fn spawn_supervisor(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        loop {
            reconcile(&app);
            // ⚠️ 2026-12-21（形态那一刀那一遍的整 crate 编译）：
            //    `tauri::async_runtime::sleep` 在 tauri 2.11 **不存在**（它的
            //    `async_runtime` 只重导出 tokio 的一小部分）⇒ ⇒ 改用 tokio 自己的
            //    `time::sleep`（桌面端**直接**依赖 tokio ＋ `time` 特性 ⇒ 拿得到）。
            tokio::time::sleep(Duration::from_millis(SUPERVISE_INTERVAL_MS)).await;
        }
    });
}

/// **按「形象在不在」起停引擎**（纯函数判在 `core`，这一层只执行）。
fn reconcile(app: &AppHandle) {
    let present = presence(app);
    let action = {
        let mut rt = runtime().lock().unwrap_or_else(|e| e.into_inner());
        rt.present = present;
        // ⚠️ **判据只有这一行**（「形象在不在 ⇒ 引擎该起该停」）——
        //   它是 `core::engine_action` 那个**纯函数** ⇒ ⇒ 可单测。
        core::engine_action(present, rt.running)
    };
    match action {
        core::EngineAction::Start => start_engine(app),
        core::EngineAction::Stop => stop_engine(app),
        core::EngineAction::Keep => {}
    }
}

/// ── 起停 ────────────────────────────────────────────────────────────────

/// **起引擎** —— 开麦 ＋ 起工作线程。
fn start_engine(app: &AppHandle) {
    let options = {
        let rt = runtime().lock().unwrap_or_else(|e| e.into_inner());
        if rt.running {
            return;
        }
        rt.options.clone()
    };

    let config = WakeConfig::new(&options.name, &options.aliases);
    {
        let mut rt = runtime().lock().unwrap_or_else(|e| e.into_inner());
        rt.engine.set_config(config);
        rt.engine.start();
        rt.running = true;
        rt.last_error = None;
    }

    // ⚠️ **埋点：引擎起** —— 2026-12-25 语音链诊断发现的缺口：
    // 日志里 wake/asr **零命中** ⇒ ⇒ 「没跑过」与「跑了没命中」分不开。
    tracing::info!(
        name = %options.name,
        device_id = %options.device_id,
        "wake: engine started",
    );

    let stop = Arc::new(AtomicBool::new(false));
    {
        let mut rt = runtime().lock().unwrap_or_else(|e| e.into_inner());
        rt.stop = Some(Arc::clone(&stop));
    }

    let app_for_worker = app.clone();
    let worker = std::thread::Builder::new()
        .name("shadow-wake-worker".into())
        .spawn(move || worker_loop(app_for_worker, options, stop))
        .ok();

    let mut rt = runtime().lock().unwrap_or_else(|e| e.into_inner());
    rt.worker = worker;
}

/// **停引擎** —— 收麦 ＋ 收线程。
fn stop_engine(app: &AppHandle) {
    let worker = {
        let mut rt = runtime().lock().unwrap_or_else(|e| e.into_inner());
        if let Some(stop) = rt.stop.take() {
            stop.store(true, Ordering::SeqCst);
        }
        rt.worker.take()
    };
    if let Some(worker) = worker {
        let _ = worker.join();
    }
    let mut rt = runtime().lock().unwrap_or_else(|e| e.into_inner());
    rt.running = false;
    rt.engine.stop();
    // ⚠️ **埋点：引擎停**（同一把尺：起与停都要看得见）。
    tracing::info!("wake: engine stopped");
    let _ = app;
}

/// ── 工作线程 ────────────────────────────────────────────────────────────

/// **本机识别的失败族 ⇒ 唤醒那一族的错误码**。
///
/// ⚠️ 只有「权重没装」那一族映射到 `WAKE_MODEL_MISSING`（界面那一句
/// 「这台机器还没装本地语音模型」是**唤醒契约**的一部分）⇒ ⇒ 其余一律
/// `AsrFailed`。
fn wake_kind_of(err: crate::local_asr::LocalAsrError) -> WakeErrorKind {
    match err {
        crate::local_asr::LocalAsrError::ModelMissing(_) => WakeErrorKind::ModelMissing,
        _ => WakeErrorKind::AsrFailed,
    }
}

/// **工作线程** —— 采 → 切句 → 认字 → 判定 → 发事件。
fn worker_loop(app: AppHandle, options: WakeOptions, stop: Arc<AtomicBool>) {
    let spec = CaptureSpec {
        device_id: options.device_id.clone(),
        platform_path: options.platform_path.clone(),
        // 唤醒那一族沿 30 秒默认（只关心最近一段）
        max_buffered_samples: 0, // 0 ＝ run() 里回落到默认档
    };

    let mut capture = match MicrophoneCapture::open(spec) {
        Ok(c) => c,
        Err(kind) => {
            record_error(&app, kind);
            return;
        }
    };

    // ⚠️ **埋点：采集开了** —— 「麦克风这一段到底开没开」的这一格读数。
    tracing::info!(
        device_id = %options.device_id,
        "wake: microphone capture opened",
    );

    // ⚠️ **共享那一个识别器** —— 唤醒这条腿与聊天语音输入那条腿**共用**
    // ⇒ ⇒ 同一份权重、同一个实例 ⇒ ⇒ **不是两份真相源**。
    let recognizer = match crate::local_asr::shared_recognizer() {
        Ok(r) => r,
        Err(e) => {
            // ⚠️ **权重没装 ⇒ ⇒ 唤醒那一族的码仍是 `WAKE_MODEL_MISSING`**
            // ⇒ ⇒ 原生侧那一格不许换码（界面按码说真话）。
            tracing::warn!(error = %e, "wake: local recognizer unavailable");
            record_error(&app, wake_kind_of(e));
            return;
        }
    };
    {
        let mut rt = runtime().lock().unwrap_or_else(|e| e.into_inner());
        rt.model_ready = true;
    }

    let mut last_voice = Instant::now();
    while !stop.load(Ordering::SeqCst) {
        let samples = capture.drain();
        if !samples.is_empty() {
            for text in recognizer.transcribe(&samples) {
                last_voice = Instant::now();
                handle_utterance(&app, &text);
            }
        } else if last_voice.elapsed() > Duration::from_millis(SILENCE_TIMEOUT_MS) {
            // ❶ **这一轮一直没出声** —— 落「超时」（三态里的第三格）。
            let outcome = {
                let mut rt = runtime().lock().unwrap_or_else(|e| e.into_inner());
                rt.engine.on_timeout()
            };
            remember_outcome(&app, &outcome);
            last_voice = Instant::now();
        }
        std::thread::sleep(Duration::from_millis(WORKER_POLL_MS));
    }
}

/// **一句话进来了** —— 判定 ＋ 记结局 ＋（命中时）发事件。
fn handle_utterance(app: &AppHandle, text: &str) {
    let outcome = {
        let mut rt = runtime().lock().unwrap_or_else(|e| e.into_inner());
        rt.engine.on_utterance(text)
    };
    // ⚠️ **埋点：判定结果**（命中／未命中）—— 诊断那一刀发现的缺口。
    match &outcome {
        WakeOutcome::Hit { matched, transcript } => {
            tracing::info!(
                matched = %matched,
                transcript = %transcript,
                "wake: keyword hit",
            );
        }
        _ => {
            tracing::debug!(
                outcome = outcome.kind(),
                transcript = %text,
                "wake: utterance not matched",
            );
        }
    }
    remember_outcome(app, &outcome);

    if let WakeOutcome::Hit { matched, transcript } = &outcome {
        let hit = WakeHit {
            matched: matched.clone(),
            transcript: transcript.clone(),
        };
        {
            let mut rt = runtime().lock().unwrap_or_else(|e| e.into_inner());
            rt.pending = Some(hit.clone());
        }
        // ⚠️ **命中 ⇒ 把主窗口叫出来** ⇒ ⇒ 用户看见的确实是「它被叫醒了」。
        // ⚠️ **只叫主窗，形象恒在**（2026-12-21 形态那一刀改的）——
        //    老做法是 `enter_app_mode`（**两态互斥**：进「应用内」那态 ⇒ ⇒
        //    **把桌宠收掉**）⇒ ⇒ 那是「形象住在应用里」这个前提的推论
        //    ⇒ ⇒ 前提没了（形象只住那只透明小窗）⇒ ⇒ 互斥自然消失
        //    ⇒ ⇒ 这里只 `show_main`，**一根手指都不碰桌宠**。
        crate::pet_window::show_main(app);
        let _ = app.emit(WAKE_HIT_EVENT, hit);
    }
}

/// **记一次结局**（三态那一条读数）＋ 发状态事件。
fn remember_outcome(app: &AppHandle, outcome: &WakeOutcome) {
    {
        let mut rt = runtime().lock().unwrap_or_else(|e| e.into_inner());
        rt.last_outcome = Some(outcome.kind().to_string());
        rt.last_matched = match outcome {
            WakeOutcome::Hit { matched, .. } => Some(matched.clone()),
            _ => None,
        };
    }
    let _ = app.emit(WAKE_STATE_EVENT, status(app));
}

/// **记一次错**（错误码留着，**不许**被下一次成功冲掉）。
fn record_error(app: &AppHandle, kind: WakeErrorKind) {
    // ⚠️ **埋点：引擎出错**（稳定错误码）—— 诊断那一刀发现的缺口。
    tracing::error!(code = kind.code(), "wake: engine error");
    {
        let mut rt = runtime().lock().unwrap_or_else(|e| e.into_inner());
        rt.running = false;
        rt.engine.fail(kind);
        rt.last_error = Some(kind);
    }
    let _ = app.emit(WAKE_STATE_EVENT, status(app));
}

/// ── 状态读数 ────────────────────────────────────────────────────────────

/// **当前状态**。
fn status(app: &AppHandle) -> WakeStatus {
    let rt = runtime().lock().unwrap_or_else(|e| e.into_inner());
    let state = match rt.engine.state() {
        WakeState::Idle => "idle",
        WakeState::Listening => "listening",
        WakeState::Error => "error",
    };
    WakeStatus {
        state: state.to_string(),
        running: rt.running,
        present: presence(app),
        name: rt.engine.config().name.clone(),
        aliases: rt.engine.config().aliases.clone(),
        device_id: rt.options.device_id.clone(),
        last_outcome: rt.last_outcome.clone(),
        last_matched: rt.last_matched.clone(),
        last_error_code: rt.last_error.map(|e| e.code().to_string()),
        model_ready: rt.model_ready,
    }
}

// ── Tauri commands ──────────────────────────────────────────────────────

/// **当前状态读数**。
#[tauri::command]
pub async fn wake_status(app: AppHandle) -> WakeStatus {
    status(&app)
}

/// **推配置上来**（前端改了名字／换了麦克风 ⇒ 调它）。
#[tauri::command]
pub async fn wake_configure(app: AppHandle, options: WakeOptions) -> WakeStatus {
    {
        let mut rt = runtime().lock().unwrap_or_else(|e| e.into_inner());
        rt.options = options.clone();
        let config = WakeConfig::new(&options.name, &options.aliases);
        rt.engine.set_config(config);
    }
    // ⚠️ **配置变了 ⇒ 引擎要重来** —— 名字换了还拿旧名字去匹配
    // ⇒ ⇒ 那是「配了不生效」。
    if runtime()
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .running
    {
        stop_engine(&app);
        start_engine(&app);
    }
    status(&app)
}

/// **显式收掉引擎**（形象走了／退出时用）。
#[tauri::command]
pub async fn wake_stop(app: AppHandle) -> WakeStatus {
    stop_engine(&app);
    status(&app)
}

/// **取走那条待发的话**（对话页挂载时问一次 —— 事件可能错过，队列不）。
#[tauri::command]
pub async fn wake_pending(app: AppHandle) -> Option<WakeHit> {
    let mut rt = runtime().lock().unwrap_or_else(|e| e.into_inner());
    rt.pending.take()
}
