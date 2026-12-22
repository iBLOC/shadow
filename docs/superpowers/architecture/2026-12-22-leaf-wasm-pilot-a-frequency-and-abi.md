# 叶区 WASM 试点·第一刀（A 档两格）：频次埋点面 ＋ ABI 握手现状 ＋ 试点候选清单（2026-12-22）

> 信封：epoch=2026-12-22 | authority=measured | scope=project | source=事项「叶区 WASM 化试点」第一刀（A 档两格：频次埋点 ＋ ABI 握手落地） | 改动=**三仓各一支分支**〔shadow：新判据闸 ＋ 新 workflow ＋ 本件 ＋ 父仓台账｜synapse：新增频次面 ＋ 同号台账｜encephalon：三处派发 seam 接线 ＋ 读数端点 ＋ 安装面顺序〕—— 未改任何产品版本号｜未删任何闸｜未改弱任何既有闸｜**各仓主检出的在飞面一字未碰** | 读数=见 §7 | status=active | supersedes=none

## 0. 一句话结论（先给答案）

**A 档两格都落完了。**

1. **频次埋点**：synapse 新增一张进程内频次表（`src/lobe/frequency.rs`），encephalon 三处**真实派发 seam** 接线，读数面是 `GET /api/encephalon/admin/lobes/frequency`（门型表零改动）。
2. **ABI 握手 ＝ 早已做**（`synapse/src/wasm/abi.rs` ＋ 装载／执行／安装三处接线 ＋ 已有跨仓闸 11 判据）⇒ ⇒ **不另起第二套**；本刀只补它最后一个真缺口——安装面「先落库后握手」改成「先握手后落库」。

**判据闸 13 条三态齐**：改后 **13/13 绿（EXIT=0）**｜改前 **7/13（6 条红，EXIT=1）**｜自检 **13/13 枚对抗式变异全被逮到（EXIT=0）**。

**试点候选 3 个；第一个真正 WASM 化叶区 ＝ 提醒调度器（scheduler）**，行号级落点与工作量级见 §6。⚠️ **这一版候选是「代码面 ＋ 静态耦合面」排序，不是实测频次排序** —— 频次面这一刀刚落地，**还没有任何真机读数**（§5）。

## 1. 这一刀落了什么（三仓各一支分支）

### 1.1 改动清单（逐件带文件:行号）

| 仓 | 分支 | 落点 | 改了什么 |
|---|---|---|---|
| shadow | `feat/leaf-wasm-pilot-a-20261222` | `scripts/check-leaf-wasm-pilot.mjs`（**新增**） | 判据闸：13 条判据 ＋ 13 枚对抗式变异自检 ＋ 退出码 0/1/2 |
| shadow | 同上 | `.github/workflows/leaf-wasm-pilot.yml`（**新增**） | 接进 CI（跨仓闸 ⇒ 兄弟仓用 PAT 检出；缺钥匙当场红） |
| shadow | 同上 | `docs/superpowers/architecture/2026-12-22-leaf-wasm-pilot-a-frequency-and-abi.md`（**新增**＝本件） | 候选清单 ＋ 第一个 WASM 化叶区建议 ＋ 口径 |
| shadow | 同上 | `AGENTS.md` | 台账条目（父仓本） |
| synapse | `feat/lobe-freq-20261222` | `src/lobe/frequency.rs`（**新增**，230 行） | 频次面本体：写 `record`；读 `snapshot` / `get` / `snapshot_json` |
| synapse | 同上 | `src/lobe/mod.rs` | `pub mod frequency;`（不许写完不接线） |
| synapse | 同上 | `AGENTS.md` | 台账条目（**跨仓同号**） |
| encephalon | `feat/lobe-freq-20261222` | `src/flow/adapter/lobe_dispatch.rs:56-74` | 工作流派发 seam 接线 |
| encephalon | 同上 | `src/lobes/mod.rs:1984-2037` | 按 skill 派发 seam 接线 |
| encephalon | 同上 | `src/api/shadow.rs:1336-1347` | 对话主路径 seam 接线 |
| encephalon | 同上 | `src/api/lobe_frequency.rs`（**新增**） | 读数端点 `GET /api/encephalon/admin/lobes/frequency` |
| encephalon | 同上 | `src/api/mod.rs` | 端点挂进 router |
| encephalon | 同上 | `src/api/wasm_install.rs:285-331` | **ABI 真缺口**：握手提到落库之前 |

### 1.2 「零业务语义」这一条不是承诺，是**类型层面**成立的

