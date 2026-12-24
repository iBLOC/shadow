//! 桌宠窗口 —— **透明背景的桌面宠物** ＋ **形象恒在**（**单态**，不是两态互斥）。
//!
//! ⚠️ **为什么不是一个 Modal** —— 数字人在桌面端的形态是**贴在桌面上**的
//!    小宠物 ⇒ ⇒ 它得是一个**独立的、无边框的、置顶的**小窗
//!    ⇒ ⇒ 不是聊天界面里的一块方块。
//!
//! ⚠️⚠️⚠️ **陪伴形态是**单态**（2026-12-20 用户逐字：「不管窗口是否关闭
//!    数字形象始终位于桌面最上层而不再侵入应用」）——
//!    ❶ **形象恒在** —— 数字形象**只**存在**那只透明小窗**里
//!       ⇒ ⇒ 主窗口开着**还是**关着，它**都在**
//!       ⇒ ⇒ 「应用内那一份形象」这态**收掉**（否则又是两只形象）。
//!    ❷ **始终在桌面最上层** —— 桌宠窗**永远**置顶
//!       ⇒ ⇒ 主窗口开着时它仍然**压在应用窗之上**、看得见。
//!    ❸ **不再侵入应用** —— 不许抢走用户的键盘焦点、不进任务栏、
//!       不在用户打字时吞按键、不抢剪贴板
//!       ⇒ ⇒ 交互（点一下／拖走）仍然可用。
//!    ⇒ ⇒ **主窗口与桌宠窗不再互斥** —— 两件事各管各的。
//!
//! ⚠️ **「两态互斥」是怎么没的（别把它长回来）** ——
//!    老策略是「❶ 应用内（主窗开着 ⇒ ⇒ 形象在**应用里**）⇄ ❷ 桌面上
//!    （主窗关了 ⇒ ⇒ 形象变成透明桌宠）」⇒ ⇒ 切态必须收掉另一态。
//!    ⇒ ⇒ **那是因为形象住在应用里** —— 现在形象**不住在应用里**
//!    ⇒ ⇒ 互斥的前提没了 ⇒ ⇒ 两扇窗**各管各的**。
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
//! ⚠️ **尺寸按**物理**像素定** —— 形象是 540×960 ⇒ ⇒ 桌宠显示成
//!    270×480 **物理**像素 ⇒ ⇒ 任何缩放下都是**超采样**（2x 缩小）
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

/// 主窗口的 label —— 应用**自己**那扇窗（**不装形象**）。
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

