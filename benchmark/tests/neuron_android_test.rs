//! neuron × Android 真机矩阵 benchmark 的判据。
//!
//! 四条判据（对应本能力要钉住的东西）：
//!
//! 1. **矩阵 JSON 可解析，且每个 cell 都能被 runner 展开成一条计划**（dry-run 纯函数版本）。
//! 2. **遥测解析**：假 dumpsys gpu / 假 /proc/stat / 假 dumpsys battery ⇒ 期望数值；
//!    **解析不出时返回 None 且不编造数字**。
//! 3. **报告渲染**：构造 AndroidBenchReport ⇒ MD 出现总表、每组合一行、不可用组合也出现
//!    且原因被写出。
//! 4. **正确性判定**：UsableButWrongResult 逻辑 —— **不通过 ≠ Unusable**。

use shadow_benchmark::neuron_android::*;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

fn repo_root() -> PathBuf {
    // tests 运行时的工作目录是 crate 根（benchmark/）。
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .unwrap()
        .to_path_buf()
}

fn matrix_path() -> PathBuf {
    repo_root()
        .join("benchmark")
        .join("suites")
        .join("neuron-android-matrix.json")
}

fn suite_path() -> PathBuf {
    repo_root()
        .join("benchmark")
        .join("suites")
        .join("neuron-android-e2e.json")
}

// ---------------------------------------------------------------------------
// 判据 1：矩阵可解析 + 每个 cell 都能展开成一条计划
// ---------------------------------------------------------------------------

#[test]
fn matrix_parses_and_every_android_cell_expands_into_a_plan() {
    let path = matrix_path();
    if !path.exists() {
        eprintln!("matrix missing, skipping: {}", path.display());
        return;
    }
    let matrix = AndroidMatrix::load(&path).expect("matrix load");
    assert!(
        !matrix.cells.is_empty(),
        "matrix has no cells — the matrix file is the input of this bench"
    );
    assert!(
        !matrix.device.serial.is_empty(),
        "matrix device serial must be recorded (基准机锁定)"
    );

    let plans = plan_cells(&matrix, &PlanOptions::default());
    let android_cells = matrix.cells_for_platform("android").len();
    assert_eq!(
        plans.len(),
        android_cells,
        "每个 Android cell 都必须展开成一条计划（一格一行，缺一行就看不出缺什么）"
    );

    for p in &plans {
        assert!(!p.cell_id.is_empty());
        assert!(!p.backend.is_empty(), "cell {} has no backend", p.cell_id);
        assert!(!p.accel.is_empty(), "cell {} has no accel", p.cell_id);
        assert!(
            p.device_model_dir.contains(&p.model),
            "cell {} 的设备模型目录必须带模型 id",
            p.cell_id
        );
        // 每一格都必须钉住后端与加速档（**不许**只信普通 env）。
        let env: BTreeMap<&str, &str> = p
            .env
            .iter()
            .map(|(k, v)| (k.as_str(), v.as_str()))
            .collect();
        assert!(
            env.contains_key("NEURON_TEST_BACKEND"),
            "cell {} 缺 NEURON_TEST_BACKEND pin",
            p.cell_id
        );
        assert!(
            env.contains_key("NEURON_TEST_ACCEL"),
            "cell {} 缺 NEURON_TEST_ACCEL pin",
            p.cell_id
        );
        // ⚠️ **钉的是「分派目标」** —— 普通格它 == 后端轴上那个 id；但「模型族实现
        //    变体」那一格（Mage-VL：后端轴是 candle、实现是 mage_vl）**不是** ⇒ ⇒ 钉成
        //    candle 会跑到**通用 candle 腿** ⇒ ⇒ 那一格的读数**不是这一格的东西**。
        assert_eq!(
            env["NEURON_TEST_BACKEND"],
            format!("{}={}", p.capability, p.dispatch),
            "cell {} 的后端 pin 必须是 <能力槽>=<分派目标>",
            p.cell_id
        );
        assert_eq!(
            env["NEURON_TEST_ACCEL"],
            format!("{}={}", p.accel_knob, p.accel_value),
            "cell {} 的加速 pin 必须是 <旋钮>=<值>",
            p.cell_id
        );
    }
}

#[test]
fn not_in_channel_cells_are_prechecked_as_unusable() {
    let path = matrix_path();
    if !path.exists() {
        eprintln!("matrix missing, skipping: {}", path.display());
        return;
    }
    let matrix = AndroidMatrix::load(&path).expect("matrix load");
    let plans = plan_cells(&matrix, &PlanOptions::default());
    let blocked: Vec<&CellPlan> = plans.iter().filter(|p| p.blocked()).collect();
    assert!(
        !blocked.is_empty(),
        "矩阵里有 not-in-channel 的格 ⇒ 必须预判成不可用（而不是跑一遍才发现）"
    );
    for p in &blocked {
        let reason = p.precheck.as_ref().expect("precheck reason");
        assert!(
            matches!(
                reason.kind,
                ReasonKind::NotInChannel
                    | ReasonKind::AccelUnavailable
                    | ReasonKind::NotWired
                    | ReasonKind::NotInNeuron
            ),
            "预判类别不对：{:?}",
            reason.kind
        );
        assert!(
            !reason.detail.trim().is_empty(),
            "cell {} 的预判原因不许留白",
            p.cell_id
        );
    }
}

