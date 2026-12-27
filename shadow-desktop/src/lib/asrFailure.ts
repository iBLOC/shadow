/**
 * **语音输入失败的归因** —— 与移动端 `lib/asr_engine.dart` 的
 * `classifyAsrFailure` **逐条同源**（同一套字形判据、同一套三类）
 * ⇒ ⇒ 两端不会各说各话（在哪端按的钮，听到的话就该是同一句）。
 *
 * ## 为什么要有这一刀
 *
 * ⚠️ 大脑对「这台大脑一个 ASR 引擎都没注册」回的是 **503** ＋
 * `NoRegisteredModel: register at least one ASR model`
 * ⇒ ⇒ 旧版桌面端把**原始 JSON 整段**甩给用户
 * （`encephalon 503: {"error":{"code":5002,...}}`）
 * ⇒ ⇒ 一个**配置缺口**长成了**服务故障**
 * ⇒ ⇒ 用户会去查网络／端口／钥匙 ⇒ ⇒ 真因在「这台大脑还没装语音识别引擎」。
 *
 * ⚠️ **判据靠错误体的字形，不靠状态码** —— 大脑对「没装引擎」回 503、
 * 对「配了但那枚还没注册」也回 503、对「显式 id 不认识」回 400
 * ⇒ ⇒ 状态码**分不开**这三族 ⇒ ⇒ 必须按体里的形状判。
 */

/** **一次转写失败的归因**。 */
export type AsrFailureKind =
  | 'noEngineRegistered'
  | 'modelNotRegistered'
  | 'failed'
  /**
   * **本机腿缺权重** —— 桌面端自己的一族（2026-12-28 桌面语音输入那一刀）。
   *
   * ⚠️ **这一族为什么不与移动端同源**：移动端**没有本机腿**（它的识别在
   * App 进程内的脑面里）⇒ ⇒ 那一族在移动端**不可达**⇒ ⇒ 加进移动端
   * 就是「一个永远不触发的枚举值」⇒ ⇒ **脑腿那三族仍与移动端逐字同源**
   * （同源管的是**同一件事**的归因，不是枚举值的个数）。
   */
  | 'localModelMissing';

/** **归因 ＋ 大脑原话**（原话是证据，不许被重包掉）。 */
export interface AsrFailure {
  kind: AsrFailureKind;
  /** 大脑回的**状态码**（带着走：界面那句话要写「HTTP 几」）。 */
  status: number;
  /** 大脑的**原话**（截断到 `DETAIL_LIMIT`）。 */
  detail: string;
}

/** 大脑原话的**上限**（太长的体只留前面这一段）。 */
const DETAIL_LIMIT = 160;

/** 把大脑的体压成**一行**（日志/横幅里不许糊一整段换行）。 */
function excerpt(body: string): string {
  const oneLine = body.replace(/\s+/g, ' ').trim();
  return oneLine.length <= DETAIL_LIMIT
    ? oneLine
    : `${oneLine.slice(0, DETAIL_LIMIT)}…`;
}

/**
 * **纯函数**：把大脑的失败回包归成三类。
 *
 * ⚠️ **判据字形与移动端那份逐字同源**
 * （`shadow-mobile/lib/asr_engine.dart` 的 `classifyAsrFailure`）
 * ⇒ ⇒ 两端不许各说各话。
 */
export function classifyAsrFailure(status: number, body: string): AsrFailure {
  const detail = excerpt(body);
  if (
    body.includes('NoRegisteredModel') ||
    body.includes('register at least one ASR model')
  ) {
    return { kind: 'noEngineRegistered', status, detail };
  }
  if (body.includes('ModelNotRegistered')) {
    return { kind: 'modelNotRegistered', status, detail };
  }
  return { kind: 'failed', status, detail };
}

/**
 * **归因 ⇒ 词表键**。
 *
 * ⚠️ i18n 完备性闸**只认 `t('...')` 字面量** ⇒ ⇒ 这里这张表是**动态键**
 * ⇒ ⇒ 那道闸判不了 ⇒ ⇒ 兜底靠「两份词表逐键对齐」（闸的第二条）
 * ⇒ ⇒ **两份词表都得有这三键**。
 */
