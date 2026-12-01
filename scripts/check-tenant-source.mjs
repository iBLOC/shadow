#!/usr/bin/env node
/**
 * 读面租户闸 —— 「读错了桶」不许长得像「没有记忆」
 * ============================================================================
 *
 * ## 它钉什么
 *
 * 2026-12-01 取证：端脑 `src/api/hippocampus_public.rs` 里**五处**写死
 * `let tenant = "default"`，而本体／记忆的**写**走 `crate::hippo_store`
 * （它用 `hippo_auth()` —— 挂了设备身份的机器上是 **persona 租户**）
 * ⇒ ⇒ 有身份的机器上「写进去的看不见」：图是空的、统计是 0、按 id 查是
 * 404 —— 而数据就在隔壁那一格里。
 *
 * ⇒ ⇒ 这不是「读不到」，是**读错了桶**：失败长得像成功（「没有记忆」其实是
 * 「看错了地方」）⇒ ⇒ 只能靠闸提前钉住，因为代码编译得过、跑得起来、
 * 界面上也不报错。
 *
 * ## 四条
 *
 *   T1 **写面按身份派生**：`hippo_store` 的 `HippoAuth::new` 从凭据的
 *      persona 派生租户（缺省才落到 `DEFAULT_TENANT`）—— 这是**真源**。
 *   T2 **读面不写死**：`api/hippocampus_public.rs` 里每一处 `let tenant = …`
 *      都必须赋 `hippo_tenant()`（不许字面量），且这样的赋值至少五处
 *      （图面 ＋ 四张预览面）。
 *   T3 **读面助手同源**：`fn hippo_tenant()` 的函数体必须调 `hippo_auth()`
 *      —— 助手自己另造一个来源，等于把 T2 绕过去了。
 *   T4 **行为级见证在位**：`tests/hippocampus_read_tenant_e2e.rs` 用环境身份
 *      切租户、断言图面**跟着切**（写死在字面量上的实现过不了那一条）。
 *
 * ## 用法
 *
 *   node scripts/check-tenant-source.mjs              # 判
 *   node scripts/check-tenant-source.mjs --self-test  # 判据自检（N/N）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（源没读全 ⇒ ≠ 没问题）。
 */

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { sibling } from './lib/sibling-repo.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const NL = String.fromCharCode(10);

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 4;

/** 读面文件里 `let tenant = …` 至少这么多处（图面 ＋ 四张预览面）。 */
const MIN_READ_FACES = 5;

/** 从 `from` 锚切到 `to` 锚（**语义切段**——裸搜整份文件会被邻居顶缸）。 */
export function segmentBetween(src, from, to) {
  if (!src) return '';
  const start = src.indexOf(from);
  if (start < 0) return '';
  const rest = src.slice(start);
  const end = to ? rest.indexOf(to) : -1;
  return end >= 0 ? rest.slice(0, end) : rest;
}

/** 去掉注释（行注释 ＋ 块注释）⇒ ⇒ 判「代码」的规则都吃剥过的。 */
export function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .split(NL)
    .map((line) => {
      let idx = -1;
      for (let i = 0; i + 1 < line.length; i++) {
        if (line[i] === '/' && line[i + 1] === '/' && line[i - 1] !== ':') {
          idx = i;
          break;
        }
      }
      return idx >= 0 ? line.slice(0, idx) : line;
    })
    .join(NL);
}

/**
 * 纯函数：源文件内容 ⇒ 结论。
 * ⚠️ **零 I/O** ⇒ ⇒ 自检喂合成夹具 ⇒ ⇒ 自检不会恒绿。
 */
