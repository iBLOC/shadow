import 'package:astryx_ui/astryx_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;
import 'package:shadcn_ui/shadcn_ui.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../providers/telencephalon_provider.dart';
import '../../services/app_config_service.dart';
import '../../services/encephalon/encephalon_mobile_provider.dart';
import '../../services/mdns_discovery.dart';
import '../../services/telencephalon/telencephalon_client.dart';
import '../../theme/app_tokens.g.dart';
import 'astryx_controls.dart';
import 'settings_row.dart';

/// **局域网大脑发现** —— 2026-11-13 删「端脑地址手工表单」时说好的
/// 「发现式选择器」（那一刀的台账：U+3532）。
///
/// ## 它回答用户什么问题
///
/// 「这台手机不用内嵌大脑了，要连**局域网里另一台**（桌面端）的大脑 ——
/// 有哪台可选？连上之后凭据从哪来？」
///
/// ## 流程（扫 → 选 → 探活 → 贴凭据 → 落槽）
///
/// ❶ **扫**：mDNS `_ibloc-brain._tcp`（桌面端开「局域网发现」后自报）。
/// ❷ **选**：点一台 ⇒ **探活** `GET /.well-known/agent.json`（open 门，
///    不带凭据）⇒ 确认「真是端脑」并显示它的名字。探活用**短命
///    client**——不打当前连接（那可能还指着别处）。
/// ❸ **贴凭据**：admin token（写门只认它；从桌面端设置页复制）＋
///    影子锁（可选）。
/// ❹ **落槽**：写 [`AppConfigService`] 的既有配置槽（BaseUrl/AdminToken/
///    ShadowKey/BackendSource）⇒ `setConfiguredEndpoint`（它的第一个
///    生产调用方）⇒ 内嵌已占着就 `releaseAgentSurface` 交还给配置。
///    **立即生效**（不用重启）。
///
/// ## ⚠️ 失败不许装死
///
/// 扫描失败 / 探活失败都是**显式错误文案**（`check-failure-masking.mjs`
/// R3/R4 专抓「catch → 空列表」那一族）—— 「没扫到」与「扫描坏了」
/// 在界面上是两种说法。
///
/// ## ⚠️ LAN 上是明文 HTTP
///
/// 凭据头在局域网内可见（本刀欠账：TLS/配对握手另刀）⇒ 警示写在界面上。
class LanBrainSettingsGroup extends ConsumerStatefulWidget {
  const LanBrainSettingsGroup({super.key});

  @override
  ConsumerState<LanBrainSettingsGroup> createState() =>
      _LanBrainSettingsGroupState();
}

class _LanBrainSettingsGroupState extends ConsumerState<LanBrainSettingsGroup> {
  final TextEditingController _tokenCtl = TextEditingController();
  final TextEditingController _shadowCtl = TextEditingController();

  bool _loaded = false;
  String? _currentSource;
  String? _currentUrl;

  bool _scanning = false;
  List<DiscoveredService> _results = const [];
  String? _error;

  /// 正在探活的那台（实例名）；探活结果与失败原因按名字记账。
  String? _probingName;
  final Map<String, AgentCard> _probeCards = {};
  final Map<String, String> _probeErrors = {};

