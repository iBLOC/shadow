#!/usr/bin/env node
/**
 * 「主动消息（评估后发）」那一族 —— 机器判据闸。
 * ============================================================================
 *
 * ## 这道闸钉的是什么
 *
 * 用户逐字：「**shadow 从来没有主动给我发过任何消息**」⇒ ⇒ 要的是
 * 「**评估后发**而不是每次都发」⇒ ⇒ 这一族把「评估后发」写成**可判定的
 * 契约**，并**盯着它不许退化**。
 *
 * | 口径 | 判据 |
 * |---|---|
 * | **有评估器** | 前额叶那仓有 `src/proactive/evaluator.rs` ＋ 一份**穷尽**的抑制面枚举 |
 * | **抑制面穷尽** | 免打扰／时段／类型／置信／冷却／重复／每日上限／每轮上限 **八条**都在（不许「视情况而定」） |
 * | **静默语义** | 评估器里**零**投递调用 ⇒ ⇒ `Silent` ⇒ ⇒ 零投递（对齐 `HEARTBEAT_OK`） |
 * | **不另起定时器** | 那一族**零** `tokio::spawn`／`interval` ⇒ ⇒ 挂在**既有**那个循环上 |
 * | **周期自适应** | 有本地模型 ⇒ **60 秒**／没有 ⇒ **3600 秒** ⇒ ⇒ 默认按判据选（不许写死） |
 * | **判据只读本地** | 判据读**前额叶自己的可用模型聚合面** ⇒ ⇒ 零模型调用 ＋ 零网络往返 |
 * | **判据有缓存** | 以**清单指纹**为键 ⇒ ⇒ 清单变了才重判（不许每个 tick 都重判） |
 * | **读面说清依据** | 每一轮读数带**生效周期 ＋ 依据（哪张面／哪一刻判的）** |
 * | **旋钮可配** | 免打扰／活跃时段／冷却三档都有 env 旋钮 |
 * | **静默可回溯** | 轮次**落盘** ＋ 有读面（`/api/proactive/rounds`） |
 * | **反思不入热路径** | 前额叶**定时**调 `/api/reflect` ⇒ ⇒ 海马体的 ingest 路径**不许**回调前额叶 |
 * | **客户端只做投递** | 客户端源码里**零**评估词（置信／冷却／时段） |
 * | **客户端必须接** | 桌面端认 `Proactive` 这一类 ⇒ ⇒ 会话内消息／系统通知两条路都在 |
 * | **桌面端两件都要** | 投递面**两条都发**（不许按窗口可见性二选一）＋ ack 口径＝**两条都失败才不 ack**（R23） |
 * | **大脑有写入口** | 脑仓那张收件箱面有 `ingest` ＋ 有 `Proactive` 类型 ⇒ ⇒ 不新造通道 |
 * | **未回复的提问有来源面** | 前额叶有 `src/proactive/sources.rs` ⇒ ⇒ 会话面扫尾部 ⇒ ⇒ 那一格不是一张空桌子 |
 * | **那一类的口径可判定** | 悬多久／多老／置信阶梯都写死 ＋ 两个旋钮 ⇒ ⇒ 不许「视情况而定」 |
 * | **来源面只产候选** | 来源面里**零**投递 ＋ **零**「说」的结论 ⇒ ⇒ 那一类照样受抑制面管 |
 * | **CI 接线** | 本闸接进**任何一个** workflow（纪律闸 D4 同口径） |
 *
 * ## 用法
 *
 *   node scripts/check-proactive-push.mjs              # 判
 *   node scripts/check-proactive-push.mjs --self-test  # 判据自检（对抗式变异）
 *   node scripts/check-proactive-push.mjs --root <dir>  # 指定 shadow 仓根（读别处）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（源没读全 ⇒ ≠ 没问题）。
 *
 * ⚠️ **跨仓** —— 前额叶／海马体／脑仓都在**兄弟仓**里 ⇒ ⇒ 兄弟仓读不到
 *    ⇒ ⇒ **判不了**（退出码 2）⇒ ⇒ 不许把「读不到」当成「没问题」。
 */

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 23;

/**
 * **去掉全部空白** —— 「逐字钉死」那一族判据要能跨换行/缩进匹配
 * （⇒ ⇒ 判据盯的是**那两行本身**，不是它们的排版）。
 */
export function normalize(src) {
  return (src || '').replace(/\s+/g, '');
}

/** 出现次数（纯字符串计数 ⇒ ⇒ 不引正则）。 */
export function hits(src, needle) {
  if (!src || !needle) return 0;
  return src.split(needle).length - 1;
}

/**
 * **剥掉注释** —— 「不许出现某个字面量」那条判据看的是**代码**，不是注释。
 *
 * ⚠️ **为什么必须剥** —— 模块头那段注释里**写着**为什么不用 `tokio::spawn`
 * ⇒ ⇒ 不剥就会把**说明**判成**违规**⇒ ⇒ 那是「判据自己咬自己」。
 * ⚠️ **手写小扫描器**（不是正则）—— 正则会把**字符串里**的 `//` 也当注释。
 * ⚠️ **`'` 不当引号**（Rust 的生命周期 `'a` 会把后面全吞掉）⇒ ⇒ 只有
 *    **像字符字面量**时（`'x'` / `'\\n'`）才算引号。
 */
export function stripComments(src) {
  if (!src) return '';
  let out = '';
  let i = 0;
  const n = src.length;
  let quote = null;
  while (i < n) {
    const c = src[i];
    if (quote) {
      out += c;
      if (c === '\\') {
        out += src[i + 1] ?? '';
        i += 2;
        continue;
      }
      if (c === quote) quote = null;
      i += 1;
      continue;
    }
    if (c === '"' || c === '`') {
      quote = c;
      out += c;
      i += 1;
      continue;
    }
    if (c === "'") {
      const next = src[i + 1];
      const after = src[i + 2];
      if (next === '\\' || (next !== undefined && after === "'")) {
        quote = "'";
        out += c;
        i += 1;
        continue;
      }
      // 生命周期（'a）⇒ ⇒ 不当引号。
      out += c;
      i += 1;
      continue;
    }
    if (c === '/' && src[i + 1] === '/') {
      while (i < n && src[i] !== '\n') i += 1;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }
    out += c;
    i += 1;
  }
  return out;
}

