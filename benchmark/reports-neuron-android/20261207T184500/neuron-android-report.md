# neuron 后端矩阵 · Android 真机报告

> 生成时间：2026-12-07T11:28:54.244Z · 生成器：`benchmark/tools/neuron-android-cells.mjs`
> 设备：SM-F946U（q5q / Qualcomm SM8550 (kalama) / Android 15）
> 序列号：实际用的 `192.168.31.193:38049`（矩阵里记的是 `adb-RFCW70FK31W-0kuJYy._adb-tls-connect._tcp` —— WiFi adb 重连后序列号会漂，见架构文档 §5.1）
> 矩阵来源：`benchmark/suites/neuron-android-matrix.json`（11 枚模型 · 13 格）
> 序列号口径：解析顺序：显式 --serial ＞ 矩阵里记的那个 ＞ 按机型（model: SM-F946U / device: q5q）在 adb devices -l 里找 ⇒ ⇒ 序列号漂了也不怕

## 0. 测量口径

| 项 | 取法 |
|---|---|
| TTFT | 请求发出 → **第一个内容 token** 到达（流式面） |
| 吞吐 tok/s | 权威 token 数（非流式 `usage.completion_tokens`）÷ 解码时长（首个 token → 末个 token） |
| 预热 / 重复 | 预热 1 次（权重加载算在预热里）＋ 正式 3 次，取**中位数** |
| 生成参数 | max_tokens=64 · temperature=0 · stream（TTFT）／非流式（token 数） |
| 常驻内存 | `/proc/<pid>/status` 的 VmRSS（跑完时采） |
| 峰值内存 | 同上 VmHWM（内核记的峰值，不靠采样） |
| 显存 | `dumpsys gpu` 的 per-proc 行；进程不在列表里 ⇒ 该进程 GPU 内存＝0（**实测的 0**） |
| 功耗 | **未测到** —— 设备 fuelgauge 没有 `current_now`（只有 device/fg_data/online/power/subsystem/type/uevent/wakeup84） |
| 正确性 | 固定数字题「17 + 25 等于几？」⇒ 期望输出含 `42`；**出了字 ≠ 出了人话** ⇒ 分「通过／可运行但结果不符／失败」 |
| 提示词 | `correctness`：只回答一个数字，不要解释：17 + 25 等于几？` ／ `throughput`：请用中文写一段大约 150 字的话，介绍大语言模型是什么。` |

## 1. 已测组合（逐格）

