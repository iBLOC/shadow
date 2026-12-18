#!/usr/bin/env node
/**
 * **OpenUI 组件目录 —— 跨端/跨协议一份真相**。
 *
 * ## 这道闸钉的是什么
 *
 * 业务组件（TaskCard／AgentStatusIndicator）现在住在**四处**：
 *
 *   ❶ `fixtures/openui/catalog.json` —— **真相**（本闸钉它）；
 *   ❷ 移动端 `shadow-mobile/lib/services/openui/openui_catalog.g.dart` —— **投影**（生成物）；
 *   ❸ 移动端 A2UI 那份 `shadow-mobile/lib/services/a2ui/shadow_catalog.dart` —— **另一条协议**；
 *   ❹ 桌面端 `shadow-desktop/src/lib/openui/catalog.tsx` —— **手写**那份（描述是模型可见面）。
 *
 * ⇒ ⇒ 四处各写一遍 ⇒ ⇒ 词表漂了 ⇒ ⇒ 「同一个任务在 A2UI 面显示 pending、
 * 在 OpenUI 面显示 in_progress」⇒ ⇒ **界面在说两套话**。
 *
 * ⚠️ **描述也是模型可见面** —— 组件描述会被官方提示词生成器印进组件签名
 * ⇒ ⇒ 描述漂了 ⇒ ⇒ 模型看到的是**另一个组件** ⇒ ⇒ 桌面端那份必须逐字跟着真相走。
 *
 * ⚠️ **行尾不是内容** —— 比对前把 CRLF 归一成 LF（仓里所有 blob 都是 LF）
 * ⇒ ⇒ 否则 Windows 工作树（autocrlf 检出 CRLF）会**恒红**，Linux CI 恒绿
 * ⇒ ⇒ 同一个 commit 在两台机器上结论相反 ⇒ ⇒ 那是**假红**，不是判据。
 *
 * ## 退出码
 *
 * **0 绿 / 1 红 / 2 判不了**（真相读不到 ⇒ ≠ 没问题）。
 *
 * ## 用法
 *
 *   node scripts/check-openui-catalog.mjs              # 判
 *   node scripts/check-openui-catalog.mjs --self-test  # 判据自检
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildDart, buildLibrarySchema } from './gen-openui-catalog.mjs';
import { normalizeEol } from './lib/eol.mjs';
import {
  findAllCodeMatches,
  literalValueAfter,
  scanSource,
} from './lib/source-literals.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const FIXTURE = join(REPO_ROOT, 'fixtures', 'openui', 'catalog.json');
const DART_OUT = join(
  REPO_ROOT,
  'shadow-mobile',
  'lib',
  'services',
  'openui',
  'openui_catalog.g.dart'
);
const SCHEMA_OUT = join(REPO_ROOT, 'fixtures', 'openui', 'library.schema.json');
const A2UI_CATALOG = join(
  REPO_ROOT,
  'shadow-mobile',
  'lib',
  'services',
  'a2ui',
  'shadow_catalog.dart'
);
const DESKTOP_CATALOG = join(
  REPO_ROOT,
  'shadow-desktop',
  'src',
  'lib',
  'openui',
  'catalog.tsx'
);

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 5;

/** 出现次数（纯字符串计数 ⇒ ⇒ 不引正则 ⇒ ⇒ 不用怕反斜杠被吃）。 */
export function hits(src, needle) {
  if (!needle || !src) return 0;
  return src.split(needle).length - 1;
}

/**
 * 纯函数：各源的内容 ⇒ ⇒ 结论。
 * ⚠️ **零 I/O** ⇒ ⇒ 自检喂合成夹具 ⇒ ⇒ 自检不会恒绿。
 */
