import 'package:flutter/material.dart';

import '../generated/l10n/app_localizations.dart';
import '../theme/app_colors.dart';
import '../widgets/brain/ontology_browser_panel.dart';
import '../widgets/glass_app_bar.dart';

/// **本体浏览器屏**（`/ontology-browser` 深链）—— 与「记忆」中心里
/// 「本体」那一面**同一份实现**（[OntologyBrowserPanel]）⇒ ⇒ 不重写
/// 一份页面，两处永远说同一件事。
class OntologyBrowserScreen extends StatelessWidget {
  const OntologyBrowserScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Scaffold(
      appBar: GlassAppBar(title: l10n.ontologyBrowserTitle),
      body: Container(
        decoration: BoxDecoration(
          gradient: isDark ? AppColors.darkGradient : AppColors.lightGradient,
        ),
        child: SafeArea(child: const OntologyBrowserPanel()),
      ),
    );
  }
}
