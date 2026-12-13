#!/usr/bin/env node
/**
 * 大脑仓「裸 `HOME` 回落」—— **产物级**一致性守卫（2026-12-13）。
 *
 * ## 为什么要有这个闸
 *
 * 用户逐字：「把大脑仓那 6 处裸 `HOME` 回落改掉」。
 *
 * ⚠️ **为什么「改掉了」本身不够**：大脑原来用
 * `std::env::var("HOME").unwrap_or_else(|_| ".")` ⇒ ⇒ **Windows 上通常
 * 根本没有 `HOME`** ⇒ ⇒ 回落成 `"."` ⇒ ⇒ 路径变成**相对进程工作目录**
 * ⇒ ⇒ 每次启动读一个**从未存在**的目录（桌面端「供应商信息空了」的真因；
 * 物证：`flow storage initialized at ./.local/share/shadow/flows`）。
 *
 * ⇒ ⇒ 所以这一族要守的是**两件事**，缺一不可：
 *   1. **那 6 处不许再有裸 `HOME`**（回落会回来）；
 *   2. **那 6 处必须真的用上跨平台 helper**（`dirs::home_dir()`）——
 *      否则「删掉裸 HOME」就变成了「不回落」⇒ ⇒ 路径变成 `None` ⇒ ⇒
 *      那个落点**直接没有**。
 *
 * ## 为什么是**闸**而不是只靠 Rust 单测
 *
 * ⚠️ 端脑仓的 **lib 测试目标本机编不过**（既有债：`Intent` 非穷尽匹配／
 * `CatalogEntry` 缺字段／`phase_a_e2e` 的 FlowError 类型不匹配）⇒ ⇒ 放在
 * Rust 单测里的话，**这条判据就跑不起来** ⇒ ⇒ 等于没写。
 * ⇒ ⇒ 所以做成**独立闸**（不依赖那个测试目标能否编出来）。
 *
 * ## 用法
 *
 *   node scripts/check-brain-home-fallback.mjs
 *   node scripts/check-brain-home-fallback.mjs --sibling=C:\...\encephalon
 *   node scripts/check-brain-home-fallback.mjs --self-test
 *
 * 退出码：0 ＝ 通过；1 ＝ 有阻断问题；2 ＝ 判不了（兄弟仓不在位）。
 */

