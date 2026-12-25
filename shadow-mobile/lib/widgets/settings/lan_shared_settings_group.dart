import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shadcn_ui/shadcn_ui.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../providers/encephalon_provider.dart';
import '../../screens/lan_shared_pairing_screen.dart';
import '../../services/lan_shared.dart';
import '../../services/mdns_discovery.dart';
import 'astryx_controls.dart';
import 'settings_row.dart';

/// 局域网大脑共享 —— **开关 + 当前网络身份（只读）+ 白名单（一键加/删）**。
///
/// ## 为什么这一组是「开箱即用」
///
/// 用户可能不了解网络基础 => 界面上没有任何网段输入框
/// => 网段与 Wi-Fi 名字由系统自动识别，白名单由系统自动建议
/// => 用户只需要点一下。
///
/// ## 降级必须说真话
///
/// 读不到 Wi-Fi 名字（权限没批 / Android 12 及以下用户拒绝）=> 显示
/// 「读不到 Wi-Fi 名称 => 只能按网段判定」=> 不放行、不假装读到了。
///
/// ## 第 1 刀补的
///
/// ❶ 白名单表改由**原生那一格持有**（Kotlin 侧落盘）=> 这里**异步**读。
/// ❷ 共享开关失败**不许长得像成功**=> 原生报错 ⇒ 这里说真话。
/// ❸ 配对入口（发起 / 输码 / 确认 / 吊销）=> 单独一页。
class LanSharedSettingsGroup extends ConsumerStatefulWidget {
  const LanSharedSettingsGroup({super.key});

  @override
  ConsumerState<LanSharedSettingsGroup> createState() =>
      _LanSharedSettingsGroupState();
}

class _LanSharedSettingsGroupState extends ConsumerState<LanSharedSettingsGroup> {
  /// 当前网络身份（读不到就是 null => 界面说「读不到」）。
  LanNetworkIdentity? _identity;

  /// 白名单条目（**原生那一份**）。
  List<LanSharedEntry> _entries = <LanSharedEntry>[];

  /// 共享开关此刻的真假 —— **原生那一格是持有者**（null = 读不到 ⇒ ⇒ 退回本地镜像）。
  ///
  /// ⚠️ 本地那一份只是镜像 ⇒ ⇒ 原生开着、本地还关着的时候
  /// ⇒ ⇒ **界面不许说「关」**（那台机器其实正被局域网用着）。
  bool? _nativeEnabled;

  /// 附近的大脑设备（复用既有那条 mDNS 栈 —— 不新起一个 DNS-SD 实现）。
  List<DiscoveredService> _peers = const [];

  /// 正在做一件异步的事（防止连点）。
  bool _busy = false;

  /// 失败时的那句话（**说真话**）。
  String? _message;

  @override
  void initState() {
    super.initState();
    _refresh();
  }

  /// 重读身份、条目与附近设备。
  Future<void> _refresh() async {
    final identity = await LanSharedService.instance.identity(
      deviceIdResolver: _deviceId,
    );
    final peers = await _discoverPeers();
    List<LanSharedEntry> entries = <LanSharedEntry>[];
    try {
      entries = (await LanSharedService.instance.loadTable()).entries;
    } on LanSharedException {
      // ⚠️ 读不到就是读不到 => 界面显示「什么都没配」（不假装有）。
      entries = <LanSharedEntry>[];
    }
    // ⚠️ 开关那一格**听原生**（原生是持有者）⇒ ⇒ 本地镜像只当兜底。
    final nativeEnabled = await LanSharedService.instance.nativeEnabled();
    if (!mounted) return;
    setState(() {
      _identity = identity;
      _peers = peers;
      _entries = entries;
      _nativeEnabled = nativeEnabled;
    });
  }

  /// 本机 device_id —— 只有大脑知道（/shadow/v1/identity）=> 读不到就是 null。
  Future<String?> _deviceId() async {
    try {
      final identity = await ref.read(encephalonClientProvider).getIdentity();
      return identity.device;
    } catch (_) {
      return null;
    }
  }

  /// 附近的大脑设备 —— 既有那条泛化 mDNS 入口（真端口解析）。
  Future<List<DiscoveredService>> _discoverPeers() async {
    for (final serviceType in const ['_ibloc-brain._tcp', '_shadow._tcp']) {
      try {
        final found = await MdnsDiscoveryService.discover(
          serviceType: serviceType,
          timeoutSeconds: 3,
        );
        if (found.isNotEmpty) return found;
      } catch (_) {
        // ⚠️ 读不到就是读不到 => 不假装有设备（也不崩）。
      }
    }
    return const [];
  }

  /// 对端的 device_id —— 从 mDNS 的 TXT 里取（读不到 => 不许编）。
  String? _peerDeviceId(DiscoveredService peer) {
    for (final key in const ['device_id', 'device', 'id']) {
      final value = peer.txtRecords[key];
      if (value != null && value.isNotEmpty) return value;
    }
    return null;
  }

  /// 一键把一个对端加进白名单（条目由系统自动建议 => 用户零输入）。
  Future<void> _addPeer(DiscoveredService peer) async {
    final deviceId = _peerDeviceId(peer);
    // ⚠️ 读不到对端身份 => 不许加（加了也匹配不上 => 失败长得像成功）。
    if (deviceId == null) return;
    final identity = _identity ?? const LanNetworkIdentity();
    try {
      await LanSharedService.instance.addEntry(
        LanSharedService.instance.suggest(deviceId, identity),
      );
      await _refresh();
    } on LanSharedException catch (e) {
      if (!mounted) return;
      setState(() {
        _message = e.message;
      });
    }
  }

