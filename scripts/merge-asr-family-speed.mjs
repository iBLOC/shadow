#!/usr/bin/env node
/**
 * 把**两条轴**的 ASR 速度读数合成一张报告（并**不许**把它们并排排名）。
 *
 * # 为什么要有这一支
 *
 * 「Whisper 与 Cohere Transcribe 2 谁更快」这句话要成立，得先说清**后端**：
 *
 *   · **轴 A（neuron 自家腿）** —— candle 的 Whisper、candle 的 Cohere
 *     Transcribe 2、tract 的 SenseVoiceSmall ⇒ ⇒ 同一个进程、同一批 WAV、
 *     同一台机器 ⇒ ⇒ **彼此可比**（同一套 runtime、同样的加载路径）。
 *   · **轴 B（参考栈）** —— transformers 5.27 / llama.cpp ⇒ ⇒ 与轴 A
 *     **后端不同**（框架不同、特征提取不同、KV 缓存与量化策略不同）
 *     ⇒ ⇒ **不可与轴 A 并排排名**（那会把「框架差异」说成「模型差异」）。
 *
 * ⇒ ⇒ 本脚本的职责：**把两张表分开摆**，并在表头把这件事写死。
 *
 * # ⚠️ RTF 口径纪律（这一支自己算，不信源文件）
 *
 * 行业标准 RTF ＝ **推理耗时 ÷ 音频时长**（p50）⇒ ⇒ **越小越快**；1.0 ＝ 实时。
 *
 * 两边的源文件曾经**口径相反又同名**：
 *   · 轴 A（neuron）  —— `rtf = p50_s / dur_s`（标准），
 *     但它自己的说明文字写成了「音频时长 ÷ 耗时」（**说反了**）。
 *   · 轴 B（参考栈） —— `rtf = dur_s / p50_s`（**反过来**），
 *     说明文字同样与自己的数字对不上。
 *
 * ⇒ ⇒ 同名字段、相反方向 ⇒ ⇒ 合并表里只放**一个**方向。
 * ⇒ ⇒ 本脚本**从 p50 与音频时长重算**（不直接抄源文件的 rtf 字段），
 * 并另给一列「× 实时」＝ 时长 ÷ 耗时（越大越快）⇒ ⇒ 两轴同向、读法唯一。
 *
 * # ⚠️ 「快」与「对」是两件事
 *
 * 同一段音频，**上游 transformers 5.27.0 的金标文本**在
 * `fixtures/neuron-cohere-asr-v2-upstream-golden.json`（`samples.en[0]` /
 * `samples.zh[0]`）⇒ ⇒ 本脚本把每一格的文本与金标逐字比 ⇒ ⇒
 * 给出「＝金标／≠金标」⇒ ⇒ **RTF 小但文本错的那一格，不许被说成「快」**。
 *
 * # 跑法（本仓根）
 *
 *     node scripts/merge-asr-family-speed.mjs --neuron ../neuron/target/asr-family-speed.json --reference benchmark/reports-asr-families/asr-families-speed.json --out benchmark/reports-asr-families/asr-families-comparison.md
 *
 * 缺哪一份 ⇒ ⇒ **那一段明写「没量到」** ⇒ ⇒ 绝不拿另一轴的数字顶替。
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const BT = String.fromCharCode(96);

function parseArgs(argv) {
  const out = {
    neuron: '../neuron/target/asr-family-speed.json',
    reference: 'benchmark/reports-asr-families/asr-families-speed.json',
    golden: 'fixtures/neuron-cohere-asr-v2-upstream-golden.json',
    out: 'benchmark/reports-asr-families/asr-families-comparison.md',
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--neuron') out.neuron = argv[++i];
    else if (a === '--reference') out.reference = argv[++i];
    else if (a === '--golden') out.golden = argv[++i];
    else if (a === '--out') out.out = argv[++i];
  }
  return out;
}

function readJson(path) {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (e) {
    return null;
  }
}

function esc(s) {
  return String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
}

function fmt(v, digits = 3) {
  return v === null || v === undefined || Number.isNaN(Number(v)) ? '—' : Number(v).toFixed(digits);
}

/**
 * 标准 RTF ＝ 推理耗时 ÷ 音频时长（越小越快；1.0 ＝ 实时）。
 * 源文件的 rtf 字段口径不可信 ⇒ ⇒ 一律从 p50 + 时长重算。
 */
