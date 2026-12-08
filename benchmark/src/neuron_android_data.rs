//! neuron × Android 真机 benchmark 的**结构化输出层** —— 唯一事实源。
//!
//! # 为什么是这一层
//!
//! 旧的产物是**一份非结构化 md**（外加一份形状随意的 json）⇒ ⇒ 量级一上来就
//! 「没法筛、没法回归对比」⇒ ⇒ 而文档页（第二个任务）要靠结构化数据出**可筛选表格**
//! ⇒ ⇒ 数据面必须先定死成「版本化 schema ＋ 两份文件」。
//!
//! 本模块产出两份文件：
//!
//! * **`run.json`** —— 一次跑测的 manifest（[`RunManifest`]）：run_id、schema_version、
//!   时间戳、shadow 与 neuron 的 commit、设备、提示词集 id 与生成参数、预算与遥测配置、
//!   cell id 清单、汇总计数。
//! * **`cells.jsonl`** —— 逐格记录（[`CellRecord`]），**每行一条 JSON、逐行追加**
//!   ⇒ ⇒ 长跑崩了不会丢掉前面已经跑出来的格子。
//!
//! # 三条硬口径（结构化面把它们钉死，闸再逐条复查）
//!
//! 1. **稳定 cell id 必须含权重件身份** —— 同一模型有 f16 / q8_0 / q4_k_m 多档，
//!    缺了会**塌成一格**（三档读数互相覆盖，回归对比直接失真）⇒ ⇒ 形态是
//!    `{platform}:{channel}:{model}@{backend}/{accel}#{weight_id}`，
//!    而 `weight_id` ＝ 量化 ＋ 文件 sha256 前 12 位 ＋ 字节数。
//! 2. **可用性是三值不是两值** —— `available` / `partial` / `unavailable`。
//!    `partial` 承「加速旋钮生效 ≠ 后端生效」那一格（回落 CPU）——
//!    **回落必须单独标**，不许混进 available（那是假绿）。
//! 3. **不许假绿** —— 标「可用」必须真出结果并有 TTFT / tok/s / 正确性；
//!    标「不可用」必须带原因且**不许**带速度/内存读数；读不到就写「未测到 ＋ 原因」，
//!    **不估算**、**不用内存冒充显存**。
//!
//! # 被过滤的维度必须扁平可枚举
//!
//! 第二个任务（neuron 文档页）要按 platform / channel / model / backend / accel /
//! 量化 / 可用性过滤 ⇒ ⇒ 这些一律是**顶层扁平字段**；出处与自由说明放
//! `sources` / `notes` 等独立字段，**不混进可枚举维度**。

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::path::Path;

/// 本层产物的 schema 版本（**改字段语义就必须 bump** ⇒ 文档页据此判兼容性）。
///
/// ⚠️ **v2 的变更**：run.json 多了一份**原始证据清单**（`evidence`），
///    每格记录多了一份**证据引用**（`evidence_refs`）
///    ⇒ ⇒ 数据与原始设备侧行能**互相指认**（下游数值指得到原文，原文指得到是哪一格）。
pub const DATA_SCHEMA_VERSION: &str = "shadow.neuron-android-data/2";

/// **v1**（没有证据面）—— 仓里已提交的旧快照都是它 ⇒ ⇒ 判据不许把它们判死。
pub const DATA_SCHEMA_VERSION_V1: &str = "shadow.neuron-android-data/1";

/// 本层认识的全部版本。
///
/// ⚠️ **按版本加严，不是按版本放宽**：v1 本来就没有证据面 ⇒ ⇒ 那一格不适用；
///    其它版本（v2 及以后）⇒ ⇒ 证据面的义务**一律**生效。
pub const KNOWN_DATA_SCHEMA_VERSIONS: &[&str] = &[DATA_SCHEMA_VERSION_V1, DATA_SCHEMA_VERSION];

/// 这一份数据有没有**证据面**（v1 没有）。
pub fn has_evidence_face(schema_version: &str) -> bool {
    schema_version != DATA_SCHEMA_VERSION_V1
}

/// schema 文件的仓内路径（闸与文档页都按这个位置找）。
pub const SCHEMA_REL_PATH: &str = "benchmark/suites/neuron-android-schema.json";

/// manifest 与 cell 记录里的**可用性**取值。
///
/// ⚠️ **不是两值**：第三档 `partial` 承「跑出了但有折扣」（回落 CPU / pin 没钉住）。
/// 把它并进 `available` ⇒ 那一格会拿着 CPU 的数字冒充 Vulkan 的数字 ⇒ 假绿。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Availability {
    /// 真跑出结果，口径完整。
    Available,
    /// 跑出了，但有折扣（加速档回落 / pin 没钉住）—— 读数仍然真实，但**不是这一档的读数**。
    Partial,
    /// 跑不起来 —— **必须**带原因，且**不许**带速度/内存读数。
    Unavailable,
}

impl Availability {
    /// 机器可读名（扁平可枚举维度）。
    pub fn as_str(&self) -> &'static str {
        match self {
            Availability::Available => "available",
            Availability::Partial => "partial",
            Availability::Unavailable => "unavailable",
        }
    }

    /// 从机器可读名解析。
    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "available" => Some(Availability::Available),
            "partial" => Some(Availability::Partial),
            "unavailable" => Some(Availability::Unavailable),
            _ => None,
        }
    }
}

// ---------------------------------------------------------------------------
// 权重件身份
// ---------------------------------------------------------------------------

/// 权重目录里的一个文件（身份的一部分）。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WeightFile {
    /// 文件名（相对权重目录）。
    pub name: String,
    /// 字节数。
    pub bytes: u64,
    /// 内容 sha256（十六进制、小写）。
    pub sha256: String,
}

/// 权重件身份 —— **稳定 cell id 的最后一段**。
///
/// ⚠️ 为什么必须有：同一模型有 f16 / q8_0 / q4_k_m 多档 ⇒ 只用模型 id 当身份
/// ⇒ 三档会塌成一格 ⇒ 读数互相覆盖 ⇒ 回归对比失真。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WeightArtifact {
    /// 构成这枚权重件的文件（逐个带 sha256 ＋ 字节数）。
    pub files: Vec<WeightFile>,
    /// 全部文件的字节数之和。
    pub total_bytes: u64,
    /// 全部文件内容的合并 sha256（逐文件 sha256 按名排序后串起来再哈希）。
    pub total_sha256: String,
    /// 量化档（`q4_k_m` / `q8_0` / `bf16` …）—— 与 dtype 分栏。
    #[serde(default)]
    pub quantization: Option<String>,
    /// 权重 dtype —— 与 quantization 分栏。
    #[serde(default)]
    pub dtype: Option<String>,
    /// 权重件出处（本地路径或设备路径）。
    #[serde(default)]
    pub source: Option<String>,
    /// 备注。
    #[serde(default)]
    pub note: Option<String>,
}

