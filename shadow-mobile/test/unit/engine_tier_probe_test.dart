// **引擎自报生效档** —— 「模型已就绪／可以服务」这一格的判据。
//
// ## 为什么要有这个文件
//
// ⚠️ `/health` 返回 healthy 时**权重还没加载**（2026-12-13 实测：
// 工作集 15 MB、loader 日志 0 行；模型要到第一条 `/v1/embeddings` 才装
// 进去，工作集升到 2127 MB）⇒ ⇒ 「面通」≠「模型可服务」
// ⇒ ⇒ 拿 `/health` 当就绪判据 ＝ 失败长得像成功。
//
// ⇒ ⇒ 「模型已就绪／可以服务」这一格**只**认引擎自报的生效档
// （`/v1/accel/status` 的 `engine_effective` 栏）。
//
// ⚠️ 与桌面端 `src/lib/__tests__/engineTierProbe.test.ts` **逐字同源**
// ⇒ ⇒ 两端不许各说各话。
import 'package:flutter_test/flutter_test.dart';

import 'package:shadow_mobile/services/encephalon/engine_tier_probe.dart';

/// 一份「引擎自报了 llm 那一槽」的响应（合成夹具，不是真读数）。
Map<String, dynamic> accelStatusWith([Map<String, dynamic>? llmCell]) {
  return {
    'requested': {'llm': 'auto'},
    'engine_effective': llmCell == null ? <String, dynamic>{} : {'llm': llmCell},
    'probe': {'ok': true},
  };
}

void main() {
  group('引擎自报生效档 —— 「模型已就绪／可以服务」的唯一判据', () {
    test('❶ 面答了且报了那一槽 ⇒ effective（字段逐字读出）', () {
      final tier = engineTierFromAccelStatus(
        accelStatusWith({
          'engine': 'llamacpp',
          'provider': 'local',
          'device': 'cpu',
          'device_class': 'npu',
          'note': '回落链',
        }),
      );
      expect(tier.state, EngineTierState.effective);
      expect(tier.slot, 'llm');
      expect(tier.engine, 'llamacpp');
      expect(tier.provider, 'local');
      expect(tier.device, 'cpu');
      expect(tier.deviceClass, 'npu');
      expect(tier.note, '回落链');
    });

    test('❷ 面答了但**那一槽没报** ⇒ notReported（**不是** unknown）', () {
      final tier = engineTierFromAccelStatus(accelStatusWith());
      expect(tier.state, EngineTierState.notReported);
      expect(tier.state, isNot(EngineTierState.unknown));
      expect(tier.engine, isNull);
    });

    test('❸ engine_effective 那一栏**不在** ⇒ notReported（不是 unknown）', () {
      final tier = engineTierFromAccelStatus({'requested': {}, 'probe': {}});
      expect(tier.state, EngineTierState.notReported);
      expect(tier.state, isNot(EngineTierState.unknown));
    });

    test('❹ 那一格的**形状不对** ⇒ notReported（面答了但没有可读的生效档）', () {
      // ⚠️ `engine_effective` 存在但**不是表** ⇒ ⇒ 读不出那一槽
      // ⇒ ⇒ 归「还没报」（不是「问不到」—— 面确实答了）。
      expect(
        engineTierFromAccelStatus({'engine_effective': 'nope'}).state,
        EngineTierState.notReported,
      );
      // ⚠️ 那一槽的值不是表 ⇒ ⇒ 同样读不出来。
      expect(
        engineTierFromAccelStatus({
          'engine_effective': {'llm': 'nope'},
        }).state,
        EngineTierState.notReported,
      );
    });

    test('❺ 按槽：问 asr 就读 asr 那一格（**不**读 llm 的）', () {
      const payload = {
        'engine_effective': {
          'llm': {'engine': 'llamacpp'},
          'asr': {'engine': 'whisper', 'provider': 'local'},
        },
      };
      final asr = engineTierFromAccelStatus(payload, slot: 'asr');
      expect(asr.state, EngineTierState.effective);
      expect(asr.slot, 'asr');
      expect(asr.engine, 'whisper');
      // ⚠️ **按槽** ⇒ asr 生效**不代表** llm 生效 ⇒ 两格互不代替。
      final llm = engineTierFromAccelStatus(payload, slot: 'llm');
      expect(llm.engine, 'llamacpp');
    });

    test('❻ 抓取抛 ⇒ unknown + 记下真因，**且不抛**', () async {
      final tier = await probeEngineTier(() async {
        throw Exception('404 Not Found');
      });
      expect(tier.state, EngineTierState.unknown);
      expect(tier.reason, contains('404'));
      // ⚠️ **unknown ≠ 不可用** —— 读数里不许出现「不可用/已就绪/可以服务」。
      final text = tier.describe();
      expect(text, contains('问不到'));
      expect(text, isNot(contains('不可用')));
      expect(text, isNot(contains('已就绪')));
    });

    test('❼ 面答了 ⇒ effective（这一格才叫「可以服务」）', () async {
      final tier = await probeEngineTier(
        () async => accelStatusWith({'engine': 'llamacpp', 'provider': 'local'}),
      );
      expect(tier.state, EngineTierState.effective);
      expect(tier.describe(), contains('llamacpp'));
    });

    test('❽ 三态各自有话说（不许全折成同一句）', () async {
      // ⚠️ **主体必须是「被测物」** —— 断言 `const EngineTier.unknown(...)` 那种
      //    **字面量** ⇒ ⇒ 断言结果与被测物无关（尺子自己会空转）⇒ ⇒ 判红。
      //    ⇒ ⇒ 治法＝**主体换成调用**（与 ❻ 同一条路：真去探一次面）。
      final unknown = await probeEngineTier(() async {
        throw Exception('404 Not Found');
      });
      expect(unknown.describe(), contains('问不到'));
      expect(
        engineTierFromAccelStatus(accelStatusWith()).describe(),
        contains('还没报'),
      );
    });
  });
}
