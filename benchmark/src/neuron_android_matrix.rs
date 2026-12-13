//! # neuron × Android 矩阵推导（Rust 版）
//!
//! 本模块把 `scripts/gen-neuron-android-matrix.mjs` 的推导逻辑**逐字复刻**到 Rust，
//! 让 Rust 成为矩阵的**唯一推导源**（Node 脚本退化成对照物）。
//!
//! ## 口径（与 Node 版逐条对齐）
//!
//! * **后端＝neuron 自己暴露出来的后端**（源码里的 `engine_impl`），**不是**宿主工程
//!   （shadow-mobile 的 Android 侧、bench-helper-apk）在外面自己拼的 MNN / LiteRT 集成。
//! * **加速开关＝neuron 自己的环境开关**（`NEURON_DEVICE` / `NEURON_LLM_DTYPE` /
//!   `NEURON_MISTRALRS_ISQ` / `NEURON_USE_FLASH_ATTN` / `NEURON_MNN_DEVICE`）。
//! * **「支持模型」有两个来源，必须合起来看**：`src/models/supported.rs` 的
//!   `SupportedModel::info()` ＋ `src/bench/model_matrix.rs` 的
//!   `Capability::engines()` 与 `model_ids_for()` ⇒ ⇒ 取并集。
//!
//! ## ⚠️ 复刻时踩过的坑（每一条都对应一个真实的等价性陷阱）
//!
//! 1. **「吞臂」正则怪癖 —— 不许"修正"**：Node 的 `parseCapabilityEngines` 正则要求闭合是
//!    「换行 ＋ **恰好** 12 个空白 ＋ `],`」⇒ ⇒ 单行臂（`&[Engine { … }],`）**闭合不上**
//!    ⇒ ⇒ 正则会**吞掉下一个臂**（`Tts` 吞掉 `Asr`、`Embedding` 吞掉
//!    `Vision`、`Chronos2` 吞掉 `Decision`）⇒ ⇒ 这是**现状**
//!    （golden 里 `Tts` 有 4 个 engine 就是证据）⇒ ⇒ 一旦"修好"，输出与 golden 立刻不等价。
//! 2. **`localeCompare` ≠ 字节序**：JS 的 `localeCompare` 是 ICU 区域序
//!    （标点权重低于数字、数字低于字母）⇒ ⇒ 本模块用「**先按小写形式的字节序**比，小写相同再按原串
//!    tie-break」复刻，并用 golden 的 51 个 model id ＋ 每个 model 下的 backend 分组 ＋ accel 分组
//!    逐条验证过。
//! 3. **透传对象的键序**：`device` / `backends` / `accel_switches` /
//!    `neuron_changes` 是**原样透传** ⇒ ⇒ 键序必须与输入文件一致 ⇒ ⇒ `serde_json`
//!    默认的 `BTreeMap` 会**重排键** ⇒ ⇒ 本模块自带一套**保序 JSON**（`ordered` 子模块），
//!    并额外暴露保序入口（`derive_matrix_ordered` / `derive_matrix_json_text`）。
//!    ⚠️ 要让 `serde_json::Value` 本身也保序，得给 `benchmark/Cargo.toml` 里的
//!    `serde_json` 加 `features = ["preserve_order"]`（本模块**没有**改它 ——
//!    Cargo.toml 不在本刀的可改范围里）。
//! 4. **`ready` 这一格是环境相关的**：Windows 侧的 `status` 看
//!    `~/.neuron/models/<capability>/<model>` 在不在 ⇒ ⇒ 换台机器这一格就变。
//! 5. **出处回源只看「标识在不在那个文件里」**：行号只作导航 ⇒ ⇒ neuron 挪一行代码
//!    **不许**让矩阵判成过期。
//! 6. **「闸崩了」与「闸判红」必须分得开**：出处回源失败 / 集合对账失败 ⇒ ⇒
//!    `DeriveOutcome::Indeterminate`（判不了）；推导成功但与仓里的矩阵不一致 ⇒ ⇒
//!    `CheckVerdict::Stale`（判红）。

use std::collections::HashMap;
use std::path::{Path, PathBuf};

use serde_json::Value;

pub mod ordered {
//! **保序 JSON** —— 本 crate 的 `serde_json` 没有 `preserve_order` 特性
//! （默认 `Map = BTreeMap` ⇒ **会重排键**）⇒ ⇒ 而矩阵里
//! `device` / `backends` / `accel_switches` / `neuron_changes`
//! 是**原样透传**的 ⇒ ⇒ 键序必须与输入文件一致。
//!
//! ⇒ ⇒ 这里自带一套**最小 JSON**（解析保序 ＋ 打印成 Node 的
//! `JSON.stringify(x, null, 2)` 形状）⇒ ⇒ 不引新依赖、不改 `Cargo.toml`。
//!
//! ⚠️ 数字用**原始字面量文本**存（`Num(String)`）⇒ ⇒ 透传过来的数字
//! 逐字不变（`1` 不会变成 `1.0`）。

use serde_json::Value;

/// 一个 JSON 值（对象保持**插入序**）。
#[derive(Debug, Clone, PartialEq)]
pub enum Json {
    Null,
    Bool(bool),
    /// 原始字面量文本（透传时逐字不变）。
    Num(String),
    Str(String),
    Arr(Vec<Json>),
    Obj(Vec<(String, Json)>),
}

impl Json {
    /// 一个整数。
    pub fn num_i64(v: i64) -> Json {
        Json::Num(v.to_string())
    }

    /// 对象里按键取值（**首个**同名键，与 JS 的取值语义一致）。
    pub fn get(&self, key: &str) -> Option<&Json> {
        match self {
            Json::Obj(entries) => entries.iter().find(|(k, _)| k == key).map(|(_, v)| v),
            _ => None,
        }
    }

    /// 往对象里塞一个键（**末尾追加**，与 JS 的赋值语义一致）。
    pub fn set(&mut self, key: &str, value: Json) {
        if let Json::Obj(entries) = self {
            match entries.iter_mut().find(|(k, _)| k == key) {
                Some(slot) => slot.1 = value,
                None => entries.push((key.to_string(), value)),
            }
        }
    }

    pub fn as_str(&self) -> Option<&str> {
        match self {
            Json::Str(s) => Some(s.as_str()),
            _ => None,
        }
    }

    pub fn as_bool(&self) -> Option<bool> {
        match self {
            Json::Bool(b) => Some(*b),
            _ => None,
        }
    }

    pub fn as_array(&self) -> Option<&[Json]> {
        match self {
            Json::Arr(a) => Some(a.as_slice()),
            _ => None,
        }
    }

    pub fn as_obj(&self) -> Option<&[(String, Json)]> {
        match self {
            Json::Obj(o) => Some(o.as_slice()),
            _ => None,
        }
    }

    pub fn is_null(&self) -> bool {
        matches!(self, Json::Null)
    }

    /// 取一个**字符串数组**字段（缺省 ⇒ 空 vec）。
    pub fn str_list(&self, key: &str) -> Vec<String> {
        self.get(key)
            .and_then(Json::as_array)
            .map(|a| {
                a.iter()
                    .filter_map(|v| v.as_str().map(str::to_string))
                    .collect()
            })
            .unwrap_or_default()
    }

    /// 转成 `serde_json::Value`（⚠️ **键序会丢** —— `serde_json` 默认排序）。
    pub fn to_value(&self) -> Value {
        match self {
            Json::Null => Value::Null,
            Json::Bool(b) => Value::Bool(*b),
            Json::Num(text) => serde_json::from_str::<Value>(text).unwrap_or(Value::Null),
            Json::Str(s) => Value::String(s.clone()),
            Json::Arr(a) => Value::Array(a.iter().map(Json::to_value).collect()),
            Json::Obj(entries) => {
                let mut map = serde_json::Map::new();
                for (k, v) in entries {
                    map.insert(k.clone(), v.to_value());
                }
                Value::Object(map)
            }
        }
    }

    /// 打印成 Node `JSON.stringify(x, null, indent)` 的形状。
    pub fn to_pretty(&self, indent: usize) -> String {
        let mut out = String::new();
        write_pretty(self, indent, 0, &mut out);
        out
    }
}

fn write_pretty(v: &Json, indent: usize, depth: usize, out: &mut String) {
    match v {
        Json::Null => out.push_str("null"),
        Json::Bool(true) => out.push_str("true"),
        Json::Bool(false) => out.push_str("false"),
        Json::Num(text) => out.push_str(text),
        Json::Str(s) => out.push_str(&escape_json_string(s)),
        Json::Arr(items) => {
            if items.is_empty() {
                out.push_str("[]");
                return;
            }
            out.push_str("[\n");
            for (i, item) in items.iter().enumerate() {
                if i > 0 {
                    out.push_str(",\n");
                }
                push_indent(out, indent, depth + 1);
                write_pretty(item, indent, depth + 1, out);
            }
            out.push('\n');
            push_indent(out, indent, depth);
            out.push(']');
        }
        Json::Obj(entries) => {
            if entries.is_empty() {
                out.push_str("{}");
                return;
            }
            out.push_str("{\n");
            for (i, (k, val)) in entries.iter().enumerate() {
                if i > 0 {
                    out.push_str(",\n");
                }
                push_indent(out, indent, depth + 1);
                out.push_str(&escape_json_string(k));
                out.push_str(": ");
                write_pretty(val, indent, depth + 1, out);
            }
            out.push('\n');
            push_indent(out, indent, depth);
            out.push('}');
        }
    }
}

fn push_indent(out: &mut String, indent: usize, depth: usize) {
    for _ in 0..(indent * depth) {
        out.push(' ');
    }
}

/// JSON 字符串转义（与 JS `JSON.stringify` 一致：非 ASCII **原样输出**）。
pub fn escape_json_string(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 2);
    out.push('"');
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            '\u{08}' => out.push_str("\\b"),
            '\u{0C}' => out.push_str("\\f"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

// ---------------------------------------------------------------------------
// 解析
// ---------------------------------------------------------------------------

/// 解析 JSON（对象保持插入序）。
pub fn parse(text: &str) -> Result<Json, String> {
    let bytes = text.as_bytes();
    let mut p = Parser { b: bytes, i: 0 };
    p.skip_ws();
    let v = p.value()?;
    p.skip_ws();
    if p.i != bytes.len() {
        return Err(format!("JSON 尾部有多余内容（字节 {}）", p.i));
    }
    Ok(v)
}

struct Parser<'a> {
    b: &'a [u8],
    i: usize,
}

impl<'a> Parser<'a> {
    fn skip_ws(&mut self) {
        while self.i < self.b.len() && matches!(self.b[self.i], b' ' | b'\t' | b'\r' | b'\n') {
            self.i += 1;
        }
    }

    fn peek(&self) -> Option<u8> {
        self.b.get(self.i).copied()
    }

    fn value(&mut self) -> Result<Json, String> {
        match self.peek() {
            None => Err("JSON 意外结束".to_string()),
            Some(b'{') => self.object(),
            Some(b'[') => self.array(),
            Some(b'"') => Ok(Json::Str(self.string()?)),
            Some(b't') => self.literal("true", Json::Bool(true)),
            Some(b'f') => self.literal("false", Json::Bool(false)),
            Some(b'n') => self.literal("null", Json::Null),
            Some(_) => self.number(),
        }
    }

    fn literal(&mut self, word: &str, v: Json) -> Result<Json, String> {
        if self.b[self.i..].starts_with(word.as_bytes()) {
            self.i += word.len();
            Ok(v)
        } else {
            Err(format!("JSON 字面量不对（字节 {}）", self.i))
        }
    }

    fn number(&mut self) -> Result<Json, String> {
        let start = self.i;
        if self.peek() == Some(b'-') {
            self.i += 1;
        }
        while let Some(c) = self.peek() {
            if c.is_ascii_digit() || matches!(c, b'.' | b'e' | b'E' | b'+' | b'-') {
                self.i += 1;
            } else {
                break;
            }
        }
        if start == self.i {
            return Err(format!("JSON 数字不对（字节 {}）", self.i));
        }
        Ok(Json::Num(
            String::from_utf8_lossy(&self.b[start..self.i]).to_string(),
        ))
    }

    fn string(&mut self) -> Result<String, String> {
        // 调用方保证当前是双引号。
        self.i += 1;
        let mut out = String::new();
        loop {
            let Some(c) = self.peek() else {
                return Err("JSON 字符串未闭合".to_string());
            };
            match c {
                b'"' => {
                    self.i += 1;
                    return Ok(out);
                }
                b'\\' => {
                    self.i += 1;
                    let Some(e) = self.peek() else {
                        return Err("JSON 转义未闭合".to_string());
                    };
                    self.i += 1;
                    match e {
                        b'"' => out.push('"'),
                        b'\\' => out.push('\\'),
                        b'/' => out.push('/'),
                        b'b' => out.push('\u{08}'),
                        b'f' => out.push('\u{0C}'),
                        b'n' => out.push('\n'),
                        b'r' => out.push('\r'),
                        b't' => out.push('\t'),
                        b'u' => {
                            let cp = self.hex4()?;
                            if (0xD800..0xDC00).contains(&cp) {
                                // 高代理 ⇒ 期待低代理。
                                if self.b[self.i..].starts_with(b"\\u") {
                                    self.i += 2;
                                    let lo = self.hex4()?;
                                    if (0xDC00..0xE000).contains(&lo) {
                                        let c = 0x10000 + ((cp - 0xD800) << 10) + (lo - 0xDC00);
                                        out.push(char::from_u32(c).unwrap_or('\u{FFFD}'));
                                        continue;
                                    }
                                }
                                out.push('\u{FFFD}');
                            } else {
                                out.push(char::from_u32(cp).unwrap_or('\u{FFFD}'));
                            }
                        }
                        other => return Err(format!("JSON 转义不对：\\{}", other as char)),
                    }
                }
                _ => {
                    // 取一个完整 UTF-8 字符。
                    let rest = std::str::from_utf8(&self.b[self.i..])
                        .map_err(|_| "JSON 字符串不是合法 UTF-8".to_string())?;
                    let ch = rest.chars().next().unwrap();
                    out.push(ch);
                    self.i += ch.len_utf8();
                }
            }
        }
    }

