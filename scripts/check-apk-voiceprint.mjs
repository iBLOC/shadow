#!/usr/bin/env node
/**
 * APK 产物级**声纹**闸 —— 判「装进手机」的那份端脑运行时**带没带声纹那条腿**。
 *
 * ## 为什么要有这一格（2026-11-26 实测）
 *
 * `check-apk-surface.mjs` 是**一致性闸**（入口／JNI 符号／`DT_NEEDED`／
 * 「APK 里那份 ↔ `jniLibs` 那份逐字节相同」）。
 *
 * ⚠️ **它给「没有声纹腿」的旧 APK 放了绿灯** —— 因为那一版 APK 里的 `.so` 与
 * `jniLibs` 那份**逐字节相同**（两份都是旧的）⇒ ⇒ 一致性闸看着绿，而装到手机上
 * **声纹那条腿整个不在** ⇒ ⇒ **「失败长得像成功」的第四副面孔**。
 *
 * ⇒ ⇒ 一致 ≠ 有声纹 ⇒ ⇒ 必须**单独判「声纹在不在」**（与海马体那条同纪律）。
 *
 * ## 它判三格（「零配置」在产物上就是这三段）
 *
 *   1. **权重在包里吗** —— `assets/models/campplus.onnx` 存在 ＋ **sha256 与
 *      `scripts/neuron-bundled-models.json` 钉死的那个逐字一致**（清单是唯一真相源）；
 *   2. **腿在 `.so` 里吗** —— `lib/arm64-v8a/libencephalon.so` 里 `campplus.onnx`
 *      命中 > 0（那是 neuron 的 `BUILTIN_MODEL_FILE` ⇒ ⇒ 那一档编进去了）；
 *   3. **拷贝那一格接上了吗** —— `BuiltinModels.kt` 点名了那份权重（APK 的 assets 在
 *      压缩包里 ⇒ ⇒ neuron 读不到 ⇒ ⇒ **必须有人把它拷到 `filesDir/models`**）。
 *
 * ## 用法
 *
 *   node scripts/check-apk-voiceprint.mjs                 # 判 flutter-apk 目录里每一个 APK
 *   node scripts/check-apk-voiceprint.mjs --apk <path>    # 只判一份
 *   node scripts/check-apk-voiceprint.mjs --so <path>      # 只判一份 `.so`（变异面）
 *   node scripts/check-apk-voiceprint.mjs --self-test     # 判据自检（纯函数）
 *   node scripts/check-apk-voiceprint.mjs --drill         # 真变异：把真 `.so` 里的判别符全部掏掉
 *
 * 退出码：0 = 通过；1 = 有阻断（声纹那条腿不在包里）；2 = **判不了**。
 *
 * ## 依赖
 *
 *   - **无外部依赖**（zip 用 `scripts/lib/zip-entry.mjs` 自己读）。
 */
import { existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, copyFileSync, openSync, readSync, closeSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VOICEPRINT_REQUIRED, VOICEPRINT_DECOY, judgeVoiceprint } from './lib/apk-voiceprint.mjs';
import { readZipEntry, zipHasEntry } from './lib/zip-entry.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const APK_DIR = join(ROOT, 'shadow-mobile', 'build', 'app', 'outputs', 'flutter-apk');
const JNI_LIBS = join(ROOT, 'shadow-mobile', 'android', 'app', 'src', 'main', 'jniLibs');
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

const ALL_NEEDLES = [...VOICEPRINT_REQUIRED.map((r) => r.needle), ...VOICEPRINT_DECOY.map((r) => r.needle)];

