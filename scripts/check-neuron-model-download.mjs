#!/usr/bin/env node
/**
 * 本地模型下载闸 —— 「**手机上真的能把模型下下来、下下来就能用**」这一刀的门面
 * ============================================================================
 *
 * ## 它钉什么
 *
 * 2026-11-18 那一刀修「移动端模型还是下载失败」（用户逐字），四层各钉一格：
 *
 *   · **可写的落点**：Android 进程没有 `$HOME`、工作目录是 `/` ⇒ neuron 默认
 *     模型库 `~/.neuron/models` 在手机上是 `/.neuron/models` ⇒ 下载必死在
 *     建目录那一步。宿主从 `nativeStart` 的 `data_dir` 派生 `<data_dir>/models`
 *     ⇒ 大脑用 `with_model_dirs`（**整体替换**，`Registry::root()` 取第一个）
 *     交给 neuron —— 不为路径另开 JNI 通道（宿主只交「哪个目录可写」）。
 *   · **国内可达的源**：目录里同一个模型有多份仓库时，合并后 **ModelScope 排
 *     第一**（`default_repo` 跟着指魔搭）⇒ 客户端拿 `default_repo` 发起 pull
 *     就落在魔搭上，不撞被墙的 hf.co。
 *   · **断点续传**：ModelScope 源此前把整个文件 `resp.bytes()` 一次性读进内存
 *     再写盘 ⇒ 大模型在断流的链路上永远下不完。共享的
 *     `models::resumable::fetch_file_resumable`（Range ＋ 流式落盘 ＋
 *     `200 + Content-Range` 也能续）两个源共用；失败**不删**落盘现场
 *     （puller 不再 `remove_dir_all`）⇒ 重试从断点接着下。
 *   · **下载完就能用**：boot 自动扫描只跑一次 ⇒ pull 完的模型在盘上却没注册
 *     ⇒ 请求报 `ModelNotRegistered` ⇒ 「重启应用才能用」。`runtime_for` 的
 *     miss 路径懒注册（`try_register_downloaded`）。
 *   · **历史支持模型库**：老模型（qwen2.5 这类被新一代顶掉的）不再推荐、
 *     仍可下载 —— `LEGACY_MODEL_IDS` ⇒ `recommended=false` ⇒ 客户端折叠段。
 *
 * ⚠️ 为什么要有闸：这一刀的每一格都是「**换了名／挪了文件／删了行 ⇒ 编译
 *    照样过**」的形状 ⇒ ⇒ 唯一的证据是**形状**。
 *
 * ## 十四条
 *
 * （N1–N8 见下；N9–N14 是「下载要百分比／后台下载／断点续传」那一刀
 *   与「通知点回 App」这一刀补的）
 *
 *   N9  **「下载计划」层**：总量 ＋ 整文件跳过 ＋ 半截续传 ＋ 递归树
 *      ＋ **LFS 尺寸**（`size` 是指针文件的大小 ⇒ ⇒ 4 GB 权重被记成 134 B）
 *   N10 **百分比**：服务端算 ＋ 两端都显示 ＋ **算不出就不显示**
 *   N11 **后台下载**：任务表落盘 ＋ 启动续跑 ＋ 下载期间前台服务保活
 *      （通知带百分比）
 *   N12 **CLI 那条腿也走计划层**（2026-12-06）—— 分母＝计划总量、
 *      分子＝**盘上事实**；**负控**：CLI 自报的那行进度（是**文件数**）
 *      不许再当分母；CLI 只拉计划里的文件（不再拖 4.5 倍带宽）
 *   N13 **桌面端百分比一把尺**（2026-12-06）—— 三处任务行（模型页表格／
 *      模型卡／本机引擎面板）共用 `src/lib/pullPercent.ts`；**负控**：
 *      消费方不许自带公式
 *   N15 **默认顺序**（2026-12-06）—— 自己的 HTTP 腿先、CLI 只兜底
 *      （CLI 换来的三样代价：取消装样子／进度是文件数／依赖用户装了什么）
 *      ⇒ ⇒ 两条腿都失败时**两句话都带出去**
 *   N14 **通知点回 App**（2026-12-06）—— 下载通知带**初始路由** ⇒ ⇒
 *      落回本地模型页；落点有**白名单**（不许带进不存在的页面）
 * *
 *   N1 国内默认源：合并段 `SOURCE_PRIORITY`（modelscope ＜ hf-mirror ＜
 *      huggingface）＋ `default_repo` 跟第一源 ＋ `/v1/models` 露出 `recommended`
 *   N2 历史库：`LEGACY_MODEL_IDS` ＋ `is_legacy_model` ＋ `CatalogEntry.recommended`
 *      ＋ qwen2.5-0.5b 真在清单里（清单打错字 ⇒ 永远不生效 ⇒ 尺子自己骗自己）
 *   N3 共享续传：resumable.rs 有 Range ＋ Content-Range 判读 ＋ 重试预算；
 *      modelscope.rs 调共享实现（**负控**：实现段不许再有 `resp.bytes()`）；
 *      huggingface.rs 委托共享实现（不许再自带一份 —— 同一条规则两份实现
 *      ⇒ 变异只打掉一份 ⇒ 另一份把断言喂饱）
 *   N4 **负控**：puller 失败分支不许删目录（`remove_dir_all` 零命中——
 *      注释不算）
 *   N5 模型目录接线：`with_model_dirs`（整体替换）＋ 大脑带目录入口 ＋
 *      encephalon 传 `data_dir` 派生 ＋ **桌面端显式 `model_dir: None`**
 *      （桌面沿用 `$HOME`，不挪窝）
 *   N6 懒注册：`try_register_downloaded` ＋ runtime_for miss 路径先试它
 *   N7 客户端面：历史库段（ExpansionTile）＋ `recommended`/`engine_impl`/
 *      `source` 解析 ＋ 失败行把服务端错误亮出来（`j.error`）
 *   N8 **mel 滤波器组内嵌在 crate 里** —— candle 的 whisper 运行时**必须**
 *      有它，而它**不在模型仓里**（在 HF 的 `spaces/lmz/candle-whisper` 那个
 *      space 里）⇒ ⇒ 以前「拉完模型」之后**还要手动补一个文件**⇒ ⇒
 *      「下载完即用」在下载腿上是**假的** ⇒ ⇒ 现在逐字内嵌上游原件
 *      （sha256 钉死）＋ 加载面在**盘上缺**那份时**回落到内嵌那份**
 *
 * ## 用法
 *
 *   node scripts/check-neuron-model-download.mjs              # 判
 *   node scripts/check-neuron-model-download.mjs --self-test  # 判据自检（N/N）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（源没读全 ⇒ ≠ 没问题）。
 */

import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { sibling } from './lib/sibling-repo.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const NL = String.fromCharCode(10);

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 15;

/** 出现次数（纯字符串计数 ⇒ ⇒ 不引正则 ⇒ ⇒ 不用怕反斜杠被吃）。 */
function hits(src, needle) {
  if (!needle) return 0;
  return src.split(needle).length - 1;
}

/** 去掉注释 ⇒ ⇒ 负控只判**代码**（描述缺陷的注释自己也会撞闸）。 */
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

function requireAll(src, tokens) {
  return tokens.filter((t) => hits(src, t) === 0);
}

/** 取 `<a>…<b>` 中间那段（判「失败分支」这一小段时用）。 */
function between(src, startMarker, endMarker) {
  const a = src.indexOf(startMarker);
  if (a < 0) return '';
  const from = a + startMarker.length;
  const b = src.indexOf(endMarker, from);
  return b < 0 ? src.slice(from) : src.slice(from, b);
}

