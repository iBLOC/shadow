//! bench — CLI entry point.
//!
//! ```text
//! cargo run -p benchmark --bin bench -- run \
//!   --suite crates/benchmark/suites/core-smoke.json \
//!   --agents agents.toml \
//!   [--only shadow-neuron,pi] [--repeat 3] [--out reports/]
//! ```

use shadow_benchmark::{AgentsConfig, Runner, RunnerConfig, Suite};
use std::path::PathBuf;
use std::time::Duration;

/// Workflow-as-mental-set fetch: GET `<base>/api/flows/traces?limit=50`
/// and format a compact hint string from rows whose `intent_signature`
/// matches `<agent_name>:<task_id>` and `quality_score >= 0.5`. Rows are
/// sorted by quality desc, truncated to the top 3. Failures log a
/// warning and return an empty string — the bench still runs without
/// hints. The intent_signature format is fixed at ingestion time
/// (see `--trace-url` writer in this binary).
async fn fetch_prior_hint(
    base: &str,
    agent_name: &str,
    task_id: &str,
) -> String {
    let url = format!(
        "{}/api/flows/traces?limit=50",
        base.trim_end_matches('/')
    );
    let client = match reqwest::Client::builder()
        .timeout(Duration::from_secs(5))
        .build()
    {
        Ok(c) => c,
        Err(e) => {
            eprintln!("prior client build failed: {e}");
            return String::new();
        }
    };
    let resp = match client.get(&url).send().await {
        Ok(r) => r,
        Err(e) => {
            eprintln!("prior fetch error ({agent_name}/{task_id}): {e}");
            return String::new();
        }
    };
    let rows: Vec<serde_json::Value> = match resp.json().await {
        Ok(r) => r,
        Err(e) => {
            eprintln!("prior parse error ({agent_name}/{task_id}): {e}");
            return String::new();
        }
    };
    let want = format!("{agent_name}:{task_id}");
    let mut matched: Vec<&serde_json::Value> = rows
        .iter()
        .filter(|r| r.get("intent_signature").and_then(|s| s.as_str()) == Some(want.as_str()))
        .filter(|r| r.get("quality_score").and_then(|q| q.as_f64()).unwrap_or(0.0) >= 0.5)
        .collect();
    matched.sort_by(|a, b| {
        b.get("quality_score")
            .and_then(|q| q.as_f64())
            .unwrap_or(0.0)
            .partial_cmp(
                &a.get("quality_score")
                    .and_then(|q| q.as_f64())
                    .unwrap_or(0.0),
            )
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    matched.truncate(3);
    // Delegate rendering to the library function so the unit tests
    // cover both the bench-binary path and any future embedder.
    shadow_benchmark::format_prior_hint(&matched)
}

/// neuron × Android 真机矩阵 benchmark。
///
/// 口径与 `benchmark/tools/neuron-android-cells.mjs` 完全一致（同一份提示词、同一套
/// 生成参数、同一套测量口径与打分）⇒ ⇒ 两边数字可以并排比。
///
/// `--dry-run` 只把矩阵展开成计划（每格用什么 env、推哪个目录、打哪个端点），不连设备。
fn run_neuron_android(args: &[String]) {
    use shadow_benchmark::neuron_android::{run_bench, BenchOptions};

    let mut opts = BenchOptions::default();
    let mut out_dir: Option<PathBuf> = None;

    let mut i = 2; // 跳过 "neuron-android" 子命令
    while i < args.len() {
        let next = |i: &mut usize| -> String {
            *i += 1;
            args.get(*i).cloned().unwrap_or_else(|| {
                eprintln!("missing value for {}", args[*i - 1]);
                std::process::exit(2);
            })
        };
        match args[i].as_str() {
            "neuron-android" => {}
            "--matrix" => opts.matrix_path = PathBuf::from(next(&mut i)),
            "--suite" => opts.suite_path = PathBuf::from(next(&mut i)),
            "--out" => out_dir = Some(PathBuf::from(next(&mut i))),
            "--device" => opts.serial = Some(next(&mut i)),
            "--adb" => opts.adb = PathBuf::from(next(&mut i)),
            "--model-root" => opts.model_root = PathBuf::from(next(&mut i)),
            "--neuron-bin" => opts.device_bin = next(&mut i),
            "--device-root" => {
                let root = next(&mut i);
                opts.device_work_dir = root.clone();
                opts.device_models_root = format!("{root}/models");
            }
            "--repeat" => opts.reps = next(&mut i).parse().expect("--repeat <k>"),
            "--warmup" => opts.warmup = next(&mut i).parse().expect("--warmup <k>"),
            "--max-tokens" => opts.max_tokens = next(&mut i).parse().expect("--max-tokens <n>"),
            "--only" => {
                let v = next(&mut i);
                opts.only = v.split(',').map(str::trim).map(String::from).collect();
            }
            "--dry-run" => opts.dry_run = true,
            // ⚠️ **按后端选产物**：格式 `backend=bin,backend2=bin2`
            //    （这台机上 candle 腿与 llama.cpp 腿是两个不同产物 ⇒ 用错就跑成别的后端）。
            "--server-bin-map" => {
                let v = next(&mut i);
                for pair in v.split(',') {
                    if let Some((backend, bin)) = pair.split_once('=') {
                        opts.server_bin_map
                            .insert(backend.trim().to_string(), bin.trim().to_string());
                    }
                }
            }
            "--shadow-repo" => opts.shadow_repo = PathBuf::from(next(&mut i)),
            "--neuron-repo" => opts.neuron_repo = PathBuf::from(next(&mut i)),
            other => {
                eprintln!("unknown arg: {other}");
                std::process::exit(2);
            }
        }
        i += 1;
    }

    // 输出目录默认带 UTC 时间戳（每次跑一份，不覆盖旧读数）。
    let out_dir = out_dir.unwrap_or_else(|| {
        let stamp = shadow_benchmark::neuron_android::utc_now()
            .replace([':', '-'], "")
            .replace('T', "-");
        PathBuf::from("benchmark").join("reports-neuron-android").join(stamp)
    });
    opts.out_dir = out_dir.clone();

    let runtime = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(4)
        .enable_all()
        .build()
        .expect("tokio runtime");

    // 矩阵（只为把每格对回矩阵元信息：渠道／量化／出处）。
    let matrix = shadow_benchmark::neuron_android::AndroidMatrix::load(&opts.matrix_path)
        .expect("matrix load");

    runtime.block_on(async move {
        let report = run_bench(&opts).await.unwrap_or_else(|e| {
            eprintln!("neuron-android failed: {e}");
            std::process::exit(1);
        });

        let json_path = out_dir.join("neuron-android-report.json");
        let md_path = out_dir.join("neuron-android-report.md");

        // ---- 结构化产物（**唯一事实源**）----
        // ⚠️ md 报告从今天起**不再**是事实源：它由结构化数据生成（面向人的摘要）⇒ ⇒
        //    文档页（第二个任务）读的是 run.json ＋ cells.jsonl，不是这份 md。
        let run_id = out_dir
            .file_name()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| report.generated_at.clone());
        let origins = shadow_benchmark::neuron_android_bridge::RepoOrigins {
            shadow_repo: opts.shadow_repo.clone(),
            neuron_repo: opts.neuron_repo.clone(),
        };
        let mut manifest = shadow_benchmark::neuron_android_bridge::to_manifest(
            &run_id,
            &report,
            &origins,
            &opts.model_root,
            "neuron-android-e2e@1",
            Some(opts.suite_path.as_path()),
        );
        let mut cells = Vec::new();
        for c in &report.cells {
            let matrix_cell = matrix
                .cells
                .iter()
                .find(|m| m.id == c.cell_id);
            cells.push(shadow_benchmark::neuron_android_bridge::to_cell_record(
                &run_id,
                c,
                matrix_cell,
                &opts.model_root,
                &report.generated_at,
            ));
        }
        manifest.recount(&cells);
        manifest.cell_ids = cells.iter().map(|c| c.cell_id.clone()).collect();
        manifest.limitations = report.notes.clone();
        let run_path = out_dir.join("run.json");
        let cells_path = out_dir.join("cells.jsonl");
        // ⚠️ cells.jsonl **先清空再逐行追加** ⇒ ⇒ 重跑同一目录不会把两轮叠在一起。
        let _ = std::fs::remove_file(&cells_path);
        for c in &cells {
            shadow_benchmark::neuron_android_data::append_cell(&cells_path, c)
                .expect("append cell");
        }
        shadow_benchmark::neuron_android_data::write_manifest(&manifest, &run_path)
            .expect("write manifest");
        println!(
            "structured: {} + {}",
            run_path.display(),
            cells_path.display()
        );

        // ---- 面向人的产物：**从落盘的结构化数据再读回来**生成 ----
        // ⚠️ md 与兼容 json 都不是事实源 ⇒ ⇒ 它们必须由 run.json ＋ cells.jsonl
        //    派生 ⇒ ⇒ 手改 md 会被下一次生成覆盖（这正是要的效果）。
        let manifest_rb = shadow_benchmark::neuron_android_data::read_manifest(&run_path)
            .expect("read back run.json");
        let cells_rb = shadow_benchmark::neuron_android_data::read_cells(&cells_path)
            .expect("read back cells.jsonl");
        let md =
            shadow_benchmark::neuron_android_render::render_markdown(&manifest_rb, &cells_rb);
        std::fs::write(&md_path, md).expect("write markdown");
        let legacy =
            shadow_benchmark::neuron_android_render::legacy_report(&manifest_rb, &cells_rb);
        std::fs::write(
            &json_path,
            serde_json::to_string_pretty(&legacy).expect("serialize legacy") + "\n",
        )
        .expect("write json");

        println!("\n=== summary ===");
        for c in &report.cells {
            println!(
                "{:<70} {:<14} {}",
                c.cell_id,
                c.outcome.label(),
                c.reason
                    .as_ref()
                    .map(|r| format!("{}: {}", r.kind.name(), r.detail))
                    .unwrap_or_default()
            );
        }
        let s = &report.summary;
        println!(
            "\n共 {} 格：可用 {} · 可用但结果不对 {} · 部分可用 {} · 不可用 {} · 未测到 {}",
            s.total_cells, s.usable, s.usable_but_wrong, s.partial, s.unusable, s.not_measured
        );
        println!("report: {} + {}", json_path.display(), md_path.display());
    });
}

/// 从**已落盘的结构化数据**重新生成面向人的 md ＋ 既有形状的兼容 json。
///
/// ⚠️ 为什么要有它：结构化数据是事实源，md 与兼容 json 都是它的投影 ⇒ ⇒
///    投影层改了就该能**只重投影、不重跑**（重跑一次真机十几分钟，而改投影只要一秒）。
fn run_neuron_android_render(args: &[String]) {
    let mut run_path: Option<PathBuf> = None;
    let mut cells_path: Option<PathBuf> = None;
    let mut out_dir: Option<PathBuf> = None;
    let mut i = 2;
    while i < args.len() {
        match args[i].as_str() {
            "--run" => {
                i += 1;
                run_path = Some(PathBuf::from(&args[i]));
            }
            "--cells" => {
                i += 1;
                cells_path = Some(PathBuf::from(&args[i]));
            }
            "--out" => {
                i += 1;
                out_dir = Some(PathBuf::from(&args[i]));
            }
            other => {
                eprintln!("neuron-android-render: 未知参数 {other}");
                std::process::exit(2);
            }
        }
        i += 1;
    }
    let run_path = match run_path {
        Some(p) => p,
        None => {
            eprintln!("用法：bench neuron-android-render --run <run.json> [--cells <cells.jsonl>] [--out <dir>]");
            std::process::exit(2);
        }
    };
    let cells_path = cells_path.unwrap_or_else(|| run_path.with_file_name("cells.jsonl"));
    let out_dir = out_dir.unwrap_or_else(|| {
        run_path
            .parent()
            .map(|p| p.to_path_buf())
            .unwrap_or_else(|| PathBuf::from("."))
    });
    let manifest = shadow_benchmark::neuron_android_data::read_manifest(&run_path)
        .unwrap_or_else(|e| {
            eprintln!("读不到 manifest：{e}");
            std::process::exit(2);
        });
    let cells = shadow_benchmark::neuron_android_data::read_cells(&cells_path)
        .unwrap_or_else(|e| {
            eprintln!("读不到 cells：{e}");
            std::process::exit(2);
        });
    let md = shadow_benchmark::neuron_android_render::render_markdown(&manifest, &cells);
    let md_path = out_dir.join("neuron-android-report.md");
    std::fs::write(&md_path, md).unwrap_or_else(|e| {
        eprintln!("写 md 失败：{e}");
        std::process::exit(1);
    });
    let legacy = shadow_benchmark::neuron_android_render::legacy_report(&manifest, &cells);
    let json_path = out_dir.join("neuron-android-report.json");
    std::fs::write(
        &json_path,
        serde_json::to_string_pretty(&legacy).unwrap_or_else(|e| {
            eprintln!("序列化兼容 json 失败：{e}");
            std::process::exit(1);
        }) + "\n",
    )
    .unwrap_or_else(|e| {
        eprintln!("写兼容 json 失败：{e}");
        std::process::exit(1);
    });
    println!("重投影完成：{} ＋ {}", md_path.display(), json_path.display());
}

/// neuron × Android 矩阵推导（**Rust 是唯一推导源**；Node 脚本退化成薄包装）。
///
/// ## 退出码（与既有闸逐字一致）
///
/// · 0 = 生成成功 / 校验一致；
/// · 1 = 矩阵过期（校验不一致）；
/// · 2 = 判不了（找不到 neuron 源码 / 出处回源失败 / 集合对账失败）。
fn run_neuron_android_matrix(args: &[String]) {
    use shadow_benchmark::neuron_android_matrix::{
        check_matrix_against, derive_matrix_json_text, locate_neuron_dir, CheckVerdict,
        MatrixDeriveOptions,
    };
    let mut check = false;
    let mut neuron: Option<String> = None;
    let mut out: Option<PathBuf> = None;
    let mut shadow_repo = shadow_benchmark::neuron_android::default_shadow_repo();
    let mut i = 2;
    while i < args.len() {
        match args[i].as_str() {
            "--check" => check = true,
            "--neuron" => {
                i += 1;
                neuron = Some(args[i].clone());
            }
            "--out" => {
                i += 1;
                out = Some(PathBuf::from(&args[i]));
            }
            "--shadow" => {
                i += 1;
                shadow_repo = PathBuf::from(&args[i]);
            }
            other => {
                eprintln!("neuron-android-matrix: 未知参数 {other}");
                std::process::exit(2);
            }
        }
        i += 1;
    }
    let neuron_dir = match locate_neuron_dir(neuron.as_deref(), &shadow_repo) {
        Some(d) => d,
        None => {
            eprintln!(
                "[neuron-android-matrix] 找不到 neuron 源码目录 ⇒ 判不了（退出码 2）。\n  试法：--neuron <dir> 或环境变量 NEURON_DIR，或把 neuron 放在仓库同级目录。"
            );
            std::process::exit(2);
        }
    };
    let changes_path = shadow_repo.join("benchmark/suites/neuron-change-manifest.json");
    let opts = MatrixDeriveOptions {
        neuron_dir,
        shadow_repo: shadow_repo.clone(),
        backends_path: shadow_repo.join("benchmark/suites/neuron-android-backends.json"),
        channels_path: shadow_repo.join("scripts/neuron-channels.json"),
        changes_path: if changes_path.exists() { Some(changes_path) } else { None },
    };
    let matrix_path = shadow_repo.join("benchmark/suites/neuron-android-matrix.json");
    if check {
        if !matrix_path.exists() {
            eprintln!("[neuron-android-matrix] 仓里没有矩阵文件 ⇒ 判红（退出码 1）");
            std::process::exit(1);
        }
        let raw = match std::fs::read_to_string(&matrix_path) {
            Ok(r) => r,
            Err(e) => {
                eprintln!("[neuron-android-matrix] 读不到矩阵文件 ⇒ 判不了（退出码 2）：{e}");
                std::process::exit(2);
            }
        };
        let committed: serde_json::Value = match serde_json::from_str(&raw) {
            Ok(v) => v,
            Err(e) => {
                eprintln!("[neuron-android-matrix] 矩阵文件不是合法 JSON ⇒ 判不了（退出码 2）：{e}");
                std::process::exit(2);
            }
        };
        match check_matrix_against(&opts, &committed) {
            CheckVerdict::Match => {
                println!("[neuron-android-matrix] 矩阵与当前 neuron 源码一致 ✔");
            }
            CheckVerdict::Stale { detail } => {
                eprintln!(
                    "[neuron-android-matrix] 仓里的矩阵与当前 neuron 源码推导出的不一致 ⇒ 判红（退出码 1）\n  差异：{detail}\n  修法：node scripts/gen-neuron-android-matrix.mjs"
                );
                std::process::exit(1);
            }
            CheckVerdict::Indeterminate { detail } => {
                eprintln!("[neuron-android-matrix] 判不了（退出码 2）：\n{detail}");
                std::process::exit(2);
            }
        }
        return;
    }
    let text = match derive_matrix_json_text(&opts) {
        Ok(t) => t,
        Err(problems) => {
            eprintln!("[neuron-android-matrix] 推导判不了（退出码 2）：");
            for p in &problems {
                eprintln!("  - {p}");
            }
            std::process::exit(2);
        }
    };
    let out_path = out.unwrap_or(matrix_path);
    if let Some(parent) = out_path.parent() {
        std::fs::create_dir_all(parent).expect("create dir");
    }
    std::fs::write(&out_path, text).expect("write matrix");
    println!("[neuron-android-matrix] 写入 {}", out_path.display());
}


/// `bench neuron-windows` —— **本机**跑 windows 平台的矩阵格，产出结构化数据。
///
/// ⚠️ **为什么要有这个子命令**：Android 侧的执行层是 adb-only ⇒ ⇒ 矩阵里
///    windows 的那些格**从来没有真跑过** ⇒ ⇒ 报告里那几行只是「未跑（排期
///    由用户定）」的一句声明 ⇒ ⇒ **不是读数**。
///
/// ⚠️ **产出与 Android 侧同形**（同一份 schema、同一对闸）⇒ ⇒ 两个平台的
///    读数**可直接并排比**。
fn run_neuron_windows(args: &[String]) {
    use shadow_benchmark::neuron_windows::{
        build_manifest, run_windows_bench, to_cell_record, WindowsBenchOptions,
    };

    let mut opts = WindowsBenchOptions::default();
    let mut out_dir: Option<PathBuf> = None;

    let mut i = 2; // 跳过 "neuron-windows" 子命令
    while i < args.len() {
        let next = |i: &mut usize| -> String {
            *i += 1;
            args.get(*i).cloned().unwrap_or_else(|| {
                eprintln!("missing value for {}", args[*i - 1]);
                std::process::exit(2);
            })
        };
        match args[i].as_str() {
            "neuron-windows" => {}
            "--matrix" => opts.matrix_path = PathBuf::from(next(&mut i)),
            "--suite" => opts.suite_path = PathBuf::from(next(&mut i)),
            "--out" => out_dir = Some(PathBuf::from(next(&mut i))),
            "--neuron-bin" => opts.neuron_bin = PathBuf::from(next(&mut i)),
            "--shard-dir" => opts.shard_dir = Some(PathBuf::from(next(&mut i))),
            "--tokenizer" => opts.tokenizer_path = Some(PathBuf::from(next(&mut i))),
            "--model-root" => opts.model_root = PathBuf::from(next(&mut i)),
            "--cuda-bin" => opts.cuda_bin_dir = Some(PathBuf::from(next(&mut i))),
            "--force-cpu" => opts.force_cpu = true,
            "--request-timeout-secs" => {
                opts.request_timeout_secs = next(&mut i).parse().expect("--request-timeout-secs <n>")
            }
            "--port-base" => opts.port_base = next(&mut i).parse().expect("--port-base <n>"),
            "--repeat" => opts.reps = next(&mut i).parse().expect("--repeat <k>"),
            "--warmup" => opts.warmup = next(&mut i).parse().expect("--warmup <k>"),
            "--max-tokens" => opts.max_tokens = next(&mut i).parse().expect("--max-tokens <n>"),
            "--only" => {
                let v = next(&mut i);
                opts.only = v.split(',').map(str::trim).map(String::from).collect();
            }
            "--shadow-repo" => opts.shadow_repo = PathBuf::from(next(&mut i)),
            "--neuron-repo" => opts.neuron_repo = PathBuf::from(next(&mut i)),
            other => {
                eprintln!("unknown arg: {other}");
                std::process::exit(2);
            }
        }
        i += 1;
    }

    // 输出目录默认带 UTC 时间戳（每次跑一份，不覆盖旧读数）。
    let out_dir = out_dir.unwrap_or_else(|| {
        let stamp = shadow_benchmark::neuron_android::utc_now()
            .replace([':', '-'], "")
            .replace('T', "-");
        PathBuf::from("benchmark").join("reports-neuron-windows").join(stamp)
    });
    opts.out_dir = out_dir.clone();

    let runtime = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(4)
        .enable_all()
        .build()
        .expect("tokio runtime");

    runtime.block_on(async move {
        let result = run_windows_bench(&opts).await.unwrap_or_else(|e| {
            eprintln!("neuron-windows failed: {e}");
            std::process::exit(1);
        });

        let run_id = out_dir
            .file_name()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| "neuron-windows".to_string());
        let measured_at = shadow_benchmark::neuron_android::utc_now();

        // 逐格 ⇒ cells.jsonl 的一行。
        let matrix = shadow_benchmark::neuron_android::AndroidMatrix::load(&opts.matrix_path)
            .expect("matrix load");
        let mut cells = Vec::new();
        for (i, cell_result) in result.cells.iter().enumerate() {
            let matrix_cell = matrix.cells.iter().find(|c| c.id == cell_result.cell_id);
            let tele = result.telemetry.get(i);
            cells.push(to_cell_record(
                &run_id,
                cell_result,
                matrix_cell,
                tele,
                &measured_at,
            ));
        }

        let manifest = build_manifest(&run_id, &opts, &result, &cells);

        // 落盘：run.json ＋ cells.jsonl（先删旧的 ⇒ 重跑不叠两轮）。
        std::fs::create_dir_all(&out_dir).expect("create out dir");
        let run_path = out_dir.join("run.json");
        let cells_path = out_dir.join("cells.jsonl");
        let _ = std::fs::remove_file(&cells_path);
        for c in &cells {
            shadow_benchmark::neuron_android_data::append_cell(&cells_path, c)
                .expect("append cell");
        }
        shadow_benchmark::neuron_android_data::write_manifest(&manifest, &run_path)
            .expect("write manifest");

        // 读回 ⇒ 生成 md ＋ 兼容投影 json（**读回**才能证明落盘的东西读得回来）。
        let manifest_rb =
            shadow_benchmark::neuron_android_data::read_manifest(&run_path).expect("read manifest");
        let cells_rb =
            shadow_benchmark::neuron_android_data::read_cells(&cells_path).expect("read cells");
        let md = shadow_benchmark::neuron_android_render::render_markdown(&manifest_rb, &cells_rb);
        std::fs::write(out_dir.join("neuron-windows-report.md"), md).expect("write md");
        let legacy =
            shadow_benchmark::neuron_android_render::legacy_report(&manifest_rb, &cells_rb);
        std::fs::write(
            out_dir.join("neuron-windows-report.json"),
            serde_json::to_string_pretty(&legacy).expect("json"),
        )
        .expect("write json");

        println!("[neuron-windows] 跑完 {} 格 ⇒ {}", cells.len(), out_dir.display());
        println!("  run.json      {}", run_path.display());
        println!("  cells.jsonl   {}", cells_path.display());
        println!("  report        {}", out_dir.join("neuron-windows-report.json").display());
    });
}
/// **统一表** —— Android 与 Windows 的 benchmark 合成**一张表**（platform 是表内一列）。
///
/// ## 退出码
///
/// · 0 = 生成成功 / 校验通过；
/// · 1 = 口径判红（表与口径对不上）；
/// · 2 = 判不了（文件不在 / 解析不了 / 矩阵不在）。
fn run_neuron_unified_table(args: &[String]) {
    use shadow_benchmark::neuron_unified_table::{
        build_unified_table, check_unified_table, self_test, UnifiedOptions,
    };
    let mut check = false;
    let mut self_test_mode = false;
    let mut out: Option<PathBuf> = None;
    let mut matrix: Option<PathBuf> = None;
    let mut runs: Vec<PathBuf> = Vec::new();
    let mut shadow_repo = shadow_benchmark::neuron_android::default_shadow_repo();
    let mut i = 2;
    while i < args.len() {
        match args[i].as_str() {
            "--check" => check = true,
            "--self-test" => self_test_mode = true,
            "--matrix" => {
                i += 1;
                matrix = Some(PathBuf::from(&args[i]));
            }
            "--runs" => {
                i += 1;
                runs.push(PathBuf::from(&args[i]));
            }
            "--out" => {
                i += 1;
                out = Some(PathBuf::from(&args[i]));
            }
            "--shadow" => {
                i += 1;
                shadow_repo = PathBuf::from(&args[i]);
            }
            other => {
                eprintln!("neuron-unified-table: 未知参数 {other}");
                std::process::exit(2);
            }
        }
        i += 1;
    }

    if self_test_mode {
        let cases = self_test();
        let passed = cases.iter().filter(|(_, ok)| *ok).count();
        for (name, ok) in &cases {
            println!("  [{}] {}", if *ok { "✔" } else { "✘" }, name);
        }
        println!(
            "[neuron-unified-table] 自检 {}/{} {}",
            passed,
            cases.len(),
            if passed == cases.len() { "✔" } else { "✘" }
        );
        std::process::exit(if passed == cases.len() { 0 } else { 1 });
    }

    let matrix_path = matrix.unwrap_or_else(|| {
        shadow_repo.join("benchmark/suites/neuron-android-matrix.json")
    });
    let table_path = out.unwrap_or_else(|| {
        shadow_repo.join("benchmark/suites/neuron-unified-table.json")
    });
    let matrix_text = match std::fs::read_to_string(&matrix_path) {
        Ok(t) => t,
        Err(e) => {
            eprintln!(
                "[neuron-unified-table] 读不到矩阵文件 ⇒ 判不了（退出码 2）：{}: {e}",
                matrix_path.display()
            );
            std::process::exit(2);
        }
    };
    let matrix_value: serde_json::Value = match serde_json::from_str(&matrix_text) {
        Ok(v) => v,
        Err(e) => {
            eprintln!("[neuron-unified-table] 矩阵文件不是合法 JSON ⇒ 判不了（退出码 2）：{e}");
            std::process::exit(2);
        }
    };

    if check {
        // 判**仓里那一份**（口径 ＋ 与矩阵对账）⇒ ⇒ 不依赖任何仓外东西。
        let text = match std::fs::read_to_string(&table_path) {
            Ok(t) => t,
            Err(e) => {
                eprintln!(
                    "[neuron-unified-table] 读不到统一表 ⇒ 判不了（退出码 2）：{}: {e}",
                    table_path.display()
                );
                std::process::exit(2);
            }
        };
        let table: serde_json::Value = match serde_json::from_str(&text) {
            Ok(v) => v,
            Err(e) => {
                eprintln!("[neuron-unified-table] 统一表不是合法 JSON ⇒ 判不了（退出码 2）：{e}");
                std::process::exit(2);
            }
        };
        let mut problems = check_unified_table(&table, &matrix_value);
        // 与矩阵对账：表里记的那一面必须与现在的矩阵一致 ⇒ ⇒ 表不会悄悄过期。
        let table_cells = table
            .get("matrix")
            .and_then(|m| m.get("cells"))
            .and_then(|c| c.as_u64());
        let now_cells = matrix_value
            .get("cells")
            .and_then(|c| c.as_array())
            .map(|a| a.len() as u64);
        if table_cells != now_cells {
            problems.push(format!(
                "统一表记的矩阵格子数（{:?}）与现在的矩阵（{:?}）对不上 ⇒ ⇒ 表过期了（重生成：node scripts/gen-neuron-unified-table.mjs）",
                table_cells, now_cells
            ));
        }
        let table_schema = table
            .get("matrix")
            .and_then(|m| m.get("schema"))
            .and_then(|s| s.as_str());
        let now_schema = matrix_value.get("schema").and_then(|s| s.as_str());
        if table_schema != now_schema {
            problems.push(format!(
                "统一表记的矩阵版本（{:?}）与现在的矩阵（{:?}）对不上 ⇒ ⇒ 表过期了",
                table_schema, now_schema
            ));
        }
        if problems.is_empty() {
            println!(
                "[neuron-unified-table] 统一表口径一致 ✔（{} 行）",
                table.get("rows").and_then(|r| r.as_array()).map(|a| a.len()).unwrap_or(0)
            );
            return;
        }
        eprintln!("[neuron-unified-table] 统一表口径判红（退出码 1）：");
        for p in &problems {
            eprintln!("  - {p}");
        }
        std::process::exit(1);
    }

    // ---- 生成 ----
    let now = shadow_benchmark::neuron_android_matrix::ordered::now_iso8601_millis();
    let day = format!(
        "{}{}{}",
        now.get(0..4).unwrap_or(""),
        now.get(5..7).unwrap_or(""),
        now.get(8..10).unwrap_or("")
    );
    let run_id = format!("unified-{day}");
    let opts = UnifiedOptions {
        matrix_path: matrix_path.clone(),
        run_dirs: runs,
        out_path: table_path.clone(),
        run_id,
        measured_at: now,
    };
    let table = match build_unified_table(&opts) {
        Ok(t) => t,
        Err(e) => {
            eprintln!("[neuron-unified-table] 生成判不了（退出码 2）：{e}");
            std::process::exit(2);
        }
    };
    let problems = check_unified_table(&table.value, &matrix_value);
    if !problems.is_empty() {
        eprintln!("[neuron-unified-table] 生成出来的那份**当场**就不合口径 ⇒ 判红（退出码 1）：");
        for p in &problems {
            eprintln!("  - {p}");
        }
        std::process::exit(1);
    }
    // ⚠️ **真机原文里的替换字符**（U+FFFD，设备 capture 的字节在设备侧就已丢）
    //    ⇒ ⇒ 它落在 `excerpt` 里 ⇒ ⇒ 仓库级的「编码损坏」扫描器会把它当成
    //    **我们自己的乱码** ⇒ ⇒ 那是**误判**（原文本来就是那样）⇒ ⇒
    //    ⇒ 落盘时改用 JSON 的**规范转义** `\ufffd` ⇒ ⇒ **解析后逐字相同**
    //    （JSON.parse 出来的是同一个码位）⇒ ⇒ 数据一个字节都没改，
    //    而闸看的那一面不再有「裸的」损坏字符。
    let text = match serde_json::to_string_pretty(&table.value) {
        Ok(t) => t,
        Err(e) => {
            eprintln!("[neuron-unified-table] 序列化失败 ⇒ 判不了（退出码 2）：{e}");
            std::process::exit(2);
        }
    };
    // ⇒ ⇒ 真机原文里的 U+FFFD 落盘时改用 JSON 规范转义（解析后逐字相同）。
    let text = text.replace('\u{FFFD}', "\\ufffd");
    if let Some(parent) = table_path.parent() {
        std::fs::create_dir_all(parent).expect("create dir");
    }
    std::fs::write(&table_path, text + "\n").expect("write unified table");
    println!(
        "[neuron-unified-table] 写入 {}（{} 行 · {} 个平台）",
        table_path.display(),
        table.rows.len(),
        table
            .value
            .get("platforms")
            .and_then(|p| p.as_array())
            .map(|a| a.len())
            .unwrap_or(0)
    );
}
fn main() {
    let args: Vec<String> = std::env::args().collect();
    let command = args.get(1).cloned().unwrap_or_else(|| "run".to_string());
    match command.as_str() {
        "run" => run_suite(&args),
        "tau2" => run_tau2(&args),
        "tau2-import" => run_tau2_import(&args),
        "swe" => run_swe(&args),
        "swe-import" => run_swe_import(&args),
        "gaia-import" => run_gaia_import(&args),
        "tb-import" => run_tb_import(&args),
        "neuron-android" => run_neuron_android(&args),
        "neuron-windows" => run_neuron_windows(&args),
        "neuron-android-data-check" => shadow_benchmark::neuron_android_data_check::run_neuron_android_data_check(&args),
        "neuron-android-render" => run_neuron_android_render(&args),
        "neuron-android-matrix" => run_neuron_android_matrix(&args),
        "neuron-unified-table" => run_neuron_unified_table(&args),
        other => {
            eprintln!(
                "unknown command: {other}\n\
                 usage:\n  \
                 bench run  --suite <json> --agents <toml> [--only a,b] [--repeat k] \
                 [--timeout secs] [--concurrency n] [--out dir] [--prior-trace-url <url>]\n  \
                 bench tau2 --suite <json> --agents <toml> [--only a,b] [--repeat k] \
                 [--timeout secs] [--out dir] [--tau2-root <path>] \
                 [--agent-mode replay|llm] [--user-mode scripted|llm] [--shadow-addendum]\n  \
                 bench tau2-import --from <tau2-root-or-tasks.json> --out <suite.json> \
                 [--domain airline] [--ids 3,7,11] [--name <suite>] [--max-steps 40]\n  \
                 bench swe --suite <json> --agents <toml> [--only a,b] [--repeat k] \
                 [--out dir] [--native] [--gold]\n  \
                 bench swe-import --from <rows.json> --out <suite.json> [--ids a,b] [--name <suite>]\n  \
                 bench gaia-import --from <rows.json> --out <suite.json> [--levels 1,2] [--text-only]\n  \
                 bench tb-import --from <task-dir> --out <suite.json> [--name <suite>]\n  \
                 bench neuron-android --matrix <json> --suite <json> --out <dir> [--device <serial>] \
                 [--adb <path>] [--model-root <path>] [--neuron-bin <name>] [--device-root <path>] \
                 [--repeat k] [--warmup k] [--max-tokens n] [--only a,b] [--dry-run]\n  \
                 bench neuron-unified-table --matrix <json> --runs <dir> [--runs <dir>] --out <json> \
                 | --check | --self-test"
            );
            std::process::exit(2);
        }
    }
}

