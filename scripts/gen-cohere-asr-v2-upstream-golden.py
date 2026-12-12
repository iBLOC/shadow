#!/usr/bin/env python3
"""重生成「上游 Cohere ASR v2 基准」夹具（fixtures/neuron-cohere-asr-v2-upstream-golden.json）。

为什么要有这一支：neuron 的 ASR 那一族要**逐字**对得上上游 transformers
（CohereAsrV2：FastConformer 编码器 ＋ GQA 解码器 ＋ CTC/词边界对齐头）⇒ ⇒
「出文本了」不等于「算得对」⇒ ⇒ 基准必须**入仓**，而基准又必须**可复跑**
（换上游版本时要能重新量一遍）。

怎么跑（在本仓根）：

    .local/asr-ref-venv/Scripts/python scripts/gen-cohere-asr-v2-upstream-golden.py

依赖：torch ＋ **transformers ≥ 5.27**（CohereAsrV2ForConditionalGeneration 是
5.27 才有的；5.17 只有 v1 的 CohereAsrForConditionalGeneration）。
本机用隔离 venv（.local/asr-ref-venv，--system-site-packages 复用 torch 2.11）。

权重来源：~/.neuron/models/asr/<model_id>（neuron 自己的下载器拉下来的）。

⚠️ **这份夹具是「上游真身的记录」** —— 入仓之后**不许被 Rust 工具覆盖**
（Rust 侧写的是另一份 neuron-cohere-asr-v2-rust-golden.json）⇒ ⇒ 两份都在，
对账才有意义。

⚠️ **为什么探针要带数值**：文本一致**可能**是巧合（两套实现都读对了音频、
都解出了同一句话，但中间的数值已经偏了）⇒ ⇒ 这里额外记录
  ❶ 特征（mel）的形状与统计量；
  ❷ 编码器输出（last_hidden_state）的形状与统计量；
  ❸ 解码器首步 logits 的 top-5；
⇒ ⇒ Rust 侧可以**逐层**对账，不必只靠「最后一句话一样」。

⚠️ **这一份里的 `feat.head`（归一化后、mel bin 0 的前 16 帧）是**噪声**
⇒ ⇒ 别拿它当判据（2026-12-10 实测）：近静音的 mel bin 功率只有 ~1e-13
（比对数地板 2**-24 还低**五个数量级**）⇒ ⇒ 归一化时该 bin 的 **std 只剩
浮点舍入噪声**（~1e-6）⇒ ⇒ 除以 (std + 1e-5) 把它**放大两个数量级**
⇒ ⇒ **换台机器／换个后端，值就变** ⇒ ⇒ 比它＝比噪声。
⇒ ⇒ **前端那一层要比的是「原始 log-mel」**（稳定，实测与上游差 1.1e-6）
⇒ ⇒ 那一份在 `fixtures/neuron-cohere-asr-v2-dither-probe.json`
（生成器：`scripts/probe-cohere-asr-v2-dither.py`）。
"""
import importlib.abc
import importlib.machinery
import json
import os
import sys
import types

FIXTURE = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "fixtures",
    "neuron-cohere-asr-v2-upstream-golden.json",
)
ASR_ROOT = os.path.join(os.path.expanduser("~"), ".neuron", "models", "asr")
MODEL_IDS = ("cohere-transcribe-2.0-nano", "cohere-transcribe-2.0")


class _Dummy:
    def __init__(self, *a, **k):
        pass

    def __call__(self, *a, **k):
        return self

    def __getattr__(self, name):
        return _Dummy()

    def __iter__(self):
        return iter(())


class _StubModule(types.ModuleType):
    def __getattr__(self, name):
        if name.startswith("__"):
            raise AttributeError(name)
        return _Dummy()


class _TvFinder(importlib.abc.MetaPathFinder, importlib.abc.Loader):
    """只拦 torchvision 命名空间（torchvision 与 torch 版本不匹配时的绕法）。"""

    def find_spec(self, fullname, path=None, target=None):
        if fullname == "torchvision" or fullname.startswith("torchvision."):
            return importlib.machinery.ModuleSpec(fullname, self, is_package=True)
        return None

    def create_module(self, spec):
        m = _StubModule(spec.name)
        m.__path__ = []
        m.__version__ = "0.26.0"
        return m

    def exec_module(self, module):
        pass


def decode_wav_pcm16(path):
    """Decode a 16-bit PCM WAV into a float32 array in [-1, 1] (16 kHz / mono)."""
    import wave

    import numpy as np

    with wave.open(path, "rb") as w:
        assert w.getsampwidth() == 2, "only PCM16 is handled here"
        assert w.getnchannels() == 1, "only mono is handled here"
        rate = w.getframerate()
        raw = w.readframes(w.getnframes())
    samples = np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768.0
    assert rate == 16000, "expected 16 kHz, got %d" % rate
    return samples


def _stats(t):
    import torch

    a = t.detach().to(torch.float32).cpu().numpy()
    return {
        "mean": float(a.mean()),
        "std": float(a.std()),
        "min": float(a.min()),
        "max": float(a.max()),
    }


