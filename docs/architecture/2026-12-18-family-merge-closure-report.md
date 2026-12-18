# iBLOC 家族「分支合入 ＋ 已合分支退休」收口报告（2026-12-18）

> 事实口径：`authority=measured`（本轮全部读数来自本机实跑）｜`scope=project`｜`status=active`｜`supersedes=none`
> 执行目录：`C:\Projects\iBLOC\shadow`（用户项目目录本身，未新建隔离工作树，未动任何既有工作树）
> ⚠️ **本文件自己就是这一轮唯一的产物**：它写在仓里 ⇒ ⇒ 它会带两笔提交（第一笔＝本报告，第二笔＝读回补节）⇒ ⇒ **本文件写不进自己那一笔的 sha**（那是 git 对象哈希的自指）⇒ ⇒ 终态 sha 以 `git ls-remote origin refs/heads/master` 实读为准，见 ⑨。

## ① 结论（一句话）

**这一轮没有一条待合分支需要合入。** 逐条取证后，shadow 24 条未合分支、neuron 4 条、encephalon 1 条、synapse 1 条、mirage 0 条，全部落在「**内容已在默认分支**」或「**保全／实验／被更完整的做法取代**」两类 ⇒ ⇒ **零合并**；真正做成的是 **27 条已合本地分支的退休**（shadow 12／mirage 1／neuron 4／encephalon 8／synapse 2）＋ **五仓主检出脏项逐字节复核** ＋ **七道闸读数** ＋ **一笔推到远端的文档提交**。

四仓的默认分支这一轮**一个提交都没动**；shadow master 只多了**这一份报告**（两笔纯文档提交，EXIT=0 推上远端）⇒ ⇒ **没有一条产品代码因为这一轮而变**。

## ② 五仓终态

| 仓 | 默认分支 | 本地 HEAD | 远端 ls-remote | 三处一致 | 主检出脏项（操作前 → 操作后） |
| --- | --- | --- | --- | --- | --- |
| shadow | master | 见 ⑨（本报告两笔） | 同左 | ✅ | 4 项基线脏项 → **逐字节相同**（另见 ⑥ 的并发写入说明） |
| mirage | master | `1e4fd06ec860f3c1f96497c91a421cf4868e0324` | 同左 | ✅ | 2 项 → **2 项，sha256 全等** |
| neuron | main | `63a2553d9b2255b88e25e90b05dbe55286b11614` | 同左 | ✅ | 12 改 ＋ `.scratch/` ＋ tensa 文档（-uall 共 131 条）→ **sha256 全等** |
| encephalon | master | `471fb310379c9ec91fa3c2f1a65bf93d85b178ba` | 同左 | ✅ | 2 项 → **2 项，sha256 全等** |
| synapse | master | `7827cff2aba8c56919b2751ed5e414dc0f3c692d` | 同左 | ✅ | 1 项 → **1 项，sha256 全等** |

⇒ 「操作前后各取一次 `git status --porcelain -uall` ＋ 对每个脏文件取 sha256」已跑，两次快照逐字节 `diff` ＝ **空**（五仓全绿）。

⇒ neuron 那份 `docs/architecture/2026-12-18-tensa-vs-neuron-comparison.md` **仍在**：43,277 B，sha256 `723a6104…7f9`，U+FFFD ＝ **0**（未提交的那份交付物，一个字节没动）。

## ③ 逐分支结论

### 3.1 shadow（24 条未合分支 → 本轮退休 3 条，剩 21 条）

判据工具：`git cherry master <分支>`（补丁级：**`-` ＝ 逐字已在 master／`+` ＝ 不在**）＋ `git merge-base` ＋ 逐文件 blob 比对 ＋ `git grep` 在 master 树上找功能标记。