  /// 删一条（用户显式撤销这一格）。
  Future<void> _remove(String entryId) async {
    try {
      await LanSharedService.instance.deleteEntry(entryId);
      await _refresh();
    } on LanSharedException catch (e) {
      if (!mounted) return;
      setState(() {
        _message = e.message;
      });
    }
  }

  /// 开关（**失败不许长得像成功**）。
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

  /// 打开配对那一页（发起 / 输码 / 确认 / 吊销 / 消费）。
  void _openPairing() {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => const LanSharedPairingScreen(),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final service = LanSharedService.instance;
    final identity = _identity;
    final entries = _entries;
    // ⚠️ **原生读得到就听原生的**（原生是持有者）⇒ ⇒ 本地镜像只当兜底。
    final enabled = resolveSharedEnabled(
      nativeEnabled: _nativeEnabled,
      localEnabled: service.enabled,
    );

    final children = <Widget>[
      // 开关 —— 默认关。
      SettingsRow(
        title: l10n.lanSharedEnable,
        icon: Icons.lan_outlined,
        subtitle: l10n.lanSharedEnableHint,
        trailing: SettingSwitch(
          label: l10n.lanSharedEnable,
          value: enabled,
          onChanged: _setEnabled,
        ),
      ),
      const SettingSeparator(),
      // 配对入口 —— 第 1 刀补的那一页。
      SettingsRow(
        title: l10n.lanPairTitle,
        icon: Icons.qr_code_2,
        subtitle: l10n.lanPairTitleHint,
        trailing: SettingIconButton(
          icon: const Icon(Icons.chevron_right, size: 18),
          label: l10n.lanPairTitle,
          onPressed: _openPairing,
        ),
      ),
      if (_message != null) ...<Widget>[
        const SettingSeparator(),
        SettingsRow(
          title: _message!,
          icon: Icons.info_outline,
        ),
      ],
      const SettingSeparator(),
      // 当前网络身份 —— 只读（不许用户手输网段）。
      SettingsRow(
        title: l10n.lanSharedCurrent,
        icon: Icons.wifi,
        subtitle: _identityText(l10n, identity),
      ),
    ];

    // 降级说真话 —— 读不到哪一维就明说降级到哪一维。
    final degraded = _degradedText(l10n, identity);
    if (degraded != null) {
      children.add(const SettingSeparator());
      children.add(
        SettingsRow(
          title: l10n.lanSharedDegraded,
          icon: Icons.warning_amber,
          subtitle: degraded,
        ),
      );
    }

    // 附近设备 —— 一键加进白名单。
    children.add(const SettingSeparator());
    children.add(
      SettingsRow(
        title: l10n.lanSharedPeers,
        icon: Icons.radar,
        subtitle: _peers.isEmpty ? l10n.lanSharedNoPeers : null,
      ),
    );
    for (final peer in _peers) {
      final deviceId = _peerDeviceId(peer);
      children.add(
        Padding(
          padding: const EdgeInsets.fromLTRB(24, 0, 16, 8),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  peer.name.isEmpty ? peer.host : peer.name,
                  style: ShadTheme.of(context).textTheme.small,
                ),
              ),
              SettingButton(
                label: l10n.lanSharedAdd,
                // ⚠️ 读不到对端身份 => 按钮不给（不给点了没反应的按钮）。
                onPressed: deviceId == null ? null : () => _addPeer(peer),
              ),
            ],
          ),
        ),
      );
    }

    // 白名单条目 —— 一键加、一键删。
    children.add(const SettingSeparator());
    children.add(
      SettingsRow(
        title: l10n.lanSharedEntries,
        icon: Icons.shield_outlined,
        subtitle: entries.isEmpty ? l10n.lanSharedEmpty : null,
      ),
    );
    for (final entry in entries) {
      children.add(
        SettingsRow(
          title: entry.peerDeviceId,
          dense: true,
          subtitle: l10n.lanSharedEntryDims(entry.require.join(' + ')),
          trailing: SettingIconButton(
            icon: const Icon(Icons.delete_outline, size: 18),
            label: l10n.lanSharedRemove,
            onPressed: () => _remove(entry.id),
          ),
        ),
      );
    }

    return SettingsBlock(children: children);
  }

  /// 当前网络身份那一行的只读文本。
  String _identityText(AppLocalizations l10n, LanNetworkIdentity? identity) {
    if (identity == null) return l10n.lanSharedIdentityUnknown;
    final parts = <String>[];
    if (identity.hasSsid) {
      parts.add(l10n.lanSharedCurrentWifi(identity.ssid!));
    }
    if (identity.hasCidr) {
      parts.add(l10n.lanSharedCurrentCidr(identity.cidr!));
    }
    if (parts.isEmpty) {
      parts.add(l10n.lanSharedCurrentKind(identity.kind));
    }
    return parts.join('  ·  ');
  }

  /// 降级说明（null = 没降级）。
  String? _degradedText(AppLocalizations l10n, LanNetworkIdentity? identity) {
    if (identity == null) return l10n.lanSharedIdentityUnknown;
    if (identity.kind == 'cellular') return l10n.lanSharedCellular;
    if (!identity.hasCidr) return l10n.lanSharedNoCidr;
    if (!identity.hasSsid) return l10n.lanSharedNoSsid;
    return null;
  }
}
