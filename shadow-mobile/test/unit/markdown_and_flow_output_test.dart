import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations_zh.dart';
import 'package:shadow_mobile/screens/flows_screen.dart';
import 'package:shadow_mobile/widgets/chat/markdown_text.dart';

/// 「助手消息里的 Markdown」与「流程结果那句话」（2026-11-26）。
///
/// ⚠️ 这两格都是**真机走查逮到的界面假话**：
///  - 模型的回复写着 `**The Ocean and the Sea**`，气泡把星号**原样**给用户看；
///  - 流程跑完的弹窗正文是 `{}`（Dart 的 Map.toString）。
void main() {
  group('Markdown 粗筛', () {
    test('认得出真正的记号', () {
      expect(MarkdownText.looksLikeMarkdown('**加粗**'), isTrue);
      expect(MarkdownText.looksLikeMarkdown('# 标题'), isTrue);
      expect(MarkdownText.looksLikeMarkdown('- 第一条\n- 第二条'), isTrue);
      expect(MarkdownText.looksLikeMarkdown('1. 第一步'), isTrue);
      expect(MarkdownText.looksLikeMarkdown('> 引用'), isTrue);
      expect(MarkdownText.looksLikeMarkdown('行内 `code` 写法'), isTrue);
      expect(MarkdownText.looksLikeMarkdown('看这个 [链接](https://a.b)'), isTrue);
      expect(MarkdownText.looksLikeMarkdown('---'), isTrue);
      expect(MarkdownText.looksLikeMarkdown('| a | b |\n|---|---|'), isTrue);
    });

    test('纯文本不算（走原来的 Text，与改动之前逐字一致）', () {
      expect(MarkdownText.looksLikeMarkdown('好的'), isFalse);
      expect(MarkdownText.looksLikeMarkdown('记住了：我爱好打羽毛球'), isFalse);
      expect(
        MarkdownText.looksLikeMarkdown('第一行\n第二行\n\n第三段'),
        isFalse,
        reason: '换行不是 Markdown 记号',
      );
      // 单价写法（乘号 / 星号强调没闭合）不该被当成记号。
      expect(MarkdownText.looksLikeMarkdown('3 * 4 = 12'), isFalse);
      expect(MarkdownText.looksLikeMarkdown('C# 和 F#'), isFalse);
    });
  });

  group('助手消息渲染', () {
    testWidgets('有记号 ⇒ 星号不再原样出现在屏上', (tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: Scaffold(
            body: MarkdownText('**The Ocean and the Sea**\n\n正文第一段。'),
          ),
        ),
      );
      // 渲染出来的是「The Ocean and the Sea」（没有星号）。
      expect(find.text('The Ocean and the Sea'), findsOneWidget);
      expect(find.textContaining('**'), findsNothing);
    });

    testWidgets('没有记号 ⇒ 还是普通 Text（一段一字不改）', (tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: Scaffold(body: MarkdownText('记住了：我的名字叫 Test Zero')),
        ),
      );
      expect(find.text('记住了：我的名字叫 Test Zero'), findsOneWidget);
    });
  });

  group('流程结果那句话', () {
    final l10n = AppLocalizationsZh();

    test('空产出说成一句话，不是 {}', () {
      expect(describeFlowOutputs(null, l10n), l10n.flowRunCompletedNoOutput);
      expect(describeFlowOutputs(<String, dynamic>{}, l10n),
          l10n.flowRunCompletedNoOutput);
      expect(describeFlowOutputs(<String, dynamic>{}, l10n), isNot('{}'));
    });

    test('有产出给缩进过的 JSON（不是 Dart 的 {a: 1}）', () {
      final text = describeFlowOutputs(<String, dynamic>{'reply': 'ok'}, l10n);
      expect(text, contains('"reply": "ok"'));
      expect(text, contains('\n'), reason: '多行缩进过');
      expect(text, isNot(contains('{reply: ok}')));
    });
  });
}
