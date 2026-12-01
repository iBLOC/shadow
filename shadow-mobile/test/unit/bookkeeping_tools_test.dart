import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations_zh.dart';
import 'package:shadow_mobile/services/client_tools/client_tool_registry.dart';

/// 记账工具 —— 「订单截图 → VLM 抽字段 → **用户确认** → 写本体」那条链的
/// 移动端一半。
///
/// ⚠️ 钉三件事：
/// ① `bookkeeping_record` **必须** `requiresApproval`（确认是本能力的安全阀）；
/// ② 必填三格（direction / amount / occurred_at）进 JSON Schema；
/// ③ 参数读不出来 → **明确失败**，不许悄悄记一笔错的。
void main() {
  ClientToolRegistry registryWith({
    Future<Map<String, dynamic>> Function(Map<String, dynamic> draft)?
    createBookkeepingEntry,
    Future<Map<String, dynamic>> Function(Map<String, dynamic> query)?
    listBookkeepingEntries,
    Future<Map<String, dynamic>> Function(String id, Map<String, dynamic> body)?
    reverseBookkeepingEntry,
  }) {
    return buildMobileClientTools(
      setAccentColor: (_) async {},
      setDarkMode: (_) async {},
      fetchSurfaceEvents: (_) async => const [],
      l10nProvider: AppLocalizationsZh.new,
      generateImage: (_) async => <String, dynamic>{},
      createBookkeepingEntry: createBookkeepingEntry,
      listBookkeepingEntries: listBookkeepingEntries,
      reverseBookkeepingEntry: reverseBookkeepingEntry,
    );
  }

  final uuid = RegExp(
    r'^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
  );

  group('bookkeeping_record', () {
    test('要求用户先批准（确认才写）', () {
      final registry = registryWith(
        createBookkeepingEntry: (_) async => <String, dynamic>{},
      );
      final tool = registry.lookup('bookkeeping_record');
      expect(tool, isNotNull);
      expect(tool!.requiresApproval, isTrue);
    });

    test('必填三格进 JSON Schema', () {
      final registry = registryWith(
        createBookkeepingEntry: (_) async => <String, dynamic>{},
      );
      final openai = toOpenAiTools(registry).firstWhere(
        (t) => t['function']['name'] == 'bookkeeping_record',
      );
      final params = openai['function']['parameters'] as Map<String, dynamic>;
      expect(params['required'], [
        'direction',
        'amount',
        'occurred_at',
      ]);
      final properties = params['properties'] as Map<String, dynamic>;
      expect((properties['direction'] as Map)['enum'], ['expense', 'income']);
      expect((properties['category'] as Map)['enum'], contains('other'));
    });

    test('把参数映射成草稿（带幂等键）并回一句回执', () async {
      final drafts = <Map<String, dynamic>>[];
      final registry = registryWith(
        createBookkeepingEntry: (draft) async {
          drafts.add(draft);
          return <String, dynamic>{
            'id': 'bookkeeping:abc',
            'direction': 'expense',
            'amount': 35.5,
            'currency': 'CNY',
            'merchant': '麦当劳',
            'occurredAt': '2026-11-29T12:30',
            'category': 'food',
          };
        },
      );
      final tool = registry.lookup('bookkeeping_record')!;

      final result =
          await tool.execute(<String, dynamic>{
                'direction': 'expense',
                'amount': 35.5,
                'occurred_at': '2026-11-29T12:30',
                'merchant': '麦当劳',
                'category': 'food',
                'note': '午饭',
              })
              as Map<String, dynamic>;

      expect(drafts, hasLength(1));
      expect(drafts.single['direction'], 'expense');
      expect(drafts.single['amount'], 35.5);
      expect(drafts.single['occurredAt'], '2026-11-29T12:30');
      expect(drafts.single['merchant'], '麦当劳');
      expect(drafts.single['category'], 'food');
      expect(drafts.single['note'], '午饭');
      expect(drafts.single['clientEntryId'], matches(uuid));
      expect(result['report'], contains('recorded:'));
      expect(result['report'], contains('bookkeeping:abc'));
    });

    test('金额读不出来 ⇒ 明确失败（不猜、不写）', () async {
      var called = false;
      final registry = registryWith(
        createBookkeepingEntry: (_) async {
          called = true;
          return <String, dynamic>{};
        },
      );
      final tool = registry.lookup('bookkeeping_record')!;
      await expectLater(
        tool.execute(<String, dynamic>{
          'direction': 'expense',
          'occurred_at': '2026-11-29',
        }),
        throwsA(isA<ArgumentError>()),
      );
      expect(called, isFalse);
    });

    test('没有日期 ⇒ 明确失败（不许拿今天顶替）', () async {
      final registry = registryWith(
        createBookkeepingEntry: (_) async => <String, dynamic>{},
      );
      final tool = registry.lookup('bookkeeping_record')!;
      await expectLater(
        tool.execute(<String, dynamic>{'direction': 'expense', 'amount': 35.5}),
        throwsA(isA<ArgumentError>()),
      );
    });

    test('没接线 ⇒ 响亮失败（不是「已入账」）', () async {
      final registry = registryWith();
      final tool = registry.lookup('bookkeeping_record')!;
      await expectLater(
        tool.execute(<String, dynamic>{
          'direction': 'expense',
          'amount': 35.5,
          'occurred_at': '2026-11-29',
        }),
        throwsA(isA<StateError>()),
      );
    });

    test('同一次工具调用重试复用 clientEntryId；不同调用各一个', () async {
      final drafts = <Map<String, dynamic>>[];
      final registry = registryWith(
        createBookkeepingEntry: (draft) async {
          drafts.add(draft);
          return <String, dynamic>{
            'id': 'bookkeeping:abc',
            'direction': 'expense',
            'amount': 35.5,
            'currency': 'CNY',
            'occurredAt': '2026-11-29T12:30',
            'category': 'food',
          };
        },
      );
      final tool = registry.lookup('bookkeeping_record')!;
      const args = <String, dynamic>{
        'direction': 'expense',
        'amount': 35.5,
        'occurred_at': '2026-11-29T12:30',
      };

      await tool.executeWithContext!(
        args,
        const ClientToolContext(toolCallId: 'call-1'),
      );
      // 同一次调用重试/重批 ⇒ ⇒ 同一个幂等键（端脑落在同一个本体主体上）。
      await tool.executeWithContext!(
        args,
        const ClientToolContext(toolCallId: 'call-1'),
      );
      await tool.executeWithContext!(
        args,
        const ClientToolContext(toolCallId: 'call-2'),
      );

      expect(drafts, hasLength(3));
expect(drafts[0]['clientEntryId'], drafts[1]['clientEntryId']);
      expect(drafts[2]['clientEntryId'], isNot(drafts[0]['clientEntryId']));
      expect(drafts[0]['clientEntryId'], matches(uuid));
    });


    test('当轮图片的 artifactId 进草稿（证据图）', () async {
      final drafts = <Map<String, dynamic>>[];
      final registry = registryWith(
        createBookkeepingEntry: (draft) async {
          drafts.add(draft);
          return <String, dynamic>{
            'id': 'bookkeeping:abc',
            'direction': 'expense',
            'amount': 35.5,
            'currency': 'CNY',
            'occurredAt': '2026-11-29T12:30',
            'category': 'food',
          };
        },
      );
      final tool = registry.lookup('bookkeeping_record')!;
      await tool.executeWithContext!(
        <String, dynamic>{
          'direction': 'expense',
          'amount': 35.5,
          'occurred_at': '2026-11-29T12:30',
        },
        const ClientToolContext(
          toolCallId: 'call-evidence',
          attachmentArtifactIds: <String>['doc-9'],
        ),
      );
      expect(drafts.single['evidenceArtifactId'], 'doc-9');
    });
  });

  group('bookkeeping_correct', () {
    // ⚠️ **更正＝冲正＋新笔**（2026-12-01 用户裁定）—— 与 UI 那条路**逐字
    // 同形**：① 冲正原笔（写反向新笔、原笔**不动**、留痕）② 再记一条新的。
    // ⇒ ⇒ 不许就地改写原笔（那会绕过「更正留痕」这条裁定）。
    test('要求用户先批准（更正＝两次写）', () {
      final registry = registryWith(
        createBookkeepingEntry: (_) async => <String, dynamic>{},
        reverseBookkeepingEntry: (_, __) async => <String, dynamic>{},
      );
      final tool = registry.lookup('bookkeeping_correct');
      expect(tool, isNotNull);
      expect(tool!.requiresApproval, isTrue);
    });

    test('两跳：先冲正原笔、再记一条新的', () async {
      final reversed = <String>[];
      final drafts = <Map<String, dynamic>>[];
      final registry = registryWith(
        createBookkeepingEntry: (draft) async {
          drafts.add(draft);
          return <String, dynamic>{
            'id': 'bookkeeping:new',
            'direction': 'expense',
            'amount': 8.9,
            'currency': 'CNY',
            'occurredAt': '2026-11-30',
            'category': 'shopping',
          };
        },
        reverseBookkeepingEntry: (id, body) async {
          reversed.add(id);
          return <String, dynamic>{'id': id};
        },
      );
      final result = await registry.lookup('bookkeeping_correct')!.execute(
        <String, dynamic>{
          'entry_id': 'bookkeeping:8f14e45f-ceea-467a-9e4b-3a1b2c3d4e5f',
          'direction': 'expense',
          'amount': 8.9,
          'occurred_at': '2026-11-30',
          'category': 'shopping',
        },
      );
      expect(reversed, <String>['bookkeeping:8f14e45f-ceea-467a-9e4b-3a1b2c3d4e5f']);
      expect(drafts, hasLength(1));
      expect(drafts.single['amount'], 8.9);
      expect(drafts.single['direction'], 'expense');
      expect(drafts.single['occurredAt'], '2026-11-30');
      // 冲正笔与新笔**两个不同的幂等键**（否则重试会把新笔冲掉）。
      expect(drafts.single['clientEntryId'], matches(uuid));
      final report = (result as Map)['report'] as String;
      expect(report, contains('corrected:'));
    });

    test('缺 entry_id ⇒ 明确失败（不许猜要改哪一条）', () async {
      var reversed = false;
      var created = false;
      final registry = registryWith(
        createBookkeepingEntry: (_) async {
          created = true;
          return <String, dynamic>{};
        },
        reverseBookkeepingEntry: (_, __) async {
          reversed = true;
          return <String, dynamic>{};
        },
      );
      await expectLater(
        registry.lookup('bookkeeping_correct')!.execute(<String, dynamic>{
          'direction': 'expense',
          'amount': 8.9,
          'occurred_at': '2026-11-30',
        }),
        throwsA(isA<FormatException>()),
      );
      expect(reversed, isFalse);
      expect(created, isFalse);
    });

    test('没接线 ⇒ 响亮失败（不许假装更正了）', () async {
      final registry = registryWith();
      await expectLater(
        registry.lookup('bookkeeping_correct')!.execute(<String, dynamic>{
          'entry_id': 'bookkeeping:8f14e45f-ceea-467a-9e4b-3a1b2c3d4e5f',
          'direction': 'expense',
          'amount': 8.9,
          'occurred_at': '2026-11-30',
        }),
        throwsA(isA<StateError>()),
      );
    });
  });

  group('bookkeeping_list', () {
    test('只读（不需要确认）', () {
      final registry = registryWith(
        listBookkeepingEntries: (_) async => <String, dynamic>{},
      );
      final tool = registry.lookup('bookkeeping_list');
      expect(tool, isNotNull);
      expect(tool!.requiresApproval, isFalse);
    });

    test('把月汇总与明细写成一句给模型看的报告', () async {
      final queries = <Map<String, dynamic>>[];
      final registry = registryWith(
        listBookkeepingEntries: (query) async {
          queries.add(query);
          return <String, dynamic>{
            'month': '2026-11',
            'months': ['2026-11'],
            'entries': [
              {
                'id': 'bookkeeping:abc',
                'direction': 'expense',
                'amount': 35.5,
                'currency': 'CNY',
                'merchant': '麦当劳',
                'occurredAt': '2026-11-29T12:30',
                'category': 'food',
              },
            ],
            'summary': [
              {'currency': 'CNY', 'expense': 35.5, 'income': 0, 'count': 1},
            ],
          };
        },
      );
      final tool = registry.lookup('bookkeeping_list')!;
      final result =
          await tool.execute(<String, dynamic>{'month': '2026-11'})
              as Map<String, dynamic>;

      expect(queries.single, {'month': '2026-11'});
      final report = result['report'] as String;
      expect(report, contains('2026-11'));
      expect(report, contains('CNY expense 35.50'));
      expect(report, contains('麦当劳'));
    });
  });
}
