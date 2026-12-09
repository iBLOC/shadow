#!/usr/bin/env node
/**
 * brand/gen-avatar.mjs —— 虚拟形象（Shadow avatar）的产物生成器。
 *
 * ## 为什么是脚本生成
 *
 * 本仓的规矩是「设计数值只有一个真相源」：logo 的几何在 `brand/geom.mjs`，
 * 色板在 `design-tokens.json`，产物都是从属的。虚拟形象同形 ——
 * `brand/avatar/shadow-avatar.png` 是**真相源**（设计师交付的原画）。
 *
 * ## 两种产物（这个区别是本刀才分开的）
 *
 * · **投影产物（derived）** —— 由本脚本从原画**算**出来：竖版海报、方图头像。
 *   同样的输入永远得到同样的字节 ⇒ ⇒ `--check` 能**逐字**重算并对账。
 * · **定稿产物（pinned）** —— 横幅长图：它是**用 H3 图像模型以原画为参考出的 key art**
 *   （模型出图不可复现 ⇒ ⇒ 没法重算）⇒ ⇒ 它是**一张定稿图**，不是投影。
 *   ⇒ ⇒ `--check` 对它只做**哈希对账**（谁动了它 ⇒ ⇒ 当场红）。
 *
 * ⚠️ 换过一次做法（2026-12-09）：横幅原先是用本脚本把原画的像素**拼**出来的
 * （字标是原画自己的像素）⇒ ⇒ 观感偏「素材感」⇒ ⇒ 改成出图模型重出。
 * ⇒ ⇒ 「字标是原画像素」这句话**只对投影产物成立**，横幅不再适用。
 *
 * ## 真相源
 *
 * - `brand/avatar/shadow-avatar.png` —— 原画（1280×1913）。
 *   ⚠️ 设计师交付的是 JPG；入库时**一次性**转成 PNG（对解码像素无损）
 *   ⇒ ⇒ 仓内此后**零第三方依赖**（本脚本只吃 `node:zlib`）。
 *
 * ## 产物
 *
 * - `brand/avatar/shadow-hero.jpg` —— **横幅长图**（2912×1440）：README 顶部用。
 *   （定稿产物：H3 出图，锁在清单里）
 * - `brand/avatar/shadow-portrait.png` —— 竖版（640×960）：海报形态。（投影产物）
 * - `brand/avatar/shadow-avatar-square.png` —— 方图（512×512）：头像形态。（投影产物）
 * - `brand/avatar/manifest.json` —— 锁文件（逐个产物的 sha256 / 尺寸）。
 *
 * 用法：
 *   node brand/gen-avatar.mjs           # 写入投影产物 ＋ 更新锁文件（**不动定稿产物**）
 *   node brand/gen-avatar.mjs --check   # 只校验是否同步（CI 用，漂移则 exit 1）
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, encodePng } from './raster.mjs';
import { cropRgba, decodePng, resizeRgba } from './png.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const OUT_DIR = join(HERE, 'avatar');

const SOURCE = join(OUT_DIR, 'shadow-avatar.png');
const MANIFEST = join(OUT_DIR, 'manifest.json');

/* ── 取景（原画坐标系） ─────────────────────────────────────────────────── */
const CROP = {
  /** 竖版海报与方图头像的取景。 */
  portrait: null,
  square: { x: 300, y: 40, w: 720, h: 720 },
};

/* ── 产物规格 ───────────────────────────────────────────────────────────── */
const SPECS = {
  /** 横幅：**定稿**产物（H3 以原画为参考出的 key art）⇒ ⇒ 只校验哈希。 */
  hero: { w: 2912, h: 1440, file: 'shadow-hero.jpg', mode: 'pinned' },
  /** 竖版海报：投影产物。 */
  portrait: { w: 640, h: 960, file: 'shadow-portrait.png', mode: 'derived' },
  /** 方图头像：投影产物。 */
  square: { w: 512, h: 512, file: 'shadow-avatar-square.png', mode: 'derived' },
};

/* ── 端侧投影（两端用的是**同一份**方图头像 ⇒ ⇒ 字节逐字相同） ────────────── */
const APP_PROJECTIONS = [
  { key: 'app-mobile', file: 'shadow-mobile/assets/brand/shadow-avatar.png' },
  { key: 'app-desktop', file: 'shadow-desktop/public/shadow-avatar.png' },
];

const CHECK = process.argv.includes('--check');

/* ── 小工具 ─────────────────────────────────────────────────────────────── */
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

/* ── 竖版海报（原画等比投影） ───────────────────────────────────────────── */
function buildPortrait(src) {
  const { w, h } = SPECS.portrait;
  const scaled = resizeRgba(src, w, h);
  return { w, h, rgba: scaled.rgba };
}

/* ── 方图头像（取景后投影） ─────────────────────────────────────────────── */
function buildSquare(src) {
  const { w, h } = SPECS.square;
  const face = cropRgba(src, CROP.square.x, CROP.square.y, CROP.square.w, CROP.square.h);
  const scaled = resizeRgba(face, w, h);
  return { w, h, rgba: scaled.rgba };
}