    fn hex4(&mut self) -> Result<u32, String> {
        if self.i + 4 > self.b.len() {
            return Err("JSON \\u 转义不完整".to_string());
        }
        let s = std::str::from_utf8(&self.b[self.i..self.i + 4])
            .map_err(|_| "JSON \\u 转义不是合法 UTF-8".to_string())?;
        let v = u32::from_str_radix(s, 16)
            .map_err(|_| "JSON \\u 转义不是合法十六进制".to_string())?;
        self.i += 4;
        Ok(v)
    }

    fn array(&mut self) -> Result<Json, String> {
        self.i += 1; // 左方括号
        let mut items = Vec::new();
        self.skip_ws();
        if self.peek() == Some(b']') {
            self.i += 1;
            return Ok(Json::Arr(items));
        }
        loop {
            self.skip_ws();
            items.push(self.value()?);
            self.skip_ws();
            match self.peek() {
                Some(b',') => {
                    self.i += 1;
                }
                Some(b']') => {
                    self.i += 1;
                    return Ok(Json::Arr(items));
                }
                _ => return Err(format!("JSON 数组不对（字节 {}）", self.i)),
            }
        }
    }

    fn object(&mut self) -> Result<Json, String> {
        self.i += 1; // 左花括号
        let mut entries: Vec<(String, Json)> = Vec::new();
        self.skip_ws();
        if self.peek() == Some(b'}') {
            self.i += 1;
            return Ok(Json::Obj(entries));
        }
        loop {
            self.skip_ws();
            if self.peek() != Some(b'"') {
                return Err(format!("JSON 对象的键不是字符串（字节 {}）", self.i));
            }
            let key = self.string()?;
            self.skip_ws();
            if self.peek() != Some(b':') {
                return Err(format!("JSON 对象缺冒号（字节 {}）", self.i));
            }
            self.i += 1;
            self.skip_ws();
            let val = self.value()?;
            // 后来的同名键**覆盖**值，但**保留首次位置**（JS 的对象语义）。
            match entries.iter_mut().find(|(k, _)| *k == key) {
                Some(slot) => slot.1 = val,
                None => entries.push((key, val)),
            }
            self.skip_ws();
            match self.peek() {
                Some(b',') => {
                    self.i += 1;
                }
                Some(b'}') => {
                    self.i += 1;
                    return Ok(Json::Obj(entries));
                }
                _ => return Err(format!("JSON 对象不对（字节 {}）", self.i)),
            }
        }
    }
}

// ---------------------------------------------------------------------------
// 时间戳（Node 的 toISOString：`2026-12-07T11:22:33.456Z`）
// ---------------------------------------------------------------------------

/// 当前的 ISO8601 UTC 时间戳（**带毫秒**，与 Node 的 toISOString 同形）。
pub fn now_iso8601_millis() -> String {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default();
    let secs = now.as_secs() as i64;
    let millis = now.subsec_millis();
    let days = secs.div_euclid(86_400);
    let rem = secs.rem_euclid(86_400);
    let (y, m, d) = civil_from_days(days);
    format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}.{:03}Z",
        y,
        m,
        d,
        rem / 3600,
        (rem % 3600) / 60,
        rem % 60,
        millis
    )
}

/// 天数 → 民用日期（Howard Hinnant 的 civil_from_days 算法）。
fn civil_from_days(z: i64) -> (i64, u32, u32) {
    let z = z + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as i64;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    (if m <= 2 { y + 1 } else { y }, m, d)
}

}


use ordered::Json;

// ---------------------------------------------------------------------------
// 0. 对外契约
// ---------------------------------------------------------------------------

/// 推导入口的输入（全部只读）。
#[derive(Debug, Clone)]
pub struct MatrixDeriveOptions {
    /// neuron 源码目录（必须是 `src/models/supported.rs` 的父目录）。
    pub neuron_dir: PathBuf,
    /// shadow 仓根（`shadow:` 域出处的根；`host:` 域是它的父目录）。
    pub shadow_repo: PathBuf,
    /// `benchmark/suites/neuron-android-backends.json`。
    pub backends_path: PathBuf,
    /// `scripts/neuron-channels.json`。
    pub channels_path: PathBuf,
    /// `benchmark/suites/neuron-change-manifest.json`（不存在 ⇒ ⇒ `neuron_changes` 写 `null`）。
    pub changes_path: Option<PathBuf>,
}

/// 推导结果。
#[derive(Debug)]
pub enum DeriveOutcome {
    /// 推导成功：含完整矩阵与人类可读的统计摘要。
    ///
    /// ⚠️ `serde_json::Value` 的对象键序由 `serde_json` 决定（默认
    /// `BTreeMap` ⇒ **字母序**）⇒ ⇒ 要**与 golden 逐键同序**，用
    /// [`derive_matrix_ordered`] 或 [`derive_matrix_json_text`]。
    Ok { matrix: Value, stats: DeriveStats },
    /// 判不了（闸崩了）：出处回源失败 / 集合对账失败 / 解析出 0 模型 等。
    Indeterminate { problems: Vec<String> },
}

/// 统计摘要（供 CLI 打印）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DeriveStats {
    pub models: usize,
    /// **登记面**里那一枚（neuron 的 `supported.rs`）。
    pub registry_models: usize,
    /// **实测权重件**那一枚（C 段：真机上跑出读数、但不在登记面）。
    pub runtime_only_models: usize,
    pub model_backend_pairs: usize,
    pub cells: usize,
    pub ready: usize,
}

/// 与仓里已提交矩阵的比对结论。
#[derive(Debug)]
pub enum CheckVerdict {
    /// 一致。
    Match,
    /// 不一致（矩阵过期）：`detail` 给出**第一个差异的路径与两侧值**。
    Stale { detail: String },
    /// 判不了（闸崩了）。
    Indeterminate { detail: String },
}

// ---------------------------------------------------------------------------
// 1. 平台表与常量
// ---------------------------------------------------------------------------

/// 平台表 —— 每个平台指到渠道表里的哪些渠道 ＋ 该平台的机器事实。
const PLATFORMS: &[(&str, &str, &[&str], &str)] = &[
    (
        "android",
        "Android 基准机（三星 Z Fold 5 / SM8550 / Android 15）",
        &["mobile-android"],
        "adb",
    ),
    (
        "windows",
        "Windows 开发机（RTX 3090 24 GiB / CUDA 13.4）",
        &["desktop-cpu", "desktop-gpu"],
        "local",
    ),
];

/// 能力槽 → neuron 的运行时选择开关（生产路径就是它；benchmark 用它固定后端）。
fn runtime_env_for(capability: &str) -> Option<&'static str> {
    match capability {
        "llm" => Some("NEURON_LLM_RUNTIME"),
        "tts" => Some("NEURON_TTS_RUNTIME"),
        "asr" => Some("NEURON_ASR_RUNTIME"),
        "rerank" => Some("NEURON_RERANK_RUNTIME"),
        "embedding" => Some("NEURON_EMBEDDING_RUNTIME"),
        "vision" => Some("NEURON_VISION_RUNTIME"),
        "chronos2" => Some("NEURON_CHRONOS2_RUNTIME"),
        "decision" => Some("NEURON_DECISION_RUNTIME"),
        _ => None,
    }
}

/// 加速开关目录里要查的三个字面量（`src/accel.rs` 里做**子串包含**检查）。
const ACCEL_KNOB_LITERALS: &[&str] = &[
    "NEURON_LLM_DTYPE",
    "NEURON_MISTRALRS_ISQ",
    "NEURON_USE_FLASH_ATTN",
];

// ---------------------------------------------------------------------------
// 2. 源码扫描器（手写，**不许**用 regex —— 本 crate 没有那个依赖）
// ---------------------------------------------------------------------------

fn is_js_space(c: char) -> bool {
    matches!(c, ' ' | '\t' | '\r' | '\n' | '\u{0B}' | '\u{0C}')
}

fn is_ident_char(c: char) -> bool {
    c.is_ascii_alphanumeric() || c == '_'
}

fn skip_ws(s: &str, mut i: usize) -> usize {
    let bytes = s.as_bytes();
    while i < bytes.len() && is_js_space(bytes[i] as char) {
        i += 1;
    }
    i
}

/// 找「换行 ＋ **恰好** `n` 个空白 ＋ `close`」的终止符 ⇒ ⇒ 返回那个换行的下标。
///
/// ⚠️ Node 的正则写的是 `\n\s{12}\},` ⇒ ⇒ **恰好** 12 个空白（不是"至少"）
/// ⇒ ⇒ 缩进不是 12 空格的臂**闭合不上** ⇒ ⇒ 这就是「吞臂」怪癖的来源。
fn find_terminator(s: &str, from: usize, n: usize, close: &str) -> Option<usize> {
    let bytes = s.as_bytes();
    let mut i = from;
    while i < bytes.len() {
        let nl = match s[i..].find('\n') {
            Some(p) => i + p,
            None => return None,
        };
        let ws_start = nl + 1;
        let ws_end = ws_start + n;
        if ws_end <= bytes.len()
            && bytes[ws_start..ws_end]
                .iter()
                .all(|b| is_js_space(*b as char))
            && s[ws_end..].starts_with(close)
        {
            return Some(nl);
        }
        i = nl + 1;
    }
    None
}

/// 在 `body` 里找**第一个**形如 `key:` ＋ 空白 ＋ `"…"` 的值
/// （Node 正则 `/key:\s*"([^"]+)"/` 的语义）。
fn find_quoted_after_key(body: &str, key: &str) -> Option<String> {
    let mut from = 0usize;
    while let Some(p) = body[from..].find(key) {
        let at = from + p;
        let after = skip_ws(body, at + key.len());
        if let Some(rest) = body[after..].strip_prefix('"') {
            if let Some(end) = rest.find('"') {
                if end > 0 {
                    return Some(rest[..end].to_string());
                }
            }
        }
        from = at + key.len();
    }
    None
}

/// **整个文本里**有没有形如 `key: "value"` 的字面量
/// （Node 的 `new RegExp('id:\\s*"' + e + '"').test(text)` —— **任意位置**命中即可）。
fn contains_keyed_literal(text: &str, key: &str, value: &str) -> bool {
    let needle = format!("\"{}\"", value);
    let mut from = 0usize;
    while let Some(p) = text[from..].find(key) {
        let at = from + p;
        let after = skip_ws(text, at + key.len());
        if text[after..].starts_with(&needle) {
            return true;
        }
        from = at + key.len();
    }
    false
}

/// 一枚模型的登记信息（`SupportedModel::info()` 的一条）。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModelInfo {
    pub variant: String,
    pub id: String,
    pub capability: String,
    pub engine_impl: String,
    pub families: Vec<String>,
    pub source: String,
    /// **登记类别** —— `registry`（neuron 登记面 `supported.rs` 里那一枚）/
    /// `runtime-only`（**实测权重件**：真机上跑出读数、但**不在登记面**）。
    ///
    /// ⚠️ **两类必须显式分开**：登记面那一枚是「打算支持的模型」，实测权重件是
    /// 「跑出来才发现的那一档权重」⇒ ⇒ 混在一列里 ⇒ ⇒ 读者会把「实测」读成
    /// 「登记支持」⇒ ⇒ **失败长得像成功**。
    pub registration: String,
    /// 量化档（**只对 runtime-only 有值**：登记面那一枚不钉量化 —— 它有多个档）。
    pub quantization: Option<String>,
    /// 权重 dtype（同上）。
    pub dtype: Option<String>,
    /// runtime-only 那一枚的实情（写进格子的 `status_reason` ⇒ ⇒ 不许留假话）。
    pub runtime_note: Option<String>,
}

/// 后端目录里的「**模型族实现变体**」（`engine_impl_variants`）。
///
/// ## 它是什么
///
/// 某个 `engine_impl` **不是独立执行后端**，而是某个后端引擎**内部**的一支实现 ⇒ ⇒ 它落在
/// **那个后端**的轴上，但保留自己的加速档口径与说明。
///
/// 例：`mage_vl` 是 **candle 引擎**里的 Mage-VL 实现（neuron 侧
/// `NEURON_LLM_RUNTIME=mage_vl` 选的是 candle 引擎**内部**的那一支，**不是**换一个后端；
/// 那一族随 `candle` 这个 Cargo feature 编译 ⇒ ⇒ **没有** `mage_vl` 这个 feature）。
///
/// ⚠️ **为什么必须把它从后端轴上摘掉**：留在轴上 ⇒ ⇒ 「渠道不含 neuron feature：mage_vl」
/// 那类**理由是假的**（neuron 侧压根没有这个 feature，编不出来）⇒ ⇒ 失败长得像成功。
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct EngineImplVariant {
    /// 这一支实现的说法（面向人）。
    pub label: String,
    /// 这一格要钉的 neuron **分派目标**（`NEURON_TEST_BACKEND=<能力槽>=<值>`）。
    ///
    /// ⚠️ 它**不是**后端轴上的那个 id ⇒ ⇒ 钉错 ⇒ ⇒ 跑到**通用腿**上 ⇒ ⇒ **假读数**。
    pub dispatch: String,
    /// 生产路径上的运行时实现选择（`NEURON_LLM_RUNTIME=mage_vl`）。
    pub runtime_env: String,
    /// **这一支实现要哪个 neuron feature 才编得出来**（＝它那条分派分支上面的
    /// `#[cfg(feature = "…")]` 门）⇒ ⇒ 渠道必须带这些 feature，否则那一格不存在。
    ///
    /// ⚠️ 这一栏**不许手写** ⇒ ⇒ 推导会拿源码里那道门**逐条对照**（对不上 ⇒ ⇒ 判不了）。
    pub neuron_features: Vec<String>,
    /// 加速档口径：`channel-device` ＝ 这一族**不读** `NEURON_DEVICE`（设备是运行时自选）
    /// ⇒ ⇒ 那一档按**渠道的设备档**记（CUDA 渠道 ⇒ `device=cuda`；其余 ⇒ `device=cpu`）。
    /// 空 ＝ 继承宿主后端的加速档清单。
    pub accel_rule: String,
    /// 这一族的实情（写进 `status_reason` ⇒ ⇒ **不许留假话**）。
    pub status_note: String,
    pub source: Vec<String>,
}

