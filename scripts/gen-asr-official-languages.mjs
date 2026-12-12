#!/usr/bin/env node
/**
 * **ASR 官方语种清单的锚点生成器** —— 从**随权重发下来的官方产物**与
 * **本地缓存的官方模型卡片**重出 `fixtures/neuron-asr-official-languages.json`。
 *
 * # 为什么要有这一支
 *
 * neuron 的 ASR 能力表（`src/asr/language.rs`）把**官方清单**当唯一真源
 * ⇒ ⇒ 那些清单必须**逐字**钉在**上游自己声明的那一份**上 ⇒ ⇒ 不能靠转述、
 * 不能靠印象、更不能靠「那几族会什么」的记忆。
 *
 * ⇒ ⇒ 本脚本从**五个官方产物**重出清单：
 *
 *   · **SenseVoice** —— 随权重发下来的 `model.onnx` **metadata** 里的
 *     `lang_*` 键（图自报 5 语 ＋ auto／nospeech）。
 *   · **Whisper 多语版** —— 官方 `tokenizer.json` 的 `<|xx|>` **语言 token**
 *     （恰好 99 枚）。
 *   · **Whisper `.en` 变体** —— 官方模型卡 YAML 的 `language:`（**只英**）。
 *   · **Cohere Transcribe 2** —— 官方 `processor_config.json` 的
 *     `prompt_slots.language.values`（14 语）。
 *   · **Qwen3-ASR** —— 官方模型卡「Supported Languages」一列（30 语 ＋ 22 方言）。
 *
 * # 跑法（父仓根）
 *
 *     node scripts/gen-asr-official-languages.mjs
 *
 * 落点：`fixtures/neuron-asr-official-languages.json` —— **确定性**（同样的
 * 上游产物重跑一次 ⇒ ⇒ 逐字相同）⇒ ⇒ 不会制造无谓的 git 噪声。
 *
 * ⚠ **这份 fixture 是「证据」，不是「真源」** —— 真源在**上游产物**里
 * ⇒ ⇒ `scripts/check-asr-language-tables.mjs` 拿它与 Rust 那份常量**逐字
 * 比对** ⇒ ⇒ 官方清单漂了 ⇒ ⇒ 立刻红。
 *
 * ⚠ **本地没有那份产物 ⇒ ⇒ 判不了（退出码 2）** —— 不许拿别的档位顶替
 * ⇒ ⇒ 也不许凭空写一份清单进去。
 */