function stdRtf(p50Seconds, durationSeconds) {
  if (p50Seconds === null || p50Seconds === undefined) return null;
  if (!durationSeconds || !Number.isFinite(durationSeconds)) return null;
  const r = p50Seconds / durationSeconds;
  return Number.isFinite(r) ? r : null;
}

/** × 实时 ＝ 音频时长 ÷ 推理耗时（越大越快）。 */
function speedX(p50Seconds, durationSeconds) {
  if (!p50Seconds || !durationSeconds) return null;
  const s = durationSeconds / p50Seconds;
  return Number.isFinite(s) ? s : null;
}

/** 文本归一：去掉首尾空白与全角空格差，只为「逐字是否相同」这一个判断服务。 */
function normText(s) {
  return String(s ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * 与金标逐字比 ⇒ ⇒ 三档：
 *   · **＝金标** —— 逐字相同。
 *   · **＝金标（仅差标点）** —— 去掉标点与空白后相同（eg 少一个逗号）⇒ ⇒ 判「同一句话」。
 *   · **≠金标** —— 真的不一样（连词都不一样）。
 */
function verdict(text, golden) {
  if (!golden) return '—';
  const a = normText(text);
  const b = normText(golden);
  if (!a) return '—';
  if (a === b) return '＝金标';
  const strip = (s) => s.replace(/[\s\u3000,.;:!?'"\u3001\u3002\uFF0C\u3002\uFF01\uFF1F\uFF1A\uFF1B\u3001\u300D\u300F\u2018\u2019\u201C\u201D]/g, '');
  if (strip(a) === strip(b)) return '＝金标（仅差标点）';
  return '≠金标';
}

/** 跳过原因太长会把表格撑爆 ⇒ ⇒ 取第一句（省略号保留「没测完」的诚实）。 */
function shortReason(reason, max = 140) {
  const s = String(reason ?? '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  const first = s.split(/(?<=[。；;])/)[0] ?? s;
  return first.length > max ? first.slice(0, max) + '…' : first;
}

/**
 * 可信度标记：源读数自带 `comparability_flags` ⇒ ⇒ 被换页污染的格**不许参与排名**。
 * 只取最要紧的那一条（quiet-window 对照 > 内存压力 > 内部不一致）。
 */
function trustMark(cell) {
  const flags = Array.isArray(cell.comparability_flags) ? cell.comparability_flags : [];
  if (!flags.length) return '—';
  const quiet = flags.find((f) => String(f).includes('quiet-window-crosscheck'));
  if (quiet) {
    const m = String(quiet).match(/慢 ([0-9.]+) 倍/);
    return '⚠ **换页污染**' + (m ? '（慢 ' + m[1] + '×）' : '');
  }
  const mem = flags.find((f) => String(f).includes('memory-pressure'));
  if (mem) return '⚠ 内存压力';
  const inc = flags.find((f) => String(f).includes('internal-inconsistency'));
  if (inc) return '⚠ 内部不一致';
  return '⚠ ' + shortReason(flags[0], 40);
}

/** 从 wav 名推语种（en.wav → en）；ja/ko 没有金标 ⇒ ⇒ 返回 null。 */
function langOf(name) {
  const stem = String(name ?? '').replace(/\.[^.]*$/, '').toLowerCase();
  return stem || null;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const neuron = readJson(args.neuron);
  const reference = readJson(args.reference);
  const goldenJson = readJson(args.golden);
  // ⚠️ 金标文本在 **models[<上游模型>][<语种>].text**；
  //    **samples[<语种>]** 那一段是**音频路径**（出处），不是文本。
  const golden = {};
  let goldenModel = null;
  if (goldenJson && goldenJson.models) {
    const modelIds = Object.keys(goldenJson.models);
    if (modelIds.length) {
      goldenModel = modelIds[0];
      const perLang = goldenJson.models[goldenModel] || {};
      for (const lang of Object.keys(perLang)) {
        const entry = perLang[lang];
        if (entry && typeof entry === 'object' && typeof entry.text === 'string') {
          golden[lang] = entry.text;
        }
      }
    }
  }

  const md = [];
  md.push('# ASR 族速度对比（两条轴，分开摆）');
  md.push('');
  md.push('> ⚠️⚠️ **两轴不可并排排名。**');
  md.push('> · **轴 A（neuron 自家腿）**：candle 的 Whisper／candle 的 Cohere Transcribe 2／tract 的 SenseVoiceSmall —— 同一进程、同一批 WAV、同一台机器 ⇒ ⇒ **彼此可比**。');
  md.push('> · **轴 B（参考栈）**：transformers 5.27／llama.cpp ⇒ ⇒ 与轴 A **后端不同** ⇒ ⇒ **并排就是把「框架差异」说成「模型差异」**。');
  md.push('> · **RTF ＝ 推理耗时 ÷ 音频时长（p50）；越小越快；1.0 ＝ 实时**（本表由 p50 与音频时长重算，不直接抄源文件的 rtf 字段 ⇒ ⇒ 两轴同向）。');
  md.push('> · 「× 实时」＝ 音频时长 ÷ 耗时（越大越快）⇒ ⇒ 与 RTF 是同一条信息的两种写法。');
  md.push('> · **「＝金标」＝ 该格文本与上游 transformers 5.27.0 的输出逐字相同** ⇒ ⇒ 「RTF 小但 ≠金标」的那一格**不算快**（它快在错上）。');
  md.push('');

  md.push('## 参考文本（上游 transformers 5.27.0 金标，用于判「文本对不对」）');
  md.push('');
  if (Object.keys(golden).length === 0) {
    md.push('⚠️ **没读到金标**（' + esc(args.golden) + '）⇒ ⇒ 那一列一律「—」。');
    md.push('');
  } else {
    md.push('（金标来自上游 **' + esc(goldenModel) + '** 那一跑；另一枚 Cohere 模型的输出与它**逐字相同**。）');
    md.push('');
    for (const k of Object.keys(golden)) {
      md.push('- **' + esc(k) + '** ⇒ ⇒ ' + BT + esc(golden[k]) + BT);
    }
    md.push('');
  }

  md.push('## 轴 A —— neuron 自家腿（彼此可比）');
  md.push('');
  if (!neuron) {
    md.push('⚠️ **没量到**（找不到轴 A 的读数文件：' + esc(args.neuron) + '）⇒ ⇒ 这一段**留空**，不许拿轴 B 的数字顶替。');
    md.push('');
  } else {
    md.push('设备：**' + esc(neuron.device) + '**；warmup=' + esc(neuron.warmup) + '，repeats=' + esc(neuron.repeats) + '。');
    md.push('');
    md.push('| model | family | 音频 | 时长 s | p50 ms | p95 ms | RTF（越小越快） | × 实时 | 文本 | 对金标 |');
    md.push('|---|---|---|---|---|---|---|---|---|---|');
    for (const r of neuron.rows ?? []) {
      const p50s = r.p50_ms === null || r.p50_ms === undefined ? null : Number(r.p50_ms) / 1000;
      const rtf = stdRtf(p50s, r.dur_secs);
      const sx = speedX(p50s, r.dur_secs);
      const lang = langOf(r.wav);
      md.push(
        '| ' +
          [
            esc(r.engine),
            esc(r.family),
            esc(r.wav),
            fmt(r.dur_secs, 2),
            fmt(r.p50_ms, 1),
            fmt(r.p95_ms, 1),
            fmt(rtf),
            fmt(sx, 2),
            BT + esc((r.text ?? '').slice(0, 48)) + BT,
            verdict(r.text, golden[lang]),
          ].join(' | ') +
          ' |',
      );
    }
    md.push('');
    if (Array.isArray(neuron.excluded) && neuron.excluded.length) {
      md.push('**这一轴里没跑的族（与原因）：**');
      md.push('');
      for (const e of neuron.excluded) {
        md.push('- **' + esc(e.family) + '** —— ' + esc(e.why));
      }
      md.push('');
    }
  }

  md.push('## 轴 B —— 参考栈（**与轴 A 不可并排**）');
  md.push('');
  if (!reference) {
    md.push('⚠️ **没量到**（找不到轴 B 的读数文件：' + esc(args.reference) + '）⇒ ⇒ 这一段**留空**。');
    md.push('');
  } else {
    if (reference.host) {
      const h = reference.host;
      md.push(
        '环境：' +
          [
            h.python ? 'python ' + esc(h.python) : null,
            h.torch ? 'torch ' + esc(h.torch) : null,
            h.transformers ? 'transformers ' + esc(h.transformers) : null,
            h.device ? 'device ' + esc(h.device) : null,
            h.cpu ? 'cpu ' + esc(h.cpu) : null,
            h.gpu ? 'gpu ' + esc(h.gpu) : null,
          ]
            .filter(Boolean)
            .join('｜') +
          '；生成于 ' +
          esc(reference.generated_at) +
          '。',
      );
      md.push('');
    }
    md.push('| model | family | stack | device | dtype | 音频 | p50 s | RTF（越小越快） | × 实时 | 首结果 s | 跑前可用内存 GB | 文本 | 对金标 | 可信度 |');
    md.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const c of reference.cells ?? []) {
      if (c.status !== 'ok') {
        md.push(
          '| ' +
            [
              esc(c.model),
              esc(c.family),
              esc(c.stack),
              esc(c.device),
              esc(c.dtype),
              esc(c.clip ?? c.audio ?? ''),
              '—',
              '—',
              '—',
              '—',
              '—',
              '**' + esc(c.status) + '**：' + esc(shortReason(c.reason)),
              '—',
              '—',
            ].join(' | ') +
            ' |',
        );
        continue;
      }
      const rtf = stdRtf(c.p50_s, c.duration_s);
      const sx = speedX(c.p50_s, c.duration_s);
      const lang = langOf(c.clip ?? c.audio ?? '');
      md.push(
        '| ' +
          [
            esc(c.model),
            esc(c.family),
            esc(c.stack),
            esc(c.device),
            esc(c.dtype),
            esc(c.clip ?? c.audio ?? ''),
            fmt(c.p50_s),
            fmt(rtf),
            fmt(sx, 2),
            fmt(c.first_result_s),
            fmt(c.ram_free_gb_before, 2),
            BT + esc((c.text ?? '').slice(0, 48)) + BT,
            verdict(c.text, golden[lang]),
            trustMark(c),
          ].join(' | ') +
          ' |',
      );
    }
    md.push('');
    md.push('> ⚠️ **「跑前可用内存 GB」是那一格的可信度刻度** —— 本机只有 15.9 GB，别的 agent 常在并发构建 ⇒ ⇒ **可用内存接近 0 的那些格，计时读数被换页放大** ⇒ ⇒ 不许拿它们排名。');
    md.push('');
    md.push('> ⚠️ **标了「⚠ 换页污染」的格不参与排名** —— 那一格的数字是**换页速度**，不是**推理速度** ⇒ ⇒ 它的安静窗口读数在下一节里 ⇒ ⇒ 但**不许**用它替换正式读数（那还是另一个环境下的另一个数）。');
    md.push('');
    const xw = reference.cross_check_quiet_window;
    if (xw && Array.isArray(xw.rows) && xw.rows.length) {
      md.push('### 安静窗口对照（同一批格的第二次测量）');
      md.push('');
      md.push(esc(xw.why ?? ''));
      md.push('');
      md.push('| model | device | 音频 | 跑批里 p50 s | 安静窗口 p50 s | 跑批 ÷ 安静 |');
      md.push('|---|---|---|---|---|---|');
      for (const r of xw.rows) {
        md.push(
          '| ' +
            [
              esc(r.model),
              esc(r.device),
              esc(r.audio),
              fmt(r.batch_p50_s),
              fmt(r.quiet_window_p50_s),
              (r.batch_over_quiet_x === null || r.batch_over_quiet_x === undefined
                ? '—'
                : Number(r.batch_over_quiet_x).toFixed(2) + '×') +
                (r.quiet_window_source ? '（' + esc(r.quiet_window_source) + '）' : ''),
            ].join(' | ') +
            ' |',
        );
      }
      md.push('');
    }
  }

  md.push('## 读法（不许越过的五条）');
  md.push('');
  md.push('1. **只在同一轴内排名**（轴 A 里比 neuron 自家腿；轴 B 里比参考栈）。');
  md.push('2. **RTF 与文本一起看** —— RTF 小但「≠金标」的那一格不算「快」。');
  md.push('3. **「没量到」就写「没量到」** —— 本报告里任何空缺都保留原样，不许用另一轴的数字补。');
  md.push('4. **RTF 只有一个方向** —— 本表的 RTF 一律是「耗时 ÷ 时长」（越小越快）⇒ ⇒ 别把别的脚本里「时长 ÷ 耗时」的数字直接搬过来。');
  md.push('5. **可用内存低的那一格是脏读数** —— 换页速度不是推理速度。');
  md.push('');

  const outPath = resolve(args.out);
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, md.join('\n'), 'utf8');
  console.log('wrote ' + outPath);
}

main();