/// 解析某个后端条目里的 `engine_impl_variants`（**保序**：变体按目录里的顺序）。
pub fn parse_engine_impl_variants(backend: &Json) -> Vec<(String, EngineImplVariant)> {
    let mut out: Vec<(String, EngineImplVariant)> = Vec::new();
    let Some(Json::Obj(entries)) = backend.get("engine_impl_variants") else {
        return out;
    };
    for (impl_id, spec) in entries {
        out.push((
            impl_id.clone(),
            EngineImplVariant {
                label: spec.get("label").and_then(Json::as_str).unwrap_or("").to_string(),
                dispatch: spec.get("dispatch").and_then(Json::as_str).unwrap_or("").to_string(),
                runtime_env: spec.get("runtime_env").and_then(Json::as_str).unwrap_or("").to_string(),
                neuron_features: spec.str_list("neuron_features"),
                accel_rule: spec.get("accel_rule").and_then(Json::as_str).unwrap_or("").to_string(),
                status_note: spec.get("status_note").and_then(Json::as_str).unwrap_or("").to_string(),
                source: spec.str_list("source"),
            },
        ));
    }
    out
}

/// 变体索引里找「这个 engine_impl 在这个后端上的变体」。
fn find_variant<'a>(
    variants: &'a [(String, String, EngineImplVariant)],
    engine_impl: &str,
    host_backend: &str,
) -> Option<&'a EngineImplVariant> {
    variants
        .iter()
        .find(|(impl_id, host, _)| impl_id == engine_impl && host == host_backend)
        .map(|(_, _, v)| v)
}

/// `engine_impl` ⇒ **后端轴上的条目 id**（**归位规则**）。
///
/// ⚠️ 某实现**自己**在目录里当过后端 ⇒ 那它就是自己的后端；
/// 否则它是某个后端的**模型族实现变体** ⇒ ⇒ 落在那个后端的轴上。
fn axis_backend_of(
    backends_list: &[Json],
    variants: &[(String, String, EngineImplVariant)],
    engine_impl: &str,
) -> Option<String> {
    if backends_list
        .iter()
        .any(|b| b.get("id").and_then(Json::as_str) == Some(engine_impl))
    {
        return Some(engine_impl.to_string());
    }
    variants
        .iter()
        .find(|(impl_id, _, _)| impl_id == engine_impl)
        .map(|(_, host, _)| host.clone())
}

/// `engine_impl` ⇒ 后端轴 id 的**归位表**（模型与 model_ids_for 两边共用）。
fn build_axis_map(
    models: &[ModelInfo],
    model_ids_for: &[ModelIdsForRow],
    backends_list: &[Json],
    variants: &[(String, String, EngineImplVariant)],
) -> HashMap<String, String> {
    let mut map: HashMap<String, String> = HashMap::new();
    let mut ids: Vec<&str> = models.iter().map(|m| m.engine_impl.as_str()).collect();
    ids.extend(model_ids_for.iter().map(|r| r.engine.as_str()));
    for id in ids {
        if let Some(axis) = axis_backend_of(backends_list, variants, id) {
            map.entry(id.to_string()).or_insert(axis);
        }
    }
    map
}

/// 把一条「格子级实情」挂进后端条目的 `model_notes[模型 id]`（**已有则不覆盖**）。
fn merge_model_note(backend: &mut Json, model_id: &str, note: &str) {
    if let Json::Obj(map) = backend {
        match map.iter().position(|(k, _)| k == "model_notes") {
            Some(i) => {
                if let Json::Obj(notes) = &mut map[i].1 {
                    if !notes.iter().any(|(k, _)| k == model_id) {
                        notes.push((model_id.to_string(), Json::Str(note.to_string())));
                    }
                }
            }
            None => {
                map.push((
                    "model_notes".to_string(),
                    Json::Obj(vec![(model_id.to_string(), Json::Str(note.to_string()))]),
                ));
            }
        }
    }
}

/// 能力槽 → 后端（`Capability::engines()` 的一条）。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EngineEntry {
    pub id: String,
    pub feature: String,
}

/// 能力槽的后端目录（含**稳定引用**出处）。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CapabilityEngines {
    pub engines: Vec<EngineEntry>,
    pub source: String,
}

/// `model_ids_for()` 的一行（展开成「能力槽 × 后端 × 模型」）。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModelIdsForRow {
    pub capability: String,
    pub engine: String,
    pub model: String,
    pub source: String,
}

/// 解析 `src/models/supported.rs`。
///
/// Node 正则：`/Self::([A-Za-z0-9_]+)\s*=>\s*SupportedModelInfo\s*\{([\s\S]*?)\n\s{12}\},/g`
/// ⇒ ⇒ `id` / `engine` / `engine_impl` **三者任一抠不到就丢弃整条**。
pub fn parse_supported_models(src: &str) -> Vec<ModelInfo> {
    let mut out = Vec::new();
    let mut from = 0usize;
    while let Some(p) = src[from..].find("Self::") {
        let at = from + p;
        from = at + "Self::".len();

        let mut j = at + "Self::".len();
        let ident_start = j;
        while j < src.len() {
            let c = src[j..].chars().next().unwrap();
            if !is_ident_char(c) {
                break;
            }
            j += c.len_utf8();
        }
        if j == ident_start {
            continue; // 正则要求 1 个以上的标识符字符
        }
        let variant = src[ident_start..j].to_string();

        let k = skip_ws(src, j);
        if !src[k..].starts_with("=>") {
            continue;
        }
        let k = skip_ws(src, k + 2);
        if !src[k..].starts_with("SupportedModelInfo") {
            continue;
        }
        let k = skip_ws(src, k + "SupportedModelInfo".len());
        if !src[k..].starts_with('{') {
            continue;
        }
        let body_start = k + 1;
        let Some(nl) = find_terminator(src, body_start, 12, "},") else {
            continue;
        };
        let body = &src[body_start..nl];
        from = nl + 1;

        let Some(id) = find_quoted_after_key(body, "id:") else {
            continue;
        };
        let Some(engine) = find_engine_type(body) else {
            continue;
        };
        let Some(engine_impl) = find_quoted_after_key(body, "engine_impl:") else {
            continue;
        };
        let families = parse_families(body);

        let source = format!("neuron:src/models/supported.rs@(id: \"{}\")", id);
        out.push(ModelInfo {
            variant,
            capability: engine.to_lowercase(),
            id,
            engine_impl,
            families,
            source,
            registration: "registry".to_string(),
            quantization: None,
            dtype: None,
            runtime_note: None,
        });
    }
    out
}

/// 一条「**实测权重件**」登记（来自 `neuron-android-runtime-models.json`）。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RuntimeModel {
    pub model: ModelInfo,
    /// 出处（逐条回源核对 —— 与后端目录那一套同一口径）。
    pub citations: Vec<String>,
}

/// 「**实测权重件**」登记面的文件名（与后端目录**同目录**）。
pub const RUNTIME_MODELS_FILE: &str = "neuron-android-runtime-models.json";

/// 解析「**实测权重件**」登记面（`neuron-android-runtime-models.json`）。
///
/// ⚠️ **为什么单独一份登记面**（而不是登记进 neuron 的 `supported.rs`）：
///    neuron 侧的登记面是**模型级**的（一枚 id 一枚模型）；而这一层是**同一枚模型的
///    另一个量化档**（qwen2.5-0.5b 的 q4_k_m / q4_0 / q8_0）⇒ ⇒ 登记成「模型」
///    ⇒ ⇒ `/v1/models` 里会多出几枚**假模型** ⇒ ⇒ 正确的登记层是
///    **权重件**那一层（数据层的 `weight` 字段就是它）⇒ ⇒ 但矩阵的格子形状是
///    「模型 × 后端 × 加速档」（**没有**权重维度）⇒ ⇒ 于是这一层在矩阵里长成
///    **另一类模型行**（`registration` ＝ `runtime-only`）⇒ ⇒ 那一档才有格子、
///    才跑得出读数 ⇒ ⇒ 否则真机跑出来的那几行在矩阵里**没有对应的格子**
///    （`matrix_cell_id` 悬空 ⇒ ⇒ 表里对不上账）。
pub fn parse_runtime_models(src: &str) -> (Vec<RuntimeModel>, Vec<String>) {
    let mut out: Vec<RuntimeModel> = Vec::new();
    let mut problems: Vec<String> = Vec::new();
    let value = match ordered::parse(src) {
        Ok(v) => v,
        Err(e) => {
            problems.push(format!("「实测权重件」登记面解析失败：{}", e));
            return (out, problems);
        }
    };
    let Some(entries) = value.get("models").and_then(Json::as_array) else {
        problems.push("「实测权重件」登记面里没有 models 段".to_string());
        return (out, problems);
    };
    for entry in entries {
        let id = entry.get("id").and_then(Json::as_str).unwrap_or("");
        let capability = entry.get("capability").and_then(Json::as_str).unwrap_or("");
        let engine_impl = entry.get("engine_impl").and_then(Json::as_str).unwrap_or("");
        if id.is_empty() || capability.is_empty() || engine_impl.is_empty() {
            problems.push(format!(
                "「实测权重件」登记面里有一条缺字段（id / capability / engine_impl）：{}",
                id
            ));
            continue;
        }
        let citations = entry.str_list("source");
        out.push(RuntimeModel {
            model: ModelInfo {
                variant: id.to_string(),
                id: id.to_string(),
                capability: capability.to_string(),
                engine_impl: engine_impl.to_string(),
                families: entry.str_list("families"),
                source: citations.first().cloned().unwrap_or_default(),
                registration: "runtime-only".to_string(),
                quantization: entry
                    .get("quantization")
                    .and_then(Json::as_str)
                    .map(str::to_string),
                dtype: entry.get("dtype").and_then(Json::as_str).map(str::to_string),
                runtime_note: entry.get("reason").and_then(Json::as_str).map(str::to_string),
            },
            citations,
        });
    }
    (out, problems)
}

/// Node 正则 `/engine:\s*EngineType::(\w+)/`。
fn find_engine_type(body: &str) -> Option<String> {
    let mut from = 0usize;
    while let Some(p) = body[from..].find("engine:") {
        let at = from + p;
        let after = skip_ws(body, at + "engine:".len());
        if let Some(rest) = body[after..].strip_prefix("EngineType::") {
            let end = rest.find(|c: char| !is_ident_char(c)).unwrap_or(rest.len());
            if end > 0 {
                return Some(rest[..end].to_string());
            }
        }
        from = at + "engine:".len();
    }
    None
}

/// Node 正则 `/families:\s*&\[([^\]]*)\]/` ＋ `split(',')` ＋ 去引号 ＋ 去空。
fn parse_families(body: &str) -> Vec<String> {
    let Some(p) = body.find("families:") else {
        return Vec::new();
    };
    let after = skip_ws(body, p + "families:".len());
    let Some(rest) = body[after..].strip_prefix("&[") else {
        return Vec::new();
    };
    let Some(end) = rest.find(']') else {
        return Vec::new();
    };
    rest[..end]
        .split(',')
        .map(|s| {
            let t = s.trim();
            let t = t.strip_prefix('"').unwrap_or(t);
            let t = t.strip_suffix('"').unwrap_or(t);
            t.to_string()
        })
        .filter(|s| !s.is_empty())
        .collect()
}

/// 解析 `src/bench/model_matrix.rs` 的 `Capability::engines()`。
///
/// ⚠️ **吞臂怪癖**：Node 正则
/// `/Capability::(\w+)\s*=>\s*&\[([\s\S]*?)\n\s{12}\],/g`
/// 的闭合要求「换行 ＋ 恰好 12 个空白 ＋ `],`」⇒ ⇒ 单行臂闭合不上 ⇒ ⇒
/// **会吞掉下一个臂**。这里**原样复刻**，不许"修正"。
pub fn parse_capability_engines(src: &str) -> Vec<(String, CapabilityEngines)> {
    let mut out: Vec<(String, CapabilityEngines)> = Vec::new();
    let mut from = 0usize;
    while let Some(p) = src[from..].find("Capability::") {
        let at = from + p;
        from = at + "Capability::".len();

        let mut j = at + "Capability::".len();
        let ident_start = j;
        while j < src.len() {
            let c = src[j..].chars().next().unwrap();
            if !is_ident_char(c) {
                break;
            }
            j += c.len_utf8();
        }
        if j == ident_start {
            continue;
        }
        let cap = src[ident_start..j].to_string();

        let k = skip_ws(src, j);
        if !src[k..].starts_with("=>") {
            continue;
        }
        let k = skip_ws(src, k + 2);
        if !src[k..].starts_with("&[") {
            continue;
        }
        let body_start = k + 2;
        let Some(nl) = find_terminator(src, body_start, 12, "],") else {
            continue;
        };
        let body = &src[body_start..nl];
        from = nl + 1;

        let engines = parse_engine_entries(body);
        let source = if let Some(first) = engines.first() {
            format!("neuron:src/bench/model_matrix.rs@(id: \"{}\")", first.id)
        } else {
            format!("neuron:src/bench/model_matrix.rs@(Capability::{})", cap)
        };
        let value = CapabilityEngines { engines, source };

        // JS 对象：同名键**保留首次插入位置**、值后来者覆盖。
        match out.iter_mut().find(|(k, _)| *k == cap) {
            Some(slot) => slot.1 = value,
            None => out.push((cap, value)),
        }
    }
    out
}

/// Node 内层正则 `/id:\s*"([^"]+)",\s*\n\s*feature:\s*"([^"]+)"/g`
/// ⇒ ⇒ **逗号与 `feature:` 之间必须至少有一个换行**。
fn parse_engine_entries(body: &str) -> Vec<EngineEntry> {
    let mut out = Vec::new();
    let mut from = 0usize;
    while let Some(p) = body[from..].find("id:") {
        let at = from + p;
        let after = skip_ws(body, at + "id:".len());
        let Some(rest) = body[after..].strip_prefix('"') else {
            from = at + "id:".len();
            continue;
        };
        let Some(end) = rest.find('"') else {
            break;
        };
        let id = rest[..end].to_string();
        let mut k = after + 1 + end + 1; // 越过闭引号
        if !body[k..].starts_with(',') {
            from = at + "id:".len();
            continue;
        }
        k += 1;
        // `\s*\n\s*` ⇒ ⇒ 空白里**必须**含一个换行。
        let ws_end = skip_ws(body, k);
        if !body[k..ws_end].contains('\n') {
            from = at + "id:".len();
            continue;
        }
        let k2 = skip_ws(body, ws_end);
        if !body[k2..].starts_with("feature:") {
            from = at + "id:".len();
            continue;
        };
        let after = skip_ws(body, k2 + "feature:".len());
        let Some(rest) = body[after..].strip_prefix('"') else {
            from = at + "id:".len();
            continue;
        };
        let Some(end) = rest.find('"') else {
            break;
        };
        let feature = rest[..end].to_string();
        from = after + 1 + end + 1;
        out.push(EngineEntry { id, feature });
    }
    out
}

