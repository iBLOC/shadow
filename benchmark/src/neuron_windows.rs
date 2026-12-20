//! neuron × Windows **本机**矩阵 benchmark —— 「模型 × 后端 × 加速开关」在开发机上的读数。
//!
//! ⚠️ **为什么要有这个模块**：Android 侧的执行层是 adb-only（crate::neuron_android）
//!    ⇒ ⇒ 矩阵里 platform == "windows" 的那些格**从来没有真跑过** ⇒ ⇒ 它们
//!    在报告里只是「未跑（排期由用户定）」的一句声明 ⇒ ⇒ **不是读数**。
//!    本模块补上 Windows 侧的执行层：**本机起一个 neuron 实例**、钉 pin、
//!    打端点、收遥测、收摊 ⇒ ⇒ 产出与 Android 侧**同形**的结构化数据
//!    （同一份 schema、同一对闸）⇒ ⇒ 两个平台的读数**可直接并排比**。
//!
//! ⚠️ **口径与 Android 侧逐条对齐**（可比性的前提）：
//!
//! 1. **后端＝neuron 自己暴露的后端** ⇒ ⇒ 所有读数都经由 neuron's HTTP 面
//!    （/v1/chat/completions、/v1/test/pin）⇒ ⇒ 宿主**不许**直连任何引擎。
//! 2. **加速开关走 neuron's 测试 pin**（NEURON_TEST_BACKEND / NEURON_TEST_ACCEL），
//!    并用 GET /v1/test/pin **读回**确认「真的钉住了」。
//! 3. **不修饰数字**：测不到就写「未测到 ＋ 原因」⇒ ⇒ **禁止估算**，
//!    **禁止用内存数字冒充显存**。
//!
//! ⚠️ **「设备档是运行时自选」这一族（neuron_dispatch != backend）**：
//!    neuron/src/mage_vl/runtime.rs 的 resolve_device() **只看 CUDA 能不能开**
//!    （成功 ⇒ CUDA/BF16，否则 ⇒ CPU/F32）⇒ ⇒ **不读** NEURON_DEVICE /
//!    NEURON_LLM_DTYPE ⇒ ⇒ 「钉了 device=cpu 但引擎跑的是 CUDA」是**可能**的
//!    ⇒ ⇒ 本模块把**引擎实际用的档**从 neuron 自己的日志里认出来
//!    ⇒ ⇒ 对不上就记 accel_effective = false ＋ 回落原因
//!    ⇒ ⇒ **不许拿 CUDA 的读数冒充 CPU**。

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use crate::neuron_android::{
    CellOutcome, CellResult, MatrixCell, Reason, ReasonKind, Sample, SPEED_WINDOW_END_TO_END,
};
use crate::neuron_android_data::{
    Availability, CellRecord, Correctness as DataCorrectness, DeviceInfo, Generation,
    MatrixSource, Measurement, PinReadback as DataPinReadback, Prompt, RepoSource, RunManifest,
    TelemetryConfig,
};
use crate::neuron_android_evidence::{EvidenceKind, EvidenceRecorder};

// ---------------------------------------------------------------------------
// 配置
// ---------------------------------------------------------------------------

/// Windows 本机跑测的配置。
#[derive(Debug, Clone)]
pub struct WindowsBenchOptions {
    /// 矩阵路径。
    pub matrix_path: PathBuf,
    /// 套件路径。
    pub suite_path: PathBuf,
    /// 输出目录（run.json / cells.jsonl / 报告 / evidence 都落在这里）。
    pub out_dir: PathBuf,
    /// neuron host 可执行文件（neuron 仓的 examples/neuron_server）。
    pub neuron_bin: PathBuf,
    /// **分片目录**（NEURON_MAGE_VL_SHARD_DIR 指的那个）。
    ///
    /// ⚠️ 这一族的权重**不在** ~/.neuron/models/<能力槽>/<模型 id> 那个布局里
    ///    ⇒ ⇒ 必须显式指 ⇒ ⇒ 不指 ⇒ neuron 起来但注册不出引擎 ⇒ ⇒ 404。
    pub shard_dir: Option<PathBuf>,
    /// **tokenizer.json**（权威的切分口径 ⇒ ⇒ token 数的分母）。
    pub tokenizer_path: Option<PathBuf>,
    /// 宿主模型根（扫权重件身份用）。
    pub model_root: PathBuf,
    /// 端口起点（每格一个实例 ⇒ ⇒ 端口按格递增）。
    pub port_base: u16,
    /// 正式重复次数。
    pub reps: usize,
    /// 预热次数。
    pub warmup: usize,
    /// 单次 max_tokens。
    pub max_tokens: u32,
    /// 温度。
    pub temperature: f32,
    /// 只跑这些格（子串匹配）。
    pub only: Vec<String>,
    /// **CUDA DLL 目录**（cudarc 在运行时解析 CUDA DLL ⇒ 不在 PATH ⇒
    /// Device::new_cuda 失败 ⇒ **静默落 CPU** ⇒ ⇒ 那一格的读数是 CPU 的）。
    pub cuda_bin_dir: Option<PathBuf>,
    /// **强制 CPU 腿**（resolve_device() 只看 CUDA 能不能开 ⇒ ⇒ 要让它走 CPU
    /// 腿，只能让 CUDA **开不了**）。
    ///
    /// ⚠️ 这一条是「device=cpu 那一格」的唯一诚实做法：矩阵里那一格的
    ///    加速档是 device=cpu ⇒ ⇒ 要么真跑 CPU，要么**不跑** ⇒ ⇒ 绝不
    ///    跑 CUDA 却记成 CPU。
    pub force_cpu: bool,
    /// **单次请求的超时**（秒）。
    ///
    /// ⚠️ 为什么要有：这一族在 CPU 腿要 ~18 GB 常驻 ⇒ ⇒ 物理内存不够的机器上
    ///    加载阶段就在换页 ⇒ ⇒ 请求可能长时间不返回 ⇒ ⇒ 必须有界 ⇒ ⇒ 落
    ///    「超时」这个**实测**结果，而不是让它一直挂着。
    pub request_timeout_secs: u64,
    /// shadow 仓根。
    pub shadow_repo: PathBuf,
    /// neuron 仓根。
    pub neuron_repo: PathBuf,
}

impl Default for WindowsBenchOptions {
    fn default() -> Self {
        Self {
            matrix_path: PathBuf::from("benchmark/suites/neuron-android-matrix.json"),
            suite_path: PathBuf::from("benchmark/suites/neuron-android-e2e.json"),
            out_dir: PathBuf::from("benchmark/reports-neuron-windows"),
            neuron_bin: PathBuf::from("neuron/target/release/examples/neuron_server.exe"),
            shard_dir: None,
            tokenizer_path: None,
            model_root: default_model_root(),
            port_base: 19100,
            reps: 3,
            warmup: 1,
            max_tokens: 64,
            temperature: 0.0,
            only: Vec::new(),
            cuda_bin_dir: None,
            force_cpu: false,
            request_timeout_secs: 900,
            shadow_repo: default_shadow_repo(),
            neuron_repo: default_neuron_repo(),
        }
    }
}

/// shadow 仓根（默认＝benchmark crate 的上级目录）。
pub fn default_shadow_repo() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .map(|p| p.to_path_buf())
        .unwrap_or_else(|| PathBuf::from("."))
}

/// neuron 仓根（默认＝shadow 仓的同级目录）。
pub fn default_neuron_repo() -> PathBuf {
    default_shadow_repo()
        .parent()
        .map(|p| p.join("neuron"))
        .unwrap_or_else(|| PathBuf::from("C:/Projects/iBLOC/neuron"))
}

/// 宿主模型根（默认＝~/.neuron/models）。
pub fn default_model_root() -> PathBuf {
    let home = std::env::var("USERPROFILE")
        .or_else(|_| std::env::var("HOME"))
        .unwrap_or_default();
    PathBuf::from(home).join(".neuron").join("models")
}

/// 这一格的**权重目录**（宿主那一份 —— 权威源，跑测前后不变）。
///
/// ⚠️ **槽位必须按后端挑**：同一个模型 id 可能在两个槽位下都有
///    （本机实测：`llm/qwen2.5-0.5b-q4_k_m` 与 `llamacpp/qwen2.5-0.5b-q4_k_m`
///    同时存在）⇒ ⇒ 挑错槽位就会记成**另一份**权重件的身份 ⇒ ⇒ 复核会拿错的
///    字节数去比 ⇒ ⇒ **假红**。
/// ⚠️ 以前这一族落的是 `None`（注释写「宿主侧扫不到」）⇒ ⇒ 第一刀那两格的
///    权重身份、量化档、dtype 全是空的 ⇒ ⇒ 复核只能判「判不了」⇒ ⇒ 现在扫。
pub fn locate_weight_dir(
    model_root: &Path,
    shard_dir: Option<&Path>,
    model: &str,
    backend: &str,
) -> Option<PathBuf> {
    let slots: &[&str] = match backend {
        "llamacpp" => &["llamacpp", "llm"],
        "litert" => &["litert", "llm"],
        "mnn" => &["mnn", "llm"],
        _ => &["llm", "llamacpp", "litert"],
    };
    for slot in slots {
        let d = model_root.join(slot).join(model);
        if d.is_dir() {
            return Some(d);
        }
    }
    // 分片目录（Mage-VL 那一族的权重**不在**标准布局里 ⇒ ⇒ 只能显式指）。
    if let Some(shard) = shard_dir {
        let d = shard.join(model);
        if d.is_dir() {
            return Some(d);
        }
        // 模型 id 与分片目录同名族（`microsoft/Mage-VL` ↔ `mage-vl`）⇒ ⇒
        // 分片目录就是它的家 ⇒ ⇒ 只在**同名族**时才这么认（否则会把别族的
        // 权重记成这一族的 ⇒ ⇒ 假读数）。
        let family = model.rsplit('/').next().unwrap_or(model).to_lowercase();
        let shard_name = shard
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_lowercase();
        if !family.is_empty() && family == shard_name {
            return Some(shard.to_path_buf());
        }
    }
    // 兜底：模型根下扫一遍（槽位名不在上面那串里的那些族）。
    if let Ok(entries) = std::fs::read_dir(model_root) {
        for e in entries.flatten() {
            let d = e.path().join(model);
            if d.is_dir() {
                return Some(d);
            }
        }
    }
    None
}

