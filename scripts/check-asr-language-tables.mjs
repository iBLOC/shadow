#!/usr/bin/env node
/**
 * **ASR 官方语种清单的漂移闸** —— 拿 `fixtures/neuron-asr-official-languages.json`
 * （**从上游官方产物**重出的证据）与 `neuron/src/asr/language.rs` 的常量
 * **逐字比对**。
 *
 * # 为什么要有这一道闸
 *
 * 能力表的真源是**官方清单** ⇒ ⇒ 那些清单必须**逐字**钉在**上游自己声明的
 * 那一份**上 ⇒ ⇒ 而「上游自己声明的那一份」会变（上游换版本 ⇒ ⇒ 官方清单
 * 变）⇒ ⇒ Rust 那份常量**一定会漂** ⇒ ⇒ 漂了必须**立刻红**。
 *
 * ⚠ **顺序敏感** —— 清单是**逐条**比对的 ⇒ ⇒ 不是「集合相等」那种弱判据
 * ⇒ ⇒ 上游把两条对调了也会红。
 *
 * # 这一道闸钉三件事
 *
 * ❶ **每族一份常量** ＋ **声明的长度 == 实际条目数** ＋ **逐字 == fixture**。
 * ❷ **分派映射** —— `official_language_tags` 必须把每一族指到它那份常量
 *    （不是「某份常量」⇒ ⇒ 指错了 ⇒ ⇒ 那一族读的是别人的清单）。
 * ❸ **Cohere 运行时引用的是同一份** —— `cohere_asr_v2.rs` 里**不许**再有
 *    第二份 14 语字面清单（两份 ⇒ ⇒ 必漂 ⇒ ⇒ 官方清单改了运行时不跟）。
 *
 * # 跑法（父仓根）
 *
 *     node scripts/check-asr-language-tables.mjs
 *     node scripts/check-asr-language-tables.mjs --self-test
 *
 * 退出码：0＝逐字对得上；1＝有漂；2＝判不了（找不到 neuron 仓／fixture 不在）。
 */
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');
const FIXTURE = join(REPO, 'fixtures', 'neuron-asr-official-languages.json');

function die2(msg) {
  console.error('判不了：' + msg);
  process.exit(2);
}

function findNeuronRepo() {
  const candidates = [
    process.env.NEURON_REPO,
    resolve(REPO, '..', 'neuron'),
    resolve(REPO, 'neuron'),
  ].filter(Boolean);
  for (const c of candidates) {
    if (existsSync(resolve(c, 'Cargo.toml'))) return resolve(c);
  }
  return null;
}

/** fixture 族 ＝ Rust 族键 ＝ Rust 常量名。 */
const FAMILIES = [
  { fixtureKey: 'sensevoice', rustKey: 'sensevoice', constName: 'SENSEVOICE_TAGS' },
  { fixtureKey: 'whisper-multilingual', rustKey: 'whisper', constName: 'WHISPER_MULTILINGUAL_TAGS' },
  { fixtureKey: 'whisper-en', rustKey: 'whisper-en', constName: 'WHISPER_EN_TAGS' },
  { fixtureKey: 'cohere-transcribe-2', rustKey: 'cohere-transcribe-2', constName: 'COHERE_TRANSCRIBE_2_TAGS' },
  { fixtureKey: 'qwen3-asr', rustKey: 'qwen3-asr', constName: 'QWEN3_ASR_TAGS' },
];

/** **把 Rust 里的常量解析出来** —— 形状照着源码，不靠猜。 */
function parseConsts(src) {
  const out = new Map();
  const re = /pub const ([A-Z0-9_]+):\s*\[&str;\s*(\d+)\]\s*=\s*\[([\s\S]*?)\];/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    const tags = [...m[3].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
    out.set(m[1], { declared: Number(m[2]), tags });
  }
  return out;
}

/** **逐条比** —— 第一个不一样的位置要说出来（不许只说「不相等」）。 */
function firstDiff(a, b) {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    if (a[i] !== b[i]) {
      return { index: i, left: a[i] === undefined ? '(缺)' : a[i], right: b[i] === undefined ? '(缺)' : b[i] };
    }
  }
  return null;
}

