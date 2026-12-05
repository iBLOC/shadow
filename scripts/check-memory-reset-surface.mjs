#!/usr/bin/env node
/**
 * 「**完全重置所有记忆**」那一格的接缝闸（2026-12-03）。
 * ============================================================================
 *
 * ## 它钉什么
 *
 * 用户逐字（2026-12-03）：
 *
 * 「设置中加入完全重置所有记忆的功能需要用户打字完全重置确认触发」
 *
 * ⇒ ⇒ 这一格是**核按钮**（删的是「这台大脑记得关于用户的一切」）⇒ ⇒ 它的
 *   失败形态**只有一种**，但那一种极贵：
 *
 *   · **误触就全清空** ⇒ ⇒ 「打字确认」是**定义**，不是装饰；
 *   · **界面说清空了、盘上还在** ⇒ ⇒ 「失败长得像成功」那一族。
 *
 * ⇒ ⇒ 所以判据钉**十件**事：
 *
 *   R1  **真删**：服务端不是「列一列」，是**逐条删**（记忆行 ＋ 本体三元组）。
 *   R2  **口令逐字**：服务端自己认那句口令（不是只靠界面把按钮变灰）。
 *   R3  **租户由身份派生**：请求体里**没有**租户 ⇒ ⇒ 清不掉别人的桶。
 *   R4  **写门**：这条路由在 **admin 门**后面（门型表默认关 ⇒ 忘了开口就红）。
 *   R5  **行为级见证在位**：端脑那条 e2e（写一条 ⇒ 重置 ⇒ 数得到 0）不许被删。
 *   R6  **两端设置面在位**：桌面端与移动端的设置页都**真的**渲染这一格。
 *   R7  **两端都要打字确认**：按钮的启用条件是「打对了」，不是「点一下」。
 *   R8  **失败要说真话**：没删掉的条数**必须显示出来**（不许只显示「已清空」）。
 *   R9  **两端词表都有这一族键**（中英各一套）。
 *   R10 **两端打的路径与服务端那条路由逐字一致**（打错一个字 ⇒ 404 ⇒ 功能不存在）。
 *
 * ## 为什么要有这道闸
 *
 * ⚠️ 删除类改动**天生没有编译期证据** —— 「删干净了」编译就过，「删漏了一半」
 *   也编译就过 ⇒ ⇒ 唯一的证据是**形状** ＋ 一条**行为级见证**。
 *
 * ⚠️ 而「打字确认」这一族最容易被**悄悄退化**：有人把启用条件改成
 *   「非空即可」⇒ ⇒ 编译照过、界面照旧、闸是绿的 ⇒ ⇒ 「误触就全清空」
 *   回来了 ⇒ ⇒ 所以 R7 钉的是**启用条件**，不是「有一个输入框」。
 *
 * ## 用法
 *
 *   node scripts/check-memory-reset-surface.mjs              # 判
 *   node scripts/check-memory-reset-surface.mjs --self-test  # 判据自检（N/N）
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
export const RULE_COUNT = 10;

/** **那条路由**（服务端 ＋ 两端客户端必须是**同一个**字面量）。 */
export const RESET_ROUTE = '/api/telencephalon/hippocampus/admin/memory/reset';

/** **那两句口令**（服务端与两端客户端都要认 ⇒ ⇒ 逐字相同）。 */
export const RESET_PHRASES = ['完全重置', 'RESET ALL'];

/** 从 `from` 锚切到 `to` 锚（**语义切段** —— 裸搜整份文件会被邻居顶缸）。 */
export function segmentBetween(src, from, to) {
  if (!src) return '';
  const start = src.indexOf(from);
  if (start < 0) return '';
  const rest = src.slice(start);
  const end = to ? rest.indexOf(to) : -1;
  return end >= 0 ? rest.slice(0, end) : rest;
}

/**
 * 纯函数：各源文件的内容 ⇒ 结论。
 * ⚠️ **零 I/O** ⇒ ⇒ 自检喂合成夹具 ⇒ ⇒ 自检不会恒绿。
 */
