# ADK 2.0 工作流：把「作者」这一格做实（客户端只有一份 schema）

> **日期**：2026-11-27 ｜ **性质**：实施刀（**有生产代码改动**）
> **触发**：用户逐字（「继续」）＋ 承 父仓 U+391E 条（「配置住在节点上」做实）
> **本刀的追问**：上一刀把**服务端**那一格做实了（15 种节点能编、参数逐格生效、端点真伪查清）
>   ⇒ ⇒ 那么**客户端**那一格呢？⇒ ⇒ **用户到底能不能画出一张服务端认的图？**
> **续篇**：⟪2026-11-26-adk2-workflow-node-params.md⟫（上一刀：配置住在节点上）
>   ＋ ⟪2026-11-26-adk2-workflow-tool-node.md⟫（工具进工作流）
>   ＋ ⟪2026-11-26-adk2-workflow-and-tools-assessment.md⟫（那把评估）

---

## 0. 结论先行（两句 ＋ 四个数字）

1. **这一刀之前，作者面那一格是空的**：服务端 16 种节点里 **15 种**能编、能跑、参数逐格生效，
   而**客户端一个都画不出来** ⇒ ⇒ 不是「不支持」，是**没有作者**。
   两个画布（桌面端 ⟪WorkflowStudioPage⟫ ＋ 端脑仓 ⟪apps/editor⟫）都停在
   **2026-09-25「workflow schema 迁往 telencephalon」那一次搬家之前**，
   产出的是 parietal 那一族（source／transform／agent／sink／rule）
   ⇒ ⇒ 与服务端那 16 种**零重叠**⇒ ⇒ **画出来的图服务端根本不认**
   ⇒ ⇒ 而且它们只存 localStorage ⇒ ⇒ **从不调 /api/flows** ⇒ ⇒ 真图从来没进过端脑。
2. **这一刀之后，工作流只有一份 schema**：真相源在端脑（⟪src/flow/schema/catalog.rs⟫ ＋
   ⟪GET /api/flows/schema⟫），客户端**照着它画**⇒ ⇒ 端脑加一种节点，客户端自动多一个按钮。
3. 四个数字：**16** 种 kind（不变）／**16** 条闸判据（14 ⇒ 16）／**27** 格闸自检（19 ⇒ 27）／
   **14** 个新 i18n 键（同时**退役** parietal 那 9 个）。
4. ⚠️ **这一刀量到的是「作者面通了」** —— **不是**「用户在真机上画了一条 llm 节点并跑通了」
   ⇒ ⇒ 真机级那一格**仍然欠着**（见 §6）。

---

## 1. 问的是什么

上一刀的通形是：**参数声明在哪一格，读就必须在哪一格**——当时它落在**服务端**。

这一刀把**同一个通形推到客户端**：

| | 声明在哪一格 | 读在哪一格 | 现状（这一刀之前） |
|---|---|---|---|
| 节点**参数** | 服务端 ⟪NodeKind⟫ 的载荷 | 服务端适配器 | ✅ 上一刀做实（30 格逐格生效） |
| 节点**种类** | 服务端 ⟪NodeKind⟫（16 种） | **客户端的画布** | ❌ 客户端抄的是**另一份**（parietal 5 种）⇒ ⇒ **零重叠** |

⇒ ⇒ 通形：**「在哪一格声明的」就是「在哪一格读的」——客户端不许另抄一份**。

---

## 2. 撞出来的事实

### 2.1 两个画布都停在搬家之前

- **parietal 自己的 AGENTS.md** 写着（2026-09-25）：
  **workflow schema ＋ runtime 已迁往 telencephalon**（先到 cerebellum，后到 ⟪telencephalon/crates/⟫），
  「拖拽式工作流编辑器位于 telencephalon/apps/editor」。
- 桌面端 ⟪WorkflowStudioPage.tsx⟫ 的头一行还写着「产出符合 parietal workflow-schema 的 JSON 描述符，
  可直接被 iBLOC/parietal 的 workflow-runtime 执行」⇒ ⇒ **它指向的引擎三个月前就搬走了**。
- 端脑仓 ⟪apps/editor/src/App.tsx⟫ 的头一行写着「与 shadow-desktop/… 同源」⇒ ⇒
  **两个画布是同一份 v1 原型的两个副本**⇒ ⇒ 两份真相源，两份都错。

### 2.2 「能跑」与「能画」是两格（承上一刀）

上一刀把服务端那一格做实了：15 种节点能编、参数逐格生效、端点真伪查清。
但**服务端会跑**与**客户端能画**是两个独立事实 ⇒ ⇒ 上一刀的读数**没有覆盖**客户端那一格
⇒ ⇒ 于是「15 种节点能跑」这句话在**用户那一侧**是**空的**。

