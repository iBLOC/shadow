#!/usr/bin/env node
/**
 * 「共鸣只有网页版」闸 —— 产品裁定本身的门面
 * ============================================================================
 *
 * ## 它钉什么
 *
 * 用户裁定（2026-11-20，逐字）：**「共鸣只有网页版」**。
 *
 * ⇒ ⇒ 两端 **App**（桌面／移动）里**不再有共鸣这个面**：没有路由、没有页面、
 *   没有那个 store、没有任务板上的「共鸣推送任务」区块、没有文案。
 *
 * ⚠️ **这一格最会悄悄烂掉**：摘掉的那一格**不报错**——路由不在了、页面不在了，
 *   而「App 端没有共鸣」这件事**没人声明** ⇒ ⇒ 下一个人照着「App 里以前有
 *   共鸣」的印象再加回来，或者把 **`_shadow._tcp` 那条共享发现路径一起删掉**
 *   （⚠️ 那是**自己的设备组网**在用 ⇒ ⇒ 共鸣只是**复用**它 ⇒ ⇒ 摘共鸣面
 *   ≠ 摘路径）。
 *
 * ## 五条
 *
 *   R1 **真源**：能力清单（`agent-surface.json`）里**没有** `resonance` 条目
 *      —— 真源先行 ⇒ ⇒ 生成物（两端导航）跟着走。
 *   R2 **路由**：两端 App 的路由表里**没有** `/resonance`（桌面 `App.tsx`
 *      ＋ 移动 `app_router.dart`；也不许有 `ResonancePage`／`resonance_screen`
 *      的引用）。
 *   R3 **文件**：共鸣那条线的文件**不许回来**（桌面 `ResonancePage.tsx`／
 *      `resonanceStore.ts`／`serviceStore.ts`〔它只服务共鸣〕；移动
 *      `resonance_screen.dart`）。
 *   R4 **界面**：桌面的**任务板与侧栏**里没有共鸣（`TaskBoardPage.tsx` ＋
 *      `Layout.tsx`，剥注释后判 —— 注释里可以**写**这条裁定）。
 *   R5 **词表**：两端的**文案词表**里没有「共鸣」这个词（桌面两语言 JSON
 *      ＋ 移动两语言 arb ⇒ ⇒ 零命中 `resonance`／`共鸣`）。
 *
 * ## 用法
 *
 *   node scripts/check-resonance-web-only.mjs              # 判
 *   node scripts/check-resonance-web-only.mjs --self-test  # 判据自检（N/N）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（源没读全 ⇒ ≠ 没问题）。
 */

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const NL = String.fromCharCode(10);

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 5;

/** 出现次数（纯字符串计数 ⇒ ⇒ 不引正则 ⇒ ⇒ 不用怕反斜杠被吃）。 */
function hits(src, needle) {
  if (!needle || !src) return 0;
  return src.split(needle).length - 1;
}

/**
 * 去掉注释（行注释 ＋ 块注释）⇒ ⇒ 判「代码」的规则都吃剥过的。
 *
 * ⚠️ 行注释的起点不能是 URL 协议头里的 `//` ⇒ ⇒ 找 `//` 时跳过前一个字符
 *   是 `:` 的那一处（`check-lobe-dispatch.mjs` 自检逮出来的同族坑）。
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
 * Dart 专用的剥注释 —— **只剥行注释**。
 *
 * ⚠️ **为什么不给 Dart 剥块注释**（父仓 U+3802 条③❷那一族）：Dart 的文档注释
 *   `///` 里**可以写着「斜杠 ＋ 星号」这个字面量** ⇒ ⇒ 用 Rust 那套剥块注释的
 *   正则去剥 Dart ⇒ ⇒ 块注释正则从那儿一路找到**下一个块注释结束符**
 *   ⇒ ⇒ 跨**文件**吞掉上百万字符 ⇒ ⇒ 闸报「没有这一格」而其实有。
 * ⇒ ⇒ Dart 只剥行注释（业务代码里几乎不用块注释 ⇒ ⇒ 不剥它更安全）。
 */
