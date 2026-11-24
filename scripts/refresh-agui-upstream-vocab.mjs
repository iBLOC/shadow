#!/usr/bin/env node
/**
 * 上游 AG-UI 词表快照的**刷新器** —— 「手搓的线形状」这一族的治法
 * ============================================================================
 *
 * ## 它解决什么
 *
 * R4：**官方 npm 包没装进影仓两端** ⇒ ⇒ 两端的 AG-UI 线形状是**手搓**的
 * ⇒ ⇒ 上游改词表时**两端不会自动跟随** ⇒ ⇒ 「我们与上游一致」这件事
 * **从来没有人真正对着上游核过**。
 *
 * 本脚本把上游词表**取成仓内快照**（JSON）⇒ ⇒ 闸（check-agui-a2ui-wire.mjs 的 V 组）
 * 就能**对着上游**判「我们发的每一个事件类型都在官方词表里」。
 *
 * ⚠️ **第二份快照（I 组，2026-11-19 加）**：暂停那一族的**形状**——
 *   `Interrupt`（八字段）＋ 三个 outcome（success／interrupt／cancelled）＋
 *   它们的并集 ⇒ ⇒ 写进 `fixtures/a2ui/agui_upstream_interrupt_shapes.json`。
 *   「暂停不是失败」那一格的线上形状就钉在这份快照上（闸的 I 组对着它判）。
 *
 * ⚠️ **快照是脚本产物，不是手打的** —— 手打 31 个类型名，人眼迟早抄错一个
 *   ⇒ ⇒ 抽取时**不设长度下限**（一次教训：正则 `X{3,}` 把 3 字符的 `RAW` 漏了，
 *   而 `RAW` 恰恰是官方词表的一员 ⇒ ⇒ 靠逐字回读才发现）。
 *
 * ## 用法
 *
 *   node scripts/refresh-agui-upstream-vocab.mjs            # 取 registry latest 并写快照
 *   node scripts/refresh-agui-upstream-vocab.mjs --version=1.0.4
 *   node scripts/refresh-agui-upstream-vocab.mjs --check      # 只比对，不写（CI 友好）
 *
 * ⚠️ **需要网络与 npm** ⇒ ⇒ 它**不是闸**（闸不许依赖网络）⇒ ⇒ 它的名字不叫
 *   `check-*.mjs` ⇒ ⇒ 不进闸纪律的分母（见 scripts/check-gate-discipline.mjs）。
 *
 * 退出码：**0 绿（已写／一致）/ 1 红（有差异且 --check）/ 2 判不了（取不到上游）**。
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
export const SNAPSHOT_REL = 'fixtures/a2ui/agui_upstream_event_types.json';
/** 暂停那一族的**形状**快照（`Interrupt` 八字段 ＋ 三个 outcome ＋ 并集）。 */
export const INTERRUPT_SNAPSHOT_REL = 'fixtures/a2ui/agui_upstream_interrupt_shapes.json';
const PKG = '@ag-ui/core';

/** 形状快照要抽的五个声明（一手：`@ag-ui/core@1.0.5` 的 `version-*.d.ts`）。 */
const SHAPE_DECLARATIONS = [
  'Interrupt',
  'RunFinishedSuccessOutcome',
  'RunFinishedInterruptOutcome',
  'RunFinishedCancelledOutcome',
  'RunFinishedOutcome',
];

/** 版本号白名单（只放行官方那形态 ⇒ ⇒ 任何地方都不把它当自由文本用）。 */
export function assertVersion(v) {
  if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(v)) throw new Error('版本号形态不认：' + v);
  return v;
}

/** registry 元数据（**一手**：dist-tags + tarball URL + shasum）—— 不用 npm ⇒ ⇒ 不经 shell。 */
export async function registryMeta() {
  const res = await fetch('https://registry.npmjs.org/' + encodeURIComponent(PKG));
  if (!res.ok) throw new Error('registry 回了 ' + res.status);
  const j = await res.json();
  const latest = j['dist-tags'] && j['dist-tags'].latest;
  if (!latest) throw new Error('registry 没有 dist-tags.latest');
  return { latest: assertVersion(latest), doc: j };
}



