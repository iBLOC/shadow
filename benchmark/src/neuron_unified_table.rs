//! **统一表** —— Android 与 Windows 的 benchmark 合成**一张表**，platform 是表内一列。
//!
//! ## 它是什么
//!
//! 一份**版本化结构化数据**（`benchmark/suites/neuron-unified-table.json`）：每一行
//! 就是**数据层那一层**的 `CellRecord`（`shadow.neuron-android-data/2`）⇒ ⇒
//! **单元格字段没变、availability 枚举没加值** ⇒ ⇒ neuron 文档侧照旧按那九维筛
//! （platform 是其中一维）。
//!
//! ## 口径（三条硬约束）
//!
//! 1. **一个矩阵格子 ⇒ 一行** ⇒ ⇒ 表覆盖**全量计划**（Android ＋ Windows）
//!    ⇒ ⇒ platform 是**表内一列**（不是分表、不是分页）。
//! 2. **没有真读数 ⇒ 未测到 ＋ 原因** ⇒ ⇒ 不估算、不留空、不拿 CPU 的数字冒充
//!    Vulkan/CUDA 读数。
//! 3. **结构性判死优先于旧读数** ⇒ ⇒ 矩阵判 `not-on-android`（那一档在 Android
//!    上**不成立**）⇒ ⇒ 即使旧 run 里有一行「回落 CPU」的读数，也**不许**进表
//!    ⇒ ⇒ 否则那正是「失败长得像成功」。
//!
//! ## 为什么「未测到」那一行不带 `measurement`
//!
//! 数据层自己的 schema 写着「**不可用格整块不许出现**（闸会判红）」⇒ ⇒ 那一行
//! 的 `measurement` 是 `None`（**不是**一堆 null 的读数）⇒ ⇒ 「没测到什么」
//! 由**已有的** `reason` ＋ `notes` 两栏写清（不许另开字段）。

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use serde_json::{json, Value};

use crate::neuron_android_data::{read_cells, Availability, CellRecord, DATA_SCHEMA_VERSION};

/// 统一表这份产物的 schema 版本（**新的一份产物**，与数据层 cell schema 无关）。
pub const UNIFIED_TABLE_SCHEMA: &str = "shadow.neuron-unified-table/1";

/// 筛选维度（**只用数据层那些扁平可枚举字段** ⇒ ⇒ 不自造维度）。
pub const UNIFIED_TABLE_DIMS: &[&str] = &[
    "platform",
    "channel",
    "model",
    "backend",
    "accel",
    "quantization",
    "dtype",
    "availability",
    "correctness.verdict",
];

/// **结构性判死**的矩阵状态（**矩阵判它「今天没有可跑的东西」**）。
pub const STRUCTURAL_DEAD: &[&str] = &[
    "not-in-channel",
    "not-wired",
    "not-in-neuron",
    "not-on-android",
];

/// 矩阵状态 ＋ 平台 ⇒ 数据层的 `reason_kind`。
pub fn reason_kind_for(status: &str, platform: &str) -> &'static str {
    match status {
        "not-in-channel" => "not-in-channel",
        "not-wired" => "not-wired",
        "not-in-neuron" => "not-in-neuron",
        // 「这一档在本平台不成立」⇒ ⇒ 与「跑出了但回落 CPU」是**两件事**。
        "not-on-android" => "accel-unavailable",
        _ => {
            if platform == "windows" {
                // ⚠️ Windows 长跑本轮**未排期** ⇒ ⇒ 「只展开计划、未连主机」。
                "dry-run"
            } else {
                "weights-missing"
            }
        }
    }
}

/// 产统一表要的参数。
#[derive(Debug, Clone)]
pub struct UnifiedOptions {
    /// 矩阵文件（**全量计划**：Android ＋ Windows）。
    pub matrix_path: PathBuf,
    /// 跑测产物目录（每个子目录一个 run，内含 `cells.jsonl`）。
    pub run_dirs: Vec<PathBuf>,
    /// 统一表写到哪里。
    pub out_path: PathBuf,
    /// 这一份产物的 run id（表内每行都带着它）。
    pub run_id: String,
    /// 生成时刻（UTC ISO 8601）。
    pub measured_at: String,
}

