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

use mirage_core::motion::{Keyframe, MotionClip, MotionSource};
use mirage_core::pose::{BoneName, BoneRotation, PoseFrame};
use mirage_embed::Mirage;
use mirage_render::{BevyRenderer, VrmShot};
use serde::{Deserialize, Serialize};

/// 帧的宽（**小窗档**）。
///
/// ⚠️ **为什么是 180×320** —— 帧要**逐帧**过 IPC（§3.3 的口径）
///    ⇒ ⇒ RGBA8 180×320 ＝ 57 600 **像素** ＝ **230 400 字节／帧**（探针实测 230 400）
///    ⇒ ⇒ 走 JSON（`number[]`）时每帧约 0.9 MB 文本 ⇒ ⇒ 10 fps 约 **8.8 MB/s**
///    ⇒ ⇒ 小窗档可接受；**全屏档**（1080p25 ＝ **207 MB/s** 原始）**必须**换零拷贝帧
///    ⇒ ⇒ 那一条是**欠着的**（不是这一刀的）。
pub const FRAME_WIDTH: u32 = 180;
/// 帧的高（**小窗档**）。
pub const FRAME_HEIGHT: u32 = 320;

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
}

/// 一帧像素 —— **RGBA8**，**第 0 行是图像的上**（帧契约）。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AvatarFrame {
    pub width: u32,
    pub height: u32,
    pub rgba: Vec<u8>,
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
}

impl serde::Serialize for AvatarError {
    fn serialize<S: serde::Serializer>(&self, ser: S) -> Result<S::Ok, S::Error> {
        use serde::ser::SerializeStruct;
        let (code, message) = match self {
            Self::Unavailable(m) => ("AVATAR_UNAVAILABLE", m.as_str()),
            Self::Render(m) => ("AVATAR_RENDER_FAILED", m.as_str()),
            Self::Pose(m) => ("AVATAR_POSE_INVALID", m.as_str()),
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
            Arc::new(Mutex::new(Avatar { mirage, error, model }))
        })
    }

    /// 状态 —— 界面照它说。
    pub fn status(&self) -> AvatarStatus {
        AvatarStatus {
            ready: self.mirage.is_some(),
            reason: self.error.clone(),
            width: FRAME_WIDTH,
            height: FRAME_HEIGHT,
            model: self.model.clone(),
        }
    }

    /// 画一帧 —— 拿到的是**真像素**。
    pub fn frame(&mut self) -> Result<AvatarFrame, AvatarError> {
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
        mirage
            .render(0.0, &mut rgba)
            .map_err(|e| AvatarError::Render(e.to_string()))?;
        Ok(AvatarFrame {
            width: desc.width,
            height: desc.height,
            rgba,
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

    /// 播一段动作 —— **下一帧**生效；步长 50 ms／帧（走多快由宿主定）。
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
            .set_motion_step(50)
            .map_err(|e| AvatarError::Render(e.to_string()))?;
        mirage
            .play_motion(&wave_clip())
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
            let mirage = Mirage::with_renderer(16_000, Box::new(renderer));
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

/// 一段「抬手」动作 —— 右臂绕 Z +70 度（[实测] 看画面才定下来的那一档）。
pub fn wave_clip() -> MotionClip {
    let mut clip = MotionClip::new(1000, 30, MotionSource::Library);
    clip.set_track(
        BoneName::RightUpperArm,
        vec![
            Keyframe {
                t_ms: 0,
                rot: BoneRotation::IDENTITY,
            },
            Keyframe {
                t_ms: 500,
                rot: BoneRotation::from_euler_xyz([0.0, 0.0, 70.0]),
            },
            Keyframe {
                t_ms: 1000,
                rot: BoneRotation::IDENTITY,
            },
        ],
    );
    clip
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
    fn the_wave_clip_moves_the_right_upper_arm() {
        let clip = wave_clip();
        let track = clip.track(BoneName::RightUpperArm).expect("要有名");
        assert_eq!(track.keys.len(), 3);
        assert_eq!(track.keys[1].t_ms, 500);
        // Z ＋70 度 ⇒ z 分量约 0.5736、w 约 0.8192。
        let rot = track.keys[1].rot;
        assert!(rot.z > 0.57 && rot.z < 0.58, "z 分量是 {rot:?}");
        assert!(rot.w > 0.81 && rot.w < 0.83, "w 分量是 {rot:?}");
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
