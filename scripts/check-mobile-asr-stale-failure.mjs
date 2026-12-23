#!/usr/bin/env node
/**
 * 移动端「语音输入失败误报」闸 ——
 * 「配置早就就绪了，界面还在说『这台大脑还没装语音识别引擎』」这一刀的门面
 * ============================================================================
 *
 * ## 它守的是什么
 *
 * 2026-12-23「语音输入失败误报」那一刀：**那一次失败被写进进程级静态字段**
 * （`asr_engine.dart` 的 `_lastFailure` / `_lastFailureKind` /
 * `_lastFailureDetail` ⇒ ⇒ **只写不清**）⇒ ⇒ 告警卡每次 `initState` 都把
 * 它**当当前事实**重画一遍 ⇒ ⇒ 用户早就配好 ASR 了，屏幕上还挂着「这台大脑
 * 还没装语音识别引擎」⇒ ⇒ **误报**。
 *
 * ⚠️ **那道修正函数本来就存在**（`clearFailure()`）⇒ ⇒ 但**生产代码零
 * 调用** ⇒ ⇒ 不是「没及时修正」，是**那条修正函数压根没人调**。
 *
 * ⚠️ **这道闸量的是「接线形状」，量不到真机读数** —— 真机那一格要装机实测
 * （见台账那一刀的「仍然欠着的」）。
 *
 * ## 八条
 *
 *   S1 **作废通路存在** —— `asr_engine.dart` 必须同时有「整族作废」「只作废
 *       没装引擎那一句」「失效流」三样 ⇒ ⇒ 缺一样，误报就修不掉。
 *   S2 **真失败族不许进作废集合** —— 作废那一段里零命中
 *       `AsrFailureKind.failed` ⇒ ⇒ **不许为了让错误消失把真错误一起吞掉**。
 *   S3 **能力页写路径接线** —— 能力页改 asr 那一档 ⇒ ⇒ 必须调作废 ⇒ ⇒ 用户
 *       改完档，屏幕上那条旧告警当场收掉。
 *   S4 **模型页写路径接线** —— 「把一枚下载好的模型设成那一档的当前实现」⇒ ⇒
 *       同一条纪律（**另一条写路径** ⇒ ⇒ 漏一条就漏一条误报）。
 *   S5 **注册路径接线** —— 下载完自动注册 ASR 引擎 ⇒ ⇒ 「一个引擎都没注册」
 *       那句当场不算数。
 *   S6 **宿主推通道接线** —— 大脑面那份 asr 档有指向 ⇒ ⇒ 「没装引擎」那句当
 *       场不算数 ⇒ ⇒ 推的那一条必须真的被 `main.dart` 调上。
 *   S7 **界面自收** —— 告警卡必须订阅失效流并**自己收掉** ⇒ ⇒ 不许只清引擎
 *       那一格而界面还挂着。
 *   S8 **关掉／跳转即清引擎那一格** —— 用户看过了 ⇒ ⇒ 引擎那一格要记成
 *       「已读」⇒ ⇒ 不许下一次卡片重建又自己弹回来（**持续弹出**）。
 *
 * ## 用法
 *
 *   node scripts/check-mobile-asr-stale-failure.mjs              # 判
 *   node scripts/check-mobile-asr-stale-failure.mjs --self-test  # 判据自检（N/N）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（源没读全 ⇒ ≠ 没问题）。
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { stripComments } from './lib/strip-comments.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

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
 * 取**作废那一段**源码（从 `invalidateConfigGapFailures` 到 `reportFailure`）
 * ⇒ ⇒ S2 只判这一段 ⇒ ⇒ 别处的 `AsrFailureKind.failed`（分类器、测试
 * 夹具）不算红。
 */
export function invalidationBlock(src) {
  const code = codeOf(src, true);
  const start = code.indexOf('invalidateConfigGapFailures');
  if (start < 0) return '';
  const end = code.indexOf('reportFailure', start);
  return end < 0 ? code.slice(start) : code.slice(start, end);
}

