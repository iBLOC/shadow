//! 执行层 ↔ 结构化输出层的桥接 —— 把一次跑测的结果落成两份版本化文件。
//!
//! # 为什么单独一层
//!
//! 执行层（[`crate::neuron_android`]）的产物是**给人看**的报告（形状随口径演进）；
//! 结构化层（[`crate::neuron_android_data`]）的产物是**给机器筛**的数据（形状由
//! schema 钉死）⇒ ⇒ 两者的形状**故意不同** ⇒ ⇒ 中间这一层做转换，
//! 免得「为了出表格」把执行层的类型搅成两不像。
//!
//! # 转换时守住的三条口径
//!
//! 1. **稳定 cell id 必须含权重件身份** —— 转换时用**宿主**那份权重目录算 sha256
//!    ＋ 字节数（设备上的可能是推过去的副本，内容同源 ⇒ 身份一致）。
//! 2. **可用性三值** —— 执行层的五档 outcome 映射成三档可用性：
//!    `Usable` ⇒ available；`UsableButWrongResult` ⇒ available（**它确实跑通了**，
//!    结果不对是**正确性**那一栏的事，不是不可用）；`Partial` ⇒ partial；
//!    `Unusable` / `NotMeasured` ⇒ unavailable。
//! 3. **不可用格不许带读数** —— `Unusable` / `NotMeasured` 的格**整块 measurement
//!    落 `None`**（不是「字段全 null」）⇒ ⇒ 闸能一眼分清「没跑」与「跑了但某项没测到」。

use crate::neuron_android::{
    AndroidBenchReport, CellOutcome, CellResult,
};
use crate::neuron_android_data::{
    Availability, CellRecord, Correctness, Counts, DeviceInfo as DataDeviceInfo, Generation,
    MatrixSource as DataMatrixSource, Measurement, PinReadback as DataPinReadback, Prompt,
    RepoSource, RunManifest,
};
use crate::neuron_android_weight::{quantization_of, scan_weight_dir};
use std::path::{Path, PathBuf};

/// 两仓的落点（快照要带着它走 —— 第二个任务在 neuron 仓读这份快照）。
#[derive(Debug, Clone)]
pub struct RepoOrigins {
    /// shadow 仓路径。
    pub shadow_repo: PathBuf,
    /// neuron 仓路径。
    pub neuron_repo: PathBuf,
}

/// 读某个仓的当前 commit（读不到就落 `unknown` ⇒ **不编**）。
pub fn git_commit(repo: &Path) -> (String, bool) {
    let out = std::process::Command::new("git")
        .args(["-C", &repo.display().to_string(), "rev-parse", "HEAD"])
        .output();
    let Ok(o) = out else {
        return ("unknown".to_string(), false);
    };
    if !o.status.success() {
        return ("unknown".to_string(), false);
    }
    let commit = String::from_utf8_lossy(&o.stdout).trim().to_string();
    let dirty = std::process::Command::new("git")
        .args(["-C", &repo.display().to_string(), "status", "--porcelain"])
        .output()
        .map(|o| !String::from_utf8_lossy(&o.stdout).trim().is_empty())
        .unwrap_or(false);
    (if commit.is_empty() { "unknown".to_string() } else { commit }, dirty)
}

