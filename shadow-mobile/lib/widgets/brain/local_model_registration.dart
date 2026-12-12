import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../providers/brain_model_source_provider.dart';
import '../../providers/telencephalon_provider.dart';
import '../../services/error_reporter.dart';
import '../../services/telencephalon/telencephalon_client.dart';

/// **注册失败的三种形状** —— 2026-12-08「WeVisOne 注册失败」那一刀。
///
/// ⚠️ **为什么必须分开** —— 旧文案把两个原因混成一句
/// 「（内存装不下或引擎不支持）」⇒ ⇒ 那不是**说真话**，是**猜**
/// ⇒ ⇒ 真机读数（Fold 5）：那一次失败的原文是
/// 「Invalid LLM engine: unknown LlmImpl: mistralrs」
/// ⇒ ⇒ 而 `.so` 字节扫描证明**产物里根本没有那一族引擎**
/// （`mobile-base` 档不带 `mistralrs`）⇒ ⇒ 真实原因是
/// **「这一版产物没编那一族引擎」** ⇒ ⇒ 界面却把它说成
/// 「内存装不下或引擎不支持」⇒ ⇒ **把一个事实说成了另一个事实**
/// ⇒ ⇒ 失败长得像成功。
enum LocalModelRegisterFailureKind {
  /// **那一族引擎没编进这一版产物** —— 目录面 `supported: false`，或端脑
  /// 回「unknown XxxImpl: X」那一族原话。
  engineNotBuilt,

  /// **内存不够** —— 端脑回 InsufficientResources / model_too_large 那一族。
  outOfMemory,

  /// **其它** —— 端脑的原话带出去，**不猜**。
  unknown,
}

/// **把端脑的原话归到三种形状之一**（**纯逻辑** ⇒ ⇒ 单测能判）。
///
/// ⚠️ **判据是端脑的逐字原话** —— 不是「像不像内存不足」这种猜
/// ⇒ ⇒ 归错类别 = 又一次把一个事实说成另一个事实。
LocalModelRegisterFailureKind classifyRegisterFailure(String raw) {
  final t = raw.toLowerCase();
  // ⚠️ **引擎没编进这一版产物** —— 端脑的原文逐字是
  // 「Invalid LLM engine: unknown LlmImpl: mistralrs」。
  const engineWords = <String>[
    'unknown llmimpl',
    'unknown asrimpl',
    'unknown ttsimpl',
    'unknown embeddingimpl',
    'unknown rerankimpl',
    'unknown visionimpl',
    'unknown ocrimpl',
    'unknown vadimpl',
    'invalid llm engine',
    'invalid asr engine',
    'invalid tts engine',
    'invalid embedding engine',
    'invalid rerank engine',
    'invalid vision engine',
    'invalid ocr engine',
    'invalid vad engine',
    'does not include the',
  ];
  for (final w in engineWords) {
    if (t.contains(w)) return LocalModelRegisterFailureKind.engineNotBuilt;
  }
  // ⚠️ **内存不够** —— 端脑那几族原话。
  const memoryWords = <String>[
    'insufficientresources',
    'insufficient resources',
    'insufficient memory',
    'model_too_large',
    'not enough memory',
    'out of memory',
  ];
  for (final w in memoryWords) {
    if (t.contains(w)) return LocalModelRegisterFailureKind.outOfMemory;
  }
  return LocalModelRegisterFailureKind.unknown;
}

