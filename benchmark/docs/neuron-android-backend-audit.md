# Android 端 neuron 后端现状审计与收口方案

> 日期：2026-12-07 · 基准机：三星 Z Fold 5（SM-F946U / q5q，SM8550/kalama，Android 15）
> 序列号：`adb-RFCW70FK31W-0kuJYy._adb-tls-connect._tcp`（**所有 adb 调用都带 `-s`**）

## 0. 一句话结论

**用户口径**（逐字）：*所有推理后端都必须在 neuron 内部实现。Android 包不直接使用 MNN 和 LiteRT。*
⇒ ⇒ 现状 **违反**这条不变量的地方有 **6 处**（全在 shadow-mobile 的 Android 侧）⇒ ⇒ 收口动作是
**把宿主侧那条 MNN 直连链整条拆掉**（Kotlin 桥 ＋ JNI ＋ APK 里的 MNN 原生库 ＋ Dart 侧
评估器），**不是**在宿主侧补一个新后端。

## 1. 现状：哪里直接用了 MNN / LiteRT

| # | 位置 | 形态 | 为什么违反 |
|---|---|---|---|
| 1 | `shadow-mobile/android/app/src/main/jniLibs/arm64-v8a/libMNN.so`、`libMNN_CL.so`、`libMNN_Express.so`、`libMNNAudio.so`、`libMNNOpenCV.so`、`libllm.so`、`libdiffusion.so` | **MNN 运行时随 APK 打包** | 推理后端出现在宿主产物里 ⇒ 后端不在 neuron 内 |
| 2 | `shadow-mobile/android/app/src/main/cpp/mnn_bridge.cpp`（＋ `cpp/CMakeLists.txt` 的 `project("mnnbridge")`） | JNI 直连 MNN C++ API（dlsym `MNN::Transformer::Llm::*`） | 宿主自己实现了「加载 MNN → 生成」这条推理链 |
| 3 | `shadow-mobile/android/app/src/main/kotlin/com/ibloc/shadow/mnn/MnnBridge.kt` ＋ `PrefrontalMNN.kt` | 平台通道 `com.ibloc.shadow/mnn` → `System.loadLibrary("mnnbridge")` | 同上 |
| 4 | `shadow-mobile/lib/services/mnn/mnn_runtime.dart` | Dart 侧直调上面那条通道，自带 `MnnBackend`（cpu/opencl/vulkan/qnn）与 `MnnModelEvaluator` | **宿主自己拼后端矩阵** ⇒ 正是「为了多测几个后端在 Android 包里拼后端」 |
| 5 | `shadow-mobile/lib/widgets/brain/model_benchmark_sheet.dart`（被 `screens/model_management_screen.dart` 引用） | 「本机模型评估」面板：model × backend 吞吐表 | 同上；且它写的是 **MNN 口径**的 profile，不是 neuron 口径 |
| 6 | `shadow-mobile/android/settings.gradle.kts` 的 LiteRT Maven 仓库、`app/build.gradle.kts` 里注释掉的 MNN 段落 | 依赖残留 | 「将来还会用」的复活点 |

**不算违规的**（保留）：`shadow-mobile/lib/log_service.dart` 的 `LogSource.mnn` 与
`com.ibloc.shadow/mnn_logs` 通道 —— 那是 AppLog 抄送的**通道名沿用旧名**，不碰推理。

**既有闸为什么没红**：`scripts/check-neuron-ownership.mjs` 的 N12 点名的是 burn / voxcpm-rs
（Rust 依赖行），产物层的 N8 只认「neuron 运行时字节痕迹」⇒ ⇒ **MNN / LiteRT 不在点名名单里**
⇒ ⇒ 补规则（N19）进**这条既有闸**，而不是写一份没人看的文档约定。

## 2. neuron 自己暴露了什么（收口后的「后端清单」）

来源：`neuron:src/models/supported.rs` 的 `SupportedModel::info()`（`engine_impl`） ＋
`neuron:src/bench/model_matrix.rs` 的 `Capability::engines()` / `model_ids_for()`。

