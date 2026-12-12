// 「当前默认值」那一格 —— **第三种原因**：「这一族引擎没编进这一版产物」。
//
// ⚠️⚠️ **这一刀钉的是「不许混成一句」**（2026-12-09「当前默认值」那一刀）——
// 「用不了」本来有三种原因：
//   ① 端脑**不服务**这一档（背后没有调用入口）；
//   ② 那个模型 id **还没注册**（注册一下就好）；
//   ③ **这一族引擎压根没编进这一版产物**（**永远注册不上**）。
// ⇒ ⇒ ③ 混进 ② ⇒ ⇒ 用户以为「注册一下引擎就好了」⇒ ⇒ 那是假的
// ⇒ ⇒ ⇒ 所以 ③ **单独一族**、单独一句话、单独带**大脑的原话**。
//
// ⚠️ **与桌面端 `capabilityDefaults.ts` 的同名函数逐字同源** ⇒ ⇒ 两端对着
// 同一份目录面数据跑（不许两端各判各的）。
//
// ⚠️ **真源是 neuron's `/v1/models`**（`supported: false` ＋
// `unsupported_reason`）⇒ ⇒ 客户端只搬运 ⇒ ⇒ 不自己造一张表。
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/providers/brain_model_source_provider.dart';

void main() {
  // ⚠️ **键是裸名 id**（目录面那条 id 带能力前缀 ⇒ ⇒ 比的是去掉第一段那一份）
  const unsupportedById = <String, String>{
    'tencent/WeVisOne-VL-2B':
        "This build does not include the 'mistralrs' engine for the llm tier (engines built into this build: candle). The model cannot be served on this device -- pick another model, or use a cloud provider.",
    'sherpa/silero-vad': "This build does not include the 'sherpa' engine for the vad tier.",
  };

  test('❶ 默认值指向那一族 ⇒ 报出来，且带**大脑的原话**（逐字）', () {
    final flagged = engineNotBuiltCapabilityDefaults(
      <String, String>{'llm': 'tencent/WeVisOne-VL-2B'},
      unsupportedById,
    );
    expect(flagged.length, 1);
    expect(flagged.first.capability, 'llm');
    expect(flagged.first.modelId, 'tencent/WeVisOne-VL-2B');
    // ⚠️ **理由逐字是大脑说的**（不许客户端自己编一句）。
    expect(flagged.first.reason, contains("the 'mistralrs' engine"));
  });

  test('❷ 指向跑得动的那一枚 ⇒ 不报（不许一刀切全灭）', () {
    expect(
      engineNotBuiltCapabilityDefaults(
        <String, String>{'llm': 'qwen3-0.6b'},
        unsupportedById,
      ),
      isEmpty,
    );
  });

  test('❸ 目录面没给这一列（判不了）⇒ 不报（判不了 ≠ 判成不行）', () {
    expect(
      engineNotBuiltCapabilityDefaults(
        <String, String>{'llm': 'tencent/WeVisOne-VL-2B'},
        <String, String>{},
      ),
      isEmpty,
    );
  });

  test('❹ 键是裸名 ⇒ 目录面那条 id（带能力前缀）去掉第一段就是它', () {
    expect(
      engineNotBuiltCapabilityDefaults(
        <String, String>{'llm': 'tencent/WeVisOne-VL-2B'},
        unsupportedById,
      ).length,
      1,
    );
  });

  test('❺ 带前缀的形状也认 ⇒ 但不许拿别的模型顶', () {
    expect(
      engineNotBuiltCapabilityDefaults(
        <String, String>{'llm': 'llm/tencent/WeVisOne-VL-2B'},
        unsupportedById,
      ).length,
      1,
    );
    // ⚠️ **负控**：另一枚模型（不是这一族）⇒ ⇒ 不许被顶替。
    expect(
      engineNotBuiltCapabilityDefaults(
        <String, String>{'llm': 'other/WeVisOne-VL-2B'},
        unsupportedById,
      ),
      isEmpty,
    );
  });

  test('❻ 空 id 不算（不许把空槽报成「用不了」）', () {
    expect(
      engineNotBuiltCapabilityDefaults(
        <String, String>{'llm': '   '},
        unsupportedById,
      ),
      isEmpty,
    );
  });
}
