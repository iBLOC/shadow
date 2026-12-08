//! neuron × Android 真机矩阵 benchmark ——「模型 × 后端 × 加速开关」在真机上的读数。
//!
//! ⚠️ 这一刀的三条口径（缺一条整份报告就没意义）：
//!
//! 1. **后端＝neuron 自己暴露的后端**（矩阵 cell 的 `backend`）。宿主**不许**直接调
//!    QNN / SNPE / MNN / LiteRT ⇒ 所有读数都经由 neuron 的 HTTP 面
//!    （`/v1/chat/completions`、`/v1/test/pin` …），宿主只负责把矩阵跑起来。
//! 2. **加速开关＝neuron 的环境变量**（矩阵 cell 的 `accel_env`）。但**光设 env 不算数**
//!    ⇒ 这一刀走 neuron's **测试 pin**（`NEURON_TEST_BACKEND` / `NEURON_TEST_ACCEL`，
//!    压过生产开关），并用 `GET /v1/test/pin` **读回**确认「真的钉住了」。
//! 3. **不修饰数字**：测不到就写「未测到 + 原因」（例如设备 fuel-gauge 没有
//!    `current_now` ⇒ 功耗栏写「未测到」），**禁止估算**，**禁止用内存数字冒充显存**
//!    （系统 RSS 与 `dumpsys gpu` 的显存分列两个字段）。
//!
//! ⚠️ **加速档会静默回落**：neuron 的 candle 腿 `DeviceSelection::Vulkan => Ok(Device::Cpu)`
//!    （`neuron/src/llm/candle_runtime.rs:548`，**连日志都没有**）⇒ ⇒ 「device=vulkan」
//!    那一格在 Android 上跑的是 CPU ⇒ ⇒ 本模块用一张**逐条钉在源码上**的回落表
//!    （[`ACCEL_FALLBACK`]）把这种格标成「加速档不成立（回落 CPU）」，
//!    **不许**拿 CPU 的读数冒充 Vulkan 读数。
//!
//! ⚠️ **流式面不发 usage** ⇒ ⇒ token 数另取（非流式那次给的权威 `usage.completion_tokens`）。
//!
//! 模块分层：
//!
//! * **纯函数层**（可单测，不碰设备）：矩阵解析、遥测文本解析、计划展开、pin 读回比对、
//!   回落表、报告渲染。
//! * **执行层**（碰设备）：adb 推权重 → 每格起一个 neuron 实例 → `adb forward` →
//!   打端点 → 收遥测 → 收摊。
//!
//! **基准机不写死**：这台折叠屏走 WiFi adb（mDNS）⇒ adb 守护进程一重启，序列号就变成
//! 带「(2)」后缀的另一个串 ⇒ ⇒ 序列号按「解析顺序：显式指定 ＞ 矩阵里记的 ＞
//! 按机型（`model:` / `device:`）在 `adb devices -l` 里回退匹配」取，且 **mDNS 的序列号
//! 里带空格** ⇒ ⇒ 按「 device 」之前的**整段**解析，绝不按空白切。

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use crate::neuron_android_data::EvidenceArtifact;
use crate::neuron_android_evidence::{EvidenceKind, EvidenceRecorder};

// ---------------------------------------------------------------------------
// 矩阵（benchmark/suites/neuron-android-matrix.json）—— 只读输入
// ---------------------------------------------------------------------------

/// 矩阵里的一个加速开关定义。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AccelSwitch {
    /// 开关名（`device` / `dtype` / `isq` / `flash-attn`）。
    pub knob: String,
    /// 该开关在 neuron 侧的环境变量形式（`NEURON_DEVICE=cpu`）。
    pub env: String,
    /// 类别（`off` / `on` / `precision`）。
    #[serde(default)]
    pub kind: Option<String>,
    /// 人话标签。
    #[serde(default)]
    pub label: Option<String>,
    /// 备注。
    #[serde(default)]
    pub note: Option<String>,
    /// 该档在 Android 上是否可用（`false` ⇒ 这一档不可用，不是「没测」）。
    #[serde(default)]
    pub android_available: Option<bool>,
    /// 不可用的原因（进报告的不可用清单）。
    #[serde(default)]
    pub android_reason: Option<String>,
    /// 来源。
    #[serde(default)]
    pub source: SourceList,
}

/// 矩阵里的一个后端定义。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MatrixBackend {
    pub id: String,
    #[serde(default)]
    pub family: Option<String>,
    #[serde(default)]
    pub label: Option<String>,
    #[serde(default)]
    pub accel_switches: Vec<String>,
    #[serde(default)]
    pub neuron_features: Vec<String>,
    #[serde(default)]
    pub android_note: Option<String>,
    #[serde(default)]
    pub source: SourceList,
}

/// **来源串**：矩阵里同一字段有两种写法（单个字符串 / 字符串数组）⇒ ⇒ 两种都收。
///
/// ⚠️ 矩阵是**别的会话生成的**（~scripts/gen-neuron-android-matrix.mjs~）⇒ ⇒ 它的
/// 字段形状会变 ⇒ ⇒ 这里不写死形状，避免矩阵一改就整份 bench 读不进去。
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(untagged)]
pub enum SourceList {
    /// 单个来源串。
    One(String),
    /// 来源串数组。
    Many(Vec<String>),
}

impl SourceList {
    /// 摊平成数组（永远拿得到 Vec）。
    pub fn to_vec(&self) -> Vec<String> {
        match self {
            SourceList::One(s) => vec![s.clone()],
            SourceList::Many(v) => v.clone(),
        }
    }
}

impl Default for SourceList {
    fn default() -> Self {
        SourceList::Many(Vec::new())
    }
}

/// 矩阵里的一个模型定义。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MatrixModel {
    pub id: String,
    #[serde(default)]
    pub capability: Option<String>,
    #[serde(default)]
    pub engine_impl: Option<String>,
    #[serde(default)]
    pub families: Vec<String>,
    /// 来源（矩阵里这一项是**单个字符串**）。
    #[serde(default)]
    pub source: SourceList,
}

/// 基准机（矩阵 `device` 段）。
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct MatrixDevice {
    #[serde(default)]
    pub serial: String,
    #[serde(default)]
    pub model: String,
    #[serde(default)]
    pub codename: String,
    #[serde(default)]
    pub soc: String,
    #[serde(default)]
    pub android: String,
    #[serde(default)]
    pub abi: String,
    #[serde(default)]
    pub accel_libraries: Vec<String>,
    #[serde(default)]
    pub notes: Vec<String>,
}

/// 矩阵里一格（一个「模型 × 后端 × 加速开关」组合）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MatrixCell {
    /// 全局唯一的格 id，形如 `android:mobile-android:qwen2.5-0.5b@candle/device=cpu`。
    pub id: String,
    /// 平台（`android` / `windows` …）。本能力只跑 `android`。
    pub platform: String,
    /// 渠道（`mobile-android` …）—— 决定这个组合在不在渠道里。
    #[serde(default)]
    pub channel: Option<String>,
    /// 渠道声明的 GPU 后端（Windows 侧才有值；Android 侧为 `null`）。
    #[serde(default)]
    pub channel_gpu_backend: Option<String>,
    /// 模型 id（可能带斜杠，如 `Qwen/Qwen3-0.6B` ⇒ 设备上是多级目录）。
    pub model: String,
    /// 能力（`llm` / `asr` / `tts` / `embedding` / `rerank` / `vision` …）。
    pub capability: String,
    /// **neuron 暴露的后端**（本能力矩阵里的 `backend` 维度）。
    pub backend: String,
    /// 后端家族（`neuron-rust` …）。
    #[serde(default)]
    pub backend_family: Option<String>,
    /// 加速档（`device=cpu` / `dtype=bf16` / `isq=q4_0` …）。
    pub accel: String,
    /// 加速档的类别（`off` / `on` / `precision`）。
    #[serde(default)]
    pub accel_kind: Option<String>,
    /// 加速开关对应的 **neuron 环境变量**（例如 `NEURON_DEVICE=cpu`）。
    #[serde(default)]
    pub accel_env: Option<String>,
    /// 能力槽的运行时开关 env 名（`NEURON_LLM_RUNTIME` …）。
    #[serde(default)]
    pub runtime_env: Option<String>,
    /// neuron 侧引擎实现名（`candle` / `mistralrs` / `burn` …）。
    #[serde(default)]
    pub neuron_engine_impl: Option<String>,
    /// 这一格要钉的 neuron **分派目标**（`NEURON_TEST_BACKEND=<能力槽>=<值>`）。
    ///
    /// ⚠️ 通常 == `backend`；但「**模型族实现变体**」那一格**不是**（例如 Mage-VL：
    /// 后端轴是 `candle`，实现是 `mage_vl`）⇒ ⇒ 钉成 `candle` 会跑到**通用 candle 腿**
    /// ⇒ ⇒ 那一格的读数是**别条腿的** ⇒ ⇒ **假读数**。
    #[serde(default)]
    pub neuron_dispatch: Option<String>,
    /// 生成器给的预判状态（`needs-device-weights` / `not-in-channel` / …）。
    #[serde(default)]
    pub status: Option<String>,
    /// 生成器给的状态理由（中文，直接进报告）。
    #[serde(default)]
    pub status_reason: Option<String>,
    /// 该格的来源（neuron 源码坐标）。
    #[serde(default)]
    pub source: SourceList,
    /// **该格私有的环境变量**（例如实验档 `NEURON_SCHEDULER_BUDGET_MB=13000`）。
    ///
    /// ⚠️ 这是矩阵的**实验档**面：同一个「模型 × 后端 × 加速档」可以有多份，
    ///    靠这一段环境变量区分 ⇒ ⇒ **必须**带进执行层，否则那些实验档跑不起来
    ///    （或者更糟：跑起来了但跑的是**另一档**，读数张冠李戴）。
    #[serde(default)]
    pub env: BTreeMap<String, String>,
}

/// 整份矩阵。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AndroidMatrix {
    #[serde(default)]
    pub schema: Option<String>,
    #[serde(default)]
    pub generated_at: Option<String>,
    #[serde(default)]
    pub generator: Option<String>,
    #[serde(default)]
    pub neuron_dir: Option<String>,
    #[serde(default)]
    pub device: MatrixDevice,
    #[serde(default)]
    pub models: Vec<MatrixModel>,
    #[serde(default)]
    pub backends: Vec<MatrixBackend>,
    /// 加速开关表：键是档名（`device=cpu`…）。
    #[serde(default)]
    pub accel_switches: BTreeMap<String, AccelSwitch>,
    #[serde(default)]
    pub cells: Vec<MatrixCell>,
    /// 其余统计段原样保留（`stats` / `platforms` / `channels` …）。
    #[serde(default)]
    pub stats: serde_json::Value,
}

impl AndroidMatrix {
    /// 从 JSON 文本解析矩阵。
    pub fn parse(json: &str) -> Result<Self, serde_json::Error> {
        serde_json::from_str(json)
    }

    /// 从文件读矩阵。
    pub fn load(path: &Path) -> std::io::Result<Self> {
        let raw = std::fs::read_to_string(path)?;
        serde_json::from_str(&raw).map_err(|e| {
            std::io::Error::new(
                std::io::ErrorKind::InvalidData,
                format!("matrix {} is not valid JSON: {e}", path.display()),
            )
        })
    }

    /// 某平台的所有格。
    pub fn cells_for_platform(&self, platform: &str) -> Vec<&MatrixCell> {
        self.cells.iter().filter(|c| c.platform == platform).collect()
    }
}

// ---------------------------------------------------------------------------
// 遥测（设备真读数；解析是纯函数 ⇒ 可单测）
// ---------------------------------------------------------------------------

/// `/proc/stat` 首行的 CPU 累计时间（单位：tick）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct CpuTimes {
    pub user: u64,
    pub nice: u64,
    pub system: u64,
    pub idle: u64,
    pub iowait: u64,
    pub irq: u64,
    pub softirq: u64,
    pub steal: u64,
}

impl CpuTimes {
    /// 忙碌时间（total 减去 idle 与 iowait）。
    pub fn busy(&self) -> u64 {
        let total = self.total();
        total.saturating_sub(self.idle).saturating_sub(self.iowait)
    }

    /// 总时间。
    pub fn total(&self) -> u64 {
        self.user
            + self.nice
            + self.system
            + self.idle
            + self.iowait
            + self.irq
            + self.softirq
            + self.steal
    }
}

/// 解析 `/proc/stat` 的第一行 `cpu`。
///
/// 返回 `None` ⇒ 读不到或格式不认识（**不编造**）。
pub fn parse_proc_stat(raw: &str) -> Option<CpuTimes> {
    let line = raw.lines().next()?;
    let mut it = line.split_whitespace();
    if it.next()? != "cpu" {
        return None;
    }
    let mut nums = [0u64; 8];
    for slot in nums.iter_mut() {
        *slot = it.next()?.parse::<u64>().ok()?;
    }
    Some(CpuTimes {
        user: nums[0],
        nice: nums[1],
        system: nums[2],
        idle: nums[3],
        iowait: nums[4],
        irq: nums[5],
        softirq: nums[6],
        steal: nums[7],
    })
}

/// 两份 `/proc/stat` 快照之间的 CPU 忙碌率（0..100）。
///
/// 快照不可比（tick 回退）⇒ `None`。
pub fn cpu_busy_percent(before: &CpuTimes, after: &CpuTimes) -> Option<f64> {
    let dt = after.total().checked_sub(before.total())?;
    if dt == 0 {
        return None;
    }
    let db = after.busy().checked_sub(before.busy())?;
    Some((db as f64 / dt as f64) * 100.0)
}

/// 解析 GPU 忙碌率（`/sys/class/kgsl/kgsl-3d0/gpu_busy_percentage`，形如 `0 %`）。
pub fn parse_gpu_busy_percent(raw: &str) -> Option<f64> {
    let head = raw.split_whitespace().next()?;
    let num = head.trim_end_matches('%');
    if num.is_empty() {
        return None;
    }
    num.parse::<f64>().ok()
}

/// 解析 `dumpsys gpu` 里的显存快照 ⇒ `(全局总量字节, **本进程**占用字节)`。
///
/// ⚠️ **必须按 pid 精确匹配**：`dumpsys gpu` 的快照里有**几十个别的进程**
/// ⇒ ⇒ 「取最后一行 `Proc … total:`」会把**别的应用的显存**算到自己头上。
/// 真机实测（2026-12-07）：neuron 进程**根本不在**那个列表里（那一格跑的是 CPU）
/// ⇒ ⇒ 旧写法却读出了 43 MB —— **那是别人的显存**。⇒ ⇒ 这一格必须按 pid 挑。
///
/// 读不到的项一律 `None`（不拿别的数字顶上）。
pub fn parse_gpu_mem(raw: &str, pid: Option<u32>) -> (Option<u64>, Option<u64>) {
    let mut global = None;
    let mut proc = None;
    for line in raw.lines() {
        let t = line.trim();
        if let Some(rest) = t.strip_prefix("Global total:") {
            global = rest.trim().parse::<u64>().ok();
        } else if let Some(rest) = t.strip_prefix("Proc ") {
            let Some(pid) = pid else { continue };
            let head = rest.split_whitespace().next().unwrap_or("");
            if head.parse::<u32>().ok() != Some(pid) {
                continue;
            }
            if let Some((_, tail)) = rest.split_once(" total:") {
                proc = tail.trim().parse::<u64>().ok();
            }
        }
    }
    (global, proc)
}

/// `dumpsys battery` 的可读字段。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct BatteryInfo {
    /// 电量百分比（`level: 79`）。
    pub level_percent: Option<i64>,
    /// 电池温度，**0.1℃ 单位**（`temperature: 312` ⇒ 31.2℃）。
    pub temperature_deci_c: Option<i64>,
    /// 端电压毫伏（`voltage: 4255`）。
    pub voltage_mv: Option<i64>,
    /// `AC powered: true/false`。
    pub ac_powered: Option<bool>,
    /// `USB powered: true/false`。
    pub usb_powered: Option<bool>,
    /// `status: 4`。
    pub status: Option<i64>,
}

/// 解析 `dumpsys battery`。
pub fn parse_battery(raw: &str) -> BatteryInfo {
    let mut info = BatteryInfo::default();
    for line in raw.lines() {
        let t = line.trim();
        let Some((k, v)) = t.split_once(':') else {
            continue;
        };
        let v = v.trim();
        match k {
            "level" => info.level_percent = v.parse::<i64>().ok(),
            "temperature" => info.temperature_deci_c = v.parse::<i64>().ok(),
            "voltage" => info.voltage_mv = v.parse::<i64>().ok(),
            "status" => info.status = v.parse::<i64>().ok(),
            "AC powered" => info.ac_powered = v.parse::<bool>().ok(),
            "USB powered" => info.usb_powered = v.parse::<bool>().ok(),
            _ => {}
        }
    }
    info
}

/// 解析 `/sys/class/power_supply/*/current_now`（微安）。读不到 ⇒ `None`。
pub fn parse_current_ua(raw: &str) -> Option<i64> {
    raw.trim().parse::<i64>().ok()
}

/// 解析 `/sys/class/thermal/thermal_zone*/temp`（毫℃）⇒ **最高热区**。
///
/// ⚠️ 真机上**有些 zone 读出负值**（实测有 `-273000` ⇒ 那个 zone 没接热敏电阻）
/// ⇒ ⇒ 负值与 0 一律跳过（否则「最高」会被这些无效读数带偏）。
///
/// 读不到 ⇒ `None`（不编）。
pub fn parse_thermal_mc(raw: &str) -> Option<i64> {
    let mut best: Option<i64> = None;
    for line in raw.lines() {
        if let Ok(v) = line.trim().parse::<i64>()
            && v > 0
        {
            best = Some(match best {
                Some(b) if b >= v => b,
                _ => v,
            });
        }
    }
    best
}

/// 把「热区 stdout + 读失败的 stderr 行数」折成 `(最高温毫℃, 未测到/说明)`。
///
/// ⚠️ **为什么单独抽一个纯函数**：热区这一格踩过两次坑
/// ❶ 只读 zone0 ⇒ 把**电池热区**当成芯片温度；
/// ❷ 按退出码丢 stdout ⇒ 设备上 7 个 zone 读不了（`cat` 非 0 退出）
/// ⇒ ⇒ **已经读到的 90 多个读数被整段扔掉** ⇒ ⇒ 温度变成「未测到」，而设备其实读得到。
/// ⇒ ⇒ 这里把「读到多少、失败多少」都写进说明，**不修饰数字**。
///
/// 返回：`(最高温毫℃, 说明)`；说明 `None` 表示**全部读到了、没有需要交代的事**。
pub fn summarize_thermal(stdout: &str, failed_zones: usize) -> (Option<i64>, Option<String>) {
    let max = parse_thermal_mc(stdout);
    let note = match (max, failed_zones) {
        (None, _) => Some("热区温度：未测到 —— /sys/class/thermal 下没有读到任何可用读数".to_string()),
        (Some(_), 0) => None,
        (Some(_), n) => Some(format!(
            "热区温度：{n} 个 zone 读不了（设备侧报 Invalid argument）⇒ 最高温取自**读得到的那部分** zone"
        )),
    };
    (max, note)
}

/// 解析 `/proc/<pid>/status` ⇒ `(VmRSS kB, VmHWM kB)`。
///
/// ⚠️ 这是**系统内存驻留**，不是显存 —— 报告里两个字段分开写，不许混。
pub fn parse_proc_status_mem(raw: &str) -> (Option<u64>, Option<u64>) {
    let mut rss = None;
    let mut hwm = None;
    for line in raw.lines() {
        let t = line.trim();
        if let Some(v) = t.strip_prefix("VmRSS:") {
            rss = v.split_whitespace().next().and_then(|n| n.parse::<u64>().ok());
        } else if let Some(v) = t.strip_prefix("VmHWM:") {
            hwm = v.split_whitespace().next().and_then(|n| n.parse::<u64>().ok());
        }
    }
    (rss, hwm)
}

/// 解析 kgsl 的 `gpubusy`（两列：忙时间 / 总时间）⇒ 该区间内的忙碌占比（%）。
///
/// ⚠️ **为什么不能只读一次**：这文件给的是**最近一个采样区间**的计数
/// ⇒ ⇒ 跑完之后再读，GPU 已经空闲 ⇒ ⇒ 读成 0 ⇒ ⇒ 一个真在 GPU 上跑的格会显示
/// 「GPU 忙碌率 0」⇒ ⇒ 那就是**假读数**（v10 实测：Vulkan 档 gpu_busy_percent＝0，
/// 而设备侧 1 秒轮询在负载窗口里读到 907965/1030697 ⇒ ≈ 88%）。
pub fn parse_gpu_busy_ratio(raw: &str) -> Option<f64> {
    let mut it = raw.split_whitespace();
    let busy: u64 = it.next()?.parse().ok()?;
    let total: u64 = it.next()?.parse().ok()?;
    if total == 0 {
        return None;
    }
    Some((busy as f64 / total as f64) * 100.0)
}

/// 一次遥测采样的可读字段（每个都可能缺 —— 缺就是「未测到」）。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct DeviceTelemetry {
    /// neuron 进程 pid（`pidof neuron_server`）。
    pub pid: Option<u32>,
    /// GPU 忙碌率（0..100，来自 `gpu_busy_percentage`）。
    pub gpu_busy_percent: Option<f64>,
    /// `gpubusy` 的原始读数（内核给的两列数，不解释）。
    pub gpu_busy_raw: Option<String>,
    /// GPU 显存全局总量（字节，`dumpsys gpu`）。
    pub gpu_mem_global_bytes: Option<u64>,
    /// GPU 显存本进程占用（字节，`dumpsys gpu`；进程不在列表里 ⇒ 该进程 GPU 内存＝0）。
    pub gpu_mem_proc_bytes: Option<u64>,
    /// 该进程**在不在** `dumpsys gpu` 的 Proc 列表里（不在 ⇒ 显存 0 是实测的 0）。
    pub gpu_mem_proc_listed: bool,
    /// CPU 忙碌率（0..100，两次 `/proc/stat` 快照之差）。
    pub cpu_busy_percent: Option<f64>,
    /// 电量百分比。
    pub battery_level_percent: Option<i64>,
    /// 电池温度（0.1℃）。
    pub battery_temperature_deci_c: Option<i64>,
    /// 电池端电压（毫伏）。
    pub battery_voltage_mv: Option<i64>,
    /// 充电来源：AC。
    pub battery_ac_powered: Option<bool>,
    /// 充电来源：USB。
    pub battery_usb_powered: Option<bool>,
    /// 最高热区温度（毫℃，所有 zone 取最大；负值 zone 跳过）。
    pub thermal_zone_mc: Option<i64>,
    /// 瞬时电流（微安）—— 本机读不到 ⇒ `None`。
    pub current_ua: Option<i64>,
    /// neuron 进程常驻内存（kB，**系统内存不是显存**）。
    pub proc_rss_kb: Option<u64>,
    /// neuron 进程峰值内存（kB）。
    pub proc_hwm_kb: Option<u64>,
    /// 设备上其它进程的 CPU 负载（背景噪声基线）。
    pub other_process_load: Vec<OtherProcessLoad>,
    /// 本次**没测到**的项 + 原因（进报告，不许留白）。
    pub unmeasured: Vec<String>,
}

