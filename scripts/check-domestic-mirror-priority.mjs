#!/usr/bin/env node
/**
 * 国内镜像优先闸 —— **「取件走哪儿」这件事不许回退**
 * ============================================================================
 *
 * ## 它判什么（四条）
 *
 *   M1  npm/pnpm：每个 pnpm 工程根的 `.npmrc` ⇒ ⇒ registry 指向**国内镜像**
 *   M2  cargo：仓内 `.cargo/config.toml` ⇒ ⇒ crates.io 被**源替换**成国内镜像
 *   M3  模型面：neuron 的 `SOURCE_PRIORITY` **第一项**是 `modelscope`（魔搭）
 *   M4  漏网：workflow 里不许硬写上游直连（registry.npmjs.org / index.crates.io）
 *
 * ## 为什么要有这道闸（用户逐字：「优先使用国内镜像源」，2026-12-10）
 *
 *   ❶ **模型面早就是国内优先** —— neuron 的 `SOURCE_PRIORITY` ＝
 *      `["modelscope", "hf-mirror", "huggingface"]` ⇒ ⇒ 客户端 `default_repo`
 *      的 pull 落在魔搭上 ⇒ ⇒ **这一条是仓内既有事实**，本闸只是把它钉住。
 *   ❷ **依赖面一个国内镜像都没有** —— 全家族无 `.npmrc`；shadow 的
 *      `.cargo/config.toml` 只设 rustflags/profile ⇒ ⇒ ⇒ CI 与本机的
 *      `pnpm install` / `cargo fetch` 都**直连海外**。
 *   ❸ **「换源」不等于「换件」** —— 本仓已实测：npmmirror 的 tarball sha512
 *      与 pnpm 锁文件里的 integrity **逐字相同**（抽样 5/5）；rsproxy 的
 *      `.crate` sha256 与 crates.io 的**逐字相同**（369633cf…ae37）⇒ ⇒
 *      ⇒ ⇒ 换源换不掉内容（锁文件钉死的那一份没变）。
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**。
 * ⚠️ **「有红」优先于「判不了」** —— 否则 CI 上「neuron 没检出」会把
 *   「某条规则真红了」一起吞进「判不了」⇒ ⇒ ⇒ **失败长得像成功**。
 */

import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sibling } from './lib/sibling-repo.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const NL = String.fromCharCode(10);

/** 国内 npm 镜像（**白名单**⇒ ⇒ 只认这几个）。 */
export const DOMESTIC_NPM_REGISTRIES = ['registry.npmmirror.com'];
/** 国内 crates 镜像（白名单）。 */
export const DOMESTIC_CRATES_MIRRORS = ['rsproxy.cn', 'mirrors.tuna.tsinghua.edu.cn', 'mirrors.aliyun.com'];
/** 模型面的国内源（魔搭）。 */
export const DOMESTIC_MODEL_SOURCE = 'modelscope';
/** 上游直连（**漏网那一族**）。 */
export const UPSTREAM_LITERALS = ['registry.npmjs.org', 'index.crates.io', 'crates.io/api/v1/crates', 'static.crates.io'];
/** `.npmrc` ⇒ ⇒ registry 是什么（**只认 `registry=` 那一行**）。 */
export function parseNpmrc(text) {
  let registry = '';
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || line.startsWith(';')) continue;
    const m = /^registry\s*=\s*(.+)$/.exec(line);
    if (m) registry = m[1].trim();
  }
  return { registry };
}

/** npm 面判据（**纯函数**⇒ ⇒ 自检能喂）。 */
export function judgeNpmRegistry(registry) {
  if (!registry) return { ok: false, why: '`.npmrc` 里没有 `registry=` ⇒ ⇒ 取件走哪条路没写' };
  if (UPSTREAM_LITERALS.indexOf(registry) >= 0) {
    return { ok: false, why: 'registry 指向**海外直连**（' + registry + '）⇒ ⇒ 国内优先被绕过' };
  }
  if (!DOMESTIC_NPM_REGISTRIES.some((r) => registry.indexOf(r) >= 0)) {
    return { ok: false, why: 'registry（' + registry + '）不在国内镜像白名单里' };
  }
  return { ok: true, why: 'registry＝' + registry };
}

