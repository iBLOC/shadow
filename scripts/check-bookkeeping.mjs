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
 *   K1 **只有一处存储**：写走本体 `teach`、读走本体 `triples`，端脑里没有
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
 *   K8 **入口/词表**：agent-surface、两端路由、两端词表、endpoint map。
 *
 * ## 用法
 *
 *   node scripts/check-bookkeeping.mjs              # 判
 *   node scripts/check-bookkeeping.mjs --self-test  # 判据自检（N/N）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（端脑仓没 checkout ⇒ ≠ 没问题）。
 */

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { sibling } from './lib/sibling-repo.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const RULE_COUNT = 8;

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

/** 工具块里的 description（单行双引号）——两端都按这一份形状抽取。 */
function describedAs(block) {
  const m = block.match(/description:\s*\n?\s*(["'])([\s\S]*?)\1/);
  return m ? m[2].trim() : '';
}

/**
 * 判据源 —— 一条规则只读它要的那几份文件。
 */
export function readSources() {
  const tel = sibling(REPO_ROOT, 'telencephalon');
  const brainFiles = {
    brainBookkeeping: join(tel, 'src', 'bookkeeping', 'mod.rs'),
    brainApi: join(tel, 'src', 'api', 'bookkeeping.rs'),
    brainDoor: join(tel, 'src', 'api', 'door_policy.txt'),
    brainAgentLoop: join(tel, 'src', 'tools', 'agent_loop.rs'),
  };
  const missing = [];
  if (!existsSync(brainFiles.brainBookkeeping)) missing.push(tel);

  const sources = {
    brainBookkeeping: readText(brainFiles.brainBookkeeping),
    brainApi: readText(brainFiles.brainApi),
    brainDoor: readText(brainFiles.brainDoor),
    brainAgentLoop: readText(brainFiles.brainAgentLoop),

    desktopTools: readText(join(REPO_ROOT, 'shadow-desktop', 'src', 'lib', 'clientTools.ts')),
    desktopCard: readText(
      join(REPO_ROOT, 'shadow-desktop', 'src', 'components', 'chat', 'ToolCallMessageCard.tsx'),
    ),
    desktopApp: readText(join(REPO_ROOT, 'shadow-desktop', 'src', 'App.tsx')),
    desktopI18nZh: readText(join(REPO_ROOT, 'shadow-desktop', 'src', 'i18n', 'zh-CN.json')),
    desktopI18nEn: readText(join(REPO_ROOT, 'shadow-desktop', 'src', 'i18n', 'en-US.json')),

    mobileTools: readText(
      join(REPO_ROOT, 'shadow-mobile', 'lib', 'services', 'client_tools', 'client_tool_registry.dart'),
    ),
    mobileCard: readText(
      join(REPO_ROOT, 'shadow-mobile', 'lib', 'widgets', 'chat', 'tool_call_card.dart'),
    ),
    mobilePanel: readText(
      join(REPO_ROOT, 'shadow-mobile', 'lib', 'widgets', 'brain', 'bookkeeping_panel.dart'),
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
  const desktopRecord = blockAround(s.desktopTools, "name: 'bookkeeping_record'");
  const mobileRecord = blockAround(s.mobileTools, "name: 'bookkeeping_record'");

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
        'telencephalon (bookkeeping)',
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

  // ── K8 入口/词表 ────────────────────────────────────────────
  {
    const surfaceOk =
      s.agentSurface.includes('"id": "bookkeeping"') &&
      s.agentSurface.includes('"canonical": "/bookkeeping"');
    const desktopRoute = s.desktopApp.includes('<Route path="bookkeeping"');
    const mobileRoute = s.mobileRouter.includes("'/bookkeeping'");
    const desktopZh = s.desktopI18nZh.includes('"bookkeeping": "账目"');
    const desktopEn = s.desktopI18nEn.includes('"bookkeeping": "Bookkeeping"');
    const mobileZh = s.mobileArbZh.includes('"surfaceBookkeeping"');
    const mobileEn = s.mobileArbEn.includes('"surfaceBookkeeping"');
    const endpoint = s.endpointMap.includes(
      'POST /shadow/v1/bookkeeping/entries aligned telencephalon POST /shadow/v1/bookkeeping/entries',
    );
    const ledgerTab =
      s.mobileMemoryCenter.includes('MemoryCenterTab.ledger') &&
      s.mobileMemoryCenter.includes('BookkeepingPanel');
    if (
      !surfaceOk ||
      !desktopRoute ||
      !mobileRoute ||
      !desktopZh ||
      !desktopEn ||
      !mobileZh ||
      !mobileEn ||
      !endpoint ||
      !ledgerTab
    ) {
      fail(
        'K8',
        'entrypoints/vocabulary',
        !surfaceOk
          ? 'agent-surface 没有 bookkeeping'
          : !desktopRoute
            ? '桌面端没有 /bookkeeping 路由'
            : !mobileRoute
              ? '移动端没有 /bookkeeping 路由'
              : !desktopZh || !desktopEn
                ? '桌面端词表缺 surface.bookkeeping'
                : !mobileZh || !mobileEn
                  ? '移动端词表缺 surfaceBookkeeping'
                  : !endpoint
                    ? 'endpoint map 没有登记两条路径'
                    : '记忆中心没有「账目」格',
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
            line.includes('/shadow/v1/bookkeeping/entries')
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
        s.brainBookkeeping = s.brainBookkeeping.replace(
          'pub const P_AMOUNT: &str = "bookkeeping_amount";',
          'pub const P_AMOUNT: &str = "amount";',
        );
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
      label: 'K8（能力没登记）',
      mutate: (s) => {
        s.agentSurface = s.agentSurface.replace(
          '"id": "bookkeeping"',
          '"id": "ledgerGone"',
        );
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