export const ASR_FAILURE_I18N_KEY: Record<AsrFailureKind, string> = {
  noEngineRegistered: 'voice.asr.noEngineRegistered',
  modelNotRegistered: 'voice.asr.modelNotRegistered',
  failed: 'voice.asr.failed',
  localModelMissing: 'voice.asr.localModelMissing',
};

/** **转写失败**（带归因）—— 界面拿它拼人话。 */
export class AsrTranscribeError extends Error {
  readonly kind: AsrFailureKind;
  readonly status: number;
  readonly detail: string;

  constructor(kind: AsrFailureKind, status: number, detail: string) {
    super(`ASR transcription failed (${kind}, HTTP ${status}): ${detail}`);
    this.name = 'AsrTranscribeError';
    this.kind = kind;
    this.status = status;
    this.detail = detail;
  }
}

/**
 * 把归因翻成界面那句人话。
 *
 * ⚠️ **一个地方** ⇒ ⇒ 「按住说话」那一枚钮与「长对话条」不许各拼一次。
 *
 * ⚠️ `t` 的类型故意放松（收 `unknown`）⇒ ⇒ 不与 react-i18next 的
 * 泛型签名打架 ⇒ ⇒ 也不许在这里偷偷换一套词表。
 */
export function asrFailureText(failure: AsrTranscribeError, t: unknown): string {
  const translate = t as (
    key: string,
    opts?: Record<string, unknown>,
  ) => string;
  // ⚠️ **大脑原话不进界面**（用户逐字：「这个提示太丑了」）⇒ ⇒ 它只进
  // 控制台 ⇒ ⇒ 证据不丢，界面干净。
  console.warn(
    `[asr] ${failure.kind} (HTTP ${failure.status}): ${failure.detail}`,
  );
  return translate(ASR_FAILURE_I18N_KEY[failure.kind], {
    status: failure.status,
  });
}

/**
 * **配置缺口族** —— 只有这两族给「去添加模型」的出口。
 *
 * ⚠ 与移动端 `lib/widgets/tts_error_banner.dart` 的 `_showShortcuts`
 * **逐字同源**（同一套判定：没装引擎 ＋ 那枚没注册）⇒ ⇒ 两端「给不给
 * 出口」是同一件事。
 *
 * ⚠ **真失败族（`failed`）不给出口** ⇒ ⇒ 给了就是**假出口**（跳过去
 * 帮不上忙）⇒ ⇒ 出口必须是**真出口**。
 */
export function isAsrConfigGap(
  kind: AsrFailureKind | null | undefined,
): boolean {
  return (
    kind === 'noEngineRegistered' ||
    kind === 'modelNotRegistered' ||
    // ⚠️ **本机腿缺权重也是配置缺口** —— 到本地模型页下载一枚**就通**
    // ⇒ ⇒ 那是**真出口** ⇒ ⇒ 不许把它当「真失败」不给出口。
    kind === 'localModelMissing'
  );
}

/**
 * **这一族给哪些出口** —— 出口必须是**真出口**。
 *
 * ⚠️ **为什么按族分**：本机腿缺权重时，「添加云供应商」**帮不上忙**
 * （那是**脑腿**的事）⇒ ⇒ 给了就是**假出口**（跳过去仍然是同一个错）
 * ⇒ ⇒ 那一族只给「下载本地模型」那一枚。
 *
 * ⚠️ **脑腿那两族与移动端同源**（两个出口都真）⇒ ⇒ 行为逐字不变。
 */
export function asrShortcutRoutesFor(
  kind: AsrFailureKind | null | undefined,
): { cloudProvider: boolean; localModel: boolean; tierPick: boolean } {
  switch (kind) {
    case 'noEngineRegistered':
    case 'modelNotRegistered':
      return { cloudProvider: true, localModel: true, tierPick: true };
    case 'localModelMissing':
      return { cloudProvider: false, localModel: true, tierPick: false };
    default:
      return { cloudProvider: false, localModel: false, tierPick: false };
  }
}

/**
 * **本机腿的失败** —— 原生侧给的**稳定码** ＋ 说人话的原文。
 *
 * ⚠️ **桌面端自己的一族**（本机腿是桌面端才有的那条腿）⇒ ⇒ 与
 * `AsrTranscribeError`（脑腿那一族）**分开**⇒ ⇒ 两件事不混。
 */
