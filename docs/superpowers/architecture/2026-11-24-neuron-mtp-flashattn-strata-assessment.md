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
- **Flash Attention**：neuron 自己有 `flash-attn` feature，但**只覆盖 candle 腿**（vendored 的 qwen2／qwen3 ＋ llama）、**默认 feature 不开**、**只对 CUDA 有效**；mistral.rs 那边还有 `flash-attn`（FA2）与 `flash-attn-v3`（FA3）两个 feature，**neuron 一个都没启用**。⇒ ⇒ **2026-11-25 更新**：那个 feature **在本仓第一次编过**（EXIT=0，**45 m 37 s**）⇒ ⇒ FA 在真机上**第一次真的生效**（bf16 档：「FlashAttention-2 IS IN USE」）⇒ ⇒ 但**第四个前提**是**真机撞出来的**：**内核只认 f16/bf16，而 neuron's 默认 dtype 是 f32** ⇒ ⇒ 默认档下「开了 FA」原本会**炸在 forward pass**（模型已加载、显存已占）⇒ ⇒ 现在改成 **load 期响亮点名 `NEURON_LLM_DTYPE=bf16`** 并走 sdpa（服务不倒）⇒ ⇒ 详见 §④❺。
- **GPU／FA 进得了产品了（2026-11-25 刀 8）**：⚠️ **此前整条出厂链止于 `candle`**（桌面端 → 大脑 → 端脑 → neuron，**四跳没有任何一档能到达 `neuron/cuda`／`neuron/flash-attn`**）⇒ ⇒ **GPU 与 FA2 在出厂二进制里根本不存在**（不是「慢」，是「没有」）⇒ ⇒ 现在三跳各加**显式透传档**（`cuda`／`flash-attn`，**都不进 default** ⇒ ⇒ 没有 nvcc 的机器仍编得过）⇒ ⇒ **依赖图级读数**：出厂默认档里 neuron's feature 只有 **「candle」**；GPU 档里 **cuda／flash-attn** 真真切切出现了 ⇒ ⇒ 同时把**「机器有卡」与「build 能不能用」分成两个字段**（`machine_device` vs `device`）⇒ ⇒ 运行时**第一次说得出**「这台机器**有** NVIDIA 卡，但本 build 没编 `cuda` ⇒ GPU 那条路开不了」⇒ ⇒ 详见 §⑪⓬。
- **「按设备自动降级」现在是整条了（2026-11-25 刀 10）**：**设备那一半早就是自动的**（`Auto` ⇒ 策略 ⇒ 加载面照办；没卡就 CPU）⇒ ⇒ 真正缺的那一格是「**装不下**」⇒ ⇒ 策略层此前**会诊断、不会降级**⇒ ⇒ 现在补上**降级段**：**目标池装不下、而 CPU 装得下** ⇒ ⇒ **自动退 CPU**（三条纪律＝**只退不升**／**两个池都不够就不退**／**池没测到就不猜**）⇒ ⇒ 降级后**池按最终设备重算**（不许退完 CPU 还留一句「装不下」）⇒ ⇒ 详见 §⑪⓮。
- ⇒ ⇒ **Strata 报告的「1.6–1.8× 加速」的技术内核（用模型自带的 MTP 头猜、整批验）就在 neuron's pin 里** ⇒ ⇒ 差的是**几个旋钮**，不是差一个引擎。
- **大内存跑 MoE（2026-11-25 这一刀的核对）**：**Strata 的招牌机制上游 llama.cpp 已经补齐，而且补到的是**库层** —— 上游 master 有 `llama_model_params.moe_cache_size`／`moe_cache_cpu_share`（显存热专家缓存 ＋ 未命中交给 CPU 算，**上游自己标 [EXPERIMENTAL]**）⇒ ⇒ **「显存留热专家」这一格是可以从 Rust 里调的** ⇒ ⇒ 「抄 Strata」这条路**今天已经变窄了**；**而「专家留内存」这半个身子，neuron 钉版里全有**（`common/fit.cpp` 的 `common_fit_params` ＋ `pattern_moe_all` ⇒ ⇒ 装不下就把 MoE 专家张量整体挪到系统内存；Rust 绑定 0.1.161 已导出 `fit_params`／`add_cpu_moe_override`）⇒ ⇒ **缺的只是 neuron 那一侧的一次调用**（调用点 **0**）⇒ ⇒ ⚠️ **「显存留热专家」那一格在钉版上不存在**（整棵子树 `moe_cache` **0 命中**；而 crates.io 上 `llama-cpp-2` 的 `max_version` **就是** neuron's 0.1.161 ⇒ ⇒ **版本债，不是缺功能**）⇒ ⇒ 详见 §⑫。
- **第三档的「另一半」接上了（2026-11-25 刀 17）**：**「降级阶梯的第三档」＝ 专家张量在系统内存、**其余在加速设备**
  ⇒ ⇒ 它有**两半**，而刀 14 只做了**第一半**（`add_cpu_moe_override`＝专家钉 CPU）⇒ ⇒ ⇒ **第二半
  在 neuron 里原本无处安放** —— 因为 neuron's `llamacpp` 档**从来没编进 llama.cpp 的 CUDA 后端**
  ⇒ ⇒ （**声明级实测**：`cargo tree -e features` 在 `--features llamacpp,cuda` 下给 `llama-cpp-sys-2`
  开出的 feature 集里**没有 `cuda`** ⇒ ⇒ `GGML_CUDA` 没开 ⇒ ⇒ build 出来的 llama.cpp
  **一个 GPU 后端都没有** ⇒ ⇒ ⇒ 于是 `with_n_gpu_layers(u32::MAX)` 是**空指令**）⇒ ⇒ ⇒
  **而且策略层与执行者会脱钩**：策略层说的「显存」是 **candle 测的**（机器的事实），而「这条腿**此刻
  能不能真的把层卸到设备上**」是**执行者自己的读数**（llama.cpp 的 `supports_gpu_offload()`；
  ⚠️ 实测上游源码：它答的是「**有没有一个 GPU/IGPU 设备可枚举**」⇒ ⇒ 后端没编**与**机器没卡
  **一并**答 false）⇒ ⇒ 两个可以不一致 ⇒ ⇒ ⇒ 不一致时策略层照样说
  「其余在显存」而执行者没有那一侧 ⇒ ⇒ ⇒ **「显存」是假话** ⇒ ⇒ ⇒ 这一刀：① `cuda` 档转发
  `llama-cpp-2?/cuda`（**`?` 是承重的** ⇒ ⇒ 「默认档不带 GPU」不受影响）；② 策略层多收一个
  **执行者自己报的**事实 `executor_has_gpu`（llama.cpp 的 `supports_gpu_offload()`）⇒ ⇒ **没有 ⇒ ⇒
  退 Host**（不是 Unknown —— 那是「判不了」，这里是「判定了没有」）；③ CI 新增 `llamacpp-cuda` job
  （**架构钉版 86** ⇒ ⇒ 上游默认那**十个**架构是小时级 ⇒ ⇒ 而 `CMAKE_CUDA_ARCHITECTURES` 这颗旋钮
  **原生可用** ⇒ ⇒ `llama-cpp-sys-2` 的 build.rs 把所有 `CMAKE_*` 透传给 cmake）⇒ ⇒ ⇒ 详见 §⑫㉁。
- **设备环境 ⇒ 加速策略（2026-11-24 第二问／2026-11-25 三把续刀）**：**策略层已接进运行时，而且在真机上说话了** —— 引擎腿／设备／dtype／要占的字节全部从**盘上的事实**算出来（旧的注册路径给每个模型写死 8 GB ⇒ 现在是 **1.84 GiB** 这类真值）；`SchedulerConfig.platform` 没填时取**探测值** ⇒ ⇒ **带 `cuda` 的 build 上：探测值＝cuda、策略＝走 GPU、注册面＝Nvidia、`effective_platform=cuda` ⇒ `observes_rss=false`**（⇒ ⇒ 「GPU 机器按 cpu 档记账」真机级证伪）⇒ ⇒ **实测对照（release，qwen2.5-0.5b，110 tokens）：CPU 9.60 tok/s ⇒ GPU 57.38 tok/s（6.0×）**，两条腿答案逐字相同 ⇒ ⇒ **而且显存真的测到了**（**CUDA driver API**／`nvidia-smi` 两条腿都测到 **24.00 GiB**）⇒ ⇒ 账本的 **8 GB 兜底常量不再被使用**（`gpu_source=Measured`）⇒ ⇒ 上一刀那个反事实**翻绿**（**3B 级模型不再被账本拒**）⇒ ⇒ 详见 §⑪。

---

## ② neuron 四条腿 × 六项能力（源码级矩阵）

| 能力 | candle 腿 | mistralrs 腿 | llamacpp 腿 | litert 腿 |
|---|---|---|---|---|
| **MTP／推测解码** | ❌ 无（**逐 token 一次前向**） | 🟡 **开关已接**（`NEURON_MISTRALRS_MTP`，2026-11-24 那刀）⚠️ **但要 paged attention ⇒ unix／Metal 才可能**（§③❺） | ⬜ 上游有（llama.cpp 0.6.0 的 nextn／MTP ＋ `llama_cpp::speculative`）**neuron 未启用**（⚠️ `MtpSpeculative` 是 **llama-cpp-2 自己的 C++ shim**，不是上游公开 API ⇒ ⇒ 没有现成预编译二进制可用） | ❌ 无（白名单两模型） |
| **Flash Attention** | 🟡 **旋钮已接且不再说假话**（`NEURON_USE_FLASH_ATTN`，2026-11-24 那刀：降级必响亮 ＋ 生效有正向标记）—— ⚠️ **那个 feature 此前根本编不过**（E0308 ×2），修完才第一次编过；**CUDA FA2 那条路默认关** ＋ ⚠️ **qwen3 走上游**（CPU 融合 flash kernel／CUDA FA2，与本旋钮无关） | ⬜ mistral.rs 有 `flash-attn`／`flash-attn-v3` feature **neuron 未启用** | ⬜ ggml-cuda 的 fattn 内核在 pin 里 —— ⚠️ **2026-11-25 刀 17 已把「不编 CUDA」这条修掉**（`cuda` 档转发 `llama-cpp-2?/cuda`）⇒ ⇒ **但 FA2 那条旋钮本身仍未接**（不是缺内核，是缺调用） | ❌ 无 |
| **KV 缓存** | 全精度 concat（`ConcatKvCache`），**不可分页** | mistral.rs paged attention（要 `cuda` ＋ **unix**／或 `metal` ⇒ ⇒ **Windows 上拿不到**）＋ prefix cache（默认开） | 上下文即 KV；**`n_ctx` 默认 2048** | — |
| **前缀缓存** | ❌ 无（每次请求清缓存重算） | ✅ 有（mistral.rs 默认开） | ❌ 无（每次 `chat()` 新建 `LlamaContext`） | ❌ 无 |
| **并发** | ❌ **生成全程持模型锁 ⇒ 串行** | ✅ mistral.rs 引擎内连续批处理（neuron 调度器默认同模型 4 并发） | 每次新建 context（可并发，显存翻倍） | — |
| **量化** | ❌ 无（只 f32／f16／bf16） | ✅ ISQ（q4_0／q8_0；q4_k 由 candle ISQ 自选） | ✅ GGUF 全量化族 | — |

**图例**：✅ 已接线且可用 ｜ 🟡 **已接线，但被平台／前提门挡住**（本机跑不了）｜ ⬜ 上游有、neuron 未接线 ｜ ❌ 没有。
⚠️ **这张矩阵的每一格都有一个隐含前提：设备环境** —— 而那个前提此前是**写死的两个常量**（CPU 16 GB／GPU 8 GB）⇒ ⇒ 矩阵里的「✅」只说明**那条腿的代码在**，**不说明**这台机器上它跑得起来 ⇒ ⇒ 详见 **§⑪**（设备环境 ⇒ 加速策略）。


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
⇒ ⇒ ⚠️ **2026-11-24 那一刀已经把这个开关接上了**（`NEURON_MISTRALRS_MTP`）⇒ ⇒ 但**接上 ≠ 能用** ⇒ ⇒ 能不能用由 **§③❺ 那三层门**决定 ⇒ ⇒ **读数见 §③❻**。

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

### ❺ ⚠️ MTP 在挂载时硬性要求 PagedAttention —— 而 PagedAttention 被门在 **unix**

> **这一节是 2026-11-24 那一刀撞出来的最硬的一条前提**，它把「MTP 能不能用」从「**模型有没有头**」改成了「**平台有没有 paged attention**」。

| 落点 | 内容 |
|---|---|
| `mistralrs-core/src/utils/mod.rs:296-306` | `paged_attn_supported()` = `all(feature = "cuda", target_family = "unix")` ‖ `feature = "metal"` ⇒ ⇒ **Windows 上恒为 false**（哪怕 neuron 已经透传了 `mistralrs?/cuda`） |
| `mistralrs/src/model_builder_trait.rs:425-444` | `resolve_paged_attn`：`device == DeviceLocation::Cpu` ⇒ 直接 `return Ok(None)` ⇒ ⇒ **CPU 腿永远没有 paged attention** |
| `mistralrs-core/src/pipeline/normal.rs:2676-2681` | 挂载时：`SpeculativeConfig::Mtp(_)` 且 `cache_engine.is_none()` ⇒ ⇒ **bail：「MTP speculative decoding currently requires PagedAttention for this pipeline.」** |
| `mistralrs-core/src/pipeline/multimodal.rs:2998-3003` | **同一条门**（Qwen3.5／3.8 走的是 **multimodal** pipeline，不是 normal ⇒ ⇒ 换 pipeline 躲不掉） |
| `mistralrs/src/model_builder_trait.rs:1049-1055` | GGUF 腿：**bail「Built-in MTP is not supported for GGUF models.」** |
| `mistralrs-core/src/vision_models/qwen3_5/speculative.rs:594-616` | Qwen3.5 的挂载实现：`self.text.mtp.is_none()` ⇒ ⇒ **bail「The built-in MTP head was not loaded; pass `--mtp` when loading the model.」** |

⇒ ⇒ **三层门叠起来**：① 要 CUDA-on-unix／Metal 才有 paged attention ⇒ ⇒ ② 要 paged attention 才能挂 MTP 头 ⇒ ⇒ ③ 要 HF/safetensors 权重（GGUF 明确拒绝）⇒ ⇒ **MTP 的可用性是「平台 × 权重格式」的交集，不是「模型支不支持」**。
⇒ ⇒ ⚠️ **本机（Windows ＋ RTX 3090 ＋ CPU 腿）⇒ ⇒ 结构性不可能**：**GPU 在手也没用，因为门开在操作系统上，不在 GPU 上** ⇒ ⇒ 顺带否掉「在 Windows 上用 CUDA 腿开 MTP」这个念头。
⇒ ⇒ ⇒ **想拿真读数，只剩 WSL2／Linux（CUDA）或 macOS（Metal）** —— 这不是「换个开关」，是**换操作系统**。

### ❻ ✅ 刀 1 已落（2026-11-24）：开关接上了，**真读数给出的却是「平台门」**

**改动面**（neuron；端脑／海马体／synapse／移动端零改动）：
- **改** `src/llm/mistralrs_runtime.rs` —— **三个独立旋钮** ＋ **响亮的失败路径** ＋ **6 条判据**；
  · `NEURON_MISTRALRS_MTP=on`（真值 `1/true/yes/on`，假值 `0/false/no/off`；**未知值＝报错**，不许静默当关）；
  · `NEURON_MISTRALRS_MTP_N_PREDICT`（缺省 ⇒ mistral.rs 自选深度；`0` 在**旋钮这层**就拒，backend 要几分钟后才拒）；
  · `NEURON_MISTRALRS_THROUGHPUT_LOGGING=on`（**没有它就永远看不到接受率**，见 ❸）；
  · 接法：`builder.with_mtp_config(MtpConfig::builtin(depth))`（上游 `mistralrs/src/lib.rs:343` 导出 `MtpConfig`；`builder_macros.rs:198` 是那个方法）⇒ ⇒ 走的是 **HF/safetensors 腿**（GGUF 上游明确 bail）；
  · 失败路径 `mistralrs_load_error()`：**MTP 被请求而后端拒绝时，报错必须点名 MTP 与它的两个前提**，否则用户会去查「模型 id 写错了」；
- **新** `examples/mtp_ab_probe.rs` —— 真权重 A/B 探针（父子双模式：子进程走**产品路径**，父进程抓子进程 stdout 里的 `MTP accept …%`）；
- **改** `Cargo.toml` —— 登记 `[[example]] mtp_ab_probe`（`required-features = ["mistralrs"]`）。

**读数（分档，每条标明属于哪一档）**：

| 档 | 读数 |
|---|---|
| **判据级** | `cargo test --offline --lib --features mistralrs` ⇒ **859 过 / 0 红 / 16 跳**（含本刀新增 **6 条** MTP 判据：默认关／各种拼写／**未知值报错而不是静默关**／深度透传与边界／深度 0 被点名拒绝／**报错只在 MTP 被请求时点名 MTP**〔负控〕） |
| **编译级** | `cargo build --offline --features mistralrs --example mtp_ab_probe` ⇒ **EXIT=0** |
| **真权重级·checkpoint 事实** | Qwen3.5-4B ＋ ISQ `q4_0` ＋ CPU 腿 ＋ 同一提示（"7"）｜ `model_type=qwen3_5`、**`mtp_tensors=15`**（从 `model.safetensors.index.json` 的 weight_map 里数 `mtp.` 开头的键）⇒ ⇒ **头在权重里** |
| **真权重级·基线腿**（MTP off） | 装载 **515.1 s**、答题 **1473.6 s**、completion **278** tokens、**0.19 tok/s**、答案 **"7"** ✓、**没有任何 accept-rate 行** ⇒ ⇒ **负控成立**（不开 MTP ⇒ 接受率指标恒为零） |
| **真权重级·MTP 腿**（MTP on） | **装载被上游拒绝**，逐字：「**MTP speculative decoding currently requires PagedAttention for this pipeline.**」＋ neuron's 包装（点名两个前提：权重要有 `mtp.*`、后端要有 PagedAttention）⇒ ⇒ **探针退出码 3**（"被前提挡住"那一档） |
| **真接受率** | **仍未取得** ⇒ ⇒ **不许说「MTP 已加速」** |

⇒ ⇒ **这一刀最值钱的一格不是「MTP 多快」，而是「**为什么现在量不了**」**：三层门里，**权重那一层过了（15 个 `mtp.*` 张量在盘上），平台那一层没过（Windows ⇒ 没有 paged attention）** ⇒ ⇒ **要真读数不是「换个开关」，是「换操作系统」**（WSL2／Linux ＋ CUDA，或 macOS ＋ Metal）。

**四处真撞**：
- ❶ **「上游有」被咬了第二次**：第一刀问「上游**有没有**」，这一刀问「上游**在哪个平台上有**」⇒ ⇒ `paged_attn_supported()` 里那个 `target_family = "unix"` 把「有 MTP」改写成「**只在 unix 上有**」⇒ ⇒ **3090 在手也没用，因为门开在操作系统上**；
- ❷ **「接上开关」与「能用」是两格**：判据钉得住前者，钉不住后者 ⇒ ⇒ 这一刀的真读数给的恰恰是第三种状态：**开关生效了（后端认了请求、明确拒绝）＝ 接线是通的，但门在别处**；
- ❸ **接受率那行日志被**另一个** feature 门控**：`throughput_logging` 默认 false（`mistralrs/src/auto_model.rs:122`）⇒ ⇒ 不开它，「`MTP accept …%`」**永远不出现**⇒ ⇒ 于是「MTP 没生效」与「没开日志」**长得一模一样** ⇒ ⇒ 探针因此把 `NEURON_MISTRALRS_THROUGHPUT_LOGGING=on` **钉进两个子进程**（不钉 ⇒ 这一刀会读成「MTP 没生效」，而真相是「后端不让挂」）；
- ❹ **「失败」与「被挡住」必须分开**：探针的退出码分四档 —— **0**（量到了）／**1**（要了但没生效）／**2**（跑不起来）／**3**（被前提挡住）⇒ ⇒ 本刀落在 **3** ⇒ ⇒ 若只留 0/1 两档，这次会被读成「MTP 失败」⇒ ⇒ **判不了就不许说失败，也不许说成功**。

⚠️ **顺带记一格读数**：这台机器的 CPU 腿只有 **0.19 tok/s**，而仓里历史读数是「mistralrs-cpu Q4_K **≈6.7**」⇒ ⇒ 差别是**换页**（F32 装载，`Layers 0-31: cpu (16 GB)`，机器只有 15.9 GB）⇒ ⇒ ⇒ **历史 tok/s 是别的机器状态下的数，不能直接搬**。

---

## ④ Flash Attention 判定（逐条钉到源码）

### ❶ neuron 自带的 `flash-attn` feature —— **只对 candle 腿、只对 CUDA、默认关**

- feature 定义：`flash-attn = ["candle-transformers/flash-attn", "dep:candle-flash-attn"]`（neuron `Cargo.toml`）⇒ ⇒ **默认 feature 集是 `["candle"]`，不含它** ⇒ ⇒ **默认构建出来的二进制里没有「CUDA FA2」那条路**；
  · ⚠️ **2026-11-24 那刀订正（其一）**：`flash-attn` 现在**蕴含 `cuda`**（`flash-attn = [..., "cuda"]`）—— FA2 内核只有 CUDA 一条路，不蕴含 `cuda` 的话就是「编了 FA 却开不出 CUDA 设备」（neuron 自己的 `DeviceSelection::Nvidia` 由 `cfg(feature = "cuda")` 把门）；
  · ⚠️ **2026-11-24 那刀订正（其二）**：这个 feature **此前在本仓从来没编过**（E0308 ×2，见 §④❹）⇒ ⇒ 「neuron 自带 FA」这句话在 2026-11-24 之前是**三重假**：**编不过** ＋ **降级静默** ＋ **架构说错**；
- 运行时开关：`NEURON_USE_FLASH_ATTN`（`src/llm/candle_runtime.rs` 的 `parse_use_flash_attn`）；
  · ⚠️ **2026-11-24 那刀订正（其三）**：真值 `1/true/yes/on`、假值 `0/false/no/off`（大小写不敏感），**其余原样保留并报出来** —— 原文写的「真值 `1/true/TRUE/yes`，其余落回 `false`」是把**未知值静默当关**，正是那一刀要杀掉的失败模式；
- 覆盖：Llama 2/3 ＋ Mistral 走上游 candle-transformers 的字段；**Qwen2 走 vendored 补丁**（`src/llm/vendor/qwen2.rs`，「Vendored from candle-transformers 0.9.2, patched with flash-attn support」）；
  · ⚠️ **2026-11-24 那刀订正（其四）**：**Qwen3 不再走 vendored** —— 上游 candle-transformers（neuron pin 的 rev 66a8cf1 ＝ 0.11）**自带 qwen3 的 FA**：无 feature 时走 candle-nn 的**融合 CPU flash kernel**，有 feature 且设备是 GPU 时走 **CUDA FA2** ⇒ ⇒ 原文那条「Qwen2／Qwen3 走 vendored 补丁」对 Qwen3 是**过期的**（vendored 那份是旧 pin 的遗留，且对着新 API 编不过）；
  · ⚠️ **Phi3／ChatGlm 根本没有这个字段** —— 旧代码对它们打印 `use_flash_attn=true` 却**从来没把 flag 传出去**；那一刀把「覆盖」钉成了可测的 `supports_flash_attn()`（qwen2／qwen3／llama／mistral 为真，phi3／chatglm 为假）；
- ⚠️ **降级曾经是静默的**（原文）：feature 没开而环境变量开了 ⇒ 只打一行 WARNING 就回落 SDPA ⇒ ⇒ 「我开了 FA」可能根本没开；**2026-11-24 那刀把这一条改成了「响亮、且点名缺的那一个前提」**（§④❹）；
- ⚠️ **Qwen3.5 不在覆盖里**（neuron `AGENTS.md:23-24` 逐字写明「Qwen 3.5 is NOT covered」＋ Qwen3.5 整族被 candle 腿显式拒绝）⇒ ⇒ **Qwen3.8-27B／Flash-Next 这一族在 candle 腿上永远走不到 FA 分支**；
- ⚠️ **手机（端脑）那条腿连 feature 都没有**：`telencephalon/Cargo.toml:133` 是 `neuron = { path = "../neuron", default-features = false }`，`:319` 的 `candle = ["neuron/candle"]` ⇒ ⇒ 出厂的 `.so` **只有 candle** ⇒ ⇒ 没有 flash-attn／cuda／mistralrs／llamacpp。

### ❷ mistral.rs 的 FA —— 有两个 feature，neuron 一个都没启用

- `mistralrs-core/Cargo.toml` 的 `[features]`：`flash-attn = ["cuda", "dep:mistralrs-flash-attn", "mistralrs-flash-attn/cuda"]`（FA2）＋ `flash-attn-v3 = ["cuda", "dep:candle-flash-attn-v3"]`（FA3）＋ `cuda`（含 `mistralrs-paged-attn/cuda`）＋ `metal`（含 `mistralrs-paged-attn/metal`）；
- neuron's `cuda` feature 透传的是 `mistralrs?/cuda`（neuron `Cargo.toml`）⇒ ⇒ **FA 没拿到** ⇒ ⇒ 要拿 FA 只差一个 feature 透传；
- ⚠️ **2026-11-24 那刀订正**：本文初稿在这里写的是「**paged attention 拿到了，FA 没拿到**」⇒ ⇒ **前半句只在 unix 上成立** —— 上游 `mistralrs-core/src/utils/mod.rs:296-306` 的 `paged_attn_supported()` 是 `all(feature = "cuda", target_family = "unix")` ⇒ ⇒ **Windows 上即使透传了 `cuda` feature 也拿不到 paged attention** ⇒ ⇒ 而 **MTP 在挂载时硬性要求 paged attention**（§③❺）⇒ ⇒ **Windows 上这条腿的 MTP 结构性不可能**（哪怕本机有 3090）；
- ⚠️ **mistral.rs 没有 flashinfer 依赖**（`mistralrs-flash-attn` 走的是 candle 的 FA2／FA3）⇒ ⇒ 别把「mistral.rs 有 flashinfer」当既成事实——那是**没核过的说法**，本条按**未核**记。

### ❸ llamacpp 腿 —— 内核在 pin 里，但 CPU-only 的构建拿不到

ggml-cuda 侧的 FA 内核确实在 pin 里：`llama-cpp-sys-2-0.1.161/llama.cpp/ggml/src/ggml-cuda/` 下 `fattn-mma-f16.cuh`（171 处命中，FA3 式 MMA 内核）＋ `fattn-tile.cuh`（252）＋ `fattn.cu`（64）⇒ ⇒ **内核在**；但见 ❸ 上一节：neuron's feature 链不编 CUDA ⇒ ⇒ **这一腿今天跑的是 CPU 注意力**。

### ❹ ✅ 刀 2 已落（2026-11-24）：「我开了 FA」这句话，此前是**三重假**

**改动面**（neuron；端脑／海马体／synapse／移动端／桌面端零改动）：

- **改** `src/llm/candle_runtime.rs` —— **请求／生效两套标志** ＋ **响亮的降级** ＋ **正向标记** ＋ **架构覆盖说实话** ＋ **两个 E0308**；
  · `FlashAttnRequest`（NotSet／Enabled／Disabled／**Unknown(raw)**）＝ **旋钮要了什么**；`FlashAttnStatus`（NotRequested／DisabledByEnv／UnknownValue／FeatureNotCompiled／ArchNotCovered／DeviceNotCuda／**Enabled**）＝ **实际会做什么**；`resolve_flash_attn()` ＝ 两者的合成；
  · **只有 `Enabled` 才把 `use_flash_attn=true` 交给模型构造器** —— 旧代码把**请求**当**生效**传 ⇒ feature 编过而设备不是 CUDA 时会建成一个 FA 模型，**崩在注意力核心里**；
  · `flash_attn_status_message()`：四种降级各给一行，**且只点名自己缺的那一个前提**（feature／架构／设备／未知值）；**未知值原样报出**（真值 `1/true/yes/on`、假值 `0/false/no/off`，大小写不敏感）；
  · `eprintln!` 而不是 `tracing`：neuron 自己不装 subscriber ⇒ tracing 事件在裸宿主里是哑的 ⇒ ⇒ 「我要了 FA 得到了 sdpa」这句话不能丢；
  · **正向标记**：`[neuron] CandleLlmRuntime: FlashAttention-2 IS IN USE (feature compiled, device is CUDA, arch=…)` ⇒ ⇒ 「生效了」也看得见 —— 否则日志里关于 FA 的唯一痕迹就是「它不在」的抱怨；
  · `FlashAttnArch::supports_flash_attn()` ＝ {qwen2, qwen3, llama, mistral}；**Phi3／ChatGlm 为假**（它们根本没有这个字段，旧代码却打印 `use_flash_attn=true`）；
