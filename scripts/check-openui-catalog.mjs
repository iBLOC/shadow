#!/usr/bin/env node
/**
 * **OpenUI 组件目录 —— 跨端/跨协议一份真相**。
 *
 * ## 这道闸钉的是什么
 *
 * 业务组件（TaskCard／AgentStatusIndicator）现在住在**五处**：
 *
 *   ❦ `fixtures/openui/catalog.json` —— **真相**（本闸钉它）；
 *   ❧ `shadow-mobile/lib/services/openui/openui_catalog.g.dart` —— **投影**（生成物）；
 *   ❨ `shadow-mobile/lib/services/a2ui/shadow_catalog.dart` —— **另一条协议**；
 *   ❩ `shadow-desktop/src/lib/openui/catalog.tsx` —— **手写**那份（描述是模型可见面）。
 *   ❪ 两份**朗读口径投影**（桌面端 `speech.generated.ts` ＋ 移动端 `openui_speech.g.dart`）
 *      —— 从同一份真相长出来的**人话**那一层。
 *
 * ⇒ ⇒ 五处各写一遍 ⇒ ⇒ 词表漂了 ⇒ ⇒ 「同一个任务在 A2UI 面显示 pending、
 * 在 OpenUI 面显示 in_progress」⇒ ⇒ **界面在说两套话**。
 *
 * ⚠️ **描述也是模型可见面** —— 组件描述会被官方提示词生成器印进组件签名
 * ⇒ ⇒ 描述漂了 ⇒ ⇒ 模型看到的是**另一个组件** ⇒ ⇒ 桌面端那份必须逐字跟着真相走。
 *
 * ⚠️ **朗读口径也是模型产物的一部分** —— 模型写出「程序」之后，客户端要把它
 * 念出来 ⇒ ⇒ 念法不该散落在 UI 里 ⇒ ⇒ 它该住在**真相的 speech 一节**，
 * 两端各自投影一份 ⇒ ⇒ 两端都在说两套话时，界面读出来也是两套话。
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
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  buildDart,
  buildDartSpeech,
  buildDesktopSpeech,
  buildLibrarySchema,
} from './gen-openui-catalog.mjs';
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
const DART_SPEECH = join(
  REPO_ROOT,
  'shadow-mobile',
  'lib',
  'services',
  'openui',
  'openui_speech.g.dart'
);
const DESKTOP_SPEECH = join(
  REPO_ROOT,
  'shadow-desktop',
  'src',
  'lib',
  'openui',
  'speech.generated.ts'
);

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 8;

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
  const {
    catalog,
    dart,
    schema,
    a2ui,
    desktop,
    dartSpeech,
    desktopSpeech,
  } = sources;

  if (!catalog) {
    add('C1', 'fixtures/openui/catalog.json', '真相读不到 ⇒ ⇒ 判不了');
    return findings;
  }

  // ⚠️ **比对前归一行尾**（scripts/lib/eol.mjs）—— 仓里所有 blob 都是 LF，
  // 但工作树的行尾取决于 checkout（Windows autocrlf ⇒ CRLF）⇒ ⇒ 不归一
  // ⇒ ⇒ **同一个 commit 在两台机器上结论相反** ⇒ ⇒ 那是**假绿／假红**，不是判据。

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

  // C6 —— 桌面端那份（朗读口径的 TS 投影）必须与真相**逐字一致**
  //
  // ⚠️ **为什么这一格必须有** —— 朗读口径（程序 ⇒ 人话）是**跨端一份真相**
  // ⇒ ⇒ 桌面端 TS 与移动端 Dart 两份投影**都从它长出来** ⇒ ⇒ 哪一份漂了
  // ⇒ ⇒ 两端就在说两套话（一个念「待办」、一个念 pending）。
  const wantDesktopSpeech = buildDesktopSpeech(catalog);
  if (
    wantDesktopSpeech !== null &&
    normalizeEol(desktopSpeech) !== normalizeEol(wantDesktopSpeech)
  ) {
    add(
      'C6',
      'shadow-desktop/src/lib/openui/speech.generated.ts',
      '它与真相对不上 ⇒ ⇒ 有人手改了生成物（或改了真相没重新生成）'
    );
  }

  // C7 —— 移动端那份（朗读口径的 Dart 投影）必须与真相**逐字一致**
  const wantDartSpeech = buildDartSpeech(catalog);
  if (
    wantDartSpeech !== null &&
    normalizeEol(dartSpeech) !== normalizeEol(wantDartSpeech)
  ) {
    add(
      'C7',
      'shadow-mobile/lib/services/openui/openui_speech.g.dart',
      '它与真相对不上 ⇒ ⇒ 有人手改了生成物（或改了真相没重新生成）'
    );
  }

  // C8 —— 朗读口径那一节**自洽**（两端都靠它 ⇒ ⇒ 它错了 ⇒ ⇒ 两端一起说错话）
  const speech = catalog.speech;
  if (!speech) {
    add(
      'C8',
      'fixtures/openui/catalog.json',
      '真相里没有 speech 一节 ⇒ ⇒ 朗读口径没定义（OpenUI 程序只能被原样念）'
    );
  } else {
    const locales = Object.keys(speech.locales ?? {});
    if (!locales.includes(speech.fallbackLocale)) {
      add(
        'C8',
        'fixtures/openui/catalog.json',
        '兜底语种「' +
          speech.fallbackLocale +
          '」不在 locales 里 ⇒ ⇒ 兜底那一档自己也念不出来'
      );
    }
    const componentNames = (catalog.components ?? []).map((c) => c.name);
    for (const name of Object.keys(speech.components ?? {})) {
      if (!componentNames.includes(name)) {
        add(
          'C8',
          'fixtures/openui/catalog.json',
          '朗读口径里有组件「' + name + '」⇒ ⇒ 目录里没有这个组件（幽灵组件）'
        );
      }
    }
    for (const c of catalog.components ?? []) {
      const spec = speech.components?.[c.name];
      if (!spec) {
        add(
          'C8',
          'fixtures/openui/catalog.json',
          '组件「' + c.name + '」没有朗读口径 ⇒ ⇒ 它只能被原样念（源码）'
        );
        continue;
      }
      const propNames = (c.props ?? []).map((p) => p.name);
      for (const slot of spec.slots ?? []) {
        if (!propNames.includes(slot.prop)) {
          add(
            'C8',
            'fixtures/openui/catalog.json',
            '组件「' +
              c.name +
              '」的朗读槽位指向不存在的字段「' +
              slot.prop +
              '」'
          );
        }
        if (slot.kind === 'enum') {
          if (!catalog.vocab?.[slot.vocab]) {
            add(
              'C8',
              'fixtures/openui/catalog.json',
              '组件「' +
                c.name +
                '」的槽位引用了不存在的词表「' +
                slot.vocab +
                '」'
            );
          }
          for (const locale of locales) {
            if (!slot.label?.[locale]) {
              add(
                'C8',
                'fixtures/openui/catalog.json',
                '组件「' +
                  c.name +
                  '」的槽位「' +
                  slot.prop +
                  '」缺语种「' +
                  locale +
                  '」的前缀'
              );
            }
          }
        }
      }
    }
    for (const [vocab, values] of Object.entries(speech.labels ?? {})) {
      const declared = catalog.vocab?.[vocab];
      if (!declared) {
        add(
          'C8',
          'fixtures/openui/catalog.json',
          '朗读口径里有词表「' + vocab + '」⇒ ⇒ 目录里没有这个词表'
        );
        continue;
      }
      for (const value of declared) {
        if (!values?.[value]) {
          add(
            'C8',
            'fixtures/openui/catalog.json',
            '词表「' +
              vocab +
              '」的「' +
              value +
              '」没有念法 ⇒ ⇒ 这一档只能被原样念（字母）'
          );
          continue;
        }
        for (const locale of locales) {
          if (!values[value]?.[locale]) {
            add(
              'C8',
              'fixtures/openui/catalog.json',
              '词表「' +
                vocab +
                '」的「' +
                value +
                '」缺语种「' +
                locale +
                '」的念法'
            );
          }
        }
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
        props: [
          { name: 'title', type: 'string', required: true },
          { name: 'status', type: 'string', required: false, enum: 'task_status' },
        ],
      },
    ],
    vocab: { task_status: ['pending'] },
    speech: {
      locales: {
        'zh-CN': { join: '。', end: '。' },
        'en-US': { join: '. ', end: '.' },
      },
      fallbackLocale: 'en-US',
      components: {
        TaskCard: {
          slots: [
            { kind: 'text', prop: 'title' },
            {
              kind: 'enum',
              prop: 'status',
              vocab: 'task_status',
              label: { 'zh-CN': '状态：', 'en-US': 'Status: ' },
            },
          ],
        },
      },
      labels: {
        task_status: {
          pending: { 'zh-CN': '待办', 'en-US': 'pending' },
        },
      },
    },
  };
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
  const withCatalog = (catalog) => ({
    catalog,
    dart: buildDart(catalog),
    schema: JSON.stringify(buildLibrarySchema(catalog), null, 2) + '\n',
    a2ui: "const x = 'pending';",
    desktop: desktopSource((catalog.components ?? []).map((c) => c.description ?? '')),
    dartSpeech: buildDartSpeech(catalog),
    desktopSpeech: buildDesktopSpeech(catalog),
  });
  const cases = [
    {
      name: '一切一致 ⇒ 不该红',
      sources: withCatalog(base),
      expect: 0,
    },
    {
      name: '生成物被人手改过 ⇒ 该红',
      sources: { ...withCatalog(base), dart: withCatalog(base).dart + '// 改了一行' },
      expect: 1,
    },
    {
      name: 'A2UI 那份少一档词表 ⇒ 该红',
      sources: { ...withCatalog(base), a2ui: 'const x = 1;' },
      expect: 1,
    },
    {
      name: '⚠️ 只有行尾不同（CRLF vs LF）⇒ 不该红（行尾不是内容）',
      sources: {
        ...withCatalog(base),
        dart: withCatalog(base).dart.replace(/\n/g, '\r\n'),
        schema: withCatalog(base).schema.replace(/\n/g, '\r\n'),
      },
      expect: 0,
    },
    {
      name: '⚠️ 桌面端那份的组件描述漂了 ⇒ 该红（C5）',
      sources: { ...withCatalog(base), desktop: desktopSource(['e']) },
      expect: 1,
    },
    {
      name: '⚠️ 桌面端那份少一个组件 ⇒ 该红（C5）',
      sources: { ...withCatalog(base), desktop: desktopSource([]) },
      expect: 1,
    },
    {
      name: '⚠️ 桌面端那份读不到 ⇒ 该红（C5 判不了）',
      sources: { ...withCatalog(base), desktop: null },
      expect: 1,
    },
    {
      name: '桌面端朗读投影被人手改过 ⇒ 该红（C6）',
      sources: {
        ...withCatalog(base),
        desktopSpeech: withCatalog(base).desktopSpeech + '// 改了一行',
      },
      expect: 1,
    },
    {
      name: '移动端朗读投影被人手改过 ⇒ 该红（C7）',
      sources: {
        ...withCatalog(base),
        dartSpeech: withCatalog(base).dartSpeech + '// 改了一行',
      },
      expect: 1,
    },
    {
      name: '朗读槽位指向不存在的字段 ⇒ 该红（C8）',
      sources: withCatalog({
        ...base,
        speech: {
          ...base.speech,
          components: { TaskCard: { slots: [{ kind: 'text', prop: 'nope' }] } },
        },
      }),
      expect: 1,
    },
    {
      name: '词表少一档念法 ⇒ 该红（C8）',
      sources: withCatalog({
        ...base,
        speech: { ...base.speech, labels: { task_status: {} } },
      }),
      expect: 1,
    },
    {
      name: '真相里没有 speech 一节 ⇒ 该红（C8）',
      sources: withCatalog({ ...base, speech: undefined }),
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
    dartSpeech: existsSync(DART_SPEECH) ? readFileSync(DART_SPEECH, 'utf8') : null,
    desktopSpeech: existsSync(DESKTOP_SPEECH) ? readFileSync(DESKTOP_SPEECH, 'utf8') : null,
  };
  const findings = evaluate(sources);
  if (findings.length > 0) {
    console.error('✗ OpenUI 组件目录不是一个真相（' + findings.length + ' 处）：');
    for (const f of findings) console.error('  [' + f.rule + '] ' + f.file + ' ⇒ ' + f.detail);
    process.exit(1);
  }
  console.log(
    '✓ 组件目录：真相 ≡ 移动端生成物 ≡ 官方形状 schema ≡ A2UI 那份的词表 ≡ 桌面端那份的组件描述 ≡ 两端朗读口径投影（' +
      RULE_COUNT +
      ' 条判据）'
  );
  // ⚠️ **归一行尾这件事要看得见** —— 「放行 ≠ 看不见」。
  for (const pair of [
    ['openui_catalog.g.dart', sources.dart],
    ['library.schema.json', sources.schema],
    ['openui_speech.g.dart', sources.dartSpeech],
    ['speech.generated.ts', sources.desktopSpeech],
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

// ⚠️ **只有被直接执行时才跑** —— 别的闸 import 这个文件（取纯函数）时
// ⇒ ⇒ 不许跑 main（那会 process.exit 掉 import 的那一方）。
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
