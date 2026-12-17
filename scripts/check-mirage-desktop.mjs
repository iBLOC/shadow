#!/usr/bin/env node
/**
 * 桌面端 ↔ 数字人（mirage）接线的**源码级闸**。
 *
 * 规格：mirage 仓 docs/2026-12-16-host-wiring-spec.md
 *   · §3.1 桌面端**主路是 rlib**（use mirage_embed::Mirage）⇒ ⇒ **不过 C ABI**
 *   · §3.3 帧 → canvas（canvas ＋ ctx ＋ putImageData）
 *   · §6   模型加载失败 ⇒ ⇒ 退回 shadow 那张 **2D 脸**
 *
 * ⚠️ **这一格钉的是「接线真的在」** —— 不是「画面好看」
 *   ⇒ ⇒ 判据只读**源码**：依赖形状、命令注册、前端调用、帧→canvas 的形状、
 *   2D 脸兜底、两端文案。
 *   ⚠️ **画面好不好看是另一格**（真跑起来才知道）—— 本闸**不**声称那一格。
 *
 * ⚠️ **两层分工（2026-12-16 改）** —— 实现搬进了**核心层**
 *   （src-tauri/src/mirage_avatar_core.rs，**零 Tauri 依赖**）
 *   ⇒ ⇒ 命令层（src-tauri/src/mirage_avatar.rs）只是**薄壳**
 *   ⇒ ⇒ 本闸的「实现形状」判据**两层都读**（合并成 rustAll）
 *   ⇒ ⇒ 另外钉四条**分工本身**的判据（薄壳／零 Tauri／探针引同一份文件）。
 *
 * 用法：node scripts/check-mirage-desktop.mjs
 * 退出码：0 = 接线齐全；1 = 有东西不齐全。
 *
 * ⚠️ **自检**：node scripts/check-mirage-desktop.mjs --self-test
 *   （拿**合成夹具**跑判据本体 ⇒ ⇒ 不用两端仓在位也能验「尺子自己没坏」）
 */

import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const COMMANDS = [
  'mirage_avatar_status',
  'mirage_avatar_frame',
  'mirage_avatar_set_pose',
  'mirage_avatar_play_motion',
  'mirage_avatar_reset',
];

const I18N_KEYS = [
  'title',
  'open',
  'raiseArm',
  'playMotion',
  'reset',
  'fallback',
  // ⚠️ **自然动作层那 7 个**（2026-12-18 那一刀加的）——
  //    用户可见的词不许只在一端有。
  'naturalToggle',
  'naturalSpeaking',
  'naturalIdle',
  'naturalNowPlaying',
  'naturalIdleNow',
  'naturalSwitches',
  'naturalCounters',
];

/** 自然动作层那三条命令（宿主↔自然动作层的接线面）。 */
const NATURAL_COMMANDS = [
  'mirage_avatar_natural_enabled',
  'mirage_avatar_natural_speaking',
  'mirage_avatar_natural_state',
];

/** 前端那三个入口（界面上要调得到）。 */
const NATURAL_FNS = [
  'setAvatarNaturalEnabled',
  'setAvatarNaturalSpeaking',
  'fetchAvatarNaturalState',
];

/** 取「含有某个标记的那一行」。 */
function lineWith(src, needle) {
  const hit = src.split('\n').find((l) => l.includes(needle));
  return hit === undefined ? '' : hit;
}

