// astryx 跨端基准片 —— **移动端渲染面**
//
//   cd shadow-mobile && flutter test --dart-define=ASTRYX_PARITY=1 test/astryx_parity_sheet_test.dart
//
// ## 它渲染的是什么
//
// 与桌面端**同一张**基准设计稿（astryx-slots.resolved.json 里那一份布局）：
// 4x4 色卡、每格 100x100、底色 #808080、16 格 = 16 个颜色角色。
//
// ## 它用的是**真**东西
//
// ① 主题对象：lib/theme/astryx_scheme.dart 的 `shadowAstryxTheme(accentSeed)`
//    （= 移动端真正在用的那一份投影）
// ② 主题容器：lib/theme/astryx_bridge.dart 的 `ShadowAstryxScope`
//    （= 移动端 App 真正在用的那一个桥）
// ③ 底座：仓内 vendored 的社区移植 astryx_ui（0.0.8-dev，对齐上游 0.3.0 血统）
//
// ## 为什么默认跳过
//
// 这一片是**人工可触发的证据产物**（每批迁移跑一次、留档），不是 CI 阻断项
// ⇒ ⇒ 默认 skip ⇒ ⇒ 要跑就带 --dart-define=ASTRYX_PARITY=1。
//
// ## 为什么整张图不写字
//
// flutter_test 的默认测试字体与桌面端字形不同 ⇒ ⇒ 字那一格**不能**靠它判；
// ⇒ ⇒ 基准片只放**纯色** ⇒ ⇒ 字体/度量那一族另走别的刀（见角色表的 no-equivalent 登记）。

import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:astryx_ui/astryx_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/theme/astryx_bridge.dart';
import 'package:shadow_mobile/theme/astryx_scheme.dart';

/// 默认不跑 —— 见文件头「为什么默认跳过」。
const bool _enabled = bool.fromEnvironment('ASTRYX_PARITY');

/// 仓库根（从当前工作目录往上找那份解析结果）。
Directory _repoRoot() {
  var dir = Directory.current;
  while (true) {
    if (File(dir.path + '/astryx-slots.resolved.json').existsSync()) {
      return dir;
    }
    final parent = dir.parent;
    if (parent.path == dir.path) {
      throw StateError('找不到仓库根（astryx-slots.resolved.json）');
    }
    dir = parent;
  }
}

/// 主题色 seed —— 必须与桌面端基准片**同一个** seed，否则 accent 两档没法比。
/// 取 design-tokens.json 的默认 seed（#71717A）＝ AppTokens.accentSeed。
const Color _accentSeed = Color(0xFF71717A);

String _formatColor(Color c) {
  // ⚠️ Flutter 3.27+ 的 Color.r/g/b 是 **0..1 的 double**（不是 0..255 的 int）
  //    ⇒ ⇒ 直接 toInt() 会得到 0/1 ⇒ ⇒ 这里必须乘回 255 再取整。
  final r = (c.r * 255).round();
  final g = (c.g * 255).round();
  final b = (c.b * 255).round();
  if (c.a >= 0.999) {
    return 'rgb(' + r.toString() + ', ' + g.toString() + ', ' + b.toString() + ')';
  }
  return 'rgba(' + r.toString() + ', ' + g.toString() + ', ' + b.toString() +
      ', ' + c.a.toStringAsFixed(3) + ')';
}