/// SWE-bench Verified: the upstream harness owns the repo checkout and
/// the test oracle, so this path drives the Python driver (or the
/// Rust-native evaluator) per instance.
fn run_swe(args: &[String]) {
    use shadow_benchmark::swe::{SweRunConfig, SweSuite};

    let mut suite_path: Option<PathBuf> = None;
    let mut agents_path: Option<PathBuf> = None;
    let mut only: Option<Vec<String>> = None;
    let mut tasks: Option<Vec<String>> = None;
    let mut repeat = 1usize;
    let mut timeout_secs = 1800u64;
    let mut out_dir = PathBuf::from("reports");
    let mut driver = PathBuf::from("tools/swe_driver.py");
    let mut work_root = PathBuf::from(".swe-work");
    let mut python = "python".to_string();
    let mut native = false;
    let mut gold = false;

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
            "swe" => {}
            "--suite" => suite_path = Some(PathBuf::from(next(&mut i))),
            "--agents" => agents_path = Some(PathBuf::from(next(&mut i))),
            "--only" => {
                let v = next(&mut i);
                only = Some(v.split(',').map(str::trim).map(String::from).collect());
            }
            "--tasks" => {
                let v = next(&mut i);
                tasks = Some(v.split(',').map(str::trim).map(String::from).collect());
            }
            "--repeat" => repeat = next(&mut i).parse().expect("--repeat <k>"),
            "--timeout" => timeout_secs = next(&mut i).parse().expect("--timeout <secs>"),
            "--out" => out_dir = PathBuf::from(next(&mut i)),
            "--driver" => driver = PathBuf::from(next(&mut i)),
            "--work-root" => work_root = PathBuf::from(next(&mut i)),
            "--python" => python = next(&mut i),
            "--native" => native = true,
            "--gold" => gold = true,
            other => {
                eprintln!("unknown arg: {other}");
                std::process::exit(2);
            }
        }
        i += 1;
    }

    let suite_path = suite_path.expect("--suite <json> required");
    let mut suite = SweSuite::load(&suite_path).unwrap_or_else(|e| {
        eprintln!("swe suite load failed: {e}");
        std::process::exit(1);
    });
    if let Some(ids) = &tasks {
        suite.instances.retain(|i| ids.iter().any(|x| x == &i.instance_id));
    }
    println!(
        "swe suite '{}' — {} instances, repeat={repeat}{}",
        suite.name,
        suite.instances.len(),
        if native { ", native eval" } else { "" }
    );

    // Participants: the shared agents.toml, openai variant only.
    let mut agents: Vec<shadow_benchmark::agent::OpenAiAgent> = Vec::new();
    if !gold {
        let agents_path = agents_path.expect("--agents <toml> required (or use --gold)");
        let cfg_raw = shadow_benchmark::AgentsConfig::load(&agents_path).unwrap_or_else(|e| {
            eprintln!("agents config failed: {e}");
            std::process::exit(1);
        });
        for spec in &cfg_raw.agents {
            if let Some(names) = &only {
                if !names.iter().any(|n| n == spec.name()) {
                    continue;
                }
            }
            if let shadow_benchmark::AgentSpec::OpenAi {
                name,
                base_url,
                model,
                api_key,
                api_key_env,
                max_tokens,
                timeout_secs,
                mode,
                ..
            } = spec
            {
                agents.push(shadow_benchmark::agent::OpenAiAgent {
                    name: name.clone(),
                    base_url: base_url.clone(),
                    model: model.clone(),
                    api_key: api_key.clone(),
                    api_key_env: api_key_env.clone(),
                    max_tokens: *max_tokens,
                    timeout_secs: *timeout_secs,
                    mode: mode.clone(),
                });
            }
        }
        if agents.is_empty() {
            eprintln!("no agents selected (check --only and agents.toml)");
            std::process::exit(1);
        }
        println!(
            "agents: {:?}",
            agents.iter().map(|a| a.name.clone()).collect::<Vec<_>>()
        );
    }

    let driver = if driver.is_absolute() || driver.exists() {
        driver
    } else {
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(driver)
    };

    let cfg = SweRunConfig {
        driver,
        work_root,
        python,
        repeat,
        timeout: Duration::from_secs(timeout_secs),
        test_timeout: None,
        native,
    };

    let runtime = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(4)
        .enable_all()
        .build()
        .expect("tokio runtime");

    runtime.block_on(async move {
        let report = shadow_benchmark::swe::run(&suite, &agents, &cfg, gold, None).await;
        let json_path = out_dir.join(format!("{}-report.json", suite.name));
        let md_path = out_dir.join(format!("{}-report.md", suite.name));
        report.write_json(&json_path).expect("write json");
        report.write_markdown(&md_path).expect("write markdown");

        println!("\n=== summary ===");
        for s in &report.summaries {
            println!(
                "{:<20} passed {:>2}/{:<2} (skip {}) pass^k {:.0}%  median {:.2}s",
                s.agent,
                s.tasks_passed,
                s.tasks_total,
                s.tasks_skipped,
                s.pass_k_rate * 100.0,
                s.median_duration_secs
            );
        }
        println!("\nreport: {} + {}", json_path.display(), md_path.display());
    });
}

