// ============================================================
// Shadow × astryx 主题投影 —— 手写，不是生成物
//
// ## 为什么存在
//
// `ShadowAstryxScope` 此前直接递上游的 `neutralTheme` ⇒ ⇒ astryx 组件的
// accent/表面/边框/状态色是**上游的灰**，而同一页面上 shad 组件的颜色来自
// `ShadScheme.of(brightness, accentSeed)`（design-tokens.json 的投影）⇒ ⇒
// 「两套真相源」：用户选的主题色进不了 astryx 组件（桥注释里记的「后续一步」）。
//
// ## 口径
//
// 与 `shad_scheme.g.dart` 同一句口径：**投影，不是第二份真相源** ——
// 每一项都来自 `AppTokens`（仓根 design-tokens.json 生成）或用户可变的
// `accentSeed`（经 `deriveAccentTones`，与桌面端同一派生函数族）。
// astryx token 名与桌面端 `tokens.css` 的语义一一对应
// （`--color-background-body` ↔ shad `background`，`--color-accent` ↔ `primary`…）。
//
// ## 为什么不覆盖字体
//
// 上游 neutral 的字体栈是拉丁优先；移动端真字体由 Material 的
// `Theme.of(context)` 决定。字体是桌面端 B1 那一格（CJK 回退链），
// 移动端接它需要字体注册（Flutter 字体不是 CSS 栈）⇒ ⇒ 不假装。
// ============================================================

import 'package:astryx_ui/astryx_ui.dart';
import 'package:flutter/material.dart';

import 'app_tokens.g.dart';

const _hexDigits = '0123456789abcdef';

String _cssColor(Color c) {
  // ⚠️ 本机 SDK（Dart 3.13）里 `int.toString` 没有 radix 参数 ⇒ ⇒
  // 十六进制用数位表直接拼，而不是 radix 转换。
  int channel(double v) {
    final scaled = (v * 255).round();
    return scaled < 0 ? 0 : (scaled > 255 ? 255 : scaled);
  }
  String hex(double v) {
    final clamped = channel(v);
    return _hexDigits[clamped ~/ 16] + _hexDigits[clamped % 16];
  }
  if (c.a >= 0.999) {
    return '#${hex(c.r)}${hex(c.g)}${hex(c.b)}';
  }
  // ⚠️ rgba 的通道是**十进制** —— 写成十六进制（ff）解析器直接返回 null，
  // 于是整格 token 被引擎判为「missing or could not be parsed」。
  return 'rgba(${channel(c.r)}, ${channel(c.g)}, ${channel(c.b)}, ${c.a.toStringAsFixed(3)})';
}

