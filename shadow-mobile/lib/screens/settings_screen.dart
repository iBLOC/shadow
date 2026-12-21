import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:shadcn_ui/shadcn_ui.dart';

import '../generated/l10n/app_localizations.dart';
import '../providers/ziti_config_provider.dart';
import '../router/app_router.dart';
import '../services/accessibility_controller.dart';
import '../services/ziti_config_service.dart';
import '../theme/app_tokens.g.dart';
import '../widgets/glass_app_bar.dart';
import '../widgets/glass_card.dart';
import '../widgets/log_panel_section.dart';
import '../widgets/settings/astryx_controls.dart';
import '../widgets/settings/app_info_section.dart';
import '../widgets/settings/appearance_section.dart';
import '../widgets/settings/background_run_settings_group.dart';
import '../widgets/settings/capability_grants_section.dart';
import '../widgets/settings/lan_shared_settings_group.dart';
import '../widgets/settings/legacy_import_section.dart';
import '../widgets/settings/memory_storage_section.dart';
import '../widgets/settings/memory_retention_section.dart';
import '../widgets/settings/memory_reset_section.dart';
import '../widgets/settings/voiceprint_section.dart';
import '../widgets/settings/service_status_block.dart';
import '../widgets/settings/settings_row.dart';
import '../widgets/settings/tts_settings_group.dart';
import '../widgets/settings/ziti_settings_group.dart';

/// 系统内存信息。
final systemMemoryProvider = FutureProvider<SystemMemoryInfo>((ref) async {
  return SystemMemoryInfo.getMemoryInfo();
});

class SystemMemoryInfo {
  final int totalMb;
  final int usedMb;
  final int freeMb;
  final double usagePercent;

  SystemMemoryInfo({
    required this.totalMb,
    required this.usedMb,
    required this.freeMb,
    required this.usagePercent,
  });

  static Future<SystemMemoryInfo> getMemoryInfo() async {
    try {
      final file = File('/proc/meminfo');
      final content = await file.readAsString();
      final lines = content.split('\n');

      int? memTotal;
      int? memFree;
      int? memAvailable;

      for (final line in lines) {
        if (line.startsWith('MemTotal:')) {
          memTotal = _parseMemValue(line);
        } else if (line.startsWith('MemAvailable:')) {
          memAvailable = _parseMemValue(line);
        } else if (line.startsWith('MemFree:')) {
          memFree = _parseMemValue(line);
        }
        if (memTotal != null && memAvailable != null) break;
      }

      if (memTotal == null) return _empty();

      final totalMb = (memTotal ~/ 1024);
      final freeMb = memAvailable != null
          ? (memAvailable ~/ 1024)
          : (memFree != null ? (memFree ~/ 1024) : 0);
      final usedMb = totalMb - freeMb;
      final usagePercent = totalMb > 0 ? (usedMb / totalMb * 100) : 0.0;

      return SystemMemoryInfo(
        totalMb: totalMb,
        usedMb: usedMb,
        freeMb: freeMb,
        usagePercent: usagePercent,
      );
    } catch (e) {
      return _empty();
    }
  }

  static int _parseMemValue(String line) {
    final parts = line.split(RegExp(r'\s+'));
    if (parts.length >= 2) {
      return int.tryParse(parts[1]) ?? 0;
    }
    return 0;
  }

  static SystemMemoryInfo _empty() {
    return SystemMemoryInfo(totalMb: 0, usedMb: 0, freeMb: 0, usagePercent: 0);
  }
}

