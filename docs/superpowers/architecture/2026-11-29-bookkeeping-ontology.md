# 基于本体的记账：订单截图 → VLM → 确认 → 本体账目

**状态**：已落地（契约级＋闸级＋编译级；真机级欠，见文末）。
**一句话**：记账没有新表——账目就是本体里的三元组，派生读面只从本体来；写入必须经用户确认。

## 1. 为什么本体够用（不新增存储）

本体三元组 = 带 `ontology_kind=triple` 的图边。`POST /api/ontology/{tenant}/teach` 可写任意
subject + 带类型字面量的属性，并**自动登记属性类型**（`ingest`/`teach` 才会落 schema）。
属性**单值、后写取代先写** ⇒ 同一 subject 重试天然幂等。
`GET /api/ontology/{tenant}/triples` 可按 subject/predicate 过滤 ⇒ 派生读面不需要第二份存储。

全仓此前没有任何记账领域实现——这是绿地，不是改造。

## 2. 本体模型（唯一真相源）

- 账目实体：subject `bookkeeping:<uuid>`（tenant 隔离即归属；v1 不写 user→账目关系，见「欠着」）。
- 固定属性词汇（**端脑常量，两端不许各写一份**）：

| 谓词 | 类型 | 说明 |
|---|---|---|
| `bookkeeping_amount` | number | 必填 |
| `bookkeeping_direction` | string | `expense` \| `income`，必填 |
| `bookkeeping_currency` | string | ISO 4217，默认 `CNY` |
| `bookkeeping_merchant` | string | 可选 |
| `bookkeeping_occurred_at` | date | `YYYY-MM-DD` 或 `YYYY-MM-DDTHH:MM[:SS]`，必填 |
| `bookkeeping_category` | string | `food|transport|shopping|housing|entertainment|medical|education|salary|red_packet|refund|other` |
| `bookkeeping_note` | string | 可选 |
| `bookkeeping_reverses` | string | 可选：这一笔冲的是哪一笔（冲正笔指回原笔） |
| `bookkeeping_evidence` | string | 可选：订单/收据截图归档后的 artifactId（证据图） |

- 关系：`owns_bookkeeping`（`user:{tenant}` →账目）—— 账目因此进**本体图邻域**；
  `bookkeeping_to_merchant/person/place`（账目 → 实体）。
- `clientEntryId`：客户端每次**工具调用**生成；同一 `toolCallId` 的重试/重批复用
  同一个 id ⇒ 同一 subject ⇒ 幂等（后写取代先写）⇒ 网络失败重试不重复入账。
- 归属关系（`user:{tenant}` →账目）在**必填三格之后**写（给本体图用；读面只认
  三格齐全，所以它不影响「半截写不可见」那一格）。

## 3. 写序＝提交语义

可选字段先写，**必填三格（amount/direction/occurred_at）最后写**。派生读面要求三格齐全 ⇒
**半截写不可见**：写到一半失败时，用户不会看到一条「存在但残缺」的账目，也不会出现
「报失败却已入账」。这条写序是闸 K6 钉死的行为，不是实现细节。

## 4. 派生读面

`GET /shadow/v1/bookkeeping/entries?month=&direction=` 从 `list_ontology_triples()` 派生：
- `month` 严格 `YYYY-MM`（形状不符直接 400，不猜）；空月返回空列表（空＝没有账目，不是缺数据）。
- `summary` **按币种分组**，绝不跨币种求和；`months` 是出现过的月份。
- GET 只读：读面不写本体（闸 K1：写走 teach、读走 triples，GET 不写）。

## 5. 端到端链（五格）

1. **发图**：截图走既有附件链（AG-UI image part → 端脑 → `image_url` data URL）。VLM＝**当前聊天模型**——发图本来就必须是能读图的模型（`ensure_model_accepts_attachments` 对不吃图片的模型**明确报错**，不静默）。不新增独立视觉档。
2. **识别**：端脑在 system prompt 追加 `BOOKKEEPING_PLAYBOOK`（仅当本轮 client tools 含记账工具）：金额/方向看不清先问不猜；可选字段看不清省略；没有日期不许拿今天顶替。
3. **确认**：`bookkeeping_record` 两端都是 `requiresApproval: true` ⇒ 桌面 `ToolApprovalCard`／移动「允许/拒绝」工具卡。playbook 明确：**用户点确认前不许说「已记账」**。拒绝 ⇒ 不写，以「denied by user」回传。
4. **执行**：批准后客户端 `POST /shadow/v1/bookkeeping/entries`（admin 门；读落既有 `/shadow/v1/* read`）⇒ teach 七格 ⇒ 返回 canonical entry；失败显示端脑**原话**（校验/HTTP 原因），不假装成功。卡片三态：待入账／已入账／失败（缺必填格禁用批准并点名缺哪格）。
5. **查看**：桌面 `/bookkeeping` 侧栏页；移动端「记忆」中心新增「账目」格＋ `/bookkeeping` 深链页——两处**同一份实现**（移动 `BookkeepingPanel`），月选择、币种汇总、明细、空态与错误态分开（空≠错）。

