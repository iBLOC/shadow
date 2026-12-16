/**
 * 闸的**分母覆盖**判据库（纯函数 · 零 I/O ⇒ ⇒ 自检能喂合成夹具）
 * ============================================================================
 *
 * ## 它守的是什么 —— 「**有闸但没分母**」这一族
 *
 * ⚠️ **病（2026-11-11 真 CI 实测）**：中心流水线（ci.yml）里**直跑**的闸
 *    —— mobile-a11y-contract / provider-parity / legacy-residue /
 *    neuron-ownership / e2e-credential-shape / rust-toolchain-pin /
 *    state-surface / failure-masking / preference-revocation / dead-env-vars /
 *    gen_tokens / gen_nav / gen-icons …—— **一道都没有落判读记录** ⇒ ⇒
 *    ⇒ ⇒ 于是那盏绿灯的**分母只有 4 道**（只有走 `run-gate-once` 的那几道）
 *    ⇒ ⇒ ⇒ **「一盏绿灯」证明的东西，比它看起来少得多**。
 *
 * ⇒ ⇒ **通用形态**：**绿灯没有分母** ⇒ ⇒ 「绿」这个字**不含量** ⇒ ⇒
 *        「没验成」的那几格被同一次绿灯吞掉了 ⇒ ⇒ ⇒ 与「失败长得像成功」同族，
 *        落在**读数**这一层。
 *
 * ## 三条判据（每条都有「正向会红」的自检用例）
 *
 *   C1 gate-step-not-tallied   闸步**必须**经由判读通道（`run-gate-once.mjs`）
 *                              ⇒ ⇒ 否则它的结论**没人收** ⇒ ⇒ 分母是假的。
 *   C2 job-without-denominator 含闸步的 job **必须**有汇总步（`gate-tally --report`）
 *                              ⇒ ⇒ 否则「那一盏灯」没有读数。
 *   C3 tally-without-sink      有汇总步的 job **必须**有落盘步（写 `GATE_RESULT_FILE=`）
 *                              ⇒ ⇒ 否则汇总读到**空文件** ⇒ ⇒ 它会报
 *                              「一行结果记录都没有」⇒ ⇒ **看着像绿**。
 *
 * ## 什么**不算**闸步（口径写清楚 ⇒ ⇒ 不许含糊）
 *
 *   · `--self-test` 的步 —— 那是**闸自己的夹具**，不是「一道闸」；
 *   · `--drill` 的步 —— 那是**副本演练**（绿→红→绿），不是一道闸；
 *   · `--report-only` 的步 —— 那是**普查/读数**，不阻断 ⇒ ⇒ 不该占分母。
 *   · `--ci-manifest-only` 的步（**前置对账**，2026-12-17）—— 那是**清单那一格**
 *     的前置读数（不扫仓／不判残留）⇒ ⇒ 判定权在**下面那道闸**（**同一道脚本**）
 *     ⇒ ⇒ **前提**：同一道脚本在**同一个 job 里**经由判读通道判过
 *     ⇒ ⇒ （前提不成立 ⇒ ⇒ 它**照旧**算一道闸 ⇒ ⇒ C1 照红 ⇒ ⇒ 不许有「没人收的洞」）。
 *
 * 用法：
 *   node scripts/lib/gate-coverage.mjs --self-test
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanYamlText } from './yaml-valid.mjs';

/** 闸脚本的形状：check-*.mjs ｜ gen_*.mjs ｜ gen-icons.mjs */
// ⚠️ 前缀**允许多段**（`shadow/scripts/check-x.mjs` ⇒ ⇒ 要认得全）
//    ⇒ ⇒ 否则跨仓那个 job 的闸名会被截成 `scripts/check-x.mjs`（认得出，但名字会骗人）。
const GATE_SCRIPT_RE = /(?:[\w.\-\/]*\/)?(check-[a-z0-9][a-z0-9-]*|gen_[a-z0-9_]+|gen-icons)\.mjs/g;

/** 「不算闸步」的参数（见上面的口径）。 */
export const NON_GATE_FLAGS = ['--self-test', '--drill', '--report-only'];

/**
 * 「**前置对账**」的参数（见上面的口径）—— ⚠️ 2026-12-17。
 *
 * ⚠️ 它**不是**无条件豁免：**前提**是同一道脚本在**同一个 job 里**经由判读通道判过
 *    ⇒ ⇒ 那个主体**有人收**（⇒ ⇒ 这一步只是**提前说人话**，不是第二道闸）
 *    ⇒ ⇒ 前提不成立 ⇒ ⇒ 它**照旧**算一道闸 ⇒ ⇒ C1 照红
 *    ⇒ ⇒ 所以这条豁免**开不出**「没人收的洞」。
 */
export const PRE_FLIGHT_FLAGS = ['--ci-manifest-only'];

export const CHANNEL_MARK = 'run-gate-once.mjs';
export const TALLY_MARK = 'gate-tally.mjs';
export const SINK_MARK = 'GATE_RESULT_FILE=';