/// 设备上另一个进程的 CPU 负载（横向比较只在同一供电/负载状态下成立）。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct OtherProcessLoad {
    pub name: String,
    pub cpu_pct: f64,
}

/// 解析 `dumpsys cpuinfo` 头部若干行 ⇒ 其它进程的 CPU 负载。
///
/// ⚠️ **真实行格式**（真机实测）：
/// `  115% 29495/neuron_server: 35% user + 79% kernel / faults: 150650630 minor`
/// ⇒ ⇒ 是「百分比 + 空格 + PID/进程名: 说明」，**斜杠分隔**（不是空格分隔）
/// ⇒ ⇒ 且进程名后面还跟着冒号 ⇒ ⇒ 解析必须按这两个符号切，不能按空白切。
pub fn parse_other_process_load(raw: &str) -> Vec<OtherProcessLoad> {
    let mut out = Vec::new();
    for line in raw.lines() {
        let t = line.trim();
        // 跳过表头（Load: / CPU usage from …）。
        if !t.starts_with(|c: char| c.is_ascii_digit()) {
            continue;
        }
        let Some((pct_str, rest)) = t.split_once('%') else {
            continue;
        };
        let Ok(pct) = pct_str.trim().parse::<f64>() else {
            continue;
        };
        // `29495/neuron_server: 35% user + 79% kernel / faults: N minor`
        // ⇒ 取 `%` 后的**第一段**（`29495/neuron_server:`），在它内部按**第一个**
        // 斜杠切（斜杠前是 pid，斜杠后到冒号是进程名）⇒ ⇒ 后面 ` / faults: …`
        // 那段的斜杠不会干扰。
        let token = rest.split_whitespace().next().unwrap_or("");
        let Some((_, name)) = token.split_once('/') else {
            continue;
        };
        let name = name.split(':').next().unwrap_or(name).trim();
        if name.is_empty() {
            continue;
        }
        out.push(OtherProcessLoad {
            name: name.to_string(),
            cpu_pct: pct,
        });
    }
    out
}

// ---------------------------------------------------------------------------
// pin 读回（neuron 的 GET /v1/test/pin）
// ---------------------------------------------------------------------------

/// `GET /v1/test/pin` 的响应（neuron `src/server/handlers.rs::test_pin`）。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct PinReadback {
    #[serde(default)]
    pub object: Option<String>,
    /// 能力槽 ⇒ 钉住的后端。
    #[serde(default)]
    pub backend_pins: BTreeMap<String, String>,
    /// 加速旋钮 ⇒ 钉住的值。
    #[serde(default)]
    pub accel_pins: BTreeMap<String, String>,
    /// 生效值（**请求的**档位，不是引擎实际用的设备 —— 回落看不出来）。
    #[serde(default)]
    pub effective: BTreeMap<String, serde_json::Value>,
    /// 环境变量读回。
    #[serde(default)]
    pub env: BTreeMap<String, Option<String>>,
}

/// pin 读回与「这一格要钉的」是否一致。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PinAgreement {
    pub agrees: bool,
    /// 不一致的人话原因。
    pub why: Option<String>,
}

/// 比对 pin 读回与请求（**不许**只信自己写的标签）。
pub fn pin_agrees(
    pin: Option<&PinReadback>,
    capability: &str,
    dispatch: &str,
    knob: &str,
    value: &str,
) -> PinAgreement {
    let Some(pin) = pin else {
        return PinAgreement {
            agrees: false,
            why: Some("读回失败：/v1/test/pin 没有返回".to_string()),
        };
    };
    // ⚠️ **env 段逐字核对**：这一段是进程环境变量的**原样读回** ⇒ ⇒ 它能抓到
    // 「读到的是**另一个实例**」（端口被别人占着 ⇒ 本次 bind 失败 ⇒ 健康检查打到了
    // 上一轮活着的那个 ⇒ 那一格的 pin 与我们要的必然不同）。
    if let Some(Some(raw)) = pin.env.get("NEURON_TEST_ACCEL") {
        let want = format!("{knob}={value}");
        if raw != &want {
            return PinAgreement {
                agrees: false,
                why: Some(format!(
                    "读到的实例不是本次起的（NEURON_TEST_ACCEL 读回＝{raw}，本次要的是 {want}）—— 端口多半被别的实例占着"
                )),
            };
        }
    }
    let b = pin.backend_pins.get(capability);
    if b.map(|s| s.as_str()) != Some(dispatch) {
        return PinAgreement {
            agrees: false,
            why: Some(format!(
                "后端 pin 读回＝{}，请求＝{}",
                b.as_ref().map_or("（没钉）", |v| v.as_str()),
                dispatch
            )),
        };
    }
    let a = pin.accel_pins.get(knob);
    if a.map(|s| s.as_str()) != Some(value) {
        return PinAgreement {
            agrees: false,
            why: Some(format!(
                "加速 pin 读回＝{}，请求＝{}",
                a.as_ref().map_or("（没钉）", |v| v.as_str()),
                value
            )),
        };
    }
    PinAgreement {
        agrees: true,
        why: None,
    }
}

// ---------------------------------------------------------------------------
// 加速档回落表（逐条钉在 neuron 源码上）
// ---------------------------------------------------------------------------

/// **分派目标 × 加速档 ⇒ 回落说明**（⚠️ 键的第一段是**分派目标**，不是后端轴上的 id ——
///
/// 回落是**执行腿**的事 ⇒ ⇒ 通用 candle 腿与 candle 引擎里的 Mage-VL 实现**不是同一条腿**
/// ⇒ ⇒ 用后端轴查会张冠李戴）。
///
/// ⚠️ **请求跑通了 ≠ 那一档真生效了**：neuron 的 candle 腿把 `Vulkan` **静默**回落成
/// CPU（`neuron/src/llm/candle_runtime.rs:548` ⇒ `DeviceSelection::Vulkan => Ok(Device::Cpu)`，
/// **连日志都没有**）⇒ ⇒ 不钉这张表的话，「device=vulkan」那一格会拿 CPU 的读数
/// 冒充 Vulkan 读数（**假绿**）。
///
/// ⚠️ `/v1/test/pin` 读回的 `effective.device` 报的是**请求的**档位，不是引擎实际用的设备
/// ⇒ ⇒ **读回面本身看不到这种回落** ⇒ ⇒ 回落只能靠这张源码表认。
pub const ACCEL_FALLBACK: &[(&str, &str)] = &[
    (
        "candle@device=vulkan",
        "neuron/src/llm/candle_runtime.rs:548 —— DeviceSelection::Vulkan => Ok(Device::Cpu)（**静默回落**，连日志都没有）",
    ),
    // ⚠️ **llamacpp@device=vulkan 已从这张表里删掉（2026-12-08）**：那一档在 Android 上
    //    **压根不成立**（产物里没有 Vulkan 后端 ⇒ 那不是「回落 CPU」，是「没有那一档」）
    //    ⇒ ⇒ 矩阵里那一格判 `not-on-android` ⇒ ⇒ **不进回落表**
    //    （回落表＝「跑出了但不是那一档」⇒ ⇒ 把「压根没有」塞进来 ⇒ ⇒ 会把一个
    //    不存在的读数记成回落 ⇒ ⇒ 失败长得像成功）。
    // ⚠️ **MNN 的 opencl / npu 两档（2026-12-08 真机撞出）**：这一族**不是**「标签没生效」，
    //    而是**引擎里根本没有那个后端** ⇒ ⇒ MNN 自己把请求判成「找不到那种后端」
    //    ⇒ ⇒ 回落 CPU ⇒ ⇒ 而 `/v1/test/pin` 读回的是**请求的**档位 ⇒ ⇒ 读回面
    //    **看不出**这种回落 ⇒ ⇒ 只能靠这张「源码 ＋ 构建 ＋ 产物」表认。
    //
    // ✅ **Vulkan 那一档已从这张表里删掉（2026-12-08）**：MNN 的 Vulkan 后端现在**真的在
    //    产物里**（链接期用逐 TU `--undefined` 强拉自注册 TU ＋ MNN 走 buffer 变体 ⇒ ⇒
    //    产物里 `vkCreateInstance` / `VulkanBackend` 计数非 0，logcat 有 `MNN_Vulkan`）
    //    ⇒ ⇒ 这一档**不再回落 CPU** ⇒ ⇒ 它不进这张表；它的结论改由**正确性判定**那一格
    //    给（跑得动 ≠ 算得对）。
    (
        "mnn@mnn-device=opencl",
        "OpenCL 后端**压根没编进来** ⇒ ⇒ 回落 CPU：构建缓存实测 `MNN_OPENCL:BOOL=OFF`（neuron 的 `mnn-rs` feature 里也没有 `opencl`）⇒ ⇒ 连 MNN 归档 `libmnn.a` 里 `registerOpenCLRuntimeCreator` / `OpenCLBackend` / `clCreateContext` 的计数都是 **0**（⇒ ⇒ 不是「链接丢了」，是「没编」）。⚠️ **额外一层**：MNN 的 LLM 引擎对 `type==3` 会把线程数改写成 `numThread |= 64 | 512`（mnn-src/transformers/llm/engine/src/llm.cpp:242-246）⇒ ⇒ 回落 CPU 之后跑的是**≈576 线程**的 CPU 后端 ⇒ ⇒ 这一档比 CPU 档**慢一个量级**（读数不是「GPU 慢」，是「CPU 档被改了线程数」）。",
    ),
    // ⚠️ **Mage-VL 那一族（candle 引擎里的 Mage-VL 实现）**：它的设备档**根本不是开关**
    //    —— neuron's mage_vl/runtime.rs 的 `resolve_device()` **不读** `NEURON_DEVICE`：
    //    `Device::new_cuda(0)` 成功 ⇒ CUDA/BF16；否则 CPU/F32 ⇒ ⇒ 矩阵里那一档是
    //    **记账口径**（渠道的设备档），不是「拧了这个旋钮才切过去的」⇒ ⇒ 读回面看不出
    //    ⇒ ⇒ 只能靠这张源码表认。
    (
        "mage_vl@device=cpu",
        "这一族的设备是**运行时自选**（neuron/src/mage_vl/runtime.rs 的 `resolve_device()`：`Device::new_cuda(0)` 成功 ⇒ CUDA/BF16；否则 CPU/F32）⇒ ⇒ `NEURON_DEVICE` / `NEURON_TEST_ACCEL` 对这一族**不生效** ⇒ 这一档只是**记账口径**（渠道的设备档）⇒ ⇒ 真跑的是哪一档要看引擎实际用的设备，不是 pin 读回。",
    ),
    (
        "mage_vl@device=cuda",
        "同款：这一族**不读** `NEURON_DEVICE`（设备是运行时自选 —— neuron/src/mage_vl/runtime.rs 的 `resolve_device()`）⇒ ⇒ 这一档只是**记账口径**（渠道的设备档）⇒ ⇒ 真跑的是哪一档要看引擎实际用的设备，不是 pin 读回。",
    ),
    (
        "mnn@mnn-device=npu",
        "这一档请求的是 `MNN_FORWARD_NN`（=5，NNAPI；neuron/src/llm/mnn_runtime.rs 的 `MNN_BACKEND_ROWS` 把它记成 npu）⇒ ⇒ 但**产物里没有 NNAPI/NPU 后端**（构建缓存实测 `MNN_NNAPI:BOOL=OFF` ＋ `MNN_QNN:BOOL=OFF` ⇒ ⇒ 产物里 `QnnInterface` / `NPUBackend` / `libnnapi.so` 计数全为 **0**）⇒ ⇒ 这一档**不可能**跑在 NPU 上。⚠️ **设备侧另有一道门**：这台机的 DSP 节点 `/dev/adsprpc-smd` 权限是 `crw-rw-r--`（只有属主可写）⇒ ⇒ shell / app 域都开不了 DSP 节点 ⇒ ⇒ 就算把 NNAPI 编进来，QNN transport 也会在 `deviceCreate` 那一层失败（矩阵记的 transport 4000 → deviceCreate 14001）。",
    ),
];

/// 查回落表：这一格是不是「跑的不是它要跑的那一档」。
pub fn accel_fallback(dispatch: &str, accel: &str) -> Option<&'static str> {
    let key = format!("{dispatch}@{accel}");
    ACCEL_FALLBACK
        .iter()
        .find(|(k, _)| *k == key)
        .map(|(_, why)| *why)
}

// ---------------------------------------------------------------------------
// 计划（纯函数展开 ⇒ dry-run 与真跑共用一条路）
// ---------------------------------------------------------------------------

/// 计划展开的选项。
#[derive(Debug, Clone)]
pub struct PlanOptions {
    /// 只跑这个平台（默认 `android`）。
    pub platform: String,
    /// 只跑这些格（按 id / 模型 / 能力 / 后端 / 加速档做子串匹配）。
    pub only: Vec<String>,
    /// 设备上的模型根（neuron 的 `NEURON_MODEL_DIRS` 指它）。
    pub device_models_root: String,
}

impl Default for PlanOptions {
    fn default() -> Self {
        Self {
            platform: "android".to_string(),
            only: Vec::new(),
            device_models_root: DEFAULT_DEVICE_MODELS_ROOT.to_string(),
        }
    }
}

/// 一格在跑之前要做什么（纯数据 ⇒ dry-run 就能打印）。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CellPlan {
    /// 矩阵格 id。
    pub cell_id: String,
    pub model: String,
    pub capability: String,
    /// neuron 暴露的后端（**后端轴**上的那一条）。
    pub backend: String,
    /// 这一格钉在哪个 neuron **分派目标**上（⚠️ 通常 == backend，但模型族实现变体不是）。
    pub dispatch: String,
    /// 加速档（`device=cpu` / `dtype=bf16` …）。
    pub accel: String,
    /// 加速档的旋钮名（`device` / `dtype` / `isq` …）。
    pub accel_knob: String,
    /// 加速档的值（`cpu` / `bf16` …）。
    pub accel_value: String,
    /// 加速开关的 neuron env（矩阵给的 `NEURON_DEVICE=cpu`）。
    pub accel_env: Option<String>,
    /// 设备上的模型目录。
    pub device_model_dir: String,
    /// 起 neuron 时要带的环境变量（pin 优先，见 [`pin_env`]）。
    pub env: Vec<(String, String)>,
    /// 这一格**在跑之前**就能判定的不可用原因（预判）。
    pub precheck: Option<Reason>,
}

impl CellPlan {
    /// 这一格是不是「预判就跑不了」。
    pub fn blocked(&self) -> bool {
        self.precheck.is_some()
    }
}

/// 把加速档拆成旋钮与值（`device=cpu` ⇒ `("device", "cpu")`）。
pub fn split_accel(accel: &str) -> (String, String) {
    match accel.split_once('=') {
        Some((k, v)) => (k.to_string(), v.to_string()),
        None => (accel.to_string(), String::new()),
    }
}

/// 这一格要钉的 pin 环境变量（neuron 的**测试 pin**，压过生产开关）。
///
/// ⚠️ 走 pin 而不是只设 `accel_env`：只设普通 env 的话，生产自动调度仍可能挑另一档
/// ⇒ ⇒ 必须用 pin 钉死，再用 `GET /v1/test/pin` 读回确认。
pub fn pin_env(capability: &str, backend: &str, accel: &str) -> Vec<(String, String)> {
    let (knob, value) = split_accel(accel);
    vec![
        (
            "NEURON_TEST_BACKEND".to_string(),
            format!("{capability}={backend}"),
        ),
        ("NEURON_TEST_ACCEL".to_string(), format!("{knob}={value}")),
    ]
}

/// 矩阵格 + 套件任务 ⇒ 执行计划（纯函数，不碰设备）。
///
/// 预判只认**矩阵自己写明**的事：
///
/// * `status == "not-in-channel"` ⇒ 渠道里没这个 neuron feature ⇒ 组合不存在；
/// * `status == "not-wired"` ⇒ neuron 只登记了后端位、**运行时没接线** ⇒ 这一格今天
///   跑不起来（**与「不在渠道里」是两种病**：那是缺 feature，这是缺接线）；
/// * `status == "not-in-neuron"` ⇒ neuron 源码里根本没这个后端；
/// * 该加速档在 Android 上 `android_available == false` ⇒ 这一档不可用（不是「没测」）。
///
/// ⚠️ `status == "needs-device-weights"` **不**预判为不可用 —— 权重缺失是 bench
/// 自己能补的事（推权重），补不上才在执行期记 `WeightsMissing`。
pub fn plan_cells(matrix: &AndroidMatrix, opts: &PlanOptions) -> Vec<CellPlan> {
    let mut out = Vec::new();
    for cell in matrix.cells_for_platform(&opts.platform) {
        if !opts.only.is_empty() && !cell_matches(cell, &opts.only) {
            continue;
        }
        let mut precheck = None;
        if cell.status.as_deref() == Some("not-in-channel") {
            precheck = Some(Reason {
                kind: ReasonKind::NotInChannel,
                detail: cell
                    .status_reason
                    .clone()
                    .unwrap_or_else(|| "矩阵标注：该组合不在渠道里".to_string()),
            });
        } else if cell.status.as_deref() == Some("not-wired") {
            // ⚠️ **登记了但运行时没接线** —— 与「不在渠道里」是**两种病**：
            //    渠道缺 feature ⇒ 要出新构建；没接线 ⇒ 要写 runtime ⇒ ⇒ 混成
            //    一句「渠道带不了」会把真病指错方向。
            precheck = Some(Reason {
                kind: ReasonKind::NotWired,
                detail: cell.status_reason.clone().unwrap_or_else(|| {
                    "矩阵标注：neuron 只登记了这个后端位，运行时未接线 ⇒ 这一格今天跑不起来"
                        .to_string()
                }),
            });
        } else if cell.status.as_deref() == Some("not-in-neuron") {
            precheck = Some(Reason {
                kind: ReasonKind::NotInNeuron,
                detail: cell
                    .status_reason
                    .clone()
                    .unwrap_or_else(|| "矩阵标注：neuron 源码里没有这个后端".to_string()),
            });
        } else if cell.status.as_deref() == Some("not-on-android") {
            // ⚠️ **「这一档在本平台不成立」** —— 例如 llama.cpp 的 Vulkan 档：产物里
            //    **压根没有那个后端**（不是「跑出了但回落 CPU」）⇒ ⇒ 那一格今天
            //    **没有可跑的东西** ⇒ ⇒ 预判成不可用（AccelUnavailable），
            //    **不许**当成「回落 CPU 的读数」。
            precheck = Some(Reason {
                kind: ReasonKind::AccelUnavailable,
                detail: cell.status_reason.clone().unwrap_or_else(|| {
                    "矩阵标注：这一档在本平台不成立（产物里没有那个后端）".to_string()
                }),
            });
        } else if let Some(sw) = matrix.accel_switches.get(&cell.accel)
            && sw.android_available == Some(false)
        {
            precheck = Some(Reason {
                kind: ReasonKind::AccelUnavailable,
                detail: sw
                    .android_reason
                    .clone()
                    .unwrap_or_else(|| format!("{} 在 Android 上不可用", cell.accel)),
            });
        }
        let (knob, value) = split_accel(&cell.accel);
        let mut env = vec![
            (
                "NEURON_MODEL_DIRS".to_string(),
                opts.device_models_root.clone(),
            ),
            ("NEURON_HOST".to_string(), "127.0.0.1".to_string()),
        ];
        // ⚠️ **钉的是「分派目标」，不是后端轴上那个 id** —— 「模型族实现变体」那一格
        //    （例如 Mage-VL：后端轴是 candle、实现是 mage_vl）钉成 candle ⇒ ⇒ 跑到
        //    **通用 candle 腿** ⇒ ⇒ 那一格的读数**不是这一格的东西** ⇒ ⇒ 假读数。
        let dispatch = cell
            .neuron_dispatch
            .clone()
            .unwrap_or_else(|| cell.backend.clone());
        env.extend(pin_env(&cell.capability, &dispatch, &cell.accel));
        // 矩阵给的加速 env 也带上（pin 压过它，但生产路径读的就是它 ⇒ 两边一致）。
        if let Some(accel_env) = &cell.accel_env
            && let Some((k, v)) = accel_env.split_once('=')
        {
            env.push((k.to_string(), v.to_string()));
        }
        // ⚠️ **该格私有的环境变量**（实验档，例如 NEURON_SCHEDULER_BUDGET_MB=13000）
        //    ⇒ ⇒ 必须带进去：漏了 ⇒ 那一格跑的是**另一档** ⇒ 读数张冠李戴。
        for (k, v) in &cell.env {
            if !env.iter().any(|(ek, _)| ek == k) {
                env.push((k.clone(), v.clone()));
            }
        }
        out.push(CellPlan {
            cell_id: cell.id.clone(),
            model: cell.model.clone(),
            capability: cell.capability.clone(),
            backend: cell.backend.clone(),
            dispatch,
            accel: cell.accel.clone(),
            accel_knob: knob,
            accel_value: value,
            accel_env: cell.accel_env.clone(),
            device_model_dir: device_model_dir(&opts.device_models_root, cell),
            env,
            precheck,
        });
    }
    out
}

