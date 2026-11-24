#!/usr/bin/env node
/**
 * 颞叶翻译模型闸 —— 「**颞叶可以选择加入翻译模型**」这一刀的门面
 * ============================================================================
 *
 * ## 它钉什么
 *
 * 颞叶是用户通道 ⇒ ⇒ 翻译任务可以由**颞叶自己**用一枚**可选的**翻译模型
 * 完成 ⇒ ⇒ 没有翻译模型时，翻译请求照旧走**普通模型链路**（前额叶）
 * ⇒ ⇒ **没配就逐字等于今天**。
 *
 * ⚠️ 为什么要有闸：这一刀最容易变成「**失败长得像成功**」的是**那一格**：
 *   · 颞叶配了翻译模型，翻译请求也发到了端脑，回包也 200 ——
 *   · 但**服务那枚请求的模型，未必是翻译模型**。
 * ⇒ ⇒ 「用了翻译模型」这句话的**承重墙不在颞叶这一格**，而在端脑的
 * 「**点名必须点名**」契约（点名一个不存在的模型 ⇒ 404，**不拿别的模型**
 * **顶上**）⇒ ⇒ 端脑哪天把回落改回去，颞叶这一格就变成一句空话
 * ⇒ ⇒ **F7 必须跨仓钉住端脑那一格**。
 *
 * ## 十条
 *
 *   F1 配置面：翻译模型是**可选**的 ＋ 空白归一（没设 / 设成空白 ⇒ 没有）
 *   F2 判定面：「这是不是一个翻译任务」必须**可判**（中英文两族关键词）
 *   F3 执行面：配了 ⇒ 颞叶**自己**打端脑 `/v1/chat/completions`，
 *      且请求里的 `model` 就是**那枚翻译模型**
 *   F4 **空 ⇒ 普通模型**：没有翻译模型时**不许碰端脑**（早退分支里不许有
 *      翻译调用）⇒ ⇒ 「没配」不是「悄悄做了一次翻译」
 *   F5 记账面：载荷必须写明**这次用了哪个模型**（`model_used` /
 *      `model_confirmed` / `performed` / `path`）⇒ ⇒ 「是不是翻译模型做的」
 *      在响应面就判得出来
 *   F6 不静默回落（颞叶这一格）：失败 ⇒ **报错**；而且客户端的 model 是
 *      `String`（**不是 `Option`**）⇒ ⇒ 「失败时改用空 model」在**类型上**
 *      就不存在
 *   F7 **承重墙（端脑那一格）**：端脑点名一个不存在的模型 ⇒ **报错**
 *      （`NoEngineForModel`）⇒ ⇒ 颞叶的「不静默回落」才成立
 *   F8 守卫面：那条端到端测试**不许被删**（删了 ⇒ 判红，不是「判不了」）
 *   F9 启动面：颞叶的二进制必须**起得来**（全局订阅器只能有一个主人 ＋
 *      必须有那条 spawn 真二进制的测试）
 *   F10 载荷面：两个技能**共用同一份判定**（`resolve_translation` 至少两处）
 *
 * ## 用法
 *
 *   node scripts/check-temporal-translation.mjs              # 判
 *   node scripts/check-temporal-translation.mjs --self-test  # 判据自检（N/N）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（兄弟仓没 checkout ⇒ ≠ 没问题）。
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

/** 去掉注释（行注释 ＋ 块注释）⇒ ⇒ 负控只判**代码**。 */
export function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .split(NL)
    .map((line) => {
      const idx = line.indexOf('//');
      return idx >= 0 ? line.slice(0, idx) : line;
    })
    .join(NL);
}

/** 一条判据 = 一组必须都在的词元。 */
function requireAll(src, tokens) {
  return tokens.filter((t) => hits(src, t) === 0);
}

/**
 * 取一段代码（从 `from` 到 `to` 之前）⇒ ⇒ **按段切开**，不裸搜。
 *
 * ⚠️ **为什么必须切开**：裸搜会被**邻居**满足 —— 上一刀的真撞：
 * 「`Self::IntRoute(...)` 后面 200 字内有没有 `to_string()`」⇒ ⇒
 * `BoolRoute` 那一臂的 `to_string()` 替 `IntRoute` 顶了缸 ⇒ ⇒
 * 尺子钝了 ⇒ ⇒ 真变异闸**没红**。
 */
