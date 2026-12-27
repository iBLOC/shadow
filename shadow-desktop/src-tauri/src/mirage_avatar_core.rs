//! 数字人（mirage）—— **核心那一层**（不依赖 Tauri）。
//!
//! 规格：mirage 仓 `docs/2026-12-16-host-wiring-spec.md`
//!   · §3.1 桌面端**主路是 rlib**（`use mirage_embed::Mirage`）⇒ ⇒ **不过 C ABI**
//!   · §3.3 帧 → canvas（帧的形状与行序）
//!   · §6   模型加载失败 ⇒ ⇒ 退回 shadow 那张 **2D 脸**（**前端**那一格）
//!
//! ⚠️ **为什么把核心从 Tauri 命令层里拆出来** —— 命令层要 `tauri` 这个 crate
//!    ⇒ ⇒ 光是「验一下桌面端那段 Rust 真的能跑」就得把整个 Tauri 编一遍
//!    ⇒ ⇒ 核心**零 Tauri 依赖** ⇒ ⇒ 探针 crate 可以**直接 include 这一份**
//!    ⇒ ⇒ 验的是**桌面端真正用的那份代码**（不是抄一份）。
//!    ⇒ ⇒ 命令层（`mirage_avatar.rs`）只是它的**薄壳**。
//!
//! ⚠️ **失败必须说得出为什么** —— 「数字人起不来」对用户没有用
//!    ⇒ ⇒ 状态里带**真实原因**（模型找不到／GPU 起不来／这个 build 没带 vrm）。

use std::path::PathBuf;
use std::sync::{Arc, Mutex, OnceLock};

use std::collections::VecDeque;
use std::time::Instant;

use mirage_core::motion::MotionClip;
use mirage_core::natural::{builtin as builtin_motion_library, NaturalStateReport};
use mirage_core::pose::{BoneName, BoneRotation, PoseFrame};
use mirage_core::user_event::UserEvent;
use mirage_embed::Mirage;
use mirage_render::{BevyRenderer, VrmShot};
use serde::{Deserialize, Serialize};

/// 帧的宽。
///
/// ⚠️ **为什么是 540×960**（2026-12-24「清晰度」那一刀改的）—— 桌宠窗是
///    **270×480 物理像素**（`pet_settings.rs` 的 BASE_DISPLAY_WIDTH／HEIGHT，
///    且本机 AppliedDPI=96 ⇒ ⇒ CSS 像素＝物理像素）
///    ⇒ ⇒ 渲染分辨率**正好是显示像素的 2 倍** ⇒ ⇒ **真超采样**
///    ⇒ ⇒ 每个显示像素摊到 4 个源像素 ⇒ ⇒ 边缘是平均出来的（不是硬拉）
///    ⇒ ⇒ 轮廓与贴图细节都更实。
///    ⚠️ **为什么原来那档 360×640 不够** —— 那是显示像素的 1.33 倍
///    ⇒ ⇒ 也是超采样，但每个显示像素只摊到 1.33²≈1.8 个源像素
///    ⇒ ⇒ 换上新形象（4096² 贴图、1 267 605 顶点）后细节仍被摊薄
///    ⇒ ⇒ 用户逐字：「桌面宠物的清晰度能否进一步提高？现在感觉有点模糊」。
///    ⇒ ⇒ 540×960 ＝ 518 400 **像素** ＝ **2 073 600 字节／帧**。
///
/// ⚠️ **带宽代价（说清，不装看不见）** —— 帧**走二进制**（不是 JSON）
///    ⇒ ⇒ 2 073 600 字节／帧 ＋ 20 fps ≈ **41.5 MB/s**（进程内 IPC）
///    ⇒ ⇒ 走 JSON（`number[]`）的话每帧约 **8.3 MB 文本** ⇒ ⇒ 166 MB/s
///    ⇒ ⇒ 那才是扛不住的那个（所以帧必须走二进制）。
pub const FRAME_WIDTH: u32 = 540;
/// 帧的高。
pub const FRAME_HEIGHT: u32 = 960;

/// 自然动作层每帧走多少毫秒（**名义帧间隔**）。
///
/// ⚠️ **口径（2026-12-19 改钉）** —— 这一格早先写的是 **100**，注释说
/// 「桌面端帧循环是 **10 fps**」⇒ ⇒ **那是一句假话**：前端 `FRAME_INTERVAL_MS`
/// 当时是 **83 ms（＝12 fps）** ⇒ ⇒ 每 83 ms 来一帧、却每帧推进 100 ms
/// ⇒ ⇒ **动作比真实时间快约 20%** ⇒ ⇒ 这就是「动作太生硬」的第二真因。
///
/// ⚠️ **新口径（三条同时成立）** ——
/// ❶ **这一格必须等于前端那个 `FRAME_INTERVAL_MS`**（两边同名同值）
///    ⇒ ⇒ 判据钉的是「**前后端对齐**」，不是某个会漂的帧率；
/// ❷ **桌面端切到真实时间模式**（`set_motion_realtime(true)`）
///    ⇒ ⇒ 动作时钟按**两次取帧之间真实经过的毫秒**推进
///    ⇒ ⇒ **帧率抖动不再改动作速度**（这一格退化成「真实时间模式没开成」时的兜底）；
/// ❸ **采样点密度** —— 83 ms → 50 ms ⇒ ⇒ 每秒姿势采样点 **12 → 20**
///    ⇒ ⇒ 「一跳一跳」的直接来源（采样太稀）被治掉；
///    ⚠ **2026-12-25 又提到 17 ms**（帧率默认 60）⇒ ⇒ 每秒 **60** 个采样点。
///
/// ⚠ **默认档（2026-12-25「桌宠可控面」）** —— 帧率默认 **60 fps**
///    ⇒ ⇒ 名义帧间隔 **17 ms**（＝ round(1000/60)）⇒ ⇒ 这一格跟着**默认帧率**走。
///    ⇒ ⇒ 用户改帧率时，**运行时**的步长跟着改（`Avatar::set_frame_interval`）。
pub const NATURAL_STEP_MS: u32 = 17;

/// 动作的**混合（渐变）时长**（毫秒）—— 进入与退出各用它。
///
/// ⚠️ **为什么桌面端要显式设** —— mirage 侧的默认也是 300 ms
/// ⇒ ⇒ 但「产品可调的面」在**宿主**手上 ⇒ ⇒ 显式写出来，
/// 这一格才看得出是**接上了**（早先：产品代码从头到尾没碰过渐变 ⇒ ⇒ 硬切）。
///
/// ⚠️ **0 ＝ 硬切** —— 那是判据要的「确定的起点」，产品不要那一档。
pub const BLEND_MS: u32 = 300;

