import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../services/in_app_camera_service.dart';
import 'in_app_camera_view.dart';

/// **相机一上来 ⇒ ⇒ 键盘必须收掉** —— 这一格是**必须**的，不是锦上添花。
///
/// ⚠️ 为什么（真机形态，不是推测）：键盘是**系统窗口** ⇒ ⇒ 它压在 Flutter
/// 视图**上面** ⇒ ⇒ 而**快门在面板底边**（`in_app_camera_view.dart` 的
/// `_buildBottomBar`：`Positioned(bottom: 0)`）⇒ ⇒ 键盘不收 ⇒ ⇒ **快门就在
/// 键盘底下** ⇒ ⇒ 用户「按了 📷 却拍不了」⇒ ⇒ 失败长得像「相机坏了」。
///
/// ⚠️ 为什么走**焦点**那一格而不是「命令键盘收起来」：**IME 是跟着
/// `TextInputConnection` 走的** ⇒ ⇒ 焦点一走 ⇒ ⇒ 连接关 ⇒ ⇒ 键盘自己退
/// ⇒ ⇒ 而且**输入框里已经打的字不丢**（`TextEditingController` 不受焦点影响）
/// ⇒ ⇒ 「一体化」那一条（打字中也能拍照）不破。
///
/// ⚠️ `unfocus()` 的**默认** disposition 是 `UnfocusDisposition.scope`
/// （Flutter 源码 `focus_manager.dart`）⇒ ⇒ 那个 scope 的「上次聚焦的孩子」
/// 会被清掉 ⇒ ⇒ **不会**又把同一个输入框叫回来（那才叫「收不掉」）。
void dismissKeyboardForCamera() {
  // ⚠️ `primaryFocus` ＝ 此刻真正拿着焦点的那个节点（输入框那个 focus node）。
  FocusManager.instance.primaryFocus?.unfocus();
  // ⚠️ 兜底：Android 上 IME 偶尔在焦点走掉之后还赖着 ⇒ ⇒ 直接叫平台收键盘
  // （`TextInput.hide` 是 Flutter **自己的**通道，不是我们私造协议）。
  unawaited(
    SystemChannels.textInput
        .invokeMethod<void>('TextInput.hide')
        .catchError((Object error) {
      // ⚠️ 失败也要**出声**（在日志里）—— 不许静悄悄吞掉。
      debugPrint('InAppCameraOverlay: 收键盘失败（TextInput.hide）: $error');
    }),
  );
}

/// **相机叠加层** —— 挂在**根 Overlay**上的一层（不是聊天页 body 里的一块）。
///
/// ⚠ **2026-12-17 那一刀（白边那一刀）** —— 相机原先挂在**聊天页 body 的
/// Stack**里，形态是**半屏**（屏高 58%）⇒ ⇒ 上方那 42% 露的是**聊天页本体**
/// ⇒ ⇒ 空会话时那一整条是**白底** ⇒ ⇒ 真机观感＝「相机浮在一大片白边上」
/// （用户逐字：「打开摄像头会导致对话页面上方出现大白边」）。
/// ⇒ ⇒ 修法不是「把白底染深」——是**相机占满整屏**：这一层改挂**根 Overlay**
/// ⇒ ⇒ 它盖住 AppBar、盖住底 tab、盖到状态栏底下 ⇒ ⇒ **头上没有白边可留**。
/// ⇒ ⇒ 而聊天页**仍然活着**（只是被盖住）⇒ ⇒ 输入框里打的字、滚动位置、
/// 拍完附件原地出现 —— 一条都不丢（2026-11-16 那一刀的约定不破）。
///
/// ⚠ **半屏还在** —— 点一下预览区 ⇒ ⇒ 收成半屏（底下 58%）⇒ ⇒ 聊天**露着**
/// ⇒ ⇒ 「边看对方刚发的消息、边取景」这个能力**不许丢**（用户当初要的就是
/// 「一体化」）⇒ ⇒ 只是**默认态**从半屏翻成全屏（半屏那个空会话白底才是
/// 白边的真身）。
class InAppCameraOverlay extends StatefulWidget {
  const InAppCameraOverlay({
    super.key,
    required this.mode,
    required this.onCaptured,
    required this.onCancel,
    this.driverFactory,
  });

  /// 拍照片还是录视频。
  final InAppCameraMode mode;

  /// 拍到了 —— 带**路径**出去（照片能进候选）。
  final ValueChanged<InAppCameraCapture> onCaptured;

  /// 用户关掉了（取消）—— **不带任何东西**。
  final VoidCallback onCancel;

  /// 判据注入用（真机不给 ⇒ ⇒ 用真的插件）。
  final InAppCameraDriver Function()? driverFactory;

  @override
  State<InAppCameraOverlay> createState() => _InAppCameraOverlayState();
}

class _InAppCameraOverlayState extends State<InAppCameraOverlay> {
  /// 相机这一层在**根 Overlay**里的那一条。
  OverlayEntry? _entry;

