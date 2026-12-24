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
 * - 读**三本清单**（三份真相源，各管一域）：
 *   · `scripts/neuron-bundled-models.json` —— neuron 推理权重；
 *   · `scripts/avatar-bundled-assets.json` —— 数字人资产（VRM 形象本体）；
 *   · `scripts/cuda-runtime-artifacts.json` —— **随包的 CUDA 运行物**
 *     （CUDA 13 一代七件 ＋ 许可原文三件；「CPU 与 CUDA 打进同一个安装包」那一刀）；
 *   （数字人模型**不是**推理权重 ⇒ ⇒ 不塞进第一本）；
 * - 逐个文件：已在位且 sha256 对得上 ⇒ 跳过（幂等）；
 * - 否则下载 ⇒ 校验 sha256 ⇒ **对不上就删掉并以退出码 2 失败**（不装坏字节）；
 * - `kind: "archive-member"` 的条目从 zip 里解出指定成员（自带最小 ZIP 解包器，
 *   不依赖 tar／unzip —— Windows／Linux／macOS 都能跑）；
 * - `kind: "local-file"` 的条目从**本机源**取（不是下载）⇒ ⇒ 用户自有、
 *   不入库、也没有公开下载地址的那一份（2026-12-24 起：产品默认那个新形象）；
 *   源路径 = `--local-root`／`SHADOW_LOCAL_ASSETS_ROOT`／条目自己的 `localRoot`
 *   ＋ 条目的 `localPath`；
 * - `fetch: false` 的条目**跳过**（不进发行包）⇒ ⇒ 「测试替身」留在清单里
 *   备查，但不会把同一路径上的产品默认那份还原掉；
 * - 条目带 `redistribution` 段（`authorized` ＋ `basis`）⇒ ⇒ 按**显式授权**
 *   放行并打印 `[LIC-AUTH]`（权利人＝用户自己、文件里的 meta 是导出器占位
 *   默认值的那一份）⇒ ⇒ 第三方资产**仍走**严格闸（读文件自己写的 meta）。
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
// ⚠️ **两本清单**（两份真相源，各管一域）—— 推理权重那本 ＋ 数字人资产那本。
//    ⇒ ⇒ 拉取器两本都读 ⇒ ⇒ 一条命令把「发行包要带的内置资产」全拉齐。
const MANIFESTS = [
  join(HERE, 'neuron-bundled-models.json'),
  join(HERE, 'avatar-bundled-assets.json'),
  // ⚠ **CUDA 运行物那一本**（2026-12-24）—— 合包形态 ⇒ ⇒ 这一族**必随**，
  //    不是「按需下载」⇒ ⇒ 缺件 ⇒ ⇒ 出包前那一遍必须先拉（不带 --check）。
  join(HERE, 'cuda-runtime-artifacts.json'),
];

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
// ⚠️ **本机源的根** —— 「用户自有、不入库、也没有公开下载地址」的那一份
//    （2026-12-24：产品默认那个新形象 VRM）从这儿取。
//    优先级：--local-root ＞ SHADOW_LOCAL_ASSETS_ROOT ＞ 条目自己的 localRoot。
const localRootIdx = argv.indexOf('--local-root');
const LOCAL_ROOT_OVERRIDE =
  localRootIdx >= 0 ? argv[localRootIdx + 1] : process.env.SHADOW_LOCAL_ASSETS_ROOT || '';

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