- `synapse/src/lobe/frequency.rs:97` `pub fn record(lobe: &str, duration_ms: u64, ok: bool)` —— **返回 `()`** ⇒ ⇒ 调用方**不可能**因为观测而失败。
- 锁中毒不许传播成 panic：`:98` 用 `unwrap_or_else(|e| e.into_inner())` 把中毒的锁**取回来**（数据仍在里面）⇒ ⇒ 观测丢一条，业务不受影响。
- 三处 seam 的**错误映射段一字未动**（对话主路径 `src/api/shadow.rs:1349` 起的 `map_err` 原样保留；派发面 `src/lobes/mod.rs:2035` 的 `result?` 原样保留）⇒ ⇒ **错误照样按原样冒上去**，不被吞、不被改写。
- 零新增依赖：只用 `std::collections::BTreeMap` ＋ `std::sync::{Mutex, OnceLock}` ＋ `std::time`（`frequency.rs:34-36`）⇒ ⇒ 家族依赖图零变化。

### 1.3 三处 seam 为什么是这三处

判据是「**真实派发路径**」而不是「测试里」——三处都能拿到精确的叶区名（`LobeRecord.name`）：

| seam | 文件:行 | 覆盖的是哪条路 | 叶区名从哪来 |
|---|---|---|---|
| 工作流派发 | `src/flow/adapter/lobe_dispatch.rs:60-71` | flow 节点调叶区 | `target.name`（`LobeRecord`） |
| 按 skill 派发 | `src/lobes/mod.rs:1984-2034` | 大脑按 skill 找叶区再发 | `target.name`（`find_by_skill` 命中的那条记录） |
| 对话主路径 | `src/api/shadow.rs:1336-1347` | 用户在对话里叫叶区 | `target.name` |

⚠️ **键是「叶区名」不是「skill 名」** ⇒ ⇒ 回答的是「**哪个叶区**被叫了多少次」，这正是「谁值得先 WASM 化」要问的那个问题（`frequency.rs:24-27`）。

## 2. 频次埋点面：读数面在哪、口径是什么、怎么用

### 2.1 表本体（synapse 侧，跨叶区可比的那一格）

`synapse/src/lobe/frequency.rs`（230 行，含 5 枚单测）：

- 一行读数 = `LobeFrequency`（`:47-53`）：`calls`／`errors`／`last_called_at_ms`／`last_duration_ms`／`total_duration_ms`；`average_duration_ms()`（`:57`）是 `total_duration_ms / calls`，**调用次数为 0 时给 0**（不是除零）。
- 唯一写入口 `record()`（`:97`）；读出口 `snapshot()`（`:110`，按叶区名**字典序** ⇒ 快照稳定可逐字比对）／`get()`（`:116`，**没被叫过返回 `None`**，不是 0 值，避免「没被叫过」与「零次」混淆）／`snapshot_json()`（`:125`，机器可读形状固定）。
- 全局表是 `OnceLock<Mutex<BTreeMap<String, LobeFrequency>>>`（`:71`）⇒ ⇒ **一个进程一张表**。

### 2.2 读数面（HTTP）

`GET /api/encephalon/admin/lobes/frequency`（`encephalon/src/api/lobe_frequency.rs:36-42`）：

- 响应含 `count`／`lobes[]`（每行 `lobe`／`calls`／`errors`／`last_called_at_ms`／`last_duration_ms`／`total_duration_ms`／`average_duration_ms`）／`scope`／`unit`（`:81-94`）。
- **门型表一个字未改** —— `/api/encephalon/admin/*` 在 `door_policy.txt` 里已是 admin 域 ⇒ ⇒ 本路由**自动落在这把门下**（`lobe_frequency.rs:12-16`）⇒ ⇒ 零新增开口、零「新增路由默认关」的风险。
- **口径写进响应**（`:84-85` 的 `scope` 字段）⇒ ⇒ 读的人**不必猜「这是哪一张表」**。

### 2.3 ⚠️ 这一面读的是**哪一张表**（必须说清，否则读数会互相打架）

- 这一面读的是**这一个大脑进程**的**派发侧**计数（进程内内存表 ⇒ **重启归零**）。
- 独立进程叶区（temporal／amygdala／occipital／parietal）自己的 Prometheus counter 在**它们自己的进程**里（各自 `metrics_exporter.rs`）⇒ ⇒ 要拼「全家频次」得各自导出 ⇒ ⇒ **不许把这一面当成全家频次**。
- 家族里**没有 scraper、没有 dashboard**（grafana／prometheus.yml 全家族零命中，复核件 §3.3❹）⇒ ⇒ 这一面**不是**聚合点，是**大脑侧派发**的那一面。

### 2.4 怎么用这份数据挑出低频叶区（读数面：`/api/encephalon/admin/lobes/frequency`）

**一句可执行判据**（四步，缺一步就不成立）：

