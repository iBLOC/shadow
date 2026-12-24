//! 桌宠设置 —— 「**开关／大小／帧率**」三项 ＋ 「**游戏模式**」那一格。
//! ============================================================================
//!
//! ## 这一层钉的是什么
//!
//! 用户逐字（2026-12-25）：「让虚拟形象（桌宠）在桌面端可控：**默认关闭**、
//! 可在系统设置里**开关**、可调**桌宠大小**与**帧率（默认 60）**，
//! **进入游戏模式时隐藏桌宠**；每项都要落到真实生效路径并给出可核读数」。
//!
//! ## **一把尺**（不许两把）
//!
//! | 那一格 | 真相源 | 落点 |
//! |---|---|---|
//! | 开关／大小／帧率 | **盘上那份配置**（`config.json` 的 `pet` 那一格） | `config_manager.rs` |
//! | 游戏模式 | **运行时**（**不落盘** —— 那是「现在这一格」的实话） | 本模块的 `store()` |
//!
//! ⇒ ⇒ 运行时那一格是**盘上那一份的镜像** ＋ 游戏模式 ⇒ ⇒ 每次写都
//!    **先落盘、再改运行时、再生效** ⇒ ⇒ 两边不会漂。
//!
//! ## **默认关闭**（2026-12-25）
//!
//! `PetConfig::default()` 的 `enabled` ＝ **false** ⇒ ⇒
//!   ❶ **新装** —— config.json 里没有 `pet` 那一格 ⇒ ⇒ serde default ⇒ false；
//!   ❷ **升级** —— 老用户的 config.json 里也没有 `pet` ⇒ ⇒ 一样 false；
//! ⇒ ⇒ **新装与升级后首次启动都不显示桌宠窗**（要它，自己去设置里开）。
//!
//! ⚠️ **不许写「迁移时把它打开」** —— 那会把这一格作废。

use std::sync::{Mutex, OnceLock};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, Runtime, State};

use crate::mirage_avatar_core::{Avatar, FRAME_HEIGHT, FRAME_WIDTH};
use crate::pet_window;
use crate::AppState;

/// **桌宠设置事件名** —— 设置变了 ⇒ ⇒ 主动告诉前端（前端不必轮询）。
pub const PET_SETTINGS_EVENT: &str = "pet://settings";

/// **默认帧率（fps）** —— 60（用户 2026-12-25 逐字）。
pub const DEFAULT_FPS: u32 = 60;
/// 帧率下界。
pub const MIN_FPS: u32 = 15;
/// 帧率上界。
pub const MAX_FPS: u32 = 60;

/// **默认大小（百分比）** —— 100（＝ 今天那个 270×480 物理像素）。
pub const DEFAULT_SIZE_PERCENT: u32 = 100;
/// 大小下界（百分比）。
pub const MIN_SIZE_PERCENT: u32 = 50;
/// 大小上界（百分比）。
pub const MAX_SIZE_PERCENT: u32 = 150;

/// **显示尺寸的基准（100%）** —— **物理**像素。
///
/// ⚠️ **为什么从离屏那一半推出来** —— 离屏永远是显示的 **2 倍**
/// ⇒ ⇒ 那一半只有**一个**出处 ⇒ ⇒ 两边不会漂。
pub const BASE_DISPLAY_WIDTH: f64 = (FRAME_WIDTH / 2) as f64;
/// 显示尺寸的基准（高，100%）。
pub const BASE_DISPLAY_HEIGHT: f64 = (FRAME_HEIGHT / 2) as f64;

/// **桌宠设置（落盘那一格）** —— 开关／大小／帧率。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PetConfig {
    /// 桌宠开关 —— **默认关**（新装与升级后首次启动都不显示）。
    #[serde(default = "pet_enabled_default")]
    pub enabled: bool,
    /// 大小（百分比，50..=150；100 ＝ 今天那个尺寸）。
    #[serde(default = "pet_size_percent_default")]
    pub size_percent: u32,
    /// 帧率（fps，15..=60；默认 60）。
    #[serde(default = "pet_fps_default")]
    pub fps: u32,
}

/// **默认关** —— 见文件头「默认关闭」那一节。
fn pet_enabled_default() -> bool {
    false
}

