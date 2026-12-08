//! 从**结构化数据**生成面向人的摘要（md）＋ 既有形状的兼容投影（legacy json）。
//!
//! # 这一层为什么存在
//!
//! 事实源是 run.json ＋ cells.jsonl（版本化 schema 钉死）。
//! 这两份文件之外的一切产物 —— 面向人的 md、给既有闸看的兼容 json ——
//! 都必须**从落盘的结构化数据再读回来**生成 ⇒ ⇒ 它们不可能与事实源漂移。
//!
//! # 兼容投影的用途
//!
//! scripts/check-neuron-android-report.mjs 是既有闸，它读旧形状的
//! neuron-android-report.json ⇒ ⇒ 这里把结构化记录**投影**回那个形状
//! （只搬运，不重新判定）⇒ ⇒ 既有闸的判据一字不改地继续承重。
//!
//! ⚠️ 投影里的 id 用**矩阵格 id**（不带权重件后缀）—— 既有闸是拿它跟
//!    矩阵逐格对账的 ⇒ ⇒ 带后缀就对不上。

use crate::neuron_android_data::{Availability, CellRecord, Correctness, RunManifest};
use serde_json::{json, Value};
use std::collections::BTreeSet;

/// 毫秒。
fn fmt_ms(v: Option<f64>) -> String {
    match v {
        Some(x) if x >= 100.0 => format!("{:.0} ms", x),
        Some(x) => format!("{:.1} ms", x),
        None => "—".to_string(),
    }
}

/// 字节。
fn fmt_bytes(v: Option<u64>) -> String {
    match v {
        Some(b) if b >= 1_048_576 => format!("{:.1} MB", b as f64 / 1_048_576.0),
        Some(b) if b >= 1024 => format!("{:.1} KB", b as f64 / 1024.0),
        Some(b) => format!("{b} B"),
        None => "—".to_string(),
    }
}

/// 可用性的人话。
fn availability_text(a: &Availability, reason: Option<&str>) -> String {
    match a {
        Availability::Available => "✔ 可用".to_string(),
        Availability::Partial => match reason {
            Some(r) if !r.trim().is_empty() => format!("◐ 部分可用（{r}）"),
            _ => "◐ 部分可用".to_string(),
        },
        Availability::Unavailable => match reason {
            Some(r) if !r.trim().is_empty() => format!("✘ 不可用（{r}）"),
            _ => "✘ 不可用".to_string(),
        },
    }
}

/// 正确性判定的人话。
fn correctness_text(c: Option<&Correctness>) -> String {
    match c {
        None => "—".to_string(),
        Some(c) => match c.verdict.as_str() {
            "pass" => "✔ 通过".to_string(),
            "mismatch" => "◐ 可运行但结果不符".to_string(),
            "fail" => "✘ 失败".to_string(),
            "error" => "✘ 报错".to_string(),
            other => other.to_string(),
        },
    }
}

/// 显存那一栏：实测值或「未测到 ＋ 原因」。
fn vram_text(m: Option<&crate::neuron_android_data::Measurement>) -> String {
    match m {
        None => "—".to_string(),
        Some(m) => {
            if !m.vram_measured {
                match &m.vram_reason {
                    Some(r) if !r.trim().is_empty() => format!("未测到（{r}）"),
                    _ => "未测到".to_string(),
                }
            } else {
                match m.vram_bytes {
                    Some(0) => "0 B（实测的 0：这一格没占 GPU 内存）".to_string(),
                    Some(b) => fmt_bytes(Some(b)),
                    None => "未测到".to_string(),
                }
            }
        }
    }
}

/// 加速档真生效？三值（没判过 / 生效 / 回落）。
fn accel_text(cell: &CellRecord) -> String {
    match cell.accel_effective {
        None => "—".to_string(),
        Some(true) => "✔ 生效".to_string(),
        Some(false) => match &cell.accel_fallback_reason {
            Some(r) if !r.trim().is_empty() => format!("✘ 回落（{r}）"),
            _ => "✘ 回落".to_string(),
        },
    }
}