/**
 * 取**告警卡里失效订阅那一段**（从 `AsrEngine.invalidations` 往后一小段）
 * ⇒ ⇒ S7 判「订阅了之后有没有真去收掉」。
 */
export function invalidationListenerBlock(src) {
  const code = codeOf(src, true);
  const start = code.indexOf('AsrEngine.invalidations');
  if (start < 0) return '';
  return code.slice(start, start + 1200);
}

/**
 * 纯函数：各源文件的内容 ⇒ ⇒ 结论。
 * ⚠️ **零 I/O** ⇒ ⇒ 自检喂合成夹具 ⇒ ⇒ 自检不会恒绿。
 */
export function evaluate(sources) {
  const findings = [];
  const add = (rule, file, detail) => findings.push({ rule, file, detail });

  const engine = codeOf(sources.asrEngine, true);
  const card = codeOf(sources.voiceCard, true);
  const capSection = codeOf(sources.capabilitySection, true);
  const modelScreen = codeOf(sources.modelScreen, true);
  const pull = codeOf(sources.neuronPull, true);
  const sourceProvider = codeOf(sources.brainModelSource, true);
  const main = codeOf(sources.main, true);

  // ---- S1 作废通路存在 ----------------------------------------------
  const missing = requireAll(engine, [
    'invalidateConfigGapFailures',
    'invalidateNoEngineFailure',
    'invalidations',
  ]);
  if (missing.length > 0) {
    add('S1', 'shadow-mobile/lib/asr_engine.dart',
      '作废通路缺：' + missing.join('、') + ' ⇒ ⇒ 那条旧失败没有清法 ⇒ ⇒ 误报修不掉');
  }

  // ---- S2 真失败族不许进作废集合 --------------------------------------
  const block = invalidationBlock(sources.asrEngine);
  if (!block) {
    add('S2', 'shadow-mobile/lib/asr_engine.dart',
      '读不到作废那一段 ⇒ ⇒ 判不了（不许当绿）');
  } else if (hits(block, 'AsrFailureKind.failed') > 0) {
    add('S2', 'shadow-mobile/lib/asr_engine.dart',
      '作废集合里出现了 AsrFailureKind.failed ⇒ ⇒ **真失败会被一起吞掉** ⇒ ⇒ 不许');
  }

  // ---- S3 能力页写路径接线 --------------------------------------------
  const capMissing = requireAll(capSection, [
    'asrCapability',
    'invalidateConfigGapFailures()',
  ]);
  if (capMissing.length > 0) {
    add('S3', 'shadow-mobile/lib/widgets/brain/capability_default_section.dart',
      '能力页改 asr 那一档那条路缺：' + capMissing.join('、')
      + ' ⇒ ⇒ 用户改完档，屏幕上那条旧告警还挂着 ⇒ ⇒ 误报');
  }

  // ---- S4 模型页写路径接线 --------------------------------------------
  const modelMissing = requireAll(modelScreen, [
    'asrCapability',
    'invalidateConfigGapFailures()',
  ]);
  if (modelMissing.length > 0) {
    add('S4', 'shadow-mobile/lib/screens/model_management_screen.dart',
      '「设为当前实现」那条路缺：' + modelMissing.join('、')
      + ' ⇒ ⇒ **另一条写路径**漏了 ⇒ ⇒ 那一格还误报');
  }

  // ---- S5 注册路径接线 -----------------------------------------------
  if (hits(pull, 'invalidateNoEngineFailure()') === 0) {
    add('S5', 'shadow-mobile/lib/providers/neuron_pull_provider.dart',
      '下载完自动注册 ASR 引擎那一条没有作废「没装引擎」⇒ ⇒ 注册成功之后'
      + '那条旧告警还挂着 ⇒ ⇒ 误报');
  }

  // ---- S6 宿主推通道接线 ---------------------------------------------
  const pushMissing = requireAll(sourceProvider, [
    'applyAsrModelConfigured',
    'invalidateNoEngineFailure()',
  ]);
  if (pushMissing.length > 0) {
    add('S6', 'shadow-mobile/lib/providers/brain_model_source_provider.dart',
      '宿主推通道缺：' + pushMissing.join('、')
      + ' ⇒ ⇒ 「大脑面那份 asr 档有指向」这一事实没人推给引擎 ⇒ ⇒ 误报');
  }
  if (hits(main, 'applyAsrModelConfigured(') === 0) {
    add('S6', 'shadow-mobile/lib/main.dart',
      'main.dart 没有调 applyAsrModelConfigured ⇒ ⇒ 推通道是死的 ⇒ ⇒ 误报');
  }

  // ---- S7 界面自收 ---------------------------------------------------
  if (hits(card, 'AsrEngine.invalidations') === 0) {
    add('S7', 'shadow-mobile/lib/widgets/voice/voice_notice_card.dart',
      '告警卡没有订阅失效流 ⇒ ⇒ 引擎那边清了，屏上那块还挂着 ⇒ ⇒ 误报');
  } else if (hits(invalidationListenerBlock(sources.voiceCard), '_clearNotice()') === 0) {
    add('S7', 'shadow-mobile/lib/widgets/voice/voice_notice_card.dart',
      '订阅了失效流却没有收掉自己 ⇒ ⇒ 屏上那块还挂着 ⇒ ⇒ 误报');
  }

  // ---- S8 关掉／跳转即清引擎那一格 ------------------------------------
  if (hits(card, '_acknowledgeEngineState') === 0) {
    add('S8', 'shadow-mobile/lib/widgets/voice/voice_notice_card.dart',
      '关掉／跳转那条路没有「用户看过了 ⇒ 引擎那一格记成已读」⇒ ⇒ 下一次卡片'
      + '重建它又自己弹回来 ⇒ ⇒ **持续弹出**');
  } else {
    const ackMissing = requireAll(card, [
      'AsrEngine.clearFailure()',
      'TtsEngine.clearFailure()',
    ]);
    if (ackMissing.length > 0) {
      add('S8', 'shadow-mobile/lib/widgets/voice/voice_notice_card.dart',
        '「已读」那一格缺：' + ackMissing.join('、')
        + ' ⇒ ⇒ asr／tts 两边各有一格清口（clearFailure 本来就存在 ⇒ ⇒ 但生产'
        + '代码零调用）⇒ ⇒ 零调用就等于没有');
    }
  }

  return findings;
}

