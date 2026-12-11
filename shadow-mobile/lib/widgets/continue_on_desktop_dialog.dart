import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../generated/l10n/app_localizations.dart';
import '../providers/telencephalon_provider.dart';
import '../services/endbrain_endpoint.dart';
import '../services/session_transfer_service.dart';
import '../theme/app_colors.dart';

enum ContinueDesktopPhase {
  idle,
  probing,
  selecting,
  preparing,
  sending,
  success,
  failed,
}

class ContinueDesktopState {
  final List<DiscoveredPeer> peers;
  final DiscoveredPeer? selectedPeer;
  final ContinueDesktopPhase phase;
  final String? error;
  final int messageCount;
  final int payloadSize;
  final bool isLoading;
  final String sessionId;

  ContinueDesktopState({
    this.peers = const [],
    this.selectedPeer,
    this.phase = ContinueDesktopPhase.idle,
    this.error,
    this.messageCount = 0,
    this.payloadSize = 0,
    this.isLoading = true,
    this.sessionId = '',
  });

  ContinueDesktopState copyWith({
    List<DiscoveredPeer>? peers,
    DiscoveredPeer? selectedPeer,
    ContinueDesktopPhase? phase,
    String? error,
    int? messageCount,
    int? payloadSize,
    bool? isLoading,
    String? sessionId,
  }) {
    return ContinueDesktopState(
      peers: peers ?? this.peers,
      selectedPeer: selectedPeer ?? this.selectedPeer,
      phase: phase ?? this.phase,
      error: error,
      messageCount: messageCount ?? this.messageCount,
      payloadSize: payloadSize ?? this.payloadSize,
      isLoading: isLoading ?? this.isLoading,
      sessionId: sessionId ?? this.sessionId,
    );
  }
}

class ContinueDesktopNotifier extends StateNotifier<ContinueDesktopState> {
  final SessionTransferService _service;

  ContinueDesktopNotifier(this._service, String sessionId)
    : super(ContinueDesktopState(sessionId: sessionId)) {
    _discoverPeers();
  }

  Future<void> _discoverPeers() async {
    try {
      final peers = await _service.discoverPeers();
      state = state.copyWith(
        peers: peers,
        selectedPeer: peers.isNotEmpty ? peers.first : null,
        isLoading: false,
        phase: ContinueDesktopPhase.selecting,
      );
    } catch (e) {
      state = state.copyWith(
        error: e.toString(),
        isLoading: false,
        phase: ContinueDesktopPhase.failed,
      );
    }
  }

  void selectPeer(DiscoveredPeer peer) {
    state = state.copyWith(selectedPeer: peer);
  }

  Future<void> addManualPeer(String host, int port) async {
    state = state.copyWith(
      isLoading: true,
      phase: ContinueDesktopPhase.probing,
    );
    try {
      final peer = await _service.probePeer('http://$host:$port');
      final newPeers = [...state.peers, peer];
      state = state.copyWith(
        peers: newPeers,
        selectedPeer: peer,
        isLoading: false,
        phase: ContinueDesktopPhase.selecting,
      );
    } catch (e) {
      state = state.copyWith(
        error: 'Failed to connect: $e',
        isLoading: false,
        phase: ContinueDesktopPhase.failed,
      );
    }
  }

  Future<void> migrate() async {
    if (state.selectedPeer == null || state.sessionId.isEmpty) return;

    state = state.copyWith(phase: ContinueDesktopPhase.preparing, error: null);

    try {
      final export = await _service.exportSession(state.sessionId);
      final messageCount = export.messages.length;
      final sizeBytes = export.sizeBytes;

      state = state.copyWith(
        messageCount: messageCount,
        payloadSize: sizeBytes,
        phase: ContinueDesktopPhase.sending,
      );

      await _service.importSession(export);

      state = state.copyWith(phase: ContinueDesktopPhase.success);
    } catch (e) {
      state = state.copyWith(
        error: e.toString(),
        phase: ContinueDesktopPhase.failed,
      );
    }
  }

  Future<void> retry() async {
    state = state.copyWith(
      isLoading: true,
      error: null,
      phase: ContinueDesktopPhase.idle,
    );
    await _discoverPeers();
  }
}

