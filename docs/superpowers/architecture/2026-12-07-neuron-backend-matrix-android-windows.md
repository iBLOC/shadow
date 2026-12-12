# neuron 后端矩阵 —— Android 基准机 ＋ Windows 开发机

> 日期：2026-12-07 · 状态：**矩阵与入口已就绪；长跑排期由用户定**
> 关联文档：`benchmark/docs/neuron-android-backend-audit.md`（现状审计与收口）、`benchmark/docs/neuron-android-matrix.md`（生成出来的全量清单）

## 0. 口径（三条不变量）

1. **后端＝neuron 自己暴露出来的后端**（源码里的 `engine_impl`）。
   宿主工程（shadow-mobile 的 Android 侧、bench-helper-apk）**不许**自己拼 MNN / LiteRT
   那样的后端 —— 归口闸 `scripts/check-neuron-ownership.mjs` 的 N19 钉住这条。
2. **加速开关＝neuron 自己的环境开关**（`NEURON_DEVICE` / `NEURON_LLM_DTYPE` /
   `NEURON_MISTRALRS_ISQ` / `NEURON_USE_FLASH_ATTN`）。
   宿主**不许**直接调 QNN / SNPE 库来「造出」一个加速对照组。
3. **GPU 不是一个跨平台的一个档**（渠道表 discipline 原话）⇒ ⇒ Windows 的 CUDA 结果与
   Android 的 QNN 结果**按 platform + gpu_backend 分列**，**不得**并成同一个「GPU 档」。

跨平台并排比较的前提（缺一条就不许并列）：**同一个模型、同一份权重、同一套提示词与生成
参数、同一套测量口径（预热次数 / 重复次数 / 生成 token 数）、同一套打分与正确性判定**。

## 1. 平台 × 渠道（档）＝ 后端轴

| 平台 | 渠道（档） | 宿主 | neuron feature | gpu_backend | 矩阵格数 |
|---|---|---|---|---|---|
| android | `mobile-android` | APK（`libencephalon.so` 内嵌 neuron） | candle / speaker-embedding / voxcpm / **mnn** / **llamacpp** | —（无 GPU 档） | 166 |
| windows | `desktop-cpu` | shadow-desktop.exe（内嵌大脑） | candle / face-embedding / speaker-embedding / voxcpm | — | 143 |
| windows | `desktop-gpu` | shadow-desktop.exe（内嵌大脑，带 CUDA FA2） | ＋ cuda / flash-attn | cuda | 187 |

**2026-12-07 起，`mobile-android` 多带了两档**（`mnn` ＋ `llamacpp`）：App 侧那一跳 =
`telencephalon` 的 `mnn`／`llamacpp` 转发 feature ＋ `encephalon` 的同名转发 feature，
并被 `mobile-base` profile **蕴含**（发行脚本只传 `mobile-memory` ⇒ ⇒ 档位不在 profile 里
＝ 那条腿**根本没编** ⇒ ⇒ 「出厂档」在产物上不成立）。

⚠️ `mnn-vulkan` **不进产品渠道**（仍是 bench 侧那一档），三条理由：① MNN 的 Vulkan／OpenCL／NPU
三档在 Z Fold 5 上**都回落 CPU** ⇒ ⇒ 那条加速路径**没有一格真跑在 GPU 上的读数**；② Vulkan 那一档
要求 NDK API 24（libvulkan 桩库）⇒ ⇒ 会抬高整个 App 的 minSdk（产品级决定）；③ 体积。
⇒ ⇒ manifest 里**不加** `mnn-vulkan` 转发 feature（防止误开）。

来源：`scripts/neuron-channels.json`（渠道表，唯一真相）＋
`scripts/neuron-bundled-models.json`（内置权重清单，闸 G17 对账）。

**每个渠道支持哪些模型**：由「模型自己的 `engine_impl` 需要哪些 feature」∩
「渠道带哪些 feature」决定 —— 完整逐行清单见生成的矩阵文件
`benchmark/suites/neuron-android-matrix.json`（每格带 `status` ＋
`status_reason` ＋ 出处）。

## 2. 加速开关怎么对外暴露、怎么用

| 开关 | 环境变量 | 取值 | 出处 | Windows | Android |
|---|---|---|---|---|---|
| 设备 | `NEURON_DEVICE` | cpu / cuda(nvidia) / vulkan / apple | `neuron/src/config.rs` | ✅ cpu、**cuda**（desktop-gpu 档） | ✅ cpu、**vulkan**（Adreno 740，但今天没有带 Vulkan 的后端编进移动端渠道） |
| 权重 dtype | `NEURON_LLM_DTYPE` | f32 / f16 / bf16 | `neuron/src/accel.rs` | ✅ | ✅（内存/速度取舍） |
| 量化 | `NEURON_MISTRALRS_ISQ` | none / q4_0 / q8_0 | `neuron/src/accel.rs` | ✅（需 mistralrs 档） | ❌ 移动端渠道无 mistralrs |
| FlashAttention-2 | `NEURON_USE_FLASH_ATTN` | 开/关 | `neuron/src/accel.rs` | ✅（CUDA-only） | ❌ 不可用 |
| **QNN / HTP（NPU）** | —— | —— | —— | ❌ 无 | ❌ **neuron 侧没有这个开关** |
| **MNN 那一族（预留位）** | `NEURON_MNN_DEVICE` | cpu / opencl / vulkan / npu | `neuron/src/accel.rs`（`requested_mnn_device`） | ❌ 不适用 | ✅ **旋钮已登记、可钉、可读回**（运行时未接线 ⇒ 见 §4.2） |

### 2.1 「QNN 那一格」在 neuron 口径下的正确写法

- **neuron 侧缺**：没有任何后端接 QNN/HTP ⇒ 没有开关可拧。落点是
  `neuron/src/vision/ort_runtime.rs`（ORT 会话面：QNN EP / NNAPI EP / Vulkan EP）——
  ORT 的 EP 入口是现成的，缺的是 neuron 把 EP 选择暴露出来。
- **设备侧也缺**：基准机（SM8550 / V73）上 `/dev/adsprpc-smd` 权限位
  `crw-rw-r--`（owner 才可写）⇒ 普通 app 与 shell 域都开不了 DSP 节点 ⇒
  QNN transport 失败（4000 → deviceCreate 14001）⇒ 随后 segfault。证据：
  `bench-tools/android-bench-results/REPORT.md` 第四节（双机实测）。
- ⇒ 矩阵里这一列写**「未测到 ＋ 上面两条原因」**，**不许**用宿主直调 QNN/SNPE 的方式
  「测出」一个加速数字。

## 3. 强制指定后端（**测试用途**的固定入口）

neuron 的**生产路径**本来就按能力槽选后端：`NEURON_LLM_RUNTIME` /
`NEURON_ASR_RUNTIME` / `NEURON_TTS_RUNTIME` / `NEURON_RERANK_RUNTIME` /
`NEURON_EMBEDDING_RUNTIME` / `NEURON_VISION_RUNTIME`
（落在 `neuron/src/server/state.rs` 的能力分派段）。

**测试入口**（明确标注为测试用途）：

| 入口 | 形态 | 用途 | 怎么用 |
|---|---|---|---|
| `NEURON_TEST_BACKEND` | `llm=candle,asr=tract` | 把某个能力槽**钉死**在某个后端，覆盖自动调度 | 起 neuron 时带上；benchmark 每格起一个实例时用它 |
| `NEURON_TEST_ACCEL` | `device=vulkan,dtype=bf16,isq=q4_0` | 把加速开关**钉死** | 同上 |
| `GET /v1/test/pin` | 读回 | 确认「钉住」真的生效了（**不许**只信自己写的标签） | benchmark 每格开始时读一次，并对照 `/v1/models` 里那枚模型的 `engine_impl` |

**为什么要它**：neuron 的正常路径是**自动调度**（按权重格式/能力挑腿）⇒ ⇒ 不钉死，
「同一枚模型 × 每个后端」这组组合根本跑不出来（自动调度只会挑一条腿）。
**这是给 neuron 增加测试入口，不是改它的调度策略。**

**落点（已在 neuron 仓落地，`cargo check --lib --features candle` 绿）**：

| 东西 | 落在哪 | 说明 |
|---|---|---|
| `NEURON_TEST_BACKEND` / `NEURON_TEST_ACCEL` 解析 | `neuron/src/config.rs`（`test_backend_pin` / `test_accel_pin` / `parse_pin`） | 格式 `槽=值,槽=值`；键大小写不敏感 |
| device 档的 pin 优先 | `neuron/src/config.rs`（`apply_device_env`） | pin 的 device **压过** `NEURON_DEVICE` |
| dtype / ISQ / FA 的 pin 优先 | `neuron/src/accel.rs`（`requested_dtype` / `requested_mistralrs_isq_bits` / `requested_flash_attn`） | 三处都是 pin **压过**生产开关 |
| 后端槽的 pin 优先 | `neuron/src/server/state.rs`（LLM 分派段） | pin **压过** `NEURON_LLM_RUNTIME`，并打 `[neuron] TEST PIN active` 日志 |
| 读回面 | `neuron/src/server/handlers.rs`（`test_pin`）＋ `neuron/src/server/mod.rs`（路由 `GET /v1/test/pin`） | 回 `backend_pins` / `accel_pins` / `effective`（生效值）/ `env`（原始字符串） |

⚠️ **pin 必须压过生产开关**（这一条是踩出来的）：第一版写成
`NEURON_LLM_RUNTIME.or_else(|| pin)` ⇒ ⇒ 生产开关反过来压住 pin ⇒ ⇒ benchmark
「钉住的那一格」根本没被钉住 ⇒ ⇒ 读数不是那一格的后端读数。

### 3.1 这一刀落在**两个**仓里（neuron 仓的改动**不随 shadow 合并走**）

⚠️ **必须先说清楚的一件事**：本 benchmark 的改动**一半在 shadow 工作树、一半在 neuron 仓**
⇒ ⇒ **合并 shadow 不会带上 neuron 的改动** ⇒ ⇒ 接手的人只合 shadow 就以为完事了 ⇒ ⇒ 矩阵里的
pin 读回面与 MNN 后端位都不存在。

| 项 | 值 |
|---|---|
| neuron 仓绝对路径 | `C:\Projects\iBLOC\neuron` |
| 在 shadow 工作树里 | **否** |
| 随 shadow 的合并/PR 走 | **否** |
| 清单文件 | `benchmark/suites/neuron-change-manifest.json`（矩阵 → 报告都带着它） |
| 这几处改动在 neuron 仓的哪个 commit | **`dcc2933`**（2026-12-07 11:47:24「收拢兄弟会话在飞面」那笔）—— ⚠️ 是**兄弟会话的提交**顺手把这几处一起带进去的（它提交的是整个工作树）⇒ ⇒ 改动**没丢**，但那笔提交信息里没提 benchmark 这条线 ⇒ ⇒ 读 neuron 提交历史的人不会知道这几处是 benchmark 的地基 |

neuron 侧这一刀改了什么：

