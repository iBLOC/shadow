// ⚠️ **recursion_limit 抬到 256**（2026-12-01）—— `encephalon_http::serve()`
// 那条 async 委托链在计算 future 布局时会撞 rustc 默认递归上限（128）⇒ ⇒
// `sqlparser` 的 AST 类型（`ReplaceSelectElement` 那一族）一路递归求 `Sync`
// ⇒ ⇒ 报 E0275 overflow + "queries overflow the depth limit"。
// ⇒ ⇒ **纯编译期，零运行时行为变化** —— 与两个兄弟仓（encephalon／
// encephalon）里同一个坑的既有修法同款。
#![recursion_limit = "256"]

mod acp_dispatch;
mod admin_token;
mod embedding_endpoint;
/// **应用信息**（2026-12-21）—— 设置页「系统」节那张卡的读数面
/// （版本／构建时间／构建提交／平台；真相源各归各家，见该文件头注）。
mod app_info;
mod brain_face;
mod computer_use;
mod config_manager;
mod conversation_history;
mod crypto;
/// **数据根**（2026-12-13）—— release 档用户数据的唯一落点。
pub mod data_root;
mod device_notifications;
mod device_audio;
/// **设备枚举层** —— 麦克风／扬声器的系统枚举（Windows＝WASAPI）。
/// 为什么存在：webview 那一侧在打包桌面端里枚举不出东西（`getUserMedia`
/// 恒被拒 ⇒ ⇒ label 全空、deviceId 是每会话加盐的哈希）⇒ ⇒ 系统枚举
/// 才是真相源。摄像头不在这里（相机刀另有 `enumerate_uvc`）。
mod devices;

mod external_tools;
mod feishu_mcp;
mod global_keys;
mod inline_preview;
/// **局域网大脑共享**（第 0 刀地基）—— 白名单三维 ＋ 独立共享面 ＋ 自报
/// （**默认关**）。⚠️ 脑面**不动** —— 它仍然只绑回环 ＋ 端口 0。
pub mod lan_shared;
mod logger;
mod mdns;
/// **会议接入（设备面）** —— 识别表／检测判据／采集同意闸／自吞门控。
/// 落点理由见 `docs/superpowers/specs/2026-12-28-desktop-meeting-access-decision.md`。
/// `pub` 是为了让探针 crate（`shadow-desktop/meeting-probe/`）能直接 include 这一份。
pub mod meeting;
/// **数字人（mirage）** —— 帧的来源（规格 §3.1：主路 rlib，不过 C ABI）。
mod mirage_avatar;
/// **数字人核心那一层** —— 零 Tauri 依赖 ⇒ ⇒ 探针 crate 能直接 include **这一份**
/// ⇒ ⇒ 验的是桌面端真正用的代码，不是抄一份（见该文件头注）。
mod mirage_avatar_core;
/// **动作库管理** —— 能力在 mirage 侧（动作库那一族接口）⇒ ⇒ 桌面端只调接口。
mod mirage_motion_library;
/// **动作库管理核心那一层** —— 零 Tauri 依赖 ⇒ ⇒ 探针 crate 能直接 include
/// ⇒ ⇒ **这一份**（验的是桌面端真正用的代码，不是抄一份）。
mod mirage_motion_library_core;
mod model_store;
mod opencode_manager;
mod preview_window;
/// **桌宠窗口** —— 透明背景的桌面宠物（独立的、无边框的、置顶的小窗）。
mod pet_window;
/// **桌宠设置**（开关／大小／帧率 ＋ 游戏模式）—— 2026-12-25「桌宠可控面」。
mod pet_settings;
mod provider_manager;
mod quiet_process;
mod recording;
mod result_manager;
mod task_path;
mod encephalon_http;
/// **原生麦克风录制** —— 复用 wake 的 WASAPI 采集面（COM/错误分类现成）。
/// 为什么存在：webview 的 `getUserMedia({audio})` 在 wry 0.55.1 下恒被拒
/// ⇒ 语音输入整条是死的 ⇒ 录音搬原生（与相机刀同构）。
pub mod mic;
/// **本机离线识别**（sherpa-onnx：SenseVoice ＋ Silero VAD）—— 2026-12-28
/// 桌面语音输入那一刀从 `wake/asr.rs` 搬上来 ⇒ ⇒ 唤醒那条腿与聊天语音
/// 输入那条腿**共用同一份实现、同一份权重、同一个进程内识别器**。
pub mod local_asr;
/// **桌面端语音输入的「本机腿」** —— 命令面（`voice_transcribe_local`）。
pub mod voice;
/// **相机原生取像层** —— 多平台形状（Windows＝Media Foundation；其余平台诚实报
/// 不支持）。为什么存在：webview 的 `getUserMedia` 在 wry 0.55.1（tauri 2.11.2
/// 锁定）下恒被拒（PermissionRequested 只有剪贴板有人答）⇒ 相机这一格整体
/// 搬到 Rust 原生。`pub` 只为例子探针（examples/camera_probe.rs）能直达。
pub mod camera;
/// **VR 眼镜配置面** —— 把数字人送进 HUAWEI VR Glass（经 SteamVR runtime）。
/// sidecar 启动/停止/看状态；形象走 `SHADOW_VRM` 递给 mirage-vr。
mod vr_glasses;
mod video_source;
/// **关键词唤醒**（2026-12-20）—— 原生侧：WASAPI 采集 ＋ 本地离线判定。
///
/// ⚠️ **没有第二个开关** —— 「数字形象存在 ⇒ 唤醒始终开着」
/// （口径与判据见 `docs/superpowers/architecture/2026-12-20-desktop-keyword-wake-contract.md`）。
mod wake;
mod worktree_manager;
mod ws_client;
mod ziti_client_config;

use acp_dispatch::AcpDispatcher;
use brain_face::{BrainFaceHandle, BrainFaceStatus};
use computer_use::ComputerUse;
use config_manager::{AppConfig, DatabaseConfig, ProviderConfig, SecureAuth};
use encephalon::gateway::DataGateway;
use encephalon::a2a::client::EncephalonStreamEvent as Tse;
use encephalon::{AgentId, Encephalon};
use feishu_mcp::{FeishuMcp, FeishuOps, FeishuSheet, MockFeishu, OpenLarkFeishu};
use model_store::{EncryptedStorage, ModelProvider};
use opencode_manager::OpenCodeManager;
use preview_window as preview;
use result_manager::{CommitInfo, ResultManager as ResultMgr};
use std::sync::Arc;
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Manager, Runtime, State, WindowEvent,
};
use worktree_manager::WorktreeManager;
use ws_client::MtlsWebSocketClient;

struct AppState {
    encephalon: Arc<Encephalon>,
    gateway: Arc<DataGateway>,
    ws_client: Arc<MtlsWebSocketClient>,
    model_storage: Arc<EncryptedStorage>,
    secure_auth: Arc<SecureAuth>,
    opencode_manager: Arc<OpenCodeManager>,
    /// **编码任务派活** —— ACP client 形态（起 stdio 子进程，不开端口）。
    ///
    /// ⚠️ 与 opencode_manager **并存**：后者那套 serve 安装／停止逻辑
    ///    本刀**一行不动**（能力保留、形态落位后退役，退役另开一刀）；
    ///    这一格是**派活路径**的新形态。
    acp_dispatcher: AcpDispatcher,
    worktree_manager: Arc<WorktreeManager>,
    result_manager: Arc<ResultMgr>,
    computer_use: Arc<ComputerUse>,
    feishu_mcp: Arc<FeishuMcp>,
    recording_store: Arc<recording::RecordingStore>,
    provider_manager: Arc<encephalon::providers::ProviderManager>,
    /// 嵌在进程里的大脑本体。
    ///
    /// 它只做一件事：**钉住生命周期** —— `Arc<Embedded>` 是 neuron 监听
    /// （`:8085`）、数据网关与 ACP 总线的持有者，放掉它就等于把推理
    /// 后端一起关掉。客户端**不能**直接用它推理：那条路绕过大脑和叶区，
    /// 桌面端因此收不到 `tool_call`（见 `encephalon_http.rs`）。
    #[allow(dead_code)]
    embedded_stack: Arc<encephalon::Embedded>,
    workflow_state: Arc<tokio::sync::Mutex<WorkflowState>>,
    /// What this launch decided to do with the hippocampus storage root.
    ///
    /// The settings page reads it so it can say **where the memory really
    /// is right now** — and say it when the configured root turned out to
    /// be unusable (a drive that was unplugged after the setting was saved).
    hippocampus_boot: HippocampusBoot,
    /// The encephalon face — is **this app's** brain up?
    ///
    /// ⚠️ The frontend only ever talks to **the address this process
    /// actually bound** (the port is OS-assigned) ⇒ ⇒ that address can
    /// only be **ours** ⇒ ⇒ the "stranger's brain" case is structurally
    /// impossible now ⇒ ⇒ but the UI still has to say whether **our**
    /// face is up ⇒ ⇒ This handle is how the UI finds out and says so.
    brain_face: BrainFaceHandle,
}

/// What **this launch** does with the hippocampus storage root.
///
/// ⚠️ The save-time check only proves the path worked **at that moment**.
/// A drive that gets unplugged afterwards must not take the desktop down
/// with it: the encephalon panics when it cannot create the root, and a
/// panic inside the spawned HTTP-face task leaves the frontend staring at
/// "the brain is unreachable" — the real reason ("your configured path is
/// gone") swapped for another one.
#[derive(Clone, Debug)]
enum HippocampusBoot {
    /// The user picked nothing — the platform default is in use.
    Default,
    /// The user's root is in use.
    Using(String),
    /// The user's root is unusable; the default root is in use instead.
    Degraded { reason: String },
}

/// Whether a hippocampus storage root can actually be used right now.
///
/// ⚠️ One implementation, two callers: the settings page (before saving)
/// and the boot path (before handing the root to the encephalon). A second
/// copy of this rule would let the page promise something the boot does
/// not deliver.
fn probe_storage_root(path: &std::path::Path) -> Result<(), String> {
    std::fs::create_dir_all(path)
        .map_err(|e| format!("could not create {}: {e}", path.display()))?;
    // Writability is proven by writing, not by asking.
    let probe = path.join(".shadow-write-probe");
    std::fs::write(&probe, b"").map_err(|e| format!("{} is not writable: {e}", path.display()))?;
    let _ = std::fs::remove_file(&probe);
    Ok(())
}

struct WorkflowState {
    approved_tasks: std::collections::HashMap<String, bool>,
    rejected_tasks: std::collections::HashMap<String, String>,
}

