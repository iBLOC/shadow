import 'telencephalon/telencephalon_client.dart';

/// 人格（soul）那一族的高层服务。
///
/// ⚠️ **这一族改指端脑了**（2026-12-03 路由归属那一刀）—— 它原来走**前额叶
///    方言**（`/api/soul/*`）⇒ ⇒ 端脑**压根没有**那条路由 ⇒ ⇒ 手机这一跳
///    **必然 404** ⇒ ⇒ 失败长得像成功（编辑框空白 ⇒ ⇒ 用户以为人格被清空）。
///    ⇒ ⇒ 现在走**端脑方言**（`/api/telencephalon/soul/*`）⇒ ⇒ 手机只认
///    端脑那一个地址 ⇒ ⇒ 这一跳**到得了**。
///
/// ⚠️ **契约一个字不改**：「**没有 ⇒ null**」仍然是 `null`；「**失败 ⇒ 抛**」
///    仍然是抛 ⇒ ⇒ 两件事**分得开**。
class SoulService {
  final TelencephalonClient _client;

  SoulService({required this._client});

  /// 当前人格 —— **没有 ⇒ ⇒ null**；**失败 ⇒ ⇒ 往上抛**。
  Future<String?> getCurrentSoul(String agentId) async {
    final response = await _client.getSoul(agentId);
    return response?.soul;
  }

  /// 用户直接改（不走评审）。
  Future<void> updateSoulByUser({
    required String agentId,
    required String newSoul,
    String triggerType = 'user_edit',
  }) async {
    await _client.updateSoul(
      agentId: agentId,
      soul: newSoul,
      source: 'user',
      reason: 'User directly edited Soul',
      triggerType: triggerType,
    );
  }

  /// 智能体自己改（带理由）。
  Future<void> updateSoulByAgent({
    required String agentId,
    required String newSoul,
    required String reason,
    String? conversationSummary,
    String triggerType = 'agent_review',
  }) async {
    await _client.updateSoul(
      agentId: agentId,
      soul: newSoul,
      source: 'agent',
      reason: reason,
      conversationSummary: conversationSummary,
      triggerType: triggerType,
    );
  }

  /// 版本流水 —— **失败 ⇒ ⇒ 往上抛**（界面**说真话**，不许画成「暂无历史」）。
  Future<List<SoulVersionResponse>> getVersionHistory(String agentId) async {
    return await _client.getSoulHistory(agentId);
  }

  /// 取**某一版** —— 「**没有这一版 ⇒ ⇒ null**」，但「**读不到 ⇒ ⇒ 抛**」。
  ///
  /// ⚠️ **两种 404 要分清**（2026-12-03）—— 端脑那枚 `4040` ＝「这一版
  ///    不存在」⇒ ⇒ `null`（契约）；别的失败 ⇒ ⇒ **往上抛**（不许冒充
  ///    「没有这一版」）。
  Future<SoulVersionResponse?> getVersion(
    String agentId,
    String versionId,
  ) async {
    try {
      return await _client.getSoulVersion(agentId, versionId);
    } on TelencephalonException catch (e) {
      if (e.code == 4040) return null;
      rethrow;
    }
  }
}
