#!/usr/bin/env node
/**
 * 「**TTS 音色**」链路的接缝闸（2026-11-21 音色刀）。
 *
 * ## 为什么单独一道闸（不并进 `check-brain-model-defaults`）
 *
 * ⚠️ 那道闸 2026-11-21 有兄弟会话在并行改（F13/F14 同款端到端判据）⇒ ⇒
 * **两个刀碰同一文件 ⇒ 互相覆盖** ⇒ ⇒ 音色这一格另起一道（共享树的纪律：
 * 不抢兄弟在飞面）。本闸只管音色这一条链。
 *
 * ## 这一条链有**六段**，少一段就是「界面选得到、没人用」
 *
 * ❶ **出厂音色表**（synapse `providers/voices.rs`）—— 每一枚 id 都有探针
 *    出处（真钥匙实测；拿不准的不写）⇒ ⇒ 表不见了 ⇒ 两端下拉**空着**而
 *    界面不报错（失败长得像成功）。
 * ❷ **能力目录的 `voices`**（端脑 `api/lobe_manifest.rs` ＋
 *    `api/providers.rs::voice_catalog`）—— 两端下拉的**候选来源**。
 * ❸ **大脑面第三格 `tts_voice`**（`model_defaults.rs`：值 ＋ 补丁 ＋ 合并）
 *    —— 默认模型的唯一真源在大脑面 ⇒ ⇒ 音色也归它。
 * ❹ **下发**（`surface.rs::inherit_defaults_to_endbrain` ⇒
 *    `set_tts_voice`）—— 端脑只继承，不自己存。
 * ❺ **消费**（`api/voice.rs` 的解析序：显式 body.voice → 继承 → 族默认）
 *    —— 缺这一段 ⇒ 下发了也不生效。
 * ❻ **两端客户端**（写第三格 ＋ 读当前值 ＋ 音色下拉在场）。
 *
 * ## 用法
 *
 *   node scripts/check-tts-voice-surface.mjs              # 判
 *   node scripts/check-tts-voice-surface.mjs --self-test  # 判据自检（N/N）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（兄弟仓没 checkout ⇒ ≠ 没问题）。
 */

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { sibling } from './lib/sibling-repo.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const NL = String.fromCharCode(10);
const MOBILE_ROOT = join(REPO_ROOT, 'shadow-mobile');
const DESKTOP_ROOT = join(REPO_ROOT, 'shadow-desktop');

export const RULE_COUNT = 6;

function readIn(root, rel) {
  // ⚠️ 读不到 ⇒ 返回 **null**（不是空串）⇒ ⇒ 上层才能把「判不了」与
  //   「文件真的是空的」分开（纪律 D5：闸必须能用退出码 2 表达「判不了」）。
  if (!root) return null;
  const p = join(root, rel);
  if (!existsSync(p)) return null;
  try {
    return readFileSync(p, 'utf8');
  } catch {
    return null;
  }
}

/** 去掉注释（行注释 ＋ 块注释）⇒ ⇒ 负控只判**代码**。 */
export function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .split(NL)
    .map((line) => {
      const idx = line.indexOf('//');
      return idx >= 0 ? line.slice(0, idx) : line;
    })
    .join(NL);
}

export function hits(src, needle) {
  if (!needle) return 0;
  return src.split(needle).length - 1;
}

export function requireAll(src, tokens) {
  return tokens.filter((t) => hits(src, t) === 0);
}

