//! 结构化数据的 **schema 校验** —— 闸的第一道。
//!
//! # 为什么用 schema 而不是手写规则
//!
//! 手写规则 ⇒ schema 文件与校验逻辑**各说各话**（schema 写着 required，
//! 校验器没查 ⇒ 假绿）⇒ ⇒ 这里让**同一份 schema 文件**既当契约（文档页读它）
//! 又当判据（闸按它校验）⇒ ⇒ 两者不可能漂。
//!
//! # 校验的是哪个子集
//!
//! schema 顶层是 `oneOf: [run_manifest, cell_record]` ⇒ ⇒ 校验时**分别**按
//! `$defs/run_manifest` 与 `$defs/cell_record` 校验（不是拿 oneOf 撞），
//! 这样报错能指到具体是 manifest 还是哪一格。

use crate::neuron_android_data::{CellRecord, DataProblem, RunManifest};
use jsonschema::Validator;
use serde_json::Value;
use std::path::Path;

/// 按 schema 逐条校验 manifest ＋ cells。
///
/// 返回空 vec ＝ 全部通过。
pub fn validate_against_schema(
    schema_path: &Path,
    manifest: &RunManifest,
    cells: &[CellRecord],
) -> Vec<DataProblem> {
    let mut problems = Vec::new();
    let raw = match std::fs::read_to_string(schema_path) {
        Ok(r) => r,
        Err(e) => {
            return vec![DataProblem {
                cell_id: String::new(),
                detail: format!("读不到 schema 文件 {}：{e}", schema_path.display()),
            }]
        }
    };
    let schema: Value = match serde_json::from_str(&raw) {
        Ok(v) => v,
        Err(e) => {
            return vec![DataProblem {
                cell_id: String::new(),
                detail: format!("schema 文件不是合法 JSON：{e}"),
            }]
        }
    };
    // ⚠️ **分别**按 `$defs/run_manifest` 与 `$defs/cell_record` 建 validator，
    //    **不**用顶层那个 `oneOf` ⇒ ⇒ 报错能指到「是 manifest 不合规」还是
    //    「cells 第 N 条不合规」⇒ ⇒ 而不是一句「不符合任何一支」。
    // ⚠️ 子 schema 里的 `$ref: "#/$defs/..."` 要**连同根上下文**一起给 validator
    //    ⇒ ⇒ 把根的 `$defs` ＋ `$id` 塞进子 schema 的上下文里 ⇒ ⇒ 引用才解析得了。
    let defs = schema.get("$defs").cloned().unwrap_or(Value::Null);
    let root_id = schema.get("$id").cloned().unwrap_or(Value::Null);
    let sub = |name: &str| -> Value {
        let mut v = schema
            .get("$defs")
            .and_then(|d| d.get(name))
            .cloned()
            .unwrap_or(Value::Null);
        if let Some(obj) = v.as_object_mut() {
            obj.insert("$defs".to_string(), defs.clone());
            obj.insert("$id".to_string(), root_id.clone());
        }
        v
    };
    let manifest_schema = sub("run_manifest");
    let cell_schema = sub("cell_record");
    let manifest_validator = match Validator::new(&manifest_schema) {
        Ok(v) => v,
        Err(e) => {
            return vec![DataProblem {
                cell_id: String::new(),
                detail: format!("schema 的 $defs/run_manifest 编不出 validator：{e}"),
            }]
        }
    };
    let cell_validator = match Validator::new(&cell_schema) {
        Ok(v) => v,
        Err(e) => {
            return vec![DataProblem {
                cell_id: String::new(),
                detail: format!("schema 的 $defs/cell_record 编不出 validator：{e}"),
            }]
        }
    };

    // ---- manifest ----
    let m = serde_json::to_value(manifest).unwrap_or(Value::Null);
    for e in manifest_validator.iter_errors(&m) {
        problems.push(DataProblem {
            cell_id: String::new(),
            detail: format!("run.json 不合 schema：{}（路径 {}）", e, e.instance_path()),
        });
    }

    // ---- cells（逐条） ----
    for (i, cell) in cells.iter().enumerate() {
        let v = serde_json::to_value(cell).unwrap_or(Value::Null);
        for e in cell_validator.iter_errors(&v) {
            problems.push(DataProblem {
                cell_id: cell.cell_id.clone(),
                detail: format!(
                    "cells.jsonl 第 {} 条不合 schema：{}（路径 {}）",
                    i + 1,
                    e,
                    e.instance_path()
                ),
            });
        }
    }
    problems
}