import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

import 'agui_events.dart';

/// **这一轮的中止器** —— 取消它 ⇒ ⇒ 这一发**真的断了**。
///
/// ## 为什么需要它（**这一格是踩出来的**）
///
/// Dart 的 `async*` 取消**只在下一个 `yield` 处生效** ⇒ ⇒ 而那一层正
/// 卡在 `await for`（等上游）⇒ ⇒ **取消根本传不下去** ⇒ ⇒
/// `subscription.cancel()` **永远不返回** ⇒ ⇒ 那一发永远断不了
/// ⇒ ⇒ 「停止」按下去**什么都不会发生**。
///
/// ⇒ ⇒ 所以中止器**不靠外层的取消** ⇒ ⇒ 它直接挂住**最里层**那个
/// HTTP 响应体的订阅 ⇒ ⇒ 取消 ⇒ ⇒ **订阅被取消**（连接关闭 ⇒ ⇒
/// 大脑那一侧看见断连）＋ **门被关上**（`await for` 那一格立刻结束）。
class AguiCancelToken {
  final List<void Function()> _onCancel = <void Function()>[];
  bool _cancelled = false;

  /// 已经被取消了没有。
  bool get isCancelled => _cancelled;

  /// 挂一个「取消时要做的动作」。
  ///
  /// ⚠️ **已经取消过了 ⇒ ⇒ 立刻做**（那一格不能等 —— 挂上来的时候
  /// 事情早发生完了 ⇒ ⇒ 不做 ⇒ ⇒ 那一发永远断不了）。
  void onCancel(void Function() action) {
    if (_cancelled) {
      action();
      return;
    }
    _onCancel.add(action);
  }

  /// **取消这一轮** ⇒ ⇒ 上游断 ＋ 门关。
  void cancel() {
    if (_cancelled) return;
    _cancelled = true;
    for (final void Function() action in List<void Function()>.of(_onCancel)) {
      action();
    }
    _onCancel.clear();
  }
}

/// AG-UI 的适配端点（大脑 `ag-ui:stream`）。
String aguiStreamPath(String conversationId) {
  return '/shadow/v1/conversations/${Uri.encodeComponent(conversationId)}/ag-ui:stream';
}

/// 一份要内联进请求的附件（**base64**，不是路径、不是远程 URL）。
class AguiInlineFile {
  /// MIME（`image/png` ／ `application/pdf` …）。
  final String mediaType;

  /// base64 字节。
  final String base64;

  /// 文件名（可选 —— AG-UI 的 part 里没有这一位 ⇒ ⇒ 我们放进 metadata）。
  final String? filename;

  /// 资料库引用（可选 —— 大脑只把它落进会话轮，重开时客户端按引用重画）。
  final String? artifactId;

  const AguiInlineFile({
    required this.mediaType,
    required this.base64,
    this.filename,
    this.artifactId,
  });
}

/// 用户这一轮的内容（文本 ＋ 内联附件）—— **AG-UI 规范形状**。
///
/// ⚠️ **为什么只给内联、不给远程 URL**：大脑**不去拉远程 URL**（不开 SSRF 那个面）
/// ⇒ ⇒ 远程 URL 会被**响亮地拒**（400）⇒ ⇒ 客户端**必须内联字节** ⇒ ⇒ 这一层
/// 只提供「内联」这一种入口 ⇒ ⇒ 调用方**没有**偷偷发远程 URL 的机会。
List<Map<String, dynamic>> buildAguiUserContent(
  String text, [
  List<AguiInlineFile> files = const <AguiInlineFile>[],
]) {
  final List<Map<String, dynamic>> parts = <Map<String, dynamic>>[];
  if (text.isNotEmpty) {
    parts.add(<String, dynamic>{'type': 'text', 'text': text});
  }
  for (final AguiInlineFile f in files) {
    final String kind;
    if (f.mediaType.startsWith('image/')) {
      kind = 'image';
    } else if (f.mediaType.startsWith('audio/')) {
      kind = 'audio';
    } else {
      kind = 'document';
    }
    parts.add(<String, dynamic>{
      'type': kind,
      'source': <String, dynamic>{
        'type': 'data',
        'value': f.base64,
        'mimeType': f.mediaType,
      },
      // ⚠️ 资料库引用随 part 走（大脑只把它落进会话轮，不用它读字节）。
      if (f.artifactId != null || f.filename != null)
        'metadata': <String, dynamic>{
          if (f.artifactId != null) 'artifactId': f.artifactId,
          if (f.filename != null) 'filename': f.filename,
        },
    });
  }
  return parts;
}

