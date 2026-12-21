#!/usr/bin/env node
/**
 * 端脑残留闸 —— **入口**
 * ============================================================================
 *
 * ## 它补的是哪一格
 * ⚠️ 2026-12-15 实测：「端脑」二字**没有任何一道闸在盯**
 *   （scripts/lib/legacy-residue.mjs:71 的判据本体是 CORTEX_RE = /cortex/i）
 *   ⇒ ⇒ 「端脑清理完了」这件事**没有任何自动化证据**。
 * ⇒ ⇒ 这道闸把那盏灯补上：**六族判据，每族都带自检与变异复测**。
 *
 * ## 七族判据（判据本体在 lib/endbrain-residue.mjs）
 *   R1  运行时代码里不许再有「端脑」标识符（代码位零容忍／注释位只许史证词形／
 *       字符串位**按登记的那一句**判 ⇒ ⇒ 新写的一句不被旧登记放行）
 *   R2  telencephalon 只许出现在兼容层 / A2A wire 契约 / 旧环境变量回退
 *   R3  产品路径不许写死 :60080（**锚端口形态** ⇒ 毫秒常量不误红；
 *       **闸自己的负控夹具排除在扫描面外**，一处都不许动）
 *   R4  落地页不许把已废除的那层画成架构图的一层
 *       ⇒ ⇒ **判据本体在 scripts/check-landing-claims.mjs 的 P12**（单一真源）
 *       ⇒ ⇒ 本闸**直接调它** ⇒ ⇒ 真判（不是名义委托 ⇒ ⇒ 恒真那一格被堵住）
 *   R5  **用户可见文案面**（i18n / l10n / 生成物 / 落地页）⇒ ⇒ 「端脑」**零容忍**
 *   R6  **文档现状真相源面**（README / ARCHITECTURE / INDEX …）⇒ ⇒ 只许**史证词形**
 *
 * ## 两条纪律（2026-12-15 补）
 * ⚠️ **不许静默默认绿**：普通跑里每族都要跑**行为探针**（合成坏样本）
 *   ⇒ ⇒ 判据被掏空／改成恒真 ⇒ ⇒ 探针不红 ⇒ ⇒ **普通跑当场红**（EXIT=1）。
 * ⚠️ **不许把「读不到」读成「干净」**：面指不到文件 ⇒ ⇒ 判不了（EXIT=2）。
 *
 * ## 退出码
 *   0 绿 ｜ 1 红（有违规）｜ 2 判不了（受管仓没检出 ⇒ ≠ 没问题）
 *
 * ## 用法
 *   node scripts/check-endbrain-residue.mjs
 *   node scripts/check-endbrain-residue.mjs --self-test
 *   node scripts/check-endbrain-residue.mjs --root=<某个仓根> --family-root=<家族根>
 *   node scripts/check-endbrain-residue.mjs --repo-roots=<JSON>
 *
 * ⚠️ **--repo-roots= 的值是一个 JSON 对象** `{仓名: 路径}`（**不是**路径列表，
 *   **不是**逗号分隔的字符串）⇒ ⇒ 例：
 *   `--repo-roots={"synapse":"C:/.../eb-b1-synapse-20261215","neuron":"C:/.../eb-b1-neuron-20261215"}`
 *   （等价的 env：`ENDBRAIN_REPO_ROOTS=<同一个 JSON>`）
 * ⚠️ **`shadow` 键被忽略**：本仓永远取 `--root`（闸住在哪个仓就判哪个仓）
 *   ⇒ ⇒ 想读**shadow 工作树**的内容 ⇒ ⇒ **必须从那个工作树里跑**
 *   （`cd <工作树> && node scripts/check-endbrain-residue.mjs`）
 *   ⇒ ⇒ 否则读到的还是你脚下这个检出 ⇒ ⇒ 结论会说错。
 * ⚠️ **指定了却不存在 ⇒ ⇒ 判「判不了」（退出码 2）** ⇒ ⇒ **不许**静默回落去读
 *   「还留在盘上的旧检出」⇒ ⇒ 把「读不到」读成「读到了别的」。
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runGate, evaluate, parseRepoRoots, REPO_ROOT, RULE_PROBES } from './lib/endbrain-residue.mjs';
import { RULE_COUNT, CRITERION_FAMILY_ALLOWED } from './lib/endbrain-residue-registry.mjs';

const line = '='.repeat(72);

/** 自检：正控（干净文件 ⇒ 零违规）＋ 每族各一个负控（改坏必须会红）。 */
export function selfTest() {
  const cases = [];
  const add = (name, run) => cases.push({ name, run });
  const TS = 'shadow-desktop/src/lib/probe.ts';
  const RUST_API = 'src/api/mod.rs';
  const SYNAPSE_WIRE = 'src/a2a/protocol.rs';

  const has = (r, kind) => r.violations.some((v) => v.kind === kind);

  add('正控：干净文件 ⇒ 零违规', () => {
    const r = evaluate({ repo: 'shadow', rel: TS, text: 'export const a = 1;\n// 纯注释\n' });
    return r.violations.length === 0;
  });

  add('负控 R1：代码位出现「端脑」⇒ 判红', () => {
    const r = evaluate({ repo: 'shadow', rel: TS, text: 'const 端脑 = 1;\n' });
    return has(r, 'cn-code');
  });

  add('负控 R1：注释位出现「端脑」（非史证词形）⇒ 判红', () => {
    const r = evaluate({ repo: 'shadow', rel: TS, text: '// 端脑那张面还没起来\n' });
    return has(r, 'cn-comment');
  });

  add('正控 R1：注释位出现史证词形「端脑仓」⇒ 不判红', () => {
    const r = evaluate({ repo: 'shadow', rel: TS, text: '// 端脑仓目录已删\n' });
    return !has(r, 'cn-comment');
  });

  add('负控 R1：字符串位出现「端脑」且未登记 ⇒ 判红', () => {
    const r = evaluate({ repo: 'shadow', rel: TS, text: "const s = '端脑拒绝了这次请求';\n" });
    return has(r, 'cn-string-unregistered');
  });

  add('负控 R1：字符串位出现「端脑」且超过登记数 ⇒ 判红', () => {
    const r = evaluate({
      repo: 'shadow',
      rel: TS,
      text: "const s = '端脑拒绝了这次请求';\n",
      ledger: { ['shadow:' + TS]: { n: 0, why: 'test' } },
    });
    return has(r, 'cn-string-over');
  });

  add('正控 R1：字符串位出现「端脑」且在登记数内 ⇒ 不判红', () => {
    const r = evaluate({
      repo: 'shadow',
      rel: TS,
      text: "const s = '端脑拒绝了这次请求';\n",
      ledger: { ['shadow:' + TS]: { n: 1, why: 'test' } },
    });
    return !has(r, 'cn-string-unregistered') && !has(r, 'cn-string-over');
  });

  add('负控 R2：活代码里出现 telencephalon ⇒ 判红', () => {
    const r = evaluate({ repo: 'shadow', rel: TS, text: 'const telencephalon = 1;\n' });
    return has(r, 'telencephalon');
  });

  add('负控 R2：旧环境变量名的回退形态 ⇒ 不判红（兼容回退是登记过的）', () => {
    const r = evaluate({
      repo: 'shadow',
      rel: TS,
      text: 'const names = ["ENCEPHALON_ADMIN_KEY", "TELENCEPHALON_ADMIN_KEY"];\n',
    });
    return !has(r, 'telencephalon');
  });

  add('正控 R2：兼容层那两行的旧前缀 ⇒ 不判红', () => {
    const r = evaluate({
      repo: 'encephalon',
      rel: RUST_API,
      text:
        'pub async fn legacy_route_alias() {\n' +
        '    const OLD_API: &str = "/api/telencephalon";\n' +
        '    const OLD_LOBE: &str = "/telencephalon/lobes/";\n' +
        '}\n',
    });
    return !has(r, 'telencephalon');
  });

  add('负控 R2：旧前缀出现在兼容层**之外** ⇒ 判红', () => {
    const r = evaluate({
      repo: 'encephalon',
      rel: RUST_API,
      text:
        'pub async fn legacy_route_alias() {\n' +
        '    const OLD_API: &str = "/api/telencephalon";\n' +
        '}\n' +
        'const OTHER: &str = "/api/telencephalon";\n',
    });
    return has(r, 'telencephalon');
  });

  add('正控 R2：A2A wire 前缀 ⇒ 不判红', () => {
    const r = evaluate({
      repo: 'synapse',
      rel: SYNAPSE_WIRE,
      text: 'pub const TELENCEPHALON_META_PREFIX: &str = "__telencephalon_meta_v1__";\n',
    });
    return !has(r, 'telencephalon');
  });

  add('负控 R3：产品路径写死 :60080 ⇒ 判红', () => {
    const r = evaluate({ repo: 'shadow', rel: TS, text: "const u = 'http://127.0.0.1:60080';\n" });
    return has(r, 'hardcoded-port');
  });

  add('正控 R3：§8.4 必须留的那条旧默认值 ⇒ 不判红', () => {
    const r = evaluate({
      repo: 'shadow',
      rel: 'shadow-desktop/src/lib/endpointDefaults.ts',
      text: "const LEGACY_DEFAULT_ENCEPHALON_URL = 'http://127.0.0.1:60080';\n",
    });
    return !has(r, 'hardcoded-port');
  });

  add('正控 R3：测试夹具里的假地址 ⇒ 不判红（不是产品路径）', () => {
    const r = evaluate({
      repo: 'shadow',
      rel: 'shadow-desktop/src/lib/__tests__/probe.test.ts',
      text: "const u = 'http://127.0.0.1:60080';\n",
    });
    return !has(r, 'hardcoded-port');
  });

  add('正控 R3：毫秒常量 60080 ⇒ 不判红（锚的是端口形态 :60080）', () => {
    const r = evaluate({ repo: 'shadow', rel: TS, text: 'const x = diffMs / 60080;\n' });
    return !has(r, 'hardcoded-port');
  });

  add('正控 R3：注释里提到 :60080 ⇒ 不判红（判据剥注释）', () => {
    const r = evaluate({ repo: 'shadow', rel: TS, text: '// 旧默认口是 :60080\n' });
    return !has(r, 'hardcoded-port');
  });

  add('正控：仓根覆盖解析成 {仓名: 路径}', () => {
    const r = parseRepoRoots('{"synapse":"C:/tmp/synapse","neuron":"C:/tmp/neuron"}');
    return !!r && r.synapse === 'C:/tmp/synapse' && r.neuron === 'C:/tmp/neuron';
  });

  add('负控：仓根覆盖 JSON 坏了 ⇒ ⇒ 抛错（不静默读成「干净」）', () => {
    let threw = false;
    try {
      parseRepoRoots('{oops');
    } catch (e) {
      threw = true;
    }
    return threw;
  });

  // ⚠️ **文件锚自检**（2026-12-15 补）：下面这批正控，每条钉住**一条豁免的文件锚**
  //   ⇒ ⇒ 谁把那条豁免的 `files` 锚改坏（指到别的文件／删掉／改名）
  //   ⇒ ⇒ **自检立刻红**（不是只有主跑才红）。
  //   ⚠️ **为什么补**：此前只有 R2 的兼容层**位置锚**有兜底 ⇒ ⇒ R2／R3 的**文件锚**
  //   全靠主跑才红 ⇒ ⇒ 自检那一格是**空的**（2026-12-15 独立复核撞到）。

  add('正控 R2：A2A wire 前缀（client.rs）⇒ 不判红', () => {
    const r = evaluate({
      repo: 'synapse',
      rel: 'src/a2a/client.rs',
      text: 'pub const TELENCEPHALON_META_PREFIX: &str = "__telencephalon_meta_v1__";\n',
    });
    return !has(r, 'telencephalon');
  });

  add('正控 R2：活路由前缀（synapse 的叶区注册）⇒ 不判红', () => {
    const r = evaluate({
      repo: 'synapse',
      rel: 'src/lobe/encephalon_registration.rs',
      text: 'pub const LOBE_PREFIX: &str = "/telencephalon/lobes/";\n',
    });
    return !has(r, 'telencephalon');
  });

  add('正控 R2：ziti 测试模块里的旧前缀路由 ⇒ 不判红', () => {
    const r = evaluate({
      repo: 'synapse',
      rel: 'src/transport/ziti/live_tests.rs',
      text: 'pub const STATUS: &str = "/api/telencephalon/status/";\n',
    });
    return !has(r, 'telencephalon');
  });

  add('正控 R2：退役仓登记项（legacy-registry.mjs）⇒ 不判红', () => {
    const r = evaluate({
      repo: 'shadow',
      rel: 'scripts/lib/legacy-registry.mjs',
      text: 'export const RETIRED_REPOS = { telencephalon: { archived: true } };\n',
    });
    return !has(r, 'telencephalon');
  });

  add('正控 R2：退役仓登记项里的死数据（telencephalon-verify）⇒ 不判红', () => {
    const r = evaluate({
      repo: 'shadow',
      rel: 'scripts/lib/legacy-registry.mjs',
      text: "const LEGACY = 'telencephalon-verify';\n",
    });
    return !has(r, 'telencephalon');
  });

  add('正控 R2：退役目录名登记（check-neuron-ownership.mjs）⇒ 不判红', () => {
    const r = evaluate({
      repo: 'shadow',
      rel: 'scripts/check-neuron-ownership.mjs',
      text: "const RETIRED = 'telencephalon-verify';\n",
    });
    return !has(r, 'telencephalon');
  });

  add('正控 R2：自检夹具里的探针失败理由（accel-family.mjs）⇒ 不判红', () => {
    const r = evaluate({
      repo: 'shadow',
      rel: 'scripts/lib/accel-family.mjs',
      text: 'const why = "缺 telencephalon";\n',
    });
    return !has(r, 'telencephalon');
  });

  // ⚠️ **2026-12-15 换掉了这一条**（原「正控 R3：用户没配过地址的判别（brainEndpoint.ts）」）：
  //   原件喂的是**合成文本** `raw !== 'http://127.0.0.1:60080'` ⇒ ⇒ 那正是
  //   豁免表里 `brain-endpoint-legacy` 登记的形态 ⇒ ⇒ 豁免一撤它就会自己红
  //   ⇒ ⇒ 那不是「测试」，那是**给豁免当挡箭牌**。
  //   ⇒ ⇒ 现在正控喂**真实实现形状**（回环族 ＋ 裸数字常量 60080 ⇒ 没有端口形态）
  //   ⇒ ⇒ 负控喂**把旧端口形态写回去**的样子 ⇒ ⇒ 必须判红（豁免确实撤了）。
  add('正控 R3：brainEndpoint.ts 里不再有端口形态 :60080 ⇒ 不判红', () => {
    const r = evaluate({
      repo: 'shadow',
      rel: 'shadow-desktop/src/lib/brainEndpoint.ts',
      text:
        "const LEGACY_DEFAULT_PORT = 60080;\n" +
        "const LEGACY_LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);\n",
    });
    return !has(r, 'hardcoded-port');
  });

  add('负控 R3：brainEndpoint.ts 里写回旧端口形态 :60080 ⇒ 判红（死豁免已撤）', () => {
    const r = evaluate({
      repo: 'shadow',
      rel: 'shadow-desktop/src/lib/brainEndpoint.ts',
      text: "return raw !== 'http://127.0.0.1:60080';\n",
    });
    return has(r, 'hardcoded-port');
  });

  add('正控 R3：A2A 技能路由的兜底地址 ⇒ 不判红', () => {
    const r = evaluate({
      repo: 'encephalon',
      rel: 'src/a2a/skill_router.rs',
      text: 'let u = "http://localhost:60080".to_string();\n',
    });
    return !has(r, 'hardcoded-port');
  });

  add('正控 R3：系统状态面的兜底地址 ⇒ 不判红', () => {
    const r = evaluate({
      repo: 'encephalon',
      rel: 'src/api/system_status.rs',
      text: 'let u = "http://localhost:60080".to_string();\n',
    });
    return !has(r, 'hardcoded-port');
  });

  add('正控 R3：叶区侧的兜底地址 ⇒ 不判红', () => {
    const r = evaluate({
      repo: 'encephalon',
      rel: 'src/lobes/mod.rs',
      text: 'let u = "http://localhost:60080".into();\n',
    });
    return !has(r, 'hardcoded-port');
  });

  add('正控 R3：决策存储侧的兜底地址 ⇒ 不判红', () => {
    const r = evaluate({
      repo: 'synapse',
      rel: 'src/decision/store.rs',
      text: 'let u = "http://127.0.0.1:60080".into();\n',
    });
    return !has(r, 'hardcoded-port');
  });

  add('正控 R3：海马体地址链的兜底 ⇒ 不判红', () => {
    const r = evaluate({
      repo: 'synapse',
      rel: 'src/hippo_target.rs',
      text: 'let base = "http://localhost:60080";\n',
    });
    return !has(r, 'hardcoded-port');
  });

  // ── R4（落地页架构图）：真判 ⇒ 判据本体在落地页措辞闸的 P12 ────────
  add('负控 R4：落地页把端脑画成一层 ⇒ 判红', () => {
    const r = evaluate({
      repo: 'shadow',
      rel: 'landing/index.html',
      text: '<p class="arch-layer-label">端脑 / Telencephalon</p>\n',
      rules: ['R4'],
    });
    return has(r, 'retired-arch-layer');
  });

  add('正控 R4：落地页的架构图里没有端脑 ⇒ 不判红', () => {
    const r = evaluate({
      repo: 'shadow',
      rel: 'landing/index.html',
      text: '<p class="arch-layer-label">大脑 / Encephalon</p>\n',
      rules: ['R4'],
    });
    return !has(r, 'retired-arch-layer');
  });

  // ── R5（用户可见文案面）：零容忍 ───────────────────────────────────
  add('负控 R5：用户可见文案里的「端脑」⇒ 判红', () => {
    const r = evaluate({
      repo: 'shadow',
      rel: 'shadow-desktop/src/i18n/probe.json',
      text: '{"a":"端脑"}\n',
      rules: ['R5'],
    });
    return has(r, 'cn-ui-copy');
  });

  add('负控 R5：用户可见文案里的 telencephalon ⇒ 判红', () => {
    const r = evaluate({
      repo: 'shadow',
      rel: 'shadow-desktop/src/i18n/probe.json',
      text: '{"a":"telencephalon"}\n',
      rules: ['R5'],
    });
    return has(r, 'tel-ui-copy');
  });

  // ── R6（文档现状真相源面）：只许史证词形 ───────────────────────────
  add('负控 R6：文档现状面里的「端脑」⇒ 判红', () => {
    const r = evaluate({
      repo: 'shadow',
      rel: 'README.md',
      text: '# 现状\n\n端脑还在跑。\n',
      rules: ['R6'],
    });
    return has(r, 'cn-doc');
  });

  add('正控 R6：文档里的史证词形「端脑这一层已废除」⇒ 不判红', () => {
    const r = evaluate({
      repo: 'shadow',
      rel: 'README.md',
      text: '⚠️ 端脑这一层已废除，并入大脑仓。\n',
      rules: ['R6'],
    });
    return !has(r, 'cn-doc');
  });

  add('正控：假阳性词形「桌面端脑面」⇒ 不判红（那是桌面端＋脑面）', () => {
    const r = evaluate({
      repo: 'shadow',
      rel: 'benchmark/docs/probe.md',
      text: '与桌面端脑面内嵌的 neuron 登记同一批模型\n',
      rules: ['R6'],
    });
    return !has(r, 'cn-doc');
  });

  // ── R7（英文 endbrain 标识符族 ＋ 模块路径族）──────────────────────
  add('负控 R7：代码位的英文 endbrain 标识符 ⇒ 判红', () => {
    const r = evaluate({ repo: 'shadow', rel: 'shadow-mobile/test/unit/probe.dart', text: 'final String endbrainTestUrl = 1;\n', rules: ['R7'] });
    return has(r, 'endbrain-identifier');
  });

  add('负控 R7：字符串位的英文 endbrain ⇒ 判红', () => {
    const r = evaluate({ repo: 'shadow', rel: 'shadow-mobile/test/unit/probe.dart', text: "const v = 'endbrainStatus';\n", rules: ['R7'] });
    return has(r, 'endbrain-identifier');
  });

  add('负控 R7：Rust 测试块里的英文 endbrain 标识符 ⇒ 判红（R7 不抹测试块）', () => {
    const r = evaluate({ repo: 'synapse', rel: 'src/tenant.rs', text: '#[cfg(test)]\nmod tests {\n    fn the_endbrains_own_principal_shape_survives_intact() {}\n}\n', rules: ['R7'] });
    return has(r, 'endbrain-identifier');
  });

  add('负控 R7：模块路径里的 endbrain ⇒ 判红', () => {
    const r = evaluate({ repo: 'shadow', rel: 'shadow-mobile/test/unit/endbrain_probe_test.dart', text: 'const v = 1;\n', rules: ['R7'] });
    return has(r, 'endbrain-path');
  });

  add('正控 R7：注释里的英文史证词形（endbrain repo）⇒ 不判红', () => {
    const r = evaluate({ repo: 'shadow', rel: 'shadow-mobile/test/unit/probe.dart', text: '// the endbrain repo was retired\n', rules: ['R7'] });
    return !has(r, 'endbrain-identifier');
  });

  add('正控 R7：旧环境变量名的兼容回落形态 ⇒ 不判红', () => {
    const r = evaluate({ repo: 'shadow', rel: 'shadow-mobile/integration_test/encephalon_test_endpoint.dart', text: "const v = Platform.environment['ENDBRAIN_URL'];\n", rules: ['R7'] });
    return !has(r, 'endbrain-identifier');
  });

  add('正控 R7：telencephalon 不属 R7 ⇒ 不判红', () => {
    const r = evaluate({ repo: 'shadow', rel: 'shadow-mobile/test/unit/probe.dart', text: 'const v = 1; // telencephalon\n', rules: ['R7'] });
    return !has(r, 'endbrain-identifier');
  });

  // ── 探针：普通跑里也会跑这一组（这里再钉一遍） ────────────────────
  add('正控：七族探针全部咬得住自己的坏样本', () => {
    for (const p of RULE_PROBES) {
      const r = evaluate(Object.assign({}, p.input, { rules: [p.rule] }));
      if (!r.violations.some((v) => v.rule === p.rule && v.kind === p.kind)) return false;
    }
    return true;
  });

  let passed = 0;
  const failed = [];
  for (const c of cases) {
    let ok = false;
    try {
      ok = !!c.run();
    } catch (e) {
      ok = false;
    }
    if (ok) passed += 1;
    else failed.push(c.name);
  }
  return { passed, total: cases.length, failed, cases };
}

