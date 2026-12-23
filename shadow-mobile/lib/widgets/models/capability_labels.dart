import '../../generated/l10n/app_localizations.dart';

/// 能力标注的用户语言（文本 / 视觉 / 语音识别 / 语音合成 / …）。
///
/// ⚠️ 大脑目录的 capability 取值域：llm / asr / tts / embedding /
/// vision / rerank / ocr —— 认不出的原样显示（不吞）。
///
/// ⚠️ 独立成文件：模型管理页与自持模型表单**都用它** —— 放在任何一边
/// 都会把另一边拖进 import 环（页面文件里那个循环 import 的旧债不重犯）。
/// ⚠️ 叫 `catalogCapabilityLabel` 不叫 `capabilityLabel`：仓里已有一个
/// `Capability`（枚举）版的 `capability_i18n.dart` —— 撞名会让同时
/// import 两边的文件直接编译红。
String catalogCapabilityLabel(AppLocalizations l10n, String? capability) {
  switch (capability) {
    case 'llm':
      return l10n.capLlm;
    case 'vision':
      return l10n.capVision;
    case 'asr':
      return l10n.capAsr;
    case 'tts':
      return l10n.capTts;
    case 'vad':
      // ⚠️ **语音活动检测那一档**（2026-12-07）—— 大脑的能力词表里**已经有
      // `vad`**（那一刀把它并进了 `served` ＋ `registered`）⇒ ⇒ 目录面会**列出**
      // 这一档 ⇒ ⇒ 而这一格没有文案 ⇒ ⇒ 模型页那一行显示的是**生词 `vad`**
      // （default 分支原样显示——「不吞」是对的，但**没有词就是没有词**）
      // ⇒ ⇒ 与桌面端**同一句**（zh「语音活动检测」／en「Voice activity detection」）。
      return l10n.capVad;
    case 'kws':
      // ⚠️ **关键词唤醒那一档**（2026-12-23）—— 随包内置的那 5 件
      // sherpa-onnx zipformer 就是这一档。
      //
      // ⚠️ **大脑侧没有这一槽**（neuron `src/vad/mod.rs:23` 逐字：「关键词
      // 唤醒（KWS） | 无 | **不单开**」）⇒ ⇒ 所以这一档**只能显示**，
      // **没有下拉**（给了下拉就是「选得到、调不了」——那族病）。
      //
      // ⚠️ 这一词**不在大脑的能力词表里**（`Capability::ALL`：llm / asr /
      // tts / vad / rerank / embedding / vision / forecast / image_gen /
      // video_gen / translation）⇒ ⇒ **不许**把它写进分档默认（大脑会
      // 400 拒掉整份）⇒ ⇒ 界面只显示、不配。
      return l10n.capKws;
    case 'speaker-embedding':
      // ⚠️ **声纹那一档**（2026-12-23）—— 随包内置的 CAM++（192 维）就是
      // 这一档。
      //
      // ⚠️ **它不是大脑的能力档**（能力词表里没有它）⇒ ⇒ 它是
      // neuron 的 **feature**（`speaker-embedding`）⇒ ⇒ 只显示、不配。
      return l10n.capSpeakerEmbedding;
    case 'embedding':
      return l10n.capEmbedding;
    case 'rerank':
      return l10n.capRerank;
    case 'ocr':
      return l10n.capOcr;
    case 'forecast':
      // ⚠️ **顶叶那一档** —— 时序预测（用户原话：「顶叶支持 llm 和时序
      // 模型」）。大脑的槽位表把它叫 `forecast`。
      return l10n.capForecast;
    case 'translation':
      // ⚠️ **颞叶那一档** —— 翻译模型（用户原话：「颞叶需要 asr tts llm
      // 翻译模型」）。大脑的槽位表把它叫 `translation`。
      return l10n.capTranslation;
    case 'image_gen':
      // ⚠️ **词是 `image_gen`（带下划线）** —— 大脑词表与 synapse 云端目录
      // 同一拼法；写错一个字母这行就「认不出」了（default 会原样显示）。
      return l10n.capImageGen;
    case 'video_gen':
      // ⚠️ **第 10 档**（2026-11-16）—— 视频生成有自己的桶了（此前视频模型
      // 被折进 `image_gen` ⇒ ⇒ 界面上分不出来）。
      return l10n.capVideoGen;
    default:
      return capability ?? '';
  }
}

/// **模型类型 ⇒ 用户语言**（neuron's 类型面给的类型 id）。
///
/// ⚠️ **类型 id ＝ 引擎槽位** ⇒ ⇒ 那张表就是 [catalogCapabilityLabel]
/// ⇒ ⇒ **不另造一份**（两份表必然漂 ⇒ ⇒ 用户在手机上和桌面上看到的不是
/// 同一个东西）。
///
/// ⚠️ **认不出的原样显示**（不吞）—— neuron's 将来加一档，客户端不会把它
/// 说成「其它」。
String neuronTypeLabel(AppLocalizations l10n, String? typeId) =>
    catalogCapabilityLabel(l10n, typeId);

/// **模型形态**的用户语言（llm / vlm / slm / vslm）。
///
/// ⚠️ **形态 ≠ 能力档** —— 能力档说的是「做什么」（asr / tts / forecast …）；
/// 形态说的是「**是什么形状的模型**」（能不能看图、能不能听声音）⇒ ⇒
/// 同一个 `llm` 能力档，背后可以是 llm / vlm / slm / vslm 四种形态。
///
/// ⚠️ **用户语言不出现缩写**（产品要求）—— 那一栏说「视觉模型」，不说
/// 「vlm」⇒ ⇒ 认不出的形态**原样显示**（不吞）。
///
/// ⚠️ **与能力档那张表分开** —— 两套词表各管各的；混在一起就会出现
/// 「vision（纯视觉识别能力档）」与「vlm（能看图的对话模型形态）」互相
/// 顶缸。
String modelClassLabel(AppLocalizations l10n, String? modelClass) {
  switch (modelClass) {
    case 'llm':
      return l10n.modelClassLlm;
    case 'vlm':
      return l10n.modelClassVlm;
    case 'slm':
      return l10n.modelClassSlm;
    case 'vslm':
      return l10n.modelClassVslm;
    default:
      return modelClass ?? '';
  }
}

/// 字节数的用户语言（B / KB / MB / GB / TB）—— 本地模型页与下载抽屉
/// **共用这一把尺**（两个面各写一份 ⇒ 数字对不上＝同一个东西两个名字）。
///
/// 从 `NeuronDownloadSheet` 里提出来（2026-12-04「本地模型页重做」刀）
/// —— 逻辑逐字没动，只是换了住处。
String neuronFmtBytes(int? bytes) {
  if (bytes == null) return '';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  var value = bytes.toDouble();
  var unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return value >= 100 || unit == 0
      ? '${value.toStringAsFixed(0)} ${units[unit]}'
      : '${value.toStringAsFixed(1)} ${units[unit]}';
}
