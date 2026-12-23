import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/widgets/chat_bubble.dart';

void main() {
  testWidgets('主动消息 ⇒ 气泡头上有那个标', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: MessageBubble(
            message: ChatMessage.assistantLabelled(
              '「写文档」已完成。',
              '主动消息',
            ),
          ),
        ),
      ),
    );
    expect(find.text('主动消息'), findsOneWidget);
    expect(find.text('「写文档」已完成。'), findsOneWidget);
  });

  testWidgets('普通助手回复 ⇒ 不画标', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: MessageBubble(message: ChatMessage.assistant('好的')),
        ),
      ),
    );
    expect(find.text('好的'), findsOneWidget);
    expect(find.text('主动消息'), findsNothing);
  });
}
