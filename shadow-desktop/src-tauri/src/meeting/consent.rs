//! **采集同意闸** —— 未经用户显式同意，采集器**不可被唤醒**。
//!
//! ## 为什么这一格必须在桌面端
//!
//! 采集器（WASAPI loopback）**就在桌面端进程里** ⇒ ⇒ 「能不能开录」的**最后一道**
//! 必须在这个进程里 ⇒ ⇒ 它不能只是一条「约定」⇒ ⇒ 它是**结构上的**闸：
//! [`CaptureGate::start_capture`] 在**没有同意记录**时**硬失败**。
//!
//! ## 它与大脑那一侧的关系（**单一写入方**）
//!
//! **大脑（encephalon）持有同意落账**（`consent_record`、会议会话、纪要）；
//! 桌面端**只持有一份副本**，用来闸住本地采集器
//! ⇒ ⇒ 同意由大脑落账、由大脑告诉桌面端 ⇒ ⇒ 桌面端**不**自己造同意。

use thiserror::Error;

/// 两种模式 —— **都持续采集**；差别只在「是否允许作答」。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MeetingMode {
    /// 会议记录：录系统声音 ＋ 出纪要，**全程不出声**。
    Record,
    /// 参与会议：持续录 ＋ 被问到时作答并 TTS 说给会议听。
    Participate,
}

/// 用户的同意决定。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ConsentDecision {
    /// 同意「会议记录」。
    Record,
    /// 同意「参与会议」。
    Participate,
    /// 拒绝／超时／关窗 ⇒ ⇒ **本场不再问**，**绝不采集**。
    Decline,
}

impl ConsentDecision {
    /// 这个决定对应哪个模式（`Decline` ⇒ ⇒ 没有模式）。
    pub fn mode(self) -> Option<MeetingMode> {
        match self {
            ConsentDecision::Record => Some(MeetingMode::Record),
            ConsentDecision::Participate => Some(MeetingMode::Participate),
            ConsentDecision::Decline => None,
        }
    }
}

/// 同意记录 —— **大脑那边落账的那一份的副本**。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ConsentRecord {
    /// 被同意的那一场会。
    pub meeting_key: String,
    /// 决定。
    pub decision: ConsentDecision,
    /// 决定时刻（毫秒）。
    pub decided_at_ms: u64,
    /// 同意走的通道（`小窗`／`托盘手动`／…）—— 可审计。
    pub channel: String,
}

/// 采集闸的错误族 —— **失败要说得出为什么**。
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum GateError {
    /// 没有同意记录 ⇒ ⇒ 采集器**不可**被唤醒。
    #[error("no consent record: capture may not be started without explicit consent")]
    NoConsent,
    /// 用户**拒绝**了 ⇒ ⇒ 不许录。
    #[error("user declined this meeting: capture is forbidden")]
    Declined,
    /// 同意的是**别的**那一场会 ⇒ ⇒ 不许拿它开这一场。
    #[error("consent belongs to meeting {expected}, not {got}")]
    MeetingKeyMismatch { expected: String, got: String },
    /// 请求的模式与同意的模式**不一致** ⇒ ⇒ 不许「同意记录、实际参与」。
    #[error("consent grants mode {agreed:?}, but {requested:?} was requested")]
    ModeMismatch {
        agreed: MeetingMode,
        requested: MeetingMode,
    },
    /// 已经在录了。
    #[error("a capture session is already running")]
    AlreadyRunning,
    /// 没有在录。
    #[error("no capture session is running")]
    NotRunning,
}

/// 正在跑的一次采集。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RunningCapture {
    /// 大脑给的会话 id。
    pub session_id: String,
    /// 属于哪一场会。
    pub meeting_key: String,
    /// 模式。
    pub mode: MeetingMode,
    /// 开始时刻（毫秒）。
    pub started_at_ms: u64,
}

/// 采集同意闸 —— 桌面端**唯一**能开录的地方。
#[derive(Debug, Default)]
pub struct CaptureGate {
    consent: Option<ConsentRecord>,
    running: Option<RunningCapture>,
}

impl CaptureGate {
    /// 空闸（**没有同意 ⇒ ⇒ 开不了录**）。
    pub fn new() -> Self {
        Self::default()
    }

    /// 收下大脑告诉桌面端的同意记录。
    pub fn grant(&mut self, record: ConsentRecord) {
        self.consent = Some(record);
    }

    /// 撤回同意（用户关窗／撤回授权）⇒ ⇒ 立刻停录并作废。
    pub fn revoke(&mut self) {
        self.consent = None;
        self.running = None;
    }

    /// 现在在录吗。
    pub fn is_running(&self) -> bool {
        self.running.is_some()
    }

    /// 当前那次采集。
    pub fn running(&self) -> Option<&RunningCapture> {
        self.running.as_ref()
    }

    /// 当前持有的同意记录。
    pub fn consent(&self) -> Option<&ConsentRecord> {
        self.consent.as_ref()
    }

