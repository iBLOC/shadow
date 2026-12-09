/**
 * brand/png.mjs —— PNG **解码** + 重采样（纯 Node，零第三方依赖）。
 *
 * ## 为什么自己写
 *
 * `brand/raster.mjs` 只会**写** PNG：logo 的产物是从几何**算**出来的，
 * 不需要读回。而虚拟形象是**位图**（设计师交付的原画）⇒ ⇒ 它的产物
 * 必须先**读**原画 ⇒ ⇒ 于是补这一个解码器。
 *
 * 支持：8 bit、colorType 0/2/4/6、非隔行（interlace = 0）—— 够用且不多做。
 * 行滤波五种（None / Sub / Up / Average / Paeth）全解。
 *
 * 重采样：降采样用**面积平均**（box filter ⇒ 不闪、不摩尔纹），
 * 升采样用**双线性**。两者都是纯计算 ⇒ ⇒ 同一份输入永远得到同一份字节。
 */

import zlib from 'node:zlib';

const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * 解一张 PNG ⇒ { w, h, rgba }（RGBA 8 bit）。
 * @param {Buffer} buf
 */
export function decodePng(buf) {
  if (!buf.subarray(0, 8).equals(SIG)) throw new Error('png: 签名不对 ⇒ ⇒ 不是 PNG');
  let off = 8;
  let ihdr = null;
  const idat = [];
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    off += 12 + len;
    if (type === 'IHDR') {
      ihdr = {
        width: data.readUInt32BE(0),
        height: data.readUInt32BE(4),
        depth: data[8],
        colorType: data[9],
        interlace: data[12],
      };
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }
  if (!ihdr) throw new Error('png: 没有 IHDR');
  if (ihdr.depth !== 8) throw new Error(`png: 只支持 8 bit（这份是 ${ihdr.depth}）`);
  if (ihdr.interlace !== 0) throw new Error('png: 不支持隔行');
  const ch = CHANNELS[ihdr.colorType];
  if (!ch) throw new Error(`png: 不支持的 colorType ${ihdr.colorType}`);

  const { width: w, height: h } = ihdr;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * ch;
  const out = Buffer.alloc(w * h * 4);
  const cur = Buffer.alloc(stride);
  const prev = Buffer.alloc(stride);

  let p = 0;
  for (let y = 0; y < h; y++) {
    const filter = raw[p++];
    raw.copy(cur, 0, p, p + stride);
    p += stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? cur[x - ch] : 0;
      const b = prev[x];
      const c = x >= ch ? prev[x - ch] : 0;
      let v = cur[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) v += paeth(a, b, c);
      cur[x] = v & 0xff;
    }
    // 行 ⇒ RGBA
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const s = x * ch;
      if (ch === 4) {
        out[o] = cur[s];
        out[o + 1] = cur[s + 1];
        out[o + 2] = cur[s + 2];
        out[o + 3] = cur[s + 3];
      } else if (ch === 3) {
        out[o] = cur[s];
        out[o + 1] = cur[s + 1];
        out[o + 2] = cur[s + 2];
        out[o + 3] = 255;
      } else if (ch === 2) {
        out[o] = cur[s];
        out[o + 1] = cur[s];
        out[o + 2] = cur[s];
        out[o + 3] = cur[s + 1];
      } else {
        out[o] = cur[s];
        out[o + 1] = cur[s];
        out[o + 2] = cur[s];
        out[o + 3] = 255;
      }
    }
    cur.copy(prev);
  }
  return { w, h, rgba: out };
}

/** 裁一块（不越界）。 */
export function cropRgba(img, x, y, w, h) {
  const out = Buffer.alloc(w * h * 4);
  for (let yy = 0; yy < h; yy++) {
    const sy = y + yy;
    if (sy < 0 || sy >= img.h) continue;
    for (let xx = 0; xx < w; xx++) {
      const sx = x + xx;
      if (sx < 0 || sx >= img.w) continue;
      img.rgba.copy(out, (yy * w + xx) * 4, (sy * img.w + sx) * 4, (sy * img.w + sx) * 4 + 4);
    }
  }
  return { w, h, rgba: out };
}

