#!/usr/bin/env node
/**
 * flow 线形状闸 —— 「客户端与 `/api/flows` 说同一种话」这一刀的门面
 * ============================================================================
 *
 * ## 它钉什么
 *
 * 2026-11-19（P3）把 flow 面的线形状**一次性切换**（产品未上线 ⇒ 不写兼容层）：
 *
 *   · **一次运行有三支结局**：`completed`（产出）／**`paused`（暂停等人）**
 *     ／失败（非 2xx ＋ JSON 错误面）；
 *   · **暂停带官方那枚 `interruptId`**（resume 要配的就是它 ⇒ ⇒ 载荷不许
 *     在途中丢 —— 父仓 U+37F9 条②③那格深课）；
 *   · **失败面走端脑规范形状** `{"error":{code,message,details?}}`
 *     （以前是 Rust Debug 纯文本 ⇒ ⇒ 客户端只能把那一串原样显示）；
 *   · **两端同一条路** `POST /api/flows/{id}/run`（桌面端以前打的是
 *     `/api/flows/by-name/{name}/invoke` ⇒ ⇒ **服务端没有那条路由**
 *     ⇒ ⇒ 桌面的 flow run **今天是 404**，而且还漏了 admin 钥匙）。
 *
 * ⚠️ 为什么要有闸：上面每一格单独看都「绿」—— 路由在、客户端有方法、
 * 回包有字段 —— 但**形状一漂**（客户端少读一个字段／服务端把暂停又压成
 * 500／有人把 by-name 那条路由加回来）⇒ ⇒ **编译照样过** ⇒ ⇒ 失败长得像
 * 「暂停是崩了」。
 *
 * ## 六条
 *
 *   F1 服务端 run 路由回**结构化 outcome**（completed ＋ outputs ＋ paused
 *      ＋ requestedInput 四处逐字都在）
 *   F2 **官方 interruptId 逐字到线上**（`request.interrupt_id`；那一段
 *      **不许现编 UUID**）
 *   F3 两端读**同一个**形状（都有 status ＋ requestedInput；**旧形状
 *      不许回来**：桌面端不许把 outputs 当必有，移动端不许「整个 body 当
 *      outputs」）
 *   F4 **by-name/invoke 零命中**（客户端调用点 ／ 服务端路由 ／ 端点地图
 *      那一行 `missing` 全都不许有）
 *   F5 run 的调用点**带 admin 凭据**（门型 `auto` ⇒ POST ⇒ admin ⇒ ⇒
 *      漏了钥匙就是 403）
 *   F6 失败面走 `ApiError`（`{"error":…}`）；**不许**再把 `format!("{:?}", e)`
 *      当错误体发出去
 *
 * ## 用法
 *
 *   node scripts/check-flow-wire.mjs              # 判
 *   node scripts/check-flow-wire.mjs --self-test  # 判据自检（N/N）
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
export const RULE_COUNT = 10;

/** 出现次数（纯字符串计数 ⇒ ⇒ 不引正则 ⇒ ⇒ 不用怕反斜杠被吃）。 */
function hits(src, needle) {
  if (!needle) return 0;
  return src.split(needle).length - 1;
}

/** 某个词元第一次出现的位置（没有 ⇒ -1）。 */
function indexOf(src, needle) {
  if (!needle) return -1;
  return src.indexOf(needle);
}

/**
 * 去掉注释（行注释 ＋ 块注释）⇒ ⇒ 判「代码」的规则都吃剥过的。
 *
 * ⚠️ 行注释的起点不能是 URL 协议头里的 `//`（`check-lobe-dispatch.mjs`
 * 自检逮出来的同族坑）⇒ ⇒ 找 `//` 时跳过前一个字符是 `:` 的那一处。
 */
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

/** 所有判据都要出现的词元（一条判据 = 一组必须都在的词元）。 */
function requireAll(src, tokens) {
  return tokens.filter((t) => hits(src, t) === 0);
}

/**
 * 从 startMarker 切到**下一个** endMarker（段切分）。
 *
 * ⚠️ **为什么需要它**：判据要判「**某一支**有没有做某件事」⇒ ⇒ 裸搜整份
 *   文件会被**邻居顶缸**（同一件事在别处也写了一处 ⇒ ⇒ 那一支的洞被盖住）
 *   ⇒ ⇒ 必须**按语义切段**（那一族的教训，见 U+37FB 条那个 J5）。
 */
export function segmentBetween(src, startMarker, endMarker) {
  const at = indexOf(src, startMarker);
  if (at < 0) return '';
  const end = indexOf(src, endMarker);
  if (end < 0 || end <= at) return src.slice(at);
  return src.slice(at, end);
}

/**
 * 纯函数：各源文件的内容 ⇒ ⇒ 结论。
 * ⚠️ **零 I/O** ⇒ ⇒ 自检喂合成夹具 ⇒ ⇒ 自检不会恒绿。
 */