// ── 自检（变异探针）────────────────────────────────────────────────────
function assertEq(actual, expected, label) {
  if (actual !== expected) {
    throw new Error(label + '：期望 ' + expected + ' ／ 实际 ' + actual);
  }
}

function assertTrue(cond, label) {
  if (!cond) throw new Error(label);
}

function check(name, fn, results) {
  try {
    fn();
    results.push({ name, ok: true });
  } catch (e) {
    results.push({
      name,
      ok: false,
      error: e && e.message ? e.message : String(e),
    });
  }
}

/** 一份「全都做到」的合成源码（自检的基准夹具）。 */
function goodSources() {
  return {
    asrEngine: [
      "class AsrEngine {",
      "  static final StreamController<int> _invalidations = StreamController<int>.broadcast();",
      "  static Stream<int> get invalidations => _invalidations.stream;",
      "  static bool invalidateConfigGapFailures() => _invalidate(<AsrFailureKind>{",
      "    AsrFailureKind.noEngineRegistered,",
      "    AsrFailureKind.modelNotRegistered,",
      "  });",
      "  static bool invalidateNoEngineFailure() => _invalidate(<AsrFailureKind>{AsrFailureKind.noEngineRegistered});",
      "  static void reportFailure(String reason) {}",
      "}",
    ].join('\n'),
    voiceCard: [
      "class VoiceNoticeCard {",
      "  void init() {",
      "    _asrInvalidSub = AsrEngine.invalidations.listen((_) {",
      "      _clearNotice();",
      "    });",
      "  }",
      "  void _acknowledgeEngineState() {",
      "    AsrEngine.clearFailure();",
      "    TtsEngine.clearFailure();",
      "  }",
      "}",
    ].join('\n'),
    capabilitySection:
      "void _apply() { if (capability == asrCapability) { AsrEngine.invalidateConfigGapFailures(); } }",
    modelScreen:
      "void _setCurrent() { if (capability == asrCapability) { AsrEngine.invalidateConfigGapFailures(); } }",
    neuronPull:
      "void _registerAsrIfNeeded() { AsrEngine.invalidateNoEngineFailure(); }",
    brainModelSource: [
      "void applyAsrModelConfigured(AsyncValue<BrainModelDefaultsView> next) {",
      "  AsrEngine.invalidateNoEngineFailure();",
      "}",
    ].join('\n'),
    main:
      "container.listen(brainModelDefaultsProvider, (_, next) { applyAsrModelConfigured(next); });",
  };
}