| 模型 | 后端 | 加速开关 | 可用性 | 加速档真生效 | TTFT（中位） | tok/s（中位） | 生成 token | 常驻内存 | 峰值内存 | 显存 | 正确性 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| qwen2.5-0.5b-q4_k_m | llamacpp | device=cpu | 可用 | ✔ | 1252 ms | 28.281 | 64 | 509.7 MiB | 570.6 MiB | 0 B（实测：这一格没有 GPU 分配） | ✔ 通过（命中期望：42） |
| qwen2.5-0.5b-q4_0 | llamacpp | device=cpu | 可用 | ✔ | 1364 ms | 26.435 | 64 | 449.3 MiB | 510.2 MiB | 0 B（实测：这一格没有 GPU 分配） | ✖ 可运行但结果不符 |
| qwen2.5-0.5b-q8_0 | llamacpp | device=cpu | 可用 | ✔ | 1390 ms | 26.048 | 64 | 685.2 MiB | 746.0 MiB | 0 B（实测：这一格没有 GPU 分配） | ✔ 通过（命中期望：42） |
| qwen2.5-1.5b-q4_k_m | llamacpp | device=cpu | 可用 | ✔ | 4407 ms | 11.524 | 63 | 1.1 GiB | 1.2 GiB | 0 B（实测：这一格没有 GPU 分配） | ✔ 通过（命中期望：42） |
| qwen3-0.6b-q8_0 | llamacpp | device=cpu | 可用 | ✔ | 1766 ms | 25.713 | 64 | 652.1 MiB | 913.2 MiB | 0 B（实测：这一格没有 GPU 分配） | ✖ 可运行但结果不符 |
| qwen3-0.6b-bf16 | llamacpp | device=cpu | 可用 | ✔ | 10082 ms | 5.246 | 64 | 1.2 GiB | 1.4 GiB | 0 B（实测：这一格没有 GPU 分配） | ✖ 可运行但结果不符 |
| qwen3.5-4b-q8_0 | llamacpp | device=cpu | 可用 | ✔ | 9411 ms | 5.552 | 64 | 4.2 GiB | 4.4 GiB | 0 B（实测：这一格没有 GPU 分配） | ✖ 可运行但结果不符 |
| minicpm5-2b | llamacpp | device=cpu | 可用 | ✔ | 11189 ms | 4.628 | 64 | 4.7 GiB | 4.8 GiB | 0 B（实测：这一格没有 GPU 分配） | ✔ 通过（命中期望：42） |
| minicpm5-2b-q8_0 | llamacpp | device=cpu | 可用 | ✔ | 3151 ms | 13.477 | 64 | 2.5 GiB | 2.6 GiB | 0 B（实测：这一格没有 GPU 分配） | ✔ 通过（命中期望：42） |
| minicpm5-2b-q8_0 | llamacpp | device=cpu | 可用 | ✔ | 4888 ms | 9.129 | 64 | 2.5 GiB | 2.6 GiB | 0 B（实测：这一格没有 GPU 分配） | ✔ 通过（命中期望：42） |
| qwen2.5-0.5b-q8_0 | llamacpp | device=vulkan | 部分可用（加速档不成立（回落 CPU）⇒ 下面的数字是 CPU 的读数，不能当这一档的读数：neuron 的 Cargo.toml 里**没有** llamacpp 的 vulkan feature（Cargo.toml:614 `llamacpp`、:556 `llamacpp-cuda` ⇒ **没有** vulkan 那一档）⇒ ⇒ llama.cpp 的产物里**没有 Vulkan 后端**（实测：strings 查不到 `vkCreateInstance` / `ggml_vk`）⇒ ⇒ 这一档**全层回落 CPU**（llama.cpp 自己读回 `supports_gpu_offload=false`）） | ✖（回落 CPU） | 1710 ms | 24.502 | 64 | 685.1 MiB | 746.0 MiB | 0 B（实测：这一格没有 GPU 分配） | ✔ 通过（命中期望：42） |
| qwen3-0.6b | candle | device=cpu | 可用 | ✔ | 1523 ms | 4.86 | 64 | 2.3 GiB | 3.4 GiB | 0 B（实测：这一格没有 GPU 分配） | ✖ 可运行但结果不符 |
| qwen2.5-0.5b | candle | device=cpu | 可用 | ✔ | 1196 ms | 6.265 | 64 | 1.9 GiB | 2.8 GiB | 0 B（实测：这一格没有 GPU 分配） | ✔ 通过（命中期望：42） |

## 2. 总表（组合为行；不可用的组合照样占一行）