/// 一格的一行（总表）。
fn row_line(cell: &CellRecord) -> String {
    let m = cell.measurement.as_ref();
    let ttft = m.and_then(|x| x.ttft_ms_median);
    let tps = m.and_then(|x| x.tokens_per_s_median);
    let ctk = m.and_then(|x| x.completion_tokens_median);
    let rss = m.and_then(|x| x.rss_bytes);
    let peak = m.and_then(|x| x.peak_rss_bytes);
    format!(
        "| {} | {} | {} | {} | {} | {} | {} | {} | {} | {} | {} | {} |",
        cell.model,
        cell.backend,
        cell.accel,
        availability_text(&cell.availability, cell.reason.as_deref()),
        accel_text(cell),
        fmt_ms(ttft),
        match tps {
            Some(x) => match m.and_then(|x| x.tokens_per_s_window.as_deref()) {
                // ⚠️ **整段窗口**的数字必须带标记 ⇒ ⇒ 否则读者会把它与「解码窗口」
                //    的数字并排比 ⇒ ⇒ 那是**假可比**。
                Some("end-to-end") => format!("{x:.3}（整段窗口）"),
                _ => format!("{x:.3}"),
            },
            None => "—".to_string(),
        },
        match ctk {
            Some(x) => format!("{x:.0}"),
            None => "—".to_string(),
        },
        fmt_bytes(rss),
        fmt_bytes(peak),
        vram_text(m),
        correctness_text(cell.correctness.as_ref()),
    )
}

