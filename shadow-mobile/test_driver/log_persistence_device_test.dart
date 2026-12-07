// `flutter drive` 的**主机侧**驱动脚本 —— 「日志落盘」那一族。
//
// ## 为什么**不用**官方的 `integrationDriver()`
//
// 官方那个按 `response.allTestsPassed` 判成败 ⇒ ⇒ 而那个值来自
// `integration_test` 的 `failureMethodsDetails` ⇒ ⇒ **它只收 `testWidgets`
// 的失败** ⇒ ⇒ 我们这些**普通 `test()`** 的失败它**看不见**
// ⇒ ⇒ **实测过**：真机上明明有一条用例红了，官方驱动仍然打印
// 「All tests passed.」并 `exit(0)` ⇒ ⇒ **退出码在撒谎**。
//
// ⇒ ⇒ 这里改成：**退出码只看 app 侧自己报的结论**
// （`reportData['shadow_verdict']`）⇒ ⇒ 没有结论 ⇒ ⇒ 一律判失败
// （fail-closed）⇒ ⇒ 「失败长得像成功」这条路被堵死。
//
// ## 为什么用 `flutter drive` 而不是 `flutter test -d`
//
// ⚠️ `flutter test -d` 跑完会**把 App 卸掉** ⇒ ⇒ app 私有目录跟着没了
// ⇒ ⇒ 「上一场留下的盘上痕迹」跨不到下一段 ⇒ ⇒ 那一族根本没法验。
// ⇒ ⇒ `flutter drive --keep-app-running` 装完**留着** ⇒ ⇒ 痕迹能跨段。
// ignore_for_file: avoid_print

import 'dart:io';

import 'package:flutter_driver/flutter_driver.dart';
import 'package:integration_test/common.dart';

Future<void> main() async {
  final FlutterDriver driver = await FlutterDriver.connect();
  final String jsonResult = await driver.requestData(
    null,
    timeout: const Duration(minutes: 20),
  );
  await driver.close();

  final Response response = Response.fromJson(jsonResult);
  final Map<String, dynamic>? data = response.data;
  final Object? verdict = data?['shadow_verdict'];
  final List<dynamic>? failed = data?['shadow_failures'] as List<dynamic>?;

  // ⚠️ **退出码只看 app 侧自己报的结论** —— `response.allTestsPassed`
  // 对普通 `test()` 的失败是**瞎的** ⇒ ⇒ 只信它 ⇒ ⇒ 否则会出现
  // 「用例红了、驱动说全过、退出码 0」。
  final bool ok =
      verdict == 'PASS' && (failed == null || failed.isEmpty);
  if (ok) {
    print('All tests passed.');
    exit(0);
  }

  final List<dynamic> failedList = failed ?? const <dynamic>[];
  print('Failure Details:');
  print('verdict=$verdict');
  print('failures=$failedList');
  try {
    print(response.formattedFailureDetails);
  } catch (_) {
    // 框架那边没有细节也无所谓 —— 我们自己有清单。
  }
  exit(1);
}