def main():
    sys.meta_path.insert(0, _TvFinder())
    import torch
    import transformers
    from transformers.models.cohere_asr_v2.modeling_cohere_asr_v2 import (
        CohereAsrV2ForConditionalGeneration,
    )
    from transformers.models.cohere_asr_v2.processing_cohere_asr_v2 import (
        CohereAsrV2Processor,
    )

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print("device:", device, "transformers:", transformers.__version__, flush=True)

    samples = []
    for name, wav, lang in (
        ("en", os.path.join(ASR_ROOT, "sensevoice-small", "en.wav"), "en"),
        ("zh", os.path.join(ASR_ROOT, "sensevoice-small", "zh.wav"), "zh"),
    ):
        if os.path.isfile(wav):
            samples.append((name, wav, lang))
    if not samples:
        raise SystemExit("样例音频不在：" + ASR_ROOT)

    models = {}
    for model_id in MODEL_IDS:
        d = os.path.join(ASR_ROOT, model_id)
        if not os.path.isdir(d):
            print("跳过（盘上没有）：" + d)
            continue
        proc = CohereAsrV2Processor.from_pretrained(d)
        mdl = CohereAsrV2ForConditionalGeneration.from_pretrained(
            d, dtype=torch.float32
        ).eval().to(device)
        rows = {}
        for name, wav, lang in samples:
            pcm = decode_wav_pcm16(wav)
            inputs = proc.apply_transcription_request(
                audio=[pcm], language=[lang], transcript_mode=["verbatim"]
            )
            inputs = {
                k: (v.to(device) if hasattr(v, "to") else v)
                for k, v in inputs.items()
            }
            with torch.no_grad():
                # ❶ 教师强制首步：这一格的 logits 只依赖「编码器输出 ＋ 提示」，
                #    不依赖整条生成序列 ⇒ ⇒ 是最稳的一格逐层探针。
                forced = mdl(**inputs)
                step_logits = forced.logits[0, -1].float()
                top = torch.topk(step_logits, 5)
                enc = forced.encoder_last_hidden_state
                feats = inputs["input_features"]
                rows[name] = {
                    "text": None,
                    "tokens": None,
                    "feat": {
                        "shape": list(feats.shape),
                        "head": [float(x) for x in feats[0, :, 0][:16].cpu()],
                        "stats": _stats(feats),
                    },
                    "enc": {
                        "shape": list(enc.shape),
                        "head": [float(x) for x in enc[0, 0][:8].cpu()],
                        "stats": _stats(enc),
                    },
                    "logits_step0": {
                        "top": [[int(i), float(v)] for i, v in zip(top.indices, top.values)],
                        "argmax": int(step_logits.argmax()),
                    },
                    "prompt_tokens": [
                        int(t) for t in inputs["decoder_input_ids"][0].cpu()
                    ],
                }
                # ❷ 贪心整句（与上游 generate 口径一致）
                out = mdl.generate(
                    **inputs, max_new_tokens=256, do_sample=False, num_beams=1
                )
                # generate 默认 return_dict_in_generate=False ⇒ 返回的是裸 Tensor
                # （不是 GenerateEncoderDecoderOutput）⇒ 两种形态都要接住。
                seq = out.sequences if hasattr(out, "sequences") else out
                # ⚠️ skip_special_tokens=True ⇒ ⇒ 提示里的 <|startofcontext|> 等
                #    特殊标记**不留在**文本里（Rust 侧解出来的也是「只有转写」）。
                text = proc.decode(
                    seq,
                    skip_special_tokens=True,
                    audio_chunk_index=inputs.get("audio_chunk_index"),
                )
                if isinstance(text, list):
                    text = text[0]
                rows[name]["text"] = text.strip()
                rows[name]["tokens"] = [int(t) for t in seq[0].cpu()]
                # ⚠️ 生成长度与提示长度**不同** ⇒ ⇒ 逐元素比较会炸 ⇒ ⇒ 用长度差。
                rows[name]["n_new"] = int(seq.shape[1]) - int(
                    inputs["decoder_input_ids"].shape[1]
                )
            print(model_id, name, "->", repr(rows[name]["text"]), flush=True)
        models[model_id] = rows
        del mdl
        if device.type == "cuda":
            torch.cuda.empty_cache()

    payload = {
        "note": (
            "上游 transformers 口径的 Cohere ASR v2 基准（transformers "
            + transformers.__version__
            + " / torch "
            + torch.__version__
            + " / fp32 / "
            + ("CUDA" if device.type == "cuda" else "CPU")
            + "）—— CohereAsrV2Processor.apply_transcription_request("
            "language=..., transcript_mode='verbatim') ＋ "
            "CohereAsrV2ForConditionalGeneration.generate(greedy)。"
            "数值探针：特征（mel）、编码器输出、解码器首步 logits 的 top-5。"
        ),
        "upstream_model_ids": list(MODEL_IDS),
        "samples": {name: wav for name, wav, _ in samples},
        "models": models,
    }
    with open(FIXTURE, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=1, ensure_ascii=False)
        f.write(chr(10))
    print("已写入 " + FIXTURE)


if __name__ == "__main__":
    main()