| 文件 | 改了什么 | 为什么 |
|---|---|---|
| `src/config.rs` | `test_backend_pin` / `test_accel_pin` / `parse_pin` | benchmark 要把「模型 × 后端 × 加速档」这一格钉死 |
| `src/accel.rs` | `requested_dtype` / `requested_mistralrs_isq_bits` / `requested_flash_attn` 让 pin 优先；**新增** `requested_mnn_device`（`NEURON_MNN_DEVICE`） | ① 钉住要压过生产开关；② MNN 那一族加速档的取值有唯一的读法 |
| `src/server/state.rs` | 能力槽分派让 pin 优先于 `NEURON_LLM_RUNTIME` 等生产开关，并打 `[neuron] TEST PIN active` | 不压过 ⇒ 读到的是别的后端的数字 |
| `src/server/handlers.rs` | `GET /v1/test/pin` 读回面（**新增** `mnn-device` 旋钮与 `effective.mnn_device`） | 读回的是**生效值**，不是注册表标签 |
| `src/server/mod.rs` | 把读回面挂上路由 | 面在但路由没挂 ⇒ 真机读到 404（这一族病在 2026-12-07 出现过） |
| `src/bench/model_matrix.rs` | **新增** MNN 后端位（`Capability::engines()` 的 `id: "mnn"` ＋ `model_ids_for` 的 `(Capability::Llm, "mnn")`）—— 这一刀之后**已接线**（见 §8.5） | 让矩阵能看见 mnn 这一列，并给出「登记了但没接线」的精确原因 |
| `src/llm/mnn_runtime.rs`（**新增**，第四轮） | MNN 的 LLM 腿：FFI 绑定 ＋ **字符串档位**的后端表 ＋ token 口径映射 | 把 MNN 变成 neuron 自己暴露的后端（宿主不许直连） |
| `Cargo.toml`（第四轮） | cargo feature `mnn`（默认关）＋ `mnn-rs` 依赖 ＋ `mnn-vulkan` | MNN 的 C++ 是编译期依赖 ⇒ ⇒ 必须默认关（同 llamacpp 的纪律） |
| `src/llm/mod.rs` ＋ `src/llm/registry.rs`（第四轮） | `LlmImpl::Mnn` ＋ 加载面的 MNN 分支 | 后端 id 要能被认出来、加载面要读**注册面那份根** |
| `src/server/state.rs`（第四轮追加） | 生产分派里的 `Some("mnn")` 分支 | 这一行是矩阵把 mnn 从「预留位」翻成「已接线」的**判定依据** |

⚠️ **清单不许与源码脱节**：清单里每个改动都带**锚点**，矩阵生成器逐条**回源核对**
（那个文件里还有没有这段标识）⇒ ⇒ 对不上 ⇒ ⇒ 生成器判不了（退出码 2）。

## 4. 矩阵推导：从哪几份真实列表来

| # | 来源 | 取什么 |
|---|---|---|
| S1 | `neuron/src/models/supported.rs` | 每一枚支持模型（`SupportedModel::info()`：id / 能力槽 / 引擎实现 / 架构族） |
| S2 | `neuron/src/bench/model_matrix.rs` | neuron 自己那份「同一个模型 × 每个能服务它的后端」（`Capability::engines()` ＋ `model_ids_for()`） |
| S3 | `neuron/src/accel.rs` ＋ `neuron/src/config.rs` | 加速开关字面量（dtype / ISQ / device / FA） |
| S4 | `shadow/scripts/neuron-channels.json` | 渠道 ⇒ feature 集 ⇒ 哪些后端在哪个平台上编得出来 |
| S5 | `shadow/scripts/neuron-bundled-models.json` | 内置权重（与渠道表对账，闸 G17） |

生成器：`scripts/gen-neuron-android-matrix.mjs` ⇒ ⇒ 产出矩阵 JSON ＋ 人看的清单，
且**每条出处都回源核对**（文件在不在、**标识在不在那个文件里**）⇒ ⇒ 对不上就
**退出码 2**（判不了，不是判红）。`--check` 模式：矩阵与当前 neuron 源码不一致 ⇒ 退出码 1。

### 4.1 出处为什么写成「标识」而不是「行号」

出处形式：`域:路径@(标识)`（例：`neuron:src/models/supported.rs@(id: "qwen2.5-0.5b")`）。

- **第一版写的是「行号 ±8 行窗口里有没有这段标识」** ⇒ ⇒ 自己往 `neuron/src/accel.rs`
  里插几行，**矩阵立刻把自己判红了** ⇒ ⇒ 这不是「矩阵过期」，这是「引用方式脆」。
- ⇒ ⇒ 改成**只看标识在不在那个文件里** ⇒ ⇒ 行号只作导航（`:行号(标识)` 旧形式也照这个判）
  ⇒ ⇒ neuron 挪代码不会让出处失效；**标识真的没了**才判红。
- ⚠️ 这一刀顺带查出一件我原以为「编造」的事：`FA 内核只认 f16/bf16` 这段中文**真的存在**
  于 `neuron/src/accel.rs`（1277 / 1315 行）⇒ ⇒ 之前的判红是**窗口太窄**，不是引用瞎编 ⇒
  ⇒ **「查证后再断言」比「先断言再查证」省事**。

**变异读数**（证明这道闸真承重，不是恒绿）：

| 变异 | 期望 | 实得 |
|---|---|---|
| 把仓里矩阵某一格的 backend 改掉 | 判红（退出码 1） | **退出码 1** ✔（原话：仓里的矩阵与当前 neuron 源码推导出的不一致） |
| 把某条出处换成 neuron 源码里不存在的标识 | 判不了（退出码 2） | **退出码 2** ✔（原话：出处标识在 … 指向的文件里找不到） |
| 复原 | 绿（退出码 0） | **退出码 0** ✔（矩阵与当前 neuron 源码一致） |

### 4.2 后端的**接线状态**三档：登记 ≠ 能跑（**这一刀新加的判定**）

⚠️ **病根**：矩阵里每一格原本只有两种「跑不起来」的说法 ——
「渠道带不了这个后端」（缺 feature）与「设备上没有这枚模型的权重」（缺货）。
⇒ ⇒ **「neuron 登记了这个后端，但运行时没接线」这一族被这两种说法吃掉了** ⇒ ⇒
读的人会去改渠道表／去下权重，而真病在 runtime ⇒ ⇒ 改了也不会好。

⇒ ⇒ 生成器现在**从 neuron 源码判**三档（`classifyWiring`）：

| 判定 | 怎么判（源码事实） | 格子状态 | 病根在哪 |
|---|---|---|---|
| `wired` | **分派面**（`src/server/state.rs` ＋ `src/capabilities/catalog.rs`）里有这个引擎的选择器分支（`Some("x")` / `"x" =>`） | 照常判 | —— |
| `reserved` | **登记面**（`src/bench/model_matrix.rs` 的 `id: "x"` 或 `src/models/supported.rs` 的 `engine_impl: "x"`）里有、但分派面里没有 | **`not-wired`** | **neuron 的 runtime**（要写接线，不是要出新构建） |
| `absent` | 两边都没有 | **`not-in-neuron`** | neuron 里根本没这个后端 |

⚠️ **手写的声明不许过期**：目录 `benchmark/suites/neuron-android-backends.json` 里每个后端带一个
`wiring` 字段（声明），生成器拿**源码判定**去对账 ⇒ ⇒ 声明与源码不一致 ⇒ ⇒ **退出码 2**
（判不了，不是判红）⇒ ⇒ 「目录说有、源码没有」这种不一致活不下去。

**这一刀落在 MNN 上的样子**：neuron 侧已登记 `id: "mnn"`（登记面）⇒ ⇒ 判定 `reserved`
⇒ ⇒ 矩阵里 4 格（`qwen2.5-1.5b@mnn` × `mnn-device={cpu,opencl,vulkan,npu}`）状态 `not-wired`，
原因写清三件事：**① 登记了什么、② 缺的是接线不是货（.mnn 两件套在 bench payload 里是齐的）、
③ 渠道就算带上 feature 也跑不起来**。

**MNN 那一族加速档**（`mnn-device`）：neuron 的 `DeviceSelection` 只有
Auto/Cpu/Nvidia/Apple/Vulkan ⇒ ⇒ **没有 OpenCL、没有 NPU** ⇒ ⇒ MNN 的加速档走的是
**新登记的 `NEURON_MNN_DEVICE` 旋钮**（取值 cpu/opencl/vulkan/npu，与 MNN 的
`MNNForwardType` 对齐）⇒ ⇒ 它**经由 neuron 既有的 accel pin 机制暴露**，
并且**读回面能确认**（真机读数见 §8.4）。

**变异读数**（证明这三档判定真承重，不是恒绿）：

| 变异 | 期望 | 实得 |
|---|---|---|
| 在 neuron 的分派面里加一条 `Some("mnn")` 分支（模拟「真接线了」） | 目录里的 `wiring: "reserved"` 声明**过期** ⇒ 判不了（退出码 2） | **退出码 2** ✔（原话：backend mnn 的接线声明（reserved）与源码判定（wired）不一致 ⇒ ⇒ 目录里的 wiring 字段过期了） |
| 不改源码（干净副本） | 生成通过（退出码 0） | **退出码 0** ✔（51 枚模型 · 55 组模型×后端 · 496 格） |

## 5. 组合数与预计单组合耗时（排期用）

**组合数**（`node scripts/gen-neuron-android-matrix.mjs` 的 stats）：

| 平台 | 渠道 | 总格数 | 其中「今天就能测」 | 缺权重 | 渠道带不了 | 登记了但没接线 |
|---|---|---|---|---|---|---|
| android | mobile-android | 166 | 96（设备侧权重就位即可） | 96 | 66 | **4**（MNN 那一族） |
| windows | desktop-cpu | 143 | 53 | 25 | 65 | 0 |
| windows | desktop-gpu | 187 | 77 | 37 | 73 | 0 |
| **合计** | | **496** | **226** | 158 | 204 | **4** |

> 「今天就能测」＝ 权重在本机/设备上就位 ＋ 该渠道带得了这个后端 ＋ 该加速开关在该平台成立。

**预计单组合耗时**（warmup 1 次 ＋ 正式 3 次 × 64 token，含模型加载与遥测采集）：

| 模型档 | 权重体积 | Android（CPU 腿） | Windows（CUDA 档） |
|---|---|---|---|
| 小（≤1B） | 0.5–1.5 GB | 60–120 s（加载 5–15 s ＋ 4 次生成 10–20 s ＋ 遥测 20 s） | 20–40 s |
| 中（2–4B） | 4–8 GB | 4–8 min | 1–2 min |
| 大（7B+） | 14 GB+ | 10–25 min | 3–8 min（装不进显存的组合会被 neuron's 账本拒 ⇒ 记「不可用」而非「慢」） |

**整轮估算**：只跑「今天就能测」的那 226 格 ⇒ Android 96 格 × 平均 ~2 min ≈ **3.2 h**；
Windows 130 格 × 平均 ~40 s ≈ **1.5 h**（含多档 dtype/ISQ 的重复加载）。
⚠️ 这是**估算**，不是读数 —— 真跑之前以报告里的实测为准。

### 5.1 真机上踩出来的三个坑（**都在这一轮实测里**）

