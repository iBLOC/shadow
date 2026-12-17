#!/usr/bin/env node
/**
 * 记账闸 —— 「订单截图 → VLM → 用户确认 → 本体账目」这一刀的门面
 * ============================================================================
 *
 * ## 它钉什么
 *
 * 这一条能力的危险不在「读不出金额」，而在**看起来记上了、其实没记**（或反过来，
 * 用户还没点头就已经写进去了）。所以判据量的是整条链：
 *
 *   K1 **只有一处存储**：写走本体 `teach`、读走本体 `triples`，大脑里没有
 *      第二份账单表（失败长得像成功那一族）。
 *   K2 **确认才写**：两端 `bookkeeping_record.requiresApproval === true`；
 *      playbook 明确写「用户点确认才会写入」。
 *   K3 **两端同形**：工具名/描述/参数（必填三格 ＋ 固定词表）逐字一致
 *      —— 同一个模型在手机和电脑上行为不一样，就是漂。
 *   K4 **门型**：`POST /shadow/v1/bookkeeping/entries` 是写门（admin）；
 *      GET 落既有读门。
 *   K5 **词汇固定**：七格谓词常量 ＋ 方向/分类词表；金额按 number、日期按
 *      date 写。
 *   K6 **写序＝提交语义**：可选字段先写、必填三格最后；派生要求三格齐全
 *      ⇒ 半截写不可见。
 *   K7 **派生读面**：月过滤 / 按币种分组 / 月份列表都从本体派生；
 *      **不跨币种求和**。
 *   K8 **入口/词表**（2026-12-03 翻锚）：本体浏览器进 agent-surface／两端
 *      路由／两端词表；记忆中心**吸收**（本体子面＝浏览器 panel）；账目的
 *      endpoint map 行照旧（客户端方法被聊天工具用着）。
 *   K9 **改/删两件事**：删除＝撤回（硬删，两步确认）；更正＝冲正（反向新笔
 *      指回原笔）＋新笔 —— 路由/门型/领域函数都要在；**操作面在两端聊天
 *      工具里**（`bookkeeping_delete`／`bookkeeping_correct`，描述逐字同形）。
 *   K10 **归属关系**：`user:{tenant}` →账目 的关系在 seed 里登记、入账时
 *      在三格之后写（不写 ⇒ 本体图里没有这笔账）。
 *   K11 **幂等**：`clientEntryId` 按 `toolCallId` 复用（同一次调用的重试/
 *      重批落在同一个本体主体上 ⇒ 不重复入账）。
 *   K12 **证据图**：聊天图片发送那一刻归档（`source: chat_attachment`），
 *      账目草稿带 `evidenceArtifactId`（有图可点开）。
 *   K13 **枕叶有「读这张图」那一面，且 VLM 可换**：`image_understanding`
 *      技能注册在枕叶、`NeuronVisionClient` 的 chat 模型能按请求换
 *      （大脑递下来的那枚生效值）；否则「枕叶没配 VLM」这一格永远说不清。
 *   K14 **三段分派在大脑**：模型吃图 ⇒ 直送；不吃 ⇒ 读
 *      `lobe_models["occipital"]`，配了就走枕叶、没配就走卡片 —— 分派
 *      与真正发请求用的是**同一份模型解析序**。
 *   K15 **图没读到就不猜**：图从请求体里拿掉、系统提示词写「没有读取」、
 *      卡片是基础目录可渲染的 v1.0 面（两端都画得出来）。
 *   K16 **卡片与提示词真的送达**：`EncephalonStreamEvent::A2ui` 经
 *      driver 到 AG-UI 的 `ACTIVITY_SNAPSHOT`；`TurnPrompt.vision` 真的
 *      拼进 system 消息（写了不接 ⇒ 失败长得像成功）。
 *   K17 **按钮不是假按钮**：卡片的 `openModelSettings` 在大脑 / 桌面 /
 *      移动三处**逐字一致**（只改一端 ⇒ 画得出来、按下去没人管）。
 *   K18 **会话轮存图片引用**：用户轮的 `artifact_ids` 落盘（同一格事实信封）、
 *      AG-UI part 带 `metadata.artifactId`、移动端按引用重画（重开不走丢）。
 *      ⚠️ **逐段认形状**（2026-12-17 那一刀）：这条链有五段（归档 → part 的
 *      metadata → 大脑取值 → 落盘 → 重开重画）⇒ ⇒ 断**任何一段**都是「图
 *      发出去了、重开就没了」⇒ ⇒ 失败长得像成功 ⇒ ⇒ 每段各有一格。
 *      ⚠️ **接线那一格**认的是「那个**按下标**存归档 id 的 Map 有没有被**传进**
 *      parts 构造函数」，**不是**「文件里出现过 `artifactId` 这个词」
 *      （注释里写一遍就绿 ⇒ ⇒ 灯没接线也照样绿）。
 *
 * ## 用法
 *
 *   node scripts/check-bookkeeping.mjs              # 判
 *   node scripts/check-bookkeeping.mjs --self-test  # 判据自检（N/N）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（大脑仓没 checkout ⇒ ≠ 没问题）。
 */

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { sibling } from './lib/sibling-repo.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const RULE_COUNT = 18;

function hits(src, needle) {
  if (!needle) return 0;
  return src.split(needle).length - 1;
}

function readText(path) {
  return existsSync(path) ? readFileSync(path, 'utf8') : '';
}

/** 取一段窗口（按标记定位，前后各留一点）——**不要整份裸搜**。 */
function blockAround(src, marker, after = 3200) {
  const i = src.indexOf(marker);
  if (i < 0) return '';
  return src.slice(i, Math.min(src.length, i + after));
}

/**
 * 取一个**工具定义块** —— 从标记到**下一个**工具定义为止。
 *
 * ⚠️ 为什么不用固定窗口：`bookkeeping_record` 的描述会变长（2026-12-01 那一刀
 * 加了「实付 ¥0 是先用后付」）⇒ ⇒ 固定 3200 字符的窗口会把块尾的 `required`
 * 切掉 ⇒ ⇒ K3 当场红（**判据自己**的窗口太短，不是代码错了）。
 * ⚠️ 也不能无限放大：放太大就会把下一个工具的 schema 算进来 ⇒ ⇒ 「缺格」
 * 被邻居喂饱 ⇒ ⇒ 变异零红。
 */
function toolBlock(src, marker) {
  const i = src.indexOf(marker);
  if (i < 0) return '';
  const rest = src.slice(i);
  const cuts = [rest.indexOf('.register({', 1), rest.indexOf('ClientTool(', 1)].filter(
    (n) => n > 0,
  );
  return rest.slice(0, cuts.length ? Math.min(...cuts) : rest.length);
}