1. **取数**：带 admin token 打 `GET /api/encephalon/admin/lobes/frequency` ⇒ ⇒ 拿到一个观测窗内的频次快照（表本体：`synapse/src/lobe/frequency.rs`）。
2. **排序**：按 `calls` **升序**排 ⇒ ⇒ 取前几名。
3. **初筛**：取 `calls` 为 0 或最小的三枚 ⇒ ⇒ 它们是「这个观测窗里几乎没被叫过」的候选。
4. **复核（这一步最要紧，不许跳）**：**手工派发一次**那个叶区 ⇒ ⇒ 再读一次面 ⇒ ⇒ **`calls` 必须从 0 变 1** ⇒ ⇒ 才证明「没被叫过」是**真没被叫**，而不是「埋点没挂在真实路径上／观测窗太短／口径对不上」。

⚠️ **第 4 步不成立 ⇒ 那一枚就不成立** ⇒ ⇒ **不许拿「没被叫过」当低频的证据**（那正是 B 族判据要抓的「虚报低频」）。

### 2.5 这一刀之后，「低频」还剩多少没测到

| 缺口 | 状态 | 缺什么数据 | 从哪个面取 |
|---|---|---|---|
| 内嵌叶区的**实测调用量** | **未测到**（表刚落地，没有真机读数） | 一个观测窗（建议 ≥ 1 天且含一次真实提醒）的读数 | `/api/encephalon/admin/lobes/frequency`（本刀新增） |
| 「什么算**一次**调用」的口径 | **未测到 ＋ 缺什么数据** | 口径要定死：「一次派发 ＝ 一次 `record`」；跨叶区是否同一量纲需各仓自证 | 本刀取的是 `send_task` 一次 ＝ 一次 `record`（`lobe_dispatch.rs:66-71`） |
| 频次读数的**时间窗与可复现性** | **未测到 ＋ 缺什么数据** | 表在内存里 ⇒ **重启归零** ⇒ ⇒ 跨重启不可比；需要落盘或外部抓取才谈得上「时间窗」 | 表本体 `synapse/src/lobe/frequency.rs`（本刀**未**做落盘——本刀只做「谁被叫过」的观测，不做持久化） |
| 频次的**权威聚合点** | **未测到 ＋ 缺什么数据** | 四个独立进程叶区的 `/metrics` 分散在不同端口 ⇒ ⇒ 拼全家要另起一格 | 复核件 §3.3❹（家族无 scraper／dashboard） |
| 「调度周期 ≠ 实测调用量」的区分 | **未测到 ＋ 缺什么数据** | 调度器「60 秒一 tick」是**设计周期**，不是实测量 | `src/lobes/scheduler.rs:113`（首个 tick 延后一周期）／`:129`（`interval.tick()`） |
| 叶区清单与频次**对齐到同一对象** | **未测到 ＋ 缺什么数据** | `LobeRecord` 无计数字段 ⇒ ⇒ 「本地有哪些叶区」与「它们多频繁被叫」仍对不上 | `src/registry/mod.rs`（本刀**未**扩该结构——不扩是刻意的：那一格会动注册表契约） |

## 3. ABI 现状判定：**早已做，不另起第二套**

### 3.1 实读结论（逐条带 file:line）

| 格 | 事实 | 证据 |
|---|---|---|
| 握手本体 | `SUPPORTED_ABI_VERSION = 1`；`ABI_VERSION_EXPORT = "synapse_abi_version"`；四档错误 `MissingExport`／`BadSignature`／`UnsupportedVersion`／`RuntimeUnavailable` | `synapse/src/wasm/abi.rs:28`／`:31`／`:35-44` |
| 静态段 | `check_exports`（装载时判：导出在不在、签名对不对） | `synapse/src/wasm/abi.rs:74-115` |
| 值段 | `check_version`（实例化后调它自报的数再比） | `synapse/src/wasm/abi.rs:120-143` |
| 装载路径接线 | `load_module_from_bytes` / `load_module_from_file` 都调 `abi::check_exports` | `synapse/src/wasm/runtime.rs:48`／`:53`／`:57`／`:60` |
| 握手接线 | `handshake()` 调 `abi::check_version` | `synapse/src/wasm/runtime.rs:73`／`:86` |
| 执行路径接线 | `execute_inner` 每次执行前再查一次版本 | `synapse/src/wasm/runtime.rs:192`／`:212` |
| 安装面接线 | 装的时候握手，不兼容 ⇒ 400 ＋ 一句可读原因 | `synapse/src/wasm/abi.rs:49-63`（`Display` 带 found／supported 两个数） |
| 客侧过得了握手 | 家族自产组件导出 `synapse_abi_version() -> i32 { 1 }` | `mcp-wasm/src/lib.rs:55-58` |
| 已有跨仓闸 | 11 条判据（本刀**不**重写它，只在它旁边再加一族） | `shadow/scripts/check-wasm-abi-handshake.mjs` |