/// 设置页 —— **5 组常驻 ＋ 折叠的「系统与诊断」＋ 危险区**。
///
/// ## 为什么是 5 组（2026-12-04 用户裁定）
///
/// 原来这一页平铺 12 组（外观／语音与辅助／运行时／连接／能力授权／记忆存储／
// 记忆保留／记忆重置／零信任／局域网大脑／高级／危险操作）⇒ ⇒ 用户点名
/// 「设置页面种类繁多」。现在按**用户会怎么想**并成 5 组：
///
/// ```
/// ① 外观            主题 · 主题色 · 玻璃强度 · 对话框背景
/// ② 语音与辅助      TTS（1 组 2 项）· 无障碍
/// ③ 连接与远端大脑  零信任角色 · 设备发现（仅零信任开启时）· 大脑流程 ·
///                   身份 · 大脑运行时
/// ④ 记忆            存储 · 保留期 · 完全重置（同一组三节）
/// ⑤ 能力授权        日历读/写 · 联系人 · 短信 · 相册（每项独立一档）
/// ⚙ 系统与诊断（折叠） 运行时状态（内存 · 服务 · 后台常驻）· 日志
/// ⚠ 危险操作        重置引擎（独立成块，二次确认）
/// ```
///
/// ## ⚠️ 局域网大脑**整条删除**（2026-12-04 用户逐字）
///
/// 「局域网发现是十分不安全的删除这个功能」⇒ ⇒ 那一组、那张卡、那条 mDNS
/// 扫描与凭据落槽全摘；存量配置在 `AppConfigService` 里**作废**（明文 HTTP
/// 发 admin token ⇒ ⇒ 留着就是继续漏）。
///
/// ## ⚠️ 设备发现**只在零信任开启时可用**（同一句裁定）
///
/// 「只有有了零信任才有设备发现，否则就只有本机」⇒ ⇒ 这一行的可见性由
/// [zitiConfigProvider] 决定：读不到 / 加载中 / `off` ⇒ ⇒ **不画**
/// （fail-closed）⇒ ⇒ 发现页那一面自己再门一次（深链进来也不给扫）。
///
/// ## 破坏性操作单独隔离
///
/// 重置引擎仍然单独成块并要求确认 —— 它跟外观同列时，点错了不可逆。
class SettingsScreen extends ConsumerWidget {
  /// **破坏性动作**（清当前会话／重置运行时）—— ⚠️ **为空 ⇒ ⇒ 危险区整块
  /// 不画** ⇒ ⇒ **不给一个点了没反应的按钮**（失败长得像成功）。
  final VoidCallback? onReset;

  /// **嵌进别的页面**（2026-11-22）—— 能力页（能力 ＋ 设置）把设置**并进**
  /// 自己 ⇒ ⇒ 这里要能**只出内容、不出外壳**（Scaffold／标题栏）⇒ ⇒ 同一份
  /// 实现，两处呈现（不重写一份 ⇒ ⇒ 漂）。
  ///
  /// ⚠️ **「重置引擎」那一格跟着 [onReset] 走，不跟着 [embedded] 走**
  /// —— 2026-11-24 对话页那枚齿轮被摘掉（用户逐字：「对话页的齿轮删除吧
  /// 这里后期可能会加一个小的虚拟形象」）⇒ ⇒ 这一格改由「能力」→「系统」
  /// 那一档承担 ⇒ ⇒ 那一份**带真的动作**（清当前会话）⇒ ⇒
  /// ⇒ ⇒ 通形：**「谁提供动作」与「谁提供外壳」是两件事** ⇒ ⇒ 危险区跟着
  /// **动作**走，外壳跟着**嵌入**走。
  final bool embedded;