| 分支 | 与 master 的差异（一句话） | 独有提交 | 动作 | 证据 |
| --- | --- | --- | --- | --- |
| `backup/desktop-overlay-20261215-pre-rebase-a8a291ea` | 桌面浮层阴影/滚动条令牌化那一族的**改前快照** | 5 | **已退休本地分支**（`-D`） | cherry → 4 个 `-` ＋ 1 个 `+`（`7823a88e`＝方案文档＋台账 U+3BE8）；master 同一路径文档 319 行 vs 分支 310 行（**已演进版**）＋ `git grep U+3BE8 master` 命中台账；远端仍挂 `@e3528b7b` |
| `build/desktop-astryx-20261216` | 组件库统一到 astryx ＋ A2UI 内联报错那一刀 | 3 | **保留**（内容已在 master，但**被工作树占用**） | cherry → `0ca6d2a9`/`d3f6ee7b` 均 `-`；唯一 `+`＝台账 U+3BEA，master 已命中；占用方 `.worktrees/build-desktop-astryx-20261216` |
| `build/installers-20261215` | 脑侧 path 依赖指回脑仓主检出 | 1 | **保留**（同上） | cherry → `-`（补丁逐字已在 master）；占用方 `.worktrees/build-installers-20261215` |
| `build/mobile-test-20261212` | 两次 merge 提交，**零独有内容** | 2 | **保留**（同上） | `git diff master...B` **为空** ⇒ 分支树 ＝ 其 merge-base；占用方 `.worktrees/build-mobile-test-20261212` |
| `build/release-master-20261217` | VAD 权重随包走 | 1 | **保留**（同上） | master 已有 `.github/workflows/apk-vad.yml`／`scripts/check-apk-vad.mjs`／`scripts/lib/apk-vad.mjs`／`vad-silero` 条目；占用方 `.worktrees/build-release-master-20261217` |
| `feat-android-apk-20261216` | **只有台账两笔**（U+3C01／U+3C08） | 2 | **保留**（同上） | `git grep U+3C01`／`U+3C08` 在 master 台账命中；占用方 `.worktrees/feat-android-apk-20261216` |
| `feat/companion-audio-feed-20261217` | 陪伴模式麦克风 PCM 订阅归消费者 ＋ 失聪探针 ＋ VAD 切片 | 1 | **保留**（同上） | master `companion_loop_provider.dart` 有 `attachAudioFeed`(:166)／`chunksSeen`(:195)／`audioStalled`(:199)／`companionModeAudioStalled`(:300)；**四个判据文件与分支同 blob**（companion_audio_feed_test／companion_loop_test／companion_vad_slice_test／companion_mode_test）；占用方 `.worktrees/companion-audio-feed-20261217` |
| `feat/menu-surface-shadow-20261217` | 右键菜单＋子菜单浮出层走浮层档（用 `shadow-menu-surface` 类名） | 1 | **保留（已被 master 上更完整的做法取代，合进去是退步）** | master `menus.css` **一条规则兜住四面**：`.menu-surface, [popover] > [role='menu'] { box-shadow: var(--shadow-overlay) !important }`；`context-menu.tsx:112`／`dropdown-menu.tsx:121` 都挂 `menu-surface`；⚠️ master 台账明写 `shadow-menu-surface` 会被 twMerge 当成 `shadow-{值}` 与 `shadow-overlay` **互斥丢掉** ⇒ ⇒ 合这条＝把一个**已知会坏**的名字搬回去 |
| `feat/mobile-openui-20261210` | 移动端 OpenUI Lang 的 **WebView 装载**那一版 | 1 | **保留（已被 master 的原生实现＋对拍路线取代）** | master 移动端是 `lib/services/openui/{openui_catalog.g.dart, openui_program.dart, openui_protocol.dart, openui_speech.dart, openui_surface.dart, openui_widgets.dart}` ＋ `openUiMode` 已接进 `chat_provider.dart:360` ＋ 四道对拍闸（catalog／lang-rules／port-parity／prompt-parity）＋ `openui-port-parity.yml`；分支那套 `assets/openui/*`＋`web/openui_lang/*`（官方 react-lang 打包）在 master **零命中** |
| `keep/pre-ledger-renumber-20261213` | 三道闸的修法＋台账换号 U+3B58 | 3 | **已退休本地分支**（`-D`） | cherry → 2 个 `-` ＋ 1 个 `+`（`bfe86665`＝换号）；`git grep U+3B58 master` 命中 AGENTS.md×2；远端仍挂 `@bfe86665` |
| `keep/wip-shadow-main-20261212` | 2026-12-12 主检出 224 项在飞改动的快照 | 1 | **保留**（保全快照） | cherry → `+`；238 个文件与 master 全部不同 ⇒ 快照仍有独立价值 |
| `keep/wip-shadow-main-20261213` | 移动端 KWS 模型包（2 个资源文件） | 1 | **保留**（保全快照） | 那两个文件在 master **不存在** ⇒ 内容不在 master |
| `tmp/land-companion-video-20261218` | 陪伴模式「打开视频」三断点修复的**合线提交**（本身是一笔 merge 提交） | 1 | **保留**（内容已在 master，但被工作树占用） | `git cherry` **空**（merge 提交不计补丁）⇒ 零独有非 merge 提交；该修复已由 `land/rework-companion-video-20261218`(`84937f62`) 进 master（已是 master 祖先）；占用方 `C:/Projects/iBLOC/.local/merge-exec-20261218/wt-ff-companion` |
| `wip/bench-rust-data-20261213` | `scripts/neuron-channels.json` 一条 why 更新 | 1 | **保留**（保全类，约定明示不并） | cherry → `+`；单文件与 master 不同 ⇒ 内容不在 master |
| `wip/inflight-20261217-camera-startup` | 相机/启动屏在飞面暂存 | 1 | **保留**（在飞面） | cherry → `+` |
| `wip/inflight-20261217-vrm-merge` | VRM 合线前的在飞面暂存 | 2 | **保留**（在飞面） | cherry → `+`（`93bafcdb`） |
| `wip/inflight-20261218-natural-motion` | 自然动作合线前的在飞面暂存 | 1 | **保留**（在飞面） | cherry → `+`；新增 `WIP_MSG.txt`、`zz_golden_probe_test.dart` 两文件 master 无 |
| `wip/inflight-20261218-pet-merge` | 桌宠合线前的在飞面暂存 | 1 | **保留**（在飞面） | cherry → `+` |
| `wip/inflight-20261218-probe-path` | probe path 那一刀之前的在飞面快照 | 1 | **保留**（在飞面） | cherry → `+` |
| `wip/inflight-20261218-probe-script` | probe 脚本默认值那一刀之前的在飞面快照 | 1 | **保留**（在飞面；**且绝不可合**） | ⚠️ 这一支里**含主检出三个脏文件的快照**（`.scratch_probe.txt`／`WIP_MSG.txt`／`abi_min_host.obj`）⇒ ⇒ 合它＝覆盖用户的在飞面 |
| `wip/inflight-legacy-residue-merge-20261217` | 残留清理合线前的在飞面暂存 | 1 | **保留**（在飞面） | cherry → `+` |
| `wip/inflight-preserve-20261218-c9acee3a` | 「客户端只消费 neuron 模型面」那一刀合并前的保全 | 1 | **保留**（在飞面） | cherry → `+` |
| `wip/ledger-drafts-scratch-20261213` | 台账草稿对照的中间材料（10 个 .scratch 文件） | 1 | **保留**（保全类，约定明示不并） | 那 10 个文件 master **全部没有** |
| `wip/mobile-brain-transport-20261216` | 移动端拉模型列表的传输层收口 | 1 | **已退休本地分支**（`-D`） | cherry → `-`（补丁逐字已在 master）＋ `brain_transport.dart` 两边**同 blob**；远端仍挂 `@5560e54b` |

