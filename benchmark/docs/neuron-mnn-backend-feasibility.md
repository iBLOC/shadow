# 可行性评估：在 neuron 内部用 Rust FFI 绑定 MNN，做成一个新后端（engine_impl）

> 日期：2026-12-07 · 状态：**评估完成；结论＝分三档，图模型可行、LLM 可行但更贵、NPU 被权限挡死**
> 评估人：shadow 工作树 `C:\Projects\iBLOC\shadow\.worktrees\feat-auto-20261207-48902c71`
> 被评估的仓（**在 shadow 之外**）：`C:\Projects\iBLOC\neuron`

## 0. 结论（一句话 + 三条要点）

**结论：可行 —— 但要分三档说，且「绑现成 .so」这个前提是错的：MNN 的 C ABI 不存在于上游，
只存在于 `mnn-rs` 自带的 C++ shim ⇒ ⇒ 落地代价里必有一套 C++ 构建。**

1. ✅ **图模型（vision / ocr）那一档：可行。** crates.io 上 `mnn-rs` / `mnn-rs-sys` 0.1.7 绑的
   正是 MNN 的 Interpreter / Session / Tensor / ImageProcess / RuntimeManager 面
   ⇒ ⇒ 代价＝**MNN 的 C++ 编进 neuron ＋ 自己写（或用 crate 的）shim ＋ ONNX→`.mnn` 转换管线**
   ＋ **权重已有现成样例**（8 枚 CNN 模型 + 1 套 LLM 两件套，都在 `bench-tools` 里）。
2. ⚠️ **LLM 那一档：不再是「不可能」，而是「可行但更贵」。**
   ⇒ ⇒ **旧文档那条「绑定面里没有任何 LLM 相关项 ⇒ LLM 纯 Rust 不可行」是错的，本条已改正**
   （见 §1.2 的逐条反证）。但它不是「零成本绑现成 .so」：**crate 的 `llm` feature 背后仍是
   MNN 的 C++ 引擎**（`MNN::Transformer::Llm`）⇒ ⇒ 落地仍要编 MNN C++ 进 neuron
   ＋ 权重走 `.mnn` 两件套 ＋ **token 口径要另接一条映射**（详见 §2.2 的真实代价）。
3. ⛔ **NPU/QNN 那一轴在这台基准机上测不出来**（与绑定工作无关，是设备权限位问题）：
   `/dev/adsprpc-smd` 权限位 `crw-rw-r--` ⇒ app 域与 shell 域都开不了 DSP 节点
   ⇒ ⇒ 无论走 MNN 还是 ORT，NPU 那一格都只能记「**未测到 ＋ 原因**」。

## 1. 证据（每条都带来源；不确定的写「未找到」）

### 1.1 neuron 仓今天有没有 MNN

| 查什么 | 读数 | 来源 |
|---|---|---|
| Cargo.toml 里的 mnn feature / 依赖 | **没有**（一条都没有） | `C:\Projects\iBLOC\neuron\Cargo.toml` |
| src 里的 mnn 实现 | **没有** | `C:\Projects\iBLOC\neuron\src\**` |
| 但仓库**自己**已经把 mnn 列成对照后端 | `- **mnn**: Alibaba MNN. v1.0: stub (binding not yet wired).` | `C:\Projects\iBLOC\neuron\src\bin\compare_report.rs:90` |

⇒ ⇒ **「mnn 是 neuron's 计划内后端」这件事，仓库自己写着**；只是绑定从没接。

### 1.2 ⚠️ 旧文档那条错结论的**逐条反证**（本次评估的**头号修正**）

> **旧文档写的（错）**：「⚠️ 绑定面里没有任何 LLM 相关项（docs.rs 的 item 清单里只有 Interpreter /
> Session / Tensor / ImageProcess / RuntimeManager 这些**图模型**的东西）⇒ ⇒ 这就是「LLM 那一档
> 纯 Rust 不可行」的**直接证据**」。**⇒ ⇒ 本条已改正：这条论据不成立。**

| 查什么 | 实测读数 | 来源 |
|---|---|---|
| `mnn-rs-sys` 0.1.7 的 `lib.rs` 里有没有 LLM 面 | **有** —— `#[cfg(feature = "llm")]` 门控的完整 LLM C ABI | docs.rs `mnn-rs-sys` 0.1.7 `src/mnn_rs_sys/lib.rs.html` |
| 具体有哪些 LLM 函数 | `mnn_llm_create` / `mnn_llm_load` / `mnn_llm_response_text` / `mnn_llm_response_messages` / `mnn_llm_generate_tokens` / `mnn_llm_generate_init` / `mnn_llm_generate_step` / `mnn_llm_tokenizer_encode` / `mnn_llm_apply_chat_template` / `mnn_llm_set_config` / `mnn_llm_dump_config` / `mnn_llm_reuse_kv` / `mnn_llm_get_status` / `mnn_llm_get_context`（**20 个名字逐个核对，全部存在**） | 同上 |
| 结构体 / 状态常量 | `MNNLlmContext` 结构 ＋ `MNN_LLM_STATUS_*`（NOT_LOADED / RUNNING / NORMAL_FINISHED / MAX_TOKENS_FINISHED / USER_CANCEL / INTERNAL_ERROR / TIMEOUT） | 同上 |
| 图模型那一面的函数 | `mnn_interpreter_create_from_file` / `mnn_interpreter_create_session` / `mnn_interpreter_run_session` / `mnn_tensor_get_host_data` / `mnn_image_process_convert` / `mnn_runtime_manager_create` | 同上 |
| `extern "C"` 段总函数数 | **88 个 `pub fn`**（图模型 ＋ LLM 合起来） | 同上 |
| 安全封装 crate `mnn-rs` 有没有 LLM 模块 | **有** —— `src/llm.rs`，同样 `#[cfg(feature = "llm")]` 门控 | github.com/wapznw/mnn-rs `src/lib.rs` / `src/llm.rs` |

