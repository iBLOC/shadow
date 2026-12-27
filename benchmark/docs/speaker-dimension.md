# 说话人／多说话人维度（shadow agent 能力 benchmark 的一个维度）

> ⚠️ **状态横幅（2026-12-28 读数开放那一刀加）** —— **本文正文是 2026-12-21「说话人维度」那把刀的
> 21 格版本**（通过 17 · 未测到 4）；**当前真源**是 `benchmark/suites/speaker-dimension.json`
> —— 归属那一刀（`641dfdaa`）把它扩到 **28 格**（能力实测格 14 ＋ 源码事实格 12 ＋ 缺口格 2；
> 通过 26 · 红 0 · 未测到 2）⇒ ⇒ **公开读数面按 28 格口径发布**（`landing/readings.html`
> ＋ `landing/readings-data.json`）⇒ ⇒ **本文的逐格表待下一刀同步** ⇒ ⇒ 引用读数时请引套件与
> `benchmark/tools/speaker-dimension-cells.mjs`，别引本文的 21 格表。

> **一句话结论：** 我们能回答「**这段声音是不是已登记的那个人**」（单目标身份识别），
> **不能**回答「**这段混合录音里每个人分别说了什么**」。
> ⇒ ⇒ 我们的能力粒度是「**一段音频 → 一个说话人标签**」：混合时只能给一个标签（或直接认不出）。

- **入口：** `node benchmark/tools/speaker-dimension-cells.mjs`
- **产物三件套（事实源在前）：** `run.json` ＋ `cells.jsonl`（逐格记录）＋ `speaker-dimension-report.md`（面向人的摘要，由前两者生成）
- **本轮读数：** 21 格 ⇒ 通过 17 · 红 0 · 未测到 4（结构性缺口，见第 4 节）
- **判据自检：** 7/7（对抗式变异，见第 6 节）
- **复跑：** 见第 6 节

---

## 1. 读数表（逐格）

口径标签：`component-onnxruntime-parity-documented`＝组件级读数（真 CAM++ 权重 ＋ 真录音，
前端与 neuron 的 Rust 实现同源，执行器是 onnxruntime；与产品腿 tract 的等价性有既有实测背书，
**产品腿本轮未跑**）；`source-static`＝源码静态读数（真源逐句核对）。

