#!/usr/bin/env node
/**
 * 内置权重的发行前拉取器 —— 「用户零配置」的兑现那一半。
 *
 * # 这条不变量是什么
 *
 * 「人脸模型内置在产品里」这句话，**只有在发行包里真带着那几个字节**时才成立。
 * 权重是 4.4 MB 的二进制 ⇒ ⇒ 不入库 ⇒ ⇒ 发行构建前必须先跑这个脚本，
 * 把字节拉下来**并按 sha256 校验**（拉错了 = 不是那个模型 = 脸认错人）。
 *
 * # 契约
 *
 * - 读 `scripts/neuron-bundled-models.json`（唯一真相）；
 * - 逐个文件：已在位且 sha256 对得上 ⇒ 跳过（幂等）；
 * - 否则下载 ⇒ 校验 sha256 ⇒ **对不上就删掉并以退出码 2 失败**（不装坏字节）；
 * - `kind: "archive-member"` 的条目从 zip 里解出指定成员（自带最小 ZIP 解包器，
 *   不依赖 tar／unzip —— Windows／Linux／macOS 都能跑）；
 * - `kind: "local-file"` 的条目**不下载** —— 它是**产品自己的那份**
 *   （例：唤醒词表），在仓里是**入库的** ⇒ ⇒ 从仓里读出来、按 sha256 校验、
 *   再落到打包位 ⇒ ⇒ 「改了唤醒词 ⇒ ⇒ 得改清单」的纪律由本脚本兜住；
 * - **家族清单（weights.json）** —— 带 `family_dir` 的条目会被归成一族 ⇒ ⇒
 *   每个家族目录里写一份机器可读的清单（每个文件的字节数 ＋ sha256）⇒ ⇒
 *   安装面（Kotlin）靠它判「拷完了没有」（APK 的 assets 是压缩条目，
 *   `openFd` 拿不到长度 ⇒ ⇒ 没有它就判不了）。
 * - 落地目录默认 `shadow-desktop/src-tauri/resources/`（Tauri 的 bundle.resources 从这儿取）。
 *
 * # 退出码
 *
 *   0 = 全部就位且校验通过；
 *   2 = 拉取／校验失败（或 `--check` 发现缺件）⇒ ⇒ **判不了不是绿**。
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const MANIFEST = join(HERE, 'neuron-bundled-models.json');

const argv = process.argv.slice(2);
const CHECK_ONLY = argv.includes('--check');
// ⚠️ **点名拉取**（--only id1,id2）—— APK 只带声纹那一份（28 MB），
// 而桌面端带三条人脸权重 ⇒ ⇒ 两边共用一张清单，但**各拉各的**。
// ⇒ ⇒ 点名的权重在清单里一个都没有 ⇒ ⇒ **判不了** ⇒ ⇒ 退出码 2（不是绿）。
const onlyIdx = argv.indexOf('--only');
const ONLY = onlyIdx >= 0
  ? String(argv[onlyIdx + 1] || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  : [];
const outIdx = argv.indexOf('--out');
const OUT_ROOT = resolve(outIdx >= 0 ? argv[outIdx + 1] : join(ROOT, 'shadow-desktop', 'src-tauri', 'resources'));

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex').toUpperCase();
}

/** 最小 ZIP 解包器：读 EOCD → 中央目录 → 按成员名解出（store / deflate）。 */
function unzip(buf, want) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0 && i >= buf.length - 22 - 65535; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('not a zip (no end-of-central-directory)');
  const count = buf.readUInt16LE(eocd + 10);
  let off = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(off) !== 0x02014b50) throw new Error('bad central directory');
    const method = buf.readUInt16LE(off + 10);
    const csize = buf.readUInt32LE(off + 20);
    const usize = buf.readUInt32LE(off + 24);
    const nameLen = buf.readUInt16LE(off + 28);
    const extraLen = buf.readUInt16LE(off + 30);
    const commentLen = buf.readUInt16LE(off + 32);
    const lho = buf.readUInt32LE(off + 42);
    const name = buf.toString('utf8', off + 46, off + 46 + nameLen);
    if (name === want) {
      if (buf.readUInt32LE(lho) !== 0x04034b50) throw new Error('bad local header');
      const lNameLen = buf.readUInt16LE(lho + 26);
      const lExtraLen = buf.readUInt16LE(lho + 28);
      const start = lho + 30 + lNameLen + lExtraLen;
      const raw = buf.subarray(start, start + csize);
      const out = method === 0 ? Buffer.from(raw) : method === 8 ? inflateRawSync(raw) : null;
      if (!out) throw new Error('unsupported zip compression method ' + method);
      if (out.length !== usize) throw new Error('zip size mismatch: ' + out.length + ' != ' + usize);
      return out;
    }
    off += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error('member not found in zip: ' + want);
}

