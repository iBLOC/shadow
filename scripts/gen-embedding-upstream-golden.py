#!/usr/bin/env python3
"""重生成「上游向量化基准」夹具（fixtures/neuron-embedding-upstream-golden.json）。

为什么要有这一支：neuron 的向量化那一族要**逐值**对得上上游 sentence-transformers
（口径不同：池化方式／归一化／精度）⇒ ⇒ 「出向量了」不等于「算得对」⇒ ⇒ 基准
必须**入仓**（fixtures/neuron-embedding-upstream-golden.json），而基准又必须
**可复跑**（换上游版本时要能重新量一遍）。

怎么跑（在本仓根）：

    python scripts/gen-embedding-upstream-golden.py

依赖：torch ＋ transformers（本地已装：torch 2.11.0+cu128／transformers 5.17.0）
权重来源：~/.neuron/models/embedding/<model_id>（neuron 自己的下载器拉下来的，
**含 1_Pooling/config.json** ⇒ ⇒ 池化口径照它走）。

⚠️ **为什么不改用户环境**：本机 torch 与 torchvision 版本不匹配 ⇒ ⇒ 直接
`import transformers` 会炸在 `torchvision::nms` ⇒ ⇒ 这里用一个**只拦
torchvision 命名空间**的 meta-path finder 把 torchvision stub 掉 ⇒ ⇒
**不动 pip、不动 torch** ⇒ ⇒ 上游真身（transformers 的 BertModel）仍然在算。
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
    "neuron-embedding-upstream-golden.json",
)
MODEL_ROOT = os.path.join(os.path.expanduser("~"), ".neuron", "models", "embedding")
TEXT = "hello world"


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


def pool(out, mask, mode):
    h = out.last_hidden_state
    if mode == "cls":
        return h[:, 0]
    m = mask.unsqueeze(-1).expand(h.size()).float()
    return (h * m).sum(1) / m.sum(1).clamp(min=1e-9)


def pooling_mode(model_dir):
    """池化口径读**模型自带的** 1_Pooling/config.json（BGE 官方是 CLS）。"""
    cfg_path = os.path.join(model_dir, "1_Pooling", "config.json")
    if not os.path.exists(cfg_path):
        return "mean"
    with open(cfg_path, "r", encoding="utf-8") as f:
        cfg = json.load(f)
    return "cls" if cfg.get("pooling_mode_cls_token") else "mean"


def main():
    sys.meta_path.insert(0, _TvFinder())
    import torch
    from transformers import AutoModel, AutoTokenizer

    models = {}
    for model_id in ("all-minilm-l6-v2", "bge-base-en-v1.5"):
        d = os.path.join(MODEL_ROOT, model_id)
        if not os.path.isdir(d):
            print("跳过（盘上没有）：" + d)
            continue
        mode = pooling_mode(d)
        tok = AutoTokenizer.from_pretrained(d)
        mdl = AutoModel.from_pretrained(d, dtype=torch.float32).eval()
        enc = tok(TEXT, return_tensors="pt")
        with torch.no_grad():
            out = mdl(**enc)
        v = pool(out, enc["attention_mask"], mode)
        v = torch.nn.functional.normalize(v, p=2, dim=1)
        vec = v[0].tolist()
        models[model_id] = {"dim": len(vec), "pooling": mode, "vector": vec}
        print(model_id, "pooling=", mode, "dim=", len(vec))

    payload = {
        "note": (
            "上游 sentence-transformers 口径的基准（transformers 5.17.0 / torch 2.11 / "
            "fp32 / CPU）—— 输入 'hello world'，按模型自带的 1_Pooling 口径池化并 L2 "
            "归一化。bge 官方是 CLS 池化，MiniLM 是 mean。"
        ),
        "text": TEXT,
        "models": models,
    }
    with open(FIXTURE, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=1, ensure_ascii=False)
        f.write("\n")
    print("已写入 " + FIXTURE)


if __name__ == "__main__":
    main()
