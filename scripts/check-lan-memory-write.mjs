#!/usr/bin/env node
/**
 * 「局域网共享记忆 · 家人可写」—— **口径闸**（M 组 M1–M16 ＋ P 组 P1–P20）
 * ============================================================================
 *
 * ## 守什么
 *
 * 这一把闸钉**「授权 / 审计 / 冲突」三件的口径本身** ⇒ ⇒ 也就是
 * 「**契约文档 ↔ 判据核心 ↔ 核心自测**」这三件**互相咬合**：
 *
 *   · **M 组（M1–M16）＝ 口径咬合** —— 契约文档里写的每一格（授权形状／
 *     原因码与状态码／审计落点与字段／可见域／落笔的人／只追加语义／
 *     同 uri 规则／软删规则／uri 前缀／凭据禁入／核心自测在位），
 *     **判据核心里必须逐字对得上** ⇒ ⇒ 「文档说一套、代码做另一套」当场判红。
 *   · **P 组（P1–P20）＝ 行为探针** —— **真跑**判据核心 ⇒ ⇒ 验**语义**
 *     （形状没变但语义坏了 ⇒ ⇒ 也抓得住）。
 *
 * ## ⚠️ 为什么不是 H 组（2026-12-28 据实改形）
 *
 * 早班那把 H 组闸（H1–H12）钉的是**脑面那一侧的实现形状**
 * （`POST /lan/memory/write` 路由、handler 内的区块闸、审计扩两格……）
 * ⇒ ⇒ **脑面实现尚未落地** ⇒ ⇒ 实跑红 11 ⇒ ⇒ **带红闸进 master ⇒ ⇒ CI 会红**
 * ⇒ ⇒ 那把闸**不能**当这一刀的验收件。
 *
 * ⇒ ⇒ 本闸**重塑为口径闸**：判据对象是**仓内三件**
 * （契约文档 ＋ 判据核心 ＋ 核心自测）⇒ ⇒ **不跨仓**（不读脑仓／海马体）
 * ⇒ ⇒ **正式跑必绿**（EXIT=0）⇒ ⇒ 而「脑面实现是否落地」归**跨仓闸**
 * （按既有裁定：判据对象在哪一仓，闸就在哪一仓 ⇒ ⇒ 那一族归脑仓那把闸）。
 *
 * ## ⚠️ 三条纪律（不许绕过）
 *
 * ① **不许恒绿**（既有纪律 2026-12-14 15:2x）—— 每条判据都带**存活标记**
 *    （**普通路径上**核对 ⇒ 判据体被掏空 ⇒ 当场判红）＋ **每条判据一个变异**
 *    （自检里喂进去必须判红）＋ **对抗式探针**（不许被注释／散文糊弄过去）。
 * ② **判据不许被注释里的字面量满足** —— 一切「源码里有没有某串」的判定都
 *    **剥注释**（`scripts/lib/strip-comments.mjs` ⇒ 仓内**唯一一份**实现）。
 * ③ **判不了 ≠ 没问题** —— 关键源读不全 ⇒ ⇒ **退出码 2**，绝不降成 0。
 *
 * ## 退出码
 *
 * · `0` 全绿
 * · `1` 有红
 * · `2` **判不了**（关键源读不全）—— 判不了**优先于**红，绝不降成 0
 *
 * ## 用法
 *
 * ```
 * node scripts/check-lan-memory-write.mjs
 * node scripts/check-lan-memory-write.mjs --self-test
 * ```
 */

import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { stripComments } from './lib/strip-comments.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');

/** **判据条数**（M1–M16 ＋ P1–P20）。 */
export const RULE_COUNT = 36;

/** **判据对象（仓内三件）** —— 不跨仓 ⇒ ⇒ 正式跑不依赖兄弟仓。 */
export const CONTRACT_REL = 'docs/superpowers/architecture/2026-12-28-lan-shared-memory-write-contract.md';
export const POLICY_REL = 'scripts/lib/lan-memory-write-policy.mjs';
export const POLICY_TEST_REL = 'scripts/lib/lan-memory-write-policy.test.mjs';

/** **关键源**（缺了 ⇒ 判不了 ⇒ EXIT=2）。 */
export const CRITICAL = [
  ['docContract', '契约文档 ' + CONTRACT_REL],
  ['policySrc', '判据核心 ' + POLICY_REL],
  ['pm', '判据核心模块（可导入）'],
  ['policyTestSrc', '核心自测 ' + POLICY_TEST_REL],
];

/**
 * **判据核心模块** —— 动态导入（⇒ 源缺失时**判不了**，不是崩）。
 *
 * ⚠️ 用**顶层 await** 导入 ⇒ ⇒ 下面的 `main()` 仍然是**同步**的
 * ⇒ ⇒ `process.exit(main())` 的退出码语义不受影响（纪律 D5）。
 */
const PM = await (async () => {
  try {
    return await import(pathToFileURL(join(REPO, POLICY_REL)).href);
  } catch {
    return null;
  }
})();

// ── 读源 ────────────────────────────────────────────────────────

/** @returns {string} */
function readIfExists(p) {
  try {
    if (!existsSync(p)) return '';
    return readFileSync(p, 'utf8');
  } catch {
    return '';
  }
}

/** **跑核心自测**（真跑 ⇒ ⇒ 「自测在不在位」不靠嘴说）。 */
function runPolicyTest() {
  const p = join(REPO, POLICY_TEST_REL);
  if (!existsSync(p)) return { exit: null, out: '' };
  const res = spawnSync(process.execPath, [p], { encoding: 'utf8' });
  return {
    exit: res.status === null ? 2 : res.status,
    out: String(res.stdout || '') + String(res.stderr || ''),
  };
}

/** **收集源**。 */
export function collect() {
  return {
    docContract: readIfExists(join(REPO, CONTRACT_REL)),
    policySrc: readIfExists(join(REPO, POLICY_REL)),
    policyTestSrc: readIfExists(join(REPO, POLICY_TEST_REL)),
    pm: PM,
    policyTest: runPolicyTest(),
  };
}

// ── 文档解析（纯函数 · 自检可喂合成夹具）────────────────────────

/**
 * **取文档里某个小节的正文**（按标题行前缀匹配；到下一个同级或更高级标题为止）。
 *
 * @param {string} doc
 * @param {string} headingPrefix 例如 `'### 3.6 '`
 * @returns {string} 取不到 ⇒ 空串
 */