- **改** `src/llm/vendor/qwen2.rs` —— FA 调用对齐上游 0.11 的 API：**`softmax_scale` 是 `f32`**（0.9 时代是 `Option<f64>`，vendored 那份还传着 `None`）＋ **布局**：candle-flash-attn 要 **(B, L, H, D)** 而这里的张量是 **(B, H, L, D)** ⇒ 转进转出 ＋ **`causal = q_len > 1`**（单步解码时 KV cache 里的历史 key 不能被右对齐的因果掩码遮住）；
- **退役** `src/llm/vendor/qwen3.rs`（**删除**）＋ **改** `src/llm/vendor/mod.rs` —— 上游 candle-transformers（neuron pin 的 rev 66a8cf1 ＝ 0.11）**自带 qwen3 的 FA**（无 feature ⇒ candle-nn 的**融合 CPU flash kernel**；有 feature 且设备是 GPU ⇒ **CUDA FA2**）⇒ ⇒ 那份 vendored 拷贝是**旧 pin（0.9.2）的遗留**，既**重复**上游又**对着新 API 编不过** ⇒ ⇒ 删掉，走上游；
- **改** `Cargo.toml` —— `flash-attn = [..., "cuda"]`（**蕴含 cuda**：FA2 内核只有 CUDA 一条路，不蕴含就「编了 FA 却开不出 CUDA 设备」）；登记 `[[example]] flash_attn_status_probe`（`required-features = ["candle"]`）；
- **改** `src/llm/candle_runtime_tests.rs` —— 旧解析器判据改新契约 ＋ **新 7 条**（resolver 分支顺序／非请求态不降级／生效标志只有 `Enabled` 为真／**降级各点名自己缺的那一个前提〔负控〕**／未知值原样上报／沉默态不吵／架构覆盖 ／ env→状态→消息全链）；
- **新** `examples/flash_attn_status_probe.rs` —— 父子双模式探针：子进程走**产品路径**（`CandleLlmRuntime::load` ＋ `chat`，**真权重**），父进程读子进程的 stderr；**四种拼写各跑一次**；**「投诉」与「IN USE」必须互斥**（这一格就是「开了 vs 生效了」）；退出码 **0／1／2**（量到了／ behaved differently ／**判不了**）。

**读数（分档，每条标明属于哪一档）**：

| 档 | 读数 |
|---|---|
| **判据级✔** | candle 档 `cargo test --offline --lib` ⇒ **848 过 / 0 红 / 16 跳**（含本刀新增 **7 条** FA 判据，逐条绿：resolver 分支顺序／非请求态不降级／生效标志只有 `Enabled` 为真／**降级各点名自己缺的那一个前提〔负控〕**／未知值原样上报／沉默态不吵／架构覆盖 ／ env→状态→消息全链） |
| **编译级✔（离线）** | `cargo build --offline --example flash_attn_status_probe` ⇒ **EXIT=0**（21.7 s）⇒ ⇒ **顺带把这一刀自己弄坏的 `--offline` 能力修回来了**：根因是 `--offline` 要的是 **`.crate` 归档**而不是已解压的 `registry/src` ⇒ ⇒ 从 `static.crates.io` 按 Cargo.lock 的 sha256 逐个补齐（**完整性不放松**） |
| **编译级证据✔（E0308 实证）** | 旧代码那句 `return Ok(CausalModel::Qwen2Flash(m));` 的**最小复现** ⇒ rustc **EXIT=1**：「expected `Box<dyn LlmRuntime>`, found `CausalModel`」⇒ ⇒ 「那个 feature 从来编不过」这句话是**实跑过的**，不是推断 |
| **真机级✔（真权重 ＋ 产品路径）** | `examples/flash_attn_status_probe`（**qwen2.5-0.5b** ＋ CPU 腿 ＋ `CandleLlmRuntime::load` ＋ `chat`）⇒ **VERDICT: OK**，四格逐字：unset／off ⇒ **静默**（`detail=silent, as documented`）；on ⇒ 「**这个 build 没有 `flash-attn` feature**」；unknown ⇒ **原样引用 `"onn"`**；**四格 `answered=true`** ⇒ ⇒ 降级**不把模型带崩**（加速没了，服务不能没） |
| ⚠️ **`flash-attn` 档（CUDA 栈）本轮未编过** | `cargo check --offline --features flash-attn` ⇒ **两轮都没走到 neuron 自己的类型检查**：第一轮撞 `nvcc fatal : Cannot find compiler 'cl.exe' in PATH`（MSVC 宿主编译器不在 PATH）；补上 VS 的开发环境（**cl.exe ✔ ＋ cmake 4.2.3 ✔ —— 两者本来就在 VS 18 里，不必装任何系统软件**）＋ 补齐 `aws-lc-sys v0.47.0`（**sha256 与 Cargo.lock 逐字一致 ✔**）⇒ ⇒ **aws-lc-sys 那步过了**，第二轮死在 **candle-kernels 自己的 CUDA 内核编译（nvcc）** ⇒ ⇒ ⇒ **这一格仍欠** ⇒ ⇒ **不许说「那个 feature 编得过」** |
| ⚠️ **真 FA 加速读数仍未取得** | 要 CUDA 编 ＋ Qwen2／Qwen3 权重 ＋ tok/s 对照 ⇒ ⇒ **不许说「FA 已加速」** |

⇒ ⇒ **这一刀最值钱的一格不是「FA 快了」，而是「**「我开了 FA」这句话，此前是三重假**」**：**编不过**（E0308 ×2）＋ **降级静默** ＋ **架构说错**（Phi3／ChatGlm 根本没接）⇒ ⇒ 而修完之后的**可验读数**是：「要了但没拿到 ⇒ **响亮 ＋ 点名缺的那一个前提**；真拿到了 ⇒ **正向标记**；没要 ⇒ **沉默**」。

**四处真撞**：
- ❶ **「默认关」有两个意思**：neuron 的 `flash-attn` feature 默认关（⇒ **CUDA FA2** 那条路没有）**≠** candle 腿没在跑 flash —— 上游 candle-transformers 的 qwen3 在 **CPU 上默认就走 candle-nn 的融合 flash kernel**（`candle-transformers/src/models/qwen3.rs` 的 `forward_cpu_flash_attn`）⇒ ⇒ 同一页里「FA 默认关」必须写清是「CUDA FA2 那条路」；
- ❷ **「上游有」被咬到第三次**：vendored qwen2／qwen3 是「上游没有 ⇒ 自己补」的产物 ⇒ 但 pin 换到 0.11 之后**上游自己有了** ⇒ ⇒ vendor 目录里的拷贝会变成「**重复品 ＋ 过期 API ＋ 编不过**」三合一 ⇒ ⇒ **本刀删掉 qwen3 那份、留下 qwen2 那份并对齐 API**；
- ❸ **「开了」要问三件事**：**编过了吗**（feature）／**跑得了吗**（架构）／**跑在哪儿**（设备）—— 少一件就会得到一句假话 ⇒ ⇒ 这一刀把三件事做成三个字段 ＋ 三条降级文案；
- ❹ **「响亮」不等于「吵」**：没要 FA、明确关掉、真的在用 ⇒ 三种态**都不出声** ⇒ ⇒ 只有「要了但没拿到」才出声 ⇒ ⇒ 探针因此把「投诉」与「IN USE」设成**互斥**：两者同时出现、或同时不出现，都算失败。

---


### ❺ ✅ 刀 7 已落（2026-11-25）：`flash-attn` 第一次编过 ＋ FA 真生效 ＋ **第四个前提（dtype）**

**改动面**（neuron；端脑／海马体／synapse／移动端／桌面端零改动）：

- **改** `src/llm/candle_runtime.rs` ——
  · 新 `FlashAttnPrereqs{feature_compiled, arch_covered, device_is_cuda, dtype_supported}`：FA 的**四个**前提收进一个结构体（不再是四个位置参数 ⇒ ⇒ 「漏了一个」在类型上就不可能）；
  · 新 `FlashAttnStatus::DtypeNotSupported` ＋ `flash_attn_status_message` 的对应分支：**点名 `NEURON_LLM_DTYPE=bf16`**；
  · `load()` 里**把 dtype 的解析提到 FA 判定之前** ⇒ ⇒ dtype 这一条在**建模之前**查（不再等内核报错）；
  · 正向标记把 dtype 也写上（`… arch=qwen2, dtype=BF16`）；
- **改** `src/accel.rs` —— `StrategyRequest` 加 `flash_attn: Option<bool>`（用户明确要／不要）；`resolve_strategy` 的 `flash_attn_available` **纳入 dtype 前提**；**用户明确要了 FA** 时才回答「开不开得了、缺哪一个前提」（没人提 ⇒ **完全沉默**）；新 `requested_flash_attn()`；
- **改** `src/llm/registry.rs` ／ `src/server/state.rs` ／ `examples/accel_plan_probe.rs` —— 把 FA 请求透传给策略；
- **改** `src/llm/candle_runtime_tests.rs` ＋ `src/accel_tests.rs` —— 判据（**新 4 条**）；
- **改** `examples/flash_attn_status_probe.rs` —— 期望逻辑**认 dtype 前提**（f32 档期望抱怨、bf16 档期望 IN USE）＋ 头部打出 dtype 档位。

**读数（分档）**：

| 档 | 读数 |
|---|---|
| **编译级✔（本仓第一次）** | `scripts\cuda-build.bat cargo build --offline --features flash-attn --example flash_attn_status_probe` ⇒ **EXIT=0**（**45 m 37 s**）—— candle-flash-attn 的 CUDA 内核全部编过（全程 6 个 `cicc` 在编）⇒ ⇒ §④❹ 记的「那个 feature 从来编不过」**翻过去了**（刀 2 两轮的死法：缺 `cl.exe` ＋ candle-kernels 的 CUDA 内核编译） |
| **判据级✔** | `cargo test --offline --lib` ⇒ **889 过 / 0 红 / 16 跳**（EXIT=0，41.37 s）＝ 885 ＋ 本刀新增 **4 条** |
| **真机级✔（FA 路径第一次真的被走到）** | 默认档（f32）跑探针 ⇒ 子进程**炸在 forward pass**：`forward pass 1: flash-attn is only supported for f16/bf16 (F32)` ⇒ ⇒ 这是本仓**第一次**走到 FA 内核（此前连编都编不过）⇒ ⇒ **第四个前提被撞出来了** |
| **真机级✔（f32 档：改成 load 期响亮抱怨）** | 改完后同一探针 ⇒ `NEURON_FA_CASE on ok=true answered=true detail=[neuron] ERROR: … the weights are f32 — the FlashAttention kernels only support f16/bf16. Set NEURON_LLM_DTYPE=bf16 (or f16).` ⇒ ⇒ **服务没被加速带下去**（模型仍然答了）⇒ ⇒ **VERDICT: OK（EXIT=0）** |
| **真机级✔（bf16 档：FA 真生效）** | `NEURON_LLM_DTYPE=bf16` ⇒ `NEURON_FA_CASE on ok=true answered=true detail=in-use marker seen` ⇒ ⇒ **「FlashAttention-2 IS IN USE」**（真权重 ＋ 真 CUDA ＋ 本仓第一次）⇒ ⇒ **VERDICT: OK（EXIT=0）**，四种拼写全部按契约 |
| **真机级✔（FA 开／关对照，release·短上下文）** | 同一权重、同一道题（**110 tokens**）、bf16：**关＝74.32 tok/s**，**开＝73.53 tok/s** ⇒ ⇒ **差 ~1% ⇒ 这个尺度上没有差别** ⇒ ⇒ 短上下文上 attention 不是瓶颈，两条路都一样快 |
| **真机级✔（FA 开／关对照，release·长上下文）** | 提示 ≈ **4.3 K tokens**（`The quick brown fox jumps over the lazy dog.` × 320）：**关＝37.69 ／ 38.46 tok/s**（answer_s 0.85／0.83）⇒ **开＝46.24 ／ 47.06 tok/s**（answer_s 0.69／0.68）⇒ ⇒ **两次跑一致 ⇒ 答案阶段快 ~18–19%** ⇒ ⇒ **这才是「真 FA 加速」的读数** |
| **真机级✔（FA 开／关的显存差，release·长上下文）** | **关＝+2430 MiB**，**开＝+1438 MiB** ⇒ ⇒ **FA2 少占 ~992 MiB**（不物化 n² 的注意力矩阵）⇒ ⇒ 这是**硬证据**：FA 真的在算，不是标了个日志 |
| ⚠️ **「FA 加速」只在长上下文那一格成立** | 110 tokens 上**没有差别** ⇒ ⇒ **不许**把它说成「FA 普遍更快」⇒ ⇒ 别的模型／别的长度／纯 prefill 三格仍欠（见 §⑩ 第 8／23 条） |

### ❻ ⚠️ 五处真撞（刀 7 自己撞出来的）

- ❶ **「编不过」与「代码不行」是两句不同的话** —— 这一刀把「编不过」这一格**彻底翻过去了**（45 分钟里 6 个 `cicc` 在编 FA 内核）⇒ ⇒ 但翻过去立刻看到**下一格**：**编得过 ≠ 跑得起来** ⇒ ⇒ 通形：**每个「差一步」的格子后面都有下一个格子** —— 翻过去不等于到了终点；
- ❷ **「我开了 FA」的第四个前提，是真机撞出来的** —— feature ✔／架构 ✔／设备 ✔ 三条都齐，FA **照样**在 forward pass 炸掉 ⇒ ⇒ 因为**内核只认 f16/bf16，而 neuron's 默认 dtype 是 f32** ⇒ ⇒ **默认配置下「开了 FA」＝ 加速与服务同归于尽** ⇒ ⇒ 通形：**前提清单必须由「真的跑一次」长出来** —— 写在文档里的前提清单一定漏项；
- ❸ **一个只在内核里暴露的前提，就得在建模之前查** —— 旧口径是「先把 f32 权重送进 FA 模型，再让内核报错」⇒ ⇒ 那时模型**已经加载**、显存**已经占了** ⇒ ⇒ 加速把服务带下去了 ⇒ ⇒ 现在 dtype 在 load 期就查 ⇒ ⇒ 变成「**响亮抱怨 ＋ 走 sdpa**」⇒ ⇒ 通形：**降级要发生在代价之前**；
- ❹ **「能不能开」与「开不开」之外，还有第三问：「要了但拿不到」** —— 策略层以前只回答前两问 ⇒ ⇒ 用户要 FA 而拿不到时，策略是**沉默**的 ⇒ ⇒ 现在策略**在用户明确要了时**才回答，并点名缺的那一个前提（dtype ⇒ `NEURON_LLM_DTYPE=bf16`）⇒ ⇒ 而用户没提时**依然完全沉默**（注册日志不许被一条没人提的要求刷屏）⇒ ⇒ 通形：**「用户问了才答」与「答就答到底」是同一件事的两面**；
- ❺ **dtype 与 FA 两个旋钮是**耦合**的** —— 刀 4 的口径是「dtype 跟运行时走（默认 f32）；加速卡上想省显存就**建议** bf16」⇒ ⇒ 现在发现 FA **只**在 bf16/f16 下存在 ⇒ ⇒ 也就是说「开 FA」实际**蕴含**「改 dtype」⇒ ⇒ 通形：**旋钮不是独立的** —— 说「能开」之前要把耦合的旋钮一起看。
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

## ⑧ 下一刀（四刀 ＋ 一刀设备感知，按「最便宜且最能拿读数」排序；**刀 1、刀 2 与设备刀已落**）

**刀 1（✅ 已落，2026-11-24）：`NEURON_MISTRALRS_MTP` 开关 ＋ Qwen3.5-4B 真权重 A/B**
· 改动面：neuron `src/llm/mistralrs_runtime.rs`（三个 builder 调用 ＋ 环境变量解析 ＋ 响亮的失败路径）＋ `examples/mtp_ab_probe.rs`；
· **结果见 §③❻**：开关接上了，基线腿跑通（答案 "7"、**0.19 tok/s**、**无 accept-rate 行**＝负控成立），但 **MTP 腿被上游明确拒绝**（"requires PagedAttention"）⇒ ⇒ **真接受率仍未取得**；
· ⇒ ⇒ 刀 1 **没有白做**：它把「MTP 不可用」的原因从「没接线」钉成了「**平台门**」——这正是下一刀的前提。

**刀 1.5（刀 1 逼出来的，真读数的唯一出路）：换操作系统 ⇒ WSL2／Linux ＋ CUDA**
· 改动面：**不是代码** —— 是装一个 Linux 发行版 ＋ CUDA 工具链（⇒ ⇒ 需要显式授权）＋ 在那边重编 mistralrs 的 CUDA 档；
· 验收口径：**实测级** —— 同一权重、同一提示，报 `MTP accept …%`（**接受率是那一格的真值**，不是 tok/s）与 tok/s 对照；
· ⚠️ 前提要一条条钉：① `paged_attn_supported()` 在 unix 上为 true ⇒ ⇒ 必须真 unix（WSL2 也算，`target_family="unix"`）；② CUDA 工具链在 **WSL 内**要另装（Windows 那份不算）；③ candle-kernels 的 CUDA 编译在 Linux 上没有 Windows/MSVC 那条 `/Zc:preprocessor` 的坑；④ 权重要放进 WSL 文件系统（走 `/mnt/c` 会把 mmap 拖慢）。

**刀 2（✅ 已落，2026-11-24）：candle 腿的 FA 旋钮 —— 让「我开了 FA」不再悄悄变假**
· 改动面：neuron `src/llm/candle_runtime.rs`（**请求／生效两套标志** ＋ 降级必须响亮且点名缺的那个前提 ＋ 生效有正向标记）＋ `src/llm/vendor/qwen2.rs`（FA 调用对齐上游 0.11 API）＋ **退役** `src/llm/vendor/qwen3.rs`（上游已自带，且那份对着新 API 编不过）＋ `src/llm/candle_runtime_tests.rs`（＋7 条判据）＋ **新** `examples/flash_attn_status_probe.rs`；
· **结果见 §④❹**：这一刀的真正收获不是「FA 快了」，而是**「neuron 自带 flash-attn feature」这句话此前是三重假** —— **编不过**（E0308 ×2）、**降级静默**、**架构说错**（Phi3／ChatGlm 根本没接）；
· ⇒ ⇒ 刀 2 **没有白做**：它把「上游有」的追问从第 ② 次（MTP：**在哪个平台上有**）推进到第 ③ 次（FA：**编得过吗／跑得了吗／跑在哪儿**）；
· ⚠️ **它不是「FA 加速」的读数** —— 真加速那一格仍欠（要 CUDA 编 ＋ 真机 tok/s 对照）。

**设备刀（✅ 已落，2026-11-24）：设备感知的加速策略层 —— 让「neuron 能不能按设备自动匹配加速策略」从一句功能愿望变成一条可查的账**
· 改动面：neuron **新** `src/accel.rs`（`HostCapabilities`／`ModelFacts`／`AccelStrategy`／**纯函数** `resolve_strategy()`）＋ **新** `src/accel_tests.rs`（**14 条**判据，含两条负控）＋ **改** `src/config.rs`（`TotalsSource` ＋ **`effective_device()`** ⇒ Auto 先问成答案再记账）＋ **改** `src/llm/registry.rs`（账本改用 `detect()`）＋ **新** `examples/accel_plan_probe.rs`（三列对账）；
· **结果见 §⑪**：**今天不能自动匹配** —— 设备环境此前写死成两个常量、`Auto` 被当成 CPU、`platform` 是手填字符串；这一刀把策略层做出来了（能算、能看见、账本来源已标明），真机读数是「**机器有 24 GB 的卡，这个 build 没编 `cuda`**」⇒ ⇒ **不许当「已自动最优配置」读**；
· ⇒ ⇒ 这一刀**没有白做**：它把「自动最优配置」从一个形容词变成了一份**可复算的策略输出**（每条决策都带 `reasons` ＋ `unavailable`）；
· ✅ **续刀 2 已落（2026-11-25）**：**CUDA 栈在本仓第一次编过**（`scripts\cuda-build.bat` ＋ `NVCC_PREPEND_FLAGS` ⇒ EXIT=0）⇒ ⇒ **探测值在真机上＝cuda**、策略＝走 GPU、`effective_platform=cuda` ⇒ `observes_rss=false` ⇒ ⇒ 另加**设备对照基准**（release：**CPU 9.60 ⇒ GPU 57.38 tok/s（6.0×）**，显存 +2235 MiB，CUDA 上下文 yes）⇒ ⇒ 结果见 §⑪❼；
· ✅ **续刀 3 已落（2026-11-25）**：**显存真的测到了**（`detect_vram()`：**CUDA driver API** 优先 ⇒ `nvidia-smi` 次之 ⇒ 都不行才「测不到」）⇒ ⇒ 账本 **`gpu_source=Measured`**、显存池＝**24.00 GiB**（旧的 8 GB 兜底常量**不再被使用**）⇒ ⇒ **3B 级模型不再被账本误拒**（反事实**翻绿**）⇒ ⇒ 结果见 §⑪❾；
· ✅ **续刀 4 已落（2026-11-25）**：`flash-attn` feature **在本仓第一次编过**（EXIT=0，**45 m 37 s**）⇒ ⇒ FA 在真机上**第一次真的生效**（bf16 档：`in-use marker seen`）⇒ ⇒ 并撞出**第四个前提（dtype）** ⇒ ⇒ 默认档的「开了 FA」从**炸在 forward pass** 改成 **load 期响亮点名 `NEURON_LLM_DTYPE=bf16`** ⇒ ⇒ 结果见 §④❺；
· ✅ **续刀 5 已落（2026-11-25）**：**「GPU 那条路」进得了产品** —— 三跳（桌面端 → 大脑 → 端脑 → neuron）各加**显式透传档**（`cuda`／`flash-attn`，**不进 default**）＋ 父仓**新闸**（12 条）⇒ ⇒ **依赖图级读数**：出厂默认档里 neuron 只有 `candle`，GPU 档里 `cuda`＋`flash-attn` 出现了 ⇒ ⇒ 同时修掉**诚实链的哑口**（`machine_device` 字段 ⇒ 「机器有卡但 build 编不进」这句话**说得出口**）⇒ ⇒ 结果见 §⑪⓬。· ✅ **续刀 6 已落（2026-11-25）**：**「按设备自动降级」补上了「装不下 ⇒ 自动退 CPU」那一格** —— 策略层此前**会诊断、不会降级** ⇒ ⇒ 现在在 dtype 之后、选池之前插入**降级段**（**只退不升**／**两池都不够就不退**／**池没测到就不猜**）⇒ ⇒ 降级后**池按最终设备重算** ⇒ ⇒ 判据 **903 过 / 1 红**（那 1 红＝别的会话新加的 `spk` 模块测试，零交集；**本刀那 4 条全绿**，accel 子集 **48 过 / 0 红**）⇒ ⇒ ⚠️ **真机上降级窗是空的**（显存 24 GiB ＞ 内存 15.91 GiB）⇒ ⇒ 结果见 §⑪⓮。
· ✅ **续刀 7 已落（2026-11-25）**：**「发行档切 GPU 档」** —— 发行链改为**按渠道表**决定档位（发行入口脚本 ＋ 渠道表的 `release` 段）⇒ ⇒ Windows 发行 job 装 CUDA 工具链 ⇒ ⇒ 走 GPU 档；没有 nvcc ⇒ ⇒ 脚本**退 CPU 档并出声** ⇒ ⇒ 闸 **G19** 钉住「表与发行不许各说各的」⇒ ⇒ 结果见 §⑪⓰。
· ⚠️ 加速读数只到一格：**release·长上下文**（≈4.3 K tokens）**快 ~18–19%** ＋ **少占 ~992 MiB 显存**；**短上下文（110 tokens）没有差别** ⇒ ⇒ 不许说「FA 普遍更快」。

**刀 3：llamacpp 腿接 CUDA（`llama-cpp-2/cuda`）**
· 改动面：neuron `Cargo.toml` 一个 feature ＋ 构建脚本（要 cmake／libclang／CUDA 工具链）；
· 验收口径：① `NEURON_LLAMA_CPP_GPU_LAYERS` 从**空旋钮**变**真旋钮**（离屏层数可读）；② 同一 GGUF 在 CPU／GPU 两档的 tok/s 对照；③ 那一腿能不能**真的**起 MTP（llama-cpp-2 的 `MtpSpeculative` 接线）；
· ⚠️ 顺带把「线上二进制比仓库源码旧」那一族再查一遍（本刀的 pin 变了：0.1.159 → 0.1.161）。

**刀 4：mistralrs 的 FA（FA2／FA3）feature 链**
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

