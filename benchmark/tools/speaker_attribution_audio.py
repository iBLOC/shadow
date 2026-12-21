# -*- coding: utf-8 -*-
#!/usr/bin/env python3
"""说话人归属（分人）那一格的**音频腿** —— 切分析窗 ＋ 真嵌入。

复用 `benchmark/tools/speaker_audio.py` 的**读法**（同一份 WAV 读面）与
**同一份权重**（campplus.onnx）⇒ ⇒ 读数口径与那一维完全一致。

## 它做什么

1. 读配方（`fixtures/speaker/attribution-cases-20261221.json`）：
   每格给出**语音区**（VAD 的真值 —— 配方知道谁在什么时候说）＋ 窗参数。
2. 按窗参数切**分析窗**（窗口 3 s ／步长 1.5 s ⇒ 50% 重叠）⇒ ⇒
   **每片窗一次嵌入**（这正是「整段只提一次嵌入」那个根因点的反面）。
3. 用**真 CAM++ 权重**给每片窗提**真 192 维向量**。

## 为什么切片参数写在这里而不是代码里

⚠️ **不许漂**：窗长／步长／最小时长是**颞叶那一格的判定口径**
（`temporal/src/speaker_attribution.rs` 的 `WINDOW_MS`／`HOP_MS`／
`MIN_ANALYSIS_MS`）⇒ ⇒ 本文件**从配方里读**（配方里也写着这三个数）
⇒ ⇒ 真源那三个常量变了 ⇒ ⇒ 配方得跟着改 ⇒ ⇒ 判据闸的「事实格」会红
（它直接去真源读那三行）。

## 用法

    python benchmark/tools/speaker_attribution_audio.py \
      --cases benchmark/fixtures/speaker/attribution-cases-20261221.json \
      --model C:/Projects/iBLOC/neuron/.local/ming3-ckpt/campplus.onnx \
      --out .scratch/speaker-20261221/attribution-embeddings.json
"""

from __future__ import annotations

import argparse
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from speaker_audio import read_wav_mono16, write_wav_mono16, sha256_file  # noqa: E402


def plan_windows(regions, window_ms, hop_ms, min_analysis_ms):
    """语音区 → 分析窗（与真源同一套规则：太短的区并掉；最后一片贴住区的尾）。

    ⚠️ **窗口的音频来源跟着语音区走**（不是按时间猜）—— 评测配方里
    两个人各来自一段录音 ⇒ ⇒ 按时间猜会切错文件。
    """
    merged = []
    pending = None
    for r in regions:
        start, end = int(r["start_ms"]), int(r["end_ms"])
        if end <= start:
            continue
        if end - start < min_analysis_ms:
            if pending is not None:
                merged.append({**pending, "start_ms": min(pending["start_ms"], start), "end_ms": end})
                pending = None
            elif merged:
                merged[-1]["end_ms"] = max(merged[-1]["end_ms"], end)
            else:
                pending = dict(r)
            continue
        if pending is not None:
            start = min(pending["start_ms"], start)
            pending = None
        merged.append({**r, "start_ms": start, "end_ms": end})
    if pending is not None:
        if merged:
            merged[-1]["end_ms"] = max(merged[-1]["end_ms"], pending["end_ms"])
        else:
            merged.append(pending)

    windows = []
    for index, region in enumerate(merged):
        start = region["start_ms"]
        while True:
            end = min(start + window_ms, region["end_ms"])
            windows.append(
                {
                    "region_index": index,
                    "start_ms": start,
                    "end_ms": end,
                    "speaker": region.get("speaker"),
                    "region": region,
                }
            )
            if end >= region["end_ms"]:
                break
            start += hop_ms
    return windows, merged


def slice_ms(samples, sr, start_ms, end_ms):
    a = max(0, int(round(start_ms * sr / 1000.0)))
    b = min(len(samples), int(round(end_ms * sr / 1000.0)))
    if b <= a:
        raise SystemExit(f"空区间 [{start_ms}, {end_ms})")
    return samples[a:b]


def mix(samples_a, samples_b, gain):
    length = min(len(samples_a), len(samples_b))
    acc = [0.0] * length
    for i in range(length):
        acc[i] = samples_a[i] + samples_b[i]
    peak = max((abs(v) for v in acc), default=0.0)
    if peak > 0:
        acc = [v * (gain / peak) for v in acc]
    return acc


