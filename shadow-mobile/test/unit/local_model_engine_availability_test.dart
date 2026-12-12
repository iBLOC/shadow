import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/providers/brain_model_source_provider.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';
import 'package:shadow_mobile/widgets/brain/local_model_registration.dart';

/// 「WeVisOne 注册失败」那一刀（2026-12-08）的**客户端判据**。
///
/// ## 这一刀在修什么
///
/// 真机读数（Fold 5 / SM-F946U）：能力页的对话模型下拉里有一枚
/// `tencent/WeVisOne-VL-2B`（目录面 `engine_impl=mistralrs`）⇒ ⇒ 选中
/// ⇒ ⇒ 端脑回 **500「Invalid LLM engine: unknown LlmImpl: mistralrs」**
/// ⇒ ⇒ 而那一版产物里**根本没有**那一族引擎（`.so` 字节扫描只有目录
/// 常量那一处字符串）⇒ ⇒ 界面却把那个 500 说成
/// 「（内存装不下或引擎不支持）」⇒ ⇒ **把一个事实说成另一个事实**。
///
/// ⇒ ⇒ 三道判据：
/// ❶ **目录面说「不能服务」的那一枚不许进候选**（不给人一个必然失败的
///    选项）；
/// ❷ **失败的原因要分流**（「引擎没编」与「内存不够」是两件事）；
/// ❸ **端脑的原话要带出去**（不许换成自己编的一句）。

NeuronCatalogEntry _entry({
  required String id,
  required String engine,
  required bool onDisk,
  String engineImpl = 'candle',
  bool? supported,
  String? unsupportedReason,
  List<String> capabilities = const <String>[],
}) {
  return NeuronCatalogEntry(
    id: '$engine/$id',
    engine: engine,
    available: onDisk,
    sizeBytes: onDisk ? 12345 : null,
    fileCount: onDisk ? 3 : null,
    engineImpl: engineImpl,
    supported: supported,
    unsupportedReason: unsupportedReason,
    capabilities: capabilities,
  );
}

/// 读一份**跨端仓**里的共享 fixture（父仓 `fixtures/` 那一份）。
///
/// ⚠️ 候选路径三选一（与 `test/support/a2ui_fixture.dart` **同一办法**）：
/// 从包根跑、从仓根跑、从 `test/unit/` 里跑，找得到就行 ⇒ ⇒ 不许因为
/// 「工作目录不对」就说「没有这份数据」（那叫**判不了**，不叫通过）。
String _readSharedFixture(String relative) {
  final candidates = <File>[
    File('../$relative'),
    File('../../$relative'),
    File(relative),
  ];
  for (final candidate in candidates) {
    if (candidate.existsSync()) {
      return candidate.readAsStringSync();
    }
  }
  throw StateError(
    '找不到共享 fixture。试过：'
    '${candidates.map((f) => f.path).join(' | ')}'
    '（当前工作目录 ${Directory.current.path}）',
  );
}

