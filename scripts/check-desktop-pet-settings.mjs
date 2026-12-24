#!/usr/bin/env node
/**
 * 桌面端**桌宠设置**那一格 —— 「**默认关闭／开关／大小／帧率（默认 60）／游戏模式**」的守门人。
 * ============================================================================
 *
 * ## 这一道钉的是什么
 *
 * 用户逐字（2026-12-25）：「让虚拟形象（桌宠）在桌面端可控：**默认关闭**、
 * 可在系统设置里**开关**、可调**桌宠大小**与**帧率（默认 60）**，
 * **进入游戏模式时隐藏桌宠**；每项都要落到**真实生效路径**并给出可核读数」。
 *
 * ⚠️ **它钉的是「真实生效路径」，不是「界面上有那几个控件」** ——
 *   ❶ **默认关闭**（新装与升级后首次启动都不显示桌宠窗）
 *   ❷ **三项持久化**（落在 config.json 的 `pet` 那一格，**前端不许存第二份**）
 *   ❸ **帧率全链**（设置值 → 前端帧泵 → Rust 动作步长 ⇒ ⇒ 前后端对齐）
 *   ❹ **大小**（等比缩放 ＋ 离屏按显示像素 **2 倍**）
 *   ❺ **游戏模式**（进入隐藏；退出后按「桌宠开关」恢复）
 *
 * ## 十四条判据
 *
 * R1 默认关闭（serde default 兜住 ⇒ ⇒ 升级路径也关）
 * ＋ R2 三项持久化在 config.json 那一格
 * ＋ R3 前端**不许**存第二份（localStorage ／ zustand persist）
 * ＋ R4 帧率默认 60（前端 17 ms ＝ round(1000/60) ＋ Rust 60）
 * ＋ R5 前后端对齐（Rust 步长 ＝ 前端名义间隔，**逐字相等**）
 * ＋ R6 帧泵**不许**写死间隔（不许 `setInterval` ⇒ ⇒ 必须由帧率算）
 * ＋ R7 帧率真的落到了泵（store → `setAvatarFrameRate`）
 * ＋ R8 动作步长跟着帧间隔走（`set_frame_interval`）
 * ＋ R9 离屏 ＝ 显示 × 2（每一档大小都成立）
 * ＋ R10 窗口尺寸与离屏尺寸**同一个比例源**（⇒ ⇒ 不拉伸变形）
 * ＋ R11 游戏模式压过开关（进入隐藏／退出按开关恢复）
 * ＋ R12 启动时**按设置**决定显隐（默认关 ⇒ ⇒ 首次启动不弹）
 * ＋ R13 三项都在设置页（开关／大小／帧率）＋ 文案齐全
 * ＋ R14 控件走 **astryx 现成原语**（不手搓、不加依赖）。
 *
 * ## 用法
 *
 *   node scripts/check-desktop-pet-settings.mjs              # 判
 *   node scripts/check-desktop-pet-settings.mjs --self-test  # 判据自检（变异探针）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（源没读全 ⇒ ≠ 没问题）。
 *
 * ⚠️ **自检用的是「对真实源码做变异」** —— 合成夹具会与真实实现漂
 *    ⇒ ⇒ 变异探针直接改真源码的某一句 ⇒ ⇒ 那一格判据必须当场红。
 */

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const NL = String.fromCharCode(10);

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 14;

/** 出现次数（纯字符串计数）。 */
export function hits(src, needle) {
  if (!needle || !src) return 0;
  return src.split(needle).length - 1;
}

/** 取某个 Rust 函数那一段（从 `fn <name>` 到下一个顶格 `}`）。 */
export function fnBlock(src, needle) {
  if (!src) return '';
  const at = src.indexOf(needle);
  if (at < 0) return '';
  const rest = src.slice(at);
  const end = rest.indexOf(NL + '}');
  return end < 0 ? rest : rest.slice(0, end);
}