export function stripDartComments(src) {
  return src
    .split(NL)
    .map((line) => {
      const idx = line.indexOf('//');
      return idx >= 0 ? line.slice(0, idx) : line;
    })
    .join(NL);
}

/** 大小写不敏感的「共鸣」命中（`resonance` 拉丁 ＋ `共鸣` 汉字）。 */
function resonanceHits(src) {
  if (!src) return 0;
  const lower = src.toLowerCase();
  return hits(lower, 'resonance') + hits(src, '共鸣');
}

/**
 * **路由行**里有没有「共鸣」—— 按**行**判，不按某个字面量判。
 *
 * ⚠️⚠️ **这一格是被真变异逮出来的**：第一版判的是 `'/resonance'`（**带斜杠**）
 *   ⇒ ⇒ 而**真文件**里的路由是**相对路径**：`path="resonance"`（斜杠是父路由
 *   给的）⇒ ⇒ 真变异把 `/resonance` 路由加回**真文件**里 ⇒ ⇒ **闸照样绿**
 *   ⇒ ⇒ **尺子钉的是字面量，而行为是「有一条路由叫共鸣」**。
 * ⇒ ⇒ 现在**按行**判：凡是**写着路由的那一行**里出现「共鸣」⇒ ⇒ 就是红。
 *   （路由写法换形状（相对／绝对／带参数）都躲不掉。）
 */
export function routeLinesWithResonance(src, marker) {
  if (!src) return [];
  return src
    .split(NL)
    .filter((line) => {
      if (line.indexOf(marker) < 0) return false;
      return line.toLowerCase().indexOf('resonance') >= 0;
    });
}

/**
 * 纯函数：各源文件的内容 ＋「哪些共鸣文件还在」⇒ ⇒ 结论。
 * ⚠️ **零 I/O** ⇒ ⇒ 自检喂合成夹具 ⇒ ⇒ 自检不会恒绿。
 */
export function evaluate(sources) {
  const findings = [];
  const add = (rule, file, detail) => findings.push({ rule, file, detail });

  const agentSurface = sources.agentSurface || '';
  const desktopApp = sources.desktopApp || '';
  const mobileRouter = sources.mobileRouter || '';
  const desktopTaskBoard = stripComments(sources.desktopTaskBoard || '');
  const desktopLayout = stripComments(sources.desktopLayout || '');
  const desktopI18n = (sources.desktopI18nZh || '') + (sources.desktopI18nEn || '');
  const mobileArb = (sources.mobileArbZh || '') + (sources.mobileArbEn || '');
  const presentFiles = sources.presentFiles || [];

  // R1 —— 真源：能力清单里没有共鸣这个面
  {
    if (resonanceHits(agentSurface) > 0) {
      add('R1', 'agent-surface.json',
        '能力清单里又出现了「共鸣」这个面 ⇒ ⇒ 导航生成物会把它带回来 ⇒ ⇒ 裁定被推翻了');
    }
  }

  // R2 —— 路由：两端 App 不许有 /resonance
  {
    const deskRoutes = routeLinesWithResonance(desktopApp, 'Route path=');
    if (deskRoutes.length > 0 || hits(desktopApp, 'ResonancePage') > 0) {
      add('R2', 'shadow-desktop/src/App.tsx',
        '桌面 App 里又出现了通往共鸣的路由（或 `ResonancePage` 引用）⇒ ⇒ 共鸣的页面回来了');
    }
    const mobRoutes = routeLinesWithResonance(mobileRouter, 'GoRoute(');
    if (mobRoutes.length > 0 || hits(mobileRouter, 'resonance_screen') > 0) {
      add('R2', 'shadow-mobile/lib/router/app_router.dart',
        '移动 App 里又出现了通往共鸣的路由（或 `resonance_screen` 引用）⇒ ⇒ 共鸣的页面回来了');
    }
  }

  // R3 —— 文件：共鸣那条线的文件不许回来
  {
    for (const path of presentFiles) {
      add('R3', path,
        '共鸣那条线的文件又回来了 ⇒ ⇒ 「共鸣只有网页版」被推翻了（这个文件当年只服务共鸣）');
    }
  }

  // R4 —— 界面：任务板与侧栏里没有共鸣（剥过注释）
  {
    if (resonanceHits(desktopTaskBoard) > 0) {
      add('R4', 'shadow-desktop/src/pages/TaskBoardPage.tsx',
        '任务板里又出现「共鸣」⇒ ⇒ 共鸣推送任务那一格回来了（它也是网页版专属的面）');
    }
    if (resonanceHits(desktopLayout) > 0) {
      add('R4', 'shadow-desktop/src/components/Layout.tsx',
        '侧栏里又出现「共鸣」⇒ ⇒ 共鸣任务徽章那一格回来了（它也是网页版专属的面）');
    }
  }

  // R5 —— 词表：两端的文案里没有「共鸣」这个词
  {
    if (resonanceHits(desktopI18n) > 0) {
      add('R5', 'shadow-desktop/src/i18n/{zh-CN,en-US}.json',
        '桌面文案词表里还有「共鸣」⇒ ⇒ 界面上还说得出口（摘了面却留着话）');
    }
    if (resonanceHits(mobileArb) > 0) {
      add('R5', 'shadow-mobile/lib/l10n/{app_zh,app_en}.arb',
        '移动文案词表里还有「共鸣」⇒ ⇒ 界面上还说得出口（摘了面却留着话）');
    }
  }

  return findings;
}

