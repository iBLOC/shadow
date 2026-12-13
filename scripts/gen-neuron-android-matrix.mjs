#!/usr/bin/env node
/**
 * neuron × Android 矩阵生成器 —— **薄包装**（推导在 Rust 侧）。
 *
 * ## 这一版改了什么（2026-12-07）
 *
 * ⚠️ **推导归一了**：矩阵推导（解析 neuron 源码锚点 ＋ 渠道表 ＋ 后端目录 ＋ 改动清单）
 *    现在**只有一份** —— 在 Rust 侧（`benchmark/src/neuron_android_matrix.rs`
 *    ⇒ ⇒ 命令 `bench neuron-android-matrix`）⇒ ⇒ 本脚本**不再自己推导**，只做三件事：
 *
 *    ① 调 Rust ⇒ ⇒ **`--check` 闸走的是同一份代码**（不是「另写一份 Node 检查」）；
 *    ② 生成模式下把 Rust 写出来的矩阵 JSON 渲染成人看的清单（**视图**，不是推导）；
 *    ③ 把 Rust 的退出码**原样**传出去。
 *
 * ## 退出码（与既有闸逐字一致，不许改）
 *
 *   0 = 生成或校验通过；1 = 矩阵过期（校验不一致）；2 = 判不了（找不到 neuron 源码 /
 *      出处回源失败 / Rust 侧判不了 / Rust 根本跑不起来）—— **「闸崩了」与「闸判红」
 *      必须分得开**。
 *
 * ## 用法
 *
 *   node scripts/gen-neuron-android-matrix.mjs            # 生成（写盘）
 *   node scripts/gen-neuron-android-matrix.mjs --check    # 只校验：与仓里的矩阵不一致 ⇒ 退出 1
 *   node scripts/gen-neuron-android-matrix.mjs --neuron <dir>
 *
 *   neuron 目录找法（优先级）：`--neuron <dir>` ⇒ 环境变量 `NEURON_DIR` ⇒ 仓库同级目录
 *   `../neuron` ⇒ `C:\Projects\iBLOC\neuron`（Rust 侧同款口径）。
 *
 * ## 为什么还留着一个 Node 脚本
 *
 * · **入口稳定**：仓里各处（架构文档、CI、别的会话）都按
 *   `node scripts/gen-neuron-android-matrix.mjs` 调它 ⇒ ⇒ 换实现**不该**换入口。
 * · **人看的清单**（`benchmark/docs/neuron-android-matrix.md`）仍由本脚本渲染 ——
 *   它是**视图**，不参与推导 ⇒ ⇒ 不会变成第二份逻辑。
 *
 * ⚠️ **Rust 侧跑不起来 ⇒ 退出码 2（判不了）**，不许悄悄退回旧的 Node 推导 ——
 *    那会让「一份推导」这件事悄悄变回两份（而且两份会漂）。
 */

import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');
const MATRIX_PATH = join(REPO, 'benchmark', 'suites', 'neuron-android-matrix.json');
const MATRIX_DOC_PATH = join(REPO, 'benchmark', 'docs', 'neuron-android-matrix.md');
const T = String.fromCharCode(96);

function parseArgs(argv) {
  const out = { check: false, docOnly: false, neuron: null, out: MATRIX_PATH, doc: MATRIX_DOC_PATH };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--check') out.check = true;
    else if (a === '--doc-only') out.docOnly = true;
    else if (a === '--neuron') out.neuron = argv[++i];
    else if (a === '--out') out.out = resolve(argv[++i]);
    else if (a === '--doc') out.doc = resolve(argv[++i]);
    else {
      console.error('unknown arg: ' + a);
      process.exit(2);
    }
  }
  return out;
}

/**
 * 调 Rust（**推导在那边**）⇒ ⇒ 返回它的退出码。
 *
 * ⚠️ **只透传 1 与 2** —— 其余（cargo 编译失败 = 101、信号、spawn 失败）一律当
 *    「判不了（2）」⇒ ⇒ 「闸崩了」与「闸判红」永远分得开。
 */
