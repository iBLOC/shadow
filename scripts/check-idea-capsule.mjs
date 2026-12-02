#!/usr/bin/env node
/**
 * 「闪念胶囊」闸（M1 捕捉 ＋ M2 扫描器）—— 纯对话裁定的门面
 * ============================================================================
 *
 * ## 它钉什么
 *
 * 用户裁定（2026-11-20，汇总）：**「这个功能是纯对话中完成的，页面中不要加
 * 这个入口」** ＋ **「前额叶负责任务规划，当然是前额叶来完成任务相关的管理」**。
 *
 * M1（捕捉与查询）：随口说的想法要有**捕捉**这一档；想法行落**海马体**
 * （`memory://idea/<sha>`，dimension 是白名单枚举 ⇒ kind 走 uri 前缀分家）；
 * 出口只有**对话** ⇒ 两端 App **不许**出现想法库的页/路由/词表键。
 *
 * M2（扫描评估器）：想法库要**有人定期梳理**——扫描器必须**在 boot 里真的
 * 被 spawn**（learner daemon 写了没人调 ⇒ 生产零影响 ⇒ 那一课在这一格兑现）；
 * 限流三件（门槛/每日上限/冷却）必须被 tick 真消费（防打扰曲线）；建关联
 * **只走本体面**（⚠️ 2026-12-01 换面：旧口径钉的 `POST /api/relations` 在
 * 海马体**唯一的存储实现**上恒失败 ⇒ ⇒ 闸绿着而那一格是空的）；提议轮文本
 * **必须逐字带 proposal id**（M3 配对的钥匙 —— id 不进轮文本，M3 永远配不上，
 * 而全程没有一处报错）。
 *
 * ## 十六条
 *
 *   C1 **契约面**：端脑意图清单（`INTENT_SYSTEM_PROMPT`）有 `idea_capture`／
 *      `idea_query` 两行 ＋「照抄、不评价」纪律词；解析两臂存在且载荷**必填**。
 *   C2 **落地面**：分发段真转发（`store_idea`/`query_ideas`）；落地臂真写
 *      海马体一行且失败**如实报错**。
 *   C3 **uri 命名空间**：`memory://idea/` 前缀 ＋ 内容哈希（同想法落同行）。
 *   C4 **两端零页面入口**（负控）：路由行/词表键 `idea` 零命中；想法线文件
 *      不许存在。
 *   C5 **空库如实说**：查询臂有空库分支＋无匹配分支 —— 不编事实。
 *   C6 **扫描器真的在跑**：boot 里 spawn 接线**在场**（剥注释后判——写在
 *      注释里不算）＋ 扫描器本体有 `spawn`/`tokio::spawn`/env 间隔。
 *   C7 **限流三件被消费**：三常量在 ＋ `proposal_gate` 段真消费（缺一道
 *      ＝ 打扰曲线没闸）。
 *   C8 **关联只走能写的那张面**：扫描器经 `hippo_store::teach_relation`
 *      （本体面 `/api/ontology/{租户}/teach` ＋ `objectType=entity`）；**负控**：
 *      扫描器不许再打 `/api/relations`（那张面在唯一的存储实现上恒失败 ⇒ ⇒
 *      相似边一次都没成功过）＋ 不许碰 graph/lance 底层。
 *   C9 **提议带钥匙**：提议轮文本逐字插 `p.id` ＋「想法提议」标记；tick 流
 *      里提议账（`upsert_memory`）与轮文本**同刀装**。
 *   C10 **确认契约面**：清单行＋「认不出就留空」＋parse 臂＋转发带会话键。
 *   C11 **配对纪律**：显式错点名／已答拒绝／0 个如实／≥2 个列候选不猜。
 *   C12 **键只许消费一次**：cancelled 支与 consumed 支**各自**改账。
 *   C13 **执行物化带溯源**：create＋confirm＋`idea:` 溯源 tag＋失败如实。
 *   C14 **全链有行为级判据**：C1–C13 逐格钉的是「零件在场」，而「随口一句 →
 *      想法库 → 提议 → 「做吧」 → 带溯源的任务」是否**真接得上**，须有同一条
 *      E2E 测试里**五段锚都在场**的见证（判**代码**，剥注释——doc 散文里有
 *      同一词元不算）。
 *   C15 **执行计划每一跳单独钉**：decompose 那一刀从契约到物化有六跳 —— prompt
 *      契约点名 `steps` / parse 防御性消费（上限 `MAX_STEPS_PER_PROPOSAL`）/
 *      提议账带字段 / 提议轮真读它 / tick 写进账行 / 「做吧」臂物化成带
 *      `idea-step` 的步骤任务 ⇒ ⇒ 「初步计划」不许停在回复里的散文。
 *   C16 **去重要有真源**：跨 tick 去重读**本体回读**（`list_ontology_triples`）
 *      ⇒ ⇒ 不许再靠那个**从来没人写**的字段；关系类型**先播种**
 *      （`import_ontology` ＋ seed 点名 `similar_to`）⇒ ⇒ 不是幽灵关系；
 *      E2E 里要有「相似边落进本体 ＋ 第二个 tick 不重写」的**行为级见证**。
 *
 * ## 用法
 *
 *   node scripts/check-idea-capsule.mjs              # 判
 *   node scripts/check-idea-capsule.mjs --self-test  # 判据自检（N/N）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（源没读全 ⇒ ≠ 没问题）。
 */

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sibling } from './lib/sibling-repo.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const NL = String.fromCharCode(10);

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 17;

/** 出现次数（纯字符串计数 ⇒ ⇒ 不引正则 ⇒ ⇒ 不用怕反斜杠被吃）。 */
function hits(src, needle) {
  if (!needle || !src) return 0;
  return src.split(needle).length - 1;
}

/** 从 `from` 锚切到 `to` 锚（**语义切段**——裸搜整份文件会被邻居臂顶缸）。 */
export function segmentBetween(src, from, to) {
  if (!src) return '';
  const start = src.indexOf(from);
  if (start < 0) return '';
  const rest = src.slice(start);
  const end = to ? rest.indexOf(to) : -1;
  return end >= 0 ? rest.slice(0, end) : rest;
}

/** 路由行里带不带某个词（按**行**判——路由写法换形状躲不掉）。 */
export function routeLinesWith(src, marker, word) {
  if (!src) return [];
  return src
    .split(NL)
    .filter((line) => line.includes(marker) && line.toLowerCase().includes(word));
}

/**
 * 去掉注释（行注释 ＋ 块注释）⇒ ⇒ 判「代码」的规则都吃剥过的
 * （**写在注释里的接线不算接线**）。
 */
export function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .split(NL)
    .map((line) => {
      let idx = -1;
      for (let i = 0; i + 1 < line.length; i++) {
        if (line[i] === '/' && line[i + 1] === '/' && line[i - 1] !== ':') {
          idx = i;
          break;
        }
      }
      return idx >= 0 ? line.slice(0, idx) : line;
    })
    .join(NL);
}

/**
 * 纯函数：各源文件的内容 ＋「哪些禁入文件还在」⇒ ⇒ 结论。
 * ⚠️ **零 I/O** ⇒ ⇒ 自检喂合成夹具 ⇒ ⇒ 自检不会恒绿。
 */