/** 判据本体 —— **纯函数**（自检与实跑共用同一份）。 */
export function judgeWiring(sources) {
  const errors = [];
  const checks = [];
  const check = (name, ok, why) => {
    checks.push({ name, ok, why });
    if (!ok) errors.push(name + ' —— ' + why);
  };

  const cargo = sources.cargo || '';
  const rust = sources.rust || '';
  const rustCore = sources.rustCore || '';
  const probe = sources.probe || '';
  const libRs = sources.libRs || '';
  const ts = sources.ts || '';
  const comp = sources.comp || '';
  const zh = sources.zh || '';
  const en = sources.en || '';
  const conf = sources.conf || '';
  const avatarManifest = sources.avatarManifest || '';
  const fetcher = sources.fetcher || '';

  // ⚠️ **实现形状在两层里** —— 命令层是薄壳，核心层才有实现 ⇒ ⇒ 两层合起来读。
  const rustAll = rust + '\n' + rustCore;

  // ❶ **依赖形状** —— path 依赖 ＋ vrm feature（默认档没有真 VRM）。
  const embedLine = lineWith(cargo, 'mirage-embed =');
  const renderLine = lineWith(cargo, 'mirage-render =');
  check(
    '❶ 桌面端依赖 mirage-embed（rlib 主路）',
    embedLine.includes('path = ') && embedLine.includes('mirage-embed'),
    'Cargo.toml 里没有 mirage-embed 的 path 依赖（规格 §3.1：主路 rlib）',
  );
  check(
    '❶ mirage-embed 开了 vrm feature（否则没有真 VRM）',
    embedLine.includes('features = ["vrm"]'),
    'mirage-embed 没有开 vrm feature ⇒ ⇒ 那一档只有占位渲染器',
  );
  check(
    '❶ mirage-render 开了 vrm feature（要那个 Bevy 离屏渲染器）',
    renderLine.includes('features = ["vrm"]'),
    'mirage-render 没有开 vrm feature ⇒ ⇒ 拿不到 BevyRenderer',
  );

  // ❷ **主路是 rlib** —— Rust 侧直接用 mirage_embed::Mirage，**不过 C ABI**。
  check(
    '❷ Rust 侧走 rlib（use mirage_embed::Mirage）',
    rustAll.includes('use mirage_embed::Mirage'),
    'Rust 侧没有直接用 mirage_embed::Mirage（规格 §3.1 钉的是 rlib 主路）',
  );
  const cAbiTraces = ['libloading', 'LoadLibrary', 'mirage_create_vrm_shot'];
  const trace = cAbiTraces.filter((t) => rustAll.includes(t));
  check(
    '❷ Rust 侧**不过 C ABI**（不许 dlopen／不许调那 22 个导出）',
    trace.length === 0,
    'Rust 侧出现了 C ABI 的痕迹（' + trace.join('、') + '）—— 主路必须过 rlib',
  );
  check(
    '❷ Rust 侧确实建了**全身**取景（驱骨／播动作要看得见）',
    rustAll.includes('VrmShot::FullBody'),
    '取景不是 FullBody ⇒ ⇒ 手臂不在画面里 ⇒ ⇒ 驱骨那一格会量到假的绿',
  );

  // ❷′ **两层分工** —— 薄壳 ＋ 零 Tauri ＋ 探针引同一份文件。
  check(
    '❷′ 命令层是**薄壳**（实现不许留在命令层）',
    rust.includes('mirage_avatar_core') &&
      !rust.includes('BevyRenderer::with_vrm_shot'),
    '命令层里还留着实现（或没调核心层）⇒ ⇒ 探针 include 不到 ⇒ ⇒ 承载级那一格只能抄一份',
  );
  check(
    '❷′ 核心层**零 Tauri 依赖**（探针才编得起来）',
    rustCore.length > 0 && !rustCore.includes('tauri::'),
    '核心层里出现了 tauri:: ⇒ ⇒ 探针编不起来 ⇒ ⇒ 桌面端那段 Rust 永远只能「源码看着对」',
  );
  check(
    '❷′ 探针 include 的是桌面端**真正用的那份文件**',
    probe.includes('#[path = "../../src-tauri/src/mirage_avatar_core.rs"]'),
    '探针没有 include 桌面端的核心层 ⇒ ⇒ 验的是抄的一份 ⇒ ⇒ 验不到产物里那一行',
  );

  // ❸ **命令注册** —— 五个命令都得挂在 generate_handler! 上。
  for (const cmd of COMMANDS) {
    check(
      '❸ 命令 ' + cmd + ' 已注册',
      libRs.includes(cmd),
      'lib.rs 的 generate_handler! 里没有 ' + cmd + ' ⇒ ⇒ 前端调不到',
    );
  }

  // ❹ **前端那一侧** —— 命令名要对得上 ＋ 帧要真的画上去。
  for (const cmd of COMMANDS) {
    check(
      '❹ 前端调得到 ' + cmd,
      ts.includes(cmd),
      'src/lib/mirageAvatar.ts 里没有 ' + cmd + ' ⇒ ⇒ 界面调不到',
    );
  }
  check(
    '❹ 帧 → canvas 走 putImageData（规格 §3.3 的形状）',
    ts.includes('putImageData'),
    '帧没有用 putImageData 画到 canvas 上（规格 §3.3 钉的形状）',
  );
  check(
    '❹ 画帧的函数真的被调用了（不是「拿到帧就算数」）',
    comp.includes('drawAvatarFrame('),
    '组件没有调用画帧函数 ⇒ ⇒ 拿到的帧不会出现在画面上',
  );

  // ❺ **2D 脸兜底**（规格 §6）—— 数字人起不来 ⇒ ⇒ 退回那张脸 ＋ 说真实原因。
  check(
    '❺ 兜底退回那张 2D 脸',
    comp.includes('AvatarFace'),
    '❺ 没找到 AvatarFace ⇒ ⇒ 数字人起不来时界面上是空白（规格 §6 要求退回 2D 脸）',
  );
  check(
    '❺ 兜底时说得出真实原因',
    comp.includes('mirage-reason'),
    '兜底那一格没有把真实原因显示出来（不许「加载失败」这种废话）',
  );

  // ❻ **模型从哪来** —— 说得出候选 ＋ 说得出「没有就明确失败」。
  check(
    '❻ 模型路径有明确候选（环境变量）',
    rustAll.includes('SHADOW_MIRAGE_VRM'),
    'Rust 侧没有 SHADOW_MIRAGE_VRM 这个口子 ⇒ ⇒ 用户没法换模型',
  );

  // ❻′ **模型随包走** —— 「数字人开箱即用」这句话的守门人。
  //
  // ⚠️ **三处必须对得上** —— 清单（是哪一份字节）⇒ 打包位（装进哪个路径）
  //    ⇒ 运行时（从哪儿找）⇒ ⇒ 少一处 ⇒ ⇒ **出包即退回 2D 脸**（规格 §6）。
  let avatarAssets = [];
  try {
    const am = JSON.parse(avatarManifest);
    avatarAssets = Array.isArray(am.assets) ? am.assets : [];
  } catch (e) {
    avatarAssets = [];
  }
  const vrm = avatarAssets.find((a) => a.file === 'models/anna.vrm');
  check(
    '❻′ 数字人模型在**资产清单**里（sha256／bytes／许可／上游都钉死）',
    !!vrm &&
      /^[0-9A-F]{64}$/i.test(vrm.sha256 || '') &&
      Number.isInteger(vrm.bytes) &&
      !!vrm.license &&
      !!vrm.upstream &&
      !!vrm.url,
    'scripts/avatar-bundled-assets.json 里没有 models/anna.vrm 那一条（或没钉 sha256／bytes／许可／上游）',
  );
  let bundleRes = {};
  try {
    const tc = JSON.parse(conf);
    bundleRes = (tc && tc.bundle && tc.bundle.resources) || {};
  } catch (e) {
    bundleRes = {};
  }
  check(
    '❻′ **打包位**映射了那个模型（tauri bundle.resources）',
    bundleRes['resources/models/anna.vrm'] === 'models/anna.vrm',
    'tauri.conf.json 的 bundle.resources 没有把 resources/models/anna.vrm 映射成 models/anna.vrm ⇒ ⇒ 安装包里没有形象 ⇒ ⇒ 出包即退回 2D 脸',
  );
  check(
    '❻′ **运行时**找得到打包位（exe 同级 models/anna.vrm）',
    rustAll.includes('join("models")') && rustAll.includes('anna.vrm'),
    'Rust 侧 find_model() 没有找 exe 同级的 models/anna.vrm ⇒ ⇒ 装了也找不到',
  );
  check(
    '❻′ **拉取器**读那本资产清单（发行构建前把字节拉下来）',
    fetcher.includes('avatar-bundled-assets.json'),
    'scripts/fetch-bundled-models.mjs 没有读 avatar-bundled-assets.json ⇒ ⇒ 发行构建不会拉那个模型 ⇒ ⇒ 包里没有',
  );

  // ❼ **两端文案** —— 用户可见的词不许只在一端有。
  let zhMirage = {};
  let enMirage = {};
  try {
    zhMirage = JSON.parse(zh).mirage || {};
  } catch (e) {
    zhMirage = {};
  }
  try {
    enMirage = JSON.parse(en).mirage || {};
  } catch (e) {
    enMirage = {};
  }
  for (const key of I18N_KEYS) {
    check(
      '❼ 文案 mirage.' + key + ' 两端都在',
      Object.prototype.hasOwnProperty.call(zhMirage, key) &&
        Object.prototype.hasOwnProperty.call(enMirage, key),
      'i18n 里 mirage.' + key + ' 有一端缺（用户可见的词必须两端都有）',
    );
  }

  // ❽ **自然动作层**（一小套自然动作 ＋ 会挑动作的触发策略）——
  //    这一节只管「接线在不在」，**不管画面好不好看**（那是真机那一格）。
  //
  // ⚠️ **为什么单开一节** —— 这一刀之前，这道闸的 34 条**一条都没提自然动作**
  //    ⇒ ⇒ 「闸全绿」与「这一刀的接线在不在」**两回事** ⇒ ⇒ 绿灯会骗人。
  for (const cmd of NATURAL_COMMANDS) {
    check(
      '❽ 命令 ' + cmd + ' 已注册',
      libRs.includes(cmd),
      'lib.rs 的 generate_handler! 里没有 ' + cmd + ' ⇒ ⇒ 前端调不到自然动作层',
    );
  }
  for (const fn of NATURAL_FNS) {
    check(
      '❽ 前端调得到 ' + fn,
      ts.includes(fn),
      'src/lib/mirageAvatar.ts 里没有 ' + fn + ' ⇒ ⇒ 界面调不到',
    );
  }
  check(
    '❽ 核心层**默认把自然动作层开着**（待机也要有活气）',
    /set_natural_enabled\s*\(\s*true\s*\)/.test(rustCore),
    '核心层没有把自然动作层默认打开 ⇒ ⇒ 形象只剩 idle 呼吸',
  );
  check(
    '❽ 动作层**步长是非零**（零 ⇒ ⇒ 动作层冻住，永远不换动作）',
    /NATURAL_STEP_MS\s*:\s*u32\s*=\s*([1-9][0-9]*)/.test(rustCore) &&
      rustCore.includes('set_motion_step(NATURAL_STEP_MS)'),
    '步长常量不是正数，或没被 set_motion_step 用上 ⇒ ⇒ 自然动作层不会自己走',
  );
  check(
    '❽ 读数走 **rlib 那一路**（⚠️ 不是那个正式的场景报告通道）',
    /mirage\s*\.\s*natural_state\(\s*\)/.test(rustCore),
    '核心层没从 mirage_embed 那一路问 natural_state ⇒ ⇒ 「现在在播哪条」这条读数不是它',
  );
  check(
    '❽ 弹窗挂了「**现在在播哪条**」读数面',
    comp.includes('mirage-natural-now'),
    '弹窗没有 mirage-natural-now ⇒ ⇒ 界面上看不到在播哪条',
  );
  check(
    '❽ 弹窗挂了「**动作切换时间戳序列**」',
    comp.includes('mirage-natural-switches'),
    '弹窗没有 mirage-natural-switches ⇒ ⇒ 「它在换动作」这句话没有证据',
  );
  check(
    '❽ 弹窗挂了 **counters**（冷却／防抖／去重各拒了几次）',
    comp.includes('mirage-natural-counters'),
    '弹窗没有 mirage-natural-counters ⇒ ⇒ 触发策略的读数看不见',
  );
  check(
    '❽ 宿主手动播的那条动作**来自内置动作库**（不再写死）',
    /mirage_core::natural::builtin|builtin_motion_library/.test(rustCore) &&
      rustCore.includes('greet_wave'),
    '桌面端的手动动作还在源码里写死 ⇒ ⇒ 与自然动作层各有一份 ⇒ ⇒ 两边会漂',
  );
  check(
    '❽ 命令层**不许把内层 Result 再包一层**（Ok(r) => Ok(r) ⇒ ⇒ 编译不过）',
    !/\bOk\(r\)\s*=>\s*Ok\(r\)/.test(rust),
    '命令层出现了「Ok(r) => Ok(r)」⇒ ⇒ spawn_blocking 那层的 Result 被又包了一层 ⇒ ⇒ 编译不过',
  );

  return { errors, checks };
}