### 3.2 neuron（4 条未合分支）

| 分支 | 与 main 的差异 | 独有提交 | 动作 | 证据 |
| --- | --- | --- | --- | --- |
| `feat/skeleton-20261211` | 骨骼提取（DWPose 全身 ONNX ＋ ort）：3 份设计稿 ＋ 1 份实现 | 4 | **保留（合入被两件事同时挡住，本轮不合）** | ❶ `git merge-tree --write-tree main B` → **EXIT=1，两处真冲突**：`src/lib.rs`、`docs/.vitepress/config.ts`；❷ 合线必然要改 `src/server/state.rs`＝**主检出的在飞脏项**（12 个脏文件之一）⇒ ⇒ 合线就会改用户的在飞面 ⇒ ⇒ 硬约束不允许；❸ main 台账**没有**这条的核对条目 ⇒ ⇒ 无「已核对」证据可引；❹ 30 个文件在 main **没有** ⇒ ⇒ 内容确实不在 main。占用方 `.worktrees/feat-skeleton-20261211` |
| `keep/wip-neuron-main-20261212` | 2026-12-12 主检出 69 项在飞改动快照 | 1 | **保留** | cherry → `+`；34 个文件 main 没有 |
| `keep/wip-neuron-main-20261218` | 2026-12-18 主检出 12 个文件的在飞面快照 | 2 | **保留** | cherry → `+`；那 12 个文件**正是当前主检出的脏项** |
| `keep/wip-neuron-main-20261218-del` | 删除面合线前的同批快照 | 2 | **保留** | cherry → `+` |