| 后端（engine_impl） | 服务的模型（部分） | 需要 feature | Android 上可测？ |
|---|---|---|---|
| `candle` | qwen2.5-0.5b / qwen3-0.6b / minicpm5-1b / minicpm5-2b / llama-3-8b / phi-3-mini / mistral-7b / chatglm-3-6b / whisper-* / bge-reranker-base / all-minilm-l6-v2 / bge-base-en-v1.5 / e5-base-v2 / gte-base | candle | ✅（移动端渠道已带） |
| `mistralrs` | Qwen/Qwen3-0.6B / Qwen/Qwen3.5-4B / Qwen/Qwen3.8-27B / tencent/WeVisOne-VL-2B/4B / Qwen/Qwen3.8-Flash-Next | mistralrs | ❌ 移动端渠道没带（要新构建） |
| `llamacpp` | unsloth/Qwen3.8-Flash-Next-GGUF | llamacpp | ❌ 同上（且 payload 里没有 llama.cpp 的 Android GPU 构建） |
| `litert` | gemma3-1b / phi-4-mini / qwen2.5-1.5b | litert | ❌ LiteRT-LM 运行时只有 Windows 产物 |
| `tract` | sensevoice-small（ASR 那条腿）/ yolov8n（Vision）/ laya（Decision） | tract | ❌ 移动端渠道没带 |
| `sherpa` | sensevoice-small / vits-zh-aishell3 / vits-melo-tts-zh_en / vits-zh-hf-fanchen-C / silero-vad | sherpa | ❌ 同上 |
| `ort` | yolov8n / yolov8s / yolov11n / rtdetr-r50 / detr-resnet50 / rf-detr-base / rf-detr-large | ort | ❌ 同上（且 EP 未暴露，见下） |
| `burn`（VoxCPM 腿） | voxcpm-0.5b / voxcpm-1.5 / voxcpm2 | voxcpm | ✅（移动端渠道已带） |
| `mxbai` / `jina` | mxbai-rerank-base-v2 / jina-reranker-base-v2 | candle | ❌ 同上 |
| `gemma2` | embeddinggemma-2 | candle | ❌ 同上 |
| `candle` 里的 **`mage_vl`**（**模型族实现**，**不是**独立执行后端） | microsoft/Mage-VL | candle（neuron 侧**没有** `mage_vl` 这个 Cargo feature ⇒ 那一族随 `candle` 编译） | ❌ 同上（且还要钉 `NEURON_LLM_RUNTIME=mage_vl` ＋ `MAGE_VL_SHARD_DIR` 下的两片分片） |
| `paddle-ocr` | ppocrv5-mobile / ppocrv5-server / ppocrv6-medium | ocr | ❌ 同上 |
| `moss-image` | moss-image | moss-image | ❌ 同上 |

**「同一个模型，多个后端」的登记**（neuron 自己那张表里的行）：

- `sensevoice-small` → **sherpa** ＋ **tract**（`NEURON_ASR_RUNTIME=sherpa|tract`）
- `yolov8n` → **tract** ＋ **ort** ＋ **candle-yolo**
- `minicpm5-1b` → **candle** ＋ **mistralrs**
- 重排四枚 → **candle**（bge）／**mxbai**／**jina**／**cohere**

⇒ 矩阵的「模型 × 后端」维度＝这两个来源的**并集**（生成器 `scripts/gen-neuron-android-matrix.mjs` 就这么做）。

## 3. neuron 对外暴露的加速开关

| 开关 | 环境变量 | 取值 | 出处 | Android 上的现实 |
|---|---|---|---|---|
| 设备 | `NEURON_DEVICE` | cpu / vulkan / nvidia / apple | `neuron:src/config.rs`（`DeviceSelection`） | ✅ **Vulkan 是 Android 上真实可用的 GPU 腿**（Adreno 740） |
| 权重 dtype | `NEURON_LLM_DTYPE` | f32 / f16 / bf16 | `neuron:src/accel.rs` | ✅ 内存/速度取舍（bf16 省内存） |
| 量化（mistralrs） | `NEURON_MISTRALRS_ISQ` | none / q4_0 / q8_0 | `neuron:src/accel.rs` | ✅ 仅 mistralrs 腿 |
| FlashAttention-2 | `NEURON_USE_FLASH_ATTN` | 开/关 | `neuron:src/accel.rs` | ❌ CUDA-only，Android 不可用 |
| **QNN / HTP（NPU）** | —— | —— | —— | ❌ **neuron 侧今天没有任何 NPU 后端，也没有任何开关** |

### 3.1 「QNN 这一格」为什么在 neuron 口径下是「未测到 ＋ 缺什么」

- **neuron 侧缺**：没有任何后端接 QNN/HTP ⇒ 没有开关可拧。
  要补的话，落点是 **`neuron:src/vision/ort_runtime.rs`**（ORT 会话面）—— ORT 的
  QNN EP / NNAPI EP / Vulkan EP 是现成的入口（`bench-helper-apk` 的
  `OrtEpProbeActivity.kt` 已经在 app 域实测过 CPU/Vulkan/NNAPI 三个 EP 都能建会话），
  缺的只是 **neuron 没把 EP 选择暴露出来**。
