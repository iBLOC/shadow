import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:webview_flutter/webview_flutter.dart';

import '../generated/l10n/app_localizations.dart';
import '../services/map/amap_uri.dart';

/// **内置地图页** —— 不依赖这台手机上装没装地图 App。
///
/// ## 它是什么 / 不是什么
///
/// - 是：App 自己的一个页面（WebView），把**高德 API 的搜索链接**画出来；
/// - 不是：地图 SDK，也不是离线地图 —— 底图与 POI 仍由高德提供。
///
/// ⚠️ **失败必须看得见**（2026-12-09）：加载不出来时**不白屏**
/// ⇒ ⇒ 写明「地图没能加载」＋ 真因 ＋ 两条出路（重试 / 在浏览器中打开）。
/// ⇒ ⇒ 白屏会让用户以为「地图就是长这样」＝失败长得像成功。
class MapScreen extends StatefulWidget {
  const MapScreen({
    super.key,
    required this.keyword,
    this.city,
    this.latitude,
    this.longitude,
  });

  /// 要在地图上找的东西（地名 / 商户名 / 地址）。
  final String keyword;

  /// 限定城市或区县（**可空**）。
  final String? city;

  /// 搜索中心纬度（**可空**，与 [longitude] 同进同出）。
  final double? latitude;

  /// 搜索中心经度（**可空**，与 [latitude] 同进同出）。
  final double? longitude;

  @override
  State<MapScreen> createState() => _MapScreenState();
}

class _MapScreenState extends State<MapScreen> {
  MapRequest? _request;
  Uri? _uri;
  WebViewController? _controller;
  bool _loading = true;
  String? _loadError;
  String? _setupError;
  String? _browserError;

  @override
  void initState() {
    super.initState();
    _prepare();
  }

  /// 校验参数、拼链接、建 WebView。
  ///
  /// ⚠️ 参数坏掉**当场**落成 [_setupError]（不抛给框架）—— 页面必须能
  /// 「说明为什么不画」，而不是在构建期崩掉。
  void _prepare() {
    try {
      final request = MapRequest(
        keyword: widget.keyword,
        city: widget.city,
        latitude: widget.latitude,
        longitude: widget.longitude,
      );
      final uri = request.toSearchUri();
      final controller = WebViewController()
        ..setJavaScriptMode(JavaScriptMode.unrestricted)
        ..setBackgroundColor(const Color(0xFFFFFFFF))
        ..setNavigationDelegate(
          NavigationDelegate(
            onPageStarted: (_) {
              if (!mounted) return;
              setState(() {
                _loading = true;
                _loadError = null;
              });
            },
            onPageFinished: (_) {
              if (!mounted) return;
              setState(() => _loading = false);
            },
            onWebResourceError: (error) {
              // ⚠️ 子资源挂了不算「这一页打不开」—— 只认主文档。
              if (error.isForMainFrame == false) return;
              if (!mounted) return;
              setState(() {
                _loading = false;
                _loadError = error.description;
              });
            },
            onHttpError: (error) {
              final code = error.response?.statusCode;
              if (code == null || code < 400) return;
              if (!mounted) return;
              setState(() {
                _loading = false;
                _loadError = 'HTTP $code';
              });
            },
          ),
        )
        ..loadRequest(uri);
      _request = request;
      _uri = uri;
      _controller = controller;
    } catch (e) {
      _setupError = '$e';
      _loading = false;
    }
  }

  void _retry() {
    final controller = _controller;
    if (controller == null) return;
    setState(() {
      _loading = true;
      _loadError = null;
      _browserError = null;
    });
    controller.reload();
  }

  Future<void> _openInBrowser() async {
    final uri = _uri;
    if (uri == null) return;
    final l10n = AppLocalizations.of(context)!;
    try {
      final opened = await launchUrl(uri, mode: LaunchMode.externalApplication);
      if (!mounted) return;
      if (!opened) {
        setState(
          () => _browserError = l10n.mapPageBrowserFailed(
            'launchUrl returned false',
          ),
        );
      }
    } catch (e) {
      if (!mounted) return;
      setState(() => _browserError = l10n.mapPageBrowserFailed('$e'));
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Scaffold(
      appBar: AppBar(
        title: Text(l10n.mapPageTitle),
        actions: <Widget>[
          IconButton(
            tooltip: l10n.mapPageOpenInBrowser,
            icon: const Icon(Icons.open_in_browser),
            onPressed: _uri == null ? null : _openInBrowser,
          ),
        ],
      ),
      body: _body(l10n),
    );
  }

  Widget _body(AppLocalizations l10n) {
    if (_setupError != null) {
      return _messagePanel(
        l10n,
        title: l10n.mapPageMissingKeyword,
        detail: _setupError,
        showRetry: false,
      );
    }
    final controller = _controller;
    if (controller == null) {
      return const Center(child: CircularProgressIndicator());
    }
    return Stack(
      children: <Widget>[
        WebViewWidget(controller: controller),
        if (_loading) const LinearProgressIndicator(minHeight: 2),
        if (_loadError != null)
          Positioned.fill(
            child: ColoredBox(
              color: Theme.of(context).colorScheme.surface,
              child: _messagePanel(
                l10n,
                title: l10n.mapPageLoadFailed,
                detail: _loadError,
                showRetry: true,
              ),
            ),
          ),
      ],
    );
  }

  Widget _messagePanel(
    AppLocalizations l10n, {
    required String title,
    String? detail,
    required bool showRetry,
  }) {
    final scheme = Theme.of(context).colorScheme;
    final keyword = _request?.keyword ?? widget.keyword;
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Icon(Icons.map_outlined, size: 48, color: scheme.error),
            const SizedBox(height: 16),
            Text(
              title,
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 16, color: scheme.onSurface),
            ),
            if (keyword.trim().isNotEmpty) ...<Widget>[
              const SizedBox(height: 8),
              Text(
                l10n.mapPageSearchFor(keyword),
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 13, color: scheme.onSurfaceVariant),
              ),
            ],
            if (detail != null && detail.trim().isNotEmpty) ...<Widget>[
              const SizedBox(height: 8),
              Text(
                detail,
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 12, color: scheme.error),
              ),
            ],
            const SizedBox(height: 20),
            if (showRetry)
              FilledButton.icon(
                onPressed: _retry,
                icon: const Icon(Icons.refresh),
                label: Text(l10n.mapPageRetry),
              ),
            if (_uri != null) ...<Widget>[
              const SizedBox(height: 8),
              TextButton.icon(
                onPressed: _openInBrowser,
                icon: const Icon(Icons.open_in_browser),
                label: Text(l10n.mapPageOpenInBrowser),
              ),
            ],
            if (_browserError != null) ...<Widget>[
              const SizedBox(height: 8),
              Text(
                _browserError!,
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 12, color: scheme.error),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