function runRust(args) {
  const manifest = join(REPO, 'benchmark', 'Cargo.toml');
  const argv = ['run', '--offline', '--quiet', '--manifest-path', manifest, '--bin', 'bench', '--',
    'neuron-android-matrix', '--shadow', REPO];
  if (args.check) argv.push('--check');
  else argv.push('--out', args.out);
  if (args.neuron) argv.push('--neuron', args.neuron);
  const run = (extra) => {
    try {
      execFileSync('cargo', argv.concat(extra), { cwd: REPO, stdio: 'inherit' });
      return 0;
    } catch (e) {
      const status = typeof e.status === 'number' ? e.status : null;
      if (status === 1 || status === 2) return status;
      const err = String((e.stderr || '') + (e.message || ''))
        .split('\n')
        .filter((l) => l.trim())
        .slice(0, 3)
        .join(' | ');
      console.error('[neuron-android-matrix] Rust 侧跑不起来 ⇒ 判不了（退出码 2）：' + err);
      return 2;
    }
  };
  const offline = run([]);
  if (offline === 0) return 0;
  // ⚠️ 离线跑不起来（多半是**没有 Cargo.lock** ⇒ 依赖解析不过）⇒ ⇒ 再试一次在线解析。
  //    ⚠️ 只在这一档才联网（且不改用户环境）—— 判据本身仍然是同一份 Rust 代码。
  if (offline === 2) {
    console.error('[neuron-android-matrix] 离线构建跑不起来 ⇒ 退回在线解析一次（不改用户环境）。');
    return run(['--config', 'net.offline=false']);
  }
  return offline;
}

/**
 * 人看的清单（**视图**：输入是矩阵 JSON，输出是 md）—— 不是推导。
 */