/** 从 `export const FRAME_INTERVAL_MS = N;` 里读出那个数字。 */
export function readFrontendInterval(src) {
  const m = /export const FRAME_INTERVAL_MS\s*=\s*(\d+)/.exec(src || '');
  return m ? Number(m[1]) : null;
}

/** 从 `pub const NATURAL_STEP_MS: u32 = N;` 里读出那个数字。 */
export function readRustStep(src) {
  const m = /pub const NATURAL_STEP_MS:\s*u32\s*=\s*(\d+)/.exec(src || '');
  return m ? Number(m[1]) : null;
}

/** 从 `pub const DEFAULT_FPS: u32 = N;` 里读出那个数字。 */
export function readRustFps(src) {
  const m = /pub const DEFAULT_FPS:\s*u32\s*=\s*(\d+)/.exec(src || '');
  return m ? Number(m[1]) : null;
}

/** 判据本体。 */
export function evaluate(sources) {
  const findings = [];
  const add = (rule, file, detail) => findings.push({ rule, file, detail });

  const petSettings = sources.petSettings || '';
  const cfgManager = sources.cfgManager || '';
  const petWindow = sources.petWindow || '';
  const core = sources.core || '';
  const libRs = sources.libRs || '';
  const avatarTs = sources.avatarTs || '';
  const petSettingsTs = sources.petSettingsTs || '';
  const petStore = sources.petStore || '';
  const card = sources.card || '';
  const settingsPage = sources.settingsPage || '';
  const switchUi = sources.switchUi || '';
  const sliderUi = sources.sliderUi || '';

  // —— R1 —— 默认关闭（**新装与升级**都关）
  if (!/fn pet_enabled_default\(\) -> bool\s*\{\s*false\s*\}/.test(petSettings)) {
    add('R1', 'shadow-desktop/src-tauri/src/pet_settings.rs',
      '桌宠的默认值不是「关」⇒ ⇒ 新装后首次启动就会弹出桌宠窗');
  }
  if (!/#\[serde\(default\)\]\s*pub pet: PetConfig,/.test(cfgManager)) {
    add('R1', 'shadow-desktop/src-tauri/src/config_manager.rs',
      'config.json 的 pet 那一格没有 serde default ⇒ ⇒ 老用户的配置反序列化失败 ⇒ ⇒ 桌宠那一格不存在（升级路径判不了）');
  }

  // —— R2 —— 三项持久化在 config.json 那一格
  for (const need of [
    'pub pet: PetConfig,',
    'pub fn update_pet_config',
    'pub async fn get_pet_config',
    'pub async fn save_pet_config',
    'pub async fn toggle_pet_enabled',
  ]) {
    if (!cfgManager.includes(need)) {
      add('R2', 'shadow-desktop/src-tauri/src/config_manager.rs',
        'config_manager.rs 里没有 ' + need + ' ⇒ ⇒ 桌宠那一格没有落盘路径');
      break;
    }
  }

  // —— R3 —— 前端**不许**存第二份
  if (petSettingsTs.includes('localStorage.') || petStore.includes('localStorage.')) {
    add('R3', 'shadow-desktop/src/lib/petSettings.ts',
      '前端自己存了一份桌宠设置（localStorage）⇒ ⇒ 与 config.json 那份会漂（两把尺）');
  }
  if (petStore.includes("zustand/middleware")) {
    add('R3', 'shadow-desktop/src/stores/petSettingsStore.ts',
      '桌宠设置走了 zustand persist ⇒ ⇒ 落盘到浏览器本地 ⇒ ⇒ 与 config.json 那份会漂');
  }

  // —— R4 —— 帧率默认 60（前端 17 ms ＋ Rust 60）
  const frontendInterval = readFrontendInterval(avatarTs);
  const rustFps = readRustFps(petSettings);
  if (frontendInterval === null || frontendInterval !== Math.round(1000 / 60)) {
    add('R4', 'shadow-desktop/src/lib/mirageAvatar.ts',
      '前端的帧间隔不是 round(1000/60) ＝ 17 ms（读到 ' + frontendInterval + '）⇒ ⇒ 帧率默认不是 60');
  }
  if (rustFps !== 60) {
    add('R4', 'shadow-desktop/src-tauri/src/pet_settings.rs',
      'Rust 侧的默认帧率不是 60（读到 ' + rustFps + '）⇒ ⇒ 两端默认值不一致');
  }

  // —— R5 —— 前后端对齐（逐字相等）
  const rustStep = readRustStep(core);
  if (frontendInterval === null || rustStep !== frontendInterval) {
    add('R5', 'shadow-desktop/src-tauri/src/mirage_avatar_core.rs',
      'Rust 的动作步长（' + rustStep + ' ms）与前端的帧间隔（' + frontendInterval + ' ms）不相等 ⇒ ⇒ 动作的速度会被帧间隔错开');
  }

  // —— R6 —— 帧泵**不许**写死间隔
  if (avatarTs.includes('window.setInterval(')) {
    add('R6', 'shadow-desktop/src/lib/mirageAvatar.ts',
      '帧泵还在用 setInterval ⇒ ⇒ 间隔是写死的 ⇒ ⇒ 改设置不生效（只改 UI 数字）');
  }
  if (!avatarTs.includes('frameIntervalMs') || !avatarTs.includes('export function setAvatarFrameRate')) {
    add('R6', 'shadow-desktop/src/lib/mirageAvatar.ts',
      '帧泵没有「当前间隔」这一格（或没有 setAvatarFrameRate）⇒ ⇒ 帧率设置落不到泵上');
  }

  // —— R7 —— 帧率真的落到了泵
  if (!petStore.includes('setAvatarFrameRate') || !/setAvatarFrameRate\(settings\.fps\)/.test(petStore)) {
    add('R7', 'shadow-desktop/src/stores/petSettingsStore.ts',
      '设置那一侧没有把帧率落进帧泵 ⇒ ⇒ 改了帧率只是改了数字（失败长得像成功）');
  }

  // —— R8 —— 动作步长跟着帧间隔走
  for (const need of [
    'pub fn set_frame_interval',
    'set_motion_step(self.step_ms)',
    'set_idle_step(self.step_ms)',
  ]) {
    if (!core.includes(need)) {
      add('R8', 'shadow-desktop/src-tauri/src/mirage_avatar_core.rs',
        '动作层没有跟着帧间隔走（缺 ' + need + '）⇒ ⇒ 帧率改了，动作的采样点密度不变');
      break;
    }
  }

  // —— R9 —— 离屏 ＝ 显示 × 2
  const frameFor = fnBlock(petSettings, 'pub fn frame_size_for');
  const doubles = (frameFor.match(/\* 2\.0/g) || []).length;
  if (!frameFor.includes('display_size_for') || doubles < 2) {
    add('R9', 'shadow-desktop/src-tauri/src/pet_settings.rs',
      '离屏尺寸没有按「显示像素 × 2」算（×2 出现 ' + doubles + ' 次）⇒ ⇒ 超采样那一格破了');
  }

  // —— R10 —— 窗口尺寸与离屏尺寸**同一个比例源**（不拉伸）
  if (!petWindow.includes('pet_settings::display_size_px')) {
    add('R10', 'shadow-desktop/src-tauri/src/pet_window.rs',
      '桌宠窗的尺寸没有取设置那一格 ⇒ ⇒ 窗口与离屏各算各的 ⇒ ⇒ 形象会被拉变形');
  }
  if (!petSettings.includes('pub fn display_size_for')) {
    add('R10', 'shadow-desktop/src-tauri/src/pet_settings.rs',
      '显示尺寸那一格不见了 ⇒ ⇒ 比例没有单一出处');
  }

  // —— R11 —— 游戏模式压过开关
  if (!/pub fn visible_for\(enabled: bool, game_mode: bool\)/.test(petSettings)
    || !/enabled && !game_mode/.test(petSettings)) {
    add('R11', 'shadow-desktop/src-tauri/src/pet_settings.rs',
      '游戏模式的显隐口径不是「开关 ＆ 非游戏模式」⇒ ⇒ 进入游戏模式不一定隐藏桌宠');
  }
  if (!libRs.includes('"game" =>')) {
    add('R11', 'shadow-desktop/src-tauri/src/lib.rs',
      '托盘里没有「游戏模式」那一项 ⇒ ⇒ 没有进游戏模式的入口');
  }
  if (!card.includes('pet-switch-game-mode')) {
    add('R11', 'shadow-desktop/src/components/settings/PetSettingsCard.tsx',
      '设置页没有游戏模式那一格 ⇒ ⇒ 用户进不了游戏模式');
  }

  // —— R12 —— 启动时**按设置**决定显隐
  if (!libRs.includes('pet_settings::effective_visible()')) {
    add('R12', 'shadow-desktop/src-tauri/src/lib.rs',
      '启动路径没有按设置判 ⇒ ⇒ 默认关闭那一格破了（新装/升级后首次启动仍会弹桌宠）');
  }
  if (!libRs.includes('pet_window::open_pet(app.handle())')) {
    add('R12', 'shadow-desktop/src-tauri/src/lib.rs',
      '启动路径里没有「叫起床宠」那一格 ⇒ ⇒ 用户开了开关也等不到它');
  }

  // —— R13 —— 三项都在设置页
  if (!settingsPage.includes('<PetSettingsCard />')) {
    add('R13', 'shadow-desktop/src/pages/SettingsPage.tsx',
      '设置页没有挂桌宠设置那一卡 ⇒ ⇒ 用户找不到这三项');
  }
  for (const need of ['pet-switch-enabled', 'pet-slider-size', 'pet-slider-fps']) {
    if (!card.includes(need)) {
      add('R13', 'shadow-desktop/src/components/settings/PetSettingsCard.tsx',
        '桌宠设置卡里没有 ' + need + ' ⇒ ⇒ 三项不齐');
      break;
    }
  }

  // —— R14 —— 控件走 astryx 现成原语
  if (!switchUi.includes('@astryxdesign/core/Switch')) {
    add('R14', 'shadow-desktop/src/components/ui/switch.tsx',
      '开关没有走 astryx 的 Switch ⇒ ⇒ 手搓了一个（不许）');
  }
  if (!sliderUi.includes('@astryxdesign/core/Slider')) {
    add('R14', 'shadow-desktop/src/components/ui/slider.tsx',
      '滑杆没有走 astryx 的 Slider ⇒ ⇒ 手搓了一个（不许）');
  }

  return findings;
}

