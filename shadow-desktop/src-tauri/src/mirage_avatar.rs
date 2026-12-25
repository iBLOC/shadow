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

use super::mirage_avatar_core::{
    encode_error, encode_frame, Avatar, AvatarError, AvatarFrameProfile, AvatarPose,
};
use std::sync::{Arc, Mutex};
use std::time::Instant;

pub use super::mirage_avatar_core::{
    AvatarFrame, AvatarNaturalState, AvatarStatus, AvatarUserEventOutcome,
};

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
///
/// ⚠️ **走二进制**（不是 JSON）—— 帧是 540×960＝**2 073 600 字节**
///    ⇒ ⇒ 走 JSON（`number[]`）每帧约 **8.3 MB 文本** ⇒ ⇒ 20 fps 就是
///    **166 MB/s** 的字符串 ⇒ ⇒ 桌宠那种**连续取帧**根本扛不住
///    ⇒ ⇒ 这里返回**原始字节**（`tauri::ipc::Response`）⇒ ⇒ 前端拿到
///    **ArrayBuffer**，一次 memcpy 就完事。
///
/// ⚠️ **线格式** —— 见核心层的 `FRAME_HEADER_BYTES`（宽高 ＋ 失败原因
///    都跟着帧走）⇒ ⇒ 前端**不许**再另问一次状态来对齐尺寸。
#[tauri::command]
pub async fn mirage_avatar_frame() -> tauri::ipc::Response {
    let out = tauri::async_runtime::spawn_blocking(|| {
        let mut guard = avatar().lock().unwrap_or_else(|e| e.into_inner());
        guard.frame()
    })
    .await;
    match out {
        Ok(Ok(frame)) => tauri::ipc::Response::new(encode_frame(&frame)),
        // ⚠️ **失败也走同一条通道** —— `Response` 带不了错误对象
        //    ⇒ ⇒ 把真实原因编进线格式（前端据此退回 2D 脸 ＋ 显示原因）。
        Ok(Err(e)) => {
            tracing::error!(error = %e, "取帧失败");
            tauri::ipc::Response::new(encode_error(&e.to_string()))
        }
        Err(e) => {
            tracing::error!(error = %e, "渲染任务没跑完");
            tauri::ipc::Response::new(encode_error(&format!("渲染任务没跑完：{e}")))
        }
    }
}

