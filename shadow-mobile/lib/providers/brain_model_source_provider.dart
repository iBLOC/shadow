import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../services/database/app_settings.dart';
import '../services/telencephalon/telencephalon_client.dart';
import '../tts_engine.dart';
import 'telencephalon_provider.dart';

/// 大脑供应商目录里的一条**可对话**选项。
///
/// ⚠️ **这是大脑侧数据的读视图，不是本地副本**（2026-11-06「大脑是唯一
/// 数据源」刀）：供应商与 key 都住在端脑的 ProviderStore 里，客户端只在
/// 要展示 / 下发路由时读一份**轻量视图**（id + 地址 + 模型 id），
/// **不带 key** —— 供应商材料不出大脑。
class BrainModelOption {
  /// 供应商 id（大脑目录里的 key —— 路由 payload 的 `providers[].id`，
  /// 端脑按它解析 api key）。
  final String id;

  /// **供应商名**（历史字段——叶区覆盖等旧面在用）。
  ///
  /// ⚠️ 2026-12-03 候选升到**模型级**之后，下拉里给人看的名字用
  /// [displayName]（供应商名 · 模型名）；裸的 [name] 只剩旧面在用。
  final String name;

  /// 这枚模型的显示名（大脑目录 `models[].name`）。
  final String? modelName;

  /// 下拉里给人看的那一行：`供应商名 · 模型名`。
  ///
  /// ⚠️ 同一枚模型 id 可以出现在两家供应商下（同 id 不同上游）⇒ ⇒
  /// 只显示模型名分不清是哪一家的 ⇒ ⇒ 供应商名必须带上。
  String get displayName {
    final model = (modelName ?? '').trim();
    final provider = name.trim();
    if (model.isEmpty) return provider;
    return provider.isEmpty ? model : '$provider · $model';
  }

  /// 上游模型 id（供应商**选中**的那条 —— neuron 侧的注册名，也是叶区
  /// 请求时用的名字）。
  final String model;

  final String baseUrl;

  /// 大脑目录给这条模型的能力标注（llm / vision / tts …；null = 目录
  /// 没给 —— 按文本处理，与旧链路「type 缺省 = text」一致）。
  final String? capability;

  /// **输入模态**（text / image / audio / video / pdf）—— 端脑读面算的。
  ///
  /// ⚠️ **「能不能看图」由它说了算**（2026-11-23）—— 判据**不是**能力档
  /// （`llm`）⇒ ⇒ 官方文档里逐字写着全模态的那一族（MiMo v2.6 …）**全部**
  /// 被能力档说成「纯文本」⇒ ⇒ 用户传图直接 400（失败长得像成功）。
  final List<String> inputModalities;

  /// **这一枚是本地（neuron 盘上的权重）**吗？
  ///
  /// ⚠️ 本地那一档与云端**不是一回事**：云端模型由端脑注册成**远端引擎**
  ///（`providers` 那一列 ⇒ `register_remote_llm`）⇒ ⇒ 本地模型**绝不能**
  /// 进那一列（会打成大脑自调用）⇒ ⇒ 本地只走 `default_model` /
  /// `lobe_models`（叶区请求时用的模型 id ＝ neuron 注册表里的名字）。
  final bool isLocal;

  /// **这一枚此刻在 neuron 注册表里**吗？（只对本地那一族有意义）
  ///
  /// ⚠️ **为什么单独标**：本地候选 = 「已注册 ❶」∪「盘上有、还没注册
  /// ❷」⇒ ⇒ ❷ 那一批**点名不了**（注册只在用户**显式选中**时由注册面
  /// 补，注册面没补 ⇒ 请求必败）⇒ ⇒ 旧存值归一化成哪一枚时**只能取
  /// ❶**（真正点得动的那一枚）。
  ///
  /// ⚠️ 云端那一族这一格**没有意义**（云端引擎由端脑注册，不由这个）。
  final bool isRegistered;

  /// **模型形态**（llm / vlm / slm / vslm）—— **端脑算的**（单一真源在
  /// synapse 的 `providers::model_class`）。
  ///
  /// ⚠️ **客户端不许自己再推一遍** ⇒ ⇒ 两端各推一遍 ⇒ ⇒ 两份真相 ⇒ ⇒ 必漂。
  /// ⚠️ 没有它 ＝ **端脑还没给**（旧端脑）⇒ ⇒ 退回「模态 → 能力档」那一层。
  final String? modelClass;

  /// ⚠️⚠️ **内存账本判读**（2026-12-05「选得进 ≠ 跑得动」刀）—— **真**＝
  /// 大脑的账本判了「这台机器装不下」（required/budget 与运行时真拒的
  /// 同一个数同源）⇒ ⇒ 下拉里**置灰**，选中也会被端脑拒（400
  /// model_too_large）。**null/false ＝ 判不了或装得下** ⇒ ⇒ 不许置灰
  /// （「不判」≠「判成装不下」）。
  final bool? memoryBlocked;

  /// 置灰那一行的说明原话（「需要 ~13.1 GB，本机预算 12.9 GB」）。
  final String? memoryNote;

  const BrainModelOption({
    required this.id,
    required this.name,
    this.modelName,
    required this.model,
    required this.baseUrl,
    this.capability,
    this.inputModalities = const [],
    this.modelClass,
    this.isLocal = false,
    this.isRegistered = false,
    this.memoryBlocked = false,
    this.memoryNote,
  });

  /// 分组（用户语言：文本模型 / 视觉模型）。null = 不能当对话上游。
  ModelChatCategory? get chatCategory =>
      chatCategoryOf(capability, inputModalities, modelClass);
}

/// 大脑的模型来源（**单个**取值）。
///
/// 端脑的叶区是按**模型 id** 去请求 neuron 的 OpenAI 面的，所以「大脑用
/// 哪个上游」这件事有两面：
/// - **本地 neuron 权重** —— 不指定模型 id，叶区自己从 neuron 的本地
///   模型目录里挑一个（`llm/` 前缀的可用模型）；
/// - **云端供应商** —— 注册一条远端引擎，叶区改用那个模型 id 去请求。
///
/// **远端引擎只能在启动时确定**（Rust 侧 `encephalon_mobile_set_llm_provider`
/// 写的是全局槽位，`boot` 时读一次）⇒ 换来源必须**重启大脑**。
class BrainModelSource {
  /// 「本地 neuron 权重」。
  static const String local = 'local';

  /// 云端供应商前缀，后面跟**供应商 id**：`cloud:deepseek`；
  /// 带模型段时再接 [cloudModelSep] ＋ 上游模型 id：
  /// `cloud:deepseek|deepseek-chat`（2026-12-03 模型级默认刀）。
  static const String cloudPrefix = 'cloud:';

  /// **供应商段与模型段的分隔符**。
  ///
  /// ⚠️ 为什么是 `|` 不是 `/` —— 上游模型 id 经常自带 `/`
  /// （HF / OpenRouter 形状 `Qwen/Qwen2.5-7B`）⇒ ⇒ 拿 `/` 分割会把
  /// 模型 id 劈成两半。`|` 在供应商 id 与模型 id 里都不出现。
  static const String cloudModelSep = '|';

  /// 本地（neuron 权重）来源前缀：`local:<模型 id>`。
  ///
  /// ⚠️ **与 [local] 的区别** —— [local]（`local` 裸串）＝「本地权重，
  /// **不点名哪一枚**」⇒ ⇒ 由大脑自己挑（叶区去 `/v1/models` 里翻一个
  /// `llm/` 前缀的可用模型）⇒ ⇒ 那是**笼统**的一格 ⇒ ⇒ 用户挑不了具体
  /// 那一枚（2026-12-03「本地也要按枚选」刀）。
  ///
  /// ⚠️ **本地 id 不许进路由负载的 `providers`** —— 那一列会被端脑
  /// `register_remote_llm` 注册成**远端引擎**（打成大脑自调用）⇒ ⇒
  /// 本地 id 只走 `default_model` / `lobe_models`（那两列是**叶区请求
  /// 时用的模型 id**，本地权重那一枚正是 neuron 注册表里的名字）。
  static const String localPrefix = 'local:';

  /// 持久化用的设置键 —— **老键**（只有一个全局来源）。
  ///
  /// 保留是为了**读旧数据**（迁移）与**写旧数据**（老版本 App 读得到）。
  static const String settingKey = 'brain_model_source';

  /// 持久化用的设置键 —— **新键**（整份路由）。
  static const String routingSettingKey = 'brain_model_routing';

  /// 原始取值。**null = 用户还没选过** ⇒ 自动（见 [resolve]）。
  final String? raw;

  const BrainModelSource(this.raw);

  /// 用户还没选过。
  const BrainModelSource.auto() : raw = null;

  /// 本地 neuron 权重。
  static const BrainModelSource localSource = BrainModelSource(local);

  /// 某个云端供应商（[providerId] = 大脑目录里的供应商 id）。
  ///
  /// ⚠️ **不带模型段** ⇒ 解析时回退该供应商第一条能对话的模型
  /// （旧格式语义；2026-12-03 之后新写入的选择都带模型段）。
  factory BrainModelSource.cloud(String providerId) =>
      BrainModelSource('$cloudPrefix$providerId');

  /// 某个云端供应商下的**某一枚**模型（模型级默认，2026-12-03）。
  ///
  /// ⚠️ 用户挑的就是这一枚 ⇒ 解析与下发链都**精确匹配**它；
  /// 目录里这枚没了 ⇒ 回落本地（不悄悄换一枚 —— 用户选的就是它）。
  factory BrainModelSource.cloudModel(String providerId, String modelId) =>
      BrainModelSource('$cloudPrefix$providerId$cloudModelSep$modelId');

  /// 本地（neuron 权重）里的**某一枚**模型（2026-12-03「本地也要按枚
  /// 选」刀）。
  ///
  /// ⚠️ [modelId] ＝**neuron 注册表里的那个 id**（盘上那份权重的名字，
  /// 形如 `qwen3-0.6b`）⇒ ⇒ 不是目录面的 `llm/<name>` 形状 ——
  /// neuron's `llm_bare_id` 认的是**裸名**（目录面那个 `llm/` 前缀
  /// 只在目录读面出现）。
  factory BrainModelSource.localModel(String modelId) =>
      BrainModelSource('$localPrefix$modelId');

  /// 从持久化的字符串还原。
  factory BrainModelSource.parse(String? raw) => BrainModelSource(raw);

  /// 用户还没选过 ⇒ 自动。
  bool get isAuto => raw == null;

  /// 显式选了本地权重。
  ///
  /// ⚠️ **含 `local:<id>` 那一档**（本地按枚选）—— 那一档也是本地权重，
  /// 只是**点名了哪一枚** ⇒ ⇒ 判「是不是本地」时两档都要算进来。
  bool get isLocal => raw == local || localModel != null;

  /// 显式选了某个云端供应商 —— 返回**大脑目录里的**供应商 id；
  /// 不是云端来源时返回 null。
  ///
  /// ⚠️ **模型段不算在内** —— `cloud:ds|m` 返回 `ds`（`|` 前段）。
  String? get cloudModelId {
    final value = raw;
    if (value == null || !value.startsWith(cloudPrefix)) return null;
    final id = _cloudPart(value);
    return id.isEmpty ? null : id;
  }

  /// 显式选中的**上游模型 id**（模型段；2026-12-03 模型级默认刀）。
  ///
  /// null = 旧格式（`cloud:<pid>`，只有供应商段）⇒ 解析时回退该供应商
  /// 第一条能对话的模型 —— 老版本写下的选择不因为升级而变义。
  String? get cloudModel {
    final value = raw;
    if (value == null || !value.startsWith(cloudPrefix)) return null;
    final sep = value.indexOf(cloudModelSep);
    if (sep < 0) return null;
    final model = value.substring(sep + cloudModelSep.length);
    return model.isEmpty ? null : model;
  }

  /// 显式选中的**本地模型 id**（`local:<id>` 的 id 段）。
  ///
  /// null = 不是「本地某一枚」这一档（要么是笼统的 `local`，要么是云端）。
  String? get localModel {
    final value = raw;
    if (value == null || !value.startsWith(localPrefix)) return null;
    final id = value.substring(localPrefix.length).trim();
    return id.isEmpty ? null : id;
  }

  /// `cloud:` 前缀之后、[cloudModelSep] 之前的**供应商段**。
  static String _cloudPart(String value) {
    final rest = value.substring(cloudPrefix.length);
    final sep = rest.indexOf(cloudModelSep);
    return sep < 0 ? rest : rest.substring(0, sep);
  }

  /// 解析出「这次启动该用哪个云端供应商」。
  ///
  /// - 显式选了某个云端供应商 → 就是它；
  /// - 显式选了本地权重 → null（不注册远端引擎）；
  /// - **用户还没选过（自动）** → 第一条可对话选项；一条都没有 → null
  ///   （纯本地权重）。
  ///
  /// 「自动」这一档是为了**不破坏既有行为**：以前 App 一起来就用「第一个
  /// 云端供应商」，用户没选过的时候不该突然变成本地权重。
  ///
  /// ⚠️ [options] 是**已过滤**的可对话选项（见 [usableBrainOptions]）——
  /// 这里不再各自判 usable（一个过滤点，页面与下发链共用）。
  static BrainModelOption? resolve(
    BrainModelSource source,
    List<BrainModelOption> options,
  ) {
    // ⚠️ **本地按枚选**（2026-12-03）：`local:<id>` ⇒ 精确匹配那一枚
    // 本地权重 ⇒ 匹配不到 ⇒ 回落本地（不悄悄换一枚 —— 用户选的就是它）。
    final localId = source.localModel;
    if (localId != null) {
      for (final o in options) {
        if (o.isLocal && o.model == localId) return o;
      }
      return null;
    }
    final explicitId = source.cloudModelId;
    if (explicitId != null) {
      final explicitModel = source.cloudModel;
      for (final o in options) {
        if (o.id != explicitId) continue;
        // 带模型段（2026-12-03 后的新选择）⇒ **精确匹配那一枚**；
        // 旧格式（只有供应商段）⇒ 该供应商第一条能对话的模型
        // （= 旧「回退」语义，老版本写下的选择不因升级变义）。
        if (explicitModel == null || o.model == explicitModel) return o;
      }
      // 选的那个供应商被删了 / 选的那枚模型没了 ⇒ 退回本地权重，
      // 而不是悄悄换一个供应商（用户选的就是它）。
      return null;
    }
    // ⚠️ **旧存值（笼统 `local`）⇒ 归一化成「本地候选里的第一枚」** —
    // 那一档在界面上**不再是可选项** ⇒ ⇒ 旧值不许还停在「不点名哪一
    // 枚」⇒ ⇒ 界面显示的那一枚就是下发链算的那一枚（不撒谎）。
    if (source.isLocal) return firstLocalChatOption(options);
    return options.isEmpty ? null : options.first;
  }

  @override
  bool operator ==(Object other) =>
      other is BrainModelSource && other.raw == raw;

  @override
  int get hashCode => raw.hashCode;

  @override
  String toString() => 'BrainModelSource(${raw ?? 'auto'})';
}

/// 大脑的**模型路由**：对话档的全局默认 + 每叶区覆盖。
///
/// 模型使用的**最小单位是叶区**：
/// - [defaultSource] —— **对话模型**的全局默认（本地权重，还是某个云端）；
/// - [lobeOverrides] —— per-lobe 覆盖。某个叶区单独换一边
///   （比如前额叶本地、实际执行任务的区域云端、颞叶本地）。
///
/// ⚠️ 这张表管的是**对话这一类**；语音识别 / 语音合成等分档默认在
/// [capabilityDefaults]（**全局**那一层），按叶区单独覆盖在
/// [lobeCapabilityOverrides]。
///
/// **三层语义别混**（这是全局默认与覆盖的差别）：
/// - 某个叶区**不在** [lobeOverrides] 里 ⇒ 跟随全局默认；
/// - 覆盖值是 [BrainModelSource.localSource] ⇒ 该叶区**强制本地**；
/// - 覆盖值是某个云端 ⇒ 该叶区固定用那个云端。
class BrainModelRouting {
  /// 全局默认来源。
  final BrainModelSource defaultSource;

  /// per-lobe 覆盖（叶区名 → 来源）。
  ///
  /// 只存**显式**覆盖；「跟随全局默认」就是不写进这张表。
  final Map<String, BrainModelSource> lobeOverrides;

