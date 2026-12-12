#!/usr/bin/env node
/**
 * **移动端 ASR 契约的跨语言闸** —— Dart 与 Kotlin 两端必须**逐字对齐**。
 * ============================================================================
 *
 * ## 为什么要有这道闸
 *
 * 「识别」下沉到原生侧之后 ⇒ ⇒ **同一份 ASR 契约有了两处实现**：
 *
 *   Dart   ：shadow-mobile/lib/asr_engine.dart          （给 Flutter 那一侧用）
 *   Kotlin ：.../shadow/assistant/ShadowAsrWire.kt      （给原生识别服务用）
 *
 * ⇒ ⇒ 两处各写各的 ⇒ ⇒ 漂了**没有任何编译器会告诉你**
 * ⇒ ⇒ 而漂了的后果**全是静悄悄的**：
 *
 * - 端点路径漂了 ⇒ ⇒ 原生那侧打**别的路由** ⇒ ⇒ 404 ⇒ ⇒ 「转写失败」；
 * - 门头名漂了 ⇒ ⇒ 端脑**不开门** ⇒ ⇒ 401 ⇒ ⇒ 界面说「没连上」；
 * - 响应字段漂了 ⇒ ⇒ 200 ＋ 空文本 ⇒ ⇒ 「端脑回了空转写」
 *   ⇒ ⇒ **失败长得像成功**（用户以为影没听见，其实是压根没解析到）。
 *
 * ⇒ ⇒ 所以要有闸。
 *
 * ## 闸抓什么（九条）
 *
 *   ❶ 端点路径逐字相同；
 *   ❷ 两个门头名（X-Shadow-Key / X-Admin-Token）逐字相同；
 *   ❸ Content-Type 头名 ＋ application/json 值逐字相同；
 *   ❹ 请求体字段名（audio / lobe）逐字相同；
 *   ❺ 响应字段名（text）逐字相同；
 *   ❻ WAV 参数（16000 / 1 / 16）逐字相同；
 *   ❼ 失败归因的三个令牌 ＋ **判定次序**逐字相同；
 *   ❽ 两端都**不许**在请求体里带 model（端脑自己按能力页那一档解析）；
 *   ❾ 同一族失败，两端说**同一句话**。
 *
 * ## 防假绿
 *
 * **一个文件都没读到 / 锚点变了 ⇒ ⇒ 退出码 2，不是 0**
 * ⇒ ⇒ 「没红」不等于「没问题」。
 * 探测器自己先跑一遍 --self-test（**合成样本** ⇒ ⇒ 不依赖仓里文件当前的状态）
 * ⇒ ⇒ 探测器坏了 ⇒ ⇒ 退出码 2。
 *
 * ## 用法
 *
 *     node scripts/check-mobile-asr-contract.mjs
 *     node scripts/check-mobile-asr-contract.mjs --self-test
 */
import { readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');

export const RULE_COUNT = 9;

/**
 * **同一族失败，两端说的「同一句话」** —— ❾ 钉住的就是这三串。
 *
 * ⚠️ 为什么连中文句子都要钉：「没装引擎」与「那枚没注册」是**两件不同的事**
 * ⇒ ⇒ 说成同一句 ⇒ ⇒ 用户只会去查错的那一头 ⇒ ⇒ 那比报错更糟。
 */
export const REASON_NO_ENGINE =
  '这台大脑还没装语音识别引擎 —— 可以添加云供应商，或下载一个本地模型';
export const REASON_MODEL_NOT =
  '配的那枚语音识别模型还没注册 —— 换一个能用的（添加云供应商，或下载一个本地模型）';
export const REASON_HTTP_PREFIX = '转写失败（HTTP ';

function pathsFor(root) {
  return {
    dart: join(root, 'shadow-mobile', 'lib', 'asr_engine.dart'),
    kotlin: join(
      root,
      'shadow-mobile',
      'android',
      'app',
      'src',
      'main',
      'kotlin',
      'com',
      'ibloc',
      'shadow',
      'assistant',
      'ShadowAsrWire.kt',
    ),
  };
}

function readText(p) {
  try {
    return readFileSync(p, 'utf8');
  } catch {
    return null;
  }
}

// ── 解析：只认**代码位**的形状 ────────────────────────────────

/** Dart 那一侧的事实。 */
export function parseDart(text) {
  const src = String(text || '');
  const literals = new Set();
  const re = /'([^'\r\n]*)'/g;
  let m;
  while ((m = re.exec(src)) !== null) literals.add(m[1]);
  return {
    text: src,
    literals,
    endpoint: (src.match(/_postBytes\('([^']+)'/) || [])[1] || null,
    contentType: (src.match(/'Content-Type':\s*'([^']+)'/) || [])[1] || null,
    sampleRate: (src.match(/int sampleRate = (\d+)/) || [])[1] || null,
    channels: (src.match(/int channels = (\d+)/) || [])[1] || null,
    bitsPerSample: (src.match(/int bitsPerSample = (\d+)/) || [])[1] || null,
    orderNoEngine: src.indexOf("body.contains('NoRegisteredModel')"),
    orderModelNot: src.indexOf("body.contains('ModelNotRegistered')"),
    bodyHasAudio: /'audio':\s*base64Encode/.test(src),
    bodyHasModel: /'model'\s*:/.test(src),
    readsText: /data\['text'\]/.test(src),
  };
}