/// **把端脑的原话掏出来** —— 回包里那个 `{"error": "..."}` 才是人话
/// （外面那层是「POST … → 500:」的传输壳）。
///
/// ⚠️ **掏不出来就照原样带出去**（判不了 ≠ 判成某个原因）⇒ ⇒ 不编。
String extractRegisterFailureReason(Object? error) {
  if (error == null) return '';
  var raw = error.toString();
  final start = raw.indexOf('{');
  final end = raw.lastIndexOf('}');
  if (start >= 0 && end > start) {
    final chunk = raw.substring(start, end + 1);
    try {
      final decoded = jsonDecode(chunk);
      if (decoded is Map) {
        final e = decoded['error'];
        if (e is String && e.trim().isNotEmpty) {
          raw = e;
        } else if (e is Map && e['message'] is String) {
          raw = e['message'] as String;
        }
      }
    } catch (_) {
      // ⚠️ **不是 JSON ⇒ 照原样带出去**（不解析失败就当成没有原因 ⇒ ⇒
      // 那就是「把失败说成没有原因」⇒ ⇒ 不许）。
    }
  }
  raw = raw.trim();
  // ⚠️ **剥掉传输壳**（`TelencephalonException: `）⇒ ⇒ 留给用户看的是
  // **端脑说的话**，不是 Dart 的异常包装。
  const shell = 'TelencephalonException: ';
  if (raw.startsWith(shell)) raw = raw.substring(shell.length).trim();
  if (raw.length > 240) raw = '${raw.substring(0, 240)}…';
  return raw;
}

/// 一枚本地权重在「已注册面」与「目录面」里的判定结果。
///
/// ⚠️ **为什么要有这一格** —— 「已注册」那一面给的 engine 是
/// `format!("{:?}", impl_id)`（**大写 Candle**）⇒ ⇒ 注册面
/// `LlmImpl::parse` 只认**小写**（candle）⇒ ⇒ 拿它去注册 ＝ 500
/// ⇒ ⇒ 而**已注册的模型根本不需要再注册**（重复注册还会往注册表里
/// 再 push 一条同 id）⇒ ⇒ 这一格把「不用注册」与「要注册」分开。
class LocalModelRegistrationPlan {
  /// 已经在注册表里 ⇒ 直接可用（不需要注册）。
  final bool alreadyRegistered;

  /// 要注册的引擎名（**目录面自报**的真名，如 candle）；空 ＝
  /// 「找不到可用的引擎名」（⇒ 不许猜 ⇒ 注册会 500）。
  final String engine;

  /// **目录面说「这一档能不能服务」** —— `null` ＝ **判不了**
  /// （老大脑没这一列）⇒ ⇒ 判不了 ≠ 判成不行。
  ///
  /// ⚠️ **为什么要有它**（2026-12-08 那一刀）：目录面现在**据实说**
  /// 「本 build 编没编那一族引擎」⇒ ⇒ 客户端据此**先拒绝、再说原因**
  /// ⇒ ⇒ 不必让用户去撞一次注定 500 的注册。
  final bool? supported;

  /// **目录面给的原因**（端脑的原话，面向用户）。
  final String? unsupportedReason;

  const LocalModelRegistrationPlan({
    required this.alreadyRegistered,
    required this.engine,
    this.supported,
    this.unsupportedReason,
  });

  /// 这一枚现在就能用吗（已注册 ⇒ 能；否则得先注册成功）。
  bool get usable => alreadyRegistered || engine.isNotEmpty;

  /// **目录面明确说「这一档不能服务」**（不是「判不了」）。
  bool get isRefusedByCatalog => supported == false;
}

