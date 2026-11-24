import '../../generated/l10n/app_localizations.dart';

/// **叶区 / agent 的显示名**（用户语言）。
///
/// ⚠️ 端脑那边只有**英文原名**（`prefrontal` / `temporal` / …）⇒ ⇒ 界面上
/// 每个 agent 都顶着英文名 ⇒ ⇒ 用户原话：「各个agent都是英语名称 这个需要
/// i18n支持」。
///
/// ⚠️ **这一份是「翻译表」，不是「叶区名单」** —— 叶区**有哪些**由端脑
/// 下发（槽位表 / agent 清单，单一真源）⇒ ⇒ 客户端**不许**自己造那份名单；
/// 这里只负责**把端脑给的那个名字翻成用户语言** ⇒ ⇒ 认不出的名字**原样
/// 显示**（不吞、不编）。
///
/// ⚠️ **与桌面端 `lobeLabels.ts` 必须同源** —— 两端纯模块逐字对齐
/// （改一边就改另一边）⇒ ⇒ 两边的叶区名永远是同一个说法。
String lobeDisplayName(AppLocalizations l10n, String? name) {
  switch (name) {
    case 'prefrontal':
      return l10n.lobePrefrontal;
    case 'temporal':
      return l10n.lobeTemporal;
    case 'parietal':
      return l10n.lobeParietal;
    case 'occipital':
      return l10n.lobeOccipital;
    // ⚠️ **海马体**（2026-11-22）—— 端脑槽位表里的真名是 `hippocampus`。
    case 'hippocampus':
      return l10n.lobeHippocampus;
    // ⚠️ **杏仁核**（2026-11-22）—— 用户原话：「杏仁核也需要支持模型配置」
    // ⇒ ⇒ 它进了端脑的槽位表 ⇒ ⇒ 界面也该有它的名字。
    case 'amygdala':
      return l10n.lobeAmygdala;
    default:
      // ⚠️ **认不出的名字原样显示** —— 端脑注册了别的东西（WASM agent /
      // 外部 agent）⇒ ⇒ 那是**它自己的名字**，不许吞、不许编。
      return name ?? '';
  }
}

/// **原名副行** —— 显示名与端脑给的机器名**不一样**时，才把机器名原样摆
/// 出来（显示名 ＝ 原名时返回 null ⇒ ⇒ 界面**不重复**摆两遍）。
///
/// ⚠️ **为什么译名之外还要留着机器原名** —— ① 用户要能**抄那个键**进
/// API / 命令行 ⇒ ⇒ 只给「颞叶」他没法抄；② 排查时得对得上**机器上真正
/// 的名字** ⇒ ⇒ 界面上的中文名与端脑登记表里的 `temporal` 必须是**同一个
/// 东西的两种说法** ⇒ ⇒ 这也是本仓最重的那条反面模式（界面说的与机器做
/// 的对不上 ⇒ ⇒ 失败长得像成功）的兜底。
///
/// ⚠️ **与桌面端 `lobeRawName` 必须同源** —— 两端同一条规则、逐字对齐
/// （改一边就改另一边）⇒ ⇒ 两边的说法永远一致。
String? lobeRawNameLine(AppLocalizations l10n, String? name) {
  if (name == null || name.isEmpty) return null;
  final display = lobeDisplayName(l10n, name);
  return display == name ? null : name;
}
