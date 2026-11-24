# neuron 对 MTP / Flash Attention 等的支持评估 ＋ Strata 推理方案对 neuron 的改进参考（2026-11-24）

> 用户诉求逐字：「neuron评估对mtp，Flash Attention 等的支持情况同时分析最近开源项目strata推理引擎的推理方案对neuron的改进参考」
>
> **口径**：**纯评估型文档，零代码改动**。评估对象是 neuron 的**本地推理**面（四条 LLM 腿：candle ／ mistralrs ／ llamacpp ／ litert）＋ Strata（Niko1221/Strata，MIT）的推理方案。
>
> **三档权威，本文每条判定都带档**：
> · **源码级** —— 读到 pin 住的依赖源码逐行判定（neuron 仓 ＋ 本地 cargo checkout／registry 源码）⇒ ⇒ 最硬的一档；
> · **文档级** —— 上游仓库文档逐字引用（Strata 的 README／HOW_IT_WORKS／DETAILS）⇒ ⇒ 那是**它自己说的**，不是我们测的；
> · **未验** —— 没有真权重／真机读数 ⇒ ⇒ **不许当结论用**，只当「待测的假设」。

---

## ① 一句话结论

**neuron 的上游能力早就够 MTP 与 Flash Attention 了，但一条都没接线。**

- **MTP（多 token 预测／推测解码）**：mistral.rs v0.9.5 自带**一整套**推测解码子系统（内置 MTP 头 ＋ DFlash 草案模型 ＋ 自适应深度调谐器 ＋ paged 推测缓存 ＋ 接受率指标）；llama-cpp-2 0.1.161 也导出 `MtpSpeculative` 包装，而 neuron's runtime **一次都没调用过它们**。
- **Flash Attention**：neuron 自己有 `flash-attn` feature，但**只覆盖 candle 腿**（vendored 的 qwen2／qwen3 ＋ llama）、**默认 feature 不开**、**只对 CUDA 有效**；mistral.rs 那边还有 `flash-attn`（FA2）与 `flash-attn-v3`（FA3）两个 feature，**neuron 一个都没启用**。
- ⇒ ⇒ **Strata 报告的「1.6–1.8× 加速」的技术内核（用模型自带的 MTP 头猜、整批验）就在 neuron's pin 里** ⇒ ⇒ 差的是**几个旋钮**，不是差一个引擎。

---

## ② neuron 四条腿 × 六项能力（源码级矩阵）

| 能力 | candle 腿 | mistralrs 腿 | llamacpp 腿 | litert 腿 |
|---|---|---|---|---|
| **MTP／推测解码** | ❌ 无（**逐 token 一次前向**） | ⬜ 上游有（`speculative/{builtin_mtp,dflash,autotuner,paged_rows,cache}.rs`）**neuron 未启用** | ⬜ 上游有（llama.cpp 0.6.0 的 nextn／MTP ＋ `llama_cpp::speculative`）**neuron 未启用** | ❌ 无（白名单两模型） |
| **Flash Attention** | ⬜ neuron 自带 feature（`src/llm/vendor/{qwen2,qwen3,llama_hd}.rs`）**默认关** ＋ **仅 CUDA** | ⬜ mistral.rs 有 `flash-attn`／`flash-attn-v3` feature **neuron 未启用** | ⬜ ggml-cuda 的 fattn 内核在 pin 里，**但 neuron's feature 链不编 CUDA ⇒ 拿不到** | ❌ 无 |
| **KV 缓存** | 全精度 concat（`ConcatKvCache`），**不可分页** | mistral.rs paged attention（要 `cuda`／`metal` feature 才编）＋ prefix cache（默认开） | 上下文即 KV；**`n_ctx` 默认 2048** | — |
| **前缀缓存** | ❌ 无（每次请求清缓存重算） | ✅ 有（mistral.rs 默认开） | ❌ 无（每次 `chat()` 新建 `LlamaContext`） | ❌ 无 |
| **并发** | ❌ **生成全程持模型锁 ⇒ 串行** | ✅ mistral.rs 引擎内连续批处理（neuron 调度器默认同模型 4 并发） | 每次新建 context（可并发，显存翻倍） | — |
| **量化** | ❌ 无（只 f32／f16／bf16） | ✅ ISQ（q4_0／q8_0；q4_k 由 candle ISQ 自选） | ✅ GGUF 全量化族 | — |

