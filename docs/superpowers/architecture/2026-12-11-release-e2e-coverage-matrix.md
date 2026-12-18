<!--
  **发布前覆盖矩阵** —— 「每一个功能都有端到端的自动化测试覆盖」这件事的**可判定**版本。

  ⚠️ **本文件只描述已提交的行为**（2026-12-11 那一刀）。
  ⚠️ **数据真源** ＝ `fixtures/release/coverage-matrix.json`（闸读的是那份，不是这份）。
     ⇒ ⇒ 本文件是那份 JSON 的**投影** ⇒ ⇒ 两者不一致时，**以 JSON 为准**，
     ⇒ ⇒ 且闸会红（`R2-evidence-missing` 那一族）。
-->

# 发布前覆盖矩阵 —— 功能 × 端 × 覆盖手段 × 四档状态

> ⚠️ **为什么有这份东西** —— 用户原话（2026-12-11 逐字）：
> 「我希望 shadow 项目的每一个功能都可以被端到端的自动化测试覆盖
> 保证每次版本发布前的功能都是正常的」
>
> ⇒ ⇒ 落地口径：**发布前跑一遍就能判定功能是否正常 ⇒ ⇒ 缺测判红。**
>
> ⚠️ **「有测试」≠「覆盖」** —— 这是本文件存在的唯一理由：
> 一个功能面**零引用**＝没覆盖；**只测内部**（源码文本断言／替身／只断言标题）
> ＝**有但不对**；**只被真机手段承重**＝**需真机**（不许混进普通 CI 当绿）。

## 0 · 四档状态与两个分母

| 档 | 含义 | 判据（闸） |
|---|---|---|
| **已覆盖** | 有测试，断言打在**用户可见路径**上 | 必须有**至少一条证据文件**且文件在盘上 |
| **有但不对** | 有测试，但只测内部／只测替身／被条件跳过 | 必须写清**差在哪**（`gap` 非空） |
| **空** | 零测试引用 | 必须写清**缺口是什么**（`gap` 非空） |
| **需真机** | 要真设备／打包产物才判得了 | `means` 必须含 `device`／`packaged` |

⚠️ **两个分母，各自带**：

- **普通 CI 档** ＝ `means` 里**不含** `device`／`packaged` 的条目 ⇒ ⇒ **缺口 ＝「有但不对」＋「空」**
  ⇒ ⇒ **缺口 ≠ 0 ⇒ ⇒ 判红**（用户口径「缺测判红」）。
- **真机档** ＝ `means` 里含 `device`／`packaged` 的条目 ⇒ ⇒ **单列**，**不并进**普通 CI 的分母
  ⇒ ⇒ 那一档**自己也有缺口**，但那是「要真机才判得了」⇒ ⇒ 不是「CI 没跑」。

## 1 · 读数（2026-12-11，**主机级**）

```
普通 CI 档：61 条 ｜ 已覆盖 36 ｜ 有但不对 9 ｜ 空 16 ⇒ ⇒ **缺口 25**
真机档（单列，不并进普通 CI）：18 条 ｜ 已覆盖 7 ｜ 有但不对 1 ｜ 空 0
```

⚠️ **这盏灯现在是红的** —— 而且**红得对**：25 条不是「已覆盖」⇒ ⇒ 按用户口径判红。
⚠️ **不许靠放宽判据让红消失** ⇒ ⇒ 要么补上覆盖，要么把它登记成「有但不对／空」并写清差在哪。

## 2 · 桌面端（28 页 ＋ 关键组件／Rust 后端）