  /// **分档默认模型**（能力词 → 上游模型 id）。
  ///
  /// ⚠️ 以前**只有一个** `default_model` 槽（文本）⇒ ⇒ 「TTS 用哪个
  /// 模型」这件事**没人管** ⇒ ⇒ 端脑只能拿「第一个注册的引擎」⇒ ⇒
  /// 用户在界面上选的语音模型**根本没人用**（失败长得像成功）。
  ///
  /// ⚠️ 键是**能力词**（llm / asr / tts …）⇒ ⇒ 词表是端脑的
  /// `Capability`（单一真源）⇒ ⇒ 这里只存**原样**的词，不自己造词。
  final Map<String, String> capabilityDefaults;

  /// per-lobe 的**分档**覆盖（叶区名 → 能力词 → 引擎 id）。
  ///
  /// ⚠️ 只装**按引擎 id 解析**的档（端脑的 `engine_resolved`：asr / tts /
  /// image_gen）⇒ ⇒ `llm` 不在这一层（它走 `lobe_models` 路由）；
  /// 端脑收到 `llm` 会整份拒绝（4008）。
  ///
  /// ⚠️ **下发面是分档默认面**（`PUT /lobes/capability-defaults` 的
  /// `lobe_defaults`），**不是** `lobes/models`（2026-11-13 订正）。
  /// 消费点：端脑 voice / images 面带请求体的 `lobe` 时先查这一格。
  ///
  /// **不在表里** = 该叶区该档跟随**全局**分档默认（[capabilityDefaults]）。
  final Map<String, Map<String, String>> lobeCapabilityOverrides;

  const BrainModelRouting({
    this.defaultSource = const BrainModelSource.auto(),
    this.lobeOverrides = const {},
    this.capabilityDefaults = const {},
    this.lobeCapabilityOverrides = const {},
  });

  /// 某个叶区的**有效**来源（覆盖优先于全局默认）。
  ///
  /// ⚠️ 这是**原始查找**，不处理「覆盖指向的供应商被删了」那种情况 ——
  /// 要「实际生效」的值请用 [effectiveLobeSource]（它跟路由负载用**同一套**
  /// 算法）。
  BrainModelSource effectiveFor(String lobe) =>
      lobeOverrides[lobe] ?? defaultSource;

  BrainModelRouting copyWith({
    BrainModelSource? defaultSource,
    Map<String, BrainModelSource>? lobeOverrides,
    Map<String, String>? capabilityDefaults,
    Map<String, Map<String, String>>? lobeCapabilityOverrides,
  }) {
    return BrainModelRouting(
      defaultSource: defaultSource ?? this.defaultSource,
      lobeOverrides: lobeOverrides ?? this.lobeOverrides,
      capabilityDefaults: capabilityDefaults ?? this.capabilityDefaults,
      lobeCapabilityOverrides:
          lobeCapabilityOverrides ?? this.lobeCapabilityOverrides,
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'default': defaultSource.raw,
      'lobes': {
        for (final e in lobeOverrides.entries)
          if (e.value.raw != null) e.key: e.value.raw,
      },
      // ⚠️ **分档默认模型**与「来源」是**两件事** ⇒ ⇒ 分开存 ⇒ ⇒ 改
      // 「语音用哪个模型」不会把「走本地还是走云端」一起改掉。
      'capability_defaults': Map<String, String>.from(capabilityDefaults),
      // ⚠️ **per-lobe 分档覆盖**：只装显式覆盖的叶区（不在表里 = 跟随全局）。
      // 键名与端脑分档面**同一个词**（`lobe_defaults`）—— 本地副本与服务端
      // 用两套名字，排查时每次都要脑内翻译一次。
      'lobe_defaults': {
        for (final e in lobeCapabilityOverrides.entries)
          if (e.value.isNotEmpty) e.key: Map<String, String>.from(e.value),
      },
    };
  }

  /// 序列化成持久化用的字符串。
  String encode() => jsonEncode(toJson());

  /// 从持久化的字符串还原。**解析不出来就退回「自动」** ——
  /// 宁可回到默认值，也不要让一条坏数据把整个设置页卡死。
  static BrainModelRouting decode(String? raw) {
    if (raw == null || raw.trim().isEmpty) {
      return const BrainModelRouting();
    }
    try {
      final decoded = jsonDecode(raw);
      if (decoded is! Map) return const BrainModelRouting();
      return BrainModelRouting.fromJson(Map<String, dynamic>.from(decoded));
    } catch (_) {
      return const BrainModelRouting();
    }
  }

  static BrainModelRouting fromJson(Map<String, dynamic> json) {
    final lobes = <String, BrainModelSource>{};
    final rawLobes = json['lobes'];
    if (rawLobes is Map) {
      rawLobes.forEach((key, value) {
        if (value is String) {
          final source = BrainModelSource.parse(value);
          // 「跟随全局默认」等价于「没有覆盖」⇒ 不进表。
          if (!source.isAuto) lobes['$key'] = source;
        }
      });
    }
    // ⚠️ **分档默认模型**：值只认**非空字符串** ⇒ ⇒ 坏数据不进来。
    final capabilityDefaults = <String, String>{};
    final rawCaps = json['capability_defaults'];
    if (rawCaps is Map) {
      rawCaps.forEach((key, value) {
        if (value is String && value.trim().isNotEmpty) {
          capabilityDefaults['$key'] = value.trim();
        }
      });
    }
    // ⚠️ **per-lobe 分档覆盖**：两层都只认非空 ⇒ ⇒ 坏数据不进来。
    // 键名与端脑分档面同一个词（`lobe_defaults`）；旧键名**只读兼容**
    // （我自己上一版落的本地副本用过它，读不到就等于用户设置丢了）。
    final lobeCapabilityOverrides = <String, Map<String, String>>{};
    final rawLobeCaps =
        json['lobe_defaults'] ?? json['lobe_capability_models'];
    if (rawLobeCaps is Map) {
      rawLobeCaps.forEach((lobe, caps) {
        if (caps is! Map) return;
        final one = <String, String>{};
        caps.forEach((cap, id) {
          if (id is String && id.trim().isNotEmpty) one['$cap'] = id.trim();
        });
        if (one.isNotEmpty) lobeCapabilityOverrides['$lobe'] = one;
      });
    }
    return BrainModelRouting(
      defaultSource: BrainModelSource.parse(json['default'] as String?),
      lobeOverrides: lobes,
      capabilityDefaults: capabilityDefaults,
      lobeCapabilityOverrides: lobeCapabilityOverrides,
    );
  }

  @override
  bool operator ==(Object other) {
    if (other is! BrainModelRouting) return false;
    if (other.defaultSource != defaultSource) return false;
    if (other.lobeOverrides.length != lobeOverrides.length) return false;
    for (final e in lobeOverrides.entries) {
      if (other.lobeOverrides[e.key] != e.value) return false;
    }
    if (other.capabilityDefaults.length != capabilityDefaults.length) {
      return false;
    }
    for (final e in capabilityDefaults.entries) {
      if (other.capabilityDefaults[e.key] != e.value) return false;
    }
    if (other.lobeCapabilityOverrides.length != lobeCapabilityOverrides.length) {
      return false;
    }
    for (final e in lobeCapabilityOverrides.entries) {
      final mine = _canonicalCapMap(e.value);
      final theirs = _canonicalCapMap(other.lobeCapabilityOverrides[e.key]);
      if (mine != theirs) return false;
    }
    return true;
  }

  /// 分档覆盖的一层规范化（排序后的 `cap=id` 串）—— 比较用，
  /// **不依赖 Map 的插入顺序**（同一份配置换个写法不该算「不相等」）。
  static String _canonicalCapMap(Map<String, String>? caps) {
    if (caps == null || caps.isEmpty) return '';
    final keys = caps.keys.toList()..sort();
    return [for (final k in keys) '$k=${caps[k]}'].join('&');
  }

  @override
  int get hashCode => Object.hash(
        defaultSource,
        lobeOverrides.length,
        capabilityDefaults.length,
        lobeCapabilityOverrides.length,
      );

  @override
  String toString() =>
      'BrainModelRouting(default: $defaultSource, lobes: $lobeOverrides, '
      'lobeCaps: $lobeCapabilityOverrides)';
}

/// 大脑页「模型来源」选择器的**分组**。
///
/// 用户语言（产品要求）：不出现 llm/vlm 这种缩写 —— 文本模型 / 视觉模型。
/// **模态是每个模型的固定内容**（大脑目录的 capability 标注），
/// 系统提供默认值，客户端不做「这个模型支不支持视觉」的编辑入口。
enum ModelChatCategory {
  /// 文本模型（纯文本输入的对话模型）。
  text,

  /// 视觉模型（文本 + 图像输入）。
  vision,
}

/// 把大脑目录的能力标注（capability 原值）归到选择器分组。
///
/// 返回 null = **不能当对话上游**（asr / tts / embedding / rerank / ocr）
/// ⇒ 大脑页的模型来源选择器**不显示**它 —— 选它当 LLM 上游必坏，
/// 界面不给一个必然失败的选项。
ModelChatCategory? chatCategoryOf(
  String? capability, [
  List<String> modalities = const [],
  String? modelClass,
]) {
  // ⚠️⚠️ **能力档先否决**（2026-12-04 真机截图那一刀）：**非对话档**
  // ⇒ ⇒ 不是对话上游 —— **形态说了也不算**。`mimo-v2.5-tts` 的输入模态
  // 是 `text`（合成吃文本）⇒ ⇒ 端脑读面曾把它推出 `llm` 形态 ⇒ ⇒
  // 「形态优先」把它放进对话候选（真机读数：三枚 TTS 挂在对话下拉里、
  // 标着「文本模型」）。能力档说「做什么」，形态说「吃什么」⇒ ⇒
  // 「做什么」已经排除了的，「吃什么」不许翻案。（端脑同一刀把形态层
  // 也堵上了 ⇒ ⇒ 这一层是**同一件事的客户端护栏** —— 旧 `.so` 还在
  // 线上时也能挡住。）
  switch ((capability ?? '').trim().toLowerCase()) {
    case '':
    case 'llm':
    case 'text':
    case 'chat':
    case 'completion':
    case 'chat_completion':
    case 'vision':
    case 'vlm':
      break; // 对话族（或没说 ⇒ 兜底按文本那一档照旧）⇒ 往下走。
    default:
      // asr / tts / embedding / rerank / vad / image_gen / video_gen /
      // forecast … —— 不是对话上游（选它必坏，界面不给必然失败的选项）。
      return null;
  }
  // ⚠️ **形态优先**（2026-11-23）—— 端脑算的那一列（单一真源在 synapse）：
  // 「能看图」的真源是**输入模态** ⇒ ⇒ 能力档（`llm`）**说不了**这件事
  // ⇒ ⇒ MiMo v2.6（官方逐字：Full-modal Understanding）此前**被当成纯文本
  // 模型**（用户原话）⇒ ⇒ 根因就在「只看能力档」这一格。
  //
  // ⚠️⚠️ **`slm` 不是「小语言模型」**（2026-12-03 真机 5030 那一刀）：
  // synapse 的形态词表里 `slm` ＝ **吃音频**（`class_of_modalities`：
  // 有 audio ⇒ slm；出厂判据逐字钉着 `catalog_class("mimo-v2.5-asr") ==
  // "slm"`）。以前把它当成「纯文本」放行 ⇒ ⇒ ASR 模型混进对话候选
  // ⇒ ⇒ 拿语音模型发 chat（小米真机读数：`ASR request requires a user
  // message with input_audio content`）⇒ ⇒ 对话链**不会**构造
  // `input_audio` 那一格 ⇒ ⇒ 吃音频的上游对我们**不可喂** ⇒ ⇒ **不给**。
  final shape = (modelClass ?? '').trim().toLowerCase();
  if (shape.isNotEmpty) {
    if (shape == 'vlm' || shape == 'vslm') return ModelChatCategory.vision;
    if (shape == 'slm') return null;
    if (shape == 'llm') return ModelChatCategory.text;
    // ⚠️ **不认识的形态词** ⇒ ⇒ 往下走（不许当成「能看」）。
  }
  // ⚠️ **模态**（旧端脑没给形态时用这一层）—— 吃图片**或**视频 ⇒ ⇒ 能看。
  if (modalities.any((m) => m == 'image' || m == 'video')) {
    return ModelChatCategory.vision;
  }
  switch (capability) {
    case 'vision':
      return ModelChatCategory.vision;
    case 'llm':
    case 'text':
    case '':
    case null:
      return ModelChatCategory.text;
    default:
      // asr / tts / embedding / rerank / ocr —— 不是对话上游。
      return null;
  }
}

/// 目录模型清单里**第一条能当对话上游**的那条（一条都没有 ⇒ null）。
///
/// ⚠️ **只有一份实现** —— 大脑候选面的「没选 ⇒ 回退」与**加供应商的
/// 「自动选中」**共用这份判据。2026-12-03 真机 5030 的病根之一：加供应商
/// 那一格自己写了「取清单第一条」，而小米官方目录按字母序排
/// ⇒ 第一条恰好是 `mimo-v2.5-asr` ⇒ ⇒ 加完供应商 `selected_model` 就成了
/// 语音模型 ⇒ ⇒ 全局默认指向它 ⇒ ⇒ 每一轮对话都拿 ASR 模型发 chat。
/// 自动选中**必须**跟对话候选同一把尺子：跳过不能对话的，**一条能对话的
/// 都没有 ⇒ 谁都不选**（失败不许长得像成功）。
RegisteredModel? firstChatModelOf(List<RegisteredModel> models) {
  for (final m in models) {
    if (chatCategoryOf(m.capability, m.inputModalities, m.modelClass) == null) {
      continue;
    }
    return m;
  }
  return null;
}

/// 本地模型在**来源串**里的供应商段 —— 固定一个字面量。
///
/// ⚠️ **本地模型没有供应商**（它是 neuron 盘上的权重）⇒ ⇒ 但来源串
/// 需要一个「供应商段」的位置（云端那一档的形状是 `cloud:<pid>|<mid>`）
/// ⇒ ⇒ 本地那一档用**另一个前缀**（`local:<mid>`，见
/// [BrainModelSource.localPrefix]）⇒ ⇒ 不与云端混淆。
const String localProviderId = 'local';

/// 大脑供应商目录里**能当对话上游**的那部分选项 —— **模型级候选**。
///
/// 页面与路由下发链共用**同一个过滤点**（2026-11-06「大脑是唯一数据源」
/// 刀）：直读大脑的 `/models/providers`，不经过 App 本地的任何镜像表。
///
/// ⚠️⚠️ **候选的最小单位是「供应商下的某一枚模型」，不是供应商**
/// （2026-12-03「默认对话模型要选具体模型」刀）：每家供应商 × 每一枚
/// 能对话的模型各出一条候选（来源串 = `cloud:<pid>|<model>`）。旧实现
/// 一家只出一条、生效模型靠 selected_model 隐式回退决定 ⇒ 用户永远挑
/// 不了那家下面其他具体的模型（真机读数：xiaomi 下 mimo v2.6 选不到）。
///
/// 过滤规则：
/// - 内置条目（neuron）**不进** —— 「本地权重」在大脑页是独立选项；
/// - **缺地址 / 空供应商 id** ⇒ 跑不起来 / 没法指认 ⇒ 不给（失败长得像
///   成功要避免）；
/// - **不能当对话上游的模型**（asr / tts / embedding / …）不进候选
///   （把 tts 端点当 chat 端点打的坏候选，本就不该出现）；
/// - 目录里**一枚能对话的都没有**：`selected_model` 的标注未知（目录
///   没回模型列表）⇒ 仍给一条 capability=null 按文本处理的候选（用户
///   明确选过的这条不许消失）；标注**已知**且不是对话类 ⇒ 不给。
///
/// ⚠️ **enabled 语义与旧链路一致**：启停状态不进过滤（已知边界，与镜像
/// 时代相同 —— 禁用后的供应商在大脑页仍可见可选）。
///
/// ⚠️⚠️ **「第一条能对话的」只有一份实现**（[firstChatModelOf]）——
/// 加供应商的自动选中与旧格式 `cloud:<pid>` 的解析回退共用同一份判据；
/// 两处各写一遍 ⇒ ⇒ 必漂（2026-12-03 真机 5030：加供应商自动选中了目录
/// 里字母序第一的 `mimo-v2.5-asr` ⇒ ⇒ 对话默认成了语音模型）。
List<BrainModelOption> usableBrainOptions(List<RegisteredProvider> providers) {
  final options = <BrainModelOption>[];
  for (final p in providers) {
    if (p.builtin) continue;
    final endpoint = p.baseUrl.trim();
    if (endpoint.isEmpty) continue;
    final pid = p.id.trim();
    if (pid.isEmpty) continue;
    // 2026-12-03「默认对话模型要选具体模型」那一刀 ——
    // 候选从**供应商级**升到**模型级**：目录里每一枚能对话的模型各出
    // 一条候选。加供应商的自动选中与旧格式 `cloud:<pid>` 的解析回退
    // 仍然走 [firstChatModelOf]（只有一份实现，见下）。
    var hasChatModel = false;
    for (final m in p.models) {
      if (m.id.trim().isEmpty) continue;
      // ⚠️ **能不能当对话上游判的是那一枚模型**（模态 → 形态 → 能力档
      // 三层，见 [chatCategoryOf]）—— asr / tts / … 不进候选。
      if (chatCategoryOf(m.capability, m.inputModalities, m.modelClass) ==
          null) {
        continue;
      }
      hasChatModel = true;
      options.add(BrainModelOption(
        id: pid,
        name: p.name,
        modelName: m.name,
        model: m.id,
        baseUrl: endpoint,
        capability: m.capability,
        inputModalities: m.inputModalities,
        modelClass: m.modelClass,
      ));
    }
    if (hasChatModel) continue;
    // 目录里一枚能对话的都没有：selected_model 的**标注未知**（目录没回
    // 模型列表）⇒ 仍给一条 capability=null 按文本处理的候选；标注已知
    // （目录里找得到这枚）⇒ 它明确不是对话类 ⇒ 不给（旧语义保留）。
    final selected = (p.selectedModel ?? '').trim();
    final selectedKnown = p.models.any((m) => m.id.trim() == selected);
    if (selected.isNotEmpty && !selectedKnown) {
      options.add(BrainModelOption(
        id: pid,
        name: p.name,
        model: selected,
        baseUrl: endpoint,
      ));
    }
  }
  return options;
}

