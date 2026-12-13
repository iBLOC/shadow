//! neuron × Android 矩阵推导（Rust 版）的判据。
//!
//! ## 承重判据：Rust 推导 == Node 对照物推导（**同一棵 neuron 树**）
//!
//! 矩阵推导从 Node 迁到 Rust 之后，最要紧的一条是「**换实现没换口径**」。
//! ⇒ ⇒ 判据拿一份**独立于 Rust** 的对照物（`benchmark/tests/fixtures/
//! neuron-android-matrix-reference.mjs` —— 旧 Node 实现逐字保留），
//! 让两边**推同一棵 neuron 树**，然后**逐字比**（只归一化 `generated_at`）。
//!
//! ## ⚠️ 为什么**不**拿仓里已提交的矩阵当对照物
//!
//! 已提交的矩阵（golden）会随 neuron 源码演进而过期 ⇒ ⇒ 拿它当对照物，
//! 等于把「Rust 复刻得对不对」与「neuron 有没有长出新模型」混成一件事
//! ⇒ ⇒ 判据就失去了承重能力（而且会**恒红**，红的原因与本刀无关）。
//!
//! ## 其余判据
//!
//! · `--check` 闸的**结论**必须与对照物一致（Match / Stale / Indeterminate 三态对齐）；
//! · 出处回源失败 ⇒ Indeterminate（**判不了**与**判红**必须分得开）；
//! · 后端引用未定义的加速开关 ⇒ Indeterminate；
//! · 篡改已提交矩阵 ⇒ Stale（且 detail 必须指出差异路径）；
//! · wiring 三档 ＋ staticStatus 判定表（**顺序**与文案逐字钉住）；
//! · localeCompare 复刻（JS 的 ICU 序 ≠ 字节序）。

use shadow_benchmark::neuron_android_matrix::ordered::{self, Json};
use shadow_benchmark::neuron_android_matrix::*;
use std::path::{Path, PathBuf};
use std::process::Command;

// ---------------------------------------------------------------------------
// 路径与工具
// ---------------------------------------------------------------------------

fn repo_root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .unwrap()
        .to_path_buf()
}

fn golden_path() -> PathBuf {
    repo_root()
        .join("benchmark")
        .join("suites")
        .join("neuron-android-matrix.json")
}

fn backends_path() -> PathBuf {
    repo_root()
        .join("benchmark")
        .join("suites")
        .join("neuron-android-backends.json")
}

fn channels_path() -> PathBuf {
    repo_root().join("scripts").join("neuron-channels.json")
}

fn changes_path() -> PathBuf {
    repo_root()
        .join("benchmark")
        .join("suites")
        .join("neuron-change-manifest.json")
}

/// 对照物（旧 Node 实现）。
fn reference_script() -> PathBuf {
    repo_root()
        .join("benchmark")
        .join("tests")
        .join("fixtures")
        .join("neuron-android-matrix-reference.mjs")
}

fn temp_dir(tag: &str) -> PathBuf {
    let pid = std::process::id();
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.subsec_nanos())
        .unwrap_or(0);
    let dir = std::env::temp_dir().join(format!("shadow-matrix-{}-{}-{}", tag, pid, nanos));
    std::fs::create_dir_all(&dir).expect("temp dir");
    dir
}

/// 归一化：只消生成时间戳（**别的都不许消** ⇒ ⇒ 键序、数组顺序都在比对里）。
fn strip_generated_at(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for line in text.lines() {
        let t = line.trim_start();
        if t.starts_with("\"generated_at\":") {
            out.push_str("\"generated_at\": \"<stamp>\"");
        } else {
            out.push_str(line);
        }
        out.push('\n');
    }
    out
}

/// 跑对照物（Node）⇒ ⇒ 返回它写出来的矩阵 JSON 文本。
///
/// ⚠️ **node 跑不起来 ⇒ 判红**（不是跳过）—— 「判不了」不许伪装成绿。
fn run_reference(tag: &str) -> String {
    let dir = temp_dir(tag);
    let out = dir.join("matrix.json");
    let doc = dir.join("matrix.md");
    let status = Command::new("node")
        .arg(reference_script())
        .arg("--out")
        .arg(&out)
        .arg("--doc")
        .arg(&doc)
        .current_dir(repo_root())
        .output();
    let status = match status {
        Ok(s) => s,
        Err(e) => panic!(
            "判不了 ≠ 绿：node 跑不起来（对照物是判据的承重面）⇒ ⇒ {e}"
        ),
    };
    assert!(
        status.status.success(),
        "对照物跑挂了（退出码 {:?}）：\n{}",
        status.status.code(),
        String::from_utf8_lossy(&status.stderr)
    );
    std::fs::read_to_string(&out).expect("对照物没写出矩阵")
}

/// 跑对照物的 `--check` ⇒ ⇒ 返回它的退出码（0 一致 / 1 过期 / 2 判不了）＋ **它自己的输出**。
///
/// ⚠️ **输出也要带回来** —— 失败信息里只印两个数字 ⇒ ⇒ 读者还得自己再跑一遍
/// ⇒ ⇒ 才知道 Node 那边到底说了什么 ⇒ ⇒ 「失败要说真话」在这一格也成立。
fn run_reference_check() -> (i32, String) {
    let status = Command::new("node")
        .arg(reference_script())
        .arg("--check")
        .current_dir(repo_root())
        .output();
    let status = match status {
        Ok(s) => s,
        Err(e) => panic!("判不了 ≠ 绿：node 跑不起来 ⇒ ⇒ {e}"),
    };
    let code = status.status.code().unwrap_or(-1);
    let stderr = String::from_utf8_lossy(&status.stderr).to_string();
    (code, stderr)
}

