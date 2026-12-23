#!/usr/bin/env node
/**
 * 移动端「内置模型」闸 —— 「随包内置的那几件，在模型页看得见、不可删、
 * 默认生效，而下载件可以顶上」这一刀的门面
 * ============================================================================
 *
 * ## 它守的是什么
 *
 * 2026-12-23「移动端本地模型页落『内置』分区」那一刀：**内置件不在
 * neuron's 目录面里**（声纹与关键词唤醒根本不是引擎槽 ⇒ ⇒ 目录面永远
 * 不收它们；VAD 那一件虽在目录面里，但客户端那一格没有任何「它是内置的」
 * 标记 ⇒ ⇒ 删除入口对着它开着）⇒ ⇒ 客户端自己长了一份**内置清单**
 * （`shadow-mobile/lib/services/models/builtin_models.dart`）。
 *
 * ⚠️ **客户端自己长一份清单**，风险有三 ⇒ ⇒ 三条判据各钉一个：
 *   ❶ **它与发行契约漂** —— 客户端说「随包带了」，发行链说「没带」⇒ ⇒
 *      用户看到一件**这台机器上根本没有**的东西（失败长得像成功）。
 *   ❷ **它与宿主的拷贝清单漂** —— 客户端说「宿主会把它落到模型根」，
 *      宿主那份拷贝清单里没有 ⇒ ⇒ 「内置」三个字是假的。
 *   ❸ **它与能力标签漂** —— 新加的一档没有用户语言 ⇒ ⇒ 界面上出现
 *      生词（`kws` 这种）⇒ ⇒ 用户看不懂那一行是什么。
 *
 * ## 八条
 *
 *   B1 **发行渠道 ⇒ 客户端清单** —— `scripts/neuron-channels.json` 的
 *       `mobile-android` 渠道 `bundled_models` 里的每一件，客户端清单里
 *       必须有一件（按 asset 路径对上）⇒ ⇒ 发行链随包带的那几件，用户
 *       必须看得见。
 *   B2 **客户端清单 ⇒ 发行契约** —— 客户端说「宿主会拷它」的那几件，
 *       必须在 `scripts/neuron-bundled-models.json` 里有同一条目，且
 *       **字节数逐字一致** ⇒ ⇒ 契约是唯一真相源（sha256／许可／渠道都在
 *       那一本里）。
 *   B3 **落点一致（客户端 ⇄ 宿主）** —— 宿主那份拷贝清单（`BuiltinModels.
 *       kt` 的 `ASSETS`）必须真的包含那一件，且客户端写的落点必须等于
 *       「asset 路径去掉 `models/` 前缀」（**保路径**，不许摊平）⇒ ⇒ 两端
 *       不许各拼一次路径（摊平那个老坑：neuron 找不到 ⇒ 「拷了」与「能用」
 *       两件事）。
 *   B4 **不可删面** —— 模型管理页必须有一句「内置件不进已下载分区」的
 *       过滤，且**内置卡那一支里零命中删除动作** ⇒ ⇒ 内置件**根本不在
 *       可删集合里**（不是「按钮点了没反应」——那是「看得见、点不动」的
 *       假入口）。
 *   B5 **默认面** —— 宿主会拷的那几件必须 `defaultForCapability: true`
 *       （随包那几件默认生效）；而**不在发行契约里**的那一件（许可未清
 *       那一族）必须 `copiedByHost: false` **且** `defaultForCapability:
 *       false` ⇒ ⇒ **许可未清 ⇒ 不许说成「默认生效」**。
 *   B6 **标签面** —— 每一件内置件的能力档，必须在 `capability_labels.
 *       dart` 里有一行 `case '<档>':` ⇒ ⇒ 界面上不许出现生词。
 *   B7 **不许自造下载项** —— 客户端内置清单里零命中「可下载」那一族
 *       字段，且下载抽屉那一面零命中内置清单 ⇒ ⇒ 内置件**不上可下载面**
 *       （KWS 的许可结论未清之前尤其）。
 *   B8 **替代通路接线** —— 模型页必须读大脑面那份默认模型（`/model/
 *       defaults`）**并且**写回（`setCapabilityDefaults`），且那个出口
 *       必须被「大脑认这个能力词」这条判据把住 ⇒ ⇒ 「下载件顶上、内置
 *       件兜底」这条通路**真接线**（不是只有一个按钮）。
 *
 * ## 用法
 *
 *   node scripts/check-mobile-builtin-models.mjs              # 判
 *   node scripts/check-mobile-builtin-models.mjs --self-test  # 判据自检（N/N）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（源没读全 ⇒ ≠ 没问题）。
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { stripComments } from './lib/strip-comments.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const NL = String.fromCharCode(10);

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 8;

/** 出现次数（纯字符串计数 ⇒ ⇒ 不引正则 ⇒ ⇒ 不用怕反斜杠被吃）。 */
export function hits(src, needle) {
  if (!needle) return 0;
  return src.split(needle).length - 1;
}

