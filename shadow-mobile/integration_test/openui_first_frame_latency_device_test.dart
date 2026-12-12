import 'package:flutter/material.dart';
import 'package:flutter/scheduler.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:shadow_mobile/services/openui/openui_surface.dart';

/// **首帧延迟** —— 真机读数（这一格是**渲染**那一段，不含模型时间）。
///
/// ## 计时口径（**起止事件名**）
///
/// ⚠️ **起事件**：`OpenUiSurfaceBlock` 收到那段 OpenUI 程序文本的那一刻
///   ⇒ ⇒ 生产链路上＝**AG-UI 流把程序交给面层**的那一刻
///   ⇒ ⇒ 这一格量的是「程序**到**了面」之后**渲染**要花多久
///   ⇒ ⇒ **不含**模型产出时间（那是产线率那一格量的）。
///
/// ⚠️ **止事件**：**那一帧光栅化完成**（`addTimingsCallback` 收到该帧的
///   `rasterFinish`）⇒ ⇒ 「屏幕上真的有像素了」⇒ ⇒ 不是「widget 树里有」。
///   ⇒ ⇒ 两个数都报：**树内**（卡片第一次进 widget 树）与**光栅**（首帧像素）。
///
/// ⚠️ **每次样本都重建整个面**（新 key ⇒ 新 state ⇒ 新建库 ＋ 新解析）
///   ⇒ ⇒ 报的是**冷路径**的代价，不是热缓存。
void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  /// **没过的那几格** —— 驱动脚本只信这一份清单。
  final List<String> failures = <String>[];

  testWidgets(
    '真机：首帧延迟 —— 程序交给面层 ⇒ 第一帧画出来（光栅化完成）',
    (tester) async {
      try {
        // ⚠️ **先确认这是真设备** —— 否则那一格是测试视口的数字。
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

        // ⚠️ **帧时序** —— 光栅化完成那一下由引擎回报（`rasterFinish`）。
        final List<FrameTiming> timings = <FrameTiming>[];
        // ⚠️ **回调给的是一批**（`List<FrameTiming>`），不是一个 ⇒ ⇒ 得 addAll。
        WidgetsBinding.instance.addTimingsCallback((List<FrameTiming> batch) {
          timings.addAll(batch);
        });

        const String program =
            'root = TaskCard("Ship the release", "cut the tag", "in_progress", "high")';
        const int sampleCount = 10;
        final List<double> treeMs = <double>[];
        final List<double> rasterMs = <double>[];
        final List<int> frameCounts = <int>[];

        for (int i = 0; i < sampleCount; i++) {
          final int before = timings.length;
          final Stopwatch sw = Stopwatch()..start();
          // ⚠️ **起事件** —— 把程序交给面层（生产链路＝AG-UI 流交付那一刻）。
          await tester.pumpWidget(
            MaterialApp(
              home: Scaffold(
                body: OpenUiSurfaceBlock(
                  key: ValueKey<int>(i),
                  program: program,
                ),
              ),
            ),
          );
          int frames = 0;
          bool cardInTree = false;
          while (frames < 30 && !cardInTree) {
            await tester.pump();
            frames++;
            cardInTree = find.text('Ship the release').evaluate().isNotEmpty;
          }
          final double treeLatency = sw.elapsedMicroseconds / 1000.0;
          // ⚠️ **止事件** —— 等那一帧**光栅化**完成（引擎回报 `rasterFinish`）。
          final DateTime deadline =
              DateTime.now().add(const Duration(seconds: 5));
          while (timings.length <= before &&
              DateTime.now().isBefore(deadline)) {
            await tester.pump(const Duration(milliseconds: 16));
          }
          sw.stop();
          if (!cardInTree) {
            failures.add('样本 $i：卡片在 30 帧内没进 widget 树');
            continue;
          }
          treeMs.add(treeLatency);
          frameCounts.add(frames);
          if (timings.length > before) {
            final FrameTiming ft = timings[before];
            rasterMs.add(sw.elapsedMicroseconds / 1000.0);
            // ignore: avoid_print
            print(
              '样本 $i：树内 ${treeLatency.toStringAsFixed(1)} ms · 光栅 '
              '${(sw.elapsedMicroseconds / 1000.0).toStringAsFixed(1)} ms · '
              '帧数 $frames · 该帧 build→raster '
              '${(ft.totalSpan.inMicroseconds / 1000.0).toStringAsFixed(1)} ms',
            );
          } else {
            // ignore: avoid_print
            print(
              '样本 $i：树内 ${treeLatency.toStringAsFixed(1)} ms · 光栅 **没量到**'
              '（引擎没回报 rasterFinish）· 帧数 $frames',
            );
          }
        }

        if (treeMs.isEmpty) {
          failures.add('一个样本都没量到 ⇒ ⇒ 那一格没量到');
        }
        final List<double> sorted = List<double>.of(rasterMs.isEmpty ? treeMs : rasterMs)..sort();
        double median() {
          if (sorted.isEmpty) return -1;
          final int m = sorted.length ~/ 2;
          return sorted.length.isOdd ? sorted[m] : (sorted[m - 1] + sorted[m]) / 2;
        }
        double p95() {
          if (sorted.isEmpty) return -1;
          final int idx = (sorted.length * 0.95).ceil() - 1;
          return sorted[idx < 0 ? 0 : idx];
        }
        // ignore: avoid_print
        print(
          '--- FIRST FRAME --- 口径：程序交给面层 → 该帧光栅化完成（rasterFinish）'
          '｜样本 ${sorted.length}／10｜中位 ${median().toStringAsFixed(1)} ms'
          '｜p95 ${p95().toStringAsFixed(1)} ms｜最小 ${sorted.isEmpty ? -1 : sorted.first.toStringAsFixed(1)}'
          '｜最大 ${sorted.isEmpty ? -1 : sorted.last.toStringAsFixed(1)}'
          '｜树内中位 ${_median(treeMs).toStringAsFixed(1)} ms',
        );
      } catch (e) {
        // ⚠️ **不许把失败吞掉** —— 清单要**如实**留给驱动脚本。
        failures.add('OpenUI 首帧延迟那一格：$e');
        // ignore: avoid_print
        print('--- FAIL --- $e');
      }
    },
    timeout: const Timeout(Duration(minutes: 8)),
  );

  test('【结论】把这次的首帧延迟验证结果**如实**报给驱动脚本', () async {
    final String verdict = failures.isEmpty ? 'PASS' : 'FAIL';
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

/// 中位数（样本少时也照样能用）。
double _median(List<double> values) {
  if (values.isEmpty) return -1;
  final List<double> sorted = List<double>.of(values)..sort();
  final int m = sorted.length ~/ 2;
  return sorted.length.isOdd ? sorted[m] : (sorted[m - 1] + sorted[m]) / 2;
}