function collect() {
  const tel = sibling(REPO_ROOT, 'telencephalon');
  const enc = sibling(REPO_ROOT, 'encephalon');
  const syn = sibling(REPO_ROOT, 'synapse');
  return {
    telLobeApi: readIn(tel, 'src/api/lobe_manifest.rs'),
    telProviders: readIn(tel, 'src/api/providers.rs'),
    telVoice: readIn(tel, 'src/api/voice.rs'),
    telCache: readIn(tel, 'src/registry/cache.rs'),
    synVoices: readIn(syn, 'src/providers/voices.rs'),
    encDefaults: readIn(enc, 'src/model_defaults.rs'),
    encSurface: readIn(enc, 'src/surface.rs'),
    mobClient: readIn(MOBILE_ROOT, 'lib/services/telencephalon/telencephalon_client.dart'),
    mobProvider: readIn(MOBILE_ROOT, 'lib/providers/brain_model_source_provider.dart'),
    mobVoiceRow: readIn(MOBILE_ROOT, 'lib/widgets/brain/capability_default_section.dart'),
    deskClient: readIn(DESKTOP_ROOT, 'src/lib/telencephalonClient.ts'),
    deskCard: readIn(DESKTOP_ROOT, 'src/components/business/CapabilityDefaultsCard.tsx'),
  };
}

export function evaluate(sources) {
  const findings = [];
  const add = (rule, file, detail) => findings.push({ rule, file, detail });

  const telLobeApi = stripComments(sources.telLobeApi || '');
  const telProviders = stripComments(sources.telProviders || '');
  const telVoice = stripComments(sources.telVoice || '');
  const telCache = stripComments(sources.telCache || '');
  const synVoices = stripComments(sources.synVoices || '');
  const encDefaults = stripComments(sources.encDefaults || '');
  const encSurface = stripComments(sources.encSurface || '');
  const mobClient = stripComments(sources.mobClient || '');
  const mobProvider = stripComments(sources.mobProvider || '');
  const mobVoiceRow = stripComments(sources.mobVoiceRow || '');
  const deskClient = stripComments(sources.deskClient || '');
  const deskCard = stripComments(sources.deskCard || '');

  // ── V1 出厂表面 ──────────────────────────────────────────────────────
  {
    const missing = requireAll(synVoices, [
      'pub fn voices_for_model',
      'MINIMAX_SPEECH_VOICES',
    ]);
    if (missing.length) {
      add('V1', 'synapse/src/providers/voices.rs', '缺 ' + missing.join(' / '));
    }
  }

  // ── V2 目录面（两端下拉的候选来源）────────────────────────────────────
  {
    const missing = requireAll(telLobeApi, [
      'voices: BTreeMap<String, Vec<String>>',
      'voice_catalog()',
    ]);
    if (missing.length) {
      add('V2', 'telencephalon/src/api/lobe_manifest.rs', '缺 ' + missing.join(' / '));
    }
    const missingProviders = requireAll(telProviders, [
      'pub async fn voice_catalog',
      'voices::voices_for_model',
    ]);
    if (missingProviders.length) {
      add('V2', 'telencephalon/src/api/providers.rs', '缺 ' + missingProviders.join(' / '));
    }
  }

  // ── V3 真源面（大脑面第三格）─────────────────────────────────────────
  {
    const missing = requireAll(encDefaults, [
      'pub tts_voice: Option<String>',
      'pub tts_voice: Option<Option<String>>',
      'next.tts_voice = voice.clone()',
    ]);
    if (missing.length) {
      add('V3', 'encephalon/src/model_defaults.rs', '缺 ' + missing.join(' / '));
    }
  }

  // ── V4 下发面（端脑继承缓存）─────────────────────────────────────────
  {
    const missing = requireAll(telCache, [
      'pub async fn set_tts_voice',
      'pub async fn tts_voice',
    ]);
    if (missing.length) {
      add('V4', 'telencephalon/src/registry/cache.rs', '缺 ' + missing.join(' / '));
    }
    const missingSurface = requireAll(encSurface, ['set_tts_voice(body.tts_voice.clone())']);
    if (missingSurface.length) {
      add('V4', 'encephalon/src/surface.rs', '缺 ' + missingSurface.join(' / '));
    }
  }

  // ── V5 消费面（voice 面的解析序：显式 → 继承 → 族默认）───────────────
  {
    // ⚠️ 判**调用形状**（`lobe_cache.tts_voice()`），不判裸词 —— 裸词会被
    // 注释喂饱（「判名字在场 ≠ 判行为」那一族）。
    const missing = requireAll(telVoice, [
      'lobe_cache.tts_voice()',
      'inherited_voice',
    ]);
    if (missing.length) {
      add('V5', 'telencephalon/src/api/voice.rs', '缺 ' + missing.join(' / '));
    }
  }

  // ── V6 客户端面（两端：写第三格 ＋ 读当前值 ＋ 音色下拉在场）──────────
  {
    if (hits(mobClient, "'tts_voice'") === 0) {
      add('V6', 'shadow-mobile/…/telencephalon_client.dart', '写侧载荷缺 tts_voice 那一格');
    }
    if (hits(mobProvider, "json['tts_voice']") === 0) {
      add('V6', 'shadow-mobile/…/brain_model_source_provider.dart', '读侧不许漏 tts_voice（当前值）');
    }
    if (hits(mobVoiceRow, 'ttsVoice') === 0 || hits(mobVoiceRow, 'tts-voice-') === 0) {
      add('V6', 'shadow-mobile/…/capability_default_section.dart', '音色下拉不在场');
    }
    if (hits(deskClient, 'tts_voice') === 0) {
      add('V6', 'shadow-desktop/src/lib/telencephalonClient.ts', '客户端缺 tts_voice（第三格）');
    }
    if (hits(deskCard, 'ttsVoice') === 0 || hits(deskCard, 'applyVoice') === 0) {
      add('V6', 'shadow-desktop/…/CapabilityDefaultsCard.tsx', '音色下拉不在场');
    }
  }

  return findings;
}