/**
 * 纯函数：各源文件的内容 ⇒ ⇒ 结论。
 * ⚠️ **零 I/O** ⇒ ⇒ 自检喂合成夹具 ⇒ ⇒ 自检不会恒绿。
 */
export function evaluate(sources) {
  const findings = [];
  const add = (rule, file, detail) => findings.push({ rule, file, detail });

  // ⚠️ 2026-12-06：远端把 `SOURCE_PRIORITY`／`SupportedModel` 拆进 `models/supported.rs`
  // ⇒ ⇒ N1／N2 这两条（「国内默认源」「历史库」）必须**跨模块**判，否则闸会把
  // **重构**当成**回归**（判据跟着实现搬家，是闸自己的事）。
  const catalog = (sources.catalog || '') + String.fromCharCode(10) + (sources.supported || '');
  const handlers = sources.handlers || '';
  const resumable = sources.resumable || '';
  const modelscope = stripComments(sources.modelscope || '');
  const huggingface = sources.huggingface || '';
  const pullerCode = stripComments(sources.puller || '');
  const pullerFailBranch = stripComments(
    between(sources.puller || '', 'Err(e) => (JobStatus::Failed', 'jobs.lock().unwrap().get_mut(&id_for_task)'),
  );
  const config = sources.config || '';
  const llmRegistry = sources.llmRegistry || '';
  const teleEmbed = sources.teleEmbed || '';
  const encEmbedded = sources.encEmbedded || '';
  const encMobile = sources.encMobile || '';
  const desktopLib = sources.desktopLib || '';
  const mobileClient = sources.mobileClient || '';
  const mobileSheet = sources.mobileSheet || '';
  const plan = sources.plan || '';
  const jobsStore = sources.jobsStore || '';
  const jobFile = sources.job || '';
  const pullerPlan = sources.pullerPlan || '';
  const mobilePullProvider = sources.mobilePullProvider || '';
  const mobileBackgroundService = sources.mobileBackgroundService || '';
  const mobileBackgroundProvider = sources.mobileBackgroundProvider || '';
  const mobileArbZh = sources.mobileArbZh || '';
  const desktopCard = sources.desktopCard || '';
  const desktopClient = sources.desktopClient || '';
  // ⚠️ 2026-12-06：桌面的百分比口径**搬进 lib**（一把尺）⇒ ⇒ 闸跟着搬。
  const desktopPullLib = sources.desktopPullLib || '';
  // ⚠️ **2026-12-18 拆三页那一刀** —— 旧「模型管理」页与「本机引擎面板」
  // 都退场了 ⇒ ⇒ 桌面端只剩「本地模型」页（/models）那一处渲染下载任务。
  const desktopPage = sources.desktopPage || '';
  const mobileRouter = sources.mobileRouter || '';

  // N1 —— 国内默认源（合并段排序 ＋ default_repo 跟第一源 ＋ 露出 recommended）
  {
    const missing = requireAll(catalog, [
      'const SOURCE_PRIORITY',
      '"modelscope", "hf-mirror", "huggingface"',
      // ⚠️ 排序口径搬家了（2026-12-06 远端重构）：按 `SOURCE_PRIORITY` 排的那一格
      // 变成 `source_rank()`（两处实现任留其一都算「排序还在」，但**必须**在）。
      'source_rank(' ,
      'entry.default_repo = Some(first.reference.clone())',
    ]);
    if (missing.length > 0) {
      add('N1', 'neuron/src/models/catalog.rs',
        '合并段不再把 ModelScope 排第一（缺：' + missing.join('、') + '）⇒ ⇒ 国内用户拿 default_repo 发起 pull 会撞被墙的 hf.co');
    }
    const missingExposure = requireAll(handlers, [
      '"recommended": e.recommended',
    ]);
    if (missingExposure.length > 0) {
      add('N1', 'neuron/src/models/handlers.rs',
        '/v1/models 不再露出 recommended ⇒ ⇒ 客户端分不出推荐档与历史库');
    }
  }

  // N2 —— 历史支持模型库（老模型不推荐、仍可下载）
  {
    const missing = requireAll(catalog, [
      'pub const LEGACY_MODEL_IDS',
      'pub fn is_legacy_model',
      'pub recommended: bool',
      '"qwen2.5-0.5b"',
    ]);
    // ⚠️ 「老模型不推荐」这一格的写法重构过（`!is_legacy_model(s.id)` → `!model.is_legacy()`）
    // ⇒ ⇒ 判据只认**语义**（`recommended` 由 is_legacy 家族定）⇒ ⇒ 两种形状任留其一即可。
    const recommendsByLegacy =
      catalog.includes('recommended: !is_legacy_model(') ||
      catalog.includes('recommended: !model.is_legacy()');
    if (missing.length === 0 && !recommendsByLegacy) {
      missing.push('recommended: !is_legacy_model(…)|!model.is_legacy()');
    }
    if (missing.length > 0) {
      add('N2', 'neuron/src/models/catalog.rs',
        '历史库那一层不在了（缺：' + missing.join('、') + '）⇒ ⇒ 老模型要么消失要么重新混进推荐档');
    }
  }

  // N3 —— 共享断点续传（modelscope 不许 one-shot；huggingface 不许自带第二份）
  {
    const missing = requireAll(resumable, [
      'reqwest::header::RANGE',
      'reqwest::header::CONTENT_RANGE',
      'MAX_STALLED_ATTEMPTS',
      'MAX_TOTAL_ATTEMPTS',
      'bytes_stream()',
    ]);
    if (missing.length > 0) {
      add('N3', 'neuron/src/models/resumable.rs',
        '共享续传不在了（缺：' + missing.join('、') + '）⇒ ⇒ 断流一次就从头再来');
    }
    // 负控（只判实现段）：one-shot 的 `resp.bytes()` 不许回来（**两个源都判**）。
    for (const [src, label, where] of [
      [modelscope, 'ModelScope 源', 'neuron/src/models/modelscope.rs'],
      [huggingface, 'HuggingFace 源', 'neuron/src/models/huggingface.rs'],
    ]) {
      if (hits(src, '.bytes()') > 0) {
        add('N3', where, label + '又把整个文件 `resp.bytes()` 读进内存了 ⇒ ⇒ one-shot 回潮');
      }
    }
    // ⚠️ **委托链**：两个源 ⇒ 计划层 ⇒ 共享续传实现（三段）。
    // 续传规则**只有一份** ⇒ ⇒ 变异只打掉一份时，另一份不会把断言喂饱。
    const missingPlanBridge = requireAll(plan, [
      'super::resumable::fetch_file_resumable(',
    ]);
    if (missingPlanBridge.length > 0) {
      add('N3', 'neuron/src/models/plan.rs',
        '计划层不再委托共享续传实现 ⇒ ⇒ 续传规则又有第二份实现');
    }
    // 负控：任何源**不许自己写续传**（自己发 Range 头）。
    for (const [src, label, where] of [
      [modelscope, 'ModelScope 源', 'neuron/src/models/modelscope.rs'],
      [huggingface, 'HuggingFace 源', 'neuron/src/models/huggingface.rs'],
    ]) {
      if (hits(src, 'reqwest::header::RANGE') > 0) {
        add('N3', where, label + '自己发 Range 头 ⇒ ⇒ 续传规则又长出第二份实现');
      }
    }
  }

  // N4 —— 负控：失败不删落盘现场（断点全靠「盘上还留着上一次的进度」）
  {
    if (hits(pullerCode, 'remove_dir_all') > 0 || hits(pullerFailBranch, 'remove_dir_all') > 0) {
      add('N4', 'neuron/src/models/puller.rs',
        'puller 的失败路径又删起目录了（remove_dir_all 在场）⇒ ⇒ 每一次重试都从字节 0 重新开始');
    }
  }

  // N5 —— 模型目录接线（宿主给可写目录；桌面显式不挪窝）
  {
    const missingCfg = requireAll(config, [
      'pub fn with_model_dirs(',
      'self.model_dirs = dirs;',
    ]);
    if (missingCfg.length > 0) {
      add('N5', 'neuron/src/config.rs',
        'with_model_dirs（整体替换）不在了（缺：' + missingCfg.join('、') + '）⇒ ⇒ 追加的目录永远排在默认目录后面，Registry::root() 看不见');
    }
    const missingTele = requireAll(teleEmbed, [
      'pub async fn start_neuron_router_only_with_model_dir(',
      'with_model_dirs(vec![model_dir])',
    ]);
    if (missingTele.length > 0) {
      add('N5', 'encephalon/src/neuron_embed.rs',
        '大脑的带目录入口不在了（缺：' + missingTele.join('、') + '）⇒ ⇒ 手机上模型库落回不可写的 /.neuron/models');
    }
    const missingEnc = requireAll(encEmbedded, [
      'pub model_dir: Option<std::path::PathBuf>',
      'start_neuron_router_only_with_model_dir(dir.clone())',
    ]);
    if (missingEnc.length > 0) {
      add('N5', 'encephalon/src/embedded.rs',
        '宿主不再把模型目录递给大脑（缺：' + missingEnc.join('、') + '）');
    }
    const missingMobile = requireAll(encMobile, [
      'model_dir: data_dir.map(',
      'models',
    ]);
    if (missingMobile.length > 0) {
      add('N5', 'encephalon/src/mobile/mod.rs',
        'mobile 启动不再从 data_dir 派生模型目录（缺：' + missingMobile.join('、') + '）');
    }
    // 桌面显式 None —— 桌面沿用 $HOME，已下载的模型库不挪窝。
    if (hits(desktopLib, 'model_dir: None') === 0) {
      add('N5', 'shadow-desktop/src-tauri/src/lib.rs',
        '桌面端没有显式 `model_dir: None` ⇒ ⇒ 谁把桌面默认改成挪窝，历史下载全部「变成没下载」');
    }
  }

  // N6 —— 懒注册（下载完即可用，不必重启应用）
  {
    const missing = requireAll(llmRegistry, [
      'fn try_register_downloaded',
      'if !self.is_registered(model_id)',
      'self.try_register_downloaded(model_id)',
    ]);
    if (missing.length > 0) {
      add('N6', 'neuron/src/llm/registry.rs',
        '懒注册不在了（缺：' + missing.join('、') + '）⇒ ⇒ pull 成功但请求报 ModelNotRegistered，重启应用才能用');
    }
  }

  // N7 —— 客户端面（两段式 ＋ 新字段解析 ＋ 失败说真话）
  {
    const missingParse = requireAll(mobileClient, [
      "json['recommended'] as bool? ?? true",
      "json['engine_impl'] as String? ?? ''",
      "json['source'] as String? ?? ''",
    ]);
    if (missingParse.length > 0) {
      add('N7', 'shadow-mobile/lib/services/encephalon/encephalon_client.dart',
        '目录条目新字段不再解析（缺：' + missingParse.join('、') + '）⇒ ⇒ 引擎档／历史库／主源在界面上消失');
    }
    const missingSheet = requireAll(mobileSheet, [
      'providersDownloadLegacy(',
      'ExpansionTile',
      'entry.engineImpl.isNotEmpty',
      // ⚠️ 判「失败行亮真错误」要用**守卫表达式**整体当词元：裸词
      // `j.error` 太钝 —— 渲染处（`j.error!`）还在、守卫被拆掉时，
      // 裸词照样命中 ⇒ 变异绕过去了（2026-11-18 真变异当场逮到过这一钝）。
      "(j.error ?? '').isNotEmpty",
    ]);
    if (missingSheet.length > 0) {
      add('N7', 'shadow-mobile/lib/widgets/models/neuron_download_sheet.dart',
        '下载面板的两段式／引擎档／真错误不在了（缺：' + missingSheet.join('、') + '）⇒ ⇒ 失败只剩「下载失败」四个字，真原因没人看得见');
    }
  }

  // N8 —— candle-whisper 的 mel 滤波器组**内嵌在 crate 里**（⇒ ⇒「拉完
  // 模型」不必再手动补一个文件 ⇒ ⇒「下载完即用」在这一格是真的）
  {
    const expectedSha =
      '36659f7523af90b41a32be885049e79577d3bf6e5e277a71764c55ac0c9b23bd';
    if ((sources.melFilters || '').toLowerCase() !== expectedSha) {
      add('N8', 'neuron/src/asr/mel_filters.safetensors',
        '内嵌的 mel 滤波器组不是上游那份原件（sha256 不符）⇒ ⇒ 装出来的 whisper 用的不是同一组滤波器 ⇒ ⇒ 转写结果会悄悄变');
    }
    const missing = requireAll(sources.whisper || '', [
      'include_bytes!("mel_filters.safetensors")',
      'EMBEDDED_MEL_FILTERS',
      'Self::load_mel_safetensors_bytes(EMBEDDED_MEL_FILTERS, num_mel_bins)',
    ]);
    if (missing.length > 0) {
      add('N8', 'neuron/src/asr/whisper.rs',
        'mel 滤波器组没有内嵌兜底（缺：' + missing.join('、') + '）⇒ ⇒「拉完模型」之后还要手动补一个文件 ⇒ ⇒「下载完即用」是假的');
    }
  }

  // N9 —— **「下载计划」层**：总量 ＋ 整文件跳过 ＋ 半截续传 ＋ 递归树
  //       —— 百分比算得出来的**前提**（分母必须是「真要下的那些字节」）。
  {
    const missingPlan = requireAll(plan, [
      'pub struct DownloadPlan',
      'pub fn total_bytes',
      'pub fn filter_preferred',
      'pub async fn execute_plan',
      'pub async fn is_complete',
      'part_path_for',
    ]);
    if (missingPlan.length > 0) {
      add('N9', 'neuron/src/models/plan.rs',
        '「下载计划」层不在了（缺：' + missingPlan.join('、') + '）⇒ ⇒ 总量/跳过/续传又散回各源 ⇒ ⇒ 两条源腿行为不一致（一条有百分比、一条没有）');
    }
    const missingHfPlan = requireAll(huggingface, [
      'super::plan::execute_plan(',
      // ⚠️ **LFS 文件的字节数在 `lfs.size`**（`size` 是指针文件的大小，
      // 约 134 字节）⇒ ⇒ 只读 `size` ⇒ 一个 4 GB 权重被记成 134 字节
      // ⇒ ⇒ 百分比瞬间「100%」。
      'entry["lfs"]["size"]',
      // ⚠️ **递归树** —— `recursive=false` ⇒ 嵌套权重压根不在清单里。
      'recursive=true',
    ]);
    if (missingHfPlan.length > 0) {
      add('N9', 'neuron/src/models/huggingface.rs',
        'HuggingFace 腿没走计划层 / 没取 LFS 尺寸 / 没递归（缺：' + missingHfPlan.join('、') + '）⇒ ⇒ 这条腿算不出百分比，且嵌套权重不下');
    }
    const missingMsPlan = requireAll(modelscope, [
      'super::plan::execute_plan(',
    ]);
    if (missingMsPlan.length > 0) {
      add('N9', 'neuron/src/models/modelscope.rs',
        'ModelScope 腿不再走计划层 ⇒ ⇒ 两条源腿的跳过/续传/进度口径开始分叉');
    }
  }

  // N10 —— **百分比**：服务端算 ＋ 两端都显示（且**算不出就不显示**）。
  {
    const missingServer = requireAll(handlers, [
      '"percent": job.percent()',
    ]);
    if (missingServer.length > 0) {
      add('N10', 'neuron/src/models/handlers.rs',
        '任务面不再露 percent ⇒ ⇒ 客户端得自己猜分母 ⇒ ⇒ 百分比时有时无');
    }
    const missingJobPercent = requireAll(jobFile, [
      'pub fn percent(',
    ]);
    if (missingJobPercent.length > 0) {
      add('N10', 'neuron/src/models/job.rs',
        '任务上不再有 percent() ⇒ ⇒ 服务端算不出百分比');
    }
    const missingMobileParse = requireAll(mobileClient, [
      "json['percent'] as num?",
    ]);
    if (missingMobileParse.length > 0) {
      add('N10', 'shadow-mobile/lib/services/encephalon/encephalon_client.dart',
        '客户端不再解析 percent ⇒ ⇒ 移动端看不到百分比');
    }
    const missingMobileShow = requireAll(mobileSheet, [
      'j.percentLabel',
    ]);
    if (missingMobileShow.length > 0) {
      add('N10', 'shadow-mobile/lib/widgets/models/neuron_download_sheet.dart',
        '下载抽屉不显示百分比 ⇒ ⇒ 用户只看见一根不知道走到哪的条');
    }
    // ⚠️ 桌面任务卡那一格的「显示」判据**搬去 N13**（2026-12-06）——
    // 显示口径不再住在卡片里（住在 `lib/pullPercent.ts`）⇒ ⇒ 在这一条里
    // 判它＝判「卡片自带一份公式」⇒ ⇒ 与真相无关。
    const missingDesktopType = requireAll(desktopClient, [
      'percent?: number;',
    ]);
    if (missingDesktopType.length > 0) {
      add('N10', 'shadow-desktop/src/lib/encephalonClient.ts',
        '桌面端任务类型里没有 percent ⇒ ⇒ 服务端给了也接不住');
    }
  }

  // N11 —— **后台下载**：进程被杀也能续 ＋ 下载期间前台服务保活（通知带
  //       百分比）⇒ ⇒ 「切出去一会儿回来，下载不动了」这一格被治。
  {
    const missingStore = requireAll(jobsStore, [
      'pub struct PendingJob',
      'pub fn load(',
      'pub fn save(',
    ]);
    if (missingStore.length > 0) {
      add('N11', 'neuron/src/models/jobs_store.rs',
        '「未完成任务表」不在了（缺：' + missingStore.join('、') + '）⇒ ⇒ 进程被杀 ⇒ ⇒ 任务连同进度一起消失 ⇒ ⇒ 没人去发起那一次续传');
    }
    const missingResume = requireAll(pullerPlan, [
      'pub fn resume_pending(',
    ]);
    if (missingResume.length > 0) {
      add('N11', 'neuron/src/models/puller.rs',
        '启动续跑不在了 ⇒ ⇒ 表里的未完成任务没人接手');
    }
    const missingKeepAlive = requireAll(mobilePullProvider, [
      'ensureAliveForDownload(',
      'releaseAfterDownload(',
    ]);
    if (missingKeepAlive.length > 0) {
      add('N11', 'shadow-mobile/lib/providers/neuron_pull_provider.dart',
        '下载期间不拉起前台服务（缺：' + missingKeepAlive.join('、') + '）⇒ ⇒ App 退到后台被系统杀掉 ⇒ ⇒ 下载停在半路');
    }
    const missingNotice = requireAll(mobileBackgroundService, [
      'showDownloadNotice(',
    ]);
    if (missingNotice.length > 0) {
      add('N11', 'shadow-mobile/lib/services/background/background_run_service.dart',
        '前台服务没有「下载通知」这一格 ⇒ ⇒ 保活时通知不显示下载进度');
    }
    const missingRelease = requireAll(mobileBackgroundProvider, [
      'ensureAliveForDownload(',
      'releaseAfterDownload(',
    ]);
    if (missingRelease.length > 0) {
      add('N11', 'shadow-mobile/lib/services/background/background_run_provider.dart',
        '常驻 notifier 没有下载保活入口 ⇒ ⇒ 前台服务不是唯一写入口 ⇒ ⇒ 状态会漂');
    }
    const missingL10n = requireAll(mobileArbZh, [
      '"modelDownloadRunningTitle"',
    ]);
    if (missingL10n.length > 0) {
      add('N11', 'shadow-mobile/lib/l10n/app_zh.arb',
        '没有「正在下载模型」这句文案 ⇒ ⇒ 通知只能显示裸百分比');
    }
  }

  // N12 —— **CLI 那条腿也走计划层**（2026-12-06「CLI 腿接计划层」那一刀）
  //
  // ⚠️ **为什么这一条值钱**（这一刀实测出来的）：新版 `hf` CLI 的进度行是
  // `Fetching 10 files: 100%|██| 10/10` ⇒ ⇒ 那个 `10` 是**文件数**不是字节数
  // ⇒ ⇒ 旧解析把它当分母 ⇒ ⇒ **桌面端的百分比是假数据**（要么 0% 要么
  // 100%）⇒ ⇒ 而且 CLI 腿**不过滤权重** ⇒ ⇒ 同仓的替代格式全被拖下来
  // ⇒ ⇒ **4.5 倍带宽**。
  //
  // ⇒ ⇒ 所以 CLI 腿的**分母＝计划总量**、**分子＝盘上事实**（`cli_on_disk_bytes`）
  // ⇒ ⇒ 且 CLI 自报的那行进度**只当噪音**（负控）。
  {
    const missingPlanDisk = requireAll(plan, [
      'pub fn paths(',
      'pub async fn cli_on_disk_bytes(',
      'pub async fn incomplete_bytes_now(',
    ]);
    if (missingPlanDisk.length > 0) {
      add('N12', 'neuron/src/models/plan.rs',
        '计划层不再提供 CLI 腿的盘上口径（缺：' + missingPlanDisk.join('、') + '）⇒ ⇒ CLI 腿的百分比没有分子（要么恒 0，要么假 100%）');
    }
    for (const [src, label, where] of [
      [huggingface, 'HuggingFace 腿', 'neuron/src/models/huggingface.rs'],
      [modelscope, 'ModelScope 腿', 'neuron/src/models/modelscope.rs'],
    ]) {
      const missingCli = requireAll(src, [
        'fn cli_supports_file_args(',
        'fn fetch_plan(',
      ]);
      if (missingCli.length > 0) {
        add('N12', where,
          label + '不走计划层（缺：' + missingCli.join('、') + '）⇒ ⇒ CLI 腿与 HTTP 腿不是同一把尺 ⇒ ⇒ 两端百分比对不上');
      }
      // ⚠️ **负控**：CLI 自报的那行进度**不许**再当进度用（那是文件数）。
      const cliLeg = stripComments(
        between(src, 'async fn download_via_cli(', 'async fn download_via_http('),
      );
      if (hits(cliLeg, 'parse_hf_progress_line') > 0 || hits(cliLeg, 'parse_progress_line') > 0) {
        add('N12', where,
          label + '又用 CLI 自报的进度行算进度（那是**文件数**不是字节数）⇒ ⇒ 百分比是假数据');
      }
      const missingLeg = requireAll(cliLeg, [
        'cli_on_disk_bytes(',
        'incomplete_bytes_now(',
        'plan.paths()',
      ]);
      if (missingLeg.length > 0) {
        add('N12', where,
          label + '的 CLI 腿不按盘上事实算进度（缺：' + missingLeg.join('、') + '）⇒ ⇒ 百分比与实际下载量脱节');
      }
    }
  }

  // N13 —— **桌面端百分比一把尺**（2026-12-06「桌面三处各算各的」那一刀）
  //
  // ⚠️ **为什么这是形状而不是渲染** —— 三处任务行（模型页表格／模型卡／
  // 本机引擎面板）此前**各写各的公式** ⇒ ⇒ 同一份任务在两个面板上显示的
  // 数字不一样 ⇒ ⇒ 用户看见的是「两个面板在吵」⇒ ⇒ 编译期抓不到。
  {
    const missingLib = requireAll(desktopPullLib, [
      'export function pullPercent(',
      'job.percent != null',
      'return undefined;',
    ]);
    if (missingLib.length > 0) {
      add('N13', 'shadow-desktop/src/lib/pullPercent.ts',
        '桌面端的百分比口径不在 lib 里（缺：' + missingLib.join('、') + '）⇒ ⇒ 三处任务行只能各写各的 ⇒ ⇒ 迟早漂');
    }
    // ⚠️ **2026-12-18 拆三页那一刀** —— 旧「模型页表格」与「本机引擎面板」
    // 都退场了 ⇒ ⇒ 桌面端**只剩一份任务行**（模型卡里的那份）⇒ ⇒ 判据
    // 从「三个消费方都从 lib 取」改成「**只有那一份**，且页面复用它」。
    for (const [src, label, where] of [
      [desktopCard, '任务行本体（模型卡）', 'shadow-desktop/src/components/models/NeuronCatalogCard.tsx'],
    ]) {
      const missingUse = requireAll(src, [
        'lib/pullPercent',
        'pullPercent(',
      ]);
      if (missingUse.length > 0) {
        add('N13', where,
          label + '不从 lib/pullPercent 取口径（缺：' + missingUse.join('、') + '）⇒ ⇒ 这一处的百分比与别处不是一个数');
      }
      // ⚠️ **负控**：消费方**不许**再自带公式（自带 ⇒ 两份口径 ⇒ 迟早漂）。
      if (hits(stripComments(src), 'Math.round((job.bytes_downloaded / job.total_bytes) * 100)') > 0) {
        add('N13', where,
          label + '又自己算了一遍百分比 ⇒ ⇒ 两份口径 ⇒ 迟早漂');
      }
    }
    // ⚠️ **渲染任务行的页面不许自己画一行** ⇒ ⇒ 必须复用那份任务行。
    {
      const missingRow = requireAll(desktopPage, ['NeuronCatalogCard', 'PullJobRow']);
      if (missingRow.length > 0) {
        add('N13', 'shadow-desktop/src/pages/LocalModelsPage.tsx',
          '本地模型页没有复用那份任务行（缺：' + missingRow.join('、') + '）⇒ ⇒ 任务行会有两份 ⇒ ⇒ 进度与失败分型在两处漂');
      }
      if (hits(stripComments(desktopPage), 'Math.round((job.bytes_downloaded / job.total_bytes) * 100)') > 0) {
        add('N13', 'shadow-desktop/src/pages/LocalModelsPage.tsx',
          '本地模型页又自己算了一遍百分比 ⇒ ⇒ 两份口径 ⇒ 迟早漂');
      }
    }
  }

  // N14 —— **通知点回 App**（2026-12-06「通知点不进下载面」那一刀）
  //
  // ⚠️ **两档都要在** —— 冷启动（App 进程不在了 ⇒ ⇒ 系统用启动 Intent
  // 里的 "route" extra 起 App）靠 `initialLocation` 认；App 还活着
  // ⇒ ⇒ 系统走 onNewIntent ⇒ ⇒ 引擎推 pushRouteInformation ⇒ ⇒ 那条
  // 是引擎／go_router 的活（这里只钉「通知里带了落点」）。
  {
    const missingRoute = requireAll(mobileBackgroundService, [
      'notificationInitialRoute: initialRoute',
    ]);
    if (missingRoute.length > 0) {
      add('N14', 'shadow-mobile/lib/services/background/background_run_service.dart',
        '下载通知不带初始路由（缺：' + missingRoute.join('、') + '）⇒ ⇒ 点通知只会把 App 拉起来停在首页');
    }
    // ⚠️ **起服务与更新通知两处都要带** —— 只带一处 ⇒ ⇒ 另一条通知点了不动。
    if (hits(mobileBackgroundService, 'notificationInitialRoute: initialRoute') < 2) {
      add('N14', 'shadow-mobile/lib/services/background/background_run_service.dart',
        '只有一处通知带落点（起服务／更新通知）⇒ ⇒ 另一条通知点了还是停在首页');
    }
    const missingRouter = requireAll(mobileRouter, [
      'kNotificationEntryRoutes',
      'resolveInitialLocation(',
      'readPlatformInitialRoute()',
      'defaultRouteName',
      'initialLocation: resolveInitialLocation(',
    ]);
    if (missingRouter.length > 0) {
      add('N14', 'shadow-mobile/lib/router/app_router.dart',
        '冷启动不认平台的初始路由（缺：' + missingRouter.join('、') + '）⇒ ⇒ 通知点回来 App 起来还是停在对话页');
    }
    const missingEntry = requireAll(mobilePullProvider, [
      'initialRoute: AppRoutes.models',
    ]);
    if (missingEntry.length > 0) {
      add('N14', 'shadow-mobile/lib/providers/neuron_pull_provider.dart',
        '下载通知没有把落点交上去 ⇒ ⇒ 点通知进不了本地模型页（下载面所在的那一页）');
    }
  }

  // N15 —— **默认顺序：自己的 HTTP 腿先**（2026-12-06「不使用 CLI 不行吗」）
  //
  // ⚠️ **为什么这一条值钱**：CLI 那条腿换来的三样东西都有代价 ——
  // ❶ 取消**装样子**（子进程杀不掉 ⇒ 用户点了取消还在拉）；❷ 进度是**文件数**
  // （不是字节数 ⇒ 百分比是假的）；❸ 依赖**用户装了什么**（同一份代码在两种
  // 机器上走两条腿 ⇒ 行为不一致）。⇒ ⇒ 默认必须是我们自己的腿；CLI 只兜底
  // （它仍有 ETag 校验与多线程，门控／Xet 仓库也更稳）。
  //
  // ⚠️ 判据是**顺序**（形状），不是「有没有 CLI」 —— 兜底那一段要留着。
  {
    for (const [src, label, where] of [
      [huggingface, 'HuggingFace 腿', 'neuron/src/models/huggingface.rs'],
      [modelscope, 'ModelScope 腿', 'neuron/src/models/modelscope.rs'],
    ]) {
      // 只看 `download` / `download_filtered` 这两个入口（它们决定顺序）。
      const entries = ['async fn download(', 'async fn download_filtered('].map((marker) =>
        stripComments(between(src, marker, 'async fn download_via_cli(')),
      );
      const decided = entries.filter((body) => body.trim().length > 0);
      if (decided.length === 0) {
        add('N15', where, label + '找不到下载入口（download／download_filtered）⇒ ⇒ 顺序判不了');
        continue;
      }
      for (const body of decided) {
        const httpAt = body.indexOf('download_via_http(');
        const cliAt = body.indexOf('download_via_cli(');
        if (httpAt < 0) {
          add('N15', where, label + '的入口不再走自己的 HTTP 腿 ⇒ ⇒ 取消与进度又回不到真话');
          continue;
        }
        if (cliAt >= 0 && cliAt < httpAt) {
          add('N15', where, label + '又先走 CLI（HTTP 被挪到后面）⇒ ⇒ 取消装样子／进度是文件数／依赖用户装了什么');
        }
      }
      // ⚠️ 负控：两条腿都失败时**不许只报一句话**（只报后一句＝掩盖真原因）。
      const entryAll = stripComments(between(src, 'async fn download(', 'async fn download_via_http('));
      if (entryAll.includes('download_via_cli(') && !entryAll.includes('http_err')) {
        add('N15', where, label + '的兜底把 HTTP 的错误吞了（只报 CLI 那句）⇒ ⇒ 真原因没人看得见');
      }
    }
  }

  return findings;
}

