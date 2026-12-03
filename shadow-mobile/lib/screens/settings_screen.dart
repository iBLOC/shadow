import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:shadcn_ui/shadcn_ui.dart';

import '../generated/l10n/app_localizations.dart';
import '../router/app_router.dart';
import '../services/accessibility_controller.dart';
import '../theme/app_tokens.g.dart';
import '../widgets/glass_app_bar.dart';
import '../widgets/glass_card.dart';
import '../widgets/log_panel_section.dart';
import '../widgets/settings/astryx_controls.dart';
import '../widgets/settings/appearance_section.dart';
import '../widgets/settings/background_run_settings_group.dart';
import '../widgets/settings/capability_grants_section.dart';
import '../widgets/settings/lan_brain_settings_group.dart';
import '../widgets/settings/memory_storage_section.dart';
import '../widgets/settings/memory_retention_section.dart';
import '../widgets/settings/memory_reset_section.dart';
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

/// 设置页 —— **4 组 + 高级折叠**，而不是 18 个平铺 tile。
///
/// ## 为什么分组（审计 F6）
///
/// 原来 18 个平铺 `ListTile` 混了四类不该在一起的东西：
/// 外观 / 子系统内部（TTS 独占 4 个 tile）/ 运维（logs / resonance / flows）
/// / 破坏性（重置引擎）。
///
/// 现在的结构：
///
/// ```
/// ① 外观        主题 · 主题色 · 玻璃强度 · 对话框背景
/// ② 语音与辅助  TTS（1 组 2 项）· 无障碍
/// ③ 运行时      内存 · 服务状态 · 模型仓库
/// ④ 连接        设备发现 · 局域网大脑 · 端脑流程 · 嵌入式大脑
///               （⚠️ 2026-11-20：共鸣那一格已摘 —— 共鸣只有网页版）
/// ⑤ 能力授权    日历读/写 · 联系人 · 短信 · 相册（每项独立一档）
/// ⚙ 高级（折叠） 日志 · 后端地址
/// ⚠ 危险操作     重置引擎（独立成块，二次确认）
/// ```
///
/// 破坏性操作**单独隔离**在最底部并要求确认 —— 它跟外观同列时，
/// 点错了不可逆。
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
                    children: [
                      SettingsBlock(children: const [AppearanceSectionBody()]),
                    ],
                  ),
                ],
              ),

              // ── ② 语音与辅助 ─────────────────────────────────────
              _Section(
                children: [
                  SettingsGroup(
                    title: l10n.settingsGroupVoice,
                    icon: Icons.mic_none,
                    children: [
                      SettingsBlock(children: const [TtsSettingsGroup()]),
                      const SettingSeparator(),
                      const AccessibilityRow(),
                    ],
                  ),
                ],
              ),

              // ── ③ 运行时 ─────────────────────────────────────────
              _Section(
                children: [
                  SettingsGroup(
                    title: l10n.settingsGroupRuntime,
                    icon: Icons.memory,
                    children: [
                      const MemoryUsageBlock(),
                      const SettingSeparator(),
                      const ServiceStatusBlock(),
                      const SettingSeparator(),
                      // v2.9 — 后台常驻（前台服务保活）。
                      const BackgroundRunSettingsGroup(),
                    ],
                  ),
                ],
              ),

              // ── ④ 连接 ───────────────────────────────────────────
              _Section(
                children: [
                  SettingsGroup(
                    title: l10n.settingsGroupConnections,
                    icon: Icons.hub_outlined,
                    children: [
                      SettingsBlock(
                        children: [
                          _NavRow(
                            icon: Icons.wifi_find,
                            title: l10n.settingsDeviceDiscovery,
                            subtitle: l10n.settingsDeviceDiscoveryDesc,
                            onTap: () => context.push('/discovery'),
                          ),
                          const SettingSeparator(),
                          _NavRow(
                            icon: Icons.account_tree,
                            title: l10n.telencephalonFlows,
                            subtitle: l10n.telencephalonFlowsDesc,
                            onTap: () => context.push('/flows'),
                          ),
                          const SettingSeparator(),
                          _NavRow(
                            icon: Icons.badge_outlined,
                            title: l10n.identityTitle,
                            subtitle: l10n.identityTitleDesc,
                            onTap: () => context.push(AppRoutes.identity),
                          ),
                        ],
                      ),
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
                    children: [
                      SettingsBlock(
                        children: const [CapabilityGrantsSection()],
                      ),
                    ],
                  ),
                ],
              ),

              // ── 记忆存储 ──────────────────────────────────────
              //
              // ⚠️ 真相源是端脑配置中心（`hippocampus` 段），不是 App 本地
              // 配置 —— 桌面端同一张卡片写的是同一份东西 ⇒ 两端不会各说一套。
              _Section(
                children: [
                  SettingsGroup(
                    title: l10n.memoryStorageTitle,
                    icon: Icons.storage_outlined,
                    description: l10n.memoryStorageDesc,
                    children: const [
                      SettingsBlock(
                        children: [MemoryStorageSection()],
                      ),
                    ],
                  ),
                ],
              ),

              // ── 记忆保留 ──────────────────────────────────────
              //
              // ⚠️ **「多久遗忘」是另一格，不是存储的附属**（2026-12-02）——
              // 存储说「落在哪」，保留期说「留多久」⇒ ⇒ 真相源都在端脑配置
              // 中心，但**两个段**（`hippocampus` 与 `memory`）。
              _Section(
                children: [
                  SettingsGroup(
                    title: l10n.memoryRetentionTitle,
                    icon: Icons.timer_outlined,
                    description: l10n.memoryRetentionDesc,
                    children: const [
                      SettingsBlock(
                        children: [MemoryRetentionSection()],
                      ),
                    ],
                  ),
                ],
              ),

              // ── 完全重置所有记忆 ─────────────────────────────
              //
              // ⚠️ **核按钮**（2026-12-03）—— 用户逐字要的那一格：**打字确认
              // 才触发**。它排在保留期之后 ⇒ ⇒ 「留多久」与「全清掉」是两格，
              // 不许混成一句。
              _Section(
                children: [
                  SettingsGroup(
                    title: l10n.memoryResetTitle,
                    icon: Icons.delete_forever_outlined,
                    description: l10n.memoryResetDesc,
                    children: const [
                      SettingsBlock(
                        children: [MemoryResetSection()],
                      ),
                    ],
                  ),
                ],
              ),

              // ── 零信任 ────────────────────────────────────────
              //
              // ⚠️ 这一层是**这台手机在零信任网里的角色**（连远端大脑／
              // 发布本机大脑／不走）⇒ ⇒ 与「能力授权」那种逐项开关**不是**
              // 一回事 ⇒ ⇒ 单独一节，别混进去。
              _Section(
                children: [
                  SettingsGroup(
                    title: l10n.zitiGroup,
                    icon: Icons.hub_outlined,
                    description: l10n.zitiGroupDesc,
                    children: [
                      SettingsBlock(
                        children: const [ZitiSettingsGroup()],
                      ),
                    ],
                  ),
                ],
              ),

              // ── 局域网大脑发现 ────────────────────────────────
              //
              // ⚠️ 2026-11-13 删「端脑地址手工表单」时说好的「发现式选择器」
              // （那一刀台账 U+3532）—— 后端只能**选**不能填：扫桌面端
              // 自报的 `_ibloc-brain._tcp`，选完探活、贴凭据、落配置槽。
              // 与零信任那一节是**并列的两种远端形态**（明文直连 vs 零信任网）
              // ⇒ 单独一节，别混进去。
              _Section(
                children: [
                  SettingsGroup(
                    title: l10n.lanBrainGroupTitle,
                    icon: Icons.lan_outlined,
                    description: l10n.lanBrainGroupDesc,
                    children: [
                      SettingsBlock(
                        children: const [LanBrainSettingsGroup()],
                      ),
                    ],
                  ),
                ],
              ),

              // ── 高级（折叠）──────────────────────────────────────
              _Section(
                children: [
                  SettingsGroup(
                    title: l10n.settingsGroupAdvanced,
                    icon: Icons.tune,
                    description: l10n.settingsGroupAdvancedDesc,
                    children: [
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
                      const SettingSeparator(),
                      // 「端脑后端地址」手工表单**已删**（2026-11-13 产品裁定）：
                      // 客户端不再允许直接填地址 —— 后端只能**选**零信任/局域网里
                      // 的程序（发现式选择器另刀做）；「大脑」在端脑的**上一层**，
                      // 这张面本来就不该叫「设置端脑地址」。
                      // 配置字段（BaseUrl/AdminToken/ShadowKey）保留为**内部槽位**：
                      // 读面不动（存量与将来的选择器共用它），写面从界面上收口。
                      // 大脑运行时（嵌入式大脑）—— **子系统内部**的面：
                      // 状态 / 启停 / 推理探针。模型选择已收到能力 tab
                      // （默认模型首卡＋叶区 Agents 页），这里不再管模型。
                      _NavRow(
                        icon: Icons.psychology_alt,
                        title: l10n.settingsEncephalonEmbedded,
                        subtitle: l10n.settingsEncephalonEmbeddedDesc,
                        onTap: () => context.push(AppRoutes.telencephalon),
                      ),
                    ],
                  ),
                ],
              ),

              // ── 危险操作（隔离）─────────────────────────────────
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