/// ⚠️ **这条判据不能钉「当前矩阵里恰好有一个 not-wired 的格」** —— 那是**当前事实**，
/// 不是**行为**：MNN 那一档在 2026-12-07 接线之后，真实矩阵里就**没有** not-wired 的格了
/// ⇒ ⇒ 判据若钉在「矩阵里必须有」，真相一变它就假红（这一刀实测：36 条判据里红了这一条）。
/// ⇒ ⇒ 改成**两份都判**：
/// ① **合成矩阵**上钉住**行为**（not-wired ⇒ 预判成不可用 ＋ 理由类别单独成类 ＋ 不许写成渠道问题）；
/// ② **真实矩阵**上若还有 not-wired 的格，逐条按同一组规矩再判一遍。
#[test]
fn not_wired_cells_are_prechecked_as_unusable_with_its_own_reason_kind() {
    fn assert_not_wired_rule(p: &CellPlan) {
        let reason = p.precheck.as_ref().expect("precheck reason");
        assert_eq!(
            reason.kind,
            ReasonKind::NotWired,
            "cell {} 的 not-wired 格必须单独成类（不许混进「不在渠道里」）",
            p.cell_id
        );
        assert!(
            !reason.detail.trim().is_empty(),
            "cell {} 的预判原因不许留白",
            p.cell_id
        );
        // ⚠️ **不许把它说成「不在渠道里」** —— 那是另一种病（缺 feature vs 缺接线）。
        assert!(
            !reason.detail.contains("不在渠道里"),
            "cell {} 的 not-wired 原因被写成了渠道问题 ⇒ 真病在 runtime",
            p.cell_id
        );
    }

    // ---- ① 合成矩阵：行为级（不依赖当前矩阵长什么样） ----
    let synth = AndroidMatrix {
        schema: Some("shadow.neuron-android-matrix/1".to_string()),
        generated_at: None,
        generator: None,
        neuron_dir: None,
        device: MatrixDevice::default(),
        models: vec![],
        backends: vec![],
        accel_switches: BTreeMap::new(),
        cells: vec![MatrixCell {
            id: "android:mobile-android:qwen2.5-0.5b@mnn/device=cpu".to_string(),
            platform: "android".to_string(),
            channel: Some("mobile-android".to_string()),
            channel_gpu_backend: None,
            model: "qwen2.5-0.5b".to_string(),
            capability: "llm".to_string(),
            backend: "mnn".to_string(),
            backend_family: None,
            accel: "device=cpu".to_string(),
            accel_kind: None,
            accel_env: None,
            runtime_env: None,
            neuron_engine_impl: None,
            neuron_dispatch: None,
            status: Some("not-wired".to_string()),
            status_reason: Some("neuron 只登记了这个后端位，运行时未接线".to_string()),
            source: SourceList::One(
                "neuron:src/bench/model_matrix.rs@(id: \"mnn\")".to_string(),
            ),
            env: BTreeMap::new(),
        }],
        stats: Default::default(),
    };
    let synth_plans = plan_cells(&synth, &PlanOptions::default());
    let synth_not_wired: Vec<&CellPlan> = synth_plans
        .iter()
        .filter(|p| p.precheck.as_ref().map(|r| r.kind) == Some(ReasonKind::NotWired))
        .collect();
    assert_eq!(
        synth_not_wired.len(),
        1,
        "合成矩阵里那个 not-wired 的格必须被预判成 not-wired 类别（不许当成能跑）"
    );
    for p in &synth_not_wired {
        assert_not_wired_rule(p);
    }

    // ---- ② 真实矩阵：若还有 not-wired 的格，按同一组规矩逐条判 ----
    let path = matrix_path();
    if !path.exists() {
        eprintln!("matrix missing, skipping: {}", path.display());
        return;
    }
    let matrix = AndroidMatrix::load(&path).expect("matrix load");
    let plans = plan_cells(&matrix, &PlanOptions::default());
    for p in plans
        .iter()
        .filter(|p| p.precheck.as_ref().map(|r| r.kind) == Some(ReasonKind::NotWired))
    {
        assert_not_wired_rule(p);
    }
}

#[test]
fn the_pin_targets_the_dispatch_not_the_backend_axis() {
    // ⚠️ **「模型族实现变体」那一格**：后端轴是 `candle`、实现是 `mage_vl`
    //    ⇒ ⇒ 钉的必须是 `llm=mage_vl`（钉成 `llm=candle` ⇒ ⇒ 跑到**通用 candle 腿**
    //    ⇒ ⇒ 那一格的读数**不是这一格的东西** ⇒ ⇒ **假读数**）。
    let cell = |id: &str, model: &str, backend: &str, dispatch: Option<&str>| MatrixCell {
        id: id.to_string(),
        platform: "android".to_string(),
        channel: Some("mobile-android".to_string()),
        channel_gpu_backend: None,
        model: model.to_string(),
        capability: "llm".to_string(),
        backend: backend.to_string(),
        backend_family: None,
        accel: "device=cpu".to_string(),
        accel_kind: None,
        accel_env: None,
        runtime_env: None,
        neuron_engine_impl: None,
        neuron_dispatch: dispatch.map(|s| s.to_string()),
        status: None,
        status_reason: None,
        source: SourceList::One("neuron:src/models/supported.rs@(id: \"x\")".to_string()),
        env: BTreeMap::new(),
    };
    let synth = AndroidMatrix {
        schema: Some("shadow.neuron-android-matrix/1".to_string()),
        generated_at: None,
        generator: None,
        neuron_dir: None,
        device: MatrixDevice::default(),
        models: vec![],
        backends: vec![],
        accel_switches: BTreeMap::new(),
        cells: vec![
            cell(
                "android:mobile-android:microsoft/Mage-VL@candle/device=cpu",
                "microsoft/Mage-VL",
                "candle",
                Some("mage_vl"),
            ),
            cell(
                "android:mobile-android:qwen3-0.6b@candle/device=cpu",
                "qwen3-0.6b",
                "candle",
                None,
            ),
        ],
        stats: Default::default(),
    };
    let plans = plan_cells(&synth, &PlanOptions::default());
    let variant = plans
        .iter()
        .find(|p| p.model == "microsoft/Mage-VL")
        .expect("变体那一格必须在计划里");
    assert_eq!(variant.backend, "candle", "后端轴上仍然是 candle");
    assert_eq!(variant.dispatch, "mage_vl", "分派目标是那一支实现");
    assert!(
        variant
            .env
            .iter()
            .any(|(k, v)| k == "NEURON_TEST_BACKEND" && v == "llm=mage_vl"),
        "变体那一格必须钉 llm=mage_vl（钉成 llm=candle ⇒ ⇒ 跑到通用腿 ⇒ ⇒ 假读数）：{:?}",
        variant.env
    );
    // 普通格：没有分派目标 ⇒ ⇒ 钉的就是后端轴上那个 id。
    let plain = plans
        .iter()
        .find(|p| p.model == "qwen3-0.6b")
        .expect("普通那一格必须在计划里");
    assert_eq!(plain.dispatch, plain.backend);
    assert!(
        plain
            .env
            .iter()
            .any(|(k, v)| k == "NEURON_TEST_BACKEND" && v == "llm=candle"),
        "普通格照旧钉后端轴上那个 id：{:?}",
        plain.env
    );
}

#[test]
fn only_filter_narrows_the_plan() {
    let path = matrix_path();
    if !path.exists() {
        eprintln!("matrix missing, skipping: {}", path.display());
        return;
    }
    let matrix = AndroidMatrix::load(&path).expect("matrix load");
    let opts = PlanOptions {
        only: vec!["qwen2.5-0.5b".to_string()],
        ..PlanOptions::default()
    };
    let plans = plan_cells(&matrix, &opts);
    assert!(!plans.is_empty(), "--only 过滤后不该为空");
    for p in &plans {
        assert!(
            p.cell_id.contains("qwen2.5-0.5b") || p.model.contains("qwen2.5-0.5b"),
            "--only 过滤漏了：{}",
            p.cell_id
        );
    }
}