// ---------------------------------------------------------------------------
// 源读取（真文件；两个布局都认 —— 兄弟仓在 shadow 外或被 checkout 进来）
// ---------------------------------------------------------------------------

function readSource(paths) {
  for (const p of paths) {
    if (existsSync(p)) {
      try {
        return { src: readFileSync(p, 'utf8'), path: p };
      } catch {
        // 读不动 ⇒ 按缺失处理（exit 2）。
      }
    }
  }
  return { src: null, path: paths[0] };
}

/**
 * 二进制源 —— 只读它的 **sha256**（不读文本）⇒ ⇒ 内嵌权重那种「非文本」
 * 的文件也能进闸。
 *
 * ⚠️ **读不到 ⇒ ⇒ 报「缺失」而不是「判不了」** ⇒ ⇒ 闸会**判红**
 * （⇒ ⇒ 「内嵌副本没了」是一个**真缺陷**，不是一个「环境不齐」）。
 */
function readBinarySource(paths) {
  for (const p of paths) {
    if (existsSync(p)) {
      try {
        return { src: createHash('sha256').update(readFileSync(p)).digest('hex'), path: p };
      } catch {
        // 读不动 ⇒ 按缺失处理（下面的判据会判红）。
      }
    }
  }
  return { src: '<missing>', path: paths[0] };
}

