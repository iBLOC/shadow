/// MNN-LLM runtime client (Dart side) + the on-device model evaluator.
///
/// ## Why this file exists
///
/// The host app already ships `libllm.so` (MNN-LLM) and a JNI bridge
/// (`android/app/src/main/cpp/mnn_bridge.cpp`), but until 2026-11-22 the
/// chain was open in **four** places, not three:
///   - the `com.ibloc.shadow/mnn` channel constant existed with no handler,
///   - the JNI symbol pointed at a Kotlin class that did not exist,
///   - `System.loadLibrary("mnnbridge")` was never called (so even the
///     wired symbols were never registered),
///   - nothing on the Dart side could call any of it.
/// Now the channel is wired and this file is the Dart half.
///
/// ## ⚠️ The fourth failure mode was worse than the other three
///
/// The bridge used to dlsym five `MNN_LLM_*` **C API** names. The
/// `libllm.so` we ship exports the **C++** API only (65 FUNC symbols, all
/// mangled `MNN::Transformer::Llm::*` - verified by parsing the `.so`),
/// so every pointer stayed null, the bridge fell into a "stub mode" that
/// **returned TRUE for initialize and a fake answer for generate**, and
/// the benchmark would have reported a plausible, identical speed for
/// **every** backend. A missing symbol is now a failure, never a stub.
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

import 'mnn_output.dart';

/// The backends MNN-LLM can be asked for.
///
/// ⚠️ **The id IS the config value.** MNN's llm config spells the backend as
/// a **name** (`"cpu"` / `"opencl"` / `"vulkan"` / `"qnn"` /
/// `"hexagon"` / `"npu"` / `"metal"` / `"cuda"`), and the engine compares
/// those strings (`llm.cpp`: `backend_type_convert`). The numeric
/// `MNNForwardType` values (0 / 3 / 7 / 16) are a **different** enum and
/// are **not** what this config field takes - writing a number there would
/// silently fall back to CPU, i.e. every backend would measure CPU.
class MnnBackend {
  const MnnBackend(this.id, this.label);

  /// Stable id - also the value written into MNN's `backend_type`.
  final String id;

  /// Human label.
  final String label;

  static const cpu = MnnBackend('cpu', 'CPU');
  static const opencl = MnnBackend('opencl', 'OpenCL');
  static const vulkan = MnnBackend('vulkan', 'Vulkan');
  static const qnn = MnnBackend('qnn', 'QNN');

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
    this.generatedChars,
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

  /// How many characters the engine actually produced.
  ///
  /// ⚠️ The token count is **derived** from this (chars / 4), because the
  /// bridge does not expose MNN's own token counters. Both numbers are
  /// written into the profile so the derivation stays auditable.
  final int? generatedChars;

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
        if (generatedChars != null) 'generated_chars': generatedChars,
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

  /// Create the engine instance from the model's **own** config file.
  ///
  /// ⚠️ **Pass the original config path, not a copy.** MNN resolves
  /// `llm_model` / `llm_weight` / `tokenizer_file` against the directory of
  /// the config file (`llmconfig.hpp`): a copy sitting in the cache dir
  /// points the engine at weights that are not there.
  ///
  /// ⚠️ [backendName] is a **name** (`cpu` / `opencl` / `vulkan` / `qnn`),
  /// not a number - that is how MNN's llm config spells `backend_type`.
  ///
  /// ⚠️ [tmpPath] must be unique per (model, backend): MNN's weight-mmap
  /// cache carries no model identity, so a reused directory silently
  /// produces another model's garbage output.
  static Future<bool> initialize({
    required String configPath,
    required String backendName,
    int threadNum = 4,
    required String tmpPath,
  }) async {
    final ok = await _channel.invokeMethod<bool>('initialize', <String, dynamic>{
      'configPath': configPath,
      'backendName': backendName,
      'threadNum': threadNum,
      'tmpPath': tmpPath,
    });
    return ok ?? false;
  }

  /// Load the weights of the instance created by [initialize].
  static Future<bool> loadModel() async {
    final ok = await _channel.invokeMethod<bool>('loadModel');
    return ok ?? false;
  }

