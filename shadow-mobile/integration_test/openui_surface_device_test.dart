import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:shadow_mobile/services/openui/openui_surface.dart';

/// **真机读数** —— 一段 OpenUI Lang 程序 ⇒ **真机屏幕上**画出来那块面。
///
/// ⚠️ **这一格为什么单独立一条** —— 进程内 widget 测试跑在 **800×600／dpr 1.0**
///   的测试视口里 ⇒ ⇒ 「面在真机屏幕上**画出来了**」那一格（真字体／真像素／
///   真分辨率）**没被量过** ⇒ ⇒ 而这一刀刚把**判定挪到协议层**
///   （`lib/services/openui/openui_protocol.dart`）⇒ ⇒ 「协议层说画不出来」
///   这一格也只有在**真机**上量一次才算数。
///
/// ⚠️ **画的是生产那一块面** —— 用 `OpenUiSurfaceBlock`（真机上的真组件树，
///   真 builder）⇒ ⇒ 不是另写一份 demo ⇒ ⇒ 测的就是 App 里那一条路。
///
/// ⚠️ **两格** —— ❶ 显式 `root =` ⇒ ⇒ 真的画出 TaskCard（标题／描述／优先级）；
///   ❷ **没有 `root =`**（社区 session 会**回退**到第一条值语句）⇒ ⇒ 协议层
///   **按官方语义否掉** ⇒ ⇒ 界面**如实说画不出来** ⇒ ⇒ **不画那张来路不明的卡**。
///
/// ⚠️ **结论要自己报给驱动脚本** —— 官方的 `flutter drive` 驱动**看不见**普通
///   `test()` 的失败 ⇒ ⇒ 这里把结论写进 `reportData['shadow_verdict']`
///   ⇒ ⇒ 主机侧驱动据此判退出码 ⇒ ⇒ **退出码即结论**（与 A2UI 那族同款纪律）。
void main() {
  final binding = IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  /// **没过的那几格** —— 驱动脚本只信这一份清单。
  final List<String> failures = <String>[];

  testWidgets(
    '真机：一段 OpenUI Lang 程序 ⇒ TaskCard 在真机屏幕上画出来了；没有 root ⇒ ⇒ 协议层拒画（界面如实说画不出来）',
    (tester) async {
      try {
        // ⚠️ **先确认这是真设备** —— 进程内测试的视口是 800×600／dpr 1.0
        // ⇒ ⇒ 真机那几格（像素宽／dpr）必须**不是**那个 ⇒ ⇒ 否则
        // 「真机读数」这句话是假的。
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
        // ⚠️ **屏幕尺寸要打印出来** —— 读数要能被别人核。
        // ignore: avoid_print
        print(
          '真机读数：物理尺寸 ${view.physicalSize.width}×${view.physicalSize.height}'
          ' · dpr ${view.devicePixelRatio}',
        );

        // ── ❶ 显式 root ⇒ ⇒ 真的画出来 ─────────────────────────────
        await tester.pumpWidget(
          const MaterialApp(
            home: Scaffold(
              body: OpenUiSurfaceBlock(
                program: 'root = TaskCard("Ship the release", "cut the tag", '
                    '"in_progress", "high")',
              ),
            ),
          ),
        );
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 300));

        expect(
          find.text('Ship the release'),
          findsOneWidget,
          reason: '任务标题没出现在**真机屏幕**上 ⇒ ⇒ TaskCard 没解析出来',
        );
        expect(
          find.text('cut the tag'),
          findsOneWidget,
          reason: '任务描述没出现在**真机屏幕**上 ⇒ ⇒ TaskCard 没解析出来',
        );
        expect(
          find.text('HIGH'),
          findsOneWidget,
          reason: '优先级没出现在**真机屏幕**上 ⇒ ⇒ TaskCard 没解析出来',
        );
        expect(
          find.text('这段不是一段能画的 OpenUI 程序'),
          findsNothing,
          reason: '这一段**画得出来** ⇒ ⇒ 不该出现「画不出来」那一句',
        );

        // 📸 **证据** —— 真机像素截图（**不是**判据 ⇒ ⇒ 失败不许把判据一起判红）。
        try {
          await binding.convertFlutterSurfaceToImage();
          await tester.pump();
          final List<int> shotBytes =
              await binding.takeScreenshot('openui_surface');
          // ignore: avoid_print
          print('真机截图：openui_surface 已取（${shotBytes.length} 字节）');
        } catch (e) {
          // ignore: avoid_print
          print('真机截图没取到（不影响判据）：$e');
        }

        // ── ❷ 没有 root ⇒ ⇒ 协议层拒画（不画那张来路不明的卡）────────
        await tester.pumpWidget(
          const MaterialApp(
            home: Scaffold(
              body: OpenUiSurfaceBlock(
                program: 'orphan = TaskCard("O", null, "pending", "low")',
              ),
            ),
          ),
        );
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 300));

        expect(
          find.text('这段不是一段能画的 OpenUI 程序'),
          findsOneWidget,
          reason: '没有 root ⇒ ⇒ 协议层按官方语义**拒画** ⇒ ⇒ 界面必须'
              '**如实说画不出来** ⇒ ⇒ 不许画出那张回退出来的卡',
        );
        expect(
          find.text('O'),
          findsNothing,
          reason: '回退出来的那张卡**不许上屏**（它不是模型点名的那棵）',
        );
      } catch (e) {
        // ⚠️ **不许把失败吞掉** —— 清单要**如实**留给驱动脚本。
        failures.add('OpenUI 真机那一格：$e');
        // ignore: avoid_print
        print('--- FAIL --- $e');
      }
    },
    timeout: const Timeout(Duration(minutes: 4)),
  );

  test('【结论】把这次的真机验证结果**如实**报给驱动脚本', () async {
    // ⚠️⚠️ **这条是给驱动脚本看的** —— 它**看不见**上面那条普通用例的失败
    // ⇒ ⇒ 只看我们**自己报的**结论 ⇒ ⇒ 所以这里必须**如实**写
    // ⇒ ⇒ 一条都没过 ⇒ ⇒ 就写 FAIL ⇒ ⇒ 驱动据此退出码非 0。
    final String verdict = failures.isEmpty ? 'PASS' : 'FAIL';
    // ⚠️⚠️ **不许整个覆盖 reportData** —— 截图那一批（screenshots）
    //    **也在里面** ⇒ ⇒ 覆盖掉 ⇒ ⇒ 主机侧驱动拿不到像素 ⇒ ⇒
    //    证据带不回来 ⇒ ⇒ **合并**，只把自己的两格写进去。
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