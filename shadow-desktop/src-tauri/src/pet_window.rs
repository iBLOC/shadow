//! 桌宠窗口 —— **透明背景的桌面宠物** ＋ **陪伴形态**（两态互斥）。
//!
//! ⚠️ **为什么不是一个 Modal** —— 数字人在桌面端的形态是**贴在桌面上**的
//!    小宠物 ⇒ ⇒ 它得是一个**独立的、无边框的、置顶的**小窗
//!    ⇒ ⇒ 不是聊天界面里的一块方块。
//!
//! ⚠️ **陪伴形态是两态** ——
//!    ❶ **应用内** —— 主窗口开着 ⇒ ⇒ 形象在**应用里**（桌宠窗**不在**）。
//!    ❷ **桌面上** —— 主窗口关了 ⇒ ⇒ 形象变成**透明桌宠**（主窗口**不在**）。
//!    ⇒ ⇒ **两态互斥** —— 同时开着就是「两只形象」⇒ ⇒ 切态必须收掉另一态。
//!
//! ⚠️ **透明是哪来的** —— **三层都得对**，缺一层就不是桌宠：
//!    ❶ **渲染侧**：离屏相机的清屏色 alpha=0（mirage 仓 `offscreen.rs`）
//!       ⇒ ⇒ 像素**自带** alpha ⇒ ⇒ 轮廓边缘是半透明的软边。
//!    ❷ **窗口侧**：这个窗口自己也要透明（配置里 `"transparent": true`）
//!       ⇒ ⇒ WebView 的背景必须透明（前端那一面把 html/body 设成透明）。
//!    ❸ **前端侧**：桌宠那一面把 html/body/#root 的底色设成透明。
//!    ⇒ ⇒ **宿主侧绝不做抠色** —— 抠色会把形象身上与背景同色的地方打穿。
//!
//! ⚠️ **不进任务栏、不占标题栏** —— 它是**桌面的一部分**，不是一个应用窗口。
//!
//! ⚠️ **尺寸按**物理**像素定** —— 形象是 360×640 ⇒ ⇒ 桌宠显示成
//!    270×480 **物理**像素 ⇒ ⇒ 任何缩放下都是**超采样**（1.33x 缩小）
//!    ⇒ ⇒ 边缘不糊。
//!
//! ⚠️⚠️ **这个窗是**配置声明**的（`tauri.conf.json` 的
//!    `app.windows[label=pet]`）—— 不是运行时建的。**
//!    **真机读数**：运行时 `WebviewWindowBuilder::build()` **建出了窗、
//!    却卡在等 webview 就绪**（窗在、webview 停在 about:blank、命令线程
//!    不返回）⇒ ⇒ 而托盘菜单事件跑在**主线程**上 ⇒ ⇒ 那样会把整个应用
//!    冻住 ⇒ ⇒ 所以这个窗**必须**走与主窗同一条创建路径。
//!
//! ⚠️⚠️⚠️ **为什么这里要发事件（2026-12-19 桌宠渲染那一刀）** ——
//!    桌宠的**画面**是前端那面**自己拉帧**画的（`PetSurface` 订阅帧泵）
//!    ⇒ ⇒ 前端必须知道「我现在看得见吗」
//!    ⇒ ⇒ **而这一格 Rust 侧本来就知道**（`show()`／`hide()` 都是它做的）
//!    ⇒ ⇒ ⇒ ⇒ **前端不该靠轮询去问一件后端已经知道的事**。
//!    轮询那一格有两个真缺陷：
//!      ❶ **隐藏时浏览器会把计时器降频**（WebView2 的隐藏页 ⇒ 计时器被
//!         降频 ⇒ 极端时到分钟级）⇒ ⇒ 桌宠被显示后可能**几十秒**才
//!         知道自己露出来了 ⇒ ⇒ 人偶不出现。
//!      ❷ **问不到就当「看不见」** ⇒ ⇒ 前端那次 `catch` 一吞 ⇒ ⇒ 桌宠
//!         **永远**不拉帧 ⇒ ⇒ 小窗里永远没有人偶。
//!    ⇒ ⇒ **这里把「露出来了／收起来了」直接告诉那一面**（事件）⇒ ⇒
//!    前端不必猜、不必轮询。

use std::sync::{Mutex, OnceLock};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Runtime};

/// 桌宠窗口的 label —— 前端按它认出「**我是桌宠那一面**」（不是主界面）。
pub const PET_LABEL: &str = "pet";

/// 主窗口的 label —— **应用内**那一份。
const MAIN_LABEL: &str = "main";

/// **桌宠可见性**事件名 —— Rust 侧露出来／收起来时**主动**告诉桌宠那一面。
///
/// ⚠️ **为什么不是前端轮询** —— 见文件头那一段（降频 ＋ 问不到当看不见）。
pub const PET_VISIBILITY_EVENT: &str = "pet://visibility";