export function evaluate(sources) {
  const findings = [];
  const add = (rule, file, detail) => findings.push({ rule, file, detail });

  const telRun = sources.telRun || '';
  const telRunCode = stripComments(telRun);
  const telError = sources.telError || '';
  const telErrorCode = stripComments(telError);
  const telRuntime = sources.telRuntime || '';
  const telRuntimeCode = stripComments(telRuntime);
  const desktopClient = sources.desktopClient || '';
  const desktopClientTs = stripComments(desktopClient);
  const desktopPage = sources.desktopPage || '';
  const mobileClient = sources.mobileClient || '';
  const mobileClientCode = stripComments(mobileClient);
  const mobileScreen = sources.mobileScreen || '';
  const map = sources.map || '';
  // F1 —— 服务端回结构化 outcome（四处逐字）
  {
    const missing = requireAll(telRunCode, [
      '"status": "completed"',
      '"outputs": outputs',
      '"status": "paused"',
      '"requestedInput": requested_input_from(&request)',
    ]);
    if (missing.length > 0) {
      add('F1', 'telencephalon/src/flow/api/run.rs',
        'run 路由的回包缺结构化 outcome 的那几格：' + missing.join(' / ')
        + ' ⇒ ⇒ 「跑完了」与「暂停等人」在 HTTP 上分不开');
    }
    if (hits(telRuntimeCode, 'FlowRunOutcome::Paused') === 0) {
      add('F1', 'telencephalon/src/flow/runtime/mod.rs',
        'runtime 没有 `Paused` 这一支 ⇒ ⇒ 暂停仍被压成失败（HTTP 500）');
    }
  }

  // F2 —— 官方 interruptId 逐字到线上（不许现编）
  {
    // ⚠️ 段尾必须用**代码**锚点（`pub async fn run_flow`）—— 用注释当锚点
    //  ⇒ ⇒ 那段注释在**剥过注释**的文本里已经没了 ⇒ ⇒ 段尾落空 ⇒ ⇒
    // 整个文件被当成「那一段」⇒ ⇒ `session_id` 那枚 UUID 误伤（尺子自己
    // 抓错了 —— 真跑当场自曝）。
    const fnAt = indexOf(telRunCode, 'fn requested_input_from');
    const fnEnd = indexOf(telRunCode, 'pub async fn run_flow');
    const seg = fnAt >= 0 && fnEnd > fnAt ? telRunCode.slice(fnAt, fnEnd) : telRunCode;
    if (hits(seg, 'request.interrupt_id.clone()') === 0) {
      add('F2', 'telencephalon/src/flow/api/run.rs',
        '暂停那一格没有**逐字抄**引擎那枚 `interruptId` ⇒ ⇒ 线上那枚 id 对不回引擎 ⇒ ⇒ resume 配不上');
    }
    if (hits(seg, 'Uuid::new_v4') > 0) {
      add('F2', 'telencephalon/src/flow/api/run.rs',
        '暂停那一格**现编了一枚 UUID** ⇒ ⇒ 那枚 id 是假的（形状全对、语义全错那一族）');
    }
  }

  // F3 —— 两端读同一个形状（旧形状不许回来）
  {
    // ⚠️ **认三值结局**（2026-11-20）：resume 那一刀给「弃了」自己的结局
    //   （`status:"cancelled"`）⇒ ⇒ 桌面端那行从
    //   `status: 'completed' | 'paused'` 变成
    //   `status: 'completed' | 'paused' | 'cancelled'` ⇒ ⇒ **这是形状变了，
    //   不是缺陷** ⇒ ⇒ 判据要**认三值**（钉契约不钉名字），否则会误判红。
    const deskMissing = requireAll(desktopClientTs, [
      "'completed' | 'paused' | 'cancelled'",
      'requestedInput?: FlowRequestedInput',
    ]);
    if (deskMissing.length > 0) {
      add('F3', 'shadow-desktop/src/lib/telencephalonClient.ts',
        '桌面端不认识新形状：缺 ' + deskMissing.join(' / ') + ' ⇒ ⇒ 两端说的不是同一种话');
    }
    if (hits(desktopClientTs, 'outputs: Record<string, unknown>;') > 0) {
      add('F3', 'shadow-desktop/src/lib/telencephalonClient.ts',
        '桌面端还是旧形状（outputs 必有）⇒ ⇒ 暂停那次会读出 undefined');
    }
    const mobMissing = requireAll(mobileClientCode, [
      "status: (json['status'] as String?) ?? 'completed'",
      "json['requestedInput']",
      'FlowRequestedInput',
    ]);
    if (mobMissing.length > 0) {
      add('F3', 'shadow-mobile/lib/services/telencephalon/telencephalon_client.dart',
        '移动端不认识新形状：缺 ' + mobMissing.join(' / ') + ' ⇒ ⇒ 两端说的不是同一种话');
    }
    // ⚠️ 负控要判**语义**（「outputs 取的是整个 body」），**不是**某个字面形状：
    //   旧写法是 `outputs: json`（一行）⇒ ⇒ 但写成 `outputs: json as Map<…>`
    //   同样是把整个 body 当产出 ⇒ ⇒ 只认字面会被绕过（真变异 M3 当场逮到）。
    // ⇒ ⇒ 判**行**：凡 `outputs:` 那一行**不取** `json['outputs']` ⇒ ⇒ 就是旧形状。
    const mobileWholeBodyOutputs = mobileClientCode
      .split(NL)
      .some((line) => line.indexOf('outputs:') >= 0 && line.indexOf("json['outputs']") < 0);
    if (mobileWholeBodyOutputs) {
      add('F3', 'shadow-mobile/lib/services/telencephalon/telencephalon_client.dart',
        '移动端还是旧形状（整个 body 当 outputs）⇒ ⇒ 暂停那次会把整个回包当成产出');
    }
    // ⚠️ **两端都必须把「暂停」显示出来** —— 只改解析不改界面 ⇒ ⇒
    //   暂停被解析出来了，却仍然落进「失败」那一支显示 ⇒ ⇒ 等于没改。
    if (hits(desktopPage, "r.status === 'paused'") === 0) {
      add('F3', 'shadow-desktop/src/pages/FlowsPage.tsx',
        '桌面端界面**不认「暂停」这一支** ⇒ ⇒ 解析出来了也照样显示成产出/失败');
    }
    if (hits(mobileScreen, 'result.isPaused') === 0) {
      add('F3', 'shadow-mobile/lib/screens/flows_screen.dart',
        '移动端界面**不认「暂停」这一支** ⇒ ⇒ 解析出来了也照样显示成产出/失败');
    }
  }

  // F4 —— **唯一的那条路**（by-name 零命中 ＋ 必须打 /api/flows/{id}/run）
  {
    if (hits(desktopClientTs, 'by-name') > 0) {
      add('F4', 'shadow-desktop/src/lib/telencephalonClient.ts',
        '桌面端还在打 `/api/flows/by-name/.../invoke` ⇒ ⇒ **服务端没有那条路由** ⇒ ⇒ 404');
    }
    if (hits(telRunCode, 'by-name') > 0) {
      add('F4', 'telencephalon/src/flow/api/run.rs',
        '服务端又出现了 `by-name` ⇒ ⇒ 两端会**分叉**（一条 404 一条通）');
    }
    if (hits(map, '/api/flows/by-name/') > 0) {
      add('F4', 'scripts/client-endpoint-map.txt',
        '端点地图里还有 `by-name` 那一行 ⇒ ⇒ 「零 missing」那一格没闭合');
    }
    // ⚠️ **「唯一的那条路」也归 F4**（不归 F5）—— 一处改动只该撞一条判据
    // ⇒ ⇒ 自检的「恰好一条红」才成立（F5 只管**凭据**那一格）。
    // ⚠️ **段尾切在 `resumeFlow` 之前**（2026-11-20）—— 同 F5 那个坑：
    //   段切到 listDrafts ⇒ ⇒ 把 resumeFlow 那段也切进来 ⇒ ⇒ 邻居顶缸。
    const at = indexOf(desktopClientTs, 'async runFlow(');
    const resumeAt = indexOf(desktopClientTs, 'async resumeFlow(');
    const end = resumeAt > at ? resumeAt : indexOf(desktopClientTs, 'async listDrafts(');
    const seg = at >= 0 && end > at ? desktopClientTs.slice(at, end) : desktopClientTs;
    if (hits(seg, '/api/flows/') === 0 || hits(seg, '/run') === 0) {
      add('F4', 'shadow-desktop/src/lib/telencephalonClient.ts',
        'runFlow 没打 `/api/flows/{id}/run` ⇒ ⇒ 与服务端、与移动端不是同一条路');
    }
  }

  // F5 —— run 的调用点带 admin 凭据（门型 auto ⇒ POST ⇒ admin）
  {
    // ⚠️ **段尾要切在 `resumeFlow` 之前**（2026-11-20）：resumeFlow 落在
    //   runFlow 与 listDrafts 之间 ⇒ ⇒ 段切到 listDrafts ⇒ ⇒ **把
    //   resumeFlow 那段也切进来** ⇒ ⇒ 变异删掉 runFlow 的钥匙后，段里
    //   **还有** resumeFlow 的钥匙 ⇒ ⇒ 判据照样绿 ⇒ ⇒ **邻居顶缸**
    //   （那一族的教训：判据要按语义切段，不许整段切）。
    const at = indexOf(desktopClientTs, 'async runFlow(');
    const resumeAt = indexOf(desktopClientTs, 'async resumeFlow(');
    const end = resumeAt > at ? resumeAt : indexOf(desktopClientTs, 'async listDrafts(');
    const seg = at >= 0 && end > at ? desktopClientTs.slice(at, end) : desktopClientTs;
    if (hits(seg, 'adminHeaders()') === 0) {
      add('F5', 'shadow-desktop/src/lib/telencephalonClient.ts',
        'runFlow **没带 admin 钥匙** ⇒ ⇒ 门型 `auto`（POST ⇒ admin）⇒ ⇒ 403');
    }
  }

  // F6 —— 失败面走 ApiError（不许 Debug 纯文本当错误体）
  {
    if (hits(telErrorCode, 'ApiError::new(') === 0) {
      add('F6', 'telencephalon/src/flow/api/error.rs',
        'flow 面的失败映射没用 `ApiError` ⇒ ⇒ 那族 `{kind,message}` 是**另一族**形状 ⇒ ⇒ 客户端的 `parseApiError` 认不出来');
    }
    if (hits(telRunCode, 'format!("{:?}", e)') > 0) {
      add('F6', 'telencephalon/src/flow/api/run.rs',
        'run 路由还把 `format!("{:?}", e)` 当错误体发出去 ⇒ ⇒ 客户端只能显示 Rust Debug 串');
    }
    if (hits(telRunCode, '(StatusCode, String)') > 0) {
      add('F6', 'telencephalon/src/flow/api/run.rs',
        'run 路由的出错类型还是 `(StatusCode, String)`（纯文本）⇒ ⇒ 失败面不是 JSON');
    }
  }

  // ── F7–F9：暂停那把钥匙的「锁芯」（2026-11-20）────────────────────────
  //
  // U+37FD 把**钥匙**（官方 interruptId）交到了客户端手里 ⇒ ⇒ 但那把钥匙
  // 当时**没有锁**：runtime 的 Paused 分支把 checkpoint 丢在边界 ⇒ ⇒ 暂停的
  // run **不可续**（客户端把 id 带回来也没处可配）⇒ ⇒ 官方 `resume` 那一族
  // 在 flow 这条腿上只有形状、没有动作。
  //
  // ⚠️ **官方口径**（`google/adk-go` `workflow/state.go`）：
  //   `NodeState.ResumedInputs` ＝ *「accumulates response payloads …
  //   **keyed by its InterruptID**」*⇒ ⇒ **id 是配对的钥匙**；
  //   `ResumeEntry.interruptId` ＝ *「The interrupt being answered.」*。
  const telResume = sources.telResume || '';
  const telResumeCode = stripComments(telResume);
  const telApiMod = sources.telApiMod || '';
  const telRegistry = sources.telRegistry || '';

  // F7 —— **锁芯**：checkpoint 与 request **同车**出 runtime ＋ 暂停时**落盘**
  //
  // ⚠️ **判据形状的第一版有洞（真变异 M7 当场逮到）**：第一版判的是
  //   `Ok(RunOutcome::Interrupted { request, checkpoint, .. })` **这枚字面**
  //   ⇒ ⇒ 变异把模式改成 `{ request, .. }`（checkpoint 照样被丢）⇒ ⇒
  //   判据**照样绿** ⇒ ⇒ **尺子钉的是代码形状，而行为是「checkpoint 有没有
  //   同车」** ⇒ ⇒ 现在**两处各判一次**：① 枚举那一支**带 checkpoint 字段**
  //   ② runtime **真的把它传下去**（`Paused { request, checkpoint }`）——
  //   漏掉任一处都红 ⇒ ⇒ 变异钻的哪个空子都堵上。
  {
    // ① 枚举那一支带 checkpoint 字段（模式怎么写都算，但要**有那个字段**）
    const enumAt = indexOf(telRuntimeCode, 'pub enum FlowRunOutcome');
    const pausedArm = enumAt >= 0
      ? (() => {
        const rest = telRuntimeCode.slice(enumAt);
        const at = rest.indexOf('Paused');
        return at >= 0 ? rest.slice(at, at + 220) : '';
      })()
      : '';
    if (hits(pausedArm, 'checkpoint') === 0) {
      add('F7', 'telencephalon/src/flow/runtime/mod.rs',
        '`FlowRunOutcome::Paused` 那一支没有 checkpoint 字段 ⇒ ⇒ 暂停的 run **不可续**（那枚 id 是一把没有锁的钥匙）');
    }
    // ② runtime 真的把它**传下去**（不是只声明字段）
    // ⚠️⚠️ **按函数切段，不许裸搜**（这一刀真撞出来的）：`resume()` 那一支
    //   **也**写 `Paused { request, checkpoint }` ⇒ ⇒ 裸搜整份文件会被
    //   **邻居顶缸**（把 `run()` 那一支的洞盖住）⇒ ⇒ 只量 `run()` 那一段。
    const runAt = indexOf(telRuntimeCode, 'pub async fn run(');
    const resumeAt = indexOf(telRuntimeCode, 'pub async fn resume(');
    const runSeg = runAt >= 0
      ? telRuntimeCode.slice(runAt, resumeAt > runAt ? resumeAt : runAt + 2000)
      : '';
    if (hits(runSeg, 'Paused { request, checkpoint }') === 0
      && hits(runSeg, 'Paused { request, checkpoint, }') === 0) {
      add('F7', 'telencephalon/src/flow/runtime/mod.rs',
        'runtime 的 `run()` 没有把引擎给的 checkpoint **传下去**（`Paused { request, checkpoint }`）⇒ ⇒ checkpoint 在边界被丢掉');
    }
    if (hits(telRunCode, 'save_paused_run') === 0 || hits(telRunCode, 'PausedRun {') === 0) {
      add('F7', 'telencephalon/src/flow/api/run.rs',
        'run 路由暂停时没有把 checkpoint 落盘 ⇒ ⇒ 客户端把 id 带回来也**没有东西可配**');
    }
    if (hits(telRegistry, 'pub struct PausedRun') === 0
      || hits(telRegistry, 'pub fn interrupt_id(&self)') === 0) {
      add('F7', 'telencephalon/src/flow/registry/mod.rs',
        '盘上没有「暂停的 run」那个形状（PausedRun ＋ 以 interrupt id 为键）⇒ ⇒ 锁芯没有落点');
    }
  }

  // F8 —— **resume 面**：官方 ResumeEntry 家族 ＋ 引擎按 id 配对 ＋ 键消费一次
  {
    if (hits(telApiMod, '/api/flows/{id}/resume') === 0) {
      add('F8', 'telencephalon/src/flow/api/mod.rs',
        'flow 面没有 resume 路由 ⇒ ⇒ 客户端**看得到钥匙、送不回回答**（R2❺ 那一格）');
    }
    const missingEntry = requireAll(telResumeCode, [
      'interrupt_id: String,',
      'pub status: String,',
      'pub payload: Option<Value>,',
    ]);
    if (missingEntry.length > 0) {
      add('F8', 'telencephalon/src/flow/api/resume.rs',
        '官方 `ResumeEntry` 的字段没对齐：缺 ' + missingEntry.join(' / ') + ' ⇒ ⇒ 与 AG-UI 那条腿不是同一套词汇');
    }
    if (hits(telResumeCode, 'runtime::resume(') === 0
      || hits(telResumeCode, '&acted.interrupt_id') === 0) {
      add('F8', 'telencephalon/src/flow/api/resume.rs',
        'resume 没有走引擎的**按 id 配对**入口（`resume_answering`）⇒ ⇒ 配不上也照跑 ⇒ ⇒ 「跑得像成功、其实答的不是那一次」');
    }
    // ⚠️ **键消费一次**：completed 与 paused-again 两支都要移除旧键
    //   （「答过的那枚还能再答」会让两次回答都「跑成了」）。
    // ⚠️⚠️ **按「两支结局」各数一次，不许数总次数**（真变异 M8 当场逮到）：
    //   第一版判「`delete_paused_run(&acted.interrupt_id)` 出现 ≥ 2 次」
    //   ⇒ ⇒ 变异删掉 completed 那支之后，**cancelled 分支 ＋ paused-again
    //   分支还剩 2 处** ⇒ ⇒ 判据照样绿 ⇒ ⇒ **尺子数的是总量，而行为是
    //   「每支都要消费」** ⇒ ⇒ 现在**按支切段**数（completed 那一支 ＋
    //   paused-again 那一支，各要 1 次）。
    const completedArm = segmentBetween(telResumeCode, 'FlowRunOutcome::Completed', 'FlowRunOutcome::Paused');
    const pausedArm2 = segmentBetween(telResumeCode, 'FlowRunOutcome::Paused {', '}))');
    if (hits(completedArm, 'delete_paused_run(&acted.interrupt_id)') === 0) {
      add('F8', 'telencephalon/src/flow/api/resume.rs',
        'completed 那一支没有消费旧键 ⇒ ⇒ 同一枚 id 答完了还能再答一次（两次都「跑成了」）');
    }
    if (hits(pausedArm2, 'delete_paused_run(&acted.interrupt_id)') === 0) {
      add('F8', 'telencephalon/src/flow/api/resume.rs',
        '「再停一次」那一支没有消费旧键 ⇒ ⇒ 旧的那枚还能再答（而新的一枚又落盘了）');
    }
  }

  // F9 —— **弃与未知**：cancelled 如实报 ＋ 未知 id 404 点名（不许含糊）
  {
    if (hits(telResumeCode, '"status": "cancelled"') === 0) {
      add('F9', 'telencephalon/src/flow/api/resume.rs',
        'cancelled 那一支没有自己的结局形状 ⇒ ⇒ 「弃了」会长得像别的什么');
    }
    if (hits(telResumeCode, 'no paused run is waiting for interrupt') === 0) {
      add('F9', 'telencephalon/src/flow/api/resume.rs',
        '未知 interrupt id 没有被 404 **点名** ⇒ ⇒ 客户端分不出「id 错了」与「别处坏了」');
    }
  }

  // F10 —— **两端真的会回答**（2026-11-20）
  //
  // ⚠️ **为什么这道判据是这一刀的承重墙**：服务端那一格（U+3814 条）把
  //   「钥匙」与「锁」都装了 ⇒ ⇒ 但**两端客户端没有「回答」这个动作**
  //   ⇒ ⇒ 那一轮**永远配不回来** ⇒ ⇒ 「暂停长得像能续跑，其实配不回对」
  //   **在客户端那一格原样复发** ⇒ ⇒ 这一刀量的是**端到端那一段**：
  //   「暂停那枚 id 有没有从客户端**走回**服务端」。
  //
  // ⚠️ **判「行为」不判「词元」**：客户端若只是把 id 存起来而**没有发的
  //   动作** ⇒ ⇒ 那枚 id 依然到不了服务端 ⇒ ⇒ 所以要判**调用点**
  //   （`resumeFlow` 被真的调用），不是判「有个变量叫 interruptId」。
  {
    // ❶ 桌面端：**有** `resumeFlow` ＋ 它打的是**那条 resume 路由** ＋
    //    **带 admin 钥匙**（门型 `auto` ⇒ POST ⇒ admin ⇒ 漏了就是 403）。
    const deskResumeMissing = requireAll(desktopClientTs, [
      'async resumeFlow(',
      '/resume',
      'interruptId',
      'status',
      'adminHeaders()',
    ]);
    if (deskResumeMissing.length > 0) {
      add('F10', 'shadow-desktop/src/lib/telencephalonClient.ts',
        '桌面端没有「回答」这个动作：缺 ' + deskResumeMissing.join(' / ')
        + ' ⇒ ⇒ 暂停那枚 id **送不回服务端** ⇒ ⇒ 那一轮永远配不回来');
    }
    // ❷ 桌面端界面：**真的调它**（判调用点，不判词元）。
    if (hits(desktopPage, 'resumeFlow(') === 0) {
      add('F10', 'shadow-desktop/src/pages/FlowsPage.tsx',
        '桌面端界面**没有调用** `resumeFlow` ⇒ ⇒ 暂停时只显示「在等什么」，却没有「回答」这个动作');
    }
    // ❸ 移动端：同款三件事（客户端方法 ＋ 界面调用 ＋ 官方键名）。
    const mobResumeMissing = requireAll(mobileClientCode, [
      'Future<FlowRunResult> resumeFlow(',
      '/resume',
      "'interruptId'",
      "'status'",
    ]);
    if (mobResumeMissing.length > 0) {
      add('F10', 'shadow-mobile/lib/services/telencephalon/telencephalon_client.dart',
        '移动端没有「回答」这个动作：缺 ' + mobResumeMissing.join(' / ')
        + ' ⇒ ⇒ 暂停那枚 id **送不回服务端** ⇒ ⇒ 那一轮永远配不回来');
    }
    // ⚠️ **界面那一层判「有调用」**（可能是直接调 `resumeFlow`，也可能是
    //   经一个助手续跑）⇒ ⇒ 两个名字都认 ⇒ ⇒ 但**「一个都不出现」就是
    //   「没有回答这个动作」**。
    if (hits(mobileScreen, 'resumeFlow(') === 0 && hits(mobileScreen, '_respondToPause(') === 0) {
      add('F10', 'shadow-mobile/lib/screens/flows_screen.dart',
        '移动端界面**没有调用** resumeFlow ⇒ ⇒ 暂停时只显示「在等什么」，却没有「回答」这个动作');
    }
    // ❹ **官方键名不许换**（`interruptId` 是官方那一族 ⇒ ⇒ 换成 snake_case
    //   就与 AG-UI 那条腿不是同一套词汇了）。
    if (hits(desktopClientTs, 'interruptId') === 0) {
      add('F10', 'shadow-desktop/src/lib/telencephalonClient.ts',
        '桌面端没有用官方的 `interruptId` 这个键名 ⇒ ⇒ 与 AG-UI 那条腿不是同一套词汇');
    }
  }

  return findings;
}

