import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../providers/brain_model_source_provider.dart';
import '../../providers/telencephalon_provider.dart';
import '../../services/error_reporter.dart';
import '../../services/telencephalon/telencephalon_client.dart';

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

  const LocalModelRegistrationPlan({
    required this.alreadyRegistered,
    required this.engine,
  });

  /// 这一枚现在就能用吗（已注册 ⇒ 能；否则得先注册成功）。
  bool get usable => alreadyRegistered || engine.isNotEmpty;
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
  for (final entry in catalog) {
    if (entry.modelId == modelId && entry.engineImpl.isNotEmpty) {
      engine = entry.engineImpl;
      break;
    }
  }
  return LocalModelRegistrationPlan(
    alreadyRegistered: false,
    engine: engine,
  );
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

  // ❷ **盘上有、还没注册的那枚** ⇒ 注册它（引擎名取**目录面自报**的
  // engineImpl —— 那是真名，如 candle）⇒ ⇒ 选完就能用，不必等重启。
  final engine = plan.engine;
  if (engine.isEmpty) {
    ErrorReporter.notifyMessenger(
      messenger,
      tag: 'local_model_registration',
      message: l10n.brainLocalModelRegisterFailed(modelId),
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
    ErrorReporter.notifyMessenger(
      messenger,
      tag: 'local_model_registration',
      message: l10n.brainLocalModelRegisterFailed(modelId),
      error: e,
    );
    return false;
  }
}
