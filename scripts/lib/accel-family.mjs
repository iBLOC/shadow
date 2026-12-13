/**
 * 加速链闸的**兄弟仓定位**（纯函数 · 零 I/O）——「家族根」怎么找。
 * ============================================================================
 *
 * ## 它管什么
 * 「neuron／端脑／大脑这三个仓在**哪儿**」—— 加速链闸的判据源全在它们身上。
 *
 * ## ⚠️ 为什么不能盲用「仓根的上一级」
 * 影子仓的默认找法是「从 shadow 仓旁边找 neuron」⇒ ⇒ **工作树布局**下，
 * 工作树旁边正好躺着 **.worktrees/neuron**（兄弟会话留下的**副本**）⇒ ⇒
 * 定位到的是**副本**而不是**真仓** ⇒ ⇒ 两种后果**必须分开说**：
 *   · 定位到**副本** ⇒ ⇒ 内容与真仓不同 ⇒ ⇒ 推导结果不同 ⇒ ⇒ **判红**
 *     （红的是「**树选错了**」，不是「产物坏了」）；
 *   · 定位**不到**   ⇒ ⇒ **判不了**（退出码 2）。
 *   ⚠️ 两者都**不是产物缺陷** ⇒ ⇒ 报告时不许混成一句。
 *
 * ## 这里的锚：影子仓的**主检出**
 * 工作树与主检出共用**同一条** git common dir ⇒ ⇒ 由 common dir 推出
 * 「主检出目录」再取其上一级 ⇒ ⇒ 两种布局指向**同一个**家族根
 * ⇒ ⇒ **结构性**地排除掉「工作树旁边那份副本」，而不是靠运气。
 * ⚠️ 候选还要**逐个验**（清单在不在 ＋ cargo 读不读得动 ⇒ ⇒ 两样都报出来），
 *   但**准入只看「清单在不在」**⇒ ⇒ 断口的仓**不**把整棵树换掉。
 *
 * 用法：
 *   import { familyCandidates, pickFamily, desktopPlan } from './lib/accel-family.mjs';
 */
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';

/** 路径归一（Windows 上大小写不敏感）。 */
export function normPath(p) {
  const r = String(resolve(p));
  return process.platform === 'win32' ? r.toLowerCase() : r;
}

/** 两个路径是不是同一个（Windows 上大小写不敏感）。 */
export function samePath(a, b) {
  return normPath(a) === normPath(b);
}

/**
 * a 是不是 b 的祖先**或就是它自己**。
 * ⚠️ 反过来（b 是 a 的祖先）**不算** ⇒ ⇒ 「工作树在主检出**里面**」时，
 *   工作树**不是**主检出的祖先 ⇒ ⇒ 这一格必须为 false。
 */
export function isAncestorOrSelf(a, b) {
  const rel = relative(resolve(a), resolve(b));
  if (rel === '') return true;
  if (rel.startsWith('..')) return false;
  return !isAbsolute(rel);
}

/**
 * 家族根候选（**顺序即优先级**；去重）。
 *
 * 候选的**来历**只有三种，都写进 why 里 ⇒ ⇒ 判不了时能逐条说清「试过哪儿」。
 *   ① 影子仓**主检出**的上一级 —— 本机主检出／CI／工作树三种布局**同一条**；
 *   ② 本仓目录的上一级 —— 老口径（IBLOC），只在「本仓是主检出」时才是真的；
 *   ③ 本仓目录本身 —— CI 里兄弟仓检在**仓内**的那种布局。
 *
 * ⚠️ ②③ 只在「本仓目录是主检出的祖先或就是它」时才成立 ⇒ ⇒
 *   **工作树布局下它们被结构性排除** ⇒ ⇒ 「工作树旁边那份副本」永远不会被选中。
 */
export function familyCandidates({ root, shadowCheckout }) {
  const out = [];
  const push = (path, why) => {
    if (!path) return;
    if (out.some((c) => samePath(c.path, path))) return;
    out.push({ path: resolve(path), why });
  };
  push(dirname(shadowCheckout), '影子仓主检出的上一级（兄弟仓与影子仓同层）');
  if (isAncestorOrSelf(root, shadowCheckout)) {
    push(dirname(root), '本仓目录的上一级（老口径 IBLOC）');
    push(root, '本仓目录本身（CI 里兄弟仓检在仓内的布局）');
  }
  return out;
}

/**
 * 逐个候选根试 —— **第一个探针说行的就是它**（探针可注入 ⇒ ⇒ 自检零 I/O）。
 * @param {Array<{path:string, why:string}>} candidates
 * @param {(path:string)=>{ok:boolean, detail?:string}} probe
 */
export function pickFamily(candidates, probe) {
  const attempts = [];
  for (const c of candidates) {
    const r = probe(c.path) || {};
    const row = { path: c.path, why: c.why, ok: !!r.ok, detail: r.detail || '' };
    attempts.push(row);
    if (row.ok) return { ok: true, path: c.path, why: c.why, attempts };
  }
  return { ok: false, path: null, why: '', attempts };
}

/**
 * 桌面端清单的落点：**native**（相对 path 依赖天然解析得到）／**mirror**（要造家族根镜像）／
 * **unavailable**（家族根都没定位到 ⇒ ⇒ 无从解析）。
 *
 * ⚠️ 桌面端清单在**影子仓内**（shadow-desktop/src-tauri），它的 path 依赖写的是
 *   「../../../<兄弟仓>」⇒ ⇒ 只在**影子仓主检出**位于家族根下一层时才成立
 *   ⇒ ⇒ **工作树布局下那份清单天然读不动** ⇒ ⇒ 得造镜像。
 */