/** 合成夹具（自检用）—— **齐全**的那一份。 */
function fixture() {
  const i18n = JSON.stringify({
    mirage: {
      title: 'x',
      open: 'x',
      raiseArm: 'x',
      playMotion: 'x',
      reset: 'x',
      fallback: 'x',
      naturalToggle: 'x',
      naturalSpeaking: 'x',
      naturalIdle: 'x',
      naturalNowPlaying: 'x',
      naturalIdleNow: 'x',
      naturalSwitches: 'x',
      naturalCounters: 'x',
    },
  });
  return {
    cargo:
      'mirage-embed = { path = "../../../../../mirage/crates/mirage-embed", features = ["vrm"] }\n' +
      'mirage-render = { path = "../../../../../mirage/crates/mirage-render", features = ["vrm"] }',
    rust: 'use super::mirage_avatar_core::{Avatar, AvatarError, AvatarPose};\n',
    rustCore:
      'use mirage_embed::Mirage;\nVrmShot::FullBody\nSHADOW_MIRAGE_VRM\ndir.join("models").join("anna.vrm")\n' +
      'set_natural_enabled(true)\nNATURAL_STEP_MS: u32 = 100\nset_motion_step(NATURAL_STEP_MS)\n' +
      'mirage.natural_state()\nbuiltin_motion_library\ngreet_wave\n',
    probe: '#[path = "../../src-tauri/src/mirage_avatar_core.rs"]\nmod core;\n',
    libRs:
      COMMANDS.concat(NATURAL_COMMANDS).map((c) => 'mirage_avatar::' + c + ',').join('\n'),
    ts: COMMANDS.concat(NATURAL_FNS).join(' ') + '\nputImageData\n',
    comp:
      'drawAvatarFrame(canvas, frame)\nAvatarFace\nmirage-reason\n' +
      'mirage-natural-now\nmirage-natural-switches\nmirage-natural-counters\n',
    zh: i18n,
    en: i18n,
    conf: JSON.stringify({
      bundle: { resources: { 'resources/models/anna.vrm': 'models/anna.vrm' } },
    }),
    avatarManifest: JSON.stringify({
      assets: [
        {
          id: 'avatar-vrm-anna',
          file: 'models/anna.vrm',
          bytes: 7744412,
          sha256: '8694D2A0C09014524D5BC7FDF870F55B6EFB8DBD5B399D91BDE353B779502779',
          license: 'CC0-1.0',
          upstream: 'x',
          url: 'https://example.invalid/anna.vrm',
        },
      ],
    }),
    fetcher:
      "const MANIFESTS = [join(HERE, 'neuron-bundled-models.json'), join(HERE, 'avatar-bundled-assets.json')];",
  };
}

