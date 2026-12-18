import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:shadow_mobile/services/openui/openui_surface.dart';

/// **真机读数** —— `AgentStatusIndicator` 那一枚在**真机屏幕**上的形状。
///
/// ⚠️ **这一格量的是「手机上那条回复看着是坏的」** —— 修前：边框半径用了
/// pill（9999）⇒ ⇒ Flutter 把它按比例缩到短边的一半 ⇒ ⇒ 边框成大椭圆
/// ⇒ ⇒ 边线**横穿正文**（真机存档：captures/openui-empty-board/
/// 02-after-no-empty-board.png —— 那张里的椭圆就是这一刀的病征）。
///
/// ⚠️ **画的是生产那一块面** —— `OpenUiSurfaceBlock`（真机上的真组件树、真
/// builder）⇒ ⇒ 不是另写一份 demo ⇒ ⇒ 测的就是 App 里那一条路。
///
/// ⚠️ **宽度照抄 App 里那一列的形状** —— 对话列是 `Row` ＋ `Expanded` ＋ 40px
/// 让位（lib/widgets/chat/local_chat_view.dart）⇒ ⇒ 这里照抄 ⇒ ⇒ 真机宽度上
/// 正文**真的会换行** ⇒ ⇒ pill 半径那一格才会露馅。
void main() {
  final binding = IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  /// **没过的那几格** —— 驱动脚本只信这一份清单。
  final List<String> failures = <String>[];

  testWidgets(
    '真机：多行正文的 AgentStatusIndicator ⇒ 边框是正常圆角卡（不是大椭圆），正文不被边线穿过，名字与正文分两行',
    (tester) async {
      try {
        // ⚠️ **先确认这是真设备** —— 进程内 widget 测试跑在 800×600／dpr 1.0
        // ⇒ ⇒ 真机那几格（像素宽／dpr）必须**不是**那个。
        final view = tester.view;
        expect(
          view.physicalSize.width,
          greaterThanOrEqualTo(1080),
          reason: '这不该是测试视口（800 宽）⇒ ⇒ 若红了 ⇒ ⇒ 这一格不是真机读数',
        );
        expect(
          view.devicePixelRatio,
          greaterThanOrEqualTo(2.0),
          reason: '真机的 dpr ≥ 2 ⇒ ⇒ 测试视口是 1.0',
        );
        // ignore: avoid_print
        print(
          '真机读数：物理尺寸 ${view.physicalSize.width}×${view.physicalSize.height}'
          ' · dpr ${view.devicePixelRatio}',
        );

        await tester.pumpWidget(
          const MaterialApp(home: Scaffold(body: _ChatColumn())),
        );
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 300));

        // 📸 **证据先取** —— 真机像素截图（**不是**判据 ⇒ ⇒ 失败不许把判据一起判红）。
        //
        // ⚠️ **为什么排在判据前面** —— 2026-12-18 实测踩到：判据先红 ⇒ ⇒ 抛异常
        // ⇒ ⇒ 截图那一段**根本没跑到** ⇒ ⇒ 那一轮**只剩一句报错**、**没有像素**
        // ⇒ ⇒ 「红成什么样」看不见 ⇒ ⇒ 证据必须**先**取，判据再判。
        try {
          await binding.convertFlutterSurfaceToImage();
          await tester.pump();
          final List<int> shotBytes =
              await binding.takeScreenshot('openui_agent_status');
          // ignore: avoid_print
          print('真机截图：openui_agent_status 已取（${shotBytes.length} 字节）');
        } catch (e) {
          // ignore: avoid_print
          print('真机截图没取到（不影响判据）：$e');
        }

        final messageText = find.text('- $_longMessage');
        expect(messageText, findsOneWidget, reason: '正文没出现在**真机屏幕**上');
        expect(
          find.text('Your AI Shadow'),
          findsOneWidget,
          reason: '名字没出现在**真机屏幕**上',
        );
        // ⚠️ **不许有溢出** —— 横向溢出在 debug 里会抛异常。
        expect(tester.takeException(), isNull, reason: '真机上抛了异常');

        // 画边框那个盒子（Container ⇒ 边框画在它身上）。
        final containerFinder =
            find.ancestor(of: messageText, matching: find.byType(Container)).first;
        final container = tester.widget<Container>(containerFinder);
        final decoration = container.decoration as BoxDecoration;
        final box = tester.renderObject<RenderBox>(containerFinder);
        final boxRect = box.localToGlobal(Offset.zero) & box.size;
        final textBox = tester.renderObject<RenderBox>(messageText);
        final textRect = textBox.localToGlobal(Offset.zero) & textBox.size;
        expect(
          boxRect.contains(textRect.topLeft),
          isTrue,
          reason: '正文不在那个带边框的盒子里 ⇒ ⇒ 取错盒子了',
        );

        // ❶ **边框不许是大椭圆（胶囊）** —— 有效半径必须**小于**短边的一半。
        //    修前：pill（9999）⇒ ⇒ Flutter 把它缩成 height/2 ⇒ ⇒ 恰好相等
        //    ⇒ ⇒ 这一格红。
        final requested =
            decoration.borderRadius?.resolve(TextDirection.ltr).topLeft.x ?? 0;
        final radius = _effectiveRadius(requested, boxRect);
        expect(
          radius,
          lessThan(boxRect.height / 2),
          reason: '边框的有效半径等于短边的一半 ⇒ ⇒ 那是胶囊（大椭圆）'
              '⇒ ⇒ 边线会横穿正文',
        );
        expect(radius, greaterThan(0), reason: '这一枚没有圆角 ⇒ ⇒ 与 TaskCard 不同档');

        // ❷ **正文必须落在圆角矩形的内侧**（上下两条边都查）。
        expect(
          _shapeLeftAt(boxRect, radius, textRect.top),
          lessThanOrEqualTo(textRect.left),
          reason: '正文的上边那一行跑出边框了',
        );
        expect(
          _shapeRightAt(boxRect, radius, textRect.top),
          greaterThanOrEqualTo(textRect.right),
          reason: '正文的上边那一行跑出边框了',
        );
        expect(
          _shapeLeftAt(boxRect, radius, textRect.bottom),
          lessThanOrEqualTo(textRect.left),
          reason: '正文的下边那一行跑出边框了',
        );
        expect(
          _shapeRightAt(boxRect, radius, textRect.bottom),
          greaterThanOrEqualTo(textRect.right),
          reason: '正文的下边那一行跑出边框了',
        );

        // ❸ **名字与正文分两行**（名字是芯片，正文在它下面一段）。
        final name = tester.getTopLeft(find.text('Your AI Shadow'));
        final body = tester.getTopLeft(messageText);
        expect(
          name.dy,
          lessThan(body.dy),
          reason: '名字与正文又跑到同一行去了 ⇒ ⇒ 那一格会再次溢出',
        );

      } catch (e) {
        // ⚠️ **不许把失败吞掉** —— 清单要**如实**留给驱动脚本。
        failures.add('AgentStatusIndicator 真机那一格：$e');
        // ignore: avoid_print
        print('--- FAIL --- $e');
      }
    },
    timeout: const Timeout(Duration(minutes: 4)),
  );

  test('【结论】把这次的真机验证结果**如实**报给驱动脚本', () async {
    final String verdict = failures.isEmpty ? 'PASS' : 'FAIL';
    // ⚠️⚠️ **不许整个覆盖 reportData** —— 截图那一批（screenshots）也在里面
    // ⇒ ⇒ 覆盖掉 ⇒ ⇒ 主机侧驱动拿不到像素 ⇒ ⇒ 证据带不回来 ⇒ ⇒ **合并**。
    final Map<String, dynamic> report = <String, dynamic>{
      ...?IntegrationTestWidgetsFlutterBinding.instance.reportData,
      'shadow_verdict': verdict,
      'shadow_failures': failures,
    };
    IntegrationTestWidgetsFlutterBinding.instance.reportData = report;
    // ignore: avoid_print
    print('--- VERDICT --- $verdict failures=$failures');
    expect(failures, isEmpty, reason: '有检查没过：${failures.join(' | ')}');
  });
}

