//! 判据：原始设备侧证据面 —— 「数据 ⇄ 证据互相指认」。
//!
//! 这些判据钉的是**四件事**：
//!
//! 1. 原始证据**逐字节**落盘（设备侧输出不许被改写）；
//! 2. 证据的**相对路径** ＋ 采集时刻进 manifest（读者能跳到原文）；
//! 3. 闸会**亲自去看文件在不在、字节数与 sha256 对不对得上**
//!    ⇒ ⇒ 「已落盘」与「落的是原文」是两件事；
//! 4. 报了 CPU 忙碌率 / 显存 / GPU 忙碌率的格子**必须**引用对应的原文出处。

use shadow_benchmark::neuron_android_data::*;
use shadow_benchmark::neuron_android_evidence::{EvidenceKind, EvidenceRecorder};
use std::path::{Path, PathBuf};

fn tmp_dir(tag: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("neuron-evidence-{}-{}", tag, std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    std::fs::create_dir_all(&d).unwrap();
    d
}

/// 真机 `dumpsys gpu` 的真实形状（per-proc 行**原文**）。
const DUMPSYS_GPU_RAW: &str = "Stable Game Driver: com.samsung.gamedriver.sm8550\nMemory snapshot for GPU 0:\nGlobal total: 440696832\nProc 1786 total: 236859392\nProc 2838 total: 67608576\nProc 29191 total: 120020992\n\ndriverPackageName = system\n";

const PROC_STAT_RAW: &str = "cpu  12345 678 9012 345678 0 12 0 0 0\ncpu0 12345 678 9012 345678 0 12 0 0 0\nintr 123456789\n";

#[test]
fn raw_evidence_is_written_byte_for_byte() {
    let dir = tmp_dir("verbatim");
    let rec = EvidenceRecorder::new(&dir).expect("recorder");
    let art = rec
        .record(
            EvidenceKind::DumpsysGpu,
            "load",
            Some("android:mobile-android:qwen2.5-1.5b@mnn/mnn-device=vulkan#int4-abc-123"),
            DUMPSYS_GPU_RAW,
            "2026-12-08T04:05:06Z",
        )
        .expect("record");
    // ⚠️ **逐字节相同** —— 一个字符都不许动。
    let abs = dir.join(&art.path);
    let back = std::fs::read(&abs).expect("evidence file exists");
    assert_eq!(back, DUMPSYS_GPU_RAW.as_bytes(), "原文被改写了");
    // ⚠️ 落盘的文件里**确实含 per-proc 行原文**。
    let text = String::from_utf8_lossy(&back);
    assert!(
        text.contains("Proc 1786 total: 236859392"),
        "落盘文件里没有 per-proc 行原文：\n{}",
        text
    );
    // ⚠️ 字节数与 sha256 钉住「没被改写过」。
    assert_eq!(art.bytes, DUMPSYS_GPU_RAW.as_bytes().len() as u64);
    assert_eq!(art.sha256.len(), 64);
    // ⚠️ 路径**相对 run 目录**（整个 run 目录被拷走后照样指得到）。
    assert!(!art.path.starts_with('/'), "路径不许是绝对路径：{}", art.path);
    assert!(!art.path.contains(".."), "路径不许跳出 run 目录：{}", art.path);
    assert!(art.path.starts_with("evidence/"), "{}", art.path);
    assert_eq!(art.captured_at, "2026-12-08T04:05:06Z");
    assert_eq!(art.kind, "dumpsys_gpu");
    assert_eq!(art.cell_id.as_deref(), Some("android:mobile-android:qwen2.5-1.5b@mnn/mnn-device=vulkan#int4-abc-123"));
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn kgsl_sampling_sequence_keeps_every_line_verbatim() {
    let dir = tmp_dir("kgsl");
    let rec = EvidenceRecorder::new(&dir).expect("recorder");
    let lines = vec!["907965 1030697".to_string(), "1030697 1030697".to_string()];
    let art = rec
        .record_lines(EvidenceKind::KgslGpubusy, "load-window", Some("cell-1"), &lines, "t")
        .expect("record");
    let back = std::fs::read_to_string(dir.join(&art.path)).unwrap();
    assert_eq!(back, "907965 1030697\n1030697 1030697");
    // ⚠️ 时刻对照**单独成件**（原文与宿主侧加的时间戳不混在一个文件里）。
    let timeline = shadow_benchmark::neuron_android_evidence::render_timeline(&[
        (1_700_000_000_000, "907965 1030697".to_string()),
    ]);
    assert_eq!(timeline, "1700000000000\t907965 1030697");
    let _ = std::fs::remove_dir_all(&dir);
}

fn manifest_with_evidence(dir: &Path, cells: &[CellRecord], art: &EvidenceArtifact) -> RunManifest {
    let mut m = RunManifest::new(
        "run-1", "device", "neuron-android-e2e", "neuron-android-e2e@1",
        Generation { max_tokens: 64, temperature: 0.0, seed: None, reps: 3, warmup: 1 },
        DeviceInfo { serial: "s".into(), model: "SM-F946U".into(), codename: "q5q".into(), soc: "SM8550".into(), android: "15".into(), abi: "arm64-v8a".into(), power_state: None },
        RepoSource { repo: "shadow".into(), commit: "abc".into(), dirty: Some(false) },
        RepoSource { repo: "neuron".into(), commit: "def".into(), dirty: Some(false) },
        MatrixSource { path: "m.json".into(), schema: None, generated_at: None, total_cells: cells.len(), android_cells: cells.len() },
    );
    m.cell_ids = cells.iter().map(|c| c.cell_id.clone()).collect();
    m.evidence = vec![art.clone()];
    m.recount(cells);
    let _ = dir;
    m
}

/// 一格「真的跑过」的记录（带 CPU 忙碌率 ＋ 显存 ⇒ ⇒ 按口径必须引用两件原文）。
fn measured_cell() -> CellRecord {
    let mut c = CellRecord::new_skeleton("run-1", "android", "m1", "llm", "llamacpp", "device=cpu", "t");
    c.channel = Some("mobile-android".into());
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
    c
}

#[test]
fn a_device_run_without_evidence_is_judged_red() {
    let dir = tmp_dir("no-evidence");
    let cells = vec![measured_cell()];
    let mut m = manifest_with_evidence(&dir, &cells, &EvidenceArtifact {
        id: "x".into(), kind: "dumpsys_gpu".into(), label: "load".into(), cell_id: None,
        path: "evidence/dumpsys_gpu/x.txt".into(), bytes: 0, sha256: "0".repeat(64),
        captured_at: "t".into(), note: None,
    });
    m.evidence.clear();
    let problems = check_evidence_coherence(&m, &cells, Some(&dir));
    assert!(!problems.is_empty(), "device 模式没有证据清单 ⇒ 必须判红");
    assert!(problems.iter().any(|p| p.detail.contains("原始证据清单")), "{:?}", problems);
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn missing_or_rewritten_evidence_file_is_judged_red() {
    let dir = tmp_dir("missing");
    let rec = EvidenceRecorder::new(&dir).expect("recorder");
    let art = rec.record(EvidenceKind::ProcStat, "load", Some("c"), PROC_STAT_RAW, "t").expect("record");
    let cells = vec![measured_cell()];
    let mut m = manifest_with_evidence(&dir, &cells, &art);
    m.evidence[0].cell_id = Some(cells[0].cell_id.clone());
    // ❶ 文件被删了 ⇒ ⇒ 判红（「已落盘」不等于「现在还在」）。
    std::fs::remove_file(dir.join(&art.path)).unwrap();
    let problems = check_evidence_coherence(&m, &cells, Some(&dir));
    assert!(problems.iter().any(|p| p.detail.contains("不存在")), "{:?}", problems);
    // ❷ 文件还在但**被改写过** ⇒ ⇒ sha256 对不上 ⇒ ⇒ 判红。
    std::fs::write(dir.join(&art.path), b"cpu 1 2 3 4 0 0 0 0 0\n").unwrap();
    let problems = check_evidence_coherence(&m, &cells, Some(&dir));
    assert!(problems.iter().any(|p| p.detail.contains("sha256")), "{:?}", problems);
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn dangling_evidence_reference_is_judged_red() {
    let dir = tmp_dir("dangling");
    let rec = EvidenceRecorder::new(&dir).expect("recorder");
    let art = rec.record(EvidenceKind::ProcStat, "load", Some("c"), PROC_STAT_RAW, "t").expect("record");
    let mut cells = vec![measured_cell()];
    cells[0].evidence_refs = vec!["proc_stat:evidence/proc_stat/nope.txt".to_string()];
    let m = manifest_with_evidence(&dir, &cells, &art);
    let problems = check_evidence_coherence(&m, &cells, Some(&dir));
    assert!(problems.iter().any(|p| p.detail.contains("不存在的证据 id")), "{:?}", problems);
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn a_reading_without_a_source_is_judged_red() {
    let dir = tmp_dir("no-source");
    let rec = EvidenceRecorder::new(&dir).expect("recorder");
    // 只落了 dumpsys gpu ⇒ ⇒ 报了 CPU 忙碌率却**没有 /proc/stat 的出处** ⇒ ⇒ 判红。
    let mut cells = vec![measured_cell()];
    let cell_id = cells[0].cell_id.clone();
    let art = rec.record(EvidenceKind::DumpsysGpu, "load", Some(&cell_id), DUMPSYS_GPU_RAW, "t").expect("record");
    cells[0].evidence_refs = vec![art.id.clone()];
    let m = manifest_with_evidence(&dir, &cells, &art);
    let problems = check_evidence_coherence(&m, &cells, Some(&dir));
    assert!(problems.iter().any(|p| p.detail.contains("CPU 忙碌率")), "{:?}", problems);
    // ⚠️ 显存那一格**有出处**（dumpsys gpu 已引用）⇒ ⇒ 不该被这一条判红
    //    ⇒ ⇒ 判据是**逐项**对出处，不是「有没有证据文件」一刀切。
    assert!(!problems.iter().any(|p| p.detail.contains("显存")), "{:?}", problems);
    // ❶ 补上 /proc/stat 的出处 ⇒ ⇒ 那一格就有出处了（闸是按口径判，不是按「有没有证据」判）。
    let stat = rec.record(EvidenceKind::ProcStat, "load", Some(&cell_id), PROC_STAT_RAW, "t").expect("record");
    cells[0].evidence_refs.push(stat.id.clone());
    let mut m2 = manifest_with_evidence(&dir, &cells, &art);
    m2.evidence.push(stat);
    let problems = check_evidence_coherence(&m2, &cells, Some(&dir));
    assert!(!problems.iter().any(|p| p.detail.contains("CPU 忙碌率")), "{:?}", problems);
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn v1_data_is_not_judged_on_the_evidence_face() {
    let dir = tmp_dir("v1");
    let cells = vec![measured_cell()];
    let mut m = manifest_with_evidence(&dir, &cells, &EvidenceArtifact {
        id: "x".into(), kind: "dumpsys_gpu".into(), label: "load".into(), cell_id: None,
        path: "evidence/dumpsys_gpu/x.txt".into(), bytes: 0, sha256: "0".repeat(64),
        captured_at: "t".into(), note: None,
    });
    m.schema_version = DATA_SCHEMA_VERSION_V1.to_string();
    m.evidence.clear();
    // ⚠️ v1 本来就没有证据面 ⇒ ⇒ 这一层不适用（**不是**判它有证据却没落）。
    let problems = check_evidence_coherence(&m, &cells, Some(&dir));
    assert!(problems.is_empty(), "{:?}", problems);
    let _ = std::fs::remove_dir_all(&dir);
}