/** 家族根 —— 兄弟仓都在它下面（CI 里兄弟仓在 shadow 仓根之下）。 */
export function familyRoots(shadowRoot) {
  const roots = [resolve(shadowRoot, '..'), shadowRoot];
  const envRoot = process.env.LEDGER_FAMILY_ROOT;
  if (envRoot) roots.unshift(resolve(envRoot));
  return [...new Set(roots)];
}

/** 在家族根里找某个仓（**两种布局都认**）。 */
export function findRepo(name, shadowRoot) {
  for (const root of familyRoots(shadowRoot)) {
    const candidate = join(root, name);
    try {
      if (statSync(candidate).isDirectory()) return candidate;
    } catch {
      /* 继续找下一个位置 */
    }
  }
  return null;
}

/**
 * 找某个仓里**已经落地这一族**的那份检出。
 *
 * ⚠️ **为什么还要看工作树** —— 改动只发生在**隔离工作树**里（纪律）⇒ ⇒
 *    合线之前，主检出**故意**没有这一族 ⇒ ⇒ 只看主检出 ⇒ ⇒ 永远判红。
 */
export function findRepoWithFile(repoDir, relPath) {
  const candidates = [];
  const main = join(repoDir, ...relPath.split('/'));
  if (existsSync(main)) candidates.push(repoDir);
  const worktreesDir = join(repoDir, '.worktrees');
  let names = [];
  try {
    names = readdirSync(worktreesDir, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name);
  } catch {
    names = [];
  }
  for (const name of names) {
    const wt = join(worktreesDir, name);
    if (existsSync(join(wt, ...relPath.split('/')))) candidates.push(wt);
  }
  return candidates[0] ?? null;
}

/**
 * 按**落地标记**找那份检出 —— ⚠️ **为什么** —— 改动只发生在**隔离工作树**里
 * ⇒ ⇒ 合线之前主检出**故意**没有这一族 ⇒ ⇒ 只看主检出会误判成「没落地」。
 */
export function findRepoWithMarker(repoDir, relPath, marker) {
  const candidates = [];
  const explicit = process.env[
    'PROACTIVE_' + repoDir.split(/[\\/]/).pop().toUpperCase() + '_DIR'
  ];
  // ⚠️ **显式指定 ⇒ ⇒ 就用它**（不再回退去扫工作树）—— 那是「判别哪一面」的嘴：
  //    「改前红」那一遍要的就是**主检出那一面**（它**故意**没有这一族）。
  if (explicit && existsSync(explicit)) return explicit;
  candidates.push(repoDir);
  candidates.push(repoDir);
  const worktreesDir = join(repoDir, '.worktrees');
  let names = [];
  try {
    names = readdirSync(worktreesDir, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name);
  } catch {
    names = [];
  }
  for (const name of names) candidates.push(join(worktreesDir, name));
  for (const candidate of candidates) {
    const src = readIfExists(join(candidate, ...relPath.split('/')));
    if (src && (!marker || src.includes(marker))) return candidate;
  }
  return repoDir;
}

