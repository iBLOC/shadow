# Agent 能力读数表 —— 实测 / 未测到

> **这一份文档记的是「跑出来的数」与「没跑出来的那几格缺什么」**，不是能力宣称。
>
> ❶ **实测** ＝ 本机真跑过，有命令、有输出；**未测到** ＝ 这一格没跑起来或没有数据 ——
> 　　**写清楚缺什么**，不许用文档宣称值当读数。
> ❷ 每个读数都带**口径档**：`判据级`（源码级机器判，最强）／`组件级`（组件跑通了，产品腿未跑）／`未测到`（不是读数）。
> ❸ **单一真源**：[benchmark/docs/agent-capability-readings.json](agent-capability-readings.json)
> 　　—— 本文档与落地页「Agent 能力读数」那一节的读数**都从那一份抄** ⇒ ⇒ 三处对账由
> 　　`scripts/check-benchmark-landing-readings.mjs` 机器判（页面不许另写一份数）。
> ❹ **命令只留在这里** —— 落地页不写命令、不写提交细节，只写结果与口径。
> ❺ **每格带「数据来源」**（2026-12-28 起）—— 这一列写的是**产生这个数的那份产物**（逐格记录／真源清单／本机实读）；
> 　　未测到的那几格照样写来源（写清「没有产出物」也算来源）⇒ ⇒ 「数从哪来」不许含糊。
> ❻ **公开读数面**：`landing/readings.html`（任何人可匿名打开）由 `scripts/gen-public-readings.mjs`
> 　　从本文件**逐字生成** ⇒ ⇒ 那一页上的数与本表同源；口径见 `benchmark/docs/public-readings-policy.md`。

---

## 一、读数表（7 个维度）