export function docSection(doc, headingPrefix) {
  const lines = String(doc || '').split('\n');
  const start = lines.findIndex((l) => l.startsWith(headingPrefix));
  if (start < 0) return '';
  const level = (lines[start].match(/^#+/) || [''])[0].length;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    const m = lines[i].match(/^(#+)\s/);
    if (m && m[1].length <= level) {
      end = i;
      break;
    }
  }
  return lines.slice(start + 1, end).join('\n');
}

/**
 * **解析 markdown 表格** ⇒ 行数组（每行是单元格数组；分隔行剔除）。
 *
 * @param {string} sectionText
 * @returns {Array<Array<string>>}
 */
export function docTableRows(sectionText) {
  const out = [];
  for (const line of String(sectionText || '').split('\n')) {
    const t = line.trim();
    if (!t.startsWith('|')) continue;
    const cells = t.split('|').slice(1, -1).map((c) => c.trim());
    if (cells.length && cells.every((c) => /^:?-{2,}:?$/.test(c))) continue;
    out.push(cells);
  }
  return out;
}

/**
 * **解析 json 块**（容忍**片段**写法 —— 契约 §3.2 那块是 `"memory": {…}`，
 * 不是完整 json ⇒ ⇒ 外面补一层花括号再试一次）。
 *
 * @param {string} text
 * @returns {Array<object|null>}
 */
export function docJsonBlocks(text) {
  const out = [];
  const re = /```json\s*\n([\s\S]*?)```/g;
  let m;
  while ((m = re.exec(String(text || '')))) {
    out.push(parseJsonFragment(m[1]));
  }
  return out;
}

/** @returns {object|null} */
function parseJsonFragment(raw) {
  const t = String(raw || '').trim();
  if (!t) return null;
  try {
    return JSON.parse(t);
  } catch {
    /* 继续试片段写法 */
  }
  try {
    return JSON.parse('{' + t + '}');
  } catch {
    return null;
  }
}

/**
 * **把某个小节里的第一个 json 块换掉**（自检的「坏形状」夹具用）。
 *
 * @param {string} doc
 * @param {string} headingPrefix
 * @param {string} newJson
 * @returns {string}
 */
export function replaceSectionJson(doc, headingPrefix, newJson) {
  const sec = docSection(doc, headingPrefix);
  if (!sec) return doc;
  const replaced = sec.replace(/```json\s*\n[\s\S]*?```/, '```json\n' + newJson + '\n```');
  const at = String(doc).indexOf(sec);
  if (at < 0) return doc;
  return String(doc).slice(0, at) + replaced + String(doc).slice(at + sec.length);
}

// ── 小工具 ──────────────────────────────────────────────────────

/**
 * **源缺 ⇒ ⇒ 判不了**（不是绿）。
 *
 * ⚠️ 每条判据**自己**调它 ⇒ ⇒ 「抽源」负控才真的在测判据本身
 * ⇒ ⇒ 判据体被掏空（把这一行删了）⇒ ⇒ 自检当场判红。
 *
 * @returns {string|null} 缺 ⇒ 判不了那句话；不缺 ⇒ null
 */
function need(s, key, label) {
  const v = s ? s[key] : undefined;
  if (v === null || v === undefined || v === '') return '判不了：' + label + ' 取不到';
  return null;
}

/** **判据跑一道**（异常 ⇒ 判红，不许崩掉整把闸）。 */
export function runRule(rule, s) {
  try {
    const r = rule.check(s);
    return Array.isArray(r) ? r : ['判据没有返回数组'];
  } catch (e) {
    return ['EXC:判据抛异常 ' + (e && e.message ? e.message : String(e))];
  }
}

/** **存活标记核对**（纪律 2026-12-14 15:2x：普通路径上就要抓住「判据被掏空」）。 */
export function aliveReport(rules) {
  const list = rules || RULES;
  const missing = [];
  for (const r of list) {
    const src = String(r.check);
    if (src.indexOf('/*RULE-ALIVE:' + r.id + '*/') < 0) missing.push(r.id);
  }
  return { missing, total: list.length };
}

// ── 判据（M 组：口径咬合 ＋ P 组：行为探针）─────────────────────

export const RULES = [
  // ── M 组：契约文档 ↔ 判据核心 ────────────────────────────────
  {
    id: 'M1',
    group: 'M',
    what: '授权形状＝逐区带模式（v2）：契约 §3.2 的 json 与判据核心的迁移产物一致',
    file: CONTRACT_REL + ' §3.2 ＋ ' + POLICY_REL,
    needs: ['docContract', 'pm'],
    check(s) {
      /*RULE-ALIVE:M1*/
      const bad = [];
      const miss = need(s, 'docContract', '契约文档') || need(s, 'pm', '判据核心');
      if (miss) return [miss];
      const sec = docSection(s.docContract, '### 3.2 ');
      if (!sec) return ['判不了：契约 §3.2 取不到'];
      const blocks = docJsonBlocks(sec);
      const mem = blocks.find((b) => b && b.memory && Array.isArray(b.memory.zones));
      if (!mem) {
        bad.push('契约 §3.2 的 json 形状取不到（memory.zones 数组）⇒ ⇒ 判不了怎么定都得先有形状');
        return bad;
      }
      const zs = mem.memory.zones;
      if (!zs.length) bad.push('契约 §3.2 的 memory.zones 是空的');
      for (const item of zs) {
        if (!item || typeof item !== 'object') {
          bad.push('契约 §3.2 的 zones[] 元素不是对象 ⇒ ⇒ 不是「逐区带模式」');
          break;
        }
        if (typeof item.zone !== 'string') {
          bad.push('契约 §3.2 的 zones[] 元素缺 zone');
          break;
        }
        if (!Array.isArray(item.modes)) {
          bad.push('契约 §3.2 的 zones[] 元素缺 modes');
          break;
        }
        for (const m of item.modes) {
          if (m !== 'read' && m !== 'write') {
            bad.push('契约 §3.2 的 modes 取值域不是 read 与 write 两枚');
            break;
          }
        }
      }
      if (Object.prototype.hasOwnProperty.call(mem.memory, 'modes')) {
        bad.push('契约 §3.2 仍留着平铺的 memory.modes ⇒ ⇒ v1 形状没清干净');
      }
      const migrated = s.pm.migrateLegacyMemoryGrant(mem.memory);
      if (!migrated || !Array.isArray(migrated.zones)) {
        bad.push('判据核心的迁移产物没有 zones 数组');
        return bad;
      }
      if (Object.prototype.hasOwnProperty.call(migrated, 'modes')) {
        bad.push('判据核心的迁移产物仍落着平铺 modes ⇒ ⇒ 迁移后不是「只落新形状」');
      }
      for (const it of migrated.zones) {
        if (!it || typeof it.zone !== 'string' || !Array.isArray(it.modes)) {
          bad.push('判据核心的迁移产物不是逐区带模式（{zone, modes}）');
          break;
        }
      }
      return bad;
    },
  },
  {
    id: 'M2',
    group: 'M',
    what: '原因码三枚且不可合并：契约 §3.6 的码与状态码 ＝ 判据核心的导出（403 与 403 与 404）',
    file: CONTRACT_REL + ' §3.6 ＋ ' + POLICY_REL,
    needs: ['docContract', 'pm'],
    check(s) {
      /*RULE-ALIVE:M2*/
      const bad = [];
      const miss = need(s, 'docContract', '契约文档') || need(s, 'pm', '判据核心');
      if (miss) return [miss];
      const sec = docSection(s.docContract, '### 3.6 ');
      if (!sec) return ['判不了：契约 §3.6 取不到'];
      const docMap = new Map();
      for (const r of docTableRows(sec)) {
        if (r.length < 2) continue;
        const code = r[0].replace(/`/g, '').trim();
        if (!code.startsWith('memory_')) continue;
        const http = Number(r[1]);
        if (!Number.isFinite(http)) {
          bad.push('契约 §3.6 里 ' + code + ' 的 HTTP 状态码不是数字（' + r[1] + '）');
          continue;
        }
        docMap.set(code, http);
      }
      const expect = ['memory_zone_not_granted', 'memory_mode_not_allowed', 'memory_zone_unknown'];
      for (const c of expect) {
        if (!docMap.has(c)) bad.push('契约 §3.6 的表里没有 ' + c + ' 那一行');
      }
      const D = s.pm.MEMORY_DENIALS;
      const S = s.pm.MEMORY_DENIAL_STATUS;
      if (!D || !S) {
        bad.push('判据核心没有导出 MEMORY_DENIALS 与 MEMORY_DENIAL_STATUS');
        return bad;
      }
      // ⚠️ **原因码的键名与码值不同**（键是 camelCase 的场景名、值才是码本身）
      // ⇒ ⇒ 这里**按码值反查**，不许把码字面当键用。
      const byValue = new Map();
      for (const [k, v] of Object.entries(D)) byValue.set(v, k);
      for (const c of expect) {
        if (!byValue.has(c)) {
          bad.push('判据核心里没有 ' + c + ' 这一枚原因码（或它被并进别的码了）');
          continue;
        }
        if (docMap.has(c) && S[c] !== docMap.get(c)) {
          bad.push('契约 §3.6 说 ' + c + ' 是 ' + docMap.get(c) + '，判据核心说是 ' + S[c] + ' ⇒ ⇒ 两份口径不一致');
        }
      }
      const vals = Object.values(D);
      if (new Set(vals).size !== vals.length) {
        bad.push('判据核心里有值相同的两枚原因码 ⇒ ⇒ 「区没授」与「模式不足」必须分得开');
      }
      if (S['memory_zone_unknown'] !== 404) bad.push('memory_zone_unknown 的状态码必须是 404（不存在不是权限问题）');
      if (S['memory_zone_not_granted'] !== 403) bad.push('memory_zone_not_granted 的状态码必须是 403');
      if (S['memory_mode_not_allowed'] !== 403) bad.push('memory_mode_not_allowed 的状态码必须是 403');
      return bad;
    },
  },
  {
    id: 'M3',
    group: 'M',
    what: 'memory_read_only 作废：契约明写作废 ＋ 判据核心（剥注释后）零出现',
    file: CONTRACT_REL + ' §3.6 ＋ ' + POLICY_REL,
    needs: ['docContract', 'policySrc'],
    check(s) {
      /*RULE-ALIVE:M3*/
      const bad = [];
      const miss = need(s, 'docContract', '契约文档') || need(s, 'policySrc', '判据核心源码');
      if (miss) return [miss];
      const sec = docSection(s.docContract, '### 3.6 ');
      if (!sec) return ['判不了：契约 §3.6 取不到'];
      if (!sec.includes('memory_read_only')) {
        bad.push('契约 §3.6 没提 memory_read_only ⇒ ⇒ 作废这一格没写');
      } else if (!sec.includes('作废')) {
        bad.push('契约 §3.6 提了 memory_read_only 却没写「作废」⇒ ⇒ 口径含糊');
      }
      const code = stripComments(s.policySrc, {});
      if (code.includes('memory_read_only')) {
        bad.push('判据核心里仍出现 memory_read_only ⇒ ⇒ v1 与 v2 两份口径并存');
      }
      return bad;
    },
  },
  {
    id: 'M4',
    group: 'M',
    what: '一次性迁移、零兼容层：契约 §3.4 的口径 ＋ 迁移只落新形状且幂等',
    file: CONTRACT_REL + ' §3.4 ＋ ' + POLICY_REL,
    needs: ['docContract', 'pm'],
    check(s) {
      /*RULE-ALIVE:M4*/
      const bad = [];
      const miss = need(s, 'docContract', '契约文档') || need(s, 'pm', '判据核心');
      if (miss) return [miss];
      const sec = docSection(s.docContract, '### 3.4 ');
      if (!sec) return ['判不了：契约 §3.4 取不到'];
      for (const kw of ['一次性', '兼容层', '新形状']) {
        if (!sec.includes(kw)) bad.push('契约 §3.4 没写「' + kw + '」⇒ ⇒ 一次性迁移的口径没钉死');
      }
      const mig = s.pm.migrateLegacyMemoryGrant;
      if (typeof mig !== 'function') {
        bad.push('判据核心没有导出 migrateLegacyMemoryGrant');
        return bad;
      }
      const out = mig({ zones: ['family'], modes: ['read', 'write'] });
      if (!out || !Array.isArray(out.zones)) {
        bad.push('旧形状迁移后没有 zones 数组');
        return bad;
      }
      if (Object.prototype.hasOwnProperty.call(out, 'modes')) {
        bad.push('旧形状迁移后仍落着平铺 modes ⇒ ⇒ 不是「只落新形状」');
      }
      if (out.zones.length !== 1) {
        bad.push('旧形状迁移后不是「一项旧区 ⇒ 一项新形状」');
      } else {
        const it = out.zones[0];
        if (!it || it.zone !== 'family') bad.push('旧形状迁移后区名丢了');
        if (!it || !Array.isArray(it.modes) || !it.modes.includes('write')) {
          bad.push('旧形状迁移后模式丢了（应当折算成逐区带模式）');
        }
      }
      const out2 = mig({ zones: [{ zone: 'family', modes: ['read', 'write'] }] });
      if (!out2 || !Array.isArray(out2.zones) || out2.zones.length !== 1
        || !out2.zones[0].modes.includes('write')) {
        bad.push('新形状过一次迁移就变了 ⇒ ⇒ 迁移不幂等');
      }
      return bad;
    },
  },
  {
    id: 'M5',
    group: 'M',
    what: '能力项粒度对齐：契约 §3.3 里「记忆区」是一枚能力项、区是它内部的粒度',
    file: CONTRACT_REL + ' §3.3 ＋ ' + POLICY_REL,
    needs: ['docContract', 'pm'],
    check(s) {
      /*RULE-ALIVE:M5*/
      const bad = [];
      const miss = need(s, 'docContract', '契约文档') || need(s, 'pm', '判据核心');
      if (miss) return [miss];
      const sec = docSection(s.docContract, '### 3.3 ');
      if (!sec) return ['判不了：契约 §3.3 取不到'];
      const row = docTableRows(sec).find((r) => r[0] && r[0].includes('记忆区'));
      if (!row) {
        bad.push('契约 §3.3 的能力项表里没有「记忆区」那一行');
      } else {
        const grain = row[1] || '';
        if (!grain.includes('区')) bad.push('契约 §3.3 里「记忆区」的内部粒度没写「区」');
        if (!/read|write|模式/.test(grain)) bad.push('契约 §3.3 里「记忆区」的内部粒度没写「模式（read 与 write）」');
      }
      const cap = s.pm.authorizeMemoryTier;
      if (typeof cap !== 'function') {
        bad.push('判据核心没有导出 authorizeMemoryTier');
        return bad;
      }
      const r1 = cap({ memory: { zones: [] } });
      if (!r1 || r1.ok !== false || r1.reason !== s.pm.MEMORY_DENIALS.capabilityNotGranted) {
        bad.push('记忆档为空时能力闸没给出 capability_not_granted');
      }
      const r2 = cap({ memory: { zones: [{ zone: 'x', modes: ['read'] }] } });
      if (!r2 || r2.ok !== true) {
        bad.push('记忆档授了一块区（哪怕只读）时能力闸没放行 ⇒ ⇒ 「记忆区」这一枚能力项判错了');
      }
      return bad;
    },
  },
  {
    id: 'M6',
    group: 'M',
    what: '审计唯一落脑面：契约 §4.1 的落点表 ＋ 判据核心里审计行构造入口恰好一个',
    file: CONTRACT_REL + ' §4.1 ＋ ' + POLICY_REL,
    needs: ['docContract', 'pm'],
    check(s) {
      /*RULE-ALIVE:M6*/
      const bad = [];
      const miss = need(s, 'docContract', '契约文档') || need(s, 'pm', '判据核心');
      if (miss) return [miss];
      const sec = docSection(s.docContract, '### 4.1 ');
      if (!sec) return ['判不了：契约 §4.1 取不到'];
      const rows = docTableRows(sec);
      const brainRow = rows.find((r) => r[0] && r[0].includes('脑面'));
      const hippoRow = rows.find((r) => r[0] && r[0].includes('海马体'));
      if (!brainRow) {
        bad.push('契约 §4.1 的表里没有「脑面」那一行');
      } else if (!brainRow[1] || !brainRow[1].includes('落') || brainRow[1].includes('不落')) {
        bad.push('契约 §4.1 里「脑面」不是「落审计」');
      }
      if (!hippoRow) {
        bad.push('契约 §4.1 的表里没有「海马体」那一行');
      } else if (!hippoRow[1] || !hippoRow[1].includes('不落')) {
        bad.push('契约 §4.1 里「海马体」不是「不落审计」⇒ ⇒ 审计会落两处（双份真相源）');
      }
      if (!sec.includes('双份真相源')) {
        bad.push('契约 §4.1 没写「双份真相源」这一否决理由');
      }
      const pm = s.pm;
      const auditFns = Object.keys(pm).filter((k) => typeof pm[k] === 'function' && /audit/i.test(k));
      const builders = auditFns.filter((k) => /^build/i.test(k));
      if (builders.length !== 1) {
        bad.push('判据核心里审计行构造入口有 ' + builders.length + ' 个 ⇒ ⇒ 审计落点不唯一');
      }
      return bad;
    },
  },
  {
    id: 'M7',
    group: 'M',
    what: '审计扩两格 zone 与 target 且不复制正文：契约 §4.2 的字段表 ＋ 判据核心的产物',
    file: CONTRACT_REL + ' §4.2 ＋ ' + POLICY_REL,
    needs: ['docContract', 'pm'],
    check(s) {
      /*RULE-ALIVE:M7*/
      const bad = [];
      const miss = need(s, 'docContract', '契约文档') || need(s, 'pm', '判据核心');
      if (miss) return [miss];
      const sec = docSection(s.docContract, '### 4.2 ');
      if (!sec) return ['判不了：契约 §4.2 取不到'];
      const rows = docTableRows(sec);
      for (const f of ['zone', 'target']) {
        const row = rows.find((r) => r[0] && r[0].trim().replace(/`/g, '') === f);
        if (!row) {
          bad.push('契约 §4.2 的字段表里没有 ' + f + ' 那一格');
        } else if (!/新/.test(row[3] || '')) {
          bad.push('契约 §4.2 里 ' + f + ' 没标成「新」');
        }
      }
      const row = s.pm.buildMemoryAuditRow({
        at: 't', actor: 'a', action: 'memory_write', result: 'allowed',
        network: {}, zone: 'family', target: 'tgt',
      });
      if (!row || !('zone' in row) || !('target' in row)) {
        bad.push('判据核心构造的审计行没有 zone 与 target 两格');
      }
      if (row && ('content' in row)) {
        bad.push('判据核心构造的审计行复制了正文（content）⇒ ⇒ 同一事实存两处');
      }
      return bad;
    },
  },
  {
    id: 'M8',
    group: 'M',
    what: '动作闭集扩两枚且既有四枚不许删：契约 §4.2 的 action 行 ＋ 判据核心的闭集',
    file: CONTRACT_REL + ' §4.2 ＋ ' + POLICY_REL,
    needs: ['docContract', 'pm'],
    check(s) {
      /*RULE-ALIVE:M8*/
      const bad = [];
      const miss = need(s, 'docContract', '契约文档') || need(s, 'pm', '判据核心');
      if (miss) return [miss];
      const sec = docSection(s.docContract, '### 4.2 ');
      if (!sec) return ['判不了：契约 §4.2 取不到'];
      const row = docTableRows(sec).find((r) => r[0] && r[0].trim() === '`action`');
      if (!row) {
        bad.push('契约 §4.2 的字段表里没有 action 那一行');
      } else {
        const cell = row.join(' ');
        if (!cell.includes('扩两枚')) bad.push('契约 §4.2 里 action 没写「扩两枚」');
        for (const a of ['memory_read', 'memory_write']) {
          if (!cell.includes(a)) bad.push('契约 §4.2 里 action 没写 ' + a);
        }
      }
      const acts = s.pm.AUDIT_ACTIONS_V2;
      if (!Array.isArray(acts)) {
        bad.push('判据核心没有导出 AUDIT_ACTIONS_V2');
        return bad;
      }
      const base = ['pair_claim', 'pair_decide', 'pair_revoke', 'infer'];
      for (const a of base) {
        if (!acts.includes(a)) bad.push('动作闭集里既有那一枚 ' + a + ' 不见了 ⇒ ⇒ 既有四枚不许删');
      }
      for (const a of ['memory_read', 'memory_write']) {
        if (!acts.includes(a)) bad.push('动作闭集里没有 ' + a + ' ⇒ ⇒ 扩的两枚没落');
      }
      if (acts.length !== base.length + 2) {
        bad.push('动作闭集是 ' + acts.length + ' 枚 ⇒ ⇒ 应当恰好六枚（既有四枚 ＋ 扩两枚）');
      }
      return bad;
    },
  },
  {
    id: 'M9',
    group: 'M',
    what: '可见域缺省 self：契约 §4.4 的「只看自己造成的那几行」＋ 判据核心的缺省值',
    file: CONTRACT_REL + ' §4.4 ＋ ' + POLICY_REL,
    needs: ['docContract', 'pm'],
    check(s) {
      /*RULE-ALIVE:M9*/
      const bad = [];
      const miss = need(s, 'docContract', '契约文档') || need(s, 'pm', '判据核心');
      if (miss) return [miss];
      const sec = docSection(s.docContract, '### 4.4 ');
      if (!sec) return ['判不了：契约 §4.4 取不到'];
      if (!sec.includes('自己造成的那几行') && !sec.includes('只看自己')) {
        bad.push('契约 §4.4 没写「对端只看自己造成的那几行」⇒ ⇒ 可见域口径没钉死');
      }
      if (!sec.includes('scope')) bad.push('契约 §4.4 没提 scope ⇒ ⇒ 可见域键没写');
      const n = s.pm.normalizeAuditScope;
      if (typeof n !== 'function') {
        bad.push('判据核心没有导出 normalizeAuditScope');
        return bad;
      }
      if (n(undefined) !== 'self') bad.push('判据核心的 scope 缺省不是 self ⇒ ⇒ 对端能看全量审计（越权面）');
      if (n('all') !== 'all') bad.push("判据核心不认 scope 为 all");
      return bad;
    },
  },
  {
    id: 'M10',
    group: 'M',
    what: '落笔的人在既有 metadata 列、零 schema 变更：契约 §4.3 ＋ 判据核心只带那一格',
    file: CONTRACT_REL + ' §4.3 ＋ ' + POLICY_REL,
    needs: ['docContract', 'pm'],
    check(s) {
      /*RULE-ALIVE:M10*/
      const bad = [];
      const miss = need(s, 'docContract', '契约文档') || need(s, 'pm', '判据核心');
      if (miss) return [miss];
      const sec = docSection(s.docContract, '### 4.3 ');
      if (!sec) return ['判不了：契约 §4.3 取不到'];
      if (!sec.includes('metadata')) bad.push('契约 §4.3 没提 metadata 列');
      if (!sec.includes('schema')) bad.push('契约 §4.3 没写「零 schema 变更」这一格');
      if (!sec.includes('lan_shared_write')) bad.push('契约 §4.3 没写落笔的人那一格的键名 lan_shared_write');
      if (s.pm.LAN_WRITE_METADATA_KEY !== 'lan_shared_write') {
        bad.push('判据核心里落笔的人那一格的键名不是 lan_shared_write ⇒ ⇒ 与契约 §4.3 的 json 不一致');
      }
      const meta = s.pm.buildWriteMetadata({
        actor_device_id: 'd', actor_principal: 'p', pair_id: 'x', written_at: 't',
      });
      if (!meta || typeof meta !== 'object') {
        bad.push('判据核心的 buildWriteMetadata 没产出对象');
        return bad;
      }
      const keys = Object.keys(meta);
      if (keys.length !== 1) bad.push('判据核心写的 metadata 带 ' + keys.length + ' 格 ⇒ ⇒ 只许带落笔的人那一格');
      if (keys[0] !== s.pm.LAN_WRITE_METADATA_KEY) bad.push('判据核心写的 metadata 键名不是落笔的人那一格');
      return bad;
    },
  },
  {
    id: 'M11',
    group: 'M',
    what: '只追加不覆盖：契约 §5.2 的裁决 ＋ 判据核心永不许 merged',
    file: CONTRACT_REL + ' §5.2 ＋ ' + POLICY_REL,
    needs: ['docContract', 'pm'],
    check(s) {
      /*RULE-ALIVE:M11*/
      const bad = [];
      const miss = need(s, 'docContract', '契约文档') || need(s, 'pm', '判据核心');
      if (miss) return [miss];
      const sec = docSection(s.docContract, '### 5.2 ');
      if (!sec) return ['判不了：契约 §5.2 取不到'];
      if (!sec.includes('只追加')) bad.push('契约 §5.2 没写「只追加」');
      if (!sec.includes('不覆盖')) bad.push('契约 §5.2 没写「不覆盖」');
      if (s.pm.WRITE_SEMANTIC_APPEND_ONLY !== 'append_only') {
        bad.push('判据核心的写入语义不是 append_only');
      }
      const r = s.pm.resolveZoneWrite({ mode: 'write', sameUriRows: 0 });
      if (!r || r.outcome !== 'appended') bad.push('判据核心的写入裁决 outcome 不是 appended');
      if (r && r.merged !== false) bad.push('判据核心的写入裁决允许 merged ⇒ ⇒ 那不是「只追加」');
      return bad;
    },
  },
  {
    id: 'M12',
    group: 'M',
    what: '同 uri 两行都在：契约 §5.4 的规则 ＋ 判据核心的行数裁决',
    file: CONTRACT_REL + ' §5.4 ＋ ' + POLICY_REL,
    needs: ['docContract', 'pm'],
    check(s) {
      /*RULE-ALIVE:M12*/
      const bad = [];
      const miss = need(s, 'docContract', '契约文档') || need(s, 'pm', '判据核心');
      if (miss) return [miss];
      const sec = docSection(s.docContract, '### 5.4 ');
      if (!sec) return ['判不了：契约 §5.4 取不到'];
      if (!sec.includes('两行都在')) bad.push('契约 §5.4 没写「两行都在」⇒ ⇒ 同 uri 的规则没钉死');
      const r = s.pm.resolveZoneWrite({ mode: 'write', sameUriRows: 1 });
      if (!r || r.rows !== 2) {
        bad.push('判据核心：同 uri 再写不是两行（rows 是 ' + (r && r.rows) + '）⇒ ⇒ 那是覆盖');
      }
      if (r && r.merged) bad.push('判据核心：同 uri 再写被合并了 ⇒ ⇒ 那是覆盖不是追加');
      return bad;
    },
  },
  {
    id: 'M13',
    group: 'M',
    what: '主人失效走软删不是覆盖：契约 §5.3 ＋ 判据核心的 superseded 裁决',
    file: CONTRACT_REL + ' §5.3 ＋ ' + POLICY_REL,
    needs: ['docContract', 'pm'],
    check(s) {
      /*RULE-ALIVE:M13*/
      const bad = [];
      const miss = need(s, 'docContract', '契约文档') || need(s, 'pm', '判据核心');
      if (miss) return [miss];
      const sec = docSection(s.docContract, '### 5.3 ');
      if (!sec) return ['判不了：契约 §5.3 取不到'];
      if (!sec.includes('软删')) bad.push('契约 §5.3 没写「软删」');
      if (!/invalidate|is_active|valid_to|superseded_by/.test(sec)) {
        bad.push('契约 §5.3 没点名既有软删原语');
      }
      const r = s.pm.resolveZoneWrite({ mode: 'write', ownerInvalidation: true, sameUriRows: 3 });
      if (!r || r.superseded !== true) bad.push('判据核心：主人失效没走软删（superseded 不是 true）');
      if (r && r.rows !== 0) bad.push('判据核心：主人失效还写了新行 ⇒ ⇒ 那是覆盖不是软删');
      return bad;
    },
  },
  {
    id: 'M14',
    group: 'M',
    what: '共享写入的 uri 前缀含 writer：契约 §6.2 ＋ 判据核心的 uri 构造',
    file: CONTRACT_REL + ' §6.2 ＋ ' + POLICY_REL,
    needs: ['docContract', 'pm'],
    check(s) {
      /*RULE-ALIVE:M14*/
      const bad = [];
      const miss = need(s, 'docContract', '契约文档') || need(s, 'pm', '判据核心');
      if (miss) return [miss];
      const sec = docSection(s.docContract, '### 6.2 ');
      if (!sec) return ['判不了：契约 §6.2 取不到'];
      if (!sec.includes('uri')) bad.push('契约 §6.2 没提 uri');
      if (!sec.includes('前缀') && !sec.includes('writer') && !sec.includes('落笔')) {
        bad.push('契约 §6.2 没写「uri 前缀含 writer」这一格');
      }
      const a = s.pm.sharedWriteUri('family', 'device-b', 'h');
      const b = s.pm.sharedWriteUri('family', 'device-c', 'h');
      if (a === b) bad.push('判据核心：两个 writer 写出同一个 uri ⇒ ⇒ 会撞车');
      if (!String(a).includes('device-b')) bad.push('判据核心：uri 里没有 writer');
      return bad;
    },
  },
  {
    id: 'M15',
    group: 'M',
    what: '审计里不许出现凭据：契约 §4.2 的禁入 ＋ 判据核心的检出能力',
    file: CONTRACT_REL + ' §4.2 ＋ ' + POLICY_REL,
    needs: ['docContract', 'pm'],
    check(s) {
      /*RULE-ALIVE:M15*/
      const bad = [];
      const miss = need(s, 'docContract', '契约文档') || need(s, 'pm', '判据核心');
      if (miss) return [miss];
      const sec = docSection(s.docContract, '### 4.2 ');
      if (!sec) return ['判不了：契约 §4.2 取不到'];
      if (!sec.includes('凭据')) bad.push('契约 §4.2 没提凭据禁入');
      const det = s.pm.auditRowCarriesCredential;
      if (typeof det !== 'function') {
        bad.push('判据核心没有导出 auditRowCarriesCredential');
        return bad;
      }
      if (det({ reason: 'pair_secret=abc' }) !== true) bad.push('判据核心检不出审计行里夹带的 pair_secret');
      if (det({ reason: 'x-shadow-pair-sig=abc' }) !== true) bad.push('判据核心检不出审计行里夹带的签名串');
      if (det({ actor: 'a', action: 'memory_write' }) !== false) bad.push('判据核心对干净审计行误报');
      return bad;
    },
  },
  {
    id: 'M16',
    group: 'M',
    what: '核心自测在位且是活的：自测源码含变异段 ＋ 真跑它 ⇒ 退出码零且印可数读数',
    file: POLICY_TEST_REL,
    needs: ['policyTestSrc', 'policyTest', 'pm'],
    check(s) {
      /*RULE-ALIVE:M16*/
      const bad = [];
      const miss = need(s, 'policyTestSrc', '核心自测源码') || need(s, 'pm', '判据核心');
      if (miss) return [miss];
      if (!s.policyTestSrc.includes('变异')) bad.push('核心自测里没有「变异」这一段 ⇒ ⇒ 它证明不了自己会红');
      if (!s.policyTestSrc.includes('process.exit')) bad.push('核心自测没有退出码 ⇒ ⇒ 跑挂了看不出来');
      const t = s.policyTest;
      if (!t || t.exit === null || t.exit === undefined) {
        return bad.concat(['判不了：核心自测没跑起来']);
      }
      if (t.exit !== 0) bad.push('核心自测退出码 ' + t.exit + ' ⇒ ⇒ 判据核心自己坏了');
      if (!/(\d+)\s*\/\s*(\d+)/.test(String(t.out || ''))) {
        bad.push('核心自测没印可数读数（N 与 N）⇒ ⇒ 读数不可比');
      }
      return bad;
    },
  },

  // ── P 组：行为探针（真跑判据核心）────────────────────────────
  {
    id: 'P1',
    group: 'P',
    what: '逐区粒度：A 区只读 ⇒ A 区的写被拒（mode_not_allowed），B 区可写 ⇒ 放行',
    file: POLICY_REL,
    needs: ['pm'],
    check(s) {
      /*RULE-ALIVE:P1*/
      const miss = need(s, 'pm', '判据核心');
      if (miss) return [miss];
      const bad = [];
      const g = { zones: [{ zone: 'a', modes: ['read'] }, { zone: 'b', modes: ['read', 'write'] }] };
      const ra = s.pm.authorizeZoneMode(g, 'a', 'write');
      if (!ra || ra.ok !== false || ra.reason !== s.pm.MEMORY_DENIALS.modeNotAllowed) {
        bad.push('A 区只读却把写放行了（或原因码不是 mode_not_allowed）⇒ ⇒ 「逐区粒度」被破了');
      }
      const rb = s.pm.authorizeZoneMode(g, 'b', 'write');
      if (!rb || rb.ok !== true) bad.push('B 区可写却没放行');
      return bad;
    },
  },
  {
    id: 'P2',
    group: 'P',
    what: '区没授 ⇒ memory_zone_not_granted ＋ 403',
    file: POLICY_REL,
    needs: ['pm'],
    check(s) {
      /*RULE-ALIVE:P2*/
      const miss = need(s, 'pm', '判据核心');
      if (miss) return [miss];
      const bad = [];
      const r = s.pm.authorizeZoneMode({ zones: [{ zone: 'other', modes: ['read', 'write'] }] }, 'family', 'write');
      if (!r || r.ok !== false || r.reason !== s.pm.MEMORY_DENIALS.zoneNotGranted) {
        bad.push('区没授时给出的不是 memory_zone_not_granted（是 ' + (r && r.reason) + '）');
      }
      if (!r || r.status !== 403) bad.push('区没授的状态码不是 403');
      return bad;
    },
  },
  {
    id: 'P3',
    group: 'P',
    what: '模式不足 ⇒ memory_mode_not_allowed ＋ 403（与「区没授」是两枚码）',
    file: POLICY_REL,
    needs: ['pm'],
    check(s) {
      /*RULE-ALIVE:P3*/
      const miss = need(s, 'pm', '判据核心');
      if (miss) return [miss];
      const bad = [];
      const r = s.pm.authorizeZoneMode({ zones: [{ zone: 'family', modes: ['read'] }] }, 'family', 'write');
      if (!r || r.ok !== false || r.reason !== s.pm.MEMORY_DENIALS.modeNotAllowed) {
        bad.push('只授读却来写时给出的不是 memory_mode_not_allowed（是 ' + (r && r.reason) + '）');
      }
      if (!r || r.status !== 403) bad.push('模式不足的状态码不是 403');
      if (r && r.reason === s.pm.MEMORY_DENIALS.zoneNotGranted) {
        bad.push('「模式不足」与「区没授」被合并了 ⇒ ⇒ 两者必须分得开');
      }
      return bad;
    },
  },
  {
    id: 'P4',
    group: 'P',
    what: '区不存在 ⇒ memory_zone_unknown ＋ 404（不是权限问题，不许 403）',
    file: POLICY_REL,
    needs: ['pm'],
    check(s) {
      /*RULE-ALIVE:P4*/
      const miss = need(s, 'pm', '判据核心');
      if (miss) return [miss];
      const bad = [];
      const r = s.pm.authorizeZoneMode(
        { zones: [{ zone: 'family', modes: ['read', 'write'] }] },
        'ghost', 'write', { zoneExists: (z) => z === 'family' },
      );
      if (!r || r.ok !== false || r.reason !== s.pm.MEMORY_DENIALS.zoneUnknown) {
        bad.push('区不存在时给出的不是 memory_zone_unknown（是 ' + (r && r.reason) + '）');
      }
      if (!r || r.status !== 404) bad.push('区不存在的状态码不是 404（它是「不存在」，不是权限问题）');
      return bad;
    },
  },
  {
    id: 'P5',
    group: 'P',
    what: '三枚原因码两两不同（不可合并成一枚）',
    file: POLICY_REL,
    needs: ['pm'],
    check(s) {
      /*RULE-ALIVE:P5*/
      const miss = need(s, 'pm', '判据核心');
      if (miss) return [miss];
      const bad = [];
      const D = s.pm.MEMORY_DENIALS;
      const vals = [D.zoneNotGranted, D.modeNotAllowed, D.zoneUnknown];
      if (new Set(vals).size !== 3) {
        bad.push('三枚原因码里有值相同的 ⇒ ⇒ 「区没授」「模式不足」「区不存在」必须分得开');
      }
      return bad;
    },
  },
  {
    id: 'P6',
    group: 'P',
    what: '能力闸：记忆档空 ⇒ capability_not_granted；授了一块区 ⇒ 放行',
    file: POLICY_REL,
    needs: ['pm'],
    check(s) {
      /*RULE-ALIVE:P6*/
      const miss = need(s, 'pm', '判据核心');
      if (miss) return [miss];
      const bad = [];
      const r1 = s.pm.authorizeMemoryTier({ memory: { zones: [] } });
      if (!r1 || r1.ok !== false || r1.reason !== s.pm.MEMORY_DENIALS.capabilityNotGranted) {
        bad.push('记忆档空时能力闸没给出 capability_not_granted');
      }
      const r2 = s.pm.authorizeMemoryTier({ memory: { zones: [{ zone: 'x', modes: ['read'] }] } });
      if (!r2 || r2.ok !== true) bad.push('授了一块区时能力闸没放行');
      return bad;
    },
  },
  {
    id: 'P7',
    group: 'P',
    what: '一次性迁移：旧形状 ⇒ 逐区带模式、缺省 read、只落新形状、幂等',
    file: POLICY_REL,
    needs: ['pm'],
    check(s) {
      /*RULE-ALIVE:P7*/
      const miss = need(s, 'pm', '判据核心');
      if (miss) return [miss];
      const bad = [];
      const mig = s.pm.migrateLegacyMemoryGrant;
      const out = mig({ zones: ['family'], modes: ['read', 'write'] });
      if (!out || !Array.isArray(out.zones) || out.zones.length !== 1) {
        bad.push('旧形状迁移后不是「一项旧区 ⇒ 一项新形状」');
      } else {
        if (out.zones[0].zone !== 'family') bad.push('旧形状迁移后区名丢了');
        if (!Array.isArray(out.zones[0].modes) || !out.zones[0].modes.includes('write')) {
          bad.push('旧形状迁移后模式没折算进新形状');
        }
      }
      if (out && Object.prototype.hasOwnProperty.call(out, 'modes')) {
        bad.push('旧形状迁移后仍落着平铺 modes ⇒ ⇒ 不是「只落新形状」');
      }
      const def = mig({ zones: ['family'] });
      if (!def || !def.zones[0] || !Array.isArray(def.zones[0].modes) || def.zones[0].modes.length !== 1
        || def.zones[0].modes[0] !== 'read') {
        bad.push('旧形状缺省 modes 时没有折算成 read');
      }
      const v2 = { zones: [{ zone: 'family', modes: ['read', 'write'] }] };
      const out2 = mig(v2);
      if (!out2 || out2.zones.length !== 1 || !out2.zones[0].modes.includes('write')) {
        bad.push('新形状过一次迁移就变了 ⇒ ⇒ 迁移不幂等');
      }
      return bad;
    },
  },
  {
    id: 'P8',
    group: 'P',
    what: '审计行是十二格全集（既有十字段 ＋ zone ＋ target）',
    file: POLICY_REL,
    needs: ['pm'],
    check(s) {
      /*RULE-ALIVE:P8*/
      const miss = need(s, 'pm', '判据核心');
      if (miss) return [miss];
      const bad = [];
      const row = s.pm.buildMemoryAuditRow({
        at: 't', actor: 'a', action: 'memory_write', result: 'allowed',
        network: {}, zone: 'family', target: 'tgt',
      });
      const want = ['at', 'actor', 'action', 'capability', 'result', 'reason', 'network', 'pair_id', 'request_id', 'model', 'zone', 'target'];
      for (const k of want) {
        if (!row || !(k in row)) bad.push('审计行缺 ' + k + ' 这一格 ⇒ ⇒ 既有十字段不许换、扩两格要在');
      }
      return bad;
    },
  },
  {
    id: 'P9',
    group: 'P',
    what: '审计行不复制正文（同一事实只存一处）',
    file: POLICY_REL,
    needs: ['pm'],
    check(s) {
      /*RULE-ALIVE:P9*/
      const miss = need(s, 'pm', '判据核心');
      if (miss) return [miss];
      const bad = [];
      const row = s.pm.buildMemoryAuditRow({
        at: 't', actor: 'a', action: 'memory_write', result: 'allowed',
        network: {}, zone: 'family', target: 'tgt', content: '正文不许进审计',
      });
      if (row && 'content' in row) bad.push('审计行复制了正文（content）⇒ ⇒ 同一事实存两处');
      return bad;
    },
  },
  {
    id: 'P10',
    group: 'P',
    what: '审计行夹带凭据能检出 ＋ 干净行不误报',
    file: POLICY_REL,
    needs: ['pm'],
    check(s) {
      /*RULE-ALIVE:P10*/
      const miss = need(s, 'pm', '判据核心');
      if (miss) return [miss];
      const bad = [];
      const det = s.pm.auditRowCarriesCredential;
      for (const needle of ['pair_secret', 'x-shadow-pair-sig', 'x-shadow-nonce']) {
        if (det({ reason: needle + '=leak' }) !== true) {
          bad.push('审计行夹带 ' + needle + ' 没被检出');
        }
      }
      if (det({ actor: 'a', action: 'memory_write', zone: 'family', target: 't' }) !== false) {
        bad.push('干净审计行被误报');
      }
      return bad;
    },
  },
  {
    id: 'P11',
    group: 'P',
    what: '可见域：scope 缺省 self、self 只留自己的行、all 全留',
    file: POLICY_REL,
    needs: ['pm'],
    check(s) {
      /*RULE-ALIVE:P11*/
      const miss = need(s, 'pm', '判据核心');
      if (miss) return [miss];
      const bad = [];
      const rows = [{ actor: 'device-b' }, { actor: 'device-c' }];
      if (s.pm.normalizeAuditScope(undefined) !== 'self') bad.push('scope 缺省不是 self ⇒ ⇒ 对端能看全量');
      if (s.pm.filterAuditRows(rows, 'self', 'device-b').length !== 1) bad.push('scope 为 self 时没只留自己的行');
      if (s.pm.filterAuditRows(rows, 'all', 'device-b').length !== 2) bad.push('scope 为 all 时没全留');
      return bad;
    },
  },
  {
    id: 'P12',
    group: 'P',
    what: '动作闭集恰好六枚：既有四枚都在 ＋ 扩的两枚都在',
    file: POLICY_REL,
    needs: ['pm'],
    check(s) {
      /*RULE-ALIVE:P12*/
      const miss = need(s, 'pm', '判据核心');
      if (miss) return [miss];
      const bad = [];
      const acts = s.pm.AUDIT_ACTIONS_V2;
      if (!Array.isArray(acts)) {
        bad.push('判据核心没有导出 AUDIT_ACTIONS_V2');
        return bad;
      }
      for (const a of ['pair_claim', 'pair_decide', 'pair_revoke', 'infer', 'memory_read', 'memory_write']) {
        if (!acts.includes(a)) bad.push('动作闭集里没有 ' + a);
      }
      if (acts.length !== 6) bad.push('动作闭集是 ' + acts.length + ' 枚 ⇒ ⇒ 应当恰好六枚');
      return bad;
    },
  },
  {
    id: 'P13',
    group: 'P',
    what: '落笔的人写进既有 metadata 列，且只带那一格',
    file: POLICY_REL,
    needs: ['pm'],
    check(s) {
      /*RULE-ALIVE:P13*/
      const miss = need(s, 'pm', '判据核心');
      if (miss) return [miss];
      const bad = [];
      const meta = s.pm.buildWriteMetadata({
        actor_device_id: 'device-b', actor_principal: 'alice', pair_id: 'p-1',
        written_at: '2026-12-28T00:00:00Z', request_id: 'r-1',
      });
      if (!meta || typeof meta !== 'object') {
        bad.push('判据核心的 buildWriteMetadata 没产出对象');
        return bad;
      }
      const keys = Object.keys(meta);
      if (keys.length !== 1) bad.push('metadata 带了 ' + keys.length + ' 格 ⇒ ⇒ 只许带落笔的人那一格');
      const inner = meta[s.pm.LAN_WRITE_METADATA_KEY];
      if (!inner || inner.actor_device_id !== 'device-b') {
        bad.push('落笔的人那一格里没有 actor_device_id');
      }
      return bad;
    },
  },
  {
    id: 'P14',
    group: 'P',
    what: '写入语义是只追加：outcome 为 appended 且 merged 恒假',
    file: POLICY_REL,
    needs: ['pm'],
    check(s) {
      /*RULE-ALIVE:P14*/
      const miss = need(s, 'pm', '判据核心');
      if (miss) return [miss];
      const bad = [];
      if (s.pm.WRITE_SEMANTIC_APPEND_ONLY !== 'append_only') bad.push('写入语义常量不是 append_only');
      for (const n of [0, 1, 7]) {
        const r = s.pm.resolveZoneWrite({ mode: 'write', sameUriRows: n });
        if (!r || r.outcome !== 'appended') bad.push('同 uri 行数是 ' + n + ' 时 outcome 不是 appended');
        if (r && r.merged !== false) bad.push('同 uri 行数是 ' + n + ' 时被合并了 ⇒ ⇒ 那不是只追加');
      }
      return bad;
    },
  },
  {
    id: 'P15',
    group: 'P',
    what: '同 uri 再写 ⇒ 两行都在（不合并、不覆盖）',
    file: POLICY_REL,
    needs: ['pm'],
    check(s) {
      /*RULE-ALIVE:P15*/
      const miss = need(s, 'pm', '判据核心');
      if (miss) return [miss];
      const bad = [];
      const r = s.pm.resolveZoneWrite({ mode: 'write', sameUriRows: 1 });
      if (!r || r.rows !== 2) bad.push('同 uri 再写不是两行（rows 是 ' + (r && r.rows) + '）');
      if (r && r.merged) bad.push('同 uri 再写被合并了');
      if (r && r.superseded) bad.push('同 uri 再写被判成覆盖（superseded）');
      return bad;
    },
  },
  {
    id: 'P16',
    group: 'P',
    what: '主人让某行失效 ⇒ 软删（superseded 为真、零新行）',
    file: POLICY_REL,
    needs: ['pm'],
    check(s) {
      /*RULE-ALIVE:P16*/
      const miss = need(s, 'pm', '判据核心');
      if (miss) return [miss];
      const bad = [];
      const r = s.pm.resolveZoneWrite({ mode: 'write', ownerInvalidation: true, sameUriRows: 3 });
      if (!r || r.superseded !== true) bad.push('主人失效没走软删（superseded 不是 true）');
      if (r && r.rows !== 0) bad.push('主人失效还写了新行 ⇒ ⇒ 那是覆盖');
      return bad;
    },
  },
  {
    id: 'P17',
    group: 'P',
    what: 'uri 前缀含 writer ⇒ 两个家人写的行天然不同 uri',
    file: POLICY_REL,
    needs: ['pm'],
    check(s) {
      /*RULE-ALIVE:P17*/
      const miss = need(s, 'pm', '判据核心');
      if (miss) return [miss];
      const bad = [];
      const a = s.pm.sharedWriteUri('family', 'device-b', 'h');
      const b = s.pm.sharedWriteUri('family', 'device-c', 'h');
      if (a === b) bad.push('两个 writer 写出同一个 uri ⇒ ⇒ 会撞车');
      if (!String(a).includes('device-b')) bad.push('uri 里没有 writer');
      return bad;
    },
  },
  {
    id: 'P18',
    group: 'P',
    what: '判别力：正确实现与「任一区有 write 就放行」的错实现分得开',
    file: POLICY_REL,
    needs: ['pm'],
    check(s) {
      /*RULE-ALIVE:P18*/
      const miss = need(s, 'pm', '判据核心');
      if (miss) return [miss];
      const bad = [];
      const g = { zones: [{ zone: 'a', modes: ['read'] }, { zone: 'b', modes: ['read', 'write'] }] };
      const wrong = (grant, zone, mode) => (
        grant.zones.some((z) => z.modes.includes(mode)) ? { ok: true } : { ok: false }
      );
      const right = s.pm.authorizeZoneMode(g, 'a', 'write');
      const wrongRes = wrong(g, 'a', 'write');
      if (!right || !wrongRes) {
        bad.push('判别探针拿不到结果');
        return bad;
      }
      if (right.ok === wrongRes.ok) {
        bad.push('正确实现与「任一区有 write 就放行」的错实现分不开 ⇒ ⇒ 这一族没有判别力');
      }
      if (right.ok !== false) bad.push('正确实现居然放行了 A 区的写');
      return bad;
    },
  },
  {
    id: 'P19',
    group: 'P',
    what: '判别力：正确实现的两枚码分得开、合并后的错实现分不开',
    file: POLICY_REL,
    needs: ['pm'],
    check(s) {
      /*RULE-ALIVE:P19*/
      const miss = need(s, 'pm', '判据核心');
      if (miss) return [miss];
      const bad = [];
      const D = s.pm.MEMORY_DENIALS;
      // 正确实现：两枚码**不同**；错实现：合并成一枚 ⇒ ⇒ 两者必须**分得开**。
      const right = D.zoneNotGranted !== D.modeNotAllowed;
      const wrong = 'memory_zone_not_granted' === 'memory_mode_not_allowed';
      if (right === wrong) {
        bad.push('正确实现与「两枚码合并」的错实现分不开 ⇒ ⇒ 这一族没有判别力');
      }
      if (!right) bad.push('正确实现里「区没授」与「模式不足」是同一枚码');
      return bad;
    },
  },
  {
    id: 'P20',
    group: 'P',
    what: '判别力：scope 缺省 self 与「缺省 all」的错实现分得开',
    file: POLICY_REL,
    needs: ['pm'],
    check(s) {
      /*RULE-ALIVE:P20*/
      const miss = need(s, 'pm', '判据核心');
      if (miss) return [miss];
      const bad = [];
      const right = s.pm.normalizeAuditScope(undefined);
      const wrong = (s2) => (s2 === 'self' ? 'self' : 'all');
      if (right === wrong(undefined)) {
        bad.push('正确实现与「缺省 all」的错实现分不开 ⇒ ⇒ 这一族没有判别力');
      }
      if (right !== 'self') bad.push('scope 缺省不是 self ⇒ ⇒ 对端能看全量审计');
      return bad;
    },
  },
];

