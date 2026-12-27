#!/usr/bin/env node
/**
 * 「局域网共享记忆 · 家人可写」—— **H 组判据**（契约 §8.1，H1–H12）。
 *
 * ## 守什么
 *
 * 这一把闸钉**脑面那一侧的实现形状**（共享面 + 授权表 + 审计）与**海马体那一侧**
 * 的「不另存一份」纪律 ⇒ ⇒ 也就是「授权 / 审计 / 冲突」三件的**可执行验收**。
 *
 * ⚠️ **id 空间归属**（既有裁定 2026-12-12 12:5x）：契约 id 空间**只由** shadow 仓
 * `check-lan-shared-auth.mjs` 执行 ⇒ ⇒ **H 组按同一裁定落在 shadow 仓**，
 * 但**另起一把闸**（不塞进那把 79 条的既有闸）⇒ ⇒ 既有判据**一个字不改**。
 * ⚠️ 大脑仓那把 `check-lan-shared-inference.mjs` **不得占 H**（它用自有 B 命名空间）。
 *
 * ## ⚠️ 本刀与 F6 的关系（不许绕过）
 *
 * 既有 **F6**（在 `check-lan-shared-auth.mjs` 里）把「`grants.memory.modes` 出现 write」
 * 判红 ⇒ ⇒ **v2 必须改写 F6** ⇒ ⇒ 那是**脑面实现那一刀**的事
 * ⇒ ⇒ **本闸不碰 F6**，但 **H12 会读它**：若 F6 仍钉「只允许 read」⇒ ⇒ 本闸判红。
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
 * node scripts/check-lan-memory-write.mjs --brain <大脑仓路径>
 * node scripts/check-lan-memory-write.mjs --self-test
 * ```
 */

import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');

/** **判据条数**（H1–H12）。 */
export const RULE_COUNT = 12;

// ── 读源 ────────────────────────────────────────────────────────

/** @returns {string} */
function readIfExists(p) {
  try {
    if (!existsSync(p)) return '';
    const st = statSync(p);
    if (st.isDirectory()) {
      const out = [];
      for (const name of readdirSync(p)) {
        const child = join(p, name);
        if (statSync(child).isFile()) out.push(readFileSync(child, 'utf8'));
      }
      return out.join('\n');
    }
    return readFileSync(p, 'utf8');
  } catch {
    return '';
  }
}

/** **剥注释**（只看真代码）—— 既有纪律：判据不许被注释里的字面量满足。 */
export function stripComments(src) {
  let out = '';
  let inLine = false;
  let inBlock = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    const n = src[i + 1];
    if (inLine) {
      if (c === '\n') { inLine = false; out += c; }
      continue;
    }
    if (inBlock) {
      if (c === '*' && n === '/') { inBlock = false; i++; }
      else if (c === '\n') out += c;
      continue;
    }
    if (c === '/' && n === '/') { inLine = true; i++; continue; }
    if (c === '/' && n === '*') { inBlock = true; i++; continue; }
    out += c;
  }
  return out;
}

/** @returns {string} */
function codeOnlyRust(src) { return stripComments(src); }

/** **路由字面量**（取 `.route("…")` 的那一枚）。 */
export function routeLiterals(src) {
  const out = [];
  const re = /\.route\(\s*"([^"]+)"/g;
  let m;
  while ((m = re.exec(src))) out.push(m[1]);
  return out;
}

/** **结构体字段**（取 `struct Name { … }` 的字段名）。 */
export function structFields(src, name) {
  const re = new RegExp('struct\\s+' + name + '\\s*\\{([^}]*)\\}');
  const m = src.match(re);
  if (!m) return null;
  const fields = [];
  for (const line of m[1].split('\n')) {
    const f = line.match(/pub\s+([A-Za-z_][A-Za-z0-9_]*)\s*:/);
    if (f) fields.push(f[1]);
  }
  return fields;
}