/** cargo 配置 ⇒ ⇒ 逐节读成表（`[source.x]` ＋ 键值）。 */
export function parseCargoSources(text) {
  const src = {};
  let cur = null;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const sec = /^\[([^\]]+)\]$/.exec(line);
    if (sec) { cur = sec[1]; if (!src[cur]) src[cur] = {}; continue; }
    const kv = /^([A-Za-z0-9_-]+)\s*=\s*(.+)$/.exec(line);
    if (kv && cur) src[cur][kv[1]] = kv[2].trim().replace(/^"|"$/g, '');
  }
  return src;
}

/** cargo 面判据（**纯函数**）。 */
export function judgeCargoSource(sources) {
  const s = sources || {};
  const rep = (s['source.crates-io'] || {})['replace-with'];
  if (!rep) return { ok: false, why: '`.cargo/config.toml` 没有 `[source.crates-io] replace-with` ⇒ ⇒ crates.io 仍是直连' };
  const target = s['source.' + rep] || {};
  const reg = target.registry || '';
  if (!reg) return { ok: false, why: '源替换指向 `source.' + rep + '`，但那节没有 `registry=`' };
  if (!DOMESTIC_CRATES_MIRRORS.some((m) => reg.indexOf(m) >= 0)) {
    return { ok: false, why: '源替换指向 `' + rep + '`＝' + reg + ' ⇒ ⇒ 不是国内镜像' };
  }
  return { ok: true, why: 'crates.io ⇒ ⇒ ' + rep + '（' + reg + '）', source: rep, registry: reg };
}

/** neuron 的 `SOURCE_PRIORITY` ⇒ ⇒ 逐项。 */
export function parseSourcePriority(rust) {
  const m = /SOURCE_PRIORITY\s*:\s*&\[&str\]\s*=\s*&\[([^\]]*)\]/.exec(String(rust || ''));
  if (!m) return [];
  return [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
}

/** 模型面判据（**纯函数**）。 */
export function judgeModelPriority(priority) {
  const list = Array.isArray(priority) ? priority : [];
  if (list.length === 0) {
    return { ok: false, unjudgeable: true, why: '读不到 neuron 的 `SOURCE_PRIORITY` ⇒ ⇒ 模型面这一格**没人判**' };
  }
  if (list[0] !== DOMESTIC_MODEL_SOURCE) {
    return { ok: false, why: '`SOURCE_PRIORITY` 第一项是 `' + list[0] + '` ⇒ ⇒ 不是国内源（魔搭）' };
  }
  return { ok: true, why: '第一项＝' + list[0] + '（魔搭）', first: list[0] };
}

/** 漏网判据：文本里出现上游直连字面量。 */
export function findUpstreamLiterals(text) {
  const hits = [];
  for (const u of UPSTREAM_LITERALS) {
    if (String(text || '').indexOf(u) >= 0) hits.push(u);
  }
  return hits;
}
/**
 * 仓内所有 pnpm 工程根（**有 `pnpm-lock.yaml` 的目录**⇒ ⇒ 工程根就在那儿）。
 *
 * ⚠️ **扫描面只认本仓自己的面** —— 2026-12-12 实测踩到两族「不是本仓的」：
 *   ❶ `.worktrees/` 里 **36 个本仓副本**（每个都带一份 `shadow-desktop/`）
 *      ⇒ ⇒ 判它们等于**判副本**（副本上没有本刀的 `.npmrc`）⇒ ⇒ 假红。
 *   ❷ `.local/` 里有一批**目录联接**（指向端脑等别的仓）⇒ ⇒ 跟进去就跑到
 *      别的仓的工程上去了（实测撞出 `shadow/telencephalon/apps/editor`）。
 * ⇒ ⇒ 治法：**不钻隐藏目录**（以 `.` 开头的一律跳过）＋ **不跟联接**
 *   （用 `lstatSync` 而不是 `statSync` ⇒ ⇒ 联接在 lstat 下是符号链接⇒ ⇒ 不进）。
 */
