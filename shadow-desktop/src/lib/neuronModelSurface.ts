/**
 * **neuron 模型面** —— 两端客户端**唯一**的模型面词汇表。
 * ============================================================================
 *
 * ## 它是什么
 *
 * 「客户端不再自带静态清单、不再自己实现下载器／删除器」那一刀（2026-12-18）
 * ⇒ ⇒ 两端客户端要跟 neuron 说话 ⇒ ⇒ 就得有一层**共用的话**：
 *
 *   · **支持面**（`GET /v1/models/supported`）—— neuron 的引擎当前真能跑的
 *     模型（含「支持但下载不了」那一族：OCR 那种 `runtime_only_reason`，
 *     以及「明确不支持」那一族：`supported:false` ＋ `unsupported_reason`）。
 *   · **可得面**（`GET /v1/models/available`）—— 此刻真能下载或已经就绪的
 *     条目（`state: downloaded | downloadable`），每条带 `download.sources`
 *     ＋ `download.space_check`。
 *   · **源清单面**（`GET /v1/models/sources`）—— 每一枚模型的候选源（按
 *     优先级排 ＝ 回退顺序），带各自的 sha256。
 *   · **失败分型**（`failure_kind`）—— `insufficient_disk_space` /
 *     `network` / `verification` / `source_unavailable` / `other`。
 *   · **删除回执**（`outcome`）—— `deleted` / `not_installed` /
 *     `partial`。
 *
 * ## ⚠️ 为什么这些**必须**住在客户端的一份 lib 里
 *
 * ❶ **分型不许合并成一句话** —— 「空间不够」与「网络失败」在用户那里是
 *    **两件不同的事**（一个要腾盘、一个要换网）⇒ ⇒ 合成一句「下载失败」
 *    ⇒ ⇒ 用户不知道自己该干什么 ⇒ ⇒ 失败长得像成功。
 * ❷ **能力档不许靠客户端硬编码** —— neuron 的引擎族有 11 档（`llm` /
 *    `tts` / `asr` / `rerank` / `embedding` / `vision` / `decision` /
 *    `ocr` / `imagegen` / `vad` / `music`）⇒ ⇒ 客户端写死一份六档的 tab
 *    表 ⇒ ⇒ **另外五档被客户端藏起来了**（用户根本看不见那些模型存在）
 *    ⇒ ⇒ 这一格必须**从 neuron 的面派生**。
 * ❸ **两端同一把尺** —— 移动端 `lib/services/models/neuron_model_surface.dart`
 *    与本文件**逐字同源**（同一组词、同一套判读）⇒ ⇒ 两端不许各判各的
 *    （一端说「空间不够」、另一端说「失败」⇒ ⇒ 用户在手机上和桌面上
 *    看到的是两件事）。
 *
 * ## ⚠️ 这里的函数**不许**碰网络
 *
 * 纯函数 ⇒ ⇒ 可单测、可变异 ⇒ ⇒ 闸的探针喂合成夹具就行（不用起大脑）。
 * 真正发请求的那一层在 `lib/encephalonClient.ts` 的 `neuron` 命名空间里。
 */

/** neuron 的失败分型（`src/models/job.rs` 的 `FailureKind`，serde snake_case）。 */
export type NeuronFailureKind =
  | 'insufficient_disk_space'
  | 'network'
  | 'verification'
  | 'source_unavailable'
  | 'other';

/** **全部**分型 —— 闸要按这份清单逐枚判（漏一枚＝那一类失败没人说得清）。 */
export const NEURON_FAILURE_KINDS: readonly NeuronFailureKind[] = [
  'insufficient_disk_space',
  'network',
  'verification',
  'source_unavailable',
  'other',
];

/** 删除回执的三态（`src/models/removal.rs` 的 `RemovalOutcome`）。 */
export type NeuronRemovalOutcome = 'deleted' | 'not_installed' | 'partial';

/**
 * **失败分型 ⇒ 人话**。
 *
 * ⚠️ **翻译函数由调用方递进来**（`t`）—— 这样这些词条**真的**会被
 * `scripts/check-i18n-key-completeness.mjs` 扫到（它认的是字面量
 * `t('…')` 调用）⇒ ⇒ 两份词表缺一个键都会被那道闸逮到。
 *
 * ⚠️ **未知的分型不许吞** —— 返回**原词**（neuron 将来加了新分型，客户端
 * 不会把它悄悄说成「其他」）⇒ ⇒ 分型这一格永远说得清。
 *
 * ⚠️ **空 ＝ 服务端没分型** —— 返回空串（不是「其他」：没分型与「其他」
 * 是两件事）。
 */
export function neuronFailureKindLabel(
  kind: string | null | undefined,
  t: (key: string) => string,
): string {
  switch ((kind ?? '').trim()) {
    case 'insufficient_disk_space':
      return t('neuronFailure.insufficientDiskSpace');
    case 'network':
      return t('neuronFailure.network');
    case 'verification':
      return t('neuronFailure.verification');
    case 'source_unavailable':
      return t('neuronFailure.sourceUnavailable');
    case 'other':
      return t('neuronFailure.other');
    case '':
      return '';
    default:
      // ⚠️ 未知分型 ⇒ 原词透出（不许归成「其他」—— 那一格会说假话）。
      return (kind ?? '').trim();
  }
}

