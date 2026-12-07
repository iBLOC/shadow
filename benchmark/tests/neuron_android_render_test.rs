use shadow_benchmark::neuron_android_data::*;
use shadow_benchmark::neuron_android_render::{legacy_report, render_markdown};
use serde_json::Value;

// ===== 夹具 =====

fn measurement() -> Measurement {
    let mut m = Measurement::empty();
    m.ttft_ms_median = Some(1252.0);
    m.tokens_per_s_median = Some(28.281);
    m.completion_tokens_median = Some(64.0);
    m.rss_bytes = Some(534_482_944);
    m.peak_rss_bytes = Some(598_294_528);
    m.vram_bytes = Some(0);
    m.vram_measured = true;
    m.vram_reason = Some("这一格没有 GPU 分配 ⇒ 实测的 0".to_string());
    m.reps.push(serde_json::json!({"i": 0, "tokens_per_s": 28.281}));
    m
}

fn available_cell() -> CellRecord {
    let mut c = CellRecord::new_skeleton(
        "run-1",
        "android",
        "qwen2.5-0.5b-q4_k_m",
        "llm",
        "llamacpp",
        "device=cpu",
        "2026-12-07T10:00:00Z",
    );
    c.channel = Some("mobile-android".into());
    c.matrix_cell_id = Some("android:mobile-android:qwen2.5-0.5b-q4_k_m@llamacpp/device=cpu".into());
    c.availability = Availability::Available;
    c.measurement = Some(measurement());
    c.correctness = Some(Correctness::new("pass", Some("42".into()), "命中期望：42".into()));
    c.accel_effective = Some(true);
    c.weight = Some(WeightArtifact {
        files: vec![WeightFile {
            name: "model.gguf".into(),
            bytes: 718_471_168,
            sha256: "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789".into(),
        }],
        total_bytes: 718_471_168,
        total_sha256: "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789".into(),
        quantization: Some("q4_k_m".into()),
        dtype: None,
        source: None,
        note: None,
    });
    c.build_cell_id();
    c
}

fn unavailable_cell() -> CellRecord {
    let mut c = CellRecord::new_skeleton(
        "run-1",
        "android",
        "minicpm5-2b-q8_0",
        "llm",
        "mnn",
        "device=vulkan",
        "2026-12-07T10:05:00Z",
    );
    c.channel = Some("mobile-android".into());
    c.matrix_cell_id = Some("android:mobile-android:minicpm5-2b-q8_0@mnn/device=vulkan".into());
    c.availability = Availability::Unavailable;
    c.reason_kind = Some("neuron-binary-missing".into());
    c.reason = Some("设备上没有带 MNN 的 neuron 产物".into());
    c.build_cell_id();
    c
}

fn manifest(cells: &[CellRecord]) -> RunManifest {
    let mut m = RunManifest::new(
        "run-1",
        "device",
        "neuron-android-e2e",
        "neuron-android-e2e@1",
        Generation {
            max_tokens: 128,
            temperature: 0.0,
            seed: None,
            reps: 3,
            warmup: 1,
        },
        DeviceInfo {
            serial: "SERIAL".into(),
            model: "SM_F946U".into(),
            codename: "q5q".into(),
            soc: "snapdragon 8 Gen 3".into(),
            android: "15".into(),
            abi: "arm64-v8a".into(),
            power_state: None,
        },
        RepoSource { repo: "C:/shadow".into(), commit: "abc123".into(), dirty: Some(false) },
        RepoSource { repo: "C:/neuron".into(), commit: "def456".into(), dirty: Some(false) },
        MatrixSource {
            path: "benchmark/suites/neuron-android-bench-local.json".into(),
            schema: Some("shadow.neuron-android-matrix/1".into()),
            generated_at: Some("2026-12-07T09:00:00Z".into()),
            total_cells: cells.len(),
            android_cells: cells.len(),
        },
    );
    m.recount(cells);
    m.cell_ids = cells.iter().map(|c| c.cell_id.clone()).collect();
    m.limitations = vec!["这一轮只覆盖 llamacpp 与 candle 两族".to_string()];
    m
}