/// 判「这一枚本地权重要不要注册、拿哪个引擎名去注册」。
///
/// ⚠️ **已注册的优先** —— 它已经在注册表里 ⇒ ⇒ 直接可用 ⇒ ⇒ 不重复
/// 注册（重复注册会往注册表里再 push 一条同 id）。
///
/// ⚠️ **引擎名只从目录面取**（engineImpl —— 目录条目自报的真名）⇒ ⇒
/// 已注册面那个 `format!("{:?}", impl_id)` 的大写词形**不能**拿去注册
/// （`LlmImpl::parse` 只认小写）。
LocalModelRegistrationPlan planLocalModelRegistration({
  required String modelId,
  required List<NeuronRegisteredModel> registered,
  required List<NeuronCatalogEntry> catalog,
}) {
  for (final m in registered) {
    if (m.modelId == modelId) {
      return const LocalModelRegistrationPlan(
        alreadyRegistered: true,
        engine: '',
      );
    }
  }
  var engine = '';
  bool? supported;
  String? unsupportedReason;
  for (final entry in catalog) {
    if (entry.modelId == modelId) {
      if (entry.engineImpl.isNotEmpty) engine = entry.engineImpl;
      supported = entry.supported;
      unsupportedReason = entry.unsupportedReason;
      break;
    }
  }
  return LocalModelRegistrationPlan(
    alreadyRegistered: false,
    engine: engine,
    supported: supported,
    unsupportedReason: unsupportedReason,
  );
}

/// **失败那一格的人话**（把「三种形状」落到既有 l10n 上）。
///
/// ⚠️ **原文一律带出去** —— 端脑说什么就是什么 ⇒ ⇒ 用户能自己判断
/// 该换哪一族引擎、该释放多少内存。
String localModelRegisterFailureMessage(
  AppLocalizations l10n,
  String modelId,
  String engine,
  LocalModelRegisterFailureKind kind,
  String reason,
) {
  final text = reason.trim().isEmpty ? 'the brain did not say why' : reason.trim();
  switch (kind) {
    case LocalModelRegisterFailureKind.engineNotBuilt:
      return l10n.brainLocalModelEngineNotBuilt(modelId, engine, text);
    case LocalModelRegisterFailureKind.outOfMemory:
      return l10n.brainLocalModelOutOfMemory(modelId, text);
    case LocalModelRegisterFailureKind.unknown:
      return l10n.brainLocalModelRegisterFailed(modelId, text);
  }
}