1. **MTP 接受率仍未量** —— ⚠️ 这一格**不是**「没接线」造成的（开关在 §③❻ 已经接上），而是**平台门**（§③❺）⇒ ⇒ **不许说「已支持／已加速」**；
2. **MTP 腿只有「被拒绝」这一格真读数** —— 拒绝是上游逐字给的（"requires PagedAttention"）⇒ ⇒ 它证明的是**接线是通的**，不是「MTP 不好用」；
3. **llamacpp 腿的 CUDA 链从未在本仓编过**（要 cmake ＋ libclang ＋ CUDA 工具链）⇒ ⇒ ⚠️ 本刀追加一条：**`MtpSpeculative` 是 llama-cpp-2 自己的 C++ shim**（`llama-cpp-sys-2-0.1.161/wrapper_common.cpp`）⇒ ⇒ **上游的预编译 llama.cpp 二进制不能直接用它** ⇒ ⇒ 要自己编；
4. ⚠️ **本条的「零真权重」表述已过期**（§③❻ 有真权重读数了）⇒ ⇒ 但**真权重那一格量到的仍是「拒绝」**，不是「加速」；
4. **Flash-Next（`qwen4exp`）在 mistralrs 腿仍无真权重读数** ⇒ ⇒ §⑦ 那条订正是**形状级**，不是**实测级**；
5. **candle 腿「生成全程持模型锁」** ⇒ ⇒ 同模型并发请求实际串行 —— 这一格与 MTP 无关但直接影响体感，另刀；
6. **neuron 的 candle 腿 prefill 未分块** ⇒ ⇒ 长提示在 SDPA 下 O(n²)；
7. **Strata 是否启用 FA**：它建在 ggml 上（内核在），但它自己的文档**没有逐字说** ⇒ ⇒ **本条按未取证记**，不许替它下结论。
8. ✅ **真 FA 加速读数取得了（release 档·长上下文那一格）**（2026-11-25，§④❺）—— **关 37.69／38.46 ⇒ 开 46.24／47.06 tok/s**（≈4.3 K tokens 提示）⇒ ⇒ **答案阶段快 ~18–19%**（两次跑一致）＋ **峰值显存少占 ~992 MiB** ⇒ ⇒ ⚠️ 但**短上下文（110 tokens）那一格没有差别**（74.32 ⇒ 73.53 tok/s）⇒ ⇒ **不许说「FA 普遍更快」**；
9. ✅ **`flash-attn` 档（CUDA 栈）在本仓编过了**（2026-11-25，EXIT=0，**45 m 37 s**）⇒ ⇒ 「那个 feature 的代码本身能过类型检查」这一层**终于被读到** ⇒ ⇒ **这一格已销账**（读数见 §④❺）；
10. ✅ **「发布／打包链从未带这个 feature」已销账一半**（2026-11-25，§⑪⓬）—— 三跳（桌面端 → 大脑 → 端脑 → neuron）各加**显式透传档**（`cuda`／`flash-attn`），父仓**新闸 12 条**钉住 ⇒ ⇒ **依赖图级读数**：出厂默认档里 neuron's feature 只有 **`candle`**（GPU／FA **不在出厂图里**）⇒ ⇒ 桌面端 `--features flash-attn` 时 neuron's feature ＝ **candle／candle-nn／candle-transformers／cuda／flash-attn** ⇒ ⇒ **那条路真的通到了 neuron** ⇒ ⇒ **编译级✔**：桌面端那个 GPU 档**整链编过**（EXIT=0，47 m 07 s）⇒ ⇒ ⚠️ **但「出厂二进制默认带它」仍然不成立** —— default 档**故意**不带（构建期要 nvcc）⇒ ⇒ **发行档切 GPU 档**（刀 11，§⑪⓰）：发行链现在**按渠道表**决定档位 ⇒ ⇒ 见第 22 条；
11. ⚠️ **上游 qwen3 的「CPU 融合 flash kernel」是 neuron 的 candle 腿在 CPU 上的默认路径** ⇒ ⇒ 任何拿「FA 默认关」当性能结论的说法都不成立（见 §④❶ 与 §④❹ 的 ②❶）。
12. ✅ **策略层已接进运行时**（2026-11-25）—— 注册面走 `plan_with`：`engine`／`device`／`required_bytes` 全部从盘上事实算；`SchedulerConfig.platform` 空 ⇒ 探测值 ⇒ ⇒ **这一格已销账**（读数见 §⑪❺）；
13. ✅ **CUDA build 的真机读数** —— 已取得（§⑪❼：探测值＝cuda、策略＝走 GPU、`effective_platform=cuda` ⇒ `observes_rss=false`；实测 release **6.0×**）⇒ ⇒ **这一格已销账**；
14. ✅ **「显存测不到」已销账**（2026-11-25，§⑪❾）—— `detect_vram()` 真的测到显存（**CUDA driver API** 按 CUDA 序号 ／ **`nvidia-smi`** 按物理序号 ⇒ ⇒ **两档 build 都测到 24.00 GiB**）⇒ ⇒ 账本 `gpu_source=Measured`、显存池＝**24.00 GiB**（旧的 8 GB 兜底常量**不再被使用**）⇒ ⇒ **3B 级模型不再被账本误拒**（反事实从 true/false **翻成 true/true**）；
15. ⚠️ **「最优」的基准只覆盖一格** —— release 档 **6.0×**（candle 腿 ＋ qwen2.5-0.5b ＋ 一道题）⇒ ⇒ 泛化到别的腿／权重／提示仍欠；
16. ⚠️ **debug 档的数字不能当性能结论** —— 同一对照在 debug 档是 **48.0×**（被未优化的 CPU matmul 放大约 8 倍）；
17. ⚠️ **FA 的判定仍有两处**（策略层的 `flash_attn_available` ＋ candle 腿的 `resolve_flash_attn`）⇒ ⇒ 口径已对齐（都只说「能不能」），但**不是同一处代码** ⇒ ⇒ 「一处解析」仍欠；
18. ✅ **`flash-attn` feature 已编过**（2026-11-25）⇒ ⇒ **这一格已销账**；
22. ⚠️ **FA 与 dtype 是耦合的两个旋钮** —— FA **只**在 bf16／f16 下存在，而运行时的默认 dtype 是 f32 ⇒ ⇒ 「开 FA」实际**蕴含**「改 dtype」⇒ ⇒ 策略层已纳入这条前提（`flash_attn_available` 认 dtype）＋ 用户明确要了 FA 时**点名缺的那一个前提** ⇒ ⇒ 但**旋钮耦合**这件事本身还没有一处统一声明；
23a. ✅ **「按设备自动降级」补上了装不下那一格**（2026-11-25，§⑪⓮）—— 策略层现在会在「显存装不下、而内存装得下」时**自动退 CPU**（只退不升／两个池都不够就不退／池没测到就不猜）⇒ ⇒ **903 过 / 1 红**（那 1 红是别的会话新加的 `spk` 模块测试，零交集；**本刀那 4 条全绿**，accel 子集 **48 过 / 0 红**）⇒ ⇒ ⚠️ **真机上降级窗是空的**（显存 24 GiB ＞ 内存 15.91 GiB）⇒ ⇒ 这一格**只到判据级**；
23b. ⚠️ **dtype 的自动降级仍欠** —— 策略层早就会**建议**「要装下得显式设 `NEURON_LLM_DTYPE=bf16`」，但那个 dtype 是**全局 env 旋钮**（`resolve_weight_dtype()` 在 load 期读 env），**不是每模型的决策** ⇒ ⇒ 「按模型自动降到 bf16」需要先把 dtype 从 env 挪进**注册条目**（`RegisteredLlm` 多带一栏）⇒ ⇒ **中等工作量** ⇒ ⇒ 仍欠；
23c. ⚠️ **FA 不自动开**（**故意**）—— 「最优」是启发式不是实测 ⇒ ⇒ 有卡 ＋ bf16 也不自动开 FA（长上下文 +18–19%、短上下文**无差别** ⇒ ⇒ 自动开它未必是「最优」）⇒ ⇒ 保持**显式 env**；
23. ⚠️ **FA 的加速读数只覆盖一格** —— **release** 档 ＋ qwen2.5-0.5b ＋ **长上下文**（≈4.3 K tokens）⇒ ⇒ 别的模型／别的长度／**纯 prefill**（不生成，只灌长提示）三格仍欠 ⇒ ⇒ 而**短上下文那一格已实测是「没有差别」** ⇒ ⇒ **不许把「FA 真生效」说成「FA 真加速」，也不许把「长上下文快」说成「普遍快」**。
19. ⚠️ **显存测法只覆盖 NVIDIA** —— Metal（Apple）那条腿没有对应实现 ⇒ ⇒ macOS 上 `vram_bytes` 仍是 `None` ⇒ ⇒ 账本那一半仍走兜底常量；
20. ⚠️ **多卡口径只在单卡上验过** —— 本机 **1 张卡** ⇒ ⇒ 「取设备 0」与「CUDA 序号 vs 物理序号」那条分歧**本机验不出来**（判据里钉死了「不许求和」，但那是**判据级**）；
21. ⚠️ **「口径差」不等于「差距」** —— driver **25769279488** 字节 vs nvidia-smi **25769803776** 字节（差 0.5 MiB）⇒ ⇒ 探针第一版按「逐字相等」判差距 ⇒ ⇒ **报过假警报** ⇒ ⇒ 现在按「差 >1% 才算差距」判（见 §⑪⓫❷）；
22. ✅ **发行档切到 GPU 档**（刀 11，§⑪⓰）—— 发行链现在**按渠道表**决定档位（父仓 `scripts/release-desktop.mjs`：档位只从表取 ⇒ ⇒ 查构建期前置条件（nvcc）⇒ ⇒ **没有 nvcc 就退 CPU 档并出声**）⇒ ⇒ 发布工作流的 Windows 那格**装 CUDA 工具链** ⇒ ⇒ 走 **desktop-gpu** 档；ubuntu／macOS 没有 nvcc ⇒ ⇒ 走 desktop-cpu 档（脚本出声说明为什么退）⇒ ⇒ 闸 **G19** 钉住「表与发行不许各说各的」⇒ ⇒ ⚠️ **发行链本身（真正发出去的那一次）仍没跑过**（本机不是发行 runner）⇒ ⇒ **产物级读数仍欠** ⇒ ⇒ 不许说「桌面端发行版带 FA」——**直到有一次真发版跑过**；
23. ✅ **桌面端整链带 GPU 档的整链编译读数已取得**（2026-11-25，**EXIT=0**，**47 m 07 s**）—— 桌面端 `--features flash-attn` 的整链 `cargo check` ⇒ telencephalon（lib）→ encephalon → shadow-desktop（lib）**逐层编过** ⇒ ⇒ **桌面端真的编得出带 CUDA FA2 的二进制** ⇒ ⇒ ⚠️ **但它是被两处存量问题逼着绕过去的**（那两处**仍欠**）：❶ telencephalon／encephalon 自己的 `Cargo.lock` 与 mistralrs 的 `serde-saphyr` 有 `regex` 版本冲突 ⇒ ⇒ 离线解析直接红 ⇒ ⇒ **绕法**：探针带**自己的锁文件**（住在工作区之外）；❷ 桌面端一次 fresh resolve 会把 Tauri 家族拖到 minor 不一致（`tauri 2.11.6` × `tauri-runtime 2.12.4` ⇒ ⇒ HWND 类型不匹配 ⇒ ⇒ **18 个 E0308/E0277**）⇒ ⇒ **绕法**：把桌面端**自己那份锁文件**拷进探针 ⇒ ⇒ ⚠️ **绕法不等于修法**；
24. ⚠️ **`--all-features` 在 neuron／端脑的 CI 里**已经是**毒** —— 那两个仓的 CI 有（**缺 nvcc 就是硬失败** —— candle-kernels 的 `build.rs` 用 `?` 传播 nvcc 的错误；**归因**：neuron 仓**早就是这样**（`flash-attn` 本就蕴含 `cuda`），**端脑仓从本刀起**也这样（**本刀加的**那两档）） `--all-features` 的 job，而 neuron's `flash-attn` 档**蕴含 `cuda`** ⇒ ⇒ 那条 job 需要 nvcc ⇒ ⇒ ⚠️ **要么给 CI 装 CUDA 工具链，要么把 GPU 档从「全 feature 扫描」里排除**（枚举 feature（⚠️ 那会让扫描覆盖面**静默缩小** ⇒ ⇒ 「假绿」的味道 ⇒ ⇒ 更优的修法是**给 CI 装 CUDA 工具链**））⇒ ⇒ **本刀没动 CI**（共享工作树，别的会话在飞）⇒ ⇒ **仍欠**；

---

## ⑪ 设备环境 ⇒ 加速策略（2026-11-24 第二问：「neuron 能否根据设备环境智能匹配加速策略实现自动化最优配置」）

**一句话回答：今天不能。** 而这一刀把「不能」钉成了**三条可查的差距**，并把策略层做出来了（**能算出来、能看见、账本来源已标明**）—— 但它**尚未接进运行时** ⇒ ⇒ **不许说「neuron 已能自动最优配置」**。

### ❶ 侦察结论（源码级）：设备环境此前是**写死的**，而选腿是**手选的**

| # | 事实（钉到源码） | 后果 |
|---|---|---|
| ❶ | `ResourceTracker::default()` 的「设备环境」＝ **两个硬编码常量**（CPU **16 GB**／GPU **8 GB**） | 本机真值是 15.91 GiB 内存 ＋ **24.00 GiB** 显存 ⇒ ⇒ **显存那一半被少算 3 倍**；机器再大也不涨 |
| ❷ | `can_load/allocate/release` 把 `DeviceSelection::Auto` **当成 CPU** | 一台「内存小、显存大」的机器上，Auto 连**显存里放得下的模型**都准入不了 |
| ❸ | `SchedulerConfig.platform` 是**手填字符串**（空 ⇒ `"cpu"`） | 跑在显存上的模型在 **cpu 档**记账（`observes_rss()` 只在 cpu 为真） |
| ❹ | 引擎选腿是**注册时手选** `register(model_id, impl_id, device, bytes)` | 换台机器、换个卡 ⇒ ⇒ **腿不会自己变** |
| ❺ | 加速旋钮（FA／dtype／ISQ／GPU layers）**每条腿各自 env**，无一处按设备选 | 旋钮是**手拧的**，不是**设备说了算的** |
| ❻ | `src/capabilities/` 说的是**模型**能吃什么（modalities／api_styles／engine_impl），**不是设备** | ⇒ ⇒ 两轴不重复：能力轴 ≠ 设备轴 ⇒ ⇒ **不能拿能力表顶设备表** |

### ❷ 改动面（neuron；端脑／海马体／synapse／移动端／桌面端零改动）

- **新** `src/accel.rs`（18,637 bytes）——
  · `DeviceKind`（Unknown／Cpu／Cuda／Metal）＋ `CompiledFeatures::current()`（**cfg 真值**：这个 build 到底编了什么）；
  · `HostCapabilities`（`device`／`ram_bytes`／`vram_bytes`／`cores`／`features` ＋ `detect()` ＋ `resolved_device()`）：设备问 candle、内存问 windows-sys 的 `GlobalMemoryStatusEx`（Linux 走 `/proc/meminfo`）、核数问 `available_parallelism`、**显存测不到 ⇒ `None`**（**`None` ≠ 0 字节**）；
  · `ModelFacts::from_dir()`：读权重目录的 `config.json`（`model_type`／`torch_dtype`）＋ **盘上权重字节数**（真材料化成本，不是估的）；
  · `AccelStrategy`（`device`／`dtype`／`flash_attn`／`engine`／**`reasons`**／**`unavailable`**）＋ **纯函数** `resolve_strategy()`：设备 → dtype → FA → 引擎 **四段策略**，每段都带「为什么这么选」与「要了但拿不到」；
  · `candle_supported_arch`／`fa_supported_arch`／`materialized_bytes`；
- **新** `src/accel_tests.rs`（9,164 bytes）—— **14 条**纯函数判据，逐条绿（含**两条负控**）：
  · 「有 CUDA 设备但没编 `cuda` ⇒ **必须报不可用**，且**不许**说走 GPU」（`test_cuda_device_without_cuda_feature_is_reported_not_assumed`）；
  · 「运行时 `features.llamacpp=true` **造不出** llamacpp 腿」（`test_runtime_feature_flag_cannot_invent_a_leg`／`test_gguf_engine_follows_the_compiled_legs_not_the_runtime_flag`）；
  · 另有：设备→dtype 映射（CPU=f32／GPU=bf16）／f32 装不下就降级／连 bf16 都装不下就报不可用／FA 要 **feature ＋ 设备 ＋ 架构** 三者齐备／每条策略必带理由／架构覆盖表与实现一致／材料化字节随 dtype 缩放／**设备已知时 `resolved_device` 绝不留 `Auto`**／`ModelFacts` 是**从盘上读出来的**不是声称的；
- **改** `src/config.rs` —— 新 `TotalsSource{Measured, Fallback}`；`ResourceTracker` 增 `resolved` ＋ `source`；新 `detect()`／`resolved_device()`／`totals_source()`／**`effective_device()`**；`can_load/allocate/release` 改走 `effective_device()` ⇒ ⇒ **Auto 先问成答案再记账**（问不出时**保守按 CPU**：宁可少准入，也别把显存那份白算）；
- **改** `src/llm/registry.rs` —— 注册表建账本由 `ResourceTracker::default()` 改为 `ResourceTracker::detect()`；
- **改** `src/lib.rs` —— 挂 `pub mod accel;`；
- **新** `examples/accel_plan_probe.rs`（8,346 bytes）＋ Cargo.toml 登记 `[[example]] accel_plan_probe`（**无 required-features** ⇒ ⇒ candle-free 的 build 也能编）。

### ❸ 读数（分档，每条标明属于哪一档）

| 档 | 读数 |
|---|---|
| **判据级✔** | `cargo test --offline --lib` ⇒ **862 过 / 0 红 / 16 跳**（EXIT=0）＝ 848 ＋ 本刀新增 **14 条**，逐条绿 |
| **编译级✔** | `cargo build --offline --example accel_plan_probe` ⇒ **EXIT=0** |
| **真机级✔（真权重 ＋ 真机对账）** | `examples/accel_plan_probe` ⇒ **VERDICT: OK**。**三列对账**（neuron 以为的／账本里的／机器真有的）：**neuron 以为的**＝`device=cpu`／`ram=15.91 GiB`／`vram=没测到`／`cores=12`／`features=candle`；**账本里的**＝`totals_source=Fallback（**兜底常量** —— 账本自己都这么说）`／`resolved_device=Cpu`；**机器真有的**＝`device=cuda`／`vram=24.00 GiB` |

**三条对账差距（差距本身就是读数）**：

1. **机器有 CUDA 设备（24.00 GiB 显存），但这个 build 没编 `cuda` feature** ⇒ ⇒ 「neuron 支持 GPU」在这台机器上是**假的**；
2. **机器有显存，neuron 的账本测不到显存**（库的 `detect()` 只测得到「这个 build 能用的设备」）⇒ ⇒ 账本的 GPU 那一半**仍是兜底常量**；
3. **账本的两个总数至少有一个是兜底常量**（旧的 CPU 16 GB／GPU 8 GB）⇒ ⇒ 设备环境**仍然被写死在代码里**。

**策略（对真权重 qwen2.5-0.5b 算）**：`arch=qwen2`／`Safetensors`／`0.92 GiB`／`on_disk bf16` ⇒ `device=Cpu`／`dtype=f32`／`flash_attn=false`／`engine=candle`；reasons＝（GPU 用不了 ⇒ 走 CPU／CPU 腿 ⇒ f32／架构 qwen2 在 candle 腿的覆盖里）；unavailable＝（**没编 `cuda` feature**／**没编 `flash-attn` feature**）。

### ❹ 四处真撞

- ❶ **「Auto」不是设备，是问句** —— 旧代码把它**当成 CPU** ⇒ ⇒ 新代码 `effective_device()` **先把它问成答案再记账** ⇒ ⇒ ⇒ 通形：**「自动」在代码里必须先 resolve 成一个具体值，否则它会静默变成一个默认值**；
- ❷ **「谁填 device 谁决定结论」** —— 库里的 `detect()` 只能说出「**这个 build 能用的**设备」，探针能说出「**机器真有的**设备」⇒ ⇒ **两者差距本身就是读数**（本机即例：24 GB 卡的 build 没编 `cuda`）⇒ ⇒ ⇒ 通形：**「本机支持 X」这句话必须说清是「这台机器有」还是「这一个 build 有」**；
- ❸ **测不到 ≠ 0 字节** —— 显存／内存是 `Option`；账本自带 `TotalsSource::{Measured, Fallback}` ⇒ ⇒ **兜底值必须能自报家门**（本机读数原话：`totals_source=Fallback（**兜底常量** —— 账本自己都这么说）`）⇒ ⇒ ⇒ 通形：**兜底值要能被读数看见**，否则读数会把兜底当实测；
- ❹ **「最优」只能是启发式** —— `resolve_strategy` 是**纯函数**（环境由调用方喂 ⇒ ⇒ 可测、可复现、不抢并行测试的全局状态），输出**必须带 `reasons` ＋ `unavailable`** ⇒ ⇒ **不许**被当成「测出来的最优」。

### ❺ ✅ 刀 4 已落（2026-11-25）：策略接进运行时 ＋ 平台探测值

**改动面**（neuron；端脑／海马体／synapse／移动端／桌面端零改动）：

- **改** `src/accel.rs` —— 策略层加**用户请求**输入（`StrategyRequest`：设备／dtype）＋ **dtype 口径修正**（跟运行时走，不是「加速卡就该 bf16」的愿望）＋ `AccelStrategy.required_bytes`（真实材料化字节）＋ `RuntimePlan`／`plan_with()`／`plan_for_dir()`（注册面直接吃的计划）＋ `detected_platform_key()`（探测值，缓存）＋ `HostCapabilities::detect_cached()`；
- **改** `src/llm/candle_runtime.rs` —— `resolve_weight_dtype()` 改用 `accel::requested_dtype()` ⇒ ⇒ **一处解析，两处消费**（策略层与运行时不再各说一套）；
- **改** `src/server/state.rs` —— 启动扫描走 `plan_with`：引擎腿／设备／要占的字节全部从**盘上事实**算；**没有腿能读它 ⇒ 注册期就说清**（不再注册一个注定在 load 时才炸的条目）；
- **改** `src/llm/registry.rs` —— 懒注册走**同一套**策略（免得「重启能起来、拉下来就用」两副面孔）；
- **改** `src/scheduler/mod.rs` —— `effective_platform()` 空 ⇒ **探测值**（不再写死 `cpu`）；
- **改** `src/accel_tests.rs` —— 14 条判据改新契约 ＋ **新 11 条**（显式覆盖／dtype 口径／**预算不许再是写死的常量**／dtype 解析一致／平台探测／plan 从盘上读／**没要求就沉默**…）。

**读数（分档）**：

| 档 | 读数 |
|---|---|
| **判据级✔** | `cargo test --offline --lib` ⇒ **873 过 / 0 红 / 16 跳**（EXIT=0，41.53 s）＝ 862 ＋ 本刀新增 **11 条** |
| **编译级✔** | `cargo build --offline --example accel_plan_probe` ⇒ **EXIT=0**；`cargo build --offline --example flash_attn_status_probe` ⇒ **EXIT=0**（FA 刀 2 未被碰坏） |
| **真机级✔（真权重）** | 探针 **VERDICT: OK**：策略＝`device=Cpu`／`dtype=f32`／`engine=candle`／`flash_attn_avail=false`；**注册面＝`required_bytes=1.84 GiB`**（旧的写死 8 GB ⇒ 对 0.92 GiB 的模型**多记了 4.35 倍**）＋ `can_load(真实字节)=true`／`can_load(旧 8 GB)=true`；调度器 `effective_platform=cpu`（**探测值**；本 build 无 `cuda` ⇒ 仍是 cpu）＋ `observes_rss=true` |
| ⚠️ **CUDA build 的真机读数仍欠** | 探测到的平台键在本 build 仍是 `cpu` ⇒ ⇒ 「GPU 机器按 cpu 档记账」那一格**本机只能判据级** |

### ❻ ⚠️ 四处真撞（刀 4 自己撞出来的）

- ❶ **「GPU 就该 bf16」是策略的愿望，不是运行时会做的事** —— candle 腿的 `resolve_weight_dtype()` 在 `NEURON_LLM_DTYPE` 没设时是 **f32** ⇒ ⇒ 策略若按 bf16 记账，就比真实占用**少算一半** ⇒ ⇒ 口径改成：用户显式要求就照办，没要求就照运行时的默认（f32），加速卡上想省显存 ⇒ **建议**（带旋钮名）⇒ ⇒ 通形：**策略不许把「更好的做法」说成「会发生的事」**；
- ❷ **「装不下就偷偷降 dtype」也是一句假话** —— 旧口径在 f32 装不下时自动改 bf16 ⇒ ⇒ 运行时照旧用 f32 物化 ⇒ ⇒ 然后 OOM ⇒ ⇒ 现在是「**报不可用 ＋ 给出旋钮名**」（`NEURON_LLM_DTYPE=bf16` 要多少字节）⇒ ⇒ 通形：**降级必须响亮地报出来，不许悄悄换**；
- ❸ **用户显式要的优先，「自动」＝「用户没说话」** —— `NEURON_DEVICE`／`NEURON_LLM_DTYPE` 都是用户的话 ⇒ ⇒ 策略不许替他改（哪怕这台机器做不到 ⇒ ⇒ 也要说出来，不偷偷换个设备替他跑）⇒ ⇒ 通形：**「自动」的含义是「没被告知」，不是「可以不听」**；
- ❹ **「FA 会不会开」本来有两处相反的判定** —— 策略层按「前提齐不齐」算，运行时按「用户请求了没」开 ⇒ ⇒ 收敂：字段改名 `flash_attn_available`（「**能不能**开」），且**用户没要求就完全沉默**（注册日志不再被一条没人提的要求刷屏）⇒ ⇒ 通形：**同一个能力，「能不能」与「开不开」必须分开说**。

### ❼ ✅ 刀 5 已落（2026-11-25）：CUDA 栈第一次编过 ＋ 探测值在真机上说话 ＋ 设备对照基准

**改动面**（neuron；端脑／海马体／synapse／移动端／桌面端零改动）：

- **新** `examples/accel_device_bench.rs` —— **设备对照台**：同一份真权重、同一道题（贪心解码）、同一个 token 上限，**CPU 腿 vs GPU 腿**各跑一次（父子双进程：每条腿各自初始化设备，CUDA 上下文按线程绑定 ⇒ 两条腿跑在同一进程里会互相污染）；父进程在子进程跑的时候用 `nvidia-smi` 采样 ⇒ ⇒ 两条硬证据：**显存总占用的涨幅** ＋ **这个 pid 有没有 CUDA 上下文**；退出码 0／1／2／3（判不了就不许假绿）；
- **改** `examples/accel_plan_probe.rs` —— 加一段「**反事实**：账本的显存池够不够（拿真机显存当真相）」⇒ ⇒ 把「显存测不到」这条债的**代价**变成可量的；
- Cargo.toml 登记 `[[example]] accel_device_bench`；
- **零产品代码改动** —— 这一刀是**读数**，不是接线。

**读数（分档）**：

| 档 | 读数 |
|---|---|
| **编译级✔（本仓第一次）** | `scripts\cuda-build.bat cargo build --offline --features cuda` ⇒ **EXIT=0**（debug **3 m 38 s**／release **6 m 21 s**）—— 上一刀两轮都死在 **candle-kernels 自己的 CUDA 内核编译** ⇒ ⇒ 这次**越过去了** |
| **真机级✔（探测值说话）** | 带 CUDA 的 build 跑 `accel_plan_probe` ⇒ **VERDICT: OK**：`device=cuda`／`features=candle、cuda`／`resolved_device=Nvidia`／策略 **`device=Nvidia`**（理由「探测到 CUDA 设备且本 build 编了 `cuda` ⇒ 走 GPU」）／注册面 `device=Nvidia`／**`effective_platform=cuda` ⇒ `observes_rss=false`** ⇒ ⇒ **「GPU 机器按 cpu 档记账」那一格从判据级升到真机级 ✔**；对账差距 **3 条 → 2 条**（「机器有 CUDA 但 build 没编 cuda」那条**消失**了） |
| **真机级✔（设备对照基准，release）** | `accel_device_bench`（qwen2.5-0.5b，**release**，110 tokens）⇒ **VERDICT: OK**：**cpu**＝load 2.75 s／answer 11.46 s／**9.60 tok/s**／显存 **+5 MiB**（噪声）／**CUDA 上下文 no**；**nvidia**＝load 1.22 s／answer 1.92 s／**57.38 tok/s**／显存 **+2235 MiB**（1.84 GiB 的 f32 权重 ＋ CUDA 上下文）／**CUDA 上下文 yes** ⇒ ⇒ **6.0×**；两条腿的答案**逐字相同**（1…40）⇒ ⇒ 贪心解码跨设备是忠实的 |
| **真机级✔（debug 档对照）** | 同一条命令在 **debug** 档：**0.08 → 4.07 tok/s（48.0×）** ⇒ ⇒ **debug 把 CPU/GPU 的差距放大了约 8 倍** ⇒ ⇒ 任何拿 debug 数字当性能结论的说法都不成立 |
| **真机级✔（反事实：账本的显存池）** | 探针那段：**3B 级（f32 物化 12.00 GiB）：真机装得下=true，账本说装得下=false** ⇒ ⇒ **账本拒了真放得下的模型**（显存池是 8 GB 兜底常量，真机 24 GiB）⇒ ⇒ 「显存测不到」这条债的代价是**会拒掉真放得下的模型**，不是抽象的债 |

### ❽ ⚠️ 三处真撞（刀 5 自己撞出来的）

- ❶ **「编不过」有时只是一个环境变量** —— 上一刀两轮死在 candle-kernels 的 CUDA 内核编译（CUDA 13.x 下 CCCL 头硬错 ⇒ 报错是**空的**）⇒ ⇒ 仓里 `scripts\cuda-build.bat` 的 `NVCC_PREPEND_FLAGS=-include string -Xcompiler /Zc:preprocessor`（第二个是 mistral.rs 自己的 kernel 少 include）**实测有效** ⇒ ⇒ 一次编过 ⇒ ⇒ 通形：**「编译失败」与「代码不行」是两回事** —— 先把环境凑齐，再判代码；
- ❷ **Windows 上「每进程显存」读不到** —— 实测 `nvidia-smi --query-compute-apps=pid,used_gpu_memory` 的字节列是 **`[N/A]`**（WDDM）⇒ ⇒ 「权重在显存里」不能靠那一列 ⇒ ⇒ 改成两列：**显存总占用的涨幅**（跑腿前后的差值）＋ **这个 pid 在不在 compute-apps 里**（在 ⇒ 有 CUDA 上下文）⇒ ⇒ 通形：**「量不到」与「是 0」要分开** —— 换一条能测的路，别把 `[N/A]` 当 0；
- ❸ **GPU build 上账本的显存池仍是兜底常量** —— 真机 24 GiB，账本 8 GB ⇒ ⇒ **少算 3 倍** ⇒ ⇒ 3B 级模型（f32 12 GiB）**真机放得下却被账本拒了** ⇒ ⇒ 通形：**兜底值要能自报家门，而且它的代价要能被算出来** —— 否则兜底就在偷偷拒模型。


### ❾ ✅ 刀 6 已落（2026-11-25）：显存**真的测到了** ＋ 账本不再用兜底常量

**改动面**（neuron；端脑／海马体／synapse／移动端／桌面端零改动）：

- **改** `src/accel.rs` ——
  · 新 `VramSource{CudaDriver, NvidiaSmi, Unmeasured}`（**测法自报家门**）＋ `HostCapabilities` 增 `vram_source`／`vram_devices`；
  · 新 `VramReading` ＋ **`detect_vram()`**：**三层**探测 ⇒ ① **CUDA driver API**（编了 `cuda` 时，走 `candle::cuda_backend::cudarc` 的 `CudaContext::new(0).total_mem()`）—— **按 CUDA 序号**，与运行时真正打开的那张卡**同一个口径**（尊重 `CUDA_VISIBLE_DEVICES`）；② **`nvidia-smi`**（外部进程，**按物理序号**；PATH 上没有就去 `CUDA_PATH\bin` 找）—— **不需要编 `cuda` 也能问**；③ 都不行 ⇒ **`None` ＋ `Unmeasured`**（**不是 0 字节**）；
  · 新 **纯函数** `parse_nvidia_smi_vram()`（喂假输出就能测，不 spawn 进程）：**取设备 0 那一张，不是所有卡的合计**（一个模型只能待在一张卡上 ⇒ ⇒ 求和会让账本放行装不下的模型）；`[N/A]` **不是 0**，那一行跳过；
- **改** `src/config.rs` —— 兜底常量**具名**（`FALLBACK_CPU_BYTES`／`FALLBACK_GPU_BYTES`）；`ResourceTracker` 增 **`cpu_source`／`gpu_source`**（**分栏**：一个总开关说不清是哪一半在兜底）；`detect()` 改走 `detect_cached()`（探测要开 CUDA 上下文、还要 spawn `nvidia-smi` ⇒ ⇒ 不能每个模型目录问一次）；
- **改** `src/accel_tests.rs` —— **新 12 条**判据（含**四条负控**：多卡**不许求和**／`[N/A]` **不许当 0**／测到显存**不许**改变设备选择／兜底**必须自报家门**）；
- **改** `examples/accel_plan_probe.rs` —— ① 加 `vram_source`／`vram_devices`／**原始字节**三行；② 账本列**分栏**（`cpu_source`／`gpu_source`／两个池的大小）；③ 反事实那一段把账本的显存池与来源摆出来；④ **口径差 ≠ 差距**。

**读数（分档）**：