/// 从结构化数据生成面向人的 md（**面向人的摘要**，不是事实源）。
pub fn render_markdown(manifest: &RunManifest, cells: &[CellRecord]) -> String {
    let mut l: Vec<String> = Vec::new();
    let d = &manifest.device;
    l.push("# neuron × Android 真机矩阵报告（面向人的摘要）".to_string());
    l.push(String::new());
    l.push(format!(
        "> ⚠️ **这份 md 不是事实源** —— 事实源是同目录的 run.json ＋ cells.jsonl（schema {}）⇒ ⇒ 本文件由那两份文件生成 ⇒ ⇒ 要筛要查请读结构化数据。",
        manifest.schema_version
    ));
    l.push(format!("> run_id：{} · 生成时间：{} · 模式：{}", manifest.run_id, manifest.generated_at, manifest.mode));
    l.push(format!(
        "> 设备：{}（{} / {} / Android {} · {}）· 序列号：{}",
        d.model, d.codename, d.soc, d.android, d.abi, d.serial
    ));
    l.push(format!(
        "> 来源仓：shadow @ {}（{}）· neuron @ {}（{}）",
        manifest.shadow.commit,
        if manifest.shadow.dirty.unwrap_or(false) { "工作树脏" } else { "干净" },
        manifest.neuron.commit,
        if manifest.neuron.dirty.unwrap_or(false) { "工作树脏" } else { "干净" },
    ));
    l.push(format!(
        "> 矩阵出处：{}（{} 格，其中 android {} 格）· 套件：{}",
        manifest.matrix.path, manifest.matrix.total_cells, manifest.matrix.android_cells, manifest.suite_id
    ));
    l.push(String::new());

    l.push("## 0. 测量口径".to_string());
    l.push(String::new());
    l.push("| 项 | 取法 |".to_string());
    l.push("|---|---|".to_string());
    l.push("| TTFT | 请求发出 → 第一个内容 token 到达（流式面） |".to_string());
    l.push("| 吞吐 tok/s | 权威 token 数（非流式 usage.completion_tokens）÷ 解码时长 |".to_string());
    l.push(format!(
        "| 预热 / 重复 | 预热 {} 次 ＋ 正式 {} 次，取中位数 |",
        manifest.generation.warmup, manifest.generation.reps
    ));
    l.push(format!(
        "| 生成参数 | max_tokens={} · temperature={} · seed={} |",
        manifest.generation.max_tokens,
        manifest.generation.temperature,
        manifest.generation
            .seed
            .map(|s| s.to_string())
            .unwrap_or_else(|| "未固定（该项不可比）".to_string())
    ));
    l.push(format!("| CPU 忙碌率 | {} |", manifest.telemetry_config.cpu_source));
    l.push(format!("| GPU 忙碌率 | {} |", manifest.telemetry_config.gpu_source));
    l.push(format!("| 内存 | {} |", manifest.telemetry_config.memory_source));
    l.push(format!("| 显存 | {} |", manifest.telemetry_config.vram_source));
    l.push(format!("| 功耗 | {} |", manifest.telemetry_config.power_source));
    for key in ["correctness", "throughput"] {
        if let Some(p) = manifest.prompts.get(key) {
            let expect = p
                .expect_contains
                .as_ref()
                .map(|e| format!("（期望含 {e}）"))
                .unwrap_or_default();
            l.push(format!("| 提示词 {} | {}{} |", key, p.text, expect));
        }
    }
    l.push(String::new());

    l.push("## 1. 已测组合（逐格）".to_string());
    l.push(String::new());
    let measured: Vec<&CellRecord> = cells
        .iter()
        .filter(|c| c.availability != Availability::Unavailable)
        .collect();
    if measured.is_empty() {
        l.push("（本次没有跑出任何可用格 —— 原因见第 3 节。）".to_string());
    } else {
        l.push("| 模型 | 后端 | 加速开关 | 可用性 | 加速档真生效 | TTFT（中位） | tok/s（中位） | 生成 token | 常驻内存 | 峰值内存 | 显存 | 正确性 |".to_string());
        l.push("|---|---|---|---|---|---|---|---|---|---|---|---|".to_string());
        for c in &measured {
            l.push(row_line(c));
        }
    }
    l.push(String::new());

    l.push("## 2. 总表（组合为行；不可用的组合照样占一行）".to_string());
    l.push(String::new());
    l.push("| # | 模型 | 后端 | 加速开关 | 可用性 | 加速档真生效 | TTFT | tok/s | 生成 token | 常驻内存 | 峰值内存 | 显存 | 正确性 |".to_string());
    l.push("|---|---|---|---|---|---|---|---|---|---|---|---|---|".to_string());
    for (i, c) in cells.iter().enumerate() {
        let m = c.measurement.as_ref();
        let ttft = m.and_then(|x| x.ttft_ms_median);
        let tps = m.and_then(|x| x.tokens_per_s_median);
        let ctk = m.and_then(|x| x.completion_tokens_median);
        let rss = m.and_then(|x| x.rss_bytes);
        let peak = m.and_then(|x| x.peak_rss_bytes);
        l.push(format!(
            "| {} | {} | {} | {} | {} | {} | {} | {} | {} | {} | {} | {} | {} |",
            i + 1,
            c.model,
            c.backend,
            c.accel,
            availability_text(&c.availability, c.reason.as_deref()),
            accel_text(c),
            fmt_ms(ttft),
            match tps {
                Some(x) => match m.and_then(|x| x.tokens_per_s_window.as_deref()) {
                    // ⚠️ **整段窗口**的数字必须带标记 ⇒ ⇒ 否则读者会把它与「解码窗口」
                    //    的数字并排比 ⇒ ⇒ 那是**假可比**。
                    Some("end-to-end") => format!("{x:.3}（整段窗口）"),
                    _ => format!("{x:.3}"),
                },
                None => "—".to_string(),
            },
            match ctk {
                Some(x) => format!("{x:.0}"),
                None => "—".to_string(),
            },
            fmt_bytes(rss),
            fmt_bytes(peak),
            vram_text(m),
            correctness_text(c.correctness.as_ref()),
        ));
    }
    l.push(String::new());

    l.push("## 3. 没跑成 / 打折的格子：原因".to_string());
    l.push(String::new());
    let mut by_reason: Vec<(String, Vec<String>)> = Vec::new();
    for c in cells.iter().filter(|c| c.availability != Availability::Available) {
        let key = c
            .reason
            .clone()
            .filter(|r| !r.trim().is_empty())
            .unwrap_or_else(|| c.availability.as_str().to_string());
        let id = c
            .matrix_cell_id
            .clone()
            .unwrap_or_else(|| c.cell_id.clone());
        match by_reason.iter_mut().find(|(k, _)| *k == key) {
            Some((_, ids)) => ids.push(id),
            None => by_reason.push((key, vec![id])),
        }
    }
    if by_reason.is_empty() {
        l.push("（全部格子都可用。）".to_string());
    } else {
        for (k, ids) in &by_reason {
            let tail = if ids.len() <= 8 {
                format!("：{}", ids.join("、"))
            } else {
                String::new()
            };
            l.push(format!("- **{k}** —— {} 格{}", ids.len(), tail));
        }
    }
    l.push(String::new());

    l.push("## 4. 权重件身份（稳定 cell id 的最后一段）".to_string());
    l.push(String::new());
    l.push("| 模型 | 量化 | dtype | 权重件（sha256 前 12 位 ＋ 字节数） | cell id |".to_string());
    l.push("|---|---|---|---|---|".to_string());
    for c in cells.iter() {
        let w = match &c.weight {
            Some(w) => w.short_id(),
            None => "unknown（这一格没采到权重身份 ⇒ 不编）".to_string(),
        };
        l.push(format!(
            "| {} | {} | {} | {} | {} |",
            c.model,
            c.quantization.clone().unwrap_or_else(|| "—".to_string()),
            c.dtype.clone().unwrap_or_else(|| "—".to_string()),
            w,
            c.cell_id,
        ));
    }
    l.push(String::new());

    // ---- 原始设备侧证据（**下游数值的出处**）----
    l.push("## 5. 原始设备侧证据（**下游数值的出处**）".to_string());
    l.push(String::new());
    if manifest.evidence.is_empty() {
        l.push("- （本次没有原始证据 —— dry-run 或那一轮没连设备。）".to_string());
    } else {
        l.push("| 种类 | 相位 | 相对路径 | 字节 | 采集时刻 |".to_string());
        l.push("|---|---|---|---|---|".to_string());
        for a in &manifest.evidence {
            l.push(format!(
                "| {} | {} | `{}` | {} | {} |",
                a.kind,
                a.label,
                a.path,
                a.bytes,
                a.captured_at
            ));
        }
        l.push(String::new());
        l.push("- 每一格引用了哪几件证据 ⇒ ⇒ 见 cells.jsonl 的 `evidence_refs`。".to_string());
        l.push("- ⚠️ 这些文件是**设备侧原文**（逐字节）⇒ ⇒ 例如显存那几行可以在 `evidence/dumpsys_gpu/` 里逐字核对（`Proc <pid> total: <bytes>`）。".to_string());
    }
    l.push(String::new());

    l.push("## 6. 这份数据**没有**证明什么".to_string());
    l.push(String::new());
    for n in &manifest.limitations {
        l.push(format!("- {n}"));
    }
    if manifest.limitations.is_empty() {
        l.push("- （manifest 里没写限制 —— 那本身就是一条限制。）".to_string());
    }
    l.push(String::new());

    l.push("## 7. 结构化产物清单（**事实源**）".to_string());
    l.push(String::new());
    l.push("- run.json —— 本次跑的 manifest（run_id / schema_version / 时间戳 / 两仓 commit / 设备 / 提示词集与生成参数 / 预算与遥测配置 / cell id 清单 / 汇总计数）。".to_string());
    l.push("- cells.jsonl —— 逐格记录，**逐行追加**；每行一条，带稳定 cell id（含权重件身份）＋ 扁平可枚举维度 ＋ 读数 ＋ 正确性 ＋ 回落判定 ＋ 出处。".to_string());
    l.push("- benchmark/suites/neuron-android-schema.json —— 版本化 schema（两份产物都按它校验）。".to_string());
    l.push("- neuron-android-report.json —— **既有形状的兼容投影**（只搬运，不重新判定）⇒ ⇒ 给 scripts/check-neuron-android-report.mjs 判。".to_string());
    l.push("- 本文件（md）—— 面向人的摘要，由上面两份结构化数据生成。".to_string());
    l.push(String::new());
    l.push("### md 去留结论".to_string());
    l.push(String::new());
    l.push("- **结论：md 保留，但降级为「面向人的摘要」，由结构化数据生成。**".to_string());
    l.push("- **理由**：文档页（第二个任务）要的是**可筛选**的结构化数据 ⇒ 事实源必须是机器可读的那一份 ⇒ md 天然做不到筛选 ⇒ ⇒ 把它留作事实源只会招致第二份手写数字漂移；反过来**停写** md 会打断既有消费方（仓内已有报告页按 md 读）。⇒ ⇒ 折中＝**唯一事实源是结构化数据，md 是它的投影**。".to_string());
    l.push("- **纪律**：md 里**不许**再手写任何数字 ⇒ 每一格读数都从 cells.jsonl 渲染而来 ⇒ ⇒ 手改 md 会在下一次生成时被覆盖（这正是要的效果）。".to_string());
    l.push(String::new());

    l.join("\n")
}

