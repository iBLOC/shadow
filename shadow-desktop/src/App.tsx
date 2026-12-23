import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useEffect } from 'react';
import { Layout } from './components/Layout';
import { AppInitializer } from './components/AppInitializer';
import { PWAInstallPrompt } from './components/PWAInstallPrompt';
import { GlobalErrorDialog } from './components/error/GlobalErrorDialog';
import { ShortcutManager } from './components/ShortcutManager';
import { installGlobalErrorHandlers } from './lib/errorTriggers';
import { migrateFromLocalStorage } from './lib/migrateSettings';
import { migrateLegacyTenant } from './lib/tenantMigration';
// ⚠️ **唤醒桥**（2026-12-20）—— 把「用户给的名字」推给原生侧 ＋ 接住命中。
import { startWakeBridge, pushWakeConfig } from './lib/wakeListener';
import { useWakeStore } from './stores/wakeStore';
import { useDeviceStore } from './stores/deviceStore';
import { isTauri } from './lib/platform';
import { safeEventListen } from './lib/tauriSafe';
import { notify, notifyIfWindowHidden } from './lib/notify';
import { startReminderPoller } from './lib/reminderInbox';
// ⚠️ **「主动消息」的投递面** —— 前额叶的评估器**已经判过**「值得说」
// ⇒ ⇒ 客户端**只做投递**（会话内消息 ＋ 系统通知 ⇒ ⇒ **两件都要**）。
import {
  isProactiveNotification,
  deliverProactiveNotification,
  appendProactiveToConversation,
} from './lib/proactiveInbox';
import { encephalonClient } from './lib/encephalonClient';
import { useTranslation } from 'react-i18next';
import { useThemeStore } from './stores/themeStore';
import { useIdentityStore } from './stores/identityStore';
import { TaskBoardPage } from './pages/TaskBoardPage';
import { ConversationPage } from './pages/ConversationPage';
import { MCPPage } from './pages/MCPPage';
import { SkillsPage } from './pages/SkillsPage';
import { MemoryPage } from './pages/MemoryPage';
import { OntologyPage } from './pages/OntologyPage';
// 本体浏览器 —— 本体结构 ＋ 数据 ＋ SQL 的通用查看面（账目页退场后，
// 浏览本体里的任何东西都走这一条路）。
import { OntologyBrowserPage } from './pages/OntologyBrowserPage';
import { SettingsPage } from './pages/SettingsPage';
import { AgentsPage } from './pages/AgentsPage';
import { IdentityPage } from './pages/IdentityPage';
// ⚠️ **模型那三页**（2026-12-18 拆三页那一刀）——
//    「本地模型」＝资产管理（装了什么、能下什么、占多少盘）；
//    「默认模型」＝行为配置（每种能力默认用哪个）；
//    「供应商接入」＝另开一页（/providers），不再混在模型页里。
import { LocalModelsPage } from './pages/LocalModelsPage';
// ⚠️ **动作库管理**（2026-12-19）—— 独立成页（与「模型那三页」同一口径）：
//    列出／导入／删除／改名／预览；**库在 mirage 侧**，这一页只调接口。
import { MotionLibraryPage } from './pages/MotionLibraryPage';
import { DefaultModelsPage } from './pages/DefaultModelsPage';
import { SetupPage } from './pages/SetupPage';
import { DiscoveryPage } from './pages/DiscoveryPage';
import { LogsPage } from './pages/LogsPage';
import { EncephalonStatusPage } from './pages/EncephalonStatusPage';
import { FlowsPage } from './pages/FlowsPage';
import { GroupPage } from './pages/GroupPage';
import { ModelOnboardingPage } from './pages/ModelOnboardingPage';
// ⚠️ **「供应商接入」这一页有两条腿**（桌面走 Tauri 命令／web 走大脑面）
//    ⇒ ⇒ 分派在**路由层**（下面那条路由）⇒ ⇒ 两个页面组件各自**不判环境**
//    ⇒ ⇒ 判据测各自那一腿时**不用**先声明「我是桌面」。
import { ProvidersPage } from './pages/ProvidersPage';
import { LegacyProvidersPage } from './pages/LegacyProvidersPage';
import { TracePage } from './pages/TracePage';
import { DocumentPage } from './pages/DocumentPage';
import { PreviewsPage } from './pages/PreviewsPage';
import { ResourcesPage } from './pages/ResourcesPage';
import { ComputerUsePage } from './pages/ComputerUsePage';
import { WorkflowStudioPage } from './pages/WorkflowStudioPage';
import { JdmEditorPage } from './pages/JdmEditorPage';
import { PromptSettingsPage } from './pages/PromptSettingsPage';
import './App.css';