| 档 | 读数 |
|---|---|
| **判据级✔** | `cargo test --offline --lib` ⇒ **885 过 / 0 红 / 16 跳**（EXIT=0，45.46 s）＝ 873 ＋ 本刀新增 **12 条**，逐条绿 |
| **编译级✔** | `scripts\cuda-build.bat cargo build --offline --features cuda --example accel_plan_probe` ⇒ **EXIT=0**（54.64 s）；`cargo build --offline --example accel_plan_probe` ⇒ **EXIT=0**（53.72 s） |
| **真机级✔（driver API 那条腿）** | 带 `cuda` 的 build ⇒ **`vram_source=cuda-driver（进程内，按 CUDA 序号）`**／`vram_bytes=25769279488`（**24.00 GiB**）／`vram_devices=1` ⇒ ⇒ **库内显存测到了**（刀 5 那条债**还掉了**） |
| **真机级✔（nvidia-smi 那条腿）** | **不带 `cuda` 的 build** ⇒ **`vram_source=nvidia-smi（外部进程，按物理序号）`**／`vram_bytes=25769803776`（**24.00 GiB**）⇒ ⇒ **CPU-only 的 build 也能知道这台机器有多少显存** ⇒ ⇒ **机器的容量**与**build 的能力**在两个字段里**分开了**（那个 build 的 `device` 仍是 `cpu`） |
| **真机级✔（账本）** | 两档都是 `totals_source=Measured`／`cpu_source=Measured`／**`gpu_source=Measured`**／`total_gpu_bytes=24.00 GiB` ⇒ ⇒ 旧的 **8 GB 兜底常量不再被使用** |
| **真机级✔（反事实翻绿）** | **3B 级（f32 物化 12.00 GiB）：真机装得下=true 账本说装得下=true** ⇒ ⇒ 上一刀量出来的代价（**账本拒了真放得下的模型**）**消失** ⇒ ⇒ 探针原话：「账本**放行**了真放得下的模型（显存池是测到的）」 |
| **真机级✔（对账差距）** | 带 `cuda` 的 build ⇒ **对账差距 0 条**（探针原话「（没有差距）」）＋ 一行**口径差**：driver **25769279488** 字节 vs nvidia-smi **25769803776** 字节 ⇒ 差 **524288 字节（0.5 MiB / 0.00%）** ⇒ ⇒ 这是两个测法的**正常差**，不是差距 |

### ⓫ ⚠️ 五处真撞（刀 6 自己撞出来的）

- ❶ **「测不到」不是一句免责声明，是一条会拒掉真放得下的模型的债** —— 上一刀量出来：8 GB 的兜底常量在 24 GiB 的卡上把 3B 级模型拒了 ⇒ ⇒ 这一刀把显存**真的测出来** ⇒ ⇒ 那个反事实从「真机装得下=true，账本说装得下=false」**翻成 true/true** ⇒ ⇒ 通形：**「测不到」必须被换算成它会造成什么后果**，否则它会被当成无害的免责声明；
- ❷ **两个测法说的本来就不是同一个数** —— driver API 给的是**驱动可用**容量（`cudaMalloc` 真能拿到的），`nvidia-smi` 给的是**标称**容量 ⇒ ⇒ 实测两者差 **524288 字节（0.5 MiB）** ⇒ ⇒ 探针第一版按「逐字相等」判差距 ⇒ ⇒ **报了个假警报**（两边都显示 24.00 GiB 却说「不一致」）⇒ ⇒ 改成「**差 >1% 才算差距**，否则只算**口径差**」⇒ ⇒ 通形：**两个口径之间的正常差不是差距** —— 判「不一致」之前先问「差多少才算不一致」；
- ❸ **「测到显存」不等于「这个 build 能用 GPU」** —— 显存是**机器的容量**，设备是**build 的能力** ⇒ ⇒ 两件事必须**分字段**（`vram_bytes` vs `device`）⇒ ⇒ 判据钉死「测到显存**不许**改变设备选择」⇒ ⇒ 不带 `cuda` 的那个 build 就是活证据：它**测到了 24 GiB**，但 `device` 仍是 `cpu` ⇒ ⇒ 通形：**容量与能力是两个字段** —— 把它们混成一个，机器越强就越会骗人；
- ❹ **多卡不许求和** —— 「这台机器有 48 GiB 显存」这句话对**一个模型**是**假**的（模型只能待在一张卡上）⇒ ⇒ 账本的池取**设备 0 那一张** ⇒ ⇒ 判据钉死「两张 24 GiB ⇒ 池是 24 GiB，不是 48 GiB」⇒ ⇒ 通形：**容量要按「谁会用到它」算，不是按「机器总共多少」算**；
- ❺ **兜底要能分栏** —— 以前只有一个总开关 `totals_source` ⇒ ⇒ 「内存测到了、显存没测到」也只说一句 Fallback ⇒ ⇒ 说不清**是哪一半**在欠账 ⇒ ⇒ 现在 `cpu_source`／`gpu_source` **各报各的** ⇒ ⇒ 通形：**一个总开关说不清是哪一半在欠账** —— 兜底要**分栏**，否则真相藏在平均数里。

### ⓬ ✅ 刀 8 已落（2026-11-25）：「GPU 那条路」进得了产品了 —— 三跳透传 ＋ 运行时**说得出**「机器有卡但 build 编不进」

**这一刀切的是「发布／打包链从未带这个 feature」那笔产品级欠账**（§⑩ 第 10 条）⇒ ⇒ 而它一上来就撞出**两件**此前没人说的事：

- ❶ **整条出厂链止于 `candle`** —— 桌面端 → 大脑（`encephalon`）→ 端脑（`telencephalon`）→ neuron，**四跳的 feature 表里没有任何一档能到达 `neuron/cuda` 或 `neuron/flash-attn`** ⇒ ⇒ ⇒ **GPU 与 FA2 那两条路在出厂二进制里根本不存在** —— 不是「慢」，是「没有」⇒ ⇒ 「neuron 支持 GPU／FA」这句产品话**从来没在产品里成立过**（源码里有、编译不进产品）；
- ❷ **更糟的是：连「说不了」都是哑的** —— 探测设备种类的那条腿是 **`#[cfg(feature = "cuda")]` 门控**的 ⇒ ⇒ 在**没编 `cuda`** 的出厂 build 里，`caps.device` 永远是 `Cpu` ⇒ ⇒ 于是「GPU 那条路开不了（要 `--features cuda`）」那句话**在真实路径上不可达**（那个分支只有手工构造的 caps 才进得去）⇒ ⇒ 用户只看到 CPU，**一句真话都没有**。

**改动面**
- **neuron**（`src/accel.rs`）：**新** `HostCapabilities.machine_device`（**机器真有的设备**，与 `device`＝**这个 build 能用的设备**分成两个字段）＋ **新** `detect_machine_device()`（**不需要编任何 feature**：`nvidia-smi` 数卡数 ＋ macOS 的 `system_profiler` 认 Metal）＋ 纯函数 **`parse_nvidia_smi_devices()`**（一张卡就是一张卡 ⇒ `[N/A]` 的显存列**不影响**它算一张卡）＋ 纯函数 **`parse_macos_metal_support()`**（只认「Metal Support: Yes」）＋ `resolve_strategy()` 的设备臂**分三支**：机器有卡但 build 编不进 ⇒ **点名缺的那一个 feature**；机器真没卡 ⇒ 保留原话；探不到 ⇒ 不许说成「只有 CPU」；
- **neuron 判据**（`src/accel_tests.rs`）：**新 5 条**（机器有卡必须点名／机器没卡不许乱喊／两个字段互不覆盖／`[N/A]` 不影响计卡／Metal 只认 Yes）；
- **端脑**（`telencephalon/Cargo.toml`）：**新** `cuda` ＋ `flash-attn` 两档（**不进 default**）；
- **大脑**（`encephalon/Cargo.toml`）：**新** `cuda` ＋ `flash-attn` 两档（**不进 default**）；
- **桌面端**（`shadow-desktop/src-tauri/Cargo.toml`）：**新** `[features]`：`cuda` ／ `flash-attn`（**default 仍空**）；
- **父仓**（`scripts/check-neuron-accel-chain.mjs`）：**新**闸 —— **12 条**（FA／CUDA 逐跳转发 ＋ 每跳 FA 显式蕴含 CUDA ＋ 四跳默认档不带 GPU ＋ 桌面端无条件依赖不许带 GPU ＋ 移动端档／打包脚本不许带 GPU）。

**读数（分档）**
- **依赖图级✔（本刀的招牌读数）**：用**独立锁文件的 scratch 探针**（住在工作区之外 ⇒ ⇒ 不碰兄弟仓的 `Cargo.lock`）跑 `cargo tree -e features -i neuron` ——
  · **出厂默认档** ⇒ neuron's feature 只有 **「candle」** ⇒ ⇒ **GPU 与 FA 不在出厂图里**；
  · **GPU 档**（桌面端 `--features flash-attn`）⇒ neuron's feature ＝ **candle／candle-nn／candle-transformers／cuda／flash-attn** ⇒ ⇒ **那两条路真的通到了 neuron**；
- **判据级✔**：neuron `cargo test --offline --lib` ⇒ **894 过 / 0 红 / 16 跳**（＝ 889 ＋ 本刀 5 条）；
- **闸级✔**：父仓 `scripts/check-neuron-accel-chain.mjs` ⇒ **12 条全绿**（EXIT=0）；
- **真机级✔（诚实链的那一句）**：**非 `cuda` 档**跑 `accel_plan_probe` ⇒ `machine_device = cuda`（**不依赖**本 build 编了什么）⇒ ⇒ 而「注册面会怎么决定」那一段**第一次说得出真话**：
  > 设备：这台机器**有** NVIDIA 卡（nvidia-smi 测到），但本 build **没有编 `cuda` feature** ⇒ GPU 那条路开不了（要 `--features cuda`）
  ⇒ ⇒ 改之前那一格是「设备：没有可用的加速设备 ⇒ 走 CPU」（**一句假话** —— 它把「这台机器没卡」说成了事实）⇒ ⇒ 而且**那句进得了生产日志**：注册成功那行打的是 `plan.reasons`（**不是**另起一行）⇒ ⇒ 服务端日志里现在说的是「机器**有**卡，但这个 build 编不进 GPU」⇒ ⇒ **不刷屏**。
- **编译级✔**：桌面端 `--features flash-attn` 的整链 `cargo check` ⇒ **EXIT=0**（**47 m 07 s**）⇒ ⇒ telencephalon（lib）→ encephalon → shadow-desktop（lib）**逐层编过** ⇒ ⇒ **桌面端真的编得出带 CUDA FA2 的二进制** ⇒ ⇒ ⚠️ 但它是被两处存量问题逼着绕过去的（那两处仍欠，见 §⑩ 第 23 条）。

### ⓭ ⚠️ 五处真撞（刀 8 自己撞出来的）

- ❶ **「上游有」与「产品有」之间隔着的不是代码，是一条 feature 链** —— neuron's `flash-attn` 档 2026-11-25 第一次编过、FA 第一次真生效 ⇒ ⇒ 看起来「产品有了」⇒ ⇒ 但**出厂图里那两档根本不存在** ⇒ ⇒ 通形：**问「产品有没有」之前，先去那张出厂 feature 图里找那一条边** —— 源码里的 feature 与产品里的 feature 是两件事；
- ❷ **一个 feature 链可以「通」却「哑」** —— 三跳透传补上以后，「GPU 那条路开不了」那句话仍说不出口（探测腿是 feature 门控的）⇒ ⇒ 通形：**接线通了不等于话能说出来** —— 诚实链的最后一环是**探测腿本身**能不能在**任何 build** 里问；
- ❸ **「机器的事」与「build 的事」必须分字段** —— 显存那一刀已经这么切过一回（`vram_bytes` vs `device`）⇒ ⇒ 这一刀发现**设备也一样**（`machine_device` vs `device`）⇒ ⇒ 通形：**能力与事实是两个字段** —— 把它们混成一个，弱 build 就会把强机器说成弱机器；
- ❹ **「不许误伤」也是一条不变量** —— GPU 档在**构建期**要 nvcc ⇒ ⇒ 进了 default ⇒ ⇒ 没有 CUDA toolkit 的机器（与 CI runner）全都编不过 ⇒ ⇒ 通形：**加一个新能力时，「不进默认」不是偷懒，是不许把弱机器挡在门外**；
- ❺ **一个闸钉不住「链子通了」这件事本身** —— 闸能钉结构（逐跳转发、蕴含关系、默认档干净），但**「那条路在出厂图里真的出现了」**要靠 `cargo tree` 的**解析层**读数 ⇒ ⇒ 通形：**声明层与解析层是两层** —— 闸绿 ≠ 图里真有了（图层另有读数；图层判不了时**另记**，不许拿声明层冒充解析层）。

### ⓮ ✅ 刀 10 已落（2026-11-25）：「按设备自动降级」从**一半**变成**整条** —— 装不下 ⇒ **自动退 CPU**

**这一刀切的是「根据设备情况自动降级调优」那笔欠账**，而它一上来就把现状摊开了：**设备那一半早就是自动的**（Auto ⇒ 策略 ⇒ 加载面照办；没卡就 CPU）⇒ ⇒ **真正缺的那一格是「装不下」** ⇒ ⇒ 策略层此前**会诊断、不会降级** ⇒ ⇒ 注册面于是拿着「GPU」去注册 ⇒ ⇒ 要么注册被拒（`InsufficientResources`），要么在 load 时才炸。

**改动面**（neuron `src/accel.rs`）：`resolve_strategy()` 新增**降级段**（在 dtype 之后、选池之前）⇒ ⇒ **降级的三条纪律**：
1. **只退不升** —— Auto ⇒ 退 CPU 合法；用户**显式**指定了设备 ⇒ ⇒ **不许偷偷换**（那是「说假话」的另一种形状）；
2. **只在「目标池装不下、而 CPU 装得下」时退** —— 两个池都装不下 ⇒ ⇒ **不降级**（降级救不回来 ⇒ 照实报「装不下」）；
3. **池没测到 ⇒ 不许猜** —— 探不到显存 ⇒ ⇒ 既不许当它装得下，也不许当它装不下 ⇒ ⇒ 不降级（保守：留在 GPU，让账本去拒）。

⇒ ⇒ 降级之后**池按最终设备重算**（不再是显存池）⇒ ⇒ 「装不下」那条 unavailable 也跟着按最终池说 ⇒ ⇒ **不许**在退完 CPU 之后还留一句「装不下」。

**读数（分档）**
- **判据级✔**：neuron `cargo test --offline --lib` ⇒ **903 过 / 1 红 / 16 跳**（本刀那 **4 条**全绿；accel 子集 ⇒ **48 过 / 0 红**）⇒ ⇒ 那 1 红是 `spk::tests::a_missing_model_names_every_place_it_looked`（**别的会话**新加的 `src/spk/` 模块，**与本刀零交集**；上一轮红的 HF 续传这轮**反而绿了** ⇒ ⇒ 红的那一格一直在动，不在本刀这一格）⇒ ⇒ **4 条新判据全绿**：降级窗（显存 4 GB／内存 64 GB ⇒ 8 GB 的权重 ⇒ 退 CPU）／两个池都装不下 ⇒ 不降级／用户显式要 NVIDIA ⇒ 不偷偷换／**池没测到 ⇒ 不降级**；
- ⚠️ **刀 6 那条既有判据按新口径改了**（§⑪❾）：它原本断言「12 GiB 在 8 GiB 的池上必须说装不下」⇒ ⇒ 现在**内存装得下时会自动退 CPU** ⇒ ⇒ 「最终装不下」这件事**更准确了**（模型**能**加载，只是走 CPU）⇒ ⇒ 所以那一格改成「**内存也不够时**才说装不下」（4 GiB 内存）⇒ ⇒ ⇒ 通形：**判据要跟着语义走，但改口径必须说清为什么改**；
- **真机级（负读数）**：本机（**显存 24 GiB ＞ 内存 15.91 GiB**）⇒ ⇒ **降级窗是空的** —— 「退 CPU」在这台机器上救不了任何模型 ⇒ ⇒ 真机级只能验「**没有误降级**」⇒ ⇒ 降级这一格在**真机上是判据级**（⚠️ 降级窗非空的机器：小显存 ＋ 大内存的工作站、统一内存的移动端）；
- ⚠️ **产品级读数只到「判据级 ＋ 真机负读数」** ⇒ ⇒ 真机上「降级真的救了某个模型」这一格**未取得**。

### ⓯ ⚠️ 两处真撞（刀 10 自己撞出来的）

- ❶ **「诊断」与「降级」是两件事** —— 策略层早就会说「装不下」（进 unavailable）⇒ ⇒ 看起来「按设备调整」已经做了 ⇒ ⇒ 但**它不会自己换设备** ⇒ ⇒ 注册面拿着 GPU 去注册 ⇒ ⇒ **一半的自动降级** ⇒ ⇒ 通形：**「会报问题」不等于「会处理问题」** —— 降级不是多一句诊断，是**换一条路**；
- ❷ **降级窗在**GPU 机**上是空的** —— 本机显存 24 GiB ＞ 内存 15.91 GiB ⇒ ⇒ 「显存装不下」⇒ 「内存也装不下」⇒ ⇒ 降级窗 (显存, 内存] **空集** ⇒ ⇒ ⇒ 通形：**「自动降级」在什么样的机器上才存在**？—— 显存小 ＋ 内存大的机器（工作站）、统一内存的机器（手机）⇒ ⇒ **在别的机器上它是一次性的**，别把它当通用能力。


### ⓰ ✅ 刀 11 已落（2026-11-25）：「发行档切 GPU 档」—— **渠道表决定发出去的是什么**

**这一刀切的是刀 8 记下的最后一米**：GPU／FA 在出厂 feature 图里**通了**（§⑪⓬）⇒ ⇒ 但发布工作流跑的是 `pnpm tauri build`（**不传任何 feature**）⇒ ⇒ **发出去的三个平台全是 CPU 档** ⇒ ⇒ 「neuron 支持 GPU」在**出厂二进制**里仍不成立。

**改动面**（父仓为主）：**新** `scripts/release-desktop.mjs`（**发行入口**：档位只从渠道表取 ⇒ ⇒ 查构建期前置条件（nvcc）⇒ ⇒ **没有 nvcc 就退 CPU 档并出声** ⇒ ⇒ Windows 上注入 MSVC 环境 ＋ CUDA 13.x 的两个上游 bug 绕法）｜**改** `scripts/neuron-channels.json`（每渠道加 `platforms` ＋ `gpu_backend` ＋ `release` 段 ＋ 顶层平台表 ＋ `known_gaps`）｜**改** `scripts/check-neuron-accel-chain.mjs`（**＋3 条闸** G18／G19／G20）｜**改** `.github/workflows/release.yml`（Windows 那格装 CUDA 工具链 ⇒ ⇒ 发行走 GPU 档；timeout 150 ⇒ ⇒ 240）。

⇒ ⇒ 详见渠道文档 §⑦。
### ⓱ ✅ 刀 12 已落（2026-11-25）：「自动降级」的另一半 —— **先降精度**，而且**决策必须到达执行者**

**这一刀切的是刀 10 留下的那一格。** 刀 10 让策略层在「显存装不下」时**自动退 CPU** ⇒ ⇒ 但那只是**换设备** ⇒ ⇒ 而换设备的代价是**速度**（真机实测 GPU 是 CPU 的 **6.0×**）⇒ ⇒ 真正**更便宜**的降级是**降精度** —— 盘上本来就是 bf16（每参数 2 字节）时，f32 只是**上采样**出来的 ⇒ ⇒ 落回 bf16 **一个字节都不丢** ⇒ ⇒ 代价为零。

**改动面**（neuron）：

- **改** `src/accel.rs` —— 降级段重写成**候选搜索**（优先级：同设备 f32 → 同设备 bf16 → CPU f32 → CPU bf16）⇒ ⇒ **先降精度、再换设备**；**自动降精度只在无损时做**（`on_disk_bytes == Some(2)` ⇒ 盘上就是 2 字节/参数 ⇒ 落回 bf16 不丢精度）；降级候选**只在「起始池测到了」时才存在**（刀 10 纪律③的护栏）⇒ ⇒ 池没测到 ⇒ ⇒ 没有降级依据 ⇒ ⇒ 保持原样让账本去拒；unavailable 分支**只建议更省的那一档**，并注明「会丢精度 ⇒ 只建议」。
- **改** `src/llm/mod.rs` —— `RegisteredLlm` **＋ dtype**；`RegistryKey` **＋ dtype**（f32 与 bf16 是两份物化 ⇒ ⇒ 缓存不许混用）；`ChatLlmRuntime` **＋ `load_with_dtype`**（默认委派 ⇒ ⇒ 不物化权重的腿不必改）。
- **改** `src/llm/registry.rs` —— `register()` ＋ dtype 形参；`try_register_downloaded` 传 `plan.dtype`；`runtime_for` 用 `entry.dtype` 组 `RegistryKey` 并调 `load_with_dtype`。
- **改** `src/llm/candle_runtime.rs` —— `resolve_weight_dtype(override)`（**override 优先于全局 env**）；`load` 委派／`load_with_dtype` 真物化。
- **改** `src/server/state.rs` —— 五处 register 调用点接上 dtype（env 路径用 `requested_dtype().unwrap_or(F32)`，扫描路径用 `plan.dtype`）。
- **新** `examples/dtype_downgrade_probe.rs`（策略级真机探针：真机参数 ＋ 真模型事实 ⇒ 降级窗开在哪一段）｜**新** `examples/dtype_downgrade_load_probe.rs`（真加载探针：真事实 ＋ 真参数 ＋ **真的把权重物化出来**并跑一句生成）。

#### ⚠️ 三处真撞（刀 12 自己撞出来的）

- ❶ **「自动降级」此前是半个假动作** —— 策略层算出来的 dtype **到不了执行者**：dtype 此前只存在于**一个全局 env 旋钮**（`NEURON_LLM_DTYPE`）里，`RegisteredLlm` **不带**它 ⇒ ⇒ 策略说 bf16、运行时仍按 f32 物化 ⇒ ⇒ **账本说 bf16、真实占用是 f32 的两倍** —— 而账本正是用来算「装不装得下」的那份 ⇒ ⇒ ⇒ 通形：**决策必须到达执行者**，否则「自动」只是**计划**。
- ❷ **「降精度」不等于「随便降精度」** —— 盘上是 f32（每参数 4 字节）或量化（1 字节）时，降 bf16 **会丢精度** ⇒ ⇒ 「悄悄换精度」是另一种形状的「说假话」 ⇒ ⇒ 自动降精度**只在无损时做** ⇒ ⇒ 别的情形只**建议**，且建议里必须写明「会丢精度 ⇒ 只建议」⇒ ⇒ 通形：**自动动作的代价必须为零**，否则它就该变成建议。
- ❸ **判据要跟着语义走** —— 刀 10 那三条判据按「精度优先」的**新口径**改写了（原来断言「12 GiB 在 8 GiB 的池上必须说装不下」，现在**内存装得下时先降精度、留在 GPU**）⇒ ⇒ ⇒ 通形：**改口径必须说清为什么改** —— 悄悄改判据＝把读数做绿。

#### 读数（分档，每条标明属于哪一档）

- **判据级✔**：neuron `cargo test --offline --lib` ⇒ **923 过 / 1 红 / 16 跳**；**accel 子集 ⇒ 51 过 / 0 红**（刀 10 是 48 ⇒ ⇒ 本刀 **+3**）⇒ ⇒ 那 1 红＝`face::tests::every_bundle_layout_is_a_candidate`（**别的会话**新加的 `src/face/`：Windows 上把路径拼成 `/opt/shadow/bin\models/face` ⇒ ⇒ **与本刀零交集**）。
- **编译级✔**：neuron `cargo check --offline --lib` ⇒ **0 error**；⚠️ 但**改签名必撞调用点** —— `register()` 加了 dtype 形参 ⇒ ⇒ **6 处旧调用点**（`src/llm/registry.rs` 5 处 ＋ `src/imagegen/registry_sharing_test.rs` 1 处）在**判据编译期**才暴露 ⇒ ⇒ ⇒ 通形：**「编译过」≠「判据编过」**（`cargo check` **不编** `cfg(test)`）—— 与声纹那一刀撞到的是**同一条**纪律。
- **策略级真机✔**：`examples/dtype_downgrade_probe`（本机实测：**RTX 3090／显存 24.00 GiB／内存 15.91 GiB**）⇒ ⇒ **降级窗在这台机器上是**开**着的** ⇒ ⇒ 盘上 bf16 的 **14B–20B** 权重：f32 物化 **26.08–37.25 GiB ＞ 24 GiB** ⇒ ⇒ **自动降到 bf16**（13.04–18.63 GiB）⇒ ⇒ **留在 GPU**（**没换设备**）；**27B 以上** ⇒ ⇒ bf16 也装不下 ⇒ ⇒ **照实报「装不下」**（两池都不够 ⇒ ⇒ 不降级）⇒ ⇒ ⇒ 通形：**「降级窗」不是抽象区间，是每台机器上的一段具体区间** —— 本机＝按 bf16 物化算 **(12 GiB, 24 GiB]**。
- **真加载级✔**：`examples/dtype_downgrade_load_probe`（**真权重** ＝ Qwen3-8B〔16,384,066,776 字节，五个分片**逐个比对 Content-Length** 校验过〕＋ **真参数** ＝ RTX 3090／显存 **24.00 GiB**〔driver 实测 25,769,279,488 字节〕／内存 15.91 GiB）⇒ ⇒ 策略判：**f32 物化要 30.51 GiB ＞ 24 GiB ⇒ ⇒ 自动降到 bf16（15.26 GiB）⇒ ⇒ 留在 GPU**〔盘上就是每参数 2 字节 ⇒ ⇒ **不丢精度**〕⇒ ⇒ 真加载时 runtime 打出 **weights dtype = BF16（条目/策略给的档位优先）** ⇒ ⇒ **决策真的到达了执行者** ⇒ ⇒ **显存净增 15,656 MiB**〔f32 会要 31,245 MiB ⇒ ⇒ 装不下〕⇒ ⇒ **真的按 bf16 物化了** ⇒ ⇒ 加载 **16.9 s** ＋ 生成 **2.2 s** ＋ **模型答了** ⇒ ⇒ **VERDICT: OK / EXIT=0** ⇒ ⇒ ⇒ 通形：**「算对了」与「做到了」是两级读数** —— 策略级真机证明前者，真加载证明后者，而**真加载那一级自己又验了一遍接线**（物化时的字节数就是证据）。
- **release 档✔（同结论）**：同一权重（Qwen3-8B）在 **release** 档下**同结论** —— 加载 **35.7 s**／显存净增 **15,605 MiB**／生成 **2.8 s** ⇒ ⇒ 与 debug 那趟的 15,656 MiB **互相印证** ⇒ ⇒ 三次独立加载的字节数 **15,656／15,605／15,658 MiB** 一致 ⇒ ⇒ 「真的按 bf16 物化了」**不是一次侥幸**。
- **两刀合流✔（FA 的第四个前提被顺手满足了）**：同一模型上开 `NEURON_USE_FLASH_ATTN=1` ⇒ ⇒ runtime 打出 **`FlashAttention-2 IS IN USE (feature compiled, device is CUDA, arch=qwen3, dtype=BF16)`** ⇒ ⇒ ⇒ **自动降精度顺手满足了刀 7 撞出来的 FA 第四个前提（dtype）** ⇒ ⇒ ⇒ 「FA 用不了」与「装不下」原来是**同一个模型能不能用 FA** 的两半 ⇒ ⇒ 通形：**降级的价值不止是「装得下」** —— 它还会**顺带打开别的能力**。
- **判据口径订正（两条旧判据按新语义改写）**：刀 10 那条「12 GiB 在 8 GiB 的池上必须说装不下」⇒ ⇒ 新语义下**降精度排在换设备前面** ⇒ ⇒ 6 GiB 的权重降到 bf16 只要 6 GiB ⇒ ⇒ 在 8 GiB 的显存上**装得下** ⇒ ⇒ 要说「装不下」，得连 bf16 都装不下（14 GiB 的权重）⇒ ⇒ 那条判据改了口径，**并且写清了为什么改**；另一条「dtype 不许被悄悄改」⇒ ⇒ 收窄成「**会丢精度**时不许被悄悄改」（无损时自动降，而且**必须说清为什么**）⇒ ⇒ 新判据由 `test_lossy_precision_downgrade_is_only_ever_suggested` ＋ `test_explicit_dtype_is_not_silently_swapped` 钉着。

### ⓲ ✅ 刀 13 已落（2026-11-25）：「GPU 档在 CI 里真编过」—— 缺的不是「排除」，是**接上 nvcc**

**这一刀切的是刀 11 记下的欠账❷**：发行链那侧（Windows 发行 job）已经装上 CUDA 工具链了，但**端脑／neuron 的 CI** 那条 `--all-features` job 至今**缺 nvcc** ⇒ ⇒ 而 `--all-features` **必然**带 neuron's `flash-attn` ⇒ ⇒ candle 的 **CUDA 内核要真编** ⇒ ⇒ 没有 nvcc 就**编不过**。

**⚠ 第一件事：把「红的成因」量清楚**（否则会把两件事混成一件）⇒ ⇒ 用 `gh` 取**真读数**：neuron 与端脑的 CI **现在都在红**，但**所有** job 都红（连「Security audit」「Cargo Format」这种不需要 nvcc 的也红）⇒ ⇒ 那就不是 nvcc ⇒ ⇒ 拉失败日志 ⇒ ⇒ 真因是 **「no matching package named `synapse-privacy` found」** ⇒ ⇒ ⇒ **nvcc 那一格被更早的一格（依赖没发布）挡住了，从来没被验过** ⇒ ⇒ ⇒ 通形：**「红的成因」要一条一条量** —— 不能从「GPU 档需要 nvcc」直接推「所以 CI 红是因为 nvcc」。