/// 读门那一面要带的**全部**钥匙（**一条规则、一处实现**）。
///
/// ⚠️ **拿不到就不带那个头** —— 绝不塞空串：空串与空串相等 ⇒ ⇒ 等于把门骗开
/// （大脑 `security/api_key.rs::verify_read_credential`）。
Map<String, String> shadowReadHeaders({
  String? apiKey,
  String? adminToken,
  bool jsonBody = false,
}) {
  final Map<String, String> h = <String, String>{};
  if (jsonBody) h['Content-Type'] = 'application/json';
  if (apiKey != null && apiKey.isNotEmpty) h['X-Shadow-Key'] = apiKey;
  if (adminToken != null && adminToken.isNotEmpty) {
    h['X-Admin-Token'] = adminToken;
  }
  return h;
}

/// SSE 的解析结果（完整的 data 载荷 ＋ 留在 buffer 里的半行）。
class SseParseResult {
  final List<String> payloads;
  final String rest;

  const SseParseResult({required this.payloads, required this.rest});
}

/// SSE 的 `data:` 载荷 —— 大脑只发 `data:`（**不带 event 名**）⇒ ⇒ 读 data
/// JSON 里的 `type` 判事件。
///
/// ⚠️ **为什么按行取而不是按空行取**：大脑发的**每一帧就是一行 data**
/// ⇒ ⇒ 按行取既够用又与桌面端那份**同一口径** ⇒ ⇒ 两端的 SSE 解析不会各写各的。
///
/// @param buffer 已经收到的文本（可能以半行结尾）
SseParseResult parseSseDataLines(String buffer) {
  final List<String> lines = buffer.split('\n');
  // 最后一段可能还没收全 ⇒ ⇒ 留到下一块（**不是**丢掉）。
  final String rest = lines.isEmpty ? '' : lines.removeLast();
  final List<String> payloads = <String>[];
  for (final String raw in lines) {
    final String line =
        raw.endsWith('\r') ? raw.substring(0, raw.length - 1) : raw;
    final String trimmed = line.trim();
    if (trimmed.isEmpty || trimmed.startsWith(':')) continue;
    if (!trimmed.startsWith('data:')) continue;
    final String payload = trimmed.substring(5).trim();
    if (payload.isNotEmpty) payloads.add(payload);
  }
  return SseParseResult(payloads: payloads, rest: rest);
}

/// AG-UI 那一路的客户端 —— **薄绑定**（协议形状用官方的，依赖不引入官方的）。
///
/// ⚠️ **失败不许长得像成功**：
/// · 非 2xx ⇒ ⇒ 抛，且**带上大脑的原话**（例如「请把字节内联成 data source」）
///   ⇒ ⇒ 用户能看懂自己错在哪，而不是「ag-ui 400」；
/// · 流里的坏 JSON ⇒ ⇒ 抛（不静默跳过事件）⇒ ⇒ 「回复少了一段」不会无迹可寻。
class AguiClient {
  /// 大脑的基址（与既有 transport 同一个）。
  final String baseUrl;

  /// 读门头（影子锁 ∪ admin token）—— 与既有 transport 同一条纪律。
  final Future<Map<String, String>> Function() readHeaders;