### 3.3 encephalon（1 条）／synapse（1 条）／mirage（0 条）

| 仓 | 分支 | 与 master 的差异 | 独有提交 | 动作 | 证据 |
| --- | --- | --- | --- | --- | --- |
| encephalon | `keep/wip-encephalon-main-20261212` | 2026-12-12 主检出 21 项在飞改动快照 | 1 | **保留** | cherry → `+`；`src/lobe_model_slots.rs`、`tests/lobe_model_slots.rs` 在 master 没有 |
| synapse | `keep/wip-synapse-master-20261213` | 2026-12-13 主检出 6 项在飞改动快照 | 1 | **保留** | cherry → `+`；`crates/modalities/src/glob.rs`、`input_modalities.rs` 在 master 没有 |
| mirage | —— | **0 条未合分支**（本地两条分支都是 master 祖先） | —— | 无需动作 | `git for-each-ref` 全表逐条 `merge-base --is-ancestor` ＝ 全真 |

## ④ 这一轮退休的 27 条本地分支（已合入默认分支的）

判定两档：**A ＝ tip 是默认分支的祖先**（`git branch -d` 干净删）；**B ＝ tip 不是祖先，但内容已逐字／逐补丁在默认分支里**（`git branch -D`，附证据）。

| 仓 | 分支 | tip | 档 | 依据 |
| --- | --- | --- | --- | --- |
| shadow | `feat/auto-20261218-15978e01` | `140257cc` | A | 祖先 |
| shadow | `feat/auto-20261218-4878cca0` | `768b07a1` | A | 祖先 |
| shadow | `feat/auto-20261218-c9acee3a` | `f56e93c0` | A | 祖先 |
| shadow | `feat/desktop-model-split-20261218` | `68512c81` | A | 祖先 |
| shadow | `feat/openui-lang-20261217` | `a6d7a025` | A | 祖先 |
| shadow | `land/companion-video-20261218` | `0d62cbb6` | A | 祖先 |
| shadow | `land/rework-companion-video-20261218` | `84937f62` | A | 祖先 |
| shadow | `merge/companion-video-20261218` | `020cc318` | A | 祖先 |
| shadow | `wip/inflight-preserve-20261218-masteralign` | `7bf3ced9` | A | 祖先（41 条在飞改动的保全支，已并进 master） |
| shadow | `backup/desktop-overlay-20261215-pre-rebase-a8a291ea` | `e3528b7b` | B | cherry 4/5 `-` ＋ 文档与台账已在 master；远端仍挂同 tip |
| shadow | `keep/pre-ledger-renumber-20261213` | `bfe86665` | B | cherry 2/3 `-` ＋ U+3B58 已在 master 台账；远端仍挂同 tip |
| shadow | `wip/mobile-brain-transport-20261216` | `5560e54b` | B | cherry `-` ＋ `brain_transport.dart` 同 blob；远端仍挂同 tip |
| mirage | `feat/auto-20261218-24c23cff` | `f5db3355` | A | 祖先 |
| neuron | `feat/endbrain-residue-20261216` | `9971f861` | A | 祖先 |
| neuron | `feat/llamacpp-wevisone-compare-20261213` | `31129536` | A | 祖先 |
| neuron | `feat/model-delete-20261218` | `300c7192` | A | 祖先（保全名 `keep/wip-neuron-model-delete-20261218` 仍在远端） |
| neuron | `feat/ort-statusptr-fix-20261214` | `71b39797` | A | 祖先 |
| encephalon | `feat/android-tls-rustls-20261215` | `0ac8bd2a` | A | 祖先 |
| encephalon | `feat/android-tls-throat-20261217` | `9ec2ac06` | A | 祖先 |
| encephalon | `feat/crlf-robustness-20261214` | `328f96a8` | A | 祖先 |
| encephalon | `feat/endbrain-residue-20261216` | `43e749e1` | A | 祖先 |
| encephalon | `feat/lan-shared-face-20261213` | `b1a52a7a` | A | 祖先 |
| encephalon | `feat/lan-shared-inference-20261214` | `5ac38155` | A | 祖先 |
| encephalon | `feat/provider-preview-same-client-20261217` | `f56637f5` | A | 祖先 |
| encephalon | `feat/r6-endbrain-doc-20261217` | `1bf2beed` | A | 祖先 |
| synapse | `feat/endbrain-residue-20261216` | `5abc7ba9` | A | 祖先 |
| synapse | `feat/reqwest-0.12-android-tls-20261217` | `9c7857ce` | A | 祖先 |

