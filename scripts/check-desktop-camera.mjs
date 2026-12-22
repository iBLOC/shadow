#!/usr/bin/env node
/**
 * 桌面端相机闸 —— 「识别」与「采帧」必须在 Rust 原生层成立。
 *
 * # 这道闸防的是什么（2026-12-20 评估的两格实锤）
 *
 * ① webview 的 `getUserMedia` 在 wry 0.55.1（tauri 2.11.2 锁定）下**恒被拒**
 *    （PermissionRequested 只答剪贴板）⇒ 谁要是把采帧改回 webview 的
 *    getUserMedia，桌面端立刻回到「永远 NotAllowedError」—— **失败长得像
 *    修复**。本闸钉死：采帧/拍照走 `camera_capture`（Rust 原生）。
 * ② 「设备枚举」不许再没人生产：`enumerate_uvc` 必须是真实现（不许退回
 *    恒返 `[]` 的空壳），前端 store 必须有 `enumerateLocal` 把 `available`
 *    填起来，卡片必须真调它 —— 少一环，「识别不了」就回来。
 * ③ 多平台形状不许丢：平台无关类型＋分派在 `camera/mod.rs`；Windows＝
 *    Media Foundation；非 Windows 必须诚实报 `CAMERA_UNSUPPORTED_PLATFORM`
 *    （不许拿空列表冒充「没有相机」）。
 *
 * # 判据族
 *
 *   R1  Rust 面 —— camera 模块三件套 ＋ 命令注册 ＋ 依赖特性
 *   R2  命令面 —— enumerate_uvc 翻真（不回空壳）＋ camera_capture 注册
 *   R3  前端面 —— 采帧/拍照走 Rust 面（video 禁 getUserMedia；audio 例外）
 *   R4  枚举接线 —— store.enumerateLocal ＋ 卡片调用 ＋ available 生产者
 *   R5  多平台形状 —— cfg 分派 ＋ 非平台诚实失败 ＋ 接入路径注释
 *
 * # 用法
 *
 *   node scripts/check-desktop-camera.mjs             # 普通跑（真仓）
 *   node scripts/check-desktop-camera.mjs --self-test # 夹具变异自检
 *
 * 退出码：0 绿 ／ 1 红 ／ 2 判不了。
 */