/// 定位 neuron 源码目录（显式 > 环境变量 > 同级 > 默认路径）。
fn neuron_dir() -> Option<PathBuf> {
    let explicit = std::env::var("NEURON_DIR").ok();
    locate_neuron_dir(explicit.as_deref(), &repo_root())
}

fn opts_for(neuron: &Path) -> MatrixDeriveOptions {
    MatrixDeriveOptions {
        neuron_dir: neuron.to_path_buf(),
        shadow_repo: repo_root(),
        backends_path: backends_path(),
        channels_path: channels_path(),
        changes_path: Some(changes_path()),
    }
}

fn golden_value() -> serde_json::Value {
    let text = std::fs::read_to_string(golden_path()).expect("read golden matrix");
    serde_json::from_str(&text).expect("parse golden matrix")
}

// ---------------------------------------------------------------------------
// 判据 1（承重）：Rust 推导 == Node 对照物推导
// ---------------------------------------------------------------------------

#[test]
fn rust_derivation_is_byte_identical_to_the_node_reference() {
    let Some(neuron) = neuron_dir() else {
        panic!("判不了 ≠ 绿：本机没有 neuron 源码 ⇒ ⇒ 这条判据承重，必须能跑");
    };
    let rust = derive_matrix_json_text(&opts_for(&neuron))
        .expect("Rust 侧推导必须成功（对照物能推 ⇒ ⇒ Rust 也要能推）");
    let node = run_reference("derive");

    let a = strip_generated_at(&rust);
    let b = strip_generated_at(&node);
    if a != b {
        // 报**第一个**不同的行 ⇒ ⇒ 定位到具体字段。
        let al: Vec<&str> = a.lines().collect();
        let bl: Vec<&str> = b.lines().collect();
        let mut detail = format!("行数：Rust {} ／ Node {}", al.len(), bl.len());
        for i in 0..al.len().max(bl.len()) {
            let x = al.get(i).copied().unwrap_or("<缺>");
            let y = bl.get(i).copied().unwrap_or("<缺>");
            if x != y {
                detail = format!("第 {} 行不同：\n  Rust：{}\n  Node：{}", i + 1, x, y);
                break;
            }
        }
        panic!("Rust 推导与 Node 对照物不一致 ⇒ ⇒ 迁移丢了口径：\n{detail}");
    }
}

#[test]
fn the_check_verdict_matches_the_node_reference() {
    let Some(neuron) = neuron_dir() else {
        panic!("判不了 ≠ 绿：本机没有 neuron 源码");
    };
    let golden = golden_value();
    let verdict = check_matrix_against(&opts_for(&neuron), &golden);
    let (node_code, node_stderr) = run_reference_check();
    let rust_code = rust_exit_code(&verdict);
    assert_eq!(
        rust_code, node_code,
        "{}",
        check_verdict_mismatch_message(&verdict, node_code, &node_stderr)
    );
}

// ---------------------------------------------------------------------------
// 判据 1b：失败信息**本身**也得说真话（**标签不许算反**）
// ---------------------------------------------------------------------------

/// Rust 侧判定 → 退出码（0 一致 / 1 过期 / 2 判不了）。
fn rust_exit_code(verdict: &CheckVerdict) -> i32 {
    match verdict {
        CheckVerdict::Match => 0,
        CheckVerdict::Stale { .. } => 1,
        CheckVerdict::Indeterminate { .. } => 2,
    }
}

/// Rust 侧判定 → **人话**（⇒ ⇒ 失败信息里不许出现只属于一边的词）。
fn rust_verdict_label(verdict: &CheckVerdict) -> String {
    match verdict {
        CheckVerdict::Match => "一致".to_string(),
        CheckVerdict::Stale { detail } => format!("过期：{detail}"),
        CheckVerdict::Indeterminate { detail } => format!("判不了：{detail}"),
    }
}

/// Node 侧只有退出码 ⇒ ⇒ 按仓里既有的退出码语义翻。
fn node_verdict_label(code: i32) -> String {
    match code {
        0 => "一致".to_string(),
        1 => "过期".to_string(),
        2 => "判不了".to_string(),
        other => format!("未知退出码 {other}"),
    }
}

/// **失败信息本体** —— 单独抽成函数 ⇒ ⇒ 「文案本身」可被下面的判据覆盖。
///
/// ⚠️ 旧文案把 **Rust 侧**的判定用 `{:?}` 印在末尾 ⇒ ⇒ 「Rust=0 Node=1（Match）」
/// ⇒ ⇒ 那个「（Match）」读起来像**整体结论** ⇒ ⇒ **标签算反了** ⇒ ⇒ 会误导下一个
/// 看到红的人（两边明明不一致，却印着 Match）⇒ ⇒ 现在两边**各自点名** ＋ 显式写
/// 「两边结论不同」。
fn check_verdict_mismatch_message(
    verdict: &CheckVerdict,
    node_code: i32,
    node_stderr: &str,
) -> String {
    let mut lines: Vec<String> = Vec::new();
    lines.push(
        "\"--check\" 闸的结论与对照物不一致 ⇒ ⇒ 既有闸语义退化了：".to_string(),
    );
    lines.push(format!(
        "  Rust 侧＝{}（退出码 {}）",
        rust_verdict_label(verdict),
        rust_exit_code(verdict)
    ));
    lines.push(format!(
        "  Node 侧＝{}（退出码 {}）",
        node_verdict_label(node_code),
        node_code
    ));
    lines.push(
        "  ⇒ ⇒ **两边结论不同** ⇒ ⇒ 别把其中一边当成「整体结论」。".to_string(),
    );
    lines.push("  Node 侧自己的输出：".to_string());
    lines.push(node_stderr.trim().to_string());
    lines.join("\n")
}

