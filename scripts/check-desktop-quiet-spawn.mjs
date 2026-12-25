#!/usr/bin/env node
/**
 * 「桌面端子进程不许弹黑窗」闸 —— 桌面端**每一个 spawn 点**都必须走
 * `quiet_process`（Windows 下 CREATE_NO_WINDOW）这一道源码级闸。
 * ============================================================================
 *
 * ## 为什么要有这道闸
 *
 * 2026-12-25 真机实测（装机版 shadow-desktop.exe 611,245,056 B）：
 * 桌面端**启动瞬间弹三扇黑窗** ⇒ ⇒ 逐扇归因 ⇒ ⇒ 三扇全是
 * `nvidia-smi.exe`（**控制台子系统**程序）⇒ ⇒ 根因＝「控制台程序被裸起」。
 *
 * ⚠⚠️ **2026-12-20 那把刀已经做过一次**（`quiet_process.rs` 入库，
 *   当时定位到三处：读网卡列表／默认路由别名／SSID）⇒ ⇒ 但那一族后来
 *   **改成了原生 API**（`lan_shared::net_native`）⇒ ⇒ 而
 *   `vr_glasses.rs` 里的 `taskkill` **漏了** ⇒ ⇒ 这一刀把它收口，
 *   并**把纪律钉住**：桌面端 crate 里**不再许有裸 spawn 点**。
 *
 * ## 这一闸钉什么（六条）
 *
 *   C1  **收口** —— `shadow-desktop/src-tauri/src/**` 下（除
 *       `quiet_process.rs` 本身）**零** `Command::new(` ／
 *       `tokio::process::Command::new(` ⇒ ⇒ 每一个 spawn 点都得经封装；
 *   C2  **旗标** —— `quiet_process.rs` 里 CREATE_NO_WINDOW ＝ `0x0800_0000`；
 *   C3  **两个入口都在** —— `std_command` ＋ `tokio_command`；
 *   C4  **封装在位** —— `lib.rs` 挂了 `mod quiet_process;`；
 *   C5  **不许靠全路径蒙混** —— 凡是调封装的文件必须 `use crate::quiet_process;`；
 *   C6  **那处漏网的** —— `vr_glasses.rs` 的 `taskkill` 必须经封装。
 *
 * ## ⚠ 这一层是**兜底**，不是首选处置（2026-12-25 用户逐字定的口径）
 *
 *   ① 能用**原生 API** 拿到结果的 ⇒ ⇒ 直接换掉外部命令；
 *   ② 实在要跑命令 ⇒ ⇒ 优先找**跨平台依赖库**；
 *   ③ 以上都不成立 ⇒ ⇒ 才收口到 `quiet_process`（Windows 无窗口旗标）。
 *
 * ⚠ **Windows 专有的硬编码不许当唯一出路** —— 桌面端要兼容
 *    macOS／Linux／Windows ⇒ ⇒ 本闸**不许**逼着 Linux／macOS 走 Windows 专有分支
 *    ⇒ ⇒ `quiet_process` 在非 Windows 面上是**零旗标**的原样命令。
 *
 * ## 判据为什么几乎不用正则
 *
 * ⚠ **正则会随代码重排而失配** ⇒ ⇒ 失配的后果是「没判到」⇒ ⇒ 那**长得像通过**
 * ⇒ ⇒ 凡是能写成「包含某个字符串」的判据，一律写成字符串包含。
 *
 * ## 退出码
 *
 * - 0：绿；- 1：红（有违规）；- 2：**源没读全** ⇒ ⇒ 「没红」不等于「没问题」。
 *
 * ## 用法
 *
 *     node scripts/check-desktop-quiet-spawn.mjs
 *     node scripts/check-desktop-quiet-spawn.mjs --self-test
 */
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');
const SRC = join(REPO, 'shadow-desktop', 'src-tauri', 'src');

/** 唯一允许出现裸 spawn 点的那一份（封装本身）。 */
export const WRAPPER = 'quiet_process.rs';

/** 逐行扫出「裸 spawn 点」的行（注释行不算 —— 注释里的 `Command::new(` 只是话）。 */
export function rawSpawnLines(text) {
  const out = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trimStart();
    if (t.startsWith('//') || t.startsWith('*')) continue;
    if (t.includes('Command::new(')) out.push({ line: i + 1, text: lines[i] });
  }
  return out;
}

