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

// ⚠️ **类型声明区在 client 那一侧**（施工单 D2）—— 这一面的形状（`NeuronCategoryFace`
//    与它的两根轴）宣告在 `lib/encephalonClient.ts`（接口层）⇒ ⇒ 本文件只留
//    **判读**（查表、判档、判分类、判理由）⇒ ⇒ 两端同一套判读、同一份形状。
import type {
  NeuronCategory,
  NeuronCategoryFace,
  NeuronModelCategoryEntry,
  NeuronModelType,
} from './encephalonClient';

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
 * ⚠️ **停用（新页面不许调）**（施工单 D3，2026-12-19「按施工单对齐」那一刀）
 * ⇒ ⇒ 档位（本地模型页的 tab）**只**来自 **neuron 的类型面**
 * （`neuronLocalTypeIds`）⇒ ⇒ **本函数不再是任何页面的档位来源** ⇒ ⇒
 * 留着它只有一个理由：**旧大脑兜底**（`/v1/models/categories` 还没有的
 * 那一台）—— 那一档也不许由它**派生**（派生＝客户端自造词表）⇒ ⇒ 只
 * 供「确实需要逐字看条目自带能力词」的地方读。
 *
 * ⚠️ **它为什么危险** —— 支持面里「明确不支持」那几行的 `capabilities`
 * 写的是 `engine_impl`（`cloud` 三条 ＋ `mistralrs` 一条）⇒ ⇒ 谁拿它
 * 当档位词，谁就会长出一档「Cloud」（点进去是空的）。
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
 * **读不到类型面时退回的那一档**（施工单 D6）。
 *
 * ⚠️ **这是「读不到」的兜底，不是「类型」的来源** —— 真正的类型**只**来自
 *    neuron's 的类型面 ⇒ ⇒ 这一枚**只**在类型面**读不到**时用一次
 *    （页面同时给一句提示，说明现在看的是旧口径）⇒ ⇒ 不许拿它去**派生**档位，
 *    也不许拿它去**过滤**条目（那会造出一档假的）。
 *
 * ⚠️ **为什么不是「一档都不画」** —— 旧大脑（没有 `/v1/models/categories`
 *    那一面）上，档位栏**整个空着**⇒ ⇒ 用户看到的是「没有档位」，像是
 *    「这台大脑一个模型都没有」⇒ ⇒ 失败长得像「什么都没有」⇒ ⇒ 退回
 *    一档 `llm` ＋ 一句提示（说真话）比空着好。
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

