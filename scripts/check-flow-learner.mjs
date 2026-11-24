#!/usr/bin/env node
/**
 * flow learner（思维定式蒸馏）闸 —— 「学习管线要有工人」的门面
 * ============================================================================
 *
 * ## 它钉什么
 *
 * 父仓 U+37DB 条（ADK 2.0 分期）的 **P2**＝learner 迁移到新事件形状，
 * 而 P2 落地的前置是：**这条管线在生产里得有人跑**。
 *
 * ⚠️ **这一族的病史**（同一族三案，全都是「形状写好了、没人调」）：
 *   ① 提醒调度器（2026-11-09 真机取证：生产零调用点 ⇒ 提醒永不响）
 *   ② 巩固器（2026-11-17 修：只在测试夹具里起 ⇒ 记忆页永远空）
 *   ③ **flow learner**（本刀：`LearnerDaemon::spawn()` 写了却零调用点
 *      ⇒ 「会话 → 轨迹 → 思维定式」那条管线**没有工人**）
 * ⇒ ⇒ 每一格各自都绿（daemon 编译过、tick 有单测、publish 有错误面），
 *   整条不动 ⇒ **失败长得像成功**这一族最贵的那一支。
 *
 * ## 五条
 *
 *   L1 **工人真的在跑**：boot 里 `LearnerDaemon` 的 spawn 接线**在场**
 *      （剥注释后判——写在注释里不算）＋ **默认开**（`BuildOptions` 的
 *      `flow_learner` 缺省 true）＋ 宿主明确关掉时**大声说**（warn）。
 *   L2 **tenant 与记忆面同源**：spawn 时 `tenant_id` 必须取自
 *      `hippo_auth().tenant`（凭据／本机账号的 persona）—— **不许**硬编码
 *      `"default"`（那是 U+380F「读 default 写 persona」的**镜像**：记忆写进
 *      persona、思维定式发进 default ⇒ 前额叶按 persona 拉时一条也拉不到）。
 *      双保险：端脑 `learner/mod.rs` 里 `publish` 的 body 用 `self.tenant_id`
 *      （端脑单测钉着），boot 侧钉「构造时真的从 auth 取」。
 *   L3 **LLM 自调用走自调用地址**：daemon 的 LLM 地址来自
 *      `self_call_base_url()`（回环自调用），凭据带 admin token ——
 *      不许打到外网、不许裸奔。
 *   L4 **零命中零外呼**：`tick` 先聚合轨迹（`fetch_grouped_recent`），
 *      组不够数就**没有后续动作**——空转的成本结构必须成立（否则默认开
 *      就是在给每台设备加定时器轰炸）。
 *   L5 **消费侧**（2026-11-21）：产出有没有读者——前额叶 A2A 面
 *      （生产那条活路）必须真的去问海马体（lookup ＋ record_usage ＋
 *      mentalModelId 三件）；tenant 走 `tenant_from_env()` 旋钮
 *      （`PREFRONTAL_TENANT_ID`，**判「真的读 env」不判「函数名在场」**）；
 *      `PREFRONTAL_MENTAL_MODELS=off` 显式关那一档要在。
 *
 * ## 用法
 *
 *   node scripts/check-flow-learner.mjs              # 判
 *   node scripts/check-flow-learner.mjs --self-test  # 判据自检（N/N）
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
export const RULE_COUNT = 5;

/** 出现次数（纯字符串计数 ⇒ ⇒ 不引正则 ⇒ ⇒ 不用怕反斜杠被吃）。 */
function hits(src, needle) {
  if (!needle || !src) return 0;
  return src.split(needle).length - 1;
}

/**
 * 去掉注释（行注释 ＋ 块注释）⇒ ⇒ 判「代码」的规则都吃剥过的。
 *
 * ⚠️ 行注释的起点不能是 URL 协议头里的 `//` ⇒ ⇒ 找 `//` 时跳过前一个字符
 *   是 `:` 的那一处（`check-lobe-dispatch.mjs` 自检逮出来的同族坑）。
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

/**
 * 纯函数：各源文件的内容 ⇒ ⇒ 结论。
 * ⚠️ **零 I/O** ⇒ ⇒ 自检喂合成夹具 ⇒ ⇒ 自检不会恒绿。
 */
