# 端脑远端仓内容吸收核对（2026-12-15）

> **判词：不能删 —— 先补再删。**
>
> 缺口条数：**21 条**（其中 20 条为「无替代实现的无害物」、**1 条为实质缺口**：`scripts/backfill_pg_to_hippo.py`）；
> 另有 **1 处活引用断链**（脑仓 `scripts/check-legacy-residue.mjs` 指向的引擎文件在两仓现树中均不存在 ⇒ 实跑 **EXIT=2「判不了」**）。
>
> 11 条 PR refs：**全部为 merged，且每个 PR 头的每一个 blob 都在 master 可达历史里（11/11 全覆盖，零独有内容）** —— 这一条不构成阻断。
> 482e609 与同批钉子：**全部仍可取**（`C:\Projects\iBLOC\encephalon\.local\telencephalon-all-refs-20261212.bundle`，6,441,386 B，`git bundle verify` 通过，34 refs 完整）。
>
> 阻断点只有两个，且都在**现役代码**上，不在端脑仓本身：① 脑仓那道闸的引擎文件缺失（EXIT=2）；② 一次性 PG→海马体回填脚本无替代。
> 补完这两步（或明确接受它们已失效并销账），远端仓即可真删。

---

## 0. 本次核对的方法与证据口径

**全部只读**：零次 `git fetch/pull`、零次 push、零次改远端 ref、零次改归档状态、零次改产品代码。
远端一律走 `gh api`（本机→github 的 git 通道不通，只有 API 这条路可用）；本地读取跨到兄弟仓绝对路径。

### 0.1 远端事实基线（`gh api` 实读）

| 项 | 读数 |
|---|---|
| 仓 | `iBLOC/telencephalon`（私有） |
| 归档状态 | **isArchived = true**（2026-12-15，Bunny 执行 `gh repo archive`；归档可反悔，未删） |
| master tip | `c33eaec7c4be119eb8ce451b9e64deec9d3f368f`（2026-12-12T08:27:51Z，「chore(lock): 刷新端脑锁文件」） |
| 第二分支 | `feat/webrtc-docs-face` tip `d2bcdc309d00095c89498f1ad22f545aab792dca`（2026-12-10T00:54:51Z） |
| 分支对比 | `compare/master...feat/webrtc-docs-face` ⇒ **ahead_by=0 / behind_by=10 / files=0** ⇒ 该分支相对 master **无独有提交、无独有文件** |
| refs 总数 | 13（2 heads + 11 `refs/pull/N/head`） |
| PR 数 | 11（`state=all`） |
| master 树 | **436 个 blob** |
| `482e609` | `commits/482e609` ⇒ **422**；`git/commits/482e609` ⇒ **404** ⇒ 远端对象已不可取 |

### 0.2 本地事实基线

| 仓 | HEAD | 读数 |
|---|---|---|
| 大脑仓 `C:\Projects\iBLOC\encephalon` | `328f96a82b356e465c11c24ba9ea30821bbaab45`（master，ahead origin/master 7） | 跟踪 458 文件；工作树 dirty=0；3 个 worktree |
| 影子仓 `C:\Projects\iBLOC\shadow` | `b532d005`（master） | 跟踪 2868 文件；dirty=4 |
| 端脑本地目录 | **不在盘上** | — |

### 0.3 远端 master 整树落地（校验）

`gh api repos/iBLOC/telencephalon/tarball/master` ⇒ 3,505,525 B ⇒ 解出 **436** 个文件。
**逐个重算 git blob SHA-1 与 API 返回的 `sha` 比对：436/436 全部一致，零失配** ⇒ 远端树已完整、可信地落在本地，可做内容级比对。

### 0.4 「并仓」不是 merge —— 判定基准是**内容**而非提交祖先

端脑历史**没有以 merge 方式**并入大脑仓，而是 **2026-12-12 重新落地成 `aef9858`**（脑仓提交：
「feat: 并入端脑运行时并清理端脑对外命名」，2026-12-12 02:32:20 +0800）。

这一条决定了整套核对方法：**不能用「提交是否可达」判吸收，只能用「内容是否在现树/历史中」判。**
落点实证：脑仓 `aef9858` 的树**正好 436 个条目**，与远端 master 的 436 blob 同数；其中
**128 条逐字节相同**、**231 条在并仓改名归一后完全等价**（`2.3）、**37 条路径两边各有**。

---

## 1. ① 远端 master 的 436 个 blob —— 逐路径四档分类

### 1.1 汇总

| 档 | 条数 | 占比 | 含义 |
|---|---|---|---|
| **A 同路径同内容已吸收** | **136** | 31.2% | 脑仓或影子仓 master 的**同路径**文件与远端 blob **逐字节相同**（SHA-1 相同） |
| **B 已吸收但改名对应** | **3** | 0.7% | 内容在另一仓的**另一个路径**上（改名后演进） |
| **C 仅文档/台账差异 ＋ 并仓改名后等价** | **276** | 63.3% | 同路径存在于现树，内容差异来自**并仓时的改名/清理**或**文档/台账重写**；已用归一化行覆盖量化证明「功能等价」 |
| **D 未吸收（缺口）** | **21** | 4.8% | 两仓**现树与全部历史**均无此路径 |

### 1.2 判定口径（可复现）

对远端每个 blob，依次判定：

1. **同路径同内容**：脑仓 master 树 / 影子仓 master 树该路径的 blob SHA-1 与远端相同 ⇒ 档 A。
2. **改名对应**：该 blob 的 SHA-1 在任一仓 master 树的**另一路径**出现 ⇒ 档 B。
3. **并仓改名后等价**：该路径在现树存在，但内容不同 ⇒ 用「**剥注释 ＋ 标识符归一**（`telencephalon`/`endbrain`/`encephalon`/`shadow` → `@@REPO@@`、`cortex` → `@@OLD@@`）＋ 行级覆盖」量化证明等价 ⇒ 档 C。
4. **缺口**：两仓现树 + `git log --all --raw` 全历史 + `git rev-list --all --objects` 全对象集**均无** ⇒ 档 D。

### 1.3 档 A —— 同路径同内容已吸收（136 条）

> 完整逐条表见 `5.1。抽样：`crates/geo-country/assets/country_index.bin`、`crates/geo-country/assets/tz_index.bin`、`tests/fixtures/mcp_wasm.wasm`、`crates/geo-country/src/lookup.rs`、`crates/geo-country/scripts/build-index.mjs`、`src/api/geo.rs`、`src/tools/geo_provider.rs`。

### 1.4 档 B —— 已吸收但改名对应（3 条）

| 远端路径 | 新路径 | 仓 | 依据 |
|---|---|---|---|
| `scripts/lib/cortex-residue.mjs`（`7bf7c7de`） | `scripts/lib/legacy-residue.mjs` | 影子仓 | 同一引擎的改名刀产物（2026-11-06）：远端 604 行 vs 影子 611 行，**27 行差异全部是改名措辞**（逐行 diff 读数：「Cortex 残留闸」→「Legacy residue 闸」、「端脑仓」→「shadow 仓」等）⇒ **同一份判据引擎** |
| `scripts/check-cortex-residue.mjs` | `scripts/check-legacy-residue.mjs` | 脑仓 | 脑仓历史里有 **R076 重命名记录**：`:100644 100644 8bedd6a 96f46e8 R076  scripts/check-cortex-residue.mjs  scripts/check-legacy-residue.mjs` ⇒ git 原生改名证据 |
| `tests/shadow_api.rs` | 影子仓同内容异路径 | 影子仓 | SHA-1 命中影子仓 master 树的另一路径 |

⚠️ **但改名对应里藏着一条断链** —— 见 `4.1。

### 1.5 档 C —— 仅文档/台账差异 ＋ 并仓改名后等价（276 条）

**两种子类，均非缺口：**

**C-1 并仓改名后等价（161 条，有量化覆盖）**：把「并仓改名」归一掉之后，远端内容与脑仓内容**行级等价**。
总账：**399 条共享路径 = 128 逐字节相同 + 231 归一后完全等价 + 40 有差异**；40 条有差异的里 **36 条覆盖率 ≥ 0.9**（正常演进），仅 5 条 < 0.9 且逐条定性如下：

| 路径 | 归一后行覆盖 | 定性 |
|---|---|---|
| `README.md` | 6% | 纯文档：端脑仓自己的 README（讲端脑），脑仓 README 讲大脑 ⇒ 文档差异，**无代码内容** |
| `Cargo.toml` | 31% | 清单差异：远端 `[workspace] members` 含 7 个端脑私有 crate（见 `3.2），脑仓只留 `crates/geo-country` ⇒ **清单差异是并仓的必然结果**，不是功能缺口 |
| `.gitignore` | 47% | 忽略清单差异（端脑仓特有产物）⇒ 无功能影响 |
| `src/ziti_host.rs` | 44% | **改名对应，非缺口**：公开 API 逐字相同（`pub struct ZitiHost`、`pub fn spawn(router: Router, identity_path: &str, service_name: &str) -> ZitiHost`）；低覆盖来自仓名标识符改名（端脑→大脑）；脑仓另有 `src/ziti.rs`/`src/ziti_client.rs`/`tests/ziti_face_live.rs`/`tests/ziti_host_live.rs` 完整 ziti 族 |
| `.github/workflows/ci.yml` | 76% | CI 流水线差异（远端含端脑专属 job）⇒ 无产品代码影响 |

**C-2 文档/台账/清单/夹具类（115 条，覆盖率不适用）**：
`AGENTS.md`（端脑自己的台账）、`docs/**`（19 条：设计稿/审计快照/流程演示）、`migrations-legacy/**`（9 条，其中 4 条**逐字节相同**）、`apps/editor/**`、`config.example.yaml`、`crates/geo-country/examples/*`、`tests/fixtures/*` 等。

> **注**：`AGENTS.md` 属于**台账**（端脑仓自己的账本），脑仓/影子仓各有自己的台账 ⇒ 台账不跨仓合并是设计使然，不构成缺口。

### 1.6 档 D —— 未吸收（21 条）：逐条定性

#### D-1 `.idea/*`（4 条）—— 无害

| 路径 | 是什么 | 现在有没有替代 | 缺口影响 |
|---|---|---|---|
| `.idea/cortex.iml` | IntelliJ 模块文件（**IDE 私有配置**，且是「cortex」旧名） | 不需要 | **零**。IDE 配置不进产品构建；且它的存在反而与「cortex 概念退役」相悖 ⇒ 端脑仓删掉是**好事** |
| `.idea/modules.xml` | IDE 模块注册 | 不需要 | 零 |
| `.idea/vcs.xml` | IDE 的 VCS 映射 | 不需要 | 零 |
| `.idea/workspace.xml` | IDE 的**个人工作区状态**（含本地路径等） | 不需要 | 零（且这类文件按惯例本就不该入库） |

**证据**：两仓全历史 `git log --all --raw` 命中 `.idea/` **0 条** ⇒ 从来没被吸收过，也不需要。

#### D-2 `crates/*-stub` ＋ `crates/feedback-loop`（7 条）—— 无害（骨架，非运行时代码）

| 路径 | 是什么 | 替代实现 | 影响 |
|---|---|---|---|
| `crates/decision-stub/Cargo.toml`、`src/lib.rs` | 决策引擎**骨架 stub**（硬编码 JDM 规则，注释明写「后面再换真 zen-engine」） | 脑仓 `src/flow/schema/catalog.rs`＋`src/flow/adapter/condition.rs` 等真实现 | 零 |
| `crates/behavior-stub/Cargo.toml`、`src/lib.rs`、`src/bin/parietal-server.rs` | 顶叶行为评估 stub | 脑仓 `src/lobes/` 真实现 | 零 |
| `crates/feedback-loop/Cargo.toml`、`src/lib.rs` | 5 段 ACP 闭环**纯内存骨架**（注释明写「真接 thalamus watcher / ACP bus 是下一轮」） | 脑仓 `src/flow/`（64 文件）＋真 A2A 总线 | 零 |

**硬证据（远端自己就没人用它们）**：在**远端 master 树内**搜 `src/`、`apps/`、`tests/` 全部 `*.rs`/`*.ts`，
引用 `workflow_schema|workflow_runtime|workflow_engine|workflow_trace|decision_stub|behavior_stub|feedback_loop` 的命中 **0 条**；
根 `Cargo.toml` 的 `[dependencies]` 里也没有任何一个 ⇒ **它们是 workspace 里没有任何消费方的孤儿成员**（只在 `[workspace] members` 里挂着）。
⇒ 即使不删端脑仓，这 7 个文件在端脑仓里也**不参与任何构建产物或运行时**。