| 格 | 能力项 | 输入 | 实测 | 相似度 | 判定 |
|---|---|---|---|---|---|
| single-hit-same-speaker-long | 单说话人识别（确认命中） | 注册 4.5 s ＋ 查另一段 4.0 s（同一人） | 确认命中 | 0.917443 | pass |
| single-hit-second-speaker | 单说话人识别（第二个说话人） | 库里两人 ＋ 查第二人另一段 | 确认命中 | 0.937963 | pass |
| single-reject-other-speaker | 单说话人识别（拒识陌生人） | 注册 A ＋ 查 B | 拒识 | 0.014082 | pass |
| single-candidate-gray-zone | 单说话人识别（灰区候选） | 注册 A ＋ 查 A 的 2.0 s 段 | 候选（不确认） | 0.819074 | pass |
| single-reject-same-speaker-short-fragment | 单说话人识别（短片段把熟人当陌生人） | 注册 A 的 2.0 s ＋ 查 A 的 2.1 s（**同一人**） | 拒识 | 0.662134 | pass |
| multi-sample-max-cosine | 单说话人识别（多条样本补上） | 注册 A 两段 ＋ 查 A 的 2.1 s | 确认命中 | 0.885181 | pass |
| mixed-overlap-two-speakers | 多说话人混合（两人重叠） | 注册 A、B ＋ 查 A+B 重叠混音 | 候选（不确认）；另一个人只剩 0.25 | 0.778939 | pass |
| mixed-overlap-cross-language | 多说话人混合（跨语言重叠） | 注册 A、B ＋ 查 A+C 重叠混音 | 拒识（认不出是谁） | 0.631250 | pass |
| sequence-two-speakers-one-label | 多说话人混合（两人不重叠、连着说） | 注册 A、B ＋ 查 A→静音→B 的整段 | 候选（不确认）；第二人只剩 0.40 | 0.814430 | pass |
| speaker-embedding-source | CAM++ 嵌入出处 | 源码静态 | neuron 内置 campplus.onnx／192 维／纯 Rust tract | — | pass |
| asr-backend-list | neuron ASR 后端清单 | 源码静态 | candle-whisper／tract-SenseVoice／sherpa-SenseVoice／llamacpp-Qwen3-ASR | — | pass |
| temporal-speaker-pipeline | 颞叶说话人管线 | 源码静态 | VAD 分段 → 嵌入 → 海马体判定 → ASR | — | pass |
| voiceprint-policy-source | 判定口径真源 | 源码静态 | identify_in ＋ 0.82／0.70 | — | pass |
| speaker-lance-column | message.speaker 落盘 | 源码静态 | Lance messages 表 speaker 列（老库自动补列） | — | pass |
| brain-writes-speaker | 大脑解析说话人主张 | 源码静态 | resolve_speaker_of_reply → maybe_spoken_by | — | pass |
| brain-passes-speaker-to-hippocampus | 大脑递事实给海马体 | 源码静态 | add_message(..., req.speaker) | — | pass |
| hippocampus-accepts-speaker | 海马体收事实 | 源码静态 | Option<String> 原样落库 | — | pass |
| gap-target-speaker-asr | 目标说话人 ASR | 结构性缺口 | **无能力**（缺的是「参考音频」这条输入，不是缺数据） | — | not_measured |
| gap-diarization-turn-attribution | 说话人归属序列 | 结构性缺口 | **无能力**（缺「说话人变更检测」这一层） | — | not_measured |
| gap-overlap-separation | 重叠语音分离 | 结构性缺口 | **无能力**（实测已把后果钉成读数） | — | not_measured |
| gap-multispeaker-corpus | 公开集 WER／归属准确率 | 数据缺口 | **未测到**（缺会议多轨数据集） | — | not_measured |

### 输入来源（可溯源）

| 素材 | 位置 | 身份 |
|---|---|---|
| 权重 | `neuron/.local/ming3-ckpt/campplus.onnx` | 28,303,423 B · sha256 `a6ac6a63997761ae2997373e2ee1c47040854b4b759ea41ec48e4e42df0f4d73` |
| 录音 A | `neuron/.local/ming3-ckpt/spk16k/10002287-00000095.wav` | LibriSpeech 命名（说话人 10002287，英文，9.31 s） |
| 录音 B | `neuron/.local/ming3-ckpt/spk16k/00000309-00000300.wav` | LibriSpeech 命名（说话人 00000309，英文，5.07 s） |
| 录音 C | `neuron/.local/ming3-ckpt/ref-lingguang.wav` | 中文参考音（48 kHz ⇒ 重采样 16 kHz，3.29 s） |
| 派生配方 | `benchmark/fixtures/speaker/audio-spec.json` ＋ `clips-manifest-20261221.json` | 切半／重叠混音／顺序拼接的配方 ＋ 每个产物的 sha256（音频本身未入库） |
| 嵌入 fixture | `benchmark/fixtures/speaker/embeddings-20261221.json` | 12 条真嵌入（f32 原值）＋ 模型/音频 sha256 ＋ 执行器口径 |

---

## 2. 「能否应对多说话人」逐项钉死