/// 默认大小（百分比）。
fn pet_size_percent_default() -> u32 {
    DEFAULT_SIZE_PERCENT
}

/// 默认帧率（fps）。
fn pet_fps_default() -> u32 {
    DEFAULT_FPS
}

impl Default for PetConfig {
    fn default() -> Self {
        PetConfig {
            enabled: pet_enabled_default(),
            size_percent: pet_size_percent_default(),
            fps: pet_fps_default(),
        }
    }
}

/// **运行时那一格** —— 此刻生效的值（盘上那一份的镜像 ＋ 游戏模式）。
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PetRuntime {
    /// 桌宠开关（用户想要它在场吗）。
    pub enabled: bool,
    /// 大小（百分比）。
    pub size_percent: u32,
    /// 帧率（fps）。
    pub fps: u32,
    /// **游戏模式**（运行时态，**不落盘**）。
    pub game_mode: bool,
}

impl Default for PetRuntime {
    fn default() -> Self {
        PetRuntime {
            enabled: pet_enabled_default(),
            size_percent: pet_size_percent_default(),
            fps: pet_fps_default(),
            game_mode: false,
        }
    }
}

/// **运行时那一格的落点** —— 进程里那一份。
fn store() -> &'static Mutex<PetRuntime> {
    static STORE: OnceLock<Mutex<PetRuntime>> = OnceLock::new();
    STORE.get_or_init(|| Mutex::new(PetRuntime::default()))
}

/// **读此刻生效的那一格**。
pub fn runtime() -> PetRuntime {
    store()
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .clone()
}

/// **写运行时那一格**。
fn put(r: PetRuntime) {
    *store().lock().unwrap_or_else(|e| e.into_inner()) = r;
}

/// **把盘上那一份灌进运行时**（**只动那三项** —— 游戏模式不归盘管）。
pub fn apply_config(cfg: &PetConfig) {
    let mut r = runtime();
    r.enabled = cfg.enabled;
    r.size_percent = clamp_size_percent(cfg.size_percent);
    r.fps = clamp_fps(cfg.fps);
    put(r);
}

/// **启动时灌进来**（连游戏模式一起复位 —— 那是运行时态）。
pub fn init_from_config(cfg: &PetConfig) {
    apply_config(cfg);
    let mut r = runtime();
    r.game_mode = false;
    put(r);
}

/// **把越界的帧率拉回合法范围**。
pub fn clamp_fps(fps: u32) -> u32 {
    fps.clamp(MIN_FPS, MAX_FPS)
}

/// **把越界的大小拉回合法范围**（百分比）。
pub fn clamp_size_percent(percent: u32) -> u32 {
    percent.clamp(MIN_SIZE_PERCENT, MAX_SIZE_PERCENT)
}

/// **显隐的纯口径**（不读全局）—— 便于单测与闸。
///
/// ⚠️ **为什么是「与」而不是「或」** —— 游戏模式**压过**开关：
///   ❶ 游戏模式开着 ⇒ ⇒ 桌宠**一定**不在（哪怕开关是开的）；
///   ❷ 游戏模式关掉 ⇒ ⇒ **回到开关那一格**（开着就回来，关着就还藏着）。
pub fn visible_for(enabled: bool, game_mode: bool) -> bool {
    enabled && !game_mode
}

/// **桌宠现在该不该在屏幕上** —— **唯一的生效口径**。
pub fn effective_visible() -> bool {
    let r = runtime();
    visible_for(r.enabled, r.game_mode)
}

/// **帧间隔的纯口径**（毫秒）—— 帧率换来的（**四舍五入**，不是截断）。
///
/// ⚠️ **为什么取整到 17 而不是 16** —— 1000/60 ＝ 16.67 ⇒ ⇒ 截断成 16
///    会让「名义帧率」变成 62.5 ⇒ ⇒ 取整 17 ⇒ ⇒ 58.8 fps（离 60 更近）。
pub fn frame_interval_for(fps: u32) -> u32 {
    let fps = clamp_fps(fps).max(1);
    ((1000 + fps / 2) / fps).max(1)
}