/** 合成夹具（自检用）—— 每一段都要能被变异打掉。 */
export function fixture(over = {}) {
  const base = {
    telLobeApi: [
      'pub struct CapabilityCatalogView { capabilities: Vec<&\'static str>, voices: BTreeMap<String, Vec<String>> }',
      'let voices = store.voice_catalog().await;',
    ].join(NL),
    telProviders: [
      'pub async fn voice_catalog(&self) -> BTreeMap<String, Vec<String>> {',
      '    let voices = synapse::providers::voices::voices_for_model(&m.model_id);',
      '}',
    ].join(NL),
    telVoice: [
      'async fn synthesize_speech(state: AppState, req: SynthesizeRequest) {',
      '    let inherited_voice = state.lobe_cache.tts_voice().await;',
      '    let voice = req.voice.as_deref().map(str::trim).filter(|s| !s.is_empty()).or(inherited_voice.as_deref());',
      '}',
    ].join(NL),
    telCache: [
      'pub async fn set_tts_voice(&self, voice: Option<String>) { }',
      'pub async fn tts_voice(&self) -> Option<String> { None }',
    ].join(NL),
    synVoices: [
      'const MINIMAX_SPEECH_VOICES: &[&str] = &["female-shaonv"];',
      "pub fn voices_for_model(model: &str) -> &'static [&'static str] { &[] }",
    ].join(NL),
    encDefaults: [
      'pub struct BrainModelDefaults { pub defaults: CapabilityDefaults, pub tts_voice: Option<String> }',
      'pub struct BrainModelDefaultsPatch { pub tts_voice: Option<Option<String>> }',
      'pub fn merge(c: &BrainModelDefaults, p: &BrainModelDefaultsPatch) -> BrainModelDefaults { if let Some(voice) = &p.tts_voice { next.tts_voice = voice.clone(); } c.clone() }',
    ].join(NL),
    encSurface: [
      'async fn inherit_defaults_to_endbrain(state: &AppState, body: &BrainModelDefaults) {',
      '    state.lobe_cache.set_tts_voice(body.tts_voice.clone()).await;',
      '}',
    ].join(NL),
    mobClient: [
      "'tts_voice': ttsVoice.value,",
    ].join(NL),
    mobProvider: [
      "final rawVoice = json['tts_voice'];",
    ].join(NL),
    mobVoiceRow: [
      'class _TtsVoiceRow { final String? currentVoice; }',
      'currentVoice: defaultsAsync.valueOrNull?.ttsVoice,',
      "key: ValueKey<String>('tts-voice-')",
    ].join(NL),
    deskClient: [
      'tts_voice',
    ].join(NL),
    deskCard: [
      'const [ttsVoice, setTtsVoice] = useState<string | null>(null);',
      'const applyVoice = useCallback(',
    ].join(NL),
  };
  return { ...base, ...over };
}