⇒ **B 档三条的 tip 全都还挂在远端**（`git ls-remote --heads origin` 实读：`e3528b7b`／`bfe86665`／`5560e54b`）⇒ ⇒ 本地删除**零数据风险**，远端分支一条未删。

## ⑤ 真撞（这一刀撞到了什么）

❶ **「未合分支 26 条」这个数是活的** —— 逐条实读后，shadow 实际未合 **24 条**（基线里的 `build/release-master-20261218` 已成 master 祖先 ⇒ 移出未合清单）⇒ ⇒ 计数必须以实读为准，不以清单为准。

❷ **「分支没并」≠「内容不在 master」** —— 本轮 9 条分支 `git merge-base --is-ancestor` 判**不是**祖先（合并会真的产生新提交），但 `git cherry` 判**补丁逐字已在 master** ⇒ ⇒ 只看祖先关系会误判成「待合」，合并下去只会产生一个空合并提交。

❸ **内容判定要落到「产物在不在 master」，不能落到「提交在不在 master」** —— 例如 `feat/companion-audio-feed-20261217`：master 的 `companion_loop_provider.dart` 里有 `attachAudioFeed`／`chunksSeen`／`audioStalled`／`companionModeAudioStalled`，而且**四个判据文件与分支同 blob** ⇒ ⇒ 功能已在 master，只是提交历史换了一条路走。

❹ **判据可以是「已被自己否掉的方案」** —— `feat/menu-surface-shadow-20261217` 那一刀的台账明写 `shadow-menu-surface` 会被 twMerge 与 `shadow-overlay` **互斥丢掉**；master 后来的做法把类名全改成 `menu-*` 并用**一条**规则兜住四面 ⇒ ⇒ 这条分支不是「待合」，是「**合进去是退步**」。