/// 解析 `src/bench/model_matrix.rs` 的 `model_ids_for()`。
///
/// Node 正则：
/// `/\(Capability::(\w+),\s*"([^"]+)"\)(?:\s*\|\s*\(Capability::\w+,\s*"[^"]+"\))*\s*=>\s*&\[([^\]]*)\]/g`
///
/// ⚠️ engine id **必须带引号** ⇒ ⇒ 源码里的 `(Capability::Tts, _)` **匹配不到**
/// （**不要"修正"** —— 改了输出就不等价了）。
pub fn parse_model_ids_for(src: &str) -> Vec<ModelIdsForRow> {
    let mut out = Vec::new();
    let mut from = 0usize;
    while let Some(p) = src[from..].find("(Capability::") {
        let at = from + p;
        from = at + "(Capability::".len();

        let mut j = at + "(Capability::".len();
        let ident_start = j;
        while j < src.len() {
            let c = src[j..].chars().next().unwrap();
            if !is_ident_char(c) {
                break;
            }
            j += c.len_utf8();
        }
        if j == ident_start {
            continue;
        }
        let cap = src[ident_start..j].to_string();

        let k = skip_ws(src, j);
        if !src[k..].starts_with(',') {
            continue;
        }
        let k = skip_ws(src, k + 1);
        let Some(rest) = src[k..].strip_prefix('"') else {
            continue;
        };
        let Some(end) = rest.find('"') else {
            break;
        };
        let first_engine = rest[..end].to_string();
        let mut k = k + 1 + end + 1;
        if !src[k..].starts_with(')') {
            continue;
        }
        k += 1;

        // 可选的 `| (Capability::X, "y")` 交替臂。
        let mut engines = vec![first_engine];
        loop {
            let w = skip_ws(src, k);
            if !src[w..].starts_with('|') {
                k = w;
                break;
            }
            let w = skip_ws(src, w + 1);
            if !src[w..].starts_with("(Capability::") {
                k = w;
                break;
            };
            let mut x = w + "(Capability::".len();
            let is = x;
            while x < src.len() {
                let c = src[x..].chars().next().unwrap();
                if !is_ident_char(c) {
                    break;
                }
                x += c.len_utf8();
            }
            if x == is {
                k = w;
                break;
            }
            let y = skip_ws(src, x);
            if !src[y..].starts_with(',') {
                k = w;
                break;
            }
            let y = skip_ws(src, y + 1);
            let Some(rest) = src[y..].strip_prefix('"') else {
                k = w;
                break;
            };
            let Some(end) = rest.find('"') else {
                k = w;
                break;
            };
            let alt = rest[..end].to_string();
            let mut z = y + 1 + end + 1;
            if !src[z..].starts_with(')') {
                k = w;
                break;
            }
            z += 1;
            engines.push(alt);
            k = z;
        }

        let w = skip_ws(src, k);
        if !src[w..].starts_with("=>") {
            continue;
        }
        let w = skip_ws(src, w + 2);
        if !src[w..].starts_with("&[") {
            continue;
        }
        let arr_start = w + 2;
        let Some(end) = src[arr_start..].find(']') else {
            continue;
        };
        let arr = &src[arr_start..arr_start + end];
        from = arr_start + end + 1;

        let ids = quoted_strings(arr);
        for engine in &engines {
            for id in &ids {
                out.push(ModelIdsForRow {
                    capability: cap.clone(),
                    engine: engine.clone(),
                    model: id.clone(),
                    source: format!("neuron:src/bench/model_matrix.rs@(\"{}\")", id),
                });
            }
        }
    }
    out
}

/// 取出全部 `"…"` 片段（Node 的 `m[4].match(/"([^"]+)"/g)`）。
fn quoted_strings(s: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut rest = s;
    while let Some(start) = rest.find('"') {
        rest = &rest[start + 1..];
        let Some(end) = rest.find('"') else {
            break;
        };
        out.push(rest[..end].to_string());
        rest = &rest[end + 1..];
    }
    out
}

/// 解析 `src/accel.rs` 里的加速开关字面量（**子串包含**检查）。
pub fn parse_accel_knobs(src: &str) -> Vec<(String, String)> {
    let mut out = Vec::new();
    for name in ACCEL_KNOB_LITERALS {
        if src.contains(name) {
            out.push((
                (*name).to_string(),
                format!("neuron:src/accel.rs@({})", name),
            ));
        }
    }
    out
}
// ---------------------------------------------------------------------------
// 3. 接线状态（从源码判，不靠手写）
// ---------------------------------------------------------------------------

/// 分派面（运行时选腿的地方）：这里有分支 ⇒ 这个后端**跑得起来**。
const DISPATCH_FACE: &[&str] = &["src/server/state.rs", "src/capabilities/catalog.rs"];
/// 登记面（登记「打算有哪个后端」的地方）：这里有 ⇒ 登记了，但未必接线。
const REGISTRY_FACE: &[&str] = &["src/bench/model_matrix.rs", "src/models/supported.rs"];

/// 分派面里有没有这个引擎的**选择器分支**（`Some("x")` / `"x" =>`）。
pub fn has_selector_literal(text: &str, id: &str) -> bool {
    // `Some(\s*"x"\s*)`
    let needle = "Some(";
    let mut from = 0usize;
    while let Some(p) = text[from..].find(needle) {
        let at = from + p;
        let k = skip_ws(text, at + needle.len());
        if let Some(rest) = text[k..].strip_prefix('"') {
            if let Some(end) = rest.find('"') {
                if &rest[..end] == id {
                    let close = skip_ws(text, k + 1 + end + 1);
                    if text[close..].starts_with(')') {
                        return true;
                    }
                }
            }
        }
        from = at + needle.len();
    }
    // `"x"\s*=>`
    let quoted = format!("\"{}\"", id);
    let mut from = 0usize;
    while let Some(p) = text[from..].find(&quoted) {
        let at = from + p;
        let k = skip_ws(text, at + quoted.len());
        if text[k..].starts_with("=>") {
            return true;
        }
        from = at + quoted.len();
    }
    false
}

/// 分派面里某个选择器分支的**位置**（`Some("x") =>` 或 `"x" =>`）。
fn dispatch_arm_position(text: &str, selector: &str) -> Option<usize> {
    // ① `Some("x") =>`
    let needle = format!("Some(\"{selector}\")");
    let mut from = 0usize;
    while let Some(p) = text[from..].find(&needle) {
        let at = from + p;
        let after = &text[at + needle.len()..];
        let k = skip_ws(after, 0);
        if after[k..].starts_with("=>") {
            return Some(at);
        }
        from = at + needle.len();
    }
    // ② `"x" =>`
    let quoted = format!("\"{selector}\"");
    let mut from = 0usize;
    while let Some(p) = text[from..].find(&quoted) {
        let at = from + p;
        let after = &text[at + quoted.len()..];
        let k = skip_ws(after, 0);
        if after[k..].starts_with("=>") {
            return Some(at);
        }
        from = at + quoted.len();
    }
    None
}

/// 分派面里某个选择器分支**上面**的 `#[cfg(feature = "X")]` 门（**自下而上**收集）。
///
/// ⚠️ **为什么承重**：neuron 的分派分支**可能被 feature 门挡着**
///    （例如 `#[cfg(feature = "candle")] Some("mage_vl") => {`）⇒ ⇒ 那条分支
///    **在没带那个 feature 的构建里压根不存在** ⇒ ⇒ 钉它等于钉了个**没人认的值**
///    ⇒ ⇒ 而 `/v1/test/pin` 的读回是**请求的**那一档（不是引擎实际用的那一档）
///    ⇒ ⇒ 读回**照样对得上** ⇒ ⇒ **假绿** ⇒ ⇒ 这一格必须知道它要哪个 feature。
///
/// ⇒ ⇒ 目录里声明的 `neuron_features` 必须与源码里的门**是同一个集合**
///    （多了少了都判不了 ⇒ ⇒ 不许手写猜）。
pub fn dispatch_branch_cfg_features(dispatch_text: &str, selector: &str) -> Option<Vec<String>> {
    let at = dispatch_arm_position(dispatch_text, selector)?;
    let mut feats: Vec<String> = Vec::new();
    for line in dispatch_text[..at].lines().rev() {
        let t = line.trim();
        if t.is_empty() {
            continue;
        }
        if t.starts_with("#[cfg(") {
            if let Some(p) = t.find("feature = \"") {
                let rest = &t[p + "feature = \"".len()..];
                if let Some(end) = rest.find('"') {
                    feats.push(rest[..end].to_string());
                }
            }
            continue;
        }
        break;
    }
    feats.reverse();
    Some(feats)
}

/// 登记面里有没有这个引擎（`id: "x"` / `engine_impl: "x"`）。
pub fn has_registry_literal(text: &str, id: &str) -> bool {
    contains_keyed_literal(text, "id:", id) || contains_keyed_literal(text, "engine_impl:", id)
}

/// 三档：`wired` / `reserved` / `absent`。
pub fn classify_wiring(backend_id: &str, dispatch_text: &str, registry_text: &str) -> &'static str {
    if has_selector_literal(dispatch_text, backend_id) {
        "wired"
    } else if has_registry_literal(registry_text, backend_id) {
        "reserved"
    } else {
        "absent"
    }
}

// ---------------------------------------------------------------------------
// 4. 出处回源核对
// ---------------------------------------------------------------------------

/// 一条出处（`域:路径@(标识)` 或旧式 `域:路径:行号(标识)`）。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Citation {
    pub domain: String,
    pub path: String,
    pub ident: Option<String>,
}

/// 解析出处字符串。⚠️ 两种形式都要认：
/// * 新式 `域:路径@(标识)` —— **稳定引用**；
/// * 旧式 `域:路径:行号(标识)` —— 行号**只作导航**，判定仍看标识在不在。
pub fn parse_citation(citation: &str) -> Option<Citation> {
    // 新式：`^([a-z]+):([^@]+)@\((.+)\)$`
    if let Some(at) = citation.find('@') {
        let head = &citation[..at];
        let tail = &citation[at + 1..];
        let (domain, path) = head.split_once(':')?;
        let ident = tail.strip_prefix('(')?.strip_suffix(')')?;
        if domain.is_empty() || !domain.chars().all(|c| c.is_ascii_lowercase()) {
            return None;
        }
        if path.is_empty() {
            return None;
        }
        return Some(Citation {
            domain: domain.to_string(),
            path: path.to_string(),
            ident: Some(ident.to_string()),
        });
    }
    // 旧式：`^([a-z]+):([^:]+?)(?::(\d+))?(?:\(([^)]*)\))?$`
    let (domain, rest) = citation.split_once(':')?;
    if domain.is_empty() || !domain.chars().all(|c| c.is_ascii_lowercase()) {
        return None;
    }
    let (path, ident) = match rest.rfind('(') {
        Some(p) if rest.ends_with(')') => (
            &rest[..p],
            Some(rest[p + 1..rest.len() - 1].to_string()),
        ),
        _ => (rest, None),
    };
    // 剥掉旧式的 `:行号`（行号只作导航）。
    let path = match path.rfind(':') {
        Some(p) if path[p + 1..].chars().all(|c| c.is_ascii_digit()) && p + 1 < path.len() => {
            &path[..p]
        }
        _ => path,
    };
    if path.is_empty() {
        return None;
    }
    Some(Citation {
        domain: domain.to_string(),
        path: path.to_string(),
        ident,
    })
}

/// 域 → 根目录。
fn domain_root(domain: &str, neuron_dir: &Path, shadow_repo: &Path) -> PathBuf {
    match domain {
        "neuron" => neuron_dir.to_path_buf(),
        "host" => shadow_repo
            .parent()
            .map(Path::to_path_buf)
            .unwrap_or_else(|| shadow_repo.to_path_buf()),
        _ => shadow_repo.to_path_buf(),
    }
}

/// 出处 → 磁盘上的文件（解析不出／文件不在 ⇒ `None`）。
pub fn citation_file(citation: &str, neuron_dir: &Path, shadow_repo: &Path) -> Option<PathBuf> {
    let c = parse_citation(citation)?;
    let file = domain_root(&c.domain, neuron_dir, shadow_repo).join(&c.path);
    if file.exists() {
        Some(file)
    } else {
        None
    }
}

/// 核对一条出处。⚠️ **只看标识在不在那个文件里**（行号不参与判定）。
pub fn verify_citation(citation: &str, neuron_dir: &Path, shadow_repo: &Path) -> Result<(), String> {
    let Some(c) = parse_citation(citation) else {
        return Err(format!("出处格式不认识：{}", citation));
    };
    let file = domain_root(&c.domain, neuron_dir, shadow_repo).join(&c.path);
    let Ok(text) = std::fs::read_to_string(&file) else {
        return Err(format!("出处文件不存在：{}", citation));
    };
    if let Some(ident) = c.ident.as_deref() {
        if !ident.is_empty() && !text.contains(ident) {
            return Err(format!(
                "出处标识在 {} 指向的文件里找不到：{}",
                citation, ident
            ));
        }
    }
    Ok(())
}

fn verify_all_citations(
    citations: &[String],
    neuron_dir: &Path,
    shadow_repo: &Path,
    where_: &str,
) -> Vec<String> {
    let mut bad = Vec::new();
    for c in citations {
        if let Err(why) = verify_citation(c, neuron_dir, shadow_repo) {
            bad.push(format!("{}: {}", where_, why));
        }
    }
    bad
}

// ---------------------------------------------------------------------------
// 5. 静态判定（status / reason）
// ---------------------------------------------------------------------------

/// `staticStatus` 的结果。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StaticStatus {
    pub status: String,
    pub reason: String,
    /// 只有**兜底那一支**（android）会给出 `Some`；其余支恒 `None`
    /// ⇒ ⇒ 落进 cell 时按 `!== false` 处理（恒 true）。
    pub product_channel_ready: Option<bool>,
    /// 同上：只有兜底那一支会给出 `Some`。
    pub bench_only_features: Option<Vec<String>>,
}

