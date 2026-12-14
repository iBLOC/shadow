import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';

import 'services/app_config_service.dart';
import 'tts_language.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;

/// **出声引擎** —— 四条腿。
///
/// ⚠️ **默认档不再是「写死大脑」**（2026-12-04 用户裁定：「如果不配置模型
/// 默认渲初始化 Android 内置 tts」）⇒ ⇒ **没配语音合成模型 ⇒ ⇒ 默认走
/// Android 内置那条腿并把它初始化起来**；**配了 ⇒ ⇒ 仍走端脑那条腿**
/// （能力页那张表才是「用哪个模型」的真相源：用户在能力页选了
/// mimo-v2.5-tts，那这条腿就让**端脑**去合成 —— 端脑自己按分档默认解析
/// 模型：显式 → 叶区覆盖 → 全局默认，见 encephalon/src/api/voice.rs 的
/// effective_voice_model）。
/// ⇒ ⇒ 之前默认是 androidBuiltIn ⇒ ⇒ **能力页设的默认模型对「Agent 回复
/// 出声」完全无效**（界面显示得很像生效了，实际一点关系都没有 ⇒ ⇒
/// 「失败长得像成功」）—— 那一条**仍然成立**，只是它现在由「有没有配
/// 模型」决定，而不是由「默认档写死哪条腿」决定。
enum TtsEngineType {
  /// **端脑 voice 面** —— 跟随能力页的「语音合成」默认模型。
  brain('brain'),
  androidBuiltIn('android'),
  rust('rust'),
  external('external');

  final String value;
  const TtsEngineType(this.value);
}

/// **出声失败属于哪一族** —— 归因**跟着失败一起到**（不许事后猜）。
///
/// ⚠️ **「设备上没有可用的内置引擎」是配置缺口**（真解＝配一个语音合成
/// 模型）⇒ ⇒ 界面据此决定给不给「去选模型」那一枚出口；⇒ ⇒ 其余那些
/// （HTTP 401/500、连不上）跳去「选模型」**帮不上忙** ⇒ ⇒ 给了就是
/// **假出口**。
enum TtsFailureKind {
  /// **设备上没有可用的内置 TTS 引擎**（Android 内置没初始化）。
  deviceEngineUnavailable,

  /// **上游那条腿失败**（HTTP / 连不上 / 解不开 / 播不出来）。
  engineFailed,

  /// **说不清是哪一族** ⇒ ⇒ 判不了 ≠ 没有。
  unknown,
}

/// **出声结果** —— **失败要带出去**（不许只留一行 debugPrint）。
class TtsSpeakResult {
  /// 真的出声了吗。
  final bool spoke;

  /// **因为设备静音而跳过**（一次合成都没发 ⇒ 省了 TTS 算力）。
  ///
  /// ⚠️ **跳过 ≠ 失败** —— 失败是「该出声没出声」（用户要处理）⇒ ⇒
  /// 跳过是「用户自己把声音关了」（尊重他的意图）⇒ ⇒ 但**也不许静默**
  /// ⇒ ⇒ 手动触发的那几条路要报出去，自动朗读那条路静默（见
  /// `speak(reportSkip: …)`）。
  final bool skipped;

  /// **被打断**（用户开始语音输入 ⇒ ⇒ 主动掐掉的那一记朗读）。
  ///
  /// ⚠️ **既不是失败，也不是静音跳过** —— 用户**自己**要说话 ⇒ ⇒ 那一刀
  /// 是**他要的** ⇒ ⇒ 不许当成故障（弹红条＝把「按我说的做」说成「出错
  /// 了」）⇒ ⇒ 但它**必须有自己的名字**（不许与「静音跳过」混成一件事
  /// —— 那是两种不同的原因，混了界面就会说错理由）。
  final bool interrupted;

  /// 没出声的**原因**（原话，不重包）⇒ ⇒ 界面能说清「为什么没声」。
  final String? reason;

  const TtsSpeakResult.spoke()
      : spoke = true,
        skipped = false,
        interrupted = false,
        reason = null;
  const TtsSpeakResult.failed(this.reason)
      : spoke = false,
        skipped = false,
        interrupted = false;
  const TtsSpeakResult.skippedMuted(this.reason)
      : spoke = false,
        skipped = true,
        interrupted = false;
  const TtsSpeakResult.interruptedByUser(this.reason)
      : spoke = false,
        skipped = false,
        interrupted = true;
}

/// **一档探针读数** —— **三态**（不是布尔）。
///
/// ⚠️ **「查不到」必须与「有声音」分开** —— 查不到时上层按「不安静」
/// 处理（宁可多合成一次，也绝不静默吞掉声音）⇒ ⇒ 把两者混成一个布尔
/// ⇒ ⇒ 查不到那台机器上的声音会被**静默吞掉**（用户毫无察觉）。
enum DeviceSoundProbe {
  /// **确定该安静**（音量 0 ／ 静音档 ／ 振动档 ／ 勿扰开着）。
  muted,

  /// **确定不安静**（音量有 ／ 正常档 ／ 勿扰关着）。
  unmuted,

  /// **查不到** —— 不是「不安静」，是「不知道」。
  unknown,
}

/// **设备声音状态** —— **三档，每档各自三态**。
///
/// ⚠️ **为什么分三档**（2026-11-16 用户追加：「静音模式也不需要 tts」）：
/// ⇒ ⇒ 响铃档（静音／振动）与勿扰都要算 ⇒ ⇒ 但它们**物理上并不让媒体
/// 流闭嘴**（静音模式管的是通知/铃声，媒体流照常有声）⇒ ⇒ 这两档是
/// **产品裁定**（尊重用户意图、少烧算力）⇒ ⇒ **不是**「没人听得见」
/// ⇒ ⇒ 措辞必须如实。
class DeviceAudioState {
  /// **媒体音量**那一档（音量 0 **或**媒体流被静音）。
  final DeviceSoundProbe volume;

  /// **响铃档**那一档（静音档 ／ 振动档 ⇒ muted；正常档 ⇒ unmuted）。
  final DeviceSoundProbe ringer;

  /// **勿扰**那一档（开着 ⇒ muted；关着 ⇒ unmuted）。
  final DeviceSoundProbe dnd;

  const DeviceAudioState({
    required this.volume,
    required this.ringer,
    required this.dnd,
  });

  /// **查不到** —— 不是「有声音」，是「不知道」。
  const DeviceAudioState.unknown()
      : volume = DeviceSoundProbe.unknown,
        ringer = DeviceSoundProbe.unknown,
        dnd = DeviceSoundProbe.unknown;

  /// **该不该跳过朗读** —— **纯函数，规则只有这一份**。
  ///
  /// ⚠️ **任何一档 `unknown` 都不会导致跳过** ⇒ ⇒ 「查不到」按「不安静」
  /// 处理 ⇒ ⇒ 方向是**不对称**的：误判「该安静」＝吞掉声音（不可接受）；
  /// 误判「不安静」＝白烧一次算力（可接受）。
  String? get skipReason {
    if (volume == DeviceSoundProbe.muted) return '媒体音量为 0';
    if (ringer == DeviceSoundProbe.muted) return '设备处于静音或振动档';
    if (dnd == DeviceSoundProbe.muted) return '勿扰模式开着';
    return null;
  }
}

class TtsEngine {
  static const _channel = MethodChannel('com.ibloc.shadow/tts');

  /// **端脑面**（`/api/encephalon/voice/synthesize`）的端口 —— 与
  /// **neuron 面**（`/v1/audio/speech`）**不是同一个**。
  ///
  /// ⚠️ 端脑绑**随机端口**（每次冷启都变）⇒ ⇒ 钩子每次调用**现读**。
  static int? Function()? runtimeAgentPort;