export function evaluate(sources) {
  const findings = [];
  const add = (rule, file, detail) => findings.push({ rule, file, detail });

  const intentSrc = sources.intentSrc || '';
  const lobesSrc = sources.lobesSrc || '';
  const hippoSrc = sources.hippoSrc || '';
  const bootSrc = stripComments(sources.bootSrc || '');
  const scoutSrc = stripComments(sources.scoutSrc || '');
  const desktopApp = sources.desktopApp || '';
  const mobileRouter = sources.mobileRouter || '';
  const wordLists =
    (sources.desktopI18nZh || '') +
    (sources.desktopI18nEn || '') +
    (sources.mobileArbZh || '') +
    (sources.mobileArbEn || '');
  const presentFiles = sources.presentFiles || [];

  // C1 —— 契约面：清单里有两档 ＋ 照抄纪律 ＋ 解析两臂必填
  {
    const promptSegment = segmentBetween(
      intentSrc,
      'pub const INTENT_SYSTEM_PROMPT',
      'pub async fn analyze_intent_via_brain',
    );
    // ⚠️ **先问真文件里它长什么样**：Rust 源码里清单行写的是 `\"idea_capture\"`
    //   （带转义引号）⇒ ⇒ 钉 `"idea_capture"` 的尺子差一个反斜杠就瞎
    //   （真文件上当场误报红过一次）⇒ ⇒ 判裸词，切段已把 parse 臂隔离在外。
    if (
      !promptSegment.includes('idea_capture') ||
      !promptSegment.includes('idea_query')
    ) {
      add('C1', 'telencephalon/src/lobes/intent.rs',
        '意图清单里没有 idea_capture/idea_query ⇒ ⇒ 模型永远不会挑这两档 ⇒ ⇒ 随口说的想法只能落 chat、会话一关就没');
    }
    if (!promptSegment.includes('不要改写、不要评价')) {
      add('C1', 'telencephalon/src/lobes/intent.rs',
        '清单没有「照抄不评价」的纪律词 ⇒ ⇒ 模型会改写/评判想法 ⇒ ⇒ 捕捉变成了复述');
    }
    const parseArm = segmentBetween(intentSrc, '"idea_capture" =>', '"idea_query" =>');
    if (!parseArm.includes('require(')) {
      add('C1', 'telencephalon/src/lobes/intent.rs',
        'idea_capture 的解析臂没有必填校验 ⇒ ⇒ 空想法会写成一行空行 ⇒ ⇒ 「存进去了、其实什么也没有」');
    }
    if (!segmentBetween(intentSrc, '"idea_query" =>', '"agent_query" =>').includes('IdeaQuery(')) {
      add('C1', 'telencephalon/src/lobes/intent.rs',
        'idea_query 的解析臂不见了 ⇒ ⇒ 查询意图映射不出来（清单与解析两半必须同在）');
    }
  }

  // C2 —— 落地面：真转发 ＋ 真写海马体 ＋ 失败如实
  {
    const forwardSegment = segmentBetween(lobesSrc, 'Intent::IdeaCapture', 'Intent::AgentQuery');
    if (
      !forwardSegment.includes('forward_to_prefrontal(') ||
      !forwardSegment.includes('"store_idea"') ||
      !forwardSegment.includes('"query_ideas"')
    ) {
      add('C2', 'telencephalon/src/lobes/mod.rs',
        '想法两档没有经 forward_to_prefrontal 转发给前额叶（store_idea/query_ideas）⇒ ⇒ 落到默认臂就是普通聊天 ⇒ ⇒ 一个字也不会进库');
    }
    const landingArm = segmentBetween(lobesSrc, '"store_idea" =>', '"query_ideas" =>');
    if (
      !landingArm.includes('upsert_memory(') ||
      !landingArm.includes('idea_memory_uri(') ||
      !landingArm.includes('DIM_USER')
    ) {
      add('C2', 'telencephalon/src/lobes/mod.rs',
        'store_idea 臂没有真的写海马体一行（upsert_memory ＋ idea_memory_uri ＋ DIM_USER）⇒ ⇒「已放进你的想法库」就是一句谎话');
    }
    if (!landingArm.includes('map_err(')) {
      add('C2', 'telencephalon/src/lobes/mod.rs',
        'store_idea 臂的写失败被吞了 ⇒ ⇒ 海马体不在时回复照常「放好了」⇒ ⇒ 失败长得像成功');
    }
  }

  // C3 —— uri 命名空间：memory://idea/ ＋ 内容哈希
  {
    if (
      !hippoSrc.includes('pub const IDEA_URI_PREFIX') ||
      !hippoSrc.includes('memory://idea/')
    ) {
      add('C3', 'telencephalon/src/hippo_store.rs',
        '想法行的 uri 前缀（memory://idea/）不见了 ⇒ ⇒ 想法与「记住 X」的行混在一起 ⇒ ⇒ 想法列表不再可信');
    }
    const uriFn = segmentBetween(hippoSrc, 'pub fn idea_memory_uri', 'pub const DEFAULT_TENANT');
    if (!uriFn.includes('Sha256::digest')) {
      add('C3', 'telencephalon/src/hippo_store.rs',
        'idea_memory_uri 不是由内容哈希派生 ⇒ ⇒ 同一个想法说两遍会攒出重复行');
    }
  }

  // C4 —— 两端零页面入口（纯对话裁定本身）
  {
    if (routeLinesWith(desktopApp, 'Route path=', 'idea').length > 0 || hits(desktopApp, 'IdeaPage') > 0) {
      add('C4', 'shadow-desktop/src/App.tsx',
        '桌面 App 里出现了想法库的路由/页面引用 ⇒ ⇒ 「纯对话完成」的裁定被推翻了');
    }
    if (routeLinesWith(mobileRouter, 'GoRoute(', 'idea').length > 0) {
      add('C4', 'shadow-mobile/lib/router/app_router.dart',
        '移动 App 里出现了想法库的路由 ⇒ ⇒ 「纯对话完成」的裁定被推翻了');
    }
    if (hits(wordLists, '"idea') > 0) {
      add('C4', '两端词表（i18n/arb）',
        '词表里出现了 idea 开头的键 ⇒ ⇒ 界面在为想法页面做准备了（页面不许有 ⇒ ⇒ 键也不许有）');
    }
    for (const path of presentFiles) {
      add('C4', path,
        '想法那条线的文件又回来了 ⇒ ⇒ 「纯对话完成」的裁定被推翻了');
    }
  }

  // C5 —— 空库如实说（不编事实）
  {
    const queryArm = segmentBetween(lobesSrc, '"query_ideas" =>', '"check_reminders" =>');
    if (!queryArm.includes('is_empty()') || !queryArm.includes('想法库还是空的')) {
      add('C5', 'telencephalon/src/lobes/mod.rs',
        'query_ideas 的空库分支不见了 ⇒ ⇒ 空库时要么报错要么编一个列表 ⇒ ⇒ 「如实说空」这条纪律断了');
    }
    if (!queryArm.includes('没有匹配')) {
      add('C5', 'telencephalon/src/lobes/mod.rs',
        'query_ideas 的过滤无匹配分支不见了 ⇒ ⇒ 带检索词查空时没有一句诚实的回话');
    }
  }

  // C6 —— 扫描器真的在跑（learner 教训：写了没 spawn ＝ 生产零影响）
  {
    if (!bootSrc.includes('IdeaScout::spawn_from_env(')) {
      add('C6', 'telencephalon/src/boot.rs',
        'boot 里没有想法扫描器的 spawn 接线 ⇒ ⇒ 扫描器永远不跑 ⇒ ⇒ 想法库永远没人梳理（learner daemon 那一课的重演）');
    }
    if (
      !scoutSrc.includes('pub fn spawn(') ||
      !scoutSrc.includes('tokio::spawn') ||
      !scoutSrc.includes('interval_from_env')
    ) {
      add('C6', 'telencephalon/src/lobes/idea_scout.rs',
        '扫描器本体缺 spawn/循环/env 间隔那一格 ⇒ ⇒ 接了线也起不来循环');
    }
  }

  // C7 —— 限流三件被 tick 真消费（防打扰曲线）
  {
    const gateFn = segmentBetween(scoutSrc, 'pub fn proposal_gate', 'pub fn format_proposal_turn');
    if (
      !scoutSrc.includes('pub const SCORE_THRESHOLD') ||
      !scoutSrc.includes('pub const MAX_PROPOSALS_PER_DAY') ||
      !scoutSrc.includes('pub const COOLDOWN_DAYS')
    ) {
      add('C7', 'telencephalon/src/lobes/idea_scout.rs',
        '限流三常量（门槛/每日上限/冷却）缺了 ⇒ ⇒ 打扰曲线没有闸 ⇒ ⇒ 用户很快会关掉这个功能');
    }
    if (
      !gateFn.includes('SCORE_THRESHOLD') ||
      !gateFn.includes('MAX_PROPOSALS_PER_DAY') ||
      !gateFn.includes('COOLDOWN_DAYS')
    ) {
      add('C7', 'telencephalon/src/lobes/idea_scout.rs',
        'proposal_gate 没有真消费三道闸 ⇒ ⇒ 常量写在那就只是装饰（「写了没被读」与「写了没 spawn」同族）');
    }
  }

  // C8 —— 关联只走**能写的那张面**（本体面）＋ 负控：不许打恒失败的那张
  {
    // ⚠️⚠️ **2026-12-01 换面**：旧口径钉的是 `hippo_store::add_relation`
    //   （`POST /api/relations`）⇒ ⇒ 而那张面在海马体**唯一的存储实现**
    //   （`LanceStorage::add_relation`）上**恒失败**（「graph ops deferred」）
    //   ⇒ ⇒ 旧口径钉的是一张**写不进去的面** ⇒ ⇒ 闸一直绿着，而「建关联」
    //   那一格**是空的**（失败被吞进报告，只有日志看得见）。
    //   ⇒ ⇒ 现在钉本体面（能写、关系多值、三元组投影进图 ⇒ 用户看得见）。
    const helper = segmentBetween(hippoSrc, 'pub async fn teach_relation', 'pub async fn import_ontology');
    if (
      !helper.includes('/api/ontology') ||
      !helper.includes('teach') ||
      !helper.includes('entity')
    ) {
      add('C8', 'telencephalon/src/hippo_store.rs',
        'teach_relation 助手没有打本体面（/api/ontology/{租户}/teach ＋ objectType=entity）⇒ ⇒ 关联写进了谁也读不到的地方');
    }
    const writer = segmentBetween(scoutSrc, 'async fn write_idea_relations', 'pub fn format_proposal_turn');
    if (!writer.includes('hippo_store::teach_relation(')) {
      add('C8', 'telencephalon/src/lobes/idea_scout.rs',
        '扫描器没有经本体面建关联 ⇒ ⇒ 要么没建、要么绕过面直写底层');
    }
    if (scoutSrc.includes('/api/relations') || scoutSrc.includes('add_relation')) {
      add('C8', 'telencephalon/src/lobes/idea_scout.rs',
        '扫描器还在打 /api/relations ⇒ ⇒ 那张面在海马体唯一的存储实现上恒失败 ⇒ ⇒ 相似边一次都没成功过（失败长得像成功）');
    }
    if (scoutSrc.includes('graph_backend') || scoutSrc.includes('lance')) {
      add('C8', 'telencephalon/src/lobes/idea_scout.rs',
        '扫描器碰了 graph/lance 底层 ⇒ ⇒ 那是另一套数据集 ⇒ ⇒ 写进去的边本体面看不见（失败长得像成功）');
    }
  }

  // C9 —— 提议带钥匙（proposal id 逐字进轮文本 ＋ 账与轮同刀装）
  {
    const formatFn = segmentBetween(scoutSrc, 'pub fn format_proposal_turn', 'fn proposal_row_content');
    // ⚠️ 判 `p.id,`（带逗号）不判 `p.id`——后者会被 `p.idea_text` 的**前缀**
    //   喂饱（子串陷阱，自检 M-C9 当场逮到）。
    if (!formatFn.includes('p.id,') || !formatFn.includes('想法提议')) {
      add('C9', 'telencephalon/src/lobes/idea_scout.rs',
        '提议轮文本没有逐字带 proposal id ⇒ ⇒ 用户回「做吧」时 M3 无物可配 ⇒ ⇒ 而全程没有一处报错（提议照发、会话照显）');
    }
    const tickFn = segmentBetween(scoutSrc, 'pub async fn tick', 'mod tests');
    if (
      !tickFn.includes('format_proposal_turn(') ||
      !tickFn.includes('upsert_memory(')
    ) {
      add('C9', 'telencephalon/src/lobes/idea_scout.rs',
        'tick 流里提议账与轮文本没有同刀装 ⇒ ⇒ 轮发出去了账上没有（或反过来）⇒ ⇒ M3 配对面断了半边');
    }
  }

  // C10 —— 确认契约面：清单行＋「认不出就留空」＋parse 臂＋转发带会话键
  {
    const promptSegment = segmentBetween(
      intentSrc,
      'pub const INTENT_SYSTEM_PROMPT',
      'pub async fn analyze_intent_via_brain',
    );
    if (!promptSegment.includes('idea_confirm') || !promptSegment.includes('不知道就留空')) {
      add('C10', 'telencephalon/src/lobes/intent.rs',
        '清单里没有 idea_confirm（或没教「认不出就留空」）⇒ ⇒ 「做吧」永远出不了 chat 臂 ⇒ ⇒ 提议永远没人答');
    }
    const confirmParseArm = segmentBetween(intentSrc, '"idea_confirm" =>', '"agent_query" =>');
    if (!confirmParseArm.includes('IdeaConfirmation')) {
      add('C10', 'telencephalon/src/lobes/intent.rs',
        'idea_confirm 的解析臂不见了 ⇒ ⇒ 确认意图映射不出来（清单与解析两半必须同在）');
    }
    const confirmForward = segmentBetween(lobesSrc, 'Intent::IdeaConfirm', 'Intent::AgentQuery');
    if (
      !confirmForward.includes('"answer_idea"') ||
      !confirmForward.includes('extract_conversation_id(')
    ) {
      add('C10', 'telencephalon/src/lobes/mod.rs',
        '确认臂没有经 answer_idea 转发（或没带会话键）⇒ ⇒ 配对面收不到「哪份会话欠一个回答」⇒ ⇒ 按会话配对断了');
    }
  }

  // C11 —— 配对纪律：显式错点名／已答拒绝／0 个如实／≥2 个列候选不猜
  {
    // ⚠️ 收尾锚是 `impl IdeaScout {`：真文件里 resolve_pending 排在
    //   update_proposal_status **之后** ⇒ 拿 update 当收尾会吃穿到 tests
    //   模块（测试字符串会把尺子顶缸）。
    const resolveFn = segmentBetween(scoutSrc, 'pub fn resolve_pending', 'impl IdeaScout {');
    if (
      !resolveFn.includes('not silently swapped') ||
      !resolveFn.includes('consumed once') ||
      !resolveFn.includes('no pending idea proposal') ||
      !resolveFn.includes('name one of:')
    ) {
      add('C11', 'telencephalon/src/lobes/idea_scout.rs',
        '配对纪律缺了一格（显式错点名／已答拒绝／0 个如实／≥2 个列候选）⇒ ⇒ 「做吧」要么被硬接到默认动作、要么被静默猜一条 ⇒ ⇒ resume 那刀的口径被推翻');
    }
  }

  // C12 —— 键只许消费一次：cancelled 支与 consumed 支**各自**改账
  {
    const answerArm = segmentBetween(lobesSrc, '"answer_idea" =>', '"check_reminders" =>');
    if (
      !answerArm.includes('update_proposal_status(&proposal_id, "cancelled")') ||
      !answerArm.includes('update_proposal_status(&proposal_id, "consumed")')
    ) {
      add('C12', 'telencephalon/src/lobes/mod.rs',
        'cancelled 或 consumed 支没有把提议账从 pending 改走 ⇒ ⇒ 同一枚「做吧」能答两次 ⇒ ⇒ 两次回答都「跑成了」');
    }
  }

  // C13 —— 执行物化带溯源：create＋confirm＋idea 溯源 tag＋失败如实
  {
    const answerArm = segmentBetween(lobesSrc, '"answer_idea" =>', '"check_reminders" =>');
    // ⚠️ 锚钉**主任务那一行的逐字形状**：步骤任务的 tags 写法不同（多行＋
    //   idea-step），不能顶缸；主任务丢溯源＝「已立项」反查断链。
    if (
      !answerArm.includes('create_task(') ||
      !answerArm.includes('confirm_task(') ||
      !answerArm.includes('tags: Some(vec![format!("idea:{proposal_id}")]),')
    ) {
      add('C13', 'telencephalon/src/lobes/mod.rs',
        'confirmed 支没有物化成任务（或物化时丢了 idea 溯源 tag）⇒ ⇒「已立项」是句谎话，或任务再也无法反查回想法');
    }
  }

  // C15 —— 执行计划每一跳单独钉（契约→解析→账→轮→写→物化）
  {
    // ⚠️ 六跳各用**语义切段**（裸搜整份文件会被 doc 散文与测试段顶缸——
    // scoutSrc 已剥注释；lobesSrc 这里也要剥：arm 里的注释写着 idea-step）。
    const promptSegment = segmentBetween(scoutSrc, 'pub fn evaluation_prompt', 'pub fn parse_evaluation');
    const parseSegment = segmentBetween(scoutSrc, 'pub fn parse_evaluation', 'pub fn proposal_gate');
    const recordSegment = segmentBetween(scoutSrc, 'pub struct ProposalRecord', 'pub fn evaluation_prompt');
    const turnSegment = segmentBetween(scoutSrc, 'pub fn format_proposal_turn', 'impl IdeaScout {');
    const tickSegment = segmentBetween(scoutSrc, 'impl IdeaScout {', 'mod tests {');
    const lobesNoComments = stripComments(lobesSrc);
    const answerArm = segmentBetween(lobesNoComments, '"answer_idea" =>', '"check_reminders" =>');
    const links = [
      // ⚠️ 真形状是 Rust 字符串里的 `\"steps\"`（转义引号）⇒ ⇒ 判裸词 `steps`
      //   （与 M-C1 同一坑：钉带引号的词元永远找不到）。段切＋剥注释已挡住顶缸。
      ['契约：prompt 点名 steps 字段', promptSegment.includes('steps')],
      ['解析：parse 真消费 MAX_STEPS_PER_PROPOSAL（上限＋防御）', parseSegment.includes('MAX_STEPS_PER_PROPOSAL')],
      ['账：ProposalRecord 带 steps 字段', recordSegment.includes('steps: Vec<String>')],
      ['轮：提议轮真读 p.steps（计划进轮文本，不是只在回复里）', turnSegment.includes('p.steps')],
      ['写：tick 把 ev.steps 写进提议账行', tickSegment.includes('ev.steps')],
      ['物化：「做吧」臂把 steps 逐条 create＋confirm 成带 idea-step 的步骤任务',
        answerArm.includes('matched.steps.iter()') && answerArm.includes('"idea-step"')],
    ];
    for (const [label, ok] of links) {
      if (!ok) {
        add('C15', 'telencephalon/src/lobes/idea_scout.rs ＋ src/lobes/mod.rs',
          `执行计划缺跳 ${label} ⇒ ⇒ 「初步计划」停在散文或账行：用户批准的是一条计划，` +
          '任务板上却只有一条任务（或步骤进不了账）⇒ 每一跳都要单独钉');
      }
    }
  }

  // C16 —— 跨 tick 去重要有**真源**（本体回读）＋ 关系类型先播种
  {
    const writer = segmentBetween(scoutSrc, 'async fn write_idea_relations', 'pub fn format_proposal_turn');
    const seedSegment = segmentBetween(scoutSrc, 'pub const IDEA_SCHEMA_SEED', 'pub struct IdeaEvaluation');
    const links = [
      // ⚠️ 旧口径的去重源是提议行里那个 `linked_pairs` ⇒ ⇒ **从来没人写过
      //   它** ⇒ ⇒ 去重是虚构的 ⇒ ⇒ 现在去重读**本体**（唯一真源）。
      ['去重读本体（list_ontology_triples）', writer.includes('list_ontology_triples')],
      ['已关联过的对从本体三元组里读（linked_pairs_from_triples 真被调用）',
        writer.includes('linked_pairs_from_triples')],
      ['关系类型先播种（写之前调 seed_idea_relation_type_once）',
        writer.includes('seed_idea_relation_type_once')],
      ['播种走本体 schema（import_ontology ＋ seed 点名 similar_to）',
        scoutSrc.includes('import_ontology') && seedSegment.includes('similar_to')],
    ];
    for (const [label, ok] of links) {
      if (!ok) {
        add('C16', 'telencephalon/src/lobes/idea_scout.rs',
          `关联去重/播种缺一格 ${label} ⇒ ⇒ 同一对想法会被写两遍（去重靠一个从来没人写的字段 ⇒ 去重是虚构的）`);
      }
    }
    // ⚠️ **行为级见证**：E2E 里要有「相似边落进本体 ＋ 第二个 tick 不重写」。
    //   三个锚各管一件事：本体那条路由（边落在哪儿）/ `similar_to`（那是
    //   什么边）/ `report2.relations_written`（**第二个** tick 的那一格 ——
    //   少了它，去重那一格就没有见证）。
    const chain = stripComments(sources.e2eSrc || '');
    const witnessed =
      chain.includes('/api/ontology/') &&
      chain.includes('similar_to') &&
      chain.includes('report2.relations_written');
    if (!witnessed) {
      add('C16', 'telencephalon/tests/idea_capsule_e2e.rs',
        'E2E 没有「相似边落进本体 ＋ 第二个 tick 不重写」的见证 ⇒ ⇒ 关联那一格是空的也没有人知道');
    }
  }

  // C17 —— 提议必须**按可行性排序**（「排优先级」那一格）
  {
    // ⚠️ 排序纯函数的段尾锚用**下一个代码项**（`pub fn idea_entity_name`）——
    //   段尾不能落在注释横幅上（scoutSrc 已剥注释 ⇒ 横幅不存在）。
    const rankSegment = segmentBetween(scoutSrc, 'pub fn rank_by_feasibility', 'pub fn idea_entity_name');
    const tickSegment = segmentBetween(scoutSrc, 'impl IdeaScout {', 'mod tests {');
    const links = [
      ['排序纯函数在（分数降序）', rankSegment.includes('cmp(&a.score)')],
      ['同分按 uri 升序（顺序可复现，不随遍历顺序漂）',
        rankSegment.includes('a.uri.cmp(&b.uri)')],
      ['tick 在过闸之前真调它（每日上限按到达顺序截 ⇒ 不排序＝提的可能不是最可行的）',
        tickSegment.includes('rank_by_feasibility(&mut evaluations)')],
    ];
    for (const [label, ok] of links) {
      if (!ok) {
        add('C17', 'telencephalon/src/lobes/idea_scout.rs',
          `排优先级缺一格 ${label} ⇒ ⇒ 提议顺序＝模型数组的顺手顺序 ⇒ ⇒ 每天被提的` +
          '可能是分数低的那几条（用户那句话里的「排优先级」这一格等于没实现）');
      }
    }
    // ⚠️ **行为级见证**：E2E 里两个想法**给不同分**，断言**先提的是高分那条**。
    const chain = stripComments(sources.e2eSrc || '');
    if (!chain.includes('highest-scoring')) {
      add('C17', 'telencephalon/tests/idea_capsule_e2e.rs',
        'E2E 没有「高分那条先被提议」的见证 ⇒ ⇒ 排序那一格是空的也没有人知道');
    }
  }

  // C14 —— 全链有行为级判据：同一条 E2E 测试里五段锚都在场
  {
    // ⚠️ **剥注释**：真文件头部 doc 注释**逐字**写着「💡【想法提议 · <id>】」
    //   「consumed once」 ⇒ ⇒ 不剥的尺子会被**散文**顶缸（断言拆了照样绿）。
    //   另：`memory://idea/` 字面量在剥注释时被切（`//` 在字符串里）⇒ ⇒ 锚
    //   用代码标识符 IDEA_URI_PREFIX，不用 uri 字面量。
    const chain = stripComments(sources.e2eSrc || '');
    const links = [
      ['①捕捉落库（dispatch store_idea ＋ 读面真查 IDEA_URI_PREFIX 行）',
        chain.includes('"store_idea"') && chain.includes('IDEA_URI_PREFIX') && chain.includes('/hippocampus/api/memory')],
      ['②扫描出提议（tick 报告 proposals_made 断言）', chain.includes('proposals_made')],
      ['③提议轮带 id（💡 标记 ＋ idea-prop- 提取）',
        chain.includes('💡【想法提议 · ') && chain.includes('idea-prop-')],
      ['④物化带溯源（任务 tags 断言 idea:{proposal_id}）', chain.includes('idea:{proposal_id}')],
      ['⑤再答被拒（断言点名 consumed once）', chain.includes('consumed once')],
    ];
    for (const [label, ok] of links) {
      if (!ok) {
        add('C14', 'telencephalon/tests/idea_capsule_e2e.rs',
          `全链 E2E 缺段 ${label} ⇒ ⇒ C1–C13 判的是零件在场，「随口一句 → 想法库 → 提议 → 「做吧」 → 带溯源的任务` +
          '接不接得上没有行为级见证（链断在中间没人报错）');
      }
    }
  }

  return findings;
}