**图例**：✅ 已接线 ｜ ⬜ 上游有、neuron 未接线 ｜ ❌ 没有。

---

## ③ MTP 判定（逐条钉到源码）

### ❶ mistralrs 腿 —— 上游有**完整**的推测解码子系统，neuron 一次都没调

mistral.rs v0.9.5（pin：`rev = "v0.9.5"` ⇒ 本地 checkout `465191d`）里：

| 落点 | 内容 |
|---|---|
| `mistralrs-core/src/speculative/config.rs:19` | `SpeculativeConfig` 枚举 |
| `…/config.rs:34,71` | `MtpConfig` ＋ `MtpConfig::builtin(n_predict)` —— **用模型自带的 MTP 头当草案层**（不是另找一个小模型） |
| `…/config.rs:80,85` | `with_draft_sampling_method` ＋ `with_draft_lm_head_isq` |
| `…/speculative/builtin_mtp.rs` | 内置 MTP 头的注意力输入（`MtpAttentionInputs`） |
| `…/speculative/dflash.rs`（182 KB） | **DFlash 草案模型**（另一族） |
| `…/speculative/autotuner.rs:194` | `SpeculativeAutotuner` —— **按接受率自动选深度**（`choose`／`record_verification`） |
| `…/speculative/paged_rows.rs` ＋ `cache.rs:97` | 推测状态与 **PagedAttention** 共存（`PagedSpeculativeCacheAccess`） |
| `…/engine/logger.rs:153,244-267` | 读数面：`MTP accept {rate}%` ＋ `mistralrs_speculative_draft_tokens_{proposed,accepted}_total` 指标 |
| `mistralrs-core/src/lib.rs:605-613` | `with_no_kv_cache`／`with_no_prefix_cache`／`with_prefix_cache_n` |
| `…/model_loader.rs:47`、`pipeline/{normal.rs:469, multimodal.rs:340, auto.rs:95}` | **`with_mtp(bool)`** —— 装载器的 MTP 开关 |
| `…/pipeline/loaders/mod.rs:71,192` | `MTP_CONFIG_KEY = "_mistralrs_mtp"` ＋ `inject_mtp_config_flag`（往 config.json 注入开关） |

而 **neuron 侧的 builder 只做了五件事**（`src/llm/mistralrs_runtime.rs:143-154`）：

```rust
ModelBuilder::new(&prepared).with_logging()
  → with_force_cpu() / with_device(Cuda(i))
  → with_dtype(d)
  → with_auto_isq(IsqBits::Four | Eight)
  → build()
```

⇒ ⇒ **没有 `with_mtp`、没有 `SpeculativeConfig`、没有 prefix-cache 旋钮** ⇒ ⇒ 推测解码那一族在 neuron's mistralrs 腿上**恒等于关**（源码级）。

### ❷ Qwen3.5／3.8 这一族的 MTP 头**能被装**（这一格是新的）

mistral.rs v0.9.5 的 `Qwen3_5Loader`（`pipeline/loaders/multimodal_loaders.rs`）**认识 MTP 头**：

- `mtp_layers(mtp)` 把 MTP 层算进层数（`multimodal_loaders.rs:7711, 8696`）；
- `paged_kv_layers(mtp)` 把 MTP 层的 KV 也纳入分页（`:7722, 8707`）；
- MTP 张量正则齐备：`mtp.fc.weight`、`mtp.layers.{N}.self_attn.{q,k,v,o}_proj.*`、`mtp.layers.{N}.mlp.*`（`:7411-7413, 8381-8382`）。

⇒ ⇒ **Qwen3.8-27B 的 `mtp_num_hidden_layers: 1`（父仓 2026-11-18 那份评估逐字取过证）在 mistralrs 腿是可装载的** ⇒ ⇒ 「开一个开关就得到 Strata 那一类收益」在**形状层**成立（**推断级，未实测**）。

