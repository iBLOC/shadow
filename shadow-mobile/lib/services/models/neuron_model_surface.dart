/// **neuron 模型面** —— 移动端客户端**唯一**的模型面词汇表。
/// ============================================================================
///
/// ## 它是什么
///
/// 「客户端不再自带静态清单、不再自己实现下载器／删除器」那一刀（2026-12-18）
/// ⇒ ⇒ 移动端要跟 neuron 说话 ⇒ ⇒ 就得有一层**共用的话**：
///
///   · **支持面**（`GET /v1/models/supported`）—— 引擎当前真能跑的模型
///     （含「支持但没有一键下载的办法」与「明确不支持」那两族）。
///   · **可得面**（`GET /v1/models/available`）—— 此刻真能下载或已经就绪
///     的条目。
///   · **源清单面**（`GET /v1/models/sources`）—— 候选源（按优先级排 ＝
///     回退顺序）＋ 各自的 sha256。
///   · **失败分型**（`failure_kind`）—— `insufficient_disk_space` /
///     `network` / `verification` / `source_unavailable` / `other`。
///   · **删除回执**（`outcome`）—— `deleted` / `not_installed` /
///     `partial`。
///
/// ## ⚠️ 与桌面端**逐字同源**
///
/// `shadow-desktop/src/lib/neuronModelSurface.ts` 与本文件是**同一组词、
/// 同一套判读** ⇒ ⇒ 两端不许各判各的（一端说「空间不够」、另一端说
/// 「失败」⇒ ⇒ 用户在手机上和桌面上看到的是两件事）。
///
/// ## ⚠️ 这里**不许**碰网络
///
/// 纯函数 ⇒ ⇒ 可单测 ⇒ ⇒ 闸的探针喂合成夹具就行（不用起大脑）。
/// 真正发请求的那一层在 `services/encephalon/encephalon_client.dart`。
library;

import '../../generated/l10n/app_localizations.dart';
// ⚠️ **类型声明区在 client 那一侧**（施工单 M1）—— 这一面的形状
//    （`NeuronCategoryFace` 与它的两根轴）宣告在
//    `services/encephalon/encephalon_client.dart`（接口层）⇒ ⇒ 本文件
//    只留**判读**（查表、判档、判分类、判理由）⇒ ⇒ 两端同一套判读。
import '../encephalon/encephalon_client.dart';

/// neuron's 失败分型（`src/models/job.rs` 的 `FailureKind`，serde
/// snake_case）。
const List<String> kNeuronFailureKinds = <String>[
  'insufficient_disk_space',
  'network',
  'verification',
  'source_unavailable',
  'other',
];

/// **失败分型 ⇒ 人话**。
///
/// ⚠️ **未知分型不许吞** —— 返回**原词**（neuron 将来加了新分型，客户端
/// 不会把它悄悄说成「其他」）⇒ ⇒ 分型这一格永远说得清。
/// ⚠️ **空 ＝ 服务端没分型** —— 返回空串（不是「其他」：没分型与「其他」
/// 是两件事）。
String neuronFailureKindLabel(AppLocalizations l10n, String? kind) {
  switch ((kind ?? '').trim()) {
    case 'insufficient_disk_space':
      return l10n.neuronFailureInsufficientDiskSpace;
    case 'network':
      return l10n.neuronFailureNetwork;
    case 'verification':
      return l10n.neuronFailureVerification;
    case 'source_unavailable':
      return l10n.neuronFailureSourceUnavailable;
    case 'other':
      return l10n.neuronFailureOther;
    case '':
      return '';
    default:
      return (kind ?? '').trim();
  }
}