/**
 * **删除回执 ⇒ 人话**。
 *
 * ⚠️ **`not_installed` ＝ 幂等成功**（服务端原话：「本来就没装」不是错误）
 * ⇒ ⇒ 界面必须**说成功**（说成失败 ⇒ ⇒ 用户以为要重试 ⇒ ⇒ 重试也是
 * 同一个结果 ⇒ ⇒ 用户永远删不掉）。
 * ⚠️ **`partial` ＝ 部分删掉**（服务端回 500）⇒ ⇒ 界面要**说清楚**，
 * 不许说成「删掉了」。
 */
export function neuronRemovalOutcomeLabel(
  outcome: string | null | undefined,
  t: (key: string) => string,
): string {
  switch ((outcome ?? '').trim()) {
    case 'deleted':
      return t('neuronRemoval.deleted');
    case 'not_installed':
      return t('neuronRemoval.notInstalled');
    case 'partial':
      return t('neuronRemoval.partial');
    case '':
      return '';
    default:
      return (outcome ?? '').trim();
  }
}

/**
 * **一条目录/支持面条目 ⇒ 能力档词表**（`capabilities` ＋ `engine`）。
 *
 * ⚠️ **两份都收** —— 支持面的 `capabilities` 是 `[engine_str]`（一档一词），
 * 可得面同理 ⇒ ⇒ 收 `capabilities` 就够；**但**老面（`/v1/models`）的
 * 条目 `capabilities` 可能是**多词**（如 `['asr','speech']`）⇒ ⇒ 一并收
 * `engine` 兜底 ⇒ ⇒ 一枚模型永远不会因为「词表没写它」而消失。
 */
export function neuronCapabilityWords(
  entries: readonly { capabilities?: readonly string[]; engine?: string }[],
): string[] {
  const out: string[] = [];
  for (const e of entries ?? []) {
    for (const raw of [...(e.capabilities ?? []), e.engine ?? '']) {
      const c = (raw ?? '').trim().toLowerCase();
      if (!c) continue;
      if (!out.includes(c)) out.push(c);
    }
  }
  return out;
}

/**
 * **能力档 ⇒ 界面上的 tab**。
 *
 * ⚠️ **顺序＝neuron 给的顺序**（不重排）⇒ ⇒ 界面与 neuron 的面同一顺序
 * ⇒ ⇒ 两端看起来一样。
 * ⚠️ **没有词表时的兜底** —— 读不到支持面 ⇒ ⇒ 界面**空着**而不是画一份
 * 客户端自造的清单（那一份正是本刀要拆掉的东西）⇒ ⇒ 但 LLM 那一档是
 * **几乎所有部署都有的**⇒ ⇒ 给它一个保底，让页面不至于整个空掉，
 * 且**只保底这一档**（不许顺手补齐六档 —— 那又是一份客户端静态清单）。
 */
export const NEURON_FALLBACK_CAPABILITY = 'llm';

/**
 * **能力档的显示名** —— 客户端只认**图标 ＋ 原始词**。
 *
 * ⚠️ **不翻译档名** —— 档名是 neuron 的词（`ocr` / `imagegen` / …）⇒ ⇒
 * 翻译它等于客户端**自造一份词表**（将来 neuron 加一档，客户端就
 * 不认识）⇒ ⇒ 显示原词 ＋ 客户端只补一个图标。
 */
export function neuronCapabilityLabel(capability: string): string {
  return (capability ?? '').trim();
}

/**
 * **一条条目「此刻能不能下载」** —— 只按 neuron 自己报的说。
 *
 * ⚠️ **客户端不许替 neuron 判** —— 「支持面说它不支持」与「可得面里没有
 * 它」是两件事 ⇒ ⇒ 客户端只**转述**（`supported` / `downloadable` /
 * `state`），不自己推。
 */
export function neuronEntryUsability(entry: {
  supported?: boolean;
  downloadable?: boolean;
  state?: string;
  on_disk?: boolean;
}): { usable: boolean; reason: string } {
  if (entry.supported === false) {
    return { usable: false, reason: 'unsupported' };
  }
  if (entry.state === 'downloaded' || entry.on_disk === true) {
    return { usable: true, reason: '' };
  }
  if (entry.downloadable === false) {
    return { usable: false, reason: 'runtime_only' };
  }
  return { usable: true, reason: '' };
}

/**
 * **不可用时给用户看的那句话** —— 按 neuron 给的**原因**分型透出。
 *
 * ⚠️ **`unsupported_reason` 与 `runtime_only_reason` 是两件事** ——
 * 前者＝「neuron 跑不了它」，后者＝「neuron 跑得了、但没有一键下载的
 * 办法」⇒ ⇒ 合成一句话＝把两件不同的事说成一件 ⇒ ⇒ 用户以为自己
 * 下载一下就能用。
 */
export function neuronUnavailableReason(
  entry: {
    unsupported_reason?: string | null;
    runtime_only_reason?: string | null;
  },
  t: (key: string) => string,
): string {
  const unsupported = (entry.unsupported_reason ?? '').trim();
  if (unsupported) return unsupported;
  const runtimeOnly = (entry.runtime_only_reason ?? '').trim();
  if (runtimeOnly) return runtimeOnly;
  return t('neuronUnavailable.unknown');
}
