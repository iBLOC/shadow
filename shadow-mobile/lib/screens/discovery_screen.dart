import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../providers/ziti_config_provider.dart';
import '../router/app_router.dart';
import '../services/encephalon_endpoint.dart';
import '../services/error_reporter.dart';
import '../services/mdns_discovery.dart';
import '../services/ziti_config_service.dart';
import '../generated/l10n/app_localizations.dart';

/// 发现的设备信息
class DiscoveredDevice {
  final String id;
  final String name;
  final String host;
  final int port;
  final String type;
  final List<String> capabilities;
  final Map<String, String> metadata;

  DiscoveredDevice({
    required this.id,
    required this.name,
    required this.host,
    required this.port,
    this.type = 'agent',
    this.capabilities = const [],
    this.metadata = const {},
  });

  factory DiscoveredDevice.fromService(DiscoveredService service) {
    return DiscoveredDevice(
      id: '${service.host}:${service.port}',
      name: service.name,
      host: service.host,
      port: service.port,
      type: service.txtRecords['type'] ?? 'agent',
      capabilities: (service.txtRecords['capabilities'] ?? '').split(',').where((c) => c.isNotEmpty).toList(),
      metadata: Map<String, String>.from(service.txtRecords),
    );
  }

  String get url => 'http://$host:$port';
}

/// 发现状态
class DiscoveryState {
  final List<DiscoveredDevice> devices;
  final DiscoveredDevice? activeDevice;
  final bool isScanning;
  final String? error;
  final DateTime? lastScan;

  const DiscoveryState({
    this.devices = const [],
    this.activeDevice,
    this.isScanning = false,
    this.error,
    this.lastScan,
  });

  DiscoveryState copyWith({
    List<DiscoveredDevice>? devices,
    DiscoveredDevice? activeDevice,
    bool? isScanning,
    String? error,
    DateTime? lastScan,
    bool clearActive = false,
    bool clearError = false,
  }) {
    return DiscoveryState(
      devices: devices ?? this.devices,
      activeDevice: clearActive ? null : (activeDevice ?? this.activeDevice),
      isScanning: isScanning ?? this.isScanning,
      error: clearError ? null : (error ?? this.error),
      lastScan: lastScan ?? this.lastScan,
    );
  }
}

/// 发现状态管理
class DiscoveryNotifier extends StateNotifier<DiscoveryState> {
  DiscoveryNotifier() : super(const DiscoveryState());

  Future<void> startScan() async {
    state = state.copyWith(isScanning: true, clearError: true);
    try {
      final services = await MdnsDiscoveryService.discoverResonance(timeoutSeconds: 5);
      final devices = services.map((s) => DiscoveredDevice.fromService(s)).toList();
      state = state.copyWith(
        devices: devices,
        isScanning: false,
        lastScan: DateTime.now(),
      );
    } catch (e) {
      ErrorReporter.report(tag: 'discovery_screen', error: e);
      state = state.copyWith(
        isScanning: false,
        error: e.toString(),
      );
    }
  }

  void setActiveDevice(DiscoveredDevice? device) {
    state = state.copyWith(
      activeDevice: device,
      clearActive: device == null,
    );
  }

  void addManualDevice(DiscoveredDevice device) {
    final exists = state.devices.any((d) => d.id == device.id);
    if (!exists) {
      state = state.copyWith(
        devices: [...state.devices, device],
      );
    }
  }

  void removeDevice(String deviceId) {
    state = state.copyWith(
      devices: state.devices.where((d) => d.id != deviceId).toList(),
      clearActive: state.activeDevice?.id == deviceId,
    );
  }

  void clearError() {
    state = state.copyWith(clearError: true);
  }
}

/// 发现状态Provider
final discoveryProvider = StateNotifierProvider<DiscoveryNotifier, DiscoveryState>((ref) {
  return DiscoveryNotifier();
});

/// 发现页面
///
/// ## ⚠️ 门控（2026-12-04 用户裁定）
///
/// 「只有有了零信任才有设备发现，否则就只有本机」⇒ ⇒ 这一面**只在零信任
/// 开启时可用**：不自动扫描、不给「手动添加」、不给刷新按钮。
///
/// ⚠️ **深链也拦** —— 这一面不只从设置页那一行进来（`/discovery` 是可
/// 深链的路由）⇒ ⇒ 门控必须在这一面自己再判一次，不能只靠入口那一行不画。
///
/// ⚠️ **加载中 / 读不到 ⇒ ⇒ 不可用**（fail-closed）⇒ ⇒ 不给一个「看起来
/// 能扫其实没门」的面。
///
/// ⚠️ **传输仍是局域网 mDNS** —— 门控是**准入门**，不是加密传输；把发现
/// 搬到零信任传输上是另一笔账（见台账「仍然欠着的」）。
class DiscoveryPage extends ConsumerStatefulWidget {
  const DiscoveryPage({super.key});

  @override
  ConsumerState<DiscoveryPage> createState() => _DiscoveryPageState();
}

class _DiscoveryPageState extends ConsumerState<DiscoveryPage> {
  /// 已经自动扫过一次了吗（原来在 `initState` 里无条件扫 —— 那正是要摘的）。
  bool _started = false;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final discoveryState = ref.watch(discoveryProvider);