  /// **neuron 面**的端口 —— Rust TTS（本地 neuron 的 `/v1/audio/speech`）。
  ///
  /// ⚠️ **病史（2026-11-01 真机修复）**：Rust TTS 的地址曾写死
  /// `localhost:60080` —— 那是**桌面 sidecar** 的端口；手机的嵌入式大脑绑
  /// **随机端口**，那个固定口上没人监听 ⇒ 设置页选 Rust 引擎点「试听」
  /// 永远 connection refused。实测（MIX4，2026-11-01）：`/v1/audio/speech`
  /// 挂在 **neuron 面**（`EncephalonMobileService.port`，GET 405 = 路由在，
  /// 要 POST），不是端脑面（agentPort）。
  static int? Function()? runtimeNeuronPort;

  /// **嵌入式大脑自己的 admin token**（写门的凭据）。
  ///
  /// ⚠️ **它与 `AppConfigService` 里那一把不是同一把** —— 配置里那把是
  /// 用户在设置页填的**外部**端脑的 token；而嵌入式大脑在 native 侧**自己
  /// 生成**了一对钥匙（门闩 shadow key ＋ 凭据 admin token）⇒ ⇒ 读配置
  /// 读到的多半是**空** ⇒ ⇒ 打写门就是 **401**（真机实测 2026-11-15：
  /// `端脑合成失败（HTTP 401）… door_closed … door: admin`）⇒ ⇒ 所以要
  /// 现读**大脑自己那把**（钩子每次调用现读 ⇒ 大脑重启换钥匙自动跟）。
  static String? Function()? runtimeAdminToken;

  /// Rust TTS（neuron 面 `/v1/audio/speech`）的地址 —— 从**真实的**
  /// neuron 端口拼出来。钩子没挂 / 大脑没跑 ⇒ 端口 0（必然失败，
  /// 而不是悄悄打到别人家）。
  static String get _rustTtsUrl =>
      'http://127.0.0.1:${runtimeNeuronPort?.call() ?? 0}/v1/audio/speech';

  /// **端脑面**的基址 —— 能力页的「语音合成」默认模型由**端脑**解析。
  ///
  /// ⚠️ 端脑绑**随机端口**（每次冷启都变）⇒ ⇒ 现读钩子。
  static String get _brainBaseUrl =>
      'http://127.0.0.1:${runtimeAgentPort?.call() ?? 0}';

  /// **POST 一个路径，返回原始响应** —— 这一族是「**回的不是 JSON**」的端点
  /// （voice/synthesize 回的是 `audio/mpeg` 字节 ⇒ ⇒ 不能走会 `jsonDecode`
  /// 的那一条）。
  ///
  /// ⚠️ **名字带 `_postBytes`** ⇒ ⇒ 端点图闸的扫描器认得它 ⇒ ⇒ 这条
  /// 调用点**在闸的监视下**（不是「闸压根没看见过它」那种漏报）。
  Future<http.Response> _postBytes(
    String path,
    Map<String, dynamic> body,
  ) async {
    return _http.post(
      Uri.parse('$_brainBaseUrl$path'),
      headers: {
        'Content-Type': 'application/json',
        ..._doorHeaders(),
      },
      body: json.encode(body),
    );
  }

  /// 这一张面要带的**全部**钥匙（读门 ∪ admin token）。
  ///
  /// ⚠️ **2026-11-03**：门罩住了**整张面**（含 neuron's `/v1/*`）⇒ ⇒ Rust TTS
  /// 那一发（POST `/v1/audio/speech`）落**写门** ⇒ ⇒ 必须带 admin token。
  ///
  /// ⚠️ **拿不到就不带那个头** —— 绝不塞空串（空串会把门骗开）。
  static Map<String, String> _doorHeaders() {
    final cfg = AppConfigService();
    final h = <String, String>{};
    final shadow = cfg.encephalonShadowKey?.trim();
    if (shadow != null && shadow.isNotEmpty) h['X-Shadow-Key'] = shadow;
    // ⚠️ **优先用嵌入式大脑自己那把 admin token**（钩子现读）⇒ ⇒ 没挂钩子
    // 才回落配置里那把（外部端脑的）。两把都不是就**不带这个头** ——
    // 绝不塞空串（空串会把门骗开）。
    final admin = (runtimeAdminToken?.call() ?? cfg.encephalonAdminToken)?.trim();
    if (admin != null && admin.isNotEmpty) h['X-Admin-Token'] = admin;
    return h;
  }

  TtsEngineType _engineType = TtsEngineType.brain;
  String _externalUrl = '';
  bool _isInitialized = false;

  /// **打断计数（epoch）** —— 「用户开始语音输入 ⇒ ⇒ 掐掉朗读」这一刀。
  ///
  /// ⚠️ **为什么不止「停掉正在播的」**：合成是**一次网络往返** ⇒ ⇒ 用户
  /// 在那一段里开口 ⇒ ⇒ 那一刻压根**还没播** ⇒ ⇒ 只停「正在播的」等于
  /// 没停 ⇒ ⇒ 合成回来以后照样会播 ⇒ ⇒ 「打断」看起来没生效（失败长得
  /// 像成功）⇒ ⇒ 所以**在途的那一轮**要用**同一枚计数**对账。
  ///
  /// ⚠️ **单调递增**（不是布尔标志）⇒ ⇒ 连续两次打断不会互相抵消。
  int _bargeInEpoch = 0;

  /// **这一轮是不是已经被打断了** —— 用户开始说话之后，这一轮朗读
  /// **不许再出声**（哪怕它此刻正在半路 synthesize）。
  bool _interrupted(int epoch) => epoch != _bargeInEpoch;

  /// **打断的理由**（原话，不重包）⇒ ⇒ 界面能说清「为什么没读完」。
  static const String _bargeInReason = '用户开始语音输入 ⇒ 已打断朗读';

  /// **在途的朗读轮数** —— 「这一轮还没结束」的那几轮。
  ///
  /// ⚠️ **与桌面端同形** —— 桌面端 `ttsService.isBusy()`
  /// （`shadow-desktop/src/lib/tts.ts`）⇒ ⇒ 两端同一契约。
  int _activeRounds = 0;

  /// **这一轮朗读还占着吗**（在途合成 ∪ 在途播放）。
  ///
  /// ⚠️ **为什么要有这一格** —— 「等朗读结束」必须等**整轮**（含在途合成）
  /// ⇒ ⇒ 只看「此刻在不在播」（原生 `isSpeaking`）会漏掉「还在合成」那一段
  /// ⇒ ⇒ 麦克风提前开 ⇒ ⇒ 录进 agent 自己的朗读 ⇒ ⇒ 用户的话被吞掉。
  bool get isBusy => _activeRounds > 0;

  /// HTTP client —— **测试可注入**（Rust 腿的「大脑这条腿说不了 ⇒ 回退」判据
  /// 要能真实打到 400/连接失败，而不是靠真机）。形状照
  /// `EncephalonClient({http.Client? client})`。
  final http.Client _http;

  TtsEngine({http.Client? httpClient}) : _http = httpClient ?? http.Client();

  TtsEngineType get engineType => _engineType;
  String get externalUrl => _externalUrl;
  bool get isInitialized => _isInitialized;

  // ── 失败留痕（「失败要说真话」）────────────────────────────────────────
  //
  // ⚠️ 以前这一族失败只有一行 `debugPrint` ⇒ ⇒ 用户看到的现象是
  // **「Agent 回复了，但是没声音」** ⇒ ⇒ 而界面上没有任何地方说
  // 「为什么没声」⇒ ⇒ **失败长得像成功**。
  //
  // ⇒ 现在：失败**既进日志**（原文），**也进失败流**（界面横幅看它）。
  static final StreamController<String> _failures = StreamController.broadcast();

  /// 出声失败的**原因流**（全局横幅订阅它）。
  static Stream<String> get failures => _failures.stream;

  /// 最近一次失败的原因（横幅是后挂的 ⇒ 要能补上**已经发生**的那一次）。
  static String? _lastFailure;
  static String? get lastFailure => _lastFailure;

