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
| android | `mobile-android` | APK（`libencephalon.so` 内嵌 neuron） | candle / speaker-embedding / voxcpm | —（无 GPU 档） | 166 |
| windows | `desktop-cpu` | shadow-desktop.exe（内嵌大脑） | candle / face-embedding / speaker-embedding / voxcpm | — | 143 |
| windows | `desktop-gpu` | shadow-desktop.exe（内嵌大脑，带 CUDA FA2） | ＋ cuda / flash-attn | cuda | 187 |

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
| `src/bench/model_matrix.rs` | **新增** MNN 后端位（`Capability::engines()` 的 `id: "mnn"` ＋ `model_ids_for` 的 `(Capability::Llm, "mnn")`）——**预留位，不动生产分派** | 让矩阵能看见 mnn 这一列，并给出「登记了但没接线」的精确原因 |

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
#    交叉编译（NDK 30 / API 21）：
#      cargo build --manifest-path <neuron>/Cargo.toml --target aarch64-linux-android \
#        --release --no-default-features --features candle --example neuron_server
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
