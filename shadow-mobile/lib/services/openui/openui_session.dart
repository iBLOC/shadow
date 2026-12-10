import 'openui_protocol.dart';
import 'openui_report.dart';

/// **OpenUI Lang 的承载层**（移动端这一侧）—— 与 [A2uiAgentService] **平行**。
///
/// ## ⚠️ 与 A2UI 那条路的边界（**这一段是本刀的核心**）
///
/// | | **A2UI** | **OpenUI Lang** |
/// |---|---|---|
/// | 协议 | 官方 A2UI（JSON 消息） | 官方 OpenUI Lang（**程序文本**） |
/// | 解析 | 官方 Dart SDK（`a2ui_core`） | 官方 TS（`@openuidev/lang-core`）**在 WebView 里** |
/// | 渲染 | **Flutter 自绘**（`a2ui_flutter`） | **WebView island**（官方 `@openuidev/react-lang`） |
/// | 承载 | AG-UI（`ACTIVITY_SNAPSHOT`） | AG-UI（**文本 delta**） |
///
/// ⇒ ⇒ **协议承载同一条流**（AG-UI）⇒ ⇒ **呈现分两路**（自绘 vs WebView）
/// ⇒ ⇒ 两者**互不污染**：A2UI 那条路的 service／processor／provider **一个字没动**
/// ⇒ ⇒ OpenUI 这一族住在 [OpenUiSession] 里，与它**没有共享可变状态**。
///
/// ## ⚠️ 为什么「解析」在 WebView 里而不是 Dart 侧
///
/// ⚠️ **官方优先** ⇒ ⇒ 官方没有 Dart 绑定 ⇒ ⇒ 解析器与渲染器**都在**官方那一侧
/// ⇒ ⇒ Dart 侧**不自己解析** ⇒ ⇒ 「这段程序合法吗」由**官方**判
/// ⇒ ⇒ Dart 侧只负责：搬运文本、收官方判据、呈现。
///
/// ## 这一层做什么
///
/// ❶ **认脸**：这一轮的回复**是不是**一段 OpenUI 程序
///    （判据在 [OpenUiProtocol.looksLikeOpenUiProgram]）。
/// ❷ **喂**：把流式文本**逐块**喂进 WebView（官方流式解析器 ⇒ ⇒ 首帧早）。
/// ❸ **收**：收官方的渲染结果（root 类型／错误数／是否画上屏）。
class OpenUiSession {
  /// 这一段程序的原文（累积）。
  final StringBuffer _buffer = StringBuffer();

  /// 官方渲染结果（最新一份）。
  OpenUiRenderReport? lastReport;

  /// 官方判据：这一段有没有解析出**根**。
  bool get hasRoot => lastReport?.rootType != null;

  /// 官方判据：这一段有几条解析错。
  int get errorCount => lastReport?.errorCount ?? 0;

  /// 累积的原文（**原样**：不裁剪、不改写）。
  String get program => _buffer.toString();

  /// 喂一块增量文本（**流式**）。
  void pushDelta(String delta) {
    if (delta.isEmpty) return;
    _buffer.write(delta);
  }

  /// 收流（这一段到头了）。
  void finish() {
    // ⚠️ **收流那一刻**官方解析器会把半截语句收口
    // ⇒ ⇒ 但**收口在 WebView 那一侧**发生（官方解析器在那儿）
    // ⇒ ⇒ 这一侧只需要把「不再流了」这件事记下来。
  }

  /// 记一份官方渲染结果。
  void record(OpenUiRenderReport report) {
    lastReport = report;
  }

  /// 重置（**下一轮**用同一个 session 时必须清干净
  /// ⇒ ⇒ 否则上一轮的程序会**混进**这一轮）。
  void reset() {
    _buffer.clear();
    lastReport = null;
  }
}
