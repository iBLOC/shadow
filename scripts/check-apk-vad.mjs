#!/usr/bin/env node
/**
 * APK 产物级**VAD** 闸 —— 判「装进手机」的那份大脑运行时**带没带 VAD 那条腿**。
 *
 * ## 它判四格（「零配置」在产物上就是这四段）
 *
 *   1. **权重在包里吗** —— `assets/<清单里的 file>` 存在 ＋ **sha256 与
 *      `scripts/neuron-bundled-models.json` 钉死的那个逐字一致**（清单是唯一真相源）；
 *   2. **路径形状对吗** —— 清单里的 file 必须落在 `<模型根>/vad/<家族 id>/<图>`
 *      （neuron 的加载面与登记面**同一个口径**）⇒ ⇒ 摊平了就红；
 *   3. **腿在 `.so` 里吗** —— `lib/arm64-v8a/libencephalon.so` 里
 *      `no sherpa VAD onnx graph in` 命中 > 0（那句报错原文只可能从 sherpa VAD
 *      那条腿的代码里冒出来）；
 *   4. **拷贝那一格接上了吗** —— `BuiltinModels.kt` 点名了那份权重**而且**
 *      **保路径**（不许摊平）—— APK 的 assets 在压缩包里 ⇒ ⇒ neuron 读不到
 *      ⇒ ⇒ 必须有人把它拷到 `filesDir/models` 的**正确位置**。
 *
 * ## 用法
 *
 *   node scripts/check-apk-vad.mjs                 # 判 flutter-apk 目录里每一个 APK
 *   node scripts/check-apk-vad.mjs --apk <path>    # 只判一份
 *   node scripts/check-apk-vad.mjs --so <path>      # 只判一份 `.so`（变异面）
 *   node scripts/check-apk-vad.mjs --self-test     # 判据自检（纯函数）
 *   node scripts/check-apk-vad.mjs --drill         # 真变异：把真 `.so` 里的判别符全部掏掉
 *
 * 退出码：0 = 通过；1 = 有阻断（VAD 那条腿不在包里）；2 = **判不了**。
 *
 * ## 依赖
 *
 *   - **无外部依赖**（zip 用 `scripts/lib/zip-entry.mjs` 自己读）。
 */
import { existsSync, readFileSync, writeFileSync, readdirSync, rmSync, statSync, copyFileSync, openSync, readSync, closeSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  VAD_REQUIRED,
  VAD_DECOY,
  VAD_FAMILY_ID,
  judgeVad,
  judgeVadLayout,
  judgeVadKotlin,
} from './lib/apk-vad.mjs';
import { readZipEntry, zipHasEntry } from './lib/zip-entry.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const APK_DIR = join(ROOT, 'shadow-mobile', 'build', 'app', 'outputs', 'flutter-apk');
const MANIFEST = join(ROOT, 'scripts', 'neuron-bundled-models.json');
const KOTLIN = join(ROOT, 'shadow-mobile', 'android', 'app', 'src', 'main', 'kotlin', 'com', 'ibloc', 'shadow', 'BuiltinModels.kt');
const SO_NAME = 'libencephalon.so';
const ABIS = ['arm64-v8a'];

const argValue = (flag) => {
  const i = process.argv.indexOf(flag);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : null;
};

let red = 0;
let warned = 0;
let undecidable = 0;
const fail = (m) => { red++; console.log('  ❌ ' + m); };
const warn = (m) => { warned++; console.log('  ! ' + m); };
const nope = (m) => { undecidable++; console.log('  ⚠️ **判不了**（不是绿）：' + m); };
const ok = (m) => console.log('  ✓ ' + m);

const ALL_NEEDLES = [...VAD_REQUIRED.map((r) => r.needle), ...VAD_DECOY.map((r) => r.needle)];

/** 清单里那份 VAD 权重（**唯一真相源**）—— 读不到就「判不了」。 */
function manifestWeight() {
  if (!existsSync(MANIFEST)) return null;
  try {
    const m = JSON.parse(readFileSync(MANIFEST, 'utf8'));
    const w = (m.models || []).find((x) => x.feature === 'vad');
    return w || null;
  } catch {
    return null;
  }
}