/// **分片目录**（默认＝~/.neuron/models/mage-vl —— 这一族权重的真实位置）。
pub fn default_shard_dir() -> PathBuf {
    default_model_root().join("mage-vl")
}

/// **tokenizer.json**（默认＝分片目录里那份 —— 权威的切分口径）。
pub fn default_tokenizer_path() -> PathBuf {
    default_shard_dir().join("tokenizer.json")
}

// ---------------------------------------------------------------------------
// 本机遥测（Windows 口径）
// ---------------------------------------------------------------------------

/// 一个进程的内存读数（Windows 上从**外部**按 pid 量 ⇒ ⇒ 与 Android 的
/// /proc/<pid>/status 同口径 ⇒ ⇒ 「同进程外量」而不是「进程内自报」）。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct ProcMemory {
    /// 常驻内存（字节）。
    pub rss_bytes: u64,
    /// 峰值内存（字节）。
    pub peak_rss_bytes: u64,
}

/// 读某个 pid 的内存（K32GetProcessMemoryInfo）。
///
/// ⚠️ 读不到就返回 None ⇒ ⇒ **不编**数字 ⇒ ⇒ 上游会落「未测到 ＋ 原因」。
#[cfg(target_os = "windows")]
pub fn read_proc_memory(pid: u32) -> Option<ProcMemory> {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::ProcessStatus::{
        K32GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS,
    };
    use windows_sys::Win32::System::Threading::{
        OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_VM_READ,
    };
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_VM_READ, 0, pid);
        if handle.is_null() {
            return None;
        }
        let mut counters: PROCESS_MEMORY_COUNTERS = std::mem::zeroed();
        let cb = std::mem::size_of::<PROCESS_MEMORY_COUNTERS>() as u32;
        let ok = K32GetProcessMemoryInfo(handle, &mut counters, cb) != 0;
        CloseHandle(handle);
        if !ok {
            return None;
        }
        Some(ProcMemory {
            rss_bytes: counters.WorkingSetSize as u64,
            peak_rss_bytes: counters.PeakWorkingSetSize as u64,
        })
    }
}

#[cfg(not(target_os = "windows"))]
pub fn read_proc_memory(_pid: u32) -> Option<ProcMemory> {
    None
}

/// Windows 的系统级 CPU 时间（idle / kernel / user，单位 100 ns）。
///
/// ⚠️ **为什么用 GetSystemTimes**：它是 Windows 上 /proc/stat 的对应物（系统级
///    CPU 时间）⇒ ⇒ 两边的「CPU 忙碌率」是同一个意思 ⇒ ⇒ 跨平台可比。
#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
pub struct SystemCpuTimes {
    /// 空闲时间。
    pub idle: u64,
    /// 内核时间（**含 idle** —— Windows 的口径如此）。
    pub kernel: u64,
    /// 用户态时间。
    pub user: u64,
}

/// 取一次系统级 CPU 时间（读不到就 None ⇒ ⇒ 不编）。
#[cfg(target_os = "windows")]
pub fn read_system_cpu_times() -> Option<SystemCpuTimes> {
    use windows_sys::Win32::Foundation::FILETIME;
    // ⚠️ GetSystemTimes 在 windows-sys 里挂在 Win32::System::Threading 下
    //    （不是 SystemInformation）⇒ ⇒ 找错模块会编译不过。
    use windows_sys::Win32::System::Threading::GetSystemTimes;
    let mut idle = FILETIME {
        dwLowDateTime: 0,
        dwHighDateTime: 0,
    };
    let mut kernel = FILETIME {
        dwLowDateTime: 0,
        dwHighDateTime: 0,
    };
    let mut user = FILETIME {
        dwLowDateTime: 0,
        dwHighDateTime: 0,
    };
    let ok = unsafe { GetSystemTimes(&mut idle, &mut kernel, &mut user) };
    if ok == 0 {
        return None;
    }
    Some(SystemCpuTimes {
        idle: filetime_ticks(&idle),
        kernel: filetime_ticks(&kernel),
        user: filetime_ticks(&user),
    })
}

#[cfg(not(target_os = "windows"))]
pub fn read_system_cpu_times() -> Option<SystemCpuTimes> {
    None
}

#[cfg(target_os = "windows")]
fn filetime_ticks(t: &windows_sys::Win32::Foundation::FILETIME) -> u64 {
    ((t.dwHighDateTime as u64) << 32) | (t.dwLowDateTime as u64)
}

/// 两个时间点之间的**系统级** CPU 忙碌率（百分数）。
///
/// ⚠️ Windows 的 kernel 时间**含 idle** ⇒ ⇒ 忙碌 = (kernel + user) - idle。
pub fn system_cpu_busy_percent(base: &SystemCpuTimes, load: &SystemCpuTimes) -> Option<f64> {
    let d_idle = load.idle.checked_sub(base.idle)?;
    let d_kernel = load.kernel.checked_sub(base.kernel)?;
    let d_user = load.user.checked_sub(base.user)?;
    let total = d_kernel + d_user;
    if total == 0 {
        return None;
    }
    let busy = total.checked_sub(d_idle)?;
    Some((busy as f64 / total as f64) * 100.0)
}

/// nvidia-smi --query-gpu=... 的读数。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct GpuStat {
    /// GPU 忙碌率（%）。
    pub busy_percent: Option<f64>,
    /// 功耗（瓦）。
    pub power_watts: Option<f64>,
    /// 整卡已用显存（字节）。
    pub memory_used_bytes: Option<u64>,
    /// 原始输出（逐字，进证据面）。
    pub raw: String,
}

/// 跑一条 nvidia-smi 查询，把三个读数一起取回来。
pub fn read_gpu_stat() -> GpuStat {
    let out = std::process::Command::new("nvidia-smi")
        .args([
            "--query-gpu=utilization.gpu,power.draw,memory.used",
            "--format=csv,noheader,nounits",
        ])
        .output();
    let Ok(o) = out else {
        return GpuStat::default();
    };
    let raw = String::from_utf8_lossy(&o.stdout).to_string();
    let first = raw.lines().next().unwrap_or("").to_string();
    let parts: Vec<&str> = first.split(',').map(|s| s.trim()).collect();
    if parts.len() < 3 {
        return GpuStat { raw, ..Default::default() };
    }
    GpuStat {
        busy_percent: parts[0].parse::<f64>().ok(),
        power_watts: parts[1].parse::<f64>().ok(),
        memory_used_bytes: parts[2]
            .parse::<f64>()
            .ok()
            .map(|mib| (mib * 1024.0 * 1024.0) as u64),
        raw,
    }
}

/// 整卡已用显存**减去**基线 ⇒ ⇒ 这一次加载真正吃掉的显存。
///
/// ⚠️ **为什么不用「进程占多少显存」**：Windows WDDM 下
///    nvidia-smi --query-compute-apps 对图形进程**不报**显存（实测 [N/A]）
///    ⇒ ⇒ 那一栏要么落「未测到」，要么拿整卡差值冒充 ⇒ ⇒ 后者是**假读数**
///    ⇒ ⇒ 本模块只报**整卡差值**，并且**在数据里标清它是差值**（vram_reason）。
pub fn vram_delta_bytes(baseline: &GpuStat, load: &GpuStat) -> Option<u64> {
    let b = baseline.memory_used_bytes?;
    let l = load.memory_used_bytes?;
    Some(l.saturating_sub(b))
}

// ---------------------------------------------------------------------------
// 计划展开（纯函数）
// ---------------------------------------------------------------------------

/// 一格在跑之前要做什么（本机口径）。
#[derive(Debug, Clone, PartialEq)]
pub struct WinCellPlan {
    /// 矩阵格 id。
    pub cell_id: String,
    /// 模型 id。
    pub model: String,
    /// 能力槽。
    pub capability: String,
    /// 后端轴上的 id。
    pub backend: String,
    /// 分派目标（这一格钉在 neuron 分派面里哪条分支上）。
    pub dispatch: String,
    /// 加速档。
    pub accel: String,
    /// 起实例时要带的环境变量。
    pub env: Vec<(String, String)>,
    /// 端口（这一格专用）。
    pub port: u16,
    /// 跑之前就能判定的不可用原因。
    pub precheck: Option<Reason>,
}