export function evaluate(sources) {
  const findings = [];
  const add = (rule, file, detail) => findings.push({ rule, file, detail });
  const { catalog, dart, schema, a2ui, desktop } = sources;

  if (!catalog) {
    add('C1', 'fixtures/openui/catalog.json', '真相读不到 ⇒ ⇒ 判不了');
    return findings;
  }

  // C1 —— 生成物（移动端那份 Dart 目录）必须与真相**逐字一致**
  if (normalizeEol(dart) !== normalizeEol(buildDart(catalog))) {
    add(
      'C1',
      'shadow-mobile/lib/services/openui/openui_catalog.g.dart',
      '它与真相对不上 ⇒ ⇒ 有人手改了生成物（或改了真相没重新生成）'
    );
  }

  // C2 —— 生成物（官方形状的 schema）必须与真相**逐字一致**
  const wantSchema = JSON.stringify(buildLibrarySchema(catalog), null, 2) + '\n';
  if (normalizeEol(schema) !== normalizeEol(wantSchema)) {
    add(
      'C2',
      'fixtures/openui/library.schema.json',
      '它与真相对不上 ⇒ ⇒ 对拍用的 schema 与目录不是同一份'
    );
  }

  // C3 —— A2UI 那份（A2UI 协议的目录）必须含**每一档**词表值
  //
  // ⚠️ **这是源级那一格**（强版本在移动端单测里：运行时读 A2UI 目录的
  // schema 比对词表 ⇒ 见 test/unit/openui_catalog_test.dart）。
  const vocab = catalog.vocab ?? {};
  for (const [key, values] of Object.entries(vocab)) {
    for (const value of values) {
      if (hits(a2ui, "'" + value + "'") === 0) {
        add(
          'C3',
          'shadow-mobile/lib/services/a2ui/shadow_catalog.dart',
          '词表 ' + key + ' 里的「' + value + '」在 A2UI 那份里找不到 ⇒ ⇒ 两端会说两套话'
        );
      }
    }
  }

  // C4 —— 目录的**根组件**与组件名必须落在生成物里（模型靠它写程序）
  const root = catalog.root ?? '';
  if (hits(dart, "root: '" + root + "'") === 0) {
    add(
      'C4',
      'shadow-mobile/lib/services/openui/openui_catalog.g.dart',
      '生成物里没有根组件「' + root + '」⇒ ⇒ 官方语法规则会印错的那个名字'
    );
  }
  for (const c of catalog.components ?? []) {
    if (hits(dart, "typeName: '" + c.name + "'") === 0) {
      add(
        'C4',
        'shadow-mobile/lib/services/openui/openui_catalog.g.dart',
        '生成物里没有组件「' + c.name + '」'
      );
    }
  }

  // C5 —— 桌面端那份（**手写**）的组件描述必须与真相**逐字一致**
  //
  // ⚠️ **描述是模型可见面** —— 官方提示词生成器把它印进组件签名
  // ⇒ ⇒ 描述漂了 ⇒ ⇒ 模型看到的是**另一个组件** ⇒ ⇒ 桌面端必须跟着真相走。
  const truthDescriptions = (catalog.components ?? []).map((c) => c.description ?? '');
  const deskDescriptions =
    typeof desktop === 'string' ? extractDesktopDescriptions(desktop) : null;
  if (deskDescriptions === null) {
    add('C5', 'shadow-desktop/src/lib/openui/catalog.tsx', '读不到 / 扫不出组件描述 ⇒ ⇒ 判不了');
  } else if (deskDescriptions.length !== truthDescriptions.length) {
    add(
      'C5',
      'shadow-desktop/src/lib/openui/catalog.tsx',
      '桌面端那份扫出 ' +
        deskDescriptions.length +
        ' 条组件描述，真相是 ' +
        truthDescriptions.length +
        ' 条 ⇒ ⇒ 两端不是同一个组件库'
    );
  } else {
    for (let i = 0; i < truthDescriptions.length; i++) {
      if (deskDescriptions[i] !== truthDescriptions[i]) {
        add(
          'C5',
          'shadow-desktop/src/lib/openui/catalog.tsx',
          '组件「' +
            (catalog.components?.[i]?.name ?? '?') +
            '」的描述与真相不一致 ⇒ ⇒ 模型在桌面端看到的是另一个组件'
        );
      }
    }
  }
  return findings;
}

/**
 * 桌面端那份（catalog.tsx）里**组件描述**（按出现顺序）。
 *
 * ⚠️ props 里那一格「description: z.string().optional()」**不是**描述
 * ⇒ ⇒ 只认「后面**紧邻**一个字面量」的那一格 ⇒ ⇒ 认不出来就当没有。
 */
export function extractDesktopDescriptions(src) {
  const { strings, mask } = scanSource(src);
  const out = [];
  for (const m of findAllCodeMatches(src, mask, /description\s*:/g)) {
    const value = literalValueAfter(src, mask, strings, m.index + m[0].length);
    if (value !== null) out.push(value);
  }
  return out;
}