/// `staticStatus` —— **判定顺序**就是 Node 源码里的顺序（先命中先返回）。
///
/// `backend` / `knobs` / `channel` 用保序 JSON（`Json`），
/// 这样透传字段的键序与输入文件一致。
pub fn static_status(
    backend: &Json,
    accel_id: &str,
    knobs: &Json,
    channel: &Json,
    platform_id: &str,
    model_id: &str,
    model_capability: &str,
    host_has_model: &dyn Fn(&str, &str) -> bool,
) -> StaticStatus {
    let wiring = backend
        .get("wiring_derived")
        .and_then(Json::as_str)
        .unwrap_or("wired");
    let note = backend
        .get("model_notes")
        .and_then(|m| m.get(model_id))
        .and_then(Json::as_str)
        .map(str::to_string);

    // ⓪ **后端在 neuron 里的接线状态** —— 最根本的一层。
    if wiring == "absent" {
        return StaticStatus {
            status: "not-in-neuron".to_string(),
            reason: "neuron 源码里没有这个后端（登记面与分派面都找不到它）⇒ ⇒ 这一格不存在"
                .to_string(),
            product_channel_ready: None,
            bench_only_features: None,
        };
    }
    if wiring == "reserved" {
        let base = backend
            .get("wiring_reason")
            .and_then(Json::as_str)
            .unwrap_or("neuron 只登记了这个后端位，运行时未接线");
        let channel_id = channel.get("id").and_then(Json::as_str).unwrap_or("");
        let mut reason = base.to_string();
        if let Some(n) = &note {
            reason.push('｜');
            reason.push_str(n);
        }
        reason.push_str(&format!(
            "｜渠道 {} 就算带上 feature 也跑不起来（缺的是接线，不是 feature）",
            channel_id
        ));
        return StaticStatus {
            status: "not-wired".to_string(),
            reason,
            product_channel_ready: None,
            bench_only_features: None,
        };
    }

    // ⚠️ **产品渠道带了什么** ≠ **bench 侧那份独立 neuron 实例带了什么**。
    let channel_features = channel.str_list("neuron_features");
    let knob = knobs.get(accel_id);
    let tier_bench = knob.map(|k| k.str_list("bench_features")).unwrap_or_default();
    let backend_bench = backend.str_list("bench_features");
    // 去重（保持首次出现顺序）后减去产品渠道已带的。
    let mut bench_only: Vec<String> = Vec::new();
    for f in backend_bench.iter().chain(tier_bench.iter()) {
        if !bench_only.contains(f) {
            bench_only.push(f.clone());
        }
    }
    bench_only.retain(|f| !channel_features.contains(f));

    let mut available = channel_features.clone();
    for f in &bench_only {
        if !available.contains(f) {
            available.push(f.clone());
        }
    }
    // ⚠️ **加速档（后端 × 档位）可以额外声明** —— 这是**第三维**，加速开关目录
    //    本身是全局的（`device=vulkan` 对 candle 是有效档位），所以「这个后端
    //    有没有这一档」必须由**后端目录**说了算：
    //    · `requires_feature`：这一档额外要哪个 Cargo 特性（CUDA 那一档要
    //      `llamacpp-cuda`）⇒ ⇒ 它进「渠道缺 feature」的清单。
    //    · `unavailable_on`：这一档在哪些平台上**结构性不成立**（llama.cpp 的
    //      Vulkan 档在 Android 上不存在）⇒ ⇒ 该平台上这一格不是「缺权重」，
    //      而是「这一档压根没有」。
    let tier = backend.get("accel_tiers").and_then(|t| t.get(accel_id));

    let backend_features = backend.str_list("neuron_features");
    let mut required: Vec<String> = backend_features.clone();
    if let Some(f) = tier
        .and_then(|t| t.get("requires_feature"))
        .and_then(Json::as_str)
    {
        if !required.iter().any(|x| x == f) {
            required.push(f.to_string());
        }
    }
    let missing: Vec<String> = required
        .iter()
        .filter(|f| !available.contains(f))
        .cloned()
        .collect();
    if !missing.is_empty() {
        let channel_id = channel.get("id").and_then(Json::as_str).unwrap_or("");
        return StaticStatus {
            status: "not-in-channel".to_string(),
            reason: format!(
                "渠道 {} 不含 neuron feature：{}（要跑这一格得先出带这些 feature 的构建）",
                channel_id,
                missing.join(", ")
            ),
            product_channel_ready: None,
            bench_only_features: None,
        };
    }

    // 这一档在**本平台**结构性不成立 ⇒ ⇒ 不许落到「缺权重」那一支
    // （那一支会让人以为「权重到位就能跑」—— 而这一档压根不存在）。
    if let Some(t) = tier {
        if let Some(list) = t.get("unavailable_on").and_then(Json::as_array) {
            if list.iter().any(|p| p.as_str() == Some(platform_id)) {
                let status = t
                    .get("status")
                    .and_then(Json::as_str)
                    .unwrap_or("not-on-android");
                let reason = t
                    .get("reason")
                    .and_then(Json::as_str)
                    .unwrap_or("该加速档在本平台结构性不成立（后端 × 档位 × 平台）");
                return StaticStatus {
                    status: status.to_string(),
                    reason: reason.to_string(),
                    product_channel_ready: None,
                    bench_only_features: None,
                };
            }
        }
    }

    let backend_id = backend.get("id").and_then(Json::as_str).unwrap_or("");
    if backend_id == "litert" {
        return StaticStatus {
            status: "not-on-android".to_string(),
            reason: "LiteRT-LM 的运行时产物今天只有 Windows 版，Android 侧没有可跑产物".to_string(),
            product_channel_ready: None,
            bench_only_features: None,
        };
    }

    // ⓷' **后端级「这一档在本平台**不成立**」** —— 逐条登记在后端目录的
    //    `not_on_platform_accels` 里（**目录说了算**，生成器不猜）。
    //
    // ⚠️ **为什么与「回落」要分开**：产物里**根本没有那个后端**（例如 llama.cpp 的
    //    Vulkan 后端压根没编进去 ⇒ 产物里查不到 `vkCreateInstance` /`ggml_vk`）
    //    ⇒ ⇒ 那一格**不是**「跑出了但回落 CPU」⇒ ⇒ 它是「这一档在 Android 上不成立」
    //    ⇒ ⇒ 记成回落 ⇒ ⇒ **失败长得像成功**（表里会多出一行 CPU 数字冒充 GPU 档）。
    if let Some(entries) = backend.get("not_on_platform_accels").and_then(Json::as_array) {
        for entry in entries {
            let entry_accel = entry.get("accel").and_then(Json::as_str).unwrap_or("");
            let entry_platform = entry.get("platform").and_then(Json::as_str).unwrap_or("");
            if entry_accel == accel_id && entry_platform == platform_id {
                let reason = entry
                    .get("reason")
                    .and_then(Json::as_str)
                    .unwrap_or("该加速档在本平台不成立");
                return StaticStatus {
                    status: "not-on-android".to_string(),
                    reason: reason.to_string(),
                    product_channel_ready: None,
                    bench_only_features: None,
                };
            }
        }
    }

    if let Some(k) = knob {
        if k.get("android_available").and_then(Json::as_bool) == Some(false)
            && platform_id == "android"
        {
            let reason = k
                .get("android_reason")
                .and_then(Json::as_str)
                .unwrap_or("该加速开关在本平台不可用");
            return StaticStatus {
                status: "not-on-android".to_string(),
                reason: reason.to_string(),
                product_channel_ready: None,
                bench_only_features: None,
            };
        }
    }

    if platform_id == "windows" {
        // ⚠️ **格子级的实情（model_notes）在这里也要带** —— 否则「模型族实现变体」那一族
        //    （例如 Mage-VL：它的分片**不在** `~/.neuron/models/<能力槽>/<模型 id>`
        //    那个布局里）在 windows 侧只剩一句**指错方向**的「本机模型库里没有这枚权重」。
        let suffix = match &note {
            Some(n) => format!("｜{n}"),
            None => String::new(),
        };
        return if host_has_model(model_capability, model_id) {
            StaticStatus {
                status: "ready".to_string(),
                reason: format!("本机模型库里就有这枚权重{suffix}"),
                product_channel_ready: None,
                bench_only_features: None,
            }
        } else {
            StaticStatus {
                status: "needs-assets".to_string(),
                reason: format!(
                    "本机模型库里没有这枚权重（~/.neuron/models/{}/{}）{}",
                    model_capability, model_id, suffix
                ),
                product_channel_ready: None,
                bench_only_features: None,
            }
        };
    }

    // 兜底（android）。
    let channel_id = channel.get("id").and_then(Json::as_str).unwrap_or("");
    let mut reason =
        "设备上还没有这枚模型的权重（app 私有目录 release 包不可写；bench 侧用独立 neuron 实例）"
            .to_string();
    if let Some(n) = &note {
        reason.push('｜');
        reason.push_str(n);
    }
    if !bench_only.is_empty() {
        reason.push_str(&format!(
            "｜这一档靠 **bench 侧独立 neuron 实例**额外开的 {}（产品渠道 {} 今天还没带 ⇒ ⇒ 那一跳登记在 known_gaps）",
            bench_only.join("、"),
            channel_id
        ));
    }
    StaticStatus {
        status: "needs-device-weights".to_string(),
        reason,
        product_channel_ready: Some(bench_only.is_empty()),
        bench_only_features: Some(bench_only),
    }
}

/// 某个加速开关在某个渠道上成不成立。
pub fn accel_applies(accel_id: &str, knobs: &Json, channel: &Json, platform_id: &str) -> bool {
    let Some(sw) = knobs.get(accel_id) else {
        return false;
    };
    // ⚠️ 目录里可以写死这一族加速档只属于哪个平台 ⇒ ⇒ 由**目录**说了算。
    if let Some(platforms) = sw.get("platforms").and_then(Json::as_array) {
        if !platforms
            .iter()
            .any(|p| p.as_str() == Some(platform_id))
        {
            return false;
        }
    }
    let knob = sw.get("knob").and_then(Json::as_str).unwrap_or("");
    if knob == "device" {
        let value = accel_id.split('=').nth(1).unwrap_or("");
        return match value {
            "cpu" => true,
            "vulkan" => platform_id == "android",
            "cuda" => channel.get("gpu_backend").and_then(Json::as_str) == Some("cuda"),
            _ => false,
        };
    }
    if knob == "flash-attn" {
        return channel.str_list("neuron_features").iter().any(|f| f == "flash-attn");
    }
    true
}

/// 宿主上有没有这枚模型的权重（Windows 侧就在本机的模型库里）。
pub fn host_has_model(capability: &str, model_id: &str) -> bool {
    let home = std::env::var("USERPROFILE")
        .ok()
        .or_else(|| std::env::var("HOME").ok())
        .unwrap_or_default();
    if home.is_empty() {
        return false;
    }
    Path::new(&home)
        .join(".neuron")
        .join("models")
        .join(capability)
        .join(model_id)
        .exists()
}

// ---------------------------------------------------------------------------
// 6. localeCompare 复刻
// ---------------------------------------------------------------------------

/// JS `String.prototype.localeCompare` 的复刻。
///
/// ⚠️ ICU 区域序的三条口径（对本仓数据全部成立）：
/// * **标点 < 数字 < 字母**（ASCII 字节序恰好也是这个顺序）；
/// * **大小写在主键上等价**（`Qwen/…` 与 `qwen…` 的主键相同）；
/// * 主键相同再按原串 tie-break（golden 的数据里没有"只差大小写"的冲突）。
///
/// ⇒ ⇒ 实现：**先按小写形式的字节序比，小写相同再按原串 tie-break**。
/// （golden 的 51 个 model id ＋ 每个 model 下的 backend 分组 ＋ accel 分组都验证过。）
pub fn locale_compare(a: &str, b: &str) -> std::cmp::Ordering {
    let la = a.to_lowercase();
    let lb = b.to_lowercase();
    la.cmp(&lb).then_with(|| a.cmp(b))
}

// ---------------------------------------------------------------------------
// 7. 组矩阵
// ---------------------------------------------------------------------------

struct Pair {
    model: String,
    backend: String,
    sources: Vec<String>,
}

/// 造出 `models` × `backends` 的对照表（**插入序**；models 先、modelIdsFor 后）。
fn build_pairs(
    models: &[ModelInfo],
    model_ids_for: &[ModelIdsForRow],
    axis_map: &HashMap<String, String>,
) -> Vec<Pair> {
    let mut pairs: Vec<Pair> = Vec::new();
    let mut index: HashMap<String, usize> = HashMap::new();
    let mut add = |model: &str, backend: &str, source: &str| {
        let key = format!("{}|{}", model, backend);
        let idx = match index.get(&key) {
            Some(i) => *i,
            None => {
                pairs.push(Pair {
                    model: model.to_string(),
                    backend: backend.to_string(),
                    sources: Vec::new(),
                });
                let i = pairs.len() - 1;
                index.insert(key, i);
                i
            }
        };
        if !source.is_empty() && !pairs[idx].sources.iter().any(|s| s == source) {
            pairs[idx].sources.push(source.to_string());
        }
    };
    // ⚠️ **归位**：模型自己的 `engine_impl` 可能是某个后端的**模型族实现变体**
    //    （例如 `mage_vl` ⇒ 落在 `candle` 那条轴上）⇒ ⇒ 这里用的是**归位表**里的
    //    后端轴 id ⇒ ⇒ 格子形态是「模型 × 后端 × 加速档」，不是「模型 × 实现 × 档」。
    for m in models {
        let backend = axis_map
            .get(&m.engine_impl)
            .map(|s| s.as_str())
            .unwrap_or(m.engine_impl.as_str());
        add(&m.id, backend, &m.source);
    }
    for row in model_ids_for {
        let backend = axis_map
            .get(&row.engine)
            .map(|s| s.as_str())
            .unwrap_or(row.engine.as_str());
        add(&row.model, backend, &row.source);
    }
    pairs
}

/// 组格子（**四层循环**：platform → channel → pair → backend 的加速开关）。
/// 取一个格子上的字符串字段（没有 ⇒ 空串）。
fn cell_str<'a>(c: &'a Json, k: &str) -> &'a str {
    c.get(k).and_then(Json::as_str).unwrap_or("")
}

