# neuron 后端矩阵 · Android 真机报告

## 1. 标题与基准机

- 报告 schema：`shadow.neuron-android-report/1`　生成时间（UTC）：`2026-12-07T14:44:25Z`　模式：`dry-run`
- 套件：`neuron-android-e2e`
- 矩阵出处：`benchmark/suites/neuron-android-bench-local.json`（schema `shadow.neuron-android-matrix/1`，生成于 `2026-12-07T10:18:44.024Z`，生成器 `benchmark/tools/neuron-android-cells.mjs（本轮子矩阵：llamacpp 腿 ＋ 量化阶梯 ＋ 新增模型 ＋ 回落/预算实验档）`；共 13 格，其中 Android 13 格）
- 基准机：`SM-F946U`（q5q / adb-RFCW70FK31W-0kuJYy._adb-tls-connect._tcp），SoC `Qualcomm SM8550 (kalama)`，Android `15`，ABI `arm64-v8a`
- 实际用的 adb 序列号：`adb-RFCW70FK31W-0kuJYy._adb-tls-connect._tcp`（矩阵里记的是 `adb-RFCW70FK31W-0kuJYy._adb-tls-connect._tcp`；这台机走 WiFi adb，序列号会变 ⇒ 按机型回退匹配）
- 设备侧加速库（在位 ≠ 可用，见矩阵备注）：libSNPE.so、libSnpeCpu.so、libSnpeGpu.so、libSnpeHtpV73Stub.so、libqnnengine.so、libsnap_qnn.so、libsnpe_dsp_domains_v3.so、libsnpe_wrapper.so、libsnpemw.so
- 宿主模型根：`C:\Users\87462\.neuron\models`　adb：`C:\Users\87462\AppData\Local\Android\Sdk\platform-tools\adb.exe`
- 设备侧工作目录：`/data/local/tmp/neuron-bench`　neuron 二进制：`neuron_server`

基准机自带备注（来自矩阵，逐字带过来）：

- QNN/SNPE 运行时库在 /vendor/lib64/ 在位；/vendor/lib64/qnn/ 目录不存在（三星自有封装 libsnap_qnn.so 不导出标准 QNN API）。
- libSnpeHtpV73Stub.so 对应 Hexagon V73 HTP（骁龙 8 Gen 2 的 HTP 代际）。
- ⚠️ 库在位 ≠ 加速可用：已实测 /dev/adsprpc-smd 权限位为 crw-rw-r--（owner 才可写）⇒ 普通 app 与 shell 域都开不了 DSP 节点 ⇒ QNN transport 失败（error 4000 → deviceCreate 14001）⇒ 随后 segfault。证据：host:bench-tools/android-bench-results/REPORT.md
- ⚠️ **neuron 侧今天没有任何后端暴露 QNN/HTP 开关** —— 加速开关只有 NEURON_DEVICE / NEURON_LLM_DTYPE / NEURON_MISTRALRS_ISQ / NEURON_USE_FLASH_ATTN 四个（见本文件 accel_knobs）⇒ ⇒ 「QNN 这一格」在 neuron 口径下是**未测到 + 缺什么**，不是宿主侧能补的旁路。

## 2. 测量口径

| 项 | 取法 |
|---|---|
| TTFT | 请求发出 → **第一个内容 token** 到达（流式面） |
| 吞吐 tok/s | 权威 token 数（非流式 usage.completion_tokens）÷ 解码时长（首个 token → 末个 token） |
| 预热 / 重复 | 预热 1 次（权重加载算在预热里）＋ 正式 3 次，取**中位数** |
| 生成参数 | max_tokens=64 · temperature=0 · stream（TTFT）／非流式（权威 token 数） |
| 常驻 / 峰值内存 | /proc/<pid>/status 的 VmRSS（常驻）与 VmHWM（峰值） |
| 显存 | dumpsys gpu 的 per-proc 行；进程不在列表里 ⇒ 该进程 GPU 内存＝0（**实测的 0**） |
| 功耗 | **未测到** —— 设备 fuelgauge 没有 current_now（只有 device/fg_data/online/power/subsystem/type/uevent/wakeup84） |
| 正确性 | 固定数字题 ⇒ 期望输出含期望串；**出了字 ≠ 出了人话** ⇒ 分「通过／可运行但结果不符／失败／出错」 |
| 提示词 | correctness：`只回答一个数字，不要解释：17 + 25 等于几？` ／ throughput：`请用中文写一段大约 150 字的话，介绍大语言模型是什么。` |
| 后端 / 加速开关 | 后端＝**neuron 暴露的后端**；加速开关＝**neuron 的环境变量**（走 NEURON_TEST_BACKEND / NEURON_TEST_ACCEL pin，并用 GET /v1/test/pin 读回确认） |
| 宿主不许走的旁路 | QNN / SNPE / MNN / LiteRT 一律由 neuron 自己决定，宿主只调 neuron 的 HTTP 面 |

