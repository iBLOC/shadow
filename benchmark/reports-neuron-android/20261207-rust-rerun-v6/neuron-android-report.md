# neuron × Android 真机矩阵报告（面向人的摘要）

> ⚠️ **这份 md 不是事实源** —— 事实源是同目录的 run.json ＋ cells.jsonl（schema shadow.neuron-android-data/1）⇒ ⇒ 本文件由那两份文件生成 ⇒ ⇒ 要筛要查请读结构化数据。
> run_id：20261207-rust-rerun-v6 · 生成时间：2026-12-07T17:41:15Z · 模式：device
> 设备：SM-F946U（q5q / Qualcomm SM8550 (kalama) / Android 15 · arm64-v8a）· 序列号：adb-RFCW70FK31W-0kuJYy (2)._adb-tls-connect._tcp
> 来源仓：shadow @ c8cbb5ec79a7493ae0d297e1138b970bccb8b82a（工作树脏）· neuron @ 257c313a782ac3cbe79556050ac1c5b9c8bd3f60（工作树脏）
> 矩阵出处：benchmark/suites/neuron-android-bench-local.json（13 格，其中 android 13 格）· 套件：neuron-android-e2e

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
| qwen2.5-0.5b-q4_k_m | llamacpp | device=cpu | ✔ 可用 | ✔ 生效 | 1236 ms | 28.181 | 64 | 508.6 MB | 569.5 MB | 0 B（实测的 0：这一格没占 GPU 内存） | ✔ 通过 |
| qwen2.5-0.5b-q4_0 | llamacpp | device=cpu | ✔ 可用 | ✔ 生效 | 1354 ms | 26.080 | 64 | 449.4 MB | 510.3 MB | 0 B（实测的 0：这一格没占 GPU 内存） | ◐ 可运行但结果不符 |
| qwen2.5-0.5b-q8_0 | llamacpp | device=cpu | ✔ 可用 | ✔ 生效 | 1325 ms | 26.711 | 64 | 684.0 MB | 744.8 MB | 0 B（实测的 0：这一格没占 GPU 内存） | ✔ 通过 |
| qwen2.5-1.5b-q4_k_m | llamacpp | device=cpu | ✔ 可用 | ✔ 生效 | 3747 ms | 12.605 | 63 | 1105.1 MB | 1199.9 MB | 0 B（实测的 0：这一格没占 GPU 内存） | ✔ 通过 |
| qwen3-0.6b-q8_0 | llamacpp | device=cpu | ✔ 可用 | ✔ 生效 | 1739 ms | 25.995 | 64 | 649.7 MB | 910.8 MB | 0 B（实测的 0：这一格没占 GPU 内存） | ◐ 可运行但结果不符 |
| qwen3-0.6b-bf16 | llamacpp | device=cpu | ✔ 可用 | ✔ 生效 | 11840 ms | 4.497 | 64 | 1183.0 MB | 1444.3 MB | 0 B（实测的 0：这一格没占 GPU 内存） | ◐ 可运行但结果不符 |
| qwen3.5-4b-q8_0 | llamacpp | device=cpu | ✔ 可用 | ✔ 生效 | 9341 ms | 5.369 | 64 | 4331.0 MB | 4508.6 MB | 0 B（实测的 0：这一格没占 GPU 内存） | ◐ 可运行但结果不符 |
| minicpm5-2b | llamacpp | device=cpu | ✔ 可用 | ✔ 生效 | 11543 ms | 4.486 | 64 | 4841.5 MB | 4956.4 MB | 0 B（实测的 0：这一格没占 GPU 内存） | ✔ 通过 |
| minicpm5-2b-q8_0 | llamacpp | device=cpu | ✔ 可用 | ✔ 生效 | 5622 ms | 8.937 | 64 | 2593.5 MB | 2708.6 MB | 0 B（实测的 0：这一格没占 GPU 内存） | ✔ 通过 |
| minicpm5-2b-q8_0 | llamacpp | device=cpu | ✔ 可用 | ✔ 生效 | 5591 ms | 8.919 | 64 | 2592.8 MB | 2707.8 MB | 0 B（实测的 0：这一格没占 GPU 内存） | ✔ 通过 |
| qwen2.5-0.5b-q8_0 | llamacpp | device=vulkan | ◐ 部分可用（加速档不成立（回落 CPU）⇒ 下面的数字是 CPU 的读数，不能当这一档的读数：neuron/Cargo.toml —— **没有** llamacpp 的 vulkan feature（只有 `llamacpp` 与 `llamacpp-cuda`）⇒ ⇒ llama.cpp 的产物里**没有 Vulkan 后端**（实测：strings 查不到 `vkCreateInstance` / `ggml_vk`）⇒ ⇒ 这一档**全层回落 CPU**（llama.cpp 自己读回 `supports_gpu_offload=false`）） | ✘ 回落（neuron/Cargo.toml —— **没有** llamacpp 的 vulkan feature（只有 `llamacpp` 与 `llamacpp-cuda`）⇒ ⇒ llama.cpp 的产物里**没有 Vulkan 后端**（实测：strings 查不到 `vkCreateInstance` / `ggml_vk`）⇒ ⇒ 这一档**全层回落 CPU**（llama.cpp 自己读回 `supports_gpu_offload=false`）） | 1662 ms | 23.801 | 64 | 684.9 MB | 745.7 MB | 0 B（实测的 0：这一格没占 GPU 内存） | ✔ 通过 |
| qwen3-0.6b | candle | device=cpu | ✔ 可用 | ✔ 生效 | 1430 ms | 4.211 | 64 | 2356.0 MB | 3447.6 MB | 0 B（实测的 0：这一格没占 GPU 内存） | ◐ 可运行但结果不符 |
| qwen2.5-0.5b | candle | device=cpu | ✔ 可用 | ✔ 生效 | 1038 ms | 5.839 | 64 | 1934.6 MB | 2854.6 MB | 0 B（实测的 0：这一格没占 GPU 内存） | ✔ 通过 |