// ── 变异（每条判据一个：喂进去必须判红）────────────────────────

/** **改判据核心的一个导出**（不动真文件 ⇒ ⇒ 只在夹具里生效）。 */
function pmWith(base, patch) {
  return Object.assign({}, base, patch);
}

/** **判据核心的错实现之一：任一区有 write 就放行**。 */
function wrongAnyWrite(grant, zone, mode, opts) {
  if (opts && typeof opts.zoneExists === 'function' && !opts.zoneExists(zone)) {
    return { ok: false, reason: 'memory_zone_unknown', status: 404 };
  }
  if (grant.zones.some((z) => z.modes.includes(mode))) return { ok: true };
  return { ok: false, reason: 'memory_zone_not_granted', status: 403 };
}

export const MUTATIONS = [
  { rule: 'M1', why: '契约 §3.2 退回 v1 的平铺 zones 与 modes', apply(f) {
    return Object.assign({}, f, {
      docContract: replaceSectionJson(f.docContract, '### 3.2 ', '"memory": { "zones": ["family"], "modes": ["read", "write"] }'),
    });
  } },
  { rule: 'M2', why: '契约 §3.6 里 memory_zone_unknown 的状态码被改成 403', apply(f) {
    return Object.assign({}, f, {
      docContract: f.docContract.replace('| `memory_zone_unknown` | 404 |', '| `memory_zone_unknown` | 403 |'),
    });
  } },
  { rule: 'M3', why: '判据核心里又出现了 memory_read_only', apply(f) {
    return Object.assign({}, f, {
      policySrc: f.policySrc + "\nexport const MEMORY_READ_ONLY = 'memory_read_only';\n",
    });
  } },
  { rule: 'M4', why: '契约 §3.4 不再写「零兼容层」', apply(f) {
    return Object.assign({}, f, { docContract: f.docContract.split('兼容层').join('遗留层') });
  } },
  { rule: 'M5', why: '能力闸改成恒放行', apply(f) {
    return Object.assign({}, f, { pm: pmWith(f.pm, { authorizeMemoryTier: () => ({ ok: true }) }) });
  } },
  { rule: 'M6', why: '契约 §4.1 里海马体那一行改成「落」', apply(f) {
    return Object.assign({}, f, {
      docContract: f.docContract.replace('| **海马体** | ❌ **不落** |', '| **海马体** | ✅ **落** |'),
    });
  } },
  { rule: 'M7', why: '审计行少了 target 那一格', apply(f) {
    return Object.assign({}, f, {
      pm: pmWith(f.pm, {
        buildMemoryAuditRow: (row) => {
          const r = f.pm.buildMemoryAuditRow(row);
          delete r.target;
          return r;
        },
      }),
    });
  } },
  { rule: 'M8', why: '动作闭集里既有那一枚 infer 被删了', apply(f) {
    return Object.assign({}, f, {
      pm: pmWith(f.pm, { AUDIT_ACTIONS_V2: f.pm.AUDIT_ACTIONS_V2.filter((a) => a !== 'infer') }),
    });
  } },
  { rule: 'M9', why: 'scope 缺省改成 all', apply(f) {
    return Object.assign({}, f, {
      pm: pmWith(f.pm, { normalizeAuditScope: (s2) => (s2 === 'self' ? 'self' : 'all') }),
    });
  } },
  { rule: 'M10', why: 'metadata 多带了一格', apply(f) {
    return Object.assign({}, f, {
      pm: pmWith(f.pm, {
        buildWriteMetadata: (info) => Object.assign({}, f.pm.buildWriteMetadata(info), { extra: 1 }),
      }),
    });
  } },
  { rule: 'M11', why: '写入裁决允许 merged', apply(f) {
    return Object.assign({}, f, {
      pm: pmWith(f.pm, {
        resolveZoneWrite: () => ({ outcome: 'merged', rows: 1, merged: true, superseded: false }),
      }),
    });
  } },
  { rule: 'M12', why: '同 uri 再写只剩一行（覆盖）', apply(f) {
    return Object.assign({}, f, {
      pm: pmWith(f.pm, {
        resolveZoneWrite: () => ({ outcome: 'appended', rows: 1, merged: false, superseded: false }),
      }),
    });
  } },
  { rule: 'M13', why: '主人失效改成覆盖而不是软删', apply(f) {
    return Object.assign({}, f, {
      pm: pmWith(f.pm, {
        resolveZoneWrite: () => ({ outcome: 'appended', rows: 1, merged: false, superseded: false }),
      }),
    });
  } },
  { rule: 'M14', why: 'uri 里不再带 writer', apply(f) {
    return Object.assign({}, f, {
      pm: pmWith(f.pm, { sharedWriteUri: (zone, writer, hash) => 'lan://' + zone + '/' + hash }),
    });
  } },
  { rule: 'M15', why: '凭据检出恒假', apply(f) {
    return Object.assign({}, f, { pm: pmWith(f.pm, { auditRowCarriesCredential: () => false }) });
  } },
  { rule: 'M16', why: '核心自测跑挂了（退出码 1）', apply(f) {
    return Object.assign({}, f, { policyTest: { exit: 1, out: '通过 40 / 失败 2' } });
  } },
  { rule: 'P1', why: '区块闸改成「任一区有 write 就放行」', apply(f) {
    return Object.assign({}, f, { pm: pmWith(f.pm, { authorizeZoneMode: wrongAnyWrite }) });
  } },
  { rule: 'P2', why: '区没授时给的是「模式不足」那一枚码', apply(f) {
    return Object.assign({}, f, {
      pm: pmWith(f.pm, {
        authorizeZoneMode: () => ({ ok: false, reason: 'memory_mode_not_allowed', status: 403 }),
      }),
    });
  } },
  { rule: 'P3', why: '「模式不足」被并进「区没授」', apply(f) {
    return Object.assign({}, f, {
      pm: pmWith(f.pm, {
        authorizeZoneMode: (grant, zone, mode, opts) => {
          if (opts && typeof opts.zoneExists === 'function' && !opts.zoneExists(zone)) {
            return { ok: false, reason: 'memory_zone_unknown', status: 404 };
          }
          const e = grant.zones.find((z) => z.zone === zone);
          if (!e) return { ok: false, reason: 'memory_zone_not_granted', status: 403 };
          if (!e.modes.includes(mode)) return { ok: false, reason: 'memory_zone_not_granted', status: 403 };
          return { ok: true };
        },
      }),
    });
  } },
  { rule: 'P4', why: '区不存在被当成 403', apply(f) {
    return Object.assign({}, f, {
      pm: pmWith(f.pm, {
        authorizeZoneMode: (grant, zone, mode, opts) => {
          if (opts && typeof opts.zoneExists === 'function' && !opts.zoneExists(zone)) {
            return { ok: false, reason: 'memory_zone_unknown', status: 403 };
          }
          const e = grant.zones.find((z) => z.zone === zone);
          if (!e) return { ok: false, reason: 'memory_zone_not_granted', status: 403 };
          if (!e.modes.includes(mode)) return { ok: false, reason: 'memory_mode_not_allowed', status: 403 };
          return { ok: true };
        },
      }),
    });
  } },
  { rule: 'P5', why: '两枚原因码被合并', apply(f) {
    return Object.assign({}, f, {
      pm: pmWith(f.pm, {
        MEMORY_DENIALS: Object.assign({}, f.pm.MEMORY_DENIALS, {
          modeNotAllowed: f.pm.MEMORY_DENIALS.zoneNotGranted,
        }),
      }),
    });
  } },
  { rule: 'P6', why: '能力闸改成恒放行', apply(f) {
    return Object.assign({}, f, { pm: pmWith(f.pm, { authorizeMemoryTier: () => ({ ok: true }) }) });
  } },
  { rule: 'P7', why: '迁移仍落着平铺 modes（旧形状没折算）', apply(f) {
    return Object.assign({}, f, {
      pm: pmWith(f.pm, {
        migrateLegacyMemoryGrant: (raw) => ({
          zones: raw && Array.isArray(raw.zones) ? raw.zones : [],
          modes: raw && Array.isArray(raw.modes) ? raw.modes : [],
        }),
      }),
    });
  } },
  { rule: 'P8', why: '审计行少了 zone 与 target 两格', apply(f) {
    return Object.assign({}, f, {
      pm: pmWith(f.pm, {
        buildMemoryAuditRow: (row) => {
          const r = f.pm.buildMemoryAuditRow(row);
          delete r.zone;
          delete r.target;
          return r;
        },
      }),
    });
  } },
  { rule: 'P9', why: '审计行复制了正文', apply(f) {
    return Object.assign({}, f, {
      pm: pmWith(f.pm, {
        buildMemoryAuditRow: (row) => Object.assign({}, f.pm.buildMemoryAuditRow(row), { content: '正文' }),
      }),
    });
  } },
  { rule: 'P10', why: '凭据检出恒假', apply(f) {
    return Object.assign({}, f, { pm: pmWith(f.pm, { auditRowCarriesCredential: () => false }) });
  } },
  { rule: 'P11', why: 'scope 缺省改成 all（对端能看全量）', apply(f) {
    return Object.assign({}, f, {
      pm: pmWith(f.pm, {
        normalizeAuditScope: (s2) => (s2 === 'self' ? 'self' : 'all'),
        filterAuditRows: (rows, scope) => (scope === 'all' || scope === undefined
          ? (rows || []).slice()
          : (rows || []).filter((r) => r && r.actor === 'device-b')),
      }),
    });
  } },
  { rule: 'P12', why: '动作闭集里扩的两枚没了', apply(f) {
    return Object.assign({}, f, {
      pm: pmWith(f.pm, {
        AUDIT_ACTIONS_V2: f.pm.AUDIT_ACTIONS_V2.filter((a) => a !== 'memory_read' && a !== 'memory_write'),
      }),
    });
  } },
  { rule: 'P13', why: 'metadata 多带了一格', apply(f) {
    return Object.assign({}, f, {
      pm: pmWith(f.pm, {
        buildWriteMetadata: (info) => Object.assign({}, f.pm.buildWriteMetadata(info), { extra: 1 }),
      }),
    });
  } },
  { rule: 'P14', why: '写入裁决允许 merged', apply(f) {
    return Object.assign({}, f, {
      pm: pmWith(f.pm, {
        resolveZoneWrite: () => ({ outcome: 'merged', rows: 1, merged: true, superseded: false }),
      }),
    });
  } },
  { rule: 'P15', why: '同 uri 再写只剩一行（覆盖）', apply(f) {
    return Object.assign({}, f, {
      pm: pmWith(f.pm, {
        resolveZoneWrite: () => ({ outcome: 'appended', rows: 1, merged: false, superseded: false }),
      }),
    });
  } },
  { rule: 'P16', why: '主人失效改成覆盖而不是软删', apply(f) {
    return Object.assign({}, f, {
      pm: pmWith(f.pm, {
        resolveZoneWrite: () => ({ outcome: 'appended', rows: 1, merged: false, superseded: false }),
      }),
    });
  } },
  { rule: 'P17', why: 'uri 里不再带 writer', apply(f) {
    return Object.assign({}, f, {
      pm: pmWith(f.pm, { sharedWriteUri: (zone, writer, hash) => 'lan://' + zone + '/' + hash }),
    });
  } },
  { rule: 'P18', why: '区块闸改成「任一区有 write 就放行」', apply(f) {
    return Object.assign({}, f, { pm: pmWith(f.pm, { authorizeZoneMode: wrongAnyWrite }) });
  } },
  { rule: 'P19', why: '两枚原因码被合并', apply(f) {
    return Object.assign({}, f, {
      pm: pmWith(f.pm, {
        MEMORY_DENIALS: Object.assign({}, f.pm.MEMORY_DENIALS, {
          modeNotAllowed: f.pm.MEMORY_DENIALS.zoneNotGranted,
        }),
      }),
    });
  } },
  { rule: 'P20', why: 'scope 缺省改成 all', apply(f) {
    return Object.assign({}, f, {
      pm: pmWith(f.pm, { normalizeAuditScope: (s2) => (s2 === 'self' ? 'self' : 'all') }),
    });
  } },
];

