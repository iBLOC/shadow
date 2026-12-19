#!/usr/bin/env node
/**
 * 菜单浮层**宽度普查** —— 真实浏览器真渲染，逐个菜单面量宽度。
 * ============================================================================
 *
 * ## 它量什么
 * 对**产品真实页面**（不是台架、不是复制品）里每一个能打开的菜单面：
 *   · 浮层实际渲染宽度（getBoundingClientRect().width）；
 *   · 侧栏基准宽度（Layout.tsx 的 aside）；
 *   · 判据：浮层宽度 <= 侧栏宽度。
 *
 * ## 为什么必须是真渲染
 * ⚠️ 宽度这件事**只有真浏览器能量** —— jsdom 没有布局 ⇒ ⇒ 量出来的是 0。
 * ⚠️ 而「面板＝触发器宽」这一族口径**写在组件库里**（astyx 把 menuWidth
 *   落成 popover 宿主的 --x-minWidth；Radix 把触发器像素宽写成行内 min-width）
 *   ⇒ ⇒ 不真渲染就看不见它。
 *
 * ## 量测本体在仓根（2026-12-19 菜单宽度那一刀）
 *   `scripts/lib/desktop-menu-width-render.mjs` —— **闸与本脚本共用同一份**
 *   ⇒ ⇒ 闸里量到的与这里量到的是同一套代码、同一批菜单面。
 *
 * ## 退出码
 *   0 绿（所有菜单面都不宽于侧栏）｜ 1 红（有面超宽）｜ 2 判不了（起不来）
 *
 * 用法：
 *   node scripts/census-menu-width.mjs --out=<目录>
 *   node scripts/census-menu-width.mjs --url=http://127.0.0.1:5199 --out=<目录>
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  REPO_ROOT,
  DESKTOP_DIR,
  measureMenuWidths,
  startStack,
} from "../../scripts/lib/desktop-menu-width-render.mjs";

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const i = a.indexOf("=");
    return i < 0 ? [a.replace(/^--/, ""), true] : [a.slice(2, i), a.slice(i + 1)];
  }),
);
const OUT = path.resolve(args.out || path.join(DESKTOP_DIR, "captures", "menu-width-census"));

let stack = null;
let url = args.url || null;
let brainUrl = process.env.CENSUS_BRAIN_URL || "http://127.0.0.1:8731";

if (!url) {
  console.log("▶ 起「替身大脑 + vite dev」……");
  stack = await startStack({ onLog: (l) => console.log("  " + l) });
  url = stack.url;
  brainUrl = stack.brainUrl;
}
console.log("▶ 应用：" + url + " ｜ 大脑：" + brainUrl);

let result;
try {
  result = await measureMenuWidths({ url, brainUrl, outDir: OUT });
} catch (e) {
  console.error("❌ 判不了：" + (e && e.message ? e.message : String(e)));
  if (stack) stack.stop();
  process.exit(2);
} finally {
  if (stack) stack.stop();
}

const report = result.report;
const reportFile = path.join(OUT, "report.json");
fs.writeFileSync(reportFile, JSON.stringify(report, null, 2), "utf8");
console.log("▶ 读数：" + path.relative(REPO_ROOT, reportFile));
console.log("▶ 截图：" + report.shots.length + " 张 → " + path.relative(REPO_ROOT, OUT));
for (const c of report.cases) {
  console.log("  · " + c.case + " → 面宽 " + c.width + "px ／ 侧栏 " + c.sidebarWidth + "px ／ " + (c.ok === false ? "✗ 超宽" : "✓"));
}
if (result.failures.length) {
  console.error("✗ 菜单宽度普查未过 " + result.failures.length + " 条：");
  for (const f of result.failures) console.error("  · " + f);
  process.exit(1);
}
console.log("✓ 所有菜单面都不宽于侧栏。");
process.exit(0);
