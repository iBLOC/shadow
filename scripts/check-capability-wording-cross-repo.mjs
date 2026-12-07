#!/usr/bin/env node
/**
 * 闸：**两仓的「能力档文案」不许漂** —— 桌面端与移动端对**同一个能力档**
 * 必须说**同一句话**。
 * ============================================================================
 *
 * ## 它守的是什么
 *
 *   ⚠️ **两个客户端各有一份能力档词表** ⇒ ⇒ 改一边忘了另一边 ⇒ ⇒ 同一档能力
 *      在手机上叫「文本」、在桌面上叫「文本模型」⇒ ⇒ **用户以为是两个东西**。
 *      （这一族在 2026-12-07 真撞出来：移动端 `capLlm` 是「文本」，桌面端
 *      `capabilityDefaults.llm` 是「文本模型」，而移动端**自己**的 `modelClassLlm`
 *      也已经是「文本模型」⇒ ⇒ 同一个概念三处、两个说法。）
 *
 * ⚠️ **为什么已有闸管不到这一段**：
 *   ❶ `check-i18n-key-completeness.mjs` —— 只管**桌面端**那一半（它自己写着
 *      「移动端是 arb ＋ 生成物，形状不同，**不在本闸范围**」）。
 *   ❷ `check-l10n-generated-sync.mjs` —— 只看移动端**键的集合**、**不看值**
 *      （它自己写着「只看键的集合，不看值 ⇒ ⇒ 文案写得好不好不是这一格的事」）。
 *   ⇒ ⇒ **两仓之间**那一段**没人管** ⇒ ⇒ 这一道闸补的就是那段。
 *
 * ⚠️ **它比的是哪两个槽（**别比错**）**：
 *   · 桌面端 `capabilityDefaults.{llm,asr,tts,vad}` —— **标签槽**（说人话的那一份）。
 *   · 桌面端 `discovery.capabilitiesList.{llm,asr,tts,vad}` —— **缩写表**
 *     （LLM／ASR／TTS／VAD）⇒ ⇒ **不在本闸范围**（那是「能力代码表」，不是标签；
 *     比它 ⇒ ⇒ 两边都得改成缩写 ⇒ ⇒ 那是**另一个**产品裁决，不归这一格）。
 *   · 移动端 `lib/l10n/app_{zh,en}.arb` 的 `capLlm／capAsr／capTts／capVad`。
 *
 * ## 它怎么判（四条）
 *
 *   ❶ 桌面端标签槽那四档**都要有**（缺 ⇒ 红）。
 *   ❷ 移动端 arb 那四档**都要有**（缺 ⇒ 红）。
 *   ❸ 中文：**逐字相同**。
 *   ❹ 英文：**逐字相同**。
 *
 * ## 覆盖面（写清楚，免得后来人以为它管了全仓）
 *
 *   · **只管这四档**（llm／asr／tts／vad）—— 能力档词表的**交集**。
 *   · **只管标签槽**（`capabilityDefaults`）—— 缩写表、说明文案、模型形态（modelClass）
 *     **都不在范围内**（那些槽各有各的语义 ⇒ ⇒ 比它们＝比错东西）。
 *
 * ## 退出码
 *
 *   0 绿 / 1 红 / **2 判不了**（词表读不到 ⇒ ⇒ ≠ 没问题）。
 *
 * 用法：
 *   node scripts/check-capability-wording-cross-repo.mjs
 *   node scripts/check-capability-wording-cross-repo.mjs --self-test
 *   node scripts/check-capability-wording-cross-repo.mjs --json
 */

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

const FILES = {
  desktopZh: join(REPO_ROOT, 'shadow-desktop', 'src', 'i18n', 'zh-CN.json'),
  desktopEn: join(REPO_ROOT, 'shadow-desktop', 'src', 'i18n', 'en-US.json'),
  mobileZh: join(REPO_ROOT, 'shadow-mobile', 'lib', 'l10n', 'app_zh.arb'),
  mobileEn: join(REPO_ROOT, 'shadow-mobile', 'lib', 'l10n', 'app_en.arb'),
};

/** **桌面端那个标签槽**（**不是** `discovery.capabilitiesList` 那个缩写表）。 */
export const DESKTOP_SLOT = 'capabilityDefaults';

/** **两端各叫什么** ⇒ ⇒ 桌面端 `llm` ↔ 移动端 `capLlm`（**不许按同名字面猜**）。 */
export const PAIRS = [
  { cap: 'llm', desktop: 'llm', mobile: 'capLlm' },
  { cap: 'asr', desktop: 'asr', mobile: 'capAsr' },
  { cap: 'tts', desktop: 'tts', mobile: 'capTts' },
  { cap: 'vad', desktop: 'vad', mobile: 'capVad' },
];

export const RULE_COUNT = 4;

function readText(p) {
  try {
    return readFileSync(p, 'utf8');
  } catch {
    return null;
  }
}

