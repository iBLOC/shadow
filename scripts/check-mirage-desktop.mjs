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

/**
 * 用户事件那一组（2026-12-19 那一刀）—— **客户端只报事件**（不传动作 id）。
 *
 * ⚠️ 这一组不许省 —— 2026-12-19 那一刀就是「代码写了、闸没钉」⇒ ⇒
 * ⇒ 闸当没接 ⇒ ⇒ 失败长得像成功。
 */
const USER_EVENT_COMMANDS = [
  'mirage_avatar_user_event',
];

/** 前端那一个入口（界面报事件用）。 */
const USER_EVENT_FNS = [
  'notifyAvatarUserEvent',
];

/**
 * 动作库管理那一组（2026-12-19 那一刀）—— **能力在 mirage 侧**，桌面端只调接口。
 *
 * ⚠️ 这一组不许省 —— 「代码写了、闸没钉」⇒ ⇒ 闸当没接 ⇒ ⇒ 失败长得像成功。
 */
const MOTION_LIBRARY_COMMANDS = [
  'motion_library_root',
  'motion_library_list',
  'motion_library_register',
  'motion_library_delete',
  'motion_library_rename',
];

/**
 * ⚠️ **没有「换一个库」这一格** —— 库根**由 mirage 决定**
 *    （MIRAGE_MOTION_DIR → LOCALAPPDATA → HOME → 临时目录）
 *    ⇒ ⇒ 客户端**不许自己挑路径** ⇒ ⇒ 界面不提供「挑一个目录当库」。
 */
const MOTION_LIBRARY_FNS = [
  'fetchMotionLibraryRoot',
  'fetchMotionLibrary',
  'registerMotion',
  'deleteMotion',
  'renameMotion',
];

/** 动作库页的文案键（用户可见的词不许只在一端有）。 */
const MOTION_LIBRARY_I18N_KEYS = [
  'title', 'subtitle', 'builtin', 'user', 'builtinTitle', 'userTitle',
  'import', 'refresh', 'preview', 'playing', 'rename', 'renameSave',
  'renameCancel', 'renamePlaceholder', 'delete', 'deleteConfirmTitle',
  'deleteConfirmBody', 'duration', 'bones', 'size', 'loading',
  // ⚠️ **错误四族各有一句** —— 「没装」「越界」「真失败」「接口不可用」
  //    处置完全不同 ⇒ ⇒ 不许共用一句。
  'errorFailed', 'errorNotInstalled', 'errorOutOfScope', 'errorUnavailable',
  'missingFile', 'fps', 'keys',
  'emptyTitle', 'emptyDescription', 'userEmptyTitle', 'userEmptyDescription',
  'imported', 'renamed', 'deleted', 'previewUnavailable', 'webBuild',
  // ⚠️ **退出口那两句**（2026-12-24）—— 这一页进得来就**退得回去**
  //    ⇒ ⇒ 「返回」与它的提示语两端都要有（不许只在一端有）。
  'back', 'backHint',
];

/**
 * **内置那六条的 id 与顺序**（判据钉住的那一份）。
 *
 * ⚠️ **顺序也有意义** —— 它与 mirage 侧内置动作库的顺序**逐条一致**
 *    ⇒ ⇒ 界面按 index 取也对得上 ⇒ ⇒ 这一条不许改。
 */
