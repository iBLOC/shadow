//! **关键词唤醒的纯逻辑** —— 零依赖（只用 `std`）。
//!
//! ## 为什么单独一个文件、为什么只用 std
//!
//! ⚠️ 这一份是**判定口径的唯一出处**：唤醒名怎么归一、候选词怎么组织、
//! 一轮监听结束算「命中／未命中／超时」哪一格 —— 全在这里。
//! ⇒ ⇒ 于是它**必须**能被**单独编译、单独跑测试**：
//! · 在仓里它是 `src-tauri/src/wake/core.rs`（模块 `wake::core`）；
//! · 在机器上它可以 `rustc --test` 直接编出测试二进制
//!   （**不牵动 tauri／bevy／wasmtime 那棵大树**）⇒ ⇒ 机器内存紧的时候
//!   也能拿到**真读数**，而不是「编不动所以没读数」。
//!
//! ⚠️ **不许在这里引 serde／tauri／sherpa** —— 一引就编不动了
//! ⇒ ⇒ serde 那一层在 `wake/mod.rs`，采集在 `wake/capture.rs`，
//! 离线识别在 `wake/asr.rs`。
//!
//! ## 这一份钉住的口径
//!
//! ❶ **名字归一**（`normalize_name`）—— 去空白、去标点、小写；
//!    中日韩字保留（`char::is_alphanumeric` 对汉字为真）。
//! ❷ **候选词组织**（`WakeConfig::candidates`）—— 一个主名 ＋ 若干别名，
//!    归一后去重；**主名恒排第一**。
//! ❸ **三态判定**（`WakeOutcome`）—— 命中／未命中／超时，
//!    **互斥且穷尽**（一轮监听恰好落一格）。
//! ❹ **始终开启**（`EngineAction`）—— **数字形象存在**是唯一开关，
//!    没有第二个「要不要开唤醒」的旋钮。

/// **默认唤醒名** —— 与会议接入规格里的默认称呼**同一个字**（「小夏」）。
///
/// ⚠️ 为什么是同一个：会议那条线的口径是「名字由用户给，≤ 8 字，
/// 只作理解层的语义线索」；本刀的口径是「同一个名字作关键词」。
/// ⇒ ⇒ **一个名字设置、两条线共用** ⇒ ⇒ 不许桌面端出现第二个「名字」。
pub const DEFAULT_WAKE_NAME: &str = "小夏";

/// **持久化键** —— 前端 zustand persist 面（`shadow.wake.v1`）。
///
/// ⚠️ Rust 侧**不落盘**这份配置（配置归前端那一面，与
/// `shadow.devices.v1` 同一套分工）⇒ ⇒ 这一行只是**契约锚点**：
/// 闸（`scripts/check-desktop-keyword-wake.mjs`）会钉它两端逐字相同。
pub const PERSIST_KEY: &str = "shadow.wake.v1";

/// **候选词上限** —— 名字多了会拖慢匹配，也拖慢界面。
pub const MAX_CANDIDATES: usize = 8;

/// **名字长度的上限** —— 与会议接入规格同一条（≤ 8 字）。
pub const MAX_NAME_LEN: usize = 8;

/// ── 名字归一 ────────────────────────────────────────────────────────────

/// **把一个名字／一句话归一成「可比的样子」**。
///
/// ⚠️ **规则只有这一份** —— 唤醒匹配用它、会议那条线生成变体也用它
/// ⇒ ⇒ 两处不许各写一份（两处各写一份 ⇒ 迟早漂 ⇒ 漂了就是
/// 「会议里认得、唤醒里不认」这种失败长得像成功）。
///
/// 规则：
/// · 去掉**所有**空白（中文里「你 好」与「你好」是同一个名字）；
/// · 去掉标点（逗号、句号、引号、连字符…）；
/// · 拉丁字母转小写（`Hey Shadow` ≡ `hey shadow`）；
/// · 中日韩字**保留**。
pub fn normalize_name(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    for ch in raw.chars() {
        if ch.is_whitespace() {
            continue;
        }
        if ch.is_alphanumeric() {
            out.extend(ch.to_lowercase());
            continue;
        }
        // 其余（标点／符号／控制字符）一律丢掉。
    }
    out
}

/// ── 设备 id（与设备契约那一格同一把尺）────────────────────────────────

