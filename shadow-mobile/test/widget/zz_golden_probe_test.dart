// 一次性探针 —— 把启动画面那张脸画成 PNG（真渲染），看效果用；不进仓。
// 用法：flutter test --update-goldens test/widget/zz_golden_probe_test.dart
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter/scheduler.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations_zh.dart';
import 'package:shadow_mobile/theme/glass_theme.dart';
import 'package:shadow_mobile/theme/theme_appearance.dart';
import 'package:shadow_mobile/widgets/brain/startup_face.dart';

class _Vsync implements TickerProvider {
  @override
  Ticker createTicker(TickerCallback onTick) => Ticker(onTick);
}

void main() {
  final out = Directory('C:/Users/87462/AppData/Local/Temp/startup-goldens');
  setUpAll(() async {
    await out.create(recursive: true);
    goldenFileComparator = LocalFileComparator(
      Uri.parse('file:///C:/Users/87462/AppData/Local/Temp/startup-goldens/'),
    );
    Future<ByteData> bytes(String path) async =>
        ByteData.sublistView(File(path).readAsBytesSync());
    // 一份**同时带拉丁与中日韩字形**的字体挂成一个族（测试环境没有系统回退字体）。
    final cjk = FontLoader('Probe')..addFont(bytes('C:/Windows/Fonts/Deng.ttf'));
    await cjk.load();
    final mono = FontLoader('monospace')
      ..addFont(bytes('C:/Windows/Fonts/consola.ttf'))
      ..addFont(bytes('C:/Windows/Fonts/Deng.ttf'));
    await mono.load();
    final icons = FontLoader('MaterialIcons')
      ..addFont(bytes(
        'C:/src/flutter/bin/cache/artifacts/material_fonts/MaterialIcons-Regular.otf',
      ));
    await icons.load();
  });

  void viewport(WidgetTester tester, {bool landscape = false}) {
    tester.view.physicalSize =
        landscape ? const Size(2400, 1080) : const Size(1080, 2400);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
  }

  ThemeData themed(Brightness b, ThemeAppearance a) => GlassTheme.build(
    a,
    b,
  ).copyWith(textTheme: GlassTheme.build(a, b).textTheme.apply(fontFamily: 'Probe'));

  Widget app({
    required StartupTone tone,
    required String title,
    String? detail,
    bool detailIsRaw = false,
    String? actionLabel,
    bool dark = true,
    bool animate = true,
    ThemeAppearance appearance = const ThemeAppearance(),
    bool landscape = false,
    Animation<double>? exit,
  }) {
    final b = dark ? Brightness.dark : Brightness.light;
    return MaterialApp(
      localizationsDelegates: const [
        AppLocalizations.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      supportedLocales: const [Locale('en'), Locale('zh')],
      locale: const Locale('zh'),
      theme: themed(Brightness.light, appearance),
      darkTheme: themed(Brightness.dark, appearance),
      themeMode: dark ? ThemeMode.dark : ThemeMode.light,
      home: RepaintBoundary(
        child: Scaffold(
          body: StartupFace(
            tone: tone,
            title: title,
            detail: detail,
            detailIsRaw: detailIsRaw,
            actionLabel: actionLabel,
            onAction: actionLabel == null ? null : () {},
            animate: animate,
            exit: exit,
          ),
        ),
      ),
    );
  }

  final zh = AppLocalizationsZh();

  Future<void> shoot(
    WidgetTester tester,
    String name,
    Widget widget, {
    Duration settle = const Duration(milliseconds: 1600),
    bool landscape = false,
  }) async {
    viewport(tester, landscape: landscape);
    await tester.pumpWidget(widget);
    await tester.pump(settle);
    await expectLater(find.byType(StartupFace), matchesGoldenFile(name));
  }

  testWidgets('01-starting-dark', (tester) async {
    await shoot(
      tester,
      '01-starting-dark-zh.png',
      app(
        tone: StartupTone.working,
        title: zh.brainStartupStarting,
        detail: zh.brainStartupHint,
      ),
    );
  });

  testWidgets('02-starting-light', (tester) async {
    await shoot(
      tester,
      '02-starting-light-zh.png',
      app(
        tone: StartupTone.working,
        title: zh.brainStartupStarting,
        detail: zh.brainStartupHint,
        dark: false,
      ),
    );
  });

  testWidgets('03-failed-dark', (tester) async {
    await shoot(
      tester,
      '03-failed-dark-zh.png',
      app(
        tone: StartupTone.broken,
        title: zh.brainStartupFailed,
        detail:
            'native boot failed: dlopen failed: library "libencephalon.so" not found',
        detailIsRaw: true,
        actionLabel: zh.brainStartupRetry,
      ),
    );
  });

  testWidgets('04-stopped-dark', (tester) async {
    await shoot(
      tester,
      '04-stopped-dark-zh.png',
      app(
        tone: StartupTone.halted,
        title: zh.brainStartupStopped,
        detail: zh.brainStartupStoppedHint,
        actionLabel: zh.brainStartupStart,
      ),
    );
  });

  testWidgets('05-failed-landscape', (tester) async {
    await shoot(
      tester,
      '05-failed-landscape-zh.png',
      app(
        tone: StartupTone.broken,
        title: zh.brainStartupFailed,
        detail: 'native boot failed: dlopen failed: library '
            '"libencephalon.so" not found — 再长一点的原话，看它怎么换行',
        detailIsRaw: true,
        actionLabel: zh.brainStartupRetry,
        landscape: true,
      ),
      landscape: true,
    );
  });

  testWidgets('06-starting-accent-indigo', (tester) async {
    await shoot(
      tester,
      '06-starting-accent-indigo-dark-zh.png',
      app(
        tone: StartupTone.working,
        title: zh.brainStartupStarting,
        detail: zh.brainStartupHint,
        appearance: const ThemeAppearance(accentSeed: Color(0xFF6366F1)),
      ),
    );
  });

  testWidgets('07-reduced-motion', (tester) async {
    await shoot(
      tester,
      '07-reduced-motion-dark-zh.png',
      app(
        tone: StartupTone.working,
        title: zh.brainStartupStarting,
        detail: zh.brainStartupHint,
        animate: false,
      ),
      settle: const Duration(milliseconds: 300),
    );
  });

  testWidgets('08-exit-mid', (tester) async {
    final exit = AnimationController(
      vsync: _Vsync(),
      duration: kStartupExitDuration,
    );
    addTearDown(exit.dispose);
    await shoot(
      tester,
      '08-exit-mid-zh.png',
      app(
        tone: StartupTone.working,
        title: zh.brainStartupStarting,
        detail: zh.brainStartupHint,
        exit: exit,
      ),
      settle: const Duration(milliseconds: 1500),
    );
    exit.value = 0.5;
    await tester.pump();
    await expectLater(
      find.byType(StartupFace),
      matchesGoldenFile('08b-exit-half-zh.png'),
    );
    await tester.pump(kStartupExitDuration);
  });
}