export class LocalAsrError extends Error {
  /** 归因（跟着走 ⇒ ⇒ 横幅据此决定给不给出口）。 */
  readonly kind: AsrFailureKind;
  /** 原生侧的**稳定码**（`VOICE_MODEL_MISSING` 等）—— 证据，不许被重包掉。 */
  readonly code: string;

  constructor(kind: AsrFailureKind, code: string, message: string) {
    super(message);
    this.name = 'LocalAsrError';
    this.kind = kind;
    this.code = code;
  }
}

/**
 * **本机腿的失败 ⇒ 界面那句人话**。
 *
 * ⚠️ 「本机没装权重」那一族走**词表**（界面那句要统一）⇒ ⇒ 其余原生侧
 * 失败**原话就是人话**（原生侧的错误体本来就是给人读的）⇒ ⇒ 照实透出。
 */
export function localAsrFailureText(failure: LocalAsrError, t: unknown): string {
  const translate = t as (
    key: string,
    opts?: Record<string, unknown>,
  ) => string;
  console.warn(`[asr] ${failure.kind} (${failure.code}): ${failure.message}`);
  if (failure.kind === 'localModelMissing') {
    return translate(ASR_FAILURE_I18N_KEY.localModelMissing, { code: failure.code });
  }
  return failure.message;
}

/**
 * **两个出口落在桌面端自己的路由上**。
 *
 * ⚠ **不是照抄移动端的 `/manage/providers`／`/manage/models`** —— 桌面端
 * 的路由表（`src/App.tsx`）是另一套 ⇒ ⇒ 照抄＝跳到不存在的页。
 *
 * ❶ `/providers` ⇒ ⇒ `ProvidersPage`（供应商接入 → 添加云供应商）；
 * ❷ `/models` ⇒ ⇒ `LocalModelsPage`（**本地模型**：装了什么、能下什么）
 * ⇒ ⇒ **正是移动端那枚「下载本地模型」钮落的那一页**。
 *
 * ⚠️ **2026-12-18 拆三页那一刀**：旧落点是 `/models/download`（那时的
 * 「模型下载」页）⇒ ⇒ 那一页已归位到「本地模型」（`/models`）⇒ ⇒ 出口
 * 改指规范路径 ⇒ ⇒ 旧深链仍进得来（那一路由保留为**重定向**）。
 */
export const ASR_SHORTCUT_ROUTE = {
  cloudProvider: '/providers',
  localModel: '/models',
} as const;

/**
 * **「指档」那一页**（桌面端自己的路由）—— 能力档卡住在**「默认模型」页**
 * （`DefaultModelsPage` 的 `CapabilityDefaultsCard`）⇒ ⇒ 2026-12-18 拆三页
 * 那一刀之后，它**有**自己的路由了（`/models/defaults`）⇒ ⇒ 指那一页
 * （不再指「本地模型」—— 那一页是**资产管理**，指档那一格不在那儿）。
 *
 * ⚠️ 与移动端**不同**（移动端那张卡在代理页）⇒ ⇒ 两端**路由不同**、
 * **判据同源**（`asrReadiness.ts` / `asr_readiness.dart`）。
 */
export const ASR_CAPABILITY_TIER_ROUTE = '/models/defaults';

/**
 * ⚠️ **这里曾经有过一个「云出口该指向哪一页」的函数** —— 已被真机读数
 * **推翻**（2026-11-25，MIX4，界面级）。
 *
 * ❌ **那个前提是错的**：它主张「档没指 ⇒ ⇒ 云出口先指能力档页」
 * ⇒ ⇒ 但那一页的「语音识别」下拉里**只有**供应商目录里的模型
 * ⇒ ⇒ **零供应商 ⇒ ⇒ 那一格根本无从指起**（真机逐字：下拉只有「不指定」）
 * ⇒ ⇒ 顺序被说反了 ⇒ ⇒ 那枚钮会把人送到**做不成那一手**的页。
 *
 * ✅ **现在的口径**：**「添加云供应商」永远落供应商页**（钮上的字就是它的承诺）
 * ⇒ ⇒ 「指档」是**另一格**，由 `ASR_CAPABILITY_TIER_ROUTE` 那一枚钮承担。
 */
