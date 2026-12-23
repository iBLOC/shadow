import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;

import 'services/app_config_service.dart';
import 'services/error_reporter.dart';

/// **转写结果** —— 失败要带出去（不许只留一行 debugPrint）。
class AsrResult {
  /// 转写出来的文本（失败时 null）。
  final String? text;

  /// 没转写出来的**原因**（原话，不重包）⇒ ⇒ 界面能说清「为什么没听见」。
  final String? reason;

  const AsrResult.ok(this.text) : reason = null;
  const AsrResult.failed(this.reason) : text = null;

  bool get ok => text != null;
}

/// **转写失败的归因** —— 「没配」与「坏了」必须分开说。
///
/// ⚠️ 为什么：**大脑那边「这台大脑一个 ASR 引擎都没注册」回的是 503
/// ＋ `NoRegisteredModel: register at least one ASR model`**
/// ⇒ ⇒ 旧版一律包成「大脑转写失败（HTTP 503）」⇒ ⇒ 一个**配置缺口**
/// 被报成了**服务故障** ⇒ ⇒ 用户会去查网络／端口／钥匙 ⇒ ⇒ 真因在
/// 「这台大脑还没装语音识别引擎」。
enum AsrFailureKind {
  /// 大脑里**一个 ASR 引擎都没注册**（`NoRegisteredModel`）。
  noEngineRegistered,

  /// 配置指向的那枚引擎**还没注册**（`ModelNotRegistered`）。
  modelNotRegistered,

  /// **真失败**（引擎跑了但失败／网络／门）。
  failed,
}

/// **一次转写失败的归因**（kind ＋ 人话 ＋ **大脑原话**）。
class AsrFailure {
  /// 归因。
  final AsrFailureKind kind;

  /// **界面那句话**（干净 ⇒ ⇒ 不带 JSON ⇒ ⇒ 用户读得懂）。
  final String reason;

  /// **大脑原话**（证据 ⇒ ⇒ **只进日志**，不进界面）。
  final String detail;

  const AsrFailure(this.kind, this.reason, this.detail);
}

/// **纯函数**：把大脑的失败回包归成三类。
///
/// ⚠️ **判据靠错误体的字形，不靠状态码**：大脑对「没装引擎」回 **503**、
/// 对「配了但那枚还没注册」也回 **503**、对「显式 id 不认识」回 **400**
/// ⇒ ⇒ 状态码**分不开**这三族 ⇒ ⇒ 必须按体里的形状判。
///
/// ⚠️ **判据字形与桌面端那份逐字同源**
/// （`shadow-desktop/src/lib/asrFailure.ts` 的 `classifyAsrFailure`）
/// ⇒ ⇒ 两端不许各说各话。
///
/// ⚠️ **原话不重包**：大脑说了哪一档／哪一枚（`capability default 'asr' ->
/// xxx`／`lobe 'temporal' override -> xxx`）**是证据** ⇒ ⇒ 留在 reason 里。
AsrFailure classifyAsrFailure({required int status, required String body}) {
  final detail = AsrEngine._excerpt(body);
  if (body.contains('NoRegisteredModel') ||
      body.contains('register at least one ASR model')) {
    return AsrFailure(
      AsrFailureKind.noEngineRegistered,
      '这台大脑还没装语音识别引擎 —— 可以添加云供应商，或下载一个本地模型',
      detail,
    );
  }
  if (body.contains('ModelNotRegistered')) {
    return AsrFailure(
      AsrFailureKind.modelNotRegistered,
      '配的那枚语音识别模型还没注册 —— 换一个能用的（添加云供应商，或下载一个本地模型）',
      detail,
    );
  }
  return AsrFailure(
    AsrFailureKind.failed,
    '转写失败（HTTP $status）',
    detail,
  );
}

