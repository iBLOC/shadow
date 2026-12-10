import 'dart:convert';
import 'dart:io';

import 'package:a2ui_core/a2ui_core.dart';
import 'package:a2ui_flutter/a2ui_flutter.dart';
import 'package:a2ui_flutter/basic_catalog.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/a2ui/a2ui_agent_service.dart';
import 'package:shadow_mobile/services/a2ui/shadow_catalog.dart';

import '../support/a2ui_fixture.dart';

/// **跨端契约测试**：端脑产出的 A2UI 组件树，在客户端**真的渲染得出来**。
///
/// ## 为什么要有这个测试
///
/// A2UI 的失败模式**全是静默的**：
///
/// - SSE 的 JSON 里没有 `result` ⇒ 客户端**静默丢弃**
/// - A2UI 载荷不在 `status.message.parts[].data` ⇒ **静默丢弃**
/// - 载荷的 `data` 是**一串 JSON 文本**而不是对象 ⇒ **静默丢弃**
/// - 组件类型不在客户端目录里 ⇒ **只打一条日志**，然后画不出来
/// - v1.0 的**校验**没过 ⇒ 整条 `createSurface` 被拒 ⇒ **一个面都不会有**
///   ⇒ 界面上「什么都没有」⇒ **失败长得像成功**
///
/// ⇒ 「服务端返回 200」**证明不了任何事**。
/// 这个测试把服务端产出的**同一份字节**喂给客户端**真的**处理器，
/// 然后**渲染出来**，断言屏幕上真的有字。
///
/// ## 那份字节从哪来
///
/// `shadow/fixtures/a2ui/tasks_surface.json` —— 放在**跨端仓**里，
/// 两边读同一份：
///
/// - 端脑侧：`telencephalon/tests/a2ui.rs`
///   （断言它的产出**逐字**等于这份 fixture）
/// - 客户端侧（本文件）：断言这份 fixture **渲染得出来**
///
/// ⇒ 任一端改了协议而没改另一端，这个测试就会红。
void main() {
  /// 官方 SDK 的处理器 —— **两个目录都要注册**（标准组件走官方基础目录，
  /// 两个业务组件走自建目录）⇒ ⇒ v1.0 的「一个面里混多个目录」靠的就是它。
  MessageProcessor<ComponentImplementation> newProcessor() {
    return MessageProcessor<ComponentImplementation>(
      catalogs: <Catalog<ComponentImplementation, FunctionImplementation>>[
        basicCatalog(),
        shadowCatalog(),
      ],
      defaultVersion: A2uiProtocolVersion.v1_0,
      // ⚠️ 一条坏消息不许把整批带崩 ⇒ 只报不抛（错误走 onError）。
      reportErrorsOnly: true,
    );
  }

  testWidgets('共享 fixture ⇒ 真的建得出 surface，TaskCard 也**解析得到**', (
    WidgetTester tester,
  ) async {
    // ── 1. 契约 fixture（与端脑那份逐字节相同）────────────────────
    final contract = _readContractFixture();
    expect(
      contract,
      hasLength(1),
      reason: 'v1.0 的任务看板是**一条** `createSurface`'
          '（v0.8 那个「先递组件、再 beginRendering」的两条没了）',
    );

    final processor = newProcessor();
    final errors = <A2uiRendererError>[];
    processor.model.onError.subscribe(errors.add);

    processor.processMessages(contract);
    await tester.pump(); // 错误在微任务里才到 ⇒ 先 flush

    // ❗ **不许有任何错** —— 共享 fixture 是**两端共享的真相源**
    //    ⇒ ⇒ 它必须**一次就过**官方 SDK 的校验。
    expect(
      errors,
      isEmpty,
      reason: '共享 fixture 喂进官方 SDK 必须**一次就过**：'
          '${errors.map((e) => e.message).join(' | ')}',
    );

    // ✅ **真的建出面来**。
    final surface = processor.model.getSurface('shadow.tasks');
    expect(surface, isNotNull, reason: '共享 fixture 必须真的建出面来');
    expect(surface!.id, 'shadow.tasks');
    expect(
      surface.defaultCatalog?.id,
      basicCatalogId,
      reason: '面的默认目录是官方基础目录（标准组件从这儿来）',
    );

    await tester.pumpWidget(
      MaterialApp(home: Scaffold(body: A2uiSurface(surface: surface))),
    );
    await tester.pump();

    // ✅ **TaskCard 解析得到**（不是一个空容器）—— 服务端产出的字上屏了。
    expect(
      find.text('写周报'),
      findsOneWidget,
      reason: '服务端产出的任务标题没出现在界面上 ⇒ TaskCard 没解析出来',
    );
    expect(
      find.text('本周进展汇总'),
      findsOneWidget,
      reason: '服务端产出的任务描述没出现在界面上 ⇒ TaskCard 没解析出来',
    );
    expect(
      find.text('HIGH'),
      findsOneWidget,
      reason: '服务端产出的优先级没出现在界面上 ⇒ TaskCard 没解析出来',
    );
    expect(find.byType(Card), findsOneWidget, reason: 'TaskCard 应该渲染成一张卡片');

    // ── **两个目录各归各位** ───────────────────────────────────
    // ⚠️ **不写死组件 id** —— 端脑改了 id（`task-0` → `task0`）这里也不受影响。
    final byType = <String, ComponentModel>{
      for (final c in surface.componentsModel.all) c.type: c,
    };
    expect(
      byType['TaskCard']?.catalog,
      shadowCatalogId,
      reason: '自建组件必须落在**自建目录**里',
    );
    expect(
      byType['Column']?.catalog,
      isNull,
      reason: '标准组件走**面的默认目录**（不点自己的目录）',
    );
    expect(byType['Text']?.catalog, isNull);

    processor.dispose();
  });

  testWidgets('⚠️ 迁移哨兵：裸 `catalogId` 仍被认（官方 TODO(#4082) 待删 ⇒ ⇒ 删掉那天这一格会红）', (
    WidgetTester tester,
  ) async {
    // ⚠️ **这一条是「上游删掉 legacy 回落」那一刻的**哨兵** —— 不是功能断言，
    //    是**迁移触发器**。
    //
    // ⚠️ **背景** —— 官方 a2ui_core 0.8.0 起，v1.0 的四个 mixin 键
    //    （`@catalogId`／`@metadata`／`@accessibility`／`@checks`）
    //    **被认可**，而**裸** `catalogId` 走**双读回落**
    //    （`processor.dart` 的 `_normalizeV1Component`）⇒ ⇒ 端脑
    //    （`a2ui_v1.rs`）与共享 fixture 写的**裸**写法**今天仍然被认**。
    //
    // ⚠️ **官方源码里明写着** —— `TODO(#4082): remove the legacy bare
    //    v1.0 mixin fallback. It only exists while v1.0 schemas, catalogs,
    //    and agent emitters move to the `@` names.`
    //    ⇒ ⇒ **删掉那天**，裸写法**不再被认** ⇒ ⇒ 端脑与 fixture 的
    //    组件**落回面的默认目录** ⇒ ⇒ **TaskCard 画不出来**
    //    ⇒ ⇒ 而官方对**未知属性**不一定报错 ⇒ ⇒ **失败长得像成功**。
    //
    // ⚠️ **这一格红了该怎么办** —— **两端同刀**：端脑
    //    （`telencephalon/src/a2a/a2ui_v1.rs` 的 `component.insert(
    //    "catalogId", ...)`）改成写 `@catalogId`，**同时**改共享
    //    fixture（`fixtures/a2ui/tasks_surface.json`／
    //    `fixtures/a2ui/agui_activity_v1.json`）与桌面端那份副本
    //    ⇒ ⇒ **不许只改一边**（那会让另一个端的 Rust 测试逐字不等）。
    //    ⚠️ **不许现在改** —— 官方**今天仍认**裸写法 ⇒ ⇒ 提前改会让
    //    今天对不上的那批字节**提前坏掉**。
    final processor = newProcessor();
    final errors = <A2uiRendererError>[];
    processor.model.onError.subscribe(errors.add);

    // ⚠️ **用端脑今天真的发的那一份形状** —— 裸 `catalogId`。
    processor.processMessages(<Map<String, Object?>>[
      _tasksMessage(cardId: 'task0', catalogKey: 'catalogId'),
    ]);
    await tester.pump();

    expect(
      errors,
      isEmpty,
      reason: '裸 `catalogId` 今天必须仍被认 ⇒ ⇒ 若这里红了 ⇒ ⇒ '
          '**官方删掉了 legacy 回落（TODO(#4082)）** ⇒ ⇒ '
          '**两端同刀**改 `@catalogId`（端脑 ＋ 共享 fixture ＋ 桌面端副本）',
    );
    final surface = processor.model.getSurface('shadow.tasks');
    expect(surface, isNotNull);
    final card = surface!.componentsModel.all.firstWhere(
      (c) => c.type == 'TaskCard',
    );
    expect(
      card.catalog,
      shadowCatalogId,
      reason: '裸写法必须**同样**把组件指向自建目录 ⇒ ⇒ 否则它会落回'
          '面的默认目录 ⇒ ⇒ TaskCard 画不出来（失败长得像成功）',
    );
    processor.dispose();
  });

  testWidgets('负控：组件 id 带**连字符**（`task-0`）⇒ 官方必须**拒**', (
    WidgetTester tester,
  ) async {
    // ⚠️ **这一条钉住「id 形状」那一格** —— v1.0 的组件 id 必须是合法的
    //    **UAX #31** 标识符（`^[\\p{XID_Start}_]\\p{XID_Continue}*$`
    //    ⇒ **连字符不行**）⇒ ⇒ `task-0` / `agent-0` **不合法**
    //    ⇒ ⇒ 官方 SDK **拒收整条 `createSurface`** ⇒ ⇒ **一个面都不会有**。
    //
    // ⚠️ **端脑那侧必须用无连字符的 id**（`task0` / `agent0`）。
    final processor = newProcessor();
    final errors = <A2uiRendererError>[];
    processor.model.onError.subscribe(errors.add);

    processor.processMessages(<Map<String, Object?>>[
      _tasksMessage(cardId: 'task-0'),
    ]);
    await tester.pump();

    expect(errors, isNotEmpty, reason: '不合规的 id 必须被拒（而不是被忽略）');
    expect(
      errors.map((e) => e.message).join(' | '),
      contains('task-0'),
      reason: '错误里必须**点名**那个不合规的组件 id',
    );
    expect(
      processor.model.getSurface('shadow.tasks'),
      isNull,
      reason: '被拒的 createSurface 不得留下半个面 ⇒ 界面上一个面都没有',
    );
    processor.dispose();
  });

  testWidgets('v1.0 的正规写法：组件的目录键是 `@catalogId` ⇒ 官方**认**', (
    WidgetTester tester,
  ) async {
    // ⚠️ **官方 SDK 0.8.0 改了这条规则** —— `@catalogId` 从
    //    「未识别的保留指令」（旧版**整条消息被拒**）变成
    //    **v1.0 认可的四个 mixin 键之一**
    //    （`@catalogId` / `@metadata` / `@accessibility` / `@checks`）。
    // ⇒ ⇒ 新版 SDK **接受** `@catalogId`，且它**优先于**旧式裸
    //    `catalogId` ⇒ ⇒ 这一格现在**是**官方推荐的写法。
    //
    // ⚠️ **为什么端脑那侧还没改** —— 端脑 `a2ui_v1.rs` 写的仍是**裸
    //    `catalogId`** ⇒ ⇒ 新版 SDK **双读**（裸 `catalogId` 仍认，
    //    只在没有同名自定义属性时才当 mixin）⇒ ⇒ **两端不用同时改**。
    //    裸写法**没有被官方删掉**，只是不再是推荐写法。
    final processor = newProcessor();
    final errors = <A2uiRendererError>[];
    processor.model.onError.subscribe(errors.add);

    processor.processMessages(<Map<String, Object?>>[
      _tasksMessage(cardId: 'task0', catalogKey: '@catalogId'),
    ]);
    await tester.pump();

    expect(
      errors,
      isEmpty,
      reason: '`@catalogId` 是 v1.0 的正规写法 ⇒ 官方必须**认**'
          '${errors.map((e) => e.message).join(' | ')}',
    );
    final surface = processor.model.getSurface('shadow.tasks');
    expect(surface, isNotNull, reason: '正规写法必须真的建出面来');
    final card = surface!.componentsModel.all.firstWhere(
      (c) => c.type == 'TaskCard',
    );
    expect(
      card.catalog,
      shadowCatalogId,
      reason: '`@catalogId` 必须把组件指向**自建目录**（与裸写法同义）',
    );
    processor.dispose();
  });

  testWidgets('负控：目录键**两种写法同时**出现 ⇒ 官方必须**拒**', (
    WidgetTester tester,
  ) async {
    // ⚠️ **官方 SDK 0.8.0 的新负控** —— `@catalogId`（新）与
    //    `catalogId`（旧）**同时**写在一个组件上 ⇒ ⇒ 官方报
    //    「cannot specify both」⇒ ⇒ **整条消息被拒**（不是被忽略）。
    //
    // ⚠️ **这一格为什么重要** —— 端脑现在写**裸** `catalogId`，
    //    官方文档与 `ComponentModel.toJson()` 现在吐**`@catalogId`**
    //    ⇒ ⇒ 将来若有人「顺手改成新写法」而**没删掉旧的**，
    //    两个键会**并存** ⇒ ⇒ 整块面**画不出来**且**报得出来**
    //    （不许静默）⇒ ⇒ 这一格钉住「两种写法不许同时用」。
    final processor = newProcessor();
    final errors = <A2uiRendererError>[];
    processor.model.onError.subscribe(errors.add);

    processor.processMessages(<Map<String, Object?>>[
      _tasksMessage(cardId: 'task0', bothCatalogKeys: true),
    ]);
    await tester.pump();

    expect(errors, isNotEmpty, reason: '两种写法并存必须被拒（而不是被忽略）');
    expect(
      errors.map((e) => e.message).join(' | '),
      contains('catalogId'),
      reason: '错误里必须**点名**那个目录键',
    );
    expect(
      processor.model.getSurface('shadow.tasks'),
      isNull,
      reason: '被拒的 createSurface 不得留下半个面',
    );
    processor.dispose();
  });

  testWidgets('自建目录里只有**真实存在的两个**组件', (
    WidgetTester tester,
  ) async {
    // ⚠️ **旧判据钉的是六个死目录项**（MemoryCard / ProgressStepper /
    //    NotificationToast / ToolCallCard / ConversationBubble /
    //    QuickActionButton）—— 它们是**死定义**（端脑从不下发，客户端也从不用）
    //    ⇒ ⇒ 断言改成钉**真实存在的两个**。
    final catalog = shadowCatalog();

    expect(catalog.id, shadowCatalogId);
    expect(
      catalog.components.keys.toSet(),
      <String>{'TaskCard', 'AgentStatusIndicator'},
      reason: '自建目录只声明这两个组件',
    );
    expect(catalog.protocolVersion, A2uiProtocolVersion.v1_0);

    // 而且**两个都真的画得出来**（不是只在目录里挂着）。
    final processor = newProcessor();
    processor.processMessages(<Map<String, Object?>>[conformantAgentsMessage()]);
    await tester.pump();

    final surface = processor.model.getSurface('shadow.agents');
    expect(surface, isNotNull);
    final indicators =
        surface!.componentsModel.all.where((c) => c.type == 'AgentStatusIndicator');
    expect(indicators, hasLength(2));
    for (final component in indicators) {
      expect(component.catalog, shadowCatalogId);
    }

    await tester.pumpWidget(
      MaterialApp(home: Scaffold(body: A2uiSurface(surface: surface))),
    );
    await tester.pump();

    expect(find.text('parietal'), findsOneWidget);
    expect(find.text('frontal'), findsOneWidget);

    processor.dispose();
  });

  test('同一个 surface 重新 createSurface ⇒ 不会开出第二个 surface', () async {
    // ⚠️ 这是**客户端自己的一个坑**：端脑按视图给**稳定**的 surface id
    //    （`shadow.tasks`）⇒ 第二次请求同一个视图会**再来一条
    //    `createSurface`** ⇒ 旧 SDK 会再触发一次「surface 建好了」
    //    ⇒ 列表里出现两个一样的界面。
    //
    // ⚠️ **v1.0 的机制变了**：官方 SDK 直接**拒收**重复创建
    //    （`A2uiIntegrityError`）⇒ ⇒ 客户端这边**只会有一个 surface**。
    final service = A2uiAgentService(
      serverUrl: 'http://127.0.0.1:1/a2a',
      shadowKeyProvider: () => null,
    );
    addTearDown(service.dispose);

    service.ingestSurfaceEvents(conformantTasksEvents());
    await _waitUntil(() => service.surfaceIds.isNotEmpty);
    service.ingestSurfaceEvents(conformantTasksEvents());
    await _waitUntil(() => service.surfaceIds.isNotEmpty);

    expect(
      service.surfaceIds,
      <String>['shadow.tasks'],
      reason: '两次必须是**同一个** surface id —— 否则界面上会出现两份一样的界面',
    );
    expect(service.surfaceIds, hasLength(1));
  });

  test('移动端现拼的那份 ≡ 跨端仓共享 fixture（逐键相等）', () {
    // ⚠️ **为什么要有这一格** —— 真机那条判据
    //    （`integration_test/a2ui_component_catalog_device_test.dart`）
    //    喂进去的字节是**移动端现拼**的那份（真机上**读不到**仓内文件）
    //    ⇒ ⇒ 若现拼那份与端脑断言**逐字**相等的跨端仓 fixture 漂了
    //    ⇒ ⇒ 真机那一格验的就**不是端脑那份形状**了
    //    ⇒ ⇒ 失败长得像「协议坏了」，真因却是「fixture 漂了」。
    final shared = _readContractFixture();
    expect(shared, hasLength(1), reason: '跨端仓 fixture 是**一条** createSurface');
    expect(
      _canonicalJson(shared.first),
      _canonicalJson(conformantTasksMessage()),
      reason: '移动端现拼的那份必须与**跨端仓共享 fixture**逐键相等'
          '（端脑的 Rust 测试断言它的产出逐字等于那份 ⇒ ⇒ 这一格钉的是'
          '「真机那条验的确实是端脑那份」）',
    );
  });
}

