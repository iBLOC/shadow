import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/providers/chat_provider.dart';
import 'package:shadow_mobile/providers/render_tier.dart';

import 'agui_fakes.dart';
import 'fake_app_settings.dart';

/// **默认渲染档**（provider 层）—— 读盘初值／落盘／档位透出。
///
/// ⚠️ **这一层钉的是「那一档真的在管事」** —— 枚举就三档、默认值收在单一
/// 常量里、盘上那一档读得回来、写得下去、临时覆盖赢过默认档。
void main() {
  ChatNotifier notifierWith(FakeAppSettings repo) =>
      ChatNotifier(MockTts(), ToolMockClient(), settings: repo);

  /// 读盘是**异步**的 ⇒ ⇒ 等一拍（真等，不靠同步假象）。
  Future<void> settle() =>
      Future<void>.delayed(const Duration(milliseconds: 20));

  group('枚举（单一来源）', () {
    test('只有三档 —— auto｜openui｜text（A2UI 不在里面）', () {
      expect(
        RenderTier.values.map((RenderTier t) => t.id).toList(),
        <String>['auto', 'openui', 'text'],
      );
    });

    test('默认值收在**单一常量**里 —— 新 notifier 的初值就是它', () {
      final notifier = notifierWith(FakeAppSettings());
      expect(notifier.state.defaultTier, defaultRenderTier);
      expect(notifier.state.renderTier, defaultRenderTier);
    });

    test('盘上是坏值 ⇒ ⇒ 回落默认档（不许把 App 卡在门外）', () async {
      final repo = FakeAppSettings();
      repo.values[renderTierSettingKey] = 'nonsense';
      final notifier = notifierWith(repo);
      await settle();
      expect(notifier.state.defaultTier, defaultRenderTier);
    });
  });

  group('落盘（既有 app_settings 表 ⇒ 不新开表）', () {
    test('初值读盘 ⇒ ⇒ 上次选的那一档还在', () async {
      final repo = FakeAppSettings();
      repo.values[renderTierSettingKey] = 'openui';
      final notifier = notifierWith(repo);
      await settle();
      expect(notifier.state.defaultTier, RenderTier.openui);
    });

    test('改档 ⇒ ⇒ 写回既有那张表（键＝那一个）', () async {
      final repo = FakeAppSettings();
      final notifier = notifierWith(repo);
      await notifier.setDefaultRenderTier(RenderTier.text);
      expect(repo.values[renderTierSettingKey], 'text');
    });

    test('**重启后仍是默认档** —— 换一个 notifier 读同一张表', () async {
      final repo = FakeAppSettings();
      final first = notifierWith(repo);
      await first.setDefaultRenderTier(RenderTier.text);
      // 「重启」＝ 另一个 notifier 读同一张表。
      final second = notifierWith(repo);
      await settle();
      expect(second.state.defaultTier, RenderTier.text);
    });

    test('临时覆盖**不落盘**（它是这一轮的事）', () async {
      final repo = FakeAppSettings();
      final notifier = notifierWith(repo);
      notifier.setRenderTierOverride(RenderTier.text);
      await settle();
      expect(repo.values.containsKey(renderTierSettingKey), isFalse);
    });
  });

  group('档位透出（临时覆盖 ＞ 默认档）', () {
    test('没有覆盖 ⇒ ⇒ 生效档＝默认档（2026-12-24 起＝openui）', () {
      final notifier = notifierWith(FakeAppSettings());
      expect(notifier.state.renderTier, RenderTier.openui);
      // ⚠ 默认档翻成 openui ⇒ ⇒ 派生量 `openUiMode`（＝ `renderTier ==
      // openui`）**跟着**翻 ⇒ ⇒ `renderProgramsAsText` 只在 text 档为真
      // ⇒ ⇒ 仍是假。
      expect(notifier.state.openUiMode, isTrue);
      expect(notifier.state.renderProgramsAsText, isFalse);
    });

    test('有覆盖 ⇒ ⇒ 覆盖赢（对话内临时芯片 ＞ 设置里的默认档）', () {
      final notifier = notifierWith(FakeAppSettings());
      notifier.setRenderTierOverride(RenderTier.openui);
      expect(notifier.state.renderTier, RenderTier.openui);
      expect(notifier.state.openUiMode, isTrue);
      notifier.setRenderTierOverride(RenderTier.text);
      expect(notifier.state.renderTier, RenderTier.text);
      expect(notifier.state.openUiMode, isFalse);
      expect(notifier.state.renderProgramsAsText, isTrue);
    });

    test('清掉覆盖 ⇒ ⇒ 回到默认档', () {
      final notifier = notifierWith(FakeAppSettings());
      notifier.setRenderTierOverride(RenderTier.openui);
      notifier.setRenderTierOverride(null);
      expect(notifier.state.renderTier, RenderTier.openui);
    });
  });
}
