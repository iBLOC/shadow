#!/usr/bin/env node
/**
 * OpenUI Lang 组件目录的**生成器** —— 从 `fixtures/openui/catalog.json`（唯一真相）
 * 生出两份产物：
 *
 *   (1) shadow-mobile/lib/services/openui/openui_catalog.g.dart（移动端 Dart 目录）
 *   (2) fixtures/openui/library.schema.json（**官方形状**的 JSON Schema —— 对拍两端共用它）
 *
 * ## 为什么要有这一层
 *
 * 组件目录住在**三处**（A2UI 移动端 shadow_catalog.dart ／ 桌面端 OpenUI
 * catalog.tsx + vocab.ts ／ 新增的这份 fixture）⇒ ⇒ 三处各写一遍 ⇒ ⇒ 词表漂了
 * ⇒ ⇒ 同一个任务在 A2UI 面显示 pending、在 OpenUI 面显示 in_progress ⇒ ⇒
 * ⇒ **界面在说两套话**。⇒ ⇒ 所以目录必须有**一份真相**，其余都是它的投影。
 *
 * ## 用法
 *
 *   node scripts/gen-openui-catalog.mjs           # 生成
 *   node scripts/gen-openui-catalog.mjs --check   # 只判不写（漂移闸用）
 *
 * 退出码：**0 绿 / 1 红（产物与真相不一致）/ 2 判不了**（真相读不到）。
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const FIXTURE = join(REPO_ROOT, 'fixtures', 'openui', 'catalog.json');
const DART_OUT = join(REPO_ROOT, 'shadow-mobile', 'lib', 'services', 'openui', 'openui_catalog.g.dart');
const SCHEMA_OUT = join(REPO_ROOT, 'fixtures', 'openui', 'library.schema.json');

/** 词表常量名（fixture 里的 key ⇒ Dart 常量名）。 */
const VOCAB_CONST = {
  task_status: 'openUiTaskStatusValues',
  task_priority: 'openUiTaskPriorityValues',
  agent_status: 'openUiAgentStatusValues',
};

/** 一条 prop 的 JSON Schema 片段（官方 zod 的形状）。 */
export function propSchema(prop, vocab) {
  const body = { type: prop.type };
  if (prop.enum) {
    const values = vocab[prop.enum];
    if (!Array.isArray(values)) {
      throw new Error('prop ' + prop.name + ' 引用了不存在的词表 ' + prop.enum);
    }
    body.enum = values;
  }
  return body;
}

/** 官方形状的 LibraryJSONSchema（components 在 properties，细节在 $defs）。 */
export function buildLibrarySchema(catalog) {
  const props = {};
  const defs = {};
  for (const c of catalog.components) {
    const properties = {};
    const required = [];
    for (const p of c.props) {
      properties[p.name] = propSchema(p, catalog.vocab);
      if (p.required) required.push(p.name);
    }
    defs[c.name] = {
      type: 'object',
      properties,
      required,
      additionalProperties: false,
      id: c.name,
      description: c.description,
    };
    props[c.name] = { $ref: '#/$defs/' + c.name };
  }
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    properties: props,
    required: catalog.components.map((c) => c.name),
    additionalProperties: false,
    $defs: defs,
  };
}