impl WeightArtifact {
    /// 权重件的**短身份** —— cell id 的最后一段。
    ///
    /// 形态：`{quantization}-{sha256前12位}-{字节数}`；量化未知时用 `-` 占位。
    ///
    /// ⚠️ **量化档拿不到时用 dtype 顶上**（safetensors 腿没有量化概念，只有 dtype）
    ///    ⇒ ⇒ 那一档的 cell id 仍带权重件口径，而不是空着。
    /// ⚠️ 短身份只是**人可读**的那一段；完整身份在 `files` / `total_sha256` 里。
    pub fn short_id(&self) -> String {
        let quant = self
            .quantization
            .as_deref()
            .or(self.dtype.as_deref())
            .unwrap_or("-");
        let sha = if self.total_sha256.len() >= 12 {
            &self.total_sha256[..12]
        } else {
            &self.total_sha256
        };
        format!("{}-{}-{}", quant, sha, self.total_bytes)
    }
}
// ---------------------------------------------------------------------------
// 原始设备侧证据
// ---------------------------------------------------------------------------

/// 一件**原始设备侧证据**的登记项。
///
/// ⚠️ **这一层是「原样」的**：`path` 指的那个文件里装的是**设备侧原文**
///    （逐字节）⇒ ⇒ 下游数值（显存字节数、CPU 忙碌率…）可以被复核，
///    而复核者**拿得到原文**。
/// ⚠️ 数字字段（`bytes` / `sha256`）是**对原文的描述**，不是**加工后的读数**
///    ⇒ ⇒ 它们与解析口径无关。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct EvidenceArtifact {
    /// 稳定 id（`{kind}:{path}`）—— run 内唯一。
    pub id: String,
    /// 种类（扁平可枚举：`dumpsys_gpu` / `proc_stat` / `kgsl_gpubusy` …）。
    pub kind: String,
    /// 相位标签（`baseline` / `load` / `load-window` …）。
    pub label: String,
    /// 哪一格采的（`None` ⇒ 整轮级别）。
    ///
    /// ⚠️ 采集那一刻拿得到的是**矩阵格 id**（权重件身份要等跑完扫权重才有）
    ///    ⇒ ⇒ 它对得上 cells 记录里的 `matrix_cell_id`（也兼容稳定 cell id）。
    #[serde(default)]
    pub cell_id: Option<String>,
    /// **相对 run.json 所在目录**的路径（正斜杠）。
    pub path: String,
    /// 原文的字节数。
    pub bytes: u64,
    /// 原文的 sha256（十六进制、小写）—— 钉住「没被改写过」。
    pub sha256: String,
    /// 采集时刻（UTC ISO 8601）。
    pub captured_at: String,
    /// 备注。
    #[serde(default)]
    pub note: Option<String>,
}

// ---------------------------------------------------------------------------
// 指标读数
// ---------------------------------------------------------------------------

/// 一格的指标读数。
///
/// ⚠️ **不可用的格整块是 `None`** —— 不是「字段全 null」。
/// 区别不是洁癖：闸要能一眼分清「这格没跑」与「这格跑了但某项没测到」。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Measurement {
    /// TTFT 中位数（毫秒）—— 请求发出 → 第一个内容 token 到达。
    pub ttft_ms_median: Option<f64>,
    /// 逐次 TTFT。
    #[serde(default)]
    pub ttft_ms_samples: Vec<f64>,
    /// tok/s 中位数 —— 权威 `usage.completion_tokens` ÷ 解码时长。
    pub tokens_per_s_median: Option<f64>,
    /// 逐次 tok/s。
    #[serde(default)]
    pub tokens_per_s_samples: Vec<f64>,
    /// 解码时长中位数（毫秒）。
    #[serde(default)]
    pub decode_ms_median: Option<f64>,
    /// 单次总耗时中位数（毫秒）。
    #[serde(default)]
    pub total_ms_median: Option<f64>,
    /// prompt token 数中位数。
    #[serde(default)]
    pub prompt_tokens_median: Option<f64>,
    /// completion token 数中位数。
    #[serde(default)]
    pub completion_tokens_median: Option<f64>,
    /// tok/s 的**窗口口径**（`decode` ＝ 首个 token → 末个 token；`end-to-end` ＝
    /// 请求发出 → 末个 token）。
    ///
    /// ⚠️ **不流式**的后端（整块到达）只能落 `end-to-end` ⇒ ⇒ 两个窗口的数字
    ///    **不可直接并排比** ⇒ ⇒ 口径必须落在数据里，不许只写在人话里。
    #[serde(default)]
    pub tokens_per_s_window: Option<String>,
    /// 逐次测量明细。
    #[serde(default)]
    pub reps: Vec<serde_json::Value>,
    /// 常驻内存（字节）—— `/proc/<pid>/status` 的 VmRSS。
    pub rss_bytes: Option<u64>,
    /// 峰值内存（字节）—— VmHWM（内核记的峰值）。
    pub peak_rss_bytes: Option<u64>,
    /// 空闲基线时的常驻内存（字节）。
    #[serde(default)]
    pub baseline_rss_bytes: Option<u64>,
    /// 显存（字节）—— `dumpsys gpu` 的 per-proc 行。
    ///
    /// ⚠️ **不许**用 RSS 冒充。进程不在 Proc 列表里 ⇒ 这里是**实测的 0**。
    pub vram_bytes: Option<u64>,
    /// 显存这一项测到了没有。
    pub vram_measured: bool,
    /// 显存读不到 / 为 0 的原因。
    #[serde(default)]
    pub vram_reason: Option<String>,
    /// 设备整体 CPU 忙碌率（两次 `/proc/stat` 快照之差）。
    #[serde(default)]
    pub cpu_busy_percent: Option<f64>,
    /// GPU 忙碌率。
    #[serde(default)]
    pub gpu_busy_percent: Option<f64>,
    /// 功耗（瓦）。
    #[serde(default)]
    pub power_watts: Option<f64>,
    /// 功耗测到了没有。
    pub power_measured: bool,
    /// 功耗没测到的原因（**不许留空**）。
    #[serde(default)]
    pub power_reason: Option<String>,
    /// 本次未测到的项 ＋ 原因（逐条）。
    #[serde(default)]
    pub unmeasured: Vec<String>,
}