/// 一格的执行结果 ⇒ 一条结构化记录。
pub fn to_cell_record(
    run_id: &str,
    result: &CellResult,
    matrix_cell: Option<&crate::neuron_android::MatrixCell>,
    host_model_root: &Path,
    measured_at: &str,
) -> CellRecord {
    let mut rec = CellRecord::new_skeleton(
        run_id,
        "android",
        &result.model,
        &result.capability,
        &result.backend,
        &result.accel,
        measured_at,
    );
    if let Some(mc) = matrix_cell {
        rec.matrix_cell_id = Some(mc.id.clone());
        rec.channel = mc.channel.clone();
        rec.backend_family = mc.backend_family.clone();
        rec.accel_kind = mc.accel_kind.clone();
        rec.accel_env = mc.accel_env.clone();
        rec.matrix_status = mc.status.clone();
        rec.matrix_status_reason = mc.status_reason.clone();
        rec.sources = mc.source.to_vec();
    }

    // ---- 权重件身份（**稳定 cell id 的核心**） ----
    // ⚠️ **优先用执行层采到的那一份**（设备上的实际权重 ⇒ sha256 ＋ 字节数）。
    //    理由：宿主模型库里常常**只有原始档**，量化档（`-q8_0` / `-q4_k_m` …）
    //    **只在设备上** ⇒ ⇒ 宿主扫不到 ⇒ ⇒ 身份会落 `unknown` ⇒ ⇒
    //    「同一模型的多量化档分不出」这件事就复发。
    // ⚠️ 采不到 ⇒ **不编** sha256 ⇒ 落 None ⇒ cell id 那一段落 `unknown`。
    if let Some(mut w) = result.weight.clone() {
        if w.quantization.is_none() {
            w.quantization = quantization_of(&result.model);
        }
        rec.weight = Some(w);
    } else {
        // 兜底：扫宿主（**只**在执行层没采到时用 ⇒ 例如这格压根没跑起来）。
        let candidates = crate::neuron_android::host_model_candidates(
            host_model_root,
            &result.capability,
            &result.model,
            &result.backend,
        );
        if let Some(mut w) = candidates.iter().find_map(|d| scan_weight_dir(d)) {
            if w.quantization.is_none() {
                w.quantization = quantization_of(&result.model);
            }
            rec.weight = Some(w);
        }
    }
    // ⚠️ **文件里的真值优先于目录名的自称**（与采集时的优先级一致）
    //    ⇒ ⇒ 目录名说 q8_0、文件里其实是 f16 时 ⇒ ⇒ 这一栏落**真值** f16。
    rec.quantization = rec
        .weight
        .as_ref()
        .and_then(|w| w.quantization.clone())
        .or_else(|| quantization_of(&result.model));
    // ⚠️ **dtype 必须跟权重件对齐** —— 权重件里已经写着 `bfloat16` 了，
    //    而这一栏空着 ⇒ ⇒ **同一个事实落在两个字段、其中一个没填** ⇒ ⇒
    //    读者按 `dtype` 筛会以为「没有 dtype」⇒ ⇒ 数据自相矛盾。
    rec.dtype = rec.weight.as_ref().and_then(|w| w.dtype.clone());

    // ---- 可用性（三值） ----
    rec.availability = match result.outcome {
        CellOutcome::Usable => Availability::Available,
        // ⚠️ **「可用但结果不对」仍然算 available** —— 它确实跑通了、确实有读数；
        //    结果对不对是**正确性**那一栏的事。把它算成不可用 ⇒ 不可用清单会被
        //    灌满「跑不动」的假象。
        CellOutcome::UsableButWrongResult => Availability::Available,
        CellOutcome::Partial => Availability::Partial,
        CellOutcome::Unusable | CellOutcome::NotMeasured => Availability::Unavailable,
    };
    rec.reason_kind = result.reason.as_ref().map(|r| r.kind.name().to_string());
    rec.reason = result.reason.as_ref().map(|r| r.detail.clone());
    if rec.availability == Availability::Unavailable && rec.reason.is_none() {
        rec.reason = Some("没跑起来（执行层没给出原因）".to_string());
    }

    // ---- 读数（不可用格整块落 None） ----
    if matches!(result.outcome, CellOutcome::Usable | CellOutcome::UsableButWrongResult | CellOutcome::Partial) {
        rec.measurement = Some(to_measurement(result));
        rec.correctness = result.correctness.as_ref().map(|c| Correctness {
            // ⚠️ **机器词表**（pass/mismatch/fail/error）—— 人话标签只进 detail。
            verdict: c.verdict.name().to_string(),
            expect_contains: c.expect_contains.clone(),
            detail: c.detail.clone(),
            excerpt: c.text.clone(),
        });
    } else {
        // 不可用格：**不许**带读数 ⇒ 整块 None。
        rec.measurement = None;
        rec.correctness = None;
    }

    // ---- pin 读回 ----
    rec.pin_readback = result.pin_readback.as_ref().map(|v| {
        let backend_pins = v
            .get("backend_pins")
            .and_then(|x| x.as_object())
            .map(|o| {
                o.iter()
                    .filter_map(|(k, val)| val.as_str().map(|s| (k.clone(), s.to_string())))
                    .collect()
            })
            .unwrap_or_default();
        let accel_pins = v
            .get("accel_pins")
            .and_then(|x| x.as_object())
            .map(|o| {
                o.iter()
                    .filter_map(|(k, val)| val.as_str().map(|s| (k.clone(), s.to_string())))
                    .collect()
            })
            .unwrap_or_default();
        DataPinReadback {
            backend_pins,
            accel_pins,
            agrees: result.outcome != CellOutcome::Partial,
            why: None,
        }
    });

    // ---- 回落判定（独立于标签） ----
    rec.accel_effective = result.accel_effective;
    rec.accel_fallback_reason = result.accel_fallback_reason.clone();
    rec.notes = result.notes.clone();
    // ⚠️ **这一格引用了哪几件原始证据** ⇒ ⇒ 数据 ⇄ 证据互相指认（格子 → 原文）。
    rec.evidence_refs = result.evidence_refs.clone();

    // ---- 基线 → 负载（**两份分开** ⇒ ⇒ 不是同一份读数抄两遍）----
    // ⚠️ 基线是**跑之前**那份空闲遥测，负载是**跑完之后**那份 ⇒ ⇒ 两栏可以比。
    if let Some(tel) = &result.baseline_telemetry {
        rec.baseline = Some(telemetry_json(tel));
    }
    if let Some(tel) = &result.load_telemetry {
        rec.load = Some(telemetry_json(tel));
    }
    // 供电状态：跑之后那一份（负载面）说了算 ⇒ ⇒ 没有就退回基线面。
    let power_src = result
        .load_telemetry
        .as_ref()
        .or(result.baseline_telemetry.as_ref())
        .or(result.telemetry.as_ref());
    if let Some(tel) = power_src {
        rec.power_state = match (tel.battery_ac_powered, tel.battery_usb_powered) {
            (Some(true), _) => Some("AC".to_string()),
            (_, Some(true)) => Some("USB".to_string()),
            _ => Some("电池".to_string()),
        };
    }

    rec.build_cell_id();
    rec
}

