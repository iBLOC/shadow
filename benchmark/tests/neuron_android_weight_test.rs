//! 权重件身份 ＋ manifest 头部的判据。
//!
//! 这一组判据钉的是**「头部形状不许说谎」**那一层：
//!
//! 1. **量化/dtype 从权重件自己读**（GGUF 的 general.file_type ＋ config.json 的
//!    torch_dtype）⇒ ⇒ 目录名只是「自称」，不采信。
//! 2. **采不到就落 unknown**，不编。
//! 3. **manifest 头部不许把「开跑时刻」当「收工时刻」**，不许把矩阵路径当套件路径，
//!    不许把 junction 路径当仓路径。

use shadow_benchmark::neuron_android::{
    AndroidBenchReport, CellOutcome, CellResult, DeviceInfo, DeviceTelemetry, HostInfo,
    MatrixSource, Protocol,
};
use shadow_benchmark::neuron_android_bridge::{canonical_repo_path, to_manifest, RepoOrigins};
use shadow_benchmark::neuron_android_data::WeightArtifact;
use shadow_benchmark::neuron_android_weight::{
    gguf_file_type_name, parse_gguf_file_type, parse_hex_bytes, parse_mnn_graph_quant,
    parse_mnn_llm_config_quant, parse_torch_dtype,
};
use std::path::{Path, PathBuf};

/// 造一个最小的 GGUF 头（version 3）⇒ 里面带一个 general.file_type。
fn gguf_head_with_file_type(ft: u32) -> Vec<u8> {
    let mut b: Vec<u8> = Vec::new();
    b.extend_from_slice(b"GGUF");
    b.extend_from_slice(&3u32.to_le_bytes()); // version
    b.extend_from_slice(&0u64.to_le_bytes()); // tensor_count
    b.extend_from_slice(&2u64.to_le_bytes()); // kv_count
    let key = b"general.architecture";
    b.extend_from_slice(&(key.len() as u64).to_le_bytes());
    b.extend_from_slice(key);
    b.extend_from_slice(&8u32.to_le_bytes()); // value_type = string
    let val = b"llama";
    b.extend_from_slice(&(val.len() as u64).to_le_bytes());
    b.extend_from_slice(val);
    let key2 = b"general.file_type";
    b.extend_from_slice(&(key2.len() as u64).to_le_bytes());
    b.extend_from_slice(key2);
    b.extend_from_slice(&4u32.to_le_bytes()); // value_type = u32
    b.extend_from_slice(&ft.to_le_bytes());
    b
}

#[test]
fn the_quantization_comes_out_of_the_weight_file_itself() {
    let head = gguf_head_with_file_type(15);
    assert_eq!(parse_gguf_file_type(&head), Some(15));
    assert_eq!(gguf_file_type_name(15), Some("q4_k_m"));
}

#[test]
fn a_head_without_that_kv_yields_none_instead_of_a_guess() {
    let mut head = gguf_head_with_file_type(15);
    head.truncate(20);
    assert_eq!(parse_gguf_file_type(&head), None);
    assert_eq!(parse_gguf_file_type(b"NOTGGUF__"), None);
    assert_eq!(parse_gguf_file_type(&[]), None);
}