  /// 插入**只许一次**（widget 重建不许插出第二条）。
  bool _scheduled = false;

  /// 现在是全屏还是半屏 —— ⚠ **默认全屏**（白边那一刀）。
  bool _expanded = true;

  /// 半屏占屏高多少 —— 上面的聊天要**留着**。
  static const double _compactFraction = 0.58;

  @override
  void initState() {
    super.initState();
    // ⚠️ **相机一上屏 ⇒ ⇒ 键盘收掉** —— 落在**这一层**（不是聊天页那个漏斗）
    // ⇒ ⇒ 谁把相机挂上来都算 ⇒ ⇒ 这一族病在结构上不会复发。
    dismissKeyboardForCamera();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_scheduled) return;
    _scheduled = true;
    // ⚠ 插入必须**等这一帧画完** —— OverlayState.insert 内部 setState
    // ⇒ ⇒ 在 build 期间调它会被 Flutter 判成「build 里改树」⇒ ⇒ 下一帧挂。
    WidgetsBinding.instance.addPostFrameCallback((_) => _mount());
  }

  void _mount() {
    if (!mounted) return;
    // ⚠ **根 Overlay**（不是最近的那个）⇒ ⇒ 相机这一层在**整个 App 之上**
    // ⇒ ⇒ AppBar／底 tab 都在它底下 ⇒ ⇒ 头上不会露出白边。
    final overlay = Overlay.maybeOf(context, rootOverlay: true);
    if (overlay == null) {
      // 没有 Overlay（纯 widget 判据环境）⇒ ⇒ 说实话，不装死。
      debugPrint('InAppCameraOverlay: 找不到根 Overlay ⇒ ⇒ 相机这一层挂不上');
      return;
    }
    final entry = OverlayEntry(builder: (_) => _buildLayer());
    _entry = entry;
    overlay.insert(entry);
  }

  @override
  void dispose() {
    // 层被摘掉 ⇒ ⇒ 里面的 View dispose ⇒ ⇒ 摄像头释放（判据 ❺ 钉的就是
    // 这条链：层没了 ⇒ ⇒ 摄像头必须让出来）。
    _entry?.remove();
    _entry = null;
    super.dispose();
  }

  /// 半屏 ⇄ 全屏 —— 点一下预览区。
  void _toggle() {
    setState(() => _expanded = !_expanded);
    // ⚠ 这一层住在**别人的 Overlay**里 ⇒ ⇒ 光 setState 不够 ⇒ ⇒ 得叫它
    // 「重画」。
    _entry?.markNeedsBuild();
  }

  @override
  Widget build(BuildContext context) {
    // ⚠ 相机本体**不住在这一层**（它住在根 Overlay 里）⇒ ⇒ 这里**什么都不画**
    // ⇒ ⇒ 聊天页那一层**一像素都没被它动过**。
    return const SizedBox.shrink();
  }

  Widget _buildLayer() {
    final screenHeight = MediaQuery.sizeOf(context).height;
    final compactHeight =
        (screenHeight * _compactFraction).clamp(240.0, screenHeight);

    return Positioned.fill(
      child: AnnotatedRegion<SystemUiOverlayStyle>(
        // ⚠ 预览是**黑的** ⇒ ⇒ 状态栏那套「亮底深字」会看不见 ⇒ ⇒ 相机
        // 这一层自己说一句（它画在最上面 ⇒ ⇒ 它说了算）。
        key: const Key('in_app_camera_system_ui'),
        value: const SystemUiOverlayStyle(
          statusBarColor: Colors.transparent,
          statusBarIconBrightness: Brightness.light,
          statusBarBrightness: Brightness.dark,
          systemNavigationBarColor: Colors.black,
          systemNavigationBarIconBrightness: Brightness.light,
        ),
        child: Stack(
          fit: StackFit.expand,
          children: [
            // ⚠ 只有**相机那一块**吃触摸 ⇒ ⇒ 半屏时上面的聊天**照常能点**。
            Align(
              alignment: Alignment.bottomCenter,
              child: AnimatedContainer(
                // ⚠ 这块是「相机本体」⇒ ⇒ 判据靠它量形态（全屏／半屏）。
                key: const Key('in_app_camera_panel'),
                duration: const Duration(milliseconds: 220),
                curve: Curves.easeOut,
                height: _expanded ? screenHeight : compactHeight,
                width: double.infinity,
                color: Colors.black,
                // ⚠ 这一层搬进**根 Overlay** ⇒ ⇒ 它**不在** Scaffold 的
                // Material 底下了 ⇒ ⇒ InkWell 会喊「没有 Material」⇒ ⇒
                // 相机**自带一块 Material**（黑底 ＋ 墨迹落在这块黑上）。
                child: Material(
                  color: Colors.black,
                  child: InAppCameraView(
                    mode: widget.mode,
                    expanded: _expanded,
                    driverFactory: widget.driverFactory,
                    onCaptured: widget.onCaptured,
                    onCancel: widget.onCancel,
                    onToggleExpand: _toggle,
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