| 能力项 | 结论 | 证据（文件:行） | 读数 |
|---|---|---|---|
| 单说话人身份识别（命中／候选／拒识） | ✅ **能** | `hippocampus/hippocampus-core/src/voiceprint.rs:90-91`（0.82／0.70）、`:93`（cosine）、`:125`（identify_in） | 同人跨长片段 0.92–0.94 命中；异人 0.01–0.10 拒识 |
| 「这一轮是谁说的」落进记忆 | ✅ **能**（链路在） | `hippocampus/hippocampus-storage/src/lance/temporal_dataset.rs:53`（speaker 列）、`:70`（老库补列）、`hippocampus/hippocampus-server/src/handlers.rs:176` | 源码静态读数（真源逐句核对） |
| 段级说话人标签 | ⚠️ **组件级有** | `temporal/src/audio_pipeline.rs:54`（VadPort）、`:61`（SpeakerEmbeddingPort）、`:67`（AsrPort）、`:83-98`（事件里 person_id／speaker_confirmed）、`:168`（run） | 源码静态读数；**运行时装配未端到端跑** |
| 混合音频里分出谁是谁 | ❌ **不能** | `neuron/src/spk/campplus.rs:41`（一条音频一条 192 维向量）、`temporal/src/audio_pipeline.rs:328`（每段一条） | 重叠混音：0.78 候选／另一个人 0.25；跨语言混音：0.63 ⇒ **拒识** |
| 不重叠但连着说 ⇒ 分得开？ | ❌ **不能** | 同上（不切段就一条向量） | 整段 0.81 候选，第二人只剩 0.40 ⇒ 被吞掉 |
| 只转写某个人（目标说话人 ASR） | ❌ **没有** | `temporal/src/audio_pipeline.rs:67`（ASR 端口只有 segment→text，无参考音频）、`neuron/src/asr/mod.rs:6-17`（四条腿都没有目标说话人入参） | 结构性缺口（未测到） |
| 说话人归属序列（谁在什么时候说话） | ❌ **没有** | `temporal/src/audio_pipeline.rs:83-98`（段级事件，无变更检测／无 turn 合并） | 结构性缺口（未测到） |
| 重叠语音分离 | ❌ **没有** | 同上（无分离模块） | 结构性缺口（后果已被实测钉住） |
| 负样本拒识 | ⚠️ **有，但语义不同** | `hippocampus-core/src/voiceprint.rs:90-91`（0.70 以下＝身份拒识） | 我们拒的是「**这不是他**」；小米那套拒的是「**转写为空**」—— 不可直接比数字 |

**一句话口径**：**能回答「是谁（单个）」，不能回答「谁都在说了什么（多个）」。**

---

## 3. 说话人链路来源（查清）

```text
录音 ──► 颞叶 VAD 分段 ──► neuron CAM++ 嵌入（192 维，campplus.onnx，纯 Rust tract）
                              │
                              └─► 海马体 identify_in（top-1 余弦 ＋ 0.82/0.70）──► Lance visual_voiceprints.lance
                                                                        │
                          说话人事实 ◄── 大脑解析叶区回包 ◄──────────────┘
                              │
                              └─► 海马体 HTTP add_message(speaker) ──► Lance messages 表 speaker 列
```

| 环节 | 出处（文件:行） | 读数口径 |
|---|---|---|
| 嵌入来源（CAM++） | `neuron/src/spk/campplus.rs:24`（tract）、`:41`（192 维）、`:113`（kaldi_fbank）、`:177`（均值归一化） | 源码静态 |
| 嵌入运行时（内置权重解析） | `neuron/src/spk/mod.rs`（NEURON_SPK_MODEL_PATH → 内置 `models/campplus.onnx` → 明确报错） | 源码静态 |
| 判定真源 | `hippocampus/hippocampus-core/src/voiceprint.rs:90,91,93,125` | 源码静态（bench 侧镜像已逐句对齐） |
| 声纹存储 | `hippocampus/hippocampus-storage/src/graph/voiceprint.rs:47`（`LanceVoiceprintStorage`）、`hippocampus-server/src/handlers_voiceprint.rs:27`（没配仓储 ⇒ 503 `voiceprints_not_configured`） | 源码静态 |
| 颞叶管线 | `temporal/src/audio_pipeline.rs:54,61,67,168,268,328,389` | 源码静态 |
| ASR 后端清单（neuron 四条腿） | `neuron/src/asr/mod.rs:6-17` ＋ `:239-271`：`WhisperAsrRuntime`(candle)／`TractSenseVoiceRuntime`(tract)／`SherpaAsrRuntime`(sherpa)／`LlamaCppAsrRuntime`(llamacpp, Qwen3-ASR) | 源码静态 |
| **message.speaker 由谁写入** | **大脑（encephalon）**：`src/api/shadow.rs:542`（`resolve_speaker_of_reply`）＋ `:1380`（`maybe_spoken_by`）⇒ `src/api/sessions.rs:347`（`add_message(..., req.speaker)`）⇒ 海马体 `src/handlers.rs:176` 收下 ⇒ `temporal_dataset.rs:53` 的 speaker 列落盘 | 源码静态 |

