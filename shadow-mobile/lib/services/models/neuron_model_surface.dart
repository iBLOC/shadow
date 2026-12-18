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
/// ⚠️ **客户端不许自己写一份档表** —— neuron's `EngineType` 有 **11 档**
/// （llm / tts / asr / rerank / embedding / vision / decision / ocr /
/// imagegen / vad / music）⇒ ⇒ 写死一份 ⇒ ⇒ **另外几档被客户端藏起来了**
/// ⇒ ⇒ 用户根本看不见那些模型存在。
///
/// ⚠️ **顺序＝neuron 给的顺序**（不重排）⇒ ⇒ 界面与 neuron's 的面同一
/// 顺序 ⇒ ⇒ 两端看起来一样。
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
