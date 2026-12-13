//! **原始设备侧证据**的落盘层 —— 「设备自己吐出来的原文」原样留在 run 目录里。
//!
//! # 为什么要有这一层
//!
//! 旧的产物只有**下游数值**（显存多少字节、CPU 忙碌率百分之几）⇒ ⇒ 复核时
//! **拿不出原始行** ⇒ ⇒ 「某个加速档有没有真生效」只能靠数值背书 ⇒ ⇒
//! 数值一旦算错，**没有任何东西能把它钉回来**。
//!
//! 具体到两条已查清的口子：
//!
//! * `dumpsys gpu` 的**真实行格式**是 `Proc <pid> total: <bytes>`
//!   （真机实测：`Proc 1786 total: 236859392`）⇒ ⇒ 老采集脚本里的正则
//!   `Proc [0-9]+:` **压根匹配不上** ⇒ ⇒ 那几行从来没被读到过；
//! * `/proc/stat` 的两次快照**压根没落盘** ⇒ ⇒ CPU 忙碌率只有差值、没有出处。
//!
//! # 这一层的三条硬纪律
//!
//! 1. **原样落盘** —— 设备侧输出**逐字节**写进文件 ⇒ ⇒ 不改写、不重排、
//!    不二次加工数字 ⇒ ⇒ 落盘内容与设备输出**逐字相同**（闸用 sha256 钉住）。
//! 2. **解析出来的字段仍按现有口径走** —— 这一层**只**负责留存原文；
//!    `parse_gpu_mem` / `parse_proc_stat` / `parse_gpu_busy_ratio` 的口径一个字不改。
//! 3. **数据 ⇄ 证据互相指认** —— manifest 记每件证据的**相对路径 ＋ 采集时刻 ＋
//!    字节数 ＋ sha256**；每格记录引用它自己那几件证据的 id ⇒ ⇒ 读者能从任一格
//!    跳到原始文件，也能从原始文件跳回是哪一格、哪一刻。
//!
//! # 相对路径的基准
//!
//! `EvidenceArtifact::path` **相对 run.json 所在目录**（即 run 目录）⇒ ⇒
//! 整个 run 目录被拷走（进 neuron 仓的快照）后，路径**照样指得到**。

pub use crate::neuron_android_data::EvidenceArtifact;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// 证据目录名（相对 run 目录）。
pub const EVIDENCE_DIR_NAME: &str = "evidence";

/// 一件原始证据的**种类**（扁平可枚举 —— 读者要能一眼分清「哪一类的原文」）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EvidenceKind {
    /// `dumpsys gpu` 的**完整输出**（含 `Proc <pid> total: <bytes>` 的 per-proc 行原文）。
    DumpsysGpu,
    /// `/proc/stat` 的**原始快照**（跑前 / 跑后各一份 ⇒ CPU 忙碌率的两点出处）。
    ProcStat,
    /// kgsl `gpubusy` 的**采样序列**（负载窗口内逐次读数，每行一个采样）。
    KgslGpubusy,
    /// kgsl `gpubusy` 采样序列的**时刻对照**（宿主侧加的时间戳 ＋ 原始读数）。
    ///
    /// ⚠️ 为什么与 [`EvidenceKind::KgslGpubusy`] 分成两件：那一件要**纯原文**
    ///    （逐字），这一件才带宿主侧加的时间戳 ⇒ ⇒ 「原文」与「加的东西」
    ///    不混在一个文件里 ⇒ ⇒ 复核时不会分不清哪一行是设备说的、哪一行是宿主记的。
    KgslGpubusyTimeline,
    /// kgsl `gpu_busy_percentage` 的单次读数（基线 / 负载各一次）。
    KgslGpuBusyPercentage,
    /// `/proc/<pid>/status` 的原文（内存读数的出处）。
    ProcStatus,
    /// `nvidia-smi` 的**原始输出**（Windows 本机那一档的 GPU 读数出处）。
    ///
    /// ⚠️ 为什么要有这一档：Windows 侧的遥测不是 `/proc` 也不是 `dumpsys`
    ///    ⇒ ⇒ 证据的种类必须跟着口径走 ⇒ ⇒ 否则「数值没有出处」那条判据
    ///    会把本机的读数当成没有出处。
    NvidiaSmi,
    /// `GetSystemTimes` 的**两次快照**（Windows 本机 CPU 忙碌率的出处 ——
    /// 它是 `/proc/stat` 在 Windows 上的对应物）。
    ///
    /// ⚠️ 为什么要有这一档：Windows 侧报「CPU 忙碌率」就得指得到系统级 CPU
    ///    时间的原文 ⇒ ⇒ 否则那个百分比没有出处（**不许**拿进程 CPU 时间冒充
    ///    系统忙碌率 —— 两者的分母不是一个东西）。
    WindowsSystemTimes,
    /// 设备 __BT__/proc/meminfo__BT__ 的**原文**（设备内存总量那一行的出处）。
    ///
    /// ⚠️ 为什么要有这一档：「设备装不装得下这枚权重」那个结论要指得到**设备自己的**
    ///    内存数 ⇒ ⇒ 那个数必须有原文出处 ⇒ ⇒ 否则「装不下」是修饰数字。
    ProcMeminfo,
}

