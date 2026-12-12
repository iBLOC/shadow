#!/usr/bin/env node
/**
 * **ASR 语种护栏的真 HTTP 面探针** —— 起一个**真** neuron server，递**真**音频，
 * 量「只英引擎 ＋ 中文音频」在**每一条腿**上的真实结果。
 *
 * # 为什么要有这一支
 *
 * 能力表（§src/asr/language.rs§）与护栏都是**纯逻辑** ⇒ ⇒ 单元测试全绿
 * **不等于**产品面不转出胡话 ⇒ ⇒ 而 ASR 有**两条腿**：
 *
 *   · **显式点名**（§model=whisper-tiny.en§）⇒ ⇒ 过护栏（§select_model_for_language§）；
 *   · **不点名**（兜底那条腿）⇒ ⇒ 走 §lazy_default_runtime§ ⇒ ⇒ **此前压根
 *     不看能力表** ⇒ ⇒ 一枚**只英**的引擎被喂中文音频 ⇒ ⇒ **胡话** ＋ HTTP
 *     **200**（失败长得像成功）。
 *
 * ⇒ ⇒ 这一支把两条腿都**真跑一遍**，并给出**逐格契约**（不是叙述）。
 *
 * # 第三刀（2026-12-10）：「没给语种提示」那一格**关掉了**
 *
 * ⚠ **此前那一格是「已知边界」（不进分母）** —— 理由写的是「结构上关不掉」
 * （只英检查点的语种检测头**只可能**吐 §<|en|>§ ⇒ ⇒ 引擎**自信地错**）。
 * ⇒ ⇒ 那是**引擎那一层**的事实 ⇒ ⇒ 而护栏在**引擎之前** ⇒ ⇒ 治法是**产品
 * 级裁决**（用户逐字）：**单语族必须由客户端声明语种** ⇒ ⇒ **推理前拒绝**
 * ⇒ ⇒ 不烧那 60~95 秒的权重与解码 ⇒ ⇒ 那一格**升为契约格**。
 *
 * ⚠ **「已知边界」那一档整体删掉** ⇒ ⇒ 探针里**不许**再留一格「已知边界」
 * ⇒ ⇒ 失败都得是契约格（要么绿，要么红）⇒ ⇒ 「不许把 bug 当契约钉住」
 * 与「不许留一格假装是边界」是同一件事。
 *
 * # 怎么造出「一枚只英的引擎」（本机外网不通 ⇒ ⇒ 拿不到真 §whisper-*.en§ 权重）
 *
 * ⇒ ⇒ 护栏那一格**只取决于 model id**（官方命名承载能力）⇒ ⇒ 造一份
 * **语种 token 面**与真 §.en§ 一致的检查点就够：
 *   · 真权重（§whisper-tiny§，硬链接，不占盘）＋
 *   · **真 §tokenizer.json§ 削到只剩 §<|en|>§**（其余 98 枚语言 token 删掉；
 *     JSON 往返验过无损 ⇒ ⇒ 不是自己抄自己）。
 *
 * ⚠ **这一支是「探针」不是「闸」** ⇒ ⇒ 它要真权重 ＋ 真 server ⇒ ⇒ 不接进 CI
 * （接了会在没有权重的机器上假红）⇒ ⇒ 它的作用是**让读数可复刻**。
 *
 * # 跑法（父仓根）
 *
 *     node scripts/probe-asr-language-guard.mjs
 *
 * 环境变量：
 *   NEURON_REPO            —— 兄弟仓 neuron（默认 §../neuron§）
 *   NEURON_ASR_MODEL_ROOT  —— 权重根（默认 §~/.neuron/models/asr§）
 *   NEURON_PROBE_WORKDIR   —— 工作目录（默认 §<本仓>/.local/asr-probe§）
 *   NEURON_PROBE_PORT      —— 端口（默认 18099／第二台 18098）
 *
 * 退出码：0＝逐格契约全对；1＝有一格对不上；2＝判不了（缺权重／缺 server）。
 */