/**
 * 判据 —— **纯函数**（吃源文件表 ⇒ ⇒ 自检可以喂退化副本）。
 *
 * @param {Record<string,string>} files 文件名 → 源码正文（键是相对 `src/` 的路径）
 * @returns {{errors: string[], total: number, passed: number}}
 */
export function judge(files) {
  const v = [];
  let total = 0;
  let passed = 0;
  const need = (cond, msg) => {
    total += 1;
    if (cond) passed += 1;
    else v.push(msg);
    return !!cond;
  };

  const quiet = files[WRAPPER] ?? '';
  const libRs = files['lib.rs'] ?? '';

  // ── ⓪ 源读到了没（「没红」不等于「没问题」）──
  need(
    Object.keys(files).length > 0,
    '读不到桌面端源文件（src/ 下零 .rs）⇒ ⇒ 这一段根本没被判定'
  );
  need(quiet.length > 0, '读不到源：quiet_process.rs ⇒ ⇒ 封装本身没被判');
  need(libRs.length > 0, '读不到源：lib.rs ⇒ ⇒ 「封装在不在」没被判');

  // ── C1 收口：除封装本身外零裸 spawn 点 ──
  const offenders = [];
  for (const [name, text] of Object.entries(files)) {
    if (name === WRAPPER) continue;
    for (const hit of rawSpawnLines(text)) {
      offenders.push(name + ':' + hit.line + '  ' + hit.text.trim());
    }
  }
  need(
    offenders.length === 0,
    '桌面端 crate 里的 spawn 点必须走 quiet_process（Windows 下无窗口）⇒ ⇒ 下列行直接起了进程：\n  ' +
      offenders.join('\n  ')
  );

  // ── C2 旗标值钉死 ──
  need(
    quiet.includes('CREATE_NO_WINDOW'),
    'quiet_process.rs 里必须有 CREATE_NO_WINDOW ⇒ ⇒ 封装没有那个旗标'
  );
  need(
    quiet.includes('0x0800_0000'),
    'quiet_process.rs 里 CREATE_NO_WINDOW 的值必须是 0x0800_0000 ⇒ ⇒ 不再是「不给子进程分配控制台」那个旗标'
  );

  // ── C3 两个入口都在 ──
  need(
    quiet.includes('pub fn std_command('),
    'quiet_process.rs 必须提供 std_command（同步那族）'
  );
  need(
    quiet.includes('pub fn tokio_command('),
    'quiet_process.rs 必须提供 tokio_command（异步那族）'
  );

  // ── C4 封装挂在 crate 上 ──
  need(
    libRs.includes('mod quiet_process;'),
    'lib.rs 必须挂上 `mod quiet_process;` ⇒ ⇒ 封装不在位 ⇒ ⇒ 收口无处可收'
  );

  // ── C5 不许靠全路径蒙混（每个调用点都要 import）──
  const noImport = [];
  for (const [name, text] of Object.entries(files)) {
    if (name === WRAPPER) continue;
    const uses =
      text.includes('quiet_process::std_command(') ||
      text.includes('quiet_process::tokio_command(');
    if (uses && !text.includes('use crate::quiet_process;')) {
      noImport.push(name);
    }
  }
  need(
    noImport.length === 0,
    '调用封装的文件必须 use crate::quiet_process; ⇒ ⇒ 下列文件靠全路径蒙混：' +
      noImport.join('、')
  );

  // ── C6 那处漏网的（taskkill）必须经封装 ──
  const vr = files['vr_glasses.rs'] ?? '';
  need(
    vr.includes('quiet_process::std_command("taskkill")'),
    'vr_glasses.rs 的 taskkill 必须经 quiet_process（它是控制台子系统程序 ⇒ ⇒ 裸起就是一扇黑框）'
  );

  return { errors: v, total, passed };
}

/** 读桌面端 src/ 下的全部 .rs（递归）⇒ ⇒ 相对 `src/` 的路径 → 正文。 */
export function readSources() {
  const files = {};
  const walk = (dir) => {
    for (const e of readdirSync(dir)) {
      const p = join(dir, e);
      const st = statSync(p);
      if (st.isDirectory()) walk(p);
      else if (e.endsWith('.rs')) files[e] = readFileSync(p, 'utf8');
    }
  };
  if (!existsSync(SRC)) return { files, ok: false };
  walk(SRC);
  return { files, ok: Object.keys(files).length > 0 };
}