  /// **最近一次失败属于哪一族**（null ⇒ 这一条还没失败过）。
  static TtsFailureKind? _lastFailureKind;
  static TtsFailureKind? get lastFailureKind => _lastFailureKind;

  /// 清掉**最近一次失败**（告警被关掉后调用；也是单测的复位点）。
  ///
  /// ⚠️ **归因一起清掉** —— 归因不许留在上一条上 ⇒ ⇒ 否则下一次失败若
  /// 没带归因，界面会拿上一条的归因当这一条的 ⇒ ⇒ 出口给错。
  static void clearFailure() {
    _lastFailure = null;
    _lastFailureKind = null;
  }

  /// **报一次失败** —— 公开（与 [AsrEngine.reportFailure] 同形）⇒ ⇒ 判据
  /// 能触发它 ⇒ ⇒ 那一格不许只对内可见。
  static void reportFailure(
    String reason, {
    TtsFailureKind kind = TtsFailureKind.unknown,
  }) {
    _lastFailure = reason;
    _lastFailureKind = kind;
    if (!_failures.isClosed) _failures.add(reason);
  }

  // ── 「降级出声」单独一条流（**不是**失败流）──────────────────────
  //
  // ⚠️ **为什么单独一条**（2026-12-05 真机收口）：配置的语音合成模型本机
  // 跑不动 ⇒ ⇒ 回退系统语音**出声了** —— 这是「**选了 A、跑了 B**」，
  // 以前一声不吭 ⇒ ⇒ 用户把系统语音听成「配置生效了」（失败长得像成功
  // 的另一副面孔：**成功长得像配置生效**）。⇒ ⇒ 降级要**有自己的名字**：
  // 既不是失败（有声音，不弹红条），也不是静音跳过（声音真出来了）
  // ⇒ ⇒ 第三种：**换了人说话，但要说清是谁、为什么**。
  static final StreamController<String> _downgrades =
      StreamController.broadcast();

  /// 降级出声的**原因流**（横幅订阅它）。
  static Stream<String> get downgrades => _downgrades.stream;

  /// 最近一次降级的原因（横幅是后挂的 ⇒ 要能补上**已经发生**的那一次）。
  static String? _lastDowngrade;
  static String? get lastDowngrade => _lastDowngrade;

  /// 清掉最近一次降级（横幅被关掉后调用；也是单测的复位点）。
  static void clearDowngrade() => _lastDowngrade = null;

  static void _reportDowngrade(String reason) {
    _lastDowngrade = reason;
    if (!_downgrades.isClosed) _downgrades.add(reason);
  }

  /// **端脑回包里的「人话」错误消息**（`{"error":{"message":…}}`）——
  /// 解不开 ⇒ **null**（不是空串：null＝「没解析出来」⇒ 调用方回落原样
  /// 摘录；空串会把原话顶没了）。端脑那一面把 neuron 的
  /// `InsufficientResources` 已经人话化过（「本机内存装不下这个模型…」）
  /// ⇒ ⇒ 横幅/降级通知要的是**这一句**，不是整坨 JSON。
  static String? _errorMessageOf(String body) {
    if (body.isEmpty) return null;
    try {
      final decoded = json.decode(body);
      if (decoded is Map<String, dynamic>) {
        final error = decoded['error'];
        if (error is Map<String, dynamic>) {
          final message = error['message'];
          if (message is String && message.trim().isNotEmpty) {
            return message.trim();
          }
        }
      }
    } catch (e) {
      debugPrint('TtsEngine._errorMessageOf: 不是 JSON 形状 ($e)');
    }
    return null;
  }

  // ── 「因为静音而跳过」单独一条流（**不是**失败流）────────────────
  //
  // ⚠️ **为什么分开**：跳过**不是失败** ⇒ ⇒ 混进失败流 ⇒ ⇒ 横幅会
  // 用「语音没播出来」那套红字 ⇒ ⇒ 用户以为 TTS 坏了 ⇒ ⇒ 那是另一种
  // 骗法（「失败长得像失败」）。
  static final StreamController<String> _skips = StreamController.broadcast();

  /// 「因为静音而跳过」的原因流（横幅订阅它）。
  static Stream<String> get skips => _skips.stream;

  /// 最近一次「因为静音跳过」的原因（横幅是后挂的 ⇒ 要能补上**已经
  /// 发生**的那一次）。
  static String? _lastSkip;
  static String? get lastSkip => _lastSkip;

  /// 清掉最近一次跳过（横幅被关掉后调用；也是单测的复位点）。
  static void clearSkip() => _lastSkip = null;

  static void _reportSkip(String reason) {
    _lastSkip = reason;
    if (!_skips.isClosed) _skips.add(reason);
  }

  /// **设备是不是「该安静了」** —— 三档，每档各自三态。
  ///
  /// ⚠️ **「查不到」按「不安静」处理** ⇒ ⇒ 宁可多合成一次，也绝不静默
  /// 吞掉声音（探针失败若被当成安静 ⇒ ⇒ 用户什么都听不到还不知道
  /// 为什么）。
  Future<DeviceAudioState> deviceAudioState() async {
    try {
      final raw = await _channel.invokeMethod<Object?>('deviceSilentState');
      // ⚠️ **形状不认识 ⇒ 当「查不到」**（不许拿半个读数当「该安静」）。
      if (raw is! Map) return const DeviceAudioState.unknown();
      return DeviceAudioState(
        volume: _volumeFrom(raw['volume']),
        ringer: _ringerFrom(raw['ringer']),
        dnd: _dndFrom(raw['dnd']),
      );
    } catch (e) {
      debugPrint('TtsEngine.deviceAudioState: $e');
      return const DeviceAudioState.unknown();
    }
  }

  /// **媒体音量那一档**的原生读数 ⇒ ⇒ 三态（认不出来的值 ⇒ 「查不到」）。
  static DeviceSoundProbe _volumeFrom(Object? raw) {
    switch (raw) {
      case 'muted':
        return DeviceSoundProbe.muted;
      case 'unmuted':
        return DeviceSoundProbe.unmuted;
      default:
        return DeviceSoundProbe.unknown;
    }
  }

  /// **响铃档**的原生读数 ⇒ ⇒ 三态。
  ///
  /// ⚠️ **静音与振动都算「该安静」** ⇒ ⇒ 两档都映射成 muted ⇒ ⇒ 上层
  /// 只需要一档判定，不必再细分 ⇒ ⇒ 但**档名保留在原生那一侧**（真机
  /// logcat 能逐档认出「查到的是哪一档」）。
  static DeviceSoundProbe _ringerFrom(Object? raw) {
    switch (raw) {
      case 'silent':
      case 'vibrate':
        return DeviceSoundProbe.muted;
      case 'normal':
        return DeviceSoundProbe.unmuted;
      default:
        return DeviceSoundProbe.unknown;
    }
  }

  /// **勿扰档**的原生读数 ⇒ ⇒ 三态。
  static DeviceSoundProbe _dndFrom(Object? raw) {
    switch (raw) {
      case 'on':
        return DeviceSoundProbe.muted;
      case 'off':
        return DeviceSoundProbe.unmuted;
      default:
        return DeviceSoundProbe.unknown;
    }
  }

  /// **设置引擎类型** —— **落盘**（不是只改内存）。
  ///
  /// ⚠️ 以前这里只改字段 ⇒ ⇒ 设置页每个 widget 一个实例 ⇒ ⇒ 选完就丢
  /// ⇒ ⇒ 而且**说话那条路**用的是**另一个**实例 ⇒ ⇒ 用户的选择从来没生效过。
  Future<void> setEngineType(TtsEngineType type) async {
    _engineType = type;
    await AppConfigService().setTtsEngineType(type.value);
  }