/// **本地（neuron 权重）里能当对话上游**的那些模型 —— 按枚列出。
///
/// ## 为什么单独一份（不去端脑那个内置条目里拿）
///
/// ⚠️⚠️ **端脑 `/models/providers` 里那个内置 neuron 条目是「目录面」**
/// —— 它装的是 neuron 的 `/v1/models` 清单（**含还没下载的**）⇒ ⇒
/// 拿它当候选 ⇒ ⇒ 用户会挑到一枚盘上没有的权重 ⇒ ⇒ 存得进去、用不了。
/// ⇒ ⇒ 本地候选取**端脑的「已注册」面**
/// （`GET /api/telencephalon/neuron/preview/models`）—— 那张表装的是
/// **此刻真的在注册表里的引擎**。
///
/// ⚠️⚠️ **为什么是「已注册面」而不是「盘上有」（`/v1/models` 的
/// `isOnDisk`）** —— 「盘上有」≠「注册成功」（内存装不下会被策略层
/// **拒**，那句拒绝还会被记成「没注册」）⇒ ⇒ 拿 `isOnDisk` 当候选 ⇒ ⇒
/// 用户挑到一枚**注册会被拒**的权重 ⇒ ⇒ 选中后每轮对话都报「没注册」
/// ⇒ ⇒ 失败长得像成功。
///
/// ## 能力怎么判
///
/// ⚠️ 注册表这一面**只有能力档与引擎名**（没有模态标注）⇒ ⇒ 能当
/// 对话上游的判据 = **能力档是 llm**（语音识别 / 语音合成 / 向量那一族
/// 不在注册表的 llm 档里）⇒ ⇒ **不看模态** ⇒ ⇒ 本地候选一律按**文本**
/// 处理（本地那一族没有形态标注可依据；编一个「能看图」是骗人）。
///
/// ## id 的形状
///
/// ⚠️ 注册表里的 id 是**裸名**（`qwen3-0.6b`，没有 `llm/` 前缀）⇒ ⇒
/// 下发时点名它，neuron 的 `llm_bare_id` / `is_registered` 才认得。
List<BrainModelOption> usableLocalChatOptions(
  List<NeuronRegisteredModel> registered,
  List<NeuronCatalogEntry> catalog,
) {
  final options = <BrainModelOption>[];
  final seen = <String>{};
  // ⚠️ **目录面的模态自报按 id 备一份**（2026-12-04 真机截图那一刀）——
  // 已注册面只有能力档与引擎名（没有模态那一列），但**目录面有**
  // （引擎自报 ＝ 部署真相）⇒ ⇒ 已注册的 VLM 也能如实标「视觉模型」，
  // 不再一律按「文本模型」说（本地 VLM 标文本 ＝ 界面撒谎的另一半）。
  final modalitiesById = <String, List<String>>{
    for (final e in catalog)
      if (e.inputModalities.isNotEmpty) e.modelId: e.inputModalities,
  };
  // ⚠️⚠️ **内存账本判读按 id 备一份**（2026-12-05「选得进 ≠ 跑得动」刀）
  // —— 已注册面没有这一列，目录面有 ⇒ ⇒ 已注册的「装不下」那一枚也
  // 置灰（registered ≠ 装得下：注册的是引擎，账本在真加载时才拦）。
  final fitById = <String, NeuronMemoryFit>{
    for (final e in catalog)
      if (e.memory != null) e.modelId: e.memory!,
  };
  // ❶ **已注册的那批**（此刻真的在 neuron 注册表里 ⇒ 一定能用）。
  for (final m in registered) {
    if (m.capability.trim().toLowerCase() != 'llm') continue;
    final id = m.modelId.trim();
    if (id.isEmpty) continue;
    if (!seen.add(id)) continue;
    // ⚠️ **显示名只出现一次** —— 本地那一档**没有供应商**（它是 neuron
    // 盘上的权重）⇒ ⇒ `name` 填 id、`modelName` 留空 ⇒ ⇒ displayName
    // 不会拼成「qwen3-0.6b · qwen3-0.6b」（那种重复看着像两样东西）。
    options.add(BrainModelOption(
      id: localProviderId,
      name: id,
      model: id,
      baseUrl: '',
      capability: 'llm',
      // ⚠️ **模态**（目录自报查得到就带上 ⇒ 分类器同一把尺说「能看」）。
      inputModalities: modalitiesById[id] ?? const [],
      isLocal: true,
      // ⚠️ **已注册**（点名点得动）—— ⚠️ **但装不下照样拒**（2026-12-05）：
      // 注册的是引擎，账本在真加载时才拦 ⇒ 已注册 ≠ 装得下 ⇒ 目录面那格
      // 判读照搬（置灰）。
      isRegistered: true,
      memoryBlocked: fitById[id]?.isBlocked ?? false,
      memoryNote: fitById[id]?.isBlocked == true ? fitById[id]!.note : null,
    ));
  }
  // ❷ **盘上有、但还没注册的那批**（这一次会话里下载的）——
  // ⚠️⚠️ **这一批必须也给**（2026-12-03「本地也要按枚选」刀）：neuron
  // 的 `llm_registry` 只在**启动扫描**时注册盘上那批 ⇒ ⇒ 会话里下载的
  // 那一枚**不在已注册面里** ⇒ ⇒ 只取已注册面 ⇒ ⇒ 下拉里**选不到**它
  // ⇒ ⇒ 「下载完就能选」这一格落空 ⇒ ⇒ 选中时由注册面补注册（见
  // 默认卡的 `_registerLocalModel`）⇒ ⇒ 注册失败照实说。
  for (final entry in catalog) {
    if (!entry.isOnDisk) continue;
    // ⚠️⚠️ **目录面说「这一档不能服务」⇒ ⇒ 不许进候选**（2026-12-08
    // 「WeVisOne 注册失败」那一刀）—— 真机读数：
    // `tencent/WeVisOne-VL-2B` 的 `engine_impl=mistralrs`，而移动端产物里
    // **没有**那一族引擎 ⇒ ⇒ 选它 ⇒ ⇒ 注册必 500 ⇒ ⇒ 「存得进去、用不了」。
    //
    // ⚠️ **判不了（`supported == null`）⇒ ⇒ 放行**（「不判」≠「判成不行」）。
    if (entry.supported == false) continue;
    // ⚠️ **只取对话上游**（引擎那一档是 llm）—— 语音识别 / 语音合成 /
    // 向量那一族不是对话模型（选它当 LLM 上游必坏）。
    if (!entry.capabilities.any((c) => c.trim().toLowerCase() == 'llm')) {
      continue;
    }
    final id = entry.modelId.trim();
    if (id.isEmpty) continue;
    if (!seen.add(id)) continue;
    options.add(BrainModelOption(
      id: localProviderId,
      name: id,
      model: id,
      baseUrl: '',
      capability: 'llm',
      // ⚠️ **模态**（引擎自报 ⇒ 本地 VLM 不再一律标「文本模型」）。
      inputModalities: entry.inputModalities,
      isLocal: true,
      // ⚠️⚠️ **账本判「装不下」⇒ 置灰**（2026-12-05）—— 能选、一用就
      // 400（minicpm5-2b 真机那一格）不许再发生；判不了（null）不置灰。
      memoryBlocked: entry.memory?.isBlocked ?? false,
      memoryNote: entry.memory?.isBlocked == true ? entry.memory!.note : null,
    ));
  }
  return options;
}

/// 本地候选里的**第一枚**（笼统 `local` 归一化成的那一枚）。
///
/// ⚠️ **为什么需要它**（2026-12-03「本地也要按枚选」刀）：旧存值里有
/// 笼统的 `local`（「本地权重，不点名哪一枚」）⇒ ⇒ 那一档在界面上
/// **不再是可选项**（用户原话：「本地引擎也是选本地模型啊 现在直接选
/// neuron 也是不对的」）⇒ ⇒ 旧值要**归一化**成具体那一枚 ⇒ ⇒
/// 界面显示的那一枚 == 下发链算的那一枚（界面不撒谎）。
///
/// ⚠️ **只取「已注册」的那一枚** —— 本地候选里还有「盘上有、还没注册」
/// 那一批（本次会话刚下载的）⇒ ⇒ 点名它**必败**（注册只在用户**显式
/// 选中**时补）⇒ ⇒ 一个已注册的都没有 ⇒ **回 null**（＝旧契约：由
/// neuron 自己挑一个已注册的）。
BrainModelOption? firstLocalChatOption(List<BrainModelOption> options) {
  for (final o in options) {
    if (o.isLocal && o.isRegistered) return o;
  }
  return null;
}

/// **本地（neuron 权重）里能当对话上游**的那些模型 —— 直读端脑的
/// 「已注册」面。
///
/// ⚠️ **与 [brainProviderOptionsProvider] 是两件事** —— 那边是**云
/// 供应商目录**，这边是**本地权重注册表** ⇒ ⇒ 界面上的「本地」那一段
/// 与云端那段是**两个来源**（本地权重没有供应商、也没有 base_url）。
final brainLocalChatOptionsProvider =
    FutureProvider<List<BrainModelOption>>((ref) async {
      final client = ref.watch(telencephalonClientProvider);
      // ⚠️⚠️ **读不通就回空列表，不许挂着**（2026-12-03）—— 本地这一面
      // 读的是端脑的「已注册」面（大脑没起 / 钥匙不对 / 那一面不通）⇒ ⇒
      // 不带兜底会**一直挂着** ⇒ ⇒ 启动链卡在等目录 ⇒ ⇒ 大脑起不来
      // （真机症状：转圈到超时）⇒ ⇒ 云端那一半明明是好的却被拖死。
      // ⇒ ⇒ **兜底在这一层**（所有读者立刻拿到空本地候选）⇒ ⇒ 上层的
      // 启动链不必各自写超时。
      try {
        // ⚠️ **两个面都要读** —— 「已注册」（真能用）与「盘上有」（这次
        // 会话下载的、还没注册的那批）⇒ ⇒ 只读一个都会让另一批选不到。
        final registered = await client
            .neuronRegisteredLlmModels()
            .timeout(const Duration(seconds: 3));
        var catalog = const <NeuronCatalogEntry>[];
        try {
          catalog = await client
              .neuronCatalog()
              .timeout(const Duration(seconds: 3));
        } catch (e) {
          // 目录面读不到 ⇒ 只给已注册的那批（仍可用，只是少了新下载的）。
          catalog = const [];
        }
        return usableLocalChatOptions(registered, catalog);
      } catch (e) {
        return const [];
      }
    });

/// **盘上有的本地模型，按能力档分组**（裸名 id）—— 2026-12-04 用户逐字：
/// 「全局默认模型设置中不能选择 neuron 中已经完整下载到本地的模型」⇒ ⇒
/// asr/tts/image_gen/embedding/rerank 各档的候选合成此前只认**已注册面**
/// ＋云上条目 ⇒ ⇒ 「下载完还没注册」的那批永远进不了下拉。
///
/// ⚠️ **为什么现在能并了**：neuron 的懒注册（llm/asr 本来就有；
/// tts/embedding/rerank 同刀补齐）让「盘上有」⇒「消费时解析得到」成立
/// ⇒ ⇒ 旧注释里「目录面那套 id 是存得进去、用不了」的前提**变了**。
/// id 用**裸名**（`entry.modelId`）⇒ 与已注册面同一形状。
Map<String, List<String>> localOnDiskIdsByCapability(
  List<NeuronCatalogEntry> catalog,
) {
  final out = <String, List<String>>{};
  for (final entry in catalog) {
    if (!entry.isOnDisk) continue;
    // ⚠️⚠️ **目录面说「这一档不能服务」⇒ ⇒ 不许进候选**（2026-12-08 那一刀）
    // —— 权重在盘上、但**那一族引擎没编进这一版产物** ⇒ ⇒ 选了也起不来。
    if (entry.supported == false) continue;
    final id = entry.modelId.trim();
    if (id.isEmpty) continue;
    for (final cap in entry.capabilities) {
      final c = cap.trim().toLowerCase();
      if (c.isEmpty) continue;
      final list = out.putIfAbsent(c, () => <String>[]);
      if (!list.contains(id)) list.add(id);
    }
  }
  return out;
}

/// **盘上有的本地模型（按能力档）**——读不通回空表（与本地聊天候选同一
/// 条兜底纪律：这一面读不到 ⇒ 只少候选，不许把上层拖死）。
final brainLocalOnDiskByCapabilityProvider =
    FutureProvider<Map<String, List<String>>>((ref) async {
      final client = ref.watch(telencephalonClientProvider);
      try {
        final catalog = await client
            .neuronCatalog()
            .timeout(const Duration(seconds: 3));
        return localOnDiskIdsByCapability(catalog);
      } catch (_) {
        return const <String, List<String>>{};
      }
    });

/// 大脑供应商目录的**可对话**选项（直读大脑）。
///
/// ⚠️ **FutureProvider 直读，不 watch `providersNotifierProvider`** ——
/// 那个 notifier 构造即自动联网加载，watch 它等于在本页触发整条联网
/// 初始化链（Riverpod「构建中改 provider」违规的根源，见 models_screen
/// 的教训）。这里只要一小块数据：自己读，失败在 AsyncValue 里说真话。
final brainProviderOptionsProvider =
    FutureProvider<List<BrainModelOption>>((ref) async {
  final client = ref.watch(telencephalonClientProvider);
  final providers = await client.listProviders();
  return usableBrainOptions(providers);
});

/// 某个来源对应的**上游模型 id**（`null` = 本地 / 选的那枚没了）。
///
/// **⚠️ 两套 id 别混**：来源的 `cloudModelId` 是**大脑目录里的供应商 id**
/// （`cloud:ds|m` 里的 `ds`），[BrainModelOption.model] 才是**上游**的
/// 模型 id —— 后者才是 neuron 侧的注册名、也是叶区请求时用的名字。
///
/// ⚠️ 带模型段的新选择（2026-12-03 后）⇒ **精确匹配那一枚**；旧格式
/// `cloud:<pid>`（没有模型段）⇒ 该供应商第一条能对话的模型 —— 与
/// [BrainModelSource.resolve] 同一格（老选择不因升级变义）。
String? upstreamModelIdOf(BrainModelSource source, List<BrainModelOption> options) {
  // ⚠️ **本地按枚选**：点名的那一枚本地权重 ⇒ 它的上游 id 就是它自己
  // （neuron 注册表里的裸名）⇒ ⇒ 找得到就原样给出。
  final localId = source.localModel;
  if (localId != null) {
    for (final o in options) {
      if (o.isLocal && o.model == localId) return o.model;
    }
    return null;
  }
  // ⚠️ **旧存值（笼统 `local`）⇒ 本地候选里的第一枚**（与 [resolve]
  // 同一格）—— 界面显示哪一枚，下发链就点名哪一枚。
  if (source.isLocal) return firstLocalChatOption(options)?.model;
  final pid = source.cloudModelId;
  if (pid == null) return null;
  final explicit = source.cloudModel;
  if (explicit != null) {
    for (final o in options) {
      if (o.id == pid && o.model == explicit) return o.model;
    }
    // 选的那枚模型没了 ⇒ 回落本地，而不是悄悄换一枚（用户选的就是它）。
    return null;
  }
  for (final o in options) {
    if (o.id == pid) return o.model;
  }
  // 指向的供应商没了 ⇒ 回落本地。
  return null;
}