#[test]
fn the_check_verdict_mismatch_message_names_both_sides() {
    let msg = check_verdict_mismatch_message(
        &CheckVerdict::Match,
        1,
        "[neuron-android-matrix] 判红（退出码 1）",
    );
    assert!(
        msg.contains("Rust 侧＝一致"),
        "失败信息必须点名 Rust 侧：{msg}"
    );
    assert!(
        msg.contains("Node 侧＝过期"),
        "失败信息必须点名 Node 侧：{msg}"
    );
    assert!(
        msg.contains("两边结论不同"),
        "失败信息必须说清两边结论不同：{msg}"
    );
    assert!(
        !msg.contains("（Match）"),
        "失败信息不许把一边的判定印成整体结论（旧文案就是这个坑）：{msg}"
    );
    assert!(
        msg.contains("[neuron-android-matrix] 判红（退出码 1）"),
        "Node 侧自己的输出必须带进失败信息：{msg}"
    );
}

// ---------------------------------------------------------------------------
// 判据 2：出处回源失败 ⇒ Indeterminate（判不了 ≠ 判红）
// ---------------------------------------------------------------------------

#[test]
fn a_citation_whose_identifier_is_missing_makes_the_derivation_indeterminate() {
    let Some(neuron) = neuron_dir() else {
        panic!("判不了 ≠ 绿：本机没有 neuron 源码");
    };
    let err = verify_citation(
        "neuron:src/models/supported.rs@(id: \"这枚标识不存在-0000\")",
        &neuron,
        &repo_root(),
    )
    .expect_err("标识不存在的出处必须判不了");
    assert!(
        err.contains("找不到"),
        "失败原因必须说清是标识找不到：{}",
        err
    );

    let dir = temp_dir("bad-citation");
    let bad = dir.join("neuron-android-backends.json");
    let mut doc = ordered::parse(&std::fs::read_to_string(backends_path()).unwrap()).unwrap();
    let backends = doc.get("backends").and_then(|v| v.as_array()).unwrap();
    let mut first = backends[0].clone();
    first.set(
        "source",
        Json::Arr(vec![Json::Str(
            "neuron:src/models/supported.rs@(id: \"这枚标识不存在-0001\")".to_string(),
        )]),
    );
    let mut new_backends = backends.to_vec();
    new_backends[0] = first;
    doc.set("backends", Json::Arr(new_backends));
    std::fs::write(&bad, doc.to_pretty(2)).unwrap();

    let mut opts = opts_for(&neuron);
    opts.backends_path = bad;
    match derive_matrix(&opts) {
        DeriveOutcome::Indeterminate { problems } => {
            assert!(
                problems.iter().any(|p| p.contains("找不到")),
                "判不了的原因必须指出处标识找不到：\n  - {}",
                problems.join("\n  - ")
            );
        }
        DeriveOutcome::Ok { .. } => panic!("出处坏了却推出矩阵了 ⇒ ⇒ 闸漏了"),
    }
}

// ---------------------------------------------------------------------------
// 判据 3：集合对账失败 ⇒ Indeterminate
// ---------------------------------------------------------------------------

#[test]
fn a_backend_referencing_an_undefined_switch_makes_the_derivation_indeterminate() {
    let Some(neuron) = neuron_dir() else {
        panic!("判不了 ≠ 绿：本机没有 neuron 源码");
    };
    let dir = temp_dir("bad-switch");
    let bad = dir.join("neuron-android-backends.json");
    let mut doc = ordered::parse(&std::fs::read_to_string(backends_path()).unwrap()).unwrap();
    let backends = doc.get("backends").and_then(|v| v.as_array()).unwrap();
    let mut first = backends[0].clone();
    let mut switches = first.str_list("accel_switches");
    switches.push("device=不存在的档".to_string());
    first.set(
        "accel_switches",
        Json::Arr(switches.into_iter().map(Json::Str).collect()),
    );
    let mut new_backends = backends.to_vec();
    new_backends[0] = first;
    doc.set("backends", Json::Arr(new_backends));
    std::fs::write(&bad, doc.to_pretty(2)).unwrap();

    let mut opts = opts_for(&neuron);
    opts.backends_path = bad;
    match derive_matrix(&opts) {
        DeriveOutcome::Indeterminate { problems } => {
            assert!(
                problems
                    .iter()
                    .any(|p| p.contains("引用了未定义的加速开关")),
                "判不了的原因必须指出后端引用了未定义的开关：\n  - {}",
                problems.join("\n  - ")
            );
        }
        DeriveOutcome::Ok { .. } => panic!("后端引用了未定义的开关却推出矩阵了 ⇒ ⇒ 闸漏了"),
    }
}

// ---------------------------------------------------------------------------
// 判据 4：篡改已提交矩阵 ⇒ Stale（且 detail 指出差异路径）
// ---------------------------------------------------------------------------