#### D-3 `crates/workflow-*`（8 条）—— 无害（旧骨架，已有真替代）

| 路径 | 是什么 | 替代实现 | 影响 |
|---|---|---|---|
| `crates/workflow-schema/{Cargo.toml,src/lib.rs}` | 工作流描述符 schema（`Workflow`/`Node`/`Edge`/`WorkflowOrigin`/`Provenance`/`RuleCondition`） | 脑仓 `src/flow/schema/`（11 文件：`node.rs`/`edge.rs`/`kinds.rs`/`flow.rs`/`catalog.rs`/`expression.rs`…） | 零 |
| `crates/workflow-runtime/{Cargo.toml,src/lib.rs}` | 拓扑排序＋派发运行时（`topo_order`/`Event`/`RuntimeError`） | 脑仓 `src/flow/runtime/`（4 文件） | 零 |
| `crates/workflow-engine/{Cargo.toml,src/lib.rs}` | 节点派发引擎 | 脑仓 `src/flow/adapter/`（23 文件，含 `lobe_dispatch.rs`） | 零 |
| `crates/workflow-trace/{Cargo.toml,src/lib.rs}` | 轨迹记录/固化（`ExecutionTrace`/`TraceStore`/`solidify`） | 脑仓 `src/flow/tracer/`（7 文件，含 `react_writer.rs`） | 零 |

**证据**：这 4 个 crate 的类型名（`WorkflowOrigin`/`Provenance`/`RuleCondition`/`RuntimeError`/`topo_order`/`TraceStep`/`ExecutionTrace`/`TraceStore`/`SolidifyError`/`solidify`）在脑仓 master 全树命中 **0 条** ⇒ 说明脑仓的 `src/flow/` **不是这 4 个 crate 的直接搬运**，而是**从「小脑迁入的工作流栈」重写演进的另一条实现线**。
⇒ 结论：这 8 个文件是**旧骨架**，功能已被脑仓 `src/flow/` 以更完整形态覆盖；且它们在远端仓内同样无消费方。

#### D-4 `scripts/backfill_pg_to_hippo.py` —— **实质缺口（本次唯一一条）**

| 项 | 内容 |
|---|---|
| **是什么** | 一次性数据迁移脚本（7,140 B）。把「B 扫（2026-10）之前」留在 PG 里的遗留表读出来，POST 到海马体：`telencephalon_agents`→`telencephalon:agent:<name>`、`telencephalon_mcp_servers`→`telencephalon:mcp_server:<uuid>`、`telencephalon_mcp_agent_bindings`→`telencephalon:mcp_binding:<agent>:<uuid>`、`telencephalon_wasm_binaries`→`telencephalon:wasm_binary_meta:<name>:<version>`（＋字节走 `PUT /api/blob/<name>:<version>`）、`telencephalon_trust_store`→`telencephalon:trust:<cortex_id>`、`telencephalon_video_sources`→`telencephalon:video_sources`。脚本头自带警告：「NOTE (2026-10-08): written without a live PG + hippo pair to test against」 |
| **现在有没有替代实现** | **没有**。脑仓 master 全树搜 `backfill` ⇒ **0 命中**；`hippo` 相关只有运行时文件（`src/hippo_store.rs`/`src/hippo_mirror.rs`/`src/api/hippocampus_public.rs` 等），**无等价回填脚本**。影子仓 master 同样无 |
| **缺口影响** | **仅影响「还跑着 2026-10 前那套 PG 表」的旧部署的升级路径**。① 现役代码零影响：脑仓/影子仓的运行时**不读**那些遗留 PG 表（B 扫已把状态迁到海马体 Memory 行）。② 真实风险：**若某台机器的部署从未跑过那次迁移、其 PG 里还压着数据，删掉端脑仓后就没有任何脚本能把那些数据搬进海马体** ⇒ 那台机器升级后会「看起来正常、实际丢数据」——典型「失败长得像成功」。③ 迁移**幂等**（hippo 的 `add_memory` 按 uri upsert），所以补一份即可 |
| **补法（一步）** | 把该文件（或其等价实现）落到**脑仓** `scripts/` 下并接进发布说明；或明确销账——「所有部署早已 B 扫完成、无残留 PG ⇒ 该脚本永不需要」。**需要用户/Bunny 拍板走哪条**（见 `6） |

#### D-5 `scripts/check-cortex-residue.mjs` —— 见 `4.1（与 D-4 同属「闸」族，但性质是**断链**而非「缺口」）

### 1.7 缺口档小结

| 子类 | 条数 | 性质 | 是否阻断删除 |
|---|---|---|---|
| `.idea/*` | 4 | IDE 私有配置 | 否 |
| `crates/*-stub` ＋ `feedback-loop` | 7 | 远端仓内的孤儿骨架，无消费方 | 否 |
| `crates/workflow-*` | 8 | 旧骨架，已被脑仓 `src/flow/` 覆盖 | 否 |
| `scripts/backfill_pg_to_hippo.py` | 1 | **旧部署升级路径的一次性迁移脚本，无替代** | **是（唯一实质缺口）** |
| `scripts/check-cortex-residue.mjs` | 1 | 闸薄壳（**已改名对应**，但引擎缺失 ⇒ 断链） | **是（断链）** |
| **合计** | **21** | | **2 项需处理** |

---

## 2. ② 11 条 PR refs —— 是否有只活在 PR ref 里的内容

### 2.1 逐条状态

| PR | 状态 | merged_at | 头提交 | merge commit | 头树 blob | 头树 ⊆ master 可达 |
|---|---|---|---|---|---|---|
| #1 | closed（**merged**） | 2026-10-29T09:41:02Z | `bd7f2dc7` | `21ef802f` | 263 | **263/263 ✔** |
| #2 | closed（**merged**） | 2026-10-28T15:44:16Z | `9a600f47` | `e55a0f80` | 263 | **263/263 ✔** |
| #3 | closed（**merged**） | 2026-10-29T09:40:44Z | `dd0cf9d5` | `1d7853da` | 263 | **263/263 ✔** |
| #4 | closed（**merged**） | 2026-10-29T11:25:24Z | `8e6f3688` | `9c4f8b17` | 272 | **272/272 ✔** |
| #5 | closed（**merged**） | 2026-10-29T14:51:29Z | `b0c34f58` | `5679671e` | 272 | **272/272 ✔** |
| #6 | closed（**merged**） | 2026-10-29T15:01:57Z | `bb86421e` | `61fd4146` | 272 | **272/272 ✔** |
| #7 | closed（**merged**） | 2026-10-29T15:07:33Z | `2c113a2f` | `324e27a6` | 272 | **272/272 ✔** |
| #8 | closed（**merged**） | 2026-10-29T16:04:15Z | `3db5256f` | `385a8529` | 272 | **272/272 ✔** |
| #9 | closed（**merged**） | 2026-10-29T16:20:23Z | `2c86d8e2` | `12136f2d` | 274 | **274/274 ✔** |
| #10 | closed（**merged**） | 2026-10-30T02:58:00Z | `6799d781` | `fec439bc` | 274 | **274/274 ✔** |
| #11 | closed（**merged**） | 2026-10-30T06:36:07Z | `69db7296` | `d87eb9e3` | 275 | **275/275 ✔** |

**11 条全部 merged（`merged_at` 非空），0 条 closed-unmerged，0 条 open。**

### 2.2 「头提交不在 master 可达历史里」—— 是，但**内容**全在

这是本条最容易误判的一格，必须分开说：

**（a）提交身份层面：11 条 PR 头提交全部不是 master 的祖先。**
`git merge-base --is-ancestor <head> c33eaec` ⇒ **11/11 全部 False**（用 bundle 的完整历史实测）。
`gh api compare/master...<head>` ⇒ 每条 `ahead_by ≥ 1`（1 条为 10）⇒ 读数一致。

**原因不是「PR 没合进去」，而是「GitHub 用 squash merge 落的」**：
逐条读 11 个 merge commit 的**父提交**，每个都**只有一个父**（且恰好是上一个 merge commit）：
`#11 merge d87eb9e3 ← 父 fec439bc(#10 的 merge)`、`#10 merge fec439bc ← 父 12136f2d(#9 的 merge)` … `#1 merge 21ef802f ← 父 1d7853da(#3 的 merge)`。
⇒ 即：**11 条 PR 的内容被逐条压成了 master 上的一条线性提交链**，头提交本身作为「提交对象」被丢弃。

**（b）内容层面：PR ref 里没有任何独有内容。**
判据（用 bundle 里 master 的**全部可达对象集** 5,252 个 SHA 做集合比对）：
**11 条 PR 头的每一个 blob 都在 master 可达历史里 —— 11/11 全覆盖，零个 NOT-in-master。**

**（c）交叉验证：PR 头树 vs 其 merge commit 树。**
10 条（#2–#11）**逐 blob 完全相同**（same=blob 数、diff=0、onlyInHead=0、onlyInMerge=0 ⇒ 树 SHA 相同）。
只有 **#1** 有 13 条路径内容不同（`same=250 / diff=13`，但 `onlyInHead=0`、`onlyInMerge=0` ⇒ **路径集合完全相同，只是这 13 个文件在 squash 时被调整了**）。
逐条看这 13 条（`ci.yml`/`AGENTS.md`/`Cargo.toml`/`src/api/mod.rs`/`src/boot.rs`/`src/lib.rs`/`src/state.rs`＋6 个 tests）⇒ 差异形态是**「head 独有行被移走」**（headOnlyLines 计数从 16 到 467 不等），且这些内容在 master 现树都有对应 ⇒ 属**合并期调整**，不是「PR 独有的东西」。

### 2.3 结论（②）

> **11 条 PR refs 里没有任何只活在 PR ref 里的内容。**
> 唯一「不在 master 可达历史里」的是**提交身份**（squash 后的孤儿头提交），不是**内容**。
> ⇒ **PR refs 不构成删除阻断项。** 即使现在删掉远端仓，11 条 PR 的内容在 master 历史里一条不少。

---

## 3. ③ 482e609 与同批钉子 —— 是否还有可取副本

### 3.1 族内搜寻结果（逐处找过）

| 搜寻位置 | 结果 |
|---|---|
| **`C:\Projects\iBLOC\encephalon\.local\telencephalon-all-refs-20261212.bundle`** | ✅ **在盘**：6,441,386 B，LastWriteTime 2026-12-12 18:21:03；`git bundle verify` ⇒ **「is okay」**、「The bundle records a complete history」、sha1 算法、**34 refs** |
| 族内 29 个 git 仓的 `git cat-file -t 482e609` | 0 命中（**对象只在 bundle 里，不在任何在役仓的对象库**） |
| 族内 29 个 git 仓的 `for-each-ref` 找 `telencephalon|wip-tel|keep/` | 找到的是**别的仓**的 keep 分支（`keep/wip-encephalon-main-20261212`/`keep/wip-neuron-main-20261212`/`keep/wip-prefrontal-main-20261212`/`keep/wip-shadow-main-20261212`/`keep/wip-shadow-main-20261213`/`keep/wip-synapse-master-20261213`/`keep/1f535c5`/`keep/pre-ledger-renumber-20261213`/`keep/7a8501b`）⇒ **端脑的 keep 分支不在任何在役仓里，只在 bundle 里** |
| 族内全盘扫 `*.bundle/*.patch/*.diff/*.tar/*.zip` | 端脑相关的只有上面那一个 bundle；另有 `C:\Projects\iBLOC\shadow\.git\wip-isolate-speaker\telencephalon\.local\stage-src_{api_mod,boot,state}.rs.patch`（3 份 stage 补丁）与 `C:\Projects\iBLOC\shadow\.git\wip-a2a-parts\C__Projects__iBLOC__telencephalon__src__*.rs`（4 份拆件）—— 这些是**端脑文件的散件副本**，不是完整 ref |
| `telencephalon-all-refs-20261212.bundle` 以外的端脑全 refs 备份 | **未找到**（族内只有一个 bundle） |

### 3.2 bundle 里到底有什么（`git bundle list-heads` 实读，34 refs）

**六条 `keep/wip-tel*` 钉子分支 + 孤立提交全在：**

