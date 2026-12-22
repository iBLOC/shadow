#!/usr/bin/env node
/**
 * 桌面端麦克风闸 —— 「语音输入」必须在 Rust 原生采集上成立。
 *
 * # 这道闸防的是什么（2026-12-21 麦克风刀）
 *
 * webview 的 `getUserMedia({audio})` 在 wry 0.55.1（tauri 2.11.2 锁定）下
 * **恒被拒**（PermissionRequested 只答剪贴板）⇒ ⇒ 语音输入整条是死的。
 * ⇒ ⇒ 录音搬 **Rust 原生 WASAPI**（复用 wake 的采集面）：
 *   R1  命令面 —— mic_record_start/stop 注册 ＋ mic.rs 复用 MicrophoneCapture
 *   R2  前端面 —— voice-button 与 LongConversationBar 都走原生（audio 禁
 *       getUserMedia 调用形状）＋ 打断朗读的接缝语义不变（tts.stop 在开麦前）
 *   R3  采集质量 —— WASAPI 16 kHz 单声道 16-bit（唤醒那一族同口径）
 *   R4  说真话 —— 错误码 MIC_*（AlreadyRecording/NotRecording/CaptureFailed）
 *   R5  缝保留 —— createDetector（VAD）仍在（判据可注入）；
 *       长对话条的电平改吃 `mic://level` 事件（WebAudio 无流可分析）
 *
 * # 用法
 *
 *   node scripts/check-desktop-mic.mjs             # 普通跑（真仓）
 *   node scripts/check-desktop-mic.mjs --self-test # 夹具变异自检
 *
 * 退出码：0 绿 ／ 1 红 ／ 2 判不了。
 */
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const DESKTOP = join(ROOT, 'shadow-desktop');

const FILES = {
  mic: join(DESKTOP, 'src-tauri', 'src', 'mic.rs'),
  wakeCapture: join(DESKTOP, 'src-tauri', 'src', 'wake', 'capture.rs'),
  libRs: join(DESKTOP, 'src-tauri', 'src', 'lib.rs'),
  voiceButton: join(DESKTOP, 'src', 'components', 'ui', 'voice-button.tsx'),
  longBar: join(DESKTOP, 'src', 'components', 'chat', 'LongConversationBar.tsx'),
};

function readAll(root) {
  const out = {};
  for (const [key, p] of Object.entries(FILES)) {
    const full = root ? join(root, p) : p;
    if (!existsSync(full)) return null;
    out[key] = readFileSync(full, 'utf8');
  }
  return out;
}

function violationsIn(f) {
  const v = [];
  const flat = (s) => s.replace(/\s+/g, '');
  const need = (key, label, ...needles) => {
    for (const n of needles) {
      if (!flat(f[key]).includes(flat(n))) v.push(`${label}: 缺 ${JSON.stringify(n)}`);
    }
  };
  const forbid = (key, label, needle) => {
    if (f[key].includes(needle)) v.push(`${label}: 不许出现 ${JSON.stringify(needle)}`);
  };

  // R1 命令面 —— 复用 wake 的 WASAPI 采集面，不重写采集器
  need('mic', 'R1 命令面', 'pub struct MicState', 'pub async fn mic_record_start',
    'pub async fn mic_record_stop', 'MicrophoneCapture', 'MIC_ALREADY_RECORDING',
    'MIC_NOT_RECORDING', 'MIC_CAPTURE_FAILED');
  need('libRs', 'R1 注册', 'mic::mic_record_start', 'mic::mic_record_stop', 'pub mod mic;');
  need('wakeCapture', 'R1 采集质量', 'nSamplesPerSec: SAMPLE_RATE', 'WAVE_FORMAT_PCM');

  // R2 前端面 —— 两个录音面都走原生；打断朗读的接缝不变
  // ⚠️ 禁令钉**调用形状**（navigator.mediaDevices.getUserMedia）不钉裸词——
  //    历史注释合法提 getUserMedia（教训要写进文件），禁的只是真的回那条路。
  need('voiceButton', 'R2 语音钮走原生', "'mic_record_start'", "'mic_record_stop'",
    'ttsService.stop()');
  forbid('voiceButton', 'R2 语音钮不许回 getUserMedia（音频）', 'navigator.mediaDevices.getUserMedia');
  need('longBar', 'R2 长对话条走原生', "'mic_record_start'", "listen<number>('mic://level'",
    'ttsService.stop()');
  forbid('longBar', 'R2 长对话条不许回 getUserMedia（音频）', 'navigator.mediaDevices.getUserMedia');

  // R3 说真话 —— 失败面上给出处（不许静悄悄变成「点了没反应」）
  need('voiceButton', 'R3 说真话', 'onError', 'voice.noSpeechDetected');
  need('mic', 'R3 错误码', 'MIC_ALREADY_RECORDING', 'MIC_NOT_RECORDING');
  // ⚠️ 历史注释合法提 getUserMedia（教训要写进文件）⇒ 禁令钉**调用形状**
  //    `getUserMedia({` 不钉裸词。
  forbid('longBar', 'R2 长对话条不许回 getUserMedia（音频）', 'navigator.mediaDevices.getUserMedia');

  // R4 判据缝保留 —— createDetector（VAD）仍在（判据可注入）
  need('longBar', 'R4 VAD 缝保留', 'createDetector');

  return v;
}