/// 一份设备遥测 ⇒ 结构化 JSON（基线面与负载面**同一形状** ⇒ ⇒ 可以逐字段比）。
fn telemetry_json(tel: &crate::neuron_android::DeviceTelemetry) -> serde_json::Value {
    serde_json::json!({
        "cpu_busy_percent": tel.cpu_busy_percent,
        "gpu_busy_percent": tel.gpu_busy_percent,
        "rss_kb": tel.proc_rss_kb,
        "hwm_kb": tel.proc_hwm_kb,
        "gpu_mem_proc_bytes": tel.gpu_mem_proc_bytes,
        "gpu_mem_global_bytes": tel.gpu_mem_global_bytes,
        "battery_level_percent": tel.battery_level_percent,
        "ac_powered": tel.battery_ac_powered,
        "usb_powered": tel.battery_usb_powered,
        "thermal_zone_mc": tel.thermal_zone_mc,
        "other_process_load": tel.other_process_load.len(),
        "unmeasured": tel.unmeasured,
    })
}

/// 执行层的一格结果 ⇒ 结构化测量块。
fn to_measurement(result: &CellResult) -> Measurement {
    let tel = result.telemetry.clone();
    let mut m = Measurement::empty();
    m.ttft_ms_median = result.median_ttft_ms().map(|x| x as f64);
    m.tokens_per_s_median = result.median_tokens_per_s();
    m.decode_ms_median = result.median_total_ms().map(|x| x as f64);
    // ⚠️ **窗口口径必须带过来** ⇒ ⇒ 读者才知道这个 tok/s 是怎么除出来的。
    m.tokens_per_s_window = result.tokens_per_s_window();
    for s in &result.samples {
        if let Some(t) = s.ttft_ms {
            m.ttft_ms_samples.push(t as f64);
        }
        if let Some(t) = s.tokens_per_s {
            m.tokens_per_s_samples.push(t);
        }
        if let Some(t) = s.completion_tokens {
            m.completion_tokens_median = Some(t as f64);
        }
        m.reps.push(serde_json::json!({
            "task_id": s.task_id,
            "ttft_ms": s.ttft_ms,
            "decode_ms": s.decode_ms,
            "total_ms": s.total_ms,
            "completion_tokens": s.completion_tokens,
            "tokens_per_s": s.tokens_per_s,
            "tokens_per_s_window": s.tokens_per_s_window,
            "ok": s.ok,
            "error": s.error,
            "answer_excerpt": s.answer.as_ref().map(|a| a.chars().take(400).collect::<String>()),
        }));
    }
    if let Some(t) = &tel {
        m.rss_bytes = t.proc_rss_kb.map(|kb| kb * 1024);
        m.peak_rss_bytes = t.proc_hwm_kb.map(|kb| kb * 1024);
        m.cpu_busy_percent = t.cpu_busy_percent;
        m.gpu_busy_percent = t.gpu_busy_percent;
        // ⚠️ 显存：进程不在 dumpsys gpu 的 Proc 列表里 ⇒ **实测的 0**（不是估算）。
        m.vram_bytes = if t.gpu_mem_proc_listed {
            t.gpu_mem_proc_bytes
        } else {
            Some(0)
        };
        m.vram_measured = true;
        m.vram_reason = Some(if t.gpu_mem_proc_listed {
            "dumpsys gpu 的 per-proc 行（这一格真的占着 GPU 内存）".to_string()
        } else {
            "这一格没有 GPU 分配 ⇒ 进程不在 dumpsys gpu 的 Proc 列表里 ⇒ 该进程 GPU 内存＝0（**实测的 0**，不是估算）".to_string()
        });
        // ⚠️ 功耗：读不到就写「未测到 ＋ 原因」，**不许**留空、**不许**估算。
        m.power_measured = t.current_ua.is_some();
        m.power_watts = t.current_ua.map(|ua| (ua as f64) / 1_000_000.0);
        if !m.power_measured {
            m.power_reason = Some(
                "设备 fuelgauge 没有 current_now（只有 device/fg_data/online/power/subsystem/type/uevent/wakeup84）⇒ ⇒ **未测到**"
                    .to_string(),
            );
        }
        // ⚠️ **遥测自己记的「没测到」逐条带过来**（内存没测到 / 显存没测到 / 热区读不到 …）
        //    ⇒ ⇒ 丢一条 ＝ 那一项在结构化数据里**不留痕** ⇒ ⇒ 变成「留白」⇒ ⇒ 假绿。
        for u in &t.unmeasured {
            m.unmeasured.push(u.clone());
        }
        if t.gpu_busy_percent.is_none() {
            m.unmeasured.push("GPU 忙碌率：读不到 gpubusy 的百分比 ⇒ 未测到".to_string());
        }
    }
    m
}