function scanBuffer(buf, needles) {
  const counts = new Map(needles.map((n) => [n, 0]));
  for (const nd of needles) {
    let idx = buf.indexOf(nd, 0);
    while (idx !== -1) {
      counts.set(nd, counts.get(nd) + 1);
      idx = buf.indexOf(nd, idx + nd.length);
    }
  }
  return Object.fromEntries(counts);
}

/** 扫一个文件（分块读 ⇒ 300 MB 的 `.so` 也不撑内存）。 */
function scanFile(filePath, needles) {
  const fd = openSync(filePath, 'r');
  try {
    const size = statSync(filePath).size;
    const CH = 8 * 1024 * 1024;
    const OV = Math.max(64, ...needles.map((n) => n.length));
    const buf = Buffer.alloc(CH + OV);
    const counts = new Map(needles.map((n) => [n, 0]));
    let pos = 0;
    let carry = Buffer.alloc(0);
    while (pos < size) {
      const n = readSync(fd, buf, 0, CH, pos);
      if (n <= 0) break;
      const chunk = Buffer.concat([carry, buf.subarray(0, n)]);
      for (const nd of needles) {
        let idx = chunk.indexOf(nd, 0);
        while (idx !== -1) {
          counts.set(nd, counts.get(nd) + 1);
          idx = chunk.indexOf(nd, idx + nd.length);
        }
      }
      carry = chunk.subarray(Math.max(0, chunk.length - OV));
      pos += n;
    }
    return Object.fromEntries(counts);
  } finally {
    closeSync(fd);
  }
}