### ❸ llamacpp 腿 —— 上游有 MTP，但 neuron's feature 链把它整条挡在外面

- pin 的 llama.cpp 已从 0.4.1 升到 **0.6.0**（`llama-cpp-sys-2-0.1.161/llama.cpp/CMakeLists.txt:6-8`：MAJOR 0／MINOR 6／PATCH 0）；
- 架构表同时认 `qwen35`／`qwen35moe`／`qwen4exp`（`llama-arch.cpp:41-44`）；MTP／nextn 张量在 `llama-arch.cpp:1015`（`blk.%d.nextn.*`）与 `llama-context.cpp`（82 处命中）；
- Rust 绑定已导出包装：`llama-cpp-2-0.1.161/src/speculative.rs:11`（`MtpSpeculativeParams`）／`:52`（`MtpSpeculative<'model>`，注释写明「Experimental wrappers for llama.cpp speculative decoding helpers」），上下文参数侧还有 MTP 草案位（`context/params/get_set.rs:134`）；
- **但**：neuron 的 `llamacpp = ["dep:llama-cpp-2"]`（`Cargo.toml`）而 llama-cpp-2 的 `default = ["openmp","android-shared-stdcxx","common"]`（其 `Cargo.toml:39`）**不含 cuda**（`:34 cuda = ["llama-cpp-sys-2/cuda"]`）⇒ ⇒ 那条腿**今天编出来是纯 CPU** ⇒ ⇒ MTP 草案与 fattn（FA 内核）都在 CUDA 后端里 ⇒ ⇒ 都拿不到；
- 而 neuron's llamacpp runtime 只调 `LlamaContextParams::default().with_n_ctx(...)`（`src/llm/llamacpp_runtime.rs:360-361, 445-446, 542-543`）⇒ ⇒ **没有任何草案上下文** ⇒ ⇒ `NEURON_LLAMA_CPP_GPU_LAYERS` 在当前 feature 链下**是个空旋钮**（源码级）。

### ❹ candle 腿 —— 逐 token 一次前向，没有任何批的余地

- 生成循环每次只喂**一个** token：`src/llm/candle_runtime.rs:772-775`（`forward(&next_input, offset)`）；
- 提示词**整段一次**前向（`:732-735`）⇒ ⇒ prefill 是一次 O(n²) 的 materialized SDPA；
- **采样搬回宿主**：每步把 logits 拉成 `Vec<f32>`（`:963-973`）**在 Rust 里**做 softmax／top-p／top-k（`:398-425`）⇒ ⇒ 248320 词表那一族，每步都在 PCIe 上搬几 MB；
- **KV 是全精度 concat**：vendored qwen3 用 `ConcatKvCache`（`src/llm/vendor/qwen3.rs:138,190,246`）、qwen2 用 `Option<(Tensor,Tensor)>` 逐次拼接（`vendor/qwen2.rs:153,210-218`）⇒ ⇒ 不可分页、不可量化；
- **生成全程持模型锁**（`candle_runtime.rs:867-871`：「Hold the model lock for the entire generation … concurrent forward passes would corrupt it」）⇒ ⇒ 同模型并发请求**实际串行**（调度器那 4 并发在 candle 腿上被这把锁抹平）。

---

## ④ Flash Attention 判定（逐条钉到源码）

### ❶ neuron 自带的 `flash-attn` feature —— **只对 candle 腿、只对 CUDA、默认关**