  /// **设置外部服务地址** —— **落盘**（同上）。
  Future<void> setExternalUrl(String url) async {
    _externalUrl = url;
    await AppConfigService().setTtsExternalUrl(url);
  }

  /// **这台大脑有没有配语音合成模型** —— **宿主维护的当前值**（同步读）。
  ///
  /// ⚠️ **不许在出声路径上等大脑** —— 那一格要读大脑（端脑的 client 自带
  /// 就绪门 ⇒ ⇒ 大脑没起来时那次读会**等它起来**）⇒ ⇒ 若把它放进
  /// [speak] 的路径 ⇒ ⇒ **每一声都要等大脑** ⇒ ⇒ 那就是「出声卡住」。
  /// ⇒ ⇒ 值由**宿主**推过来（provider 监听器）⇒ ⇒ 引擎这一格是同步的。
  /// ⚠️ **null ⇒ ⇒ 判不了**（不是「没配」）⇒ ⇒ 引擎按「不猜」处理。
  static bool? hasConfiguredTtsModel;

  /// **没配引擎时用哪条腿** —— 2026-12-04 用户裁定：
  /// 「如果不配置模型默认渲初始化 Android 内置 tts」。
  ///
  /// ⚠️ **判据是「有没有配模型」，不是「默认档写死哪条」** ⇒ ⇒
  /// ❶ **配了语音合成模型 ⇒ ⇒ 走端脑腿**（能力页那张表才是「用哪个模型」
  ///    的真相源 ⇒ ⇒ 那一格不能被这次裁定吃掉）。
  /// ❷ **没配 ⇒ ⇒ 走 Android 内置腿**（并把它初始化起来）。
  /// ❸ **判不了（null）⇒ ⇒ 不猜** ⇒ ⇒ 保持端脑腿 ⇒ ⇒ 那条腿失败时
  ///    **回退到内置腿**（既有机制）⇒ ⇒ 结局与 ❷ 一样，只是多走一次
  ///    失败的往返。
  TtsEngineType _resolveDefaultLeg() {
    final configured = hasConfiguredTtsModel;
    if (configured == null) return TtsEngineType.brain;
    return configured ? TtsEngineType.brain : TtsEngineType.androidBuiltIn;
  }

  /// 从配置里读回**持久化的**引擎选择与外部地址。
  ///
  /// ⚠️ 这一步是「配了等于没配」的反面：读回来的才是**用户真的选的那个**。
  Future<void> _loadPersistedConfig() async {
    final cfg = AppConfigService();
    await cfg.init();
    final type = cfg.ttsEngineType;
    if (type != null && type.isNotEmpty) {
      _engineType = TtsEngineType.values.firstWhere(
        (t) => t.value == type,
        orElse: () => TtsEngineType.brain,
      );
    } else {
      // ⚠️ **没配引擎 ⇒ ⇒ 按「有没有配模型」决定默认腿**（2026-12-04
      // 裁定）⇒ ⇒ 配了 ⇒ 端脑腿；没配 ⇒ Android 内置腿。
      _engineType = _resolveDefaultLeg();
    }
    _externalUrl = cfg.ttsExternalUrl ?? '';
  }

  /// **把「默认那条腿」准备好** —— 2026-12-04 裁定：「不配置模型 ⇒ ⇒
  /// 默认**初始化** Android 内置 TTS」。
  ///
  /// ⚠️ **不许等第一次出声才初始化** ⇒ ⇒ 那一次会迟到（设备上没有内置
  /// 引擎时探针要 2.5 秒）⇒ ⇒ 用户只看到「没出声」。
  /// ⚠️ **读不到「配没配模型」时（大脑没起来）⇒ ⇒ 内置那条腿也先准备好**
  /// —— 端脑腿失败时的回退路径**就是它** ⇒ ⇒ 提前初始化省掉那 2.5 秒。
  Future<bool> warmUp() async {
    await _loadPersistedConfig();
    // ⚠️ **判不了 ⇒ ⇒ 内置那条腿也先准备好** —— 端脑腿失败时的回退路径
    // **就是它** ⇒ ⇒ 提前初始化省掉那 2.5 秒。
    if (_engineType == TtsEngineType.androidBuiltIn) return initialize();
    if (hasConfiguredTtsModel == null) return initialize();
    return false;
  }

  /// **只读回持久化的引擎选择**（快）—— 不带 Android TTS 探针。
  ///
  /// ⚠️ 设置页要**先**把「用户选的是哪条腿」摆出来 ⇒ ⇒ `initialize()` 里
  /// 那 5 次 Android TTS 探针（设备上没有内置 TTS 时 ≈ 2.5 秒）**不能**
  /// 挡在第一帧前面 ⇒ ⇒ 否则页面先显示「Android 内置／未就绪」，2.5 秒后
  /// 才翻成真值 ⇒ ⇒ **「界面在骗人」**（2026-11-15 真机实测：MIX 4 没有
  /// 内置 TTS ⇒ 设置页首帧恒是那句假话）。
  Future<TtsEngineType> loadEngineSelection() async {
    await _loadPersistedConfig();
    return _engineType;
  }

  Future<bool> initialize() async {
    // ⚠️ **先读回持久化的选择** —— 否则界面显示的永远是默认值，
    // 而用户明明选过别的引擎 ⇒ ⇒ 「界面在骗人」＋「说话用默认引擎」。
    await _loadPersistedConfig();
    // ⚠️ **8×500ms ≈ 4 秒**（2026-12-06）—— 原生那侧「默认引擎起不来
    // ⇒ 逐个显式试已装引擎」（TtsManager.startExplicitEngineRetry）的
    // 显式引擎初始化通常 1~2 秒 ⇒ ⇒ 5 次（2.5 秒）会在「默认引擎失败
    // 慢 + 引擎初始化」叠加时把还在路上的成功误报成失败。
    const maxRetries = 8;
    const retryDelay = Duration(milliseconds: 500);

    for (int i = 0; i < maxRetries; i++) {
      try {
        final result = await _channel.invokeMethod<bool>('isInitialized');
        _isInitialized = result ?? false;
        if (_isInitialized) return true;
        if (i < maxRetries - 1) {
          await Future.delayed(retryDelay);
        }
      } catch (e) {
        debugPrint('TtsEngine.initialize error: $e');
        _isInitialized = false;
        return false;
      }
    }
    return _isInitialized;
  }

  Future<bool> isAvailable() async {
    if (_engineType == TtsEngineType.external && _externalUrl.isEmpty) {
      return false;
    }
    return initialize();
  }

  /// **当前这条腿**就绪吗 —— 设置页显示的那一格。
  ///
  /// ⚠️ **不许拿别的腿的状态冒充当前腿** —— 以前这里恒是「Android 内置
  /// TTS 的探针结果」⇒ ⇒ 默认腿改成「大脑」之后，设置页会显示「未就绪」
  /// 而**大脑那条腿明明是通的** ⇒ ⇒ 「界面在骗人」那一族。
  /// （真机实测 2026-11-15：设备上 Android TTS `status=-1` ⇒ 设置页显示
  /// 「未就绪」，而同一时刻脑面合成 200 ⇒⇒ 真在出声。）
  Future<bool> isEngineReady() async {
    switch (_engineType) {
      case TtsEngineType.brain:
        // 端脑面在不在（端口现读 ⇒ 大脑重启自动跟）。
        return (runtimeAgentPort?.call() ?? 0) > 0;
      case TtsEngineType.rust:
        return (runtimeNeuronPort?.call() ?? 0) > 0;
      case TtsEngineType.external:
        return _externalUrl.isNotEmpty;
      case TtsEngineType.androidBuiltIn:
        return initialize();
    }
  }

