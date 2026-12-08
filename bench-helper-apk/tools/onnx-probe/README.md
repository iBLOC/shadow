# onnx-probe —— ORT EP 探针 ONNX 的生成器（Rust）

它替代的是已退休的 `bench-helper-apk/tools/make_probe_model.py`。

## 这张图是什么

合成负载（**不是**下载来的）：`input[1,3,256,256]` → 4 组 `Conv(3×3, pad 1) + Relu`（通道 64/64/128/128）
→ `MaxPool(2×2)` → `GlobalAveragePool` → `Flatten(axis=1)` → `Gemm` → `output[1,128]`。
opset 13，`ir_version = 8`，共 12 个节点、10 个初始化器。

为什么是合成的：

- 第一版太轻（12 KB，~1 ms/次）⇒ ⇒ 每个 execution provider 跑出来一模一样 ⇒ ⇒ 那是一把没有齿的尺子；
- 这一版够重（1.1 MB，桌面 CPU 约 150 ms/次）⇒ ⇒ GPU EP 与 CPU EP 才**分得开**。

## 怎么用

```powershell
# 生成（--size 可改输入边长）
cargo run --release --manifest-path bench-helper-apk/tools/onnx-probe/Cargo.toml -- \
  make --out bench-helper-apk/app/src/main/assets/probe_conv_gemm_256.onnx

# 规范化摘要（结构 + 每个初始化器字节的 sha256）
cargo run --release --manifest-path bench-helper-apk/tools/onnx-probe/Cargo.toml -- digest <path>

# 两份图对比（structure 档只看图结构；full 档连权重字节一起比）
cargo run --release --manifest-path bench-helper-apk/tools/onnx-probe/Cargo.toml -- \
  verify a.onnx b.onnx --scope full

# 内置自检（numpy 真值向量 ＋ 生成→读回→摘要稳定 ＋ 两次生成逐字节相同）
cargo run --release --manifest-path bench-helper-apk/tools/onnx-probe/Cargo.toml -- self-test
```

退出码：**0 = 通过 ／ 1 = 判红（不等／自检不过）／ 2 = 判不了（文件缺失、读不动、参数非法）**。

## 权重是怎么定的（这一段是本工具与旧脚本最不一样的地方）

`gemm_w` 的种子固定为 **99**（与旧脚本一致 ⇒ ⇒ 那一段权重与旧产物**逐字节相同**）。

`c0_w`..`c3_w` 的种子是 **`fnv1a64("cN") % 2^31`**（FNV-1a 64 位：offset basis
`0xcbf29ce484222325`、prime `0x100000001b3`，逐字节异或后乘、取低 64 位）。

⚠️ **旧脚本用的是 `abs(hash(name)) % 2^31`，而那不可复现** —— Python 3 的 `hash(str)`
**每进程带随机盐** ⇒ ⇒ 同一份脚本连跑两次产物 sha256 不同 ⇒ ⇒ 它 docstring 里那句
「clone the repo and run this to reproduce the benchmark environment」对 conv 权重**是假的**。
本工具换成确定性的 FNV-1a ⇒ ⇒ **同输入 ⇒ 产物逐字节相同**（这是净增的可复现性）。

## 随机数是**逐位**复现 numpy 的

权重不是随便造的：它们与 `numpy.random.RandomState(seed).randn(...)` **逐位相同**
（numpy 2.3.1 实测对拍）。规则（父仓逐位反解并用 5 个种子 × 16 值对拍验证）：

1. **32 位抽取** = 标准 MT19937（`init_genrand` 播种 ＋ 标准 twist ＋ 标准 tempering）。
2. **`rk_double`** = 两次 32 位抽取各取 27/26 位拼成 53 位：
   `a = next() >> 5`、`b = next() >> 6`、`u = (a << 26 | b) * 2^-53`。
3. **高斯** = polar（Marsaglia）法：抽 `x1, x2`，`r2 = x1² + x2²`，`r2 ∉ (0,1)` 则重抽；
   `f = sqrt(-2·ln(r2)/r2)`；**先返回 `f·x2`，把 `f·x1` 缓存起来**，下一次取缓存。
4. **算术顺序** = f64 高斯 → 转 f32（round-to-nearest-even）→ 在 f32 下乘 `0.02`。

## 对账闸

`scripts/check-probe-model-parity.mjs`（父仓）会：连跑两次产物 sha256 必须相同、
规范化摘要必须与 `fixtures/probe-model-golden.json` 一致、**structure 摘要必须仍等于旧
Python 产物的结构摘要**、旧 `.py` 必须已退役且全仓无悬空引用。