function collectSources() {
  const neuron = sibling(REPO_ROOT, 'neuron');
  // ⚠️ 2026-12-12（端脑并入大脑仓）：端脑与大脑**同一个仓** ⇒ ⇒ 只留一份
  //    （此前两行同名 ⇒ ⇒ 语法都过不去）。
  const encephalon = sibling(REPO_ROOT, 'encephalon');
  const n = (...p) => [join(neuron, ...p), join(REPO_ROOT, 'neuron', ...p)];
  const t = (...p) => [join(encephalon, ...p), join(REPO_ROOT, 'encephalon', ...p)];
  const e = (...p) => [join(encephalon, ...p), join(REPO_ROOT, 'encephalon', ...p)];
  const s = (...p) => [join(REPO_ROOT, ...p)];

  return {
    catalog: readSource(n('src', 'models', 'catalog.rs')),
    // ⚠️ `SupportedModel`／`ModelSource`／`SOURCE_PRIORITY` 自 2026-12-06 起住这里
    supported: readSource(n('src', 'models', 'supported.rs')),
    handlers: readSource(n('src', 'models', 'handlers.rs')),
    resumable: readSource(n('src', 'models', 'resumable.rs')),
    plan: readSource(n('src', 'models', 'plan.rs')),
    jobsStore: readSource(n('src', 'models', 'jobs_store.rs')),
    job: readSource(n('src', 'models', 'job.rs')),
    pullerPlan: readSource(n('src', 'models', 'puller.rs')),
    modelscope: readSource(n('src', 'models', 'modelscope.rs')),
    huggingface: readSource(n('src', 'models', 'huggingface.rs')),
    puller: readSource(n('src', 'models', 'puller.rs')),
    config: readSource(n('src', 'config.rs')),
    llmRegistry: readSource(n('src', 'llm', 'registry.rs')),
    teleEmbed: readSource(t('src', 'neuron_embed.rs')),
    encEmbedded: readSource(e('src', 'embedded.rs')),
    encMobile: readSource(e('src', 'mobile', 'mod.rs')),
    desktopLib: readSource(s('shadow-desktop', 'src-tauri', 'src', 'lib.rs')),
    mobileClient: readSource(s('shadow-mobile', 'lib', 'services', 'encephalon', 'encephalon_client.dart')),
    mobileSheet: readSource(s('shadow-mobile', 'lib', 'widgets', 'models', 'neuron_download_sheet.dart')),
    mobilePullProvider: readSource(s('shadow-mobile', 'lib', 'providers', 'neuron_pull_provider.dart')),
    mobileBackgroundService: readSource(s('shadow-mobile', 'lib', 'services', 'background', 'background_run_service.dart')),
    mobileBackgroundProvider: readSource(s('shadow-mobile', 'lib', 'services', 'background', 'background_run_provider.dart')),
    mobileArbZh: readSource(s('shadow-mobile', 'lib', 'l10n', 'app_zh.arb')),
    desktopCard: readSource(s('shadow-desktop', 'src', 'components', 'models', 'NeuronCatalogCard.tsx')),
    desktopClient: readSource(s('shadow-desktop', 'src', 'lib', 'encephalonClient.ts')),
    desktopPullLib: readSource(s('shadow-desktop', 'src', 'lib', 'pullPercent.ts')),
    desktopPage: readSource(s('shadow-desktop', 'src', 'pages', 'LocalModelsPage.tsx')),
    mobileRouter: readSource(s('shadow-mobile', 'lib', 'router', 'app_router.dart')),
    whisper: readSource(n('src', 'asr', 'whisper.rs')),
    melFilters: readBinarySource(n('src', 'asr', 'mel_filters.safetensors')),
  };
}