const READS = [
  ['petSettings', 'shadow-desktop/src-tauri/src/pet_settings.rs', join(REPO_ROOT, 'shadow-desktop', 'src-tauri', 'src', 'pet_settings.rs')],
  ['cfgManager', 'shadow-desktop/src-tauri/src/config_manager.rs', join(REPO_ROOT, 'shadow-desktop', 'src-tauri', 'src', 'config_manager.rs')],
  ['petWindow', 'shadow-desktop/src-tauri/src/pet_window.rs', join(REPO_ROOT, 'shadow-desktop', 'src-tauri', 'src', 'pet_window.rs')],
  ['core', 'shadow-desktop/src-tauri/src/mirage_avatar_core.rs', join(REPO_ROOT, 'shadow-desktop', 'src-tauri', 'src', 'mirage_avatar_core.rs')],
  ['libRs', 'shadow-desktop/src-tauri/src/lib.rs', join(REPO_ROOT, 'shadow-desktop', 'src-tauri', 'src', 'lib.rs')],
  ['avatarTs', 'shadow-desktop/src/lib/mirageAvatar.ts', join(REPO_ROOT, 'shadow-desktop', 'src', 'lib', 'mirageAvatar.ts')],
  ['petSettingsTs', 'shadow-desktop/src/lib/petSettings.ts', join(REPO_ROOT, 'shadow-desktop', 'src', 'lib', 'petSettings.ts')],
  ['petStore', 'shadow-desktop/src/stores/petSettingsStore.ts', join(REPO_ROOT, 'shadow-desktop', 'src', 'stores', 'petSettingsStore.ts')],
  ['card', 'shadow-desktop/src/components/settings/PetSettingsCard.tsx', join(REPO_ROOT, 'shadow-desktop', 'src', 'components', 'settings', 'PetSettingsCard.tsx')],
  ['settingsPage', 'shadow-desktop/src/pages/SettingsPage.tsx', join(REPO_ROOT, 'shadow-desktop', 'src', 'pages', 'SettingsPage.tsx')],
  ['switchUi', 'shadow-desktop/src/components/ui/switch.tsx', join(REPO_ROOT, 'shadow-desktop', 'src', 'components', 'ui', 'switch.tsx')],
  ['sliderUi', 'shadow-desktop/src/components/ui/slider.tsx', join(REPO_ROOT, 'shadow-desktop', 'src', 'components', 'ui', 'slider.tsx')],
];