/// 仓路径的**规范形**（把 junction / 相对路径解析成真实落点）。
///
/// ⚠️ 为什么要规范化：跑测常在 `.worktrees/` 下的 junction 里跑（兄弟仓是指过去的）
///    ⇒ ⇒ 不解析就落 `..\\.worktrees\\neuron` 这种**指向别的仓的假路径**
///    ⇒ ⇒ 快照进仓后，读者按那个路径找不到人。
pub fn canonical_repo_path(p: &Path) -> String {
    let raw = std::fs::canonicalize(p)
        .map(|c| c.display().to_string())
        .unwrap_or_else(|_| p.display().to_string());
    // Windows 的 canonicalize 带 `\\?\` 前缀 ⇒ 去掉（人读的那个形式）。
    raw.strip_prefix("\\\\?\\").unwrap_or(&raw).to_string()
}

/// 这一轮跑测的供电状态（AC / USB / 电池）—— 从任一格的遥测里取。
fn power_state_of(report: &AndroidBenchReport) -> Option<String> {
    for c in &report.cells {
        for tel in [
            c.load_telemetry.as_ref(),
            c.baseline_telemetry.as_ref(),
            c.telemetry.as_ref(),
        ]
        .into_iter()
        .flatten()
        {
            return Some(
                match (tel.battery_ac_powered, tel.battery_usb_powered) {
                    (Some(true), _) => "AC".to_string(),
                    (_, Some(true)) => "USB".to_string(),
                    _ => "电池".to_string(),
                },
            );
        }
    }
    None
}