/** 跨仓判据源 —— 每个文件一个 key。 */
const SOURCE_SPECS = [
  { key: 'intentSrc', repo: 'telencephalon', rel: 'src/lobes/intent.rs' },
  { key: 'lobesSrc', repo: 'telencephalon', rel: 'src/lobes/mod.rs' },
  { key: 'hippoSrc', repo: 'telencephalon', rel: 'src/hippo_store.rs' },
  { key: 'bootSrc', repo: 'telencephalon', rel: 'src/boot.rs' },
  { key: 'scoutSrc', repo: 'telencephalon', rel: 'src/lobes/idea_scout.rs' },
  { key: 'e2eSrc', repo: 'telencephalon', rel: 'tests/idea_capsule_e2e.rs' },
  { key: 'desktopApp', repo: null, rel: 'shadow-desktop/src/App.tsx' },
  { key: 'mobileRouter', repo: null, rel: 'shadow-mobile/lib/router/app_router.dart' },
  { key: 'desktopI18nZh', repo: null, rel: 'shadow-desktop/src/i18n/zh-CN.json' },
  { key: 'desktopI18nEn', repo: null, rel: 'shadow-desktop/src/i18n/en-US.json' },
  { key: 'mobileArbZh', repo: null, rel: 'shadow-mobile/lib/l10n/app_zh.arb' },
  { key: 'mobileArbEn', repo: null, rel: 'shadow-mobile/lib/l10n/app_en.arb' },
];

