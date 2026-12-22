//! 真机探针 —— 枚举相机 ＋ 每台各采一帧存盘。
//!
//! 用法：`cargo run --release --example camera_probe -- <输出目录>`
//! 输出：枚举清单（id／label／transport）＋ 每台一张 `<id>.jpg`。
//! 读数用途：枚举出真实 USB 相机、每台真出帧（尺寸在 JPEG 里）、
//! 点名采帧绕开虚拟相机的抢位。

#[cfg(target_os = "windows")]
fn main() {
    let out_dir = std::env::args()
        .nth(1)
        .unwrap_or_else(|| std::env::temp_dir().to_string_lossy().to_string());

    let backend = shadow_desktop_lib::camera::backend();
    let devs = match backend.enumerate() {
        Ok(d) => d,
        Err(e) => {
            eprintln!("ENUMERATE-FAILED code={} msg={}", e.code(), e);
            std::process::exit(2);
        }
    };
    if devs.is_empty() {
        eprintln!("NO-CAMERA");
        std::process::exit(3);
    }
    for d in &devs {
        println!(
            "DEV id={} label={:?} kind={} transport={} path={}",
            d.device_id,
            d.label,
            d.kind,
            d.transport,
            d.platform_path.as_deref().unwrap_or("")
        );
        // 原生档位表（真机读数：相机到底有哪些档）
        match backend.formats(Some(&d.device_id)) {
            Ok(fmts) => {
                let joined = fmts
                    .iter()
                    .map(|f| format!("{}x{}@{}", f.width, f.height, f.subtype))
                    .collect::<Vec<_>>()
                    .join(", ");
                println!("FORMATS id={} n={} [{}]", d.device_id, fmts.len(), joined);
            }
            Err(e) => println!("FORMATS-FAILED id={} code={} msg={}", d.device_id, e.code(), e),
        }
    }
    for d in &devs {
        match backend.capture(Some(&d.device_id)) {
            Ok(f) => {
                let bytes = base64_decode(&f.jpeg_b64);
                let path = std::path::Path::new(&out_dir).join(format!("{}.jpg", d.device_id));
                let wrote = std::fs::write(&path, &bytes).is_ok();
                println!(
                    "FRAME id={} label={:?} {}x{} bytes={} saved={} path={}",
                    d.device_id,
                    f.label,
                    f.width,
                    f.height,
                    bytes.len(),
                    wrote,
                    path.display()
                );
            }
            Err(e) => println!("FRAME-FAILED id={} code={} msg={}", d.device_id, e.code(), e),
        }
    }
}

#[cfg(not(target_os = "windows"))]
fn main() {
    let backend = shadow_desktop_lib::camera::backend();
    match backend.enumerate() {
        Err(e) => println!("UNSUPPORTED code={} msg={}", e.code(), e),
        Ok(d) => println!("UNEXPECTED-OK {d:?}"),
    }
}

// 例子自带 base64 解码，避免为探针加任何依赖。
#[cfg(target_os = "windows")]
fn base64_decode(s: &str) -> Vec<u8> {
    const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = Vec::new();
    let mut acc = 0u32;
    let mut bits = 0u32;
    for c in s.bytes() {
        if c == b'=' || c == b'\n' || c == b'\r' {
            continue;
        }
        let v = match T.iter().position(|t| *t == c) {
            Some(v) => v as u32,
            None => break,
        };
        acc = (acc << 6) | v;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((acc >> bits) as u8);
        }
    }
    out
}

#[cfg(not(target_os = "windows"))]
fn base64_decode(_s: &str) -> Vec<u8> {
    Vec::new()
}
