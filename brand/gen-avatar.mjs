#!/usr/bin/env node
/**
 * brand/gen-avatar.mjs —— 虚拟形象（Shadow avatar）的产物生成器。
 *
 * ## 为什么是脚本生成
 *
 * 本仓的规矩是「设计数值只有一个真相源」：logo 的几何在 `brand/geom.mjs`，
 * 色板在 `design-tokens.json`，产物都是从属的。虚拟形象同形 ——
 * `brand/avatar/shadow-avatar.png` 是**真相源**（设计师交付的原画），
 * 本脚本把它投影成 README 用的那几张图。
 *
 * ## 真相源
 *
 * - `brand/avatar/shadow-avatar.png` —— 原画（1280×1913）。
 *   ⚠️ 设计师交付的是 JPG；入库时**一次性**转成 PNG（对解码像素无损）
 *   ⇒ ⇒ 仓内此后**零第三方依赖**（本脚本只吃 `node:zlib`）。
 *
 * ## 产物
 *
 * - `brand/avatar/shadow-hero.png` —— **横幅长图**（1600×720）：README 顶部用。
 * - `brand/avatar/shadow-portrait.png` —— 竖版（720×1080）：海报形态。
 * - `brand/avatar/shadow-avatar-square.png` —— 方图（1024×1024）：头像形态。
 * - `brand/avatar/manifest.json` —— 锁文件（逐个产物的 sha256 / 尺寸）。
 *
 * ## 字标为什么不重排
 *
 * 横幅左下那行「Shadow / AI Assistant / Your Friendly Digital Companion」
 * 是**设计师自己的像素** ⇒ ⇒ 本脚本按亮度把它**抠成透明底的白字**
 * ⇒ ⇒ 复用到横幅上 ⇒ ⇒ **不替字体**（替字体＝另一套字形＝另一副品牌）。
 *
 * 用法：
 *   node brand/gen-avatar.mjs           # 写入产物 ＋ 更新锁文件
 *   node brand/gen-avatar.mjs --check   # 只校验是否同步（CI 用，漂移则 exit 1）
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, drawShapes, encodePng } from './raster.mjs';
import { conceptById } from './geom.mjs';
import { blendMasked, blendOver, cropRgba, decodePng, resizeRgba } from './png.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const OUT_DIR = join(HERE, 'avatar');

const SOURCE = join(OUT_DIR, 'shadow-avatar.png');
const MANIFEST = join(OUT_DIR, 'manifest.json');

/* ── 形状真相源：logo 标记仍是 geom.mjs 那一份 ─────────────────────────── */
const MARK = conceptById('eclipse');

/* ── 配色（沿用品牌几何的规则：光永远比影亮） ───────────────────────────── */
const PALETTE = {
  bgTop: [7, 7, 26],      // #07071A
  bgBottom: [34, 25, 66], // #221942
  glow: [126, 106, 204],  // 人物背后的紫晕
  glowStrength: 0.26,
  markAccent: '#C9B6FF',  // 蚀方案 · 夜 · 月盘（光）
  markInk: '#A79DC4',     // 蚀方案 · 夜 · 日轮月牙（影，比光暗）
  rule: '#6E5BB0',        // 横幅下那道分隔线
};

/* ── 取景（原画坐标系） ─────────────────────────────────────────────────── */
const CROP = {
  /** 人物：头 + 上半身。 */
  figure: { x: 250, y: 30, w: 780, h: 1320 },
  /** 字标：海报左下角那三行白字。 */
  lockup: { x: 58, y: 1612, w: 648, h: 236 },
  /** 方图头像：脸 + 发。 */
  square: { x: 300, y: 40, w: 720, h: 720 },
};

/** 字标抠像的阈值（低于这个亮度 ⇒ ⇒ 透明）。 */
const MATTE = { lo: 0.84, span: 0.13 };

/* ── 产物规格 ───────────────────────────────────────────────────────────── */
const SPECS = {
  hero: { w: 1280, h: 640, file: 'shadow-hero.png' },
  portrait: { w: 640, h: 960, file: 'shadow-portrait.png' },
  square: { w: 512, h: 512, file: 'shadow-avatar-square.png' },
};

const CHECK = process.argv.includes('--check');

/* ── 小工具 ─────────────────────────────────────────────────────────────── */
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, t) => a + (b - a) * t;
const lum = (r, g, b) => (0.299 * r + 0.587 * g + 0.114 * b) / 255;

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