def embed_wavs(model, wavs):
    import numpy as np
    import onnxruntime as ort
    import torch
    import torchaudio

    sess = ort.InferenceSession(model, providers=["CPUExecutionProvider"])
    in_meta = sess.get_inputs()[0]
    vectors = []
    for path in wavs:
        samples, sr, _dur, _meta = read_wav_mono16(path)
        wav = torch.tensor(samples, dtype=torch.float32).unsqueeze(0)
        feats = torchaudio.compliance.kaldi.fbank(
            wav,
            num_mel_bins=80,
            dither=0.0,
            sample_frequency=sr,
            frame_length=25.0,
            frame_shift=10.0,
        )
        feats = feats - feats.mean(dim=0, keepdim=True)
        arr = feats.numpy().astype("float32")
        out = sess.run(None, {in_meta.name: arr[None, :, :]})[0]
        vec = np.asarray(out).reshape(-1)[:192].astype("float32")
        norm = float(math.sqrt(float((vec.astype("float64") ** 2).sum())))
        vectors.append(([float(v) for v in vec], norm, arr.shape[0]))
    return vectors, in_meta, ort


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="说话人归属那一格的音频腿（切窗 ＋ 真嵌入）")
    ap.add_argument("--cases", required=True)
    ap.add_argument("--model", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--wav-dir", default=None, help="切出来的窗放在哪（默认与 --out 同目录）")
    args = ap.parse_args(argv)

    with open(args.cases, "r", encoding="utf-8") as fh:
        cases = json.load(fh)
    policy = cases["policy"]
    out_dir = os.path.dirname(os.path.abspath(args.out))
    wav_dir = args.wav_dir or os.path.join(out_dir, "windows")
    os.makedirs(wav_dir, exist_ok=True)

    cache = {}

    def load(src):
        if src not in cache:
            cache[src] = read_wav_mono16(src)
        return cache[src]

    # ❶ 短片段探针（**登记长度 × 查询长度**的矩阵）——
    #    「同一个说话人」在不同长度下的余弦 ⇒ ⇒ 最小时长与阈值策略的证据。
    probe = cases["short_fragment_probe"]
    probe_src = probe["src"]
    samples, sr, _dur, _meta = load(probe_src)
    probe_pairs = []
    probe_wavs = []
    for enroll_len in probe["enroll_lengths_ms"]:
        enroll = slice_ms(samples, sr, probe["enroll_start_ms"], probe["enroll_start_ms"] + enroll_len)
        enroll_path = os.path.join(wav_dir, f"probe_enroll{enroll_len}.wav")
        write_wav_mono16(enroll_path, enroll, sr)
        for query_len in probe["query_lengths_ms"]:
            piece = slice_ms(samples, sr, probe["enroll_start_ms"], probe["enroll_start_ms"] + query_len)
            path = os.path.join(wav_dir, f"probe_e{enroll_len}_q{query_len}.wav")
            write_wav_mono16(path, piece, sr)
            probe_pairs.append(
                {
                    "enroll_length_ms": enroll_len,
                    "query_length_ms": query_len,
                    "enroll_path": os.path.abspath(enroll_path),
                    "query_path": os.path.abspath(path),
                    "query_sha256": sha256_file(path),
                }
            )
            probe_wavs.append(path)

    # ❷ 每格的语音区 → 分析窗 → 切片。
    prepared = []
    for case in cases["cases"]:
        windows, merged = plan_windows(
            case["regions"], policy["window_ms"], policy["hop_ms"], policy["min_analysis_ms"]
        )
        for index, w in enumerate(windows):
            region = w["region"]
            if region.get("op") == "mix":
                a, _sa, _d1, _m1 = load(region["srcs"][0])
                b, _sb, _d2, _m2 = load(region["srcs"][1])
                mixed = mix(a, b, float(region.get("gain", 0.5)))
                piece = slice_ms(mixed, sr, w["start_ms"], w["end_ms"])
            else:
                s, s_sr, _d, _m = load(region["src"])
                piece = slice_ms(s, s_sr, w["start_ms"], w["end_ms"])
            clip_id = f"{case['id']}__w{index}"
            path = os.path.join(wav_dir, clip_id + ".wav")
            write_wav_mono16(path, piece, sr)
            prepared.append(
                {
                    "clip_id": clip_id,
                    "case_id": case["id"],
                    "region_index": w["region_index"],
                    "start_ms": w["start_ms"],
                    "end_ms": w["end_ms"],
                    "speaker": w.get("speaker"),
                    "path": os.path.abspath(path),
                    "sha256": sha256_file(path),
                }
            )

    # ❸ 真嵌入（探针矩阵 + 每片窗）。
    all_wavs = [p["enroll_path"] for p in probe_pairs] + [p["query_path"] for p in probe_pairs]
    all_wavs += [p["path"] for p in prepared]
    vectors, in_meta, ort = embed_wavs(args.model, all_wavs)
    cursor = 0
    enroll_vecs = {}
    for pair in probe_pairs:
        vec, _norm, _frames = vectors[cursor]
        cursor += 1
        enroll_vecs[pair["enroll_length_ms"]] = vec
    probe_items = []
    for pair in probe_pairs:
        vec, norm, frames = vectors[cursor]
        cursor += 1
        probe_items.append(
            {
                "enroll_length_ms": pair["enroll_length_ms"],
                "query_length_ms": pair["query_length_ms"],
                "enroll_path": pair["enroll_path"],
                "query_path": pair["query_path"],
                "query_sha256": pair["query_sha256"],
                "enroll_embedding": enroll_vecs[pair["enroll_length_ms"]],
                "query_embedding": vec,
                "norm": norm,
                "frames": frames,
            }
        )
    window_items = []
    for p in prepared:
        vec, norm, frames = vectors[cursor]
        cursor += 1
        window_items.append({**p, "embedding": vec, "norm": norm, "frames": frames})

    payload = {
        "generated_by": "benchmark/tools/speaker_attribution_audio.py",
        "cases": os.path.abspath(args.cases),
        "model": {
            "path": os.path.abspath(args.model),
            "sha256": sha256_file(args.model),
            "bytes": os.path.getsize(args.model),
        },
        "extractor": {
            "frontend": "torchaudio.compliance.kaldi.fbank (dither=0, num_mel_bins=80, frame_length=25ms, frame_shift=10ms, snip_edges=True) + per-frame column mean normalization",
            "runtime": f"onnxruntime {ort.__version__} (CPUExecutionProvider)",
            "input": f"{in_meta.name} {in_meta.shape}",
            "parity_note": "neuron/src/spk/campplus.rs 头注：同一份权重＋同一份 fbank，tract（产品腿）与 onnxruntime 1.30 的向量余弦 1.000000000（max_abs 9e-06）",
        },
        "scope": "component-onnxruntime-parity-documented",
        "policy": policy,
        "short_fragment_probe": {
            "person_id": probe["person_id"],
            "queries": probe_items,
        },
        "windows": window_items,
    }
    with open(args.out, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, indent=2)
    print(f"windows: {len(window_items)}  probe queries: {len(probe_items)}")
    print(f"wrote {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
