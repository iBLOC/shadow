# 叶区 WASM 试点第一刀 —— 第一个 WASM 化叶区的行号级落点 ＋ 闸三态口径

> 2026-12-22 ｜ 承 `2026-12-22-leaf-wasm-pilot-a-frequency-and-abi.md`（第一刀架构件）｜ 本件只描述**已提交**的行为与**行号级落点建议**；未跑项一律写「未测到 ＋ 缺什么数据」。

## ❶ 这件解决什么

第一刀把「频次」从口号变成**可机判**（频次观测面 ＋ 读数端点 ＋ 13 条判据闸）。但「**低频**」具体指哪几个叶区，到今天仍是**静态排序**，不是实测结论。
⇒ ⇒ 本件把那一格钉到**行号**：哪个叶区、哪几行是纯决策、哪几行必须留宿主、组件 ABI 是什么、判据怎么跑、闸的三态怎么读。

⚠️ **事实先说清**：频次观测面这一刀**刚落地**，**没有任何真机读数** ⇒ ⇒ **频次真值未测到** ⇒ ⇒ 本件里的「候选」是**候选**，不是结论。

## ❷ 低频叶区候选 3 个（行号级｜读数面：`/api/encephalon/admin/lobes/frequency`｜⚠️ 频次真值**未测到**，缺什么数据见 ❼❶）

排序口径＝**静态耦合面 ＋ 代码面体量 ＋ 宿主能力面**（**不是实测频次**）。行号取自脑仓工作树（`src/lobes/scheduler.rs` 308 行、`src/lobes/task_store.rs` 1869 行、`src/lobes/mod.rs`）。

### ❷❶ 候选一（首选）：提醒调度器 —— `src/lobes/scheduler.rs`

| 段 | 行号 | 内容 | 归属 |
|---|---|---|---|
| 该提醒 | `:132` | `for task in task_store.get_tasks_needing_reminder().await` | **搬进组件**（纯决策） |
| 已过期 | `:154` | `for task in task_store.get_due_tasks().await` | **搬进组件**（纯决策） |
| 待确认 | `:180` | `for task in task_store.list_tasks(None).await` | **搬进组件**（纯决策） |
| 收件箱去重 ＋ 广播 | `:147` ／ `:169` ／ `:191` | `inbox.push_once(draft, &key)` ＋ `notification_tx.send(n)` | **留宿主**（副作用 ＋ 宿主能力） |
| 状态变更 | `:175` | `task_store.update_task_status(&task.id, TaskStatus::Overdue)` | **留宿主**（写状态） |
| 定时驱动 | `:113` ／ `:129` | `tokio::time::sleep(...)` ＋ `interval.tick().await` | **留宿主**（宿主能力） |

⇒ ⇒ **组件 ABI 收窄到一句：输入一个任务数组 → 输出三组提醒清单**（纯函数、零宿主能力、零 IO）。

⇒ ⇒ **两格拦路石**：
① **推模型** —— wasm 组件**不会自己 tick** ⇒ ⇒ 宿主必须新增一处「定时驱动 tick」；
② **宿主内部类型过不去** —— `Arc<TaskStore>` ／ `Arc<NotificationInbox>` 带 `tokio::sync::RwLock` ⇒ ⇒ 不可能直接跨边界 ⇒ ⇒ 走「**宿主筛选后灌输入**」这条路。

### ❷❷ 候选二：任务库 —— `src/lobes/task_store.rs`

`Task` `:15`｜`TaskStore` `:175`｜`list_tasks` `:461`｜`get_due_tasks` `:476`｜`get_tasks_needing_reminder` `:491`｜`update_task_status` `:516`。

⚠️ **它不是叶区** ⇒ ⇒ 把它做成组件＝**新增语义** ⇒ ⇒ 排第二。

### ❷❸ 候选三（明确排最后）：枕叶／顶叶的内嵌壳 —— `src/lobes/mod.rs`

`:4106` ＝ `impl NativeLobe for OccipitalLobe`｜`:4200` ＝ `impl NativeLobe for ParietalLobe`。
**薄适配器** ⇒ ⇒ 做了没增量 ⇒ ⇒ 排最后。

