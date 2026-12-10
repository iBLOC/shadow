import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show rootBundle;
import 'package:webview_flutter/webview_flutter.dart';

import 'openui_report.dart';

/// **官方 OpenUI Lang 的面** —— WebView 里跑官方 `@openuidev/react-lang`。
///
/// ## 这一层是「呈现」那一半
///
/// ⚠️ **协议承载**在别处（AG-UI 那条流）⇒ ⇒ 这一层**只管把一段程序画出来**。
/// ⚠️ **解析**也在别处（**官方解析器在 WebView 里**）⇒ ⇒ 这一层**不自己解析**
/// ⇒ ⇒ 「这是不是一段合法程序」由**官方**判 ⇒ ⇒ Dart 侧只负责搬运与呈现。
///
/// ## 为什么用 WebView 而不是 Flutter 自绘
///
/// ⚠️ 用户定的口径：「**有官方实现就优先用官方**」⇒ ⇒ OpenUI Lang 的**官方**
/// 实现是 TS（`@openuidev/react-lang` ＋ `@openuidev/lang-core`）⇒ ⇒ 官方
/// **没有** Flutter 绑定 ⇒ ⇒ 要用官方 ⇒ ⇒ 就得有一个 JS 运行环境 ⇒ ⇒
/// WebView（本仓**已经有** `webview_flutter` ⇒ ⇒ 依赖不新增）。
///
/// ## ⚠️ 桥的两条方向
///
/// · **Dart → JS**：`runJavaScript` 调 `window.shadowOpenUi.setProgram`。
/// · **JS → Dart**：`addJavaScriptChannel('flutterBridge')` 收官方渲染结果。
///
/// ⚠️ **通道名必须与 WebView 侧逐字一致**（`host.tsx` 的 `BRIDGE_CHANNEL`）
/// ⇒ ⇒ 错了就**静默收不到** ⇒ ⇒ 所以下面这个常量与那一侧**同一个字面量**。
class OpenUiSurface extends StatefulWidget {
  /// 这一段 OpenUI Lang 程序（**原文**，不改写）。
  final String program;

  /// 这一轮**还在流**（官方渲染器据此关掉交互）。
  final bool isStreaming;

  /// 官方渲染结果回调（判据与读数用）。
  final void Function(OpenUiRenderReport report)? onReport;

  /// **第一帧**回调 —— 从「把程序喂进去」到「官方渲染器真的画上屏」那几毫秒。
  ///
  /// ⚠️ **这一格是「WebView 渲染段」的真实读数**（真机上的 Android WebView
  /// ⇒ ⇒ 不是 jsdom 那一档）⇒ ⇒ 与「端到端段（含模型 TTFT）」**分两段**
  /// ⇒ ⇒ 两段**不许混用**。
  final void Function(Duration sinceFeed)? onFirstPaint;

  /// WebView 加载完成回调（**首帧延迟的计时起点之一**）。
  final VoidCallback? onReady;

  const OpenUiSurface({
    super.key,
    required this.program,
    this.isStreaming = false,
    this.onReport,
    this.onFirstPaint,
    this.onReady,
  });

  /// 内联插槽的标记 —— 测试按它找（与 A2UI 那一族同一种做法）。
  static const Key surfaceKey = ValueKey('openui-surface');

  @override
  State<OpenUiSurface> createState() => _OpenUiSurfaceState();
}

class _OpenUiSurfaceState extends State<OpenUiSurface> {
  /// **桥的通道名** —— 必须与 `web/openui_lang/host.tsx` 的
  /// `BRIDGE_CHANNEL` **逐字一致**。
  static const String bridgeChannel = 'flutterBridge';

  WebViewController? _controller;
  String? _error;
  bool _loaded = false;

  /// **上一次喂进去的程序**（避免重复喂同一段 ⇒ ⇒ 少一次 WebView 往返）。
  String? _lastProgram;
  bool _lastStreaming = false;

  /// **最后一次喂进去的时刻**（宿主时钟，ms）⇒ ⇒ 「渲染段」的计时起点。
  int? _lastFeedAt;