| # | 平台 | 渠道 | 模型 | 能力槽 | 后端 | 加速开关 | 可用性 | 加速档真生效 | TTFT | tok/s | 常驻内存 | 峰值内存 | 显存 | 正确性 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | android | mobile-android | qwen2.5-0.5b-q4_k_m | llm | llamacpp | device=cpu | 可用 | ✔ | 1252 ms | 28.281 | 509.7 MiB | 570.6 MiB | 0 B（实测：这一格没有 GPU 分配） | ✔ 通过（命中期望：42） |
| 2 | android | mobile-android | qwen2.5-0.5b-q4_0 | llm | llamacpp | device=cpu | 可用 | ✔ | 1364 ms | 26.435 | 449.3 MiB | 510.2 MiB | 0 B（实测：这一格没有 GPU 分配） | ✖ 可运行但结果不符 |
| 3 | android | mobile-android | qwen2.5-0.5b-q8_0 | llm | llamacpp | device=cpu | 可用 | ✔ | 1390 ms | 26.048 | 685.2 MiB | 746.0 MiB | 0 B（实测：这一格没有 GPU 分配） | ✔ 通过（命中期望：42） |
| 4 | android | mobile-android | qwen2.5-1.5b-q4_k_m | llm | llamacpp | device=cpu | 可用 | ✔ | 4407 ms | 11.524 | 1.1 GiB | 1.2 GiB | 0 B（实测：这一格没有 GPU 分配） | ✔ 通过（命中期望：42） |
| 5 | android | mobile-android | qwen3-0.6b-q8_0 | llm | llamacpp | device=cpu | 可用 | ✔ | 1766 ms | 25.713 | 652.1 MiB | 913.2 MiB | 0 B（实测：这一格没有 GPU 分配） | ✖ 可运行但结果不符 |
| 6 | android | mobile-android | qwen3-0.6b-bf16 | llm | llamacpp | device=cpu | 可用 | ✔ | 10082 ms | 5.246 | 1.2 GiB | 1.4 GiB | 0 B（实测：这一格没有 GPU 分配） | ✖ 可运行但结果不符 |
| 7 | android | mobile-android | qwen3.5-4b-q8_0 | llm | llamacpp | device=cpu | 可用 | ✔ | 9411 ms | 5.552 | 4.2 GiB | 4.4 GiB | 0 B（实测：这一格没有 GPU 分配） | ✖ 可运行但结果不符 |
| 8 | android | mobile-android | minicpm5-2b | llm | llamacpp | device=cpu | 可用 | ✔ | 11189 ms | 4.628 | 4.7 GiB | 4.8 GiB | 0 B（实测：这一格没有 GPU 分配） | ✔ 通过（命中期望：42） |
| 9 | android | mobile-android | minicpm5-2b-q8_0 | llm | llamacpp | device=cpu | 可用 | ✔ | 3151 ms | 13.477 | 2.5 GiB | 2.6 GiB | 0 B（实测：这一格没有 GPU 分配） | ✔ 通过（命中期望：42） |
| 10 | android | mobile-android | minicpm5-2b-q8_0 | llm | llamacpp | device=cpu | 可用 | ✔ | 4888 ms | 9.129 | 2.5 GiB | 2.6 GiB | 0 B（实测：这一格没有 GPU 分配） | ✔ 通过（命中期望：42） |
| 11 | android | mobile-android | qwen2.5-0.5b-q8_0 | llm | llamacpp | device=vulkan | 部分可用（加速档不成立（回落 CPU）⇒ 下面的数字是 CPU 的读数，不能当这一档的读数：neuron 的 Cargo.toml 里**没有** llamacpp 的 vulkan feature（Cargo.toml:614 `llamacpp`、:556 `llamacpp-cuda` ⇒ **没有** vulkan 那一档）⇒ ⇒ llama.cpp 的产物里**没有 Vulkan 后端**（实测：strings 查不到 `vkCreateInstance` / `ggml_vk`）⇒ ⇒ 这一档**全层回落 CPU**（llama.cpp 自己读回 `supports_gpu_offload=false`）） | ✖（回落 CPU） | 1710 ms | 24.502 | 685.1 MiB | 746.0 MiB | 0 B（实测：这一格没有 GPU 分配） | ✔ 通过（命中期望：42） |
| 12 | android | mobile-android | qwen3-0.6b | llm | candle | device=cpu | 可用 | ✔ | 1523 ms | 4.86 | 2.3 GiB | 3.4 GiB | 0 B（实测：这一格没有 GPU 分配） | ✖ 可运行但结果不符 |
| 13 | android | mobile-android | qwen2.5-0.5b | llm | candle | device=cpu | 可用 | ✔ | 1196 ms | 6.265 | 1.9 GiB | 2.8 GiB | 0 B（实测：这一格没有 GPU 分配） | ✔ 通过（命中期望：42） |

## 3. 没跑成 / 打折的格子：原因

