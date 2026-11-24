/**
 * **纯 Node 的 zip 取条器**（无外部依赖 ⇒ 跨平台）。
 *
 * ## 为什么不用 `tar`（2026-11-22 实测）
 *
 * Windows 自带的 `tar` 是 **bsdtar**（libarchive）⇒ **能读 zip** ⇒ 而 Ubuntu 的
 * `tar` 是 **GNU tar** ⇒ ⇒ **读不了 zip**（它只认 tar/cpio/pax）⇒ ⇒ 同一道闸在
 * 本机绿、在 CI 上必然炸 ⇒ ⇒ **闸必须自己会读 zip**，不能靠外部工具的脾气。
 *
 * ## 覆盖面（说清边界）
 *
 * · 读 **EOCD**（End of Central Directory）⇒ ⇒ 拿中央目录；
 * · 走**中央目录**逐条找目标名 ⇒ ⇒ 拿「压缩方法／压缩后大小／本地头偏移」；
 * · 本地头（local header）里才有**真名字长度＋扩展长度** ⇒ ⇒ 要按它跳过，
 *   否则**数据起始位置算错** ⇒ ⇒ 解出来的是垃圾（**解压失败**多半是这里算错）。
 * · 方法 **0（stored）** 直接取字节；方法 **8（deflate）** 用 `zlib.inflateRawSync`。
 *
 * ⚠️ **不支持 zip64**（条目数／偏移超 32 位）⇒ ⇒ 遇到就抛错 ⇒ ⇒ 调用方报「判不了」，
 *   **绝不**把「读不出来」当成「里面没有」。
 */
import { readFileSync, openSync, readSync, closeSync, statSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';

const EOCD_SIG = 0x06054b50;
const CEN_SIG = 0x02014b50;
const LOC_SIG = 0x04034b50;

/**
 * 从 zip（APK）里取一个条目的内容。
 *
 * @param {string} zipPath
 * @param {string} entryName 例如 `lib/arm64-v8a/libencephalon.so`
 * @returns {Buffer} 条目字节（解压后的）
 * @throws {Error} 找不到 / 读不了 / zip64
 */
export function readZipEntry(zipPath, entryName) {
  const size = statSync(zipPath).size;
  const fd = openSync(zipPath, 'r');
  try {
    // ---- EOCD：在文件末尾 64 KB 内反查 ----
    const tailLen = Math.min(size, 64 * 1024 + 22);
    const tail = Buffer.alloc(tailLen);
    readSync(fd, tail, 0, tailLen, size - tailLen);
    let eocd = -1;
    for (let i = tail.length - 22; i >= 0; i--) {
      if (tail.readUInt32LE(i) === EOCD_SIG) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('找不到 EOCD（不是 zip？）');
    const count = tail.readUInt16LE(eocd + 10);
    const cenSize = tail.readUInt32LE(eocd + 12);
    const cenOff = tail.readUInt32LE(eocd + 16);
    if (cenSize === 0xffffffff || cenOff === 0xffffffff || count === 0xffff) {
      throw new Error('zip64 ⇒ ⇒ 这一格判不了（不假装「里面没有」）');
    }
    // ---- 中央目录：逐条找目标 ----
    const cen = Buffer.alloc(cenSize);
    readSync(fd, cen, 0, cenSize, cenOff);
    let p = 0;
    let found = null;
    for (let i = 0; i < count; i++) {
      if (p + 46 > cen.length || cen.readUInt32LE(p) !== CEN_SIG) break;
      const method = cen.readUInt16LE(p + 10);
      const compSize = cen.readUInt32LE(p + 20);
      const nameLen = cen.readUInt16LE(p + 28);
      const extraLen = cen.readUInt16LE(p + 30);
      const commentLen = cen.readUInt16LE(p + 32);
      const localOff = cen.readUInt32LE(p + 42);
      const name = cen.subarray(p + 46, p + 46 + nameLen).toString('utf8');
      if (name === entryName) { found = { method, compSize, localOff }; break; }
      p += 46 + nameLen + extraLen + commentLen;
    }
    if (!found) throw new Error('zip 里没有条目：' + entryName);
    if (found.compSize === 0xffffffff) throw new Error('zip64 ⇒ ⇒ 这一格判不了');
    // ---- 本地头：真名字长度＋扩展长度在这里 ⇒ ⇒ 数据起点要按它算 ----
    const loc = Buffer.alloc(30);
    readSync(fd, loc, 0, 30, found.localOff);
    if (loc.readUInt32LE(0) !== LOC_SIG) throw new Error('本地头签名不对');
    const locNameLen = loc.readUInt16LE(26);
    const locExtraLen = loc.readUInt16LE(28);
    const dataStart = found.localOff + 30 + locNameLen + locExtraLen;
    const raw = Buffer.alloc(found.compSize);
    readSync(fd, raw, 0, found.compSize, dataStart);
    if (found.method === 0) return raw;
    if (found.method === 8) return inflateRawSync(raw);
    throw new Error('不支持的压缩方法：' + found.method);
  } finally {
    closeSync(fd);
  }
}

/** zip 里**有没有**这个条目（不取内容 ⇒ 便宜）。 */
export function zipHasEntry(zipPath, entryName) {
  try {
    readZipEntry(zipPath, entryName);
    return true;
  } catch (err) {
    if (String(err.message).includes('没有条目')) return false;
    throw err;
  }
}

/** 读一个普通文件（薄封装，便于测）。 */
export function readFileBytes(p) { return readFileSync(p); }