/// 结构化记录 ⇒ 既有形状（Node 报告那一族）的兼容投影。
///
/// ⚠️ **只搬运，不重新判定** —— 既有闸（check-neuron-android-report.mjs）
///    的判据一字不改地继续承重。
pub fn legacy_report(manifest: &RunManifest, cells: &[CellRecord]) -> Value {
    let mut rows: Vec<Value> = Vec::with_capacity(cells.len());
    for c in cells {
        rows.push(legacy_row(c));
    }
    let models: BTreeSet<&str> = cells.iter().map(|c| c.model.as_str()).collect();
    let protocol = json!({
        "max_tokens": manifest.generation.max_tokens,
        "temperature": manifest.generation.temperature,
        "seed": manifest.generation.seed,
        "reps": manifest.generation.reps,
        "warmup": manifest.generation.warmup,
        "prompts": {
            "correctness": manifest.prompts.get("correctness").map(|p| json!({
                "id": p.id, "text": p.text, "expect_contains": p.expect_contains,
            })),
            "throughput": manifest.prompts.get("throughput").map(|p| json!({
                "id": p.id, "text": p.text, "expect_contains": p.expect_contains,
            })),
        },
        "telemetry": {
            "cpu_source": manifest.telemetry_config.cpu_source,
            "gpu_source": manifest.telemetry_config.gpu_source,
            "memory_source": manifest.telemetry_config.memory_source,
            "vram_source": manifest.telemetry_config.vram_source,
            "power_source": manifest.telemetry_config.power_source,
        },
    });
    json!({
        "schema": "shadow.neuron-android-report/1",
        "generated_at": manifest.generated_at,
        "generator": "shadow-benchmark/rust（结构化数据的兼容投影）",
        "device": {
            "model": manifest.device.model,
            "codename": manifest.device.codename,
            "soc": manifest.device.soc,
            "android": manifest.device.android,
            "abi": manifest.device.abi,
            "serial": manifest.device.serial,
            "serial_used": manifest.device.serial,
            "serial_policy": Value::Null,
        },
        "neuron_changes": Value::Null,
        "matrix_stats": {
            "models": models.len(),
            "cells": manifest.matrix.total_cells,
            "android_cells": manifest.matrix.android_cells,
            "path": manifest.matrix.path,
        },
        "protocol": protocol,
        "summary": {
            "total_rows": manifest.counts.total,
            "available": manifest.counts.available,
            "partial": manifest.counts.partial,
            "unavailable": manifest.counts.unavailable,
            "not_measured": manifest.counts.not_measured,
        },
        "rows": rows,
        "windows": Value::Null,
        "limitations": manifest.limitations,
        "source": {
            "run_id": manifest.run_id,
            "schema_version": manifest.schema_version,
            "run_json": "run.json",
            "cells_jsonl": "cells.jsonl",
            "shadow_commit": manifest.shadow.commit,
            "neuron_commit": manifest.neuron.commit,
        },
    })
}