    final zitiAsync = ref.watch(zitiConfigProvider);
    final allowed = zitiAsync.maybeWhen(
      data: (config) => config.mode != ZitiMode.off,
      orElse: () => false,
    );

    // 第一次允许时自动扫一次（副作用排在帧后，不在 build 里直接打通道）。
    if (allowed && !_started) {
      _started = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        ref.read(discoveryProvider.notifier).startScan();
      });
    }

    return Scaffold(
      appBar: AppBar(
        title: Text(l10n.discoveryTitle),
        actions: [
          IconButton(
            icon: discoveryState.isScanning
                ? const SizedBox(
                    width: 20,
                    height: 20,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Icon(Icons.refresh),
            onPressed: (!allowed || discoveryState.isScanning)
                ? null
                : () => ref.read(discoveryProvider.notifier).startScan(),
          ),
        ],
      ),
      body: !allowed
          ? const _ZitiGateNotice()
          : Column(
              children: [
                // 错误提示
                if (discoveryState.error != null)
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(12),
                    margin: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: Colors.red.shade50,
                      borderRadius: BorderRadius.circular(8),
                      border: Border.all(color: Colors.red.shade200),
                    ),
                    child: Row(
                      children: [
                        Icon(Icons.error_outline, color: Colors.red.shade700, size: 20),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            discoveryState.error!,
                            style: TextStyle(color: Colors.red.shade700),
                          ),
                        ),
                        IconButton(
                          icon: const Icon(Icons.close, size: 18),
                          onPressed: () => ref.read(discoveryProvider.notifier).clearError(),
                        ),
                      ],
                    ),
                  ),

                // 扫描状态
                if (discoveryState.isScanning)
                  Padding(
                    padding: const EdgeInsets.all(16),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        const CircularProgressIndicator(),
                        const SizedBox(width: 16),
                        Text(l10n.discoveryScanning),
                      ],
                    ),
                  ),

                // 设备列表
                Expanded(
                  child: discoveryState.devices.isEmpty && !discoveryState.isScanning
                      ? Center(
                          child: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              Icon(
                                Icons.wifi_find,
                                size: 64,
                                color: Colors.grey.shade400,
                              ),
                              const SizedBox(height: 16),
                              Text(
                                l10n.discoveryNoDevices,
                                style: Theme.of(context).textTheme.titleMedium?.copyWith(
                                  color: Colors.grey.shade600,
                                ),
                              ),
                              const SizedBox(height: 8),
                              Text(
                                l10n.discoveryNoDevicesHint,
                                style: TextStyle(color: Colors.grey.shade500),
                              ),
                            ],
                          ),
                        )
                      : ListView.builder(
                          padding: const EdgeInsets.symmetric(horizontal: 16),
                          itemCount: discoveryState.devices.length,
                          itemBuilder: (context, index) {
                            final device = discoveryState.devices[index];
                            final isActive = discoveryState.activeDevice?.id == device.id;
                            return _DeviceCard(
                              device: device,
                              isActive: isActive,
                              onSetActive: () {
                                ref.read(discoveryProvider.notifier).setActiveDevice(device);
                              },
                              onRemove: () {
                                ref.read(discoveryProvider.notifier).removeDevice(device.id);
                              },
                            );
                          },
                        ),
                ),

                // 底部信息
                if (discoveryState.lastScan != null)
                  Padding(
                    padding: const EdgeInsets.all(16),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          l10n.discoveryLastScan('${discoveryState.lastScan!.hour}:${discoveryState.lastScan!.minute.toString().padLeft(2, '0')}'),
                          style: TextStyle(
                            fontSize: 12,
                            color: Colors.grey.shade500,
                          ),
                        ),
                        Text(
                          l10n.discoveryDeviceCount(discoveryState.devices.length),
                          style: TextStyle(
                            fontSize: 12,
                            color: Colors.grey.shade500,
                          ),
                        ),
                      ],
                    ),
                  ),
              ],
            ),
      floatingActionButton: allowed
          ? FloatingActionButton(
              onPressed: () => _showAddManualDialog(context),
              child: const Icon(Icons.add),
            )
          : null,
    );
  }

  void _showAddManualDialog(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final hostController = TextEditingController();
    // ⚠️ **不预填任何端口**（2026-12-10，桌面端随机端口那一刀）——
    // 桌面端那张面的端口**运行时才知道** ⇒ ⇒ 预填一个固定端口就是
    // 「假装知道」⇒ ⇒ 用户会以为连的是那台机器。
    final portController = TextEditingController();
    final nameController = TextEditingController();

    // ⚠️ **非法输入 ⇒ ⇒ 可见提示**（不许静默吞掉，也不许兜底端口）。
    String? hostError;
    String? portError;

    showDialog(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: Text(l10n.discoveryAddManually),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: hostController,
                decoration: InputDecoration(
                  labelText: l10n.commonHostAddress,
                  hintText: '192.168.1.100',
                  errorText: hostError,
                ),
              ),
              const SizedBox(height: 16),
              TextField(
                controller: portController,
                decoration: InputDecoration(
                  labelText: l10n.commonPort,
                  // ⚠️ 只说**合法区间** —— 不宣称任何默认端口。
                  hintText: '1-65535',
                  errorText: portError,
                ),
                keyboardType: TextInputType.number,
              ),
              const SizedBox(height: 16),
              TextField(
                controller: nameController,
                decoration: InputDecoration(
                  labelText: l10n.discoveryDeviceNameOptional,
                  hintText: 'My Shadow Node',
                ),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(context).pop(),
              child: Text(l10n.cancel),
            ),
            ElevatedButton(
              onPressed: () {
                final host = hostController.text.trim();
                final portText = portController.text.trim();
                final name = nameController.text.trim();

                if (host.isEmpty) {
                  setDialogState(() => hostError = l10n.commonHostRequired);
                  return;
                }
                // ⚠️ **端口不许兜底**（2026-12-10）—— 空 / 非数字 / 越界
                // ⇒ ⇒ **可见提示** ⇒ ⇒ 不许默认端口（那会让用户以为连上了
                // 别的东西）⇒ ⇒ 解析走**共用**的那一处。
                final parsed = parseHostPort('$host:$portText');
                if (parsed == null) {
                  setDialogState(() => portError = l10n.commonInvalidEndpoint);
                  return;
                }
                setDialogState(() {
                  hostError = null;
                  portError = null;
                });
                ref.read(discoveryProvider.notifier).addManualDevice(
                  DiscoveredDevice(
                    id: parsed.hostPort,
                    name: name.isNotEmpty ? name : parsed.hostPort,
                    host: parsed.host,
                    port: parsed.port,
                  ),
                );
                Navigator.of(context).pop();
              },
              child: Text(l10n.commonAdd),
            ),
          ],
        ),
      ),
    );
  }
}

