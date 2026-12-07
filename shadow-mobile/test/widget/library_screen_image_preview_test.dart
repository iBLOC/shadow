import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart' as http_testing;

import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/screens/library_screen.dart';
import 'package:shadow_mobile/services/documents/documents_client.dart';
import 'package:shadow_mobile/services/prefrontal_client.dart';
import 'package:shadow_mobile/widgets/chat/media_preview.dart';

/// **资料库里的图片点一下 ⇒ 只预览一次**（2026-12-04 用户逐字：
/// 「资料库中的图片点击可以预览两次」）。
///
/// ⚠️ **病根是「两张皮」**：这一页原先自己写了一个 `showDialog` 的全屏框，
/// 框里又塞了 `LongPressImage` ⇒ ⇒ 而 `LongPressImage` 的**单击 ⇒ 再开
/// 一层**预览 ⇒ ⇒ 点一下看两层、关掉一层又露出下一层。
/// ⇒ ⇒ 治法＝**只走共享那一层**（`openImagePreview` ⇒ 对话里也是它）。
///
/// 钉三格（少一格都不算钉住）：
/// ❶ **点一下只开一层** —— 预览页恰好一张，且**没有**第二张皮（`Dialog`）。
/// ❷ **预览里再点那张图 ⇒ 关闭**（不是再开一层）⇒ ⇒ 「预览两次」没了。
/// ❸ **长按格子仍是「删除确认」** —— 单击那一刀不许把长按抢走。
void main() {
  // 1x1 透明 PNG（`Image.memory` 会真解码 ⇒ ⇒ 字节得是真的）。
  final pngBytes = base64Decode(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4'
    'nGNgYGD4DwABBAEAHcL+KQAAAABJRU5ErkJggg==',
  );

  PrefrontalClient endpoint() {
    final pf = PrefrontalClient(baseUrl: 'http://127.0.0.1:60080');
    pf.setShadowKey('shadow-key');
    pf.setAdminToken('admin-token');
    pf.setTenantId('t1');
    return pf;
  }

  Map<String, dynamic> docJson(String id, String mime, String name) =>
      <String, dynamic>{
        'id': id,
        'tenant_id': 't1',
        'name': name,
        'mime': mime,
        'size': 2048,
        'blob_key': 't1/$id/$name',
        'text': '',
        'tags': <String>[],
        'source': 'generate_image',
        'created_at': '2026-12-04T10:00:00Z',
        'updated_at': '2026-12-04T10:00:00Z',
        'metadata': <String, dynamic>{'kind': 'artifact'},
      };

  /// 假文档面 —— **真** [DocumentsClient] ＋ 假 HTTP。
  ///
  /// ⚠️ [contentDelay] ＝ **让字节在飞一会儿** ⇒ ⇒ 用来钉「重入闸」：
  /// 缩略图还没落进缓存时点第一下 ⇒ ⇒ 预览要**自己**去取 ⇒ ⇒ 那一次
  /// 取字节**在飞** ⇒ ⇒ 第二下就落在「在飞的那一次」上。
  DocumentsClient fakeClient(
    List<Map<String, dynamic>> docs, {
    Duration contentDelay = Duration.zero,
  }) {
    return DocumentsClient(
      endpoint: endpoint(),
      client: http_testing.MockClient((request) async {
        if (request.url.path.endsWith('/content')) {
          if (contentDelay > Duration.zero) {
            await Future<void>.delayed(contentDelay);
          }
          return http.Response.bytes(
            pngBytes,
            200,
            headers: <String, String>{'content-type': 'image/png'},
          );
        }
        return http.Response(
          jsonEncode(<String, dynamic>{'documents': docs}),
          200,
        );
      }),
    );
  }

  Widget wrap(DocumentsClient client) {
    return ProviderScope(
      overrides: [documentsClientProvider.overrideWithValue(client)],
      child: MaterialApp(
        localizationsDelegates: const [
          AppLocalizations.delegate,
          GlobalMaterialLocalizations.delegate,
          GlobalWidgetsLocalizations.delegate,
          GlobalCupertinoLocalizations.delegate,
        ],
        supportedLocales: const [Locale('en'), Locale('zh')],
        locale: const Locale('en'),
        home: const LibraryScreen(),
      ),
    );
  }

  /// 泵到那个 finder 出现为止（**有界**）—— 缩略图是异步取回来的，
  /// 而转圈是**永远不停**的动画 ⇒ ⇒ 不能用 pumpAndSettle。
  Future<void> pumpUntil(
    WidgetTester tester,
    Finder finder, {
    int maxFrames = 40,
  }) async {
    for (var i = 0; i < maxFrames; i++) {
      await tester.pump(const Duration(milliseconds: 50));
      if (finder.evaluate().isNotEmpty) return;
    }
  }

  testWidgets('❶ 点一下 ⇒ 只开**一层**预览（没有第二张皮）', (tester) async {
    await tester.pumpWidget(wrap(fakeClient(<Map<String, dynamic>>[
      docJson('art-i1', 'image/png', 'shot-1.png'),
    ])));
    await pumpUntil(tester, find.byType(Image));
    expect(find.byType(Image), findsOneWidget, reason: '缩略图到位了');

    await tester.tap(find.byType(Image).first);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));

    // ⚠️ **只准一层**：预览页恰好一张。
    expect(find.byType(ImagePreviewPage), findsOneWidget);
    // ⚠️ **旧的那张皮**（`showDialog` 的全屏框）不许再出现 ⇒ ⇒
    // 它就是「点一下看两层」的病根。
    expect(find.byType(Dialog), findsNothing);
  });

  testWidgets('❷ 预览里再点那张图 ⇒ **关闭**（不是再开一层）', (tester) async {
    await tester.pumpWidget(wrap(fakeClient(<Map<String, dynamic>>[
      docJson('art-i1', 'image/png', 'shot-1.png'),
    ])));
    await pumpUntil(tester, find.byType(Image));

    await tester.tap(find.byType(Image).first);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.byType(ImagePreviewPage), findsOneWidget);

    // ⚠️ 点预览页的空白处（不是图、不是 ✕）⇒ ⇒ **关掉**这一层。
    await tester.tapAt(const Offset(40, 40));
    await tester.pump();
    // ⚠️ **有界地等它落定**（退场动画走完、路由从树里摘掉）——
    // 固定泵几帧**不够**（路由是「动画走完 ⇒ 下一帧才摘」的）。
    await tester.pumpAndSettle(
      const Duration(milliseconds: 50),
      EnginePhase.sendSemanticsUpdate,
      const Duration(seconds: 10),
    );

    expect(find.byType(ImagePreviewPage), findsNothing,
        reason: '单击只关闭 ⇒ 不会再叠出第二层');
    expect(find.byType(Dialog), findsNothing);
  });

  testWidgets('❹ 连点两下 ⇒ 预览**恰好一张**（重入闸）', (tester) async {
    // ⚠️ **字节还在飞**（内容请求被延迟 500ms）⇒ ⇒ 缩略图**还没**进缓存
    // ⇒ ⇒ 点第一下时预览要**自己**去取字节 ⇒ ⇒ 那一次取字节**在飞**
    // ⇒ ⇒ 第二下就落在「在飞的那一次」上 ⇒ ⇒ 没有重入闸就会推**两条**
    // 路由 ⇒ ⇒ 那还是「预览两次」。
    await tester.pumpWidget(wrap(fakeClient(
      <Map<String, dynamic>>[docJson('art-i1', 'image/png', 'shot-1.png')],
      contentDelay: const Duration(milliseconds: 500),
    )));
    await tester.pump();
    await tester.pump();

    // 缩略图那一格还在转圈 ⇒ ⇒ 缩略图**没**缓存（正是要测的那条路）。
    final spinner = find.descendant(
      of: find.byType(SliverGrid),
      matching: find.byType(CircularProgressIndicator),
    );
    expect(spinner, findsOneWidget);

    await tester.tap(spinner);
    await tester.tap(spinner);

    await tester.pump();
    await tester.pump(const Duration(milliseconds: 600));
    await tester.pump(const Duration(milliseconds: 400));

    expect(find.byType(ImagePreviewPage), findsOneWidget,
        reason: '重入闸 ⇒ ⇒ 连点两下也只推**一条**路由');
    expect(find.byType(Dialog), findsNothing);
  });

  testWidgets('❸ 长按格子仍是「删除确认」（单击那刀没把长按抢走）',
      (tester) async {
    await tester.pumpWidget(wrap(fakeClient(<Map<String, dynamic>>[
      docJson('art-i1', 'image/png', 'shot-1.png'),
    ])));
    await pumpUntil(tester, find.byType(Image));

    await tester.longPress(find.byType(Image).first);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));

    expect(find.byType(AlertDialog), findsOneWidget);
    expect(find.byType(ImagePreviewPage), findsNothing,
        reason: '长按不许顺手开预览');
  });
}