/// **帧间隔（毫秒）** —— 此刻生效的那一格。
pub fn frame_interval_ms() -> u32 {
    frame_interval_for(runtime().fps)
}

/// **显示尺寸的纯口径**（物理像素）。
pub fn display_size_for(percent: u32) -> (f64, f64) {
    let p = clamp_size_percent(percent) as f64 / 100.0;
    (BASE_DISPLAY_WIDTH * p, BASE_DISPLAY_HEIGHT * p)
}

/// **显示尺寸（物理像素）** —— 窗口该多大。
pub fn display_size_px() -> (f64, f64) {
    display_size_for(runtime().size_percent)
}

/// **离屏帧尺寸的纯口径** —— **显示像素的 2 倍**（真超采样 ⇒ ⇒ 缩小时边缘不糊）。
///
/// ⚠️ **为什么是 2 倍** —— 缩小时每个显示像素摊到 4 个源像素
///    ⇒ ⇒ 边缘是平均出来的（不是硬拉）⇒ ⇒ **不许拉伸变形**。
pub fn frame_size_for(percent: u32) -> (u32, u32) {
    let (w, h) = display_size_for(percent);
    (
        ((w * 2.0).round() as u32).max(2),
        ((h * 2.0).round() as u32).max(2),
    )
}

/// **离屏帧尺寸** —— 此刻生效的那一格。
pub fn frame_size_px() -> (u32, u32) {
    frame_size_for(runtime().size_percent)
}

/// **给前端看的那一格**（camelCase ⇒ ⇒ 前端那一份契约）。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PetSettingsView {
    /// 桌宠开关。
    pub enabled: bool,
    /// 大小（百分比）。
    pub size_percent: u32,
    /// 帧率（fps）。
    pub fps: u32,
    /// 游戏模式（运行时态）。
    pub game_mode: bool,
    /// **此刻该不该在屏幕上**（＝ 开关 ＆ 非游戏模式）。
    pub effective_visible: bool,
    /// 桌宠窗该多大（物理像素）。
    pub display_width: u32,
    /// 桌宠窗该多大（物理像素）。
    pub display_height: u32,
    /// 离屏帧多大（**显示像素的 2 倍**）。
    pub frame_width: u32,
    /// 离屏帧多大（**显示像素的 2 倍**）。
    pub frame_height: u32,
    /// 名义帧间隔（毫秒）。
    pub frame_interval_ms: u32,
}

/// **此刻那一格的读数**（前端与闸都读它）。
pub fn view() -> PetSettingsView {
    let r = runtime();
    let (dw, dh) = display_size_px();
    let (fw, fh) = frame_size_px();
    PetSettingsView {
        enabled: r.enabled,
        size_percent: r.size_percent,
        fps: r.fps,
        game_mode: r.game_mode,
        effective_visible: effective_visible(),
        display_width: dw.round() as u32,
        display_height: dh.round() as u32,
        frame_width: fw,
        frame_height: fh,
        frame_interval_ms: frame_interval_ms(),
    }
}

/// **设置变了 ⇒ ⇒ 主动告诉前端**（别让前端猜）。
pub fn emit<R: Runtime>(app: &AppHandle<R>, v: &PetSettingsView) {
    if let Err(e) = app.emit(PET_SETTINGS_EVENT, v) {
        tracing::warn!(error = %e, "桌宠设置事件发不出去（那一面可能还没挂上监听）");
    }
}

/// **按当前那一格**把桌宠窗摆到该有的样子（显隐）。
pub fn apply_visibility<R: Runtime>(app: &AppHandle<R>) {
    if effective_visible() {
        if let Err(e) = pet_window::open_pet(app) {
            tracing::error!(error = %e, "桌宠露面失败");
        }
    } else if let Err(e) = pet_window::close_pet(app) {
        tracing::error!(error = %e, "桌宠收起失败");
    }
}

/// **游戏模式**（运行时那一格）—— **不落盘**。
pub fn set_game_mode(enabled: bool) {
    let mut r = runtime();
    r.game_mode = enabled;
    put(r);
}

/// **游戏模式现在开着吗**。
pub fn game_mode() -> bool {
    runtime().game_mode
}