/// 本机跑测的选项（展开计划用）。
#[derive(Debug, Clone)]
pub struct WinPlanOptions {
    /// 只跑这个平台。
    pub platform: String,
    /// 只跑这些格（子串匹配）。
    pub only: Vec<String>,
    /// 端口起点。
    pub port_base: u16,
    /// 分片目录（这一族权重的真实位置）。
    pub shard_dir: Option<PathBuf>,
}

impl Default for WinPlanOptions {
    fn default() -> Self {
        Self {
            platform: "windows".to_string(),
            only: Vec::new(),
            port_base: 19100,
            shard_dir: None,
        }
    }
}

/// 这一格钉的 pin 环境变量。
///
/// ⚠️ **钉的是「分派目标」而不是「后端轴上的 id」**：模型族实现（mage_vl）
///    挂在 candle 引擎上 ⇒ ⇒ 钉 candle 会跑到**通用 candle 腿**（模型都不是
///    那枚）⇒ ⇒ 那一格的读数是**别条腿的** ⇒ ⇒ **失败长得像成功**。
pub fn pin_env(capability: &str, dispatch: &str, accel: &str) -> Vec<(String, String)> {
    let (knob, value) = crate::neuron_android::split_accel(accel);
    vec![
        (
            "NEURON_TEST_BACKEND".to_string(),
            format!("{capability}={dispatch}"),
        ),
        ("NEURON_TEST_ACCEL".to_string(), format!("{knob}={value}")),
    ]
}

/// 矩阵格 ⇒ 执行计划（纯函数，不起进程）。
pub fn plan_cells(
    matrix: &crate::neuron_android::AndroidMatrix,
    opts: &WinPlanOptions,
) -> Vec<WinCellPlan> {
    let mut out = Vec::new();
    let mut port = opts.port_base;
    for cell in matrix.cells_for_platform(&opts.platform) {
        if !opts.only.is_empty() && !crate::neuron_android::cell_matches(cell, &opts.only) {
            continue;
        }
        // 分派目标：矩阵给的 neuron_dispatch；没有就退回后端轴上的 id。
        let dispatch = cell
            .neuron_dispatch
            .clone()
            .unwrap_or_else(|| cell.backend.clone());
        let mut env = pin_env(&cell.capability, &dispatch, &cell.accel);
        // 分片目录：这一族的权重不在标准布局里 ⇒ ⇒ 显式指。
        if let Some(dir) = &opts.shard_dir {
            env.push((
                "NEURON_MAGE_VL_SHARD_DIR".to_string(),
                dir.display().to_string(),
            ));
            env.push((
                "NEURON_MAGE_VL_MODEL_ID".to_string(),
                cell.model.clone(),
            ));
        }
        let precheck = match cell.status.as_deref() {
            Some("not-in-channel") => Some(Reason {
                kind: ReasonKind::NotInChannel,
                detail: cell
                    .status_reason
                    .clone()
                    .unwrap_or_else(|| "矩阵标注：该组合不在渠道里".to_string()),
            }),
            Some("not-wired") => Some(Reason {
                kind: ReasonKind::NotWired,
                detail: cell
                    .status_reason
                    .clone()
                    .unwrap_or_else(|| "矩阵标注：neuron 只登记了这个后端位，运行时未接线".to_string()),
            }),
            Some("not-in-neuron") => Some(Reason {
                kind: ReasonKind::NotInNeuron,
                detail: cell
                    .status_reason
                    .clone()
                    .unwrap_or_else(|| "矩阵标注：neuron 源码里没这个后端".to_string()),
            }),
            _ => None,
        };
        out.push(WinCellPlan {
            cell_id: cell.id.clone(),
            model: cell.model.clone(),
            capability: cell.capability.clone(),
            backend: cell.backend.clone(),
            dispatch,
            accel: cell.accel.clone(),
            env,
            port,
            precheck,
        });
        port += 1;
    }
    out
}

// ---------------------------------------------------------------------------
// 执行层（本机起 neuron）
// ---------------------------------------------------------------------------

/// 一个活着的 neuron 实例（进程 ＋ 日志缓冲）。
pub struct NeuronInstance {
    /// 子进程句柄。
    pub child: tokio::process::Child,
    /// 进程 id（外部量内存要用）。
    pub pid: u32,
    /// stdout / stderr 缓冲。
    pub logs: Arc<Mutex<Vec<String>>>,
    /// HTTP 客户端。
    pub client: reqwest::Client,
    /// 基址（http://127.0.0.1:<port>）。
    pub base: String,
}

/// 起一个本机 neuron 实例（**pin 是启动时读的** ⇒ ⇒ 每格一个实例）。
pub async fn start_neuron(
    opts: &WindowsBenchOptions,
    plan: &WinCellPlan,
) -> Result<NeuronInstance, String> {
    if !opts.neuron_bin.exists() {
        return Err(format!(
            "neuron host 不存在：{} ⇒ 这一格没法跑（先编出 examples/neuron_server）",
            opts.neuron_bin.display()
        ));
    }
    let mut cmd = tokio::process::Command::new(&opts.neuron_bin);
    cmd.env("NEURON_HOST", "127.0.0.1");
    cmd.env("NEURON_PORT", plan.port.to_string());
    // 调度器：把 lease/evict 排除掉，免得它动 engines.llm 里那一格钉的引擎。
    cmd.env("NEURON_SCHEDULER_ENABLED", "false");
    for (k, v) in &plan.env {
        cmd.env(k, v);
    }
    // llm 槽：模型 id 要写对，否则 dispatch 查不到引擎 ⇒ ⇒ 404。
    if plan.capability == "llm" {
        cmd.env("NEURON_LLM_DEFAULT_MODEL", &plan.model);
    }
    // CUDA DLL：cudarc 在运行时解析 ⇒ 不在 PATH ⇒ Device::new_cuda 失败
    // ⇒ **静默落 CPU** ⇒ ⇒ 那一格的读数就是 CPU 的 ⇒ ⇒ 必须让 DLL 在。
    if let Some(dir) = &opts.cuda_bin_dir {
        let current = std::env::var("PATH").unwrap_or_default();
        cmd.env("PATH", format!("{};{}", dir.display(), current));
    }
    // 强制 CPU 腿：把 CUDA 藏起来 ⇒ resolve_device() 开不了 CUDA ⇒ 走 CPU/F32。
    // ⚠️ CUDA_VISIBLE_DEVICES=-1 ⇒ cudarc 看不到任何设备 ⇒ new_cuda(0) 失败。
    if opts.force_cpu {
        cmd.env("CUDA_VISIBLE_DEVICES", "-1");
    }
    cmd.stdout(std::process::Stdio::piped());
    cmd.stderr(std::process::Stdio::piped());
    cmd.kill_on_drop(true);
    let mut child = cmd
        .spawn()
        .map_err(|e| format!("neuron spawn failed: {e}"))?;
    let pid = child.id().unwrap_or(0);
    let logs = Arc::new(Mutex::new(Vec::new()));
    if let Some(out) = child.stdout.take() {
        let sink = Arc::clone(&logs);
        tokio::spawn(async move {
            use tokio::io::AsyncReadExt;
            let mut buf = [0u8; 4096];
            let mut out = out;
            while let Ok(n) = out.read(&mut buf).await {
                if n == 0 {
                    break;
                }
                sink.lock()
                    .unwrap()
                    .push(String::from_utf8_lossy(&buf[..n]).to_string());
            }
        });
    }
    if let Some(err) = child.stderr.take() {
        let sink = Arc::clone(&logs);
        tokio::spawn(async move {
            use tokio::io::AsyncReadExt;
            let mut buf = [0u8; 4096];
            let mut err = err;
            while let Ok(n) = err.read(&mut buf).await {
                if n == 0 {
                    break;
                }
                sink.lock()
                    .unwrap()
                    .push(String::from_utf8_lossy(&buf[..n]).to_string());
            }
        });
    }
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(opts.request_timeout_secs))
        .build()
        .map_err(|e| format!("http client build failed: {e}"))?;
    Ok(NeuronInstance {
        child,
        pid,
        logs,
        client,
        base: format!("http://127.0.0.1:{}", plan.port),
    })
}

/// 等 neuron's /health 变健康。
///
/// ⚠️ **不只是「能通」**：得看 status 字段是不是 healthy ⇒ ⇒ 否则一个
///    「起来了但没模型」的实例会被当成就绪 ⇒ ⇒ 后面 404 ⇒ ⇒ 读数是错的。
pub async fn wait_health(inst: &NeuronInstance, timeout: std::time::Duration) -> Result<(), String> {
    let deadline = std::time::Instant::now() + timeout;
    let mut last = String::new();
    while std::time::Instant::now() < deadline {
        match inst
            .client
            .get(format!("{}/health", inst.base))
            .timeout(std::time::Duration::from_secs(3))
            .send()
            .await
        {
            Ok(resp) if resp.status().is_success() => {
                let body = resp.text().await.unwrap_or_default();
                if let Ok(v) = serde_json::from_str::<serde_json::Value>(&body) {
                    if v.get("status").and_then(|s| s.as_str()) == Some("healthy") {
                        return Ok(());
                    }
                }
                last = body.chars().take(160).collect();
            }
            Ok(resp) => last = format!("HTTP {}", resp.status()),
            Err(e) => last = e.to_string(),
        }
        tokio::time::sleep(std::time::Duration::from_millis(700)).await;
    }
    Err(format!("neuron 在超时内没健康：{last}"))
}