⇒ ⇒ **旧结论的病根找到了**：docs.rs 的文档构建档是 `features = ["cpu"]` ＋
`no-default-features = true`（见 `mnn-sys/Cargo.toml` 的 `[package.metadata.docs.rs]`）
⇒ ⇒ **`llm` 门控的那一段根本没进文档构建** ⇒ ⇒ 「item 清单里没有 LLM 项」是
**文档构建档的假象**，不是 crate 的事实 ⇒ ⇒ **用 docs.rs 的 item 清单反推 crate 能力，
在这个 crate 上恰好踩中了一个 feature 门控的坑。**

⚠️ **但「有 LLM C ABI」≠「零成本绑现成 .so」** —— 见 §1.3 与 §1.4：
**那套 C ABI 的实现落在 MNN 的 C++ 上**，所以这条路是「把 MNN 的 C++ 编进 neuron」，
不是「绑一个现成的 .so」。

### 1.3 那套 C ABI 从哪来？⇒ ⇒ **不是上游 MNN 导出的**

| 查什么 | 实测读数 | 来源 |
|---|---|---|
| 上游 MNN 源码里有没有这套 C ABI | **零命中** —— 全树 grep `MNNInterpreterCreate` / `MNN_C_API` / `MNNExpressInit` **0 命中** | `C:\Projects\iBLOC\bench-tools\mnn-src`（MNN master，gitee.com/mirrors/MNN.git，commit `b6cb126061d71d4f29ddd67e3bce50c0860afbfc`，2026-11-06） |
| `include/MNN/` 下有没有 C 包装头 | **没有** —— 只有 C++ 头（Interpreter.hpp / Tensor.hpp / ImageProcess.hpp / MNNForwardType.h / MNNDefine.h …） | 同上 |
| 那 crate 自带了什么 | **自带 C++ shim** —— `mnn-sys/wrapper/` 下有 `mnn_wrapper.cpp` / `mnn_llm_wrapper.cpp` / `mnn_module_wrapper.cpp` ＋ 三个 `.h` | github.com/wapznw/mnn-rs `mnn-sys/wrapper/` |
| shim 的实现落在哪 | `mnn_llm_wrapper.cpp` `#include <llm/llm.hpp>` ⇒ ⇒ 直接包 `MNN::Transformer::Llm` / `MNN::Transformer::Embedding` / `minja::chat_template` | 同上 |
| shim 怎么进产物 | build.rs 用 `cc::Build`（`.cpp(true)`）**本地编译** wrapper 源码，并 include MNN 的头 | `mnn-sys/build.rs` |

⇒ ⇒ **那 88 个 `mnn_*` 小写符号是「crate 自带的 C++ shim 导出」的，不是上游 MNN 直接导出的**
⇒ ⇒ **代价表上必须有一行「MNN 的 C++ 编进 neuron」**（无论走 crate 还是自己写一层薄 shim，
都躲不掉这一步 —— 上游根本没有 C ABI）。

### 1.4 绑定的**链接符号是自定义小写名** + 构建形态

| 查什么 | 实测读数 | 来源 |
|---|---|---|
| 链接符号命名 | **全小写下划线**（`mnn_interpreter_create_from_file` 等），**不是**上游惯用的 `MNNInterpreterCreate` | docs.rs `mnn-rs-sys` 0.1.7 |
| build 依赖 | `cc`（必需）＋ `pkg-config`（必需）＋ `bindgen`(opt) ＋ `cmake`(opt) ＋ `flate2`(opt) ＋ `num_cpus`(opt) ＋ `tar`(opt) ＋ `ureq`(opt) | crates.io `/api/v1/crates/mnn-rs-sys/0.1.7/dependencies` |
| 默认 feature | `default = ["cpu", "static", "use-prebuilt"]` ⇒ ⇒ **默认走「下载预编译 MNN」**（`ureq`+`tar`+`flate2`＝拉 GitHub Release 的 `mnn-<target>.tar.gz`） | `mnn-sys/Cargo.toml` / `build.rs` |
| `build-from-source` feature | `cmake`+`num_cpus` ⇒ ⇒ 拉 MNN 源码用 cmake 自编（`MNN_SOURCE_PATH` / `target/mnn-source`） | 同上 |
| **无论走哪条路都躲不掉的** | **wrapper 的 C++ 一定要本地编**（`cc` 是无条件 build 依赖）⇒ ⇒ **一套 C++ 工具链是硬前提** | `mnn-sys/build.rs` |
| Android 交叉编译 | build.rs 要求 `ANDROID_NDK_HOME` 或 `NDK_HOME`，按 arch 选 `aarch64-linux-android` / `armv7-linux-androideabi` / `x86_64-linux-android` / `i686-linux-android`，并用 NDK 的 `llvm-ar` | 同上 |
| Release 资产清单里有没有 Android aarch64 | **有** —— `mnn-aarch64-linux-android.tar.gz` / `-opencl` / `-vulkan` 三个变体（**资产名存在**；**未下载验证内容**） | github.com/wapznw/mnn-rs releases API |
| 许可 | crate = `Apache-2.0 OR MIT`；MNN 本体 = Apache-2.0 | crates.io ＋ `mnn-src/LICENSE.txt` 首行 |

