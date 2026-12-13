# neuron × Android 真机矩阵报告（面向人的摘要）

> ⚠️ **这份 md 不是事实源** —— 事实源是同目录的 run.json ＋ cells.jsonl（schema shadow.neuron-android-data/1）⇒ ⇒ 本文件由那两份文件生成 ⇒ ⇒ 要筛要查请读结构化数据。
> run_id：20261208-mnn-rerun-v8 · 生成时间：2026-12-07T19:24:43Z · 模式：device
> 设备：SM-F946U（q5q / Qualcomm SM8550 (kalama) / Android 15 · arm64-v8a）· 序列号：adb-RFCW70FK31W-0kuJYy (2)._adb-tls-connect._tcp
> 来源仓：shadow @ 23a4631a3822d2a4aac6b93786f55759a23aa032（工作树脏）· neuron @ 5712b1665c69c1e33302ebeabbe0f73915c9cc95（工作树脏）
> 矩阵出处：C:\Projects\iBLOC\shadow\.worktrees\bench-rust-data\benchmark\suites\neuron-android-matrix.json（496 格，其中 android 166 格）· 套件：neuron-android-e2e

## 0. 测量口径

| 项 | 取法 |
|---|---|
| TTFT | 请求发出 → 第一个内容 token 到达（流式面） |
| 吞吐 tok/s | 权威 token 数（非流式 usage.completion_tokens）÷ 解码时长 |
| 预热 / 重复 | 预热 1 次 ＋ 正式 3 次，取中位数 |
| 生成参数 | max_tokens=64 · temperature=0 · seed=未固定（该项不可比） |
| CPU 忙碌率 | /proc/stat（两次快照之差） |
| GPU 忙碌率 | /sys/class/kgsl/kgsl-3d0/gpubusy |
| 内存 | /proc/<pid>/status 的 VmRSS / VmHWM |
| 显存 | dumpsys gpu 的 per-proc 行（进程不在列表里 ⇒ 实测的 0） |
| 功耗 | /sys/class/power_supply/*/current_now（读不到 ⇒ 未测到 ＋ 原因） |
| 提示词 correctness | 只回答一个数字，不要解释：17 + 25 等于几？（期望含 42） |
| 提示词 throughput | 请用中文写一段大约 150 字的话，介绍大语言模型是什么。 |

## 1. 已测组合（逐格）

| 模型 | 后端 | 加速开关 | 可用性 | 加速档真生效 | TTFT（中位） | tok/s（中位） | 生成 token | 常驻内存 | 峰值内存 | 显存 | 正确性 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| qwen2.5-1.5b | mnn | mnn-device=cpu | ✔ 可用 | ✔ 生效 | 418 ms | 37.340（整段窗口） | 64 | 844.9 MB | 1081.0 MB | 0 B（实测的 0：这一格没占 GPU 内存） | ✔ 通过 |
| qwen2.5-1.5b | mnn | mnn-device=npu | ◐ 部分可用（加速档不成立（回落 CPU）⇒ 下面的数字是 CPU 的读数，不能当这一档的读数：这一档请求的是 `MNN_FORWARD_NN`（=5，NNAPI；neuron/src/llm/mnn_runtime.rs 的 `MNN_BACKEND_ROWS` 把它记成 npu）⇒ ⇒ 但**产物里没有 NNAPI/NPU 后端**（构建缓存实测 `MNN_NNAPI:BOOL=OFF` ＋ `MNN_QNN:BOOL=OFF` ⇒ ⇒ 产物里 `QnnInterface` / `NPUBackend` / `libnnapi.so` 计数全为 **0**）⇒ ⇒ 这一档**不可能**跑在 NPU 上。⚠️ **设备侧另有一道门**：这台机的 DSP 节点 `/dev/adsprpc-smd` 权限是 `crw-rw-r--`（只有属主可写）⇒ ⇒ shell / app 域都开不了 DSP 节点 ⇒ ⇒ 就算把 NNAPI 编进来，QNN transport 也会在 `deviceCreate` 那一层失败（矩阵记的 transport 4000 → deviceCreate 14001）。） | ✘ 回落（这一档请求的是 `MNN_FORWARD_NN`（=5，NNAPI；neuron/src/llm/mnn_runtime.rs 的 `MNN_BACKEND_ROWS` 把它记成 npu）⇒ ⇒ 但**产物里没有 NNAPI/NPU 后端**（构建缓存实测 `MNN_NNAPI:BOOL=OFF` ＋ `MNN_QNN:BOOL=OFF` ⇒ ⇒ 产物里 `QnnInterface` / `NPUBackend` / `libnnapi.so` 计数全为 **0**）⇒ ⇒ 这一档**不可能**跑在 NPU 上。⚠️ **设备侧另有一道门**：这台机的 DSP 节点 `/dev/adsprpc-smd` 权限是 `crw-rw-r--`（只有属主可写）⇒ ⇒ shell / app 域都开不了 DSP 节点 ⇒ ⇒ 就算把 NNAPI 编进来，QNN transport 也会在 `deviceCreate` 那一层失败（矩阵记的 transport 4000 → deviceCreate 14001）。） | 329 ms | 35.457（整段窗口） | 64 | 845.3 MB | 1080.7 MB | 0 B（实测的 0：这一格没占 GPU 内存） | ✔ 通过 |
| qwen2.5-1.5b | mnn | mnn-device=opencl | ◐ 部分可用（加速档不成立（回落 CPU）⇒ 下面的数字是 CPU 的读数，不能当这一档的读数：OpenCL 后端**压根没编进来** ⇒ ⇒ 回落 CPU：构建缓存实测 `MNN_OPENCL:BOOL=OFF`（neuron 的 `mnn-rs` feature 里也没有 `opencl`）⇒ ⇒ 连 MNN 归档 `libmnn.a` 里 `registerOpenCLRuntimeCreator` / `OpenCLBackend` / `clCreateContext` 的计数都是 **0**（⇒ ⇒ 不是「链接丢了」，是「没编」）。⚠️ **额外一层**：MNN 的 LLM 引擎对 `type==3` 会把线程数改写成 `numThread |= 64 | 512`（mnn-src/transformers/llm/engine/src/llm.cpp:242-246）⇒ ⇒ 回落 CPU 之后跑的是**≈576 线程**的 CPU 后端 ⇒ ⇒ 这一档比 CPU 档**慢一个量级**（读数不是「GPU 慢」，是「CPU 档被改了线程数」）。） | ✘ 回落（OpenCL 后端**压根没编进来** ⇒ ⇒ 回落 CPU：构建缓存实测 `MNN_OPENCL:BOOL=OFF`（neuron 的 `mnn-rs` feature 里也没有 `opencl`）⇒ ⇒ 连 MNN 归档 `libmnn.a` 里 `registerOpenCLRuntimeCreator` / `OpenCLBackend` / `clCreateContext` 的计数都是 **0**（⇒ ⇒ 不是「链接丢了」，是「没编」）。⚠️ **额外一层**：MNN 的 LLM 引擎对 `type==3` 会把线程数改写成 `numThread |= 64 | 512`（mnn-src/transformers/llm/engine/src/llm.cpp:242-246）⇒ ⇒ 回落 CPU 之后跑的是**≈576 线程**的 CPU 后端 ⇒ ⇒ 这一档比 CPU 档**慢一个量级**（读数不是「GPU 慢」，是「CPU 档被改了线程数」）。） | 1783 ms | 8.865（整段窗口） | 64 | 843.6 MB | 1081.0 MB | 0 B（实测的 0：这一格没占 GPU 内存） | ✔ 通过 |
| qwen2.5-1.5b | mnn | mnn-device=vulkan | ◐ 部分可用（加速档不成立（回落 CPU）⇒ 下面的数字是 CPU 的读数，不能当这一档的读数：MNN 的 Vulkan 后端**在产物里不存在** ⇒ ⇒ 回落 CPU（MNN 运行时自述：`Can't Find type=7 backend, use 0 instead`，logcat tag `MNNJNI`）。根因＝**静态库按需拉取**：Vulkan 后端靠**文件作用域静态初始化器**自注册（mnn-src/source/backend/vulkan/runtime/VulkanRuntime.cpp:291 的 `MNNInsertExtraRuntimeCreator(MNN_FORWARD_VULKAN, …)`）⇒ ⇒ 没人引用那个目标文件 ⇒ ⇒ 链接器不把它拉进产物 ⇒ ⇒ 产物里 `vkCreateInstance` / `VulkanBackend` 计数为 **0**（同一份 MNN 归档 `libmnn.a` 里是 **6** / **714**）⇒ ⇒ 产物的 `NEEDED` 里也没有 `libvulkan.so`。⚠️ 构建缓存实测 `MNN_VULKAN:BOOL=ON` ⇒ ⇒ **不是没编，是链接期丢的**。） | ✘ 回落（MNN 的 Vulkan 后端**在产物里不存在** ⇒ ⇒ 回落 CPU（MNN 运行时自述：`Can't Find type=7 backend, use 0 instead`，logcat tag `MNNJNI`）。根因＝**静态库按需拉取**：Vulkan 后端靠**文件作用域静态初始化器**自注册（mnn-src/source/backend/vulkan/runtime/VulkanRuntime.cpp:291 的 `MNNInsertExtraRuntimeCreator(MNN_FORWARD_VULKAN, …)`）⇒ ⇒ 没人引用那个目标文件 ⇒ ⇒ 链接器不把它拉进产物 ⇒ ⇒ 产物里 `vkCreateInstance` / `VulkanBackend` 计数为 **0**（同一份 MNN 归档 `libmnn.a` 里是 **6** / **714**）⇒ ⇒ 产物的 `NEEDED` 里也没有 `libvulkan.so`。⚠️ 构建缓存实测 `MNN_VULKAN:BOOL=ON` ⇒ ⇒ **不是没编，是链接期丢的**。） | 334 ms | 33.773（整段窗口） | 64 | 845.4 MB | 1081.0 MB | 0 B（实测的 0：这一格没占 GPU 内存） | ✔ 通过 |

## 2. 总表（组合为行；不可用的组合照样占一行）

| # | 模型 | 后端 | 加速开关 | 可用性 | 加速档真生效 | TTFT | tok/s | 生成 token | 常驻内存 | 峰值内存 | 显存 | 正确性 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | qwen2.5-1.5b | mnn | mnn-device=cpu | ✔ 可用 | ✔ 生效 | 418 ms | 37.340（整段窗口） | 64 | 844.9 MB | 1081.0 MB | 0 B（实测的 0：这一格没占 GPU 内存） | ✔ 通过 |
| 2 | qwen2.5-1.5b | mnn | mnn-device=npu | ◐ 部分可用（加速档不成立（回落 CPU）⇒ 下面的数字是 CPU 的读数，不能当这一档的读数：这一档请求的是 `MNN_FORWARD_NN`（=5，NNAPI；neuron/src/llm/mnn_runtime.rs 的 `MNN_BACKEND_ROWS` 把它记成 npu）⇒ ⇒ 但**产物里没有 NNAPI/NPU 后端**（构建缓存实测 `MNN_NNAPI:BOOL=OFF` ＋ `MNN_QNN:BOOL=OFF` ⇒ ⇒ 产物里 `QnnInterface` / `NPUBackend` / `libnnapi.so` 计数全为 **0**）⇒ ⇒ 这一档**不可能**跑在 NPU 上。⚠️ **设备侧另有一道门**：这台机的 DSP 节点 `/dev/adsprpc-smd` 权限是 `crw-rw-r--`（只有属主可写）⇒ ⇒ shell / app 域都开不了 DSP 节点 ⇒ ⇒ 就算把 NNAPI 编进来，QNN transport 也会在 `deviceCreate` 那一层失败（矩阵记的 transport 4000 → deviceCreate 14001）。） | ✘ 回落（这一档请求的是 `MNN_FORWARD_NN`（=5，NNAPI；neuron/src/llm/mnn_runtime.rs 的 `MNN_BACKEND_ROWS` 把它记成 npu）⇒ ⇒ 但**产物里没有 NNAPI/NPU 后端**（构建缓存实测 `MNN_NNAPI:BOOL=OFF` ＋ `MNN_QNN:BOOL=OFF` ⇒ ⇒ 产物里 `QnnInterface` / `NPUBackend` / `libnnapi.so` 计数全为 **0**）⇒ ⇒ 这一档**不可能**跑在 NPU 上。⚠️ **设备侧另有一道门**：这台机的 DSP 节点 `/dev/adsprpc-smd` 权限是 `crw-rw-r--`（只有属主可写）⇒ ⇒ shell / app 域都开不了 DSP 节点 ⇒ ⇒ 就算把 NNAPI 编进来，QNN transport 也会在 `deviceCreate` 那一层失败（矩阵记的 transport 4000 → deviceCreate 14001）。） | 329 ms | 35.457（整段窗口） | 64 | 845.3 MB | 1080.7 MB | 0 B（实测的 0：这一格没占 GPU 内存） | ✔ 通过 |
| 3 | qwen2.5-1.5b | mnn | mnn-device=opencl | ◐ 部分可用（加速档不成立（回落 CPU）⇒ 下面的数字是 CPU 的读数，不能当这一档的读数：OpenCL 后端**压根没编进来** ⇒ ⇒ 回落 CPU：构建缓存实测 `MNN_OPENCL:BOOL=OFF`（neuron 的 `mnn-rs` feature 里也没有 `opencl`）⇒ ⇒ 连 MNN 归档 `libmnn.a` 里 `registerOpenCLRuntimeCreator` / `OpenCLBackend` / `clCreateContext` 的计数都是 **0**（⇒ ⇒ 不是「链接丢了」，是「没编」）。⚠️ **额外一层**：MNN 的 LLM 引擎对 `type==3` 会把线程数改写成 `numThread |= 64 | 512`（mnn-src/transformers/llm/engine/src/llm.cpp:242-246）⇒ ⇒ 回落 CPU 之后跑的是**≈576 线程**的 CPU 后端 ⇒ ⇒ 这一档比 CPU 档**慢一个量级**（读数不是「GPU 慢」，是「CPU 档被改了线程数」）。） | ✘ 回落（OpenCL 后端**压根没编进来** ⇒ ⇒ 回落 CPU：构建缓存实测 `MNN_OPENCL:BOOL=OFF`（neuron 的 `mnn-rs` feature 里也没有 `opencl`）⇒ ⇒ 连 MNN 归档 `libmnn.a` 里 `registerOpenCLRuntimeCreator` / `OpenCLBackend` / `clCreateContext` 的计数都是 **0**（⇒ ⇒ 不是「链接丢了」，是「没编」）。⚠️ **额外一层**：MNN 的 LLM 引擎对 `type==3` 会把线程数改写成 `numThread |= 64 | 512`（mnn-src/transformers/llm/engine/src/llm.cpp:242-246）⇒ ⇒ 回落 CPU 之后跑的是**≈576 线程**的 CPU 后端 ⇒ ⇒ 这一档比 CPU 档**慢一个量级**（读数不是「GPU 慢」，是「CPU 档被改了线程数」）。） | 1783 ms | 8.865（整段窗口） | 64 | 843.6 MB | 1081.0 MB | 0 B（实测的 0：这一格没占 GPU 内存） | ✔ 通过 |
| 4 | qwen2.5-1.5b | mnn | mnn-device=vulkan | ◐ 部分可用（加速档不成立（回落 CPU）⇒ 下面的数字是 CPU 的读数，不能当这一档的读数：MNN 的 Vulkan 后端**在产物里不存在** ⇒ ⇒ 回落 CPU（MNN 运行时自述：`Can't Find type=7 backend, use 0 instead`，logcat tag `MNNJNI`）。根因＝**静态库按需拉取**：Vulkan 后端靠**文件作用域静态初始化器**自注册（mnn-src/source/backend/vulkan/runtime/VulkanRuntime.cpp:291 的 `MNNInsertExtraRuntimeCreator(MNN_FORWARD_VULKAN, …)`）⇒ ⇒ 没人引用那个目标文件 ⇒ ⇒ 链接器不把它拉进产物 ⇒ ⇒ 产物里 `vkCreateInstance` / `VulkanBackend` 计数为 **0**（同一份 MNN 归档 `libmnn.a` 里是 **6** / **714**）⇒ ⇒ 产物的 `NEEDED` 里也没有 `libvulkan.so`。⚠️ 构建缓存实测 `MNN_VULKAN:BOOL=ON` ⇒ ⇒ **不是没编，是链接期丢的**。） | ✘ 回落（MNN 的 Vulkan 后端**在产物里不存在** ⇒ ⇒ 回落 CPU（MNN 运行时自述：`Can't Find type=7 backend, use 0 instead`，logcat tag `MNNJNI`）。根因＝**静态库按需拉取**：Vulkan 后端靠**文件作用域静态初始化器**自注册（mnn-src/source/backend/vulkan/runtime/VulkanRuntime.cpp:291 的 `MNNInsertExtraRuntimeCreator(MNN_FORWARD_VULKAN, …)`）⇒ ⇒ 没人引用那个目标文件 ⇒ ⇒ 链接器不把它拉进产物 ⇒ ⇒ 产物里 `vkCreateInstance` / `VulkanBackend` 计数为 **0**（同一份 MNN 归档 `libmnn.a` 里是 **6** / **714**）⇒ ⇒ 产物的 `NEEDED` 里也没有 `libvulkan.so`。⚠️ 构建缓存实测 `MNN_VULKAN:BOOL=ON` ⇒ ⇒ **不是没编，是链接期丢的**。） | 334 ms | 33.773（整段窗口） | 64 | 845.4 MB | 1081.0 MB | 0 B（实测的 0：这一格没占 GPU 内存） | ✔ 通过 |

## 3. 没跑成 / 打折的格子：原因

- **加速档不成立（回落 CPU）⇒ 下面的数字是 CPU 的读数，不能当这一档的读数：这一档请求的是 `MNN_FORWARD_NN`（=5，NNAPI；neuron/src/llm/mnn_runtime.rs 的 `MNN_BACKEND_ROWS` 把它记成 npu）⇒ ⇒ 但**产物里没有 NNAPI/NPU 后端**（构建缓存实测 `MNN_NNAPI:BOOL=OFF` ＋ `MNN_QNN:BOOL=OFF` ⇒ ⇒ 产物里 `QnnInterface` / `NPUBackend` / `libnnapi.so` 计数全为 **0**）⇒ ⇒ 这一档**不可能**跑在 NPU 上。⚠️ **设备侧另有一道门**：这台机的 DSP 节点 `/dev/adsprpc-smd` 权限是 `crw-rw-r--`（只有属主可写）⇒ ⇒ shell / app 域都开不了 DSP 节点 ⇒ ⇒ 就算把 NNAPI 编进来，QNN transport 也会在 `deviceCreate` 那一层失败（矩阵记的 transport 4000 → deviceCreate 14001）。** —— 1 格：android:mobile-android:qwen2.5-1.5b@mnn/mnn-device=npu
- **加速档不成立（回落 CPU）⇒ 下面的数字是 CPU 的读数，不能当这一档的读数：OpenCL 后端**压根没编进来** ⇒ ⇒ 回落 CPU：构建缓存实测 `MNN_OPENCL:BOOL=OFF`（neuron 的 `mnn-rs` feature 里也没有 `opencl`）⇒ ⇒ 连 MNN 归档 `libmnn.a` 里 `registerOpenCLRuntimeCreator` / `OpenCLBackend` / `clCreateContext` 的计数都是 **0**（⇒ ⇒ 不是「链接丢了」，是「没编」）。⚠️ **额外一层**：MNN 的 LLM 引擎对 `type==3` 会把线程数改写成 `numThread |= 64 | 512`（mnn-src/transformers/llm/engine/src/llm.cpp:242-246）⇒ ⇒ 回落 CPU 之后跑的是**≈576 线程**的 CPU 后端 ⇒ ⇒ 这一档比 CPU 档**慢一个量级**（读数不是「GPU 慢」，是「CPU 档被改了线程数」）。** —— 1 格：android:mobile-android:qwen2.5-1.5b@mnn/mnn-device=opencl
- **加速档不成立（回落 CPU）⇒ 下面的数字是 CPU 的读数，不能当这一档的读数：MNN 的 Vulkan 后端**在产物里不存在** ⇒ ⇒ 回落 CPU（MNN 运行时自述：`Can't Find type=7 backend, use 0 instead`，logcat tag `MNNJNI`）。根因＝**静态库按需拉取**：Vulkan 后端靠**文件作用域静态初始化器**自注册（mnn-src/source/backend/vulkan/runtime/VulkanRuntime.cpp:291 的 `MNNInsertExtraRuntimeCreator(MNN_FORWARD_VULKAN, …)`）⇒ ⇒ 没人引用那个目标文件 ⇒ ⇒ 链接器不把它拉进产物 ⇒ ⇒ 产物里 `vkCreateInstance` / `VulkanBackend` 计数为 **0**（同一份 MNN 归档 `libmnn.a` 里是 **6** / **714**）⇒ ⇒ 产物的 `NEEDED` 里也没有 `libvulkan.so`。⚠️ 构建缓存实测 `MNN_VULKAN:BOOL=ON` ⇒ ⇒ **不是没编，是链接期丢的**。** —— 1 格：android:mobile-android:qwen2.5-1.5b@mnn/mnn-device=vulkan

## 4. 权重件身份（稳定 cell id 的最后一段）

| 模型 | 量化 | dtype | 权重件（sha256 前 12 位 ＋ 字节数） | cell id |
|---|---|---|---|---|
| qwen2.5-1.5b | int4 | fp16 | int4-46adba0ea280-829299098 | android:mobile-android:qwen2.5-1.5b@mnn/mnn-device=cpu#int4-46adba0ea280-829299098 |
| qwen2.5-1.5b | int4 | fp16 | int4-46adba0ea280-829299098 | android:mobile-android:qwen2.5-1.5b@mnn/mnn-device=npu#int4-46adba0ea280-829299098 |
| qwen2.5-1.5b | int4 | fp16 | int4-46adba0ea280-829299098 | android:mobile-android:qwen2.5-1.5b@mnn/mnn-device=opencl#int4-46adba0ea280-829299098 |
| qwen2.5-1.5b | int4 | fp16 | int4-46adba0ea280-829299098 | android:mobile-android:qwen2.5-1.5b@mnn/mnn-device=vulkan#int4-46adba0ea280-829299098 |

## 5. 这份数据**没有**证明什么

- （manifest 里没写限制 —— 那本身就是一条限制。）

## 6. 结构化产物清单（**事实源**）

- run.json —— 本次跑的 manifest（run_id / schema_version / 时间戳 / 两仓 commit / 设备 / 提示词集与生成参数 / 预算与遥测配置 / cell id 清单 / 汇总计数）。
- cells.jsonl —— 逐格记录，**逐行追加**；每行一条，带稳定 cell id（含权重件身份）＋ 扁平可枚举维度 ＋ 读数 ＋ 正确性 ＋ 回落判定 ＋ 出处。
- benchmark/suites/neuron-android-schema.json —— 版本化 schema（两份产物都按它校验）。
- neuron-android-report.json —— **既有形状的兼容投影**（只搬运，不重新判定）⇒ ⇒ 给 scripts/check-neuron-android-report.mjs 判。
- 本文件（md）—— 面向人的摘要，由上面两份结构化数据生成。

### md 去留结论

- **结论：md 保留，但降级为「面向人的摘要」，由结构化数据生成。**
- **理由**：文档页（第二个任务）要的是**可筛选**的结构化数据 ⇒ 事实源必须是机器可读的那一份 ⇒ md 天然做不到筛选 ⇒ ⇒ 把它留作事实源只会招致第二份手写数字漂移；反过来**停写** md 会打断既有消费方（仓内已有报告页按 md 读）。⇒ ⇒ 折中＝**唯一事实源是结构化数据，md 是它的投影**。
- **纪律**：md 里**不许**再手写任何数字 ⇒ 每一格读数都从 cells.jsonl 渲染而来 ⇒ ⇒ 手改 md 会在下一次生成时被覆盖（这正是要的效果）。