/// 读回 pin（GET /v1/test/pin）。
pub async fn read_pin(inst: &NeuronInstance) -> Option<serde_json::Value> {
    let resp = inst
        .client
        .get(format!("{}/v1/test/pin", inst.base))
        .timeout(std::time::Duration::from_secs(20))
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    resp.json::<serde_json::Value>().await.ok()
}

// ---------------------------------------------------------------------------
// 测量
// ---------------------------------------------------------------------------

/// 一次非流式测量的读数。
#[derive(Debug, Clone, Default)]
pub struct WinMeasurement {
    /// 请求成功吗。
    pub ok: bool,
    /// HTTP 状态码。
    pub http_status: Option<u16>,
    /// 失败原因。
    pub error: Option<String>,
    /// 总耗时（毫秒）。
    pub total_ms: u64,
    /// completion token 数（自己数的，见 count_tokens）。
    pub completion_tokens: Option<u64>,
    /// prompt token 数（自己数的）。
    pub prompt_tokens: Option<u64>,
    /// 输出原文。
    pub text: String,
}

/// 非流式打一次。
///
/// ⚠️ **为什么不流式**：这一族（mage_vl）的流式是**整块到达**
///    （execute_stream 先跑完整 execute，再发 MessageStart ＋ MessageStop）
///    ⇒ ⇒ 「首个 token → 末个 token」的解码窗口**测不到** ⇒ ⇒ 流式的 TTFT
///    只能等于整段耗时 ⇒ ⇒ **假读数**。
///    ⇒ ⇒ 这里走非流式，拿整段耗时 ＋ 自己数的 token 数。
pub async fn measure_no_stream(
    inst: &NeuronInstance,
    model: &str,
    prompt: &str,
    max_tokens: u32,
    temperature: f32,
    tokenizer: Option<&Path>,
) -> WinMeasurement {
    let body = serde_json::json!({
        "model": model,
        "messages": [{"role": "user", "content": prompt}],
        "max_tokens": max_tokens,
        "temperature": temperature,
        "stream": false,
    });
    let t0 = std::time::Instant::now();
    let resp = match inst
        .client
        .post(format!("{}/v1/chat/completions", inst.base))
        .json(&body)
        .send()
        .await
    {
        Ok(r) => r,
        Err(e) => {
            return WinMeasurement {
                ok: false,
                error: Some(e.to_string()),
                ..Default::default()
            }
        }
    };
    let status = resp.status().as_u16();
    let raw = resp.text().await.unwrap_or_default();
    if !(200..300).contains(&status) {
        return WinMeasurement {
            ok: false,
            http_status: Some(status),
            error: Some(raw.chars().take(600).collect()),
            total_ms: t0.elapsed().as_millis() as u64,
            ..Default::default()
        };
    }
    let text = crate::neuron_android::parse_chat_content(&raw).unwrap_or_default();
    let completion_tokens = count_tokens(tokenizer, &text);
    let prompt_tokens = count_tokens(tokenizer, prompt);
    WinMeasurement {
        ok: true,
        http_status: Some(status),
        error: None,
        total_ms: t0.elapsed().as_millis() as u64,
        completion_tokens,
        prompt_tokens,
        text,
    }
}

/// token 计数。
///
/// ⚠️ **为什么必须自己数**：neuron 的 usage 在这一族（mage_vl）上**是空的**
///    （CanonicalLlmResponse { usage: UsageInfo::default(), … }）⇒ ⇒ 拿
///    usage.completion_tokens 会得到 0 ⇒ ⇒ tok/s 变成 **0** ⇒ ⇒ **假读数**。
///
/// ⚠️ **口径**：用该模型**自己那份** tokenizer（分片目录里的 tokenizer.json）
///    数 ⇒ ⇒ 与模型训练时的切分一致 ⇒ ⇒ 跨模型可比。
///
/// ⚠️ **数不出来就返回 None** ⇒ ⇒ 上游落「未测到 ＋ 原因」⇒ ⇒ **绝不编**。
pub fn count_tokens(tokenizer: Option<&Path>, text: &str) -> Option<u64> {
    if text.trim().is_empty() {
        return Some(0);
    }
    let path = tokenizer?;
    if !path.exists() {
        return None;
    }
    count_tokens_with_python(path, text)
}

/// 用 python 的 transformers 数 token（tokenizer.json 是权威）。
///
/// ⚠️ 为什么走 python 而不是在本 crate 里加 tokenizers 依赖：**不引新依赖**
///    ⇒ ⇒ 那个 crate 的依赖闭包（tokenizers → onig → C 编译）会把 MSRV 地板与
///    依赖图闸都搅进来 ⇒ ⇒ 收益不抵成本。
fn count_tokens_with_python(tokenizer: &Path, text: &str) -> Option<u64> {
    // 文本走临时文件 ⇒ ⇒ 命令行里不出现模型内容（也避开引号转义地狱）。
    let tmp = std::env::temp_dir().join(format!("neuron-win-tokens-{}.txt", std::process::id()));
    if std::fs::write(&tmp, text).is_err() {
        return None;
    }
    // ⚠️ **为什么走 tokenizers 而不是 transformers**：AutoTokenizer.from_pretrained
    //    要的是**目录**（还要 tokenizer_config.json）⇒ ⇒ 这一族的权重目录里没有那个
    //    文件 ⇒ ⇒ from_pretrained 直接失败 ⇒ ⇒ tok/s 变成「未测到」。
    //    tokenizers.Tokenizer.from_file 吃的就是 tokenizer.json 本身 —— neuron 侧
    //    用的也是同一个 crate、同一个文件 ⇒ ⇒ 口径一致。
    let script = [
        "import sys",
        "from tokenizers import Tokenizer",
        "t = Tokenizer.from_file(sys.argv[1])",
        "print(len(t.encode(open(sys.argv[2], encoding='utf-8').read(), add_special_tokens=False).ids))",
    ]
    .join("\n");
    let out = std::process::Command::new("python")
        .arg("-c")
        .arg(&script)
        .arg(tokenizer)
        .arg(&tmp)
        .output();
    let _ = std::fs::remove_file(&tmp);
    let o = out.ok()?;
    if !o.status.success() {
        return None;
    }
    String::from_utf8_lossy(&o.stdout).trim().parse::<u64>().ok()
}

/// pin 读回 ⇒ 与「这一格要钉的」是否一致。
pub fn pin_agrees(pin: Option<&serde_json::Value>, capability: &str, dispatch: &str) -> (bool, Option<String>) {
    let Some(pin) = pin else {
        return (
            false,
            Some("读不到 pin 读回面（GET /v1/test/pin 失败）".to_string()),
        );
    };
    // ⚠️ **env 段逐字核对**（Android 侧同一道）：那一段是**进程环境变量的原样
    //    读回** ⇒ ⇒ 它能抓到「读到的是另一个实例」（端口被别人占着 ⇒ 本次 bind
    //    失败 ⇒ 健康检查打到了上一轮活着的那个 ⇒ 那一格的 pin 必然不同）。
    if let Some(raw) = pin
        .get("env")
        .and_then(|e| e.get("NEURON_TEST_BACKEND"))
        .and_then(|v| v.as_str())
    {
        let want = format!("{capability}={dispatch}");
        if raw != want {
            return (
                false,
                Some(format!(
                    "读到的实例不是本次起的（NEURON_TEST_BACKEND 读回＝{raw}，本次要的是 {want}）—— 端口多半被别的实例占着"
                )),
            );
        }
    }
    let got = pin
        .get("backend_pins")
        .and_then(|m| m.get(capability))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    match got {
        Some(g) if g == dispatch => (true, None),
        Some(g) => (
            false,
            Some(format!("pin 读回是 {capability}={g}，但这一格要钉 {dispatch}")),
        ),
        None => (
            false,
            Some(format!("pin 读回面里没有 {capability} 这一槽")),
        ),
    }
}

/// 从 neuron 自己的日志里认「引擎实际用的设备档」。
///
/// ⚠️ **为什么不能靠 pin 读回**：neuron 的 /v1/test/pin 读回的是**被钉住的**
///    值，不是引擎实际用的档（neuron 自己的注释明写）⇒ ⇒ 这一族（设备档
///    运行时自选）**读回面对不上实际** ⇒ ⇒ 真正的判据是 neuron 日志里那句
///    「CUDA device acquired」。
pub fn engine_device_from_logs(logs: &str) -> Option<&'static str> {
    // ⚠️ **认的是引擎自己那句话**：这一族的设备档是运行时自选（resolve_device 只看
    //    CUDA 能不能开）⇒ ⇒ pin 读回**证明不了**这一档 ⇒ ⇒ 只能从引擎自报里认
    //    ⇒ ⇒ **认不到就落 None**（不猜）——「没认出」与「认出是 CPU」是两件事。
    if logs.contains("CUDA device acquired") {
        Some("cuda")
    } else if logs.contains("CUDA unavailable") {
        Some("cpu")
    } else if logs.contains("device=Cuda") {
        Some("cuda")
    } else if logs.contains("device=Cpu") {
        Some("cpu")
    } else {
        None
    }
}


/// 中位数（空 vec ⇒ None ⇒ 「未测到」而不是 0）。
pub fn median(xs: &[f64]) -> Option<f64> {
    if xs.is_empty() {
        return None;
    }
    let mut v = xs.to_vec();
    v.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    let mid = v.len() / 2;
    Some(if v.len() % 2 == 0 {
        (v[mid - 1] + v[mid]) / 2.0
    } else {
        v[mid]
    })
}