/// **语音输入** —— 录一段 → 大脑转写 → 文本。
///
/// ## 为什么是「一次性」而不是「实时流」
///
/// ⚠️ 客户端原来那条实时腿（AudioWsService ⇒ WS
/// `/api/sessions/{id}/audio`，发 `audio_start`/`audio_chunk`，收
/// `vad_state`/`transcription`）—— **大脑侧压根没有这条路由**（大脑的
/// 语音面只有**请求-应答**的 `voice/transcribe` 与 `voice/synthesize`）
/// ⇒ ⇒ 真机上 WS 必然连不上 ⇒ ⇒ 以前「点语音对话」直接报
/// `Failed to connect to audio service` ⇒ ⇒ **对话态根本进不去**。
///
/// ⇒ ⇒ 现在走**大脑既有**的那一面（`POST /api/encephalon/voice/transcribe`）
/// —— 与 TTS 那条腿**完全同形**。
///
/// ## 用哪个模型
///
/// ⚠️ **请求体不带 model** ⇒ ⇒ 大脑自己按「显式 → 叶区覆盖 → 全局默认」
/// 解析 ⇒ ⇒ **能力页那张「语音识别」档说了算** ⇒ ⇒ 客户端不猜模型。
class AsrEngine {
  /// **脑面**的端口（钩子现读）—— 大脑每次冷启端口都变。
  static int? Function()? runtimeAgentPort;

  /// **脑面**的 admin token（钩子现读）—— 这一面是**写门**。
  static String? Function()? runtimeAdminToken;

  static final StreamController<String> _failures =
      StreamController<String>.broadcast();

  /// 失败流（全局横幅听这个）⇒ ⇒ 失败在**任何页面**都看得见。
  static Stream<String> get failures => _failures.stream;

  /// **失效流** —— 「刚才那条失败不再是当前事实」时广播一次。
  ///
  /// ⚠️ **为什么单开一条流** —— 失败流是「又失败了」（往前推），失效流是
  /// 「刚才那条不算了」（往回收）⇒ ⇒ **方向相反** ⇒ ⇒ 不许混成一条
  /// ⇒ ⇒ 混了 ⇒ ⇒ 界面分不清该弹新的、还是该收旧的。
  static final StreamController<int> _invalidations =
      StreamController<int>.broadcast();

  /// 失效流（作废了几次）。
  static Stream<int> get invalidations => _invalidations.stream;

  static String? _lastFailure;
  static String? get lastFailure => _lastFailure;

  /// **最近那一次的归因**（横幅据此决定要不要给「去添加模型」的入口）。
  ///
  /// ⚠️ **null ＝ 没有归因**（例如「没录到声音」那一族）⇒ ⇒ 横幅**不给**入口
  /// ⇒ ⇒ 入口只出现在**配置缺口**那一族（去添加/下载模型才有用）。
  static AsrFailureKind? _lastFailureKind;
  static AsrFailureKind? get lastFailureKind => _lastFailureKind;

  /// **最近那一次的大脑原话**（证据 ⇒ ⇒ **不进界面**，进这里 ＋ 日志）。
  ///
  /// ⚠️ 为什么单开一格：界面那句话**干净**（用户逐字：「太丑了」）
  /// ⇒ ⇒ 原话不许糊在横幅上 ⇒ ⇒ 但**证据不许丢** ⇒ ⇒ 它住在这一格
  /// ⇒ ⇒ 日志里也逐字留着（真机读数靠那一行）。
  static String? _lastFailureDetail;
  static String? get lastFailureDetail => _lastFailureDetail;

  /// **清掉最近那一次失败**（连归因与大脑原话）。
  ///
  /// ⚠️ **清了就广播一次失效** —— 「引擎那边没了、界面还挂着」⇒ ⇒ 那块
  /// 面会一直停在屏幕上 ⇒ ⇒ 用户以为还坏着。
  static void clearFailure() {
    final had = _lastFailure != null || _lastFailureKind != null;
    _lastFailure = null;
    _lastFailureKind = null;
    _lastFailureDetail = null;
    if (had && !_invalidations.isClosed) _invalidations.add(0);
  }