if (!process.argv.includes('--self-test')) {
  const f = readAll(null);
  if (!f) {
    console.error('[check-desktop-mic] ❌ 判不了 —— 麦克风刀的文件缺了');
    process.exit(2);
  }
  const v = violationsIn(f);
  if (v.length) {
    console.error(`[check-desktop-mic] ❌ ${v.length} 条不成立：`);
    for (const line of v) console.error('  · ' + line);
    process.exit(1);
  }
  console.log('[check-desktop-mic] ✔ 桌面端麦克风面全部成立（R1 命令面／R2 前端面／R3 说真话／R4 VAD 缝保留）');
  process.exit(0);
}

const MUTATIONS = [
  {
    name: '变异① 语音钮退回 webview getUserMedia（恒被拒的那格）',
    mutate: (f) => {
      f.voiceButton = f.voiceButton.replace(
        "invoke('mic_record_start')",
        'await navigator.mediaDevices.getUserMedia({ audio: true })',
      );
    },
    expectIn: (v) => v.some((x) => x.startsWith('R2 语音钮')),
  },
  {
    name: '变异② 打断朗读被摘（回声＝话被吞掉——接缝语义丢失）',
    mutate: (f) => {
      // ⚠️ 整行真删（锚点子串必须消失，注释掉的行仍包含 ⇒ 变异假绿）
      f.voiceButton = f.voiceButton.split('\n').filter((l) => !l.includes('ttsService.stop()')).join('\n');
    },
    expectIn: (v) => v.some((x) => x.startsWith('R2 语音钮')),
  },
  {
    name: '变异③ 命令没注册（前端调不存在的命令）',
    mutate: (f) => {
      f.libRs = f.libRs
        .replace('mic::mic_record_start,', '')
        .replace('mic::mic_record_stop,', '');
    },
    expectIn: (v) => v.some((x) => x.startsWith('R1 注册')),
  },
  {
    name: '变异④ 采集器被换成空壳（复用面丢失）',
    mutate: (f) => {
      f.mic = f.mic.split('MicrophoneCapture').join('CaptureStub');
    },
    expectIn: (v) => v.some((x) => x.startsWith('R1 命令面')),
  },
  {
    name: '变异⑤ 长对话条的电平事件被摘（VAD 没了输入）',
    mutate: (f) => {
      f.longBar = f.longBar.split("'mic://level'").join("'mic://events-removed'");
    },
    expectIn: (v) => v.some((x) => x.startsWith('R2 长对话条')),
  },
  {
    name: '变异⑥ createDetector 缝被拔（VAD 判据不可注入）',
    mutate: (f) => {
      f.longBar = f.longBar
        .split('\n')
        .filter((l) => !l.includes('createDetector'))
        .join('\n');
    },
    expectIn: (v) => v.some((x) => x.startsWith('R4 VAD')),
  },
];

const real = readAll(null);
if (!real) {
  console.error('[check-desktop-mic] ❌ 判不了 —— 真仓文件缺了');
  process.exit(2);
}
if (violationsIn(real).length) {
  console.error('[check-desktop-mic] ❌ 真仓本身不绿 —— 自检前提不成立');
  process.exit(1);
}

let failures = 0;
for (const m of MUTATIONS) {
  const mutated = { ...real };
  m.mutate(mutated);
  const v = violationsIn(mutated);
  if (!m.expectIn(v)) {
    console.error(`[check-desktop-mic] ❌ ${m.name} ⇒ 闸没红（尺子是假的）`);
    failures++;
  } else {
    console.log(`[check-desktop-mic] ✔ ${m.name} ⇒ 精确红在预期判据`);
  }
}
if (failures) {
  console.error(`[check-desktop-mic] ❌ ${failures}/${MUTATIONS.length} 条变异没被抓住 ⇒ 自检红`);
  process.exit(1);
}
console.log(`[check-desktop-mic] ✔ 自检 ${MUTATIONS.length}/${MUTATIONS.length}（正控 ＋ ${MUTATIONS.length} 条变异全被抓住）`);
process.exit(0);