/// 数字人**此刻**的状态 —— 界面照它说。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AvatarStatus {
    /// 数字人**在不在**（模型载到了、渲染器起来了）。
    pub ready: bool,
    /// 不在的话，**真实原因**（不许是「加载失败」这种废话）。
    pub reason: Option<String>,
    /// 帧的宽高 —— 界面照它摆 canvas。
    pub width: u32,
    pub height: u32,
    /// 用的**哪个**模型文件（说得出「用的是哪一个」）。
    pub model: Option<String>,
    /// 自然动作层**开着吗**。
    pub natural_enabled: bool,
}

/// 一帧像素 —— **RGBA8**，**第 0 行是图像的上**（帧契约）。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AvatarFrame {
    pub width: u32,
    pub height: u32,
    pub rgba: Vec<u8>,
}

/// 帧的**线格式** —— 前端照这个解析（`src/lib/mirageAvatar.ts` 里有一份同样的表）。
///
/// | 偏移 | 长度 | 含义 |
/// |------|------|------|
/// | 0    | 1    | 状态：0 = 正常，1 = 失败 |
/// | 1    | 4    | 宽（u32，小端） |
/// | 5    | 4    | 高（u32，小端） |
/// | 9    | 4    | 原因文字的字节数（u32，小端；0 = 没有） |
/// | 13   | n    | 原因文字（UTF-8）—— 只有失败时才有 |
/// | 13+n | w*h*4 | RGBA8 像素（第 0 行是图像的**上**）—— 只有正常时才有 |
///
/// ⚠️ **为什么宽高跟着帧走** —— 桌宠是**连续取帧**的 ⇒ ⇒ 前端不能
///    「先问一次状态、再拿帧」（两次调用之间尺寸可能已经变了）
///    ⇒ ⇒ 尺寸必须**同帧**对齐。
///
/// ⚠️ **为什么失败走同一条通道** —— 失败必须**说得出为什么**
///    ⇒ ⇒ 头部带一段 UTF-8 原文（渲染侧的真实原因），不是一句「加载失败」。
pub const FRAME_HEADER_BYTES: usize = 13;

/// 把一帧编码成线格式。
pub fn encode_frame(frame: &AvatarFrame) -> Vec<u8> {
    let mut out = Vec::with_capacity(FRAME_HEADER_BYTES + frame.rgba.len());
    out.push(0);
    out.extend_from_slice(&frame.width.to_le_bytes());
    out.extend_from_slice(&frame.height.to_le_bytes());
    out.extend_from_slice(&0u32.to_le_bytes());
    out.extend_from_slice(&frame.rgba);
    out
}

/// 把一次失败编码成线格式 —— **没有像素**，只有真实原因。
pub fn encode_error(message: &str) -> Vec<u8> {
    let bytes = message.as_bytes();
    let mut out = Vec::with_capacity(FRAME_HEADER_BYTES + bytes.len());
    out.push(1);
    out.extend_from_slice(&0u32.to_le_bytes());
    out.extend_from_slice(&0u32.to_le_bytes());
    out.extend_from_slice(&(bytes.len() as u32).to_le_bytes());
    out.extend_from_slice(bytes);
    out
}

/// 一次驱骨 —— 骨名 ＋ 欧拉角（度，XYZ 序）。
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AvatarPose {
    /// 骨名 —— 我们那张 55 根的表（如 `RightUpperArm`）。
    pub bone: String,
    /// 目标旋转（度，XYZ 序）。
    pub euler: [f32; 3],
}

/// 错误 —— **说得出为什么**（规格：失败不许长得像成功）。
#[derive(Debug, thiserror::Error)]
pub enum AvatarError {
    #[error("{0}")]
    Unavailable(String),
    #[error("渲染失败：{0}")]
    Render(String),
    #[error("姿态不合法：{0}")]
    Pose(String),
    /// **不认识的用户事件** —— 客户端报错了事件名（只认 message／speech）。
    #[error("用户事件不合法：{0}")]
    Event(String),
}

impl serde::Serialize for AvatarError {
    fn serialize<S: serde::Serializer>(&self, ser: S) -> Result<S::Ok, S::Error> {
        use serde::ser::SerializeStruct;
        let (code, message) = match self {
            Self::Unavailable(m) => ("AVATAR_UNAVAILABLE", m.as_str()),
            Self::Render(m) => ("AVATAR_RENDER_FAILED", m.as_str()),
            Self::Pose(m) => ("AVATAR_POSE_INVALID", m.as_str()),
            Self::Event(m) => ("AVATAR_EVENT_INVALID", m.as_str()),
        };
        let mut s = ser.serialize_struct("AvatarError", 2)?;
        s.serialize_field("code", code)?;
        s.serialize_field("message", message)?;
        s.end()
    }
}

/// 数字人本体 ＋ 它为什么没起来。
pub struct Avatar {
    /// 建成了才有。
    mirage: Option<Mirage>,
    /// 建不成的**真实原因**。
    error: Option<String>,
    /// 用的哪个模型文件。
    model: Option<String>,
    /// 进程起点的时钟（**动作切换时间戳**用它 ⇒ ⇒ 单调递增）。
    started: Instant,
    /// 动作切换的**时间戳序列**（真机读数用 —— 「它在换动作」这句话要有证据）。
    switches: VecDeque<AvatarSwitch>,
    /// 上一帧看到的「在播哪条」（用来发现切换）。
    last_natural_id: Option<String>,
    /// **当前的离屏分辨率**（**显示像素的 2 倍**）—— 改大小 ⇒ ⇒ 重建。
    frame_width: u32,
    /// **当前的离屏分辨率**（高）。
    frame_height: u32,
    /// **动作步长**（＝ 前端帧间隔）—— 帧率那一格改的就是它。
    step_ms: u32,
    /// **自然动作层开着吗**（重建后要重放）。
    natural_enabled: bool,
    /// **自然动作层在「说话」那一档吗**（重建后要重放）。
    speaking: bool,
}

/// 一次动作切换（**单调毫秒** ＋ 动作 id）。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AvatarSwitch {
    /// 距进程起点的毫秒数。
    pub at_ms: u64,
    /// 换成了哪条动作。
    pub id: String,
    /// 那条动作的中文名。
    pub name_zh: String,
}

/// 自然动作层的**状态读数**（宿主侧的可核读数）。
///
/// ⚠️ **这不是那个正式的场景报告通道** —— C ABI 场景报告的欠账**没修**
/// ⇒ ⇒ 这一格是**桌面端自己**从 rlib 那一路问出来的（mirage_avatar_natural_state）。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AvatarNaturalState {
    /// 这一层开着吗。
    pub enabled: bool,
    /// 说话中吗（两档的动作倾向不同）。
    pub speaking: bool,
    /// **现在在播哪条**（None ＝ 此刻没在播）。
    pub current_id: Option<String>,
    /// 在播那条的中文名。
    pub current_name_zh: Option<String>,
    /// 播到哪了（毫秒）。
    pub position_ms: u32,
    /// 在播那条的时长（毫秒）。
    pub duration_ms: Option<u32>,
    /// 正在播吗。
    pub playing: bool,
    /// 库里有几条动作。
    pub library_len: usize,
    /// 随机种子（复现的入口）。
    pub seed: u64,
    /// 已播了多少条。
    pub played: u32,
    /// 因防抖被拒的次数。
    pub rejected_debounce: u32,
    /// 因空档被拒的次数。
    pub rejected_gap: u32,
    /// 因同动作去重被拒的次数。
    pub rejected_duplicate: u32,
    /// 因冷却被拒的次数。
    pub rejected_cooldown: u32,
    /// 因没有候选被拒的次数。
    pub rejected_no_candidate: u32,
    /// 被冷却跳过的候选条数。
    pub cooldown_skipped: u32,
    /// 动作切换的**时间戳序列**（最近若干条）。
    pub switches: Vec<AvatarSwitch>,
}

