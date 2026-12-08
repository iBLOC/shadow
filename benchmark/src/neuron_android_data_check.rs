use std::path::PathBuf;

/// 结构化数据校验闸 —— 逐条按 schema 校验落盘数据 ＋ 口径一致性复查。
///
/// ## 退出码
///
/// · 0 = 通过；
/// · 1 = 判红（有违反口径的条目）；
/// · 2 = 判不了（文件不在 / 读不了 / schema 不在）—— **判不了不是绿**。
///
/// ## 它钉的是什么
///
/// ① **逐条按 schema 校验**（[`jsonschema`] crate，JSON Schema 2020-12）；
/// ② manifest 与 cells 一致（cell id 清单逐条对得上、计数现算相等）；
/// ③ **无重复 cell id**；
/// ④ 可用性三值与读数的对应关系（不可用格不许带读数；可用格必须有 TTFT/tok/s/正确性）。
pub fn run_neuron_android_data_check(args: &[String]) {
    use crate::neuron_android_data::{
        check_data_coherence, read_cells, read_manifest, SCHEMA_REL_PATH,
    };

    let mut run_json: Option<PathBuf> = None;
    let mut cells_jsonl: Option<PathBuf> = None;
    let mut schema_path: Option<PathBuf> = None;
    let mut i = 2;
    while i < args.len() {
        let next = |i: &mut usize| -> String {
            *i += 1;
            args.get(*i).cloned().unwrap_or_else(|| {
                eprintln!("missing value for {}", args[*i - 1]);
                std::process::exit(2);
            })
        };
        match args[i].as_str() {
            "neuron-android-data-check" => {}
            "--run" => run_json = Some(PathBuf::from(next(&mut i))),
            "--cells" => cells_jsonl = Some(PathBuf::from(next(&mut i))),
            "--schema" => schema_path = Some(PathBuf::from(next(&mut i))),
            other => {
                eprintln!("unknown arg: {other}");
                std::process::exit(2);
            }
        }
        i += 1;
    }

    let Some(run_json) = run_json else {
        eprintln!("用法：bench neuron-android-data-check --run <run.json> --cells <cells.jsonl> [--schema <schema.json>]");
        std::process::exit(2);
    };
    let Some(cells_jsonl) = cells_jsonl else {
        eprintln!("用法：bench neuron-android-data-check --run <run.json> --cells <cells.jsonl> [--schema <schema.json>]");
        std::process::exit(2);
    };
    // schema 默认按仓内位置找（闸与文档页看的是同一份 schema）。
    let schema_path = schema_path.unwrap_or_else(|| {
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .map(|p| p.join(SCHEMA_REL_PATH))
            .unwrap_or_else(|| PathBuf::from(SCHEMA_REL_PATH))
    });

    if !run_json.exists() || !cells_jsonl.exists() {
        eprintln!(
            "[check-neuron-android-data] 数据文件不存在 ⇒ 判不了（退出码 2）：{} / {}",
            run_json.display(),
            cells_jsonl.display()
        );
        std::process::exit(2);
    }
    if !schema_path.exists() {
        eprintln!(
            "[check-neuron-android-data] schema 文件不存在 ⇒ 判不了（退出码 2）：{}",
            schema_path.display()
        );
        std::process::exit(2);
    }

    let manifest = match read_manifest(&run_json) {
        Ok(m) => m,
        Err(e) => {
            eprintln!("[check-neuron-android-data] {e} ⇒ 判不了（退出码 2）");
            std::process::exit(2);
        }
    };
    let cells = match read_cells(&cells_jsonl) {
        Ok(c) => c,
        Err(e) => {
            eprintln!("[check-neuron-android-data] {e} ⇒ 判不了（退出码 2）");
            std::process::exit(2);
        }
    };

    let problems = crate::neuron_android_data_validate::validate_against_schema(
        &schema_path,
        &manifest,
        &cells,
    );
    let problems = {
        let mut p = problems;
        p.extend(check_data_coherence(&manifest, &cells));
        // ⚠️ **证据面**：清单里的每个原始文件都必须**真的在**（run.json 旁边），
        //    且字节数 / sha256 对得上 ⇒ ⇒ 「已落盘」与「落的是原文」分开钉。
        p.extend(crate::neuron_android_data::check_evidence_coherence(
            &manifest,
            &cells,
            run_json.parent(),
        ));
        p
    };

    if !problems.is_empty() {
        eprintln!("[check-neuron-android-data] 判红（退出码 1）：");
        for p in &problems {
            if p.cell_id.is_empty() {
                eprintln!("  - {}", p.detail);
            } else {
                eprintln!("  - [{}] {}", p.cell_id, p.detail);
            }
        }
        std::process::exit(1);
    }

    println!(
        "[check-neuron-android-data] 通过 ✔ · run {} · {} 格（可用 {} · 部分可用 {} · 不可用 {}）",
        manifest.run_id,
        manifest.counts.total,
        manifest.counts.available,
        manifest.counts.partial,
        manifest.counts.unavailable
    );
}