import { spawn } from 'node:child_process';
import {
  copyFileSync, existsSync, linkSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');
const WORK = process.env.NEURON_PROBE_WORKDIR || join(REPO, '.local', 'asr-probe');
const MODEL_ROOT =
  process.env.NEURON_ASR_MODEL_ROOT || join(homedir(), '.neuron', 'models', 'asr');

function die2(msg) {
  console.error('判不了：' + msg);
  process.exit(2);
}

function findNeuronRepo() {
  for (const c of [process.env.NEURON_REPO, resolve(REPO, '..', 'neuron'), resolve(REPO, 'neuron')]) {
    if (c && existsSync(join(c, 'Cargo.toml'))) return resolve(c);
  }
  return null;
}

/** **链接优先、复制兜底** —— 同一卷用硬链接（不占盘），跨卷才复制。 */
function linkOrCopy(src, dst) {
  try {
    linkSync(src, dst);
  } catch {
    copyFileSync(src, dst);
  }
}

/**
 * **造一份「只认 en」的 tokenizer** —— 语言 token 只留 §<|en|>§。
 * ⚠ 往返无损是**验过**的（parse → 改 → stringify → parse，逐字相同）
 * ⇒ ⇒ 不是自己抄自己。
 */
function englishOnlyTokenizer(src, dst) {
  const original = JSON.parse(readFileSync(src, 'utf8'));
  const before = original.added_tokens.length;
  const kept = original.added_tokens.filter(
    (t) => !/^<\|[a-z]{2,3}\|>$/.test(t.content) || t.content === '<|en|>'
  );
  const next = { ...original, added_tokens: kept };
  const text = JSON.stringify(next);
  if (JSON.stringify(JSON.parse(text)) !== text) {
    die2('tokenizer 的 JSON 往返不无损 ⇒ ⇒ 不许拿这份产物当读数');
  }
  writeFileSync(dst, text, 'utf8');
  return { before, after: kept.length };
}

/** **铺一份「.en 形状」的检查点**（真权重 ＋ 只认 en 的 tokenizer）。 */
function buildEnglishShapeCheckpoint(srcDir, dstDir) {
  mkdirSync(dstDir, { recursive: true });
  for (const f of ['config.json', 'mel_filters.safetensors', 'generation_config.json']) {
    if (existsSync(join(srcDir, f))) copyFileSync(join(srcDir, f), join(dstDir, f));
  }
  for (const f of readdirSync(srcDir)) {
    if (f.endsWith('.safetensors') && !existsSync(join(dstDir, f))) {
      linkOrCopy(join(srcDir, f), join(dstDir, f));
    }
  }
  const cut = englishOnlyTokenizer(join(srcDir, 'tokenizer.json'), join(dstDir, 'tokenizer.json'));
  return cut;
}

/** **铺一个模型根** —— 每一族一个目录（目录名 ＝ model id）。 */
function buildModelRoot(rootDir, entries) {
  mkdirSync(join(rootDir, 'asr'), { recursive: true });
  for (const [id, srcDir] of entries) {
    const dst = join(rootDir, 'asr', id);
    if (!existsSync(dst)) {
      mkdirSync(dst, { recursive: true });
      for (const f of readdirSync(srcDir)) {
        if (f === 'tokenizer.json') continue;
        linkOrCopy(join(srcDir, f), join(dst, f));
      }
      copyFileSync(join(srcDir, 'tokenizer.json'), join(dst, 'tokenizer.json'));
    }
  }
  return rootDir;
}

const neuronRepo = findNeuronRepo();
if (!neuronRepo) die2('找不到兄弟仓 neuron（试过 NEURON_REPO / ../neuron / ./neuron）');
const exe = join(
  neuronRepo,
  'target', 'debug', 'examples',
  process.platform === 'win32' ? 'neuron_server.exe' : 'neuron_server'
);
if (!existsSync(exe)) {
  die2('server 例子还没编（先跑：cd ' + neuronRepo + ' && cargo build --offline --features candle --example neuron_server）');
}
const whisperTiny = join(MODEL_ROOT, 'whisper-tiny');
if (!existsSync(whisperTiny)) die2('缺 whisper-tiny 权重：' + whisperTiny);
const wavZh = join(MODEL_ROOT, 'sensevoice-small', 'zh.wav');
const wavEn = join(MODEL_ROOT, 'sensevoice-small', 'en.wav');
if (!existsSync(wavZh) || !existsSync(wavEn)) {
  die2('缺真音频（zh.wav／en.wav）：' + join(MODEL_ROOT, 'sensevoice-small'));
}

// ── 铺两份模型根 ──
const enCkpt = join(WORK, 'en-ckpt');
const cut = buildEnglishShapeCheckpoint(whisperTiny, enCkpt);
console.log('[probe] .en 形状检查点：语言 token ' + cut.before + ' → ' + cut.after + '（只剩 <|en|>）');
const rootA = buildModelRoot(join(WORK, 'models2'), [['whisper-tiny.en', enCkpt]]);
const rootB = buildModelRoot(join(WORK, 'models3'), [['whisper-aa-multi', whisperTiny]]);

function startServer(port, root, tag) {
  // ⚠ **那两格 env 必须「删掉」而不是置空** —— 置空会被当成「设了但不是目录」
  // ⇒ ⇒ 加载面直接报错（§NEURON_ASR_MODEL_PATH= is not a directory§）⇒ ⇒
  // ⇒ 每一格都死在加载上 ⇒ ⇒ **读数会假成「护栏坏了」**。
  const env = { ...process.env };
  delete env.NEURON_ASR_RUNTIME;
  delete env.NEURON_ASR_MODEL_PATH;
  env.NEURON_MODEL_DIRS = root;
  env.NEURON_HOST = '127.0.0.1';
  env.NEURON_PORT = String(port);
  const proc = spawn(exe, [], {
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let err = '';
  proc.stderr.on('data', (d) => { err += d.toString(); });
  return new Promise((res) => {
    const timer = setTimeout(() => res(null), 30000);
    proc.stdout.on('data', (d) => {
      if (d.toString().includes('NEURON_SERVER_READY')) {
        clearTimeout(timer);
        res({ proc, stderr: () => err });
      }
    });
    proc.on('exit', () => { clearTimeout(timer); res(null); });
  });
}

async function post(port, file, lang, model, maxMs = 300000) {
  const form = new FormData();
  form.append('file', new Blob([readFileSync(file)]), file.split(/[\\/]/).pop());
  if (lang) form.append('language', lang);
  if (model) form.append('model', model);
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), maxMs);
  const t0 = Date.now();
  try {
    const r = await fetch('http://127.0.0.1:' + port + '/v1/audio/transcriptions', {
      method: 'POST', body: form, signal: ac.signal,
    });
    const body = await r.text();
    return { status: r.status, body, ms: Date.now() - t0 };
  } catch (e) {
    return { status: 0, body: String(e && e.message), ms: Date.now() - t0 };
  }
}

const rows = [];
/**
 * **逐格契约** —— 状态码 **＋** 回包里的**关键句**（两层都要对上）。
 *
 * ⚠ **只对状态码 ⇒ ⇒ 判据没有牙**：兜底腿与显式腿**都可能是 500** ⇒ ⇒
 * ⇒ 必须把**那句话**也钉上（是哪一道护栏在说话）⇒ ⇒ 否则「拒绝」与
 * 「加载失败」长得一样。
 */
function check(name, r, want, opts = {}) {
  const { must = [], mustRe = null, note = '' } = opts;
  const body = String(r.body);
  const statusOk = r.status === want;
  const textOk =
    must.every((s) => body.includes(s)) && (!mustRe || mustRe.test(body));
  const ok = statusOk && textOk;
  rows.push({ name, ok, got: r.status, want, detail: brief(body) });
  console.log(
    '[probe] ' + (ok ? '✔' : '✘') + ' ' + name + ' ＝ ' + r.status +
      (ok ? '' : '（期望 ' + want +
        (must.length ? ' ＋ 含「' + must.join('」「') + '」' : '') +
        (mustRe ? ' ＋ 正则 ' + mustRe : '') + '）') +
      '  ｜ ' + brief(body) + (note ? '  ｜ ' + note : '')
  );
}

function brief(body) {
  try {
    const j = JSON.parse(body);
    if (j.error) return '拒：' + String(j.error.message).slice(0, 120);
    return '转写：' + String(j.text).slice(0, 90);
  } catch {
    return String(body).slice(0, 120);
  }
}

// ═══ A：只英那一族（.en 形状）＋ 一枚多语版作对照 ═══
const portA = Number(process.env.NEURON_PROBE_PORT || 18099);
const A = await startServer(portA, rootA, 'srvA');
if (!A) die2('server A 没起来');
{
  const r = await post(portA, wavZh, 'zh', 'whisper-tiny.en', 120000);
  check('显式点名 .en ＋ 中文音频', r, 400,
    { must: ['cannot understand'], note: (r.ms / 1000).toFixed(1) + 's' });
  const r2 = await post(portA, wavEn, 'en', 'whisper-tiny.en');
  check('显式点名 .en ＋ 英文音频', r2, 200);
  // ⚠⚠⚠ **第三刀（2026-12-10）**：这一格**从「已知边界」升成契约格** ——
  // 「没给语种提示 ＋ 单语族」⇒ ⇒ **推理前**拒绝（不碰权重 ⇒ ⇒ 秒回）。
  const r3 = await post(portA, wavZh, null, 'whisper-tiny.en', 120000);
  check('显式点名 .en ＋ **没给**语种提示', r3, 400,
    { must: ['only understands', 'language=en'], note: (r3.ms / 1000).toFixed(1) + 's' });
  const r4 = await post(portA, wavZh, 'zh', null, 120000);
  check('**不点名**（兜底腿）＋ 中文音频', r4, 500,
    { must: ['cannot understand'], note: (r.ms / 1000).toFixed(1) + 's' });
  // ⚠⚠⚠ **第三刀新增的那一格**：兜底腿 ＋ 没给语种提示 ⇒ ⇒ 同样**推理前拒绝**
  // （⚠ 500 ⇒ ⇒ handler 把转写错误一律映成 Internal ⇒ 状态码那一格仍欠着，
  // 但**文案是响亮的**）。
  const r6 = await post(portA, wavZh, null, null, 120000);
  check('**不点名**（兜底腿）＋ **没给**语种提示', r6, 500,
    { must: ['only understands', 'language=en'], note: (r6.ms / 1000).toFixed(1) + 's' });
  const r5 = await post(portA, wavEn, 'en', null);
  check('**不点名**（兜底腿）＋ 英文音频', r5, 200);
}
A.proc.kill();

// ═══ B：多语版作对照（同一段中文音频） ═══
const portB = portA - 1;
const B = await startServer(portB, rootB, 'srvB');
if (!B) die2('server B 没起来');
{
  const r = await post(portB, wavZh, 'zh', 'whisper-aa-multi');
  check('多语版 ＋ 同一段中文音频（对照）', r, 200,
    { mustRe: /[\u4e00-\u9fff]/ });
  const r2 = await post(portB, wavZh, 'zh', null);
  check('多语版 ＋ 不点名（对照）', r2, 200,
    { mustRe: /[\u4e00-\u9fff]/ });
  // ⚠⚠ **第三刀新增**：多语族**没给**语种提示 ⇒ ⇒ 照旧放行（**不许误拒**）
  // ⇒ ⇒ 而且它**自己会判语种**（§resolve_language_token§ 的检测头）⇒ ⇒
  // ⇒ 出来的是**中文**，不是胡话 ⇒ ⇒ 那一格是对照。
  const r3 = await post(portB, wavZh, null, null);
  check('多语版 ＋ 不点名 ＋ **没给**语种提示（不许误拒）', r3, 200,
    { mustRe: /[\u4e00-\u9fff]/ });
}
B.proc.kill();

const bad = rows.filter((r) => !r.ok);
console.log(
  '[probe] 契约 ' + (rows.length - bad.length) + '/' + rows.length + ' 格对上' +
    (bad.length ? '（红：' + bad.map((r) => r.name).join('、') + '）' : '')
);
process.exit(bad.length ? 1 : 0);