| 维度 | 状态 | 口径 | 读数 | 这一格现在到哪 | 缺什么数据 | 数据来源 |
|---|---|---|---|---|---|---|
| `rule-engine` | 已测到 | 判据级 | 8/8 · 100% · 3 · 0.00 s | 零网络零 LLM 的确定性对照 ⇒ ⇒ 它量的是规则引擎，不是模型能力。 | — | benchmark/docs/reports/2026-12-21-agent-capability/rule-engine-smoke-report.json（逐格记录） |
| `speaker` | 已测到 | 组件级 | 28 格 · 26 格 · 0 格 · 2 格 · 0.917443 · 0.937963 · 0.014082 · 0.778939 · 0.814430 | 能认单个说话人（跨片段命中、陌生人当场拒识）；**分人**那一维也已落成（归属序列 ＋ 换人点 ＋ 未登记者稳定标签 ＋ 重叠标不可信 ＋ 目标说话人只转写某人） ⇒ ⇒ 但混合两人只给一个标签、连说两人被整段吞掉 ⇒ ⇒ 还不等于分得开谁是谁。数字是余弦相似度，不是评测得分。 ⚠️ **28 格里 12 格是源码事实格**（判定口径真源的出处核对，不是能力读数）⇒ ⇒ 能力实测格 **14** ＋ 缺口格 **2**。 | — | benchmark/suites/speaker-dimension.json ＋ benchmark/fixtures/speaker/*（真 CAM++ 权重 sha256 a6ac6a63…、真录音 sha256 入库） |
| `desktop-conversation` | 未测到 | 未测到 | — | 这一格跑的是**已安装的桌面版**，不是本仓工作树 ⇒ ⇒ 0/10 是基础设施失败，不是能力读数。 | ① 4445 上是 12-19 装机版 shadow-desktop.exe，不是本仓工作树的 pnpm tauri dev；② 跑测途中该进程 pid 从 37776 换成 33608（中途重启）⇒ 后续格 webdriver 连接被拒；③ 前 3 格 600s 超时 ⇒ 需要在隔离工作树起 pnpm tauri dev 并让脑面可达，才能取这一格的能力读数。 | benchmark/docs/reports/2026-12-21-agent-capability/core-smoke-report.json（失败的逐格记录） |
| `brain-standalone` | 未测到 | 未测到 | — | 脑面在本机在位，但聊天面鉴权与本地模型内存预算两格都没过 ⇒ ⇒ 没跑起来。 | 缺两件：① 聊天面鉴权 —— :8123/v1/models 认 X-Admin-Token（仓内 %APPDATA%/shadow/admin.key 可用），但 /v1/chat/completions 用同一头仍失败；② 本机 LLM 内存预算 —— /v1/models 自报 llm/qwen3-0.6b 需要 3,908,580,852 B 而预算只有 498,102,272 B（fits=false）⇒ ⇒ 本机跑不了本地 LLM 腿。 | 本机实读（2026-12-21）：脑面 :8123 的模型清单（没跑起来 ⇒ 没有产出物） |
| `model-cross` | 未测到 | 未测到 | — | 同一套 harness 换模型这一族，配置面已就位 ⇒ ⇒ 缺的是密钥。 | 缺模型 API key —— 本机环境里 SHADOW_BENCH_DEEPSEEK_KEY / SHADOW_BENCH_DASHSCOPE_KEY 等一律未设置 ⇒ ⇒ 这一族需要密钥到位才能取读数。 | benchmark/agents-tb.toml（配置面已就位；密钥面缺 ⇒ 没有产出物） |
| `android-device` | 未测到 | 未测到 | — | 模型×引擎×平台这一格在真机上还没取到读数 ⇒ ⇒ 缺的是可运行的运行时。 ⚠️ **矩阵族另有真机实测格**（见公开读数页「模型 × 引擎 × 平台矩阵」一节）⇒ ⇒ **那是另一类口径**（模型×引擎×平台的推理读数，不是 agent 能力维度） ⇒ ⇒ 本格量的是「这一格在真机上的产品腿读数」，仍然未测到。 | 缺可用的运行时 —— 该设备是 ARMv7 32 位，而 wasmtime 不支持 32 位 ARM ⇒ ⇒ 装上的包不含可用的推理运行时，nativeStart/nativeSetDebugLan 报 method missing ⇒ ⇒ 大脑面优雅降级 ⇒ 这一格在本设备上取不到产品腿读数。arm64 目标机（Fold 5）的 adbd 不在线 ⇒ ⇒ 没有可替代的 64 位真机。 | 本机实读（2026-12-21）：adb getprop ro.product.cpu.abi ⇒ armeabi-v7a |
| `public-multispeaker` | 未测到 | 未测到 | — | 本表里的相似度读数来自三段录音 ⇒ ⇒ 不是公开集上的可比指标。 | 缺会议多轨数据集 —— AliMeeting／AMI／LibriMix 三套均未入库 ⇒ ⇒ 本表里的相似度数字是三段录音上的读数，不是评测得分 ⇒ ⇒ 不可与任何公开榜单直接比。 | benchmark/docs/speaker-dimension.md §4 |

> **口径档怎么读** —— `判据级` 与 `组件级` 都是**读数**，但它们量的东西不同：
> 前者量的是规则引擎（确定性、可复跑），后者量的是识别组件（真权重真录音，但产品腿没跑）。
> `未测到` **不是读数** —— 它是「这一格还欠着」的显式登记，**不许**被读成「跑过了但分低」。

---

## 二、逐格明细（命令 · 输出 · 出处）

### `rule-engine` —— 规则判定（大脑热路径规则引擎）

- 被测对象：大脑内嵌 zen-engine（非 LLM；确定性对照）
- 口径：实测（判据级：本机本仓、零网络零 LLM、repeat=3 全部通过）
- 跑测：本会话在隔离工作树 feat-auto-20261221-68cbd211 实跑
- 命令：cd benchmark && cargo run --bin bench -- run --suite suites/rule-engine-smoke.json --agents agents-tb.toml --only rule-engine-zen --repeat 3 --out reports/rule-engine-20261221
- 输出：rule-engine-zen passed 8/8 (skip 0) pass^k 100% median 0.00s
- 完整读数：`passed` = 8/8 ｜ `pass_k` = 100% ｜ `repeat` = 3 ｜ `median` = 0.00 s
- 来源：shadow 仓 benchmark crate（bench 二进制，本机 rustc 1.100.1 编译）
- 提交：`7a1d6f66`
- 数据来源：benchmark/docs/reports/2026-12-21-agent-capability/rule-engine-smoke-report.json（逐格记录）（evidence-file｜benchmark/docs/reports/2026-12-21-agent-capability/rule-engine-smoke-report.json｜2026-12-21）
- 证据：`benchmark/docs/reports/2026-12-21-agent-capability/rule-engine-smoke-report.json`

### `speaker` —— 说话人／多说话人（谁在说话、该不该回应）

- 被测对象：neuron CAM++ 嵌入 ＋ hippocampus voiceprint 判定（组件级；产品腿 Rust/tract 本轮未跑）
- 口径：实测（组件级：真 CAM++ 权重 ＋ 真录音，执行器 onnxruntime；产品腿 Rust/tract 本轮未跑）
- 跑测：2026-12-21 两把刀实跑（说话人维度 6798ce0d ＋ 说话人归属 641dfdaa）；本刀 2026-12-28 在隔离工作树独立复跑复核（28 格逐字一致，判据自检 9/9）
- 命令：node benchmark/tools/speaker-dimension-cells.mjs --out benchmark/reports-speaker/<stamp>
- 输出：28 格：通过 26 · 判红 0 · 未测到 2（能力实测格 14 ＋ 源码事实格 12 ＋ 缺口格 2）
- 完整读数：`cells_total` = 28 格 ｜ `cells_capability` = 14 格 ｜ `cells_source_fact` = 12 格 ｜ `cells_passed` = 26 格 ｜ `cells_red` = 0 格 ｜ `cells_not_measured` = 2 格 ｜ `hit_same_speaker_long` = 0.917443 ｜ `hit_second_speaker` = 0.937963 ｜ `reject_other_speaker` = 0.014082 ｜ `candidate_gray_zone` = 0.819074 ｜ `reject_same_speaker_short_fragment` = 0.662134 ｜ `multi_sample_max_cosine` = 0.885181 ｜ `mixed_overlap_candidate` = 0.778939 ｜ `mixed_overlap_runner_up` = 0.251188 ｜ `mixed_cross_language_reject` = 0.631250 ｜ `mixed_cross_language_runner_up` = 0.123687 ｜ `sequential_candidate` = 0.814430 ｜ `sequential_runner_up` = 0.396025 ｜ `attr_turns_two_speakers` = 2 ｜ `attr_unknown_stable_label` = unknown:s-4cf3c90ae2c0ba06 ｜ `attr_register_3000_min_cosine` = 0.882629
- 来源：shadow 仓 benchmark/tools/speaker-dimension-cells.mjs（说话人维度提交 6798ce0d ＋ 说话人归属提交 641dfdaa，均已合进 master）
- 提交：`641dfdaa`
- 数据来源：benchmark/suites/speaker-dimension.json ＋ benchmark/fixtures/speaker/*（真 CAM++ 权重 sha256 a6ac6a63…、真录音 sha256 入库）（evidence-file｜benchmark/suites/speaker-dimension.json｜2026-12-28）
- 证据：`benchmark/docs/speaker-dimension.md`（⚠️ 这一份文档是 2026-12-21 说话人维度那把刀的 **21 格**版本；当前真源是 benchmark/suites/speaker-dimension.json（归属那一刀 641dfdaa 把它扩到 28 格） ⇒ ⇒ 公开读数面按 **28 格**发布（landing/readings.html）⇒ ⇒ 那份文档的逐格表待下一刀同步（本刀只加了状态横幅）。）

### `desktop-conversation` —— 桌面端全栈对话（真实 Tauri 应用）

- 被测对象：shadow-desktop（已安装的桌面版 ＋ wdio WebDriver :4445）
- 口径：未测到（基础设施失败，不算能力读数）
- 跑测：本会话在隔离工作树实跑 10 格
- 命令：cd benchmark && cargo run --bin bench -- run --suite suites/core-smoke.json --agents agents-tb.toml --only shadow-desktop-agentic --repeat 1 --out reports/desktop-core-20261221
- 输出：shadow-desktop-agentic passed 0/10 (skip 0) pass^k 0% median 240.01s
- 来源：shadow 仓 benchmark crate（shadow-desktop 适配器，本机实跑 10 格全部失败）
- 提交：`7a1d6f66`
- 数据来源：benchmark/docs/reports/2026-12-21-agent-capability/core-smoke-report.json（失败的逐格记录）（evidence-file｜benchmark/docs/reports/2026-12-21-agent-capability/core-smoke-report.json｜2026-12-21）
- 证据：`benchmark/docs/reports/2026-12-21-agent-capability/core-smoke-report.json`（这一份是**失败**的逐格记录（10 格全红）⇒ ⇒ 它证明的是「被测链路不对」，不是能力读数）

### `brain-standalone` —— 大脑独立栈（encephalon A2A）

- 被测对象：encephalon-server :8123（本机在位，54 个已登记模型 / 33 个本机可用）
- 口径：未测到（鉴权与推理前置条件不满足）
- 跑测：本会话在本机实读
- 命令：（未跑成：鉴权与推理前置条件不满足）
- 输出：（无：没跑起来）
- 来源：本机实读（2026-12-21）：脑面 :8123 的模型清单
- 提交：`7a1d6f66`
- 数据来源：本机实读（2026-12-21）：脑面 :8123 的模型清单（没跑起来 ⇒ 没有产出物）（live-read｜无产出物｜2026-12-21）
- 证据：无（本机实读（2026-12-21）：脑面 :8123 的模型清单（没跑起来 ⇒ 没有产出物））

### `model-cross` —— 跨模型对照（同一 harness 跑不同模型）

- 被测对象：deepseek-chat / mimo-flash 等 OpenAI 兼容端点
- 口径：未测到（环境无模型密钥）
- 跑测：本会话在本机实查环境变量
- 命令：cd benchmark && cargo run --bin bench -- run --suite suites/core-smoke.json --agents agents-tb.toml --only deepseek-chat --repeat 1
- 输出：（无：环境无模型密钥）
- 来源：benchmark/agents-tb.toml（配置面已就位；密钥面缺）
- 提交：`7a1d6f66`
- 数据来源：benchmark/agents-tb.toml（配置面已就位；密钥面缺 ⇒ 没有产出物）（config-read｜benchmark/agents-tb.toml｜2026-12-21）
- 证据：无（benchmark/agents-tb.toml（配置面已就位；密钥面缺 ⇒ 没有产出物））

### `android-device` —— Android 真机（模型×引擎×平台矩阵）

- 被测对象：真机 192.168.31.235:5555（armeabi-v7a 32 位 / Android 8.1.0）
- 口径：未测到（真机缺运行时）
- 跑测：本会话在本机实读 adb
- 命令：adb -s 192.168.31.235:5555 shell getprop ro.product.cpu.abi
- 输出：armeabi-v7a / 8.1.0
- 来源：本机实读（2026-12-21）：adb getprop ro.product.cpu.abi ⇒ armeabi-v7a
- 提交：`7a1d6f66`
- 数据来源：本机实读（2026-12-21）：adb getprop ro.product.cpu.abi ⇒ armeabi-v7a（live-read｜无产出物｜2026-12-21）
- 证据：无（本机实读（2026-12-21）：adb getprop ro.product.cpu.abi ⇒ armeabi-v7a）

### `public-multispeaker` —— 公开多说话人集可比指标（AliMeeting／AMI／LibriMix）

- 被测对象：公开多说话人数据集
- 口径：未测到（数据集未入库）
- 跑测：本会话查本机数据目录
- 命令：（未跑：数据集未入库）
- 输出：（无：数据集未入库）
- 来源：benchmark/docs/speaker-dimension.md §4（另刀提交 6798ce0d）
- 提交：`6798ce0d`
- 数据来源：benchmark/docs/speaker-dimension.md §4（evidence-file｜benchmark/docs/speaker-dimension.md｜2026-12-21）
- 证据：无（benchmark/docs/speaker-dimension.md §4）

---

## 三、这一刀的口径边界（如实记）

- **多说话人不是另一套 benchmark** —— 它是 agent 能力 benchmark 底下的**一个能力维度**
  （agent 要在多人会议／嘈杂环境里判断「谁在说话、该不该回应」），与其它维度共用同一套入口、同一张读数表。
- **小米 Xiaomi-CocktailASR-1 是这一维度的外部参照与候选解法**，不是另一套评测；
  取证结论在 `benchmark/docs/speaker-dimension.md` 里（建议不接：权重仓无 license 标签、
  model card 无许可段、体量 35,554,517,330 B ≈ 33.1 GiB）。
- **本表里的相似度数字是余弦相似度，不是准确率／WER** —— 不可与任何公开榜单直接比
  （公开集未入库，见 `public-multispeaker` 那一格）。
- **说话人维度的当前真源是套件，不是 21 格那份文档** —— 归属那一刀（`641dfdaa`）把套件扩到 **28 格**
  （能力实测格 14 ＋ 源码事实格 12 ＋ 缺口格 2，通过 26 · 红 0 · 未测到 2）⇒ ⇒ 本表与公开面按 28 格口径记。
- **公开读数面（2026-12-28 起）** —— `landing/readings.html` 由 `scripts/gen-public-readings.mjs` 从本文件
  **逐字生成** ⇒ ⇒ 任何人可匿名打开（不需要账号、不需要登录、链接可分享）；每格带口径与数据来源；
  两类入口（说话人评测／模型 × 引擎 × 平台矩阵）都在那一页上；权重分发口径写死在
  `benchmark/docs/public-readings-policy.md`。

- **本刀已随 `--no-ff` 合进 shadow master** —— 顺序按「先合说话人那把 `6798ce0d` → 再合本刀」
  ⇒ ⇒ 本刀那条证据的 `pending-merge` 状态随之改为 `in-tree`；合并与推送读数见父仓台账 U+3D2C 条的补节。