/**
 * **闸本体** —— 纯函数（吃三份文本 ⇒ ⇒ 吐问题清单）⇒ ⇒ 自检能拿它做变异。
 */
function check(fixture, rustSrc, cohereSrc) {
  const problems = [];
  const rows = [];
  const consts = parseConsts(rustSrc);

  for (const fam of FAMILIES) {
    const upstream = fixture.families && fixture.families[fam.fixtureKey];
    if (!upstream) {
      problems.push('fixture 里没有 ' + fam.fixtureKey + ' 这一族');
      continue;
    }
    const c = consts.get(fam.constName);
    if (!c) {
      problems.push('Rust 里没有常量 ' + fam.constName);
      rows.push({ family: fam.fixtureKey, state: '缺常量' });
      continue;
    }
    if (c.declared !== c.tags.length) {
      problems.push(
        fam.constName + ' 声明的长度（' + c.declared + '）与实际条目数（' + c.tags.length + '）对不上'
      );
    }
    if (upstream.count !== upstream.tags.length) {
      problems.push(
        'fixture 的 ' + fam.fixtureKey + ' 记的 count（' + upstream.count + '）与条目数（' +
          upstream.tags.length + '）对不上'
      );
    }
    if (c.declared !== upstream.count) {
      problems.push(
        fam.constName + ' 的长度（' + c.declared + '）与上游那份（' + upstream.count + '）对不上'
      );
    }
    const d = firstDiff(c.tags, upstream.tags);
    if (d) {
      problems.push(
        fam.constName + ' 与上游那份逐字对不上：第 ' + (d.index + 1) + ' 条 ＝ ' + d.left +
          '（上游是 ' + d.right + '）'
      );
      rows.push({ family: fam.fixtureKey, state: '第 ' + (d.index + 1) + ' 条漂了' });
      continue;
    }
    // ❷ **分派映射** —— 那一族必须指到它自己的常量。
    const dispatch = '"' + fam.rustKey + '" => &' + fam.constName + ',';
    if (!rustSrc.includes(dispatch)) {
      problems.push('official_language_tags 没有把 "' + fam.rustKey + '" 指到 &' + fam.constName + ',');
      rows.push({ family: fam.fixtureKey, state: '分派没指对' });
      continue;
    }
    rows.push({ family: fam.fixtureKey, state: c.tags.length + ' 种逐字对得上' });
  }

  // ❸ **Cohere 运行时引用的是同一份** —— 不许第二份字面清单。
  if (!cohereSrc.includes('pub use crate::asr::language::COHERE_TRANSCRIBE_2_TAGS as LANGUAGES;')) {
    problems.push('cohere_asr_v2.rs 没有引用共享的 COHERE_TRANSCRIBE_2_TAGS（单一真源破了）');
  }
  const literal = /pub const LANGUAGES\s*:\s*\[&str;\s*\d+\]\s*=/.test(cohereSrc);
  if (literal) {
    problems.push('cohere_asr_v2.rs 里还有第二份 LANGUAGES 字面清单（两份 ⇒ ⇒ 必漂）');
  }
  return { problems, rows };
}

/** **本地产物在不在** —— 在 ⇒ 重算 sha256 对一遍；不在 ⇒ 明写「没量到」。 */
function checkLocalArtifacts(fixture) {
  const modelRoot =
    process.env.NEURON_ASR_MODEL_ROOT || join(homedir(), '.neuron', 'models', 'asr');
  const hfCache =
    process.env.HF_HUB_CACHE || join(homedir(), '.cache', 'huggingface', 'hub');
  const out = [];
  for (const [key, fam] of Object.entries(fixture.families || {})) {
    const src = fam.source || {};
    const abs =
      src.kind === 'model-dir'
        ? join(modelRoot, ...String(src.rel).split('/'))
        : src.kind === 'hf-cache'
          ? join(hfCache, ...String(src.rel).split('/'))
          : null;
    if (!abs || !existsSync(abs)) {
      out.push({ key, state: '本地产物没量到（不判红）' });
      continue;
    }
    const got = createHash('sha256').update(readFileSync(abs)).digest('hex').toUpperCase();
    out.push({
      key,
      state: got === fam.source_sha256 ? '上游产物逐字一致' : '⚠ 上游产物变了（sha256 对不上）',
    });
  }
  return out;
}

