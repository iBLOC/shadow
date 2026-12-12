import 'package:a2ui_core/a2ui_core.dart';
import 'package:a2ui_flutter/a2ui_flutter.dart';
import 'package:a2ui_flutter/basic_catalog.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:shadow_mobile/services/a2ui/shadow_catalog.dart';

import '../test/support/a2ui_fixture.dart';

/// **真机读数** —— **组件级目录键**那条路，在**真设备**上量一次。
///
/// ⚠️ **这一格为什么单独立一条** —— 官方 A2UI SDK 0.8.0 起，v1.0 的四个
///    mixin 键（`@catalogId`／`@metadata`／`@accessibility`／`@checks`）
///    **被认可**，而**裸** `catalogId` 走**双读回落**（官方源码
///    `_normalizeV1Component` 里的 legacy fallback，官方自己写着
///    `TODO(#4082)` **待删**）⇒ ⇒ 端脑
///    （`telencephalon/src/a2a/a2ui_v1.rs`）今天写的**仍是裸**那个。
///
/// ⚠️ **进程内 widget 测试证不了的那一格** —— 「面在真机屏幕上**画出来了**」
///    ⇒ ⇒ 真设备有**状态栏内缩／刘海／不同分辨率／真字体**
///    ⇒ ⇒ 那一格只有在真机屏幕上量出来才算数（与
///    `voice_notice_device_test.dart` 同一条纪律）。
///
/// ⚠️ **这一条走的是「组件级」那把键** —— 通知面
///    （`voice_notice_device_test.dart`）走的是**面级**目录（官方基础目录）
///    ⇒ ⇒ 它**不覆盖**组件级覆盖 ⇒ ⇒ 端脑真正在用的那条路
///    （`component.insert("catalogId", ...)`）**今天没有任何真机读数**
///    ⇒ ⇒ 这一条补的就是它。
///
/// ⚠️ **喂进去的字节从哪来** —— 端脑那份形状在**跨端仓**的
///    `fixtures/a2ui/tasks_surface.json`（端脑自己的 Rust 测试断言它的产出
///    **逐字**等于那份）⇒ ⇒ 设备上**读不到**仓内文件 ⇒ ⇒ 这里用移动端
///    **现拼**的那份（`conformantTasksMessage()`）⇒ ⇒ 而
///    「现拼的那份 ≡ 跨端仓那份」由**进程内**那条判据钉
///    （`test/widget/a2ui_contract_test.dart` 的
///    「移动端现拼的 ≡ 跨端仓共享 fixture」）。
///
/// ⚠️ **结论要**自己报**给驱动脚本** —— 官方的 `flutter drive` 驱动
///    **看不见**普通 `test()` 的失败 ⇒ ⇒ 这里把结论写进
///    `reportData['shadow_verdict']` ⇒ ⇒ 主机侧驱动据此判退出码
///    ⇒ ⇒ **退出码即结论**（与 `test_driver/a11y_mobile_use_test.dart`
///    同款纪律）。
void main() {
  final binding = IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  /// **没过的那几格** —— 驱动脚本只信这一份清单。
  final List<String> failures = <String>[];

  /// 官方 SDK 的处理器 —— **两个目录都要注册**（标准组件走官方基础目录，
  /// 两个业务组件走自建目录）⇒ ⇒ v1.0 的「一个面里混多个目录」靠的就是它。
  MessageProcessor<ComponentImplementation> newProcessor() {
    return MessageProcessor<ComponentImplementation>(
      catalogs: <Catalog<ComponentImplementation, FunctionImplementation>>[
        basicCatalog(),
        shadowCatalog(),
      ],
      defaultVersion: A2uiProtocolVersion.v1_0,
      // ⚠️ 一条坏消息不许把整批带崩 ⇒ 只报不抛（错误走 onError）。
      reportErrorsOnly: true,
    );
  }

  testWidgets(
    '真机：端脑今天真发的形状（组件级**裸** `catalogId`）⇒ TaskCard 在真机屏幕上**画出来了**',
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

        final processor = newProcessor();
        final errors = <A2uiRendererError>[];
        processor.model.onError.subscribe(errors.add);

        // ⚠️ **端脑今天真发的那份形状** —— 组件级**裸** `catalogId`。
        processor.processMessages(<Map<String, Object?>>[
          conformantTasksMessage(),
        ]);
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 200));

        expect(
          errors,
          isEmpty,
          reason: '共享 fixture 喂进官方 SDK 必须**一次就过**：'
              '${errors.map((e) => e.message).join(' | ')}',
        );

        final surface = processor.model.getSurface('shadow.tasks');
        expect(surface, isNotNull, reason: '共享 fixture 必须真的建出面来');

        // ❗ **组件级那把键必须真的把组件指向自建目录** ——
        //    裸写法若哪天不被认 ⇒ ⇒ 它会**静默**落回面的默认目录
        //    ⇒ ⇒ TaskCard 画不出来（失败长得像成功）。
        final byType = <String, ComponentModel>{
          for (final c in surface!.componentsModel.all) c.type: c,
        };
        expect(
          byType['TaskCard']?.catalog,
          shadowCatalogId,
          reason: '组件级目录指针必须指向**自建目录**（裸写法今天仍被认）',
        );
        expect(
          byType['Column']?.catalog,
          isNull,
          reason: '标准组件走**面的默认目录**（不点自己的目录）',
        );

        // ✅ **真的上屏** —— 真机上的真字体、真像素。
        await tester.pumpWidget(
          MaterialApp(home: Scaffold(body: A2uiSurface(surface: surface))),
        );
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 200));

        expect(
          find.text('写周报'),
          findsOneWidget,
          reason: '任务标题没出现在**真机屏幕**上 ⇒ ⇒ TaskCard 没解析出来',
        );
        expect(
          find.text('本周进展汇总'),
          findsOneWidget,
          reason: '任务描述没出现在**真机屏幕**上 ⇒ ⇒ TaskCard 没解析出来',
        );
        expect(
          find.text('HIGH'),
          findsOneWidget,
          reason: '优先级没出现在**真机屏幕**上 ⇒ ⇒ TaskCard 没解析出来',
        );
        expect(
          find.byType(Card),
          findsOneWidget,
          reason: 'TaskCard 应该渲染成一张卡片',
        );

        // 📸 **证据** —— 真机像素截图（**不是**判据 ⇒ ⇒ 失败不许把判据一起判红）。
        try {
          await binding.convertFlutterSurfaceToImage();
          await tester.pump();
          // ⚠️ **公开入口会返回 PNG 字节**，而且**顺手把它塞进**
          //    `reportData['screenshots']` ⇒ ⇒ 主机侧驱动据此落盘
          //    ⇒ ⇒ 像素证据才带得回 host。
          final List<int> shotBytes =
              await binding.takeScreenshot('a2ui_component_catalog');
          // ignore: avoid_print
          print('真机截图：a2ui_component_catalog 已取（${shotBytes.length} 字节）');
        } catch (e) {
          // ignore: avoid_print
          print('真机截图没取到（不影响判据）：$e');
        }

        processor.dispose();
      } catch (e) {
        // ⚠️ **不许把失败吞掉** —— 清单要**如实**留给驱动脚本。
        failures.add('组件级目录键那格：$e');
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
    // ⚠️⚠️ **不许整个覆盖 `reportData`** —— 截图那一批（`screenshots`）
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