  /// **这台大脑的 asr 档现在指到谁了**（宿主推过来的）—— 与
  /// `TtsEngine.hasConfiguredTtsModel` 同形。
  ///
  /// ⚠️ **为什么这一格能当判据** —— 大脑的 voice 面（`api/voice.rs` 的
  /// `select_asr`）：**asr 档没指** ⇒ ⇒ 才回落「按注册表挑」⇒ ⇒ 挑不
  /// 出来才是 `NoRegisteredModel`；**asr 档指了** ⇒ ⇒ 走那一枚 ⇒ ⇒ 挑
  /// 不出来是 `ModelNotRegistered` ⇒ ⇒ 客户端**不递语种** ⇒ ⇒ **「这台
  /// 大脑还没装语音识别引擎」那句话只在「档没指」的时候才成立** ⇒ ⇒ 档
  /// 一指上 ⇒ ⇒ 那句话当场不算数。
  static bool hasConfiguredAsrModel = false;

  /// **作废「配置缺口族」的旧失败** —— 配置已经变了 ⇒ ⇒ 那句话不再是当
  /// 前事实。
  ///
  /// ⚠️ **只作废配置缺口族**（`noEngineRegistered` / `modelNotRegistered`）
  /// ⇒ ⇒ **真失败族（`failed`）与「没录到声音」那一族原样留着**
  /// ⇒ ⇒ **不许为了让错误消失把真错误一起吞掉**。
  ///
  /// ⚠️ **作废的是「那一次失败」，不是「这一族能力」** ⇒ ⇒ 下一次真失
  /// 败照样会重新报出来。
  static bool invalidateConfigGapFailures() => _invalidate(<AsrFailureKind>{
        AsrFailureKind.noEngineRegistered,
        AsrFailureKind.modelNotRegistered,
      });

  /// **只作废「这台大脑还没装语音识别引擎」那一条**。
  ///
  /// ⚠️ **什么时候用这一格** —— 「有一枚 ASR 引擎注册了」／「asr 档指上
  /// 了」⇒ ⇒ 这句话**不可能再成立**（见 [hasConfiguredAsrModel] 的判据）
  /// ⇒ ⇒ 只作废它 ⇒ ⇒ 「配的那枚还没注册」那一句**留着**（它可能仍然
  /// 成立 —— 注册的那枚未必是档指的那一枚）。
  static bool invalidateNoEngineFailure() =>
      _invalidate(<AsrFailureKind>{AsrFailureKind.noEngineRegistered});

  /// **作废的共同动作** —— 清三格 ＋ 广播一次（屏上那一块据此收掉）。
  ///
  /// ⚠️ **返回「真的作废了没有」** —— 那一条不是配置缺口族 ⇒ ⇒ 什么
  /// 都不做 ⇒ ⇒ 返回 false ⇒ ⇒ 调用方能知道「这一刀没动它」。
  static bool _invalidate(Set<AsrFailureKind> kinds) {
    final kind = _lastFailureKind;
    if (kind == null || !kinds.contains(kind)) return false;
    final reason = _lastFailure;
    _lastFailure = null;
    _lastFailureKind = null;
    _lastFailureDetail = null;
    // ⚠️ **日志也留一句** —— 真机读数要能看见「这一条被作废了」。
    debugPrint(
        'AsrEngine.invalidate: 那条失败不再是当前事实 ($kind) · $reason');
    if (!_invalidations.isClosed) _invalidations.add(1);
    return true;
  }

  /// **报一个语音输入的失败**（公开出口）⇒ ⇒ 界面听得见。
  ///
  /// ⚠️ 录音那一段（原生录音器没交出音频）也走这条 ⇒ ⇒ 不许静默返回。
  ///
  /// ⚠️ [kind] ＝ 归因 ⇒ ⇒ 横幅据此决定**要不要给快捷入口**
  /// （「没装引擎」该给「去添加模型」，「没录到声音」不该给）。
  /// ⚠️ [detail] ＝ **大脑原话** ⇒ ⇒ **只进日志，不进界面**
  /// ⇒ ⇒ 界面那句话不许糊一坨 JSON（那是给人看的，不是给人读原话的）。
  static void reportFailure(
    String reason, {
    AsrFailureKind? kind,
    String? detail,
  }) =>
      _reportFailure(reason, kind: kind, detail: detail);

