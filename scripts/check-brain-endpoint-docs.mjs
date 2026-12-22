#!/usr/bin/env node
/**
 * 大脑地址口径的**文档面闸** —— 把「文档只描述已提交行为」做成尺子。
 *
 * # 这道闸防的是什么（2026-12-22 真机事故那一刀**剩下**的那一面）
 *
 * 那一刀把**代码面**修好了（Tauri 形态运行时实际口优先／构建期地址探不通就作废／
 * release 档缺内嵌前端 ⇒ ⇒ 编译期就红）⇒ ⇒ 但**文档面**还在讲**旧世界**：
 *   · shadow-desktop/README.md 说「纯 Web 构建需要另有大脑在 127.0.0.1:60080 提供服务」
 *     「宿主起面：bind :60080」「默认地址 = buildTimeEncephalonUrl() ?? 60080」；
 *   · shadow-desktop/web/README.md 把 60080 写成「桌面 sidecar 的默认口」，
 *     nginx 例子把五条 proxy_pass 全指向 60080；
 *   · 根 README.md 还留着一句「大脑 :60080」。
 *
 * ⇒ ⇒ 端口随机化之后那些口**一个都不存在** ⇒ ⇒ 读者照着文档做 ⇒ ⇒
 * 连**自己那张脑面在哪个口**都找不到 ⇒ ⇒ **失败长得像成功**。
 *
 * # 判据族（4 条）
 *
 *   R1 现状真相源三份文档里**退役的写死口零容忍**（逐字不许出现）
 *   R2 桌面端 README 必须写清**已提交**的地址模型（逐字锚点）
 *   R3 web README 的默认口必须写明「端口 0 ＝ 不可连」（逐字锚点）
 *   R4 出包门那一句必须在桌面端 README 里（内嵌前端 ＋ pnpm build）
 *
 * ⚠️ **面里只有「现状真相源」** —— 带日期的决策记录与实测纪要在史证族里
 * ⇒ ⇒ 那些地方允许出现旧口（那是**史**，不是**现状**）⇒ ⇒ 本闸不碰。
 *
 * # 用法
 *
 *   node scripts/check-brain-endpoint-docs.mjs             # 普通跑
 *   node scripts/check-brain-endpoint-docs.mjs --self-test # 变异自检
 *
 * 退出码：0 绿 ／ 1 红 ／ 2 判不了。
 */
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');

/** 受管面 —— 现状真相源三份。 */
export const FACES = [
  { id: 'root-readme', rel: 'README.md' },
  { id: 'desktop-readme', rel: 'shadow-desktop/README.md' },
  { id: 'web-readme', rel: 'shadow-desktop/web/README.md' },
];

/** 端口随机化之前那个写死的默认口 —— 文档面**零容忍**。 */
export const RETIRED_PORT = '60080';

/** R2：桌面端 README 的地址模型锚点（逐字）。 */
export const DESKTOP_ANCHORS = ['127.0.0.1:0', '运行时实际', 'VITE_PREFRONTAL_URL'];

/** R3：web README 的默认口锚点（逐字）。 */
export const WEB_ANCHORS = ['127.0.0.1:0', '不可连'];

/** R4：出包门那一句的锚点（逐字）。 */
export const BUILD_GATE_ANCHORS = ['内嵌前端', 'pnpm build'];

/** 逐字计数（不用正则）。 */
export function countOf(src, needle) {
  if (!src || !needle) return 0;
  return src.split(needle).length - 1;
}

/** 判据本体 —— **纯函数**（文档内容进 ⇒ ⇒ 违例出 ⇒ ⇒ 判据能脱离磁盘直接钉）。 */
export function violationsIn(docs) {
  const v = [];
  const get = (id) => docs[id] || '';

  // R1 退役口零容忍
  for (const f of FACES) {
    const n = countOf(get(f.id), RETIRED_PORT);
    if (n > 0) {
      v.push('R1 退役口 ' + RETIRED_PORT + '：' + f.rel + ' 出现 ' + n + ' 次（端口已随机化 ⇒ ⇒ 文档不许再把它当默认口）');
    }
  }

  // R2 桌面端 README 的地址模型（逐字锚点）
  for (const a of DESKTOP_ANCHORS) {
    if (!get('desktop-readme').includes(a)) {
      v.push('R2 桌面端地址模型：shadow-desktop/README.md 缺 ' + JSON.stringify(a));
    }
  }

  // R3 web README 的默认口口径
  for (const a of WEB_ANCHORS) {
    if (!get('web-readme').includes(a)) {
      v.push('R3 web 默认口：shadow-desktop/web/README.md 缺 ' + JSON.stringify(a));
    }
  }

  // R4 出包门那一句
  for (const a of BUILD_GATE_ANCHORS) {
    if (!get('desktop-readme').includes(a)) {
      v.push('R4 出包门：shadow-desktop/README.md 缺 ' + JSON.stringify(a));
    }
  }

  return v;
}

