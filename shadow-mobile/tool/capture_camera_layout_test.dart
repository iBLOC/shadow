import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/services/in_app_camera_service.dart';
import 'package:shadow_mobile/widgets/chat/in_app_camera_overlay.dart';

/// **形态读数截图** —— 「相机打开时，那块面板到底占多少屏」。
///
/// ⚠️ 这**不是**真机截图（真机那格要人拿手机拍）⇒ ⇒ 它量的是**几何**：
/// 手机分辨率（1080×2400）下，相机面板的上下边界落在哪 ⇒ ⇒ 白边在不在。
/// ⇒ ⇒ 同一份脚本在**改前／改后**两棵树上各跑一次 ⇒ ⇒ A/B 两张图。
class _FakeDriver implements InAppCameraDriver {
  bool opened = false;

  @override
  bool get isReady => opened;

  @override
  bool get isRecording => false;

  @override
  bool get isFrontCamera => false;

  @override
  Future<InAppCameraOpenStatus> open({
    bool useFrontCamera = false,
    bool needAudio = false,
  }) async {
    opened = true;
    return InAppCameraOpenStatus.ok;
  }

  /// 预览用渐变占位（真机是摄像头画面）⇒ ⇒ 只量几何，不假装是画面。
  @override
  Widget buildPreview() => const DecoratedBox(
    decoration: BoxDecoration(
      gradient: LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        colors: [Color(0xFF9FB4C9), Color(0xFF43566B)],
      ),
    ),
  );

  @override
  Future<String?> takePhoto() async => null;

  @override
  Future<bool> startRecording() async => false;

  @override
  Future<String?> stopRecording() async => null;

  @override
  Future<bool> switchCamera() async => false;

  @override
  Future<void> close() async {}
}

/// 聊天页的**形状**替身 —— 只求跟真机那张截图一样：上面一条标题栏、
/// 中间一大片白（空会话）、下面一条底 tab。
Widget _chatShell({required Widget overlay}) {
  Widget navItem(IconData icon, String label, {bool active = false}) {
    return Expanded(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(icon, size: 22, color: active ? const Color(0xFF3B3B44) : const Color(0xFF7A7A84)),
          const SizedBox(height: 4),
          Text(
            label,
            style: TextStyle(
              fontSize: 11,
              color: active ? const Color(0xFF1A1A1F) : const Color(0xFF6B6B75),
            ),
          ),
        ],
      ),
    );
  }

  return MaterialApp(
    locale: const Locale('zh'),
    localizationsDelegates: AppLocalizations.localizationsDelegates,
    supportedLocales: AppLocalizations.supportedLocales,
    home: Scaffold(
      backgroundColor: Colors.white,
      appBar: AppBar(
        backgroundColor: Colors.white,
        elevation: 0,
        titleSpacing: 16,
        title: const Row(
          children: [
            Icon(Icons.chat_bubble_outline, size: 20, color: Color(0xFF3B3B44)),
            SizedBox(width: 8),
            Text(
              '影',
              style: TextStyle(
                fontSize: 18,
                fontWeight: FontWeight.w600,
                color: Color(0xFF1A1A1F),
              ),
            ),
          ],
        ),
        actions: const [
          IconButton(icon: Icon(Icons.history, size: 22), onPressed: null),
          Padding(
            padding: EdgeInsets.only(right: 12),
            child: CircleAvatar(
              radius: 14,
              backgroundColor: Color(0xFF9AA7B8),
            ),
          ),
        ],
      ),
      bottomNavigationBar: Container(
        height: 78,
        color: Colors.white,
        child: Row(
          children: [
            navItem(Icons.chat_bubble_outline, '对话', active: true),
            navItem(Icons.check_circle_outline, '任务'),
            navItem(Icons.memory, '记忆'),
            navItem(Icons.auto_awesome, '能力'),
          ],
        ),
      ),
      body: Stack(
        children: [
          const ColoredBox(color: Colors.white),
          overlay,
        ],
      ),
    ),
  );
}

void main() {
  testWidgets('capture: 相机打开时的屏面形态', (tester) async {
    // ⚠ 手机分辨率：1080×2400 物理、DPR 3 ⇒ ⇒ 逻辑 360×800。
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 3.0;
    // ⚠ 状态栏内衬（真机 ≈ 36dp）⇒ ⇒ 标题栏的位置跟真机一致。
    tester.view.padding = const FakeViewPadding(top: 108);
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    addTearDown(tester.view.resetPadding);

    final driver = _FakeDriver();

    await tester.pumpWidget(
      RepaintBoundary(
        key: const Key('capture_root'),
        child: _chatShell(
          overlay: InAppCameraOverlay(
            mode: InAppCameraMode.photo,
            driverFactory: () => driver,
            onCaptured: (_) {},
            onCancel: () {},
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    // ⚠️ **承重断言**（R2：不许零断言）—— 这一族量的是「面板占多少屏」。
    final panel = tester.getRect(find.byKey(const Key('in_app_camera_panel')));
    expect(panel.width, 360); // 面板**占满宽**
    expect(panel.height, greaterThan(0)); // 面板**不是零高**
    expect(panel.bottom, lessThanOrEqualTo(800)); // 面板**不越过屏幕底边**
    expect(
      find.byKey(const Key('in_app_camera_shutter')),
      findsOneWidget,
    ); // 快门在
    expect(
      find.byKey(const Key('in_app_camera_close')),
      findsOneWidget,
    ); // 关闭钮在
    // ignore: avoid_print
    print('PANEL_RECT=$panel');

    // ⚠️ 输出路径**没有**早退守卫 ⇒ ⇒ 断言永远都跑得到。
    final out = Platform.environment['CAMERA_CAPTURE_OUT'] ??
        '${Directory.systemTemp.path}/shadow-camera-capture.png';

    await tester.runAsync(() async {
      final boundary = tester.renderObject<RenderRepaintBoundary>(
        find.byKey(const Key('capture_root')),
      );
      final image = await boundary.toImage(pixelRatio: 3.0);
      final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
      final file = File(out);
      file.parent.createSync(recursive: true);
      file.writeAsBytesSync(bytes!.buffer.asUint8List());
      // ignore: avoid_print
      print('WROTE=${file.path} bytes=${bytes.lengthInBytes}');
    });
  });
}