| 功能 | 端 | 实现文件 | 覆盖手段 | 状态 | 证据 | 缺口 |
|---|---|---|---|---|---|---|
| 对话（聊天／流式／AG-UI） | desktop | `shadow-desktop/src/pages/ConversationPage.tsx` | 单元／组件测试、e2e-ui（Playwright） | **已覆盖** | `shadow-desktop/tests/pages/ConversationPage.test.tsx`<br>`shadow-desktop/tests/e2e-ui/conversation.spec.ts` | — |
| 任务看板 | desktop | `shadow-desktop/src/pages/TaskBoardPage.tsx` | 单元／组件测试、e2e-ui（Playwright） | **已覆盖** | `shadow-desktop/tests/pages/TaskBoardPage.test.tsx`<br>`shadow-desktop/tests/e2e-ui/taskboard.spec.ts` | — |
| 供应商管理 | desktop | `shadow-desktop/src/pages/ProvidersPage.tsx` | 单元／组件测试、e2e-ui（Playwright） | **已覆盖** | `shadow-desktop/tests/pages/ProvidersPage.test.tsx`<br>`shadow-desktop/tests/e2e-ui/providers.spec.ts` | — |
| 本地模型（/models） | desktop | `shadow-desktop/src/pages/LocalModelsPage.tsx` | 单元／组件测试、e2e-ui（Playwright） | **已覆盖** | `shadow-desktop/tests/pages/LocalModelsPage.test.tsx`<br>`shadow-desktop/tests/e2e-ui/models.spec.ts` | — |
| 默认模型（/models/defaults） | desktop | `shadow-desktop/src/pages/DefaultModelsPage.tsx` | 单元／组件测试 | **已覆盖** | `shadow-desktop/tests/pages/DefaultModelsPage.test.tsx` | — |
| 记忆／资源管理 | desktop | `shadow-desktop/src/pages/MemoryPage.tsx` | 单元／组件测试 | **已覆盖** | `shadow-desktop/tests/pages/MemoryPage.test.tsx` | — |
| 设置页（多 section） | desktop | `shadow-desktop/src/pages/SettingsPage.tsx` | 单元／组件测试、e2e-ui（Playwright） | **已覆盖** | `shadow-desktop/tests/pages/SettingsPage.test.tsx`<br>`shadow-desktop/tests/e2e-ui/settings.spec.ts` | — |
| 端脑连接／状态页 | desktop | `shadow-desktop/src/pages/EncephalonStatusPage.tsx` | 单元／组件测试 | **已覆盖** | `shadow-desktop/tests/pages/EncephalonStatusPage.test.tsx` | — |
| 发现（Shadow 节点） | desktop | `shadow-desktop/src/pages/DiscoveryPage.tsx` | 单元／组件测试、e2e-ui（Playwright） | **已覆盖** | `shadow-desktop/src/pages/__tests__/DiscoveryPage.gating.test.tsx`<br>`shadow-desktop/tests/e2e-ui/discovery.spec.ts` | — |
| MCP 管理 | desktop | `shadow-desktop/src/pages/MCPPage.tsx` | 单元／组件测试、e2e-ui（Playwright） | **已覆盖** | `shadow-desktop/tests/pages/MCPPage.test.tsx`<br>`shadow-desktop/tests/e2e-ui/mcp.spec.ts` | — |
| 技能 | desktop | `shadow-desktop/src/pages/SkillsPage.tsx` | 单元／组件测试、e2e-ui（Playwright） | **已覆盖** | `shadow-desktop/tests/pages/SkillsPage.test.tsx`<br>`shadow-desktop/tests/e2e-ui/skills.spec.ts` | — |
| 流程（思维定式） | desktop | `shadow-desktop/src/pages/FlowsPage.tsx` | 单元／组件测试、e2e-ui（Playwright） | **已覆盖** | `shadow-desktop/src/pages/__tests__/FlowsPage.test.tsx`<br>`shadow-desktop/tests/e2e-ui/flows.spec.ts` | — |
| 思维定式编辑器（JDM） | desktop | `shadow-desktop/src/pages/JdmEditorPage.tsx` | 单元／组件测试 | **已覆盖** | `shadow-desktop/src/pages/__tests__/JdmEditorPage.dmn.test.tsx` | — |
| 工作流工作室 | desktop | `shadow-desktop/src/pages/WorkflowStudioPage.tsx` | 单元／组件测试 | **已覆盖** | `shadow-desktop/tests/pages/WorkflowStudioPage.test.tsx` | — |
| 日志 | desktop | `shadow-desktop/src/pages/LogsPage.tsx` | 单元／组件测试、e2e-ui（Playwright） | **已覆盖** | `shadow-desktop/tests/pages/LogsPage.test.tsx`<br>`shadow-desktop/tests/e2e-ui/logs.spec.ts` | — |
| 文档／表格 | desktop | `shadow-desktop/src/pages/DocumentPage.tsx` | 单元／组件测试 | **已覆盖** | `shadow-desktop/tests/pages/DocumentPage.test.tsx` | — |
| 引导／向导 | desktop | `shadow-desktop/src/pages/SetupPage.tsx` | 单元／组件测试、e2e-ui（Playwright） | **已覆盖** | `shadow-desktop/tests/pages/SetupPage.test.tsx`<br>`shadow-desktop/tests/e2e-ui/setup.spec.ts` | — |
| 快捷键 | desktop | `shadow-desktop/src/components/ShortcutManager.tsx` | 单元／组件测试 | **已覆盖** | `shadow-desktop/tests/components/ShortcutManager.test.tsx` | — |
| 录音 | desktop | `shadow-desktop/src/components/recording/RecordingPanel.tsx` | 单元／组件测试 | **已覆盖** | `shadow-desktop/tests/components/RecordingPanel.test.tsx` | — |
| Ziti（零信任） | desktop | `shadow-desktop/src/components/settings/ZitiClientCard.tsx` | 单元／组件测试 | **已覆盖** | `shadow-desktop/src/components/settings/__tests__/ZitiClientCard.test.tsx` | — |
| 身份页（/identity 薄壳） | desktop | `shadow-desktop/src/pages/IdentityPage.tsx` | — | **空** | — | 页面零测试引用（薄壳共实现 SettingsPage initialSection="data"） |
| 本体浏览器页（/ontology-browser） | desktop | `shadow-desktop/src/pages/OntologyBrowserPage.tsx` | — | **空** | — | 页面零引用（覆盖在 OntologyBrowserSection.test.tsx 组件级） |
| 预览页（/previews） | desktop | `shadow-desktop/src/pages/PreviewsPage.tsx` | — | **空** | — | 页面零引用（覆盖在 PreviewPane/Splitter 组件级） |
| 执行追踪页（/trace） | desktop | `shadow-desktop/src/pages/TracePage.tsx` | e2e-ui（Playwright） | **有但不对** | `shadow-desktop/tests/e2e-ui/e2e-conversation-flow.spec.ts` | e2e-ui 只断言 h1 含「执行追踪」⇒ 追踪内容坏了照样绿 |
| 电脑操作页（RPA） | desktop | `shadow-desktop/src/pages/ComputerUsePage.tsx` | 单元／组件测试 | **有但不对** | `shadow-desktop/src/lib/__tests__/clientTools.computerUse.test.ts` | 只测工具注册表形状 ⇒ 页面本身零引用 |
| 设备组／配对页 | desktop | `shadow-desktop/src/pages/GroupPage.tsx` | e2e-ui（Playwright） | **有但不对** | `shadow-desktop/tests/e2e-ui/group.spec.ts` | 只断言 h1／列表标题／按钮存在 ⇒ 无任何组管理行为断言 |
| 智能体页（/agents 薄壳） | desktop | `shadow-desktop/src/pages/AgentsPage.tsx` | — | **空** | — | 页面零引用；pageRouting.test.ts 只验路由挂载 |
| 本体页（/ontology） | desktop | `shadow-desktop/src/pages/OntologyPage.tsx` | — | **空** | — | 页面零引用（那份 tenant 测试只 import store，未渲染页面） |
| 提示词设置页 | desktop | `shadow-desktop/src/pages/PromptSettingsPage.tsx` | — | **空** | — | 只有 pageRouting.test.ts 的名字级文本引用 ⇒ 实质零行为覆盖 |
| 外部工具（opencode／Codex） | desktop | `shadow-desktop/src-tauri/src/external_tools.rs` | — | **空** | — | 该 Rust 文件无 #[cfg(test)] mod tests ⇒ 零单测 |
| opencode 进程管理 | desktop | `shadow-desktop/src-tauri/src/opencode_manager.rs` | — | **空** | — | 该 Rust 文件无 #[cfg(test)] mod tests ⇒ 零单测 |
| 桌面日志（Rust 侧） | desktop | `shadow-desktop/src-tauri/src/logger.rs` | — | **空** | — | 该 Rust 文件无 #[cfg(test)] mod tests ⇒ 零单测 |
| 飞书 MCP 客户端 | desktop | `shadow-desktop/src-tauri/src/feishu_mcp/client.rs` | — | **空** | — | client.rs 无 mod tests（mod.rs 有 6 条） |
| Tauri 命令注册中枢（lib.rs） | desktop | `shadow-desktop/src-tauri/src/lib.rs` | — | **空** | — | 1959 行的命令中枢，mod tests {} 里一条 #[test] 都没有 |
| 通知（提醒）真端脑档 | desktop | `shadow-desktop/tests/lib/reminderNotificationsLive.test.ts` | 单元／组件测试、真机 integration_test/／test_driver/ | **需真机** | `shadow-desktop/tests/lib/reminderNotificationsLive.test.ts` | describe.skipIf(!LIVE) ⇒ 整份默认跳过；CI 夜间 workflow 有摘要断言防它 |
| 端脑任务真运行档 | desktop | `shadow-desktop/tests/lib/encephalonTasksLive.test.ts` | 单元／组件测试、真机 integration_test/／test_driver/ | **需真机** | `shadow-desktop/tests/lib/encephalonTasksLive.test.ts` | describe.skipIf(!LIVE) ⇒ 默认跳过（mock 档不校验请求体） |
| 海马体资源真运行档 | desktop | `shadow-desktop/tests/lib/resourcesLive.test.ts` | 单元／组件测试、真机 integration_test/／test_driver/ | **需真机** | `shadow-desktop/tests/lib/resourcesLive.test.ts` | describe.skipIf(!LIVE) ⇒ 默认跳过 ⇒ CI 无防 ⇒ 跳过＝绿 |
| Tauri 集成测试（src-tauri/tests/） | desktop | `shadow-desktop/src-tauri/tests/asr_engine_probe.rs` | 单元／组件测试、真机 integration_test/／test_driver/ | **需真机** | `shadow-desktop/src-tauri/tests/asr_engine_probe.rs` | CI 只跑 cargo test --lib ⇒ 三个集成测试不在 CI |
| 对话（聊天／发消息／流式） | mobile | `shadow-mobile/lib/screens/chat_screen.dart` | 单元／组件测试 | **已覆盖** | `shadow-mobile/test/widget/chat_screen_test.dart` | — |
| 任务板（看板／增删改） | mobile | `shadow-mobile/lib/screens/task_board_screen.dart` | 单元／组件测试、真机 integration_test/／test_driver/ | **已覆盖** | `shadow-mobile/test/widget/task_board_screen_test.dart`<br>`shadow-mobile/integration_test/task_flow_test.dart` | — |
| 会话列表（草稿／批量删） | mobile | `shadow-mobile/lib/screens/conversation_screen.dart` | 单元／组件测试 | **已覆盖** | `shadow-mobile/test/widget/conversation_screen_test.dart` | — |
| 记忆中心 | mobile | `shadow-mobile/lib/screens/memory_center_screen.dart` | 单元／组件测试 | **已覆盖** | `shadow-mobile/test/widget/memory_center_test.dart` | — |
| 模型管理（下载／删除） | mobile | `shadow-mobile/lib/screens/model_management_screen.dart` | 单元／组件测试、真机 integration_test/／test_driver/ | **已覆盖** | `shadow-mobile/test/widget/model_management_screen_test.dart`<br>`shadow-mobile/integration_test/device_benchmark_device_test.dart` | — |
| 供应商配置 | mobile | `shadow-mobile/lib/screens/providers_screen.dart` | 单元／组件测试 | **已覆盖** | `shadow-mobile/test/widget/providers_screen_test.dart` | — |
| Agent／叶区槽位 | mobile | `shadow-mobile/lib/screens/agents_screen.dart` | 单元／组件测试 | **已覆盖** | `shadow-mobile/test/widget/agents_screen_test.dart` | — |
| MCP server 管理 | mobile | `shadow-mobile/lib/screens/mcp_screen.dart` | 单元／组件测试 | **已覆盖** | `shadow-mobile/test/widget/mcp_screen_test.dart` | — |
| 技能（Skill）管理 | mobile | `shadow-mobile/lib/screens/skills_screen.dart` | 单元／组件测试 | **已覆盖** | `shadow-mobile/test/widget/skills_screen_test.dart` | — |
| 设置（外观／内存／权限／后台） | mobile | `shadow-mobile/lib/screens/settings_screen.dart` | 单元／组件测试 | **已覆盖** | `shadow-mobile/test/widget/settings_screen_test.dart` | — |
| 能力管理中枢 | mobile | `shadow-mobile/lib/screens/manage/management_hub_screen.dart` | 单元／组件测试 | **已覆盖** | `shadow-mobile/test/widget/management_hub_screen_test.dart` | — |
| 日志面板 | mobile | `shadow-mobile/lib/screens/logs_screen.dart` | 单元／组件测试、真机 integration_test/／test_driver/ | **已覆盖** | `shadow-mobile/test/widget/logs_screen_test.dart`<br>`shadow-mobile/integration_test/log_persistence_device_write_test.dart` | — |
| 身份／租户解析 | mobile | `shadow-mobile/lib/screens/identity_screen.dart` | 单元／组件测试、真机 integration_test/／test_driver/ | **已覆盖** | `shadow-mobile/test/widget/identity_screen_test.dart`<br>`shadow-mobile/integration_test/identity_resolution_test.dart` | — |
| 群组（PIN／二维码／成员） | mobile | `shadow-mobile/lib/screens/group_screen.dart` | 单元／组件测试 | **已覆盖** | `shadow-mobile/test/widget/group_screen_test.dart` | — |
| 设备发现 | mobile | `shadow-mobile/lib/screens/discovery_screen.dart` | 单元／组件测试 | **有但不对** | `shadow-mobile/test/widget/discovery_screen_test.dart` | mdns_discovery.dart 零测试引用 ⇒ 真正的发现面没被测 |
| 流程（Flows）／草稿 | mobile | `shadow-mobile/lib/screens/flows_screen.dart` | 单元／组件测试 | **已覆盖** | `shadow-mobile/test/widget/flows_screen_test.dart` | — |
| 资料库（文档／图片／视频） | mobile | `shadow-mobile/lib/screens/library_screen.dart` | 单元／组件测试 | **已覆盖** | `shadow-mobile/test/widget/library_screen_video_test.dart` | — |
| 人格（Soul） | mobile | `shadow-mobile/lib/screens/soul_screen.dart` | 单元／组件测试 | **已覆盖** | `shadow-mobile/test/widget/soul_screen_test.dart` | — |
| 提示词设置 | mobile | `shadow-mobile/lib/screens/prompt_settings_screen.dart` | 单元／组件测试 | **已覆盖** | `shadow-mobile/test/widget/prompt_settings_screen_test.dart` | — |
| A2UI 消息面渲染 | mobile | `shadow-mobile/lib/services/a2ui/a2ui_agent_service.dart` | 单元／组件测试、真机 integration_test/／test_driver/ | **已覆盖** | `shadow-mobile/test/widget/a2ui_inline_block_test.dart`<br>`shadow-mobile/integration_test/a2ui_component_catalog_device_test.dart` | — |
| OpenUI 程序／面 | mobile | `shadow-mobile/lib/services/openui/openui_surface.dart` | 单元／组件测试 | **有但不对** | `shadow-mobile/test/unit/openui_program_test.dart` | openui_widgets.dart（真正的渲染面）零测试引用 |
| 语音输入／TTS 出声 | mobile | `shadow-mobile/lib/tts_engine.dart` | 单元／组件测试、真机 integration_test/／test_driver/ | **已覆盖** | `shadow-mobile/test/unit/tts_barge_in_test.dart`<br>`shadow-mobile/integration_test/voice_notice_device_test.dart` | — |
| 唤醒词 | mobile | `shadow-mobile/lib/services/wake_word_service.dart` | 单元／组件测试 | **已覆盖** | `shadow-mobile/test/unit/wake_word_service_test.dart` | — |
| AG-UI 客户端＋工具 | mobile | `shadow-mobile/lib/agui/agui_client.dart` | 单元／组件测试 | **已覆盖** | `shadow-mobile/test/unit/agui_client_test.dart` | — |
| 无障碍（读屏／滑动／长按） | mobile | `shadow-mobile/lib/services/capabilities/accessibility_ops.dart` | 单元／组件测试、真机 integration_test/／test_driver/ | **已覆盖** | `shadow-mobile/test/unit/flutter_semantics_tree_test.dart`<br>`shadow-mobile/integration_test/a11y_mobile_use_test.dart` | — |
| 端脑接入（地址／门／钥匙／租户） | mobile | `shadow-mobile/lib/services/encephalon_endpoint.dart` | 单元／组件测试 | **已覆盖** | `shadow-mobile/test/unit/endbrain_endpoint_test.dart` | — |
| 提醒收件箱 | mobile | `shadow-mobile/lib/services/reminder_inbox.dart` | 单元／组件测试 | **有但不对** | `shadow-mobile/test/unit/reminder_inbox_test.dart` | live 档整份默认跳过（SHADOW_LIVE_ENDBRAIN != 1）⇒ 移动端单看恒为空跑 |
| 通知点回 App／后台常驻 | mobile | `shadow-mobile/lib/services/background/background_run_service.dart` | 单元／组件测试 | **有但不对** | `shadow-mobile/test/unit/notification_entry_route_test.dart` | 只读源码文本做字符串计数 ⇒ 不是行为断言 |
| 声纹注册 | mobile | `shadow-mobile/lib/services/voiceprint_client.dart` | 单元／组件测试 | **有但不对** | `shadow-mobile/test/widget/voiceprint_section_test.dart` | _FakeRecorder 替身 ⇒ 真麦克风面没被测 |
| 内嵌相机 | mobile | `shadow-mobile/lib/services/in_app_camera_service.dart` | 单元／组件测试 | **有但不对** | `shadow-mobile/test/widget/in_app_camera_overlay_test.dart` | 假 driver ＋ 源码文本断言 ⇒ 真摄像头面没被测 |
| BLE 配网 | mobile | `shadow-mobile/lib/services/ble_provisioning_service.dart` | 真机 integration_test/／test_driver/ | **需真机** | — | 零测试（需真 BLE 广播／扫描／GATT） |
| USB 音频路由 | mobile | `shadow-mobile/lib/services/usb_audio_routing_service.dart` | 真机 integration_test/／test_driver/ | **需真机** | — | 零测试（仅日志 tag 字符串） |
| AEC／回声参考 | mobile | `shadow-mobile/lib/services/aec_probe_self_test.dart` | 真机 integration_test/／test_driver/ | **需真机** | — | 零测试（需真回声消除） |
| VAD 自检 | mobile | `shadow-mobile/lib/services/vad_self_test.dart` | 真机 integration_test/／test_driver/ | **需真机** | — | 零测试（需真音频流＋真 VAD 模型） |
| ASR 自检 | mobile | `shadow-mobile/lib/services/asr_self_test.dart` | 真机 integration_test/／test_driver/ | **需真机** | — | 零测试（需真识别引擎） |
| 报告／文档 WebView | mobile | `shadow-mobile/lib/widgets/library/report_viewer_screen.dart` | 真机 integration_test/／test_driver/ | **需真机** | — | 零测试（需真 WebView 引擎） |
| 本体（Ontology）编辑页 | mobile | `shadow-mobile/lib/screens/ontology_screen.dart` | — | **空** | — | 屏幕零引用（panel 测试从不构造 OntologyScreen） |
| 本体浏览器页 | mobile | `shadow-mobile/lib/screens/ontology_browser_screen.dart` | — | **空** | — | 零引用（连文件都没被 import） |
| 直播 | mobile | `shadow-mobile/lib/screens/livestream_screen.dart` | — | **空** | — | 零引用（产品明确「入口隐藏」⇒ 有意为空，不是遗漏） |
| 智能客服 | mobile | `shadow-mobile/lib/screens/customer_service_screen.dart` | — | **空** | — | 零引用（产品明确「入口隐藏」⇒ 有意为空，不是遗漏） |
| 真机联调族（端脑真字节） | mobile | `shadow-mobile/integration_test/encephalon_test_endpoint.dart` | 真机 integration_test/／test_driver/ | **有但不对** | `shadow-mobile/integration_test/encephalon_test_endpoint.dart` | 闸本身正确（没配⇒跳过／配了探不通⇒红）⇒ 但探的是 /health ⇒ 真端脑回 403 ⇒ 永远红；且六个用例文件打的是 2026-11-03 已删的旧方言路由（/api/providers、/api/memory/search）⇒ 真端脑一律 404 |
## 3 · 缺口清单（**这 25 条就是发布前那一刀要拦的**）

