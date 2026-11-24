import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/voice_endpoint_detector.dart';

/// **客户端端点判定**（VAD）这一族 —— 判「这一段话说完了没」。
///
/// ⚠️ 这一族最容易被「假振幅」骗过去：判据的输入必须是**真**能量（原生 RMS）
/// ⇒ ⇒ 判据本身只管**状态机**，而状态机**可注入时钟** ⇒ ⇒ 不用真麦克风、
/// 不用真等时间 ⇒ ⇒ **确定性地**走完每一条分支。
void main() {
  /// 假时钟 —— 每一拍推进 100ms。
  var now = 0;
  int clock() => now;
  void advance([int ms = 100]) => now += ms;

  VoiceEndpointDetector makeDetector() => VoiceEndpointDetector(
    clock: clock,
    absoluteFloor: 0.02,
    noiseFactor: 3.0,
    speechOnFrames: 2,
    silenceHangoverMs: 800,
    minSpeechMs: 400,
  );

  test('安静期**不触发**端点 —— 一进长对话不能就发空段', () {
    final vad = makeDetector();
    var endpoints = 0;
    for (var i = 0; i < 60; i++) {
      advance();
      if (vad.onAmplitude(0.004)) endpoints++;
    }
    expect(endpoints, 0);
    expect(vad.isSpeaking, isFalse);
  });

  test('说话 → 静音够久 ⇒ ⇒ 端点**恰好触发一次**', () {
    final vad = makeDetector();
    var endpoints = 0;
    for (var i = 0; i < 6; i++) {
      advance();
      if (vad.onAmplitude(0.4)) endpoints++;
    }
    expect(vad.isSpeaking, isTrue);
    // ⚠️ 静音 900ms（> 800ms 的 hangover）⇒ ⇒ 端点就在这里。
    for (var i = 0; i < 9; i++) {
      advance();
      if (vad.onAmplitude(0.004)) endpoints++;
    }
    expect(endpoints, 1);
    expect(vad.isSpeaking, isFalse);
  });

  test('太短（咳嗽／碰麦）⇒ ⇒ **不触发**端点', () {
    final vad = makeDetector();
    var endpoints = 0;
    // 只「说」了两拍（200ms）⇒ ⇒ 不到 minSpeechMs。
    for (var i = 0; i < 2; i++) {
      advance();
      if (vad.onAmplitude(0.4)) endpoints++;
    }
    for (var i = 0; i < 12; i++) {
      advance();
      if (vad.onAmplitude(0.004)) endpoints++;
    }
    expect(endpoints, 0);
  });

  test('噪声底**自适应** ⇒ ⇒ 阈值跟着环境走', () {
    final vad = makeDetector();
    for (var i = 0; i < 120; i++) {
      advance();
      vad.onAmplitude(0.06);
    }
    expect(vad.noiseFloor, greaterThan(0.03));
    // ⚠️ 阈值＝噪声底 × 3 ⇒ ⇒ 比绝对下限高。
    expect(vad.threshold, greaterThan(0.02));
  });

  test('reset ⇒ ⇒ 归零（每次开录都调 ⇒ 上一段不许漏进这一段）', () {
    final vad = makeDetector();
    for (var i = 0; i < 6; i++) {
      advance();
      vad.onAmplitude(0.4);
    }
    expect(vad.isSpeaking, isTrue);
    vad.reset();
    expect(vad.isSpeaking, isFalse);
    expect(vad.noiseFloor, 0);
  });
}