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
import { normalizeEol } from './lib/eol.mjs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const FIXTURE = join(REPO_ROOT, 'fixtures', 'openui', 'catalog.json');
const DART_OUT = join(REPO_ROOT, 'shadow-mobile', 'lib', 'services', 'openui', 'openui_catalog.g.dart');
const SCHEMA_OUT = join(REPO_ROOT, 'fixtures', 'openui', 'library.schema.json');
const DART_SPEECH_OUT = join(REPO_ROOT, 'shadow-mobile', 'lib', 'services', 'openui', 'openui_speech.g.dart');
const DESKTOP_SPEECH_OUT = join(REPO_ROOT, 'shadow-desktop', 'src', 'lib', 'openui', 'speech.generated.ts');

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

/** TS 字符串字面量（JSON 的转义与 TS 兼容）。 */
function tsStr(s) {
  return JSON.stringify(String(s));
}

/** Dart 字符串字面量（⚠️ Dart 的插值是 $ ⇒ ⇒ 必须转义；单引号与反斜杠同理）。 */
function dartStr(s) {
  const out = [];
  for (const ch of String(s)) {
    if (ch === '\\') out.push('\\\\');
    else if (ch === "'") out.push("\\'");
    else if (ch === '$') out.push('\\$');
    else if (ch === '\n') out.push('\\n');
    else if (ch === '\r') out.push('\\r');
    else out.push(ch);
  }
  return "'" + out.join('') + "'";
}

/** 一张「语种 ⇒ 文本」的小表 ⇒ 两端各自的字面量。 */
function localeEntries(byLocale, quote) {
  return Object.entries(byLocale ?? {})
    .map(([locale, text]) => quote(locale) + ': ' + quote(text))
    .join(', ');
}
/**
 * 桌面端那份（生成物）—— 朗读口径的 **TS 投影**。
 *
 * ⚠️ **生成物不是真相** —— 真相是 fixtures/openui/catalog.json 的 speech 一节。
 * ⚠️ **不进模型**（模型看的只是组件签名）⇒ ⇒ 它只管「这段程序怎么念给人听」。
 */
export function buildDesktopSpeech(catalog) {
  const speech = catalog.speech;
  if (!speech) return null;
  const L = [];
  L.push('// ============================================================');
  L.push('// Shadow OpenUI Lang 朗读口径 —— 由 scripts/gen-openui-catalog.mjs 生成');
  L.push('// 请勿手改。改 fixtures/openui/catalog.json 后重新运行：');
  L.push('//     node scripts/gen-openui-catalog.mjs');
  L.push('// 另见：scripts/check-openui-catalog.mjs（漂移闸）');
  L.push('// ============================================================');
  L.push('');
  L.push('/** 一个朗读槽位 —— 「这个组件的哪一格、怎么念」。 */');
  L.push('export type OpenUiSpeechSlot =');
  L.push("  | { kind: 'text'; prop: string }");
  L.push("  | { kind: 'enum'; prop: string; vocab: string; label: Record<string, string> };");
  L.push('');
  L.push('/** 一个组件的朗读槽位表。 */');
  L.push('export interface OpenUiSpeechComponent {');
  L.push('  slots: OpenUiSpeechSlot[];');
  L.push('}');
  L.push('');
  L.push('/** 一个语种的拼句规矩（怎么分段、怎么收尾）。 */');
  L.push('export interface OpenUiSpeechLocale {');
  L.push('  /** 段与段之间。 */');
  L.push('  join: string;');
  L.push('  /** 整句收尾。 */');
  L.push('  end: string;');
  L.push('}');
  L.push('');
  L.push('/** 语种 ⇒ 拼句规矩（跨端一份真相）。 */');
  L.push('export const OPENUI_SPEECH_LOCALES: Record<string, OpenUiSpeechLocale> = {');
  for (const [locale, spec] of Object.entries(speech.locales ?? {})) {
    L.push('  ' + tsStr(locale) + ': { join: ' + tsStr(spec.join) + ', end: ' + tsStr(spec.end) + ' },');
  }
  L.push('};');
  L.push('');
  L.push('/** 兜底语种（内容语种不在上面那张表里时用这一档）。 */');
  L.push('export const OPENUI_SPEECH_FALLBACK_LOCALE = ' + tsStr(speech.fallbackLocale ?? 'en-US') + ';');
  L.push('');
  L.push('/** 组件名 ⇒ 它的朗读槽位表。 */');
  L.push('export const OPENUI_SPEECH_COMPONENTS: Record<string, OpenUiSpeechComponent> = {');
  for (const [name, spec] of Object.entries(speech.components ?? {})) {
    L.push('  ' + tsStr(name) + ': {');
    L.push('    slots: [');
    for (const slot of spec.slots ?? []) {
      if (slot.kind === 'text') {
        L.push("      { kind: 'text', prop: " + tsStr(slot.prop) + ' },');
      } else {
        L.push('      {');
        L.push("        kind: 'enum',");
        L.push('        prop: ' + tsStr(slot.prop) + ',');
        L.push('        vocab: ' + tsStr(slot.vocab) + ',');
        L.push('        label: { ' + localeEntries(slot.label, tsStr) + ' },');
        L.push('      },');
      }
    }
    L.push('    ],');
    L.push('  },');
  }
  L.push('};');
  L.push('');
  L.push('/** 词表名 ⇒ 档位 ⇒ 语种 ⇒ 念出来的那句话。 */');
  L.push('export const OPENUI_SPEECH_LABELS: Record<string, Record<string, Record<string, string>>> = {');
  for (const [vocab, values] of Object.entries(speech.labels ?? {})) {
    L.push('  ' + tsStr(vocab) + ': {');
    for (const [value, byLocale] of Object.entries(values)) {
      L.push('    ' + tsStr(value) + ': { ' + localeEntries(byLocale, tsStr) + ' },');
    }
    L.push('  },');
  }
  L.push('};');
  L.push('');
  return L.join('\n') + '\n';
}

