import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/a2ui/local_notice_service.dart';
import 'package:shadow_mobile/services/a2ui/notice_surface.dart';

/// **通知面**（A2UI v1.0）—— 这一族钉的是「形状对不对」与「官方
/// processor 收不收得下」。
///
/// ⚠️ **形状钉死** —— 根组件 id 是 root（createSurface 隐式造一个 Surface
/// 容器，child 指向 root）⇒ ⇒ 组件实例是**扁平**的（id ＋ component 类型
/// 名字符串 ＋ 兄弟属性）⇒ ⇒ 不是 v0.8 那种嵌套写法。
/// ⚠️ **收得下** —— 官方 processor 拒收 ⇒ ⇒ 界面什么都没有 ⇒ ⇒ 失败长得
/// 像成功 ⇒ ⇒ 那一格必须真的画出来（surfaceById 非空 ＋ 没有报错）。
/// ⚠️ **反复画不许越画越多** —— 官方 SDK 不许对同一个面重复 create ⇒ ⇒
/// 先删后建 ⇒ ⇒ 面数恒为一。
void main() {
  test('❶ 消息是 v1.0 的 createSurface，根组件 id 是 root', () {
    final messages = buildNoticeSurface(
      surfaceId: 'shadow.voiceNotice',
      lines: <String>['第一行', '第二行'],
      actions: const <NoticeAction>[
        NoticeAction(name: 'openModelStore', label: '下载本地模型'),
      ],
    );
    expect(messages.length, 1);
    final envelope = messages.first;
    expect(envelope['version'], '1.0');
    final created = envelope['createSurface'] as Map<String, Object?>;
    expect(created['surfaceId'], 'shadow.voiceNotice');
    final components =
        (created['components'] as List).cast<Map<String, Object?>>();
    expect(components.first['id'], 'root');
    expect(components.first['component'], 'Column');
    final children = (components.first['children'] as List).cast<String>();
    // 两行 ＋ 一枚按钮。
    expect(children.length, 3);
    // ⚠️ **组件实例是扁平的**（类型名是字符串，不是嵌套 map）。
    final line = components.firstWhere((c) => c['id'] == 'line0');
    expect(line['component'], 'Text');
    expect(line['text'], '第一行');
    final button =
        components.firstWhere((c) => c['component'] == 'Button');
    expect(button['child'], 'action0_label');
    final action = button['action'] as Map<String, Object?>;
    final event = action['event'] as Map<String, Object?>;
    expect(event['name'], 'openModelStore');
  });

  test('❷ 官方 processor 收得下 ⇒ ⇒ 面真的存在（不许界面空白）', () {
    final service = LocalNoticeService();
    final drawn = service.show(
      'shadow.voiceNotice',
      buildNoticeSurface(
        surfaceId: 'shadow.voiceNotice',
        lines: const <String>['语音没播出来：X'],
        actions: const <NoticeAction>[],
      ),
    );
    expect(drawn, isTrue);
    expect(service.surfaceById('shadow.voiceNotice'), isNotNull);
    expect(service.lastError, isNull);
  });

  test('❸ 再画几次 ⇒ ⇒ 先删后建（面数恒为一，不许越画越多）', () {
    final service = LocalNoticeService();
    for (var i = 0; i < 3; i++) {
      final drawn = service.show(
        'shadow.voiceNotice',
        buildNoticeSurface(
          surfaceId: 'shadow.voiceNotice',
          lines: <String>['第 $i 次'],
          actions: const <NoticeAction>[],
        ),
      );
      expect(drawn, isTrue);
    }
    expect(service.surfaceCount, 1);
    expect(service.lastError, isNull);
  });
}
