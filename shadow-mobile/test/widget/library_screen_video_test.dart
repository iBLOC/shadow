import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart' as http_testing;

import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations_en.dart';
import 'package:shadow_mobile/screens/library_screen.dart';
import 'package:shadow_mobile/services/documents/documents_client.dart';
import 'package:shadow_mobile/services/prefrontal_client.dart';
import 'package:shadow_mobile/widgets/chat/media_preview.dart';

/// **资料库（文件库）里的视频能播** —— 移动端那一半（2026-11-23）。
///
/// 用户逐字：「聊天记录和文件库中无法播放视频」。
///
/// 钉的是**三格**（少一格都不算钉住）：
/// ❶ **入口在场** —— 资料库的视频条目有一个「播放」按钮（以前只有下载）。
/// ❷ **点了真的打开** —— 点下去**真的**推一个全屏播放页（不是只画个按钮；
///    一个「点了什么都不做」的实现照样能过❶）。
/// ❸ **按 artifactId 取字节** —— 走**归档那一份**（文档面），不是 CDN 直链
///    （链接有时效 ⇒ 过期就永远取不回）。
///
/// 另有一条**负控**：图片条目**不给**「播放」入口（给了就是点不开的块）。
/// 以及一条**真话**断言：取不回 ⇒ **原话说出来**（不留一个永远黑着的框
/// 假装在播）—— 这正是「失败要报真话」那一族。
void main() {
  // 1x1 透明 PNG（图片条目要真解码 ⇒ 字节得是真的）。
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
        'source': 'generate_video',
        'created_at': '2026-11-23T10:00:00Z',
        'updated_at': '2026-11-23T10:00:00Z',
        'metadata': <String, dynamic>{'kind': 'artifact'},
      };

  /// 假文档面 —— **真** [DocumentsClient] ＋ 假 HTTP（⇒ URL 形状也被钉住）。
  DocumentsClient fakeClient({
    required List<Map<String, dynamic>> docs,
    List<String>? contentRequests,
    String? contentError,
  }) {
    return DocumentsClient(
      endpoint: endpoint(),
      client: http_testing.MockClient((request) async {
        if (request.url.path.endsWith('/content')) {
          contentRequests?.add(request.url.path);
          if (contentError != null) {
            return http.Response(contentError, 404);
          }
          // ⚠️ 图片条目要给**真 PNG**（`Image.memory` 会真解码 ⇒ ⇒
          // 给假字节 ⇒ 「Invalid image data」把用例打红 —— 那不是缺陷，
          // 是夹具不诚实）。
          final bytes = request.url.path.contains('art-i1')
              ? pngBytes
              : Uint8List.fromList(<int>[1, 2, 3, 4]);
          return http.Response.bytes(
            bytes,
            200,
            headers: <String, String>{'content-type': 'video/mp4'},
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

  final l10n = AppLocalizationsEn();

  testWidgets('❶ 资料库的视频条目有「播放」入口（以前只有下载）', (tester) async {
    await tester.pumpWidget(wrap(fakeClient(
      docs: <Map<String, dynamic>>[
        docJson('art-v1', 'video/mp4', 'clip-1.mp4'),
      ],
    )));
    await tester.pump();
    await tester.pump();

    expect(find.byTooltip(l10n.libraryPlayVideo), findsOneWidget);
    // 「下载到本机」**留着**（不是唯一出路）⇒ ⇒ 两个入口都在。
    expect(find.byTooltip(l10n.libraryDownloadVideo), findsOneWidget);
  });

  testWidgets('❷ 点「播放」⇒ 真的打开全屏播放页（不是只画个按钮）',
      (tester) async {
    await tester.pumpWidget(wrap(fakeClient(
      docs: <Map<String, dynamic>>[
        docJson('art-v1', 'video/mp4', 'clip-1.mp4'),
      ],
    )));
    await tester.pump();
    await tester.pump();

    await tester.tap(find.byTooltip(l10n.libraryPlayVideo));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));

    expect(find.byType(VideoPreviewPage), findsOneWidget);
  });

  testWidgets('❸ 走**归档那一份**（按 artifactId 去文档面取字节，不是直链）',
      (tester) async {
    final requests = <String>[];
    await tester.pumpWidget(wrap(fakeClient(
      docs: <Map<String, dynamic>>[
        docJson('art-v1', 'video/mp4', 'clip-1.mp4'),
      ],
      contentRequests: requests,
    )));
    await tester.pump();
    await tester.pump();

    await tester.tap(find.byTooltip(l10n.libraryPlayVideo));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));

    expect(requests, hasLength(1), reason: '只取一次字节 ⇒ 没有重复下载');
    expect(requests.single, contains('/documents/t1/art-v1/content'));
  });

  testWidgets('负控：图片条目**不给**「播放」入口（不给点不开的块）',
      (tester) async {
    await tester.pumpWidget(wrap(fakeClient(
      docs: <Map<String, dynamic>>[
        docJson('art-i1', 'image/png', 'shot-1.png'),
      ],
    )));
    await tester.pump();
    await tester.pump();

    expect(find.byTooltip(l10n.libraryPlayVideo), findsNothing);
  });

  testWidgets('取不回 ⇒ **原话说出来**（不留一个永远黑着的框假装在播）',
      (tester) async {
    await tester.pumpWidget(wrap(fakeClient(
      docs: <Map<String, dynamic>>[
        docJson('art-v1', 'video/mp4', 'clip-1.mp4'),
      ],
      contentError: 'blob is gone',
    )));
    await tester.pump();
    await tester.pump();

    await tester.tap(find.byTooltip(l10n.libraryPlayVideo));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));

    expect(find.byType(VideoPreviewPage), findsOneWidget);
    expect(find.textContaining('blob is gone'), findsOneWidget);
    expect(find.byType(CircularProgressIndicator), findsNothing);
  });
}
