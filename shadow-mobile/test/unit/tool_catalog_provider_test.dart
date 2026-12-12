import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/providers/tool_catalog_provider.dart';

import 'tool_catalog_fakes.dart';

/// 「工具」那一格 —— 判据钉的是**真源**那一格：
/// ① 数字是**端脑给的**，不是客户端自己数的；
/// ② 「读不到」要**出声**（不许变成「0」）；
/// ③ 开关**真的**打端脑 admin 面；
/// ④ 停掉一台 ⇒ ⇒ 总数**真的少**（端脑清空了那台的工具）。
void main() {
  test('清单读得到 ⇒ 总数是端脑给的那个数（真源，不是客户端自己数）', () async {
    final brain = FakeToolBrain();
    final notifier = ToolCatalogNotifier(brain.client());
    await notifier.load();

    expect(notifier.state.error, isNull, reason: '读得到 ⇒ 不许有错');
    expect(notifier.state.totalCount, 2, reason: '两个工具（内置一个 ＋ MCP 一个）');
    expect(
      notifier.state.visibleCount,
      1,
      reason: '模型看得见的只有一个（web_fetch 在默认策略门里）',
    );
    expect(
      notifier.state.builtinTools.map((t) => t.bareName).toList(),
      ['web_fetch'],
      reason: '内置浏览器工具那一族要认得出来',
    );
    expect(notifier.state.toolCountOf('ha'), 1, reason: '按服务器名分组');
    expect(notifier.state.toolCountOf('web'), 0, reason: '内置那一族不算 MCP 服务器的');
  });

  test('端脑读不到 ⇒ 「读不到」出声（不许静默变成 0）', () async {
    final brain = FakeToolBrain()..toolListFails = true;
    final notifier = ToolCatalogNotifier(brain.client());
    await notifier.load();

    expect(notifier.state.error, isNotNull, reason: '读不到必须有原因');
    // ⚠️ 数是 0，但**界面**看的是 error ⇒ ⇒ 显示「未知」而不是「0 个工具」
    // （那一格由卡片判据钉住，见 test/widget/tool_overview_card_test.dart）。
    expect(notifier.state.isLoading, isFalse, reason: '不许永远转着');
  });

  test('开关 ⇒ 真的打端脑 admin 面 ⇒ 且清单真的重读（数字真的少）', () async {
    final brain = FakeToolBrain();
    final notifier = ToolCatalogNotifier(brain.client());
    await notifier.load();
    expect(notifier.state.totalCount, 2);

    await notifier.toggleServer('srv-ha', false);

    expect(
      brain.requests.contains(
        'POST /api/telencephalon/admin/mcp/servers/srv-ha/stop',
      ),
      isTrue,
      reason: '开关必须真的打到端脑 admin 面（不是本地布尔）',
    );
    expect(
      notifier.state.totalCount,
      1,
      reason: '停掉一台 ⇒ 它的工具从端脑清单里消失 ⇒ 数字真的少',
    );
    expect(notifier.state.servers.single.running, isFalse, reason: '开关状态来自端脑');

    await notifier.toggleServer('srv-ha', true);
    expect(
      brain.requests.contains(
        'POST /api/telencephalon/admin/mcp/servers/srv-ha/start',
      ),
      isTrue,
      reason: '再起来 ⇒ 也真的打了 admin 面',
    );
    expect(notifier.state.totalCount, 2, reason: '再起来 ⇒ 数字回来');
  });

  test('开关失败 ⇒ 说真话（不许静默，也不许假装成功）', () async {
    final brain = FakeToolBrain()..toggleFails = true;
    final notifier = ToolCatalogNotifier(brain.client());
    await notifier.load();

    await notifier.toggleServer('srv-ha', false);

    expect(notifier.state.actionError, isNotNull, reason: '失败必须出声');
    expect(notifier.state.totalCount, 2, reason: '失败 ⇒ 清单不许被假装改掉');
    expect(notifier.state.busyServerIds, isEmpty, reason: '不许卡在「正在开关」');
  });
}
