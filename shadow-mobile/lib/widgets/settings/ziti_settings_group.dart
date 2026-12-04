import 'package:astryx_ui/astryx_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shadcn_ui/shadcn_ui.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../providers/ziti_config_provider.dart';
import '../../services/ziti_config_service.dart';
import '../../theme/app_tokens.g.dart';
import 'astryx_controls.dart';
import 'settings_row.dart';

/// **零信任配置** —— 「这台手机在零信任网里扮演什么角色」的可视化设置面。
///
/// ## 它回答用户什么问题
///
/// 「我要不要让这台手机连到零信任网？连的是哪台？用哪份身份？」
///
/// ## ⚠️ 保存 ≠ 生效（必须在界面上说清）
///
/// 零信任角色是**启动时**定死的（宿主在 nativeStart 之前决定这次是
/// 客户端／发布者／普通本地）⇒ ⇒ 保存只落盘，**重启 App 后生效**。
/// 不写这条 ⇒ ⇒ 「开了开关却没反应」会被当成坏了。
///
/// ## ⚠️ 凭据不在这里填
///
/// shadow key / admin token 走宿主自己那两把钥匙（App 私有目录），
/// **不在这份配置里**（配置落盘被拷走也换不来门）。
///
/// ## 2026-12-04：换成设置页的**行语言**
///
/// 原来这张卡是「裸标题 ＋ Wrap 按钮 ＋ 常驻 textarea」—— 与同一页其它组
/// （`SettingsRow` 行）**不是一套皮**，也没有行级留白 ⇒ ⇒ 用户点名「卡片
/// 样式混乱」的主要来源之一。现在四格都是行：
///
///   ① 角色（行尾下拉）② 服务名（行尾输入框）
///   ③ 身份（行尾导入／删除；**导入面板按需展开** —— 不再常驻一个 120px 的
///      textarea 占着版面）④ 保存（副标题写「重启生效」）。
///
/// ## ⚠️ 读的是**与门控同一份** provider
///
/// 卡片**不自己再读一遍盘**：它 watch [zitiConfigProvider]（设备发现那道门
/// 读的就是它）⇒ ⇒ 门控与卡片不会各说一套；保存／导入／删除之后两格 provider
/// 都作废。
///
/// ⚠️ 原来这里读失败就整张卡静默消失（`!_loaded ⇒ SizedBox.shrink`）⇒ ⇒
/// 用户以为「没有零信任这一格」⇒ ⇒ 失败长得像「本来就没有」。现在读不到会
/// **说出来**。
class ZitiSettingsGroup extends ConsumerStatefulWidget {
  const ZitiSettingsGroup({super.key});

  @override
  ConsumerState<ZitiSettingsGroup> createState() => _ZitiSettingsGroupState();
}

class _ZitiSettingsGroupState extends ConsumerState<ZitiSettingsGroup> {
  final ZitiConfigService _service = ZitiConfigService();
  final TextEditingController _serviceCtl = TextEditingController();
  final TextEditingController _pasteCtl = TextEditingController();

  /// 本地可编辑的那一份（用户改了还没保存的也在里面）。
  ZitiConfig _config = const ZitiConfig();

