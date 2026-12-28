//! 会议接入**设备面内核** —— 判据级探针。
//!
//! ⚠️ **它 include 的是桌面端真正用的那几份文件** —— `#[path]` 指到
//!    `shadow-desktop/src-tauri/src/meeting/`
//!    ⇒ ⇒ 验的不是「抄一份的实现」，是**产物里那一行**
//!    （范式对齐 `mirage_avatar_core.rs` ＋ `shadow-desktop/mirage-probe/`）。
//!
//! ⚠️ **为什么要单独一个探针 crate** —— 桌面端整仓要编 Tauri ＋ vendored
//!    sherpa-onnx（C++）⇒ ⇒ 「验一下这几段纯逻辑」不该付那个代价
//!    ⇒ ⇒ 判据那一层**零 Tauri 依赖**（只 std ＋ thiserror）
//!    ⇒ ⇒ 探针直接 include 那一份。
//!
//! 跑法：`cargo test --manifest-path shadow-desktop/meeting-probe/Cargo.toml`
//! （判据级读数；**真机级未测** —— 那一格要人工开一次飞书会议才能取到。）

#[path = "../../src-tauri/src/meeting/mod.rs"]
pub mod meeting;
