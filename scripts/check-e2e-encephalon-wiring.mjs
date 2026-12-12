#!/usr/bin/env node
/**
 * 「E2E 的端脑地址」接线闸（2026-11-11 · 刀 Q）。
 *
 * ## 为什么要有这道闸
 *
 * Desktop E2E 那条 job 里，端脑地址**从来没在 workflow 里出现过** ⇒ ⇒ 于是
 * 两边各自去拿**自己的默认值**：
 *
 *   · 前端 bundle —— web 形态没有 sidecar ⇒ ⇒ 靠**构建期**地址
 *     （`src/lib/endpointDefaults.ts` 的 `VITE_PREFRONTAL_URL`）
 *     ⇒ ⇒ CI 不传 ⇒ ⇒ 落回产品里的 `DEFAULT_TELEENCEPHALON_URL`
 *     ＝ `http://127.0.0.1:0`（**端口 0** ＝ 还没分配 ⇒ ⇒ **不可连**）；
 *   · 端脑 child 进程 —— `tests/e2e-ui/global-setup.ts` 从
 *     **单一真源**（`tests/support/encephalon-endpoint.ts`）取地址，
 *     那个真源再从 `SHADOW_ENCEPHALON_URL` 取端口，没配才落回
 *     那**一个**默认（`http://127.0.0.1:60080`）。
 *     ⚠️ 2026-12-10：这一族里曾经有**六份**各自抄写的 60080 ⇒ ⇒
 *     「抄一份」＝ 第二个真源 ⇒ ⇒ 改一处、别处烂掉 ⇒ ⇒ 于是取址
 *     逻辑搬到了**一个模块**（判据⑥改判「接线链」，**变严**了）。
 *
 * ⇒ ⇒ 于是「能跑通」靠的是**两个各自独立的默认值恰好相等** ⇒ ⇒ **是巧合，
 * 不是接线** ⇒ ⇒ 一旦其中一边改了 ⇒ ⇒ E2E 连不上，而**红在 spec 里**
 * （离原因很远）⇒ ⇒ ⇒ 「跑过了」这件事在接线漂了之后依然成立。
 *
 * ⚠️ **2026-12-10 随机端口那一刀之后，这一格的口径变了** —— 产品默认现在
 * 是**端口 0**（桌面端那张面绑 `127.0.0.1:0` ⇒ ⇒ 端口由系统当场分配）
 * ⇒ ⇒ ⇒ 「CI 的口 == 产品默认的口」这条**恒真**了（产品默认是 0）⇒ ⇒
 * ⇒ ⇒ 没有分辨力 ⇒ ⇒ 所以**判据换钉**：产品默认**必须是端口 0**（不许
 * 写死），而 CI 的真源 ⇒ ⇒ 必须是**一个具体端口**（那是 CI 自己起的那台
 * ⇒ ⇒ **独立**端脑 server ⇒ ⇒ 夹具，**不是**产品的脑面）⇒ ⇒ 接线由
 * ⇒ ⇒ 「两半边引同一个真源」来钉（②③）。
 *
 * ⚠️ 这道闸**不是**判「端脑在不在」 ⇒ ⇒ 它判的是**接线形状**：地址**必须**
 * 由**一个真源**声明、**两处引用**、**构建后当场核对**。
 *
 * ## 判据为什么几乎不用正则
 *
 * ⚠️ **正则会随代码重排而失配** ⇒ ⇒ 而失配的后果是「没判到」⇒ ⇒ 那**长得
 * 像通过**（假绿）⇒ ⇒ 凡是能写成「包含某个字符串」的判据，一律写成字符串
 * 包含（沿用 `check-external-tools.mjs` 的那条纪律）。
 *
 * ## 退出码
 *
 * - 0：绿；
 * - 1：红（有违规）；
 * - 2：**源没读全** ⇒ ⇒ 「没红」不等于「没问题」。
 *
 * ## 用法
 *
 *     node scripts/check-e2e-encephalon-wiring.mjs
 *     node scripts/check-e2e-encephalon-wiring.mjs --self-test
 */
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const NL = String.fromCharCode(10);
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');