function section(src, from, to) {
  const start = src.indexOf(from);
  if (start < 0) return '';
  const rest = src.slice(start + from.length);
  const end = to ? rest.indexOf(to) : -1;
  return end < 0 ? rest : rest.slice(0, end);
}

/**
 * 纯函数：各源文件的内容 ⇒ ⇒ 结论。
 * ⚠️ **零 I/O** ⇒ ⇒ 自检喂合成夹具 ⇒ ⇒ 自检不会恒绿。
 */
export function evaluate(sources) {
  const findings = [];
  const add = (rule, file, detail) => findings.push({ rule, file, detail });

  const tt = sources.temporalTranslation || '';
  // ⚠️ **判据只认代码** —— 注释（尤其模块文档）里出现同一个字面量，
  // 就会把「代码真的没了」这件事**盖住** ⇒ ⇒ 真撞：把
  // `/v1/chat/completions` 改成别的之后，模块文档里还写着那个 URL ⇒ ⇒
  // 判据照样绿 ⇒ ⇒ **尺子被注释顶了缸**。
  const ttCode = stripComments(tt);
  const tm = sources.temporalMain || '';
  const tr = sources.temporalTracing || '';
  const trCode = stripComments(tr);
  const te = sources.temporalTranslationE2e || '';
  const tb = sources.temporalBootSmoke || '';
  const nd = sources.neuronDispatch || '';

  // F1 配置面 —— 翻译模型是**可选**的，空白归一
  {
    const missing = [
      ...requireAll(ttCode, ['TRANSLATION_MODEL_ENV', 'TEMPORAL_TRANSLATION_MODEL'])
        .map((t) => '颞叶的翻译模块缺 ' + t),
      ...requireAll(ttCode, ['pub fn from_env()', 'filter(|m| !m.is_empty())'])
        .map((t) => '颞叶的翻译模块缺 ' + t + '（「空白」必须归一成「没有」）'),
      ...requireAll(stripComments(tm), ['translation_model', 'TranslationConfig::from_env()'])
        .map((t) => '颞叶的主程序缺 ' + t),
    ];
    if (missing.length) add('F1', 'temporal/src/translation.rs', missing.join('；'));
  }

  // F2 判定面 —— 「这是不是一个翻译任务」必须可判
  {
    const missing = requireAll(ttCode, ['pub fn is_translation_request', 'TRANSLATION_KEYWORDS'])
      .map((t) => '颞叶的翻译模块缺 ' + t);
    if (hits(ttCode, '"translate"') === 0) missing.push('翻译任务的关键词里没有英文（translate）');
    if (hits(ttCode, '"翻译"') === 0) missing.push('翻译任务的关键词里没有中文（翻译）');
    if (missing.length) add('F2', 'temporal/src/translation.rs', missing.join('；'));
  }

  // F3 执行面 —— 配了 ⇒ 颞叶**自己**打端脑，点的就是那枚模型
  {
    const missing = [
      ...requireAll(ttCode, ['pub struct TranslationClient', '/v1/chat/completions'])
        .map((t) => '颞叶的翻译模块缺 ' + t),
      ...requireAll(ttCode, ['"model": self.model'])
        .map((t) => '翻译请求里点的模型不是那枚翻译模型（缺 ' + t + '）'),
      // ⚠️ **两种等价写法都要认**（2026-11-19 真撞）：翻译模型现在是**槽位**
      // ⇒ ⇒ 主程序构造客户端走的是 `TranslationClient::with_slot(...)`
      // ⇒ ⇒ 钉死 `TranslationClient::new(` 就会**误判红** ⇒ ⇒ 钉**契约**
      // （构造了客户端 ＋ 挂上了它），**不钉构造器叫什么**。
      ...requireAll(stripComments(tm), ['with_translation'])
        .map((t) => '颞叶的主程序缺 ' + t),
      ...((hits(stripComments(tm), 'TranslationClient::new(') > 0
        || hits(stripComments(tm), 'TranslationClient::with_slot(') > 0)
        ? []
        : ['颞叶的主程序没有构造翻译客户端']),
    ];
    if (missing.length) add('F3', 'temporal/src/translation.rs', missing.join('；'));
  }

  // F4 **空 ⇒ 普通模型** —— 没有翻译模型时**不许碰端脑**
  {
    const branch = section(ttCode, 'let Some(client) = client else {', NL + '    };');
    const problems = [];
    if (!branch) {
      problems.push('翻译模块里找不到「没有翻译模型就早退」的那个分支');
    } else {
      if (hits(branch, '"default-model"') === 0) {
        problems.push('早退分支必须写明这一格走「default-model」（普通模型链路）');
      }
      if (hits(branch, 'translate(') > 0) {
        problems.push('早退分支里不许调翻译（没配翻译模型时**不该**碰端脑）');
      }
    }
    if (problems.length) add('F4', 'temporal/src/translation.rs', problems.join('；'));
  }

  // F5 记账面 —— 响应面必须写明用的哪个模型
  {
    const missing = requireAll(ttCode, [
      '"requested":', '"performed":', '"path":', '"model":',
      '"model_used":', '"model_confirmed":', '"text":', '"source":',
    ]).map((t) => '翻译那一格缺 ' + t + '（「这次用了哪个模型」在响应面就判不出来）');
    if (missing.length) add('F5', 'temporal/src/translation.rs', missing.join('；'));
  }

  // F6 不静默回落（颞叶这一格）
  {
    const clientStruct = section(ttCode, 'pub struct TranslationClient {', '}');
    const errBranch = section(ttCode, 'if !resp.status().is_success() {', NL + '        }');
    const problems = [];
    if (!clientStruct) {
      problems.push('找不到翻译客户端的结构体');
    } else if (hits(clientStruct, 'model: Option<String>') > 0) {
      problems.push('客户端的 model 不许是 Option<String>（那正是「静默回落」的形状）');
    } else if (hits(clientStruct, 'model: String,') > 0) {
      // **旧形状**：客户端直接持有那枚模型 ⇒ ⇒ 那是 String ✔
    } else {
      // ⚠️ **新形状**（2026-11-19 真撞）：翻译模型是**槽位**（env ＞ 端脑
      // ＞ 未选）⇒ ⇒ 客户端**不再**持有 `model: String` 那一格 ⇒ ⇒
      // 判据不许再钉「字段是 String」⇒ ⇒ 改钉**契约**：**最终发出的
      // model 必须是从 Option 里解出来的 String**（解不出 ⇒ **报错**，
      // **不许**退回空 model）。
      const modelPick = section(ttCode, 'let model = slot', 'self.translate_with');
      if (!modelPick) {
        problems.push('客户端不许直接拿槽位里的 Option 当 model 用（必须解出 String）');
      } else if (hits(modelPick, 'ok_or_else') === 0) {
        problems.push('槽位里没有模型时必须报错（不许悄悄当空 model 用）');
      }
      if (hits(ttCode, 'translate_with(text, &model)') === 0) {
        problems.push('发出去的 model 必须是**解出来的 String**（&model），不是 Option');
      }
    }
    if (!errBranch) {
      problems.push('找不到「端脑没答成功」的那个分支');
    } else {
      if (hits(errBranch, 'return Err(') === 0) problems.push('端脑没答成功时必须 return Err（不许悄悄当成功）');
      if (hits(errBranch, 'status') === 0) problems.push('错误里必须带端脑的状态码（要能分辨「模型不存在」与「网络断了」）');
    }
    if (problems.length) add('F6', 'temporal/src/translation.rs', problems.join('；'));
  }

  // F7 **承重墙（端脑那一格）** —— 点名了不存在的模型 ⇒ 报错，不回落
  //
  // ⚠️ **按段切开**：整份 dispatch.rs 里有**两处** `NoEngineForModel`
  // （调度器那条 `resolve_llm_target` ＋ 旧路径那条 `resolve_engine_legacy`）
  // ⇒ ⇒ 裸搜整份文件会被**邻居**满足 ⇒ ⇒ 只量**承重的那一条路径**。
  {
    const targetFn = section(nd, 'fn resolve_llm_target', 'fn resolve_llm_engine_strict');
    // ⚠️ **再切一层**：`resolve_llm_target` 里有**两处** `NoEngineForModel`
    // （「点名了不存在的模型」那一支 ＋「没点名 ⇒ 平台默认」那一支的尾巴）
    // ⇒ ⇒ 只量**整个函数**会被**邻居**满足 ⇒ ⇒ 承重的是**前者** ⇒ ⇒
    // 只量那一个分支。
    const namedBranch = section(
      targetFn,
      'if !requested.trim().is_empty() {',
      NL + '    }',
    );
    const problems = [];
    if (!targetFn) {
      problems.push('端脑的 dispatch.rs 里找不到 `resolve_llm_target`（调度器那条路径）');
    } else if (!namedBranch) {
      problems.push('端脑的 `resolve_llm_target` 里找不到「点名了不存在的模型」那个分支');
    } else {
      for (const t of ['return Err(', 'NoEngineForModel']) {
        if (hits(namedBranch, t) === 0) {
          problems.push('端脑「点名了不存在的模型 ⇒ 报错」那一支缺 ' + t + '（颞叶的「不静默回落」建立在这一格上）');
        }
      }
    }
    if (problems.length) add('F7', 'neuron/src/server/dispatch.rs', problems.join('；'));
  }

  // F8 守卫面 —— 那条端到端测试不许被删
  {
    const missing = requireAll(te, [
      'a_misconfigured_translation_model_fails_instead_of_falling_back',
      'a_model_that_does_not_answer_is_recorded_as_unconfirmed',
      'StatusCode::NOT_FOUND',
    ]).map((t) => '翻译那条端到端测试缺 ' + t + '（守卫被删了 ⇒ ⇒ 必须判红，不是「判不了」）');
    if (missing.length) add('F8', 'temporal/tests/translation_e2e.rs', missing.join('；'));
  }

  // F9 启动面 —— 颞叶的二进制必须起得来
  {
    const problems = [];
    const mainCode = stripComments(tm);
    if (hits(mainCode, 'tracing_subscriber::fmt()') > 0) {
      problems.push('main() 里又装了一次全局订阅器（`tracing_subscriber::fmt()...init()`）⇒ ⇒ 进程在启动第一行就 panic');
    }
    if (hits(trCode, 'tracing_subscriber::fmt::layer()') === 0) {
      problems.push('tracing 导出器必须自己装 fmt 层（全局订阅器只能有一个主人）');
    }
    if (hits(trCode, 'with(fmt_layer)') === 0) {
      problems.push('tracing 导出器必须把 fmt 层装进同一个 registry');
    }
    if (hits(tb, 'CARGO_BIN_EXE_temporal-lobe') === 0) {
      problems.push('必须有那条 spawn 真二进制的测试（起不来这件事只能靠它钉住）');
    }
    if (problems.length) add('F9', 'temporal/src/main.rs', problems.join('；'));
  }

  // F10 载荷面 —— 两个技能共用同一份判定
  {
    const problems = [];
    if (hits(tm, 'resolve_translation(') < 2) {
      problems.push('两个技能必须共用同一份翻译判定（`resolve_translation` 至少出现在两处）');
    }
    if (hits(tm, '"translation": translation.to_json()') < 2) {
      problems.push('两个技能的载荷都必须带上翻译那一格（否则消费者分不出「谁做的」）');
    }
    if (problems.length) add('F10', 'temporal/src/main.rs', problems.join('；'));
  }

  return findings;
}