**① 加速档会**静默**回落成 CPU ⇒ ⇒ 「device=vulkan」那一格是假绿。**
neuron 的 candle 腿写着 `DeviceSelection::Vulkan => Ok(Device::Cpu)`
（`neuron/src/llm/candle_runtime.rs:548`）⇒ ⇒ **连日志都没有** ⇒ ⇒ 请求照样成功、
照样出字、照样有 TTFT/tok/s ⇒ ⇒ 不看源码就会把 CPU 的读数当成 Vulkan 的读数写进报告。
⇒ ⇒ 执行器里落了一张**回落表**（后端 × 加速档 → 回落原因，逐条钉在 neuron 源码上）
⇒ ⇒ 命中回落表的格子一律标成「**部分可用（加速档不成立 · 回落 CPU）**」。
⚠️ 顺带查出一条**读回面的盲区**：`GET /v1/test/pin` 的 `effective.device` 报的是**请求的**档位，
不是引擎实际用的设备 ⇒ ⇒ 读回面**看不到**这种回落 ⇒ ⇒ 回落表不能省。

**② 设备序列号会漂 ⇒ ⇒ 写死的序列号在长跑里必然中途失效。**
这台折叠屏走 **WiFi adb（mDNS）** ⇒ ⇒ adb 守护进程一重启（实测就发生过），设备重新注册出来的
序列号变成 `adb-RFCW70FK31W-0kuJYy (2)._adb-tls-connect._tcp`（**带空格**）
⇒ ⇒ 写死序列号 ⇒ 第一轮长跑在第 4 格崩在「fetch failed」；
且**按空白切序列号也会错**（会切成 `adb-RFCW70FK31W-0kuJYy` ⇒ ⇒ 设备「找不到」）。
⇒ ⇒ 解析顺序：**`--serial` ＞ 矩阵里记的那个 ＞ 按机型（`model:SM_F946U` / `device:q5q`）在
`adb devices -l` 里找**；序列号取「 device 」之前的**整段**（含空格）；
端口转发**每格重建一次**（守护进程重启 ⇒ 转发全丢）；**单格异常隔离**（一格崩了不许拖垮整轮）。

⚠️ **本轮报告里实际用的序列号**：`adb-RFCW70FK31W-0kuJYy (2)._adb-tls-connect._tcp`
（**矩阵里记的是不带「(2)」的那个** ⇒ ⇒ 这正是回退口径存在的理由）⇒ ⇒ 报告 JSON 的
`device.serial_used` 与 `device.serial_recorded` 两个字段分别记着「实际用的」与「记着的」，
`device.serial_policy` 记着解析规则 ⇒ ⇒ 读报告的人不必猜这一轮跑的是哪台机器。

**③ neuron's 流式面**不发 `usage`** ⇒ ⇒ token 数要另取。**
流式响应只有 `delta.content` ⇒ ⇒ 拿不到 `completion_tokens` ⇒ ⇒ 吞吐没法算。
⇒ ⇒ 口径：**同一条提示词、同一套参数跑两次** —— 流式那次给 TTFT 与解码时长，
非流式那次给权威的 `usage.completion_tokens`（temperature=0 ⇒ 两次输出确定一致）
⇒ ⇒ `tok/s = completion_tokens ÷ 解码时长`。

## 6. 复现步骤

### 6.1 Android 基准机（三星 Z Fold 5 / SM8550 / Android 15）

```powershell
# ① 矩阵（生成 + 校验）
node scripts/gen-neuron-android-matrix.mjs
node scripts/gen-neuron-android-matrix.mjs --check

# ② 设备侧准备：neuron 可执行文件（aarch64-linux-android）＋ 模型权重
#    交叉编译（NDK 30 / API 21）—— ⚠️ 带 llama.cpp 腿（GGUF 那一族）时**必须**走仓里那个脚本：
#      bash <neuron>/scripts/build-neuron-android.sh
#    （脚本管掉三件手写必踩的事：① bionic 没有 posix_madvise ⇒ ⇒ 三个 -D 宏从 CFLAGS 进；
#      ② CMAKE_C_FLAGS 是 cmake 的缓存变量 ⇒ ⇒ 陈旧缓存自己清；
#      ③ build.rs 会覆盖 CMAKE_TOOLCHAIN_FILE ⇒ ⇒ 自定义 toolchain 包装文件没用）
#    设备侧还要推 NDK 的 libc++_shared.so（Android 15 的 /system/lib64 里没有）＋ 设 LD_LIBRARY_PATH=.
#    推送：
adb -s adb-RFCW70FK31W-0kuJYy._adb-tls-connect._tcp push <neuron_server> /data/local/tmp/neuron-bench/
adb -s adb-RFCW70FK31W-0kuJYy._adb-tls-connect._tcp push <model dir> \
  /data/local/tmp/neuron-bench/models/llm/<model id>

# ③ 跑矩阵（设备序列号写死在矩阵里，跑测时不用记着传参）
#    真机入口（本轮交付并已跑出真读数的那个）：
node benchmark/tools/neuron-android-cells.mjs --dry-run          # 先看计划
node benchmark/tools/neuron-android-cells.mjs --backend candle --model qwen2.5-0.5b

#    框架入口（Rust，沿用仓里既有的 bench 框架）：
cargo run -p benchmark --bin bench -- neuron-android \
  --matrix benchmark/suites/neuron-android-matrix.json \
  --suite  benchmark/suites/neuron-android-e2e.json \
  --out    benchmark/reports-neuron-android/<时间戳>
```

**两个入口的分工**：`benchmark/tools/neuron-android-cells.mjs` 是**真机格**的执行器
（起停设备侧 neuron、钉 pin、读回 pin、采遥测、判正确性、出报告）；Rust 那个是
仓里既有框架的同一批组合的入口。两边**共用同一份矩阵、同一份提示词与生成参数、
同一套测量口径与打分** ⇒ ⇒ 两边的数字可以并排比。

⚠️ **设备侧 neuron 必须在一个「保持着的」adb shell 会话里跑**（后台 detach 的话，
adb 会话一断，进程组就被 SIGTERM 带走 ⇒ 请求中途空回复）⇒ ⇒ runner 用「spawn 一个
`adb shell` 子进程并持有它」的方式起每格的那个实例。

### 6.2 Windows 开发机（RTX 3090 24 GiB / CUDA 13.4）

```powershell
# 桌面端档位（CPU / CUDA 两档）—— 复用仓里既有的桌面跑测链路
cargo run -p benchmark --bin bench -- neuron-android --platform windows \
  --matrix benchmark/suites/neuron-android-matrix.json \
  --suite  benchmark/suites/neuron-android-e2e.json \
  --out    benchmark/reports-neuron-windows/<时间戳>
```

⚠️ Windows 侧的 CUDA 档需要带 cuda/flash-attn 的 neuron 构建（构建期要 nvcc）⇒ ⇒
**这一轮的排期由用户定**；入口与矩阵已就绪，随时可跑。

## 7. 产物与归属闸的关系（两侧各验一次）

| 侧 | 产物 | 要验的那条 |
|---|---|---|
| Android | APK（`libencephalon.so` 内嵌 neuron） | **N8**：一个产物里只许有一套运行时；**N19**：不许带 MNN / LiteRT 这类别的推理运行时 |
| Windows | shadow-desktop.exe（内嵌大脑） | N8 同理（桌面端产物里 neuron 运行时只许一份） |

⇒ 归属闸：`node scripts/check-neuron-ownership.mjs`（自检 `--self-test`）；
加速链闸：`node scripts/check-neuron-accel-chain.mjs`（CI：`.github/workflows/neuron-accel-chain.yml`）。

**报告闸（不许留空）**：`node scripts/check-neuron-android-report.mjs --report <报告 json>`
⇒ ⇒ 检查报告的每一格都二选一：① 有读数；② 明确的「不可用／未测到 ＋ 原因」
⇒ ⇒ 并且「记不可用却带着读数」「可用却没有 TTFT/tok/s/内存/显存/正确性」都判红
（退出码 1；文件不在 ⇒ 退出码 2 判不了）。

## 8. 结论（只写有读数支撑的）

**读数在哪**：每次跑测产出 `benchmark/reports-neuron-android/<时间戳>/neuron-android-report.json`
＋ `.md`（总表：模型 × 后端 × 加速 ⇒ 可用性 / 正确性 / TTFT / 吞吐 / 常驻内存 /
峰值内存 / 显存 / 原因；不可用的组合也占一行并写明原因）。
闸：`node scripts/check-neuron-android-report.mjs --report <报告 json>`（不许留空）。

### 8.1 第一轮真机读数（2026-12-07）

**机器**：三星 Z Fold 5（SM-F946U / SM8550 / Android 15）；**模型**：qwen2.5-0.5b（0.5B）；
**后端**：candle（移动端渠道今天唯一编得出来的后端）；
**口径**：max_tokens=64 · temperature=0 · 预热 1 次 ＋ 正式 3 次取中位数 · 正确性题「17+25 等于几？」。

| 平台 | gpu_backend | 档 | TTFT（中位） | tok/s（中位） | 常驻内存 | 峰值内存 | 显存 | 正确性 | 加速档真生效 | 第二轮（独立复跑） |
|---|---|---|---|---|---|---|---|---|---|---|
| android / mobile-android | —（无 GPU 档） | device=cpu（dtype 默认） | 1069 ms | 7.587 | 1.89 GiB | 2.79 GiB | 0 B（实测：无 GPU 分配） | ✔ 42 | ✔ | 1002 ms / 8.215 tok/s |
| android / mobile-android | — | device=vulkan | 1137 ms | 6.291 | 1.89 GiB | 2.79 GiB | 0 B（实测） | ✔ 42 | **✖ 回落 CPU** | 1065 ms / 6.901 tok/s（同样回落） |
| android / mobile-android | — | dtype=f32 | 1112 ms | 6.356 | 1.89 GiB | 2.79 GiB | 0 B（实测） | ✔ 42 | ✔ | 1101 ms / 7.013 tok/s |
| android / mobile-android | — | dtype=bf16 | 2799 ms | **1.067** | 986 MiB | 1.85 GiB | 0 B（实测） | ✔ 42 | ✔ | 2958 ms / 1.011 tok/s |
| android / mobile-android | — | dtype=f16 | **761 ms** | **11.467** | 986 MiB | 1.86 GiB | 0 B（实测） | ✔ 42 | ✔ | 748 ms / 12.561 tok/s |

**两轮是独立的**（各自重新起 neuron 实例、重新采遥测）⇒ ⇒ 用来估噪声底线：
同一配置两轮差 **9%–17%**（f16 12.56→11.47、f32 7.01→6.36、device=cpu 8.22→7.59）
⇒ ⇒ **单次差异小于 ~20% 的不算差异**；
而 **bf16 的 1.011 vs 1.067（两轮都是 ~1 tok/s）与 f16 的 ~12 tok/s 相差 11 倍** ⇒ ⇒ **不是噪声**。
设备上还有 iqiyi 等后台进程（报告里每次都记了其它进程负载行 ⇒ 供对照）。

**整轮覆盖**：`benchmark/reports-neuron-android/20261207T011557/neuron-android-report.json`
（162 行：可用 3 · 部分可用 1 · 不可用 158 —— 每一行都有明确原因；
报告闸 `scripts/check-neuron-android-report.mjs` 判它绿）。

### 8.4 第三轮（2026-12-07 11:58，MNN 登记之后）：新读数 ＋ MNN 那一列的真相

这一轮换了**新的 neuron 二进制**（带 `NEURON_MNN_DEVICE` 旋钮与 `mnn-device` 读回）⇒ ⇒
矩阵也从 492 格长到 **496 格**（新增 4 格 MNN）⇒ ⇒ 报告从 162 行长到 **166 行**。