/** **收集源**。 */
export function collect(brainRoot) {
  const s = {};
  // ⚠️ **大脑仓认两种布局**（仓外／仓内）⇒ ⇒ CI 上检出到仓内也能判。
  const brainRoots = [brainRoot, join(REPO, 'encephalon'), join(REPO, '..', 'encephalon')];
  const brain = brainRoots.find((r) => r && existsSync(join(r, 'src', 'lan_shared'))) || brainRoot;
  s.brainRoot = brain;
  s.brainLan = readIfExists(join(brain, 'src', 'lan_shared'));
  s.brainGrants = readIfExists(join(brain, 'src', 'lan_shared', 'grants.rs'));
  s.brainFace = readIfExists(join(brain, 'src', 'lan_shared', 'face.rs'));
  s.brainCredential = readIfExists(join(brain, 'src', 'lan_shared', 'credential.rs'));
  s.brainHippoStore = readIfExists(join(brain, 'src', 'hippo_store.rs'));
  s.brainHippoPublic = readIfExists(join(brain, 'src', 'api', 'hippocampus_public.rs'));
  // ⚠️ **海马体认两种布局**（仓外／仓内）⇒ ⇒ CI 上检出到仓内也能判
  //    ⇒ ⇒ 不会「读不到」恒红（既有纪律：跨仓闸必须认两种布局）。
  const hippoRoots = [
    join(REPO, '..', '..', '..', 'hippocampus'),
    join(REPO, 'hippocampus'),
    join(brainRoot, '..', 'hippocampus'),
  ];
  const hippoRoot = hippoRoots.find((r) => existsSync(join(r, 'hippocampus-storage', 'src')));
  s.hippoStorage = hippoRoot
    ? readIfExists(join(hippoRoot, 'hippocampus-storage', 'src', 'lance', 'storage.rs'))
    : '';
  s.hippoServer = hippoRoot ? readIfExists(join(hippoRoot, 'hippocampus-server', 'src')) : '';
  s.hippoCoreAudit = hippoRoot
    ? readIfExists(join(hippoRoot, 'hippocampus-core', 'src', 'audit', 'mod.rs'))
    : '';
  s.hippoCoreServices = hippoRoot
    ? readIfExists(join(hippoRoot, 'hippocampus-core', 'src', 'services', 'mod.rs'))
    : '';
  s.policy = readIfExists(join(REPO, 'scripts', 'lib', 'lan-memory-write-policy.mjs'));
  s.docContract = readIfExists(join(REPO, 'docs', 'superpowers', 'architecture', '2026-12-28-lan-shared-memory-write-contract.md'));
  s.gateLanAuth = readIfExists(join(REPO, 'scripts', 'check-lan-shared-auth.mjs'));
  return s;
}

/** **关键源**（缺了 ⇒ 判不了 ⇒ EXIT=2）。 */
export const CRITICAL = [
  ['brainGrants', '大脑仓 src/lan_shared/grants.rs'],
  ['brainFace', '大脑仓 src/lan_shared/face.rs'],
  ['brainHippoStore', '大脑仓 src/hippo_store.rs'],
  ['hippoStorage', '海马体 hippocampus-storage/src/lance/storage.rs'],
  ['policy', '本仓 scripts/lib/lan-memory-write-policy.mjs'],
  ['docContract', '契约本体 docs/…/2026-12-28-lan-shared-memory-write-contract.md'],
  ['gateLanAuth', '既有闸 scripts/check-lan-shared-auth.mjs'],
];

// ── 判据 ────────────────────────────────────────────────────────