⇒ ⇒ **判定：C ABI 版本握手 ＝ 已做** ⇒ ⇒ **不另起第二套**（家族纪律：同一族不许有两把尺子）。

### 3.2 复核件那一行已过期（据实更正，**不改史证**）

复核件（2026-12-21）§0 表里写「ABI 版本握手：**仍未做**（`synapse/src` 零命中）」——**那一行今天已过期**（握手实现已合入远端默认分支，见 §3.1）⇒ ⇒ 按家族纪律「改史＝把历史记录改假」，**复核件一个字不改**，更正只写在本件与台账。
（同一处更正也已被 2026-12-22 的移动端那件记过一遍，见 `docs/superpowers/architecture/2026-12-22-leaf-wasm-mobile-support.md` §1❷。）

### 3.3 本刀补的真缺口：安装面「先落库后握手」

**缺口**（2026-12-21 那刀把握手接进了安装面，但**位置在落库之后**）⇒ ⇒ 不兼容的镜像**已经被写进 DB 与 fs mirror** ⇒ ⇒ `list_installed_handler` 照样列出它 ⇒ ⇒ **仍是「静默接受」的变种**。

**修法**（`encephalon/src/api/wasm_install.rs`）：把整块握手**提到** `state.wasm_store.insert`（`:317`）与 `fs_mirror::write_mirror`（`:330`）**之前** ⇒ ⇒ 现在的顺序是 **握手（`:285-315`）→ 落库（`:317`）→ 落盘（`:330`）→ 注册叶区** ⇒ ⇒ 不兼容镜像**一个字节都写不进去**。

⚠️ **业务语义零变化**：握手成功的镜像走的后半段一字未改；握手失败的那一支**本来就会 400**（只是**现在早了一点**）⇒ ⇒ 唯一的差别是「不兼容的镜像不再残留在已装清单里」。

## 4. 试点候选清单（3 个）

### 4.1 排序口径（为什么这一版不是按实测频次排的）

复核件 §3.4 定的口径：「低频」今天只能靠**静态耦合面**判（不在热路径那六件宿主能力里），调用量维度**不可判定**。本刀把频次面落地了，但**读数要等真机**（§2.5）⇒ ⇒ 这一版候选是**「静态耦合面 ＋ 代码面体量 ＋ 宿主能力面」三样排序**。

⚠️ **这一版的低频叶区候选是「待实测的候选」，不是已证实的结论** —— 实测频次要从 `/api/encephalon/admin/lobes/frequency` 取（表本体 `synapse/src/lobe/frequency.rs`），本轮**未测到 ＋ 缺什么数据**见 §2.5。

### 4.2 候选 1：提醒调度器（scheduler）

- **在哪**：`encephalon/src/lobes/scheduler.rs`（308 行；实现体约 200 行，其余是 2 枚单测）。
- **它是什么**：提醒的**唯一触发源**（文件头逐字：「提醒的唯一触发源」）⇒ ⇒ 60 秒一 tick，每个 tick 扫三类集合：该提醒的（`:132`）／已过期的（`:154`）／待确认的（`:180`）。
- **为什么它入候选**：① **静态耦合面最小**——它不碰 LLM、不碰记忆、不碰工具链，只碰任务库与收件箱两个进程内对象；② **产出是事件驱动的**——tick 一直在跑，但只有在真有到期/待确认任务时才产出通知 ⇒ ⇒ 调用量天然低；③ 体量最小；④ 它**已经在跑**（boot 会起它）⇒ ⇒ 不需要新增触发面。
- **它的低频属性目前是推断不是读数**（§2.5 第一行）：「60 秒一 tick」是**设计周期**，`get_tasks_needing_reminder()` 每 tick 都被调用一次，但**那是调度器内部的读**，不是「叶区被派发」的次数 ⇒ ⇒ **不要把 tick 数当调用量**。

### 4.3 候选 2：任务库（task_store）

- **在哪**：`encephalon/src/lobes/task_store.rs`（1869 行；含解析函数与大量单测）。
- **它是什么**：任务库的落盘层——`create_task`（`:279`）／`confirm_task`／`list_tasks`（`:461`）／`get_due_tasks`（`:476`）／`get_tasks_needing_reminder`（`:491`）／`update_task_status`（`:516`）／`persist`（`:667` 与 `:699`）／快照加载 `load_snapshot`（`:749`）／时间解析 `parse_due_time`（`:873`）。
- **为什么它入候选**：① **纯数据 ＋ 纯函数**（解析层零 IO、零宿主类型）⇒ ⇒ 天生适合 wasm；② 请求/响应模型与 wasm ABI 天然吻合。
- **它的两个硬伤**：① 它**不是叶区**——没有 `NativeLobe` 实现、没有 skill、没有注册表条目 ⇒ ⇒ 做成 wasm 组件＝**新增产品语义**（「一个数据叶区」），不是「搬现有实现」；② 落盘层是 **feature 门控**的（`serde_json` 在 `flow`／`turso`／`turso-remote` 之一才在 ⇒ ⇒ 没有 `serde_json` 的构建里「落盘这层**不存在**」）⇒ ⇒ wasm 版要显式处理这一格。