❺ **冲突不是唯一障碍，脏项重叠也是** —— neuron `feat/skeleton-20261211`：`git merge-tree` 报两处真冲突（`src/lib.rs`／`docs/.vitepress/config.ts`），**而且**合线要改 `src/server/state.rs`＝主检出的在飞脏项 ⇒ ⇒ 即便把冲突解漂亮，也必然改用户的在飞面 ⇒ ⇒ 本轮不合，并把精确重试步骤写进 ⑦。

❻ **有一支是绝对不能合的** —— `wip/inflight-20261218-probe-script` 里**含主检出三个脏文件的快照**（`.scratch_probe.txt`／`WIP_MSG.txt`／`abi_min_host.obj`）⇒ ⇒ 合它＝把用户的在飞面从工作树里挤掉。

❼ **工作树占用是退休的真实阻塞点** —— `git branch -d` 对「被工作树检出」的分支直接拒绝 ⇒ ⇒ 本轮另有 **27 条已合分支**（shadow 21／neuron 2／encephalon 3／mirage 1）**退休不了**，等清理刀把工作树收掉后一条命令即可（见 ⑦）。

❽ **远端分支一条没删** —— 用户定的是「删**本地**已合分支」；远端那 40+ 条分支（含 backup／keep／wip 保全名）**原样留着** ⇒ ⇒ 保全快照在远端仍可取回。

❾ **「脏项零变化」这一格要分清「谁写的」** —— 本轮测量窗口（退休前 → 退休后）五仓快照逐字节相同；**测量窗口之后**，并行会话在 shadow 主检出**新建并持续写**了一份 `docs/superpowers/architecture/2026-12-18-companion-vision-chain-audit.md`（首次见于 23:24，mtime 23:33:16，sha256 在两次读数间从 `65d09648…` 变成 `130de3c6…`）⇒ ⇒ 那**不是本轮的产物**，本轮一个字节没碰它 ⇒ ⇒ 基线那 4 项脏项的 sha256 **至今逐字未变**。

## ⑥ 读数与权威等级

❶ **脏项级（过程级）✔** —— 五仓 `git status --porcelain -uall` 前后各取一次 ＋ 每个脏文件 sha256 ⇒ ⇒ **五仓全部逐字节相同**（`diff` 空）⇒ ⇒ 用户的在飞面一个字节没动（并发写入那一项见 ⑤❾）。

❷ **远端级 ✔** —— 代理实测：`127.0.0.1:7897` **在监听**（`Test-NetConnection` ＝ True）＋ `~/.gitconfig` 那条 `proxy = http://127.0.0.1:7897` **原样保留**（未改）。五仓 `git ls-remote origin refs/heads/<默认分支>` 实读 ＝ 本地 HEAD ＝ `refs/remotes/origin/<默认分支>` ⇒ ⇒ **三处逐字相同**。shadow 这一轮推了**两笔纯文档提交**（第一笔 `90a87233..540fa730` ＝ EXIT=0；第二笔＝读回补节），**推的都是 master**，**远端分支一条没删**。

