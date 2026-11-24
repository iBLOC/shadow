# 海马体本体化 —— 进度评估（2026-11-18）

> 评估对象：海马体从「图和数据」进化为**本体网络**这条线（模板驱动摄取 → 模板包＋入库 → agent 建本体 → 线上接线对齐）。
> 评估时点：2026-11-18 11:40 之后。**读提交树，不读印象。**

---

## 一、结论先说

**本体化的代码层已经闭环，并且已经全部固化进提交树。**

四层（通用化第一刀 / 模板包＋入库 / agent 建本体 / 线上接线对齐）在这一轮评估时**全部**满足四个条件：代码在、判据在、读数在、**在 HEAD 里**。

⇒ ⇒ 上一轮（同日早些时候）那份「本体化主干不在提交树里」的评估**已被推翻** —— 推翻它的是 11:36 那一批兄弟会话的「收口」提交（见第三节）。
⇒ ⇒ 剩下的不是「还有多少代码」，而是**两格验证**（真机 ＋ 真二进制）与**一格界面**（客户端「新建本体」）。

---

## 二、四层固化状态（逐层对照提交树）

| 层 | 代码在 HEAD？ | 判据在 HEAD？ | 固化读数 | 提交 |
|---|---|---|---|---|
| ❶ 通用化第一刀（模板驱动表格摄取） | ✔ 海马体 `26feab9` | ✔ 父仓 O9 | ✔ | ✔ |
| ❷ 模板包＋入库（用户自己定义本体） | ✔ 海马体 `f017433`（`template.rs` **816 行** ＋ `ontology_template_e2e.rs` **508 行** ＋ `ingest.rs` 78/49 ＋ `handlers_ontology.rs` 185/5 ＋ `lib.rs` 18） | ✔ 父仓 O10 ＋ `2026-11-17-ontology-template-package.md` | ✔ core lib **160/0**、e2e **5/0** | ✔ |
| ❸ agent 建本体（顶叶解析采样 → 前额叶推断 → 端脑表格附件档 → 移动端表格档） | ✔ 顶叶 `6346a68`（`src/ingest/{mod,parse,sample,infer,skill}.rs` ＋ `client.rs` 重写 331/207）✔ 前额叶 `b7ad5ba`（`ontology_infer.rs` ＋ `POST /api/ontology/infer`）✔ 端脑 `src/lobes/mod.rs`（表格附件档）✔ 移动端 `shadow-mobile/lib/multimodal/attachment_encoder.dart`（`spreadsheet` 档 16/1） | ✔ 父仓 O11 ＋ `2026-11-17-spreadsheet-ontology-import.md` | ✔ 顶叶 100/100、移动端 20/20（前额叶那格未复验） | ✔ |
| ❹ 线上接线对齐（叶区双形入口 ⇄ 端脑 JSON-RPC 信封） | ✔ synapse `8e2baae`（`parse_send_request` ＋ `/api/a2a` ＋ `tests/lobe_a2a_wire.rs` **214 行**）✔ 端脑（v0.2 File 嵌套面 ＋ `DATA_TASK_SKILL` ＋ `dispatch_data_task`）✔ 顶叶（`IncomingAttachment`／`resolve_attachment`／`attachment_from_parts` 三件套） | ✔ 父仓 O12 ＋ `2026-11-18-lobe-a2a-wire-alignment.md` | ✔ synapse 8/8、端脑 lib 零 error、顶叶 100/100 | ✔ |

**提交树面逐条点名（`git show HEAD:<path>` 全部命中，非「工作树里有」）：**

- 父仓 `scripts/check-ontology-network.mjs` ⇒ `export const RULE_COUNT = 12;` ✔
- 顶叶 `src/ingest/skill.rs` ⇒ `struct IncomingAttachment`／`fn resolve_attachment`／`fn attachment_from_parts` ✔
- 前额叶 `src/server/routes.rs` ⇒ `.route("/api/ontology/infer", post(infer_ontology))` ✔
- 海马体 `hippocampus-core/src/ontology/template.rs` ＋ `hippocampus-server/tests/ontology_template_e2e.rs` ✔
- synapse `src/lobe/a2a_server.rs` ⇒ `pub fn parse_send_request(body: &Value)` ＋ `.route("/api/a2a", send.clone())` ✔
- 端脑 `src/a2a/client.rs` ⇒ `"type": "File", "file": { "mime_type": … }`（v0.2 嵌套面）✔ ／ `src/lobes/mod.rs` ⇒ `pub const DATA_TASK_SKILL: &str = "ingest_spreadsheet";` ✔