fn build_cells(
    models: &[ModelInfo],
    pairs: &[Pair],
    backends: &Json,
    channels: &Json,
    knobs: &Json,
    variants: &[(String, String, EngineImplVariant)],
    axis_map: &HashMap<String, String>,
) -> Vec<Json> {
    // ⚠️ **键是「(模型 id, 后端轴 id)」** —— 不是光模型 id：同一个 id 可能落在
    //    **两条不同的后端轴**上（登记面那枚 `minicpm5-2b` 走 candle；实测权重件
    //    那一枚 `minicpm5-2b` 是 GGUF，走 llama.cpp）⇒ ⇒ 只按 id 索引 ⇒ ⇒ 后者
    //    会把前者的引擎实现/能力槽顶掉 ⇒ ⇒ 那一格的 `neuron_engine_impl` 就是错的
    //    ⇒ ⇒ **假读数**。
    let mut neurons_by_key: HashMap<(String, String), &ModelInfo> = HashMap::new();
    // ⚠️ **id 兜底那张表保留着**：neuron 自己那份 `model_ids_for()` 会把**同一枚模型**
    //    配到**另一个后端**上（例如 `minicpm5-1b` 在 supported.rs 里是 candle，
    //    但 neuron 的矩阵说 mistralrs 也能服务它）⇒ ⇒ 那一格的模型信息按 id 拿
    //    ⇒ ⇒ 与既有行为一致（不许顺手改口径）。
    let mut neurons_by_id: HashMap<&str, &ModelInfo> = HashMap::new();
    for m in models {
        let backend = axis_map
            .get(&m.engine_impl)
            .map(|s| s.as_str())
            .unwrap_or(m.engine_impl.as_str());
        neurons_by_key.insert((m.id.clone(), backend.to_string()), m);
        neurons_by_id.entry(m.id.as_str()).or_insert(m);
    }
    let backend_list = backends.get("backends").and_then(Json::as_array);
    let channel_list = channels.get("channels").and_then(Json::as_array);

    let mut cells: Vec<Json> = Vec::new();
    for (platform_id, _label, platform_channels, _host_kind) in PLATFORMS {
        let Some(channel_list) = channel_list else {
            continue;
        };
        for channel in channel_list {
            let channel_id = channel.get("id").and_then(Json::as_str).unwrap_or("");
            if !platform_channels.contains(&channel_id) {
                continue;
            }
            for pair in pairs {
                let Some(model) = neurons_by_key
                    .get(&(pair.model.clone(), pair.backend.clone()))
                    .or_else(|| neurons_by_id.get(pair.model.as_str()))
                else {
                    continue;
                };
                let Some(backend) = backend_list.and_then(|bl| {
                    bl.iter().find(|b| {
                        b.get("id").and_then(Json::as_str) == Some(pair.backend.as_str())
                    })
                }) else {
                    continue;
                };
                // ⚠️ **变体那一族的加速档另有口径** —— 它**不读** NEURON_DEVICE
                //    （设备是运行时自选）⇒ ⇒ 那一档按**渠道的设备档**记
                //    （CUDA 渠道 ⇒ device=cuda；其余 ⇒ device=cpu）⇒ ⇒ 每格恰好一档。
                let variant = find_variant(variants, &model.engine_impl, pair.backend.as_str());
                let accel_list: Vec<String> = match variant {
                    Some(v) if v.accel_rule == "channel-device" => {
                        let dev = channel
                            .get("gpu_backend")
                            .and_then(Json::as_str)
                            .unwrap_or("cpu");
                        vec![format!("device={dev}")]
                    }
                    _ => backend.str_list("accel_switches"),
                };
                for accel in accel_list {
                    if !accel_applies(&accel, knobs, channel, platform_id) {
                        continue;
                    }
                    // ⚠️ **变体那一族的实情**（status_note）挂进这一格后端条目的
                    //    `model_notes[模型 id]` ⇒ ⇒ `static_status` 的**每一支**都会带上
                    //    （**不许**只在 android 那一支带 ⇒ ⇒ windows 那一支也带）。
                    let mut backend_for_cell = backend.clone();
                    // ⚠️ **「实测权重件」那一枚的实情**（不在 neuron 登记面）⇒ ⇒
                    //    挂进这一格后端条目的 `model_notes[模型 id]` ⇒ ⇒ 每一支
                    //    status 都会带上它 ⇒ ⇒ 格子里查得到「这一枚是实测才发现的」
                    //    ⇒ ⇒ 不会把「实测」读成「登记支持」。
                    if let Some(note) = &model.runtime_note {
                        merge_model_note(&mut backend_for_cell, &model.id, note);
                    }
                    if let Some(v) = variant {
                        if !v.status_note.is_empty() {
                            merge_model_note(&mut backend_for_cell, &model.id, &v.status_note);
                        }
                        // ⚠️ **变体那一族要哪个 feature**，由**它自己那条分支上面的门**说了算
                        //    （neuron: `#[cfg(feature = "candle")] Some("mage_vl") => {`）
                        //    ⇒ ⇒ 渠道必须带那些 feature ⇒ ⇒ 缺了就判「不在渠道里」。
                        if !v.neuron_features.is_empty() {
                            backend_for_cell.set(
                                "neuron_features",
                                Json::Arr(
                                    v.neuron_features.iter().cloned().map(Json::Str).collect(),
                                ),
                            );
                        }
                    }
                    // 这一格要钉的 neuron **分派目标**（⚠️ 与后端轴**不是**一回事）。
                    let dispatch = match variant {
                        Some(v) if !v.dispatch.is_empty() => v.dispatch.clone(),
                        _ => pair.backend.clone(),
                    };
                    let st = static_status(
                        &backend_for_cell,
                        &accel,
                        knobs,
                        channel,
                        platform_id,
                        &model.id,
                        &model.capability,
                        &host_has_model,
                    );
                    let knob_spec = knobs.get(&accel).cloned().unwrap_or(Json::Null);
                    let mut source: Vec<Json> = pair
                        .sources
                        .iter()
                        .map(|s| Json::Str(s.clone()))
                        .collect();
                    if let Some(arr) = backend.get("source").and_then(Json::as_array) {
                        source.extend(arr.iter().cloned());
                    }
                    // ⚠️ **变体那一族还要带上变体自己的出处** —— 否则这一格的出处里
                    //    只剩宿主后端那几条 ⇒ ⇒ 「为什么这枚模型落在 candle 那条轴上」
                    //    （即「它是 candle 引擎里的 Mage-VL 实现」）在格子里**查不到**。
                    if let Some(v) = variant {
                        for s in &v.source {
                            source.push(Json::Str(s.clone()));
                        }
                    }
                    let cell = Json::Obj(vec![
                        (
                            "id".to_string(),
                            Json::Str(format!(
                                "{}:{}:{}@{}/{}",
                                platform_id, channel_id, pair.model, pair.backend, accel
                            )),
                        ),
                        ("platform".to_string(), Json::Str(platform_id.to_string())),
                        ("channel".to_string(), Json::Str(channel_id.to_string())),
                        (
                            "channel_gpu_backend".to_string(),
                            channel
                                .get("gpu_backend")
                                .filter(|v| !v.is_null())
                                .cloned()
                                .unwrap_or(Json::Null),
                        ),
                        ("model".to_string(), Json::Str(pair.model.clone())),
                        ("capability".to_string(), Json::Str(model.capability.clone())),
                        ("backend".to_string(), Json::Str(pair.backend.clone())),
                        (
                            "backend_family".to_string(),
                            backend.get("family").cloned().unwrap_or(Json::Null),
                        ),
                        ("accel".to_string(), Json::Str(accel.to_string())),
                        (
                            "accel_kind".to_string(),
                            knob_spec
                                .get("kind")
                                .filter(|v| !v.is_null())
                                .cloned()
                                .unwrap_or_else(|| Json::Str("off".to_string())),
                        ),
                        (
                            "accel_env".to_string(),
                            knob_spec
                                .get("env")
                                .filter(|v| !v.is_null())
                                .cloned()
                                .unwrap_or(Json::Null),
                        ),
                        (
                            "runtime_env".to_string(),
                            match runtime_env_for(&model.capability) {
                                Some(e) => Json::Str(e.to_string()),
                                None => Json::Null,
                            },
                        ),
                        (
                            "neuron_engine_impl".to_string(),
                            Json::Str(model.engine_impl.clone()),
                        ),
                        (
                            // ⚠️ **这一格钉在哪个 neuron 分派目标上** —— 通常 == backend；
                            //    但「模型族实现变体」那一格**不是**（后端轴是 candle，
                            //    实现是 mage_vl）⇒ ⇒ 钉成 candle 会跑到**通用腿**上。
                            "neuron_dispatch".to_string(),
                            Json::Str(dispatch.clone()),
                        ),
                        ("status".to_string(), Json::Str(st.status.clone())),
                        ("status_reason".to_string(), Json::Str(st.reason.clone())),
                        (
                            "product_channel_ready".to_string(),
                            Json::Bool(st.product_channel_ready != Some(false)),
                        ),
                        (
                            "bench_only_features".to_string(),
                            Json::Arr(
                                st.bench_only_features
                                    .unwrap_or_default()
                                    .into_iter()
                                    .map(Json::Str)
                                    .collect(),
                            ),
                        ),
                        ("source".to_string(), Json::Arr(source)),
                    ]);
                    cells.push(cell);
                }
            }
        }
    }

    // buildCells 内的第一次排序：platform → channel → model → backend → accel。
    cells.sort_by(|a, b| {

        locale_compare(cell_str(a, "platform"), cell_str(b, "platform"))
            .then_with(|| locale_compare(cell_str(a, "channel"), cell_str(b, "channel")))
            .then_with(|| locale_compare(cell_str(a, "model"), cell_str(b, "model")))
            .then_with(|| locale_compare(cell_str(a, "backend"), cell_str(b, "backend")))
            .then_with(|| locale_compare(cell_str(a, "accel"), cell_str(b, "accel")))
    });

    // main 里的第二次排序：**只按 model → backend → accel**（JS sort 稳定 ⇒
    // 同键保持前一次顺序 ⇒ 平台/渠道顺序由第一次排序留下）。
    cells.sort_by(|a, b| {

        locale_compare(cell_str(a, "model"), cell_str(b, "model"))
            .then_with(|| locale_compare(cell_str(a, "backend"), cell_str(b, "backend")))
            .then_with(|| locale_compare(cell_str(a, "accel"), cell_str(b, "accel")))
    });

    cells
}
// ---------------------------------------------------------------------------
// 8. 主推导
// ---------------------------------------------------------------------------

/// 定位 neuron 源码目录。
///
/// 顺序：显式 > 环境变量 `NEURON_DIR` > shadow 仓同级 `../neuron` >
/// `C:\Projects\iBLOC\neuron`。命中判据：`<dir>/src/models/supported.rs` 存在。
pub fn locate_neuron_dir(explicit: Option<&str>, shadow_repo: &Path) -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Some(e) = explicit {
        candidates.push(PathBuf::from(e));
    }
    if let Ok(env) = std::env::var("NEURON_DIR") {
        if !env.is_empty() {
            candidates.push(PathBuf::from(env));
        }
    }
    if let Some(parent) = shadow_repo.parent() {
        candidates.push(parent.join("neuron"));
    }
    candidates.push(PathBuf::from(r"C:\Projects\iBLOC\neuron"));

    for c in candidates {
        let dir = if c.is_absolute() {
            c
        } else {
            std::env::current_dir().unwrap_or_default().join(c)
        };
        if dir.join("src").join("models").join("supported.rs").exists() {
            return Some(dir);
        }
    }
    None
}

fn read_text(path: &Path) -> Result<String, String> {
    std::fs::read_to_string(path).map_err(|e| format!("读不到文件 {}：{}", path.display(), e))
}

