#!/usr/bin/env node
/**
 * 桌面端**组件库统一**闸 —— 入口（2026-12-20 组件库统一那一刀）
 * ============================================================================
 *
 * ## 它补的是哪一格
 * ⚠️ 「组件库统一」在 master 上**只做了一半**：菜单底座已经回到 astryx
 *   （2026-12-16），但**对话框／确认框**还坐在 Radix 上，**问卷**还坐在
 *   shadcn 上 ⇒ ⇒ 同一个界面里两套底座 ⇒ ⇒ 「已经换成最新的组件库方案了吗」
 *   这一问，答案只能是「一半」。
 * ⚠️ 这一刀把对话框／确认框换到 astryx、并把手写浮层清掉 ⇒ ⇒ 这一族把
 *   「底座＝组件库」**钉死**：改了就得改判据，不许悄悄回退。
 *
 * ## 八族判据（判据本体在 lib/desktop-menu-library.mjs）
 *   L1 底座＝组件库（import 锚点 ＋ 已迁走的包不许再 import）
 *   L2 残留依赖白名单（每个留下的第三方 UI 包都必须带理由）
 *   L3 手写浮层清零（role=dialog / fixed inset-0 / modal-backdrop…）
 *   L4 **阴影残留**（静态：投影必须来自 --shadow-overlay；包裹层不许画影）
 *   L5 滚动条单一真相源
 *   L6 面宽上限由侧栏宽度令牌派生
 *   L7 真渲染（可选，--render）：逐面读回 computed 投影／滚动条／面宽
 *   L8 维护态弹层的角色与可关性契约（组件库在 required 档会强制 role=alertdialog
 *      ⇒ ⇒ 维护态弹层走 blocking 档 ＋ 产品用例仍断言 role=dialog）
 *
 * ## 退出码
 *   0 绿 ｜ 1 红（有违规／判据失能）｜ 2 判不了（读不到／量不到 ⇒ ≠ 没问题）
 *
 * ## 用法
 *   node scripts/check-desktop-menu-library.mjs
 *   node scripts/check-desktop-menu-library.mjs --self-test
 *   node scripts/check-desktop-menu-library.mjs --render
 */

import {
  runGate,
  runPositiveControls,
  judgeRenderReport,
  REPO_ROOT,
} from './lib/desktop-menu-library.mjs';

const line = '='.repeat(72);

/** 自检：每族判据的变异用例（改坏必须会红）＋ 正控（干净必须不红）。 */
export function selfTest() {
  const cases = [];

  // ⚠️ **变异用例**：每一族都有一枚「改坏必须会红」的样本 ⇒ ⇒ 判据被掏空
  //   （恒真）时，那枚样本**不会**被判红 ⇒ ⇒ 自检当场红 ⇒ ⇒ 尺子自己
  //   得证明自己会红。
  const controls = runPositiveControls();
  for (const c of controls.results) {
    cases.push({ name: c.name, run: () => c.caught });
  }

  cases.push({
    name: '正控：全部变异用例都被抓住 ⇒ 判据都活着（空失败名单）',
    run: () => controls.failed.length === 0,
  });

  // ⚠️ **正控（干净树）**：当前仓必须是**零违规** ⇒ ⇒ 免得「永远红」
  //   也算「自检通过」。
  cases.push({
    name: '正控：当前树（干净）⇒ 零违规',
    run: () => {
      try {
        return runGate({ root: REPO_ROOT }).violations.length === 0;
      } catch {
        return false;
      }
    },
  });

  let passed = 0;
  const failed = [];
  for (const c of cases) {
    let ok = false;
    try {
      ok = !!c.run();
    } catch {
      ok = false;
    }
    if (ok) passed += 1;
    else failed.push(c.name);
  }
  return { passed, total: cases.length, failed, cases };
}

function parseArgs(argv) {
  const opts = { root: REPO_ROOT, render: false };
  for (const a of argv) {
    if (a.startsWith('--root=')) opts.root = a.slice('--root='.length);
    else if (a === '--render') opts.render = true;
  }
  return opts;
}

