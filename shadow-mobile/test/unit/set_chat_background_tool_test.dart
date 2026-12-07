import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/capabilities/capability.dart';
import 'package:shadow_mobile/services/capabilities/device_data_channel.dart';
import 'package:shadow_mobile/services/chat_background_service.dart';
import 'package:shadow_mobile/services/client_tools/client_tool_registry.dart';

/// 「**模型能设置聊天背景**」这一格（2026-11-17）。
///
/// ## 这一格为什么是承重的
///
/// ⚠️ 手机**本来就有**聊天背景（设置页能挑图、能落盘、能跨重启）⇒ ⇒ 但
/// **模型调不到它**⇒ ⇒ 用户说「把聊天背景换成这张」⇒ ⇒ 模型**只能**退回
/// 去用无障碍**盲点屏幕**（`mobile_tap` 一个坐标）⇒ ⇒ 那不是「设置背景」，
/// 是「赌坐标」⇒ ⇒ 用户看到的现象就是「模型只会瞎点」。
///
/// ⇒ ⇒ 这一格钉的是：**工具在**、**参数说得清**、**权限那一档没被绕过**、
/// **字节真的搬进了 App 目录**、**落盘走的是界面那一层**、**失败都响亮**。

/// **假通道** —— 把原生层换成可断言的东西。
class _FakeChannel extends DeviceDataChannel {
  _FakeChannel({this.granted = true});

  bool granted;

  /// 被搬过的 URI（按顺序）。
  final List<String> copied = [];

  @override
  Future<bool> hasOsPermission(String capabilityWire) async => granted;

  @override
  Future<PermissionRequestOutcome> requestPermissionDetailed(
    String capabilityWire,
  ) async {
    permissionRequests++;
    if (requestResult) granted = true;
    return PermissionRequestOutcome(
      granted: requestResult,
      dialogShown: requestResult,
      permanentlyDenied: false,
      superseded: false,
    );
  }

  /// 「申请权限」这个动作的结果（模拟用户批 / 不批）。
  bool requestResult = false;

  /// 断言用：被问了几次权限。
  int permissionRequests = 0;

  @override
  Future<String> copyMediaToAppFiles(String uri) async {
    copied.add(uri);
    return '/data/user/0/com.ibloc.shadow/files/chat_background/background_1.jpg';
  }
}

/// 造一份注册表 —— 聊天背景的落盘那一半是**假的**（单测不碰文件系统）。
ClientToolRegistry _registry({
  required DeviceDataChannel channel,
  Future<void> Function(String? path)? apply,
  Future<String> Function()? resolveAttachedBackground,
}) {
  return buildMobileClientTools(
    setAccentColor: (_) async {},
    setDarkMode: (_) async {},
    fetchSurfaceEvents: (_) async => <Map<String, Object?>>[],
    generateImage: (_) async => <String, dynamic>{},
    deviceDataChannel: channel,
    setChatBackgroundPath: apply,
    resolveAttachedBackground: resolveAttachedBackground,
  );
}

