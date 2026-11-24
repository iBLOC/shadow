import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/providers/telencephalon_provider.dart';
import 'package:shadow_mobile/services/app_config_service.dart';
import 'package:shadow_mobile/services/encephalon/encephalon_mobile_provider.dart';
import 'package:shadow_mobile/services/mdns_discovery.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';

/// **局域网大脑发现**这条链的契约测试（2026-11-19）。
///
/// 钉的是四件事：
/// - **服务类型两端逐字一致**（桌面端 `mdns.rs` 的 `BRAIN_SERVICE_TYPE`）；
/// - **扫到的结果能变出端脑地址**（`brainBaseUrl`）；
/// - **落槽走 `AppConfigService`**（不是字面量直写 client）；
/// - **内嵌大脑在「选了局域网」时让位**（接管不发生）。
void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  const channel = MethodChannel('com.ibloc.shadow/mdns');

  late Directory cfgDir;
  late File cfgFile;

  /// 装一个假的 mDNS 通道（回固定的服务列表）。
  void mockMdns(List<Map<String, Object>> services) {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (call) async {
      if (call.method == 'discoverMdns') {
        return services;
      }
      return null;
    });
  }

  setUp(() async {
    cfgDir = await Directory.systemTemp.createTemp('shadow-lan-cfg');
    cfgFile = File('${cfgDir.path}/app_config.json');
    AppConfigService.configFileOverride = () async => cfgFile;
    await AppConfigService().init();
  });

  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, null);
  });

  tearDownAll(() async {
    AppConfigService.configFileOverride = null;
    if (cfgDir.existsSync()) {
      cfgDir.deleteSync(recursive: true);
    }
  });

  test('服务类型与桌面端逐字一致', () {
    // ⚠️ 桌面端 `shadow-desktop/src-tauri/src/mdns.rs`：
    //    `pub const BRAIN_SERVICE_TYPE: &str = "_ibloc-brain._tcp";`
    expect(MdnsDiscoveryService.brainServiceType, '_ibloc-brain._tcp');
  });

  test('扫到的结果能变出端脑地址', () async {
    mockMdns([
      {
        'name': 'DESKTOP-ABC',
        'host': '192.168.1.42',
        'port': 60080,
        'txtRecords': {'role': 'telencephalon', 'ver': '1'},
      },
    ]);
    final found = await MdnsDiscoveryService.discover(
      serviceType: MdnsDiscoveryService.brainServiceType,
    );
    expect(found.length, 1);
    expect(found.first.name, 'DESKTOP-ABC');
    expect(found.first.brainBaseUrl, 'http://192.168.1.42:60080');
    // ⚠️ 自报的 role 认得出来（手机据此知道「这是端脑」）。
    expect(found.first.role, 'telencephalon');
  });

  test('扫描失败**不许装死** —— 抛出来而不是回空列表', () async {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (call) async {
      throw PlatformException(code: 'ERR', message: 'NSD 不可用');
    });
    // ⚠️ 「没扫到」与「扫描坏了」在界面上必须是两种说法 ⇒ ⇒ 这里断的是
    //    **抛错**（`check-failure-masking.mjs` R3/R4 专抓 catch → 空列表）。
    expect(
      () => MdnsDiscoveryService.discover(
        serviceType: MdnsDiscoveryService.brainServiceType,
      ),
      throwsA(isA<Exception>()),
    );
  });

  test('落槽走 AppConfigService（地址/凭据/来源都进配置）', () async {
    final cfg = AppConfigService();
    await cfg.setTelencephalonBaseUrl('http://192.168.1.42:60080');
    await cfg.setTelencephalonAdminToken('admin-token');
    await cfg.setTelencephalonShadowKey('shadow-key');
    await cfg.setTelencephalonBackendSource('lan');

    // ⚠️ **重新读盘**验「真的落盘了」—— 内存里有值不等于存下来了。
    await cfg.init();
    expect(cfg.telencephalonBaseUrl, 'http://192.168.1.42:60080');
    expect(cfg.telencephalonAdminToken, 'admin-token');
    expect(cfg.telencephalonShadowKey, 'shadow-key');
    expect(cfg.telencephalonBackendSource, 'lan');
  });

  test('来源为空 ⇒ 落 null（配置文件里不留默认壳）', () async {
    final cfg = AppConfigService();
    await cfg.setTelencephalonBackendSource('lan');
    await cfg.setTelencephalonBackendSource(null);
    await cfg.init();
    expect(cfg.telencephalonBackendSource, isNull);
  });

  test('setConfiguredEndpoint 让 client 指到局域网地址并带上凭据', () {
    final client = TelencephalonClient();
    final notifier = TelencephalonNotifier(client: client);
    notifier.setConfiguredEndpoint(
      'http://192.168.1.42:60080',
      'admin-token',
      shadowKey: 'shadow-key',
    );
    expect(client.baseUrl, 'http://192.168.1.42:60080');
    expect(client.adminToken, 'admin-token');
    expect(client.apiKey, 'shadow-key');
    expect(notifier.state.connection.baseUrl, 'http://192.168.1.42:60080');
  });

  test('releaseAgentSurface 把 client 交还给「配置里那个」', () async {
    final cfg = AppConfigService();
    await cfg.setTelencephalonBaseUrl('http://192.168.1.42:60080');
    await cfg.setTelencephalonAdminToken('admin-token');
    await cfg.setTelencephalonShadowKey('shadow-key');

    final client = TelencephalonClient();
    final notifier = TelencephalonNotifier(client: client);
    // 内嵌大脑先接管（指本机随机端口）
    notifier.takeOverByAgentSurface(
      'http://127.0.0.1:41235',
      shadowKey: 'inner-key',
      adminToken: 'inner-admin',
    );
    expect(client.baseUrl, 'http://127.0.0.1:41235');

    // 放手 ⇒ 复原到配置里那个（局域网地址），且钥匙换回「外部那把」。
    notifier.releaseAgentSurface();
    expect(client.baseUrl, 'http://192.168.1.42:60080');
    expect(client.adminToken, 'admin-token');
    expect(client.apiKey, 'shadow-key');
  });

  test('agent card 能从探活回包里读出来', () {
    // ⚠️ 探活走 `GET /.well-known/agent.json`（open 门）⇒ ⇒ 不带凭据
    //    也能读 ⇒ ⇒ 这就是「确认这是端脑」那一格的形状。
    final card = AgentCard.fromJson(jsonDecode(
      '{"name":"shadow-desktop","description":"d","version":"1","url":"http://x",'
      '"metadata":{"input_modalities":["text"],"output_modalities":["text"],'
      '"capabilities":["chat"]}}',
    ) as Map<String, dynamic>);
    expect(card.name, 'shadow-desktop');
    expect(card.capabilities, ['chat']);
  });

  group('内嵌大脑的让位', () {
    const runtimeChannel = MethodChannel('com.ibloc.shadow/encephalon_runtime');

    void mockRuntime({bool running = true}) {
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(runtimeChannel, (call) async {
        switch (call.method) {
          case 'getStatus':
            return {
              'running': running,
              'port': running ? 41234 : 0,
              'agentPort': running ? 41235 : 0,
              'healthy': running,
            };
          case 'start':
            return {'success': true, 'port': 41234, 'agentPort': 41235};
          case 'stop':
            return true;
          case 'setLlmProvider':
          case 'setModelRouting':
            return true;
        }
        return null;
      });
    }

    /// 等一个条件成立（超时 ⇒ **红** —— 不许「等不到就算过」）。
    Future<void> waitUntil(
      bool Function() cond, {
      Duration timeout = const Duration(seconds: 10),
    }) async {
      final deadline = DateTime.now().add(timeout);
      while (DateTime.now().isBefore(deadline)) {
        if (cond()) return;
        await Future<void>.delayed(const Duration(milliseconds: 20));
      }
      fail('条件在 ${timeout.inSeconds}s 内没成立');
    }

    tearDown(() {
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(runtimeChannel, null);
    });

    test('选了局域网大脑 ⇒ 内嵌接管让位（client 仍指局域网地址）', () async {
      final cfg = AppConfigService();
      await cfg.setTelencephalonBaseUrl('http://192.168.1.42:60080');
      await cfg.setTelencephalonAdminToken('admin-token');
      await cfg.setTelencephalonBackendSource('lan');

      mockRuntime();
      final container = ProviderContainer();
      addTearDown(container.dispose);
      // ⚠️ 观察的是 **notifier 真正持有的那个 client**（`telencephalonProvider`
      //    内部的单例）—— 接管改的就是它 ⇒ ⇒ 另造一个实例去断言 = 断言了一个
      //    没人碰过的对象（「失败长得像通过」）。
      final client = container.read(telencephalonClientProvider);
      container.read(encephalonMobileProvider.notifier);

      // ⚠️ 等内嵌大脑**真的被识别为在跑**（接管就在那一刻被触发）——
      //    断言下得太早 ⇒ ⇒ 测的是「还没接管」的状态。
      await waitUntil(
        () => container.read(encephalonMobileProvider).status ==
            EncephalonMobileStatus.running,
      );
      // 再等一拍：让位判断与（不该发生的）接管都走完。
      await Future<void>.delayed(const Duration(milliseconds: 200));

      // ⚠️ 内嵌大脑**照旧起**（那把钥匙照旧管），但 **client 不指它** ——
      //    指它 ⇒ ⇒ 内嵌每次启动都把指针拽回本机随机端口 ⇒ 「选了等于没选」。
      expect(client.baseUrl, 'http://192.168.1.42:60080');
    });

    test('没选局域网 ⇒ 内嵌照旧接管（行为与今天一模一样）', () async {
      final cfg = AppConfigService();
      await cfg.setTelencephalonBackendSource(null);
      await cfg.setTelencephalonBaseUrl(null);
      await cfg.setTelencephalonAdminToken(null);
      await cfg.setTelencephalonShadowKey(null);

      mockRuntime();
      final container = ProviderContainer();
      addTearDown(container.dispose);
      final client = container.read(telencephalonClientProvider);
      container.read(encephalonMobileProvider.notifier);

      await waitUntil(
        () => container.read(encephalonMobileProvider).status ==
            EncephalonMobileStatus.running,
      );
      await waitUntil(() => client.baseUrl == 'http://127.0.0.1:41235');

      expect(client.baseUrl, 'http://127.0.0.1:41235');
    });
  });
}