import {
  readFileSync, writeFileSync, existsSync, readdirSync, statSync,
  openSync, readSync, closeSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');
const OUT = join(REPO, 'fixtures', 'neuron-asr-official-languages.json');

const MODEL_ROOT =
  process.env.NEURON_ASR_MODEL_ROOT || join(homedir(), '.neuron', 'models', 'asr');
const HF_CACHE =
  process.env.HF_HUB_CACHE || join(homedir(), '.cache', 'huggingface', 'hub');

function die2(msg) {
  console.error('判不了：' + msg);
  process.exit(2);
}

function sha256File(p) {
  return createHash('sha256').update(readFileSync(p)).digest('hex').toUpperCase();
}

/** **出处写成「相对路径」** —— 不然 fixture 会带着这台机器的家目录进仓。 */
function relSource(abs) {
  if (abs.startsWith(MODEL_ROOT)) {
    return { kind: 'model-dir', rel: abs.slice(MODEL_ROOT.length + 1).split('\\').join('/') };
  }
  if (abs.startsWith(HF_CACHE)) {
    return { kind: 'hf-cache', rel: abs.slice(HF_CACHE.length + 1).split('\\').join('/') };
  }
  return { kind: 'absolute', rel: abs };
}

/** **SenseVoice** —— 读 `model.onnx` 尾部的 metadata（`lang_*` 键）。 */
function sensevoiceTags() {
  const p = join(MODEL_ROOT, 'sensevoice-small', 'model.onnx');
  if (!existsSync(p)) die2('缺 SenseVoice 的官方产物：' + p);
  const size = statSync(p).size;
  const len = Math.min(4 * 1024 * 1024, size);
  const fd = openSync(p, 'r');
  const buf = Buffer.alloc(len);
  readSync(fd, buf, 0, len, size - len);
  closeSync(fd);
  const text = buf.toString('latin1');
  const keys = [...new Set(text.match(/lang_[A-Za-z_]+/g) || [])];
  const tags = keys
    .filter((k) => k !== 'lang_auto' && k !== 'lang_nospeech')
    .map((k) => k.slice('lang_'.length));
  if (tags.length === 0) die2('SenseVoice 的 metadata 里没读到 lang_* 键：' + p);
  return { tags, source: relSource(p), sha256: sha256File(p) };
}

/** **Whisper 多语版** —— 官方 tokenizer 的 `<|xx|>` 语言 token。 */
function whisperMultilingualTags() {
  const p = join(MODEL_ROOT, 'whisper-small', 'tokenizer.json');
  if (!existsSync(p)) die2('缺 Whisper 的官方 tokenizer：' + p);
  const j = JSON.parse(readFileSync(p, 'utf8'));
  const tags = (j.added_tokens || [])
    .map((t) => t.content)
    .filter((c) => /^<\|[a-z]{2,3}\|>$/.test(c))
    .map((c) => c.slice(2, -2))
    .sort();
  if (tags.length === 0) die2('Whisper 的 tokenizer 里没读到语言 token：' + p);
  return { tags, source: relSource(p), sha256: sha256File(p) };
}

/** **Whisper `.en` 变体** —— 官方模型卡 YAML 的 `language:` 那一串。 */
function whisperEnglishOnlyTags() {
  const dir = join(HF_CACHE, 'models--openai--whisper-tiny.en', 'snapshots');
  if (!existsSync(dir)) die2('缺本地缓存的 openai/whisper-tiny.en：' + dir);
  const snap = readdirSync(dir).find((d) => existsSync(join(dir, d, 'README.md')));
  if (!snap) die2('缓存里没有 whisper-tiny.en 的 README：' + dir);
  const p = join(dir, snap, 'README.md');
  const lines = readFileSync(p, 'utf8').split(/\r?\n/);
  const tags = [];
  let inLang = false;
  for (const line of lines) {
    if (/^language:\s*$/.test(line)) { inLang = true; continue; }
    if (inLang) {
      const m = line.match(/^\s*-\s*([A-Za-z-]+)\s*$/);
      if (m) { tags.push(m[1]); continue; }
      if (line.trim() === '') continue;
      inLang = false;
    }
  }
  if (tags.length === 0) die2('whisper-tiny.en 的卡片里没读到 language：' + p);
  return { tags, source: relSource(p), sha256: sha256File(p) };
}

/** **Cohere Transcribe 2** —— 官方 processor_config 的 `prompt_slots`。 */
function cohereTags() {
  const p = join(MODEL_ROOT, 'cohere-transcribe-2.0-nano', 'processor_config.json');
  if (!existsSync(p)) die2('缺 Cohere 的官方 processor_config：' + p);
  const j = JSON.parse(readFileSync(p, 'utf8'));
  const tags = (((j.prompt_slots || {}).language || {}).values) || [];
  if (tags.length === 0) die2('Cohere 的 processor_config 里没读到 prompt_slots.language：' + p);
  return { tags, source: relSource(p), sha256: sha256File(p) };
}

/** **Qwen3-ASR** —— 官方模型卡「Supported Languages」一列 ＋「Supported Dialects」一列。 */
function qwen3AsrTags() {
  const dir = join(HF_CACHE, 'models--Qwen--Qwen3-ASR-0.6B', 'snapshots');
  if (!existsSync(dir)) die2('缺本地缓存的 Qwen/Qwen3-ASR-0.6B：' + dir);
  const snap = readdirSync(dir).find((d) => existsSync(join(dir, d, 'README.md')));
  if (!snap) die2('缓存里没有 Qwen3-ASR-0.6B 的 README：' + dir);
  const p = join(dir, snap, 'README.md');
  const lines = readFileSync(p, 'utf8').split(/\r?\n/);
  const row = lines.find((l) => /^\|\s*Qwen3-ASR-1\.7B\s*&\s*Qwen3-ASR-0\.6B\s*\|/.test(l));
  if (!row) die2('Qwen3-ASR 的卡片里没找到模型那一行：' + p);
  const cells = row.split('|').map((s) => s.trim());
  const langCell = cells[2] || '';
  const dialectCell = cells[3] || '';
  const tags = [];
  for (const m of langCell.matchAll(/([A-Za-z ]+)\s*\(([a-z]{2,3})\)/g)) tags.push(m[2]);
  const dialects = dialectCell
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s !== '--');
  if (tags.length === 0) die2('Qwen3-ASR 的卡片里没读到语种：' + p);
  return { tags, dialects, source: relSource(p), sha256: sha256File(p) };
}