/**
 * 判据源。
 *
 * ⚠️ **仓不在 ⇒ ⇒ 判不了（exit 2）；仓在而文件不在 ⇒ ⇒ 判红。**
 * 这一条是本刀的纪律：「守卫被删掉」**不能**落在「判不了」那一档
 *（「判不了」= 显眼但不阻断 ⇒ ⇒ 守卫没了也没人拦）。
 */
const SOURCE_SPECS = [
  { key: 'temporalTranslation', repo: 'temporal', rel: 'src/translation.rs' },
  { key: 'temporalMain', repo: 'temporal', rel: 'src/main.rs' },
  { key: 'temporalTracing', repo: 'temporal', rel: 'src/tracing_exporter.rs' },
  { key: 'temporalTranslationE2e', repo: 'temporal', rel: 'tests/translation_e2e.rs' },
  { key: 'temporalBootSmoke', repo: 'temporal', rel: 'tests/boot_smoke.rs' },
  { key: 'neuronDispatch', repo: 'neuron', rel: 'src/server/dispatch.rs' },
];

function readSources() {
  const sources = {};
  const missingRepos = [];
  for (const spec of SOURCE_SPECS) {
    const repoRoot = sibling(REPO_ROOT, spec.repo);
    if (!existsSync(repoRoot)) {
      missingRepos.push(spec.repo + '（' + repoRoot + '）');
      sources[spec.key] = '';
      continue;
    }
    const full = join(repoRoot, spec.rel);
    sources[spec.key] = existsSync(full) ? readFileSync(full, 'utf8') : '';
  }
  return { sources, missingRepos };
}

