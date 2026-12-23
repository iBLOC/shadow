/// **内置模型清单** —— 随包走的那几件，客户端**唯一**知道「APK 里带了什
/// 么」的那一份。
/// ============================================================================
///
/// ## 它是什么
///
/// 「本地模型」页那个**「内置」分区**的数据源 —— 随 APK 走的那几件权重
/// （声纹 / VAD / 关键词唤醒）⇒ ⇒ **看得见**、**带「内置」标识**、
/// **删除入口关闭**、**默认生效**（用户没下替代品时用它）。
///
/// ## ⚠️ 为什么**它**知道、neuron 不知道
///
/// 清单面（neuron 的 `GET /v1/models`）答的是「**引擎**目录里有哪几个
/// 模型」⇒ ⇒ 那张表里的每一行都**对应一个引擎槽**（llm / asr / tts /
/// vad / …）⇒ ⇒ **声纹（speaker-embedding）与关键词唤醒（kws）根本不是
/// 引擎槽** ⇒ ⇒ 它们**永远不会**出现在清单面里 ⇒ ⇒ 「随包内置」这件事
/// **只有客户端自己知道**（APK 里带了什么，只有客户端知道）。
///
/// ⇒ ⇒ 所以这张表不是「客户端自造的第二份词表」—— 它答的是**打包**
/// （APK 带了什么），不是**目录**（哪些模型能下）。
///
/// ## ⚠️ 三份事实源，**各管一域**（不许互相顶替）
///
/// ❶ **这份清单**（本文件）—— 语义：id / 能力档 / 落点 / 默认不默认。
/// ❷ **`scripts/neuron-bundled-models.json`**（仓根）—— 发行契约：
///    sha256 ／ 字节数 ／ 许可 ／ 渠道（闸 G17 对账）⇒ ⇒ 「这一份是不是
///    **真的**随包发」由它说了算。
/// ❸ **`BuiltinModels.kt`**（宿主）—— 拷贝那一格：assets → filesDir
///    （保路径）⇒ ⇒ 「**装没装上**」由它说了算。
///
/// ⇒ ⇒ 三份会漂 ⇒ ⇒ `scripts/check-mobile-builtin-models.mjs` **逐条对账**
/// ⇒ ⇒ 漂了当场红（不许静悄悄漂）。
///
/// ## ⚠️ **KWS（关键词唤醒）那一格的口径**（2026-12-23）
///
/// ⚠️ **KWS 不在发行契约里**（`neuron-bundled-models.json` 没有它 ⇒ ⇒
/// 没有 sha256 ／ 许可 ／ 渠道登记）⇒ ⇒ 也**不在宿主那份拷贝清单**里
/// （`BuiltinModels.ASSETS` 只有声纹 ＋ VAD）⇒ ⇒
/// ⇒ ⇒ **它随包但不落地**（assets 里那 5 件不会进 filesDir）⇒ ⇒
/// ⇒ ⇒ 也**没有读者**（neuron 侧明确「不单开 KWS 槽」）。
///
/// ⇒ ⇒ 所以它在这一格里是**「内置 · 随包未启用」** —— **看得见**（用户要
/// 的「看得见内置」）、**不可删**、但**不许**说成「默认生效」（那才是
/// 失败长得像成功）⇒ ⇒ 也不许上可下载面。
library;

import 'dart:io';

import 'package:path_provider/path_provider.dart';

/// **随包内置**的一枚模型。
class BuiltinModel {
  /// **脑面目录 id 的形状**（`<引擎段>/<名字>`）—— 与 neuron 目录面
  /// 逐字同形 ⇒ ⇒ 能与目录面那一行对上（同一枚不许画两遍）。
  final String id;

  /// **能力档**（`vad` / `speaker-embedding` / `kws`）—— 大脑的词表
  /// 里那一档（见 [catalogCapabilityLabel]）。
  final String capability;

  /// **字节数**（随包那一份多大）—— null ＝ 清单没写（不编）。
  final int? bytes;

  /// **APK assets 里的路径**（相对 assets 根）—— 这一份**在包里的位置**。
  final String assetPath;

  /// **落点**（相对模型根 `filesDir/models`）—— 与
  /// [BuiltinModelPaths.relativeToModelRoot] 逐字同口径（保路径）。
  final String installedPath;

  /// **宿主会不会把它拷到 filesDir**（保路径）—— false ⇒ ⇒ **它永远不
  /// 落地**（⇒ ⇒ 「随包未启用」那一档）。
  final bool copiedByHost;