export function evaluate(sources) {
  const findings = [];
  const add = (rule, file, detail) => findings.push({ rule, file, detail });

  const boot = stripComments(sources.boot || '');
  const learner = stripComments(sources.learner || '');
  const learnerRaw = sources.learner || '';
  const aggregate = stripComments(sources.aggregate || '');

  // L1 —— 工人真的在跑（spawn 接线在场 ＋ 默认开 ＋ 关掉大声说）
  {
    const spawnMissing = [];
    for (const t of ['LearnerDaemon {', 'daemon.spawn()', 'flow learner DISABLED']) {
      if (hits(boot, t) === 0) spawnMissing.push(t);
    }
    if (spawnMissing.length > 0) {
      add('L1', 'telencephalon/src/boot.rs',
        'learner 的 spawn 接线不在场：缺 ' + spawnMissing.join(' / ')
        + ' ⇒ ⇒ 学习管线没有工人（同一族第三案：提醒调度器／巩固器／learner）');
    }
    // ⚠️ **默认开**是这一格的语义：`Default` 里 `flow_learner: true` 缺席 ⇒
    //   宿主没说话时工人也不起 ⇒ 「默认开」是假的。
    if (!/flow_learner:\s*true/.test(boot)) {
      add('L1', 'telencephalon/src/boot.rs',
        '`flow_learner` 的默认值不是 true ⇒ ⇒ 宿主没说话时工人也不起 ⇒ 「默认开」是假的');
    }
  }

  // L2 —— tenant 与记忆面同源（不许硬编码 default）
  {
    // ❶ boot 构造路径：tenant 从 hippo_auth 取。
    if (hits(boot, 'hippo_auth()') === 0
      || hits(boot, 'tenant_id:') === 0) {
      add('L2', 'telencephalon/src/boot.rs',
        'boot spawn 时 tenant 没有从 `hippo_auth()` 取 ⇒ ⇒ 与记忆面的 persona 分叉'
        + '（U+380F 的镜像：记忆写 persona、思维定式发 default ⇒ 前额叶按 persona 拉不到）');
    }
    // ❷ publish 侧：body 用字段，不用字面量。
    // ⚠️ **只判代码**（剥过注释）—— learner/mod.rs 的文档注释里逐字写着
    //   `"default"`（史证）⇒ 不剥注释，尺子被自己的史证顶缸。
    const pubSeg = segBetween(learner, 'fn mental_model_body', 'pub async fn publish_mental_model');
    if (hits(pubSeg, '"tenantId": self.tenant_id') === 0) {
      add('L2', 'telencephalon/src/flow/learner/mod.rs',
        'publish 的 body 不用 `self.tenant_id` ⇒ ⇒ tenant 硬编码回来了（前额叶按 persona 拉不到）');
    }
    // ❸ 字段本身在（摘掉字段＝编译红，这里钉字段在结构体声明里）。
    if (hits(learnerRaw, 'pub tenant_id: String') === 0) {
      add('L2', 'telencephalon/src/flow/learner/mod.rs',
        'LearnerDaemon 没有 `tenant_id` 字段 ⇒ ⇒ tenant 同源那一格没有落点');
    }
  }

  // L3 —— LLM 自调用走自调用地址 ＋ 带凭据
  {
    // ⚠️ **整块判**（从 `if options.flow_learner` 到想法扫描器）：`self_url`
    //   变量在 spawn 段**之前**构造 ⇒ 只切 `LearnerDaemon {` 会把地址那几行
    //   切掉（真跑当场红过一次）。真文件里 `.self_call_base_url()` 是**方法
    //   链尾**（换行 ＋ 缩进）⇒ 判不带空白的词元。
    const seg = segBetween(boot, 'if options.flow_learner', '// ── 想法扫描器');
    if (hits(seg, '.self_call_base_url()') === 0) {
      add('L3', 'telencephalon/src/boot.rs',
        'learner 的 LLM 地址不是 `self_call_base_url()` ⇒ ⇒ 可能打到外网或写死的端口');
    }
    if (hits(seg, 'admin_token') === 0) {
      add('L3', 'telencephalon/src/boot.rs',
        'learner 的 LLM 调用没带 admin 凭据 ⇒ ⇒ 自调用那扇门（admin 门）会 403');
    }
  }

  // L4 —— 零命中零外呼（先聚合、组不够数就提前没有动作）
  {
    // ⚠️ **只判代码**（剥过注释）：`tick` 的注释里写着「没有轨迹时零外部写」。
    // ⚠️ **聚合的 retain 住在 aggregate.rs**（不是 mod.rs）⇒ 按**文件**各判各的
    //   （真跑当场红过一次：在 mod.rs 里找 retain 永远找不到）。
    const tickSeg = segBetween(learner, 'pub async fn tick', 'pub fn spawn');
    if (hits(tickSeg, 'fetch_grouped_recent') === 0) {
      add('L4', 'telencephalon/src/flow/learner/mod.rs',
        'tick 不是先聚合轨迹 ⇒ ⇒ 「零命中零外呼」的成本结构不成立（默认开就站不住）');
    }
    const aggSeg = segBetween(aggregate, 'pub async fn fetch_grouped_recent', 'groups.retain');
    if (!aggSeg || hits(aggregate, 'groups.retain') === 0) {
      add('L4', 'telencephalon/src/flow/learner/aggregate.rs',
        '聚合没有按组数量过滤（groups.retain）⇒ ⇒ 不够数的组也会打 LLM ⇒ 定时器轰炸');
    } else if (!/min_count/.test(aggSeg)) {
      add('L4', 'telencephalon/src/flow/learner/aggregate.rs',
        'retain 的门槛不是 `min_count`（调用方传的组数下限）⇒ ⇒ 过滤形同虚设');
    }
  }

  // L5 —— **消费侧**：产出有没有读者（「写了没人读」那一族）
  //
  // ⚠️ **为什么必须钉**：learner 蒸馏出的思维定式发进海马体 ⇒ 前额叶的
  //   A2A 面（生产那条活路）要**真的去问**——
  //   ❶ serve 形态的 `a2a_handler` 里必须有 `lookup_mental_model` 那一格
  //     （命中 ⇒ 记 mentalModelId ＋ 回报成败；没命中/没配 ⇒ 照旧直跑）；
  //   ❷ 读者的 tenant **不许**硬编码 `"default"`（U+380F 的镜像在前额叶
  //     这半边——同族缺陷第二处）⇒ tenant 必须走 `tenant_from_env()` 旋钮；
  //   ❸ `PREFRONTAL_MENTAL_MODELS=off` 那一档要在（宿主显式关 ⇒ None）。
  {
    const a2a = stripComments(sources.a2aHandler || '');
    const taskClient = stripComments(sources.taskClient || '');
    if (!a2a) {
      add('L5', 'prefrontal/src/server/a2a_handler.rs',
        '读不到前额叶的 a2a 面 ⇒ ⇒ 判不了消费侧那一格');
    } else {
      const miss = [];
      for (const t of ['lookup_mental_model', 'record_usage', 'mentalModelId']) {
        if (hits(a2a, t) === 0) miss.push(t);
      }
      if (miss.length > 0) {
        add('L5', 'prefrontal/src/server/a2a_handler.rs',
          'A2A 面不消费思维定式：缺 ' + miss.join(' / ')
          + ' ⇒ ⇒ learner 蒸馏出的东西没有人读（「写了没人读」那一族）');
      }
    }
    if (!taskClient) {
      add('L5', 'prefrontal/src/cluster/task_client.rs',
        '读不到前额叶的 task_client ⇒ ⇒ 判不了 tenant 旋钮那一格');
    } else {
      // ⚠️ **判「旋钮真的读 env」，不判「函数名在场」**——变异把函数体掏空
      //   （直接返回 "default"）⇒ 名字还在 ⇒ 尺子照样绿（自检当场逮到）。
      //   真形状：`std::env::var("PREFRONTAL_TENANT_ID")` 在函数体里。
      const knobSeg = segBetween(taskClient, 'pub fn tenant_from_env', 'pub fn');
      if (hits(knobSeg, 'PREFRONTAL_TENANT_ID') === 0) {
        add('L5', 'prefrontal/src/cluster/task_client.rs',
          '前额叶的 tenant 旋钮不读 `PREFRONTAL_TENANT_ID` ⇒ ⇒ 任务与思维定式的租户硬编码 default'
          + '（U+380F 的镜像：记忆写 persona、这边读 default ⇒ 拉不到）');
      }
      if (hits(taskClient, 'PREFRONTAL_MENTAL_MODELS') === 0) {
        add('L5', 'prefrontal/src/cluster/task_client.rs',
          '读者没有「显式关」那一档 ⇒ ⇒ 宿主想关只能改代码（旋钮缺失）');
      }
    }
  }

  return findings;
}

