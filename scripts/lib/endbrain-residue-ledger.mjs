/**
 * 端脑残留闸 —— **R1 登记台账**（数据）
 * ============================================================================
 *
 * ## 两本登记，各是什么
 *
 * ### 一、字符串位登记（R1_STRING_LEDGER）
 * 字符串字面量里的「端脑」**单独一档**：本闸**放行并登记**。
 * ⚠️ **登记的是「允许形态」（那一句原文），不是「几个」**（2026-12-15）：
 *   逐文件记个数 ⇒ ⇒ 「登记过 3 处」⇒ ⇒ 新写的**第 4 处**（一句全新的话）
 *   **不被判红** ⇒ ⇒ 尺子失明 ⇒ ⇒ 现在逐句登记 ⇒ ⇒ 新句不在名单里 ⇒ ⇒ 判红。
 * ⚠️ 一部分是**用户看得见的文案**（i18n / l10n）⇒ ⇒ 那是**产品措辞**
 *   （盘点文档 §8.2 的 B3 批次）⇒ ⇒ 不由本闸改。
 * ⚠️ 一部分是**测试用例名** ⇒ ⇒ 改了会让测试名与台账/报告脱钩
 *   ⇒ ⇒ 盘点文档 §8.4 列成「必须留」。
 * ⚠️ **到期条件**：until ＝ B3 用户可见文案批次完成后撤掉这一档 ⇒ ⇒ 那时它自己会红。
 *
 * ### 二、注释位登记（R1_COMMENT_LEDGER）—— **已到期 · 整档作废**
 * ⚠️ **B1 批次已于 2026-12-15 完成**（四个仓的注释口径全部改完）
 *   ⇒ ⇒ 盘点文档 §8.3 说的「B1 完成后这一档就该被删掉」⇒ ⇒ 到期了
 *   ⇒ ⇒ **注释位零容忍**：只许**史证词形**放行（端脑仓／端脑时代／旧版本路径／
 *   两个分类名），其余一切 ⇒ ⇒ 一律判红。
 * ⚠️ **这一本恒为空**（生成器不再写它）—— 判据在 lib/endbrain-residue.mjs，
 *   到期开关在 lib/endbrain-residue-registry.mjs 的 R1_COMMENT_LEDGER_EXPIRED。
 *
 * ## 齿在哪
 * ⚠️ 实际命中数 **超过**登记数 ⇒ ⇒ **判红** ⇒ ⇒ 新残留不许悄悄长出来。
 * ⚠️ 实际命中数 **少于**登记数 ⇒ ⇒ 打印「可收窄」（不是红）。
 *
 * ## why 三档（字符串位用）
 *   b3   用户可见文案（i18n / l10n）⇒ ⇒ 归 B3 批次
 *   test 测试用例名 ⇒ ⇒ §8.4 必须留
 *   live 运行期文案 / 内部标记
 *
 * ⚠️ **本文件是数据，不是判据** ⇒ ⇒ 判据在 ./endbrain-residue.mjs。
 * ⚠️ **本文件由 scripts/tools/gen-endbrain-ledger.mjs 重生成**
 *   （重生成只允许**把计数调到实际值**；不许趁重生成偷偷加豁免）。
 */

