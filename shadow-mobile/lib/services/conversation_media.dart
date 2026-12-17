/// 这个会话里发过的**图** ⇒ ⇒ 下一轮要一起带上的那几份。
///
/// ⚠️ **为什么有这一格**（2026-12-17 这一刀）：
/// 大脑那边的**对话史在服务端** ⇒ ⇒ 它只留**文字** ⇒ ⇒ 用户上一轮发的那张
/// 图**不在下一轮的上下文里** ⇒ ⇒ 模型看不见它 ⇒ ⇒ 「图发出去了、对话里
/// 却没有」⇒ ⇒ **失败长得像成功**。
///
/// ⚠️ **谁带**（这一条要说清）：**字节在资料库**（客户端归档时写的）⇒ ⇒
/// 大脑的会话记录**只记引用、不记字节** ⇒ ⇒ 所以下一轮要图 ⇒ ⇒ **得由
/// 客户端再带一次** ⇒ ⇒ 这一格就是那个「再带一次」。
///
/// ⚠️ **只带图**：文本类附件是**内联进 prompt**的 ⇒ ⇒ 每一轮都带一遍 ⇒ ⇒
/// 上下文直接顶爆 ⇒ ⇒ 别的档不带走。
///
/// ⚠️ **预算在客户端这一边**：大脑那边也有自己的预算（更早的媒体按份数／
///   字节收）⇒ ⇒ 两边同一把尺 ⇒ ⇒ 不会出现「客户端放行、大脑截断」。
class ConversationMedia {
  /// 最多带几张图（**最近的**先留）。
  static const int defaultMaxCount = 3;

  /// 最多带多少**字节**（解码后；与大脑那一档同一口径）。
  static const int defaultMaxBytes = 8 * 1024 * 1024;

  /// 最多带几张图。
  final int maxCount;

  /// 最多带多少**字节**（解码后）。
  final int maxBytes;

  /// 这个会话发过的图（**最新的在最后**）。
  final List<Map<String, String>> _payloads = <Map<String, String>>[];

  ConversationMedia({this.maxCount = defaultMaxCount, this.maxBytes = defaultMaxBytes});

  /// **两张载荷是不是同一张图** —— 按**字节**判。
  ///
  /// ⚠️ **为什么不用 `artifactId`**（2026-12-17 真缺陷那一刀）：它是
  ///   **可选**的 —— 只有**归档成功**才有 ⇒ ⇒ 拿它当唯一依据 ⇒ ⇒ 归档
  ///   没发生（判据环境／归档失败）⇒ ⇒ 判不出「同一张」⇒ ⇒ 同一张图既在
  ///   这一轮里、又在「带过」里 ⇒ ⇒ **带两遍**（请求体里两个一模一样的
  ///   image part ⇒ ⇒ 白跑一趟字节，模型还看两遍）⇒ ⇒ **失败长得像成功**。
  ///
  /// ⇒ ⇒ 按**字节**判 ⇒ ⇒ 任何时候都判得出来（两个文件字节逐字相同 ⇒ ⇒
  ///   它们**就是**同一张图）⇒ ⇒ `artifactId` 留作**兜底**（载荷没有字节
  ///   时用它）。
  ///
  /// ⚠️ **不许反过来**（把「两张不同的图」判成同一张）⇒ ⇒ 那会**悄悄
  ///   丢掉**用户发的一张图 ⇒ ⇒ 同样是最坏的一族（失败长得像成功）。
  static bool isSame(Map<String, String> a, Map<String, String> b) {
    final String dataA = a['data'] ?? '';
    final String dataB = b['data'] ?? '';
    if (dataA.isNotEmpty && dataB.isNotEmpty) return dataA == dataB;
    return (a['artifactId'] ?? '') == (b['artifactId'] ?? '');
  }

  /// 记住这一轮发过的图（**只记图**）。
  ///
  /// ⚠️ 同一张图**不许记两遍**（`isSame` ⇒ ⇒ 同一张）⇒ ⇒ 用户连发两次
  ///   同一张图 ⇒ ⇒ 下一轮也只带一份。
  void remember(List<Map<String, String>> payloads) {
    for (final Map<String, String> payload in payloads) {
      final String mime = payload['media_type'] ?? '';
      if (!mime.startsWith('image/')) continue;
      final bool known = _payloads.any(
        (Map<String, String> p) => isSame(p, payload),
      );
      if (known) continue;
      _payloads.add(Map<String, String>.from(payload));
    }
  }

  /// 下一轮要一起带上的那几份（**最近的**、在预算内的）。
  ///
  /// ⚠️ `excludeArtifactIds`：**这一轮已经带过的那几张** ⇒ ⇒ 不许带两遍
  ///   （用户刚发的那张图既在这一轮里、又在「带过」里 ⇒ ⇒ 带两遍就是白跑
  ///   一趟字节）。
  ///
  /// ⚠️ `excludePayloads`：**同一把尺的第二条**（按字节）⇒ ⇒ 载荷
  ///   **没有** `artifactId` 时（归档没发生）也去得掉 ⇒ ⇒ 否则那一条会
  ///   静默失效 ⇒ ⇒ 同一张图被带两遍（2026-12-17 真缺陷）。
  List<Map<String, String>> carried({
    Set<String> excludeArtifactIds = const <String>{},
    List<Map<String, String>> excludePayloads = const <Map<String, String>>[],
  }) {
    final List<Map<String, String>> out = <Map<String, String>>[];
    int bytes = 0;
    for (final Map<String, String> payload in _payloads.reversed) {
      final String artifactId = payload['artifactId'] ?? '';
      if (artifactId.isNotEmpty && excludeArtifactIds.contains(artifactId)) {
        continue;
      }
      if (excludePayloads.any((Map<String, String> p) => isSame(p, payload))) {
        continue;
      }
      final int size = approxBytes(payload['data'] ?? '');
      if (out.length >= maxCount) break;
      if (bytes + size > maxBytes) break;
      bytes += size;
      out.insert(0, Map<String, String>.from(payload));
    }
    return out;
  }

  /// 切会话／清空对话 ⇒ ⇒ 上一段对话的图**不属于**下一段 ⇒ ⇒ 清掉。
  void clear() {
    _payloads.clear();
  }

  /// 这个会话带过几张图（判据上用）。
  int get length => _payloads.length;

  /// base64 长度 ⇒ ⇒ 约略的**解码后**字节数（与大脑那一档同一口径）。
  static int approxBytes(String base64) => base64.length ~/ 4 * 3;
}
