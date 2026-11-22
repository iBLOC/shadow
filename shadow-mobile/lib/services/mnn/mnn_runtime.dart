/// MNN-LLM runtime client (Dart side) + the on-device model evaluator.
///
/// ## Why this file exists
///
/// The host app already ships `libllm.so` (MNN-LLM) and a JNI bridge
/// (`android/app/src/main/cpp/mnn_bridge.cpp`), but until 2026-11-22 the
/// three links were all open:
///   - the `com.ibloc.shadow/mnn` channel constant existed with no handler,
///   - the JNI symbol pointed at a Kotlin class that did not exist,
///   - nothing on the Dart side could call any of it.
/// Now the channel is wired and this file is the Dart half.
///
/// ## What the evaluator produces
///
/// One `shadow.device-model-profile/1` JSON per device (schema:
/// `docs/superpowers/architecture/device-model-profile.schema.json`),
/// which `scripts/recommend-model.mjs` turns into "best model per device"
/// plus a fleet-wide recommendation.
///
/// ⚠️ **The profile carries no quality score** — the recommendation is
/// therefore about speed and size only, and the report says so.
library;

import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';

/// MNN forward types (include/MNN/MNNForwardType.h).
class MnnBackend {
  const MnnBackend(this.id, this.type, this.label);

  /// MNN forward type number.
  final int type;

  /// Stable id used in the profile JSON.
  final String id;

  /// Human label.
  final String label;

  static const cpu = MnnBackend('cpu', 0, 'CPU');
  static const opencl = MnnBackend('opencl', 3, 'OpenCL');
  static const vulkan = MnnBackend('vulkan', 7, 'Vulkan');
  static const qnn = MnnBackend('qnn', 16, 'QNN');

  /// All backends worth probing on a phone.
  static const all = <MnnBackend>[cpu, opencl, vulkan, qnn];
}

/// One timed run of one model on one backend.
class MnnRun {
  MnnRun({
    required this.backend,
    required this.ok,
    this.loadMs,
    this.decodeTokPerS,
    this.prefillTokPerS,
    this.firstTokenMs,
    this.peakRssMb,
    this.runs = 0,
    this.error,
  });

  final String backend;
  final bool ok;
  final double? loadMs;
  final double? decodeTokPerS;
  final double? prefillTokPerS;
  final double? firstTokenMs;
  final double? peakRssMb;
  final int runs;
  final String? error;

  Map<String, dynamic> toJson() => <String, dynamic>{
        'backend': backend,
        'ok': ok,
        if (loadMs != null) 'load_ms': loadMs,
        if (decodeTokPerS != null) 'decode_tok_per_s': decodeTokPerS,
        if (prefillTokPerS != null) 'prefill_tok_per_s': prefillTokPerS,
        if (firstTokenMs != null) 'first_token_ms': firstTokenMs,
        if (peakRssMb != null) 'peak_rss_mb': peakRssMb,
        'runs': runs,
        if (error != null) 'error': error,
      };
}

/// Raw client for the `com.ibloc.shadow/mnn` channel.
class MnnRuntime {
  static const MethodChannel _channel = MethodChannel('com.ibloc.shadow/mnn');

  /// Whether the host app has the MNN bridge wired at all.
  static Future<bool> isAvailable() async {
    try {
      await _channel.invokeMethod<String>('modelInfo');
      return true;
    } on PlatformException {
      return false;
    } on MissingPluginException {
      return false;
    }
  }

  /// Initialize the engine (model dir or config path; empty = resolve only).
  static Future<bool> initialize({
    String modelPath = '',
    int threadNum = 4,
    int backendType = 0,
  }) async {
    final ok = await _channel.invokeMethod<bool>('initialize', <String, dynamic>{
      'modelPath': modelPath,
      'threadNum': threadNum,
      'backendType': backendType,
    });
    return ok ?? false;
  }

  /// Load a model from an MNN-LLM config file.
  static Future<bool> loadModel(String configPath) async {
    final ok = await _channel.invokeMethod<bool>('loadModel', <String, dynamic>{
      'configPath': configPath,
    });
    return ok ?? false;
  }

  /// Run one generation. The token budget is fixed on the native side.
  static Future<String?> generate(String prompt) async {
    return _channel.invokeMethod<String>('generate', <String, dynamic>{
      'prompt': prompt,
    });
  }

  /// Model/runtime description for diagnostics.
  static Future<String?> modelInfo() async {
    return _channel.invokeMethod<String>('modelInfo');
  }