/** 从 startMarker 切到**下一个** endMarker（段切分，防邻居顶缸）。 */
function segBetween(src, startMarker, endMarker) {
  const at = src.indexOf(startMarker);
  if (at < 0) return '';
  const rest = src.slice(at + startMarker.length);
  const end = rest.indexOf(endMarker);
  return end < 0 ? rest : rest.slice(0, end);
}

/**
 * 跨仓判据源 —— **每个文件一个 key**。
 */
const SOURCE_FILES = {
  boot: { repo: 'telencephalon', files: ['src/boot.rs'] },
  learner: { repo: 'telencephalon', files: ['src/flow/learner/mod.rs'] },
  aggregate: { repo: 'telencephalon', files: ['src/flow/learner/aggregate.rs'] },
  a2aHandler: { repo: 'prefrontal', files: ['src/server/a2a_handler.rs'] },
  taskClient: { repo: 'prefrontal', files: ['src/cluster/task_client.rs'] },
};

function readSources() {
  const sources = {};
  const missing = [];
  for (const [key, spec] of Object.entries(SOURCE_FILES)) {
    const base = sibling(REPO_ROOT, spec.repo) || join(REPO_ROOT, spec.repo);
    for (const rel of spec.files) {
      const path = join(base, rel);
      if (!existsSync(path)) {
        missing.push(spec.repo + '/' + rel);
        continue;
      }
      sources[key] = readFileSync(path, 'utf8');
    }
  }
  return { sources, missing };
}

