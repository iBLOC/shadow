/**
 * 基准片的采样与 ΔRGB —— 比对器与闸共用。
 *
 * ## 采样口径（固定写死在这里，两端同一套）
 *
 * ① 一格 = 100x100 像素（astryx-slots.resolved.json 的 sheet.cell）
 * ② 取格**中心 50x50**（内缩 25px ＝ sheet.sampleInset）⇒ ⇒ 天然避开
 *    任何抗锯齿边缘 ⇒ ⇒ 比的是纯色区的颜色，不是描边。
 * ③ 统计量两个都报：
 *    · meanDelta —— 区域均值逐通道差（**主判据**）
 *    · maxDelta  —— 区域内逐像素差的最大值（抗锯齿/渐变的兜底信号）
 *    · overCount —— 区域内差 > 容差（默认 2/255）的像素数
 * ④ 容差 sheet.tolerance（默认 2/255）—— 两端都经过一次颜色空间换算
 *    （CSS hsl 三元组 → sRGB），2/255 是「肉眼不可分」的量级。
 */

import { decodePng, pixelAt } from './png.mjs';

/** 区域均值（只统计不透明像素的 RGB；alpha 另记均值） */
export function regionMean(img, x0, y0, w, h) {
  let r = 0;
  let g = 0;
  let b = 0;
  let a = 0;
  let n = 0;
  for (let y = y0; y < y0 + h; y += 1) {
    for (let x = x0; x < x0 + w; x += 1) {
      const p = pixelAt(img, x, y);
      r += p.r;
      g += p.g;
      b += p.b;
      a += p.a;
      n += 1;
    }
  }
  if (n === 0) return null;
  return {
    r: Math.round(r / n),
    g: Math.round(g / n),
    b: Math.round(b / n),
    a: Math.round(a / n),
    n,
  };
}

/** 逐像素差的最大值与超容差的像素数 */
export function regionPixelDelta(imgA, imgB, x0, y0, w, h, tolerance) {
  let max = 0;
  let over = 0;
  let n = 0;
  for (let y = y0; y < y0 + h; y += 1) {
    for (let x = x0; x < x0 + w; x += 1) {
      const a = pixelAt(imgA, x, y);
      const b = pixelAt(imgB, x, y);
      const d = Math.max(
        Math.abs(a.r - b.r),
        Math.abs(a.g - b.g),
        Math.abs(a.b - b.b),
      );
      if (d > max) max = d;
      if (d > tolerance) over += 1;
      n += 1;
    }
  }
  return { maxDelta: max, overCount: over, pixels: n };
}

/** 读一张图并按基准片布局逐格采样 */
export function sampleSheet(pngBuffer, sheet) {
  const img = decodePng(pngBuffer);
  if (img.width !== sheet.width || img.height !== sheet.height) {
    throw new Error(
      `基准片尺寸对不上：图 ${img.width}x${img.height}，基准 ${sheet.width}x${sheet.height}`,
    );
  }
  const inset = sheet.sampleInset;
  const size = sheet.cell - inset * 2;
  const cells = {};
  for (const cell of sheet.cells) {
    cells[cell.role] = regionMean(
      img,
      cell.x + inset,
      cell.y + inset,
      size,
      size,
    );
  }
  return { img, cells };
}