export function evaluate(sources) {
  const findings = [];
  const add = (rule, file, detail) => findings.push({ rule, file, detail });

  const hippoStore = stripComments(sources.hippoStore || '');
  const readFaces = stripComments(sources.readFaces || '');
  const e2e = stripComments(sources.e2e || '');

  // T1 —— 写面按身份派生（真源）
  {
    const authNew = segmentBetween(hippoStore, 'pub fn new(credential', '/// Build the auth plan');
    if (!authNew.includes('persona()') || !authNew.includes('DEFAULT_TENANT')) {
      add('T1', 'telencephalon/src/hippo_store.rs',
        '写入面的租户不是从凭据 persona 派生的（缺 persona() 或 DEFAULT_TENANT 兜底）⇒ ⇒ ' +
        '「读写同源」没有真源可同');
    }
  }

  // T2 —— 读面不写死租户字面量
  {
    const assignments = readFaces
      .split(NL)
      .map((line) => line.trim())
      .filter((line) => line.startsWith('let tenant = '));
    if (assignments.length < MIN_READ_FACES) {
      add('T2', 'telencephalon/src/api/hippocampus_public.rs',
        `读面只找到 ${assignments.length} 处 \`let tenant = …\`（期望 ${MIN_READ_FACES}）` +
        '⇒ ⇒ 有读面被删掉、改名，或换成了别的形状 ⇒ ⇒ 那条路没人盯了');
    }
    for (const line of assignments) {
      if (line !== 'let tenant = hippo_tenant();') {
        add('T2', 'telencephalon/src/api/hippocampus_public.rs',
          '读面写死了租户：' + line + ' ⇒ ⇒ 挂了设备身份的机器上「写进去的看不见」' +
          '（数据在 persona 桶，读面盯着另一个桶）⇒ ⇒ 失败长得像成功');
      }
    }
  }

  // T3 —— 读面助手同源
  {
    const helper = segmentBetween(readFaces, 'fn hippo_tenant()', 'async fn preview_stats');
    if (!helper.includes('hippo_auth()')) {
      add('T3', 'telencephalon/src/api/hippocampus_public.rs',
        'hippo_tenant() 没有调 hippo_auth() ⇒ ⇒ 助手自己另造一个来源 ⇒ ⇒ ' +
        '「读面都调助手」看着整齐，而助手与写入面不同源');
    }
  }

  // T4 —— 行为级见证在位
  {
    const witnessed =
      e2e.includes('HIPPOCAMPUS_CREDENTIAL') &&
      e2e.includes('default_persona') &&
      e2e.includes('the graph face MUST follow');
    if (!witnessed) {
      add('T4', 'telencephalon/tests/hippocampus_read_tenant_e2e.rs',
        '「切身份 ⇒ 读面跟着切」的行为级见证不在 ⇒ ⇒ 五处赋值都写着 hippo_tenant() ' +
        '也证明不了它真的按身份走（助手可以骗人）');
    }
  }

  return findings;
}

/** 跨仓判据源 —— 每个文件一个 key。 */
const SOURCE_SPECS = [
  { key: 'hippoStore', repo: 'telencephalon', rel: 'src/hippo_store.rs' },
  { key: 'readFaces', repo: 'telencephalon', rel: 'src/api/hippocampus_public.rs' },
  { key: 'e2e', repo: 'telencephalon', rel: 'tests/hippocampus_read_tenant_e2e.rs' },
];

function readSources() {
  const sources = {};
  const missing = [];
  for (const spec of SOURCE_SPECS) {
    const repoRoot = sibling(REPO_ROOT, spec.repo);
    const path = repoRoot ? join(repoRoot, spec.rel) : join(REPO_ROOT, spec.rel);
    if (!existsSync(path)) {
      missing.push(spec.repo + '/' + spec.rel);
      continue;
    }
    sources[spec.key] = readFileSync(path, 'utf8');
  }
  return { sources, missing };
}

/** 夹具 —— 与真文件**同形状**（变异要打在夹具真正有的那几行上）。 */
export function goodFixtures() {
  return {
    hippoStore: [
      'impl HippoAuth {',
      '    pub fn new(credential: Option<HippoCredential>) -> Self {',
      '        match credential {',
      '            Some(c) => {',
      '                let actor = ActorContext::from_credential(&c);',
      '                let tenant = actor.persona().unwrap_or(DEFAULT_TENANT).to_string();',
      '                Self { credential: Some(c), tenant, actor }',
      '            }',
      '            None => Self { credential: None, tenant: DEFAULT_TENANT.to_string(), actor: ActorContext::anonymous() },',
      '        }',
      '    }',
      '',
      '    /// Build the auth plan for this device\'s own account.',
      '    pub fn for_account(account: &AccountIdentity) -> Self { todo!() }',
      '}',
    ].join(NL),
    readFaces: [
      'fn require_hippocampus(state: &AppState) -> Result<&hippocampus_server::AppState, StatusCode> { todo!() }',
      '',
      'fn hippo_tenant() -> String {',
      '    crate::hippo_store::hippo_auth().tenant',
      '}',
      '',
      'async fn preview_stats(State(state): State<AppState>) -> impl IntoResponse {',
      '    let tenant = hippo_tenant();',
      '    let a = storage.list_memories(&tenant, None, 0);',
      '}',
      '',
      'async fn preview_recent(State(state): State<AppState>) -> impl IntoResponse {',
      '    let tenant = hippo_tenant();',
      '}',
      '',
      'async fn preview_consolidator(State(state): State<AppState>) -> impl IntoResponse {',
      '    let tenant = hippo_tenant();',
      '}',
      '',
      'async fn preview_graph_node(State(state): State<AppState>) -> impl IntoResponse {',
      '    let tenant = hippo_tenant();',
      '}',
      '',
      'async fn hippocampus_graph(State(state): State<AppState>) -> impl IntoResponse {',
      '    let tenant = hippo_tenant();',
      '}',
    ].join(NL),
    e2e: [
      '//! 读出与写入同源租户。',
      '#[tokio::test]',
      'async fn the_read_faces_follow_the_identitys_tenant_not_a_literal() {',
      '    unsafe { std::env::set_var("HIPPOCAMPUS_CREDENTIAL", credential_for(&tenant)) };',
      '    serde_json::json!({ "shadow": { "default_persona": persona } });',
      '    assert!(nodes.contains(&a), "the graph face MUST follow the identity\'s tenant");',
      '}',
    ].join(NL),
  };
}