/** workflow 里那个**真源**的名字（一处定义 ⇒ ⇒ 判据与自检不会各写一份而漂）。 */
export const SOURCE = 'SHADOW_E2E_ENCEPHALON_URL';

/** 两个半边各自用的环境变量名。 */
export const BUNDLE_ENV = 'VITE_PREFRONTAL_URL';
export const CHILD_ENV = 'SHADOW_ENCEPHALON_URL';

/**
 * 端脑地址的**单一真源**（桌面测试族）—— 取址逻辑搬到这里之后，
 * 那一族里曾经有**六份**各自抄写的 60080 ⇒ ⇒ 抄一份 = 第二个真源。
 */
export const ENDPOINT_SOURCE_FILE = 'shadow-desktop/tests/support/encephalon-endpoint.ts';
/** global-setup 引那个模块的写法（import 那行的路径片段）。 */
export const ENDPOINT_SOURCE_REF = 'support/encephalon-endpoint';

/** 要读的四份源。 */
export const FILES = {
  workflow: '.github/workflows/desktop-e2e.yml',
  endpointDefaults: 'shadow-desktop/src/lib/endpointDefaults.ts',
  globalSetup: 'shadow-desktop/tests/e2e-ui/global-setup.ts',
  endpointSource: ENDPOINT_SOURCE_FILE,
};

/** 真源在 workflow 里长什么样（逐字）。 */
export const REF_BUNDLE = BUNDLE_ENV + ': ${{ env.' + SOURCE + ' }}';
export const REF_CHILD = CHILD_ENV + ': ${{ env.' + SOURCE + ' }}';

/** 合法地址：必须是回环 IPv4 + 一个端口。 */
const URL_RE = /^http:\/\/127\.0\.0\.1:(\d{1,5})$/;