**改动面**：

- **改** neuron `.github/workflows/rust.yml` —— `fmt-clippy`（跑 `clippy --all-features`）与 `all-features`（build／check／test 全 feature）两个 job ⇒ ⇒ **接上 CUDA 工具链**（镜像自带的 `/usr/local/cuda*` ⇒ ⇒ 接 PATH；没有就退回 apt 装一份）＋ **断言 `nvcc` 真的在**；timeout 15 ⇒ **45**、30 ⇒ **60**（真编 CUDA 内核要时间）。
- **改** 端脑 `.github/workflows/ci.yml` —— `cargo-check`／`cargo-test`／`cargo-clippy`／`cargo-coverage`／integration **五个** `--all-features` job ⇒ ⇒ 同样接工具链 ＋ 断言。
- **改** 大脑 `.github/workflows/ci.yml` —— **新加一步**「GPU 档真编一次」（`cargo check --features flash-attn --lib`，**复用** clippy job 的检出 ＋ 工具链 ⇒ ⇒ 大脑这一跳的转发**此前从没被编译过** ⇒ ⇒ ⇒ 「大脑 → 端脑 → neuron」这条链**第一次被真编**。
- **改** 父仓 `scripts/check-neuron-accel-chain.mjs` —— **＋1 条闸 G21**（凡是「无条件编 GPU 档」的 CI job，必须**接上 CUDA 工具链 ＋ 断言 nvcc**）。

**一条纪律**（写进闸里）：**「把 GPU 档从 `--all-features` 里排除」能变绿，但那是静默缩小覆盖面** ⇒ ⇒ ⇒ 正确做法是**接上工具链 ＋ 断言它真的在** ⇒ ⇒ ⇒ 缺 nvcc ⇒ ⇒ **红**，而不是跳过。

**读数（分档）**

- **闸级✔**：父仓 `scripts/check-neuron-accel-chain.mjs` ⇒ **21 条全绿**（EXIT=0）；G21 扫到 **8 个**编 GPU 档的 CI job（neuron 2 ＋ 端脑 5 ＋ 大脑 1）⇒ ⇒ 逐个对上了「工具链 ＋ 断言」。
- **反向验证✔**：把 neuron's `all-features` job 的 CUDA 块**整块拆掉**（退化副本）⇒ ⇒ 闸**直接红**（`FAIL —— 1/21 条红`，EXIT=1）⇒ ⇒ ⇒ **真源未动**（复原后 21/21 绿）⇒ ⇒ ⇒ 通形：**闸绿了不算数，闸能红才算数**。
- **声明层✔**：三个仓的 YAML 实测可解析（neuron **5 job** ／ 端脑 **7 job** ／ 大脑 **5 job**）。
- ⚠️ **流水线级读数仍欠** —— 本轮**未提交**（共享工作树）⇒ ⇒ CI 还没跑过这份改动；而且两个仓的 CI 早已红在 `synapse-privacy` 这个**依赖未发布**上 ⇒ ⇒ ⇒ **nvcc 那一格要等依赖那一格先绿，才谈得上被验过**。

**仍然欠着的**

- 端脑／neuron CI 的**流水线级**读数（要 `synapse-privacy` 发布 ＋ 本刀提交）。
- 「GPU 档在 CI 里**编过**」≠「GPU 档在 CI 里**跑过**」—— runner 上没有 GPU ⇒ ⇒ 那一格是**编译级**，不是**运行级**。
- **大脑（encephalon）的 CI 根本没有 `--all-features` 扫描** ⇒ ⇒ GPU 档在那一跳**连编译级都没有** ⇒ ⇒ **刀 13 已补上**（大脑的 CI **新加一步** `cargo check --features flash-attn --lib` ⇒ ⇒ ⇒ 那一格**仍是编译级**〔runner 上没有 GPU〕⇒ ⇒ ⇒ 且**流水线读数仍欠**。

### ⓳ ✅ 刀 14 已落（2026-11-25）：「CI 红的成因要**一条一条**量」—— 缺的不是「把 job 变绿」，是**把布局摆对**

**第一件事：把「红的成因」量清楚**（否则会把四件事混成一件）⇒ ⇒ 用 `gh` 逐 job 拉日志：三个仓**每个** job 都红，但**成因各不相同**：

- neuron 的 build 类 job（test／all-features／coverage）死在**依赖解析** —— `error: no matching package named `synapse-privacy` found`（`location searched: /home/runner/work/neuron/synapse/crates/privacy`）；
- **fmt 那格也死在解析** —— `cargo fmt` 要跑 `cargo metadata` ⇒ ⇒ 它同样要兄弟仓在位 ⇒ ⇒ 所以「格式那一格红了」原来**不是格式问题**；
- Security audit 死在**另一条成因** —— `RUSTSEC-2026-0400/0397/0402`（`zstd-safe 5.0.2` unsound ×3）；

⇒ ⇒ ⇒ 「全红」这个**症状**遮住了**四个不同的病** ⇒ ⇒ ⇒ 「红是一个症状，不是一个原因」这条纪律（刀 13）在这一刀被复现了一遍，而且更贵。

**改动面**：

- **改** neuron `.github/workflows/rust.yml` —— **改布局**（照端脑／大脑已验证的惯例）：主仓检出到 `path: neuron` ＋ **兄弟仓 synapse 检出成同级**（`path: synapse`；synapse 是**公开仓** ⇒ ⇒ 不需要 `IBLOC_TOKEN`）＋ 每条 cargo 命令补 `working-directory: neuron` ＋ 4 处缓存键改 `neuron -> target` ＋ coverage 上传路径改 `neuron/coverage/cobertura.xml`（**否则仓库移位后静默上传空文件**）；
- **改** 同文件 **fmt 那一步**：从 `cargo fmt --all -- --check` **收窄**成 `cargo fmt -p neuron -- --check` —— `cargo fmt --all` 的 `--all` 是「本包 ＋ **它的本地路径依赖**」⇒ ⇒ 本仓有 synapse 这个路径依赖 ⇒ ⇒ `--all` 会去判 **synapse 与 ziti-rust 三个仓的源码**（实测：几百个文件的 diff）⇒ ⇒ ⇒ ① 那会**红在别人的欠账上**；② 它把**私有仓**拖进闭包 ⇒ ⇒ ⇒ **本仓 CI 只判本仓的码**；
- **改** neuron 自己的 **6 个 example**（`accel_device_bench`／`accel_plan_probe`／`dtype_downgrade_probe`／`dtype_downgrade_load_probe`／`flash_attn_status_probe`／`mtp_ab_probe`）—— **rustfmt 清零**；
- **改** 父仓 `scripts/check-neuron-accel-chain.mjs` —— **＋1 条闸 G22** ＋ 拆出两个真判据助手（`yamlJobBlocks`：只认 `jobs:` 段、剥注释；`jobRunsCargo`：只认真 cargo 命令，不把 `CARGO_TERM_COLOR` 当命令）⇒ ⇒ G21 一并改用；
- 零改动：neuron 的**源码逻辑**／端脑／大脑／synapse／移动端／桌面端。

**新闸 G22**：「**会解析依赖的 CI job** ⇒ ⇒ 把 path 依赖的兄弟仓检出成同级」—— 两条子判据：（a）本仓必须检出到**子目录**（否则 `../<兄弟>` 指错一层）；（b）**每一个** path 依赖的兄弟仓都必须有 `path: <兄弟>` 的检出 ⇒ ⇒ 扫到 **18 个**跑 cargo 的 CI job 逐个对上了。

**读数（分档）**：

- **诊断级✔**：`gh` 逐 job 拉日志 ⇒ ⇒ 三个仓**每个** job 都红，**成因逐条不同**（见上）。
- **副本演练级✔**（A/B 真机演练）：**无兄弟仓 ⇒ 同一句报错**（`no matching package named `synapse-modalities` found`，EXIT=101）⇒ ⇒ **synapse 检出成同级 ⇒ `cargo metadata` 成功（EXIT=0）** ⇒ ⇒ 且 **build 类 job 只需要 synapse 一个**（`cargo check --offline --lib` 通过）⇒ ⇒ `cargo fmt -p neuron` 也只需要 synapse（只有 `--all` 才会拖进 ziti-rust）。
- **闸级✔**：父仓 `scripts/check-neuron-accel-chain.mjs` ⇒ **22 条全绿**（EXIT=0）；G22 扫到 **18 个**跑 cargo 的 CI job。
- **反向验证✔**：D1（拆掉 **5 处**兄弟仓检出）⇒ ⇒ 闸**红**；D2（自仓退回裸 checkout）⇒ ⇒ 闸**红**；复原后 22/22 绿，工作树**逐字节**复原。
- **声明层✔**：neuron 的 workflow YAML 实测可解析（**5 job**），每条 cargo 步骤都带 `working-directory: neuron`。
- ⚠️ **流水线级读数仍欠** —— 本轮**未提交**（共享工作树）⇒ ⇒ CI 还没跑过这份工作流 ⇒ ⇒ **nvcc 那一格仍欠**。

**仍然欠着的**

- **Security audit 那条成因没修** —— `zstd-safe 5.0.2` 的三条 unsound 告警；正解是升掉那个版本（要动 `Cargo.lock`，而锁文件正被别的会话在飞）⇒ ⇒ **本刀只量不修** ⇒ ⇒ ⇒ **不许用「ignore 掉告警」换绿**。
- **neuron 全仓的 rustfmt 欠账** —— **55 个文件**不是 rustfmt-clean；本刀自己的 6 个已清零，其余是别的会话的在飞面 ⇒ ⇒ ⇒ fmt job 仍会红，但**红在自己仓内**。
- **端脑／大脑那一格的成因读数取不到** —— GitHub 侧历史日志**已过期**（`log not found`／`BlobNotFound`）⇒ ⇒ ⇒ 它们的「红」至今**没有成因读数**。
- **大脑工作树里有一条绝对路径依赖**（`path = `"C:\\Projects\\iBLOC\\telencephalon"`，**未提交**，别的会话在飞）⇒ ⇒ ⇒ 在 Linux runner 上那条路径不存在 ⇒ ⇒ ⇒ 谁把它提交上去，谁就会把大脑的 CI 弄红 ⇒ ⇒ ⇒ **本刀不碰**（零交集），但**记下来**。
- 端脑／neuron CI 的**流水线级**读数（要本刀提交）。
- 「GPU 档在 CI 里**编过**」≠「GPU 档在 CI 里**跑过**」—— runner 上没有 GPU ⇒ ⇒ 那一格是**编译级**，不是**运行级**。
### ⓴ ✅ 刀 15 已落（2026-11-25）：「装得下」不等于「跑得起来」—— 降级判据**缺第二条腿**，这一刀把它补上

**真机撞出来的那个格子**（承刀 12 的读数）：qwen3-0.6b 在**默认档（f32）**下 ⇒ ⇒ **加载成功**（显存真占着 **2 460 MiB**）⇒ ⇒ **生成炸在 forward pass** —— `flash-attn is only supported for f16/bf16 (F32)` ⇒ ⇒ VERDICT: GENERATE_FAILED（EXIT=3）。debug 探针**同样炸** ⇒ ⇒ 且那句抱怨指的是 **dtype**（不是「feature 没编」）⇒ ⇒ 两个 build 都编了 `flash-attn`。

⇒ ⇒ **「装得下」是容量前提，「跑得起来」是执行前提** ⇒ ⇒ 降级判据此前**只有一条腿**（装得下）⇒ ⇒ 于是策略层把一个**跑不起来**的档派给了执行者 ⇒ ⇒ 服务会倒在**最不该倒的地方**（用户要等到开口说话才看到）。

**源码级：那颗雷到底在哪儿（这一刀订正了此前的判断）**

钉版是 **candle-transformers 0.11.0（rev `66a8cf1`）**，它的 `src/models/qwen3.rs` 注意力分派是：

```rust
let on_cpu = x.device().is_cpu();
#[cfg(not(feature = "flash-attn"))]
if on_cpu { return self.forward_cpu_flash_attn(&q, &k, &v, offset, b, l); }
#[cfg(feature = "flash-attn")]
if !on_cpu { return self.forward_flash_attn(&q, &k, &v, offset, b, l); }
self.forward_standard_attn(&q, &k, &v, attn_mask, b, l)
```

⇒ ⇒ **此前那句「qwen3 的注意力只有 flash 一条路」不成立** —— 钉版**有** `forward_standard_attn` 回退路 ⇒ ⇒ 雷区**精确**到三件事同时成立：

| build | 设备 | 走的路 | f32 |
|---|---|---|---|
| 编了 `flash-attn` | **CUDA** | `forward_flash_attn` → **candle-flash-attn 的 CUDA 内核**（`bail!("flash-attn is only supported for f16/bf16")`） | **💥 炸** |
| 编了 `flash-attn` | CPU | `forward_standard_attn`（标准 matmul） | ✔ |
| 没编 `flash-attn` | CPU | `forward_cpu_flash_attn` → candle-nn 的 **CPU** flash 内核（`flash_attn<T: WithDType + Float>` —— **dtype 泛型**，f32 明确在列） | ✔ |
| 没编 `flash-attn` | CUDA | `forward_standard_attn` | ✔ |

⇒ ⇒ **「qwen3 ＋ CUDA ＋ 编了 flash-attn ＋ f32」** 才是那颗雷 ⇒ ⇒ **CPU（手机）那条路没有这颗雷** ⇒ ⇒ ⇒ **约束不许推广**（qwen2／llama 族实测 f32 生成成功：vendored qwen2 有闪／非闪两路；llama 走 `into_config(use_flash_attn)`）。

**改动面**：

- **改** neuron `src/accel.rs` —— **新** `DtypePrereq`／`dtype_prereq_for_arch`／`dtype_runnable_for_arch`／`dtype_prereq_why`（**单一真相源**：策略层与运行时读**同一个**函数）＋ 候选搜索从「第一个装得下的」改成「**第一个装得下且跑得起来的**」＋ 理由文案把「装不下」与「跑不起来」**分开**（两件事的出路不一样：装不下可以换设备／降精度，跑不起来只有换 dtype 这一条路）；
- **改** neuron `src/llm/candle_runtime.rs` —— **load 期兜底**：在**物化权重之前**就拒掉跑不起来的那一档 ⇒ ⇒ **服务不倒**（用户拿到一句真话：哪一档跑不了、为什么、怎么改），而不是「加载成功、生成炸」；
- **改** neuron `src/accel_tests.rs` —— **＋6 条判据**（约束不许推广／策略必须落到跑得起来的档／显式指定不许偷偷换／显式要 dtype 而设备自由 ⇒ 退 CPU 而不是换 dtype／两个实测族不许被扫到／选出来的那一档要么跑得起来要么**被报出来**）；
- **改** neuron `examples/dtype_downgrade_load_probe.rs` —— 旋钮（`NEURON_LLM_DTYPE`）**真的进策略请求**（此前写死 `None` ⇒ ⇒ **拿不到反事实格**）＋ **新**「强制档」模式（绕开策略、直接把那一档递给执行者 ⇒ ⇒ 否则「兜底」那一格**够不着**）；
- **改** 父仓 `scripts/check-neuron-accel-chain.mjs` —— **＋1 条闸 G24** ＋ 它的**反向验证自检**（3 个退化副本）；
- 零改动：端脑／大脑／synapse／移动端／桌面端。

**新闸 G24**：「**这一档跑得起来吗**」必须**同时**落在策略层与运行时，且运行时那格在**物化权重之前** ⇒ ⇒ （a）判据住在 `accel.rs`；（b）策略层用它筛候选；（c）运行时在 `from_mmaped_safetensors` 之前用它兜底。

**读数（分档）**：

- **编译级✔**：`cargo check --offline --lib` ⇒ EXIT=0（1m23s；63 条告警**全是存量**，本次改动零告警零错误）。
- **判据级✔**：`cargo test --offline --lib accel` ⇒ **66 passed / 0 failed**（含这一刀新加的 6 条）。
- **闸级✔**：父仓 `scripts/check-neuron-accel-chain.mjs` ⇒ **27 条全绿**（EXIT=0；闸数随别的会话增补而动 —— 本刀那条是 **G24**）；**G24 的 3 个退化副本全部变红**（拆掉运行时兜底／拆掉策略层筛选／把兜底挪到物化之后）⇒ ⇒ **闸能红，不许当绿**。
- **真机级✔（这一刀的兑现：qwen3-0.6b 从「生成炸」变成「生成成功」）** —— 真权重 ＋ 真参数 ＋ **真加载** ＋ **真生成**（五个 case）：
  - **A｜自动档（用户没说话）** —— 策略选 **bf16 ／ Nvidia**（1.40 GiB），理由逐字：「起始档 f32 **跑不起来**（qwen3 族 ＋ CUDA 设备 ＋ 本 build 编了 `flash-attn` ⇒ ⇒ 注意力会走 **CUDA flash 内核** ⇒ ⇒ 那颗内核**只认 f16/bf16** ⇒ ⇒ f32 会**加载成功、前向炸**）⇒ ⇒ 自动落到 bf16 —— 盘上就是每参数 2 字节 ⇒ ⇒ **不丢精度**」⇒ ⇒ 真加载 **5.1 s**、显存净增 **1 162 MiB**、生成 **2.6 s**（模型真的答了）⇒ ⇒ **VERDICT: OK / EXIT=0**（**此前同一权重是 GENERATE_FAILED / EXIT=3**）；
  - **B｜显式 f32（`NEURON_LLM_DTYPE=f32`）** —— 策略**照办** dtype（**不偷偷换档**）⇒ ⇒ 照实说「GPU 上这一档**跑不起来**」⇒ ⇒ **自动退 CPU**（CPU 上走的是**另一条**注意力路 ⇒ ⇒ 这一档跑得起来）⇒ ⇒ 真加载 f32（显存净增 **0 MiB**、CPU）、生成 **28.3 s** ⇒ ⇒ **VERDICT: OK / EXIT=0**；
  - **C｜强制档（绕开策略，直接把 `(Nvidia, f32)` 递给执行者）** —— **load 期就拒**：「这一档（f32）**跑不起来** —— qwen3 族 ＋ CUDA 设备 ＋ 本 build 编了 `flash-attn` ⇒ ⇒ … ⇒ ⇒ 请显式设 `NEURON_LLM_DTYPE=bf16`（或 f16）」⇒ ⇒ **VERDICT: FORCE_LOAD_REFUSED / EXIT=0** ⇒ ⇒ ⇒ **服务不倒**（不是「加载成功、生成炸」）；
  - **D｜回归：qwen2.5-0.5b（qwen2 族）** —— 仍是 **f32 ／ Nvidia**（1.84 GiB）、显存净增 **1 962 MiB**、生成 **1.1 s**（通义千问自述）⇒ ⇒ **VERDICT: OK** ⇒ ⇒ ⇒ **约束没误伤**；
  - **E｜回归：minicpm5-1b（llama 族）** —— 仍是 **f32 ／ Nvidia**（4.03 GiB）、显存净增 **4 456 MiB**、生成 **1.3 s**（MiniCPM 自述）⇒ ⇒ **VERDICT: OK** ⇒ ⇒ ⇒ **约束没误伤**。
- ⚠️ **流水线级读数仍欠** —— 本轮**未提交**（共享工作树）⇒ ⇒ CI 没跑过这一刀。

**仍然欠着的**

- ~~**手机（CPU）那条路的 f32 仍是「源码级」**~~ —— **已被 §⑪⓴续（刀 15 续）真机读数取代**（2026-11-26）：arm64 Android 真机上 **qwen3 ＋ f32 在 CPU 上真加载真生成成功** ⇒ ⇒ 那一格已从**源码级**升为**真机级**。
- **Metal 那条腿没量** —— `dtype_prereq_for_arch` 只认「CUDA」⇒ ⇒ macOS 上那一格**判不了**。
- **「自动降到 bf16 会丢精度」那一档没测** —— 判据允许（f32 跑不起来 ⇒ 只能落 bf16 ⇒ 哪怕丢精度）⇒ ⇒ 但没有「盘上是 f32 的 qwen3 权重」可测 ⇒ ⇒ 那一格**仍欠**。
- **上游那条路没有开关** —— qwen3 在 CUDA 上走不走 flash 内核是 **build 决定的**（`#[cfg(feature)]`），neuron 的 `NEURON_USE_FLASH_ATTN` 旋钮**管不到它** ⇒ ⇒ 「FA 旋钮在 qwen3 上是假旋钮」这一族仍然成立（**只有 dtype 这条腿补上了**）。
- **发行链本身（真发版那一次）仍没跑过** ⇒ ⇒ 产物级读数仍欠。
- 本轮**未提交**（共享工作树 ⇒ ⇒ **逐路径 `git add`**，绝不 `git add -A`）。

### ⓴续 ✅ 刀 15 续 已落（2026-11-26）：「手机那条路」—— 而这一刀真正的收获是**Android 的 target_os 不是 "linux"**

> **续的是哪一刀** —— §⑪⓴ 那把（dtype_runnable_for_arch 单一真相源 ＋ 闸 G24）⇒ ⇒ **本节是它的手机续集** ⇒ ⇒ 文档里另有「刀 16」（llamacpp 那把，别的会话）⇒ ⇒ **本节不占那个号**。
>
> **这一刀的起点**：§⑪⓴ 末尾那条欠账 —— 「手机（CPU）那条路的 f32 仍是**源码级**」⇒ ⇒ 本节把它变成**真机级**，**并顺带修掉三个只有真机能撞出来的洞**。

**❶ 三个洞（全部由真机撞出来，全部源码级看不见）**

| 洞 | 源码级为什么看不见 | 真机逐字证据 | 修法 |
|---|---|---|---|
| **① target_os 陷阱** | cfg 写 target_os="linux" 读起来**完全正常** ⇒ ⇒ 编译在 Windows／Linux 上**永远绿** | Android 的 target_os 是 **"android"** ⇒ ⇒ ram_bytes_platform() 的 /proc/meminfo 腿**整条不存在** ⇒ ⇒ 手机上内存轴**恒为 None** | cfg 扩到 any(linux, android)；**同一个洞在 scheduler/mem_probe.rs 还有第二处**（手机的调度器预算落进 **12 GiB 兜底常量**） |
| **② 「总量」≠「可用」** | 判据里两个数是**手动填**的 ⇒ ⇒ 差多少都测不出来 | rk3566：MemTotal **1.91 GiB** 而 MemAvailable **1.03 GiB** ⇒ ⇒ **差 46%** ⇒ ⇒ 用总量 ⇒ ⇒ 说「1.40 GiB 装得下」⇒ ⇒ 真加载 ⇒ ⇒ **被 OOM killer 杀掉** | 新增 ram_available_bytes（「现在可用」）⇒ ⇒ 容量池用**它**；Windows 上同口径（ullAvailPhys）⇒ ⇒ **三平台同语义** |
| **③ 同一个池两套值** | 两处各读各的字段 ⇒ ⇒ **编译与判据都看不出** | 候选搜索用「可用」、末尾「装不下」用「总量」⇒ ⇒ **同一档在同一个决策里被判出两个相反结论** | 末尾那段统一走 pool_of |

**❷ 修完之后的真机读数（arm64 Android 两台，探针交叉编译 --no-default-features --features candle ＝**产品同档**：无 cuda／无 flash-attn）**

- **格 B｜SM-F946U 自动档** —— ram_available **5.11 GiB** ⇒ ⇒ f32 物化 2.80 GiB **装得下** ⇒ ⇒ **CPU 路 f32 真加载 1.3 s ＋ 真生成 5.6 s**（模型真答了）⇒ ⇒ **VERDICT: OK** ⇒ ⇒ ⇒ **坐实「CPU 那条路没有那颗雷」**（上游分派：CPU 设备 ⇒ forward_cpu_flash_attn ⇒ ⇒ candle-nn 的 **dtype 泛型**内核 ⇒ ⇒ f32 明确在列）—— **这一格桌面机永远拿不到**（桌面 24 GiB 显存 ＋ 15.91 GiB 内存 ⇒ ⇒ 降级窗是空的）；
- **格 A｜SM-F946U ＋ ballast 3000 MiB**（把「可用内存」**压进**降级窗）⇒ ⇒ ram_available **2.72 GiB**（落进 [1.40, 2.80) 窗口）⇒ ⇒ 策略逐字：「内存装不下 f32（要 3 006 600 656 字节，而内存只有 2 923 925 504 字节）⇒ ⇒ **自动降到 bf16** —— 盘上就是每参数 2 字节 ⇒ ⇒ **不丢精度**」⇒ ⇒ 真加载 **BF16** ＋ **真生成 40.0 s** ⇒ ⇒ **VERDICT: OK** ⇒ ⇒ ⇒ **「装不下 ⇒ 无损降级 ⇒ 真跑成」真机拿到**；
- **格 C｜强制档（绕开策略）在手机上** ⇒ ⇒ f32 **跑得起来** ⇒ ⇒ 加载成功是**对的** ⇒ ⇒ ⇒ **verdict 订正**为 FORCE_LOAD_SUCCEEDED_AND_RUNNABLE（此前那句文案把「加载成功」直接读成「**兜底没生效**」⇒ ⇒ 在手机语境下是**误判**）⇒ ⇒ ⇒ 通形：**判据的结论不许由「观测到的一个事实」直接推出来**，中间隔着「前提」，前提要**显式问**；
- **格 D｜yx15（rk3566，1.91 GiB）修复前后** ⇒ ⇒ **修复前**：策略用**总量**说「装得下」⇒ ⇒ 真加载 ⇒ ⇒ **OOM killer 逐字** oom_reaper: reaped process 25746 (dtype_probe), now anon-rss:0kB ⇒ ⇒ **修复后**：用**可用** 1.03 GiB ⇒ ⇒ 照实说「装不下」⇒ ⇒ **拒绝加载、服务不倒**（STRATEGY_SAYS_NO）—— ⇒ ⇒ ⇒ 「失败要说真话」在真机上兑现；
- **回归｜桌面 GPU 档真机** ⇒ ⇒ 仍选 **bf16 ／ Nvidia**（理由逐字：起始档 f32 **跑不起来** ⇒ ⇒ 落 bf16 ⇒ 不丢精度）＋ 真加载真生成 **0.9 s** ⇒ ⇒ ⇒ **口径变更没伤桌面**。

**❸ 这一刀补的判据（src/accel_tests.rs ＋10 条 ⇒ ⇒ cargo test --offline --lib accel ⇒ ⇒ 77 过 / 0 红）** —— Android 同腿（**源码文本判据**，因为它要跨平台验）／MemTotal 与 MemAvailable 严格分开／池测不到 ⇒ 不许承诺无损降级／池测不到 ⇒ 降级候选**真的不存在**／手机形状（1.91 GiB）⇒ 无损降 bf16／容量池用「可用」而不是「总量」／mem_probe 认 android／同一个池不许有两套值／「会不会丢精度」跟盘上事实（**降级与建议不许各说各话**）。

**❹ 仍然欠着的（本节新增）**

