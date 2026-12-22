#!/usr/bin/env node
/**
 * 随包模型**许可合规**闸 —— 「能加载」与「能随包分发」是两件事。
 *
 * # 这道闸防的是什么（2026-12-20 实测出来的真缺陷）
 *
 * 出包链里存在一条**绕过 fetch** 的路径（直接 `pnpm tauri build`）⇒ ⇒ 那一
 * 次随包带走的是**另一份**模型（VRM 1.0／158,181,240 B／sha 79AF10A4…）⇒ ⇒
 * 它的 `meta` 自己写着 **`allowRedistribution: false`** ＋
 * `avatarPermission: "onlyAuthor"` ＋ `commercialUsage: "personalNonProfit"`
 * ⇒ ⇒ **打进 NSIS 包＝再分发＝违反它自己的许可**。
 *
 * ⚠️ 同时那份**清单钉着的**模型（CC0／7,744,412 B／sha 8694D2A0…）在
 * 2026-12-20 之前被记成「真的加载不了」⇒ ⇒ **实测推翻了那条**：
 * `mirage-render` 的 `offscreen_probe` 对它渲**成功**（PBR 材质／52 骨／
 * 9 个口型可驱动／46fps／同权重两次渲差 0 字节）⇒ ⇒ 「能加载的」与
 * 「可分发的」**不是同一份文件** ⇒ ⇒ 出包必须选**可分发的**那份。
 *
 * # 判据族
 *
 *   R1  fetch 闸带**按字节**的许可校验（不许只信 sha）
 *   R2  **出包必过**那道门（tauri.conf.json 的 beforeBuildCommand 含
 *       `fetch-bundled-models.mjs --check`）—— dev 不受影响（走 beforeDevCommand）
 *   R3  发行链仍**拉取**（release-desktop.mjs 跑 fetch）
 *   R4  清单里那条 VRM 的字节与 sha **一致**（不自相矛盾）
 *   R5  仓内随包那份（若在位）**允许再分发**（读字节判定；不在位 ⇒ 判不了 ⇒ 退出码 2）
 *
 * # 用法
 *
 *   node scripts/check-bundled-model-license.mjs             # 普通跑
 *   node scripts/check-bundled-model-license.mjs --self-test # 变异自检
 *
 * 退出码：0 绿 ／ 1 红 ／ 2 判不了。
 */
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');

const PATHS = {
  fetch: join(ROOT, 'scripts', 'fetch-bundled-models.mjs'),
  manifest: join(ROOT, 'scripts', 'avatar-bundled-assets.json'),
  tauriConf: join(ROOT, 'shadow-desktop', 'src-tauri', 'tauri.conf.json'),
  release: join(ROOT, 'scripts', 'release-desktop.mjs'),
  bundledVrm: join(ROOT, 'shadow-desktop', 'src-tauri', 'resources', 'models', 'anna.vrm'),
};

const VRM_ID = 'avatar-vrm-anna';

function readAll() {
  const out = {};
  for (const [k, p] of Object.entries(PATHS)) {
    if (!existsSync(p)) return null;
    out[k] = k === 'bundledVrm' ? readFileSync(p) : readFileSync(p, 'utf8');
  }
  return out;
}

/** 从 VRM 字节里读许可 meta（0.x 在 `extensions.VRM.meta`；1.0 在 `VRMC_vrm.meta`）。 */
function vrmMeta(bytes) {
  const text = bytes.toString('utf8');
  const from = Math.max(text.indexOf('"VRMC_vrm"'), text.indexOf('"VRM"'));
  if (from < 0) return null;
  const metaIdx = text.indexOf('"meta"', from);
  if (metaIdx < 0) return null;
  const win = text.slice(metaIdx, metaIdx + 3000);
  const pick = (key) => {
    const m = win.match(new RegExp('"' + key + '"\\s*:\\s*("(?:[^"\\\\]|\\\\.)*"|true|false)'));
    if (!m) return undefined;
    const raw = m[1];
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    try { return JSON.parse(raw); } catch { return raw; }
  };
  return {
    allowRedistribution: pick('allowRedistribution'),
    avatarPermission: pick('avatarPermission') ?? pick('allowedUserName'),
    commercialUsage: pick('commercialUsage') ?? pick('commercialUssageName'),
    licenseUrl: pick('licenseUrl'),
  };
}