/// 设备上的模型目录（模型 id 带斜杠 ⇒ 多级目录）。
pub fn device_model_dir(device_models_root: &str, cell: &MatrixCell) -> String {
    format!("{}/{}/{}", device_models_root, cell.capability, cell.model)
}

/// 格是否命中 `--only` 过滤（对 id / 模型 / 能力 / 后端 / 加速档做子串匹配）。
pub fn cell_matches(cell: &MatrixCell, filters: &[String]) -> bool {
    filters.iter().any(|f| {
        cell.id.contains(f.as_str())
            || cell.model.contains(f.as_str())
            || cell.capability.contains(f.as_str())
            || cell.backend.contains(f.as_str())
            || cell.accel.contains(f.as_str())
    })
}


// ---------------------------------------------------------------------------
// 结果
// ---------------------------------------------------------------------------

/// 一格的可用性结论。
///
/// ⚠️ 刻意分成三档（不是两档）：**「可用但加速档不成立」**（请求跑通了，但引擎实际
/// 跑的是 CPU ⇒ 读数不能当那一档的读数）与**「完全不可用」**是两回事 ⇒ ⇒ 混在一起
/// 就会出现「Vulkan 比 CPU 快」这种假结论。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum CellOutcome {
    /// 跑通了，答案也对。
    Usable,
    /// 跑通了，**但答案不对** —— 这是「可用但结果不对」，**不是**「不可用」。
    UsableButWrongResult,
    /// 部分可用：链路通了，但**这一格没测到它要测的东西**（加速档回落 / pin 没钉住）。
    Partial,
    /// 不可用（起不来 / 请求失败 / 没权重）。
    Unusable,
    /// **未测到**（矩阵判死 / 没有对应任务 / 设备不可达）。
    NotMeasured,
}

impl CellOutcome {
    /// 人话标签（进报告表格）。
    pub fn label(&self) -> &'static str {
        match self {
            CellOutcome::Usable => "可用",
            CellOutcome::UsableButWrongResult => "可用但结果不对",
            CellOutcome::Partial => "部分可用",
            CellOutcome::Unusable => "不可用",
            CellOutcome::NotMeasured => "未测到",
        }
    }
}

/// 「没测到 / 不可用」的**类别**。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ReasonKind {
    /// 组合不在渠道里（矩阵标注）。
    NotInChannel,
    /// **登记了但运行时没接线**（neuron 只登记了后端位）—— 与「不在渠道里」不同病。
    NotWired,
    /// neuron 源码里根本没这个后端。
    NotInNeuron,
    /// 加速档在 Android 上不可用。
    AccelUnavailable,
    /// 加速档被引擎静默回落（读数不是那一档的）。
    AccelFellBack,
    /// pin 读回与请求不一致（没钉住）。
    PinNotHeld,
    /// 套件里没有这个能力的任务 ⇒ 没东西可测。
    NoTaskForCapability,
    /// 权重找不到（宿主没有，设备也没有）。
    WeightsMissing,
    /// 设备不可达（adb 找不到 / 掉线）。
    DeviceUnreachable,
    /// 设备上没有 neuron 二进制。
    NeuronBinaryMissing,
    /// neuron 起不来（或起来就崩）。
    ServerStartFailed,
    /// neuron 起来了但 `/health` 不健康。
    ServerUnhealthy,
    /// 请求失败（HTTP 错 / 连接断）。
    RequestFailed,
    /// 请求超时。
    Timeout,
    /// 跑通了但答案不对。
    WrongResult,
    /// **跨档分歧**：加速档的输出与 CPU 基准档**不是同一件事**（跨档一致性判据）。
    ///
    /// ⚠️ 与 [`ReasonKind::WrongResult`] 的区别：那一族是「答案不含期望串」；
    ///    这一族是「答案**含**期望串，但与同源基准档的输出不同」⇒ ⇒ 加速档算错了，
    ///    却**碰巧**答对了那一题 ⇒ ⇒ 不许报「可用」。
    CrossTierMismatch,
    /// 只跑了 dry-run（没碰设备）。
    DryRun,
}

impl ReasonKind {
    /// 类别的短名（进报告）。
    pub fn name(&self) -> &'static str {
        match self {
            ReasonKind::NotInChannel => "not-in-channel",
            ReasonKind::NotWired => "not-wired",
            ReasonKind::NotInNeuron => "not-in-neuron",
            ReasonKind::AccelUnavailable => "accel-unavailable",
            ReasonKind::AccelFellBack => "accel-fell-back",
            ReasonKind::PinNotHeld => "pin-not-held",
            ReasonKind::NoTaskForCapability => "no-task-for-capability",
            ReasonKind::WeightsMissing => "weights-missing",
            ReasonKind::DeviceUnreachable => "device-unreachable",
            ReasonKind::NeuronBinaryMissing => "neuron-binary-missing",
            ReasonKind::ServerStartFailed => "server-start-failed",
            ReasonKind::ServerUnhealthy => "server-unhealthy",
            ReasonKind::RequestFailed => "request-failed",
            ReasonKind::Timeout => "timeout",
            ReasonKind::WrongResult => "wrong-result",
            ReasonKind::CrossTierMismatch => "cross-tier-mismatch",
            ReasonKind::DryRun => "dry-run",
        }
    }
}

/// 一条「为什么没测到 / 为什么不可用 / 为什么只是部分可用」。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Reason {
    pub kind: ReasonKind,
    /// 人话原因（**必须**写清楚，不许留白）。
    pub detail: String,
}

/// 一次请求的测量。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Sample {
    /// 套件任务 id。
    pub task_id: String,
    /// 首 token 延迟（毫秒）—— 请求发出到**第一个内容 token** 到达。
    pub ttft_ms: Option<u64>,
    /// 解码时长（毫秒）—— 第一个 token 到最后一个 token。
    pub decode_ms: Option<u64>,
    /// 端到端耗时（毫秒）。
    pub total_ms: u64,
    /// 权威 token 数（非流式那次给的 `usage.completion_tokens`；流式面不发 usage）。
    pub completion_tokens: Option<u64>,
    /// tok/s ＝ 权威 token 数 ÷ 解码时长。
    pub tokens_per_s: Option<f64>,
    /// tok/s 用的**窗口口径**（`decode` / `end-to-end`）—— 逐样本记 ⇒ ⇒ 同一格必须一致。
    #[serde(default)]
    pub tokens_per_s_window: Option<String>,
    /// 请求是否成功。
    pub ok: bool,
    /// 失败原因 / 错误文本。
    pub error: Option<String>,
    /// 模型回答（截断到 2000 字符）。
    pub answer: Option<String>,
}

/// 正确性判定结论。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum CorrectnessVerdict {
    /// 通过。
    Pass,
    /// 可运行但结果不符（出了字，但不是人话）。
    Mismatch,
    /// 出了请求但没有内容。
    Fail,
    /// 请求本身失败。
    Error,
}

impl CorrectnessVerdict {
    /// **机器词表** —— schema 与闸用这个（`pass` / `mismatch` / `fail` / `error`）。
    ///
    /// ⚠️ 人话标签（[`CorrectnessVerdict::label`]）是给 md 看的 ⇒ ⇒ **不许**把它
    ///    写进结构化数据 ⇒ ⇒ 否则闸按词表判就会红（「通过」不是合法词表）。
    pub fn name(&self) -> &'static str {
        match self {
            CorrectnessVerdict::Pass => "pass",
            CorrectnessVerdict::Mismatch => "mismatch",
            CorrectnessVerdict::Fail => "fail",
            CorrectnessVerdict::Error => "error",
        }
    }

    /// 人话标签。
    pub fn label(&self) -> &'static str {
        match self {
            CorrectnessVerdict::Pass => "通过",
            CorrectnessVerdict::Mismatch => "可运行但结果不符",
            CorrectnessVerdict::Fail => "没有内容",
            CorrectnessVerdict::Error => "请求出错",
        }
    }
}

/// 一格的正确性判定。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Correctness {
    /// 通过 / 不符 / 失败 / 出错。
    pub verdict: CorrectnessVerdict,
    /// 人话说明。
    pub detail: String,
    /// 期望命中的串。
    pub expect_contains: Option<String>,
    /// 实际输出（截断）。
    pub text: Option<String>,
}

/// 一格的完整结果。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CellResult {
    pub cell_id: String,
    pub model: String,
    pub capability: String,
    /// neuron 暴露的后端。
    pub backend: String,
    /// 加速档。
    pub accel: String,
    /// 加速开关的 neuron env。
    pub accel_env: Option<String>,
    pub outcome: CellOutcome,
    /// 没测到 / 不可用 / 只是部分可用的原因。
    pub reason: Option<Reason>,
    /// 矩阵生成器给的预判状态（原样带过来，便于对照）。
    pub matrix_status: Option<String>,
    /// 矩阵生成器给的状态理由。
    pub matrix_status_reason: Option<String>,
    /// 这一档**真的生效了吗**（`None` ⇒ 根本没跑起来，无从判断）。
    pub accel_effective: Option<bool>,
    /// 回落说明（`accel_effective == false` 时有值）。
    pub accel_fallback_reason: Option<String>,
    /// pin 读回（原始 JSON）。
    pub pin_readback: Option<serde_json::Value>,
    /// 每次请求的测量。
    pub samples: Vec<Sample>,
    /// 正确性判定。
    pub correctness: Option<Correctness>,
    /// 设备遥测（跑前 / 跑后）—— **合并**后的那份（跑后优先，跑前兜底）。
    pub telemetry: Option<DeviceTelemetry>,
    /// **跑之前的空闲基线**遥测（单独一份 ⇒ ⇒ 「基线 → 负载」那一段要看的是它）。
    ///
    /// ⚠️ 为什么单列：只留合并后的那一份 ⇒ ⇒ 「基线」和「负载」两栏长得一模一样
    ///    ⇒ ⇒ 基线→负载对比就成了**假的**（其实两栏都是跑完之后那一刻的读数）。
    #[serde(default)]
    pub baseline_telemetry: Option<DeviceTelemetry>,
    /// **跑之后的负载**遥测（单独一份）。
    #[serde(default)]
    pub load_telemetry: Option<DeviceTelemetry>,
    /// 其它备注。
    pub notes: Vec<String>,
    /// **权重件身份**（设备上那份的 sha256 ＋ 字节数）—— 稳定 cell id 的核心。
    ///
    /// ⚠️ 为什么取**设备侧**：宿主模型库里常常只有原始档，量化档（`-q8_0` /
    ///    `-q4_k_m` …）**只在设备上** ⇒ ⇒ 宿主扫不到 ⇒ ⇒ 身份会落 `unknown`
    ///    ⇒ ⇒ 同一模型的多量化档就**分不出**（虽然模型 id 不同，但一旦某两档
    ///    模型 id 相同而权重不同，就会塌）。
    #[serde(default)]
    pub weight: Option<crate::neuron_android_data::WeightArtifact>,
    /// 这一格引用的**原始证据 id**（v2 起）—— 与 manifest 的 `evidence` 对得上。
    ///
    /// ⚠️ 为什么是 id 而不是整份证据：**事实只有一份** ⇒ ⇒ 证据的路径与采集时刻
    ///    记在 manifest 里 ⇒ ⇒ 这里只指认 ⇒ ⇒ 两处不会各写一份而互相打架。
    #[serde(default)]
    pub evidence_refs: Vec<String>,
}

impl CellResult {
    /// 这一格所有成功样本里 TTFT 的中位数（毫秒）。
    pub fn median_ttft_ms(&self) -> Option<u64> {
        let mut v: Vec<u64> = self.samples.iter().filter_map(|s| s.ttft_ms).collect();
        if v.is_empty() {
            return None;
        }
        v.sort_unstable();
        Some(v[v.len() / 2])
    }

    /// 这一格所有成功样本里 tok/s 的中位数。
    pub fn median_tokens_per_s(&self) -> Option<f64> {
        let mut v: Vec<f64> = self
            .samples
            .iter()
            .filter_map(|s| s.tokens_per_s)
            .filter(|x| x.is_finite())
            .collect();
        if v.is_empty() {
            return None;
        }
        v.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
        Some(v[v.len() / 2])
    }

    /// 这一格 tok/s 用的**窗口口径**（逐样本取第一个有值的 ⇒ ⇒ 同一格必须一致）。
    pub fn tokens_per_s_window(&self) -> Option<String> {
        self.samples
            .iter()
            .find_map(|s| s.tokens_per_s_window.clone())
    }

    /// 这一格所有成功样本里总耗时的中位数（毫秒）。
    pub fn median_total_ms(&self) -> Option<u64> {
        let mut v: Vec<u64> = self
            .samples
            .iter()
            .filter(|s| s.ok)
            .map(|s| s.total_ms)
            .collect();
        if v.is_empty() {
            return None;
        }
        v.sort_unstable();
        Some(v[v.len() / 2])
    }
}

// ---------------------------------------------------------------------------
// 报告
// ---------------------------------------------------------------------------

/// 报告 schema（写进 JSON，标明读数口径的版本）。
pub const REPORT_SCHEMA: &str = "shadow.neuron-android-report/1";

/// MD 报告的 8 个固定段落标题（顺序固定，判据钉住）。
pub const MD_SECTION_HEADINGS: [&str; 8] = [
    "## 1. 标题与基准机",
    "## 2. 测量口径",
    "## 3. 总表",
    "## 4. 后端横向对比",
    "## 5. 加速开关横向对比",
    "## 6. 噪声与基线",
    "## 7. 不可用清单",
    "## 8. 给 neuron 的结论",
];

/// 基准机信息（进报告第 1 段）。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct DeviceInfo {
    pub serial: String,
    pub model: String,
    pub codename: String,
    pub soc: String,
    pub android: String,
    pub abi: String,
    pub accel_libraries: Vec<String>,
    pub notes: Vec<String>,
}

/// 宿主信息。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct HostInfo {
    pub model_root: String,
    pub adb_path: String,
    pub device_work_dir: String,
    pub device_neuron_bin: String,
    /// 实际用的设备序列号（可能与矩阵里记的不一样 ⇒ mDNS 换号）。
    pub resolved_serial: String,
}

/// 测量协议（与 `benchmark/tools/neuron-android-cells.mjs` **同一份**）。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Protocol {
    /// 正确性提示词（能判对错的那条）。
    pub correctness_prompt: String,
    /// 正确性期望命中的串。
    pub correctness_expect: String,
    /// 吞吐提示词（长输出那条）。
    pub throughput_prompt: String,
    pub max_tokens: u32,
    pub temperature: f32,
    pub warmup: usize,
    pub reps: usize,
    /// TTFT 的定义（人话）。
    pub ttft_definition: String,
    /// tok/s 的定义（人话）。
    pub throughput_definition: String,
    /// 内存口径。
    pub memory_definition: String,
    /// 显存口径。
    pub vram_definition: String,
    /// 功耗口径。
    pub power_definition: String,
    /// 正确性口径。
    pub correctness_definition: String,
}

/// 汇总数字。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Summary {
    pub total_cells: usize,
    pub usable: usize,
    pub usable_but_wrong: usize,
    pub partial: usize,
    pub unusable: usize,
    pub not_measured: usize,
}

/// 矩阵出处。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct MatrixSource {
    pub path: String,
    pub schema: Option<String>,
    pub generated_at: Option<String>,
    pub generator: Option<String>,
    pub total_cells: usize,
    pub android_cells: usize,
}

/// 一份完整的读数报告。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct AndroidBenchReport {
    pub schema: String,
    /// 生成时间（UTC，ISO 8601 形如 `2026-12-07T03:14:15Z`）。
    pub generated_at: String,
    /// `dry-run` 或 `device`。
    pub mode: String,
    /// 套件名。
    pub suite_name: String,
    /// 矩阵出处。
    pub matrix_source: MatrixSource,
    pub device: DeviceInfo,
    pub host: HostInfo,
    pub protocol: Protocol,
    pub summary: Summary,
    pub cells: Vec<CellResult>,
    /// 报告级备注（口径声明、已知缺口）。
    pub notes: Vec<String>,
    /// **原始设备侧证据清单**（v2 起）—— 相对路径 ＋ 采集时刻 ＋ 字节数 ＋ sha256。
    #[serde(default)]
    pub evidence: Vec<EvidenceArtifact>,
}

impl AndroidBenchReport {
    /// 新建一份报告骨架（汇总数字随后由 `finalize` 填）。
    pub fn new(mode: &str, suite_name: &str) -> Self {
        Self {
            schema: REPORT_SCHEMA.to_string(),
            generated_at: utc_now(),
            mode: mode.to_string(),
            suite_name: suite_name.to_string(),
            matrix_source: MatrixSource::default(),
            device: DeviceInfo::default(),
            host: HostInfo::default(),
            protocol: Protocol {
                correctness_prompt: String::new(),
                correctness_expect: String::new(),
                throughput_prompt: String::new(),
                max_tokens: 64,
                temperature: 0.0,
                warmup: 1,
                reps: 3,
                ttft_definition: String::new(),
                throughput_definition: String::new(),
                memory_definition: String::new(),
                vram_definition: String::new(),
                power_definition: String::new(),
                correctness_definition: String::new(),
            },
            summary: Summary::default(),
            cells: Vec::new(),
            notes: Vec::new(),
            evidence: Vec::new(),
        }
    }

    /// 重算汇总数字（每格的结果都可能变 ⇒ 收尾时统一重算一次）。
    pub fn finalize(&mut self) {
        let mut s = Summary {
            total_cells: self.cells.len(),
            ..Summary::default()
        };
        for c in &self.cells {
            match c.outcome {
                CellOutcome::Usable => s.usable += 1,
                CellOutcome::UsableButWrongResult => s.usable_but_wrong += 1,
                CellOutcome::Partial => s.partial += 1,
                CellOutcome::Unusable => s.unusable += 1,
                CellOutcome::NotMeasured => s.not_measured += 1,
            }
        }
        self.summary = s;
    }

