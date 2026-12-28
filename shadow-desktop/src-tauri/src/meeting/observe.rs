//! 「会议是否在进行」的**判据** —— 纯逻辑 ＋ 进程内状态；**零设备依赖**。
//!
//! ## 硬触发判据
//!
//! > **白名单命中 ∧ 音频会话 Active ∧ 持续 Active ≥ 2.5 s ∧ 有可见窗口**
//!
//! ## 为什么是「持续 Active」而不是「持续有声（峰值包络）」
//!
//! 规格初稿写的是「该会话峰值包络 > −45 dBFS」⇒ ⇒ 但**会话电平拿不到**：
//! `IAudioSessionControl2` **不提供**峰值表 ⇒ ⇒ 要拿电平就得**采音**
//! ⇒ ⇒ **采音发生在同意之前** ＝ 合规事故 ⇒ ⇒ 那一格**不能**做。
//!
//! ⇒ ⇒ 改用 **Windows 的 `Active` 语义**：`Active` ＝ **有音频流在跑且未静音**
//! （被静音的会话在 Windows 里就是 `Inactive`）⇒ ⇒ **免采音**即可判「它在出声」。
//! ⇒ ⇒ 代价：这是**近似口径**（分不出「在出声」与「在放一个听不见的流」）
//! ⇒ ⇒ 真机级**待验**（定案文档 §9）。
//!
//! ## 为什么持续门限 2.5 s
//!
//! 系统提示音／IM 的「滴」会让会话短暂 `Active` ⇒ ⇒ 2.5 s 把它们挡在外面
//! ⇒ ⇒ 少一次「开会吗」的骚扰。

use std::collections::{HashMap, HashSet};

use super::apps::{self, MeetingAppAnchor};

/// 音频探针的三态 —— **「查不到」不等于「没有会议」**。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AudioProbeState {
    /// 探针可用。
    Ok,
    /// 探针**不可用**（COM 失败／没有音频会话管理器）。
    Unavailable,
    /// 被拒绝／被系统策略挡住。
    Denied,
}

impl AudioProbeState {
    /// 是不是「可用」。**只有这一档**才允许进硬触发。
    pub fn is_ok(self) -> bool {
        matches!(self, AudioProbeState::Ok)
    }
}

/// 音频会话状态（对应 WASAPI `AudioSessionState`）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SessionState {
    /// 有音频流在跑（且未静音）。
    Active,
    /// 没有音频流在跑（或被静音）。
    Inactive,
}

/// 一次观测 —— **设备面**给出的原始事实（**不含任何判定**）。
#[derive(Debug, Clone)]
pub struct MeetingObservation {
    /// 出声那个进程的可执行文件路径或文件名。
    pub exe_name: String,
    /// 进程 id。
    pub pid: u32,
    /// 音频会话状态。
    pub session_state: SessionState,
    /// 该进程**当前有没有可见窗口**。
    pub window_visible: bool,
    /// 观测时刻（毫秒，单调钟）。
    pub observed_at_ms: u64,
}

/// 判据参数 —— **集中一处** ⇒ ⇒ 调参不散落在判据里。
#[derive(Debug, Clone, Copy)]
pub struct TriggerConfig {
    /// 会话要连续 Active 多久才算「在开会」（毫秒）。
    pub sustained_active_ms: u64,
    /// 同一 (app_id, pid) 触发后的冷却（毫秒）。
    pub cooldown_ms: u64,
    /// 会话转 Inactive 多久之后算「会开完了」（毫秒）。
    pub inactive_grace_ms: u64,
}

impl Default for TriggerConfig {
    fn default() -> Self {
        Self {
            sustained_active_ms: 2_500,
            cooldown_ms: 300_000,
            inactive_grace_ms: 30_000,
        }
    }
}

/// 硬触发的**证据** —— 「哪几条合取项为真」⇒ ⇒ 失败要说得出为什么。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TriggerEvidence {
    /// 进程名命中识别表。
    AnchorMatched,
    /// 音频会话 Active。
    SessionActive,
    /// 持续 Active 够门限。
    SustainedActive { active_ms: u64 },
    /// 有可见窗口。
    WindowVisible,
}

/// 一次硬触发的结果。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MeetingDetection {
    /// 会议键（同一场会里稳定）。
    pub meeting_key: String,
    /// 命中的软件 id。
    pub app_id: &'static str,
    /// 命中的软件显示名。
    pub display_name: &'static str,
    /// 进程 id。
    pub pid: u32,
    /// 触发时刻（毫秒）。
    pub detected_at_ms: u64,
    /// 判据成立的证据链。
    pub evidence: Vec<TriggerEvidence>,
}

