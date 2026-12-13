//! 判据：Windows 本机那一侧的读数口径（neuron_windows 模块 ＋ 数据闸的平台化出处）。
//!
//! 这些判据钉的是**五件事**：
//!
//! 1. **出处按平台各自的口径** —— Android 侧要 /proc/stat、dumpsys gpu、kgsl gpubusy；
//!    Windows 侧要 GetSystemTimes、nvidia-smi ⇒ ⇒ 同一道规矩，各写各的
//!    （**不是**放宽：Windows 的数字照样必须指得到原文）；
//! 2. **Android 侧那一套没被放宽** —— 拿 nvidia-smi 去顶 Android 的格 ⇒ ⇒ 判红；
//! 3. **引擎实际用的设备档只认引擎自己的那句话** —— 认不到就落「未测到」（不猜）；
//! 4. **CPU 忙碌率按 Windows 的口径算**（kernel 含 idle）；
//! 5. **pin 读回要逐字核对 env 段** —— 读到的是另一个实例 ⇒ ⇒ 判不一致。

use shadow_benchmark::neuron_android_data::*;
use shadow_benchmark::neuron_android_evidence::{EvidenceKind, EvidenceRecorder};
use shadow_benchmark::neuron_windows::{
    count_tokens, engine_device_from_logs, pin_agrees, system_cpu_busy_percent, SystemCpuTimes,
};
use std::path::{Path, PathBuf};