/// 推导的内部实现（**保序** JSON ⇒ 顶层键序与 golden 一致）。
pub fn derive_matrix_ordered(opts: &MatrixDeriveOptions) -> Result<(Json, DeriveStats), Vec<String>> {
    let neuron_dir = &opts.neuron_dir;
    let shadow_repo = &opts.shadow_repo;

    let mut problems: Vec<String> = Vec::new();

    let supported_src = match read_text(&neuron_dir.join("src/models/supported.rs")) {
        Ok(t) => t,
        Err(e) => return Err(vec![e]),
    };
    let matrix_src = match read_text(&neuron_dir.join("src/bench/model_matrix.rs")) {
        Ok(t) => t,
        Err(e) => return Err(vec![e]),
    };
    let accel_src = match read_text(&neuron_dir.join("src/accel.rs")) {
        Ok(t) => t,
        Err(e) => return Err(vec![e]),
    };
    let config_src = match read_text(&neuron_dir.join("src/config.rs")) {
        Ok(t) => t,
        Err(e) => return Err(vec![e]),
    };

    let mut models = parse_supported_models(&supported_src);
    let cap_engines = parse_capability_engines(&matrix_src);
    let model_ids_for = parse_model_ids_for(&matrix_src);
    let accel_knobs = parse_accel_knobs(&accel_src);

    if models.is_empty() {
        return Err(vec!["supported.rs 解析出 0 枚模型 ⇒ 判不了".to_string()]);
    }
    if model_ids_for.is_empty() {
        return Err(vec!["model_matrix.rs 解析出 0 行 ⇒ 判不了".to_string()]);
    }

    // ---- 输入目录（**保序解析**：透传对象的键序必须原样留着） ----
    let backends_text = match read_text(&opts.backends_path) {
        Ok(t) => t,
        Err(e) => return Err(vec![e]),
    };
    let channels_text = match read_text(&opts.channels_path) {
        Ok(t) => t,
        Err(e) => return Err(vec![e]),
    };
    let changes: Option<Json> = match &opts.changes_path {
        Some(p) => match std::fs::read_to_string(p) {
            Ok(t) => match ordered::parse(&t) {
                Ok(v) => Some(v),
                Err(e) => return Err(vec![format!("改动清单解析失败 {}：{}", p.display(), e)]),
            },
            Err(_) => None,
        },
        None => None,
    };

    let backends_json: Json = match ordered::parse(&backends_text) {
        Ok(v) => v,
        Err(e) => return Err(vec![format!("后端目录解析失败：{}", e)]),
    };
    let channels_json: Json = match ordered::parse(&channels_text) {
        Ok(v) => v,
        Err(e) => return Err(vec![format!("渠道表解析失败：{}", e)]),
    };

    let knobs = backends_json
        .get("accel_switches")
        .cloned()
        .unwrap_or(Json::Obj(Vec::new()));

    // ---- 后端接线状态：从 neuron 源码判，再与目录里的声明对账 ----
    let dispatch_text = join_face(neuron_dir, DISPATCH_FACE);
    let registry_text = join_face(neuron_dir, REGISTRY_FACE);

    let mut backends_list: Vec<Json> = backends_json
        .get("backends")
        .and_then(Json::as_array)
        .map(|a| a.to_vec())
        .unwrap_or_default();
    for b in backends_list.iter_mut() {
        let id = b.get("id").and_then(Json::as_str).unwrap_or("").to_string();
        let derived = classify_wiring(&id, &dispatch_text, &registry_text);
        if let Json::Obj(map) = b {
            map.push(("wiring_derived".to_string(), Json::Str(derived.to_string())));
        }
        let declared = b
            .get("wiring")
            .and_then(Json::as_str)
            .unwrap_or("wired")
            .to_string();
        if declared != derived {
            problems.push(format!(
                "backend {} 的接线声明（{}）与源码判定（{}）不一致 ⇒ ⇒ 目录里的 wiring 字段过期了（neuron 侧接线状态变了）",
                id, declared, derived
            ));
        }
    }

    // ---- 「**实测权重件**」那一层（C 段）----
    //
    // ⚠️ **它在另一个文件里**（`neuron-android-runtime-models.json`，与后端目录同目录）
    //    ⇒ ⇒ **不是**从 neuron 源码解析的（neuron 源码里**没有**它们 —— 那正是这一层
    //    存在的理由）⇒ ⇒ 出处指向**真机实测快照**（neuron 仓里提交的那份 run）。
    let runtime_models_path = opts
        .backends_path
        .parent()
        .map(|dir| dir.join(RUNTIME_MODELS_FILE));
    let mut runtime_models: Vec<RuntimeModel> = Vec::new();
    if let Some(path) = runtime_models_path.as_ref()
        && path.exists()
    {
        let text = match read_text(path) {
            Ok(t) => t,
            Err(e) => return Err(vec![e]),
        };
        let (parsed, probs) = parse_runtime_models(&text);
        problems.extend(probs);
        runtime_models = parsed;
    }
    for rm in &runtime_models {
        problems.extend(verify_all_citations(
            &rm.citations,
            neuron_dir,
            shadow_repo,
            &format!("实测权重件 {}", rm.model.id),
        ));
        if !backends_list.iter().any(|b| {
            b.get("id").and_then(Json::as_str) == Some(rm.model.engine_impl.as_str())
        }) {
            problems.push(format!(
                "实测权重件 {} 的 engine_impl {} 不在后端目录里",
                rm.model.id, rm.model.engine_impl
            ));
        }
        if models.iter().any(|m| {
            m.id == rm.model.id && m.engine_impl == rm.model.engine_impl
        }) {
            problems.push(format!(
                "实测权重件 {} 与登记面里那一枚撞了（同一个 id ＋ 同一个后端）⇒ ⇒ 两枚格子会撞",
                rm.model.id
            ));
        }
    }

    // ---- 模型族实现变体（engine_impl ⇒ 宿主后端） ----
    //
    // ⚠️ **「变体」不是「后端」**：它是某个后端引擎**内部**的一支实现 ⇒ ⇒ 落在那个
    // 后端的轴上，但**保留自己的加速档口径与分派目标**（钉错了 ⇒ ⇒ 跑到通用腿 ⇒ 假读数）。
    let mut variants: Vec<(String, String, EngineImplVariant)> = Vec::new();
    for b in &backends_list {
        let host = b.get("id").and_then(Json::as_str).unwrap_or("").to_string();
        for (impl_id, v) in parse_engine_impl_variants(b) {
            variants.push((impl_id, host.clone(), v));
        }
    }

    // ---- 出处回源核对 ----
    for b in &backends_list {
        let id = b.get("id").and_then(Json::as_str).unwrap_or("");
        problems.extend(verify_all_citations(
            &b.str_list("source"),
            neuron_dir,
            shadow_repo,
            &format!("backend {}", id),
        ));
    }
    if let Some(changes_json) = &changes {
        if let Some(ch) = changes_json.get("changes").and_then(Json::as_array) {
            for c in ch {
                let file = c.get("file").and_then(Json::as_str).unwrap_or("");
                let citations: Vec<String> = c
                    .str_list("anchors")
                    .iter()
                    .map(|a| format!("neuron:{}@({})", file, a))
                    .collect();
                problems.extend(verify_all_citations(
                    &citations,
                    neuron_dir,
                    shadow_repo,
                    &format!("改动清单 {}", file),
                ));
            }
        }
    }
    if let Some(knobs_map) = knobs.as_obj() {
        for (id, sw) in knobs_map {
            problems.extend(verify_all_citations(
                &sw.str_list("source"),
                neuron_dir,
                shadow_repo,
                &format!("accel {}", id),
            ));
        }
    }

    // ---- 集合对账 ----
    let mut neuron_engine_ids: Vec<String> = Vec::new();
    for (_, c) in &cap_engines {
        for e in &c.engines {
            if !neuron_engine_ids.contains(&e.id) {
                neuron_engine_ids.push(e.id.clone());
            }
        }
    }
    for r in &model_ids_for {
        if !neuron_engine_ids.contains(&r.engine) {
            neuron_engine_ids.push(r.engine.clone());
        }
    }
    for m in &models {
        if !neuron_engine_ids.contains(&m.engine_impl) {
            neuron_engine_ids.push(m.engine_impl.clone());
        }
    }
    // ---- 模型族实现变体对账 ----
    for (impl_id, host, v) in &variants {
        if !neuron_engine_ids.iter().any(|e| e == impl_id) {
            problems.push(format!(
                "变体 {} 不是 neuron 源码里的任何一个 engine_impl",
                impl_id
            ));
        }
        if !v.dispatch.is_empty() && !neuron_engine_ids.iter().any(|e| e == &v.dispatch) {
            problems.push(format!(
                "变体 {} 的分派目标 {} 不是 neuron 源码里的任何一个 engine_impl",
                impl_id, v.dispatch
            ));
        }
        if !backends_list
            .iter()
            .any(|b| b.get("id").and_then(Json::as_str) == Some(host.as_str()))
        {
            problems.push(format!(
                "变体 {} 的宿主后端 {} 不在后端目录里",
                impl_id, host
            ));
        }
        // ⚠️ **分派目标必须是 neuron 分派面里真的有的选择器分支** ⇒ ⇒ 否则钉它
        //    等于钉了个**没人认的值** ⇒ ⇒ 而 `/v1/test/pin` 的读回是**请求的**
        //    那一档（不是引擎实际用的那一档）⇒ ⇒ 读回**照样对得上** ⇒ ⇒ **假绿**。
        if !v.dispatch.is_empty() && !has_selector_literal(&dispatch_text, &v.dispatch) {
            problems.push(format!(
                "变体 {} 的分派目标 {} 在 neuron 的分派面里没有选择器分支 ⇒ ⇒ 钉它等于钉了个没人认的值",
                impl_id, v.dispatch
            ));
        }
        // ⚠️ **分支上面那几道 feature 门**必须与目录里声明的 `neuron_features`
        //    **是同一个集合** ⇒ ⇒ 渠道缺了那个 feature ⇒ ⇒ 那一格**根本不存在**
        //    ⇒ ⇒ 这一栏不许手写猜 ⇒ ⇒ 拿源码里那道门**逐条对照**。
        if !v.dispatch.is_empty() {
            if let Some(gates) = dispatch_branch_cfg_features(&dispatch_text, &v.dispatch) {
                let mut a = gates.clone();
                let mut b = v.neuron_features.clone();
                a.sort();
                b.sort();
                if a != b {
                    problems.push(format!(
                        "变体 {} 的分派目标 {} 在源码里的 feature 门是 {:?}，目录里声明的是 {:?} ⇒ ⇒ 两者必须是同一个集合",
                        impl_id, v.dispatch, gates, v.neuron_features
                    ));
                }
            }
        }
        problems.extend(verify_all_citations(
            &v.source,
            neuron_dir,
            shadow_repo,
            &format!("变体 {}", impl_id),
        ));
    }
    // `channel-device` 口径：矩阵覆盖到的每一个渠道都要能落出一个**已定义**的加速档。
    if let Some(channel_list) = channels_json.get("channels").and_then(Json::as_array) {
        for (_platform_id, _label, platform_channels, _host_kind) in PLATFORMS {
            for channel in channel_list {
                let channel_id = channel.get("id").and_then(Json::as_str).unwrap_or("");
                if !platform_channels.contains(&channel_id) {
                    continue;
                }
                let dev = channel
                    .get("gpu_backend")
                    .and_then(Json::as_str)
                    .unwrap_or("cpu");
                let accel_id = format!("device={dev}");
                for (impl_id, _, v) in &variants {
                    if v.accel_rule == "channel-device" && knobs.get(&accel_id).is_none() {
                        problems.push(format!(
                            "变体 {} 在渠道 {} 上要落的加速档 {} 没有定义",
                            impl_id, channel_id, accel_id
                        ));
                    }
                }
            }
        }
    }
    for b in &backends_list {
        let id = b.get("id").and_then(Json::as_str).unwrap_or("");
        if !neuron_engine_ids.iter().any(|e| e == id) {
            problems.push(format!(
                "backend {} 不是 neuron 源码里的任何一个后端（engine_impl）",
                id
            ));
        }
    }
    for m in &models {
        // ⚠️ 「在目录里」有两种形态：① 自己就是后端轴上的一条；② 是某个后端的
        //    **模型族实现变体**（例如 `mage_vl` ⇒ candle 那一族里的 Mage-VL 实现）
        //    ⇒ ⇒ 两种都算「在目录里」⇒ ⇒ 两者都不是才是真缺口。
        if axis_backend_of(&backends_list, &variants, &m.engine_impl).is_none() {
            problems.push(format!(
                "neuron 的后端 {}（模型 {}）不在 Android 后端目录里",
                m.engine_impl, m.id
            ));
        }
    }
    for b in &backends_list {
        let id = b.get("id").and_then(Json::as_str).unwrap_or("");
        for a in b.str_list("accel_switches") {
            if knobs.get(a.as_str()).is_none() {
                problems.push(format!("backend {} 引用了未定义的加速开关 {}", id, a));
            }
        }
    }
    if let Some(knobs_map) = knobs.as_obj() {
        for (id, _) in knobs_map {
            let used = backends_list.iter().any(|b| {
                b.str_list("accel_switches").iter().any(|a| a == id)
            });
            if !used {
                problems.push(format!("加速开关 {} 没有任何后端用它", id));
            }
        }
    }
    if let Some(knobs_map) = knobs.as_obj() {
        for (id, sw) in knobs_map {
            let var_name = sw
                .get("env")
                .and_then(Json::as_str)
                .unwrap_or("")
                .split('=')
                .next()
                .unwrap_or("")
                .to_string();
            if !var_name.is_empty()
                && !accel_src.contains(&var_name)
                && !config_src.contains(&var_name)
            {
                problems.push(format!(
                    "加速开关 {} 的环境变量 {} 在 neuron 源码里找不到",
                    id, var_name
                ));
            }
        }
    }
    if let Some(knobs_map) = knobs.as_obj() {
        for (id, sw) in knobs_map {
            let Some(values_source) = sw.get("values_source").and_then(Json::as_str) else {
                continue;
            };
            let Some(file) = citation_file(values_source, neuron_dir, shadow_repo) else {
                problems.push(format!(
                    "加速开关 {} 的 values_source 指向的文件不存在：{}",
                    id, values_source
                ));
                continue;
            };
            let value = id.split('=').nth(1);
            if let Some(value) = value {
                let Ok(text) = std::fs::read_to_string(&file) else {
                    continue;
                };
                if !text.contains(&format!("\"{}\"", value)) {
                    problems.push(format!(
                        "加速开关 {} 的取值 {} 在 {} 指向的文件里找不到 ⇒ ⇒ neuron 不认这一档",
                        id, value, values_source
                    ));
                }
            }
        }
    }

    if !problems.is_empty() {
        return Err(problems);
    }

    // ---- 组矩阵 ----
    // ⚠️ **「实测权重件」那一层并进模型轴**（C 段）⇒ ⇒ 顺序是「先登记、后实测」
    //    ⇒ ⇒ 模型轴的顺序也把两类分开 ⇒ ⇒ 读者一眼能看出哪几枚是实测才发现的。
    let registry_model_count = models.len();
    for rm in &runtime_models {
        models.push(rm.model.clone());
    }
    let axis_map = build_axis_map(&models, &model_ids_for, &backends_list, &variants);
    let pairs = build_pairs(&models, &model_ids_for, &axis_map);
    let cells = build_cells(
        &models,
        &pairs,
        &backends_json,
        &channels_json,
        &knobs,
        &variants,
        &axis_map,
    );

    let stats = DeriveStats {
        models: models.len(),
        registry_models: registry_model_count,
        runtime_only_models: runtime_models.len(),
        model_backend_pairs: {
            let mut set: Vec<String> = Vec::new();
            for c in &cells {
                let key = format!("{}|{}", cell_str(c, "model"), cell_str(c, "backend"));
                if !set.contains(&key) {
                    set.push(key);
                }
            }
            set.len()
        },
        cells: cells.len(),
        ready: cells
            .iter()
            .filter(|c| c.get("status").and_then(Json::as_str) == Some("ready"))
            .count(),
    };

    // ---- 装配顶层（**键序必须与 golden 一致**） ----
    let mut out: Vec<(String, Json)> = Vec::new();
    out.push((
        "schema".to_string(),
        Json::Str("shadow.neuron-android-matrix/2".to_string()),
    ));
    out.push((
        "generated_at".to_string(),
        Json::Str(ordered::now_iso8601_millis()),
    ));
    out.push((
        "generator".to_string(),
        Json::Str("scripts/gen-neuron-android-matrix.mjs".to_string()),
    ));
    out.push((
        "neuron_dir".to_string(),
        Json::Str(neuron_dir.display().to_string()),
    ));
    // device：后端目录里的原样透传（键序原样）。
    out.push((
        "device".to_string(),
        backends_json.get("device").cloned().unwrap_or(Json::Null),
    ));
    // platforms
    out.push((
        "platforms".to_string(),
        Json::Arr(
            PLATFORMS
                .iter()
                .map(|(id, label, channels, host_kind)| {
                    Json::Obj(vec![
                        ("id".to_string(), Json::Str((*id).to_string())),
                        ("label".to_string(), Json::Str((*label).to_string())),
                        (
                            "channels".to_string(),
                            Json::Arr(
                                channels
                                    .iter()
                                    .map(|c| Json::Str((*c).to_string()))
                                    .collect(),
                            ),
                        ),
                        ("host_kind".to_string(), Json::Str((*host_kind).to_string())),
                    ])
                })
                .collect(),
        ),
    ));
    // channels
    out.push((
        "channels".to_string(),
        Json::Arr(
            channels_json
                .get("channels")
                .and_then(Json::as_array)
                .map(|arr| {
                    arr.iter()
                        .map(|c| {
                            Json::Obj(vec![
                                (
                                    "id".to_string(),
                                    Json::Str(
                                        c.get("id").and_then(Json::as_str).unwrap_or("").to_string(),
                                    ),
                                ),
                                (
                                    "host".to_string(),
                                    Json::Str(
                                        c.get("host").and_then(Json::as_str).unwrap_or("").to_string(),
                                    ),
                                ),
                                (
                                    "platforms".to_string(),
                                    c.get("platforms").cloned().unwrap_or(Json::Null),
                                ),
                                (
                                    "neuron_features".to_string(),
                                    c.get("neuron_features").cloned().unwrap_or(Json::Null),
                                ),
                                (
                                    "gpu_backend".to_string(),
                                    match c.get("gpu_backend") {
                                        Some(v) if !v.is_null() => v.clone(),
                                        _ => Json::Null,
                                    },
                                ),
                            ])
                        })
                        .collect()
                })
                .unwrap_or_default(),
        ),
    ));
    // sources（硬编码 7 条）
    out.push(("sources".to_string(), sources_block()));
    // accel_knobs
    out.push((
        "accel_knobs".to_string(),
        Json::Obj(
            accel_knobs
                .into_iter()
                .map(|(k, v)| (k, Json::Str(v)))
                .collect(),
        ),
    ));
    // neuron_changes（原样透传；不存在 ⇒ null）
    out.push(("neuron_changes".to_string(), changes.unwrap_or(Json::Null)));
    // neuron_capability_engines
    out.push((
        "neuron_capability_engines".to_string(),
        Json::Obj(
            cap_engines
                .iter()
                .map(|(cap, c)| {
                    (
                        cap.clone(),
                        Json::Obj(vec![
                            (
                                "engines".to_string(),
                                Json::Arr(
                                    c.engines
                                        .iter()
                                        .map(|e| {
                                            Json::Obj(vec![
                                                ("id".to_string(), Json::Str(e.id.clone())),
                                                (
                                                    "feature".to_string(),
                                                    Json::Str(e.feature.clone()),
                                                ),
                                            ])
                                        })
                                        .collect(),
                                ),
                            ),
                            ("source".to_string(), Json::Str(c.source.clone())),
                        ]),
                    )
                })
                .collect(),
        ),
    ));
    // models
    out.push((
        "models".to_string(),
        Json::Arr(
            models
                .iter()
                .map(|m| {
                    Json::Obj(vec![
                        ("variant".to_string(), Json::Str(m.variant.clone())),
                        ("id".to_string(), Json::Str(m.id.clone())),
                        ("capability".to_string(), Json::Str(m.capability.clone())),
                        ("engine_impl".to_string(), Json::Str(m.engine_impl.clone())),
                        (
                            "families".to_string(),
                            Json::Arr(m.families.iter().cloned().map(Json::Str).collect()),
                        ),
                        ("source".to_string(), Json::Str(m.source.clone())),
                        (
                            // ⚠️ **两类登记要显式分开**（C 段）：`registry` ＝ neuron
                            //    登记面里那一枚；`runtime-only` ＝ **实测权重件**
                            //    （真机上跑出读数、但不在登记面）。
                            "registration".to_string(),
                            Json::Str(m.registration.clone()),
                        ),
                    ])
                })
                .collect(),
        ),
    ));
    // backends（原样 ＋ 末尾追加 `wiring_derived`）
    out.push(("backends".to_string(), Json::Arr(backends_list)));
    // accel_switches（原样透传）
    out.push(("accel_switches".to_string(), knobs));
    // cells
    out.push(("cells".to_string(), Json::Arr(cells)));
    // stats
    out.push((
        "stats".to_string(),
        Json::Obj(vec![
            ("models".to_string(), Json::num_i64(stats.models as i64)),
            (
                "registry_models".to_string(),
                Json::num_i64(stats.registry_models as i64),
            ),
            (
                "runtime_only_models".to_string(),
                Json::num_i64(stats.runtime_only_models as i64),
            ),
            (
                "model_backend_pairs".to_string(),
                Json::num_i64(stats.model_backend_pairs as i64),
            ),
            ("cells".to_string(), Json::num_i64(stats.cells as i64)),
            ("ready".to_string(), Json::num_i64(stats.ready as i64)),
        ]),
    ));

    Ok((Json::Obj(out), stats))
}