❸ **闸级（主机级）✔/⚠** ——
· `node scripts/check-desktop-overlay-surface.mjs` ⇒ ⇒ **EXIT=0**（12 族判据全过；变异 **33/33** 被抓住；扫描面 463 个文件）｜`--self-test` ⇒ ⇒ **EXIT=0（34/34）**
· `node scripts/check-ledger-codepoints.mjs` ⇒ ⇒ **EXIT=0**（工作树/索引/提交树三面各 1180 条条目；48 条既存撞号 ＋ 234 处歧义引用 ＝ 基线豁免的 R1 那笔债）
· `node scripts/check-ledger-readability.mjs` ⇒ ⇒ **EXIT=0**（三面各 6/6）
· `node scripts/check-i18n-key-completeness.mjs` ⇒ ⇒ **EXIT=0**（被引用键 1355/1355 双语齐全，问题 0 条）
· `node scripts/check-replacement-chars.mjs` ⇒ ⇒ **EXIT=1 ＝ 3 处存量债**（`AGENTS.md`×2 ＋ `shadow-desktop/src-tauri/src/lan_shared/client.rs`×1）⇒ ⇒ **本轮零新增**（本报告文件 U+FFFD ＝ 0）
· `node scripts/check-legacy-residue.mjs`（shadow 统一入口）⇒ ⇒ **EXIT=1**：自家扫描面「残留 3 处 ＋ 顶层对账 11 处缺口」⇒ ⇒ **存量债，本轮零新增**（本轮未改任何产品文件）；家族汇总那行仍打「✓ 全绿（扫了 18 个仓 / 2296 个文件）」
· `node scripts/check-legacy-residue.mjs`（脑仓）⇒ ⇒ **EXIT=0，残留 0 处**（扫了 399 个文件）
· ⚠️ `node scripts/check-gate-discipline.mjs` ⇒ ⇒ **未跑出结论**：100 s、115 s、后台约 15 分钟三次均未结束，退出码 124 ＝ **超时而非判红** ⇒ ⇒ **这一格未知，不假绿**
· ⚠️ 提交前闸（仓内自带，`git commit` 时自动跑）⇒ ⇒ **放行**（「这一笔没动台账 ⇒ ⇒ 不判条目数」＋「台账没有少任何身份 ⇒ ⇒ 放行」）

❹ **闸批读数（没跑的，明确列出）** —— `check-architecture-claims.mjs`（本仓 master **没有这个脚本**）｜除上面这七道＋仓内提交前闸之外的**全量 136 道闸**未跑｜真 CI 未跑。

## ⑦ 仍然欠着的

❶ **27 条已合分支退休不了** —— 被工作树检出（`git branch -d` 拒绝）。清理刀把工作树收掉后，一条命令收尾：
```
git branch -d <分支名>   # 逐条；或 git for-each-ref --format='%(refname:short)' refs/heads | xargs -n1 git branch -d
```
清单：shadow 21 条（`build/release-master-20261218`、`feat/auto-20261214-95b9d4b1`、`feat/auto-20261215-12db82b8`、`feat/auto-20261215-c22b6927`、`feat/auto-20261216-785ee37b`、`feat/auto-20261217-43208410`、`feat/auto-20261218-3184231d`、`feat/auto-20261218-3a7a7920`、`feat/auto-20261218-430f53cb`、`feat/build-desktop-nsis-20261214`、`feat/camera-fullbleed-20261217`、`feat/companion-survey-20261218`、`feat/endbrain-family-residue-20261216`、`feat/fix-api-contract-live-20261214`、`feat/fix-nsis-packaging-master-20261214`、`feat/image-context-20261217`、`feat/mobile-brain-transport-20261216`、`fix/menu-width-20261217`、`fix/mirage-probe-canonical-paths-20261218`、`merge/menu-redesign-20261217`、`merge/natural-motion-20261218`）｜neuron 2 条（`feat/lowvram-h3-design-20261214`、`feat/wevisone-vl-smoke-20261213`）｜encephalon 3 条（`feat/image-context-20261217`、`feat/visual-pull-20261217`、`fix/brain-status-neuron-key-20261218`）｜mirage 1 条（`feat/auto-20261218-08736321`）。

❷ **另有 9 条「内容已在 master」的未合分支同样被工作树占着**（`build/desktop-astryx-20261216`、`build/installers-20261215`、`build/mobile-test-20261212`、`build/release-master-20261217`、`feat-android-apk-20261216`、`feat/companion-audio-feed-20261217`、`tmp/land-companion-video-20261218`、以及 `feat/menu-surface-shadow-20261217`／`feat/mobile-openui-20261210` 两条**被取代**的）⇒ ⇒ 工作树一收，它们就能退（被取代那两条请**不要**合）。