#[test]
fn tampering_with_the_committed_matrix_makes_the_check_stale() {
    let Some(neuron) = neuron_dir() else {
        panic!("判不了 ≠ 绿：本机没有 neuron 源码");
    };
    let golden = golden_value();
    let mut tampered = golden.clone();
    if let Some(cells) = tampered.get_mut("cells").and_then(|v| v.as_array_mut()) {
        if let Some(first) = cells.first_mut() {
            if let Some(map) = first.as_object_mut() {
                map.insert(
                    "status".to_string(),
                    serde_json::Value::String("伪造".to_string()),
                );
            }
        }
    }
    match check_matrix_against(&opts_for(&neuron), &tampered) {
        CheckVerdict::Stale { detail } => {
            assert!(
                detail.contains("cells"),
                "Stale 的 detail 必须指出差异路径：{}",
                detail
            );
        }
        other => panic!("篡改后必须判 Stale，实际：{:?}", other),
    }
}

// ---------------------------------------------------------------------------
// 判据 5：wiring 三档
// ---------------------------------------------------------------------------

#[test]
fn wiring_is_classified_into_three_states() {
    let dispatch = r#"Some("llamacpp") Some("candle")"#;
    let registry = r#"id: "llamacpp" engine_impl: "candle" id: "litert""#;
    assert_eq!(
        classify_wiring("llamacpp", dispatch, registry),
        "wired",
        "分派面里有选择器分支 ⇒ ⇒ 必须是 wired"
    );
    assert_eq!(
        classify_wiring("litert", dispatch, registry),
        "reserved",
        "登记面有 id: \"litert\" 但分派面没有 ⇒ ⇒ 必须是 reserved"
    );
    assert_eq!(
        classify_wiring("not-a-backend", dispatch, registry),
        "absent",
        "两面都找不到 ⇒ ⇒ 必须是 absent"
    );
}

// ---------------------------------------------------------------------------
// 判据 6：staticStatus 判定表（**顺序**与文案逐字钉住）
// ---------------------------------------------------------------------------

fn synth(json: &str) -> Json {
    ordered::parse(json).expect("synth json")
}

fn no_weights(_cap: &str, _model: &str) -> bool {
    false
}

fn has_weights(_cap: &str, _model: &str) -> bool {
    true
}

