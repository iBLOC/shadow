import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart' as http_testing;
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';

/// **端脑那枚机器码活到移动端** —— 判据。
///
/// ⚠️ 2026-12-02：端脑的错误体统一成自己的规范形状
///    （`{"error":{code,message,details,hint}}`）⇒ ⇒ 客户端**按码分支**，
///    不读文案 ⇒ ⇒ 这一条钉的是「码真的到了调用方手里」。
///
/// ⚠️ **码不许被编出来** ⇒ ⇒ 解不出就是解不出（`null`）⇒ ⇒
///    「没有机器码」与「机器码是 0」是**两件事**。
void main() {
  /// 端脑的规范错误体（**真形状**，不是编的）。
  final String newShape = jsonEncode({
    'error': {
      'code': 4040,
      'message': 'Not found: no such entity',
      'details': {'upstream_code': 'not_found'},
    },
  });

  /// 老端脑的纯文本错误体 ⇒ ⇒ **解不出码**。
  final String oldShape =
      jsonEncode({'error': 'hippocampus backend not configured'});

  group('端脑的机器码：客户端这一跳不许把它压成文案', () {
    test('新形状 ⇒ 码解得出来（4040 ＝ 端脑的「没有」）', () {
      expect(parseTelencephalonErrorCode(newShape), 4040);
    });

    test('老形状（纯文本错误体）⇒ 解不出 ⇒ **不许编一枚**', () {
      final int? code = parseTelencephalonErrorCode(oldShape);
      expect(code, isNull);
      expect(code, isNot(0));
    });

    test('非 JSON 的错误体 ⇒ 也不许编', () {
      expect(parseTelencephalonErrorCode('boom'), isNull);
      expect(parseTelencephalonErrorCode(''), isNull);
      expect(
        parseTelencephalonErrorCode(jsonEncode({'error': {'code': '4040'}})),
        isNull,
      );
    });

    test('异常对象上带着那枚码，而 message 逐字不变', () {
      final String message = 'GET /x → 404: $newShape';
      final err = TelencephalonException(
        message,
        status: 404,
        body: newShape,
      );
      expect(err.code, 4040);
      expect(err.status, 404);
      expect(err.message, message);
    });

    test('老端脑的回错 ⇒ 异常对象上的码是**空的**（不是 0）', () {
      final err = TelencephalonException(
        'GET /x → 503: $oldShape',
        status: 503,
        body: oldShape,
      );
      expect(err.code, isNull);
      expect(err.code, isNot(0));
      expect(err.status, 503);
    });

    test('**端到端**：读面失败 ⇒ 调用方拿到端脑那枚码', () async {
      final mock = http_testing.MockClient((request) async {
        return http.Response(newShape, 404);
      });
      final client = TelencephalonClient(
        baseUrl: 'http://127.0.0.1:60080',
        client: mock,
      );
      addTearDown(client.dispose);
      Object? caught;
      try {
        await client.health();
      } catch (e) {
        caught = e;
      }
      expect(caught, isA<TelencephalonException>());
      final err = caught as TelencephalonException;
      expect(err.code, 4040);
      expect(err.status, 404);
    });
  });
}