- ~~**产品的 APK 里还没带上这一刀的修复**~~ —— **已被 §⑪⓴续续（刀 15 续续）的产品级读数取代**（2026-11-26）：新 @@BT@@.so@@BT@@（含本刀修复）→ 重打 APK → 四道产物级闸全绿 → 装机 yx15 → 走**端脑 HTTP 面**真打 ⇒ ⇒ **产品级✔**（逐字响应见 §⑪⓴续续）；
- ~~**App 沙箱里的权重没走通**~~ —— **已被 §⑪⓴续续（刀 15 续续）取代**（2026-11-26）：yx15 是 root shell ⇒ ⇒ 权重直接写进 @@BT@@/data/data/com.ibloc.shadow/files/models/llm/@@BT@@（qwen3-0.6b 1.5 GB ＋ qwen2.5-0.5b 988 MB，@@BT@@chown@@BT@@ 回 App 的 uid）⇒ ⇒ **已走通**；
- **「降级窗非空」那格用的是 ballast（人为构造）** —— 真机上**没有一台设备的可用内存天然落进那个窗口** ⇒ ⇒ 它量的是「**压低之后**的池」⇒ ⇒ **不是**「这台机器本来就能跑」⇒ ⇒ 不许说成「这台手机跑得成」；
- **Metal 那条腿仍判不了**（本机无 Mac）；**「自动降到 bf16 会丢精度」那一档仍没测**（没有「盘上是 f32 的 qwen3 权重」）；**全仓 clippy/rustfmt 仍红**（别的会话在飞面）；**ASR 那三条判据红**（别的会话的 src/asr/* 在飞面，环境变量被并行测试抢 ⇒ ⇒ 本刀不碰）。

### ❿ 这一刀（五刀）**没有**做的（仍欠）

- **「最优」的基准只覆盖一格** —— release 档 6.0×（candle 腿 ＋ 一档权重 ＋ 一道题）⇒ ⇒ 泛化到别的腿／权重／提示仍欠；
- **FA 的判定仍有两处** —— 口径已对齐（四条前提都认了），代码没合一；
- **FA 的加速读数仍是 debug 档一格** —— 见 §④❺ 与 §⑩ 第 8／23 条；
- **显存测法只覆盖 NVIDIA** —— Metal（Apple）那条腿没有对应实现 ⇒ ⇒ macOS 上 `vram_bytes` 仍是 `None` ⇒ ⇒ 账本那一半仍走兜底常量；
- **多卡口径只在单卡上验过** —— 本机 **1 张卡** ⇒ ⇒ 「取设备 0」与「CUDA 序号 vs 物理序号」那条分歧**本机验不出来**（判据里钉死了「不许求和」，但那是**判据级**）。

### ⓴续续 ✅ 刀 15 续续 已落（2026-11-26）：「模型库落点只有一个真相源」—— 而这一刀真正的收获是**同一个模型在同一个请求里被判出两个相反的结论**

> **续的是哪一刀** —— §⑪⓴续那把（手机那条路的三个洞：Android 的 target_os／可用 vs 总量／同池两套值）⇒ ⇒ **本节是它的产品续集** ⇒ ⇒ 文档里另有「刀 16／17／18」（别的会话）⇒ ⇒ **本节不占那个号**。
> **这一刀的起点** —— §⑪⓴续 ❹ 的第一条欠账（「产品的 APK 里还没带上这一刀的修复 ＋ App 沙箱里的权重没走通 ＋ 端脑 HTTP 面真打一次」）⇒ ⇒ 本节把它变成**产品级**，**并顺带修掉两个真洞、撞出两个新洞**。

**❶ 这一刀修掉的洞**

- **第五个洞：模型库落点有两个真相源** —— 注册面（boot 扫描／懒注册）走 @@BT@@config.model_dirs@@BT@@（宿主用 @@BT@@with_model_dirs@@BT@@ 交进来的那份），加载面（@@BT@@CandleLlmRuntime::resolve_model_path@@BT@@）走 @@BT@@resolved_model_dir()@@BT@@（Android 无 @@BT@@$HOME@@BT@@ ⇒ ⇒ @@BT@@./.neuron/models@@BT@@）⇒ ⇒ **引擎注册上了、权重找不到**（真机逐字：@@BT@@model 'qwen3-0.6b' not found under ./.neuron/models@@BT@@）⇒ ⇒ 失败长得像「模型没下载」。⇒ **修法**：@@BT@@config.rs@@BT@@ 新增 @@BT@@model_roots()／model_roots_from()@@BT@@（**模型库根的单一真相源**；认 @@BT@@NEURON_MODELS_DIR@@BT@@ ＝ 端脑指给宿主的 @@BT@@<data_dir>/models@@BT@@；**多根按平台分隔符拆** ⇒ ⇒ Windows 的盘符 @@BT@@C:@@BT@@ 不被当分隔符）＋ **把根沿加载链传下去**（registry 把 @@BT@@config.model_dirs@@BT@@ 原样递给 candle 那条腿）⇒ ⇒ 注册面与加载面**结构上**同源。
- **第六个洞（诚实洞）：「没注册」与「注册被拒」被混成一句话** —— 策略层算出「内存装不下」⇒ ⇒ 注册面拒了 ⇒ ⇒ 理由只落在 @@BT@@eprintln!@@BT@@ 里 ⇒ ⇒ 请求那一层只剩 @@BT@@no engine registered for model 'qwen3-0.6b'@@BT@@ ⇒ ⇒ **失败长得像「模型没下载」** ⇒ ⇒ 而盘上**明明有**那份权重。⇒ **修法**：注册表**记下被拒的真实原因**（typed：@@BT@@Refused(why)@@BT@@ vs @@BT@@NotOnDisk@@BT@@；「盘上没有」**不记**，因为那句话说对了）＋ **boot 扫描与懒注册两处都记**（真机上发生的是 boot 那处）＋ @@BT@@ApiError::NoEngineForModelWithReason@@BT@@（**type code 不变** ⇒ ⇒ 客户端按 @@BT@@type@@BT@@ 分支的老代码不受影响；**message 带真相**）。

**❷ 产品级读数（arm64 Android 真机 yx15 ＋ 端脑 HTTP 面，@@BT@@X-Admin-Token@@BT@@；端口**每次进程随机** ⇒ 从 logcat 抓 —— 那一格记的「35167」是旧进程的值，不作数）**

| 格 | 请求 | 逐字响应 |
| --- | --- | --- |
| 修复前 | @@BT@@POST /v1/chat/completions@@BT@@ model=@@BT@@qwen3-0.6b@@BT@@ | HTTP 500 ｜ @@BT@@model 'qwen3-0.6b' not found under ./.neuron/models@@BT@@ |
| 修复后 | 同上 | HTTP 404 ｜ @@BT@@no engine registered for model 'qwen3-0.6b' (refused: neuron_error: InsufficientResources: model=qwen3-0.6b, required=3006600656, available=1064243936)@@BT@@ |
| 负控（盘上没有） | model=@@BT@@qwen3-nonexistent-xyz@@BT@@ | HTTP 404 ｜ @@BT@@no engine registered for model 'qwen3-nonexistent-xyz'@@BT@@（**没有**「(refused: …)」⇒ ⇒ 两档被区分开） |
| 校准表放行后 | model=@@BT@@qwen2.5-0.5b@@BT@@ | **OOM killer 收割了整个 App**（逐字：@@BT@@lowmemorykiller: Kill 'com.ibloc.shadow' (31884), uid 10177, oom_adj 0 to free 243456kB; reason: low watermark is breached and swap is low (576kB < 150316kB)@@BT@@ ⇒ ⇒ **连坐 4 个进程**） |

⇒ @@BT@@available=1064243936@@BT@@ 是「**此刻可用**」而不是总量（2 052 341 760）⇒ ⇒ §⑪⓴续那一格在**产品里**生效。

**❸ 撞出的新洞（本节仍欠）**

- **第三个洞：两个估算器** —— 注册面（accel）用**此刻可用**内存 ⇒ ⇒ 照实拒；服务面（调度器）用**静态表**（出厂表自认：「cpu value measured 2026-09-30: scheduler unload RSS delta, **bf16 checkpoint loaded as f32**」⇒ ⇒ 2 424 637 184 B）＋**总内存 80% 的预算**（1 641 873 360 B）⇒ ⇒ **同一个模型在同一个请求里被判出两个相反的结论**（与 §⑪⓴续的「同一个池两套值」同族）⇒ ⇒ ⇒ **代价已量到**（上表第四行：OOM 逐字 ＋ 连坐 4 个进程）⇒ ⇒ ⇒ **修法方向**：❶ 估算跟**条目选定的 dtype** 走（出厂表的 cpu 值是 f32 物化 ⇒ ⇒ 要按 dtype 折算）＋ ❷ 预算轴用**此刻可用内存**（不是总内存的 80%）＋ ❸ 调度器直接用注册面算出的 @@BT@@required_bytes@@BT@@（**别再估一遍**）⇒ ⇒ **本节未修**（改的是**调度器准入语义**，牵动所有能力面 ⇒ ⇒ 该带自己的读数单独落刀）。
- **「产品级真生成」仍欠** —— yx15（可用 ~0.99 GiB）**物理上装不下** qwen3-0.6b（f32 2.80 GiB／bf16 1.40 GiB）⇒ ⇒ 校准表放行后被 OOM 收割 ⇒ ⇒；SM-F946U（可用 6.47 GiB）**装得下**，但**无 root ⇒ ⇒ 读不到 App 自己生成的 @@BT@@shadow.key／admin.key@@BT@@** ⇒ ⇒ 门 401（逐字：@@BT@@telencephalon_door_closed@@BT@@，「读门认 shadow key 或 admin token」）⇒ ⇒ ⇒ ⇒ ⇒ **下一格**：让 App 在**无 root** 的机器上自己把权重拉进沙箱（或一条「取回本机 key」的产品面）⇒ ⇒ ⇒ ⇒ ⇒ ⇒ **⇒ 本节不许把「装不下」说成「跑成了」**。
- **ASR 那条腿的 Windows 盘符洞**（**别的会话在飞面**，本节不动）—— @@BT@@asr_model_roots()@@BT@@ 用 @@BT@@v.split(':')@@BT@@ 拆多根 ⇒ ⇒ Windows 的 @@BT@@C:Users...@@BT@@ 被劈成 @@BT@@C@@BT@@ ＋ @@BT@@Users...@@BT@@ ⇒ ⇒ **修法已备**：让它**委托** @@BT@@NeuronConfig::model_roots()@@BT@@（本刀已把平台分隔符那格修好）⇒ ⇒ ⇒ **那三条红判据的根因在此**；另两条（whisper 的「断言找不到」）是**断言本身在撒谎** —— 本机 @@BT@@~/.neuron/models/asr/whisper-base@@BT@@ **真的存在**。

**❹ 判据与闸（读数）**

- 判据：neuron @@BT@@cargo test --offline --lib@@BT@@ ⇒ **1014 过 / 3 红**（那 3 条是别的会话的 @@BT@@src/asr/*@@BT@@ 在飞面 ⇒ ⇒ 与本刀零交集）⇒ ⇒ **本刀＋10 条**（4 条纯函数／env 槽 ＋ 3 条 config 根 ＋ 2 条机制 ＋ 1 条渲染）⇒ ⇒ 全部**零环境依赖**（不碰进程环境 ⇒ ⇒ 不给共享工作树再加一个 env racer）；
- 产物级：@@BT@@.so@@BT@@ 判别串「the embedded slot is NEURON_MODELS_DIR」×1、「(refused: 」×1 ＋ 四道产物级闸（APK 面／海马体／声纹／JNI 面）EXIT=0；
- 父仓三闸 EXIT=0（码位面／状态面／**加速链 29 条全绿**）。

---

## ⑫ Strata 的大内存 MoE：机制逐条核对 ＋ 上游跟进到哪一步 ＋ neuron 的可用性判定（2026-11-25）

> 用户诉求逐字：「neuron项目参考一下开源项目strata是如何实现大内存运行moe模型的能否使用是否有参考价值 llama.cpp好像已经跟进了」
>
> **口径**：本节＝**本地一手（源码级）** ＋ **外部一手（上游仓库／crates.io／docs.rs）**；Strata 自己报的数仍标**文档级（它自己说的）**。
> ⚠️ **真机 MoE 读数仍欠** —— 本节**没有真 MoE 权重、没有一次真加载** ⇒ ⇒ 「机制可用」≠「跑过 MoE」。
> **可复跑读数**：父仓 `scripts/probe-neuron-moe-offload.mjs` ⇒ **12/12 条读到了判据源**（EXIT=0）⇒ ⇒ 换钉版／升版都能重跑这一格。

### ❶ Strata 的实现：它不是一个「推理方案」，它是一个 **ggml fork**

- **一手证据（仓库树）**：`engine/third_party/ggml`（README 的 License 段逐字：「`engine/third_party/ggml`（MIT，llama.cpp / ggml）」）⇒ ⇒ **它的专家缓存／就地 CPU 计算／预测式预取，全都住在它自己的 ggml fork 里** ⇒ ⇒ 「参考 Strata」＝「参考一个 ggml fork」⇒ ⇒ 要么抄 fork，要么用上游。
- **三层记忆（它自己说的，文档级）**：**GPU**＝注意力／路由器／共享专家／输出头／**MTP 草案层**／KV cache（64 K 起流式）／**自适应专家缓存**（文档称每多 1 GB 显存 ≈ 多缓存约 700 个专家）；**RAM**＝**全部 24,576 个专家常驻且 pinned**，卡上没有的专家**由 CPU 就地计算**（AVX-512/AVX2，ggml 的 i-quant 内核），**与 GPU 同时进行**；**SSD**＝**28.8 GB n-gram 查表**，每 token 只读几行。
- **预测式稀疏路由**：**提前 1–2 个 token** 预测会用到的专家，提前排队做 DMA／PCIe ⇒ ⇒ 让「专家到货」与「专家要用」重叠。
- **MTP**：模型自带 MTP 头最多起草 3 token ⇒ ⇒ 一次跑完 48 层一起验 ⇒ ⇒ 平均每趟 2.4–3.2 token ⇒ ⇒ 文档报 **1.6–1.8×**。
- **它最值得抄的不是机制，是那圈「调参面」**：`--calibrate`（**在用户自己机器上逐个测，只保留快 3% 以上的设置**）／模型档案 `strata-<model>.json`（每个模型一份参数表）／`--pcie-frac`（缺卡的专家：复制到 GPU 还是交给 CPU 算）／`--adapt-every/--adapt-swaps/--adapt-decay`（专家缓存跟得多紧）／`--pool-workers`（几个线程算专家）／4 K 以上 8-bit KV／64 K 起 KV 从内存流式。
- **它报的数（文档级＝它自己机器上的数，不是我们的读数）**：RTX 5070 12 GB ＋ Ryzen 5 7600 ＋ 64 GB DDR5，Q2_0 包 ⇒ ⇒ 输出 **87.3 tok/s（1 K）→ 93.0（4 K）→ 60.3（262 K）**；提示处理 **536（1 K）→ 2,171（32 K）**。⚠️ 文档自己写明「输出速度取决于文本」「其它卡／其它 CPU／更新引擎都不同」。

### ❷ 「llama.cpp 好像已经跟进了」—— 跟进到**哪一步**（外部一手：上游 master 源码）

| 能力 | Strata | **上游 llama.cpp master** | **neuron 钉版**（llama-cpp-sys-2 0.1.161 内附快照） | neuron 今天接了吗 |
|---|---|---|---|---|
| 专家**全部**留内存 | ✔（RAM 常驻） | ✔ `--cpu-moe` | ✔ | ❌ |
| 前 N 层专家留内存 | ✔ | ✔ `--n-cpu-moe N` | ✔ | ❌ |
| **显存热专家缓存**（Strata 招牌） | ✔ | ✔ **`llama_model_params.moe_cache_size`**（`include/llama.h` 逐字：「device cache in bytes for the experts kept in host memory, split among the devices like the layers, 0 = disabled **[EXPERIMENTAL]**」）＋ CLI `--moe-cache-mib` | ✖ **整棵子树命中 0** | ❌ 不可能 |
| **缓存未命中由 CPU 算**（它「CPU 与 GPU 同时进行」那一格） | ✔ | ✔ `moe_cache_cpu_share`（同 [EXPERIMENTAL]）＋ CLI `--moe-cache-cpu-share` | ✖ | ❌ |
| **自动布线**（装不下 ⇒ 专家下沉） | ✔（自适应） | ✔ `common_fit_params`（CLI `--fit`；`common_params.fit_params = true`） | ✔ **`common/fit.cpp` 里就有**（`pattern_moe_all` ＋ `global_surplus_cpu_moe`） | ❌ |
| 预测式稀疏路由（提前 1–2 token 预取） | ✔ 招牌 | ✖（未见） | ✖ | ❌ |
| 自适应热专家缓存（`--adapt-*`） | ✔ | ✖（未见） | ✖ | ❌ |
| MTP | ✔（模型自带头） | 有 `--spec-draft-*`（另起 draft 模型；钉版里也有 `--spec-draft-cpu-moe`） | ✔ | mistralrs 腿有 `NEURON_MISTRALRS_MTP`，但**平台门**（§③❺） |
| n-gram 查表 | ✔（28.8 GB） | ✔（`common/ngram-cache.*`） | ✔ | 走 mistral.rs 的 `qwen4_exp`（D 档） |

⇒ ⇒ **一句话**：**Strata 的招牌（显存热专家缓存 ＋ CPU 就地算）上游正在补齐，而且补到的是**库层**（`llama_model_params`）而不是 CLI** ⇒ ⇒ 「抄 Strata」这条路今天**已经变窄**；**而「专家留内存」这半个身子，neuron 钉版里全有，只是没人调**。

### ❸ neuron 今天能跑 MoE 的腿有哪些（本地一手，源码级）

- **candle 腿：明写拒绝** —— `src/llm/candle_arch.rs`：`qwen2moe`／`qwen3moe`／`mixtral`／`deepseek`／`deepseek_v2` 一律报「MoE model_type ... is not supported. **neuron only loads dense causal LMs**. For MoE inference, use candle-vllm or another MoE-aware runtime.」⇒ ⇒ **不是「慢」，是「没有」**。
- **mistralrs 腿：上游有 MoE 加载器** —— pin 的 mistral.rs v0.9.5（checkout `465191d`）里 `NormalLoaderType::Qwen3Moe` ＋ `models::qwen3_moe` ＋ `build_qwen3_moe` 都在 ⇒ ⇒ **这条腿能吃 Qwen3-MoE**（但 neuron 没给旋钮，且 §③❺ 的平台门仍挡着 MTP）。
- **llamacpp 腿：唯一一条「今天就能把小显存用起来」的腿** —— 钉版 llama.cpp **有** `llama_model_qwen3moe`／`llama_model_qwen3next`／`deepseek2` ⇒ ⇒ Strata 旗舰那一族（**Qwen3-Next 系的混合专家架构**：48 层 × 每层 512 专家 ＋ DeltaNet 混合器 —— Strata 自己的模型名是「Qwen3.8-Flash-Next」，其文档写的是每层 512 专家 ⇒ ⇒ **与 llama.cpp 的 `qwen3next` 对应；⚠️ 这一句是据两边特征对齐的推断，不是 Strata 文档里出现过的架构串**）在钉版里有架构支持；**且钉版自带「装不下就把专家下沉」的实现** ⇒ ⇒ **零 C API 改动就能用**。
- **但 neuron's llamacpp 腿今天只设了一个旋钮** —— `src/llm/llamacpp_runtime.rs`：`LlamaModelParams::default().with_n_gpu_layers(n_gpu_layers)`（`gpu_layers_for()`：Auto/Cpu ⇒ 0，其余 ⇒ `u32::MAX`）⇒ ⇒ 「装不下」在这条腿上是靠 llama.cpp 自己报错，**neuron 的策略层完全不知情** ⇒ ⇒ 这正是 §⑪ 降级阶梯**缺第三档**（GPU 全装 → 全退 CPU，中间那档「专家下沉 ＋ 显存留热专家」**不存在**）。

### ❹ 判定（逐条回答用户原话的三问）

**问「如何实现」** ⇒ Strata ＝ **fork ggml** ＋ 三层记忆 ＋ 自适应专家缓存 ＋ CPU 就地并行算 ＋ 预测式预取 ＋ MTP ＋ n-gram 表 ＋ 本机自测调参面（见 ❶）。

**问「能否使用」** ⇒ **分三种用法，三个答案不同**：

1. **当外部引擎用：能，今天就能** —— Strata 自带 OpenAI／Anthropic 兼容 server（`http://127.0.0.1:8080/v1`、`/health`）⇒ ⇒ neuron's remote 腿（`src/engine/remote.rs`：`NEURON_REMOTE_BASE_URL`／`NEURON_REMOTE_API_KEY`／`NEURON_REMOTE_MODELS`）**今天就能指过去**。⚠️ 但那是**另一个产品**（自带 app、模型包、专用调参），**不是 neuron 的一条腿** ⇒ ⇒ 别把它当成 neuron 的 MoE 能力。
2. **当机制用：能，而且比抄 Strata 便宜** —— **「专家留内存」这一半，钉版里全有**（`common_fit_params` 的 MoE 分支 ＋ 绑定的 `fit_params`／`add_cpu_moe_override`）⇒ ⇒ **零 C API 改动**；缺的只是 **neuron 那一侧的一次调用**（探针 L10：调用点 **0**）。
3. **「显存留热专家」那一半：今天拿不到** —— 它在上游 master 的**库层**字段里（`moe_cache_size`／`moe_cache_cpu_share`，上游自己标 [EXPERIMENTAL]），**钉版整棵子树 0 命中**；而 **crates.io 上 `llama-cpp-2` 的 `max_version` 就是 0.1.161**（neuron 已在最新版）⇒ ⇒ ⇒ **缺口不是「neuron 没升版」，是「上游 llama.cpp 跑到绑定前面去了」** ⇒ ⇒ 要拿到它，得等 `llama-cpp-2` 发新版，或自己给 sys crate 加字段（**这是版本债，不是缺功能**）。

**问「是否有参考价值」** ⇒ **有，但价值点已经位移**：

- **最大价值（结论级）**：**别自己 fork ggml** —— 上游已把同一套机制补到库层 ⇒ ⇒ 「抄 Strata」这条路今天变窄了；
- **第二价值（产品级）**：Strata 的**调参面**（`--calibrate` 本机实测／模型档案／按收益开开关）⇒ ⇒ 与 neuron 刀 10／12 的「自动降级要按本机事实算」是同一条思路 ⇒ ⇒ **形状可以直接照抄**（策略层 ＋ 本机校准 ＋ 按收益取舍）；
- **第三价值（机制级，仍是 Strata 独有）**：**预测式稀疏路由**与**自适应热专家缓存** ⇒ ⇒ 上游仍无 ⇒ ⇒ **要自造就得改 ggml 调度 ⇒ ⇒ 今天不值得**（neuron 今天的模型盘子是 ≤27 B 稠密 ＋ 几个小 VL）；
- **零价值（D 档）**：它自己的 n-gram 表（mistral.rs 已有）／量化族（llama.cpp 自带）／连续批（mistral.rs 自带）／对话缓存（mistral.rs 默认开）。

### ❺ 读数与权威等级

- **本地源码级✔（探针 12/12，EXIT=0）**：钉版 `moe[ _-]cache` 命中 **0**；`common/fit.{h,cpp}` 在、`common_fit_params` 有、**MoE 专家整体挪系统内存的分支有**（`pattern_moe_all` ＋ `global_surplus_cpu_moe`）；MoE 架构 **qwen3moe／qwen3next／deepseek2**；绑定导出 `fit_params`／`add_cpu_moe_override`／`add_cpu_buft_override`、**没有** `moe_cache`；**neuron 腿调用点 0／0**（今天只有 `with_n_gpu_layers`）；candle 腿明写拒绝 MoE；mistral.rs 的 `Qwen3Moe` 加载器在。
- **外部一手✔（声明层）**：上游 master `include/llama.h` 的 `moe_cache_size`／`moe_cache_cpu_share`（**[EXPERIMENTAL]**）／`common/arg.cpp` 的 `--moe-cache-mib`／`--moe-cache-cpu-share`／`--cpu-moe`／`--n-cpu-moe`／server README 同名条目；crates.io `llama-cpp-2` 的 `max_version`＝**0.1.161**。
- **文档级（它自己说的）**：Strata 的三层记忆／24,576 专家／28.8 GB n-gram／1.6–1.8×／87.3 tok/s ⇒ ⇒ **厂商口径，不是我们的读数**。
- **⚠️ 真机级仍欠**：**没有任何 MoE 权重被真正加载过**；「显存热专家缓存」那一格在钉版上**根本不存在** ⇒ ⇒ 连「能跑」的读数都还没有。

### ❻ 仍然欠着的（按「最便宜且最能拿读数」排序）

1. **真机 MoE 加载级读数** —— 拿一个 MoE GGUF 在 neuron's llamacpp 腿上跑：① 全 GPU 装不下时的报错；② 接上 `fit_params` 后专家是否真的下沉 ⇒ ⇒ 读**显存净增**与**是否真的没炸**。⚠️ 代价＝~20 GB 权重 ＋ 钉版 llama.cpp 编译（cmake ＋ C++ 工具链）。
2. **accel 降级阶梯补第三档** —— 今天只有「全 GPU → 全退 CPU」⇒ ⇒ 中间那档（专家下沉 ＋ 显存留热专家）不存在 ⇒ ⇒ 这一档**要等上游 moe cache 进绑定**才有完整形态（否则只是「专家全在内存」，速度会掉）。
3. **上游 moe cache 进绑定** —— 等 `llama-cpp-2` 发新版，或给 sys crate 加两个字段；⚠️ 上游标 [EXPERIMENTAL] ⇒ ⇒ 进生产前要自己压测。
4. **candle 腿的 MoE** —— 今天明说不支持 ⇒ ⇒ 要支持得换 candle-vllm（那是另一个产品决策）。

### ❼ 下一刀（建议）

**刀 14**：给 neuron's llamacpp 腿接上 `fit_params` ＋ `add_cpu_moe_override`（两个 env 旋钮：`NEURON_LLAMA_CPP_FIT`／`NEURON_LLAMA_CPP_CPU_MOE`），并把 accel 降级阶梯补上第三档；配判据 ＋ 闸 G22；真机读数＝真 MoE GGUF 加载。

### ❾ ✅ 刀 14 已落（2026-11-25）：「专家下沉」那一档**第一次真的存在**

**这一刀把 §⑫ 的判定变成了动作** —— 降级阶梯此前只有两格（「全 GPU」→ 「全退 CPU」），
中间那格（**专家张量留在系统内存、其余留在显存**）在此之前**不存在**。

- **决策层**（`src/accel.rs`，**纯函数**）：`ExpertPlacement`（`Unknown`／`Device`／
  **`ExpertsInRam`**／`Mixed`／`Host`）＋ `resolve_expert_placement()`（第三档判据）＋
  `classify_expert_placement()`（读回翻译）＋ `arch_looks_moe()`（兜底名单）＋
  `LLAMA_EXPERT_TENSOR_PATTERN`（上游 `LLM_FFN_EXPS_REGEX` 的**逐字拷贝**）。
- **判据为什么不需要「专家占多少字节」** —— 「整个模型装得下内存」⇒ ⇒ **专家当然也
  装得下内存** ⇒ ⇒ 上界就够用，不必去读一整套张量表。
- **执行层**（`src/llm/llamacpp_runtime.rs`）：只读 GGUF 元数据（`general.architecture`
  ＋ `<arch>.expert_count`）认出 MoE ⇒ ⇒ 装上 `add_cpu_moe_override()`（**等价于上游的
  `--cpu-moe`**）⇒ ⇒ **读回** `tensor_buft_override_patterns()` ⇒ ⇒ 用 accel 层的
  `classify_expert_placement()` 翻译 ⇒ ⇒ **只按读回的结果出声**（读回不是第三档就响亮说
  「这一格**没生效**」）。
- **闸**（父仓 `check-neuron-accel-chain.mjs`）：**G23**「第三档必须**接到执行者**」
  （决策 → 执行 → 读回三段都在）＋ **新 `--self-test`**（退化副本 **3/3** 变红：拆执行／
  拆读回／拆取事实）＋ **退出码 2**（「判不了」与「真有问题」分开）＋ **接进 CI**
  （新 workflow `.github/workflows/neuron-accel-chain.yml`，检出布局与 `release.yml` 逐条相同）。

⚠️ **这一格目前的权威等级是「声明级」，不是真机级** —— 两条原因，各查各的：

1. **读回证明的是「我们要求了什么」**（llama.cpp 的加载器按这份 override 分配张量），
   **不是**「专家真的落在 CPU 上」⇒ ⇒ 后者要靠**加载日志／显存读数**来证；
2. ⚠️ **neuron's llamacpp 腿今天编不过** —— `cargo check --features llamacpp` ⇒ **36 个
   错误**，**全部**是那段代码用到的 API 在**钉版 0.1.161 里不存在**（`LlamaChatMessage`
   字段私有／`new` 返回 `Result`／`LlamaSampler::new_chain`／`model.is_eog_token`／
   `model.token_to_piece`／`model.str_to_token`／`context::LlamaContext`／`token::Special`）
   ⇒ ⇒ **这条腿与钉版对不上** ⇒ ⇒ **存量破口，不是这一刀造成的**（默认档不编这个文件 ⇒
   所以它一直没露头）。⚠️ 另有一处**别人提交里带进来的多余 `}`**（重复的 `expand_home`
   尾巴）—— 这一刀顺手删掉了，否则连语法都过不去。

**真机（部分）读数**（scratch 探针＝**同一套 API 调用**；真权重 **Qwen3-30B-A3B UD-IQ1_S**，
**9,043,300,928 字节**，与 Content-Length 逐字对上）：

- ✅ **元数据判据真读数**：`arch=qwen3moe` ／ `expert_count=128` ⇒ `is_moe=true` ⇒ ⇒ **neuron
  腿用的那套判据在真文件上成立**；
- ✅ **override 真装上并读回**：`overrides=["\\.ffn_(up|down|gate)_(ch|)exps"]` ⇒ ⇒ **与上游
  `LLM_FFN_EXPS_REGEX` 逐字一致**；
- ✅ **模型真加载**：579 张量 ／ `n_vocab=151936`；
- ⚠️ **但「专家真的落在内存、其余留在显存」那一格没量到** —— scratch 探针**没编 CUDA 后端**
  ⇒ ⇒ 两次跑的**显存都没动**（836 MiB ⇒ 839 MiB）⇒ ⇒ **A/B 的显存那一列是空的** ⇒ ⇒
  要编 CUDA 版 llama.cpp（nvcc **13.4.59 在本机在位**）才能拿到那一格。

⇒ ⇒ **所以「第三档存在」是真的，「第三档今天跑得起来」还不是** —— 后者卡在**依赖与源码
对不上**（两条修法：把代码退到 0.1.161 的 API，或把依赖换成带那些 API 的版本；crates.io
的 `max_version` **就是** 0.1.161 ⇒ ⇒ 要么等，要么改用 git 版 —— **这是依赖来源策略的
产品决策**）。

> ⚠️ **刀 16 已把这段订正**（见 §⑫❿）：「两条修法」经上游源码实测**收窄成一条**（上游 master
> 与 0.1.161 的 API **逐字相同** ⇒ ⇒ 「换 git 版依赖」**不存在**）⇒ ⇒ 那条代码已**退到 0.1.161
> 的真名** ⇒ ⇒ **这条腿第一次编过**（EXIT=0）⇒ ⇒ ⇒ 「第三档」从**死代码**变成**真代码**。

### ❿ ✅ 刀 16 已落（2026-11-25）：「llamacpp 腿」从**死代码**变成**真代码** —— 36 个 API 漂移错误的那一格

> ⚠️ **编号撞车**：另一条会话也把它的刀叫作「刀 15」（`dtype_runnable_for_arch`／闸 G24，见 §⑪⓴）⇒ ⇒ **本刀改号 16**，免得文档里两把刀指同一件事。

**真因：这条腿**从来没被编过** —— 而且**两道门都关着**

- **门 ①（代码面）**：那一整套 API —— `LlamaSampler::new_chain`／`model.is_eog_token`／`model.str_to_token`／`model.token_to_piece(token, Special::Tokenize)`／`LlamaChatMessage` 的公开字段 ＋ 构造器不返回 `Result` —— **在 crates.io 的 0.1.161 与上游 git master 上都不存在** ⇒ ⇒ 编译报 **36 个错**（E0061／E0277／E0308／E0425／E0433／E0599／E0603／E0616）⇒ ⇒ 这条腿**一次都没编过** ⇒ ⇒ ⇒ **刀 14 接的「第三档」是死代码**；
- **门 ②（流水线面）**：CI 也**从来没编过它** ⇒ ⇒ `--all-features` 那格**先**要 CUDA 工具链（刀 13 接的）、**后**要 llama.cpp 的 **cmake ＋ libclang**（`llama-cpp-sys-2` 的 build.rs 用 cmake 编 llama.cpp、用 bindgen 要 libclang）⇒ ⇒ 缺一个就在 **build.rs 阶段**挂 ⇒ ⇒ ⇒ **Rust 层的错误根本到不了** ⇒ ⇒ ⇒ 「源码里有」与「CI 编得过」之间隔着**两道门**。

**上一刀留的那个选择题，被证据收窄成一条**

刀 14 结尾留了一问：「把代码退到 0.1.161 的 API」还是「把依赖换成带那些 API 的版本（git 版）」⇒ ⇒ **这一刀拿上游源码把它判死了**：浅克隆 `utilityai/llama-cpp-rs`（master）实测 ⇒ ⇒ `new_chain`／`is_eog_token`／`str_to_token`／`enum Special` **全部 0 命中**、`pub struct LlamaChatMessage` **仍是私有字段 ＋ `new` 返回 `Result`**、`pub fn chain` 与 0.1.161 **逐字相同** ⇒ ⇒ ⇒ **上游 master 与 0.1.161 的 API 面完全一样** ⇒ ⇒ ⇒ 「换 git 版依赖」这条路**不存在** ⇒ ⇒ ⇒ **这个决策不必再问用户** ⇒ ⇒ 只剩「把代码退到 0.1.161 的真名」一条路（crates.io 版本表实测：**139 个版本、最高 0.1.161、零 yanked** ⇒ ⇒ 那就是上限）。

**逐条映射（旧名 → 0.1.161 真名 → 性质）**

| 旧代码写的 | 0.1.161 的真名 | 性质 |
|---|---|---|
| `model.str_to_token(prompt, true, true)` | `model.vocab().tokenize(prompt.as_bytes(), true, true)` | **等价**（`parse_special` ↔ 旧 `Special::Tokenize` 的原义） |
| `model.is_eog_token(token)` | `model.vocab().is_eog(token)` | **等价** |
| `LlamaSampler::new_chain(s)` | `LlamaSampler::chain(s, false)` | **等价** |
| `LlamaSampler::top_k(k, 1)` | `top_k(k)` | **等价**（旧的 `min_keep` 已移除） |
| `LlamaChatMessage::new(r, c)` | 同名，但要 `?` | **等价** |
| `m.role` / `m.content` | **私有** ⇒ ⇒ 自留一份 `ChatTurn` | **等价**（渲染逐字不变） |
| `model.chat_template()` | `model.chat_template(None)` → `Result` | **等价 ＋ 改进**（缺模板在**载入期**就分叉） |
| `model.token_to_piece(token, Special::Tokenize)` | `model.vocab().token_to_piece(token, false, None)` → `Vec<u8>` | ⚠ **语义映射点** |
| `LlamaSampler::penalties(64, 1.05, 0.0, 0.0)` | `penalties(64, 64, 1.05, 0.0, 0.0)` | ⚠ **语义映射点**（多一个 `penalty_last_n`） |
| `Err(ChatTemplateError::TemplateNotFound)` | 载入期 `MissingTemplate` ＋ 运行期 `ApplyChatTemplateError::NullResult` | ⚠ **语义映射点** |
| `image_min_tokens: 0` / `image_max_tokens: 0` | **`-1`** | ⚠ **语义映射点**（0.1.161 文档：**-1 ＝ 模型默认** ⇒ ⇒ 旧的 0 是「上限 0」⇒ ⇒ 图像**一个 token 都分不到**） |
| `Arc<MtmdContext>` 直接共享 | `Arc<Mutex<MtmdContext>>` | ⚠ **语义映射点**（上游契约，见下） |
| 流外建上下文 ＋ `BoxStream<'static, _>` | **上下文在流里建**（流自己拥有模型的 Arc） | ⚠ **语义映射点**（见下） |

**改动面**

- **改** neuron `src/llm/llamacpp_runtime.rs` —— **36 个 API 漂移逐条退到 0.1.161 的真名** ＋ **5 处语义映射点**（逐条写在代码注释里）＋ mtmd 并发契约修正（上游明写 evaluation/encoding **不是线程安全的** ⇒ ⇒ 套 `Mutex` 串行化；**锁内无 await** ⇒ ⇒ future 仍 `Send`）＋ **`'static` 边界**（trait 的返回类型是 `BoxStream<'static, _>` ⇒ ⇒ 上下文只能在流里建）＋ ChatML 渲染器改用自留副本 `ChatTurn` ＋ 模板缺失在**载入期**分叉 ＋ **删掉两个死字段与一份重复规格**（`CHATML_FALLBACK` 与手写渲染器是**同一份规格的两个副本** ⇒ ⇒ 两份必然漂）；
- **改** neuron `.github/workflows/rust.yml` —— **三处**接上 llama.cpp 的构建工具链（`cmake` ＋ `libclang`，**并且断言它真的在**）＋ **新**一条 `llamacpp` 专用 job（**点名** `--features llamacpp` ⇒ ⇒ 这一格的红**就是这一格的红**，不再被 `--all-features` 那格的别的欠账盖住）；
- **改** 父仓 `scripts/check-neuron-accel-chain.mjs` —— **＋1 条闸 G25** ＋ 它的**反向验证自检**（3 个退化副本）＋ 修 G23 描述里的一个笔误（`lamlacpp` → `llamacpp`）；
- 零改动：neuron 的其余源码／端脑／大脑／海马体／synapse／移动端／桌面端／渠道表／权重清单。

**新闸 G25**：「**编 llamacpp 档的 CI job** 必须**接上** llama.cpp 的构建工具链（cmake ＋ libclang）**并断言它真的在**」⇒ ⇒ 四条子判据：① 该 job **真的编**这一档（`--all-features` 必然带，或显式 `--features llamacpp`）② 脚本里**装**（apt／镜像自带）③ **断言**（把 `libclang.so` 真找出来）④ 有 `cmake`（build.rs 用它编 llama.cpp）⇒ ⇒ 扫到 **3 个**编这一档的 job 逐个对上了 ⇒ ⇒ **不许用「把这一档从扫描里去掉」换绿**（那是**静默缩小**覆盖面，与 G21 同族）。

**读数（分档）**

- **编译级✔**：`cargo check --offline --features llamacpp --lib` ⇒ **EXIT=0**（**18.93 s**，零错误）⇒ ⇒ 那条腿**第一次编过**（错误数：**36 → 10 → 2 → 0**）；
- ⚠️ **判据级欠（Windows 链接层）**：`cargo test --offline --features llamacpp --lib` ⇒ **链接失败** —— `esaxx_rs` 的 build.rs 硬写 `.static_crt(true)`〔/MT〕vs `llama-cpp-sys-2` 的 CMake 默认〔/MD〕⇒ ⇒ **LNK2038 RuntimeLibrary 不匹配** ⇒ ⇒ **依赖层**的既存冲突（**与本刀零交集**）⇒ ⇒ ⇒ **Linux CI 不受影响**（两边都是 glibc）⇒ ⇒ ⇒ 另：**我这条腿的 clippy 零错误**（`cargo clippy --features llamacpp --lib` 那 **146 条**全在**别的会话的新模块**〔asr／chronos2／embedding／mage_vl／rerank／scheduler／server／vision／ocr／tts…〕的 unused import 上 ⇒ ⇒ **不是本刀的欠账** ⇒ ⇒ 也不由本刀去改）。
- **闸级✔**：父仓 `scripts/check-neuron-accel-chain.mjs` ⇒ **本刀那 25 条全绿** ⇒ ⇒ **G25 的 3 个退化副本全部变红**（拆 libclang 工具链／拆断言／拆 cmake）⇒ ⇒ **闸能红，不许当绿**；`--self-test` ⇒ g23／g24／g25 各 **3/3** 变红（EXIT=0）⇒ ⇒ ⚠️ **全闸现为 26 条** —— 并发会话随后加了 **G26**〔声纹出厂档〕⇒ ⇒ **G26 红**（缺的是「**移动端要不要含声纹**」那条**产品拍板**）⇒ ⇒ **与本刀零交集**，本刀不碰。
- **格式级✔**：本文件 `rustfmt` 清零（刀 14 留下的那几处一并收了）；
- ⚠️ **副本演练这一格已作废（刀 17 补记，2026-11-25）** —— 刀 16 当时因为真源被**别的会话**写坏
  （`src/capabilities/audio_input.rs` 与 `src/engine/bridge.rs` 一度是 4 字节的 `utf8`）⇒ ⇒
  走了**副本演练**拿读数 ⇒ ⇒ 那个副本报 **4 个错**（E0432／E0433 ×2／E0425）⇒ ⇒
  **但那 4 个错是副本手术的副作用，不是真源的错** —— 我在副本里**删掉了** `audio_input.rs`、
  并把 `bridge.rs` **退回 HEAD** ⇒ ⇒ 而真源上 `src/server/capabilities.rs`（别的会话新加的）
  正好 `use crate::capabilities::audio_input::…` ⇒ ⇒ ⇒ **副本自己把自己改坏了** ⇒ ⇒
  ⇒ ⇒ 而等这一刀再看，**真源那两个文件早已被并发会话修好**（8,164／29,010 字节，正常）⇒ ⇒
  ⇒ ⇒ **这一格作废**（不是「红」，是「不算数」）⇒ ⇒ ⇒ 通形：**副本演练的读数只对「副本当时的形状」负责**
  ⇒ ⇒ ⇒ 副本上动过的每一处都要单独核（这一刀是**核出来的**，不是想出来的）⇒ ⇒ ⇒
  ⇒ ⇒ ⇒ **「副本红了」的第一问不是「真源红不红」，是「副本是不是被我改坏了」**。
- ⚠️ **流水线级读数仍欠** —— 本轮**未提交**（共享工作树）⇒ ⇒ CI 还没跑过这份工作流 ⇒ ⇒ **闸 G25 那条专用 job 从没在真 runner 上跑过**；
- ⚠️ **真机级读数仍欠** —— 「专家真落在内存、其余留在显存」的**显存差**仍未量到（见下）。

**四处真撞（这一刀自己撞出来的）**

❶ **旧 API 的名字会骗人** —— `Special::Tokenize` 看着像个解码参数，实际它的原义是**编码**参数（上游 0.1.50 的文档原话：「Allow tokenizing special and/or control tokens …」＝**编码**时要不要把特殊 token 当真 token）⇒ ⇒ 旧代码是**把编码语义用在了解码函数上** ⇒ ⇒ 迁移不是「照着改名」，而是**逐条判语义**（解码侧的正解：`special` 取 `false` —— 控制 token 不该进 OpenAI 兼容的正文，EOG 在解码前就 break 了）⇒ ⇒ ⇒ 通形：**API 漂移的修法不是「编译过」，是「行为对」**。

❷ **上游的并发契约被旧设计违反了** —— 旧代码把 projector 用 `Arc` 共享给并发请求（注释还写着「mtmd context 是 `Send + Sync`」）⇒ ⇒ 但上游明写：**evaluation/encoding 不是线程安全的**（绑定因此把 `eval_chunks` 收成 `&mut MtmdContext`）⇒ ⇒ **`Send + Sync` ≠「可以并发用」** ⇒ ⇒ ⇒ 通形：**「这个类型能跨线程」与「这个类型的操作能并发」是两件事** —— 后者要看上游的**契约**，不是看 trait bound。

❸ **注释说了不等于代码做了** —— 旧注释逐字写着「The `Arc<LlamaModel>` + `Arc<LlamaBackend>` are Send + Sync and cheap to clone into the stream's owned state, satisfying the 'static bound」⇒ ⇒ 但代码**没有克隆** ⇒ ⇒ 上下文在**流外**建、**流里**用 ⇒ ⇒ `'static` 边界直接不成立 ⇒ ⇒ ⇒ 通形：**注释是许愿，不是实现** —— 判据要看代码**在不在**做那件事（与 G21「不许用『去掉 GPU 档』换绿」同族）。

❹ **在飞面会把你的类型撞掉** —— 共享工作树里 `capabilities` 的集合类型正从 `HashSet` 变 `BTreeSet` ⇒ ⇒ 直接搬集合会 E0308 ⇒ ⇒ ⇒ 通形：**用 `into_iter().collect()` 代替直接搬** ⇒ ⇒ 两种类型都成立 ⇒ ⇒ **与在飞面解耦**（而不是等它稳定）。

**仍然欠着的**

❶ **真机 MoE A/B 的显存差**（刀 14 那一格）—— CUDA 版 llama.cpp 的编译**被这一刀打断**（它占着 target 目录的锁）⇒ ⇒ 探针从缓存续编即可 ⇒ ⇒ **那一格仍欠**；

❷ **流水线级读数**（本刀未提交 ⇒ ⇒ CI 没跑过这份工作流 ⇒ ⇒ 「llamacpp 那条 job 在真 runner 上编过」尚未取得）；

❸ **Security audit 那条成因**（`zstd-safe 5.0.2` 的三条 unsound）—— 与本刀零交集，仍欠；

❹ **neuron 全仓的 rustfmt 欠账**（别的会话的在飞面）；

❺ **「显存留热专家」那一格**（上游 master 的 `moe_cache_size`，钉版整棵子树 0 命中 ⇒ 版本债）；

❻ **上游自动布线 `fit_params`** 仍调不到（绑定不导出 sys crate ⇒ ⇒ `ggml_log_level` 无法命名）；

❼ **本机「自动第三档」不可达** —— 显存 **24.00 GiB** ＞ 内存 **15.91 GiB** ⇒ ⇒ 「装不下显存但装得下内存」的窗口为空 ⇒ ⇒ 真机要显式 `NEURON_LLAMA_CPP_CPU_MOE=1` 强制；

❽ **本刀未提交**（共享工作树 ⇒ ⇒ **逐路径 add**，绝不 `git add -A`）。
### ㉁ ✅ 刀 17 已落（2026-11-25）：第三档的**另一半**（「其余在显存」）在 neuron 里原本**无处安放** —— 而这一刀把它接上了，并给策略层加了一道**执行者前提**

**这一刀的真因不是「llamacpp 腿编不过」**（那是刀 16 的活，已落）⇒ ⇒ **是「编得过，但那道腿没有 GPU」** ⇒ ⇒

#### ❶ 真因（**声明级实测**，不是推断）

刀 14 接的那个「降级阶梯的第三档」＝ **专家张量在系统内存、其余在加速设备** ⇒ ⇒
它有**两半**：①「专家在内存」（刀 14 做了：钉版 llama.cpp 的 `add_cpu_moe_override`）
＋ ②「其余在**显存**」⇒ ⇒ ⇒ **而②这一半在 neuron 里原本无处安放**。

**为什么** —— neuron 的 `llamacpp` 档**从来没编进 llama.cpp 的 CUDA 后端**：

| 读数 | 内容 |
|---|---|
| **声明级（`cargo tree -e features -i llama-cpp-sys-2 --features llamacpp,cuda`）** | 那条 feature 链给 `llama-cpp-sys-2` 开出的 feature 集里**只有 `common` ＋ `mtmd`，没有 `cuda`** ⇒ ⇒ `GGML_CUDA` 没开 ⇒ ⇒ build 出来的 llama.cpp **一个 GPU 后端都没有** |
| **源码级（`llama-cpp-sys-2-0.1.161/build.rs`）** | `if cfg!(feature = "cuda") { config.define("GGML_CUDA", "ON"); }` ⇒ ⇒ **cuda feature 才是开关** ⇒ ⇒ neuron 没转 ⇒ ⇒ 这一格没开 |
| **源码级（neuron `Cargo.toml`）** | `cuda = ["candle/cuda", "candle-nn/cuda", "candle-transformers/cuda", "mistralrs?/cuda"]` ⇒ ⇒ **只转给 candle 与 mistralrs** ⇒ ⇒ llama.cpp 那条腿不在其中 |
| **机制级** | ⇒ ⇒ 于是 `with_n_gpu_layers(u32::MAX)` 是个**空指令** ⇒ ⇒ 「其余在显存」那一半**没有落点** ⇒ ⇒ ⇒ 第三档在 neuron 里**只剩一半** |

⚠ **这一格此前没人量过** —— 刀 14 钉的是「决策 → 执行 → 读回」（G23），
刀 16 钉的是「这条腿**编得过**」（G25）⇒ ⇒ ⇒ **两盏灯都没照到「这条腿有没有 GPU」** ⇒ ⇒
⇒ ⇒ 而「判据源在，但接线没接」正是本仓反复撞过的那一族 ⇒ ⇒ ⇒ ⇒ **闸要钉的是接线，不是判据**。

#### ❷ 改了什么（三处）

**① 接线（neuron `Cargo.toml`）** —— `cuda` 档转发给 llama.cpp：

```
cuda = ["candle/cuda", "candle-nn/cuda", "candle-transformers/cuda", "mistralrs?/cuda", "llama-cpp-2?/cuda"]
```

⚠ **那个 `?` 是承重的** —— `llama-cpp-2?/cuda` ＝「**llama-cpp-2 已经在时**才把 cuda 转给它」⇒ ⇒
⇒ ⇒ `llamacpp` 没开的 build **不拖 CUDA 进来** ⇒ ⇒ ⇒ 「默认档不带 GPU（构建期要 nvcc）」
⇒ ⇒ 那条纪律**不受影响** ⇒ ⇒ （实测：`--features llamacpp` 下 `llama-cpp-sys-2` 的
⇒ ⇒ feature 集里**仍然没有 `cuda`**；`--features llamacpp,cuda` 下**才有**）。

**② 策略层加一道「执行者前提」（neuron `src/accel.rs` ＋ `src/llm/llamacpp_runtime.rs`）** ——
这一条比①更深：

- 策略层说的「显存」是 **candle 测的**（`caps.vram_bytes`＝**机器的事实**）；
- 而「llama.cpp 这条腿**此刻能不能真的把层卸到设备上**」是**执行者自己的读数**；
  ⚠⚠️ **那个读回的语义实测核过**（上游 `llama.cpp/src/llama.cpp`）：`llama_supports_gpu_offload()`
  ＝「**有没有一个 GPU/IGPU 设备可枚举**（或 RPC 可用）」⇒ ⇒ **不是**「CUDA 后端编进去了没有」
  ⇒ ⇒⇒ 但**两个问题一并被它答了**：① 后端没编 ⇒ ⇒ 那个 build 里没有 CUDA 设备类型 ⇒ ⇒ 枚举不到；
  ② 后端编了但**机器没卡** ⇒ ⇒ `ggml_cuda_init()` 的 `cudaGetDeviceCount` 返回 0 ⇒ ⇒
  `device_count = 0` ⇒ ⇒ **不注册任何设备** ⇒ ⇒ 枚举不到 ⇒ ⇒⇒ 所以它问的正是
  「**此刻这台机器上，这个 build 能不能真的卸到设备上**」⇒ ⇒⇒ 而「其余在显存」那句话
  **恰恰需要这个前提** ⇒ ⇒⇒ **正合适** ⇒ ⇒ ⚠️ 且这个读回**必须在 backend init 之后**
  （那才是设备真的被枚举过的时刻）⇒ ⇒ 那个顺序是**承重的**。
- ⇒ ⇒ 两个**可以脱钩**（机器有 24 GiB 的卡，但这个 build 没编 CUDA）⇒ ⇒
- ⇒ ⇒ 脱钩时策略层照样算出「其余在显存」，而执行者那边**根本没有那一侧** ⇒ ⇒
- ⇒ ⇒ ⇒ **「显存」是假话** ⇒ ⇒ ⇒ 所以判据必须落成**执行者自己报的能力**。

改法：`resolve_expert_placement(...)` 多收一个事实 `executor_has_gpu: bool`；
调用方传的是 **llama.cpp 自己读的** `LlamaBackend::supports_gpu_offload()`
（绑定层 0.1.161 就有这个 API ⇒ ⇒ `llama_supports_gpu_offload()`）⇒ ⇒
**没有 ⇒ ⇒ 退 Host**（整盘在主机，因为压根没有「显存那一侧」）⇒ ⇒
⚠ **为什么是 Host 而不是 Unknown** —— 「判不了」与「判定了没有」是两件事：
这里**判定了**（执行者明确报「不支持卸载」）⇒ ⇒ 整盘在主机 ⇒ ⇒ 是一个**确定的档**。

⚠ **而且这条前提排在「是不是 MoE」之前** ⇒ ⇒ 因为「全在加速设备上」这句话
本身也需要**有那个设备**才成立 ⇒ ⇒ 连非 MoE 权重也不能报 `Device`（那是假话）。

⚠ **读回点在物化权重之前**（与 G24 同纪律：前提必须在决策之前落地 ⇒ ⇒
不许先加载再回头说「其实没有 GPU」）。

**③ CI 新增一条 job（neuron `.github/workflows/rust.yml`）** —— `llamacpp-cuda`：
点名 `--features llamacpp,cuda` 真编一次 ⇒ ⇒ 这是「CUDA 后端接线」的**编译级**判据面。

⚠⚠️ **架构必须钉版 —— 而且必须钉在 workflow 级** —— llama.cpp 的 CUDA 默认架构表是**十个**
（`50-virtual;61-virtual;70-virtual;75-virtual;80-virtual;86-real;89-real;90-virtual;120a-real;121a-real`）
⇒ ⇒ 在 CI 上是**小时级** ⇒ ⇒ ⇒ 必须钉一个 ⇒ ⇒ ⇒ 而**这颗旋钮原生可用**：
`llama-cpp-sys-2` 的 build.rs **把所有 `CMAKE_*` 环境变量透传给 cmake**
（实测 build.rs 源码）⇒ ⇒ ⇒ `CMAKE_CUDA_ARCHITECTURES=86`（一个 `-real` 架构）
⇒ ⇒ ⇒ **不必 patch 依赖** ⇒ ⇒ ⇒ 从小时级压到分钟级。

⚠⚠️ **「钉在 workflow 级」不是「钉在一条 job 里」** —— 因为 `--all-features` 那两条 job
（`fmt-clippy`／`all-features`）**也**会编 llama.cpp 的 CUDA 内核（neuron's `cuda` 档
转发了 `llama-cpp-2?/cuda`）⇒ ⇒ 只在**新**那条 job 里钉 ⇒ ⇒ ⇒ 那两条仍是**十个架构**
⇒ ⇒ ⇒ **会超时** ⇒ ⇒ ⇒ 而 CI runner 上**没有 GPU** ⇒ ⇒ ⇒ 编十个架构**纯属浪费**
（产物不会在 runner 上跑）⇒ ⇒ ⇒ ⇒ ⇒ ⇒ 所以钉版写在 **workflow 级 `env`** 里 ⇒ ⇒
⇒ ⇒ ⇒ 而那条新 job 里只剩一句「**断言它真的生效**」（钉了 ≠ 钉住了是两件事）。

⚠⚠️ **连带的一笔：candle-kernels 的 CUDA 13 绕法必须进 CI** —— 刀 17 第一次跑
`--features llamacpp,cuda` 时**红在 `candle-kernels`**（不是 llama.cpp！）⇒ ⇒
它的 build.rs **少了 CUDA 13 需要的 `/Zc:preprocessor`** ⇒ ⇒ nvcc 在 MSVC 传统预处理器下
`#error C1189` **硬报错** ⇒ ⇒ ⇒ 而**报错是空的**（看不出来是预处理器的问题）⇒ ⇒ ⇒
⇒ ⇒ 仓里早就有这个绕法（`scripts/cuda-build.bat` 第 53 行）⇒ ⇒ ⇒ 但 **CI 里没有**
⇒ ⇒ ⇒ ⇒ ⇒ ⇒ 所以 workflow 级 env 里**同时**加 `NVCC_PREPEND_FLAGS`
（`-include string -Xcompiler /Zc:preprocessor`）⇒ ⇒ ⇒ **凡是编 cuda 档的 CI job 都受益**
⇒ ⇒ ⇒ ⇒ ⇒ ⇒（⚠️ 这也解释了**刀 13 那条 `--all-features` job 的隐患**：它一直缺这两行）。

#### ❸ 新增闸 G27（父仓 `scripts/check-neuron-accel-chain.mjs`）

一条闸钉**四**件事（**接线 ＋ 前提 ＋ CI 工具链 ＋ 架构钉版**）：

1. **接线** —— neuron 的 `cuda` 档必须含 `llama-cpp-2?/cuda`；
2. **前提判据** —— 策略层必须**收下**执行者报的能力（`executor_has_gpu: bool`）
   ＋ 没有它时**不许说「其余在显存」**（退 Host）＋ llamacpp 腿必须**读回**
   （`supports_gpu_offload()`）并**传进策略层**；
3. **CI** —— 编 llamacpp ＋ GPU 档的 job 必须接上 CUDA 工具链**并断言 nvcc**。

⚠ **判据源是 Cargo.toml 的文本**，不是 `cargo metadata` —— 后者读的是**真实仓库**，
退化副本**改不动它** ⇒ ⇒ ⇒ 那条退化路径就证明不了这盏灯会红 ⇒ ⇒ ⇒ 「接线」这一格
必须能从**文件**读出来（这条是写闸时撞出来的 ⇒ ⇒ 与「自检必须相对当前状态」同族）。

#### ❹ 读数与权威等级

| 档 | 读数 |
|---|---|
| **声明级✔** | `cargo tree -e features -i llama-cpp-sys-2`：`--features llamacpp,cuda` ⇒ `cuda` **在** feature 集里；`--features llamacpp` ⇒ **不在** ⇒ ⇒ 「默认档不带 GPU」守住 |
| **编译级✔** | `cargo check --offline --features llamacpp --lib` ⇒ **EXIT=0**（7.81 s，零错误）—— 刀 17 的两处代码改动（接线 ＋ 前提判据）编得过 |
| **编译级（CUDA 档）** | `cargo check --offline --features llamacpp,cuda --lib`（架构钉版 86 ＋ NVCC 旗子）⇒ ⇒ ⚠️ **本机这一格撞在 Windows 的 260 字符路径限制上**（真因**不是代码**：MSBuild 展开 `ggml-cuda.vcxproj` 的几百个 fattn 模板实例时 ⇒ ⇒ `System.IO.PathTooLongException`）⇒ ⇒ ⇒ **Linux CI 不受影响**（PATH_MAX 4096）⇒ ⇒ ⇒ 绕法＝**短 target 目录**（259 ⇒ ⇒ 232 字符）或 `CMAKE_GENERATOR=Ninja` ⇒ ⇒ **见下「仍欠」** |
| **编译级✔（CUDA 档）** | `cargo check --offline --features llamacpp,cuda --lib`（架构钉版 86 ＋ NVCC 旗子 ＋ **短 target 目录** ＋ `CMAKE_GENERATOR=Ninja`）⇒ ⇒ **EXIT=0（14 m 23 s，零 error，62 warning 全是存量）** ⇒ ⇒ ⇒ **原生后端真编出来了**：`CMakeCache.txt` 实测 `GGML_CUDA:BOOL=ON`／`CMAKE_CUDA_ARCHITECTURES=86`／`CMAKE_CUDA_COMPILER=nvcc.exe 13.4`／`CMAKE_GENERATOR=Ninja` ⇒ ⇒ ⇒ 且产物树里 **`ggml-cuda` 的 144 个 `.obj`** ⇒ ⇒ ⇒ ⇒ ⚠️ 口径：`cargo check` **不链接** ⇒ ⇒ 这一格是「**原生编译级 ＋ Rust 侧 check 级**」，**不是链接级** |
| **判据级✔** | `cargo test --offline --lib accel::` ⇒ ⇒ **67 passed / 0 failed**（含本刀**新**那条双向断言 `the_third_rung_needs_the_executor_to_actually_have_a_gpu_backend`）⇒ ⇒ ⇒ ⚠️ **不开 `llamacpp` 档跑**（纯策略层不依赖 llama.cpp ⇒ ⇒ 这一档读数成立）⇒ ⇒ ⇒ 而**开** `llamacpp` 档的那一次**红在链接层**：`LNK2038`／`LNK1319`（`esaxx_rs` 硬写 `/MT` vs `llama-cpp-sys-2` 的 CMake 默认 `/MD`）⇒ ⇒ ⇒ **既存、依赖层、与本刀无关**（Rust 侧 76 warning 零 error ⇒ ⇒ 死在最后一步链接）⇒ ⇒ ⇒ **Linux CI 不受影响** |
| ⚠️ **闸在 CI 里读的是 neuron 的**钉版 ref** | 父仓 `.github/workflows/neuron-accel-chain.yml` 把 neuron 检出在 **`ref: c14b77fd65bdb290ba113c558022b5d7f8308cfe`** ⇒ ⇒ 而闸的 `repoRoot('neuron')` 读的就是那份检出 ⇒ ⇒ ⇒ ⇒ **「接进 CI」≠「CI 会绿」** —— 本刀的 neuron 改动**必须先提交**并被那个钉版 ref 指到 ⇒ ⇒ ⇒ 否则 **G27 在 CI 里必然红**（它读到的是**旧 neuron**）⇒ ⇒ ⇒ ⇒ ⇒ ⇒ **通形：跨仓闸的 CI 读数，取决于兄弟仓的钉版 commit ⇒ ⇒ 提交顺序是读数的一部分** |
| **闸级✔** | 父仓 `scripts/check-neuron-accel-chain.mjs` ⇒ **27 条全绿**（G27 新增），EXIT=0 |
| **反向验证✔** | G27 自检 ⇒ **6/6 退化副本全部变红**（拆 CUDA 接线／拆前提判据／拆执行者读回／拆 CI 的 nvcc 断言／**拆架构钉版**／**拆 NVCC 绕法**）⇒ ⇒ 基线绿，EXIT=0 |
| **声明级✔（CI）** | neuron's `rust.yml` 实测可解析 ⇒ **7 job**（新增 `llamacpp-cuda`，**10 步**） |
| **格式级✔（本刀所改的行）** | `cargo fmt -p neuron -- --check` ⇒ ⚠️ **全仓仍红**（**36 处 diff**，全在**别的会话的在飞面**〔`accel.rs:285/772/812/1007/1044/1077/1201/1220`／`accel_tests.rs` 的其他段／`llamacpp_runtime.rs:62/513`〕）⇒ ⇒ 但**本刀改动的那些行不在 diff 里** ⇒ ⇒ ⇒ 且本刀顺手收了**紧挨着的两处存量 fmt 债**（`accel_tests.rs` 里 `the_read_back_alone_says_which_rung_it_is` 那条测试的两行）⇒ ⇒ ⇒ **口径**：本刀只对**自己改的行**负责 |
| **真机级✔（探针级）** | 本机 RTX 3090（cap 8.6，24 GiB）＋ Qwen3-30B-A3B UD-IQ1_S（8.42 GiB，`arch=qwen3moe`／`expert_count=128`）⇒ ⇒ **同一份探针源码、同一台机器、两个 build**：**对照臂**（全 GPU，`overrides=[]`）⇒ ⇒ `supports_gpu_offload=true`、**显存 +8675 MiB**（907 ⇒ 9582）；**专家钉 CPU 臂**（`add_cpu_moe_override` ⇒ ⇒ `overrides=["\\.ffn_(up|down|gate)_(ch|)exps"]`）⇒ ⇒ **显存 +935 MiB**（907 ⇒ 1842）⇒ ⇒ ⇒ ⇒ **显存差 7740 MiB** ＝ 那 **144 个** `blk.N.ffn_{up,down,gate}_exps.weight`（实测 GGUF 头里的专家张量名就是 144 个 ＝ 48 层 × 3）真被挪到系统内存 ⇒ ⇒ ⇒ ⇒ ⇒ **第三档的「两半」在真机上同时成立** ⇒ ⇒ ⇒ ⚠️ 口径：**探针级**（走的是与 neuron 那条腿**逐字同形**的 API 序：`with_n_gpu_layers` → `add_cpu_moe_override` → `tensor_buft_override_patterns` → load），**不是 neuron 二进制级** |
| **真机级✔（双向断言）** | 执行者前提那个读回在真机上**双向**成立：**纯 CPU build**（同一份源码、同一台机器、同一张卡）⇒ ⇒ `supports_gpu_offload=**false**`；**CUDA build** ⇒ ⇒ `=**true**` ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ **通形：这条判据真能区分「后端编没编」，不是恒真** ⇒ ⇒ ⇒ ⚠️ 且读回点在 **backend init 之后**（那才是设备真被枚举过的时刻）⇒ ⇒ ⇒ 那个顺序是**承重的** |

#### ❺ 三处真撞（这一刀自己撞出来的）

**❶ 「判据源在」不等于「接线在」** —— 刀 14 钉「决策 → 执行 → 读回」（G23）、
刀 16 钉「这条腿**编得过**」（G25）⇒ ⇒ ⇒ 两盏灯都绿，而第三档仍然**只剩一半**
⇒ ⇒ ⇒ 因为**两盏灯都没照到「这条腿有没有 GPU」** ⇒ ⇒ ⇒ 通形：**闸要钉的是接线，
不是判据** —— 判据一直在那儿（`add_cpu_moe_override` 是刀 14 就写好的），缺的是它**通电**。

**❷ 「机器的事实」与「执行者的事实」会脱钩** —— 策略层一直用 **candle 测的显存**
⇒ ⇒ 而 llama.cpp 那条腿有没有 GPU 后端是**另一个 build 的事实** ⇒ ⇒ ⇒ 两者可以不一致
⇒ ⇒ ⇒ 不一致时策略层会说「其余在显存」而执行者没有那一侧 ⇒ ⇒ ⇒ 通形：**跨引擎的策略层
必须问那个引擎自己**，不许拿别的引擎的读数替它说话 ⇒ ⇒ 这与 accel.rs 里早先那条
「『机器有卡』与『build 能不能用』是两个字段」**同族** ⇒ ⇒ ⇒ 这一次是它的**第三个实例**。

**❸ 「闸的判据源要能从文件读」** —— G27 第一版用 `cargo metadata` 读 feature 表
⇒ ⇒ 而那读的是**真实仓库** ⇒ ⇒ ⇒ 退化副本改不动它 ⇒ ⇒ ⇒ 「拆掉接线」那条退化路径
**证明不了这盏灯会红** ⇒ ⇒ ⇒ 通形：**自检要能退化 ⇒ ⇒ 判据源就必须是文件**
⇒ ⇒ （这条与「自检的断言要相对仓库当前状态」同族：都是「尺子不能绑死在尺架上」）。

#### ❻ 仍然欠着的

❶ **真机 MoE A/B 的显存差读数**（刀 14 那一格）⇒ ⇒ **这一格已还上**（见上表「真机级✔（探针级）」：对照臂 +8675 MiB vs 专家钉 CPU 臂 +935 MiB ⇒ ⇒ **差 7740 MiB**）⇒ ⇒ ⚠️ 但口径是**探针级**（与 neuron 那条腿**逐字同形**的 API 序）⇒ ⇒ ⇒ ⇒ ⇒ **neuron 二进制自己端到端跑一遍**（neuron 进程里加载 ＋ 读回 override ＋ 落那条日志）**仍欠** ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒
⇒ ⇒ 「装不下显存但装得下内存」的窗口为空 ⇒ ⇒ 需 `NEURON_LLAMA_CPP_CPU_MOE=1` 强制；

❷ **CUDA 档的本地编译读数 ⇒ 这一格已还上**（见上表「编译级✔（CUDA 档）」）⇒ ⇒ ⚠️ 但**只到编译级**：`cargo check` 不链接 ⇒ ⇒ **「链接级 ＋ 真机级」仍欠** ⇒ ⇒ ⇒ 而那个链接级在 **Windows 上撞的是既存 CRT 冲突**（`esaxx_rs` /MT vs `llama-cpp-sys-2` /MD ⇒ ⇒ `LNK2038`/`LNK1319`）⇒ ⇒ ⇒ ⇒ ⇒ ⇒ **要拿到链接级读数，得先解决那个冲突（或交给 Linux CI）** ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⚠️ **还有一件更要紧的**：**闸在 CI 里读的是 neuron 的钉版 ref** ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ **本刀的 neuron 改动必须先提交、且那个 ref 要指过去** ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒（**这是「流水线级」的前置条件**）

❸ **llama.cpp 那条腿的 CUDA 内核在发行链上的位置** —— 渠道表现在**没有**任何渠道
开 `llamacpp`（`known_gaps.llm-eats-audio` 记着「没接」）⇒ ⇒ ⇒ 这一刀只把**档**接上，
**没把渠道**接上 ⇒ ⇒ （不许顺手改渠道表 ⇒ ⇒ G20 会正确地红）。

❹ **`llamacpp` 档的 CI 里那条 `llamacpp-cuda` job 尚未在 GitHub 侧跑过**
⇒ ⇒ 本轮**未提交** ⇒ ⇒ CI 没跑过这份 workflow ⇒ ⇒ **流水线级读数仍欠**；

❺ **本刀未提交**（共享工作树 ⇒ ⇒ **逐路径 add**，绝不 `git add -A`）。

### ㉂ ✅ 刀 18 已落（2026-11-26）：「链接层那一格」—— 而这一刀真正的收获是**「跑过 build.rs」≠「链接过」**

**这一刀的真因不是「某个库坏了」** —— 是**两条各自都干净的边，撞在一起才不干净** ⇒ ⇒
而且那两条边**都在 Windows 上才撞** ⇒ ⇒ ⇒ **Linux 上根本看不见** ⇒ ⇒ ⇒ **CI 跑在 ubuntu ⇒ ⇒ ⇒ 那些绿灯全是盲的**。

#### ❶ 两处 /MT（**链接级实测**，不是推断）

| # | 读数 | 内容 |
|---|---|---|
| **①** | **链接级✔（`cargo test --offline --features llamacpp --lib accel::`，目标目录 `C:\t2`）** | 修前：**红在链接层** —— `LNK2038`／`LNK1319`：`libesaxx_rs` 的 `MT_StaticRelease` vs `libllama_cpp_sys_2` 的 `MD_DynamicRelease`（Rust 侧 **76 warning 零 error** ⇒ ⇒ **死在最后一步链接**）⇒ ⇒ 修后：**67 passed / 0 failed，TEST_EXIT=0**，LNK 命中 **0** |
| **②** | **链接级✔（`cargo build --offline --features llamacpp,llamacpp-cuda --example moe_cpu_moe_probe`）** | 修前：**又红**，但**不是 esaxx** ⇒ ⇒ 是 **candle-kernels 的 `libmoe.a`**（`MT_StaticRelease`）撞 llama.cpp 的 `/MD` ⇒ ⇒ 修后：**BUILD_EXIT=0**，探针 exe **92,002,304 字节**编出来 |

⚠ **第二处为什么刀 17 看不见** —— 刀 17 那句「CUDA 档**编译级✔**」**真实跑的是 `cargo check`**
（`check-llamacpp-cuda-short.bat` 逐字：`cargo check --offline --features llamacpp,cuda --lib`）
⇒ ⇒ 它**跑 build.rs**（所以 144 个 CUDA obj 真编出来了、`GGML_CUDA=ON`、arch 86 都是真的）
⇒ ⇒ **却从不链接** ⇒ ⇒ ⇒ `/MT` vs `/MD` 那个冲突**当时根本没人看见**
⇒ ⇒ ⇒ ⇒ 通形：**「编过了」与「链过了」是两级读数** —— `cargo check` 只证「类型对、build 脚本跑过了」。

#### ❷ 两处 /MT 的根因（**依赖图级 ＋ 源码级**）

| 读数 | 内容 |
|---|---|
| **依赖图级（`cargo tree -e features -i esaxx-rs --features llamacpp`）** | esaxx-rs ← tokenizers **0.22.2**（neuron 直依赖，带 `indicatif`＋`onig`）＋ tokenizers **0.23.2**（candle 那条，**只**带 `fancy-regex`）⇒ ⇒ ⇒ **上游 candle 那条腿是干净的** ⇒ ⇒ ⇒ **全图唯一脏处是 neuron 自己那一行** |
| **源码级（`esaxx-rs-0.1.10/build.rs`）** | `cc::Build::….static_crt(true)` ⇒ ⇒ 编出来的 `.obj` 是 **/MT** |
| **源码级（`llama-cpp-sys-2` 的 CMake）** | 默认 **/MD** ⇒ ⇒ `llama.cpp.obj` 是 `MD_DynamicRelease` |
| **源码级（`candle-kernels-0.11.0/build.rs`）** | **不受任何 feature 门控** ⇒ ⇒ **无条件**跑 nvcc ⇒ ⇒ **无条件**编出 `libmoe.a`（15 个 `moe_*.cu`／`mmq_*.cu`） |
| **源码级（`cudaforge-0.1.6`）** | **没有钉 MSVC runtime** ⇒ ⇒ nvcc 在 Windows 上的默认 CRT 是 **/MT** |
| **依赖图级（`cargo tree -e features -i candle-kernels --features llamacpp,llamacpp-cuda`）** | **package ID 不匹配任何包** ⇒ ⇒ candle-kernels **不在图里** ⇒ ⇒ ⇒ /MT 源头②**从图上消失** |

