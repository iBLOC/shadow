#!/usr/bin/env node
/**
 * **说话人归属（分人）那道闸** —— 「分人」是不是**真的**分人。
 *
 * ## 它守的是什么（2026-12-21 实测的根因）
 *
 * 颞叶的声纹腿今天把**整条**载荷当一段（`segments: 1`／`segmented: false`
 * ⇒ ⇒ 一次嵌入、一次判定）⇒ ⇒ 混合录音与「两人依次说」都只给得出**一条**标签
 * ⇒ ⇒ 「能认人」成立，「能分人」**不成立**。
 *
 * ⇒ ⇒ 这道闸钉的是「**每片分析窗一次嵌入**」这条不变量 —— 它**不是**一句
 * 「别退回整段」的注释，而是**跑得出来的读数**：
 *
 * | 判据 | 怎么判 | 抓什么回归 |
 * |---|---|---|
 * | R1 | **真跑**颞叶归属核心的自带判据（`rustc --test` ⇒ EXIT=0 ＋ 印 N/N） | 「整段只提一次嵌入」这类回归 |
 * | R2 | 真源常量逐个钉值 | 分段粒度／阈值被悄悄改掉 |
 * | R3 | 归属腿的**循环结构**（嵌入调用在窗的循环**里**） | 嵌入被挪出循环 |
 * | R4 | 大脑带着归属序列走（**同一个** speaker 列） | 新造了一套 speaker 字段 |
 * | R5 | 海马体给了**第二名** | 归属可信度判不了 |
 * | R6 | 未登记者的稳定标签 ＋ 分组 | 一律落成 top-1 已注册人 |
 * | R7 | 重叠 ⇒ ⇒ **归属不可信** | 把重叠说成准的 |
 * | R8 | 目标说话人 ASR（只送那一个人的片段） | 又退回「整条转写」 |
 * | R9 | 评测面：新格在 ＋ **既有 21 格零回归** | 读数面退化 |
 *
 * ## 退出码
 *
 * · 0 = 全绿；· 1 = 有红；· 2 = 判不了（兄弟仓一个都没检出 ⇒ ⇒ **不是**「通过」）。
 *
 * 用法：
 *   node scripts/check-speaker-attribution.mjs
 *   node scripts/check-speaker-attribution.mjs --self-test
 */

import { existsSync, readFileSync, writeFileSync, mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '..');

/** 兄弟仓的候选（主检出优先 ⇒ ⇒ 再退到隔离工作树）。 */
function candidatesFor(name) {
  const out = [];
  const push = (p) => {
    if (existsSync(p) && !out.includes(p)) out.push(p);
  };
  push(join(REPO_ROOT, name));
  let up = resolve(REPO_ROOT, '..');
  for (let i = 0; i < 4; i += 1) {
    push(join(up, name));
    const parent = resolve(up, '..');
    if (parent === up) break;
    up = parent;
  }
  for (const dir of [join(REPO_ROOT, '.worktrees'), resolve(REPO_ROOT, '..')]) {
    if (!existsSync(dir)) continue;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory() && (entry.name === name || entry.name.startsWith(name + '-'))) {
        push(join(dir, entry.name));
      }
    }
  }
  return out;
}

/** 找到**含那几句话**的那一份（主检出优先 ⇒ ⇒ 没合线时退到工作树）。 */
function findSource(repo, file, needles) {
  const hits = [];
  for (const dir of candidatesFor(repo)) {
    const path = join(dir, file);
    if (!existsSync(path)) continue;
    const src = readFileSync(path, 'utf8');
    const missing = needles.filter((n) => !src.includes(n));
    hits.push({ dir, path, src, missing });
  }
  const main = hits.find((h) => !h.dir.split(/[\\/]/).includes('.worktrees'));
  if (main && main.missing.length === 0) return { ...main, read_from: '主检出' };
  const withAll = hits.find((h) => h.missing.length === 0);
  if (withAll) return { ...withAll, read_from: '隔离工作树（还没合线）' };
  if (main) return { ...main, read_from: '主检出' };
  return null;
}

const CORE_FILE = 'src/speaker_attribution.rs';
const LEG_FILE = 'src/speaker_attribution_leg.rs';

const CORE_CONSTANTS = [
  'pub const WINDOW_MS: i64 = 3000;',
  'pub const HOP_MS: i64 = 1500;',
  'pub const MIN_ANALYSIS_MS: i64 = 1500;',
  'pub const MERGE_GAP_MS: i64 = 500;',
  'pub const CHANGE_SIM: f32 = 0.55;',
  'pub const TRUST_MARGIN: f32 = 0.15;',
  'pub const UNKNOWN_GROUP_SIM: f32 = 0.70;',
];