- feature 定义：`flash-attn = ["candle-transformers/flash-attn", "dep:candle-flash-attn"]`（neuron `Cargo.toml`）⇒ ⇒ **默认 feature 集是 `["candle"]`，不含它** ⇒ ⇒ **默认构建出来的二进制里没有 FA**；
- 运行时开关：`NEURON_USE_FLASH_ATTN`（`src/llm/candle_runtime.rs:64-76` 的 `parse_use_flash_attn`；真值 `1/true/TRUE/yes`，其余落回 `false`）；
- 覆盖：Llama 2/3 ＋ Mistral 走上游 candle-transformers 的字段（`:527-530`、`:545-549`、`:616-620`、`:635-640`）；**Qwen2／Qwen3 走 vendored 补丁**（`src/llm/vendor/qwen2.rs:225-233`、`vendor/qwen3.rs:253-256`，两份都是「Vendored from candle-transformers 0.9.2, patched with flash-attn support」）；
- ⚠️ **降级是静默的**：feature 没开而环境变量开了 ⇒ 只打一行 WARNING 就回落 SDPA（`:539-543`）⇒ ⇒ 「我开了 FA」可能根本没开；
- ⚠️ **Qwen3.5 不在覆盖里**（neuron `AGENTS.md:23-24` 逐字写明「Qwen 3.5 is NOT covered」＋ Qwen3.5 整族被 candle 腿显式拒绝）⇒ ⇒ **Qwen3.8-27B／Flash-Next 这一族在 candle 腿上永远走不到 FA 分支**；
- ⚠️ **手机（端脑）那条腿连 feature 都没有**：`telencephalon/Cargo.toml:133` 是 `neuron = { path = "../neuron", default-features = false }`，`:319` 的 `candle = ["neuron/candle"]` ⇒ ⇒ 出厂的 `.so` **只有 candle** ⇒ ⇒ 没有 flash-attn／cuda／mistralrs／llamacpp。

### ❷ mistral.rs 的 FA —— 有两个 feature，neuron 一个都没启用

- `mistralrs-core/Cargo.toml` 的 `[features]`：`flash-attn = ["cuda", "dep:mistralrs-flash-attn", "mistralrs-flash-attn/cuda"]`（FA2）＋ `flash-attn-v3 = ["cuda", "dep:candle-flash-attn-v3"]`（FA3）＋ `cuda`（含 `mistralrs-paged-attn/cuda`）＋ `metal`（含 `mistralrs-paged-attn/metal`）；
- neuron's `cuda` feature 透传的是 `mistralrs?/cuda`（neuron `Cargo.toml`）⇒ ⇒ **paged attention 拿到了，FA 没拿到** ⇒ ⇒ 要拿 FA 只差一个 feature 透传；
- ⚠️ **mistral.rs 没有 flashinfer 依赖**（`mistralrs-flash-attn` 走的是 candle 的 FA2／FA3）⇒ ⇒ 别把「mistral.rs 有 flashinfer」当既成事实——那是**没核过的说法**，本条按**未核**记。

### ❸ llamacpp 腿 —— 内核在 pin 里，但 CPU-only 的构建拿不到

ggml-cuda 侧的 FA 内核确实在 pin 里：`llama-cpp-sys-2-0.1.161/llama.cpp/ggml/src/ggml-cuda/` 下 `fattn-mma-f16.cuh`（171 处命中，FA3 式 MMA 内核）＋ `fattn-tile.cuh`（252）＋ `fattn.cu`（64）⇒ ⇒ **内核在**；但见 ❸ 上一节：neuron's feature 链不编 CUDA ⇒ ⇒ **这一腿今天跑的是 CPU 注意力**。

---

## ⑤ Strata 的推理方案（文档级 —— 它自己说的）

一手来源：`github.com/Niko1221/Strata` 的 `README.md` ／ `docs/HOW_IT_WORKS.md` ／ `docs/DETAILS.md` ／ `docs/MODELS.md`（MIT；引擎建在 llama.cpp／ggml 的一部分上，思想来自 Splash／ninfer／HyperQwen）。

**它的目标**：让 125B～180B 的 MoE（旗舰负载＝**Qwen3.8-Flash-Next**）跑在**单张 12 GB 消费级卡 ＋ 64 GB 内存**上。

### ❶ 记忆三级：GPU / RAM / SSD