/**
 * **VRM 许可判定** —— 随包模型**必须允许再分发**。
 *
 * ⚠️ **为什么这是闸而不是注释**（2026-12-20 实测出来的真缺陷）：
 *   出包链里存在一条**绕过 fetch 的路径**（直接 `pnpm tauri build`）⇒ ⇒ 那一
 *   次随包带走的是**另一份**模型（VRM 1.0／158,181,240 B／sha 79AF10A4…）⇒ ⇒
 *   它的 `meta` 自己写着 **`allowRedistribution: false`** ＋
 *   `avatarPermission: "onlyAuthor"` ＋ `commercialUsage: "personalNonProfit"`
 *   ⇒ ⇒ **把它打进 NSIS 包＝再分发＝违反它自己的许可**。
 *
 * ⚠️ **判定按文件自己写的字段**（不是网页描述、不是文件名）——
 *   与 `mirage-render` 的 `VrmLicense::is_cc0()` 同一把尺：
 *   ① `allowRedistribution` 为真；② `avatarPermission` 是 everyone；
 *   ③ `commercialUsage` 是 allow。三条缺一不可。
 *
 * ⚠️ **VRM 0.x 与 1.0 的字段名不同** ⇒ 两版都读：
 *   1.0 ⇒ `extensions.VRMC_vrm.meta`；0.x ⇒ `extensions.VRM.meta`。
 */
function vrmRedistributionMeta(bytes) {
  const text = bytes.toString('utf8');
  // 找两个可能的 extensions 块（1.0 在前，0.x 在后）。
  const idx1 = text.indexOf('"VRMC_vrm"');
  const idx0 = text.indexOf('"VRM"');
  const from = idx1 >= 0 ? idx1 : idx0;
  if (from < 0) return null;
  // ⚠️ **meta 不在 extensions 块的开头** —— VRM 0.0 那个块里先是
  //    blendShapeMaster（表情表可以很长）⇒ ⇒ 固定窗口会框不到 meta
  //    （第一版就栽在这：读出来全是 undefined）⇒ ⇒ 按 `"meta"` 关键字定位。
  const metaIdx = text.indexOf('"meta"', from);
  if (metaIdx < 0) return null;
  const window = text.slice(metaIdx, metaIdx + 3000);
  const pick = (key) => {
    const m = window.match(new RegExp('"' + key + '"\\s*:\\s*("(?:[^"\\\\]|\\\\.)*"|true|false)'));
    if (!m) return undefined;
    const raw = m[1];
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  };
  return {
    allowRedistribution: pick('allowRedistribution'),
    avatarPermission: pick('avatarPermission') ?? pick('allowedUserName'),
    commercialUsage: pick('commercialUsage') ?? pick('commercialUssageName'),
    licenseUrl: pick('licenseUrl'),
  };
}

/**
 * 这个字节**允许随包再分发**吗？
 *
 * ⚠️ 非 VRM 字节（权重／模型／onnx…）⇒ 一律放行（这条只管 VRM 形象）。
 * ⚠️ **认不出 VRM meta ⇒ 判不允许**（不许「读不出来就当可以」——那是假绿）。
 */
function redistributionAllowed(bytes, id) {
  const meta = vrmRedistributionMeta(bytes);
  if (!meta) {
    return { ok: false, why: '认不出 VRM 的 meta 块（VRMC_vrm/VRM）⇒ ⇒ 不许放行（不许「读不出来就算可以」）' };
  }
  const problems = [];
  if (meta.allowRedistribution !== true) {
    problems.push('allowRedistribution=' + String(meta.allowRedistribution));
  }
  const who = String(meta.avatarPermission ?? '').toLowerCase();
  if (who !== 'everyone') {
    problems.push('avatarPermission=' + String(meta.avatarPermission));
  }
  const commercial = String(meta.commercialUsage ?? '').toLowerCase();
  if (commercial !== 'allow') {
    problems.push('commercialUsage=' + String(meta.commercialUsage));
  }
  if (problems.length) {
    return {
      ok: false,
      why: id + ' 的许可不允许随包再分发（' + problems.join('、') + '；licenseUrl=' + String(meta.licenseUrl) + '）',
    };
  }
  return { ok: true, why: id + ' 的许可允许再分发（avatarPermission=everyone／commercialUsage=allow）' };
}