export function desktopPlan({ root, familyRoot }) {
  if (!familyRoot) return 'unavailable';
  const srcTauri = join(root, 'shadow-desktop', 'src-tauri');
  const implied = dirname(dirname(dirname(srcTauri)));
  return samePath(implied, familyRoot) ? 'native' : 'mirror';
}

// ---------------------------------------------------------------------------
// 自检 —— 纯函数夹具（零 I/O、零兄弟仓依赖）。
// ---------------------------------------------------------------------------

export function accelFamilySelfTest() {
  const lines = [];
  let total = 0;
  let fails = 0;
  const T = (name, ok, detail) => {
    total += 1;
    if (!ok) fails += 1;
    lines.push((ok ? '  [PASS] ' : '  [FAIL] ') + name + (ok || !detail ? '' : '  => ' + detail));
  };

  // ① 归一：Windows 上大小写不敏感
  T('① normPath：Windows 上大小写不敏感',
    process.platform !== 'win32' || normPath('C:/A/b') === normPath('c:/a/B'),
    normPath('C:/A/b'));
  T('① samePath：同一路径判同',
    samePath('/w/shadow', '/w/shadow') && !samePath('/w/shadow', '/w/shadow2'));

  // ② 祖先关系：方向不许反
  T('② isAncestorOrSelf：自己对自己＝真', isAncestorOrSelf('/w/shadow', '/w/shadow'));
  T('② isAncestorOrSelf：祖先对后代＝真', isAncestorOrSelf('/w/shadow', '/w/shadow/.worktrees/wt'));
  T('② isAncestorOrSelf：后代对祖先＝**假**（方向不许反）',
    !isAncestorOrSelf('/w/shadow/.worktrees/wt', '/w/shadow'));
  T('② isAncestorOrSelf：同辈＝假', !isAncestorOrSelf('/w/shadow', '/w/other'));

  // ③ **工作树布局** ⇒ ⇒ 候选里**不许**出现 .worktrees（那是副本窝）
  const wt = familyCandidates({ root: '/w/shadow/.worktrees/wt', shadowCheckout: '/w/shadow' });
  T('③ 工作树布局：候选**只有一个**（＝家族根）', wt.length === 1, JSON.stringify(wt.map((c) => c.path)));
  T('③ 工作树布局：候选**不含** .worktrees 目录',
    !wt.some((c) => String(c.path).includes('.worktrees')), JSON.stringify(wt.map((c) => c.path)));
  T('③ 工作树布局：候选＝主检出的上一级',
    wt.length === 1 && samePath(wt[0].path, '/w'), JSON.stringify(wt.map((c) => c.path)));

  // ④ 主检出布局 ⇒ ⇒ 家族根 ＋ 仓内布局兜底
  const main = familyCandidates({ root: '/w/shadow', shadowCheckout: '/w/shadow' });
  T('④ 主检出布局：家族根在候选里', main.some((c) => samePath(c.path, '/w')), JSON.stringify(main.map((c) => c.path)));
  T('④ 主检出布局：仓内布局也在候选里', main.some((c) => samePath(c.path, '/w/shadow')), JSON.stringify(main.map((c) => c.path)));
  T('④ 主检出布局：候选去重（家族根只出现一次）',
    new Set(main.map((c) => normPath(c.path))).size === main.length, JSON.stringify(main.map((c) => c.path)));

  // ⑤ pickFamily：第一个探针说行的就是它；全败 ⇒ 记下每一条为什么败
  const picked = pickFamily(
    [{ path: '/a', why: '第一' }, { path: '/b', why: '第二' }],
    (p) => ({ ok: p === '/b', detail: p === '/a' ? '缺 telencephalon' : '' }),
  );
  T('⑤ pickFamily：选中第一个探针说行的候选', picked.ok && samePath(picked.path, '/b'));
  T('⑤ pickFamily：说行的候选有理由', picked.ok && picked.why === '第二');
  T('⑤ pickFamily：落选的候选也留下读数',
    picked.attempts.length === 2 && picked.attempts[0].detail === '缺 telencephalon');
  const none = pickFamily([{ path: '/a', why: '第一' }], () => ({ ok: false, detail: '清单不在' }));
  T('⑤ pickFamily：全败 ⇒ ok=false（**不是**当成通过）', !none.ok && none.path === null);
  T('⑤ pickFamily：全败 ⇒ 留下为什么败', none.attempts.length === 1 && none.attempts[0].detail === '清单不在');

  // ⑥ 桌面端清单：native ／ mirror ／ unavailable
  T('⑥ desktopPlan：主检出布局 ⇒ native',
    desktopPlan({ root: '/w/shadow', familyRoot: '/w' }) === 'native');
  T('⑥ desktopPlan：工作树布局 ⇒ mirror',
    desktopPlan({ root: '/w/shadow/.worktrees/wt', familyRoot: '/w' }) === 'mirror');
  T('⑥ desktopPlan：家族根没定位到 ⇒ unavailable',
    desktopPlan({ root: '/w/shadow/.worktrees/wt', familyRoot: null }) === 'unavailable');

  return { code: fails === 0 ? 0 : 1, out: lines.join('\n'), total, fails };
}

if (process.argv[1] && process.argv[1].endsWith('accel-family.mjs') && process.argv.includes('--self-test')) {
  const r = accelFamilySelfTest();
  console.log(r.out);
  console.log('accel-family 自检：' + (r.total - r.fails) + '/' + r.total);
  process.exit(r.code);
}