void main() {
  test('这个工具在注册表里（模型能叫得出它）', () {
    final registry = _registry(channel: _FakeChannel());
    expect(
      registry.supports('set_chat_background'),
      true,
      reason: 'the tool is missing ⇒ ⇒ the model can only fall back to blind taps',
    );
  });

  test('它要相册那一档能力（不因为「只是换背景」就绕过授权）', () {
    final registry = _registry(channel: _FakeChannel());
    final tool = registry.lookup('set_chat_background')!;
    expect(
      tool.capability,
      Capability.photos,
      reason: 'the background image comes from the album ⇒ ⇒ that authorisation applies',
    );
    final declared = tool.parameters?['properties']?['required_permissions'];
    expect(
      declared != null,
      true,
      reason: 'the tool must declare the permission it needs ⇒ ⇒ the app can '
          'check the declaration against the real requirement',
    );
  });

  test('给了 contentUri ⇒ ⇒ 字节搬进 App 目录 ⇒ ⇒ 落盘走界面那一层', () async {
    final channel = _FakeChannel();
    final applied = <String?>[];
    final registry = _registry(
      channel: channel,
      apply: (path) async => applied.add(path),
    );

    final result = await registry.lookup('set_chat_background')!.execute({
      'content_uri': 'content://media/external/images/media/123',
    });

    expect(
      channel.copied,
      ['content://media/external/images/media/123'],
      reason: 'the bytes must be copied into the app directory ⇒ ⇒ a content:// '
          'uri is not readable by dart and its permission is temporary',
    );
    expect(
      applied,
      ['/data/user/0/com.ibloc.shadow/files/chat_background/background_1.jpg'],
      reason: 'the copied path must be the one the app stores ⇒ ⇒ the '
          'background survives a restart',
    );
    expect(result, containsPair('applied', 'background'));
  });

  test('clear ⇒ ⇒ 恢复默认底（不去搬字节）', () async {
    final channel = _FakeChannel();
    final applied = <String?>[];
    final registry = _registry(
      channel: channel,
      apply: (path) async => applied.add(path),
    );

    final result = await registry.lookup('set_chat_background')!.execute({
      'clear': true,
    });

    expect(channel.copied, isEmpty, reason: 'clearing must not copy anything');
    expect(applied, [null], reason: 'clearing must reset the stored path');
    expect(result, containsPair('applied', 'cleared'));
  });

  test('两个参数都没有 ⇒ ⇒ 响亮地失败（不默默什么也不做）', () async {
    final registry = _registry(channel: _FakeChannel());
    expect(
      () => registry.lookup('set_chat_background')!.execute(<String, dynamic>{}),
      throwsA(isA<FormatException>()),
      reason: 'an empty call must fail loudly ⇒ ⇒ a silent no-op looks like success',
    );
  });

  test('宿主没接线 ⇒ ⇒ 响亮地失败（不假装设好了）', () async {
    final registry = _registry(channel: _FakeChannel());
    expect(
      () => registry.lookup('set_chat_background')!.execute({
        'content_uri': 'content://media/external/images/media/123',
      }),
      throwsA(isA<StateError>()),
      reason: 'an unwired host must say so ⇒ ⇒ "not wired" must never look like "set"',
    );
  });

  test('相册权限没给 ⇒ ⇒ 失败（不偷偷读用户的相册）', () async {
    final channel = _FakeChannel(granted: false);
    final applied = <String?>[];
    final registry = _registry(
      channel: channel,
      apply: (path) async => applied.add(path),
    );

    await expectLater(
      registry.lookup('set_chat_background')!.execute({
        'content_uri': 'content://media/external/images/media/123',
      }),
      throwsA(isA<StateError>()),
    );
    expect(channel.copied, isEmpty, reason: 'nothing may be read without it');
    expect(applied, isEmpty, reason: 'and nothing may be stored either');
  });

  // ── attached=true（2026-12-04）────────────────────────────
  //
  // ⚠️ 真机逐字（用户把图发进对话再说「用这张当背景」）⇒ ⇒ 旧契约只认
  // `content_uri` ⇒ ⇒ 模型只好去**相册里猜**（名字对得上才猜得中，图不在
  // 相册里就死路）⇒ ⇒ `attached=true` 那一格收的就是这个。

  test('工具契约写着 attached（模型不再被赶去相册猜）', () {
    final registry = _registry(channel: _FakeChannel());
    final tool = registry.lookup('set_chat_background')!;
    expect(
      tool.description.contains('attached=true'),
      true,
      reason: 'the old description forced photos_list_recent even when the '
          'picture was already in the conversation ⇒ ⇒ that detour must stay dead',
    );
    expect(
      tool.parameters?['properties']?.containsKey('attached'),
      true,
      reason: 'the model can only pass attached=true if the schema says it exists',
    );
  });

  test('attached=true + 刚发过图 ⇒ 稳定副本落盘 ⇒ 不问相册权限', () async {
    final channel = _FakeChannel();
    final applied = <String?>[];
    final registry = _registry(
      channel: channel,
      apply: (path) async => applied.add(path),
      resolveAttachedBackground:
          () async => '/data/user/0/com.ibloc.shadow/files/chat_background.jpg',
    );

    final result = await registry.lookup('set_chat_background')!.execute({
      'attached': true,
    });

    expect(
      applied,
      ['/data/user/0/com.ibloc.shadow/files/chat_background.jpg'],
      reason: 'the stable copy is what gets stored ⇒ ⇒ the background '
          'survives a restart',
    );
    expect(result, containsPair('applied', 'background'));
    expect(result, containsPair('source', 'attachment'));
    expect(
      channel.permissionRequests,
      0,
      reason: 'the attached file is already inside the app ⇒ ⇒ asking for '
          'album permission would be asking for nothing',
    );
    expect(
      channel.copied,
      isEmpty,
      reason: 'the album path must not be touched in this mode',
    );
  });

  test('attached=true + 这轮没发过图 ⇒ ⇒ 响亮地失败（不默默去相册猜）', () async {
    final channel = _FakeChannel();
    final applied = <String?>[];
    final registry = _registry(
      channel: channel,
      apply: (path) async => applied.add(path),
      resolveAttachedBackground: () async {
        throw StateError(
          'no image was attached in this conversation — ask the user to send '
          'the picture, or use content_uri from photos_list_recent',
        );
      },
    );

    await expectLater(
      registry.lookup('set_chat_background')!.execute({'attached': true}),
      throwsA(
        isA<StateError>().having(
          (e) => e.message,
          'message',
          contains('no image was attached'),
        ),
      ),
      reason: 'the old behaviour was a silent detour into the album ⇒ ⇒ '
          'guessing must be loud',
    );
    expect(applied, isEmpty, reason: 'nothing may be stored either');
  });

  test('attached=true + 宿主没接线 ⇒ ⇒ 响亮地失败', () async {
    // ⚠️ 落盘那一半**接上**、只缺附件解析那一半 ⇒ ⇒ 才能点到「哪一半没接线」
    // （ setter 那道通用检查在前 ⇒ 全空的话它先红，attachment 那条到不了）。
    final registry = _registry(
      channel: _FakeChannel(),
      apply: (_) async {},
    );
    expect(
      () => registry.lookup('set_chat_background')!.execute({'attached': true}),
      throwsA(
        isA<StateError>().having(
          (e) => e.message,
          'message',
          contains('attachment resolver is not wired'),
        ),
      ),
      reason: 'an unwired host must say so ⇒ ⇒ "not wired" must never look '
          'like "set" —— 而且必须说是**哪一半**没接线（不然通用错误会替它挡枪）',
    );
  });

  test('两个意图同时给 ⇒ ⇒ 响亮地拒（不悄悄挑一个跑）', () async {
    final registry = _registry(
      channel: _FakeChannel(),
      apply: (_) async {},
      resolveAttachedBackground: () async => '/y.jpg',
    );

    expect(
      () => registry
          .lookup('set_chat_background')!
          .execute({'clear': true, 'attached': true}),
      throwsA(isA<FormatException>()),
      reason: 'clear and attached are two different intents',
    );
    expect(
      () => registry.lookup('set_chat_background')!.execute({
        'attached': true,
        'content_uri': 'content://media/external/images/media/123',
      }),
      throwsA(isA<FormatException>()),
      reason: 'attached and content_uri are two different sources',
    );
  });

  // ── 选取顺序（ChatBackgroundService.resolveFromConversation）──────
  //
  // ⚠️ 用户指出的那一格（2026-12-04）：发出的图**当场归档进资料库**
  // ⇒ ⇒ 那份跨缓存清理有效；进程内缓存路径是弱的那份 ⇒ ⇒ 顺序必须
  // 资料库优先、缓存兜底。

  test('资料库优先：有引用 ⇒ 用资料库那份（字节与扩展名都来自它）', () async {
    // ⚠️ 缓存文件**真实存在**且字节不同 ⇒ 「顺序互换」（先缓存后资料库）
    // 那种变异才会当场红（不存在的缓存路径骗得过这条判据）。
    final dir = await Directory.systemTemp.createTemp('bg_order_test');
    addTearDown(() async => dir.delete(recursive: true));
    final cacheFile = File('${dir.path}/scaled_decoy.jpg');
    await cacheFile.writeAsBytes([9, 9, 9]);

    final fetched = <String>[];
    final persisted = <Uint8List>[];
    final extensions = <String>[];
    final libraryBytes = Uint8List.fromList([1, 2, 3]);

    final path = await ChatBackgroundService.resolveFromConversation(
      artifactIds: const ['doc-a', 'doc-b'],
      cachePath: cacheFile.path,
      fetchArtifact: (id) async {
        fetched.add(id);
        return id == 'doc-a' ? AttachedImageBytes(libraryBytes, 'image/png') : null;
      },
      persist: (bytes, extension) async {
        persisted.add(bytes);
        extensions.add(extension);
        return '/docs/chat_background.png';
      },
    );

    expect(fetched, ['doc-a'], reason: 'the first reference wins ⇒ stop there');
    expect(persisted, [libraryBytes], reason: 'the library bytes are what gets stored '
        '—— 缓存那份明明在手边也没被用 ⇒ 顺序真的资料库优先');
    expect(
      extensions,
      ['.png'],
      reason: 'the extension follows the mime the library reported',
    );
    expect(path, '/docs/chat_background.png');
  });

  test('缓存兜底：资料库取不到 ⇒ 用进程内那份缓存路径', () async {
    final dir = await Directory.systemTemp.createTemp('bg_resolver_test');
    addTearDown(() async => dir.delete(recursive: true));
    final cacheFile = File('${dir.path}/scaled_hailuo_1795693725.jpg');
    await cacheFile.writeAsBytes([4, 5, 6]);

    final persistedBytes = <Uint8List>[];
    final extensions = <String>[];
    final path = await ChatBackgroundService.resolveFromConversation(
      artifactIds: const [],
      cachePath: cacheFile.path,
      fetchArtifact: (_) async => null,
      persist: (bytes, extension) async {
        persistedBytes.add(bytes);
        extensions.add(extension);
        return '/docs/chat_background.jpg';
      },
    );

    expect(persistedBytes.map((b) => b.toList()), [
      [4, 5, 6],
    ], reason: 'the cache copy is the fallback source of bytes');
    expect(extensions, ['.jpg'], reason: 'the extension follows the cache path');
    expect(path, '/docs/chat_background.jpg');
  });

  test('两份都取不到 ⇒ ⇒ 响亮地失败（带原因，模型好改走相册）', () async {
    await expectLater(
      ChatBackgroundService.resolveFromConversation(
        artifactIds: const ['doc-a'],
        cachePath: null,
        fetchArtifact: (_) async => null,
        persist: (_, _) async => '/docs/never.jpg',
      ),
      throwsA(
        isA<StateError>().having(
          (e) => e.message,
          'message',
          contains('no image was attached'),
        ),
      ),
      reason: '"background not set" must never look like "set" — and the '
          'reason must point the model at the album fallback',
      );
  });
}