#[test]
fn static_status_decision_table_is_pinned_in_order() {
    let channel_mobile = synth(
        r#"{"id":"mobile-android","neuron_features":["candle","litert"],"gpu_backend":null}"#,
    );
    let channel_desktop = synth(
        r#"{"id":"desktop-cpu","neuron_features":["candle","litert"],"gpu_backend":null}"#,
    );
    let knobs = synth(
        r#"{
            "device=cpu": {"knob":"device","env":"NEURON_DEVICE=cpu","kind":"off"},
            "device=vulkan": {"knob":"device","env":"NEURON_DEVICE=vulkan","kind":"on"},
            "flash-attn=on": {"knob":"flash-attn","env":"NEURON_USE_FLASH_ATTN=1","kind":"on","android_available":false,"android_reason":"FA 内核是 CUDA-only"}
        }"#,
    );

    // ⓪ absent：两面都找不到这个后端。
    let absent = synth(r#"{"id":"ghost","wiring_derived":"absent","neuron_features":[]}"#);
    let st = static_status(
        &absent,
        "device=cpu",
        &knobs,
        &channel_mobile,
        "android",
        "m",
        "llm",
        &no_weights,
    );
    assert_eq!(st.status, "not-in-neuron");
    assert_eq!(
        st.reason,
        "neuron 源码里没有这个后端（登记面与分派面都找不到它）⇒ ⇒ 这一格不存在"
    );

    // ⓵ reserved：登记了但没接线（**优先于** not-in-channel）。
    let reserved = synth(
        r#"{"id":"ghost2","wiring_derived":"reserved","wiring_reason":"neuron 侧只登记了这个后端位","neuron_features":["never-heard-of-it"],"model_notes":{"m":"这一枚装不下"}}"#,
    );
    let st = static_status(
        &reserved,
        "device=cpu",
        &knobs,
        &channel_mobile,
        "android",
        "m",
        "llm",
        &no_weights,
    );
    assert_eq!(st.status, "not-wired");
    assert_eq!(
        st.reason,
        "neuron 侧只登记了这个后端位｜这一枚装不下｜渠道 mobile-android 就算带上 feature 也跑不起来（缺的是接线，不是 feature）"
    );

    // ⓶ not-in-channel：渠道不含后端要的 feature（**优先于** litert 那一支）。
    let missing_feature = synth(
        r#"{"id":"ort","wiring_derived":"wired","neuron_features":["ort"]}"#,
    );
    let st = static_status(
        &missing_feature,
        "device=cpu",
        &knobs,
        &channel_mobile,
        "android",
        "m",
        "vision",
        &no_weights,
    );
    assert_eq!(st.status, "not-in-channel");
    assert_eq!(
        st.reason,
        "渠道 mobile-android 不含 neuron feature：ort（要跑这一格得先出带这些 feature 的构建）"
    );

    // ⓷ litert 那一支（渠道带得上 litert feature 时才轮得到它）。
    let litert = synth(
        r#"{"id":"litert","wiring_derived":"wired","neuron_features":["litert"]}"#,
    );
    let st = static_status(
        &litert,
        "device=cpu",
        &knobs,
        &channel_mobile,
        "android",
        "m",
        "llm",
        &no_weights,
    );
    assert_eq!(st.status, "not-on-android");
    assert_eq!(
        st.reason,
        "LiteRT-LM 的运行时产物今天只有 Windows 版，Android 侧没有可跑产物"
    );

    // ⓷' 后端级「这一档在本平台**不成立**」（目录的 `not_on_platform_accels`）。
    //
    // ⚠️ **它与 ⓸ 的区别**：⓸ 是「这个加速开关在本平台没开」，⓷' 是
    //    「**产物里根本没有那个后端**」⇒ ⇒ 那一格**不是**「跑出了但回落 CPU」
    //    ⇒ ⇒ 判「在 Android 不成立」（not-on-android）⇒ ⇒ 不许记回落读数。
    let channel_llamacpp = synth(
        r#"{"id":"mobile-android","neuron_features":["candle","litert","llamacpp"],"gpu_backend":null}"#,
    );
    let llamacpp = synth(
        r#"{"id":"llamacpp","wiring_derived":"wired","neuron_features":["llamacpp"],"not_on_platform_accels":[{"accel":"device=vulkan","platform":"android","reason":"产物里没有 Vulkan 后端 ⇒ 这一档在 Android 上不成立"}]}"#,
    );
    let st = static_status(
        &llamacpp,
        "device=vulkan",
        &knobs,
        &channel_llamacpp,
        "android",
        "m",
        "llm",
        &no_weights,
    );
    assert_eq!(st.status, "not-on-android");
    assert_eq!(st.reason, "产物里没有 Vulkan 后端 ⇒ 这一档在 Android 上不成立");
    // 同一个后端的**别的档位不受影响**（只有登记的那一档不成立）。
    let st = static_status(
        &llamacpp,
        "device=cpu",
        &knobs,
        &channel_llamacpp,
        "android",
        "m",
        "llm",
        &no_weights,
    );
    assert_eq!(st.status, "needs-device-weights");

    // ⓸ 开关在本平台不可用。
    let candle = synth(
        r#"{"id":"candle","wiring_derived":"wired","neuron_features":["candle"]}"#,
    );
    let st = static_status(
        &candle,
        "flash-attn=on",
        &knobs,
        &channel_mobile,
        "android",
        "m",
        "llm",
        &no_weights,
    );
    assert_eq!(st.status, "not-on-android");
    assert_eq!(st.reason, "FA 内核是 CUDA-only");

    // ⓸bis：加速档**额外要一个 feature**（后端 × 档位）⇒ ⇒ 它进「渠道缺
    //    feature」的清单（而不是只报后端自己那一个）。
    let channel_with_llamacpp = synth(
        r#"{"id":"mobile-android","neuron_features":["candle","litert","llamacpp"],"gpu_backend":null}"#,
    );
    let tiered = synth(
        r#"{"id":"llamacpp","wiring_derived":"wired","neuron_features":["llamacpp"],"accel_tiers":{"device=cuda":{"requires_feature":"llamacpp-cuda"}}}"#,
    );
    let st = static_status(
        &tiered,
        "device=cuda",
        &knobs,
        &channel_desktop,
        "windows",
        "m",
        "llm",
        &no_weights,
    );
    assert_eq!(st.status, "not-in-channel");
    assert_eq!(
        st.reason,
        "渠道 desktop-cpu 不含 neuron feature：llamacpp, llamacpp-cuda（要跑这一格得先出带这些 feature 的构建）"
    );

    // ⓸ter：加速档在**本平台**结构性不成立（后端 × 档位 × 平台）⇒ ⇒ 判
    //    「这一档压根没有」，**不是**「缺权重」（那一支会让人以为权重到位就能跑）。
    let tier_unavailable = synth(
        r#"{"id":"llamacpp","wiring_derived":"wired","neuron_features":["llamacpp"],"accel_tiers":{"device=vulkan":{"unavailable_on":["android"],"status":"not-on-android","reason":"产物里没有 Vulkan 后端"}}}"#,
    );
    let st = static_status(
        &tier_unavailable,
        "device=vulkan",
        &knobs,
        &channel_with_llamacpp,
        "android",
        "m",
        "llm",
        &no_weights,
    );
    assert_eq!(st.status, "not-on-android");
    assert_eq!(st.reason, "产物里没有 Vulkan 后端");
    // ⚠️ 同一档在**别的平台**不触发这一支（那不是结构性不成立）。
    let st = static_status(
        &tier_unavailable,
        "device=vulkan",
        &knobs,
        &channel_with_llamacpp,
        "windows",
        "m",
        "llm",
        &no_weights,
    );
    assert_ne!(
        st.status, "not-on-android",
        "只有声明了的平台才判这一档结构性不成立"
    );

    // ⓹ windows：看本机模型库。
    let st = static_status(
        &candle,
        "device=cpu",
        &knobs,
        &channel_desktop,
        "windows",
        "m",
        "llm",
        &has_weights,
    );
    assert_eq!(st.status, "ready");
    assert_eq!(st.reason, "本机模型库里就有这枚权重");
    let st = static_status(
        &candle,
        "device=cpu",
        &knobs,
        &channel_desktop,
        "windows",
        "m",
        "llm",
        &no_weights,
    );
    assert_eq!(st.status, "needs-assets");
    assert_eq!(st.reason, "本机模型库里没有这枚权重（~/.neuron/models/llm/m）");

    // ⓺ 兜底（android）：bench 侧额外开的档 ⇒ ⇒ product_channel_ready=false。
    let bench_only = synth(
        r#"{"id":"candle","wiring_derived":"wired","neuron_features":["candle"],"bench_features":["mnn-vulkan"],"model_notes":{"m":"这一枚最小档 66.4 GB"}}"#,
    );
    let st = static_status(
        &bench_only,
        "device=cpu",
        &knobs,
        &channel_mobile,
        "android",
        "m",
        "llm",
        &no_weights,
    );
    assert_eq!(st.status, "needs-device-weights");
    assert_eq!(st.product_channel_ready, Some(false));
    assert_eq!(
        st.bench_only_features,
        Some(vec!["mnn-vulkan".to_string()]),
        "bench_only_features 必须是 bench 侧额外开的档"
    );
}