| 档 | TTFT | tok/s | 常驻内存 | 峰值内存 | 显存 | 加速档真生效 | 正确性 |
|---|---|---|---|---|---|---|---|
| device=cpu | 887 ms | 10.378 | 1.89 GiB | 2.79 GiB | 0 B（实测） | ✔ | ✔ 42 |
| device=vulkan | 1075 ms | 7.780 | 1.89 GiB | 2.79 GiB | 0 B（实测） | **✖ 回落 CPU**（部分可用） | ✔ 42 |
| dtype=f32 | 1031 ms | 7.202 | 1.89 GiB | 2.79 GiB | 0 B（实测） | ✔ | ✔ 42 |
| dtype=bf16 | 2726 ms | **1.120** | 986 MiB | 1.85 GiB | 0 B（实测） | ✔ | ✔ 42 |
| dtype=f16 | **721 ms** | **12.701** | 986 MiB | 1.86 GiB | 0 B（实测） | ✔ | ✔ 42 |

**三轮对比 ⇒ ⇒ 结论没有被推翻**：f16 仍是移动端 CPU 最快档（12.701 tok/s，第三轮最高）、
bf16 仍是 ~1 tok/s 的坑（1.120，三轮都 ~1）、device=vulkan 仍**静默回落 CPU**（第三轮标「部分可用」）。
⚠️ 同一配置三轮差 **9%–20%**（f16 12.56→11.47→12.70；f32 7.01→6.36→7.20；
device=cpu 8.22→7.59→10.38）⇒ ⇒ **单次差异小于 ~20% 的不算差异**。

**整轮覆盖**：`benchmark/reports-neuron-android/20261207T035832/neuron-android-report.json`
（**166 行**：可用 4 · 部分可用 1 · 不可用 161 —— 每一行都有明确原因；
报告闸 `scripts/check-neuron-android-report.mjs` 判它**绿**（EXIT=0））。

**MNN 那一列（4 格）**：状态 `not-wired`，原因三段式：**① 登记了什么**（neuron 的
`Capability::engines()` 里有 `id: "mnn"`，`src/accel.rs` 里有 `NEURON_MNN_DEVICE`）
**② 缺的是接线不是货**（bench payload 里那枚模型的 .mnn 两件套是齐的）
**③ 渠道就算带上 feature 也跑不起来**。

**MNN 加速档的真机读回（逐字）** —— 设备上起 neuron 带
`NEURON_TEST_ACCEL=mnn-device=opencl`，读 `GET /v1/test/pin`：

```json
{"object":"test_pin","backend_pins":{"llm":"candle"},"accel_pins":{"mnn-device":"opencl"},
 "effective":{"device":"auto","dtype":null,"isq_bits":4,"flash_attn":null,"mnn_device":"opencl"},
 "env":{"NEURON_TEST_BACKEND":"llm=candle","NEURON_TEST_ACCEL":"mnn-device=opencl"}}
```

⇒ ⇒ **MNN 那一族加速档确实经由 neuron 既有的 accel pin 机制暴露，并且读回面能确认**
⇒ ⇒ 「这一档怎么拧」这件事**今天就有答案**；缺的只是旋钮背后的运行时。

### 8.5 第四轮（2026-12-07 12:45–13:10，MNN B 档接线之后）：mnn 那一列从「预留位」变成真跑的四格

这一轮把 **MNN 的 LLM 腿（B 档）接进 neuron**（Rust FFI 绑 MNN 的 C++ 引擎）⇒ ⇒ 矩阵里 mnn 那一列
从 `not-wired` 变成**真实格子**（4 格：`mnn-device=cpu/opencl/vulkan/npu`）⇒ ⇒ 并且在 Z Fold 5 上真跑出了读数。

**接线落在 neuron 仓**（逐条清单见 `benchmark/suites/neuron-change-manifest.json`，生成器逐条回源核对）：

| 文件 | 改了什么 |
|---|---|
| `src/llm/mnn_runtime.rs`（新） | ① FFI 绑 `MNN::Transformer::Llm`（crate 自带 C++ shim，MNN 的 C++ **静态**编进 neuron 产物）；② **字符串档位**的后端表 `MNN_BACKEND_ROWS`（上游与 crate 两套数字都记在表里 ⇒ 冲突是**被记录的**）；③ token 口径 `usage_from_mnn_context`（MNNLlmContext → neuron `usage`） |
| `Cargo.toml` | cargo feature `mnn`（**默认关**）＋ `mnn-rs` 依赖 ＋ `mnn-vulkan`（MNN_VULKAN=ON） |
| `src/llm/mod.rs` | `LlmImpl::Mnn` 变体 ＋ parse/as_str |
| `src/llm/registry.rs` | 加载面的 MNN 分支（把注册面那份根递下去） |
| `src/server/state.rs` | 生产分派里的 `Some("mnn")` 分支（**这一行就是矩阵「已接线」判定的依据**） |

⚠️ **枚举陷阱（这一档最实的坑）**：crate 的 `MNNForwardType` 常量与上游**四处硬冲突**
（OPENCL 1↔3、VULKAN 3↔7、CUDA 5↔2、NPU 6↔上游 NN 5），且 crate 的 `AUTO=0` 与 `CPU=0` **撞值**
⇒ ⇒ 所以 neuron 侧**只把字符串档位**（`cpu`/`opencl`/`vulkan`/`npu`）写进 MNN 的 config
（上游 `llm.cpp` 的 `backend_type_convert` 自己映射）⇒ ⇒ **数字一律不进 config**
⇒ ⇒ 那张表由单测锁死（两侧数字各钉一遍 ＋ 冲突处钉「不等」＋ AUTO 钉「撞值」）。

⚠️ **token 口径**：MNN 的 LLM 面**没有** `usage.completion_tokens` 形状 ⇒ ⇒ 走 `MNNLlmContext`
（`prompt_len`/`gen_seq_len`/`all_seq_len`）⇒ ⇒ **绝不回退 `chars/4`**（宿主那套 MNN 直连的前车之鉴）
⇒ ⇒ 真机读回的 `usage.completion_tokens` 是 MNN 自己数出来的。

**编译集与体积**（CMakeCache 逐字）：`MNN_BUILD_LLM=ON` / `MNN_VULKAN=ON` / **`MNN_OPENCL=OFF`** /
`MNN_NNAPI=OFF` / `MNN_QNN=OFF` / `MNN_CUDA=OFF`。

| 产物 | 字节 | 增量 |
|---|---|---|
| 不带 MNN 的 `neuron_server`（基线） | 25,590,424 | —— |
| **带 MNN 的 `neuron_server`** | **30,720,376** | **+5,129,952（+4.9 MiB，+20%）** |

⇒ ⇒ MNN 的 C++ 是**静态**进 neuron 产物的 ⇒ ⇒ 宿主 APK 里**没有** MNN 的 .so（闸 N19 的产物层绿）。
⚠️ 设备侧另需带一份 NDK 的 `libc++_shared.so`（9,486,376 B）—— cc-rs 在 Android 上链**共享** libc++，
而 MNN 的 C++ 用 `c++_static` 编 ⇒ ⇒ 不带这一份，设备上直接 `CANNOT LINK EXECUTABLE`（实测逐字）。

**真机读数**（Z Fold 5 / SM-F946U / Android 15；模型 = qwen2.5-1.5b 的 .mnn 四件套；
1 次预热 ＋ 3 次测量；子集报告 `benchmark/reports-neuron-android/20261207T125500/neuron-android-report.json`，
报告闸 `check-neuron-android-report.mjs --allow-subset` **EXIT=0**）：

| 档 | 旋钮读回 | tok/s（中位） | TTFT＝整块到达 | 常驻 RSS | 峰值 RSS | 显存 | 加速档真生效 | 正确性 |
|---|---|---|---|---|---|---|---|---|
| `mnn-device=cpu` | `mnn-device=cpu` ✔ | **31.915** | 944 ms | 844 MiB | 1.06 GiB | 0 B（实测） | ✔（这一档就是 CPU） | ✔ |
| `mnn-device=vulkan` | `mnn-device=vulkan` ✔ | 30.534 | 882 ms | 845 MiB | 1.06 GiB | 0 B（实测） | **✖ 回落 CPU** | ✔ |
| `mnn-device=opencl` | `mnn-device=opencl` ✔ | **9.888** | 4199 ms | 844 MiB | 1.06 GiB | 0 B（实测） | **✖ 回落 CPU ＋ 更慢** | ✔ |
| `mnn-device=npu` | `mnn-device=npu` ✔ | 28.080 | 981 ms | 845 MiB | 1.06 GiB | 0 B（实测） | **✖ 回落 CPU** | ✔ |

**「加速档没生效」的判定依据**（不看标签，看事实）：
① `dumpsys gpu` 的 per-proc 列表里**四档都没有这个进程** ⇒ ⇒ 显存 0 是**实测的 0**；
② CPU 时间占比（`/proc/<pid>/stat` 的 utime+stime ÷ 墙钟）：cpu 档 3.86 核、vulkan 3.81 核、
npu 3.84 核 ⇒ ⇒ **与 CPU 档同量级** ⇒ ⇒ 回落 CPU；opencl 档 **7.65 核** ⇒ ⇒ 不只回落，
还多付了 OpenCL 档的 mask-cache 开销（比 CPU 档**慢 3.2×**）。

⚠️ **这一列的模型是 1.5B**，前几轮 candle 那几轮是 0.5B ⇒ ⇒ 两边 tok/s **不许直接比大小**。
⚠️ **旋钮生效 ≠ 后端生效** —— `/v1/test/pin` 读回的是**请求的**档位（「它要跑哪一档」），
「它真的跑在哪一档」只能靠 GPU 占用与 CPU 占比来判 ⇒ ⇒ 这两件事必须分开记。

⚠️ **仍然欠着的**：
① **App 侧那一跳**（encephalon 的 manifest 里还没有 `neuron/mnn`）⇒ ⇒ **App 里那份 libencephalon.so
今天仍不含 MNN**（记在渠道表的 `known_gaps` 里，闸 G20 逐跳核对）；
② **NPU 轴**：`/dev/adsprpc-smd` 权限位 `crw-rw-r--` ⇒ ⇒ 设备侧开不了 DSP 节点（**未测到 ＋ 原因**）；
③ **OpenCL 那一档**要真跑 GPU，Android 侧需要厂商的 OpenCL 库做**链接期**依赖（NDK 不带）⇒ ⇒ 本次编译集里没有它；
④ **流式是「整块到达」**（crate 的流式面只接受一段 prompt，而多轮模板由 MNN 自己应用）⇒ ⇒ TTFT 与 total 同值，
**不是真·首 token 延迟**；
⑤ **主机侧单测**要先把 MNN 为 Windows 编一遍（VS 18 没有 VS17 的 cmake 生成器 ⇒ ⇒ crate 自带的 build.rs 在本机编不出来）。


⚠️ **这一刀撞出来的真话：产品渠道带了什么 ≠ bench 侧那份独立实例带了什么** ——
第一版把 `mnn`／`mnn-vulkan` 直接写进了渠道表 `mobile-android.neuron_features`
（「这一档要跑 ⇒ ⇒ 渠道就带它」）⇒ ⇒ 闸 **`check-neuron-accel-chain` 的 G15 当场红**：
沿转发边算出来的是 `[candle,sherpa,speaker-embedding,voxcpm]`，表里写的是
`[candle,mnn,mnn-vulkan,sherpa,speaker-embedding,voxcpm]` ⇒ ⇒ **那盏灯说的是真话**：
产品链（App → 端脑 → neuron）**确实没转发** `neuron/mnn`（encephalon 的 manifest 里
没有任何 feature 把它带过去）⇒ ⇒ **App 里那份 libencephalon.so 今天不含 MNN**。