/// 一格 ⇒ 旧形状的一行。
fn legacy_row(c: &CellRecord) -> Value {
    let id = c.matrix_cell_id.clone().unwrap_or_else(|| c.cell_id.clone());
    let availability = json!({
        "status": c.availability.as_str(),
        "reason": c.reason,
    });
    let speed = match &c.measurement {
        None => Value::Null,
        Some(m) => json!({
            "ttft_ms_median": m.ttft_ms_median,
            "ttft_ms_samples": m.ttft_ms_samples,
            "tokens_per_s_median": m.tokens_per_s_median,
            "tokens_per_s_samples": m.tokens_per_s_samples,
            "decode_ms_median": m.decode_ms_median,
            "total_ms_median": m.total_ms_median,
            "completion_tokens_median": m.completion_tokens_median,
            "reps": m.reps,
        }),
    };
    let memory = match &c.measurement {
        None => Value::Null,
        Some(m) => json!({
            "baseline_rss_bytes": m.baseline_rss_bytes,
            "load_rss_bytes": m.rss_bytes,
            "peak_rss_bytes": m.peak_rss_bytes,
            "source": manifest_memory_source(),
        }),
    };
    let vram = match &c.measurement {
        None => Value::Null,
        Some(m) => json!({
            "measured": m.vram_measured,
            "proc_bytes": m.vram_bytes,
            "global_total_bytes": Value::Null,
            "reason": m.vram_reason,
        }),
    };
    let correctness = match &c.correctness {
        None => Value::Null,
        Some(k) => json!({
            "verdict": k.verdict,
            "detail": k.detail,
            "expect_contains": k.expect_contains,
            "text": k.excerpt,
            "ttft_ms": Value::Null,
            "total_ms": Value::Null,
        }),
    };
    let pin = match &c.pin_readback {
        None => Value::Null,
        Some(p) => json!({
            "object": "test_pin",
            "backend_pins": p.backend_pins,
            "accel_pins": p.accel_pins,
            "agrees": p.agrees,
            "why": p.why,
        }),
    };
    json!({
        "id": id,
        "platform": c.platform,
        "channel": c.channel,
        "model": c.model,
        "capability": c.capability,
        "backend": c.backend,
        "accel": c.accel,
        "accel_kind": c.accel_kind,
        "accel_env": c.accel_env,
        "matrix_status": c.matrix_status,
        "availability": availability,
        "speed": speed,
        "memory": memory,
        "vram": vram,
        "correctness": correctness,
        "pin_readback": pin,
        "accel_effective": c.accel_effective,
        "accel_fallback_reason": c.accel_fallback_reason,
        "telemetry": {
            "baseline": c.baseline,
            "load": c.load,
        },
        "notes": c.notes,
    })
}

/// 内存栏的出处（与既有报告同口径）。
fn manifest_memory_source() -> String {
    "/proc/<pid>/status 的 VmRSS / VmHWM（VmHWM 是内核记的峰值）".to_string()
}

