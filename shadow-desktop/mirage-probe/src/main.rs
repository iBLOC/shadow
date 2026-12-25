//! 桌面端数字人核心层 —— **承载级探针**（真 VRM 真跑）。
//!
//! ⚠️ **它 include 的是桌面端真正用的那份文件** —— #[path] 指到
//!    shadow-desktop/src-tauri/src/mirage_avatar_core.rs
//!    ⇒ ⇒ 验的不是「抄一份的实现」，是**产物里那一行**。
//!
//! ⚠️ **帧指纹用 FNV-1a 64** —— 与 mirage 侧那个 C 宿主**同一把尺子**
//!    ⇒ ⇒ 两边的读数可以对着看。
//!
//! ⚠️ **弹簧骨那一条** —— 上游 bevy_vrm 自带弹簧骨 ⇒ ⇒ 真模型上
//!    「同样输入」不保证逐字节相同（会漂几字节）⇒ ⇒ 默认**只报实测值**；
//!    传 --strict-same-frame 时才把「同样输入 ⇒ 同样指纹」当**硬判据**
//!    （那是给无弹簧骨的手术变体用的）。

#[path = "../../src-tauri/src/mirage_avatar_core.rs"]
mod core;

use core::{Avatar, AvatarPose};

/// FNV-1a 64 —— 与 mirage 侧那个 C 宿主同一把尺子（C 侧零依赖）。
fn fnv1a64(bytes: &[u8]) -> u64 {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for b in bytes {
        h ^= u64::from(*b);
        h = h.wrapping_mul(0x0000_0100_0000_01b3);
    }
    h
}

/// 两个帧**逐字节**差多少。
fn diff_bytes(a: &[u8], b: &[u8]) -> usize {
    a.iter().zip(b.iter()).filter(|(x, y)| x != y).count()
}

/// 帧落成 PNG —— 人眼能看一眼「画面真的变了」。
fn save_png(path: &str, width: u32, height: u32, rgba: &[u8]) {
    let buf = rgba.to_vec();
    match image::RgbaImage::from_raw(width, height, buf) {
        Some(img) => {
            if let Err(e) = img.save(path) {
                println!("PROBE_PNG_ERROR path={path} error={e}");
            }
        }
        None => println!("PROBE_PNG_ERROR path={path} error=尺寸对不上"),
    }
}

/// 判据台账 —— 最后一条红就退非 0。
struct Judge {
    failures: Vec<String>,
}

impl Judge {
    fn new() -> Self {
        Self { failures: Vec::new() }
    }

    fn check(&mut self, name: &str, ok: bool, detail: String) {
        println!("[{}] {name} —— {detail}", if ok { "PASS" } else { "FAIL" });
        if !ok {
            self.failures.push(name.to_string());
        }
    }

    fn note(&self, name: &str, detail: String) {
        println!("[INFO] {name} —— {detail}");
    }

    fn finish(&self) {
        println!("PROBE_FAILURES={}", self.failures.len());
        for f in &self.failures {
            println!("PROBE_FAILURE {f}");
        }
        if !self.failures.is_empty() {
            std::process::exit(1);
        }
        println!("PROBE_EXIT=0");
    }
}

