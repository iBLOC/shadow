#!/usr/bin/env node
/**
 * 桌面端菜单浮层**宽度**闸 —— 入口
 * ============================================================================
 *
 * ## 它补的是哪一格
 * ⚠️ 2026-12-17 宽度那一刀把「浮层宽度 ≤ 侧栏宽度」写进了 menus.css
 *   ⇒ ⇒ **但没有任何闸卡它** ⇒ ⇒ 删掉那一行，普通跑仍然 EXIT=0
 *   ⇒ ⇒ 「宽度」那一格是**瞎的**（失败长得像成功）。
 *
 * ## 两层判据（真实渲染优先，静态断言兜底）
 *   · **真渲染（主判据）** —— 真浏览器里打开**产品真实页面**的菜单，
 *     逐个量浮层实际宽度与侧栏宽度 ⇒ ⇒ 判「浮层 ≤ 侧栏」。
 *     ⚠️ 宽度只有真浏览器能量（jsdom 没有布局 ⇒ 量出 0）。
 *   · **静态（兜底）** —— 宽度三条口径（侧栏宽／浮层上限／触发器宽）
 *     是不是从**同一个令牌**出；四个菜单面是不是都被上限覆盖；
 *     源码里是不是还有散落的 px 常量。
 *
 * ## 退出码
 *   0 绿 ｜ 1 红（有违规／判据失能）｜ 2 判不了（读不到／量不到 ⇒ ≠ 没问题）
 *
 * ## 用法
 *   node scripts/check-desktop-menu-width.mjs
 *   node scripts/check-desktop-menu-width.mjs --self-test
 *   node scripts/check-desktop-menu-width.mjs --url=http://127.0.0.1:5199 --brain=http://127.0.0.1:8731
 *   node scripts/check-desktop-menu-width.mjs --static-only
 */

import {
  runGate,
  runPositiveControls,
  POSITIVE_CONTROLS,
  judgeRenderReport,
  REPO_ROOT,
} from './lib/desktop-menu-width.mjs';
import { RULE_COUNT } from './lib/desktop-menu-width-registry.mjs';
import { measureMenuWidths, startStack } from './lib/desktop-menu-width-render.mjs';

const line = '='.repeat(72);

/** 自检：每条判据的变异用例（改坏必须会红）＋ 若干正控（干净必须不红）。 */
export function selfTest() {
  const cases = [];
  for (const c of POSITIVE_CONTROLS) {
    cases.push({
      name: c.name,
      run: () => {
        let ok = false;
        try {
          ok = !!c.run();
        } catch (e) {
          ok = false;
        }
        return ok;
      },
    });
  }
  const controls = runPositiveControls();
  cases.push({
    name: '正控：全部变异用例都被抓住 ⇒ 判据都活着（空失败名单）',
    run: () => controls.failed.length === 0,
  });

  let passed = 0;
  const failed = [];
  for (const c of cases) {
    let ok = false;
    try {
      ok = !!c.run();
    } catch (e) {
      ok = false;
    }
    if (ok) passed += 1;
    else failed.push(c.name);
  }
  return { passed, total: cases.length, failed, cases };
}

function parseArgs(argv) {
  const opts = { root: REPO_ROOT, url: null, brain: null, staticOnly: false };
  for (const a of argv) {
    if (a.startsWith('--root=')) opts.root = a.slice('--root='.length);
    else if (a.startsWith('--url=')) opts.url = a.slice('--url='.length);
    else if (a.startsWith('--brain=')) opts.brain = a.slice('--brain='.length);
    else if (a === '--static-only') opts.staticOnly = true;
  }
  return opts;
}

/**
 * 真渲染那一层 —— 起「替身大脑 + vite dev」⇒ ⇒ 在真浏览器里逐个量菜单面。
 * @returns {{ ok: boolean, report?: object, violations?: object[], why?: string }}
 */
async function runRenderTier(opts) {
  let stack = null;
  try {
    let url = opts.url;
    let brain = opts.brain;
    if (!url) {
      stack = await startStack();
      url = stack.url;
      brain = stack.brainUrl;
    }
    if (!brain) throw new Error('没给 --brain，且没自己起替身大脑');
    const { report } = await measureMenuWidths({
      url,
      brainUrl: brain,
      outDir: undefined,
    });
    return { ok: true, report, violations: judgeRenderReport(report) };
  } catch (e) {
    return { ok: false, why: e && e.message ? e.message : String(e) };
  } finally {
    if (stack) stack.stop();
  }
}

