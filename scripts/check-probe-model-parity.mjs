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
const KOTLIN = resolve(REPO, 'bench-helper-apk', 'app', 'src', 'main', 'java', 'com', 'shadow', 'benchhelper', 'OrtEpProbeActivity.kt');
const FIXTURE_HEX = resolve(REPO, 'fixtures', 'probe-model-python-shape.hex');
const ASSET_DIR = resolve(REPO, 'bench-helper-apk', 'app', 'src', 'main', 'assets');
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

/**
 * 那张图在 APK 侧叫什么 —— **名字的唯一真相源在 Kotlin 那边**（`inputSide` ＋ 模板）。
 * 返回 `{side, template}`；读不出来 ⇒ ⇒ null。
 */
export function readProbeAssetName(kotlinSrc) {
  const side = /private val inputSide = (\d+)/.exec(String(kotlinSrc || ''));
  const tmpl = /private val modelName = "([^"]+)"/.exec(String(kotlinSrc || ''));
  if (!side || !tmpl) return null;
  return { side: Number(side[1]), template: tmpl[1] };
}

/** 名字这一格的判据：模板必须**由 inputSide 插值**（写死 ⇒ 改边长时名字不会跟着变）。 */
export function checkAssetNameRule(info) {
  const problems = [];
  if (!info) {
    problems.push('Kotlin 里读不到 inputSide ／ modelName（那张图的名字没有真相源）');
    return problems;
  }
  if (info.template !== 'probe_conv_gemm_$inputSide.onnx') {
    problems.push(
      'Kotlin 里 modelName 的模板不是「由 inputSide 插值」：' + info.template +
        '（写死 ⇒ 改输入边长时名字不会跟着变 ⇒ ⇒ 会撞上「改了码却忘了改名」）'
    );
  }
  return problems;
}

/**
 * **EP 注册这一格** —— 真注册必须走**方法**（`addNnapi()`），不许走**配置项**。
 *
 * WHY 这条要钉死（2026-12-08 真机实测）：
 *   `addConfigEntry("ep_vulkan", "1")` / `("ep_nnapi", "1")` 在 ORT 1.22 的 Java API 里
 *   **根本不存在这两个键**（实测 libonnxruntime.so 里连字符串都搜不到）⇒ ⇒ 写进去**不报错**
 *   ⇒ ⇒ session 照样建起来、读数照样出得来 ⇒ ⇒ 而 ORT 自己的 `Node placements` 明写
 *   `All nodes placed on [CPUExecutionProvider]` ⇒ ⇒ **GPU/NPU 一格没拿到**
 *   ⇒ ⇒ 「VULKAN 跑过、只是慢」与「VULKAN 压根没注册」**长得一模一样**。
 *
 * ⇒ ⇒ 这条判据钉住：① NNAPI 必须走 `addNnapi()`；② 配置项只许出现在**负控**那一档
 *   （且必须标着 VULKANKEY）；③ 探针必须**把落点读回来**（enableProfiling ＋ PLACEMENT 行）；
 *   ④ VULKAN 这一格只许记 NA（不许记成一个数）。
 */
