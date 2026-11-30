import 'package:flutter/material.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../theme/app_colors.dart';
import '../widgets/glass_app_bar.dart';
import '../widgets/brain/bookkeeping_panel.dart';

/// **账目页**（`/bookkeeping` 深链）—— 与「记忆」tab 里那一格**同一份实现**
/// （`BookkeepingPanel`）⇒ ⇒ 不重写一份页面，两处永远说同一件事。
class BookkeepingScreen extends StatelessWidget {
  const BookkeepingScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Scaffold(
      appBar: GlassAppBar(title: l10n.bookkeepingTitle),
      body: Container(
        decoration: BoxDecoration(
          gradient: isDark ? AppColors.darkGradient : AppColors.lightGradient,
        ),
        child: SafeArea(child: const BookkeepingPanel()),
      ),
    );
  }
}