/**
 * **neuron 的类型/分类面**（`GET /v1/models/categories`）—— 「模型类型」
 * 与「为什么下不了」的**唯一来源**（2026-12-19「两端模型页改走 neuron
 * 类型面」那一刀）。
 * ============================================================================
 *
 * ## 它替代了什么
 *
 * 以前本地模型页的档位（tab）是**客户端自己派生**的：把支持面／可得面里的
 * `capabilities` ＋ `engine` 两个字面收进来当档位词 ⇒ ⇒ **「明确不支持」**
 * 那几行也在里面 —— 支持面里那几行的 `capabilities` 写的是
 * `engine_impl`（`cloud` 三条 ＋ `mistralrs` 一条）⇒ ⇒ 页面上因此长出
 * 一档 **「Cloud」**（外加一档「mistralrs」）⇒ ⇒ 而那**不是模型类型**
 * ⇒ ⇒ 那一档**点进去是空的**（可得面里没有那些条目）⇒ ⇒ 用户看见一个
 * 空档位，还以为「这产品有一档云端模型在这里」。
 *
 * ## ⚠️ 两根轴（各管一维）
 *
 * · **类型轴**（`types[]`）—— 「这是哪一类模型」（`llm` / `asr` / `ocr` …）
 *   ⇒ ⇒ **本地模型页的 tab 那一维** ⇒ ⇒ **只装本地类型**
 *   ⇒ ⇒ **结构上**不可能再长出一档「Cloud」。
 * · **分类轴**（`categories[]`）—— 「它在本地这一格处于什么状态」
 *   ⇒ ⇒ `local: false` 的三族（仅云端 API／硬件不够／架构不支持）
 *   **不进**本地模型页的档位，但**带 neuron 的原话理由**⇒ ⇒ 客户端照着
 *   原话显示，不许自己编一句。
 *
 * ## ⚠️ 词表**只**来自这一面
 *
 * 本文件**不许**再抄一份类型清单 ⇒ ⇒ 客户端能说出口的类型词**只有**
 * 类型面给的那些 ⇒ ⇒ `cloud`／`mistralrs` 这种 `engine_impl`
 * **进不来** ⇒ ⇒ 「Cloud 那一档」不是被「藏起来」，是**结构上不存在**。
 *
 * ## ⚠️ 面与解析**住在 client 那一侧**（施工单 D1／D2）
 *
 * 契约文档（neuron 侧 `docs/zh/reference/model-type-categories.md`）把
 * **类型声明区**放在 `lib/encephalonClient.ts` ⇒ ⇒ 本文件只留**判读**
 * （查表、判档、判分类、判理由）⇒ ⇒ 两端同一套判读、同一份形状。
 *
 * ⚠️ **这一段不许碰网络** —— 纯函数 ⇒ ⇒ 可单测、可变异 ⇒ ⇒ 闸的探针喂
 * 合成夹具就行。真正发请求的那一层在 `lib/encephalonClient.ts` 的
 * `neuron` 命名空间里。
 */

/**
 * **本地模型页的档位** —— **只**取 `local` 的那些类型，顺序＝neuron 给的
 * 顺序（不重排）⇒ ⇒ 两端看起来一样。
 *
 * ⚠️ **读不到面 ⇒ 空数组** —— 那一格由**页面**决定（见
 * [NEURON_FALLBACK_CAPABILITY]）⇒ ⇒ 词汇层不许替页面做这个决定。
 */
export function neuronLocalTypeIds(
  face: NeuronCategoryFace | null | undefined,
): string[] {
  if (!face) return [];
  return face.types.filter((t) => t.local !== false).map((t) => t.id);
}

/**
 * **类型轴上那一档**（按 id 查）—— 查不到就是 undefined。
 *
 * ⚠️ **取值域是 neuron's 的** ⇒ ⇒ 客户端不许自己列那 11 档。
 */
export function neuronModelTypeById(
  face: NeuronCategoryFace | null | undefined,
  id: string,
): NeuronModelType | undefined {
  if (!face) return undefined;
  return face.types.find((t) => t.id === id);
}

/**
 * **分类轴上那一族**（按 id 查）—— 查不到就是 undefined。
 *
 * ⚠️ **`local` 是 true 还是 false 由 neuron 说** ⇒ ⇒ 客户端不许自己判
 * 「这一族算不算本地模型」（判错了＝「仅云端 API」那一族会被塞进本地
 * 档位栏）。
 */
export function neuronCategoryById(
  face: NeuronCategoryFace | null | undefined,
  id: string,
): NeuronCategory | undefined {
  if (!face) return undefined;
  return face.categories.find((c) => c.id === id);
}

/**
 * **这一枚属于哪一档** —— **只**查 neuron's 的查找表（`model_types`）。
 *
 * ⚠️ **这里原来还有一条「按条目字面兜底」的派生**（拿 `capabilities` ／
 * `engine` 逐字去查类型面的词表）—— 2026-12-19「按施工单对齐」那一刀
 * **删掉了它** ⇒ ⇒ 理由：施工单 D7 明写「类型**只**来自 `model_types`
 * 查找表」，而那条派生仍然让**客户端**去判「这个词算不算类型」
 * ⇒ ⇒ `cloud`／`mistralrs` 这种 `engine_impl` 只要哪天被写进类型轴就会
 * 重新长出一档 ⇒ ⇒ 类型词**只**由 neuron 说了算。
 *
 * ⚠️ **面里没有它 ⇒ 空串**（不是「归到某一档」）—— 「不知道」与「属于
 * 某一档」是两件事 ⇒ ⇒ 界面要说「neuron 没给类型」。
 */