// ---------------------------------------------------------------------------
// 判据 2：遥测解析（假输入 ⇒ 期望数值；解析不出 ⇒ None，不编造）
// ---------------------------------------------------------------------------

#[test]
fn proc_stat_parses_and_cpu_busy_is_computed_from_two_snapshots() {
    let a = parse_proc_stat("cpu  20371888 1958342 27371869 845393039 0 0 0 0\ncpu0 1 2 3\n");
    assert_eq!(
        a,
        Some(CpuTimes {
            user: 20371888,
            nice: 1958342,
            system: 27371869,
            idle: 845393039,
            iowait: 0,
            irq: 0,
            softirq: 0,
            steal: 0,
        })
    );
    let b = parse_proc_stat("cpu  20371888 1958342 27371869 855393039 0 0 0 0\n");
    let busy = cpu_busy_percent(&a.unwrap(), &b.unwrap()).expect("busy percent");
    // 总共涨了 10000000 tick，其中 idle 涨了 10000000 ⇒ 忙碌 0%。
    assert!(busy.abs() < 1e-9, "busy={busy}");
    // 不可比的快照（tick 回退）⇒ None，不编造。
    assert!(cpu_busy_percent(&b.unwrap(), &a.unwrap()).is_none());
}

#[test]
fn proc_stat_unparsable_returns_none() {
    assert!(parse_proc_stat("").is_none());
    assert!(parse_proc_stat("not a cpu line").is_none());
    assert!(parse_proc_stat("cpu  1 2 three").is_none());
}

#[test]
fn dumpsys_gpu_memory_is_read_from_the_per_proc_line() {
    let raw = "Memory snapshot for GPU 0:\nGlobal total: 453652480\nProc 12345 total: 238071808\n";
    let (global, proc_bytes) = parse_gpu_mem(raw, Some(12345));
    assert_eq!(global, Some(453652480));
    assert_eq!(proc_bytes, Some(238071808));
    // 进程不在列表里 ⇒ 显存那一项是 None（**实测的 0 由调用方表达，不是这里编**）。
    let (g2, p2) = parse_gpu_mem("Memory snapshot for GPU 0:\nGlobal total: 100\n", Some(12345));
    assert_eq!(g2, Some(100));
    assert_eq!(p2, None);
    assert!(parse_gpu_mem("", Some(1)).0.is_none());
}

#[test]
fn dumpsys_gpu_memory_never_borrows_another_process_number() {
    // ⚠️ **真机撞出来的**：快照里有几十个别的进程 ⇒ ⇒ 「取最后一行 Proc」会把
    // **别人的显存**算到 neuron 头上（实测读出 43 MB，实际那一格压根没占 GPU）。
    let raw = "Memory snapshot for GPU 0:\nGlobal total: 429973504\n\
               Proc 1786 total: 228216832\n\
               Proc 2838 total: 67608576\n\
               Proc 4487 total: 43044864\n";
    // 自己不在列表里 ⇒ None（**不是** 43044864）。
    let (_g, p) = parse_gpu_mem(raw, Some(9944));
    assert_eq!(p, None, "别人的显存不许被算到自己头上");
    // 自己在列表里 ⇒ 取自己那一行（**不是**最后一行）。
    let (_g2, p2) = parse_gpu_mem(raw, Some(2838));
    assert_eq!(p2, Some(67608576));
    // pid 未知 ⇒ 不猜（None）。
    let (_g3, p3) = parse_gpu_mem(raw, None);
    assert_eq!(p3, None);
}

#[test]
fn dumpsys_battery_fields_are_parsed() {
    let raw = "  AC powered: false\n  USB powered: true\n  status: 4\n  level: 79\n  voltage: 4255\n  temperature: 312\n";
    let b = parse_battery(raw);
    assert_eq!(b.level_percent, Some(79));
    assert_eq!(b.voltage_mv, Some(4255));
    assert_eq!(b.temperature_deci_c, Some(312));
    assert_eq!(b.status, Some(4));
    assert_eq!(b.ac_powered, Some(false));
    assert_eq!(b.usb_powered, Some(true));
    // 缺字段 ⇒ None（不编）。
    let empty = parse_battery("");
    assert_eq!(empty.level_percent, None);
    assert_eq!(empty.voltage_mv, None);
}

#[test]
fn gpu_busy_percent_and_thermal_and_proc_status_are_parsed() {
    assert_eq!(parse_gpu_busy_percent("0 %"), Some(0.0));
    assert_eq!(parse_gpu_busy_percent("37 %"), Some(37.0));
    assert_eq!(parse_gpu_busy_percent(""), None);
    assert_eq!(parse_gpu_busy_percent("not-a-number"), None);

    assert_eq!(parse_thermal_mc("36800"), Some(36800));
    assert_eq!(parse_thermal_mc(""), None);

    let (rss, hwm) =
        parse_proc_status_mem("Name:\tneuron_server\nVmRSS:\t   5832 kB\nVmHWM:\t  20308 kB\n");
    assert_eq!(rss, Some(5832));
    assert_eq!(hwm, Some(20308));
    assert_eq!(parse_proc_status_mem(""), (None, None));
}

#[test]
fn other_process_load_parses_the_real_dumpsys_cpuinfo_line() {
    // ⚠️ **真机实测的行格式**：斜杠分隔 PID/进程名，进程名后面还跟着冒号。
    let raw = concat!(
        "Load: 1.98 / 2.17 / 1.93\n",
        "CPU usage from 590848ms to 290759ms ago (2026-12-07 09:06:48.161 to 2026-12-07 09:11:48.250):\n",
        "  115% 29495/neuron_server: 35% user + 79% kernel / faults: 150650630 minor\n",
        "  10% 4645/com.qiyi.video.pad: 3.2% user + 7.6% kernel / faults: 2789 minor 63 major\n",
    );
    let loads = parse_other_process_load(raw);
    assert_eq!(loads.len(), 2, "两行进程负载都该解析出来：{loads:?}");
    assert_eq!(loads[0].name, "neuron_server");
    assert_eq!(loads[0].cpu_pct, 115.0);
    assert_eq!(loads[1].name, "com.qiyi.video.pad");
    assert_eq!(loads[1].cpu_pct, 10.0);
    // 表头不能被当成进程。
    assert!(loads.iter().all(|l| !l.name.starts_with("Load")));
}

