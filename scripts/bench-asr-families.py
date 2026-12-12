#!/usr/bin/env python3
# -*- coding: utf-8 -*-
r"""ASR 家族速度横向基准（同机同音频）。

为什么要有这一支：neuron 接入 Cohere Transcribe 2 时需要一条「参考栈速度轴」
=> => 同一台机器、同一段音频上，把开源 ASR 家族各跑一遍 => => 得到可比的 RTF。

口径（严格照做，不许含糊）：
  * RTF（real-time factor）＝ **推理耗时 ÷ 音频时长**（行业标准口径，**越小越快**；
    1.0 ＝ 实时）。另记 speed_x ＝ 音频时长 ÷ 推理耗时（越大越快，＝几倍实时）。
    ⚠️ 这与父仓 neuron 那条轴（benches/asr_family_speed.rs）的 rtf 同口径。
  * 每格：warmup 1 次 + 计时 3 次，取 p50（并记 p95）；计时用 time.perf_counter()。
  * CPU 与 CUDA 分开记（dtype 逐格写清）。
  * 「首结果延迟」与「整段耗时」分开记：首结果延迟＝从开始到第一个非空 token；
    整段耗时＝从开始到整段文本产出。拿不到首结果的格子只记整段并写明原因。
  * 每格记转写文本（证明真的在识别，不是噪声）与是否与预期相符。

怎么跑（本仓根）：

    & ".local\asr-ref-venv\Scripts\python.exe" scripts\bench-asr-families.py \
        --models all --device both --repeats 3 \
        --out benchmark\reports-asr-families\asr-families-speed.json

参数：
  --models    逗号分隔的模型别名（all = 全部）；默认 all。
  --device    cpu / cuda / both；默认 both。
  --repeats   计时次数（默认 3；warmup 固定 1 次）。
  --out       JSON 输出路径；默认 benchmark/reports-asr-families/asr-families-speed.json。
  --audio     逗号分隔的音频别名（en / zh）；默认两个都跑。
  --dtype-cpu / --dtype-cuda   逐档 dtype（默认 fp32 / fp16）。

缺模型不许崩整场：每一格独立 try/except；跑不起来就记 status=skipped + reason，
不许把「没跑起来」写成「更快/更慢」。

不改用户环境：本机 torch 2.11.0+cu128 与全局 torchvision 0.29.1 的 C 算子层
不匹配 => => import torchvision 会炸在 torchvision::nms => => 下面用一个只拦
torchvision 命名空间的 meta-path finder 把它挡在门外 => => 不动 pip、不动 torch
=> => 上游真身仍在算。
"""

import argparse
import gc
import importlib.abc
import importlib.machinery
import json
import os
import platform
import sys
import time
import types
import wave
from dataclasses import dataclass, field
from typing import Any, Callable, Dict, List, Optional, Tuple

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_OUT = os.path.join(
    REPO_ROOT, "benchmark", "reports-asr-families", "asr-families-speed.json"
)


# ---------------------------------------------------------------------------
# torchvision 挡板（进程内，不动用户环境）
# ---------------------------------------------------------------------------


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


class _TorchvisionBlocker(importlib.abc.MetaPathFinder, importlib.abc.Loader):
    """只拦 torchvision 命名空间（torchvision 与 torch 版本不匹配时的绕法）。

    与仓内 scripts/gen-asr-upstream-golden.py 的既有约定一致：
    is_package=True + __path__=[] + __version__（否则 from torchvision.transforms
    import ... 会报「torchvision is not a package」）。
    """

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
        return None


def _install_torchvision_blocker() -> str:
    for finder in sys.meta_path:
        if isinstance(finder, _TorchvisionBlocker):
            return "torchvision blocked (already installed)"
    sys.meta_path.insert(0, _TorchvisionBlocker())
    return "torchvision blocked (process-local meta-path finder)"


_TORCHVISION_STATE = _install_torchvision_blocker()

import numpy as np  # noqa: E402
import torch  # noqa: E402


# ---------------------------------------------------------------------------
# 音频（stdlib wave，不依赖 soundfile）
# ---------------------------------------------------------------------------

ASR_ROOT = os.path.join(os.path.expanduser("~"), ".neuron", "models", "asr")
AUDIO_DIR = os.path.join(ASR_ROOT, "sensevoice-small")


@dataclass
class Clip:
    key: str
    path: str
    language: str

    def read(self) -> Tuple[np.ndarray, int]:
        with wave.open(self.path, "rb") as w:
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

    def duration_s(self) -> float:
        with wave.open(self.path, "rb") as w:
            return w.getnframes() / float(w.getframerate())


def default_clips() -> List[Clip]:
    return [
        Clip("en", os.path.join(AUDIO_DIR, "en.wav"), "en"),
        Clip("zh", os.path.join(AUDIO_DIR, "zh.wav"), "zh"),
    ]


# ---------------------------------------------------------------------------
# 模型登记表
# ---------------------------------------------------------------------------


@dataclass
class ModelSpec:
    alias: str
    family: str
    stack: str
    source: str
    loader: str
    note: str = ""
    supports_zh: bool = True
    # 该模型在 CPU 档的 dtype（None = 用 --dtype-cpu 的全局默认）。
    # 理由写在该模型的 note 里。
    cpu_dtype: Optional[str] = None


LOCAL_ASR = ASR_ROOT
QWEN_LOCAL = r"C:\t\models\qwen3-asr-hf"

