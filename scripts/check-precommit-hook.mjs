#!/usr/bin/env node
/**
 * **提交前那道闸** —— 「你这一笔把一个非空文件写成了零字节」。
 * ============================================================================
 *
 * ## 它守什么
 *
 * ⚠️ **2026-11-11 真事故**（iBLOC/shadow，本会话自己造成的）：
 *   `git hash-object --stdin` 的 `input` 被误当成环境变量 ⇒ ⇒ stdin 为空
 *   ⇒ ⇒ 提交树面里那个文件是**零字节**（台账 AGENTS.md 2.45 MB ⇒ ⇒ 0）
 *   ⇒ ⇒ master 上的台账整本消失 ⇒ ⇒ **两分钟后**才被发现。
 *
 * ⇒ ⇒ 提交**之后**才跑的那道闸（`check-commit-revert.mjs`）能**照出**它，
 *   但**防不住**它 ⇒ ⇒ 这一刀把同一族的判定搬到**提交前** ⇒ ⇒ 拦在当场。
 *
 * ## 退出码
 *
 *   · 0 —— 绿（没有抹空）；
 *   · 1 —— 红（**有**文件被写成零字节）⇒ ⇒ 钩子据此拦下提交；
 *   · 2 —— **判不了**（git 读不出来 / 没有 HEAD）⇒ ⇒ ⚠️ **判不了时不许拦人**
 *     ⇒ ⇒ 钩子对 2 一律放行（fail-safe：宁可漏，不可卡住别人的提交）。
 *
 * ## 用法
 *
 * ```bash
 * node scripts/check-precommit-hook.mjs              # 查当前仓的暂存面
 * node scripts/check-precommit-hook.mjs --self-test  # 判据自检（临时仓夹具）
 * node scripts/check-precommit-hook.mjs --hook       # 给钩子用（失败才拦）
 * ```
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { checkStagedWipes, emptyBlobHash } from './lib/precommit-wipe.mjs';
import { checkLedgersShrunk, LEDGER_PATHS } from './lib/precommit-ledger-shrink.mjs';
import { declarationLine } from './lib/ledger-declaration.mjs';

// ⚠️ **不许写死 Windows 绝对路径**（2026-11-11 真 CI 实测）：写死 ⇒ ⇒ Linux CI 上
//   夹具建在字面目录名 `C:` 下，且「用绝对路径调用自己」会找不到模块
//   ⇒ ⇒ 判据自检 0/4 ⇒ ⇒ CI 红了而本地 4/4 绿（平台差异族）。
// ⇒ ⇒ 一律从**脚本自身位置**推路径 ⇒ ⇒ 跨平台同形。
// ⚠️ 但**固定目录名不许留**：并发跑时两个进程会互相 `rmSync` 对方的仓
//   ⇒ ⇒ 自检随机失败 ⇒ ⇒ 治理闸把它读成「闸自己坏了」⇒ ⇒ 假红。
//   ⇒ ⇒ 一律用 mkdtemp 在系统临时目录下开**每次唯一**的夹具目录。
const HERE = fileURLToPath(new URL('.', import.meta.url));

// ⚠️ **hook 模式的判红必须用专用退出码** —— node 自己的失败码就是 **1**
//   （未捕获异常 ⇒ ⇒ 退 1；脚本缺失 ⇒ ⇒ MODULE_NOT_FOUND ⇒ ⇒ 也退 1）
//   ⇒ ⇒ 钩子若把 1 当判红 ⇒ ⇒ 会拦下所有人的提交 ⇒ ⇒ 与 fail-safe 相矛盾。
//   ⇒ ⇒ 故 hook 模式判红用 10（node 不会自己退 10）。
const HOOK_RED_EXIT = 10;

function mkGit(cwd) {
  return (args) => {
    try {
      const out = execFileSync('git', ['-C', cwd, ...args], {
        encoding: 'utf8', maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'pipe'],
      });
      return { ok: true, out };
    } catch (e) {
      return { ok: false, out: (e.stdout || '') + '', err: String(e.stderr || e.message) };
    }
  };
}

/** 取暂存面与 HEAD 两侧的字节数（一次 batch-check 拿全部大小）。 */
export function collectEntries(git, cwd) {
  const list = git(['diff', '--cached', '--name-only', '--diff-filter=AM'], {}).out
    .split('\n').map((s) => s.trim()).filter(Boolean);
  if (list.length === 0) return { entries: [], notes: [] };

  const fmt = git(['rev-parse', '--show-object-format'], {}).out.trim();
  const empty = emptyBlobHash(fmt);

  const indexBlob = new Map();
  const ls = git(['ls-files', '-s', '--'], {}).out;
  for (const line of ls.split('\n')) {
    const m = line.match(/^(\d{6}) ([0-9a-f]{40}) \d+\t(.*)$/);
    if (m) indexBlob.set(m[3], m[2]);
  }

  const headBlob = new Map();
  const hl = git(['ls-tree', '-r', 'HEAD'], {}).out;
  for (const line of hl.split('\n')) {
    const m = line.match(/^(\d{6}) blob ([0-9a-f]{40})\t(.*)$/);
    if (m) headBlob.set(m[3], m[2]);
  }

  const paths = [];
  for (const p of list) {
    const ib = indexBlob.get(p) || null;
    const hb = headBlob.get(p) || null;
    if (!ib) continue;
    paths.push({ path: p, indexBlob: ib, headBlob: hb, isEmptyBlob: ib === empty });
  }
  if (paths.length === 0) return { entries: [], notes: [] };

  // ⚠️⚠️ **不查长度** —— 判「零字节」只比**哈希**（空 blob 的哈希是常量）⇒ ⇒
  //   零次额外 git 调用 ⇒ ⇒ 而且**不会踩到「那个空对象不在对象库里」那个坑**
  //   （实测：`git cat-file --batch-check` 对它回的是 **missing**，
  //     而「拿不到长度」在代码里长得很像「长度不是 0」⇒ ⇒ 第一版就是这么漏的）。
  return { entries: paths, notes: [] };
}