  /// 说话。
  ///
  /// ⚠️ **返回结果**（以前返回 `void` ⇒ ⇒ 调用方拿不到「没出声」这个事实
  /// ⇒ ⇒ 只能靠猜）⇒ ⇒ 现在**成功/失败都带出来**，失败还有**原因**。
  ///
  /// ⚠️ **TTS 模型没设置 ⇒ 用 Android 内置出声**（2026-11-13 产品裁定）：
  /// 引擎选了 Rust 而大脑里没有注册 TTS 引擎时，`/v1/audio/speech` 回
  /// **400 + `NoRegisteredModel: register at least one TTS model`**
  /// （neuron 的 tts registry 为空）；大脑没起来则是连接失败（端口 0）——
  /// 这些对说话的人来说是同一件事：**这条腿说不了**。以前失败只剩一行
  /// debugPrint ⇒ ⇒ **回复文本无声消失**。现在这条腿任何失败都落到
  /// Android 内置通道出声 ⇒ 有声音才是诚实的结果。
  ///
  /// [allowFallback] 关掉回退是给设置页「试听」用的：试听要试的就是
  /// **当前配置的那个引擎**，回退会把「没配置」听成「配置生效了」。
  ///
  /// [force] **用户执意要听**（点了「仍要朗读」）⇒ ⇒ **绕过整个安静判定**
  /// ⇒ ⇒ 替他省算力就是替他做主 ⇒ ⇒ 他点了就该出声。
  ///
  /// [lang] **兜底语种提示**（不是命令）—— ⚠️ 以前这一格**只**喂给
  /// Android 腿与外部腿 ⇒ ⇒ 端脑／neuron 那两条本地腿**把 lang 直接丢掉**
  /// ⇒ ⇒ 英文文本被喂进纯中文族 ⇒ ⇒ **胡话**（而且回 200 ＋ 非空音频
  /// ⇒ ⇒ **失败长得像成功**）。
  /// ⇒ ⇒ 现在**三条腿都带语种**：① **检测优先、提示兜底**（与服务器同一
  /// 口径 ⇒ ⇒ 客户端传错**不会**造成胡话，服务器会自己重判）；② 检测结果
  /// 给服务器当提示；③ 给 Android 内置腿当 locale（那一腿不经过服务器）。
  Future<TtsSpeakResult> speak(
    String text, {
    String lang = 'zh-CN',
    bool allowFallback = true,
    String? lobe,
    bool reportSkip = true,
    bool force = false,
  }) async {
    // ⚠️ **在途计数** —— 这一轮从现在起「占着」（合成 ∪ 播放）⇒ ⇒
    // `isBusy` 那一格才判得出「这一轮**真的**结束了没有」⇒ ⇒ 否则
    // 「还在合成」那一段会被漏掉 ⇒ ⇒ 开麦提前 ⇒ ⇒ 录进 agent 自己的
    // 朗读 ⇒ ⇒ 用户的话被吞掉。
    _activeRounds++;
    try {
      return await _speakRound(
        text,
        lang: lang,
        allowFallback: allowFallback,
        lobe: lobe,
        reportSkip: reportSkip,
        force: force,
      );
    } finally {
      _activeRounds--;
    }
  }

  /// **一轮朗读的本体** —— 外层 [speak] 负责在途计数 ⇒ ⇒ 这里是纯粹的
  /// 「合成 → 播放 → 报结局」。
  Future<TtsSpeakResult> _speakRound(
    String text, {
    required String lang,
    required bool allowFallback,
    String? lobe,
    required bool reportSkip,
    required bool force,
  }) async {
    if (text.isEmpty) return const TtsSpeakResult.spoke();

    // ⚠️ **语种是「从字节读出来的事实」**（判据见 lib/tts_language.dart）。
    final language = resolveTtsLanguage(text, hint: lang);

    // ⚠️ **本轮的身份** —— 「这一轮朗读」与「用户开始说话」用**同一枚
    // 计数**对账 ⇒ ⇒ 用户在合成途中开口 ⇒ ⇒ 这一轮**不许再出声**。
    final epoch = _bargeInEpoch;

    // ⚠️ **设备「该安静」⇒ 一次合成都不发**（省 TTS 算力）——
    // · 音量 0 那一档：合成出来的音频**没人听得见** ⇒ ⇒ 那一发纯属浪费；
    // · 静音／振动／勿扰那两档：媒体流其实**还有声**，但用户说了「静音模
    //   式也不需要 tts」⇒ ⇒ 那是**产品裁定**（尊重意图、少烧算力）。
    //
    // ⚠️ **「查不到」不跳**（那一档是 unknown）⇒ ⇒ 宁可多合成一次，也
    // 绝不静默吞掉声音。
    //
    // ⚠️ **force** ⇒ ⇒ **绕过这一整个判定** ⇒ ⇒ 用户执意要听。
    if (!force) {
      final deviceAudio = await deviceAudioState();
      final skipReason = deviceAudio.skipReason;
      if (skipReason != null) {
        debugPrint(
          'TtsEngine.speak: $skipReason —— 已跳过朗读（省一次 TTS 算力）',
        );
        // ⚠️ **报不报由调用方决定** —— 自动朗读（每轮都会来一次）是
        // **后台行为** ⇒ ⇒ 跳过是尊重用户意图 ⇒ ⇒ 静默；手动朗读／
        // 试听是**用户明确要求出声** ⇒ ⇒ 必须说清「为什么没声」。
        if (reportSkip) _reportSkip(skipReason);
        return TtsSpeakResult.skippedMuted(skipReason);
      }
    }

    // ⚠️ **已经被打断的那一轮 ⇒ 一次合成都不发**（省算力，也不吵）——
    if (_interrupted(epoch)) {
      return const TtsSpeakResult.interruptedByUser(_bargeInReason);
    }

    // ⚠️ **先读回持久化的引擎选择**（每一条腿都要）——
    //   ❶ 用户在设置页**选过**的那条腿必须真的被用（不读配置 ⇒ ⇒
    //      「选过 Rust 却被 brain 腿接管」⇒ ⇒ 「配了等于没配」）；
    //   ❷ 端脑腿**不探原生 TTS** ⇒ ⇒ 它不经过 `initialize()` ⇒ ⇒
    //      不在这里读配置，**钥匙（admin token）也拿不到** ⇒ ⇒ 401。
    await _loadPersistedConfig();

    switch (_engineType) {
      case TtsEngineType.brain:
        return _speakBrain(
          text,
          language,
          epoch: epoch,
          lobe: lobe,
          allowFallback: allowFallback,
        );
      case TtsEngineType.rust:
        return _speakRust(
          text,
          language,
          epoch: epoch,
          allowFallback: allowFallback,
        );
      case TtsEngineType.external:
        if (_externalUrl.isNotEmpty) {
          return _speakExternal(text, language, epoch: epoch);
        }
        // ⚠️ **外部地址没配 ⇒ 这一格「说不出来」** ⇒ ⇒ 留痕，不静默。
        final reason = '外部 TTS 地址没配';
        debugPrint('TtsEngine.speak: $reason');
        if (allowFallback) {
          return _speakAndroid(text, language, epoch: epoch);
        }
        reportFailure(reason, kind: TtsFailureKind.engineFailed);
        return TtsSpeakResult.failed(reason);
      case TtsEngineType.androidBuiltIn:
        return _speakAndroid(text, language, epoch: epoch);
    }
  }