/**
 * 跨仓判据源 —— **每个文件一个 key**。
 */
const SOURCE_FILES = {
  telRun: { repo: 'telencephalon', files: ['src/flow/api/run.rs'] },
  telError: { repo: 'telencephalon', files: ['src/flow/api/error.rs'] },
  telRuntime: { repo: 'telencephalon', files: ['src/flow/runtime/mod.rs'] },
  telResume: { repo: 'telencephalon', files: ['src/flow/api/resume.rs'] },
  telApiMod: { repo: 'telencephalon', files: ['src/flow/api/mod.rs'] },
  telRegistry: { repo: 'telencephalon', files: ['src/flow/registry/mod.rs'] },
  desktopClient: { repo: null, files: ['shadow-desktop/src/lib/telencephalonClient.ts'] },
  desktopPage: { repo: null, files: ['shadow-desktop/src/pages/FlowsPage.tsx'] },
  mobileClient: { repo: null, files: ['shadow-mobile/lib/services/telencephalon/telencephalon_client.dart'] },
  mobileScreen: { repo: null, files: ['shadow-mobile/lib/screens/flows_screen.dart'] },
  map: { repo: null, files: ['scripts/client-endpoint-map.txt'] },
};

function readSources() {
  const sources = {};
  const missing = [];
  for (const [key, spec] of Object.entries(SOURCE_FILES)) {
    const base = spec.repo === null
      ? REPO_ROOT
      : (sibling(REPO_ROOT, spec.repo) || join(REPO_ROOT, spec.repo));
    for (const rel of spec.files) {
      const path = join(base, rel);
      if (!existsSync(path)) {
        missing.push((spec.repo === null ? '' : spec.repo + '/') + rel);
        continue;
      }
      sources[key] = readFileSync(path, 'utf8');
    }
  }
  return { sources, missing };
}