// ⚠️ **桌宠窗的尺寸** —— **归设置那一格**了（2026-12-25「桌宠可控面」）：
//    基准在 `pet_settings::BASE_DISPLAY_WIDTH／HEIGHT`（从离屏那一半推出来 ⇒ 单一出处），
//    实际尺寸按用户那一档大小算 ⇒ ⇒ 这里**不再**留一份写死的常量。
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
    // ⚠ **按「当前那一格的大小设置」** —— 桌宠大小可调了（2026-12-25）。
    let (pet_w, pet_h) = pet_size_px();
    match app.primary_monitor() {
        Ok(Some(monitor)) => {
            let area = monitor.work_area();
            let x = area.position.x as f64 + area.size.width as f64
                - pet_w
                - PET_MARGIN_PX;
            let y = area.position.y as f64 + area.size.height as f64
                - pet_h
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
///
/// ⚠️⚠️ **不抢键盘焦点** —— 这是「不再侵入应用」的**核心**那一格：
///   ❶ **不许** `set_focus()` —— 抢焦点 ＝ 用户在应用里打字时键被吞；
///   ❷ **焦点根本不许落在它身上** —— `set_focusable(false)`
///      （Windows 上是 `WS_EX_NOACTIVATE`）⇒ ⇒ **点它也不会**把焦点抢走。
/// **桌宠窗该多大**（物理像素）—— **按当前那一格的大小设置**（不是写死的）。
fn pet_size_px() -> (f64, f64) {
    crate::pet_settings::display_size_px()
}

/// **按给定尺寸**把桌宠窗摆到该有的样子（**物理**像素）。
///
/// ⚠ **为什么单独一格** —— 改大小是**设置**那一层的事 ⇒ ⇒ 这里只负责把
///    尺寸落到窗上（比例是设置那一层的口径 ⇒ ⇒ 不许在这里另算一遍）。
pub fn apply_size<R: Runtime>(app: &AppHandle<R>, size: (f64, f64)) {
    let Some(w) = app.get_webview_window(PET_LABEL) else {
        return;
    };
    let _ = w.set_size(tauri::PhysicalSize::new(size.0, size.1));
}

pub fn open_pet<R: Runtime>(app: &AppHandle<R>) -> Result<(), PetWindowError> {
    let Some(w) = app.get_webview_window(PET_LABEL) else {
        return Err(PetWindowError::NotFound(PET_LABEL));
    };
    // ⚠️ **尺寸与坐标都按物理像素** ⇒ ⇒ 任何缩放下桌宠都是同样大小的
    //    物理像素（⇒ ⇒ 形象是超采样 ⇒ ⇒ 边缘不糊）。
    // ⚠️ **按「当前那一格的大小设置」** —— 桌宠大小可调了（2026-12-25）
    //    ⇒ ⇒ 窗宽高跟着设置走（不是写死的 270×480）。
    let (pet_w, pet_h) = pet_size_px();
    let _ = w.set_size(tauri::PhysicalSize::new(pet_w, pet_h));
    let (pos_x, pos_y) = match last_position().lock().ok().and_then(|p| *p) {
        Some(p) => p,
        None => default_position(app),
    };
    let _ = w.set_position(tauri::PhysicalPosition::new(pos_x, pos_y));
    // ⚠️ **始终置顶** —— 形象恒在**桌面最上层** ⇒ ⇒ 主窗口开着时它仍然
    //    **压在应用窗之上**（配置里那一项是**创建时**的；这一行是**每次
    //    露面**都再钉一次）。
    let _ = w.set_always_on_top(true);
    // ⚠️ **焦点不许落在它身上** ⇒ ⇒ 它**抢不走**用户的键盘焦点
    //    （Windows 上 `WS_EX_NOACTIVATE`）⇒ ⇒ 点它也不会。
    let _ = w.set_focusable(false);
    let _ = w.show();
    // ⚠️⚠️ **露出来了 ⇒ ⇒ 立刻告诉那一面**（不等它轮询）
    //    ⇒ ⇒ 那一面当帧就订阅帧泵 ⇒ ⇒ 人偶当帧就开始出现。
    tell_visibility(app, true);
    Ok(())
}

/// 收掉桌宠窗口（**藏起来**，不是关掉）。
///
/// ⚠️ **这是用户**明确**请它下屏幕时走的那一格**（托盘「桌宠」那一项）
///    —— **不是**「主窗口关了」的副作用（形象恒在）。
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
            //    （看不见还拉帧＝白烧 540×960×4 的 IPC 带宽）。
            tell_visibility(app, false);
            Ok(true)
        }
        None => Ok(false),
    }
}

// ⚠️ **「翻一下」那一格搬走了**（2026-12-25 桌宠可控面）—— 翻的是**设置**
//    （并落盘）⇒ ⇒ 托盘与设置页那一格**不会漂**。
//    ⇒ ⇒ 新的落点：`pet_settings::toggle_enabled`（读改写同一把锁）。

/// **显示主窗口** —— 只管主窗口，**一根手指都不碰桌宠**。
///
/// ⚠️ **为什么不再收桌宠** —— 老策略是「两态互斥」⇒ ⇒ 进应用内那态就把
///    桌宠收掉 ⇒ ⇒ **现在不收了** —— 形象**恒在**那只小窗里
///    ⇒ ⇒ 主窗口开着时它仍然**在桌面最上层**。
pub fn show_main<R: Runtime>(app: &AppHandle<R>) {
    if let Some(w) = app.get_webview_window(MAIN_LABEL) {
        let _ = w.show();
        // ⚠️ 焦点给**主窗口**是应该的（用户自己要的是它）⇒ ⇒ 桌宠不抢。
        let _ = w.set_focus();
    }
}