/**
 * 真渲染那一层（可选）—— 起「替身大脑 + vite dev」⇒ ⇒ 在**真浏览器**里
 * 逐个菜单面读回：computed 投影（与令牌逐字比）、包裹层投影、滚动条槽位、
 * 面宽 vs 上限。
 */
async function runRenderTier(opts) {
  let stack = null;
  try {
    const { startStack, measureMenuWidths } = await import('./lib/desktop-menu-width-render.mjs');
    stack = await startStack();
    const { report } = await measureMenuWidths({
      url: stack.url,
      brainUrl: stack.brainUrl,
      outDir: undefined,
    });
    return { ok: true, report, violations: judgeRenderReport(report, { token: '--shadow-overlay' }) };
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
    console.log('✅ 桌面端组件库统一闸自检：' + res.passed + '/' + res.total + ' 条判据');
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
  console.log('桌面端组件库统一闸 —— 底座＝组件库、阴影走令牌、滚动条单一真相源');
  console.log(line);
  console.log('▶ 扫描面：' + res.files + ' 个源文件 ｜ 仓根 ' + res.root);
  console.log('▶ 判据族：L1 底座＝组件库 / L2 残留依赖白名单 / L3 手写浮层清零 / L4 阴影残留 / L5 滚动条单一真相源 / L6 面宽上限由侧栏令牌派生 / L7 真渲染 / L8 维护态弹层的角色与可关性契约');

  if (res.violations.length) {
    console.log('');
    console.log('✗ 违规 ' + res.violations.length + ' 条：');
    for (const v of res.violations) {
      console.log('  [' + v.kind + '] ' + v.rel + (v.line ? ':' + v.line : ''));
      console.log('      ' + v.text);
      console.log('      ⇒ ' + v.why);
    }
  }

  console.log('▶ 变异用例（并入普通跑）：' + (res.controls.total - res.controls.failed.length) + '/' + res.controls.total + ' 被抓住');

  let render = { ok: false, why: '未开 --render（真渲染那一格默认不跑 ⇒ ⇒ 不当绿、也不当红）' };
  if (opts.render) {
    console.log('▶ 真渲染量测（真浏览器 + 产品真实页面）……');
    render = await runRenderTier(opts);
  }
  const violations = res.violations.slice();
  const cannotJudge = res.cannotJudge.slice();
  if (opts.render) {
    if (render.ok) {
      const cases = render.report.cases || [];
      console.log('▶ 真渲染读到 ' + cases.length + ' 个菜单面：');
      for (const c of cases) {
        console.log('  · ' + c.case);
        console.log('      面宽 ' + c.width + 'px ／ 上限令牌 ' + (c.capToken || '?') +
          ' ／ 侧栏令牌 ' + (c.sidebarToken || '?'));
        console.log('      投影＝浮层档？ ' + (c.shadowMatchesToken ? '是' : '**否**') +
          ' ／ 包裹层无影？ ' + (c.wrapperShadowIsNone === null ? '（无包裹层）' : (c.wrapperShadowIsNone ? '是' : '**否**')) +
          ' ／ 滚动条槽位 ' + c.scrollbarGutter + 'px（令牌 ' + (c.scrollbarWidthToken || '?') + '）');
      }
      if (render.violations.length) {
        console.log('');
        console.log('✗ 真渲染违规 ' + render.violations.length + ' 条：');
        for (const v of render.violations) {
          console.log('  [' + v.kind + '] ' + v.rel);
          console.log('      ' + v.text);
          console.log('      ⇒ ' + v.why);
        }
      }
      violations.push(...render.violations);
    } else {
      console.log('⚠️ 真渲染那一格**没跑成**：' + render.why);
      console.log('   ⇒ ⇒ 「阴影残留／滚动条／面宽」这一格**没验成**（≠ 没问题）');
      cannotJudge.push({ rel: '真渲染', why: render.why });
    }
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
  console.log('⇒ ⇒ ✓ 绿：' + res.files + ' 个源文件逐条过完（退出码 0）。');
  process.exit(0);
}

await main();