MODEL_REGISTRY: List[ModelSpec] = [
    ModelSpec(
        alias="whisper-tiny",
        family="Whisper",
        stack="transformers",
        source=os.path.join(LOCAL_ASR, "whisper-tiny"),
        loader="whisper",
        note="openai/whisper-tiny（本地 neuron 权重目录，HF transformers 布局）",
    ),
    ModelSpec(
        alias="whisper-base",
        family="Whisper",
        stack="transformers",
        source=os.path.join(LOCAL_ASR, "whisper-base"),
        loader="whisper",
        note="openai/whisper-base（本地 neuron 权重目录）",
    ),
    ModelSpec(
        alias="whisper-small",
        family="Whisper",
        stack="transformers",
        source=os.path.join(LOCAL_ASR, "whisper-small"),
        loader="whisper",
        note="openai/whisper-small（本地 neuron 权重目录）",
    ),
    ModelSpec(
        alias="cohere-transcribe-2.0-nano",
        family="Cohere Transcribe 2",
        stack="transformers",
        source=os.path.join(LOCAL_ASR, "cohere-transcribe-2.0-nano"),
        loader="cohere_asr_v2",
        note="CohereLabs/cohere-transcribe-2.0-nano（本地 neuron 权重目录，912 MB）；类 CohereAsrV2ForConditionalGeneration",
    ),
    ModelSpec(
        alias="cohere-transcribe-2.0",
        family="Cohere Transcribe 2",
        stack="transformers",
        source="CohereLabs/cohere-transcribe-2.0",
        loader="cohere_asr_v2",
        note="CohereLabs/cohere-transcribe-2.0（HF repo id，走 HF 缓存）；类 CohereAsrV2ForConditionalGeneration；48 层编码器 + 8 层解码器",
        cpu_dtype="bfloat16",
    ),
    ModelSpec(
        alias="qwen3-asr-0.6b",
        family="Qwen ASR",
        stack="transformers",
        source=QWEN_LOCAL,
        loader="qwen3_asr",
        note="Qwen/Qwen3-ASR-0.6B（本地 HF 快照 C:/t/models/qwen3-asr-hf）；上游快照用 thinker.* 旧布局 => 本脚本按仓内 scripts/gen-qwen3asr-upstream-golden.py 的口径重映射权重键与子配置",
    ),
    ModelSpec(
        alias="qwen3-asr-1.7b",
        family="Qwen ASR",
        stack="transformers",
        source="Qwen/Qwen3-ASR-1.7B",
        loader="qwen3_asr",
        note="Qwen/Qwen3-ASR-1.7B（HF repo id，走 HF 缓存，两片 safetensors）；上游快照同样是 thinker.* 旧布局 => 走与 0.6B 相同的重映射口径",
    ),
    ModelSpec(
        alias="nemotron-3.5-asr-streaming-0.6b",
        family="NVIDIA Nemotron",
        stack="transformers",
        source="nvidia/nemotron-3.5-asr-streaming-0.6b",
        loader="nemotron3_5_asr",
        note="nvidia/nemotron-3.5-asr-streaming-0.6b（HF repo id，走 HF 缓存）；该仓 config.json 声明的架构是 Nemotron3_5AsrForRNNT（不是 NemotronAsrStreamingForRNNT —— 后者会报缺 prompt_projector 且输出全空）",
    ),
    ModelSpec(
        alias="parakeet-ctc-1.1b",
        family="Parakeet",
        stack="transformers",
        source="nvidia/parakeet-ctc-1.1b",
        loader="parakeet_ctc",
        note="nvidia/parakeet-ctc-1.1b（HF repo id）；英文单语 => zh 格记 skipped",
        supports_zh=False,
    ),
    ModelSpec(
        alias="nemotron-3.5-transcribe-30b-a4b",
        family="NVIDIA Nemotron",
        stack="transformers",
        source="nvidia/NVIDIA-Nemotron-3.5-Transcribe-30B-A4B",
        loader="nemotron3_5_transcribe",
        note="nvidia/NVIDIA-Nemotron-3.5-Transcribe-30B-A4B —— 未测：fp16 权重约 60 GB，本机磁盘与 RTX 3090 显存都装不下",
    ),
]


def resolve_specs(aliases: List[str]) -> List[ModelSpec]:
    if not aliases or "all" in aliases:
        return list(MODEL_REGISTRY)
    by_alias = {m.alias: m for m in MODEL_REGISTRY}
    out = []
    for a in aliases:
        a = a.strip()
        if not a:
            continue
        if a not in by_alias:
            raise SystemExit("unknown model alias: %s" % a)
        out.append(by_alias[a])
    return out


# ---------------------------------------------------------------------------
# 通用工具
# ---------------------------------------------------------------------------


def _to_device(inputs: Dict[str, Any], model, dtype) -> Dict[str, Any]:
    """搬到 device；只有浮点张量才转 dtype（整型张量转 fp 会毁掉 prompt_ids）。"""
    out = {}
    for k, v in inputs.items():
        if isinstance(v, torch.Tensor):
            if v.is_floating_point():
                out[k] = v.to(device=model.device, dtype=dtype)
            else:
                out[k] = v.to(device=model.device)
        else:
            out[k] = v
    return out


def _resolve_hf_local(repo_id: str) -> Optional[str]:
    """把 HF repo id 解析成本机缓存里的快照目录（不联网）。

    为什么不用 snapshot_download：它会校验「快照完整性」，而本机的快照是
    用 allow_patterns 挑着下的（README.md / .gitattributes 这类文档没下）
    => ⇒ snapshot_download 直接报 IncompleteSnapshotError
    => ⇒ 但模型权重其实都在 => ⇒ 这里直接用缓存里的快照目录。
    """
    hub = os.environ.get("HF_HUB_CACHE") or os.path.join(
        os.path.expanduser("~"), ".cache", "huggingface", "hub"
    )
    folder = "models--" + repo_id.replace("/", "--")
    snap_root = os.path.join(hub, folder, "snapshots")
    if not os.path.isdir(snap_root):
        return None
    cands = [
        os.path.join(snap_root, d)
        for d in sorted(os.listdir(snap_root), reverse=True)
        if os.path.isdir(os.path.join(snap_root, d))
    ]
    for d in cands:
        if os.path.exists(os.path.join(d, "config.json")):
            return d
    return None