    /// 写 JSON 报告。
    pub fn write_json(&self, path: &Path) -> std::io::Result<()> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let body = serde_json::to_string_pretty(self)
            .map_err(|e| std::io::Error::new(std::io::ErrorKind::InvalidData, e))?;
        std::fs::write(path, body)
    }

    /// 写 Markdown 报告。
    pub fn write_markdown(&self, path: &Path) -> std::io::Result<()> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        std::fs::write(path, self.render_markdown())
    }

    /// 渲染 Markdown 报告（8 段固定顺序）。
    pub fn render_markdown(&self) -> String {
        let mut s = String::new();
        s.push_str("# neuron 后端矩阵 · Android 真机报告\n\n");
        s.push_str("## 1. 标题与基准机\n\n");
        s.push_str(&self.render_section_device());
        s.push_str("\n## 2. 测量口径\n\n");
        s.push_str(&self.render_section_measurement());
        s.push_str("\n## 3. 总表\n\n");
        s.push_str(&self.render_section_table());
        s.push_str("\n## 4. 后端横向对比\n\n");
        s.push_str(&self.render_section_backend());
        s.push_str("\n## 5. 加速开关横向对比\n\n");
        s.push_str(&self.render_section_accel());
        s.push_str("\n## 6. 噪声与基线\n\n");
        s.push_str(&self.render_section_noise());
        s.push_str("\n## 7. 不可用清单\n\n");
        s.push_str(&self.render_section_unavailable());
        s.push_str("\n## 8. 给 neuron 的结论\n\n");
        s.push_str(&self.render_section_conclusion());
        s
    }

    fn render_section_device(&self) -> String {
        let d = &self.device;
        let mut s = String::new();
        s.push_str(&format!(
            "- 报告 schema：`{}`　生成时间（UTC）：`{}`　模式：`{}`\n",
            self.schema, self.generated_at, self.mode
        ));
        s.push_str(&format!("- 套件：`{}`\n", self.suite_name));
        s.push_str(&format!(
            "- 矩阵出处：`{}`（schema `{}`，生成于 `{}`，生成器 `{}`；共 {} 格，其中 Android {} 格）\n",
            self.matrix_source.path,
            self.matrix_source.schema.as_deref().unwrap_or("?"),
            self.matrix_source.generated_at.as_deref().unwrap_or("?"),
            self.matrix_source.generator.as_deref().unwrap_or("?"),
            self.matrix_source.total_cells,
            self.matrix_source.android_cells
        ));
        s.push_str(&format!(
            "- 基准机：`{}`（{} / {}），SoC `{}`，Android `{}`，ABI `{}`\n",
            d.model, d.codename, d.serial, d.soc, d.android, d.abi
        ));
        s.push_str(&format!(
            "- 实际用的 adb 序列号：`{}`（矩阵里记的是 `{}`；这台机走 WiFi adb，序列号会变 ⇒ 按机型回退匹配）\n",
            self.host.resolved_serial, d.serial
        ));
        if !d.accel_libraries.is_empty() {
            s.push_str(&format!(
                "- 设备侧加速库（在位 ≠ 可用，见矩阵备注）：{}\n",
                d.accel_libraries.join("、")
            ));
        }
        s.push_str(&format!(
            "- 宿主模型根：`{}`　adb：`{}`\n",
            self.host.model_root, self.host.adb_path
        ));
        s.push_str(&format!(
            "- 设备侧工作目录：`{}`　neuron 二进制：`{}`\n",
            self.host.device_work_dir, self.host.device_neuron_bin
        ));
        if !d.notes.is_empty() {
            s.push_str("\n基准机自带备注（来自矩阵，逐字带过来）：\n\n");
            for n in &d.notes {
                s.push_str(&format!("- {n}\n"));
            }
        }
        s
    }

    fn render_section_measurement(&self) -> String {
        let p = &self.protocol;
        let mut s = String::new();
        s.push_str("| 项 | 取法 |\n|---|---|\n");
        s.push_str(&format!("| TTFT | {} |\n", p.ttft_definition));
        s.push_str(&format!(
            "| 吞吐 tok/s | {} |\n",
            p.throughput_definition
        ));
        s.push_str(&format!(
            "| 预热 / 重复 | 预热 {} 次（权重加载算在预热里）＋ 正式 {} 次，取**中位数** |\n",
            p.warmup, p.reps
        ));
        s.push_str(&format!(
            "| 生成参数 | max_tokens={} · temperature={} · stream（TTFT）／非流式（权威 token 数） |\n",
            p.max_tokens, p.temperature
        ));
        s.push_str(&format!(
            "| 常驻 / 峰值内存 | {} |\n",
            p.memory_definition
        ));
        s.push_str(&format!("| 显存 | {} |\n", p.vram_definition));
        s.push_str(&format!("| 功耗 | {} |\n", p.power_definition));
        s.push_str(&format!(
            "| 正确性 | {} |\n",
            p.correctness_definition
        ));
        s.push_str(&format!(
            "| 提示词 | correctness：`{}` ／ throughput：`{}` |\n",
            p.correctness_prompt, p.throughput_prompt
        ));
        s.push_str("| 后端 / 加速开关 | 后端＝**neuron 暴露的后端**；加速开关＝**neuron 的环境变量**（走 NEURON_TEST_BACKEND / NEURON_TEST_ACCEL pin，并用 GET /v1/test/pin 读回确认） |\n");
        s.push_str("| 宿主不许走的旁路 | QNN / SNPE / MNN / LiteRT 一律由 neuron 自己决定，宿主只调 neuron 的 HTTP 面 |\n");
        s
    }

    fn render_section_table(&self) -> String {
        let mut s = String::new();
        s.push_str("组合为行；**不可用 / 未测到的组合照样占一行**（少一行就看不出「缺什么」）。\n\n");
        s.push_str("| # | 模型 | 能力 | 后端 | 加速档 | 结论 | 加速档真生效 | TTFT 中位(ms) | tok/s 中位 | 总耗时中位(ms) | 正确性 | 原因 |\n");
        s.push_str("|---|---|---|---|---|---|---|---|---|---|---|---|\n");
        for (i, c) in self.cells.iter().enumerate() {
            let accel_eff = match c.accel_effective {
                None => "—".to_string(),
                Some(true) => "✔".to_string(),
                Some(false) => "✖（回落）".to_string(),
            };
            let reason = match &c.reason {
                Some(r) => format!("{}：{}", r.kind.name(), r.detail),
                None => "—".to_string(),
            };
            let correctness = match &c.correctness {
                Some(x) => format!("{}（{}）", x.verdict.label(), x.detail),
                None => "—".to_string(),
            };
            s.push_str(&format!(
                "| {} | `{}` | {} | `{}` | `{}` | {} | {} | {} | {} | {} | {} | {} |\n",
                i + 1,
                c.model,
                c.capability,
                c.backend,
                c.accel,
                c.outcome.label(),
                accel_eff,
                ms_or_unmeasured(c.median_ttft_ms()),
                fmt_tps(c.median_tokens_per_s()),
                ms_or_unmeasured(c.median_total_ms()),
                correctness,
                reason
            ));
        }
        s
    }

    fn render_section_backend(&self) -> String {
        let rows = group_cells(&self.cells, |c| c.backend.clone());
        let mut s = String::new();
        if rows.is_empty() {
            s.push_str("_本次没有可聚合的后端格。_\n");
            return s;
        }
        s.push_str("同一后端下的所有「模型 × 加速档」合并成一行。后端是 **neuron 暴露的后端**，不是宿主的加速库。\n\n");
        s.push_str("| 后端 | 格数 | 可用 | 可用但结果不对 | 部分可用 | 不可用 | 未测到 | TTFT 中位(ms) | tok/s 中位 | 出现的未测到类别 |\n");
        s.push_str("|---|---|---|---|---|---|---|---|---|---|\n");
        for row in &rows {
            s.push_str(&format!(
                "| `{}` | {} | {} | {} | {} | {} | {} | {} | {} | {} |\n",
                row.group,
                row.cells,
                row.usable,
                row.wrong,
                row.partial,
                row.unusable,
                row.not_measured,
                ms_or_unmeasured(row.median_ttft_ms),
                fmt_tps(row.median_tokens_per_s),
                if row.reasons.is_empty() {
                    "—".to_string()
                } else {
                    row.reasons.join("、")
                }
            ));
        }
        s
    }

    fn render_section_accel(&self) -> String {
        let rows = group_cells(&self.cells, |c| c.accel.clone());
        let mut s = String::new();
        if rows.is_empty() {
            s.push_str("_本次没有可聚合的加速档。_\n");
            return s;
        }
        s.push_str("同一加速档下的所有「模型 × 后端」合并成一行。加速档是 **neuron 的环境变量**（NEURON_DEVICE / NEURON_LLM_DTYPE / NEURON_MISTRALRS_ISQ / NEURON_USE_FLASH_ATTN）。\n\n");
        s.push_str("| 加速档 | 格数 | 可用 | 可用但结果不对 | 部分可用 | 不可用 | 未测到 | TTFT 中位(ms) | tok/s 中位 | 出现的未测到类别 |\n");
        s.push_str("|---|---|---|---|---|---|---|---|---|---|\n");
        for row in &rows {
            s.push_str(&format!(
                "| `{}` | {} | {} | {} | {} | {} | {} | {} | {} | {} |\n",
                row.group,
                row.cells,
                row.usable,
                row.wrong,
                row.partial,
                row.unusable,
                row.not_measured,
                ms_or_unmeasured(row.median_ttft_ms),
                fmt_tps(row.median_tokens_per_s),
                if row.reasons.is_empty() {
                    "—".to_string()
                } else {
                    row.reasons.join("、")
                }
            ));
        }
        s
    }

    fn render_section_noise(&self) -> String {
        let mut s = String::new();
        let p = &self.protocol;
        s.push_str(&format!(
            "- 预热 {} 次（权重加载算在预热里）＋ 正式 {} 次取中位数 ⇒ 每一格的样本量是 {}\n",
            p.warmup, p.reps, p.reps
        ));
        let mut spread: Vec<(String, u64, u64)> = Vec::new();
        for c in &self.cells {
            let mut v: Vec<u64> = c.samples.iter().filter(|x| x.ok).map(|x| x.total_ms).collect();
            if v.len() < 2 {
                continue;
            }
            v.sort_unstable();
            spread.push((c.cell_id.clone(), v[0], v[v.len() - 1]));
        }
        if spread.is_empty() {
            s.push_str("- 本次没有任何格跑出 ≥2 个成功样本 ⇒ **没有**格内离散度可报\n");
        } else {
            s.push_str("- 格内离散度（最快 → 最慢）：\n");
            for (id, lo, hi) in &spread {
                s.push_str(&format!("  - `{}`：{} ms → {} ms\n", id, lo, hi));
            }
        }
        let mut uniq: Vec<String> = Vec::new();
        for c in &self.cells {
            if let Some(t) = &c.telemetry {
                for u in &t.unmeasured {
                    if !uniq.contains(u) {
                        uniq.push(u.clone());
                    }
                }
            }
        }
        if uniq.is_empty() {
            s.push_str("- 本次没有「未测到」的遥测项\n");
        } else {
            s.push_str("- **未测到的遥测项**（不估算）：\n");
            for u in &uniq {
                s.push_str(&format!("  - {u}\n"));
            }
        }
        // 设备**自己**的整体 CPU 忙碌率（跑前/跑后两次 `/proc/stat` 之差）。
        let mut busy: Vec<String> = Vec::new();
        for c in &self.cells {
            if let Some(t) = &c.telemetry
                && let Some(b) = t.cpu_busy_percent
            {
                let line = format!("{b:.1}%");
                if !busy.contains(&line) {
                    busy.push(line);
                }
            }
        }
        if busy.is_empty() {
            s.push_str("- 本次没测到设备整体 CPU 忙碌率（`/proc/stat` 两点快照不可比或读不到）\n");
        } else {
            s.push_str(&format!(
                "- 设备整体 CPU 忙碌率（`/proc/stat` 跑前/跑后两点之差）：{}\n",
                busy.join("、")
            ));
        }
        let mut loads: Vec<String> = Vec::new();
        for c in &self.cells {
            if let Some(t) = &c.telemetry {
                for l in &t.other_process_load {
                    let line = format!("{} {}%", l.name, l.cpu_pct);
                    if !loads.contains(&line) {
                        loads.push(line);
                    }
                }
            }
        }
        if loads.is_empty() {
            s.push_str("- 本次没采到设备上其它进程的 CPU 负载（背景噪声基线）\n");
        } else {
            s.push_str("- 设备上其它进程的 CPU 负载（背景噪声基线；横向比较只在同一供电/负载状态下成立）：\n");
            for l in loads.iter().take(12) {
                s.push_str(&format!("  - {l}\n"));
            }
        }
        s.push_str("- 基线口径：`device=cpu` 是这一刀唯一的可比基线档；**Windows 侧的 `device=cuda` 不在 Android 报告里**（矩阵里它是另一个平台的档，Android 上不存在那一格）\n");
        s.push_str("- 已知未控的噪声：电池温度与充电状态会漂；本机 `current_now` 读不到 ⇒ 功耗无法归一（见「未测到」清单）\n");
        s
    }

    fn render_section_unavailable(&self) -> String {
        let blocked: Vec<&CellResult> = self
            .cells
            .iter()
            .filter(|c| c.outcome != CellOutcome::Usable)
            .collect();
        let mut s = String::new();
        if blocked.is_empty() {
            s.push_str("_本次没有不可用 / 未测到的组合。_\n");
            return s;
        }
        s.push_str("| 模型 | 能力 | 后端 | 加速档 | 结论 | 类别 | 原因 |\n");
        s.push_str("|---|---|---|---|---|---|---|\n");
        for c in &blocked {
            let reason = match &c.reason {
                Some(r) => format!("{}：{}", r.kind.name(), r.detail),
                None => "—".to_string(),
            };
            s.push_str(&format!(
                "| `{}` | {} | `{}` | `{}` | {} | {} |\n",
                c.model,
                c.capability,
                c.backend,
                c.accel,
                c.outcome.label(),
                reason
            ));
        }
        s
    }

    fn render_section_conclusion(&self) -> String {
        let mut s = String::new();
        let sum = &self.summary;
        s.push_str(&format!(
            "- 本次共 **{}** 格：可用 **{}**、可用但结果不对 **{}**、部分可用 **{}**、不可用 **{}**、未测到 **{}**\n",
            sum.total_cells,
            sum.usable,
            sum.usable_but_wrong,
            sum.partial,
            sum.unusable,
            sum.not_measured
        ));
        let mut by_kind: BTreeMap<&str, (usize, Vec<String>)> = BTreeMap::new();
        for c in &self.cells {
            if let Some(reason) = c.reason.as_ref() {
                let e = by_kind.entry(reason.kind.name()).or_insert((0, Vec::new()));
                e.0 += 1;
                if e.1.len() < 2 {
                    e.1.push(reason.detail.clone());
                }
            }
        }
        if by_kind.is_empty() {
            s.push_str("- 没有「未测到 / 不可用」的类别 ⇒ 本次没有需要 neuron 侧补口的项\n");
        } else {
            s.push_str("- **需要 neuron 侧补口 / 宿主侧补齐的类别**（按格数）：\n");
            for (kind, (count, examples)) in &by_kind {
                s.push_str(&format!("  - `{}`：{} 格", kind, count));
                if !examples.is_empty() {
                    s.push_str(&format!("（例：{}）", examples.join("；")));
                }
                s.push('\n');
            }
        }
        let fell_back: Vec<&CellResult> = self
            .cells
            .iter()
            .filter(|c| c.accel_effective == Some(false))
            .collect();
        if !fell_back.is_empty() {
            s.push_str(&format!(
                "- ⚠️ **{}** 格「跑通了但加速档不成立」⇒ ⇒ 它们的读数是 CPU 的，**不能**当成那一档的读数：\n",
                fell_back.len()
            ));
            for c in fell_back.iter().take(8) {
                s.push_str(&format!(
                    "  - `{}` / `{}` / `{}`{}\n",
                    c.model,
                    c.backend,
                    c.accel,
                    c.accel_fallback_reason
                        .as_deref()
                        .map(|r| format!(" —— {r}"))
                        .unwrap_or_default()
                ));
            }
        }
        let backend_rows = group_cells(&self.cells, |c| c.backend.clone());
        if let Some(b) = backend_rows
            .iter()
            .filter(|r| r.usable > 0)
            .max_by_key(|r| r.usable)
        {
            s.push_str(&format!(
                "- 后端里最稳的是 `{}`：{} 格可用 / 共 {} 格\n",
                b.group, b.usable, b.cells
            ));
        }
        let accel_rows = group_cells(&self.cells, |c| c.accel.clone());
        if let Some(a) = accel_rows
            .iter()
            .filter(|r| r.usable > 0)
            .max_by_key(|r| r.usable)
        {
            s.push_str(&format!(
                "- 加速档里最稳的是 `{}`：{} 格可用 / 共 {} 格\n",
                a.group, a.usable, a.cells
            ));
        }
        let wrong: Vec<&CellResult> = self
            .cells
            .iter()
            .filter(|c| c.outcome == CellOutcome::UsableButWrongResult)
            .collect();
        if !wrong.is_empty() {
            s.push_str(&format!(
                "- **{}** 格是「跑通了但答案不对」—— 这是**模型能力**问题，不是链路问题：\n",
                wrong.len()
            ));
            for c in wrong.iter().take(10) {
                let detail = c
                    .correctness
                    .as_ref()
                    .map(|x| format!("—— {}", x.detail))
                    .unwrap_or_default();
                s.push_str(&format!(
                    "  - `{}` / `{}` / `{}`{}\n",
                    c.model, c.backend, c.accel, detail
                ));
            }
        }
        if !self.notes.is_empty() {
            s.push_str("\n报告级备注：\n\n");
            for n in &self.notes {
                s.push_str(&format!("- {n}\n"));
            }
        }
        s
    }
}

/// 表格里的一格：分母是格数，各结论各占多少。
#[derive(Debug, Clone)]
struct GroupRow {
    group: String,
    cells: usize,
    usable: usize,
    wrong: usize,
    partial: usize,
    unusable: usize,
    not_measured: usize,
    median_ttft_ms: Option<u64>,
    median_tokens_per_s: Option<f64>,
    reasons: Vec<String>,
}

fn group_cells(cells: &[CellResult], key: impl Fn(&CellResult) -> String) -> Vec<GroupRow> {
    let mut rows: BTreeMap<String, GroupRow> = BTreeMap::new();
    for c in cells {
        let g = key(c);
        let row = rows.entry(g.clone()).or_insert_with(|| GroupRow {
            group: g,
            cells: 0,
            usable: 0,
            wrong: 0,
            partial: 0,
            unusable: 0,
            not_measured: 0,
            median_ttft_ms: None,
            median_tokens_per_s: None,
            reasons: Vec::new(),
        });
        row.cells += 1;
        match c.outcome {
            CellOutcome::Usable => row.usable += 1,
            CellOutcome::UsableButWrongResult => row.wrong += 1,
            CellOutcome::Partial => row.partial += 1,
            CellOutcome::Unusable => row.unusable += 1,
            CellOutcome::NotMeasured => row.not_measured += 1,
        }
        if let Some(reason) = c.reason.as_ref() {
            let name = reason.kind.name().to_string();
            if !row.reasons.contains(&name) {
                row.reasons.push(name);
            }
        }
    }
    let mut out: Vec<GroupRow> = rows.into_values().collect();
    for row in &mut out {
        let mut ttfits: Vec<u64> = Vec::new();
        let mut tps: Vec<f64> = Vec::new();
        for c in cells.iter().filter(|c| key(c) == row.group) {
            if let Some(v) = c.median_ttft_ms() {
                ttfits.push(v);
            }
            if let Some(v) = c.median_tokens_per_s() {
                tps.push(v);
            }
        }
        row.median_ttft_ms = median_of(&ttfits);
        row.median_tokens_per_s = median_f64(&tps);
    }
    out
}

fn median_of(values: &[u64]) -> Option<u64> {
    if values.is_empty() {
        return None;
    }
    let mut v = values.to_vec();
    v.sort_unstable();
    Some(v[v.len() / 2])
}

fn median_f64(values: &[f64]) -> Option<f64> {
    if values.is_empty() {
        return None;
    }
    let mut v = values.to_vec();
    v.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    Some(v[v.len() / 2])
}

fn ms_or_unmeasured(v: Option<u64>) -> String {
    match v {
        Some(x) => x.to_string(),
        None => "未测到".to_string(),
    }
}

fn fmt_tps(v: Option<f64>) -> String {
    match v {
        Some(x) => format!("{x:.3}"),
        None => "未测到".to_string(),
    }
}

// ---------------------------------------------------------------------------
// 杂项
// ---------------------------------------------------------------------------

/// 当前 UTC 时间（ISO 8601，秒精度）。
pub fn utc_now() -> String {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    format_utc(secs)
}

/// Unix 秒 ⇒ `YYYY-MM-DDTHH:MM:SSZ`（自实现的日历换算，不引依赖）。
pub fn format_utc(secs: u64) -> String {
    let days = (secs / 86_400) as i64;
    let rem = secs % 86_400;
    let (h, m, s) = (rem / 3600, (rem % 3600) / 60, rem % 60);
    // Howard Hinnant 的 civil_from_days。
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let mut y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let mth = if mp < 10 { mp + 3 } else { mp - 9 };
    if mth <= 2 {
        y += 1;
    }
    format!("{y:04}-{mth:02}-{d:02}T{h:02}:{m:02}:{s:02}Z")
}

/// 默认 adb 路径（`%LOCALAPPDATA%/Android/Sdk/platform-tools/adb.exe`）。
pub fn default_adb_path() -> PathBuf {
    let base = std::env::var("LOCALAPPDATA").unwrap_or_default();
    PathBuf::from(base)
        .join("Android")
        .join("Sdk")
        .join("platform-tools")
        .join("adb.exe")
}

/// 默认宿主模型根（`%USERPROFILE%/.neuron/models`）。
pub fn default_model_root() -> PathBuf {
    let home = std::env::var("USERPROFILE")
        .or_else(|_| std::env::var("HOME"))
        .unwrap_or_default();
    PathBuf::from(home).join(".neuron").join("models")
}

/// 默认设备侧工作目录。
pub const DEFAULT_DEVICE_WORK_DIR: &str = "/data/local/tmp/neuron-bench";
/// 默认设备侧 neuron 二进制。
pub const DEFAULT_DEVICE_NEURON_BIN: &str = "/data/local/tmp/neuron-bench/neuron_server";
/// 默认设备侧模型根。
pub const DEFAULT_DEVICE_MODELS_ROOT: &str = "/data/local/tmp/neuron-bench/models";
/// 设备侧 neuron 绑定的回环端口（宿主用 adb forward 连它）。
///
/// ⚠️ **不要与 Node 执行器（~benchmark/tools/neuron-android-cells.mjs~，默认 18099）
/// 用同一个端口** ⇒ ⇒ 两者会抢同一个 bind ⇒ ⇒ 一方起不来，而宿主侧的
/// ~/health~ / ~/v1/test/pin~ 会打到**对方已经活着的那个实例** ⇒ ⇒ 读数是别人的。
/// ⇒ ⇒ 这里默认 18100，两边各占一个。
pub const DEFAULT_DEVICE_PORT: u16 = 18100;


// ---------------------------------------------------------------------------
// 套件：能力 ⇒ 任务
// ---------------------------------------------------------------------------

/// 套件里的一个任务（**只取**本能力要用的字段；instruction / scorer 复用仓里既有的
/// [`crate::task::Task`] 语义）。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct BenchTask {
    pub id: String,
    pub capability: String,
    pub instruction: String,
    /// 期望命中（正确性判定用）。
    #[serde(default)]
    pub expect_contains: Option<String>,
    /// 这条任务是测吞吐（长输出）还是测正确性（短输出）。
    #[serde(default)]
    pub kind: Option<String>,
}

/// 从 suite JSON 里读出任务（**额外字段用 serde_json::Value 取**，不碰
/// [`crate::task::Task`] 的既有结构 —— 那个结构没有 `deny_unknown_fields`，所以
/// suite JSON 里加 `capability` 不会让既有解析炸掉）。
pub fn tasks_from_suite_json(raw: &str) -> Result<Vec<BenchTask>, String> {
    let v: serde_json::Value =
        serde_json::from_str(raw).map_err(|e| format!("suite JSON parse failed: {e}"))?;
    let tasks = v
        .get("tasks")
        .and_then(|t| t.as_array())
        .ok_or_else(|| "suite JSON has no tasks array".to_string())?;
    let mut out = Vec::new();
    for t in tasks {
        let id = t
            .get("id")
            .and_then(|x| x.as_str())
            .ok_or_else(|| "suite task without id".to_string())?;
        let capability = t
            .get("capability")
            .and_then(|x| x.as_str())
            .map(|s| s.to_string())
            .or_else(|| capability_from_task_id(id))
            .ok_or_else(|| {
                format!("task '{id}' declares no capability and its id has no known prefix")
            })?;
        let instruction = t
            .get("instruction")
            .and_then(|x| x.as_str())
            .ok_or_else(|| format!("task '{id}' has no instruction"))?
            .to_string();
        let expect_contains = t
            .get("expect_contains")
            .and_then(|x| x.as_str())
            .map(|s| s.to_string());
        let kind = t
            .get("kind")
            .and_then(|x| x.as_str())
            .map(|s| s.to_string());
        out.push(BenchTask {
            id: id.to_string(),
            capability,
            instruction,
            expect_contains,
            kind,
        });
    }
    Ok(out)
}

/// 任务 id 前缀 ⇒ 能力（显式 `capability` 字段缺失时的回退）。
pub fn capability_from_task_id(id: &str) -> Option<String> {
    let lower = id.to_ascii_lowercase();
    const PREFIXES: &[(&str, &str)] = &[
        ("llm-", "llm"),
        ("tts-", "tts"),
        ("asr-", "asr"),
        ("embed-", "embedding"),
        ("embedding-", "embedding"),
        ("rerank-", "rerank"),
        ("vision-", "vision"),
        ("ocr-", "ocr"),
        ("vad-", "vad"),
        ("image-", "imagegen"),
    ];
    PREFIXES
        .iter()
        .find(|(p, _)| lower.starts_with(p))
        .map(|(_, c)| c.to_string())
}

// ---------------------------------------------------------------------------
// 执行层（碰设备）
// ---------------------------------------------------------------------------