`bookkeeping_list`（只读）回答「这个月花了多少」；模型只引用工具返回的数字。

### 5.1 改/删（2026-12-01）

- **删除 ＝ 撤回**（`DELETE /shadow/v1/bookkeeping/entries/{id}`，admin）：逐条
  `retract` 这笔账在本体上的全部行（属性 ＋ 实体关系 ＋ 归属关系）⇒ 硬删、
  不可恢复 ⇒ 界面**两步确认**。
- **更正 ＝ 冲正 ＋ 新笔**（`POST /shadow/v1/bookkeeping/entries/{id}/reverse`）：
  写一条方向相反的新笔并把 `bookkeeping_reverses` 指回原笔；原笔不动
  ⇒ 审计痕迹完整；汇总照常包含冲正笔（原笔＋冲正笔配平，更正笔再计一次）。
- 撤回要一条新的 HTTP 面：海马体 `DELETE /api/ontology/{tenant}/triples/{id}`
  （store 的 `retract` 原本没有 HTTP 面 ⇒ 新增 handler ＋ 路由 ＋ face 描述）。

### 5.2 证据图（2026-12-01）

- 用户发的**所有聊天图片**在发送那一刻归档进资料库（`kind=artifact`,
  `source=chat_attachment`）；桌面端用户气泡按 artifactId 取字节重画。
- 记账草稿带 `evidenceArtifactId`（当轮第一张图的归档 id）⇒ 账目有证据字节，
  且与资料库里那份是同一对象。
- 归档失败**不挡发送**（只记日志）：图照样给大脑，资料库里没有 ⇒ 如实降级。

## 6. 闸（scripts/check-bookkeeping.mjs，K1–K18）

- K1 只有一处存储（写 teach / 读 triples，GET 不写）
- K2 确认才写（两端 `requiresApproval === true`＋playbook 那句＋写路由只被工具执行路径调用）
- K3 两端同形（工具名称/描述/参数 JSON 逐字一致，复用 `check-client-tools` 口径）
- K4 门型（POST admin；GET 落既有 read）
- K5 词汇固定（端脑常量＋枚举；schema 必填 direction/amount/occurred_at）
- K6 写序与可见性（可选先写、必填后写；派生要求三格齐全）
- K7 派生读面（months/entries/summary 从本体来；月过滤；按币种分组）
- K8 入口/词表（agent-surface、两端路由、i18n/l10n 键、endpoint map）
- K9 改/删（撤回硬删＝两步确认；冲正指回原笔＋新笔；路由/门型/两端界面）
- K10 归属关系（seed 登记 `owns_bookkeeping`；入账在三格之后写）
- K11 幂等（`clientEntryId` 按 `toolCallId` 复用，两端都递下去）
- K12 证据图（聊天图片发送即归档；草稿带 `evidenceArtifactId`）
- K13 枕叶读图面（`image_understanding` 技能注册；`NeuronVisionClient` 的 VLM id 能按请求换）
- K14 三段分派（模型吃图 ⇒ 直送；不吃 ⇒ 读 `lobe_models["occipital"]`；配了走枕叶、没配画卡）
- K15 图没读到就不猜（图从请求体拿掉；system 写「没有被读取」；卡片是基础目录可渲染的 v1.0 面）
- K16 卡片与提示词真的送达（`TelencephalonStreamEvent::A2ui` → driver → AG-UI `ACTIVITY_SNAPSHOT`；`TurnPrompt.vision` 拼进 system）
- K17 按钮不是假按钮（`openModelSettings` 在端脑卡片／桌面 handler／移动 handler 三处逐字一致）
- K18 会话轮存图片引用（用户轮 `artifact_ids` 落盘；AG-UI part 带 `metadata.artifactId`；移动端旧轮按引用重画）

`--self-test`：19 条内存变异（含 K13–K18 各一条），每条**恰好一红**；闸只在直接运行时判。已接 CI。

### 6.1 图进模型的三种走法（2026-12-01）

