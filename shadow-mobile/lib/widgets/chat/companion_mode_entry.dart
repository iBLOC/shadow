import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../providers/chat_provider.dart';
import '../../providers/conversation_mode_provider.dart';
import '../../theme/app_colors.dart';
import 'avatar_face.dart';
import 'companion_mode_exit.dart';

/// **陪伴模式的入口** —— 聊天页右上角那一枚**头像**。
///
/// ## 它为什么是「头像」而不是「电话」（2026-12-13 用户逐字）
///
/// > 「我觉得移动端可以用头像图标代替右上角的电话图标作为陪伴模式的logo
/// > 陪伴模式的页面还需要分析 优化」
///
/// ⚠️ 以前这里是 `Icons.phone` ⇒ ⇒ 它说的是「打电话」⇒ ⇒ 而这一枚钮真正
/// 做的事是**把输入框换成陪伴回路**（麦克风常开、VAD 切句、多轮自动续听）
/// ⇒ ⇒ **图标说的话与它做的事对不上** ⇒ ⇒ 换一枚说得上话的头像。
///
/// ## 「长对话」与「陪伴模式」是**同一个形态的两套叫法** ⇒ ⇒ 旧路径没被删
///
/// ⚠️ 仓内 `providers/companion_loop_provider.dart` **早就**这么定义：长对话态
/// 里麦克风**常开** ⇒ ⇒ 「这才是『陪伴』」⇒ ⇒ 本刀只把**界面上的叫法**统一
/// 到「陪伴模式」⇒ ⇒ **旧路径原样可达**：同一枚钮、同一套行为（进／出陪伴）
/// ⇒ ⇒ 长对话条上那个键盘退出钮也还在。
///
/// ## 头像**复用仓内已有的那张脸**（不新造资源、不引第三方依赖）
///
/// ⇒ ⇒ `widgets/chat/avatar_face.dart` 的 `AvatarFace`（投影产物
/// `assets/brand/shadow-avatar.png`）⇒ ⇒ 陪伴对象就是「影子」⇒ ⇒ 用它
/// 自己的脸当 logo，语义最准。
class CompanionModeEntry extends ConsumerWidget {
  const CompanionModeEntry({super.key});

  /// **判据用的锚点** —— 这一枚钮**不是** `Icon`（是品牌脸图）⇒ ⇒ 按图标
  /// 找它是**找不着的** ⇒ ⇒ 给一枚稳定的 Key，判据按它定位。
  static const Key entryKey = Key('companion-mode-entry');

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context)!;
    final convNotifier = ref.read(conversationModeProvider.notifier);
    final chatNotifier = ref.read(chatProvider.notifier);
    // ⚠️ **态要从 state 里 watch** ⇒ ⇒ 长对话开着／关着时这一格**自己会重建**
    // ⇒ ⇒ 「开着」与「关着」不许长一个样（失败长得像成功那一族）。
    final on = ref.watch(
      conversationModeProvider.select(
        (s) => s.mode == ConversationMode.conversation,
      ),
    );

    // ⚠️ **读屏念出来的那一句** —— 开着 ⇒ ⇒「结束陪伴模式」；关着 ⇒ ⇒
    // 「陪伴模式」⇒ ⇒ **不许**是无标签的纯图标。
    final label = on ? l10n.companionModeEnd : l10n.companionMode;

    // ⚠️ **合并成一个语义节点** —— IconButton 自己会造一个**带 tap 动作**的
    // ⇒ ⇒ 节点（`_GestureSemantics` 是 container）⇒ ⇒ 外面这一层的 label
    // ⇒ ⇒ 落在**另一个**节点上 ⇒ ⇒ 读屏点到按钮时**念不出来**⇒ ⇒
    // ⇒ ⇒ `MergeSemantics` 把整棵子树并成**一个**节点
    // ⇒ ⇒ 「陪伴模式 ＋ 按钮 ＋ 可点」三件事在**同一句**里。
    return MergeSemantics(
      child: Tooltip(
        message: label,
        // ⚠️ **语义标签只给一处** —— 下面那一层已经带了 label ⇒ ⇒ 而 Flutter
        // ⇒ ⇒ 把 tooltip 落成 `semanticsTooltip` ⇒ ⇒ 两处都在 ⇒ ⇒ 读屏念两遍。
        excludeFromSemantics: true,
        child: Semantics(
          button: true,
          enabled: true,
          label: label,
          child: IconButton(
            // ⚠️ **判据用的锚点** —— 这一枚钮**不是** `Icon`（是品牌脸图）
            // ⇒ ⇒ 按图标找它是**找不着的** ⇒ ⇒ 给一枚稳定的 Key。
            key: CompanionModeEntry.entryKey,
            // ⚠️ **IconButton 把图标钉死在 24×24**（它自己 `SizedBox.square`）
            // ⇒ ⇒ 脸那一枚是 34 ⇒ ⇒ 显式把 iconSize 提上去 ⇒ ⇒ 不然被裁一截。
            iconSize: CompanionModeFace.outerSize,
            // ⚠️ **tooltip 由外面那个给** ⇒ ⇒ 这里**不许**再给一份。
            tooltip: null,
            onPressed: () async {
              if (on) {
                // ⚠️ **退出陪伴** ⇒ ⇒ 换回打字输入框 ⇒ ⇒ 对话内容**留在原处**
                // ⇒ ⇒ 那一轮要是还在飞，它**照样跑完**（回复照样落进消息流）。
                // ⇒ ⇒ **走那一份**（失败说真话、异常不外泄、且**一定**翻回
                // ⇒ ⇒ 打字态 ⇒ ⇒ 不许把人卡在陪伴模式里）。
                await exitCompanionMode(ref);
                return;
              }
              // ⚠️ **进陪伴** —— 问候那一句**照旧**（它是这一枚钮的既有行为，
              // 不在这一刀的口径反转范围里）。
              chatNotifier.sendGreeting();
              await convNotifier.startConversationMode();
            },
            icon: ExcludeSemantics(
              // ⚠️ 脸**只是图标** ⇒ ⇒ 语义**由外面那一层**给 ⇒ ⇒ 这里不許它再
              // ⇒ ⇒ 自带一份（读屏会念两遍）。
              child: CompanionModeFace(active: on),
            ),
          ),
        ),
      ),
    );
  }
}

/// **陪伴模式的那张脸** —— 右上角这一枚。
///
/// ⚠️ **开着才有环** ⇒ ⇒ 关着的时候环是**透明**的 ⇒ ⇒ 几何**不变**
/// ⇒ ⇒ 进出陪伴模式时按钮**不跳位**（视觉抖动＝像坏了）。
class CompanionModeFace extends StatelessWidget {
  const CompanionModeFace({super.key, required this.active});

  /// **陪伴模式开着没**。
  final bool active;

  /// 脸本身的直径。
  static const double faceSize = 26;

  /// **外框尺寸**（脸 ＋ 环 ＋ 内边距）—— `IconButton` 的 `iconSize` 用它
  /// ⇒ ⇒ 否则 IconButton 会把它按 24×24 裁掉一截。
  static const double outerSize = faceSize + 8;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: outerSize,
      height: outerSize,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        border: Border.all(
          color: active ? AppColors.primary : Colors.transparent,
          width: 2,
        ),
      ),
      padding: const EdgeInsets.all(2),
      child: AvatarFace(size: faceSize),
    );
  }
}