/// 会议结束的原因。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EndReason {
    /// 音频会话持续 `Inactive` 超过宽限期。
    AudioInactive,
    /// 会议进程退出。
    ProcessExit,
}

/// 一次结束回收。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MeetingEnd {
    /// 被回收的会议键。
    pub meeting_key: String,
    /// 结束原因。
    pub reason: EndReason,
}

/// 检测器的输出信号。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum DetectorSignal {
    /// 什么都不该做（不是会议软件／冷却中／本场已问过）。
    Idle,
    /// 软信号：像会议但**不满足硬触发** ⇒ ⇒ 只进预备态（托盘红点），**不发询问**。
    Suspected,
    /// 探针失灵 ⇒ ⇒ **降级为软信号**，**不**谎称「没有会议」。
    ProbeUnavailable,
    /// 硬触发：可以问用户了。
    Detected(MeetingDetection),
    /// 会议结束（会议键回收）。
    Ended(MeetingEnd),
}

/// 会议键 —— `f(app_id, pid, 首次进入会议的秒级时间戳)`。
///
/// ⚠️ 用**首次 Active 的秒级桶**而不是「触发时刻」
/// ⇒ ⇒ 同一场会里反复观测**不会**换键；
/// ⇒ ⇒ 进程退出再启动 ⇒ ⇒ 桶变了 ⇒ ⇒ **新键**。
pub fn meeting_key(app_id: &str, pid: u32, first_active_ms: u64) -> String {
    format!("{app_id}:{pid}:{}", first_active_ms / 1000)
}

/// 一个 (app_id, pid) 的槽位。
#[derive(Debug, Clone)]
struct Slot {
    /// 本场**首次**观察到 Active 的时刻。
    first_active_ms: u64,
    /// 转 Inactive 的时刻（`None` ＝ 还在 Active）。
    inactive_since_ms: Option<u64>,
    /// 本场已经报过的会议键。
    meeting_key: Option<String>,
}

