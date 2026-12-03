import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/providers/chat_provider.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';

import 'agui_fakes.dart';

/// **会话创建失败 ⇒ ⇒ 走得到 ＋ 按族说人话**（2026-12-03）。
///
/// ⚠️ **这一刀为什么存在** —— 以前「会话创建失败」那一格只有
///    **单元级**读数（`ConversationModeNotifier.connect()` 在移动端
///    **零调用点** ⇒ ⇒ 真机上**走不到**）⇒ ⇒ 失败长得像成功
///    （用户只看到一句笼统的 `Error: …`）。
///
/// ⚠️ 现在挂在**真在跑**的那一跳上：`POST /shadow/v1/conversations`
///    （端脑方言）⇒ ⇒ 失败体是端脑自己的
///    `{"error":{"code":4040,…}}` ⇒ ⇒ **有数字码** ⇒ ⇒ 界面**按族分因**。
///
/// ⚠️ 这里用的是**真 HTTP**（进程内一个临时端口）⇒ ⇒ 走的是**真客户端**
///    ⇒ ⇒ 不是把失败**塞进** provider 的假货。
void main() {
  test('会话创建失败 ⇒ ⇒ 原因、码都留住（端脑那枚数字码）', () async {
    final server = await HttpServer.bind('127.0.0.1', 0);
    server.listen((req) async {
      req.response.statusCode = 404;
      req.response.headers.contentType = ContentType.json;
      req.response.write(
        jsonEncode({
          'error': {'code': 4040, 'message': 'no such conversation'},
        }),
      );
      await req.response.close();
    });
    addTearDown(() => server.close(force: true));

    final notifier = ChatNotifier(
      MockTts(),
      TelencephalonClient(baseUrl: 'http://127.0.0.1:${server.port}'),
      // 大脑**在跑**（失败是端脑自己回的 404，不是「还没就绪」）。
      brainRunningProvider: () => true,
    );
    addTearDown(notifier.dispose);

    await notifier.generateResponse('你好');

    // 等失败横幅落地（发送是异步的 ⇒ ⇒ 轮询，不睡死等）。
    for (var i = 0; i < 400; i++) {
      if (notifier.state.errorMessageL10nKey != null) break;
      await Future<void>.delayed(const Duration(milliseconds: 5));
    }

    // ⚠️ **说清是「建会话」这一步**（不是一句笼统的 Error）。
    expect(
      notifier.state.errorMessageL10nKey,
      ChatStateL10nKey.errorSessionCreateFailed,
    );
    expect(notifier.state.errorMessage, contains('4040'));
    // ⚠️ **码留住**（端脑那枚数字码）⇒ ⇒ 界面**按族分因**不必从文案里猜。
    expect(notifier.state.errorCode, 4040);
  });

  test('孪生负控：没有码 ⇒ ⇒ 不许编一枚出来', () async {
    final server = await HttpServer.bind('127.0.0.1', 0);
    server.listen((req) async {
      req.response.statusCode = 500;
      req.response.write('boom');
      await req.response.close();
    });
    addTearDown(() => server.close(force: true));

    final notifier = ChatNotifier(
      MockTts(),
      TelencephalonClient(baseUrl: 'http://127.0.0.1:${server.port}'),
      brainRunningProvider: () => true,
    );
    addTearDown(notifier.dispose);

    await notifier.generateResponse('你好');

    for (var i = 0; i < 400; i++) {
      if (notifier.state.errorMessageL10nKey != null) break;
      await Future<void>.delayed(const Duration(milliseconds: 5));
    }

    expect(notifier.state.errorCode, isNull);
  });
}