/**
 * 跨仓判据源 —— **每个文件一个 key**。
 */
const SOURCE_FILES = {
  agentSurface: { repo: null, files: ['agent-surface.json'] },
  desktopApp: { repo: null, files: ['shadow-desktop/src/App.tsx'] },
  mobileRouter: { repo: null, files: ['shadow-mobile/lib/router/app_router.dart'] },
  desktopTaskBoard: { repo: null, files: ['shadow-desktop/src/pages/TaskBoardPage.tsx'] },
  desktopLayout: { repo: null, files: ['shadow-desktop/src/components/Layout.tsx'] },
  desktopI18nZh: { repo: null, files: ['shadow-desktop/src/i18n/zh-CN.json'] },
  desktopI18nEn: { repo: null, files: ['shadow-desktop/src/i18n/en-US.json'] },
  mobileArbZh: { repo: null, files: ['shadow-mobile/lib/l10n/app_zh.arb'] },
  mobileArbEn: { repo: null, files: ['shadow-mobile/lib/l10n/app_en.arb'] },
};

/**
 * **共鸣那条线的文件** —— 它们**不许**存在。
 * ⚠️ `serviceStore.ts` 也在名单里：它的**唯二**消费方就是 `ResonancePage` 与
 *   `resonanceStore` ⇒ ⇒ 那两张脸摘了之后，它就是**零消费方的死代码**
 *   ⇒ ⇒ 留着它＝留着一个「共鸣实例管理」的形状。
 */
const FORBIDDEN_FILES = [
  'shadow-desktop/src/pages/ResonancePage.tsx',
  'shadow-desktop/src/stores/resonanceStore.ts',
  'shadow-desktop/src/stores/serviceStore.ts',
  'shadow-mobile/lib/screens/resonance_screen.dart',
];

function readSources() {
  const sources = {};
  const missing = [];
  for (const [key, spec] of Object.entries(SOURCE_FILES)) {
    for (const rel of spec.files) {
      const path = join(REPO_ROOT, rel);
      if (!existsSync(path)) {
        missing.push(rel);
        continue;
      }
      sources[key] = readFileSync(path, 'utf8');
    }
  }
  const presentFiles = FORBIDDEN_FILES.filter((rel) => existsSync(join(REPO_ROOT, rel)));
  return { sources, missing, presentFiles };
}