/// llama.cpp `enum llama_ftype` 的**原文**（`llama-cpp-sys-2 0.1.161`
/// ⇒ `llama.cpp/include/llama.h`，名字与编号都按上游逐条抄下）。
///
/// ⚠️ 为什么抄成「原文」而不是「名字表」：期望的名字由**机械规则**推出
///    （去掉 `MOSTLY_`/`ALL_` 前缀 ＋ 小写）⇒ ⇒ 编号抄错 ⇒ 名字对不上 ⇒ ⇒ 判据红。
///    ⚠️ 这张表**抄错过一次**（把 `MOSTLY_Q8_0 = 7` 写成 9）⇒ ⇒ 是真机上
///    「目录名自称 vs 文件真值」对质时抓出来的（权重 `-q8_0` 的文件里 file_type=7）。
const UPSTREAM_FTYPE: &[(&str, u32)] = &[
    ("ALL_F32", 0),
    ("MOSTLY_F16", 1),
    ("MOSTLY_Q4_0", 2),
    ("MOSTLY_Q4_1", 3),
    ("MOSTLY_Q8_0", 7),
    ("MOSTLY_Q5_0", 8),
    ("MOSTLY_Q5_1", 9),
    ("MOSTLY_Q2_K", 10),
    ("MOSTLY_Q3_K_S", 11),
    ("MOSTLY_Q3_K_M", 12),
    ("MOSTLY_Q3_K_L", 13),
    ("MOSTLY_Q4_K_S", 14),
    ("MOSTLY_Q4_K_M", 15),
    ("MOSTLY_Q5_K_S", 16),
    ("MOSTLY_Q5_K_M", 17),
    ("MOSTLY_Q6_K", 18),
    ("MOSTLY_IQ2_XXS", 19),
    ("MOSTLY_IQ2_XS", 20),
    ("MOSTLY_Q2_K_S", 21),
    ("MOSTLY_IQ3_XS", 22),
    ("MOSTLY_IQ3_XXS", 23),
    ("MOSTLY_IQ1_S", 24),
    ("MOSTLY_IQ4_NL", 25),
    ("MOSTLY_IQ3_S", 26),
    ("MOSTLY_IQ3_M", 27),
    ("MOSTLY_IQ2_S", 28),
    ("MOSTLY_IQ2_M", 29),
    ("MOSTLY_IQ4_XS", 30),
    ("MOSTLY_IQ1_M", 31),
    ("MOSTLY_BF16", 32),
    ("MOSTLY_TQ1_0", 36),
    ("MOSTLY_TQ2_0", 37),
    ("MOSTLY_MXFP4_MOE", 38),
    ("MOSTLY_NVFP4", 39),
    ("MOSTLY_Q1_0", 40),
    ("MOSTLY_Q2_0", 41),
];

#[test]
fn the_file_type_table_is_the_one_llama_cpp_uses() {
    for (upstream_name, ft) in UPSTREAM_FTYPE {
        let stripped = upstream_name.strip_prefix("MOSTLY_").unwrap_or(upstream_name);
        let expect = stripped.strip_prefix("ALL_").unwrap_or(stripped).to_lowercase();
        assert_eq!(
            gguf_file_type_name(*ft),
            Some(expect.as_str()),
            "llama.h 的 {} = {} ⇒ 映射必须一致",
            upstream_name,
            ft
        );
    }
    assert_eq!(gguf_file_type_name(9999), None);
}

#[test]
fn torch_dtype_comes_from_config_json() {
    let cfg = "{\n  \"model_type\": \"qwen3\",\n  \"torch_dtype\": \"bfloat16\"\n}";
    assert_eq!(parse_torch_dtype(cfg), Some("bfloat16".to_string()));
    assert_eq!(parse_torch_dtype("{\"model_type\": \"qwen3\"}"), None);
}

#[test]
fn the_device_hex_dump_is_parsed_back_into_bytes() {
    let od = " 47 47 55 46 03 00 00 00\n 7d 01 00 00";
    assert_eq!(
        parse_hex_bytes(od),
        vec![0x47, 0x47, 0x55, 0x46, 0x03, 0x00, 0x00, 0x00, 0x7d, 0x01, 0x00, 0x00]
    );
    assert!(parse_hex_bytes("no hex here").is_empty());
}

#[test]
fn a_safetensors_cell_id_still_carries_the_weight_dtype() {
    let w = WeightArtifact {
        files: vec![],
        total_bytes: 10,
        total_sha256: "0123456789abcdef0123".to_string(),
        quantization: None,
        dtype: Some("bfloat16".to_string()),
        source: None,
        note: None,
    };
    assert!(w.short_id().starts_with("bfloat16-"), "{}", w.short_id());
}