/// 真机执行器的配置。
#[derive(Debug, Clone)]
pub struct BenchOptions {
    /// 矩阵路径。
    pub matrix_path: PathBuf,
    /// 套件路径。
    pub suite_path: PathBuf,
    /// 输出目录（两个报告文件都落在这里）。
    pub out_dir: PathBuf,
    /// adb 可执行文件。
    pub adb: PathBuf,
    /// 显式指定的设备序列号（`None` ⇒ 按矩阵 + 机型回退解析）。
    pub serial: Option<String>,
    /// 宿主模型根（推权重用）。
    pub model_root: PathBuf,
    /// 设备侧工作目录。
    pub device_work_dir: String,
    /// 设备侧模型根。
    pub device_models_root: String,
    /// 设备侧 neuron 二进制（相对设备侧工作目录）。
    pub device_bin: String,
    /// 设备侧端口（宿主用 `adb forward` 连它）。
    pub device_port: u16,
    /// 正式重复次数。
    pub reps: usize,
    /// 预热次数。
    pub warmup: usize,
    /// 单次 `max_tokens`。
    pub max_tokens: u32,
    /// 温度。
    pub temperature: f32,
    /// 只跑这些格（子串匹配）。
    pub only: Vec<String>,
    /// 只展开计划，不碰设备。
    pub dry_run: bool,
    /// **按后端选产物**：后端 id ⇒ 设备侧二进制名（相对设备工作目录）。
    ///
    /// ⚠️ 为什么需要：这台机上 candle 腿与 llama.cpp 腿是**两个不同的产物**
    ///    ⇒ ⇒ 一格用错二进制 ⇒ 要么起不来，要么跑的是**别的后端**（假绿）。
    ///    键是矩阵里的 `backend`（`candle` / `llamacpp` / `mnn` …）。
    pub server_bin_map: BTreeMap<String, String>,
    /// shadow 仓根（结构化产物要带着它的 commit 走 —— 快照在 neuron 仓里读）。
    pub shadow_repo: PathBuf,
    /// neuron 仓根（同上）。
    pub neuron_repo: PathBuf,
}