  DiscoveredService? _selected;
  bool _saving = false;
  bool _saved = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _tokenCtl.dispose();
    _shadowCtl.dispose();
    super.dispose();
  }

  AppLocalizations l10nOf(BuildContext context) => AppLocalizations.of(context)!;

  Future<void> _load() async {
    final cfg = AppConfigService();
    if (!mounted) return;
    setState(() {
      _currentSource = cfg.telencephalonBackendSource;
      _currentUrl = cfg.telencephalonBaseUrl;
      _loaded = true;
    });
  }

  /// 扫描局域网大脑（桌面端开着「局域网发现」才会出现在这里）。
  Future<void> _scan() async {
    setState(() {
      _scanning = true;
      _error = null;
      _results = const [];
      _probeCards.clear();
      _probeErrors.clear();
      _selected = null;
      _saved = false;
    });
    try {
      // ⚠️ 泛化入口 + 本刀的服务类型常量（与桌面端逐字一致，闸钉着）。
      final found = await MdnsDiscoveryService.discover(
        serviceType: MdnsDiscoveryService.brainServiceType,
        timeoutSeconds: 5,
      );
      if (!mounted) return;
      setState(() => _results = found);
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _scanning = false);
    }
  }

  /// 探活「点中的那一台」—— 短命 client 打**它**的 agent card（open 门）。
  Future<void> _probe(DiscoveredService service) async {
    if (service.host.isEmpty || service.port <= 0) {
      setState(() {
        _selected = null;
        _error = l10nOf(context).lanBrainProbeFail;
      });
      return;
    }
    setState(() {
      _selected = service;
      _probingName = service.name;
      _probeErrors.remove(service.name);
      _saved = false;
      _error = null;
    });
    final probeClient = http.Client();
    try {
      final probe = TelencephalonClient(
        baseUrl: service.brainBaseUrl,
        client: probeClient,
      );
      final card = await probe.health().timeout(const Duration(seconds: 6));
      final parsed = AgentCard.fromJson(card);
      if (!mounted) return;
      setState(() {
        _probeCards[service.name] = parsed;
        _probingName = null;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _probeErrors[service.name] = e.toString();
        _probingName = null;
      });
    } finally {
      probeClient.close();
    }
  }

  /// 连接选中的那台 —— 写配置槽 ＋ 交还 client。
  Future<void> _connect() async {
    final service = _selected;
    if (service == null) return;
    final l10n = l10nOf(context);
    // ⚠️ admin token 必填（写门只认它）—— 不收「空凭据也保存」：
    // 那会让「连上了但什么都打不开」长得像成功。
    final token = _tokenCtl.text.trim();
    if (token.isEmpty) {
      setState(() => _error = l10n.lanBrainTokenRequired);
      return;
    }
    final shadow = _shadowCtl.text.trim();
    final url = service.brainBaseUrl;
    setState(() {
      _saving = true;
      _error = null;
      _saved = false;
    });
    try {
      final cfg = AppConfigService();
      // ⚠️ **先落盘，再动 client** —— `releaseAgentSurface` 复原读的就是
      // 配置；顺序反了会把旧地址再指回去。
      await cfg.setTelencephalonBaseUrl(url);
      await cfg.setTelencephalonAdminToken(token);
      await cfg.setTelencephalonShadowKey(shadow);
      await cfg.setTelencephalonBackendSource('lan');
      final notifier = ref.read(telencephalonProvider.notifier);
      // state 的「配置事实」先更新（`setConfiguredEndpoint` 的第一个生产调用方）；
      // 内嵌大脑已占着指针时再 `releaseAgentSurface` 交还给配置。
      notifier.setConfiguredEndpoint(url, token, shadowKey: shadow);
      notifier.releaseAgentSurface();
      if (!mounted) return;
      setState(() {
        _currentSource = 'lan';
        _currentUrl = url;
        _saved = true;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  /// 回到内嵌大脑 —— 清掉来源标记 ⇒ `refreshStatus()` 立刻重跑接管
  /// （内嵌大脑在跑的话马上指回来；没在跑就等它下次启动）。
  Future<void> _backToEmbedded() async {
    setState(() {
      _saving = true;
      _error = null;
      _saved = false;
    });
    try {
      await AppConfigService().setTelencephalonBackendSource(null);
      await ref.read(encephalonMobileProvider.notifier).refreshStatus();
      if (!mounted) return;
      setState(() {
        _currentSource = null;
        _saved = true;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = l10nOf(context);
    final theme = ShadTheme.of(context);

    if (!_loaded) {
      return const SizedBox.shrink();
    }

    final isLan = _currentSource == 'lan';

    return SettingsBlock(
      children: [
        // ① 当前状态
        Text(
          isLan
              ? l10n.lanBrainCurrent(_currentUrl ?? '?')
              : l10n.lanBrainEmbeddedActive,
          style: theme.textTheme.small.copyWith(
            color: theme.colorScheme.mutedForeground,
          ),
        ),
        const SizedBox(height: AppTokens.spaceSm),
        // ② 扫描
        Row(
          children: [
            SettingButton(
              label: _scanning ? l10n.lanBrainScanning : l10n.lanBrainScan,
              onPressed: _scanning ? null : _scan,
            ),
          ],
        ),
        const SizedBox(height: AppTokens.spaceSm),
        if (_results.isEmpty && !_scanning)
          Text(
            l10n.lanBrainNone,
            style: theme.textTheme.small.copyWith(
              color: theme.colorScheme.mutedForeground,
            ),
          ),
        for (final service in _results) ...[
          _deviceTile(context, service),
          const SizedBox(height: AppTokens.spaceXs),
        ],
        if (_error != null) ...[
          const SizedBox(height: AppTokens.spaceSm),
          Text(
            _error!,
            style: theme.textTheme.small.copyWith(
              color: theme.colorScheme.destructive,
            ),
          ),
        ],
        // ③ 选中 ⇒ 凭据
        if (_selected != null) ...[
          const SettingSeparator(
            margin: EdgeInsets.symmetric(vertical: AppTokens.spaceMd),
          ),
          _label(context, l10n.lanBrainSelected(_selected!.name)),
          const SizedBox(height: AppTokens.spaceSm),
          if (_probingName == _selected!.name)
            Text(
              l10n.lanBrainProbing,
              style: theme.textTheme.small.copyWith(
                color: theme.colorScheme.mutedForeground,
              ),
            )
          else if (_probeErrors[_selected!.name] != null)
            Text(
              l10n.lanBrainProbeFail,
              style: theme.textTheme.small.copyWith(
                color: theme.colorScheme.destructive,
              ),
            )
          else if (_probeCards[_selected!.name] != null)
            Text(
              l10n.lanBrainProbeOk(_probeCards[_selected!.name]!.name),
              style: theme.textTheme.small.copyWith(
                color: theme.colorScheme.mutedForeground,
              ),
            ),
          const SizedBox(height: AppTokens.spaceSm),
          _label(context, l10n.lanBrainAdminToken),
          const SizedBox(height: AppTokens.spaceSm),
          SettingField(
            controller: _tokenCtl,
            placeholder: l10n.lanBrainAdminTokenPlaceholder,
          ),
          const SizedBox(height: AppTokens.spaceXs),
          Text(
            l10n.lanBrainTokenHint,
            style: theme.textTheme.small.copyWith(
              color: theme.colorScheme.mutedForeground,
            ),
          ),
          const SizedBox(height: AppTokens.spaceSm),
          _label(context, l10n.lanBrainShadowKeyOptional),
          const SizedBox(height: AppTokens.spaceSm),
          SettingField(
            controller: _shadowCtl,
            placeholder: l10n.lanBrainShadowKeyPlaceholder,
          ),
          const SizedBox(height: AppTokens.spaceSm),
          Row(
            children: [
              SettingButton(
                label: l10n.lanBrainConnect,
                onPressed: _saving ? null : _connect,
              ),
              if (_saved) ...[
                const SizedBox(width: AppTokens.spaceSm),
                Text(
                  l10n.lanBrainConnected,
                  style: theme.textTheme.small.copyWith(
                    color: theme.colorScheme.mutedForeground,
                  ),
                ),
              ],
            ],
          ),
        ],
        // ④ 回到内嵌
        if (isLan) ...[
          const SettingSeparator(
            margin: EdgeInsets.symmetric(vertical: AppTokens.spaceMd),
          ),
          SettingButton(
            label: l10n.lanBrainBackToEmbedded,
            variant: AstryxButtonVariant.ghost,
            onPressed: _saving ? null : _backToEmbedded,
          ),
        ],
        const SizedBox(height: AppTokens.spaceSm),
        Text(
          l10n.lanBrainCleartextWarning,
          style: theme.textTheme.small.copyWith(
            color: theme.colorScheme.destructive,
          ),
        ),
      ],
    );
  }

  Widget _deviceTile(BuildContext context, DiscoveredService service) {
    final l10n = l10nOf(context);
    final theme = ShadTheme.of(context);
    final selected = _selected?.name == service.name;
    final probeError = _probeErrors[service.name];
    final card = _probeCards[service.name];
    return InkWell(
      onTap: _probingName == null ? () => _probe(service) : null,
      child: Container(
        padding: const EdgeInsets.all(AppTokens.spaceSm),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(AppTokens.radiusSm),
          border: Border.all(
            color: selected
                ? theme.colorScheme.primary
                : theme.colorScheme.border,
          ),
        ),
        child: Row(
          children: [
            Icon(
              Icons.dns_outlined,
              size: 18,
              color: theme.colorScheme.mutedForeground,
            ),
            const SizedBox(width: AppTokens.spaceSm),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    service.name,
                    style: theme.textTheme.small.copyWith(
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  Text(
                    service.brainBaseUrl,
                    style: theme.textTheme.small.copyWith(
                      color: theme.colorScheme.mutedForeground,
                    ),
                  ),
                  if (probeError != null)
                    Text(
                      l10n.lanBrainProbeFail,
                      style: theme.textTheme.small.copyWith(
                        color: theme.colorScheme.destructive,
                      ),
                    )
                  else if (card != null)
                    Text(
                      l10n.lanBrainProbeOk(card.name),
                      style: theme.textTheme.small.copyWith(
                        color: theme.colorScheme.mutedForeground,
                      ),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _label(BuildContext context, String text) {
    final theme = ShadTheme.of(context);
    return Text(
      text,
      style: theme.textTheme.small.copyWith(
        color: theme.colorScheme.foreground,
        fontWeight: FontWeight.w600,
      ),
    );
  }
}