  /// **端脑腿** —— 让**端脑**按能力页的「语音合成」默认模型合成。
  ///
  /// ⚠️ **为什么必须走端脑**：能力页那张表（`defaults.tts`）的真相源在
  /// **端脑**（`capability-defaults`）⇒ ⇒ 端脑的 `voice/synthesize` 会
  /// 按「显式 → 叶区覆盖 → 全局默认」解析模型 id（`effective_voice_model`）
  /// ⇒ ⇒ **客户端不必（也不该）自己猜该用哪个模型**。
  ///
  /// ⚠️ **门**：这一面是**写门** ⇒ ⇒ **只认 admin token**（读门 shadow key
  /// 不够）—— 真机实测：只带 `X-Shadow-Key` ⇒ **401**（`door_closed`）；
  /// 带 `X-Admin-Token` ⇒ **200 + audio/mpeg**。
  ///
  /// ⚠️ **返回的是二进制**（`audio/mpeg`）⇒ ⇒ 必须读 `bodyBytes`
  /// （读 `body` 会按 UTF-8 解码成乱码）。
  Future<TtsSpeakResult> _speakBrain(
    String text,
    TtsTextLanguage lang, {
    required int epoch,
    String? lobe,
    required bool allowFallback,
  }) async {
    if (_interrupted(epoch)) {
      return const TtsSpeakResult.interruptedByUser(_bargeInReason);
    }
    final port = runtimeAgentPort?.call() ?? 0;
    if (port <= 0) {
      final reason = '端脑没起来（端口未知）';
      debugPrint('TtsEngine._speakBrain: $reason');
      if (allowFallback) {
        return _speakAndroid(text, lang, epoch: epoch, upstreamFailure: reason);
      }
      reportFailure(reason, kind: TtsFailureKind.engineFailed);
      return TtsSpeakResult.failed(reason);
    }

    final http.Response response;
    try {
      // ⚠️ **不带 model** ⇒ ⇒ 端脑自己按分档默认解析（= 能力页那一档）。
      // ⚠️ **路径写成字面量** ⇒ ⇒ 端点图闸的扫描器认得这条调用点
      // （`DART_CALLS` 里登记了 `_postBytes` 这一族）⇒ ⇒ 新调用点**在闸的
      // 监视下** ⇒ ⇒ 表里那一行会被核「客户端打的是不是端脑真有的那条路由」。
      response = await _postBytes(
        '/api/encephalon/voice/synthesize',
        {
          'text': text,
          // ⚠️⚠️ **语种**（2026-12-08 真撞出来的真缺陷）—— 这一条以前
          // **只递 text** ⇒ ⇒ 端脑那层**没有语种** ⇒ ⇒ 英文文本被喂进
          // 纯中文族 ⇒ ⇒ **胡话**（回 200 ＋ 非空音频 ⇒ ⇒ 失败长得像成功）
          // ⇒ ⇒ 现在**带上语种**（服务器检测优先、提示兜底 ⇒ ⇒ 传错也不会
          // 造成胡话）。
          'language': lang.hintTag,
          // ⚠️ **叶区**（可选）—— 端脑的解析顺序是「显式 → **叶区覆盖** →
          // 全局默认」⇒ ⇒ 带了它，叶区级的那档 TTS 覆盖才生效
          // （不带 ⇒ ⇒ 只走全局默认那一档）。
          if (lobe != null && lobe.isNotEmpty) 'lobe': lobe,
        },
      );
    } catch (e) {
      debugPrint('TtsEngine._speakBrain: 端脑不可达 ($e)');
      if (allowFallback) {
        return _speakAndroid(
          text,
          lang,
          epoch: epoch,
          upstreamFailure: '端脑不可达：$e',
        );
      }
      final reason = '端脑不可达：$e';
      reportFailure(reason, kind: TtsFailureKind.engineFailed);
      return TtsSpeakResult.failed(reason);
    }

    if (response.statusCode != 200 || response.bodyBytes.isEmpty) {
      // ⚠️ **人话优先**（2026-12-05）—— 端脑把 neuron 的
      // `InsufficientResources` 已经人话化过（「本机内存装不下这个模型…」）
      // ⇒ ⇒ 横幅/降级通知带**这一句**；解不开才回落原样摘录。
      final detail =
          _errorMessageOf(response.body) ?? _excerpt(response.body);
      final reason =
          '端脑合成失败（HTTP ${response.statusCode}）：$detail';
      debugPrint('TtsEngine._speakBrain: $reason');
      if (allowFallback) {
        return _speakAndroid(text, lang, epoch: epoch, upstreamFailure: reason);
      }
      reportFailure(reason, kind: TtsFailureKind.engineFailed);
      return TtsSpeakResult.failed(reason);
    }

    // ⚠️ **合成这一段路上用户开口了** ⇒ ⇒ 这一轮**不许再出声** ——
    // 只停「正在播的」不够（那一刻压根还没播）。
    if (_interrupted(epoch)) {
      return const TtsSpeakResult.interruptedByUser(_bargeInReason);
    }
    final played = await _playAudioBytes(response.bodyBytes);
    // ⚠️ **这一轮在播的时候被用户语音输入掐断了** ⇒ ⇒ 报「被打断」，
    // 不许报「没播出来」（那是故障的读法）⇒ ⇒ 也不是「成功」（声音断了）。
    if (_interrupted(epoch)) {
      return const TtsSpeakResult.interruptedByUser(_bargeInReason);
    }
    if (!played) {
      final reason = '端脑合成成功，但音频没播出来';
      reportFailure(reason, kind: TtsFailureKind.engineFailed);
      return TtsSpeakResult.failed(reason);
    }
    return const TtsSpeakResult.spoke();
  }

  /// Android 内置 TTS（原生通道）—— **唯一实现**：正常腿与其它腿的
  /// 回退都走这一条。同一条规则写两份 ⇒ 变异只打掉一份时另一份会把
  /// 断言喂饱（假绿教训，别再犯）。
  ///
  /// ⚠️ **[upstreamFailure] ＝ 把这一发送进回退的那次上游失败**（原话）——
  /// · 回退**出了声** ⇒ 降级通知带上它（「选了 A、跑了 B」要说清，不许
  ///   静默冒充配置生效）；
  /// · 回退**也失败** ⇒ 失败原话**两条都带**（真因在前——只有「Android
  ///   内置没起来」那条的横幅是在说谎的另一半）。
  Future<TtsSpeakResult> _speakAndroid(
    String text,
    TtsTextLanguage lang, {
    required int epoch,
    String? upstreamFailure,
  }) async {
    if (_interrupted(epoch)) {
      return const TtsSpeakResult.interruptedByUser(_bargeInReason);
    }
    const androidInitFailure =
        'Android 内置 TTS 没初始化（这台设备上它不可用）';
    final initialized = await initialize();
    if (!initialized) {
      // ⚠️ **这台设备上 Android 内置 TTS 可能压根起不来**（真机实测
      // MIX 4：`TtsManager: onInit: isInitialized=false, status=-1`
      // ⇒ 设备上只有 `com.xiaomi.mibrain.speech`）⇒ ⇒ 这一格「说不出来」
      // ⇒ ⇒ **必须留痕**（以前只 debugPrint ⇒ 用户只看到「没声音」）。
      // ⚠️ **上游真因在前**（2026-12-05）：只有 Android 那条的横幅会把
      // 「voxcpm2 装不下」说成「内置 TTS 起不来」——真因被回退吞了。
      final reason = upstreamFailure == null
          ? androidInitFailure
          : '$upstreamFailure；回退系统语音也失败：$androidInitFailure';
      debugPrint('TtsEngine._speakAndroid: TTS not initialized');
      // ⚠️ **这一族是「配置缺口」** ⇒ ⇒ 界面据此给一枚「去选语音合成模型」
      // 的出口（真解就在那儿）⇒ ⇒ 其余那些失败族**不给**那一枚。
      reportFailure(
        reason,
        kind: TtsFailureKind.deviceEngineUnavailable,
      );
      return TtsSpeakResult.failed(reason);
    }
    try {
      // ⚠️ **locale**（原生只认 zh-CN／en-US）⇒ ⇒ 英文文本要用**英语的嗓子**
      // ⇒ ⇒ 否则这一条腿会用中文嗓子念英文（另一种胡话）。
      await _awaitRoundEnd(
        _channel.invokeMethod<bool>('speak', {
          'text': text,
          'lang': lang.androidLocale,
        }),
      );
      // ⚠️ **这一轮在播的时候被用户语音输入掐断了** ⇒ ⇒ 报「被打断」，
      // 不许报「出声了」（声音断了）⇒ ⇒ 也不许报「失败」（那是故障的读法）。
      if (_interrupted(epoch)) {
        return const TtsSpeakResult.interruptedByUser(_bargeInReason);
      }
      // ⚠️ **出声了，但不是配置的那个引擎说的** ⇒ ⇒ 降级要有名字
      // （2026-12-05）—— 不进失败流（有声音，不是故障），进降级流。
      if (upstreamFailure != null) _reportDowngrade(upstreamFailure);
      return const TtsSpeakResult.spoke();
    } catch (e) {
      debugPrint('TtsEngine._speakAndroid error: $e');
      final androidReason = 'Android 内置 TTS 出声失败：$e';
      final reason = upstreamFailure == null
          ? androidReason
          : '$upstreamFailure；回退系统语音也失败：$androidReason';
      reportFailure(reason, kind: TtsFailureKind.engineFailed);
      return TtsSpeakResult.failed(reason);
    }
  }

