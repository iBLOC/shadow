import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/services/in_app_camera_service.dart';
import 'package:shadow_mobile/widgets/chat/in_app_camera_overlay.dart';

/// **相机叠加层**的判据 —— 「自己拍、不走系统相机」＋「叠在聊天页上」那一族。
///
/// ⚠️ 2026-11-16 那一刀把相机从「独立页面」改成「叠在聊天页上的一层」
/// ⇒ ⇒ 这一族钉的是：
///   ❶ 相机**开不起来** ⇒ ⇒ **说真话**（权限被拒／没摄像头／打开失败，
///      三件事**分开说** ⇒ ⇒ 不许黑屏装死）；
///   ❷ 拍照成功 ⇒ ⇒ **带着路径**回调出去（照片能进候选）；
///   ❸ 拍照失败 ⇒ ⇒ 说真话（不许静默、不许假装拍好了）；
///   ❹ 录像：第一次点快门开始录、第二次点停止 ⇒ ⇒ 带**视频**路径回调；
///   ❺ 取消 ⇒ ⇒ **不带任何东西**（不许挂半截附件）＋ 摄像头**必须**释放；
///   ❻ 快门／关闭／翻转都有**无障碍标签**（读屏能念出来）；
///   ❼ **叠加**：相机叠上来时，**聊天页那一层不许消失**（跳页就会消失）；
///   ❽ **形态**：**默认全屏**（头上不留白边）＋ 点预览收成半屏（聊天露着）；
///   ❾ **白边那一刀**：相机这一层**盖住 AppBar 与底 tab** ⇒ ⇒ 聊天页的
///      上半截（空会话时＝白底）**没有机会露出来**。
///
/// ⚠️ 判据**不能**依赖 camera 插件（它在测试环境里起不来）⇒ ⇒ 用假驱动。
class _FakeDriver implements InAppCameraDriver {
  _FakeDriver({
    this.openStatus = InAppCameraOpenStatus.ok,
    this.photoFails = false,
  });

  final InAppCameraOpenStatus openStatus;
  final bool photoFails;

  final String photoPath = '/tmp/fake_photo.jpg';
  final String recordPath = '/tmp/fake_video.mp';

  bool opened = false;
  bool closed = false;
  bool recording = false;
  int photoCalls = 0;

  @override
  bool get isReady => opened && openStatus == InAppCameraOpenStatus.ok;

  @override
  bool get isRecording => recording;

  @override
  bool get isFrontCamera => false;

  @override
  Future<InAppCameraOpenStatus> open({
    bool useFrontCamera = false,
    bool needAudio = false,
  }) async {
    opened = true;
    return openStatus;
  }

  /// 原始帧的宽高比（横放那一档）—— 16:9 ⇒ ⇒ 竖屏时那一帧是 9:16。
  @override
  double? get previewAspectRatio => 16 / 9;

  /// 预览框带一把**尺子**（key）⇒ ⇒ 判据能量它**在屏上到底多宽多高**
  /// ⇒ ⇒ 「画面有没有被拉变形」这件事**量得出来**。
  @override
  Widget buildPreview() => const SizedBox(
    key: Key('fake_camera_frame'),
    width: 9,
    height: 16,
    child: ColoredBox(color: Colors.black),
  );

  @override
  Future<String?> takePhoto() async {
    photoCalls++;
    return photoFails ? null : photoPath;
  }

  @override
  Future<bool> startRecording() async {
    recording = true;
    return true;
  }

  @override
  Future<String?> stopRecording() async {
    recording = false;
    return recordPath;
  }

  @override
  Future<bool> switchCamera() async => true;

  @override
  Future<void> close() async {
    closed = true;
  }
}