### 2.3 kind 名有两套口径

- ⟪NodeKind::as_str()⟫ 说 ⟪subflow⟫；
- serde 的 ⟪rename_all = "snake_case"⟫ 把变体名 ⟪SubFlow⟫ 写成 ⟪sub_flow⟫。
- ⇒ ⇒ 客户端**按哪套发**是个真问题 ⇒ ⇒ 这一刀对齐成一套（线上逐字 ⟪subflow⟫，旧名 ⟪sub_flow⟫ 仍收）。

### 2.4 端脑自己的两个 struct 对同一个字段名两套口径

⟪LobeParams.inputs⟫ 有 ⟪#[serde(default)]⟫（可选），
⟪SkillParams.inputs⟫ **没有**（必填）⇒ ⇒ 照着 lobe 写的客户端在 skill 节点上会被 **422**
⇒ ⇒ 这一族里同一个字段名、两套口径 ⇒ ⇒ 对齐（运行期对 ⟪Value::Null⟫ 有兜底 ⇒ ⇒ 放宽不改行为）。

---

## 3. 这一刀落了什么

### 3.1 端脑：canonical 的节点目录（**新**）

- ⟪src/flow/schema/catalog.rs⟫（**新**）：⟪schema_catalog()⟫ 返回
  **16 种 kind ＋ 每种的配置字段（名字／类型／必填／默认值）＋ 节点级参数（timeout_ms／retry）**。
- ⟪src/flow/api/schema.rs⟫（**新**）＋ ⟪src/flow/api/mod.rs⟫：**⟪GET /api/flows/schema⟫**（读面，不需要 admin 钥匙）。
- ⟪src/flow/schema/kinds.rs⟫：**kind 名对齐成一套**（⟪#[serde(rename = "subflow", alias = "sub_flow")]⟫）
  ＋ **skill.inputs 与 lobe.inputs 对齐**（都可选）。
- **防漂判据**（**新**，两条）：
  ❶ ⟪the_catalog_lists_exactly_the_kinds_the_schema_declares⟫ —— 目录的 kind 清单
     == 枚举变体 == ⟪as_str()⟫ 那张表（**读自己的源码**⇒ ⇒ 加一个变体而忘了改目录 ⇒ ⇒ 红）；
  ❷ ⟪every_kind_matches_the_real_serde_shape⟫ —— 每个 kind 的**字段集／必填性／类型／枚举取值**
     **由 serde 的真实行为钉住**（样本全字段 ⇒ 键集；只给必填 ⇒ 必须解析得了；少一个必填 ⇒ 必须解析不了；
     样本形状 == 目录说的类型；枚举列的每个取值 serde 都得认）。
  ⚠️ **Rust 没有反射 ⇒ ⇒ 目录是手写的 ⇒ ⇒ 所以它必须被钉住**——第一天就**逮到我自己的错**
  （skill.inputs 标成可选 ⇒ 而 serde 说它必填）。

### 3.2 桌面端：画布改成「照着目录画」

- ⟪src/pages/WorkflowStudioPage.tsx⟫（**重写**）：
  **kind 清单与参数表单由 ⟪GET /api/flows/schema⟫ 驱动**（客户端**不再有清单**）；
  属性面板是**通用表单**（string／number／bool／enum／json 按目录说的类型渲染）；
  产出**服务端形状**的 ⟪FlowDefinition⟫（⟪type⟫ 里放 kind ＋ 配置，⟪params⟫ 里放节点级参数）；
  **存**走 ⟪POST /api/flows⟫，**跑**走 ⟪POST /api/flows/{id}/run⟫（先存再跑 ⇒ ⇒ 跑的就是画布上这张图）；
  localStorage 降级为**草稿缓存**（离线也能改，但真图在端脑）；
  草稿里**端脑不认的 kind 会被丢弃并说明**（不许悄悄丢）。
- ⟪src/lib/telencephalonClient.ts⟫：**新** ⟪getFlowSchema()⟫ ＋ 三个类型（⟪FlowSchema⟫／⟪FlowKindSpec⟫／⟪FlowParamSpec⟫）。
- ⟪src/i18n/{zh-CN,en-US}.json⟫：**新** 14 个键（**不按 kind 逐个加** ⇒ ⇒ 标签**逐字用端脑那个名字**）
  ＋ **退役** parietal 那 9 个键。
- ⟪tests/pages/WorkflowStudioPage.test.tsx⟫（**重写**）：**7 条**。

### 3.3 端脑仓 ⟪apps/editor⟫：**明确退役**