/** 自检 —— 合成夹具 ⇒ ⇒ 尺子自己没坏。 */
function selfTest() {
  const good = fixture();
  const cases = [];
  const add = (name, run) => cases.push({ name, run });
  const with_ = (patch) => judgeWiring(Object.assign({}, good, patch));

  add('齐全 ⇒ ⇒ 零 error', () => judgeWiring(good).errors.length === 0);
  add('没开 vrm feature ⇒ ⇒ 那两条红', () => {
    const v = with_({ cargo: good.cargo.split('\n').join('\n').replace(/, features = \["vrm"\]/g, '') });
    return v.errors.length === 2 && v.errors.some((e) => e.includes('vrm feature'));
  });
  add('走 C ABI ⇒ ⇒ 红（主路必须 rlib）', () => {
    const v = with_({ rustCore: good.rustCore + '\nLoadLibraryA\n' });
    return v.errors.some((e) => e.includes('C ABI'));
  });
  add('命令没注册 ⇒ ⇒ 红', () => {
    const v = with_({ libRs: good.libRs.replace('mirage_avatar_reset', '') });
    return v.errors.some((e) => e.includes('mirage_avatar_reset'));
  });
  add('兜底没有 2D 脸 ⇒ ⇒ 红（规格 §6）', () => {
    const v = with_({ comp: good.comp.replace('AvatarFace', '') });
    return v.errors.some((e) => e.includes('2D 脸'));
  });
  add('一端缺文案 ⇒ ⇒ 红', () => {
    const v = with_({ en: JSON.stringify({ mirage: { title: 'x' } }) });
    return v.errors.some((e) => e.includes('文案'));
  });
  add('前端不调命令 ⇒ ⇒ 八条红（5 条旧 ＋ 3 条自然动作）', () => {
    const v = with_({ ts: 'putImageData\n' });
    return v.errors.filter((e) => e.includes('前端调得到')).length === COMMANDS.length + NATURAL_FNS.length;
  });
  add('画帧函数没被调用 ⇒ ⇒ 红', () => {
    const v = with_({ comp: good.comp.replace('drawAvatarFrame(', 'void 0; (') });
    return v.errors.some((e) => e.includes('画帧函数'));
  });
  add('取景不是全身 ⇒ ⇒ 红（驱骨要看得见）', () => {
    const v = with_({ rustCore: good.rustCore.replace('VrmShot::FullBody', 'VrmShot::Head') });
    return v.errors.some((e) => e.includes('全身'));
  });
  add('实现留在命令层 ⇒ ⇒ 红（薄壳这一条）', () => {
    const v = with_({ rust: good.rust + 'BevyRenderer::with_vrm_shot\n' });
    return v.errors.some((e) => e.includes('薄壳'));
  });
  add('核心层依赖 Tauri ⇒ ⇒ 红（探针就编不起来）', () => {
    const v = with_({ rustCore: good.rustCore + 'tauri::command\n' });
    return v.errors.some((e) => e.includes('零 Tauri'));
  });
  add('资产清单里没有那个模型 ⇒ ⇒ 红', () => {
    const v = with_({ avatarManifest: JSON.stringify({ assets: [] }) });
    return v.errors.some((e) => e.includes('资产清单'));
  });
  add('打包位没有映射那个模型 ⇒ ⇒ 红', () => {
    const v = with_({ conf: JSON.stringify({ bundle: { resources: {} } }) });
    return v.errors.some((e) => e.includes('打包位'));
  });
  add('运行时找的是别的位置 ⇒ ⇒ 红', () => {
    const v = with_({
      rustCore: good.rustCore.replace('dir.join("models").join("anna.vrm")', 'dir.join("other")'),
    });
    return v.errors.some((e) => e.includes('运行时'));
  });
  add('拉取器不读那本清单 ⇒ ⇒ 红', () => {
    const v = with_({ fetcher: "const MANIFEST = join(HERE, 'neuron-bundled-models.json');" });
    return v.errors.some((e) => e.includes('拉取器'));
  });
  add('探针没引桌面端那份文件 ⇒ ⇒ 红', () => {
    const v = with_({ probe: 'mod core;\n' });
    return v.errors.some((e) => e.includes('真正用的那份文件'));
  });
  add('自然动作命令没注册 ⇒ ⇒ 红', () => {
    const v = with_({ libRs: good.libRs.replace('mirage_avatar_natural_state', '') });
    return v.errors.some((e) => e.includes('mirage_avatar_natural_state'));
  });
  add('前端调不到自然动作 ⇒ ⇒ 红', () => {
    const v = with_({ ts: good.ts.replace('fetchAvatarNaturalState', '') });
    return v.errors.some((e) => e.includes('fetchAvatarNaturalState'));
  });
  add('动作层步长是零 ⇒ ⇒ 红（动作层会冻住）', () => {
    const v = with_({ rustCore: good.rustCore.replace('NATURAL_STEP_MS: u32 = 100', 'NATURAL_STEP_MS: u32 = 0') });
    return v.errors.some((e) => e.includes('步长'));
  });
  add('自然动作层默认没开 ⇒ ⇒ 红', () => {
    const v = with_({ rustCore: good.rustCore.replace('set_natural_enabled(true)', 'set_natural_enabled(yes)') });
    return v.errors.some((e) => e.includes('默认把自然动作层开着'));
  });
  add('读数面没挂 ⇒ ⇒ 红', () => {
    const v = with_({ comp: good.comp.replace('mirage-natural-now', 'x') });
    return v.errors.some((e) => e.includes('现在在播哪条'));
  });
  add('手动动作又写死了 ⇒ ⇒ 红（两边会漂）', () => {
    const v = with_({ rustCore: good.rustCore.replace('greet_wave', 'wave') });
    return v.errors.some((e) => e.includes('内置动作库'));
  });
  add('命令层把 Result 又包一层 ⇒ ⇒ 红（编译不过那一族）', () => {
    const v = with_({ rust: good.rust + 'Ok(r) => Ok(r),\n' });
    return v.errors.some((e) => e.includes('再包一层'));
  });

  let failed = 0;
  for (const c of cases) {
    let ok = false;
    try {
      ok = c.run();
    } catch (e) {
      ok = false;
    }
    console.log('  ' + (ok ? '[PASS]' : '[FAIL]') + ' ' + c.name);
    if (!ok) failed++;
  }
  console.log('自检：' + (cases.length - failed) + '/' + cases.length + ' 通过');
  process.exit(failed === 0 ? 0 : 1);
}