/** Kotlin 那一侧的事实。 */
export function parseKotlin(text) {
  const src = String(text || '');
  const strings = new Map();
  const reStr = /const val (\w+)\s*=\s*"([^"]*)"/g;
  let m;
  while ((m = reStr.exec(src)) !== null) strings.set(m[1], m[2]);
  const numbers = new Map();
  const reNum = /const val (\w+)\s*=\s*(\d+)/g;
  while ((m = reNum.exec(src)) !== null) numbers.set(m[1], m[2]);
  return {
    text: src,
    strings,
    numbers,
    orderNoEngine: src.indexOf('body.contains(TOKEN_NO_REGISTERED_MODEL)'),
    orderModelNot: src.indexOf('body.contains(TOKEN_MODEL_NOT_REGISTERED)'),
    bodyHasModel: /FIELD_MODEL/.test(src),
  };
}

// ── 判定 ──────────────────────────────────────────────────────

export function checkFacts(f) {
  const findings = [];
  const block = (rule, msg) => findings.push({ rule, level: 'block', msg });
  const d = f.dart;
  const k = f.kotlin;

  // ── ❶ 端点路径 ───────────────────────────────────────────
  const ktEndpoint = k.strings.get('ENDPOINT_PATH');
  if (!d.endpoint || !ktEndpoint) {
    block('R1', '读不到端点路径（Dart 的 _postBytes / Kotlin 的 ENDPOINT_PATH）⇒ ⇒ 这一族整条调不动。');
  } else if (d.endpoint !== ktEndpoint) {
    block('R1', '端点路径对不上：Dart ' + d.endpoint + ' / Kotlin ' + ktEndpoint + ' ⇒ ⇒ 原生那侧会打别的路由 ⇒ ⇒ 404 ⇒ ⇒ 「转写失败」。');
  }

  // ── ❷ 两个门头名 ─────────────────────────────────────────
  const doors = [
    ['HEADER_SHADOW_KEY', 'X-Shadow-Key'],
    ['HEADER_ADMIN_TOKEN', 'X-Admin-Token'],
  ];
  for (const pair of doors) {
    const ktName = pair[0];
    const expected = pair[1];
    const kv = k.strings.get(ktName);
    if (kv === undefined) {
      block('R2', 'Kotlin 侧缺 ' + ktName + ' ⇒ ⇒ 那一格读不到。');
      continue;
    }
    if (kv !== expected) {
      block('R2', 'Kotlin 的 ' + ktName + ' = ' + kv + ' / 应当是 ' + expected + ' ⇒ ⇒ 两端敲的门不一样。');
    }
    if (!d.literals.has(expected)) {
      block('R2', 'Dart 那一侧没有门头 ' + expected + ' ⇒ ⇒ 端脑不开门 ⇒ ⇒ 401 ⇒ ⇒ 界面说「没连上」。');
    }
  }

  // ── ❸ Content-Type ───────────────────────────────────────
  {
    const kName = k.strings.get('HEADER_CONTENT_TYPE');
    const kVal = k.strings.get('CONTENT_TYPE_JSON');
    if (!kName || !kVal) {
      block('R3', 'Kotlin 侧缺 Content-Type 那两个常量 ⇒ ⇒ 请求体格式说不清。');
    } else {
      if (!d.literals.has(kName)) block('R3', 'Content-Type 头名对不上（Dart 没有 ' + kName + '）。');
      if (!d.literals.has(kVal)) block('R3', 'Content-Type 的值对不上（Dart 没有 ' + kVal + '）。');
      if (d.contentType !== kVal) {
        block('R3', 'Dart 实际发的是 ' + d.contentType + ' / Kotlin 声明的是 ' + kVal + ' ⇒ ⇒ 请求体可能压根解不开。');
      }
    }
  }

  // ── ❹ 请求体字段 ─────────────────────────────────────────
  {
    const audio = k.strings.get('FIELD_AUDIO');
    const lobe = k.strings.get('FIELD_LOBE');
    if (!audio || !lobe) {
      block('R4', 'Kotlin 侧缺请求体字段常量 ⇒ ⇒ 请求体说不清。');
    } else {
      if (!d.literals.has(audio)) block('R4', '请求体的 ' + audio + ' 字段对不上（Dart 没有它）。');
      if (!d.literals.has(lobe)) block('R4', '请求体的 ' + lobe + ' 字段对不上（Dart 没有它）。');
      if (!d.bodyHasAudio) block('R4', 'Dart 那一侧不像是把 WAV 的 base64 放进 ' + audio + ' ⇒ ⇒ 契约漂了。');
    }
  }

  // ── ❺ 响应字段 ───────────────────────────────────────────
  {
    const t = k.strings.get('FIELD_TEXT');
    if (!t) {
      block('R5', 'Kotlin 侧缺响应字段常量 FIELD_TEXT。');
    } else {
      if (!d.literals.has(t)) {
        block('R5', '响应字段对不上：Dart 没有 ' + t + ' ⇒ ⇒ 200 ＋ 空文本 ⇒ ⇒ **失败长得像成功**。');
      }
      if (!d.readsText) block('R5', 'Dart 那一侧不像是从 ' + t + ' 取文本。');
    }
  }

  // ── ❻ WAV 参数 ───────────────────────────────────────────
  {
    const params = [
      ['SAMPLE_RATE', 'sampleRate'],
      ['CHANNELS', 'channels'],
      ['BITS_PER_SAMPLE', 'bitsPerSample'],
    ];
    for (const pair of params) {
      const ktName = pair[0];
      const dartKey = pair[1];
      const kv = k.numbers.get(ktName);
      const dv = d[dartKey];
      if (kv === undefined || dv === null) {
        block('R6', '读不到 ' + ktName + ' / ' + dartKey + ' ⇒ ⇒ WAV 参数判不了。');
        continue;
      }
      if (String(kv) !== String(dv)) {
        block('R6', 'WAV 参数对不上：' + ktName + ' = ' + kv + ' / Dart ' + dartKey + ' = ' + dv + ' ⇒ ⇒ 两端装出来的 WAV 头不一样 ⇒ ⇒ 上游可能不认。');
      }
    }
  }

  // ── ❼ 失败令牌 ＋ 判定次序 ───────────────────────────────
  {
    const tokens = [
      ['TOKEN_NO_REGISTERED_MODEL', 'NoRegisteredModel'],
      ['TOKEN_REGISTER_AT_LEAST_ONE', 'register at least one ASR model'],
      ['TOKEN_MODEL_NOT_REGISTERED', 'ModelNotRegistered'],
    ];
    for (const pair of tokens) {
      const ktName = pair[0];
      const literal = pair[1];
      const kv = k.strings.get(ktName);
      if (kv === undefined) {
        block('R7', 'Kotlin 侧缺令牌 ' + ktName + '。');
        continue;
      }
      if (kv !== literal) {
        block('R7', 'Kotlin 的 ' + ktName + ' = ' + kv + ' / 应当是 ' + literal + '。');
      }
      if (!d.literals.has(literal)) {
        block('R7', 'Dart 那一侧没有令牌 ' + literal + ' ⇒ ⇒ 同一族失败两端归不到同一档。');
      }
    }
    if (d.orderNoEngine < 0 || d.orderModelNot < 0 || k.orderNoEngine < 0 || k.orderModelNot < 0) {
      block('R7', '读不到失败归因的**判定次序**（锚点变了）⇒ ⇒ 判不了。');
    } else if (!(d.orderNoEngine < d.orderModelNot) || !(k.orderNoEngine < k.orderModelNot)) {
      block('R7', '失败归因的判定次序对不上 ⇒ ⇒ 两个令牌同时出现时两端会归到**不同的族**。');
    }
  }

  // ── ❽ 不许带 model ───────────────────────────────────────
  if (d.bodyHasModel) {
    block('R8', 'Dart 那一侧在请求体里带了 model ⇒ ⇒ 端脑不再按能力页那一档解析 ⇒ ⇒ 客户端在猜模型。');
  }
  if (k.bodyHasModel) {
    block('R8', 'Kotlin 那一侧在请求体里带了 model ⇒ ⇒ 同上。');
  }

  // ── ❾ 同一族失败说同一句话 ───────────────────────────────
  {
    const sentences = [
      ['还没装引擎', REASON_NO_ENGINE],
      ['那枚没注册', REASON_MODEL_NOT],
      ['真失败', REASON_HTTP_PREFIX],
    ];
    for (const pair of sentences) {
      const what = pair[0];
      const s = pair[1];
      if (!d.text.includes(s)) block('R9', 'Dart 那一侧没有「' + what + '」那一句话 ⇒ ⇒ 两端说法不同。');
      if (!k.text.includes(s)) block('R9', 'Kotlin 那一侧没有「' + what + '」那一句话 ⇒ ⇒ 两端说法不同。');
    }
  }

  return findings;
}