### 3.1 · 桌面端页面零引用（10 条）

页面**在路由里**，但**没有任何测试导航到它** ⇒ ⇒ 页面渲染坏了照样绿。
其中五个是**薄壳**（`AgentsPage`／`IdentityPage` 复用 `SettingsPage`）⇒ ⇒ 覆盖
落在组件上；三个是**组件级已覆盖、页面级零引用**（`OntologyPage`／
`OntologyBrowserPage`／`PreviewsPage`）；两个是**真空白**（`ModelDownloadPage`／
`PromptSettingsPage`）。

### 3.2 · 桌面端 Rust 后端零单测（5 条）

`external_tools.rs`／`opencode_manager.rs`／`logger.rs`／`feishu_mcp/client.rs`
无 `#[cfg(test)] mod tests`；`lib.rs`（1959 行的**命令注册中枢**）的 `mod tests {}`
里**一条 `#[test]` 都没有**。

### 3.3 · 「有但不对」的十条（**有测试，但证明不了用户路径**）

⚠️ **普通 CI 档 9 条 ＋ 真机档 1 条** ⇒ ⇒ 「有但不对」**跨两个分母**
⇒ ⇒ 真机档那一条**不许**被普通 CI 的绿吞掉。

| 功能 | 为什么坏了还绿 |
|---|---|
| 执行追踪页 | e2e-ui 只断言 `h1` 含「执行追踪」⇒ 追踪内容坏了照样绿 |
| 电脑操作页 | 只测工具注册表形状 ⇒ 页面本身零引用 |
| 设备组／配对页 | 只断言标题／按钮存在 ⇒ 无任何组管理行为断言 |
| 设备发现（移动） | `mdns_discovery.dart` 零测试引用 ⇒ 真正的发现面没被测 |
| OpenUI 程序／面（移动） | `openui_widgets.dart`（真正的渲染面）零测试引用 |
| 提醒收件箱（移动） | live 档整份默认跳过 ⇒ 移动端单看恒为空跑 |
| 通知点回 App／后台常驻（移动） | 只读源码文本做字符串计数 ⇒ 不是行为断言 |
| 声纹注册（移动） | `_FakeRecorder` 替身 ⇒ 真麦克风面没被测 |
| 内嵌相机（移动） | 假 driver ＋ 源码文本断言 ⇒ 真摄像头面没被测 |
| 真机联调族（移动） | 见 §4 |