function App() {
  const { t } = useTranslation();
  useEffect(() => {
    installGlobalErrorHandlers();
    migrateFromLocalStorage();
    void (async () => {
      // 顺序是有讲究的：**先定是谁 → 再搬旧记忆 → 最后读记忆**。
      //
      // 1. 租户由大脑说了算（`GET /shadow/v1/identity`）：有账号就是那个
      //    人格，没账号才是 `"default"`（老部署逐字节不变）。
      // 2. 一次性迁移把 `"default"` 桶里的记忆与任务复制到人格桶。**必须
      //    在读记忆之前** —— 主题色就住在旧桶里，先读就会读不到，界面
      //    会「丢」掉用户的主题色。
      // 3. 主题色记忆的恢复排在迁移之后。
      const tenant = await useIdentityStore.getState().resolve();
      try {
        const migrated = await migrateLegacyTenant(tenant);
        if (migrated.ran) {
          console.info(
            `[identity] 租户迁移 → ${tenant}：记忆 ${migrated.memoriesCopied} 条、任务 ${migrated.tasksCopied} 条` +
              (migrated.errors.length ? `（${migrated.errors.length} 条出错，下次会再试）` : '')
          );
        }
      } catch (e) {
        console.warn('[identity] 租户迁移失败:', e);
      }
      // 「主题色也是记忆的一部分」—— 启动时把影子在海马体里记住的外观偏好
      // 恢复回来。读不到（大脑没起 / 离线）就继续用本地那一份，不报错。
      void useThemeStore.getState().hydrateFromMemory();
    })();
  }, []);

  // ⚠️ **唤醒桥**（2026-12-20）—— 「用户给的名字」推给原生侧 ＋ 接住命中。
  //
  // ⚠️ **主窗口收起来（进桌宠态）时这一段仍在跑** —— 桌宠形态只是**藏**主窗口
  // （webview 还活着）⇒ ⇒ 命中照样收得到 ⇒ ⇒ 原生侧再把主窗口叫出来。
  useEffect(() => {
    if (!isTauri()) return;
    let stop: (() => void) | null = null;
    void startWakeBridge().then((fn) => {
      stop = fn;
    });
    // ⚠️ **改了名字要立刻推上去** —— 否则原生侧还拿旧名字去匹配
    // ⇒ ⇒ 那是「配了不生效」。
    const unsubscribe = useWakeStore.subscribe((state, prev) => {
      if (state.name !== prev.name || state.aliases !== prev.aliases) {
        void pushWakeConfig();
      }
    });
    // ⚠️ **换了麦克风要立刻推上去** —— 设备那一格选的那台
    //    ⇒ ⇒ 唤醒必须跟着换 ⇒ ⇒ 否则「设备页选的那台」与
    //    「唤醒在听的那台」不是同一台 ⇒ ⇒ 那是「选了没用」。
    const unsubscribeDevice = useDeviceStore.subscribe((state, prev) => {
      if (state.selection.microphone !== prev.selection.microphone) {
        void pushWakeConfig();
      }
    });
    return () => {
      unsubscribe();
      unsubscribeDevice();
      stop?.();
    };
  }, []);

  // v2.9 — 后台通知：mTLS 连接**断在后台**（窗口藏在托盘）时给用户一个出口。
  // ⚠️ 现有事件（ws_connected / ws_disconnected，ws_client.rs 发的）此前在
  // 前端**零监听** ⇒ 断了没人知道；这里只补「藏着的窗口」这一格 ——
  // 可见时用户正看着界面，弹通知是打扰（notifyIfWindowHidden 里拦）。
  // web 构建没有这条事件链 ⇒ isTauri() 拦掉。
  // 独立 effect（不跟启动迁移挤一个）：语言切换重挂这条监听是便宜的，
  // 重跑迁移不是。
  useEffect(() => {
    if (!isTauri()) return;
    let unlisten: (() => void) | null = null;
    void safeEventListen<void>('ws_disconnected', () => {
      void notifyIfWindowHidden(
        t('notifications.wsDisconnectedTitle'),
        t('notifications.wsDisconnectedBody'),
      );
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, [t]);

  // v2.11 — **提醒（通知）轮询** —— 大脑响了 ⇒ ⇒ 把它送到用户眼前。
  //
  // ⚠️ 大脑以前**在生产上从不构造**调度器 ⇒ ⇒ 用户在对话里说「提前 10 分钟
  // 提醒我」⇒ ⇒ 提醒存进任务库 ⇒ ⇒ **永远不响** ⇒ ⇒ 而每一步都成功
  // ⇒ ⇒ 失败长得像成功。现在大脑会响了 ⇒ ⇒ 这一段是「收到」那个出口。
  //
  // ⚠️ **只有真的送出去了才确认** —— 送不出去（没系统通知权限 / 不是
  // Tauri）⇒ ⇒ 那条提醒**留在大脑的待办里** ⇒ ⇒ 下个周期再送 ⇒ ⇒ 绝不
  // 确认掉一条用户没看到的提醒（那会让提醒**静默消失**）。
  useEffect(() => {
    const stop = startReminderPoller({
      source: encephalonClient,
      deliver: async (n) => {
        // ⚠️ **「主动消息」那一族** —— 走到这里说明前额叶**评估通过**了
        // ⇒ ⇒ 客户端**不许**再判一次「该不该说」⇒ ⇒ 只管送到用户眼前。
        if (isProactiveNotification(n)) {
          return deliverProactiveNotification(n, {
            notificationTitle: t('proactive.title'),
            appendToConversation: appendProactiveToConversation,
            notify: (title, body) => notify(title, body),
            // ⚠️ **半投递也要看得见** —— 「一条成功就 ack」⇒ ⇒ 失败的那一条
            // **不会**在下一轮重投 ⇒ ⇒ 不说出去就静默丢失。
            onChannelFailure: (channel, error) =>
              console.warn(`[proactive] ${channel} 投递失败`, error),
          });
        }
        const body =
          n.notification_type === 'Overdue'
            ? t('reminders.overdue', { title: n.task_title })
            : n.notification_type === 'NeedsConfirmation'
              ? t('reminders.confirm', { title: n.task_title })
              : t('reminders.reminder', { title: n.task_title });
        return notify(t('reminders.title'), body);
      },
      onError: (e) => console.warn('[reminders]', e),
    });
    return stop;
  }, [t]);

  return (
    <BrowserRouter>
      <GlobalErrorDialog />
      <ShortcutManager />
      <PWAInstallPrompt />
      <Routes>
        <Route path="/setup" element={<SetupPage />} />
        <Route path="/onboarding" element={<ModelOnboardingPage />} />
        <Route path="/" element={<AppInitializer><Layout /></AppInitializer>}>
          {/* 对话为主：默认落地页是对话，不是任务看板。
              重定向而不是直接渲染，是为了让侧栏的「对话」项保持高亮。
              ⚠️ 2026-11-27：规范路径改成 `/chat`（与移动端逐字同路径）——
              `/conversation` 保留为**别名**（旧深链、快捷键、书签都还进得来）。 */}
          <Route index element={<Navigate to="/chat" replace />} />
          <Route path="tasks" element={<TaskBoardPage />} />
          <Route path="chat" element={<ConversationPage />} />
          <Route path="conversation" element={<ConversationPage />} />
          {/* 智能体 / 身份 —— 2026-11-27 从设置里升成**独立页**。
              零复制：让 SettingsPage 直接落到对应那一节（initialSection），
              不切那 600 行的函数、不产生第二份实现。 */}
          <Route path="agents" element={<AgentsPage />} />
          <Route path="identity" element={<IdentityPage />} />
          {/* ⚠️ **本地模型**（资产管理）—— 清单来自大脑内嵌的 neuron；
              下载、校验与删除都由服务端执行 —— 客户端只发起与查进度。 */}
          <Route path="models" element={<LocalModelsPage />} />
          {/* ⚠️ **默认模型**（行为配置）—— 每种能力默认用哪个、绑给哪个叶区。 */}
          <Route path="models/defaults" element={<DefaultModelsPage />} />
          {/* ⚠️ **动作库管理**（2026-12-19）—— 动作库在 mirage 侧 ⇒ ⇒
              这一页**只调接口**（不自己管目录、不自己解 .mirage-motion）。 */}
          <Route path="motion-library" element={<MotionLibraryPage />} />
          {/* ⚠️ **旧入口保留为重定向** —— 旧深链、书签、ASR 快捷出口都还进
              得来 ⇒ ⇒ 落在「本地模型」那一页（旧「模型下载」页已归位）。 */}
          <Route path="models/download" element={<Navigate to="/models" replace />} />
          {/* ⚠️ 路径 /voice 不再是「另起一间的语音页」**（那一页挂的是大脑**没有**
              的 WebRTC 路由 ⇒ ⇒ 死的）⇒ ⇒ 现在它**就是对话页的长对话态**
              ⇒ ⇒ 与移动端同一句口径（移动端 2026-11-16 同款）⇒ ⇒ 深链进来
              ⇒ ⇒ 直接是长对话（ConversationPage 按 pathname 判定初始态）。 */}
          <Route path="voice" element={<ConversationPage />} />
          <Route path="group" element={<GroupPage />} />
          <Route path="mcp" element={<MCPPage />} />
          <Route path="jdm-editor" element={<JdmEditorPage />} />
          <Route path="skills" element={<SkillsPage />} />
          <Route path="prompt-settings" element={<PromptSettingsPage />} />
          <Route path="memory" element={<MemoryPage />} />
          <Route path="ontology" element={<OntologyPage />} />
          <Route path="ontology-browser" element={<OntologyBrowserPage />} />
          <Route path="logs" element={<LogsPage />} />
          <Route path="document/:taskId" element={<DocumentPage />} />
          <Route path="previews" element={<PreviewsPage />} />
          <Route path="resources" element={<ResourcesPage />} />
          <Route path="computer-use" element={<ComputerUsePage />} />
          <Route path="workflow-studio" element={<WorkflowStudioPage />} />
          <Route path="cortex-status" element={<EncephalonStatusPage />} />
          {/* ⚠️ 2026-11-27：规范路径是 `/encephalon`（旧名
              2026-09 就改名了，路径一直没跟上）—— `/cortex-status` 保留
              为**别名**（旧深链、书签、大脑状态页的深链接都还进得来）。 */}
          <Route path="encephalon" element={<EncephalonStatusPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="discovery" element={<DiscoveryPage />} />
          <Route path="flows" element={<FlowsPage />} />
          {/* ⚠️ **供应商接入有两条腿** —— 桌面（Tauri）走 Tauri 命令那一页；
              web 构建没有 sidecar ⇒ ⇒ 走大脑面那一页（`/models/providers` ＋ admin 头）
              ⇒ ⇒ 两条腿打的是同一张面（大脑的供应商注册表）⇒ ⇒ 能力是同一个。 */}
          <Route
            path="providers"
            element={isTauri() ? <ProvidersPage /> : <LegacyProvidersPage />}
          />
          <Route path="trace" element={<TracePage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