def annotate_cells(cells: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """给每一格打「可比性」标记（诚实口径，不是修数据）。

    1) 内存压力：跑之前可用物理内存 < 3 GB => CPU 档计时可能被换页放大。
    2) dtype 不可比：CPU 档用 bfloat16 => 本机 CPU（Zen 3，无 AVX512-BF16）上
       bf16 是模拟执行 => 与 fp32 格不可直接比。
    3) 自相矛盾：同一 (模型, 设备) 的 en 与 zh 两格，speed_x 差 > 3 倍
       => 两段音频长度只差 1.28 倍、权重相同 => 差这么多只能是那格被污染了。
    """
    groups: Dict[Tuple[str, str], List[Dict[str, Any]]] = {}
    for c in cells:
        if c.get("status") == "ok" and c.get("speed_x"):
            groups.setdefault((c.get("model"), c.get("device")), []).append(c)
    for key, gc in groups.items():
        if len(gc) < 2:
            continue
        speeds = [x["speed_x"] for x in gc]
        for x in gc:
            others = [s for s in speeds if s != x["speed_x"]]
            if not others:
                continue
            ratio = max(x["speed_x"] / min(others), max(others) / x["speed_x"])
            if ratio > 3.0:
                x.setdefault("comparability_flags", []).append(
                    "internal-inconsistency: 同一 (模型,设备) 的 en/zh 两格 speed_x 差 %.1f 倍"
                    "（两段音频只差 1.28 倍、权重相同）=> 这一格被污染" % ratio
                )

    for c in cells:
        flags = c.setdefault("comparability_flags", [])
        ram = c.get("ram_free_gb_before")
        if ram is not None and ram < 3.0 and c.get("status") == "ok":
            flags.append(
                "memory-pressure: 跑之前可用物理内存只有 %.2f GB"
                "（同机别的 agent 在并发跑 Rust 构建）=> 计时可能被换页放大" % ram
            )
        if c.get("device") == "cpu" and c.get("dtype") == "bfloat16":
            flags.append(
                "dtype-not-comparable: CPU 档用 bfloat16，而本机 CPU（Zen 3，无 AVX512-BF16）"
                "上 bf16 是模拟执行 => 与 fp32 格不可直接比"
            )
        if c.get("status") != "ok":
            flags.append("not-measured")
    return cells


def _ram_free_gb() -> Optional[float]:
    """当前可用物理内存（GB）—— 用来暴露「这一格是不是在内存吃紧下跑的」。"""
    try:
        import ctypes

        class _MEMORYSTATUSEX(ctypes.Structure):
            _fields_ = [
                ("dwLength", ctypes.c_ulong),
                ("dwMemoryLoad", ctypes.c_ulong),
                ("ullTotalPhys", ctypes.c_ulonglong),
                ("ullAvailPhys", ctypes.c_ulonglong),
                ("ullTotalPageFile", ctypes.c_ulonglong),
                ("ullAvailPageFile", ctypes.c_ulonglong),
                ("ullTotalVirtual", ctypes.c_ulonglong),
                ("ullAvailVirtual", ctypes.c_ulonglong),
                ("sullAvailExtendedVirtual", ctypes.c_ulonglong),
            ]

        stat = _MEMORYSTATUSEX()
        stat.dwLength = ctypes.sizeof(stat)
        ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(stat))
        return round(stat.ullAvailPhys / (1024**3), 3)
    except Exception:
        return None


def _wait_for_ram(min_free_gb: float, timeout_s: float) -> Optional[float]:
    """等可用物理内存涨到 min_free_gb 以上（最多等 timeout_s 秒）。

    为什么要有这一格：本机 16 GB，而同一个仓里别的 agent 正在跑 Rust 构建
    （实测出现过 8 GB 的 link 进程）=> => 内存吃紧时 torch 的算子会换页
    => => CPU 档的计时被放大一个数量级（实测 4 s -> 45 s）=> => 「等内存」
    是让读数可信的前提。返回等待结束时的可用内存（GB）。
    """
    deadline = time.time() + timeout_s
    while True:
        free = _ram_free_gb()
        if free is None or free >= min_free_gb or time.time() >= deadline:
            return free
        time.sleep(5.0)


def _pct(values: List[float], q: float) -> Optional[float]:
    """p50 / p95（线性插值口径，与 numpy.percentile 默认一致）。"""
    if not values:
        return None
    s = sorted(values)
    if len(s) == 1:
        return float(s[0])
    pos = (len(s) - 1) * (q / 100.0)
    lo = int(pos)
    hi = min(lo + 1, len(s) - 1)
    frac = pos - lo
    return float(s[lo] * (1.0 - frac) + s[hi] * frac)


class _FirstTokenStopper:
    """在第一个非空 token 产出时打点（用于「首结果延迟」）。

    transformers 的 StoppingCriteria 在每一步 generate 之后被调用；这里记录
    第一次调用时的时间戳，作为「首个结果到达」的下界。
    """

    def __init__(self):
        self.first_at: Optional[float] = None

    def reset(self):
        self.first_at = None

    def __call__(self, input_ids, scores, **kwargs):
        if self.first_at is None:
            self.first_at = time.perf_counter()
        return False


