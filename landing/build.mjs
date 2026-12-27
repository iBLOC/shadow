#!/usr/bin/env node
/**
 * 落地页构建脚本 —— 把 landing/ 变成一个**可直接发布的静态目录**
 * ============================================================================
 *
 * ## 它做什么
 *
 *   landing/            （页面源码：index.html ＋ styles.css ＋ main.js）
 *        │
 *        ├── landing/assets.manifest.json   （资产映射：唯一真相源是 brand/）
 *        │
 *        ▼
 *   landing/dist/       （可发布产物：静态站 ＋ assets/ 里的品牌图）
 *
 * ⇒ ⇒ **产物里没有二进制副本进 git** ⇒ ⇒ 品牌图永远从 brand/ 取 ⇒ ⇒ 改原画不会漏改落地页。
 *
 * ## 为什么资产要在构建时复制
 *
 * ❶ `brand/` 是品牌资产的**唯一真相源**（几何在 brand/geom.mjs，产物由 brand/gen-*.mjs 生成，
 *    另有 `node brand/gen-avatar.mjs --check` 钉着漂移）⇒ ⇒ 落地页**不自建第二份**。
 * ❷ 若把 jpg/png 直接复制进 landing/assets/ 并入库 ⇒ ⇒ 那份副本**不在任何一道漂移闸的射程里**
 *    ⇒ ⇒ 改了原画、忘了改副本 ⇒ ⇒ 落地页会一直显示旧脸 ⇒ ⇒ **失败长得像成功**。
 * ❸ 因此：资产**只在构建时复制**，且复制前**逐个核对 sha256**（清单里钉死的值）。
 *
 * ## 用法
 *
 *   node landing/build.mjs           # 构建 landing/dist/
 *   node landing/build.mjs --check   # 只校验（产物是否与源码一致、资产摘要是否对得上）
 *
 * ## 退出码
 *
 *   0 绿 ｜ 1 红（构建失败／摘要对不上）｜ 2 判不了（源没读全 ⇒ ≠ 没问题）
 */

import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');
const SRC = HERE;
const DIST = join(SRC, 'dist');
const MANIFEST = join(SRC, 'assets.manifest.json');

/**
 * 页面源码（构建时逐个复制进产物）。
 * ⚠️ **公开读数页 ＋ 它的数据文件**也在里面 ⇒ ⇒ 那一页（/readings.html）与数据（/readings-data.json）
 *    跟落地页同一个发布链 ⇒ ⇒ 匿名可开、可分享 ⇒ ⇒ 不需要账号、不需要登录。
 * ⚠️ 那两份是**生成物**（由 scripts/gen-public-readings.mjs 从仓内真源逐字生成）⇒ ⇒ 漂移由
 *    scripts/check-benchmark-public-readings.mjs（Q8 族）与本脚本的 --check 一起钉住。
 */
const PAGE_FILES = ['index.html', 'readings.html', 'readings-data.json', 'styles.css', 'main.js'];

/** 产物 index.html 里引用的资产名 ⇒ ⇒ 清单的 out 字段必须全覆盖（漏一个 ⇒ ⇒ 产物里少一张图）。 */
const REFERENCED_ASSETS = ['assets/shadow-hero.jpg', 'assets/shadow-avatar-square.png', 'assets/shadow-logo.svg'];

const NL = String.fromCharCode(10);

function sha256Of(absPath) {
  return createHash('sha256').update(readFileSync(absPath)).digest('hex');
}

/** 读清单。读不到 ⇒ ⇒ 判不了（退出码 2），不是「没问题」。 */
function readManifest() {
  if (!existsSync(MANIFEST)) {
    console.error('❌ 判不了：读不到 ' + MANIFEST + ' ⇒ ⇒ 资产映射没读全 ≠ 没问题');
    return null;
  }
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(MANIFEST, 'utf8'));
  } catch (e) {
    console.error('❌ 判不了：资产清单解析失败 ⇒ ⇒ ' + e.message);
    return null;
  }
  if (!parsed || !Array.isArray(parsed.assets) || !parsed.assets.length) {
    console.error('❌ 判不了：资产清单里没有 assets 清单');
    return null;
  }
  return parsed;
}

/**
 * 逐个核对资产：源在不在、摘要对不对得上、体积对不对得上。
 * @returns {{ok:boolean, rows:object[]}}
 */
export function checkAssets(manifest) {
  const rows = [];
  let ok = true;
  for (const a of manifest.assets) {
    const abs = join(REPO, a.source);
    const row = { key: a.key, source: a.source, out: a.out, present: false, shaOk: null, bytesOk: null, bytes: null };
    if (!existsSync(abs)) {
      row.why = '源文件不在：' + a.source;
      ok = false;
      rows.push(row);
      continue;
    }
    row.present = true;
    row.bytes = statSync(abs).size;
    if (a.pinnedSha256) {
      row.shaOk = sha256Of(abs) === a.pinnedSha256;
      if (!row.shaOk) {
        row.why = 'sha256 与清单钉死的值对不上 ⇒ ⇒ brand/ 那边漂了（或者清单过期了）';
        ok = false;
      }
    }
    if (a.pinnedBytes != null) {
      row.bytesOk = row.bytes === a.pinnedBytes;
      if (!row.bytesOk) {
        row.why = '体积与清单钉死的值对不上（' + row.bytes + ' ≠ ' + a.pinnedBytes + '）';
        ok = false;
      }
    }
    rows.push(row);
  }
  return { ok, rows };
}