// ---------------------------------------------------------------------------
// 跑一格
// ---------------------------------------------------------------------------

/// 一格跑完之后的**本机遥测**（基线 ＋ 负载）。
#[derive(Debug, Clone, Default)]
pub struct WinTelemetry {
    /// 基线（跑之前）。
    pub baseline_gpu: GpuStat,
    /// 基线时的系统级 CPU 时间（跑之前）。
    pub baseline_cpu: Option<SystemCpuTimes>,
    /// 负载时的系统级 CPU 时间（跑之后）。
    pub load_cpu: Option<SystemCpuTimes>,
    /// 负载（跑之后）。
    pub load_gpu: GpuStat,
    /// 基线时的进程内存。
    pub baseline_mem: Option<ProcMemory>,
    /// 负载时的进程内存。
    pub load_mem: Option<ProcMemory>,
}

/// 跑一格（**单格异常不许拖垮整轮** ⇒ 异常被隔离成「不可用 ＋ 原因」）。
pub async fn run_cell(
    opts: &WindowsBenchOptions,
    plan: &WinCellPlan,
    matrix_cell: &MatrixCell,
    tasks: &[crate::neuron_android::BenchTask],
    evidence: Option<Arc<EvidenceRecorder>>,
) -> Result<(CellResult, WinTelemetry), String> {
    let mut result = CellResult {
        cell_id: plan.cell_id.clone(),
        model: plan.model.clone(),
        capability: plan.capability.clone(),
        backend: plan.backend.clone(),
        accel: plan.accel.clone(),
        accel_env: matrix_cell.accel_env.clone(),
        outcome: CellOutcome::NotMeasured,
        reason: None,
        matrix_status: matrix_cell.status.clone(),
        matrix_status_reason: matrix_cell.status_reason.clone(),
        accel_effective: None,
        accel_fallback_reason: None,
        pin_readback: None,
        samples: Vec::new(),
        correctness: None,
        telemetry: None,
        baseline_telemetry: None,
        load_telemetry: None,
        notes: Vec::new(),
        weight: None,
        evidence_refs: Vec::new(),
    };
    let mut tele = WinTelemetry::default();

    // ⓪ 这一格的**权重件身份**（宿主那一份）—— 逐文件 sha256 ＋ 字节数。
    //
    // ⚠️ 为什么必须记：**cell id 的最后一段就是权重件身份**（量化档＋摘要前 12 位
    //    ＋字节数）⇒ ⇒ 不记 ⇒ ⇒ 那一格没有版本戳 ⇒ ⇒ 客户端认不出「还是不是
    //    同一份权重」⇒ ⇒ 复核只能判「判不了」。
    result.weight = locate_weight_dir(
        &opts.model_root,
        opts.shard_dir.as_deref(),
        &plan.model,
        &plan.backend,
    )
    .and_then(|dir| crate::neuron_android_weight::scan_weight_dir(&dir));

    // ① 矩阵已经判死的组合 ⇒ 原样带过来，占一行。
    if let Some(reason) = &plan.precheck {
        result.reason = Some(reason.clone());
        result.outcome = match reason.kind {
            ReasonKind::NotInChannel
            | ReasonKind::AccelUnavailable
            | ReasonKind::NotWired
            | ReasonKind::NotInNeuron => CellOutcome::Unusable,
            _ => CellOutcome::NotMeasured,
        };
        return Ok((result, tele));
    }

    // ② 套件里有没有这一格能力的任务 ⇒ 没有就「没东西可测」。
    let cell_tasks: Vec<&crate::neuron_android::BenchTask> = tasks
        .iter()
        .filter(|t| t.capability == plan.capability)
        .collect();
    if cell_tasks.is_empty() {
        result.reason = Some(Reason {
            kind: ReasonKind::NoTaskForCapability,
            detail: format!(
                "套件里没有能力 {} 的任务 ⇒ 没东西可测（e2e 套件只覆盖 llm 的对话面）",
                plan.capability
            ),
        });
        result.outcome = CellOutcome::NotMeasured;
        return Ok((result, tele));
    }

    // ③ 分片在不在？这一族的权重不在标准布局里 ⇒ ⇒ 指错了就是 404。
    if let Some(dir) = &opts.shard_dir {
        let shard1 = dir.join("model-00001-of-00002.safetensors");
        let shard2 = dir.join("model-00002-of-00002.safetensors");
        if !shard1.exists() || !shard2.exists() {
            result.reason = Some(Reason {
                kind: ReasonKind::WeightsMissing,
                detail: format!(
                    "分片不全：{} 与 {} 必须都在（这一族要两片 model-0000X-of-00002.safetensors）",
                    shard1.display(),
                    shard2.display()
                ),
            });
            result.outcome = CellOutcome::Unusable;
            return Ok((result, tele));
        }
    }

    // ④ 起一个专属实例（pin 是启动时读的 ⇒ ⇒ 每格一个实例）。
    let mut inst = match start_neuron(opts, plan).await {
        Ok(v) => v,
        Err(e) => {
            result.reason = Some(Reason {
                kind: ReasonKind::ServerStartFailed,
                detail: e,
            });
            result.outcome = CellOutcome::Unusable;
            return Ok((result, tele));
        }
    };

    let outcome = run_cell_with_neuron(opts, plan, &mut result, &cell_tasks, &mut inst, &evidence, &mut tele).await;

    // 收摊：显式杀（neuron 自己等 Ctrl-C 才退 ⇒ 不杀就挂着占显存）。
    let _ = inst.child.start_kill();
    let _ = inst.child.wait().await;
    result.outcome = outcome;

    // server log 尾部（起不来的时候是最有用的线索）。
    let tail: String = inst
        .logs
        .lock()
        .map(|l| l.concat())
        .unwrap_or_default();
    if !tail.trim().is_empty() {
        let snippet: String = tail
            .chars()
            .rev()
            .take(600)
            .collect::<String>()
            .chars()
            .rev()
            .collect();
        result.notes.push(format!("server log 尾部：{snippet}"));
    }
    Ok((result, tele))
}