/** 自检 —— 合成夹具 ⇒ ⇒ 尺子自己没坏。 */
function selfTest() {
  const good = {
    'lib.rs': 'mod quiet_process;\nmod vr_glasses;\n',
    [WRAPPER]:
      'pub const CREATE_NO_WINDOW: u32 = 0x0800_0000;\n' +
      'pub fn std_command(p: &str) -> std::process::Command { todo!() }\n' +
      'pub fn tokio_command(p: &str) -> tokio::process::Command { todo!() }\n',
    'vr_glasses.rs':
      'use crate::quiet_process;\nfn stop() {\n  let _ = quiet_process::std_command("taskkill").args(["/IM"]).output();\n}\n',
  };
  const cases = [];
  const add = (name, run) => cases.push({ name, run });
  const with_ = (patch) => judge(Object.assign({}, good, patch));

  add('齐全 ⇒ ⇒ 零 error', () => judge(good).errors.length === 0);
  add('裸 spawn 点 ⇒ ⇒ 红（C1）', () => {
    const v = with_({
      'vr_glasses.rs': good['vr_glasses.rs'] + 'let _ = std::process::Command::new("taskkill");\n',
    });
    return v.errors.some((e) => e.includes('必须走 quiet_process'));
  });
  add('裸 spawn 点（tokio 形态）⇒ ⇒ 红（C1）', () => {
    const v = with_({
      'worktree_manager.rs':
        'use crate::quiet_process;\nlet _ = tokio::process::Command::new("git").spawn();\n',
    });
    return v.errors.some((e) => e.includes('必须走 quiet_process'));
  });
  add('旗标值被改 ⇒ ⇒ 红（C2）', () => {
    const v = with_({ [WRAPPER]: good[WRAPPER].replace('0x0800_0000', '0x0000_0001') });
    return v.errors.some((e) => e.includes('0x0800_0000'));
  });
  add('少了 tokio 入口 ⇒ ⇒ 红（C3）', () => {
    const v = with_({ [WRAPPER]: good[WRAPPER].replace('pub fn tokio_command(', 'pub fn tokio_command_gone(') });
    return v.errors.some((e) => e.includes('tokio_command'));
  });
  add('封装没挂 crate ⇒ ⇒ 红（C4）', () => {
    const v = with_({ 'lib.rs': 'mod vr_glasses;\n' });
    return v.errors.some((e) => e.includes('mod quiet_process;'));
  });
  add('靠全路径蒙混（少 import）⇒ ⇒ 红（C5）', () => {
    const v = with_({
      'vr_glasses.rs': good['vr_glasses.rs'].replace('use crate::quiet_process;\n', ''),
    });
    return v.errors.some((e) => e.includes('use crate::quiet_process;'));
  });
  add('taskkill 退回裸起 ⇒ ⇒ 红（C6 ＋ C1）', () => {
    const v = with_({
      'vr_glasses.rs':
        'use crate::quiet_process;\nfn stop() {\n  let _ = std::process::Command::new("taskkill").output();\n}\n',
    });
    return v.errors.some((e) => e.includes('taskkill 必须经 quiet_process'));
  });
  add('源没读全 ⇒ ⇒ 红（不是「没红」）', () => {
    const v = judge({});
    return v.errors.some((e) => e.includes('读不到源'));
  });

  let ok = 0;
  for (const c of cases) {
    let pass = false;
    try {
      pass = !!c.run();
    } catch {
      pass = false;
    }
    if (pass) ok += 1;
    console.log((pass ? '  ✅ ' : '  ❌ ') + c.name);
  }
  console.log('自检：' + ok + '/' + cases.length);
  process.exit(ok === cases.length ? 0 : 1);
}

if (process.argv.includes('--self-test')) {
  selfTest();
} else {
  const { files, ok } = readSources();
  if (!ok) {
    console.error('❌ 读不到桌面端源文件（' + relative(REPO, SRC) + '）⇒ ⇒ 判不了');
    process.exit(2);
  }
  const r = judge(files);
  for (const e of r.errors) console.error('❌ ' + e);
  const spawnFiles = Object.keys(files).filter((n) => n !== WRAPPER).length;
  console.log(
    '判据 ' + r.passed + '/' + r.total +
      ' ｜ 桌面端 src/*.rs ' + spawnFiles + ' 份（' + WRAPPER + ' ＝ 唯一允许的裸 spawn 点）' +
      ' ｜ 违规 ' + r.errors.length
  );
  process.exit(r.errors.length === 0 ? 0 : 1);
}