  /// **它是不是这一档的默认实现**（用户没下替代品时用它）。
  ///
  /// ⚠️ **只对「有读者」的那一档为真** —— 关键词唤醒那一档在大脑侧
  /// **没有槽**（neuron `src/vad/mod.rs:23` 逐字：「不单开」）⇒ ⇒
  /// ⇒ 它**不能**被说成「默认生效」⇒ ⇒ 这里给 false。
  final bool defaultForCapability;

  const BuiltinModel({
    required this.id,
    required this.capability,
    required this.assetPath,
    required this.installedPath,
    this.bytes,
    this.copiedByHost = true,
    this.defaultForCapability = false,
  });

  /// **裸名 id**（去掉引擎段那一截）—— 与目录面 [NeuronCatalogEntry.modelId]
  /// 同一把尺（引擎段词表见 `neuron_model_id.dart`）。
  String get bareId {
    final slash = id.indexOf('/');
    if (slash < 0) return id;
    return id.substring(slash + 1);
  }
}

/// **随包内置清单** —— 三件。
///
/// ⚠️ **字节数逐字取自 `scripts/neuron-bundled-models.json`**（发行契约
/// 钉的那个数）⇒ ⇒ 不许在这里另算。
const List<BuiltinModel> kBuiltinModels = <BuiltinModel>[
  // ── VAD（语音活动检测）—— Silero VAD，1.8 MB ─────────────────────────
  //
  // ⚠️ **随包那一份是「零配置」的那一份**：宿主在**大脑起来之前**把它拷到
  //    `filesDir/models/vad/silero-vad/`（落点与 neuron 的加载面／登记面
  //    同一个口径）⇒ ⇒ 用户装完就有 VAD，不必先下载。
  BuiltinModel(
    id: 'vad/silero-vad',
    capability: 'vad',
    bytes: 1807522,
    assetPath: 'models/vad/silero-vad/silero_vad.onnx',
    installedPath: 'vad/silero-vad/silero_vad.onnx',
    copiedByHost: true,
    // ⚠️ 这一档**有读者**（大脑的真服务面）⇒ ⇒ 默认生效这一格给 true。
    defaultForCapability: true,
  ),
  // ── 声纹（说话人嵌入）—— CAM++，28.3 MB ───────────────────────────────
  //
  // ⚠️ **声纹不是引擎档** ⇒ ⇒ 它永远不会出现在 neuron 的目录面里
  //    ⇒ ⇒ 「本地模型」页要看得见它，只能靠这一格。
  BuiltinModel(
    id: 'speaker-embedding/campplus',
    capability: 'speaker-embedding',
    bytes: 28303423,
    assetPath: 'models/campplus.onnx',
    installedPath: 'campplus.onnx',
    copiedByHost: true,
    defaultForCapability: true,
  ),
  // ── 关键词唤醒（KWS）—— sherpa-onnx zipformer，5 件 ───────────────────
  //
  // ⚠️ **这一格与前两格不同**（2026-12-23 取证）：
  //    ❶ 不在发行契约里（`neuron-bundled-models.json` 没有它）⇒ ⇒
  //       **没有 sha256 ／ 许可 ／ 渠道登记** ⇒ ⇒ 许可结论**待另一把刀**
  //       （本刀不动它）。
  //    ❷ 不在宿主那份拷贝清单里（`BuiltinModels.ASSETS`）⇒ ⇒
  //       **宿主不拷它** ⇒ ⇒ 它**永远不落地**（installed 恒为 false）。
  //    ❸ 大脑侧**没有 KWS 槽**（neuron `src/vad/mod.rs:23`）⇒ ⇒
  //       **没有读者** ⇒ ⇒ 不许说成「默认生效」。
  //    ⇒ ⇒ 它在这一格里的身份是「**内置 · 随包未启用**」：看得见、不可删、
  //       **不上可下载面**（许可未清之前）。
  BuiltinModel(
    id: 'kws/sherpa-onnx-kws-zipformer-wenetspeech-3.3M-2024-01-01',
    capability: 'kws',
    bytes: 5055993,
    assetPath:
        'models/kws/sherpa-onnx-kws-zipformer-wenetspeech-3.3M-2024-01-01',
    installedPath:
        'kws/sherpa-onnx-kws-zipformer-wenetspeech-3.3M-2024-01-01',
    copiedByHost: false,
    defaultForCapability: false,
  ),
];