/**
 * 移动端那份（生成物）—— 朗读口径的 **Dart 投影**。
 *
 * ⚠️ 与桌面端那份**逐字同源**（同一份真相、同一个生成器）⇒ ⇒ 两端不许各写各的。
 */
export function buildDartSpeech(catalog) {
  const speech = catalog.speech;
  if (!speech) return null;
  const L = [];
  L.push('// ============================================================');
  L.push('// Shadow OpenUI Lang 朗读口径 —— 由 scripts/gen-openui-catalog.mjs 生成');
  L.push('// 请勿手改。改 fixtures/openui/catalog.json 后重新运行：');
  L.push('//     node scripts/gen-openui-catalog.mjs');
  L.push('// 另见：scripts/check-openui-catalog.mjs（漂移闸）');
  L.push('// ============================================================');
  L.push('');
  L.push('/// 一个朗读槽位 —— 「这个组件的哪一格、怎么念」。');
  L.push('class OpenUiSpeechSlot {');
  L.push('  const OpenUiSpeechSlot.text(this.prop)');
  L.push('      : vocab = null,');
  L.push('        label = const <String, String>{};');
  L.push('');
  L.push('  /// ⚠️ 名字里带 enumSlot 而不是 enum —— enum 是 Dart 的保留字。');
  L.push('  const OpenUiSpeechSlot.enumSlot(this.prop, this.vocab, this.label);');
  L.push('');
  L.push('  /// 组件的哪一格。');
  L.push('  final String prop;');
  L.push('');
  L.push('  /// 这一格是词表值时，词表的名字（null ⇒ 这一格是自由文本）。');
  L.push('  final String? vocab;');
  L.push('');
  L.push('  /// 这一格念出来时的前缀（按语种）。');
  L.push('  final Map<String, String> label;');
  L.push('');
  L.push('  /// 这一格是不是自由文本。');
  L.push('  bool get isText => vocab == null;');
  L.push('}');
  L.push('');
  L.push('/// 一个组件的朗读槽位表。');
  L.push('class OpenUiSpeechComponent {');
  L.push('  const OpenUiSpeechComponent(this.slots);');
  L.push('');
  L.push('  final List<OpenUiSpeechSlot> slots;');
  L.push('}');
  L.push('');
  L.push('/// 一个语种的拼句规矩（怎么分段、怎么收尾）。');
  L.push('class OpenUiSpeechLocale {');
  L.push('  const OpenUiSpeechLocale(this.join, this.end);');
  L.push('');
  L.push('  final String join;');
  L.push('  final String end;');
  L.push('}');
  L.push('');
  L.push('/// 语种 ⇒ 拼句规矩（跨端一份真相）。');
  L.push('const Map<String, OpenUiSpeechLocale> openUiSpeechLocales =');
  L.push('    <String, OpenUiSpeechLocale>{');
  for (const [locale, spec] of Object.entries(speech.locales ?? {})) {
    L.push('  ' + dartStr(locale) + ': OpenUiSpeechLocale(' + dartStr(spec.join) + ', ' + dartStr(spec.end) + '),');
  }
  L.push('};');
  L.push('');
  L.push('/// 兜底语种（内容语种不在上面那张表里时用这一档）。');
  L.push('const String openUiSpeechFallbackLocale = ' + dartStr(speech.fallbackLocale ?? 'en-US') + ';');
  L.push('');
  L.push('/// 组件名 ⇒ 它的朗读槽位表。');
  L.push('const Map<String, OpenUiSpeechComponent> openUiSpeechComponents =');
  L.push('    <String, OpenUiSpeechComponent>{');
  for (const [name, spec] of Object.entries(speech.components ?? {})) {
    L.push('  ' + dartStr(name) + ': OpenUiSpeechComponent(<OpenUiSpeechSlot>[');
    for (const slot of spec.slots ?? []) {
      if (slot.kind === 'text') {
        L.push('    OpenUiSpeechSlot.text(' + dartStr(slot.prop) + '),');
      } else {
        L.push('    OpenUiSpeechSlot.enumSlot(');
        L.push('      ' + dartStr(slot.prop) + ',');
        L.push('      ' + dartStr(slot.vocab) + ',');
        L.push('      <String, String>{' + localeEntries(slot.label, dartStr) + '},');
        L.push('    ),');
      }
    }
    L.push('  ]),');
  }
  L.push('};');
  L.push('');
  L.push('/// 词表名 ⇒ 档位 ⇒ 语种 ⇒ 念出来的那句话。');
  L.push('const Map<String, Map<String, Map<String, String>>> openUiSpeechLabels =');
  L.push('    <String, Map<String, Map<String, String>>>{');
  for (const [vocab, values] of Object.entries(speech.labels ?? {})) {
    L.push('  ' + dartStr(vocab) + ': <String, Map<String, String>>{');
    for (const [value, byLocale] of Object.entries(values)) {
      L.push('    ' + dartStr(value) + ': <String, String>{' + localeEntries(byLocale, dartStr) + '},');
    }
    L.push('  },');
  }
  L.push('};');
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
  const desktopSpeech = buildDesktopSpeech(catalog);
  const dartSpeech = buildDartSpeech(catalog);
  if (!desktopSpeech || !dartSpeech) {
    console.error('判不了：真相里没有 speech 一节 ⇒ ⇒ 朗读口径没定义（不许默默跳过）');
    process.exit(2);
  }
  const artifacts = [
    { path: DART_OUT, content: dart },
    { path: SCHEMA_OUT, content: schema },
    { path: DART_SPEECH_OUT, content: dartSpeech },
    { path: DESKTOP_SPEECH_OUT, content: desktopSpeech },
  ];
  if (check) {
    let bad = 0;
    for (const a of artifacts) {
      const cur = existsSync(a.path) ? readFileSync(a.path, 'utf8') : null;
      // ⚠️ **比对前归一行尾**（scripts/lib/eol.mjs）—— 工作树的行尾取决于
      // checkout（Windows autocrlf ⇒ CRLF）⇒ ⇒ 不归一 ⇒ ⇒ **同一个 commit
      // 在两台机器上结论相反** ⇒ ⇒ 那是**假绿／假红**，不是判据。
      if (normalizeEol(cur) !== normalizeEol(a.content)) {
        bad++;
        console.error('产物与真相不一致：' + a.path);
      }
    }
    if (bad) process.exit(1);
    console.log('✓ 四份产物与真相一致');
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