/// **隐藏主窗口** —— 只管主窗口，**不碰桌宠**。
///
/// ⚠️ **主窗口关了 ⇒ ⇒ 形象还在**（恒在那只小窗里）⇒ ⇒ 这一格**不许**
///    去动桌宠的显隐。
pub fn hide_main<R: Runtime>(app: &AppHandle<R>) {
    if let Some(w) = app.get_webview_window(MAIN_LABEL) {
        let _ = w.hide();
    }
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

/// 开关桌宠（托盘那一项走的就是它 —— 显隐**桌宠自己**）。
///
/// ⚠️ **走设置那一把尺**（2026-12-25）—— 翻的是**设置**（并落盘）
///    ⇒ ⇒ 托盘与设置页那一格**不会漂**。
#[tauri::command]
pub async fn pet_window_toggle(app: AppHandle) -> Result<bool, String> {
    crate::pet_settings::toggle_enabled(&app).await
}

/// **桌宠窗现在那几项状态** —— 装机机器判据要读的就是它们。
///
/// ⚠️ **为什么在 Rust 侧读** —— 「置顶」「占着焦点吗」「主窗口在场吗」
///    这几格**只有宿主知道** ⇒ ⇒ 前端猜不得 ⇒ ⇒ 机器判据从这里取真值。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PetWindowState {
    /// 桌宠窗现在**看得见**吗。
    pub visible: bool,
    /// 桌宠窗现在**置顶**吗（形象恒在**桌面最上层**）。
    pub always_on_top: bool,
    /// 桌宠窗现在**占着键盘焦点**吗 —— **不许**占（「不侵入应用」）。
    pub focused: bool,
    /// 主窗口现在**看得见**吗。
    pub main_visible: bool,
    /// 主窗口现在**占着键盘焦点**吗。
    pub main_focused: bool,
}

/// 读桌宠窗与主窗那几项状态（装机机器判据的入口）。
#[tauri::command]
pub async fn pet_window_state(app: AppHandle) -> Result<PetWindowState, String> {
    let pet = app.get_webview_window(PET_LABEL);
    let main = app.get_webview_window(MAIN_LABEL);
    Ok(PetWindowState {
        visible: pet
            .as_ref()
            .and_then(|w| w.is_visible().ok())
            .unwrap_or(false),
        always_on_top: pet
            .as_ref()
            .and_then(|w| w.is_always_on_top().ok())
            .unwrap_or(false),
        focused: pet
            .as_ref()
            .and_then(|w| w.is_focused().ok())
            .unwrap_or(false),
        main_visible: main
            .as_ref()
            .and_then(|w| w.is_visible().ok())
            .unwrap_or(false),
        main_focused: main
            .as_ref()
            .and_then(|w| w.is_focused().ok())
            .unwrap_or(false),
    })
}