/// 某个来源**实际生效**的上游模型 id。
///
/// 与 [upstreamModelIdOf] 的区别只在「自动」这一档：全局默认是「自动」
/// 时 = **第一条可对话选项**（老行为：以前 App 一起来就用第一个云端
/// 供应商，不破坏兼容）。per-lobe 覆盖不会是「自动」。
String? effectiveModelIdOf(BrainModelSource source, List<BrainModelOption> options) {
  if (source.isAuto) {
    return options.isEmpty ? null : options.first.model;
  }
  return upstreamModelIdOf(source, options);
}

/// 某个叶区**实际生效**的来源（覆盖优先于全局默认）。
///
/// **覆盖指向的供应商被删了 ⇒ 那个覆盖作废 ⇒ 回到跟随全局默认。**
///
/// 路由负载（[buildModelRoutingPayload]）也是这么算的 —— **两边必须一致**，
/// 否则界面显示的「当前用哪个」跟实际跑的不是一回事。
BrainModelSource effectiveLobeSource({
  required BrainModelRouting routing,
  required String lobe,
  required List<BrainModelOption> options,
}) {
  final override = routing.lobeOverrides[lobe];
  if (override == null || override.isAuto) return routing.defaultSource;
  // ⚠️ **旧存值（笼统 `local`）也是「本地」这一档** —— 它表示「这一叶区
  // 走本地」⇒ ⇒ **不许**因为「本地候选为空」就把它作废（跟全局默认
  // 走）⇒ ⇒ 那会把用户显式设的东西静默改掉（而「候选为空」**分不清**
  // 是「真没有本地模型」还是「本地那一面读失败/超时」⇒ ⇒ 失败长得像
  // 成功）。
  if (override.isLocal) return override;
  if (upstreamModelIdOf(override, options) == null) return routing.defaultSource;
  return override;
}

/// 一组叶区的**有效**模型 id（叶区名 → 上游模型 id / `null` = 本地）。
///
/// 这是「全局默认 + per-lobe 覆盖」合成之后的最终结果 —— 每个叶区都有
/// 一个明确的值，不留「跟随全局」这种要运行时再算的语义。
///
/// ⚠️ **只用来显示**。下发给端脑的是**覆盖集合**（见
/// [buildModelRoutingPayload]）—— 把每个叶区的有效值都发下去会把
/// 「跟随全局」钉死，改全局默认时那些叶区不会跟着变。
Map<String, String?> effectiveLobeModels({
  required BrainModelRouting routing,
  required List<String> lobes,
  required List<BrainModelOption> options,
}) {
  return {
    for (final lobe in lobes)
      lobe: effectiveModelIdOf(
        effectiveLobeSource(
          routing: routing,
          lobe: lobe,
          options: options,
        ),
        options,
      ),
  };
}

/// 构造交给大脑的模型路由 JSON。
///
/// 形状与 Rust 侧的 `encephalon::embedded::ModelRouting` **以及**端脑面
/// `POST /api/telencephalon/lobes/models` 一一对应：
/// ```json
/// {
///   "providers": [{"id": "deepseek", "base_url": "...", "model": "..."}],
///   "default_model": "deepseek-chat",
///   "lobe_models": {"prefrontal": null, "temporal": "deepseek-chat"}
/// }
/// ```
///
/// ⚠️⚠️ **`providers` 条目不带 `api_key`**（2026-11-06「大脑是唯一数据源」
/// 刀）：端脑按 `id` 从自己的供应商目录解析 key —— 供应商材料不出大脑，
/// 请求体与日志里不再出现明文 key。
///
/// ⚠️ **`lobe_models` 只装显式覆盖的叶区。**
/// 「不在表里」= 跟随全局默认 —— 要是把每个叶区的**有效值**都塞进去，
/// 「跟随全局」就被钉死了，改全局默认时那些叶区不会跟着变。
///
/// ⚠️ **per-lobe 分档覆盖（asr / tts / image_gen）不在这份负载里**
/// （2026-11-13 订正）—— 它跟着**分档默认面**走
/// （`setCapabilityDefaults(lobeDefaults: …)`）。这份负载的两个读者
/// （Rust 槽位的 `ModelRouting`、端脑的 `lobes/models`）**都没有**那个
/// 字段 ⇒ ⇒ 塞进来会被 serde 静默丢掉 ⇒ ⇒ 用户配的叶区语音模型永远
/// 不生效（失败长得像成功）。
Map<String, dynamic> buildModelRoutingPayload({
  required BrainModelRouting routing,
  required List<BrainModelOption> options,
}) {
  // ⚠️ **按上游模型 id 去重**（2026-12-03 模型级默认刀）：候选面是
  // 「供应商 × 模型」，同一枚模型 id 可以挂在两家供应商下；注册面
  // （端脑 apply_model_routing 逐条 register_remote_llm）同 model id
  // 注册两次 ⇒ 后一条顶掉前一条还白占槽位 ⇒ 注册面一枚一份就够。
  // ⚠️ 候选面**不去重** —— 用户要能在两家之间挑（displayName 带供应商
  // 前缀区分）；这里去的是**下发注册面**，取第一条出现的那家。
  // ⚠️ 元素类型必须是 Map<String, String> —— 下游 _pushLobeModels 对它做
  // `.cast<Map<String, String>>()`，泛型是运行时检查：dynamic 会在消费点
  // 炸 TypeError ⇒ 端脑面整条没发出去（「编译过 ≠ 运行过」的真身）。
  //
  // ⚠️⚠️ **本地模型绝不进 `providers`**（2026-12-03「本地也要按枚选」
  // 刀）：那一列会被端脑 `register_remote_llm` 注册成**远端引擎**
  // ⇒ ⇒ 本地那一枚会被打成「大脑自调用」（base_url 指向大脑自己）⇒ ⇒
  // 本地只走 `default_model` / `lobe_models`（叶区请求时用的模型 id ＝
  // neuron 注册表里的裸名）。
  final providers = <Map<String, String>>[];
  final seenModels = <String>{};
  for (final o in options) {
    if (o.isLocal) continue;
    if (!seenModels.add(o.model)) continue;
    providers.add({'id': o.id, 'base_url': o.baseUrl, 'model': o.model});
  }

  // 全局默认：auto ⇒ 第一条可对话选项（老行为，不破坏兼容）。
  // ⚠️ **本地按枚选**：`local:<id>` ⇒ `default_model` 就是那一枚的裸名
  // （neuron 注册表认它）⇒ ⇒ 叶区请求时点名它。
  final defaultModel = effectiveModelIdOf(routing.defaultSource, options);

  // per-lobe 覆盖：值是上游模型 id；`null` = 该叶区强制本地。
  final lobeModels = <String, dynamic>{};
  for (final entry in routing.lobeOverrides.entries) {
    final source = entry.value;
    if (source.isAuto) continue; // 「跟随全局默认」= 不进表
    // ⚠️⚠️ **本地「点名那一枚」≠ 强制本地**（2026-12-03「本地也要按枚
    // 选」刀）：`local:<id>` 要发的是**那枚的裸名**（叶区请求时点名它）
    // ⇒ ⇒ 只有**裸 `local`**（笼统的「本地权重，不点名哪一枚」）才发
    // `null`（强制本地 ⇒ 叶区自己去目录里挑）⇒ ⇒ 判据顺序不能反：
    // 先问「点名了吗」，再问「是不是本地」。
    if (source.isLocal && source.localModel == null) {
      // ⚠️ **旧存值（笼统 `local`）⇒ 能点名就点名那一枚**（与 [resolve]
      // 同一格）—— 界面显示的那一枚就是下发链算的那一枚。
      //
      // ⚠️⚠️ **本地候选为空 ⇒ 保持旧契约（null = 强制本地）** ——
      // 「候选为空」**分不清**是「真没有本地模型」还是「本地那一面
      // 读失败/超时」⇒ ⇒ 拿它当「覆盖作废」会把用户显式设的「这一叶
      // 区走本地」静默改成跟全局默认（可能云端）⇒ ⇒ **不许**。
      lobeModels[entry.key] = firstLocalChatOption(options)?.model;
      continue;
    }
    final id = upstreamModelIdOf(source, options);
    // 供应商被删了 ⇒ 那个覆盖作废 ⇒ 回到跟随全局默认（跟界面显示一致）。
    if (id == null) continue;
    lobeModels[entry.key] = id;
  }

  return {
    'providers': providers,
    'default_model': defaultModel,
    'lobe_models': lobeModels,
  };
}

/// 设置仓储（测试可以覆盖它）。
final appSettingsRepositoryProvider = Provider<AppSettingsRepository>((ref) {
  return AppSettingsRepository();
});

class BrainModelSourceState {
  /// **全局默认**来源。
  final BrainModelSource source;

  /// per-lobe 覆盖（叶区名 → 来源）。
  final Map<String, BrainModelSource> lobeOverrides;

  /// **分档默认模型**（能力词 → 上游模型 id）。
  final Map<String, String> capabilityDefaults;

  /// **per-lobe 分档覆盖**（叶区名 → 能力词 → 引擎 id）。
  final Map<String, Map<String, String>> lobeCapabilityOverrides;

  final bool isLoading;
  final String? error;

  const BrainModelSourceState({
    this.source = const BrainModelSource.auto(),
    this.lobeOverrides = const {},
    this.capabilityDefaults = const {},
    this.lobeCapabilityOverrides = const {},
    this.isLoading = false,
    this.error,
  });

  BrainModelSourceState copyWith({
    BrainModelSource? source,
    Map<String, BrainModelSource>? lobeOverrides,
    Map<String, String>? capabilityDefaults,
    Map<String, Map<String, String>>? lobeCapabilityOverrides,
    bool? isLoading,
    String? error,
    bool clearError = false,
  }) {
    return BrainModelSourceState(
      source: source ?? this.source,
      lobeOverrides: lobeOverrides ?? this.lobeOverrides,
      capabilityDefaults: capabilityDefaults ?? this.capabilityDefaults,
      lobeCapabilityOverrides:
          lobeCapabilityOverrides ?? this.lobeCapabilityOverrides,
      isLoading: isLoading ?? this.isLoading,
      error: clearError ? null : (error ?? this.error),
    );
  }

  /// 某个叶区的**有效**来源（覆盖优先于全局默认）。
  ///
  /// ⚠️ 这是**原始查找**，不处理「覆盖指向的供应商被删了」那种情况 ——
  /// 要「实际生效」的值请用 [effectiveLobeSource]。
  BrainModelSource effectiveFor(String lobe) =>
      lobeOverrides[lobe] ?? source;

  /// 整份路由。
  BrainModelRouting get routing => BrainModelRouting(
        defaultSource: source,
        lobeOverrides: lobeOverrides,
        // ⚠️ **分档默认模型**必须跟着走 ⇒ ⇒ 否则「路由」这一层会把它
        // 悄悄丢掉 ⇒ ⇒ 下发时变成「没配」⇒ ⇒ 失败长得像成功。
        capabilityDefaults: capabilityDefaults,
        // ⚠️ **per-lobe 分档覆盖**同理 —— 掉了就等于「用户配了、没下发」。
        lobeCapabilityOverrides: lobeCapabilityOverrides,
      );
}

/// 「大脑用哪个模型来源」的选择。
///
/// 这个选择**只存不生效** —— 生效要靠重启大脑（见
/// `EncephalonMobileNotifier.applyModelRouting`）。
class BrainModelSourceNotifier extends StateNotifier<BrainModelSourceState> {
  final AppSettingsRepository _settings;

  /// 首次加载完成。宿主（嵌入式大脑启动）要等它 —— 不等会读到「用户还没
  /// 选过」而误判。
  late final Future<void> ready;

  BrainModelSourceNotifier(this._settings) : super(const BrainModelSourceState()) {
    ready = _load();
  }

  Future<void> _load() async {
    state = state.copyWith(isLoading: true, clearError: true);
    try {
      final raw = await _settings.get(BrainModelSource.routingSettingKey);
      if (raw != null) {
        final routing = BrainModelRouting.decode(raw);
        state = state.copyWith(
          source: routing.defaultSource,
          lobeOverrides: routing.lobeOverrides,
          capabilityDefaults: routing.capabilityDefaults,
          lobeCapabilityOverrides: routing.lobeCapabilityOverrides,
          isLoading: false,
        );
        return;
      }

      // **老键迁移**：以前只有一个全局来源（`brain_model_source`）。
      // 读出来当全局默认，顺手写进新键（迁移是幂等的）。
      final legacy = await _settings.get(BrainModelSource.settingKey);
      final routing = BrainModelRouting(
        defaultSource: BrainModelSource.parse(legacy),
      );
      await _settings.set(BrainModelSource.routingSettingKey, routing.encode());
      state = state.copyWith(
        source: routing.defaultSource,
        lobeOverrides: routing.lobeOverrides,
        isLoading: false,
      );
    } catch (e) {
      state = state.copyWith(isLoading: false, error: e.toString());
    }
  }

  /// 记下**全局默认**来源。
  Future<void> setSource(BrainModelSource source) async {
    state = state.copyWith(source: source, clearError: true);
    await _persist();
  }

  /// 记下**某一类能力**的默认模型（能力词 → 上游模型 id）。
  ///
  /// 传 null ⇒ 删掉这一档（那一档回到「没指定」⇒ 端脑按老路走）。
  ///
  /// ⚠️ **持久副本在客户端** —— 与「来源」同一套路（客户端持 durable
  /// 副本、开机下发）⇒ ⇒ 重启不丢。
  Future<bool> setCapabilityDefault(String capability, String? model) async {
    final defaults = Map<String, String>.from(state.capabilityDefaults);
    final id = model?.trim() ?? '';
    if (id.isEmpty) {
      defaults.remove(capability);
    } else {
      defaults[capability] = id;
    }
    state = state.copyWith(capabilityDefaults: defaults, clearError: true);
    // ⚠️ **返回「存没存住」** —— 端脑那份是权威、本地这份只是「开机重下发」
    // 的副本 ⇒ ⇒ 存不住 ≠ 这次没生效 ⇒ ⇒ 但界面**必须说真话**（否则用户
    // 以为「持久了」，重启一次设置全丢 ⇒ ⇒ **失败长得像成功**）。
    return _persist();
  }

  /// 记下某个叶区的覆盖。
  ///
  /// 传 [BrainModelSource.auto] 等于「跟随全局默认」⇒ 删掉这条覆盖。
  Future<void> setLobeOverride(String lobe, BrainModelSource source) async {
    final overrides = Map<String, BrainModelSource>.from(state.lobeOverrides);
    if (source.isAuto) {
      overrides.remove(lobe);
    } else {
      overrides[lobe] = source;
    }
    state = state.copyWith(lobeOverrides: overrides, clearError: true);
    await _persist();
  }

  /// 把本地 durable 副本换成**端脑刚接受的那两份**（分档全局 ＋ 逐叶区）。
  ///
  /// ⚠️ 写路径的顺序是「先端脑、后本地」—— 这里存的**不是**用户本机的
  /// 一份小表，而是**合并后的整份**（含别的客户端设的格）⇒ ⇒ 开机重放
  /// 不会把对方抹掉（本地副本的角色是「重放源」，存窄了＝重放时丢格子）。
  ///
  /// ⚠️ **返回「存没存住」** —— 与 [setCapabilityDefault] 同一条纪律：
  /// 端脑那份已经是权威，存不住 ≠ 这次没生效，但界面**必须说真话**
  /// （「已下发到大脑，但本地副本没存住 —— 重启后这一档会回到默认」）。
  Future<bool> replaceCapabilitySnapshot({
    required Map<String, String> defaults,
    required Map<String, Map<String, String>> lobeDefaults,
  }) async {
    state = state.copyWith(
      capabilityDefaults: defaults,
      lobeCapabilityOverrides: lobeDefaults,
      clearError: true,
    );
    return _persist();
  }

  /// 去掉某个叶区的覆盖（回到「跟随全局默认」）。
  Future<void> clearLobeOverride(String lobe) async {
    if (!state.lobeOverrides.containsKey(lobe)) return;
    final overrides = Map<String, BrainModelSource>.from(state.lobeOverrides)
      ..remove(lobe);
    state = state.copyWith(lobeOverrides: overrides, clearError: true);
    await _persist();
  }