import { readFileSync, existsSync, mkdirSync, writeFileSync, appendFileSync, rmSync, mkdtempSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { sibling } from './lib/sibling-repo.mjs';

function argValue(name) {
  const hit = process.argv.slice(2).find((a) => a.startsWith('--' + name + '='));
  return hit ? hit.slice(name.length + 3) : null;
}

const SELF = fileURLToPath(import.meta.url);
const ROOT = argValue('root') ? resolve(argValue('root')) : join(dirname(SELF), '..');
const SIBLING = argValue('sibling') ? resolve(argValue('sibling')) : sibling(ROOT, 'encephalon');

const line = '='.repeat(72);
console.log(line);
console.log('大脑仓 · 裸 HOME 回落 —— 一致性校验');
console.log(line);

let failed = 0;
let passed = 0;
const cannotJudge = [];
function fail(msg) {
  console.error('  ✗ ' + msg);
  failed++;
}
function warn(msg) {
  console.warn('  ! ' + msg);
}
function pass(msg) {
  passed += 1;
  console.log('  ✓ ' + msg);
}

/**
 * **那 6 处用户数据落点** —— 每个文件一个「落点」，文件里有几处就算几处。
 *
 * ⚠️ 「期望用哪个 helper」分两种：
 *   · `user_data_dir` ⇒ ⇒ `<home>/.local/share/shadow/...`（**与现存数据同一处**）
 *   · `home_dir`      ⇒ ⇒ `<home>/...`（那几处本来就在 home 下面）
 */
const SITES = [
  { file: 'src/api/mod.rs', what: 'providers.json', helper: /config::(?:user_data_dir|user_data_dir_or_warn|home_dir)\(/ },
  { file: 'src/boot.rs', what: 'identity 目录', helper: /config::(?:user_data_dir|user_data_dir_or_warn|home_dir)\(/ },
  { file: 'src/boot.rs', what: 'flows 目录', helper: /config::(?:user_data_dir|user_data_dir_or_warn|home_dir)\(/ },
  { file: 'src/surface.rs', what: 'model-defaults.json', helper: /config::(?:user_data_dir|user_data_dir_or_warn|home_dir)\(/ },
  { file: 'src/api/llm_configure.rs', what: 'llm-config.json', helper: /config::(?:user_data_dir|user_data_dir_or_warn|home_dir)\(/ },
  { file: 'src/api/system_status.rs', what: '日志目录', helper: /config::(?:user_data_dir|user_data_dir_or_warn|home_dir)\(/ },
];

/**
 * **已声明的族** —— 大脑仓工作树里允许出现的改动，**每一族必须有名义看守**。
 *
 * ⚠️ **为什么要有这一格**（2026-12-13 复核第 ⑤ 项）：上一轮那个工作树里
 * 除了「6 处裸 HOME」这一族，还塞进了「调试口 JNI 表面」那一族 ⇒ ⇒
 * **两族混在一起、只有一族有闸** ⇒ ⇒ 多出来的那族**无人看守** ⇒ ⇒
 * ⇒ ⇒ 治法＝**把改动面列成表**（文件 → 族 → 看守），并让闸**核这张表**：
 *    改动面里出现**表外的文件** ⇒ ⇒ 判红（那一族没人看守）。
 *
 * ⚠️ 一个文件可以属于**多个族**（`src/api/mod.rs` 既是 HOME 族，也是 JNI 族）。
 */
const FAMILIES = [
  {
    family: 'HOME 回落',
    watcher: 'scripts/check-brain-home-fallback.mjs',
    files: [
      'Cargo.lock',
      'Cargo.toml',
      'src/api/llm_configure.rs',
      'src/api/mod.rs',
      'src/api/system_status.rs',
      'src/boot.rs',
      'src/config/mod.rs',
      'src/surface.rs',
    ],
  },
  {
    family: '调试口 JNI 表面',
    watcher: 'scripts/check-jni-surface.mjs',
    files: [
      'scripts/jni-host-test/src/com/ibloc/shadow/EncephalonRuntime.java',
      'src/api/mod.rs',
      'src/mobile/jni.rs',
      'src/mobile/mod.rs',
      'src/surface.rs',
    ],
  },
];

const BARE_HOME = [/env::var\("HOME"\)/, /env::var_os\("HOME"\)/, /env::var\('HOME'\)/];

/**
 * **去掉注释**（块注释 ＋ 行注释）⇒ ⇒ 判据**只看代码**。
 *
 * ⚠️ **为什么必须去注释**（2026-12-13 真撞）：这几份文件里到处是「把旧
 * 写法抄在注释里」的说明（例：`旧代码 std::env::var("HOME")…`）⇒ ⇒ 若判据
 * 直接对**原文**找那个模式 ⇒ ⇒ **自己写的注释会把自己判红**（第一版就
 * 这么红的）⇒ ⇒ 「尺子咬到自己」也是错。
 *
 * 要躲开的三个坑：① 字符串里的 `//`（`"http://…"`）⇒ ⇒ 不能当行注释；
 * ② 原始字符串 `r#"…"#` 里的引号 ⇒ ⇒ 不能当普通字符串收尾；
 * ③ `::` 与 `://` 里的 `//` ⇒ ⇒ 那不是注释。
 */
function stripComments(src) {
  const ch = Array.from(src);
  let out = '';
  let i = 0;
  let inStr = false;
  let inBlock = false;
  while (i < ch.length) {
    const c = ch[i];
    const n = ch[i + 1] !== undefined ? ch[i + 1] : '\0';
    if (inBlock) {
      if (c === '*' && n === '/') {
        inBlock = false;
        i += 2;
        continue;
      }
      i += 1;
      continue;
    }
    if (inStr) {
      out += c;
      if (c === '\\') {
        if (ch[i + 1] !== undefined) out += ch[i + 1];
        i += 2;
        continue;
      }
      if (c === '"') inStr = false;
      i += 1;
      continue;
    }
    if (c === 'r') {
      let j = i + 1;
      let hashes = 0;
      while (ch[j] === '#') {
        hashes += 1;
        j += 1;
      }
      if (ch[j] === '"') {
        out += 'r' + '#'.repeat(hashes) + '"';
        i = j + 1;
        while (i < ch.length) {
          if (ch[i] === '"') {
            let k = i + 1;
            let seen = 0;
            while (seen < hashes && ch[k] === '#') {
              seen += 1;
              k += 1;
            }
            if (seen === hashes) {
              out += '"' + '#'.repeat(hashes);
              i = k;
              break;
            }
          }
          i += 1;
        }
        continue;
      }
    }
    if (c === '"') {
      inStr = true;
      out += c;
      i += 1;
      continue;
    }
    if (c === '/' && n === '*') {
      inBlock = true;
      i += 2;
      continue;
    }
    if (c === '/' && n === '/') {
      const prev = i > 0 ? ch[i - 1] : '\0';
      if (prev !== ':') {
        while (i < ch.length && ch[i] !== '\n') i += 1;
        continue;
      }
    }
    out += c;
    i += 1;
  }
  return out;
}

function read(rel) {
  const p = join(SIBLING, rel);
  if (!existsSync(p)) return null;
  return readFileSync(p, 'utf8');
}

function judge() {
  console.log('');
  console.log('▶ 1. 那 6 处不许再有裸 `HOME` 回落');
  const missing = [];
  for (const s of SITES) {
    const src = read(s.file);
    if (src === null) {
      missing.push(s.file);
      continue;
    }
    const bare = BARE_HOME.filter((re) => re.test(stripComments(src)));
    if (bare.length) {
      fail(
        s.file + ' 还在读裸 $HOME（' + bare.length + ' 处）—— Windows 上通常没有 HOME ⇒ ⇒ ' +
          '回落成 "." ⇒ ⇒ 路径变成相对工作目录 ⇒ ⇒ ' + s.what + ' 读的是一个从未存在的目录。'
      );
    } else {
      pass(s.file + '：没有裸 $HOME（' + s.what + '）');
    }
  }
  if (missing.length) {
    cannotJudge.push('兄弟仓里这些文件不在位：' + missing.join(', '));
    warn('兄弟仓里这些文件不在位：' + missing.join(', '));
  }

  console.log('');
  console.log('▶ 2. 那 6 处必须真的用上跨平台 helper');
  for (const s of SITES) {
    const src = read(s.file);
    if (src === null) continue;
    if (s.helper.test(stripComments(src))) {
      pass(s.file + '：用了 config::home_dir() / config::user_data_dir()（' + s.what + '）');
    } else {
      fail(
        s.file + ' 里找不到 config::home_dir() / config::user_data_dir() —— ' +
          '「删掉裸 HOME」而不给替代品 ⇒ ⇒ 那个落点会**直接没有**（' + s.what + '）。'
      );
    }
  }

  console.log('');
  console.log('▶ 3. helper 本体与依赖都在位');
  const cfg = read('src/config/mod.rs');
  if (cfg === null) {
    cannotJudge.push('兄弟仓里 src/config/mod.rs 不在位');
    warn('兄弟仓里 src/config/mod.rs 不在位 —— 这一格**判不了**。');
  } else {
    if (/pub fn home_dir\(\)/.test(cfg) && /pub fn user_data_dir\(\)/.test(cfg)) {
      pass('config::home_dir() 与 config::user_data_dir() 都在位');
    } else {
      fail('config::home_dir() / config::user_data_dir() 缺一个 —— 那些落点会编译不过或没落点。');
    }
    // ⚠️ **尺子不许被删** —— Rust 侧那条 include_str! 判据（不许再有裸 HOME）
    //    也要在 ⇒ ⇒ 闸与单测**互为备份**，谁都不会悄悄失效。
    if (/include_str!/.test(cfg) && /HOME/.test(cfg)) {
      pass('Rust 侧那条 include_str! 判据仍在（不许再有裸 HOME）');
    } else {
      fail('Rust 侧那条 include_str! 判据不见了 —— 只剩闸这一道 ⇒ ⇒ 尺子少了一半。');
    }
  }

  const toml = read('Cargo.toml');
  if (toml === null) {
    cannotJudge.push('兄弟仓里 Cargo.toml 不在位');
    warn('兄弟仓里 Cargo.toml 不在位 —— 这一格**判不了**。');
  } else if (/^dirs\s*=/m.test(toml)) {
    pass('Cargo.toml 声明了 dirs（helper 的依赖）');
  } else {
    fail('Cargo.toml 里没有 dirs 依赖 —— helper 编译不过。');
  }

  console.log('');
  console.log('▶ 4. 大脑仓工作树的改动面不许超出已声明的族');
  const st = spawnSync('git', ['-C', SIBLING, 'status', '--porcelain'], { encoding: 'utf8' });
  if (st.status !== 0) {
    cannotJudge.push('兄弟仓的 git 状态读不到（不是 git 仓？git 不在 PATH？）');
    warn('兄弟仓的 git 状态读不到 —— 「改动面」这一格**判不了**。');
  } else {
    const changed = st.stdout
      .split(/\r?\n/)
      .map((l) => l.slice(3).trim())
      .filter((l) => l.length > 0);
    const known = new Set();
    for (const f of FAMILIES) for (const file of f.files) known.add(file);
    const unknown = changed.filter((p) => !known.has(p));
    if (unknown.length === 0) {
      pass('改动面在已声明的族之内（' + changed.length + ' 个文件）');
    } else {
      fail(
        '大脑仓工作树有 ' + unknown.length + ' 个文件**不在已声明的族里**（没人看守）：' +
          unknown.join('、')
      );
    }
    for (const f of FAMILIES) {
      if (existsSync(join(ROOT, f.watcher))) {
        pass('族「' + f.family + '」有名义看守（' + f.watcher + '）');
      } else {
        fail('族「' + f.family + '」**没有看守**（' + f.watcher + ' 不在位）⇒ ⇒ 这一族的改动没人核。');
      }
    }
  }

  console.log('');
  console.log(line);
  if (failed > 0) {
    console.error(failed + ' 项阻断问题（' + (passed + failed) + ' 条判据）。');
    console.log(line);
    process.exit(1);
  }
  if (cannotJudge.length > 0) {
    console.warn('判不了：' + cannotJudge.length + ' 项输入不在位 ⇒ ⇒ 这一格**没验成**：');
    for (const c of cannotJudge) console.warn('  · ' + c);
    console.log(line);
    process.exit(2);
  }
  console.log(passed + ' 条判据，全部通过。');
  console.log(line);
}

/** **跑一条 git 命令** —— 合成夹具要自己变成 git 仓。 */
function runGit(cwd, args) {
  const r = spawnSync('git', ['-C', cwd].concat(args), { encoding: 'utf8' });
  return r.status === 0;
}

/**
 * 自检 —— 合成夹具，零 I/O 依赖 ⇒ ⇒ 证明这几格**不是恒绿**。
 */
function selfTest() {
  const dir = mkdtempSync(join(tmpdir(), 'shadow-brain-home-'));
  const mk = (tag, withBareHome, extraFile) => {
    const root = join(dir, tag);
    const good =
      'pub fn home_dir() -> Option<std::path::PathBuf> { dirs::home_dir() }\n' +
      'pub fn user_data_dir() -> Option<std::path::PathBuf> { home_dir().map(|h| h.join(".local")) }\n' +
      'const S: &[&str] = &["../api/mod.rs"];\n' +
      'let _ = include_str!("HOME");\n';
    const site = withBareHome
      ? 'let p = std::env::var("HOME").unwrap_or_else(|_| ".");\n'
      : 'let p = crate::config::user_data_dir();\n';
    for (const f of [
      'src/api/mod.rs',
      'src/boot.rs',
      'src/surface.rs',
      'src/api/llm_configure.rs',
      'src/api/system_status.rs',
    ]) {
      const p = join(root, f);
      mkdirSync(dirname(p), { recursive: true });
      writeFileSync(p, site, 'utf8');
    }
    const cfg = join(root, 'src/config/mod.rs');
    mkdirSync(dirname(cfg), { recursive: true });
    writeFileSync(cfg, good, 'utf8');
    const toml = join(root, 'Cargo.toml');
    writeFileSync(toml, '[dependencies]\ndirs = "5"\n', 'utf8');
    // ⚠️ **看守脚本也得在夹具里** —— 「每一族有名义看守」那一格从 ROOT 下
    //    找它们 ⇒ ⇒ 不放 ⇒ ⇒ 自检永远拿不到 0。
    for (const w of ['scripts/check-brain-home-fallback.mjs', 'scripts/check-jni-surface.mjs']) {
      const p = join(root, w);
      mkdirSync(dirname(p), { recursive: true });
      writeFileSync(p, '// 合成夹具（自检用）\n', 'utf8');
    }
    // ⚠️ **夹具必须是 git 仓** —— 「改动面」那一格是从 git 状态读的
    //    ⇒ ⇒ 不是 git 仓 ⇒ ⇒ 那一格判不了 ⇒ ⇒ 自检永远拿不到 0。
    runGit(root, ['init', '-q']);
    runGit(root, ['add', '-A']);
    runGit(root, ['-c', 'user.email=self-test@example.com', '-c', 'user.name=self-test', 'commit', '-q', '-m', 'init']);
    // 改一个**族内**的文件 ⇒ ⇒ 改动面在表内。
    appendFileSync(join(root, 'src/api/mod.rs'), '\n// 族内改动（自检用）\n', 'utf8');
    if (extraFile) {
      const p = join(root, extraFile);
      mkdirSync(dirname(p), { recursive: true });
      writeFileSync(p, '// 越界改动（自检用）\n', 'utf8');
    }
    return root;
  };
  const okRoot = mk('ok', false);
  const badRoot = mk('bad', true);
  const scopeRoot = mk('scope', false, 'src/extra.rs');
  const cases = [
    { name: '全对 ⇒ 退出码 0', root: okRoot, sibling: okRoot, want: 0 },
    { name: '有裸 HOME ⇒ 退出码 1', root: okRoot, sibling: badRoot, want: 1 },
    { name: '改动面超出已声明的族 ⇒ 退出码 1', root: okRoot, sibling: scopeRoot, want: 1 },
    { name: '兄弟仓不在位 ⇒ 退出码 2（判不了）', root: okRoot, sibling: join(dir, 'nope'), want: 2 },
  ];
  let failed = 0;
  for (const c of cases) {
    const res = spawnSync(process.execPath, [SELF, '--root=' + c.root, '--sibling=' + c.sibling], {
      encoding: 'utf8',
    });
    const out = (res.stdout || '') + (res.stderr || '');
    const ok = res.status === c.want;
    if (!ok) failed++;
    console.log((ok ? '  [PASS] ' : '  [FAIL] ') + c.name + '（拿到 ' + res.status + '）');
    if (!ok) console.log(out.slice(0, 400));
  }
  rmSync(dir, { recursive: true, force: true });
  if (failed > 0) {
    console.error('❌ 自检失败：' + failed + ' 条');
    process.exit(1);
  }
  console.log('✅ 自检通过（' + cases.length + '/' + cases.length + ' 例）');
}

if (process.argv.includes('--self-test')) {
  selfTest();
} else {
  judge();
}