/** 移动端那份 Dart 目录（确定性输出 ⇒ ⇒ 幂等）。 */
export function buildDart(catalog) {
  const L = [];
  L.push('// ============================================================');
  L.push('// Shadow OpenUI Lang 组件目录 —— 由 scripts/gen-openui-catalog.mjs 生成');
  L.push('// 请勿手改。改 fixtures/openui/catalog.json 后重新运行：');
  L.push('//     node scripts/gen-openui-catalog.mjs');
  L.push('// 另见：scripts/check-openui-catalog.mjs（漂移闸）');
  L.push('// ============================================================');
  L.push('');
  L.push("import 'package:ai_sdk_openui/ai_sdk_openui.dart';");
  L.push('');
  L.push('/// 一个组件的规格 —— 协议层形状（ComponentSpec）。');
  L.push('class OpenUiComponentSpec implements ComponentSpec {');
  L.push('  const OpenUiComponentSpec({');
  L.push('    required this.typeName,');
  L.push('    required this.description,');
  L.push('    required this.props,');
  L.push('  });');

  L.push('  @override');
  L.push('  final String typeName;');

  L.push('  @override');
  L.push('  final String description;');

  L.push('  @override');
  L.push('  final Map<String, Schema> props;');
  L.push('}');
  L.push('');

  L.push('/// 目录 —— 根组件 + 组件表。');
  L.push('class OpenUiCatalog {');
  L.push('  const OpenUiCatalog({required this.root, required this.components});');

  L.push('  final String root;');
  L.push('  final List<OpenUiComponentSpec> components;');

  L.push('  /// 根组件 —— 官方语法规则第 2 条钉着：入口语句必须写它。');
  L.push('  OpenUiComponentSpec get rootComponent =>');
  L.push('      components.firstWhere((c) => c.typeName == root);');
  L.push('}');
  L.push('');

  L.push('/// 词表 —— 跨端一份真相（与 A2UI 那份同值，由 check-openui-catalog.mjs 钉着）。');
  for (const [key, values] of Object.entries(catalog.vocab)) {
    const name = VOCAB_CONST[key];
    if (!name) throw new Error('未登记的词表 ' + key);
    L.push('const List<String> ' + name + ' = <String>[');
    for (const v of values) L.push("  '" + v + "',");
    L.push('];');
  }
  L.push('');

  L.push('/// 本仓的 OpenUI 组件目录（两个业务组件，与 A2UI 那份同形）。');
  L.push('/// ⚠️ **不是 const** —— `S.oneOf(...)` 是方法调用 ⇒ ⇒ 进不了 const 表达式。');
  L.push('final OpenUiCatalog openUiCatalog = OpenUiCatalog(');
  L.push("  root: '" + catalog.root + "',");
  L.push('  components: <OpenUiComponentSpec>[');
  for (const c of catalog.components) {
    L.push('    OpenUiComponentSpec(');
    L.push("      typeName: '" + c.name + "',");
    L.push("      description: '" + c.description.replace(/'/g, "\\'") + "',");
    L.push('      props: <String, Schema>{');
    for (const p of c.props) {
      let expr = "S." + (p.type === 'string' ? 'string()' : p.type + '()');
      if (p.enum) {
        const cname = VOCAB_CONST[p.enum];
        expr = 'S.oneOf(' + cname + ')';
      }
      if (!p.required) expr += '.optional()';
      L.push("        '" + p.name + "': " + expr + ",");
    }
    L.push('      },');
    L.push('    ),');
  }
  L.push('  ],');
  L.push(');');
  L.push('');
  return L.join('\n') + '\n';
}

function main() {
  const check = process.argv.includes('--check');
  if (!existsSync(FIXTURE)) {
    console.error('判不了：真相文件不存在 ' + FIXTURE);
    process.exit(2);
  }
  let catalog;
  try {
    catalog = JSON.parse(readFileSync(FIXTURE, 'utf8'));
  } catch (e) {
    console.error('判不了：真相文件读不到/坏了 ' + FIXTURE + ' ⇒ ' + e.message);
    process.exit(2);
  }
  const dart = buildDart(catalog);
  const schema = JSON.stringify(buildLibrarySchema(catalog), null, 2) + '\n';
  const artifacts = [
    { path: DART_OUT, content: dart },
    { path: SCHEMA_OUT, content: schema },
  ];
  if (check) {
    let bad = 0;
    for (const a of artifacts) {
      const cur = existsSync(a.path) ? readFileSync(a.path, 'utf8') : null;
      if (cur !== a.content) {
        bad++;
        console.error('产物与真相不一致：' + a.path);
      }
    }
    if (bad) process.exit(1);
    console.log('✓ 两份产物与真相一致');
    return;
  }
  for (const a of artifacts) {
    mkdirSync(dirname(a.path), { recursive: true });
    writeFileSync(a.path, a.content, 'utf8');
    console.log('生成 ' + a.path);
  }
}

// ⚠️ **只有被直接执行时才跑** —— 漂移闸 import 这个文件（取两个生成函数）
// ⇒ ⇒ import 时不许跑 main（那会写文件）。
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