export function findPnpmRoots(root, depth = 0) {
  const out = [];
  const skip = new Set(['node_modules', 'target', 'build', 'dist', 'out', 'coverage', 'vendor', '.dart_tool']);
  let items = [];
  try { items = readdirSync(root); } catch (e) { return out; }
  if (items.indexOf('pnpm-lock.yaml') >= 0) out.push(root);
  if (depth >= 4) return out;
  for (const it of items) {
    if (skip.has(it) || it.startsWith('.')) continue;
    const p = join(root, it);
    let st = null;
    try { st = lstatSync(p); } catch (e) { continue; }
    // ⚠️ **联接／符号链接不进**（`lstat` 下它们不是目录 ⇒ ⇒ 自然被挡掉）
    if (st && st.isDirectory()) out.push(...findPnpmRoots(p, depth + 1));
  }
  return out;
}

/** 仓内 workflow 文件。 */
export function listWorkflows(dir) {
  let items = [];
  try { items = readdirSync(dir); } catch (e) { return []; }
  return items.filter((f) => f.endsWith('.yml') || f.endsWith('.yaml')).map((f) => join(dir, f));
}

/**
 * 主机面（**用户级**配置：§~/.cargo/config.toml§ ＋ §~/.npmrc§）
 *
 * ⚠️ **这一层在 CI 上不存在** ⇒ ⇒ ⇒ 那不是「判不了」，那是**不适用**
 *   （CI runner 上本来就没有「这台机器的用户级配置」这一说）⇒ ⇒ ⇒ 不计入分母
 *   ⇒ ⇒ ⇒ 但**存在时必须合规**（存在却指向上游 ⇒ ⇒ ⇒ 那就是红 ⇒ ⇒ 真问题）。
 *
 * @param {string|null} cargoText 用户级 cargo 配置文本（null＝不存在）
 * @param {string|null} npmText 用户级 npm 配置文本（null＝不存在）
 */
export function judgeHostLayer(cargoText, npmText) {
  const checks = [];
  if (cargoText !== null && cargoText !== undefined) {
    const v = judgeCargoSource(parseCargoSources(cargoText));
    checks.push({ rule: 'M5', target: '~/.cargo/config.toml', ok: v.ok, unjudgeable: false, why: v.why });
  }
  if (npmText !== null && npmText !== undefined) {
    const v = judgeNpmRegistry(parseNpmrc(npmText).registry);
    checks.push({ rule: 'M5', target: '~/.npmrc', ok: v.ok, unjudgeable: false, why: v.why });
  }
  return { applicable: checks.length > 0, checks };
}

/**
 * 逐条判（**每条判据一个单位**⇒ ⇒ 读数带分母）。
 * @returns {{checks: {rule:string,target:string,ok:boolean,unjudgeable:boolean,why:string}[], faces: object}}
 */
