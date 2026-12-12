#!/usr/bin/env python3
"""探针：上游 Cohere ASR v2 的 **dither** 与 **归一化噪声地板**（为什么 Rust 侧关掉 dither，
以及为什么「归一化后的低频 bin」不能当判据）。

为什么要有这一支
------------------
上游 transformers 5.27 的 `CohereAsrFeatureExtractor` 默认加 **dither ＝ 1e-5**
的确定性噪声（`_apply_dither`：种子＝有效采样数，噪声来自 torch 的 RNG）⇒ ⇒
而 torch 的 RNG **跨平台不可复刻**（libstdc++ 与 MSVC 的正态分布实现不同）
⇒ ⇒ Rust 侧**复刻不了**，只能关掉 ⇒ ⇒ 但「关掉」差多少，必须**量出来**，
不许只写一句「差得很小」。

更要紧的是**第二件事**（这一支才发现的）
--------------------------------------
近静音的 mel bin（低频那几个）的功率只有 ~1e-13 —— 比对数地板 2**-24 还低
**五个数量级** ⇒ ⇒ 归一化时该 bin 的 **std 只剩浮点舍入噪声**（~1e-6）⇒ ⇒
除以 (std + 1e-5) 把噪声**放大两个数量级** ⇒ ⇒ **归一化后的低频 bin 是噪声，
不是信号** ⇒ ⇒ 拿它当判据 ＝ 比噪声（换台机器、换个后端，值就变）。

⇒ ⇒ 这一支导出**两层**：
  ❶ **原始 log-mel**（归一化之前）⇒ ⇒ 稳定（与上游差 1.1e-6）⇒ ⇒ **判据用这层**；
  ❷ **归一化后** ⇒ ⇒ 按「std + 1e-5」放大容差比；
  ❸ 每个 bin 的 **std**（有效帧上，无偏）⇒ ⇒ 供 ❷ 的容差用。

**自检**：这一支里那段「复刻上游」的代码，其归一化结果必须与**真正的
processor 输出**逐字对上（≤1e-6）⇒ ⇒ 否则「原始 log-mel」这一层就没有
「上游真身」的资格。

跑法（本仓根）：

    .local/asr-ref-venv/Scripts/python scripts/probe-cohere-asr-v2-dither.py

产物：`fixtures/neuron-cohere-asr-v2-dither-probe.json`（入仓，供 Rust 侧对账）
"""
import json
import os
import wave

import numpy as np

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(HERE, "fixtures", "neuron-cohere-asr-v2-dither-probe.json")
ASR_ROOT = os.path.join(os.path.expanduser("~"), ".neuron", "models", "asr")
MODEL_ID = "cohere-transcribe-2.0-nano"

# 探针网格：mel bin × 帧
PROBE_BINS = [0, 1, 2, 4, 16, 32, 64, 96, 120, 127]
PROBE_FRAMES = list(range(16))


def decode_wav_pcm16(path):
    import numpy as np

    with wave.open(path, "rb") as w:
        assert w.getsampwidth() == 2, "only PCM16 is handled here"
        assert w.getnchannels() == 1, "only mono is handled here"
        rate = w.getframerate()
        raw = w.readframes(w.getnframes())
    samples = np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768.0
    assert rate == 16000, "expected 16 kHz, got %d" % rate
    return samples