fn minimal_report() -> AndroidBenchReport {
    let mut report = AndroidBenchReport::new("device", "neuron-android-e2e");
    // 开跑时刻钉在**过去**（模拟跑了一阵子）⇒ ⇒ 「收工晚于开跑」才判得出来。
    // ⚠️ 秒精度下「同一秒内构造」⇒ started == finished ⇒ ⇒ 判据不能用「不等于」，
    //    只能用「晚于」—— 否则判据自己就成了恒红的假读数。
    report.generated_at = "2020-01-01T00:00:00Z".to_string();
    report.device = DeviceInfo {
        serial: "adb-test".to_string(),
        model: "SM-F946U".to_string(),
        codename: "q5q".to_string(),
        soc: "Qualcomm SM8550".to_string(),
        android: "15".to_string(),
        abi: "arm64-v8a".to_string(),
        accel_libraries: vec![],
        notes: vec![],
    };
    report.host = HostInfo {
        model_root: "C:/models".to_string(),
        adb_path: "adb.exe".to_string(),
        device_work_dir: "/data/local/tmp/neuron-bench".to_string(),
        device_neuron_bin: "neuron_server".to_string(),
        resolved_serial: "adb-test".to_string(),
    };
    report.protocol = Protocol {
        correctness_prompt: "只回答一个数字：17 + 25 等于几？".to_string(),
        correctness_expect: "42".to_string(),
        throughput_prompt: "写一段话".to_string(),
        max_tokens: 64,
        temperature: 0.0,
        warmup: 1,
        reps: 3,
        ttft_definition: "定义".to_string(),
        throughput_definition: "定义".to_string(),
        memory_definition: "定义".to_string(),
        vram_definition: "定义".to_string(),
        power_definition: "定义".to_string(),
        correctness_definition: "定义".to_string(),
    };
    report.matrix_source = MatrixSource {
        path: "benchmark/suites/neuron-android-bench-local.json".to_string(),
        schema: Some("shadow.neuron-android-matrix/1".to_string()),
        generated_at: Some("2026-12-07T00:00:00Z".to_string()),
        generator: Some("gen-neuron-android-matrix".to_string()),
        total_cells: 1,
        android_cells: 1,
    };
    let mut tel = DeviceTelemetry::default();
    tel.battery_ac_powered = Some(true);
    report.cells = vec![CellResult {
        cell_id: "android:mobile-android:qwen2.5-0.5b@candle/device=cpu".to_string(),
        model: "qwen2.5-0.5b".to_string(),
        capability: "llm".to_string(),
        backend: "candle".to_string(),
        accel: "device=cpu".to_string(),
        accel_env: Some("NEURON_DEVICE=cpu".to_string()),
        outcome: CellOutcome::Usable,
        reason: None,
        matrix_status: Some("wired".to_string()),
        matrix_status_reason: None,
        accel_effective: Some(true),
        accel_fallback_reason: None,
        pin_readback: None,
        samples: vec![],
        correctness: None,
        telemetry: Some(tel.clone()),
        baseline_telemetry: Some(tel.clone()),
        load_telemetry: Some(tel),
        weight: None,
            evidence_refs: Vec::new(),
        notes: vec![],
    }];
    report
}

#[test]
fn the_manifest_does_not_call_the_start_time_the_finish_time() {
    let report = minimal_report();
    let origins = RepoOrigins {
        shadow_repo: PathBuf::from(env!("CARGO_MANIFEST_DIR")),
        neuron_repo: PathBuf::from(env!("CARGO_MANIFEST_DIR")),
    };
    let m = to_manifest(
        "run-x",
        &report,
        &origins,
        Path::new("C:/nonexistent"),
        "neuron-android-e2e@1",
        Some(Path::new("benchmark/suites/neuron-android-e2e.json")),
    );
    let started = m.started_at.clone().expect("started_at");
    let finished = m.finished_at.clone().expect("finished_at");
    assert!(
        finished > started,
        "收工时刻必须晚于开跑时刻（时间这一栏不许说谎）：started={started} finished={finished}"
    );
}

#[test]
fn the_manifest_suite_path_is_the_suite_not_the_matrix() {
    let report = minimal_report();
    let origins = RepoOrigins {
        shadow_repo: PathBuf::from(env!("CARGO_MANIFEST_DIR")),
        neuron_repo: PathBuf::from(env!("CARGO_MANIFEST_DIR")),
    };
    let m = to_manifest(
        "run-x",
        &report,
        &origins,
        Path::new("C:/nonexistent"),
        "neuron-android-e2e@1",
        Some(Path::new("benchmark/suites/neuron-android-e2e.json")),
    );
    let suite = m.suite_path.clone().expect("suite_path");
    assert!(suite.contains("neuron-android-e2e.json"), "{suite}");
    assert_ne!(suite, m.matrix.path, "套件路径不能是矩阵路径");
}