  /// 落盘。**返回「存没存住」** —— 失败时也把原因放进 [state.error]。
  Future<bool> _persist() async {
    try {
      await _settings.set(
        BrainModelSource.routingSettingKey,
        state.routing.encode(),
      );
      // 老键同步一份全局默认 —— 老版本 App 读得到。
      if (state.source.isAuto) {
        await _settings.remove(BrainModelSource.settingKey);
      } else {
        await _settings.set(BrainModelSource.settingKey, state.source.raw!);
      }
      return true;
    } catch (e) {
      state = state.copyWith(error: e.toString());
      return false;
    }
  }
}

final brainModelSourceProvider =
    StateNotifierProvider<BrainModelSourceNotifier, BrainModelSourceState>((ref) {
  return BrainModelSourceNotifier(ref.watch(appSettingsRepositoryProvider));
});

/// 端脑给的**分档默认模型**视图 —— 能力词表 ＋ 当前默认值。
///
/// ⚠️ **词表来自端脑**（`GET /api/telencephalon/lobes/capability-defaults`
/// 把合法能力词一起回来）⇒ ⇒ 客户端**不自己造词** ⇒ ⇒ 端脑加了新能力，
/// 这里自动多一行。
class CapabilityDefaultsView {
  /// 合法能力词（llm / asr / tts …）。
  final List<String> capabilities;

  /// **按引擎 id 解析**的能力词（asr / tts）—— 端脑说了算。
  ///
  /// ⚠️ 客户端**不许自己造**这张表 ⇒ ⇒ 也不许拿目录面（能下载的权重清单）
  /// 去填这几档 ⇒ ⇒ 那套 id 端脑解析不到 ⇒ ⇒ **存得进去、用不了**。
  final List<String> engineResolved;

  /// 那些档**此刻已注册**的引擎 id（能力词 → id 列表）。
  ///
  /// ⚠️ **空列表 = 这台大脑此刻没注册这类引擎**（不是「没有这个能力」）。
  final Map<String, List<String>> registered;

  /// **哪些能力档支持逐叶区覆盖**（端脑说的）—— null ＝ 老端脑没这个字段。
  ///
  /// ⚠️ 与 [engineResolved] **是两件事，不许互相顶替**：那一列说的是
  /// 「这一档的**默认模型**是按引擎 id 到注册表解析」，这一列说的是
  /// 「这一档**逐叶区**的覆盖有没有人读」⇒ ⇒ 分列两个字段。
  ///
  /// ⚠️ **null ≠ 空列表**：null ＝ 端脑**没说**（老端脑 ⇒ ⇒ 退回旧口径
  /// [engineResolved]）；空列表 ＝ 端脑**说了**「一档都不支持逐叶区覆盖」。
  final List<String>? perLobeCapable;

  /// **「全局默认模型」那张表里真的有读者**的那几档（能力词）—— 端脑说
  /// 的（2026-11-22 新增）。
  ///
  /// ⚠️ **与 [engineResolved] 是两件事，不许互相顶替** —— 那一列说的是
  /// 「这一档的默认模型**按引擎 id 到注册表**解析」；这一列说的是
  /// 「**全局默认**这一格有没有人读」⇒ ⇒ 客户端据此决定**给不给全局
  /// 下拉**。
  ///
  /// ⚠️ **翻译那一档在这一列里、却不在 `served` 里** —— 端脑自己**不服务**
  /// 翻译（它是个话头处理器，不是模型）⇒ ⇒ 但**颞叶进程**读它的全局
  /// 默认 ⇒ ⇒ 「端脑服务」与「全局默认有人读」**确实是两句话**。
  ///
  /// ⚠️ **null ＝ 端脑没说**（老端脑没这个字段）⇒ ⇒ 退回旧口径
  /// （[engineResolved]）；**空列表 ＝ 端脑说了「一档都不支持」**。
  final List<String>? globalDefaultConsumed;

  /// **端脑此刻服务的那几档**（能力词）。
  ///
  /// ⚠️ 「词表里有」与「端脑服务」是**两句话**：`video_gen`（第 10 档）在
  /// 词表里，但端脑 → neuron 整条链**没有视频生成端点**⇒ ⇒ 客户端据此把
  /// 那一档标成「此刻调不了」。
  ///
  /// ⚠️ **老端脑没这个字段** ⇒ ⇒ 空表 ⇒ ⇒ 客户端退回产品事实（见
  /// [telencephalonUnservedTiers]）。
  final List<String> served;

  /// **「模型 id → 内置音色」目录**（2026-11-21 音色刀）—— 端脑经 synapse
  /// 出厂音色表（每枚 id 都有探针出处）解析供应商的有效模型清单。
  /// **没有清单的模型不在表里** ⇒ ⇒ 界面如实说「这一档没有内置音色清单」，
  /// 不画空下拉（用户原话「每个 tts 模型都有内置的音色……无法被选择」）。
  final Map<String, List<String>> voices;

  const CapabilityDefaultsView({
    this.capabilities = const [],
    this.engineResolved = const [],
    this.registered = const {},
    this.perLobeCapable,
    this.globalDefaultConsumed,
    this.served = const [],
    this.voices = const {},
  });

  factory CapabilityDefaultsView.fromJson(Map<String, dynamic> json) {
    final capabilities = <String>[];
    final rawCaps = json['capabilities'];
    if (rawCaps is List) {
      for (final c in rawCaps) {
        if (c is String && c.trim().isNotEmpty) capabilities.add(c.trim());
      }
    }
    // ⚠️⚠️ **`defaults` / `lobe_defaults` 不在这里了**（2026-11-20）——
    // 默认模型那份**迁到大脑面**（用户裁决：「所有的默认模型都在大脑配置所有
    // 的种类」）⇒ ⇒ 这一面只说「大脑有哪些档」⇒ ⇒ 当前默认值从**大脑面**
    // 读（[BrainModelDefaultsView]）⇒ ⇒ 混在一处读 ⇒ ⇒ 读到空表
    // （失败长得像成功）。
    // ⚠️ **engine_resolved / registered** —— 两套 id 命名空间的分界线。
    final engineResolved = <String>[];
    final rawEngineResolved = json['engine_resolved'];
    if (rawEngineResolved is List) {
      for (final c in rawEngineResolved) {
        if (c is String && c.trim().isNotEmpty) engineResolved.add(c.trim());
      }
    }
    final registered = <String, List<String>>{};
    final rawRegistered = json['registered'];
    if (rawRegistered is Map) {
      rawRegistered.forEach((key, value) {
        if (value is! List) return;
        final ids = <String>[];
        for (final id in value) {
          if (id is String && id.trim().isNotEmpty) ids.add(id.trim());
        }
        registered['$key'] = ids;
      });
    }
    // ⚠️ **served** —— 端脑说服务哪几档（「词表里有」≠「端脑服务」）。
    final served = <String>[];
    final rawServed = json['served'];
    if (rawServed is List) {
      for (final c in rawServed) {
        if (c is String && c.trim().isNotEmpty) served.add(c.trim());
      }
    }
    // ⚠️ **per_lobe_capable**（端脑说哪几档支持逐叶区覆盖）——
    // **null ＝ 端脑没说**（老端脑没这个字段 ⇒ ⇒ 退回旧口径
    // [engineResolved]）；**空列表 ＝ 端脑说了「一档都不支持」**。
    // ⚠️ 这两个形状**不是一回事** ⇒ ⇒ 不许把 null 归一成空列表。
    List<String>? perLobeCapable;
    final rawPerLobeCapable = json['per_lobe_capable'];
    if (rawPerLobeCapable is List) {
      perLobeCapable = <String>[
        for (final c in rawPerLobeCapable)
          if (c is String && c.trim().isNotEmpty) c.trim(),
      ];
    }
    // ⚠️ **global_default_consumed**（2026-11-22）—— 「全局默认有人读」的
    // 那几档 —— 客户端据此决定**给不给全局下拉**（视频 / 翻译那两档就靠它
    // 才出现在界面上）。
    // ⚠️ **null ＝ 端脑没说**（老端脑没这个字段）⇒ ⇒ 退回旧口径；
    // **空列表 ＝ 端脑说了「一档都不支持」**。
    List<String>? globalDefaultConsumed;
    final rawGlobalDefaultConsumed = json['global_default_consumed'];
    if (rawGlobalDefaultConsumed is List) {
      globalDefaultConsumed = <String>[
        for (final c in rawGlobalDefaultConsumed)
          if (c is String && c.trim().isNotEmpty) c.trim(),
      ];
    }
    // ⚠️ **voices**（2026-11-21）—— 模型 id → 内置音色清单；老端脑没这个
    // 字段 ⇒ 空表（界面如实说「没有清单」）。
    final voices = <String, List<String>>{};
    final rawVoices = json['voices'];
    if (rawVoices is Map) {
      rawVoices.forEach((model, list) {
        if (list is! List) return;
        final ids = <String>[
          for (final v in list)
            if (v is String && v.trim().isNotEmpty) v.trim(),
        ];
        if (ids.isNotEmpty) voices['$model'] = ids;
      });
    }
    return CapabilityDefaultsView(
      capabilities: capabilities,
      engineResolved: engineResolved,
      registered: registered,
      perLobeCapable: perLobeCapable,
      globalDefaultConsumed: globalDefaultConsumed,
      served: served,
      voices: voices,
    );
  }
}

/// **大脑面那份默认模型配置**（2026-11-20）—— 全局分档默认 ＋ 逐叶区自定义。
///
/// ⚠️ **默认模型的唯一真源在大脑面** —— 用户原话：「所有的默认模型都在大脑
/// 配置所有的种类；端脑如果保留，也只是单纯继承叶区的自定义配置，最好也
/// 存储在大脑这一层」⇒ ⇒ 端脑面那条 capability-defaults **下线**了 ⇒ ⇒
/// 这一面**替代**它。
///
/// ⚠️ **两件事分居两面**（不许混回一条路由）—— 端脑面说「有哪些档」，大脑面
/// 说「用哪个」⇒ ⇒ 混了「谁说了算」就又变回没定。
class BrainModelDefaultsView {
  /// 全局分档默认（能力词 → 上游模型 id）—— **所有种类**。
  final Map<String, String> defaults;

  /// **逐叶区的分档覆盖**（叶区 → 能力词 → 模型 id）。
  ///
  /// ⚠️ **大脑面是权威**，本地那份只是「开机重下发」的 durable 副本 ⇒ ⇒
  /// 显示时**先看这里**（别处改过的配置要看得见）。
  final Map<String, Map<String, String>> lobeDefaults;

  /// **TTS 音色**（2026-11-21 音色刀）—— 用户选的那枚 voice id；
  /// null = 没选（voice 面回落族默认）。真源在大脑面，端脑只继承。
  final String? ttsVoice;

  const BrainModelDefaultsView({
    this.defaults = const {},
    this.lobeDefaults = const {},
    this.ttsVoice,
  });

  factory BrainModelDefaultsView.fromJson(Map<String, dynamic> json) {
    final defaults = <String, String>{};
    // ⚠️ **载荷形状**：`{defaults: {defaults: {...}}, lobe_models: {lobe_models: {...}}}`
    // ⇒ ⇒ 值在**里层**那个 `defaults` / `lobe_models` 里（Rust 那两格是
    // 结构体 ⇒ ⇒ serde 把它们各包一层）⇒ ⇒ 两层都要认（外层缺 ⇒ 兼容旧形）。
    final outerDefaults = json['defaults'];
    final rawDefaults = outerDefaults is Map && outerDefaults['defaults'] is Map
        ? outerDefaults['defaults'] as Map
        : outerDefaults;
    if (rawDefaults is Map) {
      rawDefaults.forEach((key, value) {
        // ⚠️ 值只认**非空字符串** ⇒ ⇒ 坏数据不进来（空串 = 配了但没配）。
        if (value is String && value.trim().isNotEmpty) {
          defaults['$key'] = value.trim();
        }
      });
    }
    final lobeDefaults = <String, Map<String, String>>{};
    final outerLobes = json['lobe_models'] ?? json['lobe_defaults'];
    final rawLobes = outerLobes is Map && outerLobes['lobe_models'] is Map
        ? outerLobes['lobe_models'] as Map
        : (outerLobes is Map && outerLobes['lobe_defaults'] is Map
            ? outerLobes['lobe_defaults'] as Map
            : outerLobes);
    if (rawLobes is Map) {
      rawLobes.forEach((lobe, caps) {
        if (caps is! Map) return;
        final one = <String, String>{};
        caps.forEach((cap, id) {
          if (id is String && id.trim().isNotEmpty) one['$cap'] = id.trim();
        });
        if (one.isNotEmpty) lobeDefaults['$lobe'] = one;
      });
    }
    // ⚠️ **tts_voice**（2026-11-21）—— 空串当缺席（「配了但没配」不进来）。
    final rawVoice = json['tts_voice'];
    final ttsVoice =
        rawVoice is String && rawVoice.trim().isNotEmpty ? rawVoice.trim() : null;
    return BrainModelDefaultsView(
      defaults: defaults,
      lobeDefaults: lobeDefaults,
      ttsVoice: ttsVoice,
    );
  }
}

/// 某一档能力的**一条候选模型**。
class CapabilityModelCandidate {
  /// **上游模型 id** —— 端脑按 id 选引擎（`asr_registry.runtime_for(id)`）
  /// ⇒ ⇒ 这里必须存**端脑认的那个 id**，不是显示名。
  final String id;

  /// 显示名（供应商名 · 模型名）—— 只给人看。
  final String label;

  /// 这条候选来自**云供应商**还是**内置 neuron 目录**（本地权重）。
  ///
  /// ⚠️ asr/tts 档并目录面 id 时，**只有云供应商的 id 端脑真的解析得到**
  /// （先查云供应商模型表 ⇒ 代理云端）；内置目录的本地 id（`whisper-base`
  /// 那套）要**注册**了才能用 ⇒ ⇒ 并进来就是「存得进去、用不了」
  /// （2026-11-09 实测根因——别让它回来）。缺省 false ＝ 内置/本地。
  final bool cloud;

  /// ⚠️ **盘上真的有吗**（端脑那一条 `available`）—— **只对本地那一半**
  /// 有意义（云模型不在本机跑 ⇒ 端脑那边恒 true）。
  ///
  /// ⚠️ **false ＝ 目录里有、还没下载** ⇒ ⇒ 选了也跑不起来（端脑按 id 去
  /// 引擎注册表找 ⇒ 没下载就没注册 ⇒ `ModelNotRegistered`）⇒ ⇒ **不许进
  /// 下拉**（2026-12-06 用户逐字：「生成图片的模型我没有下载 mossimage
  /// 但是还是能选是为什么」）。
  ///
  /// ⚠️ **null ＝ 端脑没给这字段**（老端脑）⇒ ⇒ 照旧可选 —— 「判不了」
  /// 不许被当成「没有」。
  final bool? available;

  const CapabilityModelCandidate({
    required this.id,
    required this.label,
    this.cloud = false,
    this.available,
  });
}

/// 把大脑供应商目录里的模型**按能力分组**（纯函数 ⇒ 可单测）。
///
/// ⚠️ **候选来自目录里**模型的 `capability` 标注 ⇒ ⇒ 分组口径与
/// 「这条模型是什么类型」是同一份数据 ⇒ ⇒ 界面不会出现「这一档的模型
/// 其实是对话模型」这种自相矛盾。
///
/// ⚠️ **未知能力词 ⇒ 空列表**（不是「全塞进去」）—— 界面上一个看不懂的
/// 词下面挂一堆模型，比没有这一行更糟。
Map<String, List<CapabilityModelCandidate>> capabilityCandidatesByCapability(
  List<RegisteredProvider> providers,
) {
  final out = <String, List<CapabilityModelCandidate>>{};
  for (final p in providers) {
    for (final m in p.models) {
      final cap = (m.capability ?? '').trim().toLowerCase();
      if (cap.isEmpty) continue;
      final id = m.id.trim();
      if (id.isEmpty) continue;
      final list = out.putIfAbsent(cap, () => <CapabilityModelCandidate>[]);
      // 同一条模型在目录里出现两次（多个供应商都提供它）⇒ ⇒ 只留一条。
      if (list.any((c) => c.id == id)) continue;
      list.add(CapabilityModelCandidate(
        id: id,
        label: '${p.name} · ${m.name}',
        // ⚠️ 内置 neuron 目录（`builtin: true`）的 id 是**本地权重**（要
        // 注册了才能用），云供应商的 id 端脑能按 id 代理 ⇒ 分开记。
        cloud: !p.builtin,
        // ⚠️ **盘上真的有吗** —— 内置目录那一条带的是 neuron's
        // `available`（端脑从 `catalog_models_from_state` 原样搬的）
        // ⇒ ⇒ 不带上它 ⇒ ⇒ 没下载的权重照样进下拉（2026-12-06 那一刀）。
        available: m.available,
      ));
    }
  }
  return out;
}