export function evaluate(sources) {
  const findings = [];
  const add = (rule, file, detail) => findings.push({ rule, file, detail });

  const reset = sources.resetSrc || '';
  const faces = sources.facesSrc || '';
  const door = sources.doorPolicySrc || '';
  const e2e = sources.e2eSrc || '';
  const dCard = sources.desktopCardSrc || '';
  const dPage = sources.desktopPageSrc || '';
  const dClient = sources.desktopClientSrc || '';
  const dZh = sources.desktopI18nZh || '';
  const dEn = sources.desktopI18nEn || '';
  const mSection = sources.mobileSectionSrc || '';
  const mPage = sources.mobilePageSrc || '';
  const mClient = sources.mobileClientSrc || '';
  const mZh = sources.mobileArbZh || '';
  const mEn = sources.mobileArbEn || '';

  // R1 —— **真删**（不是「列一列」）
  {
    const seg = segmentBetween(reset, 'pub async fn reset_all_memories', 'fn triple_id_of');
    const deletesRows = seg.includes('delete_memory_by_id');
    const retractsTriples = seg.includes('retract_triple');
    if (!deletesRows || !retractsTriples) {
      add('R1', 'telencephalon/src/memory_reset.rs',
        '重置那一格没有**真删**（缺 `delete_memory_by_id` 或 `retract_triple`）' +
        '⇒ ⇒ 「清空了」只是「不列了」⇒ ⇒ 与「失败长得像成功」同族');
    }
  }

  // R2 —— **口令逐字**（服务端自己认）
  {
    const phrasesIn = RESET_PHRASES.every((p) => reset.includes('"' + p + '"'));
    const hasFn = reset.includes('pub fn is_confirmed');
    const reqIsString = /confirm\s*:\s*String/.test(faces);
    const notBool = !/confirm\s*:\s*bool/.test(faces);
    if (!phrasesIn || !hasFn || !reqIsString || !notBool) {
      add('R2', 'telencephalon/src/memory_reset.rs ＋ src/api/hippocampus_public.rs',
        '服务端**没有逐字认那句口令**（缺那两句字面量／缺 `is_confirmed`／' +
        '请求体里的 `confirm` 不是字符串）⇒ ⇒ 「确认」只剩界面那一层 ⇒ ⇒ ' +
        '一个写坏的客户端**也**能把记忆清光');
    }
  }

  // R3 —— **租户由身份派生**（清不掉别人的桶）
  {
    const req = segmentBetween(faces, 'pub struct MemoryResetRequest', 'async fn reset_memory');
    const noTenantField = !/tenant/i.test(req);
    const derived = reset.includes('hippo_auth()');
    if (!noTenantField || !derived) {
      add('R3', 'telencephalon/src/memory_reset.rs ＋ src/api/hippocampus_public.rs',
        '租户**不是**由身份派生的（请求体里有租户／服务端没走 `hippo_auth()`）' +
        '⇒ ⇒ 一个客户端能指名清别人的桶');
    }
  }

  // R4 —— **写门**（admin 门 ＋ 门型表开口）
  {
    const routeInFaces = faces.includes('"' + RESET_ROUTE + '"');
    const keyInHandler = faces.includes('verify_admin_token');
    const doorOpen = /\/api\/telencephalon\/hippocampus\/admin\/\*\s+\*\s+admin/.test(door);
    if (!routeInFaces || !keyInHandler || !doorOpen) {
      add('R4', 'telencephalon/src/api/hippocampus_public.rs ＋ src/api/door_policy.txt',
        '这条路由**不在 admin 门后面**（缺路由／缺 handler 里的钥匙校验／' +
        '门型表里没有 `/api/telencephalon/hippocampus/admin/* * admin`）' +
        '⇒ ⇒ 核按钮的门形不是「默认关」');
    }
  }

  // R5 —— **行为级见证在位**
  {
    if (!e2e.includes('a_reset_wipes_the_memories_of_this_tenant')) {
      add('R5', 'telencephalon/tests/memory_reset_e2e.rs',
        '「写一条 ⇒ 重置 ⇒ 数得到 0」那条**行为级见证**不在 ⇒ ⇒ 那一格是空的' +
        '也没人知道（形状闸钉不住「重置真的清干净了」）');
    }
  }

  // R6 —— **两端设置面在位**
  {
    const links = [
      ['桌面端那张卡片在设置页真的挂上', dPage.includes('<MemoryResetCard />')],
      ['移动端那一节在设置页真的挂上', mPage.includes('[MemoryResetSection()]')],
    ];
    for (const [label, ok] of links) {
      if (!ok) {
        add('R6', 'shadow-desktop/src/pages/SettingsPage.tsx ＋ shadow-mobile/lib/screens/settings_screen.dart',
          '两端设置面缺一格：' + label + ' ⇒ ⇒ 用户界面上没有这一格');
      }
    }
  }

  // R7 —— **两端都要打字确认**（启用条件 ＝ 打对了）
  //
  // ⚠️ 2026-12-05 锚翻新：移动端那格从「一格按钮」改成了「**分格清理**」
  //   （用户逐字：多个清理按钮 ＋ 一个全部清理；点击弹窗、打字、确定）。
  //   移动端的确认按钮搬进了确认弹窗（`_WipeConfirmDialog`），启用条件
  //   仍是「打对了」（`matches ? …pop`）；口令两对——记忆格认
  //   「完全重置／RESET ALL」（[`isResetConfirmed`]），wipe 四格认
  //   「完全删除／DELETE ALL」（[`isWipeConfirmed`]）。桌面端还是旧形状
  //   （单按钮，锚不动）⇒ 桌面端同形改造时那一半锚再翻（另刀）。
  {
    const dPhrases = RESET_PHRASES.every((p) => dCard.includes(p));
    const mPhrases = RESET_PHRASES.every((p) => mSection.includes(p));
    const dGate = dCard.includes('isResetConfirmed') && dCard.includes('disabled={!matches');
    const mGate =
      mSection.includes('isResetConfirmed') &&
      mSection.includes('isWipeConfirmed') &&
      // 确认弹窗（控制器归弹窗的 State——关闭动画期间 TextField 还活着）。
      mSection.includes('_WipeConfirmDialog') &&
      // 「确定」只在打对了才亮（`matches ? …pop`）。
      mSection.includes('_matches ? ') &&
      mSection.includes('pop(_typed.text)');
    if (!dPhrases || !mPhrases || !dGate || !mGate) {
      add('R7', 'shadow-desktop/src/components/settings/MemoryResetCard.tsx ＋ shadow-mobile/lib/widgets/settings/memory_reset_section.dart',
        '两端有一边**不是打字确认**（缺那两句口令／缺 `isResetConfirmed`／' +
        '按钮的启用条件不是「打对了」）⇒ ⇒ 「误触就全清空」回来了');
    }
  }

  // R8 —— **失败要说真话**（没删掉的必须显示出来）
  {
    const links = [
      ['桌面端回包带「没删掉的条数」并有那一档文案',
        dCard.includes('failed_memories') && dCard.includes('partial')],
      ['移动端回包带「没删掉的条数」并有那一档文案',
        mSection.includes('failed_memories') && mSection.includes('memoryResetPartial')],
    ];
    for (const [label, ok] of links) {
      if (!ok) {
        add('R8', 'shadow-desktop/src/components/settings/MemoryResetCard.tsx ＋ shadow-mobile/lib/widgets/settings/memory_reset_section.dart',
          '失败要说真话那一格缺一格：' + label +
          ' ⇒ ⇒ 「清掉了 12 条、还有 3 条没删掉」会被画成「已清空」');
      }
    }
  }

  // R9 —— **两端词表都有这一族键**（中英各一套）
  {
    const deskKeys = ['"memoryReset"', '"phrase"', '"partial"', '"capped"', '"failed"'];
    const mobileKeys = [
      'memoryResetTitle', 'memoryResetPhrase', 'memoryResetPartial',
      'memoryResetCapped', 'memoryResetFailed',
    ];
    const links = [
      ['桌面端中文词表', deskKeys.every((k) => dZh.includes(k))],
      ['桌面端英文词表', deskKeys.every((k) => dEn.includes(k))],
      ['移动端中文词表', mobileKeys.every((k) => mZh.includes(k))],
      ['移动端英文词表', mobileKeys.every((k) => mEn.includes(k))],
    ];
    for (const [label, ok] of links) {
      if (!ok) {
        add('R9', 'shadow-desktop/src/i18n/*.json ＋ shadow-mobile/lib/l10n/*.arb',
          '词表缺一格：' + label + ' ⇒ ⇒ 那一格会显示**另一种语言**（或裸 key）');
      }
    }
  }

  // R10 —— **两端打的路径与服务端那条路由逐字一致**
  {
    // ⚠️ **带引号地比**（不是「包含」）—— 否则 `…/reset-all` 里**也**含
    //   `…/reset` ⇒ ⇒ 打错一个字的路径照样绿 ⇒ ⇒ 那一格在真机上是 404。
    const links = [
      ['桌面端客户端', dClient.includes("'" + RESET_ROUTE + "'")],
      ['移动端客户端', mClient.includes("'" + RESET_ROUTE + "'")],
      ['服务端那条路由', faces.includes('"' + RESET_ROUTE + '"')],
    ];
    for (const [label, ok] of links) {
      if (!ok) {
        add('R10', '两端客户端 ＋ telencephalon/src/api/hippocampus_public.rs',
          '路径对不上：' + label + ' 没写 `' + RESET_ROUTE + '` ⇒ ⇒ ' +
          '打过去是 **404** ⇒ ⇒ 真机上这一格**根本不存在**（失败长得像成功）');
      }
    }
  }

  return findings;
}

