import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart' as http_testing;
import 'package:shadow_mobile/providers/conversation_mode_provider.dart';
import 'package:shadow_mobile/services/prefrontal_client.dart';

/// **会话创建失败 ⇒ ⇒ 原因与码都留住** —— 单元级判据。
///
/// ⚠️ 2026-12-03：`_createSession` 以前是
///    `catch (e) { debugPrint(...); return null; }` ⇒ ⇒ **原因被吞**
///    ⇒ ⇒ 调用方只知道「没建起来」不知道「为什么」⇒ ⇒ 界面只能说
///    ⇒ ⇒ 一句**硬编码英文**（`Failed to create session`）⇒ ⇒ 说不出因。
///
/// ⚠️ **这一跳走的是海马体面**（`/hippocampus/api/sessions`）⇒ ⇒ 失败体是
///    **顶层**的 `{"code":"config_error",…}` ⇒ ⇒ **字符串族码**。
void main() {
  test('会话创建失败 ⇒ ⇒ 原因与码都进 state（不许只 debugPrint）', () async {
    final client = PrefrontalClient(
      baseUrl: 'http://127.0.0.1:60080',
      client: http_testing.MockClient(
        (request) async => http.Response(
          '{"code":"config_error","message":"backend not configured"}',
          503,
          headers: {'content-type': 'application/json; charset=utf-8'},
        ),
      ),
    );
    final notifier = ConversationModeNotifier(prefrontalClient: client);

    final ok = await notifier.connect();

    expect(ok, isFalse);
    // ⚠️ **原因留住**（不许是空/null ⇒ ⇒ 那就是「原因被吞」）。
    expect(notifier.state.errorMessage, isNotNull);
    expect(notifier.state.errorMessage, isNotEmpty);
    expect(notifier.state.errorMessage, contains('config_error'));
    // ⚠️ **码留住**（海马体面那一枚**字符串**族码）⇒ ⇒ 界面**按族分因**
    //    时**不必**从文案里猜。
    expect(notifier.state.errorCode, 'config_error');

    notifier.dispose();
  });
}