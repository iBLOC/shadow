import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/providers/brain_model_source_provider.dart';
import 'package:shadow_mobile/services/encephalon/encephalon_client.dart';
import 'package:shadow_mobile/services/models/neuron_model_id.dart';

/// **引擎段归一 ＋ 本地候选 id 的口径**（2026-12-20 真机读数驱动）——
///
/// ## 依据（同一把尺，不另造）
///
/// - 引擎段归一：桌面端 `shadow-desktop/src/lib/neuronModelId.ts:26` 的
///   `pullIdFor`（**只剥引擎前缀、保留命名空间**）＋ 桌面端判据
///   `shadow-desktop/src/components/business/__tests__/localEnginePullId.test.ts`
///   （`llm/Qwen/Qwen3-0.6B` → `Qwen/Qwen3-0.6B`；`Qwen/Qwen3-0.6B` 原样）；
/// - 服务端口径：neuron `src/server/dispatch.rs:473` 的 `llm_bare_id`
///   （只剥 `llm/` 前缀）与 `src/embedding/registry.rs:172` 的
///   `embedding_bare_id`（只剥 `embedding/` 前缀）—— **只剥族前缀**；
/// - 本地候选 id：桌面端 `shadow-desktop/src/lib/encephalonClient.ts:1259`
///   的 `neuronModelId`（裸名）⇒ ⇒ 移动端 `localOnDiskIdsByCapability`
///   与它**逐字同源**。
///
/// ⚠ **两条 id 是两套面**（与桌面端 `pullIdFor` vs `neuronModelId` 一一对应）：
/// - **pull 提交面** ⇒ `pullId`（命名空间必须留着 ⇒ 否则 neuron 落盘 id
///   ≠ 目录面那一行 ⇒ 「下成功却多出一行、原行永远显示未下载」）；
/// - **注册表点名面** ⇒ `modelId`（裸名，与桌面端同源）。
void main() {
  group('① 引擎段归一（pull 提交面：只剥引擎段、保留命名空间）', () {
    test('第一段命中引擎段词表 ⇒ 剥掉它，命名空间留着', () {
      expect(
        neuronModelIdWithoutEngineSegment('llm/Qwen/Qwen3-0.6B'),
        'Qwen/Qwen3-0.6B',
      );
      expect(
        neuronModelIdWithoutEngineSegment('embedding/all-minilm-l6-v2'),
        'all-minilm-l6-v2',
      );
      expect(
        neuronModelIdWithoutEngineSegment('asr/sensevoice-small'),
        'sensevoice-small',
      );
      expect(
        neuronModelIdWithoutEngineSegment('vision/detr-resnet50'),
        'detr-resnet50',
      );
    });

    test('第一段不是引擎段 ⇒ 原样（不许无条件剥第一段）', () {
      expect(
        neuronModelIdWithoutEngineSegment('Qwen/Qwen3-0.6B'),
        'Qwen/Qwen3-0.6B',
      );
      expect(
        neuronModelIdWithoutEngineSegment('microsoft/Mage-VL'),
        'microsoft/Mage-VL',
      );
      expect(
        neuronModelIdWithoutEngineSegment('mimo-v2.6-flash'),
        'mimo-v2.6-flash',
      );
      expect(
        neuronModelIdWithoutEngineSegment('llm-x/foo'),
        'llm-x/foo',
      );
    });

    test('pull 端点提交的是归一后的 id（落盘 id ＝ engine/ ＋ 提交值）', () {
      final entry = NeuronCatalogEntry(
        id: 'llm/Qwen/Qwen3-0.6B',
        engine: 'llm',
        available: true,
        sizeBytes: 1,
        fileCount: 1,
      );
      expect(entry.pullId, 'Qwen/Qwen3-0.6B');
      // ⚠ 负控：**无条件剥第一段**那一版会把命名空间吃掉（落盘 id ＝
      // `llm/Qwen3-0.6B` ⇒ 目录面原行永远点不亮）。
      expect(entry.pullId, isNot('Qwen3-0.6B'));
    });
  });

  group('③ 本地候选 id（与桌面端 neuronModelId 逐字同源）', () {
    test('候选 id 取裸名（去掉第一段）', () {
      final got = localOnDiskIdsByCapability([
        _entry(
          id: 'sensevoice-small',
          engine: 'asr',
          onDisk: true,
          capabilities: ['asr'],
        ),
        _entry(
          id: 'all-minilm-l6-v2',
          engine: 'embedding',
          onDisk: true,
          capabilities: ['embedding'],
        ),
      ]);
      expect(got['asr'], ['sensevoice-small']);
      expect(got['embedding'], ['all-minilm-l6-v2']);
    });

    test('负控：没下载的不进候选', () {
      final got = localOnDiskIdsByCapability([
        _entry(
          id: 'not-downloaded',
          engine: 'asr',
          onDisk: false,
          capabilities: ['asr'],
        ),
      ]);
      expect(got['asr'] ?? const <String>[], isEmpty);
    });
  });
}

NeuronCatalogEntry _entry({
  required String id,
  required String engine,
  required bool onDisk,
  List<String> capabilities = const <String>[],
}) {
  return NeuronCatalogEntry(
    id: '$engine/$id',
    engine: engine,
    available: onDisk,
    sizeBytes: onDisk ? 12345 : null,
    fileCount: onDisk ? 3 : null,
    engineImpl: 'candle',
    capabilities: capabilities,
  );
}