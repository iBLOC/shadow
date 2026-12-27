/**
 * **APK 里读 dex 的最小实现** —— 零外部依赖（Node 自带 `zlib` 够用）。
 *
 * ## 为什么自己解 ZIP
 *
 * 本仓的闸要在**任何一台机器上**复跑 ⇒ ⇒ 不能依赖 `unzip`／`jar`／PowerShell
 * ⇒ ⇒ 于是自己读 ZIP 的中央目录 ⇒ ⇒ 只把 `classes*.dex` 解出来。
 *
 * ## 为什么只看 dex 就够
 *
 * Flutter 的注册表类 `io/flutter/plugins/GeneratedPluginRegistrant` 与它注册
 * 的每一个插件类，**都在 dex 里** ⇒ ⇒ 「注册表在不在」「注册了哪些插件」
 * 都能从 dex 里读出来 ⇒ ⇒ **这一格量的是包，不是文件**（尺子有牙）。
 */
import { inflateRawSync } from 'node:zlib';

const EOCD_SIG = 0x06054b50;
const CEN_SIG = 0x02014b50;

/** 读 ZIP 中央目录 ⇒ 文件名 → 条目。 */
export function readZipEntries(buf) {
  // EOCD 在文件尾部（注释最长 65535 ⇒ 从尾部往前找）
  let eocd = -1;
  const min = Math.max(0, buf.length - 0x10000 - 22);
  for (let i = buf.length - 22; i >= min; i -= 1) {
    if (buf.readUInt32LE(i) === EOCD_SIG) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('这不是一个 ZIP/APK（找不到 EOCD）');
  const count = buf.readUInt16LE(eocd + 10);
  let off = buf.readUInt32LE(eocd + 16);
  const entries = new Map();
  for (let i = 0; i < count; i += 1) {
    if (buf.readUInt32LE(off) !== CEN_SIG) break;
    const method = buf.readUInt16LE(off + 10);
    const compressedSize = buf.readUInt32LE(off + 20);
    const size = buf.readUInt32LE(off + 24);
    const nameLen = buf.readUInt16LE(off + 28);
    const extraLen = buf.readUInt16LE(off + 30);
    const commentLen = buf.readUInt16LE(off + 32);
    const localOff = buf.readUInt32LE(off + 42);
    const name = buf.toString('utf8', off + 46, off + 46 + nameLen);
    entries.set(name, { method, compressedSize, size, localOff });
    off += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

/** 解出一个 ZIP 条目的内容。 */
export function readZipEntry(buf, entry) {
  const lo = entry.localOff;
  if (buf.readUInt32LE(lo) !== 0x04034b50) throw new Error('本地文件头签名不对');
  const nameLen = buf.readUInt16LE(lo + 26);
  const extraLen = buf.readUInt16LE(lo + 28);
  const start = lo + 30 + nameLen + extraLen;
  const raw = buf.subarray(start, start + entry.compressedSize);
  if (entry.method === 0) return Buffer.from(raw);
  if (entry.method === 8) return inflateRawSync(raw);
  throw new Error('不支持的压缩方法：' + entry.method);
}

/** 注册表类的类型描述符（dex 里以这个形状出现）。 */
export const REGISTRANT_TYPE_DESCRIPTOR = 'Lio/flutter/plugins/GeneratedPluginRegistrant;';

/** Flutter 注册表里那句错误文案的前缀 —— **它就是「注册了哪些插件」的证据**。 */
export const REGISTRANT_LOG_PREFIX = 'Error registering plugin ';

/**
 * **把 APK 里的 dex 读成「注册了哪些插件」的清单**。
 *
 * @returns {{dexCount: number, registrantPresent: boolean, registered: string[]}}
 */
export function readApkPluginRegistration(apkBuffer) {
  const entries = readZipEntries(apkBuffer);
  const dexNames = [...entries.keys()].filter((n) => /^classes[0-9]*\.dex$/.test(n)).sort();
  const registered = new Set();
  let registrantPresent = false;
  for (const name of dexNames) {
    const dex = readZipEntry(apkBuffer, entries.get(name));
    if (dex.includes(REGISTRANT_TYPE_DESCRIPTOR)) registrantPresent = true;
    let from = 0;
    for (;;) {
      const at = dex.indexOf(REGISTRANT_LOG_PREFIX, from);
      if (at < 0) break;
      const end = dex.indexOf(',', at + REGISTRANT_LOG_PREFIX.length);
      if (end < 0) break;
      registered.add(dex.toString('latin1', at + REGISTRANT_LOG_PREFIX.length, end));
      from = end + 1;
    }
  }
  return { dexCount: dexNames.length, registrantPresent, registered: [...registered].sort() };
}
