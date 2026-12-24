//! 判据：**真驱动**（mirage-core 的 `ResonanceDriver`）上的那把尺子。
//!
//! ## 为什么有这一份（而 TS 侧还有一份镜像）
//!
//! ⚠️ **TS 侧那份**（`src/lib/__tests__/mirageLipsync.criterion.test.ts`）跑的是
//! 驱动的 **TypeScript 镜像** —— 那一刀**不开编译窗**（本机一次只编一把刀），
//! 而镜像只能证明**算法**、证不了 **Rust 二进制**。
//!
//! ⇒ ⇒ 这一份是**真驱动**上的**同一把判据**（同一段真 TTS PCM、同样的四条断言）
//! ⇒ ⇒ 等编译窗时跑它 ⇒ ⇒ 「判据绿」才从「算法绿」升级成「驱动绿」。
//!
//! ## 夹具
//!
//! `fixtures/voxcpm-rust-0.5b-device.wav` —— **我们自己那套 Rust VoxCPM 0.5B**
//! 在设备档跑出来的**真实语音输出**（16 kHz／单声道／16 bit，1.44 s）。
//! ⇒ ⇒ **真 TTS PCM**，不是正弦音、不是拼出来的假语音。

use mirage_embed::Mirage;

/// 夹具（真 TTS 输出）。
const FIXTURE: &[u8] =
    include_bytes!("../../src/lib/__tests__/fixtures/voxcpm-rust-0.5b-device.wav");

/// 驱动要的采样率（桌面端建 mirage 时给的就是这个）。
const SAMPLE_RATE: u32 = 16_000;
/// 取帧步长（40 ms）。
const STEP_SECS: f64 = 0.04;
/// 静音门限（与驱动同一个）。
const SILENCE_RMS: f64 = 0.008;
/// 夹具前后各补多少毫秒**数字静音**（让「静音段」成为可断言的一格）。
const PAD_MS: usize = 200;
/// 两条包络的相关系数下限（权重包络被增益整流过 ⇒ ⇒ 上限本就低于 1）。
const MIN_CORRELATION: f64 = 0.85;

/// WAV（16 bit 单声道）⇒ (采样率, i16 采样)。
fn read_wav_mono16(bytes: &[u8]) -> (u32, Vec<i16>) {
    assert!(bytes.len() > 44, "WAV 太短");
    assert_eq!(&bytes[0..4], b"RIFF", "不是 RIFF 文件");
    assert_eq!(&bytes[8..12], b"WAVE", "不是 WAVE 文件");
    let mut offset = 12usize;
    let mut sample_rate = 0u32;
    let mut channels = 0u16;
    let mut bits = 0u16;
    let mut data: Option<(usize, usize)> = None;
    while offset + 8 <= bytes.len() {
        let id = &bytes[offset..offset + 4];
        let size = u32::from_le_bytes([
            bytes[offset + 4],
            bytes[offset + 5],
            bytes[offset + 6],
            bytes[offset + 7],
        ]) as usize;
        if id == b"fmt " {
            channels = u16::from_le_bytes([bytes[offset + 10], bytes[offset + 11]]);
            sample_rate = u32::from_le_bytes([
                bytes[offset + 12],
                bytes[offset + 13],
                bytes[offset + 14],
                bytes[offset + 15],
            ]);
            bits = u16::from_le_bytes([bytes[offset + 22], bytes[offset + 23]]);
        } else if id == b"data" {
            let start = offset + 8;
            let len = size.min(bytes.len().saturating_sub(start));
            data = Some((start, len));
        }
        offset += 8 + size + (size % 2);
    }
    assert_eq!(bits, 16, "这一份判据只认 16 bit");
    assert_eq!(channels, 1, "这一份判据只认单声道");
    let (start, len) = data.expect("WAV 里没有 data 块");
    let samples = bytes[start..start + len]
        .chunks_exact(2)
        .map(|c| i16::from_le_bytes([c[0], c[1]]))
        .collect();
    (sample_rate, samples)
}

