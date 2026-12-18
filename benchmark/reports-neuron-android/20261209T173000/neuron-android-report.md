# neuron × Android 真机报告 —— 向量化这一族（2026-12-09）

> **这一轮跑的是向量化**（embedding），不是 LLM ⇒ ⇒ 读数面是**加载 / 维度 / 相似度**
> ⇒ ⇒ TTFT、tok/s 那几格**不适用**（不是「没测到」，是**那一族没有那两格**）。
> ⚠️ **同口径**：设备与上游锚点用**同一张图**（sha256 钉死）、同一套 prompt、同口径池化。

## 1. 基准机

| 项 | 值 |
|---|---|
| 机型 | SM-F946U（三星 Z Fold 5） |
| SoC | Qualcomm SM8550 (kalama) / arm64-v8a |
| Android | 15 |
| 序列号 | adb-RFCW70FK31W-0kuJYy (2)._adb-tls-connect._tcp |
| 产物 | aarch64-linux-android 的 neuron_server（--no-default-features --features candle,llamacpp）（33206488 B） |

## 2. 总表

| 模型 | 档 | 状态 | 加载（冷） | 稳态中位 | 维度 | L2 | 令牌 | 常驻 RSS | 峰值 RSS | 加速档真生效 |
|---|---|---|---|---|---|---|---|---|---|---|
| `Qwen/Qwen3-Embedding-0.6B-GGUF` | device=cpu | available | 585.41 ms | 235.05 ms | 1024 | 1.000000 | 3/22 | 0.64 GiB | 0.86 GiB | ✔ |
| `Qwen/Qwen3-Embedding-0.6B-GGUF` | device=vulkan | partial | 515.34 ms | 225.19 ms | 1024 | 1.000000 | 3/22 | 0.64 GiB | 0.86 GiB | ✖ 回落 CPU |
| `lainsoykaf/WeMM-Embedding-2B-GGUF` | device=cpu | available | 1383.41 ms | 510.17 ms | 2048 | 1.000000 | 7/70/72 | 3.69 GiB | 3.75 GiB | ✔ |
| `lainsoykaf/WeMM-Embedding-2B-GGUF` | device=vulkan | partial | 1446.54 ms | 554.77 ms | 2048 | 1.000000 | 7/70/72 | 3.69 GiB | 3.75 GiB | ✖ 回落 CPU |

## 3. 相似度（固定 5 句，成对余弦）

| 模型 | 档 | s1·s2（相关） | s1·s3（相关） | s1·s4（无关） | s1·s5（无关） | s4·s5（无关） |
|---|---|---|---|---|---|---|
| `Qwen/Qwen3-Embedding-0.6B-GGUF` | device=cpu | 0.8898 | 0.6544 | 0.2123 | 0.1801 | 0.3001 |
| `Qwen/Qwen3-Embedding-0.6B-GGUF` | device=vulkan | 0.8898 | 0.6544 | 0.2123 | 0.1801 | 0.3001 |
| `lainsoykaf/WeMM-Embedding-2B-GGUF` | device=cpu | 0.8975 | 0.6028 | -0.0315 | 0.1137 | 0.0156 |
| `lainsoykaf/WeMM-Embedding-2B-GGUF` | device=vulkan | 0.8975 | 0.6028 | -0.0315 | 0.1137 | 0.0156 |

## 4. 对账（设备 ↔ 宿主 ↔ 上游官方 transformers）

| 模型 | 形状 | 设备 vs 宿主 | 设备 vs 上游 HF | 维度 |
|---|---|---|---|---|
| `Qwen/Qwen3-Embedding-0.6B-GGUF` | text | 0.999761 | 0.999650 | 1024 |
| `Qwen/Qwen3-Embedding-0.6B-GGUF` | text_instruct | 0.999453 | 0.999063 | 1024 |
| `Qwen/Qwen3-Embedding-0.6B-GGUF` | text | 0.999761 | 0.999650 | 1024 |
| `Qwen/Qwen3-Embedding-0.6B-GGUF` | text_instruct | 0.999453 | 0.999063 | 1024 |
| `lainsoykaf/WeMM-Embedding-2B-GGUF` | image_only | 0.999791 | 0.999029 | 2048 |
| `lainsoykaf/WeMM-Embedding-2B-GGUF` | image_text | 0.999761 | 0.999347 | 2048 |
| `lainsoykaf/WeMM-Embedding-2B-GGUF` | text | 0.999837 | 0.999628 | 2048 |
| `lainsoykaf/WeMM-Embedding-2B-GGUF` | image_only | 0.999791 | 0.999029 | 2048 |
| `lainsoykaf/WeMM-Embedding-2B-GGUF` | image_text | 0.999761 | 0.999347 | 2048 |
| `lainsoykaf/WeMM-Embedding-2B-GGUF` | text | 0.999837 | 0.999628 | 2048 |

## 5. 加速档

- `Qwen/Qwen3-Embedding-0.6B-GGUF` @ device=vulkan：**llama.cpp 无 Vulkan 后端 ⇒ 逐层落 CPU（实测日志）**
- `lainsoykaf/WeMM-Embedding-2B-GGUF` @ device=vulkan：**llama.cpp 无 Vulkan 后端 ⇒ 逐层落 CPU（实测日志）**

## 6. 欠账

- 这一轮**没有** app 内那条路（release 包私有目录不可写）⇒ 读数取自 bench 侧独立 neuron 实例（/data/local/tmp）⇒ 与矩阵里 android 格的 needs-device-weights 说的是同一件事的两面
- 显存一栏是**实测的 0**（进程不在 dumpsys gpu 的 Proc 列表里）
- 余弦是**同口径**比：同一张图（sha256 钉死）、同一套 prompt、同口径的池化