### 3.4 · 真机档（**单列**）

真机档 18 条：7 条已覆盖（带真机手段）、1 条「有但不对」（真机联调族）、
10 条「需真机但零测试」—— BLE 配网／USB 音频路由／AEC／VAD 自检／ASR 自检／
报告 WebView ＋ 桌面端四档 live 档 ＋ `src-tauri/tests/` 三个集成测试。

⚠️ **这一档不许并进普通 CI 当绿** ⇒ ⇒ 它要**真设备／打包产物**才判得了。

## 4 · 假绿点名（三族，**逐条给处置**）

### 4.1 · 「连不上却算绿」（连**不上**／服务缺席 ⇒ 当作跳过或通过）

| 位置 | 现状 | 处置 |
|---|---|---|
| `shadow-desktop/tests/api-contract/contract.test.ts:121-134` | 端脑不可达 ⇒ `ctx.skip()`；**整份契约套件跳过而退出码仍 0** | **登记为「有但不对」**（§3.3 家族）⇒ ⇒ 缺口可见 ⇒ ⇒ 不许当绿 |
| `shadow-desktop/tests/api-contract/schemas.test.ts`（11 处 `ctx.skip()`） | 没配 admin 钥匙 ⇒ admin 类形状探测一条都不跑 | 同上 |
| `shadow-desktop/tests/api-contract/a2ui-live.test.ts`（6 处） | 活端脑字节面缺席 ⇒ 全跳 | 同上 |
| `shadow-desktop/tests/api-contract/server-check.ts:88` | `reachable: resp.ok || 401 || 404` ⇒ **404 也算「可达」** ⇒ 陌生服务会被当成端脑 | **登记为「有但不对」** |
| `shadow-desktop/tests/e2e-ui/global-setup.ts:435-441` | 端脑起不来 ⇒ 只 `console.warn` ⇒ 步骤仍绿 | **登记为「有但不对」** |
| `shadow-mobile/test/unit/{brain_model_defaults_live,endbrain_task_face_live,reminder_inbox_live}_test.dart` | 缺环境变量 ⇒ **整份 live 档全跳** | **登记为「有但不对」**（提醒收件箱已入 §3.3） |
| `shadow-mobile/test/unit/chat_provider_agui_test.dart:309-317` | 缺 `AGUI_LIVE_SSE` ⇒ 跳过 | 登记 |
| `shadow-mobile/integration_test/encephalon_test_endpoint.dart` | **没配 ⇒ 明确跳过；配了却探不通 ⇒ 红** ⇒ ⇒ **这一族是全仓最正确的形状** | **保留**（它是参考实现） |

