import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/widgets/chat/avatar_face.dart';

import 'test_helper.dart';

/// 「影」的那张脸（移动端）的判据。
///
/// ⚠️ 为什么**单独一个文件**（不并进 `chat_screen_home_test.dart`）：
/// ⇒ ⇒ 那一族要经 `app_router.dart` ⇒ ⇒ 而 `map_screen.dart` 正在兄弟的
/// ⇒ ⇒ 在飞面上（`mapPage*` 键连 arb 都还没写）⇒ ⇒ 整族此刻**加载不了**。
/// ⇒ ⇒ 这一族**不碰路由** ⇒ ⇒ 今天就能拿到读数（不拿兄弟的红当借口）。
///
/// ⚠️ 钉的是**两件事**：
/// ❶ 默认那张脸的路径**逐字**是投影产物（改了投影路径就红）；
/// ❷ 「用户自定义形象」的接缝**真的能换图**（不是写死的图片）。
void main() {
  testSetup();

  testWidgets('默认那张脸就是投影产物（路径逐字对得上生成器）', (tester) async {
    await tester.pumpWidget(
      const MaterialApp(home: Scaffold(body: AvatarFace())),
    );

    final image = tester.widget<Image>(find.byType(Image));
    expect(image.image, isA<AssetImage>());
    expect((image.image as AssetImage).assetName, AvatarFace.assetPath);
    expect(AvatarFace.assetPath, 'assets/brand/shadow-avatar.png');
  });

  testWidgets('给了自定义形象 ⇒ 用自定义的那张（接缝是通的）', (tester) async {
    await tester.pumpWidget(
      const MaterialApp(
        home: Scaffold(body: AvatarFace(filePath: '/data/user/0/shadow/my-face.png')),
      ),
    );

    final image = tester.widget<Image>(find.byType(Image));
    expect(image.image, isA<FileImage>());
  });

  testWidgets('直径按 size 给（那一格就是「一枚小的」）', (tester) async {
    await tester.pumpWidget(
      const MaterialApp(home: Scaffold(body: AvatarFace(size: 40))),
    );

    final image = tester.widget<Image>(find.byType(Image));
    expect(image.width, 40);
    expect(image.height, 40);
  });

  testWidgets('读屏念出来的是那一句（Semantics image ＋ label）', (tester) async {
    await tester.pumpWidget(
      const MaterialApp(home: Scaffold(body: AvatarFace(label: '影'))),
    );

    final semantics = tester.getSemantics(find.byType(AvatarFace));
    expect(semantics.label, '影');
    expect(semantics.hasFlag(SemanticsFlag.isImage), isTrue);
  });
}
