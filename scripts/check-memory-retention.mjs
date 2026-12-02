#!/usr/bin/env node
/**
 * 遗忘窗口闸 —— 「用户配置多久遗忘」能不能真的生效
 * ============================================================================
 *
 * ## 它钉什么
 *
 * 2026-12-02 用户裁定（逐字）：「老数据可删是现在**开发机**上的数据都不重要，
 * 真实用户使用遗忘机制**需要支持用户配置多久遗忘**」⇒ ⇒ 「遗忘」在真实用户
 * 那里是一个**可配置**的产品能力，不是「不兼容老数据」的工程问题。
 *
 * 这一族缺陷长这样：**界面说「忘了」、盘上还在**，或者**配置写了却不生效**
 * —— 都是「失败长得像成功」那一族。
 *
 *   M1 **设置契约**：保留期是一格**配置**（配置中心 `memory` / `retention_days`）
 *      ⇒ ⇒ 两端客户端**已经有的**那张面就能写 ⇒ ⇒ 用户自己就能配。
 *   M2 **窗��解析是 fail-safe**：0／负数／非法值 ⇒ ⇒ **永不过期**
 *      （一个写坏的值**不许**把用户的记忆全忘掉）。
 *   M3 **召回面过滤**：过了保留期的命中**不再被想起**（记忆层与显式查询同一条路）。
 *   M4 **列表面过滤**：记忆中心的列表**不许**露出已忘的东西。
 *   M5 **真删**：「忘了」不是「不召回但还躺在盘上」⇒ ⇒ 超期的行**从存储里删掉**；
 *      而清扫任务**在 boot 当场接线**（learner daemon 的教训：写了没 spawn ＝
 *      生产零影响）。
 *   M6 **行为级见证在位**：端脑那两条判据（过窗口的不再被想起／没有时间戳的
 *      仍然被想起）不许被删。
 *
 * ## 用法
 *
 *   node scripts/check-memory-retention.mjs              # 判
 *   node scripts/check-memory-retention.mjs --self-test  # 判据自检（N/N）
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
export const RULE_COUNT = 8;

function hits(src, needle) {
  if (!needle || !src) return 0;
  return src.split(needle).length - 1;
}

/** 从 `from` 锚切到 `to` 锚（**语义切段**——裸搜整份文件会被邻居顶缸）。 */
export function segmentBetween(src, from, to) {
  if (!src) return '';
  const start = src.indexOf(from);
  if (start < 0) return '';
  const rest = src.slice(start);
  const end = to ? rest.indexOf(to) : -1;
  return end >= 0 ? rest.slice(0, end) : rest;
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
 * 纯函数：各源文件的内容 ⇒ 结论。
 * ⚠️ **零 I/O** ⇒ ⇒ 自检喂合成夹具 ⇒ ⇒ 自检不会恒绿。
 */
export function evaluate(sources) {
  const findings = [];
  const add = (rule, file, detail) => findings.push({ rule, file, detail });

  const policy = sources.policySrc || '';
  const lobes = sources.lobesSrc || '';
  const faces = sources.facesSrc || '';
  const boot = sources.bootSrc || '';
  const store = sources.storeSrc || '';

  // M1 —— 设置契约：配置中心那一段／那一格成对出现
  {
    const section = policy.includes('pub const RETENTION_SECTION: &str = "memory";');
    const key = policy.includes('pub const RETENTION_KEY: &str = "retention_days";');
    if (!section || !key) {
      add('M1', 'telencephalon/src/memory_policy.rs',
        '保留期的配置契约不在（段 `memory` / 键 `retention_days`）⇒ ⇒ 用户没有一格' +
        '可以配置「多久遗忘」⇒ ⇒ 这一族能力等于没有');
    }
  }

  // M2 —— 窗��解析是 fail-safe（0／负数 ⇒ 永不过期）
  {
    const parse = segmentBetween(policy, 'pub fn parse_retention_days', 'pub async fn retention_days');
    if (!parse.includes('if days <= 0') || !parse.includes('return None')) {
      add('M2', 'telencephalon/src/memory_policy.rs',
        '保留期解析不是 fail-safe（0／负数必须回落「永不过期」）⇒ ⇒ 一个写坏的' +
        '配置值可能把用户的记忆**全忘掉**⇒ ⇒ 宁可不过期');
    }
    const read = segmentBetween(policy, 'pub async fn retention_days', 'pub fn created_at_of');
    if (!read.includes('Ok(None)') || !read.includes('Err(e)')) {
      add('M2', 'telencephalon/src/memory_policy.rs',
        '读不到配置时没有回落「永不过期」⇒ ⇒ 「因为配置读不到就把记忆忘掉」' +
        '比「暂时没忘」坏得多');
    }
  }

  // M3 —— 召回面过滤
  {
    const recall = segmentBetween(lobes, 'pub(crate) fn extract_recalled_memories_within', '/// 查询智能体列表');
    if (!recall.includes('memory_policy::is_expired')) {
      add('M3', 'telencephalon/src/lobes/mod.rs',
        '召回面没有按遗忘窗口筛 ⇒ ⇒ 过了保留期的记忆**还会被想起**⇒ ⇒ ' +
        '用户配的窗口是一句空话');
    }
    const path = segmentBetween(lobes, 'async fn query_memories_with_auth', '/// 从 `/api/search` 回包里挑出');
    if (!path.includes('retention_days')) {
      add('M3', 'telencephalon/src/lobes/mod.rs',
        '查询路径没有把窗口传下去 ⇒ ⇒ 筛的那一格永远拿不到值');
    }
  }

  // M4 —— 列表面过滤
  {
    const list = segmentBetween(faces, 'async fn preview_recent', 'async fn preview_consolidator');
    if (!list.includes('memory_policy::is_expired')) {
      add('M4', 'telencephalon/src/api/hippocampus_public.rs',
        '记忆中心的列表没有按遗忘窗口筛 ⇒ ⇒ 已忘的东西**还列在界面上**');
    }
  }

  // M5 —— 真删 ＋ boot 接线
  {
    const sweep = segmentBetween(policy, 'pub async fn sweep_expired_memories', 'pub fn spawn_retention_sweep');
    if (!sweep.includes('delete_memory')) {
      add('M5', 'telencephalon/src/memory_policy.rs',
        '清扫没有真的删（只筛不删）⇒ ⇒ 「忘了」只是「不召回」，**数据还在盘上**' +
        '⇒ ⇒ 与「失败长得像成功」同族');
    }
    if (!sweep.includes('IDEA_URI_PREFIX')) {
      add('M5', 'telencephalon/src/memory_policy.rs',
        '清扫没有排除想法行 ⇒ ⇒ 闪念胶囊的想法库会被用户的保留期**顺手删掉**');
    }
    if (!boot.includes('memory_policy::spawn_retention_sweep')) {
      add('M5', 'telencephalon/src/boot.rs',
        '清扫任务**没有接线**（learner daemon 的教训：写了没 spawn ＝ 生产零影响）' +
        '⇒ ⇒ 超期的行永远留在盘上');
    }
  }

  // M6 —— 行为级见证在位
  {
    // ⚠️ 行为级判据住在 lobes/mod.rs 的测试段里 ⇒ ⇒ 同一份文件取两遍
    //   （`judgeSrc` 缺省时回落到 `lobesSrc` ⇒ ⇒ 自检的夹具也能喂）。
    const judge = sources.judgeSrc || sources.lobesSrc || '';
    if (!judge.includes('a_memory_past_the_retention_window_is_not_recalled')) {
      add('M6', 'telencephalon/src/lobes/mod.rs',
        '「过了窗口的那条不再被想起」的**行为级判据**不在 ⇒ ⇒ 那一格是空的' +
        '也没有人知道（形状闸钉不住「窗口真的生效了」）');
    }
    if (!judge.includes('a_row_without_a_timestamp_is_still_recalled')) {
      add('M6', 'telencephalon/src/lobes/mod.rs',
        '「没有时间戳的仍然被想起」的**fail-safe 判据**不在 ⇒ ⇒ 老服务端那一格' +
        '（没 created_at）会悄悄把内容丢掉');
    }
  }

  // 顺带：行上得带着年龄（端脑得能算出一行有多老）
  // ⚠️ **切段 ＋ 钉字段声明**：裸搜 `created_at` 会被**文档散文**喂饱（那个
  //   结构的注释里就写着这四个字）⇒ ⇒ 去掉字段照样绿 ⇒ ⇒ 尺子自己失明。
  {
    const memoryResponse = segmentBetween(store, 'pub(crate) struct MemoryResponse', '/// POST /api/search');
    if (!memoryResponse.includes('created_at:')) {
      add('M1', 'telencephalon/src/hippo_store.rs',
        '记忆行上**没有年龄**（MemoryResponse 没反序列化 created_at）⇒ ⇒ 端脑算不出' +
        '哪一行过期 ⇒ ⇒ 窗口那一格没有依据');
    }
  }

  // M7 —— **两端设置面在位**（用户得能在界面上配这一格，不是只能打 API）
  {
    const desktopCard = sources.desktopCardSrc || '';
    const desktopPage = sources.desktopPageSrc || '';
    const mobileSection = sources.mobileSectionSrc || '';
    const mobilePage = sources.mobilePageSrc || '';
    const words =
      (sources.desktopI18nZh || '') +
      (sources.desktopI18nEn || '') +
      (sources.mobileArbZh || '') +
      (sources.mobileArbEn || '');
    // ⚠️ 两端**各自的**词表（命名约定不同 ⇒ ⇒ 分开判）。
    const deskZh = sources.desktopI18nZh || '';
    const deskEn = sources.desktopI18nEn || '';
    const mobileZh = sources.mobileArbZh || '';
    const mobileEn = sources.mobileArbEn || '';
    void words;

    const links = [
      ['桌面端卡片读那一段（`memory` 段 + `retention_days` 键）',
        desktopCard.includes("const SECTION = 'memory'") &&
        desktopCard.includes("const KEY_RETENTION_DAYS = 'retention_days'")],
      ['桌面端卡片在设置页真的挂上（不是写了没人渲染）',
        desktopPage.includes('<MemoryRetentionCard />')],
      ['移动端那一节读写同一对（段 + 键）',
        mobileSection.includes("_section = 'memory'") &&
        mobileSection.includes("_keyRetentionDays = 'retention_days'")],
      ['移动端那一节在设置页真的挂上',
        mobilePage.includes('[MemoryRetentionSection()]')],
      // ⚠️ **两端的词表命名约定不同**（桌面端是 `settings.memoryRetention.<key>`、
      //   移动端是扁平的 `memoryRetentionXxx`）⇒ ⇒ 判据要按**各自的约定**判，
      //   不能拿一个词元去数两套（那样永远数不够 ⇒ ⇒ 假红）。
      ['两端词表都有这一族键（中英各一套）',
        deskZh.includes('"memoryRetention"') &&
        deskZh.includes('"title"') &&
        deskZh.includes('"save"') &&
        deskZh.includes('"invalid"') &&
        deskEn.includes('"memoryRetention"') &&
        deskEn.includes('"title"') &&
        deskEn.includes('"save"') &&
        deskEn.includes('"invalid"') &&
        mobileZh.includes('memoryRetentionTitle') &&
        mobileZh.includes('memoryRetentionSave') &&
        mobileZh.includes('memoryRetentionInvalid') &&
        mobileEn.includes('memoryRetentionTitle') &&
        mobileEn.includes('memoryRetentionSave') &&
        mobileEn.includes('memoryRetentionInvalid')],
    ];
    for (const [label, ok] of links) {
      if (!ok) {
        add('M7', 'shadow-desktop/src/components/settings/MemoryRetentionCard.tsx ＋ shadow-mobile/lib/widgets/settings/memory_retention_section.dart',
          `两端设置面缺一格 ${label} ⇒ ⇒ 用户只能在 API 上配「多久遗忘」，` +
          '界面上没有那一格 ⇒ ⇒ 产品能力对用户不可见');
      }
    }
  }

  // M8 —— **统计面不许把「数不到」说成「没有」**（2026-12-03）
  {
    const stats = segmentBetween(faces, 'async fn preview_stats', 'async fn preview_recent');
    const links = [
      // ⚠️ `list_memories` 的 `limit` 是 `truncate(limit)` 语义 ⇒ ⇒ 传 `0` ＝
      //   **一行都不返回** ⇒ ⇒ `memory_count` 恒为 0（存了记忆也显示 0）。
      ['统计面给 `list_memories` 的是**显式非零上限**（不是 0）',
        !stats.includes('list_memories(&tenant, None, 0)') &&
        stats.includes('PREVIEW_COUNT_LIMIT')],
      ['到顶了要说（`memory_count_capped`）',
        stats.includes('memory_count_capped')],
      // ⚠️ 与列表／召回面**同一把尺子**：已经忘了的行不许还在计数里。
      ['统计面也按遗忘窗口筛（与列表同理）',
        stats.includes('memory_policy::is_expired')],
    ];
    for (const [label, ok] of links) {
      if (!ok) {
        add('M8', 'telencephalon/src/api/hippocampus_public.rs',
          `统计面缺一格 ${label} ⇒ ⇒ 「记忆数」可能把「数不出来」显示成「没有记忆」` +
          '（空语料与失败同形）');
      }
    }
    // ⚠️ **行为级见证**：写一条记忆 ⇒ ⇒ 统计里**数得到**它。
    const chain = stripComments(sources.e2eSrc || '');
    if (!chain.includes('_stats_memories >= 1')) {
      add('M8', 'telencephalon/tests/hippocampus_read_tenant_e2e.rs',
        'E2E 没有「写一条记忆 ⇒ 统计里数得到」的见证 ⇒ ⇒ 那一格恒 0 也没人知道');
    }
  }

  return findings;
}

/** 跨仓判据源 —— 每个文件一个 key。 */
const SOURCE_SPECS = [
  { key: 'policySrc', repo: 'telencephalon', rel: 'src/memory_policy.rs' },
  { key: 'lobesSrc', repo: 'telencephalon', rel: 'src/lobes/mod.rs' },
  { key: 'facesSrc', repo: 'telencephalon', rel: 'src/api/hippocampus_public.rs' },
  { key: 'bootSrc', repo: 'telencephalon', rel: 'src/boot.rs' },
  { key: 'storeSrc', repo: 'telencephalon', rel: 'src/hippo_store.rs' },
  // 统计面那格的行为级见证（写一条记忆 ⇒ 数得到）
  { key: 'e2eSrc', repo: 'telencephalon', rel: 'tests/hippocampus_read_tenant_e2e.rs' },
  // 两端设置面（M7）
  { key: 'desktopCardSrc', repo: null, rel: 'shadow-desktop/src/components/settings/MemoryRetentionCard.tsx' },
  { key: 'desktopPageSrc', repo: null, rel: 'shadow-desktop/src/pages/SettingsPage.tsx' },
  { key: 'desktopI18nZh', repo: null, rel: 'shadow-desktop/src/i18n/zh-CN.json' },
  { key: 'desktopI18nEn', repo: null, rel: 'shadow-desktop/src/i18n/en-US.json' },
  { key: 'mobileSectionSrc', repo: null, rel: 'shadow-mobile/lib/widgets/settings/memory_retention_section.dart' },
  { key: 'mobilePageSrc', repo: null, rel: 'shadow-mobile/lib/screens/settings_screen.dart' },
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
  // 行为级判据住在 lobes/mod.rs 的测试段里 ⇒ 同一份文件取两遍。
  sources.judgeSrc = sources.lobesSrc || '';
  return { sources, missing };
}

/** 夹具 —— 与真文件**同形状**（变异要打在夹具真正有的那几行上）。 */
export function goodFixtures() {
  return {
    policySrc: [
      'pub const RETENTION_SECTION: &str = "memory";',
      'pub const RETENTION_KEY: &str = "retention_days";',
      '',
      'pub fn parse_retention_days(value: &serde_json::Value) -> Option<i64> {',
      '    let days = value.as_i64()?;',
      '    if days <= 0 {',
      '        return None;',
      '    }',
      '    Some(days)',
      '}',
      '',
      'pub async fn retention_days(state: Option<&AppState>) -> Option<i64> {',
      '    match entry {',
      '        Ok(Some(v)) => parse_retention_days(v),',
      '        Ok(None) => None,',
      '        Err(e) => {',
      '            tracing::warn!(error = %e, "unreadable");',
      '            None',
      '        }',
      '    }',
      '}',
      '',
      'pub fn created_at_of(memory: &serde_json::Value) -> Option<DateTime<Utc>> { todo!() }',
      '',
      'pub async fn sweep_expired_memories(days: Option<i64>, now: DateTime<Utc>) -> (usize, usize) {',
      '    let rows = crate::hippo_store::list_memories(crate::hippo_store::DIM_USER).await?;',
      '    for row in rows {',
      '        if row.uri.starts_with(crate::hippo_store::IDEA_URI_PREFIX) { continue; }',
      '        let _ = crate::hippo_store::delete_memory(&row.uri).await;',
      '    }',
      '    (0, 0)',
      '}',
      '',
      'pub fn spawn_retention_sweep(state: std::sync::Arc<AppState>) { todo!() }',
    ].join(NL),
    lobesSrc: [
      'async fn query_memories_with_auth(',
      '    query: &str,',
      '    retention_days: Option<i64>,',
      ') -> Result<Vec<String>, String> {',
      '    Ok(extract_recalled_memories_within(&v, retention_days, now))',
      '}',
      '',
      'pub(crate) fn extract_recalled_memories_within(',
      '    v: &Value,',
      '    retention_days: Option<i64>,',
      '    now: chrono::DateTime<chrono::Utc>,',
      ') -> Vec<String> {',
      '    if crate::memory_policy::is_expired(created_at, retention_days, now) {',
      '        return None;',
      '    }',
      '    vec![]',
      '}',
      '',
      '/// 查询智能体列表',
      'fn a_memory_past_the_retention_window_is_not_recalled() {}',
      'fn a_row_without_a_timestamp_is_still_recalled() {}',
    ].join(NL),
    e2eSrc: [
      'assert!(_stats_memories >= 1, "preview/stats must count the memory row");',
    ].join(NL),
    facesSrc: [
      'const PREVIEW_COUNT_LIMIT: usize = 10_000;',
      '',
      'async fn preview_stats(',
      '    State(state): State<AppState>,',
      ') -> Result<impl IntoResponse, (StatusCode, Json<serde_json::Value>)> {',
      '    let memory_count = hippo',
      '        .storage',
      '        .list_memories(&tenant, None, PREVIEW_COUNT_LIMIT)',
      '        .await',
      '        .map(|rows| rows.iter().filter(|m| !crate::memory_policy::is_expired(Some(m.created_at), retention_days, now)).count())',
      '        .unwrap_or(0);',
      '    Ok(Json(serde_json::json!({',
      '        "memory_count": memory_count,',
      '        "memory_count_capped": memory_count >= PREVIEW_COUNT_LIMIT,',
      '    })))',
      '}',
      '',
      'async fn preview_recent(',
      'async fn preview_recent(',
      ') -> Result<impl IntoResponse, (StatusCode, Json<serde_json::Value>)> {',
      '    let entries = hippo.storage.list_memories(&tenant, dimension, limit).await?;',
      '    let entries: Vec<_> = entries',
      '        .into_iter()',
      '        .filter(|m| !crate::memory_policy::is_expired(Some(m.created_at), retention_days, now))',
      '        .collect();',
      '    Ok(Json(entries))',
      '}',
      '',
      'async fn preview_consolidator(',
    ].join(NL),
    bootSrc: [
      '    crate::memory_policy::spawn_retention_sweep(std::sync::Arc::new(state.clone()));',
    ].join(NL),
    storeSrc: [
      'pub(crate) struct MemoryResponse {',
      '    pub(crate) created_at: Option<chrono::DateTime<chrono::Utc>>,',
      '}',
    ].join(NL),
    // 两端设置面（M7）
    desktopCardSrc: [
      "const SECTION = 'memory';",
      "const KEY_RETENTION_DAYS = 'retention_days';",
      '',
      'export function MemoryRetentionCard() {',
      '  return null;',
      '}',
    ].join(NL),
    desktopPageSrc: ['<DataSection />', '<MemoryRetentionCard />'].join(NL),
    desktopI18nZh: [
      '{ "settings": { "memoryRetention": {',
      '  "title": "记忆保留", "save": "保存", "invalid": "请填一个正整数（天）" } } }',
    ].join(NL),
    desktopI18nEn: [
      '{ "settings": { "memoryRetention": {',
      '  "title": "Memory retention", "save": "Save", "invalid": "Enter a positive whole number of days" } } }',
    ].join(NL),
    mobileSectionSrc: [
      "const _section = 'memory';",
      "const _keyRetentionDays = 'retention_days';",
      'class MemoryRetentionSection extends ConsumerStatefulWidget {}',
    ].join(NL),
    mobilePageSrc: ['children: [MemoryRetentionSection()],'].join(NL),
    mobileArbZh: [
      '{ "memoryRetentionTitle": "记忆保留", "memoryRetentionSave": "保存", "memoryRetentionInvalid": "请填一个正整数（天）" }',
    ].join(NL),
    mobileArbEn: [
      '{ "memoryRetentionTitle": "Memory retention", "memoryRetentionSave": "Save", "memoryRetentionInvalid": "Enter a positive whole number of days" }',
    ].join(NL),
  };
}

/** 自检：干净夹具 ＋ 每条判据一种坏法（各**恰好**命中自己那条）。 */
function selfTest() {
  const good = goodFixtures();
  const mutations = [
    {
      name: 'M-M1 配置契约那一格被摘掉 ⇒ 用户没有地方配「多久遗忘」',
      key: 'policySrc',
      text: good.policySrc.replace(
        'pub const RETENTION_KEY: &str = "retention_days";',
        'pub const RETENTION_KEY: &str = "forget_after";',
      ),
      rule: 'M1',
    },
    {
      name: 'M-M2 解析不再 fail-safe（0 也会被当成窗口）',
      key: 'policySrc',
      text: good.policySrc.replace(
        '    if days <= 0 {',
        '    if days < 0 {',
      ),
      rule: 'M2',
    },
    {
      name: 'M-M3 召回面不再按窗口筛 ⇒ 过了保留期还会被想起',
      key: 'lobesSrc',
      text: good.lobesSrc.replace(
        '    if crate::memory_policy::is_expired(created_at, retention_days, now) {',
        '    if false {',
      ),
      rule: 'M3',
    },
    {
      name: 'M-M4 列表面不再按窗口筛 ⇒ 已忘的东西还列在界面上',
      key: 'facesSrc',
      text: good.facesSrc.replace(
        '        .filter(|m| !crate::memory_policy::is_expired(Some(m.created_at), retention_days, now))',
        '        .filter(|_m| true)',
      ),
      rule: 'M4',
    },
    {
      name: 'M-M5 清扫只筛不删 ⇒ 「忘了」只是「不召回」',
      key: 'policySrc',
      text: good.policySrc.replace(
        '        let _ = crate::hippo_store::delete_memory(&row.uri).await;',
        '        let _ = row.uri;',
      ),
      rule: 'M5',
    },
    {
      name: 'M-M6 行为级判据被删 ⇒ 那一格是空的也没人知道',
      key: 'lobesSrc',
      text: good.lobesSrc.replace(
        'fn a_memory_past_the_retention_window_is_not_recalled() {}',
        '',
      ),
      rule: 'M6',
    },
    {
      name: 'M-M8 统计面退回 limit=0 ⇒ 记忆数恒 0（「数不到」显示成「没有」）',
      key: 'facesSrc',
      text: good.facesSrc.replace(
        '.list_memories(&tenant, None, PREVIEW_COUNT_LIMIT)',
        '.list_memories(&tenant, None, 0)',
      ),
      rule: 'M8',
    },
    {
      name: 'M-M7 移动端那一节没挂进设置页 ⇒ 用户界面上没有这一格',
      key: 'mobilePageSrc',
      text: good.mobilePageSrc.replace(
        'children: [MemoryRetentionSection()],',
        'children: [],',
      ),
      rule: 'M7',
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
    console.error('❌ 遗忘窗口闸红：' + findings.length + ' 条');
    for (const f of findings) {
      console.error('  [' + f.rule + '] ' + f.file);
      console.error('      ' + f.detail);
    }
    process.exit(1);
  }
  console.log('✅ 遗忘窗口闸绿：' + RULE_COUNT + '/' + RULE_COUNT + ' 条判据');
}

main();
