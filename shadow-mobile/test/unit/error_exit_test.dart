import 'package:astryx_ui/astryx_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/error_exit.dart';
import 'package:shadow_mobile/widgets/error_toast_host.dart';

/// **假后端** —— 记下收到的那几条。
class _FakeBackend implements ErrorExitBackend {
  final List<ErrorExitRequest> shown = <ErrorExitRequest>[];

  @override
  void show(ErrorExitRequest request) => shown.add(request);
}

/// **会炸的后端** —— 用来钉「呈现失败不许连坐 App」。
class _ThrowingBackend implements ErrorExitBackend {
  @override
  void show(ErrorExitRequest request) => throw StateError('后端炸了');
}

void main() {
  setUp(ErrorExit.reset);
  tearDown(ErrorExit.reset);

  test('装宿主之前 ⇒ ⇒ 失败先暂存；装上那一刻排空', () {
    final backend = _FakeBackend();
    ErrorExit.show('早启动那一次失败');

    expect(ErrorExit.isInstalled, isFalse);
    expect(ErrorExit.pendingCount, 1);

    ErrorExit.install(backend);

    expect(ErrorExit.pendingCount, 0);
    expect(backend.shown.length, 1);
    expect(backend.shown.single.message, '早启动那一次失败');
    expect(backend.shown.single.kind, ErrorExitKind.error);
  });

  test('装上宿主之后 ⇒ ⇒ 直接给后端（不进暂存区）', () {
    final backend = _FakeBackend();
    ErrorExit.install(backend);

    ErrorExit.show('失败');

    expect(backend.shown.length, 1);
    expect(ErrorExit.pendingCount, 0);
    expect(backend.shown.single.kind, ErrorExitKind.error);
  });

  test('空消息不许弹（空 toast 是噪音，不是信息）', () {
    final backend = _FakeBackend();
    ErrorExit.install(backend);

    ErrorExit.show('   ');

    expect(backend.shown, isEmpty);
  });

  test('后端抛错 ⇒ ⇒ 不许连坐调用方', () {
    ErrorExit.install(_ThrowingBackend());

    expect(() => ErrorExit.show('失败'), returnsNormally);
  });

  test('卸宿主只卸自己那一个 ⇒ ⇒ 不许把后装的卸掉', () {
    final older = _FakeBackend();
    final newer = _FakeBackend();
    ErrorExit.install(older);
    ErrorExit.install(newer);

    ErrorExit.uninstall(older);
    expect(ErrorExit.isInstalled, isTrue);

    ErrorExit.uninstall(newer);
    expect(ErrorExit.isInstalled, isFalse);
  });

  test('暂存有上限 ⇒ ⇒ 满了丢最旧的', () {
    for (var i = 0; i < ErrorExit.pendingLimit + 5; i++) {
      ErrorExit.show('失败$i');
    }

    expect(ErrorExit.pendingCount, ErrorExit.pendingLimit);
  });

  test('失败那条 ⇒ ⇒ 驻留（不自动走）＋ 可关', () {
    final controller = AstryxToastController();
    final backend = AstryxToastErrorExitBackend(controller);

    backend.show(const ErrorExitRequest(message: '失败'));

    final toast = controller.visible.single;
    expect(toast.duration, AstryxToastErrorExitBackend.errorStay);
    expect(toast.duration, Duration.zero);
    expect(toast.dismissible, isTrue);
    expect(toast.type, AstryxToastType.error);
    backend.dispose();
    controller.dispose();
  });

  test('中性／成功那条 ⇒ ⇒ 会自己走（确认类不是问题）', () {
    final controller = AstryxToastController();
    final backend = AstryxToastErrorExitBackend(controller);

    backend.show(
      const ErrorExitRequest(message: '已复制', kind: ErrorExitKind.notice),
    );

    final toast = controller.visible.single;
    expect(toast.duration, AstryxToastErrorExitBackend.noticeStay);
    expect(toast.duration, isNot(Duration.zero));
    expect(toast.type, AstryxToastType.neutral);
    backend.dispose();
    controller.dispose();
  });

  test('连点 ⇒ ⇒ 排队：可见 5 条，多出来的排队等', () {
    final controller = AstryxToastController(maxVisible: 5);
    final backend = AstryxToastErrorExitBackend(controller);

    for (var i = 1; i <= 8; i++) {
      backend.show(ErrorExitRequest(message: 'E$i'));
    }

    expect(controller.visible.length, 5);
    expect(backend.pendingCount, 3);
    expect(backend.outstandingCount, 8);
    backend.dispose();
    controller.dispose();
  });

  test('待显示超过上限 ⇒ ⇒ 丢最旧的那条（最新的永远排得到）', () {
    final controller = AstryxToastController(maxVisible: 5);
    final backend = AstryxToastErrorExitBackend(controller);
    final total = 5 + AstryxToastErrorExitBackend.maxPending + 3;

    for (var i = 1; i <= total; i++) {
      backend.show(ErrorExitRequest(message: 'E$i'));
    }

    expect(controller.visible.length, 5);
    expect(backend.pendingCount, AstryxToastErrorExitBackend.maxPending);
    expect(backend.outstandingCount, 5 + AstryxToastErrorExitBackend.maxPending);
    // ⚠️ **最新那条还在队列里** ⇒ ⇒ 用户最终一定看得到它。
    expect(
      backend.outstandingMessages.last,
      'E$total',
    );
    backend.dispose();
    controller.dispose();
  });
}