/**
 * 抽 `declare enum EventType { ... }` 里的成员。
 * ⚠️ **不设长度下限** —— 3 字符的 `RAW` 也是官方词表的一员。
 */
export function extractEventTypes(source) {
  const at = source.indexOf('declare enum EventType');
  if (at < 0) throw new Error('这份声明里没有 `declare enum EventType`');
  const open = source.indexOf('{', at);
  const close = source.indexOf('\n}', open);
  if (open < 0 || close < 0) throw new Error('枚举的括号没配对');
  const body = source.slice(open + 1, close);
  const out = [];
  for (const line of body.split('\n')) {
    const t = line.trim();
    const eq = t.indexOf('=');
    if (eq < 0) continue;
    const key = t.slice(0, eq).trim();
    const q1 = t.indexOf('"', eq);
    const q2 = q1 < 0 ? -1 : t.indexOf('"', q1 + 1);
    if (q1 < 0 || q2 < 0) continue;
    const value = t.slice(q1 + 1, q2);
    if (!/^[A-Z][A-Z0-9_]*$/.test(key)) continue;
    out.push({ key, value });
  }
  return out;
}

/** 在解包后的 dist 里找到**声明了枚举的那个 .d.ts**（1.0.x 里 index.d.ts 只 re-export）。 */
export function findEnumFile(distDir) {
  for (const f of readdirSync(distDir).sort()) {
    if (!f.endsWith('.d.ts')) continue;
    const p = join(distDir, f);
    const s = readFileSync(p, 'utf8');
    if (s.includes('declare enum EventType')) return { file: f, source: s };
  }
  throw new Error('dist 里没有声明 EventType 枚举的 .d.ts');
}

/**
 * 抽一个 `type NAME = { ... };` 的**对象类型**块：字段名 ＋ 可选性 ＋ 判别字面量。
 * ⚠️ **不设长度下限**（`RAW` 那一次的教训同族）——字段名只验形态，不验长度。
 * ⚠️ JSDoc 行（`/**`、` *`、`*\/`）整行跳过 ⇒ ⇒ 官方文档里的英文句子不会被当成字段。
 */
export function extractObjectType(source, name, { requireDiscriminator = true } = {}) {
  const marker = 'type ' + name + ' = {';
  const at = source.indexOf(marker);
  if (at < 0) throw new Error('这份声明里没有 `type ' + name + ' = {`');
  const end = source.indexOf('\n};', at);
  if (end < 0) throw new Error('`type ' + name + '` 的块没闭合');
  const body = source.slice(at + marker.length, end);
  const fields = [];
  const required = [];
  let discriminator = null;
  for (const raw of body.split('\n')) {
    const t = raw.trim();
    if (!t || t.startsWith('/**') || t.startsWith('*') || t.startsWith('*/')) continue;
    const disc = t.match(/^type: "([a-z]+)";$/);
    if (disc) {
      discriminator = disc[1];
      continue;
    }
    const field = t.match(/^([a-z][A-Za-z0-9]*)(\?)?:/);
    if (!field) continue;
    fields.push(field[1]);
    if (!field[2]) required.push(field[1]);
  }
  // ⚠️ `Interrupt` 本身**没有**判别字面量（它不是并集成员）——只有三个
  //   outcome 才有 ⇒ ⇒ 这里按调用方的需要要求。
  if (requireDiscriminator && discriminator === null) {
    throw new Error('`type ' + name + '` 里没有判别字面量（`type: "…"`)');
  }
  return { fields, required, discriminator };
}

/** 抽 `type NAME = A | B | C;` 的并集。 */
export function extractUnion(source, name) {
  const marker = 'type ' + name + ' = ';
  const at = source.indexOf(marker);
  if (at < 0) throw new Error('这份声明里没有 `type ' + name + ' =`');
  const lineEnd = source.indexOf(';', at);
  if (lineEnd < 0) throw new Error('`type ' + name + '` 没有以 `;` 结束');
  const body = source.slice(at + marker.length, lineEnd);
  const members = body.split('|').map((s) => s.trim());
  for (const m of members) {
    if (!/^[A-Za-z][A-Za-z0-9]*$/.test(m)) throw new Error('`type ' + name + '` 的成员不是标识符：' + m);
  }
  return members;
}

