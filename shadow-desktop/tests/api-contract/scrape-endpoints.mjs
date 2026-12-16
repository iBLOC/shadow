#!/usr/bin/env node
/**
 * Static analysis pass over the encephalon client source that extracts every
 * HTTP endpoint the desktop client depends on. Output is committed at
 * `tests/api-contract/endpoints.json`.
 *
 * Approach: for each file, look at every line that contains `request<`
 * or `fetch(` and grab the next 5 lines as a "window". Inside the window
 * extract:
 *   - the first path literal that begins with `/api/encephalon/`
 *   - the first `method:` keyword
 *
 * If no method keyword is found in the window we default to GET. This
 * is lossy for unusual formatting but matches the project's prettier
 * output where method: 'POST' is on the line of the call or adjacent.
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..', '..');

const ADMIN_PREFIXES = ['/api/encephalon/admin/'];

const SOURCES = [
  resolve(ROOT, 'src/lib/encephalonClient.ts'),
  resolve(ROOT, 'src/pages/EncephalonStatusPage.tsx'),
  resolve(ROOT, 'tests/tauri-e2e/state-reset.ts'),
];

function isAdmin(p) {
  return ADMIN_PREFIXES.some((pre) => p.startsWith(pre));
}

function templatizePath(raw) {
  // Map each `${<ident>}` to its own placeholder. Falls back to
  // {id} for non-identifier expressions like `${encodeURIComponent(x)}`.
  return raw.replace(/\$\{([^}]+)\}/g, (_, expr) => {
    const trimmed = expr.trim();
    const ident = trimmed.startsWith('encodeURIComponent(')
      ? trimmed.slice('encodeURIComponent('.length, -1)
      : trimmed;
    return `{${ident}}`;
  });
}

function substituteParams(templatized) {
  return templatized
    .replaceAll('{id}', 'probe')
    .replaceAll('{name}', 'probe-agent')
    .replaceAll('{version}', '0.0.0')
    .replaceAll('{serverId}', 'probe-mcp')
    .replaceAll('{agentName}', 'probe-agent')
    .replaceAll('{providerId}', 'probe-provider')
    .replaceAll('{nodeId}', 'probe-node');
}

// Lines that look like the start of a `this.request<T>(` or `fetch(` call
// OR contain the start of a template-literal path.
const CALL_START = /\b(request\s*<[^>]+>\s*\(|fetch\s*\(\s*`?\$\{(?:this\.)?baseUrl\})/;

const seen = new Map();

for (const src of SOURCES) {
  if (!existsSync(src)) continue;
  const rel = src.replace(`${ROOT}${sep}`, '');
  const text = readFileSync(src, 'utf8');
  const lines = text.split('\n');

  for (let i = 0; i < lines.length; i++) {
    if (!CALL_START.test(lines[i])) continue;
    // Look at the current line plus the next 5 lines for path + method.
    const window = lines.slice(i, i + 6).join('\n');

    // First path literal that begins with /api/encephalon/.
    const pathMatch =
      window.match(/['"]([^'"\n]*\/api\/encephalon\/[^'"\n]*)['"]/) ||
      window.match(/`([^`\n]*\/api\/encephalon\/[^`\n]*)`/);
    if (!pathMatch) continue;
    const pathRaw = pathMatch[1];
    if (!pathRaw.startsWith('/api/encephalon')) continue;

    const methodMatch = window.match(/method\s*:\s*['"]?([A-Z]+)['"]?/);
    const method = methodMatch ? methodMatch[1].toUpperCase() : 'GET';

    const templatized = templatizePath(pathRaw);
    const key = `${method} ${templatized}`;
    if (seen.has(key)) continue;

    seen.set(key, {
      method,
      path: templatized,
      probePath: substituteParams(templatized),
      needsAdmin: isAdmin(templatized),
      source: `${rel}:${i + 1}`,
    });
  }
}

const endpoints = Array.from(seen.values()).sort(
  (a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method),
);

/**
 * 独立大脑 server 形态的**口径地址**（**只属于那个形态**）—— 真源在
 * `tests/support/encephalon-endpoint.ts`（尺子逐字对账它）。
 *
 * ⚠️⚠️ **它**不是**探针地址**（2026-12-14）—— 探针地址由**运行方**给
 * （`SHADOW_ENCEPHALON_URL`）⇒ ⇒ 那一族**必须显式给地址**
 * （`requireStandaloneServerUrl`）⇒ ⇒ 于是这个写死的口**只**回答
 * 「这一族打的是**哪张面**」⇒ ⇒ 而「**这一次**的地址从哪来」单独记在
 * `addressSource` 里 ⇒ ⇒ 「探针地址来源」从此**在产物里看得见**。
 */
const STANDALONE_SERVER_DEFAULT_URL = 'http://127.0.0.1:60080';

/** 这一次跑**显式给**的地址（没给 ⇒ 空串 ⇒ 那一族会判「没测」）。 */
const explicitUrl = (process.env.SHADOW_ENCEPHALON_URL ?? '').trim();

const output = {
  version: 1,
  scrapedAt: new Date().toISOString(),
  // ⚠️ **单一真源**（2026-12-10）在 `tests/support/encephalon-endpoint.ts`；
  //    但 `.mjs` **读不了 `.ts`**（node 的类型剥离不在 CI 的保证里）⇒ ⇒
  //    这里留一份**记录用**的副本 ⇒ ⇒ 尺子 `tests/lib/encephalonEndpointSource.test.ts`
  //    **逐字对账**它与真源一致 ⇒ ⇒ 漂移即红（不许两份悄悄分叉）。
  //
  // ⚠️ **2026-12-14 那一刀**：这一族从「回落一个写死的口」改成
  //    「**必须显式给地址**」⇒ ⇒ 下面这两个字段把「面」与「地址来源」分开记
  //    ⇒ ⇒ 谁再想把 60080 当探针地址，尺子会看见 `addressSource` 说「没给」。
  form: 'standalone-encephalon-server',
  baseUrl: STANDALONE_SERVER_DEFAULT_URL,
  // ⚠️ **这里记的是「规则」，不是「这一次读到了什么」** ⇒ ⇒ 产物**跨跑稳定**
  //   （否则「活跑那次」与「没给地址那次」会把同一个文件写成两个样子
  //   ⇒ ⇒ 而那正是「**哪个是真相**」被搞糊的形状）⇒ ⇒ 这一次到底打了哪个口
  //   ⇒ ⇒ 打在**控制台**与**台架的读数**里（那儿才是活的地方）。
  addressRule: 'SHADOW_ENCEPHALON_URL（必须显式给；没给 ⇒ 这一族判「没测」）',
  endpointCount: endpoints.length,
  endpoints,
};

const outPath = resolve(__dirname, 'endpoints.json');
const dir = dirname(outPath);
if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
writeFileSync(outPath, JSON.stringify(output, null, 2) + '\n', 'utf8');

console.log(`[scrape-endpoints] wrote ${endpoints.length} endpoints to ${outPath}`);
console.log(
  `[scrape-endpoints] 面 = ${output.form} ｜ 口径地址 = ${output.baseUrl} ｜ ` +
    `这次的地址来源 = ` +
    (explicitUrl.length > 0
      ? `SHADOW_ENCEPHALON_URL（${explicitUrl}）`
      : 'standalone-server-default（未显式给 ⇒ 这一族会判「没测」）'),
);