---

## 三、是谁固化的：11:36 那一批兄弟「收口」提交

各仓 11-18 11:36 同时落了一批「收口在飞面」提交（作者身份：Shadow Dev / Parietal Dev / Prefrontal Dev / Hippocampus Dev / iBLOC Bot / Telencephalon Dev）：

- 父仓 `3cefae98`「chore(收口): 把今天在飞的五把刀一起入史 —— 移动端单页 A2UI(U+37B3) ＋ 桌面端单页(U+37BD) ＋ **叶区接线(U+37B2)** ＋ 帧到枕叶(U+37BC) ＋ 模型下载(U+37BF)」
- 顶叶 `6346a68`「收口在飞面 —— 本体摄取那一族（表格摄取/技能/样本/推断）＋ client 面重写」
- 前额叶 `b7ad5ba`「收口在飞面 —— 自造的 a2ui 门面退场 ＋ **本体推断面(ontology_infer)** ＋ a2a 出站与 schedule 补齐」
- 海马体 `f017433`「收口在飞面 —— **模板包：用户自己定义本体那一半(U+3287)** ＋ 摄取面与 e2e」
- synapse `8e2baae`「收口在飞面 —— **叶区入口升级「双形」(U+37B2)** ＋ A2A 扩展协商 ＋ web 工具族 ＋ 输入模态」
- 端脑 `48e20fa` / `1cfa828`「收口在飞面 —— 自调用探模型带上钥匙(U+37C4) ＋ 帧快照面(U+37BC) ＋ 视频/网页门面 ＋ a2ui v1」

⇒ ⇒ **别的 agent 昨晚到今早做的全是别的族**（本地模型下载、记忆那一族、附件链「中段」保险、移动端／桌面端单承载 A2UI-AG-UI、neuron qwen3.8、监控能力评估、MIUI/SIM 卡真机读数）⇒ ⇒ **本体化这条线没有别的 agent 推**。
⇒ ⇒ 但他们的收口提交**顺带**把我的四层全部入史了（父仓那道闸的 12 条与四份本体化文档就在 `3cefae98` 里）。
⇒ ⇒ ⚠️ **固化不是「我提交了」，是「我被顺带提交了」** —— 我那条「按路径逐个 add、不许 `git add -A`」的纪律，在这棵共享工作树上**从来没生效过**（父仓那次是 178 文件 / 15463 增的收口）。

---

## 四、判据现状

- 父仓本体闸 `node scripts/check-ontology-network.mjs` ⇒ **12/12 绿**（工作树面＝提交树面，两者一致）
- 闸自检 `--self-test` ⇒ **18/18**
- 状态面闸 `check-state-surface.mjs` ⇒ **零违规**
- CI `.github/workflows/ci.yml:141-145` **确实**跑那道闸 ＋ 自检 ⇒ ⇒ **「CI 绿」现在真的有意义**（上一轮那句「CI 跑的是 9 条闸」已过期）
- 上一刀的两道**真文件真变异**仍各**恰好 O12 一条红**（改 `/api/a2a` 路由 ＋ 把场景词塞进端脑实现段）

---

## 五、本轮读数（贴在最新 HEAD 上取）

| 面 | 读数 |
|---|---|
| 海马体 `cargo test -p hippocampus-core --lib` | **160 passed / 0 failed**（4 warning 存量） |
| 海马体 `cargo test -p hippocampus-server --test ontology_template_e2e` | **5 passed / 0 failed** |
| 父仓本体网络闸 | **12/12**，自检 **18/18** |
| 父仓状态面闸 | **零违规** |
| synapse（上一刀） | 8/8 |
| 顶叶（上一刀） | 100/100 |
| **端脑 lib 复编（兄弟收口之后，本轮补的那一格）** | **EXIT=0**、**91 warning ＝ 基线零新增**、12.33s（增量） |

⚠️ **端脑在兄弟提交 `48e20fa`/`1cfa828` 之后没有重新编译的绿读数** —— 静态核过冲突点（`Attachment{media_type,data,filename}`、`extract_attachments`、`classify_attachment`、`LobeClient::send_task`、`LobeCache::find_by_skill`）都没变，但**没有绿读数**，不许说「端脑当前绿」。

