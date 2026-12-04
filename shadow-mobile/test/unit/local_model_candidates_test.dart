import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/providers/brain_model_source_provider.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';

/// 「全局默认选得到已下载的本地模型」那一格（2026-12-04 用户逐字：
/// 「现在在全局默认模型设置中不能选择neuron中已经完整下载到本地的模型」）。
///
/// ## 病根与治法
///
/// asr/tts/image_gen 等档的候选合成此前只认**已注册面**＋云上条目
/// （`cloudOnlyUnionTiers`）⇒ ⇒ 「下载完还没注册」的那批永远进不了下拉。
/// neuron 的懒注册（llm/asr 本来就有；tts/embedding/rerank 同刀补齐）
/// 让「盘上有」⇒「消费时解析得到」成立 ⇒ ⇒ 本刀把「盘上有的本地 id」
/// 并进各档候选（`localOnDiskIdsByCapability` ＋ `capabilityOptionsByCapability`
/// 的 `localOnDisk` 参数）。
///
/// ⚠️ **判据两层都要有牙**：分组那一格（按 capabilities 摊开）＋ 合成那
/// 一格（并进下拉、负控「没下载的不出现」）。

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

void main() {
  group('localOnDiskIdsByCapability（分组那一格）', () {
    test('盘上的条目按 capabilities 摊开成「档 ⇒ 裸名 id」', () {
      final got = localOnDiskIdsByCapability([
        _entry(
          id: 'sensevoice-small',
          engine: 'asr',
          onDisk: true,
          capabilities: ['asr'],
        ),
        _entry(
          id: 'bge-reranker-base',
          engine: 'rerank',
          onDisk: true,
          capabilities: ['rerank', 'embedding'],
        ),
      ]);
      expect(got['asr'], ['sensevoice-small']);
      expect(got['rerank'], ['bge-reranker-base']);
      expect(got['embedding'], ['bge-reranker-base'], reason: '一票多能力 ⇒ 各档都有');
    });

    test('负控：没下载的不进；空 id 不进', () {
      final got = localOnDiskIdsByCapability([
        _entry(id: 'not-downloaded', engine: 'asr', onDisk: false, capabilities: ['asr']),
        _entry(id: '  ', engine: 'tts', onDisk: true, capabilities: ['tts']),
      ]);
      expect(got.containsKey('asr') && (got['asr']!.contains('not-downloaded')), isFalse,
          reason: '没下载 ⇒ 不许进候选');
      expect(got['tts'] ?? const <String>[], isEmpty, reason: '空 id ⇒ 不许进');
    });
  });

  group('capabilityOptionsByCapability 的 localOnDisk 并入（合成那一格）', () {
    test('asr 档（cloudOnlyUnionTier）现在也并「盘上本地 id」', () {
      final got = capabilityOptionsByCapability(
        const <String, List<CapabilityModelCandidate>>{
          'asr': [
            CapabilityModelCandidate(id: 'cloud-asr', label: '云 ASR', cloud: true),
          ],
        },
        const ['asr'],
        const <String, List<String>>{'asr': <String>[]},
        localOnDisk: const <String, List<String>>{
          'asr': ['sensevoice-small'],
        },
      );
      final ids = got['asr']!.map((o) => o.id).toList();
      expect(ids, containsAll(['cloud-asr', 'sensevoice-small']),
          reason: '云上照旧 ＋ 本地盘上进候选');
    });

    test('embedding/rerank 档（registeredFace 键）同样并', () {
      final got = capabilityOptionsByCapability(
        const <String, List<CapabilityModelCandidate>>{},
        const [],
        const <String, List<String>>{
          'embedding': <String>[],
          'rerank': <String>[],
        },
        localOnDisk: const <String, List<String>>{
          'embedding': ['all-minilm-l6-v2'],
          'rerank': ['bge-reranker-base'],
        },
      );
      expect(got['embedding']!.map((o) => o.id), contains('all-minilm-l6-v2'));
      expect(got['rerank']!.map((o) => o.id), contains('bge-reranker-base'));
    });

    test('负控：localOnDisk 为空 ⇒ 不出现（不许编造候选）', () {
      final got = capabilityOptionsByCapability(
        const <String, List<CapabilityModelCandidate>>{},
        const ['asr'],
        const <String, List<String>>{'asr': <String>[]},
      );
      expect(got['asr'] ?? const <CapabilityCandidateOption>[], isEmpty,
          reason: '盘上没有 ⇒ 不许凭空给一枚本地候选');
    });
  });
}
