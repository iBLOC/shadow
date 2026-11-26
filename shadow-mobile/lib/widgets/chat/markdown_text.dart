import 'package:flutter/material.dart';
import 'package:flutter_markdown_plus/flutter_markdown_plus.dart';
import 'package:url_launcher/url_launcher.dart';

/// 助手消息里的 **Markdown**（2026-11-26）。
///
/// ⚠️ **为什么要有它**：模型的回复几乎都是 Markdown 写的（加粗、标题、
/// 列表、代码块）⇒ ⇒ 而气泡以前是裸 `Text` ⇒ ⇒ 用户看到的是
/// `**The Ocean and the Sea**` 这种**带星号的原稿**（真机走查逮到）。
///
/// ⚠️ **两条路，按内容走**：
///  - 内容里**没有** Markdown 记号 ⇒ ⇒ 原样走普通 [Text] —— 与改动之前
///    **逐字一致**（短回复「好的」不会被多包一层，既有判据也不受影响）。
///  - 有记号 ⇒ ⇒ 才交给 [MarkdownBody]。
///
/// ⚠️ **不启用选择**（`selectable: false`）：气泡自己挂了长按菜单（复制／
/// 引用）⇒ ⇒ 可选择文本自带的长按会把它抢走。
class MarkdownText extends StatelessWidget {
  final String data;

  /// 正文颜色 —— 跟气泡走（用户气泡／系统气泡各有各的前景色）。
  final Color? color;

  const MarkdownText(this.data, {super.key, this.color});

  /// 一眼判断「这段里有没有 Markdown 记号」。
  ///
  /// ⚠️ 这是**偏保守的粗筛**，不是解析器：漏判的后果只是「当普通文字画」
  /// （与改动之前一样），误判的后果只是「交给渲染器画同一段文字」——
  /// 两头都不丢字。
  static final RegExp _marker = RegExp(
    r'\*\*|__|`|~~' // 强调 / 行内代码 / 删除线
    r'|^\s{0,3}#{1,6}\s' // 标题
    r'|^\s*[-*+]\s' // 无序列表
    r'|^\s*\d{1,3}[.)]\s' // 有序列表
    r'|^\s*>' // 引用
    r'|^\s*([-*_]\s*){3,}$' // 分隔线
    r'|\]\(' // 链接／图片
    r'|^\s*\|.*\|\s*$', // 表格
    multiLine: true,
  );

  /// 这段文字里有没有 Markdown 记号（公开给判据用）。
  static bool looksLikeMarkdown(String text) => _marker.hasMatch(text);

  @override
  Widget build(BuildContext context) {
    if (!looksLikeMarkdown(data)) {
      return Text(data, style: TextStyle(color: color));
    }
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final body = theme.textTheme.bodyMedium ?? const TextStyle(fontSize: 14);
    final ink = TextStyle(color: color ?? scheme.onSurface);
    final heading = ink.copyWith(fontWeight: FontWeight.w600);
    return MarkdownBody(
      data: data,
      // 按内容收窄 —— 短回复不撑成一整张宽卡（与普通气泡同一条行为）。
      fitContent: true,
      // 软换行照画成换行 —— 模型靠单换行分段，合并成空格会把段落粘死。
      softLineBreak: true,
      // 表格／删除线／任务列表走包默认的 GitHub 风格扩展集，不另引解析包。
      onTapLink: (_, href, _) => _openLink(href),
      styleSheet: MarkdownStyleSheet.fromTheme(theme).copyWith(
        p: body.merge(ink),
        a: body.merge(ink).copyWith(
          color: scheme.primary,
          decoration: TextDecoration.underline,
          decorationColor: scheme.primary,
        ),
        // 聊天气泡里的标题不该是整页文章的尺度 —— 压到正文上下。
        h1: body.merge(heading).copyWith(fontSize: 18),
        h2: body.merge(heading).copyWith(fontSize: 17),
        h3: body.merge(heading).copyWith(fontSize: 16),
        h4: body.merge(heading).copyWith(fontSize: 15),
        h5: body.merge(heading),
        h6: body.merge(heading).copyWith(color: scheme.onSurfaceVariant),
        code: body.merge(ink).copyWith(
          fontFamily: 'monospace',
          fontSize: 13,
          backgroundColor: scheme.surfaceContainerHighest,
        ),
        codeblockDecoration: BoxDecoration(
          color: scheme.surfaceContainer,
          borderRadius: BorderRadius.circular(8),
          border: Border.all(color: scheme.outlineVariant),
        ),
        blockquote: body.merge(ink).copyWith(color: scheme.onSurfaceVariant),
        blockquoteDecoration: BoxDecoration(
          border: Border(
            left: BorderSide(color: scheme.outlineVariant, width: 3),
          ),
        ),
        listBullet: body.merge(ink).copyWith(color: scheme.onSurfaceVariant),
      ),
    );
  }

  /// 只放行 http／https —— Markdown 里的链接是**模型给的**，不是我们写的。
  static Future<void> _openLink(String? href) async {
    if (href == null) return;
    final uri = Uri.tryParse(href);
    if (uri == null || !(uri.scheme == 'http' || uri.scheme == 'https')) {
      return;
    }
    try {
      await launchUrl(uri, mode: LaunchMode.externalApplication);
    } catch (_) {
      // 打不开（没装浏览器／平台通道不在）⇒ 不弹错：链接点不动不该把
      // 整段对话搅了。
    }
  }
}