#[test]
fn thermal_zone_ignores_invalid_negative_zones() {
    // ⚠️ 真机上有些热区读出负值（没接热敏电阻）⇒ ⇒ 不能让它们带偏「最高」。
    let raw = "55500\n59800\n-273000\n60600\n27000\n";
    assert_eq!(parse_thermal_mc(raw), Some(60600));
    // 全是无效读数 ⇒ None（不编）。
    assert_eq!(parse_thermal_mc("-273000\n0\n"), None);
}

#[test]
fn current_now_unreadable_yields_none_not_a_guess() {
    // 本机 fuel-gauge 没有 current_now ⇒ 功耗那一栏必须写「未测到」。
    assert_eq!(parse_current_ua(""), None);
    assert_eq!(parse_current_ua("cat: ... No such file"), None);
    assert_eq!(parse_current_ua("123456"), Some(123456));
}

// ---------------------------------------------------------------------------
// 判据 3：报告渲染
// ---------------------------------------------------------------------------

fn sample_report() -> AndroidBenchReport {
    let mut report = AndroidBenchReport::new("device", "neuron-android-e2e");
    report.device = DeviceInfo {
        serial: "adb-test".to_string(),
        model: "SM-F946U".to_string(),
        codename: "q5q".to_string(),
        soc: "Qualcomm SM8550".to_string(),
        android: "15".to_string(),
        abi: "arm64-v8a".to_string(),
        accel_libraries: vec!["libSNPE.so".to_string()],
        notes: vec!["设备备注".to_string()],
    };
    report.host = HostInfo {
        model_root: "C:/models".to_string(),
        adb_path: "adb.exe".to_string(),
        device_work_dir: "/data/local/tmp/neuron-bench".to_string(),
        device_neuron_bin: "neuron_server".to_string(),
        resolved_serial: "adb-test (2)._adb-tls-connect._tcp".to_string(),
    };
    report.protocol = Protocol {
        correctness_prompt: "只回答一个数字，不要解释：17 + 25 等于几？".to_string(),
        correctness_expect: "42".to_string(),
        throughput_prompt: "请用中文写一段大约 150 字的话，介绍大语言模型是什么。".to_string(),
        max_tokens: 64,
        temperature: 0.0,
        warmup: 1,
        reps: 3,
        ttft_definition: "请求发出 → 第一个内容 token".to_string(),
        throughput_definition: "权威 completion_tokens ÷ 解码时长".to_string(),
        memory_definition: "VmRSS / VmHWM".to_string(),
        vram_definition: "dumpsys gpu per-proc".to_string(),
        power_definition: "未测到".to_string(),
        correctness_definition: "输出含期望串".to_string(),
    };
    report.cells = vec![
        CellResult {
            cell_id: "android:mobile-android:qwen2.5-0.5b@candle/device=cpu".to_string(),
            model: "qwen2.5-0.5b".to_string(),
            capability: "llm".to_string(),
            backend: "candle".to_string(),
            accel: "device=cpu".to_string(),
            accel_env: Some("NEURON_DEVICE=cpu".to_string()),
            outcome: CellOutcome::Usable,
            reason: None,
            matrix_status: Some("needs-device-weights".to_string()),
            matrix_status_reason: None,
            accel_effective: Some(true),
            accel_fallback_reason: None,
            pin_readback: None,
            samples: vec![Sample {
                task_id: "llm-throughput-chinese".to_string(),
                ttft_ms: Some(120),
                decode_ms: Some(800),
                total_ms: 920,
                completion_tokens: Some(48),
                tokens_per_s: Some(60.0),
                tokens_per_s_window: Some("decode".to_string()),
                ok: true,
                error: None,
                answer: Some("大语言模型……".to_string()),
            }],
            correctness: Some(Correctness {
                verdict: CorrectnessVerdict::Pass,
                detail: "命中期望：42".to_string(),
                expect_contains: Some("42".to_string()),
                text: Some("42".to_string()),
            }),
            telemetry: None,
            baseline_telemetry: None,
            load_telemetry: None,
            weight: None,
            evidence_refs: Vec::new(),
            notes: vec![],
        },
        CellResult {
            cell_id: "android:mobile-android:qwen2.5-0.5b@candle/device=vulkan".to_string(),
            model: "qwen2.5-0.5b".to_string(),
            capability: "llm".to_string(),
            backend: "candle".to_string(),
            accel: "device=vulkan".to_string(),
            accel_env: Some("NEURON_DEVICE=vulkan".to_string()),
            outcome: CellOutcome::Partial,
            reason: Some(Reason {
                kind: ReasonKind::AccelFellBack,
                detail: "加速档不成立（回落 CPU）".to_string(),
            }),
            matrix_status: None,
            matrix_status_reason: None,
            accel_effective: Some(false),
            accel_fallback_reason: Some(
                "neuron/src/llm/candle_runtime.rs:548 —— DeviceSelection::Vulkan => Ok(Device::Cpu)"
                    .to_string(),
            ),
            pin_readback: None,
            samples: vec![],
            correctness: None,
            telemetry: None,
            baseline_telemetry: None,
            load_telemetry: None,
            weight: None,
            evidence_refs: Vec::new(),
            notes: vec![],
        },
        CellResult {
            cell_id: "android:mobile-android:minicpm5-1b@litert/device=cpu".to_string(),
            model: "minicpm5-1b".to_string(),
            capability: "llm".to_string(),
            backend: "litert".to_string(),
            accel: "device=cpu".to_string(),
            accel_env: Some("NEURON_DEVICE=cpu".to_string()),
            outcome: CellOutcome::Unusable,
            reason: Some(Reason {
                kind: ReasonKind::NotInChannel,
                detail: "渠道带不了这个后端".to_string(),
            }),
            matrix_status: Some("not-in-channel".to_string()),
            matrix_status_reason: None,
            accel_effective: None,
            accel_fallback_reason: None,
            pin_readback: None,
            samples: vec![],
            correctness: None,
            telemetry: None,
            baseline_telemetry: None,
            load_telemetry: None,
            weight: None,
            evidence_refs: Vec::new(),
            notes: vec![],
        },
    ];
    report.finalize();
    report
}

#[test]
fn markdown_has_eight_sections_in_fixed_order() {
    let md = sample_report().render_markdown();
    let mut last = 0usize;
    for heading in MD_SECTION_HEADINGS {
        let idx = md
            .find(heading)
            .unwrap_or_else(|| panic!("MD 缺少段落：{heading}"));
        assert!(idx > last, "段落顺序不对：{heading} 出现在更早的位置");
        last = idx;
    }
    assert_eq!(MD_SECTION_HEADINGS.len(), 8);
}