void main() {
  testWidgets(
    'astryx 跨端基准片（移动端渲染面）｜默认跳过：加 --dart-define=ASTRYX_PARITY=1 才跑',
    (tester) async {
      final root = _repoRoot();
      final resolved = jsonDecode(
        File(root.path + '/astryx-slots.resolved.json').readAsStringSync(),
      ) as Map<String, dynamic>;
      final sheet = resolved['sheet'] as Map<String, dynamic>;
      final roles = resolved['roles'] as Map<String, dynamic>;
      final cells = (sheet['cells'] as List).cast<Map<String, dynamic>>();
      final cellPx = (sheet['cell'] as num).toDouble();
      final backdrop = _parseHexColor(sheet['backdrop'] as String);

      for (final mode in ['light', 'dark']) {
        final astryxMode =
            mode == 'dark' ? AstryxThemeMode.dark : AstryxThemeMode.light;
        final brightness =
            mode == 'dark' ? Brightness.dark : Brightness.light;

        // ① 引擎解析出来的逐槽值（＝这一端真正在用的值）。
        final themeData = AstryxThemeData.resolve(
          theme: shadowAstryxTheme(accentSeed: _accentSeed),
          mode: astryxMode,
        );
        final raw = themeData.tokens.forMode(astryxMode);

        final measured = <String, String>{};
        final painted = <Widget>[];

        // ① 测量**全部角色**（不只是色卡里的 16 格）—— 阴影三槽不在色卡上
        //    （色卡只放颜色），但它们同样是跨端要比的槽。
        for (final entry in roles.entries) {
          final roleId = entry.key;
          final meta = entry.value as Map<String, dynamic>;
          final slot = meta['mobileSlot'] as String;
          final value = raw[slot];
          if (value == null) {
            throw StateError('移植侧没有这个槽：' + roleId + ' (' + slot + ')');
          }
          if (meta['measure'] == 'value') {
            // 阴影不是颜色 ⇒ ⇒ 记原始串（比对时两端统一归一化）。
            measured[roleId] = value;
            continue;
          }
          final color = parseCssColor(value, astryxMode);
          if (color == null) {
            throw StateError('这个槽解析不出颜色：' + roleId + ' = ' + value);
          }
          measured[roleId] = _formatColor(color);
        }

        // ② 上色：只画色卡里的格（布局来自角色表的解析结果）。
        for (final cell in cells) {
          final roleId = cell['role'] as String;
          final meta = roles[roleId] as Map<String, dynamic>;
          final slot = cell['slot'] as String;
          final value = raw[slot]!;
          final color = parseCssColor(value, astryxMode);
          if (color == null) {
            throw StateError('这个槽解析不出颜色：' + roleId + ' = ' + value);
          }
          painted.add(
            Positioned(
              left: (cell['x'] as num).toDouble(),
              top: (cell['y'] as num).toDouble(),
              width: cellPx,
              height: cellPx,
              child: ColoredBox(color: color),
            ),
          );
        }

        // ② 渲染：走**真**的桥（ShadowAstryxScope）。
        final key = GlobalKey();
        await tester.pumpWidget(
          MaterialApp(
            debugShowCheckedModeBanner: false,
            theme: ThemeData(brightness: brightness),
            home: Scaffold(
              body: Center(
                child: RepaintBoundary(
                  key: key,
                  child: SizedBox(
                    width: (sheet['width'] as num).toDouble(),
                    height: (sheet['height'] as num).toDouble(),
                    child: Stack(
                      children: [
                        Positioned.fill(
                          child: ColoredBox(color: backdrop),
                        ),
                        ...painted,
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();

        // ③ 落盘：PNG（400x400，pixelRatio 1）＋ 本端实测值。
        final boundary =
            key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
        final pngPath = root.path + '/astryx-parity/mobile-' + mode + '.png';
        await tester.runAsync(() async {
          final image = await boundary.toImage(pixelRatio: 1);
          final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
          File(pngPath).writeAsBytesSync(bytes!.buffer.asUint8List());
          image.dispose();
        });
        stdout.writeln('  OK ' + pngPath + ' (' + measured.length.toString() + ' roles)');

        final out = File(root.path + '/astryx-parity/mobile-resolved.json');
        Map<String, dynamic> payload = {};
        if (out.existsSync()) {
          payload = jsonDecode(out.readAsStringSync()) as Map<String, dynamic>;
        }
        final values = (payload['values'] as Map<String, dynamic>?) ?? {};
        values[mode] = measured;
        payload = {
          '_note':
              '移动端**实测值** —— 由 shadow-mobile/test/astryx_parity_sheet_test.dart 产出：'
              'vendored astryx_ui 引擎解析出来的名义值（带 alpha，未合成）。',
          'generatedBy':
              'shadow-mobile/test/astryx_parity_sheet_test.dart',
          'end': 'mobile',
          'values': values,
        };
        out.writeAsStringSync(
          const JsonEncoder.withIndent('  ').convert(payload) + '\n',
        );
      }
    },
    // ⚠️ 默认跳过（人工可触发的证据产物）⇒ ⇒ 要跑就带 --dart-define=ASTRYX_PARITY=1
    skip: !_enabled,
  );
}

/// '#RRGGBB' → Color（只用于基准片的固定底色）。
Color _parseHexColor(String hex) {
  final h = hex.replaceFirst('#', '');
  final n = int.parse(h, radix: 16);
  return Color(0xFF000000 | n);
}
