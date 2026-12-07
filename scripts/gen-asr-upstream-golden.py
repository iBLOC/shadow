#!/usr/bin/env python3
"""重生成「上游 ASR 基准」夹具（fixtures/neuron-asr-upstream-golden.json）。

为什么要有这一支：neuron 的 ASR 那一族（candle 的 Whisper 腿）要**逐字**对得上
上游 transformers（分词／特征提取／解码全在仓内重写了一遍）⇒ ⇒ 「出文本了」
不等于「算得对」⇒ ⇒ 基准必须**入仓**（fixtures/neuron-asr-upstream-golden.json），
而基准又必须**可复跑**（换上游版本时要能重新量一遍）。

怎么跑（在本仓根）：

    python scripts/gen-asr-upstream-golden.py

依赖：torch ＋ transformers（本地已装：torch 2.11.0+cu128／transformers 5.17.0）
权重来源：~/.neuron/models/asr/<model_id>（neuron 自己的下载器拉下来的）

⚠️ **为什么不改用户环境**：本机 torch 与 torchvision 版本不匹配 ⇒ ⇒ 直接
`import transformers` 会炸在 `torchvision::nms` ⇒ ⇒ 这里用一个**只拦
torchvision 命名空间**的 meta-path finder 把 torchvision stub 掉 ⇒ ⇒
**不动 pip、不动 torch** ⇒ ⇒ 上游真身（transformers 的 Whisper）仍然在算。

⚠️ **SenseVoice 为什么不在这一份基准里**：上游那枚 SenseVoiceSmall 的官方
推理栈是 FunASR（modelscope），本机**没有装** funasr／modelscope ⇒ ⇒ 那一族
今天**没有上游 oracle** ⇒ ⇒ 那一格记作欠，不拿 sherpa 自己的输出冒充上游。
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
    "neuron-asr-upstream-golden.json",
)
ASR_ROOT = os.path.join(os.path.expanduser("~"), ".neuron", "models", "asr")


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
    """Decode a 16-bit PCM WAV into a float32 array in [-1, 1].

    Mirrors neuron's own reader (src/asr/wav.rs): 16 kHz / mono / PCM16.
    """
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

def main():
    sys.meta_path.insert(0, _TvFinder())
    import torch
    # ⚠️ **transformers 5.17 的类名**：旧的 `WhisperForConditionalLM` 在 5.x
    # 里**改名**成 `WhisperForConditionalGeneration` ⇒ ⇒ 顶层 lazy import 会回
    # 「cannot import name」⇒ ⇒ 这里**从子模块直导**（不靠顶层 re-export）⇒ ⇒
    # 换上游版本时这一行是**唯一**要改的地方。
    from transformers.models.whisper.modeling_whisper import (
        WhisperForConditionalGeneration as WhisperForConditionalLM,
    )
    from transformers.models.whisper.processing_whisper import WhisperProcessor

    # 音频：sensevoice 目录里那两段样例（16 kHz / 单声道 / PCM16）
    # —— 同一段音频让上游与 neuron's candle 腿读，避免「换音频换结论」。
    samples = []
    for name, wav in (
        ("en", os.path.join(ASR_ROOT, "sensevoice-small", "en.wav")),
        ("zh", os.path.join(ASR_ROOT, "sensevoice-small", "zh.wav")),
    ):
        if os.path.isfile(wav):
            samples.append((name, wav))

    models = {}
    for model_id in ("whisper-tiny", "whisper-base"):
        d = os.path.join(ASR_ROOT, model_id)
        if not os.path.isdir(d):
            print("跳过（盘上没有）：" + d)
            continue
        proc = WhisperProcessor.from_pretrained(d)
        mdl = WhisperForConditionalLM.from_pretrained(d, dtype=torch.float32).eval()
        rows = {}
        for name, wav in samples:
            # NOTE: read bytes ourselves -- transformers 5.x processor no longer
            # accepts a path string ("could not convert string to float").
            # NOTE: transformers 5.x wants DECODED float samples (not bytes,
            # not a path) -> decode the wav ourselves with the stdlib `wave`
            # module, exactly like neuron's `asr::wav::decode_wav` does.
            pcm = decode_wav_pcm16(wav)
            inputs = proc(pcm, sampling_rate=16000, return_tensors="pt")
            with torch.no_grad():
                ids = mdl.generate(inputs.input_features, language="en", task="transcribe")
            text = proc.batch_decode(ids, skip_special_tokens=True)[0].strip()
            rows[name] = text
            print(model_id, name, "->", repr(text))
        models[model_id] = rows

    payload = {
        "note": (
            "上游 transformers 口径的 ASR 基准（transformers 5.17.0 / torch 2.11 / "
            "fp32 / CPU）—— 同一段 16 kHz 单声道 PCM16 音频，WhisperProcessor + "
            "WhisperForConditionalLM.generate(language='en', task='transcribe')。"
            "SenseVoiceSmall 不在这份基准里（上游栈是 FunASR，本机没装 ⇒ 那格欠）。"
        ),
        "samples": {name: wav for name, wav in samples},
        "models": models,
    }
    with open(FIXTURE, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=1, ensure_ascii=False)
        f.write("\n")
    print("已写入 " + FIXTURE)


if __name__ == "__main__":
    main()