/**
 * 这一份**允许随包再分发**吗？—— 先看清单里的**显式授权**，再看文件自己写的 meta。
 *
 * ⚠️ **为什么要有显式授权这一档**（2026-12-24）：VRM 文件里的 meta 常是
 *    **导出器未填字段时的占位默认值**（Blender 的 VRM 导出器默认写
 *    allowRedistribution=false／avatarPermission=onlyAuthor）⇒ ⇒ 严格闸会把
 *    **权利人自己**做的那一份也判红 ⇒ ⇒ 而严格闸**不能拆**（第三方资产正是
 *    它要拦的）⇒ ⇒ 于是：**权利人＝用户自己**的那一份，由清单里**显式**记下
 *    「谁、何时、凭什么」⇒ ⇒ 放行时**打印出来**（[LIC-AUTH]），不是静默放行。
 *
 * ⚠️ **没有 basis 就不许放行** —— 「有授权」三个字不构成授权。
 * ⚠️ **第三方资产仍走严格闸** —— 没有 redistribution 段 ⇒ ⇒ 行为与 2026-12-20
 *    那一刀完全一致（读文件自己写的字段）。
 */
function redistributionVerdict(bytes, m) {
  const auth = m && m.redistribution;
  if (auth && auth.authorized === true) {
    const basis = String(auth.basis || '').trim();
    if (!basis) {
      return {
        ok: false,
        why: m.id + ' 的 redistribution 段写了 authorized 但没有 basis ⇒ ⇒ 判不了（不许「有授权就放行」）',
      };
    }
    return {
      ok: true,
      why:
        m.id + ' 的再分发由清单显式授权（' +
        String(auth.authorizedBy || '未具名') +
        '，' +
        String(auth.authorizedAt || '未记日期') +
        '）：' +
        basis,
    };
  }
  return redistributionAllowed(bytes, m.id);
}