void main() {
  /// 造一个「聊天页 ＋ 相机叠上来」的壳。
  ///
  /// ⚠️ [chat_underlay] 代表**聊天页那一层** —— 相机叠上来时它必须还在
  /// ⇒ ⇒ 跳页的话它会**整块消失**（那就不是一体化了）。
  ///
  /// ⚠️ 2026-12-17（白边那一刀）：这个壳**故意带 AppBar 与底 tab**
  /// ⇒ ⇒ 「相机这一层盖不盖得住它们」才有东西可量 ⇒ ⇒ 白边那一刀
  /// （真机：相机浮在一大片白边上）才有判据。
  Widget host(
    _FakeDriver driver,
    InAppCameraMode mode, {
    required void Function(InAppCameraCapture) onCaptured,
    required void Function() onCancel,
  }) {
    // ⚠️ 聊天页真实行为：**拍完／取消 ⇒ ⇒ 这一层从树上摘掉**
    // ⇒ ⇒ 相机被 dispose ⇒ ⇒ 摄像头**必须**释放。
    // ⇒ ⇒ 这里必须真的把它摘掉 ⇒ ⇒ 不许「挂着不走」。
    var showCamera = true;
    return MaterialApp(
      locale: const Locale('zh'),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: Scaffold(
        appBar: AppBar(title: const Text('影')),
        bottomNavigationBar: const SizedBox(
          key: Key('bottom_nav'),
          height: 60,
          child: ColoredBox(color: Colors.grey),
        ),
        body: StatefulBuilder(
          builder: (context, setState) => Stack(
            children: [
              const SizedBox(key: Key('chat_underlay'), height: 120),
              if (showCamera)
                InAppCameraOverlay(
                  mode: mode,
                  driverFactory: () => driver,
                  onCaptured: (c) {
                    onCaptured(c);
                    setState(() => showCamera = false);
                  },
                  onCancel: () {
                    onCancel();
                    setState(() => showCamera = false);
                  },
                ),
            ],
          ),
        ),
      ),
    );
  }

  double screenHeight(WidgetTester tester) {
    // ⚠️ 视口高度 = Scaffold 的高度（host 里就一个 Scaffold ⇒ 唯一）。
    return tester.getSize(find.byType(Scaffold)).height;
  }

  /// **真机是竖屏**（1080×2400 ／ DPR 3 ⇒ ⇒ 360×800 逻辑像素）。
  ///
  /// ⚠️ 为什么判据必须跑在竖屏里：这一族要判「那一帧比屏**宽**还是比屏**窄**」
  /// ⇒ ⇒ 算错就选错摆法（铺满／完整）⇒ ⇒ 而测试视口默认是 **800×600 横着**
  /// ⇒ ⇒ 不改的话这一格永远算反 ⇒ ⇒ 判据是假绿。
  void usePhoneViewport(WidgetTester tester) {
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 3.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
  }

  testWidgets('❶ 相机开不起来（权限被拒）⇒ ⇒ **说真话**', (tester) async {
    usePhoneViewport(tester);
    final driver = _FakeDriver(
      openStatus: InAppCameraOpenStatus.permissionDenied,
    );
    await tester.pumpWidget(
      host(driver, InAppCameraMode.photo, onCaptured: (_) {}, onCancel: () {}),
    );
    await tester.pumpAndSettle();

    expect(find.text('相机权限被拒绝'), findsOneWidget);
    // 不许停在「转圈」上装死。
    expect(find.byType(CircularProgressIndicator), findsNothing);
    // 也不许拿别的错来糊弄（权限 ≠ 没摄像头）。
    expect(find.text('相机不可用'), findsNothing);
  });

  testWidgets('❶b 没有摄像头 ⇒ ⇒ 说的是「相机不可用」（不跟权限混）', (tester) async {
    usePhoneViewport(tester);
    final driver = _FakeDriver(openStatus: InAppCameraOpenStatus.noCamera);
    await tester.pumpWidget(
      host(driver, InAppCameraMode.photo, onCaptured: (_) {}, onCancel: () {}),
    );
    await tester.pumpAndSettle();

    expect(find.text('相机不可用'), findsOneWidget);
    expect(find.text('相机权限被拒绝'), findsNothing);
  });

  testWidgets('❶c 打开失败 ⇒ ⇒ 说的是「相机打开失败」', (tester) async {
    usePhoneViewport(tester);
    final driver = _FakeDriver(openStatus: InAppCameraOpenStatus.failed);
    await tester.pumpWidget(
      host(driver, InAppCameraMode.photo, onCaptured: (_) {}, onCancel: () {}),
    );
    await tester.pumpAndSettle();

    expect(find.text('相机打开失败'), findsOneWidget);
    expect(find.text('相机权限被拒绝'), findsNothing);
  });

  testWidgets('❷ 拍照成功 ⇒ ⇒ **带着路径**回调出去（照片能进候选）', (tester) async {
    usePhoneViewport(tester);
    InAppCameraCapture? got;
    final driver = _FakeDriver();

    await tester.pumpWidget(
      host(
        driver,
        InAppCameraMode.photo,
        onCaptured: (c) => got = c,
        onCancel: () {},
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.byKey(const Key('in_app_camera_shutter')));
    await tester.pumpAndSettle();

    expect(got, isNotNull);
    expect(got!.path, '/tmp/fake_photo.jpg');
    expect(got!.isVideo, isFalse);
    expect(driver.photoCalls, 1);
  });

  testWidgets('❸ 拍照失败 ⇒ ⇒ 说真话（不静默、不假装拍好了）', (tester) async {
    usePhoneViewport(tester);
    InAppCameraCapture? got;
    final driver = _FakeDriver(photoFails: true);

    await tester.pumpWidget(
      host(
        driver,
        InAppCameraMode.photo,
        onCaptured: (c) => got = c,
        onCancel: () {},
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.byKey(const Key('in_app_camera_shutter')));
    await tester.pumpAndSettle();

    expect(find.text('拍摄失败'), findsOneWidget);
    expect(got, isNull);
  });

  testWidgets('❹ 录像：第一次点快门开始录、第二次点停止 ⇒ ⇒ 带**视频**路径回调', (tester) async {
    usePhoneViewport(tester);
    InAppCameraCapture? got;
    final driver = _FakeDriver();

    await tester.pumpWidget(
      host(
        driver,
        InAppCameraMode.video,
        onCaptured: (c) => got = c,
        onCancel: () {},
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.byKey(const Key('in_app_camera_shutter')));
    await tester.pump();
    expect(driver.recording, isTrue);

    await tester.tap(find.byKey(const Key('in_app_camera_shutter')));
    await tester.pumpAndSettle();

    expect(got, isNotNull);
    expect(got!.isVideo, isTrue);
    expect(got!.path, '/tmp/fake_video.mp');
    expect(driver.recording, isFalse);
  });

  testWidgets('❺ 取消 ⇒ ⇒ 不带任何东西 ＋ 摄像头**必须**释放', (tester) async {
    usePhoneViewport(tester);
    var cancelled = false;
    final driver = _FakeDriver();

    await tester.pumpWidget(
      host(
        driver,
        InAppCameraMode.photo,
        onCaptured: (_) {},
        onCancel: () => cancelled = true,
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.byKey(const Key('in_app_camera_close')));
    await tester.pumpAndSettle();

    expect(cancelled, isTrue);
    expect(driver.closed, isTrue);
  });

  testWidgets('❻ 快门／关闭／翻转都有**无障碍标签**（读屏能念出来）', (tester) async {
    usePhoneViewport(tester);
    final handle = tester.ensureSemantics();
    final driver = _FakeDriver();

    await tester.pumpWidget(
      host(driver, InAppCameraMode.photo, onCaptured: (_) {}, onCancel: () {}),
    );
    await tester.pumpAndSettle();

    expect(find.bySemanticsLabel('拍照'), findsOneWidget);
    expect(find.bySemanticsLabel('关闭'), findsOneWidget);
    expect(find.bySemanticsLabel('翻转'), findsOneWidget);
    handle.dispose();
  });

  testWidgets('❼ 相机是**叠在聊天页上**的 ⇒ ⇒ 聊天页那一层**不许消失**', (tester) async {
    usePhoneViewport(tester);
    final driver = _FakeDriver();

    await tester.pumpWidget(
      host(driver, InAppCameraMode.photo, onCaptured: (_) {}, onCancel: () {}),
    );
    await tester.pumpAndSettle();

    // 聊天页那一层还在 ⇒ ⇒ 不是「跳页」而是「叠加」。
    expect(find.byKey(const Key('chat_underlay')), findsOneWidget);

    // ⚠️ 2026-12-17：相机这一层**搬进根 Overlay**了 ⇒ ⇒ 它**不在**聊天页的
    // 子树里 ⇒ ⇒ 机械保证：它盖得住 AppBar／底 tab ⇒ ⇒ 头上不会露白边。
    final panel = find.byKey(const Key('in_app_camera_panel'));
    expect(
      find.ancestor(of: panel, matching: find.byType(Overlay)),
      findsWidgets,
    );
    expect(
      find.ancestor(
        of: panel,
        matching: find.byKey(const Key('chat_underlay')),
      ),
      findsNothing,
    );
  });

  testWidgets('❽ 默认**全屏**（头上不留白边）＋ 点预览收成半屏（聊天露着）', (tester) async {
    usePhoneViewport(tester);
    final driver = _FakeDriver();

    await tester.pumpWidget(
      host(driver, InAppCameraMode.photo, onCaptured: (_) {}, onCancel: () {}),
    );
    await tester.pumpAndSettle();

    final h = screenHeight(tester);
    final panelKey = find.byKey(const Key('in_app_camera_panel'));

    // ⚠️ **默认全屏** ⇒ ⇒ 相机从屏幕顶一路铺到屏幕底 ⇒ ⇒ 头上没有白边。
    final full = tester.getSize(panelKey);
    expect(full.height, closeTo(h, 1));
    expect(tester.getRect(panelKey).top, 0);

    // 点预览 ⇒ ⇒ 收成半屏 ⇒ ⇒ 聊天**露着**（「一体化」那个能力不许丢）。
    await tester.tap(find.byKey(const Key('in_app_camera_preview')));
    await tester.pumpAndSettle();

    final compact = tester.getSize(panelKey);
    expect(compact.height, closeTo(h * 0.58, 1));
    expect(tester.getRect(panelKey).top, greaterThan(0));

    // 再点 ⇒ ⇒ 回全屏。
    await tester.tap(find.byKey(const Key('in_app_camera_preview')));
    await tester.pumpAndSettle();
    expect(tester.getSize(panelKey).height, closeTo(h, 1));
  });

  testWidgets('❾ 相机这一层**盖住 AppBar 与底 tab** ⇒ ⇒ 头上不会露出白边', (tester) async {
    usePhoneViewport(tester);
    final driver = _FakeDriver();

    await tester.pumpWidget(
      host(driver, InAppCameraMode.photo, onCaptured: (_) {}, onCancel: () {}),
    );
    await tester.pumpAndSettle();

    final panel = tester.getRect(find.byKey(const Key('in_app_camera_panel')));
    final appBar = tester.getRect(find.byType(AppBar));
    final nav = tester.getRect(find.byKey(const Key('bottom_nav')));

    // ⚠️ 这一条就是「白边」的机械保证：相机这一层**从屏幕顶铺到屏幕底**
    // ⇒ ⇒ AppBar 那一条、底 tab 那一条**都在相机底下**
    // ⇒ ⇒ 聊天页的上半截（空会话时＝白底）**没有机会露出来**。
    expect(panel.top, lessThanOrEqualTo(appBar.top));
    expect(panel.bottom, greaterThanOrEqualTo(appBar.bottom));
    expect(panel.bottom, greaterThanOrEqualTo(nav.bottom));
    expect(panel.height, closeTo(screenHeight(tester), 1));
  });

  testWidgets('⓫ 摄像头画面**不被拉变形**（「挤压感」的根因）', (tester) async {
    usePhoneViewport(tester);
    final driver = _FakeDriver();

    await tester.pumpWidget(
      host(driver, InAppCameraMode.photo, onCaptured: (_) {}, onCancel: () {}),
    );
    await tester.pumpAndSettle();

    // ⚠️ 那一帧的**真实**比例（竖屏 9:16）⇒ ⇒ 屏上的预览框**必须**还是它
    // ⇒ ⇒ 一旦被硬拉成面板比例（0.45）⇒ ⇒ 这一条立刻红。
    final rect = tester.getRect(find.byKey(const Key('fake_camera_frame')));
    expect(rect.width / rect.height, closeTo(9 / 16, 0.01));
  });

  testWidgets('⓬ 全屏⇒**铺满**（裁两侧、不留黑边）＋ 半屏⇒**完整**（不裁）', (tester) async {
    usePhoneViewport(tester);
    final driver = _FakeDriver();

    await tester.pumpWidget(
      host(driver, InAppCameraMode.photo, onCaptured: (_) {}, onCancel: () {}),
    );
    await tester.pumpAndSettle();

    // ❶ 全屏：那一帧比屏幕**宽** ⇒ ⇒ 铺满（高度＝屏高、宽度＞屏宽 ⇒ 裁两侧）
    final panel = tester.getRect(find.byKey(const Key('in_app_camera_panel')));
    var frame = tester.getRect(find.byKey(const Key('fake_camera_frame')));
    expect(frame.height, closeTo(panel.height, 1));
    expect(frame.width, greaterThan(panel.width));

    // ❷ 半屏：面板比那一帧**宽** ⇒ ⇒ 完整（高度＝面板高、宽度＜面板宽 ⇒ 两侧留黑）
    await tester.tap(find.byKey(const Key('in_app_camera_preview')));
    await tester.pumpAndSettle();

    final panelHalf = tester.getRect(find.byKey(const Key('in_app_camera_panel')));
    frame = tester.getRect(find.byKey(const Key('fake_camera_frame')));
    expect(frame.height, closeTo(panelHalf.height, 1));
    expect(frame.width, lessThan(panelHalf.width));
  });

  testWidgets('❿ 系统栏口径：状态栏**亮色图标** ＋ 快门避手势条 ＋ 关闭钮避状态栏', (tester) async {
    usePhoneViewport(tester);
    // ⚠ 真机（MIX 4 / MIUI）上状态栏 ≈ 30dp、手势条 ≈ 24dp ⇒ ⇒ 判据得自己
    // 造一个假的系统栏内衬 ⇒ ⇒ 否则那两处在测试环境里恒等于 0
    // ⇒ ⇒ 判据会「永远绿」＝ 假绿（这一族最怕的那种）。
    final dpr = tester.view.devicePixelRatio;
    tester.view.padding = FakeViewPadding(
      top: 40 * dpr,
      // ⚠ 手势条仿真取 **48dp**（不是 24）⇒ ⇒ 否则快门那圈固定的 24dp
      // 边距会**恰好**顶住手势条 ⇒ ⇒ 判据会「假绿」（测不出避让有没有生效）。
      bottom: 48 * dpr,
    );
    addTearDown(tester.view.resetPadding);

    final driver = _FakeDriver();
    await tester.pumpWidget(
      host(driver, InAppCameraMode.photo, onCaptured: (_) {}, onCancel: () {}),
    );
    await tester.pumpAndSettle();

    // ❶ 状态栏图标要是**亮色** ⇒ ⇒ 黑色预览上面才看得见。
    final region = tester.widget<AnnotatedRegion<SystemUiOverlayStyle>>(
      find.byKey(const Key('in_app_camera_system_ui')),
    );
    expect(region.value.statusBarIconBrightness, Brightness.light);
    expect(region.value.statusBarColor, Colors.transparent);

    // ❷ 快门**避开系统手势条**。
    final shutter = tester.getRect(
      find.byKey(const Key('in_app_camera_shutter')),
    );
    expect(shutter.bottom, lessThanOrEqualTo(screenHeight(tester) - 48));

    // ❸ 关闭／翻转**避开状态栏**。
    final close = tester.getRect(find.byKey(const Key('in_app_camera_close')));
    expect(close.top, greaterThanOrEqualTo(40));
  });
}