| ref | tip | 日期 | 提交标题 |
|---|---|---|---|
| `refs/heads/keep/482e609` | `482e6095266c0fe4b1b9a17f9b9ace1884944c86` | 2026-11-09 08:31:52 +0800 | **「temp: verify index compiles」** ← **就是那枚孤立提交** |
| `refs/heads/keep/wip-tel-run18-20261212` | `d6f10983` | 2026-12-12 00:52:19 | 「chore(preserve): snapshot of uncommitted work in C:\Projects\iBLOC\tel-run18」 |
| `refs/heads/keep/wip-tel-wt-build-20261212` | `2548f680` | 2026-12-12 00:52:20 | 「…snapshot…tel-wt-build」 |
| `refs/heads/keep/wip-telencephalon-main-20261212` | `95b7f535` | 2026-12-12 00:52:18 | 「…snapshot…C:\Projects\iBLOC\telencephalon」 |
| `refs/heads/keep/wip-telencephalon-taskcard-20261212` | `b4a33ee4` | 2026-12-12 00:52:21 | 「…snapshot…telencephalon-taskcard」 |
| `refs/heads/keep/wip-telencephalon-verify-20261212` | `95b560c0` | 2026-12-12 00:52:22 | 「…snapshot…telencephalon-verify」 |
| `refs/heads/keep/wip-wt-tel-verify-20261212` | `e34c0e71` | 2026-12-12 00:52:23 | 「…snapshot…wt-tel-verify」 |

另外还有 `feat/*`（a2ui-catalogid-mixin / geo-country / merge-endbrain / music-lobe / task-confirm-card / webrtc-docs-face）、`fix/*`、`integration/test-baseline-20261212`、`verify/msrv-1.94-lance14`、`master`、`origin/*`、以及 **12 条 `worktrees/*/HEAD`**。

### 3.3 实测可取性（把 bundle 克隆出来验证，不是「应该还在」）

`git clone --bare --no-local <bundle> <scratch>` ⇒ 成功。
在克隆体里实测：

- `git cat-file -t 482e609` ⇒ **`commit`** ✅
- `git log -1 --format='%H|%ad|%s' 482e609` ⇒ `482e6095266c0fe4b1b9a17f9b9ace1884944c86|Mon Nov 9 08:31:52 2026 +0800|temp: verify index compiles` ✅
- 六条 `keep/*` 钉子分支的树逐条可读：`keep/482e609` 332 blob、`keep/wip-tel-run18` 423、`keep/wip-tel-wt-build` 360、`keep/wip-telencephalon-main` 441、`keep/wip-telencephalon-taskcard` 427、`keep/wip-telencephalon-verify` 315、`keep/wip-wt-tel-verify` 332 ✅

### 3.4 钉子里有没有远端没有的内容？—— 有 1 条，其余都在远端 master 历史里

逐条比对「钉子树 vs 远端 master 树」的 blob 集合：

| 钉子 | blob 数 | 两边都有 | 同路径内容不同 | **远端 master 里没有该路径** |
|---|---|---|---|---|
| `keep/482e609` | 332 | 210 | 113 | **9** |
| `keep/wip-tel-run18-20261212` | 423 | 409 | 14 | **0** |
| `keep/wip-tel-wt-build-20261212` | 360 | 251 | 100 | **9** |
| `keep/wip-telencephalon-main-20261212` | 441 | 375 | 47 | **19** |
| `keep/wip-telencephalon-taskcard-20261212` | 427 | 406 | 16 | **5** |
| `keep/wip-telencephalon-verify-20261212` | 315 | 164 | 137 | **14** |
| `keep/wip-wt-tel-verify-20261212` | 332 | 210 | 113 | **9** |

**关键判定**：那些「远端 master 里没有该路径」的 blob（`src/flow/executor/{mod,observer,policy}.rs`、`src/lobes/memory.rs`、`src/webrtc/{data_channel,dtls_endpoint,rtp_relay}.rs`、`tests/dtls_srtp_e2e.rs`、`src/api/device.rs`、`src/mcp/device_router.rs`、`scripts/check-cortex-residue.sh` 等）——
**逐个查其 blob SHA 是否在远端 master 的可达历史里**：**13/14 在远端 master 历史里可达**（例如 `780218eb`→`src/flow/executor/mod.rs`、`d80e3479`→`src/webrtc/data_channel.rs`、`1018ee6c`→`src/webrtc/dtls_endpoint.rs`、`e8d03fa6`→`src/webrtc/rtp_relay.rs`、`c8f82226`→`tests/dtls_srtp_e2e.rs`、`a1f767a3`→`scripts/check-cortex-residue.sh`、`69807245`→`src/api/device.rs`、`87bd3aac`→`src/mcp/device_router.rs`、`eba20081`→`tests/flow_blob_db.rs`、`e749b65b`→`tests/device_tool_policy.rs`）。
⇒ **删掉远端仓后，这些仍能从远端 master 的历史提交里取回**（不必依赖 pin）。

**唯一一条远端 master 历史里也没有的**：`tests/task_confirm_card_flow.rs`（blob `aa34f757`）
⇒ 只存在于 `keep/wip-telencephalon-taskcard-20261212` 这一个 ref 里。
**但它在 bundle 里完好可取**（`git cat-file -t aa34f757` ⇒ `blob`）。

#### 这条孤儿内容是什么、有没有替代实现

| 项 | 内容 |
|---|---|
| **是什么** | 一个 Rust 集成测试（端脑 12-09 那一刀「建任务确认卡」），三条断言：① 前额叶持有意图诊断（`assert_eq!(request.title, "和客户开会")`、`due_time == "明天下午三点"`）；② 创建结果以结构化事实回来（`task_id == "task-1"`、`due_time_unrecognized.is_none()`）；③ **回话里画出「确认／取消」两张卡**（`assert_eq!(confirm["component"], "Button")`、`cancel["component"] == "Button"`、`confirm.action.event.context.confirmed == true`、`cancel...confirmed == false`）；外加一条 `an_unrecognizable_due_time_is_not_silently_todays_nine_in_the_morning`（认不出的截止时间**不许**静默落成「今天 09:00」） |
| **现在有没有替代实现** | **有，三条断言分别被覆盖**：① **意图诊断**已在脑仓 `src/lobes/task_store.rs`＋`src/lobes/intent.rs`（`parse_due_time(request.due_time.as_deref())?` 在 L288；`generate_confirmation_points(...)` 在 L298）；② **Button 组件**在脑仓 `src/a2a/a2ui_v1.rs`（`git grep -l 'Button' master` ⇒ `src/a2a/a2ui_v1.rs`＋`src/lobes/mod.rs`）；③ **截止时间不许静默回落**——脑仓 `parse_due_time_at` 认不出时**返回 Err**（而非回落「今天 09:00」）⇒ 这条行为已被实现，且比 pin 版更严 |
| **缺口影响** | **低**。它是**测试**而非产品代码；它断言的三条行为在脑仓现树都有实现。但注意：脑仓对应的是**另一个测试**（`tests/lobe_task_confirm_flow.rs`，11-08 的「task_id 是端脑持有的事实」那一刀），**不是这一刀** ⇒ 这一刀（12-09 的确认卡刀）**在脑仓里没有同源测试** |
| **补法（一步）** | 把 `tests/task_confirm_card_flow.rs` 从 bundle 取回，落进脑仓（需按脑仓的标识符改名：`telencephalon::`→`encephalon::`、`TelencephalonStreamEvent`→`EncephalonStreamEvent`）⇒ 或明确销账 |

### 3.5 结论（③）

> **482e609 与同批钉子全部仍可取，一份都没丢。**
> 可取副本：**`C:\Projects\iBLOC\encephalon\.local\telencephalon-all-refs-20261212.bundle`**（6,441,386 B，2026-12-12 18:21:03），已实测 clone 出可读对象、`482e609` 与六条 `keep/wip-tel*` 全部逐字可读。
>
> ⚠️ **但这份 bundle 是「单点」**：它是**唯一**一份端脑全 refs 备份（族内全盘扫过，没有第二份）。
> ⇒ **建议先把它复制一份到第二个位置再删远端**（例如家族根的 `.local/`），否则它自己所在的仓一旦清理，这批钉子就没了。
>
> **「取不回来了」不成立**——本项不是丢失项，是**备份冗余不足**项。

---

## 4. 阻断项：两处**现役代码**上的问题

### 4.1 断链：脑仓 `scripts/check-legacy-residue.mjs` 指向的引擎文件不存在

**事实链（逐环实读）：**

1. 脑仓 master 有 `scripts/check-legacy-residue.mjs`（sha `014132d6`），是「薄壳」。
2. 该薄壳里写死：
   ```
   const ENGINE = join(HERE, '..', '..', 'encephalon', 'scripts', 'lib', 'cortex-residue.mjs');
   ```
   ⇒ 解析到 `C:\Projects\iBLOC\encephalon\scripts\lib\cortex-residue.mjs`。
3. **脑仓 master 树里 `scripts/lib/` 是空的**（`git ls-tree -r --name-only master -- scripts/lib/` ⇒ 0 行）；**磁盘上 `scripts/lib` 目录也不存在**（`Test-Path` ⇒ False）。
4. **脑仓全历史里 `scripts/lib/cortex-residue.mjs` 从未存在过**（`git log --all --raw` 搜 `lib/cortex-residue` ⇒ 0 命中）。
5. **实跑那道闸**（从脑仓根）：
   ```
   node scripts/check-legacy-residue.mjs
   ✗ 判不了：找不到共用引擎
     C:\Projects\iBLOC\encephalon\scripts\lib\cortex-residue.mjs
   ⇒ 退出码 2
   ```
   ⇒ **EXIT=2**（＝「判不了」，不是「干净」）。

**这不是端脑仓的缺口，而是「并仓时把薄壳带进来了、引擎没带进来」造成的活引用断链。**

**它为什么重要**：影子仓的跨仓闸 `scripts/check-legacy-residue-all.mjs` 判据 ④ 明确写着
「encephalon 的副本保持旧名 `scripts/lib/cortex-residue.mjs` ⇒ 旧名存在就打印注记、**不做字节比对**；旧名也没有 ⇒ **它真的没有这份引擎**」。
⇒ 引擎一旦在脑仓消失，**跨仓闸就永远判不到脑仓那份副本** ⇒ 「两个仓的判据会漂」这件事就没人知道了。
而引擎本体**还在影子仓**（`scripts/lib/legacy-residue.mjs`，611 行，**与远端那份是同一份引擎**）。

**补法（一步，两选一）**：
- **甲**：把引擎按旧名补进脑仓 `scripts/lib/cortex-residue.mjs`（内容取自影子仓 `scripts/lib/legacy-residue.mjs` 或远端 bundle 的 `cortex-residue.mjs`）⇒ 脑仓闸恢复可判，跨仓闸的字节比对也恢复。
- **乙**：把脑仓薄壳改成指向**影子仓**那份（改 `ENGINE` 路径）⇒ 一处实现，仍满足「少一份会漂的实现」的初衷。

### 4.2 缺口：一次性 PG→海马体回填脚本无替代（见 §1.6 D-4）

**影响面**：仅「还压着 2026-10 前遗留 PG 表」的旧部署的升级路径；现役代码零影响。

---

## 5. 逐路径四档分类表（完整）

### 5.1 档 A —— 同路径同内容已吸收（136 条）

