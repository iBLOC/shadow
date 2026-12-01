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

- `clientEntryId`：客户端每次执行生成；同一 id 重试 ⇒ 同一 subject ⇒ 幂等（后写取代先写）。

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

## 6. 闸（scripts/check-bookkeeping.mjs，K1–K8）

- K1 只有一处存储（写 teach / 读 triples，GET 不写）
- K2 确认才写（两端 `requiresApproval === true`＋playbook 那句＋写路由只被工具执行路径调用）
- K3 两端同形（工具名称/描述/参数 JSON 逐字一致，复用 `check-client-tools` 口径）
- K4 门型（POST admin；GET 落既有 read）
- K5 词汇固定（端脑常量＋枚举；schema 必填 direction/amount/occurred_at）
- K6 写序与可见性（可选先写、必填后写；派生要求三格齐全）
- K7 派生读面（months/entries/summary 从本体来；月过滤；按币种分组）
- K8 入口/词表（agent-surface、两端路由、i18n/l10n 键、endpoint map）

`--self-test`：9 条内存变异，每条**恰好一红**；闸只在直接运行时判。已接 CI。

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

## 8. 仍然欠着（v1 边界）

- **真机级欠**：没有真 Tauri 窗口/真手机跑过「发截图 → 识别 → 确认 → 入账 → 账目页看得见」；读数是进程内＋契约级。
- 用户发的截图**仍不归档**（全产品既有缺口）⇒ 账目没有证据字节，来源只有对话本身。
- 没有改/删面（见 6.4）。
- 不写 user→账目关系（关系类型没有 HTTP 教授面）⇒ 本体图视图里账目不成邻域；账目页按前缀派生。
- 纯文本聊天模型发图会明确报错（既有闸），记账不绕过这一格。

## 9. 读数

- 端脑 `cargo test --offline --lib bookkeeping`：**10/10**（假存储模拟 supersede/写序/半截不可见/月形状/多币种/幂等）。
- 桌面新增判据：**15/15**（工具定义／卡片三态／页面）；全量 vitest **1969 过 / 0 红 / 35 跳**。
- 移动新增判据：**14/14**（工具 8＋卡片 3＋面板 3）；全量 **1492 过 / 15 跳 / 3 红** —— 三条红是台账记录的**基线三件**（`flow_resume`／`generate_image`／`generate_video`），零新增。
- 收尾修复：`memory_center` **10/10**（修前六红：chips 的 Expanded 撞无界宽度）；能力工具计数 **16**（`calendar_delete_event`）＋设置页两格按语义挑输入框，两文件 **13/13**。
- 闸级：check-bookkeeping 8/8＋自检 9/9；端点地图记账条目 0 违例；agent-surface 0 阻断；client-tools 0 阻断；i18n 键完备；l10n 生成物同步；门策略＋镜像 parity 全绿；账本闸零违规。
- 编译级：`cargo check --offline --lib` EXIT=0；桌面 `tsc --noEmit` EXIT=0；`flutter analyze` 本刀文件零新增。
- ⚠️ 真机级欠：发截图 → 识别 → 确认 → 入账 → 账目页，没在真机／真 Tauri 窗口走过。
- ⚠️ 流水线级欠：桌面那半与闸未提交；端脑在侧分支 `fix/agui-attachment-only-turn`，CI 没跑过这一刀。