// ===== 判据：兼容投影必须保得住既有闸（check-neuron-android-report.mjs）的判据 =====

#[test]
fn legacy_projection_keeps_the_shape_the_existing_gate_reads() {
    let cells = vec![available_cell(), unavailable_cell()];
    let m = manifest(&cells);
    let v = legacy_report(&m, &cells);
    let rows = v["rows"].as_array().expect("rows");
    assert_eq!(rows.len(), 2);

    // 行 id 必须用**矩阵格 id**（不带权重件后缀）—— 既有闸拿它跟矩阵逐格对账。
    assert_eq!(rows[0]["id"], "android:mobile-android:qwen2.5-0.5b-q4_k_m@llamacpp/device=cpu");
    assert_eq!(rows[1]["id"], "android:mobile-android:minicpm5-2b-q8_0@mnn/device=vulkan");

    // 可用格：四类读数都得在（既有闸逐条查这些）。
    assert_eq!(rows[0]["availability"]["status"], "available");
    assert!(rows[0]["speed"]["ttft_ms_median"].is_number());
    assert!(rows[0]["speed"]["tokens_per_s_median"].is_number());
    assert!(rows[0]["speed"]["reps"].as_array().map(|a| !a.is_empty()).unwrap_or(false));
    assert!(rows[0]["memory"]["load_rss_bytes"].is_number());
    assert!(rows[0]["memory"]["peak_rss_bytes"].is_number());
    assert!(rows[0]["vram"]["measured"].is_boolean());
    assert!(rows[0]["vram"]["reason"].is_string());
    assert_eq!(rows[0]["correctness"]["verdict"], "pass");
    assert_eq!(rows[0]["accel_effective"], true);

    // 不可用格：**不许**带速度读数（既有闸：记「不可用」却带着速度读数 ⇒ 判红）。
    assert_eq!(rows[1]["availability"]["status"], "unavailable");
    assert!(rows[1]["availability"]["reason"].as_str().map(|s| !s.trim().is_empty()).unwrap_or(false));
    assert!(rows[1]["speed"].is_null());
    assert!(rows[1]["memory"].is_null());
}

#[test]
fn legacy_projection_passes_a_twin_of_the_existing_gate_judgments() {
    // ⚠️ 这一条是**既有闸判据的孪生实现**（不是新判据）—— 逐条抄
    //    scripts/check-neuron-android-report.mjs 的判断，用来在 Rust 侧
    //    先自查一遍 ⇒ ⇒ 兼容投影**不许**把既有闸的判据弄丢。
    let cells = vec![available_cell(), unavailable_cell()];
    let m = manifest(&cells);
    let v = legacy_report(&m, &cells);
    let rows = v["rows"].as_array().unwrap();
    let mut problems: Vec<String> = Vec::new();

    // 行数对得上（矩阵 android 格数 == 报告行数）。
    if rows.len() != m.matrix.android_cells {
        problems.push(format!("行数对不上：矩阵 {} 格，报告 {} 行", m.matrix.android_cells, rows.len()));
    }
    for r in rows {
        let id = r["id"].as_str().unwrap_or("");
        let st = r["availability"]["status"].as_str().unwrap_or("");
        if !["available", "partial", "unavailable"].contains(&st) {
            problems.push(format!("{id}：可用性状态不合法（{st}）"));
            continue;
        }
        if st != "available" && r["availability"]["reason"].as_str().map(|s| s.trim().is_empty()).unwrap_or(true) {
            problems.push(format!("{id}：不是「可用」却没有写原因"));
        }
        if st == "unavailable" {
            if !r["speed"].is_null() {
                problems.push(format!("{id}：记「不可用」却带着速度读数"));
            }
            continue;
        }
        if !r["speed"].is_object() {
            problems.push(format!("{id}：可用但没有速度读数"));
        } else {
            if !r["speed"]["ttft_ms_median"].is_number() {
                problems.push(format!("{id}：TTFT 不是数字"));
            }
            if !r["speed"]["tokens_per_s_median"].is_number() {
                problems.push(format!("{id}：tok/s 不是数字"));
            }
            if r["speed"]["reps"].as_array().map(|a| a.is_empty()).unwrap_or(true) {
                problems.push(format!("{id}：没有重复次数读数"));
            }
        }
        if !r["memory"].is_object() {
            problems.push(format!("{id}：可用但没有内存读数"));
        } else {
            if !r["memory"]["load_rss_bytes"].is_number() {
                problems.push(format!("{id}：常驻内存不是数字"));
            }
            if !r["memory"]["peak_rss_bytes"].is_number() {
                problems.push(format!("{id}：峰值内存不是数字"));
            }
        }
        if !r["vram"].is_object() {
            problems.push(format!("{id}：可用但没有显存栏"));
        } else if !r["vram"]["measured"].as_bool().unwrap_or(false)
            && r["vram"]["reason"].as_str().map(|s| s.trim().is_empty()).unwrap_or(true)
        {
            problems.push(format!("{id}：显存既没实测也没写原因"));
        }
        let verdict = r["correctness"]["verdict"].as_str().unwrap_or("");
        if !["pass", "mismatch", "fail", "error"].contains(&verdict) {
            problems.push(format!("{id}：正确性判定词表不合法（{verdict}）"));
        }
        if r["accel_effective"] == Value::Bool(false)
            && r["accel_fallback_reason"].as_str().map(|s| s.trim().is_empty()).unwrap_or(true)
        {
            problems.push(format!("{id}：标了「加速档不生效」却没写回落原因"));
        }
    }
    assert!(problems.is_empty(), "既有闸判据在兼容投影上破了：{:?}", problems);
}