function readIfExists(path) {
  if (!path) return null;
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

/** 读所有 workflow 的正文（**不止 ci.yml** —— 纪律闸 D4 同口径）。 */
function readWorkflowTexts(root) {
  const dir = join(root, '.github', 'workflows');
  if (!existsSync(dir)) return null;
  const out = [];
  for (const f of readdirSync(dir).sort()) {
    if (!f.endsWith('.yml') && !f.endsWith('.yaml')) continue;
    out.push(readFileSync(join(dir, f), 'utf8'));
  }
  return out.join('\n');
}

/**
 * 收集全部判据源。
 *
 * ⚠️ **读不到 ＝ `null`** ⇒ ⇒ 判据会判红（「缺测判红」）⇒ ⇒ 不许
 *    把「读不到」当成「没问题」。
 */
export function collectSources(root = REPO_ROOT) {
  const out = {};
  const local = (rel) => readIfExists(join(root, ...rel.split('/')));

  // ── 桌面端（同一个仓） ───────────────────────────────
  out.proactiveInbox = local('shadow-desktop/src/lib/proactiveInbox.ts');
  out.app = local('shadow-desktop/src/App.tsx');
  out.notify = local('shadow-desktop/src/lib/notify.ts');
  out.client = local('shadow-desktop/src/lib/encephalonClient.ts');
  out.zh = local('shadow-desktop/src/i18n/zh-CN.json');
  out.en = local('shadow-desktop/src/i18n/en-US.json');
  out.workflows = readWorkflowTexts(root);

  // ── 前额叶（兄弟仓） ─────────────────────────────────
  const pfDir = findRepo('prefrontal', root);
  // ⚠️ **落地标记＝本刀那一族**（`src/proactive/interval.rs` 里有 `NeuronLeg`）
  // ⇒ ⇒ 合线之前主检出**故意**没有这一族 ⇒ ⇒ 「改前红」那一遍读到的就是主检出那一面
  //    （显式 `PROACTIVE_PREFRONTAL_DIR` 指过去即可 ⇒ ⇒ 那一遍读到的是旧口径）。
  const pfRoot = pfDir ? findRepoWithMarker(pfDir, 'src/proactive/interval.rs', 'NeuronLeg') : null;
  out.prefrontalFound = pfDir ? pfRoot : null;
  out.evaluator = pfRoot ? readIfExists(join(pfRoot, 'src', 'proactive', 'evaluator.rs')) : null;
  out.pfMod = pfRoot ? readIfExists(join(pfRoot, 'src', 'proactive', 'mod.rs')) : null;
  out.pfState = pfRoot ? readIfExists(join(pfRoot, 'src', 'proactive', 'state.rs')) : null;
  out.pfDelivery = pfRoot ? readIfExists(join(pfRoot, 'src', 'proactive', 'delivery.rs')) : null;
  out.pfReflect = pfRoot ? readIfExists(join(pfRoot, 'src', 'proactive', 'reflect.rs')) : null;
  out.pfSources = pfRoot ? readIfExists(join(pfRoot, 'src', 'proactive', 'sources.rs')) : null;
  out.pfInterval = pfRoot ? readIfExists(join(pfRoot, 'src', 'proactive', 'interval.rs')) : null;
  out.pfNeuronLeg = pfRoot ? readIfExists(join(pfRoot, 'src', 'proactive', 'neuron_leg.rs')) : null;
  out.pfSession = pfRoot ? readIfExists(join(pfRoot, 'src', 'session.rs')) : null;
  out.pool = pfRoot ? readIfExists(join(pfRoot, 'src', 'reminder_pool', 'mod.rs')) : null;
  out.pfHandler = pfRoot ? readIfExists(join(pfRoot, 'src', 'server', 'proactive_handler.rs')) : null;
  out.pfRoutes = pfRoot ? readIfExists(join(pfRoot, 'src', 'server', 'routes.rs')) : null;

  // ── 海马体（兄弟仓） ─────────────────────────────────
  const hipDir = findRepo('hippocampus', root);
  out.hipFound = hipDir;
  out.hipTriggers = hipDir
    ? readIfExists(join(hipDir, 'hippocampus-core', 'src', 'consciousness', 'triggers.rs'))
    : null;

  // ── 脑仓（兄弟仓） ───────────────────────────────────
  const encDir = findRepo('encephalon', root);
  out.encFound = encDir;
  const encRoot = encDir
    ? findRepoWithMarker(encDir, 'src/api/notifications.rs', '/api/encephalon/notifications/ingest')
    : null;
  out.encNotif = encRoot
    ? readIfExists(join(encRoot, 'src', 'api', 'notifications.rs'))
    : null;
  out.encInbox = encRoot
    ? readIfExists(join(encRoot, 'src', 'lobes', 'notification_inbox.rs'))
    : null;

  return out;
}

/** 八条抑制面 —— **穷尽**（少一条就判红）。 */
export const SUPPRESS_REASONS = [
  'Dnd',
  'OutsideActiveHours',
  'KindNotAllowed',
  'LowConfidence',
  'Cooldown',
  'DuplicateTopic',
  'DailyCap',
  'RoundBudget',
];

/** 每条判据：返回 `{ id, ok, detail }`。 */
export const RULES = [
  {
    id: 'R01',
    title: '前额叶有评估器（＋ 一份穷尽的抑制面枚举）',
    check: (s) => {
      if (!s.evaluator) return { ok: false, detail: '读不到前额叶的 src/proactive/evaluator.rs' };
      if (hits(s.evaluator, 'SuppressReason') === 0)
        return { ok: false, detail: '评估器里没有 SuppressReason 枚举' };
      return { ok: true, detail: '评估器在位' };
    },
  },
  {
    id: 'R02',
    title: '八条抑制面都在（不许「视情况而定」）',
    check: (s) => {
      if (!s.evaluator) return { ok: false, detail: '读不到评估器' };
      const missing = SUPPRESS_REASONS.filter((r) => hits(s.evaluator, r) === 0);
      if (missing.length > 0)
        return { ok: false, detail: '少这几条：' + missing.join(', ') };
      return { ok: true, detail: '八条齐' };
    },
  },
  {
    id: 'R03',
    title: '评估器里零投递（Silent ⇒ 零投递，对齐 HEARTBEAT_OK）',
    check: (s) => {
      if (!s.evaluator) return { ok: false, detail: '读不到评估器' };
      if (hits(stripComments(s.evaluator), 'deliver(') > 0)
        return { ok: false, detail: '评估器里出现了投递调用（评估与投递必须分开）' };
      if (hits(s.evaluator, 'Silent') === 0)
        return { ok: false, detail: '评估器里没有 Silent 分支' };
      return { ok: true, detail: '评估与投递分开' };
    },
  },
  {
    id: 'R04',
    title: '那一族不许自己起循环（不新起第二个定时器）',
    check: (s) => {
      const files = {
        mod: s.pfMod,
        delivery: s.pfDelivery,
        reflect: s.pfReflect,
        sources: s.pfSources,
        state: s.pfState,
        interval: s.pfInterval,
      };
      const missing = Object.keys(files).filter((k) => !files[k]);
      if (missing.length > 0) return { ok: false, detail: '读不到：' + missing.join(', ') };
      for (const [k, src] of Object.entries(files)) {
        const code = stripComments(src);
        if (hits(code, 'tokio::spawn(') > 0)
          return { ok: false, detail: k + ' 里出现了 tokio::spawn（自己起了循环）' };
        if (hits(code, 'tokio::time::interval(') > 0)
          return { ok: false, detail: k + ' 里出现了 tokio::time::interval（自己起了循环）' };
      }
      return { ok: true, detail: '零循环' };
    },
  },
  {
    id: 'R05',
    title: '接线在既有 60 秒循环上（提醒池那一档）',
    check: (s) => {
      if (!s.pool) return { ok: false, detail: '读不到前额叶的 reminder_pool/mod.rs' };
      if (hits(s.pool, 'attach_proactive') === 0)
        return { ok: false, detail: '提醒池没有接上那一族' };
      if (hits(s.pool, '.tick(') === 0)
        return { ok: false, detail: '提醒池那一轮里没有调用 tick（评估不在既有循环里）' };
      return { ok: true, detail: '接在既有循环上' };
    },
  },
  {
    id: 'R06',
    title: '免打扰／活跃时段／冷却三档可配',
    check: (s) => {
      if (!s.pfMod) return { ok: false, detail: '读不到前额叶的 proactive/mod.rs' };
      const knobs = [
        'PREFRONTAL_PROACTIVE_DND',
        'PREFRONTAL_PROACTIVE_ACTIVE_HOURS_START',
        'PREFRONTAL_PROACTIVE_COOLDOWN_SECONDS',
      ];
      const missing = knobs.filter((k) => hits(s.pfMod, k) === 0);
      if (missing.length > 0) return { ok: false, detail: '缺这几个旋钮：' + missing.join(', ') };
      return { ok: true, detail: '三档齐' };
    },
  },
  {
    id: 'R07',
    title: '静默也留读数（轮次落盘 ＋ 有读面）',
    check: (s) => {
      if (!s.pfState) return { ok: false, detail: '读不到前额叶的 proactive/state.rs' };
      if (hits(s.pfState, 'rounds') === 0) return { ok: false, detail: '状态里没有轮次记录' };
      if (!s.pfHandler) return { ok: false, detail: '没有读面 handler' };
      if (!s.pfRoutes) return { ok: false, detail: '读不到 routes.rs' };
      if (hits(s.pfRoutes, '/api/proactive/rounds') === 0)
        return { ok: false, detail: '读面没有挂出来' };
      return { ok: true, detail: '轮次落盘 ＋ 读面在位' };
    },
  },
  {
    id: 'R08',
    title: '反思由前额叶定时触发（且不入 ingest 热路径）',
    check: (s) => {
      if (!s.pfReflect) return { ok: false, detail: '读不到前额叶的 proactive/reflect.rs' };
      if (hits(s.pfReflect, '/api/reflect') === 0)
        return { ok: false, detail: '那一族没有调 /api/reflect' };
      if (hits(s.pfReflect, 'PREFRONTAL_PROACTIVE_REFLECT_INTERVAL_SECONDS') === 0)
        return { ok: false, detail: '反思那一支没有间隔（会变成每轮都调）' };
      if (!s.hipTriggers) return { ok: false, detail: '读不到海马体的 consciousness/triggers.rs' };
      if (hits(s.hipTriggers, 'prefrontal') > 0)
        return { ok: false, detail: '海马体的入库触发路径里出现了 prefrontal（反思被塞进热路径了）' };
      return { ok: true, detail: '定时触发 ＋ 热路径干净' };
    },
  },
  {
    id: 'R09',
    title: '客户端只做投递面（零评估逻辑）',
    check: (s) => {
      if (!s.proactiveInbox) return { ok: false, detail: '读不到桌面端的 proactiveInbox.ts' };
      const banned = ['confidence', 'cooldown', 'activeHours', 'min_confidence', 'suppress'];
      const found = banned.filter((b) => hits(s.proactiveInbox, b) > 0);
      if (found.length > 0)
        return { ok: false, detail: '客户端里出现了评估词：' + found.join(', ') };
      return { ok: true, detail: '客户端只有投递' };
    },
  },
  {
    id: 'R10',
    title: '客户端认 Proactive 这一类（两条投递路都在）',
    check: (s) => {
      if (!s.app) return { ok: false, detail: '读不到 App.tsx' };
      if (hits(s.app, 'isProactiveNotification') === 0)
        return { ok: false, detail: 'App.tsx 没有分支认 Proactive' };
      if (hits(s.app, 'deliverProactiveNotification') === 0)
        return { ok: false, detail: 'App.tsx 没有走投递面' };
      if (!s.client) return { ok: false, detail: '读不到 encephalonClient.ts' };
      if (hits(s.client, "'Proactive'") === 0)
        return { ok: false, detail: "客户端那枚类型字面量里没有 'Proactive'" };
      if (!s.notify) return { ok: false, detail: '读不到 notify.ts' };
      if (hits(s.notify, 'isWindowVisible') === 0)
        return { ok: false, detail: '窗口可见性没有收成一把尺' };
      return { ok: true, detail: '两条投递路都在' };
    },
  },
  {
    id: 'R11',
    title: '大脑那张收件箱有写入口（不新造通道）',
    check: (s) => {
      if (!s.encNotif) return { ok: false, detail: '读不到脑仓的 api/notifications.rs' };
      if (hits(s.encNotif, '/api/encephalon/notifications/ingest') === 0)
        return { ok: false, detail: '脑仓没有 ingest 写入口' };
      if (!s.encInbox) return { ok: false, detail: '读不到脑仓的 notification_inbox.rs' };
      if (hits(s.encInbox, 'NotificationType::Proactive') === 0)
        return { ok: false, detail: '脑仓的通知类型里没有 Proactive' };
      return { ok: true, detail: '写入口在位' };
    },
  },
  {
    id: 'R12',
    title: '本闸接进 CI（任何一个 workflow 就算）',
    check: (s) => {
      if (!s.workflows) return { ok: false, detail: '读不到 .github/workflows/' };
      if (hits(s.workflows, 'check-proactive-push.mjs') === 0)
        return { ok: false, detail: '没有任何 workflow 跑这道闸' };
      return { ok: true, detail: '接线在位' };
    },
  },
  {
    id: 'R13',
    title: '「未回复的提问」有一张来源面（会话面 ＋ 尾部读数）',
    check: (s) => {
      if (!s.pfSources) return { ok: false, detail: '读不到前额叶的 src/proactive/sources.rs' };
      if (!s.pfSession) return { ok: false, detail: '读不到前额叶的 src/session.rs' };
      if (hits(s.pfSources, 'CandidateKind::UnansweredQuestion') === 0)
        return { ok: false, detail: '来源面里没有产出 UnansweredQuestion 候选（那一格是空的）' };
      if (hits(s.pfSources, 'pending_question') === 0)
        return { ok: false, detail: '来源面没有读会话面的尾部' };
      if (hits(s.pfSession, 'pending_question') === 0)
        return { ok: false, detail: '会话面没有那个尾部读数' };
      return { ok: true, detail: '来源面在位' };
    },
  },
  {
    id: 'R14',
    title: '那一类的时长／置信口径是可判定的（不许「视情况而定」）',
    check: (s) => {
      if (!s.pfSources) return { ok: false, detail: '读不到来源面' };
      if (!s.pfMod) return { ok: false, detail: '读不到前额叶的 proactive/mod.rs' };
      const knobs = [
        'PREFRONTAL_PROACTIVE_UNANSWERED_GRACE_SECONDS',
        'PREFRONTAL_PROACTIVE_UNANSWERED_MAX_AGE_SECONDS',
      ];
      const missing = knobs.filter((k) => hits(s.pfMod, k) === 0);
      if (missing.length > 0) return { ok: false, detail: '缺这两个旋钮：' + missing.join(', ') };
      const steps = ['CONF_BASE', 'CONF_MID', 'CONF_HIGH'];
      const missingSteps = steps.filter((k) => hits(s.pfSources, k) === 0);
      if (missingSteps.length > 0)
        return { ok: false, detail: '置信阶梯少一档：' + missingSteps.join(', ') };
      if (hits(s.pfSources, 'TooOld') === 0)
        return { ok: false, detail: '没有「太老了就不管了」那一档（僵尸提问会一直响）' };
      return { ok: true, detail: '两档旋钮 ＋ 三档阶梯 ＋ 过期那一档' };
    },
  },
  {
    id: 'R15',
    title: '来源面只产候选（不许绕过抑制面）',
    check: (s) => {
      if (!s.pfSources) return { ok: false, detail: '读不到来源面' };
      const code = stripComments(s.pfSources);
      if (hits(code, 'deliver(') > 0)
        return { ok: false, detail: '来源面里出现了投递调用（评估与投递必须分开）' };
      if (hits(code, 'Decision::Speak') > 0)
        return { ok: false, detail: '来源面里自己下了「说」的结论（绕过抑制面）' };
      if (!s.pfMod) return { ok: false, detail: '读不到 proactive/mod.rs' };
      if (hits(s.pfMod, 'observe_sessions') === 0)
        return { ok: false, detail: '引擎没有扫会话面（那一格永远空转）' };
      return { ok: true, detail: '只产候选' };
    },
  },
  {
    id: 'R16',
    title: '轮次周期自适应（neuron 本地推理 ⇒ 60 秒／否则 ⇒ 3600 秒）',
    check: (s) => {
      if (!s.pfInterval) return { ok: false, detail: '读不到前额叶的 src/proactive/interval.rs' };
      if (hits(s.pfInterval, 'LOCAL_INTERVAL_SECONDS: u64 = 60') === 0)
        return { ok: false, detail: '「有本地模型」那一档不是 60 秒' };
      if (hits(s.pfInterval, 'CLOUD_INTERVAL_SECONDS: u64 = 3600') === 0)
        return { ok: false, detail: '「没有本地模型」那一档不是 3600 秒（那就是还在按 60 秒跑）' };
      if (!s.pool) return { ok: false, detail: '读不到前额叶的 reminder_pool/mod.rs' };
      const code = stripComments(s.pool);
      if (hits(code, 'from_secs(60)') > 0)
        return { ok: false, detail: '池子把 60 秒写死了（周期要自适应，不许写死）' };
      if (hits(s.pool, 'effective_interval') === 0)
        return { ok: false, detail: '池子没有用判出来的那个周期（判了也不接）' };
      if (hits(s.pool, 'PREFRONTAL_REMINDER_POOL_INTERVAL_SECONDS') === 0)
        return { ok: false, detail: '人工覆盖那一格（env）不见了' };
      return { ok: true, detail: '两档齐 ＋ 按判据选 ＋ env 可覆盖' };
    },
  },
  {
    id: 'R17',
    title: '判据走 neuron 的腿面（「本地模型」＝neuron 本地推理出来的那一枚）',
    check: (s) => {
      if (!s.pfInterval) return { ok: false, detail: '读不到前额叶的 src/proactive/interval.rs' };
      if (!s.pfNeuronLeg) return { ok: false, detail: '读不到前额叶的 src/proactive/neuron_leg.rs（腿面那一族不在）' };
      const code = stripComments(s.pfInterval);
      const legCode = stripComments(s.pfNeuronLeg);
      if (hits(code, 'NeuronLeg') === 0)
        return { ok: false, detail: '判据里没有「neuron 腿」这一格（本地与否还没落到 neuron 那条腿上）' };
      if (hits(legCode, 'leg_of') === 0)
        return { ok: false, detail: '腿面没有 leg_of（宿主注入的那一格不在）' };
      if (hits(legCode, 'NeuronLegProbe') === 0)
        return { ok: false, detail: '腿面没有定义注入面（前额叶不许依赖 neuron ⇒ ⇒ 只能宿主注入）' };
      // ⚠️ **旧口径不许回来** —— 「引擎像本地」≠「neuron 本地推理」。
      const old = ['ProviderType::Ollama', 'is_loopback', 'LocalEngine', 'CloudApi'];
      const back = old.filter((t) => hits(code, t) > 0);
      if (back.length > 0)
        return { ok: false, detail: '判据里又出现了旧口径的判据：' + back.join(', ') + '（引擎像本地 ≠ neuron 本地推理 ⇒ ⇒ 云端模型会被当成本地）' };
      // ⚠️ **不许为判频率调模型**。
      const banned = ['chat/completions', '/v1/chat', 'process_with_tools', 'get_agent'];
      const found = banned.filter((b) => hits(code, b) > 0);
      if (found.length > 0)
        return { ok: false, detail: '判据里出现了模型调用面：' + found.join(', ') + '（判频率不许调模型）' };
      return { ok: true, detail: '腿面由宿主注入 ＋ 两步判定 ＋ 零模型调用' };
    },
  },
  {
    id: 'R18',
    title: '判据结果有缓存（清单变了才重判 ⇒ 不为判频率多花钱）',
    check: (s) => {
      if (!s.pfInterval) return { ok: false, detail: '读不到前额叶的 src/proactive/interval.rs' };
      const code = stripComments(s.pfInterval);
      if (hits(code, 'fingerprint') === 0)
        return { ok: false, detail: '判据没有指纹（不知道清单变了没）' };
      if (hits(code, 'cached') === 0)
        return { ok: false, detail: '判据没有缓存（每个 tick 都会重判一遍）' };
      if (hits(code, 'cached.fingerprint == fingerprint') === 0)
        return { ok: false, detail: '缓存没有按指纹命中（模型或腿没变也重判）' };
      // ⚠️ **腿面那一族也不许有网络往返**（它由宿主注入 ⇒ ⇒ 判据自己不许发请求）。
      const legCode = s.pfNeuronLeg ? stripComments(s.pfNeuronLeg) : '';
      if (hits(code, 'reqwest') > 0 || hits(legCode, 'reqwest') > 0)
        return { ok: false, detail: '判据里有网络往返（判频率要花钱买网络）' };
      return { ok: true, detail: '指纹 ＋ 缓存 ＋ 零网络' };
    },
  },
  {
    id: 'R19',
    title: '读面说清当前生效间隔与依据（哪张面／哪一刻判的）',
    check: (s) => {
      if (!s.pool) return { ok: false, detail: '读不到前额叶的 reminder_pool/mod.rs' };
      const fields = ['interval_seconds', 'interval_basis', 'interval_source', 'interval_decided_at'];
      const missing = fields.filter((f) => hits(s.pool, f) === 0);
      if (missing.length > 0) return { ok: false, detail: '轮次读数里少这几格：' + missing.join(', ') };
      if (!s.pfRoutes) return { ok: false, detail: '读不到 routes.rs' };
      if (hits(s.pfRoutes, '/api/reminder_pool/interval') === 0)
        return { ok: false, detail: '没有「当前生效间隔」那张读面' };
      return { ok: true, detail: '读数带依据 ＋ 有一张读面' };
    },
  },
  {
    id: 'R20',
    title: '两档逐腿钉死（本地腿 ⇒ 60 秒／云腿 ⇒ 3600 秒）',
    check: (s) => {
      if (!s.pfInterval) return { ok: false, detail: '读不到前额叶的 src/proactive/interval.rs' };
      const n = normalize(stripComments(s.pfInterval));
      if (!n.includes('NeuronLeg::Local=>LOCAL_INTERVAL_SECONDS'))
        return { ok: false, detail: '「neuron 本地腿」没有钉到 60 秒那一档（本地模型会被误判成「没有本地模型」⇒ ⇒ 掉到 3600 秒）' };
      if (!n.includes('NeuronLeg::Cloud=>CLOUD_INTERVAL_SECONDS'))
        return { ok: false, detail: '「neuron 云腿」没有钉到 3600 秒那一档（云端模型会按 60 秒跑 ⇒ ⇒ 供应商费用失控）' };
      return { ok: true, detail: '两条腿各自钉在一行上（两个方向都逮得住）' };
    },
  },
  {
    id: 'R21',
    title: '判不出 ⇒ ⇒ 保守档 3600 秒（不许因为读不到就便宜）',
    check: (s) => {
      if (!s.pfInterval) return { ok: false, detail: '读不到前额叶的 src/proactive/interval.rs' };
      const n = normalize(stripComments(s.pfInterval));
      if (!n.includes('UNDECIDABLE_INTERVAL_SECONDS:u64=CLOUD_INTERVAL_SECONDS'))
        return { ok: false, detail: '「判不出」那一档没有钉在 3600 秒上（读不到就便宜 ⇒ ⇒ 供应商费用放大 60 倍）' };
      if (!n.includes('None=>(UNDECIDABLE_INTERVAL_SECONDS,IntervalBasis::Undecidable,'))
        return { ok: false, detail: '「判不出」那一格没有走保守档（腿面没接／那一枚不在目录里 ⇒ ⇒ 必须 3600 秒）' };
      return { ok: true, detail: '判不出 ⇒ 3600 秒 ＋ Undecidable' };
    },
  },
  {
    id: 'R22',
    title: '「前额叶配置的那一枚模型」这一格在（不许退回「有没有本地 provider」）',
    check: (s) => {
      if (!s.pfInterval) return { ok: false, detail: '读不到前额叶的 src/proactive/interval.rs' };
      if (!s.pool) return { ok: false, detail: '读不到前额叶的 reminder_pool/mod.rs' };
      const code = stripComments(s.pfInterval);
      const pool = stripComments(s.pool);
      if (hits(code, 'configured_model') === 0)
        return { ok: false, detail: '判据里没有「前额叶配置的那一枚模型」这一格（那就退化成「有没有本地 provider」）' };
      if (hits(code, 'leg_of') === 0)
        return { ok: false, detail: '判据没有拿「配置的那一枚」去问腿面（两段判定链断了）' };
      if (hits(pool, 'configured_model') === 0)
        return { ok: false, detail: '池子没有把「配置的那一枚」接上判据' };
      if (hits(pool, 'attach_configured_model') === 0)
        return { ok: false, detail: '池子没有「配置的那一枚」的注入口（宿主接不进来）' };
      if (hits(pool, 'attach_neuron_leg_probe') === 0)
        return { ok: false, detail: '池子没有腿面的注入口（宿主接不进来 ⇒ ⇒ 永远判不出）' };
      return { ok: true, detail: '配置的模型 → 腿面 → 两档' };
    },
  },
  {
    id: 'R23',
    title: '桌面端投递面「两件都要」（不许二选一 ＋ ack 口径钉死）',
    check: (s) => {
      if (!s.proactiveInbox) return { ok: false, detail: '读不到桌面端的 proactiveInbox.ts' };
      if (!s.app) return { ok: false, detail: '读不到 App.tsx' };
      const code = normalize(stripComments(s.proactiveInbox));
      // ⚠️ **可见性不参与路由** —— 「按窗口可见性二选一」那一版不许回来。
      if (hits(code, 'isWindowVisible') > 0)
        return { ok: false, detail: '投递面里又出现了窗口可见性（回到「按可见性二选一」那一版了 ⇒ ⇒ 用户拍板的是两件都要）' };
      // ⚠️ **两条路都要在** —— 一条都不许被拿掉（用户 2026-12-23 13:4x 拍板「两件都要」）。
      const anchors = [
        'constconversationOk=awaitdeliverToConversation(body,ports);',
        'constsystemOk=awaitdeliverToSystemNotification(body,ports);',
      ];
      const missing = anchors.filter((a) => hits(code, a) === 0);
      if (missing.length > 0)
        return { ok: false, detail: '少这一条投递路（两件都要 ⇒ ⇒ 两条都得发）：' + missing.join(' / ') };
      // ⚠️ **ack 口径** —— 两条都失败才不 ack（只有一条成功也 ack ⇒ ⇒ 那是 || 不是 &&）。
      if (hits(code, 'returnconversationOk||systemOk;') === 0)
        return { ok: false, detail: 'ack 口径不是「两条都失败才不 ack」（只有一条成功也照既有语义 ack ⇒ ⇒ 那是 || 不是 &&）' };
      // ⚠️ **接线那一面也不许再传可见性**（那一把尺不参与路由了）。
      if (hits(stripComments(s.app), 'isWindowVisible:') > 0)
        return { ok: false, detail: 'App.tsx 还在往投递口里传窗口可见性（可见性不参与路由了 ⇒ ⇒ 那一把尺只服务「窗口藏着才发通知」那一族）' };
      return { ok: true, detail: '两条都发 ＋ || 口径 ＋ 接线不带可见性' };
    },
  },
];

/** 跑全部判据。 */
export function runRules(sources) {
  return RULES.map((r) => {
    let verdict;
    try {
      verdict = r.check(sources);
    } catch (e) {
      verdict = { ok: false, detail: '判据自己出错了：' + (e && e.message ? e.message : String(e)) };
    }
    return { id: r.id, title: r.title, ...verdict };
  });
}

/**
 * **兄弟仓读不到 ⇒ ⇒ 判不了**（退出码 2）—— 不许把「读不到」当成「没问题」。
 */
export function undecidable(sources) {
  const missing = [];
  if (!sources.prefrontalFound) missing.push('prefrontal');
  if (!sources.hipFound) missing.push('hippocampus');
  if (!sources.encFound) missing.push('encephalon');
  return missing;
}

/** 对抗式变异 —— 每条判据都要**逮得住**它。 */
export const MUTATIONS = [
  { id: 'M01', rule: 'R01', why: '删掉评估器', apply: (s) => ({ ...s, evaluator: null }) },
  {
    id: 'M02',
    rule: 'R02',
    why: '拿掉一条抑制面',
    apply: (s) => ({ ...s, evaluator: s.evaluator.split('Cooldown').join('Whatever') }),
  },
  {
    id: 'M03',
    rule: 'R03',
    why: '在评估器里塞投递（= 每次都发）',
    apply: (s) => ({ ...s, evaluator: s.evaluator + '\n        let _ = deliver(&message);\n' }),
  },
  {
    id: 'M04',
    rule: 'R04',
    why: '自己起一个循环',
    apply: (s) => ({ ...s, pfMod: s.pfMod + '\n        let _ = tokio::spawn(async { loop { } });\n' }),
  },
  {
    id: 'M05',
    rule: 'R05',
    why: '把评估从既有循环里摘掉',
    apply: (s) => ({ ...s, pool: s.pool.split('.tick(').join('.notick(') }),
  },
  {
    id: 'M06',
    rule: 'R06',
    why: '拿掉免打扰旋钮',
    apply: (s) => ({ ...s, pfMod: s.pfMod.split('PREFRONTAL_PROACTIVE_DND').join('PREFRONTAL_PROACTIVE_X') }),
  },
  {
    id: 'M07',
    rule: 'R07',
    why: '把读面摘掉',
    apply: (s) => ({ ...s, pfRoutes: s.pfRoutes.split('/api/proactive/rounds').join('/api/x/rounds') }),
  },
  {
    id: 'M08',
    rule: 'R08',
    why: '把反思塞进海马体的入库热路径',
    apply: (s) => ({ ...s, hipTriggers: s.hipTriggers + '\n        let _ = call_prefrontal_reflect();\n' }),
  },
  {
    id: 'M09',
    rule: 'R09',
    why: '把评估逻辑搬进客户端',
    apply: (s) => ({ ...s, proactiveInbox: s.proactiveInbox + '\nconst confidence = 0.9;\n' }),
  },
  {
    id: 'M10',
    rule: 'R10',
    why: '客户端不认 Proactive',
    apply: (s) => ({ ...s, app: s.app.split('isProactiveNotification').join('isProactiveNote') }),
  },
  {
    id: 'M11',
    rule: 'R11',
    why: '脑仓摘掉 ingest 写入口',
    apply: (s) => ({
      ...s,
      encNotif: s.encNotif.split('/api/encephalon/notifications/ingest').join('/api/encephalon/x/ingest'),
    }),
  },
  {
    id: 'M12',
    rule: 'R12',
    why: 'CI 摘掉这一步',
    apply: (s) => ({ ...s, workflows: s.workflows.split('check-proactive-push.mjs').join('check-x.mjs') }),
  },
  {
    id: 'M13',
    rule: 'R13',
    why: '把那一类的候选来源换成别的（那一格变回空桌子）',
    apply: (s) => ({
      ...s,
      pfSources: s.pfSources
        .split('CandidateKind::UnansweredQuestion')
        .join('CandidateKind::TaskProgress'),
    }),
  },
  {
    id: 'M14',
    rule: 'R14',
    why: '拿掉「多老就不管了」那一档旋钮（僵尸提问会一直响）',
    apply: (s) => ({
      ...s,
      pfMod: s.pfMod
        .split('PREFRONTAL_PROACTIVE_UNANSWERED_MAX_AGE_SECONDS')
        .join('PREFRONTAL_PROACTIVE_X'),
    }),
  },
  {
    id: 'M15',
    rule: 'R15',
    why: '在来源面里塞投递（绕过抑制面直接发）',
    apply: (s) => ({ ...s, pfSources: s.pfSources + '\n        let _ = deliver(&message);\n' }),
  },
  {
    id: 'M16',
    rule: 'R16',
    why: '把「没有本地模型」那一档改回 60 秒（云端供应商费用又回来了）',
    apply: (s) => ({
      ...s,
      pfInterval: s.pfInterval
        .split('CLOUD_INTERVAL_SECONDS: u64 = 3600')
        .join('CLOUD_INTERVAL_SECONDS: u64 = 60'),
    }),
  },
  {
    id: 'M17',
    rule: 'R17',
    why: '把旧口径（引擎像本地）塞回判据（云端模型会被当成本地模型）',
    apply: (s) => ({
      ...s,
      pfInterval: s.pfInterval + '\n        let _ = info.provider_type == ProviderType::Ollama;\n',
    }),
  },
  {
    id: 'M18',
    rule: 'R18',
    why: '拿掉缓存的指纹命中（每个 tick 都重判一遍）',
    apply: (s) => ({
      ...s,
      pfInterval: s.pfInterval.split('cached.fingerprint == fingerprint').join('true'),
    }),
  },
  {
    id: 'M19',
    rule: 'R17',
    why: '在判据里塞一次模型调用（判频率变成要花钱）',
    apply: (s) => ({
      ...s,
      pfInterval: s.pfInterval + '\n        let _ = client.post("/v1/chat/completions");\n',
    }),
  },
  {
    id: 'M20',
    rule: 'R20',
    why: '方向一：把「neuron 云腿」那一档改成 60 秒（云端模型按 60 秒跑 ⇒ ⇒ 供应商费用失控）',
    apply: (s) => ({
      ...s,
      pfInterval: s.pfInterval
        .split('NeuronLeg::Cloud => CLOUD_INTERVAL_SECONDS,')
        .join('NeuronLeg::Cloud => LOCAL_INTERVAL_SECONDS,'),
    }),
  },
  {
    id: 'M21',
    rule: 'R20',
    why: '方向二：把「neuron 本地腿」那一档改成 3600 秒（本地模型被误判成「没有本地模型」）',
    apply: (s) => ({
      ...s,
      pfInterval: s.pfInterval
        .split('NeuronLeg::Local => LOCAL_INTERVAL_SECONDS,')
        .join('NeuronLeg::Local => CLOUD_INTERVAL_SECONDS,'),
    }),
  },
  {
    id: 'M22',
    rule: 'R21',
    why: '「判不出」那一格改按 60 秒跑（读不到就便宜 ⇒ ⇒ 供应商费用放大 60 倍）',
    apply: (s) => ({
      ...s,
      pfInterval: s.pfInterval
        .split('UNDECIDABLE_INTERVAL_SECONDS,')
        .join('LOCAL_INTERVAL_SECONDS,'),
    }),
  },
  {
    id: 'M23',
    rule: 'R21',
    why: '把「判不出」那一档的常量改成 60 秒（保守档没了）',
    apply: (s) => ({
      ...s,
      pfInterval: s.pfInterval
        .split('UNDECIDABLE_INTERVAL_SECONDS: u64 = CLOUD_INTERVAL_SECONDS')
        .join('UNDECIDABLE_INTERVAL_SECONDS: u64 = LOCAL_INTERVAL_SECONDS'),
    }),
  },
  {
    id: 'M24',
    rule: 'R22',
    why: '拿掉「前额叶配置的那一枚模型」这一格（退化成「有没有本地 provider」）',
    apply: (s) => ({
      ...s,
      pfInterval: s.pfInterval.split('configured_model').join('the_model'),
    }),
  },
  {
    id: 'M25',
    rule: 'R23',
    why: '回到「按窗口可见性二选一」那一版（用户拍板的是两件都要）',
    apply: (s) => ({
      ...s,
      proactiveInbox: s.proactiveInbox + '\nconst visible = await ports.isWindowVisible();\n',
    }),
  },
  {
    id: 'M26',
    rule: 'R23',
    why: '拿掉系统通知那一条路（又变回只有一条）',
    apply: (s) => ({
      ...s,
      proactiveInbox: s.proactiveInbox
        .split('const systemOk = await deliverToSystemNotification(body, ports);')
        .join(''),
    }),
  },
  {
    id: 'M27',
    rule: 'R23',
    why: '把 ack 口径改成「两条都成功才 ack」（用户在一条出口看到了也要重投 ⇒ ⇒ 重复打扰）',
    apply: (s) => ({
      ...s,
      proactiveInbox: s.proactiveInbox
        .split('return conversationOk || systemOk;')
        .join('return conversationOk && systemOk;'),
    }),
  },
  {
    id: 'M28',
    rule: 'R23',
    why: '接线那一面又往投递口里塞可见性（路由又回到二选一）',
    apply: (s) => ({
      ...s,
      app: s.app.split('appendToConversation: appendProactiveToConversation,').join(
        'appendToConversation: appendProactiveToConversation,\n            isWindowVisible: isWindowVisible,',
      ),
    }),
  },
];

function main() {
  const args = process.argv.slice(2);
  const selfTest = args.includes('--self-test');
  const rootIdx = args.indexOf('--root');
  const root = rootIdx >= 0 ? resolve(args[rootIdx + 1]) : REPO_ROOT;
  const sources = collectSources(root);

  if (selfTest) {
    const missing = undecidable(sources);
    if (missing.length > 0) {
      console.error('判不了：兄弟仓读不到（' + missing.join(', ') + '）⇒ ⇒ 不许拿「读不到」当「没问题」。');
      process.exit(2);
    }
    const baseline = runRules(sources);
    const red = baseline.filter((r) => !r.ok);
    if (red.length > 0) {
      console.error('✗ 底面本身是红的（先修底面，再谈自检）：');
      for (const r of red) console.error('  ✗ ' + r.id + ' ' + r.title + ' —— ' + r.detail);
      process.exit(1);
    }
    let caught = 0;
    for (const m of MUTATIONS) {
      const rule = RULES.find((r) => r.id === m.rule);
      const verdict = runRules(m.apply(sources)).find((r) => r.id === m.rule);
      if (verdict && !verdict.ok) {
        caught += 1;
        console.log('✓ ' + m.id + ' 逮住了 ' + m.rule + '（' + m.why + '）—— ' + verdict.detail);
      } else {
        console.log('✗ ' + m.id + ' 没逮住 ' + m.rule + '（' + m.why + '）');
      }
    }
    console.log('SELF_TEST ' + caught + '/' + MUTATIONS.length);
    process.exit(caught === MUTATIONS.length ? 0 : 1);
  }

  const missing = undecidable(sources);
  if (missing.length > 0) {
    console.error('判不了：兄弟仓读不到（' + missing.join(', ') + '）⇒ ⇒ 不许拿「读不到」当「没问题」。');
    process.exit(2);
  }

  const results = runRules(sources);
  let failed = 0;
  for (const r of results) {
    if (r.ok) {
      console.log('✓ ' + r.id + ' ' + r.title + ' —— ' + r.detail);
    } else {
      failed += 1;
      console.log('✗ ' + r.id + ' ' + r.title + ' —— ' + r.detail);
    }
  }
  console.log('PROACTIVE_PUSH ' + (results.length - failed) + '/' + results.length);
  process.exit(failed === 0 ? 0 : 1);
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  main();
}