- **设备侧也缺**：这台机器上 QNN 就算接上也跑不起来 —— 实测 `/dev/adsprpc-smd` 权限位
  `crw-rw-r--`（owner 才可写）⇒ 普通 app 与 shell 域都开不了 DSP 节点 ⇒ QNN transport
  失败（error 4000 → deviceCreate 14001）⇒ 随后 segfault。证据：
  `bench-tools/android-bench-results/REPORT.md` 第四节（**双机实测**：MIX 4 / SM8350 与
  本机 SM8550 同签名）。另外 `/vendor/lib64/qnn/` 目录不存在，三星自有的
  `libsnap_qnn.so` 不导出标准 QNN API。
⇒ ⇒ 所以矩阵里这一列**不许写成一个漂亮的加速数字**，也不许用宿主侧直调 QNN/SNPE 的方式
「测出来」—— 正确写法是：**未测到 ＋ 上面两条原因（neuron 没开关 ＋ 设备权限位拒绝）**。

## 4. 收口方案（做了什么 / 还欠什么）

**已做（本次）**

1. **宿主侧 MNN 直连链整条拆掉**（Kotlin 桥 ＋ JNI ＋ CMake ＋ APK 里的 MNN 原生库 ＋
   Dart 侧 `MnnRuntime` / `MnnModelEvaluator` ＋ 宿主自建的 model×backend 面板）。
2. **归属闸补 N19**（`scripts/check-neuron-ownership.mjs`）：Android 宿主产物与代码里
   不许带 MNN / LiteRT / TFLite 这样的**别的推理运行时**（产物层 ＋ 代码层两层判定，
   带负控）⇒ ⇒ 「后端只在 neuron 内」从此是**结构事实**，不是文档约定。
3. **benchmark 的后端轴改成 neuron 自己的后端**（本仓 `benchmark/`）：矩阵从
   `SupportedModel::info()` ＋ `Capability::engines()` 推导，加速轴只认 neuron 的
   环境开关；宿主不再拼后端。

**还欠（写清楚，不假装有）**

- ❌ neuron 侧**还没有** NPU/QNN 后端 ⇒ QNN 那几格是「未测到」。
- ❌ 移动端渠道（`mobile-android`）只带 candle ＋ voxcpm ＋ speaker-embedding ⇒
  mistralrs / llamacpp / tract / sherpa / ort / litert 这些后端在手机上**今天编不出来**
  ⇒ 矩阵里它们的格子状态是 `not-in-channel`（附原因），不是「没测」。
- ❌ 设备上没有这些模型的权重（app 私有目录，release 包不可写）⇒ `needs-assets`。

## 5. 资源指标口径（为什么必须分「后端开销」与「重复加载」）

归属闸的注释里记着一条实测：**一个游离的 `neuron_server` 进程与桌面端脑面内嵌的 neuron
登记同一批 38 个模型** ⇒ ⇒ 权重**重复占用**、显存/内存白占一份。
⇒ ⇒ benchmark 的资源指标（常驻/峰值内存、显存）必须能区分两件事：

| 口径 | 含义 | 怎么取 |
|---|---|---|
| **后端本身的开销** | 同一个 neuron 实例里，这个模型在这个后端上的常驻/峰值内存与显存 | `/proc/<pid>/status` 的 `VmRSS` / `VmHWM` ＋ `dumpsys gpu` 的进程条目 |
| **重复加载的额外占用** | 因为**同时有第二个 neuron 实例登记了同一批权重**而多出来的那一份 | 对比「本 benchmark 起的那个实例」与「宿主脑面那个实例」的登记模型集合（`/v1/models`）⇒ 重叠部分＝重复占用 |

⇒ 报告里凡是把两个实例的内存相加解释成「后端开销」的，都是错的。

## 6. 复现方式

```powershell
# 1) 生成/校验矩阵（矩阵从 neuron 源码推导；过期 ⇒ 退出 1）
node scripts/gen-neuron-android-matrix.mjs
node scripts/gen-neuron-android-matrix.mjs --check

# 2) 跑真机矩阵（设备侧要有 neuron 可执行文件；--device 默认锁定 Z Fold 5）
cargo run -p benchmark --bin bench -- neuron-android \
  --matrix benchmark/suites/neuron-android-matrix.json \
  --suite  benchmark/suites/neuron-android-e2e.json \
  --out    benchmark/reports-neuron-android/<时间戳>

# 3) 闸
node scripts/check-neuron-ownership.mjs --self-test
node scripts/check-neuron-ownership.mjs
node scripts/check-neuron-accel-chain.mjs
```

（架构文档见 `docs/superpowers/architecture/2026-12-07-neuron-android-backend-matrix.md`。）