/// **FNV-1a 64** —— 稳定短 id 的派生器。
///
/// ⚠️ **与设备契约那一格（`devices::fnv1a64`）是同一把尺** ——
/// 麦克风的 `wasapi_in_*` id 必须由**同一个**派生器算出来
/// ⇒ ⇒ 否则"用户选的那台"在设备页与唤醒页会对不上
/// ⇒ ⇒ 那是「选了没用」。
/// ⚠️ 设备那一格合进来之后，**这两处应收成一处**（同一份实现）。
pub fn fnv1a64(s: &str) -> u64 {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for b in s.as_bytes() {
        h ^= u64::from(*b);
        h = h.wrapping_mul(0x0000_0100_0000_01b3);
    }
    h
}

/// **麦克风的设备 id** —— `wasapi_in_<16hex>`（与设备契约同形）。
pub fn microphone_device_id(platform_path: &str) -> String {
    format!("wasapi_in_{:016x}", fnv1a64(platform_path))
}

/// ── 配置 ────────────────────────────────────────────────────────────────

/// **唤醒配置** —— 一个主名 ＋ 若干别名。
///
/// ⚠️ **没有「开／关」字段** —— 唤醒是「数字形象存在就开着」的
/// ⇒ ⇒ 用户在这一层**开不了也关不了**（要停就关形象，不是关唤醒）。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WakeConfig {
    /// **主名**（用户给的那个名字）。
    pub name: String,
    /// **别名**（额外候选词；空串／重复的会被剔掉）。
    pub aliases: Vec<String>,
}

impl Default for WakeConfig {
    fn default() -> Self {
        Self {
            name: DEFAULT_WAKE_NAME.to_string(),
            aliases: Vec::new(),
        }
    }
}

impl WakeConfig {
    /// **从原始输入造一份干净的配置**（去空白／去重／截断）。
    ///
    /// ⚠️ **主名留空 ⇒ 落回默认名** —— 不是一个「空名字」状态
    /// ⇒ ⇒ 空名字会让匹配器什么都不匹配 ⇒ ⇒ 那就是「配了不生效」。
    pub fn new(raw_name: &str, raw_aliases: &[String]) -> Self {
        let name = sanitize(&raw_name, MAX_NAME_LEN)
            .unwrap_or_else(|| DEFAULT_WAKE_NAME.to_string());
        let mut aliases: Vec<String> = Vec::new();
        for alias in raw_aliases {
            let Some(clean) = sanitize(alias, MAX_NAME_LEN) else {
                continue;
            };
            if clean == name || aliases.iter().any(|a| a == &clean) {
                continue;
            }
            aliases.push(clean);
        }
        Self { name, aliases }
    }

    /// **候选词**（原始写法）—— 主名恒第一。
    pub fn candidates(&self) -> Vec<String> {
        let mut out = vec![self.name.clone()];
        out.extend(self.aliases.iter().cloned());
        out
    }

    /// **候选词（归一后）** —— 匹配用这一份。
    pub fn normalized_candidates(&self) -> Vec<String> {
        let mut out: Vec<String> = Vec::new();
        for c in self.candidates() {
            let n = normalize_name(&c);
            if n.is_empty() || out.contains(&n) {
                continue;
            }
            out.push(n);
        }
        out
    }
}

/// **清洗一个词** —— 空 ⇒ `None`；超长 ⇒ 截断。
fn sanitize(raw: &str, max_len: usize) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    let mut out = String::new();
    for ch in trimmed.chars() {
        if out.chars().count() >= max_len {
            break;
        }
        out.push(ch);
    }
    Some(out)
}

/// ── 判定 ────────────────────────────────────────────────────────────────

/// **一轮监听的结局 —— 三态，互斥且穷尽**。
///
/// ⚠️ **三态不许塌成布尔**：「没匹配上」与「压根没听到声音」
/// 是**两件事** —— 前者说明名字不对／没说，后者说明麦克风或环境不对
/// ⇒ ⇒ 塌成布尔 ⇒ 界面只能显示「没唤醒」，而真因（麦克风坏了／
/// 名字写错了）被吞掉 ⇒ ⇒ 那是「失败长得像成功」。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum WakeOutcome {
    /// **命中** —— 这句话里出现了唤醒名。
    Hit {
        /// 命中的那个候选词（原始写法）。
        matched: String,
        /// 这一轮听到的原话。
        transcript: String,
    },
    /// **未命中** —— 听到了话，但没有唤醒名。
    Miss {
        /// 这一轮听到的原话。
        transcript: String,
    },
    /// **超时** —— 这一轮窗口内**始终没有声音**。
    Timeout,
}

