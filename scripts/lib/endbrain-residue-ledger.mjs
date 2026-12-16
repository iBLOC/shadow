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
export const R1_STRING_LEDGER_TOTAL = 47;
export const R1_STRING_LEDGER_FILES = 23;
export const R1_COMMENT_LEDGER_TOTAL = 0;
export const R1_COMMENT_LEDGER_FILES = 0;