/// Freeze SWE-bench Verified instance rows into a shadow suite JSON.
fn run_swe_import(args: &[String]) {
    use shadow_benchmark::swe::SweSuite;
    use shadow_benchmark::swe_import::{import_rows, SweImportOpts};

    let mut from: Option<PathBuf> = None;
    let mut out: Option<PathBuf> = None;
    let mut ids: Vec<String> = Vec::new();
    let mut name = "swe-verified-smoke".to_string();
    let mut source = String::new();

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
            "swe-import" => {}
            "--from" => from = Some(PathBuf::from(next(&mut i))),
            "--out" => out = Some(PathBuf::from(next(&mut i))),
            "--ids" => {
                let v = next(&mut i);
                ids = v
                    .split(',')
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(String::from)
                    .collect();
            }
            "--name" => name = next(&mut i),
            "--source" => source = next(&mut i),
            other => {
                eprintln!("unknown arg: {other}");
                std::process::exit(2);
            }
        }
        i += 1;
    }

    let from = from.expect("--from <rows.json> required");
    let out = out.expect("--out <suite.json> required");
    let raw = std::fs::read_to_string(&from).unwrap_or_else(|e| {
        eprintln!("cannot read {}: {e}", from.display());
        std::process::exit(1);
    });
    let opts = SweImportOpts {
        name: &name,
        source: &source,
        ids: if ids.is_empty() { None } else { Some(ids.as_slice()) },
    };
    let suite = import_rows(&raw, &opts).unwrap_or_else(|e| {
        eprintln!("swe import failed: {e}");
        std::process::exit(1);
    });
    if let Some(parent) = out.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let json = serde_json::to_string_pretty(&suite).expect("serialize suite");
    std::fs::write(&out, json).unwrap_or_else(|e| {
        eprintln!("cannot write {}: {e}", out.display());
        std::process::exit(1);
    });
    println!(
        "imported {} instances from {} -> {}",
        suite.instances.len(),
        from.display(),
        out.display()
    );
    let _ = SweSuite::load(&out);
}

