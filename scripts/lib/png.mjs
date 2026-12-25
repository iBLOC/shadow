/**
 * 最小 PNG 解码器 —— 只为「读回我们自己渲染出来的那张图」。
 *
 * ## 为什么自己写而不是加依赖
 *
 * 仓根没有 package.json（脚本跑在纯 node 上）⇒ ⇒ 加 pngjs 之类的依赖得先给
 * 仓根造一个包管理入口 ⇒ ⇒ 为了读一张 400x400 的图不值得。
 * 而且这一层是**判据的一部分**：解码器读错 ⇒ ⇒ ΔRGB 读数就是假的
 * ⇒ ⇒ 它必须短、可读、每一步都能被人眼核对。
 *
 * 支持：8bit，colorType 0/2/4/6，非隔行（interlace=0）。
 * 浏览器截图（Chromium）与 Flutter toImage 落的都是 8bit RGBA/RGB ✔。
 */

import { inflateSync } from 'node:zlib';

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * @returns {{width:number,height:number,channels:number,data:Buffer}} data 是逐像素 RGBA
 */
export function decodePng(buffer) {
  if (!buffer.subarray(0, 8).equals(SIGNATURE)) {
    throw new Error('不是 PNG（前 8 字节签名不对）');
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idat = [];

  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const dataStart = offset + 8;
    if (type === 'IHDR') {
      width = buffer.readUInt32BE(dataStart);
      height = buffer.readUInt32BE(dataStart + 4);
      bitDepth = buffer[dataStart + 8];
      colorType = buffer[dataStart + 9];
      interlace = buffer[dataStart + 12];
    } else if (type === 'IDAT') {
      idat.push(buffer.subarray(dataStart, dataStart + length));
    } else if (type === 'IEND') {
      break;
    }
    offset = dataStart + length + 4; // data + crc
  }

  if (bitDepth !== 8) {
    throw new Error('只支持 8bit 位深，实际 ' + bitDepth);
  }
  if (interlace !== 0) {
    throw new Error('只支持非隔行 PNG');
  }
  const channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[colorType];
  if (!channels) {
    throw new Error('不支持的 colorType：' + colorType);
  }

  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = Buffer.alloc(width * height * 4);
  let prev = Buffer.alloc(stride);
  let pos = 0;

  for (let y = 0; y < height; y += 1) {
    const filter = raw[pos];
    pos += 1;
    const line = Buffer.from(raw.subarray(pos, pos + stride));
    pos += stride;
    unfilter(filter, line, prev, channels);
    for (let x = 0; x < width; x += 1) {
      const src = x * channels;
      const dst = (y * width + x) * 4;
      if (channels === 1) {
        out[dst] = out[dst + 1] = out[dst + 2] = line[src];
        out[dst + 3] = 255;
      } else if (channels === 2) {
        out[dst] = out[dst + 1] = out[dst + 2] = line[src];
        out[dst + 3] = line[src + 1];
      } else if (channels === 3) {
        out[dst] = line[src];
        out[dst + 1] = line[src + 1];
        out[dst + 2] = line[src + 2];
        out[dst + 3] = 255;
      } else {
        out[dst] = line[src];
        out[dst + 1] = line[src + 1];
        out[dst + 2] = line[src + 2];
        out[dst + 3] = line[src + 3];
      }
    }
    prev = line;
  }

  return { width, height, channels, data: out };
}

function unfilter(filter, line, prev, bpp) {
  switch (filter) {
    case 0:
      return;
    case 1:
      for (let i = bpp; i < line.length; i += 1) {
        line[i] = (line[i] + line[i - bpp]) & 0xff;
      }
      return;
    case 2:
      for (let i = 0; i < line.length; i += 1) {
        line[i] = (line[i] + prev[i]) & 0xff;
      }
      return;
    case 3:
      for (let i = 0; i < line.length; i += 1) {
        const left = i >= bpp ? line[i - bpp] : 0;
        line[i] = (line[i] + ((left + prev[i]) >> 1)) & 0xff;
      }
      return;
    case 4:
      for (let i = 0; i < line.length; i += 1) {
        const a = i >= bpp ? line[i - bpp] : 0;
        const b = prev[i];
        const c = i >= bpp ? prev[i - bpp] : 0;
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        const pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        line[i] = (line[i] + pred) & 0xff;
      }
      return;
    default:
      throw new Error('未知的 PNG 行滤波类型：' + filter);
  }
}

/** 取一个像素的 RGBA */
export function pixelAt(img, x, y) {
  const i = (y * img.width + x) * 4;
  return {
    r: img.data[i],
    g: img.data[i + 1],
    b: img.data[i + 2],
    a: img.data[i + 3],
  };
}
