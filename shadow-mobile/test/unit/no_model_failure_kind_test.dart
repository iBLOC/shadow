import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/utils/failure_kind.dart';

/// ⚠️⚠️ **「没有模型可跑」那一族认的是字面**（2026-12-03）——
///
/// neuron 那一格回 404 ＋ `{"error":{"type":"no_engine_for_model",…}}`
/// 且 `"code": null` ⇒ 数字码取不到 ⇒ 走不了「码 ⇒ 族」表 ⇒ 只能认字面。
/// 两条落进错误文本的路（形状都必须认）：
/// ① **RUN_ERROR** 裹的服务端原话（真机读数：只发图不打字那一轮）；
/// ② **非 2xx 状态行**裹的原始 JSON 体（`ag-ui 404: {…}`）。
void main() {
  group('failureMeansNoModel', () {
    test('① RUN_ERROR 裹的服务端原话 ⇒ 认', () {
      const raw = 'Error: AguiProtocolException: neuron returned 404 Not '
          'Found: {"error":{"type":"no_engine_for_model","message":"no '
          "engine registered for model 'llm/Qwen'\"}}";
      expect(failureMeansNoModel(raw), isTrue);
    });

    test('② ag-ui 非 2xx 状态行裹原始体 ⇒ 认', () {
      const raw = 'ag-ui 404: '
          '{"error":{"type":"no_engine_for_model","message":"no engine '
          'registered for model \'llm/Qwen\'","param":null,"code":null}}';
      expect(failureMeansNoModel(raw), isTrue);
    });

    test('③ 只有原话、没有 type 字段的那条路（中途 RUN_ERROR 直引）⇒ 认', () {
      expect(
        failureMeansNoModel(
          "RUN_ERROR: no engine registered for model 'llm/Qwen'",
        ),
        isTrue,
      );
    });

    test('⚠️ 普通失败不许误报（4040 族的 HTTP 文本）⇒ 不认', () {
      expect(failureMeansNoModel('HTTP 404: Not Found'), isFalse);
      expect(failureMeansNoModel('TelencephalonException(4040): nope'), isFalse);
    });

    test('⚠️ 大脑没就绪那句不许误报 ⇒ 不认', () {
      expect(
        failureMeansNoModel('BrainNotReadyException: brain not ready'),
        isFalse,
      );
    });

    test('⚠️ 空串 ⇒ 不认', () {
      expect(failureMeansNoModel(''), isFalse);
    });
  });
}