  Future<TtsSpeakResult> _speakRust(
    String text,
    TtsTextLanguage lang, {
    required int epoch,
    required bool allowFallback,
  }) async {
    if (_interrupted(epoch)) {
      return const TtsSpeakResult.interruptedByUser(_bargeInReason);
    }
    final http.Response response;
    try {
      response = await _http.post(
        Uri.parse(_rustTtsUrl),
        // ⚠️ **门罩住整张面**（2026-11-03）⇒ ⇒ neuron's `/v1/audio/speech`
        // 现在也在门型表管辖内 ⇒ ⇒ POST ⇒ 落**写门**（只认 admin token）
        // ⇒ ⇒ 不递钥匙就是 401 ⇒ ⇒ 递全部的钥匙（读门 ∪ admin）。
        headers: {
          'Content-Type': 'application/json',
          ..._doorHeaders(),
        },
        // ⚠️⚠️ **请求体形状**（2026-12-08 真撞）—— 这一条以前递的是
        // {'text','voice_path','speed'} ⇒ ⇒ 而 neuron's SpeechRequest 是
        // {'input','voice',…} ⇒ ⇒ **字段名对不上** ⇒ ⇒ 'input' 缺失 ⇒ ⇒
        // 反序列化就 400 ⇒ ⇒ 而 'speed': null 又会打爆 f32 ⇒ ⇒
        // **这条腿从来没通过**（一直在悄悄回退到 Android 内置）。
        //
        // ⚠️ **不递 model** ⇒ ⇒ 服务器**按语种自己挑**（英文文本不会落到
        // 纯中文族）⇒ ⇒ 语种也一并递上。
        body: json.encode({
          'input': text,
          'language': lang.hintTag,
        }),
      );
    } catch (e) {
      // 大脑没起来（端口 0 / 连接拒绝）：对「模型没设置」来说是同一个事实。
      debugPrint('TtsEngine._speakRust: brain unreachable ($e)');
      if (allowFallback) {
        return _speakAndroid(
          text,
          lang,
          epoch: epoch,
          upstreamFailure: '本地大脑不可达：$e',
        );
      }
      final reason = '本地大脑不可达：$e';
      reportFailure(reason, kind: TtsFailureKind.engineFailed);
      return TtsSpeakResult.failed(reason);
    }

    if (response.statusCode != 200) {
      // 「没设置」的真机判据在体内：400 + NoRegisteredModel（neuron tts
      // registry 空）。其余非 200（401 门禁 / 上游炸）同样是「这条腿说不了」。
      debugPrint(
        'TtsEngine._speakRust: HTTP ${response.statusCode} '
        '${_excerpt(response.body)}',
      );
      final reason =
          '本地大脑回 ${response.statusCode}：${_excerpt(response.body)}';
      if (allowFallback) {
        return _speakAndroid(text, lang, epoch: epoch, upstreamFailure: reason);
      }
      reportFailure(reason, kind: TtsFailureKind.engineFailed);
      return TtsSpeakResult.failed(reason);
    }

    try {
      final rawBytes = response.bodyBytes;
      if (rawBytes.isEmpty) {
        debugPrint('TtsEngine._speakRust: No audio in response');
        // ⚠️ `await` —— 不加的话这条 `return` 把一个 Future 从 try 里抛出去
        // ⇒ ⇒ 异常会**绕过**这个 try 的 catch ⇒ ⇒ 错误没人接。
        if (allowFallback) {
          return await _speakAndroid(
            text,
            lang,
            epoch: epoch,
            upstreamFailure: '本地大脑回 200 但没有音频',
          );
        }
        final reason = '本地大脑回 200 但没有音频';
        reportFailure(reason, kind: TtsFailureKind.engineFailed);
        return TtsSpeakResult.failed(reason);
      }

      // ⚠️⚠️ **回包有两种形状**（2026-12-08 真撞）—— neuron's
      // /v1/audio/speech 回的是**原始音频字节**（audio/mpeg）⇒ ⇒ 而这一条
      // 以前只认「JSON 里带 base64 的 audio」⇒ ⇒ 形状对不上 ⇒ ⇒ 解不开
      // ⇒ ⇒ 一直在悄悄回退到 Android 内置（用户听到的是**系统嗓音**，不是
      // 大脑合成的那一份）⇒ ⇒ **失败长得像成功**。
      //
      // ⚠️ 两种都认：先试 JSON 形状 ⇒ ⇒ 不是就当**原始字节**。
      final jsonMap = _tryJsonMap(rawBytes);
      final audioField = jsonMap?['audio'];
      final audioBytes = (audioField is String && audioField.isNotEmpty)
          ? base64Decode(audioField)
          : rawBytes;
      // ⚠️ **合成这一段路上用户开口了** ⇒ ⇒ 这一轮**不许再出声**。
      if (_interrupted(epoch)) {
        return const TtsSpeakResult.interruptedByUser(_bargeInReason);
      }
      final played = await _playAudioBytes(audioBytes);
      // ⚠️ **这一轮在播的时候被用户语音输入掐断了** ⇒ ⇒ 报「被打断」。
      if (_interrupted(epoch)) {
        return const TtsSpeakResult.interruptedByUser(_bargeInReason);
      }
      if (!played) {
        final reason = '本地大脑合成成功，但音频没播出来';
        reportFailure(reason, kind: TtsFailureKind.engineFailed);
        return TtsSpeakResult.failed(reason);
      }
      return const TtsSpeakResult.spoke();
    } catch (e) {
      debugPrint('TtsEngine._speakRust error: $e');
      if (allowFallback) {
        return _speakAndroid(
          text,
          lang,
          epoch: epoch,
          upstreamFailure: '本地大脑的音频解不开：$e',
        );
      }
      final reason = '本地大脑的音频解不开：$e';
      reportFailure(reason, kind: TtsFailureKind.engineFailed);
      return TtsSpeakResult.failed(reason);
    }
  }

  /// 日志用的响应体摘录（真因要看得见，但不许把整段音频糊进日志）。
  static String _excerpt(String s) =>
      s.length <= 160 ? s : '${s.substring(0, 160)}…';

  /// **这段字节是不是「JSON 里带 base64 音频」的形状** —— 解不开就返回
  /// **null**（不是抛，也不是静默）。
  ///
  /// ⚠️ **不许写成空的 `catch (_) { }`** —— 那一格是「静默吞异常」那一族
  /// （`failure-masking` 闸的 D1 会红）⇒ ⇒ 形状识别失败**也要留痕**
  /// （真因进日志）⇒ ⇒ 回落路径照样 `failed(reason)` 报出去 ⇒ ⇒
  /// 「失败要说真话」这一格两样都占。
  static Map<String, dynamic>? _tryJsonMap(List<int> bytes) {
    try {
      final decoded = json.decode(utf8.decode(bytes));
      return decoded is Map<String, dynamic> ? decoded : null;
    } catch (e) {
      debugPrint('TtsEngine: 这段回应不是 JSON 形状 ($e)');
      return null;
    }
  }