⇒ ⇒ 于是把**两个集合分开登记**（不是改闸）：
❶ **渠道表 `neuron_features`** ＝ **产品链今天真的带了什么**（闸 G15 逐跳对账 ⇒ 这一栏不许写假话）；
❷ **后端目录 `bench_features`** ＝ **bench 侧那份独立 neuron 实例额外开的档**（那一跳还没接的档，就靠它才能在设备上真跑）；
❸ **格子上新增 `product_channel_ready`** ＝ 那一格在**产品渠道**上今天带不带（mnn 那 4 格 ＝ **false**）
＋ `bench_only_features`（＝ `['mnn','mnn-vulkan']`）⇒ ⇒ **能跑**与**出货能力**这两件事在数据上分开了。
缺口登记在渠道表 `known_gaps.mobile-mnn-hop`（含 `pending_neuron_features`）⇒ ⇒ 闸 G20 逐跳核对
「真的没接才绿」⇒ ⇒ 谁把那一跳接上了，G20 立刻红（表过期）⇒ ⇒ 接上的人必须同时把 mnn 写回
`mobile-android.neuron_features` ⇒ ⇒ **这一格不会「偷偷变成出货能力」**。

⚠️ **主机侧单测已绿**（2026-12-07 14:xx）：`cargo test --lib --no-default-features --features candle,mnn mnn_runtime`
⇒ ⇒ **8 passed / 0 failed**（枚举锁表 3 条 ＋ config 只含字符串 ＋ token 口径 2 条 ＋ 档位解析 ＋ 目录查找）；
读法：`MNN_LIB_DIR`／`MNN_INCLUDE_DIR` 指向自己编的那份 Windows MNN（`MNN_WIN_RUNTIME_MT=OFF` ⇒ ⇒ 运行时是 **/MD** ⇒ ⇒
wrapper 也要 `/MD`，否则 `LNK4098`），`MNN_SOURCE_PATH` 指向 MNN 源码（llm 的头文件在那棵树的 `transformers/llm/engine/include`）。
⚠️ 第一次跑 `--features mnn`（不带 candle）会**编不过**：`EmbeddingImpl::Gemma2` 与 `EmbeddingRuntimeRegistry::with_dirs`
都在 `candle` 的 feature 门内 ⇒ ⇒ **那是仓库自带的组合问题，与本刀无关**（带 candle 即绿）。
### 8.2 按 platform + gpu_backend 分列的推荐（给 neuron 的决策依据）

**Android / mobile-android / 无 GPU 档**：

| 结论 | 依据（读数） | 该怎么改 |
|---|---|---|
| ✅ **f16 是移动端 CPU 的最优档** | 12.561 tok/s（比 f32 的 7.013 快 **1.8×**），TTFT 748 ms（比 f32 少 **32%**），常驻内存 986 MiB（**只有 f32 的一半**），正确性照样通过 | neuron's 策略层（`src/accel.rs`）在「CPU ＋ 无 GPU 档」的机器上应默认推 **f16**，而不是「按机器能力推 bf16」 |
| ⛔ **bf16 在 ARM CPU 上是坑** | **1.011 tok/s** —— 比 f32 慢 **7×**、比 f16 慢 **12×**；内存虽然同样省一半（986 MiB），但速度完全不值 | 同上：**CPU 路径不许推 bf16**（bf16 的价值在 sm80+ 的 CUDA 卡上，不在 ARM CPU） |
| ⛔ **device=vulkan 在移动端渠道今天不成立** | candle 腿 `DeviceSelection::Vulkan => Ok(Device::Cpu)`（`neuron/src/llm/candle_runtime.rs:548`，**静默回落**）⇒ ⇒ 那一格读出来的是 CPU 的数 | 要么给移动端渠道**换一个带 Vulkan 的腿**（llama.cpp + Vulkan 是候选），要么在报告/策略层**显式标注这一档不成立**（本刀已落回落表） |
| ⛔ **QNN/HTP 那一列没有读数** | neuron 侧**没有**这个开关（加速开关只有 device/dtype/isq/flash-attn） | 落点是 `neuron/src/vision/ort_runtime.rs` 的 **EP 选择**（QNN EP / NNAPI EP / Vulkan EP）；**宿主侧不许造旁路** |
| ✅ **显存这一列是「实测的 0」不是「没测到」** | 5 格的 `dumpsys gpu` per-proc 行里**都没有这个进程** ⇒ ⇒ 全在 CPU 上跑，GPU 内存没被占 | —— |
| ⚠️ **功耗未测到** | 设备 fuelgauge 没有 `current_now` | —— |

**Windows / desktop-cpu ＋ desktop-gpu（gpu_backend=cuda）**：**本轮未跑**（排期由用户定；
CUDA 档需要带 cuda/flash-attn 的 neuron 构建，构建期要 nvcc/CUDA 13.4）。
⚠️ **GPU 不是跨平台的一个档** ⇒ ⇒ Windows 的 CUDA 读数**不与** Android 上任何一格合并呈现。

### 8.3 这轮**没有**证明的（不许外推）

- 只有 **0.5B 一枚模型** ＋ **candle 一条后端** ＋ **CPU 一个设备档** 的读数；
  中大模型（2B/7B）的结论**没有**读数支撑。
- **多后端横向对比没做成**：mistralrs / llama.cpp / tract / sherpa / ort / litert 在手机上
  **没有构建产物** ⇒ ⇒ 那些组合记「渠道带不了」，不是「没测」。
- **加速开关的横向对比只覆盖 dtype 一族**（device 一族在移动端不成立，isq 要 mistralrs 腿，
  flash-attn 是 CUDA-only）。
- 端到端正确性只有**一道数字题**（0.5B 能过）⇒ ⇒ 「可运行但结果不符」这一档只验过一次
  （早期用「回 PONG」那道题时，0.5B 答的是 `FUD`）。

### 8.6 第五轮（2026-12-07 17:57–18:45）：llama.cpp 腿**真正被测** ＋ 模型覆盖 ＋ 量化阶梯

这一轮补上一轮欠着的三件事：① llama.cpp 腿能不能编出**真机产物**；② 它能不能在真机上**真的出结果**；③ 除了 qwen2.5-0.5b 一枚，**模型覆盖**到底什么样。

**❶ 产物：能编；卡点是 CMake 生成器，不是 libclang**

| 项 | 值 |
|---|---|
| 产物 | aarch64-linux-android 的 `neuron_server`（`--no-default-features --features candle,llamacpp`）**32,910,016 B** |
| 对照 | candle-only 25,590,424 B ｜ 带 MNN 30,720,376 B |
| **卡点** | `llama-cpp-sys-2 v0.1.162` 的 build.rs 在 Windows 上默认选 **Visual Studio 18 2026 生成器**（MSBuild）⇒ 交叉编译到 Android 直接炸：`MSBUILD : error MSB1009: 项目文件不存在。开关:install.vcxproj` |
| **解法** | 显式 `CMAKE_GENERATOR=Ninja`（Ninja 在 VS 的 `Common7\IDE\CommonExtensions\Microsoft\CMake\Ninja\ninja.exe`）⇒ 之后 **2 分 14 秒**编完 |
| **不是前置的** | **libclang 不是前置** —— `llama-cpp-sys-2` 的 `src/{common,ggml,gguf,llama,mtmd}.rs` 都是**预生成绑定**（rust-bindgen 0.72.1，已入库）⇒ ⇒ 「缺 libclang 编不出」这句话是**过期的** |
| 设备侧依赖 | 仍需 NDK 的 `libc++_shared.so`（9,486,376 B）⇒ ⇒ 执行器现在自己给 `LD_LIBRARY_PATH`（不给 ⇒ 那一格会记「neuron 起不来」，而病根只是环境变量没给） |

**❷ 这一版 llama.cpp 的产物里**没有** GPU 后端** ⇒ `device=vulkan` 那一格是**回落证据**，不是 Vulkan 读数**

- 产物里 `strings` 查不到 `vkCreateInstance` / `ggml_vk` / `ggml_backend_vk`，也查不到 `ggml_cuda_init`；
- 同一台机上**带 MNN** 的那份产物**能**查到 `vkCreateInstance`（MNN 的 Vulkan 后端在）⇒ ⇒ 两份产物可直接对照；
- 根因在 neuron 的 `Cargo.toml`：只有 `llamacpp`（:614）与 `llamacpp-cuda`（:556），**没有 vulkan 那一档** ⇒ ⇒ 那一格在执行器里被标成「**部分可用（回落 CPU）**」，并写明回落原因 ⇒ ⇒ 「pin 读回 vulkan」与「引擎真的用 vulkan」是**两件事**（读回面只回**钉住的**档位）。

**❸ 真机读数（13 格；Z Fold 5 / SM-F946U / Android 15；同提示词、同生成参数、同预热与重复次数；1 预热 ＋ 3 测量）**

| 模型 | 后端 | 档 | 可用性 | TTFT (ms) | tok/s | 常驻 RSS (B) | 峰值 (B) | 正确性 |
|---|---|---|---|---|---|---|---|---|
| qwen2.5-0.5b-instruct（Q4_K_M） | llama.cpp | cpu | 可用 | 1252 | **28.281** | 534,482,944 | 598,294,528 | pass |
| qwen2.5-0.5b-instruct（Q4_0） | llama.cpp | cpu | 可用 | 1364 | **26.435** | 471,142,400 | 534,958,080 | **mismatch（答 32）** |
| qwen2.5-0.5b-instruct（Q8_0） | llama.cpp | cpu | 可用 | 1390 | **26.048** | 718,471,168 | 782,262,272 | pass |
| qwen2.5-1.5b-instruct（Q4_K_M） | llama.cpp | cpu | 可用 | 4407 | **11.524** | 1,161,121,792 | 1,260,482,560 | pass |
| qwen3-0.6b（Q8_0） | llama.cpp | cpu | 可用 | 1766 | **25.713** | 683,761,664 | 957,603,840 | mismatch（思考截断） |
| qwen3-0.6b（BF16） | llama.cpp | cpu | 可用 | 10,082 | **5.246** | 1,243,136,000 | 1,517,113,344 | mismatch（思考截断） |
| qwen3.5-4b（Q8_0） | llama.cpp | cpu | **不可用** | — | — | — | — | 引擎没能出结果 |
| minicpm5-2b（F16） | llama.cpp | cpu | **不可用** | — | — | — | — | 引擎没能出结果 |
| minicpm5-2b（Q8_0） | llama.cpp | cpu | **不可用** | — | — | — | — | 引擎没能出结果 |
| minicpm5-2b（Q8_0） | llama.cpp | cpu（**实验档**：预算抬到 13,000 MB） | 可用 | 4888 | **9.129** | 2,719,133,696 | 2,839,949,312 | pass |
| qwen2.5-0.5b-instruct（Q8_0） | llama.cpp | **vulkan** | **部分可用（回落 CPU）** | 1710 | 24.502 | 718,409,728 | 782,204,928 | pass |
| qwen3-0.6b | candle | cpu | 可用 | 1523 | **4.86** | 2,471,645,184 | 3,616,993,280 | mismatch（思考截断） |
| qwen2.5-0.5b | candle | cpu | 可用 | 1196 | **6.265** | 2,029,867,008 | 2,994,876,416 | pass |

