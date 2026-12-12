# 模型引擎支持矩阵 —— mistralrs × llama.cpp

> 这一份是**生成的** —— 别手改 ⇒ ⇒ 上游变了 ⇒ ⇒ 重跑 `node scripts/gen-model-engine-matrix.mjs`；漂了由 `check-model-engine-matrix.mjs` 判红。

## 读之前先知道三件事

1. **这不是「全网 GGUF 可用性普查」** —— 本机外网不通 ⇒ ⇒ 某个具体 checkpoint 在 Hugging Face 上有没有现成 GGUF **无法在线核实** ⇒ ⇒ 这一份给的是**架构级**的「能不能转出来／官方收不收」。
2. **「架构级」不等于「checkpoint 级」** —— 一个架构能被转换 ⇒ ⇒ **有路径**能转出 GGUF ⇒ ⇒ 不等于**已经有人转好了**。
3. **checkpoint 级只登记仓内已有的** —— 见下面「三、仓内 checkpoint 目录」⇒ ⇒ 那一节才是真 checkpoint。

## 数据来源（**七份本地源，全部离线可读**）

| 源 | 位置 |
|---|---|
| mistral.rs 官方清单 | 465191d0b0a7… → docs/src/content/docs/reference/supported-models.md |
| mistral.rs GGUF 兼容表 | 同上 → docs/src/content/docs/reference/gguf-support.md |
| llama.cpp 转换注册表 | 70cd1fd50cb2… → conversion/*.py |
| llama.cpp GGUF 架构串真源 | 同上 → gguf-py/gguf/constants.py 的 MODEL_ARCH_NAMES |
| llama.cpp 运行时架构表 | 同上 → src/llama-arch.cpp 的 LLM_ARCH_NAMES |
| llama.cpp 多模态投影面 | 同上 → tools/mtmd/mtmd-impl.h 的 PROJECTOR_TYPE 枚举 |
| 仓内 checkpoint 目录 | neuron/docs/reference/models.md 的表 |

## 一、统计

| 口径 | 读数 |
|---|---|
| mistral.rs 架构总数 | 55（文本 26 ＋ 多模态 24 ＋ 图 2 ＋ 语音 1 ＋ 嵌入 2） |
| 官方 GGUF 兼容表覆盖的架构 | 40 / 55 |
| llama.cpp 转换注册表认得的架构 | 46 / 55（文本 26/26 ＋ 多模态 18/24） |
| **两侧 GGUF 架构串一致** | **38** |
| 两侧都有但**串不同** | **0** |
| 只有 mistral.rs 官方收 | 2 |
| 只有 llama.cpp 收 | 4 |
| 两侧都没有 GGUF 路径 | 6 |
| 那三种非 GGUF 管线（嵌入／语音／图） | 5 |
| llama.cpp 运行时架构数（LLM_ARCH_NAMES） | 173 |
| llama.cpp GGUF 架构串数（MODEL_ARCH_NAMES） | 172 |
| llama.cpp 转换注册表里的 HF 架构 | 334 |
| llama.cpp 多模态投影类型 | 86 |

## 二、逐架构对照

| mistral.rs 架构 | 家族 | 形态 | 官方 GGUF | llama.cpp 认得 | llama.cpp GGUF | 投影 | 手术脚本 | 对账 |
|---|---|---|---|---|---|---|---|---|
| `MistralForCausalLM` | Mistral | text | `llama` | OK | `llama` | — | — | **same** |
| `GemmaForCausalLM` | Gemma | text | `gemma` | OK | `gemma` | — | — | **same** |
| `MixtralForCausalLM` | Mixtral | text | `llama` | OK | `llama` | — | — | **same** |
| `LlamaForCausalLM` | Llama 2, Llama 3.x | text | `llama` | OK | `llama` | — | — | **same** |
| `PhiForCausalLM` | Phi-2 | text | `phi2` | OK | `phi2` | — | — | **same** |
| `Phi3ForCausalLM` | Phi-3, Phi-3.5 | text | `phi3` | OK | `phi3` | — | — | **same** |
| `Qwen2ForCausalLM` | Qwen2, Qwen2.5 | text | `qwen2` | OK | `qwen2` | — | — | **same** |
| `Gemma2ForCausalLM` | Gemma 2 | text | `gemma2` | OK | `gemma2` | — | — | **same** |
| `Starcoder2ForCausalLM` | Starcoder2 | text | `starcoder2` | OK | `starcoder2` | — | — | **same** |
| `PhiMoEForCausalLM` | Phi-3.5-MoE | text | `phimoe` | OK | `phimoe` | — | — | **same** |
| `DeepseekV2ForCausalLM` | DeepSeek-V2 | text | `deepseek2` | OK | `deepseek2` | — | — | **same** |
| `DeepseekV3ForCausalLM` | DeepSeek-V3, DeepSeek-R1 | text | `deepseek2` | OK | `deepseek2` | — | — | **same** |
| `Qwen3ForCausalLM` | Qwen3 | text | `qwen3` | OK | `qwen3` | — | — | **same** |
| `Glm4ForCausalLM` | GLM-4 | text | `glm4` | OK | `glm4` | — | — | **same** |
| `Glm4MoeLiteForCausalLM` | GLM-4.7-Flash | text | `deepseek2` | OK | `deepseek2` | — | — | **same** |
| `Glm4MoeForCausalLM` | GLM-4.7 | text | `glm4moe` | OK | `glm4moe` | — | — | **same** |
| `Qwen3MoeForCausalLM` | Qwen3 MoE | text | `qwen3moe` | OK | `qwen3moe` | — | — | **same** |
| `SmolLM3ForCausalLM` | SmolLM3 | text | `smollm3` | OK | `smollm3` | — | — | **same** |
| `GraniteMoeHybridForCausalLM` | Granite 4.0 | text | `granitehybrid` | OK | `granitehybrid` | — | — | **same** |
| `GptOssForCausalLM` | GPT-OSS | text | `gpt-oss` | OK | `gpt-oss` | — | — | **same** |
| `HunYuanDenseV1ForCausalLM` | HunYuan | text | `hunyuan-dense` | OK | `hunyuan-dense` | — | — | **same** |
| `HunYuanMoEV1ForCausalLM` | HunYuan MoE | text | `hunyuan-moe` | OK | `hunyuan-moe` | — | — | **same** |
| `Qwen3NextForCausalLM` | Qwen3-Next, Qwen3-Coder-Next | text | `qwen3next` | OK | `qwen3next` | — | — | **same** |
| `Qwen3_5ForCausalLM` | Qwen3.5 | text | `qwen35` | OK | `qwen35` | — | — | **same** |
| `Lfm2ForCausalLM` | LFM2, LFM2.5 | text | `lfm2` | OK | `lfm2` | — | — | **same** |
| `Lfm2MoeForCausalLM` | LFM2 MoE, LFM2.5 MoE | text | `lfm2moe` | OK | `lfm2moe` | — | — | **same** |
| `Phi3VForCausalLM` | Phi-3.5-Vision | multimodal | — | **缺** | — | — | — | **neither** |
| `Idefics2ForConditionalGeneration` | Idefics2 | multimodal | — | **缺** | — | — | — | **neither** |
| `LlavaNextForConditionalGeneration` | LLaVA-NeXT | multimodal | — | **缺** | — | — | llava_surgery.py+llava_surgery_v2.py | **neither** |
| `LlavaForConditionalGeneration` | LLaVA 1.5 | multimodal | — | OK | `llama` | `PIXTRAL` | — | **lc-only** |
| `Lfm2VlForConditionalGeneration` | LFM2-VL, LFM2.5-VL | multimodal | `lfm2` | OK | — | `LFM2` | — | **ms-only** |
| `MllamaForConditionalGeneration` | Llama 3.2 Vision | multimodal | — | **缺** | — | — | — | **neither** |
| `Qwen2VLForConditionalGeneration` | Qwen2-VL | multimodal | `qwen2vl` | OK | `qwen2vl` | `QWEN2VL/QWEN25O/QWEN25VL` | — | **same** |
| `Idefics3ForConditionalGeneration` | Idefics3, SmolVLM | multimodal | `llama` | OK | — | `IDEFICS3` | — | **ms-only** |
| `MiniCPMO` | MiniCPM-o | multimodal | — | **缺** | — | — | minicpmv-surgery.py+minicpmv-convert-image-encoder-to-gguf.py | **neither** |
| `Phi4MMForCausalLM` | Phi-4-multimodal | multimodal | — | `Phi4ForCausalLMV`（别名） | `phi3` | `PHI4` | — | **lc-only** |
| `Qwen2_5_VLForConditionalGeneration` | Qwen2.5-VL | multimodal | `qwen2vl` | OK | `qwen2vl` | `QWEN2VL/QWEN25O/QWEN25VL` | — | **same** |
| `Gemma3ForConditionalGeneration` | Gemma 3 | multimodal | `gemma3` | OK | `gemma3` | `GEMMA3` | — | **same** |
| `Mistral3ForConditionalGeneration` | Mistral Small 3 | multimodal | `mistral3` | OK | `mistral3` | `PIXTRAL` | — | **same** |
| `Llama4ForConditionalGeneration` | Llama 4 | multimodal | `llama4` | OK | `llama4` | `LLAMA4` | — | **same** |
| `Gemma3nForConditionalGeneration` | Gemma 3n | multimodal | `gemma3n` | OK | `gemma3n` | `GEMMA3NV/GEMMA3NA` | — | **same** |
| `Qwen3VLForConditionalGeneration` | Qwen3-VL | multimodal | `qwen3vl` | OK | `qwen3vl` | `QWEN3VL` | — | **same** |
| `Qwen3VLMoeForConditionalGeneration` | Qwen3-VL MoE | multimodal | `qwen3vlmoe` | OK | `qwen3vlmoe` | `QWEN3VL` | — | **same** |
| `Qwen3_5ForConditionalGeneration` | Qwen 3.5, Qwen 3.6 | multimodal | `qwen35` | OK | `qwen35` | `QWEN3VL` | — | **same** |
| `Qwen3_5MoeForConditionalGeneration` | Qwen 3.5 MoE, Qwen 3.6 MoE | multimodal | `qwen35moe` | OK | `qwen35moe` | `QWEN3VL` | — | **same** |
| `Qwen4ExpForConditionalGeneration` | Qwen3.8-Flash-Next | multimodal | — | OK | `qwen4exp` | — | — | **lc-only** |
| `VoxtralRealtimeForConditionalGeneration` | Voxtral | multimodal | — | OK | `mistral3` | `VOXTRAL_RT` | — | **lc-only** |
| `Gemma4ForConditionalGeneration` | Gemma 4 | multimodal | `gemma4` | OK | `gemma4` | `GEMMA4V/GEMMA4A` | — | **same** |
| `MuseGlimmerForConditionalGeneration` | Muse Glimmer | multimodal | `muse-glimmer` | OK | `muse-glimmer` | `MUSE_GLIMMER` | — | **same** |
| `DiffusionGemmaForBlockDiffusion` | DiffusionGemma | multimodal | — | **缺** | — | — | — | **neither** |
| `Flux` | FLUX.1 | image | — | **缺** | — | — | — | **not-a-gguf-pipeline** |
| `FluxOffloaded` | FLUX.1 (offloaded) | image | — | **缺** | — | — | — | **not-a-gguf-pipeline** |
| `Dia` | Dia | speech | — | **缺** | — | — | — | **not-a-gguf-pipeline** |
| `Gemma3TextModel` | EmbeddingGemma | embedding | — | OK | `gemma-embedding` | — | — | **not-a-gguf-pipeline** |
| `Qwen3ForCausalLM` | Qwen3 Embedding | embedding | — | OK | `qwen3` | — | — | **not-a-gguf-pipeline** |

## 三、仓内 checkpoint 目录（**按 id 登记**，不是按架构）

| 模型 id | 引擎 | GGUF | 目录 |
|---|---|---|---|
| `qwen2.5-0.5b` | candle | — | LLM (chat, streaming, tools) |
| `qwen3-0.6b` | candle | — | LLM (chat, streaming, tools) |
| `minicpm5-1b` | candle | — | LLM (chat, streaming, tools) |
| `minicpm5-2b` | candle | — | LLM (chat, streaming, tools) |
| `llama-3-8b` | candle | — | LLM (chat, streaming, tools) |
| `phi-3-mini` | candle | — | LLM (chat, streaming, tools) |
| `mistral-7b` | candle | — | LLM (chat, streaming, tools) |
| `chatglm-3-6b` | candle | — | LLM (chat, streaming, tools) |
| `gemma3-1b` | litert | — | LLM (chat, streaming, tools) |
| `phi-4-mini` | litert | — | LLM (chat, streaming, tools) |
| `qwen2.5-1.5b` | litert | — | LLM (chat, streaming, tools) |
| `Qwen/Qwen3-0.6B` | mistralrs | — | LLM (chat, streaming, tools) |
| `Qwen/Qwen3.5-4B` | mistralrs | — | LLM (chat, streaming, tools) |
| `Qwen/Qwen3.8-27B` | mistralrs | — | LLM (chat, streaming, tools) |
| `Qwen/Qwen3.8-Flash-Next` | mistralrs | — | LLM (chat, streaming, tools) |
| `unsloth/Qwen3.8-Flash-Next-GGUF` | llamacpp | OK | LLM (chat, streaming, tools) |
| `microsoft/Mage-VL` | candle | — | LLM (chat, streaming, tools) |
| `qwen2.5-1.5b` | mnn | — | LLM (chat, streaming, tools) |
| `voxcpm-0.5b` | burn | — | TTS (speech synthesis) |
| `voxcpm-1.5` | burn | — | TTS (speech synthesis) |
| `voxcpm2` | burn | — | TTS (speech synthesis) |
| `vits-zh-aishell3` | sherpa | — | TTS (speech synthesis) |
| `vits-melo-tts-zh_en` | sherpa | — | TTS (speech synthesis) |
| `vits-zh-hf-fanchen-C` | sherpa | — | TTS (speech synthesis) |
| `silero-vad` | sherpa | — | VAD (voice activity detection) |
| `sensevoice-small` | sherpa | — | ASR (transcription) |
| `sensevoice-small` | tract | — | ASR (transcription) |
| `whisper-base / tiny / small / medium / large-v3` | candle | — | ASR (transcription) |
| `cohere-transcribe-2.0 / cohere-transcribe-2.0-nano` | candle | — | ASR (transcription) |
| `qwen3-asr-0.6b` | llamacpp | OK | ASR (transcription) |
| `bge-reranker-base` | candle | — | Rerank |
| `mxbai-rerank-base-v2` | mxbai | — | Rerank |
| `jina-reranker-base-v2` | jina | — | Rerank |
| `rerank-english-v3.0 / rerank-multilingual-v3.0` | cohere | — | Rerank |
| `all-minilm-l6-v2` | candle | — | Embedding |
| `bge-base-en-v1.5 / e5-base-v2 / gte-base` | candle | — | Embedding |
| `embeddinggemma-2` | gemma2 | — | Embedding |
| `Qwen/Qwen3-Embedding-0.6B-GGUF` | llamacpp | OK | Embedding |
| `lainsoykaf/WeMM-Embedding-2B-GGUF` | llamacpp | OK | Embedding |
| `yolov8n / yolov8s / yolov11n` | ort | — | Vision (detection / grounding) |
| `rtdetr-r50 / detr-resnet50` | ort | — | Vision (detection / grounding) |
| `rf-detr-base / rf-detr-large` | ort | — | Vision (detection / grounding) |
| `ppocrv5-mobile` | paddle-ocr | — | OCR (detection + recognition, optional layout + tables) |
| `ppocrv5-server` | paddle-ocr | — | OCR (detection + recognition, optional layout + tables) |
| `ppocrv6-medium` | paddle-ocr | — | OCR (detection + recognition, optional layout + tables) |
| `laya (+ multilingual, typed-decisions)` | tract | — | Decision scoring — runtime-capable, not in the default catalog |
| `chronos2` | candle | — | Time-series forecasting — runtime-capable, not in the default catalog |
| `moss-image` | candle | — | Image generation (text-to-image) |

## 四、checkpoint 级 GGUF 可用性（**默认源＝ModelScope 面**）

> 读数来自 `scripts/probe-model-scope-gguf-availability.mjs`（抓取日期 2026-12-10｜端点 ModelScope API（https://modelscope.cn/api/v1））
> ⚠️ 口径＝**一键拉**：仓里登记的源在**默认源（ModelScope）**上在不在 ⇒ ⇒ 「拉不到」＝**这台环境**拉不到（hf.co 被墙）⇒ ⇒ **不是**「上游没有这个仓」

| 结论 | 条数 |
|---|---|
| `no-source` | 1 |
| `not-on-default-source` | 22 |
| `pullable` | 25 |
| `pullable-with-gguf` | 2 |
| `runtime-only` | 4 |


> ⚠️ **产品面：仓里登记为 GGUF、但默认源上「一键拉不到」的 checkpoint** ⇒ ⇒ `lainsoykaf/WeMM-Embedding-2B-GGUF`（not-on-default-source） ⇒ ⇒ 这是**环境面**的欠账（补魔搭镜像／改 `default_repo`）⇒ ⇒ **不是**「上游没有这个仓」⇒ ⇒ 也不许读成「产品不支持 GGUF」。

> ℹ️ **仓里有意不走一键拉**（`runtime_only_reason`）：`unsloth/Qwen3.8-Flash-Next-GGUF` ⇒ ⇒ **「拉不到」不是缺陷**（上游多套量化与分片，neuron 不替用户挑）⇒ ⇒ 不计入上面那条红。

> ℹ️ **默认源上带 `.gguf` 的源仓**（**文件级事实**）：`Qwen/Qwen3-Embedding-0.6B-GGUF`（2 个文件／1.71 GiB）、`ggml-org/Qwen3-ASR-0.6B-GGUF`（4 个文件／2.71 GiB） ⇒ ⇒ 「有没有现成 GGUF」是**文件级事实**⇒ ⇒ 仓名里带不带 `-GGUF` **不作数**。

| checkpoint | 引擎 | 结论 | GGUF 源仓 | 说明 |
|---|---|---|---|---|
| `qwen2.5-0.5b` | candle | **pullable** | — | 默认源命中 Qwen/Qwen2.5-0.5B-Instruct、Qwen/Qwen2.5-0.5B-Instruct |
| `qwen3-0.6b` | candle | **pullable** | — | 默认源命中 Qwen/Qwen3-0.6B、Qwen/Qwen3-0.6B |
| `minicpm5-1b` | candle | **pullable** | — | 默认源命中 OpenBMB/MiniCPM5-1B |
| `minicpm5-2b` | candle | **pullable** | — | 默认源命中 OpenBMB/MiniCPM5-2B、openbmb/MiniCPM5-2B |
| `llama-3-8b` | candle | **not-on-default-source** | — | 默认源（ModelScope）上没有这个仓 ⇒ ⇒ 这台环境一键拉不到（hf.co 被墙） |
| `phi-3-mini` | candle | **pullable** | — | 默认源命中 microsoft/Phi-3-mini-4k-instruct |
| `mistral-7b` | candle | **pullable** | — | 默认源命中 mistralai/Mistral-7B-Instruct-v0.3 |
| `chatglm-3-6b` | candle | **not-on-default-source** | — | 默认源（ModelScope）上没有这个仓 ⇒ ⇒ 这台环境一键拉不到（hf.co 被墙） |
| `whisper-base` | candle | **not-on-default-source** | — | 默认源（ModelScope）上没有这个仓 ⇒ ⇒ 这台环境一键拉不到（hf.co 被墙） |
| `whisper-tiny` | candle | **not-on-default-source** | — | 默认源（ModelScope）上没有这个仓 ⇒ ⇒ 这台环境一键拉不到（hf.co 被墙） |
| `whisper-small` | candle | **not-on-default-source** | — | 默认源（ModelScope）上没有这个仓 ⇒ ⇒ 这台环境一键拉不到（hf.co 被墙） |
| `whisper-medium` | candle | **not-on-default-source** | — | 默认源（ModelScope）上没有这个仓 ⇒ ⇒ 这台环境一键拉不到（hf.co 被墙） |
| `whisper-large-v3` | candle | **not-on-default-source** | — | 默认源（ModelScope）上没有这个仓 ⇒ ⇒ 这台环境一键拉不到（hf.co 被墙） |
| `sensevoice-small` | sherpa | **no-source** | — | 没有登记任何拉取源 ⇒ ⇒ 要用户自己把盘摆好 |
| `qwen3-asr-0.6b` | llamacpp | **pullable-with-gguf** | `ggml-org/Qwen3-ASR-0.6B-GGUF` | 默认源命中 ggml-org/Qwen3-ASR-0.6B-GGUF（含 .gguf） |
| `bge-reranker-base` | candle | **pullable** | — | 默认源命中 BAAI/bge-reranker-base、BAAI/bge-reranker-base |
| `mxbai-rerank-base-v2` | mxbai | **pullable** | — | 默认源命中 mixedbread-ai/mxbai-rerank-base-v2 |
| `jina-reranker-base-v2` | jina | **pullable** | — | 默认源命中 jinaai/jina-reranker-v2-base-multilingual |
| `all-minilm-l6-v2` | candle | **pullable** | — | 默认源命中 sentence-transformers/all-MiniLM-L6-v2 |
| `bge-base-en-v1.5` | candle | **pullable** | — | 默认源命中 BAAI/bge-base-en-v1.5 |
| `e5-base-v2` | candle | **pullable** | — | 默认源命中 intfloat/e5-base-v2 |
| `gte-base` | candle | **not-on-default-source** | — | 默认源（ModelScope）上没有这个仓 ⇒ ⇒ 这台环境一键拉不到（hf.co 被墙） |
| `embeddinggemma-2` | gemma2 | **pullable** | — | 默认源命中 google/embeddinggemma-2、google/embeddinggemma-2 |
| `Qwen/Qwen3-Embedding-0.6B-GGUF` | llamacpp | **pullable-with-gguf** | `Qwen/Qwen3-Embedding-0.6B-GGUF`、`Qwen/Qwen3-Embedding-0.6B-GGUF` | 默认源命中 Qwen/Qwen3-Embedding-0.6B-GGUF、Qwen/Qwen3-Embedding-0.6B-GGUF（含 .gguf） |
| `lainsoykaf/WeMM-Embedding-2B-GGUF` | llamacpp | **not-on-default-source** | — | 默认源（ModelScope）上没有这个仓 ⇒ ⇒ 这台环境一键拉不到（hf.co 被墙） |
| `voxcpm-0.5b` | burn | **pullable** | — | 默认源命中 openbmb/VoxCPM-0.5B |
| `voxcpm-1.5` | burn | **pullable** | — | 默认源命中 OpenBMB/VoxCPM1.5、openbmb/VoxCPM1.5 |
| `voxcpm2` | burn | **pullable** | — | 默认源命中 OpenBMB/VoxCPM2、openbmb/VoxCPM2 |
| `vits-zh-aishell3` | sherpa | **not-on-default-source** | — | 默认源（ModelScope）上没有这个仓 ⇒ ⇒ 这台环境一键拉不到（hf.co 被墙） |
| `vits-melo-tts-zh_en` | sherpa | **not-on-default-source** | — | 默认源（ModelScope）上没有这个仓 ⇒ ⇒ 这台环境一键拉不到（hf.co 被墙） |
| `vits-zh-hf-fanchen-C` | sherpa | **not-on-default-source** | — | 默认源（ModelScope）上没有这个仓 ⇒ ⇒ 这台环境一键拉不到（hf.co 被墙） |
| `silero-vad` | sherpa | **not-on-default-source** | — | 默认源（ModelScope）上没有这个仓 ⇒ ⇒ 这台环境一键拉不到（hf.co 被墙） |
| `moss-image` | moss-image | **not-on-default-source** | — | 默认源（ModelScope）上没有这个仓 ⇒ ⇒ 这台环境一键拉不到（hf.co 被墙） |
| `yolov8n` | ort | **not-on-default-source** | — | 默认源（ModelScope）上没有这个仓 ⇒ ⇒ 这台环境一键拉不到（hf.co 被墙） |
| `yolov8s` | ort | **not-on-default-source** | — | 默认源（ModelScope）上没有这个仓 ⇒ ⇒ 这台环境一键拉不到（hf.co 被墙） |
| `yolov11n` | ort | **not-on-default-source** | — | 默认源（ModelScope）上没有这个仓 ⇒ ⇒ 这台环境一键拉不到（hf.co 被墙） |
| `rtdetr-r50` | ort | **not-on-default-source** | — | 默认源（ModelScope）上没有这个仓 ⇒ ⇒ 这台环境一键拉不到（hf.co 被墙） |
| `detr-resnet50` | ort | **pullable** | — | 默认源命中 facebook/detr-resnet-50 |
| `rf-detr-base` | ort | **not-on-default-source** | — | 默认源（ModelScope）上没有这个仓 ⇒ ⇒ 这台环境一键拉不到（hf.co 被墙） |
| `rf-detr-large` | ort | **not-on-default-source** | — | 默认源（ModelScope）上没有这个仓 ⇒ ⇒ 这台环境一键拉不到（hf.co 被墙） |
| `ppocrv5-mobile` | paddle-ocr | **runtime-only** | — | 仓里有意不走一键拉 ⇒ ⇒ 「拉不到」不是缺陷 |
| `ppocrv5-server` | paddle-ocr | **runtime-only** | — | 仓里有意不走一键拉 ⇒ ⇒ 「拉不到」不是缺陷 |
| `ppocrv6-medium` | paddle-ocr | **runtime-only** | — | 仓里有意不走一键拉 ⇒ ⇒ 「拉不到」不是缺陷 |
| `microsoft/Mage-VL` | mage_vl | **pullable** | — | 默认源命中 microsoft/Mage-VL |
| `gemma3-1b` | litert | **pullable** | — | 默认源命中 litert-community/Gemma3-1B-IT |
| `phi-4-mini` | litert | **pullable** | — | 默认源命中 litert-community/Phi-4-mini-instruct |
| `qwen2.5-1.5b` | litert | **pullable** | — | 默认源命中 litert-community/Qwen2.5-1.5B-Instruct |
| `Qwen/Qwen3-0.6B` | mistralrs | **pullable** | — | 默认源命中 Qwen/Qwen3-0.6B |
| `Qwen/Qwen3.5-4B` | mistralrs | **pullable** | — | 默认源命中 Qwen/Qwen3.5-4B |
| `Qwen/Qwen3.8-27B` | mistralrs | **pullable** | — | 默认源命中 Qwen/Qwen3.8-27B |
| `tencent/WeVisOne-VL-2B` | mistralrs | **not-on-default-source** | — | 默认源（ModelScope）上没有这个仓 ⇒ ⇒ 这台环境一键拉不到（hf.co 被墙） |
| `tencent/WeVisOne-VL-4B` | mistralrs | **not-on-default-source** | — | 默认源（ModelScope）上没有这个仓 ⇒ ⇒ 这台环境一键拉不到（hf.co 被墙） |
| `Qwen/Qwen3.8-Flash-Next` | mistralrs | **pullable** | — | 默认源命中 Qwen/Qwen3.8-Flash-Next |
| `unsloth/Qwen3.8-Flash-Next-GGUF` | llamacpp | **runtime-only** | — | 仓里有意不走一键拉 ⇒ ⇒ 「拉不到」不是缺陷 |

## 五、对账口径

| 结论 | 含义 |
|---|---|
| `same` | 两侧的 GGUF 架构串**逐字相同** ⇒ ⇒ 同一个 GGUF 文件两边都认 |
| `diff` | 两侧都有 GGUF 路径但**串不同** ⇒ ⇒ 同一个文件**不能**两边通用 |
| `ms-only` | mistral.rs 官方兼容表收这一族，llama.cpp 转换注册表认不得 |
| `lc-only` | llama.cpp 认得这一族，mistral.rs 官方兼容表没有它 |
| `neither` | 两侧都没有转换路径（若该族有 legacy 手术脚本，会在「手术脚本」列标出） |
| `not-a-gguf-pipeline` | 上游明说：GGUF 不是该形态（嵌入／语音／图）的加载格式 |