/** 把某一段源码换掉（变异探针用）。 */
function mutate(src, from, to) {
  if (!src.includes(from)) {
    throw new Error('变异探针的锚点没找到：' + from);
  }
  return src.split(from).join(to);
}

export function selfTest() {
  // ⚠️ **结果必须往这个数组里收** —— 上一版 `check()` 只 return 不收 ⇒ ⇒
  // 自检读数恒为 **0/0** ⇒ ⇒ **恒零的假读数**（闸绿 ≠ 尺子有牙）⇒ ⇒
  // 收在数组里，且末尾有一条元判据钉住「条数不许为 0」。
  const results = [];
  const base = goodSources();

  check('负控：基准夹具本身全绿（8 条判据都成立）', () => {
    const findings = evaluate(base);
    assertEq(findings.length, 0, '基准夹具不该有红');
  }, results);

  check('负控：掏空源 ⇒ ⇒ 不许零红（尺子有牙）', () => {
    const empty = {
      asrEngine: '',
      voiceCard: '',
      capabilitySection: '',
      modelScreen: '',
      neuronPull: '',
      brainModelSource: '',
      main: '',
    };
    const reds = new Set(evaluate(empty).map((f) => f.rule));
    assertTrue(reds.size >= 5, '掏空后几乎没红（实际红了 ' + reds.size + ' 条）');
  }, results);

  check('S1：删掉作废通路 ⇒ ⇒ 红', () => {
    const s = goodSources();
    s.asrEngine = mutate(s.asrEngine, 'invalidateNoEngineFailure', 'nope');
    const reds = evaluate(s).map((f) => f.rule);
    assertTrue(reds.includes('S1'), 'S1 没红');
  }, results);

  check('S2：把真失败族塞进作废集合 ⇒ ⇒ 红', () => {
    const s = goodSources();
    s.asrEngine = mutate(
      s.asrEngine,
      'AsrFailureKind.modelNotRegistered,',
      'AsrFailureKind.modelNotRegistered,\n    AsrFailureKind.failed,',
    );
    const reds = evaluate(s).map((f) => f.rule);
    assertTrue(reds.includes('S2'), 'S2 没红');
  }, results);

  check('S3：能力页写路径不接作废 ⇒ ⇒ 红', () => {
    const s = goodSources();
    s.capabilitySection = 'void _apply() { /* 什么也没接 */ }';
    const reds = evaluate(s).map((f) => f.rule);
    assertTrue(reds.includes('S3'), 'S3 没红');
  }, results);

  check('S4：模型页写路径不接作废 ⇒ ⇒ 红', () => {
    const s = goodSources();
    s.modelScreen = 'void _setCurrent() { /* 什么也没接 */ }';
    const reds = evaluate(s).map((f) => f.rule);
    assertTrue(reds.includes('S4'), 'S4 没红');
  }, results);

  check('S5：注册路径不接作废 ⇒ ⇒ 红', () => {
    const s = goodSources();
    s.neuronPull = 'void _registerAsrIfNeeded() { /* 什么也没接 */ }';
    const reds = evaluate(s).map((f) => f.rule);
    assertTrue(reds.includes('S5'), 'S5 没红');
  }, results);

  check('S6：推通道死了（provider 缺 / main 不调）⇒ ⇒ 红', () => {
    const s = goodSources();
    s.brainModelSource =
      'void applyAsrModelConfigured(AsyncValue<BrainModelDefaultsView> next) {}';
    const reds = evaluate(s).map((f) => f.rule);
    assertTrue(reds.includes('S6'), 'S6 没红（provider 缺）');

    const s2 = goodSources();
    s2.main = 'void main() {}';
    const reds2 = evaluate(s2).map((f) => f.rule);
    assertTrue(reds2.includes('S6'), 'S6 没红（main 不调）');
  }, results);

  check('S7：告警卡不订阅失效流 / 订阅了不收掉 ⇒ ⇒ 红', () => {
    const s = goodSources();
    s.voiceCard = mutate(s.voiceCard, 'AsrEngine.invalidations', 'AsrEngine.failures');
    const reds = evaluate(s).map((f) => f.rule);
    assertTrue(reds.includes('S7'), 'S7 没红（没订阅）');

    const s2 = goodSources();
    s2.voiceCard = mutate(s2.voiceCard, '      _clearNotice();\n', '');
    const reds2 = evaluate(s2).map((f) => f.rule);
    assertTrue(reds2.includes('S7'), 'S7 没红（订阅了不收）');
  }, results);

  check('S8：关掉不记「已读」⇒ ⇒ 红', () => {
    const s = goodSources();
    s.voiceCard = mutate(s.voiceCard, 'TtsEngine.clearFailure();', '');
    const reds = evaluate(s).map((f) => f.rule);
    assertTrue(reds.includes('S8'), 'S8 没红');
  }, results);

  check('元判据：自检条数不许为 0（不许是恒零的假读数）', () => {
    assertTrue(
      results.length >= 9,
      '自检只有 ' + results.length + ' 条 ⇒ ⇒ 尺子没牙（恒零的假读数）',
    );
  }, results);

  return results;
}

