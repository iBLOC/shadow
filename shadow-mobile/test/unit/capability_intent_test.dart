import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:shadow_mobile/providers/capability_policy_provider.dart';
import 'package:shadow_mobile/services/capabilities/capability.dart';
import 'package:shadow_mobile/services/capabilities/capability_declaration.dart';
import 'package:shadow_mobile/services/capabilities/capability_tools.dart';
import 'package:shadow_mobile/services/capabilities/intent_ops.dart';
import 'package:shadow_mobile/services/client_tools/client_tool_registry.dart';

/// **假的 Intent 层** —— 与 [AccessibilityOps] 同一模式：
/// 单测塞假的进来 ⇒ ⇒ 不必真的把目标 app 拉起来
/// ⇒ ⇒ 「真的转交了」那条正路径才钉得住。
class FakeIntentOps implements IntentOps {
  FakeIntentOps({this.outcome});

  /// 要回给调用方的结论（null ⇒ 默认成功）。
  final IntentActionOutcome? outcome;

  /// 断言用：收到的动作名与参数。
  String? lastAction;
  Map<String, dynamic>? lastParams;
  int calls = 0;

  @override
  Future<IntentActionOutcome> perform(
    String action,
    Map<String, dynamic> params,
  ) async {
    calls++;
    lastAction = action;
    lastParams = Map<String, dynamic>.from(params);
    return outcome ??
        const IntentActionOutcome(
          ok: true,
          code: IntentOutcomeCodes.ok,
          message: 'handed over',
        );
  }
}

ClientToolRegistry registryWith(IntentOps ops) {
  return buildMobileClientTools(
    setAccentColor: (_) async {},
    setDarkMode: (_) async {},
    fetchSurfaceEvents: (_) async => const [],
    generateImage: (_) async => <String, dynamic>{},
    intentOps: ops,
  );
}