  const SettingsScreen({
    super.key,
    required this.onReset,
    this.embedded = false,
  });

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context)!;
    // ⚠️ **危险区跟着「有没有真动作」走** ⇒ ⇒ 局部取一份（公开 final 字段
    // 在 null 检查后**不会**被提升 ⇒ ⇒ 得自己拿一份）。
    final reset = onReset;

    // ⚠️ **设备发现的门控** —— 零信任没开 / 还在读 / 读不到 ⇒ ⇒ 不画那一行
    // （fail-closed：不给一个「看起来能用其实没门」的入口）。
    final zitiAsync = ref.watch(zitiConfigProvider);
    final discoveryAllowed = zitiAsync.maybeWhen(
      data: (config) => config.mode != ZitiMode.off,
      orElse: () => false,
    );

    final content = Container(
      padding: const EdgeInsets.all(AppTokens.spaceLg),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // ── ① 外观 ───────────────────────────────────────────
            _Section(
              children: [
                SettingsGroup(
                  title: l10n.settingsGroupAppearance,
                  icon: Icons.palette_outlined,
                  children: const [
                    SettingsBlock(children: [AppearanceSectionBody()]),
                  ],
                ),
              ],
            ),

            // ── ② 语音与辅助 ─────────────────────────────────────
            //
            // ⚠️ 块之间**不再手插** `SettingSeparator` —— `SettingsGroup` 自己
            // 就会在子块之间插一条 ⇒ ⇒ 原来这里多写一条 ⇒ ⇒ 两条线叠在一起
            // （「卡片样式混乱」的其中一格）。
            _Section(
              children: [
                SettingsGroup(
                  title: l10n.settingsGroupVoice,
                  icon: Icons.mic_none,
                  children: const [
                    SettingsBlock(children: [TtsSettingsGroup()]),
                    SettingsBlock(children: [VoiceprintSection()]),
                    AccessibilityRow(),
                  ],
                ),
              ],
            ),

            // ── ③ 连接与远端大脑 ─────────────────────────────────
            //
            // ⚠️ 零信任这一层是**这台手机在零信任网里的角色**（连远端大脑／
            // 发布本机大脑／不走）⇒ ⇒ 与「能力授权」那种逐项开关**不是**一回事
            // ⇒ ⇒ 单独一块，别混进去。
            _Section(
              children: [
                SettingsGroup(
                  title: l10n.settingsGroupRemote,
                  icon: Icons.hub_outlined,
                  description: l10n.settingsGroupRemoteDesc,
                  children: [
                    SettingsBlock(children: const [ZitiSettingsGroup()]),
                    SettingsBlock(
                      children: [
                        // ⚠️ **只有零信任开着才有设备发现**（用户裁定）。
                        if (discoveryAllowed)
                          _NavRow(
                            icon: Icons.wifi_find,
                            title: l10n.settingsDeviceDiscovery,
                            subtitle: l10n.settingsDeviceDiscoveryDesc,
                            onTap: () => context.push(AppRoutes.discovery),
                          ),
                        _NavRow(
                          icon: Icons.account_tree,
                          title: l10n.encephalonFlows,
                          subtitle: l10n.encephalonFlowsDesc,
                          onTap: () => context.push('/flows'),
                        ),
                        _NavRow(
                          icon: Icons.badge_outlined,
                          title: l10n.identityTitle,
                          subtitle: l10n.identityTitleDesc,
                          onTap: () => context.push(AppRoutes.identity),
                        ),
                        // 大脑运行时（嵌入式大脑）—— **子系统内部**的面：
                        // 状态 / 启停 / 推理探针。模型选择已收到能力 tab
                        // （默认模型首卡＋叶区 Agents 页），这里不再管模型。
                        _NavRow(
                          icon: Icons.psychology_alt,
                          title: l10n.settingsEncephalonEmbedded,
                          subtitle: l10n.settingsEncephalonEmbeddedDesc,
                          onTap: () => context.push(AppRoutes.encephalon),
                        ),
                      ],
                    ),
                  ],
                ),
              ],
            ),

            // ── ③½ 局域网大脑共享 ───────────────────────────────
            //
            // ⚠️ **白名单三维（设备 × 网段 × SSID）** —— 用户裁定（2026-12-13）：
            // 「不使用零信任网络，亦可以允许设备选择白名单设备 和白名单 网段
            //   wifi网络下 可以看白名单SSID」⇒ ⇒ 这一组**默认关**、**一键**配对、
            // **没有网段输入框**（用户可能不了解网络基础 ⇒ ⇒ 尽可能自动化）。
            _Section(
              children: [
                SettingsGroup(
                  title: l10n.lanSharedTitle,
                  icon: Icons.lan_outlined,
                  description: l10n.lanSharedDesc,
                  children: const [
                    SettingsBlock(children: [LanSharedSettingsGroup()]),
                  ],
                ),
              ],
            ),
            // ── ④ 记忆 ───────────────────────────────────────────
            //
            // ⚠️ 真相源是大脑配置中心（`hippocampus` 段 / `memory` 段），不是
            // App 本地配置 —— 桌面端同一张卡片写的是同一份东西 ⇒ 两端不会各说一套。
            //
            // ⚠️ 三节各自**自带小标题**（存储／保留／完全重置）—— 并成一组之后
            // 不能再靠组标题区分 ⇒ ⇒ 那一格的信息不许丢。
            _Section(
              children: [
                SettingsGroup(
                  title: l10n.settingsGroupMemory,
                  icon: Icons.storage_outlined,
                  description: l10n.settingsGroupMemoryDesc,
                  children: const [
                    SettingsBlock(children: [MemoryStorageSection()]),
                    SettingsBlock(children: [MemoryRetentionSection()]),
                    SettingsBlock(children: [MemoryResetSection()]),
                  ],
                ),
              ],
            ),

            // ── ⑤ 能力授权 ───────────────────────────────────────
            //
            // ⚠️ **每一项独立** —— 日历的读与写是两个不同的风险面
            //（读 = 外泄，写 = 副作用）⇒ ⇒ 分开配。
            //
            // ⚠️ 这一层是**应用层**（每次询问 / 完全访问）；
            // 系统层（Android 的 READ_CALENDAR 等）由用户在系统弹窗里批
            // ⇒ ⇒ 两层串联 ⇒ ⇒ 界面上把系统权限状态一起显示出来。
            _Section(
              children: [
                SettingsGroup(
                  title: l10n.settingsGroupCapabilities,
                  icon: Icons.shield_outlined,
                  description: l10n.settingsGroupCapabilitiesDesc,
                  children: const [
                    SettingsBlock(children: [CapabilityGrantsSection()]),
                  ],
                ),
              ],
            ),

            // ── ⑥ 旧版数据迁移 ─────────────────────────────────────
            //
            // ⚠️ **旧包（com.ibloc.debug）的本地数据搬进本包** —— 这一格是
            // **手动**触发的，不在首启自动做 ⇒ ⇒ 首启（建身份密钥、建会话
            // 存储）与迁移**分成两拍** ⇒ ⇒ 「导进去的东西会不会被首启冲掉」
            // 这件事**结构上就没有**。
            _Section(
              children: [
                SettingsGroup(
                  title: l10n.legacyImportTitle,
                  icon: Icons.download_for_offline_outlined,
                  description: l10n.legacyImportDesc,
                  children: const [
                    LegacyImportSection(),
                  ],
                ),
              ],
            ),

            // ── ⚙ 系统与诊断（默认折叠）───────────────────────────
            //
            // ⚠️ 运行时那一族（内存 / 服务状态 / 后台常驻）从常驻组**挪进这里**
            // —— 它们是「出问题时才看」的面，不是每天要动的设置。
            // 折叠区**折叠时不构建子树** ⇒ ⇒ 日志面板不会在用户没展开时去连流。
            _Section(
              children: [
                SettingsGroup(
                  title: l10n.settingsGroupDiagnostics,
                  icon: Icons.tune,
                  description: l10n.settingsGroupDiagnosticsDesc,
                  children: [
                    SettingsDisclosure(
                      title: l10n.settingsAdvancedRuntime,
                      subtitle: l10n.settingsAdvancedRuntimeDesc,
                      icon: Icons.memory,
                      child: const Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          MemoryUsageBlock(),
                          ServiceStatusBlock(),
                          BackgroundRunSettingsGroup(),
                        ],
                      ),
                    ),
                    SettingsDisclosure(
                      title: l10n.settingsAdvancedLogs,
                      subtitle: l10n.settingsLogsDesc,
                      icon: Icons.article_outlined,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const SettingSeparator(),
                          Padding(
                            padding: const EdgeInsets.all(AppTokens.spaceLg),
                            child: SizedBox(
                              height: 320,
                              child: const LogPanelSection(),
                            ),
                          ),
                        ],
                      ),
                    ),
                    // ── 应用信息（2026-12-21）────────────────────────
                    // 版本／构建时间／构建提交／平台 —— 与桌面端设置 → 系统
                    // 那张卡同一套事实（真值各自从宿主读，Dart/Tauri 面不编）。
                    SettingsDisclosure(
                      title: l10n.settingsAppInfo,
                      subtitle: l10n.settingsAppInfoDesc,
                      icon: Icons.info_outline,
                      child: const AppInfoSection(),
                    ),
                  ],
                ),
              ],
            ),

            // ── ⚠ 危险操作（隔离）─────────────────────────────────
            //
            // ⚠️ **跟着「有没有真动作」走**（不看 embedded）—— 有真动作
            // ⇒ ⇒ 这一格在；没有 ⇒ ⇒ **整块不画** ⇒ ⇒ **不给一个点了没
            // 反应的按钮** ⇒ ⇒ 失败长得像成功。
            if (reset != null)
              _Section(
                children: [
                  SettingsGroup(
                    title: l10n.settingsDangerZone,
                    icon: Icons.warning_amber,
                    description: l10n.settingsDangerZoneDesc,
                    destructive: true,
                    children: [
                      SettingsRow(
                        title: l10n.resetEngine,
                        subtitle: l10n.resetEngineDesc,
                        icon: Icons.restart_alt,
                        destructive: true,
                        onTap: () => _confirmReset(context, reset),
                      ),
                    ],
                  ),
                ],
              ),
          ],
        ),
      ),
    );
    // ⚠️ **嵌进去的那一份没有外壳**（能力页 ＝ 能力 ＋ 设置 ⇒ 设置住进
    // 能力页里）⇒ ⇒ 同一份实现，两处呈现。
    if (embedded) return content;
    return Scaffold(
      backgroundColor: Colors.transparent,
      appBar: GlassAppBar(title: l10n.settings, showBackButton: true),
      body: content,
    );
  }

  /// 破坏性操作必须二次确认 —— 原来的「重置引擎」一点就执行。
  Future<void> _confirmReset(BuildContext context, VoidCallback reset) async {
    final l10n = AppLocalizations.of(context)!;

    final confirmed = await showShadDialog<bool>(
      context: context,
      builder: (dialogContext) => ShadDialog.alert(
        title: Text(l10n.resetEngine),
        description: Text(l10n.resetEngineConfirmDesc),
        actions: [
          ShadButton.outline(
            child: Text(l10n.cancel),
            onPressed: () => Navigator.of(dialogContext).pop(false),
          ),
          ShadButton.destructive(
            child: Text(l10n.resetEngineConfirm),
            onPressed: () => Navigator.of(dialogContext).pop(true),
          ),
        ],
      ),
    );

    if (confirmed == true) {
      reset();
    }
  }
}