/** 夹具 —— 与真文件**同形状**（变异要打在夹具真正有的那几行上）。 */
function goodFixtures() {
  return {
    agentSurface: [
      '{',
      '  "surfaces": [',
      '    { "id": "chat", "titleKey": "surface.chat" }',
      '  ],',
      '  "navigation": {',
      '    "sections": [ { "id": "main", "labelKey": "nav.section.main" } ]',
      '  }',
      '}',
    ].join(NL),
    desktopApp: [
      "import { Layout } from './components/Layout';",
      "import { ConversationPage } from './pages/ConversationPage';",
      'export function App() {',
      '  return (',
      '    <Routes>',
      '      <Route element={<Layout />}>',
      // ⚠️ **相对路径**（斜杠由父路由给）—— 与**真文件**同形状 ⇒ ⇒
      //    变异必须打在这枚**真形状**上（第一版的尺子钉 `/resonance`
      //    ⇒ ⇒ 真变异当场钻了空子）。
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
    desktopTaskBoard: [
      'export function TaskBoardPage() {',
      '  const tasks = useTaskBoardStore();',
      '  return <div>{tasks.length}</div>;',
      '}',
    ].join(NL),
    desktopLayout: [
      'export function Layout() {',
      '  const status = useTelencephalonStore((s) => s.status);',
      '  return <aside>{status}</aside>;',
      '}',
    ].join(NL),
    desktopI18nZh: [
      '{',
      '  "surface": { "chat": "对话", "tasks": "任务" },',
      '  "tasks": { "title": "任务" }',
      '}',
    ].join(NL),
    desktopI18nEn: [
      '{',
      '  "surface": { "chat": "Chat", "tasks": "Tasks" },',
      '  "tasks": { "title": "Tasks" }',
      '}',
    ].join(NL),
    mobileArbZh: [
      '{',
      '  "@@locale": "zh",',
      '  "surfaceChat": "对话",',
      '  "tasksTitle": "任务"',
      '}',
    ].join(NL),
    mobileArbEn: [
      '{',
      '  "@@locale": "en",',
      '  "surfaceChat": "Chat",',
      '  "tasksTitle": "Tasks"',
      '}',
    ].join(NL),
    presentFiles: [],
  };
}

/** 自检：干净夹具 ＋ 每条判据一种坏法（各**恰好**命中自己那条）。 */
function selfTest() {
  const good = goodFixtures();
  const mutations = [
    {
      name: 'M-R1 真源里又出现了共鸣这个面',
      key: 'agentSurface',
      text: good.agentSurface.replace(
        '    { "id": "chat", "titleKey": "surface.chat" }',
        '    { "id": "chat", "titleKey": "surface.chat" },\n    { "id": "resonance", "titleKey": "surface.resonance" }',
      ),
      rule: 'R1',
    },
    {
      name: 'M-R2 桌面 App 里又加回了通往共鸣的路由（**相对路径**那个真形状）',
      key: 'desktopApp',
      text: good.desktopApp.replace(
        '        <Route path="conversation" element={<ConversationPage />} />',
        '        <Route path="conversation" element={<ConversationPage />} />\n        <Route path="resonance" element={<ResonancePage />} />',
      ),
      rule: 'R2',
    },
    {
      name: 'M-R3 共鸣的 store 文件又回来了',
      key: 'presentFiles',
      text: ['shadow-desktop/src/stores/resonanceStore.ts'],
      rule: 'R3',
    },
    {
      name: 'M-R4 任务板里又出现了共鸣推送任务',
      key: 'desktopTaskBoard',
      text: good.desktopTaskBoard.replace(
        '  return <div>{tasks.length}</div>;',
        '  const resonanceTasks = useResonanceStore((s) => s.pendingTasks);\n  return <div>{resonanceTasks.length}</div>;',
      ),
      rule: 'R4',
    },
    {
      name: 'M-R5 文案词表里又留着「共鸣」这个词',
      key: 'desktopI18nZh',
      text: good.desktopI18nZh.replace(
        '  "tasks": { "title": "任务" }',
        '  "tasks": { "title": "任务" },\n  "resonanceTitle": "共鸣"',
      ),
      rule: 'R5',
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
    console.error('❌ 「共鸣只有网页版」闸红：' + findings.length + ' 条');
    for (const f of findings) {
      console.error('  [' + f.rule + '] ' + f.file);
      console.error('      ' + f.detail);
    }
    process.exit(1);
  }
  console.log('✅ 「共鸣只有网页版」闸绿：' + RULE_COUNT + '/' + RULE_COUNT + ' 条判据');
}

main();