final sessionTransferServiceProvider = Provider<SessionTransferService>((ref) {
  final telencephalon = ref.watch(telencephalonClientProvider);
  // ⚠️ export 说的是 **prefrontal 方言**（`/api/sessions/*`）—— 嵌入式
  // 端脑面上**没有**这条路由（真机实测 404，2026-11-01）⇒ 地址必须跟
  // 「**配置里那个端脑**」走（与记忆面同一事实源），**不能**写死任何
  // 端口（桌面端那张面的端口**运行时才知道**，且**那一刀已在同一分支提交**（3f4f30f7，**未推远端**））。
  // 没配 ⇒ ⇒ 就是**未配置** ⇒ ⇒ export 会**明确报错**（不许兜底）。
  // `state.connection` 在内嵌大脑接管期间仍指配置值 —— 正是这里要的。
  final connection = ref.watch(telencephalonProvider).connection;
  return SessionTransferService(
    baseUrl: connection.baseUrl,
    telencephalon: telencephalon,
  );
});

final continueDesktopProvider =
    StateNotifierProvider.autoDispose<
      ContinueDesktopNotifier,
      ContinueDesktopState
    >((ref) {
      return ContinueDesktopNotifier(SessionTransferService(), '');
    });

void initContinueDesktopDialog(WidgetRef ref, String sessionId) {
  if (ref.read(continueDesktopProvider).sessionId != sessionId) {
    ref.invalidate(continueDesktopProvider);
  }
}

class _ContinueOnDesktopDialogView extends ConsumerWidget {
  final String sessionId;