/**
 * 取一个**函数体**（从标记到下一个**顶格** `}`）—— **认形状不认关键词**。
 *
 * ⚠️ **为什么不用固定窗口**：窗口会把下一个函数算进来 ⇒ ⇒ 「缺格」被邻居
 *   喂饱 ⇒ ⇒ 变异零红（这一族的老教训）。
 * ⚠️ **为什么切到顶格 `}`**：函数体里的嵌套收口都是缩进的 ⇒ ⇒ 顶格那个
 *   才是这个函数的结尾。
 */
function fnBody(src, marker) {
  const i = src.indexOf(marker);
  if (i < 0) return '';
  const j = src.indexOf('\n}', i);
  return j < 0 ? src.slice(i) : src.slice(i, j);
}

/** 工具块里的 description（单行双引号）——两端都按这一份形状抽取。 */
function describedAs(block) {
  const m = block.match(/description:\s*\n?\s*(["'])([\s\S]*?)\1/);
  return m ? m[2].trim() : '';
}

/**
 * 判据源 —— 一条规则只读它要的那几份文件。
 */
export function readSources() {
  const tel = sibling(REPO_ROOT, 'encephalon');
  const occ = sibling(REPO_ROOT, 'occipital');
  const brainFiles = {
    brainBookkeeping: join(tel, 'src', 'bookkeeping', 'mod.rs'),
    brainApi: join(tel, 'src', 'api', 'bookkeeping.rs'),
    brainDoor: join(tel, 'src', 'api', 'door_policy.txt'),
    brainAgentLoop: join(tel, 'src', 'tools', 'agent_loop.rs'),
    // 附件三段分派（K13–K16）—— 分派在叶子层，卡片与事件在另外几处。
    brainLobes: join(tel, 'src', 'lobes', 'mod.rs'),
    brainA2ui: join(tel, 'src', 'a2a', 'a2ui_v1.rs'),
    brainClient: join(tel, 'src', 'a2a', 'client.rs'),
    brainAgui: join(tel, 'src', 'api', 'shadow', 'agui.rs'),
    brainShadow: join(tel, 'src', 'api', 'shadow.rs'),
    // 会话轮的持久化（图片引用那一格走同一份事实信封）。
    brainConversations: join(tel, 'src', 'api', 'shadow', 'conversations.rs'),
    occipitalMain: join(occ, 'src', 'main.rs'),
    occipitalNeuron: join(occ, 'src', 'neuron_client.rs'),
  };
  const missing = [];
  if (!existsSync(brainFiles.brainBookkeeping)) missing.push(tel);
  if (!existsSync(brainFiles.occipitalMain)) missing.push(occ);

  const sources = {
    brainBookkeeping: readText(brainFiles.brainBookkeeping),
    brainApi: readText(brainFiles.brainApi),
    brainDoor: readText(brainFiles.brainDoor),
    brainAgentLoop: readText(brainFiles.brainAgentLoop),
    brainLobes: readText(brainFiles.brainLobes),
    brainA2ui: readText(brainFiles.brainA2ui),
    brainClient: readText(brainFiles.brainClient),
    brainAgui: readText(brainFiles.brainAgui),
    brainShadow: readText(brainFiles.brainShadow),
    brainConversations: readText(brainFiles.brainConversations),
    occipitalMain: readText(brainFiles.occipitalMain),
    occipitalNeuron: readText(brainFiles.occipitalNeuron),

    desktopTools: readText(join(REPO_ROOT, 'shadow-desktop', 'src', 'lib', 'clientTools.ts')),
    desktopClient: readText(
      join(REPO_ROOT, 'shadow-desktop', 'src', 'lib', 'encephalonClient.ts'),
    ),
    // AG-UI part 的 metadata（artifactId 从这儿进请求体）。
    desktopAguiClient: readText(
      join(REPO_ROOT, 'shadow-desktop', 'src', 'lib', 'agui', 'client.ts'),
    ),
    desktopConversation: readText(
      join(REPO_ROOT, 'shadow-desktop', 'src', 'pages', 'ConversationPage.tsx'),
    ),
    desktopCard: readText(
      join(REPO_ROOT, 'shadow-desktop', 'src', 'components', 'chat', 'ToolCallMessageCard.tsx'),
    ),
    desktopApp: readText(join(REPO_ROOT, 'shadow-desktop', 'src', 'App.tsx')),
    desktopI18nZh: readText(join(REPO_ROOT, 'shadow-desktop', 'src', 'i18n', 'zh-CN.json')),
    desktopI18nEn: readText(join(REPO_ROOT, 'shadow-desktop', 'src', 'i18n', 'en-US.json')),

    mobileTools: readText(
      join(REPO_ROOT, 'shadow-mobile', 'lib', 'services', 'client_tools', 'client_tool_registry.dart'),
    ),
    mobileClient: readText(
      join(REPO_ROOT, 'shadow-mobile', 'lib', 'services', 'encephalon', 'encephalon_client.dart'),
    ),
    mobileChat: readText(join(REPO_ROOT, 'shadow-mobile', 'lib', 'providers', 'chat_provider.dart')),
    // AG-UI part 的 metadata（移动端那一半 —— 与桌面端 `client.ts` 逐字对等）。
    mobileAguiClient: readText(
      join(REPO_ROOT, 'shadow-mobile', 'lib', 'agui', 'agui_client.dart'),
    ),
    // 移动端：legacy 载荷 ⇒ AG-UI 内联附件（`artifactId` 在这儿从载荷取出来）。
    mobileAguiDeviceTool: readText(
      join(REPO_ROOT, 'shadow-mobile', 'lib', 'agui', 'agui_device_tool.dart'),
    ),
    // 用户气泡按引用重画（重开时旧轮没有本地路径）。
    mobileLocalChat: readText(
      join(REPO_ROOT, 'shadow-mobile', 'lib', 'widgets', 'chat', 'local_chat_view.dart'),
    ),
    mobileCard: readText(
      join(REPO_ROOT, 'shadow-mobile', 'lib', 'widgets', 'chat', 'tool_call_card.dart'),
    ),
    // A2UI 面里的按钮出口（K17）—— 动作名三处逐字一致（大脑卡片 /
    // 桌面 handler / 移动 handler）。
    mobileA2uiInline: readText(
      join(REPO_ROOT, 'shadow-mobile', 'lib', 'widgets', 'chat', 'a2ui_inline_block.dart'),
    ),
    mobileRouter: readText(join(REPO_ROOT, 'shadow-mobile', 'lib', 'router', 'app_router.dart')),
    mobileMemoryCenter: readText(
      join(REPO_ROOT, 'shadow-mobile', 'lib', 'screens', 'memory_center_screen.dart'),
    ),
    mobileArbZh: readText(join(REPO_ROOT, 'shadow-mobile', 'lib', 'l10n', 'app_zh.arb')),
    mobileArbEn: readText(join(REPO_ROOT, 'shadow-mobile', 'lib', 'l10n', 'app_en.arb')),

    agentSurface: readText(join(REPO_ROOT, 'agent-surface.json')),
    endpointMap: readText(join(REPO_ROOT, 'scripts', 'client-endpoint-map.txt')),
  };
  return { sources, missing };
}

const PREDICATES = [
  'bookkeeping_amount',
  'bookkeeping_direction',
  'bookkeeping_currency',
  'bookkeeping_merchant',
  'bookkeeping_occurred_at',
  'bookkeeping_category',
  'bookkeeping_note',
];

const CATEGORIES = [
  'food',
  'transport',
  'shopping',
  'housing',
  'entertainment',
  'medical',
  'education',
  'salary',
  'red_packet',
  'refund',
  'other',
];

/** 纯函数判据（自检直接喂变异过的 sources）。 */
export function evaluate(s) {
  const findings = [];
  const fail = (rule, file, detail) => findings.push({ rule, file, detail });

  const brain = s.brainBookkeeping;
  const api = s.brainApi;
  const desktopRecord = toolBlock(s.desktopTools, "name: 'bookkeeping_record'");
  const mobileRecord = toolBlock(s.mobileTools, "name: 'bookkeeping_record'");

  // ── K1 只有一处存储 ─────────────────────────────────────────
  {
    const okWrite =
      brain.includes('io.teach(') &&
      brain.includes('crate::hippo_store::teach_triple') &&
      api.includes('bookkeeping::record');
    const okRead =
      brain.includes('crate::hippo_store::list_ontology_triples') &&
      api.includes('HippoOntology') &&
      api.includes('bookkeeping::derive');
    const secondStore = ['INSERT INTO', 'sqlite', 'turso', 'memory://'].filter((token) =>
      brain.includes(token),
    );
    if (!okWrite || !okRead || secondStore.length > 0) {
      fail(
        'K1',
        'encephalon (bookkeeping)',
        !okWrite
          ? '写路径没有走本体 teach'
          : !okRead
            ? '读路径没有走本体 triples'
            : `出现了第二份存储的痕迹：${secondStore.join(', ')}`,
      );
    }
  }

  // ── K2 确认才写 ─────────────────────────────────────────────
  {
    const desktopOk = desktopRecord.includes('requiresApproval: true');
    const mobileOk = mobileRecord.includes('requiresApproval: true');
    const playbookOk =
      s.brainAgentLoop.includes('BOOKKEEPING_PLAYBOOK') &&
      s.brainAgentLoop.includes('bookkeeping_record');
    const honest =
      s.brainAgentLoop.includes('用户点确认才会写入') &&
      s.brainAgentLoop.includes('不许') &&
      s.brainAgentLoop.includes('已记账');
    if (!desktopOk || !mobileOk || !playbookOk || !honest) {
      fail(
        'K2',
        'client tools + agent_loop',
        !desktopOk
          ? '桌面端 bookkeeping_record 没有 requiresApproval'
          : !mobileOk
            ? '移动端 bookkeeping_record 没有 requiresApproval'
            : !playbookOk
              ? 'playbook 没有按工具名注入'
              : 'playbook 没有说「用户确认前不许说已记账」',
      );
    }
  }

  // ── K3 两端同形 ─────────────────────────────────────────────
  {
    const dDesc = describedAs(desktopRecord);
    const mDesc = describedAs(mobileRecord);
    const dKeys = ['direction', 'amount', 'currency', 'merchant', 'occurred_at', 'category', 'note'];
    const missingKeys = dKeys.filter(
      (key) => !desktopRecord.includes(key) || !mobileRecord.includes(key),
    );
    const missingCats = CATEGORIES.filter(
      (cat) => !desktopRecord.includes(cat) || !mobileRecord.includes(cat),
    );
    const required = "['direction', 'amount', 'occurred_at']";
    if (
      !dDesc ||
      !mDesc ||
      dDesc !== mDesc ||
      missingKeys.length > 0 ||
      missingCats.length > 0 ||
      !desktopRecord.includes(required) ||
      !mobileRecord.includes(required)
    ) {
      fail(
        'K3',
        'client tools (both ends)',
        !dDesc || !mDesc
          ? '抽不出工具描述'
          : dDesc !== mDesc
            ? '两端描述不一致'
            : missingKeys.length > 0
              ? `参数缺格：${missingKeys.join(', ')}`
              : missingCats.length > 0
                ? `分类词表缺：${missingCats.join(', ')}`
                : '必填三格没有进 schema',
      );
    }
  }

  // ── K4 门型 ─────────────────────────────────────────────────
  {
    const lines = s.brainDoor.split('\n');
    const write = lines.find((line) => line.includes('/shadow/v1/bookkeeping/entries'));
    const generalRead = lines.some(
      (line) => line.startsWith('/shadow/v1/*') && line.includes('read'),
    );
    const routeOk = api.includes('get(list_entries).post(record_entry)');
    const writeOk = !!write && write.includes('POST') && write.includes('admin');
    if (!writeOk || !generalRead || !routeOk) {
      fail(
        'K4',
        'door_policy + api router',
        !writeOk
          ? '入账那条路由不是 POST admin'
          : !generalRead
            ? '读门（/shadow/v1/* read）不见了'
            : '路由没有同时注册 GET/POST',
      );
    }
  }

  // ── K5 词汇固定 ─────────────────────────────────────────────
  {
    const missing = PREDICATES.filter(
      (predicate) => !brain.includes(`"${predicate}"`),
    );
    const directionsOk =
      brain.includes('expense') && brain.includes('income') && brain.includes('pub const DIRECTIONS');
    const categoriesOk = CATEGORIES.every((cat) => brain.includes(`"${cat}"`));
    const typed =
      brain.includes('canonical_amount(self.amount_cents), "number"') &&
      brain.includes('self.occurred_at.clone(), "date"');
    if (missing.length > 0 || !directionsOk || !categoriesOk || !typed) {
      fail(
        'K5',
        'bookkeeping 词汇',
        missing.length > 0
          ? `谓词缺：${missing.join(', ')}`
          : !directionsOk
            ? '方向词表不全'
            : !categoriesOk
              ? '分类词表不全'
              : '金额/日期没有按 number/date 写',
      );
    }
  }

  // ── K6 写序＝提交语义 ───────────────────────────────────────
  {
    const early = brain.indexOf('validated.early_triples()');
    const required = brain.indexOf('validated.required_triples()');
    const orderOk = early >= 0 && required >= 0 && early < required;
    const visibleOk =
      brain.includes('fields.get(P_AMOUNT)') &&
      brain.includes('fields.get(P_DIRECTION)') &&
      brain.includes('fields.get(P_OCCURRED_AT)');
    if (!orderOk || !visibleOk) {
      fail(
        'K6',
        'bookkeeping 写序/派生',
        !orderOk
          ? '必填三格没有最后写（写序不再是提交语义）'
          : '派生没有要求三格齐全（半截写会可见）',
      );
    }
  }

  // ── K7 派生读面 ─────────────────────────────────────────────
  {
    const monthOk = brain.includes('Some(month)') && brain.includes('month_of');
    const currencyOk = brain.includes('entry.currency.clone()');
    const monthsOk = brain.includes('months: Vec<String>') && brain.includes('CurrencySummary');
    if (!monthOk || !currencyOk || !monthsOk) {
      fail(
        'K7',
        'bookkeeping 派生',
        !monthOk
          ? '没有按月过滤'
          : !currencyOk
            ? '汇总没有按币种分组（会跨币种求和）'
            : 'months/summary 形状缺失',
      );
    }
  }

  // ── K8 入口/词表（2026-12-03 翻锚）───────────────────────────
  // ⚠️ **账目页退场了**（用户裁定：本体就是原数据，浏览归通用本体浏览器、
  // 操作归聊天工具）⇒ ⇒ 「入口」那一格钉的是**浏览器**（agent-surface、
  // 两端路由、两端词表）＋ 记忆中心**吸收**（本体子面就是浏览器 panel、
  // 账目格不复存在）；账目自己的 endpoint map 行**照旧**（客户端方法被
  // 聊天工具用着）。
  {
    const surfaceOk =
      s.agentSurface.includes('"id": "ontology-browser"') &&
      s.agentSurface.includes('"canonical": "/ontology-browser"') &&
      !s.agentSurface.includes('"id": "bookkeeping"');
    const desktopRoute = s.desktopApp.includes('<Route path="ontology-browser"');
    const mobileRoute = s.mobileRouter.includes("'/ontology-browser'");
    const desktopZh =
      s.desktopI18nZh.includes('"ontologyBrowser": "本体浏览器"') &&
      s.desktopI18nZh.includes('"browser"');
    const desktopEn =
      s.desktopI18nEn.includes('"ontologyBrowser": "Ontology browser"') &&
      s.desktopI18nEn.includes('"browser"');
    const mobileZh = s.mobileArbZh.includes('"surfaceOntologyBrowser"');
    const mobileEn = s.mobileArbEn.includes('"surfaceOntologyBrowser"');
    const endpoint = s.endpointMap.includes(
      'POST /shadow/v1/bookkeeping/entries aligned encephalon POST /shadow/v1/bookkeeping/entries',
    );
    const absorbed =
      s.mobileMemoryCenter.includes('OntologyBrowserPanel') &&
      !s.mobileMemoryCenter.includes('BookkeepingPanel') &&
      !s.mobileMemoryCenter.includes('MemoryCenterTab.ledger');
    if (
      !surfaceOk ||
      !desktopRoute ||
      !mobileRoute ||
      !desktopZh ||
      !desktopEn ||
      !mobileZh ||
      !mobileEn ||
      !endpoint ||
      !absorbed
    ) {
      fail(
        'K8',
        'entrypoints/vocabulary',
        !surfaceOk
          ? 'agent-surface 没有 ontology-browser（或账目页没退干净）'
          : !desktopRoute
            ? '桌面端没有 /ontology-browser 路由'
            : !mobileRoute
              ? '移动端没有 /ontology-browser 路由'
              : !desktopZh || !desktopEn
                ? '桌面端词表缺 surface.ontologyBrowser / ontology.browser'
                : !mobileZh || !mobileEn
                  ? '移动端词表缺 surfaceOntologyBrowser'
                  : !endpoint
                    ? 'endpoint map 没有登记账目两条路径'
                    : '记忆中心没有吸收本体浏览器（或账目格还在）',
      );
    }
  }

  // ── K9 改/删两件事（删除＝撤回硬删；更正＝冲正＋新笔）──────────
  // ⚠️ **操作面在聊天工具里**（2026-12-03 翻锚）：账目页退场后，删除
  // （软撤/恢复/彻底抹）由两端 `bookkeeping_delete` 承接、更正由
  // `bookkeeping_correct` 承接 ⇒ ⇒ 「两端界面都要在」翻成「两端工具
  // 都要在、且描述逐字同形」。
  {
    const doorHas = (method, suffix) =>
      s.brainDoor
        .split('\n')
        .some(
          (line) =>
            line.trim().startsWith('/shadow/v1/bookkeeping/entries') &&
            line.includes(suffix) &&
            line.includes(method) &&
            line.includes('admin'),
        );
    const apiRoutes =
      api.includes('delete(delete_entry_handler)') &&
      api.includes('post(restore_entry_handler)') &&
      api.includes('delete(purge_entry_handler)') &&
      api.includes('post(reverse_entry_handler)') &&
      api.includes('"/shadow/v1/bookkeeping/entries/{id}"') &&
      api.includes('"/shadow/v1/bookkeeping/entries/{id}/restore"') &&
      api.includes('"/shadow/v1/bookkeeping/entries/{id}/purge"') &&
      api.includes('"/shadow/v1/bookkeeping/entries/{id}/reverse"');
    const brainOps =
      brain.includes('pub async fn soft_delete_entry') &&
      brain.includes('pub async fn restore_entry') &&
      brain.includes('pub async fn purge_entry') &&
      brain.includes('pub async fn reverse_entry') &&
      brain.includes('reverses: Some(original.id.clone())');
    // **硬删仍然在**（回收站里的「彻底删除」）—— 用户点删除走**软撤**，
    // 但要真的抹掉时还是逐条 retract（不留下幽灵）。
    const hardDelete = brain.includes('io.retract(id)');
    const doorOk =
      doorHas('DELETE', '/*') &&
      doorHas('POST', '/*/reverse') &&
      doorHas('POST', '/*/restore') &&
      doorHas('DELETE', '/*/purge');
    const clientsOk =
      s.desktopClient.includes('deleteBookkeepingEntry(') &&
      s.desktopClient.includes('reverseBookkeepingEntry(') &&
      s.mobileClient.includes('deleteBookkeepingEntry(') &&
      s.mobileClient.includes('reverseBookkeepingEntry(');
    const desktopDelete = toolBlock(s.desktopTools, "name: 'bookkeeping_delete'");
    const mobileDelete = toolBlock(s.mobileTools, "name: 'bookkeeping_delete'");
    const toolsOk =
      desktopDelete !== '' &&
      mobileDelete !== '' &&
      describedAs(desktopDelete) === describedAs(mobileDelete) &&
      // **分工要说出来**：记错了走 correct（冲正留痕），不该存在才 delete。
      desktopDelete.includes('use bookkeeping_correct instead') &&
      mobileDelete.includes('use bookkeeping_correct instead') &&
      s.desktopTools.includes("name: 'bookkeeping_correct'") &&
      s.mobileTools.includes("name: 'bookkeeping_correct'");
    if (!apiRoutes || !brainOps || !hardDelete || !doorOk || !clientsOk || !toolsOk) {
      fail(
        'K9',
        'retract/reverse',
        !apiRoutes
          ? '大脑没有 DELETE /{id} 与 POST /{id}/reverse 两条路由'
          : !brainOps
            ? '撤回/冲正的领域函数缺失（或冲正没有指回原笔）'
            : !hardDelete
              ? '撤回没有真的 retract（会留下幽灵账目）'
              : !doorOk
                ? '门型表没有给撤回/冲正开写门（admin）'
                : !clientsOk
                  ? '两端客户端缺删除/冲正方法'
                  : '两端缺 bookkeeping_delete 工具（或描述漂了／没说与 correct 的分工）',
      );
    }
  }

  // ── K10 归属关系（账目进本体图邻域）──────────────────────────
  {
    const seedOk =
      brain.includes('"owns_bookkeeping"') && brain.includes('pub const R_OWNS');
    const userOk = brain.includes('crate::hippo_store::user_entity_id(&auth.tenant)');
    const marker = 'io.teach_entity(&io.user_subject(), R_OWNS, &validated.subject)';
    const writeOk = brain.includes(marker);
    const afterRequired =
      brain.indexOf('validated.required_triples()') >= 0 &&
      brain.indexOf('validated.required_triples()') < brain.indexOf(marker);
    if (!seedOk || !userOk || !writeOk || !afterRequired) {
      fail(
        'K10',
        'ownership',
        !seedOk
          ? 'schema 种子没有登记归属关系（写出来是幽灵关系）'
          : !userOk
            ? '用户主体没有从海马体租户推出'
            : !writeOk
              ? '入账没有写 user→账目 关系（账目进不了本体图）'
              : '归属关系没有在三格之后写（写序被破坏）',
      );
    }
  }

  // ── K11 幂等（同一次工具调用重试复用 clientEntryId）────────────
  {
    const desktopOk =
      s.desktopTools.includes('function bookkeepingEntryIdFor(toolCallId') &&
      s.desktopTools.includes('bookkeepingEntryIds.get(toolCallId)') &&
      s.desktopTools.includes('bookkeepingEntryIdFor(toolCallId)');
    const desktopCallOk = s.desktopConversation.includes('toolCallId: call.id');
    const mobileOk =
      s.mobileTools.includes('String _bookkeepingEntryIdFor(String? toolCallId)') &&
      s.mobileTools.includes('_bookkeepingEntryIds[key]') &&
      s.mobileTools.includes('toolCallId: ctx.toolCallId');
    const mobileCallOk = s.mobileChat.includes('toolCallId: callId');
    if (!desktopOk || !desktopCallOk || !mobileOk || !mobileCallOk) {
      fail(
        'K11',
        'idempotency',
        !desktopOk
          ? '桌面端的幂等键没有按 toolCallId 复用'
          : !desktopCallOk
            ? '桌面端执行工具时没有把 toolCallId 递下去'
            : !mobileOk
              ? '移动端的幂等键没有按 toolCallId 复用'
              : '移动端执行工具时没有把 callId 递下去',
      );
    }
  }

  // ── K12 证据图（聊天图片归档 ＋ 账目引用）──────────────────────
  {
    const brainEvidence =
      brain.includes('pub evidence_artifact_id') &&
      brain.includes('(P_EVIDENCE, evidence.clone(), "string")');
    const desktopArchive =
      s.desktopConversation.includes("source: 'chat_attachment'") &&
      s.desktopConversation.includes('setTurnAttachmentArtifactIds(') &&
      s.desktopConversation.includes('user-attachments') &&
      s.desktopTools.includes('turnAttachmentArtifactIds()[0]');
    const mobileArchive =
      s.mobileChat.includes("source: 'chat_attachment'") &&
      s.mobileChat.includes('_turnAttachmentArtifactIds') &&
      s.mobileTools.includes('evidenceArtifactId:') &&
      s.mobileTools.includes('attachmentArtifactIds');
    if (!brainEvidence || !desktopArchive || !mobileArchive) {
      fail(
        'K12',
        'evidence',
        !brainEvidence
          ? '账目面没有证据图那一格（上传了也无处引用）'
          : !desktopArchive
            ? '桌面端没有把聊天图片归档并带进草稿'
            : '移动端没有把聊天图片归档并带进草稿',
      );
    }
  }

  // ── K13 枕叶会「读这张图」（且 VLM 可换）────────────────────────
  {
    const skillOk =
      s.occipitalMain.includes('struct ImageUnderstandingSkill') &&
      s.occipitalMain.includes('"image_understanding"') &&
      s.occipitalMain.includes('.skill(Arc::new(ImageUnderstandingSkill::new(') &&
      s.occipitalMain.includes('understanding_request_from_context');
    const modelOk =
      s.occipitalNeuron.includes('pub fn with_chat_model') &&
      s.occipitalNeuron.includes('self.chat_model = m.into();') &&
      s.occipitalMain.includes('with_chat_model(model)');
    if (!skillOk || !modelOk) {
      fail(
        'K13',
        'occipital',
        !skillOk
          ? '枕叶没有注册 image_understanding 技能（大脑无处读图）'
          : '枕叶的 VLM id 不能按请求换（界面选了 A、跑的仍是 B）',
      );
    }
  }

  // ── K14 三段分派在大脑（吃图 ⇒ 直送；不吃 ⇒ 枕叶；没配 ⇒ 卡片）────
  {
    // ⚠️ **只钉 `occipital_vlm_model` 那一段里的读法** —— 全局 `.get("occipital")`
    // 现在还有第二处（`occipital_understanding_ready` 读注册记录）⇒ ⇒ 全局词元
    // 会被那一处喂饱（变异打掉 VLM 覆盖的读法，判据仍然绿）。
    const vlmBlock = blockAround(s.brainLobes, 'pub(crate) fn occipital_vlm_model', 900);
    const dispatchOk =
      s.brainLobes.includes('pub(crate) async fn plan_vision_route') &&
      s.brainLobes.includes('model_accepts_kind(&model, AttachmentKind::Image)') &&
      s.brainLobes.includes('lobe_model_overrides()') &&
      vlmBlock.includes('.get("occipital")') &&
      // 「配了模型 ≠ 枕叶在跑」—— 这一格不许省（否则用户会收到
      // 一句「去配模型」而配完仍然读不了）。枕叶没跑时走**同一枚
      // 配置的 VLM**（不是换模型）。
      s.brainLobes.includes('occipital_understanding_ready') &&
      s.brainLobes.includes('describe_image_with_brain_vlm') &&
      // **四个叶区同一种形态**（2026-12-01）—— 枕叶也有内嵌实现，
      // 与 temporal/prefrontal/parietal 一样进程内跑。
      s.brainLobes.includes('impl NativeLobe for OccipitalLobe') &&
      s.brainLobes.includes('let occipital: Arc<dyn NativeLobe> = Arc::new(OccipitalLobe::new());') &&
      s.brainLobes.includes('get_runtime("occipital")') &&
      s.brainLobes.includes('dispatch_to_skill(IMAGE_UNDERSTANDING_SKILL');
    if (!dispatchOk) {
      fail(
        'K14',
        'encephalon (vision dispatch)',
        '附件三段分派不在（或枕叶 VLM 的读法没接上）',
      );
    }
  }

  // ── K15 图没读到 ⇒ 不猜（图拿掉 ＋ 提示 ＋ 可渲染的卡）─────────────
  {
    const noGuess =
      s.brainLobes.includes('没有被读取') &&
      s.brainLobes.includes('render_vision_config_v1(VISION_CONFIG_SURFACE_ID)') &&
      s.brainLobes.includes('!rejected.contains(i)');
    const cardBlock = blockAround(s.brainA2ui, 'pub fn render_vision_config_v1', 2600);
    const cardOk =
      cardBlock.includes('createSurface') &&
      cardBlock.includes('BASIC_CATALOG_V1_ID') &&
      cardBlock.includes('"Text"') &&
      cardBlock.includes('occipital');
    if (!noGuess || !cardOk) {
      fail(
        'K15',
        'vision honesty',
        !noGuess
          ? '图没读到时没有说真话（图还留在请求体里 / 没有「没有被读取」那一句）'
          : '配置卡不是基础目录可渲染的 v1.0 面（客户端会画成一块空白）',
      );
    }
  }

  // ── K16 卡片与提示词真的送达（写了不接 ⇒ 失败长得像成功）──────────
  {
    const eventOk =
      s.brainClient.includes('A2ui {') &&
      s.brainShadow.includes('EncephalonStreamEvent::A2ui { .. }') &&
      s.brainAgui.includes('EncephalonStreamEvent::A2ui { surface_id, ops }') &&
      s.brainAgui.includes('a2ui_activity(&surface_id, ops)') &&
      s.brainLobes.includes('EncephalonStreamEvent::A2ui { surface_id, ops }');
    const promptOk =
      s.brainLobes.includes('pub vision: Option<String>') &&
      s.brainLobes.includes('prompt.vision = Some(note)') &&
      s.brainLobes.includes('prompt.vision.as_deref()');
    if (!eventOk || !promptOk) {
      fail(
        'K16',
        'vision delivery',
        !eventOk
          ? 'A2ui 事件没有从叶子经 driver 送到 AG-UI 的 activity'
          : '「图没读到」那一格没有拼进系统提示词',
      );
    }
  }

  // ── K17 A2UI 动作名三处逐字一致（按钮不是假按钮）───────────────────
  {
    // 大脑卡片里的动作名 / 桌面 handler / 移动 handler —— 三处**同一个字**。
    // ⚠️ 只在一端改名 ⇒ 按钮画得出来、按下去没人管 ⇒ **假按钮**。
    const action = 'openModelSettings';
    const cardOk = s.brainA2ui.includes(`"name": "${action}"`);
    const desktopOk = s.desktopConversation.includes(action);
    const mobileOk = s.mobileA2uiInline.includes(action);
    if (!cardOk || !desktopOk || !mobileOk) {
      fail(
        'K17',
        'a2ui action',
        !cardOk
          ? '卡片里没有那个动作名（按钮点了不知道去哪儿）'
          : !desktopOk
            ? '桌面端没接这个动作（假按钮）'
            : '移动端没接这个动作（假按钮）',
      );
    }
  }

  // ── K18 会话轮存图片引用（重开按引用重画）────────────────────────
  {
    // ⚠️ **认形状，不认关键词**（2026-12-17 那一刀）：原来那三格是
    //   `includes('artifactId')` / `includes('turn.artifactIds')`
    //   ⇒ ⇒ **注释里写一遍那个词就绿** ⇒ ⇒ 「灯没接线」也照样绿
    //   ⇒ ⇒ 现在逐段按**函数体**与**调用形状**认。
    //
    // ⚠️ **为什么必须逐段认**：这条链有五段（归档 → part 的 metadata →
    //   大脑取值 → 落盘 → 重开重画）⇒ ⇒ 断**任何一段**都是「图发出去了、
    //   重开就没了」⇒ ⇒ 失败长得像成功 ⇒ ⇒ 每段都要有自己的格子。
    //
    // ⚠️ **接线那一格**（老教训：认形状不认关键词）：桌面端那个「**按下标**
    //   存归档 id 的 Map」必须**真的被传进** parts 构造函数 ⇒ ⇒ 只声明不用
    //   ＝ 灯没接线 ⇒ ⇒ 这里认的是「传没传」。
    const brainPersist =
      s.brainConversations.includes('pub artifact_ids: Vec<String>') &&
      s.brainConversations.includes('pub fn with_artifacts') &&
      s.brainConversations.includes('pub fn turn_facts_of') &&
      s.brainShadow.includes('user_turn_with_artifacts') &&
      s.brainShadow.includes('artifact_id: Option<String>');
    // 大脑取值：**part 转换那个函数体**里从 metadata 取 artifactId。
    const brainRead = (() => {
      const body = fnBody(s.brainAgui, 'fn agui_part_to_attachment');
      return body.includes('.get("metadata")') && body.includes('.get("artifactId")');
    })();
    // 桌面端 part：metadata 块里真的有 artifactId **键**（函数体内；注释不算）。
    const desktopPart = /artifactId\s*:/.test(
      fnBody(s.desktopAguiClient, 'export function buildAguiUserContent'),
    );
    // 桌面端接线：**按下标存**归档 id 的那个 Map 必须被传进 parts 构造函数。
    const desktopWire = (() => {
      const m = /const\s+(\w+)\s*=\s*new Map<number,\s*string>\(\)/.exec(
        s.desktopConversation,
      );
      if (!m) return false;
      return new RegExp(
        'buildAguiUserParts\\([\\s\\S]{0,400}?\\b' + m[1] + '\\b',
      ).test(s.desktopConversation);
    })();
    // 移动端 part：同上（Dart 那一半）。
    const mobilePart = /'artifactId'\s*:/.test(
      fnBody(s.mobileAguiClient, 'List<Map<String, dynamic>> buildAguiUserContent'),
    );
    // 移动端接线：写进载荷 ＋ 从载荷取出来塞进 `AguiInlineFile`。
    const mobileWire =
      /\[\s*'artifactId'\s*\]\s*=/.test(s.mobileChat) &&
      /artifactId\s*:\s*payload\s*\[\s*'artifactId'\s*\]/.test(s.mobileAguiDeviceTool);
    // 重开按引用重画（移动端那一半：读历史引用 ＋ 按引用画）。
    const mobileDraw =
      s.mobileClient.includes('artifact_ids') &&
      s.mobileChat.includes('turn.artifactIds') &&
      s.mobileLocalChat.includes('ArtifactImageTile');
    if (
      !brainPersist ||
      !brainRead ||
      !desktopPart ||
      !desktopWire ||
      !mobilePart ||
      !mobileWire ||
      !mobileDraw
    ) {
      fail(
        'K18',
        'turn artifacts',
        !brainPersist
          ? '大脑没有把这一轮的图片引用落进会话轮（重开就丢图）'
          : !brainRead
            ? '大脑不从 part 的 metadata 里取 artifactId（图引用落不进会话轮）'
            : !desktopPart
              ? '桌面端的 AG-UI part 没在 metadata 里带 artifactId'
              : !desktopWire
                ? '桌面端归档了图却没把引用传进 parts（灯没接线）'
                : !mobilePart
                  ? '移动端的 AG-UI part 没在 metadata 里带 artifactId'
                  : !mobileWire
                    ? '移动端没把归档引用写进载荷／没取出来（旧轮图片看不见）'
                    : '移动端没读/没按引用重画（旧轮图片看不见）',
      );
    }
  }

  return findings;
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) {
    selfTest();
    return;
  }

  const { sources, missing } = readSources();
  if (missing.length > 0) {
    console.error('❌ 判不了：兄弟仓没 checkout ⇒ ⇒ 缺失：');
    for (const path of missing) console.error('   - ' + path);
    console.error('（这不是「没问题」，是「没判」）');
    process.exit(2);
  }

  const findings = evaluate(sources);
  if (findings.length > 0) {
    console.error('❌ 记账闸红：' + findings.length + ' 条');
    for (const finding of findings) {
      console.error('  [' + finding.rule + '] ' + finding.file);
      console.error('      ' + finding.detail);
    }
    process.exit(1);
  }
  console.log('✅ 记账闸绿：' + RULE_COUNT + '/' + RULE_COUNT + ' 条判据');
}

function selfTest() {
  const { sources: good, missing } = readSources();
  if (missing.length > 0) {
    console.error('❌ 自检判不了：兄弟仓没 checkout');
    process.exit(2);
  }

  let total = 0;
  let failed = 0;
  const check = (name, cond) => {
    total += 1;
    if (!cond) failed += 1;
    console.log((cond ? '  [PASS] ' : '  [FAIL] ') + name);
  };

  check('合规夹具零告警', evaluate(good).length === 0);

  const mutations = [
    {
      rule: 'K1',
      label: 'K1（写路径不走本体）',
      mutate: (s) => {
        s.brainBookkeeping = s.brainBookkeeping
          .split('io.teach(')
          .join('io.note(');
      },
    },
    {
      rule: 'K2',
      label: 'K2（不需要用户确认）',
      mutate: (s) => {
        // ⚠️ 用 split/join（replace 只换第一处）—— 桌面端还有别的工具带
        //    requiresApproval；只换第一处 ⇒ ⇒ 记账那一格没被改动 ⇒ ⇒ 变异零红。
        s.desktopTools = s.desktopTools
          .split('requiresApproval: true')
          .join('requiresApproval: false');
        s.mobileTools = s.mobileTools
          .split('requiresApproval: true')
          .join('requiresApproval: false');
      },
    },
    {
      rule: 'K3',
      label: 'K3（两端描述漂了）',
      mutate: (s) => {
        s.mobileTools = s.mobileTools.replace(
          'Record one expense or income entry',
          'Record one expense entry',
        );
      },
    },
    {
      rule: 'K4',
      label: 'K4（入账落进读门）',
      mutate: (s) => {
        s.brainDoor = s.brainDoor
          .split('\n')
          .map((line) =>
            // ⚠️ 只动**基础那条**（不带 `/*`）—— 带 `/*` 的是撤回/冲正，
            //    动它们会让 K9 也红 ⇒ ⇒ 自检就不再是「恰好一条」。
            line.includes('/shadow/v1/bookkeeping/entries') &&
            !line.includes('/*')
              ? line.replace('admin', 'read')
              : line,
          )
          .join('\n');
      },
    },
    {
      rule: 'K5',
      label: 'K5（谓词漂了）',
      mutate: (s) => {
        // ⚠️ **全局替换**：同一个词元在常量与 schema 种子里各有一处
        // （两处都要漂，才叫「词汇漂了」）；只换第一处 ⇒ 判据被另一处喂饱
        // ⇒ ⇒ 变异零红（自检自己逮到过一次）。
        s.brainBookkeeping = s.brainBookkeeping
          .split('"bookkeeping_amount"')
          .join('"amount"');
      },
    },
    {
      rule: 'K6',
      label: 'K6（必填三格先写）',
      mutate: (s) => {
        s.brainBookkeeping = s.brainBookkeeping.replace(
          'validated.early_triples()',
          'validated.required_triples()',
        );
      },
    },
    {
      rule: 'K7',
      label: 'K7（跨币种求和）',
      mutate: (s) => {
        s.brainBookkeeping = s.brainBookkeeping.replace(
          'entry.currency.clone()',
          '"CNY".to_string()',
        );
      },
    },
    {
      rule: 'K8',
      label: 'K8（浏览器没登记）',
      mutate: (s) => {
        s.agentSurface = s.agentSurface.replace(
          '"id": "ontology-browser"',
          '"id": "browserGone"',
        );
      },
    },
    {
      rule: 'K9',
      label: 'K9（冲正那扇门没开）',
      mutate: (s) => {
        s.brainDoor = s.brainDoor
          .split('\n')
          .filter((line) => !line.includes('/*/reverse'))
          .join('\n');
      },
    },
    {
      rule: 'K9',
      label: 'K9（删除工具只有一端）',
      mutate: (s) => {
        // ⚠️ 换成别的名字（不是删掉）—— 删整块会牵连 K2/K3 的 requiresApproval
        // 全局变异那条路；改名只让 K9 的「两端工具都在」那一格红。
        s.mobileTools = s.mobileTools.replace(
          "name: 'bookkeeping_delete'",
          "name: 'ledgerGone'",
        );
      },
    },
    {
      rule: 'K10',
      label: 'K10（归属关系没登记）',
      mutate: (s) => {
        // 常量与 schema 种子两处都要漂（同上一条）。
        s.brainBookkeeping = s.brainBookkeeping
          .split('"owns_bookkeeping"')
          .join('"ownsGone"');
      },
    },
    {
      rule: 'K11',
      label: 'K11（幂等键不复用）',
      mutate: (s) => {
        s.desktopTools = s.desktopTools.replace(
          'bookkeepingEntryIds.get(toolCallId)',
          "bookkeepingEntryIds.get('fixed')",
        );
      },
    },
    {
      rule: 'K12',
      label: 'K12（聊天图片不归档）',
      mutate: (s) => {
        s.desktopConversation = s.desktopConversation.replace(
          "source: 'chat_attachment'",
          "source: 'chat_image'",
        );
      },
    },
    {
      rule: 'K13',
      label: 'K13（枕叶没有读图技能）',
      mutate: (s) => {
        s.occipitalMain = s.occipitalMain
          .split('"image_understanding"')
          .join('"image_read"');
      },
    },
    {
      rule: 'K14',
      label: 'K14（枕叶 VLM 读成别的叶区）',
      mutate: (s) => {
        // ⚠️ **全局替换**：`.get("occipital")` 现在有两处（读 VLM 覆盖 ＋
        // 读注册记录的就绪检查）；只换第一处 ⇒ 判据被另一处喂饱 ⇒ 变异零红。
        s.brainLobes = s.brainLobes
          .split('.get("occipital")')
          .join('.get("temporal")');
      },
    },
    {
      rule: 'K15',
      label: 'K15（配置卡不可渲染 / 不点名枕叶）',
      mutate: (s) => {
        s.brainA2ui = s.brainA2ui.split('occipital').join('visual-lobe');
      },
    },
    {
      rule: 'K16',
      label: 'K16（「图没读到」没拼进提示词）',
      mutate: (s) => {
        s.brainLobes = s.brainLobes.replace(
          'prompt.vision = Some(note);',
          'let _ = note;',
        );
      },
    },
    {
      rule: 'K17',
      label: 'K17（假按钮：动作名只有一边）',
      mutate: (s) => {
        s.mobileA2uiInline = s.mobileA2uiInline.replace(
          'openModelSettings',
          'openSettings',
        );
      },
    },
    {
      rule: 'K18',
      label: 'K18（用户轮的图片引用不落盘）',
      mutate: (s) => {
        s.brainConversations = s.brainConversations.replace(
          'pub artifact_ids: Vec<String>,',
          '',
        );
      },
    },
    {
      rule: 'K18',
      label: 'K18（桌面端 part 不带 artifactId 键）',
      mutate: (s) => {
        // ⚠️ 删的是**函数体里那一行**（不是注释、不是接口声明）⇒ ⇒
        //   旧判据（`includes('artifactId')`）照样绿 ⇒ ⇒ 这就是
        //   「认关键词没牙」的直接证据。
        s.desktopAguiClient = s.desktopAguiClient.replace(
          '...(f.artifactId ? { artifactId: f.artifactId } : {}),',
          '',
        );
      },
    },
    {
      rule: 'K18',
      label: 'K18（桌面端归档了却没把引用传进 parts）',
      mutate: (s) => {
        // ⚠️ **不许带 `\n`**（2026-12-17 实测）：那个文件是 **CRLF**
        //   ⇒ ⇒ `'...\n'` 匹配不上 ⇒ ⇒ 变异没生效 ⇒ ⇒ 自检报「零条」。
        s.desktopConversation = s.desktopConversation.replace(
          '      artifactIdByImage,',
          '',
        );
      },
    },
    {
      rule: 'K18',
      label: 'K18（移动端 part 不带 artifactId 键）',
      mutate: (s) => {
        s.mobileAguiClient = s.mobileAguiClient.replace(
          "if (f.artifactId != null) 'artifactId': f.artifactId,",
          '',
        );
      },
    },
    {
      rule: 'K18',
      label: 'K18（移动端没把归档引用从载荷取出来）',
      mutate: (s) => {
        s.mobileAguiDeviceTool = s.mobileAguiDeviceTool.replace(
          "artifactId: payload['artifactId'],",
          '',
        );
      },
    },
    {
      rule: 'K18',
      label: 'K18（大脑不从 metadata 取 artifactId）',
      mutate: (s) => {
        s.brainAgui = s.brainAgui.replace('.get("artifactId")', '.get("artifact_id")');
      },
    },
  ];

  for (const { rule, label, mutate } of mutations) {
    const broken = JSON.parse(JSON.stringify(good));
    mutate(broken);
    const findings = evaluate(broken);
    const rules = Array.from(new Set(findings.map((finding) => finding.rule)));
    const ok = rules.length === 1 && rules[0] === rule;
    check('变异 ' + label + ' 恰好被它自己逮到（且不牵连别条）', ok);
    if (!ok) {
      console.log('        命中的规则：' + (rules.length ? rules.join(', ') : '（零条 —— 变异没生效！）'));
      for (const finding of findings) {
        console.log('        [' + finding.rule + '] ' + finding.detail);
      }
    }
  }

  console.log('判据自检：' + (total - failed) + '/' + total);
  if (failed > 0) {
    console.error('❌ 自检失败：' + failed + ' 条');
    process.exit(1);
  }
  console.log('✅ 自检通过');
}

// 被 import 时不判、不 exit（自检探针要拿真文件做反向验证）。
const isDirectRun =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) main();