### 4.2 · 「端脑地址蒙端口」（写死端口，不读真实运行端口）

| 位置 | 判定 | 处置 |
|---|---|---|
| `shadow-desktop/src/pages/GroupPage.tsx:52-53`、`src/components/business/DeviceCard.tsx:63` | `60080` 是**毫秒**不是端口（60.08 s） | **不许改**（排除证据） |
| `shadow-desktop/src/lib/endpointDefaults.ts:51`、`src/lib/brainEndpoint.ts:73` | `60080` 只作**旧持久化值识别**用，**不再是任何默认值** | 保留 |
| `shadow-desktop/src-tauri/src/telencephalon_http.rs:81` | `BIND_ADDR` ＝ 回环 ＋ **端口 0**（系统分配） | **正确的做法**（参考） |
| `shadow-mobile/lib/**` 的 60080 命中（8 处） | **全是注释**（解释历史）⇒ ⇒ 零活字面量 | 保留 |
| `shadow-desktop/tests/support/endbrain-endpoint.ts:36` | 独立 server 的**唯一**合法默认口 | 保留（被 `tests/lib/endbrainEndpointSource.test.ts` 钉住） |
| `shadow-desktop/tests/api-contract/scrape-endpoints.mjs:113` | `SHADOW_TELENCEPHALON_URL || 'http://127.0.0.1:60080'` ⇒ ⇒ 端脑在别的口时**抓的是别人的脸** | **登记为「有但不对」** |
| `shadow-desktop/tests/lib/resourcesLive.test.ts:56` | 硬编码回落 `18080` | **登记为「有但不对」** |
| `shadow-desktop/tests/wdio/wdio.conf.ts:37` | 默认口写死且是 `localhost`（IPv6 优先 ⇒ 落到 `::1`） | **登记为「有但不对」** |
| `shadow-mobile/integration_test/xplat_memory_test.dart:251` | 宿主侧取账号码**写死 60081** | **登记为「有但不对」** |