fn main() {
    let strict = std::env::args().any(|a| a == "--strict-same-frame");
    let out_dir = std::env::var("PROBE_OUT").unwrap_or_else(|_| "out".to_string());
    let _ = std::fs::create_dir_all(&out_dir);

    let mut j = Judge::new();

    let model = core::find_model();
    println!(
        "PROBE_MODEL={}",
        model
            .as_ref()
            .map(|p| p.display().to_string())
            .unwrap_or_else(|| "<没找到模型>".to_string())
    );

    // 建数字人（第一次访问才建 —— GPU 冷启动 ＋ 着色器编译）。
    let t_build = std::time::Instant::now();
    let avatar = Avatar::shared();
    let mut guard = avatar.lock().unwrap_or_else(|e| e.into_inner());
    let status = guard.status();
    println!(
        "PROBE_STATUS ready={} width={} height={} model={:?} reason={:?} build_ms={}",
        status.ready,
        status.width,
        status.height,
        status.model,
        status.reason,
        t_build.elapsed().as_millis()
    );

    j.check(
        "模型载到了、渲染器起来了（status.ready）",
        status.ready,
        format!("reason={:?}", status.reason),
    );
    if !status.ready {
        j.finish();
        return;
    }

    // ── **取帧耗时分段（实测）** ──────────────────────────────────
    // ⚠️ **口径** —— 桌面端**真正用的那份**核心层（`#[path]` include）⇒ ⇒
    //    这里量到的就是产物里那一行代码的耗时 ⇒ ⇒ 不是「抄一份的实现」。
    // ⚠️ **每一段都是实测**（`Instant` 差值）⇒ ⇒ 不是推断。
    let n_frames = std::env::var("PROBE_FRAMES")
        .ok()
        .and_then(|s| s.parse::<usize>().ok())
        .unwrap_or(20);
    let mut rows: Vec<serde_json::Value> = Vec::new();
    for i in 0..n_frames {
        let t = std::time::Instant::now();
        let (_frame, profile) = match guard.frame_timed() {
            Ok(v) => v,
            Err(e) => {
                println!("PROBE_TIMED_ERROR {e}");
                break;
            }
        };
        let wall_us = t.elapsed().as_micros() as u64;
        rows.push(serde_json::json!({
            "i": i,
            "wall_us": wall_us,
            "profile": profile,
        }));
    }
    println!("PROBE_TIMED_JSON {}", serde_json::to_string(&rows).unwrap_or_default());
    if !rows.is_empty() {
        let pick = |f: &dyn Fn(&serde_json::Value) -> f64| -> (f64, f64, f64) {
            let mut xs: Vec<f64> = rows
                .iter()
                .map(|r| f(r))
                .filter(|v| v.is_finite())
                .collect();
            xs.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
            if xs.is_empty() {
                return (0.0, 0.0, 0.0);
            }
            (
                xs[0],
                xs[xs.len() / 2],
                xs[xs.len() - 1],
            )
        };
        let g = |r: &serde_json::Value, path: &[&str]| -> f64 {
            let mut cur = r;
            for p in path {
                match cur.get(*p) {
                    Some(v) => cur = v,
                    None => return f64::NAN,
                }
            }
            cur.as_f64().unwrap_or(f64::NAN)
        };
        let (mn, md, mx) = pick(&|r| g(r, &["wall_us"]));
        println!(
            "PROBE_TIMED_SUMMARY n={} wall_us min={:.0} median={:.0} max={:.0} implied_fps={:.2}",
            rows.len(),
            mn,
            md,
            mx,
            if md > 0.0 { 1_000_000.0 / md } else { 0.0 }
        );
        for (name, path) in [
            ("render_us", vec!["profile", "renderUs"]),
            ("natural_us", vec!["profile", "naturalUs"]),
            ("core_total_us", vec!["profile", "coreTotalUs"]),
            ("m_total_us", vec!["profile", "mirage", "totalUs"]),
            ("m_capture_us", vec!["profile", "mirage", "captureUs"]),
            ("m_update_us", vec!["profile", "mirage", "updateUs"]),
            ("m_poll_us", vec!["profile", "mirage", "pollUs"]),
            ("m_sleep_us", vec!["profile", "mirage", "sleepUs"]),
            ("m_mpsc_us", vec!["profile", "mirage", "mpscUs"]),
            ("m_copy_us", vec!["profile", "mirage", "copyUs"]),
        ] {
            let (mn, md, mx) = pick(&|r| g(r, &path));
            println!("PROBE_SEG {name} min={:.0} median={:.0} max={:.0}", mn, md, mx);
        }
        let it = pick(&|r| g(r, &["profile", "mirage", "iterations"]));
        println!("PROBE_SEG iterations min={:.0} median={:.0} max={:.0}", it.0, it.1, it.2);
    }

    // 帧 1 —— 中性。
    let t1 = std::time::Instant::now();
    let f1 = match guard.frame() {
        Ok(f) => f,
        Err(e) => {
            println!("PROBE_FRAME_1_ERROR {e}");
            j.finish();
            return;
        }
    };
    let fp1 = fnv1a64(&f1.rgba);
    println!(
        "PROBE_FRAME_1 bytes={} elapsed_ms={} fp={fp1:016x}",
        f1.rgba.len(),
        t1.elapsed().as_millis()
    );
    let expect_len = (core::FRAME_WIDTH * core::FRAME_HEIGHT * 4) as usize;
    j.check(
        "帧就是桌面端那一张（尺寸与字节数都由 FRAME_WIDTH/FRAME_HEIGHT 算出来）",
        f1.width == core::FRAME_WIDTH && f1.height == core::FRAME_HEIGHT && f1.rgba.len() == expect_len,
        format!("w={} h={} bytes={}", f1.width, f1.height, f1.rgba.len()),
    );
    save_png(
        &format!("{out_dir}/01-neutral.png"),
        f1.width,
        f1.height,
        &f1.rgba,
    );

    // 帧 2 —— **同样输入**。
    let f2 = match guard.frame() {
        Ok(f) => f,
        Err(e) => {
            println!("PROBE_FRAME_2_ERROR {e}");
            j.finish();
            return;
        }
    };
    let fp2 = fnv1a64(&f2.rgba);
    let d_same = diff_bytes(&f1.rgba, &f2.rgba);
    println!("PROBE_SAME_INPUT diff_bytes={d_same} fp1={fp1:016x} fp2={fp2:016x}");
    if strict {
        j.check(
            "同样输入 ⇒ 同样帧指纹（逐字节相同）",
            fp1 == fp2 && d_same == 0,
            format!("diff_bytes={d_same}"),
        );
    } else {
        j.note(
            "同样输入的帧漂移",
            format!(
                "{d_same} 字节（真模型有上游弹簧骨 ⇒ 这是上游固有，不是桌面端；                 用手术变体 ＋ --strict-same-frame 才当硬判据）"
            ),
        );
    }

    // 驱骨 —— 右臂绕 Z ＋70 度。
    let pose = AvatarPose {
        bone: "RightUpperArm".to_string(),
        euler: [0.0, 0.0, 70.0],
    };
    if let Err(e) = guard.set_pose(&pose) {
        println!("PROBE_POSE_ERROR {e}");
        j.finish();
        return;
    }
    let f3 = match guard.frame() {
        Ok(f) => f,
        Err(e) => {
            println!("PROBE_FRAME_3_ERROR {e}");
            j.finish();
            return;
        }
    };
    let fp3 = fnv1a64(&f3.rgba);
    let d_pose = diff_bytes(&f1.rgba, &f3.rgba);
    println!("PROBE_POSE diff_bytes={d_pose} fp={fp3:016x}");
    j.check(
        "驱骨后画面真的变了（不是 rc=0 就算数）",
        d_pose > 0,
        format!("diff_bytes={d_pose}"),
    );
    j.check(
        "驱骨后帧指纹变了",
        fp3 != fp1,
        format!("{fp1:016x} → {fp3:016x}"),
    );
    save_png(&format!("{out_dir}/02-pose.png"), f3.width, f3.height, &f3.rgba);

    // 复位 —— 回中性。
    if let Err(e) = guard.reset() {
        println!("PROBE_RESET_ERROR {e}");
        j.finish();
        return;
    }
    let f4 = match guard.frame() {
        Ok(f) => f,
        Err(e) => {
            println!("PROBE_FRAME_4_ERROR {e}");
            j.finish();
            return;
        }
    };
    let fp4 = fnv1a64(&f4.rgba);
    let d_reset_vs_pose = diff_bytes(&f3.rgba, &f4.rgba);
    let d_reset_vs_neutral = diff_bytes(&f1.rgba, &f4.rgba);
    println!(
        "PROBE_RESET diff_vs_pose={d_reset_vs_pose} diff_vs_neutral={d_reset_vs_neutral} fp={fp4:016x}"
    );
    j.check(
        "复位把姿态清掉了（与驱骨帧不同）",
        d_reset_vs_pose > 0,
        format!("diff_bytes={d_reset_vs_pose}"),
    );
    j.check(
        "复位后回到中性附近（与中性帧差 < 全帧 1%）",
        (d_reset_vs_neutral as f64) < (f1.rgba.len() as f64 * 0.01),
        format!("diff_bytes={d_reset_vs_neutral}"),
    );
    save_png(&format!("{out_dir}/03-reset.png"), f4.width, f4.height, &f4.rgba);

    // 播动作 —— 右臂抬手。
    if let Err(e) = guard.play_motion() {
        println!("PROBE_MOTION_ERROR {e}");
        j.finish();
        return;
    }
    let f5 = match guard.frame() {
        Ok(f) => f,
        Err(e) => {
            println!("PROBE_FRAME_5_ERROR {e}");
            j.finish();
            return;
        }
    };
    let fp5 = fnv1a64(&f5.rgba);
    let d_motion = diff_bytes(&f4.rgba, &f5.rgba);
    println!("PROBE_MOTION diff_bytes={d_motion} fp={fp5:016x}");
    j.check(
        "播动作后画面真的变了",
        d_motion > 0,
        format!("diff_bytes={d_motion}"),
    );
    j.check(
        "播动作后帧指纹变了",
        fp5 != fp4,
        format!("{fp4:016x} → {fp5:016x}"),
    );
    save_png(&format!("{out_dir}/04-motion.png"), f5.width, f5.height, &f5.rgba);

    // 停动作 —— 回静止。
    if let Err(e) = guard.reset() {
        println!("PROBE_STOP_ERROR {e}");
        j.finish();
        return;
    }
    let f6 = match guard.frame() {
        Ok(f) => f,
        Err(e) => {
            println!("PROBE_FRAME_6_ERROR {e}");
            j.finish();
            return;
        }
    };
    let d_stop = diff_bytes(&f5.rgba, &f6.rgba);
    println!("PROBE_STOP diff_bytes={d_stop} fp={:016x}", fnv1a64(&f6.rgba));
    j.check(
        "停掉动作后画面回到静止（与动作帧不同）",
        d_stop > 0,
        format!("diff_bytes={d_stop}"),
    );
    save_png(&format!("{out_dir}/05-stopped.png"), f6.width, f6.height, &f6.rgba);

    j.finish();
}