## 3. 总表

组合为行；**不可用 / 未测到的组合照样占一行**（少一行就看不出「缺什么」）。

| # | 模型 | 能力 | 后端 | 加速档 | 结论 | 加速档真生效 | TTFT 中位(ms) | tok/s 中位 | 总耗时中位(ms) | 正确性 | 原因 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | `qwen2.5-0.5b-q4_k_m` | llm | `llamacpp` | `device=cpu` | 未测到 | — | 未测到 | 未测到 | 未测到 | — | dry-run：dry-run：只展开计划，未连设备 |
| 2 | `qwen2.5-0.5b-q4_0` | llm | `llamacpp` | `device=cpu` | 未测到 | — | 未测到 | 未测到 | 未测到 | — | dry-run：dry-run：只展开计划，未连设备 |
| 3 | `qwen2.5-0.5b-q8_0` | llm | `llamacpp` | `device=cpu` | 未测到 | — | 未测到 | 未测到 | 未测到 | — | dry-run：dry-run：只展开计划，未连设备 |
| 4 | `qwen2.5-1.5b-q4_k_m` | llm | `llamacpp` | `device=cpu` | 未测到 | — | 未测到 | 未测到 | 未测到 | — | dry-run：dry-run：只展开计划，未连设备 |
| 5 | `qwen3-0.6b-q8_0` | llm | `llamacpp` | `device=cpu` | 未测到 | — | 未测到 | 未测到 | 未测到 | — | dry-run：dry-run：只展开计划，未连设备 |
| 6 | `qwen3-0.6b-bf16` | llm | `llamacpp` | `device=cpu` | 未测到 | — | 未测到 | 未测到 | 未测到 | — | dry-run：dry-run：只展开计划，未连设备 |
| 7 | `qwen3.5-4b-q8_0` | llm | `llamacpp` | `device=cpu` | 未测到 | — | 未测到 | 未测到 | 未测到 | — | dry-run：dry-run：只展开计划，未连设备 |
| 8 | `minicpm5-2b` | llm | `llamacpp` | `device=cpu` | 未测到 | — | 未测到 | 未测到 | 未测到 | — | dry-run：dry-run：只展开计划，未连设备 |
| 9 | `minicpm5-2b-q8_0` | llm | `llamacpp` | `device=cpu` | 未测到 | — | 未测到 | 未测到 | 未测到 | — | dry-run：dry-run：只展开计划，未连设备 |
| 10 | `minicpm5-2b-q8_0` | llm | `llamacpp` | `device=cpu` | 未测到 | — | 未测到 | 未测到 | 未测到 | — | dry-run：dry-run：只展开计划，未连设备 |
| 11 | `qwen2.5-0.5b-q8_0` | llm | `llamacpp` | `device=vulkan` | 未测到 | — | 未测到 | 未测到 | 未测到 | — | dry-run：dry-run：只展开计划，未连设备 |
| 12 | `qwen3-0.6b` | llm | `candle` | `device=cpu` | 未测到 | — | 未测到 | 未测到 | 未测到 | — | dry-run：dry-run：只展开计划，未连设备 |
| 13 | `qwen2.5-0.5b` | llm | `candle` | `device=cpu` | 未测到 | — | 未测到 | 未测到 | 未测到 | — | dry-run：dry-run：只展开计划，未连设备 |

## 4. 后端横向对比

同一后端下的所有「模型 × 加速档」合并成一行。后端是 **neuron 暴露的后端**，不是宿主的加速库。

| 后端 | 格数 | 可用 | 可用但结果不对 | 部分可用 | 不可用 | 未测到 | TTFT 中位(ms) | tok/s 中位 | 出现的未测到类别 |
|---|---|---|---|---|---|---|---|---|---|
| `candle` | 2 | 0 | 0 | 0 | 0 | 2 | 未测到 | 未测到 | dry-run |
| `llamacpp` | 11 | 0 | 0 | 0 | 0 | 11 | 未测到 | 未测到 | dry-run |