void main() {
  // ⚠️ **必须初始化 binding** —— 下面那条「平台实现」用例要走**真通道**
  // ⇒ ⇒ 真通道要 `ServicesBinding.instance` ⇒ ⇒ 没初始化就抛
  // 「Binding has not yet been initialized」⇒ ⇒ 那不是「通道不在」，
  // 是「尺子没准备好」。
  TestWidgetsFlutterBinding.ensureInitialized();

  group('能力档（intent_action）', () {
    test('它是独立的一档，且与「手机操作」不是同一档', () {
      expect(Capability.intentAction.wire, 'intent_action');
      expect(Capability.intentAction, isNot(Capability.mobileUse));
    });

    test('它**没有**系统权限（首批动作全是插入型/打开型 Intent）', () {
      expect(Capability.intentAction.requiresOsPermission, isFalse);
    });

    test('iOS 上不支持（没有对等的 Intent 交接面）', () {
      expect(
        capabilitySupportedOn(
          Capability.intentAction,
          platform: TargetPlatform.iOS,
        ),
        isFalse,
      );
      expect(
        capabilitySupportedOn(
          Capability.intentAction,
          platform: TargetPlatform.android,
        ),
        isTrue,
      );
    });

    test('默认档是「每次询问」（fail-closed）', () {
      // ⚠️ 默认必须是**最保守**的那一档 ⇒ ⇒ 装完 App 不会「默认就能发邮件」。
      const policy = CapabilityPolicy.empty;
      expect(policy.modeFor(Capability.intentAction),
          AuthorizationMode.askEveryTime);
    });
  });

  group('工具定义面（注册表）', () {
    test('五个工具都在，且都挂在 intent_action 档上', () {
      final registry = registryWith(FakeIntentOps());
      for (final name in <String>[
        'intent_send_email',
        'intent_create_contact',
        'intent_create_calendar_event',
        'intent_show_on_map',
        'intent_open_wifi_settings',
      ]) {
        final tool = registry.lookup(name);
        expect(tool, isNotNull, reason: '缺少工具 $name');
        expect(tool!.capability, Capability.intentAction);
        expect(tool.requiresApproval, isFalse);
      }
    });

    test('参数表：required_permissions 声明 intent_action', () {
      final registry = registryWith(FakeIntentOps());
      final tool = registry.lookup('intent_send_email')!;
      final props = tool.parameters!['properties'] as Map<String, dynamic>;
      final decl = props['required_permissions'] as Map<String, dynamic>;
      expect(
        ((decl['items'] as Map<String, dynamic>)['enum'] as List),
        ['intent_action'],
      );
      expect(props.containsKey('to'), isTrue);
      expect(props.containsKey('subject'), isTrue);
      expect(props.containsKey('body'), isTrue);
    });

    test('动作词表恰好五个（防空绿）', () {
      expect(IntentActions.all.length, 5);
      expect(IntentActions.all.toSet().length, 5);
    });
  });

  group('执行面（参数校验）', () {
    test('缺 "to" ⇒ FormatException，且**没有**转交出去', () async {
      final ops = FakeIntentOps();
      final tools = CapabilityTools(intent: ops);
      await expectLater(
        tools.intentSendEmail(<String, dynamic>{}),
        throwsA(isA<FormatException>()),
      );
      expect(ops.calls, 0);
    });

    test('缺 "name" ⇒ FormatException；缺 "title" ⇒ FormatException', () async {
      final ops = FakeIntentOps();
      final tools = CapabilityTools(intent: ops);
      await expectLater(
        tools.intentCreateContact(<String, dynamic>{}),
        throwsA(isA<FormatException>()),
      );
      await expectLater(
        tools.intentCreateCalendarEvent(<String, dynamic>{}),
        throwsA(isA<FormatException>()),
      );
      expect(ops.calls, 0);
    });

    test('时间认不出来 ⇒ FormatException（不猜一个时间）', () async {
      final ops = FakeIntentOps();
      final tools = CapabilityTools(intent: ops);
      await expectLater(
        tools.intentCreateCalendarEvent(<String, dynamic>{
          'title': 'Standup',
          'start': 'not-a-date',
        }),
        throwsA(isA<FormatException>()),
      );
      expect(ops.calls, 0);
    });
  });

  group('执行面（转交与失败）', () {
    test('成功 ⇒ 回「已转交」，**不说**「已发送」', () async {
      final ops = FakeIntentOps();
      final tools = CapabilityTools(intent: ops);
      final result = await tools.intentSendEmail(<String, dynamic>{
        'to': 'someone@example.com',
        'subject': 'Hi',
      });
      final map = result as Map<String, dynamic>;
      expect(map['dispatched'], isTrue);
      expect(map['action'], IntentActions.sendEmail);
      // ⚠️ **不许出现「已发送」这种谎** ⇒ ⇒ 用户还得在邮件 app 里自己按发送。
      expect(map.containsKey('sent'), isFalse);
      expect('${map['note']}'.contains('confirm'), isTrue);
      expect(ops.lastAction, IntentActions.sendEmail);
      expect(ops.lastParams!['to'], 'someone@example.com');
      expect(ops.lastParams!['subject'], 'Hi');
    });

    test('空串的可选参数**不进**参数表（少一个空字段）', () async {
      final ops = FakeIntentOps();
      final tools = CapabilityTools(intent: ops);
      await tools.intentSendEmail(<String, dynamic>{
        'to': 'someone@example.com',
        'subject': '   ',
      });
      expect(ops.lastParams!.containsKey('subject'), isFalse);
    });

    test('日历事件送的是**毫秒时间戳**（不是字符串）', () async {
      final ops = FakeIntentOps();
      final tools = CapabilityTools(intent: ops);
      await tools.intentCreateCalendarEvent(<String, dynamic>{
        'title': 'Standup',
        'start': '2026-12-06T14:00:00',
      });
      expect(ops.lastParams!['start_ms'], isA<int>());
      // ⚠️ **本地时区** ⇒ ⇒ 期望值也得按本地算 ⇒ ⇒ 否则这台机器换时区就红。
      expect(
        ops.lastParams!['start_ms'],
        DateTime.parse('2026-12-06T14:00:00').millisecondsSinceEpoch,
      );
      // ⚠️ 结束时间没给 ⇒ ⇒ 原生那一侧补「开始 + 1 小时」⇒ ⇒ 这里不送。
      expect(ops.lastParams!.containsKey('end_ms'), isFalse);
    });

    test('目标 app 没装 ⇒ 响亮失败，**绝不**静悄悄成功', () async {
      final ops = FakeIntentOps(
        outcome: const IntentActionOutcome.failed(
          IntentOutcomeCodes.noActivity,
          'no app on this phone can handle the "send_email" action',
        ),
      );
      final tools = CapabilityTools(intent: ops);
      await expectLater(
        tools.intentSendEmail(<String, dynamic>{'to': 'a@b.com'}),
        throwsA(
          isA<StateError>().having(
            (e) => e.message,
            'message',
            contains('no app on this phone'),
          ),
        ),
      );
    });

    test('原生桥不在 ⇒ 也是失败（动作**根本没发生**）', () async {
      final ops = FakeIntentOps(
        outcome: const IntentActionOutcome.failed(
          IntentOutcomeCodes.bridgeUnavailable,
          'the intent bridge is not available in this build',
        ),
      );
      final tools = CapabilityTools(intent: ops);
      await expectLater(
        tools.intentOpenWifiSettings(<String, dynamic>{}),
        throwsA(isA<StateError>()),
      );
    });
  });

  group('平台实现（PlatformIntentOps）', () {
    test('原生桥不在 ⇒ 回**失败**，绝不回成功，也绝不抛异常', () async {
      // ⚠️ **这一格不许用假的** —— 假的绕过了真通道
      // ⇒ ⇒ 判据必须落在**真实现**那条路上（MissingPluginException 分支）。
      // ⇒ ⇒ 否则「通道不在却回成功」这一族**没人盯**（变异实测过：红不了）。
      const ops = PlatformIntentOps();
      final outcome = await ops.perform(
        IntentActions.openWifiSettings,
        <String, dynamic>{},
      );
      expect(outcome.ok, isFalse);
      expect(outcome.code, IntentOutcomeCodes.bridgeUnavailable);
    });
  });

  group('权限声明核对', () {
    test('intent_action 对得上；mobile_use 是越权 ⇒ 拒', () {
      final ok = evaluatePermissionDeclaration(
        capability: Capability.intentAction,
        declared: ['intent_action'],
      );
      expect(ok.ok, isTrue);
      final bad = evaluatePermissionDeclaration(
        capability: Capability.intentAction,
        declared: ['mobile_use'],
      );
      expect(bad.ok, isFalse);
    });
  });
}