  const _ContinueOnDesktopDialogView({required this.sessionId});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(continueDesktopProvider);
    final l10n = AppLocalizations.of(context)!;
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return DraggableScrollableSheet(
      initialChildSize: 0.6,
      minChildSize: 0.4,
      maxChildSize: 0.9,
      expand: false,
      builder: (context, scrollController) {
        return Container(
          decoration: BoxDecoration(
            color: isDark ? AppColors.darkSurface : AppColors.lightSurface,
            borderRadius: const BorderRadius.vertical(top: Radius.circular(16)),
          ),
          child: Column(
            children: [
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  border: Border(
                    bottom: BorderSide(
                      color: isDark
                          ? AppColors.darkBorder
                          : AppColors.lightBorder,
                    ),
                  ),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        const Icon(Icons.swap_horiz),
                        const SizedBox(width: 8),
                        Text(
                          l10n.continueDesktopTitle,
                          style: Theme.of(context).textTheme.titleLarge,
                        ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Text(
                      l10n.continueDesktopDescription,
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                        color: isDark
                            ? AppColors.darkTextSecondary
                            : AppColors.lightTextSecondary,
                      ),
                    ),
                  ],
                ),
              ),
              Expanded(
                child: state.isLoading
                    ? const Center(child: CircularProgressIndicator())
                    : _buildContent(context, ref, state, l10n),
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _buildContent(
    BuildContext context,
    WidgetRef ref,
    ContinueDesktopState state,
    AppLocalizations l10n,
  ) {
    if (state.phase == ContinueDesktopPhase.failed && state.error != null) {
      return _ErrorView(
        error: state.error!,
        onRetry: ref.read(continueDesktopProvider.notifier).retry,
      );
    }

    if (state.peers.isEmpty && state.phase == ContinueDesktopPhase.selecting) {
      return _EmptyPeersView(
        onAddManually: ref.read(continueDesktopProvider.notifier).addManualPeer,
      );
    }

    if (state.phase == ContinueDesktopPhase.success) {
      return _SuccessView(peerName: state.selectedPeer?.name ?? '');
    }

    if (state.phase == ContinueDesktopPhase.preparing ||
        state.phase == ContinueDesktopPhase.sending) {
      return _ProgressView(
        phase: state.phase,
        peerName: state.selectedPeer?.name ?? '',
        messageCount: state.messageCount,
        payloadSize: state.payloadSize,
      );
    }

    final notifier = ref.read(continueDesktopProvider.notifier);
    return _PeerListView(
      peers: state.peers,
      selectedPeer: state.selectedPeer,
      onSelect: notifier.selectPeer,
      onConfirm: notifier.migrate,
      onAddManually: notifier.addManualPeer,
    );
  }
}

class _PeerListView extends StatefulWidget {
  final List<DiscoveredPeer> peers;
  final DiscoveredPeer? selectedPeer;
  final void Function(DiscoveredPeer) onSelect;
  final VoidCallback onConfirm;
  final void Function(String host, int port) onAddManually;

  const _PeerListView({
    required this.peers,
    this.selectedPeer,
    required this.onSelect,
    required this.onConfirm,
    required this.onAddManually,
  });

  @override
  State<_PeerListView> createState() => _PeerListViewState();
}

class _PeerListViewState extends State<_PeerListView> {
  final _manualController = TextEditingController();
  bool _showManualInput = false;

  /// ⚠️ **手动端点填错时的可见提示**（2026-12-10）—— 端口非法（空 /
  ///   非数字 / 越界）⇒ ⇒ **给用户看得见的提示** ⇒ ⇒ **不许**静默兜底
  ///   到任何端口（那会让用户以为连上了别的东西）。
  String? _manualError;

  @override
  void dispose() {
    _manualController.dispose();
    super.dispose();
  }

  /// 手动端点 ⇒ 解析（**共用** `endbrain_endpoint.parseHostPort`）⇒ ⇒
  /// 非法 ⇒ ⇒ **可见提示**，**不兜底**任何端口。
  void _submitManual() {
    final parsed = parseHostPort(_manualController.text);
    if (parsed == null) {
      setState(() {
        _manualError = AppLocalizations.of(context)!.commonInvalidEndpoint;
      });
      return;
    }
    setState(() => _manualError = null);
    widget.onAddManually(parsed.host, parsed.port);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;

    return Column(
      children: [
        Expanded(
          child: ListView.builder(
            padding: const EdgeInsets.all(16),
            itemCount: widget.peers.length,
            itemBuilder: (context, index) {
              final peer = widget.peers[index];
              final isSelected = widget.selectedPeer?.id == peer.id;

              return Card(
                color: isSelected
                    ? Theme.of(context).colorScheme.primaryContainer
                    : null,
                child: ListTile(
                  leading: Icon(
                    Icons.computer,
                    color: isSelected
                        ? Theme.of(context).colorScheme.primary
                        : null,
                  ),
                  title: Text(peer.name),
                  subtitle: Text(peer.url),
                  trailing: isSelected
                      ? Icon(
                          Icons.check_circle,
                          color: Theme.of(context).colorScheme.primary,
                        )
                      : null,
                  onTap: () => widget.onSelect(peer),
                ),
              );
            },
          ),
        ),
        Padding(
          padding: const EdgeInsets.all(16),
          child: OutlinedButton.icon(
            onPressed: () =>
                setState(() => _showManualInput = !_showManualInput),
            icon: const Icon(Icons.add),
            label: Text(l10n.addManually),
          ),
        ),
        if (_showManualInput)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _manualController,
                    decoration: InputDecoration(
                      // ⚠️ **不预填任何端口** —— 桌面端那张面的端口运行时
                      // 才知道（且那一刀**已在同一分支提交**（3f4f30f7，**未推远端**））⇒ ⇒ 这里只说**形状**。
                      hintText: 'host:port',
                      labelText: l10n.endpoint,
                      errorText: _manualError,
                    ),
                    onChanged: (_) {
                      if (_manualError != null) {
                        setState(() => _manualError = null);
                      }
                    },
                  ),
                ),
                IconButton(
                  onPressed: _submitManual,
                  icon: const Icon(Icons.add),
                ),
              ],
            ),
          ),
        Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              Expanded(
                child: OutlinedButton(
                  onPressed: () => Navigator.of(context).pop(),
                  child: Text(l10n.cancel),
                ),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: FilledButton(
                  onPressed: widget.selectedPeer != null
                      ? widget.onConfirm
                      : null,
                  child: Text(l10n.continueDesktopConfirm),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _EmptyPeersView extends StatefulWidget {
  final void Function(String host, int port) onAddManually;

  const _EmptyPeersView({required this.onAddManually});

  @override
  State<_EmptyPeersView> createState() => _EmptyPeersViewState();
}

class _EmptyPeersViewState extends State<_EmptyPeersView> {
  final _controller = TextEditingController();

  /// ⚠️ **手动端点填错时的可见提示**（2026-12-10）—— 与
  ///   `_PeerListViewState._manualError` 同一口径。
  String? _error;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  /// 手动端点 ⇒ 解析（**共用** `endbrain_endpoint.parseHostPort`）⇒ ⇒
  /// 非法 ⇒ ⇒ **可见提示**，**不兜底**任何端口。
  void _submit() {
    final parsed = parseHostPort(_controller.text);
    if (parsed == null) {
      setState(() {
        _error = AppLocalizations.of(context)!.commonInvalidEndpoint;
      });
      return;
    }
    setState(() => _error = null);
    widget.onAddManually(parsed.host, parsed.port);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(
            Icons.computer_outlined,
            size: 48,
            color: isDark
                ? AppColors.darkTextSecondary
                : AppColors.lightTextSecondary,
          ),
          const SizedBox(height: 16),
          Text(
            l10n.continueDesktopNoPeers,
            style: Theme.of(context).textTheme.titleMedium,
          ),
          const SizedBox(height: 24),
          TextField(
            controller: _controller,
            decoration: InputDecoration(
              // ⚠️ **不预填任何端口** —— 桌面端那张面的端口运行时才知道。
              hintText: 'host:port',
              labelText: l10n.endpoint,
              errorText: _error,
              suffixIcon: IconButton(
                icon: const Icon(Icons.add),
                onPressed: _submit,
              ),
            ),
            onChanged: (_) {
              if (_error != null) setState(() => _error = null);
            },
          ),
        ],
      ),
    );
  }
}

class _ProgressView extends StatelessWidget {
  final ContinueDesktopPhase phase;
  final String peerName;
  final int messageCount;
  final int payloadSize;