import { readFileSync, existsSync, mkdirSync, writeFileSync, rmSync, copyFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const DESKTOP = join(ROOT, 'shadow-desktop');
const TAURI = join(DESKTOP, 'src-tauri');

const FILES = {
  cameraMod: join(TAURI, 'src', 'camera', 'mod.rs'),
  cameraMsmf: join(TAURI, 'src', 'camera', 'msmf.rs'),
  cameraUnsupported: join(TAURI, 'src', 'camera', 'unsupported.rs'),
  videoSource: join(TAURI, 'src', 'video_source.rs'),
  libRs: join(TAURI, 'src', 'lib.rs'),
  cargoToml: join(TAURI, 'Cargo.toml'),
  sampler: join(DESKTOP, 'src', 'lib', 'videoFrameSampler.ts'),
  store: join(DESKTOP, 'src', 'stores', 'videoSourceStore.ts'),
  card: join(DESKTOP, 'src', 'components', 'business', 'VideoSourcesCard', 'VideoSourcesCard.tsx'),
  page: join(DESKTOP, 'src', 'pages', 'ConversationPage.tsx'),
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

/** 判据本体：给一组文件内容 ⇒ 违规清单（空 ＝ 绿）。 */
function violationsIn(f) {
  const v = [];
  // ⚠️ 空白归一匹配 —— rustfmt 会把链式调用折行（`backend()\n  .enumerate()`），
  //    折行处会留出空格 ⇒ 单空格归一仍对不上 ⇒ **去全部空白**再找。
  const flat = (s) => s.replace(/\s+/g, '');
  const need = (key, label, ...needles) => {
    for (const n of needles) {
      if (!flat(f[key]).includes(flat(n))) v.push(`${label}: 缺 ${JSON.stringify(n)}`);
    }
  };
  const forbid = (key, label, needle) => {
    if (f[key].includes(needle)) v.push(`${label}: 不许出现 ${JSON.stringify(needle)}`);
  };

  // R1 Rust 面 —— 多平台三件套
  need('cameraMod', 'R1 多平台分派', 'cfg(target_os = "windows")', 'pub mod msmf;', 'pub mod unsupported;',
    'pub fn backend()', 'pub trait CameraBackend', 'CAMERA_UNSUPPORTED_PLATFORM');
  need('cameraMod', 'R1 平台无关类型', 'pub struct CameraDeviceInfo', 'pub struct CameraFrame',
    'pub enum CameraError', 'fn short_id', 'fn rgb32_to_rgba');
  need('cameraMsmf', 'R1 Windows MF 实现', 'MFEnumDeviceSources', 'IMFSourceReader', 'MEDIASUBTYPE_RGB32',
    'MF_DEVSOURCE_ATTRIBUTE_SOURCE_TYPE_VIDCAP_SYMBOLIC_LINK');
  need('cameraUnsupported', 'R1 非 Windows 诚实失败', 'UnsupportedPlatform', 'implemented for Windows');

  // R2 命令面 —— 枚举翻真 ＋ 采帧注册
  forbid('videoSource', 'R2 枚举不许回空壳', 'This stub returns empty');
  need('videoSource', 'R2 枚举接 Rust 面', 'crate::camera::backend().enumerate()');
  need('videoSource', 'R2 采帧命令', 'pub async fn camera_capture', 'crate::camera::backend().capture(',
    'spawn_blocking');
  need('videoSource', 'R2 档位命令', 'pub async fn camera_formats', 'crate::camera::backend().formats(');
  need('libRs', 'R2 命令注册', 'video_source::camera_capture', 'video_source::camera_formats', 'pub mod camera;');
  need('cameraMsmf', 'R2 档位枚举', 'GetNativeMediaType');
  need('cargoToml', 'R2 依赖特性', 'Win32_Media_MediaFoundation', '"jpeg"', 'base64 = "0.22"');

  // R3 前端面 —— 采帧/拍照走 Rust 面（video 禁 getUserMedia；audio 例外不扫 voice-button）
  need('sampler', 'R3 采帧走 Rust', "invoke<CameraFramePayload>('camera_capture')", 'data:image/jpeg;base64,');
  // ⚠️ 禁令钉**调用形状**（navigator.mediaDevices.getUserMedia），不钉裸词 ——
  //    历史注释里合法提到那一格的教训要写，禁的只是真的回到那条路上。
  forbid('sampler', 'R3 采帧不许回 webview getUserMedia', 'navigator.mediaDevices.getUserMedia');
  need('page', 'R3 拍照走 Rust', "'camera_capture'");
  {
    // 拍照/采帧两处的 getUserMedia 必须清零（ConversationPage 只剩音频面不动）
    const videoGum = (f.page.match(/getUserMedia\(\{\s*video/g) || []).length;
    if (videoGum > 0) v.push(`R3 拍照/采帧: ConversationPage 仍有 ${videoGum} 处 getUserMedia({video`);
  }

  // R4 枚举接线 —— available 终于有生产者
  need('store', 'R4 枚举接线', "invoke<", "'enumerate_uvc'", 'enumerateLocal', 'localError');
  need('card', 'R4 卡片接线', 'state.enumerateLocal()', 'video-sources-local-error');

  // R5 多平台形状 —— 分派按平台、非平台点名接入路径
  need('cameraMod', 'R5 多平台接入路径', 'avfoundation', 'v4l2');

  return v;
}

// ---- 普通跑（真仓） ----
if (!process.argv.includes('--self-test')) {
  const f = readAll(null);
  if (!f) {
    console.error('[check-desktop-camera] ❌ 判不了 —— 相机刀的文件缺了（先落代码再跑闸）');
    process.exit(2);
  }
  const v = violationsIn(f);
  if (v.length) {
    console.error(`[check-desktop-camera] ❌ ${v.length} 条不成立：`);
    for (const line of v) console.error('  · ' + line);
    process.exit(1);
  }
  console.log('[check-desktop-camera] ✔ 桌面端相机面全部成立（R1 Rust 面／R2 命令面／R3 前端面／R4 枚举接线／R5 多平台形状）');
  process.exit(0);
}

// ---- --self-test：夹具变异（每个变异必须红；还原后必须绿） ----
const MUTATIONS = [
  {
    name: '变异① 采帧退回 webview getUserMedia（权限恒拒的那格）',
    mutate: (f) => {
      f.sampler = f.sampler.replace("invoke<CameraFramePayload>('camera_capture')",
        'await navigator.mediaDevices.getUserMedia({ video: true })');
    },
    expectIn: (v) => v.some((x) => x.startsWith('R3 采帧')),
  },
  {
    name: '变异② 枚举退回恒返 [] 的空壳',
    mutate: (f) => {
      // ⚠️ 真链路是折行的（backend()\n.enumerate()）⇒ 变异掐断 backend 调用本身
      //    （截断后 squeezed 文本不再含 `backend().enumerate()` ⇒ R2 必红）。
      f.videoSource = f.videoSource.replace(
        'crate::camera::backend()',
        'let empty: Vec<RawDeviceInfo> = Vec::new(); let stub = Ok(empty); let _ = crate::camera::backend();',
      );
    },
    expectIn: (v) => v.some((x) => x.startsWith('R2 枚举')),
  },
  {
    name: '变异③ camera_capture/camera_formats 没注册（前端调不存在的命令）',
    mutate: (f) => {
      f.libRs = f.libRs
        .replace('video_source::camera_capture,', '')
        .replace('video_source::camera_formats,', '');
    },
    expectIn: (v) => v.some((x) => x.startsWith('R2 命令注册')),
  },
  {
    name: '变异④ 多平台分派丢了（非 Windows 不再诚实报错）',
    mutate: (f) => {
      // ⚠️ 必须**整行真删**——注释掉的话锚点子串还在，闸会漏（第一版就栽在这）。
      f.cameraMod = f.cameraMod.replace('pub mod unsupported;', '');
    },
    expectIn: (v) => v.some((x) => x.startsWith('R1 多平台分派')),
  },
  {
    name: '变异⑤ store 的枚举失败被吞成「没有设备」',
    mutate: (f) => {
      // ⚠️ 同上：改名要改到**锚点子串彻底消失**为止。
      f.store = f.store.split('localError').join('swallowedError');
    },
    expectIn: (v) => v.some((x) => x.startsWith('R4 枚举接线')),
  },
];

const real = readAll(null);
if (!real) {
  console.error('[check-desktop-camera] ❌ 判不了 —— 真仓文件缺了');
  process.exit(2);
}
if (violationsIn(real).length) {
  console.error('[check-desktop-camera] ❌ 真仓本身不绿 —— 自检前提不成立（先修真仓再谈自检）');
  process.exit(1);
}

let failures = 0;
for (const m of MUTATIONS) {
  const mutated = { ...real };
  m.mutate(mutated);
  const v = violationsIn(mutated);
  if (!m.expectIn(v)) {
    console.error(`[check-desktop-camera] ❌ ${m.name} ⇒ 闸没红（尺子是假的）`);
    failures++;
  } else {
    console.log(`[check-desktop-camera] ✔ ${m.name} ⇒ 精确红在预期判据`);
  }
}
if (failures) {
  console.error(`[check-desktop-camera] ❌ ${failures}/${MUTATIONS.length} 条变异没被抓住 ⇒ 自检红`);
  process.exit(1);
}
console.log(`[check-desktop-camera] ✔ 自检 ${MUTATIONS.length}/${MUTATIONS.length}（正控 ＋ ${MUTATIONS.length} 条变异全被抓住）`);
process.exit(0);