/// 任务看板的 v1.0 消息 —— **卡片 id 与目录键可变**（负控要用）。
///
/// ⚠️ **目录键有两种写法** —— 新写法 `@catalogId`（v1.0 的 mixin）
///    与旧写法裸 `catalogId`（官方仍**双读**）⇒ ⇒ `catalogKey` 选哪一种；
///    `bothCatalogKeys: true` ⇒ ⇒ **两个都写**（负控用 ⇒ 官方必须拒）。
Map<String, Object?> _tasksMessage({
  required String cardId,
  String catalogKey = 'catalogId',
  bool bothCatalogKeys = false,
}) {
  return <String, Object?>{
    'version': '1.0',
    'createSurface': <String, Object?>{
      'surfaceId': 'shadow.tasks',
      'catalogId': basicCatalogId,
      'components': <Map<String, Object?>>[
        <String, Object?>{
          'id': 'root',
          'component': 'Column',
          'children': <String>['title', cardId],
        },
        <String, Object?>{'id': 'title', 'component': 'Text', 'text': '# Tasks (1)'},
        <String, Object?>{
          'id': cardId,
          'component': 'TaskCard',
          catalogKey: shadowCatalogId,
          if (bothCatalogKeys) '@catalogId': shadowCatalogId,
          'title': '写周报',
          'description': '本周进展汇总',
          'status': 'in_progress',
          'priority': 'high',
        },
      ],
    },
  };
}

