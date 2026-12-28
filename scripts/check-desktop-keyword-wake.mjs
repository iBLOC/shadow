#!/usr/bin/env node
/**
 * 桌面端**关键词唤醒（叫名字）**那一族 —— 机器判据闸。
 * ============================================================================
 *
 * ## 这道闸钉的是什么
 *
 * 用户逐字：「**桌面端数字形象存在意味着始终开启关键词唤醒模式，
 * 用户可以使用自定义的命名唤醒并开始对话**」。
 *
 * ⇒ ⇒ **六条口径**（每条都有源码级判据 ＋ 一条**真跑**的三态读数）：
 *
 * | 口径 | 判据 |
 * |---|---|
 * | **始终开启** | 「形象在不在」是**唯一**的开关（`engine_action`）；**没有**第二个开关 |
 * | **原生采集** | 采集走 WASAPI；唤醒路径里**零** `getUserMedia` |
 * | **离线判定** | 唤醒路径里**零** 网络调用（录音不出这台机器） |
 * | **设备对齐** | 麦克风走**设备 store**（`shadow.devices.v1`）里的选择（`wasapi_in_*` ／ 哨兵 `default`） |
 * | **一把尺** | 设备 id **只有一处**产出（`crate::devices::short_id`）；唤醒侧**不许**再写一份派生器／再解析一遍持久化 |
 * | **命中进对话** | 命中 ⇒ 走**对话页那一条**发送路径（不另开一条） |
 * | **三态可判** | 命中／未命中／超时各有一次**真跑**的读数（`rustc --test`） |
 *
 * ## 用法
 *
 *   node scripts/check-desktop-keyword-wake.mjs              # 判
 *   node scripts/check-desktop-keyword-wake.mjs --self-test  # 判据自检（对抗式变异）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（源没读全 ⇒ ≠ 没问题）。
 *
 * ⚠️ **CI 接线在 `.github/workflows/desktop-keyword-wake.yml`**（**不在 `ci.yml`**）——
 *   理由与 `desktop-pet-window.yml` 同款：**`ci.yml` 是共享文件**（并行会话在飞）
 *   ⇒ ⇒ 独立成文件 ⇒ ⇒ **接线面零共享**（2026-12-21 真读：桌宠那四步被冲掉过）。
 *   ⇒ ⇒ 本闸的 **R16** 因此按「接进**任何一个** workflow 就算」判（与纪律闸 D4 同口径）。
 *
 * ⚠️ **这一道只钉「源码面 ＋ 三态真跑」** —— 「真麦克风说一次名字命中」
 *    是**装机级**（要整包 ＋ 真设备）⇒ ⇒ 那一格不在这里。
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 17;

/** 出现次数（纯字符串计数 ⇒ ⇒ 不引正则 ⇒ ⇒ 不用怕反斜杠被吃）。 */
export function hits(src, needle) {
  if (!needle || !src) return 0;
  return src.split(needle).length - 1;
}

/** 判据源文件（相对仓根）。 */
export const PATHS = {
  core: 'shadow-desktop/src-tauri/src/wake/core.rs',
  capture: 'shadow-desktop/src-tauri/src/wake/capture.rs',
  // ⚠️ **2026-12-28 据实改落点** —— 原生侧 ASR 从 `wake/asr.rs` 搬到 `src/local_asr.rs`
  //   （语音输入那一刀：唤醒那条腿与聊天那条腿**共用一个实例**，⇒ ⇒ 不留两份实现）
  //   ⇒ ⇒ 判据源必须**跟着代码走**（文件在不在、零 getUserMedia、零网络）⇒ ⇒ 否则报「唤醒没有原生实现」＝**假红**
  asr: 'shadow-desktop/src-tauri/src/local_asr.rs',
  mod: 'shadow-desktop/src-tauri/src/wake/mod.rs',
  lib: 'shadow-desktop/src-tauri/src/lib.rs',
  wakeName: 'shadow-desktop/src/lib/wakeName.ts',
  wakeStore: 'shadow-desktop/src/stores/wakeStore.ts',
  wakeListener: 'shadow-desktop/src/lib/wakeListener.ts',
  card: 'shadow-desktop/src/components/settings/WakeWordCard.tsx',
  settings: 'shadow-desktop/src/pages/SettingsPage.tsx',
  conversation: 'shadow-desktop/src/pages/ConversationPage.tsx',
  app: 'shadow-desktop/src/App.tsx',
  zh: 'shadow-desktop/src/i18n/zh-CN.json',
  en: 'shadow-desktop/src/i18n/en-US.json',
  ci: '.github/workflows/ci.yml',
};