function mapGet(node, key) {
  if (!node || node.type !== 'map') return null;
  for (const e of node.entries || []) {
    if (e.key === key) return e.value;
  }
  return null;
}
/**
 * 取一个 job 的 needs（**两种写法都要认**）。
 * ⚠️ 本仓的 YAML 扫描器把**流式**列表（needs: [a, b]）当成**标量** ⇒ ⇒
 *    ⇒ 这里必须自己把方括号拆掉 ⇒ ⇒ 否则「哪些 job 交记录」这份名单读不出来。
 * ⚠️ 而**块式**列表（- a）被扫成 seq ⇒ ⇒ 也要认。
 */
export function needsOf(jobMap) {
  const n = mapGet(jobMap, 'needs');
  if (!n) return [];
  if (n.type === 'seq') {
    const out = [];
    for (const item of n.items || []) {
      const node = item && item.node;
      if (node && node.type === 'scalar') {
        const v = String(node.value || '').trim();
        if (v) out.push(v);
      }
    }
    return out;
  }
  const raw = String(n.value || '').trim();
  if (!raw) return [];
  const inner = raw.startsWith('[') && raw.endsWith(']') ? raw.slice(1, -1) : raw;
  return inner
    .split(',')
    .map((s) => s.trim().replace(/^["']|["']$/g, ''))
    .filter(Boolean);
}

function scalarText(node) {
  if (!node) return '';
  if (node.type === 'scalar' || node.type === 'block-scalar') return String(node.value || '');
  return '';
}

/**
 * 把一个 workflow 文本拆成 job ⇒ ⇒ step。
 * @param {string} text
 * @returns {{id:string, name:string, steps:{name:string, run:string}[]}[]}
 */
export function parseWorkflowJobs(text) {
  const doc = scanYamlText(String(text || ''), { workflow: true }).doc;
  const jobsNode = mapGet(doc, 'jobs');
  const out = [];
  if (!jobsNode || jobsNode.type !== 'map') return out;
  for (const entry of jobsNode.entries || []) {
    const jobMap = entry.value;
    const stepsNode = mapGet(jobMap, 'steps');
    const steps = [];
    if (stepsNode && stepsNode.type === 'seq') {
      for (const item of stepsNode.items || []) {
        const stepMap = item.node;
        const run = scalarText(mapGet(stepMap, 'run'));
        const name = scalarText(mapGet(stepMap, 'name'));
        // ⚠️ **if 条件也要读**（2026-11-11 本刀）—— 一道闸若带 if: always()
        //    ⇒ ⇒ 它**前一步红了它照样跑** ⇒ ⇒ 不能把它算成「被跳过」。
        const ifCond = scalarText(mapGet(stepMap, 'if'));
        steps.push({ name, run, ifCond });
      }
    }
    out.push({
      id: String(entry.key),
      name: scalarText(mapGet(jobMap, 'name')) || String(entry.key),
      needs: needsOf(jobMap),
      steps,
    });
  }
  return out;
}

/**
 * 这一步是不是「一道闸」（**不是**自检／演练／普查）。
 * @param {{run:string}} step
 * @returns {{script:string}|null}
 */
export function gateScriptOf(step) {
  const run = String((step && step.run) || '');
  if (!run) return null;
  for (const flag of NON_GATE_FLAGS) {
    if (run.includes(flag)) return null;
  }
  GATE_SCRIPT_RE.lastIndex = 0;
  const m = GATE_SCRIPT_RE.exec(run);
  if (!m) return null;
  return { script: m[0] };
}

/**
 * 这一步是不是「**前置对账**」步（`--ci-manifest-only` 那一族）。
 *
 * ⚠️ 它**不是**「不算闸步」—— 它**要**看**有没有人收** ⇒ ⇒ 判定权在
 *    `classifyJob`（那里知道本 job 里哪些脚本**经由通道**判过）。
 *
 * @param {{run:string}} step
 * @returns {{script:string, flag:string}|null}
 */
export function preFlightScriptOf(step) {
  const run = String((step && step.run) || '');
  if (!run) return null;
  for (const flag of NON_GATE_FLAGS) {
    if (run.includes(flag)) return null;
  }
  for (const flag of PRE_FLIGHT_FLAGS) {
    if (!run.includes(flag)) continue;
    GATE_SCRIPT_RE.lastIndex = 0;
    const m = GATE_SCRIPT_RE.exec(run);
    if (!m) return null;
    return { script: m[0], flag };
  }
  return null;
}

/**
 * 判一个 job：闸步清单 ／ 是否经由通道 ／ 有没有分母。
 * @param {{id:string, name:string, steps:{name:string, run:string}[]}} job
 */
export function classifyJob(job) {
  const gates = [];
  const preFlights = [];
  let viaChannel = false;
  let hasTally = false;
  let hasSink = false;
  const steps = job.steps || [];
  // ⚠️ **第一遍**（2026-12-17）：先认「本 job 里**经由判读通道**判过哪些脚本」
  //    ⇒ ⇒ 前置对账步的豁免**依赖它**（⇒ ⇒ 前提不成立 ⇒ ⇒ 照旧算一道闸 ⇒ ⇒ C1 照红）。
  const channelScripts = new Set();
  for (const step of steps) {
    const run = String(step.run || '');
    if (!run.includes(CHANNEL_MARK)) continue;
    GATE_SCRIPT_RE.lastIndex = 0;
    const m = GATE_SCRIPT_RE.exec(run);
    if (m) channelScripts.add(m[0]);
  }
  for (let i = 0; i < steps.length; i += 1) {
    const step = steps[i];
    const run = String(step.run || '');
    if (run.includes(CHANNEL_MARK)) viaChannel = true;
    if (run.includes(TALLY_MARK) && run.includes('--report')) hasTally = true;
    if (run.includes(SINK_MARK)) hasSink = true;
    // ⚠️ **前置对账步**（2026-12-17）：它**不是**一道独立的闸 ⇒ ⇒ 不占分母
    //    ⇒ ⇒ **前提**：同一道脚本在本 job 里**经由通道**判过（⇒ ⇒ 结论有人收）
    //    ⇒ ⇒ 前提不成立 ⇒ ⇒ 下面那个 `gates.push` 照旧把它算成一道闸 ⇒ ⇒ C1 照红。
    // ⚠️ **顺序要紧**：前置对账步**也是** `check-*.mjs` ⇒ ⇒ 必须**先**认它
    //    ⇒ ⇒ 否则 `gateScriptOf` 会把它当普通闸步收走 ⇒ ⇒ 豁免永远轮不到。
    const pf = preFlightScriptOf(step);
    const g = pf ? null : gateScriptOf(step);
    const pfCovered = pf ? channelScripts.has(pf.script) : false;
    if (pf && pfCovered) {
      preFlights.push({
        name: step.name,
        script: pf.script,
        flag: pf.flag,
        stepIndex: i + 1,
        stepNo: i + 2,
      });
    } else if (g || pf) {
      gates.push({
        name: step.name,
        script: (g || pf).script,
        viaChannel: run.includes(CHANNEL_MARK),
        // ⚠️ 这一步是不是**前置对账**（没被覆盖的那种）⇒ ⇒ 它**照旧**占分母。
        preFlight: Boolean(pf),
        // ⚠️ **步号**（2026-11-11 本刀）—— 归因要能点名到「哪一步」。
        //    stepIndex ＝ **文件里**第几个步（1 起）；stepNo ＝ **GitHub 界面**里第几步。
        //    ⚠️ 两者**差 1** ⇒ ⇒ 因为界面把「Set up job」算作第 1 步
        //    ⇒ ⇒ （真 CI run 42783415633 逐 step 校准：文件里第 8 个步 ＝ 界面第 8 步
        //    ⇒ ⇒ ＝ 「Neuron ownership check」—— 那一轮 Brain gates 的第 8 步红）。
        stepIndex: i + 1,
        stepNo: i + 2,
        // ⚠️ 这一步**是不是 --strict** ⇒ ⇒ 它决定「判不了」会不会**阻断**那一步
        //    ⇒ ⇒ 而「阻断」才让后面的步被跳过 ⇒ ⇒ 归因必须用它。
        strict: run.includes('--strict'),
        // ⚠️ **带 if 的步** ⇒ ⇒ 前一步红了它**照样跑**（always/failure/cancelled）
        //    ⇒ ⇒ 它没交记录 ⇒ ⇒ **不是**「被跳过」⇒ ⇒ 是「真丢了」⇒ ⇒ 两码事。
        runsAfterFailure: /always\(\)|failure\(\)|cancelled\(\)/.test(String(step.ifCond || '')),
      });
    }
  }
  return {
    id: job.id,
    name: job.name,
    needs: job.needs || [],
    gates,
    // ⚠️ 前置对账步（**不占分母**，但**要可见**）—— 2026-12-17
    preFlights,
    gateCount: gates.length,
    viaChannel,
    hasTally,
    hasSink,
  };
}

/**
 * 这个 workflow 的**名字**（顶层 `name:` 字段）⇒ ⇒ 与 GitHub 的 `GITHUB_WORKFLOW` **同源**。
 *
 * ⚠️ 为什么要有它：汇总步要回答「**这一盏灯该验几道**」⇒ ⇒ 得先认得自己是谁
 *   ⇒ ⇒ 而 CI 里那个名字就是 `GITHUB_WORKFLOW` ⇒ ⇒ 两者必须用同一把尺子取。
 *
 * @param {string} text workflow 的 YAML 全文
 * @returns {string} 名字（读不出 ⇒ ⇒ 空串）
 */
export function workflowNameOf(text) {
  try {
    const doc = scanYamlText(String(text || ''), { workflow: true }).doc;
    return scalarText(mapGet(doc, 'name')) || '';
  } catch (err) {
    return '';
  }
}

/**
 * 「**该验几道**」—— 分母的**分母**。
 *
 * ⚠️ 为什么必须自己算（2026-11-11 真 CI 实测，run 42783415633）：
 *   汇总步的输入是「**收到几条判读记录**」⇒ ⇒ 红灯时闸步被 skipped ⇒ ⇒
 *   记录没交上来 ⇒ ⇒ 分母从 30 **缩到 20** ⇒ ⇒ 「红 0 ｜ 20 道」会被读成全绿
 *   ⇒ ⇒ **假绿**。⇒ ⇒ 而「该验几道」是**workflow 定义里写着的事实** ⇒ ⇒
 *   自己算 ⇒ ⇒ 汇总步就能报「该验 30 ｜ 实跑 20 ⇒ ⇒ 少跑 10 道 ⇒ ⇒ 那一格判不了」。
 *
 * ⚠️ **口径与覆盖闸完全同源**（同一套 `parseWorkflowJobs` ＋ `classifyJob`）
 *   ⇒ ⇒ 零手写名单 ⇒ ⇒ 覆盖闸说「闸步 30」这里就说「该验 30」⇒ ⇒ 两把尺不会打架。
 *
 * ⚠️ **作用域**（两条）：
 *   · 当前 job **自己**有闸 ⇒ ⇒ 只算**这个 job**的（它的记录只来自它自己）；
 *   · 当前 job **没有**闸（那是「收 artifacts 的总分母 job」）⇒ ⇒ 算**整个 workflow**的
 *     （它的记录来自别的 job）。
 *
 * @param {{text:string, jobId?:string}} input
 * @returns {{scope:'job'|'workflow', expected:number, gates:string[]}}
 */
export function expectedGates({ text, jobId }) {
  const jobs = parseWorkflowJobs(String(text || '')).map(classifyJob);
  let scope = 'workflow';
  let target = jobs;
  const id = String(jobId || '');
  if (id) {
    const hit = jobs.find((j) => j.id === id);
    if (hit && hit.gateCount > 0) {
      scope = 'job';
      target = [hit];
    }
  }
  const gates = [];
  const plan = [];
  const jobPlans = [];
  for (const j of target) {
    for (const g of j.gates) {
      gates.push(g.script);
      plan.push(g);
    }
    jobPlans.push({ id: j.id, name: j.name, gates: j.gates });
  }
  // ⚠️ **plan ＝ 按 job 分组的闸步清单**（含步号／名字／strict）⇒ ⇒
  //    「少跑的那几道」要能**点名到 job ＋ 步** ⇒ ⇒ 归因的原料就在这里。
  return { scope, expected: gates.length, gates, plan, jobs: jobPlans };
}

/**
 * 判一个 workflow ⇒ ⇒ 找出三条缺口。
 * @param {string} text
 * @param {{file?:string}} [opts]
 */
export function judgeWorkflow(text, opts) {
  const options = opts || {};
  const file = options.file || '(未知名)';
  const jobs = parseWorkflowJobs(text).map(classifyJob);
  const findings = [];
  for (const job of jobs) {
    for (const g of job.gates) {
      if (!g.viaChannel) {
        findings.push({
          kind: 'gate-step-not-tallied',
          file,
          job: job.id,
          gate: g.script,
          message:
            'workflow「' + file + '」的 job「' + job.id + '」里有一道闸「' + g.script +
            '」是**直跑**的 ⇒ ⇒ 它的结论**没人收** ⇒ ⇒ 那盏灯的分母是假的',
        });
      }
    }
    if (job.gateCount > 0 && !job.hasTally) {
      findings.push({
        kind: 'job-without-denominator',
        file,
        job: job.id,
        gate: null,
        message:
          'workflow「' + file + '」的 job「' + job.id + '」跑着 ' + job.gateCount +
          ' 道闸 ⇒ ⇒ 却**没有汇总步**（gate-tally --report）⇒ ⇒ 那一盏灯**没有分母**',
      });
    }
    if (job.hasTally && !job.hasSink) {
      findings.push({
        kind: 'tally-without-sink',
        file,
        job: job.id,
        gate: null,
        message:
          'workflow「' + file + '」的 job「' + job.id + '」有汇总步 ⇒ ⇒ 却**没有落盘步**' +
          '（写 GATE_RESULT_FILE=）⇒ ⇒ 汇总会读到空文件 ⇒ ⇒ 它会报「一行记录都没有」' +
          '⇒ ⇒ **看着像绿**',
      });
    }
  }
  // ── C4：**汇总 job 的 needs 清单**必须**覆盖**这一盏灯里**所有**含闸的 job ──
  // ⚠️ 「哪些 job 交记录」这份名单是**手写**的 ⇒ ⇒ 而「哪些 job 含闸」是**另一份事实**
  //    ⇒ ⇒ 两份事实之间**没有对账** ⇒ ⇒ 漏一个 ⇒ ⇒ 那个 job 的判读记录**不会被收进来**
  //    ⇒ ⇒ 总分母**少算** ⇒ ⇒ 「看起来很对，但少算了」＝ **最坏的一类假绿**。
  const gateJobIds = jobs.filter((j) => j.gateCount > 0).map((j) => j.id);
  const aggregateJobs = jobs.filter((j) => j.gateCount === 0 && j.hasTally);
  const notes = [];
  for (const a of aggregateJobs) {
    const needSet = new Set(a.needs || []);
    for (const g of gateJobIds) {
      if (!needSet.has(g)) {
        findings.push({
          kind: 'tally-needs-missing-gate-job',
          file,
          job: a.id,
          gate: g,
          message:
            'workflow「' + file + '」的汇总 job「' + a.id + '」的 needs 里**没有**含闸的 job「' + g +
            '」⇒ ⇒ 那个 job 的判读记录**不会被收进来** ⇒ ⇒ 这一盏灯的总分母**少算**',
        });
      }
    }
    for (const n of a.needs || []) {
      if (!gateJobIds.includes(n)) {
        notes.push(
          '汇总 job「' + a.id + '」的 needs 里列了不含闸的 job「' + n +
          '」（只是多等一会儿 ⇒ ⇒ 不判红）',
        );
      }
    }
  }
  // ⚠️ 2026-12-17：前置对账步（**不占分母**）**要可见** ⇒ ⇒ 「放行 ≠ 看不见」。
  for (const j of jobs) {
    for (const pf of j.preFlights || []) {
      notes.push(
        'job「' + j.id + '」的第 ' + pf.stepIndex + ' 步「' + pf.name + '」（' + pf.script + ' ' + pf.flag +
        '）⇒ ⇒ **前置对账**（不扫仓／不判残留）⇒ ⇒ 它的结论由**同一 job 里经由判读通道的同名闸步**收' +
        ' ⇒ ⇒ 不占分母',
      );
    }
  }
  return {
    file,
    jobs,
    findings,
    notes,
    gateCount: jobs.reduce((a, j) => a + j.gateCount, 0),
    talliedGates: jobs.reduce(
      (a, j) => a + j.gates.filter((g) => g.viaChannel).length,
      0,
    ),
    jobsWithDenominator: jobs.filter((j) => j.gateCount > 0 && j.hasTally).length,
    jobsWithGates: jobs.filter((j) => j.gateCount > 0).length,
  };
}

/**
 * 债对账：把「实测缺口」与「登记在册的存量债」对账。
 *
 * ⚠️ 与治理闸（check-gate-discipline.mjs）**同款纪律**：
 *   · 实测有缺口、登记没有 ⇒ ⇒ **新增即错** ⇒ ⇒ 红（不许悄悄长出来）；
 *   · 登记在册 ⇒ ⇒ **放行**（但仍然打印 ⇒ ⇒ 放行 ≠ 看不见）；
 *   · 登记在册、但实测**没有**缺口了 ⇒ ⇒ **要销账** ⇒ ⇒ 红（清单不许过期）。
 * ⚠️ 而 `strictFiles`（主 CI 与本仓自己新建的灯）**不留例外** ⇒ ⇒
 *    它们的缺口一律红 ⇒ ⇒ 那几盏灯不许欠。
 *
 * @param {{file:string, findings:object[]}[]} results
 * @param {Record<string, {why:string, when:string}>} registry
 * @param {string[]} strictFiles
 */
export function reconcileCoverage(results, registry, strictFiles) {
  const reg = registry || {};
  const strict = new Set(strictFiles || []);
  const tolerated = [];
  const unregistered = [];
  const stale = [];
  const strictFindings = [];

  for (const res of results || []) {
    const file = res.file;
    const findings = res.findings || [];
    if (strict.has(file)) {
      for (const f of findings) {
        strictFindings.push({ file, kind: f.kind, message: f.message });
      }
      continue;
    }
    const known = Object.prototype.hasOwnProperty.call(reg, file);
    if (findings.length > 0) {
      if (known) {
        tolerated.push({ file, count: findings.length, why: reg[file].why, when: reg[file].when });
      } else {
        unregistered.push({ file, count: findings.length, kinds: [...new Set(findings.map((f) => f.kind))] });
      }
    } else if (known) {
      stale.push({ file });
    }
  }
  return { tolerated, unregistered, stale, strictFindings };
}

/** 汇总一句人话（**必须带分母**）。 */
export function renderCoverage(result) {
  const r = result || {};
  const lines = [];
  lines.push(
    '⇒ ⇒ 闸的分母覆盖：闸步 ' + (r.gateCount || 0) + ' ｜ 经由判读通道 ' +
      (r.talliedGates || 0) + ' ｜ 有闸的 job ' + (r.jobsWithGates || 0) +
      ' ｜ 有分母的 job ' + (r.jobsWithDenominator || 0),
  );
  for (const f of r.findings || []) {
    lines.push('   · [' + f.kind + '] ' + f.message);
  }
  for (const n of r.notes || []) {
    lines.push('   · [note] ' + n);
  }
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// 自检 —— 纯夹具 ⇒ ⇒ 不需要磁盘上的任何 workflow
// ---------------------------------------------------------------------------
function selfTest() {
  const cases = [];
  const add = (name, run) => cases.push({ name, run });

  const wf = [
    'name: T',
    'on:',
    '  push:',
    '    branches: [master]',
    'jobs:',
    '  a:',
    '    name: A',
    '    runs-on: ubuntu-latest',
    '    steps:',
    '      - name: sink',
    '        run: echo "GATE_RESULT_FILE=$RUNNER_TEMP/g.ndjson" >> "$GITHUB_ENV"',
    '      - name: gate',
    '        run: node scripts/run-gate-once.mjs --strict scripts/check-foo.mjs',
    '      - name: tally',
    '        run: node scripts/lib/gate-tally.mjs --report',
    '',
  ].join('\n');

  add('完整合规的 workflow ⇒ ⇒ 零缺口', () => {
    const res = judgeWorkflow(wf, { file: 't.yml' });
    return res.findings.length === 0 && res.gateCount === 1 && res.talliedGates === 1;
  });

  add('闸步**直跑** ⇒ ⇒ 恰好红 C1', () => {
    const bad = wf.replace(
      'run: node scripts/run-gate-once.mjs --strict scripts/check-foo.mjs',
      'run: node scripts/check-foo.mjs',
    );
    const res = judgeWorkflow(bad, { file: 't.yml' });
    return res.findings.length === 1 && res.findings[0].kind === 'gate-step-not-tallied';
  });

  add('有闸但**没有汇总步** ⇒ ⇒ 恰好红 C2', () => {
    const bad = wf.replace('      - name: tally\n        run: node scripts/lib/gate-tally.mjs --report\n', '');
    const res = judgeWorkflow(bad, { file: 't.yml' });
    return res.findings.length === 1 && res.findings[0].kind === 'job-without-denominator';
  });

  add('有汇总步但**没有落盘步** ⇒ ⇒ 恰好红 C3', () => {
    const bad = wf.replace(
      '      - name: sink\n        run: echo "GATE_RESULT_FILE=$RUNNER_TEMP/g.ndjson" >> "$GITHUB_ENV"\n',
      '',
    );
    const res = judgeWorkflow(bad, { file: 't.yml' });
    return res.findings.length === 1 && res.findings[0].kind === 'tally-without-sink';
  });

  add('孪生：自检步**不算**闸步（它不占分母）', () => {
    const st = wf.replace('scripts/check-foo.mjs', 'scripts/check-foo.mjs --self-test');
    const res = judgeWorkflow(st, { file: 't.yml' });
    // ⚠️ 期望是**零缺口**：这个 job 一道闸都没有了 ⇒ ⇒ 「没有闸」不需要分母
    //    ⇒ ⇒ （第一版这里写成「期望 1 条 job-without-denominator」⇒ ⇒ 当场自检红
    //    ⇒ ⇒ 真相是**夹具的期望写错了**，不是判据写错了。）
    return res.gateCount === 0 && res.findings.length === 0;
  });

  add('孪生：演练步（--drill）**不算**闸步', () => {
    const st = wf.replace('scripts/check-foo.mjs', 'scripts/check-foo.mjs --drill');
    const res = judgeWorkflow(st, { file: 't.yml' });
    return res.gateCount === 0;
  });

  add('孪生：普查步（--report-only）**不算**闸步', () => {
    const st = wf.replace('scripts/check-foo.mjs', 'scripts/check-foo.mjs --report-only');
    const res = judgeWorkflow(st, { file: 't.yml' });
    return res.gateCount === 0;
  });

  // ── 前置对账步（2026-12-17）—— 豁免**必须**带前提 ⇒ ⇒ 不许有「没人收的洞」──
  const wfPreFlight = wf.replace(
    '      - name: gate\n        run: node scripts/run-gate-once.mjs --strict scripts/check-foo.mjs\n',
    '      - name: preflight\n        run: node scripts/check-foo.mjs --ci-manifest-only\n' +
      '      - name: gate\n        run: node scripts/run-gate-once.mjs --strict scripts/check-foo.mjs\n',
  );

  add('前置对账步（--ci-manifest-only）＋ 同 job 的通道步 ⇒ ⇒ **不占分母**（结论有人收）', () => {
    const res = judgeWorkflow(wfPreFlight, { file: 't.yml' });
    const job = res.jobs[0];
    return (
      res.gateCount === 1 &&
      res.findings.length === 0 &&
      (job.preFlights || []).length === 1 &&
      job.preFlights[0].script === 'scripts/check-foo.mjs' &&
      job.preFlights[0].stepIndex === 2
    );
  });

  add('前置对账步**没有**对应的通道步 ⇒ ⇒ **照红**（不许有「没人收的洞」）', () => {
    const st = wf.replace(
      '      - name: gate\n        run: node scripts/run-gate-once.mjs --strict scripts/check-foo.mjs\n',
      '      - name: preflight\n        run: node scripts/check-foo.mjs --ci-manifest-only\n',
    );
    const res = judgeWorkflow(st, { file: 't.yml' });
    return (
      res.gateCount === 1 &&
      res.findings.length === 1 &&
      res.findings[0].kind === 'gate-step-not-tallied' &&
      (res.jobs[0].preFlights || []).length === 0
    );
  });

  add('前置对账步的脚本与通道步**不是同一个** ⇒ ⇒ 照红（豁免是**按脚本**走的）', () => {
    const st = wfPreFlight.replace(
      'node scripts/run-gate-once.mjs --strict scripts/check-foo.mjs',
      'node scripts/run-gate-once.mjs --strict scripts/check-bar.mjs',
    );
    const res = judgeWorkflow(st, { file: 't.yml' });
    return (
      res.gateCount === 2 &&
      res.findings.length === 1 &&
      res.findings[0].kind === 'gate-step-not-tallied' &&
      (res.jobs[0].preFlights || []).length === 0
    );
  });

  add('continue-on-error **不构成**豁免（直跑仍红）', () => {
    const st = wf.replace(
      '      - name: gate\n        run: node scripts/run-gate-once.mjs --strict scripts/check-foo.mjs\n',
      '      - name: gate\n        continue-on-error: true\n        run: node scripts/check-foo.mjs\n',
    );
    const res = judgeWorkflow(st, { file: 't.yml' });
    return (
      res.gateCount === 1 &&
      res.findings.length === 1 &&
      res.findings[0].kind === 'gate-step-not-tallied'
    );
  });

  add('「该验几道」：前置对账步**不占**分母（分母不被前置读数撑大）', () => {
    const res = expectedGates({ text: wfPreFlight, jobId: 'a' });
    return res.expected === 1 && res.gates.length === 1;
  });

  add('生成器类闸（gen_tokens / gen_nav / gen-icons）**也算**闸步', () => {
    const st = [
      'jobs:',
      '  a:',
      '    runs-on: ubuntu-latest',
      '    steps:',
      '      - name: gen',
      '        run: node scripts/gen_tokens.mjs -- --check',
      '      - name: gen2',
      '        run: node brand/gen-icons.mjs -- --check',
      '',
    ].join('\n');
    const res = judgeWorkflow(st, { file: 't.yml' });
    return res.gateCount === 2;
  });

  add('跨仓那个 job（仓检在子目录里）⇒ ⇒ 闸步照样认得出', () => {
    const st = [
      'jobs:',
      '  a:',
      '    runs-on: ubuntu-latest',
      '    steps:',
      '      - name: gate',
      '        run: node shadow/scripts/run-gate-once.mjs --strict shadow/scripts/check-foo.mjs',
      '',
    ].join('\n');
    const res = judgeWorkflow(st, { file: 't.yml' });
    return res.gateCount === 1 && res.findings.length === 1 && res.findings[0].kind === 'job-without-denominator';
  });

  add('没有 jobs 的文本 ⇒ ⇒ 零闸零缺口（不假装有问题）', () => {
    const res = judgeWorkflow('name: T\n', { file: 't.yml' });
    return res.jobs.length === 0 && res.findings.length === 0;
  });

  add('债对账：登记在册的缺口 ⇒ ⇒ **放行**（只报，不红）', () => {
    const cmp = reconcileCoverage(
      [{ file: 'a.yml', findings: [{ kind: 'gate-step-not-tallied' }] }],
      { 'a.yml': { why: 'x', when: 'y' } },
      [],
    );
    return cmp.unregistered.length === 0 && cmp.tolerated.length === 1 && cmp.stale.length === 0;
  });

  add('债对账：新缺口没登记 ⇒ ⇒ 红（新增即错）', () => {
    const cmp = reconcileCoverage(
      [{ file: 'b.yml', findings: [{ kind: 'gate-step-not-tallied' }] }],
      {},
      [],
    );
    return cmp.unregistered.length === 1 && cmp.tolerated.length === 0;
  });

  add('债对账：登记了、但缺口没了 ⇒ ⇒ 红（要销账）', () => {
    const cmp = reconcileCoverage(
      [{ file: 'c.yml', findings: [] }],
      { 'c.yml': { why: 'x', when: 'y' } },
      [],
    );
    return cmp.stale.length === 1 && cmp.tolerated.length === 0;
  });

  // ── C4 的四格（聚合 job 的 needs 清单 vs 哪些 job 含闸）─────────────────
  const wfAgg = [
    'jobs:',
    '  a:',
    '    runs-on: ubuntu-latest',
    '    steps:',
    '      - name: sink',
    '        run: echo "GATE_RESULT_FILE=$RUNNER_TEMP/g.ndjson" >> "$GITHUB_ENV"',
    '      - name: gate',
    '        run: node scripts/run-gate-once.mjs --strict scripts/check-foo.mjs',
    '      - name: tally',
    '        run: node scripts/lib/gate-tally.mjs --report',
    '  b:',
    '    runs-on: ubuntu-latest',
    '    steps:',
    '      - name: sink',
    '        run: echo "GATE_RESULT_FILE=$RUNNER_TEMP/g.ndjson" >> "$GITHUB_ENV"',
    '      - name: gate2',
    '        run: node scripts/run-gate-once.mjs --strict scripts/check-bar.mjs',
    '      - name: tally',
    '        run: node scripts/lib/gate-tally.mjs --report',
    '  agg:',
    '    needs: [a, b]',
    '    runs-on: ubuntu-latest',
    '    steps:',
    '      - name: sink',
    '        run: echo "GATE_RESULT_FILE=$RUNNER_TEMP/g.ndjson" >> "$GITHUB_ENV"',
    '      - name: tally',
    '        run: node scripts/lib/gate-tally.mjs --report',
    '',
  ].join('\n');

  add('C4 孪生：汇总 job 的 needs 覆盖**全部**含闸 job ⇒ ⇒ 零缺口', () => {
    const res = judgeWorkflow(wfAgg, { file: 't.yml' });
    return res.findings.length === 0;
  });

  add('C4：汇总 job 的 needs **漏了**一个含闸 job ⇒ ⇒ 恰好红（总分母会少算）', () => {
    const bad = wfAgg.replace('needs: [a, b]', 'needs: [a]');
    const res = judgeWorkflow(bad, { file: 't.yml' });
    return (
      res.findings.length === 1 &&
      res.findings[0].kind === 'tally-needs-missing-gate-job' &&
      res.findings[0].gate === 'b'
    );
  });

  add('C4 孪生：needs 多列一个不含闸的 job ⇒ ⇒ **不红**（只是多等一会儿 ⇒ ⇒ 只出声）', () => {
    const st = wfAgg.replace('needs: [a, b]', 'needs: [a, b, zzz]');
    const res = judgeWorkflow(st, { file: 't.yml' });
    return res.findings.length === 0 && (res.notes || []).length === 1;
  });

  add('C4 孪生：含闸 job 自己也有汇总步（它**不是**汇总 job）⇒ ⇒ C4 不适用', () => {
    const st = wfAgg.split('  agg:')[0];
    const res = judgeWorkflow(st, { file: 't.yml' });
    return res.findings.filter((f) => f.kind === 'tally-needs-missing-gate-job').length === 0;
  });

  // ── 「该验几道」（2026-11-11 本刀：分母的**分母**）──
  add('「该验几道」：当前 job 自己有闸 ⇒ ⇒ 只算**这个 job**的（作用域＝job）', () => {
    const res = expectedGates({ text: wfAgg, jobId: 'a' });
    return res.scope === 'job' && res.expected === 1 && res.gates.length === 1;
  });

  add('「该验几道」：当前 job **没有**闸（那是收 artifacts 的总分母 job）⇒ ⇒ 算**整个 workflow**的', () => {
    const res = expectedGates({ text: wfAgg, jobId: 'agg' });
    return res.scope === 'workflow' && res.expected === 2;
  });

  add('「该验几道」：不给 jobId ⇒ ⇒ 整个 workflow 的（默认）', () => {
    const res = expectedGates({ text: wfAgg, jobId: '' });
    return res.scope === 'workflow' && res.expected === 2;
  });

  add('「该验几道」：**步号**可读（界面口径 ＝ 文件序号 + 1，因为界面把「Set up job」算作第 1 步）', () => {
    const res = expectedGates({ text: wfAgg, jobId: 'a' });
    const g = res.plan[0];
    // 夹具 job a 的步序：sink(1) / gate(2) / tally(3) ⇒ ⇒ 闸在**文件里第 2** 个步
    // ⇒ ⇒ 界面口径（＝ 文件序号 + 1）＝ 3。
    return g.stepIndex === 2 && g.stepNo === 3 && g.name === 'gate';
  });

  add('「该验几道」：**strict** 可读（它决定「判不了」会不会阻断那一步）', () => {
    const res = expectedGates({ text: wfAgg, jobId: 'a' });
    return res.plan[0].strict === true;
  });

  add('「该验几道」：plan 带 job 身份（归因要按 job 分组）', () => {
    const res = expectedGates({ text: wfAgg, jobId: '' });
    return res.jobs.length === 3 && res.jobs.map((j) => j.id).join(',') === 'a,b,agg';
  });

  add('「该验几道」：**没有一个闸的 workflow** ⇒ ⇒ 该验 0 道（不是「判不了」）', () => {
    const res = expectedGates({ text: 'jobs:\n  a:\n    runs-on: ubuntu-latest\n    steps:\n      - name: x\n        run: echo hi\n', jobId: 'a' });
    return res.expected === 0 && res.scope === 'workflow';
  });

  add('workflow 名字：读得出顶层 name:', () => {
    return workflowNameOf('name: X\njobs:\n  a:\n    runs-on: ubuntu-latest\n') === 'X';
  });

  add('workflow 名字：读不出 ⇒ ⇒ 空串（**不猜**）', () => {
    return workflowNameOf('这不是 YAML') === '';
  });

  add('严格名单（主 CI 那几盏灯）⇒ ⇒ **不留例外** ⇒ ⇒ 缺口一律红', () => {
    const cmp = reconcileCoverage(
      [{ file: 'ci.yml', findings: [{ kind: 'gate-step-not-tallied' }] }],
      { 'ci.yml': { why: 'x', when: 'y' } },
      ['ci.yml'],
    );
    return cmp.strictFindings.length === 1 && cmp.tolerated.length === 0 && cmp.unregistered.length === 0;
  });

  let bad = 0;
  for (const c of cases) {
    let ok = false;
    try {
      ok = c.run() === true;
    } catch (err) {
      ok = false;
    }
    console.log((ok ? '  [PASS] ' : '  [FAIL] ') + c.name);
    if (!ok) bad += 1;
  }
  console.log('  判据自检：' + (cases.length - bad) + '/' + cases.length);
  if (bad > 0) {
    console.error('❌ 自检没过 ⇒ 闸门自己不可信');
    process.exit(1);
  }
  console.log('✅ 自检通过');
  process.exit(0);
}

// ⚠️ **入口守卫** —— 这个文件同时是**判据库**（被 check-gate-tally-coverage.mjs import）
//    ⇒ ⇒ 没有守卫 ⇒ ⇒ 一 import 就执行 CLI 块 ⇒ ⇒ **把宿主进程直接带走**。
const invokedDirectly = (() => {
  try {
    const here = process.argv[1] ? resolve(process.argv[1]) : '';
    const self = resolve(fileURLToPath(import.meta.url));
    return here === self;
  } catch (err) {
    return false;
  }
})();

if (invokedDirectly) {
  const argv = process.argv.slice(2);
  if (argv.includes('--self-test')) {
    selfTest();
  } else {
    console.log('用法: node scripts/lib/gate-coverage.mjs --self-test');
    process.exit(2);
  }
}