1. **对话模型自己吃图** ⇒ `image_url` 直送（与从前逐字一致）。
2. **不吃、枕叶配了 VLM**（`lobe_models["occipital"]`，界面上的「枕叶 · 对话模型（能看图）」）
   ⇒ **内嵌枕叶**（`OccipitalLobe`，与 temporal/prefrontal/parietal 同一种形态）在 ⇒ 进程内读；
   独立进程 `occipital-lobe` 在 ⇒ 走 A2A `image_understanding`；
   都没有（老部署/被放到远端）⇒ 用**同一枚配置的 VLM** 经大脑自己的 chat face 读（不是换模型、问法同一份）；图不再进对话模型请求体。
3. **不吃、枕叶也没配** ⇒ 不猜图：图拿掉、system 写「图片没有被读取」、对话里画
   `shadow.configure-vision` 卡（基础目录 `Column`/`Text`，中英双语；带一个
   `Button`「去设置」——`action.event.name = openModelSettings`，桌面/移动各自导航到模型页）。
   卡片经 `TelencephalonStreamEvent::A2ui` 到 AG-UI 的 `ACTIVITY_SNAPSHOT`（与入口预置的面同一套形状）。

## 7. 真撞到的坑（写代码时撞的，不是设计时预判的）

1. **端点地图的尺子读 Dart 字面量**：`normalizeDartPath` 把字面量里 `?` 之后整段剥掉；
   `$ident` 插值被认成路径参数；方法固定（`_adminGet` 等）且参数是**裸变量**（字面量里没有字符串）的调用**整条跳过**。
   ⇒ 查询串必须写在字面量里（`'/…/entries?${Uri(queryParameters: q).query}'`，与 graph 面同一写法），
   写成 `entries$qs` 会被认成 `entries{param}`（表里的行当场红），把整路径提到变量里则尺子**看不见**这条调用。
   代码里有注释钉这一点。
2. **`/shadow/v1/*` 通配已经覆盖新端点**：端点判定表（matrix）对新路由的覆盖来自通配 token，
   而不是逐端点登记——「被覆盖」成立，但它是通配不是专行；门策略（door_policy.txt）则是逐行写
   `POST admin`，GET 落 `/shadow/v1/* read`。
3. **确认闸住在客户端，不在服务端**：端脑不知道「用户是否确认过」；安全阀是两端
   `requiresApproval`＋playbook 措辞＋卡片三态。服务端只校验形状。
4. **幂等依赖 clientEntryId**：网络失败重试若客户端重新生成 id 会重复入账；v1 接受（账目页看得见），
   改/删一并作为后续（本体有 `retract` 但没有 HTTP 面，先定产品口径：撤回 vs 冲正）。
5. **「第五格」不是加一个 chip 那么便宜**：账目这一格落进「记忆」中心之后，chips 那一行从四格变五格。
   第一版把那一行改成横向 `SingleChildScrollView` ⇒ 两个真坑同时踩：① chips 里的 `Expanded` 在
   **无界宽度**下渲染期断言「RenderFlex children have non-zero flex but incoming width constraints
   are unbounded」⇒ 整屏红；② 那一行成了组件树里**第一个 Scrollable** ⇒ 判据的
   `scrollUntilVisible` 默认滚「第一个可滚动」⇒ 横轴滚到底也滚不到纵列的「记忆条目」。
   ⇒ 退回**固定宽度行 ＋ Expanded 均分**（窄屏文字省略、五格都点得到），判据不用知道布局细节。
6. **共享索引里的「暂存删除」比代码 bug 更危险**：收尾时发现 index 里排着 8 个文件的
   `D`（6 个账目面 ＋ 2 个名字/日历工具面），而工作树里这些文件与 HEAD **逐字一致**（sha256 对账）。
   ⇒ 谁用共享索引整单提交，账目页／面板／名字提供者就**整批从 HEAD 删掉**。
   ⇒ 处置：`git reset HEAD -- <paths>` 把 index 复原（内容零变化）；教条：**收尾必查
   `git status | grep '^D'`**，工作树＝HEAD 时那不是「在飞删除」，是索引噪音。
7. **加了第二个技能，卡上只剩一个**（2026-12-01）：synapse `LobeApp::build` 在循环里
   `card.skills(vec![…])` 整份替换 ⇒ 以前每个叶区只注册一个技能 ⇒ bug 没露头；
   枕叶加 `image_understanding` 后，卡上只剩 HashMap 遍历到的最后一个（顺序不确定）
   ⇒ 端脑按技能找叶区有一半概率找不到。改成一次装齐 ＋ synapse 判据。
   通形：**「以前只有一个」不是「只支持一个」**。