/// 硬编码的 7 条来源（**逐字照抄** Node 源码）。
fn sources_block() -> Json {
    let rows: Vec<(&str, &str, &str)> = vec![
        (
            "S1",
            "neuron:src/models/supported.rs",
            "neuron 编译期支持的**每一枚模型**（`SupportedModel::info()`：id / 能力槽 / 引擎实现 / 架构族）",
        ),
        (
            "S2",
            "neuron:src/bench/model_matrix.rs",
            "neuron 自己那份「**同一个模型 × 每个能服务它的后端**」矩阵（`Capability::engines()` ＋ `model_ids_for()`）",
        ),
        (
            "S3",
            "neuron:src/accel.rs",
            "neuron 的加速开关字面量（`NEURON_LLM_DTYPE` / `NEURON_MISTRALRS_ISQ` / `NEURON_USE_FLASH_ATTN`）",
        ),
        (
            "S4",
            "neuron:src/config.rs",
            "设备选择枚举（`DeviceSelection`：Auto / Cpu / Nvidia / Apple / Vulkan）与 `NEURON_DEVICE`",
        ),
        (
            "S5",
            "neuron:src/server/state.rs",
            "按能力槽选运行时的那一段（`NEURON_LLM_RUNTIME` / `NEURON_ASR_RUNTIME` / … ⇒ 后端固定入口的落点）",
        ),
        (
            "S6",
            "shadow:scripts/neuron-channels.json",
            "渠道表 —— 移动端渠道（mobile-android）带哪些 neuron feature ⇒ 哪些格子今天就编得出来",
        ),
        (
            "S7",
            "shadow:benchmark/suites/neuron-android-backends.json",
            "Android 后端/加速目录（每条出处都回源核对过）",
        ),
        (
            "S8",
            "shadow:benchmark/suites/neuron-android-runtime-models.json",
            "「**实测权重件**」登记面（C 段）—— 真机上跑出读数、但**不在 neuron 登记面**的那些 GGUF 权重件（出处指向真机实测快照）",
        ),
    ];
    Json::Arr(
        rows.into_iter()
            .map(|(id, path, what)| {
                Json::Obj(vec![
                    ("id".to_string(), Json::Str(id.to_string())),
                    ("path".to_string(), Json::Str(path.to_string())),
                    ("what".to_string(), Json::Str(what.to_string())),
                ])
            })
            .collect(),
    )
}

fn join_face(neuron_dir: &Path, files: &[&str]) -> String {
    let mut parts = Vec::new();
    for f in files {
        let Ok(t) = std::fs::read_to_string(neuron_dir.join(f)) else {
            continue;
        };
        parts.push(t);
    }
    parts.join("\n")
}

/// 主入口：推导矩阵。
pub fn derive_matrix(opts: &MatrixDeriveOptions) -> DeriveOutcome {
    match derive_matrix_ordered(opts) {
        Ok((j, stats)) => DeriveOutcome::Ok {
            matrix: j.to_value(),
            stats,
        },
        Err(problems) => DeriveOutcome::Indeterminate { problems },
    }
}

/// 主入口（**保序** JSON 文本）—— `JSON.stringify(matrix, null, 2) + '\n'` 的等价物。
///
/// ⚠️ **末尾那个 `\n` 是承重面，不是装饰** —— Node 对照物写盘时带它（`JSON.stringify(...) + '\n'`）
/// ⇒ ⇒ 仓里已提交的矩阵历来以 `\n` 结尾 ⇒ ⇒ 若这里少写它：
///   · Rust 侧 `--check` 仍判**一致**（它比的是**解析后的 JSON** ⇒ ⇒ 末尾空白无关）⇒ ⇒ 绿；
///   · Node 对照物的 `--check` 比的是**原始文本** ⇒ ⇒ 少一个 `\n` 就判**过期**（退出码 1）⇒ ⇒ 红。
/// ⇒ ⇒ 两道闸的结论就此分叉 ⇒ ⇒ 判据
///   `the_check_verdict_matches_the_node_reference` 当场红（「Rust=0 Node=1」）⇒ ⇒
///   **「闸的结论一致」这一格靠的是**写盘字节**逐字相同**，不是「JSON 语义相同」。
pub fn derive_matrix_json_text(opts: &MatrixDeriveOptions) -> Result<String, Vec<String>> {
    match derive_matrix_ordered(opts) {
        // ⚠️ 补末尾 `\n`（与 Node 的 `JSON.stringify(matrix, null, 2) + '\n'` 逐字同形）。
        Ok((j, _)) => Ok(j.to_pretty(2) + "\n"),
        Err(problems) => Err(problems),
    }
}

// ---------------------------------------------------------------------------
// 9. 与仓里已提交的矩阵比对
// ---------------------------------------------------------------------------

/// 归一化：忽略 `generated_at`、忽略本机绝对路径 `neuron_dir`。
fn normalize(value: &Value) -> Value {
    let mut v = value.clone();
    if let Some(map) = v.as_object_mut() {
        map.remove("generated_at");
        map.remove("neuron_dir");
    }
    normalize_citations(&mut v);
    v
}

/// 把 `域:路径:行号(标识)` 里的行号去掉（行号只作导航 ⇒ ⇒ 挪一行代码不该判红）。
///
/// Node 的口径是 `/((?:neuron|shadow|host):[^"]*?):\d+\(/g` ⇒ ⇒ 只在**域前缀之后**
/// 的那一段里找 `:数字(`。
fn normalize_citations(value: &mut Value) {
    match value {
        Value::String(s) => {
            *s = strip_citation_line_numbers(s);
        }
        Value::Array(a) => {
            for v in a.iter_mut() {
                normalize_citations(v);
            }
        }
        Value::Object(m) => {
            for (_, v) in m.iter_mut() {
                normalize_citations(v);
            }
        }
        _ => {}
    }
}

fn strip_citation_line_numbers(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut rest = s;
    loop {
        let mut best: Option<(usize, &str)> = None;
        for d in ["neuron:", "shadow:", "host:"] {
            if let Some(p) = rest.find(d) {
                if best.is_none_or(|(bp, _)| p < bp) {
                    best = Some((p, d));
                }
            }
        }
        let Some((p, d)) = best else {
            out.push_str(rest);
            break;
        };
        out.push_str(&rest[..p]);
        let after = &rest[p + d.len()..];
        let bytes = after.as_bytes();
        let mut cut = None;
        for j in 0..after.len() {
            if bytes[j] == b'"' {
                break;
            }
            if bytes[j] == b':' {
                let mut k = j + 1;
                while k < after.len() && bytes[k].is_ascii_digit() {
                    k += 1;
                }
                if k > j + 1 && k < after.len() && bytes[k] == b'(' {
                    cut = Some((j, k));
                    break;
                }
            }
        }
        match cut {
            Some((j, k)) => {
                out.push_str(&after[..j]);
                out.push_str(":(");
                rest = &after[k + 1..];
            }
            None => {
                out.push_str(d);
                rest = after;
            }
        }
    }
    out
}

/// 深度相等（键序无关、数组**顺序敏感**）⇒ ⇒ 返回第一个差异的路径与两侧值。
pub fn first_difference(a: &Value, b: &Value) -> Option<(String, Value, Value)> {
    fn walk(a: &Value, b: &Value, path: &str) -> Option<(String, Value, Value)> {
        match (a, b) {
            (Value::Object(x), Value::Object(y)) => {
                for (k, av) in x {
                    let bv = match y.get(k) {
                        Some(v) => v,
                        None => return Some((format!("{}.{}", path, k), av.clone(), Value::Null)),
                    };
                    if let Some(d) = walk(av, bv, &format!("{}.{}", path, k)) {
                        return Some(d);
                    }
                }
                for k in y.keys() {
                    if !x.contains_key(k) {
                        return Some((
                            format!("{}.{}", path, k),
                            Value::Null,
                            y.get(k).cloned().unwrap_or(Value::Null),
                        ));
                    }
                }
                None
            }
            (Value::Array(x), Value::Array(y)) => {
                if x.len() != y.len() {
                    return Some((
                        format!("{}（长度）", path),
                        Value::from(x.len()),
                        Value::from(y.len()),
                    ));
                }
                for (i, (av, bv)) in x.iter().zip(y.iter()).enumerate() {
                    if let Some(d) = walk(av, bv, &format!("{}[{}]", path, i)) {
                        return Some(d);
                    }
                }
                None
            }
            _ => {
                if a == b {
                    None
                } else {
                    Some((path.to_string(), a.clone(), b.clone()))
                }
            }
        }
    }
    walk(a, b, "$")
}

/// 把「当前推导结果」与「仓里已提交的矩阵」做等价判定。
pub fn check_matrix_against(opts: &MatrixDeriveOptions, committed: &Value) -> CheckVerdict {
    let (current, _stats) = match derive_matrix_ordered(opts) {
        Ok(v) => v,
        Err(problems) => {
            return CheckVerdict::Indeterminate {
                detail: problems.join("\n"),
            }
        }
    };
    let a = normalize(&current.to_value());
    let b = normalize(committed);
    match first_difference(&a, &b) {
        None => CheckVerdict::Match,
        Some((path, left, right)) => CheckVerdict::Stale {
            detail: format!("{}：推导＝{} ／ 仓里＝{}", path, left, right),
        },
    }
}