/**
 * **想法那条线的文件** —— 它们**不许**存在（纯对话裁定：页面/入口不许有）。
 */
const FORBIDDEN_FILES = [
  'shadow-desktop/src/pages/IdeaPage.tsx',
  'shadow-desktop/src/pages/IdeaLibraryPage.tsx',
  'shadow-desktop/src/stores/ideaStore.ts',
  'shadow-mobile/lib/screens/idea_screen.dart',
  'shadow-mobile/lib/screens/idea_library_screen.dart',
];

function readSources() {
  const sources = {};
  const missing = [];
  for (const spec of SOURCE_SPECS) {
    const repoRoot = spec.repo ? sibling(REPO_ROOT, spec.repo) : REPO_ROOT;
    const path = repoRoot ? join(repoRoot, spec.rel) : join(REPO_ROOT, spec.rel);
    if (!existsSync(path)) {
      missing.push((spec.repo ? spec.repo + '/' : '') + spec.rel);
      continue;
    }
    sources[spec.key] = readFileSync(path, 'utf8');
  }
  const presentFiles = FORBIDDEN_FILES.filter((rel) => existsSync(join(REPO_ROOT, rel)));
  return { sources, missing, presentFiles };
}

/** 夹具 —— 与真文件**同形状**（变异要打在夹具真正有的那几行上）。 */
export function goodFixtures() {
  return {
    intentSrc: [
      'pub enum Intent {',
      '    Chat,',
      '    MemoryStore(String),',
      '    /// 随口说的想法（纯对话，零页面）。',
      '    IdeaCapture(String),',
      '    IdeaQuery(String),',
      '    AgentQuery(String),',
      '}',
      '',
      'pub const INTENT_SYSTEM_PROMPT: &str = concat!(',
      '    "你是意图分类器。\\n",',
      '    "  \\"idea_capture\\" —— 用户随口说想法。字段：content（想法原文，照抄用户的话，不要改写、不要评价）。\\n",',
      '    "  \\"idea_query\\" —— 用户想看自己有哪些想法。字段：query（可空）。\\n",',
      '    "  \\"idea_confirm\\" —— 用户在回应一条想法提议。字段：confirmed(bool)，proposal_id(知道就填：从上下文认提议号；不知道就留空，端脑会自己取)。\\n",',
      '    "  \\"agent_query\\" —— 查智能体。字段：query。\\n",',
      ');',
      '',
      'pub fn parse_intent_json(content: &str) -> Result<Intent, String> {',
      '    match kind {',
      '        "idea_capture" => {',
      '            let content = text_of("content").unwrap_or_default();',
      '            require("content", &content)?;',
      '            Ok(Intent::IdeaCapture(content))',
      '        }',
      '        "idea_query" => Ok(Intent::IdeaQuery(text_of("query").unwrap_or_default())),',
      '        "idea_confirm" => Ok(Intent::IdeaConfirm(IdeaConfirmation {',
      '            proposal_id: text_of("proposal_id").unwrap_or_default(),',
      '            confirmed: v.get("confirmed").and_then(|x| x.as_bool()).unwrap_or(true),',
      '        })),',
      '        "agent_query" => Ok(Intent::AgentQuery(text_of("query").unwrap_or_default())),',
      '    }',
      '}',
      '',
      'pub async fn analyze_intent_via_brain() -> Result<Intent, String> { todo!() }',
    ].join(NL),
    lobesSrc: [
      '            intent::Intent::IdeaCapture(content) => {',
      '                let payload = serde_json::json!({ "text": trimmed });',
      '                let response = forward_to_prefrontal(',
      '                    "store_idea",',
      '                    &serde_json::to_string(&payload).unwrap_or_default(),',
      '                    &telencephalon_url,',
      '                    self_admin_token,',
      '                )',
      '                .await?;',
      '                Ok(vec![TelencephalonStreamEvent::Delta { text: response }])',
      '            }',
      '            intent::Intent::IdeaQuery(query) => {',
      '                let response = forward_to_prefrontal(',
      '                    "query_ideas", &query, &telencephalon_url, self_admin_token,',
      '                )',
      '                .await?;',
      '                Ok(vec![TelencephalonStreamEvent::Delta { text: response }])',
      '            }',
      '            intent::Intent::AgentQuery(_query) => { todo!() }',
      '            intent::Intent::IdeaConfirm(confirmation) => {',
      '                let conversation_id = extract_conversation_id(&message);',
      '                let payload = serde_json::json!({',
      '                    "confirmed": confirmation.confirmed,',
      '                    "proposal_id": confirmation.proposal_id,',
      '                    "conversation_id": conversation_id,',
      '                });',
      '                let response = forward_to_prefrontal(',
      '                    "answer_idea",',
      '                    &serde_json::to_string(&payload).unwrap_or_default(),',
      '                    &telencephalon_url,',
      '                    self_admin_token,',
      '                )',
      '                .await?;',
      '                Ok(vec![TelencephalonStreamEvent::Delta { text: response }])',
      '            }',
      '            "store_idea" => {',
      '                let uri = crate::hippo_store::idea_memory_uri(&text);',
      '                crate::hippo_store::upsert_memory(',
      '                    &uri, &text, crate::hippo_store::DIM_USER,',
      '                )',
      '                .await',
      '                .map_err(|e| format!("idea store failed: {e}"))?;',
      '                Ok(vec![TelencephalonStreamEvent::Delta { text: reply }])',
      '            }',
      '            "query_ideas" => {',
      '                let ideas = crate::hippo_store::list_memories(crate::hippo_store::DIM_USER)',
      '                    .await?',
      '                    .filter(|m| m.uri.starts_with(crate::hippo_store::IDEA_URI_PREFIX));',
      '                if ideas.is_empty() {',
      '                    return "想法库还是空的。";',
      '                }',
      '                if filtered.is_empty() {',
      '                    return "想法库里没有匹配「x」的想法。";',
      '                }',
      '            }',
      '            "answer_idea" => {',
      '                let proposals = crate::lobes::idea_scout::load_proposals().await;',
      '                let matched = crate::lobes::idea_scout::resolve_pending(',
      '                    &proposals, request.conversation_id.as_deref(), &request.proposal_id, now,',
      '                )',
      '                .map_err(|e| format!("idea proposal pairing refused: {e}"))?',
      '                .clone();',
      '                if !request.confirmed {',
      '                    crate::lobes::idea_scout::update_proposal_status(&proposal_id, "cancelled")',
      '                        .await',
      '                        .map_err(|e| format!("status update failed: {e}"))?;',
      '                    return "已先放着";',
      '                }',
      '                crate::lobes::idea_scout::update_proposal_status(&proposal_id, "consumed")',
      '                    .await',
      '                    .map_err(|e| format!("status update failed: {e}"))?;',
      '                let task = self.task_store',
      '                    .create_task(task_store::CreateTaskRequest {',
      '                        title: matched.idea_text.clone(),',
      '                        tags: Some(vec![format!("idea:{proposal_id}")]),',
      '                        reminder: None,',
      '                    })',
      '                    .await?;',
      '                let task = self.task_store.confirm_task(confirmation).await?;',
      '                for (i, step) in matched.steps.iter().enumerate() {',
      '                    let step_task = self.task_store',
      '                        .create_task(task_store::CreateTaskRequest {',
      '                            title: step.clone(),',
      '                            tags: Some(vec![format!("idea:{proposal_id}"), "idea-step".to_string()]),',
      '                            reminder: None,',
      '                        })',
      '                        .await?;',
      '                    self.task_store.confirm_task(task_store::TaskConfirmation {',
      '                        task_id: step_task.id.clone(),',
      '                        confirmed: true,',
      '                        modifications: None,',
      '                    })',
      '                    .await?;',
      '                }',
      '            }',
      '            "check_reminders" => { todo!() }',
    ].join(NL),
    hippoSrc: [
      'pub fn user_memory_uri(content: &str) -> String {',
      '    format!("memory://user/{hex}")',
      '}',
      '',
      'pub const IDEA_URI_PREFIX: &str = "memory://idea/";',
      '',
      'pub fn idea_memory_uri(content: &str) -> String {',
      '    let digest = Sha256::digest(content.trim().as_bytes());',
      '    format!("{IDEA_URI_PREFIX}{hex}")',
      '}',
      '',
      'pub async fn add_relation(',
      '    source_id: &str, target_id: &str, relationship: &str,',
      ') -> Result<(), TelencephalonError> {',
      '    #[derive(Serialize)]',
      '    #[serde(rename_all = "camelCase")]',
      '    struct AddRelationBody { source_id: &str, target_id: &str, relationship: &str }',
      '    let res = auth',
      '        .authenticated(client().post(format!("{}/api/relations", hippo_url())))',
      '        .json(&body)',
      '        .send()',
      '        .await?;',
      '    check_status(res, "add_relation").await.map(|_| ())',
      '}',
      '',
      'pub async fn teach_relation(',
      '    subject: &str, predicate: &str, entity: &str, object_type: &str,',
      ') -> Result<(), TelencephalonError> {',
      '    let body = serde_json::json!({',
      '        "subject": subject, "predicate": predicate, "object": entity,',
      '        "objectType": object_type, "taughtBy": "user",',
      '    });',
      '    let res = auth',
      '        .authenticated(client().post(format!("{}/api/ontology/{}/teach", hippo_url(), tenant)))',
      '        .json(&body)',
      '        .send()',
      '        .await?;',
      '    check_status(res, "teach_relation").await.map(|_| ())',
      '}',
      '',
      'pub async fn import_ontology(schema_json: &str) -> Result<(), TelencephalonError> {',
      '    let body = serde_json::json!({ "format": "json", "content": schema_json });',
      '    let res = auth',
      '        .authenticated(client().post(format!("{}/api/ontology/{}/import", hippo_url(), tenant)))',
      '        .json(&body)',
      '        .send()',
      '        .await?;',
      '    check_status(res, "import_ontology").await.map(|_| ())',
      '}',
      '',
      'pub const DEFAULT_TENANT: &str = "default";',
    ].join(NL),
    bootSrc: [
      '    // ── 想法扫描器 ──',
      '    crate::lobes::idea_scout::IdeaScout::spawn_from_env(',
      '        std::sync::Arc::new(state.clone()),',
      '        conv_store.clone(),',
      '    );',
      '',
      '    Ok((state, conv_store, hippocampus_state))',
    ].join(NL),
    scoutSrc: [
      'pub const PROPOSAL_URI_PREFIX: &str = "memory://idea-proposal/";',
      '',
      'pub const SCORE_THRESHOLD: u32 = 70;',
      'pub const MAX_PROPOSALS_PER_DAY: usize = 3;',
      'pub const COOLDOWN_DAYS: i64 = 7;',
      'pub const MAX_STEPS_PER_PROPOSAL: usize = 4;',
      'pub const IDEA_RELATION_PREDICATE: &str = "similar_to";',
      'pub const IDEA_SCHEMA_SEED: &str = r#"{ "relations": [{ "id": "similar_to" }] }"#;',
      '',
      'pub struct IdeaEvaluation { pub uri: String }',
      '',
      'pub struct ProposalRecord {',
      '    pub id: String,',
      '    #[serde(default)]',
      '    pub steps: Vec<String>,',
      '}',
      '',
      'pub fn evaluation_prompt(ideas: &[(String, String)]) -> String {',
      '    concat!(',
      '        "每行一条对象：{\\"uri\\":..., \\"score\\":..., \\"summary\\":..., \\"related\\": [...], \\"steps\\": [把想法落成行动的具体步骤：2到4条祈使句，按先后顺序；想不出就空数组]}",',
      '    )',
      '}',
      '',
      'pub fn parse_evaluation(raw: &str) -> Result<Vec<IdeaEvaluation>, String> {',
      '    let steps = item',
      '        .get("steps")',
      '        .and_then(|x| x.as_array())',
      '        .map(|a| a.iter().filter_map(|s| s.as_str()).take(MAX_STEPS_PER_PROPOSAL).collect())',
      '        .unwrap_or_default();',
      '    Ok(evaluations)',
      '}',
      '',
      'pub fn proposal_gate(',
      '    score: u32, idea_uri: &str, past_proposals: &[ProposalRecord], today_count: usize,',
      ') -> Result<(), String> {',
      '    if score < SCORE_THRESHOLD {',
      '        return Err("below threshold".to_string());',
      '    }',
      '    if today_count >= MAX_PROPOSALS_PER_DAY {',
      '        return Err("daily cap".to_string());',
      '    }',
      '    for p in past_proposals {',
      '        if p.idea_uris.iter().any(|u| u == idea_uri)',
      '            && chrono::Utc::now().signed_duration_since(p.created_at)',
      '                < chrono::Duration::days(COOLDOWN_DAYS) {',
      '            return Err("cooldown".to_string());',
      '        }',
      '    }',
      '    Ok(())',
      '}',
      '',
      'pub fn format_proposal_turn(p: &ProposalRecord) -> String {',
      '    let plan = if p.steps.is_empty() { String::new() } else { format!("\\n初步计划：{}", p.steps.join("\\n")) };',
      '    format!("💡【想法提议 · {}】\\n「{}」\\n可行性 {}/100", p.id, p.idea_text, p.score)',
      '}',
      '',
      'fn proposal_row_content(p: &ProposalRecord) -> String { todo!() }',
      '',
      'pub fn linked_pairs_from_triples(triples: &[serde_json::Value]) -> Vec<(String, String)> {',
      '    let mut out = Vec::new();',
      '    for t in triples {',
      '        if t.get("predicate").and_then(|p| p.as_str()) != Some(IDEA_RELATION_PREDICATE) { continue; }',
      '        out.push(pair_key("a", "b"));',
      '    }',
      '    out',
      '}',
      '',
      'pub(crate) async fn seed_idea_relation_type_once() -> Result<(), String> {',
      '    crate::hippo_store::import_ontology(IDEA_SCHEMA_SEED).await.map_err(|e| e.to_string())',
      '}',
      '',
      'async fn write_idea_relations(evaluations: &[IdeaEvaluation]) -> (usize, Vec<(String, String)>, Option<String>) {',
      '    let triples = crate::hippo_store::list_ontology_triples().await.map_err(|e| e.to_string())?;',
      '    let mut seen = linked_pairs_from_triples(&triples);',
      '    let subject = idea_entity_name("a");',
      '    let object = idea_entity_name("b");',
      '    let key = pair_key(&subject, &object);',
      '    if seen.contains(&key) { return (0, Vec::new(), None); }',
      '    seed_idea_relation_type_once().await?;',
      '    crate::hippo_store::teach_relation(&subject, IDEA_RELATION_PREDICATE, &object, "entity").await?;',
      '    (1, Vec::new(), None)',
      '}',
      '',
      'pub fn rank_by_feasibility(evaluations: &mut [IdeaEvaluation]) {',
      '    evaluations.sort_by(|a, b| b.score.cmp(&a.score).then_with(|| a.uri.cmp(&b.uri)));',
      '}',
      '',
      'pub fn idea_entity_name(text: &str) -> String { text.trim().to_string() }',
      '',
      'pub fn pair_key(a: &str, b: &str) -> (String, String) { (a.to_string(), b.to_string()) }',
      '',
      'pub(crate) async fn load_proposals() -> Vec<ProposalRecord> { todo!() }',
      '',
      'pub(crate) async fn update_proposal_status(id: &str, status: &str) -> Result<ProposalRecord, String> {',
      '    let proposals = load_proposals().await;',
      '    let mut updated = original.clone();',
      '    updated.status = status.to_string();',
      '    crate::hippo_store::upsert_memory(&uri, &proposal_row_content(&updated), DIM_RESOURCES).await?;',
      '    Ok(updated)',
      '}',
      '',
      'pub fn is_expired(p: &ProposalRecord, now: DateTime<Utc>) -> bool { todo!() }',
      '',
      'pub fn resolve_pending<',
      "    'a>(",
      '    records: &\'a [ProposalRecord],',
      '    conversation_id: Option<&str>,',
      '    explicit_id: &str,',
      '    now: DateTime<Utc>,',
      ') -> Result<&\'a ProposalRecord, String> {',
      '    if !explicit.trim().is_empty() {',
      '        let Some(found) = records.iter().find(|p| p.id == explicit) else {',
      '            return Err("no such proposal: not silently swapped".to_string());',
      '        };',
      '        if found.status != "pending" {',
      '            return Err("already answered: the key is consumed once".to_string());',
      '        }',
      '        if is_expired(found, now) {',
      '            return Err("proposal has expired".to_string());',
      '        }',
      '        return Ok(found);',
      '    }',
      '    let candidates: Vec<&ProposalRecord> = records.iter().filter(|p| p.status == "pending").collect();',
      '    match candidates.len() {',
      '        0 => Err("no pending idea proposal to pair with".to_string()),',
      '        1 => Ok(candidates[0]),',
      '        n => Err(format!("{n} pending proposals: name one of: {}", ids.join(", "))),',
      '    }',
      '}',
      '',
      'impl IdeaScout {',
      '    pub fn interval_from_env() -> Duration { todo!() }',
      '    pub fn spawn_from_env(state: Arc<AppState>, conv_store: Arc<ConversationStore>) {',
      '        let interval = Self::interval_from_env();',
      '        Self::spawn(state, conv_store, interval);',
      '    }',
      '    pub fn spawn(state: Arc<AppState>, conv_store: Arc<ConversationStore>, interval: Duration) {',
      '        tokio::spawn(async move { loop { tokio::time::sleep(interval).await; } });',
      '    }',
      '    pub async fn tick(&self, state: &AppState, conv_store: &ConversationStore) -> ScoutReport {',
      '        rank_by_feasibility(&mut evaluations);',
      '        let (relations_written, written_pairs, relation_note) = write_idea_relations(&evaluations).await;',
      '        let proposal = ProposalRecord { id: id.clone(), steps: ev.steps.clone(), linked_pairs: written_pairs };',
      '        let turn_text = format_proposal_turn(&proposal);',
      '        crate::hippo_store::upsert_memory(&uri, &content, DIM_RESOURCES).await?;',
      '        conv_store.append(&conv.id, turn).await;',
      '    }',
      '}',
      '',
      'mod tests { todo!() }',
    ].join(NL),
    e2eSrc: [
      '//! 闪念胶囊全链：随口一句 → 想法库 → 提议 → 「做吧」 → 带溯源的任务',
      '//!   ❸ 提议轮逐字带 💡【想法提议 · <id>】；❺ 再答被拒：`consumed once` 点名',
      '',
      '#![recursion_limit = "256"]',
      '',
      '#[tokio::test]',
      'async fn an_idea_travels_from_a_casual_sentence_to_a_sourced_task() {',
      '    let response = dispatch(state, "store_idea", &payload).await;',
      '    let rows = get_json(format!("{base}/hippocampus/api/memory")).await;',
      '    assert!(uris.iter().any(|u| u.starts_with(telencephalon::hippo_store::IDEA_URI_PREFIX)));',
      '    assert_eq!(report.proposals_made, 1, "the tick must actually propose");',
      '    assert!(proposal_text == IDEA_A, "the highest-scoring idea must be proposed first");',
      '    let triples = get_json(format!("{base}/hippocampus/api/ontology/default/triples")).await;',
      '    assert!(triples.iter().any(|t| t["predicate"] == "similar_to"), "the similarity edge must land in the ontology");',
      '    assert_eq!(report2.relations_written, 0, "the second tick must not rewrite the edge");',
      '    let turn = history.iter().find(|t| t.contains("💡【想法提议 · ") && t.contains("idea-prop-"))',
      '        .expect("the proposal turn must carry the 💡 marker and the id");',
      '    assert!(tasks.iter().any(|t| t.tags.iter().any(|tag| tag == &format!("idea:{proposal_id}"))));',
      '    assert!(body.contains("consumed once"), "the refusal must name the rule");',
      '}',
    ].join(NL),
    desktopApp: [
      'export function App() {',
      '  return (',
      '    <Routes>',
      '      <Route element={<Layout />}>',
      '        <Route path="conversation" element={<ConversationPage />} />',
      '      </Route>',
      '    </Routes>',
      '  );',
      '}',
    ].join(NL),
    mobileRouter: [
      "import 'package:shadow_mobile/screens/conversation_screen.dart';",
      'final routes = GoRouter(',
      '  routes: [',
      "    GoRoute(path: '/conversation', builder: (c, s) => const ConversationScreen()),",
      '  ],',
      ');',
    ].join(NL),
    desktopI18nZh: ['{ "tasks": { "title": "任务" } }'].join(NL),
    desktopI18nEn: ['{ "tasks": { "title": "Tasks" } }'].join(NL),
    mobileArbZh: ['{ "@@locale": "zh", "tasksTitle": "任务" }'].join(NL),
    mobileArbEn: ['{ "@@locale": "en", "tasksTitle": "Tasks" }'].join(NL),
    presentFiles: [],
  };
}