/** 确定性伪随机（LCG）⇒ ⇒ 同一份输入永远得到同一张图。 */
function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/* ── 星点：从原画左侧的星空里**取**（不是凭空画） ────────────────────────── */
function collectStars(src) {
  const stars = [];
  const region = { x: 0, y: 0, w: 240, h: 1000 };
  for (let y = region.y; y < region.y + region.h; y += 2) {
    for (let x = region.x; x < region.x + region.w; x += 2) {
      const i = (y * src.w + x) * 4;
      const r = src.rgba[i], g = src.rgba[i + 1], b = src.rgba[i + 2];
      const l = lum(r, g, b);
      if (l < 0.78) continue;
      // 孤立性：星点是一小团，不是一大片 ⇒ ⇒ 邻域不能都亮
      let bright = 0;
      for (let dy = -4; dy <= 4; dy += 4) {
        for (let dx = -4; dx <= 4; dx += 4) {
          const ny = y + dy, nx = x + dx;
          if (ny < 0 || ny >= src.h || nx < 0 || nx >= src.w) continue;
          const j = (ny * src.w + nx) * 4;
          if (lum(src.rgba[j], src.rgba[j + 1], src.rgba[j + 2]) > 0.7) bright++;
        }
      }
      if (bright > 1) continue;
      stars.push({ r, g, b, l });
    }
  }
  return stars;
}

/* ── 横幅 ───────────────────────────────────────────────────────────────── */
function buildHero(src) {
  const { w, h } = SPECS.hero;
  const canvas = createCanvas(w, h);
  const px = canvas.rgba;

  // ① 底：竖向渐变
  for (let y = 0; y < h; y++) {
    const t = Math.pow(y / (h - 1), 1.15);
    const r = Math.round(lerp(PALETTE.bgTop[0], PALETTE.bgBottom[0], t));
    const g = Math.round(lerp(PALETTE.bgTop[1], PALETTE.bgBottom[1], t));
    const b = Math.round(lerp(PALETTE.bgTop[2], PALETTE.bgBottom[2], t));
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = 255;
    }
  }

  // ② 人物背后的紫晕
  const gx = 940, gy = 280, gr = 640;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = Math.hypot(x - gx, y - gy);
      if (d >= gr) continue;
      const f = Math.pow(1 - d / gr, 2.2) * PALETTE.glowStrength;
      const i = (y * w + x) * 4;
      px[i] = Math.min(255, Math.round(px[i] + PALETTE.glow[0] * f));
      px[i + 1] = Math.min(255, Math.round(px[i + 1] + PALETTE.glow[1] * f));
      px[i + 2] = Math.min(255, Math.round(px[i + 2] + PALETTE.glow[2] * f));
    }
  }

  // ③ 星空（从原画里取的星点 ⇒ ⇒ 跟立绘是同一片天）
  const stars = collectStars(src);
  const rnd = lcg(20261209);
  const lockBox = { x: 96, y: 274, w: 570, h: 208 };
  for (const s of stars) {
    const x = Math.round(20 + rnd() * 760);
    const y = Math.round(16 + rnd() * (h - 40));
    if (
      x > lockBox.x - 24 && x < lockBox.x + lockBox.w + 24 &&
      y > lockBox.y - 24 && y < lockBox.y + lockBox.h + 24
    ) continue;
    const a = 0.25 + rnd() * 0.6 * s.l;
    const size = rnd() > 0.86 ? 2 : 1;
    for (let dy = 0; dy < size; dy++) {
      for (let dx = 0; dx < size; dx++) {
        const tx = x + dx, ty = y + dy;
        if (tx >= w || ty >= h) continue;
        const i = (ty * w + tx) * 4;
        px[i] = Math.min(255, Math.round(px[i] + s.r * a));
        px[i + 1] = Math.min(255, Math.round(px[i + 1] + s.g * a));
        px[i + 2] = Math.min(255, Math.round(px[i + 2] + s.b * a));
      }
    }
  }

  // ④ 人物（右）：裁 → 缩放 → 左缘羽化 → 贴
  const fig = cropRgba(src, CROP.figure.x, CROP.figure.y, CROP.figure.w, CROP.figure.h);
  const scale = 0.62;
  const fw = Math.round(CROP.figure.w * scale);
  const fh = Math.round(CROP.figure.h * scale);
  const figS = resizeRgba(fig, fw, fh);
  const figX = w - fw - 6;
  const figY = -8;
  const FEATHER = Math.round(fw * 0.42);
  blendMasked(canvas, figS, figX, figY, (x) =>
    clamp01((x - FEATHER * 0.35) / (FEATHER * 0.65))
  );

  // ⑤ logo 标记（几何来自 brand/geom.mjs，颜色角色按「光比影亮」）
  const markSize = 112;
  const markAspect = 406 / 429;
  const layers = MARK.layers('night');
  const markX = 96, markY = 132;
  for (const layer of layers) {
    const color = layer.color === 'accent' ? PALETTE.markAccent : PALETTE.markInk;
    drawShapes(canvas, {
      vb: MARK.bbox,
      dest: [markX, markY, markSize, Math.round(markSize * markAspect)],
      shapes: layer.shapes,
      color,
    });
  }

  // ⑥ 字标（设计师原像素，按亮度抠成透明底的白字）
  const lock = cropRgba(src, CROP.lockup.x, CROP.lockup.y, CROP.lockup.w, CROP.lockup.h);
  for (let i = 0; i < lock.w * lock.h; i++) {
    const o = i * 4;
    const l = lum(lock.rgba[o], lock.rgba[o + 1], lock.rgba[o + 2]);
    const a = clamp01((l - MATTE.lo) / MATTE.span);
    lock.rgba[o + 3] = Math.round(a * 255);
  }
  const lockScale = 0.88;
  const lw = Math.round(lock.w * lockScale);
  const lh = Math.round(lock.h * lockScale);
  const lockS = resizeRgba(lock, lw, lh);
  blendOver(canvas, lockS, 96, 274);

  // ⑦ 一道分隔线（收住左栏）
  const ruleY = 274 + lh + 24;
  for (let x = 96; x < 96 + 470; x++) {
    const i = (ruleY * w + x) * 4;
    px[i] = Math.round(lerp(px[i], 110, 0.55));
    px[i + 1] = Math.round(lerp(px[i + 1], 91, 0.55));
    px[i + 2] = Math.round(lerp(px[i + 2], 176, 0.55));
  }

  return canvas;
}