#[test]
fn markdown_total_table_has_one_row_per_combination() {
    let report = sample_report();
    let md = report.render_markdown();
    let total_section = md
        .split("## 3. 总表")
        .nth(1)
        .expect("总表段")
        .split("## 4.")
        .next()
        .expect("总表段正文");
    for c in &report.cells {
        assert!(
            total_section.contains(&c.model),
            "总表少了这一行：{}",
            c.cell_id
        );
    }
}

#[test]
fn markdown_lists_unavailable_combinations_with_their_reason() {
    let md = sample_report().render_markdown();
    let unavailable = md
        .split("## 7. 不可用清单")
        .nth(1)
        .expect("不可用清单段")
        .split("## 8.")
        .next()
        .expect("不可用清单正文");
    // 不可用的组合**照样占一行**，且原因被写出来。
    assert!(
        unavailable.contains("minicpm5-1b"),
        "不可用清单少了这一组合：minicpm5-1b"
    );
    assert!(
        unavailable.contains("渠道带不了这个后端"),
        "不可用清单必须写出原因"
    );
    assert!(
        unavailable.contains("qwen2.5-0.5b"),
        "「部分可用」的组合也必须出现在清单里（加速档不成立 ≠ 完全不可用）"
    );
}

#[test]
fn markdown_backend_and_accel_sections_aggregate() {
    let md = sample_report().render_markdown();
    let backend = md
        .split("## 4. 后端横向对比")
        .nth(1)
        .expect("后端段")
        .split("## 5.")
        .next()
        .expect("后端段正文");
    assert!(backend.contains("candle"), "后端对比里必须有 candle");
    assert!(backend.contains("litert"), "后端对比里必须有 litert（哪怕 0 可用）");

    let accel = md
        .split("## 5. 加速开关横向对比")
        .nth(1)
        .expect("加速段")
        .split("## 6.")
        .next()
        .expect("加速段正文");
    assert!(accel.contains("device=cpu"), "加速对比里必须有 device=cpu");
    assert!(
        accel.contains("device=vulkan"),
        "加速对比里必须有 device=vulkan"
    );
}

#[test]
fn summary_counts_every_outcome_kind() {
    let report = sample_report();
    assert_eq!(report.summary.total_cells, 3);
    assert_eq!(report.summary.usable, 1);
    assert_eq!(report.summary.partial, 1);
    assert_eq!(report.summary.unusable, 1);
    assert_eq!(report.summary.not_measured, 0);
    assert_eq!(report.summary.usable_but_wrong, 0);
}

// ---------------------------------------------------------------------------
// 判据 4：正确性判定（不通过 ≠ 不可用）
// ---------------------------------------------------------------------------

#[test]
fn correctness_pass_when_output_contains_expectation() {
    let c = judge_correctness(Some("42"), Some("42"), false);
    assert_eq!(c.verdict, CorrectnessVerdict::Pass);
    assert!(c.detail.contains("42"));
}

#[test]
fn correctness_mismatch_is_not_an_error() {
    let c = judge_correctness(Some("答案是 43"), Some("42"), false);
    assert_eq!(c.verdict, CorrectnessVerdict::Mismatch);
    assert_ne!(c.verdict, CorrectnessVerdict::Error);
}

#[test]
fn correctness_fail_when_output_is_empty() {
    let c = judge_correctness(Some("   "), Some("42"), false);
    assert_eq!(c.verdict, CorrectnessVerdict::Fail);
    assert!(c.detail.contains("没有内容"));
}

#[test]
fn correctness_error_only_when_request_failed() {
    let c = judge_correctness(None, Some("42"), true);
    assert_eq!(c.verdict, CorrectnessVerdict::Error);
}

// ---------------------------------------------------------------------------
// 判据 5：pin 读回 / 回落表 / 序列号解析（与 Node 执行器同口径）
// ---------------------------------------------------------------------------

#[test]
fn pin_agreement_detects_backend_and_accel_mismatch() {
    let mut pin = PinReadback::default();
    pin.backend_pins.insert("llm".to_string(), "candle".to_string());
    pin.accel_pins.insert("device".to_string(), "cpu".to_string());
    assert!(pin_agrees(Some(&pin), "llm", "candle", "device", "cpu").agrees);

    let bad = pin_agrees(Some(&pin), "llm", "mistralrs", "device", "cpu");
    assert!(!bad.agrees);
    assert!(bad.why.unwrap().contains("mistralrs"));

    let bad2 = pin_agrees(Some(&pin), "llm", "candle", "dtype", "bf16");
    assert!(!bad2.agrees);

    let none = pin_agrees(None, "llm", "candle", "device", "cpu");
    assert!(!none.agrees);
    assert!(none.why.unwrap().contains("读回失败"));
}

#[test]
fn accel_fallback_table_marks_candle_vulkan_as_falling_back_to_cpu() {
    let why = accel_fallback("candle", "device=vulkan").expect("candle@vulkan must be in the table");
    assert!(
        why.contains("candle_runtime.rs"),
        "回落说明必须钉在源码坐标上：{why}"
    );
    // 其它组合不在回落表里（不编造回落）。
    assert!(accel_fallback("candle", "device=cpu").is_none());
    assert!(accel_fallback("mistralrs", "device=vulkan").is_none());
}

#[test]
fn accel_fallback_table_marks_mnn_tiers_that_have_no_backend_in_the_product() {
    // ⚠️ 这一族是 2026-12-08 真机撞出来的：MNN 的 Vulkan/OpenCL/NPU 三档
    //    **在产物里都没有那个后端** ⇒ ⇒ 「请求跑通了」不等于「那一档生效」。
    for (accel, must_contain) in [
        ("mnn-device=opencl", "MNN_OPENCL:BOOL=OFF"),
        ("mnn-device=npu", "MNN_NNAPI:BOOL=OFF"),
    ] {
        let why = accel_fallback("mnn", accel)
            .unwrap_or_else(|| panic!("mnn@{accel} 必须在回落表里（漏了就是假绿）"));
        assert!(why.contains(must_contain), "回落说明要钉住证据：{accel} ⇒ {why}");
    }
    // ⚠️ **CPU 档是真档** ⇒ ⇒ 不许进回落表（进了就是「编造回落」）。
    assert!(accel_fallback("mnn", "mnn-device=cpu").is_none());
}

