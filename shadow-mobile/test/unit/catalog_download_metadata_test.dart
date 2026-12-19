import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/models/known_models.dart';

/// 目录下载的默认参数（2026-12-19「两端模型页改走 neuron 类型面」那一刀
/// **改了契约**）。
///
/// ## 迁移前后
///
/// · **迁移前**：类型（capabilities）来自**客户端自己那张家族表**
///   （命中 ⇒ 客户端那份能力词；未命中 ⇒ 目录条目的能力词 ⇒ 再兜底一个
///   llm）⇒ ⇒ 客户端自造的第二份类型词表。
/// · **迁移后**：类型**只**来自 **neuron 的类型面**（由调用方查好递进来
///   的 [neuronTypes]）⇒ ⇒ 本文件**只**管**参数**（上下文窗口／最大输出／
///   输入模态／推理档位与映射）。
void main() {
  group('catalogDownloadMetadata（目录下载默认参数）', () {
    test('注册表命中 ⇒ 出厂默认全套（不问用户要一个参数）', () {
      final m = catalogDownloadMetadata(modelId: 'o3', neuronTypes: ['llm']);

      expect(m.modelId, 'o3');
      expect(m.contextWindow, 200000);
      expect(m.maxOutputTokens, 100000);
      expect(m.inputTypes, ['text', 'image']);
      // ⚠️ **类型＝类型面给的那一个**（客户端**不许**自己那份家族表
      // 说什么就是什么）⇒ ⇒ 这里只认递进来的。
      expect(m.capabilities, ['llm']);
      expect(m.reasoningLevels, 3);
      // 推理映射 = openai 标准 ＋ 档位名 ＋ 逐档参数，全套齐。
      expect(m.reasoningParamMapping?['standard'], 'openai');
      expect(m.reasoningParamMapping?['levels'], ['low', 'medium', 'high']);
      expect(
        (m.reasoningParamMapping?['params'] as Map<String, dynamic>),
        hasLength(3),
      );
      expect(m.source, 'catalog_download');
    });

    test('ollama tag 形状也命中（qwen3:32b 的 tag 不影响家族参数）', () {
      // 注册表里没有精确 id 也可能靠家族关键词命中 —— 这里用一个
      // 未登记的 tag 组合证明剥 tag 的路径活着。
      final m = catalogDownloadMetadata(modelId: 'o3:Q4_K_M');
      expect(m.contextWindow, 200000);
      expect(m.source, 'catalog_download');
    });

    test('注册表未命中 ⇒ 参数留空，类型仍由类型面说了算', () {
      final m = catalogDownloadMetadata(
        modelId: 'totally-unknown-model',
        neuronTypes: ['vision'],
      );

      expect(m.modelId, 'totally-unknown-model');
      expect(m.contextWindow, isNull);
      expect(m.maxOutputTokens, isNull);
      expect(m.inputTypes, ['text']);
      expect(m.capabilities, ['vision']);
      expect(m.reasoningLevels, 0);
      expect(m.reasoningParamMapping, isNull);
      expect(m.source, 'catalog_download');
    });

    test('类型面没给 ⇒ **空**（不回落一个 llm）—— 「不知道」≠「它是 llm」', () {
      final m = catalogDownloadMetadata(modelId: 'totally-unknown-model');
      // ⚠️ **负控** —— 旧行为会回落一个客户端编的 llm ⇒ ⇒ 现在不许。
      expect(m.capabilities, isEmpty);
      expect(m.source, 'catalog_download');
    });

    test('注册表命中但类型面没给 ⇒ 类型照样空（参数与类型各走各的来源）', () {
      final m = catalogDownloadMetadata(modelId: 'o3');
      expect(m.contextWindow, 200000);
      expect(m.capabilities, isEmpty);
    });
  });
}