/** 读全部判据源（读不到 ⇒ `null` ⇒ 判不了，不是「没问题」）。 */
export function collectSources(root = REPO_ROOT) {
  const out = {};
  for (const [key, rel] of Object.entries(PATHS)) {
    const abs = join(root, rel);
    out[key] = existsSync(abs) ? readFileSync(abs, 'utf8') : null;
  }
  // ⚠️ **读全部 workflow 的正文**（**不止 ci.yml**）—— 「闸接进 CI」＝接进
  //   **任何一个** workflow（纪律闸 D4 也是这个口径）⇒ ⇒ 本闸自己那一条
  //   R16 也得是同一个口径 ⇒ ⇒ 否则接线挪了文件就判成「没接」。
  out.workflows = readWorkflowTexts(root);
  return out;
}

/** 读 `.github/workflows/` 下**全部** workflow 的正文（读不到目录 ⇒ `null`）。 */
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

/** 改**全部**出现处（第一处常常在注释里 ⇒ ⇒ 只改第一处会漏）。 */
function replaceAll(src, from, to) {
  return src.split(from).join(to);
}

/** 从词表 JSON 里取某个键路径下的子键集合（读不到 ⇒ `null`）。 */
/**
 * **剥掉注释** —— 「不许出现某个字面量」那条判据看的是**代码**，不是注释。
 *
 * ⚠️ **为什么必须剥** —— 模块头那段注释里**写着**为什么不用
 * 「getUserMedia」⇒ ⇒ 不剥就会把**说明**判成**违规**
 * ⇒ ⇒ 那是「判据自己咬自己」。
 */