// ===== 判据：md 必须由结构化数据生成 =====

#[test]
fn markdown_is_rendered_from_the_structured_data() {
    let cells = vec![available_cell(), unavailable_cell()];
    let m = manifest(&cells);
    let md = render_markdown(&m, &cells);

    // 头部必须带着来源（第二个任务的快照要靠这几行定位数据）。
    assert!(md.contains("run-1"));
    assert!(md.contains(&m.schema_version));
    assert!(md.contains("abc123"), "头部必须带 shadow 的 commit");
    assert!(md.contains("def456"), "头部必须带 neuron 的 commit");
    assert!(md.contains("SM_F946U"));

    // 读数必须来自 cells（1252 ms 就在 measurement 里）。
    assert!(md.contains("1252 ms"), "md 必须渲染 cells 里的 TTFT");
    // 不可用格的原因必须出现。
    assert!(md.contains("设备上没有带 MNN 的 neuron 产物"));
    // 权重件身份必须在（cell id 的最后一段）。
    assert!(md.contains("q4_k_m-abcdef012345-718471168"));

    // md 去留结论必须写进报告（用户要的就是这条结论）。
    assert!(md.contains("md 去留结论"));
    assert!(md.contains("唯一事实源"));
}

#[test]
fn markdown_follows_the_data_when_the_data_changes() {
    // ⚠️ md 要是手写的，改数据它就不动 ⇒ ⇒ 这一条钉住「md 由数据派生」。
    let mut cells = vec![available_cell(), unavailable_cell()];
    let m = manifest(&cells);
    let before = render_markdown(&m, &cells);
    cells[1].availability = Availability::Available;
    cells[1].reason = None;
    cells[1].measurement = Some(measurement());
    cells[1].correctness = Some(Correctness::new("mismatch", Some("42".into()), "没命中".into()));
    let m2 = manifest(&cells);
    let after = render_markdown(&m2, &cells);
    assert_ne!(before, after, "改了数据，md 必须跟着变");
    assert!(after.contains("可运行但结果不符"));
}

#[test]
fn legacy_projection_is_idempotent() {
    let cells = vec![available_cell(), unavailable_cell()];
    let m = manifest(&cells);
    let a = legacy_report(&m, &cells);
    let b = legacy_report(&m, &cells);
    assert_eq!(a, b, "同一份结构化数据投影两次必须逐字一致");
}