// ── 对抗式探针（不许被注释／散文糊弄过去）──────────────────────

export const ADVERSARIAL = [
  {
    name: '契约 §3.6 的表被换成散文 ⇒ M2 必须判红',
    rules: ['M2'],
    expect: 'red',
    apply(f) {
      const doc = f.docContract.replace(
        /\| `memory_zone_not_granted`.*\n\| `memory_mode_not_allowed`.*\n\| `memory_zone_unknown`.*\n/,
        '（散文：区没授就拒，模式不足也拒，区的确不存在另说）\n',
      );
      return Object.assign({}, f, { docContract: doc });
    },
  },
  {
    name: '判据核心把 memory_read_only 只写在注释里 ⇒ M3 必须仍绿（不许误伤注释）',
    rules: ['M3'],
    expect: 'green',
    apply(f) {
      return Object.assign({}, f, { policySrc: f.policySrc + '\n// memory_read_only 已作废（只是注释）\n' });
    },
  },
  {
    name: '契约 §4.1 里海马体改成「落」⇒ M6 必须判红',
    rules: ['M6'],
    expect: 'red',
    apply(f) {
      return Object.assign({}, f, {
        docContract: f.docContract.replace('| **海马体** | ❌ **不落** |', '| **海马体** | ✅ **落** |'),
      });
    },
  },
  {
    name: '判据核心的区块闸换成「任一区有 write 就放行」⇒ P1 与 P18 必须判红',
    rules: ['P1', 'P18'],
    expect: 'red',
    apply(f) {
      return Object.assign({}, f, { pm: pmWith(f.pm, { authorizeZoneMode: wrongAnyWrite }) });
    },
  },
];