/// 产出来的东西。
#[derive(Debug, Clone)]
pub struct UnifiedTable {
    pub value: Value,
    pub rows: Vec<CellRecord>,
}

/// 一个目录下的 run 子目录（**按名字排** ⇒ ⇒ 后一个 run 覆盖前一个 ⇒ ⇒
/// 「跑得晚的算数」，与顺序无关）。
fn run_subdirs(dir: &Path) -> Vec<PathBuf> {
    let mut out: Vec<PathBuf> = Vec::new();
    let Ok(entries) = std::fs::read_dir(dir) else {
        return out;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() && path.join("cells.jsonl").exists() {
            out.push(path);
        }
    }
    out.sort();
    out
}

/// 造统一表。
pub fn build_unified_table(opts: &UnifiedOptions) -> Result<UnifiedTable, String> {
    let matrix_text = std::fs::read_to_string(&opts.matrix_path)
        .map_err(|e| format!("读不到矩阵文件 {}：{e}", opts.matrix_path.display()))?;
    let matrix: Value = serde_json::from_str(&matrix_text)
        .map_err(|e| format!("矩阵文件不是合法 JSON：{e}"))?;
    let cells = matrix
        .get("cells")
        .and_then(Value::as_array)
        .ok_or_else(|| "矩阵里没有 cells 段".to_string())?
        .clone();

    // ---- 实测读数（按 matrix_cell_id 索引）----
    let mut measured: BTreeMap<String, CellRecord> = BTreeMap::new();
    let mut sources: Vec<Value> = Vec::new();
    for dir in &opts.run_dirs {
        // ⚠️ **给了跑测目录，它就必须真的在、真的里有 run** ⇒ ⇒ 否则产出来的那份
        //    表**没有真读数**⇒ ⇒ 而「没读数」与「没找到读数」在表里长得**一样**
        //    ⇒ ⇒ **失败长得像成功** ⇒ ⇒ 那一格必须**判不了**（退出码 2）。
        if !dir.is_dir() {
            return Err(format!(
                "跑测产物目录读不到：{}（目录不在 ⇒ ⇒ 这一份表会**没有真读数**⇒ ⇒ 判不了，不许当成「没跑出读数」）",
                dir.display()
            ));
        }
        let run_dirs = run_subdirs(dir);
        if run_dirs.is_empty() {
            return Err(format!(
                "跑测产物目录里一个 run 都没有：{}（⇒ ⇒ 这一份表会**没有真读数**⇒ ⇒ 判不了）",
                dir.display()
            ));
        }
        for run_dir in run_dirs {
            let cells_path = run_dir.join("cells.jsonl");
            let records = read_cells(&cells_path)?;
            let run_id = run_dir
                .file_name()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_default();
            let mut matched = 0usize;
            let total = records.len();
            for rec in records {
                if let Some(mcid) = rec.matrix_cell_id.clone() {
                    measured.insert(mcid, rec);
                    matched += 1;
                }
            }
            sources.push(json!({
                "run_id": run_id,
                "path": run_dir.display().to_string(),
                "cells": total,
                "matched": matched,
            }));
        }
    }

    let mut rows: Vec<CellRecord> = Vec::new();
    let mut dropped_readings: Vec<String> = Vec::new();
    for cell in &cells {
        let id = cell.get("id").and_then(Value::as_str).unwrap_or("").to_string();
        let platform = cell
            .get("platform")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        let status = cell.get("status").and_then(Value::as_str).unwrap_or("");
        let status_reason = cell
            .get("status_reason")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        let model = cell.get("model").and_then(Value::as_str).unwrap_or("");
        let capability = cell.get("capability").and_then(Value::as_str).unwrap_or("");
        let backend = cell.get("backend").and_then(Value::as_str).unwrap_or("");
        let accel = cell.get("accel").and_then(Value::as_str).unwrap_or("");

        if STRUCTURAL_DEAD.contains(&status) {
            // ⚠️ **结构性判死优先于旧读数** ⇒ ⇒ 那一格今天**没有可跑的东西**
            //    ⇒ ⇒ 旧 run 里若有读数（哪怕是「回落 CPU」的）也**不许**进表。
            if measured.contains_key(&id) {
                dropped_readings.push(id.clone());
            }
            let mut row = CellRecord::new_skeleton(
                &opts.run_id,
                &platform,
                model,
                capability,
                backend,
                accel,
                &opts.measured_at,
            );
            row.matrix_cell_id = Some(id.clone());
            row.channel = cell
                .get("channel")
                .and_then(Value::as_str)
                .map(str::to_string);
            row.backend_family = cell
                .get("backend_family")
                .and_then(Value::as_str)
                .map(str::to_string);
            row.accel_kind = cell
                .get("accel_kind")
                .and_then(Value::as_str)
                .map(str::to_string);
            row.accel_env = cell
                .get("accel_env")
                .and_then(Value::as_str)
                .map(str::to_string);
            row.availability = Availability::Unavailable;
            row.reason_kind = Some(reason_kind_for(status, &platform).to_string());
            row.reason = Some(if status_reason.is_empty() {
                format!("矩阵判这一格「{status}」⇒ ⇒ 今天没有可跑的东西")
            } else {
                status_reason.clone()
            });
            row.matrix_status = Some(status.to_string());
            row.matrix_status_reason = Some(status_reason.clone());
            row.sources = cell
                .get("source")
                .and_then(Value::as_array)
                .map(|a| {
                    a.iter()
                        .filter_map(|v| v.as_str().map(str::to_string))
                        .collect()
                })
                .unwrap_or_default();
            row.notes = vec![format!(
                "结构性判死（{status}）⇒ ⇒ 这一行**没有读数**，也不是「没跑」—— 是「今天跑不起来」"
            )];
            row.build_cell_id();
            rows.push(row);
            continue;
        }

        match measured.get(&id) {
            // ---- 有真读数 ⇒ ⇒ 照抄实测记录（**只补上矩阵那一面的最新判定**）----
            Some(rec) => {
                let mut row = rec.clone();
                row.run_id = opts.run_id.clone();
                row.matrix_cell_id = Some(id.clone());
                row.matrix_status = Some(status.to_string());
                row.matrix_status_reason = Some(status_reason.clone());
                if row.channel.is_none() {
                    row.channel = cell
                        .get("channel")
                        .and_then(Value::as_str)
                        .map(str::to_string);
                }
                rows.push(row);
            }
            // ---- 没有真读数 ⇒ ⇒ 「未测到 ＋ 原因」----
            None => {
                let mut row = CellRecord::new_skeleton(
                    &opts.run_id,
                    &platform,
                    model,
                    capability,
                    backend,
                    accel,
                    &opts.measured_at,
                );
                row.matrix_cell_id = Some(id.clone());
                row.channel = cell
                    .get("channel")
                    .and_then(Value::as_str)
                    .map(str::to_string);
                row.backend_family = cell
                    .get("backend_family")
                    .and_then(Value::as_str)
                    .map(str::to_string);
                row.accel_kind = cell
                    .get("accel_kind")
                    .and_then(Value::as_str)
                    .map(str::to_string);
                row.accel_env = cell
                    .get("accel_env")
                    .and_then(Value::as_str)
                    .map(str::to_string);
                row.availability = Availability::Unavailable;
                row.reason_kind = Some(reason_kind_for(status, &platform).to_string());
                row.reason = Some(if platform == "windows" {
                    format!(
                        "Windows 真机长跑本轮**未排期**（排期待定）⇒ ⇒ 这一格未测到｜矩阵给这一格的判定：{status_reason}"
                    )
                } else if status_reason.is_empty() {
                    format!("矩阵给这一格的判定：{status} ⇒ ⇒ 这一格还没跑（{status}）")
                } else {
                    format!("这一格还没跑（{status}）｜矩阵给这一格的判定：{status_reason}")
                });
                row.matrix_status = Some(status.to_string());
                row.matrix_status_reason = Some(status_reason.clone());
                row.sources = cell
                    .get("source")
                    .and_then(Value::as_array)
                    .map(|a| {
                        a.iter()
                            .filter_map(|v| v.as_str().map(str::to_string))
                            .collect()
                    })
                    .unwrap_or_default();
                row.notes = vec![
                    "未测到：TTFT / tok/s / 内存 / 显存 / 功耗（这一格没有真读数 ⇒ ⇒ **不估算、不留空**）"
                        .to_string(),
                ];
                row.build_cell_id();
                rows.push(row);
            }
        }
    }

    // ---- 统计 ----
    let mut by_platform: BTreeMap<String, usize> = BTreeMap::new();
    let mut by_availability: BTreeMap<String, usize> = BTreeMap::new();
    let mut measured_rows = 0usize;
    for row in &rows {
        *by_platform.entry(row.platform.clone()).or_insert(0) += 1;
        *by_availability
            .entry(row.availability.as_str().to_string())
            .or_insert(0) += 1;
        if row.measurement.is_some() {
            measured_rows += 1;
        }
    }
    let platforms: Vec<String> = by_platform.keys().cloned().collect();

    let value = json!({
        "schema": UNIFIED_TABLE_SCHEMA,
        "generated_at": opts.measured_at,
        "generator": "scripts/gen-neuron-unified-table.mjs",
        "cell_schema_version": DATA_SCHEMA_VERSION,
        "run_id": opts.run_id,
        "dims": UNIFIED_TABLE_DIMS,
        "platforms": platforms,
        "matrix": {
            "path": opts.matrix_path.display().to_string(),
            "schema": matrix.get("schema").cloned().unwrap_or(Value::Null),
            "generated_at": matrix.get("generated_at").cloned().unwrap_or(Value::Null),
            "cells": cells.len(),
        },
        "sources": sources,
        "stats": {
            "rows": rows.len(),
            "measured_rows": measured_rows,
            "by_platform": by_platform,
            "by_availability": by_availability,
            "dropped_readings": dropped_readings.len(),
        },
        "dropped_readings": dropped_readings,
        "rows": rows,
    });

    Ok(UnifiedTable { value, rows })
}