### 4.4 候选 3：内嵌壳里体量最小的两个（枕叶 occipital 壳 ＋ 顶叶 parietal 壳）

- **在哪**：`encephalon/src/lobes/mod.rs`——`impl NativeLobe for OccipitalLobe`（`:4106`）／`impl NativeLobe for ParietalLobe`（`:4200`）⇒ ⇒ 四个内嵌壳里体量最小的两个。
- **它们是什么**：**薄适配器**——壳本身不打模型，只把请求转给真正的叶区仓（视觉/本体面）。
- **为什么明确排最后**：把一个 HTTP 客户端做成 wasm **买不到任何东西**——隔离性没有增量（它本来就不在同进程里跑）、序列化开销照旧、而 wasmtime 早就在 `.so` 里（不省体积）⇒ ⇒ 这属于「做了但没买到增量」的那一格。

### 4.5 三条候选对照

| 候选 | 体量 | 静态耦合面 | 与 wasm ABI 的贴合度 | 落地形态的障碍 | 排序 |
|---|---|---|---|---|---|
| 提醒调度器 | 308 行 | 最小（只碰任务库 ＋ 收件箱） | **需改成宿主驱动 tick**（推模型 → 请求/响应模型） | 需要宿主侧新增「定时驱动 ＋ 任务库访问面」 | **1** |
| 任务库 | 1869 行（实现体约 700 行 ＋ 解析 ＋ 单测） | 小（纯数据） | 高（天然请求/响应） | **它不是叶区** ⇒ 做成组件＝新增语义；落盘层 feature 门控 | 2 |
| 枕叶／顶叶内嵌壳 | 约 94 行／约 237 行 | 小 | 高 | **薄适配器 ⇒ 做了没增量** | 3（不建议） |

## 5. 未测到清单（逐条：缺什么数据、从哪个面取）

| # | 缺什么 | 为什么没量 | 缺什么数据（补测条件） |
|---|---|---|---|
| ❶ | **编译级读数**（synapse／encephalon 本刀改动） | 本机**空闲内存 1.11 GiB**（总 15.91 GiB）< 2 GiB 门槛，且**另有 cargo×2／rustc×1 在编** ⇒ ⇒ 按家族纪律「全局只允许一把刀在编」「内存见底不开编」**本轮不开编译** | 条件：`cargo`／`rustc` ＝ **0** 且空闲内存 ≥ **2048 MB**、C 盘 ≥ 100 GiB（本机 814 GiB ✔）⇒ ⇒ 补 `cargo check --offline -j 1`（synapse／encephalon 各一次，**前台**串行） |
| ❷ | **实测频次**（三个候选的真实调用量） | 频次面本刀才落地，**没有真机读数** | 一台跑着大脑的机器 ＋ 一个观测窗（≥ 1 天且含一次真实提醒）＋ `/api/encephalon/admin/lobes/frequency` 的两次读数（取数前／手工派发后各一次，见 §2.4 四步） |
| ❸ | **wasm 组件端到端**（一枚真组件在真机上跑一次） | 本机**无 wasm32 target**（`mcp-wasm/build.ps1` 用 `wasm32-unknown-unknown`；本机 `rustup target list --installed` 只有 android／windows-msvc／linux-gnu） | `rustup target add wasm32-unknown-unknown` ＋ 一枚符合 ABI v1 的真组件 ＋ 一台 arm64 真机（移动端那件已拍板 Android arm64 可做，iOS 等 macOS 机器） |
| ❹ | **跨边界调用开销**（每次调用的序列化成本） | 没有真组件 ⇒ ⇒ 测不了；这正是「低频才值得 wasm 化」这笔账的**关键量** | 一枚真组件 ＋ 一组「低频／高频」两档调用量的对照读数 |
| ❺ | **CI 级读数**（这枚新 workflow 在远端跑起来） | 本刀**未推远端**（编译级未测到 ⇒ 不带红合主线 ⇒ 不推）；⚠️ **但本地已按 CI 的目录布局做过一次真克隆模拟**（四个仓各 `git clone --shared` ⇒ ⇒ 兄弟仓在**相对路径**上 ⇒ ⇒ 钉死的基点 commit 在新克隆里可解析）⇒ ⇒ **13/13 EXIT=0** ＋ 缺仓负控 **EXIT=2** | 合线并推远端后，GitHub Actions 的 `Leaf WASM Pilot` 那一道 |
| ❻ | **移动端 `flutter test`** | 本机要求开启 Windows 开发者模式 | 与本刀无关（本刀不动移动端代码），但**全 family's 欠账仍在** |