/** 夹具 —— 与真文件**同形状**（变异要打在夹具真正有的那几行上）。 */
function goodFixtures() {
  return {
    telRun: [
      'use crate::api::error::ApiError;',
      'use crate::flow::runtime::{self, FlowRunOutcome, Observer};',
      'fn requested_input_from(request: &synapse::adk::workflow::event::RequestInput) -> RequestedInput {',
      '    RequestedInput {',
      '        id: request.interrupt_id.clone(),',
      '        reason: "human_input".to_string(),',
      '    }',
      '}',
      '/// **run 的回包**',
      'pub async fn run_flow(',
      ') -> Result<Json<Value>, (StatusCode, Json<Value>)> {',
      '    Ok(Json(match outcome {',
      '        FlowRunOutcome::Completed { outputs } => json!({',
      '            "status": "completed",',
      '            "outputs": outputs,',
      '        }),',
      '        FlowRunOutcome::Paused { request, checkpoint } => {',
      '            let paused = crate::flow::registry::PausedRun {',
      '                flow_id: fid.clone(),',
      '                session_id,',
      '                checkpoint: checkpoint.clone(),',
      '            };',
      '            state.blob.save_paused_run(&paused).await?;',
      '            json!({',
      '                "status": "paused",',
      '                "requestedInput": requested_input_from(&request),',
      '            })',
      '        }',
      '    }))',
      '}',
    ].join(NL),
    telError: [
      'use crate::api::error::ApiError;',
      'pub fn error_to_response(e: FlowError) -> (StatusCode, Json<Value>) {',
      '    let (status, code, kind, message, extra) = match e {',
      '        FlowError::Execution { node_id, message } => (',
      '            StatusCode::INTERNAL_SERVER_ERROR,',
      '            5000,',
      '            "execution",',
      '            message,',
      '            json!({ "node_id": node_id }),',
      '        ),',
      '    };',
      '    (status, Json(json!({ "error": ApiError::new(code, message).with_details(details(kind, extra)) })))',
      '}',
    ].join(NL),
    telRuntime: [
      'pub enum FlowRunOutcome {',
      '    Completed { outputs: Value },',
      '    Paused { request: RequestInput, checkpoint: synapse::adk::workflow::Checkpoint },',
      '}',
      'pub async fn run(compiled: &CompiledFlow, inputs: Value) -> Result<FlowRunOutcome, FlowError> {',
      '    match compiled.workflow.run_with_sink(inputs, sink).await {',
      '        Ok(RunOutcome::Interrupted { request, checkpoint, .. }) => {',
      '            Ok(FlowRunOutcome::Paused { request, checkpoint })',
      '        }',
      '    }',
      '}',
    ].join(NL),
    telResume: [
      'use crate::flow::registry::PausedRun;',
      '#[derive(Debug, Deserialize)]',
      '#[serde(rename_all = "camelCase")]',
      'pub struct ResumeEntry {',
      '    pub interrupt_id: String,',
      '    pub status: String,',
      '    pub payload: Option<Value>,',
      '    pub metadata: Option<Value>,',
      '}',
      'pub async fn resume_flow(',
      ') -> Result<Json<Value>, (StatusCode, Json<Value>)> {',
      '    let paused = state.blob.load_paused_run(&acted.interrupt_id).await',
      '        .ok_or_else(|| ApiError::not_found(format!(',
      '            "no paused run is waiting for interrupt {}",',
      '            acted.interrupt_id)))?',
      '    if acted.status == "cancelled" {',
      '        state.blob.delete_paused_run(&acted.interrupt_id).await?;',
      '        return Ok(Json(json!({ "status": "cancelled", "requestedInput": { "id": acted.interrupt_id } })));',
      '    }',
      '    let run_result = runtime::resume(',
      '        &compiled,',
      '        paused.checkpoint.clone(),',
      '        &acted.interrupt_id,',
      '        acted.payload.clone().unwrap_or(Value::Null),',
      '    ).await;',
      '    Ok(Json(match outcome {',
      '        FlowRunOutcome::Completed { outputs } => {',
      '            state.blob.delete_paused_run(&acted.interrupt_id).await?;',
      '            json!({ "status": "completed", "outputs": outputs })',
      '        }',
      '        FlowRunOutcome::Paused { request, checkpoint } => {',
      '            state.blob.delete_paused_run(&acted.interrupt_id).await?;',
      '            state.blob.save_paused_run(&next).await?;',
      '            json!({ "status": "paused" })',
      '        }',
      '    }))',
      '}',
    ].join(NL),
    telApiMod: [
      '.route("/api/flows/{id}/run", post(run::run_flow))',
      '.route("/api/flows/{id}/resume", post(resume::resume_flow))',
      '.route("/api/flows/{id}/validate", post(validate::validate_flow))',
    ].join(NL),
    telRegistry: [
      'pub struct PausedRun {',
      '    pub flow_id: FlowId,',
      '    pub session_id: Uuid,',
      '    pub checkpoint: synapse::adk::workflow::Checkpoint,',
      '}',
      'impl PausedRun {',
      '    pub fn interrupt_id(&self) -> &str {',
      '        &self.checkpoint.pending_input.interrupt_id',
      '    }',
      '}',
      'async fn save_paused_run(&self, paused: &PausedRun) -> Result<(), FlowPersistenceError>;',
      'async fn load_paused_run(&self, interrupt_id: &str) -> Result<Option<PausedRun>, FlowPersistenceError>;',
      'async fn delete_paused_run(&self, interrupt_id: &str) -> Result<(), FlowPersistenceError>;',
    ].join(NL),
    desktopClient: [
      'export interface FlowRequestedInput {',
      '  id: string;',
      '  reason: string;',
      '  message?: string;',
      '}',
      'export interface FlowRunResult {',
      "  status: 'completed' | 'paused' | 'cancelled';",
      '  outputs: Record<string, unknown> | null;',
      '  requestedInput?: FlowRequestedInput;',
      '}',
      '  async runFlow(',
      '    flowId: string,',
      '    inputs: Record<string, unknown>,',
      '  ): Promise<FlowRunResult> {',
      '    return this.request<FlowRunResult>(',
      '      `/api/flows/${encodeURIComponent(flowId)}/run`,',
      '      {',
      "        method: 'POST',",
      '        headers: await adminHeaders(),',
      '        body: JSON.stringify(body),',
      '      },',
      '    );',
      '  }',
      '  async resumeFlow(',
      '    flowId: string,',
      '    interruptId: string,',
      "    status: 'resolved' | 'cancelled',",
      '    payload?: unknown,',
      '  ): Promise<FlowRunResult> {',
      '    return this.request<FlowRunResult>(',
      '      `/api/flows/${encodeURIComponent(flowId)}/resume`,',
      '      {',
      "        method: 'POST',",
      '        headers: await adminHeaders(),',
      '        body: JSON.stringify({',
      '          resume: [{ interruptId, status }],',
      '        }),',
      '      },',
      '    );',
      '  }',
      '  async listDrafts(): Promise<FlowDefinition[]> {',
      '    return [];',
      '  }',
    ].join(NL),
    desktopPage: [
      'const r = await telencephalonClient.runFlow(f.id, { example: "input" });',
      "      if (r.status === 'paused') {",
      '        const ask = r.requestedInput?.message ?? "";',
      '      }',
      '      const answered = await telencephalonClient.resumeFlow(f.id, id, "resolved", answer);',
    ].join(NL),
    mobileClient: [
      'class FlowRunResult {',
      "  final String status;",
      '  final Map<String, dynamic>? outputs;',
      '  final FlowRequestedInput? requestedInput;',
      '  factory FlowRunResult.fromJson(Map<String, dynamic> json) {',
      "    final raw = json['requestedInput'];",
      '    return FlowRunResult(',
      "      status: (json['status'] as String?) ?? 'completed',",
      "      outputs: json['outputs'] as Map<String, dynamic>?,",
      '      requestedInput: raw is Map',
      '          ? FlowRequestedInput.fromJson(Map<String, dynamic>.from(raw))',
      '          : null,',
      '    );',
      '  }',
      '}',
      '  Future<FlowRunResult> resumeFlow(',
      '    String flowIdOrName,',
      '    String interruptId,',
      '    String status, {',
      '    Object? payload,',
      '  }) async {',
      '    final entry = <String, dynamic>{',
      "      'interruptId': interruptId,",
      "      'status': status,",
      '    };',
      '    final json = await _adminPost(',
      "      '/api/flows/\${Uri.encodeComponent(resolvedId)}/resume',",
      "      <String, dynamic>{'resume': [entry]},",
      '    );',
      '    return FlowRunResult.fromJson(json);',
      '  }',
    ].join(NL),
    mobileScreen: [
      'final result = await ref.read(flowsProvider.notifier).runFlow(flow.name, inputs);',
      '                      title: Text(',
      '                        result.isPaused',
      "                            ? l10n.flowRunPaused",
      '                            : l10n.flowRunCompleted,',
      '                      ),',
      '                      await _respondToPause(context, ref, flow.name, interruptId, "resolved", answer);',
    ].join(NL),
    map: [
      'shadow-desktop/src/lib/telencephalonClient.ts POST /api/flows/{param}/run aligned telencephalon POST /api/flows/{id}/run',
      'shadow-mobile/lib/services/telencephalon/telencephalon_client.dart POST /api/flows/{param}/run aligned telencephalon POST /api/flows/{id}/run',
    ].join(NL),
  };
}