（报告原件：`benchmark/reports-neuron-android/20261207T184500/neuron-android-report.json` ＋ 同目录 `.md`；本轮用的子矩阵：`benchmark/suites/neuron-android-bench-local.json` ⇒ 闸 `check-neuron-android-report --matrix <子矩阵> --report <报告> --allow-subset` EXIT=0。）

**❹ 三个「不可用」格的真因：挡住它们的**不是机器，是调度器的估算**

- 三个格子的原话是同一条：`HTTP 400 model_too_large` —— 「model 'minicpm5-2b-q8_0' needs ~10,400,000,000 bytes which exceeds the scheduler memory budget of 9,350,338,960 bytes」；
- 设备实测 `Total RAM: 11,413,988K` ⇒ 默认预算＝总内存的 80% ＝ **9.35 GB**；
- 而 **minicpm5-2b 的 Q8_0 文件只有 2,679,712,704 B（2.68 GB）**、qwen3.5-4b 的 Q8_0 只有 4,482,403,488 B（4.48 GB）⇒ ⇒ **估算比真实占用大了 3–5 倍**；
- 根因：调度器按**参数量**估（**不认 GGUF 的量化档**）⇒ ⇒ 权重形态不参与估算；
- **实验档**（`NEURON_SCHEDULER_BUDGET_MB=13000`）把预算抬到 13 GB 后，**同一枚 minicpm5-2b-q8_0 真的跑起来了**（TTFT 4888 ms · 9.129 tok/s · 正确性 pass）⇒ ⇒ **病根确认是估算，不是这台机器装不下**。

**❺ 量化档不只是快慢，还是**对错*** —— 这一轮最该记住的一条

| 模型 | 量化档 | tok/s | 数字题（17+25） |
|---|---|---|---|
| qwen2.5-0.5b-instruct | **Q4_K_M** | 28.281 | **42（对）** |
| qwen2.5-0.5b-instruct | **Q4_0** | 26.435 | **32（错！）** |
| qwen2.5-0.5b-instruct | **Q8_0** | 26.048 | **42（对）** |

- ⇒ ⇒ **Q4_0 这一档在同一枚模型上把答案算错了**（答 32，正确答案 42）⇒ ⇒ 端侧选量化档**不能只看 tok/s**：最粗的 4-bit（Q4_0，无分组 scale）会把小模型的算术能力打坏 ⇒ ⇒ **选 Q4_K_M**（28.281 tok/s 且答对，既比 Q8_0 快又比 Q4_0 准）；
- ⇒ ⇒ Qwen3-0.6b 的两个 mismatch **不是**算错：它的输出开头是 `<think>` 思考段，**64 token 的上限先被思考吃掉** ⇒ ⇒ 数字题的答案被截断 ⇒ ⇒ 报告记 `mismatch` ＋ 原文 ⇒ ⇒ ⚠️ **思考型模型在这一套口径下（max_tokens=64）答不出题** ⇒ ⇒ 跨腿比较**速度可以比、正确性要另算**。

**❻ 量化与 dtype 分栏（两套口径，不许混）**

| 腿 | 口径 | 本轮读到的档 | 读数 |
|---|---|---|---|
| llama.cpp（GGUF） | **量化档** | Q4_K_M / Q4_0 / Q8_0 / BF16 / F16 | 同模型 qwen2.5-0.5b：Q4_K_M **28.281** ＞ Q4_0 **26.435** ＞ Q8_0 **26.048** tok/s（差 ~8%）；qwen3-0.6b：Q8_0 **25.713** vs BF16 **5.246** ⇒ ⇒ **BF16 在 CPU 上慢 4.9×**（端侧别用 bf16 权重） |
| candle（safetensors） | **dtype**（**不是**量化） | f32（本轮两枚都是 f32 默认档） | qwen2.5-0.5b **6.265** / qwen3-0.6b **4.86** tok/s ⇒ ⇒ candle 这一腿**不读 GGUF 的量化档** ⇒ ⇒ 两栏不可混看 |
| MNN（.mnn） | 既不是量化也不是 dtype（**图 ＋ 分离权重**） | — | 上一轮：qwen2.5-1.5b 的 .mnn 四件套，cpu **31.915** tok/s（vulkan/opencl/npu 三档**都回落 CPU**） |

### 8.7 第六轮（2026-12-07 19:00–19:30）：渠道那一跳补上 ＋ 调度器估算修完 ＋ 三格重跑

这一轮做三件事：① 把 MNN 与 llama.cpp 两条腿**接进产品渠道**（App 侧那一跳 ＋ 矩阵口径）；② 修**调度器的权重估算**（GGUF 走盘上真实字节）；③ 在 Z Fold 5 上**重跑**受影响的格子。

**❶ 渠道那一跳（端脑 → 大脑 → 产品 profile）**

| 跳 | 改了什么 | 证据 |
|---|---|---|
| 端脑（telencephalon） | 新增 `mnn` / `llamacpp` 两个转发 feature（`Cargo.toml`） | 这两行在 HEAD 的 `Cargo.toml` 里**没有** ⇒ ⇒ 这一跳是**新补的** |
| 大脑（encephalon） | 同名两个转发 feature ＋ **并进 `mobile-base`**（发行脚本只传 `mobile-memory` ⇒ ⇒ 档位不在 profile 里＝那条腿根本没编） | 闸 G29「渠道声明的档 ⇒ 构建路径真的启用它（经 manifest 的 feature 图解析）」绿 |
| 渠道表 | `mobile-android` 的 `features` ＋ `neuron_features` 各补 `mnn`／`llamacpp`；删 `known_gaps.mobile-mnn-hop` ＋ `mobile-llamacpp-hop` | 闸 G20「known_gaps 里记的没接必须**真的**没接」绿 ⇒ ⇒ 两个 gap 现在真的接上了 |
| 矩阵 | 后端级 `bench_features` 改成**逐档**声明：MNN 的 `mnn-device=opencl/vulkan/npu` 三档带 `mnn-vulkan`，`cpu` 档不带 | 矩阵 496 格，`product_channel_ready` **493/496**（剩下 3 格就是 MNN 那三个加速档） |

⚠️ **`mnn-vulkan` 不进产品渠道**（仍是 bench 侧那一档），三条理由：① 那条加速路径**没有一格真跑在 GPU 上的读数**（三档都回落 CPU）；② 它要求 NDK API 24（libvulkan 桩库）⇒ ⇒ 会抬高整个 App 的 minSdk（产品级决定）；③ 体积。⇒ ⇒ manifest 里**不加** `mnn-vulkan` 转发 feature（防止误开）。

**❷ 产物层取证（aarch64-linux-android）**

| 产物 | 字节 | 静态符号 | 动态依赖 |
|---|---|---|---|
| candle ＋ llamacpp | 32,836,552 | llama／ggml 符号 **6,905** 个 ⇒ ⇒ llama.cpp **静态**编进去了 | `libc++_shared.so`／`libdl.so`／`libm.so`／`libc.so` —— **没有** libMNN*.so |
| 只有 llamacpp | 21,222,840 | llama／ggml **6,852** | 同上 ⇒ ⇒ candle 这一腿占 11.6 MB |
| candle ＋ MNN（MNN_VULKAN=ON） | 30,720,376 | MNN 符号 **6,372** 个 ⇒ ⇒ MNN 的 C++ **静态**编进去了 | 同上 ⇒ ⇒ **没有** libMNN*.so |
| candle ＋ MNN（MNN_VULKAN=OFF） | 30,670,432 | MNN 符号 **6,372** | 同上 |

⇒ ⇒ 「宿主 APK 不带 libMNN*.so」这条硬约束在**产物层**成立（MNN 的 C++ 静态编进 neuron 的 .so）⇒ ⇒ 宿主只走 neuron 的对外接口这条纪律不用改。⚠️ **宿主整包（APK／桌面 exe）这一轮没重出** ⇒ ⇒ 「渠道带上了」目前证到**声明层 ＋ 闸层 ＋ neuron 产物层**，没证到**整包装机**。

**❸ 估算修完的真机读数（Z Fold 5，默认预算）**

| 格子 | 修完前 | 修完后 | 常驻 / 峰值 | 正确性 |
|---|---|---|---|---|
| `minicpm5-2b-q8_0@llamacpp/device=cpu` | 估算 ~10.4 GB ＞ 预算 ⇒ **不可用** | **可用** · TTFT 3,151 ms · 13.477 tok/s | 2,596 MB / 2,711 MB | pass（答 42） |
| `qwen3.5-4b-q8_0@llamacpp/device=cpu` | 估算 20.8 GB ＞ 预算 ⇒ **不可用** | **可用** · TTFT 9,411 ms · 5.552 tok/s | 4,332 MB / 4,508 MB | mismatch（思考型模型，答案被 `<think>` 吃掉） |
| `minicpm5-2b@llamacpp/device=cpu`（F16） | 估算 ~13.1 GB ＞ 预算 ⇒ **不可用** | **可用** · TTFT 11,189 ms · 4.628 tok/s | 4,820 MB / 4,942 MB | pass（答 42） |

⚠️ **读数纪律**：三格都是**点名重跑**（`--rerun`）合并进上一份报告（`benchmark/reports-neuron-android/20261207T184500/`）⇒ ⇒ 每一行的读数都来自**它自己那一轮**，没有手改数字。

### 8.8 第七轮（2026-12-09）：向量化这一族上真机 ＋ 加载／维度／相似度三类读数

这一轮跑的不是 LLM，而是**向量化**（embedding）⇒ ⇒ 读数面是**加载 / 维度 / 相似度**
⇒ ⇒ TTFT、tok/s 那几格**不适用**（**不是**「没测到」，是**那一族没有那两格**）。

**❶ 为什么绕开 bench 框架**：矩阵里 android 格的形状是 LLM（chat/completions、TTFT/tok-s、正确性打分）
⇒ ⇒ 为向量化去改共享框架动静太大 ⇒ ⇒ 改为**在设备侧起独立 neuron 实例**（正是 android 格 reason 里写的
「bench 侧用独立 neuron 实例」）⇒ ⇒ 经 `adb forward` 打 HTTP ⇒ ⇒ 设备与宿主**跑同一份探针脚本**
⇒ ⇒ 口径同源，不靠手抄对比。

**❷ 交叉编译：bionic 没有 `posix_madvise`**（配方已进仓：`neuron/scripts/build-neuron-android.sh`）