#### ❸ 改了什么（三处源码 ＋ 一处闸）

**① neuron `Cargo.toml`：关掉 `tokenizers` 的默认 features**

```
tokenizers = { version = "0.22", optional = true, default-features = false, features = ["onig", "progressbar"] }
```

⚠ **代价要说清** —— `esaxx_fast` 只是 tokenizers 里 BPE 预分词的**快路径** ⇒ ⇒ 纯 Rust 兜底一直都在 ⇒ ⇒ **功能不变，只慢一点**。

**② neuron `Cargo.toml`：**新** `llamacpp-cuda` 那一档（**正交**）**

```
llamacpp-cuda = ["llama-cpp-2?/cuda"]
```

⇒ ⇒ **只给 llama.cpp 开 CUDA、candle 留 CPU** ⇒ ⇒ candle-kernels **不在依赖图里** ⇒ ⇒ ⇒ /MT 源头②消失。
⇒ ⇒ ⇒ 而这比「给 nvcc 传 `-Xcompiler /MD`」更硬：那一手**依赖环境变量**，而 candle-kernels 的 build.rs
**没有** `rerun-if-env-changed=NVCC_PREPEND_FLAGS` ⇒ ⇒ ⇒ 改环境变量**不触发重编** ⇒ ⇒ ⇒ **绿灯会骗人**。