### 4.3 · 「只测内部不测用户路径」

| 位置 | 为什么坏了还绿 | 处置 |
|---|---|---|
| `shadow-desktop/tests/tauri-e2e/smoke/api.test.ts:11-13`（及 `tests/wdio/api.test.ts:10-13`） | 探 `/healthz` ⇒ **桌面那张**进程内脑面**天生没有** ⇒ 探错了对象 ⇒ ⇒ **与仓内自己的判据 `tests/support/brain-face-probe.test.ts:16-18` 直接矛盾** | **登记为「有但不对」** |
| `shadow-desktop/tests/tauri-e2e/smoke/features.test.ts:137-143` | `/hippocampus/api/memory` 只断言 200 ⇒ 回的是**存储错误文本**也绿 | 登记 |
| `shadow-desktop/tests/tauri-e2e/smoke/features.test.ts:72-76` | 逐条核字段 ⇒ **列表为空时零断言执行** | 登记 |
| `shadow-desktop/tests/e2e-ui/telencephalon-endpoints.spec.ts`（全篇） | 全部 `request.get/post` **直打端脑** ⇒ ⇒ 完全不经桌面 UI | 登记 |
| `shadow-desktop/tests/lib/endbrainEndpointSource.test.ts`（全篇） | 纯**源码文本扫描** ⇒ ⇒ 不执行任何产品代码 | 保留（它是**尺子**，不是功能测试） |
| `shadow-mobile/test/unit/captured_attachment_test.dart:134-139` | 读**源码文本**再断言 `contains` | **登记为「有但不对」** |
| `shadow-mobile/test/unit/notification_entry_route_test.dart:51-70` | 纯文本计数／否定断言 | **登记为「有但不对」** |
| `shadow-mobile/test/widget/nav_conversation_modes_test.dart:40-43` | 只断言文件**存在** | **登记为「有但不对」** |