/** 抽暂停那一族的形状（五个声明 ⇒ 一份快照内容）。 */
export function extractInterruptShapes(source) {
  const interrupt = extractObjectType(source, 'Interrupt', { requireDiscriminator: false });
  const interruptMeta = { fields: interrupt.fields, required: interrupt.required };
  const outcomes = {
    success: { type: 'RunFinishedSuccessOutcome', ...extractObjectType(source, 'RunFinishedSuccessOutcome') },
    interrupt: { type: 'RunFinishedInterruptOutcome', ...extractObjectType(source, 'RunFinishedInterruptOutcome') },
    cancelled: { type: 'RunFinishedCancelledOutcome', ...extractObjectType(source, 'RunFinishedCancelledOutcome') },
    union: extractUnion(source, 'RunFinishedOutcome'),
  };
  return { interrupt: interruptMeta, outcomes };
}

/** 取上游词表 ＋ 取证元数据（需要网络；**不经 npm、不经 shell**）。 */
export async function fetchUpstream(version, meta) {
  const doc = meta.doc;
  const entry = doc.versions && doc.versions[version];
  if (!entry) throw new Error('registry 里没有 ' + version + ' 这一版');
  const url = entry.dist && entry.dist.tarball;
  if (!url) throw new Error('registry 没给 tarball 地址');
  const res = await fetch(url);
  if (!res.ok) throw new Error('tarball 回了 ' + res.status);
  const bytes = Buffer.from(await res.arrayBuffer());
  const dir = mkdtempSync(join(tmpdir(), 'agui-upstream-'));
  try {
    const tgz = join(dir, 'package.tgz');
    writeFileSync(tgz, bytes);
    // ⚠️ **相对路径**：GNU tar 把带盘符的绝对路径（`C:\…`）当成
    //   「远程主机:路径」（冒号语义）⇒ ⇒ 「Cannot connect to C: resolve failed」
    //   ⇒ ⇒ 进目录再用相对文件名，两种 tar（GNU／bsdtar）都认。
    execFileSync('tar', ['-xzf', 'package.tgz'], { cwd: dir, stdio: 'ignore' });
    const distDir = join(dir, 'package', 'dist');
    if (!existsSync(distDir)) throw new Error('解包后没有 dist 目录');
    const found = findEnumFile(distDir);
    const members = extractEventTypes(found.source);
    const interruptShapes = extractInterruptShapes(found.source);
    return {
      package: PKG,
      version,
      source: {
        kind: 'npm-tarball',
        tarballUrl: url,
        tarballShasum: entry.dist.shasum,
        tarballIntegrity: entry.dist.integrity,
        declaration: 'declare enum EventType',
        file: 'package/dist/' + found.file,
      },
      eventTypes: members.map((m) => m.value),
      members,
      interruptShapes: {
        declarationFile: 'package/dist/' + found.file,
        declarations: SHAPE_DECLARATIONS,
        ...interruptShapes,
      },
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function diff(a, b) {
  const setB = new Set(b);
  const setA = new Set(a);
  return {
    added: b.filter((x) => !setA.has(x)),
    removed: a.filter((x) => !setB.has(x)),
  };
}

/** 形状快照里**参与比对**的语义段（provenance 不参与 ⇒ 元数据漂移不算差异）。 */
function semanticShapes(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return null;
  return JSON.stringify({ version: snapshot.version, interrupt: snapshot.interrupt, outcomes: snapshot.outcomes });
}

async function main() {
  const args = process.argv.slice(2);
  const checkOnly = args.includes('--check');
  const versionArg = (args.find((a) => a.startsWith('--version=')) || '').slice('--version='.length);
  if (versionArg) assertVersion(versionArg);
  const snapshotPath = join(REPO_ROOT, SNAPSHOT_REL);
  const shapesPath = join(REPO_ROOT, INTERRUPT_SNAPSHOT_REL);
  let upstream;
  try {
    const meta = await registryMeta();
    const version = versionArg || meta.latest;
    upstream = await fetchUpstream(version, meta);
  } catch (error) {
    console.error('❌ 判不了：取不到上游词表 ⇒ ⇒ ' + error.message);
    process.exit(2);
  }
  const old = existsSync(snapshotPath) ? JSON.parse(readFileSync(snapshotPath, 'utf8')) : null;
  const oldShapes = existsSync(shapesPath) ? JSON.parse(readFileSync(shapesPath, 'utf8')) : null;
  if (old) {
    const d = diff(old.eventTypes || [], upstream.eventTypes);
    console.log('上游 ' + upstream.package + '@' + upstream.version + ' ⇒ 词表 ' + upstream.eventTypes.length + ' 个');
    console.log('   · 与快照（' + (old.version || '?') + '）相比：新增 ' + d.added.length + ' ／ 删除 ' + d.removed.length);
    if (d.added.length) console.log('   · 新增：' + d.added.join(', '));
    if (d.removed.length) console.log('   · 删除：' + d.removed.join(', '));
    const shapesDrifted = oldShapes === null || semanticShapes(oldShapes) !== semanticShapes({
      version: upstream.version,
      interrupt: upstream.interruptShapes.interrupt,
      outcomes: upstream.interruptShapes.outcomes,
    });
    console.log('   · 形状快照（Interrupt ＋ outcomes）：' + (shapesDrifted ? '有漂移' : '一致'));
    if (checkOnly) {
      if (d.added.length || d.removed.length || old.version !== upstream.version) {
        console.error('❌ 快照与上游不一致 ⇒ ⇒ 跑一次不带 --check 的刷新');
        process.exit(1);
      }
      if (shapesDrifted) {
        console.error('❌ 形状快照与上游不一致 ⇒ ⇒ 跑一次不带 --check 的刷新');
        process.exit(1);
      }
      console.log('✅ 快照与上游一致（' + upstream.version + '）');
      process.exit(0);
    }
  }
  const snapshot = {
    package: upstream.package,
    version: upstream.version,
    retrievedAt: new Date().toISOString().slice(0, 10),
    source: upstream.source,
    eventTypes: upstream.eventTypes,
  };
  const shapesSnapshot = {
    package: upstream.package,
    version: upstream.version,
    retrievedAt: new Date().toISOString().slice(0, 10),
    source: {
      kind: upstream.source.kind,
      tarballUrl: upstream.source.tarballUrl,
      tarballShasum: upstream.source.tarballShasum,
      tarballIntegrity: upstream.source.tarballIntegrity,
      declarationFile: upstream.interruptShapes.declarationFile,
      declarations: upstream.interruptShapes.declarations,
    },
    interrupt: upstream.interruptShapes.interrupt,
    outcomes: upstream.interruptShapes.outcomes,
  };
  mkdirSync(join(REPO_ROOT, 'fixtures', 'a2ui'), { recursive: true });
  writeFileSync(snapshotPath, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
  writeFileSync(shapesPath, JSON.stringify(shapesSnapshot, null, 2) + '\n', 'utf8');
  console.log('✅ 已写快照：' + SNAPSHOT_REL + '（' + upstream.version + ' ／ ' + upstream.eventTypes.length + ' 个类型）');
  console.log('✅ 已写快照：' + INTERRUPT_SNAPSHOT_REL + '（' + upstream.version + ' ／ Interrupt ' +
    shapesSnapshot.interrupt.fields.length + ' 字段 ＋ ' + Object.keys(shapesSnapshot.outcomes).length + ' 个 outcome 段）');
}

if (process.argv[1] && process.argv[1].endsWith('refresh-agui-upstream-vocab.mjs')) {
  main().catch((error) => {
    console.error('❌ 判不了：' + (error && error.message ? error.message : String(error)));
    process.exit(2);
  });
}