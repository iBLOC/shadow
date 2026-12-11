# C:\\t 四份草稿 × shadow 台账 —— 逐行「已落仓／未落仓」对照表

> 产出：父仓工作树 `C:\\Projects\\iBLOC\\shadow\\.worktrees\\feat-ledger-drafts-20261211`
> 比对口径：四份草稿**全部非空行**（去重 119 条）× shadow **全部 41 个 ref** 的逐字 `git grep -F`
> 逐字命中 **50** 条 ／ 逐字未命中 **69** 条；「逐字未命中」≠「未落仓」⇒ ⇒ 未命中项再做**语义判读**
> 台账落点：`AGENTS.md`（父仓）新条目，commit `b0129a6e`，圈码 U+3B70（㭰）

## 一、逐字命中 50 条（草稿行号 ↔ 已落仓文件＋行号）

```
=== 逐字命中（落点）===
HIT arch-9-10.md:2,doc-addendum2.md:2 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:621
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:621
HIT arch-9-10.md:4 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:623
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:623
HIT arch-9-10.md:6,doc-addendum2.md:6 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:625
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:625
HIT arch-9-10.md:7,doc-addendum2.md:7 (1955 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | AGENTS.md:15026
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | benchmark/docs/industry-suites.md:248
HIT arch-9-10.md:8 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:627
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:627
HIT arch-9-10.md:9 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:628
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:628
HIT arch-9-10.md:10 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:629
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:629
HIT arch-9-10.md:13,doc-addendum2.md:13 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:632
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:632
HIT arch-9-10.md:14 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:633
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:633
HIT arch-9-10.md:15,doc-addendum2.md:15 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:634
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:634
HIT arch-9-10.md:16,doc-addendum2.md:16 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:635
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:635
HIT arch-9-10.md:18,doc-addendum2.md:18 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:637
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:637
HIT arch-9-10.md:20,doc-addendum2.md:20 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:639
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:639
HIT arch-9-10.md:21,doc-addendum.md:8,doc-addendum2.md:21 (6789 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | .github/workflows/release.yml:1023
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | AGENTS.md:18660
HIT arch-9-10.md:23,doc-addendum2.md:23 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:642
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:642
HIT arch-9-10.md:24,doc-addendum2.md:24 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:643
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:643
HIT arch-9-10.md:25,doc-addendum2.md:25 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:644
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:644
HIT arch-9-10.md:28,doc-addendum2.md:28 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:647
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:647
HIT arch-9-10.md:33 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:652
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:652
HIT arch-9-10.md:34,doc-addendum2.md:34 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:653
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:653
HIT arch-9-10.md:35,doc-addendum2.md:35 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:654
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:654
HIT arch-9-10.md:39 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:658
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:658
HIT arch-9-10.md:40 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:659
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:659
HIT arch-9-10.md:41 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:660
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:660
HIT arch-9-10.md:42,doc-addendum2.md:41 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:661
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:661
HIT arch-9-10.md:43 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:662
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:662
HIT arch-9-10.md:44 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:663
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:663
HIT arch-9-10.md:45,doc-addendum2.md:43 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:664
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:664
HIT arch-9-10.md:48 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:667
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:667
HIT arch-9-10.md:50,doc-addendum2.md:48 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:669
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:669
HIT arch-9-10.md:51,doc-addendum2.md:49 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:670
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:670
HIT arch-9-10.md:52,doc-addendum2.md:50 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:671
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:671
HIT arch-9-10.md:61,doc-addendum2.md:59 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:681
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:681
HIT arch-9-10.md:63,doc-addendum2.md:61 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:683
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:683
HIT arch-9-10.md:64,doc-addendum2.md:62 (11406 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | AGENTS.md:18670
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | AGENTS.md:18759
HIT arch-9-10.md:65,doc-addendum2.md:63 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:685
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:685
HIT doc-addendum.md:7 (245 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | benchmark/docs/neuron-android-matrix.md:14
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-10-31-agent-surface-probe-baseline.md:12
HIT doc-addendum.md:10 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:526
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:526
HIT doc-addendum.md:11 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:527
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:527
HIT doc-addendum.md:12 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:528
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:528
HIT doc-addendum.md:18 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:534
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:534
HIT doc-addendum.md:19 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:535
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:535
HIT doc-addendum.md:20 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:536
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:536
HIT doc-addendum.md:22 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:538
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:538
HIT doc-addendum.md:25 (2 处)
      refs/heads/feat/llamacpp-matrix-refresh | benchmark/reports-neuron-android/_dryrun/neuron-android-report.md:62
      refs/heads/feat/llamacpp-matrix-refresh | benchmark/reports-neuron-android/_dryrun/neuron-android-report.md:71
HIT doc-addendum.md:40 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:558
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:558
HIT doc-addendum.md:43 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:561
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:561
HIT doc-addendum.md:44 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:562
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:562
HIT doc-addendum.md:50 (39 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:579
      refs/heads/feat/agent-landscape-20261211 | docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:579
HIT doc-addendum.md:51 (5183 处)
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | AGENTS.md:18692
      refs/heads/feat/a2ui-catalogid-mixin-20261211 | AGENTS.md:18794
```