- **VRAM**：注意力与 DeltaNet 混合器、门控残差、路由器、共享专家、输出头、**MTP 草案层**、KV cache（**从 64 K 上下文起，只留最常读的部分，其余从内存流式供给**），外加一个**自适应专家缓存**（对话中越用越准；文档称「每多 1 GB 显存 ≈ 多缓存约 700 个专家」）；
- **RAM**：全部 24,576 个专家常驻；**卡上没有的专家由 CPU 就地计算（AVX-512／AVX2，走 ggml 的 i-quant 内核），与 GPU 同时进行**；
- **SSD**：28.8 GB 的 **n-gram 查表**，每 token 只读几行。

### ❷ 预测式稀疏路由（Predictive Sparse Routing）

**提前 1–2 个 token 预测哪些专家会被用到**，提前排队做 DMA／PCIe 传输 ⇒ ⇒ 让「专家到货」和「专家要用」重叠。

### ❸ 猜，然后验（MTP 推测解码）

- 文档逐字：**「模型自己的 MTP 层最多起草 3 个 token；一次跑完 48 层把它们一起验；平均每趟过 2.4–3.2 个 token」**，报 **1.6–1.8× 加速**，**输出完全一致**（小模型只猜，大模型说了算）；
- 另有 **prompt lookup（n-gram 起草，最多 5 个 token）**，但**只在实测的接受率与成本划算时才开**（文档给：代码编辑场景 6–11% 更快，其它文本不变）。

### ❹ 长提示分块读 + 对话缓存

**长文本按最多 8,192 token 一块读**，**下一层的专家在 PCIe 上流式过来时，当前层的注意力已经在算** ⇒ ⇒ 提示处理 >1,000 tok/s；**首条消息之后保留对话，只读新增部分** ⇒ ⇒ 追问「秒起」。

### ❺ 其它可借鉴的开关（文档逐字）

`--spec-min-p`（起草层要多确信才多猜一个）｜ `--pcie-frac`（缺卡的那部分专家，是复制到 GPU 还是交给 CPU 算）｜ `--pool-workers`（几个线程算专家）｜ `--adapt-every/--adapt-swaps/--adapt-decay`（专家缓存跟得多紧）｜ `--prefill-pipe`（多卡分层时的分块流水）｜ `--calibrate`（**在用户自己机器上逐个测，只保留快 3% 以上的设置**）｜ 4 K 以上用 8-bit KV、64 K 起 KV 从内存流式。

### ❻ 它报的数（文档级，**它自己机器上的数**）

RTX 5070 12 GB ＋ Ryzen 5 7600 ＋ 64 GB DDR5，Q2_0 包：输出 **87.3 tok/s（1 K）→ 93.0（4 K）→ 81.8（32 K）→ 76.2（64 K）→ 73.7（128 K）→ 60.3（262 K）**；提示处理 **536（1 K）→ 2,171（32 K）**。⚠️ 文档自己写明「输出速度取决于文本，答案变了会差几个百分点」「其它卡／其它 CPU／更新引擎都不同」。

---

## ⑥ Strata → neuron 的改进参考（分四档）

### A 档｜**零代码或近零代码接线**（收益最大、成本最低）

| # | 改动 | 落点 | 预期拿到什么 | 风险 |
|---|---|---|---|---|
| **A1** | mistralrs 腿开 `with_mtp(true)`（照 `NEURON_MISTRALRS_ISQ` 的现成范式加一个 `NEURON_MISTRALRS_MTP`） | `src/llm/mistralrs_runtime.rs:143-154` 的 builder | **Strata 那一类收益（1.6–1.8×）**，因为 MTP 头就在模型里（Qwen3.8-27B：`mtp_num_hidden_layers: 1`） | ⚠️ 收益是**推断级**；接受率未量；只对**带 MTP 头**的族有效 |
| **A2** | mistralrs 的 `flash-attn`（FA2）／`flash-attn-v3`（FA3）透传 | neuron `Cargo.toml` 的 `cuda` feature 加 `mistralrs?/flash-attn` | 长提示 prefill 与长上下文解码的注意力成本 | ⚠️ 只在 CUDA 下有意义 ⇒ ⇒ **手机那条腿用不上**；FA3 依赖更新 |
| **A3** | llamacpp 腿把 `llama-cpp-2/cuda` 接进 feature 链 | neuron `Cargo.toml` 的 `llamacpp` feature | **一次解锁三样**：GPU 离屏（`NEURON_LLAMA_CPP_GPU_LAYERS` 从空旋钮变真旋钮）＋ ggml-cuda 的 fattn（FA）＋ nextn/MTP 路径 | ⚠️ 要 cmake ＋ libclang ＋ CUDA 工具链；构建链变重 |

