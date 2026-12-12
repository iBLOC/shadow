#!/usr/bin/env node
/**
 * **OpenUI 组件目录 —— 跨端/跨协议一份真相**。
 *
 * ## 这道闸钉的是什么
 *
 * 业务组件（TaskCard／AgentStatusIndicator）现在住在**三处**：
 *
 *   ❶ `fixtures/openui/catalog.json` —— **真相**（本闸钉它）；
 *   ❷ 移动端 `shadow-mobile/lib/services/openui/openui_catalog.g.dart` —— **投影**（生成物）；
 *   ❸ 移动端 A2UI 那份 `shadow-mobile/lib/services/a2ui/shadow_catalog.dart` —— **另一条协议**。
 *
 * ⇒ ⇒ 三处各写一遍 ⇒ ⇒ 词表漂了 ⇒ ⇒ 「同一个任务在 A2UI 面显示 pending、
 * 在 OpenUI 面显示 in_progress」⇒ ⇒ **界面在说两套话**。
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

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 4;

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
  const { catalog, dart, schema, a2ui } = sources;

  if (!catalog) {
    add('C1', 'fixtures/openui/catalog.json', '真相读不到 ⇒ ⇒ 判不了');
    return findings;
  }

  // C1 —— 生成物（移动端那份 Dart 目录）必须与真相**逐字一致**
  if (dart !== buildDart(catalog)) {
    add(
      'C1',
      'shadow-mobile/lib/services/openui/openui_catalog.g.dart',
      '它与真相对不上 ⇒ ⇒ 有人手改了生成物（或改了真相没重新生成）'
    );
  }

  // C2 —— 生成物（官方形状的 schema）必须与真相**逐字一致**
  const wantSchema = JSON.stringify(buildLibrarySchema(catalog), null, 2) + '\n';
  if (schema !== wantSchema) {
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
  return findings;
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
  const cases = [
    {
      name: '一切一致 ⇒ 不该红',
      sources: { catalog: base, dart, schema, a2ui },
      expect: 0,
    },
    {
      name: '生成物被人手改过 ⇒ 该红',
      sources: { catalog: base, dart: dart + '// 改了一行', schema, a2ui },
      expect: 1,
    },
    {
      name: 'A2UI 那份少一档词表 ⇒ 该红',
      sources: { catalog: base, dart, schema, a2ui: 'const x = 1;' },
      expect: 1,
    },
  ];
  let failed = 0;
  for (const c of cases) {
    const findings = evaluate(c.sources);
    if (findings.length !== c.expect) {
      failed++;
      console.error(
        '✗ 自检失败：' + c.name + '（期望 ' + c.expect + ' 条，实际 ' + findings.length + ' 条）'
      );
    } else {
      console.log('✓ 自检：' + c.name);
    }
  }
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
  };
  const findings = evaluate(sources);
  if (findings.length > 0) {
    console.error('✗ OpenUI 组件目录不是一个真相（' + findings.length + ' 处）：');
    for (const f of findings) console.error('  [' + f.rule + '] ' + f.file + ' ⇒ ' + f.detail);
    process.exit(1);
  }
  console.log('✓ 组件目录：真相 ≡ 移动端生成物 ≡ 官方形状 schema ≡ A2UI 那份的词表（' + RULE_COUNT + ' 条判据）');
  process.exit(0);
}

main();