    /// 开录 —— **唯一**的唤醒路径。
    ///
    /// ⚠️ 顺序**故意**这样：先看「有没有同意」，再看别的
    /// ⇒ ⇒ 没有任何同意记录时**不可能**走到模式比对那几支。
    pub fn start_capture(
        &mut self,
        meeting_key: &str,
        session_id: &str,
        mode: MeetingMode,
        now_ms: u64,
    ) -> Result<(), GateError> {
        if self.running.is_some() {
            return Err(GateError::AlreadyRunning);
        }
        let Some(consent) = self.consent.as_ref() else {
            return Err(GateError::NoConsent);
        };
        if consent.decision == ConsentDecision::Decline {
            return Err(GateError::Declined);
        }
        if consent.meeting_key != meeting_key {
            return Err(GateError::MeetingKeyMismatch {
                expected: consent.meeting_key.clone(),
                got: meeting_key.to_string(),
            });
        }
        let agreed = consent.decision.mode().unwrap_or(MeetingMode::Record);
        if agreed != mode {
            return Err(GateError::ModeMismatch {
                agreed,
                requested: mode,
            });
        }
        self.running = Some(RunningCapture {
            session_id: session_id.to_string(),
            meeting_key: meeting_key.to_string(),
            mode,
            started_at_ms: now_ms,
        });
        Ok(())
    }

    /// 停录 —— 返回被停掉的那一次。
    pub fn stop_capture(&mut self) -> Result<RunningCapture, GateError> {
        self.running.take().ok_or(GateError::NotRunning)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn consent(key: &str, decision: ConsentDecision) -> ConsentRecord {
        ConsentRecord {
            meeting_key: key.to_string(),
            decision,
            decided_at_ms: 1_000,
            channel: "小窗".to_string(),
        }
    }

    #[test]
    fn 闸_没有同意_开不了录() {
        let mut g = CaptureGate::new();
        assert_eq!(
            g.start_capture("m1", "s1", MeetingMode::Record, 2_000),
            Err(GateError::NoConsent)
        );
        assert!(!g.is_running(), "没有同意就绝不能有采集在跑");
    }

    #[test]
    fn 闸_用户拒绝_开不了录() {
        let mut g = CaptureGate::new();
        g.grant(consent("m1", ConsentDecision::Decline));
        assert_eq!(
            g.start_capture("m1", "s1", MeetingMode::Record, 2_000),
            Err(GateError::Declined)
        );
        assert!(!g.is_running());
    }

    #[test]
    fn 闸_不许拿别的会的同意开录() {
        let mut g = CaptureGate::new();
        g.grant(consent("m1", ConsentDecision::Record));
        assert_eq!(
            g.start_capture("m2", "s2", MeetingMode::Record, 2_000),
            Err(GateError::MeetingKeyMismatch {
                expected: "m1".to_string(),
                got: "m2".to_string()
            })
        );
        assert!(!g.is_running());
    }

    #[test]
    fn 闸_模式必须与同意一致() {
        let mut g = CaptureGate::new();
        g.grant(consent("m1", ConsentDecision::Record));
        assert_eq!(
            g.start_capture("m1", "s1", MeetingMode::Participate, 2_000),
            Err(GateError::ModeMismatch {
                agreed: MeetingMode::Record,
                requested: MeetingMode::Participate
            })
        );
        assert!(!g.is_running());
    }

    #[test]
    fn 闸_同意后可以开录_两种模式各自成立() {
        let mut g = CaptureGate::new();
        g.grant(consent("m1", ConsentDecision::Record));
        assert_eq!(
            g.start_capture("m1", "s1", MeetingMode::Record, 2_000),
            Ok(())
        );
        assert!(g.is_running());
        assert_eq!(g.running().map(|r| r.mode), Some(MeetingMode::Record));
        // 已在录 ⇒ ⇒ 不许再开。
        assert_eq!(
            g.start_capture("m1", "s2", MeetingMode::Record, 3_000),
            Err(GateError::AlreadyRunning)
        );
        // 停录 ⇒ ⇒ 交回那一次。
        let stopped = g.stop_capture().expect("应当停得下来");
        assert_eq!(stopped.session_id, "s1");
        assert!(!g.is_running());
        assert_eq!(g.stop_capture(), Err(GateError::NotRunning));

        let mut g2 = CaptureGate::new();
        g2.grant(consent("m2", ConsentDecision::Participate));
        assert_eq!(
            g2.start_capture("m2", "s9", MeetingMode::Participate, 2_000),
            Ok(())
        );
        assert_eq!(g2.running().map(|r| r.mode), Some(MeetingMode::Participate));
    }

    #[test]
    fn 闸_撤回同意_立刻作废() {
        let mut g = CaptureGate::new();
        g.grant(consent("m1", ConsentDecision::Record));
        g.start_capture("m1", "s1", MeetingMode::Record, 2_000)
            .unwrap();
        g.revoke();
        assert!(!g.is_running());
        assert_eq!(
            g.start_capture("m1", "s2", MeetingMode::Record, 3_000),
            Err(GateError::NoConsent)
        );
    }
}