/** 读真源码。 */
function collectSources() {
  const files = {
    asrEngine: 'shadow-mobile/lib/asr_engine.dart',
    voiceCard: 'shadow-mobile/lib/widgets/voice/voice_notice_card.dart',
    capabilitySection:
      'shadow-mobile/lib/widgets/brain/capability_default_section.dart',
    modelScreen: 'shadow-mobile/lib/screens/model_management_screen.dart',
    neuronPull: 'shadow-mobile/lib/providers/neuron_pull_provider.dart',
    brainModelSource:
      'shadow-mobile/lib/providers/brain_model_source_provider.dart',
    main: 'shadow-mobile/lib/main.dart',
  };
  const out = {};
  for (const [key, rel] of Object.entries(files)) {
    const p = join(REPO_ROOT, rel);
    out[key] = existsSync(p) ? readFileSync(p, 'utf8') : '';
  }
  return out;
}

const REQUIRED = Object.keys({
  asrEngine: 1,
  voiceCard: 1,
  capabilitySection: 1,
  modelScreen: 1,
  neuronPull: 1,
  brainModelSource: 1,
  main: 1,
});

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
    console.log('✅ 移动端「语音输入失败误报」闸：' + RULE_COUNT + '/' + RULE_COUNT + ' 条判据成立');
    console.log('   · 作废通路在（整族／只作废没装引擎那一句／失效流）');
    console.log('   · 真失败族不在作废集合里（不许把真错误一起吞掉）');
    console.log('   · 两条写路径 ＋ 注册路径 ＋ 宿主推通道都接上了');
    console.log('   · 告警卡订阅失效流自己收掉；关掉／跳转即记「已读」');
    process.exit(0);
  }
  for (const f of findings) {
    console.error('❌ [' + f.rule + '] ' + f.file);
    console.error('   ' + f.detail);
  }
  console.error('❌ 移动端「语音输入失败误报」闸：' + findings.length + ' 条红（判据 ' + RULE_COUNT + ' 条）');
  process.exit(1);
}

const invoked = process.argv[1]
  ? pathToFileURL(process.argv[1]).href === import.meta.url
  : false;
if (invoked) main();