/** 从 workflow 文本里抠出真源那一行的值（找不到 ⇒ null）。 */
export function findSourceValue(workflowText) {
  const lines = workflowText.split(NL);
  for (const line of lines) {
    const t = line.trim();
    if (!t.startsWith(SOURCE + ':')) continue;
    return t.slice(SOURCE.length + 1).trim().replace(/^['"]|['"]$/g, '');
  }
  return null;
}

/** 抠出产品硬编码的默认端脑地址（`endpointDefaults.ts` 里那一条）。 */
export function findProductDefault(text) {
  const m = text.match(/DEFAULT_TELEENCEPHALON_URL\s*=\s*'([^']+)'/);
  return m ? m[1] : null;
}

/** 把 workflow 切成一个个 step 块（按 6 空格缩进的 `- name:` 切）。 */
export function splitSteps(workflowText) {
  const lines = workflowText.split(NL);
  const steps = [];
  let cur = null;
  for (const line of lines) {
    if (/^ {6}- name:/.test(line)) {
      if (cur) steps.push(cur.join(NL));
      cur = [line];
    } else if (cur) {
      cur.push(line);
    }
  }
  if (cur) steps.push(cur.join(NL));
  return steps;
}

/** 判据内核：给三份源文本，返回违规清单（空数组 ＝ 绿）。 */
export function judge(sources) {
  const { workflow, endpointDefaults, globalSetup, endpointSource } = sources;
  const v = [];

  // ① 真源必须显式声明，且必须是回环 IPv4。
  const value = findSourceValue(workflow);
  if (value === null) {
    v.push('workflow 里没有 ' + SOURCE + ' ⇒ ⇒ 端脑地址**没有真源** ⇒ ⇒ 两边各拿各的默认 ⇒ ⇒ 靠巧合');
  } else if (!URL_RE.test(value)) {
    v.push(SOURCE + ' 的值不是「http://127.0.0.1:<端口>」⇒ ⇒ 实际是「' + value + '」⇒ ⇒ localhost 在 IPv6 优先的机器上先解析成 ::1 ⇒ ⇒ 打到没人听的地址');
  }

  // ② bundle 那半边必须引用真源（不许写字面量 ⇒ ⇒ 字面量就是第二个真源）。
  if (!workflow.includes(REF_BUNDLE)) {
    v.push('workflow 里没有「' + REF_BUNDLE + '」⇒ ⇒ 前端 bundle 那半边没接真源 ⇒ ⇒ 前端会去拿产品里硬编码的默认 ⇒ ⇒ 与 child 进程可能不是同一台');
  }

  // ③ child 那半边必须引用真源。
  if (!workflow.includes(REF_CHILD)) {
    v.push('workflow 里没有「' + REF_CHILD + '」⇒ ⇒ 端脑 child 进程那半边没接真源 ⇒ ⇒ child 起在哪个口由 global-setup 的默认说了算');
  }

  // ④ 必须有一个**探针构建**步骤：它用一枚**不同于真源**的探针地址再编一次
  //    ⇒ ⇒ 探针地址出现在产物里 ⇒ ⇒ 通道是活的 ⇒ ⇒ 「显式接线」不是空话。
  //    ⚠️ 为什么探针地址必须**不同于**真源 —— 真源与探针若是同一个值 ⇒ ⇒
  //    「产物里有没有这个地址」这一问**没有分辨力**（两个值相等 ⇒ ⇒ 查不出
  //    「环境变量没进到构建」）⇒ ⇒ 一道永远不会红的检查比没有检查更坏
  //    （它给人假的安心）。
  const steps = splitSteps(workflow);
  const probeSteps = steps.filter((s) => s.includes('.probe-dist'));
  if (probeSteps.length === 0) {
    v.push('workflow 里没有「探针构建」那一步 ⇒ ⇒ 「地址写进了 workflow」**不等于**「地址进了构建」⇒ ⇒ Vite 哪天不内联了 ⇒ ⇒ 静默退回硬编码默认 ⇒ ⇒ E2E 照样绿 ⇒ ⇒ 显式接线变成假接线');
  } else {
    const probeStep = probeSteps[0];
    const pm = probeStep.match(/VITE_PREFRONTAL_URL:\s*([^\r\n]+)/);
    const probeValue = pm ? pm[1].trim() : null;
    if (!probeValue || probeValue.includes('${{')) {
      v.push('探针那一步没有写死一个探针地址（VITE_PREFRONTAL_URL: <字面量>）⇒ ⇒ 探针必须用**自己的**地址，否则它和真源一样 ⇒ ⇒ 这一问没有分辨力');
    } else if (value && probeValue === value) {
      v.push('探针地址与真源相同（' + probeValue + '）⇒ ⇒ 这一问**没有分辨力**（两个默认值相等 ⇒ ⇒ 查不出「环境变量没进到构建」）⇒ ⇒ 探针必须用**不同于**真源的地址');
    } else if (!URL_RE.test(probeValue)) {
      v.push('探针地址「' + probeValue + '」不是「http://127.0.0.1:<端口>」⇒ ⇒ 探针必须是一个合法的回环地址');
    }
  }

  // ⑤ 产品侧要真的读那个构建期地址。
  if (!endpointDefaults.includes(BUNDLE_ENV)) {
    v.push('shadow-desktop/src/lib/endpointDefaults.ts 里没有 ' + BUNDLE_ENV + ' ⇒ ⇒ 前端根本不读构建期地址 ⇒ ⇒ 钉了也没用');
  }

  // ⑥ child 端口必须来自**环境变量**，并且**从地址解析**出来。
  //    ⚠️ 2026-12-10：取址逻辑搬到了**单一真源**
  //    `tests/support/encephalon-endpoint.ts` ⇒ ⇒ 这一格改判「**接线链**」：
  //    ① global-setup 必须引那个模块（不许自己抄一份）⇒ ⇒
  //    ② 那个模块必须读那个环境变量 ⇒ ⇒
  //    ③ 那个模块必须用 `new URL(` 把端口解析出来。
  //    ⇒ ⇒ 判据**变严**（多了「不许第二处各读各的」这一问），**没放宽**。
  if (!globalSetup.includes(ENDPOINT_SOURCE_REF)) {
    v.push('shadow-desktop/tests/e2e-ui/global-setup.ts 没有引「' + ENDPOINT_SOURCE_REF + '」⇒ ⇒ child 端口不来自那个单一真源 ⇒ ⇒ 允许多份各自抄写的默认');
  }
  if (!endpointSource.includes(CHILD_ENV)) {
    v.push(ENDPOINT_SOURCE_FILE + ' 里没有 ' + CHILD_ENV + ' ⇒ ⇒ child 端口不来自真源');
  }
  if (!endpointSource.includes('new URL(')) {
    v.push(ENDPOINT_SOURCE_FILE + ' 里没有「new URL(」⇒ ⇒ 端口不是从那个地址解析出来的 ⇒ ⇒ 地址与端口可能对不上');
  }

  // ⑦ 产品硬编码的默认端脑地址**必须是端口 0**（系统当场分配）——
  //    ⚠️ 2026-12-10 随机端口那一刀：桌面端那张面绑 `127.0.0.1:0` ⇒ ⇒
  //    端口**运行时**才知道 ⇒ ⇒ 编译期**不存在**那个端口 ⇒ ⇒ 产品里
  //    **不许**再有「写死 60080」那种默认 —— 那个口上坐着的是**别人的**
  //    大脑 ⇒ ⇒ 与陌生的大脑对话而界面看不出异常（失败长得像成功）。
  //    ⇒ ⇒ 所以这一格钉的是**「产品默认不许是写死的端口」**。
  const productDefault = findProductDefault(endpointDefaults);
  if (!productDefault) {
    v.push('在 endpointDefaults.ts 里读不到 DEFAULT_TELEENCEPHALON_URL ⇒ ⇒ 这一格判不了「产品默认是不是写死的端口」');
  } else {
    const pm = productDefault.match(URL_RE);
    if (!pm) {
      v.push('产品默认端脑地址「' + productDefault + '」不是「http://127.0.0.1:<端口>」⇒ ⇒ 这一格判不了它是不是写死的端口');
    } else if (pm[1] !== '0') {
      v.push(
        '产品默认端脑地址「' + productDefault + '」是**写死的端口** ⇒ ⇒ 一个写死的端口必然有概率落在**别人的**脑面上 ⇒ ⇒ 产品默认必须是端口 0（系统当场分配）'
      );
    }
  }

  // ⑦b 真源是**夹具端口**（CI 自己起的那台**独立**端脑 server）⇒ ⇒ 必须
  //     给一个**具体**端口 ⇒ ⇒ 「端口 0」是**不可连**的地址 ⇒ ⇒ 起来也没人
  //     打得到 ⇒ ⇒ 必红。
  //     ⚠️ **不再**拿「与产品默认同口」当判据 —— 产品默认现在是 0 ⇒ ⇒ 那条
  //     判据恒真（没有分辨力）⇒ ⇒ 接线由 ②③（两半边引**同一个**真源）来钉。
  if (value && URL_RE.test(value)) {
    const m = value.match(URL_RE);
    if (m[1] === '0') {
      v.push('真源 ' + SOURCE + ' 的端口是 0 ⇒ ⇒ 那是**不可连**的地址 ⇒ ⇒ 夹具那台端脑起来之后没人打得到 ⇒ ⇒ 真源必须给一个**具体**端口');
    }
  }

  return v;
}

/** 读三份源；读不全 ⇒ ⇒ 退出码 2。 */
export function readSources() {
  const sources = {};
  const missing = [];
  for (const [key, rel] of Object.entries(FILES)) {
    const abs = resolve(REPO, rel);
    if (!existsSync(abs)) {
      missing.push(rel);
      continue;
    }
    sources[key] = readFileSync(abs, 'utf8');
  }
  return { sources, missing };
}

/** 判据自检：13 条（原件必绿 ＋ 12 种漂移各必红）。 */
export function selfTest(base) {
  const results = [];
  const check = (name, ok, why) => results.push({ name, ok, why });

  const mutated = (workflow, endpointDefaults, globalSetup, endpointSource) =>
    judge({
      workflow: workflow ?? base.workflow,
      endpointDefaults: endpointDefaults ?? base.endpointDefaults,
      globalSetup: globalSetup ?? base.globalSetup,
      endpointSource: endpointSource ?? base.endpointSource,
    });

  // 孪生 0：原件必须是绿的（否则后面全是「恒红」）。
  check('原件零违规（否则下面全是恒红，没分辨力）', judge(base).length === 0, JSON.stringify(judge(base)));

  // 孪生 1：把真源那一行删掉 ⇒ ⇒ 必须红。
  const noSource = base.workflow.split(NL).filter((l) => !l.trim().startsWith(SOURCE + ':')).join(NL);
  check('删掉真源那一行 ⇒ ⇒ 必红', mutated(noSource).length > 0, '判了 ' + mutated(noSource).length + ' 条');

  // 孪生 2：真源写成 localhost ⇒ ⇒ 必须红（IPv6 坑）。
  const localhostSource = base.workflow.replace(
    /SHADOW_E2E_ENCEPHALON_URL: http:\/\/127\.0\.0\.1:\d{2,5}/,
    'SHADOW_E2E_ENCEPHALON_URL: http://localhost:60080'
  );
  check('真源写成 localhost ⇒ ⇒ 必红', mutated(localhostSource).length > 0, '判了 ' + mutated(localhostSource).length + ' 条');

  // 孪生 3：真源的端口写成 0 ⇒ ⇒ 必须红（0 = **不可连** ⇒ ⇒ 起来也没人打得到）。
  const zeroPort = base.workflow.replace(
    /SHADOW_E2E_ENCEPHALON_URL: http:\/\/127\.0\.0\.1:\d{1,5}/,
    'SHADOW_E2E_ENCEPHALON_URL: http://127.0.0.1:0'
  );
  check('真源端口写成 0 ⇒ ⇒ 必红（不可连的地址）', mutated(zeroPort).length > 0, '判了 ' + mutated(zeroPort).length + ' 条');

  // 孪生 3b：产品默认端口写死成 60080 ⇒ ⇒ 必须红（这一族最危险的一种）。
  const hardCodedProduct = base.endpointDefaults.replace(
    /DEFAULT_TELEENCEPHALON_URL\s*=\s*'[^']*'/,
    "DEFAULT_TELEENCEPHALON_URL = 'http://127.0.0.1:60080'"
  );
  check('产品默认端口写死成 60080 ⇒ ⇒ 必红', mutated(null, hardCodedProduct).length > 0, '判了 ' + mutated(null, hardCodedProduct).length + ' 条');

  // 孪生 4：bundle 那半边改成字面量 ⇒ ⇒ 必须红。
  const literalBundle = base.workflow.replace(REF_BUNDLE, BUNDLE_ENV + ': http://127.0.0.1:60080');
  check('bundle 半边改成字面量地址 ⇒ ⇒ 必红', mutated(literalBundle).length > 0, '判了 ' + mutated(literalBundle).length + ' 条');

  // 孪生 5：child 那半边改成字面量 ⇒ ⇒ 必须红。
  const literalChild = base.workflow.replace(REF_CHILD, CHILD_ENV + ': http://127.0.0.1:60080');
  check('child 半边改成字面量地址 ⇒ ⇒ 必红', mutated(literalChild).length > 0, '判了 ' + mutated(literalChild).length + ' 条');

  // 孪生 6：把「探针构建」那一步删掉 ⇒ ⇒ 必须红。
  const steps = splitSteps(base.workflow);
  const withoutProbe = steps
    .filter((s) => !s.includes('.probe-dist'))
    .join(NL + '      - name: __SENTINEL__');
  check('删掉「探针构建」那一步 ⇒ ⇒ 必红', mutated(withoutProbe).length > 0, '判了 ' + mutated(withoutProbe).length + ' 条');

  // 孪生 7：探针地址改成与真源相同 ⇒ ⇒ 必须红（那一问没有分辨力）。
  const vacuousProbe = base.workflow.replace(
    /VITE_PREFRONTAL_URL: http:\/\/127\.0\.0\.1:60195/,
    'VITE_PREFRONTAL_URL: ' + (findSourceValue(base.workflow) || '')
  );
  check('探针地址改成与真源相同 ⇒ ⇒ 必红（这一问没有分辨力）', mutated(vacuousProbe).length > 0, '判了 ' + mutated(vacuousProbe).length + ' 条');

  // 孪生 8：产品侧不读构建期地址 ⇒ ⇒ 必须红。
  const noEnvRead = base.endpointDefaults.split(NL).filter((l) => !l.includes(BUNDLE_ENV)).join(NL);
  check('endpointDefaults 不读 ' + BUNDLE_ENV + ' ⇒ ⇒ 必红', mutated(null, noEnvRead).length > 0, '判了 ' + mutated(null, noEnvRead).length + ' 条');

  // 孪生 9：global-setup 不引那个单一真源 ⇒ ⇒ 必须红。
  const noSourceModule = base.globalSetup.split(NL).filter((l) => !l.includes(ENDPOINT_SOURCE_REF)).join(NL);
  check('global-setup 不引「' + ENDPOINT_SOURCE_REF + '」⇒ ⇒ 必红', mutated(null, null, noSourceModule).length > 0, '判了 ' + mutated(null, null, noSourceModule).length + ' 条');

  // 孪生 9b：单一真源不读那个环境变量 ⇒ ⇒ 必须红。
  const noChildEnv = base.endpointSource.split(NL).filter((l) => !l.includes(CHILD_ENV)).join(NL);
  check('单一真源不从 ' + CHILD_ENV + ' 取 ⇒ ⇒ 必红', mutated(null, null, null, noChildEnv).length > 0, '判了 ' + mutated(null, null, null, noChildEnv).length + ' 条');

  // 孪生 9c：单一真源不用 `new URL(` 解析端口 ⇒ ⇒ 必须红。
  const noUrlParse = base.endpointSource.split(NL).filter((l) => !l.includes('new URL(')).join(NL);
  check('单一真源不用「new URL(」解析端口 ⇒ ⇒ 必红', mutated(null, null, null, noUrlParse).length > 0, '判了 ' + mutated(null, null, null, noUrlParse).length + ' 条');

  const ok = results.filter((r) => r.ok).length;
  const lines = results.map((r) => (r.ok ? '  ✔ ' : '  ✘ ') + r.name + (r.why ? '  —— ' + r.why : ''));
  console.log(lines.join(NL));
  console.log('自检：' + ok + '/' + results.length + ' 通过');
  return ok === results.length;
}