/// 等到 [predicate] 成立（上限 5 秒）。
Future<void> _waitUntil(bool Function() predicate) async {
  for (var i = 0; i < 100; i++) {
    if (predicate()) return;
    await Future<void>.delayed(const Duration(milliseconds: 50));
  }
  throw StateError('等待超时（5 秒）');
}

/// **逐键相等**（键序无关）—— 两份 JSON 的语义比较。
///
/// ⚠️ **为什么要它** —— 现拼那份是 Dart 的 map（插入序），共享 fixture 是
///    从 JSON 文件读进来的（文件里的键序）⇒ ⇒ **键序不该当语义**
///    ⇒ ⇒ 比**键值集合**，不比字节序。
String _canonicalJson(Object? value) {
  if (value is Map) {
    final keys = value.keys.map((k) => k.toString()).toList()..sort();
    final parts = keys.map((k) => '${jsonEncode(k)}:${_canonicalJson(value[k])}');
    return '{${parts.join(',')}}';
  }
  if (value is List) {
    return '[${value.map(_canonicalJson).join(',')}]';
  }
  return jsonEncode(value);
}
/// 读契约 fixture。
///
/// ⚠️ `flutter test` 的工作目录是**包根**（`shadow-mobile`），
/// 不是测试文件所在目录 ⇒ 相对路径要按包根算。
/// 但为了不把测试写死在某一个布局上，这里多试几个候选路径。
List<Map<String, Object?>> _readContractFixture() {
  const relative = 'fixtures/a2ui/tasks_surface.json';
  final candidates = <File>[
    File('../$relative'), // shadow-mobile → shadow/
    File('../../$relative'), // 测试文件目录起算
    File(relative), // 已经在 shadow/ 里
  ];
  for (final candidate in candidates) {
    if (candidate.existsSync()) {
      final decoded = jsonDecode(candidate.readAsStringSync());
      return (decoded as List<dynamic>)
          .map((e) => (e as Map).cast<String, Object?>())
          .toList();
    }
  }
  throw StateError(
    '找不到契约 fixture。试过：'
    '${candidates.map((f) => f.path).join(' | ')}'
    '（当前工作目录 ${Directory.current.path}）',
  );
}