/// 一份执行报告 ⇒ manifest 骨架。
pub fn to_manifest(
    run_id: &str,
    report: &AndroidBenchReport,
    origins: &RepoOrigins,
    host_model_root: &Path,
    prompt_set_id: &str,
    suite_path: Option<&Path>,
) -> RunManifest {
    let (shadow_commit, shadow_dirty) = git_commit(&origins.shadow_repo);
    let (neuron_commit, neuron_dirty) = git_commit(&origins.neuron_repo);
    let generation = Generation {
        max_tokens: report.protocol.max_tokens,
        temperature: report.protocol.temperature,
        seed: None,
        reps: report.protocol.reps,
        warmup: report.protocol.warmup,
    };
    let mut m = RunManifest::new(
        run_id,
        &report.mode,
        &report.suite_name,
        prompt_set_id,
        generation,
        DataDeviceInfo {
            serial: report.host.resolved_serial.clone(),
            model: report.device.model.clone(),
            codename: report.device.codename.clone(),
            soc: report.device.soc.clone(),
            android: report.device.android.clone(),
            abi: report.device.abi.clone(),
            power_state: power_state_of(report),
        },
        RepoSource {
            repo: canonical_repo_path(&origins.shadow_repo),
            commit: shadow_commit,
            dirty: Some(shadow_dirty),
        },
        RepoSource {
            repo: canonical_repo_path(&origins.neuron_repo),
            commit: neuron_commit,
            dirty: Some(neuron_dirty),
        },
        DataMatrixSource {
            path: report.matrix_source.path.clone(),
            schema: report.matrix_source.schema.clone(),
            generated_at: report.matrix_source.generated_at.clone(),
            total_cells: report.matrix_source.total_cells,
            android_cells: report.matrix_source.android_cells,
        },
    );
    // ⚠️ **套件路径 ≠ 矩阵路径** —— 之前这两个字段记的是同一个东西（矩阵那个）
    //    ⇒ ⇒ 快照里「套件」那一栏指的其实是矩阵 ⇒ ⇒ 说谎。
    m.suite_path = suite_path.map(|p| p.display().to_string());
    // ⚠️ **开跑 ≠ 收工**：`report.generated_at` 是**跑之前**那一刻（报告骨架建的时间）
    //    ⇒ ⇒ 拿它当 finished_at ⇒ ⇒ 收工时间等于开跑时间 ⇒ ⇒ 时间这一栏说谎。
    m.started_at = Some(report.generated_at.clone());
    m.finished_at = Some(crate::neuron_android::utc_now());
    m.prompts.insert(
        "correctness".to_string(),
        Prompt {
            id: "correctness".to_string(),
            text: report.protocol.correctness_prompt.clone(),
            expect_contains: Some(report.protocol.correctness_expect.clone()),
        },
    );
    m.prompts.insert(
        "throughput".to_string(),
        Prompt {
            id: "throughput".to_string(),
            text: report.protocol.throughput_prompt.clone(),
            expect_contains: None,
        },
    );
    // ⚠️ **原始证据清单进 manifest** ⇒ ⇒ 每件证据的**相对路径 ＋ 采集时刻 ＋
    //    字节数 ＋ sha256** 都在 manifest 里 ⇒ ⇒ 读者能从任一格跳到原文，
    //    也能从原文跳回是哪一格、哪一刻。
    m.evidence = report.evidence.clone();
    let _ = host_model_root;
    m
}

/// 汇总（从 cells 现算）。
pub fn counts_of(cells: &[CellRecord]) -> Counts {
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
        // ⚠️ 「未测到」在执行层里**不是一个变体**，而是好几个原因类别
        //    （设备不可达 / 设备上没二进制 / 只跑了 dry-run / 没东西可测）
        //    ⇒ ⇒ 这里按类别白名单判定 ⇒ 不许把「跑挂了」也算成「未测到」
        //    （两者在报告里含义完全不同）。
        if matches!(
            cell.reason_kind.as_deref(),
            Some("device-unreachable")
                | Some("neuron-binary-missing")
                | Some("dry-run")
                | Some("no-task-for-capability")
        ) {
            c.not_measured += 1;
        }
    }
    c
}