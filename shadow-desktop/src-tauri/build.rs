// **构建时间（UTC）→ `YYYY-MM-DDTHH:MM:SSZ`**。
//
// ⚠️ 零依赖（不为一个时间戳引 chrono）。civil-from-days 算法与
// `src/app_info.rs::format_utc` 同一段（那边带判据，这边是镜像）。
fn utc_now_string() -> String {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let days = (secs / 86_400) as i64;
    let secs_of_day = secs % 86_400;
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if m <= 2 { y + 1 } else { y };
    format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}Z",
        year,
        m,
        d,
        secs_of_day / 3_600,
        (secs_of_day % 3_600) / 60,
        secs_of_day % 60
    )
}

// ⚠️ **「内嵌前端在不在」那一格的实现住在 `build_gate.rs`**
// ⇒ ⇒ 它**不依赖 tauri_build** ⇒ ⇒ 可以被 `rustc --test` 单独编、单独跑
// ⇒ ⇒ 判据直接钉它 ⇒ ⇒ 而这里 `include!` **同一份** ⇒ ⇒ 一处写、两处读。
// ⚠️ **为什么是 `#[path] mod` 而不是 `include!`** —— `include!` 把文件内容
// ⇒ ⇒ 展开到调用点，而 `build_gate.rs` 开头是 `//!` **内层文档注释**
// ⇒ ⇒ 内层文档注释只许出现在模块**文本开头** ⇒ ⇒ 经 `include!` 展开后
// ⇒ ⇒ rustc 报 `E0753: expected outer doc comment` ⇒ ⇒ **整个 build.rs 编不过**
// ⇒ ⇒ `#[path] mod` 是模块级挂载 ⇒ ⇒ `//!` 合法 ⇒ ⇒ 两边都编得过
// ⇒ ⇒ 而**文件仍是同一份** ⇒ ⇒ 一处写、两处读 ⇒ ⇒ 不会漂。
#[path = "build_gate.rs"]
mod build_gate;

fn main() {
    // ⚠️ **闸的输入变了 ⇒ ⇒ 得重跑** —— 本文件打印了 `rerun-if-env-changed`
    // ⇒ ⇒ 那会让 cargo **不再**按「包内任一文件变了就重跑」来触发
    // ⇒ ⇒ ⇒ ⇒ 这里必须**显式**把 `build_gate.rs` 登记进去。
    println!("cargo:rerun-if-changed=build_gate.rs");
    // ⚠️ **先查内嵌前端在不在** —— 不在 ⇒ ⇒ release 档**编不出来**
    // ⇒ ⇒ 而不是编出一个「能启动、界面却是别人的」的 exe。
    // ⚠️ **判据在 `build_gate.rs` 里**（`rustc --test` 可单独跑）
    // ⇒ ⇒ 这里用 `#[path] mod` 挂**同一份** ⇒ ⇒ 一处写、两处读 ⇒ ⇒ 不会漂。
    let profile = std::env::var("PROFILE").unwrap_or_default();
    let manifest_dir = std::path::PathBuf::from(
        std::env::var("CARGO_MANIFEST_DIR")
            .unwrap_or_else(|e| panic!("读不到 CARGO_MANIFEST_DIR（{}）⇒ ⇒ 判不了内嵌前端在不在", e)),
    );
    if let Err(msg) = build_gate::ensure_release_frontend_present(&profile, &manifest_dir) {
        panic!("{}", msg);
    }
    // Windows test binaries need the Common-Controls v6 side-by-side
    // dependency in their manifest. tauri-build embeds that manifest
    // into the `bin` target only, so `cargo test` exes load the plain
    // System32 comctl32 5.82 — which doesn't export TaskDialogIndirect
    // (pulled in by the muda/tao menu stack) — and die at load with
    // STATUS_ENTRYPOINT_NOT_FOUND (0xc0000139) before any test runs.
    // Declaring the dependency here makes the loader resolve comctl32
    // from WinSxS v6 for test binaries too.
    #[cfg(windows)]
    {
        println!("cargo:rustc-link-arg-tests=/MANIFEST:EMBED");
        println!(
            "cargo:rustc-link-arg-tests=/MANIFESTDEPENDENCY:type='win32' \
             name='Microsoft.Windows.Common-Controls' version='6.0.0.0' \
             publicKeyToken='6595b64144ccf1df' language='*' \
             processorArchitecture='*'"
        );
    }

    // ── 「应用信息」卡（设置 → 系统）的编译期事实 ─────────────────────
    // `app_info.rs::app_build_info` 用 `option_env!` 读这两枚。
    // ⚠️ 外部同名变量可覆盖（可复现构建注入固定值）。
    // ⚠️ tauri_build 自己会打它那族 rerun-if-changed（conf／icons／资源）
    //    ⇒ ⇒ 这里追加的两枚 env 监听与它是**并集**，不会顶掉原有监听。
    println!("cargo:rerun-if-env-changed=SHADOW_BUILD_TIME");
    println!("cargo:rerun-if-env-changed=SHADOW_BUILD_COMMIT");
    let build_time = std::env::var("SHADOW_BUILD_TIME").unwrap_or_else(|_| utc_now_string());
    println!("cargo:rustc-env=SHADOW_BUILD_TIME={}", build_time);
    // git 短提交 —— 取不到（无 .git／git 不在 PATH）⇒ `unknown`，
    // **不许让构建红**，也不许编一个假哈希。
    let build_commit = std::env::var("SHADOW_BUILD_COMMIT").unwrap_or_else(|_| {
        std::process::Command::new("git")
            .args(["rev-parse", "--short", "HEAD"])
            .output()
            .ok()
            .filter(|o| o.status.success())
            .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "unknown".to_string())
    });
    println!("cargo:rustc-env=SHADOW_BUILD_COMMIT={}", build_commit);

    tauri_build::build()
}