impl BenchOptions {
    /// 这一格该用哪个设备侧二进制。
    ///
    /// ⚠️ **优先级**：
    /// ① `server_bin_map[backend]`（按后端映射）；
    /// ② `device_bin`（全局默认）。
    ///
    /// ⚠️ 用错产物的后果不是「跑不起来」这么简单 ⇒ ⇒ 有可能**跑起来了**但跑的是
    ///    **别的后端** ⇒ ⇒ 那一格的读数是**别后端的** ⇒ ⇒ 假绿。
    pub fn device_bin_for(&self, backend: &str) -> String {
        self.server_bin_map
            .get(backend)
            .cloned()
            .unwrap_or_else(|| self.device_bin.clone())
    }
}impl Default for BenchOptions {
    fn default() -> Self {
        Self {
            matrix_path: PathBuf::from("benchmark/suites/neuron-android-matrix.json"),
            suite_path: PathBuf::from("benchmark/suites/neuron-android-e2e.json"),
            out_dir: PathBuf::from("benchmark/reports-neuron-android"),
            adb: default_adb_path(),
            serial: None,
            model_root: default_model_root(),
            device_work_dir: DEFAULT_DEVICE_WORK_DIR.to_string(),
            device_models_root: DEFAULT_DEVICE_MODELS_ROOT.to_string(),
            device_bin: "neuron_server".to_string(),
            device_port: DEFAULT_DEVICE_PORT,
            reps: 3,
            warmup: 1,
            max_tokens: 64,
            temperature: 0.0,
            only: Vec::new(),
            dry_run: false,
            server_bin_map: BTreeMap::new(),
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

/// 设备句柄（序列号 + adb 路径）。
#[derive(Debug, Clone)]
pub struct Adb {
    pub exe: PathBuf,
    pub serial: String,
}

/// `adb devices -l` 的一行 ⇒ 序列号。
///
/// ⚠️ **mDNS 的序列号里带空格**（实测：`adb-RFCW70FK31W-0kuJYy (2)._adb-tls-connect._tcp`）
/// ⇒ ⇒ **不能**按空白切（会切成 `adb-RFCW70FK31W-0kuJYy` ⇒ ⇒ 设备「找不到」）
/// ⇒ ⇒ 取「 device 」之前的**整段**。
pub fn parse_adb_device_serial(line: &str) -> Option<String> {
    let t = line.trim();
    if !t.contains(" device ") {
        return None;
    }
    let idx = t.find(" device ")?;
    let serial = t[..idx].trim();
    if serial.is_empty() {
        None
    } else {
        Some(serial.to_string())
    }
}

/// `adb devices -l` 的输出 ⇒ 在线的设备序列号列表。
pub fn parse_adb_devices(output: &str) -> Vec<String> {
    output
        .lines()
        .skip(1)
        .filter_map(parse_adb_device_serial)
        .collect()
}

/// 按「机型」在 `adb devices -l` 的输出里回退找序列号。
///
/// ⚠️ **为什么不能只写死一个序列号**：这台折叠屏走 **WiFi adb（mDNS）** ⇒ adb 守护进程
/// 一重启，设备重新注册出来的序列号就**带上了「(2)」这类后缀** ⇒ ⇒ 写死的序列号在长跑里
/// 必然中途失效 ⇒ ⇒ 解析顺序：**显式指定 ＞ 矩阵里记的那个 ＞ 按机型（`model:` / `device:`）**。
pub fn resolve_serial(
    explicit: Option<&str>,
    matrix_serial: &str,
    model: &str,
    codename: &str,
    devices_output: &str,
) -> String {
    if let Some(s) = explicit {
        return s.to_string();
    }
    let present = parse_adb_devices(devices_output);
    if !matrix_serial.is_empty() && present.iter().any(|s| s == matrix_serial) {
        return matrix_serial.to_string();
    }
    let want_model = model.trim().to_ascii_uppercase();
    let want_codename = codename.trim().to_ascii_uppercase();
    for line in devices_output.lines().skip(1) {
        let up = line.to_ascii_uppercase();
        let hit_model = !want_model.is_empty() && up.contains(&format!("MODEL:{}", want_model));
        let hit_code = !want_codename.is_empty() && up.contains(&format!("DEVICE:{}", want_codename));
        if (hit_model || hit_code)
            && let Some(s) = parse_adb_device_serial(line)
        {
            return s;
        }
    }
    // 兜底：矩阵里记的那个（即便此刻不在线，交给 adb 去报错更有信息量）。
    matrix_serial.to_string()
}

/// 一条 `adb shell` 的**原始**结果：**不管退出码**，stdout 与 stderr 都带回。
///
/// ⚠️ **为什么需要这一档**（真机踩出来的）：`cat /sys/class/thermal/thermal_zone*/temp`
/// 这类「一口气读一堆文件」的命令，**只要有任何一个文件读不了就会非 0 退出**
/// （实测这台机器有 7 个 zone 报 `Invalid argument`）⇒ ⇒ 若按退出码把 stdout 整段丢掉，
/// 就会把**已经读到的 90 多个读数一起扔掉** ⇒ ⇒ 读数变成「未测到」，
/// 而设备其实读得到 ⇒ ⇒ 退出码在这里**不代表「读不到」，只代表「有文件读不了」**。
#[derive(Debug, Clone, Default, PartialEq)]
pub struct ShellCapture {
    /// 标准输出（可能有值，也可能是空的）。
    pub stdout: String,
    /// 标准错误（诊断用：哪些文件读不了）。
    pub stderr: String,
    /// 进程退出码（`None`＝没跑起来）。
    pub exit_code: Option<i32>,
}

impl ShellCapture {
    /// 退出码是不是「成功」。
    pub fn ok(&self) -> bool {
        self.exit_code == Some(0)
    }

    /// stderr 里的行数（几条读失败线索）。
    pub fn stderr_line_count(&self) -> usize {
        self.stderr.lines().filter(|l| !l.trim().is_empty()).count()
    }
}

impl Adb {
    /// 跑一条 `adb -s <serial> ...`，**不按退出码丢 stdout**（原始结果）。
    pub async fn run_raw(&self, args: &[&str]) -> Result<ShellCapture, String> {
        let mut cmd = tokio::process::Command::new(&self.exe);
        cmd.arg("-s").arg(&self.serial);
        cmd.args(args);
        let out = cmd
            .output()
            .await
            .map_err(|e| format!("adb spawn failed: {e}"))?;
        Ok(ShellCapture {
            stdout: String::from_utf8_lossy(&out.stdout).to_string(),
            stderr: String::from_utf8_lossy(&out.stderr).to_string(),
            exit_code: out.status.code(),
        })
    }

    /// 跑一条 `adb -s <serial> ...`，返回 stdout（失败时把 stderr 带回来）。
    pub async fn run(&self, args: &[&str]) -> Result<String, String> {
        let cap = self.run_raw(args).await?;
        if cap.exit_code != Some(0) {
            return Err(format!(
                "adb {} failed ({}): {}",
                args.join(" "),
                cap.exit_code
                    .map(|c| c.to_string())
                    .unwrap_or_else(|| "signal".to_string()),
                if cap.stderr.trim().is_empty() {
                    cap.stdout.trim().to_string()
                } else {
                    cap.stderr.trim().to_string()
                }
            ));
        }
        Ok(cap.stdout)
    }

    /// `adb -s <serial> shell <cmd>`（命令串里**不许**出现 `$` —— PowerShell 会吃掉）。
    pub async fn shell(&self, cmd: &str) -> Result<String, String> {
        self.run(&["shell", cmd]).await
    }

    /// `adb -s <serial> shell <cmd>`：**不按退出码丢 stdout**（原始 stdout/stderr/退出码）。
    ///
    /// ⚠️ 给「一口气读一批文件」的命令用（见 `ShellCapture` 的说明）：
    /// 退出码非 0 **不等于**读不到。
    pub async fn shell_capture(&self, cmd: &str) -> ShellCapture {
        self.run_raw(&["shell", cmd]).await.unwrap_or_default()
    }

    /// `adb -s <serial> shell <cmd>`，失败返回空串（不抛）。
    pub async fn shell_ok(&self, cmd: &str) -> String {
        self.shell(cmd).await.unwrap_or_default()
    }
}

/// 设备上 neuron 的 `/health` 读数。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct HealthInfo {
    pub status: String,
    pub service: Option<String>,
}

/// 解析 `/health` 的 JSON。
pub fn parse_health(raw: &str) -> Option<HealthInfo> {
    let v: serde_json::Value = serde_json::from_str(raw).ok()?;
    Some(HealthInfo {
        status: v.get("status")?.as_str()?.to_string(),
        service: v
            .get("service")
            .and_then(|s| s.as_str())
            .map(|s| s.to_string()),
    })
}

/// 从流式 SSE 分片里抽内容增量。
///
/// ⚠️ neuron's 流式分片形状：`data: {"choices":[{"delta":{"content":"1"}}]}`
/// ⇒ 内容可能落在 `content` 或 `reasoning_content`（Qwen3 的思考块）。
pub fn parse_sse_delta(line: &str) -> Option<String> {
    let payload = line.trim().strip_prefix("data:")?.trim();
    if payload.is_empty() || payload == "[DONE]" {
        return None;
    }
    let v: serde_json::Value = serde_json::from_str(payload).ok()?;
    let choice = v.get("choices")?.get(0)?;
    let delta = choice.get("delta")?;
    let piece = delta
        .get("content")
        .and_then(|c| c.as_str())
        .or_else(|| delta.get("reasoning_content").and_then(|c| c.as_str()))?;
    if piece.is_empty() {
        None
    } else {
        Some(piece.to_string())
    }
}

/// 从非流式响应里抽 `usage.completion_tokens`（**权威 token 数** —— 流式面不发 usage）。
pub fn parse_completion_tokens(raw: &str) -> Option<u64> {
    let v: serde_json::Value = serde_json::from_str(raw).ok()?;
    v.get("usage")?
        .get("completion_tokens")?
        .as_u64()
}

/// 从非流式响应里抽回答正文。
pub fn parse_chat_content(raw: &str) -> Option<String> {
    let v: serde_json::Value = serde_json::from_str(raw).ok()?;
    let choice = v.get("choices")?.get(0)?;
    let msg = choice.get("message")?;
    let content = msg
        .get("content")
        .and_then(|c| c.as_str())
        .or_else(|| choice.get("text").and_then(|c| c.as_str()))?;
    Some(content.trim().to_string())
}

/// 正确性判定：输出含期望串 ⇒ 通过；出了请求但没有内容 ⇒ 失败；请求挂了 ⇒ 出错。
///
/// ⚠️ **「出了字」≠「出了人话」** ⇒ ⇒ 「可运行但结果不符」与「失败」必须分开。
pub fn judge_correctness(
    text: Option<&str>,
    expect: Option<&str>,
    request_failed: bool,
) -> Correctness {
    if request_failed {
        return Correctness {
            verdict: CorrectnessVerdict::Error,
            detail: "请求失败".to_string(),
            expect_contains: expect.map(|s| s.to_string()),
            text: None,
        };
    }
    let Some(t) = text else {
        return Correctness {
            verdict: CorrectnessVerdict::Fail,
            detail: "出了请求但没有内容".to_string(),
            expect_contains: expect.map(|s| s.to_string()),
            text: None,
        };
    };
    if t.trim().is_empty() {
        return Correctness {
            verdict: CorrectnessVerdict::Fail,
            detail: "出了请求但没有内容".to_string(),
            expect_contains: expect.map(|s| s.to_string()),
            text: Some(t.to_string()),
        };
    }
    match expect {
        Some(e) if !e.is_empty() => {
            if t.contains(e) {
                Correctness {
                    verdict: CorrectnessVerdict::Pass,
                    detail: format!("命中期望：{e}"),
                    expect_contains: Some(e.to_string()),
                    text: Some(t.to_string()),
                }
            } else {
                Correctness {
                    verdict: CorrectnessVerdict::Mismatch,
                    detail: format!("可运行但结果不符（输出里没有 {e}）"),
                    expect_contains: Some(e.to_string()),
                    text: Some(t.to_string()),
                }
            }
        }
        _ => Correctness {
            verdict: CorrectnessVerdict::Pass,
            detail: "出了内容".to_string(),
            expect_contains: None,
            text: Some(t.to_string()),
        },
    }
}

/// tok/s ＝ 权威 token 数 ÷ 解码时长（秒）。
pub fn tokens_per_second(completion_tokens: Option<u64>, decode_ms: Option<u64>) -> Option<f64> {
    let tokens = completion_tokens?;
    let decode = decode_ms?;
    if decode == 0 {
        return None;
    }
    Some(tokens as f64 / (decode as f64 / 1000.0))
}

/// tok/s 的**窗口口径** —— 机器可枚举（读者要能一眼看出这个数是怎么除出来的）。
///
/// ⚠️ **为什么要有这一栏**：有些后端**不流式**（整块到达）⇒ ⇒ 「首个 token →
///    末个 token」的解码窗口**测不到** ⇒ ⇒ tok/s 只能用**整段**窗口（请求发出 →
///    末个 token）⇒ ⇒ 两个窗口的数字**不可直接并排比** ⇒ ⇒ 口径必须落在数据里。
pub const SPEED_WINDOW_DECODE: &str = "decode";
/// 整段窗口（请求发出 → 末个 token）—— **不流式**的后端只能落这一档。
pub const SPEED_WINDOW_END_TO_END: &str = "end-to-end";

/// 一次测量的速度读数 ＋ **它用的窗口**。
///
/// ⚠️ `incremental == false`（这条腿**整块到达**）⇒ ⇒ 解码窗口不存在 ⇒ ⇒
///    tok/s 落**整段**窗口（`total_ms`）⇒ ⇒ 且 TTFT 要另量（见
///    `BenchRunner::measure_first_token`）。
pub fn speed_reading(
    incremental: bool,
    completion_tokens: Option<u64>,
    decode_ms: Option<u64>,
    total_ms: u64,
) -> (Option<f64>, &'static str) {
    if incremental {
        (
            tokens_per_second(completion_tokens, decode_ms),
            SPEED_WINDOW_DECODE,
        )
    } else {
        (
            tokens_per_second(completion_tokens, Some(total_ms)),
            SPEED_WINDOW_END_TO_END,
        )
    }
}

/// 真机执行器（每格起一个 neuron 实例 —— pin 是**启动时**读的）。
pub struct BenchRunner {
    pub adb: Adb,
    pub opts: BenchOptions,
    /// 设备侧 HTTP 客户端（走 `adb forward` 后的本地端口）。
    client: reqwest::Client,
    base: String,
    /// **原始证据登记器**（每轮一个）—— 设备侧原文原样落进 run 目录。
    ///
    /// ⚠️ `None` ⇒ 这一轮没有证据面（dry-run 或目录建不起来）⇒ ⇒ 数据里
    ///    的证据清单会是空的 ⇒ ⇒ 闸会判红（device 模式不许空清单）。
    evidence: Option<Arc<EvidenceRecorder>>,
}

impl BenchRunner {
    /// 造一个执行器（`base` 是宿主侧转发端口）。
    pub fn new(adb: Adb, opts: BenchOptions, base: String) -> Result<Self, String> {
        let client = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(600))
            .build()
            .map_err(|e| format!("http client build failed: {e}"))?;
        Ok(Self {
            adb,
            opts,
            client,
            base,
            evidence: None,
        })
    }

    /// 挂上原始证据登记器（`run_bench` 用）。
    pub fn with_evidence(mut self, evidence: Option<Arc<EvidenceRecorder>>) -> Self {
        self.evidence = evidence;
        self
    }

    /// 记一件**原始设备侧证据**（原文逐字节落盘）⇒ 返回它的登记项。
    ///
    /// ⚠️ **落盘失败不许静默**：这一层失败 ⇒ ⇒ 那一格的数据就没有出处 ⇒ ⇒
    ///    闸会判红（device 模式必须带证据清单）⇒ ⇒ 这里只报一句，不假装成功。
    fn record_evidence(
        &self,
        kind: EvidenceKind,
        label: &str,
        cell_id: &str,
        raw: &str,
    ) -> Option<EvidenceArtifact> {
        let rec = self.evidence.as_ref()?;
        match rec.record(kind, label, Some(cell_id), raw, &utc_now()) {
            Ok(a) => Some(a),
            Err(e) => {
                eprintln!("[evidence] 落盘失败：{e}");
                None
            }
        }
    }

    /// 记一件**多行**证据（每行一段原文；行分隔是宿主侧加的）。
    fn record_evidence_lines(
        &self,
        kind: EvidenceKind,
        label: &str,
        cell_id: &str,
        lines: &[String],
    ) -> Option<EvidenceArtifact> {
        let rec = self.evidence.as_ref()?;
        match rec.record_lines(kind, label, Some(cell_id), lines, &utc_now()) {
            Ok(a) => Some(a),
            Err(e) => {
                eprintln!("[evidence] 落盘失败：{e}");
                None
            }
        }
    }

    /// 起一个设备侧 neuron 实例（**必须持住这个 adb shell 子进程**：detach 之后
    /// adb 会话一断，进程组被 SIGTERM 带走 ⇒ ⇒ 请求中途空回复）。
    async fn start_neuron(
        &self,
        plan: &CellPlan,
    ) -> Result<(tokio::process::Child, Arc<Mutex<Vec<String>>>), String> {
        let mut envs: Vec<String> = plan
            .env
            .iter()
            .map(|(k, v)| format!("{k}={v}"))
            .collect();
        envs.push(format!("NEURON_PORT={}", self.opts.device_port));
        // llm 能力额外钉住模型目录（与 Node 执行器同口径）。
        if plan.capability == "llm" {
            envs.push(format!("NEURON_LLM_DEFAULT_MODEL={}", plan.model));
            envs.push(format!("NEURON_LLM_MODEL_PATH={}", plan.device_model_dir));
        }
        // ⚠️ **LD_LIBRARY_PATH 必须指向设备上的目录** —— llama.cpp / candle 的
        //    动态库（libc++_shared.so 等）在设备工作目录里 ⇒ ⇒ 不指 ⇒ 起不来 ⇒
        //    表现为「neuron 在超时内没健康」（**看起来像别的病**）。
        //    这是执行器踩过的坑之一 ⇒ 现在**以判据形式**固化在下面。
        envs.push(format!(
            "LD_LIBRARY_PATH={}:$LD_LIBRARY_PATH",
            self.opts.device_work_dir
        ));
        // ⚠️ **按后端选产物**：这台机上 candle 腿与 llama.cpp 腿是**两个不同的
        //    二进制**（`neuron_server` 与 `neuron_server_llamacpp`）⇒ ⇒ 一格
        //    用错二进制 ⇒ 要么起不来，要么跑的是**别的后端**（假绿）。
        let bin = self.opts.device_bin_for(&plan.backend);
        let cmd = format!(
            "cd {} && env {} ./{}",
            self.opts.device_work_dir,
            envs.join(" "),
            bin
        );
        let mut child = tokio::process::Command::new(&self.adb.exe)
            .arg("-s")
            .arg(&self.adb.serial)
            .arg("shell")
            .arg(&cmd)
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped())
            .kill_on_drop(true)
            .spawn()
            .map_err(|e| format!("neuron spawn failed: {e}"))?;
        // 把 stdout / stderr 抽干（否则管道写满会把子进程卡死）。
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
        Ok((child, logs))
    }

    /// 等 neuron's `/health` 变健康。
    /// 等 neuron's /health 变健康。
    ///
    /// 注意：不能只看「/health 能通」——端口上若已经活着一个**别的**实例
    /// （上一轮残留），健康检查会打到它 => => 读数是别人的 => => 所以本轮
    /// 起实例前先 kill 残留（见 run_cell），且失败时把 bind 错误原样带出来。
    async fn wait_health(&self, timeout: std::time::Duration) -> Result<(), String> {
        let deadline = std::time::Instant::now() + timeout;
        let mut last = String::new();
        while std::time::Instant::now() < deadline {
            match self
                .client
                .get(format!("{}/health", self.base))
                .timeout(std::time::Duration::from_secs(3))
                .send()
                .await
            {
                Ok(resp) if resp.status().is_success() => {
                    let body = resp.text().await.unwrap_or_default();
                    if let Some(h) = parse_health(&body) {
                        if h.status == "healthy" {
                            return Ok(());
                        }
                        last = format!("status={}", h.status);
                    } else {
                        last = body.chars().take(120).collect();
                    }
                }
                Ok(resp) => last = format!("HTTP {}", resp.status()),
                Err(e) => last = e.to_string(),
            }
            tokio::time::sleep(std::time::Duration::from_millis(700)).await;
        }
        Err(format!("neuron 在超时内没健康：{last}"))
    }

    /// 读回 pin（`GET /v1/test/pin`）。
    async fn read_pin(&self) -> Option<serde_json::Value> {
        let resp = self
            .client
            .get(format!("{}/v1/test/pin", self.base))
            .timeout(std::time::Duration::from_secs(20))
            .send()
            .await
            .ok()?;
        if !resp.status().is_success() {
            return None;
        }
        resp.json::<serde_json::Value>().await.ok()
    }

    /// 流式测一次（TTFT ＝ 请求发出 → **第一个内容 token**）。
    async fn measure_stream(&self, model: &str, prompt: &str) -> StreamMeasurement {
        let body = serde_json::json!({
            "model": model,
            "messages": [{"role": "user", "content": prompt}],
            "max_tokens": self.opts.max_tokens,
            "temperature": self.opts.temperature,
            "stream": true,
        });
        let t0 = std::time::Instant::now();
        let resp = match self
            .client
            .post(format!("{}/v1/chat/completions", self.base))
            .json(&body)
            .send()
            .await
        {
            Ok(r) => r,
            Err(e) => {
                return StreamMeasurement {
                    ok: false,
                    http_status: None,
                    error: Some(e.to_string()),
                    ..Default::default()
                }
            }
        };
        let status = resp.status().as_u16();
        if !resp.status().is_success() {
            let body = resp.text().await.unwrap_or_default();
            return StreamMeasurement {
                ok: false,
                http_status: Some(status),
                error: Some(body.chars().take(600).collect()),
                ..Default::default()
            };
        }
        let mut resp = resp;
        let mut t_first: Option<std::time::Duration> = None;
        let mut text = String::new();
        let mut chunk_count = 0usize;
        let mut buf = String::new();
        loop {
            let chunk = match resp.chunk().await {
                Ok(Some(c)) => c,
                Ok(None) => break,
                Err(e) => {
                    return StreamMeasurement {
                        ok: false,
                        http_status: Some(status),
                        error: Some(e.to_string()),
                        ttft_ms: t_first.map(|d| d.as_millis() as u64),
                        decode_ms: None,
                        total_ms: t0.elapsed().as_millis() as u64,
                        chunk_count,
                        text: text.trim().to_string(),
                    }
                }
            };
            buf.push_str(&String::from_utf8_lossy(&chunk));
            while let Some(idx) = buf.find('\n') {
                let line: String = buf.drain(..=idx).collect();
                if let Some(piece) = parse_sse_delta(&line) {
                    chunk_count += 1;
                    if t_first.is_none() {
                        t_first = Some(t0.elapsed());
                    }
                    text.push_str(&piece);
                }
            }
        }
        let total = t0.elapsed();
        let ttft = t_first.map(|d| d.as_millis() as u64);
        let decode = t_first.map(|d| (total - d).as_millis() as u64);
        StreamMeasurement {
            ok: true,
            http_status: Some(status),
            error: None,
            ttft_ms: ttft,
            decode_ms: decode,
            total_ms: total.as_millis() as u64,
            chunk_count,
            text: text.trim().to_string(),
        }
    }

    /// 量「首个 token 到达时间」—— 给**不流式**的后端用。
    ///
    /// ⚠️ **为什么要有这一条**：有些后端**整块到达**（首个 token 与末个 token 同时到）
    ///    ⇒ ⇒ 流式面量不到「首个 token」⇒ ⇒ 若把「整段耗时」当 TTFT ⇒ ⇒ 那一栏
    ///    是**假的** ⇒ ⇒ 改发一个**只允许出 1 个 token** 的请求：它的耗时＝prefill ＋
    ///    首个 token ⇒ ⇒ 与流式那一档的 TTFT 是**同一个物理量** ⇒ ⇒ 两档可比。
    async fn measure_first_token(&self, model: &str, prompt: &str) -> Option<u64> {
        let body = serde_json::json!({
            "model": model,
            "messages": [{"role": "user", "content": prompt}],
            "max_tokens": 1,
            "temperature": self.opts.temperature,
            "stream": false,
        });
        let t0 = std::time::Instant::now();
        let resp = self
            .client
            .post(format!("{}/v1/chat/completions", self.base))
            .json(&body)
            .send()
            .await
            .ok()?;
        if !resp.status().is_success() {
            return None;
        }
        let _ = resp.json::<serde_json::Value>().await.ok()?;
        Some(t0.elapsed().as_millis() as u64)
    }

    /// 非流式测一次（拿**权威**的 `usage.completion_tokens`）。
    async fn measure_no_stream(&self, model: &str, prompt: &str) -> NoStreamMeasurement {
        let body = serde_json::json!({
            "model": model,
            "messages": [{"role": "user", "content": prompt}],
            "max_tokens": self.opts.max_tokens,
            "temperature": self.opts.temperature,
            "stream": false,
        });
        let t0 = std::time::Instant::now();
        let resp = match self
            .client
            .post(format!("{}/v1/chat/completions", self.base))
            .json(&body)
            .send()
            .await
        {
            Ok(r) => r,
            Err(e) => {
                return NoStreamMeasurement {
                    ok: false,
                    http_status: None,
                    error: Some(e.to_string()),
                    total_ms: 0,
                    completion_tokens: None,
                    finish_reason: None,
                    text: String::new(),
                }
            }
        };
        let status = resp.status().as_u16();
        let body = resp.text().await.unwrap_or_default();
        if !(200..300).contains(&status) {
            return NoStreamMeasurement {
                ok: false,
                http_status: Some(status),
                error: Some(body.chars().take(600).collect()),
                total_ms: t0.elapsed().as_millis() as u64,
                completion_tokens: None,
                finish_reason: None,
                text: String::new(),
            };
        }
        let finish_reason = serde_json::from_str::<serde_json::Value>(&body)
            .ok()
            .and_then(|v| {
                v.get("choices")?
                    .get(0)?
                    .get("finish_reason")?
                    .as_str()
                    .map(|s| s.to_string())
            });
        NoStreamMeasurement {
            ok: true,
            http_status: Some(status),
            error: None,
            total_ms: t0.elapsed().as_millis() as u64,
            completion_tokens: parse_completion_tokens(&body),
            finish_reason,
            text: parse_chat_content(&body).unwrap_or_default(),
        }
    }

    /// 扫设备上的权重目录 ⇒ 权重件身份（**逐文件** sha256 ＋ 字节数）。
    ///
    /// ⚠️ **为什么在设备侧采**：宿主模型库里常常只有原始档；量化档
    ///    （`-q8_0` / `-q4_k_m` …）**只在设备上** ⇒ ⇒ 宿主扫不到 ⇒ ⇒
    ///    身份会落 `unknown` ⇒ ⇒ 「同一模型的多量化档分不出」这件事就复发。
    ///
    /// ⚠️ **读不到就返回 `None`**（**不编** sha256、**不编** 字节数）⇒ ⇒
    ///    cell id 的权重段落 `unknown`。
    pub async fn scan_device_weights(
        &self,
        device_model_dir: &str,
    ) -> Option<crate::neuron_android_data::WeightArtifact> {
        // ① 文件清单 ＋ 大小。
        //    ⚠️ **`-L`（跟随软链）是必须的** —— 这台机上**模型目录大多是软链**
        //    （`models/llm/qwen2.5-0.5b-q4_k_m -> ../candle/qwen2.5-0.5b-q4_k_m`）
        //    ⇒ ⇒ 不带 `-L` 的 `ls -l` 列的是**软链本身**（一行 `lrwxrwxrwx … -> …`）
        //    ⇒ ⇒ 逐文件清单为空 ⇒ ⇒ sha256 与字节数都拿不到 ⇒ ⇒ **权重件身份落 unknown**
        //    ⇒ ⇒ 而「身份 unknown」在 cell id 里长得跟「有身份」一样 ⇒ ⇒ 假绿。
        let listing = self
            .adb
            .shell_ok(&format!("ls -lL {} 2>/dev/null", device_model_dir))
            .await;
        if listing.trim().is_empty() {
            return None;
        }
        // ② 逐文件 sha256（`sha256sum`；设备上没有这个命令 ⇒ 落到 ③）。
        let hashes = self
            .adb
            .shell_ok(&format!(
                "cd {} && sha256sum * 2>/dev/null",
                device_model_dir
            ))
            .await;
        let combined = format!("{}\n---\n{}", listing, hashes);
        let triples =
            crate::neuron_android_weight::parse_device_weight_listing(&combined);
        if triples.is_empty() {
            return None;
        }
        // ---- ③ 量化 / dtype：**从权重件本身读**（目录名只是「自称」）----
        // ⚠️ 为什么不能只认目录名：GGUF 档的目录名**可能**与文件里真实的
        //    `general.file_type` 不一致（推过去时改名、手工重命名都会发生）⇒ ⇒
        //    目录名只是「自称」⇒ ⇒ **权重件自己说的**才算数 ⇒ ⇒ 认不出就落 unknown
        //    （**不编**）。
        let mut quant: Option<String> = None;
        let mut dtype: Option<String> = None;
        // ③a GGUF：读文件头 ⇒ `general.file_type`（llama.cpp 的权威编号）。
        if let Some(head) = self.device_file_head(device_model_dir, "model.gguf", 65536).await {
            if let Some(ft) = crate::neuron_android_weight::parse_gguf_file_type(&head) {
                quant = crate::neuron_android_weight::gguf_file_type_name(ft)
                    .map(|s| s.to_string());
            }
        }
        // ③b safetensors 腿：`config.json` 的 `torch_dtype`。
        let cfg = self
            .adb
            .shell_ok(&format!("cat {}/config.json 2>/dev/null", device_model_dir))
            .await;
        if !cfg.trim().is_empty() {
            dtype = crate::neuron_android_weight::parse_torch_dtype(&cfg);
        }
        // ③b' MNN 腿：权重件**既不是** GGUF、**也不是** safetensors ⇒ ⇒
        //      `general.file_type` 与 `torch_dtype` 都读不到 ⇒ ⇒ 量化口径必须走
        //      MNN 自己的文件：图的 JSON 导出（`llm.mnn.json`）⇒ ⇒ **整件**口径；
        //      没有图 JSON 时退到 `llm_config.json` 的 `tie_embeddings` ⇒ ⇒
        //      **局部**口径（只覆盖那一组张量 ⇒ ⇒ 留痕里写明）。
        let mut mnn_note: Option<String> = None;
        let is_mnn = triples.iter().any(|(n, _, _)| n == "llm.mnn");
        if is_mnn {
            let graph = self
                .adb
                .shell_ok(&format!("cat {}/llm.mnn.json 2>/dev/null", device_model_dir))
                .await;
            if !graph.trim().is_empty() {
                let q = crate::neuron_android_weight::parse_mnn_graph_quant(&graph);
                quant = q.quantization.or(quant);
                dtype = q.dtype.or(dtype);
                mnn_note = q.note;
            } else {
                let mnn_cfg = self
                    .adb
                    .shell_ok(&format!("cat {}/llm_config.json 2>/dev/null", device_model_dir))
                    .await;
                if !mnn_cfg.trim().is_empty() {
                    let q = crate::neuron_android_weight::parse_mnn_llm_config_quant(&mnn_cfg);
                    quant = q.quantization.or(quant);
                    dtype = q.dtype.or(dtype);
                    mnn_note = q.note;
                }
            }
        }
        // ③c 兜底：目录名（**自称**）—— 只在权重件本身没给出时用。
        let dir_quant = crate::neuron_android_weight::quantization_of_dir_name(
            std::path::Path::new(device_model_dir),
        );
        // ⚠️ **自称 vs 真值要对质**：目录名与文件里的 `general.file_type` 不一致
        //    ⇒ ⇒ **留痕**（写进 weight.note）⇒ ⇒ 「谁在撒谎」在数据里看得见。
        //    ⚠️ 这条对质真的抓到过：权重目录自称 `-q8_0`，而文件里的 file_type 是 7
        //    （上游 `Q8_0 = 7`）⇒ ⇒ 当时那张映射表抄错了 ⇒ ⇒ 抄错当场暴露。
        // ⚠️ 留痕可以有多条（自称 vs 真值 ＋ 口径出处）⇒ ⇒ 逐条并起来。
        let mut notes: Vec<String> = Vec::new();
        if let (Some(f), Some(d)) = (quant.as_ref(), dir_quant.as_ref())
            && f != d
        {
            notes.push(format!(
                "⚠️ 目录名自称量化档是 {d}，权重文件里的 general.file_type 说是 {f} ⇒ ⇒ 两者不一致 ⇒ ⇒ **以文件为准**（目录名只是自称）"
            ));
        }
        if let Some(n) = mnn_note {
            notes.push(n);
        }
        if quant.is_none() {
            quant = dir_quant;
        }
        let mut art = crate::neuron_android_weight::weight_artifact_from_triples(
            &triples,
            quant,
            dtype,
            Some(device_model_dir.to_string()),
        )?;
        art.note = if notes.is_empty() {
            None
        } else {
            Some(notes.join(" ｜ "))
        };
        Some(art)
    }

    /// 读设备上某个文件的**头若干字节**（真读 ⇒ 用来解析 GGUF 的 `general.file_type`）。
    ///
    /// ⚠️ 设备上没有 `xxd`（toybox 不带）⇒ 用 `od -An -tx1`（hex）⇒ ⇒ 宿主再解回字节。
    ///    读不到（文件不在 / 没有 od）⇒ 落 `None` ⇒ ⇒ 调用方据实落 unknown（**不编**）。
    async fn device_file_head(&self, dir: &str, file: &str, bytes: usize) -> Option<Vec<u8>> {
        let raw = self
            .adb
            .shell_ok(&format!(
                "od -An -tx1 -N {} {}/{} 2>/dev/null",
                bytes, dir, file
            ))
            .await;
        let out = crate::neuron_android_weight::parse_hex_bytes(&raw);
        if out.is_empty() {
            None
        } else {
            Some(out)
        }
    }

    /// 读一次设备 `/proc/stat` 的**原文**（真读；读不到 ⇒ 空串）。
    ///
    /// ⚠️ 这一层是「证据」：设备 CPU 忙碌率是**两次快照之差** ⇒ ⇒ 光有差值
    ///    没有两点原文 ⇒ ⇒ 复核的人**算不出**那个差值 ⇒ ⇒ 原文必须留。
    pub async fn read_proc_stat_raw(&self) -> String {
        self.adb.shell_ok("cat /proc/stat").await
    }

    /// 设备 MemTotal（字节）—— **实测**（读 /proc/meminfo；读不到 ⇒ None）。
    ///
    /// ⚠️ 为什么要有：模型族实现那一族在设备上只能走 CPU 腿 ⇒ ⇒ 那一腿要多少
    ///    常驻内存是「装不装得下」的唯一判据 ⇒ ⇒ 必须是**设备自己的**数
    ///    （拿宿主机的内存冒充设备的 ⇒ 就是修饰数字）。
    pub async fn device_meminfo_raw(&self) -> String {
        self.adb.shell_ok("cat /proc/meminfo 2>/dev/null").await
    }

    /// 读一次设备 `/proc/stat` 的 CPU 累计时间（**真读**，读不到 ⇒ `None`）。
    ///
    /// ⚠️ 这一格是「**设备自己**的 CPU 忙碌率」——宿主机的忙碌率跟这一格无关，
    /// 拿宿主机的数字冒充设备的 ⇒ 就是修饰数字。
    pub async fn read_cpu_times(&self) -> Option<CpuTimes> {
        let raw = self.read_proc_stat_raw().await;
        parse_proc_stat(&raw)
    }

    /// 采一次设备遥测。
    ///
    /// ⚠️ **`server_bin` 必须传这一格**真正跑的那个产物名**（不是写死 `neuron_server`）
    ///    —— 这台机上 candle 腿是 `neuron_server`、llama.cpp 腿是 `neuron_server_llamacpp`
    ///    ⇒ ⇒ 写死一个名字 ⇒ ⇒ `pidof` 找不到 pid ⇒ ⇒ **内存读数整栏空**（VmRSS/VmHWM）
    ///    ⇒ ⇒ 而「显存那栏写着没占 GPU、内存那栏空着」两件事看起来一样 ⇒ ⇒ 假绿。
    /// 起一个后台采样器：在**负载窗口里**轮询 kgsl 的 `gpubusy`。
    ///
    /// ⚠️ 为什么不能只在跑完之后读一次：`gpubusy` 给的是**最近一个采样区间**
    ///    的计数 ⇒ ⇒ 跑完之后 GPU 已经空闲 ⇒ ⇒ 读成 0 ⇒ ⇒ 假读数。
    async fn start_gpu_busy_sampler(&self) -> GpuBusySampler {
        let adb = self.adb.clone();
        let stop = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
        let stop2 = stop.clone();
        let handle = tokio::spawn(async move {
            let mut max: Option<f64> = None;
            // ⚠️ **采样序列要留原文**（不只留一个最大值）⇒ ⇒ 「GPU 忙碌率 88%」
            //    这个数才能被复核（只看百分比 ⇒ ⇒ 无从知道它是哪一次采到的）。
            let mut samples: Vec<(u64, String)> = Vec::new();
            while !stop2.load(std::sync::atomic::Ordering::Relaxed) {
                let raw = adb
                    .shell_ok("cat /sys/class/kgsl/kgsl-3d0/gpubusy 2>/dev/null")
                    .await;
                let trimmed = raw.trim().to_string();
                if let Some(p) = parse_gpu_busy_ratio(&raw) {
                    max = Some(max.map_or(p, |m: f64| m.max(p)));
                }
                if !trimmed.is_empty() {
                    let unix_ms = std::time::SystemTime::now()
                        .duration_since(std::time::UNIX_EPOCH)
                        .map(|d| d.as_millis() as u64)
                        .unwrap_or(0);
                    samples.push((unix_ms, trimmed));
                }
                tokio::time::sleep(std::time::Duration::from_millis(400)).await;
            }
            GpuBusySamples { max, samples }
        });
        GpuBusySampler { stop, handle }
    }

    /// 采一次设备遥测（**原文同时落盘** ⇒ ⇒ 下游数值有出处）。
    ///
    /// ⚠️ `phase`（`baseline` / `load`）与 `cell_id` 只进**证据登记项**
    ///    ⇒ ⇒ 遥测字段本身的解析口径一个字没改。
    async fn collect_telemetry(
        &self,
        server_bin: &str,
        phase: &str,
        cell_id: &str,
    ) -> (DeviceTelemetry, Vec<EvidenceArtifact>) {
        let mut t = DeviceTelemetry::default();
        let mut evidence: Vec<EvidenceArtifact> = Vec::new();
        let pid_raw = self
            .adb
            .shell_ok(&format!("pidof {server_bin}"))
            .await
            .trim()
            .to_string();
        let pid = pid_raw
            .split_whitespace()
            .next()
            .and_then(|s| s.parse::<u32>().ok());
        t.pid = pid;

        let gpu_busy = self
            .adb
            .shell_ok("cat /sys/class/kgsl/kgsl-3d0/gpu_busy_percentage 2>/dev/null")
            .await;
        t.gpu_busy_percent = parse_gpu_busy_percent(&gpu_busy);
        // ⚠️ **原文落盘**（单次读数也是证据：它能解释「为什么这一格是 0」）。
        if let Some(a) =
            self.record_evidence(EvidenceKind::KgslGpuBusyPercentage, phase, cell_id, &gpu_busy)
        {
            evidence.push(a);
        }
        // ⚠️ 这一条**不落盘**：负载窗口内的**采样序列**才是权威的那一件（已落盘）
        //    ⇒ ⇒ 这里只留一个单次读数供报告参考 ⇒ ⇒ 不与采样序列抢「出处」这个位置。
        let gpubusy = self
            .adb
            .shell_ok("cat /sys/class/kgsl/kgsl-3d0/gpubusy 2>/dev/null")
            .await
            .trim()
            .to_string();
        if !gpubusy.is_empty() {
            t.gpu_busy_raw = Some(gpubusy);
        }

        let gpu = self.adb.shell_ok("dumpsys gpu").await;
        // ⚠️ **dumpsys gpu 的完整输出原样落盘** ⇒ ⇒ per-proc 行（`Proc <pid> total: <bytes>`）
        //    的原文**留得住** ⇒ ⇒ 「这一格的显存是多少」可以被复核。
        if let Some(a) = self.record_evidence(EvidenceKind::DumpsysGpu, phase, cell_id, &gpu) {
            evidence.push(a);
        }
        let (global, proc_bytes) = parse_gpu_mem(&gpu, pid);
        t.gpu_mem_global_bytes = global;
        t.gpu_mem_proc_bytes = proc_bytes;
        t.gpu_mem_proc_listed = proc_bytes.is_some();

        let battery = self.adb.shell_ok("dumpsys battery").await;
        let b = parse_battery(&battery);
        t.battery_level_percent = b.level_percent;
        t.battery_temperature_deci_c = b.temperature_deci_c;
        t.battery_voltage_mv = b.voltage_mv;
        t.battery_ac_powered = b.ac_powered;
        t.battery_usb_powered = b.usb_powered;

        // ⚠️ **读所有热区**（不是只有 zone0）：真机上 zone0 是**电池**热区
        // （实测 55.5℃），CPU 热区在别的 zone ⇒ ⇒ 只读 zone0 会把「电池温度」
        // 当成「芯片温度」报出去。
        //
        // ⚠️ **走 `shell_capture` 而不是 `shell_ok`**：这台机器有 7 个 zone 读不了
        // （`cat` 报 `Invalid argument` ⇒ 退出码非 0）⇒ ⇒ 按退出码丢 stdout 的话，
        // **已经读到的 90 多个读数会被整段扔掉** ⇒ ⇒ 温度就变成「未测到」（设备其实读得到）。
        // 这里把 stderr 留着，只用来数「有几个 zone 读失败」。
        let thermal = self
            .adb
            .shell_capture("cat /sys/class/thermal/thermal_zone*/temp")
            .await;
        let failed_zones = thermal.stderr_line_count();
        let (thermal_mc, thermal_note) = summarize_thermal(&thermal.stdout, failed_zones);
        t.thermal_zone_mc = thermal_mc;
        if let Some(note) = thermal_note {
            t.unmeasured.push(note);
        }

        let current = self
            .adb
            .shell_ok("cat /sys/class/power_supply/max77705-fuelgauge/current_now 2>/dev/null")
            .await;
        t.current_ua = parse_current_ua(&current);
        if t.current_ua.is_none() {
            t.unmeasured.push(
                "功耗（瞬时电流）：未测到 —— 设备 fuelgauge 没有 current_now（只有 device/fg_data/online/power/subsystem/type/uevent/wakeup84）"
                    .to_string(),
            );
        }

        if let Some(pid) = pid {
            let status = self.adb.shell_ok(&format!("cat /proc/{pid}/status")).await;
            // ⚠️ **内存读数的出处**（VmRSS / VmHWM 那一段的原文）。
            if let Some(a) = self.record_evidence(EvidenceKind::ProcStatus, phase, cell_id, &status)
            {
                evidence.push(a);
            }
            let (rss, hwm) = parse_proc_status_mem(&status);
            t.proc_rss_kb = rss;
            t.proc_hwm_kb = hwm;
        } else {
            t.unmeasured.push(format!(
                "进程内存：未测到 —— pidof {server_bin} 没有拿到 pid（这一格跑的是哪份产物，就问哪份产物）"
            ));
        }

        let cpuinfo = self.adb.shell_ok("dumpsys cpuinfo | head -12").await;
        t.other_process_load = parse_other_process_load(&cpuinfo);

        if t.gpu_mem_proc_bytes.is_none() {
            t.unmeasured.push(
                "本进程显存：未测到 —— 进程不在 dumpsys gpu 的 Proc 列表里（这一格没有 GPU 分配）"
                    .to_string(),
            );
        }
        (t, evidence)
    }
}