#[test]
fn mnn_vulkan_tier_is_no_longer_in_the_fallback_table() {
    // ✅ 2026-12-08：MNN 的 Vulkan 后端真的进了产物（链接期逐 TU 强拉自注册 TU ＋
    //    buffer 变体）⇒ ⇒ 这一档**不再回落 CPU** ⇒ ⇒ 它**不许**再被这张回落表标成
    //    「回落 CPU」（留着就是一句假话 ⇒ ⇒ 那格的结论由正确性判定给）。
    assert!(accel_fallback("mnn", "mnn-device=vulkan").is_none());
}

#[test]
fn speed_window_follows_whether_the_backend_streams() {
    // ⚠️ **流式** ⇒ ⇒ tok/s 走解码窗口（首个 token → 末个 token）。
    let (tps, window) = speed_reading(true, Some(64), Some(2000), 2500);
    assert_eq!(window, "decode");
    assert!((tps.expect("tok/s") - 32.0).abs() < 1e-6, "{tps:?}");
    // ⚠️ **不流式**（整块到达）⇒ ⇒ 解码窗口不存在 ⇒ ⇒ 走**整段**窗口 ⇒ ⇒
    //    两个窗口的数字**不可直接并排比** ⇒ ⇒ 口径必须落在数据里。
    let (tps2, window2) = speed_reading(false, Some(64), None, 2500);
    assert_eq!(window2, "end-to-end");
    assert!((tps2.expect("tok/s") - 25.6).abs() < 1e-6, "{tps2:?}");
    // 整段耗时为 0 ⇒ ⇒ 不许编出无穷大 ⇒ ⇒ 落 None。
    let (tps3, window3) = speed_reading(false, Some(64), None, 0);
    assert_eq!(window3, "end-to-end");
    assert!(tps3.is_none());
}

#[test]
fn mdns_serial_with_spaces_is_parsed_whole() {
    // 这台机走 WiFi adb，序列号带空格 ⇒ 不能按空白切。
    let line = "adb-RFCW70FK31W-0kuJYy (2)._adb-tls-connect._tcp        device product:q5q model:SM_F946U device:q5q transport_id:1";
    assert_eq!(
        parse_adb_device_serial(line).as_deref(),
        Some("adb-RFCW70FK31W-0kuJYy (2)._adb-tls-connect._tcp")
    );
    let out = format!("List of devices attached\n{line}\n");
    assert_eq!(
        parse_adb_devices(&out),
        vec!["adb-RFCW70FK31W-0kuJYy (2)._adb-tls-connect._tcp".to_string()]
    );
}

#[test]
fn serial_falls_back_to_model_match_when_matrix_serial_is_absent() {
    let out = "List of devices attached\nadb-RFCW70FK31W-0kuJYy (2)._adb-tls-connect._tcp        device product:q5q model:SM_F946U device:q5q transport_id:1\n".to_string();
    let serial = resolve_serial(
        None,
        "adb-RFCW70FK31W-0kuJYy._adb-tls-connect._tcp",
        "SM-F946U",
        "q5q",
        &out,
    );
    assert_eq!(
        serial, "adb-RFCW70FK31W-0kuJYy (2)._adb-tls-connect._tcp",
        "矩阵里的序列号不在线时必须按机型回退匹配"
    );
}

#[test]
fn explicit_serial_wins() {
    let out =
        "List of devices attached\nadb-X device product:q5q model:SM_F946U device:q5q\n".to_string();
    let serial = resolve_serial(Some("adb-explicit"), "adb-matrix", "SM-F946U", "q5q", &out);
    assert_eq!(serial, "adb-explicit");
}

// ---------------------------------------------------------------------------
// 判据 6：套件与 SSE 解析
// ---------------------------------------------------------------------------

#[test]
fn suite_tasks_parse_with_capability_and_expect() {
    let path = suite_path();
    let raw = std::fs::read_to_string(&path).expect("suite read");
    let tasks = tasks_from_suite_json(&raw).expect("suite tasks");
    assert!(!tasks.is_empty());
    assert!(
        tasks.iter().all(|t| t.capability == "llm"),
        "e2e 套件只覆盖 llm 能力"
    );
    assert!(
        tasks.iter().any(|t| t.expect_contains.as_deref() == Some("42")),
        "正确性任务必须与 Node 执行器同口径（17 + 25 ⇒ 42）"
    );
    assert!(
        tasks.iter().any(|t| t.kind.as_deref() == Some("throughput")),
        "必须有吞吐任务（长输出那条）"
    );
    assert!(
        tasks.iter().any(|t| t.expect_contains.as_deref() == Some("391")),
        "必须有 llm-arithmetic（exact-match 391）"
    );
    assert!(
        tasks.iter().any(|t| t.expect_contains.as_deref() == Some("PONG")),
        "必须有 llm-pong（exact-match PONG）"
    );
}

#[test]
fn sse_delta_is_extracted_from_neuron_chunks() {
    let line = "data: {\"id\":\"chatcmpl-stream\",\"object\":\"chat.completion.chunk\",\"choices\":[{\"index\":0,\"delta\":{\"content\":\"1\"}}]}";
    assert_eq!(parse_sse_delta(line).as_deref(), Some("1"));
    assert_eq!(parse_sse_delta("data: [DONE]"), None);
    assert_eq!(parse_sse_delta("event: ping"), None);
    assert_eq!(parse_sse_delta(""), None);
    // 思考块（reasoning_content）也算内容。
    let think = "data: {\"choices\":[{\"delta\":{\"reasoning_content\":\"想\"}}]}";
    assert_eq!(parse_sse_delta(think).as_deref(), Some("想"));
}

#[test]
fn completion_tokens_come_from_the_non_stream_usage() {
    let raw = "{\"choices\":[{\"index\":0,\"message\":{\"role\":\"assistant\",\"content\":\"42\"},\"finish_reason\":\"stop\"}],\"usage\":{\"completion_tokens\":7,\"prompt_tokens\":5,\"total_tokens\":12}}";
    assert_eq!(parse_completion_tokens(raw), Some(7));
    assert_eq!(parse_chat_content(raw).as_deref(), Some("42"));
    // 没有 usage ⇒ None（不编）。
    assert_eq!(parse_completion_tokens("{\"choices\":[]}"), None);
}

#[test]
fn tokens_per_second_uses_authoritative_tokens_over_decode_time() {
    assert_eq!(tokens_per_second(Some(60), Some(1000)), Some(60.0));
    assert_eq!(tokens_per_second(Some(60), Some(0)), None);
    assert_eq!(tokens_per_second(None, Some(1000)), None);
}