/// 构造「要下发给端脑的那一份」分档默认。
///
/// ⚠️ 端脑那一面是**整份替换** ⇒ ⇒ 所以基线必须是「本地副本 ∪ 端脑当前值」
/// ⇒ ⇒ 否则会把**另一边**已有的档位抹掉（用户在端脑那边设过 asr，App 这边
/// 没记 ⇒ ⇒ 一次保存就把 asr 抹了）。
///
/// ⚠️ 改的那一档：空值 ⇒ ⇒ **删掉这一档**（不是「配成空串」—— 空串在端脑
/// 那边会被 400 拒掉）。
Map<String, String> mergeCapabilityDefaultsForPush({
  required Map<String, String> local,
  required Map<String, String> remote,
  required String capability,
  required String? model,
}) {
  final next = <String, String>{...local, ...remote};
  final id = (model ?? '').trim();
  if (id.isEmpty) {
    next.remove(capability);
  } else {
    next[capability] = id;
  }
  return next;
}

/// 两份逐叶区分档覆盖的**并集**（同一格以 [remote] 为准）。
///
/// ⚠️ **这条规则只许有一处实现** —— 分档默认面的两个写者（本机的用户改动
/// 与开机重放）都必须走这里：各自内联一份「`{...local, ...remote}`」看着
/// 等价，实际会漂（漂了就是「本机一次写抹掉对方写的格子」）。
Map<String, Map<String, String>> unionLobeDefaults(
  Map<String, Map<String, String>> local,
  Map<String, Map<String, String>> remote,
) {
  final next = <String, Map<String, String>>{
    for (final e in local.entries) e.key: Map<String, String>.from(e.value),
  };
  for (final e in remote.entries) {
    next[e.key] = {...(next[e.key] ?? const <String, String>{}), ...e.value};
  }
  return next;
}

/// 两份分档默认的并集（同一格以 [remote] 为准）—— 同一条规则的全局档版。
Map<String, String> unionCapabilityDefaults(
  Map<String, String> local,
  Map<String, String> remote,
) {
  return {...local, ...remote};
}

/// 构造「要下发给端脑的那一份」**逐叶区分档覆盖**（`lobe_defaults`）。
///
/// ⚠️ 基线 = **本地副本 ∪ 端脑当前值**（[unionLobeDefaults]）⇒ ⇒ 只拿本地
/// 那份去发 ⇒ ⇒ **整份替换会把另一边设的覆盖抹掉**（与
/// [mergeCapabilityDefaultsForPush] 同一条纪律的两层版）。
///
/// ⚠️ 改的那一格**以本地的这次动作为准**：给了值 ⇒ 覆盖；给空 ⇒
/// **删掉这一格**（不是「空串」—— 端脑会 4006 拒掉）。删完这个叶区
/// 最后一格 ⇒ 整个叶区键退出表（空 inner 在端脑那边是 4006 族的形状）。
Map<String, Map<String, String>> mergeLobeDefaultsForPush({
  required Map<String, Map<String, String>> local,
  required Map<String, Map<String, String>> remote,
  required String lobe,
  required String capability,
  required String? model,
}) {
  final next = unionLobeDefaults(local, remote);
  final one = Map<String, String>.from(next[lobe] ?? const <String, String>{});
  final id = (model ?? '').trim();
  if (id.isEmpty) {
    one.remove(capability);
  } else {
    one[capability] = id;
  }
  if (one.isEmpty) {
    next.remove(lobe);
  } else {
    next[lobe] = one;
  }
  return next;
}

/// 两份逐叶区分档覆盖**内容相同**吗？
///
/// ⚠️ 不能用 `==` —— Dart 的 `Map.==` 是**身份**比较，两份内容一样的
/// 不同实例永远不等。拿它判「有没有变化」⇒ ⇒ 每次下发都会多写一次盘
/// （不坏，但白写；而且会让人以为「变化检测」在工作，其实恒真）。
bool sameLobeDefaults(
  Map<String, Map<String, String>> a,
  Map<String, Map<String, String>> b,
) {
  if (identical(a, b)) return true;
  if (a.length != b.length) return false;
  for (final e in a.entries) {
    final other = b[e.key];
    if (other == null) return false;
    if (other.length != e.value.length) return false;
    for (final cap in e.value.entries) {
      if (other[cap.key] != cap.value) return false;
    }
  }
  return true;
}

/// 两份分档默认**内容相同**吗（同一族：`Map.==` 不可信）。
bool sameCapabilityDefaults(
  Map<String, String> a,
  Map<String, String> b,
) {
  if (identical(a, b)) return true;
  if (a.length != b.length) return false;
  for (final e in a.entries) {
    if (b[e.key] != e.value) return false;
  }
  return true;
}

/// 一条**可选项**（端脑认的那个 id ＋ 显示名）。
class CapabilityCandidateOption {
  final String id;
  final String label;

  /// **此刻这台大脑能不能真的用它**。
  final bool usableNow;

  /// ⚠️⚠️ **内存账本判「这台机器装不下」**（2026-12-05）—— **真**＝置灰
  /// （选了也会被拒）；**false/null ＝ 装得下或判不了** ⇒ 不许置灰。
  /// ⚠️ **只对本地那一半有意义**（云模型不在本机跑，账本管不到）。
  final bool memoryBlocked;

  /// 置灰那一行的说明原话（「需要 ~13.1 GB，本机预算 12.9 GB」）。
  final String? memoryNote;

  const CapabilityCandidateOption({
    required this.id,
    required this.label,
    this.usableNow = true,
    this.memoryBlocked = false,
    this.memoryNote,
  });
}

/// **按引擎 id 解析、但目录面的 id 端脑也解析得到**的那几档。
///
/// ⚠️ 三档全收（2026-11-14，小米 MiMo 那刀后）—— 端脑的分流现在是「先拿
/// 解析出的 id 去**云供应商模型表**里找 ⇒ 命中就代理云端；否则才进本地
/// 引擎注册表」：
/// · `image_gen`：`api/images.rs` 一直有云腿 ⇒ 目录面（供应商目录里标了
///   `image_gen` 的模型 id）在那一档**是真的能用**的；
/// · `asr` / `tts`：`api/voice.rs` 2026-11-14 起补上了同一形状的云腿
///   （`/audio/transcriptions` / `/audio/speech`，key 不出大脑）⇒ 供应商
///   目录里标了这两档的云模型 id（小米 MiMo 的 `mimo-v2.5-tts` /
///   `mimo-v2.5-asr`）同样**真的能用**。
///
/// ⚠️ 历史教训仍然成立（2026-11-09 实测的根因）：**voice 只认本地注册表
/// 的年代**，目录面 id 收进来就是「存得进去、用不了」⇒ ⇒ 那一刀把 asr/tts
/// 挡在外面是对的；**云腿落地之后**，挡在外面就成了「用户少看到一半能用
/// 的模型」⇒ ⇒ 两刀是一对，缺谁都不行。
///
/// ⚠️ **`video_gen` 在列**（2026-11-21）—— 端脑 `api/videos.rs` 的门面
/// 走「先查云供应商模型表 ⇒ 命中代理云端」这同一条分流（与 images/voice
/// 逐字同形，U+3796 匹配器实测过）⇒ ⇒ 目录面标了 `video_gen` 的云模型 id
/// （MiniMax-H3 那族）**真的能用**；不在列时能力页连那一行都凑不齐
/// （用户原话：「视频模型……无法被选择」）。
///
/// ⚠️ 与桌面端 `capabilityDefaults.ts` 的 `CATALOG_RESOLVED_TIERS`
/// **必须一模一样**（两端纯模块同源，改一边就改另一边）。
const Set<String> catalogResolvedTiers = {'image_gen', 'asr', 'tts', 'video_gen'};

/// [catalogResolvedTiers] 之中，目录面**只并「云供应商」条目**的那几档。
///
/// ⚠️ `asr` / `tts` 在列：内置 neuron 目录的本地 id（`whisper-base` /
/// `voxcpm2` 那套）端脑按 id **解析不到**（那是另一套命名空间——已注册面
/// 才算数）⇒ ⇒ 并进来就是「存得进去、用不了」（2026-11-09 实测根因）。
/// 云供应商的 id（小米 MiMo 的 `mimo-v2.5-tts`）走云端代理 ⇒ 真的能用。
/// ⚠️ `image_gen` **不在**：内置目录的 imagegen 条目（`moss-image`）在
/// imagegen 注册表那套同名 ⇒ 维持原状（整档并）。
///
/// ⚠️ **`video_gen` 在列**（2026-11-21）—— 视频档**没有本地引擎命名空间**
/// （`videos.rs` 只查云供应商表；内置目录若混进本地 id ⇒ 存得进去、必失败）
/// ⇒ ⇒ 只并云供应商条目。
///
/// ⚠️ 与桌面端 `capabilityDefaults.ts` 的 `CLOUD_ONLY_UNION_TIERS`
/// **必须一模一样**（两端纯模块同源，改一边就改另一边）。
const Set<String> cloudOnlyUnionTiers = {'asr', 'tts', 'video_gen'};

/// **候选取「已注册面」的那几档**（端脑 `engine_resolved` 说的那几档之外）。
///
/// ⚠️ `vision` / `forecast`：端脑把这两档**此刻已注册**的引擎 id 下发到
/// `registered`（neuron 的 `vision_registry` / `chronos2_registry`）⇒ ⇒
/// 候选取**已注册面** ⇒ ⇒ **不许**拿目录面（能下载的权重清单）那套 id 去
/// 填 ⇒ ⇒ 那是「**存得进去、用不了**」（2026-11-09 那族病的同形复发）。
///
/// ⚠️ 这两档**不并**目录面（不像 [catalogResolvedTiers] 那几档）—— 端脑
/// 没有为它们开「云供应商那条腿」⇒ ⇒ 目录面的 id 端脑解析不到。
const Set<String> registeredFaceTiers = {'vision', 'forecast'};

/// **端脑整条链没有服务路径的那几档**（产品事实，不随端脑版本变）。
///
/// ⚠️ `video_gen`：**老**端脑没有视频门面（官方那套是**两步**：创建 ⇒
/// 查询，不是一次 POST）⇒ ⇒ 老端脑那一档配了也调不通。
///
/// ⚠️⚠️ **新端脑（2026-11-17 起）自己有门面**（端脑代理官方那两步）⇒ ⇒
/// 它的 `served` 里**有** `video_gen` ⇒ ⇒ **以端脑为准** ⇒ ⇒ 这一档
/// 自动放行。
///
/// ⚠️ **只当兜底** —— 端脑若下发了 `served`（哪几档它真服务），以端脑
/// 为准（那是单一真源）⇒ ⇒ 端脑加门面，这一档自动放行（**不需要改这里**）。
///
/// ⚠️ 与桌面端 `capabilityDefaults.ts` 的 `TELEENCEPHALON_UNSERVED_TIERS`
/// **必须一模一样**（两端纯模块同源，改一边就改另一边）。
const Set<String> telencephalonUnservedTiers = {'video_gen'};

/// 端脑此刻服务这一档吗。
///
/// ⚠️ 判据的顺序：**端脑说的为准**（`served`）→ ⇒ 没有才退回产品事实
/// （[telencephalonUnservedTiers]）⇒ ⇒ 老端脑不会让 `video_gen` 变成「可用」。
bool isServedCapability(String cap, List<String>? served) {
  if (served != null && served.isNotEmpty) return served.contains(cap);
  return !telencephalonUnservedTiers.contains(cap);
}