/// 口径检查（**闸的承重判据**）。
///
/// 返回**问题清单**（空 ＝ 绿）。
pub fn check_unified_table(table: &Value, matrix: &Value) -> Vec<String> {
    let mut problems: Vec<String> = Vec::new();
    let rows = table
        .get("rows")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    if rows.is_empty() {
        problems.push("统一表里没有行".to_string());
        return problems;
    }
    let matrix_ids: Vec<String> = matrix
        .get("cells")
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .filter_map(|c| c.get("id").and_then(Value::as_str).map(str::to_string))
                .collect()
        })
        .unwrap_or_default();
    let matrix_status: BTreeMap<String, String> = matrix
        .get("cells")
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .filter_map(|c| {
                    let id = c.get("id").and_then(Value::as_str)?.to_string();
                    let st = c.get("status").and_then(Value::as_str)?.to_string();
                    Some((id, st))
                })
                .collect()
        })
        .unwrap_or_default();

    // ① 两个平台都在表里。
    let platforms: Vec<String> = rows
        .iter()
        .filter_map(|r| r.get("platform").and_then(Value::as_str).map(str::to_string))
        .collect();
    for want in ["android", "windows"] {
        if !platforms.iter().any(|p| p == want) {
            problems.push(format!("统一表里没有 {want} 的行 ⇒ ⇒ platform 不是表内一列"));
        }
    }
    // ② 一格一行：矩阵每个格子都要有对应的行。
    if rows.len() != matrix_ids.len() {
        problems.push(format!(
            "统一表有 {} 行，矩阵有 {} 个格子 ⇒ ⇒ 对不上",
            rows.len(),
            matrix_ids.len()
        ));
    }
    for row in &rows {
        let id = row
            .get("cell_id")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        let platform = row.get("platform").and_then(Value::as_str).unwrap_or("");
        let availability = row.get("availability").and_then(Value::as_str).unwrap_or("");
        let reason = row.get("reason").and_then(Value::as_str).unwrap_or("");
        let mcid = row.get("matrix_cell_id").and_then(Value::as_str).unwrap_or("");
        // ③ 不许空值。
        for field in ["platform", "model", "backend", "accel"] {
            let v = row.get(field).and_then(Value::as_str).unwrap_or("");
            if v.trim().is_empty() {
                problems.push(format!("{id}: {field} 是空的 ⇒ ⇒ 不许留空"));
            }
        }
        // ④ 每行都要能对回矩阵。
        if !mcid.is_empty() && !matrix_ids.iter().any(|m| m == mcid) {
            problems.push(format!("{id}: matrix_cell_id {mcid} 在矩阵里找不到 ⇒ ⇒ 悬空"));
        }
        // ⑤ 非 available 必须带原因。
        if availability != "available" && reason.trim().is_empty() {
            problems.push(format!(
                "{id}: 可用性是 {availability} 却没写原因 ⇒ ⇒ 不许留空"
            ));
        }
        let has_speed = row
            .get("measurement")
            .and_then(|m| m.get("tokens_per_s_median"))
            .and_then(Value::as_f64)
            .is_some()
            || row
                .get("measurement")
                .and_then(|m| m.get("ttft_ms_median"))
                .and_then(Value::as_f64)
                .is_some();
        // ⑥ Windows 的行：没有真读数 ⇒ 不许有速度读数、不许有正确性判定。
        if platform == "windows" {
            if availability != "unavailable" {
                problems.push(format!(
                    "{id}: Windows 那一格没有真读数 ⇒ ⇒ 可用性必须是 unavailable（现在是 {availability}）"
                ));
            }
            if has_speed {
                problems.push(format!("{id}: Windows 那一格不许带速度读数（不许估算）"));
            }
            if row.get("correctness").map(|c| !c.is_null()).unwrap_or(false) {
                problems.push(format!("{id}: Windows 那一格没有真跑 ⇒ ⇒ 不许带正确性判定"));
            }
        }
        // ⑦ Android 上「这一档不成立」的后端 ⇒ 不可用 ＋ 带原因 ＋ 不许有读数。
        if platform == "android" {
            if let Some(st) = matrix_status.get(mcid) {
                if st == "not-on-android" {
                    if availability != "unavailable" {
                        problems.push(format!(
                            "{id}: 矩阵判这一档在 Android 上不成立 ⇒ ⇒ 必须标不可用（现在是 {availability}）"
                        ));
                    }
                    if has_speed {
                        problems.push(format!(
                            "{id}: 这一档在 Android 上不成立 ⇒ ⇒ 不许带读数（那正是拿 CPU 冒充 GPU）"
                        ));
                    }
                }
            }
        }
        // ⑧ 回落 ⇒ ⇒ 必须是 partial（不许记成「真生效」）。
        let fallback = row
            .get("accel_fallback_reason")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .to_string();
        if !fallback.is_empty() && availability != "partial" {
            problems.push(format!(
                "{id}: 标了回落却不是 partial（现在是 {availability}）⇒ ⇒ 回落必须单独一档"
            ));
        }
        // ⑨ 可用 / 部分可用 ⇒ 必须有 TTFT ＋ tok/s ＋ 正确性。
        if availability == "available" || availability == "partial" {
            let m = row.get("measurement");
            let ttft = m
                .and_then(|m| m.get("ttft_ms_median"))
                .and_then(Value::as_f64);
            let tps = m
                .and_then(|m| m.get("tokens_per_s_median"))
                .and_then(Value::as_f64);
            if ttft.is_none() || tps.is_none() {
                problems.push(format!("{id}: 标成 {availability} 却缺 TTFT / tok/s"));
            }
            if row.get("correctness").map(|c| c.is_null()).unwrap_or(true) {
                problems.push(format!("{id}: 标成 {availability} 却缺正确性判定"));
            }
        }
        // ⑩ **GPU 不是跨平台的一个档** ⇒ ⇒ CUDA 只许出现在 Windows 行，
        //     Vulkan / QNN(NPU) 只许出现在 Android 行。
        let accel = row.get("accel").and_then(Value::as_str).unwrap_or("");
        if accel == "device=cuda" && platform != "windows" {
            problems.push(format!("{id}: CUDA 档只属于 Windows（这里是 {platform}）"));
        }
        if (accel == "device=vulkan" || accel.starts_with("mnn-device=")) && platform != "android" {
            problems.push(format!("{id}: {accel} 那一档只属于 Android（这里是 {platform}）"));
        }
    }
    problems
}