/** 自检：干净夹具 ＋ 每条判据一种坏法（各**恰好**命中自己那条）。 */
function selfTest() {
  const good = goodFixtures();
  const mutations = [
    {
      name: 'M-C1 意图清单里删掉 idea 两行 ⇒ 模型永远挑不到这两档',
      key: 'intentSrc',
      text: good.intentSrc
        .replace('    "  \\"idea_capture\\" —— 用户随口说想法。字段：content（想法原文，照抄用户的话，不要改写、不要评价）。\\n",\n', '')
        .replace('    "  \\"idea_query\\" —— 用户想看自己有哪些想法。字段：query（可空）。\\n",\n', '')
        .replace('不要改写、不要评价', '照抄即可'),
      rule: 'C1',
    },
    {
      name: 'M-C2 store_idea 臂不再写海马体 ⇒ 回复成了谎话',
      key: 'lobesSrc',
      text: good.lobesSrc.replace(
        [
          '                let uri = crate::hippo_store::idea_memory_uri(&text);',
          '                crate::hippo_store::upsert_memory(',
          '                    &uri, &text, crate::hippo_store::DIM_USER,',
          '                )',
          '                .await',
          '                .map_err(|e| format!("idea store failed: {e}"))?;',
        ].join(NL),
        '                let reply = "💡 已放进你的想法库";',
      ),
      rule: 'C2',
    },
    {
      name: 'M-C3 uri 前缀改回 user ⇒ 想法与「记住 X」混行',
      key: 'hippoSrc',
      text: good.hippoSrc.replace('pub const IDEA_URI_PREFIX: &str = "memory://idea/";', 'pub const IDEA_URI_PREFIX: &str = "memory://user/";'),
      rule: 'C3',
    },
    {
      name: 'M-C4 桌面 App 里又加回了想法库路由（纯对话裁定被推翻）',
      key: 'desktopApp',
      text: good.desktopApp.replace(
        '        <Route path="conversation" element={<ConversationPage />} />',
        '        <Route path="conversation" element={<ConversationPage />} />\n        <Route path="ideas" element={<IdeaPage />} />',
      ),
      rule: 'C4',
    },
    {
      name: 'M-C5 空库不再如实说 ⇒ 编一句含糊话',
      key: 'lobesSrc',
      text: good.lobesSrc.replace('return "想法库还是空的。";', 'return "想到什么都可以告诉我。";'),
      rule: 'C5',
    },
    {
      name: 'M-C6 boot 里摘掉扫描器接线 ⇒ 第二个 learner daemon（写了没 spawn）',
      key: 'bootSrc',
      text: good.bootSrc.replace(
        '    crate::lobes::idea_scout::IdeaScout::spawn_from_env(',
        '    // crate::lobes::idea_scout::IdeaScout::spawn_from_env(',
      ).replace('    );', '    // );'),
      rule: 'C6',
    },
    {
      name: 'M-C7 proposal_gate 摘掉冷却那道闸 ⇒ 同一想法天天被提',
      key: 'scoutSrc',
      text: good.scoutSrc.replace(
        [
          '    for p in past_proposals {',
          '        if p.idea_uris.iter().any(|u| u == idea_uri)',
          '            && chrono::Utc::now().signed_duration_since(p.created_at)',
          '                < chrono::Duration::days(COOLDOWN_DAYS) {',
          '            return Err("cooldown".to_string());',
          '        }',
          '    }',
        ].join(NL),
        '    let _ = past_proposals; let _ = idea_uri;',
      ),
      rule: 'C7',
    },
    {
      name: 'M-C8 扫描器绕过面直写底层 ⇒ 边进了一个谁也读不到的数据集',
      key: 'scoutSrc',
      text: good.scoutSrc.replace(
        '    crate::hippo_store::teach_relation(&subject, IDEA_RELATION_PREDICATE, &object, "entity").await?;',
        '    graph_backend.add_edge(&subject, &object, "similar_to").await?;',
      ),
      rule: 'C8',
    },
    {
      name: 'M-C9 提议轮文本不带 proposal id ⇒ M3 永远配不上且零报错',
      key: 'scoutSrc',
      text: good.scoutSrc.replace(
        '    format!("💡【想法提议 · {}】\\n「{}」\\n可行性 {}/100", p.id, p.idea_text, p.score)',
        '    format!("💡【想法提议】我认为值得做：{}", p.idea_text)',
      ),
      rule: 'C9',
    },
    {
      name: 'M-C10 清单删掉 idea_confirm 行 ⇒ 「做吧」永远出不了 chat 臂',
      key: 'intentSrc',
      text: good.intentSrc
        .replace('    "  \\"idea_confirm\\" —— 用户在回应一条想法提议。字段：confirmed(bool)，proposal_id(知道就填：从上下文认提议号；不知道就留空，端脑会自己取)。\\n",\n', '')
        .replace(
          [
            '        "idea_confirm" => Ok(Intent::IdeaConfirm(IdeaConfirmation {',
            '            proposal_id: text_of("proposal_id").unwrap_or_default(),',
            '            confirmed: v.get("confirmed").and_then(|x| x.as_bool()).unwrap_or(true),',
            '        })),',
          ].join(NL) + NL,
          '',
        ),
      rule: 'C10',
    },
    {
      name: 'M-C11 配对把「≥2 列候选」改成静默取第一个 ⇒ 猜就是替用户做主',
      key: 'scoutSrc',
      text: good.scoutSrc.replace(
        [
          '    match candidates.len() {',
          '        0 => Err("no pending idea proposal to pair with".to_string()),',
          '        1 => Ok(candidates[0]),',
          '        n => Err(format!("{n} pending proposals: name one of: {}", ids.join(", "))),',
          '    }',
        ].join(NL),
        '    return Ok(candidates.first()?);',
      ),
      rule: 'C11',
    },
    {
      name: 'M-C12 consumed 支不再改账 ⇒ 同一枚「做吧」能答两次',
      key: 'lobesSrc',
      text: good.lobesSrc.replace(
        '                crate::lobes::idea_scout::update_proposal_status(&proposal_id, "consumed")\n',
        '',
      ),
      rule: 'C12',
    },
    {
      name: 'M-C13 主任务丢掉 idea 溯源 tag ⇒ 任务无法反查回想法',
      key: 'lobesSrc',
      text: good.lobesSrc.replace(
        '                        tags: Some(vec![format!("idea:{proposal_id}")]),',
        '                        tags: None,',
      ),
      rule: 'C13',
    },
    {
      name: 'M-C14 E2E 拆掉「再答被拒」断言（doc 散文仍写着 consumed once）⇒ 链没有行为级见证',
      key: 'e2eSrc',
      text: good.e2eSrc.replace(
        '    assert!(body.contains("consumed once"), "the refusal must name the rule");',
        '    let _ = body;', // 断言拆了，散文还在 ⇒ 不剥注释的尺子会被顶缸
      ),
      rule: 'C14',
    },
    {
      name: 'M-C15 prompt 契约摘掉 steps 那一格 ⇒ 计划停在散文，步骤进不了账',
      key: 'scoutSrc',
      text: good.scoutSrc.replace(', \\"steps\\": [把想法落成行动的具体步骤：2到4条祈使句，按先后顺序；想不出就空数组]', ''),
      rule: 'C15',
    },
    {
      name: 'M-C16 去重不再读本体 ⇒ 同一对想法会被写两遍（去重是虚构的）',
      key: 'scoutSrc',
      text: good.scoutSrc.replace(
        '    let triples = crate::hippo_store::list_ontology_triples().await.map_err(|e| e.to_string())?;',
        '    let triples: Vec<serde_json::Value> = Vec::new();',
      ),
      rule: 'C16',
    },
    {
      name: 'M-C17 tick 不再排序 ⇒ 提议顺序＝模型数组的顺手顺序（「排优先级」没实现）',
      key: 'scoutSrc',
      text: good.scoutSrc.replace(
        '        rank_by_feasibility(&mut evaluations);',
        '        // MUTATION: 排序摘掉',
      ),
      rule: 'C17',
    },
  ];

  const cleanFindings = evaluate({ ...good });
  if (cleanFindings.length > 0) {
    console.log('  ❌ 干净夹具不该红：');
    for (const f of cleanFindings) console.log('     [' + f.rule + '] ' + f.detail);
    process.exit(1);
  }
  console.log('  ✅ 干净夹具全绿');

  let failed = 0;
  const total = mutations.length;
  for (const m of mutations) {
    const sources = { ...good, [m.key]: m.text };
    const findings = evaluate(sources);
    const rules = new Set(findings.map((f) => f.rule));
    const only = rules.size === 1 && rules.has(m.rule);
    if (!only) {
      failed++;
      console.log('  ❌ ' + m.name + '：期望恰好 ' + m.rule + ' 一条红，实得 [' + [...rules].join(', ') + ']');
      for (const f of findings) console.log('     [' + f.rule + '] ' + f.detail);
    } else {
      console.log('  ✅ ' + m.name + ' ⇒ 恰好 ' + m.rule + ' 一条红');
    }
  }
  console.log('判据自检：' + (total - failed) + '/' + total);
  if (failed > 0) {
    console.error('❌ 自检失败：' + failed + ' 条');
    process.exit(1);
  }
  console.log('✅ 自检通过');
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) {
    selfTest();
    return;
  }
  const { sources, missing, presentFiles } = readSources();
  if (missing.length > 0) {
    console.error('❌ 判不了：判据源没读全 ⇒ ⇒ 缺失：');
    for (const m of missing) console.error('   - ' + m);
    console.error('（这不是「没问题」，是「没判」）');
    process.exit(2);
  }
  const findings = evaluate({ ...sources, presentFiles });
  if (findings.length > 0) {
    console.error('❌ 「闪念胶囊」闸红：' + findings.length + ' 条');
    for (const f of findings) {
      console.error('  [' + f.rule + '] ' + f.file);
      console.error('      ' + f.detail);
    }
    process.exit(1);
  }
  console.log('✅ 「闪念胶囊」闸绿：' + RULE_COUNT + '/' + RULE_COUNT + ' 条判据');
}

main();
