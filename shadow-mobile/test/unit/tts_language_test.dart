import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shadow_mobile/services/app_config_service.dart';
import 'package:shadow_mobile/tts_engine.dart';
import 'package:shadow_mobile/tts_language.dart';

/// **TTS 语种** —— 移动端这一侧的判据（2026-12-08 那一刀）。
///
/// ⚠️ **这一族与 neuron 的 `src/tts/language.rs` 用同一组用例**
/// ⇒ ⇒ 两边的判据不许漂（客户端判错**不会**造成胡话，服务器会自己重判；
/// 但 **Android 内置腿不经过服务器** ⇒ ⇒ 客户端这一侧判错就会用错嗓子）。
///
/// ⚠️ **承重的那几格**：① 相对多数（不是「有没有汉字」）；② 「判不出」
/// **不许**当成中文；③ **检测优先、提示兜底**（客户端写死 zh-CN 也不许
/// 把英文判成中文）；④ 三条本地腿**都带语种**（以前端脑／neuron 那两条
/// **把 lang 丢掉** ⇒ ⇒ 英文喂进纯中文族 ⇒ ⇒ 胡话）。
void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  const channel = MethodChannel('com.ibloc.shadow/tts');

  late List<MethodCall> nativeCalls;
  late Directory tempDir;
  late File tempFile;

  Iterable<MethodCall> spoken() =>
      nativeCalls.where((c) => c.method == 'speak');

  setUp(() async {
    nativeCalls = [];
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (call) async {
      nativeCalls.add(call);
      if (call.method == 'isInitialized') return true;
      if (call.method == 'playAudio') return true;
      return null;
    });

    tempDir = await Directory.systemTemp.createTemp('tts_lang_');
    tempFile = File('${tempDir.path}/app_config.json');
    AppConfigService.configFileOverride = () async => tempFile;

    await AppConfigService().setTtsEngineType(null);
    await AppConfigService().setTtsExternalUrl(null);

    TtsEngine.runtimeAgentPort = () => 39203;
    TtsEngine.runtimeAdminToken = null;
  });

  tearDown(() async {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, null);
    AppConfigService.configFileOverride = null;
    TtsEngine.runtimeAgentPort = null;
    TtsEngine.runtimeAdminToken = null;
    TtsEngine.clearFailure();
    TtsEngine.clearSkip();
    TtsEngine.clearDowngrade();
    if (await tempDir.exists()) {
      await tempDir.delete(recursive: true);
    }
  });

  MockClient scripted(
    List<http.Request> seen, {
    int status = 200,
    List<int>? bytes,
    String body = '',
  }) {
    return MockClient((req) async {
      seen.add(req);
      if (bytes != null) {
        return http.Response.bytes(
          bytes,
          status,
          headers: {'content-type': 'audio/mpeg'},
        );
      }
      return http.Response(
        body,
        status,
        headers: {'content-type': 'application/json'},
      );
    });
  }

  group('语种判据（与 neuron 同一口径）', () {
    test('纯英文 ⇒ 英文', () {
      expect(
        detectTtsLanguage('The tribal chieftain called for the boy.'),
        TtsTextLanguage.english,
      );
    });

    test('纯中文 ⇒ 中文', () {
      expect(
        detectTtsLanguage('今天天气不错，我们一起出去走走吧。'),
        TtsTextLanguage.chinese,
      );
    });

    test('纯数字 ⇒ **判不出**（不许落中文）', () {
      // ⚠️ 承重：这一格红了 ⇒ ⇒ 纯数字内容会被中文族硬合成。
      expect(detectTtsLanguage('2026'), TtsTextLanguage.unknown);
      expect(detectTtsLanguage('   '), TtsTextLanguage.unknown);
    });

    test('混排 ⇒ **相对多数**（不是「有没有汉字」）', () {
      // ⚠️ 承重：「含汉字 ⇒ 中文」会把这一句判成中文 ⇒ ⇒ 英文那半句
      // 被中文族硬合成 ⇒ ⇒ 胡话。
      expect(
        detectTtsLanguage('请翻译成中文：hello world'),
        TtsTextLanguage.english,
      );
      // ⚠️ **样例要真的中文占多数**（样例与断言配错 ⇒ ⇒ 判据自己红）。
      expect(
        detectTtsLanguage('这是一句中文，夹杂少量 English 单词'),
        TtsTextLanguage.chinese,
      );
    });

    test('提示的写法都认（zh／zh-CN／en／EN-us）', () {
      expect(parseTtsLanguageHint('zh-CN'), TtsTextLanguage.chinese);
      expect(parseTtsLanguageHint('EN-us'), TtsTextLanguage.english);
      expect(parseTtsLanguageHint('  zh  '), TtsTextLanguage.chinese);
      expect(parseTtsLanguageHint('ja'), isNull);
      expect(parseTtsLanguageHint(''), isNull);
      expect(parseTtsLanguageHint(null), isNull);
    });

    test('**检测优先、提示兜底**（客户端写死 zh-CN 也不许把英文判成中文）', () {
      expect(
        resolveTtsLanguage('hello world', hint: 'zh-CN'),
        TtsTextLanguage.english,
      );
      expect(
        resolveTtsLanguage('2026', hint: 'en'),
        TtsTextLanguage.english,
      );
      expect(
        resolveTtsLanguage('2026', hint: null),
        TtsTextLanguage.unknown,
      );
    });
  });

  group('三条本地腿都带语种（以前端脑／neuron 那两条把 lang 丢掉）', () {
    test('端脑腿 ⇒ 请求体带 language（英文 ⇒ en）', () async {
      final seen = <http.Request>[];
      final engine = TtsEngine(
        httpClient: scripted(seen, bytes: List<int>.filled(16, 3)),
      );

      await engine.speak('The tribal chieftain called for the boy.');

      expect(seen, hasLength(1));
      final body = json.decode(seen.single.body) as Map<String, dynamic>;
      expect(body['language'], 'en');
    });

    test('端脑腿 ⇒ 中文 ⇒ language=zh', () async {
      final seen = <http.Request>[];
      final engine = TtsEngine(
        httpClient: scripted(seen, bytes: List<int>.filled(16, 3)),
      );

      await engine.speak('今天天气不错。');

      final body = json.decode(seen.single.body) as Map<String, dynamic>;
      expect(body['language'], 'zh');
    });

    test('Rust 腿 ⇒ 请求体是 neuron 的形状（input ＋ language）', () async {
      final seen = <http.Request>[];
      final engine = TtsEngine(httpClient: scripted(seen, bytes: null));
      await engine.setEngineType(TtsEngineType.rust);

      await engine.speak('hello world');

      expect(seen, hasLength(1));
      expect(seen.single.url.path, '/v1/audio/speech');
      final body = json.decode(seen.single.body) as Map<String, dynamic>;
      // ⚠️ 承重：以前递的是 {'text','voice_path','speed'} ⇒ ⇒ 字段名对不上
      // ⇒ ⇒ 'input' 缺失 ⇒ ⇒ 反序列化 400 ⇒ ⇒ 这条腿从来没通过过。
      expect(body['input'], 'hello world');
      expect(body.containsKey('text'), isFalse);
      expect(body['language'], 'en');
    });

    test('Android 内置腿 ⇒ 英文用**英语的嗓子**（en-US）', () async {
      final engine = TtsEngine(httpClient: scripted([]));
      await engine.setEngineType(TtsEngineType.androidBuiltIn);

      await engine.speak('hello world');

      expect(spoken(), hasLength(1));
      expect(spoken().single.arguments['lang'], 'en-US');
    });

    test('Android 内置腿 ⇒ 中文仍是 zh-CN', () async {
      final engine = TtsEngine(httpClient: scripted([]));
      await engine.setEngineType(TtsEngineType.androidBuiltIn);

      await engine.speak('你好');

      expect(spoken().single.arguments['lang'], 'zh-CN');
    });
  });
}