  static void _reportFailure(
    String reason, {
    AsrFailureKind? kind,
    String? detail,
  }) {
    // ⚠️ **日志也要留一句** ⇒ ⇒ 真机读数能逐字搜到「为什么没听见」。
    //
    // ⚠️ **原话也进日志**（界面不许糊 JSON ⇒ ⇒ 证据留在 logcat 里
    // ⇒ ⇒ 「界面干净」与「证据不丢」两件事各归各）。
    //
    // ⚠️ 标记串 `AsrEngine.` 是**独有**的 ⇒ ⇒ 将来在 kernel_blob 里也能搜到
    // （证明「装上去的 ＝ 这棵树的构建」）。
    debugPrint('AsrEngine.fail: $reason'
        '${detail == null || detail.isEmpty ? '' : ' · $detail'}');
    // ⚠️ **失败也要进日志面** ⇒ ⇒ 用户能复制、发给 agent 修
    //（不只活在控制台 ⇒ ⇒ 面板上什么都看不到）。
    ErrorReporter.report(
      tag: 'asr_engine',
      error: (detail == null || detail.isEmpty) ? reason : '$reason · $detail',
    );
    _lastFailure = reason;
    _lastFailureKind = kind;
    _lastFailureDetail = (detail == null || detail.isEmpty) ? null : detail;
    if (!_failures.isClosed) _failures.add(reason);
  }

  final http.Client _http;
  AsrEngine({http.Client? httpClient}) : _http = httpClient ?? http.Client();

  /// **脑面**的基址（端口现读 ⇒ 大脑重启自动跟）。
  String get _brainBaseUrl =>
      'http://127.0.0.1:${runtimeAgentPort?.call() ?? 0}';

  /// 这一张面要带的**全部**钥匙。
  ///
  /// ⚠️ **优先用嵌入式大脑自己那把 admin token**（钩子现读）⇒ ⇒ 没挂钩子
  /// 才回落配置里那把（外部大脑的）。两把都不是就**不带这个头** —— 绝不塞
  /// 空串（空串会把门骗开）。
  ///
  /// **公有**（2026-12-04）：声纹卡（`voiceprint_client.dart`）与转写走
  /// **同一张门、同一把钥匙** —— 「同一规则两份实现」会漂。
  static Map<String, String> doorHeaders() {
    final cfg = AppConfigService();
    final h = <String, String>{};
    final shadow = cfg.encephalonShadowKey?.trim();
    if (shadow != null && shadow.isNotEmpty) h['X-Shadow-Key'] = shadow;
    final admin =
        (runtimeAdminToken?.call() ?? cfg.encephalonAdminToken)?.trim();
    if (admin != null && admin.isNotEmpty) h['X-Admin-Token'] = admin;
    return h;
  }

  /// **PCM（16k / 单声道 / 16bit）→ WAV**（补 44 字节 RIFF 头）。
  ///
  /// ⚠️ **为什么要补**：大脑的 ASR 腿把音频当**文件**转上去（MiMo 那条云腿
  /// 要的是 `data:audio/wav;base64,` ⇒ ⇒ 裸 PCM 上游不认 ⇒ ⇒ 必须自己
  /// 装上 WAV 头。
  static Uint8List pcmToWav(
    Uint8List pcm, {
    int sampleRate = 16000,
    int channels = 1,
    int bitsPerSample = 16,
  }) {
    final byteRate = sampleRate * channels * bitsPerSample ~/ 8;
    final blockAlign = channels * bitsPerSample ~/ 8;
    final dataLen = pcm.length;
    final out = BytesBuilder();
    void u32(int v) {
      final bd = ByteData(4)..setUint32(0, v, Endian.little);
      out.add(bd.buffer.asUint8List());
    }

    void u16(int v) {
      final bd = ByteData(2)..setUint16(0, v, Endian.little);
      out.add(bd.buffer.asUint8List());
    }

    out.add('RIFF'.codeUnits);
    u32(36 + dataLen);
    out.add('WAVE'.codeUnits);
    out.add('fmt '.codeUnits);
    u32(16); // fmt chunk size
    u16(1); // PCM
    u16(channels);
    u32(sampleRate);
    u32(byteRate);
    u16(blockAlign);
    u16(bitsPerSample);
    out.add('data'.codeUnits);
    u32(dataLen);
    out.add(pcm);
    return out.toBytes();
  }