### B 档｜**要写代码**（收益大，工程量可控）

| # | 改动 | 落点 | 说明 |
|---|---|---|---|
| **B1** | candle 腿把采样搬回设备侧（logits 留在 GPU，只把被选中的 token id 搬回宿主） | `src/llm/candle_runtime.rs:398-425, 963-973` | 今天每步搬全词表 logits（248320 词表 ≈ 1 MB／步）＋ Rust 侧 softmax ⇒ ⇒ 这是**纯搬运成本** |
| **B2** | candle 腿的 prefill 分块（配合分块注意力，别整段一次） | `candle_runtime.rs:732-735` | 现在整段提示一次前向 ⇒ ⇒ SDPA 下注意力矩阵 O(n²) |
| **B3** | 一次请求内的**前缀复用**（同会话追问只算新增后缀） | candle 腿每次 `clear_kv_cache()`（`:329-333`） | **这正是 Strata「对话缓存」那一格**；mistralrs 腿**默认就有**（prefix cache）⇒ ⇒ **candle 腿是缺口** |

### C 档｜**架构级**（Strata 的核心，neuron 今天不需要）

专家缓存／离屏（GPU↔RAM↔SSD 三级 ＋ 预测式稀疏路由 ＋ CPU 与 GPU 并行算专家）—— 这整套是为「**125B MoE 在 12 GB 卡上**」而生的；neuron 今天的模型盘子（≤27 B 稠密 ＋ 几个小 VL）**用不上** ⇒ ⇒ 不做。

### D 档｜**不用借鉴（上游已经有了）**

| Strata 的做法 | neuron 这边 | 结论 |
|---|---|---|
| 28.8 GB n-gram 查表 | mistral.rs v0.9.5 的 `qwen4_exp` 里**有 hashed n-gram PLE** ＋ `planned_resident_table_bytes`（`vision_models/qwen4_exp/ple.rs:42`）＋ `ngram_vocab_size_base: 20_000_000` | **不用抄** —— 要做的是把 `Qwen4Exp` 那条路**接通** |
| 连续批处理 | mistral.rs 引擎自带 | 不用抄 |
| GGUF 全量化族 | llama.cpp 自带 | 不用抄 |
| 对话／前缀缓存 | mistral.rs 默认开 | 不用抄（candle 腿例外 ⇒ ⇒ 见 B3） |

---

## ⑦ ⚠️ 订正：2026-11-18 那份 Qwen3.8 评估里**两格已经过期**

父仓 `docs/superpowers/architecture/2026-11-18-neuron-qwen3.8-support.md` 读的是 **mistral.rs v0.8.22**；neuron 在 **2026-11-19** 的依赖升级刀里把 pin 升到了 **v0.9.5** ⇒ ⇒ 那份文档的下面两格**前提变了**：

| 旧判定（2026-11-18） | 今天的事实（源码级） |
|---|---|
| 「mistralrs v0.8.22：**没有** `qwen4exp` loader ⇒ ⇒ **加载必败**」 | v0.9.5 **有** `Qwen4ExpLoader`（`multimodal_loaders.rs:8270`，注释逐字：「for Qwen4-Exp (Qwen3.8-Flash-Next): hybrid GDN + block-sparse attention」）＋ **原生 GGUF 装载**（`gguf/qwen4exp.rs`、`pipeline/gguf.rs:775 load_native_qwen4exp`）＋ paged config ＋ MTP 头（`:8575`）＋ 升序注册（`:377, 412`）⇒ ⇒ **Flash-Next 在 mistralrs 腿从「必败」变成「有专属 loader，仍未实测」** |
| 「Flash-Next **只有 llamacpp 腿认得** ⇒ 实验级」 | pin 的 llama.cpp 已 **0.4.1 → 0.6.0**（`llama-cpp-sys-2-0.1.161/llama.cpp/CMakeLists.txt:6-8`）⇒ ⇒ 架构表同时有 `qwen35`／`qwen35moe`／`qwen4exp`（`llama-arch.cpp:41-44`）⇒ ⇒ **那一格的前提也变了** |