/// neuron 已经起来 ⇒ 跑测量。
#[allow(clippy::too_many_arguments)]
async fn run_cell_with_neuron(
    opts: &WindowsBenchOptions,
    plan: &WinCellPlan,
    result: &mut CellResult,
    tasks: &[&crate::neuron_android::BenchTask],
    inst: &mut NeuronInstance,
    evidence: &Option<Arc<EvidenceRecorder>>,
    tele: &mut WinTelemetry,
) -> CellOutcome {
    // ⑤ 等健康。
    if let Err(e) = wait_health(inst, std::time::Duration::from_secs(180)).await {
        result.reason = Some(Reason {
            kind: ReasonKind::ServerStartFailed,
            detail: e,
        });
        return CellOutcome::Unusable;
    }

    // ⑥ 读回 pin（**钉没钉住，要看读回**）。
    let pin = read_pin(inst).await;
    let (agrees, why) = pin_agrees(pin.as_ref(), &plan.capability, &plan.dispatch);
    result.pin_readback = pin.clone();
    if !agrees {
        result.notes.push(format!("pin 读回：{}", why.unwrap_or_default()));
    }

    // ⑦ 基线遥测（**跑之前**取 ⇒ ⇒ 「基线 → 负载」那一段有真读数）。
    tele.baseline_gpu = read_gpu_stat();
    tele.baseline_mem = read_proc_memory(inst.pid);
    tele.baseline_cpu = read_system_cpu_times();

    // ⑧ 预热 ＋ 正式重复。
    let tokenizer = opts.tokenizer_path.as_deref();
    let correctness_task = tasks.iter().find(|t| t.kind.as_deref() == Some("correctness"));
    let throughput_task = tasks.iter().find(|t| t.kind.as_deref() == Some("throughput"));
    for _ in 0..opts.warmup {
        if let Some(t) = correctness_task {
            let w = measure_no_stream(
                inst,
                &plan.model,
                &t.instruction,
                opts.max_tokens,
                opts.temperature,
                tokenizer,
            )
            .await;
            // ⚠️ **预热那一次的读数要落进数据**：这一族的模型是**懒加载**的
            //    （neuron 注释：「the model loads lazily inside the worker so hosts
            //    can register the runtime without paying the ~11 GB checkpoint
            //    cost until a chat request actually arrives」）⇒ ⇒ 第一次请求要付
            //    权重的加载 ⇒ ⇒ **正式重复里的读数是热读数** ⇒ ⇒ 不把预热那一次
            //    的耗时写下来 ⇒ ⇒ 读者会以为每一个数都含加载。
            result.notes.push(format!(
                "预热那一次：{}（总耗时 {} ms）—— 这一族的模型是懒加载的 ⇒ ⇒ 第一次请求要付 ~11 GB 权重的加载 ⇒ ⇒ 正式重复里的读数是**热**读数",
                if w.ok {
                    "成功".to_string()
                } else {
                    format!("失败（{}）", w.error.unwrap_or_default())
                },
                w.total_ms
            ));
        }
    }

    let mut last_text = String::new();
    let mut last_ok = false;
    let mut last_error: Option<String> = None;
    let mut prompt_tokens: Vec<f64> = Vec::new();
    // ⚠️ **正确性必须判「正确性那一次」的输出**：第 0 次跑的是正确性任务，后面几次
    //    跑的是吞吐任务 ⇒ ⇒ 拿最后一次（吞吐）去判「有没有 42」⇒ ⇒ 正确答案会被
    //    判成「不符」（Android 侧判的是正确性任务那次的输出 ⇒ ⇒ 两边必须一样）。
    let mut correctness_text: Option<String> = None;
    let mut correctness_ok: Option<bool> = None;

    for i in 0..opts.reps {
        let task = if i == 0 {
            correctness_task.or(throughput_task)
        } else {
            throughput_task.or(correctness_task)
        };
        let Some(task) = task else { break };
        let m = measure_no_stream(
            inst,
            &plan.model,
            &task.instruction,
            opts.max_tokens,
            opts.temperature,
            tokenizer,
        )
        .await;
        last_ok = m.ok;
        last_error = m.error.clone();
        let ct = m.completion_tokens;
        let tps = match (ct, m.total_ms) {
            (Some(c), ms) if ms > 0 => Some(c as f64 / (ms as f64 / 1000.0)),
            _ => None,
        };
        if let Some(p) = m.prompt_tokens {
            prompt_tokens.push(p as f64);
        }
        if m.ok {
            last_text = m.text.clone();
        }
        if task.kind.as_deref() == Some("correctness") {
            correctness_text = Some(m.text.clone());
            correctness_ok = Some(m.ok);
        }
        result.samples.push(Sample {
            task_id: task.id.clone(),
            ttft_ms: Some(m.total_ms),
            decode_ms: None,
            total_ms: m.total_ms,
            completion_tokens: ct,
            tokens_per_s: tps,
            tokens_per_s_window: Some(SPEED_WINDOW_END_TO_END.to_string()),
            ok: m.ok,
            error: m.error.clone(),
            answer: Some(m.text.clone()),
        });
    }

    // ⑨ 负载遥测（**跑完之后**取）。
    tele.load_gpu = read_gpu_stat();
    tele.load_mem = read_proc_memory(inst.pid);
    tele.load_cpu = read_system_cpu_times();

    // ⑩ 引擎实际用的档（这一族是运行时自选 ⇒ ⇒ 从 log 认，不靠 pin 读回）。
    let logs: String = inst.logs.lock().map(|l| l.concat()).unwrap_or_default();
    let engine_device = engine_device_from_logs(&logs);

    // ⚠️ **加速档对不对得上**：这一族不读 NEURON_DEVICE ⇒ ⇒ 那一档只是记账口径
    //    ⇒ ⇒ 对不上要记回落原因（不许拿 CUDA 的读数冒充 CPU）。
    let (knob, value) = crate::neuron_android::split_accel(&plan.accel);
    if knob == "device" {
        // ⚠️ 引擎实际用的设备：**只有两种可能**（CUDA 或 CPU/F32）—— 这一族的
        //    resolve_device() 只看 CUDA 能不能开 ⇒ ⇒ 匹配必须穷尽。
        // ⚠️ **认不到 ≠ CPU**：引擎没自报设备档时落 None（不猜）⇒ ⇒ 「没认出」
        //    与「认出是 CPU」是两件事（neuron 在裸 host 里没有 tracing subscriber
        //    ⇒ 那句日志收不到 ⇒ ⇒ 认不到是常态，不是「走了 CPU」的证据）。
        match (engine_device, value.as_str()) {
            (Some("cuda"), "cuda") => {
                result.accel_effective = Some(true);
            }
            (Some("cuda"), other) => {
                // 引擎在 CUDA 上，但这一格记的不是 device=cuda ⇒ ⇒ 记不得说「这一档生效了」。
                result.accel_effective = Some(false);
                result.accel_fallback_reason = Some(format!(
                    "这一族的设备档是运行时自选（resolve_device 只看 CUDA 能不能开）⇒ ⇒ 引擎实际跑在 CUDA 上，而这一格记的是 device={other}"
                ));
            }
            (Some("cpu"), "cpu") => {
                result.accel_effective = Some(true);
                result.notes.push(
                    "引擎自报 CUDA 不可用 ⇒ 走的是 CPU/F32 腿（这一族在 CPU 上要 ~18 GB 常驻）".to_string(),
                );
            }
            (Some("cpu"), other) => {
                result.accel_effective = Some(false);
                result.accel_fallback_reason = Some(format!(
                    "引擎自报跑在 CPU/F32 上，而这一格记的是 device={other}"
                ));
            }
            (Some(other), _) => {
                // ⚠️ 引擎自报了**别的**设备档（将来出现第三种时走这里）⇒ ⇒ 不猜。
                result.accel_effective = None;
                result.notes.push(format!(
                    "引擎自报的设备档是 {other}，不是这一族认得的 cuda／cpu ⇒ ⇒ 无从判断这一档有没有生效（不猜）"
                ));
            }
            (None, _) => {
                result.accel_effective = None;
                result.notes.push(
                    "引擎没自报设备档（neuron 在裸 host 里没有 tracing subscriber ⇒ 那句日志收不到）⇒ ⇒ 无从判断这一档有没有生效（不猜）".to_string(),
                );
            }
        }
    }

    // ⑪ 正确性判定（**判正确性那一次**；没有正确性任务才退回最后一次）。
    let expect = correctness_task.and_then(|t| t.expect_contains.clone());
    let (judge_text, judge_failed) = match (correctness_text, correctness_ok) {
        (Some(t), Some(ok)) => (Some(t), !ok),
        _ => (
            if last_ok { Some(last_text.clone()) } else { None },
            !last_ok,
        ),
    };
    result.correctness = Some(crate::neuron_android::judge_correctness(
        judge_text.as_deref(),
        expect.as_deref(),
        judge_failed,
    ));

    // ⑫ 证据面：nvidia-smi 的原文（基线 ＋ 负载）。
    if let Some(rec) = evidence.as_ref() {
        let raw = format!(
            "baseline: {}\nload: {}",
            tele.baseline_gpu.raw.trim(),
            tele.load_gpu.raw.trim()
        );
        if let Ok(a) = rec.record(
            EvidenceKind::NvidiaSmi,
            "nvidia-smi（基线 ＋ 负载）",
            Some(&plan.cell_id),
            &raw,
            &crate::neuron_android::utc_now(),
        ) {
            result.evidence_refs.push(a.id);
        }
        // ⚠️ **CPU 忙碌率的出处**（Windows 侧 = GetSystemTimes 的两点快照）。
        if let (Some(b), Some(l)) = (tele.baseline_cpu, tele.load_cpu) {
            let cpu_raw = format!(
                "baseline: idle={} kernel={} user={}\nload: idle={} kernel={} user={}",
                b.idle, b.kernel, b.user, l.idle, l.kernel, l.user
            );
            if let Ok(a) = rec.record(
                EvidenceKind::WindowsSystemTimes,
                "GetSystemTimes（基线 ＋ 负载）",
                Some(&plan.cell_id),
                &cpu_raw,
                &crate::neuron_android::utc_now(),
            ) {
                result.evidence_refs.push(a.id);
            }
        }
    }

    if !last_ok {
        // 跑挂了 ⇒ 「不可用 ＋ 原因」，**不带任何速度读数**。
        //
        // ⚠️ **原因必须说清「为什么挂」**：光一句「请求失败」是**没用的原因**
        //    （⇒ ⇒ 读者只能猜）⇒ ⇒ 把 neuron 那边的日志尾部一起带上
        //    （例如这一族在 CPU 腿上是 `memory allocation of … bytes failed`
        //    ⇒ ⇒ 那才是真原因）。
        let mut detail = last_error.unwrap_or_else(|| "请求失败但没有错误文本".to_string());
        let tail: String = inst
            .logs
            .lock()
            .map(|l| l.concat())
            .unwrap_or_default();
        let snippet: String = tail
            .chars()
            .rev()
            .take(400)
            .collect::<String>()
            .chars()
            .rev()
            .collect();
        if !snippet.trim().is_empty() {
            detail.push_str("｜server log 尾部：");
            detail.push_str(&snippet);
        }
        result.reason = Some(Reason {
            kind: ReasonKind::RequestFailed,
            detail,
        });
        return CellOutcome::Unusable;
    }

    result.notes.push(
        "tok/s 口径：整段窗口（请求发出 → 末个 token）—— 这一族的流式是整块到达 ⇒ 解码窗口测不到".to_string(),
    );
    if result.samples.iter().all(|s| s.completion_tokens.is_none()) {
        result.notes.push(
            "token 数数不出来（usage 空 ＋ tokenizer 读不到／数不出来）⇒ tok/s 未测到".to_string(),
        );
    }
    let _ = prompt_tokens;
    CellOutcome::Usable
}

// ---------------------------------------------------------------------------
// 产出结构化数据
// ---------------------------------------------------------------------------

/// 一轮跑测的结果。
pub struct WindowsBenchResult {
    /// 逐格结果（与逐格遥测一一对应）。
    pub cells: Vec<CellResult>,
    /// 逐格遥测（与 cells 同序）。
    pub telemetry: Vec<WinTelemetry>,
    /// 原始证据清单。
    pub evidence: Vec<crate::neuron_android_data::EvidenceArtifact>,
    /// 整轮级别的备注。
    pub notes: Vec<String>,
    /// 矩阵出处。
    pub matrix_path: String,
    pub matrix_schema: Option<String>,
    pub matrix_generated_at: Option<String>,
    pub matrix_total_cells: usize,
    pub matrix_android_cells: usize,
    /// 套件与提示词。
    pub suite_path: String,
    pub suite_name: String,
    pub correctness_prompt: String,
    pub correctness_expect: Option<String>,
    pub throughput_prompt: String,
}