/**
 * 解析 --root= / --family-root= / --repo-roots=。
 *
 * ⚠️ **--repo-roots=** 是 `{仓名: 路径}` 的 JSON ⇒ ⇒ 让闸能对着
 *   「**将要合进去的那份内容**」读数 ⇒ ⇒ 合线**之前**就能证明合线后是绿的。
 */
export function parseArgs(argv) {
  const opts = { root: REPO_ROOT, familyRoot: '', repoRoots: '' };
  for (const a of argv) {
    if (a.startsWith('--root=')) opts.root = a.slice('--root='.length);
    else if (a.startsWith('--family-root=')) opts.familyRoot = a.slice('--family-root='.length);
    else if (a.startsWith('--repo-roots=')) opts.repoRoots = a.slice('--repo-roots='.length);
  }
  return opts;
}

function main() {
  if (process.argv.includes('--self-test')) {
    const res = selfTest();
    for (const c of res.cases) console.log((res.failed.indexOf(c.name) >= 0 ? '❌ ' : '✔ ') + c.name);
    console.log('✅ 端脑残留闸自检：' + res.passed + '/' + res.total + ' 条判据');
    if (res.failed.length) {
      console.error('❌ 自检没过：' + res.failed.join('、'));
      process.exit(1);
    }
    process.exit(0);
  }

  const opts = parseArgs(process.argv.slice(2));
  let res;
  try {
    res = runGate({
      root: opts.root,
      familyRoot: opts.familyRoot,
      repoRoots: parseRepoRoots(opts.repoRoots || process.env.ENDBRAIN_REPO_ROOTS || ''),
    });
  } catch (e) {
    // ⚠️ **不许把「读不到」读成「干净」** ⇒ ⇒ 退出码 2（判不了）
    console.error('❌ 判不了：' + (e && e.message ? e.message : String(e)));
    process.exit(2);
  }

  console.log(line);
  console.log('端脑残留闸 —— 「端脑」二字现在有闸在盯了');
  console.log(line);
  console.log('▶ 扫描面：' + res.repos.join(' / ') + ' ｜ 源文件 ' + res.files + ' 个');
  console.log('▶ 仓根：' + res.roots.join(' ｜ '));
  console.log('▶ 判据族：R1 中文标识符 / R2 telencephalon / R3 硬编码端口 / R4 落地页架构图（判据本体在 check-landing-claims.mjs 的 P12）/ R5 用户可见文案面 / R6 文档现状真相源面 / R7 英文 endbrain 标识符族＋模块路径族');

  if (res.violations.length) {
    console.log('');
    console.log('✗ 违规 ' + res.violations.length + ' 条：');
    for (const v of res.violations) {
      console.log('  [' + v.rule + '] ' + v.repo + ':' + v.rel + ':' + v.line);
      console.log('      ' + v.text);
      console.log('      ⇒ ' + v.why);
    }
  }

  if (res.notes.length) {
    console.log('');
    console.log('ℹ 可收窄的登记 ' + res.notes.length + ' 条（不是红，但说明台账该收了）：');
    for (const n of res.notes.slice(0, 20)) {
      console.log('  [' + n.rule + '] ' + n.repo + ':' + n.rel + ' ｜ 登记 ' + n.allowed + ' ｜ 实际 ' + n.count);
    }
    if (res.notes.length > 20) console.log('  … 其余 ' + (res.notes.length - 20) + ' 条');
  }

  if (res.cannotJudge.length) {
    console.log('');
    console.log('⚠️ 判不了 ' + res.cannotJudge.length + ' 格（≠ 没问题）：');
    for (const c of res.cannotJudge) console.log('  · ' + (c.repo + (c.path ? ' / ' + c.path : '')) + ' ⇒ ' + c.why);
  }

  // ── **判据内白名单的防腐烂**（G4，2026-12-16）────────────────────────
  //   ⚠️ 为什么要有这一格：白名单登记的是「判据族文件里那些**必须留**的「端脑」措辞」
  //     ⇒ ⇒ 登记了却已经**不再含「端脑」**的文件 ⇒ ⇒ 这条登记已过期
  //     ⇒ ⇒ **当场红**（撤得掉，才说明这张表是活的 —— 与豁免腐烂判据同族纪律）。
  {
    const rotten = [];
    for (const e of CRITERION_FAMILY_ALLOWED) {
      const abs = join(REPO_ROOT, e.file);
      let text = null;
      try { text = readFileSync(abs, 'utf8'); } catch { /* 读不到 ⇒ 下面报 */ }
      if (text === null) { rotten.push(e.file + '（文件读不到或已不存在）'); continue; }
      if (!text.includes('\u7aef\u8111')) rotten.push(e.file + '（已经不含「端脑」措辞 ⇒ ⇒ 这条登记已过期 ⇒ ⇒ 撤掉它）');
    }
    console.log('');
    console.log('▶ 判据内白名单（判据族文件里必须留的「端脑」措辞）：' + CRITERION_FAMILY_ALLOWED.length + ' 个文件');
    if (rotten.length > 0) {
      console.log('✗ 白名单条目已腐烂（登记了却已不成立）:');
      for (const r of rotten) console.log('  · ' + r);
      console.log('  ⇒ 这一格**当场红**（退出码 1）—— 登记不是垃圾桶。');
      process.exit(1);
    }
    console.log('  ✓ ' + CRITERION_FAMILY_ALLOWED.length + ' 条都在成立（文件在、且仍含必须留的措辞）');
  }

  console.log('');
  const okRules = RULE_COUNT - res.failedRules;
  if (res.violations.length > 0) {
    console.log('⇒ ⇒ ✗ 红：判据 ' + okRules + '/' + RULE_COUNT + ' 通过 ｜ 违规 ' + res.violations.length + ' 条');
    process.exit(1);
  }
  if (res.cannotJudge.length > 0) {
    console.log('⇒ ⇒ ⚠️ 判不了：退出码 2（受管仓没检出 ⇒ 这一格**没验成**）');
    process.exit(2);
  }
  console.log('⇒ ⇒ ✅ 绿：判据 ' + okRules + '/' + RULE_COUNT + ' 通过 ｜ 扫了 ' + res.files + ' 个文件');
  process.exit(0);
}

main();
