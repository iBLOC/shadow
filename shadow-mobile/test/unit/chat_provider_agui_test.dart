import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/multimodal/multimodal.dart';
import 'package:shadow_mobile/providers/chat_provider.dart';
import 'package:shadow_mobile/providers/render_tier.dart';
import 'package:shadow_mobile/services/capabilities/capability.dart';
import 'package:shadow_mobile/services/client_tools/client_tool_registry.dart';
import 'package:shadow_mobile/services/database/app_settings.dart';
import 'package:shadow_mobile/agui/lobe_tool_result.dart';

import 'agui_fakes.dart';
import 'fake_app_settings.dart';

/// 移动端那一格的 **AG-UI 接线**判据。
///
/// ⚠️ **只假运输层** ⇒ ⇒ driver／SSE 解析／协议归约／provider 的执行器
/// **全都是真的** ⇒ ⇒ 这里钉的是**生产那一路**
/// （与桌面端 `fetchImpl` 假法同口径 ⇒ ⇒ 两端判据同一条规则）。
void main() {
  ChatNotifier notifierWith({
    required FakeAguiBrain brain,
    ClientToolRegistry? tools,
    AuthorizationMode Function(Capability capability)? modeFor,
    AppSettingsRepository? settings,
  }) {
    return ChatNotifier(
      MockTts(),
      ToolMockClient(),
      clientTools: tools,
      capabilityModeFor: modeFor,
      aguiHttpClient: brain,
      settings: settings,
    );
  }

  /// 对话流里最后一条**助手**消息的正文。
  String? lastAssistantText(ChatNotifier notifier) {
    final texts = notifier.state.messages
        .where((m) => m.role == ChatRole.assistant && m.toolCall == null)
        .map((m) => m.content)
        .toList();
    return texts.isEmpty ? null : texts.last;
  }

  group('AG-UI 那一路：文本', () {
    test('文本增量逐字进对话流（不是只在流里飘着）', () async {
      final brain = FakeAguiBrain(rounds: <List<String>>[
        <String>[
          aguiText('你好'),
          aguiText(',世界'),
          aguiFinished(),
        ],
      ]);
      final notifier = notifierWith(brain: brain);

      await notifier.generateResponse('hi');

      expect(lastAssistantText(notifier), '你好,世界');
      // 流完了 ⇒ streamingText 要清空（不然界面上留着一截残字）。
      expect(notifier.state.streamingText, '');
      expect(notifier.state.isLoading, isFalse);
      expect(notifier.state.errorMessage, isNull);
    });
  });

  group('AG-UI 那一路：失败不许长得像成功', () {
    test('RUN_ERROR ⇒ 如实抛，**带上大脑的原话**', () async {
      final brain = FakeAguiBrain(rounds: <List<String>>[
        <String>[aguiError('设备拒绝了这一轮')],
      ]);
      final notifier = notifierWith(brain: brain);

      await notifier.generateResponse('hi');

      // ⚠️ 原话要**看得见**（不然用户只看到「出错了」三个字）。
      expect(notifier.state.errorMessage, contains('设备拒绝了这一轮'));
      expect(notifier.state.isLoading, isFalse);
    });

    test('流没跑完（没有 RUN_FINISHED）⇒ 抛（不许当成跑完了）', () async {
      final brain = FakeAguiBrain(rounds: <List<String>>[
        <String>[aguiText('半句')],
      ]);
      final notifier = notifierWith(brain: brain);

      await notifier.generateResponse('hi');

      expect(notifier.state.errorMessage, contains('without RUN_FINISHED'));
    });

    test('非 2xx ⇒ 抛，**带上大脑的原话**', () async {
      final brain = FakeAguiBrain(
        rounds: <List<String>>[
          <String>[aguiFinished()],
        ],
        statuses: <int>[400],
        bodies: <String>['请把字节内联成 data source'],
      );
      final notifier = notifierWith(brain: brain);

      await notifier.generateResponse('hi');

      expect(
        notifier.state.errorMessage,
        contains('请把字节内联成 data source'),
      );
    });
  });

  group('AG-UI 那一路：请求面', () {
    test('工具清单**整份带上去**（少了它 ⇒ 设备工具静默失灵）', () async {
      final brain = FakeAguiBrain(rounds: <List<String>>[
        <String>[aguiText('好'), aguiFinished()],
      ]);
      final notifier = notifierWith(
        brain: brain,
        tools: ClientToolRegistry([
          ClientTool(
            name: 'set_theme',
            description: 'Change the app theme colour',
            execute: (args) async => <String, dynamic>{'applied': 'indigo'},
          ),
        ]),
      );

      await notifier.generateResponse('换个色');

      final Map<String, dynamic> request = brain.requests.single;
      final List<dynamic> tools = request['tools'] as List<dynamic>;
      expect(tools, hasLength(1));
      expect((tools.single as Map)['name'], 'set_theme');
      // ⚠️ AG-UI 的工具是**扁平**形状（**不套 function**）。
      expect((tools.single as Map).containsKey('function'), isFalse);
      // 用户那句话也在请求里。
      final List<dynamic> messages = request['messages'] as List<dynamic>;
      final List<dynamic> content =
          (messages.single as Map)['content'] as List<dynamic>;
      expect((content.single as Map)['text'], '换个色');
    });

    test('「彻底关闭」的能力**不进**清单（模型看不见它）', () async {
      final brain = FakeAguiBrain(rounds: <List<String>>[
        <String>[aguiText('好'), aguiFinished()],
      ]);
      final notifier = notifierWith(
        brain: brain,
        tools: ClientToolRegistry([
          ClientTool(
            name: 'mobile_tap',
            description: 'Tap a point.',
            capability: Capability.mobileUse,
            execute: (args) async => <String, dynamic>{'tapped': true},
          ),
          ClientTool(
            name: 'set_theme',
            description: 'Change the app theme colour',
            execute: (args) async => <String, dynamic>{'applied': 'indigo'},
          ),
        ]),
        modeFor: (Capability capability) => AuthorizationMode.disabled,
      );

      await notifier.generateResponse('点一下');

      final List<dynamic> tools =
          brain.requests.single['tools'] as List<dynamic>;
      final List<String> names = tools
          .map((dynamic t) => (t as Map)['name'] as String)
          .toList();
      // ⚠️ 「彻底关闭」的能力对模型**不存在** ⇒ ⇒ 模型看不见它。
      expect(names, isNot(contains('mobile_tap')));
      expect(names, contains('set_theme'));
    });

    test('附件**内联**进请求（legacy 的 media_type ⇒ AG-UI 的 mimeType）', () async {
      // ⚠️ 编码器要**读盘** ⇒ ⇒ 得有一个真的文件。
      final Directory dir = Directory.systemTemp.createTempSync('agui-attach');
      addTearDown(() => dir.deleteSync(recursive: true));
      final File file = File('${dir.path}/shot.png');
      file.writeAsBytesSync(<int>[1, 2, 3, 4, 5]);

      final brain = FakeAguiBrain(rounds: <List<String>>[
        <String>[aguiText('看到了'), aguiFinished()],
      ]);
      final notifier = notifierWith(brain: brain);

      await notifier.generateResponseWithAttachments(
        '看这张图',
        <MultimodalInput>[
          MultimodalInput(
            type: MultimodalInputType.file,
            data: file,
            path: file.path,
          ),
        ],
      );

      final List<dynamic> messages =
          brain.requests.single['messages'] as List<dynamic>;
      final List<dynamic> content =
          (messages.single as Map)['content'] as List<dynamic>;
      // ⚠️ **接缝**：legacy 的载荷键是 media_type（下划线）
      // ⇒ ⇒ AG-UI 的 part 键是 mimeType（驼峰）⇒ ⇒ 照抄键名就错了。
      final Map<String, dynamic> part =
          content.firstWhere((dynamic p) => (p as Map)['type'] == 'image')
              as Map<String, dynamic>;
      final Map<String, dynamic> source =
          part['source'] as Map<String, dynamic>;
      expect(source['type'], 'data');
      expect(source['mimeType'], 'image/png');
      expect(source['value'], base64Encode(<int>[1, 2, 3, 4, 5]));
    });
  });

  group('AG-UI 那一路：叶区自己跑的工具结果', () {
    /// 一条大脑发来的「叶区工具结果」帧（**真形状**：大脑 CUSTOM 面）。
    String lobeToolResultFrame({
      required String toolName,
      required String resultJson,
      int latencyMs = 289,
    }) {
      return aguiFrame('CUSTOM', <String, dynamic>{
        'name': 'encephalon_tool_result',
        'value': <String, dynamic>{
          'agent': 'temporal',
          'name': toolName,
          'result': resultJson,
          'latencyMs': latencyMs,
        },
      });
    }

    test('大脑说它跑了 web_fetch ⇒ ⇒ 对话流里**那张卡真的在**', () async {
      final brain = FakeAguiBrain(rounds: <List<String>>[
        <String>[
          lobeToolResultFrame(
            toolName: 'web_fetch',
            resultJson:
                '{"ok":true,"output":{"content":[{"type":"text","text":"Navigated to https://example.test/uuid"}],"isError":false}}',
          ),
          aguiText('抓到了'),
          aguiFinished(),
        ],
      ]);
      final notifier = notifierWith(brain: brain);

      await notifier.generateResponse('抓一下');

      // ⚠️ **承重断言**：不是「有一条消息」，而是**那张卡**在对话流里
      // ⇒ ⇒ 这一族以前**整族掉在 default 分支里**（只记一条日志）
      // ⇒ ⇒ 屏幕上什么都看不见。
      final List<ChatMessageModel> cards = notifier.state.messages
          .where((ChatMessageModel m) => m.toolCall != null)
          .toList();
      expect(cards, hasLength(1));
      final ToolCallModel call = cards.single.toolCall!;
      expect(call.name, 'web_fetch');
      expect(call.status, ToolCallStatus.succeeded);
      // ⚠️ **第三档**：结果**这一轮**已经被模型用掉了 ⇒ ⇒ 不是「还没回传」。
      expect(call.delivery, ToolCallDelivery.local);
      // 结果原文要能拿出来（卡片上画的是它）。
      expect(lobeToolResultPreview(call.result), contains('example.test'));
    });

    test('失败 ⇒ ⇒ 那张卡是**失败**（不许长成成功）', () async {
      final brain = FakeAguiBrain(rounds: <List<String>>[
        <String>[
          lobeToolResultFrame(
            toolName: 'web_fetch',
            resultJson: '{"ok":false,"error":"engine refused"}',
          ),
          aguiFinished(),
        ],
      ]);
      final notifier = notifierWith(brain: brain);

      await notifier.generateResponse('抓一下');

      final List<ChatMessageModel> cards = notifier.state.messages
          .where((ChatMessageModel m) => m.toolCall != null)
          .toList();
      expect(cards, hasLength(1));
      expect(cards.single.toolCall!.status, ToolCallStatus.failed);
      expect(cards.single.toolCall!.errorText, 'engine refused');
    });

    test('形状不认识 ⇒ ⇒ 判失败（**不许**当成功）', () async {
      final brain = FakeAguiBrain(rounds: <List<String>>[
        <String>[
          lobeToolResultFrame(
            toolName: 'web_fetch',
            resultJson: '{"output":"没有 ok 字段"}',
          ),
          aguiFinished(),
        ],
      ]);
      final notifier = notifierWith(brain: brain);

      await notifier.generateResponse('抓一下');

      final List<ChatMessageModel> cards = notifier.state.messages
          .where((ChatMessageModel m) => m.toolCall != null)
          .toList();
      expect(cards, hasLength(1));
      expect(cards.single.toolCall!.status, ToolCallStatus.failed);
      expect(cards.single.toolCall!.errorText, kUnrecognizedResultShape);
    });

    test('**活体那一格**：真的大脑吐的真字节 ⇒ ⇒ 真对话流里有那张卡', () async {
      // ⚠️ **默认跳过**：没有那个文件就跳过（大脑没起 ⇒ ⇒ 不许变成一条红
      // ⇒ ⇒ 否则它会被加白 ⇒ ⇒ 那一格就永久死了）。
      final String path = Platform.environment['AGUI_LIVE_SSE'] ?? '';
      if (path.isEmpty) {
        markTestSkipped('没有 AGUI_LIVE_SSE ⇒ ⇒ 大脑没起 ⇒ ⇒ 跳过');
        return;
      }
      final File file = File(path);
      if (!file.existsSync()) {
        markTestSkipped('AGUI_LIVE_SSE 指的文件不在：$path');
        return;
      }
      final String raw = file.readAsStringSync();
      // ⚠️ **真字节**（原样，一行不改）⇒ ⇒ 真 driver／真协议归约那条路。
      final List<String> frames = raw
          .split('\n')
          .where((String l) => l.startsWith('data:'))
          .map((String l) => '$l\n\n')
          .toList();
      expect(frames.length, greaterThan(0));
      // 真字节里**真的有**那条叶区工具结果（大脑那一侧真的出声了）。
      expect(raw.contains('encephalon_tool_result'), isTrue);

      final brain = FakeAguiBrain(rounds: <List<String>>[frames]);
      final notifier = notifierWith(brain: brain);

      await notifier.generateResponse('抓一下');

      final List<ChatMessageModel> cards = notifier.state.messages
          .where((ChatMessageModel m) => m.toolCall != null)
          .toList();
      expect(cards, hasLength(1));
      final ToolCallModel call = cards.single.toolCall!;
      expect(call.name, 'web_fetch');
      expect(call.status, ToolCallStatus.succeeded);
      expect(call.delivery, ToolCallDelivery.local);
      // 结果原文里真的有那次真抓取的 uuid ⇒ ⇒ 「模型自己抓的」不是背的。
      expect(lobeToolResultPreview(call.result), contains('uuid'));
    });
  });

  group('AG-UI 那一路：OpenUI 模式（官方提示词注入）', () {
    test('⚠️ **默认关** ⇒ ⇒ 请求**一个字都不变**', () async {
      final brain = FakeAguiBrain(rounds: <List<String>>[
        <String>[aguiText('好'), aguiFinished()],
      ]);
      final notifier = notifierWith(brain: brain);

      await notifier.generateResponse('换个色');

      final List<dynamic> messages =
          brain.requests.single['messages'] as List<dynamic>;
      final List<dynamic> content =
          (messages.single as Map)['content'] as List<dynamic>;
      expect(content, hasLength(1));
      expect((content.single as Map)['text'], '换个色');
    });

    test('开着 ⇒ ⇒ 官方提示词是**第一个 text part**，用户那句在后面', () async {
      final brain = FakeAguiBrain(rounds: <List<String>>[
        <String>[aguiText('好'), aguiFinished()],
      ]);
      final notifier = notifierWith(brain: brain);
      // ⚠️ **临时覆盖**（对话内那枚芯片）⇒ ⇒ 覆盖赢过默认档。
      notifier.setRenderTierOverride(RenderTier.openui);

      await notifier.generateResponse('列个任务');

      final List<dynamic> messages =
          brain.requests.single['messages'] as List<dynamic>;
      final List<dynamic> content =
          (messages.single as Map)['content'] as List<dynamic>;
      expect(content, hasLength(2));
      expect((content.first as Map)['type'], 'text');
      final String instruction = (content.first as Map)['text'] as String;
      // ⚠️ **提示词是官方生成器出的那段** ⇒ ⇒ 不是手抄的一句。
      expect(
        instruction,
        contains('Answer this turn as an OpenUI Lang program'),
      );
      expect(instruction, contains('TaskCard('));
      // 用户那句**在后面**（桌面端那一格**同款**）。
      expect((content.last as Map)['text'], '列个任务');
      // ⚠️ **末尾那个换行** —— 大脑 `content_text` 把多个 text part
      // **直接拼起来**（`join("")`）⇒ ⇒ 不给换行 ⇒ ⇒ 用户那句会**粘在**
      // 提示词最后一行后面 ⇒ ⇒ 模型读到的是一句被粘住的话。
      expect(instruction.endsWith('\n'), isTrue);
    });

    test('**默认档＝openui** ⇒ ⇒ 不用碰芯片也注入（默认档真的在管事）', () async {
      final brain = FakeAguiBrain(rounds: <List<String>>[
        <String>[aguiText('好'), aguiFinished()],
      ]);
      // ⚠️ **盘上那一档就是 openui** ⇒ ⇒ 新 notifier 读盘读到它。
      final repo = FakeAppSettings();
      repo.values[renderTierSettingKey] = 'openui';
      final notifier = notifierWith(brain: brain, settings: repo);
      await Future<void>.delayed(const Duration(milliseconds: 20));
      expect(notifier.state.defaultTier, RenderTier.openui);
      expect(notifier.state.openUiMode, isTrue);

      await notifier.generateResponse('列个任务');

      final List<dynamic> messages =
          brain.requests.single['messages'] as List<dynamic>;
      final List<dynamic> content =
          (messages.single as Map)['content'] as List<dynamic>;
      expect(content, hasLength(2));
      expect((content.first as Map)['type'], 'text');
      expect(
        (content.first as Map)['text'],
        contains('Answer this turn as an OpenUI Lang program'),
      );
    });
  });
}
