//! 动作库管理 —— 桌面端 **Tauri 命令那一层**（薄壳）。
//!
//! 契约：**mirage 侧「动作库管理接口」那一刀**（mirage 仓
//! `docs/2026-12-19-motion-library.md` §2）—— 那一族接口**长在 mirage 实例上**
//! ⇒ ⇒ 桌面端走 rlib 直用（**不过 C ABI**）⇒ ⇒ **没有**「客户端自己那一座库」。
//!
//! ⚠️ **能力在 mirage 侧** —— 库根目录、清单、导入、删除、改名**全在 mirage**
//!    ⇒ ⇒ 桌面端**不许**自己管目录、自己解 `.mirage-motion`、自己算校验。
//!    ⇒ ⇒ 这一层只做三件事：**收命令**、**把重活儿扔到阻塞线程池**、**回结果**。
//!
//! ⚠️ **失败分型透出** —— mirage 那一族错误（NotInstalled／OutOfScope／Failed）
//!    **照着分型透给界面**（`kind` ＋ 原话）⇒ ⇒ 界面能分别处理
//!    「本来就没有」「越界」「真失败」⇒ ⇒ **不许合成一句「导入失败」**。
//!
//! ⚠️ **没有「换一个库」这一格** —— 库根**由 mirage 决定**
//!    （`MIRAGE_MOTION_DIR` → LOCALAPPDATA → HOME → 临时目录）
//!    ⇒ ⇒ 桌面端**不许自己拼路径** ⇒ ⇒ 界面不提供「挑一个目录当库」。

use super::mirage_motion_library_core::{
    self, MotionLibraryEntryDto, MotionLibraryError, MotionLibraryListDto, MotionLibraryRootDto,
};

/// **库根目录** —— mirage 说了算（客户端不拼路径）。
#[tauri::command]
pub async fn motion_library_root() -> Result<MotionLibraryRootDto, MotionLibraryError> {
    let out = tauri::async_runtime::spawn_blocking(mirage_motion_library_core::root).await;
    match out {
        Ok(r) => r,
        Err(e) => Err(MotionLibraryError::unavailable(format!(
            "库根目录读不出来：{e}"
        ))),
    }
}

/// **清单** —— 内置在前、用户在后（顺序由 mirage 定）。
#[tauri::command]
pub async fn motion_library_list() -> Result<MotionLibraryListDto, MotionLibraryError> {
    let out = tauri::async_runtime::spawn_blocking(mirage_motion_library_core::list).await;
    match out {
        Ok(r) => r,
        Err(e) => Err(MotionLibraryError::unavailable(format!(
            "动作库清单读不出来：{e}"
        ))),
    }
}

/// **导入一个动作文件** —— 校验、复制、登记**全在 mirage**。
///
/// ⚠️ **失败时给的是 mirage 的原话**（不是「导入失败」四个字）。
#[tauri::command]
pub async fn motion_library_register(
    file_name: String,
    bytes: Vec<u8>,
) -> Result<MotionLibraryEntryDto, MotionLibraryError> {
    let out = tauri::async_runtime::spawn_blocking(move || {
        // ⚠️ **先暂存** —— webview 给不出文件的真实路径
        //    ⇒ ⇒ 客户端只把字节原样落成一个临时文件，再把**路径**给 mirage。
        let staged = mirage_motion_library_core::stage_import(&file_name, &bytes)?;
        let result = mirage_motion_library_core::register(&staged);
        // ⚠️ **清掉暂存** —— 库里的那一份是 mirage **复制**进去的
        //    ⇒ ⇒ 删暂存不动库、也不动用户的源文件。
        mirage_motion_library_core::drop_staged(&staged);
        result
    })
    .await;
    match out {
        Ok(r) => r,
        Err(e) => Err(MotionLibraryError::unavailable(format!("导入任务没跑完：{e}"))),
    }
}

/// **删掉一条** —— 内置那七条**不许**删（由 mirage 拒，界面照它的话显示）。
#[tauri::command]
pub async fn motion_library_delete(id: String) -> Result<bool, MotionLibraryError> {
    let out = tauri::async_runtime::spawn_blocking(move || {
        mirage_motion_library_core::delete(&id)?;
        Ok::<bool, MotionLibraryError>(true)
    })
    .await;
    match out {
        Ok(r) => r,
        Err(e) => Err(MotionLibraryError::unavailable(format!("删除任务没跑完：{e}"))),
    }
}

/// **改显示名** —— 改的是**名字**，不是 id（id 是身份，不许改）。
#[tauri::command]
pub async fn motion_library_rename(
    id: String,
    display_name: String,
) -> Result<bool, MotionLibraryError> {
    let out = tauri::async_runtime::spawn_blocking(move || {
        mirage_motion_library_core::rename(&id, &display_name)?;
        Ok::<bool, MotionLibraryError>(true)
    })
    .await;
    match out {
        Ok(r) => r,
        Err(e) => Err(MotionLibraryError::unavailable(format!("改名任务没跑完：{e}"))),
    }
}
