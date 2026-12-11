/// OpenUI Lang 的**协议层**（移动端自己这一层）—— 一段程序**能不能画**。
///
/// ## 这一层为什么存在
///
/// ⚠️ **社区移植的 session 层与官方有一处不同**（2026-12-10 实测）：
///   社区的 `OpenUiSession` 构造时**恒传 `rootName`**（库的根组件名）
///   ⇒ ⇒ 程序里没有 `root =` ⇒ ⇒ 解析器**回退**到第一条值语句
///   ⇒ ⇒ `no-root` 从**错误**降级成**警告** ⇒ ⇒ 界面会画出一张
///   **来路不明**的卡（它画的是模型随手写的第一条语句，不是模型点名的那棵）。
///   官方（`@openuidev/lang-core` 1.3.0，桌面端那条路）：**不传 rootName**
///   ⇒ ⇒ 没有 `root =` ⇒ ⇒ 根为 null ＋ `no-root` **错误** ⇒ ⇒ 画不出来。
///
/// ⇒ ⇒ 这一层**显式按官方的语义判定**：自己那一份解析器**不传 `rootName`**
/// ⇒ ⇒ 「没有 root 就是画不出来」由**协议层**说 ⇒ ⇒ 不是界面层猜的
/// ⇒ ⇒ 界面层只负责**画**（或**如实说画不出来**）。
///
/// ## 为什么**不改 vendor 源码**
///
/// ⚠️ `third_party/ai_sdk_openui` 是**一字未改的镜像副本**（协议等价的纯
/// Dart 移植）⇒ ⇒ 改它 ⇒ ⇒ 与官方的逐条等价就要重跑一遍 ⇒ ⇒ 而且
/// 「上游那份」与「我们这份」会**分家** ⇒ ⇒ ⇒ 这一层**只加不改**：
/// 判定用**自己那一份解析器**（官方语义），求值仍交给 vendor。
library;

// ⚠️ **官方 lang-core 那一半**（`createStreamingParser`／`StreamParser`／
// `ValidationError`）—— vendor 的 `ai_sdk_openui.dart` **没有**导出它们
// ⇒ ⇒ 只能从它那个 `lang_core.dart` 入口拿（**同款名字**，与官方 TS 包
// `createStreamingParser` 一一对应）⇒ ⇒ **vendor 源码一个字未改**。
import 'package:ai_sdk_openui/lang_core.dart';
import 'package:open_intelligent_ui_core/open_intelligent_ui_core.dart';

/// 一段 OpenUI Lang 程序 ⇒ 它的**协议层判定** ＋ 它的**求值会话**。
///
/// ⚠️ **两个解析器，两件事** ——
///   ❶ **判定**用协议层自己那一份（**不传 `rootName`** ⇒ 官方语义）：
///      「这段程序有没有**显式**的 `root =`」⇒ ⇒ **no-root 在这里定**。
///   ❷ **求值**用社区那一份（vendor 的 `OpenUiSession`）：状态、动作、树。
///   ⇒ ⇒ 两边**只在一种情况下**会不一致：社区那份**回退**出了一个根
///   ⇒ ⇒ 那时协议层说「画不出来」⇒ ⇒ **回退的那张卡永远不会被画出来**。
class OpenUiProgramSession {
  OpenUiProgramSession({
    required this.library,
    required OpenUiBuilderLookup builders,
  })  : _session = OpenUiSession(intelligentUiFor(builders, library: library)),
        // ⚠️ **不传 `rootName`** ⇒ ⇒ 官方语义（与桌面端那份**逐字同款**：
        // `createStreamingParser(openUiLibrary.toJSONSchema())`）。
        _parser = createStreamingParser(library.toJsonSchema());

  /// 本仓的组件库（协议层形状 —— 根组件 TaskCard）。
  final OpenUiLibrary library;

  /// 社区的求值会话（**画**要用它 ⇒ ⇒ 传给 `OpenUiView`）。
  final OpenUiSession _session;

  /// 协议层自己那一份解析器（**判定**要用它 —— 官方语义）。
  final StreamParser _parser;

  bool _canRender = false;
  List<String> _reasons = const <String>[];
  String? _rootType;

  /// 求值会话（交给 `OpenUiView` 画）。
  OpenUiSession get session => _session;

  /// 这段程序**能不能画**（**协议层**的判定 —— 不是界面层的兜底）。
  bool get canRender => _canRender;

  /// 画不出来时的**原因**（可读；空列表＝没有）。
  List<String> get reasons => _reasons;

  /// 根组件的名字（模型选的那个；null＝没有根）。
  String? get rootType => _rootType;

  /// 喂一段程序（**整段**喂 —— 与社区会话同款）。
  void update(String program) {
    _session.update(program, streaming: false);
    final ParseResult result;
    try {
      result = _parser.set(program, complete: true);
    } catch (e) {
      // ⚠️ **解析器自己炸了** ⇒ ⇒ 那就是**画不出来**（不是「判不了」）
      // ⇒ ⇒ 界面照实说画不出来 ⇒ ⇒ 不假装成功。
      // coverage:ignore-start
      _canRender = false;
      _rootType = null;
      _reasons = <String>['parser crashed: $e'];
      // coverage:ignore-end
      return;
    }
    // ⚠️ **根在不在** —— 官方语义下「根」**只可能**来自一条**显式**的
    // `root =` 语句 ⇒ ⇒ `root == null` ⇒ ⇒ 这段程序**画不出来**。
    //
    // ⚠️ **为什么还要看一眼社区那份的根** —— 两边都认 ⇒ ⇒ 才画
    // （社区那份在**回退**时也有根 ⇒ ⇒ 那一格会被协议层否掉）。
    _canRender = result.root != null && _session.root != null;
    _rootType = result.root?.typeName;
    _reasons = <String>[
      for (final ValidationError issue in result.meta.errors) issue.message,
    ];
  }
}