⇒ ⇒ **落地形态定死**：要么「下载预编译 MNN ＋ 本地编 C++ shim」，要么「拉源码 cmake 编 MNN ＋
本地编 C++ shim」⇒ ⇒ **两条都要 C++ 工具链**；后者还要额外接 `MNNConvert`（§1.7）。

### 1.5 ⚠️ 后端枚举**两套值对不上**（陷阱，必须钉住）

neuron 侧要暴露的那根加速轴（**纯文本，供别处「出处回源」直接引用**）：

MNN_FORWARD_CPU / MNN_FORWARD_OPENCL / MNN_FORWARD_VULKAN / MNN_FORWARD_NPU

| 来源 | 枚举值 |
|---|---|
| `mnn-rs-sys` 0.1.7（crate 的常量） | `MNN_FORWARD_CPU=0` / `MNN_FORWARD_AUTO=0` / `MNN_FORWARD_OPENCL=1` / `MNN_FORWARD_OPENGL=2` / `MNN_FORWARD_VULKAN=3` / `MNN_FORWARD_METAL=4` / `MNN_FORWARD_CUDA=5` / `MNN_FORWARD_NPU=6` |
| 上游 `include/MNN/MNNForwardType.h`（MNN master） | `MNN_FORWARD_CPU=0` / `MNN_FORWARD_AUTO=4` / `MNN_FORWARD_METAL=1` / `MNN_FORWARD_CUDA=2` / `MNN_FORWARD_OPENCL=3` / `MNN_FORWARD_OPENGL=6` / `MNN_FORWARD_VULKAN=7` / `MNN_FORWARD_NN=5` / `MNN_FORWARD_HEXAGON=10` / `MNN_FORWARD_QNN=16` |

⚠️ **四处硬冲突**：**OPENCL**（1 vs 3）、**VULKAN**（3 vs 7）、**CUDA**（5 vs 上游的 NN=5）、
**NPU**（crate 的 6 在上游是 OPENGL=6）⇒ ⇒ **绝不能把两边的数字当同一套**。
⇒ ⇒ **而且 crate 的 `AUTO=0` 与 `CPU=0` 撞值** ⇒ ⇒ 「自动选后端」在这套 crate 里是**假的**。

⇒ ⇒ **这正是被删掉的那条宿主 MNN 直连实现踩过的坑**：`mnn_runtime.dart` 里如果把数字写进
config 会**静默回落 CPU** ⇒ ⇒ 它当时是靠**字符串** `backend_type` 传后端的
（实测字符串常量：`cpu` / `opencl` / `vulkan` / `qnn`）
⇒ ⇒ **neuron 侧若走 crate，必须自己维护一张「crate 数字 ↔ 上游数字」的映射表，且不能信 `AUTO`。**

### 1.6 仓内曾随包的那 7 个 MNN `.so`（**现已随宿主直连链一起删除**）

来源：`git show HEAD:shadow-mobile/android/app/src/main/jniLibs/arm64-v8a/…`（HEAD = `ce980dfc`）

| 文件 | 字节 |
|---|---|
| `libMNN.so` | 2,353,760 |
| `libMNN_CL.so` | 2,079,120 |
| `libllm.so` | 976,736 |
| `libMNN_Express.so` | 751,944 |
| `libMNNOpenCV.so` | 264,424 |
| `libdiffusion.so` | 224,448 |
| `libMNNAudio.so` | 49,384 |
| **合计（7 枚 MNN 库）** | **6,699,816 B（6.39 MiB）** |
| （同目录）`libc++_shared.so` | 9,290,184 B —— **是 NDK 的 C++ 运行时，不是推理运行时** |

⚠️ **这份是 MNN 3.4.1**（真解析 HEAD blob 里的独立 NUL 结尾字符串 `"3.4.1"`；
`MNN::getVersion()` 直接返回 `MNN_VERSION`）⇒ ⇒ 而真机 bench 实测用的是 **MNN 3.6.2**
（`bench-tools/android-bench-payload/mnn/libMNN.so` 里是 `"3.6.2"`），**体积差一个数量级**：