## 二、逐字未命中 69 条 —— 逐条语义判定

| # | 草稿文件:行号 | 判定 | 已落仓等价物 ／ 处置 | 草稿原文（截断） |
|---|---|---|---|---|
| 1 | `arch-9-10.md:11,doc-addendum2.md:11` | 已落仓（旧措辞） | 已提交 :630（同一行，第六轮后改为「估算修完后重跑：可用」） | \\| qwen3.5-4b \\| GGUF \\| **candle 腿明确不接**（`src/llm/candle_arch.rs:74`：Qwen3.5 的 text 塔嵌在 `text_config` 下，candle-transformers 没有那个模块） \\| 权重有（Q8_0 4 |
| 2 | `arch-9-10.md:12` | 已落仓（旧措辞） | 已提交 :631（同上） | \\| minicpm5-2b \\| GGUF \\| 实现有（candle-transformers 支持 minicpm5-1b/2b）⇒ **缺权重**（主机上只有 GGUF） \\| 权重有（F16 / Q8_0）→ **实测**：默认预算下**不可用**（估算 10.4–13.1 GB） |
| 3 | `arch-9-10.md:22,doc-addendum2.md:22` | 已落仓（旧措辞） | 已提交 :641（①行，已更新可用档） | \\| ① 有权重 ＋ 有实现 \\| qwen2.5-0.5b（candle ＋ llama.cpp）、qwen2.5-1.5b（llama.cpp ＋ MNN）、qwen3-0.6b（candle ＋ llama.cpp）、qwen3.5-4b（llama.cpp）、minicpm5-2b（ll |
| 4 | `arch-9-10.md:26` | 已落仓（旧措辞） | 已提交 :645（⑤行，已改为「2026-12-07 起有渠道档位」） | \\| ⑤ **单列：llama.cpp 腿 ＝「有实现、无渠道档位」** \\| neuron 侧 feature ＋ 运行时 ＋ **真机产物** ＋ **真机读数**全都有，但**产品渠道 mobile-android 从来没带过这一档** ⇒ ⇒ 与 MNN 的「实现已接线、App 那一跳未 |
| 5 | `arch-9-10.md:30,doc-addendum2.md:30` | 已落仓（旧措辞） | 已提交 :649（❶标题，已改为「不再唯一」） | **❶ candle 腿 —— 今天唯一**出货**带的一档** |
| 6 | `arch-9-10.md:32` | 已落仓（旧措辞） | 已提交 :651（同上） | - 产品渠道 `mobile-android.neuron_features` 真带 candle ⇒ ⇒ 这是**出货能力**，另两腿都还不是； |
| 7 | `arch-9-10.md:37,doc-addendum2.md:37` | 已落仓（旧措辞） | 已提交 :656（❷标题，已改为「2026-12-07 起进了产品渠道」） | **❷ llama.cpp 腿 —— 唯一能吃 GGUF 量化权重的一档，**但今天不是出货能力** |
| 8 | `arch-9-10.md:46,doc-addendum2.md:44` | 已落仓（旧措辞） | 已提交 :665（已改为「不再只是 bench 侧能力」） | - ⚠️ **产品渠道没带这一档** ⇒ ⇒ 今天这些数字是 **bench 侧能力**，不是出货能力。 |
| 9 | `arch-9-10.md:53,doc-addendum2.md:51` | 已落仓（旧措辞） | 已提交 :672（已改为「App 那一跳补上了」） | - ⚠️ **App 那一跳还没转发** ⇒ 渠道表里不许写 mnn（见 `known_gaps.mobile-mnn-hop`）。 |
| 10 | `arch-9-10.md:55,doc-addendum2.md:53` | 已落仓（旧措辞） | 已提交 :675（❹标题，已改为「这一轮已修」） | **❹ 这一轮最该修的一条：调度器的估算**不看权重形态** |
| 11 | `arch-9-10.md:57,doc-addendum2.md:55` | 已落仓（旧措辞） | 已提交 :677（病灶句） | - 真机上它把 **2.68 GB 的 Q8_0 GGUF** 判成「要 ~10.4 GB，装不下」（估算比真实占用大 3–5 倍）⇒ ⇒ 端侧凡是走 GGUF 的模型，**都会先被这道门挡一次**； |
| 12 | `arch-9-10.md:58` | 已落仓（旧措辞） | 已提交 :677（实验档句） | - 实验档（`NEURON_SCHEDULER_BUDGET_MB=13000`）把预算抬到 13 GB 后，**同一枚模型真跑起来了**（9.129 tok/s）⇒ ⇒ **病根是估算，不是这台机器**； |
| 13 | `arch-9-10.md:59,doc-addendum2.md:57` | 已落仓（旧措辞） | 已提交 :678（修法五条） | - 建议：估算按**权重形态**取值（safetensors / GGUF 量化档 / .mnn），或至少给 GGUF 一条按**文件字节**估的路径。 |
| 14 | `arch-9-10.md:66` | 已落仓（旧措辞） | 已提交 :686（llama.cpp 行，已改为「✅ 已接进产品渠道」） | \\| 端侧跑量化权重（省内存 ＋ 省流量） \\| **llama.cpp** \\| ⚠️ 要先把这一档**接进产品渠道**；⚠️ Vulkan 后端还得自己编；⚠️ 量化档要选 **Q4_K_M**（Q4_0 会算错） \\| |
| 15 | `arch-9-10.md:67,doc-addendum2.md:65` | 已落仓（旧措辞） | 已提交 :687（MNN 行，已改为「✅ App 那一跳已转发」） | \\| 要 C++ 加速档 \\| **MNN** \\| ⚠️ 要把 App 那一跳**转发**了；⚠️ 且**先确认真有档位生效**（今天三档都回落 CPU） \\| |
| 16 | `arch-9-10.md:68,doc-addendum2.md:66` | 已落仓（旧措辞） | 已提交 :688（Qwen3.5-4B 行） | \\| 跑 Qwen3.5-4B 这类新架构 \\| **llama.cpp** \\| candle 腿明确不接；且要绕开调度器估算 \\| |
| 17 | `arch-9-10.md:70,doc-addendum2.md:68` | 已落仓（旧措辞） | 已提交 :690（末行，已改为三档都在渠道） | ⚠️ **三档都不许**把 bench 侧数字当出货能力：candle 是出货能力，另两腿今天都还只是 **bench 侧独立 neuron 实例**的能力。 |
| 18 | `doc-addendum.md:1` | 已落仓（旧措辞） | 已提交 :517（同章节，时间窗不同） | ### 8.6 第五轮（2026-12-07 18:00–18:40）：llama.cpp 腿**真正被测** ＋ 模型覆盖 ＋ 量化阶梯 |
| 19 | `doc-addendum.md:3` | 已落仓（旧措辞） | 已提交 :519（同句） | 这一轮补的是上一轮欠着的三件事：① llama.cpp 腿能不能编出**真机产物**；② 它能不能在真机上**真的出结果**；③ 除了 qwen2.5-0.5b 一枚，**模型覆盖**到底什么样。 |
| 20 | `doc-addendum.md:5` | 已落仓（旧措辞） | 已提交 :521（❶标题，措辞不同） | **❶ 产物：能编，卡点是 CMake 生成器** |
| 21 | `doc-addendum.md:9` | 已落仓（旧措辞） | 已提交 :525（产物行，同字节 32,910,016） | \\| 产物 \\| `aarch64-linux-android` 的 `neuron_server`（`--no-default-features --features candle,llamacpp`）**32,910,016 B** \\| |
| 22 | `doc-addendum.md:13` | 已落仓（旧措辞） | 已提交 :529（libclang 行） | \\| **不是前置的** \\| **libclang 不是前置** —— `llama-cpp-sys-2` 的 `src/{common,ggml,gguf,llama,mtmd}.rs` 都是**预生成绑定**（rust-bindgen 0.72.1，已入库）⇒ ⇒ 「缺 libclang  |
| 23 | `doc-addendum.md:14` | 已落仓（旧措辞） | 已提交 :530（设备侧依赖行） | \\| 设备侧依赖 \\| 仍需 NDK 的 `libc++_shared.so`（9,486,376 B）⇒ ⇒ 执行器现在会自己给 `LD_LIBRARY_PATH` \\| |
| 24 | `doc-addendum.md:16` | 已落仓（旧措辞） | 已提交 :532（❷标题） | **❷ 这一版 llama.cpp 的产物里**没有** GPU 后端** —— 所以 `device=vulkan` 那一格是**回落证据**，不是 Vulkan 读数： |
| 25 | `doc-addendum.md:24` | 已落仓（旧措辞） | 已提交 :540（表头，已改为「常驻 RSS／峰值」两列） | \\| 模型 \\| 权重形态 \\| 量化档 \\| 字节 \\| 后端 \\| 档 \\| 可用性 \\| TTFT (ms) \\| tok/s \\| 正确性 \\| |
| 26 | `doc-addendum.md:26` | 已落仓（旧措辞） | 已提交 :542（同读数 28.281／1252） | \\| qwen2.5-0.5b-instruct \\| GGUF \\| Q4_K_M \\| 491,400,032 \\| llama.cpp \\| cpu \\| 可用 \\| 1252 \\| **28.281** \\| pass \\| |
| 27 | `doc-addendum.md:27` | 已落仓（旧措辞） | 已提交 :543（同读数 26.435／1364） | \\| qwen2.5-0.5b-instruct \\| GGUF \\| Q4_0 \\| 428,730,208 \\| llama.cpp \\| cpu \\| 可用 \\| 1364 \\| **26.435** \\| pass \\| |
| 28 | `doc-addendum.md:28` | 已落仓（旧措辞） | 已提交 :544（同读数 26.048／1390） | \\| qwen2.5-0.5b-instruct \\| GGUF \\| Q8_0 \\| 675,710,816 \\| llama.cpp \\| cpu \\| 可用 \\| 1390 \\| **26.048** \\| pass \\| |
| 29 | `doc-addendum.md:29` | 已落仓（旧措辞） | 已提交 :545（同读数 11.524／4407） | \\| qwen2.5-1.5b-instruct \\| GGUF \\| Q4_K_M \\| 1,117,320,736 \\| llama.cpp \\| cpu \\| 可用 \\| 4407 \\| **11.524** \\| pass \\| |
| 30 | `doc-addendum.md:30` | 已落仓（旧措辞） | 已提交 :546（同读数 25.713／1766） | \\| qwen3-0.6b \\| GGUF \\| Q8_0 \\| 639,446,688 \\| llama.cpp \\| cpu \\| 可用 \\| 1766 \\| **25.713** \\| pass \\| |
| 31 | `doc-addendum.md:31` | 已落仓（旧措辞） | 已提交 :547（同读数 5.246／10082） | \\| qwen3-0.6b \\| GGUF \\| BF16 \\| 1,198,182,848 \\| llama.cpp \\| cpu \\| 可用 \\| 10,082 \\| **5.246** \\| pass \\| |
| 32 | `doc-addendum.md:32` | 已落仓（旧措辞） | 已提交 :548（字节 4,482,403,488） | \\| qwen3.5-4b \\| GGUF \\| Q8_0 \\| 4,482,403,488 \\| llama.cpp \\| cpu \\| **不可用** \\| — \\| — \\| 引擎没能出结果 \\| |
| 33 | `doc-addendum.md:33` | **真独有 → 已补台账** | ★ 真独有：字节 5,039,008,704（全 41 ref 0 命中）→ 已补台账 | \\| minicpm5-2b \\| GGUF \\| F16 \\| 5,039,008,704 \\| llama.cpp \\| cpu \\| **不可用** \\| — \\| — \\| 引擎没能出结果 \\| |
| 34 | `doc-addendum.md:34` | 已落仓（旧措辞） | 已提交 :550（字节 2,679,712,704，另见 :562） | \\| minicpm5-2b \\| GGUF \\| Q8_0 \\| 2,679,712,704 \\| llama.cpp \\| cpu \\| **不可用** \\| — \\| — \\| 引擎没能出结果 \\| |
| 35 | `doc-addendum.md:35` | **真独有 → 已补台账** | ★ 真独有：TTFT 4969 ms · 10.002 tok/s（已提交 :551 记的是另一轮 4888／9.129）→ 已补台账 | \\| minicpm5-2b \\| GGUF \\| Q8_0 \\| 2,679,712,704 \\| llama.cpp \\| cpu（**实验档**：预算抬到 13,000 MB） \\| 可用 \\| 4969 \\| **10.002** \\| pass \\| |
| 36 | `doc-addendum.md:36` | 已落仓（旧措辞） | 已提交 :552（vulkan 行，已提交版还有 24.502 tok/s） | \\| qwen2.5-0.5b-instruct \\| GGUF \\| Q8_0 \\| 675,710,816 \\| llama.cpp \\| **vulkan** \\| **部分可用（回落 CPU）** \\| — \\| — \\| 同 device=cpu 那一格 \\| |
| 37 | `doc-addendum.md:37` | **真独有 → 已补台账** | ★ 真独有：candle f32 5.841 tok/s／TTFT 1409（已提交 :553 记的是第一组 4.86／1523）→ 已补台账 | \\| qwen3-0.6b \\| safetensors \\| f32 \\| 1,503,300,328 \\| candle \\| cpu \\| 可用 \\| 1409 \\| **5.841** \\| mismatch（见下） \\| |
| 38 | `doc-addendum.md:38` | **真独有 → 已补台账** | ★ 真独有：candle f32 7.121 tok/s／TTFT 1047（已提交 :554 记的是第一组 6.265／1196）→ 已补台账 | \\| qwen2.5-0.5b \\| safetensors \\| f32 \\| — \\| candle \\| cpu \\| 可用 \\| 1047 \\| **7.121** \\| pass \\| |
| 39 | `doc-addendum.md:42` | 已落仓（旧措辞） | 已提交 :560（model_too_large 原话） | - 三个格子的原话都是同一条：`HTTP 400 model_too_large` —— 「model 'minicpm5-2b-q8_0' needs ~10,400,000,000 bytes which exceeds the scheduler memory budget of 9,350, |
| 40 | `doc-addendum.md:45` | 已落仓（旧措辞） | 已提交 :563（根因：参数量估） | - 根因：调度器按**参数量**估（不认 GGUF 的量化档）⇒ ⇒ **权重形态（量化档）不参与估算**； |
| 41 | `doc-addendum.md:46` | **真独有 → 已补台账** | ★ 真独有：TTFT 4969 ms · 10.002 tok/s（同 :35，已提交 :564 记的是另一轮）→ 已补台账 | - **实验档**（`NEURON_SCHEDULER_BUDGET_MB=13000`）把预算抬到 13 GB 后，**同一枚 minicpm5-2b-q8_0 真的跑起来了**（TTFT 4969 ms · 10.002 tok/s · 正确性 pass）⇒ ⇒ **病根确认是估算，不是这台机器 |
| 42 | `doc-addendum.md:48` | 已落仓（旧措辞） | 已提交 :577（❻标题，编号不同） | **❺ 量化与 dtype 分栏（两套口径，不许混）** |
| 43 | `doc-addendum.md:52` | 已落仓（旧措辞） | 已提交 :581（llama.cpp 档位行） | \\| llama.cpp（GGUF） \\| **量化档** \\| Q4_K_M / Q4_0 / Q8_0 / BF16 / F16 \\| 同一枚 qwen2.5-0.5b：Q4_K_M **28.281** ＞ Q4_0 **26.435** ＞ Q8_0 **26.048** tok/s |
| 44 | `doc-addendum.md:53` | **真独有 → 已补台账** | ★ 真独有：candle 5.841／7.121 tok/s（同 :37/:38）→ 已补台账 | \\| candle（safetensors） \\| **dtype**（不是量化） \\| f32（本轮三枚都是 f32 默认档） \\| qwen3-0.6b **5.841** / qwen2.5-0.5b **7.121** tok/s ⇒ ⇒ **candle 这一腿不读 GGUF 的量 |
| 45 | `doc-addendum.md:54` | 已落仓（旧措辞） | 已提交 :583（MNN 行） | \\| MNN（.mnn） \\| 既不是量化也不是 dtype（**图＋分离权重**） \\| — \\| 上一轮：qwen2.5-1.5b 的 .mnn 四件套，cpu **31.915** tok/s（vulkan/opencl/npu 三档**都回落 CPU**） \\| |
| 46 | `doc-addendum.md:56` | 已落仓（旧措辞） | 已提交 :575（❻ mismatch 段） | **❻ Qwen3-0.6b 的正确性是 mismatch，不是「算错了」** |
| 47 | `doc-addendum.md:58` | 已落仓（旧措辞） | 已提交 :575（<think> 截断段） | 它的输出开头是 `<think>` 思考段，**64 token 的上限先被思考吃掉** ⇒ ⇒ 数字题那一格的答案是「被截断了」，不是「答错了」⇒ ⇒ 报告里记 `mismatch` ＋ 原文（思考段）⇒ ⇒ ⚠️ **思考型模型在这一套口径下（max_tokens=64）答不出题** ⇒ ⇒ 跨 |
| 48 | `doc-addendum2.md:4` | 已落仓（旧措辞） | 已提交 :623（口径行，仅全角空格之差） | **口径**：权重形态**分栏**（candle ＝ safetensors；llama.cpp ＝ GGUF；MNN ＝ 图＋分离权重）⇒ ⇒ 同一行里三栏的**量化口径不同**，不可横比字节数。 |
| 49 | `doc-addendum2.md:8` | 已落仓（旧措辞） | 已提交 :627（同表行） | \\| qwen2.5-0.5b \\| safetensors / GGUF \\| 实现有 ＋ 权重有 → **实测**（f32） \\| 实现有 ＋ 权重有 → **实测**（Q4_K_M / Q4_0 / Q8_0） \\| 无实现 \\| |
| 50 | `doc-addendum2.md:9` | 已落仓（旧措辞） | 已提交 :628（同表行） | \\| qwen2.5-1.5b \\| safetensors / GGUF / .mnn \\| 实现有；权重未落本机（**未测**） \\| 权重有 → **实测**（Q4_K_M） \\| 权重有（四件套）→ **实测**（四档） \\| |
| 51 | `doc-addendum2.md:10` | 已落仓（旧措辞） | 已提交 :629（同表行） | \\| qwen3-0.6b \\| safetensors / GGUF \\| 权重有 → **实测**（f32） \\| 权重有 → **实测**（Q8_0 / BF16） \\| 无实现 \\| |
| 52 | `doc-addendum2.md:12` | 已落仓（旧措辞） | 已提交 :631（同表行） | \\| minicpm5-2b \\| GGUF \\| 实现有（candle-transformers 支持 minicpm5-1b/2b）⇒ **缺权重**（主机上只有 GGUF） \\| 权重有（F16 / Q8_0）→ **实测**：默认预算下**不可用**（估算 10.4–13.1 GB） |
| 53 | `doc-addendum2.md:14` | 已落仓（旧措辞） | 已提交 :633（1,863,300,417,477 B 精确值） | \\| unsloth/Qwen3.8-Flash-Next-GGUF \\| GGUF \\| — \\| 实现有、**权重装不下**（最小档 UD-IQ1_S 三片 66,375,142,785 B ≈ 66.4 GB；全仓 77 个文件 1.86 TB） \\| — \\| |
| 54 | `doc-addendum2.md:26` | 已落仓（旧措辞） | 已提交 :645（⑤行） | \\| ⑤ **单列：llama.cpp 腿 ＝「有实现、无渠道档位」** \\| neuron 侧 feature ＋ 运行时 ＋ **真机产物** ＋ **真机读数**全都有，但**产品渠道 mobile-android 从来没带过这一档** ⇒ ⇒ 与 MNN 的「实现已接线、App 那一跳未 |
| 55 | `doc-addendum2.md:32` | 已落仓（旧措辞） | 已提交 :651（同句） | - 产品渠道 `mobile-android.neuron_features` 真带 candle ⇒ ⇒ 这是**出货能力**，其余两腿都还不是； |
| 56 | `doc-addendum2.md:33` | **真独有 → 已补台账** | ★ 真独有：区间 6.265–7.121／4.86–5.841 tok/s → 已补台账 | - Z Fold 5 / CPU / f32：qwen2.5-0.5b **6.265–7.121 tok/s**（两轮同批次）、qwen3-0.6b **4.86–5.841 tok/s**； |
| 57 | `doc-addendum2.md:39` | **真独有 → 已补台账** | ★ 真独有：区间口径派生倍数（≈4.0×／4.4–5.3×）→ 已补台账 | - 同一枚 **qwen2.5-0.5b**：llama.cpp ＋ Q4_K_M **28.281 tok/s** vs candle ＋ f32 **6.265–7.121 tok/s** ⇒ **约 4.0×**； |
| 58 | `doc-addendum2.md:40` | **真独有 → 已补台账** | ★ 真独有：同上 → 已补台账 | - 同一枚 **qwen3-0.6b**：llama.cpp ＋ Q8_0 **25.713 tok/s** vs candle ＋ f32 **4.86–5.841 tok/s** ⇒ **约 4.4–5.3×**； |
| 59 | `doc-addendum2.md:42` | 已落仓（旧措辞） | 已提交 :581／:663（BF16 慢 4.9×） | - ⚠️ **BF16 在 CPU 上慢 4.9×**（qwen3-0.6b：Q8_0 25.713 vs BF16 5.246）⇒ ⇒ 端侧别用 bf16 权重； |
| 60 | `doc-addendum2.md:46` | 已落仓（旧措辞） | 已提交 :667（❸标题） | **❸ MNN 腿 —— 唯一带 C++ 加速档的一档，但**上一轮实测三档都回落 CPU** |
| 61 | `doc-addendum2.md:56` | **真独有 → 已补台账** | ★ 真独有：10.002 tok/s（同 :35）→ 已补台账 | - 实验档（`NEURON_SCHEDULER_BUDGET_MB=13000`）把预算抬到 13 GB 后，**同一枚模型真跑起来了**（10.002 tok/s）⇒ ⇒ **病根是估算，不是这台机器**； |
| 62 | `doc-addendum2.md:64` | 已落仓（旧措辞） | 已提交 :686（llama.cpp 行） | \\| 端侧跑量化权重（省内存 ＋ 省流量） \\| **llama.cpp** \\| ⚠️ 要先把这一档**接进产品渠道**；⚠️ Vulkan 后端还得自己编 \\| |
| 63 | `ledger_draft_39FC.md:1` | 已落仓（旧措辞） | 已落仓 AGENTS.md:1032（commit 5a1f35cc，标题措辞不同，内容更全） | **Updated**: 2026-12-08 (㧼 **「真机 App 自己那一跳 + 手机上的 Qwen3-ASR 那条腿」** —— 这一刀把上一刀（㧺）记的 **P0 欠账**做掉：❶ **App 自己的那一跳**（Kotlin `AudioRecord` → Dart `pcmToWav` |
| 64 | `ledger_draft_39FC.md:3` | 已落仓（旧措辞） | 已落仓 AGENTS.md:1034（信封行，已落仓版更完整） | > 信封：epoch=2026-12-08 \\| authority=measured \\| scope=project \\| source=用户逐字（「重打并安装带 App 录音链路埋点及 llama.cpp 的 APK，补齐真机 App→端脑→neuron→上游逐字对照」）＋ **真机读数 |
| 65 | `ledger_draft_39FC.md:5` | 已落仓（旧措辞） | 已落仓 AGENTS.md:1036（①段，已落仓版已填真读数） | ① **✅ 这一刀落了什么** —— （**待填**） |
| 66 | `ledger_draft_39FC.md:7` | 已落仓（旧措辞） | 已落仓 AGENTS.md:1043（②段，已落仓版记十二处真缺陷） | ② **⚠️ 真撞** —— （**待填**） |
| 67 | `ledger_draft_39FC.md:9` | 已落仓（旧措辞） | 已落仓 AGENTS.md:1034（读数段，已落仓版已填） | ③ **⚠️ 读数与权威等级** —— （**待填**） |
| 68 | `ledger_draft_39FC.md:11` | 已落仓（旧措辞） | 已落仓 AGENTS.md:1058（④段，已落仓版已填） | ④ **⚠️ 仍然欠着的** —— （**待填**） |
| 69 | `ledger_draft_39FC.md:13` | 已落仓（旧措辞） | 已落仓 AGENTS.md:1031（圈码行；已落仓那条占 U+3A00） | ⑤ **⚠️ 圈码：本条占 U+39FC（㧼）** —— 官方口径（父仓 `scripts/check-ledger-codepoint-take.mjs --verify`，**落笔前**那一遍才作数，2026-12-08）⇒ ⇒ **U+39FC：字形命中 0 ／ 码位串命中 0 ⇒ CLEAN |

**合计**：逐字未命中 69 条 ＝ 真独有 10 条（已补进台账）＋ 旧措辞 59 条（**不补**）。

## 三、审计原结论的复核

| 审计所列 3 行 refsHit=0 | 本刀复核结论 | 证据 |
|---|---|---|
| 第五轮（2026-12-07 18:00–18:40） | **已落仓**（时间窗逐字不同） | `docs/superpowers/architecture/2026-12-07-neuron-backend-matrix-android-windows.md:517`（已提交＝17:57–18:45） |
| MNN ＝ 图＋分离权重 | **已落仓**（全角空格有无之差） | 同文件 `:623`（已提交＝「图 ＋ 分离权重」） |
| 真机 App 自己那一跳 + 手机上的 Qwen3-ASR 那条腿 | **已落仓**（更早草稿） | `AGENTS.md:1032`（commit `5a1f35cc`，已落仓版含十二处真缺陷与逐字对照读数） |

⇒ ⇒ 审计那 3 行**没有一行**是「全史未落仓」；而真正未落仓的独有内容**也不止那 3 行**（实为 5 组，见上表★行）。