  /// 「用户现在用什么语言」—— 发请求的那一刻才调用。
  ///
  /// ⚠️ **界面文案随用户的语言走**：大脑在 `Accept-Language` 里挑语言
  /// （`encephalon/src/a2a/a2ui_i18n.rs`）⇒ ⇒ **少了这个头 ⇒ ⇒ 脑仓
  /// 画出的是英文界面**（`Tasks (0)` / `No tasks yet.`）⇒ ⇒ 中文 App
  /// 里中英混排。
  ///
  /// ⚠️ **形状要说清**：脑仓按**连字符**切主语言（`zh-CN` ⇒ `zh`）⇒ ⇒
  /// 这里给的是 App 的语言码（`zh` / `en`，见 `AppLocalizations.localeName`）。
  final String? Function()? localeProvider;

  final http.Client _http;

  AguiClient({
    required String baseUrl,
    required this.readHeaders,
    this.localeProvider,
    http.Client? httpClient,
  })  : baseUrl =
            baseUrl.endsWith('/') ? baseUrl.substring(0, baseUrl.length - 1) : baseUrl,
        _http = httpClient ?? http.Client();

  /// 跑一轮（POST ＋ SSE）⇒ ⇒ 逐个事件吐出来。
  ///
  /// ⚠️ **`cancel`＝中止器** ⇒ ⇒ 取消它 ⇒ ⇒ **这一发真的断了**
  /// （订阅被取消 ⇒ ⇒ 连接关闭 ⇒ ⇒ 大脑那一侧看见断连）⇒ ⇒ 见
  /// [`AguiCancelToken`] 那段「为什么需要它」。
  Stream<AguiEvent> streamTurn(
    String conversationId,
    Map<String, dynamic> request, {
    AguiCancelToken? cancel,
  }) async* {
    final Map<String, String> headers = <String, String>{
      'Content-Type': 'application/json',
      ...await readHeaders(),
    };
    // ⚠️ **界面文案随用户的语言走** —— 少了这个头 ⇒ ⇒ 脑仓画出来的是英文面。
    // ⚠️ **拿不到就不带那个头**（绝不塞空串 ⇒ ⇒ 那是「说了一个没说的话」）。
    final String? locale = localeProvider?.call();
    if (locale != null && locale.isNotEmpty) {
      headers['Accept-Language'] = locale;
    }
    final http.Request req = http.Request(
      'POST',
      Uri.parse('$baseUrl${aguiStreamPath(conversationId)}'),
    );
    req.headers.addAll(headers);
    req.body = jsonEncode(request);

    final http.StreamedResponse response = await _http.send(req);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      final String body = await response.stream.bytesToString();
      throw AguiProtocolException(
        'ag-ui ${response.statusCode}: ${body.isEmpty ? (response.reasonPhrase ?? '') : body}',
      );
    }

    // ⚠️ **自己拿订阅**（不是 `await for` 拿的）⇒ ⇒ 中止器**够得着**它
    // ⇒ ⇒ 取消 ⇒ ⇒ **订阅被取消**（连接关闭）＋ **门关上**
    // ⇒ ⇒ `await for` 那一格**立刻**结束 ⇒ ⇒ 整条链**解开**。
    final StreamController<List<int>> gate = StreamController<List<int>>();
    final StreamSubscription<List<int>> sub = response.stream.listen(
      (List<int> chunk) {
        if (!gate.isClosed) gate.add(chunk);
      },
      onError: (Object error, StackTrace stack) {
        if (!gate.isClosed) gate.addError(error, stack);
      },
      onDone: () {
        if (!gate.isClosed) gate.close();
      },
    );
    cancel?.onCancel(() {
      sub.cancel();
      if (!gate.isClosed) gate.close();
    });

    String buffer = '';
    await for (final String piece in const Utf8Decoder(
      allowMalformed: true,
    ).bind(gate.stream)) {
      buffer += piece;
      final SseParseResult parsed = parseSseDataLines(buffer);
      buffer = parsed.rest;
      for (final String payload in parsed.payloads) {
        yield AguiEvent.parse(payload);
      }
    }
    // 流结束时的尾巴（没有换行符收尾的那一行）也要读出来 ⇒ ⇒ 不丢最后一帧。
    final SseParseResult tail = parseSseDataLines('$buffer\n');
    for (final String payload in tail.payloads) {
      yield AguiEvent.parse(payload);
    }
  }
}