/// 一次**用户事件**的回执 —— 界面照它说。
///
/// ⚠️ **回执带原因** —— 没转的时候会说清是**哪一种**原因
/// ⇒ ⇒ 宿主不用自己猜「为什么没转」。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AvatarUserEventOutcome {
    /// 转了没有。
    pub triggered: bool,
    /// 没转的话，是**哪一种**原因（原因码：1 防抖／2 冷却／3 同动作去重／4 动作库缺失）。
    pub reason: Option<u32>,
    /// 转了的话，是**哪一条**动作（`turn_around`）。
    pub motion_id: Option<String>,
}

/// 一帧的**分段耗时**（微秒）—— 宿主侧那一层。
///
/// ⚠️ **口径** —— 全部是**实测**（`Instant` 差值）⇒ ⇒ 不是推断。
/// ⚠️ **为什么住在核心层** —— 这一层**不依赖 Tauri** ⇒ ⇒ 探针 crate 能直接用。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AvatarFrameProfile {
    /// 这一帧真实的那一份宽高。
    pub width: u32,
    pub height: u32,
    /// 线程池**调度**（进命令 → 阻塞线程开跑）。
    pub spawn_wait_us: u64,
    /// 等 `Avatar` 那把 `Mutex`（别人正在取帧时排在后面）。
    pub lock_wait_us: u64,
    /// `mirage.render()` 全程（渲染 ＋ 回读 ＋ 拷回）。
    pub render_us: u64,
    /// 动作层读数那一趟（**额外一次** mpsc 往返）。
    pub natural_us: u64,
    /// 帧编码（2 MB 拷贝 ＋ 13 字节头）。
    pub encode_us: u64,
    /// 核心层 `frame()` 全程。
    pub core_total_us: u64,
    /// mirage 那一层的细分。
    pub mirage: AvatarMirageTiming,
}

/// mirage 那一层的**分段耗时** —— 渲染 ＋ 回读 ＋ 拷贝。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AvatarMirageTiming {
    /// mirage 侧**给了**这一格吗（没给 ＝ 那一层没量，不是「0 毫秒」）。
    pub available: bool,
    /// 宿主发出「画这一帧」到像素回到宿主手里。
    pub total_us: u64,
    /// 渲染线程里 `capture()` 的总时长。
    pub capture_us: u64,
    /// `capture()` 里 Bevy 主 App `update()` 的累计时长。
    pub update_us: u64,
    /// `capture()` 里「等 GPU 把队列做完」的累计时长。
    pub poll_us: u64,
    /// `capture()` 里 sleep 的累计时长。
    pub sleep_us: u64,
    /// `capture()` 循环跑了几轮（每轮＝一次 update ＋ 一次 GPU 同步）。
    pub iterations: u32,
    /// 宿主等渲染线程回帧（mpsc 往返）。
    pub mpsc_us: u64,
    /// 像素拷进宿主缓冲。
    pub copy_us: u64,
}

impl AvatarMirageTiming {
    /// 从 mirage 侧那一格换过来。
    ///
    /// ⚠️ **没给就是没给** —— `available=false` ⇒ ⇒ 数值全是 0
    ///    ⇒ ⇒ 不许把「没量」读成「0 毫秒」。
    fn from(t: Option<mirage_core::frame::FrameTiming>) -> Self {
        match t {
            Some(t) => Self {
                available: true,
                total_us: t.total_us,
                capture_us: t.capture_us,
                update_us: t.update_us,
                poll_us: t.poll_us,
                sleep_us: t.sleep_us,
                iterations: t.iterations,
                mpsc_us: t.mpsc_us,
                copy_us: t.copy_us,
            },
            None => Self {
                available: false,
                total_us: 0,
                capture_us: 0,
                update_us: 0,
                poll_us: 0,
                sleep_us: 0,
                iterations: 0,
                mpsc_us: 0,
                copy_us: 0,
            },
        }
    }
}

