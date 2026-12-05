#!/usr/bin/env node
/**
 * **移动端 Intent 快捷路径的契约闸** —— Dart 与 Kotlin 两端必须**逐字对齐**。
 * ============================================================================
 *
 * ## 为什么要有这道闸
 *
 * 这一族（发邮件 / 建联系人 / 建日程 / 地图 / Wi-Fi 设置）走的是一条**方法通道**
 * （`com.ibloc.shadow/intent_actions`）⇒ ⇒ 两端各写一份「动作名 + 参数名 +
 * 通道名」⇒ ⇒ **没有任何编译器**会告诉你它们对不上 ⇒ ⇒ 而对不上的后果
 * 是**静悄悄**的：
 *
 * - 动作名对不上 ⇒ ⇒ 原生那侧回 `unknown_action` ⇒ ⇒ 模型永远调不动；
 * - 通道名对不上 ⇒ ⇒ 整条能力**全废**（调用直接抛 MissingPluginException）；
 * - 参数名对不上 ⇒ ⇒ 原生读到 **null** ⇒ ⇒ 「发给谁」变成**空**
 *   ⇒ ⇒ 邮件 app 打开一张**没有收件人**的草稿（比报错更糟）。
 *
 * ⇒ ⇒ 这三类漂移在本仓**真的发生过**（㌇ 条 ⑧：全局动作只认 back/home，
 * 其余**静悄悄**变成「返回」）⇒ ⇒ 所以要有闸。
 *
 * ## 闸抓什么（六条）
 *
 *   ❶ **两端动作词表必须同一个集合**（多一个少一个都不行）；
 *   ❷ 两端的「全集列表」必须**等于**各自的常量集（登记了却没实现 ⇒ ⇒ 死代码）；
 *   ❸ **通道名**必须逐字相同（对不上 ⇒ ⇒ 整条能力全废）；
 *   ❹ **工具名与动作名一一对应**（`intent_<wire>`）；
 *   ❺ 每个动作都要有**执行面**（`capability_tools.dart` 里真的被调用）；
 *   ❻ **参数键双向对齐**（Dart 送的 ⊆ 原生读的，且原生读的 ⊆ Dart 送的）。
 *
 * ## 防假绿
 *
 * **一个文件都没读到 ⇒ 退出码 2，不是 0** ⇒ ⇒ 「没红」不等于「没问题」。
 * 探测器自己先跑一遍 `--self-test`（**合成样本** ⇒ ⇒ 不依赖仓里文件当前
 * 的状态）⇒ ⇒ 探测器坏了 ⇒ ⇒ 退出码 2。
 *
 * ## 用法
 *
 * ```bash
 * node scripts/check-mobile-intent-contract.mjs
 * node scripts/check-mobile-intent-contract.mjs --self-test
 * ```
 */
import { readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');

export const RULE_COUNT = 6;

/**
 * **模型侧参数名 → 原生侧参数名** 的已知改名。
 *
 * ⚠️ **为什么要有这张表**：模型说的是 ISO 字符串（`start` / `end`），
 * 而日历 Intent 的 extra 要的是**毫秒时间戳**（`beginTime` / `endTime`）
 * ⇒ ⇒ Dart 那一侧把它转成 `start_ms` / `end_ms` ⇒ ⇒ 于是「同一件事」
 * 在两端**名字不一样** ⇒ ⇒ 若不把这对改名**写明**，闸就会把它判成漂移。
 *
 * ⚠️ **这张表是「白名单」而不是「豁免」** ⇒ ⇒ 表外的任何改名都会被判红
 * ⇒ ⇒ 加一条改名必须**先想清楚**：它是不是一次**静悄悄丢值**。
 */
export const PARAM_RENAMES = {
  start: 'start_ms',
  end: 'end_ms',
};

function pathsFor(root) {
  return {
    dartOps: join(
      root,
      'shadow-mobile',
      'lib',
      'services',
      'capabilities',
      'intent_ops.dart',
    ),
    dartTools: join(
      root,
      'shadow-mobile',
      'lib',
      'services',
      'capabilities',
      'capability_tools.dart',
    ),
    dartRegistry: join(
      root,
      'shadow-mobile',
      'lib',
      'services',
      'client_tools',
      'client_tool_registry.dart',
    ),
    ktBridge: join(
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
      'intent',
      'IntentActionBridge.kt',
    ),
    ktMain: join(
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
      'MainActivity.kt',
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

// ── 解析：各只认**代码位**的形状（注释里的话不算）──────────────────

/** Dart 的动作词表（`IntentActions` 那个类里的常量 ＋ 全集列表）。 */
export function parseDartActions(text) {
  const start = String(text || '').indexOf('class IntentActions');
  if (start < 0) return null;
  const end = String(text).indexOf('class IntentActionOutcome', start);
  if (end < 0) return null;
  const body = String(text).slice(start, end);
  const map = new Map();
  const re = /static const String (\w+)\s*=\s*'([a-z0-9_]+)';/g;
  let m;
  while ((m = re.exec(body)) !== null) map.set(m[1], m[2]);
  const listMatch = body.match(/static const List<String> all = <String>\[([\s\S]*?)\];/);
  const list = [];
  if (listMatch) {
    const re2 = /^\s*(\w+),?\s*$/gm;
    let m2;
    while ((m2 = re2.exec(listMatch[1])) !== null) list.push(m2[1]);
  }
  return { map, list, hasList: !!listMatch };
}

/** Kotlin 的动作词表（`const val ACTION_*` ＋ `ACTIONS` 列表）。 */
export function parseKotlinActions(text) {
  const src = String(text || '');
  const map = new Map();
  const re = /const val (ACTION_\w+)\s*=\s*"([a-z0-9_]+)"/g;
  let m;
  while ((m = re.exec(src)) !== null) map.set(m[1], m[2]);
  const listMatch = src.match(/val ACTIONS: List<String> = listOf\(([\s\S]*?)\n    \)/);
  const list = [];
  if (listMatch) {
    const re2 = /ACTION_\w+/g;
    let m2;
    while ((m2 = re2.exec(listMatch[1])) !== null) list.push(m2[0]);
  }
  return { map, list, hasList: !!listMatch };
}

/** 通道名（Dart 的 MethodChannel ＋ Kotlin MainActivity 的常量）。 */
export function parseChannels(dartOpsText, ktMainText) {
  const dart =
    (String(dartOpsText || '').match(/MethodChannel\(\s*'([^']+)'/) || [])[1] || null;
  const kt =
    (String(ktMainText || '').match(
      /INTENT_ACTIONS_CHANNEL\s*=\s*"([^"]+)"/,
    ) || [])[1] || null;
  return { dart, kt };
}

/** 注册表里的工具名（`intent_*`）。 */
export function parseToolNames(text) {
  const out = new Set();
  const re = /name:\s*'(intent_[a-z0-9_]+)'/g;
  let m;
  const src = String(text || '');
  while ((m = re.exec(src)) !== null) out.add(m[1]);
  return out;
}

/** Dart 侧这一族送的参数键（模型侧的名字 ＋ 参数表字面量里的键）。 */
export function parseDartParamKeys(text) {
  const src = String(text || '');
  const startMark = '// ── 快捷动作（Intent 交接）';
  const endMark = '/// 执行前确认**无障碍服务**已开启。';
  const s = src.indexOf(startMark);
  const e = src.indexOf(endMark);
  if (s < 0 || e < 0 || e <= s) return null;
  const slice = src.slice(s, e);
  const keys = new Set();
  let m;
  const re1 = /args\['(\w+)'\]/g;
  while ((m = re1.exec(slice)) !== null) keys.add(m[1]);
  const re2 = /_optText\(args,\s*'(\w+)'\)/g;
  while ((m = re2.exec(slice)) !== null) keys.add(m[1]);
  // ⚠️ **参数表字面量** —— 跟在 `IntentActions.<const>` 之后的那一段
  // ⇒ ⇒ 这样才不会把「返回结果里的键」（dispatched / action / note）算进去。
  const re3 = /IntentActions\.(\w+)/g;
  while ((m = re3.exec(slice)) !== null) {
    const brace = slice.indexOf('{', m.index);
    if (brace < 0) continue;
    const close = slice.indexOf('}', brace);
    if (close < 0) continue;
    const region = slice.slice(brace, close);
    const re4 = /'(\w+)':/g;
    let m4;
    while ((m4 = re4.exec(region)) !== null) keys.add(m4[1]);
  }
  return keys;
}

/** 原生侧读到的参数键。 */
export function parseKotlinParamKeys(text) {
  const out = new Set();
  const re = /params\["(\w+)"\]/g;
  let m;
  const src = String(text || '');
  while ((m = re.exec(src)) !== null) out.add(m[1]);
  return out;
}

/** 把 Dart 侧的键按**已知改名**折到原生侧的名字。 */
export function applyRenames(keys) {
  const out = new Set();
  for (const k of keys) {
    const renamed = Object.prototype.hasOwnProperty.call(PARAM_RENAMES, k)
      ? PARAM_RENAMES[k]
      : k;
    out.add(renamed);
  }
  return out;
}

// ── 判定 ──────────────────────────────────────────────────────────

export function checkFacts(f) {
  const findings = [];
  const block = (rule, msg) => findings.push({ rule, level: 'block', msg });

  const dartWires = new Set(f.dartActions.map.values());
  const ktWires = new Set(f.ktActions.map.values());

  // ── R1 两端动作词表一致 ──────────────────────────────────────
  const onlyDart = [...dartWires].filter((x) => !ktWires.has(x)).sort();
  const onlyKt = [...ktWires].filter((x) => !dartWires.has(x)).sort();
  if (onlyDart.length || onlyKt.length) {
    block(
      'R1',
      '两端的动作词表对不上：Dart 多 ' +
        (onlyDart.length ? onlyDart.join(', ') : '（无）') +
        ' / Kotlin 多 ' +
        (onlyKt.length ? onlyKt.join(', ') : '（无）') +
        ' ⇒ ⇒ 模型调的名字原生那边认不出（或反过来）⇒ ⇒ 那一族静悄悄调不动。',
    );
  }

  // ── R2 两端的「全集列表」== 各自的常量集 ─────────────────────
  const dartListWires = f.dartActions.list
    .map((n) => f.dartActions.map.get(n))
    .filter(Boolean);
  const ktListWires = f.ktActions.list
    .map((n) => f.ktActions.map.get(n))
    .filter(Boolean);
  const dartListSet = new Set(dartListWires);
  const dartConstSet = new Set(dartWires);
  if (
    !f.dartActions.hasList ||
    dartListSet.size !== dartConstSet.size ||
    [...dartConstSet].some((x) => !dartListSet.has(x))
  ) {
    block(
      'R2',
      'Dart 的「全集列表」与它的常量集对不上 ⇒ ⇒ 登记了却没实现（或实现了却没登记）⇒ ⇒ 死代码。',
    );
  }
  const ktListSet = new Set(ktListWires);
  const ktConstSet = new Set(ktWires);
  if (
    !f.ktActions.hasList ||
    ktListSet.size !== ktConstSet.size ||
    [...ktConstSet].some((x) => !ktListSet.has(x))
  ) {
    block(
      'R2',
      'Kotlin 的「全集列表」与它的常量集对不上 ⇒ ⇒ 登记了却没实现（或实现了却没登记）⇒ ⇒ 死代码。',
    );
  }

  // ── R3 通道名 ────────────────────────────────────────────────
  if (!f.channels.dart || !f.channels.kt) {
    block('R3', '读不到通道名（Dart 的 MethodChannel / Kotlin 的常量）⇒ ⇒ 这一族整条调不动。');
  } else if (f.channels.dart !== f.channels.kt) {
    block(
      'R3',
      '通道名对不上：Dart ' +
        f.channels.dart +
        ' / Kotlin ' +
        f.channels.kt +
        ' ⇒ ⇒ 调用直接抛 MissingPluginException ⇒ ⇒ 整条能力全废。',
    );
  }

  // ── R4 工具名与动作名一一对应 ────────────────────────────────
  const expectedTools = new Set([...dartWires].map((w) => 'intent_' + w));
  const actualTools = f.toolNames;
  const missingTools = [...expectedTools].filter((t) => !actualTools.has(t)).sort();
  const extraTools = [...actualTools].filter((t) => !expectedTools.has(t)).sort();
  if (missingTools.length || extraTools.length) {
    block(
      'R4',
      '工具名与动作名对不上：缺 ' +
        (missingTools.length ? missingTools.join(', ') : '（无）') +
        ' / 多 ' +
        (extraTools.length ? extraTools.join(', ') : '（无）') +
        ' ⇒ ⇒ 模型看到的工具名与实际转交的动作**不是一件事**。',
    );
  }

  // ── R5 每个动作都要有执行面 ──────────────────────────────────
  const missingImpl = [...f.dartActions.map.keys()].filter(
    (name) => !f.dartTools.includes('IntentActions.' + name),
  );
  if (missingImpl.length) {
    block(
      'R5',
      '这些动作在 capability_tools.dart 里**没有执行面**：' +
        missingImpl.join(', ') +
        ' ⇒ ⇒ 注册表里挂着它，点了却什么也不做（失败长得像成功）。',
    );
  }

  // ── R6 参数键双向对齐 ────────────────────────────────────────
  const dartKeys = applyRenames(f.dartParamKeys);
  const ktKeys = f.ktParamKeys;
  const ktOnly = [...ktKeys].filter((k) => !dartKeys.has(k)).sort();
  const dartOnly = [...dartKeys].filter((k) => !ktKeys.has(k)).sort();
  if (ktOnly.length) {
    block(
      'R6',
      '原生读了客户端**从不送**的那几格：' +
        ktOnly.join(', ') +
        ' ⇒ ⇒ 那一格永远是默认值 ⇒ ⇒ 静悄悄。',
    );
  }
  if (dartOnly.length) {
    block(
      'R6',
      '客户端送了原生**从不读**的那几格：' +
        dartOnly.join(', ') +
        ' ⇒ ⇒ 那一格被**静悄悄丢掉**（模型以为它传到了）。',
    );
  }

  return findings;
}

// ── 合成样本（自检用 ⇒ ⇒ 不依赖仓里文件当前的状态）───────────────

function fixtureSources() {
  const dartOps = [
    "class IntentActions {",
    "  const IntentActions._();",
    "  static const String sendEmail = 'send_email';",
    "  static const String createContact = 'create_contact';",
    "  static const String createCalendarEvent = 'create_calendar_event';",
    "  static const String showOnMap = 'show_on_map';",
    "  static const String openWifiSettings = 'open_wifi_settings';",
    "  static const List<String> all = <String>[",
    "    sendEmail,",
    "    createContact,",
    "    createCalendarEvent,",
    "    showOnMap,",
    "    openWifiSettings,",
    "  ];",
    "}",
    "",
    "class IntentActionOutcome {",
    "  const IntentActionOutcome({required this.ok});",
    "}",
    "",
    "class PlatformIntentOps {",
    "  static const MethodChannel channel = MethodChannel(",
    "    'com.ibloc.shadow/intent_actions',",
    "  );",
    "}",
  ].join('\n');
  const dartTools = [
    "  // ── 快捷动作（Intent 交接）──────────────────────────────────",
    "  Future<Object?> intentSendEmail(Map<String, dynamic> args) async {",
    "    final to = (args['to'] as String?)?.trim() ?? '';",
    "    final subject = _optText(args, 'subject');",
    "    return _runIntentAction(IntentActions.sendEmail, <String, dynamic>{",
    "      'to': to,",
    "      if (subject != null) 'subject': subject,",
    "    });",
    "  }",
    "  Future<Object?> intentCreateContact(Map<String, dynamic> args) async {",
    "    final name = (args['name'] as String?)?.trim() ?? '';",
    "    return _runIntentAction(IntentActions.createContact, <String, dynamic>{",
    "      'name': name,",
    "    });",
    "  }",
    "  Future<Object?> intentCreateCalendarEvent(Map<String, dynamic> args) async {",
    "    final title = (args['title'] as String?)?.trim() ?? '';",
    "    final start = _parseTime(args['start']);",
    "    return _runIntentAction(IntentActions.createCalendarEvent, <String, dynamic>{",
    "      'title': title,",
    "      'start_ms': start,",
    "    });",
    "  }",
    "  Future<Object?> intentShowOnMap(Map<String, dynamic> args) async {",
    "    final query = (args['query'] as String?)?.trim() ?? '';",
    "    return _runIntentAction(IntentActions.showOnMap, <String, dynamic>{",
    "      'query': query,",
    "    });",
    "  }",
    "  Future<Object?> intentOpenWifiSettings(Map<String, dynamic> args) async {",
    "    return _runIntentAction(IntentActions.openWifiSettings, <String, dynamic>{});",
    "  }",
    "  /// 执行前确认**无障碍服务**已开启。",
  ].join('\n');
  const dartRegistry = [
    "    ClientTool(",
    "      name: 'intent_send_email',",
    "    ),",
    "    ClientTool(",
    "      name: 'intent_create_contact',",
    "    ),",
    "    ClientTool(",
    "      name: 'intent_create_calendar_event',",
    "    ),",
    "    ClientTool(",
    "      name: 'intent_show_on_map',",
    "    ),",
    "    ClientTool(",
    "      name: 'intent_open_wifi_settings',",
    "    ),",
  ].join('\n');
  const ktBridge = [
    "object IntentActionSpecs {",
    '    const val ACTION_SEND_EMAIL = "send_email"',
    '    const val ACTION_CREATE_CONTACT = "create_contact"',
    '    const val ACTION_CREATE_CALENDAR_EVENT = "create_calendar_event"',
    '    const val ACTION_SHOW_ON_MAP = "show_on_map"',
    '    const val ACTION_OPEN_WIFI_SETTINGS = "open_wifi_settings"',
    "    val ACTIONS: List<String> = listOf(",
    "        ACTION_SEND_EMAIL,",
    "        ACTION_CREATE_CONTACT,",
    "        ACTION_CREATE_CALENDAR_EVENT,",
    "        ACTION_SHOW_ON_MAP,",
    "        ACTION_OPEN_WIFI_SETTINGS,",
    "    )",
    "    fun sendEmail(params: Map<String, Any?>): IntentActionSpec {",
    '        val to = requireText(params["to"], ACTION_SEND_EMAIL, "to")',
    '        putText(extras, EXTRA_SUBJECT, params["subject"])',
    "        return IntentActionSpec(action = ANDROID_ACTION_SENDTO, data = to, extras = extras)",
    "    }",
    "    fun createContact(params: Map<String, Any?>): IntentActionSpec {",
    '        val name = requireText(params["name"], ACTION_CREATE_CONTACT, "name")',
    "        return IntentActionSpec(action = ANDROID_ACTION_INSERT, data = name, extras = emptyMap())",
    "    }",
    "    fun createCalendarEvent(params: Map<String, Any?>): IntentActionSpec {",
    '        val title = requireText(params["title"], ACTION_CREATE_CALENDAR_EVENT, "title")',
    '        val begin = requireEpochMillis(params["start_ms"], ACTION_CREATE_CALENDAR_EVENT, "start_ms")',
    "        return IntentActionSpec(action = ANDROID_ACTION_INSERT, data = title, extras = mapOf(\"beginTime\" to begin))",
    "    }",
    "    fun showOnMap(params: Map<String, Any?>): IntentActionSpec {",
    '        val query = requireText(params["query"], ACTION_SHOW_ON_MAP, "query")',
    "        return IntentActionSpec(action = ANDROID_ACTION_VIEW, data = query, extras = emptyMap())",
    "    }",
    "}",
  ].join('\n');
  const ktMain = [
    '    private val INTENT_ACTIONS_CHANNEL = "com.ibloc.shadow/intent_actions"',
  ].join('\n');
  return { dartOps, dartTools, dartRegistry, ktBridge, ktMain };
}

/** 把五份源码解析成「事实」；解析不出来 ⇒ null（⇒ 判不了）。 */
export function parseAll(sources) {
  if (!sources) return null;
  const dartActions = parseDartActions(sources.dartOps);
  const ktActions = parseKotlinActions(sources.ktBridge);
  const dartParamKeys = parseDartParamKeys(sources.dartTools);
  if (!dartActions || !ktActions || !dartParamKeys) return null;
  return {
    dartActions,
    ktActions,
    channels: parseChannels(sources.dartOps, sources.ktMain),
    toolNames: parseToolNames(sources.dartRegistry),
    dartTools: String(sources.dartTools || ''),
    dartParamKeys,
    ktParamKeys: parseKotlinParamKeys(sources.ktBridge),
  };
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
    [
      '通道名漂了（Dart 改了一处）',
      { ...base, dartOps: base.dartOps.replace('com.ibloc.shadow/intent_actions', 'com.ibloc.shadow/intent_action') },
    ],
    [
      '动作词表漂了（Kotlin 改了一处）',
      { ...base, ktBridge: base.ktBridge.replace('ACTION_SHOW_ON_MAP = "show_on_map"', 'ACTION_SHOW_ON_MAP = "show_map"') },
    ],
    [
      '全集列表与常量集对不上（Dart 少登记一个）',
      { ...base, dartOps: base.dartOps.replace('    showOnMap,\n', '') },
    ],
    [
      '工具名与动作名对不上（注册表改了一处）',
      { ...base, dartRegistry: base.dartRegistry.replace("name: 'intent_show_on_map'", "name: 'intent_map_lookup'") },
    ],
    [
      '执行面没了（capability_tools 改了一处）',
      { ...base, dartTools: base.dartTools.replace('IntentActions.sendEmail', 'IntentActions.openWifiSettings') },
    ],
    [
      '客户端多送了一个键（原生从不读 ⇒ 静悄悄丢掉）',
      { ...base, dartTools: base.dartTools.replace("      'to': to,", "      'to': to,\n      'nickname': to,") },
    ],
    [
      '原生多读了一个键（客户端从不送 ⇒ 永远是默认值）',
      { ...base, ktBridge: base.ktBridge.replace('putText(extras, EXTRA_SUBJECT, params["subject"])', 'putText(extras, EXTRA_SUBJECT, params["subject"])\n        putText(extras, "nickname", params["nickname"])') },
    ],
  ];
  for (const [label, mutated] of cases) {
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
    console.log('  ✓ 样本：' + label + ' ⇒ 抓到 ' + got.length + ' 条');
  }
  console.log(
    '自检全过（样本 ' + cases.length + '/' + cases.length + ' 条都被抓到）',
  );
  return 0;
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
  for (const [key, p] of Object.entries(paths)) {
    const t = readText(p);
    if (t === null) {
      console.error('读不到源文件 ⇒ ⇒ 退出码 2（不是「没问题」）');
      console.error('  缺：' + p);
      process.exit(2);
    }
    sources[key] = t;
  }
  const facts = parseAll(sources);
  if (!facts) {
    console.error('解析不出来（锚点变了？例如动作词表那个类改了名）⇒ ⇒ 退出码 2');
    process.exit(2);
  }
  console.log('· 通道名：Dart ' + facts.channels.dart + ' / Kotlin ' + facts.channels.kt);
  console.log('· 动作：Dart ' + facts.dartActions.map.size + ' 个 / Kotlin ' + facts.ktActions.map.size + ' 个');
  console.log('· 工具名：' + facts.toolNames.size + ' 个');
  console.log('· 参数键：Dart ' + facts.dartParamKeys.size + ' 个 / 原生 ' + facts.ktParamKeys.size + ' 个');
  const findings = checkFacts(facts);
  const blocks = findings.filter((p) => p.level === 'block');
  const infos = findings.filter((p) => p.level === 'info');
  for (const i of infos) console.log('  ! ' + i.msg);
  if (blocks.length > 0) {
    console.error('');
    console.error('❌ Intent 快捷路径的两端契约对不上：');
    for (const b of blocks) console.error('  [' + b.rule + '] ' + b.msg);
    process.exit(1);
  }
  console.log('');
  console.log('✔ Intent 快捷路径的两端契约逐字对齐（判据 ' + RULE_COUNT + '/' + RULE_COUNT + '）');
  process.exit(0);
}

main();