function loadSources() {
  const missing = [];
  const sources = {};
  for (const row of READS) {
    if (!existsSync(row[2])) {
      missing.push(row[2]);
      continue;
    }
    // ⚠️ **行尾归一** —— Windows 工作树检出成 CRLF、Linux CI 是 LF
    //    ⇒ ⇒ 判据不许平台相关（同一句坏法在两台机器上结论相反＝假绿/假红）。
    sources[row[0]] = readFileSync(row[2], 'utf8').replace(/\r\n/g, '\n');
  }
  return { sources, missing };
}

function main() {
  const { sources, missing } = loadSources();
  if (missing.length > 0) {
    console.error('❌ 判不了：这些源没读全 ⇒ ⇒ 这一格**没验成**（≠ 没问题）');
    for (const m of missing) console.error('   · ' + m);
    process.exit(2);
  }
  const findings = evaluate(sources);
  const broken = new Set(findings.map((f) => f.rule));
  const passed = RULE_COUNT - broken.size;
  if (findings.length === 0) {
    console.log('✅ 桌宠设置那一格：默认关闭 ＋ 三项持久化 ＋ 帧率全链 ＋ 大小 2 倍 ＋ 游戏模式 —— ' + passed + '/' + RULE_COUNT + ' 条判据全过');
    console.log('   · R1 默认关闭（serde default ⇒ 升级路径也关）＋ R2 三项落在 config.json ＋ R3 前端不许存第二份');
    console.log('   · R4 帧率默认 60 ＋ R5 前后端步长对齐 ＋ R6 帧泵不许写死 ＋ R7 帧率落泵 ＋ R8 动作步长跟帧间隔');
    console.log('   · R9 离屏 ＝ 显示 × 2 ＋ R10 同一个比例源（不拉伸）＋ R11 游戏模式压过开关');
    console.log('   · R12 启动按设置 ＋ R13 三项都在设置页 ＋ R14 控件走 astryx');
    process.exit(0);
  }
  console.error('❌ 桌宠设置那一格 —— ' + passed + '/' + RULE_COUNT + ' 条判据全过');
  for (const f of findings) {
    console.error('   · [' + f.rule + '] ' + f.file + ' ⇒ ⇒ ' + f.detail);
  }
  process.exit(1);
}