async function main() {
  const all = [];
  for (const mf of MANIFESTS) {
    if (!existsSync(mf)) {
      console.error('FAIL —— 读不到 ' + mf);
      process.exitCode = 2;
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(readFileSync(mf, 'utf8'));
    } catch (e) {
      console.error('FAIL —— ' + mf + ' 解析失败：' + e.message);
      process.exitCode = 2;
      return;
    }
    // ⚠️ **两本清单的条目键不一样** —— 推理权重那本叫 models，数字人资产那本叫 assets。
    const entries = Array.isArray(parsed.models)
      ? parsed.models
      : Array.isArray(parsed.assets)
        ? parsed.assets
        : [];
    for (const m of entries) all.push(m);
  }
  if (!all.length) {
    console.error('FAIL —— 清单里一个权重都没有 ⇒ ⇒ 判不了');
    process.exitCode = 2;
    return;
  }
  const models = ONLY.length ? all.filter((m) => ONLY.includes(m.id)) : all;
  if (!models.length) {
    console.error('FAIL —— 点名的权重在清单里一个都没有（' + ONLY.join('、') + '）⇒ ⇒ 判不了');
    process.exitCode = 2;
    return;
  }
  // ⚠️ **fetch:false ＝ 不进发行包**（2026-12-24）——「测试替身」那一条
  //    留在清单里是为了「不许忘掉它」，**不是为了**把它打进包
  //    ⇒ ⇒ 同一条路径上只能有一份被拉 ⇒ ⇒ 否则产品默认那份会被还原。
  const wanted = models.filter((m) => m.fetch !== false);
  const skippedCount = models.length - wanted.length;
  for (const m of models) {
    if (m.fetch === false) {
      console.log('[SKIP] ' + m.id + ' —— fetch:false（不进发行包；supersededBy=' + String(m.supersededBy || '-') + '）');
    }
  }
  if (!wanted.length) {
    console.error('FAIL —— 点名的条目全是 fetch:false ⇒ ⇒ 一个都不该进包');
    process.exitCode = 2;
    return;
  }
  const archives = new Map();
  let failed = 0;
  for (const m of wanted) {
    const target = join(OUT_ROOT, m.file);
    if (existsSync(target)) {
      const got = sha256(readFileSync(target));
      if (got === m.sha256) {
        // ⚠️ **许可那一格（2026-12-20）** —— sha 对得上**不等于**许可允许随包
        //    ⇒ ⇒ 逐个判「这份字节允许再分发吗」。
        const bytes = readFileSync(target);
        if (/\.vrm$/i.test(m.file)) {
          const lic = redistributionVerdict(bytes, m);
          if (!lic.ok) {
            console.error('[FAIL] ' + lic.why);
            failed++;
            continue;
          }
          console.log('[OK]   ' + m.id + ' 已在位（sha256 对得上）＋ ' + lic.why);
        } else {
          console.log('[OK]   ' + m.id + ' 已在位（sha256 对得上）');
        }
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
      // ⚠ **合包形态的提示**（2026-12-24）—— CUDA 那一族是**必随**件：
      //    缺了它 ⇒ ⇒ 这一版装出来**没有 CUDA 腿** ⇒ ⇒ 不是「少个可选件」。
      if (/cuda|ort-cuda/i.test(m.id)) {
        console.error(
          '       ⇒ ⇒ 这一件是**随包的 CUDA 运行物**（合包形态 ⇒ ⇒ 必随）' +
            ' ⇒ ⇒ 先跑一次不带 --check 的拉取（node scripts/fetch-bundled-models.mjs）'
        );
      }
      failed++;
      continue;
    }
    try {
      let bytes;
      if (m.kind === 'archive-member') {
        if (!archives.has(m.url)) archives.set(m.url, await download(m.url));
        bytes = unzip(archives.get(m.url), m.archive_member);
      } else if (m.kind === 'local-file') {
        // ⚠️ **本机源**（不是下载）—— 用户自有、不入库的那一份。
        const root = LOCAL_ROOT_OVERRIDE || m.localRoot || '';
        if (!root) throw new Error('条目没写 localRoot，命令行也没给 --local-root');
        const src = resolve(root, m.localPath || '');
        if (!existsSync(src)) {
          throw new Error('本机源不在：' + src + '（--local-root / SHADOW_LOCAL_ASSETS_ROOT / 条目 localRoot 三处都对一遍）');
        }
        bytes = readFileSync(src);
        console.log('[LOCAL] ' + m.id + ' 取自 ' + src);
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
      // ⚠️ **许可那一格（2026-12-20）** —— 刚下下来的字节同样要判许可
      //    ⇒ ⇒ 清单本身指向一份不许再分发的模型时 ⇒ 这里当场红。
      if (/\.vrm$/i.test(m.file)) {
        const lic = redistributionVerdict(bytes, m);
        if (!lic.ok) {
          console.error('[FAIL] ' + lic.why);
          rmSync(target, { force: true }); // 不许留一份不许分发的字节在盘上
          failed++;
          continue;
        }
        console.log('[LIC]  ' + lic.why);
      }
      console.log('[DONE] ' + m.id + ' → ' + target + '（' + bytes.length + ' B）');
    } catch (e) {
      console.error('[FAIL] ' + m.id + ' —— ' + e.message);
      failed++;
    }
  }
  console.log('');
  if (failed) {
    console.error('FAIL —— ' + failed + '/' + wanted.length + ' 个权重没就位');
    // ⚠️ **不许在这里 `process.exit(2)`** —— 网络失败时 undici 的 socket 可能
    //    正处在「closing」态 ⇒ ⇒ Windows 上 `process.exit()` 会撞 libuv 的
    //    `UV_HANDLE_CLOSING` 断言 ⇒ ⇒ 退出码变成 3221226505（**不是**约定的 2）
    //    ⇒ ⇒ 调用方（release-desktop.mjs／release.yml）只认「退出码 2」这一条
    //    ⇒ ⇒ **失败长得像别的东西** ⇒ ⇒ 改成设 exitCode 并让事件循环自然退出
    //    （socket 自己会收干净）⇒ ⇒ 退出码就是约定的 2。
    process.exitCode = 2;
    return;
  }
  console.log('OK —— ' + wanted.length + ' 个权重就位且 sha256 全部通过（' + OUT_ROOT + '）' + (skippedCount ? '；另跳过 ' + skippedCount + ' 条 fetch:false（不进包）' : ''));
  process.exitCode = 0;
}

main().catch((e) => {
  console.error('FAIL —— ' + (e && e.stack ? e.stack : e));
  process.exitCode = 2;
});