/** 在当前仓里查（返回 { wipes, ledger, notes }）。 */
export function scan(cwd, message = null) {
  const git = mkGit(cwd);
  const hasHead = git(['rev-parse', '--verify', 'HEAD'], {}).ok;
  if (!hasHead) return {
    wipes: [],
    ledger: { violation: null, note: '这个仓还没有 HEAD（第一次提交）⇒ ⇒ 没有「被抹掉」可言' },
    notes: ['这个仓还没有 HEAD（第一次提交）⇒ ⇒ 没有「被抹掉」可言'],
  };
  const { entries, notes } = collectEntries(git, cwd);
  const fmt = git(['rev-parse', '--show-object-format'], {}).out.trim();
  const ledger = judgeLedger(git, message);
  return { wipes: checkStagedWipes(entries, emptyBlobHash(fmt)), ledger, notes: notes };
}

/**
 * 「这一笔动了哪几本台账」＋「两侧正文」—— **取数**（判定在 lib 里，纯函数）。
 *
 * ⚠️ 只在这一笔**动了台账**时才判 —— 其余提交不碰台账 ⇒ ⇒ 不判
 *   （少打几次 git；也避免在没 HEAD 的仓里瞎判）。
 * ⚠️ **任何一侧读不到 ⇒ 传 null ⇒ 判不了 ⇒ 放行**（钩子绝不卡人）。
 * ⚠️ 三本台账都看（父仓／移动端／桌面端）—— 台账不止一本。
 */