fn setup_tray<R: Runtime>(app: &tauri::App<R>) -> Result<(), Box<dyn std::error::Error>> {
    let show_i = MenuItem::with_id(app, "show", "显示窗口 / Show", true, None::<&str>)?;
    let hide_i = MenuItem::with_id(app, "hide", "隐藏窗口 / Hide", true, None::<&str>)?;
    // ⚠️ **桌宠那一项** —— 数字人在桌面端的形态是**透明背景的桌面宠物**
    //    ⇒ ⇒ 它得**能被收起来**（否则用户没法把它请下屏幕）。
    let pet_i = MenuItem::with_id(app, "pet", "桌宠 / Pet", true, None::<&str>)?;
    // ⚠ **游戏模式**（2026-12-25）—— 进入游戏模式 ⇒ ⇒ 桌宠隐藏；
    //    退出 ⇒ ⇒ 按「桌宠开关」恢复。托盘这一项是**快入口**。
    let game_i = MenuItem::with_id(app, "game", "游戏模式 / Game mode", true, None::<&str>)?;
    let quit_i = MenuItem::with_id(app, "quit", "退出 / Quit", true, None::<&str>)?;

    let menu = Menu::with_items(app, &[&show_i, &hide_i, &pet_i, &game_i, &quit_i])?;

    // ⚠️ 托盘图标必须与窗口 / 任务栏 / exe / 安装包用**同一份**图标 ⇒ ⇒ 这里取
    // 编译期就嵌进二进制的 `default_window_icon`（Windows 上 = `icons/icon.ico`
    // 的第 0 帧，32×32；与 exe 资源、窗口图标同源）。
    //
    // ⚠️ 这里原来写的是 `Image::from_path("icons/32x32.png")` —— tauri 的
    // `Image::from_path` 就是 `std::fs::read`，**相对进程当前目录**解析，不查资源
    // 目录 ⇒ ⇒ 只有 CWD 恰好是 `src-tauri` 时才读得到；装机后 `icons/` 根本没随包
    // 走（`tauri.conf.json` 的 `bundle.resources` 里没有它）⇒ ⇒ 读不到 ⇒ ⇒ 掉进
    // 下一格纯色兜底（`#6366F1`）⇒ ⇒ 用户在系统托盘看到的就是「一团紫色」。
    //
    // ⇒ ⇒ 换成内嵌图标后：托盘不再依赖 CWD，也不再依赖 `icons/` 是否随包分发。
    let icon = app.default_window_icon().cloned();
    if icon.is_none() {
        // 拿不到就说真话 —— **不再拿纯色方块冒名顶替**。
        tracing::error!("托盘图标：拿不到内嵌的 default_window_icon ⇒ 托盘将不带图标");
    }

    let mut tray = TrayIconBuilder::new()
        .menu(&menu)
        .tooltip("Shadow Desktop");
    if let Some(icon) = icon {
        tray = tray.icon(icon);
    }

    let _tray = tray
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => {
                // ⚠️ **显示主窗口** —— 只管主窗口，桌宠**不受影响**
                //    （形象恒在 ⇒ 它仍然在桌面最上层）。
                pet_window::show_main(app);
            }
            "hide" => {
                // ⚠️ **隐藏主窗口** —— 只管主窗口 ⇒ ⇒ 形象**还在**。
                pet_window::hide_main(app);
            }
            "pet" => {
                // ⚠️ **落盘**（一把尺）—— 托盘这一项与设置页那一格必须同源：
                //    ⇒ ⇒ 托盘翻的是**设置**（并落盘），不是窗口当下的可见性。
                //    ⇒ ⇒ 落盘是异步的（读写 config.json）⇒ ⇒ 扔到异步运行时里。
                let handle = app.clone();
                tauri::async_runtime::spawn(async move {
                    if let Err(e) = pet_settings::toggle_enabled(&handle).await {
                        tracing::error!("显隐桌宠失败：{e}");
                    }
                });
            }
            "game" => {
                // ⚠️ **游戏模式** —— 进入即隐藏桌宠；退出后按「桌宠开关」恢复。
                //    ⇒ ⇒ 它是**运行时态**（不落盘）⇒ ⇒ 这里不用异步。
                let next = !pet_settings::game_mode();
                pet_settings::set_game_mode(next);
                pet_settings::apply_visibility(app);
                tracing::info!(game_mode = next, "游戏模式切换（桌宠按开关恢复）");
            }
            "quit" => {
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray: &tauri::tray::TrayIcon<_>, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app = tray.app_handle();
                if let Some(window) = app.get_webview_window("main") {
                    if window.is_visible().unwrap_or(false) {
                        let _ = window.hide();
                    } else {
                        let _ = window.show();
                        let _ = window.set_focus();
                    }
                }
            }
        })
        .build(app)?;

    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    logger::init();
    logger::log_startup_diagnostics();

    // Initialise the embedded encephalon in-process: the data gateway
    // (间脑) + ACP bus + hippocampus (海马体) + the single neuron
    // inference instance (owned by encephalon). The embedded
    // encephalon is the ONLY place shadow gets inference from — no
    // direct neuron dependency, no second runtime. Protocol note:
    // shadow ↔ encephalon is process-internal by design; A2A is the
    // encephalon's *external* agent protocol only.
    // ⚠️ **脑面地址随 `BuildOptions` 进去**（不再有「boot 前写进程环境」那一格）——
    //
    // 海马体是大脑 boot 时建的那**一份** ⇒ ⇒ 它要本地推理就指**大脑那张面**
    // （用户 2026-11-08：「所有的本地推理任务都应该由大脑中的 neuron 提供」）
    // ⇒ ⇒ 桌面端只做一件事：把**脑面地址**告诉大脑
    // ⇒ ⇒ 桌面端自己**不**起第二个运行时，也**不**直接依赖 neuron crate。
    //
    // ⚠️ **钥匙不在这一格** —— 大脑手里那把 admin token 就是它（同一个
    // `desktop_admin_token()`）⇒ ⇒ 秘密只活在**进程堆里**，不落进程环境。

    let stack = tauri::async_runtime::block_on(encephalon::Embedded::boot(
        // ⚠️ **不再有 :8085**（2026-11-03）—— neuron 改成 **router-only**
        // （它不再自己监听一个口）⇒ ⇒ 桌面的推理面由**统一入口**挂在
        // **脑面**（回环上系统分配的那个口）上 ⇒ ⇒ 流量是 大脑 → 大脑 → 叶区，与移动端一致。
        encephalon::EmbeddedConfig {
            // 桌面端**从不**在这里注册云端 LLM 上游 —— 桌面走的是
            // `/model/default` 那条 HTTP 面（大脑侧的 lobe 路由），
            // 不是把引擎塞进 neuron's 派发表。
            //
            // ⚠️ **不再有 `neuron_port`**（2026-11-03）—— neuron 改成了
            // **router-only**（不再自己监听一个口，推理走大脑那张面）⇒ ⇒
            // 那个字段被删了 ⇒ ⇒ 桌面端还写它就编不过（E0560）⇒ ⇒ 这里
            // 去掉它。neuron 的面由**统一入口**挂在脑面上（见
            // `encephalon_http.rs`）。
            llm_provider: None,
            // 模型库落点不覆盖（`None` = `$HOME/.neuron/models`）——
            // 桌面进程有 `$HOME`，默认落点可写，已下载的模型库不挪窝
            // （挪了会把历史下载全部「变成没下载」）。手机那一侧才
            // 从 `data_dir` 派生（Android 进程没有 `$HOME`）。
            model_dir: None,
        },
    ))
    .expect("boot embedded encephalon");
    // ⚠️ **不再问 neuron 的监听地址**（2026-11-03）—— router-only 形态下
    // neuron **没有**独立 listener（那个方法已被删掉 ⇒ ⇒ 桌面端还调它就
    // 编不过，E0599）⇒ ⇒ 推理面由**统一入口**挂在脑面上。
    tracing::info!("encephalon embedded; the neuron face is mounted on the brain face");

    // 把大脑挂成 HTTP 面 —— Tauri 构建里大脑是嵌在进程内的、
    // **没有起 HTTP 面**（`Embedded::boot()` 只起了 neuron 的 listener），
    // 前端够不到大脑，桌面对话就只能直连 neuron（绕过大脑和叶区）。
    //
    // 这一段把「大脑 + neuron（根）+ 海马体（/hippocampus）」合成一台
    // 形状与独立大脑完全一致的服务，桌面的通信因此真正走
    // 大脑 → 大脑 → 叶区。见 `encephalon_http.rs`。
    // The desktop settings page can point the hippocampus at another
    // directory (config.json -> hippocampus_data_dir). The encephalon
    // builds its hippocampus state at **boot**, so reading it once here
    // is enough; a changed setting needs a desktop restart.
    let secure_auth = Arc::new(SecureAuth::new());
    // ⚠ **桌宠设置**（2026-12-25）—— 盘上那份是真源 ⇒ ⇒ 启动时先灌进运行时。
    //    ⚠ **默认关** ⇒ ⇒ 新装与升级后首次启动**都不显示**桌宠窗。
    let pet_config = tauri::async_runtime::block_on(secure_auth.get_pet_config());
    pet_settings::init_from_config(&pet_config);
    let configured_root = tauri::async_runtime::block_on(secure_auth.get_hippocampus_data_dir());
    // ⚠️ The configured root is probed **now**, not just when it was saved:
    // a path that worked yesterday may be gone today (an unplugged drive).
    // Handing an unusable root to the encephalon would panic the HTTP-face
    // task ⇒ ⇒ the frontend would read "the brain is unreachable" ⇒ ⇒
    // the real reason swapped for another one.
    let (hippocampus_data_dir, hippocampus_boot) = match configured_root.clone() {
        Some(root) => match probe_storage_root(std::path::Path::new(&root)) {
            Ok(()) => (Some(root.clone()), HippocampusBoot::Using(root)),
            Err(reason) => {
                // ⚠️ Rust has **no** adjacent-string-literal concatenation
                // (unlike C) ⇒ ⇒ a continued `"…" \` + `"…"` pair is a
                // syntax error ⇒ ⇒ concat! it is.
                tracing::error!(
                    concat!(
                        "hippocampus storage root {} is unusable ({}); ",
                        "falling back to the default root"
                    ),
                    root,
                    reason
                );
                (None, HippocampusBoot::Degraded { reason })
            }
        },
        // **没有配置过** ⇒ ⇒ 2026-11-13 用户拍板：默认落在**可执行二进制同目录**
        // （便携布局）；但**老位置里已经有数据的继续用它** —— 换默认位置会让
        // 老用户的记忆「看起来消失」（数据还在，只是没人去读）。
        None => match default_hippocampus_root() {
            Some(root) => match probe_storage_root(std::path::Path::new(&root)) {
                Ok(()) => (Some(root), HippocampusBoot::Default),
                Err(reason) => {
                    // ⚠️ 便携目录不可写（比如装在 Program Files）⇒ ⇒ 退回平台
                    // 默认，并把原因说出来 —— 交给大脑一个不可写的根会 panic。
                    tracing::error!(
                        concat!(
                            "default hippocampus root {} is unusable ({}); ",
                            "falling back to the platform data directory"
                        ),
                        root,
                        reason
                    );
                    (
                        dirs::data_dir().map(|d| {
                            d.join("shadow").join("lance").display().to_string()
                        }),
                        HippocampusBoot::Degraded { reason },
                    )
                }
            },
            None => (None, HippocampusBoot::Default),
        },
    };
    // The encephalon face's status handle — written by the boot path, read
    // by the UI.
    //
    // ⚠️ Why it exists: the frontend talks to **the address this process
    // actually bound** ⇒ ⇒ the UI still has to be able to say whether
    // **our** face is up (and why not, when it isn't). The handle is how
    // the UI learns that.
    // ⚠️ 初值是**请求**的地址（`127.0.0.1:0`）⇒ ⇒ **不是一个能连的地址**
    //    ⇒ ⇒ 真正的地址在 bind 成功后写进来（`BrainFaceHandle::set_bound`）。
    let brain_face = BrainFaceHandle::new(encephalon_http::BIND_ADDR.to_string());
    // ⚠️ **「切到远端大脑」的开关** —— 必须在 `serve` 之前应用：
    // 那个口上坐谁（本地大脑面 / 零信任代理）是 serve 启动时定死的。
    // 设置页那份配置完整 ⇒ 显式 setter 生效（赢过 env）；否则 env 照旧。
    ziti_client_config::apply_at_startup();
    {
        let stack = stack.clone();
        let face = brain_face.clone();
        tauri::async_runtime::spawn(async move {
            encephalon_http::serve(&stack, hippocampus_data_dir, face).await;
        });
    }

    // ⚠ **把向量端点递给海马体**（2026-12-21）—— 脑面的口是**系统当场分配**的
    // ⇒ ⇒ 每次重启都换一个口 ⇒ ⇒ 冻在海马体启动那一刻的地址会失联 ⇒ ⇒ 请求
    // 失败 ⇒ ⇒ 静默回落 hash-bag（失败长得像成功）⇒ ⇒ **用时取**，不是启动时取。
    {
        let sync = std::sync::Arc::new(embedding_endpoint::EmbeddingEndpointSync::new());
        tauri::async_runtime::spawn(async move {
            sync.run_forever(crate::provider_manager::brain_client()).await;
        });
    }

    let gateway: Arc<encephalon::gateway::DataGateway> = stack.gateway().clone();
    // JDM editor (`/jdm-editor` page) calls `jdm_try_run_rule`
    // which delegates to `DataGateway::try_run_graph` — that builds
    // a fresh ZenRuleEngine per call (no global state needed on
    // the data gateway side). The data gateway hot path uses the
    // broadcaster (notify_tx) but not the JDM editor; we leave
    // the hot-path engine set to None here.
    let encephalon = stack.encephalon().clone();
    let embedded_stack = stack.clone();

    let app_state = AppState {
        encephalon: encephalon.clone(),
        gateway: gateway.clone(),
        ws_client: Arc::new(MtlsWebSocketClient::new()),
        model_storage: Arc::new(EncryptedStorage::new()),
        secure_auth: secure_auth.clone(),
        opencode_manager: Arc::new(OpenCodeManager::new()),
        acp_dispatcher: AcpDispatcher::with_defaults(),
        worktree_manager: Arc::new(WorktreeManager::new()),
        result_manager: Arc::new(
            ResultMgr::with_default_base_dir()
                .unwrap_or_else(|_| ResultMgr::new(std::env::temp_dir().join("shadow-results"))),
        ),
        // Computer-use (RPA): mouse + keyboard + screenshot. Default
        // OFF; the env var SHADOW_COMPUTER_USE_ENABLED=1 must be set
        // by the user at launch time. If construction fails (no
        // input backend on this platform, build with `enigo`'s
        // Computer-use (RPA): mouse + keyboard + screenshot. gate
        // defaults OFF; the env var SHADOW_COMPUTER_USE_ENABLED=1
        // must be set by the user at launch time. `ComputerUse::new`
        // is infallible: if enigo can't bind on this platform
        // (headless CI runner), the instance is permanently disabled
        // — every mouse/keyboard call returns Disabled.
        computer_use: Arc::new(
            ComputerUse::new().unwrap_or_else(|_| unreachable!("ComputerUse::new is infallible")),
        ),
        // Feishu MCP for the document-use surface (DOC-01..DOC-05). When
        // FEISHU_APP_ID + FEISHU_APP_SECRET are set we use the real
        // open-lark backend; otherwise we fall back to the in-memory
        // MockFeishu so the wiring stays usable (every tool call then
        // returns FeishuError::Disabled because FEISHU_ENABLED defaults
        // off without the env vars).
        feishu_mcp: Arc::new({
            let ops: Arc<dyn FeishuOps> = match std::env::var("FEISHU_APP_ID") {
                Ok(_) => match OpenLarkFeishu::from_env() {
                    Ok(c) => Arc::new(c) as Arc<dyn FeishuOps>,
                    Err(e) => {
                        tracing::warn!(
                            "FEISHU_APP_ID set but OpenLarkFeishu::from_env failed ({e}); \
                             falling back to MockFeishu — every tool call will \
                             return FeishuError::Api"
                        );
                        Arc::new(MockFeishu::default())
                    }
                },
                Err(_) => Arc::new(MockFeishu::default()),
            };
            FeishuMcp::new(ops)
        }),
        recording_store: Arc::new(recording::RecordingStore::new()),
        // Provider management (大脑): presets need only an API key; model
        // lists are fetched per provider and refreshed every 10 min.
        provider_manager: Arc::new(provider_manager::new_manager()),
        embedded_stack: embedded_stack.clone(),
        hippocampus_boot: hippocampus_boot.clone(),
        brain_face: brain_face.clone(),
        workflow_state: Arc::new(tokio::sync::Mutex::new(WorkflowState {
            approved_tasks: std::collections::HashMap::new(),
            rejected_tasks: std::collections::HashMap::new(),
        })),
    };

    // Global shortcuts (keyboard chords + Mi Bluetooth remote buttons):
    // one leaked instance is shared between the managed state and the
    // raw WH_KEYBOARD_LL callback, so gk_set_bindings updates are seen
    // by the hook immediately (same Arc<Inner> on both sides).
    let global_keys_state: &'static global_keys::GlobalKeysState =
        Box::leak(Box::new(global_keys::GlobalKeysState::new()));

    // ⚠️ **单实例插件：测试档** —— `TAURI_TEST_NO_SINGLE_INSTANCE` 存在 ⇒ ⇒
    //    **整个插件都不注册**（不是只跳回调）。
    //
    // ⚠️ **为什么必须整块跳**（2026-12-25 实测出来的）—— 插件在 `setup` 里建的是
    //    一把**按 app 标识命名**的互斥体（`{identifier}-sim`）⇒ ⇒ 第二个实例
    //    一看到它已存在 ⇒ ⇒ **直接 `std::process::exit(0)`**（**静默，无日志**）
    //    ⇒ ⇒ 回调里那个 `return` **根本轮不到** ⇒ ⇒ 旧写法「只跳回调」
    //    ＝ **测试档根本起不来第二个实例**。
    //    `[实测]` 2026-12-25：机器上装着的那一版在跑时，测例这一侧在脑启动完之后
    //    **静默退出**（日志里连一句 warn 都没有）⇒ ⇒ 真因就是这一格。
    //
    // ⚠️ **意图一个字没改** —— 旧注释写的就是「测试档要起一个**干净的第二实例**」
    //    ⇒ ⇒ 现在这句注释才**真的成立**（不是新语义，是把断掉的那截接回去）。
    let allow_multi_instance = std::env::var("TAURI_TEST_NO_SINGLE_INSTANCE").is_ok();
    let mut builder = tauri::Builder::default();
    if !allow_multi_instance {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.set_focus();
            }
        }));
    }
    builder
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_wdio_webdriver::init())
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_updater::Builder::new().build())
        // v2.9 — 后台运行补齐：开机自启（macOS 用 LaunchAgent，参数留空 =
        // 就是启动 App 本体）＋ 系统通知（窗口藏在托盘时给长任务留个出口）。
        // ⚠️ 通知插件的 default 权限集已进 capabilities/default.json；
        // 自启只是「登录时拉起」，不改变关窗进托盘的现有语义。
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec![]),
        ))
        .plugin(tauri_plugin_notification::init())
        .manage(app_state)
        .manage(mic::MicState::default())
        .manage(vr_glasses::VrGlassesState::default())
        .manage(global_keys_state.clone())
        .setup(move |app| {
            if let Err(e) = setup_tray(app) {
                tracing::error!("Failed to setup tray: {}", e);
            }

            // ⚠️ **启动时的桌宠** —— **按持久化设置决定**（2026-12-25 桌宠可控面）。
            //    ⚠️ **默认关** ⇒ ⇒ 新装与升级后首次启动**都不显示**桌宠窗；
            //    ⇒ ⇒ 用户要它 ⇒ ⇒ 去设置里开（或托盘那一项）。
            if pet_settings::effective_visible() {
                if let Err(e) = pet_window::open_pet(app.handle()) {
                    tracing::error!("启动叫起床宠失败：{e}");
                }
            } else {
                tracing::info!("桌宠默认关闭（设置里可以打开）");
            }

            // Low-level keyboard hook for global shortcuts + Bluetooth
            // remote buttons (Windows). Runs after the AppHandle exists
            // so the hook thread can emit gk-trigger / gk-capture.
            global_keys::install(global_keys_state, app.handle().clone());

            let main_window = app.get_webview_window("main");
            if let Some(window) = main_window {
                let window_clone = window.clone();
                window.on_window_event(move |event| {
                    if let WindowEvent::CloseRequested { api, .. } = event {
                        api.prevent_close();
                        // ⚠️ **形象恒在** —— 主窗口一关 ⇒ ⇒ **只**是主窗口
                        //    不在场了 ⇒ ⇒ 桌宠**照旧**在那只小窗里（桌面最上层）。
                        let _ = window_clone.hide();
                    }
                });
            }

            // ⚠️ **关键词唤醒的监督**（2026-12-20）—— 「形象在不在」
            //    ⇒ ⇒ 「引擎该不该在跑」⇒ ⇒ 形象没了就收麦（不许白占麦）。
            wake::spawn_supervisor(app.handle().clone());

            let app_handle = app.handle().clone();
            // In-process encephalon is already initialised; nothing
            // async to spawn here. (The old sidecar spawn is
            // gone — see commit f200f93 for the deletion history.)
            let _ = app_handle;

            // Periodic model refresh: every enabled provider's /models
            // endpoint is re-fetched every 10 minutes so the cached model
            // lists track what the provider actually serves.
            let refresh_manager = app.state::<AppState>().provider_manager.clone();
            tauri::async_runtime::spawn(async move {
                refresh_manager.start_refresh_loop(std::time::Duration::from_secs(10 * 60));
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            show_window,
            // **重启应用**（2026-11-13）：记忆存储迁移完成后必须重启 ——
            // 大脑的存储根只在 boot 时读一次 ⇒ ⇒ 新根要下一次启动才生效。
            // 用 core 的 `AppHandle::restart()`（Tauri 2 自带，不必加插件）。
            restart_app,
            hide_window,
            minimize_window,
            // 这台机器的 admin token（脑面认它）—— 前端要拿它去带
            // `X-Admin-Token`。⚠️ 别把它打进日志。
            admin_token::get_admin_token,
            // ── 应用信息（2026-12-21）────────────────────────────────
            // 设置页「系统」节那张卡：版本 / 构建时间 / 构建提交 / 平台。
            // 纯只读、零参数 —— 「这一版是什么时候、从哪个提交编出来的」。
            app_info::app_build_info,
            // **设备是不是静音了**（媒体音量 0 / 端点被 mute）—— 三态，
            // 「查不到」是第三态（不是「有声音」）⇒ ⇒ 前端据此决定要不要
            // 白烧一次 TTS 算力。⚠️ 查不到时**按「有声音」处理**。
            device_audio::device_audio_state,
            devices::enumerate_audio_devices,
            // 「切到远端大脑」的开关（零信任客户端模式，重启后生效）。
            ziti_client_config::ziti_client_get_config,
            ziti_client_config::ziti_client_set_config,
            // 这次启动**实际在用**的模式（设置页徽章读它，不读勾选框）。
            ziti_client_config::ziti_client_runtime_mode,
            // JDM editor dry-run + publish (registered here —
            // they were defined but never wired before).
            jdm_try_run_rule,
            jdm_register_rule,
            toggle_window_visibility,
            discover_resonance,
            resolve_resonance,
            // ── 局域网大脑共享（第 0 刀地基）────────────────────────────
            // ⚠️ **默认关**：共享面与自报只在用户显式开启之后才在位。
            lan_shared_status,
            lan_shared_set_enabled,
            lan_shared_identity,
            lan_shared_list,
            lan_shared_add_current_peer,
            lan_shared_remove,
            lan_shared_browse,
            // ── 数字人（mirage）—— 帧 → canvas ──────────────────────────
            // ⚠️ **主路是 rlib**（规格 §3.1）⇒ ⇒ 这里**不过 C ABI**。
            mirage_avatar::mirage_avatar_status,
            mirage_avatar::mirage_avatar_frame,
            mirage_avatar::mirage_avatar_frame_profile,
            // ⚠️ **口型那一对** —— 喂 PCM ＋ 清口型音频（「TTS 出声 ⇒ 嘴动」）。
            mirage_avatar::mirage_avatar_push_pcm,
            mirage_avatar::mirage_avatar_lipsync_reset,
            mirage_avatar::mirage_avatar_set_pose,
            mirage_avatar::mirage_avatar_play_motion,
            mirage_avatar::mirage_avatar_reset,
            // ── 桌宠（透明背景的桌面宠物）────────────────────────────
            // ⚠️ **窗体在 Rust 那一侧**（透明/无边框/置顶/不进任务栏）
            //    ⇒ ⇒ 前端只管画那一块画布。
            pet_window::pet_window_open,
            pet_window::pet_window_close,
            pet_window::pet_window_toggle,
            // ⚠️ **桌宠现在看得见吗** —— 应用里那一格靠它判断
            //    「是不是已经有第二份形象了」（形象恒在 ⇒ 只有一份）。
            pet_window::pet_window_visible,
            // ── 桌宠设置（开关／大小／帧率 ＋ 游戏模式）──────────────────
            // ⚠️ **真相源在 Rust 那一侧**（config.json 的 pet 那一格）
            //    ⇒ ⇒ 前端只调接口，不在 localStorage 里存第二份。
            pet_settings::pet_settings_get,
            pet_settings::pet_settings_set_enabled,
            pet_settings::pet_settings_set_size,
            pet_settings::pet_settings_set_fps,
            pet_settings::pet_settings_set_game_mode,
            // ⚠️ **桌宠窗那几项状态**（可见／置顶／占不占焦点／主窗在场）
            //    ⇒ ⇒ 装机机器判据从这里取**真值**（不是前端猜的）。
            pet_window::pet_window_state,
            // ── 关键词唤醒（2026-12-20）────────────────────────────────
            // ⚠️ **状态读数／推配置／显式收／取待发的话** —— 四个命令。
            //    「始终开启」那把钥匙在原生侧（形象在不在）⇒ ⇒
            //    前端**没有**开关可拨（也不该有）。
            wake::wake_status,
            wake::wake_configure,
            wake::wake_stop,
            wake::wake_pending,
            // ── 自然动作层（2026-12-18）—— 会挑动作 ＋ 「现在在播哪条」 ──
            mirage_avatar::mirage_avatar_natural_enabled,
            mirage_avatar::mirage_avatar_natural_speaking,
            mirage_avatar::mirage_avatar_natural_state,
            // ── 用户事件（2026-12-19）—— 发消息／说话 ⇒ ⇒ 形象转一圈 ──
            // ⚠️ **客户端只报事件**（不传动作 id）⇒ ⇒ 判定与冷却全在 mirage 侧。
            mirage_avatar::mirage_avatar_user_event,
            // ── 动作库管理（2026-12-19）—— 清单／导入／删除／改名 ──────────
            // ⚠️ **库在 mirage 侧** ⇒ ⇒ 这五条只是薄壳（不许自己管目录）。
            // ⚠️ **没有「换一个库」这一格** —— 库根由 mirage 决定（不许客户端拼路径）。
            mirage_motion_library::motion_library_root,
            mirage_motion_library::motion_library_list,
            mirage_motion_library::motion_library_register,
            mirage_motion_library::motion_library_delete,
            mirage_motion_library::motion_library_rename,
            // ⚠️ **按 id 播一条**（预览走这一条）—— 内置与用户动作同域唯一。
            mirage_avatar::mirage_avatar_play_motion_id,
            // ── 局域网大脑共享（第 1 刀）───────────────────────────────
            lan_shared_pair_begin,
            lan_shared_pair_claims,
            lan_shared_pair_decide,
            lan_shared_pair_list,
            lan_shared_pair_revoke,
            lan_shared_pair_claim,
            lan_shared_peer_infer,
            lan_shared_audit_list,
            lan_shared_capabilities,
            encephalon_status,
            ws_connect,
            ws_send,
            ws_disconnect,
            ws_reconnect,
            encrypt_value,
            decrypt_value,
            identity_export,
            identity_import,
            set_master_key,
            add_model_provider,
            list_model_providers,
            delete_model_provider,
            set_password,
            get_machine_id,
            verify_password,
            save_db_config,
            get_db_config,
            is_setup_complete,
            fetch_provider_models,
            save_provider_config,
            get_provider_config,
            update_setup_step,
            get_setup_step,
            get_hippocampus_storage,
            set_hippocampus_storage,
            get_brain_face_status,
            mark_setup_complete,
            opencode_launch,
            opencode_check_installed,
            opencode_install,
            opencode_stop,
            opencode_list_instances,
            opencode_create_session,
            opencode_send_message,
            acp_list_agents,
            acp_dispatch_task,
            worktree_create,
            worktree_delete,
            worktree_get,
            workflow_start_planning,
            approve_task,
            reject_task,
            workflow_execute_step,
            encephalon_publish_demo,
            video_source::enumerate_uvc,
            video_source::probe_capabilities,            device_notifications::notification_read_events,

            video_source::push_gateway,
            video_source::sync_health,
            video_source::camera_capture,
            video_source::camera_formats,
            mic::mic_record_start,
            mic::mic_record_stop,
            voice::voice_transcribe_local,
            vr_glasses::vr_glasses_launch,
            vr_glasses::vr_glasses_stop,
            vr_glasses::vr_glasses_status,
            result_init,
            result_commit,
            result_history,
            recording_start,
            recording_stop,
            recording_status,
            recording_events,
            recording_list,
            recording_report,
            document_load,
            document_save,
            document_publish_feishu,
            document_set_feishu_enabled,
            document_feishu_enabled,
            document_load_snapshot,
            document_save_snapshot,
            // 会话历史落盘（桌面端 Tauri 形态）—— 历史不再只住 WebView 的
            // localStorage：Tauri 下落 `config_dir/shadow/conversation-history.json`。
            conversation_history::conversation_history_read,
            conversation_history::conversation_history_write,
            conversation_history::conversation_history_remove,
            // **数据根**（2026-12-13）—— 「数据在哪」＋「一次性迁移」。
            data_root_info,
            data_root_migrate,
            preview::preview_open,
            preview::preview_close,
            inline_preview::inline_preview_open,
            inline_preview::inline_preview_set_bounds,
            inline_preview::inline_preview_close,
            inline_preview::inline_preview_fetch_markdown,
            computer_use::cu_screenshot,
            computer_use::cu_mouse_click,
            computer_use::cu_mouse_move,
            computer_use::cu_mouse_scroll,
            computer_use::cu_keyboard_type,
            computer_use::cu_keyboard_combo,
            computer_use::cu_set_enabled,
            computer_use::cu_get_enabled,
            #[cfg(target_os = "windows")]
            computer_use::cu_list_ui_elements,
            #[cfg(target_os = "windows")]
            computer_use::cu_click_ui_by_name,
            #[cfg(target_os = "windows")]
            computer_use::cu_read_ui_text,
            #[cfg(target_os = "windows")]
            computer_use::cu_set_ui_value,
            #[cfg(target_os = "windows")]
            computer_use::cu_snapshot_ui_tree,
            #[cfg(target_os = "windows")]
            computer_use::cu_click_ui_by_ref,
            #[cfg(target_os = "windows")]
            computer_use::cu_read_ui_by_ref,
            #[cfg(target_os = "windows")]
            computer_use::cu_set_ui_value_by_ref,
            provider_manager::provider_presets,
            provider_manager::provider_list,
            provider_manager::provider_add_preset,
            provider_manager::provider_add_custom,
            provider_manager::provider_remove,
            provider_manager::provider_set_enabled,
            provider_manager::provider_set_api_key,
            provider_manager::provider_update_custom,
            provider_manager::provider_select_model,
            provider_manager::provider_refresh,
            provider_manager::provider_refresh_all,
            // 「外部工具的模型配置」—— 读 opencode / Claude Code / Codex 的
            // 配置装载进大脑，以及把大脑里的供应商写回那些工具。
            external_tools::external_tools_scan,
            external_tools::external_tools_import,
            external_tools::external_tools_export,
            provider_manager::provider_preview_fetch,
            global_keys::gk_set_bindings,
            global_keys::gk_start_capture,
            global_keys::gk_stop_capture,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

/// **重启应用** —— 记忆存储迁移完成后客户端调用它让新根生效。
///
/// ⚠️ `restart()` 会走 `RunEvent::ExitRequested/Exit`（从非主线程调用时）
/// ⇒ ⇒ 优雅退出那一套（端点释放、临时文件）照跑。
#[tauri::command]
/// **本地存储（记忆）的默认根** —— **数据根**下的 `lance/`。
///
/// ⚠️ 2026-12-13（用户逐字：「后续打包的 release 版本不会删除用户的数据
///    就可以了」）：旧实现把默认根放在 **exe 同目录** ⇒ ⇒ 那是**安装目录**
/// ⇒ ⇒ 升级时安装目录**整体被替换** ⇒ ⇒ 记忆「升级即丢」。
/// ⇒ ⇒ 现在：**数据根优先**（release 档＝`%APPDATA%\shadow\lance`）⇒ ⇒
/// 老位置**有数据就用老的**（数据优先于布局）⇒ ⇒ 全新安装落数据根。
fn default_hippocampus_root() -> Option<String> {
    let resolved = data_root::resolve_all();
    Some(resolved.memory_root.display().to_string())
}

/// **数据根的现状** —— 界面显示「你的数据在哪」用的只读视图。
#[tauri::command]
fn data_root_info() -> serde_json::Value {
    let p = data_root::resolve_all();
    serde_json::json!({
        "root": p.root.display().to_string(),
        "portable": p.portable,
        "providers_file": p.providers_file.display().to_string(),
        "flow_dir": p.flow_dir.display().to_string(),
        "model_defaults_file": p.model_defaults_file.display().to_string(),
        "log_dir": p.log_dir.display().to_string(),
        "identity_dir": p.identity_dir.display().to_string(),
        "tasks_file": p.tasks_file.display().to_string(),
        "config_file": p.config_file.display().to_string(),
        "admin_key_file": p.admin_key_file.display().to_string(),
        "control_plane_db": p.control_plane_db.display().to_string(),
        "memory_root": p.memory_root.display().to_string(),
        "results_dir": p.results_dir.display().to_string(),
        // ⚠️ **老位置** —— 设置页的「迁移」入口用它做源。
        "legacy_roots": data_root::legacy_user_roots()
            .iter()
            .map(|p| p.display().to_string())
            .collect::<Vec<_>>(),
    })
}

/// **把老位置的数据迁到数据根** —— 复制 → 校验 → 切换 → **旧目录保留**。
///
/// ⚠️ **不搬** identity／secrets／admin.key（搬 ＝ 换账号）—— 判据在
/// `data_root::NEVER_MIGRATED` 里。
///
/// ⚠️ 设置页那个「显式一次性迁移」入口的**后端**就在这里（前端那一格是
/// 另一刀：`shadow-desktop/src` 不在本刀的文件归属内）。
#[tauri::command]
fn data_root_migrate(legacy_root: String) -> Result<data_root::MigrationReport, String> {
    let legacy = std::path::PathBuf::from(legacy_root);
    let root = data_root::root();
    data_root::migrate_to_data_root(&legacy, &root)
}

/// 重启整个应用（迁移完成后的那一步）。
///
/// ⚠️ **`#[tauri::command]` 缺了会直接编不过**（`generate_handler!` 引用
/// 的是它生成的 `__cmd__restart_app` 宏 ⇒ 报「cannot find macro」）——
/// 而只跑前端测试（vitest/tsc）看不出来。2026-11-13 补：上一笔只加了
/// 函数本体与 handler 登记，漏了属性 ⇒ HEAD 上桌面 crate 编译红。
#[tauri::command]
fn restart_app(app: tauri::AppHandle) {
    app.restart();
}

/// 把主窗口叫回来 —— **只**管主窗口（形象恒在那只小窗里 ⇒ 不受影响）。
#[tauri::command]
fn show_window(app: tauri::AppHandle) -> Result<(), String> {
    pet_window::show_main(&app);
    Ok(())
}

/// 把主窗口收起来 —— **只**管主窗口（形象**还在**桌面最上层）。
#[tauri::command]
fn hide_window(app: tauri::AppHandle) -> Result<(), String> {
    pet_window::hide_main(&app);
    Ok(())
}
/// Tauri command: dry-run a JDM graph against an input snapshot
/// without going through the hot path. The JDM editor page
/// (`src/pages/JdmEditorPage.tsx`) calls this with the
/// currently-edited graph (GoRules JDM JSON) + a sample input;
/// the data gateway (in-process in the Tauri shell) builds a fresh
/// `ZenRuleEngine`, evaluates, and returns the
/// `DecisionOutcome`. No global state is mutated.
///
/// Wire format:
/// `(graph: serde_json::Value, input: serde_json::Value)
///  -> Result<serde_json::Value, String>`
/// where the Ok value is the `DecisionOutcome` serialized. The
/// error string is a human-readable reason ("graph parse: …",
/// "evaluate: …", etc.).
#[tauri::command]
fn jdm_try_run_rule(
    graph: serde_json::Value,
    input: serde_json::Value,
) -> Result<serde_json::Value, String> {
    encephalon::gateway::DataGateway::try_run_graph(graph, &input)
        .map(|o| serde_json::to_value(o).map_err(|e| e.to_string()))
        .map_err(|e| e.to_string())?
}

#[tauri::command]
fn jdm_register_rule(
    state: tauri::State<'_, AppState>,
    rule_id: String,
    graph: serde_json::Value,
) -> Result<(), String> {
    // Publish: store the graph on the embedded data gateway. Hot path
    // picks it up next sensor event automatically.
    state.gateway.register_rule(rule_id, graph)
}

#[tauri::command]
fn minimize_window(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("main") {
        window.minimize().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn toggle_window_visibility(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("main") {
        if window.is_visible().unwrap_or(false) {
            window.hide().map_err(|e| e.to_string())?;
        } else {
            window.show().map_err(|e| e.to_string())?;
            window.set_focus().map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

#[tauri::command]
async fn discover_resonance() -> Result<Vec<mdns::DiscoveredService>, String> {
    mdns::discover_resonance().await
}

#[tauri::command]
async fn resolve_resonance(name: String) -> Result<Option<mdns::DiscoveredService>, String> {
    mdns::resolve_service(&name).await
}

#[tauri::command]
async fn encephalon_status(state: State<'_, AppState>) -> Result<serde_json::Value, String> {
    Ok(serde_json::json!({
        "bus_receivers": state.encephalon.bus.receiver_count(),
        "gateway_sensor_count": state.gateway.sensor_count(),
        "gateway_sensors": state.gateway.sensor_names(),
        "gateway_video_cameras": state.gateway.video_cameras(),
        "encephalon_attached": state.encephalon.encephalon.is_some(),
    }))
}

#[tauri::command]
async fn encephalon_publish_demo(
    state: State<'_, AppState>,
    topic: String,
    message: String,
) -> Result<usize, String> {
    state
        .encephalon
        .broadcast_event(
            AgentId::from("shadow-desktop-demo"),
            topic,
            Tse::Delta { text: message },
        )
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn ws_connect(
    state: State<'_, AppState>,
    app: tauri::AppHandle,
    url: String,
    client_cert: Option<String>,
    client_key: Option<String>,
) -> Result<(), String> {
    let cert_tuple = match (client_cert, client_key) {
        (Some(cert), Some(key)) => {
            let cert_bytes = base64_decode(&cert);
            let key_bytes = base64_decode(&key);
            cert_bytes.zip(key_bytes)
        }
        _ => None,
    };
    state.ws_client.connect(app, url, cert_tuple).await
}

#[tauri::command]
async fn ws_send(state: State<'_, AppState>, message: String) -> Result<(), String> {
    state.ws_client.send(message).await
}

#[tauri::command]
async fn ws_disconnect(state: State<'_, AppState>) -> Result<(), String> {
    state.ws_client.disconnect().await;
    Ok(())
}

#[tauri::command]
async fn ws_reconnect(state: State<'_, AppState>) -> Result<(), String> {
    state.ws_client.reconnect().await
}

#[tauri::command]
fn encrypt_value(value: String, passphrase: String) -> Result<String, String> {
    crypto::encrypt_value(&value, &passphrase)
}

#[tauri::command]
fn decrypt_value(encrypted: String, passphrase: String) -> Result<String, String> {
    crypto::decrypt_value(&encrypted, &passphrase)
}

/// 账号身份目录 —— 与大脑用的是**同一个**目录。
///
/// 大脑在 `encephalon_http.rs` 里把自己的身份目录指到这里，所以桌面读到
/// 的账号和大脑手上的账号是同一个。
fn desktop_identity_dir() -> Result<std::path::PathBuf, String> {
    dirs::config_dir()
        .map(|d| d.join("shadow").join("identity"))
        .ok_or_else(|| "no config directory on this machine".to_string())
}

// ── 局域网大脑共享（第 0 刀地基）──────────────────────────────────────────
//
// ⚠️ **默认关** —— 共享面与自报都**只在用户显式开启之后**才在位
// ⇒ ⇒ 桌面端启动时**不广播**、**不开**共享面。
// ⚠️ **脑面一个字都不许动** —— 它仍然只绑回环 ＋ 端口 0（判据 B1 钉着）。

/// 局域网大脑共享 —— 状态（给设置页那一格）。
#[tauri::command]
async fn lan_shared_status() -> serde_json::Value {
    lan_shared::status_json().await
}

/// 局域网大脑共享 —— 开关（**默认 false**；开 ⇒ 起共享面 ＋ 开始自报）。
#[tauri::command]
async fn lan_shared_set_enabled(enabled: bool) -> Result<serde_json::Value, String> {
    lan_shared::set_enabled(enabled).await
}

/// 局域网大脑共享 —— 当前网络身份（**只读展示**；读不到的维是 null）。
#[tauri::command]
async fn lan_shared_identity() -> serde_json::Value {
    lan_shared::identity_json()
}

/// 局域网大脑共享 —— 白名单条目列表。
#[tauri::command]
async fn lan_shared_list() -> serde_json::Value {
    lan_shared::list_json()
}

/// 局域网大脑共享 —— 「把当前对端加入白名单」（**一键**；用户不手输网段）。
#[tauri::command]
async fn lan_shared_add_current_peer(
    peer_device_id: String,
    peer_name: Option<String>,
) -> Result<serde_json::Value, String> {
    lan_shared::add_current_peer(peer_device_id, peer_name)
}

/// 局域网大脑共享 —— 删一条白名单条目（**用户显式点的**那一条）。
#[tauri::command]
async fn lan_shared_remove(entry_id: String) -> Result<serde_json::Value, String> {
    lan_shared::remove_entry(entry_id)
}

/// 局域网大脑共享 —— 扫局域网里的对端大脑。
#[tauri::command]
async fn lan_shared_browse(timeout_ms: u64) -> Result<serde_json::Value, String> {
    lan_shared::browse_peers(timeout_ms).await
}

// ── 局域网大脑共享（第 1 刀：配对 ＋ 能力项授权 ＋ 消费侧）────────────
//
// ⚠️ **命令名与契约 §6.1 逐字一致** ⇒ ⇒ 前端那一份
//    （`lanSharedClient.ts`）不许另起名字。
// ⚠️ 契约 §6.1 只列了 6 条，本端多出 3 条（`lan_shared_pair_claim`／
//    `lan_shared_audit_list`／`lan_shared_capabilities`）—— 理由见
//    `lan_shared/mod.rs` 里那段注释（消费侧入口 ＋ 审计只读查询 ＋ 能力词表同源）。

/// 局域网大脑共享 —— 生成一次性配对码（本地生成，**不发网络**）。
#[tauri::command]
fn lan_shared_pair_begin(ttl_seconds: Option<u64>) -> Result<serde_json::Value, String> {
    lan_shared::pair_begin(ttl_seconds)
}

/// 局域网大脑共享 —— 本机待确认的认领。
#[tauri::command]
fn lan_shared_pair_claims() -> Result<serde_json::Value, String> {
    lan_shared::pair_claims()
}

/// 局域网大脑共享 —— 人工确认 ＋ 能力勾选。
#[tauri::command]
fn lan_shared_pair_decide(
    claim_id: String,
    decision: String,
    grants: Option<serde_json::Value>,
) -> Result<(), String> {
    lan_shared::pair_decide(claim_id, decision, grants)
}

/// 局域网大脑共享 —— 已建立的配对（授权表）。
#[tauri::command]
fn lan_shared_pair_list() -> Result<serde_json::Value, String> {
    lan_shared::pair_list()
}

/// 局域网大脑共享 —— 吊销一把配对（**立即生效**）。
#[tauri::command]
fn lan_shared_pair_revoke(pair_id: String) -> Result<(), String> {
    lan_shared::pair_revoke(pair_id)
}

/// 局域网大脑共享 —— 消费侧：认领并等票据。
#[tauri::command]
async fn lan_shared_pair_claim(
    peer_device_id: String,
    code: String,
) -> Result<serde_json::Value, String> {
    lan_shared::pair_claim(peer_device_id, code).await
}

/// 局域网大脑共享 —— 消费侧：调用对端的共享推理（**带五枚头 ＋ 签名串**）。
#[tauri::command]
async fn lan_shared_peer_infer(
    peer_device_id: String,
    capability: String,
    body: serde_json::Value,
) -> Result<serde_json::Value, String> {
    lan_shared::peer_infer(peer_device_id, capability, body).await
}

/// 局域网大脑共享 —— 审计的只读查询。
#[tauri::command]
fn lan_shared_audit_list(limit: u64) -> Result<serde_json::Value, String> {
    lan_shared::audit_list(limit)
}

/// 局域网大脑共享 —— 能力项词表 ＋ 路由映射（**与大脑仓同源**）。
#[tauri::command]
fn lan_shared_capabilities() -> Result<serde_json::Value, String> {
    lan_shared::capabilities()
}

/// 导出账号 —— 拿去另一台设备导入。
///
/// ⚠️ **这串东西就是身份本身。** 账号密钥派生出 principal 与默认人格
/// ⇒  whoever 持有它，**就是**那个人（记忆也归那个人）。
///
/// 导出**不经过大脑的 HTTP 面** —— 那张面在 loopback 上，能连上它就
/// 意味着「本机任意进程」，把账号密钥放到那儿等于把身份发出去。
#[tauri::command]
fn identity_export() -> Result<String, String> {
    let account = encephalon::security::identity::AccountIdentity::load_or_create(
        &desktop_identity_dir()?,
    )?;
    Ok(account.export_account())
}

/// 导入账号 —— 这台设备从此是导出方的那个人。
///
/// **交给大脑去做**（`POST /shadow/v1/identity`），因为大脑才是那个
/// 持有身份状态的人：它写文件、换掉进程级身份，大脑立刻就知道自己
/// 是谁了 —— 不用重启大脑。桌面这边不重复写一遍，免得两份身份各说各话。
///
/// ⚠️ `shadowKey` 不是可选的装饰：身份端点挂在 shadow 面上，**跟着
/// `X-Shadow-Key` 一起受保护**（能改「这台机器是谁」的接口不能裸奔）。
#[tauri::command]
async fn identity_import(code: String, shadow_key: String) -> Result<serde_json::Value, String> {
    // ⚠️ **运行时真源** —— 脑面的端口是系统当场分配的 ⇒ ⇒ 编译期没有它
    //    ⇒ ⇒ 还没绑上就**如实报错**（不许拿常量顶上 ⇒ 那是打陌生进程）。
    let addr = crate::brain_face::runtime_addr()
        .ok_or_else(|| "encephalon face is not up yet (no bound address)".to_string())?;
    let url = format!("http://{addr}/shadow/v1/identity");
    let client = reqwest::Client::new();
    // ⚠️ **这把钥匙不能挂在条件里**：`/shadow/v1/identity` 挂在读门后面
    // （`/shadow/v1/*` ⇒ 读门 = shadow ∪ admin），而 `shadow_key` 是前端
    // 传进来的格 —— 一旦它为空，这一发**不带任何凭据** ⇒ 必 401，而用户
    // 看到的是「导入失败」（其实是「没带钥匙」）。
    // ⇒ ⇒ admin 钥匙**恒挂**（读门与写门都开），影子锁是额外的一把。
    let mut request = client
        .post(&url)
        .headers(crate::provider_manager::brain_headers())
        .json(&serde_json::json!({ "code": code }));
    if !shadow_key.trim().is_empty() {
        request = request.header("X-Shadow-Key", shadow_key.trim());
    }
    let resp = request
        .send()
        .await
        .map_err(|e| format!("could not reach the encephalon at {url}: {e}"))?;
    let status = resp.status();
    let body: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| format!("the encephalon answered with something unreadable: {e}"))?;
    if !status.is_success() {
        let message = body
            .get("message")
            .and_then(|m| m.as_str())
            .unwrap_or(status.as_str());
        return Err(format!("the encephalon refused the account: {message}"));
    }
    Ok(body)
}

#[tauri::command]
fn set_master_key(state: State<'_, AppState>, passphrase: String) -> Result<(), String> {
    state.model_storage.set_master_key(&passphrase)
}

#[tauri::command]
async fn add_model_provider(
    state: State<'_, AppState>,
    provider: ModelProvider,
) -> Result<ModelProvider, String> {
    state.model_storage.add_provider(provider).await
}

#[tauri::command]
async fn list_model_providers(state: State<'_, AppState>) -> Result<Vec<ModelProvider>, String> {
    state.model_storage.list_providers().await
}

#[tauri::command]
async fn delete_model_provider(state: State<'_, AppState>, id: String) -> Result<bool, String> {
    state.model_storage.delete_provider(&id).await
}

fn base64_decode(input: &str) -> Option<Vec<u8>> {
    fn decode_char(b: u8) -> Option<u8> {
        match b {
            b'A'..=b'Z' => Some(b - b'A'),
            b'a'..=b'z' => Some(b - b'a' + 26),
            b'0'..=b'9' => Some(b - b'0' + 52),
            b'+' => Some(62),
            b'/' => Some(63),
            _ => None,
        }
    }

    let input = input.trim();
    let len = input.len();
    // ⚠️ 比较的是**尾部** ⇒ ⇒ 直接切字节视图（`input[len-2..].as_bytes()`
    // 是「先切字符串再转字节」，多一步且在非 ASCII 边界上会 panic）。
    let padding = if len >= 2 && input.as_bytes()[len - 2..] == *b"==" {
        2
    } else if len >= 1 && input.as_bytes()[len - 1..] == *b"=" {
        1
    } else {
        0
    };

    let mut result = Vec::with_capacity(len * 3 / 4);
    let mut buffer = 0u32;
    let mut bits = 0;

    for byte in input.bytes() {
        if byte == b'=' {
            break;
        }
        if let Some(value) = decode_char(byte) {
            buffer = (buffer << 6) | (value as u32);
            bits += 6;
            if bits >= 8 {
                bits -= 8;
                result.push((buffer >> bits) as u8);
                buffer &= (1 << bits) - 1;
            }
        }
    }

    if padding > 0 && bits > 0 {
        buffer <<= 8 - padding * 2;
        result.push(buffer as u8);
    }

    Some(result)
}

#[tauri::command]
async fn set_password(
    state: State<'_, AppState>,
    password: String,
    machine_id: String,
) -> Result<String, String> {
    state
        .secure_auth
        .set_password(&password, &machine_id)
        .await?;
    state.model_storage.set_master_key(&password)?;
    Ok("Password set successfully".to_string())
}

#[tauri::command]
async fn get_machine_id(state: State<'_, AppState>) -> Result<String, String> {
    Ok(state.secure_auth.get_machine_id().await)
}

#[tauri::command]
async fn verify_password(
    state: State<'_, AppState>,
    password: String,
    machine_id: String,
) -> Result<bool, String> {
    state
        .secure_auth
        .verify_password(&password, &machine_id)
        .await
}

#[tauri::command]
async fn save_db_config(
    state: State<'_, AppState>,
    db_type: String,
    db_config: DatabaseConfig,
) -> Result<(), String> {
    state.secure_auth.save_db_config(&db_type, db_config).await
}

#[tauri::command]
async fn get_db_config(state: State<'_, AppState>) -> Result<AppConfig, String> {
    Ok(state.secure_auth.get_config().await)
}

#[tauri::command]
async fn is_setup_complete(state: State<'_, AppState>) -> Result<bool, String> {
    Ok(state.secure_auth.is_setup_complete().await)
}

#[tauri::command]
async fn mark_setup_complete(state: State<'_, AppState>) -> Result<(), String> {
    state.secure_auth.mark_setup_complete().await
}

#[derive(serde::Deserialize)]
struct ProviderModelsResponse {
    data: Vec<ProviderModelData>,
}

#[derive(serde::Deserialize)]
struct ProviderModelData {
    id: String,
    #[serde(default)]
    object: String,
    #[serde(default)]
    #[allow(dead_code)]
    created: Option<u64>,
    #[serde(default)]
    context_window: Option<i32>,
}

#[derive(serde::Serialize, Clone)]
struct FetchedModel {
    id: String,
    name: String,
    model_id: String,
    model_type: String,
    context_length: Option<i32>,
    supports_vision: bool,
    supports_function_calling: bool,
}

fn get_fallback_models(api_base: &str) -> Option<Vec<FetchedModel>> {
    let api_base_lower = api_base.to_lowercase();

    if api_base_lower.contains("minimax") || api_base_lower.contains("minimaxi") {
        return Some(vec![
            FetchedModel {
                id: "MiniMax-M2.7".to_string(),
                name: "MiniMax M2.7".to_string(),
                model_id: "MiniMax-M2.7".to_string(),
                model_type: "chat".to_string(),
                context_length: Some(200000),
                supports_vision: false,
                supports_function_calling: true,
            },
            FetchedModel {
                id: "MiniMax-M2.7-highspeed".to_string(),
                name: "MiniMax M2.7 Highspeed".to_string(),
                model_id: "MiniMax-M2.7-highspeed".to_string(),
                model_type: "chat".to_string(),
                context_length: Some(200000),
                supports_vision: false,
                supports_function_calling: true,
            },
            FetchedModel {
                id: "MiniMax-M2.5".to_string(),
                name: "MiniMax M2.5".to_string(),
                model_id: "MiniMax-M2.5".to_string(),
                model_type: "chat".to_string(),
                context_length: Some(100000),
                supports_vision: false,
                supports_function_calling: true,
            },
            FetchedModel {
                id: "MiniMax-M2.5-highspeed".to_string(),
                name: "MiniMax M2.5 Highspeed".to_string(),
                model_id: "MiniMax-M2.5-highspeed".to_string(),
                model_type: "chat".to_string(),
                context_length: Some(100000),
                supports_vision: false,
                supports_function_calling: true,
            },
            FetchedModel {
                id: "M2-her".to_string(),
                name: "M2-her".to_string(),
                model_id: "M2-her".to_string(),
                model_type: "chat".to_string(),
                context_length: Some(32000),
                supports_vision: false,
                supports_function_calling: true,
            },
        ]);
    }

    if api_base_lower.contains("moonshot") || api_base_lower.contains(" moonshot") {
        return Some(vec![
            FetchedModel {
                id: "moonshot-v1-8k".to_string(),
                name: "Moonshot V1 8K".to_string(),
                model_id: "moonshot-v1-8k".to_string(),
                model_type: "chat".to_string(),
                context_length: Some(8000),
                supports_vision: false,
                supports_function_calling: true,
            },
            FetchedModel {
                id: "moonshot-v1-32k".to_string(),
                name: "Moonshot V1 32K".to_string(),
                model_id: "moonshot-v1-32k".to_string(),
                model_type: "chat".to_string(),
                context_length: Some(32000),
                supports_vision: false,
                supports_function_calling: true,
            },
            FetchedModel {
                id: "moonshot-v1-128k".to_string(),
                name: "Moonshot V1 128K".to_string(),
                model_id: "moonshot-v1-128k".to_string(),
                model_type: "chat".to_string(),
                context_length: Some(128000),
                supports_vision: false,
                supports_function_calling: true,
            },
        ]);
    }

    if api_base_lower.contains("zhipu") || api_base_lower.contains("bigmodel") {
        return Some(vec![
            FetchedModel {
                id: "glm-4".to_string(),
                name: "GLM-4".to_string(),
                model_id: "glm-4".to_string(),
                model_type: "chat".to_string(),
                context_length: Some(128000),
                supports_vision: true,
                supports_function_calling: true,
            },
            FetchedModel {
                id: "glm-4v".to_string(),
                name: "GLM-4V".to_string(),
                model_id: "glm-4v".to_string(),
                model_type: "chat".to_string(),
                context_length: Some(4096),
                supports_vision: true,
                supports_function_calling: true,
            },
            FetchedModel {
                id: "glm-3".to_string(),
                name: "GLM-3".to_string(),
                model_id: "glm-3".to_string(),
                model_type: "chat".to_string(),
                context_length: Some(128000),
                supports_vision: false,
                supports_function_calling: true,
            },
        ]);
    }

    if api_base_lower.contains("deepseek") {
        return Some(vec![
            FetchedModel {
                id: "deepseek-chat".to_string(),
                name: "DeepSeek Chat".to_string(),
                model_id: "deepseek-chat".to_string(),
                model_type: "chat".to_string(),
                context_length: Some(64000),
                supports_vision: false,
                supports_function_calling: true,
            },
            FetchedModel {
                id: "deepseek-coder".to_string(),
                name: "DeepSeek Coder".to_string(),
                model_id: "deepseek-coder".to_string(),
                model_type: "chat".to_string(),
                context_length: Some(16384),
                supports_vision: false,
                supports_function_calling: true,
            },
        ]);
    }

    if api_base_lower.contains("qwen")
        || api_base_lower.contains("aliyun")
        || api_base_lower.contains("dashscope")
    {
        return Some(vec![
            FetchedModel {
                id: "qwen-turbo".to_string(),
                name: "Qwen Turbo".to_string(),
                model_id: "qwen-turbo".to_string(),
                model_type: "chat".to_string(),
                context_length: Some(8000),
                supports_vision: false,
                supports_function_calling: true,
            },
            FetchedModel {
                id: "qwen-plus".to_string(),
                name: "Qwen Plus".to_string(),
                model_id: "qwen-plus".to_string(),
                model_type: "chat".to_string(),
                context_length: Some(131072),
                supports_vision: false,
                supports_function_calling: true,
            },
            FetchedModel {
                id: "qwen-max".to_string(),
                name: "Qwen Max".to_string(),
                model_id: "qwen-max".to_string(),
                model_type: "chat".to_string(),
                context_length: Some(131072),
                supports_vision: false,
                supports_function_calling: true,
            },
            FetchedModel {
                id: "qwen-vl-max".to_string(),
                name: "Qwen VL Max".to_string(),
                model_id: "qwen-vl-max".to_string(),
                model_type: "chat".to_string(),
                context_length: Some(8000),
                supports_vision: true,
                supports_function_calling: true,
            },
        ]);
    }

    None
}

#[tauri::command]
async fn fetch_provider_models(
    api_base: String,
    api_key: Option<String>,
) -> Result<Vec<FetchedModel>, String> {
    let client = reqwest::Client::new();
    let url = format!("{}/v1/models", api_base.trim_end_matches('/'));

    let mut request = client.get(&url);
    if let Some(key) = &api_key {
        if !key.is_empty() {
            request = request.header("Authorization", format!("Bearer {}", key));
        }
    }

    let response = request
        .send()
        .await
        .map_err(|e: reqwest::Error| e.to_string())?;

    if response.status() == reqwest::StatusCode::NOT_FOUND {
        if let Some(fallback_models) = get_fallback_models(&api_base) {
            return Ok(fallback_models);
        }
        return Err(
            "API returned status: 404 Not Found. This provider may not support model listing."
                .to_string(),
        );
    }

    if !response.status().is_success() {
        return Err(format!("API returned status: {}", response.status()));
    }

    let models_resp: ProviderModelsResponse = response
        .json()
        .await
        .map_err(|e: reqwest::Error| e.to_string())?;

    let models: Vec<FetchedModel> = models_resp
        .data
        .into_iter()
        .filter(|m| m.object == "model")
        .map(|m| {
            let name = m.id.clone();
            let parts: Vec<&str> = name.split('/').collect();
            let display_name = if parts.len() > 1 {
                parts[parts.len() - 1].to_string()
            } else {
                name.clone()
            };

            FetchedModel {
                id: m.id.clone(),
                name: display_name,
                model_id: m.id,
                model_type: "chat".to_string(),
                context_length: m.context_window,
                supports_vision: false,
                supports_function_calling: false,
            }
        })
        .collect();

    Ok(models)
}

#[tauri::command]
async fn save_provider_config(
    state: State<'_, AppState>,
    provider_config: ProviderConfig,
) -> Result<(), String> {
    state
        .secure_auth
        .save_provider_config(provider_config)
        .await
}

#[tauri::command]
async fn get_provider_config(state: State<'_, AppState>) -> Result<ProviderConfig, String> {
    Ok(state.secure_auth.get_provider_config().await)
}

#[tauri::command]
async fn update_setup_step(state: State<'_, AppState>, step: String) -> Result<(), String> {
    state.secure_auth.update_setup_step(&step).await
}

#[tauri::command]
async fn get_setup_step(state: State<'_, AppState>) -> Result<String, String> {
    Ok(state.secure_auth.get_setup_step().await)
}

/// Where the hippocampus (long-term memory) keeps its Lance data.
///
/// ⚠️ The paths come from the **hippocampus itself** (the same rule its
/// storage layer uses), not from a guess made here: a host that
/// Is **this app's** encephalon face up right now?
///
/// ⚠️ `owned = false` ⇒ the frontend's requests are landing on
/// **somebody else's** encephalon ⇒ ⇒ the UI has to say that out loud
/// instead of letting the user hit "Failed to get models: error sending
/// request for url (...)" and wonder what that URL even is.
#[tauri::command]
fn get_brain_face_status(state: State<'_, AppState>) -> BrainFaceStatus {
    state.brain_face.status()
}

/// advertises a path nothing writes to is exactly the "failure that
/// looks like success" shape.
#[tauri::command]
async fn get_hippocampus_storage(state: State<'_, AppState>) -> Result<serde_json::Value, String> {
    let configured = state.secure_auth.get_hippocampus_data_dir().await;
    Ok(hippocampus_storage_view(
        configured,
        &state.hippocampus_boot,
    ))
}

/// Point the hippocampus at another directory.
///
/// ⚠️ This **switches stores** — it does not move anything: the old
/// store stays where it is. The settings page says so out loud.
///
/// ⚠️ The path is checked **now** (absolute, creatable, writable): a
/// path that only fails at boot would fail long after the user said
/// "yes" — and the desktop would come up with a broken brain.
#[tauri::command]
async fn set_hippocampus_storage(
    state: State<'_, AppState>,
    dir: Option<String>,
) -> Result<serde_json::Value, String> {
    let normalized = match dir {
        None => None,
        Some(raw) => {
            let trimmed = raw.trim();
            if trimmed.is_empty() {
                None
            } else {
                let path = std::path::PathBuf::from(trimmed);
                if !path.is_absolute() {
                    return Err(format!("{trimmed} is not an absolute path"));
                }
                // ⚠️ The same probe the boot path uses — one rule, two
                // callers. A second copy could promise something the boot
                // does not deliver.
                probe_storage_root(&path)?;
                Some(trimmed.to_string())
            }
        }
    };
    state
        .secure_auth
        .save_hippocampus_data_dir(normalized)
        .await?;
    Ok(hippocampus_storage_view(
        state.secure_auth.get_hippocampus_data_dir().await,
        &state.hippocampus_boot,
    ))
}

/// The storage view the settings page renders.
///
/// "effective" is where the memory **actually** is right now: the
/// configured root when the user picked one (it wins over the
/// environment), otherwise whatever the environment names, otherwise the
/// platform default. "remote" means the environment points at a
/// non-local store — the memory then lives off this machine, and the UI
/// must not claim otherwise.
fn hippocampus_storage_view(
    configured: Option<String>,
    boot: &HippocampusBoot,
) -> serde_json::Value {
    let default_root = encephalon::hippocampus_server::default_storage_root();
    let env_root = encephalon::hippocampus_server::effective_storage_root();
    // ⚠️ Computed **before** the move below: the environment root is
    // still needed to answer "is the store off this machine?".
    let remote = env_root.is_none() && configured.is_none();
    // "effective" is where the memory **actually is in this launch** —
    // not what the user configured. Those differ in two cases: the setting
    // changed and needs a restart, or the configured root turned out to
    // be unusable and the boot fell back to the default.
    let effective = match boot {
        HippocampusBoot::Using(root) => root.clone(),
        HippocampusBoot::Degraded { .. } | HippocampusBoot::Default => env_root
            .as_ref()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_else(|| default_root.to_string_lossy().to_string()),
    };
    let (degraded, degraded_reason) = match boot {
        HippocampusBoot::Degraded { reason } => (true, Some(reason.clone())),
        _ => (false, None),
    };
    let pending_restart = configured.as_deref() != Some(effective.as_str());
    serde_json::json!({
        "configured": configured,
        "effective": effective,
        "defaultRoot": default_root.to_string_lossy(),
        "exists": std::path::Path::new(&effective).exists(),
        "remote": remote,
        "degraded": degraded,
        "degradedReason": degraded_reason,
        "pendingRestart": pending_restart,
    })
}

#[tauri::command]
async fn opencode_launch(state: State<'_, AppState>, port: Option<u16>) -> Result<String, String> {
    let instance = state.opencode_manager.launch(port).await?;
    Ok(instance.id)
}

#[tauri::command]
async fn opencode_check_installed() -> Result<bool, String> {
    Ok(OpenCodeManager::check_installed().await)
}

#[tauri::command]
async fn opencode_install() -> Result<(), String> {
    OpenCodeManager::install().await
}

#[tauri::command]
async fn opencode_stop(state: State<'_, AppState>, instance_id: String) -> Result<(), String> {
    state.opencode_manager.stop(&instance_id).await
}

#[tauri::command]
async fn opencode_list_instances(
    state: State<'_, AppState>,
) -> Result<Vec<opencode_manager::OpenCodeInstance>, String> {
    Ok(state.opencode_manager.list_instances().await)
}

#[tauri::command]
async fn opencode_create_session(
    state: State<'_, AppState>,
    instance_id: String,
    project_path: String,
) -> Result<String, String> {
    state
        .opencode_manager
        .create_session(&instance_id, &project_path)
        .await
}

#[tauri::command]
async fn opencode_send_message(
    state: State<'_, AppState>,
    instance_id: String,
    session_id: String,
    message: String,
) -> Result<String, String> {
    state
        .opencode_manager
        .send_message(&instance_id, &session_id, &message)
        .await
}

#[tauri::command]
async fn worktree_create(
    state: State<'_, AppState>,
    task_id: String,
    repo_path: String,
    base_branch: Option<String>,
) -> Result<worktree_manager::WorktreeInfo, String> {
    state
        .worktree_manager
        .create(&task_id, &repo_path, base_branch.as_deref())
        .await
}

#[tauri::command]
async fn worktree_delete(state: State<'_, AppState>, task_id: String) -> Result<(), String> {
    state.worktree_manager.delete(&task_id).await
}

#[tauri::command]
async fn worktree_get(
    state: State<'_, AppState>,
    task_id: String,
) -> Result<Option<worktree_manager::WorktreeInfo>, String> {
    Ok(state.worktree_manager.get(&task_id).await)
}

#[derive(Debug, serde::Serialize, serde::Deserialize)]
pub struct PlanStep {
    pub order: u32,
    pub description: String,
    pub agent_type: String,
    pub target_file: Option<String>,
}

#[derive(Debug, serde::Serialize, serde::Deserialize)]
pub struct WorkflowPlan {
    pub steps: Vec<PlanStep>,
    pub estimated_time: Option<String>,
    pub required_agents: Vec<String>,
}

#[tauri::command]
async fn workflow_start_planning(
    _state: State<'_, AppState>,
    _task_id: String,
    task_title: String,
    task_description: String,
) -> Result<WorkflowPlan, String> {
    // state.prefrontal was removed when the old sidecar was
    // replaced by the embedded encephalon (commit be50b7f). Until the
    // planner is re-wired to the encephalon ACP bus, return a stub
    // plan derived from the task description so the workflow command
    // stays functional.
    let planning_prompt = format!(
        "You are a task planner. Decompose the following task into clear, actionable steps.\n\nTask: {}\nDescription: {}\n\nRespond with a JSON plan containing:\n- steps: array of step objects with order (number), description (string), agent_type (string: 'opencode', 'executor', 'reviewer'), and optional target_file\n- estimated_time: string like '30 minutes'\n- required_agents: array of agent type strings\n\nOnly respond with valid JSON.",
        task_title, task_description
    );
    let _ = planning_prompt;

    match serde_json::from_str::<WorkflowPlan>("") {
        Ok(plan) => Ok(plan),
        Err(_) => Ok(WorkflowPlan {
            steps: vec![PlanStep {
                order: 1,
                description: format!("Execute: {}", task_title),
                agent_type: "opencode".to_string(),
                target_file: None,
            }],
            estimated_time: Some("1 hour".to_string()),
            required_agents: vec!["opencode".to_string()],
        }),
    }
}

#[tauri::command]
async fn approve_task(state: State<'_, AppState>, task_id: String) -> Result<(), String> {
    state
        .workflow_state
        .lock()
        .await
        .approved_tasks
        .insert(task_id, true);
    Ok(())
}

#[tauri::command]
async fn reject_task(
    state: State<'_, AppState>,
    task_id: String,
    reason: String,
) -> Result<(), String> {
    state
        .workflow_state
        .lock()
        .await
        .rejected_tasks
        .insert(task_id, reason);
    Ok(())
}

/// 列出桌面端可派活的 **ACP agent**（stdio 子进程形态 ⇒ **无端口**）。
#[tauri::command]
fn acp_list_agents(state: State<'_, AppState>) -> Vec<acp_dispatch::AcpAgentEntry> {
    state.acp_dispatcher.agents()
}

/// 派一个编码任务给外部 ACP agent（真子进程、stdio 管道）。
#[tauri::command]
async fn acp_dispatch_task(
    state: State<'_, AppState>,
    agent_id: String,
    task: String,
) -> Result<acp_dispatch::AcpDispatchOutcome, String> {
    state
        .acp_dispatcher
        .dispatch(&agent_id, &task)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn workflow_execute_step(
    state: State<'_, AppState>,
    _task_id: String,
    step: PlanStep,
) -> Result<String, String> {
    // —— 派活路径：**ACP client 形态** ——
    // 旧形态（自己起 opencode serve + HTTP POST）**不再走这一格**；
    // opencode_manager.rs 本身保留不动（退役另开一刀）。
    let agent_id = acp_dispatch::acp_agent_id_for(&step.agent_type).ok_or_else(|| {
        format!(
            "agent type '{}' has no ACP channel yet (native ACP: opencode, mcode; claude/codex need their adapters, which land in a later slice)",
            step.agent_type
        )
    })?;
    let outcome = state
        .acp_dispatcher
        .dispatch(agent_id, &step.description)
        .await
        .map_err(|e| e.to_string())?;
    Ok(outcome.text)
}

// -- WS-01..WS-04 result-management Tauri surface -------------------------

#[tauri::command]
async fn result_init(
    state: State<'_, AppState>,
    task_id: String,
    title: String,
) -> Result<String, String> {
    state
        .result_manager
        .init(&task_id, &title)
        .map(|p| p.to_string_lossy().into_owned())
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn result_commit(
    state: State<'_, AppState>,
    task_id: String,
    message: String,
) -> Result<String, String> {
    state
        .result_manager
        .commit(&task_id, &message)
        .map(|oid| oid.to_string())
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn result_history(
    state: State<'_, AppState>,
    task_id: String,
    limit: Option<usize>,
) -> Result<Vec<CommitInfo>, String> {
    state
        .result_manager
        .history(&task_id, limit.unwrap_or(50))
        .map_err(|e| e.to_string())
}

// -- 记录模式 (Recording Mode, spec 2026-09-24-recording-mode-design) ----

#[tauri::command]
async fn recording_start(
    state: State<'_, AppState>,
    mode: recording::RecordingMode,
) -> Result<recording::RecordingSession, String> {
    let session = state.recording_store.start_session(mode);
    Ok(session)
}

#[tauri::command]
async fn recording_stop(
    state: State<'_, AppState>,
    session_id: String,
) -> Result<recording::RecordingSession, String> {
    state
        .recording_store
        .stop_session(&session_id)
        .ok_or_else(|| format!("unknown session {session_id}"))
}

#[tauri::command]
async fn recording_status(
    state: State<'_, AppState>,
    session_id: String,
) -> Result<serde_json::Value, String> {
    let session = state
        .recording_store
        .get_session(&session_id)
        .ok_or_else(|| format!("unknown session {session_id}"))?;
    let count = state.recording_store.event_count(&session_id);
    let elapsed = chrono::Utc::now().timestamp_millis() - session.wallclock_start_ms;
    Ok(serde_json::json!({
        "session": session,
        "elapsed_ms": elapsed,
        "event_count": count,
    }))
}

#[tauri::command]
async fn recording_events(
    state: State<'_, AppState>,
    session_id: String,
) -> Result<Vec<recording::RecordingEvent>, String> {
    // Generate a synthetic event if enough time has passed since the
    // last one — keeps the event stream alive for dev/demo (real
    // audio pipeline replaces this in production).
    state.recording_store.tick_synthetic_events(&session_id);
    Ok(state.recording_store.events(&session_id))
}

#[tauri::command]
async fn recording_list(
    state: State<'_, AppState>,
) -> Result<Vec<recording::RecordingSession>, String> {
    Ok(state.recording_store.list_sessions())
}

#[tauri::command]
async fn recording_report(
    state: State<'_, AppState>,
    session_id: String,
) -> Result<recording::SummaryReport, String> {
    // 会话结束后由 stop 隐式触发总结（v1 用拼接 stub；R4 换 LLM）。
    if let Some(existing) = state.recording_store.get_summary(&session_id) {
        return Ok(existing);
    }
    state.recording_store.summarize(&session_id, |events| {
        // v1 stub: 按时间拼接事件文本；person_ids 去重收集。
        let mut text = String::from("记录总结：\n");
        let mut ids = Vec::new();
        for e in events {
            text.push_str(&format!(
                "- [{}s–{}s] {}\n",
                e.start_rel_ms / 1000,
                e.end_rel_ms / 1000,
                e.content
            ));
            ids.extend(e.person_ids.iter().cloned());
        }
        ids.sort();
        ids.dedup();
        (text, ids)
    })
}

// -- WS-05 / DOC-01..DOC-05 document-use surface -------------------------
//
// DOC-01 mount UniverSheet and load the per-task workbook.
// DOC-02 debounced auto-save back to disk + local git commit.
// DOC-03 publish to Feishu with the full 5-tool orchestration.
// DOC-04 best-effort rollback on mid-publish failure.
// DOC-05 runtime toggle for the integration.
//
// v1 editor face (OSS core preset) carries the workbook as a **Univer
// snapshot JSON** (summary.univer.json, document_load_snapshot /
// document_save_snapshot below). The xlsx byte face (document_load /
// document_save) stays as-is for a later cut — real xlsx import/export
// in Univer 0.6.x lives behind the pro (license-gated) exchange-client
// preset, and this repo does not take that dependency.

const DEFAULT_XLSX_NAME: &str = "summary.xlsx";

async fn read_task_xlsx(_state: &AppState, task_id: &str) -> Result<Vec<u8>, String> {
    use std::path::PathBuf;
    let home = dirs::home_dir().ok_or_else(|| "no $HOME".to_string())?;
    // ⚠️ **task id 先校验** —— 它是命令入参（外部输入）。裸 join 会让
    // `../` 逃出 `~/.shadow/results/`，Windows 上绝对路径还会**整体
    // 替换** base ⇒ ⇒ 读到并**回传**任意文件的内容。
    let dir = task_path::task_dir(&home.join(".shadow").join("results"), task_id)?;
    let path: PathBuf = dir.join(DEFAULT_XLSX_NAME);
    tokio::fs::read(&path)
        .await
        .map_err(|e| format!("read {}: {e}", path.display()))
}

async fn write_task_xlsx(_state: &AppState, task_id: &str, bytes: &[u8]) -> Result<(), String> {
    use std::path::PathBuf;
    let home = dirs::home_dir().ok_or_else(|| "no $HOME".to_string())?;
    // ⚠️ 同上：未校验 ⇒ 能在**任意**目录建目录并写入**调用方给的内容**。
    let dir: PathBuf = task_path::task_dir(&home.join(".shadow").join("results"), task_id)?;
    tokio::fs::create_dir_all(&dir)
        .await
        .map_err(|e| format!("mkdir {}: {e}", dir.display()))?;
    let path = dir.join(DEFAULT_XLSX_NAME);
    tokio::fs::write(&path, bytes)
        .await
        .map_err(|e| format!("write {}: {e}", path.display()))
}

#[tauri::command]
async fn document_load(state: State<'_, AppState>, task_id: String) -> Result<Vec<u8>, String> {
    read_task_xlsx(&state, &task_id).await
}

#[tauri::command]
async fn document_save(
    state: State<'_, AppState>,
    task_id: String,
    snapshot: Vec<u8>,
) -> Result<(), String> {
    write_task_xlsx(&state, &task_id, &snapshot).await?;
    // DOC-02: auto-commit each save to the local git history.
    state
        .result_manager
        .commit(&task_id, "edit: snapshot")
        .map_err(|e| e.to_string())?;
    Ok(())
}

// Sheet contents as `Vec<Vec<String>>`. Each outer element is a
// sheet; each inner element is a row of stringified cells. Sent
// through the JSON shape the MCP `feishu_sheet_write` tool expects.
// -- DOC-01/02 v1 编辑器面：Univer 快照 JSON --------------------------------
//
// 为什么不是把 xlsx 直接喂给 Univer：Univer 0.6.x 的 xlsx 导入/导出
// （importXlsxToUnit / exportUnitToXlsx）声明在 pro 的 exchange-client
// （授权闸）里，OSS core preset 没有这条路 ⇒ ⇒ 编辑器面 v1 改走
// **Univer 原生快照 JSON**：document_load_snapshot 读 summary.univer.json，
// document_save_snapshot 写回同一个文件 + 本地 git auto-commit（DOC-02）。
//
// ⚠️ **「还没有」≠「读不到」** —— xlsx 那一对命令对「文件不存在」和
// 「读失败」返回同一种 Err ⇒ 前端无法区分「这个任务还没有工作簿」和
// 「工作簿读不到」⇒ 快照读取把这两格**分开**：NotFound ⇒ Ok(None)
// （前端可合法开空工作簿），其它 Err ⇒ 照旧报错（前端说「读不到」）。

const DEFAULT_SNAPSHOT_NAME: &str = "summary.univer.json";

async fn read_task_snapshot(task_id: &str) -> Result<Option<Vec<u8>>, String> {
    use std::path::PathBuf;
    let home = dirs::home_dir().ok_or_else(|| "no $HOME".to_string())?;
    // ⚠️ 同 read_task_xlsx：task_id 是外部输入 ⇒ 先过路径穿越闸。
    let dir = task_path::task_dir(&home.join(".shadow").join("results"), task_id)?;
    let path: PathBuf = dir.join(DEFAULT_SNAPSHOT_NAME);
    match tokio::fs::read(&path).await {
        Ok(bytes) => Ok(Some(bytes)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("read {}: {e}", path.display())),
    }
}

async fn write_task_snapshot(task_id: &str, bytes: &[u8]) -> Result<(), String> {
    use std::path::PathBuf;
    let home = dirs::home_dir().ok_or_else(|| "no $HOME".to_string())?;
    // ⚠️ 同 write_task_xlsx：未校验的 task_id 能在任意目录建目录并写入。
    let dir: PathBuf = task_path::task_dir(&home.join(".shadow").join("results"), task_id)?;
    tokio::fs::create_dir_all(&dir)
        .await
        .map_err(|e| format!("mkdir {}: {e}", dir.display()))?;
    let path = dir.join(DEFAULT_SNAPSHOT_NAME);
    tokio::fs::write(&path, bytes)
        .await
        .map_err(|e| format!("write {}: {e}", path.display()))
}

#[tauri::command]
async fn document_load_snapshot(task_id: String) -> Result<Option<Vec<u8>>, String> {
    read_task_snapshot(&task_id).await
}

#[tauri::command]
async fn document_save_snapshot(
    state: State<'_, AppState>,
    task_id: String,
    snapshot: Vec<u8>,
) -> Result<(), String> {
    write_task_snapshot(&task_id, &snapshot).await?;
    // DOC-02: auto-commit each save to the local git history.
    state
        .result_manager
        .commit(&task_id, "edit: snapshot")
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
async fn document_publish_feishu(
    state: State<'_, AppState>,
    _task_id: String,
    title: String,
    folder_token: Option<String>,
    sheets: Vec<Vec<Vec<String>>>,
) -> Result<FeishuSheet, String> {
    if !state.feishu_mcp.is_enabled() {
        return Err("feishu disabled (FEISHU_ENABLED=0)".into());
    }
    // DOC-03 step 3 — create.
    let sheet = state
        .feishu_mcp
        .create_sheet(&title, folder_token.as_deref())
        .await
        .map_err(|e| e.to_string())?;
    // DOC-03 step 4 — write each sheet.
    for (i, rows) in sheets.iter().enumerate() {
        let sheet_meta =
            sheet
                .sheets
                .get(i)
                .cloned()
                .unwrap_or_else(|| feishu_mcp::FeishuSheetMeta {
                    sheet_id: format!("sheet{}", i + 1),
                    title: format!("Sheet{}", i + 1),
                    row_count: rows.len() as i64,
                    column_count: rows.iter().map(|r| r.len() as i64).max().unwrap_or(0),
                });
        let range = format!("{}!A1:Z{}", sheet_meta.sheet_id, rows.len().max(1));
        if let Err(e) = state
            .feishu_mcp
            .write_sheet_values(&sheet.spreadsheet_token, &sheet_meta.sheet_id, &range, rows)
            .await
        {
            // DOC-04 — best-effort rollback.
            let _ = state
                .feishu_mcp
                .delete_sheet(&sheet.spreadsheet_token)
                .await;
            return Err(format!(
                "write_sheet_values sheet {i} failed: {e}; rolled back"
            ));
        }
    }
    // DOC-03 step 5 — share with view perm (default target = the
    // user_email in OpenLarkFeishu, or the MockFeishu any-pass).
    // For the v1 cut we hard-code email+view; users can re-share
    // from the Feishu UI.
    let (member_email, perm) = ("shadow@shadow.local", "view");
    if let Err(e) = state
        .feishu_mcp
        .share_sheet(&sheet.spreadsheet_token, "email", member_email, perm)
        .await
    {
        let _ = state
            .feishu_mcp
            .delete_sheet(&sheet.spreadsheet_token)
            .await;
        return Err(format!("share_sheet failed: {e}; rolled back"));
    }
    Ok(sheet)
}

// cu_set_enabled / cu_get_enabled live in computer_use.rs (registered
// as computer_use::cu_set_enabled / computer_use::cu_get_enabled in
// the invoke_handler). document_set_feishu_enabled is defined below
// alongside the other document_* commands.

#[tauri::command]
async fn document_set_feishu_enabled(state: State<'_, AppState>, on: bool) -> Result<(), String> {
    state.feishu_mcp.set_enabled(on);
    Ok(())
}

#[tauri::command]
async fn document_feishu_enabled(state: State<'_, AppState>) -> Result<bool, String> {
    Ok(state.feishu_mcp.is_enabled())
}

#[cfg(test)]
mod tests {

    // CortexManager was removed when the old sidecar was replaced by
    // the embedded encephalon (commit be50b7f). The old
    // test_cortex_manager_initial_state asserted the sidecar's stopped
    // state; the replacement contract is that AppState always carries a
    // live encephalon handle, asserted in the setup path.
}
