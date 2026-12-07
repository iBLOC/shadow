import 'dart:math' as math;

import 'package:flutter/material.dart';

import 'config_save_error_banner.dart';
import 'voice/voice_notice_card.dart';

/// **告警停泊区** —— 告警**停在内容之下、系统导航栏之上**。
///
/// ## 为什么不是「压在设备最上方」
///
/// ⚠️ 2026-12-04 用户逐字：「这个app告警在设备最上方 兼容性太差了」
/// ⇒ ⇒ 真机读数（平板）：那两条横幅挂在 MaterialApp.builder 的 Column
/// **顶上** ⇒ ⇒ **压在系统状态栏那一行上**（截图逐字可见：告警文字与
/// 时间/电量/信号叠在一起）⇒ ⇒ 状态栏不可读 ⇒ ⇒ **兼容性差**。
///
/// ## 为什么停在**下面**而不是**上面加个 SafeArea**
///
/// ⚠️ **顶部那一格是设备自己的**（状态栏/刘海/信号）⇒ ⇒ 告警贴在那儿
/// 永远在跟系统栏抢位置；⇒ ⇒ 底部那一格是**应用自己的**（输入框也在
/// 那边）⇒ ⇒ 停泊区**在布局流里**（不是浮层）⇒ ⇒ 内容被顶上去而不是
/// 被盖住 ⇒ ⇒ **输入框永远点得到**。
///
/// ## ⚠️⚠️ 键盘那一格为什么**不占布局**（2026-12-05 MIX4 真机判决）
///
/// 用户逐字：「拉起键盘输入是有个大黑边」。真机读数（1080×2400，键盘
/// ≈941px、导航条≈226px）：键盘弹起后**输入条与底部导航之间多出一块
/// ≈715px（＝941−226）的纯黑区**。病根是**同一格键盘让位被让了两次**：
/// 此前根部 Column 用 `viewInsets.bottom` 垫底（Expanded 被缩一整格键盘），
/// 而页面里的 Scaffold **也**为同一格让位
/// （`resizeToAvoidBottomInset` 让 K−导航条那一截）⇒ ⇒ 两让的重叠格
/// **谁也不画**（两个 Scaffold 的底色都是透明的）⇒ 一路透到 Flutter
/// 未画的 surface ⇒ 纯黑。
///
/// ⇒ ⇒ 键盘开着时**根部不再让位**（页面 Scaffold 已经让了同一格）：
///     停泊区改成**浮层**（Stack ＋ Positioned 停在键盘上沿）；
///     空停泊区本来就是零高度 ⇒ 不占布局、不挡点击。
/// 键盘没开时照旧走布局流（卡片把内容顶上去，不盖输入框 —— 2026-12-04
/// 那一刀的口径原样保留；那一格导航条内缩没有「双重让位」的对手方）。
class NoticeDock extends StatelessWidget {
  const NoticeDock({super.key, required this.child, this.onNavigate});

  /// 页面内容（上面那一大片）。
  final Widget child;

  /// **出口的注入口**（判据不必真跳路由；缺省走全局 appRouter）。
  final void Function(String route)? onNavigate;

  /// **系统导航栏那一格** —— 停泊区要停在它**之上**。
  ///
  /// ⚠️ **edge-to-edge 下 padding.bottom 常常是 0** ⇒ ⇒ 只看 padding 会
  /// 让告警贴到导航栏底下 ⇒ ⇒ 取物理内缩（viewPadding）。
  /// ⚠️ **键盘顶着 ⇒ ⇒ 卡片要浮在键盘**之上**（见类注释里的真机判决）
  /// —— 这个 getter 只回答「现在该避让的底部内缩是多少」，**布局让位**
  /// 只在键盘没开时发生（键盘开着时页面里的 Scaffold 已经让过同一格）。
  static double bottomInset(BuildContext context) {
    final mq = MediaQuery.of(context);
    if (mq.viewInsets.bottom > 0) return mq.viewInsets.bottom;
    return math.max(mq.padding.bottom, mq.viewPadding.bottom);
  }

  /// 停进这一格的两张卡（「没存上」＋ 语音告警）。
  Widget _cards() {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        // ⚠️ **「没存上」也搬下来了** —— 它与语音告警是同一族毛病
        // （挂在根部最顶上 ⇒ ⇒ 压状态栏）⇒ ⇒ 一并停进这一格。
        const ConfigSaveErrorBanner(),
        VoiceNoticeCard(onNavigate: onNavigate),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final mq = MediaQuery.of(context);
    final keyboardOpen = mq.viewInsets.bottom > 0;

    // ⚠️ 键盘开着 ⇒ 浮层（根部分毫不让 —— 理由见类注释的真机判决）。
    // Positioned 的命中盒就是卡片自己的盒子 ⇒ 空停泊区零高度 ⇒
    // 这一层不挡任何点击；卡片在场时也只有卡片那一块接事件。
    if (keyboardOpen) {
      return Stack(
        children: [
          Positioned.fill(child: child),
          Positioned(
            left: 0,
            right: 0,
            bottom: mq.viewInsets.bottom,
            child: _cards(),
          ),
        ],
      );
    }

    // 键盘没开 ⇒ 布局流（照旧：卡片把内容顶上去，不盖输入框）。
    return Column(
      children: [
        Expanded(child: child),
        Padding(
          padding: EdgeInsets.only(bottom: bottomInset(context)),
          child: _cards(),
        ),
      ],
    );
  }
}