impl WakeOutcome {
    /// **这一格叫什么**（机器可判的那一列）。
    pub fn kind(&self) -> &'static str {
        match self {
            Self::Hit { .. } => "hit",
            Self::Miss { .. } => "miss",
            Self::Timeout => "timeout",
        }
    }

    /// **命中了吗**（只给「要不要进对话」用；三态本身不许塌成它）。
    pub fn is_hit(&self) -> bool {
        matches!(self, Self::Hit { .. })
    }
}

/// **这一句话里有没有唤醒名**。
pub fn match_transcript(transcript: &str, config: &WakeConfig) -> Option<String> {
    let haystack = normalize_name(transcript);
    if haystack.is_empty() {
        return None;
    }
    for (raw, norm) in config.candidates().iter().zip(config.normalized_candidates()) {
        if !norm.is_empty() && haystack.contains(&norm) {
            return Some(raw.clone());
        }
    }
    None
}

/// ── 引擎状态 ────────────────────────────────────────────────────────────

/// **引擎状态**（界面照它说；不许自己编）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WakeState {
    /// **没跑**（形象不在，或被显式停掉）。
    Idle,
    /// **在听**。
    Listening,
    /// **出错了**（错误码另有一列，不许把错写成「空闲」）。
    Error,
}

impl WakeState {
    /// **状态名**（机器可判）。
    pub fn name(&self) -> &'static str {
        match self {
            Self::Idle => "idle",
            Self::Listening => "listening",
            Self::Error => "error",
        }
    }
}

/// **引擎该做什么** —— 「始终开启」这条语义的**纯函数**。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EngineAction {
    /// **起来**。
    Start,
    /// **停下**。
    Stop,
    /// **别动**（已经是该有的样子）。
    Keep,
}

/// **「形象存在 ⇒ 唤醒开着」这条规则**（纯函数 ⇒ 可测）。
///
/// ⚠️ **没有第二个开关** —— 用户不许另外开一个「关键词唤醒」开关
/// ⇒ ⇒ 这里只有两个输入：形象在不在、引擎在不在。
pub fn engine_action(avatar_present: bool, engine_running: bool) -> EngineAction {
    match (avatar_present, engine_running) {
        (true, false) => EngineAction::Start,
        (false, true) => EngineAction::Stop,
        _ => EngineAction::Keep,
    }
}

/// ── 错误 ────────────────────────────────────────────────────────────────

/// **唤醒侧的错误族** —— 每族一个**稳定错误码**（界面按码说真话）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WakeErrorKind {
    /// **这台机器没有麦克风**（枚举不到输入设备）。
    MicUnavailable,
    /// **麦克风权限没给**（原生侧拿不到采集句柄）。
    MicPermissionDenied,
    /// **本地识别模型没装**（权重不在 ⇒ 本地判定跑不了）。
    ModelMissing,
    /// **本地识别失败**（引擎在，但这一轮读不出来）。
    AsrFailed,
    /// **这一平台还没做**（非 Windows）。
    UnsupportedPlatform,
    /// **采集失败**（设备被拔／句柄失效）。
    CaptureFailed,
    /// **没配名字**（连默认名都没有 —— 理论到不了，但不许糊过去）。
    NotConfigured,
}

impl WakeErrorKind {
    /// **稳定错误码**（前端按它选话术，不靠文案猜）。
    pub fn code(&self) -> &'static str {
        match self {
            Self::MicUnavailable => "WAKE_MIC_UNAVAILABLE",
            Self::MicPermissionDenied => "WAKE_MIC_PERMISSION_DENIED",
            Self::ModelMissing => "WAKE_MODEL_MISSING",
            Self::AsrFailed => "WAKE_ASR_FAILED",
            Self::UnsupportedPlatform => "WAKE_UNSUPPORTED_PLATFORM",
            Self::CaptureFailed => "WAKE_CAPTURE_FAILED",
            Self::NotConfigured => "WAKE_NOT_CONFIGURED",
        }
    }

    /// **这一族是不是「麦克风这一侧的问题」**（界面据此给「去授权」的出口）。
    pub fn is_mic_side(&self) -> bool {
        matches!(self, Self::MicUnavailable | Self::MicPermissionDenied | Self::CaptureFailed)
    }
}