| 文件（MNN 3.6.2，bench payload） | 字节 |
|---|---|
| `libMNN_CL.so` | 83,480,312 |
| `libMNN.so` | 74,825,120 |
| `libllm.so` | 27,439,104 |
| `libMNN_Express.so` | 20,613,624 |
| `libMNN_Vulkan.so` | 9,716,936 |
| **合计（5 枚运行时）** | **216,075,096 B（≈206 MiB）** |

⇒ ⇒ **真机性能读数不能外推到 3.4.1 那份瘦二进制**（两个变量同时变了：版本 ＋ 编译进去的后端集合）。

### 1.7 权重格式：`.mnn` 两件套（**这一条修正旧文档的前提**）

- 图模型：`inception-v3.mnn` 等 **8 枚现成样例**
  （`bench-tools/android-bench-payload/mnn-benchmodels/`：`inception-v3.mnn` 32,924 ／
  `mobilenet-v1-1.0.mnn` 8,476 ／ `MobileNetV2_224.mnn` 15,348 ／ `mobilenetV3.mnn` 85,252 ／
  `nasnet.mnn` 126,044 ／ `resnet-v2-50.mnn` 26,756 ／ `SqueezeNetV1.0.mnn` 8,536 ／
  `squeezenetv1.1.mnn` 5,832）⇒ ⇒ **旧文档写的「至少一枚 `.mnn` 权重（未找到）」是错的**。
- LLM：图 `llm.mnn` ＋ **分离权重** `llm.mnn.weight` ＋ `tokenizer.mtok` ＋ `config.json`
  （`bench-tools/android-bench-payload/models/qwen2.5-1.5b-mnn/`：
  `llm.mnn` 1,243,656 ／ `llm.mnn.json` 2,987,023 ／ **`llm.mnn.weight` 820,955,378** ／
  `tokenizer.mtok` 4,109,683）
- `config.json` 实测内容（逐字）：
  `{"llm_model": "llm.mnn", "llm_weight": "llm.mnn.weight", "backend_type": "cpu", "thread_num": 4, "precision": "low", "memory": "low", "tokenizer_file": "tokenizer.mtok"}`
  ⇒ ⇒ **必须与 config 同目录**（MNN 按 config 文件所在目录解析权重名 —— 宿主那套的注释也这么写）
- **ONNX → `.mnn` 有官方管线**：`MNNConvert`（Host 侧从 MNN 源码 `-DMNN_BUILD_CONVERTER=ON` 编出来）
  ⇒ 例：`MNNConvert -f ONNX --modelFile model.onnx --MNNModel model.mnn`
  ⇒ ⇒ **新增一条权重转换管线**仍是这条路的必要前提之一。

### 1.8 ⚠️ 许可与出处是**合规缺口**

| 项 | 读数 | 来源 |
|---|---|---|
| MNN 许可 | **Apache-2.0**（permissive，可商用） | `mnn-src/LICENSE.txt` 首行 `Apache License / Version 2.0` |
| shadow 仓内的 MNN attribution / NOTICE / 来源 URL / 版本标注 | **零** —— `git ls-files` 里只有 `astryx_ui` 的 NOTICE，没有任何 MNN 条目 | `git ls-files` |
| 那批 `.so` 的引入史 | 只有一笔：`98bb0ae6 Initial commit: Shadow monorepo structure`（无来源说明） | `git log --all --diff-filter=A` |

⇒ ⇒ **若要在 neuron 仓内重新引入 MNN 产物，必须补 Apache-2.0 的 NOTICE 与来源 URL。**

### 1.9 MNN 的 NPU 后端：**至多开一个**（不是可同时测的矩阵）

| 查什么 | 实测读数 | 来源 |
|---|---|---|
| 三个编译开关 | `option(MNN_COREML OFF)` / `option(MNN_NNAPI OFF)` / `option(MNN_QNN OFF)` —— **三个独立 option，构建期没有互斥断言** | `mnn-src/CMakeLists.txt:286-292` |
| 但它们抢**同一个运行时类型** | CoreML / NNAPI / QNN(legacy) 三者都把自己注册到 `MNN_FORWARD_NN`（=5）：`MNNInsertExtraRuntimeCreator(MNN_FORWARD_NN, …)` | `source/backend/coreml/backend/CoreMLBackend.cpp:1038`、`source/backend/nnapi/backend/NNAPIBackend.cpp:590`、`source/backend/qnn/backend/QNNBackend.cpp:4339` |
| QNN 另有自己的类型 | `MNN_FORWARD_QNN = 16`（另列） | `include/MNN/MNNForwardType.h` |

⇒ ⇒ **构建期能同时开，但运行时 `MNN_FORWARD_NN` 这一个槽位只能被一个后端占**
⇒ ⇒ **「NPU 那一轴」在实现上是**互斥**的三选一，不是可以同时测的矩阵** ⇒ ⇒ 测一档就得重编一档。

### 1.10 NPU/QNN 在这台基准机上的现状（**与绑定工作无关的硬阻塞**）