// ---------------------------------------------------------------------------
// 自检（合成夹具 ＋ 逐条变异）
// ---------------------------------------------------------------------------

function compliantFixture() {
  return {
    supported: '',
    catalog: [
      'pub const LEGACY_MODEL_IDS: &[&str] = &["qwen2.5-0.5b", "qwen2.5-1.5b"];',
      'pub fn is_legacy_model(id: &str) -> bool { LEGACY_MODEL_IDS.contains(&id) }',
      'pub struct CatalogEntry { pub id: String, pub recommended: bool }',
      'recommended: !is_legacy_model(s.id),',
      'const SOURCE_PRIORITY: &[&str] = &["modelscope", "hf-mirror", "huggingface"];',
      'entry.sources.sort_by_key(|s| position);',
      'fn source_rank(source_id: &str) -> usize {',
      'entry.default_repo = Some(first.reference.clone());',
    ].join(NL),
    handlers: [
      '"recommended": e.recommended,',
      '"percent": job.percent(),',
    ].join(NL),
    resumable: [
      'req.header(reqwest::header::RANGE, format!("bytes={offset}-"));',
      'headers().get(reqwest::header::CONTENT_RANGE)',
      'const MAX_STALLED_ATTEMPTS: u32 = 8;',
      'const MAX_TOTAL_ATTEMPTS: u32 = 100;',
      'let mut stream = file_resp.bytes_stream();',
    ].join(NL),
    modelscope: [
      'super::plan::execute_plan(&client, &plan, dest_dir, |f| url, &tx, "neuron/ms", &cancel).await?;',
      'async fn download(&self, reference: &ParsedReference) -> Result<(), String> {',
      '    match self.download_via_http(reference, dest_dir, tx, &[], cancel).await {',
      '        Ok(()) => Ok(()),',
      '        Err(http_err) => { drop(http_err); self.download_via_cli(reference, dest_dir, tx, cancel, &[]).await }',
      '    }',
      '}',
      'fn cli_supports_file_args(cli: &Path) -> bool {',
      'fn fetch_plan(&self, reference: &ParsedReference, preferred_weights: &[&str]) -> Result<(DownloadPlan, reqwest::Client), String> {',
      'async fn download_via_cli(&self, reference: &ParsedReference, dest_dir: &Path) -> Result<(), String> {',
      'let baseline = crate::models::plan::disk::incomplete_bytes_now(dest_dir).await;',
      'let (done, partial) = crate::models::plan::disk::cli_on_disk_bytes(&plan, dest_dir, baseline).await;',
      'for path in plan.paths() { cmd.arg(path); }',
      '}',
      'async fn download_via_http(&self, reference: &ParsedReference) -> Result<(), String> {',
    ].join(NL),
    huggingface: [
      'super::plan::execute_plan(&client, &plan, dest_dir, |f| url, &tx, "neuron/hf", &cancel).await?;',
      'let size = entry["lfs"]["size"].as_u64().or_else(|| entry["size"].as_u64()).unwrap_or(0);',
      'let tree_url = format!("{}/models/{}/tree/{}?recursive=true", api_base, model_id, revision);',
      'async fn download(&self, reference: &ParsedReference) -> Result<(), String> {',
      '    match self.download_via_http(reference, dest_dir, tx, &[], cancel).await {',
      '        Ok(()) => Ok(()),',
      '        Err(http_err) => { drop(http_err); self.download_via_cli(reference, dest_dir, tx, cancel, &[]).await }',
      '    }',
      '}',
      'fn cli_supports_file_args(cli: &Path) -> bool {',
      'fn fetch_plan(&self, reference: &ParsedReference, preferred_weights: &[&str]) -> Result<DownloadPlan, String> {',
      'async fn download_via_cli(&self, reference: &ParsedReference, dest_dir: &Path) -> Result<(), String> {',
      'let baseline = crate::models::plan::disk::incomplete_bytes_now(dest_dir).await;',
      'let (done, partial) = crate::models::plan::disk::cli_on_disk_bytes(&plan, dest_dir, baseline).await;',
      'for path in plan.paths() { cmd.arg(path); }',
      '}',
      'async fn download_via_http(&self, reference: &ParsedReference) -> Result<(), String> {',
    ].join(NL),
    plan: [
      'pub struct DownloadPlan {',
      'pub fn total_bytes(&self) -> u64',
      'pub fn filter_preferred(&self, preferred: &[&str]) -> DownloadPlan',
      'pub async fn execute_plan<F>(',
      'pub async fn is_complete(dest: &Path, size: u64) -> bool',
      'use super::super::resumable::part_path_for;',
      'super::resumable::fetch_file_resumable(',
      'pub fn paths(&self) -> Vec<&str>',
      'pub async fn cli_on_disk_bytes(',
      'pub async fn incomplete_bytes_now(',
    ].join(NL),
    jobsStore: [
      'pub struct PendingJob {',
      'pub fn load(&self) -> Vec<PendingJob>',
      'pub fn save(&self, jobs: &[PendingJob]) -> std::io::Result<()>',
    ].join(NL),
    job: 'pub fn percent(&self) -> Option<f64>',
    pullerPlan: 'pub fn resume_pending(&self) -> usize',
    puller: [
      'let (new_status, new_error) = match result {',
      'Ok(()) => (JobStatus::Completed, None),',
      'Err(e) => (JobStatus::Failed, Some(e)),',
      '};',
      'if let Some(j) = jobs.lock().unwrap().get_mut(&id_for_task) {',
      'j.status = new_status;',
    ].join(NL),
    config: [
      'pub fn with_model_dirs(mut self, dirs: Vec<PathBuf>) -> Self {',
      'self.model_dirs = dirs;',
      'self',
      '}',
    ].join(NL),
    llmRegistry: [
      'if !self.is_registered(model_id)',
      '&& let Err(e) = self.try_register_downloaded(model_id) {',
      '}',
      '#[cfg(feature = "candle")]',
      'fn try_register_downloaded(&self, model_id: &str) -> Result<(), String> {',
    ].join(NL),
    teleEmbed: [
      'pub async fn start_neuron_router_only_with_model_dir(model_dir: std::path::PathBuf) -> Result<NeuronEmbed, String> {',
      'with_model_dirs(vec![model_dir]),',
    ].join(NL),
    encEmbedded: [
      'pub model_dir: Option<std::path::PathBuf>,',
      'start_neuron_router_only_with_model_dir(dir.clone())',
    ].join(NL),
    encMobile: 'model_dir: data_dir.map(|d| std::path::PathBuf::from(format!("{d}/models"))),',
    desktopLib: 'model_dir: None,',
    mobileClient: [
      "recommended: json['recommended'] as bool? ?? true,",
      "engineImpl: json['engine_impl'] as String? ?? '',",
      "source: json['source'] as String? ?? '',",
      "percent: (json['percent'] as num?)?.toDouble(),",
    ].join(NL),
    mobileSheet: [
      "title: Text(l10n.providersDownloadLegacy(legacy.length)),",
      'ExpansionTile(',
      'if (entry.engineImpl.isNotEmpty)',
      'if ((j.error ?? \'\').isNotEmpty)',
      'j.percentLabel ?? downloadingLabel,',
    ].join(NL),
    mobilePullProvider: [
      'ensureAliveForDownload(',
      'releaseAfterDownload(',
      'initialRoute: AppRoutes.models',
    ].join(NL),
    mobileBackgroundService: [
      'showDownloadNotice({ required String title, required String text, String? initialRoute })',
      'notificationInitialRoute: initialRoute,',
      'notificationInitialRoute: initialRoute,',
    ].join(NL),
    mobileBackgroundProvider: [
      'ensureAliveForDownload(',
      'releaseAfterDownload(',
    ].join(NL),
    mobileArbZh: '\"modelDownloadRunningTitle\": \"正在下载模型\",',
    desktopClient: 'percent?: number;',
    desktopPullLib: [
      'export function pullPercent(job: PullPercentInput): number | undefined {',
      'if (job.percent != null) return clamp(job.percent);',
      'return undefined;',
    ].join(NL),
    desktopPage: [
      "import { PullJobRow } from '../components/models/NeuronCatalogCard';",
      'const pct = pullPercent(job);',
    ].join(NL),
    desktopCard: [
      "import { pullPercent } from '../../lib/pullPercent';",
      'const pct = pullPercent(job);',
    ].join(NL),
    mobileRouter: [
      'const Set<String> kNotificationEntryRoutes = <String>{',
      'String resolveInitialLocation(',
      'String readPlatformInitialRoute() {',
      'WidgetsBinding.instance.platformDispatcher.defaultRouteName;',
      'initialLocation: resolveInitialLocation(',
    ].join(NL),
    whisper: [
      'const EMBEDDED_MEL_FILTERS: &[u8] = include_bytes!("mel_filters.safetensors");',
      'Self::load_mel_safetensors_bytes(EMBEDDED_MEL_FILTERS, num_mel_bins)',
    ].join(NL),
    melFilters:
      '36659f7523af90b41a32be885049e79577d3bf6e5e277a71764c55ac0c9b23bd',
  };
}

