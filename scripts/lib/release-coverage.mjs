/**
 * **发布前覆盖矩阵的判据库**（纯函数 · 零 I/O ⇒ ⇒ 自检能喂合成夹具）
 * ===========================================================================
 *
 * ## 它守的是什么
 *
 * ⚠️ **病**：「仓里有这个测试文件」**不等于**「它被跑过」；「这个功能有测试」
 *   **不等于**「这条测试碰到用户路径」。⇒ ⇒ 发布前那道闸如果只数「有没有测试文件」，
 *   它证明的是**文件存在**，不是**功能正常**。
 *
 * ⇒ ⇒ 这里把「每个功能都有端到端自动化覆盖」变成**可判定的四档**：
 *   **已覆盖／有但不对／空／需真机** ⇒ ⇒ 每档都要**指名道姓**到文件。
 *
 * ## 四条红线（**判红**）
 *
 *   **R1 · 矩阵条目缺证据** —— 标「已覆盖」却**没有一条证据文件**
 *     ⇒ ⇒ 「有测试」这句话是空的 ⇒ ⇒ 判红。
 *
 *   **R2 · 证据文件不存在** —— 证据指向的文件在盘上**没有**
 *     ⇒ ⇒ 矩阵过期了（文件被改名／删了）⇒ ⇒ 判红。
 *     ⚠️ 这一条同时抓「矩阵写的是**曾经**有」。
 *
 *   **R3 · 真机档混进普通 CI** —— 标「需真机」的条目**不许**出现在
 *     「普通 CI 那一档绿」的读数里 ⇒ ⇒ 混进去 = 把没验成的读成验过了。
 *     ⚠️ 真机档**单列分母**，不许被普通 CI 的绿吞掉。
 *
 *   **R4 · 「有但不对」缺处置** —— 标「有但不对」的条目必须写清
 *     **差在哪（gap 字段非空）** ⇒ ⇒ 否则「有但不对」是**没有信息**的标签。
 *
 * ## 「缺测判红」的口径（用户口径：发布前必须能判定功能正常）
 *
 * · **普通 CI 档**：只统计 means 里**不含** device/packaged 的条目
 *   ⇒ ⇒ 那些条目里，「空」与「有但不对」**都算缺口** ⇒ ⇒ 缺口进分母。
 * · **真机档**：单列，**不并进**普通 CI 的分母 ⇒ ⇒ 但真机档自己也有分母
 *   ⇒ ⇒ 「真机档 12 条 ｜ 真跑 0 条」本身就是一条要看的读数。
 *
 * ⚠️ **本闸不判「功能正不正常」** —— 那是测试跑出来的读数。
 *   本闸判的是「**发布前那道闸能不能判**」⇒ ⇒ 矩阵缺一格 = 判不了。
 *
 * ## 用法
 *
 *   node scripts/lib/release-coverage.mjs --self-test
 */
import { existsSync } from 'node:fs';

/** 四档状态（**字面量** ⇒ 拼错即判红）。 */
export const STATUSES = ['covered', 'wrong', 'empty', 'device'];

/** 覆盖手段（**字面量**）。 */
export const MEANS = ['gate', 'unit', 'e2e_ui', 'wdio', 'device', 'packaged'];

/**
 * 「真机档」＝ means 里含 device 或 packaged。
 * ⚠️ **只在这一处定义** ⇒ ⇒ 别的文件不许自己再判一遍。
 */
export function isDeviceTier(means) {
  return (means || []).some((m) => m === 'device' || m === 'packaged');
}

/**
 * 判据（纯函数）—— 吃矩阵，吐结论。
 *
 * @param {{features: object[]}} matrix
 * @param {{exists?: (p: string) => boolean}} [opts] 存在性判定（自检注入假判定器）
 * @returns {{violations: object[], ci: object, device: object}}
 */