/// 每档的**可选项** —— 端脑说哪几档按引擎 id 解析，就按哪套命名空间取。
///
/// ⚠️⚠️ **目录面 ≠ 已注册面**（2026-11-09 实测的根因）：
/// · 客户端候选来自**目录面**（`GET /models/providers` ⇒ neuron`s
///   `catalog_models_from_state`）⇒ ⇒ asr 的 id 形如 `whisper-base`；
/// · 端脑**真的解析引擎**时用的是**已注册面**（`asr_registry.runtime_for(id)`
///   ⇒ ⇒ 精确匹配已注册的 model_id）⇒ ⇒ 形如 `whisper-model`。
/// ⇒ ⇒ 两套只有 `sensevoice-small` / `voxcpm2` 恰好同名 ⇒ ⇒ 拿目录面去填
/// asr 档 ⇒ ⇒ 端脑永远解析不到 ⇒ ⇒ **存得进去、用不了**。
///
/// ⚠️ **不按引擎 id 解析的档 ⇒ 候选取目录面**（原样，不许被这一刀改掉）。
/// ⚠️ **[catalogResolvedTiers] 那几档（asr / tts / image_gen）是两套的并集**
/// —— 它们既有本地引擎注册表、又有云供应商那条腿；其中 **asr/tts 只并云
/// 供应商的条目**（[cloudOnlyUnionTiers]——内置目录的本地 id 端脑解析不到），
/// image_gen 维持整档并 ⇒ 只给一半 ⇒ 用户少看到一半能用的模型。
///
/// ⚠️ **[registeredFaceTiers] 那几档（vision / forecast）⇒ 候选取「已注册
/// 面」**（端脑把这两档已注册的 id 下发到 `registered`）⇒ ⇒ **不并**目录面
/// ⇒ ⇒ 目录面那套 id 是「存得进去、用不了」。
///
/// ⚠️ **翻译那一档（[translationCapability]）是「显式映射」**：翻译模型**就是
/// 一枚对话模型**（颞叶是拿它打 `/v1/chat/completions` 的）⇒ ⇒ 候选取
/// **目录面里 `llm` 那一档**（对话模型那批）⇒ ⇒ 这是**说得出理由**的映射，
/// 不是「找不到就随便塞」。
Map<String, List<CapabilityCandidateOption>> capabilityOptionsByCapability(
  Map<String, List<CapabilityModelCandidate>> catalog,
  List<String> engineResolved,
  Map<String, List<String>> registered, {
  Map<String, List<String>> localOnDisk = const <String, List<String>>{},
  Map<String, NeuronMemoryFit> fitById = const <String, NeuronMemoryFit>{},
  /// **目录面说「这一档不能服务」的模型 id → 原因**（裸名 id）。
  ///
  /// ⚠️⚠️ **这是 2026-12-08「WeVisOne 注册失败」那一刀带进来的**——
  /// 权重在盘上、但**那一族引擎没编进这一版产物** ⇒ ⇒ 目录面标
  /// `supported: false` ⇒ ⇒ 这一格**不许进任何一档的下拉** ⇒ ⇒ 选了也
  /// 起不来（失败长得像成功）。
  ///
  /// ⚠️ **真源是 neuron's `/v1/models`**（编译期真源：各档自己的
  /// `*Impl::parse`）⇒ ⇒ 客户端只搬运，不自己造一张表。
  Map<String, String> unsupportedById = const <String, String>{},
}) {
  final resolved = engineResolved.toSet();
  // ⚠️ **候选取「已注册面」的那几档** —— 端脑 `engine_resolved` 说的那几档
  // ＋ **`registered` 里出现的每一个键**（端脑只为 `REGISTRY_BACKED` 那几档
  // 下发键 ⇒ ⇒ 键本身就是「这一档有注册表」的声明——2026-11-21：
  // embedding / rerank 在这张键表里却不在旧硬编码名单里 ⇒ ⇒ 海马体两档的
  // 候选永远合成不出来，「契约通了、候选没通」）
  // ＋ [registeredFaceTiers]（vision / forecast 的老端脑兜底，兼容保留）。
  final registeredFace = {...resolved, ...registered.keys, ...registeredFaceTiers};
  // ⚠️⚠️ **置灰判定只对本地那一半**（2026-12-05）—— 云供应商的模型不在
  // 本机跑（账本管不到它）⇒ 目录候选里标了 `cloud` 的那批**永不置灰**。
  NeuronMemoryFit? fitFor(String cap, String id, {bool cloud = false}) {
    if (cloud) return null;
    return fitById[id];
  }

  /// **这条候选此刻可不可选** —— 判据是端脑那一列 `available`（盘上
  /// 真的有吗）。
  ///
  /// ⚠️ **只管本地那一半**（内置 neuron 目录）—— 云模型不在本机跑 ⇒ 端脑
  /// 那边恒 true ⇒ ⇒ 这一格对云条目**永远放行**。
  /// ⚠️ **null ＝ 端脑没给这字段**（老端脑）⇒ ⇒ **放行**（「判不了」不许
  /// 被当成「没有」）。
  ///
  /// ⚠️⚠️ **2026-12-06 用户逐字**：「生成图片的模型我没有下载 mossimage
  /// 但是还是能选」⇒ ⇒ 根因就是**这一格没有** ⇒ ⇒ 目录面里「还没下载」的
  /// 本地权重被整档并进下拉 ⇒ ⇒ 选它 ⇒ ⇒ 出图时端脑按 id 去引擎注册表
  /// 找 ⇒ ⇒ 没下载就没注册 ⇒ ⇒ `ModelNotRegistered`（**存得进去、用不了**）。
  /// ⚠️⚠️ **目录面说「这一档不能服务」⇒ ⇒ 也不许选**（2026-12-08 那一刀）
  /// —— 以前这一格只判 `available`（盘上有没有）⇒ ⇒ 「那一族引擎没编进
  /// 这一版产物」那一族模型照样能选 ⇒ ⇒ 选了必败。
  ///
  /// ⚠️ **云条目不受这一格管**（它不在本机跑 ⇒ ⇒ 目录面那一列管不到它）。
  bool selectable(CapabilityModelCandidate c) =>
      c.cloud || (c.available != false && !unsupportedById.containsKey(c.id));

  CapabilityCandidateOption optionOf(
    String cap,
    String id, {
    String? label,
    bool cloud = false,
  }) {
    final fit = fitFor(cap, id, cloud: cloud);
    return CapabilityCandidateOption(
      id: id,
      label: label ?? id,
      memoryBlocked: fit?.isBlocked ?? false,
      memoryNote: fit?.isBlocked == true ? fit!.note : null,
    );
  }

  final out = <String, List<CapabilityCandidateOption>>{};
  for (final entry in catalog.entries) {
    final cap = entry.key;
    final list = entry.value;
    if (!registeredFace.contains(cap)) {
      out[cap] = [
        for (final c in list)
          if (selectable(c)) optionOf(cap, c.id, label: c.label, cloud: c.cloud),
      ];
      continue;
    }
    final ids = registered[cap] ?? const <String>[];
    final labels = <String, String>{for (final c in list) c.id: c.label};
    final options = <CapabilityCandidateOption>[
      for (final id in ids) optionOf(cap, id, label: labels[id] ?? id),
    ];
    if (catalogResolvedTiers.contains(cap)) {
      final seen = {for (final o in options) o.id};
      for (final c in list) {
        if (seen.contains(c.id)) continue;
        // ⚠️ asr/tts 只并**云供应商**条目 —— 内置目录的本地 id 端脑解析
        // 不到（[cloudOnlyUnionTiers]）。image_gen 整档并（原状）。
        if (cloudOnlyUnionTiers.contains(cap) && !c.cloud) continue;
        // ⚠️ **没下载的本地权重不许进下拉**（2026-12-06 那一刀）—— 云条目
        // 恒放行；本地条目 `available === false` ⇒ 挡掉。
        if (!selectable(c)) continue;
        options.add(optionOf(cap, c.id, label: c.label, cloud: c.cloud));
      }
    }
    // ⚠️⚠️ **盘上有的本地模型也并进来**（2026-12-04 用户逐字：「全局默认
    // 模型设置中不能选择 neuron 中已经完整下载到本地的模型」）—— neuron
    // 的懒注册让「盘上有」⇒「消费时解析得到」成立 ⇒ ⇒ 只取已注册面 ⇒
    // 「下载完就能选」落空。id 用**裸名**（与已注册面同一形状）⇒ 下拉里
    // 显示的就是下发链点名的那个。
    {
      final seen = {for (final o in options) o.id};
      for (final id in localOnDisk[cap] ?? const <String>[]) {
        if (seen.contains(id)) continue;
        // ⚠️⚠️ **「这一族引擎没编进这一版产物」⇒ ⇒ 不许进下拉**
        // （2026-12-08 那一刀）—— 权重在盘上 ≠ 起得来。
        if (unsupportedById.containsKey(id)) continue;
        options.add(optionOf(cap, id));
      }
    }
    out[cap] = options;
  }
  // ⚠️ **按引擎 id 解析、但目录面里没有这一档** ⇒ ⇒ 也要列出来（已注册的
  // id 才是唯一真相 ⇒ ⇒ 它可能压根不在供应商目录里）。⚠️ **盘上本地 id
  // 同样并**（2026-12-04）：目录面没有这一档时**不能**因为「已注册为空」
  // 就整档跳过 —— 本地候选是从目录面（neuron catalog）来的，不在
  // `registered` 里（负控判据当场逮到的正是这一格：embedding/rerank
  // 整档消失）。
  for (final cap in registeredFace) {
    if (out.containsKey(cap)) continue;
    final ids = registered[cap] ?? const <String>[];
    final locals = localOnDisk[cap] ?? const <String>[];
    if (ids.isEmpty && locals.isEmpty) continue;
    out[cap] = [
      for (final id in ids) optionOf(cap, id),
      for (final id in locals)
        // ⚠️⚠️ **「这一族引擎没编进这一版产物」⇒ ⇒ 不许进下拉**
        // （2026-12-08 那一刀）—— 权重在盘上 ≠ 起得来。
        if (!ids.contains(id) && !unsupportedById.containsKey(id))
          optionOf(cap, id),
    ];
  }
  // ⚠️ **翻译那一档：候选＝对话模型那批**（显式映射，见上面的说明）。
  // · 翻译模型**就是一枚对话模型** —— 颞叶是拿它打 `/v1/chat/completions`
  //   的 ⇒ ⇒ 候选必须取**目录面里 `llm` 那一档**（对话模型那批）；
  // · 目录面里没有对话模型 ⇒ ⇒ 这一档是空列表 ⇒ ⇒ 界面只给状态说明
  //   （不给一个只能选「跟随全局」的空下拉）。
  final chatCandidates =
      catalog[chatCapability] ?? const <CapabilityModelCandidate>[];
  out[translationCapability] = [
    for (final c in chatCandidates)
      if (selectable(c))
        optionOf(translationCapability, c.id, label: c.label, cloud: c.cloud),
  ];
  return out;
}

/// **当前默认值里，此刻用不了的那几档**（要拿去提醒用户）。
///
/// ⚠️ 只对**按引擎 id 解析**的档说「用不了」—— 那一档的 id 必须已注册
/// （或者，对 [catalogResolvedTiers] 那几档，目录面里有 ⇒ 端脑也解析得到）。
/// ⚠️ **不按引擎 id 解析的档不在这里说**（客户端没有依据判断 ⇒ ⇒ 不许编）
/// —— **除非端脑明说它不服务那一档**（`served`，2026-11-16 加的
/// `video_gen` 就是这一格：词表里有、端脑整条链没有服务路径 ⇒ ⇒ 这一格
/// **有依据**）。
List<({String capability, String modelId})> unusableCapabilityDefaults(
  Map<String, String> defaults,
  List<String> engineResolved,
  Map<String, List<String>> registered, {
  /// 目录面里各档的 id（只用来给 [catalogResolvedTiers] 那几档放行 ——
  /// 端脑在那些档**也查云供应商模型表**，见 [catalogResolvedTiers]）。
  Map<String, List<String>> catalog = const {},
  /// 端脑说服务哪几档（`served`）—— 「词表里有」≠「端脑服务」。
  ///
  /// ⚠️ **空/缺失 ＝ 老端脑没这个字段** ⇒ ⇒ 退回产品事实
  /// （[telencephalonUnservedTiers]）。
  List<String>? served,
}) {
  final resolved = engineResolved.toSet();
  final out = <({String capability, String modelId})>[];
  defaults.forEach((cap, modelId) {
    final id = modelId.trim();
    if (id.isEmpty) return;
    // ⚠️ **端脑不服务这一档** ⇒ ⇒ 配了也跑不起来（不论它是不是按引擎 id
    // 解析的档）⇒ ⇒ 要报出来（`video_gen` 那一档就是这一格：词表里有、
    // 端脑整条链没有服务路径 ⇒ ⇒ 这一格**有依据**）。
    if (!isServedCapability(cap, served)) {
      out.add((capability: cap, modelId: id));
      return;
    }
    // ⚠️ **注册面 = engine_resolved ∪ registered 的键**（与
    // [capabilityOptionsByCapability] 同一口径，2026-11-21）——
    // embedding / rerank 这类「有注册表、不按引擎 id 解析对话」的档，
    // 配了个注册表里没有的 id 同样**用不了**，必须报得出来。
    if (!resolved.contains(cap) && !registered.containsKey(cap)) return;
    final ids = registered[cap] ?? const <String>[];
    if (ids.contains(id)) return;
    // ⚠️ **别把「能用」报成「用不了」**：image_gen 那一档的云模型 id
    // 走的是 images 门面的云端代理，不在本地注册表里但真的能用。
    if (catalogResolvedTiers.contains(cap) &&
        (catalog[cap] ?? const <String>[]).contains(id)) {
      return;
    }
    out.add((capability: cap, modelId: id));
  });
  return out;
}

/// **当前默认值里，目录面说「这一族引擎没编进这一版产物」的那几档**。
///
/// ⚠️⚠️ **这是「用不了」的第三种原因**（2026-12-09「当前默认值」那一刀）——
/// 前两种是「端脑不服务这一档」与「那个 id 还没注册」⇒ ⇒ 这一种是**这一族
/// 引擎压根没编进这一版产物** ⇒ ⇒ 它**永远注册不上**⇒ ⇒ 混进「还没注册」
/// 那一族 ⇒ ⇒ 用户以为「注册一下引擎就好了」⇒ ⇒ 那是假的 ⇒ ⇒ ⇒ 纪律：
/// **三种原因分开说**（不许混成一句）。
///
/// ⚠️ **真源是 neuron's `/v1/models`**（`supported: false` ＋
/// `unsupported_reason`＝**大脑的原话**）⇒ ⇒ 客户端只搬运 ⇒ ⇒ 不自己造表。
///
/// ⚠️ **判不了（目录面没给这一列）⇒ ⇒ 不报**（「判不了」≠「判成不行」）。
///
/// ⚠️ **与桌面端 `capabilityDefaults.ts` 的同名函数逐字同源** ⇒ ⇒ 两端对着
/// 同一份目录面数据跑。
List<({String capability, String modelId, String reason})>
    engineNotBuiltCapabilityDefaults(
  Map<String, String> defaults,
  Map<String, String> unsupportedById,
) {
  final out = <({String capability, String modelId, String reason})>[];
  defaults.forEach((cap, modelId) {
    final id = modelId.trim();
    if (id.isEmpty) return;
    // ⚠️ **键是裸名 id**（目录面那条 id 带能力前缀 ⇒ ⇒ 比的是去掉第一段那一份）
    // ⇒ ⇒ 与候选 id 同一形状 ⇒ ⇒ 直接比。
    var reason = unsupportedById[id];
    if (reason == null) {
      // ⚠️ **兜底：带前缀的形状**（端脑内部偶尔把能力前缀带上）⇒ ⇒ 末尾
      //    相同就算同一枚（不许拿别的模型顶）。
      for (final e in unsupportedById.entries) {
        if (e.key.isNotEmpty && id.endsWith(e.key)) {
          reason = e.value;
          break;
        }
      }
    }
    if (reason == null) return;
    out.add((capability: cap, modelId: id, reason: reason));
  });
  return out;
}
/// 「对话」那一档的能力词。
///
/// ⚠️ 它**不走**分档默认那张表 —— 对话模型由路由面决定
/// （`POST /api/telencephalon/lobes/models`：全局默认 ＋ per-lobe 覆盖）。
/// 往分档默认里写 `llm` ⇒ ⇒ 存得进去、路由一点不动（真机 2026-11-11 实测）。
const String chatCapability = 'llm';

/// 「翻译」这一档的能力词。
///
/// ⚠️ **翻译模型就是一枚对话模型** —— 颞叶是拿它打 `/v1/chat/completions`
/// 的 ⇒ ⇒ 它的候选取**对话模型那批**（目录面里 `llm` 那一档）。
const String translationCapability = 'translation';

/// 分档默认里**端脑真的会读**的那几档（不含对话档）。
///
/// ⚠️ **判据是端脑说的「全局默认有人读」那份清单**（2026-11-22 新增的
/// `global_default_consumed`）⇒ ⇒ 语音识别 / 语音合成 / 图片生成 /
/// **视频生成** / **翻译** 那五档。
///
/// ⚠️ **为什么不再拿 `engine_resolved` 当代理** —— 那一列说的是「这一档
/// 的默认模型**按引擎 id 到注册表**解析」⇒ ⇒ **视频生成与翻译都不按引擎
/// id 解析**（视频走云供应商、翻译就是一枚对话模型）⇒ ⇒ 用那一列当代理
/// ⇒ ⇒ 视频与翻译**拿不到下拉**（用户原话：「全局视频模型 翻译模型 也需要
/// 支持配置」）⇒ ⇒ **存得进去、没人读**＝失败长得像成功。
///
/// ⚠️ **端脑没说**（`global_default_consumed` 为 null —— 老端脑没这个
/// 字段）⇒ ⇒ 退回旧口径（`engine_resolved`）；**两处都没说** ⇒ ⇒
/// **不替它判**：除对话档外原样全给。
///
/// 顺序跟端脑的词表走（[capabilities] 的顺序）。
List<String> consumedCapabilityTiers(
  List<String> capabilities,
  List<String>? globalDefaultConsumed, [
  List<String> engineResolved = const [],
]) {
  final consumed = _globalDefaultReaders(
    globalDefaultConsumed,
    engineResolved,
    capabilities,
  );
  return [
    for (final cap in capabilities)
      if (cap != chatCapability && consumed.contains(cap)) cap,
  ];
}

/// **「全局默认有人读」那份清单** —— 三档来源，逐级回退。
///
/// ⚠️ **null（端脑没说）⇒ 退回 `engine_resolved`**；
/// ⚠️ **连 `engine_resolved` 都是空 ⇒ 不替它判**（⇒ ⇒ 全部候选档）；
/// ⚠️ **端脑说了（哪怕是空列表）⇒ ⇒ 以它为准**。
Set<String> _globalDefaultReaders(
  List<String>? globalDefaultConsumed,
  List<String> engineResolved,
  List<String> capabilities,
) {
  if (globalDefaultConsumed != null) {
    return globalDefaultConsumed.toSet();
  }
  if (engineResolved.isNotEmpty) {
    return engineResolved.toSet();
  }
  return capabilities.toSet();
}

/// 分档默认里**端脑不读**的那几档（要拿去告诉用户「这几类暂时没得选」）。
///
/// 与 [consumedCapabilityTiers] 互补：词表 − 对话档 − 有读者的档。
/// 端脑没说哪几档有读者 ⇒ ⇒ 空列表（不许编一句「这几类没人读」）。
List<String> unconsumedCapabilityTiers(
  List<String> capabilities,
  List<String>? globalDefaultConsumed, [
  List<String> engineResolved = const [],
]) {
  // ⚠️ **端脑没说**（新字段缺席 ＋ 旧字段也是空）⇒ ⇒ 空列表。
  if (globalDefaultConsumed == null && engineResolved.isEmpty) {
    return const [];
  }
  final consumed = _globalDefaultReaders(
    globalDefaultConsumed,
    engineResolved,
    capabilities,
  );
  return [
    for (final cap in capabilities)
      if (cap != chatCapability && !consumed.contains(cap)) cap,
  ];
}

/// 分档里**端脑真的会读它的 per-lobe 覆盖**的那几档（固定那两档）。
///
/// ⚠️ 这两档是端脑 **voice 面**（asr / tts）认请求体的 `lobe` 的
/// ⇒ ⇒ 它们在 `lobe_defaults`（分档默认面）上有 per-lobe 读者
/// ⇒ ⇒ 界面给下拉是有效的。
const Set<String> consumedPerLobeTiers = {'asr', 'tts'};

