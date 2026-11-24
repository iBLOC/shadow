import 'dart:math' as math;

import 'package:flutter_riverpod/flutter_riverpod.dart';

/// **端点判定**（客户端 VAD）—— 判「这一段话说完了没」。
///
/// ## 为什么在**客户端**
///
/// ⚠️ **大脑是通用 AG-UI 服务** ⇒ ⇒ 它不认识「麦克风」⇒ ⇒ 音频流、端点
/// 判定**都在客户端**⇒ ⇒ 端脑**零改动**（这一族不做任何服务端 VAD）。
///
/// ## 它判的是什么
///
/// - **开口** ⇒ ⇒ 连续几拍能量高于阈值 ⇒ ⇒ 进入「正在说话」。
/// - **说完** ⇒ ⇒ 说话之后连续静音够久（hangover）⇒ ⇒ **端点** ⇒ ⇒ 该把
///   这一段交出去转写了。
///
/// ## 噪声底怎么估（这一格最容易做错）
///
/// ⚠️ **不能用「只在没人说话时更新」那种做法** —— 那是个**死循环**：环境噪声
/// 一上来（车里）⇒ ⇒ 每一拍都「像在说话」⇒ ⇒ 噪声底**永远学不到**⇒ ⇒
/// 阈值永远停在绝对下限 ⇒ ⇒ 噪声被当成人声。
///
/// ⇒ ⇒ 改成**滚动窗口的低分位**：最近 N 拍里第 20 百分位 ≈ 噪声底 ⇒ ⇒
/// ⇒ ⇒ 就算这 N 拍里大半是人声，**安静的那些**仍把分位拉回真实噪声 ⇒ ⇒
/// ⇒ ⇒ 几秒内就适应了环境。
///
/// ## 三条不许
///
/// ❶ **不许拿伪造的振幅判** —— 判据的输入必须是**真**能量（原生 RMS）。
/// ❷ **不许在安静期触发端点** —— 一进长对话就是安静 ⇒ ⇒ 那会把「还没说话」
///   当成「说完了」⇒ ⇒ 发一段空音频出去。
/// ❸ **不许把「太短」当一句话** —— 咳嗽/碰麦 ⇒ ⇒ 那不是一段话。
///
/// ## 时钟可注入
///
/// ⇒ ⇒ 单测能**喂一串振幅**把整条状态机走完（不用真麦克风、不用等时间）。
typedef VadClockMs = int Function();

class VoiceEndpointDetector {
  /// **绝对能量下限**（归一化 0..1）—— 再安静也不低于它。
  final double absoluteFloor;

  /// **相对噪声底的几倍** —— 阈值跟着环境走（嘈杂的车里要更狠）。
  final double noiseFactor;

  /// 连续几拍高于阈值才算「开口」。
  final int speechOnFrames;

  /// 连续静音多久算「说完」（毫秒）。
  final int silenceHangoverMs;

  /// 一段话至少要说这么久（毫秒）—— 太短不算一段。
  final int minSpeechMs;

  /// 噪声底的滚动窗口长度（拍）—— 100ms 一拍 ⇒ ⇒ 默认 5 秒。
  final int windowSize;

  /// 取窗口里的第几个百分位当噪声底。
  final double noisePercentile;

  /// **阈值的上限** —— 噪声底估过头时，阈值**不许**跟着涨到「人声都认不出」。
  ///
  /// ⚠️ **为什么必须有这一条**：如果窗口里**全是**人声（例如测试里恒定喂
  /// 0.4）⇒ ⇒ 低分位也是 0.4 ⇒ ⇒ 阈值＝0.4×3＝1.2 ⇒ ⇒ **人声自己都高不过
  /// 阈值** ⇒ ⇒ 永远不判「在说话」⇒ ⇒ 端点永不触发。
  /// ⇒ ⇒ 加了上限（0.35）⇒ ⇒ 阈值封顶 ⇒ ⇒ 人声仍认得出 ⇒ ⇒ 端点照常。
  final double maxThreshold;

  final VadClockMs _clock;

  /// 最近若干拍的振幅（滚动窗口）。
  final List<double> _window = <double>[];