function main(argv) {
  if (argv.includes('--self-test')) {
    const { sources, missing } = readSources();
    if (missing.length > 0) {
      console.error('❌ 源没读全 ⇒ ⇒ 自检判不了（退出码 2）');
      for (const m of missing) console.error('   读不到：' + m);
      process.exit(2);
    }
    process.exit(selfTest(sources) ? 0 : 1);
  }
  const { sources, missing } = readSources();
  if (missing.length > 0) {
    console.error('❌ 源没读全 ⇒ ⇒ 「没红」不等于「没问题」（退出码 2）');
    for (const m of missing) console.error('   读不到：' + m);
    process.exit(2);
  }
  const v = judge(sources);
  if (argv.includes('--json')) {
    console.log(JSON.stringify({ filesRead: Object.keys(FILES).length, violations: v }, null, 2));
  } else {
    console.log('E2E 端脑地址接线闸：读 ' + Object.keys(FILES).length + ' 份源（真源 = ' + SOURCE + '）');
    if (v.length === 0) {
      console.log('✓ 零违规 —— 端脑地址由**一个真源**声明、**两处引用**、**构建后当场核对**');
    } else {
      console.log('✘ ' + v.length + ' 处违规：');
      for (const x of v) console.log('   - ' + x);
    }
  }
  process.exit(v.length === 0 ? 0 : 1);
}

main(process.argv.slice(2));