| 坑 | 现象 | 真因 | 修法 |
|---|---|---|---|
| ① 编译直接红 | `use of undeclared identifier 'posix_madvise'`（llama.cpp 的 `src/llama-mmap.cpp`） | 那三个 `posix_madvise` / `POSIX_MADV_*` 是 **glibc 扩展**，Android 的 bionic **没有** | `CFLAGS`/`CXXFLAGS` 里加 `-Dposix_madvise=madvise -DPOSIX_MADV_WILLNEED=MADV_WILLNEED -DPOSIX_MADV_RANDOM=MADV_RANDOM` |
| ② 只换 toolchain 文件**不生效** | 同一个错还在 | **`CMAKE_C_FLAGS` 是 cmake 的缓存变量** ⇒ ⇒ 缓存存在时改环境变量**不生效** ⇒ ⇒ 必须清掉那份缓存 | 删 `<target>/release/build/llama-cpp-sys-2`（**只是构建缓存**） |
| ③ 自定义 cmake toolchain 包装文件是**装饰品** | —— | `llama-cpp-sys-2` 的 build.rs **自己**把 `-DCMAKE_TOOLCHAIN_FILE=<NDK>/build/cmake/android.toolchain.cmake` 传给 cmake ⇒ ⇒ 你设的 `CMAKE_TOOLCHAIN_FILE` 被**静默覆盖** ⇒ ⇒ 包装文件里的 `add_compile_definitions` 一次都没跑（实测：CMakeCache.txt 里记的是 NDK 那一份） | 宏**只能**走 `CFLAGS` 这条路 |
| ④ 设备没有 `libc++_shared.so` | 服务起不来 | Android 15 的 `/system/lib64/` 里没有 | 推 NDK 那一份 ＋ `LD_LIBRARY_PATH=.` |

⇒ ⇒ **产物**：`neuron_server` **33,206,488 B** ＋ `gguf_embedding_probe` **11,219,504 B**
（aarch64-linux-android / `--no-default-features --features candle,llamacpp`）。

**配方自证（不是「脚本看着对」，是**跑出来**）**

| 检查 | 手段 | 读数 |
|---|---|---|
| 干净目录重编 | `CARGO_TARGET_DIR=<全新目录> bash scripts/build-neuron-android.sh --offline` | **6 分 44 秒**编完 ⇒ ⇒ 两个产物都出来 |
| 编出来的是不是跑测那一份 | sha256 比对 | `neuron_server` **CA6D8258C1AED909…** ＋ `gguf_embedding_probe` **1AFF8FD1D27019D3…** ⇒ ⇒ 与真机读数用的那两份**逐字节相同**（不是「大小一样」） |
| 新产物推回真机 | 同一份探针脚本 | 余弦**逐位相同**：Qwen3 `0.88984194 / 0.65444522 / 0.21226661 / 0.18014448 / 0.30009286`；WeMM `0.89749959 / 0.60284425 / −0.0315132 / 0.11374699 / 0.01556392` ⇒ ⇒ 维度 1024 / 2048、图像令牌 70 / 72 也一致 ⇒ ⇒ **报告里的读数就是这份配方编出的那份产物的读数** |
| 重跑的加载耗时 | 同口径 | 冷加载＋首发 Qwen3 **512.68 ms**、WeMM **1412.86 ms**；稳态 **240.12 / 559.5 ms**；图像 **6489.85 / 6860.34 ms** |

⇒ ⇒ **这一轮没有任何「工具链包装文件」参与** ⇒ ⇒ 真正承重的是 `CFLAGS` 那三个宏 ＋ **干净的 cmake 缓存**。


**❸ 真机读数（Z Fold 5 / SM-F946U / Android 15；每档一次**冷进程**；余弦用固定 5 句成对算）**

| 模型 | 档 | 状态 | 冷加载＋首发 | 稳态中位 | 维度 | L2 | 令牌 | 常驻 RSS | 峰值 RSS | 加速档真生效 |
|---|---|---|---|---|---|---|---|---|---|---|
| `Qwen/Qwen3-Embedding-0.6B-GGUF` | device=cpu | 可用 | 585.41 ms | 235.05 ms | 1024 | 1.000000 | 3 / 22 | 682,909,696 B | 921,292,800 B | ✔ |
| `Qwen/Qwen3-Embedding-0.6B-GGUF` | device=vulkan | **部分可用（回落 CPU）** | 515.34 ms | 225.19 ms | 1024 | 1.000000 | 3 / 22 | 682,405,888 B | 920,801,280 B | ✖ |
| `lainsoykaf/WeMM-Embedding-2B-GGUF` | device=cpu | 可用 | 1383.41 ms | 510.17 ms | 2048 | 1.000000 | 7 / 70 / 72 | 3,965,263,872 B | 4,029,296,640 B | ✔ |
| `lainsoykaf/WeMM-Embedding-2B-GGUF` | device=vulkan | **部分可用（回落 CPU）** | 1446.54 ms | 554.77 ms | 2048 | 1.000000 | 7 / 70 / 72 | 3,964,694,528 B | 4,028,686,336 B | ✖ |

⚠️ WeMM 那两行的常驻 RSS 是**两族都在盘上**时的读数（先加载 Qwen3，再加载 WeMM 2.55 GB ＋ 投影器 0.67 GB）
⇒ ⇒ **不是**「只装 WeMM」的占用。
⚠️ **显存是实测的 0**（进程不在 `dumpsys gpu` 的 per-proc 列表里）⇒ ⇒ 不是估算。

**❹ 相似度（固定 5 句，成对余弦）**

| 模型 | s1·s2 | s1·s3 | s1·s4 | s1·s5 | s4·s5 |
|---|---|---|---|---|---|
| Qwen3（纯文本） | 0.88984 | 0.65445 | 0.21227 | 0.18014 | 0.30009 |
| Qwen3（带 instruction） | 0.91945 | 0.72819 | 0.10365 | 0.09301 | 0.12845 |
| WeMM | 0.89750 | 0.60284 | −0.03151 | 0.11375 | 0.01556 |

⇒ ⇒ **`device=cpu` 与 `device=vulkan` 两行逐位相同** ⇒ ⇒ 这正是「回落 CPU」该有的样子（两档跑的是同一件事）。

**❺ 对账（同一把尺：仓内 `scripts/compare-embedding-vectors.py`）**

| 模型 | 形状 | 设备 vs 宿主 | 设备 vs 上游 HF | 令牌（两侧逐字一致） |
|---|---|---|---|---|
| Qwen3 | text | 0.999761 | 0.999650 | 3 |
| Qwen3 | text_instruct | 0.999453 | 0.999063 | 22 |
| WeMM | text | 0.999837 | 0.999628 | 7 |
| WeMM | image_only | 0.999791 | 0.999029 | 70 |
| WeMM | image_text | 0.999761 | 0.999347 | 72 |

⇒ ⇒ 令牌数**逐字一致** ⇒ ⇒ 比的是同一个口径；残差由量化主导 ⇒ ⇒ **arm64 产物不是漂移源**。

**❻ 这一轮**没有**证明的（不许外推）**

- **加速档**仍然是回落 CPU（llama.cpp 这一版没有 Vulkan 后端）⇒ ⇒ 与 §8.6／§8.7 同一结论，**没有**新的加速读数；
- 这一轮**没有** app 内那条路（release 包私有目录不可写）⇒ ⇒ 读数取自 bench 侧独立实例（`/data/local/tmp/neuron-bench`）⇒ ⇒ 与矩阵里 android 格的 `needs-device-weights` 是同一件事的两面；
- **视频 / PDF** 那两个模态这一轮**没测**（设备目录报 `input_modalities = [text|image]`，而模型卡写的是 `[text|image|video|pdf]`）⇒ ⇒ 两轴不许混；
- 与宿主 Windows x86 的**速度**对照只当**量级**参考（宿主两轮冷加载 4.5–6.2 s ／ 17.2–18.1 s，抖动大）⇒ ⇒ 端侧快约一个数量级，但**不**报精确倍数。

**❼ 产物与闸**

- 报告：`benchmark/reports-neuron-android/20261209T173000/neuron-android-report.json` ＋ 同目录 `.md`（4 行：2 族 × device=cpu/vulkan）；
- 闸：`node scripts/check-neuron-android-report.mjs --matrix … --report … --allow-subset` **EXIT=0**（子集口径）⇒ ⇒ 读数面**按 capability 分派**：向量化这一族要 `embedding` 块（加载耗时／稳态耗时／维度／相似度／重复次数），LLM 那一族仍要 TTFT/tok-s ⇒ ⇒ 两个负控（抠掉 `embedding` 块、抠掉 `cosines`）各恰红一条 ⇒ ⇒ 改动真在承重。

## 9. 模型覆盖表（这一轮的重点：不再只对着一枚 qwen2.5 下判断）

**口径**：权重形态**分栏**（candle ＝ safetensors；llama.cpp ＝ GGUF；MNN ＝ 图 ＋ 分离权重）⇒ ⇒ 同一行里三栏的**量化口径不同**，不可横比字节数。

| 模型 | 权重形态 | candle（safetensors） | llama.cpp（GGUF） | MNN（.mnn） |
|---|---|---|---|---|
| qwen2.5-0.5b | safetensors / GGUF | 实现有 ＋ 权重有 → **实测**（f32，6.265 tok/s） | 实现有 ＋ 权重有 → **实测**（Q4_K_M 28.281 / Q4_0 26.435 / Q8_0 26.048） | 无实现 |
| qwen2.5-1.5b | safetensors / GGUF / .mnn | 实现有；权重未落本机（**未测**） | 权重有 → **实测**（Q4_K_M 11.524 tok/s） | 权重有（四件套）→ **实测**（四档） |
| qwen3-0.6b | safetensors / GGUF | 权重有 → **实测**（f32，4.86 tok/s） | 权重有 → **实测**（Q8_0 25.713 / BF16 5.246） | 无实现 |
| qwen3.5-4b | GGUF | **candle 腿明确不接**（`src/llm/candle_arch.rs:74`：Qwen3.5 的 text 塔嵌在 `text_config` 下，candle-transformers 没有那个模块） | 权重有（Q8_0 4.48 GB）→ **实测：可用**（2026-12-07 估算修完后重跑：TTFT 9,411 ms · 5.552 tok/s · 常驻 4,332 MB；修完前是「估算 20.8 GB ＞ 预算 9.35 GB」⇒ ⇒ 不可用） | 无实现 |
| minicpm5-2b | GGUF | 实现有（candle-transformers 支持 minicpm5-1b/2b）⇒ **缺权重**（主机上只有 GGUF） | 权重有（F16 / Q8_0）→ **实测：可用**（2026-12-07 估算修完后重跑：Q8_0 TTFT 3,151 ms · 13.477 tok/s · 常驻 2,596 MB；F16 TTFT 11,189 ms · 4.628 tok/s · 常驻 4,820 MB；修完前 Q8_0 被估成 10.4 GB、F16 被估成 13.1 GB ⇒ ⇒ 不可用） | 无实现 |
| minicpm5-1b | — | 实现有、**权重无** | — | — |
| unsloth/Qwen3.8-Flash-Next-GGUF | GGUF | — | 实现有、**权重装不下**（最小档 UD-IQ1_S 三片 66,375,142,785 B ≈ 66.4 GB；全仓 77 个文件 1,863,300,417,477 B） | — |
| Qwen/Qwen3.8-27B、Qwen3.8-Flash-Next | — | — | — | mistralrs 腿有实现，但**没有 Android 构建**（mistralrs 未编）⇒ 属「有实现、缺产物」 |
| 8 枚 CNN（squeezenet／squeezenetv1.1／mobilenet-v1／MobileNetV2／mobilenetV3／inception-v3／resnet-v2-50／nasnet） | .mnn（5,832–126,044 B） | — | — | **权重已在主机现成**，但 **MNN runtime 未实现图模型腿** ⇒ 记「**有权重缺实现**」，**不是缺权重** |

**四类分层（本轮口径）**