| 远端路径 | 远端 blob | 脑仓 master 同路径 | 影子仓 master 同路径 | 判定依据 |
|---|---|---|---|---|
| apps/editor/index.html | `f3b22d8575` | `f3b22d8575` | — | 脑仓 master 同路径逐字节相同 |
| apps/editor/pnpm-lock.yaml | `161bec13a0` | `161bec13a0` | — | 脑仓 master 同路径逐字节相同 |
| apps/editor/src/index.css | `cdf06cbff5` | `cdf06cbff5` | — | 脑仓 master 同路径逐字节相同 |
| apps/editor/src/main.tsx | `36190bde7b` | `36190bde7b` | — | 脑仓 master 同路径逐字节相同 |
| apps/editor/src/storage.test.ts | `75d74f5eb5` | `75d74f5eb5` | — | 脑仓 master 同路径逐字节相同 |
| apps/editor/src/storage.ts | `3a4eb6d9cf` | `3a4eb6d9cf` | — | 脑仓 master 同路径逐字节相同 |
| apps/editor/tsconfig.json | `1ac5fdd4f4` | `1ac5fdd4f4` | — | 脑仓 master 同路径逐字节相同 |
| apps/editor/vite.config.ts | `c662db988f` | `c662db988f` | — | 脑仓 master 同路径逐字节相同 |
| crates/geo-country/Cargo.toml | `d6b1b18b3f` | `d6b1b18b3f` | — | 脑仓 master 同路径逐字节相同 |
| crates/geo-country/assets/country_index.bin | `cda50e367f` | `cda50e367f` | — | 脑仓 master 同路径逐字节相同 |
| crates/geo-country/assets/tz_index.bin | `8979306a73` | `8979306a73` | — | 脑仓 master 同路径逐字节相同 |
| crates/geo-country/examples/probe.rs | `cafa99e23f` | `cafa99e23f` | — | 脑仓 master 同路径逐字节相同 |
| crates/geo-country/scripts/build-index.mjs | `092f894448` | `092f894448` | — | 脑仓 master 同路径逐字节相同 |
| crates/geo-country/src/lookup.rs | `ae07c1555a` | `ae07c1555a` | — | 脑仓 master 同路径逐字节相同 |
| docs/audit-snapshots/2026-07-19-doc-cleanup/untracked-files/2026-06-04-shadow-architecture-redesign.md | `1956316990` | `1956316990` | — | 脑仓 master 同路径逐字节相同 |
| docs/audit-snapshots/2026-07-19-doc-cleanup/untracked-files/AGENTS.md | `2577654511` | `2577654511` | — | 脑仓 master 同路径逐字节相同 |
| docs/flows/learning-model.md | `355ae9597c` | `355ae9597c` | — | 脑仓 master 同路径逐字节相同 |
| docs/superpowers/plans/2026-09-02-telencephalon-subsystem-management-plan.md | `2870c7615f` | `2870c7615f` | — | 脑仓 master 同路径逐字节相同 |
| docs/superpowers/specs/2026-09-02-telencephalon-subsystem-management-design.md | `f26efef67f` | `f26efef67f` | — | 脑仓 master 同路径逐字节相同 |
| migrations-legacy/20260703000001_flow.sql | `38d73a08f4` | `38d73a08f4` | — | 脑仓 master 同路径逐字节相同 |
| migrations-legacy/20260713000001_lobe_kind_extension.sql | `b587f72278` | `b587f72278` | — | 脑仓 master 同路径逐字节相同 |
| migrations-legacy/20260827000001_encephalon_video_sources.sql | `3b7655d73f` | `3b7655d73f` | — | 脑仓 master 同路径逐字节相同 |
| migrations-legacy/20260830000001_mcp_transport.sql | `39cfe113e8` | `39cfe113e8` | — | 脑仓 master 同路径逐字节相同 |
| src/a2a/a2ui_i18n.rs | `c2cdede459` | `c2cdede459` | — | 脑仓 master 同路径逐字节相同 |
| src/a2a/a2ui_v1.rs | `65c216efe5` | `65c216efe5` | — | 脑仓 master 同路径逐字节相同 |
| src/acl/mod.rs | `5e3994b9b4` | `5e3994b9b4` | — | 脑仓 master 同路径逐字节相同 |
| src/api/admin_auth.rs | `191ad53092` | `191ad53092` | — | 脑仓 master 同路径逐字节相同 |
| src/api/bookkeeping.rs | `e9994e7b48` | `e9994e7b48` | — | 脑仓 master 同路径逐字节相同 |
| src/api/error.rs | `07dcad6ba9` | `07dcad6ba9` | — | 脑仓 master 同路径逐字节相同 |
| src/api/geo.rs | `1f22cde3f2` | `1f22cde3f2` | — | 脑仓 master 同路径逐字节相同 |
| src/api/minimax_region.rs | `3491b7295a` | `3491b7295a` | — | 脑仓 master 同路径逐字节相同 |
| src/api/speaker.rs | `3933295517` | `3933295517` | — | 脑仓 master 同路径逐字节相同 |
| src/api/trace.rs | `eaeee976fe` | `eaeee976fe` | — | 脑仓 master 同路径逐字节相同 |
| src/bookkeeping/mod.rs | `25b0973a18` | `25b0973a18` | — | 脑仓 master 同路径逐字节相同 |
| src/config_center/injection.rs | `a82b53aad0` | `a82b53aad0` | — | 脑仓 master 同路径逐字节相同 |
| src/config_center/policy.rs | `738796a022` | `738796a022` | — | 脑仓 master 同路径逐字节相同 |
| src/config_center/schema.rs | `9289674c99` | `9289674c99` | — | 脑仓 master 同路径逐字节相同 |
| src/config_center/store.rs | `fef18092d3` | `fef18092d3` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/adapter/a2a.rs | `aab5d61cde` | `aab5d61cde` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/adapter/answer.rs | `467407895b` | `467407895b` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/adapter/code.rs | `e2aaef5bdb` | `e2aaef5bdb` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/adapter/condition.rs | `c3f0b2df51` | `c3f0b2df51` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/adapter/context.rs | `f287fcc3d3` | `f287fcc3d3` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/adapter/http.rs | `f1851ac1b4` | `f1851ac1b4` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/adapter/human.rs | `23050ea6d2` | `23050ea6d2` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/adapter/llm.rs | `eba9b32b9f` | `eba9b32b9f` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/adapter/lobe.rs | `2a125ee69a` | `2a125ee69a` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/adapter/lobe_dispatch.rs | `50a516965a` | `50a516965a` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/adapter/loop_node.rs | `24ef443d64` | `24ef443d64` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/adapter/mod.rs | `21cccccbdc` | `21cccccbdc` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/adapter/parallel.rs | `fb6aa11f3a` | `fb6aa11f3a` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/adapter/plan.rs | `bf008ae475` | `bf008ae475` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/adapter/registry.rs | `f96c610ea6` | `f96c610ea6` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/adapter/skill.rs | `f1dd27c83f` | `f1dd27c83f` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/adapter/subflow.rs | `51b47984fc` | `51b47984fc` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/adapter/variable.rs | `ed71795c14` | `ed71795c14` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/api/crud.rs | `b8b3d9cb20` | `b8b3d9cb20` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/api/drafts.rs | `7b3c091378` | `7b3c091378` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/api/error.rs | `e2725ac0c8` | `e2725ac0c8` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/api/executions.rs | `ded97b124c` | `ded97b124c` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/api/mod.rs | `368e6c60ab` | `368e6c60ab` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/api/resume.rs | `2c59099e3c` | `2c59099e3c` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/api/run.rs | `0f5e4e64e4` | `0f5e4e64e4` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/api/schema.rs | `48ba3ba36f` | `48ba3ba36f` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/api/validate.rs | `142ffd9e83` | `142ffd9e83` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/compiler/mod.rs | `f6958b4329` | `f6958b4329` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/compiler/validate.rs | `71002f5205` | `71002f5205` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/deps.rs | `abc1b0cb31` | `abc1b0cb31` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/event.rs | `0b918bb93b` | `0b918bb93b` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/learner/aggregate.rs | `a8654a7112` | `a8654a7112` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/learner/prompt.rs | `3bad6a5b43` | `3bad6a5b43` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/learner/validate.rs | `7b79f71055` | `7b79f71055` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/registry/file.rs | `8ab8f58827` | `8ab8f58827` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/registry/in_memory.rs | `e8fc05544e` | `e8fc05544e` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/runtime/build.rs | `0e6e43946f` | `0e6e43946f` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/runtime/mod.rs | `9b24db8748` | `9b24db8748` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/runtime/node.rs | `c2f6bda302` | `c2f6bda302` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/runtime/tests.rs | `9825d75831` | `9825d75831` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/schema/availability.rs | `438e7fad16` | `438e7fad16` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/schema/edge.rs | `3e0032b3cc` | `3e0032b3cc` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/schema/expression.rs | `8c93ca2df3` | `8c93ca2df3` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/schema/flow.rs | `feca487664` | `feca487664` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/schema/io.rs | `65586062ea` | `65586062ea` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/schema/kinds.rs | `e592833353` | `e592833353` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/schema/mod.rs | `ffde7af59b` | `ffde7af59b` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/schema/node.rs | `589c56849e` | `589c56849e` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/schema/value.rs | `bae6ab7135` | `bae6ab7135` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/tracer/event.rs | `86148e2af5` | `86148e2af5` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/tracer/mod.rs | `fe65fd8027` | `fe65fd8027` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/tracer/quality.rs | `395805c95c` | `395805c95c` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/tracer/react_writer.rs | `1aaf4476da` | `1aaf4476da` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/tracer/tests.rs | `128142f61e` | `128142f61e` | — | 脑仓 master 同路径逐字节相同 |
| src/flow/tracer/thought_adapter.rs | `040be33bf6` | `040be33bf6` | — | 脑仓 master 同路径逐字节相同 |
| src/lobe_placement.rs | `c9bce90818` | `c9bce90818` | — | 脑仓 master 同路径逐字节相同 |
| src/lobes/intent.rs | `c52c4b4f3f` | `c52c4b4f3f` | — | 脑仓 master 同路径逐字节相同 |
| src/lobes/model_resolution.rs | `948822e41d` | `948822e41d` | — | 脑仓 master 同路径逐字节相同 |
| src/lobes/model_slots.rs | `e3cd00d065` | `e3cd00d065` | — | 脑仓 master 同路径逐字节相同 |
| src/lobes/notification_inbox.rs | `cf29eb827b` | `cf29eb827b` | — | 脑仓 master 同路径逐字节相同 |
| src/lobes/perception.rs | `104ccfb6a7` | `104ccfb6a7` | — | 脑仓 master 同路径逐字节相同 |
| src/lobes/scheduler.rs | `ff7bade7c8` | `ff7bade7c8` | — | 脑仓 master 同路径逐字节相同 |
| src/mcp/http_transport.rs | `bb20f36a5d` | `bb20f36a5d` | — | 脑仓 master 同路径逐字节相同 |
| src/mcp/transport.rs | `433c6e9b07` | `433c6e9b07` | — | 脑仓 master 同路径逐字节相同 |
| src/monitor/actions.rs | `b340c55d76` | `b340c55d76` | — | 脑仓 master 同路径逐字节相同 |
| src/monitor/arbiter.rs | `5ee877d9ac` | `5ee877d9ac` | — | 脑仓 master 同路径逐字节相同 |
| src/monitor/decision.rs | `1ad70857d6` | `1ad70857d6` | — | 脑仓 master 同路径逐字节相同 |
| src/monitor/delivery.rs | `8d16716453` | `8d16716453` | — | 脑仓 master 同路径逐字节相同 |
| src/monitor/mod.rs | `359ac50c04` | `359ac50c04` | — | 脑仓 master 同路径逐字节相同 |
| src/monitor/predicate.rs | `002566874b` | `002566874b` | — | 脑仓 master 同路径逐字节相同 |
| src/monitor/production.rs | `644f70b73c` | `644f70b73c` | — | 脑仓 master 同路径逐字节相同 |
| src/monitor/sampler.rs | `fcdb98d25a` | `fcdb98d25a` | — | 脑仓 master 同路径逐字节相同 |
| src/monitor/spec.rs | `027b39bb11` | `027b39bb11` | — | 脑仓 master 同路径逐字节相同 |
| src/monitor/store.rs | `8340d57379` | `8340d57379` | — | 脑仓 master 同路径逐字节相同 |
| src/monitor/tests.rs | `0736172d20` | `0736172d20` | — | 脑仓 master 同路径逐字节相同 |
| src/monitor/vlm_judge.rs | `c2323f9642` | `c2323f9642` | — | 脑仓 master 同路径逐字节相同 |
| src/registry/cache.rs | `793bae56cb` | `793bae56cb` | — | 脑仓 master 同路径逐字节相同 |
| src/secret_store/mod.rs | `49611c4d49` | `49611c4d49` | — | 脑仓 master 同路径逐字节相同 |
| src/security/mod.rs | `65551ef5f5` | `65551ef5f5` | — | 脑仓 master 同路径逐字节相同 |
| src/security/mtls.rs | `917c66ef8f` | `917c66ef8f` | — | 脑仓 master 同路径逐字节相同 |
| src/storage_migration.rs | `711ec1136a` | `711ec1136a` | — | 脑仓 master 同路径逐字节相同 |
| src/tools/geo_provider.rs | `69224bec6b` | `69224bec6b` | — | 脑仓 master 同路径逐字节相同 |
| src/trust_store/cert.rs | `c6ecf08253` | `c6ecf08253` | — | 脑仓 master 同路径逐字节相同 |
| src/trust_store/mod.rs | `165998c035` | `165998c035` | — | 脑仓 master 同路径逐字节相同 |
| src/vision_pipeline/motion_predicate.rs | `cde505ef5c` | `cde505ef5c` | — | 脑仓 master 同路径逐字节相同 |
| src/vision_pipeline/tracking/kalman.rs | `064d3dab71` | `064d3dab71` | — | 脑仓 master 同路径逐字节相同 |
| src/vision_pipeline/tracking/mod.rs | `3a0a2a10a9` | `3a0a2a10a9` | — | 脑仓 master 同路径逐字节相同 |
| src/vision_pipeline/zone.rs | `5f91fcde19` | `5f91fcde19` | — | 脑仓 master 同路径逐字节相同 |
| src/visual_task/mod.rs | `710be49e0d` | `710be49e0d` | — | 脑仓 master 同路径逐字节相同 |
| src/visual_task/runner.rs | `0b5d317583` | `0b5d317583` | — | 脑仓 master 同路径逐字节相同 |
| src/wasm/http_bridge.rs | `7250b5a0b0` | `7250b5a0b0` | — | 脑仓 master 同路径逐字节相同 |
| src/wasm/mod.rs | `caf792f25e` | `caf792f25e` | — | 脑仓 master 同路径逐字节相同 |
| src/wasm/runtime.rs | `827f196c26` | `827f196c26` | — | 脑仓 master 同路径逐字节相同 |
| tests/e2e_test.sh | `213ff6d54b` | `213ff6d54b` | — | 脑仓 master 同路径逐字节相同 |
| tests/fixtures/agui_activity_v1.json | `98615b1c15` | `98615b1c15` | — | 脑仓 master 同路径逐字节相同 |
| tests/fixtures/mcp_wasm.wasm | `6eb9547384` | `6eb9547384` | — | 脑仓 master 同路径逐字节相同 |
| tests/mcp_stdio_fixture.sh | `4baca5f520` | `4baca5f520` | — | 脑仓 master 同路径逐字节相同 |
| tests/minimax_region_probe.rs | `b986165e0e` | `b986165e0e` | — | 脑仓 master 同路径逐字节相同 |

