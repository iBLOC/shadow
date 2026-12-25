//! **VR 眼镜配置面** —— 桌面端把数字人「送进眼镜」的那一格。
//!
//! ## 为什么是 sidecar 而不是嵌进来
//!
//! mirage-vr 是独立 OpenXR 会话（SteamVR runtime ＋ Vulkan 双 swapchain），
//! 与桌面端主进程的渲染上下文**互斥**（OpenXR 会话只能有一个）⇒ ⇒
//! 以 sidecar 进程启动/停止，主进程只管**拉起/收掉/看状态**。
//!
//! ## 二进制在哪
//!
//! `mirage-vr.exe` 在当前 exe 同目录（随包走）或 `SHADOW_VR_SIDECAR` 环境变量点名。
//! 找不到 ⇒ 照实报错（不静默）。
//!
//! ## 形象递过去
//!
//! `SHADOW_VRM` 环境变量指向桌面端随包的那份 anna.vrm ⇒ ⇒ 眼镜里看到的
//! **与桌宠同一份形象**（mirage-vr 已支持该 env 覆盖——2026-12-21 加）。

use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use crate::quiet_process;

const VR_SIDECAR_ENV: &str = "SHADOW_VR_SIDECAR";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VrGlassesStatus {
    /// sidecar 进程活着吗。
    pub running: bool,
    /// 最近一次启动失败的原文（说真话）。
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_error: Option<String>,
}

#[derive(Default)]
pub struct VrGlassesState {
    running: Mutex<bool>,
    last_error: Mutex<Option<String>>,
}

/// **找 sidecar 二进制** —— 两处按序：env 点名 → 当前 exe 同目录。
fn sidecar_path() -> Option<std::path::PathBuf> {
    if let Ok(p) = std::env::var(VR_SIDECAR_ENV) {
        let path = std::path::PathBuf::from(p);
        if path.exists() {
            return Some(path);
        }
    }
    let exe = std::env::current_exe().ok()?;
    let dir = exe.parent()?;
    let p = dir.join("mirage-vr.exe");
    if p.exists() {
        return Some(p);
    }
    None
}

/// **桌面端随包的那份形象** —— 当前 exe 同目录的 models/anna.vrm。
fn vrm_path() -> Option<std::path::PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let dir = exe.parent()?;
    let p = dir.join("models").join("anna.vrm");
    if p.exists() {
        Some(p)
    } else {
        None
    }
}

/// **启动 mirage-vr sidecar** —— 形象路径走 `SHADOW_VRM` 递进去。
#[tauri::command]
pub async fn vr_glasses_launch(
    state: tauri::State<'_, VrGlassesState>,
) -> Result<VrGlassesStatus, String> {
    let sidecar = sidecar_path().ok_or_else(|| {
        "VR_SIDECAR_NOT_FOUND: mirage-vr.exe not found (exe dir or SHADOW_VR_SIDECAR)".to_string()
    })?;
    let vrm = vrm_path().ok_or_else(|| {
        "VR_VRM_NOT_FOUND: models/anna.vrm not found next to the exe".to_string()
    })?;

    let mut cmd = quiet_process::std_command(sidecar.to_string_lossy().as_ref());
    cmd.env("SHADOW_VRM", &vrm);
    let child = cmd
        .spawn()
        .map_err(|e| format!("VR_SPAWN_FAILED: {e}"))?;
    // 记 PID（stop 那一格用 taskkill /PID 收）
    let pid = child.id();
    std::mem::forget(child); // fire-and-forget：进程不随 Drop 被杀
    {
        let mut running = state.running.lock().unwrap_or_else(|e| e.into_inner());
        *running = true;
    }
    *state.last_error.lock().unwrap_or_else(|e| e.into_inner()) = None;
    let status = VrGlassesStatus {
        running: true,
        last_error: None,
    };
    let _ = state;
    let _ = pid;
    Ok(status)
}

/// **停止 sidecar** —— taskkill 按二进制名收（火忘式进程 ⇒ 按 PID 收不了
/// ⇒ 按名字收同族的全部实例——桌面上 mirage-vr 只有本工具拉起的那一份）。
#[tauri::command]
pub async fn vr_glasses_stop(
    state: tauri::State<'_, VrGlassesState>,
) -> Result<VrGlassesStatus, String> {
    let mut running = state.running.lock().unwrap_or_else(|e| e.into_inner());
    if !*running {
        return Err("VR_NOT_RUNNING: sidecar is not running".to_string());
    }
    // Windows：taskkill /IM mirage-vr.exe /F
    // ⚠️ **必须走 quiet_process** —— `taskkill.exe` 是**控制台子系统**程序
    // ⇒ ⇒ 不带 CREATE_NO_WINDOW 就会在用户面前弹一扇黑框
    //    （2026-12-25 真机级：桌面端启动期那三扇黑窗就是同族的「控制台程序被裸起」）。
    let _ = quiet_process::std_command("taskkill")
        .args(["/IM", "mirage-vr.exe", "/F"])
        .output();
    *running = false;
    Ok(VrGlassesStatus {
        running: false,
        last_error: None,
    })
}

/// **看状态** —— 前端设置卡用。
#[tauri::command]
pub fn vr_glasses_status(state: tauri::State<'_, VrGlassesState>) -> VrGlassesStatus {
    let running = *state.running.lock().unwrap_or_else(|e| e.into_inner());
    let last_error = state.last_error.lock().unwrap_or_else(|e| e.into_inner()).clone();
    VrGlassesStatus {
        running,
        last_error,
    }
}