/// **托盘那一项** —— 翻开关 ＋ **落盘**（一把尺）＋ 生效 ＋ 告诉前端。
///
/// ⚠️ **读改写在同一把锁里** —— `config_manager.rs` 的 `toggle_pet_enabled`
///    一手读一手写 ⇒ ⇒ 连点两下也不会互相盖。
pub async fn toggle_enabled<R: Runtime>(app: &AppHandle<R>) -> Result<bool, String> {
    let secure = app.state::<AppState>().secure_auth.clone();
    let next = secure.toggle_pet_enabled().await?;
    apply_config(&secure.get_pet_config().await);
    apply_visibility(app);
    let v = view();
    emit(app, &v);
    Ok(next)
}

// -- Tauri commands ----------------------------------------------------

/// **读桌宠设置** —— 前端那一格（**盘上那份是真源**）。
#[tauri::command]
pub async fn pet_settings_get(state: State<'_, AppState>) -> Result<PetSettingsView, String> {
    let cfg = state.secure_auth.get_pet_config().await;
    apply_config(&cfg);
    Ok(view())
}

/// **桌宠开关** —— 落盘 ＋ 生效 ＋ 告诉前端。
#[tauri::command]
pub async fn pet_settings_set_enabled(
    app: AppHandle,
    state: State<'_, AppState>,
    enabled: bool,
) -> Result<PetSettingsView, String> {
    let mut cfg = state.secure_auth.get_pet_config().await;
    cfg.enabled = enabled;
    state.secure_auth.save_pet_config(cfg.clone()).await?;
    apply_config(&cfg);
    apply_visibility(&app);
    let v = view();
    emit(&app, &v);
    Ok(v)
}

/// **桌宠大小** —— 落盘 ＋ **窗口物理尺寸** ＋ **离屏按显示像素 2 倍重建** ＋ 告诉前端。
#[tauri::command]
pub async fn pet_settings_set_size(
    app: AppHandle,
    state: State<'_, AppState>,
    percent: u32,
) -> Result<PetSettingsView, String> {
    let mut cfg = state.secure_auth.get_pet_config().await;
    cfg.size_percent = clamp_size_percent(percent);
    state.secure_auth.save_pet_config(cfg.clone()).await?;
    apply_config(&cfg);
    // ❶ 窗口物理尺寸（**立刻**看得见）
    pet_window::apply_size(&app, display_size_px());
    // ❷ 离屏分辨率（显示像素的 2 倍）—— **重建渲染器**（重活儿 ⇒ 阻塞线程池）
    let (fw, fh) = frame_size_px();
    let out = tauri::async_runtime::spawn_blocking(move || {
        let mut guard = Avatar::shared().lock().unwrap_or_else(|e| e.into_inner());
        guard.resize(fw, fh)
    })
    .await;
    match out {
        Ok(Ok(())) => {}
        Ok(Err(e)) => tracing::error!(error = %e, "离屏重建失败（桌宠仍是旧尺寸）"),
        Err(e) => tracing::error!(error = %e, "离屏重建任务没跑完"),
    }
    let v = view();
    emit(&app, &v);
    Ok(v)
}

/// **桌宠帧率** —— 落盘 ＋ **动作步长跟着帧间隔走**（前后端对齐）＋ 告诉前端。
#[tauri::command]
pub async fn pet_settings_set_fps(
    app: AppHandle,
    state: State<'_, AppState>,
    fps: u32,
) -> Result<PetSettingsView, String> {
    let mut cfg = state.secure_auth.get_pet_config().await;
    cfg.fps = clamp_fps(fps);
    state.secure_auth.save_pet_config(cfg.clone()).await?;
    apply_config(&cfg);
    // ⚠ **步长 ＝ 帧间隔** —— 前后端对齐那一格（既有判据钉的就是这个）。
    let step = frame_interval_ms();
    let out = tauri::async_runtime::spawn_blocking(move || {
        let mut guard = Avatar::shared().lock().unwrap_or_else(|e| e.into_inner());
        guard.set_frame_interval(step)
    })
    .await;
    match out {
        Ok(Ok(())) => {}
        Ok(Err(e)) => tracing::error!(error = %e, "帧间隔落不到动作层"),
        Err(e) => tracing::error!(error = %e, "帧间隔任务没跑完"),
    }
    let v = view();
    emit(&app, &v);
    Ok(v)
}