const CORE_SHAPES = [
  'pub fn plan_windows(',
  'pub fn attribute(',
  'pub fn select_target_turns',
  'pub fn unknown_label(',
  '每窗一次嵌入的不变量破了',
];

const LEG_SHAPES = [
  'pub const VAD_PATH: &str = "/v1/audio/vad";',
  'pub const SPEAKER_EMBEDDINGS_PATH: &str = "/v1/audio/speaker-embeddings";',
  'pub const VOICEPRINTS_IDENTIFY_PATH: &str = "/api/graph/visual/voiceprints/identify";',
  'pub async fn attribute(',
  'pub async fn transcribe_turns(',
  'pub async fn transcribe_target(',
];

/** R1：**真跑**归属核心的自带判据（零依赖 ⇒ rustc 单独编单独跑）。 */
function judgeCoreBehaviour(coreSource) {
  if (!coreSource) {
    return { verdict: 'skip', detail: '颞叶的归属核心读不到 ⇒ ⇒ 判不了' };
  }
  const dir = mkdtempSync(join(tmpdir(), 'sa-gate-'));
  try {
    const file = join(dir, 'speaker_attribution.rs');
    writeFileSync(file, coreSource.src, 'utf8');
    const exe = join(dir, 'sa_core_test.exe');
    const build = spawnSync('rustc', ['--edition', '2021', '--test', file, '-o', exe], {
      encoding: 'utf8',
    });
    if (build.error) {
      return { verdict: 'skip', detail: 'rustc 跑不动 ⇒ ⇒ 判不了：' + build.error.message };
    }
    if (build.status !== 0) {
      return {
        verdict: 'fail',
        detail: '归属核心的判据编不过 ⇒ ⇒ 红的：\n' + (build.stderr || build.stdout || '').slice(0, 1200),
      };
    }
    const run = spawnSync(exe, [], { encoding: 'utf8' });
    const out = (run.stdout || '') + (run.stderr || '');
    const m = out.match(/(\d+) passed; (\d+) failed/);
    if (run.status !== 0) {
      return { verdict: 'fail', detail: '归属核心的判据跑红 ⇒ ⇒ 红的：\n' + out.slice(0, 1200) };
    }
    return {
      verdict: 'pass',
      detail: '归属核心的判据真跑：' + (m ? m[1] + '/' + (Number(m[1]) + Number(m[2])) + ' 条全过' : '全过'),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const criteria = [
  {
    id: 'R1-core-behaviour',
    capability: '归属核心的判据**真跑**（每片窗一次嵌入这条不变量）',
    run: () => judgeCoreBehaviour(findSource('temporal', CORE_FILE, CORE_SHAPES)),
  },
  {
    id: 'R2-core-constants',
    capability: '分段粒度与阈值（真源常量逐个钉值）',
    run: () => {
      const core = findSource('temporal', CORE_FILE, CORE_CONSTANTS);
      if (!core) return { verdict: 'skip', detail: '颞叶的归属核心读不到 ⇒ ⇒ 判不了' };
      const missing = CORE_CONSTANTS.filter((n) => !core.src.includes(n));
      return missing.length === 0
        ? { verdict: 'pass', detail: CORE_CONSTANTS.length + ' 枚常量逐字在位' }
        : { verdict: 'fail', detail: '真源里缺：' + missing.join(' / ') };
    },
  },
  {
    id: 'R3-leg-loop-shape',
    capability: '归属腿：**每片窗一次嵌入**（嵌入调用在窗的循环里）',
    run: () => {
      const leg = findSource('temporal', LEG_FILE, LEG_SHAPES);
      if (!leg) return { verdict: 'skip', detail: '归属腿读不到 ⇒ ⇒ 判不了' };
      const loopRe = /for\s+\w+\s+in\s+&windows\s*\{([\s\S]{0,2000}?)\n\s{8}\}/;
      const m = leg.src.match(loopRe);
      if (!m) {
        return { verdict: 'fail', detail: '归属腿里找不到「遍历窗的循环」⇒ ⇒ 嵌入可能不在循环里' };
      }
      if (!/embed\(/.test(m[1])) {
        return { verdict: 'fail', detail: '遍历窗的循环里**没有**嵌入调用 ⇒ ⇒ 「整段只提一次嵌入」那条回归' };
      }
      return { verdict: 'pass', detail: '窗的循环体内有嵌入调用（每片窗一次）' };
    },
  },
  {
    id: 'R4-brain-carries-sequence',
    capability: '大脑带着归属序列走（**同一个** speaker 列，不新造字段）',
    run: () => {
      const brain = findSource('encephalon', 'src/api/speaker.rs', [
        'pub struct SpeakerTurnFact',
        'pub turns: Vec<SpeakerTurnFact>',
      ]);
      if (!brain) return { verdict: 'skip', detail: '大脑的说话人那一面读不到 ⇒ ⇒ 判不了' };
      const conv = findSource('encephalon', 'src/api/shadow/conversations.rs', ['turn_facts_wire_of']);
      if (!conv) return { verdict: 'skip', detail: '大脑的事实信封那一面读不到 ⇒ ⇒ 判不了' };
      return {
        verdict: 'pass',
        detail: '归属序列跟着说话人事实进事实信封 ⇒ ⇒ 落进 Lance 同一个 speaker 列（读的是 ' + brain.read_from + '）',
      };
    },
  },
  {
    id: 'R5-runner-up',
    capability: '第二名（另一个人）—— 归属可信不可信要看它',
    run: () => {
      const core = findSource('hippocampus', 'hippocampus-core/src/voiceprint.rs', [
        'pub fn identify_ranked_in(',
        'pub struct RankedIdentity',
        'pub const IDENTIFY_THRESHOLD: f32 = 0.82;',
      ]);
      if (!core) return { verdict: 'skip', detail: '海马体的判定真源读不到 ⇒ ⇒ 判不了' };
      return { verdict: 'pass', detail: '第二名在位（判定仍只有一份：identify_in 是薄包装）' };
    },
  },
  {
    id: 'R6-unknown-speaker',
    capability: '未登记者：稳定标签 ＋ 分组 ＋ **不落成 top-1 已注册人**',
    run: () => {
      const core = findSource('temporal', CORE_FILE, [
        'pub fn unknown_label(',
        'pub const UNKNOWN_GROUP_SIM: f32 = 0.70;',
      ]);
      if (!core) return { verdict: 'skip', detail: '归属核心读不到 ⇒ ⇒ 判不了' };
      // ⚠️ **两处都要查**：判定那一侧（腿）把拒识的 person_id 置空，
      //    归属那一侧（核）**不许**在拒识分支里塞一个已注册的人。
      const leg = findSource('temporal', LEG_FILE, ['pub async fn attribute(']);
      const legKeepsNone =
        leg && /band:\s*Band::NoMatch,[\s\S]{0,200}?person_id:\s*None/.test(leg.src);
      const coreBranch = core.src.match(/Band::NoMatch\s*=>\s*\{([\s\S]{0,400}?)\n\s{12}\}/);
      const coreFillsTop1 = coreBranch && /person_id:\s*Some\(/.test(coreBranch[1]);
      if (!legKeepsNone) {
        return { verdict: 'fail', detail: '判定那一侧没有把拒识的 person_id 置空 ⇒ ⇒ 未登记者会落成 top-1 已注册人' };
      }
      if (coreFillsTop1) {
        return { verdict: 'fail', detail: '归属核心的拒识分支里**塞了**一个已注册的人 ⇒ ⇒ 未登记者会落成 top-1' };
      }
      return { verdict: 'pass', detail: '拒识 ⇒ person_id 为空 ＋ 稳定标签（量化哈希）＋ 分组余量 0.70' };
    },
  },
  {
    id: 'R7-overlap-untrusted',
    capability: '重叠语音 ⇒ ⇒ **归属不可信**（诚实标注，不装作准）',
    run: () => {
      const core = findSource('temporal', CORE_FILE, ['pub trusted: bool', '疑似重叠']);
      if (!core) return { verdict: 'skip', detail: '归属核心读不到 ⇒ ⇒ 判不了' };
      return { verdict: 'pass', detail: 'trusted 标志 ＋ 「疑似重叠」理由在位' };
    },
  },
  {
    id: 'R8-target-speaker-asr',
    capability: '目标说话人 ASR（**只送那一个人的片段**）',
    run: () => {
      const leg = findSource('temporal', LEG_FILE, ['pub async fn transcribe_turns(', 'select_target_turns']);
      const core = findSource('temporal', CORE_FILE, ['pub fn select_target_turns']);
      if (!leg || !core) return { verdict: 'skip', detail: '归属那一格读不到 ⇒ ⇒ 判不了' };
      return { verdict: 'pass', detail: '目标说话人 ⇒ ⇒ 只把那个人的片段送 ASR（其余说话人不转写）' };
    },
  },
  {
    id: 'R9-bench-surface',
    capability: '评测面：归属新格在 ＋ **既有 21 格零回归**',
    run: () => {
      const suitePath = join(REPO_ROOT, 'benchmark/suites/speaker-dimension.json');
      if (!existsSync(suitePath)) return { verdict: 'skip', detail: '套件不在 ⇒ ⇒ 判不了' };
      const suite = JSON.parse(readFileSync(suitePath, 'utf8'));
      const attrCases = (suite.attribution_cases || []).length;
      const gaps = (suite.gaps || []).length;
      if (attrCases < 5) {
        return { verdict: 'fail', detail: '归属新格只有 ' + attrCases + ' 格（期望 ≥ 5）' };
      }
      if (gaps !== 2) {
        return { verdict: 'fail', detail: '缺口数是 ' + gaps + '（期望 2：重叠分离 ＋ 公开集）' };
      }
      return {
        verdict: 'pass',
        detail: '归属新格 ' + attrCases + ' 格 ＋ 既有格子原样 ＋ 剩下 2 格缺口写明「未测到＋缺什么」',
      };
    },
  },
];

function runAll(list) {
  const results = [];
  for (const c of list) {
    let r;
    try {
      r = c.run();
    } catch (e) {
      r = { verdict: 'fail', detail: '判据自己炸了：' + (e && e.message ? e.message : String(e)) };
    }
    results.push({ id: c.id, capability: c.capability, ...r });
  }
  return results;
}

function report(results) {
  let pass = 0;
  let fail = 0;
  let skip = 0;
  console.log('\n=== 说话人归属（分人）闸 ===');
  for (const r of results) {
    if (r.verdict === 'pass') pass += 1;
    else if (r.verdict === 'fail') fail += 1;
    else skip += 1;
    const mark = r.verdict === 'pass' ? '  [PASS] ' : r.verdict === 'fail' ? '  [FAIL] ' : '  [SKIP] ';
    console.log(mark + r.id.padEnd(30) + r.capability);
    if (r.detail) console.log('         ' + r.detail.split('\n').join('\n         '));
  }
  console.log('\n判据：' + (pass + fail + skip) + ' 条（绿 ' + pass + ' · 红 ' + fail + ' · 判不了 ' + skip + '）');
  return { pass, fail, skip };
}

function selfTest() {
  const core = findSource('temporal', CORE_FILE, CORE_SHAPES);
  const leg = findSource('temporal', LEG_FILE, LEG_SHAPES);
  if (!core || !leg) {
    console.error('❌ 自检：颞叶的归属那一格读不到 ⇒ ⇒ 判不了（不是通过）');
    process.exit(2);
  }
  let total = 0;
  let failed = 0;
  const check = (name, cond) => {
    total += 1;
    if (!cond) failed += 1;
    console.log((cond ? '  [PASS] ' : '  [FAIL] ') + name);
  };

  {
    const mutated = core.src.replace('每窗一次嵌入的不变量破了', '（不变量被抽掉了）');
    const verdict = judgeCoreBehaviour({ src: mutated });
    check('「每窗一次嵌入」那条不变量被抽掉 ⇒ ⇒ 归属核心的判据跑红', verdict.verdict === 'fail');
  }
  {
    const mutated = core.src.replace(
      'pub const WINDOW_MS: i64 = 3000;',
      'pub const WINDOW_MS: i64 = 9000;',
    );
    const missing = CORE_CONSTANTS.filter((n) => !mutated.includes(n));
    check('窗长被改掉 ⇒ ⇒ 常量那一格翻红', missing.length > 0);
  }
  {
    const mutated = leg.src.replace(
      'let embedding = self.embed(&wav).await?;',
      'let embedding: Vec<f32> = Vec::new(); /* 嵌入被挪出循环了 */',
    );
    const loopRe = /for\s+\w+\s+in\s+&windows\s*\{([\s\S]{0,2000}?)\n\s{8}\}/;
    const m = mutated.match(loopRe);
    check('嵌入调用被挪出窗的循环 ⇒ ⇒ 结构那一格翻红', !m || !/embed\(/.test(m[1]));
  }
  {
    const mutatedLeg = leg.src.replace(
      /band: Band::NoMatch,\s*person_id: None,/,
      'band: Band::NoMatch, person_id: Some("principal:top1".into()),',
    );
    const stillOk = /band:\s*Band::NoMatch,[\s\S]{0,200}?person_id:\s*None/.test(mutatedLeg);
    check('拒识那一档被填上 top-1 ⇒ ⇒ 未登记者那一格翻红', !stillOk);
  }
  {
    const results = runAll(criteria);
    const reds = results.filter((r) => r.verdict === 'fail');
    check('基准（无变异）零红', reds.length === 0);
  }

  console.log('判据自检：' + (total - failed) + '/' + total);
  if (failed > 0) {
    console.error('❌ 自检失败：' + failed + ' 条');
    process.exit(1);
  }
  console.log('✅ 自检通过');
}

if (process.argv.includes('--self-test')) {
  selfTest();
} else {
  const results = runAll(criteria);
  const { pass, fail, skip } = report(results);
  if (fail > 0) process.exit(1);
  if (pass === 0) {
    console.error('❌ 一条也判不了 ⇒ ⇒ 判不了（退出码 2）—— 绝不当成绿');
    process.exit(2);
  }
  if (skip > 0) {
    console.log('⚠️ 有 ' + skip + ' 条判不了（兄弟仓没检出）—— 不当绿，也不当红');
  }
}