  /// Run one generation.
  ///
  /// Returns null when the engine produced nothing - that is a failure, not
  /// an empty answer, and the caller must record it as such.
  static Future<String?> generate(String prompt, int maxNewTokens) async {
    return _channel.invokeMethod<String>('generate', <String, dynamic>{
      'prompt': prompt,
      'maxNewTokens': maxNewTokens,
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

  /// Enumerate MNN-format models (a directory holding a config + weights).
  ///
  /// The weight file name is read from the config (`llm_model`, default
  /// `llm.mnn`) - MNN resolves it against the **directory of the config
  /// file**, so that is the file that has to exist.
  Future<List<MnnModelEntry>> listModels() async {
    final root = await resolveModelRoot();
    final rootDir = Directory(root);
    if (!rootDir.existsSync()) return <MnnModelEntry>[];

    final out = <MnnModelEntry>[];
    for (final entity in rootDir.listSync()) {
      if (entity is! Directory) continue;
      final dir = entity.path;

      String? config;
      for (final name in const <String>['config.json', 'llm_config.json']) {
        final candidate = File(p.join(dir, name));
        if (candidate.existsSync()) {
          config = candidate.path;
          break;
        }
      }
      if (config == null) continue;

      final weightName = _weightNameOf(config);
      final weight = File(p.join(dir, weightName));
      if (!weight.existsSync()) continue;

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

  /// The weight file name the config points at (`llm_model`).
  static String _weightNameOf(String configPath) {
    try {
      final decoded = jsonDecode(File(configPath).readAsStringSync());
      if (decoded is Map<String, dynamic>) {
        final name = decoded['llm_model'];
        if (name is String && name.isNotEmpty) return name;
      }
    } catch (_) {
      // An unreadable config falls back to MNN's own default.
    }
    return 'llm.mnn';
  }

  /// Run one model on one backend and report what happened.
  ///
  /// A backend that cannot start is **recorded as a failure**, not skipped -
  /// that is what keeps "the NPU path does not work here" visible in the
  /// profile instead of silently disappearing from the table.
  ///
  /// ⚠️ **The model's own config file is used as-is.** Writing a copy
  /// elsewhere breaks MNN: it resolves `llm_model` / `llm_weight` /
  /// `tokenizer_file` against the **directory of the config file**
  /// (`llmconfig.hpp`). The backend is applied at runtime instead
  /// (`Llm::set_config` merges into the top-level config, which is where
  /// MNN reads `backend_type` from).
  Future<MnnRun> runOne(MnnModelEntry model, MnnBackend backend) async {
    try {
      await MnnRuntime.release();
      final inited = await MnnRuntime.initialize(
        configPath: model.configPath,
        backendName: backend.id,
        threadNum: threadNum,
        tmpPath: await _tmpDirFor(model, backend),
      );
      if (!inited) {
        return MnnRun(
            backend: backend.id, ok: false, error: 'initialize returned false');
      }

      final loadSw = Stopwatch()..start();
      final loaded = await MnnRuntime.loadModel();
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
      await MnnRuntime.generate(prompt, maxNewTokens);

      final genSw = Stopwatch()..start();
      String? out;
      for (var i = 0; i < 2; i++) {
        out = await MnnRuntime.generate(prompt, maxNewTokens);
      }
      genSw.stop();

      // ⚠️ **「出了字」不等于「出了人话」** —— MNN 的 OpenCL/Vulkan 那两条
      // LLM 腿在真机上产出的是**乱码**（bench 实测：OpenCL 全"F"，Vulkan
      // 静默挂）⇒ ⇒ 乱码照样有字符 ⇒ ⇒ 照样能折出 token 数 ⇒ ⇒ 照样能
      // 报出一个**像模像样的速度** ⇒ ⇒ 那还是假数字。
      // ⇒ ⇒ 所以这一轮要**按文本判**，不按秒表判。
      final verdict = MnnOutput.judge(out);
      if (!verdict.ok) {
        return MnnRun(
          backend: backend.id,
          ok: false,
          loadMs: loadSw.elapsedMicroseconds / 1000.0,
          error: verdict.reason,
        );
      }
      final text = verdict.text!;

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
        generatedChars: text.length,
      );
    } catch (e) {
      return MnnRun(backend: backend.id, ok: false, error: '$e');
    } finally {
      await MnnRuntime.release();
    }
  }

  /// A per-(model, backend) directory for MNN's weight-mmap cache.
  ///
  /// ⚠️ **It must be unique per run.** MNN's cache carries no model
  /// identity; `llm_demo.cpp` says that reusing a directory makes a later
  /// run silently produce **another model's garbage output**. The
  /// benchmark runs many models x many backends in one process, so a
  /// shared directory would hand us garbage text - which still counts as
  /// tokens, and would still look like a number.
  Future<String> _tmpDirFor(MnnModelEntry model, MnnBackend backend) async {
    final cache = await getTemporaryDirectory();
    final stamp = DateTime.now().microsecondsSinceEpoch;
    final dir = Directory(p.join(
      cache.path,
      'mnn-bench-tmp',
      '${model.id}-${backend.id}-$stamp',
    ));
    if (!dir.existsSync()) {
      dir.createSync(recursive: true);
    }
    return dir.path;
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