// ── 合成样本（自检用 ⇒ ⇒ 不依赖仓里文件当前的状态）───────────────

function fixtureSources() {
  const dart = [
    "class AsrEngine {",
    "  Future<http.Response> _postBytes(",
    "    String path,",
    "    Map<String, dynamic> body,",
    "  ) async {",
    "    return _http.post(",
    "      Uri.parse('http://127.0.0.1:1' + path),",
    "      headers: {",
    "        'Content-Type': 'application/json',",
    "        ...doorHeaders(),",
    "      },",
    "      body: json.encode(body),",
    "    );",
    "  }",
    "",
    "  static Map<String, String> doorHeaders() {",
    "    final h = <String, String>{};",
    "    final shadow = 'X-Shadow-Key';",
    "    final admin = 'X-Admin-Token';",
    "    return h;",
    "  }",
    "",
    "  static Uint8List pcmToWav(",
    "    Uint8List pcm, {",
    "    int sampleRate = 16000,",
    "    int channels = 1,",
    "    int bitsPerSample = 16,",
    "  }) {",
    "    return Uint8List(0);",
    "  }",
    "",
    "  Future<void> transcribe(Uint8List pcm, {String? lobe}) async {",
    "    final response = await _postBytes('/api/telencephalon/voice/transcribe', body);",
    "    final body = <String, dynamic>{",
    "      'audio': base64Encode(wav),",
    "    };",
    "    if (lobe != null && lobe.isNotEmpty) body['lobe'] = lobe;",
    "    final data = json.decode(response.body) as Map<String, dynamic>;",
    "    final text = (data['text'] as String?)?.trim();",
    "  }",
    "}",
    "",
    "AsrFailure classifyAsrFailure({required int status, required String body}) {",
    "  if (body.contains('NoRegisteredModel') ||",
    "      body.contains('register at least one ASR model')) {",
    "    return AsrFailure('这台大脑还没装语音识别引擎 —— 可以添加云供应商，或下载一个本地模型');",
    "  }",
    "  if (body.contains('ModelNotRegistered')) {",
    "    return AsrFailure('配的那枚语音识别模型还没注册 —— 换一个能用的（添加云供应商，或下载一个本地模型）');",
    "  }",
    "  return AsrFailure('转写失败（HTTP $status）');",
    "}",
  ].join('\n');
  const kotlin = [
    "object ShadowAsrWire {",
    '    const val ENDPOINT_PATH = "/api/telencephalon/voice/transcribe"',
    '    const val HEADER_CONTENT_TYPE = "Content-Type"',
    '    const val HEADER_SHADOW_KEY = "X-Shadow-Key"',
    '    const val HEADER_ADMIN_TOKEN = "X-Admin-Token"',
    '    const val CONTENT_TYPE_JSON = "application/json"',
    '    const val FIELD_AUDIO = "audio"',
    '    const val FIELD_LOBE = "lobe"',
    '    const val FIELD_TEXT = "text"',
    "    const val SAMPLE_RATE = 16000",
    "    const val CHANNELS = 1",
    "    const val BITS_PER_SAMPLE = 16",
    '    const val TOKEN_NO_REGISTERED_MODEL = "NoRegisteredModel"',
    '    const val TOKEN_REGISTER_AT_LEAST_ONE = "register at least one ASR model"',
    '    const val TOKEN_MODEL_NOT_REGISTERED = "ModelNotRegistered"',
    "",
    "    fun classifyFailure(status: Int, body: String): String {",
    '        if (body.contains(TOKEN_NO_REGISTERED_MODEL)) { return "no-engine" }',
    '        if (body.contains(TOKEN_MODEL_NOT_REGISTERED)) { return "model-not" }',
    '        return "failed"',
    "    }",
    "",
    "    fun reasonFor(kind: String, status: Int): String = when (kind) {",
    '        "no-engine" -> "这台大脑还没装语音识别引擎 —— 可以添加云供应商，或下载一个本地模型"',
    '        "model-not" -> "配的那枚语音识别模型还没注册 —— 换一个能用的（添加云供应商，或下载一个本地模型）"',
    '        else -> "转写失败（HTTP $status）"',
    "    }",
    "}",
  ].join('\n');
  return { dart, kotlin };
}