/** 面积平均（降采样）—— box filter ⇒ 不闪、不摩尔纹。 */
function resizeArea(img, dw, dh) {
  const { w: sw, h: sh, rgba: src } = img;
  const out = Buffer.alloc(dw * dh * 4);
  for (let dy = 0; dy < dh; dy++) {
    const y0 = (dy * sh) / dh;
    const y1 = ((dy + 1) * sh) / dh;
    const iy0 = Math.floor(y0);
    const iy1 = Math.max(iy0 + 1, Math.ceil(y1));
    for (let dx = 0; dx < dw; dx++) {
      const x0 = (dx * sw) / dw;
      const x1 = ((dx + 1) * sw) / dw;
      const ix0 = Math.floor(x0);
      const ix1 = Math.max(ix0 + 1, Math.ceil(x1));
      let r = 0, g = 0, b = 0, a = 0, wsum = 0;
      for (let sy = iy0; sy < Math.min(iy1, sh); sy++) {
        const wy = Math.min(y1, sy + 1) - Math.max(y0, sy);
        if (wy <= 0) continue;
        for (let sx = ix0; sx < Math.min(ix1, sw); sx++) {
          const wx = Math.min(x1, sx + 1) - Math.max(x0, sx);
          if (wx <= 0) continue;
          const wgt = wx * wy;
          const i = (sy * sw + sx) * 4;
          r += src[i] * wgt;
          g += src[i + 1] * wgt;
          b += src[i + 2] * wgt;
          a += src[i + 3] * wgt;
          wsum += wgt;
        }
      }
      const o = (dy * dw + dx) * 4;
      if (wsum > 0) {
        out[o] = Math.round(r / wsum);
        out[o + 1] = Math.round(g / wsum);
        out[o + 2] = Math.round(b / wsum);
        out[o + 3] = Math.round(a / wsum);
      }
    }
  }
  return { w: dw, h: dh, rgba: out };
}

/** 双线性（升采样）。 */
function resizeBilinear(img, dw, dh) {
  const { w: sw, h: sh, rgba: src } = img;
  const out = Buffer.alloc(dw * dh * 4);
  const px = (x, y, c) => {
    const cx = Math.min(sw - 1, Math.max(0, x));
    const cy = Math.min(sh - 1, Math.max(0, y));
    return src[(cy * sw + cx) * 4 + c];
  };
  for (let dy = 0; dy < dh; dy++) {
    const sy = (dy * sh) / dh - 0.5;
    const y0 = Math.floor(sy);
    const fy = sy - y0;
    for (let dx = 0; dx < dw; dx++) {
      const sx = (dx * sw) / dw - 0.5;
      const x0 = Math.floor(sx);
      const fx = sx - x0;
      const o = (dy * dw + dx) * 4;
      for (let c = 0; c < 4; c++) {
        const v00 = px(x0, y0, c);
        const v10 = px(x0 + 1, y0, c);
        const v01 = px(x0, y0 + 1, c);
        const v11 = px(x0 + 1, y0 + 1, c);
        const v =
          v00 * (1 - fx) * (1 - fy) +
          v10 * fx * (1 - fy) +
          v01 * (1 - fx) * fy +
          v11 * fx * fy;
        out[o + c] = Math.round(v);
      }
    }
  }
  return { w: dw, h: dh, rgba: out };
}

/** 缩放到指定尺寸（降采样走面积平均，升采样走双线性）。 */
export function resizeRgba(img, w, h) {
  if (img.w === w && img.h === h) return { w, h, rgba: Buffer.from(img.rgba) };
  if (w <= img.w && h <= img.h) return resizeArea(img, w, h);
  return resizeBilinear(img, w, h);
}

/** src 以 alpha 混合到 dst（dst 上叠 src，src 自带 alpha）。 */
export function blendOver(dst, src, dx, dy) {
  for (let y = 0; y < src.h; y++) {
    const ty = dy + y;
    if (ty < 0 || ty >= dst.h) continue;
    for (let x = 0; x < src.w; x++) {
      const tx = dx + x;
      if (tx < 0 || tx >= dst.w) continue;
      const si = (y * src.w + x) * 4;
      const a = src.rgba[si + 3] / 255;
      if (a <= 0) continue;
      const di = (ty * dst.w + tx) * 4;
      const da = dst.rgba[di + 3] / 255;
      const oa = a + da * (1 - a);
      if (oa <= 0) continue;
      for (let c = 0; c < 3; c++) {
        dst.rgba[di + c] = Math.round(
          (src.rgba[si + c] * a + dst.rgba[di + c] * da * (1 - a)) / oa
        );
      }
      dst.rgba[di + 3] = Math.round(oa * 255);
    }
  }
}

/**
 * src 按**逐像素遮罩**混合到 dst。
 * @param {(x:number,y:number,a:number)=>number} mask 返回 0..1 的额外系数
 */
export function blendMasked(dst, src, dx, dy, mask) {
  for (let y = 0; y < src.h; y++) {
    const ty = dy + y;
    if (ty < 0 || ty >= dst.h) continue;
    for (let x = 0; x < src.w; x++) {
      const tx = dx + x;
      if (tx < 0 || tx >= dst.w) continue;
      const si = (y * src.w + x) * 4;
      const sa = src.rgba[si + 3] / 255;
      if (sa <= 0) continue;
      const a = sa * mask(x, y, sa);
      if (a <= 0) continue;
      const di = (ty * dst.w + tx) * 4;
      const da = dst.rgba[di + 3] / 255;
      const oa = a + da * (1 - a);
      if (oa <= 0) continue;
      for (let c = 0; c < 3; c++) {
        dst.rgba[di + c] = Math.round(
          (src.rgba[si + c] * a + dst.rgba[di + c] * da * (1 - a)) / oa
        );
      }
      dst.rgba[di + 3] = Math.round(oa * 255);
    }
  }
}
