"""Generate the ORT EP probe model (conv stack + GAP + Gemm).

The model is a synthetic workload, not a downloaded one: it is **not
committed** (the repo ignores `*.onnx`), so clone the repo and run this to
reproduce the benchmark environment:

    python bench-helper-apk/tools/make_probe_model.py \
        --out bench-helper-apk/app/src/main/assets/probe_conv_gemm.onnx

Why a synthetic model instead of a real one:
  - the first version was far too light (12 KB conv, ~1 ms per run) so every
    execution provider looked identical - a ruler with no teeth;
  - this one is heavy enough (1.1 MB, ~150 ms/iter on a desktop CPU) that a
    GPU execution provider is actually distinguishable from the CPU one.

Shape: input [1, 3, 256, 256] -> 4 conv blocks (64/64/128/128) -> maxpool
-> global average pool -> gemm -> output [1, 128].
"""
import argparse
import os
import sys

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper


def build(out_path: str, size: int) -> None:
    nodes = []
    inits = []

    def conv(name, x, cin, cout):
        w = (np.random.RandomState(abs(hash(name)) % 2**31)
             .randn(cout, cin, 3, 3).astype(np.float32) * 0.02)
        b = np.zeros(cout, dtype=np.float32)
        inits.append(numpy_helper.from_array(w, name + "_w"))
        inits.append(numpy_helper.from_array(b, name + "_b"))
        nodes.append(helper.make_node(
            "Conv", [x, name + "_w", name + "_b"], [name + "_o"],
            kernel_shape=[3, 3], pads=[1, 1, 1, 1], strides=[1, 1]))

    def relu(name, x):
        nodes.append(helper.make_node("Relu", [x], [name + "_o"]))

    prev = "input"
    cin = 3
    chans = [64, 64, 128, 128]
    for i, cout in enumerate(chans):
        conv("c%d" % i, prev, cin, cout)
        relu("r%d" % i, "c%d_o" % i)
        prev = "r%d_o" % i
        cin = cout

    nodes.append(helper.make_node("MaxPool", [prev], ["pool_o"],
                                  kernel_shape=[2, 2], strides=[2, 2]))
    nodes.append(helper.make_node("GlobalAveragePool", ["pool_o"], ["gap_o"]))
    nodes.append(helper.make_node("Flatten", ["gap_o"], ["flat_o"], axis=1))

    gw = np.random.RandomState(99).randn(cin, 128).astype(np.float32) * 0.02
    gb = np.zeros(128, dtype=np.float32)
    inits.append(numpy_helper.from_array(gw, "gemm_w"))
    inits.append(numpy_helper.from_array(gb, "gemm_b"))
    nodes.append(helper.make_node("Gemm", ["flat_o", "gemm_w", "gemm_b"], ["output"]))

    inp = helper.make_tensor_value_info("input", TensorProto.FLOAT, [1, 3, size, size])
    out = helper.make_tensor_value_info("output", TensorProto.FLOAT, [1, 128])
    graph = helper.make_graph(nodes, "probe_conv_gemm", [inp], [out], initializer=inits)
    model = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 13)])
    model.ir_version = 8  # ONNX Runtime mobile friendly
    onnx.checker.check_model(model)

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    onnx.save(model, out_path)
    print("wrote %s (%d bytes)" % (out_path, os.path.getsize(out_path)))

    # Optional sanity check on this machine (needs onnxruntime installed).
    try:
        import time

        import onnxruntime as ort
        sess = ort.InferenceSession(out_path, providers=["CPUExecutionProvider"])
        x = np.random.rand(1, 3, size, size).astype(np.float32)
        sess.run(None, {"input": x})
        t0 = time.perf_counter()
        for _ in range(3):
            sess.run(None, {"input": x})
        print("PC sanity: ~%.1f ms/iter" % ((time.perf_counter() - t0) / 3 * 1000))
    except ImportError:
        print("onnxruntime not installed - skipped the PC sanity run")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", required=True, help="output .onnx path")
    ap.add_argument("--size", type=int, default=256, help="input side length")
    args = ap.parse_args()
    try:
        build(args.out, args.size)
    except ImportError:
        print("pip install onnx numpy", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