impl Avatar {
    /// **进程里那一份** —— **第一次访问时才建**（建它要 GPU 冷启动 ＋ 着色器编译）。
    ///
    /// ⚠️ **为什么是 `Mutex` 而不是 `RwLock`** —— `Mirage` 里有 `Box<dyn Renderer>`，
    ///    而 `Renderer: Send` 但**不是** `Sync` ⇒ ⇒ `Mirage` 是 `Send` 不是 `Sync`
    ///    ⇒ ⇒ `RwLock<Avatar>` **不是** `Sync` ⇒ ⇒ 放不进进程级静态
    ///    ⇒ ⇒ `Mutex<Avatar>`（`Mutex<T>: Sync` 只要 `T: Send`）才放得下。
    pub fn shared() -> &'static Arc<Mutex<Avatar>> {
        static AVATAR: OnceLock<Arc<Mutex<Avatar>>> = OnceLock::new();
        AVATAR.get_or_init(|| {
            let (mirage, error, model) = build();
            let mut avatar = Avatar {
                mirage,
                error,
                model,
                started: Instant::now(),
                switches: VecDeque::new(),
                last_natural_id: None,
                frame_width: FRAME_WIDTH,
                frame_height: FRAME_HEIGHT,
                step_ms: NATURAL_STEP_MS,
                natural_enabled: false,
                speaking: false,
            };
            // ⚠️ **默认把自然动作层开着** —— 桌面端形象**待机时也要有活气**
            // ⇒ ⇒ 宿主随时能关（`mirage_avatar_natural_enabled`）。
            if let Err(e) = avatar.set_natural_enabled(true) {
                tracing::warn!(error = %e, "自然动作层开不起来（形象会只剩 idle 呼吸）");
            }
            Arc::new(Mutex::new(avatar))
        })
    }

    /// 状态 —— 界面照它说。
    pub fn status(&self) -> AvatarStatus {
        AvatarStatus {
            ready: self.mirage.is_some(),
            reason: self.error.clone(),
            // ⚠ **尺寸跟着「当前那一格」走** —— 改大小 ⇒ ⇒ 重建 ⇒ ⇒ 状态要报新的。
            width: self.frame_width,
            height: self.frame_height,
            model: self.model.clone(),
            natural_enabled: self.natural_enabled,
        }
    }

    /// 画一帧 —— 拿到的是**真像素**。
    pub fn frame(&mut self) -> Result<AvatarFrame, AvatarError> {
        self.frame_timed().map(|(f, _)| f)
    }

    /// 画一帧 —— **顺带把这一帧的分段耗时量出来**（实测）。
    ///
    /// ⚠️ **为什么要有这一格** —— 「这一帧慢在哪一段」这句话要有**读数**
    /// ⇒ ⇒ 不许靠推断（「肯定是 GPU」）⇒ ⇒ 每一段都量。
    pub fn frame_timed(&mut self) -> Result<(AvatarFrame, AvatarFrameProfile), AvatarError> {
        let t_core = Instant::now();
        let mut render_us = 0u64;
        let mut mirage_timing: Option<mirage_core::frame::FrameTiming> = None;
        let (desc, rgba) = {
            let Some(mirage) = self.mirage.as_mut() else {
                return Err(AvatarError::Unavailable(
                    self
                        .error
                        .clone()
                        .unwrap_or_else(|| "数字人还没起来".to_string()),
                ));
            };
            let desc = mirage.desc();
            let mut rgba = vec![0u8; desc.byte_len()];
            // ⚠️ **时间基准归库侧** —— 早先这里写死 `0.0`（＝「永远取第 0 秒的窗口」）
            // ⇒ ⇒ 驱动那份缓冲里的音频**永远取不到** ⇒ ⇒ 权重恒为 ZERO
            // ⇒ ⇒ 桌宠此刻嘴 100% 闭着（而所有错误码都是 0 —— 失败长得像成功）。
            // ⇒ ⇒ 现在改成 `render_now`：**库侧自己算「已缓冲音频的当前秒数」**
            // ⇒ ⇒ 宿主不必（也不许）自己维护时间轴 ⇒ ⇒ 不会与驱动那份漂。
            let t_render = Instant::now();
            mirage
                .render_now(&mut rgba)
                .map_err(|e| AvatarError::Render(e.to_string()))?;
            render_us = t_render.elapsed().as_micros() as u64;
            // ⚠️ **mirage 侧那一格的分段耗时** —— 实测，宿主读得到。
            mirage_timing = mirage.last_frame_timing();
            (desc, rgba)
        };
        // ⚠️ **动作切换日志** —— 「它在换动作」这句话要有证据
        // ⇒ ⇒ 在借用作用域**之外**问（否则可变借用冲突）。
        // ⚠️ **这一趟是额外的一次 mpsc 往返** —— 它也占时间 ⇒ ⇒ 也要量。
        let t_natural = Instant::now();
        let natural = self.mirage.as_mut().and_then(|m| m.natural_state().ok());
        self.note_switch(natural.as_ref());
        let natural_us = t_natural.elapsed().as_micros() as u64;
        let profile = AvatarFrameProfile {
            width: desc.width,
            height: desc.height,
            spawn_wait_us: 0,
            lock_wait_us: 0,
            render_us,
            natural_us,
            encode_us: 0,
            core_total_us: t_core.elapsed().as_micros() as u64,
            mirage: AvatarMirageTiming::from(mirage_timing),
        };
        Ok((
            AvatarFrame {
                width: desc.width,
                height: desc.height,
                rgba,
            },
            profile,
        ))
    }

    /// **喂一段 PCM 进去** —— 「TTS 出声 ⇒ 桌宠嘴动」的这一半接线。
    ///
    /// ⚠️ **约定：单声道 i16，采样率＝驱动要的那个**（桌面端建 mirage 时给的是
    /// **16 000**）⇒ ⇒ **重采样由调用方做**（这一层不做隐式转换，
    /// 否则「听起来对、口型飘」这种故障会很难定位）。
    ///
    /// ⚠️ **时间基准由库侧管** —— 这里只递字节 ⇒ ⇒ 驱动那份时间轴与缓冲
    /// 一起走 ⇒ ⇒ 宿主不维护时间轴 ⇒ ⇒ 不会踩 `reset()` 只清一半那个坑。
    pub fn push_pcm(&mut self, pcm: &[i16]) -> Result<(), AvatarError> {
        let Some(mirage) = self.mirage.as_mut() else {
            return Err(AvatarError::Unavailable(
                self
                    .error
                    .clone()
                    .unwrap_or_else(|| "数字人还没起来".to_string()),
            ));
        };
        mirage.push_pcm(pcm);
        Ok(())
    }

    /// **把口型那一份音频丢掉** —— 缓冲与时间轴**一起**清。
    ///
    /// ⚠️ **为什么要有这一格** —— 一轮朗读放完（或被掐断）之后，驱动里还留着
    /// 那一轮的最后几十毫秒 ⇒ ⇒ 「当前秒数」停在**最后一个音**上
    /// ⇒ ⇒ 权重非零 ⇒ ⇒ 嘴**卡在**那个口型上不动 ⇒ ⇒ 必须显式清。
    ///
    /// ⚠️ **清缓冲必须同时清时间轴** —— 只清缓冲不清时间轴 ⇒ ⇒ 之后的
    /// `weights_at(t)` 指向的是清之前的绝对时间 ⇒ ⇒ 窗口落空
    /// ⇒ ⇒ 口型静默不动，而所有错误码都是 0（失败长得像成功）。
    pub fn reset_lipsync(&mut self) -> Result<(), AvatarError> {
        let Some(mirage) = self.mirage.as_mut() else {
            return Err(AvatarError::Unavailable(
                self
                    .error
                    .clone()
                    .unwrap_or_else(|| "数字人还没起来".to_string()),
            ));
        };
        mirage.reset();
        Ok(())
    }

    /// 记一次动作切换（**只在真的换了那条时记**）。
    fn note_switch(&mut self, st: Option<&NaturalStateReport>) {
        let Some(st) = st else {
            return;
        };
        let current = st.current_id.clone();
        if current == self.last_natural_id {
            return;
        }
        if let Some(id) = &current {
            let name_zh = st.current_name_zh.clone().unwrap_or_else(|| id.clone());
            self.switches.push_back(AvatarSwitch {
                at_ms: self.started.elapsed().as_millis() as u64,
                id: id.clone(),
                name_zh,
            });
            // ⚠️ **只留最近 32 条** —— 免得日志无上限地长。
            while self.switches.len() > 32 {
                self.switches.pop_front();
            }
        }
        self.last_natural_id = current;
    }

    /// 开／关**自然动作层**。
    pub fn set_natural_enabled(&mut self, yes: bool) -> Result<(), AvatarError> {
        // ⚠ **那一组设置先落**（步长／真实时间／渐变／呼吸）—— 见 apply_motion_settings。
        self.apply_motion_settings()?;
        let Some(mirage) = self.mirage.as_mut() else {
            return Err(AvatarError::Unavailable(
                self
                    .error
                    .clone()
                    .unwrap_or_else(|| "数字人还没起来".to_string()),
            ));
        };
        mirage
            .set_natural_enabled(yes)
            .map_err(|e| AvatarError::Render(e.to_string()))?;
        // ⚠ **记下来** —— 重建（改大小）后要**重放**这一格。
        self.natural_enabled = yes;
        if !yes {
            self.last_natural_id = None;
        }
        Ok(())
    }
    /// **把那一组动作设置落到底层**（步长／真实时间／渐变／呼吸）。
    ///
    /// ⚠ **为什么抽出来** —— 重建（改大小）之后 mirage 是「出厂状态」
    /// ⇒ ⇒ 这一组必须**重放** ⇒ ⇒ 两处不许各写一份。
    fn apply_motion_settings(&mut self) -> Result<(), AvatarError> {
        let Some(mirage) = self.mirage.as_mut() else {
            return Err(AvatarError::Unavailable(
                self
                    .error
                    .clone()
                    .unwrap_or_else(|| "数字人还没起来".to_string()),
            ));
        };
        // ⚠️ **步长必须 > 0** —— 否则动作层**冻住**（自然动作层不会自己走）。
        //    ⚠️ **步长 ＝ 帧间隔**（不是写死）—— 帧率那一格改的就是它。
        mirage
            .set_motion_step(self.step_ms)
            .map_err(|e| AvatarError::Render(e.to_string()))?;
        // ⚠️ **真实时间模式** —— 动作时钟按**两次取帧之间真实经过的毫秒**推进
        // ⇒ ⇒ 帧率抖动不再改动作速度。
        mirage
            .set_motion_realtime(true)
            .map_err(|e| AvatarError::Render(e.to_string()))?;
        // ⚠️ **渐变** —— 动作**淡入**、播完**淡出**回 idle
        // ⇒ ⇒ 观感不再「一格一格地蹦」。
        mirage
            .set_blend_ms(BLEND_MS)
            .map_err(|e| AvatarError::Render(e.to_string()))?;
        // ⚠️ **呼吸也开着** —— 自然动作只覆盖它点名的骨
        // ⇒ ⇒ 呼吸那一层在底下继续走（两层不互相踩坏）。
        mirage
            .set_idle_enabled(true)
            .map_err(|e| AvatarError::Render(e.to_string()))?;
        mirage
            .set_idle_step(self.step_ms)
            .map_err(|e| AvatarError::Render(e.to_string()))?;
        Ok(())
    }
    /// **改帧间隔（动作步长）** —— 跟着设置里的**帧率**走。
    ///
    /// ⚠ **为什么是「前后端同一步长」** —— 帧间隔变了 ⇒ ⇒ 动作的采样点密度变了
    /// ⇒ ⇒ 步长不跟着走 ⇒ ⇒ 动作的速度会被帧间隔错开。
    pub fn set_frame_interval(&mut self, step_ms: u32) -> Result<(), AvatarError> {
        let step = step_ms.max(1);
        self.step_ms = step;
        let Some(mirage) = self.mirage.as_mut() else {
            return Err(AvatarError::Unavailable(
                self
                    .error
                    .clone()
                    .unwrap_or_else(|| "数字人还没起来".to_string()),
            ));
        };
        mirage
            .set_motion_step(step)
            .map_err(|e| AvatarError::Render(e.to_string()))?;
        mirage
            .set_idle_step(step)
            .map_err(|e| AvatarError::Render(e.to_string()))?;
        Ok(())
    }
    /// **按新的离屏分辨率重建**（**显示像素的 2 倍**）。
    ///
    /// ⚠ **为什么必须重建** —— 离屏渲染器的分辨率是**建的时候**定的
    ///    （mirage 侧没有 resize 那一格）⇒ ⇒ 换显示尺寸 ⇒ ⇒ 换分辨率
    /// ⇒ ⇒ 只能重建（重载 VRM ＋ 重编着色器 ⇒ ⇒ **要十几秒**）
    /// ⇒ ⇒ **只在用户改尺寸时走这一格**（不是每帧）。
    ///
    /// ⚠ **失败不许把旧的也弄坏** —— 新的先建好，建成了才换 ⇒ ⇒
    ///    失败时桌宠仍是旧尺寸（**说得出为什么**），不是一片空白。
    pub fn resize(&mut self, width: u32, height: u32) -> Result<(), AvatarError> {
        if width == self.frame_width && height == self.frame_height {
            return Ok(());
        }
        let Some(path) = find_model() else {
            return Err(AvatarError::Unavailable(
                "没找到 VRM 模型文件（设 SHADOW_MIRAGE_VRM 指一个 .vrm，或把模型放进 exe 同级的 models/）"
                    .to_string(),
            ));
        };
        let model = path.to_string_lossy().into_owned();
        let renderer = BevyRenderer::with_vrm_shot(width, height, &path, VrmShot::FullBody)
            .map_err(|e| AvatarError::Render(e.to_string()))?;
        let mirage = Mirage::with_renderer(16_000, Box::new(renderer));
        // ⚠ **建好了才换** —— 失败时旧的还能用。
        self.mirage = Some(mirage);
        self.error = None;
        self.model = Some(model);
        self.frame_width = width;
        self.frame_height = height;
        self.last_natural_id = None;
        // ⚠ **重放那一组设置** —— 新建出来的 mirage 是「出厂状态」。
        let natural = self.natural_enabled;
        let speaking = self.speaking;
        self.set_natural_enabled(natural)?;
        self.set_natural_speaking(speaking)?;
        Ok(())
    }

    /// 切自然动作的**状态**（待机／说话）—— 两档的动作倾向不同。
    pub fn set_natural_speaking(&mut self, speaking: bool) -> Result<(), AvatarError> {
        // ⚠ **记下来** —— 重建（改大小）后要**重放**这一格。
        self.speaking = speaking;
        let Some(mirage) = self.mirage.as_mut() else {
            return Err(AvatarError::Unavailable(
                self
                    .error
                    .clone()
                    .unwrap_or_else(|| "数字人还没起来".to_string()),
            ));
        };
        mirage
            .set_natural_speaking(speaking)
            .map_err(|e| AvatarError::Render(e.to_string()))
    }

    /// **「现在在播哪条」** —— 宿主侧的可核读数。
    ///
    /// ⚠️ **这不是那个正式的场景报告通道** —— C ABI 场景报告的欠账**没修**
    /// ⇒ ⇒ 这一格是**桌面端走 rlib 那一路**自己问出来的。
    pub fn natural_state(&mut self) -> Result<AvatarNaturalState, AvatarError> {
        let Some(mirage) = self.mirage.as_mut() else {
            return Err(AvatarError::Unavailable(
                self
                    .error
                    .clone()
                    .unwrap_or_else(|| "数字人还没起来".to_string()),
            ));
        };
        let st = mirage
            .natural_state()
            .map_err(|e| AvatarError::Render(e.to_string()))?;
        self.note_switch(Some(&st));
        Ok(AvatarNaturalState {
            enabled: st.enabled,
            speaking: st.state == mirage_core::natural::NaturalState::Speaking,
            current_id: st.current_id.clone(),
            current_name_zh: st.current_name_zh.clone(),
            position_ms: st.position_ms,
            duration_ms: st.duration_ms,
            playing: st.playing,
            library_len: st.library_len,
            seed: st.seed,
            played: st.counters.played,
            rejected_debounce: st.counters.rejected_debounce,
            rejected_gap: st.counters.rejected_gap,
            rejected_duplicate: st.counters.rejected_duplicate,
            rejected_cooldown: st.counters.rejected_cooldown,
            rejected_no_candidate: st.counters.rejected_no_candidate,
            cooldown_skipped: st.counters.cooldown_skipped,
            switches: self.switches.iter().cloned().collect(),
        })
    }

    /// **上报一个用户事件**（发消息／说话）—— 由 mirage 侧判要不要转一圈。
    ///
    /// ⚠️ **客户端只报事件，不传动作 id** —— 「转哪一条」「什么时候转」
    /// ⇒ ⇒ 全在 mirage 侧判定（家族纪律：能力提供方实现接口并持有状态）。
    /// ⇒ ⇒ 桌面端连「转圈」这个动作 id 都不该知道。
    ///
    /// ⚠️ **不认识的事件名 ⇒ ⇒ 明确失败** —— 不许静默忽略
    /// ⇒ ⇒ 否则「上报了却什么都没发生」会长得像「转了」。
    pub fn user_event(&mut self, kind: &str) -> Result<AvatarUserEventOutcome, AvatarError> {
        let event = match kind {
            "message" => UserEvent::MessageSent,
            "speech" => UserEvent::SpeechRecognized,
            other => {
                return Err(AvatarError::Event(format!(
                    "不认识的用户事件「{other}」（只认 message／speech）"
                )))
            }
        };
        let Some(mirage) = self.mirage.as_mut() else {
            return Err(AvatarError::Unavailable(
                self
                    .error
                    .clone()
                    .unwrap_or_else(|| "数字人还没起来".to_string()),
            ));
        };
        let decision = mirage
            .user_event(event)
            .map_err(|e| AvatarError::Render(e.to_string()))?;
        Ok(AvatarUserEventOutcome {
            triggered: decision.triggered(),
            reason: decision.reason().map(|r| r.code()),
            motion_id: decision.motion_id().map(|id| id.to_string()),
        })
    }

    /// 驱骨 —— 目标姿态（**下一帧**生效）。
    pub fn set_pose(&mut self, pose: &AvatarPose) -> Result<(), AvatarError> {
        let Some(mirage) = self.mirage.as_mut() else {
            return Err(AvatarError::Unavailable(
                self
                    .error
                    .clone()
                    .unwrap_or_else(|| "数字人还没起来".to_string()),
            ));
        };
        let Some(bone) = BoneName::ALL
            .iter()
            .copied()
            .find(|b| b.as_str() == pose.bone)
        else {
            return Err(AvatarError::Pose(format!(
                "不认识的骨名「{}」（我们管 {} 根）",
                pose.bone,
                BoneName::ALL.len()
            )));
        };
        let mut frame = PoseFrame::new();
        frame.set(bone, BoneRotation::from_euler_xyz(pose.euler));
        mirage
            .set_pose(&frame)
            .map_err(|e| AvatarError::Pose(e.to_string()))
    }

    /// 播一段动作 —— **下一帧**生效。
    ///
    /// ⚠️ **动作不再写死在这一份源码里** —— 它来自 mirage 的**内置动作库**
    /// ⇒ ⇒ 「打招呼」这一条与自然动作层用的是**同一套资产**
    /// ⇒ ⇒ 改一处，桌面端与自然动作层一起变。
    pub fn play_motion(&mut self) -> Result<(), AvatarError> {
        let Some(mirage) = self.mirage.as_mut() else {
            return Err(AvatarError::Unavailable(
                self
                    .error
                    .clone()
                    .unwrap_or_else(|| "数字人还没起来".to_string()),
            ));
        };
        mirage
            .set_motion_step(NATURAL_STEP_MS)
            .map_err(|e| AvatarError::Render(e.to_string()))?;
        let clip = wave_clip()?;
        mirage
            .play_motion(&clip)
            .map_err(|e| AvatarError::Render(e.to_string()))
    }

    /// **播库里的一条动作（按 id）** —— 动作库管理页的「预览」走这一条。
    ///
    /// ⚠️ **用户动作与内置同域唯一** ⇒ ⇒ 宿主只递 id，**不递动作字节**
    ///    ⇒ ⇒ 「库里有没有这一条」「这一条能不能播」**全在 mirage 侧判**
    ///    ⇒ ⇒ 宿主自己那份静态动作表**用不上**（也不许有）。
    pub fn play_motion_id(&mut self, motion_id: &str) -> Result<(), AvatarError> {
        let Some(mirage) = self.mirage.as_mut() else {
            return Err(AvatarError::Unavailable(
                self
                    .error
                    .clone()
                    .unwrap_or_else(|| "数字人还没起来".to_string()),
            ));
        };
        // ⚠️ **步长与自然动作层同一条** ⇒ ⇒ 预览那条走得跟待机动作一样快。
        mirage
            .set_motion_step(NATURAL_STEP_MS)
            .map_err(|e| AvatarError::Render(e.to_string()))?;
        // ⚠️ **先重开一次库** —— 库是**磁盘上的账**，而这一份 mirage 起来时
        //    读的那份索引**已经过时**（动作库管理页是在**另一个** mirage 实例上
        //    导入的）⇒ ⇒ 不重开 ⇒ ⇒ 「预览刚导入的那条」永远失败。
        mirage
            .motion_library_open(None)
            .map_err(|e| AvatarError::Render(e.reason().to_string()))?;
        mirage
            .play_motion_id(motion_id)
            .map_err(|e| AvatarError::Render(e.to_string()))
    }

    /// 回中性 —— 姿态清空 ＋ 动作停掉。
    pub fn reset(&mut self) -> Result<(), AvatarError> {
        let Some(mirage) = self.mirage.as_mut() else {
            return Err(AvatarError::Unavailable(
                self
                    .error
                    .clone()
                    .unwrap_or_else(|| "数字人还没起来".to_string()),
            ));
        };
        mirage
            .set_pose(&PoseFrame::new())
            .map_err(|e| AvatarError::Pose(e.to_string()))?;
        mirage
            .stop_motion()
            .map_err(|e| AvatarError::Render(e.to_string()))?;
        mirage
            .set_motion_step(0)
            .map_err(|e| AvatarError::Render(e.to_string()))
    }
}

