import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/providers/shadow_name_provider.dart';
import 'package:shadow_mobile/services/capabilities/device_data_channel.dart';
import 'package:shadow_mobile/services/client_tools/client_tool_registry.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';

/// 2026-11-30 三件小事的判据：
///  ① `calendar_delete_event` —— 删日程**按 id 删**、要用户先批准、缺 id 响亮失败；
///  ② `shadow_set_name` —— 只落用户给的名字（空串 = 清除）；
///  ③ 图上的名字 —— 中心/自我节点显示**影的名字**（没起名显示「影」），
///     绝不显示节点 id / 设备名（用户逐字：「你用 MIX4 不需要标识当然是哪个设备」）。

class _FakeChannel extends DeviceDataChannel {
  _FakeChannel();

  int deletes = 0;
  String? lastDeletedId;

  @override
  Future<bool> hasOsPermission(String capabilityWire) async => true;

  @override
  Future<Map<String, Object?>> deleteCalendar({required String eventId}) async {
    deletes++;
    lastDeletedId = eventId;
    return <String, Object?>{'id': eventId, 'title': '检查发货', 'removed': 1};
  }
}

MemoryGraphNode _node(
  String id, {
  Map<String, dynamic> properties = const <String, dynamic>{},
}) {
  return MemoryGraphNode(nodeId: id, labels: const [], properties: properties);
}

void main() {
  group('calendar_delete_event', () {
    test('要用户先批准（删一条日程找不回来）', () {
      final registry = buildMobileClientTools(
        setAccentColor: (_) async {},
        setDarkMode: (_) async {},
        fetchSurfaceEvents: (_) async => const [],
        generateImage: (_) async => <String, dynamic>{},
        deviceDataChannel: _FakeChannel(),
      );
      final tool = registry.lookup('calendar_delete_event');
      expect(tool, isNotNull);
      expect(tool!.requiresApproval, isTrue);
      expect(tool.capability!.wire, 'calendar_write');
    });

    test('按 event_id 真的删那一条', () async {
      final channel = _FakeChannel();
      final registry = buildMobileClientTools(
        setAccentColor: (_) async {},
        setDarkMode: (_) async {},
        fetchSurfaceEvents: (_) async => const [],
        generateImage: (_) async => <String, dynamic>{},
        deviceDataChannel: channel,
      );
      final result = await registry.lookup('calendar_delete_event')!.execute(
        <String, dynamic>{'event_id': '884'},
      );
      expect(channel.deletes, 1);
      expect(channel.lastDeletedId, '884');
      final deleted = (result as Map)['deleted'] as Map;
      expect(deleted['id'], '884');
      expect(deleted['title'], '检查发货');
    });

    test('缺 event_id ⇒ 明确失败（不许按标题猜着删）', () async {
      final channel = _FakeChannel();
      final registry = buildMobileClientTools(
        setAccentColor: (_) async {},
        setDarkMode: (_) async {},
        fetchSurfaceEvents: (_) async => const [],
        generateImage: (_) async => <String, dynamic>{},
        deviceDataChannel: channel,
      );
      await expectLater(
        registry
            .lookup('calendar_delete_event')!
            .execute(<String, dynamic>{'title': '检查发货'}),
        throwsA(isA<FormatException>()),
      );
      expect(channel.deletes, 0, reason: '没 id 一条都不许删');
    });
  });

  group('shadow_set_name', () {
    test('把用户说的名字落进回调（空串 = 清除）', () async {
      String? saved = 'sentinel';
      final registry = buildMobileClientTools(
        setAccentColor: (_) async {},
        setDarkMode: (_) async {},
        fetchSurfaceEvents: (_) async => const [],
        generateImage: (_) async => <String, dynamic>{},
        setShadowName: (name) async => saved = name,
      );
      final tool = registry.lookup('shadow_set_name')!;
      await tool.execute(<String, dynamic>{'name': '小影'});
      expect(saved, '小影');

      await tool.execute(<String, dynamic>{'name': ''});
      expect(saved, isNull, reason: '空串 = 回到「影」');
    });

    test('没接线 ⇒ 响亮失败（不许假装存上了）', () async {
      final registry = buildMobileClientTools(
        setAccentColor: (_) async {},
        setDarkMode: (_) async {},
        fetchSurfaceEvents: (_) async => const [],
        generateImage: (_) async => <String, dynamic>{},
      );
      await expectLater(
        registry
            .lookup('shadow_set_name')!
            .execute(<String, dynamic>{'name': '小影'}),
        throwsA(isA<StateError>()),
      );
    });
  });

  group('图上的名字', () {
    test('教过姓名 ⇒ 中心显示教名；没教过显示「我」（不再贴「影」）', () {
      final taught = _node(
        'ontology:entity:user:persona-3ca3219d10fa6497',
        properties: <String, dynamic>{'name': '孙作振'},
      );
      expect(
        graphCenterDisplayName(taught, isSelfSource: true, fallback: '没有中心'),
        '孙作振',
        reason: '中心是用户实体，显示用户教过的姓名',
      );
      // 旧端脑没注入教名 ⇒ properties.name 是机器口径那串（带冒号）
      // ⇒ ⇒ 不当人名，如实显示「我」——不贴助手的名字「影」。
      final untaught = _node(
        'ontology:entity:user:persona-3ca3219d10fa6497',
        properties: <String, dynamic>{'name': 'user:persona-3ca3219d10fa6497'},
      );
      expect(
        graphCenterDisplayName(untaught, isSelfSource: true, fallback: '没有中心'),
        '我',
      );
      expect(
        graphCenterDisplayName(null, isSelfSource: true, fallback: '没有中心'),
        '没有中心',
      );
    });

    test('非自我节点：实体读 name，值节点读 value 的原始大小写', () {
      final merchant = _node(
        'ontology:entity:好陶家陶瓷馆',
        properties: <String, dynamic>{'name': '好陶家陶瓷馆'},
      );
      expect(graphNodeDisplayName(merchant, isSelf: false), '好陶家陶瓷馆');
      // ⚠️ 值节点的 id 是小写归一过的 ⇒ 退化用 id 段会把车牌显示成小写
      // （真机现场：鲁JD05863 → 鲁jd05863）。
      final plate = _node(
        'ontology:value:鲁jd05863',
        properties: <String, dynamic>{'value': '鲁JD05863', 'datatype': 'string'},
      );
      expect(graphNodeDisplayName(plate, isSelf: false), '鲁JD05863');
    });
  });
}