  const _ProgressView({
    required this.phase,
    required this.peerName,
    required this.messageCount,
    required this.payloadSize,
  });

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final kb = (payloadSize / 1024).round();

    return Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const CircularProgressIndicator(),
          const SizedBox(height: 24),
          if (messageCount > 0)
            Text(
              l10n.continueDesktopMessageCount(messageCount),
              style: Theme.of(context).textTheme.bodyMedium,
            ),
          if (kb > 0)
            Text(
              l10n.continueDesktopSizeKb(kb),
              style: Theme.of(context).textTheme.bodySmall,
            ),
          const SizedBox(height: 16),
          Text(
            phase == ContinueDesktopPhase.preparing
                ? l10n.continueDesktopPreparing
                : l10n.continueDesktopInProgress(peerName),
            style: Theme.of(context).textTheme.titleMedium,
          ),
        ],
      ),
    );
  }
}

class _SuccessView extends StatelessWidget {
  final String peerName;

  const _SuccessView({required this.peerName});

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;

    return Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(Icons.check_circle, size: 48, color: AppColors.success),
          const SizedBox(height: 16),
          Text(
            l10n.continueDesktopSuccess(peerName),
            style: Theme.of(context).textTheme.titleMedium,
            textAlign: TextAlign.center,
          ),
          const SizedBox(height: 24),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(),
            child: Text(l10n.confirm),
          ),
        ],
      ),
    );
  }
}

class _ErrorView extends StatelessWidget {
  final String error;
  final VoidCallback onRetry;

  const _ErrorView({required this.error, required this.onRetry});

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;

    return Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(Icons.error_outline, size: 48, color: AppColors.error),
          const SizedBox(height: 16),
          Text(
            l10n.continueDesktopError(error),
            style: Theme.of(context).textTheme.titleMedium
                ?.copyWith(color: AppColors.error),
            textAlign: TextAlign.center,
          ),
          const SizedBox(height: 24),
          Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              OutlinedButton(
                onPressed: () => Navigator.of(context).pop(),
                child: Text(l10n.cancel),
              ),
              const SizedBox(width: 16),
              FilledButton(onPressed: onRetry, child: Text(l10n.retry)),
            ],
          ),
        ],
      ),
    );
  }
}

Future<void> showContinueOnDesktopDialog(
  BuildContext context,
  String sessionId,
) async {
  return showModalBottomSheet(
    context: context,
    isScrollControlled: true,
    builder: (ctx) {
      return ProviderScope(
        overrides: [
          continueDesktopProvider.overrideWith(
            // ⚠️ 用**带真实配置**的 service（含配置端点 + 真 client），
            // 别再裸 `SessionTransferService()` —— 那个的 export **没有
            // 地址**（未配置 ⇒ ⇒ 明确报错，**不许**兜底到任何端口）。
            (ref) => ContinueDesktopNotifier(
              ref.read(sessionTransferServiceProvider),
              sessionId,
            ),
          ),
        ],
        child: Builder(
          builder: (ctx) {
            return _ContinueOnDesktopDialogView(sessionId: sessionId);
          },
        ),
      );
    },
  );
}