/// 可见性载荷 —— `{ visible: true }` / `{ visible: false }`。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PetVisibility {
    /// 桌宠现在**看得见**吗。
    pub visible: bool,
}

/// 桌宠的**物理**宽（像素）。
const PET_WIDTH_PX: f64 = 270.0;
/// 桌宠的**物理**高（像素）。
const PET_HEIGHT_PX: f64 = 480.0;
/// 离屏幕边缘留一点（物理像素）—— 别贴着边。
const PET_MARGIN_PX: f64 = 24.0;

/// 桌宠窗口的错。
#[derive(Debug, thiserror::Error)]
pub enum PetWindowError {
    #[error("tauri: {0}")]
    Tauri(#[from] tauri::Error),
    /// 配置里没有这个窗（label 写错了／配置文件没被读到）。
    #[error("桌宠窗不在：配置里没有 label={0} 的窗")]
    NotFound(&'static str),
}

/// 桌宠上次被放在哪儿（**物理**坐标）—— 藏起来再开要**回到原位**
/// （用户拖走了，不许下次又弹回右下角）。
fn last_position() -> &'static Mutex<Option<(f64, f64)>> {
    static POS: OnceLock<Mutex<Option<(f64, f64)>>> = OnceLock::new();
    POS.get_or_init(|| Mutex::new(None))
}

/// 桌宠在不在（屏幕上有没有它）。
pub fn pet_visible<R: Runtime>(app: &AppHandle<R>) -> bool {
    app.get_webview_window(PET_LABEL)
        .and_then(|w| w.is_visible().ok())
        .unwrap_or(false)
}

/// 默认落位 —— 工作区**右下角**（用工作区而不是整屏 ⇒ ⇒ 不会被任务栏
/// 压住半截）。
fn default_position<R: Runtime>(app: &AppHandle<R>) -> (f64, f64) {
    match app.primary_monitor() {
        Ok(Some(monitor)) => {
            let area = monitor.work_area();
            let x = area.position.x as f64 + area.size.width as f64
                - PET_WIDTH_PX
                - PET_MARGIN_PX;
            let y = area.position.y as f64 + area.size.height as f64
                - PET_HEIGHT_PX
                - PET_MARGIN_PX;
            (x, y)
        }
        // 拿不到显示器 ⇒ ⇒ 摆在左上角，别瞎猜一个「屏幕尺寸」。
        _ => (PET_MARGIN_PX, PET_MARGIN_PX),
    }
}

/// **告诉桌宠那一面「你露出来了／收起来了」** —— 事件的唯一出口。
///
/// ⚠️ **发不出去也不许崩** —— 那一面可能还没挂上监听 ⇒ ⇒ 拿不到就当没发。
fn tell_visibility<R: Runtime>(app: &AppHandle<R>, visible: bool) {
    if let Err(e) = app.emit(PET_VISIBILITY_EVENT, PetVisibility { visible }) {
        tracing::warn!(error = %e, visible, "桌宠可见性事件发不出去（那一面可能还没挂上监听）");
    }
}

/// 打开（或叫醒）桌宠窗口 —— **窗是配置里声明的** ⇒ ⇒ 这里只管
/// **显** ＋ 摆位置（不建窗）。
pub fn open_pet<R: Runtime>(app: &AppHandle<R>) -> Result<(), PetWindowError> {
    let Some(w) = app.get_webview_window(PET_LABEL) else {
        return Err(PetWindowError::NotFound(PET_LABEL));
    };
    // ⚠️ **尺寸与坐标都按物理像素** ⇒ ⇒ 任何缩放下桌宠都是同样大小的
    //    物理像素（⇒ ⇒ 形象是超采样 ⇒ ⇒ 边缘不糊）。
    let _ = w.set_size(tauri::PhysicalSize::new(PET_WIDTH_PX, PET_HEIGHT_PX));
    let (pos_x, pos_y) = match last_position().lock().ok().and_then(|p| *p) {
        Some(p) => p,
        None => default_position(app),
    };
    let _ = w.set_position(tauri::PhysicalPosition::new(pos_x, pos_y));
    let _ = w.show();
    let _ = w.set_focus();
    // ⚠️⚠️ **露出来了 ⇒ ⇒ 立刻告诉那一面**（不等它轮询）
    //    ⇒ ⇒ 那一面当帧就订阅帧泵 ⇒ ⇒ 人偶当帧就开始出现。
    tell_visibility(app, true);
    Ok(())
}

/// 收掉桌宠窗口（**藏起来**，不是关掉）。
///
/// ⚠️ **为什么是「藏」不是「关」** —— 关掉＝webview 没了 ⇒ ⇒ 下次开又得
///    **重建**（而运行时建窗这条路**实测不通**：webview 起不来）⇒ ⇒ 只藏。
pub fn close_pet<R: Runtime>(app: &AppHandle<R>) -> Result<bool, PetWindowError> {
    match app.get_webview_window(PET_LABEL) {
        Some(w) => {
            // ⚠️ **先记住它被放在哪儿** —— 下次开要回原位（物理像素）。
            if let Ok(pos) = w.outer_position() {
                if let Ok(mut slot) = last_position().lock() {
                    *slot = Some((pos.x as f64, pos.y as f64));
                }
            }
            w.hide()?;
            // ⚠️ **收起来了 ⇒ ⇒ 也告诉那一面** ⇒ ⇒ 那一面停掉帧泵
            //    （看不见还拉帧＝白烧 360×640×4 的 IPC 带宽）。
            tell_visibility(app, false);
            Ok(true)
        }
        None => Ok(false),
    }
}

/// 开关桌宠。
pub fn toggle_pet<R: Runtime>(app: &AppHandle<R>) -> Result<bool, PetWindowError> {
    if pet_visible(app) {
        close_pet(app)?;
        Ok(false)
    } else {
        open_pet(app)?;
        Ok(true)
    }
}

/// **进「应用内」那态** —— 主窗口出来，桌宠收起来。
///
/// ⚠️ **桌宠必须收掉** —— 两态互斥 ⇒ ⇒ 同时开着就是「两只形象」。
pub fn enter_app_mode<R: Runtime>(app: &AppHandle<R>) {
    // 先收桌宠（它会把位置记下来 ⇒ ⇒ 下次回原位）。
    let _ = close_pet(app);
    if let Some(w) = app.get_webview_window(MAIN_LABEL) {
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// **进「桌面上」那态** —— 主窗口收起来，形象变成桌面上那只透明桌宠。
///
/// ⚠️ **主窗口必须收起来** —— 两态互斥。
pub fn enter_pet_mode<R: Runtime>(app: &AppHandle<R>) -> Result<(), PetWindowError> {
    if let Some(w) = app.get_webview_window(MAIN_LABEL) {
        let _ = w.hide();
    }
    open_pet(app)
}

// -- Tauri commands ----------------------------------------------------

/// 打开桌宠。
#[tauri::command]
pub async fn pet_window_open(app: AppHandle) -> Result<(), String> {
    open_pet(&app).map_err(|e| e.to_string())
}

/// 收掉桌宠。
#[tauri::command]
pub async fn pet_window_close(app: AppHandle) -> Result<bool, String> {
    close_pet(&app).map_err(|e| e.to_string())
}

/// 开关桌宠（托盘那一项走的就是它 —— 切**陪伴形态**）。
#[tauri::command]
pub async fn pet_window_toggle(app: AppHandle) -> Result<bool, String> {
    toggle_pet(&app).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_pet_label_is_a_tauri_safe_label() {
        // Tauri 的 label 只许 `[A-Za-z0-9_-]`。
        assert!(PET_LABEL
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-'));
    }

    #[test]
    fn the_pet_keeps_the_frame_aspect_ratio() {
        // 形象是 360×640（9:16）⇒ ⇒ 桌宠窗口也得是 9:16 ⇒ ⇒ 不拉伸。
        let frame = 360.0 / 640.0;
        let window = PET_WIDTH_PX / PET_HEIGHT_PX;
        assert!(
            (frame - window).abs() < 0.001,
            "桌宠窗口的比例 {window} 与形象的比例 {frame} 对不上 ⇒ ⇒ 形象会被拉变形"
        );
    }

    #[test]
    fn the_two_companion_forms_use_two_different_windows() {
        // 两态互斥 ⇒ ⇒ 两态**必须**是两个不同的窗口 ⇒ ⇒ 不许是同一个窗口
        // 换皮（那就不是「桌宠」了）。
        assert_ne!(PET_LABEL, MAIN_LABEL);
    }

    #[test]
    fn the_visibility_event_carries_the_visible_flag() {
        // ⚠️ **载荷形状是契约** —— 前端按 `visible` 读 ⇒ ⇒ 改名就是断链。
        let json =
            serde_json::to_string(&PetVisibility { visible: true }).expect("可见性载荷要能序列化");
        assert!(json.contains("\"visible\":true"), "{json}");
        assert!(!json.contains("is_visible"), "{json}");
    }

    #[test]
    fn the_visibility_event_name_is_namespaced() {
        // ⚠️ **事件名不许与别的域撞** ⇒ ⇒ 统一 `pet://` 前缀。
        assert!(PET_VISIBILITY_EVENT.starts_with("pet://"));
    }
}
