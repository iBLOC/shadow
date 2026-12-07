#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Generate the upstream Qwen3-ASR golden (transformers 5.17, qwen3_asr).

Reads the local HF snapshot of Qwen/Qwen3-ASR-0.6B, transcribes the two
16 kHz mono PCM16 clips, and writes the JSON golden that
`tests/qwen3_asr_upstream_parity.rs` compares neuron's llama.cpp leg
against.

Environment (all optional, defaults are this machine's paths):
  NEURON_QWEN3ASR_HF_DIR  — HF snapshot dir  (default C:\\t\\models\\qwen3-asr-hf)
  NEURON_QWEN3ASR_OUT     — output JSON     (default alongside this script)

Discipline notes:
  * the USER'S ENVIRONMENT IS NEVER MODIFIED. This box has torch
    2.11.0+cu128 but a torchvision 0.29.1 that ships without `_C.pyd`,
    so its C operator layer never creates `torchvision::nms` and the
    import dies inside torch's fake-registration check. We register
    that operator ourselves, process-locally.
  * the checkpoint stores everything under a `thinker.` prefix and its
    real sub-configs under `thinker_config`, while transformers 5.17
    expects flat `text_config` / `audio_config` and bare parameter
    names -> both are remapped here (the loader would otherwise report
    612 missing keys and the model would emit garbage).
"""
import json
import os
import sys
import wave

import numpy as np
import torch


# Library objects register ops on construction and UNREGISTER them on
# destruction -> they must be kept alive for the whole process.
_KEEP_ALIVE = []


def _ensure_torchvision_nms_op():
    """Register the missing `torchvision::nms` / `torchvision::qnms` ops.

    torchvision 0.29.1 on this box ships WITHOUT `_C.pyd` => the operator
    namespace `torchvision::nms` was never created => the import dies with
    "operator torchvision::nms does not exist", which kills
    `import transformers`.

    The fix is process-local: DEF the schemas, then IMPL a trivial
    kernel for CompositeExplicitAutograd (NOT Meta: torchvision's own
    `_meta_registrations.py` calls `register_fake` for these ops and
    torch refuses to fake an op that already has a Meta implementation).
    The kernels are never called by this generator.
    """
    registered = []
    try:
        d = torch.library.Library("torchvision", "DEF")
        d.define("nms(Tensor boxes, Tensor scores, float iou_threshold) -> Tensor")
        d.define(
            "qnms(Tensor boxes, Tensor scores, float iou_threshold, float beta) -> Tensor"
        )
        registered.append("def")
        _KEEP_ALIVE.append(d)
    except Exception:
        pass
    for key in ("CompositeExplicitAutograd",):
        try:
            lib = torch.library.Library("torchvision", "IMPL", key)
            for name in ("nms", "qnms"):
                lib.impl(
                    name,
                    lambda boxes, scores, *a: torch.zeros(
                        0, dtype=boxes.dtype, device=boxes.device
                    ),
                )
            registered.append(key)
            _KEEP_ALIVE.append(lib)
        except Exception:
            pass
    return ",".join(registered) or "none"


_NMS_STATE = _ensure_torchvision_nms_op()

from transformers.models.qwen3 import Qwen3Config
from transformers.models.qwen3_asr.configuration_qwen3_asr import (
    Qwen3ASRConfig,
    Qwen3ASREncoderConfig,
)
from transformers.models.qwen3_asr.feature_extraction_qwen3_asr import (
    Qwen3ASRFeatureExtractor,
)
from transformers.models.qwen3_asr.modeling_qwen3_asr import (
    Qwen3ASRForConditionalGeneration,
)
from transformers.models.qwen3_asr.processing_qwen3_asr import (
    Qwen3ASRProcessor,
)

MODEL_DIR = os.environ.get("NEURON_QWEN3ASR_HF_DIR", r"C:\t\models\qwen3-asr-hf")
OUT = os.environ.get(
    "NEURON_QWEN3ASR_OUT",
    os.path.join(os.path.dirname(os.path.abspath(__file__)), "neuron-qwen3asr-upstream-golden.json"),
)

WAVS = {
    "en": os.path.expanduser(r"~\.neuron\models\asr\sensevoice-small\en.wav"),
    "zh": os.path.expanduser(r"~\.neuron\models\asr\sensevoice-small\zh.wav"),
}


def read_wav_mono_f32(path):
    """stdlib wave -> mono float32 at the file's own rate (no resample)."""
    with wave.open(path, "rb") as w:
        n_ch = w.getnchannels()
        sw = w.getsampwidth()
        sr = w.getframerate()
        raw = w.readframes(w.getnframes())
    if sw == 2:
        data = np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768.0
    elif sw == 4:
        data = np.frombuffer(raw, dtype="<i4").astype(np.float32) / 2147483648.0
    elif sw == 1:
        data = (np.frombuffer(raw, dtype=np.uint8).astype(np.float32) - 128.0) / 128.0
    else:
        raise ValueError("unsupported sample width: %d" % sw)
    if n_ch > 1:
        data = data.reshape(-1, n_ch).mean(axis=1)
    return data, sr


def build_model():
    """Load the checkpoint with the config/keys the snapshot really has."""
    with open(os.path.join(MODEL_DIR, "config.json"), "r", encoding="utf-8") as f:
        raw_cfg = json.load(f)
    thinker = raw_cfg.get("thinker_config", {})

    cfg = Qwen3ASRConfig.from_pretrained(MODEL_DIR)
    if thinker.get("text_config"):
        cfg.text_config = Qwen3Config(**thinker["text_config"])
    if thinker.get("audio_config"):
        cfg.audio_config = Qwen3ASREncoderConfig(**thinker["audio_config"])
    for key in ("audio_token_id", "audio_start_token_id", "audio_end_token_id"):
        if key in thinker:
            setattr(cfg, key, thinker[key])

    model, info = Qwen3ASRForConditionalGeneration.from_pretrained(
        MODEL_DIR, config=cfg, dtype=torch.float32, output_loading_info=True
    )

    if info.get("missing_keys"):
        from safetensors.torch import load_file

        sd = load_file(os.path.join(MODEL_DIR, "model.safetensors"))
        remapped = {}
        for k, v in sd.items():
            nk = k
            if nk.startswith("thinker.model."):
                nk = "model.language_model." + nk[len("thinker.model."):]
            elif nk.startswith("thinker.audio_tower."):
                nk = "model." + nk[len("thinker."):]
            elif nk.startswith("thinker.lm_head"):
                nk = nk[len("thinker."):]
            remapped[nk] = v
        for old, new in (
            ("model.audio_tower.proj1.", "model.multi_modal_projector.linear_1."),
            ("model.audio_tower.proj2.", "model.multi_modal_projector.linear_2."),
        ):
            for k in [k for k in list(remapped) if k.startswith(old)]:
                remapped[new + k[len(old):]] = remapped.pop(k)
        missing, unexpected = model.load_state_dict(remapped, strict=False)
        missing = [k for k in missing if not k.endswith("rotary_emb.inv_freq")]
        if missing or unexpected:
            raise SystemExit(
                "remap did not line up: missing=%d unexpected=%d"
                % (len(missing), len(unexpected)),
            )
    model.eval()
    return model


def build_processor():
    proc = Qwen3ASRProcessor.from_pretrained(MODEL_DIR)
    # The snapshot's preprocessor_config.json names WhisperFeatureExtractor
    # (no n_window => no mel-axis padding to a multiple of 100) -> use the
    # upstream Qwen3-ASR extractor, which implements that padding.
    proc.feature_extractor = Qwen3ASRFeatureExtractor(
        feature_size=128,
        sampling_rate=16000,
        hop_length=160,
        chunk_length=30,
        n_fft=400,
        dither=0.0,
        padding_value=0.0,
        n_window=50,
    )
    return proc


def transcribe(proc, model, path):
    audio, sr = read_wav_mono_f32(path)
    # `_process_audio` iterates range(len(audio)) -> a bare numpy array
    # would be indexed by SAMPLE COUNT -> wrap it in a list.
    audio_inputs, audio_replacements = proc._process_audio(
        [audio],
        sampling_rate=sr,
        return_tensors="pt",
        padding=False,
        return_attention_mask=True,
    )
    feat_frames = int(audio_inputs["input_features"].shape[-1])
    # The encoder consumes the PADDED mel axis -> the placeholder count
    # must match the padded length, not the real one (real 715 -> 93
    # tokens, padded 800 -> 104 tokens; llama.cpp's mtmd reports the same
    # 104 for this clip).
    n_tokens = int(
        proc._get_audio_token_length(torch.tensor([feat_frames]), n_window=50)[0]
    )
    rendered = proc.apply_chat_template(
        [{"role": "user", "content": [{"type": "text", "text": ""}]}],
        tokenize=False,
        add_generation_prompt=True,
    )
    marker = proc.tokenizer.audio_token
    rendered = rendered.replace(
        "<|im_start|>user\n",
        "<|im_start|>user\n" + marker * n_tokens,
        1,
    )
    tokenized = proc.tokenizer(rendered, return_tensors="pt", add_special_tokens=False)
    inputs = {
        "input_ids": tokenized["input_ids"],
        "attention_mask": tokenized["attention_mask"],
        "input_features": audio_inputs["input_features"],
        # the encoder consumes the padded axis -> the mask must cover it
        "input_features_mask": torch.ones_like(audio_inputs["input_features_mask"]),
    }
    with torch.no_grad():
        out = model.generate(**inputs, max_new_tokens=256, do_sample=False)
    # generate returns input + generated -> decode only the new tokens.
    gen_only = out[:, inputs["input_ids"].shape[-1]:]
    raw = proc.batch_decode(gen_only, return_format="raw")
    if isinstance(raw, (list, tuple)):
        raw = raw[0]
    elif isinstance(raw, set):
        raw = next(iter(raw))
    return raw.strip()


def main():
    print("torch", torch.__version__, "nms-op:", _NMS_STATE, flush=True)
    proc = build_processor()
    model = build_model()
    print(
        "embed dim:", tuple(model.get_input_embeddings().weight.shape), flush=True
    )
    out = {
        "note": (
            "上游 transformers 口径的 Qwen3-ASR 基准（transformers 5.17.0 / torch 2.11 / "
            "fp32 / CPU）—— Qwen/Qwen3-ASR-0.6B，同一段 16 kHz 单声道 PCM16 音频。"
            "模型先出语言再出转写：'language <NAME><asr_text>transcript'。"
        ),
        "model": "Qwen/Qwen3-ASR-0.6B",
        "samples": WAVS,
        "results": {},
    }
    for key, path in WAVS.items():
        text = transcribe(proc, model, path)
        out["results"][key] = text
        print(f"[{key}] {text}", flush=True)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
    print("wrote", OUT, flush=True)


if __name__ == "__main__":
    main()