export function checkEpRegistrationRule(kotlinSrc) {
  const problems = [];
  const src = String(kotlinSrc || '');
  if (!src) {
    problems.push('读不到 OrtEpProbeActivity.kt（EP 注册这一格判不了）');
    return problems;
  }
  // ① NNAPI 必须**真注册**
  if (!/\.addNnapi\s*\(/.test(src)) {
    problems.push('Kotlin 里没有 `addNnapi()` ⇒ ⇒ NNAPI 那档**没注册**（配置项不算注册）');
  }
  // ② 配置项式的 NNAPI 是**错的**（2026-12-08 实测：静默落回 CPU）
  if (/addConfigEntry\(\s*"ep_nnapi"/i.test(src)) {
    problems.push('Kotlin 里用了 `addConfigEntry("ep_nnapi", ...)` ⇒ ⇒ 那一档**没注册**（静默落回 CPU）');
  }
  // ③ 配置项只许出现在**负控**那一档，且必须标着 VULKANKEY
  const cfgKeys = src.match(/addConfigEntry\(\s*"(ep_[a-z0-9_]+)"/gi) || [];
  if (cfgKeys.length && !/VULKANKEY/.test(src)) {
    problems.push('Kotlin 里用配置项开 EP（' + cfgKeys.join(',') + '）却没标明那是**负控**档');
  }
  // ④ 探针必须**把落点读回来** —— 否则「session created」会被当成「EP 跑过了」
  if (!/enableProfiling/.test(src) || !/PLACEMENT/.test(src)) {
    problems.push('Kotlin 里没有 enableProfiling ／ PLACEMENT 行 ⇒ ⇒ 探针不报「算子落在哪个 EP 上」');
  }
  // ⑤ 这一支 AAR 没有 Vulkan EP ⇒ ⇒ VULKAN 只许记 NA
  if (!/VULKAN=NA/.test(src)) {
    problems.push('Kotlin 里的 SUMMARY 行没有 `VULKAN=NA` ⇒ ⇒ 不许把「没跑」记成一个数');
  }
  return problems;
}

function checkAssetFreshness(golden, side) {
  const problems = [];
  const asset = resolve(ASSET_DIR, 'probe_conv_gemm_' + side + '.onnx');
  if (!existsSync(asset)) {
    // ⚠️ **不在 ≠ 红** —— `*.onnx` 被 gitignore ⇒ ⇒ CI 上本来就没有 ⇒ ⇒ 判「判不了」
    //   （生成那一步由 scripts/build-bench-helper-apk.ps1 负责，编 APK 之前跑）。
    return { problems, note: '资产不在盘上（`*.onnx` 被 gitignore）⇒ ⇒ 这一格判不了' };
  }
  const lines = (() => {
    const r = tool(['digest', asset]);
    if (r.code !== 0) return null;
    const out = r.out.split(/\r?\n/).filter((s) => s.length > 0);
    let digest = null;
    const canon = [];
    for (const l of out) {
      if (l.startsWith('DIGEST ')) { digest = l.slice(7).trim(); continue; }
      canon.push(l);
    }
    return { digest, canon };
  })();
  if (!lines) {
    problems.push('盘上那张资产读不回来（陈旧／损坏）：' + asset);
    return { problems, note: '' };
  }
  if (lines.digest !== golden.full_digest) {
    problems.push(
      '盘上那张资产是**陈旧产物**（摘要 ' + lines.digest + ' != 基准 ' + golden.full_digest +
      '）⇒ ⇒ 用 scripts/build-bench-helper-apk.ps1 重新生成',
    );
  }
  return { problems, note: '盘上资产摘要 ' + lines.digest };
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
  // 名字这一格的两个方向。
  const goodKotlin = 'private val inputSide = 256\n    private val modelName = "probe_conv_gemm_$inputSide.onnx"';
  const gi = readProbeAssetName(goodKotlin);
  if (!gi || gi.side !== 256) failures.push('自检：读不出 Kotlin 的 inputSide');
  if (checkAssetNameRule(gi).length !== 0) failures.push('自检：插值式的 modelName 被判成红');
  const hard = readProbeAssetName('private val inputSide = 256\n    private val modelName = "probe_conv_gemm.onnx"');
  if (checkAssetNameRule(hard).length === 0) failures.push('自检：写死的 modelName 没被判成红');
  if (readProbeAssetName('nothing here') !== null) {
    failures.push('自检：读不出时应当返回 null');
  }

  // 「EP 注册」这一格的两个方向：
  const goodEp = [
    'private val inputSide = 256',
    'private val modelName = "probe_conv_gemm_$inputSide.onnx"',
    'val nn = bench("NNAPI", env, model, input, shape) { it.addNnapi() }',
    'val vkKey = bench("VULKANKEY", env, model, input, shape) { it.addConfigEntry("ep_vulkan", "1") }',
    'opts.enableProfiling(prefix)',
    'log("PLACEMENT CPU=$cpuPlace NNAPI=$nnPlace VULKANKEY=$vkKeyPlace VULKAN=NA")',
  ].join('\n');
  if (checkEpRegistrationRule(goodEp).length !== 0) {
    failures.push('自检：合规的 EP 注册被判成红');
  }
  const badEpCfg = goodEp.replace('it.addNnapi()', 'it.addConfigEntry("ep_nnapi", "1")');
  if (checkEpRegistrationRule(badEpCfg).length === 0) {
    failures.push('自检：用配置项开 NNAPI 没被判成红');
  }
  const badEpNoPlace = goodEp.replace('opts.enableProfiling(prefix)', '').replace('PLACEMENT ', '');
  if (checkEpRegistrationRule(badEpNoPlace).length === 0) {
    failures.push('自检：不报落点没被判成红');
  }
  const badEpVulkan = goodEp.replace('VULKAN=NA', 'VULKAN=249');
  if (checkEpRegistrationRule(badEpVulkan).length === 0) {
    failures.push('自检：把「VULKAN 没跑」记成一个数没被判成红');
  }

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

    // ⚠️ **工具自己的自检也要跑** —— 它里面有一格**负控**：读回器读得懂「别人写的字节」
    //   （onnx 的 C++ 序列化器写的是**非 packed** 的 repeated int64）⇒ ⇒ 不跑它 ⇒ ⇒
    //   那道负控形同虚设。
    if (!existsSync(FIXTURE_HEX)) {
      die2('找不到负控样本（别人写的字节）：' + FIXTURE_HEX);
    }
    const st = tool(['self-test', '--fixture', FIXTURE_HEX]);
    if (st.code === 'ENOENT') die2('找不到编译出来的 onnx-probe 可执行文件（判不了）');
    if (st.code === 2) {
      die2('工具自检判不了：' + String(st.err || '').trim().slice(0, 200));
    }
    if (st.code !== 0) {
      problems.push('工具自检不过：' + String(st.err || st.out || '').trim().slice(0, 400));
    }

    // ⚠️ **名字这一格** —— 名字的唯一真相源在 Kotlin 那边。
    const kotlinSrc = existsSync(KOTLIN) ? readFileSync(KOTLIN, 'utf8') : '';
    const info = readProbeAssetName(kotlinSrc);
    for (const p of checkAssetNameRule(info)) problems.push(p);

    // ⚠️ **EP 注册这一格** —— 钉死「真注册走方法、不走配置项」＋「落点必须读回来」。
    for (const p of checkEpRegistrationRule(kotlinSrc)) problems.push(p);

    // ⚠️ **资产不许陈旧** —— 盘上若已有那张图 ⇒ ⇒ 它的摘要必须等于基准。
    if (info) {
      const fresh = checkAssetFreshness(golden, info.side);
      for (const p of fresh.problems) problems.push(p);
      if (fresh.note) console.log('[probe-parity] ' + fresh.note);
    }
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