/// 自检（**尺子不许是恒零的假读数**）。
///
/// 每个用例都**变异**一份好表 ⇒ ⇒ 判据必须**当场报红** ⇒ ⇒ 证明它真的在判。
pub fn self_test() -> Vec<(String, bool)> {
    let matrix = json!({
        "schema": "shadow.neuron-android-matrix/2",
        "cells": [
            { "id": "android:mobile-android:m1@candle/device=cpu", "status": "needs-device-weights", "platform": "android" },
            { "id": "android:mobile-android:m1@candle/device=vulkan", "status": "not-on-android", "platform": "android" },
            { "id": "windows:desktop-cpu:m1@candle/device=cuda", "status": "ready", "platform": "windows" }
        ]
    });
    let good = json!({
        "schema": UNIFIED_TABLE_SCHEMA,
        "rows": [
            { "cell_id": "android:mobile-android:m1@candle/device=cpu#unknown", "matrix_cell_id": "android:mobile-android:m1@candle/device=cpu", "platform": "android", "model": "m1", "backend": "candle", "accel": "device=cpu", "availability": "unavailable", "reason": "这一格还没跑", "measurement": null, "correctness": null },
            { "cell_id": "android:mobile-android:m1@candle/device=vulkan#unknown", "matrix_cell_id": "android:mobile-android:m1@candle/device=vulkan", "platform": "android", "model": "m1", "backend": "candle", "accel": "device=vulkan", "availability": "unavailable", "reason": "这一档在 Android 上不成立", "measurement": null, "correctness": null },
            { "cell_id": "windows:desktop-cpu:m1@candle/device=cuda#unknown", "matrix_cell_id": "windows:desktop-cpu:m1@candle/device=cuda", "platform": "windows", "model": "m1", "backend": "candle", "accel": "device=cuda", "availability": "unavailable", "reason": "Windows 长跑未排期", "measurement": null, "correctness": null }
        ]
    });
    let mut cases: Vec<(String, bool)> = Vec::new();
    cases.push(("好表判绿".to_string(), check_unified_table(&good, &matrix).is_empty()));

    // 变异 1：Windows 行带速度读数 ⇒ ⇒ 必须报红。
    let mut bad = good.clone();
    bad["rows"][2]["measurement"] = json!({ "ttft_ms_median": 100.0, "tokens_per_s_median": 12.0 });
    cases.push((
        "Windows 行带速度读数 ⇒ 判红".to_string(),
        !check_unified_table(&bad, &matrix).is_empty()
    ));

    // 变异 2：Windows 行标成 available。
    let mut bad = good.clone();
    bad["rows"][2]["availability"] = json!("available");
    cases.push((
        "Windows 行标成 available ⇒ 判红".to_string(),
        !check_unified_table(&bad, &matrix).is_empty()
    ));

    // 变异 3：抽掉 android 的行 ⇒ ⇒ platform 不是表内一列。
    let mut bad = good.clone();
    let rows = bad["rows"].as_array().cloned().unwrap_or_default();
    bad["rows"] = Value::Array(rows.into_iter().skip(1).collect());
    cases.push((
        "缺 android 的行 ⇒ 判红".to_string(),
        !check_unified_table(&bad, &matrix).is_empty()
    ));

    // 变异 4：回落行标成 available ⇒ ⇒ 回落必须单独一档（partial）。
    let mut bad = good.clone();
    bad["rows"][0]["accel_fallback_reason"] = json!("回落 CPU");
    bad["rows"][0]["availability"] = json!("available");
    cases.push((
        "回落行标成 available ⇒ 判红".to_string(),
        !check_unified_table(&bad, &matrix).is_empty()
    ));

    // 变异 5：CUDA 档出现在 android 行 ⇒ ⇒ GPU 不是跨平台的一个档。
    let mut bad = good.clone();
    bad["rows"][0]["accel"] = json!("device=cuda");
    cases.push((
        "CUDA 档出现在 android 行 ⇒ 判红".to_string(),
        !check_unified_table(&bad, &matrix).is_empty()
    ));

    // 变异 6：非 available 行没写原因 ⇒ ⇒ 不许留空。
    let mut bad = good.clone();
    bad["rows"][1]["reason"] = json!("");
    cases.push((
        "非 available 行没写原因 ⇒ 判红".to_string(),
        !check_unified_table(&bad, &matrix).is_empty()
    ));

    // 变异 7：这一档在 Android 上不成立却带读数。
    let mut bad = good.clone();
    bad["rows"][1]["measurement"] = json!({ "ttft_ms_median": 100.0, "tokens_per_s_median": 12.0 });
    cases.push((
        "Android 上不成立的那一档带读数 ⇒ 判红".to_string(),
        !check_unified_table(&bad, &matrix).is_empty()
    ));

    cases
}