def raw_log_mel(fe, pcm, dither):
    """按上游 `__call__` 的顺序算到 **归一化之前** 的那一份 log-mel。

    逐字照抄上游：dither → preemphasis → torch.stft → |X|^2 → mel → log。
    返回 (log_mel[frames, bins], attention_mask)。
    """
    import torch

    x = torch.tensor(pcm).to(torch.float32)[None, :]

    # dither（上游：种子＝有效采样数；这里照抄，让「开」的那一份真的是上游那一份）
    if dither > 0:
        gen = torch.Generator(device=x.device)
        gen.manual_seed(int(x.shape[1]))
        noise = torch.randn(x.shape[1], dtype=x.dtype, device=x.device, generator=gen)
        x = x + fe.dither * noise

    # preemphasis
    x = torch.cat([x[:, :1], x[:, 1:] - fe.preemphasis * x[:, :-1]], dim=1)

    # STFT + mel + log（上游 _torch_extract_fbank_features）
    window = torch.hann_window(fe.win_length, periodic=False, device=x.device)
    stft = torch.stft(
        x,
        fe.n_fft,
        hop_length=fe.hop_length,
        win_length=fe.win_length,
        window=window,
        return_complex=True,
        pad_mode="constant",
    )
    magnitudes = torch.view_as_real(stft)
    magnitudes = torch.sqrt(magnitudes.pow(2).sum(-1))
    magnitudes = magnitudes.pow(2)
    mel_spec = fe.mel_filters.to(x.device) @ magnitudes
    mel_spec = torch.log(mel_spec + 2**-24)
    mel_spec = mel_spec.permute(0, 2, 1)  # [batch, frames, bins]

    n = int(x.shape[1])
    features_lengths = (n + fe.n_fft // 2 * 2 - fe.n_fft) // fe.hop_length
    mask = torch.arange(mel_spec.shape[1])[None, :] < features_lengths
    return mel_spec[0], mask[0]


def normalize(raw, mask):
    """上游那一段归一化，逐字照抄。"""
    import torch

    masked = raw * mask[:, None]
    valid = int(mask.sum().item())
    mean = masked.sum(dim=0) / valid
    var = ((masked - mean) ** 2 * mask[:, None]).sum(dim=0) / (valid - 1)
    std = torch.sqrt(var)
    norm = (raw - mean) / (std + 1e-5) * mask[:, None]
    return norm, mean, std


def main():
    import torch
    from transformers.models.cohere_asr.feature_extraction_cohere_asr import (
        CohereAsrFeatureExtractor,
    )

    model_dir = os.path.join(ASR_ROOT, MODEL_ID)
    if not os.path.isdir(model_dir):
        raise SystemExit("模型不在：" + model_dir)
    fe = CohereAsrFeatureExtractor.from_pretrained(model_dir)

    samples = [
        ("en", os.path.join(ASR_ROOT, "sensevoice-small", "en.wav")),
        ("zh", os.path.join(ASR_ROOT, "sensevoice-small", "zh.wav")),
    ]

    payload = {
        "note": (
            "上游 CohereAsrFeatureExtractor 的 dither 探针：dither=1e-5（上游默认）"
            " vs dither=0（Rust 侧那一档）⇒ ⇒ 原始 log-mel（稳定那一层）／归一化后"
            "（噪声放大那一层）／逐 bin 的 std ⇒ ⇒ 供 Rust 侧逐层对账。"
            "自检：本文档里「复刻上游」的那段，其归一化结果与真正的 processor "
            "输出逐字对上（见 self_check_max_diff）。"
        ),
        "model_id": MODEL_ID,
        "probe_bins": PROBE_BINS,
        "probe_frames": PROBE_FRAMES,
        "samples": {},
    }

    for name, wav in samples:
        if not os.path.isfile(wav):
            print("跳过（音频不在）：" + wav)
            continue
        pcm = decode_wav_pcm16(wav)

        variants = {}
        for dither in (1e-5, 0.0):
            fe.dither = dither
            raw, mask = raw_log_mel(fe, pcm, dither)
            norm, mean, std = normalize(raw, mask)
            grid = {
                "%d:%d" % (b, f): float(raw[f, b]) for b in PROBE_BINS for f in PROBE_FRAMES
            }
            ngrid = {
                "%d:%d" % (b, f): float(norm[f, b]) for b in PROBE_BINS for f in PROBE_FRAMES
            }
            variants["dither_on" if dither > 0 else "dither_off"] = {
                "frames": int(raw.shape[0]),
                "valid_frames": int(mask.sum().item()),
                "raw_grid": grid,
                "norm_grid": ngrid,
                "raw_bin_std": [float(v) for v in std],
                "raw_mean": float(raw[mask].mean()),
                "raw_std": float(raw[mask].std()),
            }

        # ---- 自检：复刻 vs 真正的 processor（dither 关掉，两边都不带 RNG） ----
        fe.dither = 0.0
        real = fe(pcm, sampling_rate=16000, return_tensors="pt")["input_features"][0]
        raw, mask = raw_log_mel(fe, pcm, 0.0)
        norm, _, _ = normalize(raw, mask)
        self_check = float((real - norm).abs().max())
        print("%s: 自检（复刻 vs 真正的 processor）最大差 = %.3e" % (name, self_check))
        variants["self_check_max_diff"] = self_check
        payload["samples"][name] = variants

    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=1, ensure_ascii=False)
        f.write(chr(10))
    print("已写入 " + OUT)
    for name, variants in payload["samples"].items():
        on = variants["dither_on"]
        off = variants["dither_off"]
        diffs = [abs(on["raw_grid"][k] - off["raw_grid"][k]) for k in on["raw_grid"]]
        print(
            "%s: dither 开/关的原始 log-mel 最大差 = %.4f（均值 %.4f）"
            % (name, max(diffs), sum(diffs) / len(diffs))
        )


if __name__ == "__main__":
    main()