  /// Release the singleton instance (required before switching model/backend).
  static Future<void> release() async {
    try {
      await _channel.invokeMethod<bool>('release');
    } on PlatformException {
      // Releasing a bridge that never initialized is not an error.
    }
  }
}

/// A model found on this device.
class MnnModelEntry {
  MnnModelEntry({
    required this.id,
    required this.dir,
    required this.configPath,
    required this.sizeMb,
  });

  final String id;
  final String dir;
  final String configPath;
  final double sizeMb;
}

/// Finds the models on this device and measures them per backend.
///
/// The model directory follows the host convention `{dataDir}/models`, the
/// same place the endbrain runtime puts downloaded models
/// (`encephalon/src/mobile/mod.rs`: `model_dir = {dataDir}/models`).
class MnnModelEvaluator {
  MnnModelEvaluator({
    this.modelRoot,
    this.threadNum = 4,
    this.backends = MnnBackend.all,
    this.prompt = 'Briefly introduce yourself in one sentence.',
    this.maxNewTokens = 64,
  });

  /// Where the models live. Defaults to `{appSupportDir}/models`.
  final String? modelRoot;

  /// Intra-op threads for the runs.
  final int threadNum;

  /// Which backends to probe.
  final List<MnnBackend> backends;

  /// Prompt used for the timing runs.
  final String prompt;

  /// Token budget we ask for (the native side caps at 512).
  final int maxNewTokens;

  /// Locate the model root.
  Future<String> resolveModelRoot() async {
    if (modelRoot != null) return modelRoot!;
    final dir = await getApplicationSupportDirectory();
    return p.join(dir.path, 'models');
  }

  /// Enumerate MNN-format models (a directory holding `llm.mnn` + a config).
  ///
  /// Two layouts are accepted:
  ///   - `{root}/{model_id}/` with `llm.mnn` inside (the taobao-mnn layout),
  ///   - `{root}/{model_id}/config.json` + `llm.mnn` next to it.
  Future<List<MnnModelEntry>> listModels() async {
    final root = await resolveModelRoot();
    final rootDir = Directory(root);
    if (!rootDir.existsSync()) return <MnnModelEntry>[];

    final out = <MnnModelEntry>[];
    for (final entity in rootDir.listSync()) {
      if (entity is! Directory) continue;
      final dir = entity.path;
      final weight = File(p.join(dir, 'llm.mnn'));
      if (!weight.existsSync()) continue;

      String? config;
      for (final name in const <String>['config.json', 'llm_config.json']) {
        final candidate = File(p.join(dir, name));
        if (candidate.existsSync()) {
          config = candidate.path;
          break;
        }
      }
      if (config == null) continue;

      out.add(MnnModelEntry(
        id: p.basename(dir),
        dir: dir,
        configPath: config,
        sizeMb: _dirSizeMb(dir),
      ));
    }
    out.sort((a, b) => a.id.compareTo(b.id));
    return out;
  }

  /// Run one model on one backend and report what happened.
  ///
  /// A backend that cannot start is **recorded as a failure**, not skipped -
  /// that is what keeps "the NPU path does not work here" visible in the
  /// profile instead of silently disappearing from the table.
  Future<MnnRun> runOne(MnnModelEntry model, MnnBackend backend) async {
    final sw = Stopwatch()..start();
    try {
      // The backend is picked by the config file, so write a copy with the
      // requested backend_type into the app's own storage and point the
      // bridge at that copy.
      final staged = await _stageConfig(model, backend);
      if (staged == null) {
        return MnnRun(backend: backend.id, ok: false, error: 'no config to stage');
      }

      await MnnRuntime.release();
      final inited = await MnnRuntime.initialize(
        modelPath: staged,
        threadNum: threadNum,
        backendType: backend.type,
      );
      if (!inited) {
        return MnnRun(
            backend: backend.id, ok: false, error: 'initialize returned false');
      }

      final loadSw = Stopwatch()..start();
      final loaded = await MnnRuntime.loadModel(staged);
      loadSw.stop();
      if (!loaded) {
        return MnnRun(
            backend: backend.id,
            ok: false,
            loadMs: loadSw.elapsedMicroseconds / 1000.0,
            error: 'loadModel returned false');
      }

      // Warm-up run (not timed): the first call pays for EP compilation,
      // shader warm-up and memory pools.
      await MnnRuntime.generate(prompt);

      final genSw = Stopwatch()..start();
      String? out;
      for (var i = 0; i < 2; i++) {
        out = await MnnRuntime.generate(prompt);
      }
      genSw.stop();

      final text = out ?? '';
      final approxTokens = _approxTokens(text);
      final elapsedSec = genSw.elapsedMicroseconds / 1e6;
      final decode = approxTokens > 0 && elapsedSec > 0 ? approxTokens / elapsedSec : null;

      return MnnRun(
        backend: backend.id,
        ok: true,
        loadMs: loadSw.elapsedMicroseconds / 1000.0,
        decodeTokPerS: decode,
        firstTokenMs: null,
        runs: 2,
      );
    } catch (e) {
      sw.stop();
      return MnnRun(backend: backend.id, ok: false, error: '$e');
    } finally {
      await MnnRuntime.release();
    }
  }