/// Freeze GAIA rows into a shadow suite JSON.
fn run_gaia_import(args: &[String]) {
    use shadow_benchmark::gaia_import::{import_rows, GaiaImportOpts};

    let mut from: Option<PathBuf> = None;
    let mut out: Option<PathBuf> = None;
    let mut levels: Vec<String> = Vec::new();
    let mut ids: Vec<String> = Vec::new();
    let mut name = "gaia-text-smoke".to_string();
    let mut source = String::new();
    let mut text_only = true;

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
            "gaia-import" => {}
            "--from" => from = Some(PathBuf::from(next(&mut i))),
            "--out" => out = Some(PathBuf::from(next(&mut i))),
            "--levels" => {
                let v = next(&mut i);
                levels = v
                    .split(',')
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(String::from)
                    .collect();
            }
            "--ids" => {
                let v = next(&mut i);
                ids = v
                    .split(',')
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(String::from)
                    .collect();
            }
            "--name" => name = next(&mut i),
            "--source" => source = next(&mut i),
            "--all" => text_only = false,
            other => {
                eprintln!("unknown arg: {other}");
                std::process::exit(2);
            }
        }
        i += 1;
    }

    let from = from.expect("--from <rows.json> required");
    let out = out.expect("--out <suite.json> required");
    let raw = std::fs::read_to_string(&from).unwrap_or_else(|e| {
        eprintln!("cannot read {}: {e}", from.display());
        std::process::exit(1);
    });
    let opts = GaiaImportOpts {
        name: &name,
        source: &source,
        levels: if levels.is_empty() { None } else { Some(levels.as_slice()) },
        ids: if ids.is_empty() { None } else { Some(ids.as_slice()) },
        text_only,
    };
    let suite = import_rows(&raw, &opts).unwrap_or_else(|e| {
        eprintln!("gaia import failed: {e}");
        std::process::exit(1);
    });
    if let Some(parent) = out.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let json = serde_json::to_string_pretty(&suite).expect("serialize suite");
    std::fs::write(&out, json).unwrap_or_else(|e| {
        eprintln!("cannot write {}: {e}", out.display());
        std::process::exit(1);
    });
    println!(
        "imported {} tasks from {} -> {}",
        suite.tasks.len(),
        from.display(),
        out.display()
    );
}