## 5. 加速开关横向对比

同一加速档下的所有「模型 × 后端」合并成一行。加速档是 **neuron 的环境变量**（NEURON_DEVICE / NEURON_LLM_DTYPE / NEURON_MISTRALRS_ISQ / NEURON_USE_FLASH_ATTN）。

| 加速档 | 格数 | 可用 | 可用但结果不对 | 部分可用 | 不可用 | 未测到 | TTFT 中位(ms) | tok/s 中位 | 出现的未测到类别 |
|---|---|---|---|---|---|---|---|---|---|
| `device=cpu` | 12 | 0 | 0 | 0 | 0 | 12 | 未测到 | 未测到 | dry-run |
| `device=vulkan` | 1 | 0 | 0 | 0 | 0 | 1 | 未测到 | 未测到 | dry-run |

## 6. 噪声与基线

- 预热 1 次（权重加载算在预热里）＋ 正式 3 次取中位数 ⇒ 每一格的样本量是 3
- 本次没有任何格跑出 ≥2 个成功样本 ⇒ **没有**格内离散度可报
- 本次没有「未测到」的遥测项
- 本次没测到设备整体 CPU 忙碌率（`/proc/stat` 两点快照不可比或读不到）
- 本次没采到设备上其它进程的 CPU 负载（背景噪声基线）
- 基线口径：`device=cpu` 是这一刀唯一的可比基线档；**Windows 侧的 `device=cuda` 不在 Android 报告里**（矩阵里它是另一个平台的档，Android 上不存在那一格）
- 已知未控的噪声：电池温度与充电状态会漂；本机 `current_now` 读不到 ⇒ 功耗无法归一（见「未测到」清单）

## 7. 不可用清单

| 模型 | 能力 | 后端 | 加速档 | 结论 | 类别 | 原因 |
|---|---|---|---|---|---|---|
| `qwen2.5-0.5b-q4_k_m` | llm | `llamacpp` | `device=cpu` | 未测到 | dry-run：dry-run：只展开计划，未连设备 |
| `qwen2.5-0.5b-q4_0` | llm | `llamacpp` | `device=cpu` | 未测到 | dry-run：dry-run：只展开计划，未连设备 |
| `qwen2.5-0.5b-q8_0` | llm | `llamacpp` | `device=cpu` | 未测到 | dry-run：dry-run：只展开计划，未连设备 |
| `qwen2.5-1.5b-q4_k_m` | llm | `llamacpp` | `device=cpu` | 未测到 | dry-run：dry-run：只展开计划，未连设备 |
| `qwen3-0.6b-q8_0` | llm | `llamacpp` | `device=cpu` | 未测到 | dry-run：dry-run：只展开计划，未连设备 |
| `qwen3-0.6b-bf16` | llm | `llamacpp` | `device=cpu` | 未测到 | dry-run：dry-run：只展开计划，未连设备 |
| `qwen3.5-4b-q8_0` | llm | `llamacpp` | `device=cpu` | 未测到 | dry-run：dry-run：只展开计划，未连设备 |
| `minicpm5-2b` | llm | `llamacpp` | `device=cpu` | 未测到 | dry-run：dry-run：只展开计划，未连设备 |
| `minicpm5-2b-q8_0` | llm | `llamacpp` | `device=cpu` | 未测到 | dry-run：dry-run：只展开计划，未连设备 |
| `minicpm5-2b-q8_0` | llm | `llamacpp` | `device=cpu` | 未测到 | dry-run：dry-run：只展开计划，未连设备 |
| `qwen2.5-0.5b-q8_0` | llm | `llamacpp` | `device=vulkan` | 未测到 | dry-run：dry-run：只展开计划，未连设备 |
| `qwen3-0.6b` | llm | `candle` | `device=cpu` | 未测到 | dry-run：dry-run：只展开计划，未连设备 |
| `qwen2.5-0.5b` | llm | `candle` | `device=cpu` | 未测到 | dry-run：dry-run：只展开计划，未连设备 |

## 8. 给 neuron 的结论

- 本次共 **13** 格：可用 **0**、可用但结果不对 **0**、部分可用 **0**、不可用 **0**、未测到 **13**
- **需要 neuron 侧补口 / 宿主侧补齐的类别**（按格数）：
  - `dry-run`：13 格（例：dry-run：只展开计划，未连设备；dry-run：只展开计划，未连设备）