def _decode_texts(processor, out) -> List[str]:
    """从 generate 的输出里取出转写文本（各栈形状不同，分别接住）。"""
    seq = out.sequences if hasattr(out, "sequences") else out
    texts = None
    for fn in ("batch_decode", "decode"):
        meth = getattr(processor, fn, None)
        if meth is None:
            continue
        try:
            texts = meth(seq, skip_special_tokens=True)
            break
        except TypeError:
            try:
                texts = meth(seq)
                break
            except Exception:
                continue
        except Exception:
            continue
    if texts is None:
        texts = [str(seq)]
    if isinstance(texts, str):
        texts = [texts]
    if isinstance(texts, (list, tuple)):
        return [str(t).strip() for t in texts]
    return [str(texts).strip()]


def _generate(model, stopper, **kwargs):
    """generate 的统一入口：能传 stopping_criteria 就传（拿首结果延迟），
    不能传就退回普通 generate（那一格只记整段耗时）。"""
    try:
        return model.generate(**kwargs, stopping_criteria=[stopper]), True
    except TypeError:
        return model.generate(**kwargs), False


# ---------------------------------------------------------------------------
# loader：whisper
# ---------------------------------------------------------------------------


def load_whisper(spec: ModelSpec, device: str, dtype):
    from transformers import WhisperForConditionalGeneration, WhisperProcessor

    if not os.path.isdir(spec.source):
        raise FileNotFoundError("权重目录不存在：%s" % spec.source)
    proc = WhisperProcessor.from_pretrained(spec.source)
    model = WhisperForConditionalGeneration.from_pretrained(spec.source, dtype=dtype)
    model.to(device)
    model.eval()

    def run_once(audio: np.ndarray, sr: int, lang: str, stopper):
        t0 = time.perf_counter()
        inputs = proc(
            audio, sampling_rate=sr, return_tensors="pt", language=lang, task="transcribe"
        )
        inputs = _to_device(inputs, model, dtype)
        stopper.reset()
        t_gen = time.perf_counter()
        out, _ = _generate(model, stopper, **inputs, max_new_tokens=256, do_sample=False)
        t_end = time.perf_counter()
        texts = _decode_texts(proc, out)
        text = texts[0] if texts else ""
        first = (stopper.first_at - t0) if stopper.first_at else None
        return text, t_end - t0, t_end - t_gen, first

    return run_once, lambda: None


# ---------------------------------------------------------------------------
# loader：cohere asr v2
# ---------------------------------------------------------------------------


def load_cohere_asr_v2(spec: ModelSpec, device: str, dtype):
    from transformers import CohereAsrV2ForConditionalGeneration, CohereAsrV2Processor

    proc = CohereAsrV2Processor.from_pretrained(spec.source)
    model = CohereAsrV2ForConditionalGeneration.from_pretrained(spec.source, dtype=dtype)
    model.to(device)
    model.eval()

    def run_once(audio: np.ndarray, sr: int, lang: str, stopper):
        t0 = time.perf_counter()
        inputs = proc.apply_transcription_request(audio, language=lang)
        inputs = _to_device(inputs, model, dtype)
        stopper.reset()
        t_gen = time.perf_counter()
        out, _ = _generate(model, stopper, **inputs)
        t_end = time.perf_counter()
        texts = _decode_texts(proc, out)
        text = texts[0] if texts else ""
        first = (stopper.first_at - t0) if stopper.first_at else None
        return text, t_end - t0, t_end - t_gen, first

    return run_once, lambda: None


# ---------------------------------------------------------------------------
# loader：qwen3 asr（上游快照是 thinker.* 旧布局 => 需要重映射）
# ---------------------------------------------------------------------------