/// 一段设置的容器 —— 玻璃卡 + 上下留白。
class _Section extends StatelessWidget {
  final List<Widget> children;

  const _Section({required this.children});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: AppTokens.spaceXl),
      child: GlassCard(
        padding: const EdgeInsets.symmetric(
          horizontal: AppTokens.spaceSm,
          vertical: AppTokens.spaceMd,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: children,
        ),
      ),
    );
  }
}

/// 导航行 —— 可点进二级页。
class _NavRow extends StatelessWidget {
  final IconData icon;
  final String title;
  final String? subtitle;
  final VoidCallback onTap;

  const _NavRow({
    required this.icon,
    required this.title,
    this.subtitle,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final theme = ShadTheme.of(context);
    return SettingsRow(
      title: title,
      subtitle: subtitle,
      icon: icon,
      onTap: onTap,
      trailing: Icon(
        Icons.chevron_right,
        size: 18,
        color: theme.colorScheme.mutedForeground,
      ),
    );
  }
}

/// 内存占用。
class MemoryUsageBlock extends ConsumerWidget {
  const MemoryUsageBlock({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context)!;
    final theme = ShadTheme.of(context);
    final memoryAsync = ref.watch(systemMemoryProvider);

    return memoryAsync.when(
      data: (memory) {
        final color = memory.usagePercent > 80
            ? AppTokens.statusError
            : memory.usagePercent > 60
            ? AppTokens.statusWarning
            : AppTokens.statusSuccess;
        return SettingsBlock(
          children: [
            SettingsRow(
              title: l10n.settingsMemoryUsage,
              icon: Icons.memory,
              trailing: SettingIconButton(
                icon: const Icon(Icons.refresh, size: 18),
                label: l10n.commonRefresh,
                onPressed: () => ref.refresh(systemMemoryProvider),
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
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        l10n.settingsMemUsed(memory.usedMb),
                        style: theme.textTheme.small,
                      ),
                      Text(
                        l10n.settingsMemTotal(memory.totalMb),
                        style: theme.textTheme.small,
                      ),
                      Text(
                        l10n.settingsMemFree(memory.freeMb),
                        style: theme.textTheme.small,
                      ),
                    ],
                  ),
                  const SizedBox(height: AppTokens.spaceSm),
                  ShadProgress(
                    value: memory.usagePercent / 100,
                    color: color,
                    minHeight: 8,
                    borderRadius: BorderRadius.circular(AppTokens.radiusXs),
                  ),
                  const SizedBox(height: AppTokens.spaceXs),
                  Text(
                    l10n.settingsMemUsage(
                      memory.usagePercent.toStringAsFixed(1),
                    ),
                    style: theme.textTheme.small.copyWith(color: color),
                  ),
                ],
              ),
            ),
          ],
        );
      },
      loading: () => Padding(
        padding: const EdgeInsets.all(AppTokens.spaceLg),
        child: Center(
          child: ShadProgress(
            value: null,
            minHeight: 4,
            borderRadius: BorderRadius.circular(AppTokens.radiusXs),
          ),
        ),
      ),
      error: (e, s) => Padding(
        padding: const EdgeInsets.all(AppTokens.spaceLg),
        child: Text(
          l10n.commonLoadFailed(e.toString()),
          style: theme.textTheme.small.copyWith(
            color: theme.colorScheme.destructive,
          ),
        ),
      ),
    );
  }
}

/// 无障碍（Android 无障碍服务）。
class AccessibilityRow extends StatefulWidget {
  const AccessibilityRow({super.key});

  @override
  State<AccessibilityRow> createState() => _AccessibilityRowState();
}

class _AccessibilityRowState extends State<AccessibilityRow>
    with WidgetsBindingObserver {
  bool _isEnabled = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _checkAccessibilityStatus();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _checkAccessibilityStatus();
    }
  }

  Future<void> _checkAccessibilityStatus() async {
    final enabled = await AccessibilityController.isEnabled;
    if (mounted) {
      setState(() {
        _isEnabled = enabled;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return SettingsRow(
      title: l10n.accessibilityControl,
      subtitle: _isEnabled ? l10n.accessibilityOn : l10n.accessibilityOff,
      icon: Icons.accessibility,
      trailing: SettingSwitch(
        label: l10n.accessibilityControl,
        value: _isEnabled,
        onChanged: (value) async {
          if (value) {
            await AccessibilityController.openSettings();
          }
        },
      ),
    );
  }
}