/** 自检：每条判据一种坏法 ⇒ ⇒ 各自**恰好**命中自己那条。 */
function selfTest() {
  const cases = [
    ['V1', { synVoices: "pub fn voices_for_model(m: &str) -> &'static [&'static str] { &[] }" }],
    ['V2', { telLobeApi: 'pub struct CapabilityCatalogView { capabilities: Vec<&\'static str> }' }],
    ['V3', { encDefaults: 'pub struct BrainModelDefaults { pub defaults: CapabilityDefaults }' }],
    ['V4', { telCache: 'pub async fn tts_voice(&self) -> Option<String> { None }' }],
    ['V5', { telVoice: 'async fn synthesize_speech(state: AppState, req: SynthesizeRequest) { let inherited_voice = state.lobe_cache.tts_voiceX().await; }' }],
    ['V6', { mobClient: 'Future<Map<String, dynamic>> setBrainModelDefaults() async => {}' }],
  ];
  let failed = 0;
  for (const [rule, over] of cases) {
    const findings = evaluate(fixture(over));
    const hit = findings.filter((f) => f.rule === rule);
    const others = findings.filter((f) => f.rule !== rule);
    if (hit.length === 0) {
      console.log('  ❌ ' + rule + ' 变异**没被逮到**（这条判据钝了）');
      failed++;
    } else if (others.length > 0) {
      console.log('  ⚠️ ' + rule + ' 变异牵连了别的判据：' + others.map((f) => f.rule).join(','));
      failed++;
    } else {
      console.log('  ✅ ' + rule + ' 恰好命中自己那条');
    }
  }
  const base = evaluate(fixture());
  if (base.length > 0) {
    console.log('  ❌ 夹具基线不是全绿：' + base.map((f) => f.rule + ' ' + f.file).join(' | '));
    failed++;
  } else {
    console.log('  ✅ 夹具基线全绿');
  }
  if (failed > 0) {
    console.log('❌ 自检失败：' + failed + ' 处');
    return 1;
  }
  console.log('✅ 判据自检通过：' + cases.length + '/' + cases.length);
  return 0;
}

function main() {
  if (process.argv.includes('--self-test')) {
    process.exit(selfTest());
  }
  const sources = collect();
  // ⚠️ 纪律 D5（no-cannot-judge-exit）：源读不到 ⇒ ⇒ 那一格**从没被查过**
  //   ⇒ ⇒ 必须说「判不了」（退出码 2），不许打成绿。
  const missing = Object.keys(sources).filter((k) => sources[k] === null);
  if (missing.length > 0) {
    console.log(
      '⚠ **判不了**（退出码 2）：读不到 ' + missing.join(' / ') +
      ' ⇒ ⇒ 那几格从没被查过 ⇒ ⇒ 不许当成绿。',
    );
    process.exit(2);
  }
  const findings = evaluate(sources);
  if (findings.length > 0) {
    for (const f of findings) {
      console.log('❌ [' + f.rule + '] ' + f.file + ' —— ' + f.detail);
    }
    console.log('❌ TTS 音色面接缝闸红：' + findings.length + ' 条');
    process.exit(1);
  }
  console.log('✅ TTS 音色面接缝闸绿：' + RULE_COUNT + '/' + RULE_COUNT + ' 条判据');
}

if (process.argv[1] && process.argv[1].endsWith('check-tts-voice-surface.mjs')) {
  main();
}