/// 跑一轮（**只跑 Windows 平台**）。
pub async fn run_windows_bench(opts: &WindowsBenchOptions) -> Result<WindowsBenchResult, String> {
    let matrix = crate::neuron_android::AndroidMatrix::load(&opts.matrix_path)
        .map_err(|e| format!("matrix load failed: {e}"))?;
    let suite_raw = std::fs::read_to_string(&opts.suite_path)
        .map_err(|e| format!("suite load failed: {e}"))?;
    let tasks = crate::neuron_android::tasks_from_suite_json(&suite_raw)?;

    let plan_opts = WinPlanOptions {
        platform: "windows".to_string(),
        only: opts.only.clone(),
        port_base: opts.port_base,
        shard_dir: opts.shard_dir.clone(),
    };
    let plans = plan_cells(&matrix, &plan_opts);

    let mut notes: Vec<String> = Vec::new();
    notes.push(format!("本轮只跑 windows 平台（{} 格）", plans.len()));
    if let Some(dir) = &opts.shard_dir {
        notes.push(format!("分片目录：{}", dir.display()));
    }
    if opts.force_cpu {
        notes.push(
            "强制 CPU 腿（CUDA_VISIBLE_DEVICES=-1 ⇒ resolve_device 开不了 CUDA ⇒ 走 CPU/F32）".to_string(),
        );
    }

    // 证据登记器（建不出来 ⇒ 这一轮没有证据面 ⇒ ⇒ 闸会判红 ⇒ ⇒ 如实报）。
    let evidence = match EvidenceRecorder::new(&opts.out_dir) {
        Ok(r) => Some(Arc::new(r)),
        Err(e) => {
            eprintln!("[evidence] 证据目录建不起来：{e}");
            None
        }
    };

    let mut cells: Vec<CellResult> = Vec::new();
    let mut telemetry: Vec<WinTelemetry> = Vec::new();
    for plan in &plans {
        let Some(matrix_cell) = matrix.cells.iter().find(|c| c.id == plan.cell_id) else {
            continue;
        };
        let (r, t) = run_cell(opts, plan, matrix_cell, &tasks, evidence.clone()).await?;
        cells.push(r);
        telemetry.push(t);
    }

    let evidence_items = evidence.as_ref().map(|r| r.items()).unwrap_or_default();
    let correctness_task = tasks.iter().find(|t| t.kind.as_deref() == Some("correctness"));
    let throughput_task = tasks.iter().find(|t| t.kind.as_deref() == Some("throughput"));
    Ok(WindowsBenchResult {
        cells,
        telemetry,
        evidence: evidence_items,
        notes,
        matrix_path: opts.matrix_path.display().to_string(),
        matrix_schema: matrix.schema.clone(),
        matrix_generated_at: matrix.generated_at.clone(),
        matrix_total_cells: matrix.cells.len(),
        matrix_android_cells: matrix.cells_for_platform("android").len(),
        suite_path: opts.suite_path.display().to_string(),
        suite_name: opts
            .suite_path
            .file_stem()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| "neuron-android-e2e".to_string()),
        correctness_prompt: correctness_task
            .map(|t| t.instruction.clone())
            .unwrap_or_default(),
        correctness_expect: correctness_task.and_then(|t| t.expect_contains.clone()),
        throughput_prompt: throughput_task
            .map(|t| t.instruction.clone())
            .unwrap_or_default(),
    })
}

/// 本机这一轮的 manifest（**遥测口径覆写**：Android 那套是 /proc、dumpsys、
/// kgsl ⇒ ⇒ 本机是 nvidia-smi ＋ Windows 进程计数器 ⇒ ⇒ 口径必须写在数据里）。
pub fn build_manifest(
    run_id: &str,
    opts: &WindowsBenchOptions,
    result: &WindowsBenchResult,
    cells: &[CellRecord],
) -> RunManifest {
    let origins = crate::neuron_android_bridge::RepoOrigins {
        shadow_repo: opts.shadow_repo.clone(),
        neuron_repo: opts.neuron_repo.clone(),
    };
    let shadow_commit = crate::neuron_android_bridge::git_commit(&origins.shadow_repo);
    let neuron_commit = crate::neuron_android_bridge::git_commit(&origins.neuron_repo);
    let mut manifest = RunManifest::new(
        run_id,
        "device",
        &result.suite_name,
        "neuron-android-e2e@1",
        Generation {
            max_tokens: opts.max_tokens,
            temperature: opts.temperature,
            seed: None,
            reps: opts.reps,
            warmup: opts.warmup,
        },
        DeviceInfo {
            serial: host_serial(),
            model: host_model_name(),
            codename: "windows".to_string(),
            soc: "".to_string(),
            android: "".to_string(),
            abi: "x86_64-pc-windows-msvc".to_string(),
            power_state: None,
        },
        RepoSource {
            repo: crate::neuron_android_bridge::canonical_repo_path(&origins.shadow_repo),
            commit: shadow_commit.0,
            dirty: Some(shadow_commit.1),
        },
        RepoSource {
            repo: crate::neuron_android_bridge::canonical_repo_path(&origins.neuron_repo),
            commit: neuron_commit.0,
            dirty: Some(neuron_commit.1),
        },
        MatrixSource {
            path: result.matrix_path.clone(),
            schema: result.matrix_schema.clone(),
            generated_at: result.matrix_generated_at.clone(),
            total_cells: result.matrix_total_cells,
            android_cells: result.matrix_android_cells,
        },
    );
    // ⚠️ **遥测口径覆写**：RunManifest::new 里写死的是 Android 那套
    //    （/proc/stat、kgsl gpubusy、dumpsys gpu、/proc/<pid>/status）⇒ ⇒
    //    本机那套全不对 ⇒ ⇒ 覆写（文档页按这一栏显示口径）。
    manifest.telemetry_config = TelemetryConfig {
        cpu_source: "Windows GetSystemTimes（系统级 CPU 时间；基线→负载窗口平均）".to_string(),
        gpu_source: "nvidia-smi --query-gpu=utilization.gpu".to_string(),
        memory_source:
            "Windows 进程计数器（K32GetProcessMemoryInfo 的 WorkingSetSize / PeakWorkingSetSize）"
                .to_string(),
        vram_source: "nvidia-smi --query-gpu=memory.used 的前后差（整卡差值，非 per-proc）"
            .to_string(),
        power_source: "nvidia-smi --query-gpu=power.draw".to_string(),
    };
    manifest.prompts.insert(
        "correctness".to_string(),
        Prompt {
            id: "correctness".to_string(),
            text: result.correctness_prompt.clone(),
            expect_contains: result.correctness_expect.clone(),
        },
    );
    manifest.prompts.insert(
        "throughput".to_string(),
        Prompt {
            id: "throughput".to_string(),
            text: result.throughput_prompt.clone(),
            expect_contains: None,
        },
    );
    manifest.evidence = result.evidence.clone();
    manifest.limitations = result.notes.clone();
    manifest.recount(cells);
    manifest.cell_ids = cells.iter().map(|c| c.cell_id.clone()).collect();
    manifest
}

/// 本机序列号（拿不到就落一个说明性的串 ⇒ 不留空）。
fn host_serial() -> String {
    std::env::var("COMPUTERNAME").unwrap_or_else(|_| "windows-host".to_string())
}

/// 本机型号（拿不到就落空串 ⇒ schema 只要求是字符串）。
fn host_model_name() -> String {
    std::env::var("COMPUTERNAME").unwrap_or_default()
}

// ---------------------------------------------------------------------------
// cells.jsonl 那一行（Windows 口径）
// ---------------------------------------------------------------------------

