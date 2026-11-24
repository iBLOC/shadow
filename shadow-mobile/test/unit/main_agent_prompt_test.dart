/// persona 里的**记忆那一节**（2026-11-23 真机取证那一格）。
///
/// ⚠️ **为什么这一格要有钉**：真机判决——同一台设备、同一句「我叫什么？」：
/// persona **不提**记忆 ⇒ ⇒ 大脑答「我这边没有查到你的名字记录…可能是记忆
/// 查询出现了问题」；persona **只加一句**「回答涉及用户个人信息的问题时以
/// `[相关记忆]` 为准」⇒ ⇒ 大脑答「**Test Zero**」。
///
/// ⇒ ⇒ **检索是通的、记忆块是挂上的，模型却不用它** ⇒ ⇒ 因为 persona 把
/// 「不确定 → 询问用户」写成了硬规则 ⇒ ⇒ 界面正常、回答正常、只是**没有记忆**
/// ⇒ ⇒ 「失败长得像成功」。
///
/// ⇒ ⇒ 所以 persona **必须**说清记忆从哪来、以它为准 ⇒ ⇒ 这一条把它钉住。
library;

import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/agents/main_agent/main_agent_prompt.dart';

void main() {
  test('persona 必须说清记忆怎么用（否则大脑有记忆、模型不用）', () {
    final String prompt = MainAgentPrompt.defaultSystemPrompt;
    expect(
      prompt.contains('[相关记忆]'),
      isTrue,
      reason: 'persona 里一个字都没提记忆 ⇒ ⇒ 大脑检索到了也不会用',
    );
    expect(
      prompt.contains('为准'),
      isTrue,
      reason: '提了记忆却没说「以它为准」⇒ ⇒ 模型仍会按「不确定 → 询问用户」走',
    );
  });

  test('「不确定 → 询问用户」那一格必须带「先看记忆」（不许自相矛盾）', () {
    final String prompt = MainAgentPrompt.defaultSystemPrompt;
    final String line = prompt
        .split('\n')
        .firstWhere((String l) => l.contains('询问用户'));
    expect(
      line.contains('[相关记忆]'),
      isTrue,
      reason: '「不确定 → 询问用户」没带「先看 [相关记忆]」⇒ ⇒ 与记忆那一节互相打',
    );
  });

  test('这一刀不许动到 skill/tool 那两格（占位符仍被替换）', () {
    final String prompt = MainAgentPrompt.buildSystemPrompt(
      skills: <String>['x_skill'],
      mcpTools: <String>['y_tool'],
    );
    expect(prompt.contains('___SKILLS___'), isFalse);
    expect(prompt.contains('___TOOLS___'), isFalse);
    expect(prompt.contains('x_skill'), isTrue);
    expect(prompt.contains('y_tool'), isTrue);
  });
}