export function selfTest() {
  const results = [];
  const check = (name, fn) => {
    try {
      fn();
      results.push({ name, ok: true });
    } catch (e) {
      results.push({ name, ok: false, error: e.message });
    }
  };
  const assertEq = (a, b, msg) => {
    if (a !== b) throw new Error(`${msg}：期望 ${b}，实际 ${a}`);
  };
  const rulesOf = (sources) => [...new Set(evaluate(sources).map((f) => f.rule))];

  const base = compliantFixture();

  check('合规夹具全绿', () => {
    assertEq(evaluate(base).length, 0, '合规夹具不该有红');
  });

  const mutations = [
    ['N1', (s) => ({ ...s, catalog: s.catalog.replace('entry.default_repo = Some(first.reference.clone());', '') })],
    ['N1', (s) => ({ ...s, handlers: s.handlers.replace('"recommended": e.recommended,', '') })],
    ['N2', (s) => ({ ...s, catalog: s.catalog.replace('pub const LEGACY_MODEL_IDS', 'pub const LEGACY_IDS') })],
    ['N3', (s) => ({ ...s, modelscope: s.modelscope + NL + 'let bytes = resp.bytes().await;' })],
    ['N3', (s) => ({ ...s, huggingface: s.huggingface + NL + 'req.header(reqwest::header::RANGE, "bytes=0-");' })],
    ['N3', (s) => ({ ...s, plan: s.plan.replace('super::resumable::fetch_file_resumable(', 'own::fetch(') })],
    ['N4', (s) => ({ ...s, puller: s.puller.replace('Err(e) => (JobStatus::Failed, Some(e)),', 'Err(e) => (JobStatus::Failed, Some(e)), let _ = tokio::fs::remove_dir_all(&dest_dir).await;') })],
    ['N5', (s) => ({ ...s, encMobile: s.encMobile.replace('model_dir: data_dir.map(', 'model_dir: None, // data_dir.map') })],
    ['N6', (s) => ({ ...s, llmRegistry: s.llmRegistry.replace('self.try_register_downloaded(model_id)', 'self.try_register_downloaded("x")') })],
    ['N7', (s) => ({ ...s, mobileSheet: s.mobileSheet.replace('j.error', 'jobFailure') })],
    ['N8', (s) => ({ ...s, melFilters: 'deadbeef' })],
    ['N9', (s) => ({ ...s, plan: s.plan.replace('pub fn total_bytes', 'pub fn total') })],
    ['N10', (s) => ({ ...s, handlers: s.handlers.replace('\"percent\": job.percent(),', '') })],
    ['N11', (s) => ({ ...s, pullerPlan: s.pullerPlan.replace('pub fn resume_pending(', 'pub fn nope(') })],
    // ⚠️ N12 —— CLI 腿的三族变异：盘上口径掉了／负控（又用 CLI 自报的行）。
    ['N12', (s) => ({ ...s, huggingface: s.huggingface.replace('cli_on_disk_bytes(', 'x(') })],
    ['N12', (s) => ({ ...s, modelscope: s.modelscope.replace('for path in plan.paths() { cmd.arg(path); }', 'if let Some(p) = parse_progress_line(&line) { let _ = p; } for path in plan.paths() { cmd.arg(path); }') })],
    // ⚠️ N13 —— 一把尺：实现掉了／负控（消费方自带公式）。
    ['N13', (s) => ({ ...s, desktopPullLib: s.desktopPullLib.replace('export function pullPercent(', 'export function pct(') })],
    ['N13', (s) => ({ ...s, desktopCard: s.desktopCard + NL + 'const pct = Math.round((job.bytes_downloaded / job.total_bytes) * 100);' })],
    // ⚠️ N14 —— 通知落点：冷启动不认／带得不全。
    ['N14', (s) => ({ ...s, mobileRouter: s.mobileRouter.replace('initialLocation: resolveInitialLocation(', 'initialLocation: AppRoutes.chat, // ') })],
    ['N14', (s) => ({ ...s, mobileBackgroundService: s.mobileBackgroundService.replace('notificationInitialRoute: initialRoute,', '', 1) })],
    // ⚠️ N15 —— 默认顺序：又先走 CLI（HTTP 挪到后面）。
    ['N15', (s) => ({
      ...s,
      huggingface: s.huggingface.replace(
        '    match self.download_via_http(reference, dest_dir, tx, &[], cancel).await {',
        '    match self.download_via_cli(reference, dest_dir, tx, cancel, &[]).await {',
      ),
    })],
    // ⚠️ N15 —— 兜底把 HTTP 那句吞了（只报 CLI 的错误）。
    ['N15', (s) => ({
      ...s,
      modelscope: s.modelscope.replaceAll('http_err', 'ignored_err'),
    })],
  ];
  for (const [rule, mutate] of mutations) {
    check(`变异 → 恰好 ${rule} 一条红`, () => {
      const reds = rulesOf(mutate(base));
      assertEq(reds.length, 1, `变异应当只红一条判据，实际红了：${reds.join('、')}`);
      assertEq(reds[0], rule, '红的判据不对');
    });
  }

  check('判据条数与 RULE_COUNT 一致（尺子自己也要被量）', () => {
    assertEq(RULE_COUNT, 15, 'RULE_COUNT');
    // N1 有两处落点（catalog ＋ handlers）—— 变异覆盖了两者。
    assertEq(mutations.filter(([r]) => r === 'N1').length, 2, 'N1 的变异道数');
    // N9–N15 各有**至少一道**变异（否则那些判据可能压根没被量过）。
    for (const rule of ['N9', 'N10', 'N11', 'N12', 'N13', 'N14', 'N15']) {
      assertEq(
        mutations.filter(([r]) => r === rule).length >= 1 ? 1 : 0,
        1,
        `${rule} 至少要有一道变异（不然那条判据没被量过）`,
      );
    }
  });

  return results;
}