/**
 * 自检：**对真实源码做变异** ⇒ ⇒ 每一格判据都要在自己的坏法上当场红。
 */
function selfTest() {
  const { sources, missing } = loadSources();
  if (missing.length > 0) {
    console.error('❌ 判不了：这些源没读全 ⇒ ⇒ 自检跑不起来');
    for (const m of missing) console.error('   · ' + m);
    process.exit(2);
  }
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const mutate = (fn) => {
    const c = clone(sources);
    fn(c);
    return c;
  };

  const broken = [
    ['R1', '默认改成开', mutate((c) => {
      c.petSettings = c.petSettings.replace(
        'fn pet_enabled_default() -> bool {' + NL + '    false',
        'fn pet_enabled_default() -> bool {' + NL + '    true',
      );
    })],
    ['R1', '老配置不再兜默认值', mutate((c) => {
      c.cfgManager = c.cfgManager.replace('    #[serde(default)]' + NL + '    pub pet: PetConfig,', '    pub pet: PetConfig,');
    })],
    ['R2', '不落盘了', mutate((c) => {
      c.cfgManager = c.cfgManager.replace('pub async fn save_pet_config', 'pub async fn put_pet_config');
    })],
    ['R3', '前端存了第二份', mutate((c) => {
      c.petSettingsTs = c.petSettingsTs + NL + 'localStorage.setItem("pet", "1");';
    })],
    ['R4', '帧率退回 20 fps', mutate((c) => {
      c.avatarTs = c.avatarTs.replace('export const FRAME_INTERVAL_MS = 17;', 'export const FRAME_INTERVAL_MS = 50;');
    })],
    ['R5', 'Rust 那一侧步长漂了', mutate((c) => {
      c.core = c.core.replace('pub const NATURAL_STEP_MS: u32 = 17;', 'pub const NATURAL_STEP_MS: u32 = 50;');
    })],
    ['R6', '帧泵写死间隔了', mutate((c) => {
      c.avatarTs = c.avatarTs.replaceAll('frameIntervalMs', 'FRAME_INTERVAL_MS');
    })],
    ['R7', '帧率不落泵了', mutate((c) => {
      c.petStore = c.petStore.replace('setAvatarFrameRate(settings.fps);', '');
    })],
    ['R8', '步长不跟帧间隔走', mutate((c) => {
      c.core = c.core.replace('set_motion_step(self.step_ms)', 'set_motion_step(NATURAL_STEP_MS)');
    })],
    ['R9', '离屏不是显示的 2 倍', mutate((c) => {
      c.petSettings = c.petSettings.replace('* 2.0', '* 1.0');
    })],
    ['R10', '窗口尺寸写死了', mutate((c) => {
      c.petWindow = c.petWindow.replace('pet_settings::display_size_px()', '(270.0, 480.0)');
    })],
    ['R11', '游戏模式不压开关', mutate((c) => {
      c.petSettings = c.petSettings.replace('enabled && !game_mode', 'enabled');
    })],
    ['R11', '托盘没有游戏模式那一项', mutate((c) => {
      c.libRs = c.libRs.replace('"game" =>', '"game_mode_OFF" =>');
    })],
    ['R12', '启动不按设置了', mutate((c) => {
      c.libRs = c.libRs.replace('if pet_settings::effective_visible() {', 'if true {');
    })],
    ['R13', '设置页没挂那一卡', mutate((c) => {
      c.settingsPage = c.settingsPage.replace('<PetSettingsCard />', '');
    })],
    ['R14', '开关手搓了', mutate((c) => {
      c.switchUi = c.switchUi.replace("@astryxdesign/core/Switch", './handmade');
    })],
  ];

  let total = 0;
  let failed = 0;
  const check = (name, cond) => {
    total += 1;
    if (!cond) failed += 1;
    console.log((cond ? '  [PASS] ' : '  [FAIL] ') + name);
  };

  const goodFindings = evaluate(sources);
  check('真源码 ⇒ 零条发现', goodFindings.length === 0);
  for (const f of goodFindings) {
    console.log('    · [误红] [' + f.rule + '] ' + f.file + ' ⇒ ⇒ ' + f.detail);
  }
  for (const bad of broken) {
    const found = evaluate(bad[2]);
    const hit = found.some((f) => f.rule === bad[0]);
    check('坏法「' + bad[1] + '」⇒ [' + bad[0] + '] 必红', hit && found.length > 0);
  }

  console.log('自检：' + (total - failed) + '/' + total + ' 条通过');
  if (failed > 0) {
    console.error('❌ 判据自检没过 ⇒ ⇒ 这道闸自己坏了');
    process.exit(1);
  }
  process.exit(0);
}

const argv = process.argv.slice(2);
if (argv.includes('--self-test')) selfTest();
else if (argv.length > 0) {
  console.error('未知参数：' + argv.join(' '));
  process.exit(2);
} else main();