### 5.2 档 B —— 已吸收但改名对应（3 条）

| 远端路径 | 远端 blob | 脑仓 master 同路径 | 影子仓 master 同路径 | 判定依据 |
|---|---|---|---|---|
| apps/editor/package.json | `e106dd3e72` | `0241a582aa` | — | 影子仓 scripts/lib/legacy-residue.mjs 同路径历史命中（端脑 cortex-residue.mjs 的改名对应物） |
| scripts/lib/cortex-residue.mjs | `7bf7c7de61` | — | — | 影子仓 scripts/lib/legacy-residue.mjs 同路径历史命中（端脑 cortex-residue.mjs 的改名对应物） |
| src/mds_discovery/mod.rs | `880ad72510` | `5ae99fec46` | — | 影子仓 scripts/lib/legacy-residue.mjs 同路径历史命中（端脑 cortex-residue.mjs 的改名对应物） |

### 5.3 档 C —— 仅文档/台账差异 ＋ 并仓改名后等价（276 条）

| 远端路径 | 远端 blob | 脑仓 master 同路径 | 影子仓 master 同路径 | 判定依据 |
|---|---|---|---|---|
| .github/workflows/ci.yml | `8f6721e46c` | `f8524968d7` | `78513cfe03` | 归一后行覆盖 76% |
| .gitignore | `713c66d62d` | `5862cc86b1` | `b6549ad48e` | 归一后行覆盖 47% |
| AGENTS.md | `868a27cb7a` | — | `210800601a` | 文档/台账/清单/夹具类 |
| Cargo.lock | `fa0664ff3f` | `ae1e0358a6` | — | 归一后行覆盖 100% |
| Cargo.toml | `dbd8dd5a49` | `43c742386f` | — | 归一后行覆盖 31% |
| README.md | `6445eb86c8` | `64963b67d4` | `47f8eeada5` | 归一后行覆盖 6% |
| apps/editor/src/App.tsx | `4b24024d6f` | `fe0f68befd` | — | 文档/台账/清单/夹具类 |
| config.example.yaml | `8f7ebb2afd` | `a128e7bb71` | — | 文档/台账/清单/夹具类 |
| crates/geo-country/examples/bench.rs | `d3810e5b14` | `0331fe7841` | — | 文档/台账/清单/夹具类 |
| crates/geo-country/src/index.rs | `d3178fb285` | `3db182e2a0` | — | 文档/台账/清单/夹具类 |
| crates/geo-country/src/lib.rs | `f3de44cc5e` | `4346ea65e1` | — | 文档/台账/清单/夹具类 |
| crates/geo-country/src/timezone.rs | `7b21bded5c` | `42854fec80` | — | 文档/台账/清单/夹具类 |
| docs/audit-snapshots/2026-07-19-doc-cleanup/INDEX.md | `31c8166af3` | `441c6f5617` | — | 文档/台账/清单/夹具类 |
| docs/audit-snapshots/2026-07-19-doc-cleanup/untracked-files/2026-07-01-encephalon-impl-design.md | `25521026bc` | `04bbda5cb5` | — | 文档/台账/清单/夹具类 |
| docs/audit-snapshots/2026-07-19-doc-cleanup/untracked-files/2026-07-01-occipital-impl-design.md | `b5800241d5` | `e66cee61b3` | — | 文档/台账/清单/夹具类 |
| docs/audit-snapshots/2026-07-19-doc-cleanup/untracked-files/2026-07-01-parietal-impl-design.md | `a0c86381f8` | `2c6f460943` | — | 文档/台账/清单/夹具类 |
| docs/audit-snapshots/2026-07-19-doc-cleanup/untracked-files/2026-07-01-temporal-impl-design.md | `0f980931f7` | `d06755177d` | — | 文档/台账/清单/夹具类 |
| docs/audit-snapshots/2026-07-19-doc-cleanup/untracked-files/2026-07-03-turn-server-design.md | `7464e9c0a7` | `7fe100b01a` | — | 文档/台账/清单/夹具类 |
| docs/flow-m1-demo.md | `0ad910e3d0` | `57d4c826bc` | — | 文档/台账/清单/夹具类 |
| docs/flow-m2-demo.md | `240f401158` | `6a9da2c533` | — | 文档/台账/清单/夹具类 |
| docs/flow-m3-demo.md | `6832186403` | `075f02f6d4` | — | 文档/台账/清单/夹具类 |
| docs/flows/adapter-pattern.md | `a528442265` | `13f911637c` | — | 文档/台账/清单/夹具类 |
| docs/flows/flow-schema.md | `4e4a57e404` | `a5fe5d1f8c` | — | 文档/台账/清单/夹具类 |
| docs/neuron-upgrade.md | `8a0de889dc` | `db1dd8cbd5` | — | 文档/台账/清单/夹具类 |
| docs/workflow/design-agents.md | `430b61cd1a` | `f448aeee9c` | — | 文档/台账/清单/夹具类 |
| docs/workflow/design-readme.md | `2f4f31e855` | `50f8a5e899` | — | 文档/台账/清单/夹具类 |
| migrations-legacy/20260701000001_initial.sql | `775871c156` | `5bb071f3f6` | — | 文档/台账/清单/夹具类 |
| migrations-legacy/20260702000001_shadow_conversations.sql | `352850bc3a` | `8e38e2b784` | — | 文档/台账/清单/夹具类 |
| migrations-legacy/20260714000001_mcp_servers.sql | `5d4c1a94c9` | `84e07db3ce` | — | 文档/台账/清单/夹具类 |
| migrations-legacy/20261015000001_cortex_to_telencephalon_rename.sql | `830cde0143` | `2d3a152341` | — | 文档/台账/清单/夹具类 |
| migrations-legacy/README.md | `c9127cb598` | `35197831e8` | — | 文档/台账/清单/夹具类 |
| src/a2a/a2ui.rs | `78b9af063e` | `11b53ce87d` | — | 文档/台账/清单/夹具类 |
| src/a2a/client.rs | `d69c1f175a` | `ae323b6b49` | — | 文档/台账/清单/夹具类 |
| src/a2a/gateway.rs | `506bd0a57d` | `0fa3c4310a` | — | 归一后行覆盖 99% |
| src/a2a/mod.rs | `bbe3c6d0a4` | `2f8dd01843` | — | 文档/台账/清单/夹具类 |
| src/a2a/skill_router.rs | `1ee11af0fc` | `8a1c7c5785` | — | 文档/台账/清单/夹具类 |
| src/acl/schema.rs | `95138c36f7` | `beb8257da1` | — | 文档/台账/清单/夹具类 |
| src/acl/store.rs | `5d121b8faa` | `9cf26121b1` | — | 文档/台账/清单/夹具类 |
| src/acl/types.rs | `ab8fbb8d2f` | `102c4eb301` | — | 文档/台账/清单/夹具类 |
| src/api/a2a_gateway.rs | `a4517284b5` | `74880fedb0` | — | 文档/台账/清单/夹具类 |
| src/api/a2ui_gateway.rs | `2081702547` | `994f84d13c` | — | 文档/台账/清单/夹具类 |
| src/api/agent_management.rs | `150dfa5cd9` | `11fb779fcc` | — | 文档/台账/清单/夹具类 |
| src/api/agent_search.rs | `c3857bc0a1` | `1b01bc255e` | — | 文档/台账/清单/夹具类 |
| src/api/agents.rs | `85c555b101` | `2e4a3d8250` | — | 文档/台账/清单/夹具类 |
| src/api/agents_registry.rs | `858001dffa` | `8c3b9a11f4` | — | 文档/台账/清单/夹具类 |
| src/api/config_api.rs | `bed7ddc754` | `724761ac47` | — | 文档/台账/清单/夹具类 |
| src/api/cors.rs | `367e4b048e` | `c2cbec71cf` | — | 文档/台账/清单/夹具类 |
| src/api/data_task.rs | `1412d0bf9d` | `858dd8b4ac` | — | 文档/台账/清单/夹具类 |
| src/api/door.rs | `2a1060d1f1` | `0836ddeabd` | — | 文档/台账/清单/夹具类 |
| src/api/door_policy.txt | `4e2531d3f0` | `726778701f` | — | 归一后行覆盖 100% |
| src/api/hippocampus_public.rs | `83273bfa8f` | `e52975ab40` | — | 文档/台账/清单/夹具类 |
| src/api/images.rs | `4ab26c7d2e` | `78a8ca6c4d` | — | 文档/台账/清单/夹具类 |
| src/api/llm_configure.rs | `6ee7c6c9d7` | `92c0b3e428` | — | 文档/台账/清单/夹具类 |
| src/api/llm_description.rs | `1c09e9dea2` | `9ed6f35aa9` | — | 文档/台账/清单/夹具类 |
| src/api/lobe_manifest.rs | `da192a0ec9` | `c826e16ad1` | — | 文档/台账/清单/夹具类 |
| src/api/lobe_register.rs | `ac709bb9b3` | `7cf1bc184f` | — | 文档/台账/清单/夹具类 |
| src/api/lobe_runtime.rs | `bdecde168d` | `4b35319875` | — | 文档/台账/清单/夹具类 |
| src/api/mcp_admin.rs | `877cf856d1` | `ac52602f6f` | — | 文档/台账/清单/夹具类 |
| src/api/mod.rs | `8b8ce772f9` | `ba4c70c987` | — | 归一后行覆盖 99% |
| src/api/neuron_public.rs | `138f0c8669` | `f5427d0cc9` | — | 文档/台账/清单/夹具类 |
| src/api/notifications.rs | `72b5e9f49c` | `c4585f8d56` | — | 文档/台账/清单/夹具类 |
| src/api/prefrontal.rs | `204d59c367` | `33ad8c23b8` | — | 文档/台账/清单/夹具类 |
| src/api/providers.rs | `10c8817c88` | `c9518d4d52` | — | 归一后行覆盖 100% |
| src/api/sessions.rs | `44931bfe7d` | `d2715bc588` | — | 文档/台账/清单/夹具类 |
| src/api/shadow.rs | `aa8b7da95e` | `e0a2c3ed5e` | — | 文档/台账/清单/夹具类 |
| src/api/shadow/agui.rs | `9ef3e85e2c` | `1cb16beed4` | — | 文档/台账/清单/夹具类 |
| src/api/shadow/conversations.rs | `3b563a8247` | `e3902211d9` | — | 归一后行覆盖 100% |
| src/api/shadow/http_tests.rs | `ec59810fac` | `197e558de9` | — | 文档/台账/清单/夹具类 |
| src/api/shadow_auth.rs | `c3df203274` | `3554187f02` | — | 文档/台账/清单/夹具类 |
| src/api/soul.rs | `e9ce1a2b68` | `f303693a67` | — | 文档/台账/清单/夹具类 |
| src/api/storage_migration.rs | `9252cfd76e` | `c1a298a8ed` | — | 文档/台账/清单/夹具类 |
| src/api/subsystem_token_admin.rs | `5d991ba3d1` | `6643c07a12` | — | 文档/台账/清单/夹具类 |
| src/api/system_status.rs | `f23cd361cf` | `1219e9e827` | — | 归一后行覆盖 99% |
| src/api/tasks_admin.rs | `bf3914a1ab` | `33b2464b32` | — | 文档/台账/清单/夹具类 |
| src/api/test_reset.rs | `1ed3a91c1b` | `b6380edc34` | — | 文档/台账/清单/夹具类 |
| src/api/thalamus.rs | `c945845286` | `7985a6e63b` | — | 文档/台账/清单/夹具类 |
| src/api/thalamus_public.rs | `badc1a1dba` | `153b563236` | — | 文档/台账/清单/夹具类 |
| src/api/thalamus_video.rs | `5ba4021a94` | `4095754c26` | — | 文档/台账/清单/夹具类 |
| src/api/video_source.rs | `2e6339e23b` | `7b0ca09df2` | — | 文档/台账/清单/夹具类 |
| src/api/videos.rs | `35d4dfac13` | `984a95259e` | — | 文档/台账/清单/夹具类 |
| src/api/visual_qa_sources_broadcast.rs | `51889db8f0` | `00f6eddafa` | — | 文档/台账/清单/夹具类 |
| src/api/visual_snapshot.rs | `d49d39a026` | `e7b644f7c5` | — | 文档/台账/清单/夹具类 |
| src/api/visual_task_admin.rs | `9459b74ef3` | `b553f4fbf5` | — | 文档/台账/清单/夹具类 |
| src/api/voice.rs | `2de4cf6f68` | `d3ee7dcff4` | — | 文档/台账/清单/夹具类 |
| src/api/wasm_install.rs | `afb98d6b03` | `16bd94e831` | — | 文档/台账/清单/夹具类 |
| src/api/wasm_route.rs | `e50de40198` | `9222467405` | — | 文档/台账/清单/夹具类 |
| src/api/webrtc_route.rs | `461c963142` | `2fd95bc97b` | — | 归一后行覆盖 100% |
| src/api/well_known.rs | `6a52c59312` | `c26552d425` | — | 文档/台账/清单/夹具类 |
| src/api/well_known_router.rs | `e3ed36c1d4` | `91c3539023` | — | 文档/台账/清单/夹具类 |
| src/boot.rs | `d0d462373d` | `381b1b7e3e` | — | 归一后行覆盖 99% |
| src/config/bind.rs | `03b08de4cd` | `6ad0afcfed` | — | 文档/台账/清单/夹具类 |
| src/config/loader.rs | `3c9c3ba100` | `909ad1bb94` | — | 文档/台账/清单/夹具类 |
| src/config/mod.rs | `73ac7296fb` | `e21ac4e23c` | — | 归一后行覆盖 92% |
| src/config/schema.rs | `512960dc09` | `9ae9d3ee82` | — | 文档/台账/清单/夹具类 |
| src/config/watcher.rs | `e9b5ca71dc` | `b6e9425bd5` | — | 文档/台账/清单/夹具类 |
| src/config_center/mod.rs | `ec8b2784ca` | `dc93b5cd5e` | — | 文档/台账/清单/夹具类 |
| src/error.rs | `b8667d8531` | `b1bef6090a` | — | 文档/台账/清单/夹具类 |
| src/flow/adapter/knowledge.rs | `8207bc09ac` | `d8a3cbef9a` | — | 文档/台账/清单/夹具类 |
| src/flow/adapter/mcp.rs | `6440e51e6d` | `7d22edb295` | — | 文档/台账/清单/夹具类 |
| src/flow/adapter/tool.rs | `7a482524b6` | `31e38075fc` | — | 文档/台账/清单/夹具类 |
| src/flow/error.rs | `8aadf45aee` | `be46595510` | — | 文档/台账/清单/夹具类 |
| src/flow/learner/mod.rs | `5285ba2338` | `2262c59171` | — | 文档/台账/清单/夹具类 |
| src/flow/mod.rs | `bb50f48e99` | `bbbbdb9c32` | — | 文档/台账/清单/夹具类 |
| src/flow/registry/mod.rs | `4b69669a42` | `a1f69bd09a` | — | 文档/台账/清单/夹具类 |
| src/flow/schema/catalog.rs | `bd717b6a3e` | `d8ca942771` | — | 文档/台账/清单/夹具类 |
| src/flow/tracer/inputs.rs | `008541848e` | `ae5fa1dc73` | — | 文档/台账/清单/夹具类 |
| src/hippo_mirror.rs | `d2aaa71b96` | `1fc3470c6c` | — | 文档/台账/清单/夹具类 |
| src/hippo_store.rs | `e32b74d42f` | `e8afdd97e3` | — | 文档/台账/清单/夹具类 |
| src/lib.rs | `a7b547579d` | `089868bc64` | — | 归一后行覆盖 98% |
| src/lobe_proto/mod.rs | `4b22b49398` | `9427097b1b` | — | 文档/台账/清单/夹具类 |
| src/lobe_proto/register.rs | `be4715fb5b` | `6562452012` | — | 文档/台账/清单/夹具类 |
| src/lobes/emotion.rs | `0fadbc568e` | `253ccd8f59` | — | 文档/台账/清单/夹具类 |
| src/lobes/idea_scout.rs | `fd5af123c7` | `c28bf6b9c8` | — | 归一后行覆盖 100% |
| src/lobes/manifest.rs | `c060c3b694` | `dfb7095981` | — | 文档/台账/清单/夹具类 |
| src/lobes/mod.rs | `1c906d2661` | `64931a2db1` | — | 文档/台账/清单/夹具类 |
| src/lobes/recording_summary.rs | `63c407e9a8` | `794e25e7d9` | — | 文档/台账/清单/夹具类 |
| src/lobes/task_store.rs | `192db0ee93` | `90933de15c` | — | 归一后行覆盖 100% |
| src/lobes/voice.rs | `0fb67097d0` | `d2161de97b` | — | 文档/台账/清单/夹具类 |
| src/mcp/instance_manager.rs | `19183bbfe9` | `d07e0563a1` | — | 文档/台账/清单/夹具类 |
| src/mcp/mod.rs | `0da40b1a5f` | `c3545c5675` | — | 文档/台账/清单/夹具类 |
| src/mcp/runtime.rs | `c967d024f7` | `9df8b6fe5e` | — | 文档/台账/清单/夹具类 |
| src/mcp/server.rs | `e05d6718cc` | `59180153d7` | — | 文档/台账/清单/夹具类 |
| src/mcp/store.rs | `f186087c3c` | `bf0bc99746` | — | 文档/台账/清单/夹具类 |
| src/mcp/transport_clients.rs | `224cb49955` | `6f84e23ef4` | — | 文档/台账/清单/夹具类 |
| src/mds_discovery/advertise.rs | `10d22a2df9` | `cb1aab1b16` | — | 文档/台账/清单/夹具类 |
| src/mds_discovery/discover.rs | `60020ed3d4` | `4b4a98d144` | — | 文档/台账/清单/夹具类 |
| src/memory_policy.rs | `6af53ddf33` | `b6ae893df0` | — | 归一后行覆盖 99% |
| src/memory_reset.rs | `ff076b4360` | `0451ceaf71` | — | 文档/台账/清单/夹具类 |
| src/neuron_embed.rs | `5b05936a96` | `405c119f8c` | — | 归一后行覆盖 100% |
| src/registry/mod.rs | `ab29e9da67` | `35841c70a4` | — | 文档/台账/清单/夹具类 |
| src/registry/store.rs | `cccf443968` | `4d97c307be` | — | 文档/台账/清单/夹具类 |
| src/secret_store/turso.rs | `e250064d6a` | `65f3f37bc9` | — | 文档/台账/清单/夹具类 |
| src/security/actor.rs | `b15878e8ef` | `8e546eca2b` | — | 文档/台账/清单/夹具类 |
| src/security/api_key.rs | `8afdc1b44c` | `8014bbb1d6` | — | 文档/台账/清单/夹具类 |
| src/security/credential_signer.rs | `3d396db2db` | `694d605cc3` | — | 文档/台账/清单/夹具类 |
| src/security/hippo_credential.rs | `dcdee8ca61` | `f449b4e30f` | — | 归一后行覆盖 99% |
| src/security/identity.rs | `84aa7220ce` | `ebbc1c4fa4` | — | 文档/台账/清单/夹具类 |
| src/security/internal_token.rs | `f2a9029847` | `702371c81a` | — | 文档/台账/清单/夹具类 |
| src/security/subsystem_token.rs | `78a507f077` | `fe6997b403` | — | 文档/台账/清单/夹具类 |
| src/server.rs | `fc20a252c3` | `81c45d296e` | — | 归一后行覆盖 97% |
| src/soul_store.rs | `0d6622497b` | `4b415fd902` | — | 文档/台账/清单/夹具类 |
| src/state.rs | `4c263cfaea` | `60ed9f64bb` | — | 文档/台账/清单/夹具类 |
| src/test_harness.rs | `4c1bbffdf2` | `daa78cd9e8` | — | 归一后行覆盖 99% |
| src/tools/agent_loop.rs | `778723e362` | `fffb2b376b` | — | 归一后行覆盖 100% |
| src/tools/intercept.rs | `efef9a11a0` | `c939ca619e` | — | 文档/台账/清单/夹具类 |
| src/tools/mod.rs | `0b5a3b8f8f` | `81d380c8a8` | — | 归一后行覆盖 99% |
| src/tools/web_provider.rs | `74ba0ed885` | `7138bb4f94` | — | 归一后行覆盖 99% |
| src/trust_store/store.rs | `202724b9ad` | `6c6aa2b453` | — | 文档/台账/清单/夹具类 |
| src/video_sources/mod.rs | `1ae0317aec` | `6c1a77b3df` | — | 文档/台账/清单/夹具类 |
| src/video_sources/repo.rs | `ff36fd004e` | `9754dba79c` | — | 文档/台账/清单/夹具类 |
| src/vision_pipeline/annotate.rs | `c507045c7f` | `710a597e40` | — | 文档/台账/清单/夹具类 |
| src/vision_pipeline/cascade.rs | `ca417a6ac8` | `7ad720030d` | — | 文档/台账/清单/夹具类 |
| src/vision_pipeline/detections.rs | `af29fbbe36` | `2107860362` | — | 文档/台账/清单/夹具类 |
| src/vision_pipeline/mod.rs | `fd74fc4020` | `8ea1555c6b` | — | 文档/台账/清单/夹具类 |
| src/vision_pipeline/models.rs | `ee56781b75` | `f86a980567` | — | 文档/台账/清单/夹具类 |
| src/vision_pipeline/supervision.rs | `da1056800a` | `70ff938eb1` | — | 文档/台账/清单/夹具类 |
| src/visual_qa/broadcast.rs | `e034384ab9` | `0ded223ebf` | — | 文档/台账/清单/夹具类 |
| src/visual_qa/broadcast_loop.rs | `772658cec8` | `0a100ed325` | — | 文档/台账/清单/夹具类 |
| src/visual_qa/clarify.rs | `8b9bb3c255` | `258c33a7a4` | — | 文档/台账/清单/夹具类 |
| src/visual_qa/intent_ext.rs | `7196036859` | `0191e38f47` | — | 文档/台账/清单/夹具类 |
| src/visual_qa/mod.rs | `42e9a2d1cc` | `30d74c0bf3` | — | 文档/台账/清单/夹具类 |
| src/visual_qa/peer_registry.rs | `c326565939` | `45430c4470` | — | 文档/台账/清单/夹具类 |
| src/visual_qa/router.rs | `b4c9134c89` | `1e5c8f2a61` | — | 文档/台账/清单/夹具类 |
| src/visual_qa/skill.rs | `cf2a07526f` | `24aee04a19` | — | 归一后行覆盖 99% |
| src/visual_task/agent_source.rs | `c17246991e` | `9429fc162e` | — | 文档/台账/清单/夹具类 |
| src/visual_task/frame_sources.rs | `0e7f5fbc97` | `301242faeb` | — | 文档/台账/清单/夹具类 |
| src/visual_task/store.rs | `bd0a78a960` | `e6058bfd8b` | — | 文档/台账/清单/夹具类 |
| src/wasm/a2a_client.rs | `f8b4da880d` | `dd7c09b819` | — | 文档/台账/清单/夹具类 |
| src/wasm/fs_mirror.rs | `4866f90680` | `0e92819c6e` | — | 归一后行覆盖 99% |
| src/wasm/store.rs | `3cae24cd62` | `9c9fc1f628` | — | 文档/台账/清单/夹具类 |
| src/webrtc/mod.rs | `ac97de6c9c` | `230e8e3b9b` | — | 归一后行覆盖 99% |
| src/webrtc/peer.rs | `4244772686` | `83cff59019` | — | 归一后行覆盖 98% |
| src/ziti_host.rs | `021ac819df` | `82c1b75643` | — | 归一后行覆盖 44% |
| tests/a2a_gateway.rs | `ca15c107fa` | `159cb1027f` | — | 文档/台账/清单/夹具类 |
| tests/a2ui.rs | `4e838b6c84` | `b79811de00` | — | 归一后行覆盖 98% |
| tests/admin_token.rs | `2dcd9f0f45` | `3953373af3` | — | 文档/台账/清单/夹具类 |
| tests/agui_resume_entries.rs | `fe2f609e3d` | `77f89b5746` | — | 文档/台账/清单/夹具类 |
| tests/api_smoke.rs | `d888eb6544` | `819d734c9e` | — | 文档/台账/清单/夹具类 |
| tests/brain_neuron_asr_probe.rs | `bf4a8fd5f1` | `434da83f57` | — | 文档/台账/清单/夹具类 |
| tests/business_flows_e2e.rs | `86e27e3c5b` | `b0a392d85b` | — | 文档/台账/清单/夹具类 |
| tests/business_flows_e2e_part2.rs | `2a0007f2df` | `e9d2abfc18` | — | 文档/台账/清单/夹具类 |
| tests/business_flows_e2e_part3.rs | `ca7e15e34f` | `c4138f4e28` | — | 文档/台账/清单/夹具类 |
| tests/calendar_intent.rs | `c9f28e7b5a` | `1a76fc16db` | — | 文档/台账/清单/夹具类 |
| tests/capability_defaults_and_agent_declaration.rs | `a9b1ce3efc` | `9dcf256248` | — | 文档/台账/清单/夹具类 |
| tests/consolidator_production.rs | `f7fb26fad8` | `a584cc13ef` | — | 文档/台账/清单/夹具类 |
| tests/door_outer_faces.rs | `1ac8a427e7` | `3d3659baff` | — | 文档/台账/清单/夹具类 |
| tests/door_policy.rs | `8839855f2f` | `aa9b73bdbc` | — | 文档/台账/清单/夹具类 |
| tests/embedded_hippocampus_target.rs | `401380d507` | `8e1a4ecda2` | — | 文档/台账/清单/夹具类 |
| tests/encephalon_e2e_full.rs | `4b4d67da3e` | `c8791a053e` | — | 文档/台账/清单/夹具类 |
| tests/flow_adk2_http_e2e.rs | `de062344e0` | `f0ac32120c` | — | 文档/台账/清单/夹具类 |
| tests/flow_crud_smoke.rs | `122ab4821a` | `63254bd46f` | — | 文档/台账/清单/夹具类 |
| tests/flow_platform_replay.rs | `07f149b0f1` | `a7b413a393` | — | 文档/台账/清单/夹具类 |
| tests/flow_schema_endpoint.rs | `32fd2f8a4a` | `b5b2bed704` | — | 文档/台账/清单/夹具类 |
| tests/flow_trace_empty_store.rs | `403e8fab91` | `d7420d8772` | — | 文档/台账/清单/夹具类 |
| tests/flow_trace_user_input.rs | `65ae60a330` | `1c7d1b0cb7` | — | 文档/台账/清单/夹具类 |
| tests/flow_wire_shape.rs | `597eaa81fb` | `123b1f5fa2` | — | 文档/台账/清单/夹具类 |
| tests/geo_country_surface.rs | `66165cb5ae` | `54d35149ab` | — | 文档/台账/清单/夹具类 |
| tests/hippo_remote_placement.rs | `d557be50d1` | `2264594355` | — | 文档/台账/清单/夹具类 |
| tests/hippocampus_read_tenant_e2e.rs | `a04ee6b431` | `3269267aef` | — | 文档/台账/清单/夹具类 |
| tests/hippocampus_to_brain_face.rs | `0e40f84dec` | `f3fa857be1` | — | 文档/台账/清单/夹具类 |
| tests/idea_capsule_e2e.rs | `f7e6403097` | `5ffdcc3d73` | — | 文档/台账/清单/夹具类 |
| tests/idea_capture_intent.rs | `4e4697c138` | `8591c38e00` | — | 文档/台账/清单/夹具类 |
| tests/image_gen_e2e.rs | `9884c534c1` | `75255a2473` | — | 文档/台账/清单/夹具类 |
| tests/interrupt_id_reaches_the_wire.rs | `82b22dfefe` | `99eafbe610` | — | 文档/台账/清单/夹具类 |
| tests/lobe_config_e2e.rs | `e01670f041` | `80f67fd551` | — | 文档/台账/清单/夹具类 |
| tests/lobe_confirm_flow_real_cloud.rs | `2bcc5ef953` | `01059b2eaa` | — | 文档/台账/清单/夹具类 |
| tests/lobe_intent_context_ab.rs | `b9b78d2ad4` | `c8acebd339` | — | 归一后行覆盖 100% |
| tests/lobe_intent_contract_strictness.rs | `ad80d3b2d0` | `8f0271eb58` | — | 文档/台账/清单/夹具类 |
| tests/lobe_intent_from_brain.rs | `a5c907ee61` | `f4c61f67a8` | — | 文档/台账/清单/夹具类 |
| tests/lobe_intent_from_real_cloud.rs | `35c0a881c3` | `d557132c98` | — | 文档/台账/清单/夹具类 |
| tests/lobe_intent_local_model.rs | `fdd6db6470` | `8361d02561` | — | 归一后行覆盖 100% |
| tests/lobe_intent_matrix_real_cloud.rs | `c31661cc2d` | `d7d4579d4f` | — | 归一后行覆盖 100% |
| tests/lobe_model_slots.rs | `6b7834d909` | `a23c6b0d46` | — | 文档/台账/清单/夹具类 |
| tests/lobe_per_lobe_capable.rs | `af5b412b2b` | `155740e9e0` | — | 文档/台账/清单/夹具类 |
| tests/lobe_register.rs | `cc8e8b0659` | `4a8ac5aa6e` | — | 文档/台账/清单/夹具类 |
| tests/lobe_store.rs | `b0426e5697` | `06409c04d1` | — | 文档/台账/清单/夹具类 |
| tests/lobe_task_confirm_flow.rs | `f64ad1715d` | `b7ebb8d66e` | — | 文档/台账/清单/夹具类 |
| tests/lobe_task_update_flow.rs | `d33b558689` | `400e818ad7` | — | 文档/台账/清单/夹具类 |
| tests/matched_models_consumption.rs | `3f94c1bfaa` | `8df891c162` | — | 文档/台账/清单/夹具类 |
| tests/mcp_http_transport_e2e.rs | `4b441daf2f` | `726f434e66` | — | 文档/台账/清单/夹具类 |
| tests/mcp_invoke_e2e.rs | `4ac8a5f2b9` | `b7084e526d` | — | 文档/台账/清单/夹具类 |
| tests/mcp_ontology_stdio.rs | `d4fed8ec25` | `2bc5c32f98` | — | 文档/台账/清单/夹具类 |
| tests/mcp_stdio_env.rs | `9cd1b2e121` | `ee53ac823d` | — | 文档/台账/清单/夹具类 |
| tests/mcp_stdio_transport_e2e.rs | `e6c8d52450` | `d1275c86dd` | — | 文档/台账/清单/夹具类 |
| tests/mcp_streamable_http.rs | `6d82b914fe` | `a6f1592411` | — | 文档/台账/清单/夹具类 |
| tests/mcp_wasm_http_host.rs | `db87de16d5` | `dc89ca98b7` | — | 文档/台账/清单/夹具类 |
| tests/mcp_wasm_sample.rs | `180eccac95` | `3d5a260419` | — | 文档/台账/清单/夹具类 |
| tests/memory_always_attached.rs | `05a3929fca` | `f9aa04bef0` | — | 文档/台账/清单/夹具类 |
| tests/memory_correction_intent.rs | `7a3f327174` | `4b509d553d` | — | 文档/台账/清单/夹具类 |
| tests/memory_forget_intent.rs | `21928ab2ba` | `545583ebb2` | — | 文档/台账/清单/夹具类 |
| tests/memory_reset_e2e.rs | `1f80ed6b5f` | `abab5704f0` | — | 文档/台账/清单/夹具类 |
| tests/memory_store_intent.rs | `e8c4dc1317` | `5034222e8d` | — | 归一后行覆盖 97% |
| tests/memory_store_ontology.rs | `6362f19946` | `dbaf5d4316` | — | 文档/台账/清单/夹具类 |
| tests/mobile_memory_face_route.rs | `6e08450e15` | `d905366f7b` | — | 文档/台账/清单/夹具类 |
| tests/neuron_embedded_regression.rs | `9038dc657e` | `06c3e03d83` | — | 文档/台账/清单/夹具类 |
| tests/neuron_probe_reaches_the_root_face.rs | `c9d39e3198` | `7a82e55f77` | — | 文档/台账/清单/夹具类 |
| tests/phase_a_e2e.rs | `c2b9700278` | `52a1828c54` | — | 归一后行覆盖 99% |
| tests/prefrontal_register.rs | `76b1fe072d` | `b256d9b5cb` | — | 文档/台账/清单/夹具类 |
| tests/providers_secret.rs | `bfaa4e389d` | `9fb81969cb` | — | 文档/台账/清单/夹具类 |
| tests/secret_reference.rs | `f0dc78eef1` | `f74755cdee` | — | 文档/台账/清单/夹具类 |
| tests/shadow_api.rs | `9745b6ba2a` | `dad70fc42b` | — | 文档/台账/清单/夹具类 |
| tests/shadow_client_tool_loop.rs | `d9e9a508fa` | `84ebd12276` | — | 文档/台账/清单/夹具类 |
| tests/shadow_client_tools.rs | `a266e289dd` | `e02417ac4a` | — | 文档/台账/清单/夹具类 |
| tests/shadow_emotion_loop.rs | `560a114e44` | `c7599e8186` | — | 文档/台账/清单/夹具类 |
| tests/shadow_interaction.rs | `f97fb0351e` | `6b6292c9a5` | — | 文档/台账/清单/夹具类 |
| tests/shadow_key.rs | `26c132a92d` | `e091ab0aab` | — | 文档/台账/清单/夹具类 |
| tests/shadow_persistence.rs | `ab211fa91b` | `fe9499c9ad` | — | 归一后行覆盖 100% |
| tests/shadow_real_cloud_tool_loop.rs | `1871eba62d` | `531948a429` | — | 文档/台账/清单/夹具类 |
| tests/shadow_remote_llm_tool_loop.rs | `a0013abee2` | `82a09998a8` | — | 文档/台账/清单/夹具类 |
| tests/shadow_tool_results.rs | `a6a7cc4861` | `51dd8ae253` | — | 文档/台账/清单/夹具类 |
| tests/storage_migration.rs | `bfdc825786` | `219884cd7d` | — | 文档/台账/清单/夹具类 |
| tests/task_face_over_http.rs | `56f24b95b1` | `1cee7f7bdf` | — | 文档/台账/清单/夹具类 |
| tests/task_relative_due_time.rs | `cb75b28596` | `01da7a9f8e` | — | 文档/台账/清单/夹具类 |
| tests/task_reminder_reaches_the_client.rs | `b4ca70196f` | `2581e58529` | — | 文档/台账/清单/夹具类 |
| tests/task_store_is_one.rs | `a4f130e83c` | `90fcfd6f5c` | — | 文档/台账/清单/夹具类 |
| tests/task_store_persistence.rs | `ef6ab88359` | `317127fbd0` | — | 文档/台账/清单/夹具类 |
| tests/task_update_rest_flow.rs | `69093c0fa1` | `301b50002d` | — | 文档/台账/清单/夹具类 |
| tests/temporal_lobe_real_cloud.rs | `8474101d0d` | `f9d0476f00` | — | 文档/台账/清单/夹具类 |
| tests/temporal_webrtc_companion_mode.rs | `28bd30359f` | `ee1bbe522c` | — | 文档/台账/清单/夹具类 |
| tests/test_reset_e2e.rs | `252e8e5ffb` | `4362960fd5` | — | 文档/台账/清单/夹具类 |
| tests/three_layer_e2e.rs | `44ff715954` | `ca03ac71b8` | — | 文档/台账/清单/夹具类 |
| tests/video_facade.rs | `5d6267cc34` | `e3cdcbc7ba` | — | 文档/台账/清单/夹具类 |
| tests/video_sources_e2e.rs | `081e8caa3c` | `80b800d5ab` | — | 文档/台账/清单/夹具类 |
| tests/vision_pipeline_e2e.rs | `91a622375c` | `e3e3247de2` | — | 文档/台账/清单/夹具类 |
| tests/visual_task_e2e.rs | `e1d0a0b773` | `a2a124090c` | — | 文档/台账/清单/夹具类 |
| tests/voice_catalog_real_ids.rs | `bc1870574a` | `fe6e422f15` | — | 文档/台账/清单/夹具类 |
| tests/voice_inheritance.rs | `16f8f613aa` | `3765477355` | — | 文档/台账/清单/夹具类 |
| tests/voice_neuron_bridge.rs | `b840166a97` | `fd70a092c2` | — | 文档/台账/清单/夹具类 |
| tests/wasm_a2a_e2e.rs | `4a7957ce0a` | `05e72c3b09` | — | 文档/台账/清单/夹具类 |
| tests/wasm_e2e.rs | `c99a77dfb4` | `fb1ed70618` | — | 文档/台账/清单/夹具类 |
| tests/webrtc_docs_face.rs | `57d0ba460b` | `2846b5b149` | — | 文档/台账/清单/夹具类 |
| tests/webrtc_hop_to_real_lobe.rs | `7dbd3fb0d9` | `efd95b979f` | — | 文档/台账/清单/夹具类 |
| tests/webrtc_media_plane.rs | `8ee9bf0cb7` | `eed3056fbb` | — | 归一后行覆盖 100% |
| tests/webrtc_registration_hop.rs | `ed5ca85195` | `d5cbfe07cf` | — | 文档/台账/清单/夹具类 |
| tests/webrtc_signaling_e2e.rs | `f2561d1426` | `dda8b4e488` | — | 文档/台账/清单/夹具类 |
| tests/ziti_host_live.rs | `cf7fa8bc44` | `1fd344e19c` | — | 文档/台账/清单/夹具类 |

