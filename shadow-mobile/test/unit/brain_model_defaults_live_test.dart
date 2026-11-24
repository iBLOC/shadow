import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';

/// 真客户端探针 —— 移动端**真** §TelencephalonClient§ 打**真**大脑面。
///
/// ⚠️ **为什么要有它（2026-11-21）** —— 「默认模型归大脑面」那一刀的读数
/// 停在**编译级 ＋ 单测级 ＋ 闸级** ⇒ ⇒ **移动端发的那份载荷，从来没有
/// 真被大脑面收过** ⇒ ⇒ 而线形／三态／门罩三格都可能「各段各自绿、整条不通」。
///
/// ⚠️ **怎么跑** —— 先起「长驻的真脸」（地址写进文件），再带着那个地址跑：
///   ❶ §cargo test --test model_defaults_http -- --ignored --nocapture§
///      （§SHADOW_LIVE_BRAIN_ADDR_FILE§ 指到哪个文件）
///   ❷ §flutter test test/unit/brain_model_defaults_live_test.dart§
///
/// ⚠️ **没设 §SHADOW_LIVE_BRAIN_URL§ ⇒ 跳过** ⇒ ⇒ CI 与全量跑**不受影响**
/// ⇒ ⇒ 这一格是**手动**的端到端读数，不是常驻判据。
void main() {
  final url = Platform.environment['SHADOW_LIVE_BRAIN_URL'];
  final shadowKey = Platform.environment['SHADOW_LIVE_BRAIN_SHADOW_KEY'] ?? '';
  final adminToken = Platform.environment['SHADOW_LIVE_BRAIN_ADMIN_TOKEN'] ?? '';

  test('移动端真客户端 ↔ 真大脑面', () async {
    if (url == null || url.isEmpty) {
      markTestSkipped('没有 SHADOW_LIVE_BRAIN_URL ⇒ 真服务器没起 ⇒ 这一格没量');
      return;
    }

    final client = TelencephalonClient(
      baseUrl: url,
      apiKey: shadowKey,
      adminToken: adminToken,
    );

    // ❶ 读得到（**平铺**，不是嵌套两层）
    final view = await client.getBrainModelDefaults();
    expect(view.containsKey('defaults'), isTrue, reason: '平铺: $view');
    expect(view.containsKey('lobe_defaults'), isTrue, reason: '平铺: $view');
    final flat = view['defaults'];
    expect(flat is Map, isTrue, reason: '平铺: $view');
    expect((flat as Map).containsKey('defaults'), isFalse, reason: '嵌套两层: $view');

    // ❷ 写进去 ⇒ 读回同一份（**真**线形：平铺两格）
    final receipt = await client.setBrainModelDefaults(
      {'tts': 'live-voice', 'rerank': 'live-rr'},
      lobeDefaults: {
        'hippocampus': {'embedding': 'live-emb'},
      },
    );
    expect(receipt['defaults']['tts'], 'live-voice');
    expect(receipt['lobe_defaults']['hippocampus']['embedding'], 'live-emb');

    final back = await client.getBrainModelDefaults();
    expect(back['defaults']['tts'], 'live-voice');
    expect(back['lobe_defaults']['hippocampus']['embedding'], 'live-emb');

    // ❸ 三态之一：只改全局 ⇒ 逐叶区那份**不动**
    // ⚠️ **不传 lobeDefaults** ⇒ ⇒ 键**不带** ⇒ ⇒ 大脑面那份「不动」。
    await client.setBrainModelDefaults({'tts': 'live-voice-2'});
    final after = await client.getBrainModelDefaults();
    expect(after['defaults']['tts'], 'live-voice-2');
    expect(after['lobe_defaults']['hippocampus']['embedding'], 'live-emb');

    // ❹ 目录那一半（端脑）**不含** defaults 那两格
    final caps = await client.getCapabilityDefaults();
    expect(caps.containsKey('defaults'), isFalse, reason: '$caps');
    expect(caps.containsKey('lobe_defaults'), isFalse, reason: '$caps');
  });
}
