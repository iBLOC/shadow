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
}