/** 自检：干净夹具 ＋ 每条判据一种坏法（各**恰好**命中自己那条）。 */
function selfTest() {
  const good = goodFixtures();
  const mutations = [
    {
      name: 'M-F1 服务端回包缺结构化 outcome 的那几格',
      key: 'telRun',
      text: good.telRun.replace('                "status": "paused",', '                "status_paused": true,'),
      rule: 'F1',
    },
    {
      name: 'M-F2 暂停那一格现编 UUID',
      key: 'telRun',
      text: good.telRun.replace(
        'id: request.interrupt_id.clone(),',
        'id: uuid::Uuid::new_v4().to_string(),',
      ),
      rule: 'F2',
    },
    {
      name: 'M-F3 桌面端退回旧形状（两值结局 ＋ outputs 必有）',
      key: 'desktopClient',
      text: good.desktopClient
        .replace("  status: 'completed' | 'paused' | 'cancelled';", '  outputs: Record<string, unknown>;')
        .replace('  outputs: Record<string, unknown> | null;', ''),
      rule: 'F3',
    },
    {
      name: 'M-F4 桌面端又打 by-name',
      key: 'desktopClient',
      text: good.desktopClient.replace(
        '`/api/flows/${encodeURIComponent(flowId)}/run`,',
        '`/api/flows/by-name/${encodeURIComponent(flowId)}/invoke`,',
      ),
      rule: 'F4',
    },
    {
      name: 'M-F5 runFlow 漏了 admin 钥匙',
      key: 'desktopClient',
      // ⚠️ 只删**第一处**（`runFlow` 那段）—— 夹具里现在有两处
      // `adminHeaders()`（runFlow ＋ resumeFlow）⇒ ⇒ 删第一处才是
      // 「runFlow 漏了钥匙」这一件事（删两处会**连坐** F10）。
      text: good.desktopClient.replace('        headers: await adminHeaders(),', ''),
      rule: 'F5',
    },
    {
      name: 'M-F6 失败面退回 Debug 纯文本',
      key: 'telRun',
      text: good.telRun.replace(
        ') -> Result<Json<Value>, (StatusCode, Json<Value>)> {',
        ') -> Result<Json<Value>, (StatusCode, String)> {',
      ).replace('    Ok(Json(match outcome {', '    let _ = format!("{:?}", outcome);\n    Ok(Json(match outcome {'),
      rule: 'F6',
    },
    {
      name: 'M-F7 runtime 的 Paused 又把 checkpoint 丢在边界',
      key: 'telRuntime',
      text: good.telRuntime
        .replace('Paused { request: RequestInput, checkpoint: synapse::adk::workflow::Checkpoint },', 'Paused { request: RequestInput },')
        .replace('Ok(FlowRunOutcome::Paused { request, checkpoint })', 'Ok(FlowRunOutcome::Paused { request })'),
      rule: 'F7',
    },
    {
      name: 'M-F8 flow 面的 resume 路由被删',
      key: 'telApiMod',
      text: good.telApiMod.replace(
        '.route("/api/flows/{id}/resume", post(resume::resume_flow))',
        '',
      ),
      rule: 'F8',
    },
    {
      name: 'M-F9 未知 interrupt id 不再点名（含糊 404）',
      key: 'telResume',
      text: good.telResume.replace(
        'no paused run is waiting for interrupt',
        'paused run not found',
      ),
      rule: 'F9',
    },
    {
      name: 'M-F10 桌面端界面不调 resumeFlow（看得见钥匙、答不回去）',
      key: 'desktopPage',
      text: good.desktopPage.replace(
        '      const answered = await telencephalonClient.resumeFlow(f.id, id, "resolved", answer);',
        '      // 界面只显示，不回答',
      ),
      rule: 'F10',
    },
    {
      name: 'M-F10 移动端把官方键名换成 snake_case（与 AG-UI 那条腿不是同一套词汇）',
      key: 'mobileClient',
      text: good.mobileClient.replace("      'interruptId': interruptId,", "      'interrupt_id': interruptId,"),
      rule: 'F10',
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
    const sources = { ...good, [m.key]: m.text };
    const findings = evaluate(sources);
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
    console.error('❌ flow 线形状闸红：' + findings.length + ' 条');
    for (const f of findings) {
      console.error('  [' + f.rule + '] ' + f.file);
      console.error('      ' + f.detail);
    }
    process.exit(1);
  }
  console.log('✅ flow 线形状闸绿：' + RULE_COUNT + '/' + RULE_COUNT + ' 条判据');
}

main();