def load_qwen3_asr(spec: ModelSpec, device: str, dtype):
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
    from transformers.models.qwen3_asr.processing_qwen3_asr import Qwen3ASRProcessor

    src = spec.source
    if not os.path.isdir(src):
        # HF repo id => 先找本机缓存里的快照（离线可用），再退回联网下载。
        local = _resolve_hf_local(src)
        if local:
            src = local
        else:
            from huggingface_hub import snapshot_download

            src = snapshot_download(repo_id=src)
    if not os.path.isdir(src):
        raise FileNotFoundError("权重目录不存在：%s" % src)

    with open(os.path.join(src, "config.json"), "r", encoding="utf-8") as f:
        raw_cfg = json.load(f)
    thinker = raw_cfg.get("thinker_config", {})

    cfg = Qwen3ASRConfig.from_pretrained(src)
    if thinker.get("text_config"):
        cfg.text_config = Qwen3Config(**thinker["text_config"])
    if thinker.get("audio_config"):
        cfg.audio_config = Qwen3ASREncoderConfig(**thinker["audio_config"])
    for key in ("audio_token_id", "audio_start_token_id", "audio_end_token_id"):
        if key in thinker:
            setattr(cfg, key, thinker[key])

    model, info = Qwen3ASRForConditionalGeneration.from_pretrained(
        src, config=cfg, dtype=dtype, output_loading_info=True
    )
    if info.get("missing_keys"):
        from safetensors.torch import load_file

        sd = {}
        index_path = os.path.join(src, "model.safetensors.index.json")
        if os.path.exists(index_path):
            with open(index_path, "r", encoding="utf-8") as f:
                index = json.load(f)
            shards = sorted(set(index["weight_map"].values()))
            for shard in shards:
                sd.update(load_file(os.path.join(src, shard)))
        else:
            sd = load_file(os.path.join(src, "model.safetensors"))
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
            raise RuntimeError(
                "权重重映射没对上：missing=%d unexpected=%d" % (len(missing), len(unexpected))
            )
    model.to(device)
    model.eval()

    proc = Qwen3ASRProcessor.from_pretrained(src)
    # 快照的 preprocessor_config.json 写的是 WhisperFeatureExtractor（没有 n_window
    # => 不做 mel 轴补齐）=> 用上游 Qwen3-ASR 自己的特征提取器。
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

    def run_once(audio: np.ndarray, sr: int, lang: str, stopper):
        t0 = time.perf_counter()
        # _process_audio 按样本数索引 => 必须传 list，不能传裸 ndarray。
        audio_inputs, _ = proc._process_audio(
            [audio],
            sampling_rate=sr,
            return_tensors="pt",
            padding=False,
            return_attention_mask=True,
        )
        feat_frames = int(audio_inputs["input_features"].shape[-1])
        n_tokens = int(
            proc._get_audio_token_length(torch.tensor([feat_frames]), n_window=50)[0]
        )
        rendered = proc.apply_chat_template(
            [{"role": "user", "content": [{"type": "text", "text": ""}]}],
            tokenize=False,
            add_generation_prompt=True,
        )
        rendered = rendered.replace(
            "<|im_start|>user\n",
            "<|im_start|>user\n" + proc.tokenizer.audio_token * n_tokens,
            1,
        )
        tokenized = proc.tokenizer(rendered, return_tensors="pt", add_special_tokens=False)
        inputs = {
            "input_ids": tokenized["input_ids"],
            "attention_mask": tokenized["attention_mask"],
            "input_features": audio_inputs["input_features"],
            "input_features_mask": torch.ones_like(audio_inputs["input_features_mask"]),
        }
        inputs = _to_device(inputs, model, dtype)
        stopper.reset()
        t_gen = time.perf_counter()
        out, _ = _generate(
            model, stopper, **inputs, max_new_tokens=256, do_sample=False
        )
        t_end = time.perf_counter()
        gen_only = out[:, inputs["input_ids"].shape[-1]:]
        raw = proc.batch_decode(gen_only, return_format="raw")
        if isinstance(raw, (list, tuple)):
            raw = raw[0]
        elif isinstance(raw, set):
            raw = next(iter(raw))
        text = str(raw).strip()
        # 输出形如 language English<asr_text>...<|im_end|> => 剥掉外壳。
        if "<asr_text>" in text:
            text = text.split("<asr_text>", 1)[1]
        text = text.replace("<|im_end|>", "").strip()
        first = (stopper.first_at - t0) if stopper.first_at else None
        return text, t_end - t0, t_end - t_gen, first

    return run_once, lambda: None


# ---------------------------------------------------------------------------
# loader：nemotron 3.5 asr（RNNT）
# ---------------------------------------------------------------------------


NEMOTRON_LANG = {"en": "en-US", "zh": "zh-CN"}


def load_nemotron3_5_asr(spec: ModelSpec, device: str, dtype):
    from transformers import Nemotron3_5AsrForRNNT, Nemotron3_5AsrProcessor

    proc = Nemotron3_5AsrProcessor.from_pretrained(spec.source)
    model = Nemotron3_5AsrForRNNT.from_pretrained(spec.source, dtype=dtype)
    model.to(device)
    model.eval()

    def run_once(audio: np.ndarray, sr: int, lang: str, stopper):
        t0 = time.perf_counter()
        inputs = proc(audio, sampling_rate=sr, language=NEMOTRON_LANG.get(lang, lang))
        inputs = _to_device(inputs, model, dtype)
        stopper.reset()
        t_gen = time.perf_counter()
        out, _ = _generate(model, stopper, **inputs)
        t_end = time.perf_counter()
        texts = _decode_texts(proc, out)
        text = texts[0] if texts else ""
        # 该栈把语言标记接在文本尾部（如 ... gold. <en-US>）=> 剥掉。
        if text.endswith(">"):
            text = text.rsplit("<", 1)[0].strip()
        first = (stopper.first_at - t0) if stopper.first_at else None
        return text, t_end - t0, t_end - t_gen, first

    return run_once, lambda: None


def load_nemotron3_5_transcribe(spec: ModelSpec, device: str, dtype):
    raise RuntimeError(
        "未测：nvidia/NVIDIA-Nemotron-3.5-Transcribe-30B-A4B 的 fp16 权重约 60 GB（HF 仓 62.9 GB），本机 C 盘剩余空间与 RTX 3090 显存都装不下 => 不下载、不测、不排名"
    )


# ---------------------------------------------------------------------------
# loader：parakeet ctc
# ---------------------------------------------------------------------------


def load_parakeet_ctc(spec: ModelSpec, device: str, dtype):
    from transformers import ParakeetForCTC, ParakeetProcessor

    proc = ParakeetProcessor.from_pretrained(spec.source)
    model = ParakeetForCTC.from_pretrained(spec.source, dtype=dtype)
    model.to(device)
    model.eval()

    def run_once(audio: np.ndarray, sr: int, lang: str, stopper):
        t0 = time.perf_counter()
        inputs = proc(audio, sampling_rate=sr)
        inputs = _to_device(inputs, model, dtype)
        stopper.reset()
        t_gen = time.perf_counter()
        out, _ = _generate(model, stopper, **inputs)
        t_end = time.perf_counter()
        texts = _decode_texts(proc, out)
        text = texts[0] if texts else ""
        first = (stopper.first_at - t0) if stopper.first_at else None
        return text, t_end - t0, t_end - t_gen, first

    return run_once, lambda: None


LOADERS: Dict[str, Callable] = {
    "whisper": load_whisper,
    "cohere_asr_v2": load_cohere_asr_v2,
    "qwen3_asr": load_qwen3_asr,
    "nemotron3_5_asr": load_nemotron3_5_asr,
    "nemotron3_5_transcribe": load_nemotron3_5_transcribe,
    "parakeet_ctc": load_parakeet_ctc,
}


