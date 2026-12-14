import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../generated/l10n/app_localizations.dart';
import '../providers/encephalon_provider.dart';
import '../services/lan_shared.dart';
import '../services/lan_shared_pairing.dart';

/// **局域网配对** —— 第 1 刀的那张面（移动端这一侧）。
///
/// ## 两半都有
///
/// | 半 | 干什么 |
/// |---|---|
/// | 我提供 | 生成一次性码 => 对端来认领 => 本机人工确认 + 勾能力项 => 下发票据 |
/// | 我消费 | 输对端的码 => 认领 => 取票（密钥落在 Keystore）=> 按授权调对端推理 |
///
/// ## 失败都要说真话
///
/// 1. 共享开关起不来 => 界面说「起不来」（不许显示成「已开启」）。
/// 2. 对端拒绝了 => 界面说「对方拒绝了」（不许显示成「已配对」）。
/// 3. 读不到 Wi-Fi 名字 => 界面说「只能按网段判定」。
class LanSharedPairingScreen extends ConsumerStatefulWidget {
  const LanSharedPairingScreen({super.key});

  @override
 ConsumerState<LanSharedPairingScreen> createState() =>
      _LanSharedPairingScreenState();
}

class _LanSharedPairingScreenState
    extends ConsumerState<LanSharedPairingScreen> {
  /// 共享面状态（原生那一份）。
  Map<String, dynamic> _status = <String, dynamic>{};

  /// 本机待确认的认领。
  List<LanPairClaim> _claims = <LanPairClaim>[];

  /// 已建立的配对（授权表）。
  List<LanPairGrant> _grants = <LanPairGrant>[];

  /// 本机存着的对端票据（不含密钥）。
  List<LanPairTicket> _tickets = <LanPairTicket>[];

  /// 最近几格审计。
  List<LanAuditRecord> _audit = <LanAuditRecord>[];

  /// 本机当前网络身份（读不到就是 null ⇒ ⇒ 界面说「读不到」）。
  LanNetworkIdentity? _identity;

  /// 本机白名单条目（原生那一份）—— 用来判「条目要了 ssid 而本机读不到」。
  List<LanSharedEntry> _entries = <LanSharedEntry>[];

  /// 刚生成的那枚码（只在屏幕上，不落日志）。
  String? _code;
  String? _codeExpiresAt;

  /// 每一条认领的能力勾选草稿（认领 id => 授权）。
  final Map<String, LanGrants> _drafts = <String, LanGrants>{};

  /// 消费侧：输进来的码。
  final TextEditingController _codeInput = TextEditingController();

  /// 消费侧：对端地址。
  final TextEditingController _hostInput = TextEditingController();
  final TextEditingController _portInput = TextEditingController();

  /// 扫到的对端（复用既有那条 mDNS 栈）。
  List<Map<String, dynamic>> _peers = <Map<String, dynamic>>[];

  /// 界面上一句话（成功与失败都说）。
  String? _message;

  /// 正在做一件异步的事（防止连点）。
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _refresh();
  }

  @override
  void dispose() {
    _codeInput.dispose();
    _hostInput.dispose();
    _portInput.dispose();
    super.dispose();
  }

  /// 本机 device_id（只有大脑知道 => 读不到就是空）。
  Future<String?> _deviceId() async {
    try {
      final identity = await ref.read(encephalonClientProvider).getIdentity();
      return identity.device;
    } catch (_) {
      return null;
    }
  }

  /// 重读所有格子。
  Future<void> _refresh() async {
    final service = LanSharedService.instance;
    try {
      final status = await service.sharedStatus();
      final claims = await service.pairClaims();
      final grants = await service.pairList();
      final tickets = await service.pairTicketList();
      final audit = await service.pairAudit(limit: 20);
      final identity = await service.identity();
      List<LanSharedEntry> entries = <LanSharedEntry>[];
      try {
        entries = (await service.loadTable()).entries;
      } on LanSharedException {
        // ⚠️ 读不到就是读不到 ⇒ ⇒ 不假装有（那一格就不提 ssid 维的事）。
        entries = <LanSharedEntry>[];
      }
      if (!mounted) return;
      setState(() {
        _status = status;
        _claims = claims;
        _grants = grants;
        _tickets = tickets;
        _audit = audit;
        _identity = identity;
        _entries = entries;
      });
    } on LanSharedException catch (e) {
      if (!mounted) return;
      setState(() {
        _message = e.message;
      });
    }
  }

  /// 共享开关（失败不许长得像成功）。
  Future<void> _setEnabled(bool value) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _message = null;
    });
    try {
      await LanSharedService.instance.setEnabled(value, deviceId: await _deviceId());
      await _refresh();
      if (!mounted) return;
      setState(() {
        _message = value ? '共享面已开启' : '共享面已关闭';
      });
    } on LanSharedException catch (e) {
      if (!mounted) return;
      setState(() {
        _message = e.message;
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// 生成一次性码（本地，不发网络）。
  Future<void> _pairBegin() async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _message = null;
    });
    try {
      final res = await LanSharedService.instance.pairBegin(
        deviceId: await _deviceId(),
      );
      if (!mounted) return;
      setState(() {
        _code = (res['code'] as String?) ?? '';
        _codeExpiresAt = (res['expires_at'] as String?) ?? '';
        _message = '配对码已生成（' +
            (res['ttl_seconds']?.toString() ?? '120') +
            ' 秒内有效）';
      });
    } on LanSharedException catch (e) {
      if (!mounted) return;
      setState(() {
        _message = e.message;
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// 人工确认（这是「谁能用我的大脑」的唯一人工闸）。
  Future<void> _decide(LanPairClaim claim, String decision) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _message = null;
    });
    try {
      final grants = _drafts[claim.claimId] ?? const LanGrants();
      await LanSharedService.instance.pairDecide(claim.claimId, decision, grants);
      await _refresh();
      if (!mounted) return;
      setState(() {
        _message = decision == 'approve' ? '已允许这一对' : '已拒绝这一对';
      });
    } on LanSharedException catch (e) {
      if (!mounted) return;
      setState(() {
        _message = e.message;
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// 吊销一把配对（立即生效）。
  Future<void> _revoke(String pairId) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _message = null;
    });
    try {
      await LanSharedService.instance.pairRevoke(pairId);
      await _refresh();
      if (!mounted) return;
      setState(() {
        _message = '已吊销这一把';
      });
    } on LanSharedException catch (e) {
      if (!mounted) return;
      setState(() {
        _message = e.message;
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// 消费侧：拿码去对端认领（认领 => 轮询 => 取票）。
  Future<void> _claimPeer() async {
    if (_busy) return;
    final code = _codeInput.text.trim();
    final host = _hostInput.text.trim();
    final port = int.tryParse(_portInput.text.trim()) ?? 0;
    if (code.length != 6) {
      setState(() {
        _message = '配对码是 6 位数字';
      });
      return;
    }
    if (host.isEmpty || port <= 0) {
      setState(() {
        _message = '对端地址还没填';
      });
      return;
    }
    setState(() {
      _busy = true;
      _message = '正在等对端确认……';
    });
    try {
      final res = await LanSharedService.instance.pairClaim(
        host: host,
        port: port,
        code: code,
        deviceId: (await _deviceId()) ?? '',
        deviceName: 'shadow-mobile',
        requested: lanRoutableCapabilities,
      );
      final state = (res['state'] as String?) ?? '';
      await _refresh();
      if (!mounted) return;
      setState(() {
        if (state == 'granted') {
          _message = '已配对（' +
              (res['peer_instance_name'] as String? ?? '对端') +
              '）';
        } else if (state == 'denied') {
          _message = '对方拒绝了这次配对';
        } else if (state == 'expired') {
          _message = '对方没有确认（认领已过期）';
        } else {
          _message = (res['error'] as String?) ?? '这一格没成';
        }
      });
    } on LanSharedException catch (e) {
      if (!mounted) return;
      setState(() {
        _message = e.message;
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// 忘掉本机这一边的票据。
  Future<void> _forget(String pairId) async {
    try {
      await LanSharedService.instance.pairTicketDelete(pairId);
      await _refresh();
    } on LanSharedException catch (e) {
      if (!mounted) return;
      setState(() {
        _message = e.message;
      });
    }
  }

  /// 消费侧请求客户端：按授权调对端一次推理。
  Future<void> _inferOnce(LanPairTicket ticket) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _message = null;
    });
    try {
      final result = await LanSharedService.instance.peerInfer(
        peerDeviceId: ticket.peerDeviceId,
        capability: 'llm',
        body: <String, dynamic>{
          'model': 'default',
          'input': <String, dynamic>{
            'messages': <Map<String, dynamic>>[
              <String, dynamic>{'role': 'user', 'content': '你好'},
            ],
          },
        },
        // ⚠️ 时间戳是**发起这一刻**的（不复用旧的）⇒ ⇒ 原生那一格会拿它
        // 对 120 秒窗口判一次（契约 §3.6）⇒ ⇒ 落在窗外就说真话，不发出去。
        timestamp: DateTime.now().millisecondsSinceEpoch ~/ 1000,
      );
      if (!mounted) return;
      setState(() {
        _message = '推理成功（' +
            result.model +
            '，' +
            result.latencyMs.toString() +
            ' ms）';
      });
    } on LanSharedException catch (e) {
      if (!mounted) return;
      setState(() {
        _message = e.message;
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// 扫对端（复用既有那条 mDNS 栈）。
  Future<void> _browse() async {
    try {
      final peers = await LanSharedService.instance.nativePeers(timeoutMs: 3000);
      if (!mounted) return;
      setState(() {
        _peers = peers;
        if (peers.isEmpty) _message = '附近没扫到对端（可以手填地址）';
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _message = '扫不到对端（可以手填地址）';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final enabled = _status['enabled'] == true;
    final host = (_status['host'] as String?) ?? '';
    final port = _status['port'];
    final address = host.isEmpty || port == null ? '' : host + ':' + port.toString();

    return Scaffold(
      appBar: AppBar(title: Text(l10n.lanPairTitle)),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: <Widget>[
          if (_message != null)
            Card(
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Text(_message!),
              ),
            ),
          _section(l10n.lanPairProviderTitle),
          SwitchListTile(
            title: Text(l10n.lanSharedEnable),
            subtitle: Text(l10n.lanSharedEnableHint),
            value: enabled,
            onChanged: _busy ? null : _setEnabled,
          ),
          if (address.isNotEmpty)
            ListTile(
              title: Text(l10n.lanPairAddress),
              subtitle: Text(address),
            ),
          ListTile(
            title: Text(l10n.lanPairBegin),
            subtitle: Text(l10n.lanPairCodeHint),
            trailing: const Icon(Icons.qr_code_2),
            onTap: _busy ? null : _pairBegin,
          ),
          if (_code != null)
            Card(
              child: ListTile(
                title: Text(l10n.lanPairCode),
                subtitle: Text(
                  _code! + '（' + (_codeExpiresAt ?? '') + ' 前有效）',
                ),
              ),
            ),
          if (_identityHint() != null)
            ListTile(
              dense: true,
              leading: const Icon(Icons.warning_amber),
              title: Text(l10nOf(context).lanPairIdentityUnavailable),
              subtitle: Text(l10nOf(context).lanPairIdentityUnavailableHint),
            ),
          _section(l10n.lanPairClaims),
          if (_claims.isEmpty) ListTile(title: Text(l10n.lanPairNoPending)),
          for (final claim in _claims) _claimTile(claim),
          _section(l10n.lanPairGrants),
          if (_grants.isEmpty) ListTile(title: Text(l10n.lanPairEmptyGrants)),
          for (final grant in _grants)
            ListTile(
              title: Text(grant.pairId + ' · ' + grant.peerInstanceName),
              subtitle: Text(
                grant.state + ' · ' + grant.grants.inferenceCapabilities.join(', '),
              ),
              trailing: IconButton(
                icon: const Icon(Icons.link_off),
                onPressed: _busy ? null : () => _revoke(grant.pairId),
              ),
            ),
          _section(l10n.lanPairConsumerTitle),
          ListTile(
            title: Text(l10n.lanPairHost),
            trailing: TextButton(
              onPressed: _busy ? null : _browse,
              child: Text(l10n.lanPairChoosePeer),
            ),
          ),
          for (final peer in _peers)
            ListTile(
              title: Text((peer['name'] as String?) ?? ''),
              subtitle: Text(
                (peer['host'] as String?) ?? '' +
                    ':' +
                    ((peer['port'] as num?)?.toString() ?? '0'),
              ),
              onTap: () {
                setState(() {
                  _hostInput.text = (peer['host'] as String?) ?? '';
                  _portInput.text = (peer['port'] as num?)?.toString() ?? '';
                });
              },
            ),
          TextField(
            controller: _hostInput,
            decoration: InputDecoration(labelText: l10n.lanPairHost),
          ),
          TextField(
            controller: _portInput,
            keyboardType: TextInputType.number,
            decoration: InputDecoration(labelText: l10n.lanPairPort),
          ),
          TextField(
            controller: _codeInput,
            keyboardType: TextInputType.number,
            decoration: InputDecoration(labelText: l10n.lanPairEnterCode),
          ),
          const SizedBox(height: 8),
          FilledButton(
            onPressed: _busy ? null : _claimPeer,
            child: Text(l10n.lanPairClaim),
          ),
          _section(l10n.lanPairTickets),
          if (_tickets.isEmpty) ListTile(title: Text(l10n.lanPairNoTickets)),
          for (final ticket in _tickets)
            ListTile(
              title: Text(ticket.peerInstanceName.isEmpty
                  ? ticket.peerDeviceId
                  : ticket.peerInstanceName),
              subtitle: Text(ticket.grants.inferenceCapabilities.join(', ')),
              trailing: Row(
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  IconButton(
                    icon: const Icon(Icons.play_arrow),
                    onPressed: _busy ? null : () => _inferOnce(ticket),
                  ),
                  IconButton(
                    icon: const Icon(Icons.delete_outline),
                    onPressed: () => _forget(ticket.pairId),
                  ),
                ],
              ),
            ),
          _section(l10n.lanPairAudit),
          if (_audit.isEmpty) ListTile(title: Text(l10n.lanPairNoAudit)),
          for (final record in _audit)
            ListTile(
              dense: true,
              title: Text(record.action + ' · ' + record.result),
              subtitle: Text(
                record.at +
                    ' · ' +
                    record.actor +
                    (record.reason == null ? '' : ' · ' + record.reason!),
              ),
            ),
        ],
      ),
    );
  }

  Widget _section(String title) => Padding(
        padding: const EdgeInsets.fromLTRB(0, 16, 0, 4),
        child: Text(
          title,
          style: const TextStyle(fontWeight: FontWeight.bold),
        ),
      );

  /// 一条待确认的认领（能力勾选就在这一格）。
  Widget _claimTile(LanPairClaim claim) {
    final draft = _drafts[claim.claimId] ?? const LanGrants();
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Text(claim.peerName.isEmpty ? claim.peerDeviceId : claim.peerName),
            Text(claim.peerDeviceId),
            // ⚠️ 状态是**解析了却看不见**的那一格 ⇒ ⇒ 显示出来（不许只存在数据里）。
            Text(l10nOf(context).lanPairClaimState(claim.state)),
            if (claim.requested.isNotEmpty) Text('想用：' + claim.requested.join(', ')),
            const Divider(),
            Text(l10nOf(context).lanPairCapabilities),
            _tierInference(claim.claimId, draft),
            _tierFiles(),
            _tierMemory(),
            _tierAgents(),
            const SizedBox(height: 8),
            Row(
              children: <Widget>[
                FilledButton(
                  onPressed: _busy ? null : () => _decide(claim, 'approve'),
                  child: Text(l10nOf(context).lanPairApprove),
                ),
                const SizedBox(width: 8),
                OutlinedButton(
                  onPressed: _busy ? null : () => _decide(claim, 'deny'),
                  child: Text(l10nOf(context).lanPairDeny),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  /// 模型推理这一档（逐项勾选）。
  Widget _tierInference(String claimId, LanGrants draft) {
    final chosen = draft.inferenceCapabilities.toSet();
    final l10n = l10nOf(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Text(l10n.lanPairTierInference),
        for (final capability in lanExposedCapabilities)
          CheckboxListTile(
            dense: true,
            title: Text(capability),
            subtitle: Text(lanCapabilityRoutes[capability] ?? ''),
            value: chosen.contains(capability),
            onChanged: lanRoutableCapabilities.contains(capability)
                ? (checked) {
                    final next = chosen.toSet();
                    if (checked == true) {
                      next.add(capability);
                    } else {
                      next.remove(capability);
                    }
                    setState(() {
                      _drafts[claimId] = draft.copyWith(
                        inferenceCapabilities: next.toList(),
                      );
                    });
                  }
                : null,
          ),
        // 留位的那几枚 ⇒ ⇒ 只标「留位」并锁上（不许勾 ⇒ 不许过授）。
        for (final capability in lanReservedCapabilities)
          ListTile(
            dense: true,
            title: Text(capability),
            subtitle: Text(l10n.lanPairReserved),
            trailing: const Icon(Icons.lock_outline),
            enabled: false,
          ),
      ],
    );
  }

  /// 模型文件分发这一档（第 3 刀才有路 => 这一刀不许勾）。
  Widget _tierFiles() => ListTile(
        dense: true,
        title: Text(l10nOf(context).lanPairTierFiles),
        subtitle: Text(l10nOf(context).lanPairTierPending),
        trailing: const Icon(Icons.lock_outline),
        enabled: false,
      );

  /// 记忆区这一档（v1 只给读 => 写模式那一格不给）。
  Widget _tierMemory() => ListTile(
        dense: true,
        title: Text(l10nOf(context).lanPairTierMemory),
        subtitle: Text(l10nOf(context).lanPairMemoryReadOnly),
        trailing: Checkbox(value: true, onChanged: null),
      );

  /// 逐个 agent 这一档（第 3 刀才有路 => 这一刀不许勾）。
  Widget _tierAgents() => ListTile(
        dense: true,
        title: Text(l10nOf(context).lanPairTierAgents),
        subtitle: Text(l10nOf(context).lanPairTierPending),
        trailing: const Icon(Icons.lock_outline),
        enabled: false,
      );

  /// **本机这一格的身份不可用**（≤12 且用户拒绝位置权限 ⇒ 读不到 Wi-Fi 名称）。
  ///
  /// ⚠️ 白名单条目里若含 ssid 维 ⇒ ⇒ 对方认领时会被 `identity_unavailable` 挡住
  /// ⇒ ⇒ **保持 fail-closed**（契约 §7 不变量 5）⇒ ⇒ 但**界面要说真话**：
  /// 不许让用户只看到一个裸 403。
  String? _identityHint() {
    final identity = _identity;
    if (identity == null) return null;
    if (identity.hasSsid) return null;
    final needsSsid = _entries.any((e) => e.require.contains('ssid'));
    if (!needsSsid) return null;
    return l10nOf(context).lanPairIdentityUnavailable;
  }

  /// 取本地化文案（**中文与英文都从 arb 来**）。
  AppLocalizations l10nOf(BuildContext context) => AppLocalizations.of(context)!;
}