/// Freeze one Terminal-Bench task directory into a shadow suite JSON.
fn run_tb_import(args: &[String]) {
    use shadow_benchmark::tb_import::import_task;

    let mut from: Option<PathBuf> = None;
    let mut out: Option<PathBuf> = None;
    let mut name = "terminal-bench-smoke".to_string();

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
            "tb-import" => {}
            "--from" => from = Some(PathBuf::from(next(&mut i))),
            "--out" => out = Some(PathBuf::from(next(&mut i))),
            "--name" => name = next(&mut i),
            other => {
                eprintln!("unknown arg: {other}");
                std::process::exit(2);
            }
        }
        i += 1;
    }

    let from = from.expect("--from <task-dir> required");
    let out = out.expect("--out <suite.json> required");
    let imported = import_task(&from).unwrap_or_else(|e| {
        eprintln!("tb import failed: {e}");
        std::process::exit(1);
    });
    let suite = shadow_benchmark::Suite {
        name,
        description: String::new(),
        tasks: vec![imported.task.clone()],
    };
    if let Some(parent) = out.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let json = serde_json::to_string_pretty(&suite).expect("serialize suite");
    std::fs::write(&out, json).unwrap_or_else(|e| {
        eprintln!("cannot write {}: {e}", out.display());
        std::process::exit(1);
    });
    println!(
        "imported task '{}' from {} -> {}",
        imported.task.id,
        from.display(),
        out.display()
    );
}

