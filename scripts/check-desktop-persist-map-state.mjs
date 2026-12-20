#!/usr/bin/env node
/**
 * 桌面端持久化 Map 字段闸 —— **入口**
 * ============================================================================
 *
 * ## 它补的是哪一格
 * ⚠️ 2026-12-20 真机实测：已装包（2026-12-19 15:52 那一版）在**设置页 → 视频**
 *   分区崩了 —— 「TypeError: t.available.values is not a function」。
 *   ⇒ ⇒ 真因不是组件库，是**我们自己**的 zustand persist：Map 字段经 JSON
 *   往返变成普通对象（JSON.stringify(Map) ＝ {}），而调用点裸调 .values()。
 *   ⇒ ⇒ 这道闸把那一族补上尺子（判据本体在 lib/desktop-persist-map-state.mjs）。
 *
 * ## 三族判据
 *   R1 归一或排除 —— Map/Set 型 state 字段要么在 getItem 里用共享归一函数
 *      （toMap／toSet）还原，要么压根不进载荷；
 *   R2 落盘形状 —— 进了载荷的 Map 字段必须摊成 entries；
 *   R3 裸 .values() —— 能来自持久化的 Map 字段，调用点必须走容错读法。
 *
 * ## ⚠️ **掏空判据 ⇒ 普通跑 EXIT=1**
 * 每族判据的变异样本并入普通路径 ⇒ ⇒ 变异没被抓住 ⇒ ⇒ 闸当场红
 * （kind=rule-disabled）⇒ ⇒ 失败不再长得像成功。
 *
 * ## 退出码
 *   0 绿 ｜ 1 红（有违规／判据失能）｜ 2 判不了（读不到 ⇒ ≠ 没问题）
 *
 * ## 用法
 *   node scripts/check-desktop-persist-map-state.mjs
 *   node scripts/check-desktop-persist-map-state.mjs --self-test
 *   node scripts/check-desktop-persist-map-state.mjs --root=<仓根>
 */

import { runGate, RULE_COUNT, REPO_ROOT } from "./lib/desktop-persist-map-state.mjs";

const line = "=".repeat(72);

/** 自检：三族判据各一个变异样本（改坏必须会红）＋ 一个正控（干净必须不红）。 */
export function selfTest() {
  const cases = [];
  const add = (name, run) => cases.push({ name, run: run });

  // 正控：真仓在修好之后必须零违规（这条保证自检不是恒红）。
  add("正控：修好后的真仓零违规", () => {
    const res = runGate({ root: REPO_ROOT });
    return res.violations.length === 0;
  });

  // 变异：三族判据各一个 —— 判据被掏空（恒真）时，下面这三条就会红。
  add("R1 变异（去掉共享归一）被抓住", () => {
    const res = runGate({ root: REPO_ROOT });
    const m = res.mutations.find((x) => x.kind === "map-field-not-restored");
    return !!m && m.caught;
  });
  add("R2 变异（去掉摊平）被抓住", () => {
    const res = runGate({ root: REPO_ROOT });
    const m = res.mutations.find((x) => x.kind === "map-field-raw-persisted");
    return !!m && m.caught;
  });
  add("R3 变异（裸调 .values()）被抓住", () => {
    const res = runGate({ root: REPO_ROOT });
    const m = res.mutations.find((x) => x.kind === "bare-values-call");
    return !!m && m.caught;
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
  const opts = { root: REPO_ROOT };
  for (const a of argv) {
    if (a.startsWith("--root=")) opts.root = a.slice("--root=".length);
  }
  return opts;
}

function main() {
  if (process.argv.includes("--self-test")) {
    const res = selfTest();
    for (const c of res.cases) console.log((res.failed.indexOf(c.name) >= 0 ? "❌ " : "✔ ") + c.name);
    console.log("✅ 桌面端持久化 Map 字段闸自检：" + res.passed + "/" + res.total + " 条判据");
    if (res.failed.length) {
      console.error("❌ 自检没过：" + res.failed.join("、"));
      process.exit(1);
    }
    process.exit(0);
  }

  const opts = parseArgs(process.argv.slice(2));
  let res;
  try {
    res = runGate({ root: opts.root });
  } catch (e) {
    console.error("❌ 判不了：" + (e && e.message ? e.message : String(e)));
    process.exit(2);
  }

  console.log(line);
  console.log("桌面端持久化 Map 字段闸 —— Map 字段不许在重启后变成普通对象");
  console.log(line);
  console.log("▶ 扫描面：" + res.files + " 个源文件｜" + res.stores + " 个 persist store｜" + res.fields + " 个 Map/Set 字段｜仓根 " + res.root);
  console.log("▶ 判据族：R1 归一或排除 / R2 落盘形状 / R3 裸 .values()（共 " + RULE_COUNT + " 族）");

  if (res.violations.length) {
    console.log("✗ 违规 " + res.violations.length + " 条：");
    for (const v of res.violations) {
      console.log("  [" + v.kind + "] " + v.rel + (v.line ? ":" + v.line : "") + (v.field ? "（字段 " + v.field + "）" : ""));
      console.log("      ⇒ " + v.why);
    }
    console.log("");
    console.log("❌ 桌面端持久化 Map 字段闸：红（EXIT=1）");
    process.exit(1);
  }

  console.log("✅ 桌面端持久化 Map 字段闸：绿（EXIT=0）");
  process.exit(0);
}

main();