#[test]
fn host_model_candidates_handle_slashed_model_ids() {
    let c = host_model_candidates(Path::new("/root/models"), "llm", "Qwen/Qwen3-0.6B", "candle");
    assert_eq!(c[0], PathBuf::from("/root/models/llm/Qwen/Qwen3-0.6B"));
    assert_eq!(c[1], PathBuf::from("/root/models/candle/Qwen/Qwen3-0.6B"));
}

// ---------------------------------------------------------------------------
// 判据：热区采集口径（真机踩过的两次坑都必须钉住）
// ---------------------------------------------------------------------------

#[test]
fn thermal_read_keeps_partial_results_when_some_zones_fail() {
    // 真机事实：95 个 zone 里 7 个读不了（cat 报 Invalid argument ⇒ 退出码非 0）
    // ⇒ ⇒ 旧写法（按退出码把 stdout 整段丢掉）会把**已经读到的读数**一起扔掉
    // ⇒ ⇒ 温度变成「未测到」，而设备其实读得到。
    let stdout = "43600\n45500\n-273000\n0\n45900\n";
    let (max, note) = summarize_thermal(stdout, 7);
    assert_eq!(max, Some(45900), "最高热区应取**读得到**的 zone 里的最大值");
    let note = note.expect("有 zone 读失败 ⇒ 必须写说明（不许悄悄少报）");
    assert!(note.contains("7"), "说明里要写清失败了几个：{note}");
    assert!(note.contains("读不了"), "说明里要点明读失败：{note}");
}

#[test]
fn thermal_read_reports_unmeasured_instead_of_inventing_a_number() {
    let (max, note) = summarize_thermal("", 95);
    assert_eq!(max, None, "读不到就是读不到，不许编");
    assert!(
        note.unwrap().contains("未测到"),
        "读不到必须写「未测到 + 原因」"
    );
}

#[test]
fn shell_capture_keeps_stdout_even_when_exit_code_is_not_zero() {
    // 「一批文件里有一部分读不了」的命令（cat thermal_zone*/temp）退出码非 0，
    // 但 stdout 里的读数是真的 ⇒ ⇒ capture 那一档必须把 stdout 留下。
    let cap = ShellCapture {
        stdout: "44000\n".to_string(),
        stderr: "cat: x: Invalid argument\n".to_string(),
        exit_code: Some(1),
    };
    assert!(!cap.ok(), "退出码非 0 要如实体现");
    assert_eq!(cap.stderr_line_count(), 1);
    assert_eq!(cap.stdout, "44000\n", "stdout 必须留着，不能因为退出码被扔掉");
}

#[test]
fn noise_section_reports_device_cpu_busy_from_proc_stat() {
    // ⚠️ 设备整体 CPU 忙碌率是「跑前/跑后两次 `/proc/stat` 之差」
    // ⇒ ⇒ 第 6 段（噪声与基线）必须报**设备的**读数，且读不到时写「没测到」。
    let mut report = sample_report();
    let tel = DeviceTelemetry {
        cpu_busy_percent: Some(42.5),
        ..Default::default()
    };
    report.cells[0].telemetry = Some(tel);
    let md = report.render_markdown();
    assert!(
        md.contains("设备整体 CPU 忙碌率"),
        "第 6 段要报设备整体 CPU 忙碌率"
    );
    assert!(md.contains("42.5%"), "要写真读数，不许留白：{md}");

    // 没采到 ⇒ 写「没测到」，不许把上一格的数搬过来。
    let mut report2 = sample_report();
    report2.cells[0].telemetry = Some(DeviceTelemetry::default());
    let md2 = report2.render_markdown();
    assert!(
        md2.contains("没测到设备整体 CPU 忙碌率"),
        "读不到就要写没测到：{md2}"
    );
}

// ---------------------------------------------------------------------------

// 判据 5：跨档一致性（加速档的输出必须与 CPU 基准档逐字一致）

// ---------------------------------------------------------------------------


use shadow_benchmark::neuron_android_data::{WeightArtifact, WeightFile};
use shadow_benchmark::neuron_android_parity::{
    apply_cross_tier_parity, judge_cross_tier_parity, normalize_answer, CrossTierParity,
};

/// 造一格（只填跨档判据要看的那些字段）。
fn parity_cell(accel_value: &str, text: &str, sha: &str) -> CellResult {
    CellResult {
        cell_id: format!("android:mobile-android:qwen2.5-1.5b@mnn/mnn-device={accel_value}"),
        model: "qwen2.5-1.5b".to_string(),
        capability: "llm".to_string(),
        backend: "mnn".to_string(),
        accel: format!("mnn-device={accel_value}"),
        accel_env: None,
        outcome: CellOutcome::Usable,
        reason: None,
        matrix_status: None,
        matrix_status_reason: None,
        accel_effective: Some(true),
        accel_fallback_reason: None,
        pin_readback: None,
        samples: Vec::new(),
        correctness: Some(Correctness {
            verdict: CorrectnessVerdict::Pass,
            detail: "命中期望：42".to_string(),
            expect_contains: Some("42".to_string()),
            text: Some(text.to_string()),
        }),
        telemetry: None,
        baseline_telemetry: None,
        load_telemetry: None,
        notes: Vec::new(),
        weight: Some(WeightArtifact {
            files: vec![WeightFile {
                name: "llm.mnn.weight".to_string(),
                bytes: 820_955_378,
                sha256: sha.to_string(),
            }],
            total_bytes: 820_955_378,
            total_sha256: sha.to_string(),
            quantization: Some("int4".to_string()),
            dtype: None,
            source: None,
            note: None,
        }),
        evidence_refs: Vec::new(),
    }
}

#[test]
fn cross_tier_parity_flags_a_divergent_accel_tier_as_wrong_result() {
    let mut cells = vec![
        parity_cell("cpu", "42", "aaaaaaaaaaaa"),
        parity_cell("vulkan", "43", "aaaaaaaaaaaa"),
    ];
    let verdicts = judge_cross_tier_parity(&cells);
    assert_eq!(verdicts[0].parity, CrossTierParity::Reference, "CPU 档是基准档");
    assert_eq!(
        verdicts[1].parity,
        CrossTierParity::Divergent,
        "加速档输出与 CPU 基准档不同 ⇒ 必须判成分歧：{:?}",
        verdicts[1].detail
    );
    apply_cross_tier_parity(&mut cells, &verdicts);
    assert_eq!(
        cells[1].outcome,
        CellOutcome::UsableButWrongResult,
        "加速档算错却报「可用」＝假绿 ⇒ 必须落成「可用但结果不对」"
    );
    assert_eq!(
        cells[1].reason.as_ref().map(|r| r.kind),
        Some(ReasonKind::CrossTierMismatch),
        "原因类别要是跨档分歧"
    );
    assert_eq!(
        cells[1].correctness.as_ref().map(|c| c.verdict),
        Some(CorrectnessVerdict::Mismatch),
        "正确性那一栏也要跟着改成「不符」"
    );
    assert_eq!(cells[0].outcome, CellOutcome::Usable, "基准档不动");
}