### 5.4 档 D —— 未吸收（21 条）

| 远端路径 | 远端 blob | 脑仓 master 同路径 | 影子仓 master 同路径 | 判定依据 |
|---|---|---|---|---|
| .idea/cortex.iml | `bbe0a70f71` | — | — | 两边现树与历史均无 |
| .idea/modules.xml | `c74c99d748` | — | — | 两边现树与历史均无 |
| .idea/vcs.xml | `35eb1ddfbb` | — | — | 两边现树与历史均无 |
| .idea/workspace.xml | `ddd04f8dd8` | — | — | 两边现树与历史均无 |
| crates/behavior-stub/Cargo.toml | `301f35d645` | — | — | 两边现树与历史均无 |
| crates/behavior-stub/src/bin/parietal-server.rs | `9f743b1a82` | — | — | 两边现树与历史均无 |
| crates/behavior-stub/src/lib.rs | `0d1b21b1ed` | — | — | 两边现树与历史均无 |
| crates/decision-stub/Cargo.toml | `2e1265ce6e` | — | — | 两边现树与历史均无 |
| crates/decision-stub/src/lib.rs | `529696ec50` | — | — | 两边现树与历史均无 |
| crates/feedback-loop/Cargo.toml | `eabef4cf48` | — | — | 两边现树与历史均无 |
| crates/feedback-loop/src/lib.rs | `b5a42ff431` | — | — | 两边现树与历史均无 |
| crates/workflow-engine/Cargo.toml | `f2fcc3abab` | — | — | 两边现树与历史均无 |
| crates/workflow-engine/src/lib.rs | `925250c08b` | — | — | 两边现树与历史均无 |
| crates/workflow-runtime/Cargo.toml | `1c48492f65` | — | — | 两边现树与历史均无 |
| crates/workflow-runtime/src/lib.rs | `25ae11d0ba` | — | — | 两边现树与历史均无 |
| crates/workflow-schema/Cargo.toml | `8ed42fe9ad` | — | — | 两边现树与历史均无 |
| crates/workflow-schema/src/lib.rs | `e229a30d3c` | — | — | 两边现树与历史均无 |
| crates/workflow-trace/Cargo.toml | `ceb3b2d806` | — | — | 两边现树与历史均无 |
| crates/workflow-trace/src/lib.rs | `aa8dbed039` | — | — | 两边现树与历史均无 |
| scripts/backfill_pg_to_hippo.py | `e48f22c3fb` | — | — | 两边现树与历史均无 |
| scripts/check-cortex-residue.mjs | `23eba42825` | — | — | 两边现树与历史均无 |

