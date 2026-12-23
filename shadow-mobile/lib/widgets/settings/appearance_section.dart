import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;
import 'package:image_picker/image_picker.dart';
import 'package:shadcn_ui/shadcn_ui.dart';

import '../../generated/l10n/app_localizations.dart';
import 'astryx_controls.dart';
import '../../providers/chat_provider.dart';
import '../../providers/render_tier.dart';
import '../../providers/theme_provider.dart';
import '../../services/chat_background_service.dart';
import '../../services/documents/documents_client.dart';
import '../../services/error_exit.dart';
import '../../utils/generated_media.dart';
import '../../theme/app_tokens.g.dart';
import '../../widgets/glass_card.dart';
import 'accent_color_picker.dart';
import 'settings_row.dart';

/// 外观设置 —— 主题模式 / 主题色 / 玻璃强度 / 背景（聊天背景图 ＋ 对话框底色）。
///
/// 这是「每个用户有自己的影子」在产品上的落点：影子本身没有颜色，
/// 所以主题色是**用户挑的**，不是产品强加的。
///
/// 数值（可选色板）来自仓根 `design-tokens.json`，显示名走 l10n。
///
/// 它作为**外观组的内容**渲染（[AppearanceSectionBody]），
/// 而不是自己占一张卡 —— 原来它单独一张卡，和上面的「模型信息 + 明暗模式」
/// 割裂成两张，用户要来回扫。
class AppearanceSection extends ConsumerWidget {
  const AppearanceSection({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return GlassCard(
      padding: EdgeInsets.zero,
      child: const AppearanceSectionBody(),
    );
  }
}

/// 外观组的内容（不含外层玻璃卡）。
///
/// 拆出来是为了让设置页能把「外观」整组塞进一张卡里 ——
/// 主题模式行 + 主题色 + 玻璃强度 + 背景。
class AppearanceSectionBody extends ConsumerWidget {
  const AppearanceSectionBody({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context)!;
    final appearance = ref.watch(themeAppearanceProvider);
    final notifier = ref.read(themeAppearanceProvider.notifier);
    final themeMode = ref.watch(themeModeProvider);
    // ⚠️ **只盯「默认档」那一格** ⇒ ⇒ 对话流每来一个字也不重画这一段。
    final RenderTier defaultTier = ref.watch(
      chatProvider.select((ChatState s) => s.defaultTier),
    );
    final theme = ShadTheme.of(context);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        // 主题模式 —— 原来是一排 SegmentedButton 图标，这里换成 shadcn 的
        // 下拉：三态（浅/深/跟随系统）在窄屏上比三段按钮更好点。
        SettingsRow(
          title: l10n.theme,
          icon: Icons.brightness_6_outlined,
          trailing: SizedBox(
            width: 132,
            child: ShadSelect<ThemeMode>(
              initialValue: themeMode,
              selectedOptionBuilder: (context, value) =>
                  Text(_themeModeLabel(l10n, value)),
              options: [
                ShadOption(
                  value: ThemeMode.light,
                  child: Text(_themeModeLabel(l10n, ThemeMode.light)),
                ),
                ShadOption(
                  value: ThemeMode.dark,
                  child: Text(_themeModeLabel(l10n, ThemeMode.dark)),
                ),
                ShadOption(
                  value: ThemeMode.system,
                  child: Text(_themeModeLabel(l10n, ThemeMode.system)),
                ),
              ],
              onChanged: (value) {
                if (value == null) return;
                // 界面立刻变；落盘在后面跟着走（写失败由根部横幅说「没存上」）。
                unawaited(
                  ref.read(themeModeProvider.notifier).setThemeMode(value),
                );
              },
            ),
          ),
        ),
        const SettingSeparator(),
        // ⚠️ **默认渲染档**（2026-12-23 用户逐字：「在设置页设置默认使用
        // 完整的 OpenUI 方案」）—— 落盘在**既有** `app_settings` 表
        // （**不新开表**）⇒ ⇒ 重启后这一档还在。
        //
        // ⚠️ **三档**：自动（今天的行为）／完整 OpenUI／普通文本。
        // ⚠️ **A2UI 不在这一档里** —— A2UI 是脑经 AG-UI activity 主动画的
        // 那块面，不是「正文的一种呈现方式」⇒ ⇒ 「默认」对它无语义。
        SettingsRow(
          title: l10n.settingsRenderTier,
          subtitle: l10n.settingsRenderTierDesc,
          icon: Icons.view_quilt_outlined,
          trailing: SizedBox(
            width: 132,
            child: ShadSelect<RenderTier>(
              // ⚠️ **key 跟着默认档走** ⇒ ⇒ 换了档那枚下拉**跟着重画**
              // （显示的就是新的那一档，而不是上一次画过的那一档）。
              key: ValueKey<RenderTier>(defaultTier),
              initialValue: defaultTier,
              selectedOptionBuilder: (context, value) =>
                  Text(renderTierLabel(l10n, value)),
              options: [
                for (final tier in RenderTier.values)
                  ShadOption(
                    value: tier,
                    child: Text(renderTierLabel(l10n, tier)),
                  ),
              ],
              onChanged: (value) {
                if (value == null) return;
                // 界面立刻变；落盘在后面跟着走。
                unawaited(
                  ref.read(chatProvider.notifier).setDefaultRenderTier(value),
                );
              },
            ),
          ),
        ),
        const SettingSeparator(),
        Padding(
          padding: const EdgeInsets.fromLTRB(
            AppTokens.spaceLg,
            AppTokens.spaceMd,
            AppTokens.spaceLg,
            AppTokens.spaceMd,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                l10n.settingsThemeColor,
                style: theme.textTheme.p.copyWith(fontWeight: FontWeight.w500),
              ),
              const SizedBox(height: 2),
              Text(
                l10n.settingsThemeColorHint,
                style: theme.textTheme.small.copyWith(
                  color: theme.colorScheme.mutedForeground,
                ),
              ),
              const SizedBox(height: AppTokens.spaceMd),
              Wrap(
                spacing: AppTokens.spaceMd,
                runSpacing: AppTokens.spaceMd,
                children: [
                  for (final preset in AppTokens.accentPresets)
                    _AccentSwatch(
                      color: preset.color,
                      label: _accentLabel(l10n, preset.id),
                      selected: _sameColor(preset.color, appearance.accentSeed),
                      onTap: () => notifier.setAccentColor(preset.color),
                    ),
                  // 「任意色号」的正门 —— 预设只是快捷方式，不是边界。
                  // 当前色不在预设里时，这一格选中态亮起。
                  _AccentCustomSwatch(
                    color: appearance.accentSeed,
                    selected: !AppTokens.accentPresets.any(
                      (p) => _sameColor(p.color, appearance.accentSeed),
                    ),
                    label: l10n.settingsAccentCustom,
                    onTap: () => _pickCustomAccent(context, ref),
                  ),
                ],
              ),
            ],
          ),
        ),
        const SettingSeparator(),
        Padding(
          padding: const EdgeInsets.symmetric(
            horizontal: AppTokens.spaceLg,
            vertical: AppTokens.spaceMd,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      l10n.settingsGlassIntensity,
                      style: theme.textTheme.p.copyWith(
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                  ),
                  Text(
                    appearance.glassIntensity <= 0.01
                        ? l10n.settingsGlassOff
                        : l10n.settingsGlassFull,
                    style: theme.textTheme.small.copyWith(
                      color: theme.colorScheme.mutedForeground,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: AppTokens.spaceSm),
              SettingSlider(
                label: l10n.settingsGlassIntensity,
                value: appearance.glassIntensity,
                onChanged: (v) => notifier.setGlassIntensity(v, persist: false),
                onChangeEnd: (_) => notifier.persistGlassIntensity(),
              ),
            ],
          ),
        ),
        const SettingSeparator(),
        // 「背景」合并入口 —— 聊天背景图 ＋ 对话框底色一处设好。
        // 图与纯色是两种值类型，仍分槽存；合的只是入口，设置页少一行。
        SettingsRow(
          title: l10n.settingsBackground,
          icon: Icons.wallpaper_outlined,
          onTap: () => _pickBackground(context, ref),
          trailing: _ChatBackgroundTrailing(
            path: appearance.chatBackgroundPath,
          ),
        ),
      ],
    );
  }

  static String _themeModeLabel(AppLocalizations l10n, ThemeMode mode) {
    switch (mode) {
      case ThemeMode.light:
        return l10n.settingsThemeModeLight;
      case ThemeMode.dark:
        return l10n.settingsThemeModeDark;
      case ThemeMode.system:
        // ⚠️ 是「跟随**系统**」不是「跟随主题」—— 后者是对话框底色那一档的
        // 用语（没设覆盖色 ⇒ 跟着主题走），与明暗档不是一回事。
        return l10n.settingsThemeModeSystem;
    }
  }

  /// 「背景」合并弹层 —— 聊天背景图（选图/清除）＋ 对话框底色（跟随主题/四色）
  /// 一处设好。两类值仍分槽存（图 vs 纯色是两种类型），只是入口合一。
  ///
  /// 旧的「取消＝跟随主题」连坐在这里拆开：取消（pop 空值）不再碰任何槽位，
  /// 只有显式点「跟随主题」或某个颜色才落 surfaceOverride。
  Future<void> _pickBackground(BuildContext context, WidgetRef ref) async {
    final l10n = AppLocalizations.of(context)!;
    final theme = ShadTheme.of(context);
    final notifier = ref.read(themeAppearanceProvider.notifier);
    final appearance = ref.read(themeAppearanceProvider);
    final currentSurface = appearance.surfaceOverride;
    final currentBgPath = appearance.chatBackgroundPath;
    // ⚠️ **对话里刚生成的媒体** —— 背景的第二个来源（相册之外的）。
    final generatedMedia = generatedMediaOf(ref.read(chatProvider).messages);

    // (kind, color)：surface=对话框底色（null=跟随主题）、pick/clear=聊天背景图。
    // ⚠️ **第三个格子带「哪一份媒体」** —— 「从对话里选」那一条要把它
    // 带到落地那一段 ⇒ ⇒ 形状里得有一个位置放它。
    final (kind, color, media) =
        await showShadSheet<(String, Color?, GeneratedMedia?)>(
          context: context,
          side: ShadSheetSide.bottom,
          builder: (sheetContext) {
            return ShadSheet(
              title: Text(l10n.settingsBackground),
              description: Text(l10n.settingsBackgroundDesc),
              child: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      l10n.settingsChatBackground,
                      style: theme.textTheme.p.copyWith(
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                    const SizedBox(height: AppTokens.spaceXs),
                    SettingsRow(
                      title: l10n.settingsChatBackgroundPick,
                      trailing: Icon(
                        Icons.chevron_right,
                        size: 18,
                        color: theme.colorScheme.mutedForeground,
                      ),
                      onTap: () =>
                          Navigator.of(sheetContext).pop(('pick', null, null)),
                    ),
                    SettingsRow(
                      title: l10n.settingsChatBackgroundClear,
                      trailing: Icon(
                        Icons.chevron_right,
                        size: 18,
                        color: theme.colorScheme.mutedForeground,
                      ),
                      onTap: () =>
                          Navigator.of(sheetContext).pop(('clear', null, null)),
                    ),
                    // ⚠️ **「从对话里选」** —— 对话里刚生成的图 / 视频
                    // （2026-11-26 用户逐字：「聊天记录的上下文刚生成的图片
                    // 或者视频都可以作为聊天背景」）⇒ ⇒ 背景**不只**能从
                    // 相册来 ⇒ ⇒ 刚画出来的那张**当场**就能当背景。
                    if (generatedMedia.isNotEmpty) ...[
                      const SizedBox(height: AppTokens.spaceMd),
                      const SettingSeparator(),
                      const SizedBox(height: AppTokens.spaceMd),
                      Text(
                        l10n.settingsChatBackgroundFromChat,
                        style: theme.textTheme.p.copyWith(
                          fontWeight: FontWeight.w500,
                        ),
                      ),
                      const SizedBox(height: AppTokens.spaceXs),
                      SizedBox(
                        height: 88,
                        child: ListView.builder(
                          scrollDirection: Axis.horizontal,
                          itemCount: generatedMedia.length,
                          itemBuilder: (context, index) {
                            final item = generatedMedia[index];
                            return Padding(
                              padding: const EdgeInsets.only(right: 8),
                              child: GestureDetector(
                                onTap: () => Navigator.of(sheetContext)
                                    .pop(('generated', null, item)),
                                child: _GeneratedMediaThumb(media: item),
                              ),
                            );
                          },
                        ),
                      ),
                    ],
                    const SizedBox(height: AppTokens.spaceMd),
                    const SettingSeparator(),
                    const SizedBox(height: AppTokens.spaceMd),
                    Text(
                      l10n.settingsDialogBackground,
                      style: theme.textTheme.p.copyWith(
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                    const SizedBox(height: AppTokens.spaceXs),
                    SettingsRow(
                      title: l10n.settingsFollowTheme,
                      trailing: currentSurface == null
                          ? Icon(
                              Icons.check,
                              size: 18,
                              color: theme.colorScheme.primary,
                            )
                          : null,
                      onTap: () =>
                          Navigator.of(sheetContext).pop(('surface', null, null)),
                    ),
                    for (final option in _surfaceOptions)
                      SettingsRow(
                        title: _surfaceLabel(l10n, option.color),
                        trailing:
                            currentSurface != null &&
                                _sameColor(currentSurface, option.color)
                            ? Icon(
                                Icons.check,
                                size: 18,
                                color: theme.colorScheme.primary,
                              )
                            : null,
                        onTap: () =>
                            Navigator.of(sheetContext)
                                .pop(('surface', option.color, null)),
                      ),
                    const SizedBox(height: AppTokens.spaceMd),
                    ShadButton.outline(
                      width: double.infinity,
                      child: Text(l10n.cancel),
                      onPressed: () => Navigator.of(sheetContext).pop(),
                    ),
                  ],
                ),
              ),
            );
          },
        ) ??
        ('none', null, null);

    switch (kind) {
      case 'surface':
        await notifier.setSurfaceOverride(color);
      case 'clear':
        await ChatBackgroundService.deleteIfExist(currentBgPath);
        await notifier.setChatBackgroundPath(null);
        // ⚠️ **视频背景也要清** —— 否则「清了背景」却还留着会动的那一段。
        await notifier.setChatBackgroundVideoPath(null);
      case 'pick':
        await _pickChatBackgroundImage(context, ref, currentBgPath);
      case 'generated':
        await _applyGeneratedMedia(context, ref, media, currentBgPath);
    }
  }

  /// 聊天背景图 —— 选图（复制落盘）。取消 ≠ 失败；失败要说真因。
  Future<void> _pickChatBackgroundImage(
    BuildContext context,
    WidgetRef ref,
    String? currentPath,
  ) async {
    final l10n = AppLocalizations.of(context)!;
    try {
      // 选图即压缩：长边 1920 / 质量 85，由 image_picker 在源头完成。
      final xfile = await ImagePicker().pickImage(
        source: ImageSource.gallery,
        maxWidth: 1920,
        maxHeight: 1920,
        imageQuality: 85,
      );
      if (xfile == null) return; // 用户取消 ≠ 失败
      final newPath = await ChatBackgroundService.copyToAppDirectory(xfile);
      if (currentPath != null && currentPath != newPath) {
        await ChatBackgroundService.deleteIfExist(currentPath);
      }
      await ref
          .read(themeAppearanceProvider.notifier)
          .setChatBackgroundPath(newPath);
      // ⚠️ **换成静态图 ⇒ 视频背景让位**（两个槽位互斥 ⇒ ⇒ 界面只有
      // 一层背景 ⇒ ⇒ 不叠着放）。
      await ref
          .read(themeAppearanceProvider.notifier)
          .setChatBackgroundVideoPath(null);
    } catch (e) {
      // 失败要把真因说出来 —— 不许静默吞掉让用户以为设置成功了。
      if (!context.mounted) return;
      ErrorExit.show(
        l10n.settingsChatBackgroundFailed('$e'),
        kind: ErrorExitKind.error,
        context: context,
      );
    }
  }

  /// 把「对话里刚生成的那一份」设成聊天背景（2026-11-26 用户逐字：
  /// 「聊天记录的上下文刚生成的图片或者视频都可以作为聊天背景」）。
  ///
  /// ⚠️ **视频就是「会动的那一段」** —— 不是首帧静图（首帧是**封面**
  /// 那一族的事）⇒ ⇒ 背景视频循环、静音。
  Future<void> _applyGeneratedMedia(
    BuildContext context,
    WidgetRef ref,
    GeneratedMedia? media,
    String? currentBgPath,
  ) async {
    final l10n = AppLocalizations.of(context)!;
    if (media == null) return;
    final notifier = ref.read(themeAppearanceProvider.notifier);
    try {
      final bytes = await _resolveGeneratedBytes(ref, media);
      if (bytes == null || bytes.isEmpty) {
        throw StateError('the media bytes are not available');
      }
      final String newPath;
      if (media.isVideo) {
        newPath = await ChatBackgroundService.saveVideoBytes(bytes);
        await notifier.setChatBackgroundVideoPath(newPath);
        await notifier.setChatBackgroundPath(null);
      } else {
        newPath = await ChatBackgroundService.saveImageBytes(
          bytes,
          extension: _extensionOf(media.mime, '.png'),
        );
        await notifier.setChatBackgroundPath(newPath);
        await notifier.setChatBackgroundVideoPath(null);
      }
      // ⚠️ **旧文件删掉** —— 但**不许删掉刚写的那一份**（同一个落盘
      // 路径 ⇒ ⇒ 删了就等于把新背景删了 ⇒ ⇒ 界面回到「没背景」）。
      if (currentBgPath != null && currentBgPath != newPath) {
        await ChatBackgroundService.deleteIfExist(currentBgPath);
      }
    } catch (e) {
      // ⚠️ **失败要把真因说出来** —— 不许静默吞掉让用户以为设置成功了。
      if (!context.mounted) return;
      ErrorExit.show(
        l10n.settingsChatBackgroundFailed('$e'),
        kind: ErrorExitKind.error,
        context: context,
      );
    }
  }

  /// 把「对话里刚生成的那一份」取成字节。
  ///
  /// ⚠️ **取不回就说取不回** —— 不许拿「手边随便一张」顶替（那等于把
  /// **别的图**设成了背景，而用户以为是自己刚生成的那张）。
  Future<List<int>?> _resolveGeneratedBytes(
    WidgetRef ref,
    GeneratedMedia media,
  ) async {
    final bytes = media.bytes;
    if (bytes != null && bytes.isNotEmpty) return bytes;
    final artifactId = media.artifactId;
    if (artifactId != null && artifactId.isNotEmpty) {
      final content = await ref
          .read(documentsClientProvider)
          .download(artifactId);
      return content.bytes;
    }
    final url = media.url;
    if (url != null && url.isNotEmpty) {
      final response = await http.get(Uri.parse(url));
      if (response.statusCode >= 200 && response.statusCode < 300) {
        return response.bodyBytes;
      }
      throw StateError('download failed (HTTP ${response.statusCode})');
    }
    return null;
  }

  /// mime ⇒ 落盘扩展名（认不出来就用调用方给的默认）。
  static String _extensionOf(String? mime, String fallback) {
    final m = (mime ?? '').toLowerCase();
    if (m.contains('jpeg') || m.contains('jpg')) return '.jpg';
    if (m.contains('webp')) return '.webp';
    if (m.contains('gif')) return '.gif';
    if (m.contains('png')) return '.png';
    if (m.contains('mp4')) return '.mp4';
    if (m.contains('webm')) return '.webm';
    if (m.contains('mov')) return '.mov';
    return fallback;
  }

  /// 任意色号 —— 打开自定义取色器（hex 直填 + H/S/L 滑杆）。
  Future<void> _pickCustomAccent(BuildContext context, WidgetRef ref) async {
    final l10n = AppLocalizations.of(context)!;
    final notifier = ref.read(themeAppearanceProvider.notifier);
    final current = ref.read(themeAppearanceProvider).accentSeed;

    final picked = await showShadSheet<Color?>(
      context: context,
      side: ShadSheetSide.bottom,
      builder: (sheetContext) {
        return ShadSheet(
          title: Text(l10n.settingsAccentCustomPick),
          description: Text(l10n.settingsThemeColorHint),
          child: AccentColorPicker(initial: current),
        );
      },
    );

    if (picked == null) return; // 取消 ≠ 失败
    await notifier.setAccentColor(picked);
  }

  /// 对话框背景的可选值。null = 跟随主题。
  static const List<({String id, Color color})> _surfaceOptions = [
    (id: 'ink', color: Color(0xFF0A0A0B)),
    (id: 'deep', color: Color(0xFF18181B)),
    (id: 'neutral', color: Color(0xFFF4F4F5)),
    (id: 'light', color: Color(0xFFFFFFFF)),
  ];

  static String _surfaceLabel(AppLocalizations l10n, Color? color) {
    if (color == null) return l10n.settingsFollowTheme;
    if (_sameColor(color, const Color(0xFF0A0A0B))) {
      return l10n.settingsSurfaceInk;
    }
    if (_sameColor(color, const Color(0xFF18181B))) {
      return l10n.settingsSurfaceDeep;
    }
    if (_sameColor(color, const Color(0xFFF4F4F5))) {
      return l10n.settingsSurfaceNeutral;
    }
    return l10n.settingsSurfaceLight;
  }

  static String _accentLabel(AppLocalizations l10n, String id) {
    switch (id) {
      case 'slate':
        return l10n.appearanceAccentSlate;
      case 'indigo':
        return l10n.appearanceAccentIndigo;
      case 'cyan':
        return l10n.appearanceAccentCyan;
      case 'emerald':
        return l10n.appearanceAccentEmerald;
      case 'amber':
        return l10n.appearanceAccentAmber;
      case 'rose':
        return l10n.appearanceAccentRose;
      default:
        return l10n.appearanceAccentNeutral;
    }
  }

  static bool _sameColor(Color a, Color b) => a.toARGB32() == b.toARGB32();
}