- `/dev/adsprpc-smd` 权限位 `crw-rw-r--`（owner 才可写）⇒ 普通 app 与 shell 域都开不了 DSP 节点
  ⇒ app 域探针逐字：`OPEN /dev/adsprpc-smd => FileNotFoundException: /dev/adsprpc-smd: open failed: EACCES (Permission denied)`
  ⇒ ⇒ 已实测：QNN transport 失败（error 4000 → deviceCreate **14001**）⇒ 随后 segfault(139)。
  证据：`bench-tools/android-bench-results/qnn-verdict-zfld5.txt` ＋ `REPORT.md`。
- ⇒ ⇒ **结论：NPU 那一轴在这台机上测不出来**，无论走 MNN 还是 ORT ⇒ 那一格只能记「未测到 ＋ 原因」。
- ⚠️ 顺带：GPU 节点 `/dev/kgsl-3d0` 是 `crw-rw-rw-` ⇒ **同一个 app 域里 NPU 被挡而 GPU 通**
  ⇒ ⇒ 这是「**能力不可用**」与「**能力没配对**」是两件事，而设备节点权限位是最容易跳过的那一层。

### 1.11 真机读数（Z Fold 5 / SM-F946U / SM8550 / Android 15，2026-11-20）

来源：`C:\Projects\iBLOC\bench-tools\android-bench-results\REPORT.md`
（MNN@master 四后端全编 ＋ llm_demo；模型 qwen2.5-1.5b hqq 783 MB；thread=4）

| 后端 | 读数 |
|---|---|
| **CPU** | ✅ **prefill 135.6 / decode 45.4 tok/s** ＋ 真文本 |
| OpenCL | ❌ 输出**全 "F" 乱码**（hqq 核 × Adreno 不匹配） |
| Vulkan | ❌ **静默跑挂**（无输出） |
| QNN | ❌ HTP device error **14001** → null → segfault(139) |

⇒ ⇒ **这条读数比任何 Rust 绑定方案都更直接地回答了选型问题**：MNN 在这台机上的**可用加速是 CPU**，
GPU 两档（OpenCL/Vulkan）对 **LLM** 都是坏的，NPU 被权限挡死。
⇒ ⇒ ⚠️ 但 **CNN/视觉**那一族不一样：app 域把高通四个 GPU 库（`libOpenCL.so` / `libgsl.so` /
`libCB.so` / `libq3dtools_adreno.so`，约 5.5 MB）打进 APK 后，OpenCL **真在 GPU 上算**
（zfld5：resnet 12.75 ms vs CPU 18.64 ms ＝ 1.46×；inception 23.24 vs 29.96）
⇒ ⇒ **「GPU 不通」这句话只对 LLM 成立，对视觉模型不成立**（这正是 §3 推荐 A 的理由之一）。

### 1.12 加 `mnn` feature 对桌面渠道的影响

- neuron's `Cargo.toml` 的 feature 纪律：**`default = ["candle"]`**（第 509 行）⇒ ⇒ 默认档不带 MNN。
- 已有同类先例：`llamacpp` feature 依赖 `llama-cpp-2`（同样是 C++ 绑定，Cargo.toml 注释写明
  「the `llamacpp` feature (cmake + C++ toolchain + libclang on PATH)」）
  ⇒ ⇒ 「C++ 依赖进 neuron」这件事在仓库里**有先例**，不是新范式。
- ⚠️ 但 MNN 这一条比 llamacpp 更重：llama-cpp-2 只有一个 C++ 依赖，**MNN 这条要连带决定「编哪几个后端」**
  （体积从 6.39 MiB 到 216,075,096 B 全看这个选择，见 §2.2）。

### 1.13 备选路径（ORT EP）的**真实**成本 —— 用户原话与仓库状态**对不上**

用户提到「neuron 已有的 ORT EP 入口（`src/vision/ort_runtime.rs` 已有 QNN EP / NNAPI EP / Vulkan EP 入口）」。
**实测：仓库里现在没有 EP 选择代码。**

| 查什么 | 读数 | 来源 |
|---|---|---|
| ort 依赖 | `ort = { version = "=2.0.0-rc.13", optional = true, default-features = false, features = ["load-dynamic"] }` | `neuron/Cargo.toml:152` |
| ort feature | `ort = ["dep:ort", "ocr"]` | `neuron/Cargo.toml:620` |
| EP 选择代码 | **全仓搜不到** `with_execution_providers` / `ExecutionProvider` / NNAPI / QNN 的 EP 入口 | `neuron/src/**` |
| `ort_runtime.rs` 的形态 | `pub trait OrtSessionRunner`（:59）＋ `pub struct OrtSession`（:71）—— 把 session 抽象出去，没有 EP 装配 | `neuron/src/vision/ort_runtime.rs` |

⇒ ⇒ **ORT 那条路不是「把已有入口暴露出来」，而是要实现 EP 选择**（ort 2.0-rc.13 的 API 有
`with_execution_providers`，但 neuron 没写）；且设备侧还要推 EP 动态库
（`libonnxruntime_providers_shared.so` ＋ `libQnnExecutionProvider.so` 之类），
而 QNN EP 在这台机上**同样**撞 `/dev/adsprpc-smd` 权限
⇒ ⇒ **ORT 路线便宜，但 NPU 轴同样测不出来**；且真机读数已证明 ORT 的 Vulkan/NNAPI EP
「建了 session 却没比 CPU 快」（241 / 256 / 247 ms）⇒ ⇒ **ORT 的 GPU 腿也不指望。**