⇒ ⇒ **「说话人归属」现在到哪一步**：判定与落盘都在（海马体），**生产端在大脑**（它从叶区回包解析说话人主张），
**粒度是「一轮」**（不是「会议里每个人每句话」）。

---

## 4. 未测到清单（缺什么数据／缺什么能力）

| 缺口 | 类型 | 缺什么 | 补齐需要 |
|---|---|---|---|
| 目标说话人 ASR | 能力 | 「参考音频」这条输入（全链路没有） | 一个接受参考说话人的 ASR 端口 ＋ 权重 |
| 说话人归属序列 | 能力 | 说话人变更检测／turn 合并 | 颞叶事件层加「同一人合并／换人切分」 |
| 重叠语音分离 | 能力 | 分离模块（现在整段一条向量） | 分离模型 ＋ 段级重算 |
| 公开集 WER／归属准确率 | 数据 | 会议多轨数据集（AliMeeting／AMI／LibriMix 未入库） | 下载并入库评测集 ＋ 同口径脚本 |
| 产品腿（Rust tract）嵌入读数 | 运行时 | 本机可用内存被在飞的冷编译占着 ⇒ ⇒ 本轮不开 Rust 编译 | 内存宽裕时跑 `neuron --example speaker_embedding_probe` |
| 端到端装配读数 | 运行时 | 颞叶→neuron→海马体整链没起服务跑 | 起三件套（neuron ＋ 海马体 ＋ 颞叶）录一段多人音频 |

---

## 5. 小米 Xiaomi-CocktailASR-1 取证结论

### 5.1 权重许可与体量（查 model card，不拿 README 的 Apache-2.0 顶替）

| 项 | 读数 | 出处 |
|---|---|---|
| **代码仓许可** | Apache-2.0 | `https://raw.githubusercontent.com/xiaomi-research/xiaomi-cocktailasr-1/main/LICENSE` |
| **权重仓许可** | **未声明** | HF `Ease3/Xiaomi-CocktailASR-1`：`tags` 里**没有** `license:*`；仓内**没有** LICENSE 文件（文件清单只有 .gitattributes／README.md／config.json／三份 .py／d2v2_config.json／pytorch_model.bin／tokenizer*.json）；model card（README.md，843 B）**没有许可段** |
| **权重体量** | `pytorch_model.bin` = **35,554,517,330 B（≈33.1 GiB）**；仓整体 usedStorage 35,565,939,984 B | HF tree/API（sha256 `471a42ed3b4d72e1085db7ae5f6b4906cdf2cf03809040b572f141096869d15e`） |
| 运行形态 | Python：`pip install torch torchaudio transformers soundfile`；`AutoModel.from_pretrained(..., trust_remote_code=True, torch_dtype="bfloat16").cuda()`；自定义 `MicAsrModel`（`modeling_mic_asr.py` 内联 D2V2 编码器 ＋ Adapter ＋ LLM） | 仓 README ＋ HF `config.json`（auto_map） |
| 宣称值（**不是我们的读数**） | AliMeeting Far WER 20.63／AMI SDM 21.81／LibriMix 2mix 4.11／负样本拒识 LibriSpeech neg 79.59 | 仓 README |

⇒ ⇒ **许可结论**：README 里的 Apache-2.0 **只覆盖代码仓**；**权重没有任何授权声明** ⇒ ⇒
商用分发**没有授权依据** ⇒ ⇒ 这是硬门槛，不是「先小范围试试」能绕过去的。

### 5.2 落在我们栈上的可行路径与代价

