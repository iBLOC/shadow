#!/usr/bin/env node
/**
 * 桌面端浮层与滚动条闸 —— **入口**
 * ============================================================================
 *
 * ## 它补的是哪一格
 * ⚠️ 2026-12-15 实测：「桌面端这个菜单的阴影和滚动条问题一直没解决」——
 *   真因不是纪律松，是**没有尺子**：
 *   · 阴影：tailwind.config.ts 的 boxShadow 只覆盖 sm/md/lg ⇒ ⇒ shadow-xl 与
 *     **裸** shadow 落回 Tailwind v4 内建的硬编码 rgba；
 *   · 滚动条：App.css 里只有 4 条 ::-webkit-scrollbar* 私有伪元素，**没有**
 *     标准属性，而且滑块色写死 hsl(var(--border)) ⇒ ⇒ 明暗两套里滑块都几乎
 *     看不见（暗色 12% 白 / 亮色 90% 亮度）。
 * ⇒ ⇒ 这道闸把尺子补上。
 *
 * ## 五族判据（判据本体在 lib/desktop-overlay-surface.mjs）
 *   R1 阴影令牌化 —— boxShadow 覆盖表盖住 Tailwind v4 内建刻度的**全部档**，
 *      每档都指向 var(--shadow-elevation-*)；源码里不许散写 rgba 与 px
 *      ⚠️ 刻度口径＝**实装的 tailwindcss/theme.css**（读得到就以它为准）⇒ ⇒ 注册表
 *      那份手抄的名单只是镜像 ⇒ ⇒ 抄漏一档 ⇒ ⇒ 闸当场红（2026-12-15 独立复核补的那一格）
 *   R2 滚动条双写 —— 标准属性（scrollbar-width / scrollbar-color）与 WebKit
 *      私有伪元素必须同时在；取值全部来自 --scrollbar-* 令牌；明暗两套滑块色
 *      必须**不同**
 *   R3 浮层走原语 —— 源码里不许再出现手写浮层（role=menu/menuitem/listbox/dialog
 *      或 fixed inset-0 ＋ z-50）⇒ ⇒ 必须走仓内 ui/ 原语封装
 *   R4 孤儿浮层 —— 已知缺口名单里的组件必须仍无产品调用点
 *   R5 单一真相源 —— 滚动条规则只许出现在 styles/scrollbar.css 一处
 *
 * ## ⚠️ **掏空判据 ⇒ 普通跑 EXIT=1**
 * 每族判据的**变异用例并入普通路径** ⇒ ⇒ 判据被掏空（恒真）⇒ ⇒ 那条变异
 * 样本不会被判红 ⇒ ⇒ 闸在普通路径上直接红（kind=rule-disabled）。
 *
 * ## 退出码
 *   0 绿 ｜ 1 红（有违规／判据失能）｜ 2 判不了（读不到 ⇒ ≠ 没问题）
 *
 * ## 用法
 *   node scripts/check-desktop-overlay-surface.mjs
 *   node scripts/check-desktop-overlay-surface.mjs --self-test
 *   node scripts/check-desktop-overlay-surface.mjs --root=<仓根>
 */

import { runGate, runPositiveControls, POSITIVE_CONTROLS, REPO_ROOT } from './lib/desktop-overlay-surface.mjs';
import { RULE_COUNT, RULE_FAMILY_IDS } from './lib/desktop-overlay-surface-registry.mjs';

const line = '='.repeat(72);

/** 自检：每族判据的变异用例（改坏必须会红）＋ 若干正控（干净必须不红）。 */
export function selfTest() {
  const cases = [];
  const add = (name, run) => cases.push({ name, run });

  for (const c of POSITIVE_CONTROLS) {
    add(c.name, () => {
      let ok = false;
      try {
        ok = !!c.run();
      } catch (e) {
        ok = false;
      }
      return ok;
    });
  }

  const controls = runPositiveControls();
  add('正控：全部变异用例都被抓住 ⇒ 判据都活着（空失败名单）', () => controls.failed.length === 0);
  // ⚠️ **尺子自己也要被量** —— 族清单的数目必须等于登记的 RULE_COUNT
  //   ⇒ ⇒ 改了一族忘了改读数 ⇒ ⇒ 这里当场红（不许「打印着 N 族、实际跑 N-1 族」）。
  add('判据族数与 RULE_COUNT 一致（' + RULE_FAMILY_IDS.length + '/' + RULE_COUNT + '）',
    () => RULE_FAMILY_IDS.length === RULE_COUNT);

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
  const opts = { root: REPO_ROOT };
  for (const a of argv) {
    if (a.startsWith('--root=')) opts.root = a.slice('--root='.length);
  }
  return opts;
}

function main() {
  if (process.argv.includes('--self-test')) {
    const res = selfTest();
    for (const c of res.cases) console.log((res.failed.indexOf(c.name) >= 0 ? '❌ ' : '✔ ') + c.name);
    console.log('✅ 桌面端浮层/滚动条闸自检：' + res.passed + '/' + res.total + ' 条判据');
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
  console.log('桌面端浮层与滚动条闸 —— 阴影走令牌、滚动条双写、浮层走原语');
  console.log(line);
  console.log('▶ 扫描面：' + res.files + ' 个文件（' + res.sources + ' 个 ts/tsx ＋ CSS）｜ 仓根 ' + res.root);
  console.log('▶ 判据族：R1 阴影令牌化 / R2 滚动条双写 / R3 浮层走原语 / R4 孤儿浮层 / R5 单一真相源 / R6 菜单底座＝astryx / R7 astryx 阴影别名 / R8 浮层表面走浮层档 / R9 滚动条两套写法互斥 / R10 浮层内容层不许裸 border / R11 菜单面同一把尺 / R12 菜单滚动继承全局 / R13 旁支浮层走浮层档 / R14 投影全仓只有一个出处 / R15 浮层档只有一个拼法 / R16 一个浮层只画一个盒子 / R17 侧栏表面只许一层 ＋ 根盒不许越界');
  console.log('▶ 内建阴影刻度：' + (res.builtinScale ? res.builtinScale.join('／') : '（读不到）') + ' ｜ 来源：' + res.builtinScaleSource);

  if (res.violations.length) {
    console.log('');
    console.log('✗ 违规 ' + res.violations.length + ' 条：');
    for (const v of res.violations) {
      console.log('  [' + v.kind + '] ' + v.rel + (v.line ? ':' + v.line : ''));
      console.log('      ' + v.text);
      console.log('      ⇒ ' + v.why);
    }
  }

  if (res.cannotJudge.length) {
    console.log('');
    console.log('⚠️ 判不了 ' + res.cannotJudge.length + ' 格（≠ 没问题）：');
    for (const c of res.cannotJudge) console.log('  · ' + c.rel + ' ⇒ ' + c.why);
  }

  console.log('▶ 变异用例（并入普通跑）：' + (res.controls.total - res.controls.failed.length) + '/' + res.controls.total + ' 被抓住');

  if (res.cannotJudge.length) {
    console.log('⇒ ⇒ ⚠ 判不了（退出码 2）：读不到的部分**不算干净**。');
    process.exit(2);
  }
  if (res.violations.length > 0) {
    console.log('⇒ ⇒ ✗ 红：' + res.violations.length + ' 条违规（退出码 1）。');
    process.exit(1);
  }
  console.log('⇒ ⇒ ✓ 绿：' + RULE_COUNT + ' 族判据全过（退出码 0）。');
  process.exit(0);
}

main();

