// SPDX-License-Identifier: Apache-2.0
//
// v2.8 — Smart customer service screen.
//
// shadow-esp32 mic → USB Audio IN → phone ASR → LLM → TTS →
// USB Audio OUT → shadow-esp32 speaker (local hears)
// + TTS → phone cellular TX → remote caller hears.
//
// The "smart" part: AI auto-answer toggle; LLM handles the
// conversation with the caller using shadow-esp32 mic as the
// primary audio source.
//
// No InCallService needed — the phone's native call UI handles
// the cellular call. The AI processing is a separate pipeline
// activated from this screen.

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:flutter_ai_toolkit/flutter_ai_toolkit.dart';

import '../providers/ai/brain_llm_provider.dart';
import '../providers/brain_model_source_provider.dart';
import '../providers/mode_provider.dart';
import '../services/encephalon/encephalon_mobile_provider.dart';
import '../services/usb_audio_routing_service.dart';
import '../generated/l10n/app_localizations.dart';

class CustomerServiceScreen extends ConsumerStatefulWidget {
  const CustomerServiceScreen({super.key});

  @override
  ConsumerState<CustomerServiceScreen> createState() => _CSState();
}

class _CSState extends ConsumerState<CustomerServiceScreen> {
  bool _aiAutoAnswer = true;
  bool _routingToShadow = false;

  @override
  void initState() {
    super.initState();
    _mirrorRoute();
  }

  Future<void> _mirrorRoute() async {
    final svc = UsbAudioRoutingService();
    try {
      final routes = await svc.currentRoutes();
      final shadow = routes.firstWhere(
        (r) => r.isShadowEsp32,
        orElse: () => const UsbAudioRoute(
          deviceName: '',
          deviceId: 0,
          isUsb: false,
          isShadowEsp32: false,
        ),
      );
      if (shadow.deviceId != 0 && mounted) {
        await svc.routeTo(shadow.deviceId);
        setState(() => _routingToShadow = true);
      }
    } catch (_) {}
  }

  /// **当前对话默认的那一枚**（云端或本地；null = 没点名 ⇒ 由大脑挑）。
  ///
  /// ⚠️ **候选面 = 云端 ∪ 本地**（2026-12-03「本地也要按枚选」刀）——
  /// 本地那一枚也是候选 ⇒ ⇒ 只读云端那份 ⇒ ⇒ `resolve` 找不到本地那枚
  /// ⇒ ⇒ 回落成「没点名」⇒ ⇒ 聊天请求不带 `model` ⇒ ⇒ 用户选的那枚
  /// 在聊天面板不生效。
  ///
  /// ⚠️ **读的是**候选**面**（不是生效值）—— 生效值由 `resolve` 算，
  /// 候选面只用来「找到那一枚」。
  BrainModelOption? _currentEffectiveChatModel() {
    final options = [
      ...(ref.read(brainProviderOptionsProvider).value ??
          const <BrainModelOption>[]),
      ...(ref.read(brainLocalChatOptionsProvider).value ??
          const <BrainModelOption>[]),
    ];
    return BrainModelSource.resolve(
      ref.read(brainModelSourceProvider).source,
      options,
    );
  }

  /// **当前对话默认的模型 id**（请求体里 `model` 字段点名它）。
  ///
  /// ⚠️⚠️ **这一格是「用户选的东西」的读者**（2026-12-03）—— 手机这条
  /// 路直进 neuron's `adapter_dispatch` ⇒ ⇒ `model` 字段是那一格唯一的
  /// 指向 ⇒ ⇒ 不带 ⇒ ⇒ 大脑按「第一个已注册的」回 ⇒ ⇒ 选哪一枚在聊天
  /// 面板都不生效（失败长得像成功）。
  ///
  /// ⚠️ **本地那一枚** ⇒ id 就是 neuron 注册表里的裸名（原样点名）。
  String? _currentChatModel() {
    final effective = _currentEffectiveChatModel();
    if (effective == null) return null;
    final id = effective.model.trim();
    return id.isEmpty ? null : id;
  }