/// 把一格的结果 ⇒ 结构化记录（**Windows 口径**）。
///
/// ⚠️ **为什么不复用 `neuron_android_bridge::to_cell_record`**：那一份把
///    platform **硬编码成 "android"** ⇒ ⇒ Windows 的行会自称 android
///    ⇒ ⇒ 报告闸按平台过滤时会把 Windows 的行算进 Android ⇒ ⇒ **口径全错**。
pub fn to_cell_record(
    run_id: &str,
    result: &CellResult,
    matrix_cell: Option<&MatrixCell>,
    telemetry: Option<&WinTelemetry>,
    measured_at: &str,
) -> CellRecord {
    let availability = match result.outcome {
        // ⚠️ **UsableButWrongResult 仍是「可用」**（与 Android 侧同款）：跑通了、
        //    只是答案不对 ⇒ ⇒ 那不是「不可用」⇒ ⇒ 读数照样算数。
        CellOutcome::Usable | CellOutcome::UsableButWrongResult => Availability::Available,
        CellOutcome::Partial => Availability::Partial,
        _ => Availability::Unavailable,
    };
    let mut cell = CellRecord {
        schema_version: crate::neuron_android_data::DATA_SCHEMA_VERSION.to_string(),
        run_id: run_id.to_string(),
        cell_id: result.cell_id.clone(),
        matrix_cell_id: matrix_cell.map(|c| c.id.clone()),
        // ⚠️ 权重件身份：**宿主那一份**扫出来（逐文件 sha256 ＋ 字节数）⇒ ⇒
        //    扫不到就落 None（⇒ cell id 的权重段是 unknown ⇒ ⇒ 不编）。
        weight_id: result.weight.as_ref().map(|w| w.short_id()),
        platform: "windows".to_string(),
        model: result.model.clone(),
        capability: result.capability.clone(),
        backend: result.backend.clone(),
        accel: result.accel.clone(),
        channel: matrix_cell.and_then(|c| c.channel.clone()),
        backend_family: matrix_cell.and_then(|c| c.backend_family.clone()),
        accel_kind: matrix_cell.and_then(|c| c.accel_kind.clone()),
        accel_env: result.accel_env.clone(),
        // ⚠️ 矩阵格里**没有** quantization / dtype 这两栏 ⇒ ⇒ 不编 ⇒ ⇒ 落 None。
        quantization: None,
        dtype: None,
        availability,
        reason: result.reason.as_ref().map(|r| r.detail.clone()).or_else(|| {
            match availability {
                Availability::Available => None,
                _ => Some("没跑起来（执行层没给出原因）".to_string()),
            }
        }),
        reason_kind: result.reason.as_ref().map(|r| r.kind.name().to_string()),
        measured_at: measured_at.to_string(),
        measurement: None,
        correctness: None,
        pin_readback: None,
        weight: result.weight.clone(),
        accel_effective: result.accel_effective,
        accel_fallback_reason: result.accel_fallback_reason.clone(),
        backend_effective: None,
        backend_fallback_reason: None,
        baseline: None,
        load: None,
        power_state: None,
        matrix_status: result.matrix_status.clone(),
        matrix_status_reason: result.matrix_status_reason.clone(),
        sources: matrix_cell.map(|c| c.source.to_vec()).unwrap_or_default(),
        notes: result.notes.clone(),
        evidence_refs: result.evidence_refs.clone(),
    };
    // 读数：只有真跑出来的那一格才有（不可用的格整块是 None）。
    cell.measurement = build_measurement(result, telemetry);
    if let Some(c) = &result.correctness {
        cell.correctness = Some(DataCorrectness {
            verdict: c.verdict.name().to_string(),
            detail: c.detail.clone(),
            expect_contains: c.expect_contains.clone(),
            excerpt: c.text.clone(),
        });
    }
    if let Some(p) = &result.pin_readback {
        // ⚠️ **「一不一致」是我们算的**：/v1/test/pin 读回的是**被钉住的值**，它自己
        //    **不报**一不一致 ⇒ ⇒ 从读回面里翻一个不存在的字段 ⇒ ⇒ 永远读到
        //    false（假读数）⇒ ⇒ 这里用执行层那份比对结果（同一份原始 JSON）。
        let dispatch = matrix_cell
            .and_then(|c| c.neuron_dispatch.clone())
            .unwrap_or_else(|| result.backend.clone());
        let (agrees, why) = pin_agrees(Some(p), &result.capability, &dispatch);
        cell.pin_readback = Some(DataPinReadback {
            backend_pins: pin_map(p, "backend_pins"),
            accel_pins: pin_map(p, "accel_pins"),
            agrees,
            why,
        });
    }
    cell
}

/// pin 读回里的一个字典（backend_pins / accel_pins）。
fn pin_map(pin: &serde_json::Value, key: &str) -> BTreeMap<String, String> {
    pin.get(key)
        .and_then(|m| m.as_object())
        .map(|o| {
            o.iter()
                .filter_map(|(k, v)| v.as_str().map(|s| (k.clone(), s.to_string())))
                .collect()
        })
        .unwrap_or_default()
}

/// 一格的读数（**从逐次样本现算** ⇒ 不许手填）。
fn build_measurement(result: &CellResult, tele: Option<&WinTelemetry>) -> Option<Measurement> {
    let mut ttft: Vec<f64> = Vec::new();
    let mut tps: Vec<f64> = Vec::new();
    let mut total: Vec<f64> = Vec::new();
    let mut ct: Vec<f64> = Vec::new();
    let mut reps: Vec<serde_json::Value> = Vec::new();
    for s in &result.samples {
        if !s.ok {
            continue;
        }
        if let Some(v) = s.ttft_ms {
            ttft.push(v as f64);
        }
        if let Some(v) = s.tokens_per_s {
            tps.push(v);
        }
        total.push(s.total_ms as f64);
        if let Some(v) = s.completion_tokens {
            ct.push(v as f64);
        }
        reps.push(serde_json::json!({
            "task_id": s.task_id,
            "ok": s.ok,
            "ttft_ms": s.ttft_ms,
            "total_ms": s.total_ms,
            "completion_tokens": s.completion_tokens,
            "tokens_per_s": s.tokens_per_s,
            "tokens_per_s_window": s.tokens_per_s_window,
            "error": s.error,
            "answer_excerpt": s
                .answer
                .as_ref()
                .map(|a| a.chars().take(200).collect::<String>()),
        }));
    }
    if reps.is_empty() {
        return None;
    }
    let mut unmeasured: Vec<String> = Vec::new();
    if tps.is_empty() {
        unmeasured.push(
            "tok/s：这一族的 usage 是空的 ⇒ token 数要自己数 ⇒ 数不出来 ⇒ 未测到".to_string(),
        );
    }
    let vram = tele.and_then(|t| vram_delta_bytes(&t.baseline_gpu, &t.load_gpu));
    let power = tele.and_then(|t| t.load_gpu.power_watts);
    Some(Measurement {
        ttft_ms_median: median(&ttft),
        ttft_ms_samples: ttft.clone(),
        tokens_per_s_median: median(&tps),
        tokens_per_s_samples: tps.clone(),
        decode_ms_median: median(&total),
        total_ms_median: median(&total),
        prompt_tokens_median: None,
        completion_tokens_median: median(&ct),
        tokens_per_s_window: Some(SPEED_WINDOW_END_TO_END.to_string()),
        reps,
        rss_bytes: tele.and_then(|t| t.load_mem.as_ref().map(|m| m.rss_bytes)),
        peak_rss_bytes: tele.and_then(|t| t.load_mem.as_ref().map(|m| m.peak_rss_bytes)),
        baseline_rss_bytes: tele.and_then(|t| t.baseline_mem.as_ref().map(|m| m.rss_bytes)),
        vram_bytes: vram,
        vram_measured: vram.is_some(),
        vram_reason: Some(
            "整卡已用显存之差（nvidia-smi memory.used 的前后差）—— Windows WDDM 下 per-proc 显存不可得 ⇒ 这不是进程独占值"
                .to_string(),
        ),
        cpu_busy_percent: tele.and_then(|t| match (t.baseline_cpu, t.load_cpu) {
            (Some(b), Some(l)) => system_cpu_busy_percent(&b, &l),
            _ => None,
        }),
        gpu_busy_percent: tele.and_then(|t| t.load_gpu.busy_percent),
        power_watts: power,
        power_measured: power.is_some(),
        power_reason: if power.is_some() {
            None
        } else {
            Some("nvidia-smi 没报 power.draw".to_string())
        },
        unmeasured,
    })
}

// -----------------------------------------------------------------------------
// 单测（槽位选择 —— 挑错槽位就会记成另一份权重件的身份 ⇒ ⇒ 假红）
// -----------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp_root(tag: &str) -> PathBuf {
        let mut p = std::env::temp_dir();
        p.push(format!("neuron-bench-weight-dir-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&p);
        std::fs::create_dir_all(&p).expect("temp dir");
        p
    }

    #[test]
    fn the_slot_follows_the_backend_not_the_model_id() {
        let root = tmp_root("slot");
        // 同一个模型 id 在两个槽位下都有（本机实测就是这样）⇒ ⇒ 槽位按后端挑。
        for slot in ["llm", "llamacpp"] {
            std::fs::create_dir_all(root.join(slot).join("qwen2.5-0.5b-q4_k_m")).unwrap();
        }
        let llama = locate_weight_dir(&root, None, "qwen2.5-0.5b-q4_k_m", "llamacpp").unwrap();
        assert_eq!(llama, root.join("llamacpp").join("qwen2.5-0.5b-q4_k_m"));
        let candle = locate_weight_dir(&root, None, "qwen2.5-0.5b-q4_k_m", "candle").unwrap();
        assert_eq!(candle, root.join("llm").join("qwen2.5-0.5b-q4_k_m"));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn the_shard_dir_only_takes_its_own_family() {
        let root = tmp_root("shard");
        let shard = root.join("mage-vl");
        std::fs::create_dir_all(&shard).unwrap();
        // 同名族（microsoft/Mage-VL ↔ mage-vl）⇒ ⇒ 分片目录就是它的家。
        let hit = locate_weight_dir(&root, Some(&shard), "microsoft/Mage-VL", "candle").unwrap();
        assert_eq!(hit, shard);
        // 别族 ⇒ ⇒ 不许拿分片目录顶替（那是**别族**的权重 ⇒ ⇒ 假读数）。
        assert!(locate_weight_dir(&root, Some(&shard), "qwen2.5-0.5b", "candle").is_none());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn a_model_that_is_not_staged_yields_nothing() {
        let root = tmp_root("missing");
        assert!(locate_weight_dir(&root, None, "qwen2.5-0.5b", "candle").is_none());
        let _ = std::fs::remove_dir_all(&root);
    }
}

