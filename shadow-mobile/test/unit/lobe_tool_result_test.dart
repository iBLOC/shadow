import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/agui/lobe_tool_result.dart';

/// 叶区本地工具的**载荷**判据。
///
/// ⚠️ **这一份是跨端契约**：端脑 `agent_loop.rs` 产的形状改了，这里必须跟着改
/// ⇒ ⇒ 桌面端 `src/lib/agui/__tests__/lobeToolResult.test.ts` 与这一份
/// **逐字同口径**（同一个 `ok` 字段、同两句话）。
void main() {
  group('叶区本地工具结果的载荷', () {
    test('成功：ok=true ⇒ ⇒ 输出原样带出来', () {
      final LobeToolResult r = parseLobeToolResult(
        '{"ok":true,"output":{"content":[{"type":"text","text":"hi"}],"isError":false}}',
      );
      expect(r.ok, isTrue);
      expect(r.error, isNull);
      final Map<String, dynamic> output = r.output! as Map<String, dynamic>;
      expect(output['isError'], isFalse);
      expect((output['content']! as List<dynamic>).length, 1);
    });

    test('失败：ok=false ⇒ ⇒ 原因**带出来**（不许空着）', () {
      final LobeToolResult r =
          parseLobeToolResult('{"ok":false,"error":"engine refused"}');
      expect(r.ok, isFalse);
      expect(r.error, 'engine refused');
      expect(r.output, isNull);
    });

    test('失败但**没给原因** ⇒ ⇒ 给一句默认（**响亮**，不静默）', () {
      final LobeToolResult r = parseLobeToolResult('{"ok":false}');
      expect(r.ok, isFalse);
      expect(r.error, 'the tool reported a failure');
    });

    test('形状不认识（没有 ok）⇒ ⇒ **判失败**（不许当成功）', () {
      final LobeToolResult r = parseLobeToolResult('{"output":"没有 ok 字段"}');
      expect(r.ok, isFalse);
      expect(r.error, kUnrecognizedResultShape);
      expect(r.output, isNull);
    });

    test('坏 JSON ／ 空串 ⇒ ⇒ 判失败（**响亮**）', () {
      expect(parseLobeToolResult('not json').ok, isFalse);
      expect(parseLobeToolResult('not json').error, kUnrecognizedResultShape);
      expect(parseLobeToolResult('').ok, isFalse);
      expect(parseLobeToolResult('').error, kUnrecognizedResultShape);
      expect(parseLobeToolResult(null).ok, isFalse);
    });

    test('已经是对象（不是字符串）⇒ ⇒ 也认同一份形状', () {
      final LobeToolResult r = parseLobeToolResult(<String, dynamic>{
        'ok': true,
        'output': <String, dynamic>{'content': <dynamic>[]},
      });
      expect(r.ok, isTrue);
      expect(r.output, isA<Map<String, dynamic>>());
    });

    test('预览：端脑那族输出信封 ⇒ ⇒ 原文带出来', () {
      final String? preview = lobeToolResultPreview(<String, dynamic>{
        'content': <dynamic>[
          <String, dynamic>{
            'type': 'text',
            'text': 'Navigated to https://example.test/uuid',
          },
        ],
        'isError': false,
      });
      expect(preview, 'Navigated to https://example.test/uuid');
    });

    test('预览：**截断要说出来**（不许悄悄砍掉一半）', () {
      final String long = 'x' * 900;
      final String? preview = lobeToolResultPreview(long, maxChars: 600);
      expect(preview, isNotNull);
      expect(preview!.endsWith('…'), isTrue);
      expect(preview.length, 601);
    });
  });
}