/// ── 引擎 ────────────────────────────────────────────────────────────────

/// **唤醒引擎**（纯逻辑那一层；采集与识别在别的文件里）。
#[derive(Debug, Clone)]
pub struct WakeEngine {
    config: WakeConfig,
    state: WakeState,
    last_outcome: Option<WakeOutcome>,
    last_error: Option<WakeErrorKind>,
}

impl WakeEngine {
    /// **造一个引擎**。
    pub fn new(config: WakeConfig) -> Self {
        Self {
            config,
            state: WakeState::Idle,
            last_outcome: None,
            last_error: None,
        }
    }

    /// **当前配置**。
    pub fn config(&self) -> &WakeConfig {
        &self.config
    }

    /// **换配置**（用户改了名字 ⇒ 立刻换；不许等重启）。
    pub fn set_config(&mut self, config: WakeConfig) {
        self.config = config;
    }

    /// **当前状态**。
    pub fn state(&self) -> WakeState {
        self.state
    }

    /// **上一轮结局**。
    pub fn last_outcome(&self) -> Option<&WakeOutcome> {
        self.last_outcome.as_ref()
    }

    /// **上一次错**（`None` ＝ 没有错；**不是**「成功」）。
    pub fn last_error(&self) -> Option<WakeErrorKind> {
        self.last_error
    }

    /// **开始听**。
    pub fn start(&mut self) {
        self.state = WakeState::Listening;
        self.last_error = None;
    }

    /// **停下**。
    pub fn stop(&mut self) {
        self.state = WakeState::Idle;
    }

    /// **记一次错**（状态进 `Error`；错误码留着，不许被下一次成功冲掉）。
    pub fn fail(&mut self, kind: WakeErrorKind) {
        self.state = WakeState::Error;
        self.last_error = Some(kind);
    }

    /// **一句话进来了** —— 落三态之一。
    pub fn on_utterance(&mut self, transcript: &str) -> WakeOutcome {
        let outcome = match match_transcript(transcript, &self.config) {
            Some(matched) => WakeOutcome::Hit {
                matched,
                transcript: transcript.to_string(),
            },
            None => WakeOutcome::Miss {
                transcript: transcript.to_string(),
            },
        };
        self.last_outcome = Some(outcome.clone());
        outcome
    }