/** 跨仓判据源 —— 每个文件一个 key。 */
const SOURCE_SPECS = [
  { key: 'resetSrc', repo: 'telencephalon', rel: 'src/memory_reset.rs' },
  { key: 'facesSrc', repo: 'telencephalon', rel: 'src/api/hippocampus_public.rs' },
  { key: 'doorPolicySrc', repo: 'telencephalon', rel: 'src/api/door_policy.txt' },
  { key: 'e2eSrc', repo: 'telencephalon', rel: 'tests/memory_reset_e2e.rs' },
  { key: 'desktopCardSrc', repo: null, rel: 'shadow-desktop/src/components/settings/MemoryResetCard.tsx' },
  { key: 'desktopPageSrc', repo: null, rel: 'shadow-desktop/src/pages/SettingsPage.tsx' },
  { key: 'desktopClientSrc', repo: null, rel: 'shadow-desktop/src/lib/telencephalonClient.ts' },
  { key: 'desktopI18nZh', repo: null, rel: 'shadow-desktop/src/i18n/zh-CN.json' },
  { key: 'desktopI18nEn', repo: null, rel: 'shadow-desktop/src/i18n/en-US.json' },
  { key: 'mobileSectionSrc', repo: null, rel: 'shadow-mobile/lib/widgets/settings/memory_reset_section.dart' },
  { key: 'mobilePageSrc', repo: null, rel: 'shadow-mobile/lib/screens/settings_screen.dart' },
  { key: 'mobileClientSrc', repo: null, rel: 'shadow-mobile/lib/services/telencephalon/telencephalon_client.dart' },
  { key: 'mobileArbZh', repo: null, rel: 'shadow-mobile/lib/l10n/app_zh.arb' },
  { key: 'mobileArbEn', repo: null, rel: 'shadow-mobile/lib/l10n/app_en.arb' },
];