  /// **转写** —— 一段 PCM ⇒ 一段文字。
  ///
  /// [lobe] 带了 ⇒ 大脑先查**那个叶区**的分档覆盖，再回落全局默认。
  Future<AsrResult> transcribe(Uint8List pcm, {String? lobe}) async {
    if (pcm.isEmpty) {
      const reason = '没录到声音';
      _reportFailure(reason);
      return const AsrResult.failed(reason);
    }

    final port = runtimeAgentPort?.call() ?? 0;
    if (port <= 0) {
      const reason = '大脑没起来（端口未知）';
      _reportFailure(reason);
      return const AsrResult.failed(reason);
    }

    final wav = pcmToWav(pcm);
    final body = <String, dynamic>{
      // ⚠️ **不带 model** ⇒ ⇒ 大脑按能力页那张「语音识别」档解析。
      'audio': base64Encode(wav),
    };
    if (lobe != null && lobe.isNotEmpty) body['lobe'] = lobe;

    // ⚠️ **请求已发的证据**（真机读数用这一行）。
    debugPrint('AsrEngine.transcribe: 请求已发 port=$port '
        'lobe=${lobe ?? '-'} bytes=${pcm.length}');

    final http.Response response;
    try {
      response = await _postBytes('/api/encephalon/voice/transcribe', body);
    } catch (e) {
      final reason = '大脑不可达：$e';
      _reportFailure(reason);
      return AsrResult.failed(reason);
    }

    if (response.statusCode != 200) {
      // ⚠️ **分因**（不是一律「大脑转写失败」）—— 「这台大脑没装语音识别
      // 引擎」是**配置缺口**，不是大脑坏了 ⇒ ⇒ 两句话说不同的事。
      final failure =
          classifyAsrFailure(status: response.statusCode, body: response.body);
      _reportFailure(failure.reason, kind: failure.kind, detail: failure.detail);
      return AsrResult.failed(failure.reason);
    }

    try {
      final data = json.decode(response.body) as Map<String, dynamic>;
      final text = (data['text'] as String?)?.trim();
      if (text == null || text.isEmpty) {
        const reason = '大脑回了空转写（没听出内容）';
        _reportFailure(reason);
        return const AsrResult.failed(reason);
      }
      debugPrint('AsrEngine.transcribe: 成功 text=$text');
      return AsrResult.ok(text);
    } catch (e) {
      final reason = '大脑的转写回应解不开：$e';
      _reportFailure(reason);
      return AsrResult.failed(reason);
    }
  }

  /// **POST 一个路径，返回原始响应**。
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
        ...doorHeaders(),
      },
      body: json.encode(body),
    );
  }

  /// 日志用的响应体摘录（真因要看得见，但不许把整段音频糊进日志）。
  static String _excerpt(String s) =>
      s.length <= 160 ? s : '${s.substring(0, 160)}…';

  /// 关掉 HTTP 客户端（provider dispose 时用）。
  void dispose() => _http.close();
}

/// **语音输入引擎**（provider）—— 页面用它。
final asrEngineProvider = Provider<AsrEngine>((ref) {
  final engine = AsrEngine();
  ref.onDispose(engine.dispose);
  return engine;
});
