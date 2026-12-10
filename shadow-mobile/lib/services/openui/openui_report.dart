/// **官方渲染结果**（从 WebView 那一侧回报过来的那一份）。
///
/// ⚠️ **形状逐字固定** —— WebView 侧 `host.tsx` 的 [OpenUiFrameReport]
/// 与这一份**一一对应** ⇒ ⇒ 改了那边就要改这边 ⇒ ⇒ 漂了就是**读数失真**。
class OpenUiRenderReport {
  /// 这一份的 kind —— `'ready'`（页面挂好了）｜`'frame'`（一份渲染结果）。
  ///
  /// ⚠️ **为什么要分这两种** —— `'ready'` 那一份**必须**触发一次**补喂**
  /// ⇒ ⇒ 因为宿主「页面加载完了」那一刻，WebView 里的 React **可能还没提交**
  /// ⇒ ⇒ 那时喂进去的程序**会被静默丢掉** ⇒ ⇒ 「面没画出来」会**长得像
  /// 「模型没产出程序」** ⇒ ⇒ ⇒ 补喂那一格就是**不许它静默**。
  final String kind;

  /// 组件根的类型名（TaskCard / AgentStatusIndicator / null）。
  final String? rootType;

  /// 官方解析器的错误条数（**官方判据**，不是我们自己数的）。
  final int errorCount;

  /// 官方解析器的人话化错误。
  final List<String> errors;

  /// 官方渲染器是否把卡片**真的画上屏**了（DOM 里有节点）。
  final bool painted;

  /// 这一段是否还在流（false = 收流后的最终结论）。
  final bool streaming;

  /// 收到这一份的时刻（宿主时钟，ms）。
  final int at;

  const OpenUiRenderReport({
    this.kind = 'frame',
    required this.rootType,
    required this.errorCount,
    required this.errors,
    required this.painted,
    required this.streaming,
    required this.at,
  });

  /// 从 WebView 那一侧发过来的 JSON（**形状逐字固定**）。
  ///
  /// ⚠️ **坏形状 ⇒ 响亮地失败**：那说明桥两端的形状漂了
  /// ⇒ ⇒ 静默吞掉会让「面没画出来」长得像「模型没产出程序」。
  factory OpenUiRenderReport.fromJson(Map<String, dynamic> json) {
    final Object? kind = json['kind'];
    final Object? rootType = json['rootType'];
    final Object? errorCount = json['errorCount'];
    final Object? errors = json['errors'];
    final Object? painted = json['painted'];
    final Object? streaming = json['streaming'];
    final Object? at = json['at'];
    if (kind is! String || kind.isEmpty) {
      throw const FormatException('openui frame: kind 不是字符串');
    }
    if (rootType != null && rootType is! String) {
      throw const FormatException('openui frame: rootType 不是字符串');
    }
    if (errorCount is! int) {
      throw const FormatException('openui frame: errorCount 不是整数');
    }
    if (errors is! List) {
      throw const FormatException('openui frame: errors 不是列表');
    }
    if (painted is! bool) {
      throw const FormatException('openui frame: painted 不是布尔');
    }
    if (streaming is! bool) {
      throw const FormatException('openui frame: streaming 不是布尔');
    }
    if (at is! int) {
      throw const FormatException('openui frame: at 不是整数');
    }
    return OpenUiRenderReport(
      kind: kind,
      rootType: rootType as String?,
      errorCount: errorCount,
      errors: errors.map((Object? e) => e.toString()).toList(),
      painted: painted,
      streaming: streaming,
      at: at,
    );
  }
}
