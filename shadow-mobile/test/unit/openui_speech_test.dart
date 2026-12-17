import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/openui/openui_speech.dart';

/// 仓根上的那份契约（**跨端同一份期望值**）。
///
/// ⚠️ 从当前目录**往上找** ⇒ ⇒ 无论测试是从仓根还是从 shadow-mobile 起的
/// ⇒ ⇒ 都读**同一份**文件（不然两台机器读的不是同一份契约）。
File _repoFile(String relative) {
  var dir = Directory.current;
  for (var i = 0; i < 8; i++) {
    final candidate = File('${dir.path}${Platform.pathSeparator}$relative');
    if (candidate.existsSync()) return candidate;
    dir = dir.parent;
  }
  throw StateError('找不到仓内文件：$relative');
}

void main() {
  final cases = (jsonDecode(
        _repoFile('fixtures/openui/speech-cases.json').readAsStringSync(),
      ) as Map<String, dynamic>)['cases'] as List;

  test('契约用例逐条对得上（跨端同一份期望值）', () {
    expect(cases, isNotEmpty);
    for (final raw in cases) {
      final c = raw as Map<String, dynamic>;
      final id = c['id'] as String;
      final speech = openUiProgramSpeech(c['program'] as String);
      if (c['text'] == null) {
        expect(speech, isNull, reason: id);
        continue;
      }
      expect(speech, isNotNull, reason: id);
      expect(speech!.text, c['text'], reason: id);
      expect(speech.locale, c['locale'], reason: id);
    }
  });

  test('**绝不念源码** —— 念出来的话里不许出现赋值号／组件名（缺陷本身）', () {
    for (final raw in cases) {
      final c = raw as Map<String, dynamic>;
      final id = c['id'] as String;
      final speech = openUiProgramSpeech(c['program'] as String);
      if (speech == null) continue;
      expect(speech.text, isNot(contains('root =')), reason: id);
      expect(speech.text, isNot(contains('TaskCard(')), reason: id);
      expect(
        speech.text,
        isNot(contains('AgentStatusIndicator(')),
        reason: id,
      );
    }
  });

  test('不是程序 ⇒ ⇒ null（调用方照旧原样念那段文字）', () {
    expect(openUiProgramSpeech('好的，我来帮你。'), isNull);
    expect(openUiProgramSpeech(''), isNull);
  });

  test('组件不认识 ⇒ ⇒ null（**绝不回落成念源码**）', () {
    expect(openUiProgramSpeech('root = NotAComponent("x")'), isNull);
  });

  test('纯函数 ⇒ ⇒ 念几次都是同一句', () {
    const program = 'root = TaskCard("写完发布说明", null, "in_progress", "high")';
    expect(openUiProgramSpeech(program), openUiProgramSpeech(program));
  });
}