export const R1_STRING_LEDGER = {
  "encephalon:src/a2a/a2ui_i18n.rs": {
    "n": 1,
    "forms": [
      "\"这个端点把端脑的状态画成 A2UI 界面。\""
    ],
    "why": "live"
  },
  "encephalon:src/a2a/client.rs": {
    "n": 2,
    "forms": [
      "\"端脑必须收到 tool_call 事件\"",
      "\"端脑必须同时收到对端的正文\""
    ],
    "why": "live"
  },
  "encephalon:src/api/door.rs": {
    "n": 1,
    "forms": [
      "\"这台端脑面的这一扇门要凭据：读门认 shadow key 或 admin token，写门认 admin token\""
    ],
    "why": "live"
  },
  "encephalon:src/api/lobe_manifest.rs": {
    "n": 1,
    "forms": [
      "\"端脑面那条 capability-defaults 已下线（配置面迁大脑面）⇒ ⇒ {uri} 必须 404\""
    ],
    "why": "live"
  },
  "encephalon:src/api/neuron_public.rs": {
    "n": 1,
    "forms": [
      "\"带 /neuron 前缀 ⇒ 端脑面里没有那张面 ⇒ 必然失败\""
    ],
    "why": "live"
  },
  "encephalon:src/api/providers.rs": {
    "n": 7,
    "forms": [
      "\"云端代理只对端脑自己开放：请求需带进程内内部凭据（X-Brain-Internal）或 admin token\"",
      "\"门关着时必须带标记（让端脑能说真话，而不是冤枉用户的 key）：{text}\"",
      "\"端脑必须能过自己家的门 —— 否则它的云端链路当场断掉\"",
      "\"不许把端脑自己的门说成用户的 key 坏了：{err}\"",
      "\"{where_}：真上游给了模态 ⇒ ⇒ 端脑要标成 `upstream`（不许假装是按文档预设的）：{body}\"",
      "\"{where_}：上游真有一批吃图片的模型 ⇒ ⇒ 端脑也得说 image：{body}\"",
      "\"{where_}：上游把 PDF 写成 file ⇒ ⇒ 端脑要归一成 pdf：{body}\""
    ],
    "why": "live"
  },
  "encephalon:src/api/voice.rs": {
    "n": 1,
    "forms": [
      "\"向量逐字送海马体（端脑不改它）：{sent_embedding:?}\""
    ],
    "why": "live"
  },
  "encephalon:src/api/webrtc_route.rs": {
    "n": 5,
    "forms": [
      "\"没有叶区可接（端脑不许自己应答——那会变成「握上了、却没有大脑」）\"",
      "\"端脑\"",
      "\"端脑没把这个候选加进自己的 peer connection（{e}）\"",
      "\"媒体通道：端脑这边没有这个会话的 peer connection\"",
      "\"回程音频写不进端脑的音轨\""
    ],
    "why": "live"
  },
  "encephalon:src/api/well_known.rs": {
    "n": 2,
    "forms": [
      "\"Encephalon (端脑) agent runtime for {instance_name}\"",
      "\"A2UI (Agent-to-UI) v1.0 — 端脑可把内部状态渲染成组件树\""
    ],
    "why": "live"
  },
  "encephalon:src/boot.rs": {
    "n": 4,
    "forms": [
      "\"端脑递给海马体的必须是**宿主给的那个地址**（尾斜杠要洗掉）\"",
      "\"钥匙必须是**端脑自己那把 admin token** —— 不是从环境里另找一把\"",
      "\"宿主没告诉端脑脑面在哪 ⇒ ⇒ 不许凭空造一个端点\"",
      "\"端脑不许替宿主发明开发钥匙 —— 要开发后门，宿主自己递进来\""
    ],
    "why": "live"
  },
  "encephalon:src/flow/adapter/tool.rs": {
    "n": 1,
    "forms": [
      "\"工具节点必须真的调一次端脑工具\""
    ],
    "why": "live"
  },
  "encephalon:src/flow/runtime/tests.rs": {
    "n": 2,
    "forms": [
      "\"端脑的 flow 开了 isolationScope ⇒ ⇒ 事件里必须有 isolationScope\"",
      "\"引擎的事件与端脑自己补的事件必须是同一枚 invocationId\""
    ],
    "why": "live"
  },
  "encephalon:src/flow/schema/availability.rs": {
    "n": 1,
    "forms": [
      "\"端脑没有插件面 ⇒ 整个生态查无此承载体 ⇒ 这一种明确退役（wire schema 仍收它，老图仍能反序列化）\""
    ],
    "why": "live"
  },
  "encephalon:src/lobes/intent.rs": {
    "n": 5,
    "forms": [
      "\"  \\\"task_confirm\\\" —— 用户在确认/否定一个待建任务。字段：task_id(知道就填：可以从对话上下文里认；**不知道就留空**，端脑会按「当前待确认的任务」自己去取), confirmed(bool), modifications{title, due_time, priority, reminder}。\\n\"",
      "\"  \\\"task_update\\\" —— 用户要改任务。字段：task_id(知道就填：可以从对话上下文里认；**不知道就留空**，端脑会按「当前唯一待更新的任务」自己去取), title, status(pending/in_progress/completed/cancelled/overdue), due_time, priority(low/medium/high/urgent) —— 至少给一项要改的字段。\\n\"",
      "\"     ⚠️ value 只装**值本身**（「车牌号鲁A12345」⇒ value＝「鲁A12345」，不是整句）；一句话捎带了**好几个**事实（车型＋车牌）⇒ property/value 只填**最核心**的那一个，content 照抄整句，其余的端脑会自己拆。\\n\"",
      "\"  \\\"idea_confirm\\\" —— 用户在**回应一条想法提议**（\\\"做吧\\\"\\\"就做这个\\\"\\\"先放着\\\"\\\"不做了\\\"）。字段：confirmed(bool)，proposal_id(知道就填：可以从对话上下文里认提议号〔💡【想法提议 · 提议号】那轮里〕；**不知道就留空**，端脑会按「当前待确认的想法提议」自己去取)。\\n\"",
      "\"   \\\"task_*\\\" 只管用户在端脑里创建过的待办任务；用户说的「日程」若指手机日历上的事件，不许排成 task_update。\\n\""
    ],
    "why": "live"
  },
  "encephalon:src/lobes/mod.rs": {
    "n": 5,
    "forms": [
      "\"端脑的云端代理面把端脑自己挡在了门外 ({}): {}\"",
      "\"端脑自调用云端代理需要进程内内部凭据（X-Brain-Internal）；若目标不是本机，请检查端脑的部署拓扑（openai_base_url 指向了谁）\"",
      "\"不许再铸端脑全树零命中的那条路由；实际 {}\""
    ],
    "why": "live"
  },
  "encephalon:src/visual_task/agent_source.rs": {
    "n": 1,
    "forms": [
      "\"不许铸端脑全树零命中的那条路由；实际 {url}\""
    ],
    "why": "live"
  },
  "encephalon:src/visual_task/runner.rs": {
    "n": 1,
    "forms": [
      "\"{} 毫秒内没有收到帧（源：{}）⇒ ⇒ 帧通道断了（没人推帧？端脑没起？）{}\""
    ],
    "why": "live"
  },
  "neuron:src/asr/registry.rs": {
    "n": 1,
    "forms": [
      "\"default_runtime 在 runtime 内调用**必须不 panic**（端脑 boot 就在异步上下文里）\""
    ],
    "why": "live"
  },
  "neuron:src/capabilities/payloads.rs": {
    "n": 1,
    "forms": [
      "\"文档载荷收成 ContentBlock::Document（附件，不折 JSON；\\\r\n             线形是 OpenAI 的 file part ⇒ ⇒ 端脑那侧已经在发这个形状）；\\\r\n             但今天**没有任何 chat 引擎声明能读文档** ⇒ ⇒ 引擎那条腿如实拒绝\""
    ],
    "why": "live"
  },
  "neuron:src/tts/registry.rs": {
    "n": 1,
    "forms": [
      "\"boot 扫盘之后注册表里必须有这一条（端脑的已注册面不许恒空）\""
    ],
    "why": "live"
  },
  "shadow:shadow-desktop/src-tauri/src/brain_face.rs": {
    "n": 1,
    "forms": [
      "\"别人的端脑 ⇒ 不是自己的大脑\""
    ],
    "why": "live"
  },
  "shadow:shadow-desktop/src/components/__tests__/AppInitializer.test.tsx": {
    "n": 2,
    "forms": [
      "'①b 端脑那几发问不到（fetch 直接抛）⇒ 也是「问不到」⇒ **不**踢'",
      "'④ 本地模型那一发也打**大脑那张面**（neuron 路由挂在端脑面的根上）'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/components/business/SubsystemPanel/__tests__/memoryCount.test.tsx": {
    "n": 1,
    "forms": [
      "'旧端脑没这一格（或无数据）⇒ 照常显示数字 / `-`，不崩'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/components/business/__tests__/CapabilityDefaultsCard.test.tsx": {
    "n": 4,
    "forms": [
      "'⚠️ 端脑说**没人读**的那几档 ⇒ ⇒ 不给下拉（但**要说出来**）'",
      "'端脑说**有人读**的那几档 ⇒ ⇒ 照旧给下拉（含海马体那两档）'",
      "'⚠️ 端脑不服务那一档 ⇒ 那一档的候选**不可选**、且**说清原因**'",
      "'setLobeModels 拒绝 ⇒ 说真话报错，本地副本不落（先端脑后本地）'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/components/business/__tests__/LobeModelMatrixCard.test.tsx": {
    "n": 4,
    "forms": [
      "'行 = 端脑槽位表声明的档；「跟随全局」显示全局那一档的当前值'",
      "'⚠️ 老端脑没 per_lobe_capable ⇒ 退回旧口径（engine_resolved），不许自己造名单'",
      "'⚠️ 海马体那两格：端脑逐格声明「空着 ⇒ 用全局那一枚」⇒ 界面照说'",
      "'⚠️ 端脑说这一档的全局默认**没人读** ⇒ 界面不许装懂'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/components/chat/__tests__/BrainFaceBanner.test.tsx": {
    "n": 1,
    "forms": [
      "'① 端脑面被别人占着 ⇒ 必须出横幅'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/components/chat/__tests__/a2ui.inline.test.tsx": {
    "n": 1,
    "forms": [
      "'端脑这次没有画界面，它说：这里能看什么。'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/components/chat/__tests__/a2ui.live.test.tsx": {
    "n": 4,
    "forms": [
      "'A2UI — 对着活的端脑（live）'",
      "'端脑真的在 /a2a 上吐 **v1.0 的 createSurface**'",
      "'agents 视图也是活的（端脑自己的叶区就在那儿）'",
      "'活的端脑把 /a2a 挡在 shadow key 后面（没钥匙 ⇒ 401）'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/components/chat/__tests__/a2ui.test.tsx": {
    "n": 5,
    "forms": [
      "'把端脑的 SSE 字节切成 A2A 事件'",
      "'**端脑发的就是 @catalogId，客户端原样交给官方 SDK**（客户端不做协议翻译）'",
      "'官方 SDK 把端脑的字节吃成一块面（**TaskCard 落在自建目录里**）'",
      "'**组件 id 带连字符 ⇒ 官方必须拒**（负控：桌面端不替端脑改）'",
      "'**端脑发来 cancelled / overdue ⇒ 界面照样画得出来**'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/components/chat/__tests__/bookkeepingCard.test.tsx": {
    "n": 1,
    "forms": [
      "'失败：端脑原话逐字落在界面上'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/lib/__tests__/a2ui.catalog.test.ts": {
    "n": 2,
    "forms": [
      "'找不到端脑真字节 fixture'",
      "'发布契约**接受**端脑真字节里的每一个业务组件'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/lib/__tests__/a2ui.realbytes.test.tsx": {
    "n": 2,
    "forms": [
      "'真端脑的字节（活端脑打下来的，不是手写的）'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/lib/__tests__/aiSdkTransportClientTools.test.ts": {
    "n": 3,
    "forms": [
      "'随消息把**这台设备能跑的客户端工具**发给端脑'",
      "'形状是 OpenAI 的 function 形状（端脑按这个透传给 LLM）'",
      "'声明「等结果」—— 端脑才能在同一回合里接着说'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/lib/__tests__/asrFailure.test.ts": {
    "n": 3,
    "forms": [
      "'❼ 端脑回「没装引擎」⇒ 抛的是**归因过的错**（不是原始 JSON）'",
      "'❽ 端脑回「那枚没注册」⇒ 归因**逐字对上**'",
      "'❿ 非端脑的错（原样冒出去）⇒ 不许被套上归因'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/lib/__tests__/brainEndpoint.test.ts": {
    "n": 1,
    "forms": [
      "'端脑地址解析 —— 随机端口那一刀'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/lib/__tests__/brainModelDefaults.live.test.ts": {
    "n": 1,
    "forms": [
      "'❹ 能力目录读端脑新路由（且**不含** defaults 那两格）'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/lib/__tests__/brainStartupGate.test.ts": {
    "n": 3,
    "forms": [
      "'④ 端脑面自己说 **conflict** ⇒ **failed** ＋ 系统原话'",
      "'⑤ 端脑面自己说 **failed** ⇒ **failed** ＋ 系统原话'",
      "'⑧ 没有端脑面（web 形态）时，判定只靠探活 ⇒ 不许凭空说「起不来」'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/lib/__tests__/capabilityDefaults.test.ts": {
    "n": 18,
    "forms": [
      "'⚠️ 形态缺席（老端脑）⇒ 才看模态；形态与模态矛盾时**形态说了算**'",
      "'⚠️ 内置目录的本地 id（asr/tts）照旧要报（端脑解析不到）'",
      "'第 10 档 video_gen —— 「词表里有」≠「端脑服务」'",
      "'端脑没给 served（老端脑）⇒ 视频那一档判为「不服务」'",
      "'端脑给了 served ⇒ 以端脑为准（将来端脑真加了门面就自动放行）'",
      "'配了视频那一档 ⇒ 要报「用不了」（端脑不服务，不是引擎没注册）'",
      "'端脑说服务了这一档 ⇒ 不再报（端脑说了算）'",
      "'全局默认有人读（端脑那份清单）'",
      "'端脑说了 ⇒ 以它为准（**对话档除外**：它的全局默认走路由面）'",
      "'端脑没说（老端脑）⇒ 退回旧口径；连旧口径都是空 ⇒ ⇒ **不替它判**'",
      "'端脑说了 ⇒ 「没人读」的那几档**不在**有读者的名单里（互补）'",
      "'available 缺席（老端脑没这字段）⇒ 照旧进下拉（判不了 ≠ 没有）'",
      "'搬运判据：端脑那一列 available 真的被带进候选'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/lib/__tests__/clientTools.a2ui.test.ts": {
    "n": 2,
    "forms": [
      "'端脑只回纯文本（没画界面）⇒ **如实说**，事件那一半是空的'",
      "'端脑**既没画也没说话** ⇒ **仍然说「没画界面」**（不许说「已展开」）'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/lib/__tests__/clientTools.imageGen.test.ts": {
    "n": 2,
    "forms": [
      "'执行成功：调用端脑门面，结果 = { report, images[] }，且 report ≠ 全量'",
      "'pickReportPayload：模型只拿 report 那一句，base64 不回传端脑'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/lib/__tests__/clientTools.test.ts": {
    "n": 1,
    "forms": [
      "'字符串（JSON 文本）—— 端脑 `ToolCall.args` 的线上形态'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/lib/__tests__/clientTools.videoGen.test.ts": {
    "n": 2,
    "forms": [
      "'轮询用的是**端脑给回来的**模型 id（不是调用方给的那个）'",
      "'给了 task_id 却没给 model ⇒ 明确失败（端脑不落状态 ⇒ 少了它查不了）'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/lib/__tests__/documentsClient.test.ts": {
    "n": 1,
    "forms": [
      "'地址跟随端脑运行时配置（不是写死的 localhost）'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/lib/__tests__/encephalonConversationTurns.test.ts": {
    "n": 2,
    "forms": [
      "'端脑会话内容口径（桌面端）'",
      "'端脑返回的人设不会变成大脑发言'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/lib/__tests__/encephalonErrorCode.test.ts": {
    "n": 4,
    "forms": [
      "'端脑的机器码：客户端这一跳不许把它压成文案'",
      "'新形状 ⇒ 码解得出来（4040 ＝ 端脑的「没有」）'",
      "'老端脑的回错 ⇒ 异常对象上的码是**空的**（不是 0）'",
      "'**端到端**：记忆中心读面失败 ⇒ 调用方拿到端脑那枚码'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/lib/__tests__/encephalonVoicePerLobe.test.ts": {
    "n": 1,
    "forms": [
      "'⚠️ 绝不发 conversation_id（端脑没有那张映射 ⇒ 只会被静默丢掉）'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/lib/__tests__/hippocampusClient.test.ts": {
    "n": 1,
    "forms": [
      "'地址跟随端脑运行时配置（不是写死的 localhost:8081）'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/lib/__tests__/hippocampusErrorCode.test.ts": {
    "n": 1,
    "forms": [
      "'端脑面的形状解不出 ⇒ **不许冒充成海马体的码**'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/lib/__tests__/memoryStore.test.ts": {
    "n": 1,
    "forms": [
      "'不再持有自己的 apiBase —— 地址只来自端脑运行时配置'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/lib/__tests__/modelConfigProbe.test.ts": {
    "n": 5,
    "forms": [
      "'④ 5xx（端脑坏了）⇒ known:false'",
      "'⑤ 网络错（端脑没起）⇒ known:false'",
      "'⑦ 这一发打的是**端脑面**（不是 neuron 面）'",
      "'⑧ 这一发打的是 **client 的地址**（不是 platform 的写死值）—— 否则两发不是同一台端脑'",
      "'一张面，一个 base —— 两发必须打同一台端脑'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/lib/__tests__/neuronRegister.test.ts": {
    "n": 1,
    "forms": [
      "'❶ POST 到端脑那条注册路由，**体逐字是 camelCase**'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/lib/__tests__/ontologyClient.test.ts": {
    "n": 2,
    "forms": [
      "'从表格推断走端脑自己的面（**不带** /hippocampus 前缀）'",
      "'直接摄取走端脑那条路，body 带 defaultMap（**不建模板包**）'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/lib/__tests__/prefrontalClientAddress.test.ts": {
    "n": 3,
    "forms": [
      "'端脑地址的真相源'",
      "'客户端模块加载时不该抹掉用户配的端脑地址'",
      "'用户配的端脑地址不该被默认值写回持久化层'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/lib/__tests__/prefrontalClientDialect.test.ts": {
    "n": 3,
    "forms": [
      "'prefrontalClient 方言（端脑返裸体）'",
      "'端脑的裸体对象能被解开（createSession 不再抛）'",
      "'端脑的裸体数组能被解开（listSessions 不再抛）'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/lib/__tests__/promptSettings.test.ts": {
    "n": 3,
    "forms": [
      "'端脑链路（Tauri 桌面端）'",
      "'Tauri 下开会话仍然打端脑，不回退到本地桩'",
      "'Tauri 下消息流走端脑的 messages:stream，绝不直连 neuron'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/lib/__tests__/readDoorCredentials.test.ts": {
    "n": 1,
    "forms": [
      "'⑤ 两发打的是**同一个地址**（不是各打各的端脑）'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/lib/__tests__/webrtcPeer.test.ts": {
    "n": 4,
    "forms": [
      "'信令地址用端脑的**真实路由**（不是 /api/sessions/{id}/ws）'",
      "'发出去的 offer 帧与端脑的 `SignalingMessage::Offer` **逐字对齐**'",
      "'端脑的 `connected` 帧**不等于**媒体连上（状态仍 connecting）'",
      "'端脑报错 ⇒ 状态 error ＋ **原话冒出来**'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/lib/agui/__tests__/agui.live.test.ts": {
    "n": 3,
    "forms": [
      "'AG-UI — 对着活的端脑（live）'",
      "'端脑真的在 ag-ui:stream 上吐那 5 帧（客户端协议层吃得下）'",
      "'**客户端 driver 真的能对着活端脑跑完一轮**（收口事件 ＋ 真模型回话）'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/lib/agui/__tests__/aguiA2uiLive.test.tsx": {
    "n": 3,
    "forms": [
      "'AG-UI 承载的那块面 ⇒ 真端脑 ⇒ 真 DOM'",
      "'❶❷❸❹ 真端脑吐的面 ⇒ 真客户端吃下 ⇒ DOM 里那张卡真的画出来'",
      "'真端脑的任务表里那张卡（'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/lib/agui/__tests__/aguiBridge.test.ts": {
    "n": 2,
    "forms": [
      "'扁平形状 —— 不套 function(端脑自己包一次 ⇒ 两端不许各包一次)'",
      "'文本 ＋ 图片 ⇒ ⇒ 内联 data source(端脑不去拉)'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/lib/agui/__tests__/aguiClient.test.ts": {
    "n": 7,
    "forms": [
      "'逐帧取 data —— 端脑只发 data(不带 event 名)'",
      "'CUSTOM(端脑的工具结果) ⇒ ⇒ 收进 customs(不许丢) —— lobe 本地工具只走这一条路'",
      "'RUN_FINISHED 的 metadata.encephalonState ⇒ ⇒ 端脑自己的状态原样带出'",
      "'**没有**远程 URL 这条入口(端脑不去拉 ⇒ ⇒ 客户端必须内联)'",
      "'音频 ＋ 文档 ⇒ ⇒ part 类型按 MIME 分档(端脑按 type 收)'",
      "'逐事件吐出来 ⇒ ⇒ 请求体逐字是端脑认得的那份形状'",
      "'非 2xx ⇒ 抛且**带上端脑的原话**(用户能看懂自己错在哪)'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/lib/agui/__tests__/aguiDriver.test.ts": {
    "n": 2,
    "forms": [
      "'端脑点了名 ⇒ ⇒ 设备跑完 ⇒ ⇒ 结果随**下一次请求**带回去(续轮)'",
      "'RUN_ERROR ⇒ ⇒ 抛且**带上端脑的原话**'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/lib/agui/__tests__/aguiTurn.test.ts": {
    "n": 2,
    "forms": [
      "'端脑点了名 ⇒ ⇒ 界面执行 ⇒ ⇒ 结果随**下一次请求**带回去(续答也吐出来)'",
      "'RUN_ERROR ⇒ ⇒ 抛且**带上端脑的原话**'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/lib/openui/__tests__/openui.protocolRate.live.test.ts": {
    "n": 1,
    "forms": [
      "'端脑的叶区现在谁在干活？给我看状态'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/pages/__tests__/EncephalonStatusPage.test.tsx": {
    "n": 1,
    "forms": [
      "'端脑状态页：读请求递两把钥匙'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/pages/__tests__/ModelOnboardingPage.test.tsx": {
    "n": 2,
    "forms": [
      "'① 本地模型那一发打的是 **大脑那张面**（neuron 路由由端脑转发）'",
      "'④ 云那半问不到（401）⇒ 这一页说「连不上端脑」，**不是**「没配模型」'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/pages/__tests__/ProvidersPage.modelType.test.tsx": {
    "n": 1,
    "forms": [
      "'写入失败 ⇒ 把端脑原话显示出来（不许静默）'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/stores/__tests__/encephalonStore.test.ts": {
    "n": 3,
    "forms": [
      "'encephalonStore —— 端脑连接配置'",
      "'改了端脑地址 ⇒ 立刻同步给 client（不然请求还打老地址）'",
      "'设了 shadow key ⇒ 同步给 client（不然端脑一开鉴权就全量 401）'"
    ],
    "why": "test"
  },
  "shadow:shadow-desktop/src/stores/__tests__/identityStore.test.ts": {
    "n": 9,
    "forms": [
      "'端脑说背后有人 ⇒ 租户就是那个人格'",
      "'端脑说背后没人 ⇒ 退回 default 桶（老部署不变）'",
      "'端脑连不上 ⇒ 保持兜底租户、记下错误、且不标记 resolved（下次还会再试）'",
      "'解析失败之后再来一次会重试（端脑起来就自动切过去）'",
      "'端脑挂着不回 ⇒ 超时后回退兜底租户（不能永远挂着）'",
      "'并发的两次 resolve 只打一次端脑'",
      "'已经解析过就不再问端脑（看板每次拉取都调它）'",
      "'force 会重新问一次端脑（导入账号之后用）'",
      "'端脑答非 2xx 时当失败处理（不把错误当身份）'"
    ],
    "why": "test"
  },
  "synapse:src/lobe/a2a_server.rs": {
    "n": 1,
    "forms": [
      "\"会话 id 必须进 skill 的上下文（端脑把 params.id 设成会话 id）\""
    ],
    "why": "live"
  },
  "synapse:src/providers/model_capabilities.rs": {
    "n": 1,
    "forms": [
      "\"清单里的词 {:?} 不在端脑词表（{}）\""
    ],
    "why": "live"
  },
  "synapse:src/tenant.rs": {
    "n": 1,
    "forms": [
      "\"端脑自己的形状必须能落进海马体：{t}\""
    ],
    "why": "live"
  }
};

export const R1_COMMENT_LEDGER = {

};

/** 登记总处数（读数用 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const R1_STRING_LEDGER_TOTAL = 180;
export const R1_STRING_LEDGER_FILES = 72;
export const R1_COMMENT_LEDGER_TOTAL = 0;
export const R1_COMMENT_LEDGER_FILES = 0;
