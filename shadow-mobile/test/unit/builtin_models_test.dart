/// **内置模型清单**的判据（纯函数 ＋ 盘上事实）。
///
/// ## 它钉什么
///
/// ❶ **内置件的 id 形状** —— 目录面给的是带引擎段的那一份（`vad/silero-vad`）
///    ⇒ ⇒ 判「是不是内置」必须拿**带引擎段**的那一份比（拿裸名比 ⇒ 判不
///    出来 ⇒ ⇒ 内置件会重新长出删除入口）。
/// ❷ **能力档 → 内置件** —— 一档至多一件内置。
/// ❸ **「当前实现」是谁** —— 大脑面那份说了算；没配 ⇒ 内置那件兜底。
/// ❹ **盘上事实** —— 落点文件在才算「已装」；**半截不算**。
library;

import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/models/builtin_models.dart';

void main() {
  group('内置清单的形状', () {
    test('三件内置件都在清单里（VAD / 声纹 / 关键词唤醒）', () {
      expect(kBuiltinModels.length, 3);
      expect(
        kBuiltinModels.map((m) => m.id),
        containsAll(<String>[
          'vad/silero-vad',
          'speaker-embedding/campplus',
          'kws/sherpa-onnx-kws-zipformer-wenetspeech-3.3M-2024-01-01',
        ]),
      );
    });

    test('VAD 的字节数逐字等于发行契约钉的那个数（1,807,522 B）', () {
      final vad = builtinModelById('vad/silero-vad');
      expect(vad, isNotNull);
      expect(vad!.bytes, 1807522);
    });

    test('落点**保路径**（neuron 找 VAD 的同一个口径）', () {
      final vad = builtinModelById('vad/silero-vad')!;
      expect(vad.installedPath, 'vad/silero-vad/silero_vad.onnx');
      expect(vad.assetPath, 'models/vad/silero-vad/silero_vad.onnx');
    });

    test('关键词唤醒那一件**宿主不拷** ⇒ ⇒ 永远不落地', () {
      final kws = builtinModelById(
        'kws/sherpa-onnx-kws-zipformer-wenetspeech-3.3M-2024-01-01',
      )!;
      expect(kws.copiedByHost, isFalse);
    });
  });

  group('「是不是内置」—— 删除入口关掉的那一格', () {
    test('带引擎段的那一份 ⇒ 是内置', () {
      expect(isBuiltinModelId('vad/silero-vad'), isTrue);
      expect(isBuiltinModelId('speaker-embedding/campplus'), isTrue);
    });

    test('**裸名不算**（目录面给的是带引擎段的那一份）', () {
      // ⚠️ 这一条钉的是「别拿裸名比」—— 拿裸名比会判不出来 ⇒ ⇒ 内置件
      // 会重新长出删除入口。
      expect(isBuiltinModelId('silero-vad'), isFalse);
      expect(isBuiltinModelId('campplus'), isFalse);
    });

    test('别的模型不是内置', () {
      expect(isBuiltinModelId('llm/Qwen/Qwen3-0.6B'), isFalse);
      expect(isBuiltinModelId(''), isFalse);
    });

    test('**每一个**内置件的 id 都判得出「是内置」', () {
      for (final m in kBuiltinModels) {
        expect(isBuiltinModelId(m.id), isTrue, reason: m.id);
      }
    });
  });

  group('能力档 → 内置件', () {
    test('vad / speaker-embedding / kws 各有一件', () {
      expect(builtinModelForCapability('vad')?.id, 'vad/silero-vad');
      expect(
        builtinModelForCapability('speaker-embedding')?.id,
        'speaker-embedding/campplus',
      );
      expect(
        builtinModelForCapability('kws')?.id,
        'kws/sherpa-onnx-kws-zipformer-wenetspeech-3.3M-2024-01-01',
      );
    });

    test('没有内置件的那一档 ⇒ null（不编）', () {
      expect(builtinModelForCapability('llm'), isNull);
      expect(builtinModelForCapability(''), isNull);
    });
  });

  group('「当前实现」是谁', () {
    final vad = builtinModelById('vad/silero-vad')!;

    test('没配过 ⇒ 内置那件兜底（默认生效）', () {
      expect(
        builtinCurrentImplementationId(
          'vad',
          const <String, String>{},
          <BuiltinModel>[vad],
        ),
        'silero-vad',
      );
    });

    test('用户配了别的 ⇒ 那一件是当前实现（内置件让位，但**不删**）', () {
      expect(
        builtinCurrentImplementationId(
          'vad',
          const <String, String>{'vad': 'other-vad'},
          <BuiltinModel>[vad],
        ),
        'other-vad',
      );
    });

    test('没装且没配 ⇒ null（不编一个「当前实现」出来）', () {
      expect(
        builtinCurrentImplementationId(
          'kws',
          const <String, String>{},
          const <BuiltinModel>[],
        ),
        isNull,
      );
    });
  });

  group('盘上事实 —— 什么才算「已装」', () {
    late Directory tmp;

    setUp(() async {
      tmp = await Directory.systemTemp.createTemp('builtin-models-test');
    });

    tearDown(() async {
      if (tmp.existsSync()) {
        await tmp.delete(recursive: true);
      }
    });

    File put(String rel, int bytes) {
      final f = File('${tmp.path}${Platform.pathSeparator}$rel');
      f.parent.createSync(recursive: true);
      f.writeAsBytesSync(List<int>.filled(bytes, 0));
      return f;
    }

    test('落点文件在 ⇒ 那一件算已装', () async {
      put('vad/silero-vad/silero_vad.onnx', 32);
      put('campplus.onnx', 64);
      final inv = BuiltinModelInventory(modelsRoot: () async => tmp);
      final installed = await inv.installedModels();
      expect(
        installed.map((m) => m.id),
        containsAll(<String>['vad/silero-vad', 'speaker-embedding/campplus']),
      );
    });

    test('**半截不算**（零字节不算已装）', () async {
      put('vad/silero-vad/silero_vad.onnx', 0);
      final inv = BuiltinModelInventory(modelsRoot: () async => tmp);
      final installed = await inv.installedModels();
      expect(installed.where((m) => m.id == 'vad/silero-vad'), isEmpty);
    });

    test('关键词唤醒那一件**永远不在已装名单里**（宿主不拷它）', () async {
      put(
        'kws/sherpa-onnx-kws-zipformer-wenetspeech-3.3M-2024-01-01/tokens.txt',
        10,
      );
      final inv = BuiltinModelInventory(modelsRoot: () async => tmp);
      final installed = await inv.installedModels();
      expect(installed.where((m) => m.capability == 'kws'), isEmpty);
    });

    test('读不到盘 ⇒ 空表（不是「没有内置件」）', () async {
      final inv = BuiltinModelInventory(
        modelsRoot: () async => throw StateError('no dir'),
      );
      final installed = await inv.installedModels();
      expect(installed, isEmpty);
    });
  });
}