class _AccentSwatch extends StatelessWidget {
  final Color color;
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _AccentSwatch({
    required this.color,
    required this.label,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final theme = ShadTheme.of(context);
    return Semantics(
      button: true,
      selected: selected,
      label: label,
      child: GestureDetector(
        onTap: onTap,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 40,
              height: 40,
              decoration: BoxDecoration(
                color: color,
                shape: BoxShape.circle,
                border: Border.all(
                  color: selected
                      ? theme.colorScheme.primary
                      : Colors.transparent,
                  width: 2,
                ),
              ),
              child: selected
                  ? Icon(Icons.check, size: 20, color: bestForeground(color))
                  : null,
            ),
            const SizedBox(height: AppTokens.spaceXs),
            Text(
              label,
              style: theme.textTheme.small.copyWith(
                color: theme.colorScheme.mutedForeground,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// 「自定义」色板格 —— 圆底显示当前主题色，中间是取色器图标。
class _AccentCustomSwatch extends StatelessWidget {
  final Color color;
  final bool selected;
  final String label;
  final VoidCallback onTap;

  const _AccentCustomSwatch({
    required this.color,
    required this.selected,
    required this.label,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final theme = ShadTheme.of(context);
    return Semantics(
      button: true,
      selected: selected,
      label: label,
      child: GestureDetector(
        onTap: onTap,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 40,
              height: 40,
              decoration: BoxDecoration(
                color: color,
                shape: BoxShape.circle,
                border: Border.all(
                  color: selected
                      ? theme.colorScheme.primary
                      : theme.colorScheme.border,
                  width: 2,
                ),
              ),
              child: Icon(
                Icons.colorize,
                size: 18,
                color: bestForeground(color),
              ),
            ),
            const SizedBox(height: AppTokens.spaceXs),
            Text(
              label,
              style: theme.textTheme.small.copyWith(
                color: theme.colorScheme.mutedForeground,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// 「从对话里选」那一格里的一件媒体（图或视频）。
class _GeneratedMediaThumb extends StatelessWidget {
  final GeneratedMedia media;

  const _GeneratedMediaThumb({required this.media});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final bytes = media.bytes;
    return ClipRRect(
      borderRadius: BorderRadius.circular(8),
      child: SizedBox(
        width: 88,
        height: 88,
        child: media.isVideo
            ? ColoredBox(
                color: theme.colorScheme.surfaceContainerHighest,
                child: const Center(
                  child: Icon(Icons.play_circle_outline, size: 28),
                ),
              )
            : (bytes != null
                  ? Image.memory(
                      bytes,
                      fit: BoxFit.cover,
                      errorBuilder: (_, _, _) => const ColoredBox(
                        color: Color(0x22000000),
                      ),
                    )
                  : const ColoredBox(
                      color: Color(0x22000000),
                    )),
      ),
    );
  }
}

/// 聊天背景行的尾部：当前背景缩略图 + 箭头；没设过就只有箭头。
class _ChatBackgroundTrailing extends StatelessWidget {
  final String? path;

  const _ChatBackgroundTrailing({required this.path});

  @override
  Widget build(BuildContext context) {
    final theme = ShadTheme.of(context);
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (path != null)
          Padding(
            padding: const EdgeInsets.only(right: AppTokens.spaceSm),
            child: ClipRRect(
              borderRadius: BorderRadius.circular(4),
              child: Image.file(
                File(path!),
                width: 44,
                height: 30,
                fit: BoxFit.cover,
                // 文件不在了（清缓存 / 换机）→ 空占位，行本身照样可用。
                errorBuilder: (_, _, _) =>
                    const SizedBox(width: 44, height: 30),
              ),
            ),
          ),
        Icon(
          Icons.chevron_right,
          size: 18,
          color: theme.colorScheme.mutedForeground,
        ),
      ],
    );
  }
}
