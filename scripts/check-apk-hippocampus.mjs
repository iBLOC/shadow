#!/usr/bin/env node
/**
 * APK 产物级第三道闸 —— 判「**装进手机**的那份端脑运行时**带没带海马体**」。
 *
 * ## 为什么要有这一格（2026-11-17 实测，2026-11-22 补齐）
 *
 * `check-apk-surface.mjs` 是**一致性闸**（入口是不是正牌 App／JNI 符号齐不齐／
 * `DT_NEEDED` 齐不齐／「APK 里那份 ↔ `jniLibs` 那份逐字节相同」）。
 *
 * ⚠️ **它当年给那个「**没有海马体**」的旧 APK 放了绿灯** —— 因为那一版 APK 里的
 * `.so` 与 `jniLibs` 那份**逐字节相同**（两份都是旧的）⇒ ⇒ 一致性闸看着绿，
 * 而装到手机上**海马体整个不在** ⇒ ⇒ **「失败长得像成功」的第三副面孔**。
 *
 * ⇒ ⇒ **一致 ≠ 有海马体** ⇒ ⇒ 必须**单独判「海马体在不在」**。
 *
 * ## ⚠️⚠️ 判别符不是「路由路径」
 *
 * 直觉上该扫 `/hippocampus` ⇒ ⇒ **错的**：旧 `.so`（无海马体）里它命中 **15** 处
 * （那是**门型表里的字面量**，`door_policy.txt` 被 `include_str!` 进二进制）
 * ⇒ ⇒ 新 `.so` 命中 22 处 ⇒ ⇒ **两边都有 ⇒ ⇒ 它不是判别项**。
 *
 * ⇒ ⇒ 真判别符是海马体自己那几个 crate 的符号（旧 = **0**，新 = 5/40/26/23/104）：
 * `hippocampus_server` ／ `hippocampus-storage` ／ `lance-core`。
 * ⇒ ⇒ 本闸**把那个假判据也一并扫出来并标注「不能当判据」** ⇒ ⇒ 免得下一个人
 * 再拿它下结论（**负控钉死在闸里，而不是钉在人的记忆里**）。
 *
 * ## ⚠️ 计数**不是**判据（2026-11-22 实测）
 *
 * 同一份源码，**strip 口径不同 ⇒ 计数不同**：`jniLibs` 那份（`llvm-strip --strip-all`）
 * `hippocampus_server` = **5**，而 APK 里那份（AGP 自己 strip）= **6** ⇒ ⇒
 * ⇒ 判据只看「**有没有**」（`> 0`），**不看「几个」** ⇒ ⇒ 否则换个 strip 工具就假红。
 *
 * ## 用法
 *
 *   node scripts/check-apk-hippocampus.mjs                 # 判 flutter-apk 目录里**每一个** APK
 *   node scripts/check-apk-hippocampus.mjs --apk <path>    # 只判一份
 *   node scripts/check-apk-hippocampus.mjs --so <path>      # 直接判一份 `.so`（变异面）
 *   node scripts/check-apk-hippocampus.mjs --self-test     # 判据自检（纯函数）
 *   node scripts/check-apk-hippocampus.mjs --drill         # 真变异：把真 `.so` 里的判别符**全部**掏掉
 *
 * 退出码：0 = 通过；1 = 有阻断（海马体不在包里）；2 = **判不了**（读不了 APK／包里没有那份 `.so`）。
 *
 * ## 依赖
 *
 *   - **无外部依赖**（zip 用 `scripts/lib/zip-entry.mjs` 自己读 ⇒ ⇒ Ubuntu 的 GNU tar
 *     读不了 zip 这件事，不会让这道闸在 CI 上炸）。
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, copyFileSync, openSync, readSync, closeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HIPPO_REQUIRED, HIPPO_DECOY, judgeHippocampus } from './lib/apk-hippocampus.mjs';
import { readZipEntry, zipHasEntry } from './lib/zip-entry.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const APK_DIR = join(ROOT, 'shadow-mobile', 'build', 'app', 'outputs', 'flutter-apk');
const JNI_LIBS = join(ROOT, 'shadow-mobile', 'android', 'app', 'src', 'main', 'jniLibs');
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

const ALL_NEEDLES = [...HIPPO_REQUIRED.map((r) => r.needle), ...HIPPO_DECOY.map((r) => r.needle)];

/** 扫一段 buffer 里若干 ASCII 串的命中次数。 */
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