### ❷❹ 工作量级 ≈ **4–8 人日（推算，未实测）**

组件侧 1–2 ＋ 宿主侧 1–2 ＋ 打包安装 0.5–1 ＋ 判据 0.5–1 ＋ 真机端到端 1–2。
对照：P2 本体（scheduler ＋ task_store **两个一起做**）是 8–12 ⇒ ⇒ 只做 scheduler 一枚落在那一档下沿是合理的。

## ❸ 「低频」这一格以后怎么读（把口号变成机判）

| 环节 | 落点 |
|---|---|
| 写入口 | synapse `src/lobe/frequency.rs` 的 `record()`（**返回 `()`** ⇒ 观测不可能让业务失败） |
| 接线（**三处真实派发 seam**） | 脑仓 `src/flow/adapter/lobe_dispatch.rs:67`（工作流面）／`src/lobes/mod.rs:2030`（按 skill 派发）／`src/api/shadow.rs:1343`（对话主路径）—— 三处都有 `LobeRecord.name` ⇒ ⇒ 键是**叶区名** |
| 读出口 | synapse `snapshot()` ／ `get()`（**没被叫过返回 `None`，不是 0**）／`snapshot_json()` |
| 读数端点 | 脑仓 **`GET /api/encephalon/admin/lobes/frequency`** —— `src/api/lobe_frequency.rs:36-42`（路由）／`:51`（处理器） |

⇒ ⇒ **两步复核法**：① 取数前读一次；② 手工派发一次后再读一次 ⇒ ⇒ **第 4 步复核不成立 ⇒ 那枚候选就不成立**。
⇒ ⇒ 「没埋到」与「零次」分得开（`get()` 给 `None`）⇒ ⇒ **不许把没读数写成「低频」**。

⚠️ **两个已知边界**：① 频次表是**进程内**计数 ⇒ ⇒ **重启归零**；② 它是**大脑派发侧**的频次 ⇒ ⇒ **不许当成「全家频次」**（独立进程叶区自己的 counter 在它们自己的进程里）。

## ❹ 闸三态读数（怎么读、当前在哪态）

判据闸：`scripts/check-leaf-wasm-pilot.mjs`（13 条 ＋ 13 枚对抗式变异自检）⇒ ⇒ **退出码＝0 绿 ／ 1 红 ／ 2 判不了**（`scripts/check-leaf-wasm-pilot.mjs:45`）。

| 态 | 退出码 | 含义 | 产物里长什么样 |
|---|---|---|---|
| **绿** | `0` | 13 条判据全过 | 末行 `LEAF_WASM_PILOT 13/13` ＋ 退出码 0 |
| **红** | `1` | 至少一条判据不成立 | 逐条 `✗` ＋ 末行 `阻断：N 条判据红` |
| **判不了** | `2` | **读不到**（兄弟仓／基点读不到）⇒ ⇒ **≠ 没问题** | 末行 `❌ 判不了（退出码 2）：……`（兄弟仓／基点各一句） |

### ❹❶ 红态的两族（缺一不可）

**A 族 7 条＝「静默接受不兼容组件」**（`A01` 握手本体在位／`A02` 两档不兼容可判／`A03` 装载前接线／`A04` 值段接线／`A05` 安装面先握手后落库／`A06` 拒绝可读／`A07` 客侧过得了握手）
　　⇒ ⇒ 用户 2026-12-11 逐字定过：**不兼容组件要明确拒绝，而不是静默少一个叶区** ⇒ ⇒ 这一族红＝「失败长得像成功」。
**B 族 6 条＝「虚报低频」**（`B01` 频次面在位／`B02` 频次面导出／`B03` 频次面记四件事／`B04` 接线在真实派发 seam／`B05` 读数面存在／`B06` 低频断言有数据来源或显式未测到）
　　⇒ ⇒ 没有埋点／没有数据却宣称某叶区低频 ⇒ ⇒ **「虚报低频」是红态第二类**，与 A 族并列。

### ❹❷ 当前态