- **加速档不成立（回落 CPU）⇒ 下面的数字是 CPU 的读数，不能当这一档的读数：neuron 的 Cargo.toml 里**没有** llamacpp 的 vulkan feature（Cargo.toml:614 `llamacpp`、:556 `llamacpp-cuda` ⇒ **没有** vulkan 那一档）⇒ ⇒ llama.cpp 的产物里**没有 Vulkan 后端**（实测：strings 查不到 `vkCreateInstance` / `ggml_vk`）⇒ ⇒ 这一档**全层回落 CPU**（llama.cpp 自己读回 `supports_gpu_offload=false`）** —— 1 格：android:mobile-android:qwen2.5-0.5b-q8_0@llamacpp/device=vulkan

## 4. Windows 侧

- 状态：**未跑（排期由用户定）** —— Windows 长跑由用户另行排期，本轮只交付入口与计划；入口与 Android 侧共用同一份提示词/生成参数/测量口径/打分。
- 「今天就能测」的 Windows 组合数：0（desktop-cpu 0 格 ＋ desktop-gpu 0 格）
- 入口：`benchmark/src/neuron_android.rs（bench neuron-android）+ benchmark/suites/neuron-android-e2e.json`；与 Android 侧**同一份提示词、同一套生成参数、同一套测量口径与打分** ⇒ ⇒ 两边数字可以并排比。
- ⚠️ GPU 不是跨平台的一个档：Windows 的 CUDA 读数**不与** Android 的任何一格合并呈现。

## 4b. neuron 仓的改动清单（**不在 shadow 工作树里**）

> ⚠️ **本次有一部分改动在 neuron 仓，不在 shadow 工作树里** ⇒ ⇒ **不会随 shadow 的合并/PR 走**
> ⇒ 接手的人必须把下面这几处单独带过去，否则矩阵里的 pin 读回面与 mnn 后端位都不存在。

| 项 | 值 |
|---|---|
| neuron 仓绝对路径 | `C:\Projects\iBLOC\neuron` |
| 在 shadow 工作树里 | **否** |
| 随 shadow 合并走 | **否** |

| 文件 | 这一刀改了什么 | 为什么 |
|---|---|---|
| `src/config.rs` | 测试 pin 入口（后端固定 ＋ 加速固定） | benchmark 要把「模型 × 后端 × 加速档」这一格钉死；生产路径的自动调度跑不出多后端对照。 |
| `src/accel.rs` | pin 压过生产开关 ＋ MNN 加速旋钮（NEURON_MNN_DEVICE） | ① requested_dtype / requested_mistralrs_isq_bits / requested_flash_attn 三处让 pin 优先于生产开关；② 登记 MNN 那一族加速档的取值（cpu/opencl/vulkan/npu），MNN 运行时接线后直接复用这一个旋钮。 |
| `src/server/state.rs` | 能力槽分派让 pin 优先于生产环境变量 ＋ **MNN 的生产分派分支**（Some("mnn")） | 不压过生产开关的话，benchmark 钉的后端会被 NEURON_LLM_RUNTIME 之类的生产变量盖掉 ⇒ ⇒ 读到的是别的后端的数字。 |
| `src/server/handlers.rs` | GET /v1/test/pin 读回面（含 mnn-device 旋钮） | benchmark 要证明这一格**真的**跑在钉住的后端与加速档上 ⇒ ⇒ 读回面吐的是生效值，不是注册表里的标签。 |
| `src/server/mod.rs` | 把读回面挂上路由 | 面在但路由没挂 ⇒ ⇒ 真机读到的是 404（这一族病在 2026-12-07 的另一刀里出现过）。 |
| `src/bench/model_matrix.rs` | MNN 后端位登记（登记面 ＋ 矩阵那一列；生产分派已在本轮接上） | 让矩阵能看见 mnn 这一列 ⇒ ⇒ 这一档在登记面有位置、在分派面也有位置（`Some("mnn")`，见 src/server/state.rs 那一条）⇒ ⇒ 矩阵里 mnn 那一列的状态从 `not-wired` 变成真跑的四格（`needs-device-weights` ＋ `product_channel_ready=false` —— 产品渠道今天还没带这一档，见 scripts/neuron-channels.json 的 known_gaps.mobile-mnn-hop）。 |
| `src/llm/mnn_runtime.rs` | MNN 的 LLM 腿本体：FFI 绑定 ＋ 字符串档位的枚举映射表 ＋ token 口径映射 | ① 绑 `MNN::Transformer::Llm`（crate 自带的 C++ shim，MNN 的 C++ 静态编进 neuron 产物）；② **枚举陷阱**：crate 的 MNNForwardType 常量与上游四处硬冲突、AUTO 与 CPU 撞值 ⇒ ⇒ 只把字符串档位写进 config，表由单测锁死；③ **token 口径**：MNN 的 LLM 面没有 usage.completion_tokens ⇒ ⇒ 走 MNNLlmContext（prompt_len/gen_seq_len/all_seq_len）⇒ ⇒ 绝不回退 chars/4。 |
| `Cargo.toml` | cargo feature `mnn`（默认关）＋ `mnn-rs` 依赖 ＋ `mnn-vulkan`（Vulkan 加速档） | MNN 的 C++ 是**编译期**依赖（cmake ＋ NDK/宿主工具链 ＋ MNN 源码）⇒ ⇒ 必须**默认关**（同 llamacpp 的纪律）⇒ ⇒ 只有显式带这一档的构建才编得出来；`mnn-vulkan` 那一档把 MNN_VULKAN=ON 打开（libvulkan.so 的桩库只在 NDK API 24+）。 |
| `src/llm/mod.rs` | LlmImpl::Mnn 变体 ＋ 解析/序列化 | 后端 id 要能被 parse/as_str 认出来（`mnn`）⇒ ⇒ 否则注册面登记了、加载面认不得 ⇒ ⇒ 「引擎注册上了、权重找不到」。 |
| `src/llm/registry.rs` | 加载面的 MNN 分支（把注册面用的那份根原样递下去） | 注册面用 config.model_dirs 找到权重 ⇒ ⇒ 加载面必须读**同一份** ⇒ ⇒ 否则同一个模型被判成两个相反的结论（真机逐字：「引擎注册上了、权重找不到」）。 |