function renderDoc(matrix) {
  const L = [];
  L.push('# Android 测试矩阵 —— neuron 支持的模型 × 后端 × 加速开关');
  L.push('');
  L.push('> ⚠️ **这份清单是生成的**，别手改 —— 改 ' + T + 'benchmark/src/neuron_android_matrix.rs' + T);
  L.push('> 或 ' + T + 'benchmark/suites/neuron-android-backends.json' + T + '，然后重跑生成器。');
  L.push('> 校验：' + T + 'node scripts/gen-neuron-android-matrix.mjs --check' + T + '（闸走的是 Rust 侧同一份推导）。');
  L.push('');
  L.push('> 口径：**后端＝neuron 自己暴露的后端**（源码里的 ' + T + 'engine_impl' + T + '）；');
  L.push('> **加速开关＝neuron 自己的环境开关**。宿主侧不拼 MNN / LiteRT 后端。');
  L.push('');
  L.push('生成时间：' + matrix.generated_at);
  L.push('');
  L.push('## 基准机');
  L.push('');
  L.push('| 项 | 值 |');
  L.push('|---|---|');
  const d = matrix.device;
  L.push('| 序列号 | ' + T + d.serial + T + ' |');
  L.push('| 机型 | ' + d.model + '（' + d.codename + '） |');
  L.push('| SoC | ' + d.soc + ' |');
  L.push('| 系统 | Android ' + d.android + ' |');
  L.push('| 加速库 | ' + d.accel_libraries.join('、') + ' |');
  L.push('');
  for (const n of d.notes || []) L.push('- ' + n);
  L.push('');
  L.push('## 矩阵从哪几份真实列表推导出来');
  L.push('');
  L.push('| # | 来源 | 取什么 |');
  L.push('|---|---|---|');
  for (const s of matrix.sources) L.push('| ' + s.id + ' | ' + T + s.path + T + ' | ' + s.what + ' |');
  L.push('');
  L.push('## 平台与渠道（档）');
  L.push('');
  L.push('| 平台 | 渠道（档） | 宿主 | neuron feature | gpu_backend | 格数 |');
  L.push('|---|---|---|---|---|---|');
  for (const p of matrix.platforms) {
    for (const cid of p.channels) {
      const ch = matrix.channels.find((c) => c.id === cid);
      const n = matrix.cells.filter((c) => c.platform === p.id && c.channel === cid).length;
      L.push('| ' + p.id + ' | ' + cid + ' | ' + (ch ? ch.host : '?') + ' | ' + (ch ? ch.neuron_features.join('、') : '?') + ' | ' + (ch && ch.gpu_backend ? ch.gpu_backend : '—') + ' | ' + n + ' |');
    }
  }
  L.push('');
  L.push('## 格子总览（分平台）');
  L.push('');
  L.push('| 平台 | 状态 | 格数 |');
  L.push('|---|---|---|');
  for (const p of matrix.platforms) {
    const byStatus = {};
    for (const c of matrix.cells.filter((x) => x.platform === p.id)) byStatus[c.status] = (byStatus[c.status] || 0) + 1;
    for (const [k, v] of Object.entries(byStatus).sort()) L.push('| ' + p.id + ' | ' + k + ' | ' + v + ' |');
  }
  L.push('');
  L.push('## 后端与加速开关目录');
  L.push('');
  L.push('| 后端 | 加速开关 | 需要 feature | bench 侧额外开的档 | 接线 | 出处 |');
  L.push('|---|---|---|---|---|---|');
  for (const b of matrix.backends) {
    L.push(
      '| ' + T + b.id + T + ' | ' + b.accel_switches.map((a) => T + a + T).join('、') +
        ' | ' + (b.neuron_features || []).join('、') +
        ' | ' + ((b.bench_features || []).length ? (b.bench_features || []).join('、') : '—') +
        ' | ' + b.source.map((s) => T + s + T).join('<br>') + ' |'
    );
  }
  L.push('');
  L.push('> ⚠️ **「需要 feature」与「bench 侧额外开的档」是两个集合** —— 前者＝**产品渠道**今天带了什么（渠道表 ' + T + 'neuron_features' + T + '）；');
  L.push('> 后者＝**bench 侧那份独立 neuron 实例**额外开的档（产品链还没转发 ⇒ ⇒ 那一跳登记在 ' + T + 'scripts/neuron-channels.json' + T + ' 的 ' + T + 'known_gaps' + T + '）⇒ ⇒');
  L.push('> 所以「bench 侧额外开的档」非空的后端：**格子是能跑的**（bench 侧跑），但格子的 ' + T + 'product_channel_ready' + T + ' ＝ false（产品渠道今天还没带 ⇒ ⇒ 不许当成出货能力）。');
  L.push('## 格子总览');
  L.push('');
  const byStatus = {};
  for (const c of matrix.cells) byStatus[c.status] = (byStatus[c.status] || 0) + 1;
  L.push('| 状态 | 格数 |');
  L.push('|---|---|');
  for (const [k, v] of Object.entries(byStatus).sort()) L.push('| ' + k + ' | ' + v + ' |');
  L.push('| **合计** | **' + matrix.cells.length + '** |');
  L.push('');
  L.push('## 全量清单（模型 × 后端 × 加速）');
  L.push('');
  L.push('| 平台 | 渠道 | 模型 | 能力 | 后端 | 加速 | 状态 | 原因 | 依据 |');
  L.push('|---|---|---|---|---|---|---|---|---|');
  for (const c of matrix.cells) {
    L.push(
      '| ' + c.platform + ' | ' + c.channel + ' | ' + T + c.model + T + ' | ' + c.capability + ' | ' + T + c.backend + T + ' | ' + T + c.accel + T +
        ' | ' + c.status + ' | ' + c.status_reason + ' | ' +
        c.source.map((s) => T + s + T).join('<br>') + ' |'
    );
  }
  L.push('');
  L.push('## 模型的完整清单（来自 ' + T + 'SupportedModel::info()' + T + '）');
  L.push('');
  L.push('| 模型 id | 能力槽 | neuron 的引擎 | 架构族 | 出处 |');
  L.push('|---|---|---|---|---|');
  for (const m of matrix.models) {
    L.push(
      '| ' + T + m.id + T + ' | ' + m.capability + ' | ' + T + m.engine_impl + T + ' | ' +
        (m.families.join(', ') || '—') + ' | ' + T + m.source + T + ' |'
    );
  }
  L.push('');
  // ---- 实测过的 runtime-only 权重件（**不在登记面**）----
  // ⚠️ 这一段回答「llama.cpp 那条腿**实测过哪些**权重件」—— 那条腿是
  //    **按文件枚举**的（盘上有什么 GGUF 就能加载什么）⇒ ⇒ 实测跑过的件
  //    **不在** supported.rs 的登记面里 ⇒ ⇒ 上面那些格子里看不到它们。
  const weightItems = [];
  for (const b of matrix.backends || []) {
    for (const it of b.weight_items || []) weightItems.push(Object.assign({ backend: b.id }, it));
  }
  if (weightItems.length) {
    L.push('## 实测过的 runtime-only 权重件（**不在登记面**）');
    L.push('');
    L.push('> ⚠️ 上面那些格是**按 ' + T + 'SupportedModel' + T + ' 登记的模型**推出来的；');
    L.push('> 而 llama.cpp 那条腿是**按文件枚举**的 ⇒ ⇒ 真机跑过的 GGUF 权重件');
    L.push('> **不在登记面里** ⇒ ⇒ 它们不会出现在上面的格子里 ⇒ ⇒ 这一段单独列。');
    L.push('> 逐格读数与正确性判定在那一轮快照里（见「出处」列的 run 目录，仓内已跟踪）。');
    L.push('');
    L.push('| 后端 | 权重件 | 量化档 | 出处（那一轮快照） |');
    L.push('|---|---|---|---|');
    for (const it of weightItems) {
      L.push(
        '| ' + T + it.backend + T + ' | ' + T + it.id + T + ' | ' + T + (it.quantization || '—') + T + ' | ' +
          T + (it.run || '—') + T + ' |'
      );
    }
    L.push('');
  }
  return L.join('\n');
}

