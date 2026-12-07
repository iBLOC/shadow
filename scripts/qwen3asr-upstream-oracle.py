#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""上游 oracle（通用入口）—— 对**任意** wav 跑上游 transformers 的 Qwen3-ASR。

## 它为什么存在

仓里那份 `gen-qwen3asr-upstream-golden.py` 只跑两个固定样本（en／zh）
⇒ ⇒ 真机新录的音频**没法用**它 ⇒ ⇒ 本脚本把同一套构建逻辑
（进程内修 torchvision 的 nms op ⇒ ⇒ **不改用户的 Python 环境**）
暴露成一个「给一个 wav ⇒ ⇒ 回一段文本」的入口。

## 用法

    python scripts/qwen3asr-upstream-oracle.py <wav> [<wav> ...]

## 纪律

* **不改用户环境** —— torchvision 的 nms op 是**进程内**注册的。
* 权重来自 `NEURON_QWEN3ASR_HF_DIR`（默认本机那份 HF 快照）。
"""
import importlib.util
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
GEN = os.path.join(HERE, "gen-qwen3asr-upstream-golden.py")


def _load_generator():
    spec = importlib.util.spec_from_file_location("upgen", GEN)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def main(argv):
    wavs = [a for a in argv[1:] if not a.startswith("-")]
    if not wavs:
        print("用法：python qwen3asr-upstream-oracle.py <wav> [<wav> ...]")
        return 2
    upgen = _load_generator()
    proc = upgen.build_processor()
    model = upgen.build_model()
    out = {}
    for path in wavs:
        text = upgen.transcribe(proc, model, path)
        out[path] = text
        print(f"[{path}] {text}", flush=True)
    if os.environ.get("NEURON_QWEN3ASR_ORACLE_OUT"):
        with open(os.environ["NEURON_QWEN3ASR_ORACLE_OUT"], "w", encoding="utf-8") as f:
            json.dump(
                {"model": "Qwen/Qwen3-ASR-0.6B", "engine": "transformers", "results": out},
                f,
                ensure_ascii=False,
                indent=2,
            )
        print("wrote", os.environ["NEURON_QWEN3ASR_ORACLE_OUT"], flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))