/** 自检：干净夹具 ＋ 每条判据一种坏法（各**恰好**命中自己那条）。 */
function selfTest() {
  const good = goodFixtures();
  const mutations = [
    {
      name: 'M-T1 写面不再按 persona 派生（真源没了）',
      key: 'hippoStore',
      text: good.hippoStore.replace(
        'let tenant = actor.persona().unwrap_or(DEFAULT_TENANT).to_string();',
        'let tenant = DEFAULT_TENANT.to_string();',
      ),
      rule: 'T1',
    },
    {
      name: 'M-T2 一处读面退回字面量（读错了桶）',
      key: 'readFaces',
      text: good.readFaces.replace(
        'async fn hippocampus_graph(State(state): State<AppState>) -> impl IntoResponse {' + NL + '    let tenant = hippo_tenant();',
        'async fn hippocampus_graph(State(state): State<AppState>) -> impl IntoResponse {' + NL + '    let tenant = "default";',
      ),
      rule: 'T2',
    },
    {
      name: 'M-T3 助手另造来源（读面都调它也没用）',
      key: 'readFaces',
      text: good.readFaces.replace(
        '    crate::hippo_store::hippo_auth().tenant',
        '    "default".to_string()',
      ),
      rule: 'T3',
    },
    {
      name: 'M-T4 行为级见证被拆（只剩形状）',
      key: 'e2e',
      text: good.e2e.replace(
        '    unsafe { std::env::set_var("HIPPOCAMPUS_CREDENTIAL", credential_for(&tenant)) };' + NL,
        '',
      ),
      rule: 'T4',
    },
  ];

  const cleanFindings = evaluate({ ...good });
  if (cleanFindings.length > 0) {
    console.log('  ❌ 干净夹具不该红：');
    for (const f of cleanFindings) console.log('     [' + f.rule + '] ' + f.detail);
    process.exit(1);
  }
  console.log('  ✅ 干净夹具全绿');

  let failed = 0;
  const total = mutations.length;
  for (const m of mutations) {
    const findings = evaluate({ ...good, [m.key]: m.text });
    const rules = new Set(findings.map((f) => f.rule));
    const only = rules.size === 1 && rules.has(m.rule);
    if (!only) {
      failed++;
      console.log('  ❌ ' + m.name + '：期望恰好 ' + m.rule + ' 一条红，实得 [' + [...rules].join(', ') + ']');
      for (const f of findings) console.log('     [' + f.rule + '] ' + f.detail);
    } else {
      console.log('  ✅ ' + m.name + ' ⇒ 恰好 ' + m.rule + ' 一条红');
    }
  }
  console.log('判据自检：' + (total - failed) + '/' + total);
  if (failed > 0) {
    console.error('❌ 自检失败：' + failed + ' 条');
    process.exit(1);
  }
  console.log('✅ 自检通过');
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) {
    selfTest();
    return;
  }
  const { sources, missing } = readSources();
  if (missing.length > 0) {
    console.error('❌ 判不了：判据源没读全 ⇒ ⇒ 缺失：');
    for (const m of missing) console.error('   - ' + m);
    console.error('（这不是「没问题」，是「没判」）');
    process.exit(2);
  }
  const findings = evaluate(sources);
  if (findings.length > 0) {
    console.error('❌ 读面租户闸红：' + findings.length + ' 条');
    for (const f of findings) {
      console.error('  [' + f.rule + '] ' + f.file);
      console.error('      ' + f.detail);
    }
    process.exit(1);
  }
  console.log('✅ 读面租户闸绿：' + RULE_COUNT + '/' + RULE_COUNT + ' 条判据');
}

main();