/* ── 竖版海报 ───────────────────────────────────────────────────────────── */
function buildPortrait(src) {
  const { w, h } = SPECS.portrait;
  const scaled = resizeRgba(src, w, h);
  return { w, h, rgba: scaled.rgba };
}

/* ── 方图头像 ───────────────────────────────────────────────────────────── */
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
    console.error('（设计师的原画应当在这里；没有它 ⇒ ⇒ 产物无从重算）');
    process.exit(2);
  }
  const srcBytes = readFileSync(SOURCE);
  const src = decodePng(srcBytes);

  const outputs = [
    { key: 'hero', canvas: buildHero(src), spec: SPECS.hero },
    { key: 'portrait', canvas: buildPortrait(src), spec: SPECS.portrait },
    { key: 'square', canvas: buildSquare(src), spec: SPECS.square },
  ];

  const manifestPath = relative(ROOT, MANIFEST).split('\\').join('/');
  const sourcePath = relative(ROOT, SOURCE).split('\\').join('/');
  const manifest = {
    generator: 'brand/gen-avatar.mjs',
    version: 1,
    source: {
      path: sourcePath,
      sha256: sha256(srcBytes),
      bytes: srcBytes.length,
      width: src.w,
      height: src.h,
    },
    outputs: outputs.map((o) => {
      const png = encodePng(o.canvas);
      return {
        path: `brand/avatar/${o.spec.file}`,
        sha256: sha256(png),
        bytes: png.length,
        width: o.canvas.w,
        height: o.canvas.h,
      };
    }),
  };

  if (CHECK) {
    let drift = 0;
    // ① 真相源换了？
    if (existsSync(MANIFEST)) {
      const old = JSON.parse(readFileSync(MANIFEST, 'utf8'));
      if (old.source?.sha256 && old.source.sha256 !== manifest.source.sha256) {
        console.error('红：原画变了 ⇒ ⇒ 产物陈旧 ⇒ ⇒ 重跑 node brand/gen-avatar.mjs');
        drift++;
      }
    } else {
      console.error('红：锁文件不存在 ⇒ ⇒ ' + manifestPath);
      drift++;
    }
    // ② 产物与重算结果逐字一致？
    for (const o of outputs) {
      const file = join(OUT_DIR, o.spec.file);
      const expected = manifest.outputs.find((x) => x.path.endsWith(o.spec.file));
      if (!existsSync(file)) {
        console.error(`红：产物缺失 ⇒ ⇒ ${o.spec.file}`);
        drift++;
        continue;
      }
      const actual = readFileSync(file);
      if (sha256(actual) !== expected.sha256) {
        console.error(`红：产物漂移 ⇒ ⇒ ${o.spec.file} ⇒ ⇒ 重跑 node brand/gen-avatar.mjs`);
        drift++;
      }
    }
    // ③ 锁文件本身与重算结果一致？
    if (existsSync(MANIFEST)) {
      const old = JSON.parse(readFileSync(MANIFEST, 'utf8'));
      const oldOut = JSON.stringify(old.outputs || []);
      const newOut = JSON.stringify(manifest.outputs);
      if (oldOut !== newOut) {
        console.error('红：锁文件与重算结果不一致 ⇒ ⇒ 重跑 node brand/gen-avatar.mjs');
        drift++;
      }
    }
    if (drift > 0) {
      console.error(`品牌资产漂移检查：真判 1 ｜ 判不了 0 ｜ 红 ${drift}`);
      process.exit(1);
    }
    console.log(`品牌资产漂移检查：真判 1 ｜ 判不了 0 ｜ 红 0（${outputs.length} 个产物逐字一致）`);
    process.exit(0);
  }

  mkdirSync(OUT_DIR, { recursive: true });
  for (const o of outputs) {
    const png = encodePng(o.canvas);
    writeFileSync(join(OUT_DIR, o.spec.file), png);
    console.log(`写入 ${o.spec.file}（${o.canvas.w}×${o.canvas.h}，${png.length} 字节）`);
  }
  writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log(`写入 ${manifestPath}`);
}

main();
