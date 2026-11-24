import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/video_frame_collector.dart';

/// **采集器那三条存量债**的判据（2026-11-18 这一刀）——
///
/// 承 影仓 U+37AC 条 ⑤❷「移动端那条 1 Hz 取样器有三条债」的逐字取证：
/// ❶ **完全不申请相机权限** ⇒ 未授权机上异常被 `catch` **吞掉** ⇒
///    **失败长得像成功**；❷ 抓的是 JPEG **文件**（不对外供帧）；
/// ❸ `_currentCameraIndex = 0; // Start with front camera` 那个 0 是
///    **枚举顺序里的第 0 个**，**不是**「前置镜头」⇒ ⇒ **注释在骗人**。
///
/// ⚠️ **判据钉「形状」不钉「运行」**（相机在单测里造不出来）⇒ ⇒
/// 这里读**源码** ⇒ ⇒ 拆掉任何一格 ⇒ ⇒ 立刻红。
void main() {
  final String src = File(
    'lib/services/video_frame_collector.dart',
  ).readAsStringSync();

  test('❶ 相机权限必须**真申请**（声明 ≠ 授予）', () {
    expect(
      src.contains('Permission.camera.request()'),
      isTrue,
      reason: '必须运行期真申请相机权限（缺 `Permission.camera.request()`）',
    );
    expect(
      src.contains('VideoCollectorOpenStatus.permissionDenied'),
      isTrue,
      reason: '权限被拒要**分档**说出来（不许静默 false）',
    );
  });

  test('❸ 「前置」必须**按镜头方向**挑（不许靠索引 0）', () {
    expect(
      src.contains('_pickIndex(CameraLensDirection.front)'),
      isTrue,
      reason: '默认镜头必须按方向挑（缺 `_pickIndex(CameraLensDirection.front)`）',
    );
    // ⚠️ **判词要能跨行**（自检/真变异都提醒过这一族）：`isMirrored` 那一行
    // 是**折行**写的（`lensDirection ==` 换行 `CameraLensDirection.front`）
    // ⇒ ⇒ 判「**同一行**含两个词」⇒ ⇒ 永远匹配不到 ⇒ ⇒ 判据恒绿
    // ⇒ ⇒ 改成「**这一段**里两个词都在」⇒ ⇒ 拆开任一处就红。
    final int mirroredAt = src.indexOf('bool get isMirrored');
    expect(mirroredAt, isNot(-1), reason: '`isMirrored` 得在');
    final String mirroredBlock =
        src.substring(mirroredAt, mirroredAt + 320);
    expect(
      mirroredBlock.contains('lensDirection') &&
          mirroredBlock.contains('CameraLensDirection.front'),
      isTrue,
      reason: '`isMirrored` 必须**真的**看镜头方向（索引 0 ≠ 前置）',
    );
    // ⚠️ **那条骗人的注释不许回来**。
    expect(
      src.contains('// Start with front camera'),
      isFalse,
      reason: '「索引 0 就是前置」那句注释是骗人的 ⇒ ⇒ 不许回来',
    );
  });

  test('❷ 抓帧失败要出声（不许空 catch）', () {
    expect(
      src.contains('抓帧失败'),
      isTrue,
      reason: '抓帧失败必须**出声**（空 catch ⇒ 失败长得像成功）',
    );
  });

  test('开关相机要**分档**（权限被拒 ≠ 没摄像头 ≠ 初始化失败）', () {
    final String provider = File(
      'lib/providers/conversation_mode_provider.dart',
    ).readAsStringSync();
    expect(
      provider.contains('VideoCollectorOpenStatus'),
      isTrue,
      reason: '开关相机那一格必须分档（不许只回 bool）',
    );
    expect(
      provider.contains('cameraPermissionDenied'),
      isTrue,
      reason: '权限被拒要把**真话**给用户（i18n 键）',
    );
  });
}
