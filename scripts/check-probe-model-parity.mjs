#!/usr/bin/env node
/**
 * 探针 ONNX 生成器的对账闸 —— ORT EP 探针模型（bench-helper-apk 用的那张）。
 *
 * 这张图不是下载来的，是**合成**的：它必须能被任何一台机器**逐字节复现**，
 * 否则「同一张图跑三个 EP」这句话根本不成立（旧 Python 脚本用带盐的
 * hash() 派生种子 => 同一份脚本连跑两次产物 sha256 不同 => 复现声明是假的）。
 *
 * 闸查五件事（每一件都能机器判）：
 *   1) 工具能构建（cargo 跑不动 => 退出码 2 = 判不了，不许伪装成红）。
 *   2) 连跑两次产物 **逐字节相同**（可复现 —— 旧脚本做不到这一条）。
 *   3) 规范化摘要与入仓基准一致（full：含权重字节；structure：只含图结构）。
 *   4) structure 摘要仍等于**旧 Python 产物**的结构摘要（退役不许改结构）。
 *   5) 旧 .py 已退役且全仓无悬空引用（台账/本闸自身除外）。
 *
 * 用法：node scripts/check-probe-model-parity.mjs [--self-test]
 * 退出码：0=全绿；1=有对不上；2=判不了。
 */

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');
const TOOL_DIR = resolve(REPO, 'bench-helper-apk', 'tools', 'onnx-probe');
const TOOL_MANIFEST = resolve(TOOL_DIR, 'Cargo.toml');
const GOLDEN_PATH = resolve(REPO, 'fixtures', 'probe-model-golden.json');
const RETIRED_PY = resolve(REPO, 'bench-helper-apk', 'tools', 'make_probe_model.py');
const MASK = '*';

function die2(msg) {
  console.error('判不了：' + msg);
  process.exit(2);
}