export function runChecks(repoRoot) {
  const checks = [];
  const faces = {};
  const add = (rule, target, verdict) => checks.push({ rule, target, ok: verdict.ok, unjudgeable: Boolean(verdict.unjudgeable), why: verdict.why });
  // ❶ M1 —— npm/pnpm
  const roots = findPnpmRoots(repoRoot);
  if (roots.length === 0) {
    add('M1', repoRoot, { ok: false, unjudgeable: true, why: '仓里一个 pnpm 工程都没找到 ⇒ ⇒ npm 面这一格没人判' });
  }
  for (const r of roots) {
    const npmrc = join(r, '.npmrc');
    if (!existsSync(npmrc)) {
      add('M1', r, { ok: false, why: '这个 pnpm 工程根没有 `.npmrc` ⇒ ⇒ 取件走哪条路没写（默认＝海外直连）' });
      continue;
    }
    const v = judgeNpmRegistry(parseNpmrc(readFileSync(npmrc, 'utf8')).registry);
    add('M1', r, v);
    if (v.ok && !faces.npm) faces.npm = v.why;
  }
  // ❷ M2 —— cargo
  const cargoCfg = join(repoRoot, '.cargo', 'config.toml');
  if (!existsSync(cargoCfg)) {
    add('M2', cargoCfg, { ok: false, why: '仓根没有 `.cargo/config.toml` ⇒ ⇒ cargo 取件走哪条路没写' });
  } else {
    const v = judgeCargoSource(parseCargoSources(readFileSync(cargoCfg, 'utf8')));
    add('M2', cargoCfg, v);
    if (v.ok) faces.cargo = v.why;
  }
  // ❸ M3 —— 模型面（跨仓：neuron）
  const rustPath = join(sibling(repoRoot, 'neuron'), 'src', 'models', 'supported.rs');
  if (!existsSync(rustPath)) {
    add('M3', rustPath, { ok: false, unjudgeable: true, why: '读不到 neuron 的 supported.rs ⇒ ⇒ 模型面这一格**没人判**（兄弟仓没检出？）' });
  } else {
    const v = judgeModelPriority(parseSourcePriority(readFileSync(rustPath, 'utf8')));
    add('M3', rustPath, v);
    if (v.ok) faces.model = v.why;
  }
  // ❹ M4 —— 漏网（workflow 里不许硬写上游直连）⇒ ⇒ **一格一判**（不是每个文件一判）
  const wfDir = join(repoRoot, '.github', 'workflows');
  const files = listWorkflows(wfDir);
  if (files.length === 0) {
    add('M4', wfDir, { ok: false, unjudgeable: true, why: '一个 workflow 都没扫到 ⇒ ⇒ 漏网那一格没人判' });
  } else {
    const leaks = [];
    for (const f of files) {
      const hits = findUpstreamLiterals(readFileSync(f, 'utf8'));
      if (hits.length > 0) leaks.push(f.replace(repoRoot, '.') + ' ⇒ ' + hits.join('、'));
    }
    add('M4', wfDir, leaks.length === 0
      ? { ok: true, why: files.length + ' 个 workflow 里没有上游直连字面量' }
      : { ok: false, why: '这些 workflow 里写死了上游直连 ⇒ ⇒ 国内优先被绕过：' + leaks.join('；') });
  }
  // ❺ M5 —— 主机面（**用户级**配置）⇒ ⇒ CI 上没有这一层 ⇒ ⇒ 「不适用」
  const home = homedir();
  const hostCargoPath = join(home, '.cargo', 'config.toml');
  const hostNpmrcPath = join(home, '.npmrc');
  const host = judgeHostLayer(
    existsSync(hostCargoPath) ? readFileSync(hostCargoPath, 'utf8') : null,
    existsSync(hostNpmrcPath) ? readFileSync(hostNpmrcPath, 'utf8') : null,
  );
  for (const c of host.checks) add('M5', c.target, c);
  faces.hostApplicable = host.applicable;
  faces.hostCount = host.checks.length;
  return { checks, faces };
}
/** 判据自检（**纯函数**⇒ ⇒ 零 I/O⇒ ⇒ 自检不会恒绿）。 */
function selfTest() {
  const cases = [];
  const add = (name, ok) => cases.push({ name, ok: ok === true });
  const npmrc = (r) => judgeNpmRegistry(parseNpmrc(r).registry);
  add('`.npmrc` 指向国内镜像 ⇒ ⇒ 绿', npmrc('registry=https://registry.npmmirror.com').ok);
  add('`.npmrc` 指向海外直连 ⇒ ⇒ 红（不许「配了但没生效」）', !npmrc('registry=https://registry.npmjs.org').ok);
  add('`.npmrc` 没有 `registry=` ⇒ ⇒ 红', !npmrc('# 只有注释').ok);
  const cargo = (t) => judgeCargoSource(parseCargoSources(t));
  add('cargo 源替换指向国内镜像 ⇒ ⇒ 绿', cargo('[source.crates-io]' + NL + 'replace-with = "rsproxy-cn"' + NL + '[source.rsproxy-cn]' + NL + 'registry = "sparse+https://rsproxy.cn/index/"').ok);
  add('cargo 没有 `replace-with` ⇒ ⇒ 红', !cargo('[profile.dev]' + NL + 'debug = "line-tables-only"').ok);
  add('cargo 源替换指向海外 ⇒ ⇒ 红', !cargo('[source.crates-io]' + NL + 'replace-with = "x"' + NL + '[source.x]' + NL + 'registry = "sparse+https://index.crates.io/"').ok);
  const prio = (t) => judgeModelPriority(parseSourcePriority(t));
  add('`SOURCE_PRIORITY` 第一项是魔搭 ⇒ ⇒ 绿', prio('pub const SOURCE_PRIORITY: &[&str] = &["modelscope", "hf-mirror", "huggingface"];').ok);
  add('`SOURCE_PRIORITY` 第一项不是魔搭 ⇒ ⇒ 红', !prio('pub const SOURCE_PRIORITY: &[&str] = &["huggingface", "hf-mirror"];').ok);
  add('读不到 `SOURCE_PRIORITY` ⇒ ⇒ **判不了**（不是红）', prio('const X: u8 = 1;').unjudgeable === true);
  add('workflow 里写死上游直连 ⇒ ⇒ 命中', findUpstreamLiterals('registry: https://registry.npmjs.org').length === 1);
  add('干净的工作流 ⇒ ⇒ 零命中', findUpstreamLiterals('registry: https://registry.npmmirror.com').length === 0);
  const host = judgeHostLayer('[source.crates-io]' + NL + 'replace-with = "rsproxy-cn"' + NL + '[source.rsproxy-cn]' + NL + 'registry = "sparse+https://rsproxy.cn/index/"', 'registry=https://registry.npmmirror.com' + NL);
  add('主机面两个文件都在且都合规 ⇒ ⇒ 两格都绿', host.applicable && host.checks.length === 2 && host.checks.every((c) => c.ok));
  add('主机面：用户级 `.npmrc` 指向上游 ⇒ ⇒ 红', judgeHostLayer(null, 'registry=https://registry.npmjs.org' + NL).checks.some((c) => !c.ok));
  add('主机面：没有用户级配置 ⇒ ⇒ **不适用**（既不是红、也不是判不了）', judgeHostLayer(null, null).applicable === false && judgeHostLayer(null, null).checks.length === 0);
  let failed = 0;
  for (const c of cases) { if (!c.ok) failed += 1; console.log((c.ok ? '✔' : '✘') + ' ' + c.name); }
  console.log('自检 ' + (cases.length - failed) + '/' + cases.length + ' 绿');
  return failed === 0 ? 0 : 1;
}

