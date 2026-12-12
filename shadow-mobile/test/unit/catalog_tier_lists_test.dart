/// 两端孪生名单的**移动端钉**（2026-11-21）。
///
/// ⚠️ 桌面 `capabilityDefaults.test.ts` 逐字钉着同一对名单并写着「改名单要
/// 连移动端一起改」——但移动端此前**没有对应的钉**：孪生规则只有一边有牙，
/// 另一边漂了没人红（「尺子看不见比尺子判红更危险」）。这一档把牙补上。
library;

import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/providers/brain_model_source_provider.dart';

void main() {
  test('目录面放行的档 = asr/tts/image_gen/video_gen（与桌面 CATALOG_RESOLVED_TIERS 一模一样）', () {
    // video_gen 入列（2026-11-21）：端脑 `videos.rs` 门面走云供应商表，
    // 目录面标 video_gen 的云 id 真的解析得到；不在列 ⇒ 能力页视频档
    // 候选永远空（用户原话「视频模型无法被选择」）。
    expect(catalogResolvedTiers, {'image_gen', 'asr', 'tts', 'video_gen'});
  });

  test('只并云条目的档 = asr/tts/video_gen（与桌面 CLOUD_ONLY_UNION_TIERS 一模一样）', () {
    // 这三档的内置目录本地 id 端脑解析不到（另一套命名空间）⇒ 只并
    // 云供应商条目；image_gen 维持整档并的原状。
    expect(cloudOnlyUnionTiers, {'asr', 'tts', 'video_gen'});
  });

  test('注册面兜底名单（vision/forecast）仍在，且合成器认 registered 的键', () {
    // ⚠️ 2026-11-21：注册面候选集 = engine_resolved ∪ **registered 的键**
    // ∪ 这份老兜底 —— embedding/rerank 靠端脑下发的键进入候选（旧版只认
    // 硬编码名单 ⇒ 海马体两档候选永远合成不出来）。
    expect(registeredFaceTiers, {'vision', 'forecast'});
    final options = capabilityOptionsByCapability(
      const {},
      const ['asr'],
      const {'embedding': ['bge-m3'], 'rerank': []},
    );
    expect(options['embedding']?.map((o) => o.id), ['bge-m3']);
    // 空注册表 ⇒ **这一档整键不出现**（合成器不给空列表占位）⇒ ⇒ 界面
    // 据此说「此刻没有」，不画空下拉（选了没人用＝失败长得像成功）。
    expect(options.containsKey('rerank'), isFalse);
  });

  /// ⚠️⚠️ **「端脑说了算」这一族契约**（2026-12-09）—— 颞叶那一档 vad。
  ///
  /// ⚠️ **承重是这一格**：端脑把 `vad` 说成「支持逐叶区覆盖」
  /// ⇒ ⇒ **客户端不改一行代码** ⇒ ⇒ 颞叶那一行**自动**出下拉
  /// （用户原话：「颞叶需要增加一个vad模型的选项」）。
  ///
  /// ⚠️ **候选取「已注册面」** —— 端脑下发的 `registered.vad`（neuron 的
  /// `vad_registry` 里那些 id）⇒ ⇒ 不是目录面那套（否则端脑解析不到 ⇒ ⇒
  /// 存得进去、用不了）。
  test('端脑说 vad 可逐叶区配 ⇒ 客户端自动给那一档下拉（不改客户端代码）', () {
    // ⚠️ **端脑的名单**（真端脑 2026-12-09 起含 vad）。
    const perLobeCapable = <String>[
      'asr',
      'tts',
      'image_gen',
      'forecast',
      'vision',
      'translation',
      'rerank',
      'embedding',
      'video_gen',
      'vad',
    ];
    const engineResolved = <String>['asr', 'tts'];

    // ⚠️ **有读者** —— 端脑说这一档有人读它的逐叶区覆盖。
    expect(tierHasPerLobeReader('vad', engineResolved, perLobeCapable), isTrue);
    // ⚠️ **有候选 ⇒ ⇒ 给下拉**。
    expect(
      tierOffersPerLobeDropdown(
        'vad',
        engineResolved,
        perLobeCapable,
        hasCandidates: true,
      ),
      isTrue,
    );
    // ⚠️ **没候选 ⇒ ⇒ 不给空下拉**（选了没人用＝失败长得像成功）。
    expect(
      tierOffersPerLobeDropdown(
        'vad',
        engineResolved,
        perLobeCapable,
        hasCandidates: false,
      ),
      isFalse,
    );
    // ⚠️ **端脑没说 ⇒ ⇒ 客户端不自己硬编码**（老端脑口径：vad 不在
    // engine_resolved 里 ⇒ ⇒ 退回「没有读者」⇒ ⇒ 不给下拉）。
    expect(tierHasPerLobeReader('vad', engineResolved, null), isFalse);

    // ⚠️ **候选取端脑下发的已注册 id**（那一档有自己的命名空间）。
    final options = capabilityOptionsByCapability(
      const {},
      engineResolved,
      const {'vad': ['silero-vad']},
    );
    expect(options['vad']?.map((o) => o.id), ['silero-vad']);
  });

  /// ⚠️⚠️ **海马体那第三格（对话模型）走**路由面**（2026-12-09）——
  /// 用户原话：「海马体依然无法设置向量化 和重排 还有 llm 三个模型」。
  ///
  /// ⚠️ **承重是这一格**：端脑的槽位表说海马体有一格 `llm` ⇒ ⇒ 客户端把
  /// 那一格当**对话**那一类 ⇒ ⇒ 它写的是**路由面**（`lobe_models`）⇒ ⇒
  /// 端脑才可能把它递进**记忆那条链**（海马体那枚 LLM 客户端的共享槽）。
  ///
  /// ⚠️ **为什么不许走分档默认面** —— 那一族（`lobe_defaults`）里**没有**
  /// `llm` 这一格（对话档的逐叶区覆盖是路由面那一族）⇒ ⇒ 客户端自己造一份
  /// 名单 ＝ 漂（客户端不许自己另造一份）。
  test('端脑说海马体要对话模型 ⇒ 那一格是**对话**那一类（走路由面）', () {
    // ⚠️ **线上形状**（端脑 `CapabilityRequirement` 的键叫 `type`）。
    final slot = LobeModelSlot.fromJson(const {
      'type': 'llm',
      'required': false,
      'input': ['text'],
      'output': ['text'],
    });
    expect(slot.capability, chatCapability);
    expect(
      slot.isChat,
      isTrue,
      reason: '对话那一档 ⇒ ⇒ 写路由面（端脑才递得进海马体那条链）',
    );
    // ⚠️ **纯文本**（海马体那一格不吃图）⇒ ⇒ 不许按「要能看图」过滤候选。
    expect(slot.needsVision, isFalse);
  });
}