### 1.14 neuron 侧今天**没有任何**后端暴露 QNN/HTP 开关

| 查什么 | 读数 |
|---|---|
| 现有加速开关 | `NEURON_DEVICE` / `NEURON_LLM_DTYPE` / `NEURON_MISTRALRS_ISQ` / `NEURON_USE_FLASH_ATTN`（分别在 `config.rs` / `accel.rs` / `candle_runtime.rs`） |
| QNN / HTP 开关 | **零**（neuron 全仓没有任何 NPU 后端开关） |

⇒ ⇒ **若走 MNN ＋ 想留 NPU 那一轴，neuron 侧仍要新增 accel 开关**
⇒ ⇒ 而本机拿到的是「未测到 ＋ 原因」，不是「慢」。

## 2. 要真做的话，实施清单（步骤 ＋ 落点 ＋ 验收）

### 2.1 图模型那一档的实施清单

| # | 步骤 | 落在哪 | 验收 |
|---|---|---|---|
| 1 | 加 `mnn` feature ＋ `mnn-rs` 依赖（**默认关**，保住 `default = ["candle"]`） | `neuron/Cargo.toml` | `cargo check --no-default-features --features candle,mnn` 绿 |
| 2 | **定后端编译集**（决定体积：只 CPU ／ ＋OpenCL ／ 全编）并把 MNN 的 C++ 接进 neuron's build | `neuron/Cargo.toml` + build.rs | 产物字节数记进报告（N8 的「运行时字节只许出现在一个产物里」闸） |
| 3 | **自己写或直接用 crate 的 shim**；**建一张「crate 数字 ↔ 上游数字」映射表**（§1.5），**禁用 `AUTO`** | `neuron/src/vision/mnn_runtime.rs` | 单测：同一 backend 名 ⇒ 两侧数字映射固定；`AUTO` 被拒 |
| 4 | 实现 MNN 视觉运行时（照 `ort_runtime.rs` 的形状：preprocess / NMS / 后处理共用） | `neuron/src/vision/mnn_runtime.rs` | 单测：形状与后处理一致 |
| 5 | 后端登记：`Capability::engines()` 加 `mnn`；图模型的 `engine_impl` 加 `mnn`；能力槽分派认 `NEURON_VISION_RUNTIME=mnn` | `neuron/src/bench/model_matrix.rs`、`neuron/src/models/supported.rs`、`neuron/src/server/state.rs` | 矩阵重推后 mnn 列从 not-in-channel 变成 needs-device-weights |
| 6 | 加速档：MNN 的 backend 经 neuron's **accel pin** 暴露，并进读回面 | `neuron/src/config.rs`、`src/accel.rs`、`src/server/handlers.rs`（`/v1/test/pin`） | 读回能证明「钉住了」；`available_backends()` 的结果也记进报告 |
| 7 | 权重管线：ONNX → `.mnn`（Host 侧 `MNNConvert`，`-DMNN_BUILD_CONVERTER=ON`）＋ 登记进内置权重清单 | `scripts/neuron-bundled-models.json` ＋ neuron's 模型目录 | 闸 **G17**（渠道表 ↔ 内置权重 ↔ 产物映射）对得上 |
| 8 | 渠道：mobile-android 渠道加 `mnn` feature | `scripts/neuron-channels.json` | `scripts/gen-neuron-android-matrix.mjs` 重推 ⇒ mnn 列变成 needs-device-weights |
| 9 | 闸：把「MNN / ONNX Runtime 的运行时字节只许出现在 neuron 产物里，不许出现在宿主 APK」并进 N8/N19（带负控） | `scripts/check-neuron-ownership.mjs` | 自检正/负控各恰好红 |
| 10 | 合规：补 MNN 的 Apache-2.0 NOTICE ＋ 来源 URL ＋ 版本标注 | neuron 仓（NOTICE 文件） | 仓内 grep 得到来源 URL 与版本号 |
| 11 | 真机验收：至少一枚 `.mnn` 模型在设备上，跑 CPU / OpenCL（GPU 库打包后）两档 | 设备 | 每档各有读数或明确原因（GPU 腿要带高通四库） |

### 2.2 LLM 那一档的**真实代价**（这一档比图模型贵在哪）