/// 某一帧那个窗口的 RMS（**与驱动同一个窗口**）。
fn frame_rms(pcm: &[i16], end_abs: usize) -> f64 {
    let start = end_abs.saturating_sub(1024);
    let mut acc = 0.0f64;
    let mut n = 0usize;
    for i in start..end_abs {
        let v = match pcm.get(i) {
            Some(s) => *s as f64 / 32768.0,
            None => 0.0,
        };
        acc += v * v;
        n += 1;
    }
    if n == 0 {
        return 0.0;
    }
    (acc / n as f64).sqrt()
}

/// 加权重心（帧号）。
fn centroid(values: &[f64]) -> f64 {
    let mut num = 0.0f64;
    let mut den = 0.0f64;
    for (i, v) in values.iter().enumerate() {
        num += i as f64 * v;
        den += v;
    }
    if den > 0.0 {
        num / den
    } else {
        0.0
    }
}

/// 皮尔逊相关系数。
fn pearson(a: &[f64], b: &[f64]) -> f64 {
    let n = a.len().min(b.len());
    if n == 0 {
        return 0.0;
    }
    let mut ma = 0.0f64;
    let mut mb = 0.0f64;
    for i in 0..n {
        ma += a[i];
        mb += b[i];
    }
    ma /= n as f64;
    mb /= n as f64;
    let mut num = 0.0f64;
    let mut da = 0.0f64;
    let mut db = 0.0f64;
    for i in 0..n {
        let x = a[i] - ma;
        let y = b[i] - mb;
        num += x * y;
        da += x * x;
        db += y * y;
    }
    let den = (da * db).sqrt();
    if den > 0.0 {
        num / den
    } else {
        0.0
    }
}

/// 把 RMS 包络整体挪 `lag` 帧（越界补 0）。
fn shift(values: &[f64], lag: i64) -> Vec<f64> {
    values
        .iter()
        .enumerate()
        .map(|(i, _)| {
            let j = i as i64 - lag;
            if j >= 0 && (j as usize) < values.len() {
                values[j as usize]
            } else {
                0.0
            }
        })
        .collect()
}

/// 夹具 PCM ＋ 前后各补一段数字静音。
fn padded_fixture() -> Vec<i16> {
    let (rate, pcm) = read_wav_mono16(FIXTURE);
    assert_eq!(rate, SAMPLE_RATE, "夹具采样率变了");
    let pad = (SAMPLE_RATE as usize * PAD_MS) / 1000;
    let mut padded: Vec<i16> = vec![0i16; pad];
    padded.extend_from_slice(&pcm);
    for _ in 0..pad {
        padded.push(0i16);
    }
    padded
}

/// 逐帧取一串权重（**每次都新建一个驱动** ⇒ ⇒ 时间轴从零开始）。
fn weight_series(pcm: &[i16]) -> Vec<f32> {
    let mut mirage = Mirage::new(64, 64, SAMPLE_RATE).expect("占位渲染器要能起来");
    mirage.push_pcm(pcm);
    let total = pcm.len() as f64 / SAMPLE_RATE as f64;
    let frames = (total / STEP_SECS).floor() as usize;
    let mut out: Vec<f32> = Vec::with_capacity(frames);
    for i in 1..=frames {
        let t = i as f64 * STEP_SECS;
        out.push(mirage.weights_at(t).mouth_sum());
    }
    out
}