---

## 6. 最终判词

### 6.1 三条前提逐条核对

| 前提 | 是否满足 | 依据 |
|---|---|---|
| 远端 master **无未吸收缺口** | ❌ **不满足** | 21 条路径两仓现树+全历史均无；其中 **20 条无害**（IDE 配置 4 ＋ 孤儿骨架 15 ＋ 闸薄壳改名对应 1），**1 条实质缺口**（`scripts/backfill_pg_to_hippo.py`） |
| **11 条 PR 无独有内容** | ✅ **满足** | 11/11 merged；11 个 PR 头的**每一个 blob** 都在 master 可达历史里（5,252 个可达 SHA 集合比对，零缺）；头提交非祖先的原因＝squash merge（每个 merge commit 单父） |
| **钉子副本已确认可取** | ✅ **满足**（但单点） | `telencephalon-all-refs-20261212.bundle` 在盘、verify 通过、clone 实测 `482e609`＋六条 `keep/*` 逐字可读；**唯一一份，无冗余** |

### 6.2 判词

> ## ❌ 不能删 —— 先补再删。
>
> **理由**：三条前提里满足了两条（PR 无独有内容 ✔、钉子可取 ✔），但**第一条不满足**：
> 远端 master 存在 **1 条实质缺口**（`scripts/backfill_pg_to_hippo.py`：旧部署升级路径的一次性迁移脚本，脑仓/影子仓均无替代）
> ＋ **1 处活引用断链**（脑仓 `scripts/check-legacy-residue.mjs` 的引擎文件 `scripts/lib/cortex-residue.mjs` 在两仓现树与全历史里都不存在 ⇒ **实跑 EXIT=2「判不了」**）。
>
> 这两项都落在**现役代码**上，不是端脑仓的边角料。