⇒ ⇒ **但「未实测」这个性质一个字没变**（两条腿都仍无真权重读数）⇒ ⇒ **不许写「已支持」**。
⇒ ⇒ 另注：2026-11-18 那份文档里「llama-cpp-sys-2 **0.1.159** 内嵌 llama.cpp **0.4.1**」这一条**也已过期**（现在是 0.1.161／0.6.0）⇒ ⇒ 父仓文档本身要改的只有**这两格＋版本号**，**不改任何结论的措辞口径**。

---

## ⑧ 下一刀（三刀，按「最便宜且最能拿读数」排序）

**刀 1（最便宜、最该先做）：`NEURON_MISTRALRS_MTP` 开关 ＋ Qwen3.8-27B 真权重 A/B**
· 改动面：neuron `src/llm/mistralrs_runtime.rs`（一个 builder 调用 ＋ 一个环境变量解析 ＋ 文档与账本）；
· 验收口径：**实测级** —— 同一权重、同一提示、开／关两次，**报 tok/s 与首 token 延迟**，并把 mistral.rs 自己的 `mistralrs_speculative_draft_tokens_accepted_total` 指标读出来（**接受率才是那一格的真值**，不是 tok/s）；
· ⚠️ 负控：必须钉「**没开 MTP 时指标为零／没开时 tok/s 不变**」⇒ ⇒ 否则「开了快了一点」会被当成「MTP 起了作用」。

**刀 2：llamacpp 腿接 CUDA（`llama-cpp-2/cuda`）**
· 改动面：neuron `Cargo.toml` 一个 feature ＋ 构建脚本（要 cmake／libclang／CUDA 工具链）；
· 验收口径：① `NEURON_LLAMA_CPP_GPU_LAYERS` 从**空旋钮**变**真旋钮**（离屏层数可读）；② 同一 GGUF 在 CPU／GPU 两档的 tok/s 对照；③ 那一腿能不能**真的**起 MTP（llama-cpp-2 的 `MtpSpeculative` 接线）；
· ⚠️ 顺带把「线上二进制比仓库源码旧」那一族再查一遍（本刀的 pin 变了：0.1.159 → 0.1.161）。

**刀 3：mistralrs 的 FA（FA2／FA3）feature 链**
· 改动面：neuron `Cargo.toml` 的 `cuda` feature ＋ 一次真机读数；
· 验收口径：**长提示**（≥8 K／≥32 K）的 prefill tok/s 与首 token 延迟，FA 开／关对照；
· ⚠️ 手机那条腿用不上（没有 CUDA）⇒ ⇒ **别拿桌面端的数替手机端背书**。

---

## ⑨ 不做清单

- **不在 candle 腿自己实现 MTP** ⇒ ⇒ mistralrs 腿已经覆盖 ⇒ ⇒ 重复造轮子。
- **不为 Flash Attention 重写 candle 腿** ⇒ ⇒ vendored 补丁（qwen2／qwen3）已够 Qwen2／Qwen3 那一族。
- **不追 Strata 的专家离屏／预测式稀疏路由** ⇒ ⇒ 那是为 125B MoE 生的，neuron's 模型盘子不需要。
- **不在本刀里动 neuron's 调度器与锁语义** ⇒ ⇒ 「candle 腿生成全程持锁」是**另一族**（并发模型），与 MTP／FA 无关 ⇒ ⇒ 别混进这一刀。
- **不因为 Strata 存在就把 neuron's 本地腿降级成「代理层」** ⇒ ⇒ neuron's remote engine（`src/engine/remote.rs:88`）确实能指向任意 OpenAI 兼容端点（Strata 的 `127.0.0.1:8080/v1` 就在射程内），但那条路的**上游永远是非流式**（`:20-22`：upstream 永远非流式调用，再把整段响应**当成一个 delta** 重放）⇒ ⇒ **流式体感会退化** ⇒ ⇒ 只当「临时兜底」，不当「方案」。

