/**
 * 端脑残留闸 —— **R1 登记台账**（数据）
 * ============================================================================
 *
 * ## 两本登记，各是什么
 *
 * ### 一、字符串位登记（R1_STRING_LEDGER）
 * 字符串字面量里的「端脑」**单独一档**：本闸**放行并登记**。
 * ⚠️ 一部分是**用户看得见的文案**（i18n / l10n）⇒ ⇒ 那是**产品措辞**
 *   （盘点文档 §8.2 的 B3 批次）⇒ ⇒ 不由本闸改。
 * ⚠️ 一部分是**测试用例名** ⇒ ⇒ 改了会让测试名与台账/报告脱钩
 *   ⇒ ⇒ 盘点文档 §8.4 列成「必须留」。
 * ⚠️ **到期条件**：until ＝ B3 用户可见文案批次完成后撤掉这一档 ⇒ ⇒ 那时它自己会红。
 *
 * ### 二、注释位登记（R1_COMMENT_LEDGER）—— **已到期 · 整档作废**
 * ⚠️ **B1 批次已于 2026-12-15 完成**（四个仓的注释口径全部改完）
 *   ⇒ ⇒ 盘点文档 §8.3 说的「B1 完成后这一档就该被删掉」⇒ ⇒ 到期了
 *   ⇒ ⇒ **注释位零容忍**：只许**史证词形**放行（端脑仓／端脑时代／旧版本路径／
 *   两个分类名），其余一切 ⇒ ⇒ 一律判红。
 * ⚠️ **这一本恒为空**（生成器不再写它）—— 判据在 lib/endbrain-residue.mjs，
 *   到期开关在 lib/endbrain-residue-registry.mjs 的 R1_COMMENT_LEDGER_EXPIRED。
 *
 * ## 齿在哪
 * ⚠️ 实际命中数 **超过**登记数 ⇒ ⇒ **判红** ⇒ ⇒ 新残留不许悄悄长出来。
 * ⚠️ 实际命中数 **少于**登记数 ⇒ ⇒ 打印「可收窄」（不是红）。
 *
 * ## why 三档（字符串位用）
 *   b3   用户可见文案（i18n / l10n）⇒ ⇒ 归 B3 批次
 *   test 测试用例名 ⇒ ⇒ §8.4 必须留
 *   live 运行期文案 / 内部标记
 *
 * ⚠️ **本文件是数据，不是判据** ⇒ ⇒ 判据在 ./endbrain-residue.mjs。
 * ⚠️ **本文件由 scripts/tools/gen-endbrain-ledger.mjs 重生成**
 *   （重生成只允许**把计数调到实际值**；不许趁重生成偷偷加豁免）。
 */