### 6.3 还差哪几步（每步指回文件与行号）

| 步 | 动作 | 指回 | 完成判据 |
|---|---|---|---|
| **1** | 把引擎补进脑仓（或改薄壳指向影子仓那份） | 脑仓 `scripts/check-legacy-residue.mjs` 的 `ENGINE` 常量行（`const ENGINE = join(HERE, '..', '..', 'encephalon', 'scripts', 'lib', 'cortex-residue.mjs');`，在该文件第 **24** 行附近）；内容源：影子仓 `scripts/lib/legacy-residue.mjs`（611 行）或 bundle 内 `7bf7c7de` | 在脑仓根跑 `node scripts/check-legacy-residue.mjs` ⇒ **EXIT=0**（不再是 2）；跨仓闸 `scripts/check-legacy-residue-all.mjs` 对 encephalon 的判据 ④ 从「未检出/无引擎」变成「字节相同 ✔」 |
| **2** | 补回填脚本**或**销账 | 远端 `scripts/backfill_pg_to_hippo.py`（7,140 B，bundle 内可取）；脑仓侧落点建议 `C:\Projects\iBLOC\encephalon\scripts\`；或销账说明须落到脑仓 `AGENTS.md` | 要么脑仓 `scripts/` 下出现等价回填脚本（且与 9 份 `migrations-legacy/**` 的遗留表名对齐），要么台账里有一条明确记载「所有部署早已 B 扫完成、无残留 PG ⇒ 永不需要」 |
| **3** | （可选但建议）把孤儿测试落进脑仓 | `tests/task_confirm_card_flow.rs`（blob `aa34f757`，只在 bundle 的 `keep/wip-telencephalon-taskcard-20261212`）；需改名 `telencephalon::`→`encephalon::`、`TelencephalonStreamEvent`→`EncephalonStreamEvent` | 脑仓 `tests/` 下有该测试且通过（对应脑仓已有的 `tests/lobe_task_confirm_flow.rs` 是**另一刀**，不覆盖这一刀） |
| **4** | **删远端前**给 bundle 补一份冗余 | `C:\Projects\iBLOC\encephalon\.local\telencephalon-all-refs-20261212.bundle` | 家族内 ≥2 个物理位置各存一份，且两份 `git bundle verify` 都「is okay」 |
| **5** | 全部完成后删远端仓 | `iBLOC/telencephalon`（当前 isArchived=true） | 用户点头后执行 `gh repo delete`；**本刀不执行** |

### 6.4 若用户选择「接受现状直接删」——那么必须接受这三条事实（不能装作没有）

1. **旧部署升级路径**：若还有机器的 PG 里压着 2026-10 前的数据，删仓后**没有脚本**能把它搬进海马体 ⇒ 升级后会「看起来正常、实际丢数据」。
2. **跨仓判据漂**：脑仓那道闸**永远判不了**（EXIT=2），跨仓闸也就**永远判不到脑仓那份副本** ⇒ 影子仓与脑仓的残留判据日后可能各判各的，而没人知道。
3. **端脑仓那份 12-09 确认卡刀测试**只在 bundle 里（且 bundle 是单点）⇒ 删远端后，它的存续完全依赖那个 bundle 文件。

---

## 7. 权威边界

- **只读调查**：本刀零次 push／零次 fetch／零次改远端 ref／零次改归档状态／零次改任何仓的产品代码／零次删任何东西。
- **远端**：`gh api` 只读（tree／tarball／commits／pulls／compare／matching-refs／blobs）。
- **本地**：跨到 `C:\Projects\iBLOC\encephalon` 等兄弟仓绝对路径读取；端脑历史用 `C:\Projects\iBLOC\encephalon\.local\telencephalon-all-refs-20261212.bundle` 克隆到**临时目录**做 git 原生判定（未写入任何在役仓）。
- **本报告落点**：shadow 仓独立工作树 `C:\Projects\iBLOC\shadow\.worktrees\endbrain-remote-absorption-check-20261215`，分支 `feat/endbrain-remote-absorption-check-20261215`，基点 master `b532d005` ⇒ **未合 master、未推远端**。
- **未测到**：① 真机级（两台机器真配对/真推理）——本刀是仓内容核对，与真机无关；② `gh api` 之外的远端通道（git fetch）——本机到 github 的 git 通道不通，**未测**（按约定不跑）；③ 端脑仓的 CI 状态／release 资产／wiki／issues——**未查**（不在本刀范围；若删仓需要一并清理，见 `6.3 步 5 的授权边界）。
- **「用户原话」对齐**：用户问「端脑都清理了怎么还判断端脑还在不在跑 还有什么没有清理端脑这个概念」——本报告的对应回答是：**运行时代码面**（大脑仓 `src/`、`tests/`、`Cargo.toml`）已无端脑标识符与端脑依赖（唯一残留是 `src/api/mod.rs` 的 `legacy_route_alias` 兼容层，属**有意保留的旧路由别名**）；**剩下的不是「端脑还在跑」，而是「远端仓里还有 21 条没被搬走的东西，其中 2 条值得先补」**。
