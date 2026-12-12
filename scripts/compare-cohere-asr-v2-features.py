#!/usr/bin/env python3
"""逐点对账：Cohere ASR v2 的前端特征（我们 vs 上游 dither 开/关两版）。

为什么要有这一支
------------------
上游 transformers 的特征提取器默认加 **dither ＝ 1e-5** 的确定性噪声
（来自 torch 的 RNG ⇒ ⇒ **跨平台不可复刻**）⇒ ⇒ Rust 侧把那一步**关掉**
⇒ ⇒ 于是「关掉之后差多少」必须**逐点量出来**，不许只写一句「差不多」。

这一支读三份东西，逐点比：
  ❶ 上游 **dither 开**（上游默认那一份）⇒ ⇒ 父仓
     fixtures/neuron-cohere-asr-v2-dither-probe.json
  ❷ 上游 **dither 关**（与 Rust 侧**同口径**那一份）⇒ ⇒ 同一份文件
  ❸ **我们**的（Rust 侧导出的 JSON）⇒ ⇒ 由
     `cargo run --example cohere_asr_v2_feat_probe --features candle -- <wav> <out.json>`
     生成。

跑法（本仓根）：

    .local/asr-ref-venv/Scripts/python scripts/compare-cohere-asr-v2-features.py
"""
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROBE = os.path.join(HERE, "fixtures", "neuron-cohere-asr-v2-dither-probe.json")
NEURON = os.path.abspath(os.path.join(HERE, "..", "neuron"))
if not os.path.isdir(NEURON):
    NEURON = os.path.join(HERE, ".local", "neuron")
ASR_ROOT = os.path.join(os.path.expanduser("~"), ".neuron", "models", "asr")


def rust_features(wav, out_json):
    exe = os.path.join(
        NEURON, "target", "debug", "examples", "cohere_asr_v2_feat_probe.exe"
    )
    if not os.path.isfile(exe):
        print(
            "（没找到已编译的探针 exe：%s）⇒ ⇒ 先跑 "
            "cargo run --example cohere_asr_v2_feat_probe --features candle -- <wav> <out>"
            % exe
        )
        return None
    subprocess.run([exe, wav, out_json], check=True, capture_output=True)
    with open(out_json, encoding="utf-8") as f:
        return json.load(f)


def main():
    if not os.path.isfile(PROBE):
        raise SystemExit("探针夹具不在：" + PROBE)
    with open(PROBE, encoding="utf-8") as f:
        probe = json.load(f)

    for name, variants in probe["samples"].items():
        wav = os.path.join(ASR_ROOT, "sensevoice-small", name + ".wav")
        out_json = os.path.join(
            NEURON, "target", "cohere-%s-rust.json" % name
        )
        ours = rust_features(wav, out_json)
        if ours is None:
            continue
        print("=== %s ===" % name)
        on = variants["dither_on"]["norm_grid"]
        off = variants["dither_off"]["norm_grid"]
        our = ours["raw_grid"]  # Rust 侧那一份**就是归一化后**的
        bins = sorted({int(k.split(":")[0]) for k in on})
        print("bin |  我们 vs 上游(dither关) 最大差 | 我们 vs 上游(dither开) 最大差")
        for b in bins:
            keys = [k for k in on if int(k.split(":")[0]) == b]
            d_off = max(abs(our[k] - off[k]) for k in keys if k in our)
            d_on = max(abs(our[k] - on[k]) for k in keys if k in our)
            print("%4d | %10.4f | %10.4f" % (b, d_off, d_on))
        all_keys = [k for k in on if k in our]
        worst_off = max(abs(our[k] - off[k]) for k in all_keys)
        worst_on = max(abs(our[k] - on[k]) for k in all_keys)
        print(
            "整体最大差：我们 vs 上游(dither关) = %.4f；我们 vs 上游(dither开) = %.4f"
            % (worst_off, worst_on)
        )
        print()


if __name__ == "__main__":
    main()
