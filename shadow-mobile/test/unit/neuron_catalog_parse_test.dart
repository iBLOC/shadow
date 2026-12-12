import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';

void main() {
  group('NeuronCatalogEntry.fromJson（neuron 目录条目）', () {
    test('已下载条目：available / size_bytes / default_repo 全带', () {
      final e = NeuronCatalogEntry.fromJson(const {
        'id': 'llm/minicpm5-1b',
        'engine': 'llm',
        'available': true,
        'size_bytes': 123456789,
        'default_repo': 'huggingface:openbmb/MiniCPM5-1B',
        'path':
            '/data/user/0/com.ibloc.shadow/files/models/llm/minicpm5-1b',
      });
      expect(e.id, 'llm/minicpm5-1b');
      // ⚠️ **落点**（大脑自报）⇒ ⇒ 注册时原样递 `pathOrRepo`。
      expect(e.path, endsWith('models/llm/minicpm5-1b'));
      expect(e.engine, 'llm');
      expect(e.available, isTrue);
      expect(e.sizeBytes, 123456789);
      expect(e.defaultRepo, 'huggingface:openbmb/MiniCPM5-1B');
      expect(e.modelId, 'minicpm5-1b');
    });

    test('未下载条目：available=false ⇒ 界面要给下载入口', () {
      final e = NeuronCatalogEntry.fromJson(const {
        'id': 'asr/sensevoice-small',
        'engine': 'asr',
        'available': false,
      });
      expect(e.available, isFalse);
      expect(e.sizeBytes, isNull);
      expect(e.defaultRepo, isNull);
      expect(e.modelId, 'sensevoice-small');
    });

    test('modelId 按【第一个】斜杠拆（llm/a/b ⇒ a/b；无前缀原样）', () {
      final e = NeuronCatalogEntry.fromJson(
        const {'id': 'llm/a/b', 'engine': 'llm', 'available': false},
      );
      expect(e.modelId, 'a/b');
      final plain = NeuronCatalogEntry.fromJson(
        const {'id': 'plain', 'engine': 'x', 'available': true},
      );
      expect(plain.modelId, 'plain');
    });

    test('缺字段不炸（id/engine 兜底空串，available 兜底 false）', () {
      final e = NeuronCatalogEntry.fromJson(const {});
      expect(e.id, '');
      expect(e.engine, '');
      expect(e.available, isFalse);
    });

    test('官方模型卡那一列（2026-12-12）与部署真相**分开**', () {
      final e = NeuronCatalogEntry.fromJson(const {
        'id': 'embedding/embeddinggemma-2',
        'engine': 'embedding',
        'available': true,
        // ⚠️ **部署真相**：本仓只 vendored 了文本塔 ⇒ ⇒ 只吃文本。
        'input_modalities': ['text'],
        'input_modalities_source': 'upstream',
        // ⚠️ **模型卡真相**：官方卡逐字四模态。
        'documented_input_modalities': ['text', 'image', 'audio', 'video'],
        'documented_input_modalities_doc':
            'https://huggingface.co/google/embeddinggemma-2',
      });
      expect(e.inputModalities, ['text']);
      expect(
        e.documentedInputModalities,
        ['text', 'image', 'audio', 'video'],
      );
      expect(
        e.documentedInputModalitiesDoc,
        'https://huggingface.co/google/embeddinggemma-2',
      );
      // ⚠️ **老大脑没这一列** ⇒ ⇒ 空（**不是**「只能吃文本」）⇒ ⇒ 界面不画。
      final old = NeuronCatalogEntry.fromJson(const {
        'id': 'embedding/all-minilm-l6-v2',
        'engine': 'embedding',
      });
      expect(old.documentedInputModalities, isEmpty);
      expect(old.documentedInputModalitiesDoc, isNull);
      // ⚠️ **两列不一样** ⇒ ⇒ 界面要画官方那一列；一样 ⇒ ⇒ 不画第二遍。
      expect(
        sameInputModalities(e.documentedInputModalities, e.inputModalities),
        isFalse,
      );
      expect(sameInputModalities(['text'], ['text']), isTrue);
    });

    test('引擎档／推荐档／主源三个新字段（2026-11-18 那一刀）', () {
      // 老模型：recommended=false ⇒ 进「历史支持模型库」段。
      final legacy = NeuronCatalogEntry.fromJson(const {
        'id': 'llm/qwen2.5-0.5b',
        'engine': 'llm',
        'engine_impl': 'candle',
        'recommended': false,
        'source': 'modelscope',
        'default_repo': 'modelscope:Qwen/Qwen2.5-0.5B-Instruct',
        'available': false,
      });
      expect(legacy.engineImpl, 'candle');
      expect(legacy.recommended, isFalse);
      expect(legacy.source, 'modelscope');

      // 当前世代：recommended 缺字段 ⇒ 兜底 true（不许把老服务的目录
      // 全画进历史库）。
      final modern = NeuronCatalogEntry.fromJson(const {
        'id': 'llm/qwen3-0.6b',
        'engine': 'llm',
        'available': false,
      });
      expect(modern.recommended, isTrue);
      expect(modern.engineImpl, '');
      expect(modern.source, '');
    });
  });

  group('NeuronPullJob.fromJson（下载任务）', () {
    test('进行中：isActive ⇒ 轮询继续，进度字段齐', () {
      final j = NeuronPullJob.fromJson(const {
        'job_id': 'j1',
        'status': 'in_progress',
        'reference': 'huggingface:o/r',
        'engine': 'llm',
        'bytes_downloaded': 1024,
        'total_bytes': 4096,
        'current_file': 'model.safetensors',
      });
      expect(j.jobId, 'j1');
      expect(j.isActive, isTrue);
      expect(j.isDone, isFalse);
      expect(j.isFailed, isFalse);
      expect(j.bytesDownloaded, 1024);
      expect(j.totalBytes, 4096);
      expect(j.currentFile, 'model.safetensors');
    });

    test('pending 也算在跑', () {
      final j = NeuronPullJob.fromJson(
        const {'job_id': 'j2', 'status': 'pending'},
      );
      expect(j.isActive, isTrue);
    });

    test('终态三格：completed / failed / cancelled', () {
      final done = NeuronPullJob.fromJson(
        const {'job_id': 'd', 'status': 'completed'},
      );
      final failed = NeuronPullJob.fromJson(
        const {'job_id': 'f', 'status': 'failed', 'error': 'boom'},
      );
      final cancelled = NeuronPullJob.fromJson(
        const {'job_id': 'c', 'status': 'cancelled'},
      );
      expect(done.isDone, isTrue);
      expect(done.isActive, isFalse);
      expect(failed.isFailed, isTrue);
      expect(failed.error, 'boom');
      expect(cancelled.isActive, isFalse);
      expect(cancelled.isDone, isFalse);
      expect(cancelled.isFailed, isFalse);
    });
  });

  group('「已下载」只给盘上真有的（2026-11-25 真机读数）', () {
    test('available=true 但零字节 ＋ 零文件 ⇒ ⇒ **不在盘上**（不许发绿勾）', () {
      // ⚠️ 真机逐字：{"id":"asr/whisper-tiny","available":true,
      //   "size_bytes":0,"file_count":0} ⇒ ⇒ 那个目录**是空的**。
      final e = NeuronCatalogEntry.fromJson(const {
        'id': 'asr/whisper-tiny',
        'engine': 'asr',
        'engine_impl': 'candle',
        'available': true,
        'size_bytes': 0,
        'file_count': 0,
      });
      expect(e.available, isTrue);
      expect(e.isOnDisk, isFalse);
    });

    test('available=true 且有体量 ⇒ ⇒ 在盘上（绿勾照旧）', () {
      final e = NeuronCatalogEntry.fromJson(const {
        'id': 'asr/whisper-small',
        'engine': 'asr',
        'available': true,
        'size_bytes': 1234,
        'file_count': 4,
      });
      expect(e.isOnDisk, isTrue);
    });

    test('体量字段没填（null）⇒ ⇒ 保留旧口径（不许在别的设备上把真的说成没有）', () {
      final e = NeuronCatalogEntry.fromJson(const {
        'id': 'llm/qwen3-0.6b',
        'engine': 'llm',
        'available': true,
      });
      expect(e.isOnDisk, isTrue);
    });

    test('available=false ⇒ ⇒ 永远不在盘上', () {
      final e = NeuronCatalogEntry.fromJson(const {
        'id': 'asr/sensevoice-small',
        'engine': 'asr',
        'available': false,
        'size_bytes': 1234,
      });
      expect(e.isOnDisk, isFalse);
    });
  });

  group('下载完 ⇒ 要不要自动注册 ASR 引擎', () {
    test('❶ 带 asr 能力词 ＋ engine_impl ⇒ ⇒ 注册（引擎名不猜）', () {
      final e = NeuronCatalogEntry.fromJson(const {
        'id': 'asr/whisper-tiny',
        'engine': 'asr',
        'engine_impl': 'candle',
        'capabilities': ['asr'],
        'available': true,
      });
      expect(shouldRegisterAsrEngine(e), isTrue);
      // ⚠️ **引擎名用目录自带的**（大脑自报的真 AsrImpl 名）。
      expect(e.engineImpl, 'candle');
      expect(e.modelId, 'whisper-tiny');
    });

    test('❷ 没有 asr 能力词 ⇒ ⇒ 不注册（注册面是写门，不许乱发）', () {
      final e = NeuronCatalogEntry.fromJson(const {
        'id': 'llm/qwen3-0.6b',
        'engine': 'llm',
        'engine_impl': 'candle',
        'capabilities': ['llm'],
      });
      expect(shouldRegisterAsrEngine(e), isFalse);
    });

    test('❸ 没有 engine_impl ⇒ ⇒ 不注册（引擎名不许猜）', () {
      final e = NeuronCatalogEntry.fromJson(const {
        'id': 'asr/whisper-tiny',
        'engine': 'asr',
        'capabilities': ['asr'],
      });
      expect(shouldRegisterAsrEngine(e), isFalse);
    });
  });
}