function sha256Buf(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function sha256File(p) {
  return sha256Buf(readFileSync(p));
}

function run(cmd, args, opts) {
  try {
    const out = execFileSync(cmd, args, Object.assign({ encoding: 'utf8', windowsHide: true }, opts || {}));
    return { code: 0, out: String(out), err: '' };
  } catch (e) {
    if (e && e.code === 'ENOENT') return { code: 'ENOENT', out: '', err: '找不到可执行文件：' + cmd };
    return {
      code: typeof e.status === 'number' ? e.status : 1,
      out: e && e.stdout ? String(e.stdout) : '',
      err: e && e.stderr ? String(e.stderr) : String(e.message || e),
    };
  }
}

function tool(args, opts) {
  const exe = resolve(TOOL_DIR, 'target', 'release', 'onnx-probe.exe');
  const bin = existsSync(exe) ? exe : resolve(TOOL_DIR, 'target', 'release', 'onnx-probe');
  return run(bin, args, opts);
}

function digestOf(canonicalLines) {
  return sha256Buf(Buffer.from(canonicalLines.map((l) => l + '\n').join(''), 'utf8'));
}

function structureLines(canonicalLines) {
  return canonicalLines.map((l) => {
    if (!l.startsWith('init|')) return l;
    const cut = l.lastIndexOf('|sha256=');
    return cut < 0 ? l : l.slice(0, cut + '|sha256='.length) + MASK;
  });
}

function readCanonicalLines(onnxPath) {
  const r = tool(['digest', onnxPath, '--print-lines']);
  if (r.code !== 0) return { code: r.code === 'ENOENT' ? 'ENOENT' : r.code, lines: [], digest: null, err: r.err };
  const outLines = r.out.split(/\r?\n/).filter((s) => s.length > 0);
  let digest = null;
  const canon = [];
  for (const l of outLines) {
    if (l.startsWith('DIGEST ')) { digest = l.slice(7).trim(); continue; }
    canon.push(l);
  }
  return { code: 0, lines: canon, digest: digest, err: '' };
}

function compareGolden(golden, actual) {
  const problems = [];
  if (actual.bytes !== golden.size_bytes) {
    problems.push('产物大小对不上：' + actual.bytes + ' != ' + golden.size_bytes);
  }
  if (actual.full_digest !== golden.full_digest) {
    problems.push('full 摘要对不上：' + actual.full_digest + ' != ' + golden.full_digest);
  }
  if (actual.structure_digest !== golden.structure_digest) {
    problems.push('structure 摘要对不上：' + actual.structure_digest + ' != ' + golden.structure_digest);
  }
  if (golden.legacy_python && golden.legacy_python.structure_digest) {
    if (actual.structure_digest !== golden.legacy_python.structure_digest) {
      problems.push(
        '结构摘要不再等于旧 Python 产物的结构摘要：' + actual.structure_digest +
        ' != ' + golden.legacy_python.structure_digest);
    }
  }
  if (golden.file_sha256 && actual.file_sha256 !== golden.file_sha256) {
    problems.push('产物文件 sha256 对不上：' + actual.file_sha256 + ' != ' + golden.file_sha256);
  }
  const g = golden.lines || [];
  const a = actual.lines || [];
  if (g.length !== a.length) {
    problems.push('规范行条数对不上：' + a.length + ' != ' + g.length);
  } else {
    for (let i = 0; i < g.length; i++) {
      if (g[i] !== a[i]) problems.push('规范行 ' + i + ' 对不上：' + a[i] + ' != ' + g[i]);
    }
  }
  return problems;
}

function trackedFiles(repo) {
  const r = run('git', ['-C', repo, 'ls-files']);
  if (r.code !== 0) die2('git ls-files 跑不动（' + repo + '）：' + r.err.slice(0, 200));
  return r.out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
}

/**
 * 「悬空引用」的判定（纯函数 ⇒ ⇒ 自检能喂合成夹具）。
 *
 * ⚠️ **口径按语义分** —— 一句「它替代的是已退休的 xxx.py」是**历史说明**，不是悬空引用；
 *   只有**还在教人怎么跑它**才是 ⇒ ⇒ 那一档红。
 *   判据＝**调用形式**：解释器（python／py）出现在脚本名**之前**且中间是空白 ⇒ ⇒ 那是
 *   「敲这一行就能跑它」。
 *   ⚠️ 「同一行里恰好两处提及」不算（台账里就有一行既写「上游 Python 产出」又写脚本名）。
 */
export function findDanglingRefs(files) {
  const hits = [];
  for (const f of files) {
    const text = String(f.text || '');
    if (!text.includes('make_probe_model')) continue;
    const dangling = text
      .split(/\r?\n/)
      .filter((line) => /(^|[^\w.\-])(python[0-9.]*|py)\s+\S*make_probe_model/.test(line));
    if (dangling.length) hits.push({ path: f.path, lines: dangling.length });
  }
  return hits;
}

function checkRetirement(golden) {
  const problems = [];
  if (existsSync(RETIRED_PY)) {
    problems.push('旧 Python 工具还在磁盘上（应已退休）：' + RETIRED_PY);
  }
  const files = [];
  for (const rel of trackedFiles(REPO)) {
    const norm = rel.replace(/\\/g, '/');
    // ⚠️ **判据自身跳过** —— 它的自检夹具里就有一行「调用形式」的样本 ⇒ ⇒ 自己判自己＝永远红。
    if (norm === 'scripts/check-probe-model-parity.mjs') continue;
    // ⚠️ **台账豁免** —— `AGENTS.md` 是**历史记录**：它会**原样引用**旧命令（那正是证据）
    //   ⇒ ⇒ 不豁免的话，台账每写一次「旧脚本长这样」就红一次 ⇒ ⇒ 豁免。
    //   真正的「还在教人怎么跑」落在**代码／脚本／README**里 ⇒ ⇒ 那里**不豁免**。
    if (norm === 'AGENTS.md') continue;
    let text;
    try { text = readFileSync(resolve(REPO, rel), 'utf8'); } catch (e) { continue; }
    files.push({ path: norm, text });
  }
  const hits = findDanglingRefs(files);
  if (hits.length) {
    problems.push(
      '全仓还有 ' + hits.length + ' 处**教人怎么跑**已退休脚本的引用：' +
        hits.map((h) => h.path + '（' + h.lines + ' 行）').join(', '));
  }
  if (golden && golden.retired && existsSync(resolve(REPO, golden.retired))) {
    problems.push('基准里登记的退役脚本仍在磁盘上：' + golden.retired);
  }
  return problems;
}

function selfTest(golden) {
  const failures = [];
  const base = {
    bytes: golden.size_bytes,
    full_digest: golden.full_digest,
    structure_digest: golden.structure_digest,
    file_sha256: golden.file_sha256,
    lines: golden.lines,
  };
  if (compareGolden(golden, base).length !== 0) failures.push('自检：逐条相同的基准被判成了红');
  const bad = Object.assign({}, base, { full_digest: 'deadbeef' + base.full_digest.slice(8) });
  if (compareGolden(golden, bad).length === 0) failures.push('自检：full 摘要被改坏却没被报出来');
  const bad2 = Object.assign({}, base, { lines: base.lines.slice(0, -1).concat(['tampered|line']) });
  if (compareGolden(golden, bad2).length === 0) failures.push('自检：规范行被改坏却没被报出来');
  const bad3 = Object.assign({}, base, { structure_digest: 'f'.repeat(64) });
  if (compareGolden(golden, bad3).length === 0) failures.push('自检：structure 摘要被改坏却没被报出来');
  const masked = structureLines(['init|a|dims=1|dtype=1|sha256=deadbeef']);
  if (masked[0].indexOf(MASK) < 0) failures.push('自检：structure 掩码没生效');
  // 「悬空引用」判据的三个方向都要有证据。
  if (findDanglingRefs([{ path: 'a.md', text: '    python bench-helper-apk/tools/make_probe_model.py \\--out x.onnx' }]).length !== 1) {
    failures.push('自检：调用形式（python ＋ 脚本名）没有被判成悬空引用');
  }
  if (findDanglingRefs([{ path: 'a.md', text: '它替代的是已退休的 `bench-helper-apk/tools/make_probe_model.py`。' }]).length !== 0) {
    failures.push('自检：历史说明被误判成悬空引用');
  }
  if (findDanglingRefs([{ path: 'a.md', text: '那些锚点由上游 Python 产出 ⇒ ⇒ 可转的 5 支（… ＋ make_probe_model）' }]).length !== 0) {
    failures.push('自检：同一行两处提及被误判成悬空引用');
  }
  if (findDanglingRefs([{ path: 'a.md', text: '仓里剩余的 .py 还有别的形状：export-yolo-onnx.py ＋ make_probe_model' }]).length !== 0) {
    failures.push('自检：「.py 还有别的形状」这种 .py 被当成了解释器');
  }
  if (findDanglingRefs([{ path: 'a.md', text: '「基准从 py 转向 rust」不覆盖它们 ⇒ ⇒ 可转的 5 支（… ＋ make_probe_model）' }]).length !== 0) {
    failures.push('自检：长行里「py 转向 rust」被当成了调用形式');
  }
  if (digestOf(['a']) !== digestOf(['a'])) failures.push('自检：摘要函数不确定');
  if (digestOf(['a']) === digestOf(['b'])) failures.push('自检：摘要函数分不开不同内容');
  if (failures.length) {
    for (const f of failures) console.error('FAIL：' + f);
    console.error(failures.length + ' 处自检不过');
    process.exit(1);
  }
  console.log('OK：自检通过（基准逐条相同=>绿；摘要/规范行/结构摘要被改坏=>红）');
  process.exit(0);
}

function main() {
  if (!existsSync(GOLDEN_PATH)) die2('找不到基准文件：' + GOLDEN_PATH);
  const golden = JSON.parse(readFileSync(GOLDEN_PATH, 'utf8'));
  if (process.argv.includes('--self-test')) { selfTest(golden); }

  if (!existsSync(TOOL_MANIFEST)) die2('找不到 Rust 工具的 crate：' + TOOL_MANIFEST);

  const build = run('cargo', ['build', '--release', '--manifest-path', TOOL_MANIFEST]);
  if (build.code === 'ENOENT') die2('cargo 不在 PATH 上（判不了）');
  if (build.code !== 0) {
    console.error('FAIL：Rust 工具构建不过');
    console.error(build.err.slice(0, 4000));
    process.exit(1);
  }

  const dir = mkdtempSync(join(tmpdir(), 'probe-parity-'));
  const outA = join(dir, 'a.onnx');
  const outB = join(dir, 'b.onnx');
  try {
    const m1 = tool(['make', '--out', outA]);
    if (m1.code === 'ENOENT') die2('找不到编译出来的 onnx-probe 可执行文件（判不了）');
    if (m1.code !== 0) { console.error('FAIL：make 跑不动：' + m1.err.slice(0, 2000)); process.exit(1); }
    const m2 = tool(['make', '--out', outB]);
    if (m2.code !== 0) { console.error('FAIL：第二次 make 跑不动：' + m2.err.slice(0, 2000)); process.exit(1); }
    const shaA = sha256File(outA);
    const shaB = sha256File(outB);
    const problems = [];
    if (shaA !== shaB) {
      problems.push('两次生成的产物不是逐字节相同：' + shaA + ' != ' + shaB);
    }
    const canon = readCanonicalLines(outA);
    if (canon.code !== 0) { console.error('FAIL：读不回产物：' + canon.err); process.exit(1); }
    const full = digestOf(canon.lines);
    const struct = digestOf(structureLines(canon.lines));
    if (canon.digest && canon.digest !== full) {
      problems.push('工具自报的摘要与独立复算的不一致：' + canon.digest + ' != ' + full);
    }
    const actual = {
      bytes: readFileSync(outA).length,
      file_sha256: shaA,
      full_digest: full,
      structure_digest: struct,
      lines: canon.lines,
    };
    for (const p of compareGolden(golden, actual)) problems.push(p);
    for (const p of checkRetirement(golden)) problems.push(p);
    console.log('[probe-parity] 产物 ' + actual.bytes + ' B  full=' + actual.full_digest);
    console.log('[probe-parity] structure=' + actual.structure_digest + '  两次运行 sha256 相同：' + (shaA === shaB));
    if (problems.length) {
      for (const p of problems) console.error('FAIL：' + p);
      console.error(problems.length + ' 处对不上');
      process.exit(1);
    }
    console.log('OK：探针生成器可复现 + 结构与旧产物一致 + 旧脚本已退役且无悬空引用');
    process.exit(0);
  } finally {
    try { rmSync(dir, { recursive: true, force: true }); } catch (e) { /* 临时目录清理失败不影响判据 */ }
  }
}

main();