#!/usr/bin/env node
/**
 * **确认卡的动作名闸** —— 端脑出的那两个按钮，客户端必须**认得**（2026-12-09）。
 *
 * ## 它守什么
 *
 * 端脑那张带「确认／取消」的卡用的是**官方基础目录**的 `Button` ⇒ ⇒ 动作名
 * 由**端脑**定 ⇒ ⇒ 客户端**必须认同一个名字** ⇒ ⇒ 不认 ⇒ ⇒ 按钮**看得见、
 * 点了没反应**（假按钮）⇒ ⇒ 这一族失败**长得像成功**（界面正常、按钮在、
 * 什么也没发生）⇒ ⇒ 用户只会觉得「这破卡片」。
 *
 * ⚠️ **三头各有一份字面量**（Rust 端脑 ／ Dart 移动端 ／ TS 桌面端）
 * ⇒ ⇒ **三份必漂** ⇒ ⇒ 所以要有这一闸：**逐字比对**。
 *
 * ⚠️ **为什么用「静态抽文本」而不是运行时比对**：Dart 那一侧要 Flutter 环境
 * ⇒ ⇒ 闸必须是**纯文本**的 ⇒ ⇒ CI 与本机都能跑 ⇒ ⇒ 判据不许依赖运行环境。
 *
 * ## 退出码
 *
 *   0 绿；1 红（三头漂了／自检红）；2 **源没读全**（端脑仓不在场）
 *   ⇒ ⇒ 「没红」不等于「没问题」。
 *
 * ## 用法
 *
 *   node scripts/check-task-confirm-card.mjs
 *   node scripts/check-task-confirm-card.mjs --self-test
 *   ENDBRAIN_REPO=C:/Projects/iBLOC/telencephalon node scripts/check-task-confirm-card.mjs
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { stripComments } from './lib/strip-comments.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');
const FAMILY = resolve(REPO, '..');

const ENDBRAIN = process.env.ENDBRAIN_REPO
  ? resolve(process.env.ENDBRAIN_REPO)
  : join(FAMILY, 'telencephalon');

const RUST = join(ENDBRAIN, 'src', 'a2a', 'a2ui_v1.rs');
const DART = join(REPO, 'shadow-mobile', 'lib', 'services', 'a2ui', 'task_confirm_action.dart');
const TS = join(REPO, 'shadow-desktop', 'src', 'lib', 'taskConfirmAction.ts');

const CELLS = ['confirm', 'cancel', 'taskIdKey'];

/** Rust 侧：三个 `pub const`。 */
function extractRust(text) {
  const code = stripComments(text, { nested: true, rust: true });
  const pick = (name) => {
    const m = code.match(new RegExp('pub const ' + name + ':\\s*&str\\s*=\\s*"([^"]+)"'));
    return m ? m[1] : null;
  };
  return {
    confirm: pick('TASK_CONFIRM_ACTION'),
    cancel: pick('TASK_CANCEL_ACTION'),
    taskIdKey: pick('TASK_ID_CONTEXT_KEY'),
  };
}

/** Dart 侧：三个 `static const String`。 */
function extractDart(text) {
  const code = stripComments(text, { nested: false, rust: false });
  const pick = (name) => {
    const m = code.match(new RegExp("static const String " + name + " = '([^']+)'"));
    return m ? m[1] : null;
  };
  return {
    confirm: pick('confirm'),
    cancel: pick('cancel'),
    taskIdKey: pick('taskIdKey'),
  };
}

/** TS 侧：三个 `export const`。 */
function extractTs(text) {
  const code = stripComments(text, { nested: false, rust: false });
  const pick = (name) => {
    const m = code.match(new RegExp("export const " + name + " = '([^']+)'"));
    return m ? m[1] : null;
  };
  return {
    confirm: pick('TASK_CONFIRM_ACTION'),
    cancel: pick('TASK_CANCEL_ACTION'),
    taskIdKey: pick('TASK_ID_CONTEXT_KEY'),
  };
}

/** 三头是否逐字一致（缺的那一格算**不一致** ⇒ ⇒ 不许悄悄放过）。 */
function drift(rows) {
  const bad = [];
  for (const cell of CELLS) {
    const values = rows.map((row) => row[cell]);
    if (values.some((v) => v === null || v === undefined)) {
      bad.push({ cell, values, why: '读不出来' });
      continue;
    }
    if (new Set(values).size > 1) bad.push({ cell, values, why: '漂了' });
  }
  return bad;
}

function readHead(path) {
  if (!existsSync(path)) return null;
  return readFileSync(path, 'utf8');
}