/** **桌面端 i18n** ⇒ ⇒ 取那个标签槽的四个词。 */
export function desktopLabels(text) {
  const obj = JSON.parse(text);
  const slot = obj?.[DESKTOP_SLOT];
  if (!slot || typeof slot !== 'object') return null;
  const out = {};
  for (const p of PAIRS) out[p.cap] = typeof slot[p.desktop] === 'string' ? slot[p.desktop] : null;
  return out;
}

/**
 * **移动端 arb** ⇒ ⇒ 取那四个词。
 * ⚠️ **不走 `JSON.parse`** —— arb 是 JSON，但生成工具链允许它带尾逗号／注释
 * ⇒ ⇒ 判据不许因为「形状差一点」就判不了 ⇒ ⇒ 退回**字面抽取**。
 */
export function mobileLabels(text) {
  const out = {};
  for (const p of PAIRS) {
    const re = new RegExp('"' + p.mobile + '"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"');
    const m = text.match(re);
    out[p.cap] = m ? m[1] : null;
  }
  return out;
}

/**
 * **判读那一半（纯函数）** —— 不碰磁盘 ⇒ ⇒ 自检可以在**内存里**注入缺陷。
 *
 * @param {{desktopZh:object, desktopEn:object, mobileZh:object, mobileEn:object}} world
 */
export function evaluate(world) {
  const violations = [];
  let checks = 0;

  // ❶ 桌面端标签槽那四档都要有。
  for (const side of ['desktopZh', 'desktopEn']) {
    for (const p of PAIRS) {
      checks++;
      const v = world[side][p.cap];
      if (typeof v !== 'string' || v.length === 0) {
        violations.push({
          kind: 'missing-desktop',
          side,
          cap: p.cap,
          text: `❌ [missing-desktop] 桌面端 ${DESKTOP_SLOT}.${p.desktop}（${side === 'desktopZh' ? 'zh' : 'en'}）**不在** ⇒ ⇒ 这一档在桌面端没有标签 ⇒ ⇒ 那一行会显示成生词或空`,
        });
      }
    }
  }

  // ❷ 移动端 arb 那四档都要有。
  for (const side of ['mobileZh', 'mobileEn']) {
    for (const p of PAIRS) {
      checks++;
      const v = world[side][p.cap];
      if (typeof v !== 'string' || v.length === 0) {
        violations.push({
          kind: 'missing-mobile',
          side,
          cap: p.cap,
          text: `❌ [missing-mobile] 移动端 ${p.mobile}（${side === 'mobileZh' ? 'zh' : 'en'}）**不在** ⇒ ⇒ 这一档在移动端没有标签 ⇒ ⇒ 那一行会显示成生词或空`,
        });
      }
    }
  }

  // ❸❹ 两端逐字相同（zh / en 各一轮）。
  for (const [dSide, mSide, lang] of [
    ['desktopZh', 'mobileZh', 'zh'],
    ['desktopEn', 'mobileEn', 'en'],
  ]) {
    for (const p of PAIRS) {
      checks++;
      const d = world[dSide][p.cap];
      const m = world[mSide][p.cap];
      if (typeof d !== 'string' || typeof m !== 'string') continue; // 缺档那一格已经报过了。
      if (d !== m) {
        violations.push({
          kind: 'wording-drift',
          side: lang,
          cap: p.cap,
          text: `❌ [wording-drift] ${lang}：桌面端 ${DESKTOP_SLOT}.${p.desktop}＝「${d}」，移动端 ${p.mobile}＝「${m}」⇒ ⇒ **同一档能力两个客户端各说各话**（用户会以为是两个东西）`,
        });
      }
    }
  }

  return { violations, checks };
}

/** 一份**两边一致**的夹具** ⇒ ⇒ 自检的基线必须是绿的。 */
function fixture() {
  const world = {
    desktopZh: { llm: '文本模型', asr: '语音识别', tts: '语音合成', vad: '语音活动检测' },
    desktopEn: { llm: 'Text model', asr: 'Speech recognition', tts: 'Speech synthesis', vad: 'Voice activity detection' },
    mobileZh: { llm: '文本模型', asr: '语音识别', tts: '语音合成', vad: '语音活动检测' },
    mobileEn: { llm: 'Text model', asr: 'Speech recognition', tts: 'Speech synthesis', vad: 'Voice activity detection' },
  };
  return world;
}