| # | 代价 | 说明 |
|---|---|---|
| ① | **MNN 的 C++ 编进 neuron** | crate 的 `llm` feature 背后仍是 `MNN::Transformer::Llm`（C++）⇒ ⇒ 与图模型档**共用**同一条 C++ 依赖，不额外贵在「另一套引擎」，而是贵在「**同一个引擎多一个面**」 |
| ② | **权重走 `.mnn` 两件套** | 图 `llm.mnn` ＋ 分离权重 `llm.mnn.weight` ＋ `tokenizer.mtok` ＋ `config.json`，**必须同目录**；现有样例的权重是 **820,955,378 B**（≈821 MB） |
| ③ | ⚠️ **token 口径的映射要另接一条** | **MNN 的 LLM 面没有 ORT 那种 `usage.completion_tokens` 形状** ⇒ ⇒ 要自己把 MNN 的上下文读出来再映到 neuron 的 `usage`。crate 给了抓手（`mnn_llm_get_context` → `MNNLlmContext`：`prompt_len` / `gen_seq_len` / `all_seq_len` / `load_us` / `prefill_us` / `decode_us` / `sample_us`）⇒ ⇒ **但这条映射本身是「要实现」的活，不是现成的**。⚠️ **前车之鉴**：宿主那套当年拿不到 MNN 的 token 计数器，**只能按 `chars/4` 折算**（`mnn_runtime.dart` 注释逐字：`the bridge does not expose MNN's own token counters` ⇒ `We approximate with 4 chars per token`）⇒ ⇒ **这与用户要求的「tok/s 只认权威 token 数」口径直接冲突** ⇒ ⇒ **这一条就是 LLM 那一档最实的风险点**：要么把 `MNNLlmContext` 那条映射写对（否则又落回 `chars/4` 的假数字），要么就没有速度可报 |
| ④ | **后端轴对 LLM 无效** | 真机读数（§1.11）：CPU ✅ 135.6 / 45.4 tok/s；OpenCL ❌ 全 "F" 乱码；Vulkan ❌ 静默跑挂；QNN ❌ 14001 → segfault ⇒ ⇒ **LLM 这一档在 Android 上**只有** CPU 一条腿可用**，GPU/NPU 都是坏的 ⇒ ⇒ 与用户「tok/s 只认权威 token 数」的口径合起来看：**LLM 档能拿到真数字，但只能在 CPU 上拿** |
| ⑤ | **体积** | LLM 引擎把 `libllm.so` 拉进来（3.4.1 那份 976,736 B ／ 3.6.2 那份 27,439,104 B）＋ 权重 821 MB 在设备侧（不是产物体积，但影响装机与下载） |

⇒ ⇒ **LLM 那一档的定性：可行，但更贵，且贵在「自己接一条 token 计数映射」＋「只有 CPU 一条腿」。**

### 2.3 三条路线的**共同前提**（缺一条就停）

| # | 前提 | 现状 |
|---|---|---|
| 1 | Host 侧 MNN 源码 ＋ cmake ＋ C++ 工具链（编 shim 与（或）MNN 本体） | **要新接** —— crate 的 wrapper 要本地编（`cc` 是无条件 build 依赖）；若走 `build-from-source` 还要 cmake ＋ MNN 源码 |
| 2 | Host 侧 `MNNConvert`（ONNX→`.mnn`） | **缺** —— 要从 MNN 源码 `-DMNN_BUILD_CONVERTER=ON` 编 |
| 3 | 在 neuron 仓补 **Apache-2.0 NOTICE ＋ 来源 URL ＋ 版本标注** | **缺** —— shadow 仓零 attribution（§1.8） |
| 4 | **决定编哪几个后端**（＝决定体积） | **待拍板** —— 6.39 MiB（3.4.1 瘦）↔ 216,075,096 B（3.6.2 全编） |
| 5 | 若要 NPU：设备侧 QNN 四库 ＋ DSP 权限 | 库在位、**权限被挡** ⇒ NPU 轴即便接上也测不出来（本机不可得） |
| 6 | 桌面渠道**默认不开**该 feature（neuron 的 feature 纪律：`default = ["candle"]`） | 可满足 —— 加 feature 但不进 default |

## 3. 给用户拍板的选项（三条互斥路线）

### A. 图模型那一档先做 ⭐ **本评估推荐**

- **做什么**：走 §2.1 的 11 步，只做图模型（vision / ocr），不碰 LLM 引擎。
- **代价**：MNN 的 C++ 编进 neuron ＋（crate 的 shim 或自写一层）＋ ONNX→`.mnn` 转换管线
  ＋ 8 枚现成 CNN 权重（**权重现成，这一格省掉了**）＋ NOTICE/来源补齐。
- **风险**：① crate 的后端数字与上游**对不上**（§1.5）⇒ 必须自建映射表；
  ② crate 的 `AUTO` 与 `CPU` 撞值 ⇒ 「自动选后端」不可用；
  ③ 体积取决于编哪几个后端 ⇒ **必须先定**（否则 APK 体积是个 Surprise）；
  ④ Android 上要拿到 GPU 加速，得把高通四个 GPU 库打包进宿主 APK（≈5.5 MB）
  ——**这是宿主 APK 的事，不是 neuron 产物的事**，与 N8 的「运行时字节只许出现在一个产物里」纪律要对齐。
- **做完能测到什么**：CPU 与 OpenCL 两档的 **TTFT / 内存 / 正确性**（视觉模型有可判的正确性口径：
  分类/检测结果对不对）⇒ ⇒ **这是三条路里唯一能拿到「可验证读数」的一条。**

### B. LLM 那一档（用 crate 的 `llm` feature）