impl Measurement {
    /// 一块空的测量（读不到时的形状）。
    pub fn empty() -> Self {
        Self {
            ttft_ms_median: None,
            ttft_ms_samples: Vec::new(),
            tokens_per_s_median: None,
            tokens_per_s_samples: Vec::new(),
            tokens_per_s_window: None,
            decode_ms_median: None,
            total_ms_median: None,
            prompt_tokens_median: None,
            completion_tokens_median: None,
            reps: Vec::new(),
            rss_bytes: None,
            peak_rss_bytes: None,
            baseline_rss_bytes: None,
            vram_bytes: None,
            vram_measured: false,
            vram_reason: None,
            cpu_busy_percent: None,
            gpu_busy_percent: None,
            power_watts: None,
            power_measured: false,
            power_reason: None,
            unmeasured: Vec::new(),
        }
    }
}

// ---------------------------------------------------------------------------
// 正确性
// ---------------------------------------------------------------------------

/// 正确性判定。
///
/// ⚠️ **「出了字」≠「出了人话」** ⇒ ⇒ `Mismatch`（可运行但结果不符）与
/// `Unavailable`（跑不起来）是**两件事**，不许合并。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Correctness {
    /// 判定词表。
    pub verdict: String,
    /// 期望命中的串。
    #[serde(default)]
    pub expect_contains: Option<String>,
    /// 人话说明。
    pub detail: String,
    /// 输出原文摘录。
    #[serde(default)]
    pub excerpt: Option<String>,
}

impl Correctness {
    /// 构造一个判定。
    pub fn new(verdict: &str, expect_contains: Option<String>, detail: String) -> Self {
        Self {
            verdict: verdict.to_string(),
            expect_contains,
            detail,
            excerpt: None,
        }
    }
}

// ---------------------------------------------------------------------------
// pin 读回
// ---------------------------------------------------------------------------

/// neuron's `GET /v1/test/pin` 读回 ＋ 与「这一格要钉的」是否一致。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PinReadback {
    /// 能力槽 ⇒ 钉住的后端。
    #[serde(default)]
    pub backend_pins: BTreeMap<String, String>,
    /// 加速旋钮 ⇒ 钉住的值。
    #[serde(default)]
    pub accel_pins: BTreeMap<String, String>,
    /// 与请求一致吗。
    pub agrees: bool,
    /// 不一致的原因。
    #[serde(default)]
    pub why: Option<String>,
}
// ---------------------------------------------------------------------------
// 逐格记录
// ---------------------------------------------------------------------------

/// **逐格记录**（`cells.jsonl` 的一行）。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CellRecord {
    /// schema 版本。
    pub schema_version: String,
    /// 所属 run。
    pub run_id: String,
    /// **稳定 cell id**（含权重件身份）。
    pub cell_id: String,
    /// 对应的矩阵格 id（无权重件后缀的那一份）。
    #[serde(default)]
    pub matrix_cell_id: Option<String>,
    /// 权重件短身份（cell id 的最后一段）。
    #[serde(default)]
    pub weight_id: Option<String>,

    // ---- 扁平可枚举维度（第二个任务按这些筛） ----
    /// 平台。
    pub platform: String,
    /// 渠道。
    #[serde(default)]
    pub channel: Option<String>,
    /// 模型。
    pub model: String,
    /// 能力槽。
    pub capability: String,
    /// neuron 暴露的后端。
    pub backend: String,
    /// 后端家族。
    #[serde(default)]
    pub backend_family: Option<String>,
    /// 加速档。
    pub accel: String,
    /// 加速档类别。
    #[serde(default)]
    pub accel_kind: Option<String>,
    /// 加速档的 neuron env。
    #[serde(default)]
    pub accel_env: Option<String>,
    /// 量化档（**扁平可枚举**）。
    #[serde(default)]
    pub quantization: Option<String>,
    /// dtype（**扁平可枚举**，与量化分栏）。
    #[serde(default)]
    pub dtype: Option<String>,

    // ---- 结论 ----
    /// 可用性（三值）。
    pub availability: Availability,
    /// 不可用 / 打折的原因 —— **非 available 时不许留空**。
    #[serde(default)]
    pub reason: Option<String>,
    /// 原因的机器可读类别（扁平可枚举）。
    #[serde(default)]
    pub reason_kind: Option<String>,

    // ---- 读数 ----
    /// 指标读数（不可用格 ⇒ 整块 `None`）。
    #[serde(default)]
    pub measurement: Option<Measurement>,
    /// 正确性判定。
    #[serde(default)]
    pub correctness: Option<Correctness>,
    /// pin 读回。
    #[serde(default)]
    pub pin_readback: Option<PinReadback>,
    /// 权重件身份。
    #[serde(default)]
    pub weight: Option<WeightArtifact>,

    // ---- 回落判定（与标签分开） ----
    /// 加速档**真的**生效了吗（`false` ＝ 回落 CPU）。
    pub accel_effective: Option<bool>,
    /// 加速档回落的原因。
    #[serde(default)]
    pub accel_fallback_reason: Option<String>,
    /// **后端**真的生效了吗。
    #[serde(default)]
    pub backend_effective: Option<bool>,
    /// 后端回落的原因。
    #[serde(default)]
    pub backend_fallback_reason: Option<String>,

    // ---- 基线 → 负载 ----
    /// 跑之前的空闲基线。
    #[serde(default)]
    pub baseline: Option<serde_json::Value>,
    /// 跑之后的负载。
    #[serde(default)]
    pub load: Option<serde_json::Value>,
    /// 供电状态。
    #[serde(default)]
    pub power_state: Option<String>,

    // ---- 出处与自由说明（**不参与过滤**） ----
    /// 矩阵给的状态。
    #[serde(default)]
    pub matrix_status: Option<String>,
    /// 矩阵给的状态理由。
    #[serde(default)]
    pub matrix_status_reason: Option<String>,
    /// 出处。
    #[serde(default)]
    pub sources: Vec<String>,
    /// 其它备注。
    #[serde(default)]
    pub notes: Vec<String>,
    /// 测量时间（UTC ISO 8601）。
    pub measured_at: String,
    /// 这一格引用的**原始证据 id**（v2 起）—— 与 manifest 的 `evidence` 对得上。
    ///
    /// ⚠️ 为什么是 id 而不是整份证据：**事实只有一份** ⇒ ⇒ 证据的路径与时刻
    ///    记在 manifest 里 ⇒ ⇒ 这里只指认 ⇒ ⇒ 两处不会各写一份而互相打架。
    #[serde(default)]
    pub evidence_refs: Vec<String>,
}

