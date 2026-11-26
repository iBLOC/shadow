#!/usr/bin/env node
/**
 * 「一轮对话的控制面」的闸 —— **等待回复期间**两端能做什么，钉在同一份口径上。
 *
 * ## 它盯的是什么（2026-11-26 那一刀）
 *
 * 用户逐字提的那几件事，**在两端都曾经一件都不成立**：
 *
 * · 移动端长按消息的「撤销」**第一行就是 `if (state.isLoading) return;`**
 *   ⇒ ⇒ 流式期间点了**什么都不会发生**（写死的空操作）；
 * · 两端**都没有**可中止那一轮的按钮 ⇒ ⇒ 想停只能杀进程；
 * · 两端**都不能**在等待期发下一条（桌面端那条 Enter 键的路还**绕过了**
 *   被禁用的发送钮 ⇒ ⇒ 真会并发发两条 ⇒ ⇒ 「正在回复」的指示灯说假话）；
 * · 两端**都没有**队列 ⇒ ⇒ 「排队」与「打断」两族语义不存在。
 *
 * ⇒ ⇒ 这一道闸钉**两端同口径**的那一套：停止按钮、两种模式（默认排队）、
 * 队列可推入打断、停止后自动发队首、**两端都真的叫端脑取消**（不是只断
 * 本地流）、以及**停止的顺序**（先叫端脑、再断本地）。
 *
 * ## 为什么还要钉**顺序**（T10）
 *
 * ⚠️ 「先断本地流、再叫端脑取消」⇒ ⇒ 端脑那一侧的驱动**被 drop**
 * ⇒ ⇒ 它的取消令牌**没人处理** ⇒ ⇒ **不落库** ⇒ ⇒ 「停止」在用户那边
 * 成了，服务端那边那一轮**从对话里消失了** ⇒ ⇒ **失败长得像成功**。
 *
 * ⇒ ⇒ 顺序不是风格问题 ⇒ ⇒ 它是**这一族能不能成立**的前提 ⇒ ⇒ 机器判。
 *
 * ## 为什么**判端脑那条路由**（T5）
 *
 * 两端都调 `POST /shadow/v1/conversations/{id}/ag-ui:cancel` ⇒ ⇒ 若端脑
 * **没有**这条路由 ⇒ ⇒ 两端那一跳**404** ⇒ ⇒ 「停止」在客户端看着生效
 * 了（本地断了），在服务端却**什么都没停** ⇒ ⇒ 「失败长得像成功」。
 *
 * ⚠️ **端脑不在 ⇒ ⇒ 退出码 2（判不了）**，不是绿（纪律 D5）。
 *
 * ## 用法
 *
 *   node scripts/check-chat-turn-control.mjs              # 判
 *   node scripts/check-chat-turn-control.mjs --self-test  # 判据自检
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（源没读全 ⇒ ≠ 没问题）。
 */

import { readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { sibling } from './lib/sibling-repo.mjs';

const HERE = resolve(fileURLToPath(new URL('.', import.meta.url)));
const REPO_ROOT = resolve(HERE, '..');

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 10;

/**
 * 判据要读的那几份源（**两端各一份 ＋ 端脑一份**）。
 *
 * ⚠️ **为什么把「读了什么」也列出来**：自检要喂**合成夹具**（不碰真盘）
 * ⇒ ⇒ 判据本身必须是**纯函数**（只吃这些字符串）⇒ ⇒ 「尺子自己坏了」
 * 那一格才测得到。
 */
export const SOURCES = {
  desktopPage: 'shadow-desktop/src/pages/ConversationPage.tsx',
  desktopTurn: 'shadow-desktop/src/lib/chatTurnControl.ts',
  desktopClient: 'shadow-desktop/src/lib/telencephalonClient.ts',
  mobileBar: 'shadow-mobile/lib/widgets/chat/unified_input_bar.dart',
  mobileTurn: 'shadow-mobile/lib/chat_turn_control.dart',
  mobileClient: 'shadow-mobile/lib/services/telencephalon/telencephalon_client.dart',
  mobileView: 'shadow-mobile/lib/widgets/chat/local_chat_view.dart',
};

/** 端脑那份（**兄弟仓**）—— 路由表在 `src/api/shadow.rs`。 */
export const ENDBRAIN_ROUTE_FILE = 'src/api/shadow.rs';

/** 端脑那条路由的**路径**（两端调的就是它）。 */
export const CANCEL_ROUTE = '/shadow/v1/conversations/{id}/ag-ui:cancel';

/** 取一段函数的正文（从 `name` 那行到下一个同缩进的 `};`）。 */
function functionBody(src, name) {
  const start = src.indexOf(name);
  if (start < 0) return '';
  const end = src.indexOf('\n  };', start);
  return end < 0 ? src.slice(start) : src.slice(start, end);
}

/**
 * **抽出发送模式的那两个名字**（**两种语言各认各的写法**）。
 *
 * ⚠️ **为什么不能只 grep 一边**：桌面端是**字符串联合类型**
 * （`type ChatSendMode = 'queue' | 'interrupt'`）⇒ ⇒ `ChatSendMode.xxx`
 * 在它那儿**一个都匹配不到** ⇒ ⇒ 只按一边抽 ⇒ ⇒ **规则静默放行**
 * ⇒ ⇒ 那道闸就是**恒绿**的假闸 ⇒ ⇒（本闸的第一版就踩了这个 ⇒ ⇒
 * 自检当场逮到）。
///
/// ⇒ ⇒ 桌面端抽**引号里的字**，移动端抽**枚举的标识符** ⇒ ⇒ 两边
/// 抽出来的**名字集合**逐字比。
 */
export function modeNames(src) {
  if (!src) return [];
  const ts = src.match(/ChatSendMode\s*=\s*([^;]+);/);
  if (ts) {
    return (ts[1].match(/'([a-zA-Z]+)'/g) || []).map((s) => s.replace(/'/g, ''));
  }
  const dart = src.match(/enum\s+ChatSendMode\s*\{([^}]*)\}/);
  if (dart) {
    return (dart[1].match(/[a-zA-Z]+/g) || []).filter((n) => n !== 'const');
  }
  return [];
}

/**
 * 判定（**纯函数** ⇒ 自检能逐条钉住它）。
 *
 * @param files  源文本（键见 {@link SOURCES}）＋ `endbrainRoutes`（端脑路由表）
 * @returns     发现的问题（每条 `{rule, detail}`）
 */
export function judge(files) {
  const findings = [];
  const add = (rule, detail) => findings.push({ rule, detail });

  const desktopPage = files.desktopPage || '';
  const desktopTurn = files.desktopTurn || '';
  const desktopClient = files.desktopClient || '';
  const mobileBar = files.mobileBar || '';
  const mobileTurn = files.mobileTurn || '';
  const mobileClient = files.mobileClient || '';
  const mobileView = files.mobileView || '';
  const endbrainRoutes = files.endbrainRoutes || '';

  // ---- T1 桌面端有「停止」入口 --------------------------------------
  if (!desktopPage.includes('stopActiveTurn')) {
    add('T1', '桌面端没有「停止」这一格（ ConversationPage.tsx 里找不到 stopActiveTurn）');
  } else if (!desktopPage.includes('conversation.stopGenerating')) {
    add('T1', '桌面端的停止钮没有文案键（conversation.stopGenerating 缺失）');
  }

  // ---- T2 移动端有「停止」入口 --------------------------------------
  if (!mobileBar.includes('Icons.stop_circle_outlined')) {
    add('T2', '移动端输入条里没有停止钮（unified_input_bar.dart 缺 Icons.stop_circle_outlined）');
  }
  if (!mobileBar.includes('onStop')) {
    add('T2', '移动端输入条没有 onStop 回调（那一格点了没反应）');
  }

  // ---- T3 两端都有两种模式，且默认是「排队」 -------------------------
  for (const [side, src] of [['桌面端', desktopTurn], ['移动端', mobileTurn]]) {
    if (!src.includes('ChatSendMode')) {
      add('T3', side + '没有 ChatSendMode（两种模式不存在）');
      continue;
    }
    if (!src.includes('queue') || !src.includes('interrupt')) {
      add('T3', side + '的发送模式不齐（queue / interrupt 两个都要在）');
    }
    // ⚠️ **默认必须是排队** —— 「打断」会掐掉正在跑的推理 ⇒ ⇒ 那要显式选。
    if (!/mode:\s*['"]?queue|mode = ChatSendMode\.queue|ChatSendMode\.queue/.test(src)) {
      add('T3', side + '的默认模式不是「排队」（误触会掐掉正在跑的推理）');
    }
  }

  // ---- T4 两端都真的叫端脑取消 --------------------------------------
  if (!desktopClient.includes('ag-ui:cancel')) {
    add('T4', '桌面端没有调端脑的取消端点（ag-ui:cancel）⇒ ⇒ 停止只停在客户端');
  }
  if (!mobileClient.includes('ag-ui:cancel')) {
    add('T4', '移动端没有调端脑的取消端点（ag-ui:cancel）⇒ ⇒ 停止只停在客户端');
  }

  // ---- T5 端脑真的有那条路由 ----------------------------------------
  if (!endbrainRoutes.includes('ag-ui:cancel')) {
    add('T5', '端脑没有那条取消路由（' + CANCEL_ROUTE + '）⇒ ⇒ 两端那一跳 404');
  }

  // ---- T6 两端的模式枚举**逐字同形** --------------------------------
  //
  // ⚠️ **两边都必须抽得出名字** ⇒ ⇒ 抽不出**本身**就是一条发现 ⇒ ⇒
  // 不许「一边抽不到 ⇒ 跳过这一条」（那等于**恒绿**的假闸）。
  const desktopModes = modeNames(desktopTurn).sort();
  const mobileModes = modeNames(mobileTurn).sort();
  if (desktopModes.length === 0 || mobileModes.length === 0) {
    add('T6', '有一端抽不出发送模式的名字（桌面端 [' + desktopModes.join(',') + '] ／ 移动端 [' + mobileModes.join(',') + ']）⇒ ⇒ 这一格没法比');
  } else if (desktopModes.join(',') !== mobileModes.join(',')) {
    add('T6', '两端的模式枚举**不一致**（桌面端 ' + desktopModes.join(',') + ' ／ 移动端 ' + mobileModes.join(',') + '）⇒ ⇒ 两端各说各话');
  }

  // ---- T7 移动端的「撤销」在生成中变成「停止生成」 -------------------
  if (!mobileView.includes('chatStopGenerating')) {
    add('T7', '移动端没有「停止生成」这一格文案（长按菜单还是只会写「撤销」）');
  }
  if (!mobileView.includes('isGenerating')) {
    add('T7', '移动端没有「这一条正在生成」的判定（撤销那一项还是写死的空操作）');
  }

  // ---- T8 两端都有「已停止」标记 ------------------------------------
  if (!desktopPage.includes('conversation.stopped')) {
    add('T8', '桌面端没有「已停止」标记（半截回复会让人以为它跑完了）');
  }
  if (!mobileView.includes('chatStopped')) {
    add('T8', '移动端没有「已停止」标记（半截回复会让人以为它跑完了）');
  }

  // ---- T9 两端都接了「队列项 → 推入打断」 ----------------------------
  if (!desktopPage.includes('promoteQueued')) {
    add('T9', '桌面端没有接「队列项 → 立即发送」（推入打断不存在）');
  }
  if (!mobileView.includes('promoteQueued')) {
    add('T9', '移动端没有接「队列项 → 立即发送」（推入打断不存在）');
  }

  // ---- T10 停止的**顺序**：先叫端脑、再断本地 -------------------------
  const desktopStop = functionBody(desktopPage, 'const stopActiveTurn');
  const desktopCancelAt = desktopStop.indexOf('cancelAguiTurn');
  const desktopAbortAt = desktopStop.indexOf('.abort()');
  if (desktopCancelAt < 0 || desktopAbortAt < 0) {
    add('T10', '桌面端的停止没有同时做「叫端脑取消」与「断本地流」两件事');
  } else if (desktopCancelAt > desktopAbortAt) {
    add('T10', '桌面端**先断了本地流才叫端脑取消** ⇒ ⇒ 端脑那一轮不会被落库 ⇒ ⇒ 「停止」像是生效了、对话里却少了一轮');
  }

  const mobileStop = functionBody(
    files.mobileProvider || '',
    'Future<void> stopCurrentTurn',
  );
  const mobileCancelAt = mobileStop.indexOf('cancelAguiTurn');
  const mobileAbortAt = mobileStop.indexOf('_activeTurnCancel?.cancel()');
  if (mobileCancelAt < 0 || mobileAbortAt < 0) {
    add('T10', '移动端的停止没有同时做「叫端脑取消」与「断本地流」两件事');
  } else if (mobileCancelAt > mobileAbortAt) {
    add('T10', '移动端**先断了本地流才叫端脑取消** ⇒ ⇒ 端脑那一轮不会被落库 ⇒ ⇒ 「停止」像是生效了、对话里却少了一轮');
  }

  return findings;
}

/** 读真源（**读不到就是判不了**，不是绿）。 */
function readSources() {
  const files = {};
  for (const [key, rel] of Object.entries(SOURCES)) {
    const path = join(REPO_ROOT, rel);
    if (!existsSync(path)) return { files: null, missing: rel };
    files[key] = readFileSync(path, 'utf8');
  }
  // ⚠️ **provider 那一份**（停止的顺序在它里面）—— 不是「界面」那一层。
  const providerRel = 'shadow-mobile/lib/providers/chat_provider.dart';
  const providerPath = join(REPO_ROOT, providerRel);
  if (!existsSync(providerPath)) return { files: null, missing: providerRel };
  files.mobileProvider = readFileSync(providerPath, 'utf8');

  const endbrainRoot = sibling(REPO_ROOT, 'telencephalon');
  const routePath = join(endbrainRoot, ENDBRAIN_ROUTE_FILE);
  if (!existsSync(routePath)) return { files: null, missing: 'telencephalon/' + ENDBRAIN_ROUTE_FILE };
  files.endbrainRoutes = readFileSync(routePath, 'utf8');
  return { files, missing: null };
}

function main() {
  const { files, missing } = readSources();
  if (!files) {
    console.error('⚠️ 判不了：读不到 ' + missing + '（源没读全 ⇒ ≠ 没问题）');
    process.exit(2);
  }
  const findings = judge(files);
  if (findings.length === 0) {
    console.log('✅ 「一轮对话的控制面」两端同口径（' + RULE_COUNT + '/' + RULE_COUNT + ' 条判据全绿）');
    process.exit(0);
  }
  console.error('❌ 「一轮对话的控制面」发现 ' + findings.length + ' 处：');
  for (const f of findings) {
    console.error('  [' + f.rule + '] ' + f.detail);
  }
  process.exit(1);
}

function selfTest() {
  const good = {
    desktopPage: [
      "const stopActiveTurn = async () => {",
      "  await telencephalonClient.cancelAguiTurn(convId);",
      "  turnAbortRef.current?.abort();",
      "};",
      "const promoteQueued = async (queueId: string) => {};",
      "t('conversation.stopGenerating')",
      "t('conversation.stopped')",
    ].join('\n'),
    desktopTurn: [
      "export type ChatSendMode = 'queue' | 'interrupt';",
      "mode: 'queue',",
    ].join('\n'),
    desktopClient: "async cancelAguiTurn(id: string) { return this.request('/shadow/v1/conversations/' + id + '/ag-ui:cancel'); }",
    mobileBar: "Icon(Icons.stop_circle_outlined) ... onStop",
    mobileTurn: [
      "enum ChatSendMode { queue, interrupt }",
      "mode: ChatSendMode.queue,",
    ].join('\n'),
    mobileClient: "Future<Map<String, dynamic>> cancelAguiTurn(String id) { return _post('/shadow/v1/conversations/$id/ag-ui:cancel', {}); }",
    mobileView: "final isGenerating = true; l10n.chatStopGenerating; l10n.chatStopped; promoteQueued(id)",
    mobileProvider: [
      "Future<void> stopCurrentTurn() async {",
      "  await _telencephalonClient.cancelAguiTurn(sessionId);",
      "  _activeTurnCancel?.cancel();",
      "}",
    ].join('\n'),
    endbrainRoutes: '"/shadow/v1/conversations/{id}/ag-ui:cancel",',
  };

  const clone = (v) => JSON.parse(JSON.stringify(v));
  const mutate = (base, fn) => {
    const c = clone(base);
    fn(c);
    return c;
  };

  const broken = [
    ['T1', '桌面端的停止钮没了', mutate(good, (c) => { c.desktopPage = c.desktopPage.replace('stopActiveTurn', 'stopX'); c.desktopPage = c.desktopPage.replace('conversation.stopGenerating', 'x'); })],
    ['T2', '移动端的停止钮没了', mutate(good, (c) => { c.mobileBar = 'nothing here'; })],
    ['T3', '移动端的默认模式改成「打断」', mutate(good, (c) => { c.mobileTurn = c.mobileTurn.replace('ChatSendMode.queue', 'ChatSendMode.interrupt'); })],
    ['T3', '桌面端少了一种模式', mutate(good, (c) => { c.desktopTurn = "export type ChatSendMode = 'queue';"; })],
    ['T4', '桌面端不叫端脑取消了', mutate(good, (c) => { c.desktopClient = c.desktopClient.replace('ag-ui:cancel', 'ag-ui:stop'); })],
    ['T5', '端脑没有那条路由', mutate(good, (c) => { c.endbrainRoutes = '"/shadow/v1/conversations/{id}/ag-ui:stream",'; })],
    ['T6', '两端的模式枚举不一致（移动端把 interrupt 改名成 steer）', mutate(good, (c) => { c.mobileTurn = c.mobileTurn.replace('interrupt', 'steer'); })],
    ['T6', '两端的模式枚举抽不出名字（桌面的类型定义被删了）', mutate(good, (c) => { c.desktopTurn = "export type ChatSendMode = 'queue' | 'interrupt';"; c.desktopTurn = c.desktopTurn.replace('ChatSendMode =', 'Other ='); })],
    ['T7', '移动端的长按菜单还是只会写「撤销」', mutate(good, (c) => { c.mobileView = c.mobileView.replace('chatStopGenerating', 'messageActionUndo'); c.mobileView = c.mobileView.replace('isGenerating', 'isOld'); })],
    ['T8', '桌面端没有「已停止」标记', mutate(good, (c) => { c.desktopPage = c.desktopPage.replace('conversation.stopped', 'x'); })],
    ['T9', '移动端没接「立即发送」', mutate(good, (c) => { c.mobileView = c.mobileView.replace('promoteQueued', 'sendIt'); })],
    ['T10', '桌面端先断本地流才叫端脑', mutate(good, (c) => {
      c.desktopPage = c.desktopPage.replace(
        "  await telencephalonClient.cancelAguiTurn(convId);\n  turnAbortRef.current?.abort();",
        "  turnAbortRef.current?.abort();\n  await telencephalonClient.cancelAguiTurn(convId);",
      );
    })],
    ['T10', '移动端先断本地流才叫端脑', mutate(good, (c) => {
      c.mobileProvider = c.mobileProvider.replace(
        "  await _telencephalonClient.cancelAguiTurn(sessionId);\n  _activeTurnCancel?.cancel();",
        "  _activeTurnCancel?.cancel();\n  await _telencephalonClient.cancelAguiTurn(sessionId);",
      );
    })],
  ];

  let total = 0;
  let failed = 0;
  const check = (name, cond) => {
    total += 1;
    if (!cond) failed += 1;
    console.log((cond ? '  [PASS] ' : '  [FAIL] ') + name);
  };

  const clean = judge(good);
  check('合规夹具 ⇒ 零条发现（发现 ' + clean.length + ' 条）', clean.length === 0);
  check('判据条数 = ' + RULE_COUNT, RULE_COUNT === 10);

  for (const row of broken) {
    const findings = judge(row[2]);
    const hit = findings.some((f) => f.rule === row[0]);
    check('坏法「' + row[1] + '」⇒ 当场逮到 ' + row[0] + '（发现 ' + findings.length + ' 条）', hit);
  }

  console.log('判据自检：' + (total - failed) + '/' + total);
  if (failed > 0) {
    console.error('❌ 判据自检没过');
    process.exit(1);
  }
  process.exit(0);
}

if (process.argv.includes('--self-test')) {
  selfTest();
} else {
  main();
}