#[test]
fn the_manifest_carries_the_power_state_and_a_canonical_repo_path() {
    let report = minimal_report();
    let origins = RepoOrigins {
        shadow_repo: PathBuf::from(env!("CARGO_MANIFEST_DIR")),
        neuron_repo: PathBuf::from(env!("CARGO_MANIFEST_DIR")),
    };
    let m = to_manifest(
        "run-x",
        &report,
        &origins,
        Path::new("C:/nonexistent"),
        "neuron-android-e2e@1",
        None,
    );
    assert_eq!(m.device.power_state.as_deref(), Some("AC"));
    let s = canonical_repo_path(&PathBuf::from(env!("CARGO_MANIFEST_DIR")));
    assert!(!s.starts_with("\\\\?\\"), "Windows verbatim prefix should go: {s}");
    assert!(Path::new(&s).is_absolute());
}

// ---------------------------------------------------------------------------
// MNN 腿的量化口径（**从权重件自己读**，不许从目录名猜）
// ---------------------------------------------------------------------------

/// 一小段 MNN 图 JSON：两个带量化的 op，位宽一致、scale 存储一致。
const MNN_GRAPH_SNIPPET: &str = r#"{
  "oplists": [
    {"type": "FusedLinear", "main": {"convs": [
      {"name": "fc1", "quanParameter": {"type": 1, "aMaxOrBits": 4, "readType": 18432, "scaleStorage": "FP16"}}
    ]}},
    {"type": "Convolution", "main": {"conv": {
      "name": "c1", "quanParameter": {"type": 1, "aMaxOrBits": 4, "readType": 3072, "scaleStorage": "FP16"}}
    }}
  ]
}"#;

#[test]
fn mnn_quantization_comes_out_of_the_graph_not_out_of_the_directory_name() {
    let q = parse_mnn_graph_quant(MNN_GRAPH_SNIPPET);
    assert_eq!(q.quantization.as_deref(), Some("int4"));
    assert_eq!(q.dtype.as_deref(), Some("fp16"));
    let note = q.note.expect("出处必须留痕");
    assert!(note.contains("quanParameter"), "{note}");
    assert!(note.contains("2"), "带量化的 op 数要写进留痕：{note}");
}

#[test]
fn mnn_mixed_bit_widths_yield_none_instead_of_a_guess() {
    let mixed = r#"{"a": {"quanParameter": {"aMaxOrBits": 4, "scaleStorage": "FP16"}},
                    "b": {"quanParameter": {"aMaxOrBits": 8, "scaleStorage": "FP16"}}}"#;
    let q = parse_mnn_graph_quant(mixed);
    assert!(
        q.quantization.is_none(),
        "位宽不一致 ⇒ ⇒ 那不是「一个」量化档 ⇒ ⇒ 不编"
    );
    assert_eq!(q.dtype.as_deref(), Some("fp16"));
}

#[test]
fn mnn_llm_config_quant_is_only_the_tie_embeddings_group_and_says_so() {
    let cfg = r#"{"model_type": "qwen2", "tie_embeddings": {"quant_bit": 4, "quant_block": 128, "alpha_dtype": "fp16"}}"#;
    let q = parse_mnn_llm_config_quant(cfg);
    assert_eq!(q.quantization.as_deref(), Some("int4"));
    assert_eq!(q.dtype.as_deref(), Some("fp16"));
    let note = q.note.expect("出处必须留痕");
    assert!(note.contains("tie_embeddings"), "{note}");
    assert!(note.contains("只覆盖"), "局部口径必须说清它只覆盖哪一组：{note}");
}

#[test]
fn mnn_broken_json_yields_unknown_not_a_guess() {
    let q = parse_mnn_graph_quant("{not json");
    assert!(q.quantization.is_none());
    assert!(q.dtype.is_none());
    assert!(q.note.unwrap().contains("不编"));
}