export function neuronTypeOf(
  face: NeuronCategoryFace | null | undefined,
  id: string,
): string {
  if (!face) return '';
  return (face.model_types?.[id] ?? '').trim();
}

/**
 * **这一枚落在哪一分类** ＋ neuron 的原话理由。
 *
 * ⚠️ **面里没有它 ⇒ null**（不是「归到某一类」）—— 「不知道」与「属于
 * 某一类」是两件事 ⇒ ⇒ 界面要说「neuron 没给分类」。
 */
export function neuronCategoryOf(
  face: NeuronCategoryFace | null | undefined,
  id: string,
): NeuronModelCategoryEntry | null {
  if (!face) return null;
  return face.model_categories?.[id] ?? null;
}

/**
 * **分类 ⇒ 用户语言** —— 客户端只补**显示名**；分类的**取值域**来自
 * neuron（这一面没有的分类 ⇒ 原词透出，不许静悄悄消失）。
 *
 * ⚠️ **翻译函数由调用方递进来**（`t`）—— 这样这些词条**真的**会被
 * `scripts/check-i18n-key-completeness.mjs` 扫到（它认的是字面量
 * `t('…')` 调用）。
 */
export function neuronCategoryLabel(
  category: string | null | undefined,
  t: (key: string) => string,
): string {
  switch ((category ?? '').trim()) {
    case 'local_ready':
      return t('neuronCategory.localReady');
    case 'local_downloadable':
      return t('neuronCategory.localDownloadable');
    case 'local_runtime_only':
      return t('neuronCategory.runtimeOnly');
    case 'cloud_only':
      return t('neuronCategory.cloudOnly');
    case 'hardware_insufficient':
      return t('neuronCategory.hardwareInsufficient');
    case 'architecture_unsupported':
      return t('neuronCategory.architectureUnsupported');
    default:
      // ⚠️ **未知分类 ⇒ 原词透出**（neuron 将来加一档，客户端不会把它说成
      // 「其它」）。
      return (category ?? '').trim();
  }
}

/**
 * **不可用那一格的名字** —— 分类面说了算（客户端不自己编一句）。
 */
export function neuronUnavailableBadge(
  entry: { id: string; supported?: boolean; downloadable?: boolean },
  face: NeuronCategoryFace | null | undefined,
  t: (key: string) => string,
): string {
  // ⚠️ **分类面说了算** —— 「为什么下不了」这一格的名字来自 neuron's 的
  //    分类轴（`cloud_only` / `hardware_insufficient` / …）⇒ ⇒ 客户端
  //    **不许**自己编一句。
  const c = neuronCategoryOf(face, entry.id);
  if (c?.category) return neuronCategoryLabel(c.category, t);
  // ⚠️ **没有分类面 ⇒ 退回旧的那一格**（说真话，不装模作样）。
  return entry.supported === false
    ? t('neuronCatalog.unsupported')
    : t('neuronCatalog.runtimeOnly');
}

/**
 * **「为什么下不了」那一句话** —— 优先用 neuron's 分类面给的**原话**，
 * 没有才退回支持面那两个原因字段。
 */
export function neuronUnavailableReasonFor(
  entry: {
    id: string;
    unsupported_reason?: string | null;
    runtime_only_reason?: string | null;
  },
  face: NeuronCategoryFace | null | undefined,
  t: (key: string) => string,
): string {
  const c = neuronCategoryOf(face, entry.id);
  const fromFace = (c?.reason ?? '').trim();
  if (fromFace) return fromFace;
  return neuronUnavailableReason(entry, t);
}