async function download(url) {
  const res = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': 'iBLOC-shadow-build/1.0' } });
  if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + url);
  return Buffer.from(await res.arrayBuffer());
}

async function main() {
  if (!existsSync(MANIFEST)) {
    console.error('FAIL —— 读不到 ' + MANIFEST);
    process.exit(2);
  }
  const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'));
  const all = manifest.models || [];
  if (!all.length) {
    console.error('FAIL —— 清单里一个权重都没有 ⇒ ⇒ 判不了');
    process.exit(2);
  }
  const models = ONLY.length ? all.filter((m) => ONLY.includes(m.id)) : all;
  if (!models.length) {
    console.error('FAIL —— 点名的权重在清单里一个都没有（' + ONLY.join('、') + '）⇒ ⇒ 判不了');
    process.exit(2);
  }
  const archives = new Map();
  let failed = 0;
  let failedMeta = 0;
  for (const m of models) {
    const target = join(OUT_ROOT, m.file);
    if (existsSync(target)) {
      const got = sha256(readFileSync(target));
      if (got === m.sha256) {
        console.log('[OK]   ' + m.id + ' 已在位（sha256 对得上）');
        continue;
      }
      if (CHECK_ONLY) {
        console.error('[FAIL] ' + m.id + ' 字节不对（sha ' + got + ' != ' + m.sha256 + '）');
        failed++;
        continue;
      }
      console.log('[WARN] ' + m.id + ' 已有字节 sha256 不对 ⇒ ⇒ 重拉');
      rmSync(target, { force: true });
    } else if (CHECK_ONLY) {
      console.error('[FAIL] ' + m.id + ' 不在位（' + target + '）');
      failed++;
      continue;
    }
    try {
      let bytes;
      if (m.kind === 'archive-member') {
        if (!archives.has(m.url)) archives.set(m.url, await download(m.url));
        bytes = unzip(archives.get(m.url), m.archive_member);
      } else if (m.kind === 'local-file') {
        // ⚠️ **产品自己的那份**（唤醒词表）—— **不下载** ⇒ ⇒ 从仓里读出来。
        //
        // ⚠️ **为什么它也进这张清单** —— 出厂包里**必须**有它（KWS 引擎建
        //    起来**必需**它）⇒ ⇒ 而它在仓里是**入库的**（产品资产）⇒ ⇒
        //    清单负责**钉住它的字节**（改了唤醒词 ⇒ ⇒ 得改清单 ⇒ ⇒ 闸会红）。
        const src = resolve(ROOT, m.source || String(m.url).replace(/^repo:/, ''));
        if (!existsSync(src)) throw new Error('local file not found in the repo: ' + src);
        bytes = readFileSync(src);
      } else {
        bytes = await download(m.url);
      }
      const got = sha256(bytes);
      if (got !== m.sha256) {
        console.error('[FAIL] ' + m.id + ' sha256 不对：拿到 ' + got + '，要 ' + m.sha256 + ' ⇒ ⇒ **不装坏字节**');
        failed++;
        continue;
      }
      if (bytes.length !== m.bytes) {
        console.error('[FAIL] ' + m.id + ' 字节数不对：' + bytes.length + ' != ' + m.bytes);
        failed++;
        continue;
      }
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, bytes);
      console.log('[DONE] ' + m.id + ' → ' + target + '（' + bytes.length + ' B）');
    } catch (e) {
      console.error('[FAIL] ' + m.id + ' —— ' + e.message);
      failed++;
    }
  }

  // ---- 家族清单（weights.json）—— 安装面靠它判「在位了没有」 ----
  //
  // ⚠️ **为什么要有它** —— APK 的 assets 是**压缩条目** ⇒ ⇒ `openFd` 拿不到
  //    长度 ⇒ ⇒ 安装面**判不了**「拷完了没有」⇒ ⇒ 每次启动都重拷 5 MB。
  //    这份机器可读的清单给出**每个文件的字节数** ⇒ ⇒ 安装面按长度判在位。
  //
  // ⚠️ **它自己不入库**（构建产物）⇒ ⇒ 父仓 .gitignore 里有它。
  // ⚠️⚠️ **家族清单描述的是「整族」，不是「这次点名的几条」** ——
  //    真机实测踩到：`--only kws-keywords` 时 ⇒ ⇒ 清单里只有 1 个文件
  //    ⇒ ⇒ 而盘上的 weights.json 列着 5 个 ⇒ ⇒ **假红**（红的**原因**
  //    不对 ⇒ ⇒ 那是尺子自己的错）⇒ ⇒ ⇒ ⇒ 家族清单按**整张清单**算，
  //    但**只处理被点名的那几个族**（没被点名的族不碰 ⇒ ⇒ 不给桌面端
  //    凭空写一份没有族文件的 weights.json）。
  const selectedFamilies = new Set(
    models.filter((m) => m.family_dir).map((m) => m.family_dir),
  );
  const families = new Map();
  for (const m of all) {
    if (!m.family_dir) continue;
    if (!selectedFamilies.has(m.family_dir)) continue;
    if (!families.has(m.family_dir)) {
      families.set(m.family_dir, {
        family: m.family,
        model_id: m.family_dir.split('/').pop(),
        files: [],
      });
    }
    families.get(m.family_dir).files.push({
      name: m.file.split('/').pop(),
      bytes: m.bytes,
      sha256: m.sha256,
    });
  }
  for (const [dir, info] of families) {
    const target = join(OUT_ROOT, dir, 'weights.json');
    info.files.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    const body = JSON.stringify(info, null, 2) + '\n';
    if (CHECK_ONLY) {
      if (!existsSync(target)) {
        console.error('[FAIL] 家族清单 ' + dir + '/weights.json 不在位');
        failedMeta++;
        continue;
      }
      let got = null;
      try {
        got = JSON.parse(readFileSync(target, 'utf8'));
      } catch (e) {
        console.error('[FAIL] 家族清单 ' + dir + '/weights.json 读不出来：' + e.message);
        failedMeta++;
        continue;
      }
      const names = (got.files || []).map((f) => f.name).join(',');
      const want = info.files.map((f) => f.name).join(',');
      if (names !== want) {
        console.error(
          '[FAIL] 家族清单 ' + dir + '/weights.json 列的文件不对（' + names + ' != ' + want + '）',
        );
        failedMeta++;
      } else {
        console.log('[OK]   ' + dir + '/weights.json 列的 ' + info.files.length + ' 个文件对得上');
      }
      continue;
    }
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, body);
    console.log('[DONE] ' + dir + '/weights.json（' + info.files.length + ' 个文件）');
  }

  // ---- 语言这一格：**产品词表的 token 必须属于这一族** ----
  //
  // ⚠️ **为什么要有它** —— 一族的 tokens.txt 就是那一族的**语言字典**
  //    （声母＋韵母）⇒ ⇒ **一张词表配错族 ⇒ ⇒ 那些 token 编不出来**
  //    ⇒ ⇒ 引擎建不起来（实测：回空指针 ⇒ ⇒ 进程崩）⇒ ⇒ 而「词表配错了族」
  //    在清单上**看不出来**（两边的 sha256 都对）⇒ ⇒ ⇒ 只能在**拿到那两
  //    份字节的那一刻**逐 token 对一遍 ⇒ ⇒ 发行构建当场红。
  for (const [dir] of families) {
    // ⚠️ **从**整张清单**里找**（不是从点名的那几条）⇒ ⇒ 点名拉取时
    //    tokens.txt 可能没被选中 ⇒ ⇒ 但这一格**永远要有读数**。
    const famEntries = all.filter((m) => m.family_dir === dir);
    const kwEntry = famEntries.find((m) => /(^|\/)keywords\.txt$/.test(m.file));
    const tokEntry = famEntries.find((m) => /(^|\/)tokens\.txt$/.test(m.file));
    if (!kwEntry) continue;
    const kwPath = join(OUT_ROOT, kwEntry.file);
    if (!existsSync(kwPath)) {
      console.log('[SKIP] ' + dir + ' 的产品词表没被点名拉取 ⇒ ⇒ 这一格跳过');
      continue;
    }
    if (!tokEntry) {
      console.error(
        '[FAIL] 家族 ' + dir + ' 清单里**没有** tokens.txt ⇒ ⇒ 「词表配的是不是这一族的语言」判不了',
      );
      failedMeta++;
      continue;
    }
    const tokPath = join(OUT_ROOT, tokEntry.file);
    if (!existsSync(tokPath)) {
      // ⚠️ **当场补拉**（它只有 1.6 KB）⇒ ⇒ 这一格不许因为「没点名」而跳过。
      try {
        const bytes = await download(tokEntry.url);
        if (sha256(bytes) !== tokEntry.sha256) throw new Error('sha256 不对');
        mkdirSync(dirname(tokPath), { recursive: true });
        writeFileSync(tokPath, bytes);
        console.log('[DONE] ' + tokEntry.id + '（为词表核验补拉）');
      } catch (e) {
        console.error('[FAIL] 家族 ' + dir + ' 的 tokens.txt 拉不下来（' + e.message + '）⇒ ⇒ 判不了');
        failedMeta++;
        continue;
      }
    }
    const tokenSet = new Set();
    for (const line of readFileSync(tokPath, 'utf8').split('\n')) {
      const t = line.trim().split(/\s+/)[0];
      if (t) tokenSet.add(t);
    }
    const problems = [];
    for (const raw of readFileSync(kwPath, 'utf8').split('\n')) {
      const line = raw.trim();
      if (!line) continue;
      const pinyin = line.includes('@') ? line.slice(0, line.indexOf('@')) : line;
      for (const tok of pinyin.split(/\s+/).filter(Boolean)) {
        if (!tokenSet.has(tok)) problems.push(line + ' → token「' + tok + '」');
      }
    }
    if (problems.length) {
      console.error(
        '[FAIL] 产品词表配错了族：' + dir + ' ⇒ ⇒ ' + problems.join('；') +
          ' ⇒ ⇒ 引擎编不出来 ⇒ ⇒ **发行构建必须在这里失败**',
      );
      failedMeta++;
    } else {
      console.log('[OK]   ' + dir + ' 的产品词表逐 token 都在这一族的 tokens.txt 里');
    }
  }

  console.log('');
  if (failed || failedMeta) {
    console.error(
      'FAIL —— 权重 ' + failed + '/' + models.length + ' 个没就位；家族清单 ' + failedMeta + ' 项没就位',
    );
    process.exit(2);
  }
  console.log('OK —— ' + models.length + ' 个权重就位且 sha256 全部通过（' + OUT_ROOT + '）');
}

main().catch((e) => {
  console.error('FAIL —— ' + (e && e.stack ? e.stack : e));
  process.exit(2);
});