const sensevoice = sensevoiceTags();
const whisperMulti = whisperMultilingualTags();
const whisperEn = whisperEnglishOnlyTags();
const cohere = cohereTags();
const qwen = qwen3AsrTags();

const fixture = {
  note:
    'ASR 各族**官方语种清单**的锚点 —— 逐条从**上游自己声明的那一份**重出（' +
    'SenseVoice＝随权重发下来的 onnx metadata 的 lang_* 键；Whisper 多语＝官方 tokenizer 的语言 token；' +
    'Whisper .en＝官方卡片的 YAML language:；Cohere＝官方 processor_config 的 prompt_slots.language.values；' +
    'Qwen3-ASR＝官方卡片的 Supported Languages / Supported Dialects 两列）' +
    '⇒ ⇒ 这份是**证据**，真源在**上游产物**里 ⇒ ⇒ scripts/check-asr-language-tables.mjs ' +
    '拿它与 neuron/src/asr/language.rs 的常量**逐字比对** ⇒ ⇒ 漂了即红。',
  sources: {
    note:
      '出处写的是**相对路径**（model-dir ＝ 随权重发下来的那份；hf-cache ＝ 本地缓存的官方卡片）' +
      '⇒ ⇒ fixture 不带着某台机器的家目录进仓。',
    model_root_hint: 'NEURON_ASR_MODEL_ROOT（默认 ~/.neuron/models/asr）',
    hf_cache_hint: 'HF_HUB_CACHE（默认 ~/.cache/huggingface/hub）',
  },
  families: {
    sensevoice: {
      tags: sensevoice.tags,
      count: sensevoice.tags.length,
      source: sensevoice.source,
      source_sha256: sensevoice.sha256,
    },
    'whisper-multilingual': {
      tags: whisperMulti.tags,
      count: whisperMulti.tags.length,
      source: whisperMulti.source,
      source_sha256: whisperMulti.sha256,
    },
    'whisper-en': {
      tags: whisperEn.tags,
      count: whisperEn.tags.length,
      source: whisperEn.source,
      source_sha256: whisperEn.sha256,
    },
    'cohere-transcribe-2': {
      tags: cohere.tags,
      count: cohere.tags.length,
      source: cohere.source,
      source_sha256: cohere.sha256,
    },
    'qwen3-asr': {
      tags: qwen.tags,
      count: qwen.tags.length,
      dialects: qwen.dialects,
      dialect_count: qwen.dialects.length,
      source: qwen.source,
      source_sha256: qwen.sha256,
    },
  },
};

writeFileSync(OUT, JSON.stringify(fixture, null, 2) + '\n', 'utf8');
console.log('[asr-official-languages] 落点：' + OUT);
for (const [k, v] of Object.entries(fixture.families)) {
  console.log(
    '[asr-official-languages] ' + k + ' ＝ ' + v.count + ' 种：' +
      (v.tags.length <= 20 ? v.tags.join('/') : v.tags.slice(0, 10).join('/') + '/…') +
      (v.dialects ? ' ＋ ' + v.dialect_count + ' 方言' : '')
  );
}
