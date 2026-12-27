import { useTranslation } from 'react-i18next';

import {
  ASR_CAPABILITY_TIER_ROUTE,
  ASR_SHORTCUT_ROUTE,
  asrShortcutRoutesFor,
  type AsrFailureKind,
} from '@/lib/asrFailure';

/**
 * **对话页那条错误横幅** —— 一条**通用**契约，但**带上下文动作**。
 *
 * ## 为什么动作是「可选」的
 *
 * ⚠ 这条横幅**不只**接语音失败（归档失败／删除失败也走它）⇒ ⇒ 动作
 * **不许**写死在里面 ⇒ ⇒ 由调用方把**归因**递进来 ⇒ ⇒ 组件自己判
 * 「这一族该不该给出口」。
 *
 * ⚠ **只给配置缺口族出口**（没装引擎／那枚还没注册）⇒ ⇒ 真失败**不给**
 * ⇒ ⇒ 给了就是**假出口**。
 *
 * ⚠ 与移动端 `lib/widgets/tts_error_banner.dart` **逐字同源**：同一套
 * 判定（`isAsrConfigGap`）＋ 同一套两个出口（云供应商／本地模型）。
 */
export interface ConversationErrorBannerProps {
  /** 那句话（**已经归因过**、界面干净的那句）。 */
  message: string;
  /** 归因（**没有**归因 ⇒ 不给出口）。 */
  kind?: AsrFailureKind | null;
  /** 出口：跳去某页（判据可注入 ⇒ ⇒ 判据不必真跳）。 */
  onNavigate?: (route: string) => void;
  /**
   * **「这台大脑的 asr 档现在指向谁」** —— 判据（可注入 ⇒ ⇒ 判据不必真读）。
   *
   * ⚠️ **判据读不到 ⇒ ⇒ 传 `null`** ⇒ ⇒ 云出口回落到供应商页（那一页
   * **永远存在**）⇒ ⇒ 绝不给用户一个「跳过去没有那页」的出口。
   *
   * ⚠️ 与移动端 `tts_error_banner.dart` **逐字同源**（同一套判据、
   * 同一个「读不到就回落」口径）。
   */
  asrReadiness?: { cloudExitCompletes: boolean } | null;
}

export function ConversationErrorBanner({
  message,
  kind,
  onNavigate,
  asrReadiness,
}: ConversationErrorBannerProps) {
  const { t } = useTranslation();
  // ⚠️ **出口按族分**（2026-12-28 桌面语音输入那一刀）—— 出口必须是
  // **真出口**：本机腿缺权重时「添加云供应商」**帮不上忙**（那是脑腿的
  // 事）⇒ ⇒ 那一族只给「下载本地模型」那一枚。
  const routes = asrShortcutRoutesFor(kind);
  const showShortcuts = routes.cloudProvider || routes.localModel;
  // ⚠️ **云出口落供应商页** —— 钮上的字就是它的承诺（真机读数 2026-11-25：
  // 「档没指 ⇒ ⇒ 先指能力档页」那条判据**被推翻** ⇒ ⇒ 零供应商时那一格无从指起
  // ⇒ ⇒ 顺序被说反了 ⇒ ⇒ 详见 `asrFailure.ts` 的墓碑）。
  // ⚠️ **云腿没接上 ⇒ ⇒ 多给一枚「指档」出口** —— 那一格（把 asr 档
  // 指到那枚云模型）**做完**，加供应商那一步才有意义。
  const needTierPick =
    routes.tierPick &&
    asrReadiness != null &&
    !asrReadiness.cloudExitCompletes;
  return (
    <div
      className="mx-2 mb-1 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
      data-testid="conversation-lifecycle-error"
    >
      <div>{message}</div>
      {/* ⚠️ **还差哪一格** —— 判据读到了、且云腿没接上 ⇒ ⇒ 说清「指档」是
          前提 ⇒ ⇒ 不然用户加完供应商回来还是那个错 ⇒ ⇒ 失败长得像成功。 */}
      {needTierPick ? (
        <div className="mt-1" data-testid="conversation-asr-tier-hint">
          {t('voice.asr.tierNotSet')}
        </div>
      ) : null}
      {showShortcuts ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {routes.cloudProvider ? (
            <button
              type="button"
              data-testid="conversation-asr-shortcut-cloud-provider"
              className="rounded border border-destructive/40 px-2 py-1 font-medium hover:bg-destructive/20"
              onClick={() => onNavigate?.(ASR_SHORTCUT_ROUTE.cloudProvider)}
            >
              {t('voice.asr.addCloudProvider')}
            </button>
          ) : null}
          {needTierPick ? (
            <button
              type="button"
              data-testid="conversation-asr-shortcut-pick-tier"
              className="rounded border border-destructive/40 px-2 py-1 font-medium hover:bg-destructive/20"
              onClick={() => onNavigate?.(ASR_CAPABILITY_TIER_ROUTE)}
            >
              {t('voice.asr.pickVoiceModel')}
            </button>
          ) : null}
          {routes.localModel ? (
            <button
              type="button"
              data-testid="conversation-asr-shortcut-local-model"
              className="rounded border border-destructive/40 px-2 py-1 font-medium hover:bg-destructive/20"
              onClick={() => onNavigate?.(ASR_SHORTCUT_ROUTE.localModel)}
            >
              {t('voice.asr.downloadLocalModel')}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