### 4.4 · 「打的不是那台服务」（**对着真端脑必 404**）

| 位置 | 现状 | 处置 |
|---|---|---|
| `shadow-mobile/integration_test/{api_flow,group_flow,identity_resolution,memory_flow,model_share,xplat_memory}_test.dart` | 六个联调用例文件打的是 **2026-11-03 已删的旧方言**（`/api/providers`／`/api/skills`／`/api/agents`／`/api/tasks`／`/api/mcp/servers`／`/api/conversations`／`GET /api/memory/search`）⇒ ⇒ 而它们打的是**端脑**（`ENDBRAIN_URL`）⇒ ⇒ 真端脑**一律 404**（探针实测） | **登记为「有但不对」**（§3.3）⇒ ⇒ 属**产品面／测试面**问题，不代改（兄弟在飞面） |
| `shadow-desktop/src/lib/prefrontalClient.ts:653,657,664` | 调 `/api/providers`（GET／POST／DELETE）—— ⚠️ **这一条是「前额叶的方言」**（`prefrontal/src/server/routes.rs:71-75` **确实**有这族路由）⇒ ⇒ 而端点映射表把它登记为 `differs`（**已知分歧，不是未登记缺口**）⇒ ⇒ **不许**把它当成「已删方言」 | 保留（**是分歧不是缺陷**）⇒ ⇒ 但**部署形状**要说得清：desktop `PrefrontalClient.getBaseUrl()` 先取 `useTelencephalonStore...connection.baseUrl`、**才**回落 `prefrontalUrl()` ⇒ ⇒ 若用户配的是端脑地址，这一发就**落到端脑**⇒ ⇒ 那时 `/api/providers` 才 404 |

⚠️ **这一族是「探活绿了、然后整族红」** —— 端脑**明明在**（`/healthz` ⇒ 200）⇒ ⇒
闸**正确认出它** ⇒ ⇒ 测试体真跑 ⇒ ⇒ 打到**那台服务没有的路由** ⇒ ⇒ **404**
⇒ ⇒ 红得**有信息**（不是「连不上」）⇒ ⇒ 这一族正是「两段证据各管一段」的读数。

⚠️ **不许把「分歧」写成「缺陷」** —— `/api/providers` 在**前额叶**上是活路由
⇒ ⇒ 端点映射表记的是 `differs`（**已知分歧**）⇒ ⇒ 本刀只把它**点名**，
**不下「产品有缺陷」的结论**（那要等产品侧自己裁决部署形状）。

## 5 · 真机打包集成测试线（**第一版，2026-12-11**）

### 5.1 · 线的形状

```
① 出 APK（arm64-v8a）        flutter build apk --debug --target-platform android-arm64
② 出 Tauri 二进制             pnpm tauri build（桌面侧）
③ adb reverse 接**端脑实际口** adb reverse tcp:<设备口> tcp:<宿主实际口>
④ 跑 integration_test/        flutter test integration_test/<x>_test.dart -d <设备>
                             --dart-define=ENDBRAIN_URL=http://127.0.0.1:<设备口>
⑤ 桌面侧跑 e2e-ui／wdio       pnpm exec playwright test
```

⚠️ **地址不许蒙** —— `ENDBRAIN_URL` **无默认端口**；
**没配 ⇒ 明确跳过**（说清为什么）／**配了却探不通 ⇒ 红**。
⇒ ⇒ 判据在 `shadow-mobile/integration_test/encephalon_test_endpoint.dart`（单一真源）。

### 5.2 · 这一刀量到的读数（**主机级 ＋ 真机级**）