export function judgeReleaseCoverage(matrix, opts) {
  const opts2 = opts || {};
  const exists = opts2.exists || existsSync;
  const features = (matrix && matrix.features) || [];
  const violations = [];

  const seenIds = new Set();
  for (const f of features) {
    const id = f.id || '(no id)';

    // ── 形状 ─────────────────────────────────────────────────────────
    if (!f.id) {
      violations.push({ rule: 'R0-shape', id, message: '条目缺 id' });
    } else if (seenIds.has(f.id)) {
      violations.push({ rule: 'R0-shape', id, message: '条目 id 重复 ⇒ ⇒ 矩阵有两条同一格' });
    } else {
      seenIds.add(f.id);
    }

    if (!STATUSES.includes(f.status)) {
      violations.push({
        rule: 'R0-shape', id,
        message: '状态不在四档内（' + STATUSES.join(' / ') + '）⇒ ⇒ 读到 "' + f.status + '"',
      });
      continue;
    }

    for (const m of f.means || []) {
      if (!MEANS.includes(m)) {
        violations.push({ rule: 'R0-shape', id, message: '覆盖手段不在名单内 ⇒ ⇒ "' + m + '"' });
      }
    }

    // ── R1 · 已覆盖必须有证据 ────────────────────────────────────────
    if (f.status === 'covered') {
      const ev = (f.evidence || []).filter(Boolean);
      if (ev.length === 0) {
        violations.push({
          rule: 'R1-covered-without-evidence', id,
          message: '标「已覆盖」却一条证据都没有 ⇒ ⇒ 「有测试」是空的',
        });
      }
    }

    // ── R2 · 证据文件必须在盘上 ──────────────────────────────────────
    for (const ev of f.evidence || []) {
      if (!exists(ev)) {
        violations.push({
          rule: 'R2-evidence-missing', id,
          message: '证据文件在盘上没有 ⇒ ⇒ 矩阵过期了：' + ev,
        });
      }
    }

    // ── R4 · 「有但不对」必须说清差在哪 ──────────────────────────────
    if (f.status === 'wrong' && !(f.gap || '').trim()) {
      violations.push({
        rule: 'R4-wrong-without-gap', id,
        message: '标「有但不对」却没写差在哪（gap 空）⇒ ⇒ 这个标签没有信息量',
      });
    }
    if (f.status === 'empty' && !(f.gap || '').trim()) {
      violations.push({
        rule: 'R4-empty-without-gap', id,
        message: '标「空」却没写缺口是什么 ⇒ ⇒ 缺口不许变成无名',
      });
    }

    // ── R3 · 真机档不许混进普通 CI ───────────────────────────────────
    const deviceTier = isDeviceTier(f.means);
    if (f.status === 'device' && !deviceTier) {
      violations.push({
        rule: 'R3-device-tier-mismatch', id,
        message: '标「需真机」但 means 里没有 device／packaged ⇒ ⇒ 这条真机档没被真机手段承重',
      });
    }
    if (f.status === 'covered' && deviceTier) {
      // 允许「已覆盖」但**只**被真机手段承重？那就名不副实 ⇒ ⇒ 判红。
      const nonDevice = (f.means || []).filter((m) => m !== 'device' && m !== 'packaged');
      if (nonDevice.length === 0) {
        violations.push({
          rule: 'R3-device-tier-mismatch', id,
          message: '标「已覆盖」却**只有**真机手段承重 ⇒ ⇒ 它是「需真机」，不是「已覆盖」',
        });
      }
    }
  }

  // ── 分母（两层，各自带分母）──────────────────────────────────────
  const ciEntries = features.filter((f) => !isDeviceTier(f.means));
  const deviceEntries = features.filter((f) => isDeviceTier(f.means));
  const countBy = (list, status) => list.filter((f) => f.status === status).length;

  const ci = {
    total: ciEntries.length,
    covered: countBy(ciEntries, 'covered'),
    wrong: countBy(ciEntries, 'wrong'),
    empty: countBy(ciEntries, 'empty'),
    // ⚠️ **缺口 ＝ 有但不对 ＋ 空** ⇒ ⇒ 「缺测判红」的分母就是它。
    gaps: countBy(ciEntries, 'wrong') + countBy(ciEntries, 'empty'),
  };
  const device = {
    total: deviceEntries.length,
    covered: countBy(deviceEntries, 'covered'),
    wrong: countBy(deviceEntries, 'wrong'),
    empty: countBy(deviceEntries, 'empty'),
  };

  return { violations, ci, device };
}