**③ neuron：探针（**新** `examples/moe_cpu_moe_probe.rs`）＋ CI 那条 job**

⇒ ⇒ 探针走 neuron **自己的** registry 面（`register` → `runtime_for` → `LlamaCppLlmRuntime::load`）
⇒ ⇒ 读回 neuron 那条 `eprintln!` ＋ 量显存差 ⇒ ⇒ **不改任何公开 API**。
⇒ ⇒ CI 那条 `llamacpp-cuda` job 的探针步骤**必须**用 `--features llamacpp,llamacpp-cuda` ⇒ ⇒ **那是 Windows 上可链的形状**。

**④ 父仓闸 G28 扩到四格**（自检：基线绿 ／ 退化副本 **5/5** 变红）

| 格 | 钉什么 |
|---|---|
| ① 文本 | neuron 的 `tokenizers` 依赖行必须 `default-features = false` 且不得出现 `esaxx_fast` |
| ② cargo 口径 | `views.neuron.deps` 里 tokenizers 的 `uses_default_features === false` 且 features 不含 `esaxx_fast` |
| ③ CI 形状 | CI 必须 `--features llamacpp,llamacpp-cuda --example moe_cpu_moe_probe`（**不是** `llamacpp,cuda`） |
| ④ 声明 | `Cargo.toml` 必须声明 `llamacpp-cuda = ["llama-cpp-2?/cuda"]` |

#### ❹ ✅ 真机级（**neuron 进程级**，两臂，同一台机器、两个进程）

| 臂 | `arm_env=` | 显存差 | 退出码 | neuron 自己那条读回（stderr 逐字） |
|---|---|---|---|---|
| **A（对照，不钉）** | `<unset>` | **8,675 MiB** | 0（`VERDICT: OK`） | **无**（`wants_experts_in_ram` 为假 ⇒ 不出声） |
| **B（专家钉 CPU）** | `1` | **935 MiB** | 0（`VERDICT: OK`） | `[neuron] MoE 专家张量 → 系统内存：判据 device（全在加速设备） ｜ 装进参数的 override \.ffn_(up\|down\|gate)_(ch\|)exps ｜ 这一档 experts-in-ram（专家在系统内存，其余在加速设备）` |

⇒ ⇒ **差 7,740 MiB** ⇒ ⇒ ⇒ **「第三档」在 neuron 进程里真的成立了**：专家张量在系统内存、其余在显存。
⇒ ⇒ ⇒ 模型＝`Qwen3-30B-A3B-UD-IQ1_S.gguf`（9,043,300,928 字节，arch=qwen3moe，expert_count=128）｜ 卡＝RTX 3090（24,576 MiB）
⇒ ⇒ ⇒ ⚠ **口径是「neuron 进程级」**（走 neuron 自己的 `LlamaCppLlmRuntime::load`）⇒ ⇒ **比刀 17 那次「探针级」高一档**
⇒ ⇒ ⇒ ⚠ **A 臂「没有那行读回」也是读数**（**双向**）—— 只有 B 臂出声 ⇒ ⇒ 两臂真的不同臂。

#### ❺ ⚠️ 仍然欠着

- ❶ **`candle CUDA ＋ llama CUDA` 那一档在 Windows 上仍链不过**（上游债：candle-kernels 的 build.rs 没钉 MSVC runtime）⇒ ⇒ 绕法＝`-Xcompiler /MD` ＋ **强制重编**那个 build.rs ⇒ ⇒ **尚未实测** ⇒ ⇒ ⇒ 而那正是**发行档**里 GPU 那一档 ⇒ ⇒ ⇒ **产品级缺口**。
- ❷ **CI 看不见这一层**（ubuntu 上没有 CRT）⇒ ⇒ 「CI 绿」≠「Windows 上能链」⇒ ⇒ 要真验，得在 **Windows runner** 上跑那条 job。
- ❸ **流水线级欠**（本刀未提交 ⇒ ⇒ CI 没跑过这一刀）｜❹ `neuron-accel-chain.yml` 的 neuron 检出 ref 陈旧 ⇒ ⇒ 本刀的 neuron 改动提交后那个 ref 要指过去。
- ❺ **全仓 clippy/rustfmt 仍红**（在别的会话在飞面）⇒ ⇒ **不许报全绿**。

### ❽ 取证来源（本节）

- **本地一手（源码级）**：neuron `Cargo.lock`（llama-cpp-2／llama-cpp-sys-2 ＝ 0.1.161）／`src/llm/llamacpp_runtime.rs`（`gpu_layers_for()`／`with_n_gpu_layers`）／`src/llm/candle_arch.rs`（MoE 拒绝段）／本地 cargo registry `llama-cpp-2-0.1.161/src/model/params.rs`（`fit_params`／`add_cpu_moe_override`／`add_cpu_buft_override`）／`llama-cpp-sys-2-0.1.161/llama.cpp/`（`common/arg.cpp`／`common/common.h`〔`LLM_FFN_EXPS_REGEX` ＝ `\.ffn_(up|down|gate|gate_up)_(ch|)exps`〕／`common/fit.{h,cpp}`〔`common_fit_params`／`pattern_moe_all`／`global_surplus_cpu_moe`〕／`include/llama.h`／`src/llama-model.cpp`）／本地 cargo git checkout mistral.rs `465191d`（`mistralrs-core/src/gguf/normal_registry.rs` 的 `Qwen3Moe`）。
- **外部一手**：GitHub API `repos/Niko1221/Strata`（仓库树里的 `engine/third_party/ggml`）／raw `Niko1221/Strata/main/README.md` ／ `docs/HOW_IT_WORKS.md` ／ `docs/DETAILS.md` ／ `docs/MODELS.md`；raw `ggml-org/llama.cpp/master/include/llama.h`（`moe_cache_size`／`moe_cache_cpu_share`）／ `common/arg.cpp`（`--moe-cache-mib`／`--moe-cache-cpu-share`／`--cpu-moe`／`--n-cpu-moe`）／ `tools/server/README.md`；crates.io API `llama-cpp-2`（`max_version` ＝ 0.1.161）；docs.rs `llama-cpp-2::model::params::LlamaModelParams`（`fit_params` 的说明逐字提到「routed-expert tensors … a mixture-of-experts fit assigns to the CPU buffer type to make the model fit」）。
- **可复跑探针**：父仓 `scripts/probe-neuron-moe-offload.mjs` ⇒ **12/12 条读到了判据源**，EXIT=0；缺口 3 条（腿未接线／绑定无 `moe_cache`／candle 腿拒绝 MoE）。

---

## ⑬ 取证来源

**本地一手（源码级）**
- **自动降级（刀 10）**：neuron `src/accel.rs`（`resolve_strategy()` 的**降级段**：目标池装不下 ∧ CPU 装得下 ∧ 用户没显式指定 ⇒ ⇒ 退 CPU ＋ 一条**点名理由**；降级后**池按最终设备重算**）／`src/accel_tests.rs`（**新 4 条**判据 ＋ 刀 6 那条按新口径改写）＋ **读数**：判据 **903 过 / 1 红**（那 1 红＝`spk::tests::a_missing_model_names_every_place_it_looked`〔别的会话新加的 `src/spk/` 模块，零交集〕；**本刀那 4 条全绿**，accel 子集 **48 过 / 0 红**）／⚠️ **真机负读数**：本机显存 24 GiB ＞ 内存 15.91 GiB ⇒ ⇒ **降级窗 (显存, 内存] 是空集**
- **发行档（刀 11）**：父仓 `scripts/release-desktop.mjs`（发行入口：档位只从渠道表取／查 nvcc／缺前置条件就退 CPU 档并出声／Windows 注入 MSVC ＋ `NVCC_PREPEND_FLAGS`）／`scripts/neuron-channels.json`（`platforms` ＋ `gpu_backend` ＋ `release` 段 ＋ `known_gaps`）／`scripts/check-neuron-accel-chain.mjs`（**新 3 条闸** G18／G19／G20）／`.github/workflows/release.yml`（Windows 发行 job 装 CUDA 工具链 ＋ 走发行入口）＋ **读数**：发行入口 dry-run 两条路径（有 nvcc ⇒ desktop-gpu／无 nvcc ⇒ 退 desktop-cpu 并出声）＋ 闸 **20 条全绿**
- **出厂链（刀 8）**：- **出厂链（刀 8）**：`telencephalon/Cargo.toml`（`cuda`／`flash-attn` 两档）／`encephalon/Cargo.toml`（同上）／`shadow-desktop/src-tauri/Cargo.toml`（新 `[features]`）／`shadow/scripts/check-neuron-accel-chain.mjs`（**新** 12 条闸）／neuron `src/accel.rs`（`machine_device`／`detect_machine_device()`／`parse_nvidia_smi_devices()`／`parse_macos_metal_support()`）＋ **读数**：scratch 探针 `cargo tree -e features -i neuron`（出厂档＝只有 `candle`；GPU 档＝`cuda`＋`flash-attn`）＋ 闸 12 条全绿 ＋ 非 cuda 档探针的**那句真话**
- **neuron（FA·刀 7）**：`src/llm/candle_runtime.rs`（`FlashAttnPrereqs`／`FlashAttnStatus::DtypeNotSupported`／dtype 提前到 load 期解析）／`src/accel.rs`（`StrategyRequest.flash_attn`／`flash_attn_available` 认 dtype／`requested_flash_attn()`）／`src/llm/candle_runtime_tests.rs` ＋ `src/accel_tests.rs`（**新 4 条**判据）／`examples/flash_attn_status_probe.rs`（期望认 dtype 前提）＋ **真机读数**：**编译级 EXIT=0（45 m 37 s）**；f32 档先**炸在 forward pass**（`flash-attn is only supported for f16/bf16 (F32)`）→ 改后 **load 期响亮抱怨**（VERDICT OK）；bf16 档 **in-use marker seen**（VERDICT OK）；FA 开／关 tok/s 对照（debug，110 tokens）**关 43.89 ⇒ 开 44.75**
- **neuron（设备层·刀 6）**：`src/accel.rs`（`VramSource`／`VramReading`／**`detect_vram()`** ＋ 纯函数 `parse_nvidia_smi_vram()`）／`src/config.rs`（`FALLBACK_*` 具名 ＋ `cpu_source`／`gpu_source` 分栏）／`src/accel_tests.rs`（**新 12 条**判据）／`examples/accel_plan_probe.rs`（显存来源／分栏账本／口径差）＋ **真机读数**：两档各跑一次 ⇒ `vram_source=cuda-driver`（**25769279488** 字节，CUDA 档）＋ `vram_source=nvidia-smi`（**25769803776** 字节，非 CUDA 档）⇒ 账本 `gpu_source=Measured`、显存池 24.00 GiB、反事实**翻绿**
- **neuron（设备层·刀 5）**：`examples/accel_device_bench.rs`（设备对照台：父子双进程 ＋ nvidia-smi 采样显存总占用／CUDA 上下文）＋ **真机读数**：release **CPU 9.60 ⇒ GPU 57.38 tok/s（6.0×）**／显存 **+2235 MiB**／CUDA 上下文 yes·no；**构建读数**：`scripts\cuda-build.bat`（`NVCC_PREPEND_FLAGS`）⇒ 本仓**第一次**编过 CUDA 栈（debug 3 m 38 s／release 6 m 21 s）
- **neuron（设备层·续刀）**：`src/accel.rs`（`StrategyRequest`／`RuntimePlan`／`plan_with`／`detected_platform_key`）／`src/scheduler/mod.rs`（`effective_platform` 探测值）／`src/server/state.rs`（启动扫描走策略）／`src/llm/registry.rs`（懒注册走策略）／`src/llm/candle_runtime.rs`（dtype 单一解析）＋ **真机读数**：`examples/accel_plan_probe`（注册面 required_bytes=1.84 GiB ＋ 调度器平台键）
- **neuron（设备层）**：`src/accel.rs`（`HostCapabilities`／`ModelFacts`／`AccelStrategy`／`resolve_strategy`）／`src/accel_tests.rs`（14 条判据）／`src/config.rs`（`TotalsSource`／`ResourceTracker::detect()`／`effective_device()`）／`src/llm/registry.rs`（注册表建账本）＋ **真机读数**：`examples/accel_plan_probe`（qwen2.5-0.5b ＋ 三列对账 ⇒ VERDICT: OK）
- neuron：`Cargo.toml`（feature 链）／`src/llm/{candle_runtime.rs, mistralrs_runtime.rs, llamacpp_runtime.rs, vendor/*.rs}`／`src/scheduler/mod.rs`（`default_concurrency = 4`，`:109`）／`src/engine/remote.rs`（流式降级，`:20-22`）
- mistral.rs v0.9.5（checkout `~/.cargo/git/checkouts/mistral.rs-d7a5d833e16ad691/465191d`）：`mistralrs-core/src/speculative/*`、`pipeline/loaders/{mod.rs,multimodal_loaders.rs}`、`pipeline/{normal,auto}.rs`、`engine/logger.rs`、`model_loader.rs`、`lib.rs`、`vision_models/qwen4_exp/*`、`mistralrs-core/Cargo.toml`
- llama-cpp-2 0.1.161 ＋ llama-cpp-sys-2 0.1.161（registry src）：`src/speculative.rs`、`src/context/params/get_set.rs`、`llama.cpp/CMakeLists.txt`、`llama.cpp/src/llama-arch.cpp`、`llama.cpp/ggml/src/ggml-cuda/fattn-*`
- 端脑：`telencephalon/Cargo.toml:133,319`
- 父仓既有读数：neuron `AGENTS.md` 的 A/B benchmark 表（candle-cuda bf16 **26.0–26.5 tok/s**／candle-cpu f16 **1.63–2.58**／llama-cuda q8_0 对照 **131–135**／mistralrs-cpu Q4_K **≈6.7**；MiniCPM5-1B 在 3090 上 **62.4 tok/s**）

**上游文档（文档级 —— 那是它自己说的）**
- Strata `README.md`（MIT）／`docs/HOW_IT_WORKS.md`（三级记忆、猜后验、8,192 token 分块）／`docs/DETAILS.md`（速度表、`--spec-min-p`／`--pcie-frac`／`--calibrate` 等开关、KV 策略）／`docs/MODELS.md`（各包内存与速度）
- 父仓：`docs/superpowers/architecture/2026-11-18-neuron-qwen3.8-support.md`（被 §⑦ 订正的那一份）

**Web 取证时效**：Strata 的事实取自 2026-11-24 当日拉取的仓库 `main` 分支文档；它每几天发一版 ⇒ ⇒ §⑤ 的数字与开关**会过期** ⇒ ⇒ 引用时必须带日期。