  /// **等这一轮真的结束** —— 原生在轮末才 resolve ⇒ ⇒ 这里只补一个**上限**。
  ///
  /// ⚠️ **为什么要有上限** —— 原生那一格要是没回调（引擎卡住／音频焦点被
  /// 抢／系统 TTS 静默失败）⇒ ⇒ 这个 future 永不着落 ⇒ ⇒ 界面永远停在
  /// 「正在朗读」⇒ ⇒ 「失败长得像成功」。⇒ ⇒ 超时按「已出声但没等到结束」
  /// 处理（音频已经交给播放器了 ⇒ 那一格不许说成「没播出来」）。
  static const Duration _roundEndTimeout = Duration(seconds: 60);

  Future<bool> _awaitRoundEnd(Future<bool?> pending) async {
    final completer = Completer<bool>();
    var timedOut = false;
    final timer = Timer(_roundEndTimeout, () {
      timedOut = true;
      if (!completer.isCompleted) completer.complete(true);
    });
    unawaited(
      pending.then<void>(
        (v) {
          timer.cancel();
          if (!completer.isCompleted) completer.complete(v ?? false);
        },
        onError: (Object e) {
          timer.cancel();
          if (!completer.isCompleted) completer.complete(false);
        },
      ),
    );
    final result = await completer.future;
    if (timedOut) {
      debugPrint(
        '[TtsEngine] 轮末回调超时（${_roundEndTimeout.inSeconds}s）⇒ ⇒ 这一格判不了（按「已出声」处理）',
      );
    }
    return result;
  }

  /// **真播放** —— 把音频字节交给**原生**（`MediaPlayer`）。
  ///
  /// ⚠️ 以前这一格**只 debugPrint**（「Playing N bytes」）⇒ ⇒ 音频取到了
  /// 却**从来没响过** ⇒ ⇒ 「取到了」被当成了「播出来了」。
  ///
  /// ⚠️ **零新增依赖**：pubspec 里没有任何音频播放包 ⇒ ⇒ 走**既有的**
  /// `com.ibloc.shadow/tts` 通道（原生那边本来就管出声）。
  Future<bool> _playAudioBytes(List<int> audioBytes) async {
    if (audioBytes.isEmpty) return false;
    try {
      // ⚠️ **等这一轮真的结束** —— 原生在轮末才 resolve（播完 true ／
      // 被打断或出错 false）⇒ ⇒ 这一格才判得出「播放中被掐断」。
      final ok = await _awaitRoundEnd(
        _channel.invokeMethod<bool>('playAudio', {
          'bytes': base64Encode(audioBytes),
        }),
      );
      if (ok != true) {
        debugPrint('TtsEngine._playAudioBytes: 原生播放没成功');
        return false;
      }
      debugPrint('TtsEngine._playAudioBytes: ${audioBytes.length} bytes → 原生播放');
      return true;
    } catch (e) {
      debugPrint('TtsEngine._playAudioBytes error: $e');
      return false;
    }
  }

  Future<TtsSpeakResult> _speakExternal(
    String text,
    TtsTextLanguage lang, {
    required int epoch,
  }) async {
    if (_interrupted(epoch)) {
      return const TtsSpeakResult.interruptedByUser(_bargeInReason);
    }
    try {
      final client = HttpClient();
      final request = await client.postUrl(Uri.parse(_externalUrl));
      request.headers.set('Content-Type', 'application/json');
      request.write(json.encode({'text': text, 'lang': lang.androidLocale}));
      final response = await request.close();
      final bytes = await response
          .fold<List<int>>(<int>[], (acc, chunk) => acc..addAll(chunk));
      client.close();

      if (response.statusCode != 200) {
        final reason = '外部 TTS 回 ${response.statusCode}';
        debugPrint('TtsEngine._speakExternal: $reason');
        reportFailure(reason, kind: TtsFailureKind.engineFailed);
        return TtsSpeakResult.failed(reason);
      }

      // ⚠️ 外部服务的形状**没有统一约定** ⇒ ⇒ 两种常见的都认：直接是音频
      // 字节 ／ JSON 里 base64 的音频。**都不是** ⇒ ⇒ 老实说「不像音频」。
      final contentType = response.headers.value('content-type') ?? '';
      if (contentType.contains('audio/')) {
        if (_interrupted(epoch)) {
          return const TtsSpeakResult.interruptedByUser(_bargeInReason);
        }
        final played = await _playAudioBytes(bytes);
        // ⚠️ **这一轮在播的时候被用户语音输入掐断了** ⇒ ⇒ 报「被打断」。
        if (_interrupted(epoch)) {
          return const TtsSpeakResult.interruptedByUser(_bargeInReason);
        }
        if (!played) {
          const reason = '外部 TTS 回了音频，但没播出来';
          reportFailure(reason, kind: TtsFailureKind.engineFailed);
          return TtsSpeakResult.failed(reason);
        }
        return const TtsSpeakResult.spoke();
      }
      final data = _tryJsonMap(bytes);
      final audioBase64 = data?['audio'] as String?;
      if (audioBase64 != null && audioBase64.isNotEmpty) {
        if (_interrupted(epoch)) {
          return const TtsSpeakResult.interruptedByUser(_bargeInReason);
        }
        final played = await _playAudioBytes(base64Decode(audioBase64));
        // ⚠️ **这一轮在播的时候被用户语音输入掐断了** ⇒ ⇒ 报「被打断」。
        if (_interrupted(epoch)) {
          return const TtsSpeakResult.interruptedByUser(_bargeInReason);
        }
        if (!played) {
          const reason = '外部 TTS 回了音频，但没播出来';
          reportFailure(reason, kind: TtsFailureKind.engineFailed);
          return TtsSpeakResult.failed(reason);
        }
        return const TtsSpeakResult.spoke();
      }
      const reason = '外部 TTS 回的不是音频（content-type 不是 audio/*，也没有 audio 字段）';
      debugPrint('TtsEngine._speakExternal: $reason');
      reportFailure(reason, kind: TtsFailureKind.engineFailed);
      return TtsSpeakResult.failed(reason);
    } catch (e) {
      debugPrint('TtsEngine._speakExternal error: $e');
      final reason = '外部 TTS 服务不可达：$e';
      reportFailure(reason, kind: TtsFailureKind.engineFailed);
      return TtsSpeakResult.failed(reason);
    }
  }

  /// **打断朗读** —— 用户开始语音输入时调用（也用于「点一下就停」）。
  ///
  /// ⚠️ **两件事一起做**：① 原生那边停（MediaPlayer／Android TTS）
  /// ② **epoch 加一** ⇒ ⇒ **在途的合成**回来以后不许播 ⇒ ⇒ 否则这一刀
  /// 只在「恰好已经在播」的时候才生效 ⇒ ⇒ 看起来时灵时不灵。
  ///
  /// ⚠️ **打断不是失败** ⇒ ⇒ 不进失败流（不弹红条）—— 用户自己开口要说话，
  /// 按他说的做 ⇒ ⇒ 不该被说成「出错了」。
  Future<void> stop() async {
    _bargeInEpoch++;
    // ⚠️ **这一行是取证点** —— 真机 logcat 里要能看见「打断」真的发生了。
    debugPrint('[TtsEngine] 打断朗读（epoch=$_bargeInEpoch）');
    try {
      await _channel.invokeMethod<bool>('stop');
    } catch (e) {
      debugPrint('TtsEngine.stop error: $e');
    }
  }

  Future<bool> isSpeaking() async {
    try {
      final result = await _channel.invokeMethod<bool>('isSpeaking');
      return result ?? false;
    } catch (e) {
      debugPrint('TtsEngine.isSpeaking error: $e');
      return false;
    }
  }
}