/// 某一档分档**端脑真的读**它的 per-lobe 覆盖吗？
///
/// ⚠️ **只有真的有人读**，界面才给下拉 —— 给了下拉却没人读 ⇒ ⇒
/// 「选了没人用」（失败长得像成功）。
///
/// - `llm` —— 走**路由面**（`lobe_models`）⇒ 有读者；
/// - **端脑说了**（`per_lobe_capable` 非 null）⇒ ⇒ **以它为准**（它说哪
///   几档支持逐叶区覆盖，就是哪几档）；
/// - 端脑**没说**（老端脑没这个字段）⇒ ⇒ 退回旧口径：
///   [consumedPerLobeTiers]（asr / tts）＋ 端脑 `engine_resolved` 里那几档
///   （按引擎 id 解析的那族，voice 面 / images 面认请求体的 `lobe`）。
///
/// ⚠️ **客户端不许自己硬编码那份名单** —— 「哪几档支持逐叶区覆盖」是端脑
/// 的事实（它改了自己的消费点，客户端就自动跟着变）⇒ ⇒ 只在端脑**没说**
/// 时才用旧口径兜底。
///
/// ⚠️ 这里判的是「**这一档有没有读者**」，**不是**「给哪些叶区渲染这一档」
/// —— 后者由**逐叶区的槽位表**决定（[lobeModelSlotsProvider]）。
/// 拿**全局** `engine_resolved` 给**每个**叶区渲染全部档 ⇒ ⇒ 前额叶底下
/// 也会冒出「语音识别 / 语音合成」（那正是这一刀拆掉的那个根因）。
bool tierHasPerLobeReader(
  String capability,
  List<String> engineResolved, [
  List<String>? perLobeCapable,
]) {
  if (capability == chatCapability) return true;
  // ⚠️ **端脑说了 ⇒ ⇒ 以它为准**（它比 `engine_resolved` 更贴近「这一档
  // 有没有人读它的逐叶区覆盖」）。
  if (perLobeCapable != null) return perLobeCapable.contains(capability);
  // ⚠️ **端脑没说（老端脑）⇒ ⇒ 退回旧口径** —— 行为与上一刀逐字一致。
  if (consumedPerLobeTiers.contains(capability)) return true;
  return engineResolved.contains(capability);
}

/// 这一档在叶区里**给不给下拉**（两个条件都要满足）。
///
/// - **有读者** —— 端脑说这一档的逐叶区覆盖有人读（[tierHasPerLobeReader]）；
/// - **有候选** —— 下拉里至少有一个可选 id。
///
/// ⚠️ **「有候选」这一条只约束端脑**新加**的那几档**（旧口径下没人读的
/// 档）—— 旧口径下就有读者的那几档（asr / tts / image_gen）**保持原样**
/// （候选为空也给下拉）⇒ ⇒ 老端脑下行为与上一刀**逐字一致**。
///
/// ⚠️ 空下拉（只能选「跟随全局」）＝「选了没人用」＝失败长得像成功 ⇒ ⇒
/// 端脑新加的那几档没有候选时**只给状态说明**，不给下拉。
bool tierOffersPerLobeDropdown(
  String capability,
  List<String> engineResolved,
  List<String>? perLobeCapable, {
  required bool hasCandidates,
}) {
  if (!tierHasPerLobeReader(capability, engineResolved, perLobeCapable)) {
    return false;
  }
  // ⚠️ 旧口径下就有读者 ⇒ ⇒ 原样（空候选也给下拉）。
  if (tierHasPerLobeReader(capability, engineResolved, null)) return true;
  return hasCandidates;
}

/// 端脑给的**叶区模型槽位表**里的一条槽位。
///
/// ⚠️ **槽位表是大脑说的**（`GET /model/slots`，**大脑面** —— 2026-12-10
/// 「槽位表迁移到大脑中」那一刀；端脑面那条路由下线了 ⇒ ⇒ 读到它是 404）
/// ⇒ ⇒ 客户端**不自己列举**每个叶区需要哪几档模型 ⇒ ⇒ 大脑改了叶区职责，
/// 这里自动跟着变。
class LobeModelSlot {
  /// 能力词（llm / asr / tts / translation / forecast / vision …）。
  final String capability;

  /// **必选**？false = 这一档**非必选**（空着时由 [fallback] 顶上）。
  final bool isRequired;

  /// 这一档**空着时由谁顶上**（null = 没有兜底）。
  final String? fallback;

  /// 输入模态（text / audio / image …）。
  final List<String> input;

  /// 输出模态（text / audio / detections …）。
  final List<String> output;

  const LobeModelSlot({
    required this.capability,
    this.isRequired = false,
    this.fallback,
    this.input = const [],
    this.output = const [],
  });

  /// 这一档的**对话模型**必须能看图（`input` 里带 `image`）。
  ///
  /// 用户语言：那个叶区要处理图片 ⇒ ⇒ 它的对话模型得是**能看图**的那一类
  /// ⇒ ⇒ 下拉里只列能看图的候选（不给一个必然失败的选项）。
  bool get needsVision => input.contains('image');

  /// 这一档是不是**对话**那一类（走路由面 `lobe_models`）。
  bool get isChat => capability == chatCapability;

  static LobeModelSlot fromJson(Map<String, dynamic> json) {
    return LobeModelSlot(
      // ⚠️ **线上键叫 `type`**（端脑 `CapabilityRequirement.capability` 带
      // `#[serde(rename = "type")]`，自 74f0969 起如此——端脑集成测
      // `tests/lobe_model_slots.rs` 读的就是 `s["type"]`）。以前这里读
      // `json['capability']` ⇒ ⇒ 真机上**每档的词都是空串** ⇒ ⇒ 下拉匹配
      // 全落空，而测试绿着——因为夹具也写着 `capability`（**夹具抄愿望、
      // 不抄线上**，2026-11-21 大小写案的姊妹现场）。读线上那把键。
      capability: json['type'] as String? ?? '',
      // ⚠️ 端脑的键叫 `required`（Dart 里 `required` 是内建标识符，
      // 当字段名用会跟构造器的 `required` 修饰符打架 ⇒ ⇒ 这里改叫
      // `isRequired`，**取值语义不变**）。
      isRequired: json['required'] == true,
      fallback: json['fallback'] as String?,
      input: (json['input'] as List?)?.cast<String>() ?? const [],
      output: (json['output'] as List?)?.cast<String>() ?? const [],
    );
  }

  @override
  String toString() => 'LobeModelSlot($capability, required: $isRequired, '
      'fallback: $fallback)';
}

/// 一个叶区的**槽位清单**。
class LobeModelSlotSpec {
  /// 叶区名（端脑登记表里的名字 —— 路由负载 `lobe_models` 的键）。
  final String name;

  /// 叶区是干什么的。
  final String description;

  /// 这一叶区需要的模型档位（**逐叶区**，不是全局那一份）。
  final List<LobeModelSlot> slots;

  const LobeModelSlotSpec({
    required this.name,
    this.description = '',
    this.slots = const [],
  });

  static LobeModelSlotSpec fromJson(Map<String, dynamic> json) {
    final rawSlots = json['slots'];
    return LobeModelSlotSpec(
      name: json['name'] as String? ?? '',
      description: json['description'] as String? ?? '',
      slots: rawSlots is List
          ? rawSlots
                .whereType<Map>()
                .map(
                  (e) => LobeModelSlot.fromJson(Map<String, dynamic>.from(e)),
                )
                .toList()
          : const [],
    );
  }
}

/// 端脑的**叶区模型槽位表**（叶区 → 这一叶区需要哪几档模型）。
class LobeModelSlotsView {
  /// 全部叶区的槽位清单。
  final List<LobeModelSlotSpec> lobes;

  const LobeModelSlotsView({this.lobes = const []});

  /// 某个叶区的槽位清单。
  ///
  /// ⚠️ **null = 端脑没给这一叶区定义槽位** —— 那**不是**「这一叶区
  /// 不需要任何模型」（这两件事不一样，界面要分开说）。
  LobeModelSlotSpec? forLobe(String name) {
    for (final l in lobes) {
      if (l.name == name) return l;
    }
    return null;
  }

  static LobeModelSlotsView fromJson(Map<String, dynamic> json) {
    final raw = json['lobes'];
    return LobeModelSlotsView(
      lobes: raw is List
          ? raw
                .whereType<Map>()
                .map(
                  (e) => LobeModelSlotSpec.fromJson(
                    Map<String, dynamic>.from(e),
                  ),
                )
                .toList()
          : const [],
    );
  }
}

/// 端脑的**叶区模型槽位表**（逐叶区：哪个叶区需要哪几档模型）。
///
/// ⚠️ **单一真源是端脑** ⇒ ⇒ 客户端不再拿**全局** `engine_resolved`
/// 给每个叶区渲染全部档（那正是「前额叶底下冒语音识别」的根因）。
final lobeModelSlotsProvider = FutureProvider<LobeModelSlotsView>((ref) async {
  final client = ref.watch(telencephalonClientProvider);
  final raw = await client.getLobeModelSlots();
  return LobeModelSlotsView.fromJson(raw);
});

/// 端脑注册的**原生叶区**清单（直读端脑 —— 叶区列表不硬编码）。
///
/// 只有原生叶区进这张表：per-lobe 模型覆盖（路由负载的 `lobe_models`）
/// 按原生叶区名下发，别的叶区种类不吃这份路由。
final nativeLobesProvider = FutureProvider<List<NativeLobeInfo>>((ref) async {
  final client = ref.watch(telencephalonClientProvider);
  return client.listNativeLobes();
});

/// **大脑的「能力目录」**（词表 / 服务哪几档 / 已注册面）—— 端脑是单一真源。
///
/// ⚠️ **它不含当前默认值**（2026-11-20）—— 默认模型那份**迁到大脑面** ⇒ ⇒
/// 当前默认值读 [brainModelDefaultsProvider] ⇒ ⇒ **两件事分居两面**。
final capabilityDefaultsProvider = FutureProvider<CapabilityDefaultsView>((ref) async {
  final client = ref.watch(telencephalonClientProvider);
  final raw = await client.getCapabilityDefaults();
  return CapabilityDefaultsView.fromJson(raw);
});

/// **大脑面那份默认模型配置**（当前值）—— 默认模型的**唯一真源**。
///
/// ⚠️ **为什么单独一个 provider** —— 「有哪些档」（端脑）与「用哪个」
/// （大脑面）是**两件事** ⇒ ⇒ 混在一个 provider 里 ⇒ ⇒ 读端脑那份时顺带把
/// 默认值读成空表（失败长得像成功）⇒ ⇒ 分开 ⇒ ⇒ 各读各的那一半。
final brainModelDefaultsProvider =
    FutureProvider<BrainModelDefaultsView>((ref) async {
  final client = ref.watch(telencephalonClientProvider);
  final raw = await client.getBrainModelDefaults();
  return BrainModelDefaultsView.fromJson(raw);
});

/// **把「这台大脑有没有配语音合成模型」推给出声引擎** —— 宿主侧接线
/// （2026-12-04 裁定：「如果不配置模型默认渲初始化 Android 内置 tts」）。
///
/// ⚠️ **为什么是「宿主推」而不是「引擎自己去读」** —— 引擎那一格要读大脑
/// ⇒ ⇒ 端脑 client 自带就绪门 ⇒ ⇒ 大脑没起来时那次读会**等它起来**
/// ⇒ ⇒ 放进出声路径就是「每一声都卡一下」⇒ ⇒ 值由宿主推过来。
/// ⚠️ **null（还没读到 / 读失败）⇒ ⇒ 不推** ⇒ ⇒ 引擎那边是「判不了」
/// ⇒ ⇒ 按「不猜」处理 ⇒ ⇒ 绝不会把「没读到」当成「没配」。
void applyTtsModelConfigured(AsyncValue<BrainModelDefaultsView> next) {
  final view = next.valueOrNull;
  if (view == null) return;
  final id = (view.defaults['tts'] ?? '').trim();
  TtsEngine.hasConfiguredTtsModel = id.isNotEmpty;
}

/// **内存账本判读，按裸名 id 索引**（2026-12-05「选得进 ≠ 跑得动」刀）
/// —— 能力页各档下拉 / 对话下拉置灰「本机装不下」的依据。
///
/// ⚠️ **单一真源是目录面**（`/v1/models` 的 `memory` 列，neuron 算的）⇒ ⇒
/// 客户端只**搬运**，不做第二把尺。读不到 ⇒ 空表（候选照常，只是不置灰
/// —— 「判不了」不许被当成「装不下」）。
final brainMemoryFitByIdProvider =
    FutureProvider<Map<String, NeuronMemoryFit>>((ref) async {
  final client = ref.watch(telencephalonClientProvider);
  try {
    final catalog = await client
        .neuronCatalog()
        .timeout(const Duration(seconds: 3));
    return <String, NeuronMemoryFit>{
      for (final e in catalog)
        if (e.memory != null) e.modelId: e.memory!,
    };
  } catch (_) {
    // 读不到 ⇒ 空表（不置灰），不许把整张下拉拖死。
    return const <String, NeuronMemoryFit>{};
  }
});

/// **目录面说「这一档不能服务」的模型**（裸名 id → 原因）—— 2026-12-08
/// 「WeVisOne 注册失败」那一刀。
///
/// ⚠️ **真源是 neuron's `/v1/models` 的 `supported` / `unsupported_reason`**
/// ⇒ ⇒ 那一面说的是**编译期事实**（这一族引擎编没编进这一版产物）⇒ ⇒
/// 客户端只搬运 ⇒ ⇒ 不自己造一张「哪些模型不支持」的表（会漂）。
///
/// ⚠️ **读不到 ⇒ 空表**（候选照常）⇒ ⇒ 「判不了」不许被当成「不支持」
/// （与内存账本那一格同一口径）。
final brainUnsupportedByIdProvider =
    FutureProvider<Map<String, String>>((ref) async {
  final client = ref.watch(telencephalonClientProvider);
  try {
    final catalog = await client
        .neuronCatalog()
        .timeout(const Duration(seconds: 3));
    return <String, String>{
      for (final e in catalog)
        if (e.supported == false)
          e.modelId: e.unsupportedReason ??
              'this device\'s build does not include the engine this model needs',
    };
  } catch (_) {
    // 读不到 ⇒ 空表（不许把整张下拉拖死，也不许把「读不到」说成「不支持」）。
    return const <String, String>{};
  }
});

/// 候选模型（按能力分组）—— 直读大脑供应商目录。
final capabilityCandidatesProvider =
    FutureProvider<Map<String, List<CapabilityModelCandidate>>>((ref) async {
  final client = ref.watch(telencephalonClientProvider);
  final providers = await client.listProviders();
  return capabilityCandidatesByCapability(providers);
});

/// **可选项**（按能力分组）—— 目录面 ＋ 端脑的「已注册面」合成的结果。
///
/// ⚠️ 按引擎 id 解析的那两档（asr / tts）⇒ ⇒ 候选取**已注册面**⇒ ⇒
/// 用户选的都是端脑真解析得到的 id ⇒ ⇒ **存得进去、用不了**那一族被堵住。
final capabilityOptionsProvider =
    FutureProvider<Map<String, List<CapabilityCandidateOption>>>((ref) async {
  final client = ref.watch(telencephalonClientProvider);
  final view = await ref.watch(capabilityDefaultsProvider.future);
  final providers = await client.listProviders();
  // ⚠️ **盘上有的本地模型也要**（2026-12-04「选得到已下载的本地模型」）
  // —— 读不到 ⇒ 只少候选，不许把整张下拉拖死。
  Map<String, List<String>> localOnDisk = const <String, List<String>>{};
  try {
    localOnDisk = await ref.watch(brainLocalOnDiskByCapabilityProvider.future);
  } catch (_) {
    localOnDisk = const <String, List<String>>{};
  }
  // ⚠️⚠️ **内存账本判读也要**（2026-12-05）—— 读不到 ⇒ 空表（不置灰），
  // 不许把整张下拉拖死。
  Map<String, NeuronMemoryFit> fitById = const <String, NeuronMemoryFit>{};
  try {
    fitById = await ref.watch(brainMemoryFitByIdProvider.future);
  } catch (_) {
    fitById = const <String, NeuronMemoryFit>{};
  }
  // ⚠️⚠️ **「这一族引擎没编进这一版产物」的那些也不许进下拉**
  // （2026-12-08 那一刀）—— 读不到 ⇒ 空表（判不了 ≠ 判成不支持）。
  Map<String, String> unsupportedById = const <String, String>{};
  try {
    unsupportedById = await ref.watch(brainUnsupportedByIdProvider.future);
  } catch (_) {
    unsupportedById = const <String, String>{};
  }
  return capabilityOptionsByCapability(
    capabilityCandidatesByCapability(providers),
    view.engineResolved,
    view.registered,
    localOnDisk: localOnDisk,
    fitById: fitById,
    unsupportedById: unsupportedById,
  );
});