if (process.argv.includes('--self-test')) {
  selfTest();
}

const FILES = {
  cargo: 'shadow-desktop/src-tauri/Cargo.toml',
  rust: 'shadow-desktop/src-tauri/src/mirage_avatar.rs',
  rustCore: 'shadow-desktop/src-tauri/src/mirage_avatar_core.rs',
  probe: 'shadow-desktop/mirage-probe/src/main.rs',
  libRs: 'shadow-desktop/src-tauri/src/lib.rs',
  ts: 'shadow-desktop/src/lib/mirageAvatar.ts',
  comp: 'shadow-desktop/src/components/chat/MirageAvatarDialog.tsx',
  zh: 'shadow-desktop/src/i18n/zh-CN.json',
  en: 'shadow-desktop/src/i18n/en-US.json',
  conf: 'shadow-desktop/src-tauri/tauri.conf.json',
  avatarManifest: 'scripts/avatar-bundled-assets.json',
  fetcher: 'scripts/fetch-bundled-models.mjs',
};

const missing = Object.values(FILES).filter((f) => !existsSync(join(ROOT, f)));
if (missing.length > 0) {
  // ⚠️ **退出码 2 ＝「判不了」**（闸纪律 D5）—— 源没读全 ≠ 「没问题」，也不 ≠ 「真有问题」。
  console.error('✗ 判据源不在位：' + missing.join(', ') + ' —— **判不了**（不是「没问题」）');
  process.exit(2);
}

const sources = {};
for (const [k, f] of Object.entries(FILES)) {
  sources[k] = readFileSync(join(ROOT, f), 'utf8');
}

// ⚠️ **i18n 读不成 JSON ⇒ ⇒ 也是「判不了」** —— 那不是「文案缺了」，是源没读全。
for (const key of ['zh', 'en']) {
  try {
    JSON.parse(sources[key]);
  } catch (e) {
    console.error('✗ 判不了：' + FILES[key] + ' 解析失败（' + e.message + '）—— 这不是「没问题」');
    process.exit(2);
  }
}

const verdict = judgeWiring(sources);
for (const c of verdict.checks) {
  console.log('  ' + (c.ok ? '[PASS]' : '[FAIL]') + ' ' + c.name + (c.ok ? '' : ' —— ' + c.why));
}
console.log('─'.repeat(60));
console.log('桌面端 ↔ 数字人接线：' + verdict.checks.length + ' 条判据，' + verdict.errors.length + ' 条不成立');
console.log('⚠️ 这一格只管「接线在不在」—— **画面好不好看要真跑起来才知道**。');
process.exit(verdict.errors.length > 0 ? 1 : 0);
