import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:webview_flutter/webview_flutter.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../services/documents/documents_client.dart';

/// **在 App 里看一份报告（或任何纯文本档）** —— 一个 webview。
///
/// ## 为什么是 webview，而不是「导出给系统浏览器」
///
/// ⚠️ **Android 上的 `file://` 几乎被所有浏览器拒绝** ⇒ ⇒ 「导出一份
/// 报告给外部参看」在手机上是**等于无论**⇒ ⇒ 报告就算没有「看」这一格。
/// ⇒ ⇒ 而报告是**要看的**（不是要存的）⇒ ⇒ 就得在 App 里渲染。
///
/// ## 字节怎么进来
///
/// ⚠️ **不是「打开一个地址」** —— 字节是从**文档面**取回来的
/// （拿门的那把钥带着去）⇒ ⇒ 不用而式地址 ⇒ ⇒ 也不需要临时文件。
/// ⇒ ⇒ 报告里的**相对路径资源**（图片、样式表）会找不到 ⇒ ⇒
/// 自包含的 HTML 没问题，引用外部资源的 HTML 需要绝对地址 ⇒ ⇒ 那是写报告时的职责。
class ReportViewerScreen extends ConsumerStatefulWidget {
  const ReportViewerScreen({super.key, required this.document});

  final LibraryDocument document;

  @override
  ConsumerState<ReportViewerScreen> createState() => _ReportViewerScreenState();
}

class _ReportViewerScreenState extends ConsumerState<ReportViewerScreen> {
  WebViewController? _controller;
  String? _error;

  @override
  void initState() {
    super.initState();
    _open();
  }

  Future<void> _open() async {
    final doc = widget.document;
    // ⚠️ **看不了的不要装成能看** —— PDF 那些 webview 不认得
    // ⇒ ⇒ 那就而是「不能在 App 里看」，不是「看了是个白」。
    if (!doc.isTextual) {
      setState(() => _error = 'not-textual');
      return;
    }
    try {
      final content =
          await ref.read(documentsClientProvider).download(doc.id);
      final html = utf8.decode(content.bytes, allowMalformed: true);
      final controller = WebViewController()
        ..setJavaScriptMode(JavaScriptMode.unrestricted)
        ..setBackgroundColor(const Color(0xFFFFFFFF))
        ..setNavigationDelegate(
          NavigationDelegate(
            onPageFinished: (_) {
              if (mounted) setState(() {});
            },
          ),
        )
        ..loadHtmlString(html);
      if (!mounted) return;
      setState(() => _controller = controller);
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = '$e');
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final scheme = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(title: Text(widget.document.name)),
      body: _controller != null
          ? WebViewWidget(controller: _controller!)
          : Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (_error == 'not-textual')
                      Text(
                        l10n.libraryCannotPreview(widget.document.mime),
                        textAlign: TextAlign.center,
                        style: TextStyle(fontSize: 13, color: scheme.onSurface),
                      )
                    else if (_error != null)
                      Text(
                        l10n.libraryReportLoadFailed(_error!),
                        textAlign: TextAlign.center,
                        style: TextStyle(fontSize: 13, color: scheme.error),
                      )
                    else
                      const CircularProgressIndicator(),
                  ],
                ),
              ),
            ),
    );
  }
}