| 段 | 读数 |
|---|---|
| APK | `app-debug.apk` **98555915 B**；`aapt dump badging` ⇒ **`native-code: 'arm64-v8a'`**（只有 arm64-v8a，**不含** x86_64） |
| 设备 | SM-F946U／Android 15／arm64-v8a（`192.168.31.193:38049`） |
| adb reverse | `tcp:18080 → tcp:60195`（**宿主侧那个口＝端脑进程**`--port` 给的实际口**） |
| 设备侧探活 | `curl http://127.0.0.1:18080/healthz` ⇒ **200** ＋ 体检 JSON ⇒ ⇒ **设备真的够到了端脑** |
| 探活路由（修前） | 移动端那一族探 `/health` ⇒ 真端脑回 **403**（`telencephalon_door_unclassified`）⇒ ⇒ **明明连上了却判红** ⇒ ⇒ 读数**没有信息** |
| 探活路由（修后） | 改成**先 `/healthz` 再回落 `/health`**（与桌面端 2026-11-05 那一刀**同一个形状**）⇒ ⇒ 闸**正确认出端脑在** ⇒ ⇒ 测试体真跑起来 ⇒ ⇒ 打真端脑 ⇒ ⇒ **404** |
| 真机联调族真跑 | `api_flow_test.dart` ⇒ **8 条测试体真跑**（不再跳过）⇒ ⇒ 全部打到真端脑 ⇒ ⇒ `/api/providers` 等 ⇒ **404** |

⚠️ **404 是这一刀最有价值的读数** —— 六个联调用例文件打的是
**2026-11-03 已删的旧方言**（`/api/providers`、`/api/skills`、`/api/agents`、
`/api/tasks`、`/api/mcp/servers`、`/api/conversations`、`GET /api/memory/search`）
⇒ ⇒ 真端脑那一族**一律 404** ⇒ ⇒ 那些用例**对着任何真端脑都过不了**。
⇒ ⇒ 产品侧已改用新方言（`shadow-mobile/lib/services/prefrontal_client.dart:221-230`
逐字写着「**前额叶方言的这一族已经删掉了**」）。

⚠️ **两段证据各管一段、不许互相顶替**：
**端脑真发字节**（设备 ＋ adb reverse ＋ 真端脑）**管**「探活与路由」这一格；
**移动端现拼字节**（`lib/services/endbrain_endpoint.dart` 那个单一真源）**管**
「产品面地址从哪来」这一格。⇒ ⇒ 前者**不能**顶替后者的读数，反之亦然。

### 5.3 · 这一刀**没有**测到的（**未测到 ＋ 原因**）

| 项 | 未测到 | 原因 |
|---|---|---|
| **真机全链路**（模型→AG-UI→程序→卡片） | 未测到 | 本机**没有** `libencephalon.so`（`shadow-mobile/android/app/src/main/jniLibs/arm64-v8a/` 下只有 `libc++_shared`／`libonnxruntime`／`libshadow_aec`／`libsherpa-onnx-c-api`）⇒ ⇒ APK **不带**端脑运行时 |
| 桌面 **Tauri exe** | 未测到 | 本机链接不出来（link.exe **1169** 内存不足 ＋ 第三方 **LNK2038** CRT 不一致）⇒ ⇒ 与本刀零交集 |
| 移动端 `libencephalon.so` 运行时 | 未测到 | 需要跨编 NDK ＋ 兄弟仓 `encephalon/scripts/build-android.ps1` ⇒ ⇒ 本机没编 |

## 6 · 发布前闸（**第一版骨架**）

| 件 | 位置 | 作用 |
|---|---|---|
| 数据真源 | `fixtures/release/coverage-matrix.json` | 功能 × 端 × 手段 × 四档 ＋ 证据 ＋ 缺口 |
| 判据库 | `scripts/lib/release-coverage.mjs` | 纯函数（零 I/O）⇒ ⇒ 自检能喂合成夹具 |
| 闸 | `scripts/check-release-coverage.mjs` | **缺测判红**（R1）＋ 矩阵自己坏了判红（R2） |
| 投影对账 | `scripts/lib/release-coverage-doc.mjs` | **R5 · 文档是矩阵的投影** ⇒ ⇒ 两边漂移判红（双向 ＋ 状态一致 ＋ 证据不许弱于矩阵） |
| 接线 | `.github/workflows/release-e2e-coverage.yml` | 落盘（仓外）＋ 判读通道 ＋ **带分母的汇总** |

⚠️ **判据不放宽** —— 本闸**红着**上线（缺口 25）⇒ ⇒ 这是**如实**的：
那 25 条要么补覆盖，要么登记成「有但不对／空」并写清差在哪。
⇒ ⇒ **不许**靠放宽判据让红消失。

⚠️ **尺子有牙** —— `node scripts/check-release-coverage.mjs --self-test` ⇒ ⇒ **23/23 绿**
（每条规则都有「该抓的抓得到」＋「**不该抓的不抓**」两枚孪生）⇒ ⇒ 尺子有分辨力。

⚠️ **R5 是本刀补上的第四道防线** —— 矩阵（JSON）与文档（Markdown）**各写各的**
⇒ ⇒ 「矩阵说已覆盖、文档说有但不对」**没有任何东西会红** ⇒ ⇒ 那是**假绿的第四族**
⇒ ⇒ 现在**文档是矩阵的投影**：矩阵 79 格 ⇔ 文档 79 行，逐格对账
⇒ ⇒ 矩阵有的文档必须、文档有的矩阵必须有、状态必须一致、证据不许弱于矩阵。

⚠️ **本闸判的是「发布前那道闸能不能判」** ⇒ ⇒ **不判**「功能正不正常」
⇒ ⇒ 那是测试跑出来的读数。