/// 负载窗口内的 GPU 忙碌率采样器（后台轮询 kgsl `gpubusy`，取窗口内**最大**忙碌占比）。
pub struct GpuBusySampler {
    stop: std::sync::Arc<std::sync::atomic::AtomicBool>,
    handle: tokio::task::JoinHandle<GpuBusySamples>,
}

impl GpuBusySampler {
    /// 停采样并交出窗口内的最大忙碌占比 ＋ **采样序列原文**。
    pub async fn stop(self) -> GpuBusySamples {
        self.stop
            .store(true, std::sync::atomic::Ordering::Relaxed);
        self.handle
            .await
            .unwrap_or_else(|_| GpuBusySamples::default())
    }
}

/// 负载窗口内的 kgsl 采样结果。
#[derive(Debug, Clone, Default, PartialEq)]
pub struct GpuBusySamples {
    /// 窗口内的**最大**忙碌占比（%）—— 那是这一格报出去的那个数。
    pub max: Option<f64>,
    /// 采样序列（unix 毫秒 ＋ 原始读数）—— **原文**留在这里，不只留一个最大值。
    pub samples: Vec<(u64, String)>,
}

/// 流式一次测量的读数。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct StreamMeasurement {
    pub ok: bool,
    pub http_status: Option<u16>,
    pub error: Option<String>,
    pub ttft_ms: Option<u64>,
    pub decode_ms: Option<u64>,
    pub total_ms: u64,
    pub chunk_count: usize,
    pub text: String,
}

/// 非流式一次测量的读数。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct NoStreamMeasurement {
    pub ok: bool,
    pub http_status: Option<u16>,
    pub error: Option<String>,
    pub total_ms: u64,
    pub completion_tokens: Option<u64>,
    pub finish_reason: Option<String>,
    pub text: String,
}

// ---------------------------------------------------------------------------
// 一格怎么跑
// ---------------------------------------------------------------------------

/// 跑一格（**单格异常不许拖垮整轮** ⇒ 异常被隔离成「不可用 + 原因」）。
pub async fn run_cell(
    runner: &BenchRunner,
    plan: &CellPlan,
    matrix_cell: &MatrixCell,
    tasks: &[BenchTask],
) -> Result<CellResult, String> {
    let mut result = CellResult {
        cell_id: plan.cell_id.clone(),
        model: plan.model.clone(),
        capability: plan.capability.clone(),
        backend: plan.backend.clone(),
        accel: plan.accel.clone(),
        accel_env: plan.accel_env.clone(),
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

    // ① 矩阵已经判死的组合（渠道带不了这个后端）—— 原样带过来，占一行。
    if let Some(reason) = &plan.precheck {
        result.reason = Some(reason.clone());
        result.outcome = match reason.kind {
            ReasonKind::NotInChannel
            | ReasonKind::AccelUnavailable
            | ReasonKind::NotWired
            | ReasonKind::NotInNeuron => CellOutcome::Unusable,
            _ => CellOutcome::NotMeasured,
        };
        return Ok(result);
    }

    // ② 这一格的能力，套件里有没有对应任务 ⇒ 没有就「没东西可测」。
    let cell_tasks: Vec<&BenchTask> = tasks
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
        return Ok(result);
    }

    // ③ 设备上有没有这枚模型的权重。
    if let Err((reason, evidence_refs)) = ensure_weights(runner, plan).await {
        result.reason = Some(reason);
        result.evidence_refs = evidence_refs;
        result.outcome = CellOutcome::Unusable;
        return Ok(result);
    }

    // ④ 起一个专属实例（pin 是启动时读的）。
    //
    // ⚠️ **先清残留**：上一轮的 neuron_server 若还活着（adb 会话断了它也可能还挂着），
    // 就会占住端口 ⇒ ⇒ 本次 bind 失败 ⇒ 而宿主侧的健康检查会打到**那个旧实例**
    // ⇒ ⇒ 读数是别人的（上一轮那一格的 pin）。
    runner.adb.shell_ok("killall neuron_server").await;
    tokio::time::sleep(std::time::Duration::from_millis(800)).await;
    let (mut child, logs) = match runner.start_neuron(plan).await {
        Ok(v) => v,
        Err(e) => {
            result.reason = Some(Reason {
                kind: ReasonKind::ServerStartFailed,
                detail: e,
            });
            result.outcome = CellOutcome::Unusable;
            return Ok(result);
        }
    };

    let outcome = run_cell_with_neuron(runner, plan, &mut result, &cell_tasks).await;

    // 收摊：neuron 起来后可能被 SIGTERM 带走，但**主动杀**更干净。
    // 显式 drop：shell_ok 返回 future，丢弃它等于「还没跑就扔了」。
    drop(runner.adb.shell_ok("killall neuron_server"));
    let _ = child.start_kill();
    let _ = child.wait().await;

    result.outcome = outcome;
    // server log 尾部（起不来的时候是最有用的线索）。
    let tail: String = logs
        .lock()
        .map(|l| l.concat())
        .unwrap_or_default()
        .chars()
        .rev()
        .take(400)
        .collect::<String>()
        .chars()
        .rev()
        .collect();
    if !tail.trim().is_empty() {
        result.notes.push(format!("server log 尾部：{tail}"));
    }
    Ok(result)
}

/// 宿主模型根下这枚模型的**候选目录**（按优先级）。
///
/// ⚠️ **模型 id 可能带斜杠**（矩阵里如 `Qwen/Qwen3-0.6B`）⇒ ⇒ 目录是**多级**的
/// （`<root>/llm/Qwen/Qwen3-0.6B`）⇒ ⇒ 不能按「文件名」拼，要按路径拼。
///
/// ⚠️ neuron's 腿还把一部分模型放在**引擎专属目录**下（如 `burn/voxcpm2`、
/// `gemma2/embeddinggemma-2`）⇒ ⇒ 候选里也带上 backend 目录。
pub fn host_model_candidates(
    model_root: &Path,
    capability: &str,
    model: &str,
    backend: &str,
) -> Vec<PathBuf> {
    let mut out: Vec<PathBuf> = Vec::new();
    let mut push = |p: PathBuf| {
        if !out.contains(&p) {
            out.push(p);
        }
    };
    // ① <root>/<capability>/<model>（model 带斜杠 ⇒ 多级）。
    push(model_root.join(capability).join(model));
    // ② <root>/<backend>/<model>（引擎专属目录：burn/、gemma2/ …）。
    push(model_root.join(backend).join(model));
    // ③ <root>/<model>（兜底）。
    push(model_root.join(model));
    out
}

/// 从 /proc/meminfo 的**原文**里解析 MemTotal（字节）。
///
/// ⚠️ **只认 MemTotal 那一行**（kB ⇒ × 1024）⇒ ⇒ 别的行不猜。
pub fn parse_mem_total_bytes(raw: &str) -> Option<u64> {
    for line in raw.lines() {
        let Some(rest) = line.strip_prefix("MemTotal:") else {
            continue;
        };
        let kb: u64 = rest.trim().trim_end_matches(" kB").trim().parse().ok()?;
        return Some(kb * 1024);
    }
    None
}

/// **模型族实现**那一格在设备上的实情（权重在哪 ＋ 设备装不装得下）。
///
/// ⚠️ **为什么要有这一段**：「宿主模型根下没有这枚模型的权重」那句**只对标准
///    布局成立**（能力槽/模型 id）⇒ ⇒ 而模型族实现的权重在**自己那族目录**里
///    （neuron 用 NEURON_分派目标_SHARD_DIR 指）⇒ ⇒ 不补这一段 ⇒ ⇒ 读者会以为
///    宿主连权重都没有 ⇒ ⇒ 而实际上宿主那枚就在那儿。
///
/// ⚠️ **为什么还要说「装不装得下」**：这一族在设备上**没有 CUDA** ⇒ ⇒ 只剩
///    CPU/F32 那条腿 ⇒ ⇒ 而那条腿的常驻需求是「推过去也跑不起来」的唯一判据。
async fn family_variant_note(runner: &BenchRunner, plan: &CellPlan) -> Option<(String, Option<String>)> {
    if plan.dispatch == plan.backend {
        return None;
    }
    let family_dir = runner.opts.model_root.join(&plan.dispatch);
    let mut s = format!(
        "这一格跑的是**模型族实现**（分派目标 = {dispatch}，不是后端轴上的 {backend}）⇒ ⇒ 这一族的权重**不在** 能力槽/模型 id 那个布局里（neuron 用 NEURON_{env}_SHARD_DIR 指）⇒ ⇒ 宿主那枚在 {dir}",
        dispatch = plan.dispatch,
        backend = plan.backend,
        env = plan.dispatch.to_uppercase(),
        dir = family_dir.display(),
    );
    // 宿主那枚权重在不在？在 ⇒ 把分片的实际大小写出来（**实测**，不是目录名自称）。
    let mut shards: Vec<(String, u64)> = Vec::new();
    if let Ok(rd) = std::fs::read_dir(&family_dir) {
        for e in rd.flatten() {
            if let Ok(md) = e.metadata() {
                if md.is_file() && e.file_name().to_string_lossy().ends_with(".safetensors") {
                    shards.push((e.file_name().to_string_lossy().to_string(), md.len()));
                }
            }
        }
    }
    if !shards.is_empty() {
        shards.sort();
        let total: u64 = shards.iter().map(|(_, b)| *b).sum();
        s.push_str(&format!(
            "（分片 {}，合计 {:.2} GB）",
            shards
                .iter()
                .map(|(n, b)| format!("{n}={:.2} GB", *b as f64 / 1024.0 / 1024.0 / 1024.0))
                .collect::<Vec<_>>()
                .join("、"),
            total as f64 / 1024.0 / 1024.0 / 1024.0
        ));
    }
    // 这一族在设备上的腿（**按族登记**；需求数字来自 neuron 源码注释）。
    let leg = match plan.dispatch.as_str() {
        "mage_vl" => Some(
            "这一族在设备上**没有 CUDA**（设备没有 NVIDIA 运行时）⇒ ⇒ 只剩 CPU/F32 那条腿 ⇒ ⇒ 而那条腿要 ~18 GB 常驻（neuron:src/mage_vl/runtime.rs 的 resolve_device() 注释：~18 GB resident for the 4B text tower — needs a 32 GB host）",
        ),
        _ => None,
    };
    let mut evidence_id = None;
    if let Some(leg) = leg {
        // ⚠️ **那个内存数要有出处** ⇒ ⇒ 设备 /proc/meminfo 的**原文**落盘。
        let raw = runner.device_meminfo_raw().await;
        if let Some(mem) = parse_mem_total_bytes(&raw) {
            s.push_str(&format!(
                "｜{leg} ⇒ ⇒ 而设备 MemTotal 只有 {gb:.2} GB（**实测**：/proc/meminfo，原文见证据）⇒ ⇒ 装不下 ⇒ ⇒ 这一格在设备上**不可用**（⇒ ⇒ 本轮不把那几 GB 分片推过去 —— 推过去也跑不起来）",
                gb = mem as f64 / 1024.0 / 1024.0 / 1024.0
            ));
            if let Some(a) = runner.record_evidence(
                EvidenceKind::ProcMeminfo,
                "device",
                &plan.cell_id,
                &raw,
            ) {
                evidence_id = Some(a.id);
            }
        }
    }
    Some((s, evidence_id))
}

/// 确保设备上有这枚模型的权重（宿主有就推过去；**同一枚模型只推一次**）。
async fn ensure_weights(
    runner: &BenchRunner,
    plan: &CellPlan,
) -> Result<Vec<String>, (Reason, Vec<String>)> {
    // 设备上已经有了 ⇒ 不用推。
    if !runner
        .adb
        .shell_ok(&format!("ls -d {} 2>/dev/null", plan.device_model_dir))
        .await
        .trim()
        .is_empty()
    {
        return Ok(Vec::new());
    }
    // 宿主有 ⇒ 推过去。
    let candidates = host_model_candidates(
        &runner.opts.model_root,
        &plan.capability,
        &plan.model,
        &plan.backend,
    );
    let Some(src) = candidates.iter().find(|p| p.is_dir()).cloned() else {
        let mut detail = format!(
            "宿主模型根 {} 下没有这枚模型的权重（试过 {}）",
            runner.opts.model_root.display(),
            candidates
                .iter()
                .map(|p| p.display().to_string())
                .collect::<Vec<_>>()
                .join("、")
        );
        let mut evidence_refs = Vec::new();
        if let Some((note, evid)) = family_variant_note(runner, plan).await {
            detail.push('｜');
            detail.push_str(&note);
            if let Some(id) = evid {
                evidence_refs.push(id);
            }
        }
        return Err((
            Reason {
                kind: ReasonKind::WeightsMissing,
                detail,
            },
            evidence_refs,
        ));
    };
    // 设备侧父目录先建好（模型 id 带斜杠 ⇒ 父目录是多级的）。
    let dest_parent = plan
        .device_model_dir
        .rsplit_once('/')
        .map(|(a, _)| a.to_string())
        .unwrap_or_else(|| runner.opts.device_models_root.clone());
    // 显式 drop：shell_ok 返回 future，丢弃它等于「还没跑就扔了」。
    drop(runner.adb.shell_ok(&format!("mkdir -p {dest_parent}")));
    let src_str = src.to_string_lossy().to_string();
    let pushed = runner
        .adb
        .run(&["push", &src_str, &plan.device_model_dir])
        .await
        .is_ok();
    if !pushed {
        return Err((
            Reason {
                kind: ReasonKind::WeightsMissing,
                detail: format!("权重推不到设备（{src_str} → {}）", plan.device_model_dir),
            },
            Vec::new(),
        ));
    }
    Ok(Vec::new())
}