// ---------------------------------------------------------------------------
// 判据 7：localeCompare 复刻
// ---------------------------------------------------------------------------

#[test]
fn locale_compare_reproduces_the_golden_cell_order() {
    let golden = golden_value();
    let cells = golden.get("cells").and_then(|v| v.as_array()).unwrap();

    let keys: Vec<(String, String, String)> = cells
        .iter()
        .map(|c| {
            (
                c.get("model").unwrap().as_str().unwrap().to_string(),
                c.get("backend").unwrap().as_str().unwrap().to_string(),
                c.get("accel").unwrap().as_str().unwrap().to_string(),
            )
        })
        .collect();
    let sorted = {
        let mut s = keys.clone();
        s.sort_by(|a, b| {
            locale_compare(&a.0, &b.0)
                .then_with(|| locale_compare(&a.1, &b.1))
                .then_with(|| locale_compare(&a.2, &b.2))
        });
        s
    };
    assert_eq!(
        keys, sorted,
        "localeCompare 复刻与 golden 的 cells 顺序不一致 ⇒ ⇒ 比较函数错了"
    );

    let mut models: Vec<String> = Vec::new();
    for c in cells {
        let m = c.get("model").unwrap().as_str().unwrap().to_string();
        if !models.contains(&m) {
            models.push(m);
        }
    }
    let mut sorted_models = models.clone();
    sorted_models.sort_by(|a, b| locale_compare(a, b));
    assert_eq!(
        models, sorted_models,
        "模型序列不是 localeCompare 序（⇒ ⇒ 复刻错了）"
    );

    assert_eq!(
        locale_compare("Qwen/Qwen3-0.6B", "qwen2.5-0.5b"),
        std::cmp::Ordering::Less,
        "ICU 区域序：标点 < 数字"
    );
    assert_eq!(
        locale_compare("Qwen", "qwen"),
        std::cmp::Ordering::Less,
        "同主键（小写相同）时按原串 tie-break"
    );
}

// ---------------------------------------------------------------------------
// 判据 8：neuron 目录定位（与文档口径同款：命中判据＝有 supported.rs）
// ---------------------------------------------------------------------------

#[test]
fn neuron_dir_is_located_by_the_documented_order() {
    let Some(dir) = neuron_dir() else {
        panic!("判不了 ≠ 绿：本机没有 neuron 源码");
    };
    assert!(
        dir.join("src/models/supported.rs").exists(),
        "定位到的 neuron 目录里必须有 src/models/supported.rs：{}",
        dir.display()
    );
    // 显式路径**命中**时必须用它。
    let explicit = dir.to_string_lossy().to_string();
    let found = locate_neuron_dir(Some(&explicit), &repo_root()).expect("显式路径必须命中");
    assert_eq!(
        found.join("src/models/supported.rs").exists(),
        true,
        "显式路径必须命中"
    );
    // ⚠️ 显式路径**不命中**时 ⇒ ⇒ **顺延到下一个候选**（与 Node 同款口径：
    //    「第一个有 supported.rs 的候选」）⇒ ⇒ 不许在第一个候选上就返回 null。
    let bogus = temp_dir("bogus-neuron");
    let fell_through = locate_neuron_dir(Some(&bogus.to_string_lossy()), &repo_root());
    assert!(
        fell_through.is_some(),
        "显式路径不命中时必须顺延到下一个候选（Node 同款口径）"
    );
    assert_ne!(
        fell_through.as_deref(),
        Some(bogus.as_path()),
        "顺延的结果不许是不命中的那个目录"
    );
}

// ---------------------------------------------------------------------------
// 判据 8：模型族实现变体（Mage-VL 那一族）
// ---------------------------------------------------------------------------