const neuronRepo = findNeuronRepo();
if (!neuronRepo) {
  die2('找不到兄弟仓 neuron（试过 NEURON_REPO / ../neuron / ./neuron）');
}
const rustPath = join(neuronRepo, 'src', 'asr', 'language.rs');
const coherePath = join(neuronRepo, 'src', 'asr', 'cohere_asr_v2.rs');
if (!existsSync(rustPath)) die2('neuron 的能力表不在：' + rustPath);
if (!existsSync(FIXTURE)) die2('fixture 不在：' + FIXTURE);

const fixture = JSON.parse(readFileSync(FIXTURE, 'utf8'));
const rustSrc = readFileSync(rustPath, 'utf8');
const cohereSrc = existsSync(coherePath) ? readFileSync(coherePath, 'utf8') : '';

// ── 自检：尺子有牙吗（变异 ⇒ ⇒ 必须被报出来） ──
if (process.argv.includes('--self-test')) {
  const failures = [];
  const base = check(fixture, rustSrc, cohereSrc);
  if (base.problems.length) {
    failures.push('自检：基线本身就是红的（' + base.problems[0] + '）');
  }
  // 变异 ①：Rust 常量里换掉一个 tag
  const m1 = rustSrc.replace('"ar", "de", "el", "en"', '"ar", "de", "el", "xx"');
  if (m1 === rustSrc) failures.push('自检：变异 ① 没咬到（没找到要改的那条）');
  else if (!check(fixture, m1, cohereSrc).problems.length) {
    failures.push('自检：变异 ①（Rust 清单漂一格）没有被报出来');
  }
  // 变异 ②：fixture 的 count 改掉
  const f2 = JSON.parse(JSON.stringify(fixture));
  f2.families.sensevoice.count = 6;
  if (!check(f2, rustSrc, cohereSrc).problems.length) {
    failures.push('自检：变异 ②（fixture 的 count 漂了）没有被报出来');
  }
  // 变异 ③：Cohere 运行时改回第二份字面清单
  const c3 = cohereSrc.replace(
    'pub use crate::asr::language::COHERE_TRANSCRIBE_2_TAGS as LANGUAGES;',
    'pub const LANGUAGES: [&str; 14] = ["ar", "de"];'
  );
  if (c3 === cohereSrc) failures.push('自检：变异 ③ 没咬到（没找到那行转发）');
  else if (!check(fixture, rustSrc, c3).problems.length) {
    failures.push('自检：变异 ③（Cohere 运行时第二份清单）没有被报出来');
  }
  if (failures.length) {
    for (const f of failures) console.error('FAIL：' + f);
    console.error(failures.length + ' 处自检不过');
    process.exit(1);
  }
  console.log('OK：自检通过（3/3 处变异都被报出来 ＋ 基线是绿的）');
  process.exit(0);
}

const result = check(fixture, rustSrc, cohereSrc);
for (const row of result.rows) {
  console.log('[asr-language-tables] ' + row.family + ' ＝ ' + row.state);
}
for (const row of checkLocalArtifacts(fixture)) {
  console.log('[asr-language-tables] 上游产物 ' + row.key + ' ＝ ' + row.state);
}
if (result.problems.length) {
  for (const p of result.problems) console.error('FAIL：' + p);
  console.error(result.problems.length + ' 处对不上');
  process.exit(1);
}
console.log(
  'OK：' + FAMILIES.length + ' 族的官方语种清单与上游那份**逐字**对得上' +
    '（长度、条目数、顺序全对）'
);
process.exit(0);