  /// **第一帧**已经回报过了没有（只报一次 ⇒ ⇒ 那一格是「第一帧」）。
  bool _firstPaintReported = false;

  @override
  void initState() {
    super.initState();
    _open();
  }

  @override
  void didUpdateWidget(OpenUiSurface oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.program != widget.program ||
        oldWidget.isStreaming != widget.isStreaming) {
      _feed();
    }
  }

  Future<void> _open() async {
    try {
      // ⚠️ **三份资源一起取** —— HTML ＋ 脚本 ＋ 样式 ⇒ ⇒ 全部来自
      // **Flutter assets** ⇒ ⇒ **不引任何 CDN** ⇒ ⇒ 离线可用。
      final String html = await rootBundle.loadString(
        'assets/openui/index.html',
      );
      final String script = await rootBundle.loadString(
        'assets/openui/openui.bundle.js',
      );
      final String css = await rootBundle.loadString(
        'assets/openui/openui.css',
      );
      final controller = WebViewController()
        ..setJavaScriptMode(JavaScriptMode.unrestricted)
        ..setBackgroundColor(const Color(0x00000000))
        ..addJavaScriptChannel(
          bridgeChannel,
          onMessageReceived: (JavaScriptMessage message) {
            _onBridgeMessage(message.message);
          },
        )
        ..setNavigationDelegate(
          NavigationDelegate(
            onPageFinished: (String _) {
              if (!mounted) return;
              setState(() => _loaded = true);
              widget.onReady?.call();
              _feed();
            },
          ),
        );
      if (!mounted) {
        // ⚠️ **WebViewController 没有 dispose**（webview_flutter 4.13）⇒ ⇒
        // 这一格**只**放弃它 ⇒ ⇒ 页面已经走了，控制器随 WebView 一起走。
        return;
      }
      setState(() => _controller = controller);
      // ⚠️ **内联注入** —— 脚本与样式直接进 HTML ⇒ ⇒ 不依赖任何外部 URL
      // ⇒ ⇒ WebView 里零网络请求（除页面自身没有别的）。
      await controller.loadHtmlString(
        _inlineAssets(html: html, script: script, css: css),
      );
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = '$e');
    }
  }

  /// 把脚本与样式**内联**进 HTML（**逐字替换**那两个占位）。
  String _inlineAssets({
    required String html,
    required String script,
    required String css,
  }) {
    // ⚠️ **`replaceAll` 不是 `replace`** —— 这个 SDK（3.13）**删了**
    // `String.replace` ⇒ ⇒ 老名字**编不过** ⇒ ⇒ 而且老 `replace` 本来就是
    // **全部替换** ⇒ ⇒ 语义上 `replaceAll` 才是**逐字等价**的那一个。
    return html
        .replaceAll(
          '<link rel="stylesheet" href="openui.css" />',
          '<style>\n$css\n</style>',
        )
        .replaceAll(
          '<script src="openui.bundle.js"></script>',
          '<script>\n$script\n</script>',
        );
  }

  /// WebView 那一侧回报过来的一份官方渲染结果。
  void _onBridgeMessage(String raw) {
    Object? decoded;
    try {
      decoded = jsonDecode(raw);
    } catch (_) {
      // ⚠️ **坏 JSON ⇒ 不许当成成功** ⇒ ⇒ 界面照旧，但这一份读数丢了。
      return;
    }
    if (decoded is! Map<String, dynamic>) return;
    OpenUiRenderReport? report;
    try {
      report = OpenUiRenderReport.fromJson(decoded);
    } catch (_) {
      // ⚠️ **形状漂了 ⇒ 响亮地失败**（错误信息进日志面，不静默）。
      debugPrint('openui bridge: 收到形状不对的报告：$raw');
      return;
    }
    // ⚠️ **第一帧** —— 「画上屏」那一格只报一次 ⇒ ⇒ 那一格是**第一帧**
    // ⇒ ⇒ 计时用**宿主时钟**（JS 那边的 `Date.now()` 与 Dart 的时钟不必同源
    // ⇒ ⇒ 两边混算会得出一个说不清的数字）。
    if (report.painted && !_firstPaintReported) {
      _firstPaintReported = true;
      final int? fedAt = _lastFeedAt;
      if (fedAt != null) {
        final Duration latency = Duration(
          milliseconds: DateTime.now().millisecondsSinceEpoch - fedAt,
        );
        debugPrint('openui first frame: ${latency.inMilliseconds} ms');
        widget.onFirstPaint?.call(latency);
      }
    }
    // ⚠️ **每一份官方报告都要出声** —— 官方判据（root／错误数／画没画上）
    // ⇒ ⇒ 是**这一族**唯一的真相 ⇒ ⇒ 静默 = 读数失真。
    debugPrint(
      'openui frame: kind=${report.kind} root=${report.rootType} '
      'errors=${report.errorCount} painted=${report.painted} '
      'streaming=${report.streaming}',
    );
    // ⚠️ **「页面挂好了」⇒ ⇒ 补喂一次** —— 宿主「页面加载完了」那一刻，
    // WebView 里的 React **可能还没提交** ⇒ ⇒ 那时喂进去的程序**会被静默
    // 丢掉** ⇒ ⇒ 「面没画出来」长得像「模型没产出程序」⇒ ⇒ ⇒ 这一格是
    // **不许它静默**的那一格。
    if (report.kind == 'ready') {
      _feed(force: true);
    }
    widget.onReport?.call(report);
  }

  /// 把这一段程序**喂进** WebView（官方解析器 + 官方渲染器在那一边）。
  Future<void> _feed({bool force = false}) async {
    final WebViewController? controller = _controller;
    if (controller == null || !_loaded) return;
    if (!force &&
        _lastProgram == widget.program &&
        _lastStreaming == widget.isStreaming) {
      return;
    }
    _lastProgram = widget.program;
    _lastStreaming = widget.isStreaming;
    // ⚠️ **计时起点** —— 从这一刻算到「官方渲染器真的画上屏」⇒ ⇒ 那就是
    // **WebView 渲染段**（不含模型等待 ⇒ ⇒ 与端到端段**分两段**）。
    _lastFeedAt = DateTime.now().millisecondsSinceEpoch;
    final String program = widget.program;
    final bool streaming = widget.isStreaming;
    // ⚠️ **喂进去这一格要出声** —— 「喂了没有」这一格**看不见** ⇒ ⇒ 万一
    // 那一侧没接上 ⇒ ⇒ 「面没画出来」会长得像「模型没产出程序」⇒ ⇒ 喂的
    // 那一格**必须**在日志面看得见。
    debugPrint(
      'openui feed: ${program.length} chars streaming=$streaming',
    );
    try {
      await controller.runJavaScript(
        'window.shadowOpenUi && window.shadowOpenUi.setProgram('
        '${jsonEncode(program)}, $streaming);',
      );
    } catch (e) {
      debugPrint('openui feed failed: $e');
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_error != null) {
      return SizedBox(
        key: OpenUiSurface.surfaceKey,
        child: Text(
          'OpenUI 面板加载失败：$_error',
          style: TextStyle(
            fontSize: 12,
            color: Theme.of(context).colorScheme.error,
          ),
        ),
      );
    }
    final WebViewController? controller = _controller;
    if (controller == null) {
      return const SizedBox(
        key: OpenUiSurface.surfaceKey,
        child: SizedBox(height: 8),
      );
    }
    return SizedBox(
      key: OpenUiSurface.surfaceKey,
      // ⚠️ **高度是必须的** —— WebView 在竖直滚动列表里**没有**确定高度
      // ⇒ ⇒ 不给高度 ⇒ ⇒ 它会拿到无界的尺寸 ⇒ ⇒ 列表布局崩。
      // ⇒ ⇒ 这是一个**保守的固定高度**（一张 TaskCard 放得下）。
      height: 148,
      child: WebViewWidget(controller: controller),
    );
  }
}