fn tmp_dir(tag: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("neuron-win-test-{}-{}", tag, std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    std::fs::create_dir_all(&d).unwrap();
    d
}

const NVIDIA_RAW: &str = "utilization.gpu [%), power.draw [W], memory.used [MiB]\n12 %, 40.08 W, 12288 MiB\n";

const SYSTEM_TIMES_RAW: &str = "baseline: idle=100 kernel=200 user=300\nload: idle=150 kernel=400 user=700\n";

/// 一格 Windows 读数（报了 CPU 忙碌率 ＋ 显存 ＋ GPU 忙碌率 ⇒ ⇒ 三处都要有出处）。
fn windows_cell() -> CellRecord {
    let mut c = CellRecord::new_skeleton(
        "run-win",
        "windows",
        "microsoft/Mage-VL",
        "llm",
        "candle",
        "device=cuda",
        "t",
    );
    c.channel = Some("desktop-gpu".into());
    c.availability = Availability::Available;
    c.measurement = Some(Measurement {
        ttft_ms_median: Some(26425.0),
        tokens_per_s_median: None,
        vram_bytes: Some(10_121_904_128),
        vram_measured: true,
        cpu_busy_percent: Some(49.7),
        gpu_busy_percent: Some(12.0),
        power_measured: true,
        ..Measurement::empty()
    });
    c.correctness = Some(Correctness::new("pass", Some("42".into()), "命中".into()));
    c.accel_effective = Some(true);
    c.build_cell_id();
    c
}

fn manifest_with(dir: &Path, cells: &[CellRecord], arts: &[EvidenceArtifact]) -> RunManifest {
    let mut m = RunManifest::new(
        "run-win",
        "device",
        "neuron-android-e2e",
        "neuron-android-e2e@1",
        Generation {
            max_tokens: 64,
            temperature: 0.0,
            seed: None,
            reps: 3,
            warmup: 1,
        },
        DeviceInfo {
            serial: "DESKTOP".into(),
            model: "DESKTOP".into(),
            codename: "windows".into(),
            soc: "".into(),
            android: "".into(),
            abi: "x86_64-pc-windows-msvc".into(),
            power_state: None,
        },
        RepoSource {
            repo: "shadow".into(),
            commit: "abc".into(),
            dirty: Some(false),
        },
        RepoSource {
            repo: "neuron".into(),
            commit: "def".into(),
            dirty: Some(false),
        },
        MatrixSource {
            path: "m.json".into(),
            schema: None,
            generated_at: None,
            total_cells: cells.len(),
            android_cells: 0,
        },
    );
    m.cell_ids = cells.iter().map(|c| c.cell_id.clone()).collect();
    m.evidence = arts.to_vec();
    m.recount(cells);
    let _ = dir;
    m
}

/// Windows 侧：**报了 CPU 忙碌率却没有 GetSystemTimes 的出处 ⇒ 判红**；
/// 补上 nvidia-smi 也不能顶它（两者不是一回事）。
#[test]
fn windows_cpu_reading_needs_the_system_times_source() {
    let dir = tmp_dir("cpu-source");
    let rec = EvidenceRecorder::new(&dir).expect("recorder");
    let mut cells = vec![windows_cell()];
    let cell_id = cells[0].cell_id.clone();
    let gpu = rec
        .record(
            EvidenceKind::NvidiaSmi,
            "nvidia-smi（基线 ＋ 负载）",
            Some(&cell_id),
            NVIDIA_RAW,
            "t",
        )
        .expect("record");
    cells[0].evidence_refs = vec![gpu.id.clone()];
    let m = manifest_with(&dir, &cells, &[gpu.clone()]);
    let problems = check_evidence_coherence(&m, &cells, Some(&dir));
    assert!(
        problems.iter().any(|p| p.detail.contains("CPU 忙碌率")),
        "报了 CPU 忙碌率却没引用 windows_system_times ⇒ 必须判红：{:?}",
        problems
    );
    // ⚠️ **显存／GPU 忙碌率**在 Windows 侧认的是 nvidia-smi ⇒ ⇒ 不该被这一条判红。
    assert!(
        !problems.iter().any(|p| p.detail.contains("显存")),
        "显存有 nvidia-smi 的出处 ⇒ 不该判红：{:?}",
        problems
    );
    assert!(
        !problems.iter().any(|p| p.detail.contains("GPU 忙碌率")),
        "GPU 忙碌率有 nvidia-smi 的出处 ⇒ 不该判红：{:?}",
        problems
    );
    // ❶ 补上 GetSystemTimes 的出处 ⇒ ⇒ 那一格就齐了。
    let cpu = rec
        .record(
            EvidenceKind::WindowsSystemTimes,
            "GetSystemTimes（基线 ＋ 负载）",
            Some(&cell_id),
            SYSTEM_TIMES_RAW,
            "t",
        )
        .expect("record");
    cells[0].evidence_refs.push(cpu.id.clone());
    let m2 = manifest_with(&dir, &cells, &[gpu, cpu]);
    let problems2 = check_evidence_coherence(&m2, &cells, Some(&dir));
    assert!(
        !problems2.iter().any(|p| p.detail.contains("CPU 忙碌率")),
        "出处齐了就不该判红：{:?}",
        problems2
    );
    let _ = std::fs::remove_dir_all(&dir);
}

/// **Android 侧那一套没被放宽**：拿 nvidia-smi 去顶 Android 那一格 ⇒ ⇒ 判红。
#[test]
fn android_sources_are_not_relaxed_by_the_windows_ones() {
    let dir = tmp_dir("android-strict");
    let rec = EvidenceRecorder::new(&dir).expect("recorder");
    let mut c = CellRecord::new_skeleton(
        "run-a",
        "android",
        "qwen2.5-1.5b",
        "llm",
        "llamacpp",
        "device=cpu",
        "t",
    );
    c.availability = Availability::Available;
    c.measurement = Some(Measurement {
        ttft_ms_median: Some(1252.0),
        tokens_per_s_median: Some(28.281),
        vram_bytes: Some(0),
        vram_measured: true,
        cpu_busy_percent: Some(49.7),
        power_measured: false,
        power_reason: Some("设备没有 current_now".into()),
        ..Measurement::empty()
    });
    c.correctness = Some(Correctness::new("pass", Some("42".into()), "命中".into()));
    c.accel_effective = Some(true);
    c.build_cell_id();
    let mut cells = vec![c];
    let cell_id = cells[0].cell_id.clone();
    let gpu = rec
        .record(
            EvidenceKind::NvidiaSmi,
            "nvidia-smi",
            Some(&cell_id),
            NVIDIA_RAW,
            "t",
        )
        .expect("record");
    cells[0].evidence_refs = vec![gpu.id.clone()];
    let m = manifest_with(&dir, &cells, &[gpu]);
    let problems = check_evidence_coherence(&m, &cells, Some(&dir));
    assert!(
        problems.iter().any(|p| p.detail.contains("显存")),
        "Android 那一格要 dumpsys_gpu ⇒ 拿 nvidia-smi 顶不上 ⇒ 必须判红：{:?}",
        problems
    );
    let _ = std::fs::remove_dir_all(&dir);
}

/// 引擎实际用的设备档：**只认引擎自己那句话**；认不到就落 None（不猜）。
#[test]
fn engine_device_is_read_from_the_engine_own_words() {
    assert_eq!(
        engine_device_from_logs("[neuron] mage-vl: CUDA device acquired, loading bf16 weights"),
        Some("cuda")
    );
    assert_eq!(
        engine_device_from_logs("[neuron] mage-vl: CUDA unavailable (no device); loading f32 weights on CPU"),
        Some("cpu")
    );
    // ⚠️ **没认出 ≠ CPU** —— 这是两件事（不猜）。
    assert_eq!(engine_device_from_logs("[neuron] registered mage-vl runtime for x"), None);
}

/// CPU 忙碌率按 Windows 的口径算（**kernel 含 idle**）。
#[test]
fn system_cpu_busy_percent_uses_the_windows_formula() {
    let base = SystemCpuTimes {
        idle: 100,
        kernel: 200,
        user: 300,
    };
    let load = SystemCpuTimes {
        idle: 150,
        kernel: 400,
        user: 700,
    };
    // kernel 增量 200、user 增量 400 ⇒ 总 600；idle 增量 50 ⇒ ⇒ 忙碌 550/600。
    let busy = system_cpu_busy_percent(&base, &load).expect("busy");
    assert!((busy - 91.6666).abs() < 0.01, "{}", busy);
    // 读数倒退（时钟跳变）⇒ ⇒ 落 None（不编）。
    let back = SystemCpuTimes {
        idle: 10,
        kernel: 20,
        user: 30,
    };
    assert_eq!(system_cpu_busy_percent(&base, &back), None);
}

/// pin 读回：**env 段逐字核对** —— 读到的是另一个实例 ⇒ ⇒ 判不一致。
#[test]
fn pin_agreement_detects_another_instance() {
    let pin = serde_json::json!({
        "backend_pins": {"llm": "mage_vl"},
        "accel_pins": {"device": "cuda"},
        "env": {"NEURON_TEST_BACKEND": "llm=mage_vl"}
    });
    let (agrees, why) = pin_agrees(Some(&pin), "llm", "mage_vl");
    assert!(agrees, "读回与请求一致 ⇒ 该判一致：{:?}", why);
    // ⚠️ **后端对得上，但读到的实例不是本次起的** ⇒ ⇒ 判不一致。
    let other = serde_json::json!({
        "backend_pins": {"llm": "mage_vl"},
        "accel_pins": {"device": "cuda"},
        "env": {"NEURON_TEST_BACKEND": "llm=candle"}
    });
    let (agrees2, why2) = pin_agrees(Some(&other), "llm", "mage_vl");
    assert!(!agrees2, "读到的是另一个实例 ⇒ 必须判不一致");
    assert!(
        why2.clone().unwrap_or_default().contains("不是本次起的"),
        "{:?}",
        why2
    );
    // 后端 pin 本身对不上 ⇒ ⇒ 判不一致。
    let (agrees3, _) = pin_agrees(Some(&pin), "llm", "candle");
    assert!(!agrees3, "后端 pin 对不上 ⇒ 必须判不一致");
}

/// token 数不出来就落 None（**绝不编**）。
#[test]
fn token_count_is_not_faked_when_the_tokenizer_is_missing() {
    assert_eq!(count_tokens(None, "17 + 25 等于几？"), None);
    let missing = std::env::temp_dir().join("neuron-no-such-tokenizer.json");
    assert_eq!(count_tokens(Some(&missing), "17 + 25 等于几？"), None);
}