## 2. 总表（组合为行；不可用的组合照样占一行）

| # | 模型 | 后端 | 加速开关 | 可用性 | 加速档真生效 | TTFT | tok/s | 生成 token | 常驻内存 | 峰值内存 | 显存 | 正确性 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | qwen2.5-0.5b-q4_k_m | llamacpp | device=cpu | ✔ 可用 | ✔ 生效 | 1236 ms | 28.181 | 64 | 508.6 MB | 569.5 MB | 0 B（实测的 0：这一格没占 GPU 内存） | ✔ 通过 |
| 2 | qwen2.5-0.5b-q4_0 | llamacpp | device=cpu | ✔ 可用 | ✔ 生效 | 1354 ms | 26.080 | 64 | 449.4 MB | 510.3 MB | 0 B（实测的 0：这一格没占 GPU 内存） | ◐ 可运行但结果不符 |
| 3 | qwen2.5-0.5b-q8_0 | llamacpp | device=cpu | ✔ 可用 | ✔ 生效 | 1325 ms | 26.711 | 64 | 684.0 MB | 744.8 MB | 0 B（实测的 0：这一格没占 GPU 内存） | ✔ 通过 |
| 4 | qwen2.5-1.5b-q4_k_m | llamacpp | device=cpu | ✔ 可用 | ✔ 生效 | 3747 ms | 12.605 | 63 | 1105.1 MB | 1199.9 MB | 0 B（实测的 0：这一格没占 GPU 内存） | ✔ 通过 |
| 5 | qwen3-0.6b-q8_0 | llamacpp | device=cpu | ✔ 可用 | ✔ 生效 | 1739 ms | 25.995 | 64 | 649.7 MB | 910.8 MB | 0 B（实测的 0：这一格没占 GPU 内存） | ◐ 可运行但结果不符 |
| 6 | qwen3-0.6b-bf16 | llamacpp | device=cpu | ✔ 可用 | ✔ 生效 | 11840 ms | 4.497 | 64 | 1183.0 MB | 1444.3 MB | 0 B（实测的 0：这一格没占 GPU 内存） | ◐ 可运行但结果不符 |
| 7 | qwen3.5-4b-q8_0 | llamacpp | device=cpu | ✔ 可用 | ✔ 生效 | 9341 ms | 5.369 | 64 | 4331.0 MB | 4508.6 MB | 0 B（实测的 0：这一格没占 GPU 内存） | ◐ 可运行但结果不符 |
| 8 | minicpm5-2b | llamacpp | device=cpu | ✔ 可用 | ✔ 生效 | 11543 ms | 4.486 | 64 | 4841.5 MB | 4956.4 MB | 0 B（实测的 0：这一格没占 GPU 内存） | ✔ 通过 |
| 9 | minicpm5-2b-q8_0 | llamacpp | device=cpu | ✔ 可用 | ✔ 生效 | 5622 ms | 8.937 | 64 | 2593.5 MB | 2708.6 MB | 0 B（实测的 0：这一格没占 GPU 内存） | ✔ 通过 |
| 10 | minicpm5-2b-q8_0 | llamacpp | device=cpu | ✔ 可用 | ✔ 生效 | 5591 ms | 8.919 | 64 | 2592.8 MB | 2707.8 MB | 0 B（实测的 0：这一格没占 GPU 内存） | ✔ 通过 |
| 11 | qwen2.5-0.5b-q8_0 | llamacpp | device=vulkan | ◐ 部分可用（加速档不成立（回落 CPU）⇒ 下面的数字是 CPU 的读数，不能当这一档的读数：neuron/Cargo.toml —— **没有** llamacpp 的 vulkan feature（只有 `llamacpp` 与 `llamacpp-cuda`）⇒ ⇒ llama.cpp 的产物里**没有 Vulkan 后端**（实测：strings 查不到 `vkCreateInstance` / `ggml_vk`）⇒ ⇒ 这一档**全层回落 CPU**（llama.cpp 自己读回 `supports_gpu_offload=false`）） | ✘ 回落（neuron/Cargo.toml —— **没有** llamacpp 的 vulkan feature（只有 `llamacpp` 与 `llamacpp-cuda`）⇒ ⇒ llama.cpp 的产物里**没有 Vulkan 后端**（实测：strings 查不到 `vkCreateInstance` / `ggml_vk`）⇒ ⇒ 这一档**全层回落 CPU**（llama.cpp 自己读回 `supports_gpu_offload=false`）） | 1662 ms | 23.801 | 64 | 684.9 MB | 745.7 MB | 0 B（实测的 0：这一格没占 GPU 内存） | ✔ 通过 |
| 12 | qwen3-0.6b | candle | device=cpu | ✔ 可用 | ✔ 生效 | 1430 ms | 4.211 | 64 | 2356.0 MB | 3447.6 MB | 0 B（实测的 0：这一格没占 GPU 内存） | ◐ 可运行但结果不符 |
| 13 | qwen2.5-0.5b | candle | device=cpu | ✔ 可用 | ✔ 生效 | 1038 ms | 5.839 | 64 | 1934.6 MB | 2854.6 MB | 0 B（实测的 0：这一格没占 GPU 内存） | ✔ 通过 |