/// 建一个真 VRM 的数字人 —— 成了就成，不成就**说清为什么**。
fn build() -> (Option<Mirage>, Option<String>, Option<String>) {
    let Some(path) = find_model() else {
        return (
            None,
            Some(
                "没找到 VRM 模型文件（设 SHADOW_MIRAGE_VRM 指一个 .vrm，或把模型放进 exe 同级的 models/）"
                    .to_string(),
            ),
            None,
        );
    };
    let model = path.to_string_lossy().into_owned();
    match BevyRenderer::with_vrm_shot(FRAME_WIDTH, FRAME_HEIGHT, &path, VrmShot::FullBody) {
        Ok(renderer) => {
            tracing::info!(model = %model, "数字人起来了（真 VRM ＋ 全身取景）");
            let mut mirage = Mirage::with_renderer(16_000, Box::new(renderer));
            // ⚠ **默认档的步长** —— 与前端 `FRAME_INTERVAL_MS` 逐字相等（17 ms）。
            //    （用户改帧率时，`set_frame_interval` 会把它换掉。）
            if let Err(e) = mirage.set_motion_step(NATURAL_STEP_MS) {
                tracing::warn!(error = %e, "默认步长落不下去（动作层会走真实时间那一档）");
            }
            (Some(mirage), None, Some(model))
        }
        Err(e) => {
            tracing::error!(model = %model, error = %e, "数字人起不来（渲染器没起来）");
            (None, Some(format!("渲染器起不来：{e}")), Some(model))
        }
    }
}

