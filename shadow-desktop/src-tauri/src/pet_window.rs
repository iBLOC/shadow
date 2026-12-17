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
//! ⚠️ **透明是哪来的** —— **两层都得对**，缺一层就不是桌宠：
//!    ❶ **渲染侧**：离屏相机的清屏色 alpha=0（mirage 仓 `offscreen.rs`）
//!       ⇒ ⇒ 像素**自带** alpha ⇒ ⇒ 轮廓边缘是半透明的软边。
//!    ❷ **窗口侧**：这个窗口自己也要透明（`transparent(true)`）
//!       ⇒ ⇒ WebView 的背景必须透明（前端那一面把 html/body 设成透明）。
//!    ⇒ ⇒ **宿主侧绝不做抠色** —— 抠色会把形象身上与背景同色的地方打穿。
//!
//! ⚠️ **不进任务栏、不占标题栏** —— 它是**桌面的一部分**，不是一个应用窗口。
//!
//! ⚠️ **尺寸按**物理**像素定** —— 形象是 360×640 ⇒ ⇒ 桌宠显示成
//!    270×480 **物理**像素 ⇒ ⇒ 任何缩放下都是**超采样**（1.33x 缩小）
//!    ⇒ ⇒ 边缘不糊。逻辑尺寸要除以 scale_factor。

use std::sync::{Mutex, OnceLock};

use tauri::{AppHandle, Manager, Runtime, WebviewUrl, WebviewWindowBuilder};

/// 桌宠窗口的 label —— 前端按它认出「**我是桌宠那一面**」（不是主界面）。
pub const PET_LABEL: &str = "pet";

/// 主窗口的 label —— **应用内**那一份。
const MAIN_LABEL: &str = "main";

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
}

/// 桌宠上次被放在哪儿（**逻辑**坐标）—— 关掉再开要**回到原位**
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

/// 打开（或叫醒）桌宠窗口 —— 已在位就只是叫醒（不许开第二个）。
pub fn open_pet<R: Runtime>(app: &AppHandle<R>) -> Result<(), PetWindowError> {
    if let Some(existing) = app.get_webview_window(PET_LABEL) {
        let _ = existing.show();
        let _ = existing.set_focus();
        return Ok(());
    }

    // 显示器：缩放系数 ＋ 工作区（**去掉任务栏**的那块）⇒ ⇒ 桌宠落在
    // 工作区右下角，而不是屏幕右下角（否则会被任务栏压住半截）。
    let (scale, x, y) = match app.primary_monitor() {
        Ok(Some(monitor)) => {
            let scale = monitor.scale_factor().max(0.5);
            let area = monitor.work_area();
            let x = area.position.x as f64 + area.size.width as f64
                - PET_WIDTH_PX
                - PET_MARGIN_PX;
            let y = area.position.y as f64 + area.size.height as f64
                - PET_HEIGHT_PX
                - PET_MARGIN_PX;
            (scale, x, y)
        }
        // 拿不到显示器 ⇒ ⇒ 摆在左上角，别瞎猜一个「屏幕尺寸」。
        _ => (1.0, PET_MARGIN_PX, PET_MARGIN_PX),
    };

    // ⚠️ **上次被拖到哪儿 ⇒ ⇒ 回到那儿**（用户拖走了就不许弹回角落）。
    let remembered = last_position().lock().ok().and_then(|p| *p);
    let (pos_x, pos_y) = remembered.unwrap_or((x / scale, y / scale));

    WebviewWindowBuilder::new(app, PET_LABEL, WebviewUrl::App("index.html".into()))
        .title("Shadow 桌宠 / Pet")
        // ⚠️ **逻辑尺寸** —— Tauri 的尺寸是逻辑单位 ⇒ ⇒ 物理像素要除以
        //    scale_factor ⇒ ⇒ 桌宠在任何缩放下都是**同样大小**的物理像素。
        .inner_size(PET_WIDTH_PX / scale, PET_HEIGHT_PX / scale)
        .position(pos_x, pos_y)
        // ⚠️ **无边框** —— 桌宠没有标题栏、没有边框。
        .decorations(false)
        // ⚠️ **透明** —— WebView 的背景要透得出桌面。
        .transparent(true)
        // ⚠️ **置顶** —— 它得**浮在**别的窗口上面。
        .always_on_top(true)
        // ⚠️ **不进任务栏** —— 它不是一个「应用窗口」。
        .skip_taskbar(true)
        .resizable(false)
        // ⚠️ **不要阴影** —— 窗口是透明的 ⇒ ⇒ 一个矩形阴影会露出来
        //    （那看着像一块脏玻璃，不像桌宠）。
        .shadow(false)
        .visible(true)
        .build()?;
    Ok(())
}

/// 收掉桌宠窗口（窗口关掉，不是进程退出）。
pub fn close_pet<R: Runtime>(app: &AppHandle<R>) -> Result<bool, PetWindowError> {
    match app.get_webview_window(PET_LABEL) {
        Some(w) => {
            // ⚠️ **先记住它被放在哪儿** —— 下次开要回原位。
            if let Ok(pos) = w.outer_position() {
                if let Ok(mut slot) = last_position().lock() {
                    *slot = Some((pos.x as f64, pos.y as f64));
                }
            }
            w.close()?;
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

// -- 陪伴形态（两态互斥）------------------------------------------------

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
}