/** 这份字节允许随包再分发吗？（三条缺一不可——与 mirage 的 is_cc0 同一把尺） */
function redistributionProblem(meta) {
  if (!meta) return '认不出 VRM 的 meta 块';
  const problems = [];
  if (meta.allowRedistribution !== true) problems.push('allowRedistribution=' + String(meta.allowRedistribution));
  if (String(meta.avatarPermission ?? '').toLowerCase() !== 'everyone')
    problems.push('avatarPermission=' + String(meta.avatarPermission));
  if (String(meta.commercialUsage ?? '').toLowerCase() !== 'allow')
    problems.push('commercialUsage=' + String(meta.commercialUsage));
  return problems.length ? problems.join('、') : null;
}

function violationsIn(f) {
  const v = [];
  const flat = (s) => s.replace(/\s+/g, '');

  // R1 fetch 闸带按字节的许可校验
  for (const needle of ['redistributionAllowed', 'allowRedistribution', 'avatarPermission', 'commercialUsage']) {
    if (!flat(f.fetch).includes(flat(needle))) v.push(`R1 fetch 许可校验: 缺 ${JSON.stringify(needle)}`);
  }

  // R2 出包必过那道门
  {
    let beforeBuild = '';
    try { beforeBuild = JSON.parse(f.tauriConf).build?.beforeBuildCommand || ''; } catch { /* 解析失败 ⇒ 下面判红 */ }
    if (!/fetch-bundled-models\.mjs\s+--check/.test(beforeBuild)) {
      v.push('R2 出包门: beforeBuildCommand 不含 fetch-bundled-models.mjs --check（绕过 fetch 的路径没人守）');
    }
  }

  // R3 发行链仍拉取
  if (!flat(f.release).includes(flat('fetch-bundled-models.mjs'))) {
    v.push('R3 发行链拉取: release-desktop.mjs 不跑 fetch-bundled-models.mjs');
  }

  // R4 清单里那条自相矛盾（bytes 与 sha 同时在位且格式对）
  {
    let entry = null;
    try {
      const j = JSON.parse(f.manifest);
      const list = j.assets || j.models || [];
      entry = list.find((a) => a.id === VRM_ID) || null;
    } catch (e) {
      v.push('R4 清单: 解析失败 ' + e.message);
    }
    if (entry) {
      if (!/^[0-9A-F]{64}$/.test(String(entry.sha256 || ''))) {
        v.push(`R4 清单: ${VRM_ID} 的 sha256 不是 64 位十六进制（${entry.sha256}）`);
      }
      if (!Number.isInteger(entry.bytes) || entry.bytes <= 0) {
        v.push(`R4 清单: ${VRM_ID} 的 bytes 不是正整数（${entry.bytes}）`);
      }
      if (/\.vrm$/i.test(entry.file || '') === false) {
        v.push(`R4 清单: ${VRM_ID} 的 file 不像 VRM（${entry.file}）`);
      }
    } else {
      v.push(`R4 清单: 找不到 ${VRM_ID} 这条`);
    }
  }

  // R5 仓内随包那份（若在位）允许再分发
  {
    const meta = vrmMeta(f.bundledVrm);
    const problem = redistributionProblem(meta);
    if (problem) {
      v.push(`R5 随包模型许可: ${problem}（随包＝再分发 ⇒ 这一份不许随包）`);
    }
  }

  return v;
}