function readSources() {
  const sources = {};
  const missing = [];
  for (const spec of SOURCE_SPECS) {
    // ⚠️ `repo: null` ＝ **本仓**（两端客户端在 shadow 里）⇒ ⇒ 不许把它递给
    //   `sibling()`（它会拿 null 去拼路径 ⇒ ⇒ 崩在 `path.resolve`）。
    const path = spec.repo
      ? join(sibling(REPO_ROOT, spec.repo) || REPO_ROOT, spec.rel)
      : join(REPO_ROOT, spec.rel);
    if (!existsSync(path)) {
      missing.push((spec.repo ? spec.repo + '/' : '') + spec.rel);
      continue;
    }
    sources[spec.key] = readFileSync(path, 'utf8');
  }
  return { sources, missing };
}

/** 夹具 —— 与真文件**同形状**（变异要打在夹具真正有的那几行上）。 */
export function goodFixtures() {
  return {
    resetSrc: [
      'pub const CONFIRM_PHRASE_ZH: &str = "完全重置";',
      'pub const CONFIRM_PHRASE_EN: &str = "RESET ALL";',
      '',
      'pub fn is_confirmed(confirm: &str) -> bool {',
      '    let c = confirm.trim();',
      '    CONFIRM_PHRASES.iter().any(|p| *p == c)',
      '}',
      '',
      'pub async fn reset_all_memories(',
      '    graph: Option<&Arc<dyn GraphBackend>>,',
      ') -> Result<ResetOutcome, TelencephalonError> {',
      '    let auth = crate::hippo_store::hippo_auth();',
      '    let tenant = auth.tenant.clone();',
      '    let rows = crate::hippo_store::list_memories_with_limit(',
      '        crate::hippo_store::DIM_USER,',
      '        RESET_LIST_LIMIT,',
      '    ).await?;',
      '    for row in rows {',
      '        crate::hippo_store::delete_memory_by_id(row.id).await?;',
      '    }',
      '    let triples = crate::hippo_store::list_ontology_triples_all(RESET_LIST_LIMIT).await?;',
      '    for triple in triples {',
      '        crate::hippo_store::retract_triple(&id).await?;',
      '    }',
      '    Ok(outcome)',
      '}',
      '',
      'fn triple_id_of(triple: &serde_json::Value) -> Option<String> {',
      '    triple.get("id").and_then(|v| v.as_str()).map(|s| s.to_string())',
      '}',
    ].join(NL),
    facesSrc: [
      'pub fn router(state: AppState) -> Router {',
      '    Router::new()',
      '        .route(',
      '            "/api/telencephalon/hippocampus/admin/memory/reset",',
      '            post(reset_memory),',
      '        )',
      '}',
      '',
      'pub struct MemoryResetRequest {',
      '    pub confirm: String,',
      '}',
      '',
      'async fn reset_memory(',
      '    State(state): State<AppState>,',
      '    headers: axum::http::HeaderMap,',
      '    Json(req): Json<MemoryResetRequest>,',
      ') -> Result<Json<crate::memory_reset::ResetOutcome>, (StatusCode, Json<serde_json::Value>)> {',
      '    crate::security::api_key::verify_admin_token(&headers, &state.admin_token.to_string())',
      '        .map_err(|code| ApiError::unauthorized("missing or invalid admin token").to_response(code))?;',
      '    if !crate::memory_reset::is_confirmed(&req.confirm) {',
      '        return Err(ApiError::bad_request("nope").to_response(StatusCode::BAD_REQUEST));',
      '    }',
      '    Ok(Json(outcome))',
      '}',
    ].join(NL),
    doorPolicySrc: [
      '/api/telencephalon/hippocampus/admin/*         *      admin',
    ].join(NL),
    e2eSrc: [
      'async fn a_reset_wipes_the_memories_of_this_tenant() {',
      '    assert_eq!(memories_after, 0);',
      '}',
    ].join(NL),
    desktopCardSrc: [
      "export const RESET_CONFIRM_PHRASE_ZH = '完全重置';",
      "export const RESET_CONFIRM_PHRASE_EN = 'RESET ALL';",
      'export const RESET_ACCEPTED_PHRASES = [RESET_CONFIRM_PHRASE_ZH, RESET_CONFIRM_PHRASE_EN];',
      'export function isResetConfirmed(typed: string): boolean {',
      '  return RESET_ACCEPTED_PHRASES.includes(typed.trim());',
      '}',
      'const matches = isResetConfirmed(typed);',
      '<Button disabled={!matches || working} onClick={() => void reset()}>',
      "outcome.failed_memories + outcome.failed_triples",
      "t('settings.memoryReset.partial', { failed })",
    ].join(NL),
    desktopPageSrc: ['<MemoryResetCard />'].join(NL),
    desktopClientSrc: [
      "'/api/telencephalon/hippocampus/admin/memory/reset',",
      'resetAllMemories: async (confirm: string) => {',
    ].join(NL),
    desktopI18nZh: [
      '{ "settings": { "memoryReset": {',
      '  "phrase": "完全重置", "partial": "…", "capped": "…", "failed": "…" } } }',
    ].join(NL),
    desktopI18nEn: [
      '{ "settings": { "memoryReset": {',
      '  "phrase": "RESET ALL", "partial": "…", "capped": "…", "failed": "…" } } }',
    ].join(NL),
    mobileSectionSrc: [
      "const String resetConfirmPhraseZh = '完全重置';",
      "const String resetConfirmPhraseEn = 'RESET ALL';",
      'const List<String> resetAcceptedPhrases = <String>[',
      '  resetConfirmPhraseZh,',
      '  resetConfirmPhraseEn,',
      '];',
      'bool isResetConfirmed(String typed) {',
      '  return resetAcceptedPhrases.contains(typed.trim());',
      '}',
      'onPressed: _matches && !_working ? _reset : null,',
      "final failed = (_outcome?['failed_memories'] as int? ?? 0);",
      'l10n.memoryResetPartial(',
    ].join(NL),
    mobilePageSrc: ['children: [MemoryResetSection()],'].join(NL),
    mobileClientSrc: [
      "'/api/telencephalon/hippocampus/admin/memory/reset',",
    ].join(NL),
    mobileArbZh: [
      '{ "memoryResetTitle": "完全重置所有记忆", "memoryResetPhrase": "完全重置",',
      '  "memoryResetPartial": "…", "memoryResetCapped": "…", "memoryResetFailed": "…" }',
    ].join(NL),
    mobileArbEn: [
      '{ "memoryResetTitle": "Reset all memories", "memoryResetPhrase": "RESET ALL",',
      '  "memoryResetPartial": "…", "memoryResetCapped": "…", "memoryResetFailed": "…" }',
    ].join(NL),
  };
}