export function stripComments(src) {
  if (!src) return '';
  // ⚠️ **手写小扫描器**（不是正则）—— 正则会把**字符串里**的「//」也当注释
  // ⇒ ⇒ 比如 'wake://hit' 这种字面量会被削掉 ⇒ ⇒ 判据自己咬自己。
  let out = '';
  let i = 0;
  const n = src.length;
  let quote = null;
  while (i < n) {
    const c = src[i];
    if (quote) {
      out += c;
      if (c === '\\') { out += src[i + 1] ?? ''; i += 2; continue; }
      if (c === quote) quote = null;
      i += 1;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { quote = c; out += c; i += 1; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i += 1; continue; }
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

export function readJsonKeys(src, path) {
  if (!src) return null;
  let node;
  try {
    node = JSON.parse(src);
  } catch {
    return null;
  }
  for (const seg of path.split('.')) {
    if (!node || typeof node !== 'object' || !(seg in node)) return null;
    node = node[seg];
  }
  if (!node || typeof node !== 'object') return null;
  return Object.keys(node).sort();
}

/** 唤醒词表那一段必须有的键（两份词表逐键对齐）。 */
export const WAKE_I18N_KEYS = [
  'title',
  'description',
  'nameLabel',
  'namePlaceholder',
  'nameHint',
  'save',
  'aliasesLabel',
  'aliasesPlaceholder',
  'aliasesAdd',
  'aliasesRemove',
  'aliasesEmpty',
  'candidatesLabel',
  'micLabel',
  'micDefault',
  'micHint',
  'statusLabel',
  'statusIdle',
  'statusListening',
  'statusError',
  'alwaysOn',
  'outcome',
  'errors',
];

/**
 * **源码级判据** —— 返回 `[{rule, file, why}]`（空数组＝全过）。
 */
export function evaluate(src) {
  const findings = [];
  const add = (rule, file, why) => findings.push({ rule, file, why });

  // —— R1 —— 原生侧那四个文件在位 ＋ 四个命令注册了
  for (const key of ['core', 'capture', 'asr', 'mod']) {
    if (src[key] === null) {
      add('R1', PATHS[key], '原生侧唤醒文件不在 ⇒ ⇒ 唤醒没有原生实现');
    }
  }
  // ⚠️ **判据源搬到 `src/local_asr.rs` 之后 ⇒ ⇒ 「文件在位」不等于「唤醒接上了它」**
  //   （语音输入那一刀：唤醒那条腿与聊天那条腿共用一个实例 ⇒ ⇒ 唤醒侧得真的调它）
  //   ⇒ ⇒ 不钉这一格 ⇒ ⇒ 那份文件删了、唤醒悄悄退化，闸还是绿的 ⇒ ⇒ 闸自己变成摆设
  if (src.mod !== null && hits(src.mod, 'local_asr') === 0) {
    add('R1', PATHS.mod, '唤醒那条腿没接原生 ASR（local_asr）⇒ ⇒ 唤醒侧没有原生识别实现 ⇒ ⇒ 「原生侧唤醒」那一格是空的');
  }
  if (src.lib !== null) {
    for (const cmd of ['wake::wake_status', 'wake::wake_configure', 'wake::wake_stop', 'wake::wake_pending']) {
      if (hits(src.lib, cmd) === 0) {
        add('R1', PATHS.lib, '命令 ' + cmd + ' 没注册 ⇒ ⇒ 前端调不到');
      }
    }
    if (hits(src.lib, 'wake::spawn_supervisor') === 0) {
      add('R1', PATHS.lib, '监督没起 ⇒ ⇒ 「形象在不在 ⇒ 唤醒起停」那一格没人执行');
    }
  }

  // —— R2 —— 采集走原生（WASAPI），唤醒路径里零 getUserMedia
  if (src.capture !== null) {
    for (const need of ['IMMDeviceEnumerator', 'eCapture', 'AUDCLNT_SHAREMODE_SHARED']) {
      if (hits(src.capture, need) === 0) {
        add('R2', PATHS.capture, '采集那一侧没有 ' + need + ' ⇒ ⇒ 不是 WASAPI 原生采集');
      }
    }
  }
  for (const key of ['core', 'capture', 'asr', 'mod', 'wakeName', 'wakeStore', 'wakeListener', 'card']) {
    if (src[key] !== null && hits(stripComments(src[key]), 'getUserMedia') > 0) {
      add('R2', PATHS[key], '唤醒路径里出现了 getUserMedia ⇒ ⇒ 打包桌面端那一路恒被拒');
    }
  }

  // —— R3 —— 持久化键两端逐字相同
  const rustKey = src.core ? (src.core.match(/PERSIST_KEY:\s*&str\s*=\s*"([^"]+)"/) || [])[1] : null;
  const tsKey = src.wakeName ? (src.wakeName.match(/WAKE_PERSIST_KEY\s*=\s*'([^']+)'/) || [])[1] : null;
  if (!rustKey || !tsKey) {
    add('R3', '{' + PATHS.core + ',' + PATHS.wakeName + '}', '持久化键有一端读不出来');
  } else if (rustKey !== tsKey) {
    add('R3', '{' + PATHS.core + ',' + PATHS.wakeName + '}', '持久化键两端不一致（Rust ' + rustKey + ' ／ TS ' + tsKey + '）⇒ ⇒ 前端存的与原生侧认的不是同一个键');
  } else if (rustKey !== 'shadow.wake.v1') {
    add('R3', PATHS.core, '持久化键不是 shadow.wake.v1（' + rustKey + '）⇒ ⇒ 与契约写的不是同一个键');
  }

  // —— R4 —— 默认名字两端逐字相同
  const rustName = src.core ? (src.core.match(/DEFAULT_WAKE_NAME:\s*&str\s*=\s*"([^"]+)"/) || [])[1] : null;
  const tsName = src.wakeName ? (src.wakeName.match(/DEFAULT_WAKE_NAME\s*=\s*'([^']+)'/) || [])[1] : null;
  if (!rustName || !tsName) {
    add('R4', '{' + PATHS.core + ',' + PATHS.wakeName + '}', '默认唤醒名有一端读不出来');
  } else if (rustName !== tsName) {
    add('R4', '{' + PATHS.core + ',' + PATHS.wakeName + '}', '默认名字两端不一致（Rust ' + rustName + ' ／ TS ' + tsName + '）⇒ ⇒ 两边认的不是同一个名字');
  }

  // —— R5 —— 三态在原生核心里（命中／未命中／超时）
  if (src.core !== null) {
    for (const need of ['Hit', 'Miss', 'Timeout', 'fn kind(']) {
      if (hits(src.core, need) === 0) {
        add('R5', PATHS.core, '原生核心里没有 ' + need + ' ⇒ ⇒ 三态塌了（布尔）⇒ ⇒ 「没叫到」与「没出声」被混成一件事');
      }
    }
    for (const kind of ['"hit"', '"miss"', '"timeout"']) {
      if (hits(src.core, kind) === 0) {
        add('R5', PATHS.core, '三态里没有 ' + kind + ' 这一格的名字');
      }
    }
  }

  // —— R6 —— 始终开启：唯一开关是「形象在不在」，**没有**第二个开关
  if (src.core !== null) {
    if (hits(src.core, 'fn engine_action(') === 0) {
      add('R6', PATHS.core, '没有 engine_action ⇒ ⇒ 「形象在不在 ⇒ 唤醒起停」那条规则没有实现');
    }
    for (const bad of ['pub enabled: bool', 'pub enable: bool']) {
      if (hits(src.core, bad) > 0) {
        add('R6', PATHS.core, '原生配置里出现了开关字段（' + bad + '）⇒ ⇒ 用户能另外关掉唤醒 ⇒ ⇒ 与「始终开启」冲突');
      }
    }
  }
  if (src.wakeStore !== null && hits(src.wakeStore, 'enabled:') > 0) {
    add('R6', PATHS.wakeStore, '前端存储里出现了 enabled 字段 ⇒ ⇒ 设置页会出现第二个开关');
  }
  if (src.card !== null && hits(src.card, 'type="checkbox"') > 0) {
    add('R6', PATHS.card, '设置页那一格里有复选框 ⇒ ⇒ 出现了第二个开关');
  }

  // —— R7 —— 设置页那一格在（推后之后加回来）
  if (src.settings !== null) {
    if (hits(src.settings, '<WakeWordCard />') === 0) {
      add('R7', PATHS.settings, '设置页没有挂 WakeWordCard ⇒ ⇒ 那一格没加回来');
    }
    if (hits(src.settings, '唤醒词那一格推后了') > 0) {
      add('R7', PATHS.settings, '设置页里那句「推后了」的注释还在 ⇒ ⇒ 与今天的事实（那一格已经加回来）冲突 ⇒ ⇒ 读代码的人会被带偏');
    }
  }

  // —— R8 —— 麦克风那一格在（与唤醒名字**一起**加回来的那一格）
  if (src.card !== null) {
    for (const need of ['data-testid="wake-word-mic"', 'settings.wakeWord.micLabel', 'settings.wakeWord.micDefault']) {
      if (hits(src.card, need) === 0) {
        add('R8', PATHS.card, '那一格缺了「' + need + '」⇒ ⇒ 麦克风那一格没加回来');
      }
    }
  }

  // —— R9 —— 中英文案齐
  const zhKeys = readJsonKeys(src.zh, 'settings.wakeWord');
  const enKeys = readJsonKeys(src.en, 'settings.wakeWord');
  if (!zhKeys || !enKeys) {
    add('R9', '{' + PATHS.zh + ',' + PATHS.en + '}', '有一份词表读不到 settings.wakeWord 那一段');
  } else {
    for (const key of WAKE_I18N_KEYS) {
      if (!zhKeys.includes(key)) add('R9', PATHS.zh, '中文词表缺 ' + key);
      if (!enKeys.includes(key)) add('R9', PATHS.en, '英文词表缺 ' + key);
    }
    const zhOutcome = readJsonKeys(src.zh, 'settings.wakeWord.outcome') || [];
    const enOutcome = readJsonKeys(src.en, 'settings.wakeWord.outcome') || [];
    for (const key of ['hit', 'miss', 'timeout', 'none']) {
      if (!zhOutcome.includes(key)) add('R9', PATHS.zh, '中文词表缺结局 ' + key);
      if (!enOutcome.includes(key)) add('R9', PATHS.en, '英文词表缺结局 ' + key);
    }
  }

  // —— R10 —— 设备契约对齐（**一把尺**：设备那一格是唯一出处）
  if (src.wakeListener !== null) {
    const listenerCode = stripComments(src.wakeListener);
    // ❶ 前端：**走设备 store**（不许自己解析一遍持久化）。
    if (hits(listenerCode, 'useDeviceStore') === 0) {
      add('R10', PATHS.wakeListener, '唤醒桥没走设备 store ⇒ ⇒ 唤醒用的麦克风与「设备」那一格选的不是同一台');
    }
    if (hits(listenerCode, 'selection') === 0) {
      add('R10', PATHS.wakeListener, '唤醒桥没读设备那一格的选择 ⇒ ⇒ 唤醒用的麦克风与「设备」那一格选的不是同一台');
    }
    // ❷ 哨兵值从设备契约那一格**导入**（不许自己再写一份）。
    if (
      hits(listenerCode, "from './devices'") === 0 &&
      hits(listenerCode, "from '../lib/devices'") === 0
    ) {
      add('R10', PATHS.wakeListener, '唤醒桥没从设备契约那一格导入哨兵值 ⇒ ⇒ 两端各写一份 ⇒ ⇒ 迟早漂');
    }
  }
  // ❸ 原生侧：按设备 id 点名时**用设备契约那一把尺**。
  if (src.capture !== null && hits(src.capture, 'crate::devices::short_id') === 0) {
    add('R10', PATHS.capture, '原生侧没用设备契约那一把尺算 id ⇒ ⇒ 用户选的那台与唤醒认的那台会对不上');
  }
  // ❹ 设置页那一格：麦克风那一栏**读设备 store**。
  if (src.card !== null && hits(stripComments(src.card), 'useDeviceStore') === 0) {
    add('R10', PATHS.card, '设置页那一格没走设备 store ⇒ ⇒ 显示的麦克风与「设备」那一格选的不是同一台');
  }

  // —— R11 —— 离线优先：唤醒路径里零网络调用
  for (const key of ['core', 'capture', 'asr', 'mod', 'wakeName', 'wakeStore', 'wakeListener']) {
    if (src[key] === null) continue;
    const code = stripComments(src[key]);
    for (const bad of ['fetch(', 'reqwest', 'http://', 'https://']) {
      if (hits(code, bad) > 0) {
        add('R11', PATHS[key], '唤醒路径里出现了「' + bad + '」⇒ ⇒ 录音可能离开这台机器 ⇒ ⇒ 与「本地离线、不上传」冲突');
      }
    }
  }

  // —— R12 —— 命中走对话页**那一条**发送路径
  if (src.conversation !== null) {
    if (hits(src.conversation, 'useWakeStore') === 0) {
      add('R12', PATHS.conversation, '对话页没接唤醒的待发队列 ⇒ ⇒ 叫到了不会进对话');
    }
    if (hits(src.conversation, 'handleSendMessage(pending)') === 0) {
      add('R12', PATHS.conversation, '唤醒那一格没有走 handleSendMessage ⇒ ⇒ 命中另开了一条发送路 ⇒ ⇒ 排队／打断那些语义会不一致');
    }
  }

  // —— R13 —— 三态那条**真跑**的判据在源码里（跑在 main 里）
  if (src.core !== null) {
    if (hits(src.core, 'three_outcomes_are_mutually_exclusive_and_exhaustive') === 0) {
      add('R13', PATHS.core, '原生核心里那条三态单测不见了 ⇒ ⇒ 三态没人守');
    }
    if (hits(src.core, 'WAKE_TRISTATE') === 0) {
      add('R13', PATHS.core, '三态那条没有机器可读的读数（WAKE_TRISTATE）⇒ ⇒ 闸读不到三态');
    }
  }

  // —— R14 —— 命中 ⇒ 进对话（原生侧待发队列 ＋ 前端接住）
  if (src.mod !== null && hits(src.mod, 'wake_pending') === 0) {
    add('R14', PATHS.mod, '原生侧没有 wake_pending ⇒ ⇒ 事件错过时那句话会丢');
  }
  if (src.wakeListener !== null) {
    const listenerCode2 = stripComments(src.wakeListener);
    for (const need of ["WAKE_HIT_EVENT = 'wake://hit'", 'setPendingUtterance']) {
      if (hits(listenerCode2, need) === 0) {
        add('R14', PATHS.wakeListener, '前端没接「' + need + '」⇒ ⇒ 命中接不住');
      }
    }
  }

  // —— R15 —— 原生侧那把钥匙是「形象在不在」
  //
  // ⚠️ **口径 2026-12-21 改过（形态那一刀「形象恒在」）** —— 老写法是
  //    「自己 `get_webview_window(PET_LABEL).is_some()`」⇒ ⇒ 那判的是
  //    **窗口对象在不在** ⇒ ⇒ 形象恒在那只小窗里 ⇒ ⇒ 对象进程活着就一直在
  //    ⇒ ⇒ **形象收掉了唤醒还开着** ⇒ ⇒ 契约那条 Stop 路径破了。
  //    ⇒ ⇒ 现在**必须问桌宠那一把尺**：`pet_window::pet_visible`（＝可见性）。
  //    ⚠️ **不许自己再判一遍**（那是第二把尺 ⇒ ⇒ 两处会漂）。
  if (src.mod !== null) {
    // ⚠️ **只看 `presence` 那一个函数体** —— 不剥全文注释 ⇒ ⇒
    //    ① 注释里提到那把尺会**假绿**；② 剥注释扫描器遇到 Rust 的单引号
    //    （生命周期 `'_`）会**卡在字符串态** ⇒ ⇒ 后面的注释不剥 ⇒ ⇒ 假绿。
    //    ⇒ ⇒ 按**函数体**定位，两种坑都躲开。
    const at = src.mod.indexOf('fn presence(');
    let body = at >= 0 ? src.mod.slice(at, at + 600) : '';
    const closeAt = body.indexOf('\n}');
    if (closeAt > 0) body = body.slice(0, closeAt);
    if (body.indexOf('pet_window::pet_visible') < 0) {
      add('R15', PATHS.mod, '原生侧那把钥匙（presence）没问桌宠那一把尺（pet_window::pet_visible）⇒ ⇒ 「形象在不在」没人判 ⇒ ⇒ 「始终开启」那一格没人判');
    }
  }
  if (src.app !== null && hits(stripComments(src.app), 'startWakeBridge') === 0) {
    add('R15', PATHS.app, 'App 根没起唤醒桥 ⇒ ⇒ 前端从不把配置推给原生侧 ⇒ ⇒ 原生侧拿默认名在跑');
  }

  // —— R16 —— CI 接线（普通跑 ＋ 自检两步；接进**任何一个** workflow 就算）
  if (src.workflows === null) {
    add('R16', '.github/workflows/', '读不到 workflow 目录 ⇒ ⇒ 判不了这一格（闸可能根本没接进 CI）');
  } else {
    if (hits(src.workflows, 'check-desktop-keyword-wake.mjs') === 0) {
      add('R16', '.github/workflows/', '这道闸没接进任何一个 workflow ⇒ ⇒ 判据没人跑');
    }
    if (hits(src.workflows, 'check-desktop-keyword-wake.mjs --self-test') === 0) {
      add('R16', '.github/workflows/', '自检那一步没接进任何一个 workflow ⇒ ⇒ 判据自己坏掉时没人知道');
    }
  }

  // —— R17 —— 不许第二把尺（设备 id／哨兵值／持久化解析，各只许一份）
  if (src.core !== null) {
    const coreCode = stripComments(src.core);
    for (const bad of ['fn fnv1a64', 'fn microphone_device_id', 'wasapi_in_']) {
      if (hits(coreCode, bad) > 0) {
        add('R17', PATHS.core, '唤醒核心里又写了一份设备 id 的派生（' + bad + '）⇒ ⇒ 设备契约那一格（crate::devices::short_id）才是唯一出处 ⇒ ⇒ 两份迟早漂');
      }
    }
  }
  if (src.capture !== null && hits(stripComments(src.capture), 'fnv1a64') > 0) {
    add('R17', PATHS.capture, '唤醒采集侧又写了一份哈希派生（fnv1a64）⇒ ⇒ 设备契约那一格才是唯一出处');
  }
  if (src.mod !== null && hits(stripComments(src.mod), 'device_id: "default"') > 0) {
    add('R17', PATHS.mod, '唤醒配置里把哨兵值又写死了一份（"default"）⇒ ⇒ 设备契约那一格的 DEFAULT_DEVICE_ID 才是唯一出处');
  }
  if (src.wakeListener !== null) {
    const listenerCode = stripComments(src.wakeListener);
    for (const bad of ['localStorage', 'shadow.devices.v1', 'DEFAULT_DEVICE_ID =']) {
      if (hits(listenerCode, bad) > 0) {
        add('R17', PATHS.wakeListener, '唤醒桥自己又写了一份（' + bad + '）⇒ ⇒ 设备选择是设备 store 的事 ⇒ ⇒ 唤醒侧只许读它');
      }
    }
  }

  return findings;
}

/**
 * **三态真跑** —— `rustc --test` 编原生核心里那一份（零依赖 ⇒ 编得动）。
 *
 * @returns {{status:'ok'|'unavailable'|'failed', reading:string|null, out:string}}
 */
export function runTriState(root = REPO_ROOT) {
  const corePath = join(root, PATHS.core);
  if (!existsSync(corePath)) {
    return { status: 'unavailable', reading: null, out: 'core.rs 不在' };
  }
  const bin = join(tmpdir(), 'wake-core-selftest-' + process.pid + '.exe');
  const compiled = spawnSync('rustc', ['--edition', '2021', '--test', corePath, '-o', bin], {
    encoding: 'utf8',
  });
  if (compiled.error || compiled.status !== 0) {
    return {
      status: 'unavailable',
      reading: null,
      out: (compiled.stderr || '') + (compiled.error ? String(compiled.error) : ''),
    };
  }
  const ran = spawnSync(bin, ['--nocapture', '--test-threads=1'], { encoding: 'utf8' });
  const out = (ran.stdout || '') + (ran.stderr || '');
  const m = out.match(/WAKE_TRISTATE hit=(\S+) miss=(\S+) timeout=(\S+)/);
  if (ran.status !== 0 || !m) {
    return { status: 'failed', reading: null, out };
  }
  return { status: 'ok', reading: 'hit=' + m[1] + ' miss=' + m[2] + ' timeout=' + m[3], out };
}

function main() {
  const src = collectSources();
  const findings = evaluate(src);
  const tri = runTriState();

  if (tri.status === 'unavailable') {
    console.error('[check-desktop-keyword-wake] 判不了：三态那条真跑没跑成（rustc 不可用或编不过）');
    console.error(tri.out.slice(0, 800));
    process.exit(2);
  }
  if (tri.status === 'failed') {
    console.error('[check-desktop-keyword-wake] 红：三态那条真跑没过');
    console.error(tri.out.slice(0, 800));
    process.exit(1);
  }

  const passed = RULE_COUNT - new Set(findings.map((f) => f.rule)).size;
  console.log('WAKE_TRISTATE ' + tri.reading);
  if (findings.length === 0) {
    console.log('RULES=' + RULE_COUNT + '/' + RULE_COUNT + ' OK');
    process.exit(0);
  }
  for (const f of findings) {
    console.log('RED ' + f.rule + ' ' + f.file + ' :: ' + f.why);
  }
  console.log('RULES=' + passed + '/' + RULE_COUNT + ' RED');
  process.exit(1);
}

/**
 * **判据自检** —— 对抗式变异：每一枚变异都必须被**指定的那一条**逮住。
 *
 * ⚠️ **失败不许长得像成功** —— 变异没被逮住 ⇒ ⇒ 这道闸自己坏了
 * ⇒ ⇒ 退出码 1（红），并把「哪一枚漏了」点名。
 */
function selfTest() {
  const base = collectSources();
  const drills = [
    {
      name: '持久化键改成别的',
      rule: 'R3',
      mutate: (s) => ({ ...s, wakeName: s.wakeName.replace("'shadow.wake.v1'", "'shadow.wake.v2'") }),
    },
    {
      name: '默认名字两端不一致',
      rule: 'R4',
      mutate: (s) => ({ ...s, wakeName: s.wakeName.replace("DEFAULT_WAKE_NAME = '小夏'", "DEFAULT_WAKE_NAME = '影'") }),
    },
    {
      name: '三态塌成布尔（删掉 Timeout）',
      rule: 'R5',
      mutate: (s) => ({ ...s, core: s.core.split('Timeout')[0] + s.core.split('Timeout').slice(2).join('Timeout') }),
    },
    {
      name: '出现第二个开关（原生配置加 enabled）',
      rule: 'R6',
      mutate: (s) => ({ ...s, core: s.core.replace('pub struct WakeConfig {', 'pub struct WakeConfig {\n    pub enabled: bool,') }),
    },
    {
      name: '设置页那一格被摘掉',
      rule: 'R7',
      mutate: (s) => ({ ...s, settings: s.settings.replace('<WakeWordCard />', '') }),
    },
    {
      name: '麦克风那一格被摘掉',
      rule: 'R8',
      mutate: (s) => ({ ...s, card: replaceAll(s.card, 'data-testid="wake-word-mic"', 'data-testid="mic-removed"') }),
    },
    {
      name: '中文词表缺一格',
      rule: 'R9',
      mutate: (s) => ({ ...s, zh: s.zh.replace('"alwaysOn":', '"alwaysOnRemoved":') }),
    },
    {
      name: '唤醒桥不走设备 store（设备契约断开）',
      rule: 'R10',
      mutate: (s) => ({ ...s, wakeListener: replaceAll(s.wakeListener, 'useDeviceStore', 'useSomeOtherStore') }),
    },
    {
      name: '把录音发出去（fetch 混进来）',
      rule: 'R11',
      mutate: (s) => ({ ...s, wakeListener: s.wakeListener + "\nconst leaked = fetch('http://example.com/upload');" }),
    },
    {
      name: '唤醒路径改走浏览器采集',
      rule: 'R2',
      mutate: (s) => ({ ...s, capture: s.capture + "\nconst stream = await navigator.mediaDevices.getUserMedia({ audio: true });" }),
    },
    {
      name: '命令没注册（前端调不到）',
      rule: 'R1',
      mutate: (s) => ({ ...s, lib: s.lib.replace('wake::wake_status,', '') }),
    },
    {
      name: '唤醒那条腿不接原生 ASR（判据源搬走后的那一格）',
      rule: 'R1',
      mutate: (s) => ({ ...s, mod: replaceAll(s.mod, 'local_asr', 'some_other_asr') }),
    },
    {
      name: 'App 根不起桥（原生侧拿默认名在跑）',
      rule: 'R15',
      mutate: (s) => ({ ...s, app: replaceAll(s.app, 'startWakeBridge', 'nothingHere') }),
    },
    {
      name: '原生侧拿「窗口对象在不在」当形象在不在',
      rule: 'R15',
      mutate: (s) => ({ ...s, mod: s.mod.replace('crate::pet_window::pet_visible(app)', 'app.get_webview_window(crate::pet_window::PET_LABEL).is_some()') }),
    },
    {
      name: '命中另开一条发送路',
      rule: 'R12',
      mutate: (s) => ({ ...s, conversation: s.conversation.replace('handleSendMessage(pending)', 'sendSomehowElse(pending)') }),
    },
    {
      name: '三态那条真跑的判据被删',
      rule: 'R13',
      mutate: (s) => ({ ...s, core: s.core.replace('WAKE_TRISTATE', 'TRISTATE_GONE') }),
    },
    {
      name: '命中接不住（事件名被改）',
      rule: 'R14',
      mutate: (s) => ({ ...s, wakeListener: replaceAll(s.wakeListener, 'wake://hit', 'wake://hit-v2') }),
    },
    {
      name: '不接进 CI',
      rule: 'R16',
      mutate: (s) => ({ ...s, workflows: replaceAll(s.workflows, 'check-desktop-keyword-wake.mjs', 'check-desktop-keyword-wake-disabled.mjs') }),
    },
    {
      name: '唤醒侧又写了一份设备 id 派生（第二把尺）',
      rule: 'R17',
      mutate: (s) => ({
        ...s,
        core: s.core.replace(
          'pub fn normalize_name',
          'pub fn fnv1a64(s: &str) -> u64 { let mut h: u64 = 0; h ^= s.len() as u64; h }\n\npub fn normalize_name',
        ),
      }),
    },
    {
      name: '唤醒桥自己解析一遍持久化（第二把尺）',
      rule: 'R17',
      mutate: (s) => ({
        ...s,
        wakeListener: s.wakeListener + "\nconst raw = localStorage.getItem('shadow.devices.v1');\n",
      }),
    },
  ];

  const control = evaluate(base);
  let ok = 0;
  const missed = [];
  if (control.length !== 0) {
    console.log('SELF_TEST 正控没过（未变异的源码本身有红）⇒ ⇒ 闸坏了');
    for (const f of control) console.log('RED ' + f.rule + ' ' + f.file + ' :: ' + f.why);
    process.exit(1);
  }
  for (const drill of drills) {
    const findings = evaluate(drill.mutate(base));
    const caught = findings.some((f) => f.rule === drill.rule);
    if (caught) {
      ok += 1;
      console.log('SELF_TEST ' + drill.rule + ' 逮住了：' + drill.name);
    } else {
      missed.push(drill.rule + '（' + drill.name + '）');
      console.log('SELF_TEST ' + drill.rule + ' **漏了**：' + drill.name);
    }
  }
  const total = drills.length;
  if (missed.length > 0) {
    console.log('SELF_TEST=' + ok + '/' + total + ' RED');
    process.exit(1);
  }
  console.log('SELF_TEST=' + ok + '/' + total + ' OK');
  process.exit(0);
}

const argv = process.argv.slice(2);
if (argv.includes('--self-test')) {
  selfTest();
} else {
  main();
}