impl CellRecord {
    /// 造一条记录（不可用、无读数的骨架）。
    pub fn new_skeleton(
        run_id: &str,
        platform: &str,
        model: &str,
        capability: &str,
        backend: &str,
        accel: &str,
        measured_at: &str,
    ) -> Self {
        Self {
            schema_version: DATA_SCHEMA_VERSION.to_string(),
            run_id: run_id.to_string(),
            cell_id: String::new(),
            matrix_cell_id: None,
            weight_id: None,
            platform: platform.to_string(),
            channel: None,
            model: model.to_string(),
            capability: capability.to_string(),
            backend: backend.to_string(),
            backend_family: None,
            accel: accel.to_string(),
            accel_kind: None,
            accel_env: None,
            quantization: None,
            dtype: None,
            availability: Availability::Unavailable,
            reason: None,
            reason_kind: None,
            measurement: None,
            correctness: None,
            pin_readback: None,
            weight: None,
            accel_effective: None,
            accel_fallback_reason: None,
            backend_effective: None,
            backend_fallback_reason: None,
            baseline: None,
            load: None,
            power_state: None,
            matrix_status: None,
            matrix_status_reason: None,
            sources: Vec::new(),
            notes: Vec::new(),
            measured_at: measured_at.to_string(),
            evidence_refs: Vec::new(),
        }
    }

    /// 稳定 cell id —— **必须含权重件身份**。
    ///
    /// 形态：`{platform}:{channel}:{model}@{backend}/{accel}#{weight_id}`。
    ///
    /// ⚠️ **实验档后缀要保住**：矩阵里同一个「模型 × 后端 × 加速档」可以有多份
    ///    （例如带 `NEURON_SCHEDULER_BUDGET_MB=13000` 的那一份）⇒ ⇒ 矩阵格 id
    ///    尾部带实验标记 ⇒ ⇒ cell id 必须**沿用矩阵格 id 的实验后缀**，
    ///    否则两档会撞成同一个 id（闸查重会误判，回归对比也会张冠李戴）。
    ///
    /// ⚠️ 权重件未知时（这格根本没跑起来、权重都不在）⇒ `weight_id` 落
    /// `unknown` ⇒ **仍**是一个合法且**稳定**的 id（比空串强：空串会让多格
    /// 撞成同一个 key，闸查重就会误判）。
    pub fn build_cell_id(&mut self) {
        let channel = self.channel.clone().unwrap_or_else(|| "-".to_string());
        let weight = self
            .weight
            .as_ref()
            .map(|w| w.short_id())
            .unwrap_or_else(|| "unknown".to_string());
        self.weight_id = Some(weight.clone());
        // 矩阵格 id 里「@backend/accel」之后的部分＝**实验档后缀**（可为空）。
        // ⚠️ 矩阵格 id 与本记录的 id 形状一致 ⇒ 靠「最后一个 @ 之后的整段」切。
        // 后缀＝矩阵格 id 里「@backend/accel」**之后**的那一段（可为空）。
        // ⚠️ 例：矩阵格 id `@llamacpp/device=cpu/budget=13000MB` ⇒ accel ＝ `device=cpu`
        //    ⇒ 后缀 ＝ `budget=13000MB`（**不是** 整段 `device=cpu/budget=13000MB`，
        //    否则拼出来会是 `device=cpu/device=cpu/budget=13000MB` ⇒ 形状走样）。
        let suffix = self
            .matrix_cell_id
            .as_deref()
            .and_then(|mid| {
                let (_head, tail) = mid.split_once('@')?;
                let (_backend, after) = tail.split_once('/')?;
                let rest = after.strip_prefix(&self.accel)?;
                let rest = rest.strip_prefix('/')?;
                if rest.is_empty() {
                    None
                } else {
                    Some(rest.to_string())
                }
            })
            .unwrap_or_default();
        let accel_part = if suffix.is_empty() {
            self.accel.clone()
        } else {
            format!("{}/{}", self.accel, suffix)
        };
        self.cell_id = format!(
            "{}:{}:{}@{}/{}#{}",
            self.platform, channel, self.model, self.backend, accel_part, weight
        );
    }
}
// ---------------------------------------------------------------------------
// manifest
// ---------------------------------------------------------------------------

/// 提示词（correctness / throughput 各一条）。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Prompt {
    /// 提示词 id。
    pub id: String,
    /// 提示词正文。
    pub text: String,
    /// 期望命中的串（correctness 那条有）。
    #[serde(default)]
    pub expect_contains: Option<String>,
}

/// 生成参数 —— 跨 run 可比的三个关键量。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Generation {
    /// 单次最大 token 数。
    pub max_tokens: u32,
    /// 温度。
    pub temperature: f32,
    /// 随机种子（`null` ＝ 未固定 ⇒ 该项不可比）。
    pub seed: Option<i64>,
    /// 正式重复次数。
    pub reps: usize,
    /// 预热次数。
    pub warmup: usize,
}

/// 测量预算。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Budget {
    /// 单次请求超时（毫秒）。
    #[serde(default)]
    pub timeout_ms: Option<u64>,
    /// 每格最多重复几次。
    #[serde(default)]
    pub max_reps: Option<usize>,
}

/// 遥测配置 —— 口径的机器可读形态。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct TelemetryConfig {
    /// CPU 忙碌率从哪采。
    pub cpu_source: String,
    /// GPU 忙碌率从哪采。
    pub gpu_source: String,
    /// 内存从哪采。
    pub memory_source: String,
    /// 显存从哪采。
    pub vram_source: String,
    /// 功耗从哪采。
    pub power_source: String,
}

/// 设备信息。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DeviceInfo {
    /// adb 序列号。
    pub serial: String,
    /// 机型。
    pub model: String,
    /// 代号。
    pub codename: String,
    /// SoC。
    pub soc: String,
    /// Android 版本。
    pub android: String,
    /// ABI。
    pub abi: String,
    /// 供电状态。
    #[serde(default)]
    pub power_state: Option<String>,
}