## 6. 第一个真正 WASM 化叶区：行号级落点 ＋ 工作量级

### 6.1 为什么是提醒调度器（而不是另外两个）

- 它是三个候选里**唯一一个「已经是叶区」且「静态耦合面最小」且「调用量天然低」三者同时成立**的（§4.5）。
- 它是 12-11 那篇与复核件**一路指着的同一个对象**（P2 的第一半）⇒ ⇒ 不换靶子 ⇒ ⇒ 12-11 那篇与复核件里那些**人日区间**才继续可对照。
- 它的低频属性**不需要新证据**就能先立住（产出事件驱动 ⇒ 绝大多数 tick 不产出任何通知）⇒ ⇒ **第一枚真组件的跨边界开销落在最轻的那一档** ⇒ ⇒ **即使做砸了，代价也最小**。

### 6.2 行号级落点

**A. 组件侧（搬进 wasm 的那一半：纯决策）**

| 落点 | 现在是什么 | 搬进组件后 |
|---|---|---|
| `src/lobes/scheduler.rs:132` | `for task in task_store.get_tasks_needing_reminder().await {` | 组件内：**输入**任务数组 → **输出**「该提醒」那组 |
| `src/lobes/scheduler.rs:154` | `for task in task_store.get_due_tasks().await {` | 同上 ⇒ 输出「已过期」那组 |
| `src/lobes/scheduler.rs:180` | `for task in task_store.list_tasks(None).await {`（过滤 `!task.confirmed && status == Pending`） | 同上 ⇒ 输出「待确认」那组 |
| `src/lobes/scheduler.rs:147`／`:169`／`:191` | `inbox.push_once(draft, &key).await`（去重键 `reminder:`／`overdue:`／`confirm:`） | **留在宿主**（去重键由收件箱管 ⇒ ⇒ 组件不该持收件箱） |
| `src/lobes/scheduler.rs:175` | `task_store.update_task_status(&task.id, TaskStatus::Overdue).await` | **留在宿主**（状态变更 ＝ 写操作 ⇒ ⇒ 不搬） |
| `src/lobes/scheduler.rs:113`／`:129` | 首个 tick 延后一周期 ＋ `interval.tick()` | **留在宿主**（wasm 里没有 tokio 定时器 ⇒ ⇒ 定时器必须由宿主驱动） |

⇒ ⇒ **组件的 ABI 收窄到一句**：`输入：一个任务数组 → 输出：三组提醒清单`（JSON）⇒ ⇒ 这是**纯函数**⇒ ⇒ 组件侧零宿主能力、零 IO、零定时器 ⇒ ⇒ 它的 wasm 化**不新增任何宿主能力**。

**B. 宿主侧（新增的那一半）**

| 落点 | 新增什么 | 为什么必须在宿主 |
|---|---|---|
| `encephalon/src/api/wasm_install.rs`（安装面） | 装这一枚组件（`kind = LobeKind::Wasm` ⇒ ⇒ 注册表、门路由、派发面**都已存在**，零新增协议） | 组件走的是**现役**安装面 ⇒ ⇒ 不兼容当场被拒（§3.3 修好的那一格） |
| `src/a2a/skill_router.rs:300` `build_lobe_client_with`／`:329` `LobeKind::Wasm` | **零改动**（那两格是现役的） | 派发面已经会派给 wasm 叶区 |
| 宿主侧新增一处「**定时驱动 tick**」 | 每 `check_interval_seconds`（默认 60，`scheduler.rs:36` 那一格）调组件一次 `handle(ptr, len)`，请求体 `{"method":"tick"}` | wasm 组件**不会自己起定时器** ⇒ ⇒ 推模型必须改写成「宿主驱动」 |
| 宿主侧新增一处「**任务库访问面**」 | tick 前把「本轮候选任务」灌进组件（宿主筛选后传）⇒ ⇒ **推荐这条路**，而不是给组件开 `env.task_list` 能力 | 组件保持纯函数 ⇒ ⇒ ABI 最窄 ⇒ ⇒ 也最省宿主能力面 |
| `src/lobes/notification_inbox.rs:125` `push_once` | **零改动** | 去重与「只响一次」是收件箱的职责（`scheduler.rs:147`／`:169`／`:191` 原样调用） |

**C. ABI 版本（不另起第二套）**

组件侧导出 `synapse_abi_version() -> i32 { 1 }`（照抄 `mcp-wasm/src/lib.rs:55-58` 的形状）⇒ ⇒ 过现役握手闸（11 判据）⇒ ⇒ **不兼容当场被拒**。

**D. 打包**

照抄 `mcp-wasm/build.ps1`：`wasm32-unknown-unknown` ＋ `--global-base=1048576`（宿主 1024 窗口约定 ⇒ ⇒ 组件静态数据必须抬到 1 MiB 以上）。