export const R1_STRING_LEDGER = {
  'encephalon:src/a2a/a2ui_i18n.rs': { n: 1, why: 'live' },
  'encephalon:src/a2a/client.rs': { n: 2, why: 'live' },
  'encephalon:src/api/door.rs': { n: 1, why: 'live' },
  'encephalon:src/api/lobe_manifest.rs': { n: 1, why: 'live' },
  'encephalon:src/api/neuron_public.rs': { n: 1, why: 'live' },
  'encephalon:src/api/providers.rs': { n: 7, why: 'live' },
  'encephalon:src/api/voice.rs': { n: 1, why: 'live' },
  'encephalon:src/api/webrtc_route.rs': { n: 5, why: 'live' },
  'encephalon:src/api/well_known.rs': { n: 2, why: 'live' },
  'encephalon:src/boot.rs': { n: 4, why: 'live' },
  'encephalon:src/flow/adapter/tool.rs': { n: 1, why: 'live' },
  'encephalon:src/flow/runtime/tests.rs': { n: 2, why: 'live' },
  'encephalon:src/flow/schema/availability.rs': { n: 1, why: 'live' },
  'encephalon:src/lobes/intent.rs': { n: 5, why: 'live' },
  'encephalon:src/lobes/mod.rs': { n: 5, why: 'live' },
  'encephalon:src/visual_task/agent_source.rs': { n: 1, why: 'live' },
  'encephalon:src/visual_task/runner.rs': { n: 1, why: 'live' },
  'neuron:src/asr/registry.rs': { n: 1, why: 'live' },
  'neuron:src/capabilities/payloads.rs': { n: 1, why: 'live' },
  'neuron:src/tts/registry.rs': { n: 1, why: 'live' },
  'shadow:shadow-desktop/src-tauri/src/brain_face.rs': { n: 3, why: 'live' },
  'shadow:shadow-desktop/src-tauri/src/encephalon_http.rs': { n: 1, why: 'live' },
  'shadow:shadow-desktop/src-tauri/src/provider_manager.rs': { n: 1, why: 'live' },
  'shadow:shadow-desktop/src/components/ModelSetupDialog.tsx': { n: 2, why: 'live' },
  'shadow:shadow-desktop/src/components/__tests__/AppInitializer.test.tsx': { n: 2, why: 'test' },
  'shadow:shadow-desktop/src/components/business/SubsystemPanel/__tests__/memoryCount.test.tsx': { n: 1, why: 'test' },
  'shadow:shadow-desktop/src/components/business/__tests__/CapabilityDefaultsCard.test.tsx': { n: 4, why: 'test' },
  'shadow:shadow-desktop/src/components/business/__tests__/LobeModelMatrixCard.test.tsx': { n: 4, why: 'test' },
  'shadow:shadow-desktop/src/components/chat/__tests__/BrainFaceBanner.test.tsx': { n: 1, why: 'test' },
  'shadow:shadow-desktop/src/components/chat/__tests__/a2ui.inline.test.tsx': { n: 1, why: 'test' },
  'shadow:shadow-desktop/src/components/chat/__tests__/a2ui.live.test.tsx': { n: 4, why: 'test' },
  'shadow:shadow-desktop/src/components/chat/__tests__/a2ui.test.tsx': { n: 5, why: 'test' },
  'shadow:shadow-desktop/src/components/chat/__tests__/bookkeepingCard.test.tsx': { n: 1, why: 'test' },
  'shadow:shadow-desktop/src/components/task/EncephalonTaskSection.tsx': { n: 2, why: 'live' },
  'shadow:shadow-desktop/src/i18n/zh-CN.json': { n: 75, why: 'b3' },
  'shadow:shadow-desktop/src/lib/__tests__/a2ui.catalog.test.ts': { n: 2, why: 'test' },
  'shadow:shadow-desktop/src/lib/__tests__/a2ui.realbytes.test.tsx': { n: 2, why: 'test' },
  'shadow:shadow-desktop/src/lib/__tests__/aiSdkTransportClientTools.test.ts': { n: 3, why: 'test' },
  'shadow:shadow-desktop/src/lib/__tests__/asrFailure.test.ts': { n: 3, why: 'test' },
  'shadow:shadow-desktop/src/lib/__tests__/brainEndpoint.test.ts': { n: 1, why: 'test' },
  'shadow:shadow-desktop/src/lib/__tests__/brainModelDefaults.live.test.ts': { n: 1, why: 'test' },
  'shadow:shadow-desktop/src/lib/__tests__/brainStartupGate.test.ts': { n: 3, why: 'test' },
  'shadow:shadow-desktop/src/lib/__tests__/capabilityDefaults.test.ts': { n: 18, why: 'test' },
  'shadow:shadow-desktop/src/lib/__tests__/clientTools.a2ui.test.ts': { n: 2, why: 'test' },
  'shadow:shadow-desktop/src/lib/__tests__/clientTools.imageGen.test.ts': { n: 2, why: 'test' },
  'shadow:shadow-desktop/src/lib/__tests__/clientTools.test.ts': { n: 1, why: 'test' },
  'shadow:shadow-desktop/src/lib/__tests__/clientTools.videoGen.test.ts': { n: 2, why: 'test' },
  'shadow:shadow-desktop/src/lib/__tests__/documentsClient.test.ts': { n: 1, why: 'test' },
  'shadow:shadow-desktop/src/lib/__tests__/encephalonConversationTurns.test.ts': { n: 2, why: 'test' },
  'shadow:shadow-desktop/src/lib/__tests__/encephalonErrorCode.test.ts': { n: 4, why: 'test' },
  'shadow:shadow-desktop/src/lib/__tests__/encephalonVoicePerLobe.test.ts': { n: 1, why: 'test' },
  'shadow:shadow-desktop/src/lib/__tests__/hippocampusClient.test.ts': { n: 1, why: 'test' },
  'shadow:shadow-desktop/src/lib/__tests__/hippocampusErrorCode.test.ts': { n: 1, why: 'test' },
  'shadow:shadow-desktop/src/lib/__tests__/memoryStore.test.ts': { n: 1, why: 'test' },
  'shadow:shadow-desktop/src/lib/__tests__/modelConfigProbe.test.ts': { n: 5, why: 'test' },
  'shadow:shadow-desktop/src/lib/__tests__/neuronRegister.test.ts': { n: 1, why: 'test' },
  'shadow:shadow-desktop/src/lib/__tests__/ontologyClient.test.ts': { n: 2, why: 'test' },
  'shadow:shadow-desktop/src/lib/__tests__/prefrontalClientAddress.test.ts': { n: 3, why: 'test' },
  'shadow:shadow-desktop/src/lib/__tests__/prefrontalClientDialect.test.ts': { n: 3, why: 'test' },
  'shadow:shadow-desktop/src/lib/__tests__/promptSettings.test.ts': { n: 3, why: 'test' },
  'shadow:shadow-desktop/src/lib/__tests__/readDoorCredentials.test.ts': { n: 1, why: 'test' },
  'shadow:shadow-desktop/src/lib/__tests__/webrtcPeer.test.ts': { n: 4, why: 'test' },
  'shadow:shadow-desktop/src/lib/a2uiClient.ts': { n: 2, why: 'live' },
  'shadow:shadow-desktop/src/lib/a2uiProtocol.ts': { n: 1, why: 'live' },
  'shadow:shadow-desktop/src/lib/agui/__tests__/agui.live.test.ts': { n: 3, why: 'test' },
  'shadow:shadow-desktop/src/lib/agui/__tests__/aguiA2uiLive.test.tsx': { n: 3, why: 'test' },
  'shadow:shadow-desktop/src/lib/agui/__tests__/aguiBridge.test.ts': { n: 2, why: 'test' },
  'shadow:shadow-desktop/src/lib/agui/__tests__/aguiClient.test.ts': { n: 7, why: 'test' },
  'shadow:shadow-desktop/src/lib/agui/__tests__/aguiDriver.test.ts': { n: 2, why: 'test' },
  'shadow:shadow-desktop/src/lib/agui/__tests__/aguiTurn.test.ts': { n: 2, why: 'test' },
  'shadow:shadow-desktop/src/lib/openui/__tests__/openui.protocolRate.live.test.ts': { n: 1, why: 'test' },
  'shadow:shadow-desktop/src/lib/webrtcPeer.ts': { n: 2, why: 'live' },
  'shadow:shadow-desktop/src/pages/EncephalonStatusPage.tsx': { n: 7, why: 'live' },
  'shadow:shadow-desktop/src/pages/__tests__/EncephalonStatusPage.test.tsx': { n: 1, why: 'test' },
  'shadow:shadow-desktop/src/pages/__tests__/ModelOnboardingPage.test.tsx': { n: 2, why: 'test' },
  'shadow:shadow-desktop/src/pages/__tests__/ProvidersPage.modelType.test.tsx': { n: 1, why: 'test' },
  'shadow:shadow-desktop/src/stores/__tests__/encephalonStore.test.ts': { n: 3, why: 'test' },
  'shadow:shadow-desktop/src/stores/__tests__/identityStore.test.ts': { n: 9, why: 'test' },
  'shadow:shadow-mobile/lib/asr_engine.dart': { n: 4, why: 'live' },
  'shadow:shadow-mobile/lib/generated/l10n/app_localizations_zh.dart': { n: 9, why: 'b3' },
  'shadow:shadow-mobile/lib/l10n/app_zh.arb': { n: 10, why: 'b3' },
  'shadow:shadow-mobile/lib/screens/memory_screen.dart': { n: 1, why: 'live' },
  'shadow:shadow-mobile/lib/services/a2ui/a2ui_agent_service.dart': { n: 1, why: 'live' },
  'shadow:shadow-mobile/lib/services/a2ui/shadow_key_sse_transport.dart': { n: 2, why: 'live' },
  'shadow:shadow-mobile/lib/services/asr_self_test.dart': { n: 4, why: 'live' },
  'shadow:shadow-mobile/lib/services/benchmark/device_benchmark.dart': { n: 2, why: 'live' },
  'shadow:shadow-mobile/lib/services/companion_self_test.dart': { n: 2, why: 'live' },
  'shadow:shadow-mobile/lib/services/companion_vad.dart': { n: 1, why: 'live' },
  'shadow:shadow-mobile/lib/services/database/agent_repository.dart': { n: 2, why: 'live' },
  'shadow:shadow-mobile/lib/services/encephalon/encephalon_mobile_provider.dart': { n: 13, why: 'live' },
  'shadow:shadow-mobile/lib/services/encephalon/encephalon_mobile_service.dart': { n: 1, why: 'live' },
  'shadow:shadow-mobile/lib/services/lan_shared.dart': { n: 1, why: 'live' },
  'shadow:shadow-mobile/lib/services/location/geo_country_client.dart': { n: 1, why: 'live' },
  'shadow:shadow-mobile/lib/services/prefrontal_client.dart': { n: 1, why: 'live' },
  'shadow:shadow-mobile/lib/services/session_transfer_service.dart': { n: 2, why: 'live' },
  'shadow:shadow-mobile/lib/services/vad_self_test.dart': { n: 2, why: 'live' },
  'shadow:shadow-mobile/lib/tts_engine.dart': { n: 6, why: 'live' },
  'shadow:shadow-mobile/lib/widgets/brain/memory_rows_panel.dart': { n: 1, why: 'live' },
  'synapse:src/lobe/a2a_server.rs': { n: 1, why: 'live' },
  'synapse:src/providers/model_capabilities.rs': { n: 1, why: 'live' },
  'synapse:src/tenant.rs': { n: 1, why: 'live' },
};

export const R1_COMMENT_LEDGER = {

};

/** 登记总处数（读数用 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const R1_STRING_LEDGER_TOTAL = 341;
export const R1_STRING_LEDGER_FILES = 101;
export const R1_COMMENT_LEDGER_TOTAL = 0;
export const R1_COMMENT_LEDGER_FILES = 0;