## 3. 没跑成 / 打折的格子：原因

- **加速档不成立（回落 CPU）⇒ 下面的数字是 CPU 的读数，不能当这一档的读数：neuron/Cargo.toml —— **没有** llamacpp 的 vulkan feature（只有 `llamacpp` 与 `llamacpp-cuda`）⇒ ⇒ llama.cpp 的产物里**没有 Vulkan 后端**（实测：strings 查不到 `vkCreateInstance` / `ggml_vk`）⇒ ⇒ 这一档**全层回落 CPU**（llama.cpp 自己读回 `supports_gpu_offload=false`）** —— 1 格：android:mobile-android:qwen2.5-0.5b-q8_0@llamacpp/device=vulkan

## 4. 权重件身份（稳定 cell id 的最后一段）

| 模型 | 量化 | dtype | 权重件（sha256 前 12 位 ＋ 字节数） | cell id |
|---|---|---|---|---|
| qwen2.5-0.5b-q4_k_m | q4_k_m | — | q4_k_m-4ebf6ebd5837-491400032 | android:mobile-android:qwen2.5-0.5b-q4_k_m@llamacpp/device=cpu#q4_k_m-4ebf6ebd5837-491400032 |
| qwen2.5-0.5b-q4_0 | q4_0 | — | q4_0-b734ef13186d-428730208 | android:mobile-android:qwen2.5-0.5b-q4_0@llamacpp/device=cpu#q4_0-b734ef13186d-428730208 |
| qwen2.5-0.5b-q8_0 | q8_0 | — | q8_0-be620e551b16-675710816 | android:mobile-android:qwen2.5-0.5b-q8_0@llamacpp/device=cpu#q8_0-be620e551b16-675710816 |
| qwen2.5-1.5b-q4_k_m | q4_k_m | — | q4_k_m-5258e406d711-1117320736 | android:mobile-android:qwen2.5-1.5b-q4_k_m@llamacpp/device=cpu#q4_k_m-5258e406d711-1117320736 |
| qwen3-0.6b-q8_0 | q8_0 | — | q8_0-83b9128978cc-639446688 | android:mobile-android:qwen3-0.6b-q8_0@llamacpp/device=cpu#q8_0-83b9128978cc-639446688 |
| qwen3-0.6b-bf16 | bf16 | — | bf16-111487ba54a1-1198182848 | android:mobile-android:qwen3-0.6b-bf16@llamacpp/device=cpu#bf16-111487ba54a1-1198182848 |
| qwen3.5-4b-q8_0 | q8_0 | — | q8_0-a182a41c57a2-4482403488 | android:mobile-android:qwen3.5-4b-q8_0@llamacpp/device=cpu#q8_0-a182a41c57a2-4482403488 |
| minicpm5-2b | f16 | — | f16-64fcc3cc87b6-5039008704 | android:mobile-android:minicpm5-2b@llamacpp/device=cpu#f16-64fcc3cc87b6-5039008704 |
| minicpm5-2b-q8_0 | q8_0 | — | q8_0-8158619571e8-2679712704 | android:mobile-android:minicpm5-2b-q8_0@llamacpp/device=cpu#q8_0-8158619571e8-2679712704 |
| minicpm5-2b-q8_0 | q8_0 | — | q8_0-8158619571e8-2679712704 | android:mobile-android:minicpm5-2b-q8_0@llamacpp/device=cpu/budget=13000MB#q8_0-8158619571e8-2679712704 |
| qwen2.5-0.5b-q8_0 | q8_0 | — | q8_0-be620e551b16-675710816 | android:mobile-android:qwen2.5-0.5b-q8_0@llamacpp/device=vulkan#q8_0-be620e551b16-675710816 |
| qwen3-0.6b | — | bfloat16 | bfloat16-23f408a85554-1519182365 | android:mobile-android:qwen3-0.6b@candle/device=cpu#bfloat16-23f408a85554-1519182365 |
| qwen2.5-0.5b | — | bfloat16 | bfloat16-05b61d72bec3-999586347 | android:mobile-android:qwen2.5-0.5b@candle/device=cpu#bfloat16-05b61d72bec3-999586347 |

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
