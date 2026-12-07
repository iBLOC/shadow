import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/encephalon/encephalon_mobile_service.dart';

/// 调试口（局域网 ＋ **免鉴权**）的**通道契约**判据。
///
/// 走 MethodChannel mock —— 验的是 Dart 侧与 Kotlin 端的契约（方法名、参数
/// 形状、返回值解析）以及「没开 / 起失败 / 判不了」三者**不许同形**。
void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  const channel = MethodChannel('com.ibloc.shadow/encephalon_runtime');
  final calls = <MethodCall>[];

  void mockHandler(Future<Object?> Function(MethodCall call) handler) {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (call) {
      calls.add(call);
      return handler(call);
    });
  }

  setUp(() => calls.clear());

  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, null);
  });

  group('setDebugLan', () {
    test('方法名与参数形状', () async {
      mockHandler((call) async => true);

      final ok = await EncephalonMobileService()
          .setDebugLan(enabled: true, port: 39999);

      expect(ok, isTrue);
      expect(calls.single.method, 'setDebugLan');
      expect(calls.single.arguments, {'enabled': true, 'port': 39999});
    });

    test('端口默认 0（随机）', () async {
      mockHandler((call) async => true);

      await EncephalonMobileService().setDebugLan(enabled: true);

      expect(calls.single.arguments, {'enabled': true, 'port': 0});
    });

    test('通道抛异常 ⇒ 降级成 false，不炸调用方', () async {
      mockHandler((call) async => throw PlatformException(code: 'BOOM'));

      final ok = await EncephalonMobileService().setDebugLan(enabled: true);

      expect(ok, isFalse);
    });
  });

  group('getDebugLanPort', () {
    test('native 回端口 ⇒ 原样带出', () async {
      mockHandler((call) async => 41234);
      expect(await EncephalonMobileService().getDebugLanPort(), 41234);
    });

    test('native 回 0 ⇒ 就是「没开」', () async {
      mockHandler((call) async => 0);
      expect(await EncephalonMobileService().getDebugLanPort(), 0);
    });

    test('⚠️ native 回负数（起失败）⇒ 原样带出，不许被当成 0', () async {
      mockHandler((call) async => -1);
      expect(await EncephalonMobileService().getDebugLanPort(), -1);
    });

    test('⚠️ 通道抛异常 / 回 null ⇒ debugLanUnsupported，不许回 0', () async {
      mockHandler((call) async => throw PlatformException(code: 'SO_NOT_LOADED'));
      expect(
        await EncephalonMobileService().getDebugLanPort(),
        debugLanUnsupported,
        reason: '「判不了」与「没开」不许同形 —— 回 0 会让界面说「没开」',
      );

      mockHandler((call) async => null);
      expect(
        await EncephalonMobileService().getDebugLanPort(),
        debugLanUnsupported,
      );
    });
  });
}