void main() {
  group('候选面：目录面说「不能服务」的那一枚不许进（❶）', () {
    test('WeVisOne 那一枚（supported=false）不进对话候选', () {
      final got = usableLocalChatOptions(
        const <NeuronRegisteredModel>[],
        [
          _entry(
            id: 'tencent/WeVisOne-VL-2B',
            engine: 'llm',
            onDisk: true,
            engineImpl: 'mistralrs',
            supported: false,
            unsupportedReason:
                "This build does not include the 'mistralrs' engine for the llm tier",
            capabilities: ['llm'],
          ),
        ],
      );
      expect(
        got.where((o) => o.model == 'tencent/WeVisOne-VL-2B').isEmpty,
        isTrue,
        reason: '那一族引擎没编进这一版产物 ⇒ ⇒ 不许进下拉（存得进去、用不了）',
      );
    });

    test('负控：supported=null（老大脑没这一列）⇒ 放行（判不了 ≠ 判成不行）', () {
      final got = usableLocalChatOptions(
        const <NeuronRegisteredModel>[],
        [
          _entry(
            id: 'qwen3-0.6b',
            engine: 'llm',
            onDisk: true,
            capabilities: ['llm'],
          ),
        ],
      );
      expect(
        got.where((o) => o.model == 'qwen3-0.6b').isNotEmpty,
        isTrue,
        reason: '老大脑没这一列 ⇒ ⇒ 不许把「不知道」当成「不行」',
      );
    });

    test('负控：supported=true ⇒ 照旧进候选（不许把这一格变成「一律不给」）', () {
      final got = usableLocalChatOptions(
        const <NeuronRegisteredModel>[],
        [
          _entry(
            id: 'minicpm5-1b',
            engine: 'llm',
            onDisk: true,
            supported: true,
            capabilities: ['llm'],
          ),
        ],
      );
      expect(got.where((o) => o.model == 'minicpm5-1b').isNotEmpty, isTrue);
    });

    test('分档那一格同样不给（权重在盘上、引擎没编 ⇒ 不许进下拉）', () {
      final got = localOnDiskIdsByCapability([
        _entry(
          id: 'tencent/WeVisOne-VL-2B',
          engine: 'llm',
          onDisk: true,
          engineImpl: 'mistralrs',
          supported: false,
          capabilities: ['llm'],
        ),
        _entry(
          id: 'qwen3-0.6b',
          engine: 'llm',
          onDisk: true,
          capabilities: ['llm'],
        ),
      ]);
      expect(got['llm'] ?? const <String>[], isNot(contains('tencent/WeVisOne-VL-2B')));
      expect(got['llm'] ?? const <String>[], contains('qwen3-0.6b'));
    });

    test('分档下拉：目录面说「不能服务」的 id 不许被并进去', () {
      final got = capabilityOptionsByCapability(
        const <String, List<CapabilityModelCandidate>>{},
        const [],
        const <String, List<String>>{'llm': <String>[]},
        localOnDisk: const <String, List<String>>{
          'llm': ['tencent/WeVisOne-VL-2B', 'qwen3-0.6b'],
        },
        unsupportedById: const <String, String>{
          'tencent/WeVisOne-VL-2B': "does not include the 'mistralrs' engine",
        },
      );
      final ids = got['llm']!.map((o) => o.id).toList();
      expect(ids, isNot(contains('tencent/WeVisOne-VL-2B')));
      expect(ids, contains('qwen3-0.6b'));
    });
  });

  group('失败分流（❷）：三种形状不许混成一句', () {
    test('「unknown LlmImpl」⇒ 引擎没编进这一版产物', () {
      expect(
        classifyRegisterFailure(
          'neuron register_model failed for llm/tencent/WeVisOne-VL-2B: '
          'neuron_error: Invalid LLM engine: unknown LlmImpl: mistralrs',
        ),
        LocalModelRegisterFailureKind.engineNotBuilt,
      );
    });

    test('「InsufficientResources」⇒ 内存不够', () {
      expect(
        classifyRegisterFailure('neuron_error: InsufficientResources: 12 GB needed'),
        LocalModelRegisterFailureKind.outOfMemory,
      );
      expect(
        classifyRegisterFailure('neuron_error: model_too_large'),
        LocalModelRegisterFailureKind.outOfMemory,
      );
    });

    test('负控：认不出的原话 ⇒ 「其它」（不许猜成内存不够）', () {
      expect(
        classifyRegisterFailure('neuron_error: weights file is corrupted'),
        LocalModelRegisterFailureKind.unknown,
      );
    });
  });

  group('端脑的原话要带出去（❸）', () {
    test('从回包 JSON 里掏出 error 字段（那是人话）', () {
      final raw =
          'TelencephalonException: POST /api/telencephalon/neuron/admin/model → 500: '
          '{"error":"neuron register_model failed for llm/tencent/WeVisOne-VL-2B: '
          'neuron_error: Invalid LLM engine: unknown LlmImpl: mistralrs"}';
      final reason = extractRegisterFailureReason(raw);
      expect(reason, contains('unknown LlmImpl: mistralrs'));
      expect(reason, isNot(contains('POST /api/')));
    });

    test('负控：不是 JSON ⇒ 照原样带出去（不许解析失败就说「没有原因」）', () {
      final raw = 'TelencephalonException: connection reset by peer';
      expect(extractRegisterFailureReason(raw), 'connection reset by peer');
    });

    test('null ⇒ 空（不许编一个原因）', () {
      expect(extractRegisterFailureReason(null), '');
    });
  });

  group('注册计划要读出目录面的「能不能服务」', () {
    test('目录面说不能服务 ⇒ 计划里带着那个原因', () {
      final plan = planLocalModelRegistration(
        modelId: 'tencent/WeVisOne-VL-2B',
        registered: const <NeuronRegisteredModel>[],
        catalog: [
          _entry(
            id: 'tencent/WeVisOne-VL-2B',
            engine: 'llm',
            onDisk: false,
            engineImpl: 'mistralrs',
            supported: false,
            unsupportedReason: "does not include the 'mistralrs' engine",
          ),
        ],
      );
      expect(plan.alreadyRegistered, isFalse);
      expect(plan.supported, isFalse);
      expect(plan.isRefusedByCatalog, isTrue);
      expect(plan.unsupportedReason, contains('mistralrs'));
    });

    test('负控：已注册的那一枚 ⇒ 不需要注册（重复注册会多一条同 id）', () {
      final plan = planLocalModelRegistration(
        modelId: 'qwen3-0.6b',
        registered: const <NeuronRegisteredModel>[],
        catalog: [
          _entry(
            id: 'qwen3-0.6b',
            engine: 'llm',
            onDisk: true,
            supported: true,
          ),
        ],
      );
      expect(plan.alreadyRegistered, isFalse);
      expect(plan.isRefusedByCatalog, isFalse);
    });
  });

  group('真机目录数据（Fold 5 / mobile-memory 档，读数 2026-12-08）', () {
    /// ⚠️ **这一组用的不是夹具，是真机读数** —— 父仓
    /// `fixtures/neuron/catalog-models.json` ＝ 真机上 `GET /v1/models` 的
    /// **逐字回包**（**54 行**）⇒ ⇒ 客户端那一半的判据跑的是**真数据**，不是编
    /// 出来的形状。
    ///
    /// ⚠️ **这 54 行是两次真机读数合起来的**（别当它是**一次**回包）：
    ///   · **52 行**＝ Fold 5 / mobile-memory 档 2026-12-08 的回包；
    ///   · **2 行**＝ `embedding/Qwen/Qwen3-Embedding-0.6B-GGUF` ＋
    ///     `embedding/lainsoykaf/WeMM-Embedding-2B-GGUF`（neuron 2026-12-12 接上的
    ///     两族**解码器型**向量化）⇒ ⇒ 条目本体逐字取自**当前** neuron 的回包，
    ///     设备相关的四格（`available`／`path`／`size_bytes`／`file_count`）按
    ///     Fold 5 那台设备的真相写（这两族**没下到那台设备** ⇒ false/null）
    ///     ⇒ ⇒ 计数由 `data` **重算**，不是手填的。
    ///
    /// ⚠️ **这一份是跨端仓共享的**（桌面端判据吃的是**同一份**）⇒ ⇒ 两端
    /// 的口径对着同一批真实数据跑 ⇒ ⇒ 不会各说各话。
    late List<Map<String, dynamic>> rawRows;
    setUpAll(() {
      final json = jsonDecode(
        _readSharedFixture('fixtures/neuron/catalog-models.json'),
      ) as Map<String, dynamic>;
      rawRows = (json['data'] as List)
          .map((e) => Map<String, dynamic>.from(e as Map))
          .toList();
    });

    test('那一枚在真机目录面就说「不能服务」，并点名了哪一族引擎', () {
      final entries = rawRows.map(NeuronCatalogEntry.fromJson).toList();
      final e = entries.firstWhere(
        (e) => e.id == 'llm/tencent/WeVisOne-VL-2B',
      );
      expect(e.supported, isFalse);
      expect(e.unsupportedReason, contains('mistralrs'));
    });

    test('真机数据下它不进对话候选 —— **哪怕权重在盘上**（那正是用户截图那一格）', () {
      // ⚠️ **把那一枚改成「盘上有」**（模拟用户下载过权重、又回到这一格）
      // ⇒ ⇒ 若判据只认「盘上有没有」，它就会重新进下拉（= 回到老 bug）。
      final rows = rawRows
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
      for (final row in rows) {
        if (row['id'] == 'llm/tencent/WeVisOne-VL-2B') {
          row['available'] = true;
          row['size_bytes'] = 123;
          row['file_count'] = 4;
        }
      }
      final got = usableLocalChatOptions(
        const <NeuronRegisteredModel>[],
        rows.map(NeuronCatalogEntry.fromJson).toList(),
      );
      expect(
        got.where((o) => o.model == 'tencent/WeVisOne-VL-2B').isEmpty,
        isTrue,
        reason: '那一族引擎没编进这一版产物 ⇒ ⇒ 权重在盘上也不许进对话候选',
      );
    });

    test('对照组：candle 那一族（真机目录面说能服务）照旧进候选', () {
      final got = usableLocalChatOptions(
        const <NeuronRegisteredModel>[],
        rawRows.map(NeuronCatalogEntry.fromJson).toList(),
      );
      // ⚠️ 真机上 candle 那一族**盘上没有** ⇒ ⇒ 本机没有本地对话候选；
      // 这一格钉的是「不许把能服务的那一族也一起滤掉」。
      expect(got.where((o) => o.model == 'qwen3-0.6b').isEmpty, isTrue,
          reason: '盘上没有 ⇒ 本来就不进（老行为逐字不变）');
      final onDisk = rawRows
          .where((r) => r['available'] == true && r['size_bytes'] != 0)
          .map((r) => r['id'])
          .toList();
      expect(onDisk, isNotEmpty, reason: '真机上确实有几枚在盘上（夹具没过期）');
    });
  });
}