/** 夹具 —— 与真文件**同形状**（变异要打在夹具真正有的那几行上）。 */
function goodFixtures() {
  const good = {
    boot: [
      'pub struct BuildOptions {',
      '    pub task_scheduler: bool,',
      '    pub flow_learner: bool,',
      '}',
      'impl Default for BuildOptions {',
      '    fn default() -> Self {',
      '        Self {',
      '            task_scheduler: true,',
      '            flow_learner: true,',
      '        }',
      '    }',
      '}',
      'pub async fn build_app_state_with() {',
      '    if options.flow_learner {',
      '        let self_url = resolve_bind_http(&bind)',
      '            .self_call_base_url();',
      '        let daemon = crate::flow::learner::LearnerDaemon {',
      '            blob,',
      '            llm_telencephalon_url: self_url,',
      '            llm_admin_key: state.admin_token.to_string(),',
      '            model: "qwen3-0.6b".to_string(),',
      '            tenant_id: crate::hippo_store::hippo_auth().tenant,',
      '        };',
      '        daemon.spawn();',
      '    } else {',
      '        tracing::warn!("flow learner DISABLED by the host");',
      '    }',
      '    // ── 想法扫描器 ──',
      '    IdeaScout::spawn_from_env(state.clone(), conv_store.clone());',
      '}',
    ].join(NL),
    learner: [
      'pub struct LearnerDaemon {',
      '    pub blob: std::sync::Arc<dyn FlowBlob>,',
      '    pub model: String,',
      '    pub tenant_id: String,',
      '}',
      'impl LearnerDaemon {',
      '    pub fn spawn(self) -> tokio::task::JoinHandle<()> {',
      '        tokio::spawn(async move { loop { self.tick().await; } });',
      '    }',
      '    pub async fn tick(&self) -> Result<(), Box<dyn std::error::Error>> {',
      '        // 零命中那一轮一次 HTTP 都不发。',
      '        let groups = fetch_grouped_recent(&*self.blob, 0.7, 24, 3).await?;',
      '        for (intent, traces) in groups {',
      '            let _ = intent;',
      '        }',
      '        Ok(())',
      '    }',
      '    fn mental_model_body(&self, name: &str, avg_quality: f32) -> Value {',
      '        json!({',
      '            "name": name,',
      '            "tenantId": self.tenant_id,',
      '        })',
      '    }',
      '}',
      'pub async fn publish_mental_model() { }',
    ].join(NL),
    aggregate: [
      'pub async fn fetch_grouped_recent(',
      '    blob: &dyn FlowBlob,',
      '    min_quality: f32,',
      '    window_hours: i64,',
      '    min_count: usize,',
      ') -> Result<BTreeMap<String, Vec<FlowTraceRow>>, Box<dyn std::error::Error>> {',
      '    let traces = blob.list_traces(&filter).await?;',
      '    groups.retain(|_, v| v.len() >= min_count);',
      '    Ok(groups)',
      '}',
    ].join(NL),
    // ⚠️ **L5 的夹具**（消费侧）：与**真文件**同形状 —— a2a 面有
    //   lookup/record/metadataId 三件；task_client 有 tenant 旋钮 ＋ off 档。
    a2aHandler: [
      'impl PrefrontalA2AHandler {',
      '    async fn handle_task(&self, task_id: String, message: A2AMessage) -> Result<Task, A2ATaskError> {',
      '        let mental_model_id = self.lookup_mental_model(&user_message).await;',
      '        let agent_response = agent.process_with_tools(&session, &user_message).await;',
      '        if let Some(model_id) = &mental_model_id {',
      '            if let Some(client) = &self.state.mental_models {',
      '                client.record_usage(model_id, success).await;',
      '            }',
      '        }',
      '            metadata: mental_model_id.map(|id| {',
      '                m.insert("mentalModelId".to_string(), serde_json::json!(id));',
      '            }),',
      '    }',
      '}',
    ].join(NL),
    taskClient: [
      'pub fn tenant_from_env() -> String {',
      '    match std::env::var("PREFRONTAL_TENANT_ID") {',
      '        Ok(v) => v,',
      '        Err(_) => "default".to_string(),',
      '    }',
      '}',
      'pub fn from_env() -> Option<Arc<Self>> {',
      '    if matches!(std::env::var("PREFRONTAL_MENTAL_MODELS").as_deref(), Ok("off")) {',
      '        return None;',
      '    }',
      '    Some(Arc::new(Self::new(base, tenant_from_env())))',
      '}',
    ].join(NL),
  };
  return good;
}