#[test]
fn real_tts_pcm_drives_the_mouth_weights() {
    let padded = padded_fixture();
    let mut mirage = Mirage::new(64, 64, SAMPLE_RATE).expect("占位渲染器要能起来");
    mirage.push_pcm(&padded);

    let total = padded.len() as f64 / SAMPLE_RATE as f64;
    let frames = (total / STEP_SECS).floor() as usize;
    let mut sums: Vec<f64> = Vec::with_capacity(frames);
    let mut envs: Vec<f64> = Vec::with_capacity(frames);
    let mut dominant: Vec<&'static str> = Vec::with_capacity(frames);
    let mut silent_violations = 0usize;

    for i in 1..=frames {
        let t = i as f64 * STEP_SECS;
        let w = mirage.weights_at(t);
        let sum = w.mouth_sum() as f64;
        let end_abs = (t * SAMPLE_RATE as f64).floor() as usize;
        let rms = frame_rms(&padded, end_abs);
        sums.push(sum);
        envs.push(rms);
        if rms < SILENCE_RMS {
            // ❶ 静音段：权重必须**恰为 0**（静音必须闭嘴）。
            if sum != 0.0 {
                silent_violations += 1;
            }
        } else if sum > 0.0 {
            let mut best_name = "";
            let mut best_value = 0.0f32;
            for (name, value) in [
                ("aa", w.aa),
                ("ih", w.ih),
                ("ou", w.ou),
                ("ee", w.ee),
                ("oh", w.oh),
            ] {
                if value > best_value {
                    best_name = name;
                    best_value = value;
                }
            }
            dominant.push(best_name);
        }
    }

    assert_eq!(silent_violations, 0, "静音段的权重必须恰为 0");

    // ❷ 有声段峰值 > 0.2。
    let mut peak = 0.0f64;
    for s in &sums {
        if *s > peak {
            peak = *s;
        }
    }
    assert!(peak > 0.2, "峰值 {peak} 不大于 0.2");

    // ❸ dominant 元音至少 3 种。
    dominant.sort_unstable();
    dominant.dedup();
    assert!(
        dominant.len() >= 3,
        "dominant 元音只有 {} 种（{dominant:?}）",
        dominant.len()
    );

    // ❺ 时间对齐：两条包络的**最佳对齐位移** ≤ 1 个窗口。
    let mut best_lag = 0i64;
    let mut best_corr = f64::MIN;
    for lag in -10i64..=10 {
        let c = pearson(&sums, &shift(&envs, lag));
        if c > best_corr {
            best_corr = c;
            best_lag = lag;
        }
    }
    assert!(
        best_lag.abs() <= 1,
        "两条包络的最佳对齐位移 {best_lag} 帧（> 1 窗口）"
    );

    let centroid_delta = (centroid(&sums) - centroid(&envs)).abs() * STEP_SECS;
    assert!(
        centroid_delta <= STEP_SECS,
        "两条包络的重心差 {centroid_delta}s（> 1 窗口）"
    );

    let corr = pearson(&sums, &envs);
    assert!(
        corr >= MIN_CORRELATION,
        "权重包络与 RMS 包络的相关系数 {corr}（< {MIN_CORRELATION}）"
    );
}

#[test]
fn the_same_pcm_gives_bit_identical_weights_twice() {
    let padded = padded_fixture();
    let first = weight_series(&padded);
    let second = weight_series(&padded);
    assert_eq!(first.len(), second.len(), "两次跑取的帧数不一样");
    for (i, (a, b)) in first.iter().zip(second.iter()).enumerate() {
        assert_eq!(
            a.to_bits(),
            b.to_bits(),
            "第 {i} 帧两次跑不一致（{a} vs {b}）"
        );
    }
}

#[test]
fn feeding_silence_makes_the_mouth_shut() {
    // ❻ 反例：**掐断音频喂入**（改喂静音）⇒ ⇒ 权重必须恒 0
    // ⇒ ⇒ 否则「权重通道在」不等于「口型随语音动」。
    let mut mirage = Mirage::new(64, 64, SAMPLE_RATE).expect("占位渲染器要能起来");
    let silence = vec![0i16; SAMPLE_RATE as usize];
    mirage.push_pcm(&silence);
    for i in 1..=25 {
        let t = i as f64 * STEP_SECS;
        assert_eq!(
            mirage.weights_at(t).mouth_sum(),
            0.0,
            "喂静音时第 {i} 帧的权重必须恰为 0"
        );
    }
}