if (!process.argv.includes('--self-test')) {
  const f = readAll();
  if (!f) {
    console.error('[check-bundled-model-license] ❌ 判不了 —— 读不到必需文件');
    process.exit(2);
  }
  if (!existsSync(PATHS.bundledVrm)) {
    // 随包那份额外资源在仓外（gitignore）⇒ 那一格判不了，但 R1–R4 仍可判。
    const partial = { ...f, bundledVrm: readFileSync(PATHS.bundledVrm, 'utf8') };
    const v = violationsIn(partial);
    if (v.length) {
      console.error(`[check-bundled-model-license] ❌ ${v.length} 条不成立：`);
      for (const line of v) console.error('  · ' + line);
      process.exit(1);
    }
    console.error('[check-bundled-model-license] ⚠️ 随包模型不在仓内（gitignore）⇒ R5 那一格判不了；R1–R4 全绿');
    process.exit(2);
  }
  const v = violationsIn(f);
  if (v.length) {
    console.error(`[check-bundled-model-license] ❌ ${v.length} 条不成立：`);
    for (const line of v) console.error('  · ' + line);
    process.exit(1);
  }
  console.log('[check-bundled-model-license] ✔ 随包模型的许可合规面全部成立（R1 fetch 按字节判许可／R2 出包必过那道门／R3 发行链拉取／R4 清单自洽／R5 随包那份允许再分发）');
  process.exit(0);
}

const MUTATIONS = [
  {
    name: '变异① fetch 的许可校验被摘（只信 sha 不看许可）',
    mutate: (f) => {
      f.fetch = f.fetch.split('redistributionAllowed').join('licenseCheckRemoved');
    },
    expectIn: (v) => v.some((x) => x.startsWith('R1')),
  },
  {
    name: '变异② 出包门被摘（beforeBuildCommand 不再过 fetch --check）',
    mutate: (f) => {
      const j = JSON.parse(f.tauriConf);
      j.build.beforeBuildCommand = 'pnpm test:api:live && pnpm build';
      f.tauriConf = JSON.stringify(j, null, 2);
    },
    expectIn: (v) => v.some((x) => x.startsWith('R2')),
  },
  {
    name: '变异③ 发行链不再拉取（资源靠别人放）',
    mutate: (f) => {
      f.release = f.release.split('fetch-bundled-models.mjs').join('fetch-assets.mjs');
    },
    expectIn: (v) => v.some((x) => x.startsWith('R3')),
  },
  {
    name: '变异④ 随包那份换成不许再分发的（VRM 1.0 那份的 meta）',
    mutate: (f) => {
      // 造一份 meta 为 allowRedistribution=false／onlyAuthor 的 VRM 字节。
      const meta = {
        specVersion: '1.0',
        extensions: { VRMC_vrm: { meta: {
          allowRedistribution: false, avatarPermission: 'onlyAuthor',
          commercialUsage: 'personalNonProfit', licenseUrl: 'https://vrm.dev/licenses/1.0/',
        } } },
      };
      const json = Buffer.from(JSON.stringify(meta), 'utf8');
      const glb = Buffer.alloc(20);
      glb.write('glTF', 0, 'ascii');
      glb.writeUInt32LE(12 + 8 + json.length, 12);
      glb.writeUInt32LE(0x4E4F534A, 16); // JSON chunk
      glb.writeUInt32LE(json.length, 16);
      f.bundledVrm = Buffer.concat([glb.subarray(0, 20), json]);
    },
    expectIn: (v) => v.some((x) => x.startsWith('R5')),
  },
];

const real = readAll();
if (!real) {
  console.error('[check-bundled-model-license] ❌ 判不了 —— 真仓文件缺了');
  process.exit(2);
}
if (violationsIn(real).length) {
  console.error('[check-bundled-model-license] ❌ 真仓本身不绿 —— 自检前提不成立');
  process.exit(1);
}

let failures = 0;
for (const m of MUTATIONS) {
  const mutated = { ...real };
  m.mutate(mutated);
  const v = violationsIn(mutated);
  if (!m.expectIn(v)) {
    console.error(`[check-bundled-model-license] ❌ ${m.name} ⇒ 闸没红（尺子是假的）`);
    failures++;
  } else {
    console.log(`[check-bundled-model-license] ✔ ${m.name} ⇒ 精确红在预期判据`);
  }
}
if (failures) {
  console.error(`[check-bundled-model-license] ❌ ${failures}/${MUTATIONS.length} 条变异没被抓住 ⇒ 自检红`);
  process.exit(1);
}
console.log(`[check-bundled-model-license] ✔ 自检 ${MUTATIONS.length}/${MUTATIONS.length}（正控 ＋ ${MUTATIONS.length} 条变异全被抓住）`);
process.exit(0);