/** 自检：干净夹具 ＋ 每条判据一种坏法（各**恰好**命中自己那条）。 */
function selfTest() {
  const good = goodFixtures();
  const mutations = [
    {
      // ⚠️ **变异只打「spawn」这一格**（删 `daemon.spawn()` 那一行 ⇒ 构造
      //   还在 ⇒ L2/L3 不该被牵连；「spawn 接线不在场」由 L1 的
      //   `daemon.spawn()` 词元逮）—— 第一版把构造的行也删了 ⇒ L2/L3
      //   连带红（自检当场逮到变异写太宽）。
      name: 'M-L1 boot 里摘掉 learner 接线 ⇒ 第四个「写了没 spawn」',
      key: 'boot',
      text: good.boot
        .replace('        daemon.spawn();' + NL, '')
        .replace(
          '            flow_learner: true,',
          '            flow_learner: true, // spawn 行被变异摘掉',
        ),
      rule: 'L1',
    },
    {
      name: 'M-L1 默认值改成 false ⇒ 「默认开」是假的',
      key: 'boot',
      text: good.boot.replace('            flow_learner: true,', '            flow_learner: false,'),
      rule: 'L1',
    },
    {
      name: 'M-L2 tenant 退回硬编码 default',
      key: 'boot',
      text: good.boot.replace(
        '            tenant_id: crate::hippo_store::hippo_auth().tenant,',
        '            tenant_id: "default".to_string(),',
      ),
      rule: 'L2',
    },
    {
      name: 'M-L2 publish 的 body 退回字面量',
      key: 'learner',
      text: good.learner.replace('"tenantId": self.tenant_id,', '"tenantId": "default",'),
      rule: 'L2',
    },
    {
      // ⚠️ **变异要连 self_url 构造一起换**——只换赋值行 ⇒ `.self_call_base_url()`
      //   那行还在 ⇒ 尺子照样绿（自检当场逮到变异没生效）。
      name: 'M-L3 LLM 地址换成写死的外网',
      key: 'boot',
      text: good.boot
        .replace(
          '        let self_url = resolve_bind_http(&bind)' + NL + '            .self_call_base_url();',
          '        let self_url = "https://api.example.com".to_string();',
        )
        .replace('            llm_telencephalon_url: self_url,', '            llm_telencephalon_url: "https://api.example.com".to_string(),'),
      rule: 'L3',
    },
    {
      name: 'M-L4 tick 不再先聚合（每轮都打 LLM）',
      key: 'learner',
      text: good.learner.replace(
        '        let groups = fetch_grouped_recent(&*self.blob, 0.7, 24, 3).await?;',
        '        let groups = BTreeMap::new();',
      ),
      rule: 'L4',
    },
    {
      // ⚠️ **M-L5a**：把 a2a 面的 lookup 那一行删掉 ⇒ 消费三件缺一件 ⇒ L5 红
      //   （「写了没人读」那一族在前额叶这半边）。
      name: 'M-L5a A2A 面不消费思维定式（lookup 被删）',
      key: 'a2aHandler',
      text: good.a2aHandler.replace(
        '        let mental_model_id = self.lookup_mental_model(&user_message).await;' + NL,
        '',
      ),
      rule: 'L5',
    },
    {
      // ⚠️ **M-L5b**：tenant 旋钮退回硬编码 default ⇒ U+380F 的镜像回来。
      name: 'M-L5b 前额叶 tenant 旋钮被拆（退回硬编码）',
      key: 'taskClient',
      text: good.taskClient
        .replace(/    match std::env::var\("PREFRONTAL_TENANT_ID"\) \{[\s\S]*?    \}\n/, '    "default".to_string()\n'),
      rule: 'L5',
    },
  ];

  const cleanFindings = evaluate({ ...good });
  if (cleanFindings.length > 0) {
    console.log('  ❌ 干净夹具不该红：');
    for (const f of cleanFindings) console.log('     [' + f.rule + '] ' + f.file + ' ' + f.detail);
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
      for (const f of findings) console.log('     [' + f.rule + '] ' + f.file + ' ' + f.detail);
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
    console.error('❌ flow learner 闸红：' + findings.length + ' 条');
    for (const f of findings) {
      console.error('  [' + f.rule + '] ' + f.file);
      console.error('      ' + f.detail);
    }
    process.exit(1);
  }
  console.log('✅ flow learner 闸绿：' + RULE_COUNT + '/' + RULE_COUNT + ' 条判据');
}

main();