/// 某个仓的落点 —— 快照要带着它走（第二个任务在 neuron 仓读这份快照）。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RepoSource {
    /// 仓路径。
    pub repo: String,
    /// commit。
    pub commit: String,
    /// 工作树是不是脏的。
    #[serde(default)]
    pub dirty: Option<bool>,
}

/// 矩阵出处。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MatrixSource {
    /// 矩阵文件路径。
    pub path: String,
    /// 矩阵 schema。
    #[serde(default)]
    pub schema: Option<String>,
    /// 矩阵生成时间。
    #[serde(default)]
    pub generated_at: Option<String>,
    /// 矩阵总格数。
    pub total_cells: usize,
    /// 其中 Android 格数。
    pub android_cells: usize,
}

/// 汇总计数。
///
/// ⚠️ 既有报告在这里出过假账（`summary` 说是合并前的数，而 `rows` 是合并后的）
/// ⇒ ⇒ 这一层**只**允许从 cells 现算，不许手填。
#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
pub struct Counts {
    /// 总格数。
    pub total: usize,
    /// 可用。
    pub available: usize,
    /// 部分可用。
    pub partial: usize,
    /// 不可用。
    pub unavailable: usize,
    /// 未测到。
    pub not_measured: usize,
}

/// 一次跑测的 manifest（`run.json`）。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RunManifest {
    /// schema 版本。
    pub schema_version: String,
    /// run id。
    pub run_id: String,
    /// 生成时间（UTC ISO 8601）。
    pub generated_at: String,
    /// 开跑时间。
    #[serde(default)]
    pub started_at: Option<String>,
    /// 收工时间。
    #[serde(default)]
    pub finished_at: Option<String>,
    /// 模式（`device` / `dry-run`）。
    pub mode: String,
    /// 套件 id。
    pub suite_id: String,
    /// 套件路径。
    #[serde(default)]
    pub suite_path: Option<String>,
    /// 提示词集 id。
    pub prompt_set_id: String,
    /// 提示词（correctness / throughput）。
    pub prompts: BTreeMap<String, Prompt>,
    /// 生成参数。
    pub generation: Generation,
    /// 预算。
    #[serde(default)]
    pub budget: Option<Budget>,
    /// 遥测配置。
    pub telemetry_config: TelemetryConfig,
    /// 设备。
    pub device: DeviceInfo,
    /// 数据来源仓（shadow）。
    pub shadow: RepoSource,
    /// 数据来源仓（neuron）。
    pub neuron: RepoSource,
    /// 矩阵出处。
    pub matrix: MatrixSource,
    /// 本次覆盖的 cell id 清单。
    pub cell_ids: Vec<String>,
    /// **原始设备侧证据清单**（v2 起）—— 每件证据的相对路径 ＋ 采集时刻 ＋ 字节数 ＋ sha256。
    ///
    /// ⚠️ `path` **相对 run.json 所在目录** ⇒ ⇒ 整个 run 目录被拷走
    ///    （进 neuron 仓的快照）后，路径**照样指得到**。
    #[serde(default)]
    pub evidence: Vec<EvidenceArtifact>,
    /// 汇总。
    pub counts: Counts,
    /// 这份数据**没有**证明什么。
    #[serde(default)]
    pub limitations: Vec<String>,
    /// 其它备注。
    #[serde(default)]
    pub notes: Vec<String>,
}

/// 「未测到」的 reason_kind 白名单 —— **唯一一份**（闸与 manifest 现算共用）。
///
/// ⚠️ 为什么单列一份函数：这两处一旦各写各的 ⇒ ⇒ 计数会打架
///    （manifest 说是 0、闸现算说是 13）⇒ ⇒ 数据自相矛盾。
///
/// ⚠️ **不许**把「跑挂了」（request-failed / server-start-failed …）算成「未测到」
///    —— 两者在报告里含义完全不同：一个是「跑了但没成」，一个是「压根没跑」。
pub fn is_not_measured_reason(kind: Option<&str>) -> bool {
    matches!(
        kind,
        Some("device-unreachable")
            | Some("neuron-binary-missing")
            | Some("dry-run")
            | Some("no-task-for-capability")
    )
}

impl RunManifest {
    /// 造一份 manifest 骨架。
    #[allow(clippy::too_many_arguments)]
    pub fn new(
        run_id: &str,
        mode: &str,
        suite_id: &str,
        prompt_set_id: &str,
        generation: Generation,
        device: DeviceInfo,
        shadow: RepoSource,
        neuron: RepoSource,
        matrix: MatrixSource,
    ) -> Self {
        Self {
            schema_version: DATA_SCHEMA_VERSION.to_string(),
            run_id: run_id.to_string(),
            generated_at: crate::neuron_android::utc_now(),
            started_at: None,
            finished_at: None,
            mode: mode.to_string(),
            suite_id: suite_id.to_string(),
            suite_path: None,
            prompt_set_id: prompt_set_id.to_string(),
            prompts: BTreeMap::new(),
            generation,
            budget: None,
            telemetry_config: TelemetryConfig {
                cpu_source: "/proc/stat（两次快照之差）".to_string(),
                gpu_source: "/sys/class/kgsl/kgsl-3d0/gpubusy".to_string(),
                memory_source: "/proc/<pid>/status 的 VmRSS / VmHWM".to_string(),
                vram_source: "dumpsys gpu 的 per-proc 行（进程不在列表里 ⇒ 实测的 0）".to_string(),
                power_source: "/sys/class/power_supply/*/current_now（读不到 ⇒ 未测到 ＋ 原因）"
                    .to_string(),
            },
            device,
            shadow,
            neuron,
            matrix,
            cell_ids: Vec::new(),
            evidence: Vec::new(),
            counts: Counts::default(),
            limitations: Vec::new(),
            notes: Vec::new(),
        }
    }

    /// **从 cells 现算**汇总（不许手填 —— 既有报告就是手填出的假账）。
    pub fn recount(&mut self, cells: &[CellRecord]) {
        let mut c = Counts {
            total: cells.len(),
            ..Counts::default()
        };
        for cell in cells {
            match cell.availability {
                Availability::Available => c.available += 1,
                Availability::Partial => c.partial += 1,
                Availability::Unavailable => c.unavailable += 1,
            }
            // 「没测到」这一档：不可用 ＋ reason_kind 落在白名单里。
            if is_not_measured_reason(cell.reason_kind.as_deref()) {
                c.not_measured += 1;
            }
        }
        self.counts = c;
    }
}
// ---------------------------------------------------------------------------
// 写盘
// ---------------------------------------------------------------------------