改成一张告示页（写清它为什么退役、canonical 的作者面在哪儿）⇒ ⇒ **第二份真相源不再存在**
⇒ ⇒ 父仓闸的负控盯着它不许再长出 parietal 那一族。

### 3.4 父仓闸：**14 ⇒ 16 条**（自检 **19 ⇒ 27 格**）

| 判据 | 钉什么 |
|---|---|
| **B7**（新） | canonical **住在服务端**：⟪schema_catalog()⟫ ＋ ⟪GET /api/flows/schema⟫ ＋ **防漂判据在位** |
| **B8**（新） | kind 名**只有一套口径**：线上 tag == ⟪as_str()⟫ |
| **F4**（改写） | 作者面**与端脑同源**：取目录（getFlowSchema）＋ 存（createFlow）＋ 跑（runFlow）＋ **负控：任何编辑器都不许再产 parietal 那一族** |

⚠️ **F4 原来那条是「快照位」**（Studio 的 kind 集合 == 5 种 parietal）
⇒ ⇒ 它钉的是**缺陷** ⇒ ⇒ 这一刀把那一格删掉（客户端不再有清单 ⇒ ⇒ 钉它就是钉一份已经不存在的东西）
⇒ ⇒ 换成正控三条 ＋ 负控一条。

---

## 4. 六处真撞（这一刀自己撞出来的）

❶ **「服务端能跑」与「客户端能画」是两格** —— 上一刀把服务端那一格做实（15 种能编、30 格参数生效），
   而客户端那一格**一直是空的** ⇒ ⇒ 「15 种节点能跑」这句话在**用户那一侧**是空的
   ⇒ ⇒ 通形：**「在册」与「可达」是两格**（承上一刀）⇒ ⇒ 这一格要单独量、单独钉。

❷ **「抄来的清单」要问「它还住在哪儿」** —— 两个画布抄的是 parietal 那一族，
   而 parietal 自己在 2026-09-25 就把 schema ＋ runtime **迁走了**
   ⇒ ⇒ 抄来的那份**既不在 parietal，也不在端脑** ⇒ ⇒ 谁都认它
   ⇒ ⇒ 通形：**一份清单的权威性取决于它的来源是否还活着**。

❸ **kind 名有两套口径** —— serde 的 ⟪rename_all = "snake_case"⟫ 与 ⟪as_str()⟫ 各说各话
   ⇒ ⇒ 客户端按哪套发是个真问题 ⇒ ⇒ 对齐成一套（旧名仍收 ⇒ ⇒ 不砸已存的图）。

❹ **端脑自己的两个 struct 对同一个字段名两套口径** —— ⟪lobe.inputs⟫ 可选／⟪skill.inputs⟫ 必填
   ⇒ ⇒ 照着 lobe 写的客户端在 skill 上会被 **422** ⇒ ⇒ 对齐（运行期对 ⟪Value::Null⟫ 有兜底 ⇒ ⇒ 不改行为）。

❺ **手写的目录必须被钉住** —— Rust 没有反射 ⇒ ⇒ 目录是手写的 ⇒ ⇒ 用**serde 的真实行为**钉它
   （字段集／必填性／类型／枚举取值）⇒ ⇒ **第一天就逮到我自己的错**（skill.inputs）
   ⇒ ⇒ 通形：**手写的真相源旁边必须放一把「它与真源是否还一致」的尺子**。