const BUILTIN_MOTION_IDS = [
  'gaze_sway',
  'nod',
  'talk_emphasis',
  'greet_wave',
  'look_around',
  'turn_around',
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
  const probeCargo = sources.probeCargo || '';
  const probeScript = sources.probeScript || '';
  const libRs = sources.libRs || '';
  const ts = sources.ts || '';
  const comp = sources.comp || '';
  const zh = sources.zh || '';
  const en = sources.en || '';
  const conf = sources.conf || '';
  const avatarManifest = sources.avatarManifest || '';
  const fetcher = sources.fetcher || '';
  // ⚠️ **桌宠那一组** —— 透明背景的桌面宠物（窗体 + 那一面 + 权限）。
  const petRust = sources.petRust || '';
  const petTs = sources.petTs || '';
  const mainTs = sources.mainTs || '';
  const capPet = sources.capPet || '';
  const tauriConf = sources.tauriConf || '';
  const layoutTs = sources.layoutTs || '';
  const hookTs = sources.hookTs || '';

  /**
   * 取 Rust 里某个函数**函数体**那一段（从 `pub fn <name>` 到下一个 `pub fn`）。
   *
   * ⚠️ **为什么要有它** —— 「进应用那态不许收桌宠」那一格要判的是
   *    **函数体里**有没有收桌宠 ⇒ ⇒ 光看文件里有没有那个词不算数
   *    （别处有个同名词就会假红）。
   */
  function showMainBody(src) {
    const i = (src || '').indexOf('pub fn show_main');
    if (i < 0) return '';
    const j = (src || '').indexOf('pub fn ', i + 10);
    return (src || '').slice(i, j < 0 ? undefined : j);
  }

  // ⚠️ **用户事件那两处**（发消息／说话）—— 接线在不在就钉这两处。
  const convoTs = sources.convoTs || '';
  const transcribeTs = sources.transcribeTs || '';
  // ⚠️ **动作库那一族**（2026-12-19）—— 库在 mirage 侧 ⇒ ⇒ 客户端只调接口。
  const motionRust = sources.motionRust || '';
  const motionRustCore = sources.motionRustCore || '';
  // ⚠️ **两层合起来读** —— 命令层是薄壳，核心层才有实现。
  const motionRustAll = motionRust + '\n' + motionRustCore;
  const motionTs = sources.motionTs || '';
  const motionPageTs = sources.motionPageTs || '';
  const appTs = sources.appTs || '';
  const settingsTs = sources.settingsTs || '';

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
  // ⚠️ **探针那三条 path 依赖不许指工作树** —— 2026-12-18 那一刀：
  //    原先指 mirage/.worktrees/feat-desktop-host-wire-20261216/... ⇒ ⇒ 那棵工作树
  //    一旦被清理刀删掉，**探针这个 crate 就彻底编不过** ⇒ ⇒ 必须是 canonical。
  check(
    '❾ 探针的 mirage path **不许指工作树**（工作树一删 ⇒ ⇒ 探针彻底编不过）',
    !probeCargo.includes('.worktrees'),
    '探针 Cargo.toml 里那三条 path 仍指着某个工作树 ⇒ ⇒ 那棵工作树被清理掉之后探针就编不过',
  );
  check(
    '❾ 探针的 mirage path 是 **canonical**（与桌面端 src-tauri 那三条逐字同款）',
    probeCargo.includes('path = "../../../../../mirage/crates/mirage-core"') &&
      probeCargo.includes('path = "../../../../../mirage/crates/mirage-embed"') &&
      probeCargo.includes('path = "../../../../../mirage/crates/mirage-render"'),
    '探针那三条 path 有一条不是 canonical ⇒ ⇒ 与桌面端不是同一个包实例',
  );
  check(
    '❾ 探针那三条**与 src-tauri 逐字同款**（含 vrm feature）⇒ ⇒ 同一个包实例 ⇒ ⇒ Bevy 只有一份',
    probeCargo.includes('mirage-embed = { path = "../../../../../mirage/crates/mirage-embed", features = ["vrm"] }') &&
      probeCargo.includes('mirage-render = { path = "../../../../../mirage/crates/mirage-render", features = ["vrm"] }'),
    '探针那三条与 src-tauri 的逐字不一致 ⇒ ⇒ 两边会各编一份 Bevy',
  );
  check(
    '❾ 探针脚本默认值**不许指工作树**（工作树一删 ⇒ ⇒ 脚本默认就跑不通）',
    !probeScript.includes('.worktrees'),
    'run-probe.ps1 的默认值仍指着某个工作树 ⇒ ⇒ 那棵工作树被清理掉之后脚本默认就跑不通',
  );

  // ❸ **命令注册** —— 五个命令都得挂在 generate_handler! 上。
  for (const cmd of COMMANDS) {
    check(
      '❸ 命令 ' + cmd + ' 已注册',
      libRs.includes(cmd),
      'lib.rs 的 generate_handler! 里没有 ' + cmd + ' ⇒ ⇒ 前端调不到',
    );
  }

  // ❺′ **用户事件那一格**（2026-12-19 那一刀）—— 客户端只报事件。
  for (const cmd of USER_EVENT_COMMANDS) {
    check(
      '❺′ 命令 ' + cmd + ' 已注册',
      libRs.includes(cmd),
      'lib.rs 的 generate_handler! 里没有 ' + cmd + ' ⇒ ⇒ 前端调不到',
    );
  }
  for (const fn of USER_EVENT_FNS) {
    check(
      '❺′ 前端有 ' + fn,
      ts.includes(fn),
      'src/lib/mirageAvatar.ts 里没有 ' + fn + ' ⇒ ⇒ 界面报不了事件',
    );
  }
  check(
    '❺′ 前端调得到 mirage_avatar_user_event',
    ts.includes('mirage_avatar_user_event'),
    'src/lib/mirageAvatar.ts 里没有 mirage_avatar_user_event ⇒ ⇒ 界面调不到',
  );
  check(
    '❺′ 判定在**核心层**（客户端不许自己判「要不要转」）',
    rustCore.includes('pub fn user_event'),
    '核心层没有 user_event ⇒ ⇒ 判定跑到了客户端那一侧 ⇒ ⇒ 三端行为会漂',
  );
  check(
    '❺′ 回执带 triggered／reason／motionId（失败要说得出为什么）',
    rustCore.includes('pub triggered: bool') &&
      rustCore.includes('pub reason: Option<u32>') &&
      rustCore.includes('pub motion_id: Option<String>'),
    '回执缺字段 ⇒ ⇒ 宿主没法说清「转了没有」「为什么没转」',
  );
  check(
    '❺′ **发消息**那一处报了事件',
    convoTs.indexOf("notifyAvatarUserEvent('message')") >= 0,
    '聊天发送那一处没报 message 事件 ⇒ ⇒ 发消息不会转圈',
  );
  check(
    '❺′ **说话**那一处报了事件',
    transcribeTs.indexOf("notifyAvatarUserEvent('speech')") >= 0,
    '语音识别出文本那一处没报 speech 事件 ⇒ ⇒ 说话不会转圈',
  );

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
  // ⚠️ **画帧现在在那个接缝里** —— 面板／常驻块／桌宠都**订阅**那个
  //    共用泵（一个渲染器 ⇒ 一处拉帧、多块画布）⇒ ⇒ 判据拆成两格：
  //    订阅方（组件）＋ 真的画的那一处（接缝）。
  check(
    '❹ 组件**订阅**了帧（不是「拿到帧就算数」）',
    comp.includes('drawAvatarFrame(') || comp.includes('useAvatarFrames('),
    '组件没有订阅帧（useAvatarFrames）⇒ ⇒ 拿到的帧不会出现在画面上',
  );
  check(
    '❹ **画帧函数**真的被调用了（接缝里那一处）',
    hookTs.includes('drawAvatarFrame('),
    '接缝里没有调用画帧函数（drawAvatarFrame）⇒ ⇒ 拿到的帧不会出现在画面上',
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

  // ❽ **桌宠形态** —— 数字人在桌面端的形态是**透明背景的桌面宠物**。
  //
  // ⚠️ **三格** —— ❶ 窗体是**独立的小窗**（透明/无边框/置顶/不进任务栏）
  //    ❷ 前端**有那一面**（且那一面的底色是透明的）
  //    ❸ 帧**带 alpha**（走二进制 ⇒ ⇒ 像素自带透明 ⇒ ⇒ 不许宿主侧抠色）
  //
  // ⚠️ **为什么抠色是错的** —— 抠色会把形象身上与背景同色的地方一起打穿
  //    ⇒ ⇒ alpha 必须**来自渲染侧**（离屏相机清屏色 alpha=0）。
  check(
    '❽ 桌宠是**独立的窗**（不是聊天界面里的一块）',
    /"label"\s*:\s*"pet"/.test(tauriConf) && petRust.includes('PET_LABEL'),
    'tauri.conf.json 里没有声明 label=pet 的独立窗 ⇒ ⇒ 桌宠那个形态根本不存在',
  );
  // ⚠️ **窗属性在**配置**里**（tauri.conf.json 的 app.windows[label=pet]）
  //    ⇒ ⇒ 判定也读配置 —— 不许只看 Rust 那一侧。
  const petWindowBits = [
    [/"transparent"\s*:\s*true/, '透明'],
    [/"decorations"\s*:\s*false/, '无边框'],
    [/"alwaysOnTop"\s*:\s*true/, '置顶'],
    [/"skipTaskbar"\s*:\s*true/, '不进任务栏'],
  ];
  for (const [re, what] of petWindowBits) {
    check(
      '❽ 桌宠窗口**' + what + '**',
      re.test(tauriConf),
      'tauri.conf.json 的桌宠窗缺「' + what + '」⇒ ⇒ 那不是桌宠，是一块浮在桌面上的方块',
    );
  }
  // ⚠️ **只查代码行** —— 文档里**提到**那个 API 不算「用了它」。
  const petRustCode = petRust
    .split('\n')
    .filter((l) => !l.trim().startsWith('//'))
    .join('\n');
  check(
    '❽ 桌宠窗**不许运行时建**（配置声明 ⇒ 与主窗同一条创建路径）',
    !/WebviewWindowBuilder\s*::\s*new/.test(petRustCode),
    'pet_window.rs 又在运行时建窗了 ⇒ ⇒ 真机读数：窗建出来了、webview 停在 about:blank、命令线程不返回 ⇒ ⇒ 而托盘事件跑在主线程上 ⇒ ⇒ 会把整个应用冻住',
  );
  check(
    '❽ 切陪伴形态只做**显隐**（不重建窗）',
    petRust.includes('show()') && petRust.includes('hide()'),
    'pet_window.rs 里没有显隐 ⇒ ⇒ 每次切形态都在重建 webview ⇒ ⇒ 走到那条不通的路上',
  );
  // ⚠️ **陪伴形态的口径改了（2026-12-20 那一刀）** —— 老口径是
  //    「**两态互斥**」（❶ 应用内 ⇄ ❷ 桌面上 ⇒ ⇒ 切态必须收掉另一态）
  //    ⇒ ⇒ 新口径是「**形象恒在那只桌宠小窗里**」（单态）
  //    ⇒ ⇒ **条数不变、口径换新** —— 下面五条一条不少地钉住新契约。
  check(
    '❽ 托盘能**显隐桌宠**（走设置那一把尺 ⇒ ⇒ 落盘）',
    libRs.includes('"pet"') && libRs.includes('pet_settings::toggle_enabled'),
    'lib.rs 的托盘菜单里没有桌宠那一项（或它不走设置那一把尺）⇒ ⇒ 用户没法切陪伴形态（把桌宠请下屏幕／请回来）',
  );
  check(
    '❽ 形象**只**在那只桌宠小窗里（老的两态函数不许回来）',
    petRust.includes('show_main') &&
      petRust.includes('hide_main') &&
      !petRust.includes('enter_app_mode') &&
      !petRust.includes('enter_pet_mode'),
    'pet_window.rs 里没有「主窗口那一扇窗自己管自己」那两格（或两态函数又回来了）⇒ ⇒ 「形象只有一份」这一格没人守',
  );
  check(
    '❽ **主窗口一关 ⇒ ⇒ 形象恒在**（不许随主窗口消失）',
    libRs.includes('pet_window::hide_main') &&
      libRs.includes('CloseRequested') &&
      !libRs.includes('pet_window::close_pet'),
    'lib.rs 里主窗口一关那一格没有走 hide_main（或它顺手把桌宠收掉了）⇒ ⇒ 形象会随主窗口一起消失 ⇒ ⇒ 「形象恒在」破了',
  );
  check(
    '❽ **进应用那态不许收桌宠**（形象恒在）',
    showMainBody(petRust) !== '' && !showMainBody(petRust).includes('close_pet'),
    '进应用那态时把桌宠收掉了 ⇒ ⇒ 主窗口一开，形象就消失 ⇒ ⇒ 「形象恒在」破了',
  );
  check(
    '❽ 应用里**不许**有常驻那一份形象',
    !layoutTs.includes('CompanionWidget'),
    'Layout 里还挂着 CompanionWidget ⇒ ⇒ 应用里又有**常驻**那一份形象 ⇒ ⇒ 又是两只形象',
  );
  check(
    '❽ 前端**分流**出桌宠那一面',
    mainTs.includes('isPetWindow') && mainTs.includes('PetSurface'),
    'src/main.tsx 没有按窗口身份分流 ⇒ ⇒ 桌宠窗口会画出整个主界面',
  );
  check(
    '❽ 桌宠那一面**底色透明**（否则是一块矩形色块）',
    /background:\s*['"]?transparent/.test(petTs),
    'PetSurface 没有把底色设成透明 ⇒ ⇒ 桌宠是一块盖在桌面上的矩形',
  );
  check(
    '❽ 桌宠**能被拖走**',
    petTs.includes('startDragging'),
    'PetSurface 没有 startDragging ⇒ ⇒ 桌宠钉死在屏幕角落，挪不动',
  );
  check(
    '❽ 帧走**二进制**（JSON 扛不住连续取帧）',
    rust.includes('ipc::Response') &&
      rust.includes('encode_frame') &&
      ts.includes('ArrayBuffer') &&
      ts.includes('FRAME_HEADER_BYTES'),
    '帧没有走二进制 ⇒ ⇒ 每帧几 MB 的 JSON 文本 ⇒ ⇒ 桌宠会卡',
  );
  check(
    '❽ **不许宿主侧抠色**（alpha 必须来自渲染侧）',
    !/key_?[Cc]olor|chroma[Kk]ey/.test(ts + petTs + rustCore),
    '前端/核心层出现了抠色逻辑 ⇒ ⇒ 形象身上与背景同色的地方会被打穿',
  );
  check(
    '❽ 桌宠窗口**有拖动权限**（capability 单独给它一份）',
    capPet.includes('core:window:allow-start-dragging') && capPet.includes('"pet"'),
    'capabilities/pet.json 里没有 start-dragging 权限 ⇒ ⇒ 桌宠拖不动',
  );
  // ❾ **自然动作层**（一小套自然动作 ＋ 会挑动作的触发策略）——
  //    这一节只管「接线在不在」，**不管画面好不好看**（那是真机那一格）。
  //
  // ⚠️ **为什么单开一节** —— 这一刀之前，这道闸的 34 条**一条都没提自然动作**
  //    ⇒ ⇒ 「闸全绿」与「这一刀的接线在不在」**两回事** ⇒ ⇒ 绿灯会骗人。
  for (const cmd of NATURAL_COMMANDS) {
    check(
      '❾ 命令 ' + cmd + ' 已注册',
      libRs.includes(cmd),
      'lib.rs 的 generate_handler! 里没有 ' + cmd + ' ⇒ ⇒ 前端调不到自然动作层',
    );
  }
  for (const fn of NATURAL_FNS) {
    check(
      '❾ 前端调得到 ' + fn,
      ts.includes(fn),
      'src/lib/mirageAvatar.ts 里没有 ' + fn + ' ⇒ ⇒ 界面调不到',
    );
  }
  check(
    '❾ 核心层**默认把自然动作层开着**（待机也要有活气）',
    /set_natural_enabled\s*\(\s*true\s*\)/.test(rustCore),
    '核心层没有把自然动作层默认打开 ⇒ ⇒ 形象只剩 idle 呼吸',
  );
  check(
    '❾ 动作层**步长是非零**（零 ⇒ ⇒ 动作层冻住，永远不换动作）',
    /NATURAL_STEP_MS\s*:\s*u32\s*=\s*([1-9][0-9]*)/.test(rustCore) &&
      rustCore.includes('set_motion_step(NATURAL_STEP_MS)'),
    '步长常量不是正数，或没被 set_motion_step 用上 ⇒ ⇒ 自然动作层不会自己走',
  );
  check(
    '❾ 读数走 **rlib 那一路**（⚠️ 不是那个正式的场景报告通道）',
    /mirage\s*\.\s*natural_state\(\s*\)/.test(rustCore),
    '核心层没从 mirage_embed 那一路问 natural_state ⇒ ⇒ 「现在在播哪条」这条读数不是它',
  );
  check(
    '❾ 弹窗挂了「**现在在播哪条**」读数面',
    comp.includes('mirage-natural-now'),
    '弹窗没有 mirage-natural-now ⇒ ⇒ 界面上看不到在播哪条',
  );
  check(
    '❾ 弹窗挂了「**动作切换时间戳序列**」',
    comp.includes('mirage-natural-switches'),
    '弹窗没有 mirage-natural-switches ⇒ ⇒ 「它在换动作」这句话没有证据',
  );
  check(
    '❾ 弹窗挂了 **counters**（冷却／防抖／去重各拒了几次）',
    comp.includes('mirage-natural-counters'),
    '弹窗没有 mirage-natural-counters ⇒ ⇒ 触发策略的读数看不见',
  );
  check(
    '❾ 宿主手动播的那条动作**来自内置动作库**（不再写死）',
    /mirage_core::natural::builtin|builtin_motion_library/.test(rustCore) &&
      rustCore.includes('greet_wave'),
    '桌面端的手动动作还在源码里写死 ⇒ ⇒ 与自然动作层各有一份 ⇒ ⇒ 两边会漂',
  );
  check(
    '❾ 命令层**不许把内层 Result 再包一层**（Ok(r) => Ok(r) ⇒ ⇒ 编译不过）',
    !/\bOk\(r\)\s*=>\s*Ok\(r\)/.test(rust),
    '命令层出现了「Ok(r) => Ok(r)」⇒ ⇒ spawn_blocking 那层的 Result 被又包了一层 ⇒ ⇒ 编译不过',
  );

  // ❿ **动作库管理**（2026-12-19）—— **能力在 mirage 侧** ⇒ ⇒ 客户端只调接口。
  //
  // ⚠️ **这一族钉的是「分家」** —— 库根目录、格式解析、校验**全在 mirage**
  //    ⇒ ⇒ 客户端**不许**自己管目录、不许自己解 .mirage-motion、不许自己算校验。
  for (const cmd of MOTION_LIBRARY_COMMANDS) {
    check(
      '❿ 命令 ' + cmd + ' 已注册',
      libRs.includes(cmd),
      'lib.rs 的 generate_handler! 里没有 ' + cmd + ' ⇒ ⇒ 界面调不到动作库那一族',
    );
  }
  for (const fn of MOTION_LIBRARY_FNS) {
    check(
      '❿ 界面调得到 ' + fn,
      motionTs.includes(fn),
      'src/lib/motionLibrary.ts 里没有 ' + fn + ' ⇒ ⇒ 界面调不到',
    );
  }
  // ⚠️ **钉的是 mirage 侧那一族的真实形状**（2026-12-19 订正）——
  //    那一族接口**长在 mirage 实例上**（不是独立的 MotionLibrary 类型）
  //    ⇒ ⇒ 桌面端调的是 motion_library_open／root／list／register／delete／rename。
  check(
    '❿ Rust 那一层**调的是 mirage 的动作库接口**（真实形状：长在 mirage 实例上）',
    motionRustAll.includes('motion_library_open(') &&
      motionRustAll.includes('motion_library_root(') &&
      motionRustAll.includes('motion_library_list(') &&
      motionRustAll.includes('motion_library_register(') &&
      motionRustAll.includes('motion_library_delete(') &&
      motionRustAll.includes('motion_library_rename('),
    '桌面端那一层没有调 mirage 的 motion_library_* ⇒ ⇒ 库被客户端接管了',
  );
  check(
    '❿ 桌面端**不许自己持有动作库**（不许有独立的 MotionLibrary 类型）',
    !motionRustAll.includes('MotionLibrary::') &&
      !motionRustAll.includes('motion_library::MotionLibrary'),
    '桌面端那一层自己建了一座库 ⇒ ⇒ 库就不在 mirage 侧了',
  );
  check(
    '❿ 库根**由 mirage 决定**（客户端不许挑路径）',
    motionRustAll.includes('motion_library_open(None)') &&
      !/motion_library_open\(Some/.test(motionRustAll) &&
      !motionRustAll.includes('motion_library_open(path'),
    '桌面端自己传了库根路径 ⇒ ⇒ 客户端接管了目录',
  );
  check(
    '❿ 错误**三族分开**（不许合成一句「导入失败」）',
    motionRustAll.includes('NotInstalled') &&
      motionRustAll.includes('OutOfScope') &&
      motionRustAll.includes('Failed') &&
      motionRustAll.includes('not_installed') &&
      motionRustAll.includes('out_of_scope'),
    '桌面端那一层没有把 mirage 的三族错误分开透出 ⇒ ⇒ 用户只看到一句废话',
  );
  check(
    '❿ 动作库**核心层零 Tauri 依赖**（探针才编得起来）',
    motionRustCore.length > 0 && !motionRustCore.includes('tauri::'),
    '动作库核心层里出现了 tauri:: ⇒ ⇒ 探针编不起来 ⇒ ⇒ 那一段 Rust 永远只能「源码看着对」',
  );
  check(
    '❿ DTO 字段**与 mirage 侧 MotionEntry 逐字段对齐**',
    [
      'display_name',
      'origin',
      'file_name',
      'path',
      'size_bytes',
      'duration_ms',
      'fps',
      'bone_count',
      'key_count',
      'tags',
      'installed',
    ].every((f) => motionRustCore.includes(f)),
    'DTO 少了 mirage 侧 MotionEntry 的字段 ⇒ ⇒ 界面拿不到那一格',
  );
  check(
    '❿ 桌面端**不许自己管目录**（库根不许硬编码在客户端）',
    !motionRustAll.includes('AppData') &&
      !motionRustAll.includes('.local/share') &&
      !motionRustAll.includes('mirage/motions'),
    '桌面端那一层硬编码了库目录 ⇒ ⇒ 库在 mirage 侧，客户端不该知道它在哪',
  );
  check(
    '❿ 桌面端**不许自己解 .mirage-motion**（格式与校验都在 mirage 侧）',
    !motionRustAll.includes('MGMO') &&
      !motionRustAll.includes('from_entries') &&
      !motionRustAll.includes('fn decode'),
    '桌面端那一层出现了解码／魔数 ⇒ ⇒ 解析与校验跑到客户端了',
  );
  check(
    '❿ 桌面端**不许自己算校验**（摘要不在客户端）',
    !/sha256|sha2|md5|digest|checksum/i.test(motionRustAll),
    '桌面端那一层算起了摘要 ⇒ ⇒ 校验不在能力提供方那边',
  );
  check(
    '❿ 动作库管理页**只调那几扇门**（页面自己不碰目录）',
    motionPageTs.includes('registerMotion(') &&
      motionPageTs.includes('deleteMotion(') &&
      motionPageTs.includes('renameMotion(') &&
      motionPageTs.includes('fetchMotionLibrary('),
    '动作库管理页没有调动作库那一层 ⇒ ⇒ 页面自己管事了',
  );
  check(
    '❿ **预览按 id 走 mirage 那条通道**（用户动作与内置同域）',
    motionPageTs.includes('playAvatarMotionById') &&
      ts.includes('playAvatarMotionById') &&
      rustCore.includes('play_motion_id') &&
      libRs.includes('mirage_avatar_play_motion_id'),
    '预览没有走「按 id 播」那条通道 ⇒ ⇒ 用户动作与内置动作两套口径',
  );
  check(
    '❿ 失败**透出后端原话**（不许合成一句「导入失败」）',
    motionTs.includes('toMotionLibraryFailure') &&
      motionPageTs.includes('motion-failure-reason'),
    '失败那一格没有后端原话 ⇒ ⇒ 用户只看到一句废话',
  );
  check(
    '❿ 界面**按分型处置**（没装＝安静跳过／越界＝安全事件）',
    motionTs.includes('not_installed') &&
      motionTs.includes('out_of_scope') &&
      motionPageTs.includes('errorNotInstalled') &&
      motionPageTs.includes('errorOutOfScope'),
    '界面没有按分型分派 ⇒ ⇒ 「本来就没有」与「越界」被揉成同一句',
  );
  check(
    '❿ 预览之前**要重开一次库**（刚导入的那条此刻才在账上）',
    rustCore.includes('motion_library_open(None)'),
    '预览没有重开库 ⇒ ⇒ 刚导入的动作永远播不了（索引是起来时的那一份）',
  );
  check(
    '❿ 没有「换一个库」这一格（客户端不许挑库根）',
    !libRs.includes('mirage_motion_library::motion_library_open'),
    '命令层暴露了「带路径打开库」⇒ ⇒ 客户端能自己挑目录 ⇒ ⇒ 库根不再由 mirage 决定',
  );
  const builtinPositions = BUILTIN_MOTION_IDS.map((id) => motionTs.indexOf("'" + id + "'"));
  check(
    '❿ 内置那六条的 id 与顺序**不许改**',
    builtinPositions.every((p) => p >= 0) &&
      builtinPositions.every((p, i) => i === 0 || p > builtinPositions[i - 1]),
    '内置六条的 id 或顺序变了 ⇒ ⇒ 与 mirage 侧内置动作库对不上',
  );
  check(
    '❿ 动作库管理页**有独立路由**（独立成页）',
    appTs.includes('motion-library') && appTs.includes('MotionLibraryPage'),
    'App.tsx 里没有那条路由 ⇒ ⇒ 这一页进不来',
  );
  check(
    '❿ 设置里**有入口**（导航可达）',
    settingsTs.includes('/motion-library'),
    '设置页里没有动作库的入口 ⇒ ⇒ 用户找不到那一页',
  );
  // ⚠️ **退出口**（2026-12-24）—— 这一页是「从设置里点进来的一层」⇒ ⇒
  //    打包端**没有浏览器后退键** ⇒ ⇒ 页面自己得给一个回去的出口
  //    ⇒ ⇒ 只留侧栏等于把用户困在这一页（「进得来、退不出去」）。
  check(
    '❿ 动作库管理页**有退出口**（进得来也退得回去）',
    motionPageTs.includes('motion-library-back') && motionPageTs.includes('useNavigate'),
    '动作库管理页没有退出口 ⇒ ⇒ 用户进得去退不出来（打包端没有浏览器后退键）',
  );
  let zhMotion = {};
  let enMotion = {};
  try {
    zhMotion = JSON.parse(zh).motionLibrary || {};
  } catch (e) {
    zhMotion = {};
  }
  try {
    enMotion = JSON.parse(en).motionLibrary || {};
  } catch (e) {
    enMotion = {};
  }
  for (const key of MOTION_LIBRARY_I18N_KEYS) {
    check(
      '❿ 文案 motionLibrary.' + key + ' 两端都在',
      Object.prototype.hasOwnProperty.call(zhMotion, key) &&
        Object.prototype.hasOwnProperty.call(enMotion, key),
      'i18n 里 motionLibrary.' + key + ' 有一端缺（用户可见的词必须两端都有）',
    );
  }
  let zhSettings = {};
  let enSettings = {};
  try {
    zhSettings = JSON.parse(zh).settings || {};
  } catch (e) {
    zhSettings = {};
  }
  try {
    enSettings = JSON.parse(en).settings || {};
  } catch (e) {
    enSettings = {};
  }
  for (const key of ['motionLibrary', 'motionLibraryDescription', 'openMotionLibrary']) {
    check(
      '❿ 文案 settings.digitalHuman.' + key + ' 两端都在',
      Object.prototype.hasOwnProperty.call(zhSettings.digitalHuman || {}, key) &&
        Object.prototype.hasOwnProperty.call(enSettings.digitalHuman || {}, key),
      'i18n 里 settings.digitalHuman.' + key + ' 有一端缺（用户可见的词必须两端都有）',
    );
  }
  check(
    '❿ 文案 settings.section.digitalHuman 两端都在',
    Object.prototype.hasOwnProperty.call(zhSettings.section || {}, 'digitalHuman') &&
      Object.prototype.hasOwnProperty.call(enSettings.section || {}, 'digitalHuman'),
    'i18n 里 settings.section.digitalHuman 有一端缺（设置侧栏那一格必须有名字）',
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
    motionLibrary: Object.fromEntries(MOTION_LIBRARY_I18N_KEYS.map((k) => [k, 'x'])),
    settings: {
      section: { digitalHuman: 'x' },
      digitalHuman: {
        motionLibrary: 'x',
        motionLibraryDescription: 'x',
        openMotionLibrary: 'x',
      },
    },
  });
  return {
    cargo:
      'mirage-embed = { path = "../../../../../mirage/crates/mirage-embed", features = ["vrm"] }\n' +
      'mirage-render = { path = "../../../../../mirage/crates/mirage-render", features = ["vrm"] }',
    rust:
      'use super::mirage_avatar_core::{Avatar, AvatarError, AvatarPose};\n' +
      'tauri::ipc::Response::new(encode_frame(&frame))\n',
    rustCore:
      'use mirage_embed::Mirage;\nVrmShot::FullBody\nSHADOW_MIRAGE_VRM\ndir.join("models").join("anna.vrm")\n' +
      'set_natural_enabled(true)\nNATURAL_STEP_MS: u32 = 100\nset_motion_step(NATURAL_STEP_MS)\n' +
      'mirage.natural_state()\nbuiltin_motion_library\ngreet_wave\n' +
      'pub fn user_event\npub triggered: bool\npub reason: Option<u32>\npub motion_id: Option<String>\n' +
      'pub fn play_motion_id\n' +
      // ⚠️ **预览之前要重开一次库** —— 刚导入的那条此刻才在账上。
      'mirage.motion_library_open(None)\n',
    probe: '#[path = "../../src-tauri/src/mirage_avatar_core.rs"]\nmod core;\n',
    probeCargo:
      'mirage-core = { path = "../../../../../mirage/crates/mirage-core" }\n' +
      'mirage-embed = { path = "../../../../../mirage/crates/mirage-embed", features = ["vrm"] }\n' +
      'mirage-render = { path = "../../../../../mirage/crates/mirage-render", features = ["vrm"] }',
    libRs:
      COMMANDS.concat(NATURAL_COMMANDS).concat(USER_EVENT_COMMANDS).map((c) => 'mirage_avatar::' + c + ',').join('\n') +
      '\nmirage_avatar::mirage_avatar_play_motion_id,' +
      '\n' + MOTION_LIBRARY_COMMANDS.map((c) => 'mirage_motion_library::' + c + ',').join('\n') +
      '\npet_settings::toggle_enabled\npet_window::show_main\npet_window::hide_main\n"pet"\nCloseRequested\n',
    ts: COMMANDS.concat(NATURAL_COMMANDS).concat(USER_EVENT_COMMANDS).concat(NATURAL_FNS).concat(USER_EVENT_FNS).join(' ') +
      'playAvatarMotionById' +
      '\nputImageData\nArrayBuffer\nFRAME_HEADER_BYTES\n',
    comp:
      'useAvatarFrames(canvasRef, ready)\nAvatarFace\nmirage-reason\n' +
      'mirage-natural-now\nmirage-natural-switches\nmirage-natural-counters\n',
    probeScript:
      "param(\n" +
      "  [string]$MirageRoot = 'C:\\Projects\\iBLOC\\mirage',\n" +
      "  [string]$Model = 'C:\\Projects\\iBLOC\\mirage\\crates\\mirage-render\\assets\\anna.vrm'\n" +
      ")\n" +
      "$env:CARGO_TARGET_DIR = Join-Path $MirageRoot 'target'\n",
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
    petRust:
      'pub const PET_LABEL: &str = "pet";\n' +
      'pub fn open_pet\npub fn close_pet\n' +
      'w.show();\nw.hide();\n' +
      'pub fn show_main\npub fn hide_main\n',
    tauriConf:
      '{\n' +
      '  "app": {\n' +
      '    "windows": [\n' +
      '      { "label": "main" },\n' +
      '      { "label": "pet", "transparent": true, "decorations": false, "alwaysOnTop": true, "skipTaskbar": true, "visible": false }\n' +
      '    ]\n' +
      '  }\n' +
      '}\n',
    petTs:
      "style.textContent = 'html, body, #root { background: transparent !important; }';\n" +
      'await getCurrentWindow().startDragging();\n',
    mainTs: 'isPetWindow()\n<PetSurface />\n',
    layoutTs: 'export function Layout() { return <div/>; }\n',
    hookTs: 'drawAvatarFrame(canvasRef.current, frame)\n',
    convoTs: "notifyAvatarUserEvent('message')\n",
    transcribeTs: "notifyAvatarUserEvent('speech')\n",
    motionRust:
      'use super::mirage_motion_library_core::{self, MotionLibraryEntryDto, MotionLibraryError};\n' +
      '#[tauri::command]\npub async fn motion_library_root()\n' +
      'pub async fn motion_library_list()\n' +
      'pub async fn motion_library_register(file_name: String, bytes: Vec<u8>)\n' +
      'pub async fn motion_library_delete(id: String)\n' +
      'pub async fn motion_library_rename(id: String, display_name: String)\n',
    motionRustCore:
      'use mirage_core::motion_store::{MotionEntry, MotionOrigin, MotionStoreError};\n' +
      'use mirage_embed::Mirage;\n' +
      'mirage.motion_library_open(None)\n' +
      'mirage.motion_library_root()\n' +
      'mirage.motion_library_list()\n' +
      'mirage.motion_library_register(source)\n' +
      'mirage.motion_library_delete(id)\n' +
      'mirage.motion_library_rename(id, display_name)\n' +
      'MotionStoreError::NotInstalled(_)\nMotionStoreError::OutOfScope(_)\nMotionStoreError::Failed(_)\n' +
      '"not_installed"\n"out_of_scope"\n"failed"\n"unavailable"\n' +
      'pub display_name: String\npub origin: String\npub file_name: String\npub path: String\n' +
      'pub size_bytes: u64\npub duration_ms: u32\npub fps: u32\npub bone_count: u32\n' +
      'pub key_count: u32\npub tags: Vec<String>\npub installed: bool\n',
    motionTs:
      MOTION_LIBRARY_FNS.join(' ') + '\n' +
      'toMotionLibraryFailure\nmotion_library_list\nmotion_library_register\n' +
      'not_installed\nout_of_scope\n' +
      BUILTIN_MOTION_IDS.map((id) => "'" + id + "',").join('\n') + '\n',
    motionPageTs:
      'registerMotion(\ndeleteMotion(\nrenameMotion(\nfetchMotionLibrary(\n' +
      'playAvatarMotionById\nmotion-failure-reason\n' +
      'errorNotInstalled\nerrorOutOfScope\n' +
      'motion-library-back\nuseNavigate\n',
    appTs: 'motion-library\nMotionLibraryPage\n',
    settingsTs: "/motion-library\n",
    capPet: JSON.stringify({
      windows: ['pet'],
      permissions: ['core:window:allow-start-dragging'],
    }),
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
  add('前端不调命令 ⇒ ⇒ 九条红（5 条旧 ＋ 3 条自然动作 ＋ 1 条用户事件）', () => {
    const v = with_({ ts: 'putImageData\n' });
    return v.errors.filter((e) => e.includes('前端调得到')).length === COMMANDS.length + NATURAL_FNS.length + USER_EVENT_COMMANDS.length;
  });
  add('画帧函数没被调用 ⇒ ⇒ 红', () => {
    const v = with_({ hookTs: good.hookTs.replace('drawAvatarFrame(', 'void 0; (') });
    return v.errors.some((e) => e.includes('画帧函数'));
  });
  add('又用运行时建窗 ⇒ ⇒ 红（那条路真机不通）', () => {
    const v = with_({
      petRust:
        good.petRust +
        'WebviewWindowBuilder::new(app, PET_LABEL, WebviewUrl::App("index.html".into()))\n',
    });
    return v.errors.some((e) => e.includes('不许运行时建'));
  });
  add('切形态不显隐 ⇒ ⇒ 红', () => {
    const v = with_({
      petRust: good.petRust.replace('w.show();', '').replace('w.hide();', ''),
    });
    return v.errors.some((e) => e.includes('显隐'));
  });
  add('组件没订阅帧 ⇒ ⇒ 红', () => {
    const v = with_({ comp: good.comp.replace('useAvatarFrames(', 'void 0; (') });
    return v.errors.some((e) => e.includes('订阅帧'));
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
  add('探针脚本默认值又指回工作树 ⇒ ⇒ 必须拦下', () => {
    const v = with_({
      probeScript: good.probeScript.replace('C:\\Projects\\iBLOC\\mirage', 'C:\\Projects\\iBLOC\\mirage\\.worktrees\\feat-desktop-host-wire-20261216'),
    });
    return v.errors.some((e) => e.includes('脚本默认值'));
  });

  add('探针的 mirage path 又指回工作树 ⇒ ⇒ 必须拦下', () => {
    const v = with_({
      probeCargo: good.probeCargo.replace('../../../../../mirage/crates/', '../../../../../mirage/.worktrees/feat-desktop-host-wire-20261216/crates/'),
    });
    return v.errors.some((e) => e.includes('不许指工作树'));
  });
  add('探针的 mirage path 不是 canonical ⇒ ⇒ 必须拦下', () => {
    const v = with_({
      probeCargo: good.probeCargo.replace('../../../../../mirage/crates/mirage-core', '../../../mirage/crates/mirage-core'),
    });
    return v.errors.some((e) => e.includes('canonical'));
  });
  add('探针那三条漏了 vrm feature ⇒ ⇒ 必须拦下（否则探针没有真 VRM）', () => {
    const v = with_({
      probeCargo: good.probeCargo.replace(', features = ["vrm"] }', ' }'),
    });
    return v.errors.some((e) => e.includes('逐字同款'));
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

  add('桌宠窗不透明 ⇒ ⇒ 红', () => {
    const v = with_({ tauriConf: good.tauriConf.replace('"transparent": true', '"transparent": false') });
    return v.errors.some((e) => e.includes('透明'));
  });
  add('桌宠窗有边框 ⇒ ⇒ 红', () => {
    const v = with_({ tauriConf: good.tauriConf.replace('"decorations": false', '"decorations": true') });
    return v.errors.some((e) => e.includes('无边框'));
  });
  add('桌宠不置顶 ⇒ ⇒ 红', () => {
    const v = with_({ tauriConf: good.tauriConf.replace('"alwaysOnTop": true', '"alwaysOnTop": false') });
    return v.errors.some((e) => e.includes('置顶'));
  });
  add('桌宠进任务栏 ⇒ ⇒ 红', () => {
    const v = with_({ tauriConf: good.tauriConf.replace('"skipTaskbar": true', '"skipTaskbar": false') });
    return v.errors.some((e) => e.includes('不进任务栏'));
  });
  add('托盘没有桌宠那一项 ⇒ ⇒ 红', () => {
    const v = with_({ libRs: good.libRs.replace('"pet"', '') });
    return v.errors.some((e) => e.includes('陪伴形态'));
  });
  add('托盘那一项不落盘（只切窗口）⇒ ⇒ 红', () => {
    const v = with_({ libRs: good.libRs.replace('pet_settings::toggle_enabled', 'pet_window::toggle_pet') });
    return v.errors.some((e) => e.includes('陪伴形态'));
  });
  add('主窗口一关不保形象恒在 ⇒ ⇒ 红', () => {
    const v = with_({ libRs: good.libRs.replace('pet_window::hide_main', '') });
    return v.errors.some((e) => e.includes('主窗口一关'));
  });
  add('应用里又有常驻那一份 ⇒ ⇒ 红', () => {
    const v = with_({ layoutTs: '<CompanionWidget />' });
    return v.errors.some((e) => e.includes('常驻'));
  });
  add('进应用那态把桌宠收掉了 ⇒ ⇒ 红', () => {
    const v = with_({
      petRust: good.petRust.replace(
        'pub fn show_main\npub fn hide_main\n',
        'pub fn show_main\nclose_pet(app)\npub fn hide_main\n',
      ),
    });
    return v.errors.some((e) => e.includes('形象恒在'));
  });
  add('桌宠那一面底色不透明 ⇒ ⇒ 红', () => {
    const v = with_({ petTs: good.petTs.replace('background: transparent', 'background: #222') });
    return v.errors.some((e) => e.includes('底色透明'));
  });
  add('桌宠拖不动 ⇒ ⇒ 红', () => {
    const v = with_({ petTs: good.petTs.replace('startDragging', 'noop') });
    return v.errors.some((e) => e.includes('拖走'));
  });
  add('帧走回 JSON ⇒ ⇒ 红', () => {
    const v = with_({ ts: good.ts.replace('ArrayBuffer', 'number[]') });
    return v.errors.some((e) => e.includes('二进制'));
  });
  add('宿主侧抠色 ⇒ ⇒ 红', () => {
    const v = with_({ ts: good.ts + '\nconst keyColor = 0x2b2c2f;\n' });
    return v.errors.some((e) => e.includes('抠色'));
  });
  add('桌宠没有拖动权限 ⇒ ⇒ 红', () => {
    const v = with_({
      capPet: JSON.stringify({ windows: ['pet'], permissions: [] }),
    });
    return v.errors.some((e) => e.includes('拖动权限'));
  });

  add('用户事件命令没注册 ⇒ ⇒ 红', () => {
    const v = with_({ libRs: good.libRs.replace('mirage_avatar_user_event', '') });
    return v.errors.some((e) => e.includes('mirage_avatar_user_event'));
  });
  add('前端没有 notifyAvatarUserEvent ⇒ ⇒ 红', () => {
    const v = with_({ ts: good.ts.replace('notifyAvatarUserEvent', '') });
    return v.errors.some((e) => e.includes('notifyAvatarUserEvent'));
  });
  add('判定跑到了客户端那一侧 ⇒ ⇒ 红', () => {
    const v = with_({ rustCore: good.rustCore.replace('pub fn user_event', 'pub fn not_user_event') });
    return v.errors.some((e) => e.includes('核心层'));
  });
  add('回执缺 reason ⇒ ⇒ 红', () => {
    const v = with_({ rustCore: good.rustCore.replace('pub reason: Option<u32>', 'pub reason_x: Option<u32>') });
    return v.errors.some((e) => e.includes('回执缺字段'));
  });
  add('发消息那一处没报事件 ⇒ ⇒ 红', () => {
    const v = with_({ convoTs: '' });
    return v.errors.some((e) => e.includes('发消息'));
  });
  add('说话那一处没报事件 ⇒ ⇒ 红', () => {
    const v = with_({ transcribeTs: '' });
    return v.errors.some((e) => e.includes('说话'));
  });

  add('动作库命令没注册 ⇒ ⇒ 红', () => {
    const v = with_({ libRs: good.libRs.replace('motion_library_rename', '') });
    return v.errors.some((e) => e.includes('motion_library_rename'));
  });
  add('界面调不到那几扇门 ⇒ ⇒ 红', () => {
    const v = with_({ motionTs: good.motionTs.replace('registerMotion', '') });
    return v.errors.some((e) => e.includes('registerMotion'));
  });
  add('桌面端自己解 .mirage-motion ⇒ ⇒ 红', () => {
    const v = with_({ motionRust: good.motionRust + '\nconst MAGIC: &[u8] = b"MGMO";\n' });
    return v.errors.some((e) => e.includes('自己解'));
  });
  add('桌面端硬编码库目录 ⇒ ⇒ 红', () => {
    const v = with_({ motionRust: good.motionRust + '\nconst LIB: &str = "C:/x/AppData/mirage/motions";\n' });
    return v.errors.some((e) => e.includes('自己管目录'));
  });
  add('桌面端自己算校验 ⇒ ⇒ 红', () => {
    const v = with_({ motionRust: good.motionRust + '\nlet checksum = sha256(bytes);\n' });
    return v.errors.some((e) => e.includes('自己算校验'));
  });
  add('Rust 那一层不调 mirage 的接口 ⇒ ⇒ 红', () => {
    const v = with_({ motionRustCore: good.motionRustCore.replace('motion_library_open(', 'SelfMade::open(') });
    return v.errors.some((e) => e.includes('mirage 的动作库接口'));
  });
  add('客户端自己挑了库根 ⇒ ⇒ 红（库根由 mirage 决定）', () => {
    const v = with_({ motionRustCore: good.motionRustCore.replace('motion_library_open(None)', 'motion_library_open(Some(root))') });
    return v.errors.some((e) => e.includes('库根'));
  });
  add('三族错误揉成一句 ⇒ ⇒ 红', () => {
    const v = with_({ motionRustCore: good.motionRustCore.replace('OutOfScope', 'Failed') });
    return v.errors.some((e) => e.includes('三族'));
  });
  add('客户端自己建了一座库 ⇒ ⇒ 红', () => {
    const v = with_({ motionRustCore: good.motionRustCore + '\nMotionLibrary::open(None)\n' });
    return v.errors.some((e) => e.includes('自己持有动作库'));
  });
  add('预览之前不重开库 ⇒ ⇒ 红', () => {
    const v = with_({ rustCore: good.rustCore.replace('mirage.motion_library_open(None)\n', '') });
    return v.errors.some((e) => e.includes('重开一次库'));
  });
  add('暴露「换一个库」这一格 ⇒ ⇒ 红（客户端不许挑库根）', () => {
    const v = with_({ libRs: good.libRs + '\nmirage_motion_library::motion_library_open,\n' });
    return v.errors.some((e) => e.includes('换一个库'));
  });
  add('内置六条的顺序变了 ⇒ ⇒ 红', () => {
    const v = with_({ motionTs: good.motionTs.replace("'nod',", "'nod_x',") });
    return v.errors.some((e) => e.includes('内置那六条'));
  });
  add('页面自己管库（不调那几扇门）⇒ ⇒ 红', () => {
    const v = with_({ motionPageTs: good.motionPageTs.replace('registerMotion(', 'doIt(') });
    return v.errors.some((e) => e.includes('自己管事'));
  });
  add('预览不走「按 id 播」⇒ ⇒ 红', () => {
    const v = with_({ motionPageTs: good.motionPageTs.replace('playAvatarMotionById', 'playSomething') });
    return v.errors.some((e) => e.includes('按 id 播'));
  });
  add('失败不透出后端原话 ⇒ ⇒ 红', () => {
    const v = with_({ motionTs: good.motionTs.replace('toMotionLibraryFailure', 'nope') });
    return v.errors.some((e) => e.includes('后端原话'));
  });
  add('动作库页的路由没了 ⇒ ⇒ 红', () => {
    const v = with_({ appTs: '' });
    return v.errors.some((e) => e.includes('独立路由'));
  });
  add('设置里没入口 ⇒ ⇒ 红', () => {
    const v = with_({ settingsTs: '' });
    return v.errors.some((e) => e.includes('入口'));
  });
  add('动作库页没有退出口 ⇒ ⇒ 红', () => {
    const v = with_({
      motionPageTs: good.motionPageTs.replace('motion-library-back\n', ''),
    });
    return v.errors.some((e) => e.includes('退出口'));
  });
  add('动作库页的文案一端缺 ⇒ ⇒ 红', () => {
    const enObj = JSON.parse(good.en);
    delete enObj.motionLibrary;
    const v = with_({ en: JSON.stringify(enObj) });
    return v.errors.some((e) => e.includes('motionLibrary.'));
  });
  add('设置侧栏那一格的名字一端缺 ⇒ ⇒ 红', () => {
    const enObj = JSON.parse(good.en);
    delete enObj.settings.section.digitalHuman;
    const v = with_({ en: JSON.stringify(enObj) });
    return v.errors.some((e) => e.includes('settings.section.digitalHuman'));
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
  probeCargo: 'shadow-desktop/mirage-probe/Cargo.toml',
  probeScript: 'shadow-desktop/mirage-probe/run-probe.ps1',
  libRs: 'shadow-desktop/src-tauri/src/lib.rs',
  ts: 'shadow-desktop/src/lib/mirageAvatar.ts',
  comp: 'shadow-desktop/src/components/chat/MirageAvatarDialog.tsx',
  zh: 'shadow-desktop/src/i18n/zh-CN.json',
  en: 'shadow-desktop/src/i18n/en-US.json',
  conf: 'shadow-desktop/src-tauri/tauri.conf.json',
  avatarManifest: 'scripts/avatar-bundled-assets.json',
  fetcher: 'scripts/fetch-bundled-models.mjs',
  petRust: 'shadow-desktop/src-tauri/src/pet_window.rs',
  petTs: 'shadow-desktop/src/components/pet/PetSurface.tsx',
  mainTs: 'shadow-desktop/src/main.tsx',
  capPet: 'shadow-desktop/src-tauri/capabilities/pet.json',
  tauriConf: 'shadow-desktop/src-tauri/tauri.conf.json',
  layoutTs: 'shadow-desktop/src/components/Layout.tsx',
  hookTs: 'shadow-desktop/src/lib/useAvatarFrames.ts',
  convoTs: 'shadow-desktop/src/pages/ConversationPage.tsx',
  transcribeTs: 'shadow-desktop/src/lib/voiceTranscribe.ts',
  motionRust: 'shadow-desktop/src-tauri/src/mirage_motion_library.rs',
  motionRustCore: 'shadow-desktop/src-tauri/src/mirage_motion_library_core.rs',
  motionTs: 'shadow-desktop/src/lib/motionLibrary.ts',
  motionPageTs: 'shadow-desktop/src/pages/MotionLibraryPage.tsx',
  appTs: 'shadow-desktop/src/App.tsx',
  settingsTs: 'shadow-desktop/src/pages/SettingsPage.tsx',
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