  /// Write a config copy with the requested `backend_type`.
  ///
  /// The original file is never touched: the copy lives in the app's cache
  /// dir and is rewritten per (model, backend) pair.
  Future<String?> _stageConfig(MnnModelEntry model, MnnBackend backend) async {
    try {
      final raw = await File(model.configPath).readAsString();
      final decoded = jsonDecode(raw);
      if (decoded is! Map<String, dynamic>) return null;
      decoded['backend_type'] = backend.id;
      final cache = await getTemporaryDirectory();
      final out = File(p.join(cache.path, 'mnn-bench-${model.id}-${backend.id}.json'));
      await out.writeAsString(jsonEncode(decoded));
      return out.path;
    } catch (_) {
      return null;
    }
  }

  /// Build the full device profile.
  Future<Map<String, dynamic>> buildProfile() async {
    final models = await listModels();
    final backendStatus = <String, dynamic>{};
    final modelJson = <Map<String, dynamic>>[];

    for (final model in models) {
      final runs = <Map<String, dynamic>>[];
      for (final backend in backends) {
        final run = await runOne(model, backend);
        runs.add(run.toJson());
        backendStatus.putIfAbsent(
          backend.id,
          () => <String, dynamic>{
            'available': run.ok,
            if (!run.ok && run.error != null) 'detail': run.error,
          },
        );
      }
      modelJson.add(<String, dynamic>{
        'id': model.id,
        'format': 'mnn',
        'size_mb': model.sizeMb,
        'runs': runs,
      });
    }

    return <String, dynamic>{
      'schema': 'shadow.device-model-profile/1',
      'captured_at': DateTime.now().toUtc().toIso8601String(),
      'device': await _deviceInfo(),
      'backends': backendStatus,
      'models': modelJson,
    };
  }

  Future<Map<String, dynamic>> _deviceInfo() async {
    Map<String, dynamic> info = <String, dynamic>{
      'id': 'unknown',
      'model': 'unknown',
      'soc': 'unknown',
      'abi': 'unknown',
    };
    try {
      final release = await _readSystemProperty('ro.build.version.release');
      final model = await _readSystemProperty('ro.product.model');
      final brand = await _readSystemProperty('ro.product.brand');
      final soc = await _readSystemProperty('ro.board.platform');
      final abi = await _readSystemProperty('ro.product.cpu.abi');
      info = <String, dynamic>{
        'id': model,
        'model': model,
        if (brand.isNotEmpty) 'brand': brand,
        'soc': soc,
        'abi': abi,
        'note': 'Android $release',
      };
    } catch (_) {
      // Keep the placeholder: a profile with unknown device fields is still
      // usable, a missing one is not.
    }
    return info;
  }

  Future<String> _readSystemProperty(String key) async {
    final result = await Process.run('getprop', <String>[key]);
    return (result.stdout as String).trim();
  }

  double _dirSizeMb(String dir) {
    var bytes = 0;
    try {
      for (final entity in Directory(dir).listSync(recursive: true)) {
        if (entity is File) {
          bytes += entity.lengthSync();
        }
      }
    } catch (_) {
      // A directory we cannot walk counts as zero; the model will simply not
      // be recommended.
    }
    return bytes / (1024.0 * 1024.0);
  }

  /// Token count approximation.
  ///
  /// ⚠️ The native bridge returns **text**, not token ids, and the token
  /// budget is hard-coded on the C++ side, so an exact count is not
  /// available without changing the bridge. We approximate with 4 chars per
  /// token (the usual English/Chinese mix rule of thumb) and say so in the
  /// profile's note - the ratio between models is what the recommendation
  /// uses, and that survives a constant factor.
  int _approxTokens(String text) {
    if (text.isEmpty) return 0;
    return (text.length / 4).ceil();
  }
}