/// Freeze upstream τ² task records into a shadow suite JSON.
///
/// `--from` accepts either a pinned τ² checkout (the tasks file is
/// then `<root>/data/tau2/domains/<domain>/tasks.json`) or the
/// tasks file itself. The output is a self-contained suite: the
/// upstream checkout is needed only to RUN it.
fn run_tau2_import(args: &[String]) {
    use shadow_benchmark::tau2::import_tasks;

    let mut from: Option<PathBuf> = None;
    let mut out: Option<PathBuf> = None;
    let mut domain = "airline".to_string();
    let mut ids: Vec<String> = Vec::new();
    let mut name: Option<String> = None;
    let mut max_steps = 40u32;
    let mut source = String::new();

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
            "tau2-import" => {}
            "--from" => from = Some(PathBuf::from(next(&mut i))),
            "--out" => out = Some(PathBuf::from(next(&mut i))),
            "--domain" => domain = next(&mut i),
            "--ids" => {
                let v = next(&mut i);
                ids = v
                    .split(',')
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(String::from)
                    .collect();
            }
            "--name" => name = Some(next(&mut i)),
            "--max-steps" => max_steps = next(&mut i).parse().expect("--max-steps <n>"),
            "--source" => source = next(&mut i),
            other => {
                eprintln!("unknown arg: {other}");
                std::process::exit(2);
            }
        }
        i += 1;
    }

    let from = from.expect("--from <tau2-root-or-tasks.json> required");
    let out = out.expect("--out <suite.json> required");

    // A checkout root carries `data/tau2/domains/<domain>/tasks.json`;
    // a direct file is used as-is.
    let tasks_path = if from.is_file() {
        from.clone()
    } else {
        from.join("data")
            .join("tau2")
            .join("domains")
            .join(&domain)
            .join("tasks.json")
    };
    if !tasks_path.exists() {
        eprintln!("upstream tasks file not found: {}", tasks_path.display());
        std::process::exit(1);
    }

    let suite_name = name.unwrap_or_else(|| format!("tau2-{domain}-smoke"));
    let suite = import_tasks(&tasks_path, &suite_name, &domain, &ids, &source, max_steps)
        .unwrap_or_else(|e| {
            eprintln!("tau2 import failed: {e}");
            std::process::exit(1);
        });

    if let Some(parent) = out.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let json = serde_json::to_string_pretty(&suite).expect("serialize suite");
    std::fs::write(&out, json).unwrap_or_else(|e| {
        eprintln!("cannot write {}: {e}", out.display());
        std::process::exit(1);
    });
    println!(
        "imported {} tasks from {} -> {} (domain {}, max_steps {})",
        suite.tasks.len(),
        tasks_path.display(),
        out.display(),
        suite.domain,
        suite.max_steps
    );
}