/// **桌宠现在看得见吗** —— 给**应用里**那一面问的。
///
/// ⚠️ **为什么需要这一格** —— 「形象只有一份」这件事，应用里那一格也得知道：
///    桌宠**在场**时 ⇒ ⇒ 应用里**不许**再画第二份形象
///    ⇒ ⇒ 控制面板那一格要靠它决定「还画不画预览」。
#[tauri::command]
pub async fn pet_window_visible(app: AppHandle) -> Result<bool, String> {
    Ok(pet_visible(&app))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 这一刀的**源码面**真相源 —— 自己读自己的源码（`include_str!`）。
    ///
    /// ⚠️ **为什么需要它** —— 「桌宠不许抢焦点」「形象恒在」这两条是
    ///    **行为契约** ⇒ ⇒ 行为**只在源码里看得见**（真机那一格由
    ///    `scripts/check-desktop-pet-window-installed.mjs` 负责）。
    const SRC: &str = include_str!("pet_window.rs");

    /// 只留**代码行**（把注释整行去掉）—— 免得注释里提到一个函数名
    /// 就把判据带歪（判据要判的是**行为**，不是**说法**）。
    fn code_only(src: &str) -> String {
        src.lines()
            .map(|l| match l.find("//") {
                Some(i) => &l[..i],
                None => l,
            })
            .filter(|l| !l.trim().is_empty())
            .collect::<Vec<_>>()
            .join("\n")
    }

    /// 取某个函数**函数体**那一段（从 `pub fn <name>` 到下一个 `pub fn`）。
    fn fn_body(src: &str, name: &str) -> String {
        let needle = format!("pub fn {name}");
        let start = match src.find(&needle) {
            Some(i) => i,
            None => return String::new(),
        };
        let rest = &src[start..];
        let end = rest[1..]
            .find("\npub fn ")
            .map(|i| i + 1)
            .unwrap_or(rest.len());
        code_only(&rest[..end])
    }

    #[test]
    fn the_pet_label_is_a_tauri_safe_label() {
        // Tauri's label 只许 `[A-Za-z0-9_-]`。
        assert!(PET_LABEL
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-'));
    }

    #[test]
    fn the_pet_keeps_the_frame_aspect_ratio() {
        // 形象是 540×960（9:16）⇒ ⇒ 桌宠窗口也得是 9:16 ⇒ ⇒ 不拉伸。
        // ⚠️ **读真常量，不写死数字**（2026-12-24）—— 帧尺寸那一刀把它
        //    从 360×640 提到了 540×960 ⇒ ⇒ 写死数字的判据会「绿着过期」。
        // ⚠ **而且要按「当前大小」比**（2026-12-25）—— 桌宠大小可调了 ⇒ ⇒
        //    比的是**缩放后**的两边（缩放是等比的 ⇒ ⇒ 比例不变 ⇒ ⇒ 不拉伸）。
        let (dw, dh) =
            crate::pet_settings::display_size_for(crate::pet_settings::DEFAULT_SIZE_PERCENT);
        let (fw, fh) =
            crate::pet_settings::frame_size_for(crate::pet_settings::DEFAULT_SIZE_PERCENT);
        let frame = fw as f64 / fh as f64;
        let window = dw / dh;
        assert!(
            (frame - window).abs() < 0.001,
            "桌宠窗口的比例 {window} 与形象的比例 {frame} 对不上 ⇒ ⇒ 形象会被拉变形"
        );
    }

    #[test]
    fn the_avatar_lives_only_in_the_pet_window() {
        // ⚠️ **新策略的根** —— 形象**只**在那只小窗里 ⇒ ⇒ 主窗那扇窗
        //    **不许**再画一份 ⇒ ⇒ 「应用内那一份形象」这态**收掉**了。
        assert_ne!(PET_LABEL, MAIN_LABEL);
    }

    #[test]
    fn the_main_window_never_hides_the_avatar() {
        // ⚠️ **「形象恒在」的机器判据** —— 主窗口开合**不许**让形象消失
        //    ⇒ ⇒ 那两个函数里**不许**出现收桌宠那一格。
        for f in ["show_main", "hide_main"] {
            let body = fn_body(SRC, f);
            assert!(!body.is_empty(), "{f} 读不出来");
            assert!(
                !body.contains("close_pet"),
                "{f} 里出现了收桌宠 ⇒ ⇒ 形象会随主窗口一起消失"
            );
        }
    }

    #[test]
    fn the_pet_window_never_steals_the_keyboard_focus() {
        // ⚠️ **「不再侵入应用」的核心那一格** —— 桌宠**不许**抢焦点：
        //   ❶ **不许** set_focus（抢焦点＝用户在应用里打字时键被吞）；
        //   ❷ **焦点根本不许落在它身上**（focusable=false ⇒ Windows 上
        //      是 WS_EX_NOACTIVATE ⇒ 点它也不会把焦点抢走）。
        let open = fn_body(SRC, "open_pet");
        assert!(!open.is_empty(), "open_pet 读不出来");
        assert!(
            !open.contains("set_focus"),
            "open_pet 里出现了 set_focus ⇒ ⇒ 桌宠会抢走用户的键盘焦点"
        );
        assert!(
            open.contains("set_focusable(false)"),
            "open_pet 里没有 set_focusable(false) ⇒ ⇒ 桌宠仍可能拿到焦点"
        );
    }

    #[test]
    fn the_pet_window_is_always_on_top() {
        // ⚠️ **「始终在桌面最上层」的机器判据** —— 主窗口开着时它也得
        //    **压在应用窗之上** ⇒ ⇒ 每次露面都要再钉一次置顶。
        let open = fn_body(SRC, "open_pet");
        assert!(
            open.contains("set_always_on_top(true)"),
            "open_pet 里没有把桌宠钉成置顶 ⇒ ⇒ 主窗口开着时它会被压在下面"
        );
    }

    #[test]
    fn the_window_state_carries_every_reading() {
        // ⚠️ **载荷形状是契约** —— 装机机器判据按这几个键读 ⇒ ⇒ 改名就是断链。
        let json = serde_json::to_string(&PetWindowState {
            visible: true,
            always_on_top: true,
            focused: false,
            main_visible: true,
            main_focused: true,
        })
        .expect("状态载荷要能序列化");
        for key in ["visible", "alwaysOnTop", "focused", "mainVisible", "mainFocused"] {
            assert!(json.contains(&format!("\"{key}\":")), "{json}");
        }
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