  /// 已经从 provider 播过种了吗 —— 只播一次，之后用户改的是本地那份
  /// （否则一次 invalidate 就把没保存的输入冲掉了）。
  bool _seeded = false;
  bool _busy = false;
  bool _saved = false;
  bool _importOpen = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _seed();
  }

  @override
  void dispose() {
    _serviceCtl.dispose();
    _pasteCtl.dispose();
    super.dispose();
  }

  /// 把 provider 那一份播种进本地可编辑状态（只播一次）。
  Future<void> _seed() async {
    try {
      final config = await ref.read(zitiConfigProvider.future);
      if (!mounted || _seeded) return;
      setState(() {
        _seeded = true;
        _config = config;
        _serviceCtl.text = config.service;
      });
    } catch (error) {
      // 读不到 ⇒ build 里那格会说真话（configAsync.hasError ⇒ zitiLoadFailed）
      // ⇒ ⇒ 但**这里不能一声不响** —— 空 catch ＝失败被吞
      // （failure-masking 闸 D1：catch-block-empty）⇒ ⇒ 把错说给日志听。
      debugPrint('零信任配置读不到：$error');
    }
  }

  /// 选角色（**还没保存** —— 保存才落盘）。
  void _pickMode(ZitiMode mode) {
    setState(() {
      _config = ZitiConfig(
        mode: mode,
        service: _serviceCtl.text.trim(),
        identityPath: _config.identityPath,
      );
      _saved = false;
      _error = null;
    });
  }

  /// 导入身份（粘贴的那段 JSON）。
  Future<void> _importIdentity() async {
    setState(() {
      _busy = true;
      _error = null;
      _saved = false;
    });
    try {
      final result = await _service.importIdentity(_pasteCtl.text);
      // ⚠️ 导入完**立刻**把身份路径记进配置 ⇒ ⇒ 否则宿主读到的还是
      // 「没有身份」⇒ ⇒ 「导入成功但没生效」。
      await _service.save(
        ZitiConfig(
          mode: _config.mode,
          service: _serviceCtl.text.trim(),
          identityPath: result.identityPath,
        ),
      );
      if (!mounted) return;
      setState(() {
        _config = ZitiConfig(
          mode: _config.mode,
          service: _serviceCtl.text.trim(),
          identityPath: result.identityPath,
        );
        _pasteCtl.clear();
        _importOpen = false;
      });
      _invalidateProviders();
    } on ZitiConfigException catch (e) {
      if (!mounted) return;
      setState(() => _error = e.message);
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = l10nOf(context).zitiImportFailed);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// 删掉身份文件。
  Future<void> _clearIdentity() async {
    setState(() {
      _busy = true;
      _error = null;
      _saved = false;
    });
    try {
      await _service.clearIdentity();
      if (!mounted) return;
      setState(() {
        _config = ZitiConfig(
          mode: _config.mode,
          service: _serviceCtl.text.trim(),
        );
      });
      _invalidateProviders();
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = l10nOf(context).zitiImportFailed);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// 保存（**只落盘**；生效要重启 App）。
  Future<void> _save() async {
    setState(() {
      _busy = true;
      _error = null;
      _saved = false;
    });
    try {
      final next = ZitiConfig(
        mode: _config.mode,
        service: _serviceCtl.text.trim(),
        identityPath: _config.identityPath,
      );
      await _service.save(next);
      if (!mounted) return;
      setState(() {
        _config = next;
        _saved = true;
      });
      _invalidateProviders();
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = l10nOf(context).zitiSaveFailed);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// 落盘之后两格 provider 都要作废 —— **门控读的就是它们**
  /// （设置页那一行、发现页整面、这张卡的摘要）。
  void _invalidateProviders() {
    ref.invalidate(zitiConfigProvider);
    ref.invalidate(zitiIdentitySummaryProvider);
  }

  AppLocalizations l10nOf(BuildContext context) =>
      AppLocalizations.of(context)!;

  String _modeLabel(AppLocalizations l10n, ZitiMode mode) {
    switch (mode) {
      case ZitiMode.off:
        return l10n.zitiModeOff;
      case ZitiMode.client:
        return l10n.zitiModeClient;
      case ZitiMode.server:
        return l10n.zitiModeServer;
    }
  }

  /// 角色那一行的副标题 —— **每一档自己解释自己**（原来是一句笼统的
  /// 「选完要保存」，既没说清三档各自是什么，也把「重启生效」藏到了卡尾）。
  String _modeDescription(AppLocalizations l10n, ZitiMode mode) {
    switch (mode) {
      case ZitiMode.off:
        return l10n.zitiModeOffDesc;
      case ZitiMode.client:
        return l10n.zitiModeClientDesc;
      case ZitiMode.server:
        return l10n.zitiModeServerDesc;
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = l10nOf(context);
    final theme = ShadTheme.of(context);

    final configAsync = ref.watch(zitiConfigProvider);
    final summaryAsync = ref.watch(zitiIdentitySummaryProvider);

    // 加载中 ⇒ 整张卡先不画（与原来一致）；读不到 ⇒ 画出来 + 说真话。
    if (!_seeded && !configAsync.hasError) {
      return const SizedBox.shrink();
    }

    final loadError = configAsync.hasError ? l10n.zitiLoadFailed : null;
    final summary = summaryAsync.valueOrNull;
    final summaryText = summary == null
        ? l10n.zitiIdentityNone
        : (summary.id == null || summary.id!.isEmpty
            ? l10n.zitiIdentityLoadedNoId(summary.ztApi)
            : l10n.zitiIdentityLoaded(summary.ztApi, summary.id!));
    final errorText = _error ?? loadError;

    return SettingsBlock(
      children: [
        // ① 角色 —— 行尾下拉（与 TTS 引擎、能力授权同一套装配形状）。
        SettingsRow(
          title: l10n.zitiMode,
          subtitle: _modeDescription(l10n, _config.mode),
          icon: Icons.shield_outlined,
          trailing: SizedBox(
            width: 150,
            child: ShadSelect<ZitiMode>(
              initialValue: _config.mode,
              selectedOptionBuilder: (context, value) =>
                  Text(_modeLabel(l10n, value)),
              options: [
                ShadOption(value: ZitiMode.off, child: Text(l10n.zitiModeOff)),
                ShadOption(
                  value: ZitiMode.client,
                  child: Text(l10n.zitiModeClient),
                ),
                ShadOption(
                  value: ZitiMode.server,
                  child: Text(l10n.zitiModeServer),
                ),
              ],
              // ⚠️ ShadSelect 的 onChanged 给的是**可空**值（关掉下拉也回
              // 调）⇒ ⇒ 空值不当成「选了某一档」。
              onChanged: (value) {
                if (value != null && !_busy) _pickMode(value);
              },
            ),
          ),
        ),
        // ② 服务名
        SettingsRow(
          title: l10n.zitiService,
          subtitle: l10n.zitiServiceHint,
          icon: Icons.dns_outlined,
          trailing: SizedBox(
            width: 150,
            child: SettingField(
              controller: _serviceCtl,
              placeholder: l10n.zitiServicePlaceholder,
              onChanged: (value) {
                setState(() {
                  _config = ZitiConfig(
                    mode: _config.mode,
                    service: value.trim(),
                    identityPath: _config.identityPath,
                  );
                  _saved = false;
                });
              },
            ),
          ),
        ),
        // ③ 身份 —— 行尾两颗按钮；**导入面板按需展开**。
        SettingsRow(
          title: l10n.zitiIdentity,
          subtitle: summaryText,
          icon: Icons.badge_outlined,
          trailing: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              SettingButton(
                label: _importOpen ? l10n.cancel : l10n.zitiImport,
                variant: _importOpen ? AstryxButtonVariant.ghost : null,
                onPressed: _busy
                    ? null
                    : () => setState(() => _importOpen = !_importOpen),
              ),
              const SizedBox(width: AppTokens.spaceSm),
              SettingButton(
                label: l10n.zitiClearIdentity,
                variant: AstryxButtonVariant.ghost,
                onPressed: _busy || summary == null ? null : _clearIdentity,
              ),
            ],
          ),
        ),
        if (_importOpen)
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppTokens.spaceLg,
              AppTokens.spaceSm,
              AppTokens.spaceLg,
              AppTokens.spaceMd,
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  l10n.zitiIdentityImportTitle,
                  style: theme.textTheme.small.copyWith(
                    fontWeight: FontWeight.w600,
                  ),
                ),
                const SizedBox(height: AppTokens.spaceSm),
                SizedBox(
                  height: 120,
                  child: SettingTextarea(
                    controller: _pasteCtl,
                    placeholder: l10n.zitiIdentityPlaceholder,
                  ),
                ),
                const SizedBox(height: AppTokens.spaceSm),
                SettingButton(
                  label: l10n.zitiImport,
                  onPressed: _busy ? null : _importIdentity,
                ),
                const SizedBox(height: AppTokens.spaceXs),
                Text(
                  l10n.zitiIdentityHint,
                  style: theme.textTheme.small.copyWith(
                    color: theme.colorScheme.mutedForeground,
                  ),
                ),
              ],
            ),
          ),
        // ④ 保存 —— 副标题就是「重启生效」那句（原来它躺在卡尾的小字里）。
        SettingsRow(
          title: l10n.save,
          subtitle: _saved ? l10n.zitiSavedHint : l10n.zitiRestartHint,
          icon: Icons.save_outlined,
          trailing: SettingButton(
            label: l10n.save,
            onPressed: _busy ? null : _save,
          ),
        ),
        if (errorText != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppTokens.spaceLg,
              AppTokens.spaceSm,
              AppTokens.spaceLg,
              AppTokens.spaceMd,
            ),
            child: Text(
              errorText,
              style: theme.textTheme.small.copyWith(
                color: theme.colorScheme.destructive,
              ),
            ),
          ),
        Padding(
          padding: const EdgeInsets.fromLTRB(
            AppTokens.spaceLg,
            AppTokens.spaceSm,
            AppTokens.spaceLg,
            AppTokens.spaceMd,
          ),
          child: Text(
            l10n.zitiSecretHint,
            style: theme.textTheme.small.copyWith(
              color: theme.colorScheme.mutedForeground,
            ),
          ),
        ),
      ],
    );
  }
}