/* ── 主流程 ─────────────────────────────────────────────────────────────── */
function main() {
  if (!existsSync(SOURCE)) {
    console.error('判不了：真相源不存在 ⇒ ' + relative(ROOT, SOURCE));
    console.error('（设计师的原画应当在这里；没有它 ⇒ ⇒ 投影产物无从重算）');
    process.exit(2);
  }
  const srcBytes = readFileSync(SOURCE);
  const src = decodePng(srcBytes);

  // 投影产物：现算（PNG 只编码一次 ⇒ ⇒ 哈希与写入用的是同一份字节）
  const square = buildSquare(src);
  const squarePng = encodePng(square);
  const squareSha = sha256(squarePng);

  /** @type {{key:string,path:string,spec:{w:number,h:number},png:Buffer,sha:string,bytes:number}[]} */
  const derived = [
    {
      key: 'portrait',
      path: 'brand/avatar/' + SPECS.portrait.file,
      spec: SPECS.portrait,
      ...(() => {
        const png = encodePng(buildPortrait(src));
        return { png, sha: sha256(png), bytes: png.length };
      })(),
    },
    {
      key: 'square',
      path: 'brand/avatar/' + SPECS.square.file,
      spec: SPECS.square,
      png: squarePng,
      sha: squareSha,
      bytes: squarePng.length,
    },
    // 端侧投影：同一份方图头像 ⇒ ⇒ 两端字节逐字相同
    ...APP_PROJECTIONS.map((p) => ({
      key: p.key,
      path: p.file,
      spec: { w: SPECS.square.w, h: SPECS.square.h },
      png: squarePng,
      sha: squareSha,
      bytes: squarePng.length,
    })),
  ];

  // 定稿产物：只读盘上的定稿图（不重生成）
  const heroSpec = SPECS.hero;
  const heroFile = join(OUT_DIR, heroSpec.file);
  if (!existsSync(heroFile)) {
    console.error('判不了：定稿产物缺失 ⇒ ⇒ ' + heroSpec.file);
    console.error('（横幅是出图模型的定稿 ⇒ ⇒ 它只能被**放**进来，不能被算出来）');
    process.exit(2);
  }
  const heroBytes = readFileSync(heroFile);

  const outputs = [
    {
      key: 'hero',
      path: 'brand/avatar/' + heroSpec.file,
      mode: heroSpec.mode,
      sha: sha256(heroBytes),
      bytes: heroBytes.length,
      width: heroSpec.w,
      height: heroSpec.h,
    },
    ...derived.map((d) => ({
      key: d.key,
      path: d.path,
      mode: 'derived',
      sha: d.sha,
      bytes: d.bytes,
      width: d.spec.w,
      height: d.spec.h,
    })),
  ];

  const manifestPath = relative(ROOT, MANIFEST).split('\\').join('/');
  const sourcePath = relative(ROOT, SOURCE).split('\\').join('/');
  const manifest = {
    generator: 'brand/gen-avatar.mjs',
    version: 3,
    source: {
      path: sourcePath,
      sha256: sha256(srcBytes),
      bytes: srcBytes.length,
      width: src.w,
      height: src.h,
    },
    outputs,
  };

  if (CHECK) {
    let drift = 0;
    // ① 真相源换了？
    if (existsSync(MANIFEST)) {
      const old = JSON.parse(readFileSync(MANIFEST, 'utf8'));
      if (old.source?.sha256 && old.source.sha256 !== manifest.source.sha256) {
        console.error('红：原画变了 ⇒ ⇒ 投影产物陈旧 ⇒ ⇒ 重跑 node brand/gen-avatar.mjs');
        drift++;
      }
    } else {
      console.error('红：锁文件不存在 ⇒ ⇒ ' + manifestPath);
      drift++;
    }
    // ② 投影产物：逐字重算后对账（含端侧投影 ⇒ ⇒ 端上那份脸也归这道闸管）
    for (const o of derived) {
      const file = join(ROOT, o.path);
      if (!existsSync(file)) {
        console.error(`红：产物缺失 ⇒ ⇒ ${o.path}`);
        drift++;
        continue;
      }
      if (sha256(readFileSync(file)) !== o.sha) {
        console.error(`红：产物漂移 ⇒ ⇒ ${o.path} ⇒ ⇒ 重跑 node brand/gen-avatar.mjs`);
        drift++;
      }
    }
    // ③ 定稿产物：哈希对账（它不可重算 ⇒ ⇒ 只查有没有被动过）
    if (sha256(readFileSync(heroFile)) !== outputs[0].sha) {
      console.error(`红：定稿产物漂移 ⇒ ⇒ ${heroSpec.file} ⇒ ⇒ 它是定稿图 ⇒ ⇒ 不要手改`);
      drift++;
    }
    // ④ 锁文件本身与盘上一致？
    if (existsSync(MANIFEST)) {
      const old = JSON.parse(readFileSync(MANIFEST, 'utf8'));
      if (JSON.stringify(old.outputs || []) !== JSON.stringify(outputs)) {
        console.error('红：锁文件与盘上产物不一致 ⇒ ⇒ 重跑 node brand/gen-avatar.mjs');
        drift++;
      }
    }
    if (drift > 0) {
      console.error(`品牌资产漂移检查：真判 1 ｜ 判不了 0 ｜ 红 ${drift}`);
      process.exit(1);
    }
    const pinned = outputs.filter((o) => o.mode === 'pinned').length;
    const derivedCount = outputs.filter((o) => o.mode === 'derived').length;
    console.log(
      `品牌资产漂移检查：真判 1 ｜ 判不了 0 ｜ 红 0（${derivedCount} 个投影产物逐字一致 ＋ ${pinned} 个定稿产物哈希一致）`
    );
    process.exit(0);
  }

  for (const o of derived) {
    const file = join(ROOT, o.path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, o.png);
    console.log(`写入 ${o.path}（${o.spec.w}×${o.spec.h}，${o.png.length} 字节）`);
  }
  console.log(`定稿产物保持不动：${heroSpec.file}（${heroBytes.length} 字节）`);
  writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log(`写入 ${manifestPath}`);
}

main();