/// design-tokens.json ＋ 当前主题色 seed → astryx 主题（投影）。
///
/// 与 `ShadScheme.of` 成对：同一个 seed，两套组件词汇表，**同一个数值**。
AstryxDefinedTheme shadowAstryxTheme({required Color accentSeed}) {
  final tones = deriveAccentTones(accentSeed);
  final accentMuted = accentSeed.withValues(alpha: 0.12);
  return defineTheme(AstryxDefineThemeInput(
    name: 'shadow',
    // 基底仍是 neutral（硬规则①：基底无彩）；我们只换「语义槽位」的值。
    extendsTheme: neutralTheme,
    tokens: <String, AstryxTokenValue>{
      // ── 表面（影子的底）──
      '--color-background-body': AstryxTokenValue.lightDark(
        _cssColor(AppTokens.surfaceLightBase),
        _cssColor(AppTokens.surfaceDarkBase),
      ),
      // ⚠️ 2026-12-25（跨端 astryx 角色表那一刀）：「组件表面」映 **base**，
      //    不是 raised —— 桌面端同一槽是 hsl(var(--background))（= base）⇒ ⇒
      //    两端取同一值（原先这里映 raised ⇒ ⇒ 两端差一档）。
      '--color-background-surface': AstryxTokenValue.lightDark(
        _cssColor(AppTokens.surfaceLightBase),
        _cssColor(AppTokens.surfaceDarkBase),
      ),
      '--color-background-card': AstryxTokenValue.lightDark(
        _cssColor(AppTokens.surfaceLightRaised),
        _cssColor(AppTokens.surfaceDarkRaised),
      ),
      // 浮层底色：亮＝base／暗＝raised（shad 层的既有约定，桌面端 --popover 同口径）
      '--color-background-popover': AstryxTokenValue.lightDark(
        _cssColor(AppTokens.surfaceLightBase),
        _cssColor(AppTokens.surfaceDarkRaised),
      ),
      '--color-background-muted': AstryxTokenValue.lightDark(
        _cssColor(AppTokens.surfaceLightOverlay),
        _cssColor(AppTokens.surfaceDarkOverlay),
      ),
      // ── 主题色（运行时可变槽位）──
      '--color-accent': AstryxTokenValue.lightDark(
        _cssColor(tones.lightTone),
        _cssColor(tones.darkTone),
      ),
      '--color-on-accent': AstryxTokenValue.lightDark(
        _cssColor(tones.lightToneFg),
        _cssColor(tones.darkToneFg),
      ),
      '--color-accent-muted': AstryxTokenValue.lightDark(
        _cssColor(accentMuted),
        _cssColor(accentMuted),
      ),
      // ── 文本 ──
      '--color-text-primary': AstryxTokenValue.lightDark(
        _cssColor(AppTokens.textLightPrimary),
        _cssColor(AppTokens.textDarkPrimary),
      ),
      '--color-text-secondary': AstryxTokenValue.lightDark(
        _cssColor(AppTokens.textLightSecondary),
        _cssColor(AppTokens.textDarkSecondary),
      ),
      // ⚠️ 2026-12-25：禁用文本（0.3.0 血统有 --color-text-disabled 这一槽，
      //    桌面端同一槽现在指 hsl(var(--text-disabled))）⇒ ⇒ 两端同源。
      '--color-text-disabled': AstryxTokenValue.lightDark(
        _cssColor(AppTokens.textLightMuted),
        _cssColor(AppTokens.textDarkMuted),
      ),
      // ── 边框 ──
      '--color-border': AstryxTokenValue.lightDark(
        _cssColor(AppTokens.borderLightDefault),
        _cssColor(AppTokens.borderDarkDefault),
      ),
      // ⚠️ 2026-12-25：强调边框（0.3.0 血统有 --color-border-emphasized 这一槽）
      '--color-border-emphasized': AstryxTokenValue.lightDark(
        _cssColor(AppTokens.borderLightStrong),
        _cssColor(AppTokens.borderDarkStrong),
      ),
      // ── 状态色（与 shad destructive/muted 同源）──
      '--color-error': AstryxTokenValue.lightDark(
        _cssColor(AppTokens.statusError),
        _cssColor(AppTokens.statusError),
      ),
      '--color-warning': AstryxTokenValue.lightDark(
        _cssColor(AppTokens.statusWarning),
        _cssColor(AppTokens.statusWarning),
      ),
      '--color-success': AstryxTokenValue.lightDark(
        _cssColor(AppTokens.statusSuccess),
        _cssColor(AppTokens.statusSuccess),
      ),
      // ⚠️ 2026-12-25（跨端 astryx 角色表那一刀）：阴影三槽改指本仓 elevation 令牌。
      //    桌面端同一槽是 var(--shadow-elevation-*)（2026-12-16 那一刀接的）⇒ ⇒
      //    移动端原先吃上游 0.3.0 的 oklch 阴影 ⇒ ⇒ 暗色下移动端浮层没有内描边
      //    （design-tokens.json 的 shadow._note 明写「暗色必须靠这道内描边」）⇒ ⇒
      //    两端同源。
      //    ⚠️ ⚠️ **为什么用 lightDark(a, b) 而不是 CSS 的 light-dark(a, b) 串**：
      //    elevation 阴影是**多层**的（md = 两层、lg = 两层）⇒ ⇒ CSS 的 light-dark()
      //    只收**两个**参数 ⇒ ⇒ 多层阴影塞进去会被按逗号切碎（实测：移动端那一格
      //    只解析出第一层）⇒ ⇒ 用移植引擎自己的两档形式（两半各自一整串）✔。
      '--shadow-low': AstryxTokenValue.lightDark(
        AppTokens.shadowElevationSmLight,
        AppTokens.shadowElevationSmDark,
      ),
      '--shadow-med': AstryxTokenValue.lightDark(
        AppTokens.shadowElevationMdLight,
        AppTokens.shadowElevationMdDark,
      ),
      '--shadow-high': AstryxTokenValue.lightDark(
        AppTokens.shadowElevationLgLight,
        AppTokens.shadowElevationLgDark,
      ),
    },
  ));
}