/// 会议检测器 —— 持**本机设备事实**（会议键表／冷却表／探针可用性）。
///
/// ⚠️ 它**不持有会议会话**（那是大脑那一侧的事）⇒ ⇒ 两边不重叠。
#[derive(Debug, Default)]
pub struct MeetingDetector {
    config: TriggerConfig,
    slots: HashMap<(&'static str, u32), Slot>,
    /// 已经**问过**的会议键 ⇒ ⇒ 同一场只问一次。
    ///
    /// ⚠️ **这一份是「快速路径」，不是权威** —— 权威那份在**大脑**（会议会话与同意
    ///    落账是持久化的）⇒ ⇒ 桌面端**重启后**这份记忆会丢 ⇒ ⇒ 那时同一场会被
    ///    再问一次 ⇒ ⇒ 治法是**大脑**在 `meeting/observed` 的回执里告诉桌面端
    ///    「这一场已经问过」⇒ ⇒ 大脑那份持久记录才是唯一真源。
    asked_keys: HashSet<String>,
    /// 已经**结束**的会议键 ⇒ ⇒ 本场不再问（同样：快速路径，权威在大脑侧）。
    closed_keys: HashSet<String>,
    /// 最近一次硬触发的时刻（按 (app_id, pid) 记）—— 冷却。
    last_trigger_ms: HashMap<(&'static str, u32), u64>,
}

impl MeetingDetector {
    /// 默认参数（2.5 s 持续／5 min 冷却／30 s 宽限）。
    pub fn new() -> Self {
        Self::default()
    }

    /// 带自定义参数。
    pub fn with_config(config: TriggerConfig) -> Self {
        Self {
            config,
            ..Self::default()
        }
    }

    /// 喂一次观测，出一个信号。
    pub fn observe(&mut self, obs: &MeetingObservation, probe: AudioProbeState) -> DetectorSignal {
        // ① 探针三态：**查不到**不是「没有会议」⇒ ⇒ 显式降级，绝不谎称。
        if !probe.is_ok() {
            return DetectorSignal::ProbeUnavailable;
        }
        // ② 硬锚点：不在表里 ⇒ ⇒ 不是会议软件。
        let Some(anchor) = apps::match_by_exe(&obs.exe_name) else {
            return DetectorSignal::Idle;
        };
        let slot_key = (anchor.app_id, obs.pid);
        match obs.session_state {
            SessionState::Active => self.on_active(anchor, obs, slot_key),
            SessionState::Inactive => self.on_inactive(obs, slot_key),
        }
    }

    /// 会议进程退出 ⇒ ⇒ 立即结束这一场（不等宽限期）。
    pub fn process_exited(&mut self, app_id: &str, pid: u32) -> Option<MeetingEnd> {
        let slot_key = self
            .slots
            .keys()
            .find(|(a, p)| *a == app_id && *p == pid)
            .copied()?;
        let slot = self.slots.remove(&slot_key)?;
        let key = slot.meeting_key?;
        self.closed_keys.insert(key.clone());
        Some(MeetingEnd {
            meeting_key: key,
            reason: EndReason::ProcessExit,
        })
    }

    /// 某个进程当前那一场的会议键（没有则 `None`）。
    pub fn current_meeting_key(&self, app_id: &str, pid: u32) -> Option<&str> {
        self.slots
            .iter()
            .find(|((a, p), _)| *a == app_id && *p == pid)
            .and_then(|(_, s)| s.meeting_key.as_deref())
    }

    fn on_active(
        &mut self,
        anchor: &'static MeetingAppAnchor,
        obs: &MeetingObservation,
        slot_key: (&'static str, u32),
    ) -> DetectorSignal {
        let now = obs.observed_at_ms;
        // ── 槽位推进 ──
        // 重新 Active 时：若上一次 Inactive 已过宽限期 ⇒ ⇒ **新的一场**（新键）；
        // 若没过 ⇒ ⇒ 只是同一场里的一次短暂静默（键不变）。
        let (first_active_ms, is_new_meeting) = match self.slots.get(&slot_key) {
            None => (now, true),
            Some(slot) => match slot.inactive_since_ms {
                None => (slot.first_active_ms, false),
                Some(inactive_since) => {
                    if now.saturating_sub(inactive_since) >= self.config.inactive_grace_ms {
                        (now, true)
                    } else {
                        (slot.first_active_ms, false)
                    }
                }
            },
        };
        {
            let slot = self.slots.entry(slot_key).or_insert(Slot {
                first_active_ms,
                inactive_since_ms: None,
                meeting_key: None,
            });
            slot.first_active_ms = first_active_ms;
            slot.inactive_since_ms = None;
            if is_new_meeting {
                slot.meeting_key = None;
            }
        }

        let active_ms = now.saturating_sub(first_active_ms);
        // ③ 持续门限：没够 ⇒ ⇒ 预备态（**不发询问**）。
        if active_ms < self.config.sustained_active_ms {
            return DetectorSignal::Suspected;
        }
        // ④ 有可见窗口：会议软件是主进程内的 web 内容 ⇒ ⇒ 没窗不像在开会。
        if !obs.window_visible {
            return DetectorSignal::Suspected;
        }
        // ⑤ 冷却：同一 (app_id, pid) 触发后 N 分钟内不再问。
        if let Some(last) = self.last_trigger_ms.get(&slot_key) {
            if now.saturating_sub(*last) < self.config.cooldown_ms {
                return DetectorSignal::Idle;
            }
        }
        let key = meeting_key(anchor.app_id, obs.pid, first_active_ms);
        // ⑥ 同一场只问一次（问过／已结束 ⇒ ⇒ 都不再问）。
        if self.asked_keys.contains(&key) || self.closed_keys.contains(&key) {
            return DetectorSignal::Idle;
        }
        self.asked_keys.insert(key.clone());
        self.last_trigger_ms.insert(slot_key, now);
        if let Some(slot) = self.slots.get_mut(&slot_key) {
            slot.meeting_key = Some(key.clone());
        }
        DetectorSignal::Detected(MeetingDetection {
            meeting_key: key,
            app_id: anchor.app_id,
            display_name: anchor.display_name,
            pid: obs.pid,
            detected_at_ms: now,
            evidence: vec![
                TriggerEvidence::AnchorMatched,
                TriggerEvidence::SessionActive,
                TriggerEvidence::SustainedActive { active_ms },
                TriggerEvidence::WindowVisible,
            ],
        })
    }

    fn on_inactive(
        &mut self,
        obs: &MeetingObservation,
        slot_key: (&'static str, u32),
    ) -> DetectorSignal {
        let now = obs.observed_at_ms;
        let (inactive_since, meeting_key, needs_mark) = match self.slots.get(&slot_key) {
            None => return DetectorSignal::Idle,
            Some(slot) => (
                slot.inactive_since_ms.unwrap_or(now),
                slot.meeting_key.clone(),
                slot.inactive_since_ms.is_none(),
            ),
        };
        if needs_mark {
            if let Some(slot) = self.slots.get_mut(&slot_key) {
                slot.inactive_since_ms = Some(now);
            }
        }
        // 宽限期内 ⇒ ⇒ 还不算结束（会议里插播一句广告不该结束这一场）。
        if now.saturating_sub(inactive_since) < self.config.inactive_grace_ms {
            return DetectorSignal::Idle;
        }
        self.slots.remove(&slot_key);
        match meeting_key {
            Some(key) => {
                self.closed_keys.insert(key.clone());
                DetectorSignal::Ended(MeetingEnd {
                    meeting_key: key,
                    reason: EndReason::AudioInactive,
                })
            }
            // 从没硬触发过（只是预备态）⇒ ⇒ 不算一场会。
            None => DetectorSignal::Idle,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn obs(exe: &str, pid: u32, state: SessionState, window: bool, at: u64) -> MeetingObservation {
        MeetingObservation {
            exe_name: exe.to_string(),
            pid,
            session_state: state,
            window_visible: window,
            observed_at_ms: at,
        }
    }

    #[test]
    fn 判据_进程命中但没有音频_不硬触发() {
        let mut d = MeetingDetector::new();
        let s = d.observe(
            &obs("Feishu.exe", 1, SessionState::Inactive, true, 1_000),
            AudioProbeState::Ok,
        );
        assert_eq!(s, DetectorSignal::Idle);
    }

    #[test]
    fn 判据_非会议软件_不硬触发() {
        let mut d = MeetingDetector::new();
        let s = d.observe(
            &obs("chrome.exe", 1, SessionState::Active, true, 1_000),
            AudioProbeState::Ok,
        );
        assert_eq!(s, DetectorSignal::Idle);
    }

    #[test]
    fn 判据_持续不到门限_只进预备态() {
        let mut d = MeetingDetector::new();
        // 第一次看见 Active ⇒ 计时开始。
        assert_eq!(
            d.observe(
                &obs("Feishu.exe", 7, SessionState::Active, true, 1_000),
                AudioProbeState::Ok
            ),
            DetectorSignal::Suspected
        );
        // 持续 0.5 s ⇒ ⇒ 不够 2.5 s ⇒ ⇒ 仍不进硬触发。
        assert_eq!(
            d.observe(
                &obs("Feishu.exe", 7, SessionState::Active, true, 1_500),
                AudioProbeState::Ok
            ),
            DetectorSignal::Suspected
        );
    }

    #[test]
    fn 判据_持续够且有窗_硬触发() {
        let mut d = MeetingDetector::new();
        d.observe(
            &obs("Feishu.exe", 7, SessionState::Active, true, 1_000),
            AudioProbeState::Ok,
        );
        let s = d.observe(
            &obs("Feishu.exe", 7, SessionState::Active, true, 4_000),
            AudioProbeState::Ok,
        );
        let DetectorSignal::Detected(det) = s else {
            panic!("应当硬触发，实际 {s:?}");
        };
        assert_eq!(det.app_id, "feishu");
        assert_eq!(det.display_name, "飞书会议");
        assert_eq!(det.pid, 7);
        assert!(det
            .evidence
            .contains(&TriggerEvidence::SustainedActive { active_ms: 3_000 }));
        assert!(det.evidence.contains(&TriggerEvidence::WindowVisible));
    }

    #[test]
    fn 判据_有声但没有可见窗口_只进预备态() {
        let mut d = MeetingDetector::new();
        d.observe(
            &obs("Feishu.exe", 7, SessionState::Active, false, 1_000),
            AudioProbeState::Ok,
        );
        assert_eq!(
            d.observe(
                &obs("Feishu.exe", 7, SessionState::Active, false, 9_000),
                AudioProbeState::Ok
            ),
            DetectorSignal::Suspected
        );
    }

    #[test]
    fn 判据_同一场只问一次() {
        let mut d = MeetingDetector::new();
        d.observe(
            &obs("Feishu.exe", 7, SessionState::Active, true, 1_000),
            AudioProbeState::Ok,
        );
        let first = d.observe(
            &obs("Feishu.exe", 7, SessionState::Active, true, 4_000),
            AudioProbeState::Ok,
        );
        let DetectorSignal::Detected(det) = first else {
            panic!("应当硬触发");
        };
        // 再一次观测（**同一场**）⇒ ⇒ 不再触发。
        let second = d.observe(
            &obs("Feishu.exe", 7, SessionState::Active, true, 5_000),
            AudioProbeState::Ok,
        );
        assert_eq!(second, DetectorSignal::Idle);
        assert_eq!(
            d.current_meeting_key("feishu", 7),
            Some(det.meeting_key.as_str())
        );
    }

    #[test]
    fn 判据_会议键_同一场稳定_进程重启换键() {
        let mut d = MeetingDetector::new();
        d.observe(
            &obs("Feishu.exe", 7, SessionState::Active, true, 1_000),
            AudioProbeState::Ok,
        );
        let DetectorSignal::Detected(det) = d.observe(
            &obs("Feishu.exe", 7, SessionState::Active, true, 4_000),
            AudioProbeState::Ok,
        ) else {
            panic!("应当硬触发");
        };
        // 进程退出 ⇒ ⇒ 结束回收 ＋ 键入「已结束」。
        let ended = d.process_exited("feishu", 7).expect("应当回收");
        assert_eq!(ended.meeting_key, det.meeting_key);
        assert_eq!(ended.reason, EndReason::ProcessExit);
        // 同一 PID 再启动 ⇒ ⇒ **新键**（但冷却期内不再问）。
        d.observe(
            &obs("Feishu.exe", 7, SessionState::Active, true, 20_000),
            AudioProbeState::Ok,
        );
        let s = d.observe(
            &obs("Feishu.exe", 7, SessionState::Active, true, 24_000),
            AudioProbeState::Ok,
        );
        assert_eq!(s, DetectorSignal::Idle, "冷却期内不该再问");
    }

    #[test]
    fn 判据_结束回收_会话转非活跃超过宽限期() {
        let mut d = MeetingDetector::new();
        d.observe(
            &obs("Feishu.exe", 7, SessionState::Active, true, 1_000),
            AudioProbeState::Ok,
        );
        let DetectorSignal::Detected(det) = d.observe(
            &obs("Feishu.exe", 7, SessionState::Active, true, 4_000),
            AudioProbeState::Ok,
        ) else {
            panic!("应当硬触发");
        };
        // 刚转 Inactive ⇒ ⇒ 还在宽限期内 ⇒ ⇒ 不算结束。
        assert_eq!(
            d.observe(
                &obs("Feishu.exe", 7, SessionState::Inactive, true, 5_000),
                AudioProbeState::Ok
            ),
            DetectorSignal::Idle
        );
        // 超过宽限期 ⇒ ⇒ 结束 ＋ 回收键。
        let s = d.observe(
            &obs("Feishu.exe", 7, SessionState::Inactive, true, 40_000),
            AudioProbeState::Ok,
        );
        assert_eq!(
            s,
            DetectorSignal::Ended(MeetingEnd {
                meeting_key: det.meeting_key.clone(),
                reason: EndReason::AudioInactive
            })
        );
        assert_eq!(d.current_meeting_key("feishu", 7), None);
    }

    #[test]
    fn 判据_探针失灵_说判不了不谎称没有会议() {
        let mut d = MeetingDetector::new();
        for probe in [AudioProbeState::Unavailable, AudioProbeState::Denied] {
            let s = d.observe(
                &obs("Feishu.exe", 7, SessionState::Active, true, 4_000),
                probe,
            );
            assert_eq!(s, DetectorSignal::ProbeUnavailable);
        }
    }

    #[test]
    fn 判据_短暂静默不结束这一场_超过宽限期才算新的一场() {
        let mut d = MeetingDetector::new();
        d.observe(
            &obs("Feishu.exe", 7, SessionState::Active, true, 1_000),
            AudioProbeState::Ok,
        );
        let DetectorSignal::Detected(det) = d.observe(
            &obs("Feishu.exe", 7, SessionState::Active, true, 4_000),
            AudioProbeState::Ok,
        ) else {
            panic!("应当硬触发");
        };
        // 静默 10 s（< 30 s 宽限期）⇒ ⇒ 同一场。
        d.observe(
            &obs("Feishu.exe", 7, SessionState::Inactive, true, 5_000),
            AudioProbeState::Ok,
        );
        d.observe(
            &obs("Feishu.exe", 7, SessionState::Active, true, 15_000),
            AudioProbeState::Ok,
        );
        assert_eq!(
            d.current_meeting_key("feishu", 7),
            Some(det.meeting_key.as_str())
        );
    }
}
