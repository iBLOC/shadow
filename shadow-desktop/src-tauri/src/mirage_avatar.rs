//! 数字人（mirage）—— 桌面端 **Tauri 命令那一层**（**薄壳**）。
//!
//! 规格：mirage 仓 `docs/2026-12-16-host-wiring-spec.md`
//!   · §3.1 桌面端**主路是 rlib**（`use mirage_embed::Mirage`）⇒ ⇒ **不过 C ABI**
//!   · §3.3 帧 → canvas（前端 `putImageData`）
//!   · §6   模型加载失败 ⇒ ⇒ 退回 shadow 那张 **2D 脸**（前端那一格）
//!
//! ⚠️ **这一层是薄壳，不是实现** —— 真正的活儿在 `mirage_avatar_core.rs`
//!    ⇒ ⇒ 命令层只做三件事：**收命令**、**把重活儿扔到阻塞线程池**、**回结果**
//!    ⇒ ⇒ 「模型在哪」「怎么驱骨」「帧什么形状」全在核心层
//!    ⇒ ⇒ 核心层**零 Tauri 依赖** ⇒ ⇒ 探针 crate 能直接 include **这一份**
//!    ⇒ ⇒ 验的是**桌面端真正用的那份代码**（不是抄一份）。
//!
//! ⚠️ **为什么重活儿要扔到阻塞线程池** —— 渲染要占住 GPU
//!    ⇒ ⇒ 在 async 线程里直接渲染会把 Tauri 的运行器堵住。
//!
//! ⚠️ **失败必须说得出为什么** —— 「数字人起不来」对用户没有用
//!    ⇒ ⇒ 错误带**真实原因**（模型找不到／GPU 起不来／这个 build 没带 vrm）。

use super::mirage_avatar_core::{Avatar, AvatarError, AvatarPose};
use std::sync::{Arc, Mutex};

pub use super::mirage_avatar_core::{AvatarFrame, AvatarStatus};

/// 进程里那**一份**数字人（第一次访问时才建 —— 建它要 GPU 冷启动 ＋ 着色器编译）。
fn avatar() -> &'static Arc<Mutex<Avatar>> {
    Avatar::shared()
}

/// 数字人**在不在** —— 界面据此决定「画 canvas」还是「退回 2D 脸」。
#[tauri::command]
pub async fn mirage_avatar_status() -> Result<AvatarStatus, AvatarError> {
    let out = tauri::async_runtime::spawn_blocking(|| {
        let guard = avatar().lock().unwrap_or_else(|e| e.into_inner());
        Ok::<AvatarStatus, AvatarError>(guard.status())
    })
    .await;
    match out {
        Ok(r) => r,
        Err(e) => Err(AvatarError::Render(format!("状态读不出来：{e}"))),
    }
}

/// 取一帧 —— **真像素**（RGBA8，第 0 行是图像的上）。
#[tauri::command]
pub async fn mirage_avatar_frame() -> Result<AvatarFrame, AvatarError> {
    let out = tauri::async_runtime::spawn_blocking(|| {
        let mut guard = avatar().lock().unwrap_or_else(|e| e.into_inner());
        guard.frame()
    })
    .await;
    match out {
        Ok(r) => r,
        Err(e) => Err(AvatarError::Render(format!("渲染任务没跑完：{e}"))),
    }
}

/// 驱骨 —— 目标姿态（**下一帧**生效）。
#[tauri::command]
pub async fn mirage_avatar_set_pose(pose: AvatarPose) -> Result<bool, AvatarError> {
    let out = tauri::async_runtime::spawn_blocking(move || {
        let mut guard = avatar().lock().unwrap_or_else(|e| e.into_inner());
        guard.set_pose(&pose)?;
        Ok::<bool, AvatarError>(true)
    })
    .await;
    match out {
        Ok(r) => r,
        Err(e) => Err(AvatarError::Pose(format!("驱骨任务没跑完：{e}"))),
    }
}

/// 播一段动作 —— **下一帧**生效；步长 50 ms／帧（走多快由宿主定）。
#[tauri::command]
pub async fn mirage_avatar_play_motion() -> Result<bool, AvatarError> {
    let out = tauri::async_runtime::spawn_blocking(|| {
        let mut guard = avatar().lock().unwrap_or_else(|e| e.into_inner());
        guard.play_motion()?;
        Ok::<bool, AvatarError>(true)
    })
    .await;
    match out {
        Ok(r) => r,
        Err(e) => Err(AvatarError::Render(format!("动作任务没跑完：{e}"))),
    }
}

/// 回中性 —— 姿态清空 ＋ 动作停掉。
#[tauri::command]
pub async fn mirage_avatar_reset() -> Result<bool, AvatarError> {
    let out = tauri::async_runtime::spawn_blocking(|| {
        let mut guard = avatar().lock().unwrap_or_else(|e| e.into_inner());
        guard.reset()?;
        Ok::<bool, AvatarError>(true)
    })
    .await;
    match out {
        Ok(r) => r,
        Err(e) => Err(AvatarError::Pose(format!("复位任务没跑完：{e}"))),
    }
}