/// 把 manifest 写成 `run.json`。
pub fn write_manifest(manifest: &RunManifest, path: &Path) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let body = serde_json::to_string_pretty(manifest)
        .map_err(|e| std::io::Error::new(std::io::ErrorKind::InvalidData, e))?;
    std::fs::write(path, body + "\n")
}

/// 追加一条 cell 记录到 `cells.jsonl`（**逐行追加** ⇒ 长跑崩了不丢前面的）。
pub fn append_cell(path: &Path, cell: &CellRecord) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let line = serde_json::to_string(cell)
        .map_err(|e| std::io::Error::new(std::io::ErrorKind::InvalidData, e))?;
    let mut f = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)?;
    use std::io::Write;
    writeln!(f, "{line}")?;
    Ok(())
}

/// 读回 `cells.jsonl`（逐行解析）。
pub fn read_cells(path: &Path) -> Result<Vec<CellRecord>, String> {
    let raw = std::fs::read_to_string(path).map_err(|e| format!("读不到 {}：{e}", path.display()))?;
    let mut out = Vec::new();
    for (i, line) in raw.lines().enumerate() {
        if line.trim().is_empty() {
            continue;
        }
        let cell: CellRecord = serde_json::from_str(line)
            .map_err(|e| format!("cells.jsonl 第 {} 行解析失败：{e}", i + 1))?;
        out.push(cell);
    }
    Ok(out)
}

/// 读回 `run.json`。
pub fn read_manifest(path: &Path) -> Result<RunManifest, String> {
    let raw = std::fs::read_to_string(path).map_err(|e| format!("读不到 {}：{e}", path.display()))?;
    serde_json::from_str(&raw).map_err(|e| format!("run.json 解析失败：{e}"))
}

// ---------------------------------------------------------------------------
// 闸用：逐条检查（schema 之外的口径规则）
// ---------------------------------------------------------------------------

/// 闸的一条问题。
#[derive(Debug, Clone, PartialEq)]
pub struct DataProblem {
    /// 出问题的 cell id（manifest 级问题用空串）。
    pub cell_id: String,
    /// 问题描述。
    pub detail: String,
}