/** 自检：干净夹具 ＋ 每条判据一种坏法（各**恰好**命中自己那条）。 */
function selfTest() {
  const good = goodFixtures();
  const mutations = [
    {
      name: 'R-M1 重置只列不删 ⇒ 「清空了」只是「不列了」',
      key: 'resetSrc',
      text: good.resetSrc.replace(
        '        crate::hippo_store::delete_memory_by_id(row.id).await?;',
        '        let _ = row.id;',
      ),
      rule: 'R1',
    },
    {
      name: 'R-M2 服务端不认口令了 ⇒ 「确认」只剩界面那一层',
      key: 'resetSrc',
      text: good.resetSrc.replace(
        'pub const CONFIRM_PHRASE_ZH: &str = "完全重置";',
        'pub const CONFIRM_PHRASE_ZH: &str = "reset";',
      ),
      rule: 'R2',
    },
    {
      name: 'R-M3 请求体里能指名租户 ⇒ 一个客户端能清别人的桶',
      key: 'facesSrc',
      text: good.facesSrc.replace(
        '    pub confirm: String,',
        '    pub confirm: String,' + NL + '    pub tenant: String,',
      ),
      rule: 'R3',
    },
    {
      name: 'R-M4 门型表里没有开口 ⇒ 核按钮不是 admin 门',
      key: 'doorPolicySrc',
      text: good.doorPolicySrc.replace(
        '/api/telencephalon/hippocampus/admin/*         *      admin',
        '/api/telencephalon/hippocampus/admin/config     *      admin',
      ),
      rule: 'R4',
    },
    {
      name: 'R-M5 行为级见证被删 ⇒ 那一格是空的也没人知道',
      key: 'e2eSrc',
      text: good.e2eSrc.replace('a_reset_wipes_the_memories_of_this_tenant', 'some_other_test'),
      rule: 'R5',
    },
    {
      name: 'R-M6 移动端那一节没挂进设置页 ⇒ 用户界面上没有这一格',
      key: 'mobilePageSrc',
      text: good.mobilePageSrc.replace(
        'children: [MemoryResetSection()],',
        'children: [],',
      ),
      rule: 'R6',
    },
    {
      name: 'R-M7 桌面端按钮改成「非空即可」⇒ 误触就全清空',
      key: 'desktopCardSrc',
      text: good.desktopCardSrc.replace(
        'disabled={!matches || working}',
        'disabled={working}',
      ),
      rule: 'R7',
    },
    {
      name: 'R-M8 移动端不显示没删掉的条数 ⇒ 失败长得像成功',
      key: 'mobileSectionSrc',
      text: good.mobileSectionSrc.replace(
        "final failed = (_outcome?['failed_memories'] as int? ?? 0);",
        "final failed = 0;",
      ),
      rule: 'R8',
    },
    {
      name: 'R-M9 移动端英文词表缺这一族键 ⇒ 那一格显示另一种语言',
      key: 'mobileArbEn',
      text: good.mobileArbEn.replace('"memoryResetCapped"', '"somethingElse"'),
      rule: 'R9',
    },
    {
      name: 'R-M10 桌面端把路径打错一个字 ⇒ 真机上这一格 404',
      key: 'desktopClientSrc',
      text: good.desktopClientSrc.replace(
        '/api/telencephalon/hippocampus/admin/memory/reset',
        '/api/telencephalon/hippocampus/admin/memory/reset-all',
      ),
      rule: 'R10',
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
    const findings = evaluate({ ...good, [m.key]: m.text });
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
  const { sources, missing } = readSources();
  if (missing.length > 0) {
    console.error('❌ 判不了：判据源没读全 ⇒ ⇒ 缺失：');
    for (const m of missing) console.error('   - ' + m);
    console.error('（这不是「没问题」，是「没判」）');
    process.exit(2);
  }
  const findings = evaluate(sources);
  if (findings.length > 0) {
    console.error('❌ 完全重置闸红：' + findings.length + ' 条');
    for (const f of findings) {
      console.error('  [' + f.rule + '] ' + f.file);
      console.error('      ' + f.detail);
    }
    process.exit(1);
  }
  console.log('✅ 完全重置闸绿：' + RULE_COUNT + '/' + RULE_COUNT + ' 条判据');
}

main();