function selfTest() {
  const base = fixtureSources();
  const facts = parseAll(base);
  if (!facts) {
    console.error('自检失败：合成样本解析不出来（探测器坏了）');
    return 2;
  }
  // ⚠️ **先自证「样本本身是绿的」** ⇒ ⇒ 否则下面的变异全是空转。
  const clean = checkFacts(facts).filter((p) => p.level === 'block');
  if (clean.length !== 0) {
    console.error(
      '自检失败：合成样本本该是绿的，却抓到 ' + clean.length + ' 条 ⇒ ' + clean[0].msg,
    );
    return 2;
  }
  const cases = [
    ['R1', '端点漂了（Dart 改了一处）', { dart: base.dart.replace("/api/telencephalon/voice/transcribe", "/api/telencephalon/voice/transcribe2") }],
    ['R2', '门头漂了（Kotlin 改了一处）', { kotlin: base.kotlin.replace('const val HEADER_SHADOW_KEY = "X-Shadow-Key"', 'const val HEADER_SHADOW_KEY = "X-Shadow-Key-2"') }],
    ['R3', 'Content-Type 的值漂了（Dart 改了一处）', { dart: base.dart.replace("'Content-Type': 'application/json',", "'Content-Type': 'application/json; charset=utf-8',") }],
    ['R4', '请求体字段漂了（Kotlin 改了一处）', { kotlin: base.kotlin.replace('const val FIELD_AUDIO = "audio"', 'const val FIELD_AUDIO = "sound"') }],
    ['R5', '响应字段漂了（Dart 改了一处）', { dart: base.dart.replace("data['text']", "data['result']") }],
    ['R6', 'WAV 参数漂了（Dart 改了一处）', { dart: base.dart.replace('int sampleRate = 16000,', 'int sampleRate = 8000,') }],
    ['R7', '失败令牌漂了（Dart 改了一处）', { dart: base.dart.replace("body.contains('NoRegisteredModel')", "body.contains('NoRegisteredModelX')") }],
    ['R7', '失败归因的次序漂了（Kotlin 改了一处）', { kotlin: base.kotlin.replace('if (body.contains(TOKEN_NO_REGISTERED_MODEL)) { return "no-engine" }', '@@A@@').replace('if (body.contains(TOKEN_MODEL_NOT_REGISTERED)) { return "model-not" }', 'if (body.contains(TOKEN_NO_REGISTERED_MODEL)) { return "no-engine" }').replace('@@A@@', 'if (body.contains(TOKEN_MODEL_NOT_REGISTERED)) { return "model-not" }') }],
    ['R8', '请求体里带了 model（Dart 改了一处）', { dart: base.dart.replace("'audio': base64Encode(wav),", "'audio': base64Encode(wav),\n      'model': 'x',") }],
    ['R9', '同一族失败说了不同的话（Kotlin 改了一处）', { kotlin: base.kotlin.replace('这台大脑还没装语音识别引擎 —— 可以添加云供应商，或下载一个本地模型', '这台大脑还没装语音识别引擎') }],
  ];
  for (const c of cases) {
    const expect = c[0];
    const label = c[1];
    const mutated = { dart: base.dart, kotlin: base.kotlin };
    if (c[2].dart) mutated.dart = c[2].dart;
    if (c[2].kotlin) mutated.kotlin = c[2].kotlin;
    const f = parseAll(mutated);
    if (!f) {
      console.error('自检失败：' + label + ' 的样本解析不出来');
      return 2;
    }
    const got = checkFacts(f).filter((p) => p.level === 'block');
    if (got.length === 0) {
      console.error('自检失败：' + label + ' 应当被抓到，却没抓到');
      return 2;
    }
    const rules = Array.from(new Set(got.map((p) => p.rule))).sort();
    if (rules.indexOf(expect) < 0) {
      console.error('自检失败：' + label + ' 应当被 [' + expect + '] 抓到，却只抓到 [' + rules.join(',') + ']');
      return 2;
    }
    console.log('  ✓ 样本：' + label + ' ⇒ 抓到 ' + got.length + ' 条（' + rules.join(',') + '）');
  }
  console.log('自检全过（样本 ' + cases.length + '/' + cases.length + ' 条都被抓到）');
  return 0;
}