    /// **这一轮窗口到点了，一个字都没听到** —— 落「超时」。
    pub fn on_timeout(&mut self) -> WakeOutcome {
        let outcome = WakeOutcome::Timeout;
        self.last_outcome = Some(outcome.clone());
        outcome
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn aliases(items: &[&str]) -> Vec<String> {
        items.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn normalize_strips_space_punctuation_and_case() {
        assert_eq!(normalize_name("Hey Shadow"), "heyshadow");
        assert_eq!(normalize_name("小 夏"), "小夏");
        assert_eq!(normalize_name("小夏！"), "小夏");
        assert_eq!(normalize_name("  你-好  "), "你好");
        assert_eq!(normalize_name(""), "");
    }

    #[test]
    fn config_keeps_main_name_first_and_drops_junk() {
        let cfg = WakeConfig::new("小夏", &aliases(&["", "小夏", " 小夏 ", "小夏同学"]));
        assert_eq!(cfg.name, "小夏");
        assert_eq!(cfg.candidates(), vec!["小夏", "小夏同学"]);
        // 归一后仍然两枚（主名 与 别名 不同）。
        assert_eq!(cfg.normalized_candidates(), vec!["小夏", "小夏同学"]);
    }

    #[test]
    fn empty_name_falls_back_to_default() {
        let cfg = WakeConfig::new("   ", &[]);
        assert_eq!(cfg.name, DEFAULT_WAKE_NAME);
        assert!(!cfg.candidates().is_empty());
    }

    #[test]
    fn three_outcomes_are_mutually_exclusive_and_exhaustive() {
        let mut engine = WakeEngine::new(WakeConfig::new("小夏", &[]));
        // ❶ 命中
        let hit = engine.on_utterance("小夏，今天天气怎么样");
        assert_eq!(hit.kind(), "hit");
        assert!(hit.is_hit());
        // ❷ 未命中
        let miss = engine.on_utterance("今天天气怎么样");
        assert_eq!(miss.kind(), "miss");
        assert!(!miss.is_hit());
        // ❸ 超时
        let timeout = engine.on_timeout();
        assert_eq!(timeout.kind(), "timeout");
        assert!(!timeout.is_hit());
        // 三态互斥：三者的 kind 两两不同。
        assert_ne!(hit.kind(), miss.kind());
        assert_ne!(hit.kind(), timeout.kind());
        assert_ne!(miss.kind(), timeout.kind());
        // ⚠️ **机器可读的读数** —— 闸（scripts/check-desktop-keyword-wake.mjs）
        //    跑这条测试时**按这一行**读三态 ⇒ ⇒ 「命中／未命中／超时」
        //    三格各有一次**真跑**的读数，不靠源码推断。
        println!(
            "WAKE_TRISTATE hit={} miss={} timeout={}",
            hit.kind(),
            miss.kind(),
            timeout.kind()
        );
    }

    #[test]
    fn hit_reports_which_candidate_matched() {
        let mut engine = WakeEngine::new(WakeConfig::new("小夏", &aliases(&["影"])));
        match engine.on_utterance("喂，影在吗") {
            WakeOutcome::Hit { matched, .. } => assert_eq!(matched, "影"),
            other => panic!("expected hit, got {other:?}"),
        }
    }

    #[test]
    fn name_inside_a_longer_sentence_still_hits() {
        let mut engine = WakeEngine::new(WakeConfig::new("小夏", &[]));
        assert!(engine.on_utterance("小夏同学在吗").is_hit());
        // 归一后仍能命中（空格/标点不算分界）。
        assert!(engine.on_utterance("小 夏！").is_hit());
    }

    #[test]
    fn avatar_presence_is_the_only_switch() {
        // 形象在、引擎没跑 ⇒ 起来。
        assert_eq!(engine_action(true, false), EngineAction::Start);
        // 形象不在、引擎在跑 ⇒ 停下。
        assert_eq!(engine_action(false, true), EngineAction::Stop);
        // 其余 ⇒ 别动。
        assert_eq!(engine_action(true, true), EngineAction::Keep);
        assert_eq!(engine_action(false, false), EngineAction::Keep);
    }

    #[test]
    fn error_codes_are_stable_and_mic_side_is_explicit() {
        assert_eq!(WakeErrorKind::MicUnavailable.code(), "WAKE_MIC_UNAVAILABLE");
        assert_eq!(WakeErrorKind::MicPermissionDenied.code(), "WAKE_MIC_PERMISSION_DENIED");
        assert_eq!(WakeErrorKind::ModelMissing.code(), "WAKE_MODEL_MISSING");
        assert_eq!(WakeErrorKind::AsrFailed.code(), "WAKE_ASR_FAILED");
        assert_eq!(WakeErrorKind::UnsupportedPlatform.code(), "WAKE_UNSUPPORTED_PLATFORM");
        assert_eq!(WakeErrorKind::CaptureFailed.code(), "WAKE_CAPTURE_FAILED");
        assert_eq!(WakeErrorKind::NotConfigured.code(), "WAKE_NOT_CONFIGURED");
        // 「麦克风这一侧的问题」与「模型/平台的问题」分开。
        assert!(WakeErrorKind::MicUnavailable.is_mic_side());
        assert!(WakeErrorKind::MicPermissionDenied.is_mic_side());
        assert!(!WakeErrorKind::ModelMissing.is_mic_side());
        assert!(!WakeErrorKind::UnsupportedPlatform.is_mic_side());
    }

    #[test]
    fn error_is_kept_until_explicitly_cleared() {
        let mut engine = WakeEngine::new(WakeConfig::default());
        engine.fail(WakeErrorKind::ModelMissing);
        assert_eq!(engine.state(), WakeState::Error);
        assert_eq!(engine.last_error(), Some(WakeErrorKind::ModelMissing));
        // 一次成功**不许**把错冲掉（那会让界面显示「正常」而其实没在听）。
        let _ = engine.on_utterance("小夏");
        assert_eq!(engine.last_error(), Some(WakeErrorKind::ModelMissing));
        // 重新开始听 ⇒ 错清掉。
        engine.start();
        assert_eq!(engine.last_error(), None);
        assert_eq!(engine.state(), WakeState::Listening);
    }

    #[test]
    fn persist_key_and_default_name_are_anchors() {
        assert_eq!(PERSIST_KEY, "shadow.wake.v1");
        assert_eq!(DEFAULT_WAKE_NAME, "小夏");
    }
}