  /// 带图/视频的那一问用哪个模型发（null = 不回落，按路由默认发）。
  ///
  /// 规则（2026-12-03「默认视觉模型」刀）：
  /// - **没配视觉默认** ⇒ null —— 上游真不支持图片就响亮报错（那是真话，
  ///   静默换模型＝藏掉「这枚模型看不了图」这件事）；
  /// - **当前对话默认本身能看图** ⇒ null —— 用不着回落；
  /// - **其余**（明确是纯文本 / 能力标注未知 / 本地权重）⇒ 视觉默认的
  ///   上游模型 id —— 回落方向永远安全（视觉模型能吃图；不回落可能 400）。
  String? _visionModelFallback(bool hasMedia) {
    if (!hasMedia) return null;
    // 视觉默认：大脑面那份当前值为真源；本地 durable 副本兜底（大脑面
    // 还没回读时，用户配过的值不该被当成「没配」）。
    final visionDefault =
        ref.read(brainModelDefaultsProvider).valueOrNull?.defaults['vision'] ??
            ref.read(brainModelSourceProvider).capabilityDefaults['vision'];
    final model = (visionDefault ?? '').trim();
    if (model.isEmpty) return null;

    // 当前对话默认能不能看图 —— 选项列表读不到（大脑没起 / 还在加载）
    // ⇒ 能力未知 ⇒ 往能接住的那边走（回落）。
    final effective = _currentEffectiveChatModel();
    if (effective != null &&
        effective.chatCategory == ModelChatCategory.vision) {
      return null; // 当前这枚自己就能看图。
    }
    return model;
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final route = ref.watch(shadowOutputRouteProvider);

    return Scaffold(
      appBar: AppBar(
        title: Text(l10n.customerServiceMode),
        actions: [
          IconButton(
            tooltip: l10n.openVoiceAssistant,
            icon: const Icon(Icons.mic),
            onPressed: () {
              ref.read(shadowOperationModeProvider.notifier).state =
                  ShadowOperationMode.voiceAssistant;
              context.go('/voice');
            },
          ),
          IconButton(
            tooltip: l10n.openLiveStreamMode,
            icon: const Icon(Icons.live_tv),
            onPressed: () {
              ref.read(shadowOperationModeProvider.notifier).state =
                  ShadowOperationMode.liveStream;
              context.go('/livestream');
            },
          ),
        ],
      ),
      body: Column(
        children: [
          // ---- Status bar --------------------------
          _buildStatusBar(l10n, route),
          // ---- AI processing surface ----------------
          Expanded(
            child: LlmChatView(
              // 推理归 neuron 管 —— 进程内管线，本地/云端由大脑目录与路由决定。
              provider: BrainLlmProvider(
                service: ref.read(encephalonMobileServiceProvider),
                failureText: () => l10n.encephalonInferFailed,
                audioHint: () => l10n.voiceNoteBrainAsrPending,
                // 带图/视频的那一问：当前对话默认看不了图 ⇒ 换「默认视觉
                // 模型」发（闭包每次发送现算 —— 读当下那份配置）。
                visionModelOverride: _visionModelFallback,
                // ⚠️ **当前对话默认的那一枚**（云端或本地）⇒ ⇒ 请求体
                // 必须点名它 ⇒ ⇒ 否则大脑按「第一个已注册的」回 ⇒ ⇒
                // 用户选哪一枚在聊天面板都不生效。
                chatModelOverride: _currentChatModel,
              ),
              enableAttachments: true,
              enableVoiceNotes: true,
              welcomeMessage: l10n.customerServiceHint,
              suggestions: [l10n.whatCanYouHelp, l10n.howAudioWorks],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildStatusBar(AppLocalizations l10n, ShadowOutputRoute route) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      color: Theme.of(context).colorScheme.surfaceContainerHighest,
      child: Row(
        children: [
          // Mic indicator: shadow-esp32 mic as input
          if (_routingToShadow || route == ShadowOutputRoute.shadowEsp32)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
              decoration: BoxDecoration(
                color: Colors.green.withOpacity(0.15),
                borderRadius: BorderRadius.circular(4),
                border: Border.all(color: Colors.green),
              ),
              child: const Text(
                'shadow-esp32 mic',
                style: TextStyle(color: Colors.green, fontSize: 12),
              ),
            ),
          const SizedBox(width: 12),
          // Speaker indicator
          Text(
            _routeLabel(route),
            style: TextStyle(
              color: route == ShadowOutputRoute.shadowEsp32
                  ? Colors.green
                  : Colors.grey,
              fontSize: 12,
            ),
          ),
          const Spacer(),
          // AI auto-answer toggle
          Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(l10n.aiAutoAnswer, style: const TextStyle(fontSize: 12)),
              Switch(
                value: _aiAutoAnswer,
                onChanged: (v) => setState(() => _aiAutoAnswer = v),
                activeThumbColor: Colors.green,
              ),
            ],
          ),
        ],
      ),
    );
  }

  String _routeLabel(ShadowOutputRoute r) {
    return switch (r) {
      ShadowOutputRoute.phoneSpeaker => 'Phone speaker',
      ShadowOutputRoute.bluetoothHeadset => 'BT',
      ShadowOutputRoute.shadowEsp32 => 'shadow-esp32 speaker',
    };
  }
}