function parseAll(sources) {
  if (!sources) return null;
  return {
    dart: parseDart(sources.dart),
    kotlin: parseKotlin(sources.kotlin),
  };
}

function main() {
  let root = REPO;
  for (let i = 0; i < process.argv.length; i++) {
    if (process.argv[i] === '--root' && process.argv[i + 1]) {
      root = resolve(process.argv[i + 1]);
      i++;
    }
  }
  if (process.argv.includes('--self-test')) {
    process.exit(selfTest());
  }
  const paths = pathsFor(root);
  const sources = {};
  for (const key of Object.keys(paths)) {
    const t = readText(paths[key]);
    if (t === null) {
      console.error('读不到源文件 ⇒ ⇒ 退出码 2（不是「没问题」）');
      console.error('  缺：' + paths[key]);
      process.exit(2);
    }
    sources[key] = t;
  }
  const facts = parseAll(sources);
  if (!facts) {
    console.error('解析不出来（锚点变了？）⇒ ⇒ 退出码 2');
    process.exit(2);
  }
  console.log('· 端点：' + facts.dart.endpoint + ' / ' + facts.kotlin.strings.get('ENDPOINT_PATH'));
  console.log('· Dart 字面量 ' + facts.dart.literals.size + ' 个 / Kotlin 常量 ' + facts.kotlin.strings.size + ' 个');
  const findings = checkFacts(facts);
  const blocks = findings.filter((p) => p.level === 'block');
  if (blocks.length > 0) {
    console.error('');
    console.error('❌ 移动端 ASR 契约的两端对不上：');
    for (const b of blocks) console.error('  [' + b.rule + '] ' + b.msg);
    process.exit(1);
  }
  console.log('');
  console.log('✔ 移动端 ASR 契约的两端逐字对齐（判据 ' + RULE_COUNT + '/' + RULE_COUNT + '）');
  process.exit(0);
}

main();