## 8. 仍然欠着（v2 边界）

- **真机级欠**：没有真 Tauri 窗口/真手机跑过「发截图 → 识别 → 确认 → 入账 → 账目页看得见」；读数是进程内＋契约级。
- **移动端旧轮图片**：已落（端脑用户轮存 `artifact_ids`；移动端 `ConversationTurn.fromJson` 读它、旧轮用 `ArtifactImageTile` 按引用重画；桌面端本来就有）。
- 撤回是**硬删**（海马体 `retract` 删边）⇒ 删了不可恢复；界面用两步确认兜着（没有回收站）。
- 冲正笔与原笔的**配对**只在 `bookkeeping_reverses` 那一格（账目页标「冲正」），没有做「两笔折叠成一组」的展示。
- 纯文本聊天模型发图：**已不再是死路**（2026-12-01 三段分派）—— 枕叶配了 VLM ⇒ 读成文字后继续；没配 ⇒ 对话里画配置卡，模型不猜图。
- 枕叶**也有内嵌实现**（`OccipitalLobe`，与 temporal/prefrontal/parietal 同一种形态）⇒ 默认部署进程内就能读图；独立进程 `occipital-lobe` 仍是可选项；两者都没有时才用同一枚配置的 VLM 直调。
- 多图**并发**（`join_all`，顺序保持）；单图描述**截断到 4000 字**并明说（「…（描述过长，已截断）」）。
- 「去设置」是**真按钮**（基础目录 `Button` ＋ `openModelSettings`；桌面/移动各一个 handler；K17 钉三处动作名一致）。

## 9. 读数（2026-12-01 补）

- **附件三段分派（2026-12-01）**：枕叶 `cargo test --offline` **52 过／0 红**（新增 4：请求两形状、无字节拒绝、VLM id 进请求体）；端脑新判据 **8/8** ＋ 全量 lib **1351 过／1 红**（唯一红＝台账在案的 `api::images::tests::png_dimensions_are_read_from_the_header`；新增 1 条「枕叶没跑 ⇒ 同一枚 VLM 经大脑 chat face 读」＋ 会话轮图片引用 3 条 ＋ 内嵌枕叶 2 条）；闸 **18/18** ＋ 自检 **19/19**；桌面 A2UI 判据 **25/25**（新增按钮动作 2）＋ `tsc --noEmit` EXIT=0 ＋ 全量 vitest **1981 过／0 红／35 跳**；移动 `agui_a2ui_activity` **10/10**（新增 actionStream 1）＋ A2UI widget **11/11** ＋ 客户端/轮次 **74/74** ＋ `flutter analyze` 0 issue；真文件变异（覆盖读法改成 `temporal`、会话轮 `artifact_ids` 字段去掉）**各恰好红 1 条**（K14／K18）。多图并发、单图描述截断 4000 字、内嵌枕叶（与其它三个叶区同一种形态）、枕叶不可达时的直调 VLM 兜底、卡片「去设置」真按钮（K17）、会话轮图片引用（K18）已随同一刀补齐。
- 端脑 `cargo test --offline --lib bookkeeping`：**21/21**（含撤回/冲正/归属/证据/幂等的新判据）；全量 lib **1325 过 / 1 红** —— 那 1 条是台账记录的**既有红** `api::images::tests::png_dimensions_are_read_from_the_header`（不是本刀面）。
- 桌面新增判据：**19/19**（工具定义 10／卡片三态 4／页面 5，含删除/更正/幂等/证据）；全量 vitest 见 CI 前最后一轮读数。
- 移动新增判据：**15/15**（工具 10＋卡片 3＋面板 5，含删除/更正/幂等/证据）；全量 **1496 过 / 15 跳 / 3 红** —— 三条红是台账记录的**基线三件**（`flow_resume`／`generate_image`／`generate_video`），零新增。
- 闸级：check-bookkeeping **16/16**＋自检 **17/17**（K9 改/删、K10 归属、K11 幂等、K12 证据、K13–K16 图片分派）；端点地图记账条目 0 违例；门策略 83 条规则全命中；i18n 1271/1271；l10n 同步；账本闸工作树面零违规。
- 编译级：端脑 `cargo check --offline --lib` EXIT=0；海马体 `cargo check -p hippocampus-server` EXIT=0；桌面 `tsc --noEmit` EXIT=0；`flutter analyze` 本刀文件 0 error。
- ⚠️ 真机级欠：发截图 → 识别 → 确认 → 入账 → 账目页（＋删除/更正/证据图），没在真机／真 Tauri 窗口走过；三段分派的真机两条链路同样未走。