/** 判一组计数 ⇒ ⇒ 打印 绿/红（**计数只当「有没有」用，不当「几个」用**）。 */
function judgeCounts(counts, label, sizeBytes) {
  const v = judgeHippocampus(counts);
  const decoy = HIPPO_DECOY.map((d) => `\`${d.needle}\` ${counts[d.needle]}`).join('、');
  if (v.ok) {
    ok(`${label}：海马体在${sizeBytes ? '（' + sizeBytes.toLocaleString() + ' B）' : ''}｜ 判别符 ${v.present.map((p) => `\`${p}\` ${counts[p]}`).join('、')}`);
  } else {
    fail(`${label}：**海马体不在**${sizeBytes ? '（' + sizeBytes.toLocaleString() + ' B）' : ''}｜ 缺 ${v.missing.map((m) => `\`${m}\``).join('、')}` +
      ` ⇒ ⇒ 这份 APK 装上去，记忆面**整个不存在**（端脑照常起来 ⇒ ⇒ **失败长得像成功**）`);
  }
  console.log(`    ⓘ 假判据（**不能当判据**）：${decoy}`);
  return v;
}

/** 判 APK 里那份 `.so`。 */
function judgeApk(apkPath) {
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
  const good = { 'hippocampus_server': 5, 'hippocampus-storage': 26, 'lance-core': 23 };
  const v1 = judgeHippocampus(good);
  check('三个判别符都在 ⇒ 绿', v1.ok && v1.missing.length === 0, JSON.stringify(v1));
  const v2 = judgeHippocampus({ '/hippocampus': 15 });
  check('**只有那个假判据**（旧包的样子）⇒ 红（不能被 `/hippocampus` 骗过）', !v2.ok && v2.missing.length === 3, JSON.stringify(v2));
  const v3 = judgeHippocampus({ 'hippocampus_server': 5 });
  check('**只中一个** ⇒ 红（且点名缺哪两个）', !v3.ok && v3.missing.join(',') === 'hippocampus-storage,lance-core', JSON.stringify(v3));
  const v4 = judgeHippocampus({});
  check('**一个都没有** ⇒ 红（三个全缺）', !v4.ok && v4.missing.length === 3, JSON.stringify(v4));
  check('假判据清单**非空**且逐条带 why（要让读的人看见它为什么不能用）',
    HIPPO_DECOY.length > 0 && HIPPO_DECOY.every((d) => d.why && d.why.length > 10));
  check('必含清单**逐条带 why**', HIPPO_REQUIRED.every((r) => r.why && r.why.length > 5));
  console.log('  判据自检：' + pass + '/' + (pass + failN));
  if (failN) process.exit(1);
}

// --------------------------------------------------------------------------- 演练（真变异）
function runDrill() {
  const src = join(JNI_LIBS, 'arm64-v8a', SO_NAME);
  if (!existsSync(src)) { console.log('  ⚠️ jniLibs 里没有那份 .so ⇒ ⇒ 这一腿**跳过**（不是绿）'); process.exit(2); }
  const work = join(tmpdir(), 'check-apk-hippocampus-drill-' + Date.now() + '.so');
  copyFileSync(src, work);
  const needle = HIPPO_REQUIRED[0].needle;
  const buf = readFileSync(work);
  // ⚠️ **方向别写反**：`target.copy(src, at)` 才是「把填好的串写回 buf 的 at 处」
  //   ⇒ ⇒ 写成 `buf.copy(patched, at)` 时 targetStart 越界 ⇒ ⇒ **copy 静默不发生**
  //   ⇒ ⇒ 文件原封不动 ⇒ ⇒ 变异腿读数是「没变」⇒ ⇒ 尺子看起来没牙 —— **假的**。
  // ⚠️⚠️ **必须掏掉「全部」出现** —— 那一串在真 `.so` 里出现 **6** 次（.dynstr／.strtab／
  //   .rodata／panic 文案…）⇒ ⇒ 只掏掉**一处** ⇒ ⇒ 还剩 5 处 ⇒ ⇒ 闸**照样绿**
  //   ⇒ ⇒ 那**不是尺子没牙，是变异没掏干净** ⇒ ⇒ 「海马体不在」＝ 这一串**一处都不剩**。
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
  const vBefore = judgeHippocampus(before || {});
  const vAfter = judgeHippocampus(after || {});
  const okDrill = vBefore.ok && !vAfter.ok;
  console.log('  真变异：正控 ' + (vBefore.ok ? '绿' : '红') + ' ⇒ ⇒ 变异 ' + (vAfter.ok ? '绿（尺子没牙！）' : '红') +
    ' ⇒ ⇒ 这一格**有牙**：' + (okDrill ? '是' : '否'));
  process.exit(okDrill ? 0 : 1);
}

// ⚠️ 自检／演练必须**抢在依赖环境的分支之前** ⇒ ⇒ 否则在 CI 上永远轮不到。
if (process.argv.includes('--self-test')) { runSelfTest(); process.exit(0); }
if (process.argv.includes('--drill')) { runDrill(); }

const line = '═'.repeat(72);
console.log(line);
console.log('APK 产物级第三道闸 —— 端脑运行时**带没带海马体**');
console.log(line);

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
    judgeApk(t);
  }
}

console.log('');
if (red) { console.log('❌ 有 ' + red + ' 条阻断（海马体不在包里 ⇒ ⇒ 装上去记忆面整个不存在）'); process.exit(1); }
if (undecidable) { console.log('⚠️ 有 ' + undecidable + ' 格**判不了**（不是绿）'); process.exit(2); }
console.log('✅ 通过（' + (warned ? warned + ' 条提示' : '零提示') + '）');
process.exit(0);