impl EvidenceKind {
    /// 机器可读名（扁平可枚举维度）。
    pub fn as_str(&self) -> &'static str {
        match self {
            EvidenceKind::DumpsysGpu => "dumpsys_gpu",
            EvidenceKind::ProcStat => "proc_stat",
            EvidenceKind::KgslGpubusy => "kgsl_gpubusy",
            EvidenceKind::KgslGpubusyTimeline => "kgsl_gpubusy_timeline",
            EvidenceKind::KgslGpuBusyPercentage => "kgsl_gpu_busy_percentage",
            EvidenceKind::ProcStatus => "proc_status",
            EvidenceKind::NvidiaSmi => "nvidia_smi",
            EvidenceKind::WindowsSystemTimes => "windows_system_times",
            EvidenceKind::ProcMeminfo => "proc_meminfo",
        }
    }

    /// 从机器可读名解析。
    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "dumpsys_gpu" => Some(EvidenceKind::DumpsysGpu),
            "proc_stat" => Some(EvidenceKind::ProcStat),
            "kgsl_gpubusy" => Some(EvidenceKind::KgslGpubusy),
            "kgsl_gpubusy_timeline" => Some(EvidenceKind::KgslGpubusyTimeline),
            "kgsl_gpu_busy_percentage" => Some(EvidenceKind::KgslGpuBusyPercentage),
            "proc_status" => Some(EvidenceKind::ProcStatus),
            "nvidia_smi" => Some(EvidenceKind::NvidiaSmi),
            "windows_system_times" => Some(EvidenceKind::WindowsSystemTimes),
            "proc_meminfo" => Some(EvidenceKind::ProcMeminfo),
            _ => None,
        }
    }
}

/// 文件名用的安全 slug（Windows 保留字符全部换掉）。
fn slugify(s: &str) -> String {
    let mut out = String::new();
    for ch in s.chars() {
        if ch.is_ascii_alphanumeric() || ch == '.' || ch == '-' || ch == '_' {
            out.push(ch);
        } else {
            out.push('-');
        }
    }
    // 太长 ⇒ 截断 ＋ 挂一段哈希（避免两枚长 cell id 截断后撞名）。
    if out.chars().count() > 48 {
        let head: String = out.chars().take(48).collect();
        let mut h = Sha256::new();
        h.update(s.as_bytes());
        let digest = h.finalize();
        let short: String = digest.iter().take(4).map(|b| format!("{b:02x}")).collect();
        out = format!("{head}-{short}");
    }
    out
}

/// sha256（十六进制、小写）。
fn sha256_hex(data: &[u8]) -> String {
    let mut h = Sha256::new();
    h.update(data);
    h.finalize().iter().map(|b| format!("{b:02x}")).collect()
}

/// 证据登记器 —— 把原始设备侧输出**原样**落到 run 目录里，并登记它的出处。
///
/// ⚠️ **线程安全**：内部用 `Mutex`（不是 `tokio::sync::Mutex`）⇒ ⇒
///    采集点（后台采样任务、设备 shell 回读）都能在**同步**上下文里落盘，
///    不必 await 一次 IO（await 会把锁的持有期拉长 ⇒ ⇒ 反而更容易撞上）。
pub struct EvidenceRecorder {
    /// run 目录（`run.json` 所在目录）—— 相对路径的基准。
    run_dir: PathBuf,
    /// 证据目录（`<run_dir>/evidence`）。
    dir: PathBuf,
    /// 已登记的证据（顺序＝登记顺序 ⇒ ⇒ manifest 里稳定）。
    items: Mutex<Vec<EvidenceArtifact>>,
    /// 同名兜底计数（同一格同一相位采了多次 ⇒ 不许互相覆盖）。
    seq: Mutex<usize>,
}

impl EvidenceRecorder {
    /// 造一个登记器（顺带把证据目录建出来）。
    ///
    /// ⚠️ **只建目录，不写任何数字** ⇒ ⇒ 目录是空的也是合法的（那一轮没采到东西）。
    pub fn new(run_dir: &Path) -> Result<Self, String> {
        let dir = run_dir.join(EVIDENCE_DIR_NAME);
        std::fs::create_dir_all(&dir)
            .map_err(|e| format!("建证据目录 {} 失败：{e}", dir.display()))?;
        Ok(Self {
            run_dir: run_dir.to_path_buf(),
            dir,
            items: Mutex::new(Vec::new()),
            seq: Mutex::new(0),
        })
    }

    /// run 目录（相对路径的基准）。
    pub fn run_dir(&self) -> &Path {
        &self.run_dir
    }