/// 零信任没开时的门控面 —— **把「为什么不能用」说清楚**，并给一条去设置的路。
///
/// ⚠️ 这不是「预期内交互的提示」（那一族不许加噪音）—— 这是**功能不可用**
/// 的状态说明：用户点进来看到空屏却不知道为什么 ⇒ ⇒ 才是噪音。
class _ZitiGateNotice extends StatelessWidget {
  const _ZitiGateNotice();

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(Icons.shield_outlined, size: 56, color: Colors.grey.shade400),
            const SizedBox(height: 16),
            Text(
              l10n.discoveryRequiresZiti,
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.titleMedium?.copyWith(
                color: Colors.grey.shade700,
              ),
            ),
            const SizedBox(height: 8),
            Text(
              l10n.discoveryRequiresZitiDesc,
              textAlign: TextAlign.center,
              style: TextStyle(color: Colors.grey.shade600),
            ),
            const SizedBox(height: 16),
            FilledButton(
              onPressed: () => context.push(AppRoutes.settings),
              child: Text(l10n.discoveryGoToSettings),
            ),
          ],
        ),
      ),
    );
  }
}

/// 设备卡片组件
class _DeviceCard extends StatelessWidget {
  final DiscoveredDevice device;
  final bool isActive;
  final VoidCallback onSetActive;
  final VoidCallback onRemove;

  const _DeviceCard({
    required this.device,
    required this.isActive,
    required this.onSetActive,
    required this.onRemove,
  });

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(
                  _getDeviceIcon(),
                  color: isActive ? Colors.green : Colors.grey,
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        device.name,
                        style: const TextStyle(
                          fontWeight: FontWeight.bold,
                          fontSize: 16,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        device.url,
                        style: TextStyle(
                          fontSize: 12,
                          color: Colors.grey.shade600,
                          fontFamily: 'monospace',
                        ),
                      ),
                    ],
                  ),
                ),
                if (isActive)
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                    decoration: BoxDecoration(
                      color: Colors.green.shade100,
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Text(
                      AppLocalizations.of(context)!.discoveryActive,
                      style: TextStyle(
                        fontSize: 12,
                        color: Colors.green.shade700,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ),
              ],
            ),
            if (device.capabilities.isNotEmpty) ...[
              const SizedBox(height: 12),
              Wrap(
                spacing: 8,
                children: device.capabilities.map((cap) {
                  return Chip(
                    label: Text(
                      cap.toUpperCase(),
                      style: const TextStyle(fontSize: 10),
                    ),
                    backgroundColor: Colors.blue.shade50,
                    labelStyle: TextStyle(color: Colors.blue.shade700),
                  );
                }).toList(),
              ),
            ],
            const SizedBox(height: 12),
            Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                if (!isActive)
                  TextButton(
                    onPressed: onSetActive,
                    child: Text(AppLocalizations.of(context)!.discoverySetActive),
                  ),
                TextButton(
                  onPressed: onRemove,
                  style: TextButton.styleFrom(
                    foregroundColor: Colors.red,
                  ),
                  child: Text(AppLocalizations.of(context)!.commonRemove),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  IconData _getDeviceIcon() {
    switch (device.type) {
      case 'engine':
        return Icons.memory;
      case 'router':
        return Icons.router;
      case 'agent':
      default:
        return Icons.computer;
    }
  }
}