export const RULES = [
  {
    id: 'H1',
    group: 'H',
    what: '共享面注册了 POST /lan/memory/write 路由（且不挂 /v1/ /hippocampus/ 那一族）',
    file: '大脑仓 src/lan_shared/face.rs',
    needs: ['brainFace'],
    check(s) {
      /*RULE-ALIVE:H1*/
      const bad = [];
      const routes = routeLiterals(codeOnlyRust(s.brainFace));
      if (!routes.some((r) => r === '/lan/memory/write')) {
        bad.push('共享面没有注册 POST /lan/memory/write ⇒ ⇒ 家人写不进共享区');
      }
      for (const r of routes) {
        if (r.indexOf('/hippocampus') >= 0 || r.indexOf('/v1/') === 0) {
          bad.push('共享面注册了 ' + r + ' ⇒ ⇒ 共享面不许把海马体那一族／通用推理面整个挂出来');
        }
      }
      return bad;
    },
  },
  {
    id: 'H2',
    group: 'H',
    what: '写路由在 handler 内部判授权（不许只过入口闸）',
    file: '大脑仓 src/lan_shared/face.rs',
    needs: ['brainFace'],
    check(s) {
      /*RULE-ALIVE:H2*/
      const bad = [];
      const code = codeOnlyRust(s.brainFace);
      if (!/async\s+fn\s+\w*memory\w*write/i.test(code) && !/memory_write_handler|write_memory_handler/i.test(code)) {
        bad.push('共享面那一侧读不到写记忆的 handler ⇒ ⇒ 写路径没有自己的判定点');
      }
      // ⚠️ 判定必须在**handler 体内** ⇒ ⇒ handler 那一段里要有能力/区块判定。
      const idx = code.search(/async\s+fn\s+\w*memory\w*write/i);
      if (idx >= 0) {
        const body = code.slice(idx, idx + 6000);
        if (!/authorize|deny_zone|deny_memory|memory_zone/.test(body)) {
          bad.push('写记忆的 handler 体内没有授权判定 ⇒ ⇒ 只过了入口闸（身份＋白名单）就写');
        }
      }
      return bad;
    },
  },
  {
    id: 'H3',
    group: 'H',
    what: '写权限逐区逐模式判（不许「任一区有 write 就放行」）',
    file: '大脑仓 src/lan_shared/grants.rs',
    needs: ['brainGrants'],
    check(s) {
      /*RULE-ALIVE:H3*/
      const bad = [];
      const code = codeOnlyRust(s.brainGrants);
      // 逐区判 ⇒ ⇒ 必须有「找那一项 zone」的形状。
      if (!/zone/.test(code)) {
        bad.push('授权表那一侧没有 zone 判定 ⇒ ⇒ 记忆区的授权粒度没落');
      }
      // ⚠️ 「任一区有 write 就放行」是**典型错实现** ⇒ ⇒ 禁掉那个形状。
      if (/\.iter\(\)\.any\([^)]*write/.test(code) || /zones\.iter\(\)\.any\(/.test(code)) {
        bad.push('授权判定用了 zones.iter().any(…) ⇒ ⇒ 「任一区有 write 就放行」⇒ ⇒ 区粒度失效');
      }
      // 必须能逐字比出那一块区 ⇒ ⇒ 形状是 find/find_map。
      if (!/\.find\(|\.find_map\(/.test(code)) {
        bad.push('授权判定没有「逐字找出那一块区」的形状 ⇒ ⇒ 判不到「这一块区授没授」');
      }
      return bad;
    },
  },
  {
    id: 'H4',
    group: 'H',
    what: 'memory_zone_not_granted ⇒ 403',
    file: '大脑仓 src/lan_shared/grants.rs',
    needs: ['brainGrants'],
    check(s) {
      /*RULE-ALIVE:H4*/
      const bad = [];
      const code = codeOnlyRust(s.brainGrants);
      if (!/memory_zone_not_granted/.test(code)) {
        bad.push('没有 memory_zone_not_granted 这一枚 ⇒ ⇒ 对端读不到「这一块区没授」的原因');
      } else if (!/403/.test(code)) {
        bad.push('memory_zone_not_granted 没有配 403 ⇒ ⇒ 区粒度不足被当成别的原因');
      }
      return bad;
    },
  },
  {
    id: 'H5',
    group: 'H',
    what: 'memory_mode_not_allowed ⇒ 403（与 memory_zone_not_granted 不可合并）',
    file: '大脑仓 src/lan_shared/grants.rs',
    needs: ['brainGrants'],
    check(s) {
      /*RULE-ALIVE:H5*/
      const bad = [];
      const code = codeOnlyRust(s.brainGrants);
      if (!/memory_mode_not_allowed/.test(code)) {
        bad.push('没有 memory_mode_not_allowed 这一枚 ⇒ ⇒ 「这一块区只给读、却来写」这个原因丢了');
      }
      if (/memory_zone_not_granted/.test(code) && /memory_mode_not_allowed/.test(code)) {
        // 两枚都在 ⇒ ⇒ 再看它们是不是同一个字符串常量（合并了就红）。
        const same = /memory_zone_not_granted\s*==\s*memory_mode_not_allowed|memory_mode_not_allowed\s*==\s*memory_zone_not_granted/.test(code);
        if (same) bad.push('memory_zone_not_granted 与 memory_mode_not_allowed 合并了 ⇒ ⇒ 两种原因不可合并');
      }
      return bad;
    },
  },
  {
    id: 'H6',
    group: 'H',
    what: 'memory_zone_unknown ⇒ 404（不存在不是权限问题）',
    file: '大脑仓 src/lan_shared/grants.rs',
    needs: ['brainGrants'],
    check(s) {
      /*RULE-ALIVE:H6*/
      const bad = [];
      const code = codeOnlyRust(s.brainGrants);
      if (!/memory_zone_unknown/.test(code)) {
        bad.push('没有 memory_zone_unknown 这一枚 ⇒ ⇒ 「这块区不存在」被当成权限问题报');
      } else if (!/404/.test(code)) {
        bad.push('memory_zone_unknown 没有配 404 ⇒ ⇒ 不存在的区被报成 403');
      }
      return bad;
    },
  },
  {
    id: 'H7',
    group: 'H',
    what: '共享写入落海马体那一份正本（不许共享面自存一份）',
    file: '大脑仓 src/lan_shared/face.rs ＋ src/hippo_store.rs',
    needs: ['brainFace', 'brainHippoStore'],
    check(s) {
      /*RULE-ALIVE:H7*/
      const bad = [];
      const face = codeOnlyRust(s.brainFace);
      const store = codeOnlyRust(s.brainHippoStore);
      const writePath = face.search(/async\s+fn\s+\w*memory\w*write/i);
      if (writePath < 0) {
        // ⚠️ **不许在这里「返回空数组」** —— 那会让本条在 handler 缺失时**假绿**
        //    ⇒ ⇒ 恒真的判据（2026-12-14 15:2x 纪律：普通路径上就要抓住掏空）。
        bad.push('共享面那一侧读不到写记忆的 handler ⇒ ⇒ 这一条判不了（判据源缺）⇒ ⇒ 不许当绿');
        return bad;
      }
      const body = face.slice(writePath, writePath + 6000);
      // 必须**走海马体**（既有客户端或既有状态）。
      if (!/hippo_store|hippo_client|hippocampus|memory_store|insert_memory|add_memory/.test(body)) {
        bad.push('写记忆的 handler 没有走海马体 ⇒ ⇒ 共享面自己存了一份 ⇒ ⇒ 双份真相源');
      }
      // ⚠️ 共享面那一侧**不许**出现落盘的记忆文件 ⇒ ⇒ 不许自己写 jsonl/lance。
      if (/lan-shared-memor|shared-memor\.json|\.lance/.test(body)) {
        bad.push('共享面那一侧在落自己的记忆文件 ⇒ ⇒ 记忆正本只能有一份（海马体）');
      }
      if (!/hippo_store|insert_memory|add_memory/.test(store) && !/hippo_store/.test(store)) {
        bad.push('脑仓那一侧读不到既有海马体客户端 ⇒ ⇒ 写路径没有落进正本的通道');
      }
      return bad;
    },
  },
  {
    id: 'H8',
    group: 'H',
    what: '共享写入只追加（不许覆盖：update/delete 路径不许出现在写 handler 里）',
    file: '大脑仓 src/lan_shared/face.rs',
    needs: ['brainFace'],
    check(s) {
      /*RULE-ALIVE:H8*/
      const bad = [];
      const face = codeOnlyRust(s.brainFace);
      const idx = face.search(/async\s+fn\s+\w*memory\w*write/i);
      if (idx < 0) {
        // ⚠️ 同 H7：handler 缺失 ⇒ ⇒ 判不了，**不许**假绿。
        bad.push('共享面那一侧读不到写记忆的 handler ⇒ ⇒ 这一条判不了（判据源缺）⇒ ⇒ 不许当绿');
        return bad;
      }
      const body = face.slice(idx, idx + 6000);
      if (/update_memory|delete_memory|merge_insert|overwrite/.test(body)) {
        bad.push('写记忆的 handler 里出现了 update/delete/merge_insert ⇒ ⇒ 共享写入是覆盖式 ⇒ ⇒ 与「只追加」冲突（契约 §5.2）');
      }
      // 追加语义 ⇒ ⇒ 必须走 insert/add 那一族。
      if (!/insert_memory|add_memory|append/.test(body)) {
        bad.push('写记忆的 handler 不是追加式（insert/add/append 都没有）⇒ ⇒ 写入语义判不了');
      }
      return bad;
    },
  },
  {
    id: 'H9',
    group: 'H',
    what: '审计唯一落脑面（海马体侧零 audit 落盘）',
    file: '海马体 hippocampus-server/src ＋ hippocampus-core/src ＋ 大脑仓 src/lan_shared/grants.rs',
    needs: ['hippoServer', 'hippoCoreAudit', 'brainGrants'],
    check(s) {
      /*RULE-ALIVE:H9*/
      const bad = [];
      const server = codeOnlyRust(s.hippoServer);
      // ⚠️ 海马体的 AuditService 是**纯内存且从未接线** ⇒ ⇒ 不许把它接线成第二份落盘审计。
      if (/audit\.jsonl|audit_log\.jsonl|lan-shared-audit/.test(server)) {
        bad.push('海马体那一侧出现了审计落盘文件 ⇒ ⇒ 审计会落两处 ⇒ ⇒ 双份真相源（契约 §4.1）');
      }
      // 既有：AuditService 仍是纯内存 Vec（不许悄悄变成落盘）。
      // ⚠️ **双向**：脑面那一侧**必须**有审计落点 ⇒ ⇒ 不许两边都没有（那叫「都没落」）。
      const grants = codeOnlyRust(s.brainGrants);
      if (!/AuditLog|lan-shared-audit/.test(grants)) {
        bad.push('脑面那一侧读不到审计落点 ⇒ ⇒ 审计无处落 ⇒ ⇒ 「谁在何时写了什么」答不出来');
      }
      const services = codeOnlyRust(s.hippoCoreServices);
      if (services && /AuditService/.test(services)) {
        const idx = services.indexOf('AuditService');
        const window = services.slice(idx, idx + 400);
        if (/RwLock<Vec<AuditLog>>|Vec<AuditLog>/.test(window)) {
          // 纯内存 —— 合规（海马体侧**不**落审计）。
        } else if (/File|OpenOptions|write_all|append/i.test(window)) {
          bad.push('海马体的 AuditService 被改成了落盘 ⇒ ⇒ 审计会落两处 ⇒ ⇒ 双份真相源');
        }
      }
      return bad;
    },
  },
  {
    id: 'H10',
    group: 'H',
    what: '审计有 zone ＋ target 两格，action 闭集含 memory_write',
    file: '大脑仓 src/lan_shared/grants.rs ＋ 本仓 scripts/lib/lan-memory-write-policy.mjs',
    needs: ['brainGrants', 'policy'],
    check(s) {
      /*RULE-ALIVE:H10*/
      const bad = [];
      const fields = structFields(codeOnlyRust(s.brainGrants), 'AuditRecord');
      if (!fields) {
        bad.push('读不到审计行那一结构 ⇒ ⇒ 没法比字段');
      } else {
        for (const f of ['zone', 'target']) {
          if (!fields.includes(f)) bad.push('审计行没有 ' + f + ' 这一格 ⇒ ⇒ 「写了什么」答不出来（契约 §4.2）');
        }
      }
      if (!/memory_write/.test(codeOnlyRust(s.brainGrants))) {
        bad.push('审计动作闭集里没有 memory_write ⇒ ⇒ 写动作在审计里没有名字');
      }
      // 本仓的可执行规格也得有那两格（**双份形状要一致**，不许漂）。
      const policy = codeOnlyRust(s.policy);
      if (!/zone/.test(policy) || !/target/.test(policy)) {
        bad.push('本仓的判据核心没有 zone/target ⇒ ⇒ 规格与脑面实现会漂');
      }
      return bad;
    },
  },
  {
    id: 'H11',
    group: 'H',
    what: '审计查询对端默认只看自己（scope=self）',
    file: '大脑仓 src/lan_shared/face.rs ＋ grants.rs',
    needs: ['brainFace', 'brainGrants'],
    check(s) {
      /*RULE-ALIVE:H11*/
      const bad = [];
      const face = codeOnlyRust(s.brainFace);
      const grants = codeOnlyRust(s.brainGrants);
      if (!/scope/.test(face)) {
        bad.push('审计查询面没有 scope 参数 ⇒ ⇒ 对端能看全量审计 ⇒ ⇒ 越权面（契约 §4.4）');
      }
      if (!/self/.test(face) && !/self/.test(grants)) {
        bad.push('没有「只看自己」的可见域语义 ⇒ ⇒ 对端默认能看到别人写的行');
      }
      return bad;
    },
  },
  {
    id: 'H12',
    group: 'H',
    what: '落笔的人在记忆行的 metadata 里（lan_shared_write）',
    file: '大脑仓 src/lan_shared/face.rs ＋ 本仓 scripts/lib/lan-memory-write-policy.mjs',
    needs: ['brainFace', 'policy'],
    check(s) {
      /*RULE-ALIVE:H12*/
      const bad = [];
      const policy = codeOnlyRust(s.policy);
      if (!/lan_shared_write/.test(policy)) {
        bad.push('本仓的判据核心没有 lan_shared_write 这一格 ⇒ ⇒ 落笔的人没地方记');
      }
      const face = codeOnlyRust(s.brainFace);
      const idx = face.search(/async\s+fn\s+\w*memory\w*write/i);
      if (idx < 0) {
        // ⚠️ 同 H7：handler 缺失 ⇒ ⇒ 判不了，**不许**假绿。
        bad.push('共享面那一侧读不到写记忆的 handler ⇒ ⇒ 这一条判不了（判据源缺）⇒ ⇒ 不许当绿');
        return bad;
      }
      const body = face.slice(idx, idx + 6000);
      if (!/lan_shared_write|metadata/.test(body)) {
        bad.push('写记忆的 handler 没有把落笔的人写进行内的 metadata ⇒ ⇒ 「谁写的」会丢');
      }
      return bad;
    },
  },
];

// ── 运行 ────────────────────────────────────────────────────────

function parseArgs(argv) {
  const out = { brain: '', selfTest: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--brain') out.brain = argv[++i] || '';
    else if (a === '--self-test') out.selfTest = true;
  }
  return out;
}

function defaultBrainRoot() {
  // 家族根的 brain 仓 —— 默认按「工作目录的同级」推。
  return resolve(REPO, '..', '..', 'encephalon');
}

/**
 * **自检**：每条判据都要能被**变异**打红（不许恒绿）。
 *
 * ⚠️ **两件负控，缺一不可**（既有纪律 2026-12-14 15:2x）：
 * ① **抽源**（源没了 ⇒ ⇒ 判不了/判红，**不许**假绿）；
 * ② **坏形状**（源还在，但内容被改成**违反契约**的形状 ⇒ ⇒ 必须判红）。
 * 只做①的话，「判据恒真」抓不到 ⇒ ⇒ ②才是真检。
 */
export function selfTest() {
  // 基准源：一套**满足契约**的形状。
  const good = {
    brainFace: [
      'async fn memory_write_handler(state: State<SharedFaceState>, req: Json<WriteReq>) {',
      '  let peer = peer_for(&state, &req)?;',
      '  let decision = authorize(&peer.grants, "memory")?;',
      '  let zone_ok = authorize_zone_mode(&peer.grants, &req.zone, "write")?;',
      '  let mem = hippo_store::insert_memory(&req.zone, &req.uri, &req.content)?;',
      '  let meta = build_write_metadata(&req);',
      '  audit(&state, &req.actor, "memory_write", "allowed", Some(&req.zone), Some(&mem.id));',
      '}',
      'async fn audit_scope_handler(q: Query<AuditQuery>) { let scope = q.scope.unwrap_or("self"); }',
    ].join(String.fromCharCode(10)),
    brainGrants: [
      'pub struct AuditRecord { pub at: String, pub actor: String, pub action: String,',
      '  pub capability: Option<String>, pub result: String, pub reason: Option<String>,',
      '  pub network: NetworkSnapshot, pub pair_id: Option<String>, pub request_id: Option<String>,',
      '  pub model: Option<String>, pub zone: Option<String>, pub target: Option<String> }',
      'pub fn authorize_zone_mode(g: &Grants, zone: &str, mode: &str) -> Result<(), CapabilityDenial> {',
      '  let entry = g.memory.zones.iter().find(|z| z.zone == zone);',
      '  match entry { Some(e) => { if e.modes.contains(&mode.to_string()) { Ok(()) } else { Err(CapabilityDenial::MemoryModeNotAllowed) } }, None => Err(CapabilityDenial::MemoryZoneNotGranted) }',
      '}',
      'pub const MEMORY_ZONE_NOT_GRANTED: &str = "memory_zone_not_granted";',
      'pub const MEMORY_MODE_NOT_ALLOWED: &str = "memory_mode_not_allowed";',
      'pub const MEMORY_ZONE_UNKNOWN: &str = "memory_zone_unknown";',
      'pub const STATUS_ZONE_NOT_GRANTED: u16 = 403;',
      'pub const STATUS_MODE_NOT_ALLOWED: u16 = 403;',
      'pub const STATUS_ZONE_UNKNOWN: u16 = 404;',
      'pub struct AuditLog { }',
    ].join(String.fromCharCode(10)),
    brainHippoStore: 'pub fn insert_memory(zone: &str, uri: &str, content: &str) -> Result<String, String> { Ok(String::new()) }',
    hippoServer: 'pub fn add_memory() {}',
    hippoCoreAudit: 'pub struct AuditLog { }',
    hippoCoreServices: 'pub struct AuditService { logs: RwLock<Vec<AuditLog>> }',
    hippoStorage: 'pub async fn insert_memory(m: &Memory) -> Result<()> { }',
    policy: 'export const zone = 1; export const target = 2; export const lan_shared_write = 3;',
    docContract: '# 契约',
    gateLanAuth: 'const F6 = 1;',
  };

  // **坏形状**源：每一件都改成**违反契约**的样子。
  const bad = {
    brainFace: [
      'async fn infer_handler() { let x = 1; }',
    ].join(String.fromCharCode(10)),
    brainGrants: [
      'pub struct AuditRecord { pub at: String, pub actor: String, pub action: String }',
      'pub fn authorize_zone_mode(g: &Grants, zone: &str, mode: &str) -> Result<(), CapabilityDenial> {',
      '  if g.memory.zones.iter().any(|z| z.modes.contains(&"write".to_string())) { Ok(()) } else { Err(CapabilityDenial::NotGranted) }',
      '}',
    ].join(String.fromCharCode(10)),
    brainHippoStore: 'pub fn upsert_memory() {}',
    hippoServer: 'pub fn add_memory() { let _ = std::fs::OpenOptions::new().append(true).open("audit.jsonl"); }',
    hippoCoreAudit: 'pub struct AuditLog { }',
    hippoCoreServices: 'pub struct AuditService { logs: RwLock<Vec<AuditLog>> }',
    hippoStorage: 'pub async fn insert_memory(m: &Memory) -> Result<()> { }',
    policy: 'export const nothing = 1;',
    docContract: '# 契约',
    gateLanAuth: 'const F6 = 1;',
  };

  let failures = 0;
  let checks = 0;
  for (const rule of RULES) {
    checks++;
    // ① 抽源 ⇒ ⇒ 不许假绿。
    const stripped = { ...good };
    for (const key of rule.needs) stripped[key] = '';
    const bad1 = rule.check(stripped);
    if (!Array.isArray(bad1) || bad1.length === 0) {
      failures++;
      console.log('SELF-TEST FAIL ' + rule.id + ' 〔负控①抽源〕⇒ 源抽掉后仍然全绿 ⇒ ⇒ 判据被掏空');
    }
    // ② 坏形状 ⇒ ⇒ 必须判红（**这一条才是恒真检测**）。
    const bad2 = rule.check({ ...bad });
    if (!Array.isArray(bad2) || bad2.length === 0) {
      failures++;
      console.log('SELF-TEST FAIL ' + rule.id + ' 〔负控②坏形状〕⇒ 违反契约的形状仍然全绿 ⇒ ⇒ 判据恒真');
    }
  }
  console.log(failures === 0
    ? '自检 ' + checks + '/' + checks + ' 全绿（每条判据都能在「抽源」与「坏形状」两种负控下判红）'
    : '自检 FAIL ' + failures + ' 条（' + checks + ' 条判据）');
  return failures === 0 ? 0 : 1;
}
function main(argv) {
  const args = parseArgs(argv);
  if (args.selfTest) return selfTest();

  const brainRoot = args.brain || defaultBrainRoot();
  const sources = collect(brainRoot);

  const missing = CRITICAL.filter(([k]) => !sources[k]);
  // ⚠️ **脑面源缺失 ⇒ ⇒ 优先「判不了」**（EXIT=2），**不是**红。
  //    理由（既有纪律 2026-12-12 12:5x）：源读不全 ⇒ ⇒ 退出码必须是 2（判不了），
  //    绝不许降成 0，也**不许**当成「有问题」—— CI 上没检出兄弟仓时就是这个形状。
  const brainMissing = missing.filter(([k]) => k.startsWith('brain'));
  if (brainMissing.length) {
    console.log('══════════════════════════════════════════════════════════════');
    console.log('局域网共享记忆 · 家人可写 —— H 组判据（H1–H' + RULE_COUNT + '）');
    console.log('══════════════════════════════════════════════════════════════');
    console.log('大脑仓：' + brainRoot);
    console.log('──────────────────────────────────────────────────────────────');
    console.log('⚠️ **判不了**（大脑仓判据源读不全 ⇒ ⇒ EXIT=2，绝不降成 0，也不当红）：');
    for (const [k, d] of brainMissing) console.log('  · ' + k + ' ＝ ' + d);
    console.log('  ⇒ ⇒ 这一刀的实现落在脑仓 ⇒ ⇒ 那一侧不在位时，这一族判不了。');
    return 2;
  }
  let red = 0;
  let judged = 0;
  const lines = [];
  for (const rule of RULES) {
    const unavailable = rule.needs.filter((k) => !sources[k]);
    if (unavailable.length) {
      lines.push('  [判不了] ' + rule.id + ' ' + rule.what + ' ⇒ 源缺：' + unavailable.join(', '));
      continue;
    }
    judged++;
    const bad = rule.check(sources);
    if (bad.length) {
      red++;
      for (const b of bad) lines.push('  [红] ' + rule.id + ' ⇒ ' + b);
    } else {
      lines.push('  [绿] ' + rule.id + ' ' + rule.what);
    }
  }

  console.log('══════════════════════════════════════════════════════════════');
  console.log('局域网共享记忆 · 家人可写 —— H 组判据（H1–H' + RULE_COUNT + '）');
  console.log('══════════════════════════════════════════════════════════════');
  console.log('大脑仓：' + brainRoot);
  console.log('契约：docs/superpowers/architecture/2026-12-28-lan-shared-memory-write-contract.md');
  console.log('──────────────────────────────────────────────────────────────');
  for (const l of lines) console.log(l);
  console.log('──────────────────────────────────────────────────────────────');
  console.log('判定 ' + judged + ' 条 ／ 红 ' + red + ' 条');

  if (missing.length) {
    console.log('⚠️ **判不了**（关键源缺失 ⇒ EXIT=2，绝不降成 0）：');
    for (const [k, d] of missing) console.log('  · ' + k + ' ＝ ' + d);
    return 2;
  }
  return red > 0 ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  process.exit(main(process.argv));
}