function report(rows, bad) {
  for (const row of rows) {
    const cells = CELLS.map((cell) => cell + '=' + String(row[cell])).join('  ');
    console.log('  ' + row.side.padEnd(10) + cells);
  }
  if (bad.length === 0) {
    console.log('✅ 三头逐字一致');
    return 0;
  }
  // ⚠️ **「被测物还不在场」与「被测物坏了」是**两件事** ⇒ ⇒ ⇒ 退出码必须分开。
  //
  // ⇒ ⇒ **端脑那一头三个字面量一个都读不出来** ⇒ ⇒ ⇒ 那张卡还在**分支**上、
  // ⇒ ⇒ ⇒ 没合进 master ⇒ ⇒ ⇒ 这一格**判不了**（退出码 2）⇒ ⇒ ⇒ 不是「有问题」。
  // ⇒ ⇒ ⇒ 而「读得出**一部分**」⇒ ⇒ ⇒ 那才是**真的漂了** ⇒ ⇒ ⇒ 红（退出码 1）。
  const endbrain = rows.find((r) => r.side === '端脑');
  const endbrainAllMissing =
    !!endbrain &&
    CELLS.every((c) => endbrain[c] === null || endbrain[c] === undefined);
  if (endbrainAllMissing) {
    console.log(
      '⚠️ **判不了**（端脑那一头**三个字面量一个都读不出来** ⇒ ⇒ 那张卡还在分支上、没合进 master ⇒ ⇒ ⇒ 这一格**判不了**，不是「有问题」）'
    );
    return 2;
  }
  for (const b of bad) {
    const missing = b.values.filter((v) => v === null || v === undefined).length;
    const why = missing
      ? b.why + '（' +
        b.values
          .map((v, i) => rows[i].side + '=' + String(v))
          .join(' ／ ') +
        '）⇒ ⇒ **那一头还没有这三个字面量**（端脑那条分支还没合进 master？端脑仓不在场就整道判不了）'
      : b.why + '（' + b.values.map((v) => String(v)).join(' ／ ') + '）';
    console.log('❌ ' + b.cell + '：' + why);
  }
  return 1;
}

function collect() {
  const dartText = readHead(DART);
  const tsText = readHead(TS);
  if (!dartText || !tsText) {
    console.log('❌ 客户端那两个文件读不到：' + (!dartText ? DART : TS));
    return null;
  }
  const rows = [
    { side: '移动端', ...extractDart(dartText) },
    { side: '桌面端', ...extractTs(tsText) },
  ];
  const rustText = readHead(RUST);
  if (rustText) {
    rows.unshift({ side: '端脑', ...extractRust(rustText) });
  }
  return { rows, endbrainPresent: Boolean(rustText) };
}

function main() {
  const selfTest = process.argv.includes('--self-test');
  const collected = collect();
  if (!collected) return 2;
  const { rows, endbrainPresent } = collected;

  if (selfTest) {
    // ⚠️ **尺子必须自己失明得住**：注入一处漂移 ⇒ ⇒ 必须**恰好**报出那一格。
    const clients = rows.filter((row) => row.side !== '端脑');
    const mutated = clients.map((row, i) => (i === 0 ? { ...row, confirm: 'confirmTaskX' } : row));
    const bad = drift(mutated);
    const ok = bad.length === 1 && bad[0].cell === 'confirm';
    // ⚠️ **自检只量两端**（端脑那一头在**真判**里量）⇒ ⇒ 端脑仓在不在场
    // **不许**影响自检 ⇒ ⇒ 否则「端脑那条分支还没合」会把自检也弄红。
    const checks = [
      {
        name: '两端都读得出三个字面量',
        ok: clients.length === 2 && clients.every((row) => CELLS.every((cell) => row[cell])),
      },
      {
        name: '注入漂移 ⇒ 恰好报出 confirm 一格',
        ok,
      },
    ];
    const passed = checks.filter((c) => c.ok).length;
    for (const c of checks) console.log((c.ok ? '  ✔ ' : '  ✘ ') + c.name);
    // ⚠️ **可数读数**（仓里「闸纪律」那一档：自检必须印出 N/N ⇒ ⇒ 读数才可比）。
    console.log(`✅ 自检 ${passed}/${checks.length}`);
    return passed === checks.length ? 0 : 1;
  }

  console.log('确认卡的动作名 —— 三头对账（端脑仓：' + ENDBRAIN + '）');
  const bad = drift(rows);
  const code = report(rows, bad);
  if (code !== 0) return code;
  if (!endbrainPresent) {
    console.log('⚠️ 端脑那一头：**判不了**（找不到 ' + RUST + '）⇒ ⇒ 「没红」不等于「没问题」');
    // ⚠️ **显式的 2** —— 「判不了」这一档必须是**代码位**的调用 ⇒ ⇒ 不许
    // 只靠返回值（那分不开「判不了」与「真有问题」）。
    process.exit(2);
  }
  return 0;
}

process.exit(main());