| 路径 | 可行性 | 代价量级 | 判断 |
|---|---|---|---|
| ❶ 旁挂推理服务（桌面端 sidecar，HTTP 调用） | 只在 **x86-64 ＋ CUDA** 桌面机可行 | 磁盘 ＋ 下载 **35.55 GB**；＋Python ＋ torch(CUDA) ＋ transformers；推理需 GPU（README 示例 `.cuda()`） | 只能做**离线评测对照**，进不了手机链（wasmtime 不支持 32 位 ARM；35.55 GB 权重与手机存储/内存差三个数量级） |
| ❷ 转 ONNX 落回 Rust 栈 | 理论可行、**本轮不可行** | 需要从 `trust_remote_code` 的自定义 PyTorch 代码导出（D2V2 编码器内联）；导出过程本身要远高于 35 GB 的内存/显存；产物仍是**数 GB 级** | 与「内置权重随发行包走」的模型冲突（对照：声纹内置权重只有 **28 MB**，`neuron/src/spk/mod.rs`）；且拿不到像 CAM++ 那样的等价性实测（无「与上游余弦 1.000000000」这类证据） |
| ❸ 换更小的目标说话人模型 | 本轮**未取证** | — | README 自己列了 previous SOTA works（如 SQ-Whisper）⇒ ⇒ 若要这条路，该先量小模型的体量与许可 |

### 5.3 接不接的建议

**本轮建议：不接。** 三条理由（按硬度排序）：

1. **许可未声明**（硬门槛）—— 权重仓没有 license 标签、没有 LICENSE 文件、model card 没写许可 ⇒ ⇒
   在拿到小米的**书面权重许可确认**之前，不可分发、不可商用。
2. **体量与产品模型冲突** —— 35.55 GB vs 我们内置声纹权重 28 MB，差三个数量级；手机链完全不可行 ⇒ ⇒
   最多只能做桌面端旁挂 ⇒ ⇒ 那就不是「内置能力」，与「本地优先、权重在你本机」的产品口径冲突。
3. **需求对不上** —— 它解决的是「只转写目标说话人」；我们真正缺、且被实测钉死的，是**归属粒度**
   （混合音频里认不出谁／没有说话人归属序列）⇒ ⇒ 先补「VAD 段级归属 ＋ 说话人变更检测 ＋ 重叠分离」，
   收益更直接、成本低一个数量级。

**将来要接的前置条件（三条，缺一条就别开）**：① 拿到权重许可书面确认；
② 只在桌面端旁挂做**离线评测对照**，不进产品链；③ 同场对照（AliMeeting/AMI）并给出**我们自己**的
WER／归属准确率（需先入库多说话人数据集，见第 4 节）。

---

## 6. 口径分级与复跑

### 6.1 口径分级（本轮没有高级别读数，标清楚）

| 级别 | 含义 | 本轮覆盖 |
|---|---|---|
| L1 判据级（源码静态） | 真源逐句核对（跨仓源码） | 8 格（事实来源） |
| L2 组件级（真权重＋真音频，本机跑） | 嵌入与判定真跑，但执行器不是产品腿 | 9 格（说话人读数） |
| L3 承载级（产品腿 Rust／真机） | 端到端装配 ＋ 产品执行器 | **未取**（内存被在飞的冷编译占着 ⇒ ⇒ 按家族规矩不开 Rust 编译） |
| L4 真机级（装机实测） | 整包 ＋ 真麦克风 | **未取** |

### 6.2 复跑步骤

```bash
# ❶ 派生评测片段（真录音 ⇒ 切半／重叠混音／顺序拼接）
python benchmark/tools/speaker_audio.py prepare \\
  --spec benchmark/fixtures/speaker/audio-spec.json \\
  --out .scratch/speaker/clips

# ❷ 用真 CAM++ 权重提真嵌入（需要 torch/torchaudio/onnxruntime）
python benchmark/tools/speaker_audio.py embed \\
  --model <neuron>/.local/ming3-ckpt/campplus.onnx \\
  --out .scratch/speaker/embeddings.json \\
  .scratch/speaker/clips/*.wav

# ❸ 跑这一维（用仓内 fixture 时可跳过 ❶❷）
node benchmark/tools/speaker-dimension-cells.mjs --out benchmark/reports-speaker/<stamp>

# ❹ 判据自检（对抗式变异）
node benchmark/tools/speaker-dimension-cells.mjs --self-test
```

### 6.3 判据自检读数（7/7）

