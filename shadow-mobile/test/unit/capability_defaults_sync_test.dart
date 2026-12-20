import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/providers/brain_model_source_provider.dart';

/// **分档默认的 durable 副本跟着脑面走**（2026-12-20 真机读数驱动）——
///
/// ## 病根（真机逐字）
///
/// 客户端本地 durable 副本（移动端键 `brain_model_routing` 里的
/// `capability_defaults`；桌面端键 `brain_capability_defaults`）实测末版含
/// `"embedding": "wemm-embedding-2b"`，而脑面早已是 `all-minilm-l6-v2`
/// ⇒ ⇒ **残留默认**（副本推回脑面 ⇒ 脑面被改成旧值）。
///
/// ## 治法（与桌面端同一把尺）
///
/// - **脑面非空 ⇒ 副本跟着脑面走**（脑面是唯一真源；脑面那份是**整份替换**
///   ⇒ ⇒ 脑面没有的格就是**残留**，不是用户设置）；
/// - **脑面全空 ⇒ 副本不动**（大脑刚重启、那张表是空的 ⇒ 副本才是回灌源）。
///
/// 桌面端对照：
/// `shadow-desktop/src/components/business/CapabilityDefaultsCard.tsx:151-162`
///（**脑面全空才把副本灌回去**）。
void main() {
  group('② 副本跟着脑面走（残留默认的根除点）', () {
    test('脑面非空 ⇒ 副本换成脑面那份（残留格被清掉）', () {
      final baseline = capabilityDefaultsBaseline(
        local: const {
          'embedding': 'wemm-embedding-2b',
          'llm': 'mimo-v2.6-flash',
        },
        remote: const {'embedding': 'all-minilm-l6-v2'},
      );
      expect(baseline, {'embedding': 'all-minilm-l6-v2'});
      expect(
        baseline.containsKey('llm'),
        isFalse,
        reason: '脑面没有 ⇒ 那一格是残留 ⇒ 不许留在副本里',
      );
    });

    test('脑面全空 ⇒ 副本不动（回灌源）', () {
      const local = {'embedding': 'wemm-embedding-2b'};
      final baseline = capabilityDefaultsBaseline(
        local: local,
        remote: const {},
      );
      expect(baseline, local);
    });

    test('写路径的负载不夹带残留格（脑面非空 ⇒ 不把副本的残留推进脑面）', () {
      final remote = const {'embedding': 'all-minilm-l6-v2'};
      final next = mergeCapabilityDefaultsForPush(
        local: capabilityDefaultsBaseline(
          local: const {
            'embedding': 'wemm-embedding-2b',
            'llm': 'mimo-v2.6-flash',
          },
          remote: remote,
        ),
        remote: remote,
        capability: 'tts',
        model: 'vits-zh-aishell3',
      );
      expect(next['embedding'], 'all-minilm-l6-v2');
      expect(next.containsKey('llm'), isFalse, reason: '残留格不许推进脑面');
      expect(next['tts'], 'vits-zh-aishell3');
    });

    test('脑面全空 ⇒ 写路径仍以副本为基线（回灌不丢配置）', () {
      const local = {'embedding': 'wemm-embedding-2b'};
      final next = mergeCapabilityDefaultsForPush(
        local: capabilityDefaultsBaseline(local: local, remote: const {}),
        remote: const {},
        capability: 'tts',
        model: 'vits-zh-aishell3',
      );
      expect(next['embedding'], 'wemm-embedding-2b');
      expect(next['tts'], 'vits-zh-aishell3');
    });
  });

  group('叶区那张表仍是并集（不许整表换成脑面那份）', () {
    test('脑面非空 ⇒ 本机叶区格子不许被挤掉（另一端设的也要留着）', () {
      final next = mergeLobeDefaultsForPush(
        local: const {
          'temporal': {'asr': 'whisper-model'},
        },
        remote: const {
          'prefrontal': {'tts': 'voxcpm2'},
        },
        lobe: 'temporal',
        capability: 'asr',
        model: 'whisper-model',
      );
      expect(next['temporal'], {'asr': 'whisper-model'});
      expect(
        next['prefrontal'],
        {'tts': 'voxcpm2'},
        reason: '桌面矩阵卡设的格子不许被本机一次重放抹掉',
      );
    });

    test('脑面全空 ⇒ 本机叶区格子照旧发出去', () {
      final next = mergeLobeDefaultsForPush(
        local: const {
          'temporal': {'asr': 'whisper-model'},
        },
        remote: const {},
        lobe: 'temporal',
        capability: 'asr',
        model: 'whisper-model',
      );
      expect(next['temporal'], {'asr': 'whisper-model'});
    });
  });
}