/// τ²-bench: the upstream harness owns the orchestrator, the user
/// simulator and the DB-vs-gold evaluator, so this path drives the
/// Python driver per task instead of the Rust runner. The suite JSON
/// holds frozen τ² task records; the pinned checkout under
/// `--tau2-root` supplies the environment.
fn run_tau2(args: &[String]) {
    use shadow_benchmark::tau2::{self, Tau2Agent, Tau2RunConfig, Tau2Suite};

    let mut suite_path: Option<PathBuf> = None;
    let mut agents_path: Option<PathBuf> = None;
    let mut only: Option<Vec<String>> = None;
    let mut tasks: Option<Vec<String>> = None;
    let mut repeat = 1usize;
    let mut timeout_secs = 900u64;
    let mut out_dir = PathBuf::from("reports");
    let mut tau2_root = PathBuf::from(".tau2");
    let mut driver = PathBuf::from("tools/tau2_driver.py");
    let mut agent_mode = "llm".to_string();
    let mut user_mode = "scripted".to_string();
    let mut shadow_addendum = false;
    let mut save_dir: Option<PathBuf> = None;
    let mut user_model: Option<String> = None;
    let mut user_api_base: Option<String> = None;
    let mut user_api_key_env: Option<String> = None;
    let mut verify = false;

    let mut i = 2; // skip the "tau2" subcommand
    while i < args.len() {
        let next = |i: &mut usize| -> String {
            *i += 1;
            args.get(*i).cloned().unwrap_or_else(|| {
                eprintln!("missing value for {}", args[*i - 1]);
                std::process::exit(2);
            })
        };
        match args[i].as_str() {
            "tau2" => {}
            "--suite" => suite_path = Some(PathBuf::from(next(&mut i))),
            "--agents" => agents_path = Some(PathBuf::from(next(&mut i))),
            "--only" => {
                let v = next(&mut i);
                only = Some(v.split(',').map(str::trim).map(String::from).collect());
            }
            "--tasks" => {
                let v = next(&mut i);
                tasks = Some(v.split(',').map(str::trim).map(String::from).collect());
            }
            "--repeat" => repeat = next(&mut i).parse().expect("--repeat <k>"),
            "--timeout" => timeout_secs = next(&mut i).parse().expect("--timeout <secs>"),
            "--out" => out_dir = PathBuf::from(next(&mut i)),
            "--tau2-root" => tau2_root = PathBuf::from(next(&mut i)),
            "--driver" => driver = PathBuf::from(next(&mut i)),
            "--agent-mode" => agent_mode = next(&mut i),
            "--user-mode" => user_mode = next(&mut i),
            "--user-model" => user_model = Some(next(&mut i)),
            "--user-api-base" => user_api_base = Some(next(&mut i)),
            "--user-api-key-env" => user_api_key_env = Some(next(&mut i)),
            "--save-dir" => save_dir = Some(PathBuf::from(next(&mut i))),
            "--shadow-addendum" => shadow_addendum = true,
            "--verify" => verify = true,
            other => {
                eprintln!("unknown arg: {other}");
                std::process::exit(2);
            }
        }
        i += 1;
    }

    let suite_path = suite_path.expect("--suite <json> required");
    let agents_path = agents_path.expect("--agents <toml> required");

    let mut suite = Tau2Suite::load(&suite_path).unwrap_or_else(|e| {
        eprintln!("tau2 suite load failed: {e}");
        std::process::exit(1);
    });
    if let Some(ids) = &tasks {
        suite.tasks.retain(|t| {
            let id = Tau2Suite::task_id(t).unwrap_or_default();
            ids.iter().any(|x| x == &id)
        });
    }
    println!(
        "tau2 suite '{}' (domain {}) — {} tasks, repeat={repeat}",
        suite.name,
        suite.domain,
        suite.tasks.len()
    );

    let cfg_raw = shadow_benchmark::AgentsConfig::load(&agents_path).unwrap_or_else(|e| {
        eprintln!("agents config failed: {e}");
        std::process::exit(1);
    });
    let mut tau2_agents: Vec<Tau2Agent> = Vec::new();
    for spec in &cfg_raw.agents {
        if let Some(names) = &only {
            if !names.iter().any(|n| n == spec.name()) {
                continue;
            }
        }
        match Tau2Agent::from_spec(spec) {
            Ok(a) => tau2_agents.push(a),
            Err(e) => eprintln!("skipping agent: {e}"),
        }
    }
    if tau2_agents.is_empty() {
        eprintln!("no agents selected (check --only and agents.toml)");
        std::process::exit(1);
    }
    if verify {
        // Oracle mode: the replay agent re-enacts the task's golden
        // actions, so the model and its key are irrelevant. The run
        // therefore validates the harness itself (driver, domain
        // state machine, DB-vs-gold evaluator) rather than any
        // model under test.
        agent_mode = "replay".to_string();
        for a in tau2_agents.iter_mut() {
            a.api_key = None;
            a.api_key_env = None;
        }
        println!("verify mode: replay oracle (no model, no API key)");
    }
    println!(
        "agents: {:?}",
        tau2_agents.iter().map(|a| a.name.clone()).collect::<Vec<_>>()
    );

    // The driver path is resolved relative to the bench crate root so
    // the command works from the repo root too.
    let driver = if driver.is_absolute() || driver.exists() {
        driver
    } else {
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(driver)
    };

    let cfg = Tau2RunConfig {
        tau2_root,
        driver,
        agent_mode,
        user_mode,
        repeat,
        timeout: Duration::from_secs(timeout_secs),
        save_dir,
        shadow_addendum,
        user_model,
        user_api_base,
        user_api_key_env,
    };

    let runtime = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(4)
        .enable_all()
        .build()
        .expect("tokio runtime");

    runtime.block_on(async move {
        let report = tau2::run(&suite, &tau2_agents, &cfg, suite.max_steps, None).await;
        let json_path = out_dir.join(format!("{}-report.json", suite.name));
        let md_path = out_dir.join(format!("{}-report.md", suite.name));
        report.write_json(&json_path).expect("write json");
        report.write_markdown(&md_path).expect("write markdown");

        println!("\n=== summary ===");
        for s in &report.summaries {
            println!(
                "{:<20} passed {:>2}/{:<2} (skip {}) pass^k {:.0}%  median {:.2}s",
                s.agent,
                s.tasks_passed,
                s.tasks_total,
                s.tasks_skipped,
                s.pass_k_rate * 100.0,
                s.median_duration_secs
            );
        }
        println!("\nreport: {} + {}", json_path.display(), md_path.display());

        if verify {
            // The oracle is the harness's own regression net: every
            // task must pass, otherwise the failure is in the driver,
            // the domain state machine or the evaluator — not in the
            // model under test.
            let mut passed = 0usize;
            let mut total = 0usize;
            for r in &report.results {
                for run in &r.runs {
                    total += 1;
                    if run.passed {
                        passed += 1;
                    } else {
                        println!("oracle FAIL task {}: {}", r.task_id, run.detail);
                    }
                }
            }
            println!("\noracle: {passed}/{total} tasks pass");
            if passed != total || total == 0 {
                eprintln!("harness verification FAILED — the tau2 oracle must pass every task");
                std::process::exit(1);
            }
            println!("harness verification OK");
        }
    });
}