function main() {
  if (process.argv.includes('--self-test')) process.exit(selfTest());
  const { checks, faces } = runChecks(REPO_ROOT);
  const red = checks.filter((c) => !c.ok && !c.unjudgeable);
  const blind = checks.filter((c) => !c.ok && c.unjudgeable);
  const green = checks.filter((c) => c.ok);
  for (const c of red) console.error('✘ [' + c.rule + '] ' + c.target + ' ⇒ ⇒ ' + c.why);
  for (const c of blind) console.error('⚠ [' + c.rule + '] ' + c.target + ' ⇒ ⇒ ' + c.why);
  console.log('✔ 国内镜像优先闸：' + green.length + '/' + checks.length + ' 绿');
  if (faces.npm) console.log('  · npm/pnpm：' + faces.npm);
  if (faces.cargo) console.log('  · cargo：' + faces.cargo);
  if (faces.model) console.log('  · 模型面：' + faces.model);
  console.log('  · 主机面：' + (faces.hostApplicable
    ? (faces.hostCount + ' 格（用户级 cargo/npm 配置）')
    : '**不适用**（本机没有用户级配置 ⇒ ⇒ CI 上也没有这一层 ⇒ ⇒ 那一格**没有配置可判**）'));
  console.log('  · 读数：红 ' + red.length + ' ｜ 判不了 ' + blind.length + ' ｜ 绿 ' + green.length);
  // ⚠️ **「有红」优先于「判不了」** ⇒ ⇒ 否则「判不了」会把真红一起吞掉
  if (red.length > 0) process.exit(1);
  if (blind.length > 0) process.exit(2);
  process.exit(0);
}

/** 只有**直接被当脚本跑**时才 main。 */
const invokedDirectly = Boolean(process.argv[1]) && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) main();