/// **对话列的形状** —— 照抄 App 里那一条（lib/widgets/chat/local_chat_view.dart）：
/// `Row` ＋ `Expanded`（面）＋ 40px 让位 ⇒ ⇒ 真机宽度上正文**真的会换行**。
class _ChatColumn extends StatelessWidget {
  const _ChatColumn();

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 24),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Expanded(child: OpenUiSurfaceBlock(program: _program)),
          const SizedBox(width: 40),
        ],
      ),
    );
  }
}

/// **那段真机上真的出现过的话** —— 修前它把气泡撑成一个横穿正文的大椭圆。
const String _longMessage =
    'I am a task coordinator: I can call skills, MCP tools, the task system '
    'and long-term memory, so I can handle everyday things for you. '
    'Give me any name you like and I will keep working with it.';

/// **那一段 OpenUI Lang 程序** —— 与 App 里收到的那一段**同形**。
const String _program =
    'root = AgentStatusIndicator("Your AI Shadow", "idle", "$_longMessage")';

/// Flutter 把圆角半径按比例缩到装得下 ⇒ ⇒ 判据得按**缩过之后**的半径算。
double _effectiveRadius(double requested, Rect rect) {
  final limit = math.min(rect.height / 2, rect.width / 2);
  return math.min(requested, limit);
}

/// 圆角矩形在高度 `y` 那一行的左边界。
double _shapeLeftAt(Rect rect, double radius, double y) {
  final dy = rect.top + radius - y;
  if (dy <= 0 || dy >= radius) return rect.left;
  final inset = radius - math.sqrt(math.max(0, radius * radius - dy * dy));
  return rect.left + inset;
}

/// 圆角矩形在高度 `y` 那一行的右边界。
double _shapeRightAt(Rect rect, double radius, double y) {
  final dy = rect.top + radius - y;
  if (dy <= 0 || dy >= radius) return rect.right;
  final inset = radius - math.sqrt(math.max(0, radius * radius - dy * dy));
  return rect.right - inset;
}