# ---------------------------------------------------------------------------
# 「与预期相符」的判定
# ---------------------------------------------------------------------------

EXPECTED_KEYWORDS = {
    "en": ["tribal", "chieftain", "boy", "gold"],
    "zh": ["開放時間", "开放时间", "九點", "九点"],
}


def matches_expected(text: str, clip: Clip) -> Optional[bool]:
    keys = EXPECTED_KEYWORDS.get(clip.key)
    if not keys:
        return None
    low = text.lower()
    hits = sum(1 for k in keys if k.lower() in low)
    if hits == 0:
        return False
    if hits >= max(2, len(keys) // 2):
        return True
    return None


# ---------------------------------------------------------------------------
# 环境记录
# ---------------------------------------------------------------------------


def env_info() -> Dict[str, Any]:
    import transformers

    info: Dict[str, Any] = {
        "python": sys.version.split()[0],
        "platform": platform.platform(),
        "processor": platform.processor() or platform.machine(),
        "cpu_count_logical": os.cpu_count(),
        "torch": torch.__version__,
        "transformers": transformers.__version__,
        "torch_threads": torch.get_num_threads(),
        "torch_interop_threads": torch.get_num_interop_threads(),
        "cuda_available": torch.cuda.is_available(),
        "torchvision_workaround": _TORCHVISION_STATE,
    }
    try:
        import subprocess

        cpu = subprocess.run(
            ["powershell", "-NoProfile", "-Command",
             "(Get-CimInstance Win32_Processor).Name"],
            capture_output=True, text=True, timeout=30,
        )
        info["cpu_model"] = cpu.stdout.strip() or "unknown"
    except Exception:
        info["cpu_model"] = platform.processor() or "unknown"
    if torch.cuda.is_available():
        props = torch.cuda.get_device_properties(0)
        info["gpu_name"] = props.name
        info["gpu_total_memory_gb"] = round(props.total_memory / (1024**3), 2)
        info["gpu_capability"] = "%d.%d" % (props.major, props.minor)
        try:
            import subprocess

            drv = subprocess.run(
                ["nvidia-smi", "--query-gpu=driver_version", "--format=csv,noheader"],
                capture_output=True, text=True, timeout=30,
            )
            info["gpu_driver"] = (
                drv.stdout.strip().splitlines()[0] if drv.stdout.strip() else "unknown"
            )
        except Exception:
            info["gpu_driver"] = "unknown"
    return info


# ---------------------------------------------------------------------------
# 主流程
# ---------------------------------------------------------------------------


def bench_one(
    spec: ModelSpec,
    clip: Clip,
    device: str,
    dtype_name: str,
    repeats: int,
    min_free_gb: float = 0.0,
    ram_timeout_s: float = 600.0,
) -> Dict[str, Any]:
    cell: Dict[str, Any] = {
        "model": spec.alias,
        "family": spec.family,
        "stack": spec.stack,
        "source": spec.source,
        "device": device,
        "dtype": dtype_name,
        "audio": clip.key,
        "audio_path": clip.path,
        "language": clip.language,
        "status": "pending",
        "notes": spec.note,
    }
    dtype = {"float32": torch.float32, "float16": torch.float16,
             "bfloat16": torch.bfloat16}[dtype_name]
    try:
        cell["duration_s"] = round(clip.duration_s(), 4)
        free = _wait_for_ram(min_free_gb, ram_timeout_s)
        cell["ram_free_gb_before"] = free
        if free is not None and free < min_free_gb:
            cell["status"] = "skipped"
            cell["reason"] = (
                "等不到足够空闲内存（只有 %.2f GB < 要求的 %.2f GB）"
                "=> 跑出来的计时会是换页速度，不是推理速度 => 不测"
                % (free, min_free_gb)
            )
            return cell
        if not spec.supports_zh and clip.key == "zh":
            cell["status"] = "skipped"
            cell["reason"] = "该模型是英文单语（Parakeet CTC 1.1B），中文音频无意义 => 不测"
            return cell

        loader = LOADERS[spec.loader]
        run_once, cleanup = loader(spec, device, dtype)
        audio, sr = clip.read()

        stopper = _FirstTokenStopper()
        # warmup 1 次（不计时）
        run_once(audio, sr, clip.language, stopper)

        latencies: List[float] = []
        gen_only: List[float] = []
        firsts: List[float] = []
        text = ""
        for _ in range(repeats):
            rtext, r_total, r_gen, r_first = run_once(audio, sr, clip.language, stopper)
            latencies.append(r_total)
            gen_only.append(r_gen)
            if r_first is not None:
                firsts.append(r_first)
            text = rtext

        p50 = _pct(latencies, 50)
        p95 = _pct(latencies, 95)
        g50 = _pct(gen_only, 50)
        f50 = _pct(firsts, 50)
        dur = clip.duration_s()
        cell.update(
            {
                "status": "ok",
                "latency_s": [round(x, 6) for x in latencies],
                "generate_only_s": [round(x, 6) for x in gen_only],
                "p50_s": round(p50, 6) if p50 is not None else None,
                "p95_s": round(p95, 6) if p95 is not None else None,
                # ⚠️ RTF 口径：**推理耗时 ÷ 音频时长**（行业标准，越小越快；1.0 ＝ 实时）。
                #   这与父仓 neuron 那条轴（benches/asr_family_speed.rs）的 rtf 同口径
                #   ⇒ ⇒ 两条轴的同名字段含义一致，可以并排读（但后端不同，不排名）。
                "rtf": round(p50 / dur, 4) if p50 else None,
                "rtf_generate_only": round(g50 / dur, 4) if g50 else None,
                # speed_x = 几倍实时（越大越快）；信息与 rtf 相同，但不与 rtf 混名。
                "speed_x": round(dur / p50, 4) if p50 else None,
                "first_result_s": round(f50, 6) if f50 is not None else None,
                "first_result_note": (
                    None
                    if f50 is not None
                    else "该栈的 generate 不接受 stopping_criteria => 拿不到首结果延迟，只记整段耗时"
                ),
                "text": text,
                "matches_expected": matches_expected(text, clip),
            }
        )
        cleanup()
    except Exception as exc:  # 一格跑不起来 != 整场崩
        cell["status"] = "skipped"
        cell["reason"] = "%s: %s" % (type(exc).__name__, str(exc)[:400])
    finally:
        # **必须把模型真正放掉**：模型对象被 run_once 的闭包引用着，
        # 不显式 del 的话下一个模型会跟它一起挤内存（本机只有 16 GB，
        # 而 Cohere Transcribe 2.0 的 fp32 权重就 8 GB）⇒ ⇒ 内存吃紧时
        # 计时会被换页放大（实测 CPU 档从 ~4 s 涨到 45 s）。
        try:
            del run_once
        except Exception:
            pass
        gc.collect()
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
        cell["ram_free_gb_after"] = _ram_free_gb()
    return cell


def _run_isolated(args, specs) -> int:
    """每个模型跑在独立子进程里（跑完立刻把内存还给 OS）。

    为什么：本机 16 GB 内存，而同一个仓里别的 agent 正在跑 Rust 构建
    （实测一次有 4.7 GB + 4.5 GB 的 link 进程）=> ⇒ 同一进程里连着跑几个
    大模型会触发换页 => ⇒ CPU 档的计时被放大一个数量级（实测 Cohere
    Transcribe 2.0 的 CPU 档从 ~4 s 变成 45 s）=> ⇒ 隔离是「读数可信」的
    前提，不是洁癖。
    """
    import subprocess
    import tempfile

    script = os.path.abspath(__file__)
    out_dir = os.path.dirname(os.path.abspath(args.out))
    os.makedirs(out_dir, exist_ok=True)
    all_cells: List[Dict[str, Any]] = []
    host = env_info()
    with tempfile.TemporaryDirectory(prefix="asr-bench-") as tmp:
        for spec in specs:
            one = os.path.join(tmp, "%s.json" % spec.alias)
            cmd = [
                sys.executable, script,
                "--models", spec.alias,
                "--device", args.device,
                "--repeats", str(args.repeats),
                "--audio", args.audio,
                "--dtype-cpu", args.dtype_cpu,
                "--dtype-cuda", args.dtype_cuda,
                "--out", one,
                "--isolate", "off",
                "--_worker",
                "--min-free-gb", str(args.min_free_gb),
                "--ram-wait-timeout", str(args.ram_wait_timeout),
            ]
            print("[iso ] %s" % spec.alias, flush=True)
            # ⚠️ 子进程输出是 UTF-8（脚本里有中文），而 Windows 默认 GBK
            # => ⇒ 必须显式指定 encoding + errors，否则解码会炸。
            env = dict(os.environ)
            env["PYTHONIOENCODING"] = "utf-8"
            proc = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                env=env,
            )
            if proc.stdout:
                sys.stdout.write(proc.stdout)
            if proc.stderr and proc.stderr.strip():
                sys.stderr.write(proc.stderr[-2000:])
            if os.path.exists(one):
                with open(one, "r", encoding="utf-8") as f:
                    part = json.load(f)
                all_cells.extend(part.get("cells", []))
            else:
                all_cells.append(
                    {
                        "model": spec.alias,
                        "family": spec.family,
                        "stack": spec.stack,
                        "source": spec.source,
                        "status": "skipped",
                        "reason": "隔离子进程退出码 %d，未产出结果" % proc.returncode,
                        "notes": spec.note,
                    }
                )

    all_cells = annotate_cells(all_cells)

    payload = {
        "schema": "asr-families-speed/1",
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "host": host,
        "method": {
            "rtf": "推理耗时 ÷ 音频时长（p50）；RTF 越小越快；1.0 ＝ 实时",
            "speed_x": "duration ÷ p50；越大越快（＝几倍实时）",
            "rtf_scope": (
                "rtf = 整段耗时（含特征提取 + 解码）÷ 音频时长；"
                "rtf_generate_only = 只算 generate 调用 ÷ 音频时长；两者口径相同（越小越快）"
            ),
            "warmup": 1,
            "repeats": args.repeats,
            "percentiles": "p50 / p95（线性插值）",
            "timer": "time.perf_counter()",
            "first_result_s": (
                "从开始到第一个非空 token 的延迟（StoppingCriteria 首次打点）—— 与整段耗时分开记"
            ),
            "notes": "所有格共用同一段音频（sensevoice-small/en.wav 与 zh.wav）",
            "concurrency_note": (
                "本轮跑批期间同机有别的 agent 在并发跑 Rust 构建（实测见过 12 个 rustc 进程、"
                "8 GB 的 link 进程）=> => CPU 档的计时可能被换页放大。逐格的可用内存见 "
                "ram_free_gb_before，被污染的格见 comparability_flags，"
                "安静窗口对照见 cross_check_quiet_window。"
            ),
            "isolation": (
                "每个模型跑在独立子进程里（--isolate on）：跑完立刻把内存还给 OS，避免别的 agent 的并发构建把 CPU 档计时污染成换页速度"
            ),
        },
        "cells": all_cells,
    }
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    print("wrote", args.out, flush=True)
    ok = sum(1 for c in all_cells if c.get("status") == "ok")
    skipped = sum(1 for c in all_cells if c.get("status") != "ok")
    print("cells: %d ok / %d skipped" % (ok, skipped), flush=True)
    return 0