/// **这一枚是不是内置**（按目录面 id 逐字比）。
///
/// ⚠️ **判据是「id 逐字相等」** —— 不许拿裸名比（`vad/silero-vad` 与
/// `silero-vad` 是同一枚，但目录面给的是带引擎段的那一份）。
bool isBuiltinModelId(String id) {
  final t = id.trim();
  for (final m in kBuiltinModels) {
    if (m.id == t) return true;
  }
  return false;
}

/// **这一枚内置项的清单条目**（没有 ⇒ null）。
BuiltinModel? builtinModelById(String id) {
  final t = id.trim();
  for (final m in kBuiltinModels) {
    if (m.id == t) return m;
  }
  return null;
}

/// **这一档的内置项**（一个能力档至多一件内置 ⇒ ⇒ 取第一件）。
BuiltinModel? builtinModelForCapability(String capability) {
  final c = capability.trim().toLowerCase();
  if (c.isEmpty) return null;
  for (final m in kBuiltinModels) {
    if (m.capability == c) return m;
  }
  return null;
}

/// **这一档的能力词** —— 内置项覆盖的那几档（用于界面判「这一档能不能被
/// 替代」）。
Set<String> get builtinCapabilityWords =>
    {for (final m in kBuiltinModels) m.capability};

/// **内置项的落点清单**（相对模型根）—— 宿主拷贝那一格要落的地方。
List<String> get builtinInstalledPaths =>
    [for (final m in kBuiltinModels) m.installedPath];

/// **内置项的**已装**判读** —— 宿主拷贝的那几件，落点文件在不在。
///
/// ⚠️ **读不到盘 ⇒ 判「没装」是不许的** —— 那会把「读不到」说成
/// 「没有」⇒ ⇒ 所以**读不到 ⇒ 一律当没装**（界面会标「未启用」，
/// 用户看得见真相；反过来把没装的说成装了才是假话）。
///
/// ⚠️ **模型根** = `filesDir/models` —— path_provider 的
/// `getApplicationSupportDirectory()` 在 Android 上映射的就是
/// `context.filesDir`（与宿主（Kotlin）读的是同一处，依据见
/// `lib/services/ziti_config_service.dart` 的同一段说明）。
class BuiltinModelInventory {
  /// **模型根**（`filesDir/models`）—— 可注入（判据不许碰真机）。
  final Future<Directory> Function() modelsRoot;

  const BuiltinModelInventory({required this.modelsRoot});

  /// **默认那个** —— 真机上的口径（filesDir/models）。
  static BuiltinModelInventory defaultInventory() => BuiltinModelInventory(
        modelsRoot: () async {
          final base = await getApplicationSupportDirectory();
          return Directory('${base.path}${Platform.pathSeparator}models');
        },
      );

  /// **已装的那几件** —— 落点文件真的在的那些。
  ///
  /// ⚠️ **逐件判**（不是「目录在就算」）—— 半截（`.part` 暂存件）不算。
  Future<List<BuiltinModel>> installedModels() async {
    final out = <BuiltinModel>[];
    Directory root;
    try {
      root = await modelsRoot();
    } catch (_) {
      return out;
    }
    for (final m in kBuiltinModels) {
      if (!m.copiedByHost) continue;
      final f = File(
        '${root.path}${Platform.pathSeparator}${m.installedPath}',
      );
      try {
        if (!f.existsSync()) continue;
        if (f.lengthSync() <= 0) continue;
        out.add(m);
      } catch (_) {
        // ⚠️ **读不到 ⇒ 不算装上**（不许猜）。
        continue;
      }
    }
    return out;
  }
}

/// **这一档的「当前实现」是谁** —— 大脑面那份默认模型说了算。
///
/// ⚠️ **读不到 ⇒ 内置那一件兜底**（不是「没有当前实现」）—— 内置件**永远
/// 在** ⇒ ⇒ 「没配过」与「配的不是内置」是两件事。
///
/// ⚠️ **口径**：大脑面的 `defaults` 表是**能力档 ⇒ 裸名 id** ⇒ ⇒ 这里
/// 逐字比**裸名**（`silero-vad`），不拿带引擎段的那一份比。
String? builtinCurrentImplementationId(
  String capability,
  Map<String, String> brainDefaults,
  List<BuiltinModel> installed,
) {
  final c = capability.trim().toLowerCase();
  if (c.isEmpty) return null;
  final configured = (brainDefaults[c] ?? '').trim();
  if (configured.isNotEmpty) return configured;
  for (final m in installed) {
    if (m.capability == c) return m.bareId;
  }
  return null;
}