**绿** —— 13/13 `EXIT=0`｜变异自检 13/13 `EXIT=0`｜跨仓 ABI 握手闸 11/11 `EXIT=0`｜台账三闸：圈码 `EXIT=0`（三面各 **1250** 条、零违规）／可读性 `EXIT=0`（三面 6/6）／替换字符 `EXIT=0`（提交树面检出 **37** 处 ／ 基线登记 **37** 处 ／ **未登记 0 处** ⇒ ⇒ 那 3 处已被并进 master 的登记刀销掉 ⇒ ⇒ 本刀零新增）。

### ❹❸ 怎么跑（判据级）

```
# 闸（绿/红/判不了三态）
node scripts/check-leaf-wasm-pilot.mjs --synapse <synapse 目录> --encephalon <encephalon 目录> --mcp-wasm <mcp-wasm 目录>
# 变异自检（13 枚对抗式变异必须全被逮到）
node scripts/check-leaf-wasm-pilot.mjs --synapse <…> --encephalon <…> --mcp-wasm <…> --self-test
```

⚠️ **读不到 ≠ 没问题**：兄弟仓缺一个 ⇒ ⇒ 退出码 **2**（不许退化成判红）；基点 commit 解析不到 ⇒ ⇒ 退出码 **2**（否则文档面变空 ⇒ `B06` 恒绿 ⇒ **尺子失明比红更危险**）。

## ❺ 编译级读数的现状（据实，不许当既定事实引用）

- **`synapse` 那半边：已绿**（本刀那一笔 `dc1a079` **已被 cherry-pick 推上远端**＝远端 `acc7671`，逐字等价）：`src/wasm/abi.rs` 对上 wasmtime 50 的真 API —— `params()`／`results()` 返回迭代器 ⇒ 先 collect 成 `Vec`；`ValType` 不再实现 `PartialEq` ⇒ 改用它自带的 `eq`）⇒ ⇒ **`cargo check --offline -j 1` `EXIT=0`**（12.24s，0 error；4 条 warning 是既有的 `mut`／未用依赖类）。
　　⚠️ **已推远端（合线刀把那笔 cherry-pick 上去的）** —— `synapse` 的 `origin/master` ＝ `66b5c9f`（合并提交 `6f4ec94`）⇒ ⇒ 实测 `git diff origin/master dc1a079 -- src/wasm/abi.rs` **为空**（逐字等价）｜编译级读数＝**合线刀那一刀记的**：`cargo check --offline -j 1` EXIT=0 ＋ `--workspace` EXIT=0。
- **`encephalon` 那半边**：**编译级／单测级未测到** —— 缺什么数据：一次 `cargo check -p encephalon --lib`（编译级）＋ 一次 `cargo test -p encephalon --lib -j 1`（单测级）；补测条件＝ `cargo`／`rustc` ＝ 0 **且**空闲内存 ≥ 2048 MB **且** C 盘 ≥ 100 GiB ⇒ ⇒ **等那把合线刀让出编译窗口后再取**（不许与它并发开编）。

## ❻ 移动端口径（不在本件展开）

移动端支持矩阵（能不能装／能不能跑／依据与缺口）见 `2026-12-22-leaf-wasm-mobile-support.md` ⇒ ⇒ **第一个 WASM 化叶区落地时必须照那份矩阵逐端核**（Android arm64 可装可跑；armv7 不能装也不能跑）。

## ❼ 仍然欠着的（照旧如实记）

❶ **频次真值未测到** —— 缺一个观测窗（≥ 1 天且含一次真实提醒）＋ 读数面两次读数（取数前／手工派发后）⇒ ⇒ **候选 ≠ 结论**。
❷ **wasm 组件端到端未测到** —— 缺 `wasm32-unknown-unknown` target ＋ 一枚符合 ABI v1 的真组件 ＋ 一台 arm64 真机。
❸ **`encephalon` 编译级／单测级未测到**（见 ❺）。
❹ **整仓（`--workspace`）编译级未测到** —— 本刀读数取的是根包 ＋ 兄弟仓的 path 修正面；工作区成员（`crates/privacy`／`crates/modalities`／`crates/languages`）另需一次 `--workspace` 读数。
❺ **CI 级（远端 Actions）**：shadow 半边已上远端（workflow `leaf-wasm-pilot.yml`）⇒ ⇒ 远端读数等它跑完；synapse／encephalon 半边未推 ⇒ ⇒ 远端读数未测到。
