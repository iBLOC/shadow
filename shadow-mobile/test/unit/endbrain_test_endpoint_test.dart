import 'package:flutter_test/flutter_test.dart';

import '../../integration_test/encephalon_test_endpoint.dart';

/// **真机联调那一族的闸** —— 「没配 ⇒ 明确跳过／配了却探不通 ⇒ 红」
/// **不许变回「连不上就静默 return」**。
///
/// ⚠️ **为什么这条判据存在**（2026-12-10，桌面端随机端口那一刀）：
///   那一族原先是「探不通 ⇒ print 一句 ⇒ **return**」⇒ ⇒ 测试**算绿**
///   ⇒ ⇒ 「连不上却算绿」＝ **失败长得像成功** ⇒ ⇒ 而桌面端那张面改成
///   **随机端口**之后，那句「探不通」会**常态**发生（桥没桥到实际口）
///   ⇒ ⇒ 整族会**静默地什么都不测**。
///
/// ⚠️ **判据钉的是三档语义**：
///   · 没配 ⇒ **skipped**（且这一格**不跑**）
///   · 配了却探不通 ⇒ **failed**（**抛** ⇒ 红）
///   · 配了且探得通 ⇒ **ready**（放行）
/// ⇒ ⇒ 三档都**不许**变成「安静地通过」。
void main() {
  group('纯判据 · 三档', () {
    test('没配 ⇒ skipped（与探得通不通无关）', () {
      expect(
        decideEndbrain(configured: false, reachable: false),
        EndbrainGate.skipped,
      );
      expect(
        decideEndbrain(configured: false, reachable: true),
        EndbrainGate.skipped,
      );
    });

    test('配了却探不通 ⇒ failed', () {
      expect(
        decideEndbrain(configured: true, reachable: false),
        EndbrainGate.failed,
      );
    });

    test('配了且探得通 ⇒ ready', () {
      expect(
        decideEndbrain(configured: true, reachable: true),
        EndbrainGate.ready,
      );
    });
  });

  group('闸 · 执行体', () {
    test('没配 ⇒ **通知跳过**（带理由）且这一格**不跑**', () {
      String? seen;
      final cont = gateEndbrain(
        configured: false,
        reachable: false,
        url: 'http://127.0.0.1:1',
        onSkip: (reason) => seen = reason,
      );
      expect(cont, isFalse, reason: '跳过的那一格不许继续跑');
      expect(seen, isNotNull);
      expect(seen, contains('ENDBRAIN_URL'));
    });

    test('配了却探不通 ⇒ **抛**（红）⇒ ⇒ 不许静默跳过', () {
      expect(
        () => gateEndbrain(
          configured: true,
          reachable: false,
          url: 'http://127.0.0.1:1',
        ),
        throwsA(
          predicate<Object>(
            (e) => e.toString().contains('探不通'),
            '红的理由里必须说清「探不通」',
          ),
        ),
      );
    });

    test('配了且探得通 ⇒ **放行**（返回 true）', () {
      expect(
        gateEndbrain(configured: true, reachable: true, url: 'http://127.0.0.1:1'),
        isTrue,
      );
    });
  });

  group('地址与说法', () {
    test('configured 恒等于「地址非空」⇒ ⇒ 判据不依赖跑它时的环境', () {
      expect(endbrainEndpointConfigured, endbrainTestUrl.isNotEmpty);
    });

    test('没配的说法必须**指向 ENDBRAIN_URL** ⇒ ⇒ 不许含糊', () {
      expect(endbrainNotConfiguredReason, contains('ENDBRAIN_URL'));
      expect(endbrainNotConfiguredReason, contains('没配'));
    });

    test('「配了却探不通」的说法必须说清**不许静默跳过** ＋ 随机端口这件事', () {
      final reason = endbrainUnreachableReason('http://127.0.0.1:1');
      expect(reason, contains('不许静默跳过'));
      expect(reason, contains('随机端口'));
      expect(reason, contains('http://127.0.0.1:1'));
    });

    test('没配 ⇒ 探活**立刻**返回 false（不许去连一个空地址）', () async {
      if (endbrainEndpointConfigured) {
        markTestSkipped('这次编译带了 ENDBRAIN_URL ⇒ 「没配」那一格没量');
        return;
      }
      expect(await endbrainReachable(), isFalse);
    });

    test('包装层：没配 ⇒ 返回 false（这一格不跑）⇒ ⇒ 不联网', () async {
      if (endbrainEndpointConfigured) {
        markTestSkipped('这次编译带了 ENDBRAIN_URL ⇒ 「没配」那一格没量');
        return;
      }
      // ⚠️ **必须走那条缝** ⇒ ⇒ 不然包装层会真的把**这一格**标成跳过
      // ⇒ ⇒ 「判据自己被跳过」＝ 这一格**没跑** ⇒ ⇒ 不许。
      String? seen;
      final cont = await requireEndbrainReachable(
        'http://127.0.0.1:1',
        onSkip: (reason) => seen = reason,
      );
      expect(cont, isFalse);
      expect(seen, contains('ENDBRAIN_URL'));
    });
  });
}
