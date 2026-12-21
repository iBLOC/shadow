# -*- coding: utf-8 -*-
#!/usr/bin/env python3
"""说话人维度评测的**音频腿** —— 准备 ＋ 提取（真权重 ＋ 真音频）。

本文件只做两件事，每件都是**真跑**：

1. prepare —— 从真录音派生评测片段（切半／相加混音／顺序拼接）。
   派生配方与每个产物的 sha256 一起落进 manifest ⇒ ⇒ 别人可以照方重造。
2. embed —— 用 **CAM++ 真权重**（campplus.onnx）把每个片段变成一条
   **真 192 维声纹向量**。

## 为什么嵌入这一腿是 Python 而不是产品腿

产品腿在 neuron（Rust ＋ tract 纯 Rust 执行后端，neuron/src/spk/campplus.rs）。
本刀**不开 Rust 编译**（本机可用内存被在飞的冷编译占着）⇒ ⇒ 这里用
Python 跑**同一份权重**、**同一个前端**（torchaudio 的 kaldi.fbank，
neuron 的 Rust 实现是它的复刻）⇒ ⇒ 读数口径必须写清：

- 前端：torchaudio compliance.kaldi.fbank（dither=0, 80 mel bin,
  25 ms/10 ms, snip_edges=True）＋ 逐帧列均值归一化
  ⇒ 与 neuron/src/spk/campplus.rs 的 kaldi_fbank ＋ mean_normalize 同源；
- 执行：onnxruntime（CPU）
  ⇒ 与产品腿（tract）的差：neuron 自己实测「同一份权重、同一份 fbank，
  tract vs onnxruntime 1.30 的向量**余弦 1.000000000**（max_abs 9e-06）」
  （neuron/src/spk/campplus.rs 头注）⇒ ⇒ 数值上等价。

⇒ **口径标签**：component-onnxruntime-parity-documented（组件级，
   与产品腿的等价性有既有实测背书，产品腿本轮未跑）。

## 用法

    python benchmark/tools/speaker_audio.py prepare --spec <spec.json> --out <dir>
    python benchmark/tools/speaker_audio.py embed --model <campplus.onnx> --out <emb.json> <wav>...
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import struct
import sys
import wave

TARGET_SR = 16000


def sha256_file(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def read_wav_mono16(path: str, target_sr: int = TARGET_SR):
    """读 WAV ⇒ (float32 单声道, 采样率, 时长秒, 元信息)。

    用标准库 wave 读 PCM；非 16 bit / 非 PCM 直接报错（不猜、不静默转码
    ⇒ ⇒ 「输入不合约」必须说真话）。采样率不等于 target_sr 时用 torchaudio
    重采样（多线性）⇒ ⇒ 记在 manifest 里。
    """
    with wave.open(path, "rb") as wf:
        n_channels = wf.getnchannels()
        sampwidth = wf.getsampwidth()
        sr = wf.getframerate()
        n_frames = wf.getnframes()
        raw = wf.readframes(n_frames)

    if sampwidth != 2:
        raise SystemExit(f"{path}: 只支持 16 bit PCM（这一份是 {sampwidth * 8} bit）")
    count = len(raw) // 2
    samples = struct.unpack("<%dh" % count, raw[: count * 2])
    mono = samples
    if n_channels > 1:
        mono = [
            sum(samples[i : i + n_channels]) // n_channels
            for i in range(0, count, n_channels)
        ]
    mono = [s / 32768.0 for s in mono]
    resampled = False
    if sr != target_sr:
        import torch
        import torchaudio

        wav = torch.tensor(mono, dtype=torch.float32).unsqueeze(0)
        wav = torchaudio.functional.resample(wav, sr, target_sr)
        mono = wav.squeeze(0).tolist()
        resampled = True
    return mono, target_sr, len(mono) / target_sr, {"source_sr": sr, "resampled": resampled}


def write_wav_mono16(path: str, samples, sr: int = TARGET_SR) -> None:
    parent = os.path.dirname(os.path.abspath(path))
    if parent:
        os.makedirs(parent, exist_ok=True)
    clipped = [max(-32768, min(32767, int(round(s * 32768.0)))) for s in samples]
    with wave.open(path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(struct.pack("<%dh" % len(clipped), *clipped))


def slice_seconds(samples, sr: int, start_s: float, end_s: float):
    a = max(0, int(round(start_s * sr)))
    b = min(len(samples), int(round(end_s * sr)))
    if b <= a:
        raise SystemExit(f"空区间 [{start_s}, {end_s})")
    return samples[a:b]


def cmd_prepare(args) -> int:
    """按 spec 派生片段。

    spec 形状：
      {"clips": [
         {"id": "...", "op": "slice", "src": "...", "start_s": 0.0, "end_s": 4.5},
         {"id": "...", "op": "mix",   "srcs": ["...", "..."], "gain": 0.5},
         {"id": "...", "op": "seq",   "srcs": ["...", "..."], "gap_s": 0.5}
       ]}
    """
    with open(args.spec, "r", encoding="utf-8") as fh:
        spec = json.load(fh)
    os.makedirs(args.out, exist_ok=True)
    manifest = {"clips": [], "spec": os.path.abspath(args.spec)}

    cache = {}

    def load(src: str):
        if src not in cache:
            cache[src] = read_wav_mono16(src)
        return cache[src]

    for clip in spec["clips"]:
        op = clip["op"]
        out_path = os.path.join(args.out, clip["id"] + ".wav")
        if op == "slice":
            src = clip["src"]
            samples, sr, _dur, _meta = load(src)
            piece = slice_seconds(samples, sr, clip["start_s"], clip["end_s"])
            write_wav_mono16(out_path, piece, sr)
            recipe = {
                "op": "slice",
                "src": os.path.abspath(src),
                "src_sha256": sha256_file(src),
                "start_s": clip["start_s"],
                "end_s": clip["end_s"],
            }
        elif op == "mix":
            srcs = clip["srcs"]
            pieces = []
            for src in srcs:
                samples, sr, _dur, _meta = load(src)
                pieces.append((samples, sr))
            sr = pieces[0][1]
            length = min(len(p[0]) for p in pieces)
            acc = [0.0] * length
            for samples, _sr in pieces:
                for i in range(length):
                    acc[i] += samples[i]
            peak = max((abs(v) for v in acc), default=0.0)
            gain = float(clip.get("gain", 0.5))
            if peak > 0:
                acc = [v * (gain / peak) for v in acc]
            write_wav_mono16(out_path, acc, sr)
            recipe = {
                "op": "mix",
                "gain": gain,
                "srcs": [
                    {"src": os.path.abspath(s), "src_sha256": sha256_file(s)}
                    for s in srcs
                ],
            }
        elif op == "seq":
            srcs = clip["srcs"]
            gap_s = float(clip.get("gap_s", 0.5))
            sr = 16000
            gap = [0.0] * int(round(gap_s * sr))
            acc = []
            for i, src in enumerate(srcs):
                samples, s_sr, _dur, _meta = load(src)
                if s_sr != sr:
                    raise SystemExit(f"{src}: 采样率 {s_sr} 与 {sr} 不一致")
                if i:
                    acc.extend(gap)
                acc.extend(samples)
            write_wav_mono16(out_path, acc, sr)
            recipe = {
                "op": "seq",
                "gap_s": gap_s,
                "srcs": [
                    {"src": os.path.abspath(s), "src_sha256": sha256_file(s)}
                    for s in srcs
                ],
            }
        else:
            raise SystemExit(f"未知 op: {op}")

        manifest["clips"].append(
            {
                "id": clip["id"],
                "path": os.path.abspath(out_path),
                "sha256": sha256_file(out_path),
                "bytes": os.path.getsize(out_path),
                "recipe": recipe,
            }
        )

    with open(os.path.join(args.out, "manifest.json"), "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, ensure_ascii=False, indent=2)
    for c in manifest["clips"]:
        print(f"{c['id']:<28} {c['bytes']:>8} B  {c['sha256'][:16]}  {c['path']}")
    return 0


def cmd_embed(args) -> int:
    import numpy as np
    import onnxruntime as ort
    import torch
    import torchaudio

    sess = ort.InferenceSession(args.model, providers=["CPUExecutionProvider"])
    in_meta = sess.get_inputs()[0]
    out_meta = sess.get_outputs()[0]

    items = []
    for path in args.wavs:
        samples, sr, dur, meta = read_wav_mono16(path)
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
        frames = arr.shape[0]
        out = sess.run(None, {in_meta.name: arr[None, :, :]})[0]
        vec = np.asarray(out).reshape(-1)[:192].astype("float32")
        norm = float(math.sqrt(float((vec.astype("float64") ** 2).sum())))
        items.append(
            {
                "clip_id": os.path.splitext(os.path.basename(path))[0],
                "path": os.path.abspath(path),
                "sha256": sha256_file(path),
                "bytes": os.path.getsize(path),
                "duration_s": round(dur, 4),
                "sample_rate": sr,
                "resampled": meta.get("resampled", False),
                "frames": frames,
                "dim": int(vec.shape[0]),
                "norm": norm,
                "embedding": [float(v) for v in vec],
            }
        )

    payload = {
        "generated_by": "benchmark/tools/speaker_audio.py embed",
        "model": {
            "path": os.path.abspath(args.model),
            "sha256": sha256_file(args.model),
            "bytes": os.path.getsize(args.model),
        },
        "extractor": {
            "frontend": "torchaudio.compliance.kaldi.fbank (dither=0, num_mel_bins=80, frame_length=25ms, frame_shift=10ms, snip_edges=True) + per-frame column mean normalization",
            "frontend_source": "neuron/src/spk/campplus.rs (kaldi_fbank + mean_normalize) — Rust 复刻，与 torchaudio 同源",
            "runtime": f"onnxruntime {ort.__version__} (CPUExecutionProvider)",
            "input": f"{in_meta.name} {in_meta.shape}",
            "output": f"{out_meta.name} {out_meta.shape}",
            "parity_note": "neuron/src/spk/campplus.rs 头注：同一份权重＋同一份 fbank，tract（产品腿）与 onnxruntime 1.30 的向量余弦 1.000000000（max_abs 9e-06）",
        },
        "scope": "component-onnxruntime-parity-documented",
        "items": items,
    }
    with open(args.out, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, indent=2)
    for it in items:
        print(
            f"{os.path.basename(it['path']):<28} dim={it['dim']} frames={it['frames']} "
            f"norm={it['norm']:.4f} dur={it['duration_s']}s"
        )
    print(f"wrote {args.out}")
    return 0


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="说话人维度评测的音频腿（准备 ＋ 真嵌入）")
    sub = ap.add_subparsers(dest="cmd", required=True)

    p_prep = sub.add_parser("prepare", help="按 spec 派生评测片段")
    p_prep.add_argument("--spec", required=True)
    p_prep.add_argument("--out", required=True)
    p_prep.set_defaults(func=cmd_prepare)

    p_emb = sub.add_parser("embed", help="用真 CAM++ 权重提取真嵌入")
    p_emb.add_argument("--model", required=True)
    p_emb.add_argument("--out", required=True)
    p_emb.add_argument("wavs", nargs="+")
    p_emb.set_defaults(func=cmd_embed)

    args = ap.parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())
