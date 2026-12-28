//! 模式二的**自吞防线** —— 代理自己的 TTS 不能被自己的听写吞进去。
//!
//! ## 三层做法（缺一不可）
//!
//! ① **门控**：TTS 播放窗内对 ASR 输入 mute（**主力防线**）—— 本模块。
//! ② **自指剔除**：即便门控漏掉，按时间对齐把与 `tts_spans` 重叠的转写片段标成「自声」
//!    ⇒ ⇒ **不进**判断层的输入集合 —— 本模块提供 `is_self_voice`。
//! ③ **不混流**：绝不把「抓下来的系统声音」混进送给会议的那一路 —— 接线纪律（路由层）。
//!
//! ## 为什么这一格在桌面端
//!
//! 「什么时候在播 TTS」是**桌面端自己的事实**（是它按的播放）⇒ ⇒ 由它记录、由它判
//! ⇒ ⇒ 不用跨进程猜时间 ⇒ ⇒ 也就不会「两个进程对不上时钟」。

/// 门控余量（毫秒）—— 回声有尾巴 ⇒ ⇒ 播放窗前后各留一点再 mute。
pub const MUTE_MARGIN_MS: u64 = 120;

/// 一次 TTS 播放的窗口 —— **半开区间** `[start_ms, end_ms)`。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TtsSpan {
    /// 起（毫秒）。
    pub start_ms: u64,
    /// 止（毫秒，不含）。
    pub end_ms: u64,
    /// 播到哪个设备（虚拟线缆／默认输出）—— 可审计。
    pub device: String,
}

/// TTS 播放窗台账 —— 记录「什么时候我们自己出了声」。
#[derive(Debug, Default)]
pub struct TtsSpanLog {
    spans: Vec<TtsSpan>,
}

impl TtsSpanLog {
    /// 空台账。
    pub fn new() -> Self {
        Self::default()
    }

    /// 记一次播放。**空窗**（`end <= start`）不记 —— 那不是一次播放。
    pub fn record(&mut self, start_ms: u64, end_ms: u64, device: impl Into<String>) {
        if end_ms <= start_ms {
            return;
        }
        self.spans.push(TtsSpan {
            start_ms,
            end_ms,
            device: device.into(),
        });
    }

    /// 全部播放窗。
    pub fn spans(&self) -> &[TtsSpan] {
        &self.spans
    }

    /// **门控**（主力防线）：这一段要不要对 ASR 输入 mute。
    ///
    /// ⚠️ 比 `is_self_voice` **多一圈余量**（[`MUTE_MARGIN_MS`]）
    /// ⇒ ⇒ 回声尾巴也被挡住。
    pub fn should_mute(&self, start_ms: u64, end_ms: u64) -> bool {
        self.overlaps(
            start_ms.saturating_sub(MUTE_MARGIN_MS),
            end_ms.saturating_add(MUTE_MARGIN_MS),
        )
    }

    /// **自指剔除**：这一段是不是代理自己说的（严格按播放窗判定）。
    pub fn is_self_voice(&self, start_ms: u64, end_ms: u64) -> bool {
        self.overlaps(start_ms, end_ms)
    }

    /// 裁掉早于 `before_ms` 的窗 —— 长会的台账会无限长 ⇒ ⇒ 定期裁。
    pub fn prune_before(&mut self, before_ms: u64) {
        self.spans.retain(|s| s.end_ms > before_ms);
    }

    fn overlaps(&self, start_ms: u64, end_ms: u64) -> bool {
        self.spans
            .iter()
            .any(|s| s.start_ms < end_ms && start_ms < s.end_ms)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn 空台账_不mute() {
        let log = TtsSpanLog::new();
        assert!(!log.should_mute(0, 1_000));
        assert!(!log.is_self_voice(0, 1_000));
    }

    #[test]
    fn 播放窗内_是自声且要mute() {
        let mut log = TtsSpanLog::new();
        log.record(1_000, 2_000, "CABLE Output");
        assert!(log.is_self_voice(1_000, 2_000));
        assert!(log.should_mute(1_000, 2_000));
        // 窗外的两段 ⇒ ⇒ 不是自声。
        assert!(!log.is_self_voice(3_000, 4_000));
        assert!(!log.is_self_voice(0, 500));
    }

    #[test]
    fn 半开区间_边界相接不算自声() {
        let mut log = TtsSpanLog::new();
        log.record(1_000, 2_000, "CABLE Output");
        // 紧接在窗后开始 ⇒ ⇒ 不算自声（严格半开区间）。
        assert!(!log.is_self_voice(2_000, 3_000));
        // 但门控有余量 ⇒ ⇒ 紧邻仍会被 mute（回声尾巴）。
        assert!(log.should_mute(2_000, 3_000));
    }

    #[test]
    fn 空窗不记() {
        let mut log = TtsSpanLog::new();
        log.record(2_000, 2_000, "x");
        assert!(log.spans().is_empty());
    }

    #[test]
    fn 裁剪_只留最近的窗() {
        let mut log = TtsSpanLog::new();
        log.record(1_000, 2_000, "a");
        log.record(10_000, 11_000, "b");
        log.prune_before(5_000);
        assert_eq!(log.spans().len(), 1);
        assert_eq!(log.spans()[0].device, "b");
    }
}