    /// 证据目录（`<run_dir>/evidence`）。
    pub fn dir(&self) -> &Path {
        &self.dir
    }

    /// 登记一件证据（原文**逐字节**落盘）。
    ///
    /// * `kind` —— 种类；`label` —— 相位标签（`baseline` / `load` / `load-window` …）；
    /// * `cell_id` —— 哪一格（`None` ⇒ 整轮级别的证据）；
    /// * `raw` —— **设备侧原文**（一个字都不许改）。
    pub fn record(
        &self,
        kind: EvidenceKind,
        label: &str,
        cell_id: Option<&str>,
        raw: &str,
        captured_at: &str,
    ) -> Result<EvidenceArtifact, String> {
        let bytes = raw.as_bytes();
        let file_name = self.next_file_name(label, cell_id);
        let rel_path = format!(
            "{}/{}/{}",
            EVIDENCE_DIR_NAME,
            kind.as_str(),
            file_name
        );
        let abs = self
            .dir
            .join(kind.as_str())
            .join(file_name.clone());
        if let Some(parent) = abs.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("建证据子目录 {} 失败：{e}", parent.display()))?;
        }
        // ⚠️ **逐字节原样写**（不 trim、不改行尾、不补字符）。
        std::fs::write(&abs, bytes)
            .map_err(|e| format!("写证据文件 {} 失败：{e}", abs.display()))?;
        let artifact = EvidenceArtifact {
            id: format!("{}:{}", kind.as_str(), rel_path),
            kind: kind.as_str().to_string(),
            label: label.to_string(),
            cell_id: cell_id.map(|c| c.to_string()),
            path: rel_path,
            bytes: bytes.len() as u64,
            sha256: sha256_hex(bytes),
            captured_at: captured_at.to_string(),
            note: if bytes.is_empty() {
                Some("设备侧输出为空（这一次没读到东西）".to_string())
            } else {
                None
            },
        };
        self.items
            .lock()
            .map_err(|_| "证据登记表锁坏了".to_string())?
            .push(artifact.clone());
        Ok(artifact)
    }

    /// 登记一件**多行**证据（每行一段原文；行与行之间用 `\n` 分隔）。
    ///
    /// ⚠️ 为什么要单独一个入口：kgsl `gpubusy` 的采样序列是**多次读数**
    ///    ⇒ ⇒ 一行一个采样 ⇒ ⇒ 每个采样的**内容**逐字保留，
    ///    只有「分行」这件事是宿主侧做的（设备侧那个文件本来就是单行计数）。
    pub fn record_lines(
        &self,
        kind: EvidenceKind,
        label: &str,
        cell_id: Option<&str>,
        lines: &[String],
        captured_at: &str,
    ) -> Result<EvidenceArtifact, String> {
        let body = lines.join("\n");
        let mut art = self.record(kind, label, cell_id, &body, captured_at)?;
        art.note = Some(match art.note {
            Some(n) => format!("{n}；每行一个采样（原文逐字），行分隔是宿主侧加的"),
            None => "每行一个采样（原文逐字），行分隔是宿主侧加的".to_string(),
        });
        // note 被改写了 ⇒ 登记项要跟着改（登记项是 manifest 里那份）。
        if let Ok(mut items) = self.items.lock() {
            for it in items.iter_mut() {
                if it.id == art.id {
                    it.note = art.note.clone();
                }
            }
        }
        Ok(art)
    }

    /// 已登记的证据（按登记顺序）。
    pub fn items(&self) -> Vec<EvidenceArtifact> {
        self.items.lock().map(|v| v.clone()).unwrap_or_default()
    }

    /// 生成一个不撞名的文件名。
    fn next_file_name(&self, label: &str, cell_id: Option<&str>) -> String {
        let slug = match cell_id {
            Some(c) if !c.is_empty() => slugify(c),
            _ => "run".to_string(),
        };
        let label_slug = slugify(label);
        let mut seq = self.seq.lock().map(|mut g| {
            *g += 1;
            *g
        });
        if seq.is_err() {
            seq = Ok(0usize);
        }
        let n = seq.unwrap_or(0);
        format!("{slug}-{label_slug}-{n:03}.txt")
    }
}

/// 采样序列 ⇒ 纯原文（每行一个采样）。
pub fn render_raw_sequence(lines: &[String]) -> String {
    lines.join("\n")
}

/// 采样序列 ⇒ 时刻对照（`<unix 毫秒>\t<原始读数>`）。
///
/// ⚠️ 这一份**不是原文** —— 里面的 unix 毫秒是宿主侧加的 ⇒ ⇒ 单独成件、
///    单独标 kind ⇒ ⇒ 复核时不会把它当成设备说的东西。
pub fn render_timeline(lines: &[(u64, String)]) -> String {
    lines
        .iter()
        .map(|(ms, raw)| format!("{ms}\t{raw}"))
        .collect::<Vec<_>>()
        .join("\n")
}