/** 页面源码引用的资产名 ⇒ ⇒ 清单必须都覆盖。 */
export function checkReferences(manifest) {
  const covered = new Set(manifest.assets.map((a) => 'assets/' + a.out));
  const missing = REFERENCED_ASSETS.filter((r) => !covered.has(r));
  const unused = [...covered].filter((c) => !REFERENCED_ASSETS.includes(c));
  return { ok: missing.length === 0, missing, unused };
}

/** 产物是否与源码一致（--check 用）。 */
function checkDist(manifest) {
  const problems = [];
  for (const f of PAGE_FILES) {
    const dist = join(DIST, f);
    if (!existsSync(dist)) {
      problems.push('产物里缺 ' + f + ' ⇒ ⇒ 跑一次 node landing/build.mjs');
      continue;
    }
    if (!readFileSync(join(SRC, f)).equals(readFileSync(dist))) problems.push(f + ' 与产物不一致 ⇒ ⇒ 产物过期');
  }
  for (const a of manifest.assets) {
    const dist = join(DIST, 'assets', a.out);
    if (!existsSync(dist)) {
      problems.push('产物里缺 assets/' + a.out);
      continue;
    }
    if (a.pinnedSha256 && sha256Of(dist) !== a.pinnedSha256) {
      problems.push('产物里 assets/' + a.out + ' 的摘要与清单对不上');
    }
  }
  return { ok: problems.length === 0, problems };
}

function build(manifest) {
  rmSync(DIST, { recursive: true, force: true });
  mkdirSync(join(DIST, 'assets'), { recursive: true });

  for (const f of PAGE_FILES) {
    const abs = join(SRC, f);
    if (!existsSync(abs)) {
      console.error('❌ 判不了：页面源码缺 ' + f);
      return 2;
    }
    copyFileSync(abs, join(DIST, f));
  }

  for (const a of manifest.assets) {
    const abs = join(REPO, a.source);
    if (!existsSync(abs)) {
      console.error('❌ 判不了：资产源不在 ' + a.source);
      return 2;
    }
    copyFileSync(abs, join(DIST, 'assets', a.out));
  }

  const rels = PAGE_FILES.concat(manifest.assets.map((a) => 'assets/' + a.out));
  const inventory = rels.map((rel) => ({ path: rel, bytes: statSync(join(DIST, rel)).size }));
  writeFileSync(join(DIST, 'inventory.json'), JSON.stringify({ built: 'landing/dist', files: inventory }, null, 2) + NL, 'utf8');
  return 0;
}

function main() {
  const checkOnly = process.argv.includes('--check');
  const manifest = readManifest();
  if (!manifest) return 2;

  const html = readFileSync(join(SRC, 'index.html'), 'utf8');
  const refs = checkReferences(manifest, html);
  if (!refs.ok) {
    console.error('❌ 页面引用的资产没被清单覆盖：' + refs.missing.join('、') + ' ⇒ ⇒ 产物里会缺图');
    return 1;
  }
  if (refs.unused.length) {
    console.error('❌ 清单里有页面用不到的资产：' + refs.unused.join('、') + ' ⇒ ⇒ 清单与页面漂了');
    return 1;
  }

  const assets = checkAssets(manifest);
  for (const row of assets.rows) {
    const mark = row.shaOk === false || row.bytesOk === false ? '❌' : '✔';
    console.log('   ' + mark + ' ' + row.source + ' → assets/' + row.out + '（' + (row.bytes == null ? '?' : row.bytes) + ' B）');
  }
  if (!assets.ok) {
    console.error('❌ 资产核对没过 ⇒ ⇒ 品牌资产与清单漂了（先核 brand/ 那边的真相源）');
    return 1;
  }

  if (checkOnly) {
    const dist = checkDist(manifest);
    if (!dist.ok) {
      for (const p of dist.problems) console.error('❌ ' + p);
      console.error('❌ 产物与源码不一致 ⇒ ⇒ 跑一次 node landing/build.mjs');
      return 1;
    }
    console.log('✅ 落地页产物绿：资产摘要与清单一致，产物与源码一致');
    return 0;
  }

  const code = build(manifest);
  if (code !== 0) return code;
  const rels = PAGE_FILES.concat(manifest.assets.map((a) => 'assets/' + a.out));
  const total = rels.reduce((sum, rel) => sum + statSync(join(DIST, rel)).size, 0);
  console.log('✅ 构建完成：landing/dist/（' + PAGE_FILES.length + ' 个页面文件 ＋ ' + manifest.assets.length + ' 个资产，共 ' + total + ' 字节）');
  return 0;
}

process.exit(main());