---

## ⑩ 仍然欠着的

1. **本条全部读数是源码级／文档级** —— 没有真权重、没有真机读数 ⇒ ⇒ **不许说「已支持／已加速」**；
2. **MTP 接受率未量**（mistral.rs 把它做成指标了 ⇒ ⇒ 可读，但今天没读）；
3. **llamacpp 腿的 CUDA 链从未在本仓编过**（要 cmake ＋ libclang ＋ CUDA 工具链）；
4. **Flash-Next（`qwen4exp`）在 mistralrs 腿仍无真权重读数** ⇒ ⇒ §⑦ 那条订正是**形状级**，不是**实测级**；
5. **candle 腿「生成全程持模型锁」** ⇒ ⇒ 同模型并发请求实际串行 —— 这一格与 MTP 无关但直接影响体感，另刀；
6. **neuron 的 candle 腿 prefill 未分块** ⇒ ⇒ 长提示在 SDPA 下 O(n²)；
7. **Strata 是否启用 FA**：它建在 ggml 上（内核在），但它自己的文档**没有逐字说** ⇒ ⇒ **本条按未取证记**，不许替它下结论。

---

## ⑪ 取证来源

**本地一手（源码级）**
- neuron：`Cargo.toml`（feature 链）／`src/llm/{candle_runtime.rs, mistralrs_runtime.rs, llamacpp_runtime.rs, vendor/*.rs}`／`src/scheduler/mod.rs`（`default_concurrency = 4`，`:109`）／`src/engine/remote.rs`（流式降级，`:20-22`）
- mistral.rs v0.9.5（checkout `~/.cargo/git/checkouts/mistral.rs-d7a5d833e16ad691/465191d`）：`mistralrs-core/src/speculative/*`、`pipeline/loaders/{mod.rs,multimodal_loaders.rs}`、`pipeline/{normal,auto}.rs`、`engine/logger.rs`、`model_loader.rs`、`lib.rs`、`vision_models/qwen4_exp/*`、`mistralrs-core/Cargo.toml`
- llama-cpp-2 0.1.161 ＋ llama-cpp-sys-2 0.1.161（registry src）：`src/speculative.rs`、`src/context/params/get_set.rs`、`llama.cpp/CMakeLists.txt`、`llama.cpp/src/llama-arch.cpp`、`llama.cpp/ggml/src/ggml-cuda/fattn-*`
- 端脑：`telencephalon/Cargo.toml:133,319`
- 父仓既有读数：neuron `AGENTS.md` 的 A/B benchmark 表（candle-cuda bf16 **26.0–26.5 tok/s**／candle-cpu f16 **1.63–2.58**／llama-cuda q8_0 对照 **131–135**／mistralrs-cpu Q4_K **≈6.7**；MiniCPM5-1B 在 3090 上 **62.4 tok/s**）

**上游文档（文档级 —— 那是它自己说的）**
- Strata `README.md`（MIT）／`docs/HOW_IT_WORKS.md`（三级记忆、猜后验、8,192 token 分块）／`docs/DETAILS.md`（速度表、`--spec-min-p`／`--pcie-frac`／`--calibrate` 等开关、KV 策略）／`docs/MODELS.md`（各包内存与速度）
- 父仓：`docs/superpowers/architecture/2026-11-18-neuron-qwen3.8-support.md`（被 §⑦ 订正的那一份）

**Web 取证时效**：Strata 的事实取自 2026-11-24 当日拉取的仓库 `main` 分支文档；它每几天发一版 ⇒ ⇒ §⑤ 的数字与开关**会过期** ⇒ ⇒ 引用时必须带日期。