function main() {
  const args = parseArgs(process.argv);
  if (args.docOnly) {
    // ⚠️ **只重渲染人看的清单**，不碰矩阵 JSON（矩阵是 Rust 推导的产物 ⇒ ⇒
    //    「刷新视图」与「重推矩阵」必须分得开，否则会顺手覆盖掉别人正在改的矩阵）。
    if (!existsSync(args.out)) {
      console.error('[neuron-android-matrix] 矩阵文件不存在 ⇒ 判不了（退出码 2）：' + args.out);
      process.exit(2);
    }
    const matrix = JSON.parse(readFileSync(args.out, 'utf8'));
    mkdirSync(dirname(args.doc), { recursive: true });
    writeFileSync(args.doc, renderDoc(matrix), 'utf8');
    console.log('[neuron-android-matrix] 写入 ' + args.doc + '（只重渲染清单，矩阵 JSON 未动）');
    return;
  }
  const code = runRust(args);
  if (code !== 0 || args.check) {
    process.exit(code);
  }
  // 生成模式：Rust 已把矩阵写进 args.out ⇒ ⇒ 这里只渲染**人看的清单**（视图）。
  if (!existsSync(args.out)) {
    console.error('[neuron-android-matrix] Rust 侧没写出矩阵文件 ⇒ 判不了（退出码 2）：' + args.out);
    process.exit(2);
  }
  const matrix = JSON.parse(readFileSync(args.out, 'utf8'));
  mkdirSync(dirname(args.doc), { recursive: true });
  writeFileSync(args.doc, renderDoc(matrix), 'utf8');
  console.log('[neuron-android-matrix] 写入 ' + args.out);
  console.log('[neuron-android-matrix] 写入 ' + args.doc);
  console.log(
    '[neuron-android-matrix] 模型 ' + matrix.stats.models + ' 枚 · 模型×后端 ' +
      matrix.stats.model_backend_pairs + ' 组 · 格子 ' + matrix.stats.cells + ' 个'
  );
}

main();