export function collectLedgerSides(git) {
  const staged = git(['diff', '--cached', '--name-only', '--diff-filter=AM'], {}).out
    .split('\n').map((s) => s.trim()).filter(Boolean);
  const touched = LEDGER_PATHS.filter((p) => staged.includes(p));
  if (touched.length === 0) return [];
  const sides = [];
  for (const path of touched) {
    const headHasFile = git(['cat-file', '-e', 'HEAD:' + path], {}).ok;
    let headText = null;
    if (headHasFile) {
      const r = git(['show', 'HEAD:' + path], {});
      headText = r.ok ? r.out : null;
    } else {
      headText = '';
    }
    const idx = git(['show', ':' + path], {});
    const stagedText = idx.ok ? idx.out : null;
    sides.push({ path, headHasFile, headText, stagedText });
  }
  return sides;
}

/**
 * 「台账不许被静悄悄删掉」—— **判定**（message 传 null ⇒ ⇒「没人声明过」）。
 */
export function judgeLedger(git, message = null) {
  const sides = collectLedgerSides(git);
  if (sides.length === 0) {
    return { violation: null, note: '这一笔没动台账 ⇒ ⇒ 不判条目数' };
  }
  return checkLedgersShrunk({ ledgers: sides, message });
}

function selftest() {
  // ⚠️ **夹具目录必须每次唯一**（mkdtemp）⇒ ⇒ 否则并发跑会互相删对方的仓。
  const dir = mkdtempSync(join(tmpdir(), 'precommit-hook-selftest-'));
  try {
    return selftestIn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function selftestIn(TMP) {
  const git = mkGit(TMP);
  git(['init', '-q'], {});
  git(['config', 'user.email', 't@t.local'], {});
  git(['config', 'user.name', 't'], {});

  const write = (rel, content) => {
    const p = join(TMP, rel);
    mkdirSync(join(p, '..'), { recursive: true });
    writeFileSync(p, content, 'utf8');
  };
  const commit = (msg) => {
    git(['add', '-A'], {});
    git(['commit', '-m', msg], {});
  };
  const runCliHook = () => {
    try {
      const out = execFileSync('node', [join(HERE, 'check-precommit-hook.mjs'), '--hook'], {
        encoding: 'utf8', cwd: TMP, stdio: ['ignore', 'pipe', 'pipe'],
      });
      return { code: 0, out };
    } catch (e) {
      return { code: e.status === undefined ? 1 : e.status, out: (e.stdout || '') + (e.stderr || '') };
    }
  };
  const runCli = () => {
    try {
      const out = execFileSync('node', [join(HERE, 'check-precommit-hook.mjs')], {
        encoding: 'utf8', cwd: TMP, stdio: ['ignore', 'pipe', 'pipe'],
      });
      return { code: 0, out };
    } catch (e) {
      return { code: e.status === undefined ? 1 : e.status, out: (e.stdout || '') + (e.stderr || '') };
    }
  };
  // ⚠️ **commit-msg 那把尺子** —— 提交信息在**一个文件**里 ⇒ ⇒ 模拟钩子传参。
  const runCliCommitMsg = (msg) => {
    const mf = join(TMP, 'commit-msg.txt');
    writeFileSync(mf, msg, 'utf8');
    try {
      const out = execFileSync('node', [join(HERE, 'check-precommit-hook.mjs'), '--commit-msg', mf], {
        encoding: 'utf8', cwd: TMP, stdio: ['ignore', 'pipe', 'pipe'],
      });
      return { code: 0, out };
    } catch (e) {
      return { code: e.status === undefined ? 1 : e.status, out: (e.stdout || '') + (e.stderr || '') };
    }
  };

  const results = [];
  const add = (name, ok, detail) => results.push({ name, ok, detail });

  // ① 非空文件被改成零字节 ⇒ ⇒ 必须抓到（退出码 1）
  write('a.txt', 'content A\n');
  commit('base');
  write('a.txt', '');
  git(['add', 'a.txt'], {});
  const r1 = runCli();
  add('非空文件被写成零字节 ⇒ ⇒ **必须拦下**（退出码 1）',
    r1.code === 1 && r1.out.includes('a.txt'),
    '退出码=' + r1.code + ' ｜ 输出首行=' + (r1.out.trim().split('\n')[0] || '').slice(0, 90));

  // ② 正常改动 ⇒ ⇒ 必须放行
  git(['reset', '--hard', 'HEAD'], {});
  write('a.txt', 'content A\nplus a line\n');
  git(['add', 'a.txt'], {});
  const r2 = runCli();
  add('正常改动 ⇒ ⇒ 必须放行（退出码 0）', r2.code === 0, '退出码=' + r2.code);

  // ③ 新增一个**空**文件 ⇒ ⇒ 必须放行（新增空文件是合法动作）
  git(['reset', '--hard', 'HEAD'], {});
  write('brand-new.txt', '');
  git(['add', 'brand-new.txt'], {});
  const r3 = runCli();
  add('新增一个空文件 ⇒ ⇒ 必须放行（那不是抹空）', r3.code === 0, '退出码=' + r3.code);

  // ④ HEAD 里本来就是空的文件 ⇒ ⇒ 必须放行（它一直是空的）
  git(['reset', '--hard', 'HEAD'], {});
  write('empty-always.txt', '');
  commit('add an always-empty file');
  write('empty-always.txt', '');
  git(['add', 'empty-always.txt'], {});
  const r4 = runCli();
  add('HEAD 里本来就是空的文件 ⇒ ⇒ 必须放行', r4.code === 0, '退出码=' + r4.code);

  // ⑤ hook 模式判红 ⇒ ⇒ **专用退出码 10**（不是 1 —— node 自己的失败码就是 1）
  git(['reset', '--hard', 'HEAD'], {});
  write('hook-case.txt', 'content\n');
  commit('add hook-case.txt');
  write('hook-case.txt', '');
  git(['add', 'hook-case.txt'], {});
  const r5h = runCliHook();
  add('hook 模式判红 ⇒ ⇒ 专用退出码 10（1 是 node 崩掉／脚本缺失的码）',
    r5h.code === 10, 'hook 模式退出码=' + r5h.code);

  // ⑥ 钩子只拦专用码 10 ⇒ ⇒ 崩掉（1）／缺失（1）／判不了（2）一律放行
  const hookSrc = readFileSync(join(HERE, '..', '.githooks', 'pre-commit'), 'utf8');
  const hookBlocksOne = /=\s*"1"/.test(hookSrc);
  add('钩子只拦专用码 10 ⇒ ⇒ 崩掉／缺失／判不了一律放行',
    hookSrc.includes('"10"') && !hookBlocksOne,
    '钩子里拦的是 1 ｜=为 ' + hookBlocksOne);

  // ⑦ 台账条目被顶掉 ⇒ ⇒ **pre-commit 不再拦**（提交信息此刻还不存在 ⇒ ⇒ 它认不了声明）
  //    ⇒ ⇒ 真正的判定落在 **commit-msg** 那把尺子（那里提交信息刚成形）
  const ent = (cp) => '**Updated**: 2026-11-13 (' + String.fromCodePoint(cp) + ' **t**.)\n\n正文。\n\n';
  git(['reset', '--hard', 'HEAD'], {});
  write('AGENTS.md', ent(0x3511) + ent(0x3512));
  commit('ledger with two entries');
  write('AGENTS.md', ent(0x3511)); // 顶掉了 3512 那一条
  git(['add', 'AGENTS.md'], {});
  const r7 = runCliHook();
  add('台账条目被顶掉 ⇒ ⇒ **pre-commit 不拦**（它认不了声明）⇒ ⇒ 但必须**说清该写什么**',
    r7.code === 0 && r7.out.includes('删除台账条目'),
    'hook 模式退出码=' + r7.code);
  const r7b = runCliCommitMsg('普通的一笔改动，没有声明');
  add('⚠️ 台账条目被顶掉 ＋ 提交信息**没有声明** ⇒ ⇒ **必须拦下**（commit-msg 模式 10）',
    r7b.code === 10 && r7b.out.includes('没有声明'),
    'commit-msg 模式退出码=' + r7b.code);

  // ⑧ 台账**变多**（新增一条）⇒ ⇒ 必须放行
  git(['reset', '--hard', 'HEAD'], {});
  write('AGENTS.md', ent(0x3513) + ent(0x3511) + ent(0x3512));
  git(['add', 'AGENTS.md'], {});
  const r8 = runCliHook();
  add('台账新增一条（1 条 ⇒ 3 条）⇒ ⇒ 必须放行', r8.code === 0, '退出码=' + r8.code);

  // ⑨ 条目数不变、只改某条正文 ⇒ ⇒ 必须放行（改写不是丢条目）
  git(['reset', '--hard', 'HEAD'], {});
  write('AGENTS.md', ent(0x3511).replace('正文。', '正文（改写过）。') + ent(0x3512));
  git(['add', 'AGENTS.md'], {});
  const r9 = runCliHook();
  add('条目数不变、只改正文 ⇒ ⇒ 必须放行', r9.code === 0, '退出码=' + r9.code);

  // ⑩ 这一笔没动台账 ⇒ ⇒ 不判（改别的文件照样放行）
  git(['reset', '--hard', 'HEAD'], {});
  write('other.txt', 'x\n');
  git(['add', 'other.txt'], {});
  const r10 = runCliHook();
  add('这一笔没动台账 ⇒ ⇒ 不判条目数（放行）', r10.code === 0, '退出码=' + r10.code);

  // ⑪ 声明放行：方块字形状 ⇒ ⇒ 必须放行
  git(['reset', '--hard', 'HEAD'], {});
  write('AGENTS.md', ent(0x3511) + ent(0x3512));
  commit('ledger with two entries');
  write('AGENTS.md', ent(0x3511));
  git(['add', 'AGENTS.md'], {});
  const r11 = runCliCommitMsg('退役一条\n\n删除台账条目 ' + String.fromCodePoint(0x3512) + '（U+3512）');
  add('台账条目被顶掉 ＋ 提交信息**独占一行**写了声明（方块字形状）⇒ ⇒ 必须放行',
    r11.code === 0, 'commit-msg 模式退出码=' + r11.code);

  // ⑫ 声明放行：码位形状（U+XXXX）也认
  git(['reset', '--hard', 'HEAD'], {});
  write('AGENTS.md', ent(0x3511) + ent(0x3512));
  commit('ledger with two entries');
  write('AGENTS.md', ent(0x3511));
  git(['add', 'AGENTS.md'], {});
  const r12 = runCliCommitMsg('删除台账条目 U+3512');
  add('台账条目被顶掉 ＋ 提交信息**写了声明**（码位形状 U+3512）⇒ ⇒ 必须放行',
    r12.code === 0, 'commit-msg 模式退出码=' + r12.code);

  // ⑬ ⚠️ **丢 1 条 ＋ 加 1 条**（数量持平）⇒ ⇒ 旧口径（比数量）**看不见** ⇒ ⇒ 身份口径必须红
  git(['reset', '--hard', 'HEAD'], {});
  write('AGENTS.md', ent(0x3511) + ent(0x3512));
  commit('ledger with two entries');
  write('AGENTS.md', ent(0x3511) + ent(0x3513)); // 顶掉了 3512，同时新增 3513 ⇒ ⇒ 数量持平
  git(['add', 'AGENTS.md'], {});
  const r13 = runCliCommitMsg('普通的一笔改动');
  add('⚠️ 丢 1 条 ＋ 加 1 条（**数量持平**）＋ 无声明 ⇒ ⇒ 必须拦下（旧口径比数量 ⇒ ⇒ 这一格它看不见）',
    r13.code === 10, 'commit-msg 模式退出码=' + r13.code);

  // ⑭ 同上 ＋ 声明了被删的那一条 ⇒ ⇒ 放行
  const r14 = runCliCommitMsg('删除台账条目 ' + String.fromCodePoint(0x3512));
  add('丢 1 条 ＋ 加 1 条 ＋ 提交信息**声明了被删的那一条** ⇒ ⇒ 必须放行',
    r14.code === 0, 'commit-msg 模式退出码=' + r14.code);

  // ⑮ 只提到那个码位、**没有**「删除台账条目」⇒ ⇒ 必须拦下
  const r15 = runCliCommitMsg('本笔顺带把 U+3512 那个条目删掉了');
  add('提交信息**提到**那个码位但**没有**「删除台账条目」⇒ ⇒ 必须拦下',
    r15.code === 10, 'commit-msg 模式退出码=' + r15.code);

  // ⑯ ⚠️ **占位写法**「删除台账条目 <符号>」⇒ ⇒ **不算声明** ⇒ ⇒ 必须拦下
  const r16 = runCliCommitMsg('按规矩写\n\n删除台账条目 <符号>');
  add('提交信息写的是**占位**「删除台账条目 <符号>」⇒ ⇒ 不算声明 ⇒ ⇒ 必须拦下（防「事故长得像声明」）',
    r16.code === 10, 'commit-msg 模式退出码=' + r16.code);

  // ⑰ ⚠️ 短语与符号**隔得老远**⇒ ⇒ 不算声明 ⇒ ⇒ 必须拦下
  const r17 = runCliCommitMsg('删除台账条目 这件事，顺带提一句 3512 和 ' + String.fromCodePoint(0x3512));
  add('「删除台账条目」与那个符号**隔得老远**⇒ ⇒ 不算声明 ⇒ ⇒ 必须拦下',
    r17.code === 10, 'commit-msg 模式退出码=' + r17.code);

  // ⑱ 声明了**别的**符号 ⇒ ⇒ 必须拦下
  const r18 = runCliCommitMsg('删除台账条目 ' + String.fromCodePoint(0x3513));
  add('提交信息**声明了别的符号**（不是被删的那一条）⇒ ⇒ 必须拦下',
    r18.code === 10, 'commit-msg 模式退出码=' + r18.code);

  // ⑲ 台账没少任何身份 ＋ 消息随便写 ⇒ ⇒ 放行
  git(['reset', '--hard', 'HEAD'], {});
  write('AGENTS.md', ent(0x3511) + ent(0x3512) + ent(0x3513));
  git(['add', 'AGENTS.md'], {});
  const r19 = runCliCommitMsg('随便写一句');
  add('台账没少任何身份 ＋ 消息随便写 ⇒ ⇒ 必须放行',
    r19.code === 0, 'commit-msg 模式退出码=' + r19.code);

  // ㉑ ⚠️ **写在句子中间**（引述）⇒ ⇒ **不算声明** ⇒ ⇒ 必须拦下
  //    ⇒ ⇒ 「贴脸」挡不住引述 ⇒ ⇒ 所以声明必须**独占一行**
  git(['reset', '--hard', 'HEAD'], {});
  write('AGENTS.md', ent(0x3511) + ent(0x3512));
  commit('ledger with two entries');
  write('AGENTS.md', ent(0x3511));
  git(['add', 'AGENTS.md'], {});
  const r21 = runCliCommitMsg('本笔删除台账条目 ' + String.fromCodePoint(0x3512) + '（U+3512）');
  add('声明**写在句子中间**（引述）⇒ ⇒ 不算声明 ⇒ ⇒ 必须拦下（「贴脸」挡不住引述 ⇒ ⇒ 声明必须独占一行）',
    r21.code === 10, 'commit-msg 模式退出码=' + r21.code);

  // ⑳ ⚠️ **commit-msg 钩子**必须在位 ＋ 只拦专用码 10
  //    ⇒ ⇒ 否则「声明放行」那条路**静悄悄死了**（没人拦 ⇒ ⇒ 也没人放行）
  const msgHookSrc = readFileSync(join(HERE, '..', '.githooks', 'commit-msg'), 'utf8');
  const msgHookBlocksOne = /=\s*"1"/.test(msgHookSrc);
  add('**commit-msg 钩子**在位 ＋ 只拦专用码 10 ⇒ ⇒（否则「声明放行」那条路静悄悄死了）',
    msgHookSrc.includes('"10"') && !msgHookBlocksOne,
    '钩子里拦的是 1 ｜=为 ' + msgHookBlocksOne);

  const ok = results.filter((r) => r.ok).length;
  for (const r of results) console.log((r.ok ? '  ✅ ' : '  ❌ ') + r.name + ' —— ' + r.detail);
  console.log('判据自检：' + ok + '/' + results.length + ' 通过');
  return ok === results.length;
}

/**
 * **提交信息那把尺子**（commit-msg 钩子用）—— 「删了台账条目 ⇒ ⇒ 必须声明」。
 *
 * ⚠️⚠️ **为什么必须住在 commit-msg（不在 pre-commit）** ——
 *   git 的钩子顺序是：**pre-commit** → （写提交信息）→ **commit-msg**
 *   ⇒ ⇒ pre-commit 跑的时候**提交信息还不存在** ⇒ ⇒ 它**读不到**
 *   ⇒ ⇒ 「声明放行」在 pre-commit **永远做不到**
 *   ⇒ ⇒ 而旧口径在 pre-commit **硬拦**任何「条目数变少」
 *   ⇒ ⇒ 于是**合法的退役提交根本走不通**（实测两次提交都被挡住，EXIT=1）
 *   ⇒ ⇒ 而它的文案却说「请在提交信息里写明」⇒ ⇒ **那把尺子在骗人**。
 *   ⇒ ⇒ 所以：**pre-commit 只管「抹空」**（它不依赖提交信息）
 *   ⇒ ⇒ **「声明放行」落在 commit-msg**（那里提交信息刚成形）。
 *
 * ⚠️ **fail-safe**：读不到提交信息 ⇒ ⇒ 退出码 2（判不了）⇒ ⇒ 钩子放行。
 */
function commitMsgMode(file) {
  let message;
  try {
    message = readFileSync(file, 'utf8');
  } catch (e) {
    console.error('❌ 提交信息闸判不了（读不到提交信息文件 ' + file + '）');
    process.exit(2);
  }
  const cwd = process.cwd();
  const git = mkGit(cwd);
  const hasHead = git(['rev-parse', '--verify', 'HEAD'], {}).ok;
  if (!hasHead) {
    console.log('::notice::这个仓还没有 HEAD（第一次提交）⇒ ⇒ 不判');
    process.exit(0);
  }
  const res = judgeLedger(git, message);
  if (res.note) console.log('::notice::' + res.note);
  const v = res.violation;
  if (!v) {
    console.log('提交信息闸：台账没有少任何身份 ⇒ ⇒ 放行');
    process.exit(0);
  }
  if (v.undeclared.length === 0) {
    console.log('提交信息闸：台账少了 ' + v.lostCount + ' 条，但提交信息里**已逐条声明** ⇒ ⇒ 合法退役 ⇒ ⇒ 放行');
    process.exit(0);
  }
  console.log('');
  console.log('❌ 提交信息闸：这一笔删掉了台账条目，但**没有声明**（' + v.undeclared.length + '/' + v.lostCount + ' 条未声明）：');
  for (const l of v.undeclared) {
    console.log('   · ' + (l.ledger ? l.ledger + ' 的 ' : '') + l.glyph + '（U+' + l.cp + '）');
  }
  console.log('');
  console.log('⚠️ 若确属**有意删条目**（退役／合并／作废）⇒ ⇒ 请在提交信息里**逐条**写明下面这些行（**每条独占一行**），再重新提交：');
  for (const l of v.undeclared) console.log('   · ' + declarationLine(l.glyph, l.cp));
  console.log('⚠️ 形状要求：**每条独占一行 ＋ 短语后面紧跟那个符号**（「删除台账条目 <符号>」）⇒ ⇒ 只写「删除台账条目」不算；把符号写到别处不算；写在句子中间（引述）也不算。');
  console.log('⚠️ 确实要绕过：git commit --no-verify');
  process.exit(HOOK_RED_EXIT);
}

function main(argv) {
  if (argv.includes('--self-test')) process.exit(selftest() ? 0 : 1);

  const msgIdx = argv.indexOf('--commit-msg');
  if (msgIdx >= 0) {
    process.exit(commitMsgMode(argv[msgIdx + 1]));
  }

  const cwd = process.cwd();
  const isHook = argv.includes('--hook');
  try {
    const { wipes, ledger, notes } = scan(cwd);
    for (const n of [...notes, ledger.note].filter(Boolean)) console.log('::notice::' + n);
    const ledgerLost = ledger.violation;
    if (wipes.length === 0) {
      if (ledgerLost) {
        // ⚠️ **不在这儿拦** —— 提交信息此刻还不存在 ⇒ ⇒ 认不了「声明」
        //   ⇒ ⇒ 这里只**说清该写什么** ⇒ ⇒ 真正的判定在 commit-msg 那把尺子。
        console.log('');
        console.log('::notice::这一笔少了台账条目（' + ledgerLost.lostCount + ' 条）⇒ ⇒ **提交信息里必须逐条声明**（**独占一行**），否则 commit-msg 闸会拦下这一笔：');
        for (const l of ledgerLost.lost) console.log('::notice::   · ' + declarationLine(l.glyph, l.cp));
        console.log('::notice::（形状：**独占一行** ＋ **短语后面紧跟那个符号** ⇒ ⇒ 「删除台账条目 <符号>」；只写「删除台账条目」不算；写在句子中间（引述）也不算。）');
        console.log('提交前闸：没有「非空文件被写成零字节」⇒ ⇒ 放行（台账那一条由 commit-msg 闸判）');
        process.exit(0);
      }
      console.log('提交前闸：没有「非空文件被写成零字节」，台账也没有少任何身份 ⇒ ⇒ 放行');
      process.exit(0);
    }
    if (wipes.length > 0) {
      console.log('');
      console.log('❌ 提交前闸：这一笔把 **' + wipes.length + ' 个非空文件写成了零字节**：');
      for (const w of wipes) {
        console.log('   · ' + w.path + '（HEAD 里的 blob ' + w.headBlob.slice(0, 8) + '… 是非空的 ⇒ ⇒ 暂存面里被写成了**空 blob**）');
      }
      console.log('');
      console.log('⚠️ 这一类事故**真发生过**（2026-11-11：台账 AGENTS.md 被提交成零字节 ⇒ ⇒ master 上整本消失）。');
      console.log('⚠️ 若这是**故意**的（例如要清空一个文件）⇒ ⇒ 请在提交信息里写明「清空 <路径>」，再重新提交。');
      console.log('⚠️ 确实要绕过：git commit --no-verify');
    }
    // ⚠️ 台账那一条**不在这里判红** ⇒ ⇒ 它在 commit-msg 那把尺子（见 commitMsgMode）。
    process.exit(isHook ? HOOK_RED_EXIT : 1);
  } catch (e) {
    // ⚠️ **fail-safe**：判不了 ⇒ ⇒ 放行（绝不卡住别人的提交）
    if (isHook) {
      console.log('::warning::提交前闸判不了（' + String(e && e.message ? e.message : e) + '）⇒ ⇒ 放行');
      process.exit(0);
    }
    console.error('❌ 提交前闸判不了：' + String(e && e.message ? e.message : e));
    process.exit(2);
  }
}

main(process.argv.slice(2));
