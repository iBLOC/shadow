import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/openui/openui_program.dart';

/// **认脸** —— 这段文字是不是一段 OpenUI Lang 程序。
///
/// ⚠️ 判据错的后果是**界面说假话**：
/// 认不出来 ⇒ ⇒ 模型写的程序被当普通文字画 ⇒ ⇒ 用户看到一堆代码；
/// 认错了 ⇒ ⇒ 普通回复被当程序画 ⇒ ⇒ 界面空了。
void main() {
  group('looksLikeOpenUiProgram', () {
    test('第一行是 root = ⇒ 是程序', () {
      expect(
        looksLikeOpenUiProgram('root = TaskCard("Ship", null, "pending", "low")'),
        isTrue,
      );
    });

    test('前导空行不影响判定', () {
      expect(
        looksLikeOpenUiProgram('\n\nroot = TaskCard("Ship")'),
        isTrue,
      );
    });

    test('官方消息协议标记 ⇒ 是程序', () {
      expect(
        looksLikeOpenUiProgram(']]>openui:content\nroot = TaskCard("x")'),
        isTrue,
      );
    });

    test('普通 markdown 回复 ⇒ **不是**程序', () {
      expect(looksLikeOpenUiProgram('# 今天的任务\n- 写代码'), isFalse);
      expect(looksLikeOpenUiProgram('这是一段普通回答。'), isFalse);
      expect(looksLikeOpenUiProgram(''), isFalse);
    });

    test('⚠️ root = 出现在**中间**不算程序（入口语句必须在第一行）', () {
      expect(
        looksLikeOpenUiProgram('先说一句话\nroot = TaskCard("Ship")'),
        isFalse,
      );
    });

    test('⚠️ 提到 root 但不是赋值 ⇒ 不是程序', () {
      expect(looksLikeOpenUiProgram('root means 根'), isFalse);
    });
  });

  group('给模型的指令', () {
    test('指令里带着官方规范（语法规则 ＋ 组件签名）', () {
      final instruction = openUiTurnInstruction();
      expect(instruction.contains('OpenUI Lang program'), isTrue);
      expect(instruction.contains('## Syntax Rules'), isTrue);
      expect(instruction.contains('TaskCard(title: string'), isTrue);
    });

    test('⚠️ 指令末尾是那三条追加规则（模型最后读到的那一段）', () {
      final instruction = openUiTurnInstruction();
      expect(
        instruction.indexOf('Root component: the root statement must be exactly one of'),
        greaterThan(0),
      );
      expect(
        instruction.indexOf('Optional arguments are positional'),
        greaterThan(
          instruction.indexOf(
            'Root component: the root statement must be exactly one of',
          ),
        ),
      );
      // ⚠️ **语言规则是最后一条** —— 它是模型最后读到的那一句
      // ⇒ ⇒ 「OpenUI 回英文」那道防线（协议值不许翻译也在这一条里）。
      expect(
        instruction.indexOf('Language: write every user-visible string'),
        greaterThan(
          instruction.indexOf('Optional arguments are positional'),
        ),
      );
    });
  });
}