| 分层 | 这一轮归进来的 |
|---|---|
| ① 有权重 ＋ 有实现 | qwen2.5-0.5b（candle ＋ llama.cpp）、qwen2.5-1.5b（llama.cpp ＋ MNN）、qwen3-0.6b（candle ＋ llama.cpp）、qwen3.5-4b（llama.cpp，**估算修完后可用**）、minicpm5-2b（llama.cpp，**估算修完后 Q8_0／F16 都可用**） |
| ② 有权重 ＋ **缺实现** | 8 枚 CNN 的 .mnn（MNN 只有 LLM 腿，没有图模型腿） |
| ③ 有实现 ＋ **缺权重** | minicpm5-1b（哪条腿都没权重）、minicpm5-2b 的 candle 腿（要 safetensors，主机只有 GGUF）、mistralrs 腿的 Qwen3.8 家族（无 Android 产物）、unsloth Qwen3.8 GGUF（66.4 GB 装不下） |
| ④ 两头都缺 | `supported: false` 的条目（Qwen3.8-2.4T-A95B 等）—— neuron 自己就不支持 |
| ⑤ **单列：llama.cpp 腿 ＝「2026-12-07 起有渠道档位」** | neuron 侧 feature ＋ 运行时 ＋ **真机产物** ＋ **真机读数**全都有，**2026-12-07 把 App 那一跳补上了**（端脑／大脑两跳转发 ＋ `mobile-base` 蕴含）⇒ ⇒ 渠道表的 `neuron_features` 里**现在可以**写它（闸 G15 绿）⇒ ⇒ 但**加速档仍是 bench 侧**：产物里没有 Vulkan／CUDA 后端（见 §10 ❷） |

## 10. 结论（按 candle / llama.cpp / MNN 三腿重写，**不许**再只对着一枚 qwen2.5 下判断）

**❶ candle 腿 —— 出货带的一档（但**不再唯一**：2026-12-07 起 llama.cpp／MNN 也进了渠道）**

- 产品渠道 `mobile-android.neuron_features` 真带 candle ⇒ ⇒ 这是**出货能力**；⚠️ 但 2026-12-07 起另两腿也进了渠道（见 ❷ ❸）⇒ ⇒ 「只有 candle 是出货能力」这句**已过期**；
- Z Fold 5 / CPU / f32：qwen2.5-0.5b **6.265 tok/s**（常驻 2.03 GB）、qwen3-0.6b **4.86 tok/s**（常驻 2.47 GB）；
- ⚠️ **Android 上没有 candle 的加速档**：`device=vulkan` 在 `candle_runtime.rs:548` **静默**回落 CPU（连日志都没有）⇒ ⇒ 那一格只能记「不可用」，不是「没测」；
- ⚠️ f32 权重 ⇒ 内存吃紧；⚠️ 思考型模型（Qwen3）在 `max_tokens=64` 下答不出题（答案被 `<think>` 吃掉）。

**❷ llama.cpp 腿 —— 唯一能吃 GGUF 量化权重的一档，**2026-12-07 起进了产品渠道**

- **同一枚模型、同一台机**（这一轮最有说服力的两组对照）：
  - qwen2.5-0.5b：llama.cpp ＋ Q4_K_M **28.281 tok/s ＋ 常驻 0.53 GB** vs candle ＋ f32 **6.265 tok/s ＋ 常驻 2.03 GB** ⇒ **4.5× 快、常驻内存 1/3.8、峰值 1/5.0**；
  - qwen3-0.6b：llama.cpp ＋ Q8_0 **25.713 tok/s ＋ 常驻 0.68 GB** vs candle ＋ f32 **4.86 tok/s ＋ 常驻 2.47 GB** ⇒ **5.3× 快、常驻内存 1/3.6、峰值 1/3.8**；
- ⚠️⚠️ **这个倍数是「量化 GGUF ＋ llama.cpp」合出来的，不是「后端 A 比后端 B 快」的干净对照**（candle 那两枚是 f32 safetensors）⇒ ⇒ 要下「哪个后端更快」的结论，得**同形态同参数**再比一轮；
- ⚠️ **量化档会改答案**：Q4_0 把 17+25 算成 **32**（同一枚模型的 Q4_K_M / Q8_0 都答 42）⇒ ⇒ 端侧选档要同时看**速度与正确性**；
- ⚠️ **BF16 在 CPU 上慢 4.9×** ⇒ ⇒ 端侧别用 bf16 权重；
- ⚠️ **这一版产物里没有 Vulkan/CUDA 后端**（`strings` 查不到 `vkCreateInstance`）⇒ ⇒ `device=vulkan` 回落 CPU ⇒ 要在手机上吃到 Vulkan，得给 llama.cpp 补 `GGML_VULKAN`（neuron 侧要加 `llamacpp-vulkan` 那一档 feature）；
- ✅ **2026-12-07 起进了产品渠道**（端脑 ＋ 大脑两跳转发 feature ＋ `mobile-base` 蕴含）⇒ ⇒ 这些数字**不再只是** bench 侧能力；⚠️ 但**加速档仍是 bench 侧**：产物里没有 Vulkan／CUDA 后端 ⇒ ⇒ `device=vulkan` 那一格回落 CPU；

**❸ MNN 腿 —— 唯一带 C++ 加速档的一档，但上一轮实测三档都回落 CPU**

- 同一台机：qwen2.5-1.5b 的 .mnn，cpu **31.915 tok/s**（三腿里最快的 CPU 读数）；
- ⚠️ **vulkan / opencl / npu 三档都回落 CPU**（`dumpsys gpu` 的 per-proc 列表里没有这个进程）⇒ ⇒ 「档位存在」≠「后端生效」；
- ⚠️ 权重必须**四件套同目录**（`llm.mnn` ＋ `llm.mnn.weight` ＋ `tokenizer.mtok` ＋ `config.json`）；
- ✅ **2026-12-07 起 App 那一跳补上了**（端脑 ＋ 大脑两跳转发 ＋ `mobile-base` 蕴含）⇒ ⇒ 渠道表里现在写 mnn（`known_gaps.mobile-mnn-hop`／`mobile-llamacpp-hop` 两个 gap 都已删除）；
- ⚠️ **「三档回落 CPU」有两层根因（2026-12-07 产物层取证）**：① `MNN_OPENCL=OFF` ⇒ ⇒ opencl 那一档**连后端都没编**；② `MNN_VULKAN=ON` 确实编进了 `libMNN.a`（**1,125** 个 Vulkan 符号）⇒ ⇒ 但**最终产物里一个 Vulkan 符号都没有**（链接器把没被引用的那一段整段丢掉）⇒ ⇒ neuron 的 MNN 运行时**没有引用** MNN 的 Vulkan 后端 ⇒ ⇒ 这一档拿不到加速；

**❹ 调度器的估算：这一轮**已修**（原先不看权重形态）**

- 病灶：它把 **2.68 GB 的 Q8_0 GGUF** 判成「要 ~10.4 GB，装不下」（估算比真实占用大 3–5 倍）⇒ ⇒ 端侧凡是走 GGUF 的模型，**都会先被这道门挡一次**；实验档（`NEURON_SCHEDULER_BUDGET_MB=13000`）把预算抬到 13 GB 后同一枚模型才跑起来 ⇒ ⇒ **病根是估算，不是这台机器**；
- 修法（neuron 仓）：① **GGUF 走盘上真实文件字节**（`llamacpp_runtime.rs` 的 `gguf_bytes_on_disk`：单文件取长度，分片集按同前缀求和）× 开销系数 1.3；② safetensors／图模型**保持既有表口径**；③ 参数量启发式**按权重形态取 bytes/param**（F32 4.0／F16 2.3／BF16 2.0／Q8 1.4／Q5 1.1／Q4 1.0／Q3 0.7／Q2 0.5）⇒ ⇒ 量化 id 不再按 f32 计价；④ **artifact 优先于表**（同一个 id 在两条腿上的形态不同 ⇒ 表按 id 键会串味）；⑤ 客户端的置灰视图与准入门**同一把尺**（`state.rs` 的 `memory_fit_for` 用 `estimate_for_with_artifact`）；
- 修完在 Z Fold 5 重跑三格（**默认预算**，产物＝llamacpp 版 `neuron_server` 32,836,552 B）：**minicpm5-2b-q8_0 ⇒ 可用**（TTFT 3,151 ms · 13.477 tok/s · 常驻 2,596 MB）、**qwen3.5-4b-q8_0 ⇒ 可用**（TTFT 9,411 ms · 5.552 tok/s · 常驻 4,332 MB）、**minicpm5-2b（F16）⇒ 可用**（TTFT 11,189 ms · 4.628 tok/s · 常驻 4,820 MB）⇒ ⇒ 「修完仍不可用」这一格**不存在**，三条全部转绿；

**❺ 选型结论（今天能落地的）**

| 想要 | 选哪一腿 | 前提 |
|---|---|---|
| 出货能用 | **candle** | 产品渠道今天就带它 |
| 端侧跑量化权重（省内存 ＋ 省流量） | **llama.cpp** | ✅ 已接进产品渠道（2026-12-07）；⚠️ Vulkan 后端还得自己编（neuron 没有 `llamacpp-vulkan` 那一档）；⚠️ 量化档要选 **Q4_K_M**（Q4_0 会算错） |
| 要 C++ 加速档 | **MNN** | ✅ App 那一跳已转发（2026-12-07）；⚠️ 但**今天没有任何一档真跑在加速后端上**（opencl 连后端都没编；vulkan 那一段被链接器丢掉）⇒ ⇒ 先修后端接线，再谈加速读数 |
| 跑 Qwen3.5-4B 这类新架构 | **llama.cpp** | candle 腿明确不接；✅ 调度器估算**这一轮已修**（GGUF 按盘上字节估）⇒ ⇒ 不再需要抬预算 |

⚠️ **三档的数字都带出处**：2026-12-07 起三档**都在产品渠道里**（candle ＋ llama.cpp ＋ MNN）⇒ ⇒ 这些读数可以说成「出货能力」；但 ⚠️ **加速档仍不许当出货能力**：llama.cpp 的 `device=vulkan` 回落 CPU，MNN 的 opencl／vulkan／npu 三档都回落 CPU ⇒ ⇒ 「档位存在」≠「后端生效」。

**❻ 向量化这一族（2026-12-09 新增的一格）**

- 矩阵与 bench 框架的形状是 LLM ⇒ ⇒ 这一族走的是**独立 neuron 实例 ＋ HTTP 探针**（见 §8.8）⇒ ⇒ 读数落在**同一份**报告结构里（4 行：2 族 × device=cpu/vulkan）；
- 两族在 Z Fold 5 上**可用**：Qwen3 冷加载＋首发 **585.41 ms** ／ 稳态 **235.05 ms** ／ **1024 维**；WeMM **1383.41 ms** ／ **510.17 ms** ／ **2048 维**（图像那条路 6640.99 ms ／ 7052.21 ms）⇒ ⇒ **端侧向量化是毫秒级**；
- 对账：设备 ↔ 上游 HF 全部 **≥ 0.9990**（令牌数逐字一致）⇒ ⇒ **arm64 产物不是漂移源**，残差由量化主导；
- ⚠️ **加速档同样回落 CPU**（llama.cpp 这一版没有 Vulkan 后端）⇒ ⇒ 「档位存在」≠「后端生效」这条**对向量化一样成立**；
- ⚠️ 部署面**窄于**模型卡：WeMM 的部署形态只服务 **文本＋图像**（模型卡写的是 文本／图像／视频／pdf）⇒ ⇒ 两轴不许混。
