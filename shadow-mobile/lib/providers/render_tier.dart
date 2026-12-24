/// **默认渲染档**（Default render tier）—— 正文怎么画。
///
/// ## 为什么有这一族
///
/// 2026-12-23 用户逐字：「在设置页设置默认使用完整的 OpenUI 方案」⇒ ⇒
/// 「完整的 OpenUI 方案」今天**落不到地上**：移动端只有一枚**对话内的临时
/// 芯片**（`local_chat_view.dart` 里那枚），它**不在设置页**、**不落盘**
/// ⇒ ⇒ 重启即丢 ⇒ ⇒ 「默认」这件事今天**根本不存在**。
///
/// 这一族补上那个「默认」：设置页一行三选，落盘到**既有**的
/// `app_settings` 键值表（**不新开表**）。
///
/// ## ⚠️ 枚举只在这里
///
/// ⚠️ **取值只有三档**（2026-12-23 12:4x 主对话裁决）：
/// · `auto` —— **今天的行为**（普通对话一个字都不受影响）。
/// · `openui` —— **走完整 OpenUI 渲染**（注入官方提示词 ＋ 程序画成面）。
/// · `text` —— **正文当普通文本**，不按程序渲染（程序显示成源码原文）。
///
/// ⚠️ **A2UI 不进这个枚举** —— A2UI 那一块面是脑经 AG-UI activity **主动**
/// 画的，不是「正文的一种呈现方式」⇒ ⇒ 「默认」对它**无语义**
/// ⇒ ⇒ 要给它留一格得改**这一处**（枚举）＋ 那一格的语义（架构决定）。
///
/// ⚠️ **将来要加值 ⇒ ⇒ 只改这一处**（枚举本体 ＋ [defaultRenderTier]）。
library;

import '../generated/l10n/app_localizations.dart';

/// **默认渲染档** —— 三个取值，**只此一处**。
enum RenderTier {
  /// **今天的行为** —— 不注入 OpenUI 提示词；模型要是自己吐了程序，
  /// 仍按程序画成面（与今天逐字同款）。
  auto('auto'),

  /// **完整 OpenUI** —— 注入官方提示词（模型回的是一段程序）＋ 程序画成面。
  openui('openui'),

  /// **普通文本** —— 不注入；程序**不当程序画**，按源码原文显示。
  text('text');

  const RenderTier(this.id);

  /// **落盘用的字面量**（`app_settings` 里存的就是它）。
  final String id;

  /// **读盘**：认得的用认得的那个；**认不得的（坏值／没设过）⇒ 默认档**。
  ///
  /// ⚠️ 坏值不许把 App 卡在门外 ⇒ ⇒ 回落就是 [defaultRenderTier]。
  static RenderTier parse(String? raw) {
    for (final tier in RenderTier.values) {
      if (tier.id == raw) return tier;
    }
    return defaultRenderTier;
  }
}

/// **全局默认档** —— **单一常量** ⇒ ⇒ 要翻默认值**只改这一处**。
///
/// ✅ **已拍板（2026-12-24 19:3x，用户逐字「可以默认openui」）** ⇒ ⇒ 翻成
/// **`openui`**（＝ 2026-12-23「在设置页设置默认使用完整的 OpenUI 方案」的
/// **字面读法**）⇒ ⇒ 改的就是**这一处**。
/// ⚠️ **老用户盘上落过的那一档照旧** —— `app_settings` 里存过的值**不被
/// 改写**（读盘优先于默认值）⇒ ⇒ 「默认」只管**没选过**的那些会话／新用户。
const RenderTier defaultRenderTier = RenderTier.openui;

/// **落盘键**（既有 `app_settings` 表 ⇒ **不新开表**）。
const String renderTierSettingKey = 'chat.default_render_tier';

/// 那一档的**名字**（走 l10n ⇒ ⇒ 中英文各一份，界面不许显示裸字面量）。
String renderTierLabel(AppLocalizations l10n, RenderTier tier) {
  switch (tier) {
    case RenderTier.auto:
      return l10n.renderTierAuto;
    case RenderTier.openui:
      return l10n.renderTierOpenUi;
    case RenderTier.text:
      return l10n.renderTierText;
  }
}

/// 那一档的**一句话说明**（走 l10n）。
String renderTierDesc(AppLocalizations l10n, RenderTier tier) {
  switch (tier) {
    case RenderTier.auto:
      return l10n.renderTierAutoDesc;
    case RenderTier.openui:
      return l10n.renderTierOpenUiDesc;
    case RenderTier.text:
      return l10n.renderTierTextDesc;
  }
}