### 6.3 拦路石（两格，必须先看清再排期）

1. **推模型 → 请求/响应模型**：wasm 组件**不会自己 tick** ⇒ ⇒ 宿主必须新增一处定时驱动（§6.2-B）⇒ ⇒ **这是本刀要新增的第一格**，也是「宿主侧」那一半的全部内容。
2. **宿主内部类型过不去**：`Arc<TaskStore>`／`Arc<NotificationInbox>` 都是带 `tokio::sync::RwLock` 的**进程内 Rust 类型** ⇒ ⇒ **不可能**直接跨 wasm 边界 ⇒ ⇒ 必须走 §6.2-B 的「宿主筛选后灌输入」这条路 ⇒ ⇒ **不许**试图把 `TaskStore` 整个塞进组件（那会把落盘层一起搬走，且落盘层是 feature 门控的）。

### 6.4 工作量级（逐项带依据；推不出来的写「未测到 ＋ 缺什么数据」）

| 环节 | 推导依据 | 人日 | 性质 |
|---|---|---|---|
| 组件侧：把三段决策搬成纯函数 ＋ 一份 wasm ABI | 三段循环各 ≤ 25 行（`:132`／`:154`／`:180`）＋ 去重键与状态更新**不搬** ⇒ ⇒ 组件体约 100–150 行 | **1–2** | **推算，未实测**（家族里没有第二枚真组件可作基线） |
| 宿主侧：定时驱动 tick ＋ 任务库访问面 | 一处定时器 ＋ 一处筛选 ＋ 一次 JSON 往返 ⇒ ⇒ 与 `mcp-wasm` 的 `handle(ptr,len)` 形状同构 | **1–2** | **推算，未实测** |
| 组件打包 ＋ 装进现役安装面 | 照抄 `mcp-wasm/build.ps1`（target ＋ `--global-base`）＋ 走现役 `wasm_install`（`kind=Wasm` 注册、门路由、派发面**全在**） | **0.5–1** | **推算，未实测** |
| 判据与闸（组件行为 ＋ 不兼容当场拒绝） | 握手那把闸**已存在**（11 判据）⇒ ⇒ 只需补「tick 次数／失败次数」进本刀频次面 ＋ 1 条组件行为判据 | **0.5–1** | **推算，未实测** |
| 真机端到端（一枚真组件 ＋ 一次真提醒） | Android arm64 已拍板可做（移动端那件）；iOS 等 macOS 机器 | **1–2** | **未测到 ＋ 缺什么数据**：缺一枚符合 ABI v1 的真组件 ＋ 本机无 wasm32 target |
| **合计（做这一枚）** | 上面四笔相加 | **≈ 4–8** | **区间，不是承诺值** |

⇒ ⇒ **对照**：12-11 那篇与复核件给 P2 本体（**scheduler ＋ task_store 两个一起做**）是 **8–12 人日** ⇒ ⇒ 本刀**只做 scheduler 一枚** ⇒ ⇒ **区间落在那一档的下沿**是合理的 ⇒ ⇒ **task_store 那半要另起一刀**（且它还带「它不是叶区」那个语义问题 ⇒ ⇒ 见 §4.3）。

⇒ ⇒ **本刀不做**：这一刀**只把靶子、行号、工作量级钉死**，不写组件代码 ⇒ ⇒ 因为「真组件端到端」这一格在本机**测不了**（§5❸）⇒ ⇒ **先写后测＝先造一个测不了的结论**。

## 7. 判据闸与三态读数

### 7.1 闸守什么

`shadow/scripts/check-leaf-wasm-pilot.mjs`，**13 条判据**（`RULE_COUNT = 13`）：

- **A 族（7 条）：不兼容组件被静默接受** —— A01 握手本体在位｜A02 两档不兼容可判（`MissingExport` ＋ `UnsupportedVersion`）｜A03 装载前接线｜A04 值段接线｜A05 **安装面先握手后落库**｜A06 拒绝可读（400 ＋ 一句人话）｜A07 客侧过得了握手。
- **B 族（6 条）：没有埋点/频率数据却宣称某叶区低频** —— B01 频次面在位｜B02 频次面导出｜B03 频次面记四件事（次数／最近一次时间／最近一次耗时／累计耗时）｜B04 接线在**三处真实派发 seam**（不许只在一处、不许只在测试里）｜B05 读数面存在且挂进 router｜B06 **每条低频断言都带读数来源，或显式标注「未测到 ＋ 缺什么数据」**。

### 7.2 三态读数（真跑）