/// 模型文件在哪 —— 候选按「越明确越靠前」排。
///
/// ⚠️ **出包后模型得在资源目录里** —— 现在它**随包走**了
///    ⇒ ⇒ tauri 的 bundle.resources 把 resources/models/anna.vrm
///    ⇒ ⇒ 映射成 models/anna.vrm ⇒ ⇒ **装在 exe 同级**
///    ⇒ ⇒ 下面第 ② 条候选就是**安装包里的那个位置**。
///    ⇒ ⇒ 全部落空 ⇒ ⇒ **明确失败**（前端退回 2D 脸，规格 §6）。
pub fn find_model() -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();
    // ① 用户点名（环境变量）—— 换模型的口子。
    if let Ok(p) = std::env::var("SHADOW_MIRAGE_VRM") {
        candidates.push(PathBuf::from(p));
    }
    // ② **打包位**（出包后模型就在这儿 —— exe 同级 models/anna.vrm）。
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push(dir.join("models").join("anna.vrm"));
            candidates.push(dir.join("anna.vrm"));
        }
    }
    // ③ 开发期：**打包位的那一份**（同一个 resources/ 目录）
    //    ⇒ ⇒ 开发与发行**同一个位置** ⇒ ⇒ 开发时看见的就是发行时带的。
    candidates.push(
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("resources/models/anna.vrm"),
    );
    // ④ 开发期兜底：源码仓里那一份真模型（CC0，VRM 0.0）
    //    ⇒ ⚠️ 这条**只在工作树布局下成立**（五级相对路径）⇒ ⇒ 兜底，不是主路。
    candidates.push(
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("../../../../../mirage/crates/mirage-render/assets/anna.vrm"),
    );
    candidates.into_iter().find(|p| p.is_file())
}