/** 清单里那份声纹权重（**唯一真相源**）—— 读不到就「判不了」。 */
function manifestWeight() {
  if (!existsSync(MANIFEST)) return null;
  try {
    const m = JSON.parse(readFileSync(MANIFEST, 'utf8'));
    const w = (m.models || []).find((x) => x.feature === 'speaker-embedding');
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
  const v = judgeVoiceprint(counts);
  const decoy = VOICEPRINT_DECOY.map((d) => `\`${d.needle}\` ${counts[d.needle]}`).join('、');
  if (v.ok) {
    ok(`${label}：声纹那条腿在${sizeBytes ? '（' + sizeBytes.toLocaleString() + ' B）' : ''}｜ 判别符 ${v.present.map((p) => `\`${p}\` ${counts[p]}`).join('、')}`);
  } else {
    fail(`${label}：**声纹那条腿不在**${sizeBytes ? '（' + sizeBytes.toLocaleString() + ' B）' : ''}｜ 缺 ${v.missing.map((m) => `\`${m}\``).join('、')}` +
      ` ⇒ ⇒ 这份 APK 装上去，**声纹整个不存在**（端脑照常起来 ⇒ ⇒ **失败长得像成功**）`);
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
    fail(`APK 里**没有** ${entry} ⇒ ⇒ 「零配置」在产物上不成立（装上去没有权重 ⇒ ⇒ 声纹那条腿会**如实说不可用**，但用户零配置这件事没兑现）`);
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

/** 第 2 格：**腿在 `.so` 里吗** —— 逐 ABI 扫判别符。 */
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
      fail(`ABI ${abi}：APK 里**没有** ${SO_NAME} ⇒ ⇒ 端脑整个不在（装上去就是个壳 ⇒ ⇒ 失败长得像成功）`);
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

/** 第 3 格：**拷贝那一格接上了吗** —— APK 的 assets 在压缩包里 ⇒ ⇒ neuron 读不到。 */
function judgeKotlinLeg(weight) {
  if (!existsSync(KOTLIN)) {
    fail('读不到 BuiltinModels.kt ⇒ ⇒ APK 的 assets 永远到不了 filesDir ⇒ ⇒ 移动端声纹找不到权重');
    return;
  }
  const text = readFileSync(KOTLIN, 'utf8');
  if (!text.includes(weight.file)) {
    fail(`BuiltinModels.kt 里**没有**点名 ${weight.file} ⇒ ⇒ 那份权重不会被拷出去 ⇒ ⇒ 「零配置」断在最后一米`);
    return;
  }
  ok(`BuiltinModels.kt 点名了 ${weight.file}（assets → filesDir/models 的拷贝那一格接上了）`);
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
  const v1 = judgeVoiceprint({ 'campplus.onnx': 3 });
  check('判别符在 ⇒ 绿', v1.ok && v1.missing.length === 0, JSON.stringify(v1));
  const v2 = judgeVoiceprint({ 'speaker-embedding': 15 });
  check('**只有那个假判据**（旧包的样子）⇒ 红（不能被 `speaker-embedding` 骗过）', !v2.ok && v2.missing.length === 1, JSON.stringify(v2));
  const v3 = judgeVoiceprint({});
  check('**一个都没有** ⇒ 红', !v3.ok && v3.missing.length === 1, JSON.stringify(v3));
  check('假判据清单**非空**且逐条带 why（要让读的人看见它为什么不能用）',
    VOICEPRINT_DECOY.length > 0 && VOICEPRINT_DECOY.every((d) => d.why && d.why.length > 10));
  check('必含清单**逐条带 why**', VOICEPRINT_REQUIRED.every((r) => r.why && r.why.length > 5));
  console.log('  判据自检：' + pass + '/' + (pass + failN));
  if (failN) process.exit(1);
}

// --------------------------------------------------------------------------- 演练（真变异）
function runDrill() {
  const src = join(JNI_LIBS, 'arm64-v8a', SO_NAME);
  if (!existsSync(src)) { console.log('  ⚠️ jniLibs 里没有那份 .so ⇒ ⇒ 这一腿**跳过**（不是绿）'); process.exit(2); }
  const work = join(tmpdir(), 'check-apk-voiceprint-drill-' + Date.now() + '.so');
  copyFileSync(src, work);
  const needle = VOICEPRINT_REQUIRED[0].needle;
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
  const vBefore = judgeVoiceprint(before || {});
  const vAfter = judgeVoiceprint(after || {});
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
console.log('APK 产物级**声纹**闸 —— 端脑运行时**带没带声纹那条腿**');
console.log(line);

const weight = manifestWeight();
if (!weight) {
  console.log('❌ 判不了：读不到 scripts/neuron-bundled-models.json 里 feature=speaker-embedding 的权重 ⇒ ⇒ **绝不是绿**');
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
    judgeSoInApk(t);
  }
  console.log('\n▶ 拷贝那一格（源码面）');
  judgeKotlinLeg(weight);
}

console.log('');
if (red) { console.log('❌ 有 ' + red + ' 条阻断（声纹那条腿不在包里 ⇒ ⇒ 装上去声纹整个不存在）'); process.exit(1); }
if (undecidable) { console.log('⚠️ 有 ' + undecidable + ' 格**判不了**（不是绿）'); process.exit(2); }
console.log('✅ 通过（' + (warned ? warned + ' 条提示' : '零提示') + '）');
process.exit(0);
