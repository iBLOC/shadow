import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart' as http_testing;
import 'package:shadow_mobile/services/hippocampus/hippocampus_error_code.dart';
import 'package:shadow_mobile/utils/failure_kind.dart';
import 'package:shadow_mobile/services/prefrontal_client.dart';

/// **海马体那一族的机器码活到移动端** —— 判据。
///
/// ⚠️ 2026-12-02：移动端的记忆中心走的是 `prefrontal_client` 打
///    `/hippocampus/api/*`（**海马体面**）⇒ ⇒ 它的失败体是**顶层**
///    `{"code":"not_found",…}`（**字符串族码**）⇒ ⇒ 与端脑面的**数字码**
///    是**两个码空间** ⇒ ⇒ 客户端**按族分支**，不读文案。
///
/// ⚠️ **码不许被编出来** ⇒ ⇒ 解不出就是解不出（`null`）⇒ ⇒
///    「没有机器码」与「机器码是空串」是**两件事**。
void main() {
  /// 海马体自己的失败体（**真形状**：顶层 `code` 是**字符串**）。
  final String newShape = jsonEncode({
    'code': 'not_found',
    'message': 'Memory not found',
  });

  /// 老形状的纯文本错误体 ⇒ ⇒ **解不出码**。
  final String oldShape = jsonEncode({
    'error': 'hippocampus backend not configured',
  });

  group('海马体的机器码：移动端这一跳不许把它压成文案', () {
    test('新形状 ⇒ 码解得出来（not_found ＝ 海马体的「没有」）', () {
      expect(parseHippocampusErrorCode(newShape), 'not_found');
    });

    test('老形状（纯文本错误体）⇒ 解不出 ⇒ **不许编一枚**', () {
      final String? code = parseHippocampusErrorCode(oldShape);
      expect(code, isNull);
      expect(code, isNot(''));
    });

    test('非 JSON 的错误体 ⇒ 也不许编', () {
      expect(parseHippocampusErrorCode('boom'), isNull);
      expect(parseHippocampusErrorCode(''), isNull);
      expect(
        parseHippocampusErrorCode(jsonEncode({'code': 4040})),
        isNull,
        reason: '数字码是端脑面的东西 ⇒ 海马体面不认它',
      );
    });

    test('族归类：六族各有各的 ⇒ 「没有」「没配」「不成立」不是一件事', () {
      expect(
        hippocampusFailureKind('config_error'),
        FailureKind.notConfigured,
      );
      expect(
        hippocampusFailureKind('not_found'),
        FailureKind.notFound,
      );
      expect(
        hippocampusFailureKind('blob_not_found'),
        FailureKind.notFound,
      );
      expect(
        hippocampusFailureKind('invalid_input'),
        FailureKind.invalidInput,
      );
      expect(
        hippocampusFailureKind('already_exists'),
        FailureKind.conflict,
      );
      expect(
        hippocampusFailureKind('storage_error'),
        FailureKind.serverError,
      );
    });

    test('**没有码** ⇒ ⇒ **没有族**（守卫下沉到这一层，2026-12-02）', () {
      // ⚠️ 以前「没有码」落进 `unknown` ⇒ ⇒ **老句子被顶掉** ⇒ ⇒
      // 「没有机器码」与「不认识那一族」被混成了一件事 ⇒ ⇒ **不编**这条被破了。
      expect(hippocampusFailureKind(null), isNull);
      expect(hippocampusFailureKind(''), isNull);
    });

    test('有码但**不认识** ⇒ ⇒ unknown（「读不到」，不撒谎）', () {
      expect(
        hippocampusFailureKind('brand_new_code_from_the_future'),
        FailureKind.unknown,
      );
    });

    test('异常对象上带着那枚码，而 message 逐字不变', () {
      final String message = 'API Error: 503 - $newShape';
      final err = PrefrontalApiException(
        message,
        status: 503,
        body: newShape,
      );
      expect(err.code, 'not_found');
      expect(err.status, 503);
      expect(err.message, message);
    });

    test('老形状的回错 ⇒ 异常对象上的码是**空的**（不是空串）', () {
      final err = PrefrontalApiException(
        'API Error: 503 - $oldShape',
        status: 503,
        body: oldShape,
      );
      expect(err.code, isNull);
      expect(err.code, isNot(''));
      expect(err.status, 503);
    });

    test('**端到端**：记忆面读失败 ⇒ 调用方拿到海马体那枚族码', () async {
      final mock = http_testing.MockClient((request) async {
        return http.Response(
          jsonEncode({'code': 'config_error', 'message': 'no backend'}),
          503,
        );
      });
      final client = PrefrontalClient(
        baseUrl: 'http://127.0.0.1:60080',
        client: mock,
      );
      Object? caught;
      try {
        await client.listMemories();
      } catch (e) {
        caught = e;
      }
      expect(caught, isA<PrefrontalApiException>());
      final err = caught as PrefrontalApiException;
      expect(err.code, 'config_error');
      expect(err.status, 503);
      expect(
        hippocampusFailureKind(err.code),
        FailureKind.notConfigured,
      );
    });
  });
}