/// 一段「打招呼」动作 —— **来自 mirage 的内置动作库**（greet_wave）。
///
/// ⚠️ **为什么不再在这儿写死** —— 早先那版在桌面端源码里手搓了三条关键帧
/// ⇒ ⇒ 桌面端与自然动作层**各有一份动作** ⇒ ⇒ 两边会漂
/// ⇒ ⇒ 现在统一从库里取。
pub fn wave_clip() -> Result<MotionClip, AvatarError> {
    let lib = builtin_motion_library()
        .map_err(|e| AvatarError::Render(format!("内置动作库读不出来：{e}")))?;
    lib.get("greet_wave")
        .map(|m| m.clip.clone())
        .ok_or_else(|| AvatarError::Render("动作库里没有 greet_wave".to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_error_face_carries_a_code_and_a_message() {
        let e = AvatarError::Unavailable("模型没找到".into());
        let json = serde_json::to_string(&e).expect("错误要能序列化");
        assert!(json.contains("AVATAR_UNAVAILABLE"), "{json}");
        assert!(json.contains("模型没找到"), "{json}");
    }

    #[test]
    fn the_wave_clip_comes_from_the_builtin_motion_library() {
        // ⚠️ **动作不再写死在桌面端** —— 它来自 mirage 的内置动作库
        // ⇒ ⇒ 桌面端与自然动作层用的是**同一套资产**。
        let clip = wave_clip().expect("内置动作库里要有 greet_wave");
        assert_eq!(clip.duration_ms, 2000, "greet_wave 的时长变了");
        let track = clip
            .track(BoneName::RightUpperArm)
            .expect("greet_wave 要动右大臂");
        assert!(!track.keys.is_empty());
        // ⚠️ **它确实抬了臂** —— 有一帧的 Z 分量够大。
        let max_z = track
            .keys
            .iter()
            .map(|k| k.rot.z.abs())
            .fold(0.0f32, f32::max);
        assert!(max_z > 0.5, "右大臂抬得不够（z 最大 {max_z}）");
        assert!(
            clip.tags.iter().any(|t| t == "greet"),
            "greet_wave 少了 greet 标签：{:?}",
            clip.tags
        );
    }

    #[test]
    fn the_builtin_library_has_at_least_four_motions() {
        // ⚠️ **桌面端拿到的那份库**也得有若干条彼此可分辨的动作
        // ⇒ ⇒ 不然「自然动作」在宿主侧就是空的。
        let lib = builtin_motion_library().expect("内置动作库必须读得出来");
        assert!(lib.len() >= 4, "动作库只有 {} 条", lib.len());
        let mut ids: Vec<&str> = lib.ids().collect();
        ids.sort_unstable();
        let n = ids.len();
        ids.dedup();
        assert_eq!(ids.len(), n, "动作库里有重名的 id");
        for m in lib.motions() {
            assert!(m.duration_ms() > 0, "{} 的时长是 0", m.id);
        }
    }

    #[test]
    fn the_switch_log_records_every_motion_change() {
        // ⚠️ **没有 mirage 也要能测** —— 这一格是**纯逻辑**（切记录）
        // ⇒ ⇒ 不需要 GPU ⇒ ⇒ 到处都能跑。
        let mut avatar = Avatar {
            mirage: None,
            error: None,
            model: None,
            started: Instant::now(),
            switches: VecDeque::new(),
            last_natural_id: None,
            // ⚠️ **这五格跟生产初始化器同款** —— `c246e290` 给 `Avatar` 加了
            // `frame_width`／`frame_height`／`step_ms`／`natural_enabled`／`speaking`
            // ⇒ ⇒ 这个测试初始化器**没跟着补** ⇒ ⇒ `cargo test --lib` 整个 lib
            // test target 编译不过 ⇒ ⇒ **桌面端的 Rust 单测跑不起来**
            // （`cargo check` 不编译测试 cfg ⇒ ⇒ 隐形 ⇒ ⇒ 本刀第一遍就撞上了）。
            frame_width: FRAME_WIDTH,
            frame_height: FRAME_HEIGHT,
            step_ms: NATURAL_STEP_MS,
            natural_enabled: false,
            speaking: false,
        };
        let st = |id: Option<&str>| NaturalStateReport {
            enabled: true,
            state: mirage_core::natural::NaturalState::Idle,
            current_id: id.map(|s| s.to_string()),
            current_name_zh: id.map(|s| s.to_string()),
            position_ms: 0,
            duration_ms: Some(900),
            blend: 1.0,
            playing: id.is_some(),
            manual: false,
            seed: 1,
            library_len: 6,
            counters: Default::default(),
        };
        avatar.note_switch(Some(&st(Some("nod"))));
        avatar.note_switch(Some(&st(Some("nod"))));
        avatar.note_switch(Some(&st(Some("gaze_sway"))));
        assert_eq!(
            avatar.switches.len(),
            2,
            "同一条动作不该记两次 ⇒ ⇒ 切记录坏了"
        );
        assert_eq!(avatar.switches[0].id, "nod");
        assert_eq!(avatar.switches[1].id, "gaze_sway");
        // ⚠️ **时间戳必须单调** —— 真机读数靠它排序。
        assert!(
            avatar.switches[0].at_ms <= avatar.switches[1].at_ms,
            "切换时间戳没有单调递增"
        );
    }

    #[test]
    fn the_natural_step_matches_the_desktop_frame_interval() {
        // ⚠️ **这一格钉的是「前后端对齐」**，不是「某个帧率」。
        //
        // ⚠️ **为什么改钉** —— 早先那格钉的是「桌面端帧循环是 **10 fps**」
        // ⇒ ⇒ **它自己就是错的**：前端 `FRAME_INTERVAL_MS` 当时是 **83 ms（＝12 fps）**
        // ⇒ ⇒ 后端每 83 ms 来一帧却每帧推进 100 ms ⇒ ⇒ **动作比真实时间快约 20%**
        // ⇒ ⇒ 也就是说：那一格**测的是一个不存在的帧率**，且**测不出真实的速度差**
        // ⇒ ⇒ 钉一个会漂的数字 ⇒ ⇒ 下次改帧率它就假红，而真正的错位它又抓不住。
        //
        // ⇒ ⇒ 新口径：**后端的 `NATURAL_STEP_MS` 必须等于前端的 `FRAME_INTERVAL_MS`**
        // ⇒ ⇒ 直接读前端的源文件（不是抄一份表）⇒ ⇒ 单边改会被逮到。
        let ts = include_str!("../../src/lib/mirageAvatar.ts");
        let frontend = frontend_frame_interval_ms(ts);
        assert_eq!(
            NATURAL_STEP_MS,
            frontend,
            "桌面端后端步长 {NATURAL_STEP_MS} ms 与前端帧间隔 {frontend} ms 不一致 \
             ⇒ ⇒ 动作的速度会被帧间隔错开（实测：83/100 ⇒ ⇒ 快约 20%）"
        );
        // ⚠️ **顺带钉住采样点密度** —— 「一跳一跳」的直接来源是**采样太稀」。
        assert!(
            NATURAL_STEP_MS <= 50,
            "桌面端帧间隔 {NATURAL_STEP_MS} ms ⇒ ⇒ 每秒只有 {} 个姿势采样点 \
             ⇒ ⇒ 采样太稀 ⇒ ⇒ 「一跳一跳」没治掉",
            1000 / NATURAL_STEP_MS.max(1)
        );
        println!(
            "产物级读数（桌面端帧间隔）：前后端都是 {NATURAL_STEP_MS} ms ⇒ ⇒ \
             {} fps ⇒ ⇒ 每秒 {} 个姿势采样点（早先 83 ms/12 fps ⇒ ⇒ 100 ms 步长 ⇒ ⇒ 快约 20%）",
            1000 / NATURAL_STEP_MS,
            1000 / NATURAL_STEP_MS
        );
    }

    /// 从前端源文件里读出 `FRAME_INTERVAL_MS` 的值（**直接读源，不是抄表**）。
    fn frontend_frame_interval_ms(ts: &str) -> u32 {
        let needle = "export const FRAME_INTERVAL_MS";
        let at = ts
            .find(needle)
            .unwrap_or_else(|| panic!("前端源文件里没有 {needle} ⇒ ⇒ 判据问错了地方"));
        let rest = &ts[at + needle.len()..];
        let eq = rest
            .find('=')
            .unwrap_or_else(|| panic!("前端 {needle} 没有赋值"));
        let digits: String = rest[eq + 1..]
            .chars()
            .skip_while(|c| c.is_whitespace())
            .take_while(|c| c.is_ascii_digit())
            .collect();
        digits
            .parse::<u32>()
            .unwrap_or_else(|_| panic!("前端 {needle} 的值读不出来（读到 {digits:?}）"))
    }

    #[test]
    fn the_frame_wire_format_carries_its_own_size() {
        let frame = AvatarFrame {
            width: 2,
            height: 1,
            rgba: vec![1, 2, 3, 4, 5, 6, 7, 8],
        };
        let bytes = encode_frame(&frame);
        assert_eq!(bytes.len(), FRAME_HEADER_BYTES + 8);
        assert_eq!(bytes[0], 0, "状态字节必须是 0（正常）");
        assert_eq!(
            u32::from_le_bytes([bytes[1], bytes[2], bytes[3], bytes[4]]),
            2,
            "宽必须跟着帧走（前端不许另问一次）"
        );
        assert_eq!(
            u32::from_le_bytes([bytes[5], bytes[6], bytes[7], bytes[8]]),
            1,
            "高必须跟着帧走"
        );
        assert_eq!(
            &bytes[FRAME_HEADER_BYTES..],
            &frame.rgba[..],
            "像素原样跟在头部后面"
        );
    }

    #[test]
    fn a_failed_frame_carries_the_real_reason() {
        let bytes = encode_error("GPU 起不来");
        assert_eq!(bytes[0], 1, "状态字节必须是 1（失败）");
        let len =
            u32::from_le_bytes([bytes[9], bytes[10], bytes[11], bytes[12]]) as usize;
        assert_eq!(
            String::from_utf8(bytes[FRAME_HEADER_BYTES..FRAME_HEADER_BYTES + len].to_vec())
                .expect("原因必须是 UTF-8"),
            "GPU 起不来",
            "失败必须带真实原因"
        );
    }

    #[test]
    fn a_frame_is_rgba_and_row_zero_is_the_top() {
        // 帧契约：byte_len ＝ 宽 × 高 × 4，第 0 行是图像的**上**。
        let desc =
            mirage_core::FrameDesc::tight(FRAME_WIDTH, FRAME_HEIGHT).expect("尺寸合法");
        assert_eq!(
            desc.byte_len() as usize,
            FRAME_WIDTH as usize * FRAME_HEIGHT as usize * 4
        );
    }
}