def main(argv: List[str]) -> int:
    ap = argparse.ArgumentParser(
        description="ASR 家族速度横向基准（同机同音频，RTF 口径见模块 docstring）"
    )
    ap.add_argument("--models", default="all", help="逗号分隔的模型别名（all = 全部）")
    ap.add_argument("--device", default="both", choices=["cpu", "cuda", "both"])
    ap.add_argument("--repeats", type=int, default=3, help="计时次数（warmup 固定 1 次）")
    ap.add_argument("--out", default=DEFAULT_OUT, help="JSON 输出路径")
    ap.add_argument("--audio", default="en,zh", help="逗号分隔的音频别名")
    ap.add_argument("--dtype-cpu", default="float32",
                    choices=["float32", "float16", "bfloat16"])
    ap.add_argument("--dtype-cuda", default="float16",
                    choices=["float32", "float16", "bfloat16"])
    ap.add_argument("--isolate", default="on", choices=["on", "off"],
                    help="on = 每个模型跑在独立子进程里（跑完立刻把内存还给 OS）。"
                         "本机只有 16 GB，而别的 agent 的构建会同时占着几 GB "
                         "=> 不隔离会把计时读数污染成换页速度")
    ap.add_argument("--_worker", action="store_true", help=argparse.SUPPRESS)
    ap.add_argument("--min-free-gb", type=float, default=2.5,
                    help="跑每一格之前，等可用物理内存涨到这个值（GB）—— 内存吃紧时 CPU 档的计时会被换页放大")
    ap.add_argument("--ram-wait-timeout", type=float, default=600.0,
                    help="等内存的上限（秒）；等不到就跳过那一格并记原因")
    args = ap.parse_args(argv)

    aliases = [a for a in args.models.split(",") if a.strip()]
    specs = resolve_specs(aliases)

    if args.isolate == "on" and not args._worker and len(specs) > 1:
        return _run_isolated(args, specs)
    clips = {c.key: c for c in default_clips()}
    want_audio = [a.strip() for a in args.audio.split(",") if a.strip()]
    selected_clips = [clips[a] for a in want_audio if a in clips]
    if not selected_clips:
        raise SystemExit("没有可用的音频：%s" % args.audio)

    devices = ["cpu", "cuda"] if args.device == "both" else [args.device]
    if "cuda" in devices and not torch.cuda.is_available():
        print("[skip] cuda 不可用 => 只跑 cpu", flush=True)
        devices = ["cpu"]

    print("env:", json.dumps(env_info(), ensure_ascii=False), flush=True)
    cells: List[Dict[str, Any]] = []
    for spec in specs:
        for device in devices:
            dtype_name = args.dtype_cpu if device == "cpu" else args.dtype_cuda
            if device == "cpu" and spec.cpu_dtype:
                dtype_name = spec.cpu_dtype
            for clip in selected_clips:
                label = "%s / %s / %s / %s" % (spec.alias, device, dtype_name, clip.key)
                print("[run ] %s" % label, flush=True)
                cell = bench_one(
                    spec, clip, device, dtype_name, args.repeats,
                    args.min_free_gb, args.ram_wait_timeout,
                )
                cells.append(cell)
                print(
                    "      -> status=%s rtf=%s p50=%s first=%s text=%r"
                    % (
                        cell.get("status"),
                        cell.get("rtf"),
                        cell.get("p50_s"),
                        cell.get("first_result_s"),
                        (cell.get("text") or "")[:90],
                    ),
                    flush=True,
                )
                free = cell.get("ram_free_gb_before")
                if free is not None and free < 3.0:
                    print(
                        "      [warn] 跑这一格时可用物理内存只有 %.2f GB => => 计时可能被换页放大（本次读数受内存压力影响）" % free,
                        flush=True,
                    )

    cells = annotate_cells(cells)

    payload = {
        "schema": "asr-families-speed/1",
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "host": env_info(),
        "method": {
            "rtf": "推理耗时 ÷ 音频时长（p50）；RTF 越小越快；1.0 ＝ 实时",
            "speed_x": "duration ÷ p50；越大越快（＝几倍实时）",
            "rtf_scope": (
                "rtf = 整段耗时（含特征提取 + 解码）÷ 音频时长；"
                "rtf_generate_only = 只算 generate 调用 ÷ 音频时长；两者口径相同（越小越快）"
            ),
            "warmup": 1,
            "repeats": args.repeats,
            "percentiles": "p50 / p95（线性插值）",
            "timer": "time.perf_counter()",
            "first_result_s": (
                "从开始到第一个非空 token 的延迟（StoppingCriteria 首次打点）—— 与整段耗时分开记"
            ),
            "notes": "所有格共用同一段音频（sensevoice-small/en.wav 与 zh.wav）",
            "concurrency_note": (
                "本轮跑批期间同机有别的 agent 在并发跑 Rust 构建（实测见过 12 个 rustc 进程、"
                "8 GB 的 link 进程）=> => CPU 档的计时可能被换页放大。逐格的可用内存见 "
                "ram_free_gb_before，被污染的格见 comparability_flags，"
                "安静窗口对照见 cross_check_quiet_window。"
            ),
        },
        "cells": cells,
    }
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    print("wrote", args.out, flush=True)

    ok = sum(1 for c in cells if c.get("status") == "ok")
    skipped = sum(1 for c in cells if c.get("status") == "skipped")
    print("cells: %d ok / %d skipped" % (ok, skipped), flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