/// neuron 已经起来 ⇒ 跑测量。
async fn run_cell_with_neuron(
    runner: &BenchRunner,
    plan: &CellPlan,
    result: &mut CellResult,
    tasks: &[&BenchTask],
) -> CellOutcome {
    // ⑤ 等健康。
    if let Err(e) = runner
        .wait_health(std::time::Duration::from_secs(90))
        .await
    {
        result.reason = Some(Reason {
            kind: ReasonKind::ServerUnhealthy,
            detail: e,
        });
        return CellOutcome::Unusable;
    }

    // ⑥ pin 读回（**不许**只信自己写的标签）。
    let pin = runner.read_pin().await;
    result.pin_readback = pin.clone();

    // ⑥a **权重件身份**（设备上那份）⇒ 稳定 cell id 的核心。
    // ⚠️ 采不到就落 None（**不编** sha256）⇒ ⇒ cell id 那一段落 `unknown`。
    result.weight = runner.scan_device_weights(&plan.device_model_dir).await;
    if result.weight.is_none() {
        // ⚠️ **留痕**：权重身份没采到这件事**必须**在格子里看得见 ⇒ ⇒
        //    否则「身份 unknown」和「有身份」在表里长得一样 ⇒ ⇒ 读的人会以为
        //    「这一格是认得出权重的」⇒ ⇒ 假绿。
        result.notes.push(format!(
            "权重件身份没采到：设备上 {} 列不出逐文件 sha256 ⇒ ⇒ 这一格的 cell id 末尾落 unknown（**不编** sha256／字节数）",
            plan.device_model_dir
        ));
    }
    let parsed_pin: Option<PinReadback> = pin
        .as_ref()
        .and_then(|v| serde_json::from_value::<PinReadback>(v.clone()).ok());
    let agree = pin_agrees(
        parsed_pin.as_ref(),
        &plan.capability,
        &plan.dispatch,
        &plan.accel_knob,
        &plan.accel_value,
    );
    if !agree.agrees {
        result.reason = Some(Reason {
            kind: ReasonKind::PinNotHeld,
            detail: format!(
                "pin 没钉住：{}（这一格没测到它要测的东西 ⇒ 记部分可用）",
                agree.why.unwrap_or_default()
            ),
        });
        return CellOutcome::Partial;
    }

    // ⑥b 这一档**真的生效了吗**（pin 读回只说明「请求被钉住了」，
    // 不说明「引擎真用了那一档」——回落只能靠源码表认）。
    // ⚠️ **回落表按「分派目标」查** —— 回落是**执行腿**的事（通用 candle 腿与
    //    candle 引擎里的 Mage-VL 实现**不是同一条腿**）⇒ ⇒ 用后端轴查会张冠李戴。
    let fallback = accel_fallback(&plan.dispatch, &plan.accel);
    match fallback {
        Some(why) => {
            result.accel_effective = Some(false);
            result.accel_fallback_reason = Some(why.to_string());
            result.notes.push(
                "注意：/v1/test/pin 读回的 effective.device 报的是**请求的**档位，不是引擎实际用的设备 ⇒ 读回面本身看不到这种回落。"
                    .to_string(),
            );
        }
        None => result.accel_effective = Some(true),
    }

    // ⑦ 基线遥测（跑之前）—— **原文同时落盘**（证据）。
    let (baseline, mut evidence) = runner
        .collect_telemetry(
            &runner.opts.device_bin_for(&plan.backend),
            "baseline",
            &plan.cell_id,
        )
        .await;
    // ⚠️ **设备自己的** CPU 忙碌率：跑之前取一次 `/proc/stat`，跑完再取一次 ⇒ ⇒
    // 两点之差才是「这一次测量期间设备有多忙」⇒ ⇒ 这正是「噪声与基线」那一段要的东西。
    // ⚠️ **两次快照的原文都落盘** ⇒ ⇒ 那个差值可以被**重新算一遍**。
    let cpu_before_raw = runner.read_proc_stat_raw().await;
    let cpu_before = parse_proc_stat(&cpu_before_raw);
    if let Some(a) = runner.record_evidence(
        EvidenceKind::ProcStat,
        "baseline",
        &plan.cell_id,
        &cpu_before_raw,
    ) {
        evidence.push(a);
    }
    // ①a 负载窗口里的 GPU 忙碌率采样（**跑测期间**轮询 kgsl ⇒ ⇒ 跑完再读是假读数）。
    let gpu_busy_sampler = runner.start_gpu_busy_sampler().await;

    // ⑧ 预热（把权重加载也算进第一次；正式读数从预热之后取）。
    for _ in 0..runner.opts.warmup {
        let _ = runner.measure_stream(&plan.model, &tasks[0].instruction).await;
    }

    // ⑨ 正式读数：吞吐提示词 ×（流式测 TTFT/解码时长 ＋ 非流式拿权威 token 数）。
    let throughput_task = tasks
        .iter()
        .find(|t| t.kind.as_deref() == Some("throughput"))
        .unwrap_or(&tasks[0]);
    let correctness_task = tasks
        .iter()
        .find(|t| t.kind.as_deref() == Some("correctness"))
        .unwrap_or(&tasks[0]);

    for _ in 0..runner.opts.reps {
        let s = runner
            .measure_stream(&plan.model, &throughput_task.instruction)
            .await;
        let n = runner
            .measure_no_stream(&plan.model, &throughput_task.instruction)
            .await;
        let tokens = if n.ok { n.completion_tokens } else { None };
        // ⚠️ **这条腿真的逐 token 到达吗**（`chunk_count > 1` 才是增量）。
        let incremental = s.chunk_count > 1;
        // ⚠️ **不流式** ⇒ ⇒ 流式面量不到 TTFT ⇒ ⇒ 另发一个「只出 1 个 token」的请求量它
        //    （prefill ＋ 首个 token ⇒ ⇒ 与流式那一档同物 ⇒ ⇒ 两档可比）。
        let ttft_ms = if incremental {
            s.ttft_ms
        } else {
            runner
                .measure_first_token(&plan.model, &throughput_task.instruction)
                .await
        };
        // ⚠️ 不流式时**解码窗口不存在**（整块到达）⇒ ⇒ 不落 0（0 会被读成「快得很」）。
        let decode = if s.ok && incremental { s.decode_ms } else { None };
        let (tps, window) = speed_reading(incremental, tokens, decode, s.total_ms);
        result.samples.push(Sample {
            task_id: throughput_task.id.clone(),
            ttft_ms,
            decode_ms: decode,
            total_ms: s.total_ms,
            completion_tokens: tokens,
            tokens_per_s: tps,
            tokens_per_s_window: Some(window.to_string()),
            ok: s.ok && n.ok,
            error: s.error.clone().or_else(|| n.error.clone()),
            answer: if s.text.is_empty() {
                None
            } else {
                Some(s.text.chars().take(2000).collect())
            },
        });
    }
    // ⚠️ **「这条腿不流式」这件事必须留在格子里** ⇒ ⇒ 否则读者会把这一格的 TTFT /
    //    tok/s 与**流式**后端并排比 ⇒ ⇒ 那是**假可比**。
    if result
        .samples
        .iter()
        .any(|s| s.tokens_per_s_window.as_deref() == Some(SPEED_WINDOW_END_TO_END))
    {
        result.notes.push(
            "这条后端**不流式**（整块到达：首个 token 与末个 token 同时到）⇒ ⇒ 解码窗口测不到 ⇒ ⇒ tok/s 用**整段**窗口（请求发出 → 末个 token）计（字段 `tokens_per_s_window`＝`end-to-end`）⇒ ⇒ TTFT 由**只允许出 1 个 token** 的请求量得（prefill ＋ 首个 token，与流式那一档同物）⇒ ⇒ **与流式后端的 tok/s 不可直接并排比**。"
                .to_string(),
        );
    }

    // ⑩ 正确性判定（「出了字」≠「出了人话」）。
    let cs = runner
        .measure_stream(&plan.model, &correctness_task.instruction)
        .await;
    let cn = runner
        .measure_no_stream(&plan.model, &correctness_task.instruction)
        .await;
    let ctext = if !cs.text.is_empty() {
        cs.text.clone()
    } else {
        cn.text.clone()
    };
    result.correctness = Some(judge_correctness(
        Some(&ctext),
        correctness_task.expect_contains.as_deref(),
        !cs.ok && !cn.ok,
    ));

    // ⑪a 收采样器：窗口内的最大忙碌占比（**跑测期间**的读数）＋ **采样序列原文**。
    let gpu_busy_window = gpu_busy_sampler.stop().await;

    // ⑪ 负载遥测（跑之后）—— 原文同时落盘。
    let (load, load_evidence) = runner
        .collect_telemetry(
            &runner.opts.device_bin_for(&plan.backend),
            "load",
            &plan.cell_id,
        )
        .await;
    evidence.extend(load_evidence);
    let cpu_after_raw = runner.read_proc_stat_raw().await;
    let cpu_after = parse_proc_stat(&cpu_after_raw);
    if let Some(a) =
        runner.record_evidence(EvidenceKind::ProcStat, "load", &plan.cell_id, &cpu_after_raw)
    {
        evidence.push(a);
    }
    let mut merged = merge_telemetry(baseline.clone(), load.clone());
    // ⚠️ **负载窗口内的最大忙碌占比优先**：单次读数是跑完之后取的
    //    （GPU 已经空闲）⇒ ⇒ 那个 0 是假读数 ⇒ ⇒ 一个真在 GPU 上跑的格会被读成
    //    「GPU 忙碌率 0」。
    if let Some(p) = gpu_busy_window.max {
        merged.gpu_busy_percent = Some(p);
        result.notes.push(format!(
            "GPU 忙碌率：负载窗口内 kgsl `gpubusy` 的**最大**忙碌占比 {:.1}%（单次读数是跑完之后取的 ⇒ ⇒ GPU 已空闲 ⇒ ⇒ 那个 0 是假读数）",
            p
        ));
    }
    // ⚠️ **采样序列原样落盘**（每行一个采样）⇒ ⇒ 「GPU 忙碌率 {:.1}%」这个数
    //    可以被**复核**（而不只是剩一个百分比）。
    if !gpu_busy_window.samples.is_empty() {
        let raw_lines: Vec<String> = gpu_busy_window
            .samples
            .iter()
            .map(|(_, raw)| raw.clone())
            .collect();
        if let Some(a) = runner.record_evidence_lines(
            EvidenceKind::KgslGpubusy,
            "load-window",
            &plan.cell_id,
            &raw_lines,
        ) {
            evidence.push(a);
        }
        // ⚠️ 时刻对照**单独成件** ⇒ ⇒ 「原文」与「宿主侧加的时间戳」不混在一个文件里。
        let timeline =
            crate::neuron_android_evidence::render_timeline(&gpu_busy_window.samples);
        if let Some(a) = runner.record_evidence(
            EvidenceKind::KgslGpubusyTimeline,
            "load-window",
            &plan.cell_id,
            &timeline,
        ) {
            evidence.push(a);
        }
    }
    // 两点 `/proc/stat` 之差 ⇒ 设备 CPU 忙碌率（读不到就保持 None，不编）。
    merged.cpu_busy_percent = match (cpu_before, cpu_after) {
        (Some(b), Some(a)) => cpu_busy_percent(&b, &a),
        _ => None,
    };
    // ⚠️ **基线与负载分开落**（合并的那份另存）⇒ ⇒ 「基线 → 负载」那段是真对比。
    result.baseline_telemetry = Some(baseline);
    result.load_telemetry = Some(load);
    result.telemetry = Some(merged);
    // ⚠️ **这一格引用了哪几件证据** ⇒ ⇒ 数据 ⇄ 证据互相指认（格子 → 原文）。
    result.evidence_refs = evidence.iter().map(|a| a.id.clone()).collect();

    // ⑫ 结论：**答案不对 ≠ 不可用**。
    let verdict = result
        .correctness
        .as_ref()
        .map(|c| c.verdict)
        .unwrap_or(CorrectnessVerdict::Error);
    let any_sample_ok = result.samples.iter().any(|s| s.ok);
    match verdict {
        CorrectnessVerdict::Pass if any_sample_ok => {
            if result.accel_effective == Some(false) {
                result.reason = Some(Reason {
                    kind: ReasonKind::AccelFellBack,
                    detail: format!(
                        "加速档不成立（回落 CPU）⇒ 下面的数字是 CPU 的读数，不能当这一档的读数：{}",
                        result.accel_fallback_reason.clone().unwrap_or_default()
                    ),
                });
                CellOutcome::Partial
            } else {
                CellOutcome::Usable
            }
        }
        CorrectnessVerdict::Pass | CorrectnessVerdict::Mismatch => {
            // 跑通了但答案不对 ⇒ **可用但结果不对**（不是不可用）。
            result.reason = Some(Reason {
                kind: ReasonKind::WrongResult,
                detail: result
                    .correctness
                    .as_ref()
                    .map(|c| c.detail.clone())
                    .unwrap_or_default(),
            });
            if result.accel_effective == Some(false) {
                CellOutcome::Partial
            } else {
                CellOutcome::UsableButWrongResult
            }
        }
        CorrectnessVerdict::Fail => {
            result.reason = Some(Reason {
                kind: ReasonKind::RequestFailed,
                detail: "出了请求但没有内容".to_string(),
            });
            CellOutcome::Unusable
        }
        CorrectnessVerdict::Error => {
            result.reason = Some(Reason {
                kind: ReasonKind::RequestFailed,
                detail: "请求失败".to_string(),
            });
            CellOutcome::Unusable
        }
    }
}

/// 把基线与负载两次遥测并成一份（跑后的值优先；缺失项保留基线）。
pub fn merge_telemetry(baseline: DeviceTelemetry, load: DeviceTelemetry) -> DeviceTelemetry {
    // ⚠️ 先算「未测到」清单（要在移动 load 的字段**之前**）。
    let merged_unmeasured = merge_unmeasured(&baseline.unmeasured, &load);
    DeviceTelemetry {
        pid: load.pid.or(baseline.pid),
        gpu_busy_percent: load.gpu_busy_percent.or(baseline.gpu_busy_percent),
        gpu_busy_raw: load.gpu_busy_raw.or(baseline.gpu_busy_raw),
        gpu_mem_global_bytes: load.gpu_mem_global_bytes.or(baseline.gpu_mem_global_bytes),
        gpu_mem_proc_bytes: load.gpu_mem_proc_bytes.or(baseline.gpu_mem_proc_bytes),
        gpu_mem_proc_listed: load.gpu_mem_proc_listed || baseline.gpu_mem_proc_listed,
        cpu_busy_percent: load.cpu_busy_percent.or(baseline.cpu_busy_percent),
        battery_level_percent: load.battery_level_percent.or(baseline.battery_level_percent),
        battery_temperature_deci_c: load
            .battery_temperature_deci_c
            .or(baseline.battery_temperature_deci_c),
        battery_voltage_mv: load.battery_voltage_mv.or(baseline.battery_voltage_mv),
        battery_ac_powered: load.battery_ac_powered.or(baseline.battery_ac_powered),
        battery_usb_powered: load.battery_usb_powered.or(baseline.battery_usb_powered),
        thermal_zone_mc: load.thermal_zone_mc.or(baseline.thermal_zone_mc),
        current_ua: load.current_ua.or(baseline.current_ua),
        proc_rss_kb: load.proc_rss_kb.or(baseline.proc_rss_kb),
        proc_hwm_kb: load.proc_hwm_kb.or(baseline.proc_hwm_kb),
        other_process_load: if load.other_process_load.is_empty() {
            baseline.other_process_load
        } else {
            load.other_process_load
        },
        unmeasured: merged_unmeasured,
    }
}

/// 合并两份遥测的「未测到」清单（**负载面优先**）。
///
/// ⚠️ **为什么不能直接并集**：基线（跑前）与负载（跑后）两份
///    并集 ⇒ ⇒ 「已测到」与「未测到」会同时出现在同一格
///    （v9 实测：Vulkan 格显存 1.46 GB 与「本进程显存：未测到」
///    并排）⇒ ⇒ 数据自相矛盾⇒ ⇒ 负载面把某一项测到了，
///    基线那条「未测到」就作废。
fn merge_unmeasured(baseline: &[String], load: &DeviceTelemetry) -> Vec<String> {
    let mut v = load.unmeasured.clone();
    for u in baseline {
        if telemetry_item_measured(load, unmeasured_item(u)) {
            continue;
        }
        if !v.contains(u) {
            v.push(u.clone());
        }
    }
    v
}

/// 一条「未测到」说明里的**项名**（第一个全角冒号之前）。
///
/// ⚠️ 分隔符是**全角冒号**（`：`）—— 说明里的正文本身也可能有全角冒号
/// ⇒ ⇒ 只取第一个。
fn unmeasured_item(entry: &str) -> &str {
    entry.split('：').next().unwrap_or(entry).trim()
}

/// 这一项在遥测里**测到了没有**（用来判「基线那条『未测到」
/// 是不是已被负载面解决」）。
fn telemetry_item_measured(t: &DeviceTelemetry, item: &str) -> bool {
    if item.starts_with("本进程显存") {
        return t.gpu_mem_proc_bytes.is_some();
    }
    if item.starts_with("进程内存") {
        return t.proc_rss_kb.is_some();
    }
    if item.starts_with("功耗") {
        return t.current_ua.is_some();
    }
    if item.starts_with("热区温度") {
        return t.thermal_zone_mc.is_some();
    }
    false
}


// ---------------------------------------------------------------------------
// 顶层：跑整个矩阵
// ---------------------------------------------------------------------------

/// 跑一次完整矩阵（或 dry-run），产出报告。
pub async fn run_bench(opts: &BenchOptions) -> Result<AndroidBenchReport, String> {
    let matrix = AndroidMatrix::load(&opts.matrix_path)
        .map_err(|e| format!("matrix load failed: {e}"))?;
    let suite_raw = std::fs::read_to_string(&opts.suite_path)
        .map_err(|e| format!("suite load failed: {e}"))?;
    let tasks = tasks_from_suite_json(&suite_raw)?;

    let plan_opts = PlanOptions {
        platform: "android".to_string(),
        only: opts.only.clone(),
        device_models_root: opts.device_models_root.clone(),
    };
    let plans = plan_cells(&matrix, &plan_opts);

    let mut report = AndroidBenchReport::new(
        if opts.dry_run { "dry-run" } else { "device" },
        &opts
            .suite_path
            .file_stem()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| "neuron-android-e2e".to_string()),
    );
    report.matrix_source = MatrixSource {
        path: opts.matrix_path.display().to_string(),
        schema: matrix.schema.clone(),
        generated_at: matrix.generated_at.clone(),
        generator: matrix.generator.clone(),
        total_cells: matrix.cells.len(),
        android_cells: matrix.cells_for_platform("android").len(),
    };
    report.device = DeviceInfo {
        serial: matrix.device.serial.clone(),
        model: matrix.device.model.clone(),
        codename: matrix.device.codename.clone(),
        soc: matrix.device.soc.clone(),
        android: matrix.device.android.clone(),
        abi: matrix.device.abi.clone(),
        accel_libraries: matrix.device.accel_libraries.clone(),
        notes: matrix.device.notes.clone(),
    };
    report.host = HostInfo {
        model_root: opts.model_root.display().to_string(),
        adb_path: opts.adb.display().to_string(),
        device_work_dir: opts.device_work_dir.clone(),
        device_neuron_bin: opts.device_bin.clone(),
        resolved_serial: matrix.device.serial.clone(),
    };
    let correctness_task = tasks
        .iter()
        .find(|t| t.kind.as_deref() == Some("correctness"))
        .or_else(|| tasks.first());
    let throughput_task = tasks
        .iter()
        .find(|t| t.kind.as_deref() == Some("throughput"))
        .or_else(|| tasks.first());
    report.protocol = Protocol {
        correctness_prompt: correctness_task
            .map(|t| t.instruction.clone())
            .unwrap_or_default(),
        correctness_expect: correctness_task
            .and_then(|t| t.expect_contains.clone())
            .unwrap_or_default(),
        throughput_prompt: throughput_task
            .map(|t| t.instruction.clone())
            .unwrap_or_default(),
        max_tokens: opts.max_tokens,
        temperature: opts.temperature,
        warmup: opts.warmup,
        reps: opts.reps,
        ttft_definition: "请求发出 → **第一个内容 token** 到达（流式面）".to_string(),
        throughput_definition:
            "权威 token 数（非流式 usage.completion_tokens）÷ 解码时长（首个 token → 末个 token）"
                .to_string(),
        memory_definition: "/proc/<pid>/status 的 VmRSS（常驻）与 VmHWM（峰值）".to_string(),
        vram_definition:
            "dumpsys gpu 的 per-proc 行；进程不在列表里 ⇒ 该进程 GPU 内存＝0（**实测的 0**）"
                .to_string(),
        power_definition:
            "**未测到** —— 设备 fuelgauge 没有 current_now（只有 device/fg_data/online/power/subsystem/type/uevent/wakeup84）"
                .to_string(),
        correctness_definition:
            "固定数字题 ⇒ 期望输出含期望串；**出了字 ≠ 出了人话** ⇒ 分「通过／可运行但结果不符／失败／出错」"
                .to_string(),
    };

    // dry-run：只展开计划，不碰设备。
    if opts.dry_run {
        for plan in &plans {
            let matrix_cell = matrix
                .cells
                .iter()
                .find(|c| c.id == plan.cell_id)
                .expect("plan came from matrix");
            let mut result = CellResult {
                cell_id: plan.cell_id.clone(),
                model: plan.model.clone(),
                capability: plan.capability.clone(),
                backend: plan.backend.clone(),
                accel: plan.accel.clone(),
                accel_env: plan.accel_env.clone(),
                outcome: CellOutcome::NotMeasured,
                reason: Some(Reason {
                    kind: ReasonKind::DryRun,
                    detail: "dry-run：只展开计划，未连设备".to_string(),
                }),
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
                notes: vec![format!(
                    "计划：env={:?}；模型目录={}",
                    plan.env, plan.device_model_dir
                )],
                weight: None,
        evidence_refs: Vec::new(),
            };
            if let Some(pc) = &plan.precheck {
                result.reason = Some(pc.clone());
                result.outcome = CellOutcome::Unusable;
            }
            report.cells.push(result);
        }
        report.finalize();
        return Ok(report);
    }

    // 真机：先解析序列号（**不写死** —— 这台机走 WiFi adb，序列号会变）。
    let devices = tokio::process::Command::new(&opts.adb)
        .args(["devices", "-l"])
        .output()
        .await
        .map_err(|e| format!("adb devices failed: {e}"))?;
    let devices_out = String::from_utf8_lossy(&devices.stdout).to_string();
    let serial = resolve_serial(
        opts.serial.as_deref(),
        &matrix.device.serial,
        &matrix.device.model,
        &matrix.device.codename,
        &devices_out,
    );
    report.host.resolved_serial = serial.clone();

    let adb = Adb {
        exe: opts.adb.clone(),
        serial: serial.clone(),
    };
    // 设备可达性：adb 探一次，不通就整体记「未测到 + 原因」。
    if adb.shell_ok("echo ok").await.trim() != "ok" {
        report.notes.push(format!(
            "设备 {serial} 不可达（adb 探不通）⇒ 本次全部格子未测到"
        ));
        for plan in &plans {
            report.cells.push(CellResult {
                cell_id: plan.cell_id.clone(),
                model: plan.model.clone(),
                capability: plan.capability.clone(),
                backend: plan.backend.clone(),
                accel: plan.accel.clone(),
                accel_env: plan.accel_env.clone(),
                outcome: CellOutcome::NotMeasured,
                reason: Some(Reason {
                    kind: ReasonKind::DeviceUnreachable,
                    detail: format!("设备 {serial} 不可达"),
                }),
                matrix_status: None,
                matrix_status_reason: None,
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
            });
        }
        report.finalize();
        return Ok(report);
    }

    // 设备侧 neuron 二进制在位？
    let bin_path = format!("{}/{}", opts.device_work_dir, opts.device_bin);
    if adb.shell_ok(&format!("ls -l {bin_path} 2>/dev/null")).await.trim().is_empty() {
        report.notes.push(format!(
            "设备上没有 neuron 二进制（{bin_path}）⇒ 本次全部格子未测到"
        ));
        for plan in &plans {
            report.cells.push(CellResult {
                cell_id: plan.cell_id.clone(),
                model: plan.model.clone(),
                capability: plan.capability.clone(),
                backend: plan.backend.clone(),
                accel: plan.accel.clone(),
                accel_env: plan.accel_env.clone(),
                outcome: CellOutcome::NotMeasured,
                reason: Some(Reason {
                    kind: ReasonKind::NeuronBinaryMissing,
                    detail: format!("设备上没有 neuron 二进制（{bin_path}）"),
                }),
                matrix_status: None,
                matrix_status_reason: None,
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
            });
        }
        report.finalize();
        return Ok(report);
    }

    // 端口转发（adb 守护进程重启 ⇒ 转发全丢 ⇒ 每格都补一次）。
    let base = format!("http://127.0.0.1:{}", opts.device_port);
    // ⚠️ **原始证据登记器**（每轮一个）—— 设备侧原文原样落到 run 目录里。
    //    ⚠️ 目录建不起来 ⇒ ⇒ 这一轮没有证据面 ⇒ ⇒ 闸会判红（不许假绿）。
    let evidence = match EvidenceRecorder::new(&opts.out_dir) {
        Ok(r) => Some(Arc::new(r)),
        Err(e) => {
            eprintln!("[evidence] 证据目录建不起来：{e}");
            None
        }
    };
    let runner = BenchRunner::new(adb.clone(), opts.clone(), base.clone())?
        .with_evidence(evidence.clone());
    for (i, plan) in plans.iter().enumerate() {
        let _ = adb.run(&[
            "forward",
            &format!("tcp:{}", opts.device_port),
            &format!("tcp:{}", opts.device_port),
        ]).await;
        let matrix_cell = matrix
            .cells
            .iter()
            .find(|c| c.id == plan.cell_id)
            .expect("plan came from matrix");
        // 单格异常不许拖垮整轮。
        let result = match run_cell(&runner, plan, matrix_cell, &tasks).await {
            Ok(r) => r,
            Err(e) => CellResult {
                cell_id: plan.cell_id.clone(),
                model: plan.model.clone(),
                capability: plan.capability.clone(),
                backend: plan.backend.clone(),
                accel: plan.accel.clone(),
                accel_env: plan.accel_env.clone(),
                outcome: CellOutcome::Unusable,
                reason: Some(Reason {
                    kind: ReasonKind::RequestFailed,
                    detail: format!("这一格跑崩了：{e}"),
                }),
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
                notes: vec!["单格异常已隔离，不影响其它格".to_string()],
                weight: None,
        evidence_refs: Vec::new(),
            },
        };
        report.cells.push(result);
        let _ = i;
    }
    let _ = adb
        .run(&["forward", "--remove", &format!("tcp:{}", opts.device_port)])
        .await;
    // ②2 跨档一致性：加速档的输出必须与 CPU 基准档**逐字一致**
    // ⇒ ⇒ 不一致 ⇒ ⇒「可用但结果不对」（而不是「可用」）⇒ ⇒ 防「加速档算错却报可用」。
    let parity = crate::neuron_android_parity::judge_cross_tier_parity(&report.cells);
    crate::neuron_android_parity::apply_cross_tier_parity(&mut report.cells, &parity);
    // ⚠️ **证据清单进报告** ⇒ ⇒ bridge 把它写进 manifest 的 `evidence`。
    report.evidence = evidence.map(|r| r.items()).unwrap_or_default();
    report.finalize();
    Ok(report)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn utc_format_is_well_formed() {
        assert_eq!(format_utc(0), "1970-01-01T00:00:00Z");
        assert_eq!(format_utc(1_700_000_000), "2023-11-14T22:13:20Z");
    }

    #[test]
    fn split_accel_reads_knob_and_value() {
        assert_eq!(
            split_accel("device=cpu"),
            ("device".to_string(), "cpu".to_string())
        );
        assert_eq!(
            split_accel("dtype=bf16"),
            ("dtype".to_string(), "bf16".to_string())
        );
        assert_eq!(
            split_accel("flash-attn=on"),
            ("flash-attn".to_string(), "on".to_string())
        );
    }

    #[test]
    fn pin_env_targets_backend_slot_and_accel_knob() {
        let env = pin_env("llm", "candle", "device=cpu");
        assert_eq!(
            env,
            vec![
                ("NEURON_TEST_BACKEND".to_string(), "llm=candle".to_string()),
                ("NEURON_TEST_ACCEL".to_string(), "device=cpu".to_string()),
            ]
        );
    }
}