/// 后端轴上**不许**再有 `mage_vl` 这一条 —— 它是 **candle 引擎里的 Mage-VL 实现**
/// （neuron 侧 `NEURON_LLM_RUNTIME=mage_vl` 选的是 candle 引擎内部的那一支，**不是**
/// 换一个后端；那一族随 `candle` 这个 Cargo feature 编译 ⇒ ⇒ **没有** `mage_vl`
/// 这个 feature）⇒ ⇒ 留在轴上 ⇒ ⇒ 「渠道不含 neuron feature：mage_vl」那句**是假的**
/// （那个 feature 永远编不出来）⇒ ⇒ 失败长得像成功。
#[test]
fn mage_vl_is_a_candle_hosted_model_family_not_a_backend_axis_entry() {
    // ① 后端目录里没有 mage_vl 这一条。
    let catalog =
        ordered::parse(&std::fs::read_to_string(backends_path()).unwrap()).expect("目录解析");
    let backends = catalog
        .get("backends")
        .and_then(|v| v.as_array())
        .expect("目录里有 backends 数组");
    assert!(
        !backends
            .iter()
            .any(|b| b.get("id").and_then(|v| v.as_str()) == Some("mage_vl")),
        "后端轴上不许再有 mage_vl 这一条（它是 candle 引擎里的**模型族实现**，不是独立执行后端）"
    );

    // ② 它是 candle 那一族的**变体**，且写明了自己真正的门槛。
    let candle = backends
        .iter()
        .find(|b| b.get("id").and_then(|v| v.as_str()) == Some("candle"))
        .expect("candle 后端条目");
    let variant = candle
        .get("engine_impl_variants")
        .and_then(|v| v.get("mage_vl"))
        .expect("candle 条目里必须有 engine_impl_variants.mage_vl");
    assert_eq!(
        variant.get("dispatch").and_then(|v| v.as_str()),
        Some("mage_vl"),
        "变体必须写明自己的分派目标（钉成 candle ⇒ ⇒ 跑到通用腿 ⇒ ⇒ 假读数）"
    );
    let note = variant
        .get("status_note")
        .and_then(|v| v.as_str())
        .expect("变体必须写清这一族的实情");
    assert!(
        note.contains("NEURON_LLM_RUNTIME=mage_vl"),
        "变体的说明必须点出真正的门槛（运行时实现选择）：{note}"
    );

    // ③ 矩阵产物里：格子是「模型=mage-vl × 后端=candle × 加速档」，分派目标是 mage_vl。
    let golden = golden_value();
    let cells = golden
        .get("cells")
        .and_then(|v| v.as_array())
        .expect("矩阵里有 cells 数组");
    let mage_cells: Vec<&serde_json::Value> = cells
        .iter()
        .filter(|c| c.get("model").and_then(|v| v.as_str()) == Some("microsoft/Mage-VL"))
        .collect();
    assert!(!mage_cells.is_empty(), "矩阵里必须有 Mage-VL 的格子");
    for c in &mage_cells {
        assert_eq!(
            c.get("backend").and_then(|v| v.as_str()),
            Some("candle"),
            "Mage-VL 的格子必须落在 candle 那条后端轴上：{}",
            c.get("id").and_then(|v| v.as_str()).unwrap_or("")
        );
        assert_eq!(
            c.get("neuron_dispatch").and_then(|v| v.as_str()),
            Some("mage_vl"),
            "Mage-VL 的格子必须钉 mage_vl 那一支实现"
        );
        let reason = c.get("status_reason").and_then(|v| v.as_str()).unwrap_or("");
        assert!(
            !reason.contains("不含 neuron feature：mage_vl"),
            "status_reason 不许再写那个**假的** feature 理由（neuron 侧没有 mage_vl 这个 feature）：{reason}"
        );
        assert!(
            reason.contains("NEURON_LLM_RUNTIME=mage_vl"),
            "status_reason 必须写真实的门槛（运行时实现选择）：{reason}"
        );
        assert!(
            reason.contains("MAGE_VL_SHARD_DIR"),
            "status_reason 必须写真实的门槛（分片目录）：{reason}"
        );
    }

    // ④ 矩阵里**没有任何**一格的后端轴是 mage_vl。
    assert!(
        cells
            .iter()
            .all(|c| c.get("backend").and_then(|v| v.as_str()) != Some("mage_vl")),
        "矩阵里不许还有后端轴＝mage_vl 的格子"
    );
    // ⑤ 那些格**不是**「不在渠道里」⇒ ⇒ 渠道真的带着那条分支要的 feature
    //    （neuron: `#[cfg(feature = "candle")] Some("mage_vl") =>` ⇒ ⇒ 没带 candle
    //    的构建里那条分支**压根不存在**⇒ ⇒ 钉它等于钉了个没人认的值）。
    for c in &mage_cells {
        assert_ne!(
            c.get("status").and_then(|v| v.as_str()),
            Some("not-in-channel"),
            "Mage-VL 的格子不许判「不在渠道里」（渠道必须带 candle —— 那条分支要它）：{}",
            c.get("id").and_then(|v| v.as_str()).unwrap_or("")
        );
    }
}

/// **分派目标必须是 neuron 分派面里真有的那条分支** —— 钉它才有意义。
///
/// ⚠️ 这条判据读的是 **neuron 源码**（不是仓里的目录）⇒ ⇒ 它证明的是
/// 「`llm=mage_vl` 这个 pin 值，neuron 的分派面**真的会分派**」⇒ ⇒ 顺带把
/// 「那条分支要哪个 feature」也钉住（目录里那一栏不许手写猜）。
#[test]
fn the_variant_dispatch_target_is_a_real_neuron_dispatch_branch_with_the_declared_gates() {
    let Some(neuron) = neuron_dir() else {
        panic!("判不了 ≠ 绿：本机没有 neuron 源码");
    };
    let mut dispatch_text = String::new();
    for f in ["src/server/state.rs", "src/capabilities/catalog.rs"] {
        dispatch_text.push_str(&std::fs::read_to_string(neuron.join(f)).unwrap());
    }
    assert!(
        has_selector_literal(&dispatch_text, "mage_vl"),
        "neuron 的分派面里必须有 mage_vl 那条选择器分支（钉它才有意义）"
    );
    let gates = dispatch_branch_cfg_features(&dispatch_text, "mage_vl")
        .expect("mage_vl 的分派分支必须找得到");
    assert_eq!(
        gates,
        vec!["candle".to_string()],
        "mage_vl 那条分支上面的 feature 门必须与目录里声明的一致"
    );
}