function loadWorld() {
  const texts = {};
  for (const [k, p] of Object.entries(FILES)) {
    if (!existsSync(p)) return { error: `词表读不到：${p}` };
    const t = readText(p);
    if (t === null) return { error: `词表读不到：${p}` };
    texts[k] = t;
  }
  let desktopZh;
  let desktopEn;
  try {
    desktopZh = desktopLabels(texts.desktopZh);
    desktopEn = desktopLabels(texts.desktopEn);
  } catch (e) {
    return { error: `桌面端 i18n 解析失败：${e.message}` };
  }
  if (!desktopZh || !desktopEn) return { error: `桌面端 i18n 里没有 ${DESKTOP_SLOT} 那个标签槽` };
  return {
    world: {
      desktopZh,
      desktopEn,
      mobileZh: mobileLabels(texts.mobileZh),
      mobileEn: mobileLabels(texts.mobileEn),
    },
  };
}

// ---------------------------------------------------------------------------
// 真判
// ---------------------------------------------------------------------------
function runReal(json) {
  const loaded = loadWorld();
  if (loaded.error) {
    console.error(`✖ 判不了：${loaded.error}`);
    return 2;
  }
  const { violations, checks } = evaluate(loaded.world);
  if (json) {
    console.log(JSON.stringify({ gate: 'capability-wording-cross-repo', checks, violations }, null, 2));
  } else if (violations.length === 0) {
    console.log(`✔ 两仓能力档文案：${PAIRS.length} 档 × 2 语种 = ${checks} 格，逐字一致`);
  } else {
    console.error(`✖ 两仓能力档文案：${violations.length} 条红（${checks} 格）`);
    for (const v of violations) console.error('   ' + v.text);
  }
  return violations.length === 0 ? 0 : 1;
}

// ---------------------------------------------------------------------------
// 自检 —— 证明这道闸**真的会红**
// ---------------------------------------------------------------------------
function runSelfTest() {
  const results = [];
  const check = (name, ok, detail) => {
    results.push({ name, ok, detail });
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' —— ' + detail : ''}`);
  };

  // 基线：夹具本身是绿的。
  const base = evaluate(fixture());
  check('夹具基线全绿', base.violations.length === 0, JSON.stringify(base.violations.map((v) => v.kind)));

  // ❶ 注入「中文这一格漂了」⇒ ⇒ **恰好一条** wording-drift。
  const drift = fixture();
  drift.mobileZh.vad = '语音检测';
  const driftOut = evaluate(drift);
  const driftRows = driftOut.violations.filter((v) => v.kind === 'wording-drift');
  check(
    '注入中文漂移 ⇒ 恰好 1 条 wording-drift',
    driftRows.length === 1 && driftRows[0].cap === 'vad' && driftRows[0].side === 'zh',
    `得到 ${driftRows.length} 条：${driftRows.map((v) => `${v.side}/${v.cap}`).join(',')}`,
  );

  // ❷ 注入「桌面端那一档没了」⇒ ⇒ **恰好一条** missing-desktop（不许顺手报成漂移）。
  const missing = fixture();
  delete missing.desktopEn.vad;
  const missOut = evaluate(missing);
  const missRows = missOut.violations.filter((v) => v.kind === 'missing-desktop');
  const missDrift = missOut.violations.filter((v) => v.kind === 'wording-drift');
  check(
    '注入桌面端缺档 ⇒ 恰好 1 条 missing-desktop 且**不**误报成漂移',
    missRows.length === 1 && missRows[0].cap === 'vad' && missDrift.length === 0,
    `missing=${missRows.length} drift=${missDrift.length}`,
  );

  // ❸ 注入「移动端那一档没了」⇒ ⇒ **恰好一条** missing-mobile。
  const missingMobile = fixture();
  missingMobile.mobileZh.vad = '';
  const mmOut = evaluate(missingMobile);
  const mmRows = mmOut.violations.filter((v) => v.kind === 'missing-mobile');
  check('注入移动端缺档 ⇒ 恰好 1 条 missing-mobile', mmRows.length === 1 && mmRows[0].cap === 'vad', `得到 ${mmRows.length} 条`);

  // ❹ 注入「两端同时漂」⇒ ⇒ 两条（zh/en 各一）⇒ ⇒ 证明不是只查中文。
  const both = fixture();
  both.mobileZh.vad = 'x';
  both.mobileEn.vad = 'y';
  const bothOut = evaluate(both);
  const bothRows = bothOut.violations.filter((v) => v.kind === 'wording-drift');
  check('注入两端同时漂 ⇒ 恰好 2 条（zh/en 各一）', bothRows.length === 2, `得到 ${bothRows.length} 条`);

  // ❺ 判据形状：**不许**因为「缺档」而把那一格也报成漂移（双报＝噪声）。
  const noDouble = missDrift.length === 0;
  check('缺档那一格不许双报（缺档与漂移互斥）', noDouble, `drift=${missDrift.length}`);

  const passed = results.filter((r) => r.ok).length;
  console.log(`\nself-test: ${passed}/${results.length} PASS`);
  return passed === results.length ? 0 : 1;
}

const args = process.argv.slice(2);
if (args.includes('--self-test')) {
  process.exit(runSelfTest());
}
process.exit(runReal(args.includes('--json')));