/** 判一组计数（**计数只当「有没有」用，不当「几个」用**）。 */
function judgeCounts(counts, label, sizeBytes) {
  const v = judgeVad(counts);
  const decoy = VAD_DECOY.map((d) => `\`${d.needle}\` ${counts[d.needle]}`).join('、');
  if (v.ok) {
    ok(`${label}：VAD 那条腿在${sizeBytes ? '（' + sizeBytes.toLocaleString() + ' B）' : ''}｜ 判别符 ${v.present.map((p) => `\`${p}\` ${counts[p]}`).join('、')}`);
  } else {
    fail(`${label}：**VAD 那条腿不在**${sizeBytes ? '（' + sizeBytes.toLocaleString() + ' B）' : ''}｜ 缺 ${v.missing.map((m) => `\`${m}\``).join('、')}` +
      ` ⇒ ⇒ 这份 APK 装上去，**VAD 那条腿整个不存在**（大脑照常起来 ⇒ ⇒ **失败长得像成功**）`);
  }
  console.log(`    ⓘ 假判据（**不能当判据**）：${decoy}`);
  return v;
}

/** 第 1 格：**权重在包里吗** —— 存在 ＋ **sha256 与清单钉死的逐字一致**。 */
function judgeWeightInApk(apkPath, weight) {
  const entry = 'assets/' + weight.file;
  let has = false;
  try {
    has = zipHasEntry(apkPath, entry);
  } catch (err) {
    nope('读不了这个 APK（' + err.message + '）⇒ ⇒ 这一格判不了');
    return;
  }
  if (!has) {
    fail(`APK 里**没有** ${entry} ⇒ ⇒ 「零配置」在产物上不成立（装上去没有权重 ⇒ ⇒ VAD 那条腿会**如实说不可用**，但用户零配置这件事没兑现）`);
    return;
  }
  let buf;
  try {
    buf = readZipEntry(apkPath, entry);
  } catch (err) {
    nope('抽 ' + entry + ' 失败（' + err.message + '）⇒ ⇒ 这一格判不了');
    return;
  }
  const sha = createHash('sha256').update(buf).digest('hex').toUpperCase();
  if (sha !== String(weight.sha256).toUpperCase()) {
    fail(`${entry} 的 sha256 与清单**不一致**（包里 ${sha} ／ 清单 ${weight.sha256}）⇒ ⇒ 包里那份**不是那个模型**`);
    return;
  }
  ok(`${entry} 在包里（${buf.length.toLocaleString()} B）｜ sha256 与清单逐字一致`);
}

/** 第 2 格：**路径形状对吗** —— neuron 的加载面与登记面都按 `<模型根>/vad/<家族 id>/<图>` 找。 */
function judgeLayout(weight) {
  const v = judgeVadLayout(weight.file);
  if (v.ok) {
    ok(`清单里的路径 ${weight.file} 符合 <模型根>/vad/<家族 id>/<图>（家族 ${VAD_FAMILY_ID}）⇒ ⇒ neuron 的加载面／登记面都找得到`);
  } else {
    for (const p of v.problems) fail(p);
  }
}

/** 第 3 格：**腿在 `.so` 里吗** —— 逐 ABI 扫判别符。 */
function judgeSoInApk(apkPath) {
  for (const abi of ABIS) {
    const entry = `lib/${abi}/${SO_NAME}`;
    let has = false;
    try {
      has = zipHasEntry(apkPath, entry);
    } catch (err) {
      nope('读不了这个 APK（' + err.message + '）⇒ ⇒ 这一格判不了');
      return;
    }
    if (!has) {
      fail(`ABI ${abi}：APK 里**没有** ${SO_NAME} ⇒ ⇒ 大脑整个不在（装上去就是个壳 ⇒ ⇒ 失败长得像成功）`);
      continue;
    }
    let buf;
    try {
      buf = readZipEntry(apkPath, entry);
    } catch (err) {
      nope('抽 ' + entry + ' 失败（' + err.message + '）⇒ ⇒ 这一格判不了');
      return;
    }
    judgeCounts(scanBuffer(buf, ALL_NEEDLES), `ABI ${abi}`, buf.length);
  }
}

/** 第 4 格：**拷贝那一格接上了吗** —— APK 的 assets 在压缩包里 ⇒ ⇒ neuron 读不到。 */
function judgeKotlinLeg(weight) {
  if (!existsSync(KOTLIN)) {
    fail('读不到 BuiltinModels.kt ⇒ ⇒ APK 的 assets 永远到不了 filesDir ⇒ ⇒ 移动端 VAD 找不到权重');
    return;
  }
  const text = readFileSync(KOTLIN, 'utf8');
  const v = judgeVadKotlin(text, weight.file);
  if (v.ok) {
    ok(`BuiltinModels.kt 点名了 ${weight.file} **而且保路径**（assets → filesDir/models/<子目录> 的拷贝那一格接上了）`);
  } else {
    for (const p of v.problems) fail(p);
  }
}

/** 判一份 `.so` 文件（变异面用）。 */
function judgeSoFile(soPath, label) {
  if (!existsSync(soPath)) { fail(label + '：文件不在（' + soPath + '）'); return null; }
  const counts = scanFile(soPath, ALL_NEEDLES);
  judgeCounts(counts, label, statSync(soPath).size);
  return counts;
}

// --------------------------------------------------------------------------- 自检
function runSelfTest() {
  let pass = 0, failN = 0;
  const check = (name, cond, detail = '') => {
    if (cond) { pass++; console.log('  [PASS] ' + name); }
    else { failN++; console.log('  [FAIL] ' + name + ' ' + detail); }
  };
  const v1 = judgeVad({ 'no sherpa VAD onnx graph in': 1 });
  check('真判别符在 ⇒ 绿', v1.ok && v1.missing.length === 0, JSON.stringify(v1));
  const v2 = judgeVad({ 'silero_vad.onnx': 9, 'silero-vad': 4 });
  check('**只有那两个假判据** ⇒ 红（不能被它们骗过）', !v2.ok && v2.missing.length === 1, JSON.stringify(v2));
  const v3 = judgeVad({});
  check('**一个都没有** ⇒ 红', !v3.ok && v3.missing.length === 1, JSON.stringify(v3));
  check('假判据清单**非空**且逐条带 why（要让读的人看见它为什么不能用）',
    VAD_DECOY.length > 0 && VAD_DECOY.every((d) => d.why && d.why.length > 10));
  check('必含清单**逐条带 why**', VAD_REQUIRED.every((r) => r.why && r.why.length > 5));

  // ② 布局：摊平 / 家族错 / 图名错 ⇒ ⇒ 都要红。
  const l1 = judgeVadLayout('models/vad/silero-vad/silero_vad.onnx');
  check('布局对（<模型根>/vad/<家族 id>/<图>）⇒ 绿', l1.ok, JSON.stringify(l1));
  const l2 = judgeVadLayout('models/silero_vad.onnx');
  check('**摊平**（models/silero_vad.onnx）⇒ 红', !l2.ok && l2.problems.length > 0, JSON.stringify(l2));
  const l3 = judgeVadLayout('models/vad/other-vad/silero_vad.onnx');
  check('**家族 id 不对** ⇒ 红', !l3.ok, JSON.stringify(l3));
  const l4 = judgeVadLayout('models/vad/silero-vad/other.onnx');
  check('**图名不在 VAD_GRAPH_SETS 里** ⇒ 红', !l4.ok, JSON.stringify(l4));

  // ④ 拷贝那一格：点名 / 摊平 / 落点自洽。
  const goodKt = 'private val ASSETS = listOf("models/campplus.onnx", "models/vad/silero-vad/silero_vad.onnx")\nval rel = BuiltinModelPaths.relativeToModelRoot(asset)';
  const k1 = judgeVadKotlin(goodKt, 'models/vad/silero-vad/silero_vad.onnx');
  check('Kotlin 点名 + 保路径 + 接线 ⇒ 绿', k1.ok, JSON.stringify(k1));
  const k2 = judgeVadKotlin(goodKt.replace('BuiltinModelPaths.relativeToModelRoot(asset)', 'asset.substringAfterLast(\'/\')'), 'models/vad/silero-vad/silero_vad.onnx');
  check('Kotlin **摊平**（substringAfterLast）⇒ 红', !k2.ok && k2.problems.some((p) => p.includes('摊平')), JSON.stringify(k2));
  const k6 = judgeVadKotlin(goodKt.replace('BuiltinModelPaths.relativeToModelRoot(asset)', 'asset.removePrefix("models/")'), 'models/vad/silero-vad/silero_vad.onnx');
  check('拷贝那一格**没调**那个纯函数 ⇒ 红（灯没接线）', !k6.ok && k6.problems.some((p) => p.includes('没人调')), JSON.stringify(k6));
  const k3 = judgeVadKotlin('private val ASSETS = listOf("models/campplus.onnx")', 'models/vad/silero-vad/silero_vad.onnx');
  check('Kotlin **没点名** ⇒ 红', !k3.ok, JSON.stringify(k3));
  // ⚠ **注释不许开火** —— 文件头往往**写着**那个函数的来龙去脉
  //    ⇒ ⇒ 不剥注释 ⇒ ⇒ 判据对着自己的说明文字开火 ⇒ ⇒ 假红（尺子坏了）。
  const k4 = judgeVadKotlin('// 早先是 asset.substringAfterLast(\"/\")\nprivate val ASSETS = listOf("models/vad/silero-vad/silero_vad.onnx")\nval rel = BuiltinModelPaths.relativeToModelRoot(asset)', 'models/vad/silero-vad/silero_vad.onnx');
  check('摊平只出现在**注释**里 ⇒ **不许**判红', k4.ok, JSON.stringify(k4));
  const k5 = judgeVadKotlin('val rel = BuiltinModelPaths.relativeToModelRoot(asset)\nval other = asset.substringAfterLast(\"/\")\nprivate val ASSETS = listOf("models/vad/silero-vad/silero_vad.onnx")', 'models/vad/silero-vad/silero_vad.onnx');
  check('摊平在**代码**里 ⇒ 红', !k5.ok && k5.problems.some((p) => p.includes('摊平')), JSON.stringify(k5));

  console.log('  判据自检：' + pass + '/' + (pass + failN));
  if (failN) process.exit(1);
}

// --------------------------------------------------------------------------- 演练（真变异）
function runDrill() {
  const src = join(ROOT, 'shadow-mobile', 'android', 'app', 'src', 'main', 'jniLibs', 'arm64-v8a', SO_NAME);
  if (!existsSync(src)) { console.log('  ⚠️ jniLibs 里没有那份 .so ⇒ ⇒ 这一腿**跳过**（不是绿）'); process.exit(2); }
  const work = join(tmpdir(), 'check-apk-vad-drill-' + Date.now() + '.so');
  copyFileSync(src, work);
  const needle = VAD_REQUIRED[0].needle;
  const buf = readFileSync(work);
  const patched = Buffer.from(needle, 'utf8');
  patched.fill(0x78); // 等长打掉（文件大小不变 ⇒ 「除这一串外什么都没动」可证）
  let hit = buf.indexOf(needle);
  let patchedCount = 0;
  while (hit !== -1) {
    patched.copy(buf, hit);
    patchedCount++;
    hit = buf.indexOf(needle, hit + needle.length);
  }
  if (!patchedCount) { console.log('  ⚠️ 真 .so 里找不到判别符 ⇒ ⇒ 这一腿**跳过**（不是绿）'); process.exit(2); }
  writeFileSync(work, buf);
  const before = judgeSoFile(src, '正控（真 .so，原样）');
  const after = judgeSoFile(work, '变异（判别符 `' + needle + '` 的**全部 ' + patchedCount + ' 处**被等长打掉）');
  try { rmSync(work, { force: true }); } catch { /* 留着也无妨 */ }
  const vBefore = judgeVad(before || {});
  const vAfter = judgeVad(after || {});
  const okDrill = vBefore.ok && !vAfter.ok;
  console.log('  真变异：正控 ' + (vBefore.ok ? '绿' : '红') + ' ⇒ ⇒ 变异 ' + (vAfter.ok ? '绿（尺子没牙！）' : '红') +
    ' ⇒ ⇒ 这一格**有牙**：' + (okDrill ? '是' : '否'));
  process.exit(okDrill ? 0 : 1);
}
// ⚠ 自检／演练必须**抢在依赖环境的分支之前** ⇒ ⇒ 否则在 CI 上永远轮不到。
if (process.argv.includes('--self-test')) { runSelfTest(); process.exit(0); }
if (process.argv.includes('--drill')) { runDrill(); }

const line = '═'.repeat(72);
console.log(line);
console.log('APK 产物级**VAD** 闸 —— 大脑运行时**带没带 VAD 那条腿**');
console.log(line);

const weight = manifestWeight();
if (!weight) {
  console.log('❌ 判不了：读不到 scripts/neuron-bundled-models.json 里 feature=vad 的权重 ⇒ ⇒ **绝不是绿**');
  process.exit(2);
}
console.log('  清单里的那份权重：' + weight.id + '（' + weight.file + '）');

const soArg = argValue('--so');
if (soArg) {
  console.log('\n▶ 直接判一份 .so');
  judgeSoFile(resolve(soArg), soArg);
} else {
  const apkArg = argValue('--apk');
  const targets = apkArg
    ? [resolve(apkArg)]
    : (existsSync(APK_DIR) ? readdirSync(APK_DIR).filter((f) => f.endsWith('.apk')).map((f) => join(APK_DIR, f)) : []);
  if (!targets.length) {
    console.log('❌ 判不了：' + APK_DIR + ' 里没有 APK ⇒ ⇒ **绝不是绿**');
    process.exit(2);
  }
  console.log('\n▶ 待判 APK（' + targets.length + ' 份）');
  for (const t of targets) console.log('  · ' + t + '（' + statSync(t).size.toLocaleString() + ' B）');
  for (const t of targets) {
    if (!existsSync(t)) { fail('APK 不在：' + t); continue; }
    console.log('\n▶ ' + t);
    judgeWeightInApk(t, weight);
    judgeLayout(weight);
    judgeSoInApk(t);
  }
  console.log('\n▶ 拷贝那一格（源码面）');
  judgeKotlinLeg(weight);
}

console.log('');
if (red) { console.log('❌ 有 ' + red + ' 条阻断（VAD 那条腿不在包里 ⇒ ⇒ 装上去 VAD 那条腿整个不存在）'); process.exit(1); }
if (undecidable) { console.log('⚠️ 有 ' + undecidable + ' 格**判不了**（不是绿）'); process.exit(2); }
console.log('✅ 通过（' + (warned ? warned + ' 条提示' : '零提示') + '）');
process.exit(0);