/// **删除回执 ⇒ 人话**。
///
/// ⚠️ **`not_installed` ＝ 幂等成功**（服务端原话：「本来就没装」不是
/// 错误）⇒ ⇒ 界面必须**说成功**（说成失败 ⇒ ⇒ 用户以为要重试 ⇒ ⇒
/// 重试也是同一个结果 ⇒ ⇒ 用户永远删不掉）。
/// ⚠️ **`partial` ＝ 部分删掉**（服务端回 500）⇒ ⇒ 界面要**说清楚**，
/// 不许说成「删掉了」。
String neuronRemovalOutcomeLabel(AppLocalizations l10n, String? outcome) {
  switch ((outcome ?? '').trim()) {
    case 'deleted':
      return l10n.neuronRemovalDeleted;
    case 'not_installed':
      return l10n.neuronRemovalNotInstalled;
    case 'partial':
      return l10n.neuronRemovalPartial;
    case '':
      return '';
    default:
      return (outcome ?? '').trim();
  }
}

/// **能力档词表** —— 从 neuron's 支持面／可得面派生。
///
/// ⚠️ **停用（新界面不许拿它派生档位）**（施工单 M2）⇒ ⇒ 档位**只**来自
/// neuron's 的类型面（`neuronLocalTypeIds`）⇒ ⇒ 本函数**不再是**任何
/// 界面的档位来源 ⇒ ⇒ 留着它只有一个理由：**旧大脑兜底**（那一台还没有
/// `/v1/models/categories`）—— 那一档也不许由它**派生**（派生＝客户端
/// 自造词表）。
///
/// ⚠️ **它为什么危险** —— 支持面里「明确不支持」那几行的 `capabilities`
/// 写的是 `engine_impl`（`cloud` / `mistralrs`）⇒ ⇒ 谁拿它当档位词，谁就
/// 会长出一档「Cloud」（点进去还是空的）。
List<String> neuronCapabilityWords(Iterable<Map<String, dynamic>> entries) {
  final out = <String>[];
  for (final e in entries) {
    final caps = (e['capabilities'] as List?)?.whereType<String>() ?? const [];
    for (final raw in <String>[...caps, (e['engine'] as String? ?? '')]) {
      final c = raw.trim().toLowerCase();
      if (c.isEmpty) continue;
      if (!out.contains(c)) out.add(c);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// 类型/分类面（neuron `GET /v1/models/categories`）
// ---------------------------------------------------------------------------

/// **本地模型页的档位** —— **只**取 local 的那些类型，顺序＝neuron 给的
/// 顺序（不重排）⇒ ⇒ 两端看起来一样。
///
/// ⚠️ **读不到面 ⇒ 空列表**（不是「兜底一档 llm」）—— 兜底那一档等于
/// 客户端自己又造了一份词表 ⇒ ⇒ 「读不到」要**说真话**。
List<String> neuronLocalTypeIds(NeuronCategoryFace? face) {
  if (face == null) return const <String>[];
  return face.types
      .where((t) => t.local)
      .map((t) => t.id)
      .toList(growable: false);
}

/// **这一枚属于哪一档** —— **只**查 neuron's 的查找表（`model_types`）。
///
/// ⚠️ **这里原来还有一条「按条目字面兜底」的派生**（拿 `capabilities` ／
/// `engine` 逐字去查类型面的词表）—— 2026-12-19「按施工单对齐」那一刀
/// **删掉了它** ⇒ ⇒ 理由：施工单 M4 明写「类型**只**来自 `model_types`
/// 查找表」，而那条派生仍然让**客户端**去判「这个词算不算类型」⇒ ⇒
/// `cloud`／`mistralrs` 这种 `engine_impl` 只要哪天被写进类型轴就会重新
/// 长出一档 ⇒ ⇒ 类型词**只**由 neuron 说了算。
///
/// ⚠️ **面里没有它 ⇒ 空串**（不是「归到某一档」）—— 「不知道」与「属于
/// 某一档」是两件事 ⇒ ⇒ 界面要说「neuron 没给类型」。
String neuronTypeOf(
  NeuronCategoryFace? face,
  String id,
) {
  if (face == null) return '';
  return (face.modelTypes[id] ?? '').trim();
}

/// **这一枚的类型词**（界面那一行用）—— 类型面给的那**一个**。
///
/// ⚠️ **有类型面却没给 ⇒ 空**（不许拿条目自带的 `capabilities` 顶）——
/// 那一格里可能写着 `engine_impl`（`cloud`／`mistralrs`）⇒ ⇒ 顶上去
/// 就是把实现名说成类型 ⇒ ⇒ 空着比说错好。
/// ⚠️ **没有类型面 ⇒ 退回条目自带的那些词**（老大脑没这一面 ⇒ ⇒ 界面
/// 照旧有点东西看，但**上面有提示**说类型面读不到 ⇒ ⇒ 不算「静悄悄换
/// 口径」）—— ⚠️ **这一格只是显示兜底**：它**不许**拿去**派生档位**
/// （分档在类型面读不到时按 `engine` 走旧口径，见下载抽屉）。
List<String> neuronTypeWords(
  NeuronCategoryFace? face,
  String id, {
  List<String> capabilities = const <String>[],
}) {
  final typeId = neuronTypeOf(face, id);
  if (typeId.isNotEmpty) return <String>[typeId];
  if (face != null) return const <String>[];
  return capabilities;
}

/// **分类轴上那一族**（按 id 查）—— 查不到就是 null。
///
/// ⚠️ **`local` 是 true 还是 false 由 neuron 说** ⇒ ⇒ 客户端不许自己判
/// 「这一族算不算本地模型」（判错了＝「仅云端 API」那一族会被塞进本地
/// 档位栏）。
NeuronCategory? neuronCategoryById(
  NeuronCategoryFace? face,
  String id,
) {
  if (face == null) return null;
  for (final c in face.categories) {
    if (c.id == id) return c;
  }
  return null;
}

/// **这一枚落在哪一分类** ＋ neuron's 的原话理由。
///
/// ⚠️ **面里没有它 ⇒ null**（不是「归到某一类」）—— 「不知道」与「属于
/// 某一类」是两件事 ⇒ ⇒ 界面要说「neuron 没给分类」。
NeuronModelCategoryEntry? neuronCategoryOf(
  NeuronCategoryFace? face,
  String id,
) {
  if (face == null) return null;
  return face.modelCategories[id];
}

/// **分类 ⇒ 用户语言** —— 客户端只补**显示名**；分类的**取值域**来自
/// neuron（这一面没有的分类 ⇒ 原词透出，不许静悄悄消失）。
String neuronCategoryLabel(AppLocalizations l10n, String? category) {
  switch ((category ?? '').trim()) {
    case 'local_ready':
      return l10n.neuronCategoryLocalReady;
    case 'local_downloadable':
      return l10n.neuronCategoryLocalDownloadable;
    case 'local_runtime_only':
      return l10n.neuronCategoryRuntimeOnly;
    case 'cloud_only':
      return l10n.neuronCategoryCloudOnly;
    case 'hardware_insufficient':
      return l10n.neuronCategoryHardwareInsufficient;
    case 'architecture_unsupported':
      return l10n.neuronCategoryArchitectureUnsupported;
    default:
      return (category ?? '').trim();
  }
}

/// **不可用那一格的名字** —— 分类面说了算（客户端不自己编一句）。
String neuronUnavailableBadge(
  AppLocalizations l10n,
  NeuronCategoryFace? face, {
  required String id,
  bool? supported,
}) {
  final c = neuronCategoryOf(face, id);
  if (c != null && c.category.isNotEmpty) {
    return neuronCategoryLabel(l10n, c.category);
  }
  // ⚠️ **没有分类面 ⇒ 退回旧的那一格**（说真话，不装模作样）。
  return supported == false
      ? l10n.neuronUnavailableUnsupported
      : l10n.neuronUnavailableRuntimeOnly;
}

/// **「为什么下不了」那一句话** —— 优先用分类面给的**原话**，没有才退回
/// 条目自己那一句（支持面给的原因），再没有才说「neuron 没给原因」。
String neuronUnavailableReasonFor(
  AppLocalizations l10n,
  NeuronCategoryFace? face, {
  required String id,
  String? fallbackReason,
}) {
  final c = neuronCategoryOf(face, id);
  final fromFace = (c?.reason ?? '').trim();
  if (fromFace.isNotEmpty) return fromFace;
  final fallback = (fallbackReason ?? '').trim();
  if (fallback.isNotEmpty) return fallback;
  return l10n.neuronUnavailableUnknown;
}