| 变异 | 期望 | 实测 |
|---|---|---|
| 阈值 0.82 → 0.99 | 命中格翻红 | ✅ 翻红 |
| 期望档被改成与实测相反 | 拒识格翻红 | ✅ 翻红 |
| 查询片段的向量被换成另一个人 | 命中格翻红 | ✅ 翻红 |
| 注册样本被换成人 | 命中格翻红 | ✅ 翻红 |
| 真源仓不存在 | 事实格**判不了**（不是通过） | ✅ 判不了 |
| 真源里那枚常量被抽掉 | 事实格翻红 | ✅ 翻红 |
| 基准（无变异） | 零红 | ✅ 零红 |

---

## 7. 落地页候补文案与建议插入位置

⚠️ **落地页文件（`landing/index.html`）由同仓另一把刀接线** ⇒ ⇒ 本刀**一个字未改** landing/ ⇒ ⇒
下面只交**读数行**与**候补文案**。

### 7.1 建议插入位置（首选 → 次选 → 不建议）

| 顺序 | 位置（当前 `landing/index.html`） | 理由 |
|---|---|---|
| ① **首选** | `#meeting-access`「会议接入与纪要」（第 545 行起，`<div class="cards cards-2">` 之后、`你大概会先问的几个问题` callout 之前） | 说话人正是会议那一格；该节已标「规划中」⇒ ⇒ 不用改任何「今天就能用」口径，也不需要改标题 |
| ② 次选 | `#known-gaps` callout（第 196–217 行，与现有三条 known-gap 同风格） | 加一条「多说话人还认不出谁」⇒ ⇒ 代价最小、最诚实 |
| ③ 不建议 | `#capabilities`「现在就能用的四件事」（第 406–457 行） | 那节全是「今天就能用」；说话人是「一半能一半不能」⇒ ⇒ 硬塞会误导；若要进，得改 h2 的「四件事」并拆两张卡 |

### 7.2 候补文案（三份，按位置取用）

**候选 A（放 ① 会议节）**

```html
<p><strong>说话人这一格，现在到哪：</strong>声纹能认出「这一段是不是你」
（实测：登记过的声音跨片段仍认得出，陌生人当场拒识）；
但<strong>几个人同时说话时，它还认不出谁是谁</strong>（实测：混合录音里给不出可靠标签），
也没有「只转写某一个人」这一格。这两项在规划中。</p>
```

**候选 B（放 ② known-gaps）**

```html
<li data-claim="known-gap-multispeaker">
  <strong>多说话人还认不出谁</strong> —— 声纹这一格只到「单个人是谁」：
  登记过的声音认得出，陌生人当场拒识。但几个人同时说话时，
  一段音频只会给出一个说话人标签（实测：混合录音里认不出人），
  也没有「只转写某一个人」。会议场景要靠这一格，还差说话人归属这一层。
</li>
```

**候选 C（读数行，进能力表／对外材料）**

| 能力 | 现在 | 口径 |
|---|---|---|
| 认人（单说话人） | ✅ 登记过的声音认得出，陌生人当场拒识 | 组件级实测（真权重＋真录音）：同人跨片段 0.92–0.94 命中，异人 0.01–0.10 拒识 |
| 认人（多说话人） | ❌ 混合录音里认不出谁；没有「只转写某个人」 | 组件级实测（重叠混音 0.78 候选／跨语言混音 0.63 拒识）＋ 结构性缺口（无目标说话人 ASR／无说话人归属序列） |

### 7.3 措辞纪律（写落地页时照这三条）

1. **不许把「组件级」写成「已具备」** —— 嵌入跑的是 onnxruntime，不是产品腿的 tract；
   端到端装配与真机都没跑 ⇒ ⇒ 落地页若要提，用「这一格现在到哪」的措辞，不写「已经能」。
2. **不许把「相似度数字」写成「准确率」** —— 本轮给的是三段录音上的相似度读数，
   不是准确率/WER（公开集未入库 ⇒ ⇒ 第 4 节）。
3. **不许把「短片段掉档」藏起来** —— 同一人 2 s 片段会掉到 0.66 被拒识 ⇒ ⇒
   这是一条对用户有意义的边界，属于该写出来的那类。