/// 改目录里的变体（只改变体那一段）⇒ ⇒ 落一个临时目录的目录文件。
fn catalog_with_variant_patched(tag: &str, patch: impl Fn(&mut Json)) -> PathBuf {
    let dir = temp_dir(tag);
    let path = dir.join("neuron-android-backends.json");
    let mut doc = ordered::parse(&std::fs::read_to_string(backends_path()).unwrap()).unwrap();
    let backends = doc
        .get("backends")
        .and_then(|v| v.as_array())
        .expect("目录里有 backends 数组")
        .to_vec();
    let mut new_backends = Vec::new();
    for b in backends {
        let mut b = b.clone();
        if b.get("id").and_then(|v| v.as_str()) == Some("candle") {
            let mut variants = b
                .get("engine_impl_variants")
                .cloned()
                .unwrap_or(Json::Obj(Vec::new()));
            let mut mage = variants
                .get("mage_vl")
                .cloned()
                .unwrap_or(Json::Obj(Vec::new()));
            patch(&mut mage);
            variants.set("mage_vl", mage);
            b.set("engine_impl_variants", variants);
        }
        new_backends.push(b);
    }
    doc.set("backends", Json::Arr(new_backends));
    std::fs::write(&path, doc.to_pretty(2)).unwrap();
    path
}

/// **负控 ①**：分派目标写成 neuron 分派面里**没有**分支的值
/// ⇒ ⇒ 推导必须**判不了**（不许产出一个「钉了个没人认的值」的格子 —— 那种格子
/// 会让 pin 读回照样对得上 ⇒ ⇒ **假绿**）。
#[test]
fn a_variant_dispatching_to_a_value_with_no_dispatch_branch_makes_the_derivation_indeterminate() {
    let Some(neuron) = neuron_dir() else {
        panic!("判不了 ≠ 绿：本机没有 neuron 源码");
    };
    let bad = catalog_with_variant_patched("no-dispatch-branch", |v| {
        v.set("dispatch", Json::Str("never-a-dispatch-branch".to_string()));
    });
    let mut opts = opts_for(&neuron);
    opts.backends_path = bad;
    match derive_matrix(&opts) {
        DeriveOutcome::Indeterminate { problems } => {
            assert!(
                problems
                    .iter()
                    .any(|p| p.contains("没有选择器分支")),
                "判不了的原因必须指出分派目标在分派面里没有分支：\n  - {}",
                problems.join("\n  - ")
            );
        }
        DeriveOutcome::Ok { .. } => {
            panic!("分派目标是没人认的值却推出矩阵了 ⇒ ⇒ 闸漏了（那一格会假绿）")
        }
    }
}

/// **负控 ②**：目录里声明的 feature 与源码里那道门**不一致**
/// ⇒ ⇒ 推导必须**判不了**（那一栏不许手写猜 ⇒ ⇒ 必须与源码逐条对账）。
#[test]
fn a_variant_whose_declared_features_disagree_with_the_source_gates_makes_the_derivation_indeterminate() {
    let Some(neuron) = neuron_dir() else {
        panic!("判不了 ≠ 绿：本机没有 neuron 源码");
    };
    let bad = catalog_with_variant_patched("wrong-gates", |v| {
        v.set(
            "neuron_features",
            Json::Arr(vec![Json::Str("litert".to_string())]),
        );
    });
    let mut opts = opts_for(&neuron);
    opts.backends_path = bad;
    match derive_matrix(&opts) {
        DeriveOutcome::Indeterminate { problems } => {
            assert!(
                problems.iter().any(|p| p.contains("必须是同一个集合")),
                "判不了的原因必须指出声明的 feature 与源码里的门不一致：\n  - {}",
                problems.join("\n  - ")
            );
        }
        DeriveOutcome::Ok { .. } => {
            panic!("声明的 feature 与源码的门不一致却推出矩阵了 ⇒ ⇒ 闸漏了")
        }
    }
}

/// **负控**：变体表被删掉 ⇒ ⇒ `mage_vl` 既不是后端轴上的一条、也不是任何后端的变体
/// ⇒ ⇒ 推导必须**判不了**（退出码 2）⇒ ⇒ 不许悄悄把那枚模型丢掉（那会让矩阵少一格，
/// 而格子数对不上这件事没人会去看）。
#[test]
fn an_engine_impl_that_is_neither_a_backend_nor_a_variant_makes_the_derivation_indeterminate() {
    let Some(neuron) = neuron_dir() else {
        panic!("判不了 ≠ 绿：本机没有 neuron 源码");
    };
    let dir = temp_dir("no-variant");
    let bad = dir.join("neuron-android-backends.json");
    let mut doc = ordered::parse(&std::fs::read_to_string(backends_path()).unwrap()).unwrap();
    let backends = doc
        .get("backends")
        .and_then(|v| v.as_array())
        .expect("目录里有 backends 数组")
        .to_vec();
    let mut new_backends = Vec::new();
    for b in backends {
        let mut b = b.clone();
        if b.get("id").and_then(|v| v.as_str()) == Some("candle") {
            b.set("engine_impl_variants", Json::Obj(Vec::new()));
        }
        new_backends.push(b);
    }
    doc.set("backends", Json::Arr(new_backends));
    std::fs::write(&bad, doc.to_pretty(2)).unwrap();

    let mut opts = opts_for(&neuron);
    opts.backends_path = bad;
    match derive_matrix(&opts) {
        DeriveOutcome::Indeterminate { problems } => {
            assert!(
                problems
                    .iter()
                    .any(|p| p.contains("不在 Android 后端目录里")),
                "判不了的原因必须指出那枚模型的后端既不是后端轴上的一条、也不是变体：\n  - {}",
                problems.join("\n  - ")
            );
        }
        DeriveOutcome::Ok { .. } => {
            panic!("变体表被删了却推出矩阵了 ⇒ ⇒ 闸漏了（那枚模型被悄悄丢掉了）")
        }
    }
}