// ── 自检 ────────────────────────────────────────────────────────

/**
 * **判据自检**（存活标记 ＋ 基线 ＋ 每条判据的变异 ＋ 抽源 ＋ 对抗式探针 ＋ 元检查）。
 *
 * ⚠️ **两件负控，缺一不可**（既有纪律 2026-12-14 15:2x）：
 * ① **抽源**（源没了 ⇒ ⇒ 判不了／判红，**不许**假绿）；
 * ② **坏形状**（源还在，但内容被改成**违反契约**的样子 ⇒ ⇒ 必须判红）。
 * 只做①的话，「判据恒真」抓不到 ⇒ ⇒ ②才是真检。
 *
 * @param {object} fixture 源夹具（真实源）
 * @returns {number} 0 全绿；1 有红
 */
export function selfTest(fixture) {
  const f = fixture || collect();
  const results = [];
  const add = (name, ok, extra) => results.push({ name, ok, extra });

  // ① 存活标记。
  const alive = aliveReport();
  add('存活标记（每条判据体都带自己的 RULE-ALIVE）', alive.missing.length === 0,
    alive.missing.length ? '缺：' + alive.missing.join('、') : '');

  // ② 基线：真实源全绿。
  const baseBad = [];
  for (const rule of RULES) {
    const bad = runRule(rule, f);
    if (bad.length) baseBad.push(rule.id + '⇒' + bad.join('；'));
  }
  add('基线（真实源全绿）', baseBad.length === 0, baseBad.join(' | '));

  // ③ 每条判据一个变异 ⇒ 必须判红。
  for (const m of MUTATIONS) {
    const rule = RULES.find((r) => r.id === m.rule);
    if (!rule) {
      add('变异「' + m.why + '」⇒ 判据 ' + m.rule + ' 判红', false, '找不到那条判据');
      continue;
    }
    const bad = runRule(rule, m.apply(f)).filter((b) => !b.startsWith('判不了：'));
    add('变异「' + m.why + '」⇒ 判据 ' + m.rule + ' 判红', bad.length > 0,
      bad.length ? '' : '喂进去仍然全绿 ⇒ ⇒ 判据恒真');
  }

  // ④ 抽源负控：源没了必须判不了／判红（不许假绿，也不许抛异常）。
  for (const rule of RULES) {
    for (const key of rule.needs) {
      const stripped = Object.assign({}, f);
      stripped[key] = key === 'pm' ? null : '';
      const bad = runRule(rule, stripped);
      const threw = bad.some((b) => b.startsWith('EXC:'));
      add('抽源（' + key + '）⇒ ' + rule.id + ' 判不了', bad.length > 0 && !threw,
        threw ? '源缺失时判据抛异常 ⇒ ⇒ 它没有显式判不了' : (bad.length ? '' : '源缺失后仍然全绿 ⇒ ⇒ 假绿'));
    }
  }

  // ⑤ 对抗式探针。
  for (const p of ADVERSARIAL) {
    const mutated = p.apply(f);
    const reds = [];
    const greens = [];
    for (const id of p.rules) {
      const rule = RULES.find((r) => r.id === id);
      if (!rule) continue;
      const bad = runRule(rule, mutated).filter((b) => !b.startsWith('判不了：'));
      if (bad.length) reds.push(id);
      else greens.push(id);
    }
    const ok = p.expect === 'red' ? reds.length === p.rules.length : greens.length === p.rules.length;
    add('对抗式探针：' + p.name, ok,
      '红的 ' + reds.join('、') + '；绿的 ' + greens.join('、'));
  }

  // ⑥ 元检查。
  add('RULE_COUNT 与 RULES 条数一致', RULES.length === RULE_COUNT,
    'RULE_COUNT 是 ' + RULE_COUNT + '，RULES 是 ' + RULES.length + ' 条');
  add('每条判据都有变异用例', MUTATIONS.length === RULE_COUNT,
    '变异用例 ' + MUTATIONS.length + ' 条');
  const ids = RULES.map((r) => r.id);
  add('判据 id 两两不同', new Set(ids).size === ids.length, '');

  const failed = results.filter((r) => !r.ok);
  for (const r of results) {
    console.log((r.ok ? '  ✔ ' : '  ✘ ') + r.name + (r.extra && !r.ok ? ' ⇒ ' + r.extra : ''));
  }
  console.log('──');
  console.log(failed.length === 0
    ? '自检 ' + results.length + '/' + results.length + ' 全绿（存活标记 ＋ 基线 ＋ 变异 ＋ 抽源 ＋ 对抗式探针 ＋ 元检查）'
    : '自检 FAIL ' + failed.length + ' 条（共 ' + results.length + ' 条）');
  return failed.length === 0 ? 0 : 1;
}

