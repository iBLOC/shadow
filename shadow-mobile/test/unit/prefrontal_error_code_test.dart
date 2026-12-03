import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/prefrontal_client.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';
import 'package:shadow_mobile/utils/failure_kind.dart';

/// **两个码空间各管一面** —— 端脑那枚**数字码**在 `PrefrontalApiException`
/// 上取得到（2026-12-03）。
///
/// ⚠️ 以前那枚异常**只有**一个字符串 `code`（海马体面）⇒ ⇒ 端脑自己回的
///    错（`{"error":{"code":4040,…}}`）⇒ ⇒ **码取不到** ⇒ ⇒ 界面
///    **分不出因**（404 与 503 在它眼里是同一件事）。
///
/// ⚠️ **不许互相冒充** —— 两个字段各管一面 ⇒ ⇒ 一个面的码不许塞进另一个面。
void main() {
  test('海马体面 ⇒ ⇒ 字符串族码在位、端脑数字码缺席', () {
    final e = PrefrontalApiException(
      'API Error: 503 - body',
      status: 503,
      body: '{"code":"config_error","message":"backend not configured"}',
    );
    expect(e.code, 'config_error');
    expect(e.numericCode, isNull);
    expect(prefrontalFailureKindOf(e), FailureKind.notConfigured);
  });

  test('端脑面 ⇒ ⇒ 数字码在位、字符串族码缺席', () {
    final e = PrefrontalApiException(
      'API Error: 404 - body',
      status: 404,
      body: '{"error":{"code":4040,"message":"not found"}}',
    );
    expect(e.numericCode, 4040);
    expect(e.code, isNull);
    expect(prefrontalFailureKindOf(e), FailureKind.notFound);
  });

  test('两枚码都解不出 ⇒ ⇒ 两格都空（不许编一枚）', () {
    final e = PrefrontalApiException(
      'API Error: 500 - body',
      status: 500,
      body: 'not json at all',
    );
    expect(e.code, isNull);
    expect(e.numericCode, isNull);
    expect(prefrontalFailureKindOf(e), isNull);
  });

  test('端脑那枚异常 ⇒ ⇒ 直接归族（数字码那一族）', () {
    final e = TelencephalonException(
      'telencephalon failed',
      status: 409,
      body: '{"error":{"code":4090,"message":"conflict"}}',
    );
    expect(prefrontalFailureKindOf(e), FailureKind.conflict);
  });
}