/// 逐条检查落盘数据（**schema 之外**的口径规则；schema 逐条校验由 schema 引擎做）。
///
/// 钉住的是那些「schema 表达不了、但口径不许破」的规则：
///
/// 1. manifest 与 cells 一致（cell id 清单逐条对得上、计数现算相等）；
/// 2. **无重复 cell id**；
/// 3. 非 `available` 必须带原因；
/// 4. `unavailable` **不许**带测量读数；
/// 5. `available` / `partial` 必须有 TTFT ＋ tok/s ＋ 正确性；
/// 6. 回落判定（`accel_effective == false`）必须带原因；
/// 7. 功耗没测到 ⇒ 必须写原因（**不许**留空）；
/// 8. 显存既没实测也没写原因 ⇒ 判红；
/// 9. 「未测到」的格不许带读数（且必须是不可用）。
pub fn check_data_coherence(manifest: &RunManifest, cells: &[CellRecord]) -> Vec<DataProblem> {
    let mut problems = Vec::new();

    // ---- ① manifest 与 cells 一致 ----
    let mut seen_ids: Vec<&str> = Vec::new();
    for cell in cells {
        if seen_ids.contains(&cell.cell_id.as_str()) {
            problems.push(DataProblem {
                cell_id: cell.cell_id.clone(),
                detail: "重复的 cell id（同一格落了两条）".to_string(),
            });
        }
        seen_ids.push(cell.cell_id.as_str());
    }
    if manifest.cell_ids.len() != cells.len() {
        problems.push(DataProblem {
            cell_id: String::new(),
            detail: format!(
                "manifest 记了 {} 个 cell id，cells.jsonl 里有 {} 条 ⇒ 对不上",
                manifest.cell_ids.len(),
                cells.len()
            ),
        });
    }
    for id in &manifest.cell_ids {
        if !cells.iter().any(|c| &c.cell_id == id) {
            problems.push(DataProblem {
                cell_id: id.clone(),
                detail: "manifest 列了这个 cell id，cells.jsonl 里却没有".to_string(),
            });
        }
    }
    // 计数现算相等（**不许**手填）。
    let mut expect = Counts {
        total: cells.len(),
        ..Counts::default()
    };
    for cell in cells {
        match cell.availability {
            Availability::Available => expect.available += 1,
            Availability::Partial => expect.partial += 1,
            Availability::Unavailable => expect.unavailable += 1,
        }
        if is_not_measured_reason(cell.reason_kind.as_deref()) {
            expect.not_measured += 1;
        }
    }
    if manifest.counts != expect {
        problems.push(DataProblem {
            cell_id: String::new(),
            detail: format!(
                "manifest 的 counts 与 cells 现算的不一致：manifest={:?}，现算={:?}",
                manifest.counts, expect
            ),
        });
    }

    // ---- 逐格规则 ----
    for cell in cells {
        // ③ 非 available 必须带原因。
        if cell.availability != Availability::Available
            && cell.reason.as_deref().map(str::trim).unwrap_or("").is_empty()
        {
            problems.push(DataProblem {
                cell_id: cell.cell_id.clone(),
                detail: format!(
                    "可用性是 {} 却没写原因（不许留空）",
                    cell.availability.as_str()
                ),
            });
        }
        match cell.availability {
            // ④ unavailable 不许带读数。
            Availability::Unavailable => {
                if let Some(m) = &cell.measurement {
                    let has_number = m.ttft_ms_median.is_some()
                        || m.tokens_per_s_median.is_some()
                        || m.rss_bytes.is_some()
                        || m.peak_rss_bytes.is_some();
                    if has_number {
                        problems.push(DataProblem {
                            cell_id: cell.cell_id.clone(),
                            detail: "记「不可用」却带着速度/内存读数（口径不一致）".to_string(),
                        });
                    }
                }
            }
            // ⑤ available / partial 必须有 TTFT ＋ tok/s ＋ 正确性。
            Availability::Available | Availability::Partial => {
                match &cell.measurement {
                    None => problems.push(DataProblem {
                        cell_id: cell.cell_id.clone(),
                        detail: "标成可用/部分可用却没有测量读数".to_string(),
                    }),
                    Some(m) => {
                        if m.ttft_ms_median.is_none() {
                            problems.push(DataProblem {
                                cell_id: cell.cell_id.clone(),
                                detail: "TTFT 不是数字（不许留空）".to_string(),
                            });
                        }
                        if m.tokens_per_s_median.is_none() {
                            problems.push(DataProblem {
                                cell_id: cell.cell_id.clone(),
                                detail: "tok/s 不是数字（不许留空）".to_string(),
                            });
                        }
                    },
                }
                if cell.correctness.is_none() {
                    problems.push(DataProblem {
                        cell_id: cell.cell_id.clone(),
                        detail: "可用/部分可用却没有正确性判定".to_string(),
                    });
                }
            }
        }
        // ⑥ 回落判定必须带原因。
        if cell.accel_effective == Some(false)
            && cell
                .accel_fallback_reason
                .as_deref()
                .map(str::trim)
                .unwrap_or("")
                .is_empty()
        {
            problems.push(DataProblem {
                cell_id: cell.cell_id.clone(),
                detail: "标了「加速档不生效」却没写回落原因".to_string(),
            });
        }
        // ⑦ 功耗没测到 ⇒ 必须写原因。
        if let Some(m) = &cell.measurement
            && !m.power_measured
            && m.power_watts.is_none()
            && m
                .power_reason
                .as_deref()
                .map(str::trim)
                .unwrap_or("")
                .is_empty()
        {
            problems.push(DataProblem {
                cell_id: cell.cell_id.clone(),
                detail: "功耗没测到却没写原因（不许留空）".to_string(),
            });
        }
        // ⑧ 显存：既没实测也没写原因 ⇒ ⇒ 红（与既有报告闸同一口径）。
        //    ⚠️ 为什么单列：显存那一栏**必须**二选一（实测值 ／ 「未测到 ＋ 原因」）
        //    ⇒ ⇒ 两样都没有 ＝ 留白 ⇒ ⇒ 而留白在表里长得跟「0」一样。
        if let Some(m) = &cell.measurement
            && !m.vram_measured
            && m
                .vram_reason
                .as_deref()
                .map(str::trim)
                .unwrap_or("")
                .is_empty()
        {
            problems.push(DataProblem {
                cell_id: cell.cell_id.clone(),
                detail: "显存既没实测也没写原因（不许留空）".to_string(),
            });
        }
        // ⑩ **权重件口径不许两处打架**：weight 里写了量化/dtype，格子的对应栏就必须一样。
        //    ⚠️ 为什么单列：同一个事实落在两个字段里，其中一个没填 ⇒ ⇒ 读者按 `dtype`
        //    筛会以为「没有 dtype」⇒ ⇒ 数据自相矛盾（而 schema 表达不了这一层）。
        if let Some(w) = &cell.weight {
            if w.quantization != cell.quantization {
                problems.push(DataProblem {
                    cell_id: cell.cell_id.clone(),
                    detail: format!(
                        "权重件的量化档（{:?}）与格子的量化档（{:?}）对不上",
                        w.quantization, cell.quantization
                    ),
                });
            }
            if w.dtype != cell.dtype {
                problems.push(DataProblem {
                    cell_id: cell.cell_id.clone(),
                    detail: format!(
                        "权重件的 dtype（{:?}）与格子的 dtype（{:?}）对不上",
                        w.dtype, cell.dtype
                    ),
                });
            }
        }
        // ⑨ 「未测到」的格不许带读数。
        //    ⚠️ reason_kind 落在白名单里 ＝ 这一格**压根没跑** ⇒ ⇒ 那它就不许
        //    同时带着速度/内存读数 ⇒ ⇒ 否则「未测到」这一档会被假读数灌满。
        if is_not_measured_reason(cell.reason_kind.as_deref()) {
            if let Some(m) = &cell.measurement {
                let has_number = m.ttft_ms_median.is_some()
                    || m.tokens_per_s_median.is_some()
                    || m.rss_bytes.is_some()
                    || m.peak_rss_bytes.is_some();
                if has_number {
                    problems.push(DataProblem {
                        cell_id: cell.cell_id.clone(),
                        detail: "标成「未测到」却带着速度/内存读数（口径不一致）".to_string(),
                    });
                }
            }
            if cell.availability != Availability::Unavailable {
                problems.push(DataProblem {
                    cell_id: cell.cell_id.clone(),
                    detail: format!(
                        "标成「未测到」（{}）却不是不可用 —— 可用性是 {}",
                        cell.reason_kind.clone().unwrap_or_default(),
                        cell.availability.as_str()
                    ),
                });
            }
        }
    }
    problems
}

// ---------------------------------------------------------------------------
// 证据面（v2 起）
// ---------------------------------------------------------------------------