❸ **neuron `feat/skeleton-20261211` 的精确重试步骤** ——
1. 先把主检出的 12 个在飞文件（`src/accel.rs`／`src/accel_tests.rs`／`src/llm/mod.rs`／`src/llm/registry.rs`／`src/models/catalog.rs`／`src/models/handlers.rs`／`src/models/resumable.rs`／`src/scheduler/mem_probe.rs`／`src/scheduler/mod.rs`／`src/scheduler/profile.rs`／`src/server/dispatch.rs`／`src/server/state.rs`）由其主人提交或落保全支 ⇒ ⇒ 腾出 `src/server/state.rs`
2. 另开隔离工作树：`git worktree add C:/Projects/iBLOC/neuron/.worktrees/merge-skeleton-20261218 main`
3. 在那棵树上 `git merge --no-ff feat/skeleton-20261211` ⇒ ⇒ 两处冲突（`src/lib.rs`：master 侧模块声明 vs 分支侧新增 `pose` 模块；`docs/.vitepress/config.ts`：master 侧侧边栏 vs 分支侧骨骼页）按「master 侧口径优先、保全分支增量」解
4. 跑 `cargo check --offline --lib` ＋ `cargo test --offline --test pose_skeleton_v1`
5. 过了再回主检出合线

❹ **本轮没有跑真 CI**（脑仓 CI 要跨仓 token ＋ ubuntu ＋ nvcc，本机跑不了）⇒ ⇒ 「CI 绿」那一格是空的。

❺ **`check-gate-discipline.mjs` 那一格未知**（三次均超时中止）⇒ ⇒ 需要在有 300 s 以上的窗口里单跑一遍并把退出码与违规条数写回来。

❻ **远端那 40+ 条分支一条没删**（按约定）⇒ ⇒ 远端分支面仍与本地退休面不一致，那是**刻意的**。

❼ **本轮没写 AGENTS.md 台账条目** ⇒ ⇒ 台账的圈码纪律（`check-ledger-codepoint-take.mjs`）**一个字没碰**，也**没有新占任何码位**；若要把这一刀记进台账，需按取号纪律另开一笔。

## ⑧ 取证命令（可复跑）

```bash
# 分支全表 ＋ 祖先关系 ＋ 补丁级内容判定
for b in $(git for-each-ref --format="%(refname:short)" refs/heads); do
  git merge-base --is-ancestor "$b" master && echo "$b ANCESTOR" || echo "$b NOT_ANCESTOR"
  git cherry master "$b"        # '-' ＝ 补丁逐字已在 master；'+' ＝ 不在
done

# 脏项前后快照 ＋ 逐文件 sha256
git status --porcelain -uall | while IFS= read -r l; do sha256sum "${l:3}"; done

# 远端三处比对
git rev-parse master; git rev-parse refs/remotes/origin/master; git ls-remote origin refs/heads/master

# 合并冲突干跑（不碰工作树）
git merge-tree --write-tree --name-only main feat/skeleton-20261211
```

## ⑨ 终态补节（本文件写完之后的读回）

· shadow 本地分支数 **55 → 43**；未合分支 **24 → 21**（退休 3 条：`backup/desktop-overlay-20261215-pre-rebase-a8a291ea`／`keep/pre-ledger-renumber-20261213`／`wip/mobile-brain-transport-20261216`）｜mirage **3 → 2**｜neuron **11 → 7**｜encephalon **13 → 5**｜synapse **4 → 2**
· shadow master 新增**两笔纯文档提交**（本报告 ＋ 本补节）⇒ ⇒ **没有一条产品代码因这一轮而变**
· 终态 sha：`git ls-remote origin refs/heads/master` 实读 ＝ 本地 HEAD ＝ `refs/remotes/origin/master`（**三处逐字相同**）⇒ ⇒ 报告自身那一笔的 sha **以实读为准**（sha 写不进自己那一笔里）
· 远端分支：**一条未删**；远端默认分支：**快进**（无 force push、无 rebase、无改写历史）