/** 这些 token 里只要缺一个就算「没做到」（**正面**判据用）。 */
export function requireAll(src, tokens) {
  return tokens.filter((t) => hits(src, t) === 0);
}

/** 剥注释（**用仓内共享那一份** —— 手抄那份会吞掉真代码）。 */
export function codeOf(src, mobile) {
  return stripComments(src || '', { mobile: !!mobile });
}

/**
 * **解析客户端内置清单**（Dart 那张表）⇒ ⇒ 逐条：id／能力档／字节／
 * asset 路径／落点／宿主拷不拷／是不是默认。
 *
 * ⚠️ **零 I/O**（吃传进来的源码）⇒ ⇒ 自检能喂合成夹具 ⇒ ⇒ 自检不会恒绿。
 */
export function parseBuiltinEntries(src) {
  const out = [];
  const body = codeOf(src, true);
  const blocks = body.split('BuiltinModel(').slice(1);
  for (const raw of blocks) {
    const cut = raw.indexOf(')');
    const seg = cut < 0 ? raw : raw.slice(0, cut);
    const str = (key) => {
      const m = seg.match(new RegExp(key + ":\\s*'([^']*)'"));
      return m ? m[1] : null;
    };
    const num = (key) => {
      const m = seg.match(new RegExp(key + ":\\s*(\\d+)"));
      return m ? Number(m[1]) : null;
    };
    const bool = (key) => {
      const m = seg.match(new RegExp(key + ":\\s*(true|false)"));
      return m ? m[1] === 'true' : null;
    };
    const id = str('id');
    if (!id) continue;
    out.push({
      id,
      capability: str('capability'),
      bytes: num('bytes'),
      assetPath: str('assetPath'),
      installedPath: str('installedPath'),
      copiedByHost: bool('copiedByHost'),
      defaultForCapability: bool('defaultForCapability'),
    });
  }
  return out;
}

/**
 * **宿主那份拷贝清单**（`BuiltinModels.kt`）⇒ ⇒ 哪些 asset 真的会被拷。
 *
 * ⚠️ **形状**：常量 `const val X = "models/…"` ＋ `ASSETS = listOf(…)`。
 * ⇒ ⇒ 只有**同时**出现在两处的 asset 才算「宿主会拷」。
 */
export function parseHostAssets(src) {
  const consts = new Map();
  for (const m of (src || '').matchAll(/const val (\w+)\s*=\s*"([^"]+)"/g)) {
    consts.set(m[1], m[2]);
  }
  const listMatch = (src || '').match(/ASSETS\s*=\s*listOf\(([^)]*)\)/);
  const names = listMatch
    ? listMatch[1]
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : [];
  const out = new Set();
  for (const n of names) {
    const v = consts.get(n);
    if (v) out.add(v);
  }
  return out;
}

/** 取**内置卡**那一段的源码（从 `class _BuiltinCard` 到下一个顶层 class）。 */
export function builtinCardBlock(src) {
  const idx = (src || '').indexOf('class _BuiltinCard');
  if (idx < 0) return '';
  const rest = (src || '').slice(idx);
  const next = rest.search(/NL?^class /m);
  return next < 0 ? rest : rest.slice(0, next);
}

/**
 * 纯函数：各源文件的内容 ⇒ ⇒ 结论。
 * ⚠️ **零 I/O** ⇒ ⇒ 自检喂合成夹具 ⇒ ⇒ 自检不会恒绿。
 */
