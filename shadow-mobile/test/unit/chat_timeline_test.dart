import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/utils/chat_timeline.dart';

/// **聊天记录时间线 —— 纯逻辑判据**（契约 C1／C2／C3／C4）。
///
/// ⚠️ 这些判据**不许**用 mock 形状糊弄过去：解析器吃的就是**真回包形状**
/// （坏形状 ⇒ 必须判红）。
void main() {
  Map<String, dynamic> item(
    String id, {
    String role = 'user',
    String content = 'hello',
    String createdAt = '2026-12-28T00:00:00Z',
  }) {
    return <String, dynamic>{
      'id': id,
      'session_id': 's-1',
      'role': role,
      'content': content,
      'created_at': createdAt,
    };
  }

  group('读口信封：形状不认识 ⇒ 报错（不是空列表）', () {
    test('不是对象 / 没有 items 数组 ⇒ HistoryShapeError', () {
      expect(
        () => parseHistoryPage(<dynamic>[]),
        throwsA(isA<HistoryShapeError>()),
      );
      expect(
        () => parseHistoryPage(null),
        throwsA(isA<HistoryShapeError>()),
      );
      expect(
        () => parseHistoryPage(<String, dynamic>{'nope': 1}),
        throwsA(isA<HistoryShapeError>()),
      );
      expect(
        () => parseHistoryPage(<String, dynamic>{}),
        throwsA(isA<HistoryShapeError>()),
      );
    });

    test('一格缺 id / 缺 content / 缺 created_at ⇒ 报错', () {
      final bad = <Map<String, dynamic>>[
        <String, dynamic>{'role': 'user', 'content': 'x', 'created_at': 't'},
        <String, dynamic>{'id': 'a', 'role': 'user', 'created_at': 't'},
        <String, dynamic>{'id': 'a', 'role': 'user', 'content': 'x'},
      ];
      for (final entry in bad) {
        expect(
          () => parseHistoryPage(<String, dynamic>{'items': <dynamic>[entry]}),
          throwsA(isA<HistoryShapeError>()),
          reason: '这一格必须判红：$entry',
        );
      }
    });

    test('角色不认识 ⇒ 报错（不许悄悄当成「用户」）', () {
      expect(
        () => parseHistoryPage(<String, dynamic>{
          'items': <dynamic>[item('a', role: 'assistant')],
        }),
        returnsNormally,
      );
      expect(
        () => parseHistoryPage(<String, dynamic>{
          'items': <dynamic>[item('a', role: 'robot')],
        }),
        throwsA(isA<HistoryShapeError>()),
      );
    });

    test('正常的一页 ⇒ 逐字解析（游标不透明、has_more 只认 true）', () {
      final page = parseHistoryPage(<String, dynamic>{
        'items': <dynamic>[item('a'), item('b', role: 'assistant')],
        'next_cursor': 'cursor-1',
        'prev_cursor': null,
        'has_more': true,
        'degraded_sources': <dynamic>['vector'],
      });
      expect(page.items.length, 2);
      expect(page.items.first.id, 'a');
      expect(page.items.first.sessionId, 's-1');
      expect(page.items.last.role, 'assistant');
      expect(page.nextCursor, 'cursor-1');
      expect(page.prevCursor, isNull);
      expect(page.hasMore, isTrue);
      expect(page.degradedSources, <String>['vector']);
    });
  });

  group('问句检索：非法格判红', () {
    test('outcome=hits ＋ hits=[] ⇒ 判红（不许画成「没找到」）', () {
      expect(
        () => parseRecallResponse(<String, dynamic>{
          'outcome': 'hits',
          'hits': <dynamic>[],
        }),
        throwsA(
          isA<RecallUnavailableError>().having(
            (e) => e.reason,
            'reason',
            RecallUnavailableReason.badShape,
          ),
        ),
      );
    });

    test('outcome 不认识 ⇒ bad_shape', () {
      expect(
        () => parseRecallResponse(<String, dynamic>{
          'outcome': 'maybe',
          'hits': <dynamic>[],
        }),
        throwsA(isA<RecallUnavailableError>()),
      );
    });

    test('命中缺 message_id ⇒ bad_shape（落不到正本一条消息）', () {
      expect(
        () => parseRecallResponse(<String, dynamic>{
          'outcome': 'hits',
          'hits': <dynamic>[
            <String, dynamic>{'snippet': '片段'},
          ],
        }),
        throwsA(isA<RecallUnavailableError>()),
      );
    });

    test('三态都能解析；no_history／no_match 不许被当成 hits', () {
      for (final outcome in <String>['no_history', 'no_match']) {
        final response = parseRecallResponse(<String, dynamic>{
          'outcome': outcome,
          'hits': <dynamic>[],
          'sources_used': <dynamic>[],
          'degraded_sources': <dynamic>[],
        });
        expect(response.outcome, outcome);
        expect(response.hits, isEmpty);
      }
      final hits = parseRecallResponse(<String, dynamic>{
        'outcome': 'hits',
        'hits': <dynamic>[
          <String, dynamic>{
            'message_id': 'm-1',
            'session_id': 's-1',
            'role': 'user',
            'created_at': '2026-12-28T00:00:00Z',
            'seq': 7,
            'snippet': '我们昨天聊了什么',
          },
        ],
      });
      expect(hits.hits.single.messageId, 'm-1');
      expect(hits.hits.single.seq, 7);
    });
  });

  group('三态 ＋ 顶部那一行', () {
    test('初始 ⇒ loading', () {
      expect(initialTimelineView().state, TimelineState.loading);
      expect(timelineTopLine(initialTimelineView()), isA<TimelineTopLineNone>());
    });

    test('空页 ⇒ empty（空态，不是错误）', () {
      final view = appendHistoryPage(
        initialTimelineView(),
        const HistoryPage(items: <CanonicalMessage>[], hasMore: false),
        mode: 'newer',
      );
      expect(view.state, TimelineState.empty);
      expect(timelineTopLine(view), isA<TimelineTopLineNone>());
    });

    test('has_more=false ＋ 有内容 ⇒ 已到顶（不是错误）', () {
      final view = appendHistoryPage(
        initialTimelineView(),
        HistoryPage(
          items: const <CanonicalMessage>[
            CanonicalMessage(
              id: 'a',
              sessionId: 's-1',
              role: 'user',
              content: 'x',
              createdAt: '2026-12-28T00:00:00Z',
            ),
          ],
          hasMore: false,
        ),
        mode: 'newer',
      );
      expect(view.state, TimelineState.ready);
      expect(view.atTop, isTrue);
      expect(timelineTopLine(view), isA<TimelineTopLineAtTop>());
    });

    test('加载中 ⇒ loading；失败 ⇒ error（可重试的那一条）', () {
      final loading = initialTimelineView().copyWith(loadingOlder: true);
      expect(timelineTopLine(loading), isA<TimelineTopLineLoading>());
      final failed = initialTimelineView().copyWith(error: 'boom');
      final line = timelineTopLine(failed);
      expect(line, isA<TimelineTopLineError>());
      expect((line as TimelineTopLineError).message, 'boom');
    });
  });

  group('向上加载：更早的插在前面', () {
    CanonicalMessage msg(String id) => CanonicalMessage(
          id: id,
          sessionId: 's-1',
          role: 'user',
          content: id,
          createdAt: '2026-12-28T00:00:00Z',
        );

    test('older ⇒ 插在前面，顺序仍是「从旧到新」', () {
      final newer = appendHistoryPage(
        initialTimelineView(),
        HistoryPage(
          items: <CanonicalMessage>[msg('b'), msg('c')],
          hasMore: true,
        ),
        mode: 'newer',
      );
      final older = appendHistoryPage(
        newer,
        HistoryPage(items: <CanonicalMessage>[msg('a')], hasMore: false),
        mode: 'older',
      );
      expect(older.messages.map((m) => m.id).toList(), <String>['a', 'b', 'c']);
      expect(older.atTop, isTrue);
      expect(older.olderCursor, isNull);
    });

    test('前端不排序、不去重（服务端给什么就是什么）', () {
      final view = appendHistoryPage(
        initialTimelineView(),
        HistoryPage(
          items: <CanonicalMessage>[msg('b'), msg('b')],
          hasMore: true,
        ),
        mode: 'newer',
      );
      expect(view.messages.map((m) => m.id).toList(), <String>['b', 'b']);
    });

    test('newer ⇒ 接在后面', () {
      final older = appendHistoryPage(
        initialTimelineView(),
        HistoryPage(items: <CanonicalMessage>[msg('a')], hasMore: true),
        mode: 'newer',
      );
      final newer = appendHistoryPage(
        older,
        HistoryPage(items: <CanonicalMessage>[msg('b')], hasMore: true),
        mode: 'newer',
      );
      expect(newer.messages.map((m) => m.id).toList(), <String>['a', 'b']);
      expect(newer.atTop, isTrue);
    });
  });

  group('引用 → 定位', () {
    CanonicalMessage msg(String id) => CanonicalMessage(
          id: id,
          sessionId: 's-1',
          role: 'user',
          content: id,
          createdAt: '2026-12-28T00:00:00Z',
        );

    test('在窗口里 ⇒ 给下标；不在 ⇒ null ＋ needsOlderLoad 为真', () {
      final messages = <CanonicalMessage>[msg('a'), msg('b')];
      expect(locateByMessageId(messages, 'b'), 1);
      expect(locateByMessageId(messages, 'zz'), isNull);
      expect(needsOlderLoad(messages, 'b'), isFalse);
      expect(needsOlderLoad(messages, 'zz'), isTrue);
    });
  });

  group('片段：来自命中本身（前端不许自己摘正文）', () {
    test('超长 ⇒ 截断加省略号', () {
      final hit = RecallHit(
        messageId: 'm-1',
        sessionId: 's-1',
        role: 'user',
        createdAt: '2026-12-28T00:00:00Z',
        snippet: '   一段   很长的   正文   ',
      );
      expect(hitSnippet(hit), '一段 很长的 正文');
      expect(hitSnippet(hit, 4), '一段 很…');
    });
  });
}