/// **取一帧的分段耗时** —— 「这一帧慢在哪一段」要能**实测**出来。
///
/// ⚠️ **口径** —— 全部是**实测**（`Instant` 差值）⇒ ⇒ 不是推断。
/// ⚠️ **这一格是诊断面** —— 正常取帧仍走 `mirage_avatar_frame`
///    ⇒ ⇒ **线格式一个字节没动** ⇒ ⇒ 前端那条路不受影响。
#[tauri::command]
pub async fn mirage_avatar_frame_profile() -> Result<AvatarFrameProfile, AvatarError> {
    let t_enter = Instant::now();
    let out = tauri::async_runtime::spawn_blocking(move || {
        let t_task = Instant::now();
        let mut guard = avatar().lock().unwrap_or_else(|e| e.into_inner());
        // ⚠️ **等锁那一段** —— 别人正在取帧时，这一帧排在后面。
        let lock_wait_us = t_task.elapsed().as_micros() as u64;
        let (frame, mut profile) = guard.frame_timed()?;
        // ⚠️ **编码那一段** —— 那是 2 MB 的拷贝（13 字节头 ＋ 像素）。
        let t_encode = Instant::now();
        let _bytes = encode_frame(&frame);
        profile.encode_us = t_encode.elapsed().as_micros() as u64;
        profile.spawn_wait_us = t_task.duration_since(t_enter).as_micros() as u64;
        profile.lock_wait_us = lock_wait_us;
        Ok::<AvatarFrameProfile, AvatarError>(profile)
    })
    .await;
    match out {
        Ok(r) => r,
        Err(e) => Err(AvatarError::Render(format!("分段耗时读不出来：{e}"))),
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

/// **播库里的一条动作（按 id）** —— 动作库管理页的「预览」走这一条。
///
/// ⚠️ **薄壳** —— 播放在核心层（`Avatar::play_motion_id`）⇒ ⇒ 这里只做
/// 「收命令 → 扔到阻塞线程池 → 回结果」。
///
/// ⚠️ **用户动作与内置同域唯一** ⇒ ⇒ 宿主只递 id ⇒ ⇒ 库里没有这一条时
///    **mirage 侧**说了算（回执里带它自己的原话）。
#[tauri::command]
pub async fn mirage_avatar_play_motion_id(id: String) -> Result<bool, AvatarError> {
    let out = tauri::async_runtime::spawn_blocking(move || {
        let mut guard = avatar().lock().unwrap_or_else(|e| e.into_inner());
        guard.play_motion_id(&id)?;
        Ok::<bool, AvatarError>(true)
    })
    .await;
    match out {
        // ⚠️ **双层 Result** —— 同上（原样交出内层那层 Result）。
        Ok(r) => Ok(r?),
        Err(e) => Err(AvatarError::Render(format!("动作任务没跑完：{e}"))),
    }
}

/// 开／关**自然动作层**（一小套自然动作 ＋ 会挑动作的触发策略）。
///
/// ⚠️ **这一格走的是 rlib 主路**（规格 §3.1）⇒ ⇒ **不过 C ABI**
/// ⇒ ⇒ 「现在在播哪条」也是这一条命令问出来的。
#[tauri::command]
pub async fn mirage_avatar_natural_enabled(enabled: bool) -> Result<bool, AvatarError> {
    let out = tauri::async_runtime::spawn_blocking(move || {
        let mut guard = avatar().lock().unwrap_or_else(|e| e.into_inner());
        guard.set_natural_enabled(enabled)?;
        Ok::<bool, AvatarError>(true)
    })
    .await;
    match out {
        // ⚠️ **双层 Result** —— 阻塞线程里那层是 `Result<bool, AvatarError>`
        // ⇒ ⇒ 原样交出去（拆不掉就当失败说清楚，别吞）。
        Ok(r) => r,
        Err(e) => Err(AvatarError::Render(format!("自然动作开关任务没跑完：{e}"))),
    }
}

/// 切自然动作的**状态**（待机／说话）—— 两档的动作倾向不同。
#[tauri::command]
pub async fn mirage_avatar_natural_speaking(speaking: bool) -> Result<bool, AvatarError> {
    let out = tauri::async_runtime::spawn_blocking(move || {
        let mut guard = avatar().lock().unwrap_or_else(|e| e.into_inner());
        guard.set_natural_speaking(speaking)?;
        Ok::<bool, AvatarError>(true)
    })
    .await;
    match out {
        // ⚠️ **双层 Result** —— 同上（原样交出内层那层 Result）。
        Ok(r) => r,
        Err(e) => Err(AvatarError::Render(format!("自然动作状态任务没跑完：{e}"))),
    }
}

/// **「现在在播哪条」** —— 宿主侧的可核读数。
///
/// ⚠️ **这不是那个正式的场景报告通道** —— C ABI 场景报告的欠账**没修**
/// ⇒ ⇒ 这一格是桌面端**自己**从 rlib 那一路问出来的。
#[tauri::command]
pub async fn mirage_avatar_natural_state() -> Result<AvatarNaturalState, AvatarError> {
    let out = tauri::async_runtime::spawn_blocking(|| {
        let mut guard = avatar().lock().unwrap_or_else(|e| e.into_inner());
        guard.natural_state()
    })
    .await;
    match out {
        // ⚠️ **双层 Result** —— 阻塞线程里那层是 `Result<_, AvatarError>`
        // ⇒ ⇒ 用 `?` 把它拆出来（拆不掉就当失败说清楚，别吞）。
        Ok(r) => Ok(r?),
        Err(e) => Err(AvatarError::Render(format!("自然动作读数没拿到：{e}"))),
    }
}

/// **上报一个用户事件**（发消息／说话）—— 由 mirage 侧判要不要转一圈。
///
/// ⚠️ **薄壳** —— 判定在核心层（`Avatar::user_event`）⇒ ⇒ 这里只做
/// 「收命令 → 扔到阻塞线程池 → 回结果」⇒ ⇒ 客户端**不许**自己判「要不要转」。
///
/// ⚠️ **回执带原因** —— 没转的时候说清是防抖／冷却／同动作去重哪一种。
#[tauri::command]
pub async fn mirage_avatar_user_event(kind: String) -> Result<AvatarUserEventOutcome, AvatarError> {
    let out = tauri::async_runtime::spawn_blocking(move || {
        let mut guard = avatar().lock().unwrap_or_else(|e| e.into_inner());
        guard.user_event(&kind)
    })
    .await;
    match out {
        // ⚠️ **双层 Result** —— 同上（原样交出内层那层 Result）。
        Ok(r) => Ok(r?),
        Err(e) => Err(AvatarError::Render(format!("用户事件任务没跑完：{e}"))),
    }
}

/// **喂一段 PCM 给数字人驱动** —— 「TTS 出声 ⇒ 桌宠嘴动」的那条线。
///
/// ⚠️ **约定（与驱动契约同一条）** —— **单声道 i16**、采样率＝驱动要的那个
/// （桌面端建 mirage 时给的是 **16 000**）⇒ ⇒ 重采样在**调用方**做
/// ⇒ ⇒ 这一层不做隐式转换（否则「听起来对、口型飘」很难定位）。
///
/// ⚠️ **时间基准不在宿主手里** —— 驱动那份时间轴跟着缓冲一起走
/// ⇒ ⇒ 宿主只递字节 ⇒ ⇒ 不会出现「两份时间轴打架」那个坑。
///
/// ⚠️ **失败要说得出为什么** —— 数字人没起来时**明确报错**，
/// 不许静默吞掉（否则界面以为接上了，嘴却一直闭着）。
#[tauri::command]
pub async fn mirage_avatar_push_pcm(pcm: Vec<i16>) -> Result<bool, AvatarError> {
    let out = tauri::async_runtime::spawn_blocking(move || {
        let mut guard = avatar().lock().unwrap_or_else(|e| e.into_inner());
        guard.push_pcm(&pcm)?;
        Ok::<bool, AvatarError>(true)
    })
    .await;
    match out {
        // ⚠️ **双层 Result** —— 阻塞线程里那层是 `Result<bool, AvatarError>`
        // ⇒ ⇒ 原样交出去（拆不掉就当失败说清楚，别吞）。
        Ok(r) => Ok(r?),
        Err(e) => Err(AvatarError::Render(format!("喂音频的任务没跑完：{e}"))),
    }
}

/// **把口型那一份音频丢掉** —— 缓冲与时间轴**一起**清（驱动契约 `reset()`）。
///
/// ⚠️ **为什么要有这一格** —— 一轮朗读放完／被掐断之后，驱动里还留着那一轮
/// 的最后几十毫秒 ⇒ ⇒ 「当前秒数」停在最后一个音上 ⇒ ⇒ 权重非零
/// ⇒ ⇒ 嘴**卡在**那个口型上不动 ⇒ ⇒ 必须显式清。
#[tauri::command]
pub async fn mirage_avatar_lipsync_reset() -> Result<bool, AvatarError> {
    let out = tauri::async_runtime::spawn_blocking(|| {
        let mut guard = avatar().lock().unwrap_or_else(|e| e.into_inner());
        guard.reset_lipsync()?;
        Ok::<bool, AvatarError>(true)
    })
    .await;
    match out {
        Ok(r) => Ok(r?),
        Err(e) => Err(AvatarError::Render(format!("清口型音频的任务没跑完：{e}"))),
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