/// 证据面的口径检查 —— 「数据 ⇄ 证据互相指认」这一层。
///
/// ⚠️ **只对有证据面的版本生效**（v1 本来就没有这一面 ⇒ ⇒ 不适用）；
///    其它版本（v2 及以后）⇒ ⇒ 义务**一律**生效
///    ⇒ ⇒ 这是**按版本加严**，不是按版本放宽。
///
/// 钉住的是：
///
/// 1. 证据 id 不许重复；
/// 2. `path` 必须是**相对 run 目录**的路径（不许绝对路径、不许 `..` 跳出目录）；
/// 3. 给了 run 目录 ⇒ ⇒ 文件**必须存在**、字节数与 sha256 **必须对得上**
///    ⇒ ⇒ 原文没被改写过（这一条把「已落盘」与「落的是原文」分开）；
/// 4. 每格引用的证据 id **必须**在 manifest 的清单里（不许悬空引用）；
/// 5. 报了 CPU 忙碌率 / 显存 / GPU 忙碌率的格子 **必须**引用对应的原始出处
///    ⇒ ⇒ 「数值有出处」是判据，不是备注；
/// 6. 证据登记的格子 **必须**在 cells.jsonl 里存在。
pub fn check_evidence_coherence(
    manifest: &RunManifest,
    cells: &[CellRecord],
    run_dir: Option<&Path>,
) -> Vec<DataProblem> {
    let mut problems = Vec::new();
    if !has_evidence_face(&manifest.schema_version) {
        // v1：本来就没有证据面 ⇒ ⇒ 这一层不适用（**不是**判它有证据却没落）。
        return problems;
    }
    // ---- ① 证据 id 不许重复 ----
    let mut ids: Vec<&str> = Vec::new();
    for a in &manifest.evidence {
        if ids.contains(&a.id.as_str()) {
            problems.push(DataProblem {
                cell_id: String::new(),
                detail: format!("重复的证据 id：{}", a.id),
            });
        }
        ids.push(a.id.as_str());
    }
    // ---- ② 路径必须是相对 run 目录的 ----
    for a in &manifest.evidence {
        let norm = a.path.replace('\\', "/");
        let absolute = norm.starts_with('/') || norm.contains(':');
        let escapes = norm.split('/').any(|seg| seg == "..");
        if absolute || escapes {
            problems.push(DataProblem {
                cell_id: String::new(),
                detail: format!(
                    "证据 {} 的路径必须相对 run 目录（不许绝对路径、不许 ..）：{}",
                    a.id, a.path
                ),
            });
        }
    }
    // ---- ③ 文件必须存在，且字节数 / sha256 对得上 ----
    if let Some(dir) = run_dir {
        for a in &manifest.evidence {
            let abs = dir.join(a.path.replace('/', &std::path::MAIN_SEPARATOR.to_string()));
            let Ok(data) = std::fs::read(&abs) else {
                problems.push(DataProblem {
                    cell_id: String::new(),
                    detail: format!("证据 {} 的文件不存在：{}", a.id, a.path),
                });
                continue;
            };
            if data.len() as u64 != a.bytes {
                problems.push(DataProblem {
                    cell_id: String::new(),
                    detail: format!(
                        "证据 {} 的字节数对不上：清单记 {}，文件实际 {}",
                        a.id,
                        a.bytes,
                        data.len()
                    ),
                });
            }
            let mut h = Sha256::new();
            h.update(&data);
            let sha = h.finalize().iter().map(|b| format!("{b:02x}")).collect::<String>();
            if sha != a.sha256 {
                problems.push(DataProblem {
                    cell_id: String::new(),
                    detail: format!(
                        "证据 {} 的 sha256 对不上（原文被改写过？）：清单 {}，文件 {}",
                        a.id, a.sha256, sha
                    ),
                });
            }
        }
    }
    // ---- ④ device 模式的 run 必须带证据清单 ----
    if manifest.mode == "device" && manifest.evidence.is_empty() {
        problems.push(DataProblem {
            cell_id: String::new(),
            detail: "device 模式的 run 必须带原始证据清单（否则下游数值没有出处）".to_string(),
        });
    }
    // ---- ⑤ 每格的引用不许悬空；数值必须能指到出处 ----
    for cell in cells {
        for r in &cell.evidence_refs {
            if !ids.contains(&r.as_str()) {
                problems.push(DataProblem {
                    cell_id: cell.cell_id.clone(),
                    detail: format!("引用了不存在的证据 id：{r}"),
                });
            }
        }
        let Some(m) = &cell.measurement else {
            continue;
        };
        let kinds: Vec<&str> = cell
            .evidence_refs
            .iter()
            .filter_map(|r| manifest.evidence.iter().find(|a| &a.id == r))
            .map(|a| a.kind.as_str())
            .collect();
        // ⚠️ **出处按平台各自的口径**（同一条规矩，两个平台各自的证据种类）：
        //    Android 侧 ＝ /proc/stat、dumpsys gpu、kgsl gpubusy；
        //    Windows 侧 ＝ GetSystemTimes、nvidia-smi。
        //    ⇒ ⇒ **不是放宽**（Windows 的数字照样必须指得到原文）⇒ ⇒ 是把
        //    同一道规矩按平台写清楚 —— 否则用 Android 的那一套去卡 Windows
        //    的数据 ⇒ ⇒ 判据自己不成立。
        let platform = cell.platform.as_str();
        let required_kinds = |metric: &str| -> &'static [&'static str] {
            match platform {
                "windows" => match metric {
                    "cpu_busy" => &["windows_system_times"],
                    "vram" | "gpu_busy" => &["nvidia_smi"],
                    _ => &[],
                },
                _ => match metric {
                    "cpu_busy" => &["proc_stat"],
                    "vram" => &["dumpsys_gpu"],
                    "gpu_busy" => &["kgsl_gpubusy"],
                    _ => &[],
                },
            }
        };
        let has_source = |metric: &str| -> bool {
            required_kinds(metric).iter().any(|k| kinds.contains(k))
        };
        if m.cpu_busy_percent.is_some() && !has_source("cpu_busy") {
            problems.push(DataProblem {
                cell_id: cell.cell_id.clone(),
                detail: format!(
                    "报了设备 CPU 忙碌率却没有引用 {} 的原始快照（数值没有出处）",
                    required_kinds("cpu_busy").join("／")
                ),
            });
        }
        if m.vram_measured && !has_source("vram") {
            problems.push(DataProblem {
                cell_id: cell.cell_id.clone(),
                detail: format!(
                    "报了显存却没有引用 {} 的原始输出（数值没有出处）",
                    required_kinds("vram").join("／")
                ),
            });
        }
        if m.gpu_busy_percent.map(|p| p > 0.0).unwrap_or(false) && !has_source("gpu_busy") {
            problems.push(DataProblem {
                cell_id: cell.cell_id.clone(),
                detail: format!(
                    "报了 GPU 忙碌率却没有引用 {} 的采样序列（数值没有出处）",
                    required_kinds("gpu_busy").join("／")
                ),
            });
        }
    }
    // ---- ⑥ 证据登记的格子必须存在 ----
    //    ⚠️ 采集那一刻拿得到的是**矩阵格 id**（权重件身份要等跑完扫权重才有）
    //    ⇒ ⇒ 允许两种口径：**矩阵格 id**（cells 的 matrix_cell_id）
    //    或**稳定 cell id**（带权重件后缀的那一份）。
    for a in &manifest.evidence {
        if let Some(cid) = &a.cell_id
            && !cells
                .iter()
                .any(|c| &c.cell_id == cid || c.matrix_cell_id.as_deref() == Some(cid.as_str()))
        {
            problems.push(DataProblem {
                cell_id: String::new(),
                detail: format!(
                    "证据 {} 登记的格子 {} 不在 cells.jsonl 里（指认对不上）",
                    a.id, cid
                ),
            });
        }
    }
    problems
}