/// 把一枚本地权重**注册进 neuron 的注册表**（即时可用）。
///
/// ⚠️ **为什么必须做这一步** —— neuron 的 llm_registry 认的是**注册
/// 成功**的引擎，不是「盘上有」：启动扫描只覆盖**开机时就在盘上**的那批
/// ⇒ ⇒ 这一次会话里下载的那枚不在注册表里 ⇒ ⇒ 点名它会
/// 「no engine registered for model xxx」（失败长得像成功：界面显示
/// 「已选」，每轮对话却报没注册）。
///
/// ⚠️ **谁在用** —— 全局默认那一行（DefaultModelCard）与**每一个叶区
/// 覆盖行**（LobeModelOverrideRow）⇒ ⇒ 两处共用这一份 ⇒ ⇒ 不许一处
/// 注册、一处不注册（那一处就是「存得进去、请求必败、界面却说已应用」）。
///
/// ⚠️ **注册名不许猜** —— 引擎名取**端脑自报**的那一份（目录面的
/// engineImpl）⇒ ⇒ 猜错会得端脑的 500「Invalid LLM engine」。
///
/// ⚠️ **失败要说真话**（端脑的原话带出去）—— 注册不上就是「这一枚现在
/// 用不了」，不许换个引擎名糊过去，也不许装成功。
/// ⚠️⚠️ **并且要说对原因**（2026-12-08 那一刀）—— 「引擎没编进这一版
/// 产物」与「内存不够」是**两件事** ⇒ ⇒ 分开说（见
/// [LocalModelRegisterFailureKind]）。
///
/// 返回 false ＝ **没注册成** ⇒ ⇒ 调用方**不许**往下走（不许把一个
/// 点不动的模型存下去）。
Future<bool> ensureLocalModelRegistered(
  BuildContext context,
  WidgetRef ref,
  String modelId,
) async {
  final l10n = AppLocalizations.of(context)!;
  final messenger = ScaffoldMessenger.of(context);
  final client = ref.read(telencephalonClientProvider);

  // ❶ **已经在注册表里的那枚 ⇒ 直接算可用**（不重复注册）。
  // ⚠️⚠️ **重复注册是个坑**（2026-12-03）：neuron 的 register_model 会
  // 往 registered 里**再 push 一条**（注册表没有「已存在就跳过」）⇒ ⇒
  // 重复注册 ＝ 注册表里出现两条同 id ⇒ ⇒ 而且这一面给的 engine 是
  // 大写 Candle ⇒ ⇒ 注册面 LlmImpl::parse 只认**小写**（candle）⇒ ⇒
  // 拿它去注册 ＝ 500「Invalid LLM engine」⇒ ⇒ **已注册的模型会因此
  // 选不中**。
  var registered = const <NeuronRegisteredModel>[];
  try {
    registered = await client.neuronRegisteredLlmModels();
  } catch (e) {
    // 读不到已注册面 ⇒ 往下走（目录面 + 注册面那一支）。
  }
  var catalog = const <NeuronCatalogEntry>[];
  try {
    catalog = await client.neuronCatalog();
  } catch (_) {
    catalog = const [];
  }
  final plan = planLocalModelRegistration(
    modelId: modelId,
    registered: registered,
    catalog: catalog,
  );
  // ⚠️ **已注册 ⇒ 直接可用**（不碰注册面）。
  if (plan.alreadyRegistered) return true;

  // ❷ ⚠️⚠️ **目录面已经据实说「这一档不能服务」⇒ ⇒ 先拒绝、说原因**
  // （2026-12-08「WeVisOne 注册失败」那一刀）——
  // 真机读数：那一枚的 `engine_impl=mistralrs`，而移动端产物里**没有**
  // 那一族引擎 ⇒ ⇒ 目录面 `supported: false` ⇒ ⇒ 撞注册面只会得
  // 500「unknown LlmImpl: mistralrs」⇒ ⇒ **不许让用户去撞**
  // ⇒ ⇒ 直接把**目录面的原话**带出去。
  if (plan.isRefusedByCatalog) {
    ErrorReporter.notifyMessenger(
      messenger,
      tag: 'local_model_registration',
      message: localModelRegisterFailureMessage(
        l10n,
        modelId,
        plan.engine.isEmpty ? '?' : plan.engine,
        LocalModelRegisterFailureKind.engineNotBuilt,
        plan.unsupportedReason ?? '',
      ),
    );
    return false;
  }

  // ❸ **盘上有、还没注册的那枚** ⇒ 注册它（引擎名取**目录面自报**的
  // engineImpl —— 那是真名，如 candle）⇒ ⇒ 选完就能用，不必等重启。
  final engine = plan.engine;
  if (engine.isEmpty) {
    ErrorReporter.notifyMessenger(
      messenger,
      tag: 'local_model_registration',
      message: localModelRegisterFailureMessage(
        l10n,
        modelId,
        '?',
        LocalModelRegisterFailureKind.unknown,
        'the model catalog did not report an engine for this model',
      ),
    );
    return false;
  }
  try {
    await client.neuronRegisterModel(
      capability: 'llm',
      modelId: modelId,
      engine: engine,
    );
    // 注册成功 ⇒ 作废已注册面缓存（下次读是新的）。
    ref.invalidate(brainLocalChatOptionsProvider);
    return true;
  } catch (e) {
    // ⚠️⚠️ **失败要说真话、并且说对原因**（2026-12-08 那一刀）——
    // 端脑的原话（那一层 JSON 里的 `error`）带出去 ⇒ ⇒ 界面不再把
    // 「这一族引擎没编进这一版产物」说成「内存装不下」。
    final reason = extractRegisterFailureReason(e);
    ErrorReporter.notifyMessenger(
      messenger,
      tag: 'local_model_registration',
      message: localModelRegisterFailureMessage(
        l10n,
        modelId,
        engine,
        classifyRegisterFailure(reason.isEmpty ? e.toString() : reason),
        reason,
      ),
      error: e,
    );
    return false;
  }
}
