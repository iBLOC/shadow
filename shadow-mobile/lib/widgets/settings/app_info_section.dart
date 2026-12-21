import 'package:flutter/material.dart';
import 'package:shadcn_ui/shadcn_ui.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../services/app_info_service.dart';
import '../../theme/app_tokens.g.dart';
import 'settings_row.dart';

/// 「应用信息」—— 设置 → 系统与诊断里的折叠块（2026-12-21）。
///
/// ## 它回答用户什么问题
///
/// 「我装的是哪一版？什么时候、从哪个提交编出来的？跑在什么档位的机器上？」
/// —— 报问题／对版本时，这四格是第一手事实。桌面端同一刀在设置 → 系统
/// 放了同一张卡 ⇒ ⇒ 两端**同一套事实**，各自从自己的宿主读真值
/// （桌面 = Tauri 命令 `app_build_info`；移动 = 宿主桥 `app_info`）。
///
/// ## ⚠️ 三态穷尽（读不到 ≠ 没有）
///
/// · **在途** ⇒ 什么都不画（折叠块默认收着，展开一瞬间就回来了）；
/// · **读不到**（桥不在／平台报错）⇒ 明说「读不到」—— **不许**拿
///   `0.0.0`／空串冒充数据；
/// · **取到了** ⇒ 四格照实画（值是宿主给的，Dart 不编）。
class AppInfoSection extends StatefulWidget {
  const AppInfoSection({super.key});

  @override
  State<AppInfoSection> createState() => _AppInfoSectionState();
}

class _AppInfoSectionState extends State<AppInfoSection> {
  /// `null` ＋ `_done == false` = 在途；`null` ＋ `_done == true` = 读不到。
  AppBuildInfo? _info;
  bool _done = false;

  @override
  void initState() {
    super.initState();
    _fetch();
  }

  Future<void> _fetch() async {
    final info = await AppInfoService.fetch();
    if (mounted) {
      setState(() {
        _info = info;
        _done = true;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final theme = ShadTheme.of(context);

    // 在途：折叠块默认收着 ⇒ 不占位（展开那一拍桥就答了）。
    if (!_done) return const SizedBox.shrink();

    // 读不到：明说 —— 不许静默吞掉让用户以为这一格坏了就该坏。
    if (_info == null) {
      return Padding(
        padding: const EdgeInsets.all(AppTokens.spaceLg),
        child: Text(
          l10n.settingsAppInfoUnreadable,
          style: theme.textTheme.small.copyWith(
            color: theme.colorScheme.destructive,
          ),
        ),
      );
    }

    final info = _info!;
    return SettingsBlock(
      children: [
        _valueRow(l10n.settingsAppInfoVersion, info.version, theme),
        _valueRow(l10n.settingsAppInfoBuildTime, info.buildTime, theme),
        _valueRow(l10n.settingsAppInfoCommit, info.buildCommit, theme),
        _valueRow(
          l10n.settingsAppInfoPlatform,
          // 系统档 ＋ 首选 ABI —— 「跑在什么档位的机器上」一格说完。
          'Android ${info.sdkInt} · ${info.abi}',
          theme,
        ),
      ],
    );
  }

  /// 一格信息行 —— 名在左、值在右（等宽小字、压深色）。
  Widget _valueRow(String label, String value, ShadThemeData theme) {
    return SettingsRow(
      dense: true,
      title: label,
      trailing: Text(
        value,
        style: theme.textTheme.small.copyWith(
          color: theme.colorScheme.mutedForeground,
        ),
      ),
    );
  }
}