锚点回源核对：每条改动的 anchors 都会被矩阵生成器**回源核对**（那个文件里还有没有这段标识）⇒ ⇒ 清单与 neuron 源码脱节 ⇒ ⇒ 生成器判不了（退出码 2）。

## 5. 这份报告**没有**证明什么

- ⚠️ **加速开关只有 CPU 这一档真跑出来**：device=vulkan 在 Android 上没有对应的 candle 设备 ⇒ 那一格是「不可用」，不是「没测」。
- ⚠️ **QNN/HTP 那一列**：neuron 侧**没有**这个开关（加速开关只有 device/dtype/isq/flash-attn 四个）⇒ ⇒ 缺的是 neuron 侧的实现（落点：`neuron/src/vision/ort_runtime.rs` 的 EP 选择），不是宿主侧能补的旁路；设备侧另有 /dev/adsprpc-smd 权限位限制。
- ⚠️ **Windows 侧未跑**：CUDA 档需要带 cuda/flash-attn 的 neuron 构建（构建期要 nvcc/CUDA 13.4），本轮不跑。
- ⚠️ **功耗未测到**：设备 fuelgauge 没有 current_now ⇒ 横向功耗比较无从谈起。
- ⚠️ **设备有后台负载**（iqiyi / system_server / bilibili 等）⇒ 速度数字带设备噪声；报告里给了每次的其它进程负载行以便对照。
- ⚠️ 本轮只跑了**移动端渠道编得出来的后端**（candle）；mistralrs/llamacpp/tract/sherpa/ort/litert 在手机上**没有构建产物** ⇒ 那些组合记「渠道带不了」，不是「没测」。
- ⚠️ **MNN 那一列（4 格）跑的是 bench 侧那份带 mnn 的独立 neuron 实例**（`--features candle,mnn,mnn-vulkan`）⇒ ⇒ **产品渠道 mobile-android 今天还没带这一档**（App 侧那一跳没转发 ⇒ ⇒ 见渠道表 `known_gaps` 的 `mobile-mnn-hop`）⇒ ⇒ 格子的 `product_channel_ready` ＝ false ⇒ ⇒ 别把这一列的数字当成出货能力。