// ---------------------------------------------------------------------------
// 主入口
// ---------------------------------------------------------------------------

function main() {
  if (process.argv.includes('--self-test')) {
    const results = selfTest();
    const passed = results.filter((r) => r.ok).length;
    for (const r of results) {
      console.log(`${r.ok ? 'ok' : 'FAIL'}  ${r.name}${r.ok ? '' : ' —— ' + r.error}`);
    }
    console.log(`self-test: ${passed}/${results.length}`);
    process.exit(passed === results.length ? 0 : 1);
  }

  const sources = collectSources();
  const unreadable = Object.entries(sources)
    .filter(([, v]) => v.src === null)
    .map(([k, v]) => `${k}(${v.path})`);
  if (unreadable.length > 0) {
    console.log(`UNJUDGEABLE —— 源没读全（≠ 没问题）：${unreadable.join('、')}`);
    process.exit(2);
  }

  const findings = evaluate(
    Object.fromEntries(Object.entries(sources).map(([k, v]) => [k, v.src])),
  );
  if (findings.length === 0) {
    console.log(`neuron-model-download gate: ${RULE_COUNT}/${RULE_COUNT} —— 绿`);
    process.exit(0);
  }
  for (const f of findings) {
    console.log(`[${f.rule}] ${f.file} —— ${f.detail}`);
  }
  console.log(`neuron-model-download gate: ${RULE_COUNT - new Set(findings.map((f) => f.rule)).size}/${RULE_COUNT} —— 红`);
  process.exit(1);
}

main();