/** 读三份受管文档；读不到 ⇒ ⇒ 判不了（不是绿）。 */
function readFaces() {
  const out = {};
  for (const f of FACES) {
    const p = join(ROOT, ...f.rel.split('/'));
    if (!existsSync(p)) return null;
    out[f.id] = readFileSync(p, 'utf8');
  }
  return out;
}

if (!process.argv.includes('--self-test')) {
  const docs = readFaces();
  if (!docs) {
    console.error('[check-brain-endpoint-docs] ❌ 判不了 —— 读不到受管文档');
    process.exit(2);
  }
  const v = violationsIn(docs);
  if (v.length) {
    console.error('[check-brain-endpoint-docs] ❌ ' + v.length + ' 条不成立：');
    for (const line of v) console.error('  · ' + line);
    process.exit(1);
  }
  console.log('[check-brain-endpoint-docs] ✔ 文档面与已提交行为一致（R1 退役口零容忍／R2 桌面端地址模型／R3 web 默认口＝端口 0／R4 出包门那句话在）');
  process.exit(0);
}

const MUTATIONS = [
  {
    name: '变异① 文档把退役的写死口又写回去',
    mutate: (d) => { d['desktop-readme'] = d['desktop-readme'] + '（默认口 60080）'; },
    expectIn: (v) => v.some((x) => x.startsWith('R1')),
  },
  {
    name: '变异② 桌面端 README 不再写「运行时实际口」（回到旧优先级口径）',
    mutate: (d) => { d['desktop-readme'] = d['desktop-readme'].split('运行时实际').join('运行时设置'); },
    expectIn: (v) => v.some((x) => x.startsWith('R2')),
  },
  {
    name: '变异③ web README 的默认口口径被摘（不写端口 0 ＝ 不可连）',
    mutate: (d) => { d['web-readme'] = d['web-readme'].split('127.0.0.1:0').join('127.0.0.1:PORT'); },
    expectIn: (v) => v.some((x) => x.startsWith('R3')),
  },
  {
    name: '变异④ 出包门那一句被摘（文档不再提醒先 pnpm build）',
    mutate: (d) => { d['desktop-readme'] = d['desktop-readme'].split('内嵌前端').join('前端资源'); },
    expectIn: (v) => v.some((x) => x.startsWith('R4')),
  },
];

const real = readFaces();
if (!real) {
  console.error('[check-brain-endpoint-docs] ❌ 判不了 —— 真仓文档缺了');
  process.exit(2);
}
if (violationsIn(real).length) {
  console.error('[check-brain-endpoint-docs] ❌ 真仓本身不绿 —— 自检前提不成立');
  process.exit(1);
}

let failures = 0;
for (const m of MUTATIONS) {
  const mutated = { ...real };
  m.mutate(mutated);
  const v = violationsIn(mutated);
  if (!m.expectIn(v)) {
    console.error('[check-brain-endpoint-docs] ❌ ' + m.name + ' ⇒ 闸没红（尺子是假的）');
    failures++;
  } else {
    console.log('[check-brain-endpoint-docs] ✔ ' + m.name + ' ⇒ 精确红在预期判据');
  }
}
if (failures) {
  console.error('[check-brain-endpoint-docs] ❌ ' + failures + '/' + MUTATIONS.length + ' 条变异没被抓住 ⇒ 自检红');
  process.exit(1);
}
console.log('[check-brain-endpoint-docs] ✔ 自检 ' + MUTATIONS.length + '/' + MUTATIONS.length + '（正控 ＋ ' + MUTATIONS.length + ' 条变异全被抓住）');
process.exit(0);