/**
 * 自检 —— 合成夹具 ＋ 每条判据一道变异。
 * ⚠️ 夹具必须与真文件**同形**（同一批字面量）⇒ ⇒ 变异才真的生效。
 */
function selfTest() {
  const good = {
    temporalTranslation: [
      'pub const TRANSLATION_MODEL_ENV: &str = "TEMPORAL_TRANSLATION_MODEL";',
      'pub fn from_env() -> Self { Self::new(std::env::var(TRANSLATION_MODEL_ENV).ok()) }',
      'model: model.map(|m| m.trim().to_string()).filter(|m| !m.is_empty()),',
      'pub fn is_translation_request(text: &str) -> bool {',
      '    TRANSLATION_KEYWORDS.iter().any(|kw| lower.contains(kw))',
      'const TRANSLATION_KEYWORDS: [&str; 2] = ["translate", "翻译"];',
      'pub struct TranslationClient {',
      '    base_url: String,',
      '    model: String,',
      '    http: reqwest::Client,',
      '}',
      'let url = format!("{}/v1/chat/completions", self.base_url);',
      '    let body = json!({',
      '        "model": self.model,',
      '    });',
      '        if !resp.status().is_success() {',
      '            let status = resp.status().as_u16();',
      '            return Err(format!("translation model {:?} is not available (status {status})", self.model));',
      '        }',
      '    let Some(client) = client else {',
      '        return Ok(TranslationReport {',
      '            path: if requested { "default-model" } else { "none" },',
      '        });',
      '    };',
      '    let outcome = client.translate(text).await?;',
      '        json!({',
      '            "requested": self.requested,',
      '            "performed": self.performed,',
      '            "path": self.path,',
      '            "model": self.model,',
      '            "model_used": self.model_used,',
      '            "model_confirmed": self.model_confirmed,',
      '            "text": self.text,',
      '            "source": self.source,',
      '        })',
    ].join(NL),
    temporalMain: [
      'translation_model: TranslationConfig::from_env().model().map(|m| m.to_string()),',
      'let translation_client = translation_model.clone().map(|model| Arc::new(TranslationClient::new(peers.neuron_url.clone(), model)));',
      '.with_translation(translation_client.clone())',
      'let translation = translation::resolve_translation(self.translation.as_deref(), &mm.asr_text).await?;',
      'let translation = translation::resolve_translation(self.translation.as_deref(), &text).await?;',
      '"translation": translation.to_json(),',
      '"translation": translation.to_json(),',
    ].join(NL),
    temporalTracing: [
      'let fmt_layer = tracing_subscriber::fmt::layer();',
      '    .with(fmt_layer)',
    ].join(NL),
    temporalTranslationE2e: [
      'async fn a_misconfigured_translation_model_fails_instead_of_falling_back() { }',
      'async fn a_model_that_does_not_answer_is_recorded_as_unconfirmed() { }',
      'StatusCode::NOT_FOUND,',
    ].join(NL),
    temporalBootSmoke: [
      'env!("CARGO_BIN_EXE_temporal-lobe")',
    ].join(NL),
    neuronDispatch: [
      'fn resolve_llm_target(state: &State, requested: &str) -> Result<String, ApiError> {',
      '    if !requested.trim().is_empty() {',
      '        return Err(ApiError::NoEngineForModel(requested.to_string()));',
      '    }',
      '}',
    ].join(NL),
  };

  const mutations = [
    { rule: 'F1', label: 'F1（翻译模型不再是可选的 / 空白不再归一）', mutate: (s) => {
      s.temporalTranslation = s.temporalTranslation.replace('"TEMPORAL_TRANSLATION_MODEL"', '"TRANSLATION_MODEL"');
    } },
    { rule: 'F2', label: 'F2（中文那一族关键词没了）', mutate: (s) => {
      s.temporalTranslation = s.temporalTranslation.replace('"翻译"', '"译"');
    } },
    { rule: 'F3', label: 'F3（不再打端脑的 chat 面）', mutate: (s) => {
      s.temporalTranslation = s.temporalTranslation.replace('/v1/chat/completions', '/v1/other');
    } },
    { rule: 'F4', label: 'F4（没配翻译模型时也偷偷翻译了一次）', mutate: (s) => {
      s.temporalTranslation = s.temporalTranslation.replace(
        '            path: if requested { "default-model" } else { "none" },',
        '            path: if requested { "default-model" } else { "none" },' + NL + '            let _ = client.translate(text).await;',
      );
    } },
    { rule: 'F5', label: 'F5（载荷不再写明用的哪个模型）', mutate: (s) => {
      s.temporalTranslation = s.temporalTranslation.replace('            "model_used": self.model_used,', '');
    } },
    { rule: 'F6', label: 'F6（客户端解不出 model 时不报错了 —— 静默回落在类型上就可能了）', mutate: (s) => {
      // ⚠️ **两种等价写法都要打断** —— 形状变了（客户端不再持 `model: String`）
      // ⇒ ⇒ 变异改成打断**「解出 String」这一步**（去掉 ok_or_else ⇒ ⇒
      // 解不出来也没了 ⇒ ⇒ 回落就回来了）。
      s.temporalTranslation = s.temporalTranslation.replace('    model: String,', '    model: Option<String>,');
      s.temporalTranslation = s.temporalTranslation.replace(
        '.ok_or_else(|| "no translation model is configured".to_string())?',
        '.unwrap_or_default()',
      );
    } },
    { rule: 'F7', label: 'F7（端脑那一格：点名不存在的模型不再报错）', mutate: (s) => {
      s.neuronDispatch = s.neuronDispatch.replace(
        '        return Err(ApiError::NoEngineForModel(requested.to_string()));',
        '        return Ok("some-other-model".to_string());'
      );
    } },
    { rule: 'F8', label: 'F8（那条端到端守卫被删了）', mutate: (s) => {
      s.temporalTranslationE2e = '';
    } },
    { rule: 'F9', label: 'F9（全局订阅器被装了两次）', mutate: (s) => {
      s.temporalMain = s.temporalMain + NL + 'tracing_subscriber::fmt().init();';
    } },
    { rule: 'F10', label: 'F10（只有一个技能把翻译写进了载荷）', mutate: (s) => {
      s.temporalMain = s.temporalMain.replace('"translation": translation.to_json(),', '');
    } },
  ];

  let total = 0;
  let failed = 0;
  const check = (name, cond) => {
    total += 1;
    if (!cond) failed += 1;
    console.log((cond ? '  [PASS] ' : '  [FAIL] ') + name);
  };

  check('合规夹具零告警', evaluate(good).length === 0);

  for (const { rule, label, mutate } of mutations) {
    const broken = JSON.parse(JSON.stringify(good));
    mutate(broken);
    const findings = evaluate(broken);
    const rules = Array.from(new Set(findings.map((f) => f.rule)));
    check(
      '变异 ' + label + ' 恰好被它自己逮到（且不牵连别条）',
      rules.length === 1 && rules[0] === rule
    );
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
  const { sources, missingRepos } = readSources();
  if (missingRepos.length > 0) {
    console.error('❌ 判不了：兄弟仓没 checkout ⇒ ⇒ 缺失：');
    for (const m of missingRepos) console.error('   - ' + m);
    console.error('（这不是「没问题」，是「没判」）');
    process.exit(2);
  }
  const findings = evaluate(sources);

  if (findings.length > 0) {
    console.error('❌ 颞叶翻译模型闸红：' + findings.length + ' 条');
    for (const f of findings) {
      console.error('  [' + f.rule + '] ' + f.file);
      console.error('      ' + f.detail);
    }
    process.exit(1);
  }
  console.log('✅ 颞叶翻译模型闸绿：' + RULE_COUNT + '/' + RULE_COUNT + ' 条判据');
}

main()
