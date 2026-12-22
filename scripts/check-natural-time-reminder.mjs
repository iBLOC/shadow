#!/usr/bin/env node
/**
 * 「自然时间的提醒」那一族 —— 机器判据闸。
 * ============================================================================
 *
 * ## 这道闸钉的是什么
 *
 * 用户逐字：「我中午要去理发，还要给车充电，记得中午提醒我」⇒ ⇒ 整轮请求
 * **502**、提醒**一个都没建出来**。
 *
 * 真因（逐字读过源码）：脑仓 `src/lobes/task_store.rs` 的 `parse_remind_before`
 * **只认 `<N>min`／`<N>h`** ⇒ ⇒ 「中午」**解析失败** ⇒ ⇒ Err 冒泡 ⇒ ⇒
 * 转发面把它塌成 **5022**（用户看见「服务端挂了」）⇒ ⇒ 而那**只是他自己
 * 那句话没说清**。
 *
 * | 口径 | 判据 |
 * |---|---|
 * | **解析面在脑仓任务库** | `parse_remind_timing` 在位（与 `due_time` 的解析**同层同族**） |
 * | **相对形态不许回退** | `parse_remind_before` 旧口径仍在（`<N>min`／`<N>h` 一字未改） |
 * | **自然时间在位** | `parse_natural_at` ＋ 时段词表（中午／晚上／早上…） |
 * | **时区钉死** | Asia/Shanghai ＝ 固定 +08:00（`shanghai_wall`／`shanghai_instant`） |
 * | **绝对时刻另存一格** | `remind_at` ＋ `serde(default, skip_serializing_if)`（旧档读得进、JSON 不变） |
 * | **触发面认绝对形态** | `reminder_is_due` ＋ 宽限常量 ＋ 调度面调它 |
 * | **说人话** | 「没听懂」＋ 给得出替代写法（`12:30`／`30分钟后`） |
 * | **结构化错误那套** | `invalid_input`（`STRUCT_ERROR|4000|`）＋ `parse_struct_error`＋`status_for_code`＋`humanize_error` |
 * | **转发层不许塌 4xx** | `forward_to_prefrontal` 有 `is_client_error()` 分支并**升级成结构化错误** |
 * | **前额叶原生分支不许一律 5022** | `api/prefrontal.rs` 按**码**映射状态码 |
 * | **用户看得见的两面要说人话** | `tasks_admin.rs`（REST）＋ `shadow.rs`（流式）都过 `humanize_error` |
 * | **移动端那一格** | 大脑数字码 4000 ⇒ `FailureKind.invalidInput`（两端族表同款） |
 *
 * ## 为什么这道闸值得存在
 *
 * 摘掉上面任何一条 ⇒ ⇒ **编译照样过** ⇒ ⇒ 唯一的证据是**形状** ⇒ ⇒
 * 而这一族的病根恰恰是「**编得过、跑得起来、结果全错**」。
 *
 * ## ⚠️ **读的是哪一份内容**（2026-12-22 家族教训 ＋ 当天返工第二刀）
 *
 * ⚠️ **默认路径判的是兄弟仓「默认分支的尖端修订」**（`origin/master` →
 * `origin/main` → `origin/HEAD`，用 `git show` 读 blob）⇒ ⇒ 不是它的
 * **工作树**。
 * ⇒ ⇒ **为什么**：纪律闸调闸的方式是 `node <repo>/scripts/check-xxx.mjs
 * --self-test` ⇒ ⇒ **不带参数、不改 cwd** ⇒ ⇒ 走默认路径；本机脑仓主检出的
 * 工作树**落后一版**（被别刀的未提交改动占着 ⇒ ⇒ 本刀不许动它）⇒ ⇒ 旧版源码
 * ⇒ ⇒ R1–R11 全红 ⇒ ⇒ `--self-test` 0/9 ⇒ ⇒ 纪律闸判「闸自己坏了」。
 * ⇒ ⇒ **判「那一版」才是本闸要判的东西**（CI 上检出那一版 ＝ 同一个 commit）。
 * ⇒ ⇒ 显式 `--encephalon=<dir>` ⇒ ⇒ 判那个目录的**工作树**（指哪判哪）；
 * 显式 `--ref=<rev>` ⇒ ⇒ 判兄弟仓的那一版（**改前红**就是这么量的）。
 *
 * ⚠️ **读不到 ⇒ ⇒ 判不了（退出码 2），不许退化成「判红」** —— 三个 ref 都
 * 解析不到 ⇒ ⇒ 回落到工作树；仍读不到 ⇒ ⇒ 退出码 2。
 *
 * ⇒ ⇒ 所以它**必须说清自己读了哪一份** ⇒ ⇒ 打印两个仓根 ＋ **判的是哪一版**。
 *
 * ## 用法
 *
 *   node scripts/check-natural-time-reminder.mjs                    # 判（默认：兄弟仓默认分支尖端）
 *   node scripts/check-natural-time-reminder.mjs --self-test        # 自检（对抗式变异 ＋ 判不了路径）
 *   node scripts/check-natural-time-reminder.mjs --root=<dir>       # 指定 shadow 仓根
 *   node scripts/check-natural-time-reminder.mjs --encephalon=<dir> # 指定大脑仓根（判它的**工作树**）
 *   node scripts/check-natural-time-reminder.mjs --ref=<rev>        # 指定大脑仓的某一版
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（读不到源 ⇒ ≠ 没问题）。
 */

import { readFileSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 12;

/** 纯字符串计数（**禁正则** —— 正则会把「注释里写了」也算成「代码里有」）。 */
export function hits(src, needle) {
  if (!src || !needle) return 0;
  return src.split(needle).length - 1;
}

function readIfExists(p) {
  try { return readFileSync(p, 'utf8'); } catch { return null; }
}

function isDir(p) {
  try { return statSync(p).isDirectory(); } catch { return false; }
}

/**
 * ⚠️ **默认家族根是怎么定的**（2026-12-22 返工第二刀）：
 *   ① `LEDGER_FAMILY_ROOT` 环境变量（显式优先）；
 *   ② 仓根的上一级／上一级的上一级／上一级的上一级的上一级
 *      —— **哪一个下面有一个叫 `encephalon` 的目录**就是家族根；
 *   ③ 都没有 ⇒ ⇒ 退回「仓根的上一级」（⇒ ⇒ 兄弟仓读不到 ⇒ ⇒ 退出码 2「判不了」）。
 * ⇒ ⇒ 于是**默认调用**（纪律闸 `node scripts/check-xxx.mjs --self-test` 就是这么调的：
 *    **不带任何参数、不改 cwd**）**能自己定位到兄弟仓**，不靠传参。
 */

/** 兄弟仓默认分支的尖端修订（按序取第一个能解析的）。 */
export const DEFAULT_BRANCH_REFS = ['origin/master', 'origin/main', 'origin/HEAD'];

/** 跑一条 git 命令；跑不成（没 git／不是仓／ref 不在）⇒ ⇒ 返回 null。 */
function git(repo, args) {
  try {
    return execFileSync('git', ['-C', repo, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch {
    return null;
  }
}

/** 这个 ref 在这个仓里解得开吗？解得开 ⇒ ⇒ 返回它的 sha。 */
export function refExists(repo, ref) {
  const out = git(repo, ['rev-parse', '--verify', '--quiet', ref + '^{commit}']);
  return out === null ? null : out.trim();
}

/** 读某个 ref 下的一个文件（读不到 ⇒ ⇒ null ⇒ ⇒ 「判不了」而不是「判红」）。 */
export function readAtRef(repo, ref, relPath) {
  const out = git(repo, ['show', ref + ':' + relPath]);
  return out === null ? null : out;
}

/**
 * 大脑那一面要判的六个文件（相对兄弟仓根）。
 * ⚠️ **成表** ⇒ ⇒ 读「工作树」与读「某个 ref」两条路**不许各写一遍**（否则必漂）。
 */
export const BRAIN_FILES = [
  ['taskStore', 'src/lobes/task_store.rs'],
  ['apiError', 'src/api/error.rs'],
  ['prefrontalApi', 'src/api/prefrontal.rs'],
  ['shadowApi', 'src/api/shadow.rs'],
  ['tasksAdmin', 'src/api/tasks_admin.rs'],
  ['lobesMod', 'src/lobes/mod.rs'],
];

/**
 * ⚠️ **判的是哪一份**（2026-12-22 返工第二刀的真根因，readWorld 的兄弟）：
 *   纪律闸是怎么调这道闸的 ⇒ ⇒ `node <repo>/scripts/check-xxx.mjs --self-test`
 *   ⇒ ⇒ **不带任何参数、不改 cwd** ⇒ ⇒ 走的就是**默认路径**。
 *   而「默认路径」原来判的是兄弟仓的**工作树** ⇒ ⇒ 本机脑仓主检出的工作树
 *   **落后一版**（`94b04d6` —— 主检出被别刀的未提交改动占着 ⇒ ⇒ 本刀不许动它）
 *   ⇒ ⇒ 闸读到的是**旧一版源码** ⇒ ⇒ R1–R11 全红 ⇒ ⇒ `--self-test` 0/9
 *   ⇒ ⇒ 纪律闸判「闸自己坏了」（D2 `self-test-broken`）＋ 连带一条
 *   `debt-missing` ⇒ ⇒ **本刀自己新增 2 条违规**。
 *
 * ⇒ ⇒ **修法（走 (A) 的加强版：把「定位仓」升级成「定位那一版」）**：
 *   默认路径**按仓名在家族根下定位兄弟仓**（定位仓这件事原来就对）
 *   ⇒ ⇒ **把判定面锚到那个仓的默认分支尖端修订**
 *   （`origin/master` → `origin/main` → `origin/HEAD`，用 `git show` 读 blob）
 *   ⇒ ⇒ 本机读到的是**当前那一版**（含本刀的改动），CI 上读到的是**检出那一版**
 *   （两者同一个 commit）⇒ ⇒ **判据语义一个字没放宽**。
 *
 *   ⚠️ **读不到 ⇒ ⇒ 判不了（退出码 2），不许退化成「判红」**：
 *   · 三个 ref 都解析不到 ⇒ ⇒ 回落到**工作树**（本地在飞面照样能判）；
 *   · 判的那一版里文件不在 ⇒ ⇒ **判不了**（退出码 2）；
 *   ⇒ ⇒ 「兄弟仓读不到」**永远不会**被当成「那个仓没这个功能」。
 */
export function judgePlan(opts, encephalon) {
  if (!encephalon) return null;
  // ① 显式指定了 ref ⇒ ⇒ 就判那一版（显式 ⇒ 指哪判哪）。
  if (opts.ref) return { kind: 'ref', ref: opts.ref, label: opts.ref };
  // ② 显式指定了兄弟仓目录 ⇒ ⇒ 判那个目录的**工作树**（显式 ⇒ 指哪判哪）。
  if (opts.encephalon) return { kind: 'tree', label: '工作树' };
  // ③ 默认路径 ⇒ ⇒ 判兄弟仓**默认分支的尖端修订**（读不到 ⇒ ⇒ 回落到工作树）。
  for (const ref of DEFAULT_BRANCH_REFS) {
    const sha = refExists(encephalon, ref);
    if (sha) return { kind: 'ref', ref, sha, label: ref + '@' + sha.slice(0, 7) };
  }
  return { kind: 'tree', label: '工作树' };
}

/** 家族根 —— 兄弟仓（大脑）在它下面。 */
export function familyRoot(shadowRoot) {
  const cands = [];
  if (process.env.LEDGER_FAMILY_ROOT) cands.push(resolve(process.env.LEDGER_FAMILY_ROOT));
  cands.push(resolve(shadowRoot, '..'), resolve(shadowRoot, '../..'), resolve(shadowRoot, '../../..'));
  for (const c of cands) {
    if (isDir(join(c, 'encephalon'))) return c;
  }
  return resolve(shadowRoot, '..');
}

/** 找某个仓（先看显式路径，再看家族根，再看 shadow 仓根）。 */
export function findRepo(name, shadowRoot, explicit) {
  if (explicit) return isDir(explicit) ? explicit : null;
  const root = familyRoot(shadowRoot);
  for (const c of [join(root, name), join(shadowRoot, name)]) {
    if (isDir(c)) return c;
  }
  return null;
}

/** 读这一族要判的面 —— 读不到就记成 null（「判不了」不是「没问题」）。 */
export function readWorld(opts) {
  const encephalon = findRepo('encephalon', opts.shadowRoot, opts.encephalon);
  const w = {
    encephalon,
    shadowRoot: opts.shadowRoot,
    judged: null,
    taskStore: null, apiError: null, prefrontalApi: null,
    shadowApi: null, tasksAdmin: null, lobesMod: null, mobileClient: null,
  };
  if (encephalon) {
    const plan = judgePlan(opts, encephalon);
    w.judged = plan ? plan.label : null;
    if (plan) {
      for (const [key, rel] of BRAIN_FILES) {
        w[key] = plan.kind === 'ref'
          ? readAtRef(encephalon, plan.ref, rel)
          : readIfExists(join(encephalon, ...rel.split('/')));
      }
    }
  }
  w.mobileClient = readIfExists(join(
    opts.shadowRoot, 'shadow-mobile', 'lib', 'services', 'encephalon', 'encephalon_client.dart',
  ));
  return w;
}

/** 一条判据 ⇒ 一组违规说明（空数组＝成立）。 */
function need(w, file, label, ...needles) {
  const v = [];
  for (const n of needles) {
    if (hits(w[file], n) === 0) v.push(`${label}: 缺 ${JSON.stringify(n)}`);
  }
  return v;
}

/** 十二条判据 —— 每条只看**自己**那几个文件（改一处 ⇒ 恰好红一条）。 */
export function violationsIn(w) {
  const v = [];
  // R1 解析面入口（**与 due_time 同层同族** —— 在脑仓任务库，不在前额叶仓）。
  v.push(...need(w, 'taskStore', 'R1 解析面', 'pub fn parse_remind_timing('));
  // R2 相对形态不许回退 —— 旧函数与它的两支记法一字未改。
  v.push(...need(w, 'taskStore', 'R2 相对形态不回退',
    'fn parse_remind_before(', 'strip_suffix("min")', "strip_suffix('h')", 'RemindTiming::Before'));
  // R3 自然时间口径（时段词表 ＋ 那个解析口真的被调到了）。
  v.push(...need(w, 'taskStore', 'R3 自然时间',
    'fn parse_natural_at(', 'parse_natural_at(s, base)', '"中午"', '"晚上"', '"早上"'));
  // R4 时区钉死 —— Asia/Shanghai ＝ 固定 +08:00。
  v.push(...need(w, 'taskStore', 'R4 时区',
    'fn shanghai_wall(', 'fn shanghai_instant(', 'Duration::hours(8)'));
  // R5 绝对时刻另存一格（**旧档读得进 ＋ 老 JSON 不变**）。
  v.push(...need(w, 'taskStore', 'R5 绝对时刻那一格',
    'pub remind_at: Option<DateTime<Utc>>',
    '#[serde(default, skip_serializing_if = "Option::is_none")]'));
  // R6 触发面认绝对形态（**宽限常量** ＋ 调度面真的调它）。
  v.push(...need(w, 'taskStore', 'R6 触发面',
    'pub fn reminder_is_due(', 'REMIND_AT_GRACE_MINUTES', 'reminder.remind_at',
    'reminder_is_due(reminder, t.due_time, now)'));
  // R7 说人话 —— 「没听懂」＋ 给得出替代写法。
  v.push(...need(w, 'taskStore', 'R7 说人话',
    'fn unreadable_remind_before(', '没听懂', '12:30', '30分钟后'));
  // R8 结构化错误那套（生产者 ＋ 消费者 ＋ 还原人话）。
  v.push(...need(w, 'apiError', 'R8 结构化错误',
    'pub(crate) fn invalid_input(', 'STRUCT_ERROR|4000|',
    'pub(crate) fn parse_struct_error(', 'pub(crate) fn status_for_code(',
    'pub(crate) fn humanize_error('));
  // R9 转发层不许塌 4xx（下游 4xx ⇒ ⇒ 升级成结构化错误，不许包成 502 文案）。
  v.push(...need(w, 'lobesMod', 'R9 转发层',
    'is_client_error()', 'STRUCT_ERROR|{code}|'));
  // R10 前额叶原生分支不许一律 5022（按**码**映射状态码）。
  v.push(...need(w, 'prefrontalApi', 'R10 前额叶原生分支',
    'parse_struct_error(&e)', 'status_for_code(code)'));
  // R11 用户看得见的两面要说人话（REST 面 ＋ 流式面）。
  v.push(...need(w, 'tasksAdmin', 'R11 REST 面', 'humanize_error(&e)'));
  v.push(...need(w, 'shadowApi', 'R11 流式面', 'humanize_error(&e)', 'humanize_error(&message)'));
  // R12 移动端那一格 —— 大脑数字码 4000 ⇒ invalidInput（用户看得懂「你没说清」）。
  v.push(...need(w, 'mobileClient', 'R12 移动端族表',
    'case 4000:', 'FailureKind.invalidInput'));
  return v;
}

/**
 * 判定三态：**绿 / 红 / 判不了**。
 * ⚠️ 「读不到」**不是**「没问题」⇒ ⇒ 单独一档 ⇒ ⇒ 退出码 2。
 * ⚠️ 「读到的不是那一版」也算**判不了**，不许当成「那个仓没这个功能」。
 */
export function verdictOf(world) {
  const missing = REQUIRED.filter((k) => !world[k]);
  if (missing.length) return { verdict: 'cannot-judge', missing, violations: [] };
  const violations = violationsIn(world);
  return violations.length
    ? { verdict: 'red', missing: [], violations }
    : { verdict: 'ok', missing: [], violations: [] };
}

/** 变异清单 —— 每一条**恰好**让一条判据变红。 */
export const MUTATIONS = [
  {
    name: '变异① 自然时间分支被摘（「中午」又认不出来了 ⇒ ⇒ 又回 502）',
    mutate: (w) => {
      w.taskStore = w.taskStore.split('\n')
        .filter((l) => !l.includes('parse_natural_at(s, base)'))
        .join('\n');
    },
    expect: 'R3 自然时间',
  },
  {
    name: '变异② 时区口径被改（Asia/Shanghai ⇒ ⇒ 本机时区）',
    mutate: (w) => {
      w.taskStore = w.taskStore.split('Duration::hours(8)').join('Duration::hours(0)');
    },
    expect: 'R4 时区',
  },
  {
    name: '变异③ 绝对时刻那一格被摘（旧档兼容也没了）',
    mutate: (w) => {
      w.taskStore = w.taskStore.split('\n')
        .filter((l) => !l.includes('pub remind_at: Option<DateTime<Utc>>'))
        .join('\n');
    },
    expect: 'R5 绝对时刻那一格',
  },
  {
    name: '变异④ 触发面不认绝对形态（到点了也不响）',
    mutate: (w) => {
      w.taskStore = w.taskStore.split('\n')
        .filter((l) => !l.includes('reminder.remind_at'))
        .join('\n');
    },
    expect: 'R6 触发面',
  },
  {
    name: '变异⑤ 转发层把下游 4xx 塌成 502（用户只看见「服务端挂了」）',
    mutate: (w) => {
      w.lobesMod = w.lobesMod.split('\n')
        .filter((l) => !l.includes('is_client_error()'))
        .join('\n');
    },
    expect: 'R9 转发层',
  },
  {
    name: '变异⑥ 前额叶原生分支回到一律 5022',
    mutate: (w) => {
      w.prefrontalApi = w.prefrontalApi.split('\n')
        .filter((l) => !l.includes('parse_struct_error(&e)'))
        .join('\n');
    },
    expect: 'R10 前额叶原生分支',
  },
  {
    name: '变异⑦ 错误文案不说人话（又变成内部格式）',
    mutate: (w) => {
      w.taskStore = w.taskStore.split('没听懂').join('invalid');
    },
    expect: 'R7 说人话',
  },
  {
    name: '变异⑧ 码被改了（移动端那张族表就对不上了）',
    mutate: (w) => {
      w.apiError = w.apiError.split('STRUCT_ERROR|4000|').join('STRUCT_ERROR|4001|');
    },
    expect: 'R8 结构化错误',
  },
  {
    name: '变异⑨ 移动端那一格被摘（用户看不懂「这是他没说明白」）',
    mutate: (w) => {
      w.mobileClient = w.mobileClient.split('case 4000:').join('case 4001:');
    },
    expect: 'R12 移动端族表',
  },
];

function parseArgs(argv) {
  const opts = { shadowRoot: resolve(dirname(fileURLToPath(import.meta.url)), '..'), encephalon: null, ref: null };
  for (const a of argv) {
    if (a.startsWith('--root=')) opts.shadowRoot = resolve(a.slice('--root='.length));
    else if (a.startsWith('--encephalon=')) opts.encephalon = resolve(a.slice('--encephalon='.length));
    else if (a.startsWith('--ref=')) opts.ref = a.slice('--ref='.length);
  }
  return opts;
}

const REQUIRED = ['taskStore', 'apiError', 'prefrontalApi', 'shadowApi', 'tasksAdmin', 'lobesMod', 'mobileClient'];

if (!process.argv.includes('--self-test')) {
  const opts = parseArgs(process.argv.slice(2));
  const w = readWorld(opts);
  const v = verdictOf(w);
  // ⚠️ **说清读的是哪一份内容**（家族教训：工作树直跑 ≠ 某个 ref 的内容）。
  console.error(`[check-natural-time-reminder] 读的仓根：shadow=${opts.shadowRoot}  encephalon=${w.encephalon ?? '(没找到)'}`);
  console.error(`[check-natural-time-reminder] 判的是：${w.judged ?? '(没找到判面)'}`);
  if (v.verdict === 'cannot-judge') {
    console.error(`[check-natural-time-reminder] ❌ 判不了 —— 读不到：${v.missing.join(', ')}`);
    console.error(`[check-natural-time-reminder]    ⚠️ 读不到 ≠ 那个仓没这个功能 ⇒ ⇒ 不许当成「判红」（退出码 2）`);
    process.exit(2);
  }
  if (v.verdict === 'red') {
    console.error(`[check-natural-time-reminder] ❌ ${v.violations.length} 条不成立：`);
    for (const line of v.violations) console.error('  · ' + line);
    process.exit(1);
  }
  console.log(`[check-natural-time-reminder] ✔ 自然时间的提醒面全部成立（${RULE_COUNT}/${RULE_COUNT} 条判据）`);
  process.exit(0);
}

// ── 自检：对抗式变异（每条**恰好**红一条判据） ─────────────────────────────
const opts = parseArgs(process.argv.slice(2));
const base = readWorld(opts);
const baseVerdict = verdictOf(base);
if (baseVerdict.verdict === 'cannot-judge') {
  console.error(`[check-natural-time-reminder] ❌ 判不了 —— 读不到：${baseVerdict.missing.join(', ')}`);
  console.error(`[check-natural-time-reminder]    读的仓根：shadow=${opts.shadowRoot}  encephalon=${base.encephalon ?? '(没找到)'}`);
  console.error(`[check-natural-time-reminder]    ⚠️ 读不到 ≠ 那个仓没这个功能 ⇒ ⇒ 退出码 2「本机判不了」（纪律闸不判红）`);
  process.exit(2);
}
let caught = 0;
let bad = 0;
for (const m of MUTATIONS) {
  const w = { ...base };
  m.mutate(w);
  const v = violationsIn(w);
  const hit = v.filter((x) => x.startsWith(m.expect));
  const others = v.filter((x) => !x.startsWith(m.expect));
  if (hit.length === 1 && others.length === 0) {
    caught += 1;
  } else {
    bad += 1;
    console.error(`[check-natural-time-reminder] ❌ ${m.name} ⇒ ⇒ 期望恰好红「${m.expect}」一条，实际红了 ${v.length} 条：`);
    for (const line of v) console.error('     · ' + line);
  }
}
if (bad) {
  console.error(`[check-natural-time-reminder] ❌ 自检 ${caught}/${MUTATIONS.length}（${bad} 条没咬住）`);
  process.exit(1);
}
// ⚠️ **「判不了」这一档也要被自检覆盖**：纪律闸把退出码 2 当「本机判不了」⇒ ⇒ 不算违规
//    ⇒ ⇒ 但**不许**因此把「读不到 ⇒ 判红」这条退路留着 ⇒ ⇒ 自检必须能证明它走的是 2。
const emptyWorld = { ...base };
for (const k of REQUIRED) emptyWorld[k] = null;
const emptyVerdict = verdictOf(emptyWorld);
if (emptyVerdict.verdict !== 'cannot-judge' || emptyVerdict.missing.length !== REQUIRED.length) {
  console.error(`[check-natural-time-reminder] ❌ 「读不到 ⇒ 判不了（退出码 2）」这一档没被覆盖：空面判成了 ${emptyVerdict.verdict}`);
  process.exit(1);
}
console.log(`[check-natural-time-reminder] ✔ 自检 ${caught}/${MUTATIONS.length} —— 每条变异都恰好被逮住 ＋ 判不了路径 1/1（读不到 ⇒ 退出码 2，不许退化成判红）`);
process.exit(0);