- **做什么**：在 A 的基础上再开 `llm` feature，把 MNN 的 LLM 引擎接进 neuron's `LlmRuntime`。
- **代价**：A 的全部 ＋ **`MNNLlmContext` → neuron `usage` 的 token 计数映射**（要自己写）
  ＋ **`.mnn` 两件套权重管线**（图 ＋ 分离权重 ＋ tokenizer ＋ config 同目录）
  ＋ 权重体积 ≈821 MB。
- **风险**：⚠️ **token 口径**：MNN 的 LLM 面没有现成的 `usage.completion_tokens`
  ⇒ ⇒ 映射写不对就会落回宿主那套的 `chars/4` 折算 ⇒ ⇒ **与用户「tok/s 只认权威 token 数」的要求冲突**
  ⇒ ⇒ 这是本档**最实的**风险；⚠️ **后端轴**：LLM 的 GPU/NPU 两档在真机上都是坏的（§1.11）
  ⇒ ⇒ **LLM 档只能报 CPU 的数**；⚠️ **C++ 依赖更重**（引擎本体 + 821 MB 权重）。
- **做完能测到什么**：CPU 上的 prefill / decode tok/s（**前提是 token 映射写对了**）
  ＋ 首字延迟 ＋ 内存。**GPU 加速那一格测不出来（LLM 腿坏）**，NPU 那一格被权限挡死。

### C. 维持现状（不接 MNN）

- **做什么**：不加新后端。
- **代价**：0。
- **风险**：neuron 在 Android 上**只有 candle 一条腿**（默认 feature 只有 candle）⇒ ⇒ GPU/NPU 全无
  ⇒ ⇒ 「加速档」那根轴在 Android 上仍然**测不出来**；矩阵如实记着。
- **做完能测到什么**：什么新东西都测不到 —— 但**今天的选型读数已经够用**：
  §1.11 证明 MNN 的加速在这台机上只有 CPU 可用 ⇒ ⇒ **不接 MNN 也不会损失这台机上的任何加速能力**。

### 推荐：**A**

理由：① **权重现成**（8 枚 CNN 模型在仓外可直接取用，LLM 档那套还要额外接转换管线）；
② **CPU 后端在这台机可用**，且视觉模型在 app 域打包 GPU 库后 OpenCL **真能拿到 1.46×**；
③ **可验证的读数**（TTFT / 内存 / 正确性）都拿得到，而 B 的「tok/s」要先解决 token 映射才有资格报；
④ **A 是 B 的子集** —— 先做 A 把 C++ 依赖 / 体积 / NOTICE 这三笔一次性付掉，
再决定要不要加 B 的 LLM 面，比直接冲 B 便宜。
⇒ ⇒ **但有一条前提要说清**：如果目标本来就是「Android 上的 LLM tok/s」，
那 A 答不了这个问题 ⇒ ⇒ **那种情况下应该直接选 B**（并接受「只有 CPU 一条腿」这个事实）。

## 4. 这份评估**没证明**什么

- **没有证明 MNN 在 neuron 内部跑得起来** —— **一次都没跑过**。本评估全程只读：没有编译、没有链接、
  没有在 neuron 里建过任何 session ⇒ ⇒ 「crate 能编过 Android aarch64」也只有一条间接证据
  （Release 资产清单里有 `mnn-aarch64-linux-android*.tar.gz` 的**资产名**），**未下载验证内容**。
- **没有证明 `.mnn` 权重能被 neuron 的下载链取到** —— `~/.neuron/models` 里**零个 `.mnn`
  （实测递归扫 =`0`）；`scripts/neuron-bundled-models.json` 里现存的 `file` 条目是
  **`models/face/yunet.onnx` / `models/face/mobile_facenet.onnx` / `models/face/mobile_facenet.data` /
  `models/campplus.onnx`**（onnx 8 处、**.mnn 0 处**）⇒ ⇒ 登记格式、目录约定、下载链接都还没定。
- **没有证明 NPU** —— 这台机上被 `/dev/adsprpc-smd` 的权限位挡死，只能记「未测到 ＋ 原因」。
- **没有证明 MNN 3.4.1 与 3.6.2 的性能可以互相外推** —— 两个变量同时变了（版本 ＋ 编译进去的后端集合：
  6,699,816 B ↔ 216,075,096 B）⇒ ⇒ §1.11 的读数**只对 3.6.2 那套成立**。
- **没有证明 MNN 的 LLM 输出能给出权威 token 数** —— `MNNLlmContext` 那条路**存在**
  （`mnn_llm_get_context` 已逐字核对），但**从它到 neuron `usage` 的映射还没写、也没验**
  ⇒ ⇒ 前车之鉴是宿主那套的 `chars/4` 折算 ⇒ ⇒ 这一格**不许先记成「已解决」**。
- **没有算 CI 时间与失败率的实际影响** —— 「neuron 的构建里多一个 C++ 大依赖」这件事
  会影响**所有**渠道的 CI 时间与成功率 ⇒ ⇒ 需要单独评估 CI。
- **没有验证 MNN 的 OpenCL / Vulkan 在 neuron 内部能用** —— §1.11 的 GPU 读数来自**宿主直连**那套
  （app 域 + 打包高通四库），**neuron 内部的新实现没验过**。
