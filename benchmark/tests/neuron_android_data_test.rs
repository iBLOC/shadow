use shadow_benchmark::neuron_android::accel_fallback;
use shadow_benchmark::neuron_android_data::*;
use shadow_benchmark::neuron_android_weight::{quantization_of, scan_weight_dir};
use std::path::PathBuf;

fn repo_root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).parent().unwrap().to_path_buf()
}

// ===== 判据 1：权重件身份（sha256 ＋ 字节数 ＋ 量化） =====

#[test]
fn weight_artifact_identity_is_computed_from_real_files() {
    let dir = std::env::temp_dir().join(format!("neuron-weight-test-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(dir.join("model.gguf"), b"hello neuron").unwrap();
    let art = scan_weight_dir(&dir).expect("scan");
    assert_eq!(art.files.len(), 1);
    assert_eq!(art.files[0].name, "model.gguf");
    assert_eq!(art.files[0].bytes, 12);
    assert_eq!(art.files[0].sha256.len(), 64);
    // 同一个目录扫两次 ⇒ 身份相同（**稳定** cell id 的前提）。
    let art2 = scan_weight_dir(&dir).expect("scan2");
    assert_eq!(art, art2, "权重件身份必须可复现");
    // 换一个字节 ⇒ 身份必须变（否则两档权重会塌成一格）。
    std::fs::write(dir.join("model.gguf"), b"hello neur0n").unwrap();
    let art3 = scan_weight_dir(&dir).expect("scan3");
    assert_ne!(art.total_sha256, art3.total_sha256, "内容变了身份必须变");
    std::fs::remove_dir_all(&dir).ok();
}

#[test]
fn quantization_is_parsed_from_the_weight_dir_name() {
    assert_eq!(quantization_of("qwen2.5-0.5b-q4_k_m"), Some("q4_k_m".to_string()));
    assert_eq!(quantization_of("qwen2.5-0.5b-q8_0"), Some("q8_0".to_string()));
    assert_eq!(quantization_of("qwen3-0.6b-bf16"), Some("bf16".to_string()));
    assert_eq!(quantization_of("qwen2.5-0.5b-q4_0"), Some("q4_0".to_string()));
    assert_eq!(quantization_of("minicpm5-2b"), None);
}

// ===== 判据 2：稳定 cell id 必须含权重件身份 =====

#[test]
fn cell_id_carries_the_weight_identity() {
    let mut c = CellRecord::new_skeleton("run-1", "android", "qwen2.5-0.5b-q8_0", "llm", "llamacpp", "device=cpu", "2026-12-07T00:00:00Z");
    c.channel = Some("mobile-android".to_string());
    let mut art = WeightArtifact {
        files: vec![],
        total_bytes: 718_471_168,
        total_sha256: "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789".to_string(),
        quantization: Some("q8_0".to_string()),
        dtype: None,
        source: None,
        note: None,
    };
    art.files.push(WeightFile { name: "model.gguf".into(), bytes: 718_471_168, sha256: art.total_sha256.clone() });
    c.weight = Some(art);
    c.build_cell_id();
    assert!(c.cell_id.ends_with("#q8_0-abcdef012345-718471168"), "cell id 必须带权重件身份：{}", c.cell_id);
    assert!(c.cell_id.starts_with("android:mobile-android:qwen2.5-0.5b-q8_0@llamacpp/device=cpu#"));
}

#[test]
fn different_quantizations_never_collapse_into_one_cell_id() {
    // ⚠️ **同一模型三档量化** ⇒ 缺了权重件身份就会塌成一格（回归对比直接失真）。
    let ids: Vec<String> = ["q4_k_m", "q8_0", "bf16"].iter().map(|q| {
        let mut c = CellRecord::new_skeleton("r", "android", "qwen2.5-0.5b", "llm", "llamacpp", "device=cpu", "t");
        c.channel = Some("mobile-android".into());
        c.weight = Some(WeightArtifact {
            files: vec![],
            total_bytes: 100,
            total_sha256: format!("{:0>64}", q),
            quantization: Some((*q).to_string()),
            dtype: None,
            source: None,
            note: None,
        });
        c.build_cell_id();
        c.cell_id
    }).collect();
    let uniq: std::collections::BTreeSet<&String> = ids.iter().collect();
    assert_eq!(uniq.len(), 3, "三档量化塌成一格了：{:?}", ids);
}

#[test]
fn cell_id_without_weights_is_still_a_valid_unique_id() {
    // 权重都没在 ⇒ 权重件身份落 "unknown" ⇒ **仍**要是合法且不撞的 id。
    let mut c = CellRecord::new_skeleton("r", "android", "qwen2.5-0.5b", "llm", "llamacpp", "device=cpu", "t");
    c.channel = Some("mobile-android".into());
    c.build_cell_id();
    assert!(c.cell_id.ends_with("#unknown"), "{}", c.cell_id);
    assert!(!c.cell_id.is_empty());
}

// ===== 判据 3：可用性三值（partial 承回落） =====

#[test]
fn availability_has_three_values_and_partial_is_its_own() {
    assert_eq!(Availability::parse("available"), Some(Availability::Available));
    assert_eq!(Availability::parse("partial"), Some(Availability::Partial));
    assert_eq!(Availability::parse("unavailable"), Some(Availability::Unavailable));
    assert_eq!(Availability::parse("ok"), None);
    // ⚠️ 回落那一格**必须**是 partial，不许混进 available（那是假绿）。
    assert_ne!(Availability::Available, Availability::Partial);
}

// ===== 判据 4：manifest 与 cells 的一致性闸 =====

fn sample_cells() -> Vec<CellRecord> {
    let mut good = CellRecord::new_skeleton("run-1", "android", "m1", "llm", "llamacpp", "device=cpu", "t");
    good.channel = Some("mobile-android".into());
    good.availability = Availability::Available;
    good.measurement = Some(Measurement {
        ttft_ms_median: Some(1252.0),
        tokens_per_s_median: Some(28.281),
        rss_bytes: Some(534_482_944),
        peak_rss_bytes: Some(598_294_528),
        vram_bytes: Some(0),
        vram_measured: true,
        power_measured: false,
        power_reason: Some("设备 fuelgauge 没有 current_now".into()),
        ..Measurement::empty()
    });
    good.correctness = Some(Correctness::new("pass", Some("42".into()), "命中期望：42".into()));
    good.accel_effective = Some(true);
    good.build_cell_id();

    let mut bad = CellRecord::new_skeleton("run-1", "android", "m2", "llm", "llamacpp", "device=cpu", "t");
    bad.channel = Some("mobile-android".into());
    bad.availability = Availability::Unavailable;
    bad.reason = Some("设备上没有这枚模型的权重".into());
    bad.build_cell_id();
    vec![good, bad]
}

fn sample_manifest(cells: &[CellRecord]) -> RunManifest {
    let mut m = RunManifest::new(
        "run-1", "device", "neuron-android-e2e", "neuron-android-e2e@1",
        Generation { max_tokens: 64, temperature: 0.0, seed: None, reps: 3, warmup: 1 },
        DeviceInfo { serial: "s".into(), model: "SM-F946U".into(), codename: "q5q".into(), soc: "SM8550".into(), android: "15".into(), abi: "arm64-v8a".into(), power_state: None },
        RepoSource { repo: "shadow".into(), commit: "abc".into(), dirty: Some(false) },
        RepoSource { repo: "neuron".into(), commit: "def".into(), dirty: Some(false) },
        MatrixSource { path: "m.json".into(), schema: Some("shadow.neuron-android-matrix/1".into()), generated_at: None, total_cells: 2, android_cells: 2 },
    );
    m.cell_ids = cells.iter().map(|c| c.cell_id.clone()).collect();
    m.recount(cells);
    m
}

#[test]
fn coherent_data_has_no_problems() {
    let cells = sample_cells();
    let m = sample_manifest(&cells);
    let problems = check_data_coherence(&m, &cells);
    assert!(problems.is_empty(), "不该有问题：{:?}", problems);
}

#[test]
fn duplicate_cell_id_is_caught() {
    let cells = sample_cells();
    let mut dup = cells[0].clone();
    dup.cell_id = cells[0].cell_id.clone();
    let mut all = cells.clone();
    all.push(dup);
    let mut m = sample_manifest(&cells);
    m.cell_ids = all.iter().map(|c| c.cell_id.clone()).collect();
    m.recount(&all);
    let problems = check_data_coherence(&m, &all);
    assert!(problems.iter().any(|p| p.detail.contains("重复")), "{:?}", problems);
}

#[test]
fn unavailable_cell_must_not_carry_speed_or_memory_readings() {
    let mut cells = sample_cells();
    cells[1].measurement = Some(Measurement {
        ttft_ms_median: Some(100.0),
        tokens_per_s_median: Some(10.0),
        rss_bytes: Some(1234),
        ..Measurement::empty()
    });
    let m = sample_manifest(&cells);
    let problems = check_data_coherence(&m, &cells);
    assert!(
        problems.iter().any(|p| p.detail.contains("不可用") && p.detail.contains("读数")),
        "不可用格带读数必须被抓住：{:?}", problems
    );
}

#[test]
fn unavailable_cell_without_reason_is_caught() {
    let mut cells = sample_cells();
    cells[1].reason = None;
    let m = sample_manifest(&cells);
    let problems = check_data_coherence(&m, &cells);
    assert!(problems.iter().any(|p| p.detail.contains("没写原因")), "{:?}", problems);
}

#[test]
fn available_cell_without_readings_is_caught() {
    let mut cells = sample_cells();
    cells[0].measurement = None;
    cells[0].correctness = None;
    let m = sample_manifest(&cells);
    let problems = check_data_coherence(&m, &cells);
    assert!(problems.iter().any(|p| p.detail.contains("没有测量读数")), "{:?}", problems);
}

#[test]
fn manifest_counts_must_match_recomputed_counts() {
    // ⚠️ 既有报告就是在这里出的假账（summary 是合并前的数）⇒ ⇒ 计数只许现算。
    let cells = sample_cells();
    let mut m = sample_manifest(&cells);
    m.counts.available = 99;
    let problems = check_data_coherence(&m, &cells);
    assert!(problems.iter().any(|p| p.detail.contains("counts")), "{:?}", problems);
}

#[test]
fn accel_fallback_without_reason_is_caught() {
    let mut cells = sample_cells();
    cells[0].accel_effective = Some(false);
    cells[0].accel_fallback_reason = None;
    let m = sample_manifest(&cells);
    let problems = check_data_coherence(&m, &cells);
    assert!(problems.iter().any(|p| p.detail.contains("回落原因")), "{:?}", problems);
}

#[test]
fn vram_neither_measured_nor_reasoned_is_caught() {
    let mut c = CellRecord::new_skeleton("r", "android", "m", "llm", "llamacpp", "device=cpu", "t");
    c.availability = Availability::Available;
    let mut m = Measurement::empty();
    m.ttft_ms_median = Some(100.0);
    m.tokens_per_s_median = Some(10.0);
    m.vram_measured = false;
    m.vram_reason = None;
    c.measurement = Some(m);
    c.correctness = Some(Correctness::new("pass", Some("42".into()), "命中".into()));
    c.build_cell_id();
    let manifest = RunManifest::new(
        "r",
        "device",
        "s",
        "p",
        Generation { max_tokens: 64, temperature: 0.0, seed: None, reps: 1, warmup: 0 },
        DeviceInfo {
            serial: "s".into(),
            model: "m".into(),
            codename: "c".into(),
            soc: "s".into(),
            android: "15".into(),
            abi: "arm64-v8a".into(),
            power_state: None,
        },
        RepoSource { repo: "s".into(), commit: "c".into(), dirty: Some(false) },
        RepoSource { repo: "n".into(), commit: "c".into(), dirty: Some(false) },
        MatrixSource { path: "m".into(), schema: None, generated_at: None, total_cells: 1, android_cells: 1 },
    );
    let mut manifest = manifest;
    manifest.recount(&[c.clone()]);
    manifest.cell_ids = vec![c.cell_id.clone()];
    let problems = check_data_coherence(&manifest, &[c]);
    assert!(
        problems.iter().any(|p| p.detail.contains("显存既没实测也没写原因")),
        "显存既没实测也没写原因 ⇒ 必须判红：{:?}",
        problems.iter().map(|p| &p.detail).collect::<Vec<_>>()
    );
}

#[test]
fn a_cell_claiming_not_measured_must_not_carry_readings() {
    let mut c = CellRecord::new_skeleton("r", "android", "m", "llm", "llamacpp", "device=cpu", "t");
    c.availability = Availability::Available;
    c.reason_kind = Some("dry-run".into());
    let mut m = Measurement::empty();
    m.ttft_ms_median = Some(100.0);
    m.tokens_per_s_median = Some(10.0);
    m.rss_bytes = Some(123);
    c.measurement = Some(m);
    c.correctness = Some(Correctness::new("pass", Some("42".into()), "命中".into()));
    c.build_cell_id();
    let mut manifest = RunManifest::new(
        "r",
        "device",
        "s",
        "p",
        Generation { max_tokens: 64, temperature: 0.0, seed: None, reps: 1, warmup: 0 },
        DeviceInfo {
            serial: "s".into(),
            model: "m".into(),
            codename: "c".into(),
            soc: "s".into(),
            android: "15".into(),
            abi: "arm64-v8a".into(),
            power_state: None,
        },
        RepoSource { repo: "s".into(), commit: "c".into(), dirty: Some(false) },
        RepoSource { repo: "n".into(), commit: "c".into(), dirty: Some(false) },
        MatrixSource { path: "m".into(), schema: None, generated_at: None, total_cells: 1, android_cells: 1 },
    );
    manifest.recount(&[c.clone()]);
    manifest.cell_ids = vec![c.cell_id.clone()];
    let problems = check_data_coherence(&manifest, &[c]);
    assert!(
        problems.iter().any(|p| p.detail.contains("标成「未测到」却带着速度/内存读数")),
        "伪称「未测到」却带读数 ⇒ 必须判红：{:?}",
        problems.iter().map(|p| &p.detail).collect::<Vec<_>>()
    );
}

#[test]
fn power_unmeasured_without_reason_is_caught() {
    let mut cells = sample_cells();
    if let Some(mm) = cells[0].measurement.as_mut() {
        mm.power_measured = false;
        mm.power_watts = None;
        mm.power_reason = None;
    }
    let m = sample_manifest(&cells);
    let problems = check_data_coherence(&m, &cells);
    assert!(problems.iter().any(|p| p.detail.contains("功耗")), "{:?}", problems);
}

// ===== 判据 5：llamacpp 的 vulkan 档在 Android 上「压根不成立」⇒ ⇒ 不许记成回落 =====

#[test]
fn llamacpp_vulkan_is_not_a_fallback_but_a_not_on_android_cell() {
    // ⚠️ **口径在 2026-12-08 改判**：llama.cpp 的 Vulkan 后端**压根没编进产物**
    //    （实测：strings 查不到 `vkCreateInstance` / `ggml_vk` ⇒ llama.cpp 自己
    //    读回 `supports_gpu_offload=false`）⇒ ⇒ 那一档**不是**「跑出了但回落 CPU」
    //    ⇒ ⇒ 它是「这一档在 Android 上不成立」⇒ ⇒ **不进回落表**
    //    ⇒ ⇒ 也不许拿 CPU 的数字冒充 Vulkan（那叫**失败长得像成功**）。
    let why = accel_fallback("llamacpp", "device=vulkan");
    assert!(
        why.is_none(),
        "llamacpp@device=vulkan 那一档在 Android 上压根不成立 ⇒ ⇒ 不许留在回落表里：{why:?}"
    );
    // 而矩阵里 android × llamacpp × device=vulkan 那一格必须判「在 Android 不成立」。
    let path = repo_root()
        .join("benchmark")
        .join("suites")
        .join("neuron-android-matrix.json");
    if !path.exists() {
        eprintln!("matrix missing, skipping: {}", path.display());
        return;
    }
    let text = std::fs::read_to_string(&path).expect("matrix read");
    let value: serde_json::Value = serde_json::from_str(&text).expect("matrix json");
    let cells = value["cells"].as_array().expect("cells array");
    let targets: Vec<&serde_json::Value> = cells
        .iter()
        .filter(|c| {
            c["platform"].as_str() == Some("android")
                && c["backend"].as_str() == Some("llamacpp")
                && c["accel"].as_str() == Some("device=vulkan")
        })
        .collect();
    assert!(
        !targets.is_empty(),
        "矩阵里应当有 android × llamacpp × device=vulkan 那一格（否则这条判据是空跑）"
    );
    for c in targets {
        assert_eq!(
            c["status"].as_str(),
            Some("not-on-android"),
            "llamacpp 的 vulkan 档在 Android 上不成立 ⇒ ⇒ 这一格必须判 not-on-android：{c}"
        );
    }
}

// ===== 判据 6：写盘与读回（run.json ＋ cells.jsonl） =====

#[test]
fn manifest_and_cells_round_trip_through_disk() {
    let cells = sample_cells();
    let m = sample_manifest(&cells);
    let dir = std::env::temp_dir().join(format!("neuron-data-test-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let run_path = dir.join("run.json");
    let cells_path = dir.join("cells.jsonl");
    write_manifest(&m, &run_path).unwrap();
    for c in &cells {
        append_cell(&cells_path, c).unwrap();
    }
    let m2 = read_manifest(&run_path).expect("manifest read");
    let c2 = read_cells(&cells_path).expect("cells read");
    assert_eq!(m, m2, "manifest 往返必须逐字段相同");
    assert_eq!(cells, c2, "cells 往返必须逐字段相同");
    // cells.jsonl 必须是**逐行**一条（第二个任务要按行流式读）。
    let raw = std::fs::read_to_string(&cells_path).unwrap();
    assert_eq!(raw.lines().filter(|l| !l.trim().is_empty()).count(), 2);
    std::fs::remove_dir_all(&dir).ok();
}

#[test]
fn cell_id_is_stable_across_serialization() {
    let cells = sample_cells();
    let c = cells[0].clone();
    let before = c.cell_id.clone();
    let raw = serde_json::to_string(&c).unwrap();
    let back: CellRecord = serde_json::from_str(&raw).unwrap();
    assert_eq!(before, back.cell_id);
    assert_eq!(DATA_SCHEMA_VERSION, back.schema_version);
}

// ===== 判据 7：schema 文件在位且版本对得上 =====

#[test]
fn schema_file_exists_and_version_matches_the_code() {
    let p = repo_root().join(SCHEMA_REL_PATH);
    assert!(p.exists(), "schema 文件不在：{}", p.display());
    let raw = std::fs::read_to_string(&p).unwrap();
    let v: serde_json::Value = serde_json::from_str(&raw).expect("schema 是合法 JSON");
    assert_eq!(
        v.get("$id").and_then(|x| x.as_str()),
        Some("https://shadow.local/schemas/neuron-android-data/2"),
        "schema 的 $id 与版本对不上"
    );
    let defs = v.get("$defs").expect("$defs");
    for key in [
        "run_manifest",
        "cell_record",
        "measurement",
        "weight_artifact",
        "availability",
        "evidence_artifact",
    ] {
        assert!(defs.get(key).is_some(), "schema 少了 $defs/{}", key);
    }
    // ⚠️ schema 里的 schema_version 允许的版本必须与代码一致（**不然**闸按 schema 判、
    //    数据按代码写 ⇒ 两边永远对不上）。
    //    ⚠️ 这里从 `const` 改成了 `enum`：**升版不许把已提交的旧快照判死**
    //    ⇒ ⇒ v1 与 v2 都合法 ⇒ ⇒ 但**证据面的义务按版本加严**（Rust 侧那道闸）。
    for key in ["run_manifest", "cell_record"] {
        let sv = defs
            .get(key)
            .unwrap()
            .get("properties")
            .and_then(|p| p.get("schema_version"))
            .and_then(|p| p.get("enum"))
            .and_then(|e| e.as_array())
            .map(|a| {
                a.iter()
                    .filter_map(|x| x.as_str())
                    .map(|s| s.to_string())
                    .collect::<Vec<_>>()
            })
            .expect("schema_version 必须是 enum（两个已知版本）");
        assert!(
            sv.contains(&DATA_SCHEMA_VERSION.to_string()),
            "{} 的 schema_version 不许漏掉当前版本 {}",
            key,
            DATA_SCHEMA_VERSION
        );
        assert!(
            sv.contains(&DATA_SCHEMA_VERSION_V1.to_string()),
            "{} 的 schema_version 不许漏掉旧版本 {}（升版不许把旧快照判死）",
            key,
            DATA_SCHEMA_VERSION_V1
        );
    }
}

// ===== 判据 10：权重件与格子不许两处说法不一致 =====

#[test]
fn the_weight_artifact_and_the_cell_must_not_disagree_on_dtype() {
    let mut cells = sample_cells();
    // 权重件里已经写着 bfloat16 ⇒ 格子的 dtype 那一栏不许空着（同一个事实两处写法）。
    cells[0].weight = Some(WeightArtifact {
        files: vec![],
        total_bytes: 100,
        total_sha256: format!("{:0>64}", "a"),
        quantization: None,
        dtype: Some("bfloat16".to_string()),
        source: None,
        note: None,
    });
    cells[0].dtype = None;
    let m = sample_manifest(&cells);
    let problems = check_data_coherence(&m, &cells);
    assert!(
        problems
            .iter()
            .any(|p| p.detail.contains("dtype") && p.detail.contains("对不上")),
        "两处口径打架必须判红：{:?}",
        problems
    );
}

#[test]
fn a_cell_whose_dtype_matches_its_weight_artifact_is_not_a_problem() {
    let mut cells = sample_cells();
    cells[0].weight = Some(WeightArtifact {
        files: vec![],
        total_bytes: 100,
        total_sha256: format!("{:0>64}", "a"),
        quantization: None,
        dtype: Some("bfloat16".to_string()),
        source: None,
        note: None,
    });
    cells[0].dtype = Some("bfloat16".to_string());
    let m = sample_manifest(&cells);
    let problems = check_data_coherence(&m, &cells);
    assert!(problems.is_empty(), "不该有问题：{:?}", problems);
}
// ===== 判据 11：schema 的值空间必须与后端目录对得上（不许手抄） =====

#[test]
fn schema_value_spaces_match_the_backend_catalog() {
    // ⚠️ schema 里的 `backend` / `accel` 枚举**不许手抄** —— 它们必须与
    //    同一仓 `neuron-android-backends.json` 的 `backends[].id` ＋ 各后端
    //    `accel_switches` 的并集逐字相等 ⇒ ⇒ 否则会漂：枚举漏一枚后端 ⇒ ⇒
    //    那枚后端的格会被数据闸判红，而判红的真因是「schema 旧了」。
    let schema_raw = std::fs::read_to_string(repo_root().join(SCHEMA_REL_PATH)).unwrap();
    let schema: serde_json::Value = serde_json::from_str(&schema_raw).expect("schema 是合法 JSON");
    let backends_raw = std::fs::read_to_string(
        repo_root()
            .join("benchmark")
            .join("suites")
            .join("neuron-android-backends.json"),
    )
    .unwrap();
    let backends: serde_json::Value =
        serde_json::from_str(&backends_raw).expect("后端目录是合法 JSON");

    let props = &schema["$defs"]["cell_record"]["properties"];

    let mut schema_backends: Vec<String> = props["backend"]["enum"]
        .as_array()
        .expect("backend 必须声明 enum（闭集）")
        .iter()
        .map(|v| v.as_str().unwrap().to_string())
        .collect();
    let mut dir_backends: Vec<String> = backends["backends"]
        .as_array()
        .unwrap()
        .iter()
        .map(|b| b["id"].as_str().unwrap().to_string())
        .collect();
    schema_backends.sort();
    dir_backends.sort();
    assert_eq!(
        schema_backends, dir_backends,
        "schema 的 backend 枚举必须与后端目录的 id 集合逐字相等"
    );

    let mut dir_accels: Vec<String> = Vec::new();
    for b in backends["backends"].as_array().unwrap() {
        for a in b["accel_switches"].as_array().unwrap() {
            let s = a.as_str().unwrap().to_string();
            if !dir_accels.contains(&s) {
                dir_accels.push(s);
            }
        }
    }
    dir_accels.sort();
    let mut schema_accels: Vec<String> = props["accel"]["enum"]
        .as_array()
        .expect("accel 必须声明 enum（闭集）")
        .iter()
        .map(|v| v.as_str().unwrap().to_string())
        .collect();
    schema_accels.sort();
    assert_eq!(
        schema_accels, dir_accels,
        "schema 的 accel 枚举必须与后端目录里各后端加速开关的并集逐字相等"
    );
}