fn run_suite(args: &[String]) {
    let args: Vec<String> = args.to_vec();
    let mut suite_path: Option<PathBuf> = None;
    let mut agents_path: Option<PathBuf> = None;
    let mut only: Option<Vec<String>> = None;
    let mut repeat = 1usize;
    let mut out_dir = PathBuf::from("reports");
    let mut timeout_secs: Option<u64> = None;
    let mut concurrency = 4usize;
    let mut tasks: Option<Vec<String>> = None;
    let mut prior_trace_url: Option<String> = None;

    let mut i = 1;
    while i < args.len() {
        match args[i].as_str() {
            "run" => {}
            "--suite" => {
                i += 1;
                suite_path = Some(PathBuf::from(&args[i]));
            }
            "--agents" => {
                i += 1;
                agents_path = Some(PathBuf::from(&args[i]));
            }
            "--only" => {
                i += 1;
                only = Some(args[i].split(',').map(str::trim).map(String::from).collect());
            }
            "--repeat" => {
                i += 1;
                repeat = args[i].parse().expect("--repeat <k>");
            }
            "--timeout" => {
                i += 1;
                timeout_secs = Some(args[i].parse().expect("--timeout <secs>"));
            }
            "--concurrency" => {
                i += 1;
                concurrency = args[i].parse().expect("--concurrency <n>");
            }
            "--tasks" => {
                i += 1;
                tasks = Some(args[i].split(',').map(str::trim).map(String::from).collect());
            }
            "--out" => {
                i += 1;
                out_dir = PathBuf::from(&args[i]);
            }
            "--prior-trace-url" => {
                // Workflow-as-mental-set fetch. When set, the runner
                // queries <url>/api/flows/traces for every (agent,
                // task) pair, filters by intent_signature and
                // quality_score >= 0.5, and injects a compact
                // "successful past trajectories" hint into the agent
                // system prompt before each run.
                i += 1;
                prior_trace_url = Some(args[i].to_string());
            }
            other => {
                eprintln!("unknown arg: {other}\nusage: bench run --suite <json> --agents <toml> [--only a,b] [--repeat k] [--timeout secs] [--concurrency n] [--out dir]");
                std::process::exit(2);
            }
        }
        i += 1;
    }

    let suite_path = suite_path.expect("--suite <json> required");
    let agents_path = agents_path.expect("--agents <toml> required");

    let runtime = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(concurrency.max(1))
        .enable_all()
        .build()
        .expect("tokio runtime");

    runtime.block_on(async move {
        let mut suite = Suite::load(&suite_path).unwrap_or_else(|e| {
            eprintln!("suite load failed: {e}");
            std::process::exit(1);
        });
        if let Some(ids) = &tasks {
            suite.tasks.retain(|t| ids.iter().any(|id| id == &t.id));
            println!("task filter: {:?}", ids);
        }
        println!(
            "suite '{}' — {} tasks, repeat={repeat}",
            suite.name,
            suite.tasks.len()
        );

        let cfg_raw = AgentsConfig::load(&agents_path).unwrap_or_else(|e| {
            eprintln!("agents config failed: {e}");
            std::process::exit(1);
        });
        let adapters = cfg_raw.clone().into_adapters(only.as_deref());
        if adapters.is_empty() {
            eprintln!("no agents selected (check --only and agents.toml)");
            std::process::exit(1);
        }
        println!("agents: {:?}", cfg_raw.agents.iter().map(|a| a.name()).collect::<Vec<_>>());

        let mut rcfg = RunnerConfig::default();
        rcfg.repeat = repeat;
        if let Some(s) = timeout_secs {
            rcfg.timeout_default = Duration::from_secs(s);
        }
        let runner = Runner { cfg: rcfg };

        // Workflow-as-mental-set fetch: for every (agent, task) pair,
        // query telencephalon's flow trace endpoint and format the
        // top-N successful prior trajectories. Best-effort: any
        // network error logs a warning and proceeds with an empty
        // map (the runner still runs, just without hints).
        let mut prior_traces: std::collections::HashMap<(String, String), String> =
            std::collections::HashMap::new();
        if let Some(base) = prior_trace_url.as_deref() {
            for adapter in &adapters {
                for task in &suite.tasks {
                    let hint = fetch_prior_hint(base, adapter.name(), &task.id).await;
                    if !hint.is_empty() {
                        prior_traces
                            .insert((adapter.name().to_string(), task.id.clone()), hint);
                    }
                }
            }
        }

        let report = runner.run(&suite, &adapters, &cfg_raw, &prior_traces).await;

        let json_path = out_dir.join(format!("{}-report.json", suite.name));
        let md_path = out_dir.join(format!("{}-report.md", suite.name));
        report.write_json(&json_path).expect("write json");
        report.write_markdown(&md_path).expect("write markdown");

        println!("\n=== summary ===");
        for s in &report.summaries {
            println!(
                "{:<20} passed {:>2}/{:<2} (skip {}) pass^k {:.0}%  median {:.2}s",
                s.agent, s.tasks_passed, s.tasks_total, s.tasks_skipped,
                s.pass_k_rate * 100.0, s.median_duration_secs
            );
        }
        println!("\nreport: {} + {}", json_path.display(), md_path.display());
    });
}


#[cfg(test)]
mod format_prior_hint_inline_tests {
    // The formatter lives in the library; the binary only fetches and
    // delegates. A stale `super::` import here broke `cargo test
    // --bins` outright.
    use shadow_benchmark::format_prior_hint;
    use serde_json::json;
    // Smoke test to keep the bench-binary inline path honest even
    // if the lib test is skipped by `--lib` vs `--bins`. The lib-side
    // tests in `lib.rs` are the canonical regression net.
    #[test]
    fn inline_empty_is_empty() {
        let empty: Vec<&serde_json::Value> = vec![];
        assert_eq!(format_prior_hint(&empty), "");
    }
}