---

## 六、仍然欠着的

### ❶ 客户端「界面新建本体」界面 —— **仍欠**（用户明确要的那一格）

取证：移动端**只有** `shadow-mobile/lib/multimodal/attachment_encoder.dart` 里的 `spreadsheet` 附件档（xlsx/xlsm 当二进制发出去，**不是**界面）；桌面端**只有** `shadow-desktop/src/components/document/UniverSheet.tsx`（那是文档表格组件，与本体无关）。
⚠️ 移动端 `app_router.dart` 与 `prefrontal_client.dart` 里的 ontology 命中**全是注释误命中**（「对话页本体」「记忆本体」）⇒ ⇒ **两端都没有「新建本体」这一屏**。

### ❷ 真机那一格 —— **仍空**

真手机 ⇒ 真 xlsx ⇒ 真海马体三元组 ⇒ ⇒ 至今只有回环级＋单测级证据。设备侧现状：三星 SM-F946U 上装的是 11-06 的旧构建（缺四条新路由）；MIX 4 与 KOZ-AL00 不在线；MI MAX 2 装不上（MIUI 开关要插 SIM 卡）。

### ❸ 真二进制那一格 —— **仍欠**

真实 xlsx 文件走完整链路（不是合成夹具）。

### ❹ 其余（承前，未动）

事件流／多值属性／身份合并；本体模型市场（**明确不做**）；前额叶存量红（`src/a2a_outbound.rs:487` 缺 `extensions` 字段，兄弟已在自己条目里顺手销账，本轮未复验）。

---

## 七、方法论自曝（这一刀撞出来的两条）

**⚠️ ❶ 「评估结论」有时效 —— 读提交树必须贴着最新 HEAD。**
我今天上午写的评估说「本体化四层里三层的代码不在提交树里」⇒ ⇒ **11:36 兄弟那批收口提交把它整个推翻** ⇒ ⇒ 「工作树里有」与「提交树里有」之间隔了一小时就是两个世界 ⇒ ⇒ 通形：**任何「某某在不在仓里」的结论，必须带上取样时刻的 HEAD 短哈希**（本轮：父仓 `c60255a7`／海马体 `f017433`／顶叶 `6346a68`／前额叶 `b7ad5ba`／synapse `8e2baae`／端脑 `1cfa828`）。

**⚠️ ❷ 共享工作树上「自己提交」的纪律可能从来没生效过。**
我坚持「按路径逐个 add、不许 `git add -A`」（理由：未跟踪项里有 PDB 垃圾 `NONE`／`probe-quality.log`／`.local-commit-msg.txt`）⇒ ⇒ 实际发生的却是**兄弟用收口提交把我顺带带走**（父仓 178 文件一次入史）⇒ ⇒ 好的一面：垃圾没进史（前额叶 `NONE` 至今仍未跟踪）；坏的一面：**纪律防的是「我误提交垃圾」，防不住「别人提交时带走我的东西」** ⇒ ⇒ 真正的风险不是「垃圾进史」，而是**「我的改动被整体覆盖」**（端脑 `src/lobes/mod.rs` 曾经被整体覆盖过一次）⇒ ⇒ 纪律应当改成**盯 HEAD 漂移**，而不是盯自己的暂存区。

---

**⚠️ ❸ 替换符闸那句「工作树面比提交树面多 4 处」是**行号对位**造成的假报** —— 本刀在父仓 `AGENTS.md` 顶部插了一条 **20 行**的条目 ⇒ ⇒ 闸按行号对位比较 ⇒ ⇒ 存量那 3 行（HEAD 的 5095／5900／10130 → 工作树的 5115／5920／10150）被当成「新增」⇒ ⇒ 逐字比对内容后确认**三行与 HEAD 逐字一致** ⇒ ⇒ **不是本刀引入的**。通形：**任何「多出来 N 处」的自曝，必须逐字比对内容，不能只信行数** —— 否则会花一轮去追一个自己没写的坏字。

---

## 八、一句话结论

**本体化这条线：代码四层闭环、判据十二道、全部已固化；欠的是「真机 ＋ 真二进制」两格验证与「客户端新建本体」一格界面 —— 不是欠代码。**