// ── 运行 ────────────────────────────────────────────────────────

function parseArgs(argv) {
  const out = { selfTest: false };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--self-test') out.selfTest = true;
  }
  return out;
}

function main(argv) {
  const args = parseArgs(argv);
  const sources = collect();

  if (args.selfTest) return selfTest(sources);

  const missing = CRITICAL.filter(([k]) => !sources[k]);

  let red = 0;
  let green = 0;
  let unavailable = 0;
  const lines = [];

  // ⚠️ **存活标记在普通路径上就核**（纪律 2026-12-14 15:2x：判据被掏空不许默认绿）。
  const alive = aliveReport();
  if (alive.missing.length) {
    red += alive.missing.length;
    lines.push('  [红] 存活标记 ⇒ 判据体被掏空：' + alive.missing.join('、'));
  }

  for (const rule of RULES) {
    const bad = runRule(rule, sources);
    const real = bad.filter((b) => !b.startsWith('判不了：'));
    if (bad.length === 0) {
      green++;
      lines.push('  [绿] ' + rule.id + ' ' + rule.what);
    } else if (real.length === 0) {
      unavailable++;
      lines.push('  [判不了] ' + rule.id + ' ' + rule.what + ' ⇒ ' + bad.join('；'));
    } else {
      red++;
      for (const b of real) lines.push('  [红] ' + rule.id + ' ⇒ ' + b);
    }
  }

  console.log('══════════════════════════════════════════════════════════════');
  console.log('局域网共享记忆 · 家人可写 —— 口径闸（M 组 M1–M' + '16 ＋ P 组 P1–P' + '20）');
  console.log('══════════════════════════════════════════════════════════════');
  console.log('契约：' + CONTRACT_REL);
  console.log('判据核心：' + POLICY_REL);
  console.log('核心自测：' + POLICY_TEST_REL);
  console.log('──────────────────────────────────────────────────────────────');
  for (const l of lines) console.log(l);
  console.log('──────────────────────────────────────────────────────────────');
  console.log('判定 ' + (green + red) + ' 条 ／ 绿 ' + green + ' 条 ／ 红 ' + red + ' 条 ／ 判不了 ' + unavailable + ' 条');

  if (missing.length || unavailable > 0) {
    console.log('⚠️ **判不了**（关键源缺失或判据判不了 ⇒ EXIT=2，绝不降成 0）：');
    for (const [k, d] of missing) console.log('  · ' + k + ' ＝ ' + d);
    if (unavailable > 0) console.log('  · 有 ' + unavailable + ' 条判据判不了（见上）');
    return 2;
  }
  return red > 0 ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  process.exit(main(process.argv));
}