  /// 连续「高于阈值」的拍数。
  int _hotFrames = 0;

  /// **这一段说了多久**（毫秒）—— 只累计「高于阈值」的那部分。
  ///
  /// ⚠️ **不许把尾部静音算进去** ⇒ ⇒ 否则「咳嗽 ＋ 后面一段安静」会被当成
  /// 「说了一句话」⇒ ⇒ 端点触发 ⇒ ⇒ 发出去一段噪声。
  int _hotMs = 0;

  /// 连续「低于阈值」的毫秒数。
  int _silenceMs = 0;

  /// 这一段开口的时刻。
  int? _speechStartMs;

  /// 上一拍的时刻（算间隔用）。
  int? _lastMs;

  VoiceEndpointDetector({
    this.absoluteFloor = 0.02,
    this.noiseFactor = 3.0,
    this.speechOnFrames = 3,
    this.silenceHangoverMs = 800,
    this.minSpeechMs = 400,
    this.windowSize = 50,
    this.noisePercentile = 0.2,
    this.maxThreshold = 0.35,
    VadClockMs? clock,
  }) : _clock = clock ?? (() => DateTime.now().millisecondsSinceEpoch);

  /// **当前是不是在说话**（VAD 的判据，不是「麦克风开没开」）。
  bool get isSpeaking => _speechStartMs != null;

  /// **当前噪声底**（归一化 0..1）—— 滚动窗口的**低分位**。
  double get noiseFloor {
    if (_window.isEmpty) return 0;
    final sorted = List<double>.from(_window)..sort();
    final idx = ((sorted.length - 1) * noisePercentile).round();
    return sorted[idx];
  }

  /// **当前阈值**（归一化 0..1）—— 绝对下限 ＋ 相对噪声底 ＋ **上限封顶**。
  double get threshold => math.min(
    math.max(absoluteFloor, noiseFloor * noiseFactor),
    maxThreshold,
  );

  /// **重新开始听**（每次开录都调）。
  void reset() {
    _window.clear();
    _hotFrames = 0;
    _hotMs = 0;
    _silenceMs = 0;
    _speechStartMs = null;
    _lastMs = null;
  }

  /// **喂一拍振幅** ⇒ ⇒ 返回「这一拍是不是**端点**（该结束这一段了）」。
  ///
  /// ⚠️ 端点**只在「说过话」之后**才可能触发 ⇒ ⇒ 安静期永远返回 false。
  bool onAmplitude(double amplitude) {
    final now = _clock();
    final dt = _lastMs == null ? 0 : (now - _lastMs!).clamp(0, 1000);
    _lastMs = now;

    final amp = amplitude.clamp(0.0, 1.0);
    _window.add(amp);
    if (_window.length > windowSize) _window.removeAt(0);

    final threshold = this.threshold;

    if (amp > threshold) {
      _hotFrames++;
      _hotMs += dt;
      _silenceMs = 0;
      if (_speechStartMs == null && _hotFrames >= speechOnFrames) {
        _speechStartMs = now;
      }
      return false;
    }

    _hotFrames = 0;
    if (_speechStartMs != null) {
      _silenceMs += dt;
      if (_silenceMs >= silenceHangoverMs) {
        final saidMs = _hotMs;
        _speechStartMs = null;
        _silenceMs = 0;
        _hotMs = 0;
        // ⚠️ **说得不够久不算一段**（咳嗽／碰麦）⇒ ⇒ 不触发端点。
        return saidMs >= minSpeechMs;
      }
      return false;
    }

    return false;
  }
}

/// **端点判定器**（provider）—— **可覆写** ⇒ ⇒ 判据不必拉真麦克风、不用真等
/// 时间（喂一串振幅 ＋ 一个假时钟就能把整条状态机走完）。
///
/// ⚠️ 为什么是 provider 而不是 widget 里的字段：时钟**要可注入** ⇒ ⇒ 时钟与
/// 参数都从缝里进来 ⇒ ⇒ 判据能**确定性地**驱动它。
final voiceEndpointDetectorProvider = Provider<VoiceEndpointDetector>((ref) {
  final detector = VoiceEndpointDetector();
  ref.onDispose(detector.reset);
  return detector;
});