async function main() {
  if (process.argv.includes('--self-test')) {
    const res = selfTest();
    for (const c of res.cases) {
      console.log((res.failed.indexOf(c.name) >= 0 ? '❌ ' : '✔ ') + c.name);
    }
    console.log('✅ 桌面端菜单宽度闸自检：' + res.passed + '/' + res.total + ' 条判据');
    if (res.failed.length) {
      console.error('❌ 自检没过：' + res.failed.join('、'));
      process.exit(1);
    }
    process.exit(0);
  }

  const opts = parseArgs(process.argv.slice(2));
  let res;
  try {
    res = runGate({ root: opts.root });
  } catch (e) {
    console.error('❌ 判不了：' + (e && e.message ? e.message : String(e)));
    process.exit(2);
  }

  console.log(line);
  console.log('桌面端菜单浮层宽度闸 —— 浮层宽度 ≤ 侧栏宽度');
  console.log(line);
  console.log('▶ 扫描面：' + res.files + ' 个源文件 ｜ 仓根 ' + res.root);
  console.log('▶ 判据族：W1 三条口径同源 / W2 四个菜单面被上限覆盖 / W3 侧栏吃令牌 / W4 触发器宽同源 / W5 宽度不散落 / W6 真渲染量测');

  if (res.violations.length) {
    console.log('');
    console.log('✗ 静态违规 ' + res.violations.length + ' 条：');
    for (const v of res.violations) {
      console.log('  [' + v.kind + '] ' + v.rel + (v.line ? ':' + v.line : ''));
      console.log('      ' + v.text);
      console.log('      ' + v.why);
    }
  }

  console.log('▶ 变异用例（并入普通跑）：' + (res.controls.total - res.controls.failed.length) + '/' + res.controls.total + ' 被抓住');

  // ── 真渲染那一层（主判据）────────────────────────────────────────────
  let render = { ok: false, why: '按 --static-only 跳过' };
  if (!opts.staticOnly) {
    console.log('▶ 真渲染量测（真浏览器 + 产品真实页面）……');
    render = await runRenderTier(opts);
  }
  if (render.ok) {
    const cases = render.report.cases || [];
    console.log('▶ 量到 ' + cases.length + ' 格（其中退役入口负向探针若干）：');
    for (const c of cases) {
      if (c.retired) {
        console.log('  · ' + c.case + ' → 退役入口' + (c.present ? '还在 ✗' : '不在 ✓'));
        continue;
      }
      console.log('  · ' + c.case + ' → 面宽 ' + c.width + 'px ／ 侧栏 ' + c.sidebarWidth + 'px ／ ' + (c.width > c.sidebarWidth ? '✗ 超宽' : '✓'));
    }
    if (render.violations.length) {
      console.log('');
      console.log('✗ 真渲染违规 ' + render.violations.length + ' 条：');
      for (const v of render.violations) {
        console.log('  [' + v.kind + '] ' + v.rel);
        console.log('      ' + v.text);
        console.log('      ' + v.why);
      }
    }
  } else {
    console.log('⚠️ 真渲染那一格**没跑成**：' + render.why);
    console.log('   ⇒ ⇒ 「浮层宽度 ≤ 侧栏宽度」这一格**没验成**（≠ 没问题）');
  }

  const violations = res.violations.concat(render.ok ? render.violations : []);
  const cannotJudge = res.cannotJudge.slice();
  if (!render.ok && !opts.staticOnly) {
    cannotJudge.push({ rel: '真渲染', why: render.why });
  }

  if (cannotJudge.length) {
    console.log('');
    console.log('⚠️ 判不了 ' + cannotJudge.length + ' 格（≠ 没问题）：');
    for (const c of cannotJudge) console.log('  · ' + c.rel + ' ⇒ ' + c.why);
  }

  if (violations.length > 0) {
    console.log('');
    console.log('⇒ ⇒ ✗ 红：' + violations.length + ' 条违规（退出码 1）。');
    process.exit(1);
  }
  if (cannotJudge.length) {
    console.log('');
    console.log('⇒ ⇒ ⚠ 判不了（退出码 2）：读不到／量不到的部分**不算干净**。');
    process.exit(2);
  }
  console.log('');
  console.log('⇒ ⇒ ✓ 绿：' + RULE_COUNT + ' 族判据全过（退出码 0）。');
  process.exit(0);
}

await main();