/** 自检：喂一份**被人动过**的夹具 ⇒ ⇒ 尺子必须会红。 */
export function selfTest() {
  const base = {
    root: 'TaskCard',
    components: [
      {
        name: 'TaskCard',
        description: 'd',
        props: [{ name: 'title', type: 'string', required: true }],
      },
    ],
    vocab: { task_status: ['pending'] },
  };
  const dart = buildDart(base);
  const schema = JSON.stringify(buildLibrarySchema(base), null, 2) + '\n';
  const a2ui = "const x = 'pending';";
  // ⚠️ 桌面端那份（手写）的**合成**形态 —— props 里那一格 description: z.string()
  //    **不是**组件描述 ⇒ ⇒ 提取器必须只认「紧邻字面量」的那一格。
  const desktopSource = (descs) =>
    descs
      .map(
        (d, i) =>
          'export const C' +
          i +
          " = defineComponent({\n  name: 'X" +
          i +
          "',\n  props: z.object({\n    description: z.string().optional(),\n  }),\n  description:\n    '" +
          d +
          "',\n});"
      )
      .join('\n');
  const desktop = desktopSource(['d']);
  const cases = [
    {
      name: '一切一致 ⇒ 不该红',
      sources: { catalog: base, dart, schema, a2ui, desktop },
      expect: 0,
    },
    {
      name: '生成物被人手改过 ⇒ 该红',
      sources: { catalog: base, dart: dart + '// 改了一行', schema, a2ui, desktop },
      expect: 1,
    },
    {
      name: 'A2UI 那份少一档词表 ⇒ 该红',
      sources: { catalog: base, dart, schema, a2ui: 'const x = 1;', desktop },
      expect: 1,
    },
    {
      name: '⚠️ 只有行尾不同（CRLF vs LF）⇒ 不该红（行尾不是内容）',
      sources: {
        catalog: base,
        dart: dart.replace(/\n/g, '\r\n'),
        schema: schema.replace(/\n/g, '\r\n'),
        a2ui,
        desktop,
      },
      expect: 0,
    },
    {
      name: '⚠️ 桌面端那份的组件描述漂了 ⇒ 该红（C5）',
      sources: { catalog: base, dart, schema, a2ui, desktop: desktopSource(['e']) },
      expect: 1,
    },
    {
      name: '⚠️ 桌面端那份少一个组件 ⇒ 该红（C5）',
      sources: { catalog: base, dart, schema, a2ui, desktop: desktopSource([]) },
      expect: 1,
    },
    {
      name: '⚠️ 桌面端那份读不到 ⇒ 该红（C5 判不了）',
      sources: { catalog: base, dart, schema, a2ui, desktop: null },
      expect: 1,
    },
  ];
  let failed = 0;
  let passed = 0;
  for (const c of cases) {
    const findings = evaluate(c.sources);
    if (findings.length !== c.expect) {
      failed++;
      console.error(
        '✗ 自检失败：' + c.name + '（期望 ' + c.expect + ' 条，实际 ' + findings.length + ' 条）'
      );
    } else {
      passed++;
      console.log('✓ 自检：' + c.name);
    }
  }
  // ⚠️ **末尾印可数读数（N/N）** —— 纪律 D3：接进 CI 的闸，它的自检必须
  // 印出「跑了多少条、过了多少条」⇒ ⇒ 否则「读数不可比」。
  console.log('自检：' + passed + '/' + cases.length + ' 条全绿');
  return failed === 0;
}

function main() {
  if (process.argv.includes('--self-test')) {
    process.exit(selfTest() ? 0 : 1);
  }
  if (!existsSync(FIXTURE)) {
    console.error('判不了：真相读不到（' + FIXTURE + '）');
    process.exit(2);
  }
  let catalog;
  try {
    catalog = JSON.parse(readFileSync(FIXTURE, 'utf8'));
  } catch (e) {
    console.error('判不了：真相坏了 ⇒ ' + e.message);
    process.exit(2);
  }
  const sources = {
    catalog,
    dart: existsSync(DART_OUT) ? readFileSync(DART_OUT, 'utf8') : null,
    schema: existsSync(SCHEMA_OUT) ? readFileSync(SCHEMA_OUT, 'utf8') : null,
    a2ui: existsSync(A2UI_CATALOG) ? readFileSync(A2UI_CATALOG, 'utf8') : '',
    desktop: existsSync(DESKTOP_CATALOG) ? readFileSync(DESKTOP_CATALOG, 'utf8') : null,
  };
  const findings = evaluate(sources);
  if (findings.length > 0) {
    console.error('✗ OpenUI 组件目录不是一个真相（' + findings.length + ' 处）：');
    for (const f of findings) console.error('  [' + f.rule + '] ' + f.file + ' ⇒ ' + f.detail);
    process.exit(1);
  }
  console.log(
    '✓ 组件目录：真相 ≡ 移动端生成物 ≡ 官方形状 schema ≡ A2UI 那份的词表 ≡ 桌面端那份的组件描述（' +
      RULE_COUNT +
      ' 条判据）'
  );
  // ⚠️ **归一行尾这件事要看得见** —— 「放行 ≠ 看不见」。
  for (const pair of [
    ['openui_catalog.g.dart', sources.dart],
    ['library.schema.json', sources.schema],
  ]) {
    if (typeof pair[1] === 'string' && /\r\n/.test(pair[1])) {
      console.log(
        '  ℹ [' +
          pair[0] +
          '] 本机检出行尾是 CRLF ⇒ ⇒ 已按 LF 归一后比对（仓里所有 blob 都是 LF；行尾由 .gitattributes 的 eol=lf 钉着）'
      );
    }
  }
  process.exit(0);
}

main();
