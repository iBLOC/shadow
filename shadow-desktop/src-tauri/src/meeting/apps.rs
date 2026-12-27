//! 会议软件**识别表** —— 数据驱动；进程名是**硬锚点**。
//!
//! ## 为什么进程名**单独不够**（这条决定整体设计）
//!
//! 飞书会议是**主进程内的 web 内容**，不是独立进程
//! （`%LOCALAPPDATA%\Feishu\app\webcontent\messenger-vc\` ＋ `RTCSDK_RES\`）
//! ⇒ ⇒ 「Feishu.exe 在跑」**不能**区分「在开会」与「在发消息」
//! ⇒ ⇒ 必须叠音频会话与窗口信号（见 [`super::observe`]）。
//!
//! ## 为什么标题／类名留空
//!
//! 真机取证（`EnumWindows` 的真实标题与类名）**今天没有读数**
//! ⇒ ⇒ 它们是**可空加强项**、**不是判定条件**
//! ⇒ ⇒ 留空就是留空，**不编** —— 编一个标题当条件 ⇒ ⇒ 误判／漏判都无从查起。
//!
//! ## 首批范围（用户 2026-12-28 定）
//!
//! **首批 ＝ 飞书**（含海外版 Lark —— 同族、同一套锚点）。
//! 腾讯会议／Zoom／Teams **识别表已列**（进程名逐条核实过），
//! 但**不在首批** ⇒ ⇒ 它们的窗口标题／类名**待真机取证**。

/// 锚点的取证状态 —— **不许把「公开资料」写成「已验证」**。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AnchorEvidence {
    /// 本机磁盘取证确认过这个可执行文件存在。
    ///
    /// ⚠️ 它只证明「**这个文件在本机**」，**不**证明「窗口标题已取到」。
    OnDiskConfirmed,
    /// 公开资料；**本机未安装／未验证**。
    UnverifiedLocally,
}

/// 批次 —— 首批与后续。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LaunchBatch {
    /// 首批（用户 2026-12-28 定：**飞书**）。
    FirstBatch,
    /// 后续批次（识别表已列，**首批不做**）。
    LaterBatch,
}

/// 一款会议软件的识别锚点。
#[derive(Debug, Clone, Copy)]
pub struct MeetingAppAnchor {
    /// 稳定 id（进事件流、进纪要；**不改**）。
    pub app_id: &'static str,
    /// 界面显示名。
    pub display_name: &'static str,
    /// 主进程可执行文件名（**硬锚点**；不含路径；大小写不敏感）。
    pub exe_names: &'static [&'static str],
    /// 窗口标题关键词（**可空加强项**，真机取证后补；**不作判定条件**）。
    pub title_keywords: &'static [&'static str],
    /// 窗口类名关键词（同上）。
    pub class_names: &'static [&'static str],
    /// 取证状态。
    pub evidence: AnchorEvidence,
    /// 批次。
    pub batch: LaunchBatch,
}

/// 识别表 —— **数据驱动**；加一款会议软件 ＝ 加一行，**不改判据**。
///
/// ⚠️ **辅助进程不在表里**（飞书的 `ttdaemon.exe`／`video_conference_sdk.exe`／
/// 腾讯会议的 `WMExternal.exe` 等）⇒ ⇒ 它们**天然不会命中**
/// ⇒ ⇒ 不需要另写一份「排除名单」⇒ ⇒ **少一份双份真相源**。
pub const MEETING_APPS: &[MeetingAppAnchor] = &[
    MeetingAppAnchor {
        app_id: "feishu",
        display_name: "飞书会议",
        exe_names: &["Feishu.exe"],
        title_keywords: &[],
        class_names: &[],
        evidence: AnchorEvidence::OnDiskConfirmed,
        batch: LaunchBatch::FirstBatch,
    },
    MeetingAppAnchor {
        app_id: "lark",
        display_name: "Lark 会议",
        exe_names: &["Lark.exe"],
        title_keywords: &[],
        class_names: &[],
        evidence: AnchorEvidence::UnverifiedLocally,
        batch: LaunchBatch::FirstBatch,
    },
    MeetingAppAnchor {
        app_id: "wemeet",
        display_name: "腾讯会议",
        exe_names: &["WeMeetApp.exe"],
        title_keywords: &[],
        class_names: &[],
        evidence: AnchorEvidence::OnDiskConfirmed,
        batch: LaunchBatch::LaterBatch,
    },
    MeetingAppAnchor {
        app_id: "zoom",
        display_name: "Zoom",
        exe_names: &["Zoom.exe"],
        title_keywords: &[],
        class_names: &[],
        evidence: AnchorEvidence::UnverifiedLocally,
        batch: LaunchBatch::LaterBatch,
    },
    MeetingAppAnchor {
        app_id: "teams",
        display_name: "Microsoft Teams",
        exe_names: &["ms-teams.exe", "Teams.exe"],
        title_keywords: &[],
        class_names: &[],
        evidence: AnchorEvidence::UnverifiedLocally,
        batch: LaunchBatch::LaterBatch,
    },
];