export function evaluate(sources) {
  const findings = [];
  const add = (rule, file, detail) => findings.push({ rule, file, detail });

  const entries = parseBuiltinEntries(sources.mobileBuiltin);
  const hostAssets = parseHostAssets(sources.kotlinBuiltin);
  const screen = codeOf(sources.mobileScreen, true);
  const labels = codeOf(sources.mobileLabels, true);

  let manifest = { models: [] };
  let channels = { channels: [] };
  try {
    manifest = JSON.parse(sources.manifestJson || '{}');
  } catch {
    add('B2', 'scripts/neuron-bundled-models.json', '读不出 JSON ⇒ ⇒ 判不了');
    return findings;
  }
  try {
    channels = JSON.parse(sources.channelsJson || '{}');
  } catch {
    add('B1', 'scripts/neuron-channels.json', '读不出 JSON ⇒ ⇒ 判不了');
    return findings;
  }

  const manifestByFile = new Map();
  for (const m of manifest.models || []) {
    if (m && typeof m.file === 'string') manifestByFile.set(m.file, m);
  }
  const mobileChannel = (channels.channels || []).find(
    (c) => c && c.id === 'mobile-android',
  );

  // ---- B1 发行渠道 ⇒ 客户端清单 --------------------------------------
  if (!mobileChannel) {
    add('B1', 'scripts/neuron-channels.json', '没有 mobile-android 渠道 ⇒ ⇒ 判不了');
  } else {
    for (const id of mobileChannel.bundled_models || []) {
      const m = (manifest.models || []).find((x) => x && x.id === id);
      if (!m) {
        add('B1', 'scripts/neuron-bundled-models.json', '渠道要带的 ' + id + ' 不在发行契约里 ⇒ ⇒ 判不了');
        continue;
      }
      const known = entries.some((e) => e.assetPath === m.file);
      if (!known) {
        add('B1', 'shadow-mobile/lib/services/models/builtin_models.dart',
          '发行链随包带的那一件（' + id + ' ／ ' + m.file + '）在客户端内置清单里**没有** ⇒ ⇒ 用户在模型页看不见它 ⇒ ⇒ 「零配置」兑现了但用户不知道');
      }
    }
  }

  // ---- B2 客户端清单 ⇒ 发行契约 --------------------------------------
  for (const e of entries) {
    if (!e.copiedByHost) continue;
    const m = manifestByFile.get(e.assetPath);
    if (!m) {
      add('B2', 'shadow-mobile/lib/services/models/builtin_models.dart',
        '客户端说「宿主会拷它」的那一件（' + e.id + '）**不在发行契约里** ⇒ ⇒ 没有 sha256 ／ 许可 ／ 渠道登记 ⇒ ⇒ 不许说成「内置」');
      continue;
    }
    if (e.bytes !== null && m.bytes !== undefined && e.bytes !== m.bytes) {
      add('B2', 'shadow-mobile/lib/services/models/builtin_models.dart',
        e.id + ' 的字节数与发行契约不一致（客户端 ' + e.bytes + ' ／ 契约 ' + m.bytes + '）⇒ ⇒ 两份清单漂了');
    }
  }

  // ---- B3 落点一致（客户端 ⇄ 宿主）----------------------------------
  for (const e of entries) {
    if (!e.copiedByHost) continue;
    if (!hostAssets.has(e.assetPath)) {
      add('B3', 'shadow-mobile/android/…/BuiltinModels.kt',
        '宿主那份拷贝清单里**没有** ' + e.assetPath + ' ⇒ ⇒ 客户端说它「随包安装」，宿主其实不拷它 ⇒ ⇒ 「内置」三个字是假的');
      continue;
    }
    const expect = String(e.assetPath || '').replace(/^models\//, '');
    if (e.installedPath !== expect) {
      add('B3', 'shadow-mobile/lib/services/models/builtin_models.dart',
        e.id + ' 的落点与宿主口径不一致（客户端 ' + e.installedPath + ' ／ 应为 ' + expect + '）⇒ ⇒ 摊平了就找不到 ⇒ ⇒ 「拷了」与「能用」两件事');
    }
  }

  // ---- B4 不可删面 ---------------------------------------------------
  {
    const missing = requireAll(screen, ['kBuiltinModels', 'builtinIds.contains']);
    if (missing.length) {
      add('B4', 'shadow-mobile/lib/screens/model_management_screen.dart',
        '缺 ' + missing.join(' / ') + ' ⇒ ⇒ 内置件没有从「已下载」分区里摘出去 ⇒ ⇒ 它会**带着删除入口**出现（内置件随应用发布，删它＝把「零配置」拆了）');
    }
    const card = builtinCardBlock(sources.mobileScreen || '');
    if (hits(card, 'providersDeleteAction') > 0) {
      add('B4', 'shadow-mobile/lib/screens/model_management_screen.dart',
        '内置卡那一支里**有删除动作** ⇒ ⇒ 内置件进了可删集合 ⇒ ⇒ 那个入口必须**整个不存在**（不是禁用）');
    }
  }

  // ---- B5 默认面 -----------------------------------------------------
  for (const e of entries) {
    const inManifest = manifestByFile.has(e.assetPath);
    if (e.copiedByHost && e.defaultForCapability !== true) {
      add('B5', 'shadow-mobile/lib/services/models/builtin_models.dart',
        e.id + ' 宿主会拷它，但它不是那一档的默认实现 ⇒ ⇒ 用户没下替代品时用的不是它 ⇒ ⇒ 「默认生效」没兑现');
    }
    if (!inManifest) {
      if (e.copiedByHost || e.defaultForCapability) {
        add('B5', 'shadow-mobile/lib/services/models/builtin_models.dart',
          e.id + ' **不在发行契约里**（许可未清那一族）⇒ ⇒ 不许说成「随包安装」或「默认生效」（copiedByHost=' + e.copiedByHost + ' ／ defaultForCapability=' + e.defaultForCapability + '）');
      }
    }
  }

  // ---- B6 标签面 -----------------------------------------------------
  for (const e of entries) {
    if (!e.capability) continue;
    if (hits(labels, "case '" + e.capability + "':") === 0) {
      add('B6', 'shadow-mobile/lib/widgets/models/capability_labels.dart',
        '能力档 ' + e.capability + ' 没有用户语言标签 ⇒ ⇒ 界面上会出现生词（那一行用户看不懂是什么）');
    }
  }

  // ---- B7 不许自造下载项 ----------------------------------------------
  {
    const builtin = codeOf(sources.mobileBuiltin, true);
    const bad = requireAll(builtin, ['downloadable']) ;
    if (bad.length === 0) {
      add('B7', 'shadow-mobile/lib/services/models/builtin_models.dart',
        '内置清单里出现了「可下载」那一族字段 ⇒ ⇒ 内置件被放上可下载面 ⇒ ⇒ 许可未清之前不许');
    }
    const sheet = codeOf(sources.mobileSheet, true);
    if (hits(sheet, 'kBuiltinModels') > 0) {
      add('B7', 'shadow-mobile/lib/widgets/models/neuron_download_sheet.dart',
        '下载抽屉引用了内置清单 ⇒ ⇒ 内置件被塞进可下载面 ⇒ ⇒ 不许（尤其 KWS：许可未清）');
    }
  }

  // ---- B8 替代通路接线 -----------------------------------------------
  {
    const missing = requireAll(screen, [
      'brainModelDefaultsProvider',
      'setCapabilityDefaults',
      'brainCaps.contains',
    ]);
    if (missing.length) {
      add('B8', 'shadow-mobile/lib/screens/model_management_screen.dart',
        '缺 ' + missing.join(' / ') + ' ⇒ ⇒ 「下载件顶上、内置件兜底」那条通路**没接线**（读不到当前实现 ／ 写不回去 ／ 没被「大脑认这个能力词」把住）');
    }
  }

  return findings;
}

/** 合规夹具（自检用）—— 形状与真源码一致（只保留判据认的那几样）。 */
export function compliantFixture() {
  return {
    mobileBuiltin: [
      "const List<BuiltinModel> kBuiltinModels = <BuiltinModel>[",
      "  BuiltinModel(",
      "    id: 'vad/silero-vad',",
      "    capability: 'vad',",
      "    bytes: 1807522,",
      "    assetPath: 'models/vad/silero-vad/silero_vad.onnx',",
      "    installedPath: 'vad/silero-vad/silero_vad.onnx',",
      "    copiedByHost: true,",
      "    defaultForCapability: true,",
      "  ),",
      "];",
    ].join(NL),
    mobileScreen: [
      'final builtinIds = {for (final b in kBuiltinModels) b.id};',
      'downloaded.where((e) => !builtinIds.contains(e.id));',
      'final view = ref.watch(brainModelDefaultsProvider);',
      'await client.setCapabilityDefaults(next);',
      'if (!brainCaps.contains(capability)) return false;',
      'class _BuiltinCard { }',
    ].join(NL),
    mobileLabels: ["case 'vad':", 'return l10n.capVad;'].join(NL),
    mobileSheet: '// 下载抽屉。',
    kotlinBuiltin: [
      'const val VAD_SILERO = "models/vad/silero-vad/silero_vad.onnx"',
      'private val ASSETS = listOf(VAD_SILERO)',
    ].join(NL),
    manifestJson: JSON.stringify({
      models: [
        {
          id: 'vad-silero',
          file: 'models/vad/silero-vad/silero_vad.onnx',
          bytes: 1807522,
          license: 'MIT',
        },
      ],
    }),
    channelsJson: JSON.stringify({
      channels: [{ id: 'mobile-android', bundled_models: ['vad-silero'] }],
    }),
  };
}

export function selfTest() {
  const results = [];
  const check = (name, fn) => {
    try {
      fn();
      results.push({ name, ok: true });
    } catch (e) {
      results.push({ name, ok: false, error: e.message });
    }
  };
  const assertEq = (a, b, msg) => {
    if (a !== b) throw new Error(msg + '：期望 ' + b + '，实际 ' + a);
  };
  const rulesOf = (sources) => [...new Set(evaluate(sources).map((f) => f.rule))];

  const base = compliantFixture();

  check('合规夹具全绿', () => {
    assertEq(evaluate(base).length, 0, '合规夹具不该有红');
  });

  const mutations = [
    // ⚠️ **每一条变异只许红一条** ⇒ ⇒ 变异要**只动那一件事**。
    ['B1', (s) => ({ ...s, channelsJson: JSON.stringify({ channels: [{ id: 'mobile-android', bundled_models: ['face-yunet'] }] }) })],
    ['B2', (s) => ({ ...s, mobileBuiltin: s.mobileBuiltin.replace('bytes: 1807522,', 'bytes: 42,') })],
    ['B3', (s) => ({ ...s, kotlinBuiltin: s.kotlinBuiltin.replace('private val ASSETS = listOf(VAD_SILERO)', 'private val ASSETS = listOf<String>()') })],
    ['B3', (s) => ({ ...s, mobileBuiltin: s.mobileBuiltin.replace("installedPath: 'vad/silero-vad/silero_vad.onnx',", "installedPath: 'silero_vad.onnx',") })],
    ['B4', (s) => ({ ...s, mobileScreen: s.mobileScreen.replace('builtinIds.contains(e.id)', 'true') })],
    ['B4', (s) => ({ ...s, mobileScreen: s.mobileScreen + NL + 'class _BuiltinCard { final x = providersDeleteAction; }' })],
    ['B5', (s) => ({ ...s, mobileBuiltin: s.mobileBuiltin.replace('defaultForCapability: true,', 'defaultForCapability: false,') })],
    ['B5', (s) => ({ ...s, mobileBuiltin: s.mobileBuiltin + NL + "BuiltinModel(id: 'kws/x', capability: 'vad', bytes: 5, assetPath: 'models/kws/x', installedPath: 'kws/x', copiedByHost: false, defaultForCapability: true,)" })],
    ['B6', (s) => ({ ...s, mobileLabels: "case 'asr': return l10n.capAsr;" })],
    ['B7', (s) => ({ ...s, mobileBuiltin: s.mobileBuiltin + NL + 'const downloadable = true;' })],
    ['B7', (s) => ({ ...s, mobileSheet: 'final x = kBuiltinModels;' })],
    ['B8', (s) => ({ ...s, mobileScreen: s.mobileScreen.replace('setCapabilityDefaults', 'nothing') })],
  ];
  for (const pair of mutations) {
    const rule = pair[0];
    const mutate = pair[1];
    check('变异 → 恰好 ' + rule + ' 一条红', () => {
      const reds = rulesOf(mutate(base));
      assertEq(reds.length, 1, '变异应当只红一条判据，实际红了：' + reds.join('、'));
      assertEq(reds[0], rule, '红的判据不对');
    });
  }

  check('判据条数与 RULE_COUNT 一致（尺子自己也要被量）', () => {
    assertEq(RULE_COUNT, 8, 'RULE_COUNT');
    for (const rule of ['B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8']) {
      const n = mutations.filter((pair) => pair[0] === rule).length;
      if (n < 1) throw new Error(rule + ' 没有变异探针');
    }
  });

  check('掏空探针 ⇒ 不许零红（尺子不是恒绿）', () => {
    // ⚠️ **数据型判据掏不出「全红」** —— 空清单 ⇒ ⇒ 「清单里有几件」那几族
    //    **没有违例可说**（它们判的是「有」不是「无」）⇒ ⇒ 所以这里的
    //    探针是「**不许零红**」；「每一条都有独立变异探针」由上面那条
    //    RULE_COUNT 检查兜着（那才是「尺子有牙」的读数）。
    const empty = {
      mobileBuiltin: '',
      mobileScreen: '',
      mobileLabels: '',
      mobileSheet: '',
      kotlinBuiltin: '',
      manifestJson: '{}',
      channelsJson: '{}',
    };
    const reds = new Set(evaluate(empty).map((f) => f.rule));
    if (reds.size < 3) {
      throw new Error('掏空后几乎没红 ⇒ ⇒ 尺子没牙（实际红了 ' + reds.size + ' 条）');
    }
  });

  check('负控：解析器吃的是真形状（id／能力档／字节／两个路径／两个布尔）', () => {
    const parsed = parseBuiltinEntries(base.mobileBuiltin);
    assertEq(parsed.length, 1, '解析出来的条目数不对');
    const e = parsed[0];
    assertEq(e.id, 'vad/silero-vad', 'id');
    assertEq(e.capability, 'vad', 'capability');
    assertEq(e.bytes, 1807522, 'bytes');
    assertEq(e.copiedByHost, true, 'copiedByHost');
    assertEq(e.defaultForCapability, true, 'defaultForCapability');
  });

  return results;
}

/** 读真源码。 */
function collectSources() {
  const files = {
    mobileBuiltin: 'shadow-mobile/lib/services/models/builtin_models.dart',
    mobileScreen: 'shadow-mobile/lib/screens/model_management_screen.dart',
    mobileLabels: 'shadow-mobile/lib/widgets/models/capability_labels.dart',
    mobileSheet: 'shadow-mobile/lib/widgets/models/neuron_download_sheet.dart',
    kotlinBuiltin:
      'shadow-mobile/android/app/src/main/kotlin/com/ibloc/shadow/BuiltinModels.kt',
    manifestJson: 'scripts/neuron-bundled-models.json',
    channelsJson: 'scripts/neuron-channels.json',
  };
  const out = {};
  for (const [key, rel] of Object.entries(files)) {
    const p = join(REPO_ROOT, rel);
    out[key] = existsSync(p) ? readFileSync(p, 'utf8') : '';
  }
  return out;
}

const REQUIRED = [
  'mobileBuiltin',
  'mobileScreen',
  'mobileLabels',
  'mobileSheet',
  'kotlinBuiltin',
  'manifestJson',
  'channelsJson',
];

function main() {
  const selfTestMode = process.argv.includes('--self-test');
  if (selfTestMode) {
    const results = selfTest();
    const bad = results.filter((r) => !r.ok);
    for (const r of results) {
      console.log((r.ok ? '✅ ' : '❌ ') + r.name + (r.ok ? '' : ' —— ' + r.error));
    }
    console.log('判据自检：' + (results.length - bad.length) + '/' + results.length);
    process.exit(bad.length === 0 ? 0 : 1);
  }

  const sources = collectSources();
  const missing = REQUIRED.filter((k) => !sources[k]);
  if (missing.length > 0) {
    console.error('判不了：源没读全（缺：' + missing.join('、') + '）⇒ ⇒ ≠ 没问题');
    process.exit(2);
  }

  const findings = evaluate(sources);
  if (findings.length === 0) {
    console.log('✅ 移动端「内置模型」闸：' + RULE_COUNT + '/' + RULE_COUNT + ' 条判据成立');
    console.log('   · 发行渠道随包带的那几件，客户端清单里都有一件（看得见）');
    console.log('   · 字节数与发行契约逐字一致；落点与宿主那把尺同口径');
    console.log('   · 内置件不在可删集合里；随包那几件默认生效');
    console.log('   · 许可未清的那一件既不「随包安装」也不「默认生效」');
    process.exit(0);
  }
  for (const f of findings) {
    console.error('❌ [' + f.rule + '] ' + f.file);
    console.error('   ' + f.detail);
  }
  console.error('❌ 移动端「内置模型」闸：' + findings.length + ' 条红（判据 ' + RULE_COUNT + ' 条）');
  process.exit(1);
}

const invoked = process.argv[1]
  ? pathToFileURL(process.argv[1]).href === import.meta.url
  : false;
if (invoked) main();