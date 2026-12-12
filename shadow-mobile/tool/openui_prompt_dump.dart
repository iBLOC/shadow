// 移动端 vendor 的 Dart 移植（ai_sdk_openui）⇒ 提示词对拍用的输出。
//
// ⚠️ **这个脚本是「尺子的一半」** —— 另一半是官方 TS
// （scripts/openui-parity/official-prompt-dump.mjs）⇒ ⇒ 两边吃同一份
// 目录真相 ⇒ ⇒ 各吐一段提示词 ⇒ ⇒ 由父仓
// scripts/check-openui-prompt-parity.mjs **逐字**对账。
//
// 用法（在 shadow-mobile 目录下）：
//   dart run tool/openui_prompt_dump.dart <out.json>
import 'dart:convert';
import 'dart:io';

import 'package:shadow_mobile/services/openui/openui_program.dart';

void main(List<String> args) {
  if (args.isEmpty) {
    stderr.writeln('用法：dart run tool/openui_prompt_dump.dart <out.json>');
    exitCode = 2;
    return;
  }
  final out = <String, Object?>{
    'systemPrompt': openUiSystemPrompt(),
    'systemPromptWithPreamble': openUiSystemPrompt(preamble: 'You are the shadow assistant.'),
    'rootRules': openUiRootRules,
  };
  File(args[0]).writeAsStringSync(
    const JsonEncoder.withIndent('  ').convert(out),
  );
}