/// 取可执行文件名 —— 去路径（\` 与 `/` 都去），只留最后一段。
pub fn exe_file_name(raw: &str) -> &str {
    raw.rsplit(['\\', '/']).next().unwrap_or(raw)
}

/// 按可执行文件名匹配识别表 —— **大小写不敏感**。
pub fn match_by_exe(raw_exe: &str) -> Option<&'static MeetingAppAnchor> {
    let file = exe_file_name(raw_exe);
    MEETING_APPS
        .iter()
        .find(|a| a.exe_names.iter().any(|n| n.eq_ignore_ascii_case(file)))
}

/// 首批那一族（**首批 ＝ 飞书**）。
pub fn first_batch_apps() -> impl Iterator<Item = &'static MeetingAppAnchor> {
    MEETING_APPS
        .iter()
        .filter(|a| a.batch == LaunchBatch::FirstBatch)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn 取文件名_去路径() {
        assert_eq!(
            exe_file_name(r"C:\Users\x\AppData\Local\Feishu\app\Feishu.exe"),
            "Feishu.exe"
        );
        assert_eq!(
            exe_file_name("C:/Program Files/Feishu/Feishu.exe"),
            "Feishu.exe"
        );
        assert_eq!(exe_file_name("Feishu.exe"), "Feishu.exe");
        assert_eq!(exe_file_name(""), "");
    }

    #[test]
    fn 锚点命中_带路径与不带路径_大小写不敏感() {
        assert_eq!(match_by_exe("Feishu.exe").map(|a| a.app_id), Some("feishu"));
        assert_eq!(
            match_by_exe(r"C:\Users\x\AppData\Local\Feishu\app\Feishu.exe").map(|a| a.app_id),
            Some("feishu")
        );
        assert_eq!(match_by_exe("feishu.EXE").map(|a| a.app_id), Some("feishu"));
    }

    #[test]
    fn 锚点不命中_辅助进程与无关应用() {
        // 飞书／腾讯会议的辅助进程 ⇒ ⇒ 天然不命中（不需要另写排除名单）。
        for exe in [
            "ttdaemon.exe",
            "video_conference_sdk.exe",
            "file_search_host.exe",
            "WMExternal.exe",
            "WeMeetCrashHandler.exe",
            "chrome.exe",
            "explorer.exe",
        ] {
            assert_eq!(match_by_exe(exe).map(|a| a.app_id), None, "{exe} 不该命中");
        }
    }

    #[test]
    fn 腾讯会议与teams_认得但不在首批() {
        assert_eq!(
            match_by_exe("WeMeetApp.exe").map(|a| a.app_id),
            Some("wemeet")
        );
        assert_eq!(
            match_by_exe("ms-teams.exe").map(|a| a.app_id),
            Some("teams")
        );
        assert_eq!(match_by_exe("Teams.exe").map(|a| a.app_id), Some("teams"));
        let first: Vec<&str> = first_batch_apps().map(|a| a.app_id).collect();
        assert_eq!(first, vec!["feishu", "lark"]);
    }

    #[test]
    fn 取证状态不许把公开资料写成已验证() {
        let zoom = MEETING_APPS.iter().find(|a| a.app_id == "zoom").unwrap();
        assert_eq!(zoom.evidence, AnchorEvidence::UnverifiedLocally);
        let feishu = MEETING_APPS.iter().find(|a| a.app_id == "feishu").unwrap();
        assert_eq!(feishu.evidence, AnchorEvidence::OnDiskConfirmed);
    }

    #[test]
    fn 标题与类名今天留空_不编() {
        // 窗口标题／类名是**可空加强项** ⇒ ⇒ 真机取证之前一律空数组。
        for a in MEETING_APPS {
            assert!(
                a.title_keywords.is_empty(),
                "{} 的标题关键词不该被编出来",
                a.app_id
            );
            assert!(
                a.class_names.is_empty(),
                "{} 的类名关键词不该被编出来",
                a.app_id
            );
        }
    }
}