/// **游戏模式** —— **运行时态**（不落盘）＋ 显隐 ＋ 告诉前端。
#[tauri::command]
pub async fn pet_settings_set_game_mode(
    app: AppHandle,
    enabled: bool,
) -> Result<PetSettingsView, String> {
    set_game_mode(enabled);
    apply_visibility(&app);
    let v = view();
    emit(&app, &v);
    Ok(v)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config_manager::AppConfig;

    #[test]
    fn the_pet_is_off_by_default() {
        // ⚠️ **默认关闭** —— 新装与升级后首次启动都不显示桌宠窗。
        let cfg = PetConfig::default();
        assert!(!cfg.enabled, "桌宠默认必须是关的");
    }

    #[test]
    fn the_default_frame_rate_is_sixty() {
        let cfg = PetConfig::default();
        assert_eq!(cfg.fps, 60, "帧率默认必须是 60");
        assert_eq!(frame_interval_for(60), 17, "60 fps ⇒ 名义间隔 17 ms");
    }

    #[test]
    fn an_old_config_without_the_pet_section_still_loads() {
        // ⚠️ **升级路径** —— 老用户的 config.json 里没有 `pet` 那一格
        // ⇒ ⇒ serde default 兜住 ⇒ ⇒ **而且兜出来的是「关」**。
        let old = r#"{"password_hash":"abc","db_type":"lance","db_config":{},"setup_complete":true,"setup_step":"done","provider_config":{}}"#;
        let cfg: AppConfig = serde_json::from_str(old).unwrap();
        assert!(!cfg.pet.enabled, "升级后首次启动桌宠必须是关的");
        assert_eq!(cfg.pet.fps, 60);
        assert_eq!(cfg.pet.size_percent, 100);
    }

    #[test]
    fn the_offscreen_is_twice_the_display_pixels() {
        // ⚠️ **「离屏按显示像素 2 倍自适应」** —— 每一档大小都要成立。
        for percent in [MIN_SIZE_PERCENT, 75, 100, 125, MAX_SIZE_PERCENT] {
            let (dw, dh) = display_size_for(percent);
            let (fw, fh) = frame_size_for(percent);
            assert_eq!(
                fw as f64,
                (dw * 2.0).round(),
                "离屏宽必须是显示宽的 2 倍（{percent}%）"
            );
            assert_eq!(
                fh as f64,
                (dh * 2.0).round(),
                "离屏高必须是显示高的 2 倍（{percent}%）"
            );
        }
    }

    #[test]
    fn the_pet_never_gets_stretched() {
        // ⚠️ **不许拉伸变形** —— 宽高比必须与离屏那一半一致（等比缩放）。
        let frame = FRAME_WIDTH as f64 / FRAME_HEIGHT as f64;
        for percent in [MIN_SIZE_PERCENT, 100, MAX_SIZE_PERCENT] {
            let (dw, dh) = display_size_for(percent);
            let window = dw / dh;
            assert!(
                (frame - window).abs() < 0.001,
                "桌宠窗口的比例 {window} 与形象的比例 {frame} 对不上"
            );
        }
    }

    #[test]
    fn game_mode_hides_the_pet_and_leaving_restores_the_switch() {
        // ⚠️ **游戏模式压过开关；退出后按开关恢复**（用户 2026-12-25 逐字）。
        assert!(!visible_for(true, true), "游戏模式开着 ⇒ ⇒ 桌宠必须不在");
        assert!(visible_for(true, false), "退出游戏模式 ⇒ ⇒ 开关开着就回来");
        assert!(!visible_for(false, false), "开关关着 ⇒ ⇒ 退出游戏模式也不回来");
    }

    #[test]
    fn the_frame_rate_is_clamped_to_the_legal_range() {
        assert_eq!(clamp_fps(0), MIN_FPS);
        assert_eq!(clamp_fps(1000), MAX_FPS);
        assert_eq!(clamp_size_percent(0), MIN_SIZE_PERCENT);
        assert_eq!(clamp_size_percent(1000), MAX_SIZE_PERCENT);
    }
}