❻ **新判据的词元太松 ⇒ ⇒ 自检当场逮到** —— 钉 ⟪getFlowSchema⟫ ⇒ ⇒ 一个叫 ⟪getFlowSchemaX⟫ 的方法
   照样骗过它（**同族名字**那一族）⇒ ⇒ 改成钉**调用点**（⟪telencephalonClient.getFlowSchema(⟫）
   ⇒ ⇒ 与上一刀「钉到方法签名」同一族 ⇒ ⇒ **判据自己也要被判据判**。

---

## 5. 读数（分级 ＋ 权威等级）

| 级 | 内容 | 状态 |
|---|---|---|
| **判据级** | 端脑 ⟪flow::schema::catalog::tests⟫ **2/2**；端脑 ⟪tests/flow_schema_endpoint.rs⟫ **3/3**（**真 socket**：目录路由答得了／**用目录发布的 kind 名造节点服务端收得下**／静态路由没把 ⟪/api/flows/{id}⟫ 吃掉）；桌面端 ⟪WorkflowStudioPage.test.tsx⟫ **7/7**；父仓 ⟪check-adk2-workflow-tools.mjs⟫ **16/16** ＋ 自检 **27/27** | ✔ |
| **编译级** | 隔离副本 ⟪cargo test --offline --features flow⟫ ⇒ **整树编过**（3m41s）⇒ ⇒ 本刀改的端脑路径**零编译错** | ✔ |
| **闸级** | ⟪check-i18n-key-completeness⟫ **0 条问题**（两份词表齐）；⟪check-client-endpoint-map⟫ **208 条登记**（我那条 **aligned**）；⟪check-endpoint-matrix⟫ **190 条候选**（我那条已登记）；⟪check-door-policy-parity⟫ **29/29 一致**；⟪check-flow-wire⟫ **10/10** | ✔（本刀零违规） |
| **类型级** | 桌面端 ⟪tsc --noEmit⟫ ⇒ 我改的两个文件**零类型错**（只剩 ⟪src/lib/clientTools.ts:1087⟫ 那条**存量**错） | ✔ |
| ⚠️ **真机级** | **没在真机上点过一次** ⇒ ⇒ 没有「真桌面端画一条 llm 节点 → 存 → 跑一次」⇒ ⇒ 读数是**进程内 ＋ 真 socket**，不是**真机** | ✘ |
| ⚠️ **流水线级** | 本轮**未提交** ⇒ ⇒ CI 没跑过这一刀 | ✘ |
| ⚠️ **归属不在本刀** | ⟪check-client-endpoint-map⟫ 仍红（**16 条** missing：model-slots／mobile 的新端点…）／⟪check-endpoint-matrix⟫ 仍红（**25 条**漏：voice.rs／providers.rs／images.rs…）／⟪check-gate-discipline⟫ **12 条**／⟪check-cross-client⟫ 的 C1／C2 ⇒ ⇒ **全在别人在飞面**（那些文件本轮都在飞）⇒ ⇒ **本刀那一条已登记并变 aligned** | —— |

⚠️ **共享树仍编译不过**（⟪src/api/images.rs:329⟫ ⇒ **别人在飞面**的「图参考生成」半成品）
⇒ ⇒ 本刀的运行级读数**走隔离副本**（把那一行绕过去）。

---

## 6. 仍然欠着的

| 优先级 | 欠账 | 落点建议 |
|---|---|---|
| **P0** | ⟪plugin⟫ 节点**没有承载体**（端脑没有插件面） | 不变：要么建插件面，要么把那一格**明确退役** |
| **P0** | ⟪lobe⟫ 节点的 ⟪max_tokens⟫ 是「**送到**」不是「生效」 | 不变：叶区那一侧认它，或这一格退役 |
| **P1** | **真机级**：在真桌面端画一条节点 → 存 → 跑一次 | 这一刀**只到真 socket**；真机那一格仍欠 |
| **P1** | **移动端没有作者面** | 桌面端有了（画布）＋ 移动端只有列／跑／续 ⇒ ⇒ 要么补移动端画布，要么明确「移动端不画」 |
| **P1** | 目录的**参数编辑**还粗（json／list 一律 textarea；condition 的 branches 要手写 JSON） | 给「结构化参数」一个真正的编辑器（按目录的类型出控件） |
| **P1** | ⟪http_request⟫ 默认**只准打回环** | 不变：放开是产品决定 |
| **P1** | 桌面端 ⟪FlowsPage⟫（列／跑）与 ⟪WorkflowStudioPage⟫（画）**没打通** | 列表页给一个「编辑」入口 ⇒ ⇒ 画完能直接看到 |
| **P2** | ⟪code⟫ 节点仍是**直通桩** | 不变：宿主语言动态节点那一族 |
| **P2** | **客户端工具**（设备执行那一族） | 不变：设备那条 provider 本轮下线了 |
| **P2** | 工作流面与对话面**完全**合流 | 不变：这一族是大合流 |

---

## 7. 参考

- 端脑：⟪src/flow/schema/catalog.rs⟫（目录 ＋ 防漂判据）／⟪src/flow/api/schema.rs⟫（路由）／
  ⟪src/flow/schema/kinds.rs⟫（kind 名对齐）
- 桌面端：⟪shadow-desktop/src/pages/WorkflowStudioPage.tsx⟫（画布）／
  ⟪shadow-desktop/src/lib/telencephalonClient.ts⟫（getFlowSchema）／
  ⟪shadow-desktop/tests/pages/WorkflowStudioPage.test.tsx⟫（7 条）
- 父仓闸：⟪scripts/check-adk2-workflow-tools.mjs⟫（16 条 ＋ 27 格自检）／
  ⟪scripts/client-endpoint-map.txt⟫（208 条）／
  ⟪docs/superpowers/architecture/2026-10-31-agent-surface-endpoint-lock-matrix.md⟫（190 条）
- 上游：parietal 的 ⟪AGENTS.md⟫（2026-09-25 那次搬家）＋
  ⟪2026-11-26-adk2-workflow-node-params.md⟫（上一刀）
