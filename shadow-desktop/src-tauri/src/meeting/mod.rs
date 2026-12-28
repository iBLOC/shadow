//! **会议接入 —— 设备面**那一层（桌面端）。
//!
//! ## 这一层管什么、不管什么
//!
//! **管**（全是本机设备事实 ＋ 纯逻辑 ⇒ ⇒ 零设备依赖 ⇒ ⇒ 可离线单测）：
//! · 会议软件的**识别表**（进程名硬锚点）—— [`apps`]
//! · 「会议是否在进行」的**判据**（合取／去抖／冷却／会议键／结束回收）—— [`observe`]
//! · **采集同意闸**（未经同意不许开录）—— [`consent`]
//! · 模式二的**自吞门控**（TTS 播放窗）—— [`echo`]
//!
//! **不管**（各归其位 —— 定案文档
//! `docs/superpowers/specs/2026-12-28-desktop-meeting-access-decision.md` §2）：
//! · 会议会话生命周期／同意落账／判断链／纪要 ⇒ ⇒ **大脑（encephalon）**
//! · VAD／ASR／TTS／LLM ⇒ ⇒ **neuron**
//! · 询问小窗／toast／托盘／设置项 ⇒ ⇒ 桌面端**前端**（`shadow-desktop/src/`）
//!
//! ## 为什么这一层在桌面端而不是 neuron（定案 §2 的核心论证）
//!
//! 这一层每一格都是**Windows 设备事实**：音频会话枚举（`IAudioSessionManager2`）、
//! 窗口枚举、loopback 采集、虚拟声卡设备选择。
//!
//! · **neuron 是跨平台推理引擎**（它要编 Android、要编 Linux 那条 .deb 链）
//!   ⇒ ⇒ 把 Windows COM 的设备面塞进它 ＝ 推理面被绑上 Windows-only 代码
//!   ⇒ ⇒ 那一格要么 cfg 分裂、要么就断掉非 Windows 的构建。
//! · **桌面端本来就是设备面的归属地** —— `devices/wasapi.rs` 的模块头逐字写着
//!   「**它是会议那条线的地基** —— 录系统声音 ＝ WASAPI 的 `eRender` ＋ **loopback**」
//!   ⇒ ⇒ 会议这一层落在这里**不是新增一层，是接着既有的一层**。
//! · **状态归属单一**：会议键／冷却／探针可用性是**本机设备事实**
//!   ⇒ ⇒ 桌面端持有它；会议会话／同意落账／纪要是**语义事实**
//!   ⇒ ⇒ 大脑持有它 ⇒ ⇒ 两边**不重叠**，没有双份真相源。
//!
//! ## 零依赖纪律
//!
//! 这一层**只准用 std**（外加 `thiserror` 那一个错误族宏）—— **不许**引 Tauri、
//! **不许**引 serde／windows／tokio ⇒ ⇒ 「验一下这几段判据」不必把整个 Tauri 编一遍
//! ⇒ ⇒ 探针 crate（`shadow-desktop/meeting-probe/`）能**直接 include 这一份**
//! ⇒ ⇒ 验的是**产物里那一行**，不是抄一份（范式对齐 `mirage_avatar_core.rs` ＋ `mirage-probe/`）。

pub mod apps;
pub mod consent;
pub mod echo;
pub mod observe;