#[test]
fn cross_tier_parity_keeps_a_matching_accel_tier_usable() {
    let mut cells = vec![
        parity_cell("cpu", "42", "aaaaaaaaaaaa"),
        parity_cell("vulkan", "42", "aaaaaaaaaaaa"),
    ];
    let verdicts = judge_cross_tier_parity(&cells);
    assert_eq!(verdicts[1].parity, CrossTierParity::Consistent);
    apply_cross_tier_parity(&mut cells, &verdicts);
    assert_eq!(cells[1].outcome, CellOutcome::Usable, "逐字一致 ⇒ 还是可用");
    assert!(
        cells[1].notes.iter().any(|n| n.contains("逐字一致")),
        "一致的格子也要留下「跨档一致性：已判定」的痕迹：{:?}",
        cells[1].notes
    );
}

#[test]
fn cross_tier_parity_does_not_compare_different_weight_artifacts() {
    let mut cells = vec![
        parity_cell("cpu", "42", "aaaaaaaaaaaa"),
        parity_cell("vulkan", "43", "bbbbbbbbbbbb"),
    ];
    let verdicts = judge_cross_tier_parity(&cells);
    assert_eq!(
        verdicts[1].parity,
        CrossTierParity::NotComparable,
        "权重件不是同一份 ⇒ 不许跨档比（那是假判据）"
    );
    apply_cross_tier_parity(&mut cells, &verdicts);
    assert_eq!(cells[1].outcome, CellOutcome::Usable, "没得比就不许降级");
}

#[test]
fn cross_tier_parity_skips_a_tier_that_fell_back_to_cpu() {
    let mut cells = vec![parity_cell("cpu", "42", "aaaaaaaaaaaa"), parity_cell("vulkan", "43", "aaaaaaaaaaaa")];
    cells[1].accel_effective = Some(false);
    cells[1].accel_fallback_reason = Some("OpenCL 后端没编进产物".to_string());
    cells[1].outcome = CellOutcome::Partial;
    let verdicts = judge_cross_tier_parity(&cells);
    assert_eq!(
        verdicts[1].parity,
        CrossTierParity::NotComparable,
        "回落 CPU 的格读数不是那一档的 ⇒ 不参与跨档比较"
    );
    apply_cross_tier_parity(&mut cells, &verdicts);
    assert_eq!(cells[1].outcome, CellOutcome::Partial, "回落那一档保持「部分可用」");
}

#[test]
fn cross_tier_parity_needs_the_cpu_baseline_to_have_answered() {
    let mut cells = vec![parity_cell("cpu", "42", "aaaaaaaaaaaa"), parity_cell("vulkan", "43", "aaaaaaaaaaaa")];
    cells[0].correctness = None;
    let verdicts = judge_cross_tier_parity(&cells);
    assert_eq!(
        verdicts[1].parity,
        CrossTierParity::NotComparable,
        "基准档自己没跑出结果 ⇒ 未判定（不许拿别的档当基准）"
    );
    apply_cross_tier_parity(&mut cells, &verdicts);
    assert_eq!(cells[1].outcome, CellOutcome::Usable);
}

#[test]
fn cross_tier_normalization_only_ignores_trailing_punctuation() {
    assert_eq!(normalize_answer("  42。  "), "42");
    assert_eq!(normalize_answer("**42**"), "42");
    assert_eq!(normalize_answer("42"), "42");
    assert_ne!(normalize_answer("42"), normalize_answer("43"));
    assert_ne!(normalize_answer("4-2"), normalize_answer("42"), "中间的符号有意义");
}

#[test]
fn merge_telemetry_drops_the_baseline_vram_note_when_the_load_measured_vram() {
    // ⚠️ 同一格里不能同时出现「显存已测到」与「显存未测到」
    // ⇒ ⇒ 基线（跑前，进程还没占 GPU）那条「未测到」在负载面测到之后就作废。
    let baseline = DeviceTelemetry {
        unmeasured: vec![
            "本进程显存：未测到 —— 进程不在 dumpsys gpu 的 Proc 列表里（这一格没有 GPU 分配）"
                .to_string(),
        ],
        ..Default::default()
    };
    let load = DeviceTelemetry {
        gpu_mem_proc_bytes: Some(1_566_371_840),
        gpu_mem_proc_listed: true,
        ..Default::default()
    };
    let merged = merge_telemetry(baseline, load);
    assert_eq!(merged.gpu_mem_proc_bytes, Some(1_566_371_840));
    assert!(
        !merged.unmeasured.iter().any(|u| u.contains("本进程显存")),
        "负载面测到了显存 ⇒ ⇒ 基线那条「未测到」必须作废（同一格自相矛盾）：{:?}",
        merged.unmeasured
    );
}

#[test]
fn merge_telemetry_keeps_the_vram_note_when_no_side_measured_it() {
    let note = "本进程显存：未测到 —— 进程不在 dumpsys gpu 的 Proc 列表里";
    let baseline = DeviceTelemetry {
        unmeasured: vec![note.to_string()],
        ..Default::default()
    };
    let load = DeviceTelemetry {
        unmeasured: vec![note.to_string()],
        ..Default::default()
    };
    let merged = merge_telemetry(baseline, load);
    assert_eq!(
        merged.unmeasured.iter().filter(|u| u.contains("本进程显存")).count(),
        1,
        "同一条说明不应记两遍"
    );
}

#[test]
fn gpubusy_two_columns_give_the_busy_ratio_of_that_interval() {
    // ⚠️ kgsl 的 `gpubusy` 给的是**最近一个采样区间**的两列计数
    // ⇒ ⇒ 跑完之后再读一次必然是 0 ⇒ ⇒ 那个值不能当「GPU 忙碌率」。
    let busy = parse_gpu_busy_ratio("   907965 1030697").expect("ratio");
    assert!((busy - 88.1).abs() < 0.2, "busy ratio 应约 88%，实际 {busy}");
    assert_eq!(parse_gpu_busy_ratio("0 0"), None, "总时间为 0 ⇒ ⇒ 不算成 0%（那是「别被误读成空闲」）");
    assert_eq!(parse_gpu_busy_ratio(""), None);
    assert_eq!(parse_gpu_busy_ratio("   "), None);
}