| 档 | 命令 | 读数 |
|---|---|---|
| **改后绿** | `node scripts/check-leaf-wasm-pilot.mjs --synapse <synapse wt> --encephalon <encephalon wt> --mcp-wasm <mcp-wasm>` | **13/13，EXIT=0** |
| **改前红**（负对照：对**改前的干净导出树**跑同一把尺） | 同上，但 `--synapse`／`--encephalon`／`--mcp-wasm` 指向 **`git archive` 干净导出树**（synapse@`108aef6`／encephalon@`94b04d6`／mcp-wasm@`main`） | **7/13，6 条红，EXIT=1**（红在正确的 6 条：A05 安装面顺序 ＋ B01–B05 频次面族） |
| **变异自检** | `node scripts/check-leaf-wasm-pilot.mjs --self-test …` | 底座 **13/13 绿**；**13/13 枚对抗式变异全被逮到，EXIT=0** |

⚠️ **「改前红」那一档的分母是 13 不是 12** —— 文档面**非空**（本件已落）⇒ ⇒ B06 也参与计数 ⇒ ⇒ 本刀落笔**前**那一遍读数是 **6/12**（文档面为空 ⇒ B06 恒绿 ⇒ 分母 12）⇒ ⇒ **6/12 与 7/13 是同一把尺在不同时刻的读数，不许混着报**。

### 7.3 三处「不许恒绿／不许假红」的设计

- **基点是钉死的常量**（不是「master 尖端」）⇒ ⇒ 合线之后 `master` 里已经含本件 ⇒ ⇒ 若基点跟着 `master` 走，B06 的文档面会**变成空** ⇒ ⇒ 那就是**恒绿**（尺子失明，比红更危险）⇒ ⇒ 基点常量 ＝ 本刀落笔时 master 的尖端 `c291a990`，`--baseline` 可覆盖。
- **基点读不到 ⇒ 退出码 2「判不了」**（≠ 没问题）⇒ ⇒ 宁可判不了，也不许把「读不到基点」当成「没有新断言」。
- **兄弟仓读不到 ⇒ 退出码 2「判不了」，不许退化成「判红」** —— 这一格是**本地按 CI 布局模拟时当场逮到的**：mcp-wasm 那个目录不在 ⇒ ⇒ A07（客侧过得了握手）会判**红** ⇒ ⇒ 那是把「**读不到**」当成「**客侧没导出**」⇒ ⇒ **尺子自己造的假红** ⇒ ⇒ 现在三个兄弟仓缺一个就退出码 2（负控已验：`--mcp-wasm <不存在的目录>` ⇒ ⇒ 退出码 2 ＋ 一句「读不到 ≠ 那个仓没导出」）。

### 7.4 接进 CI

- 新增 `.github/workflows/leaf-wasm-pilot.yml`（**独立成文件**，不碰共享的 `ci.yml`——并行会话在飞）⇒ ⇒ 纪律闸 D4「闸必须接进 CI」认的是**任何一个** workflow。
- 跨仓 ⇒ ⇒ 三个兄弟仓（synapse／mcp-wasm／encephalon）**用 PAT 检出**（`secrets.IBLOC_TOKEN`）⇒ ⇒ **缺钥匙当场红**（不许静默跳过、也不许退化成「绿」）—— 这一格是照抄 `wasm-abi-handshake.yml` 的既有口径（那把闸 2026-12-22 实测过：漏了它 ⇒ ⇒ CI 上永远「判不了」）。
- shadow 侧 `fetch-depth: 0` —— 闸的基点是**钉死的常量** ⇒ ⇒ 那个 commit 对象必须在本地 ⇒ ⇒ 默认的浅克隆**读不到** ⇒ ⇒ 闸会退出码 2「判不了」。
- **本地已按 CI 的目录布局做过一次真克隆模拟**（四个仓各 `git clone --shared`）⇒ ⇒ **13/13 EXIT=0**；并验证「缺一个兄弟仓 ⇒ ⇒ 退出码 2 判不了」这一格（见 §7.3 第三条）。

## 8. 本件的口径

- **只描述已提交行为**：证据取自三仓工作树的实读行号；各仓主检出的在飞面**一字未碰**（synapse 主检出的 `M Cargo.toml` 两行 path 改写、encephalon 主检出的三个在飞文件，本刀只读不碰）。
- **未跑项写「未测到 ＋ 缺什么数据」**，不把跑不起来写成跑通（§5 六条）。
- **人日量级**给推导依据；推不出来的写「未测到 ＋ 缺什么数据」⇒ ⇒ **区间不是承诺值**。
- **不改 12-11／12-21 那两篇**：它们是带日期的决策史证 ⇒ ⇒ 本件是**本刀的实测与决策件**，更正只写在本件与台账。
- **本件的候选清单是排序，不是实测结论**（§4.1）⇒ ⇒ 实测频次读数面是 `/api/encephalon/admin/lobes/frequency`，表本体是 `synapse/src/lobe/frequency.rs`。