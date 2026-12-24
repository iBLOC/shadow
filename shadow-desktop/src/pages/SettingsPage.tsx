import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { NativeSelect } from '../components/ui/native-select';
import { useTranslation } from 'react-i18next';
import {
  Database, Globe, Monitor, Sun, Moon, RefreshCw, Server,
  HardDrive, Shield, Bell, Keyboard, ChevronRight,
  Trash2, Plus, Brain, ChevronDown,
  AlertCircle, Boxes, Search, ScanLine, Link2, Unlink, Wand2,
  Sparkles, Settings, Play, Camera, PlugZap, Bluetooth, Pipette, MonitorSpeaker,
  AudioWaveform,
} from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { safeInvoke, safeInvokeOrThrow } from '../lib/tauriSafe';
import { isTauri } from '../lib/platform';
import { useThemeStore } from '../stores/themeStore';
import {
  accentPresets,
  bestForeground,
  surfaceOverrides,
} from '../styles/accent.g';
// ⚠️ `normalizeHexColor` 住在**手写模块**里，不在生成物 `accent.g` 里
//   （生成器下一次跑就会抹掉生成物里的手写行 ⇒ ⇒ 而「生成物 ≠ 生成器输出」
//   会让生成物判据当场判红 ⇒ ⇒ 见 src/styles/hexColor.ts 的说明）。
import { normalizeHexColor } from '../styles/hexColor';
import { MemoryStorageCard } from '../components/settings/MemoryStorageCard';
import { MemoryRetentionCard } from '../components/settings/MemoryRetentionCard';
import { MemoryResetCard } from '../components/settings/MemoryResetCard';
import {
  fileToBackgroundDataUrl,
  isChatBackgroundDataUrl,
} from '../lib/chatBackground';
import { useChatDisplayStore } from '../stores/chatDisplayStore';
// ⚠ **「默认渲染档」的枚举面** —— 唯一真相源在 `lib/openui/renderTier`
// ⇒ ⇒ 这里只取值（加值 = 改那一个文件）。
import { normalizeRenderTier } from '../lib/openui/renderTier';
import { useEncephalonStore } from '../stores/encephalonStore';
import { useAgentStore } from '../stores/agentStore';
import { useShortcutStore } from '../stores/shortcutStore';
import { SHORTCUT_ACTION_IDS } from '../lib/shortcutActions';
import { formatChord, isBareTypingChord } from '../lib/shortcutKeys';
import {
  startGlobalKeyCapture,
  stopGlobalKeyCapture,
  onGlobalKeyCapture,
} from '../lib/globalKeysClient';
import { encephalonClient, type ScanResult, type InstalledWasmList, type AgentSearchResponse, type McpAgentBinding, type McpServerRecord, type ModelProvider } from '../lib/encephalonClient';
// ⚠️ **唯一那一份 id 归一**（2026-12-20 真机读数驱动）—— 只有第一段是引擎段
// 才剥 ⇒ ⇒ 云 id 与组织前缀 id 一个字都不动。
import { neuronBareId } from '../lib/neuronModelId';
import { type ProviderListState } from '../lib/modelConfigProbe';
// ⚠️ **叶区 / agent 的显示名**（2026-11-22）—— 大脑那边只有英文原名 ⇒ ⇒
// 界面顶着英文名 ⇒ ⇒ 用户原话：「各个agent都是英语名称 这个需要i18n支持」。
import { lobeDisplayName, lobeRawName } from '../lib/lobeLabels';
import { AgentCapabilityPicker } from '../components/business/AgentCapabilityPicker';
import { serializeRequiredCapabilities } from '../lib/agentCapabilities';
import { IdentityPanel } from '../components/business/IdentityPanel';
import { UpdateChecker } from '../components/business/UpdateChecker';
import { VideoSourcesCard } from '../components/business/VideoSourcesCard';
// ⚠️ **「设备」那一节**（2026-12-20 设备选择刀）—— 摄像头／麦克风／扬声器
//    三类各一行（系统默认／手动指定 ＋ 试听或测试）。
import { DevicesCard } from '../components/settings/DevicesCard';
import { ZitiClientCard } from '../components/settings/ZitiClientCard';
import { LanSharedCard } from '../components/settings/LanSharedCard';
import { BackgroundRunCard } from '../components/settings/BackgroundRunCard';
// ⚠️ **唤醒（叫名字）那一格** —— 2026-12-20 加回来的那一格（原生侧在跑）。
import { WakeWordCard } from '../components/settings/WakeWordCard';
// ⚠️ **设置页只有一张卡皮** —— 共享组件（2026-12-04 从页内私有抽出来的）。
import { SettingsCard, SettingRow } from '../components/settings/SettingsCard';
// ⚠️ **桌宠设置**（开关／大小／帧率 ＋ 游戏模式）—— 2026-12-25「桌宠可控面」。
import { PetSettingsCard } from '../components/settings/PetSettingsCard';
// ⚠️ **「应用信息」那一格**（2026-12-21）—— 版本／构建时间／构建提交／平台。
import { AboutCard } from '../components/settings/AboutCard';
import { SubsystemPanel } from '../components/business/SubsystemPanel/SubsystemPanel';
import { Button, Badge, EmptyState, Modal } from '../components/ui';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select';
import { Input } from '../components/ui/input';
import { cn } from '../lib/utils';

type SettingsSection = 'service' | 'video' | 'devices' | 'ui' | 'shortcuts' | 'data' | 'system' | 'subsystem' | 'integrations' | 'digitalHuman';
type AgentSection = 'internal' | 'custom' | 'wasm' | 'external';

const SECTIONS: { id: SettingsSection; icon: typeof Server; labelKey: string }[] = [
  { id: 'service', icon: Server, labelKey: 'settings.section.service' },
  // ⚠️ **数字人那一节**（2026-12-19）—— 动作库管理页的入口在这里
  //    ⇒ ⇒ 「独立成页 ＋ 导航可达」（与「模型那三页」同一口径）。
  { id: 'digitalHuman', icon: AudioWaveform, labelKey: 'settings.section.digitalHuman' },
  { id: 'video', icon: Camera, labelKey: 'settings.section.video' },
  // ⚠️ **设备那一节** —— 摄像头／麦克风／扬声器三类各一行。
  { id: 'devices', icon: MonitorSpeaker, labelKey: 'settings.section.devices' },
  { id: 'shortcuts', icon: Keyboard, labelKey: 'settings.section.shortcuts' },
  { id: 'subsystem', icon: Server, labelKey: 'settings.section.subsystem' },
  { id: 'integrations', icon: PlugZap, labelKey: 'settings.section.integrations' },
  { id: 'ui', icon: Monitor, labelKey: 'settings.section.ui' },
  { id: 'data', icon: Database, labelKey: 'settings.section.data' },
  { id: 'system', icon: Shield, labelKey: 'settings.section.system' },
];

/** **设置页那些节的 id**（URL 里 `?section=` 的合法取值）。 */
const SECTION_IDS: SettingsSection[] = SECTIONS.map((s) => s.id);

/**
 * 设置页。
 *
 * ⚠️ **`initialSection`（2026-11-27）** —— 让**别的规范路由**落到同一份实现
 * 上，而不是各自复制一份那段 JSX：
 *   · `/agents`   → `initialSection="service"`（智能体住在服务与智能体那一节）
 *   · `/identity` → `initialSection="data"`（身份住在数据组里）
 * 见 `pages/AgentsPage.tsx` / `pages/IdentityPage.tsx` 顶上的说明。
 *
 * 不传 ⇒ ⇒ 与以前逐字一致（默认 `service`）。
 */
export function SettingsPage({
  initialSection,
}: {
  initialSection?: SettingsSection;
} = {}) {
  // ⚠️ **当前那一节住在 URL 里**（2026-12-24）—— 「退到上一层」要能**逐字
  //    回到同一节**（设置·数字人 ⇒ ⇒ 动作库 ⇒ ⇒ 回来还在数字人那一节）
  //    ⇒ ⇒ 只留组件状态不够（重挂载就回到「服务」那一节）。
  //
  // ⚠️ **谁说了算** —— 显式传进来的 `initialSection`（`/agents`／`/identity`
  //    那一族）**优先**；没有传 ⇒ ⇒ 看 URL；URL 也没有 ⇒ ⇒ 「服务」。
  const [searchParams, setSearchParams] = useSearchParams();
  const sectionParam = searchParams.get('section');
  const initial: SettingsSection =
    initialSection ??
    (sectionParam && SECTION_IDS.includes(sectionParam as SettingsSection)
      ? (sectionParam as SettingsSection)
      : 'service');
  const [activeSection, setActiveSection] =
    useState<SettingsSection>(initial);

  const selectSection = useCallback(
    (section: SettingsSection) => {
      setActiveSection(section);
      // ⚠️ **切节就把 URL 跟上**（`replace` ⇒ 不在历史里堆一串）⇒ ⇒
      //    从这里点进「动作库」再退回来，落在**同一节**，不是「服务」。
      //    ⚠️ **传了 `initialSection` 的那一族不动 URL**（`/agents`／`/identity`
      //    的地址不该被设置页的节改写）。
      if (!initialSection) setSearchParams({ section }, { replace: true });
    },
    [initialSection, setSearchParams],
  );

  return (
    <div className="flex h-full gap-6 p-6">
      <SettingsSidebar activeSection={activeSection} onSelect={selectSection} />
      <main className="flex-1 overflow-y-auto pr-2">
        <SettingsHeader />
        {activeSection === 'service' && <ServiceAndAgentsSection />}
        {activeSection === 'digitalHuman' && <DigitalHumanSection />}
        {activeSection === 'video' && <VideoSourcesCard />}
        {activeSection === 'devices' && <DevicesCard />}
        {activeSection === 'shortcuts' && <ShortcutsSection />}
        {activeSection === 'subsystem' && <SubsystemPanel />}
        {activeSection === 'integrations' && <IntegrationsSection />}
        {activeSection === 'ui' && <UISection />}
        {activeSection === 'data' && <DataSection />}
        {activeSection === 'system' && <SystemSection />}
      </main>
    </div>
  );
}

/**
 * ⚠️ **这里原来有两颗死按钮**（「重置全部」「保存更改」）—— 它们没有 `onClick`，
 * 点了**什么都没发生** ⇒ ⇒ 「失败长得像成功」那一族。
 * ⇒ ⇒ 2026-12-04 **整颗摘掉**（不许「接上假动作」糊过去）：设置页里**每一张卡
 * 各自保存**（零信任卡、后台常驻卡…），页头那个「保存更改」从来没有任何东西
 * 可保存。
 */
function SettingsHeader() {
  const { t } = useTranslation();
  return (
    <div className="mb-6">
      <h1 className="text-2xl font-semibold text-foreground">{t('settings.title')}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{t('settings.subtitle')}</p>
    </div>
  );
}

/**
 * **数字人那一节** —— 形象 ＋ 它的动作库。
 *
 * ⚠️ **动作库在 mirage 侧** ⇒ ⇒ 这一节只是**入口**（去那一页）
 *    ⇒ ⇒ 清单／导入／删除／改名／预览**全由 mirage 说了算**
 *    ⇒ ⇒ 这一节**不复制**任何一份动作表（复制＝第二个真相来源）。
 */
function DigitalHumanSection() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <div className="space-y-4">
      {/* ⚠️ **桌宠那一格在前** —— 形象本身（开关／大小／帧率）比动作库更常用。 */}
      <PetSettingsCard />
      <SettingsCard
        title={t('settings.digitalHuman.title')}
        description={t('settings.digitalHuman.description')}
        icon={<AudioWaveform className="h-5 w-5" />}
        testId="settings-card-digital-human"
      >
        <SettingRow
          label={t('settings.digitalHuman.motionLibrary')}
          description={t('settings.digitalHuman.motionLibraryDescription')}
        >
          <Button
            data-testid="settings-open-motion-library"
            onClick={() => navigate('/motion-library')}
            icon={<ChevronRight className="h-4 w-4" />}
          >
            {t('settings.digitalHuman.openMotionLibrary')}
          </Button>
        </SettingRow>
      </SettingsCard>
    </div>
  );
}

function SettingsSidebar({
  activeSection,
  onSelect,
}: {
  activeSection: SettingsSection;
  onSelect: (section: SettingsSection) => void;
}) {
  const { t } = useTranslation();
  return (
    <aside className="w-[240px] flex-shrink-0">
      <nav className="flex flex-col gap-1">
        {SECTIONS.map((section) => {
          const Icon = section.icon;
          const isActive = activeSection === section.id;
          return (
            <button
              key={section.id}
              // ⚠️ **状态可判** ⇒ ⇒ 侧栏按钮也要语言无关的锚点
              // ⇒ ⇒ （文案随语言走 ⇒ ⇒ 用文案定位会脆）
              data-testid={`settings-section-${section.id}`}
              onClick={() => onSelect(section.id)}
              className={cn(
                'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-foreground/10 text-foreground'
                  : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground'
              )}
            >
              <Icon size={18} />
              <span className="flex-1 text-left">{t(section.labelKey)}</span>
              {isActive && <ChevronRight size={14} />}
            </button>
          );
        })}
      </nav>
    </aside>
  );
}

function SectionCard({
  title, icon, count, isOpen, onToggle, action, children,
}: {
  title: string;
  icon: React.ReactNode;
  count: number;
  isOpen: boolean;
  onToggle: () => void;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  // ⚠️ **可折叠的分组也用共享皮** —— 它原来**自带一套**（`rounded-lg border…`
  //   ＋ `text-base` 的标题）⇒ 与设置页其余卡**不是同一张皮**。
  //   折叠态不画 body；头栏那条分隔线收掉，改由 body 的 `border-t` 画
  //   （与原来「折叠时没有分隔线」一致）。
  return (
    <SettingsCard
      title={
        <button
          onClick={onToggle}
          aria-expanded={isOpen}
          className="flex w-full items-center gap-3 text-left"
        >
          {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
          {icon}
          {/* ⚠️ 原来这里是 `<h2>` —— 但 `<h2>` 不能嵌在 `<button>` 里（内容模型只收
              phrasing content）⇒ 用 role/aria-level 保住「这是二级标题」的语义。 */}
          <span role="heading" aria-level={2}>{title}</span>
          <Badge variant="default">{count}</Badge>
        </button>
      }
      badge={action}
      headerClassName="border-b-0"
      bodyClassName="border-t border-border"
    >
      {isOpen ? children : null}
    </SettingsCard>
  );
}


// ─── Service & Agents Section ──────────────────────────────────────────────────

function ServiceAndAgentsSection() {
  const { t } = useTranslation();
  const {
    agents, addAgent, removeAgent, updateAgent,
  } = useAgentStore();
  const encephalonStatus = useEncephalonStore((s) => s.status);
  const encephalonLobes = useEncephalonStore((s) => s.lobes);
  const refreshStatus = useEncephalonStore((s) => s.refreshStatus);
  const refreshLobes = useEncephalonStore((s) => s.refreshLobes);
  const supervisor = useEncephalonStore((s) => s.supervisor);

  const isRunning = encephalonStatus === 'running';

  const [expanded, setExpanded] = useState<Record<AgentSection, boolean>>({
    internal: true,
    custom: true,
    wasm: true,
    external: true,
  });
  const [showCreatePrompt, setShowCreatePrompt] = useState(false);
  const [scannedAgents, setScannedAgents] = useState<ScanResult['detected']>([]);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [installedWasm, setInstalledWasm] = useState<InstalledWasmList | null>(null);
  const [loadingWasm, setLoadingWasm] = useState(false);
  const [wasmError, setWasmError] = useState<string | null>(null);
  const [uninstallingWasm, setUninstallingWasm] = useState<string | null>(null);
  const [providers, setProviders] = useState<ModelProvider[]>([]);
  // ⚠️ **「读不到」不是「没有」** ⇒ ⇒ 供应商列表读失败时**不许**把它
  // ⇒ ⇒ 显示成空 ⇒ ⇒（以前 `catch { setProviders([]) }` ⇒ ⇒ 界面说
  // ⇒ ⇒ 「一个供应商都没有」⇒ ⇒ 用户于是去**重复配置已经配好的东西**
  // ⇒ ⇒ 而真正的原因（门关着 / 大脑没起）**一个字都没人告诉他**）。
  const [providersState, setProvidersState] = useState<ProviderListState>('ready');

  const fetchProviders = useCallback(async () => {
    try {
      const result = await encephalonClient.listProviders();
      setProviders(result);
      setProvidersState('ready');
    } catch {
      setProviders([]);
      setProvidersState('unreadable');
    }
  }, []);

  useEffect(() => {
    void fetchProviders();
  }, [fetchProviders]);

  const refreshEncephalon = useCallback(async () => {
    await refreshStatus();
    await refreshLobes();
  }, [refreshStatus, refreshLobes]);

  useEffect(() => {
    void refreshEncephalon();
    const id = setInterval(refreshEncephalon, 5000);
    return () => clearInterval(id);
  }, [refreshEncephalon]);

  const handleScan = useCallback(async () => {
    setScanning(true);
    setScanError(null);
    try {
      const result = await encephalonClient.scanExternalAgents();
      setScannedAgents(result.detected);
    } catch (e) {
      setScanError(e instanceof Error ? e.message : String(e));
      setScannedAgents([]);
    } finally {
      setScanning(false);
    }
  }, []);

  const handleSyncOne = useCallback(async (providerId: string) => {
    setSyncingId(providerId);
    try {
      await encephalonClient.syncExternalAgent(providerId);
      await refreshEncephalon();
    } catch (e) {
      setScanError(e instanceof Error ? e.message : String(e));
    } finally {
      setSyncingId(null);
    }
  }, [refreshEncephalon]);

  const loadInstalledWasm = useCallback(async () => {
    setLoadingWasm(true);
    setWasmError(null);
    try {
      const result = await encephalonClient.listInstalledWasm();
      setInstalledWasm(result);
    } catch (e) {
      setWasmError(e instanceof Error ? e.message : String(e));
      setInstalledWasm({ count: 0, entries: [] });
    } finally {
      setLoadingWasm(false);
    }
  }, []);

  const handleModelChange = useCallback(async (agentName: string, modelId: string) => {
    try {
      // ⚠️ **下发前归一**（2026-12-20 真机读数驱动）—— agent 的
      // `config.model_id` 是**引擎 id 的第三个来源**（另两处：分档默认的
      // llm 档、路由面的 `lobes/models`）⇒ ⇒ 三处必须**同一把尺**
      // ⇒ ⇒ 只有第一段是引擎段才剥 ⇒ ⇒ 云 id（`mimo-v2.6-flash`）与组织
      // 前缀 id（`Qwen/Qwen3-0.6B`）**一个字都不动**。
      await encephalonClient.updateLobeConfig(agentName, {
        model_id: neuronBareId(modelId),
      });
      await refreshEncephalon();
    } catch (e) {
      console.error('Failed to update model config:', e);
    }
  }, [refreshEncephalon]);

  const [searchInput, setSearchInput] = useState('');
  const [skillInput, setSkillInput] = useState('');
  const [searchResults, setSearchResults] = useState<AgentSearchResponse | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const runAgentSearch = useCallback(async () => {
    const skill = skillInput.trim();
    const q = searchInput.trim();
    if (!skill && !q) {
      setSearchResults(null);
      setSearchError(null);
      return;
    }
    setSearching(true);
    setSearchError(null);
    try {
      const resp = await encephalonClient.searchAgents({ skill, q });
      setSearchResults(resp);
    } catch (e) {
      setSearchError(e instanceof Error ? e.message : String(e));
      setSearchResults(null);
    } finally {
      setSearching(false);
    }
  }, [searchInput, skillInput]);

  const handleUninstallWasm = useCallback(async (name: string, version: string) => {
    const key = `${name}@${version}`;
    setUninstallingWasm(key);
    try {
      await encephalonClient.deleteWasm(name, version);
      await Promise.all([loadInstalledWasm(), refreshEncephalon()]);
    } catch (e) {
      setWasmError(e instanceof Error ? e.message : String(e));
    } finally {
      setUninstallingWasm(null);
    }
  }, [loadInstalledWasm, refreshEncephalon]);

  useEffect(() => {
    if (isRunning) {
      void loadInstalledWasm();
    }
  }, [isRunning, loadInstalledWasm]);

  const internalLobes = useMemo(() => encephalonLobes.filter((l) => l.kind === 'native' || l.kind === 'wasm'), [encephalonLobes]);
  const externalLobes = useMemo(() => encephalonLobes.filter((l) => l.kind === 'external'), [encephalonLobes]);
  const [mcpBindingsByAgent, setMcpBindingsByAgent] = useState<Record<string, McpAgentBinding[]>>({});
  const [mcpBindError, setMcpBindError] = useState<string | null>(null);
  const [bindModalAgent, setBindModalAgent] = useState<string | null>(null);
  const [availableMcpServers, setAvailableMcpServers] = useState<McpServerRecord[]>([]);
  const [bindSubmitting, setBindSubmitting] = useState(false);

  const loadMcpBindings = useCallback(async () => {
    if (!isRunning) {
      setMcpBindingsByAgent({});
      return;
    }
    const allAgents = [...internalLobes, ...externalLobes];
    const entries = await Promise.all(
      allAgents.map(async (a) => {
        try {
          const resp = await encephalonClient.listMcpServersForAgent(a.name);
          return [a.name, resp.bindings] as const;
        } catch {
          return [a.name, []] as const;
        }
      })
    );
    setMcpBindingsByAgent(Object.fromEntries(entries));
  }, [isRunning, internalLobes, externalLobes]);

  useEffect(() => {
    void loadMcpBindings();
  }, [loadMcpBindings]);

  const handleUnbindMcp = useCallback(
    async (agentName: string, serverId: string) => {
      try {
        await encephalonClient.unbindMcpServerFromAgent(agentName, serverId);
      } catch (e) {
        setMcpBindError(e instanceof Error ? e.message : String(e));
      } finally {
        await loadMcpBindings();
      }
    },
    [loadMcpBindings]
  );

  const openBindModal = useCallback(
    async (agentName: string) => {
      setBindModalAgent(agentName);
      setMcpBindError(null);
      try {
        const list = await encephalonClient.listMcpServers();
        const bound = (mcpBindingsByAgent[agentName] ?? []).map((b) => b.server_id);
        setAvailableMcpServers(
          list.servers.filter((s) => s.state === 'running' && !bound.includes(s.id))
        );
      } catch (e) {
        setMcpBindError(e instanceof Error ? e.message : String(e));
        setAvailableMcpServers([]);
      }
    },
    [mcpBindingsByAgent]
  );

  const submitBind = useCallback(
    async (serverId: string) => {
      if (!bindModalAgent) return;
      setBindSubmitting(true);
      setMcpBindError(null);
      try {
        await encephalonClient.bindMcpServerToAgent(bindModalAgent, serverId);
        await loadMcpBindings();
        setBindModalAgent(null);
      } catch (e) {
        setMcpBindError(e instanceof Error ? e.message : String(e));
      } finally {
        setBindSubmitting(false);
      }
    },
    [bindModalAgent, loadMcpBindings]
  );

  const toggle = (k: AgentSection) => setExpanded((prev) => ({ ...prev, [k]: !prev[k] }));

  return (
    <div className="flex flex-col gap-6">
      {/* ✅ **唤醒词那一格加回来了**（2026-12-20）—— 按当年注释里写下的恢复路径走：
          这一格 ＋ wakeWordDetector.ts ＋ 两段词表 ⇒ ⇒ 今天**三样都换了实现**：
          · **词表** → `shadow.wake.v1`（一个名字 ＋ 若干别名；与会议那条线共用同一个名字）；
          · **采集** → **原生**（WASAPI；浏览器 `getUserMedia` 那一路在打包桌面端里恒被拒）；
          · **判定** → **本地离线**（sherpa-onnx 进程内，不上云、不上传持续录音）。
          ⚠️ **这一格没有「开关」** —— 「数字形象存在 ⇒ 始终开启」；要停就收形象。 */}
      <WakeWordCard />

      {/* 「切到远端大脑」的开关（零信任客户端模式，重启后生效） */}
      <ZitiClientCard />

      {/* 局域网大脑共享（第 0 刀地基）：默认关；白名单三维（设备 × 网段 × SSID） */}
      <LanSharedCard />

      {/* v2.9 — 后台常驻：开机自启开关（托盘常驻是既有行为，这里补齐自启） */}
      <BackgroundRunCard />

      {/* 大脑 supervisor（崩溃自动重启） */}
      <SettingsCard
        icon={<Shield size={16} />}
        title={t('services.supervisor')}
        badge={
          <>
            <Badge variant={supervisor.enabled ? 'success' : 'secondary'} size="sm">
              {supervisor.enabled ? t('services.supervisorEnabled') : t('services.supervisorDisabled')}
            </Badge>
            {supervisor.restartCount > 0 && (
              <Badge variant="warning" size="sm">
                {t('services.restartCount', {
                  count: supervisor.restartCount,
                  plural: supervisor.restartCount === 1 ? '' : 's',
                })}
              </Badge>
            )}
          </>
        }
        description={t('services.supervisorHelp')}
      />

      {/* Agent Search */}
      <SettingsCard icon={<Search size={16} />} title={t('agents.searchTitle')}>
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex-1 min-w-[160px]">
            <label className="mb-1 block text-xs text-muted-foreground">{t('agents.searchQueryLabel')}</label>
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void runAgentSearch();
              }}
              placeholder={t('agents.searchQueryPlaceholder')}
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
            />
          </div>
          <div className="w-44">
            <label className="mb-1 block text-xs text-muted-foreground">{t('agents.searchSkillLabel')}</label>
            <input
              type="text"
              value={skillInput}
              onChange={(e) => setSkillInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void runAgentSearch();
              }}
              placeholder={t('agents.searchSkillPlaceholder')}
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
            />
          </div>
          <Button variant="primary" onClick={runAgentSearch} loading={searching} disabled={!isRunning}>
            {t('agents.search')}
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              setSearchInput('');
              setSkillInput('');
              setSearchResults(null);
              setSearchError(null);
            }}
          >
            {t('common.cancel')}
          </Button>
        </div>
        {searchError && (
          <div className="mt-3 flex items-start gap-2 rounded-md border border-red-500/30 bg-red-500/10 p-2 text-sm text-red-500">
            <AlertCircle size={14} />
            <span>{searchError}</span>
          </div>
        )}
        {searchResults && (
          <div className="mt-3">
            <p className="mb-2 text-xs text-muted-foreground">
              {t('agents.searchResultsCount', { count: searchResults.count })}
            </p>
            {searchResults.agents.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('agents.searchResultsEmpty')}</p>
            ) : (
              <div className="space-y-2">
                {searchResults.agents.map((a) => (
                  <div key={a.name} className="flex flex-col gap-2 rounded-md border border-border bg-muted/30 p-3">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-medium">{a.name}</span>
                      <Badge variant="outline" size="sm">{a.kind}</Badge>
                      <Badge variant="default" size="sm">{t('settings.versionBadge', { version: a.version })}</Badge>
                      {!a.enabled && <Badge variant="warning" size="sm">{t('agents.disabled')}</Badge>}
                    </div>
                    {a.description && (
                      <p className="text-xs text-muted-foreground line-clamp-2">{a.description}</p>
                    )}
                    {a.skills.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {a.skills.map((s) => (
                          <Badge key={s} variant="outline" size="sm">{s}</Badge>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </SettingsCard>

      {/* Internal Agents */}
      <SectionCard
        title={t('agents.internalAgents')}
        icon={<Brain size={16} />}
        count={internalLobes.length}
        isOpen={expanded.internal}
        onToggle={() => toggle('internal')}
      >
        {isRunning ? (
          internalLobes.length === 0 ? (
            <EmptyState icon={<Brain size={48} />} title={t('agents.noInternal')} size="sm" />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {internalLobes.map((l) => (
                <InternalAgentCard
                  key={l.name}
                  lobe={l}
                  mcpBindings={mcpBindingsByAgent[l.name]}
                  onUnbindMcp={(sid) => handleUnbindMcp(l.name, sid)}
                  onOpenMcpBind={openBindModal}
                  onModelChange={handleModelChange}
                  providers={providers}
                  providersUnreadable={providersState === 'unreadable'}
                />
              ))}
            </div>
          )
        ) : (
          <EmptyState icon={<Server size={48} />} title={t('agents.startEncephalonHint')} size="sm" />
        )}
      </SectionCard>

      {/* Custom Agents */}
      <SectionCard
        title={t('agents.customAgents')}
        icon={<Wand2 size={16} />}
        count={agents.length}
        isOpen={expanded.custom}
        onToggle={() => toggle('custom')}
        action={
          <Button variant="primary" size="sm" icon={<Plus size={16} />} onClick={() => setShowCreatePrompt(true)}>
            {t('agents.newCustomAgent')}
          </Button>
        }
      >
        {agents.length === 0 ? (
          <EmptyState
            icon={<Wand2 size={48} />}
            title={t('agents.noCustomAgents')}
            description={t('agents.noCustomAgentsDesc')}
            action={{ label: t('agents.newCustomAgent'), onClick: () => setShowCreatePrompt(true) }}
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {agents.map((a) => (
              <CustomAgentCard
                key={a.id}
                agent={a}
                onDelete={() => removeAgent(a.id)}
                onToggleStatus={() => updateAgent(a.id, { status: a.status === 'online' ? 'offline' : 'online' })}
              />
            ))}
          </div>
        )}
      </SectionCard>

      {/* WASM Agents */}
      <SectionCard
        title={t('agents.wasmAgents')}
        icon={<Boxes size={16} />}
        count={installedWasm?.count ?? 0}
        isOpen={expanded.wasm}
        onToggle={() => toggle('wasm')}
        action={
          <Button
            variant="ghost"
            size="sm"
            icon={<RefreshCw size={14} />}
            loading={loadingWasm}
            onClick={loadInstalledWasm}
            disabled={!isRunning}
          >
            {t('agents.refresh')}
          </Button>
        }
      >
        {!isRunning ? (
          <EmptyState icon={<Server size={48} />} title={t('agents.startEncephalonHint')} size="sm" />
        ) : wasmError ? (
          <div className="flex items-start gap-2 rounded-md border border-red-500/30 bg-red-500/10 p-2 text-sm text-red-500">
            <AlertCircle size={14} />
            <span>{wasmError}</span>
          </div>
        ) : installedWasm && installedWasm.entries.length === 0 ? (
          <EmptyState
            icon={<Boxes size={48} />}
            title={t('agents.noInstalledWasm')}
            description={t('agents.noInstalledWasmDesc')}
          />
        ) : (
          <div className="space-y-2">
            {installedWasm?.entries.map((entry) => {
              const key = `${entry.name}@${entry.version}`;
              return (
                <div key={key} className="flex items-center justify-between rounded-md border border-border bg-muted/30 p-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-medium">{entry.name}</span>
                      <Badge variant="outline" size="sm">{t('settings.versionBadge', { version: entry.version })}</Badge>
                      <Badge variant="default" size="sm">{entry.source}</Badge>
                    </div>
                    <div className="font-mono text-xs text-muted-foreground">
                      {t('settings.skillMeta', {
                        size: (entry.size_bytes / 1024).toFixed(1),
                        digest: entry.sha256.slice(0, 12),
                      })}
                    </div>
                    {entry.source_url && (
                      <div className="font-mono text-xs text-muted-foreground">{entry.source_url}</div>
                    )}
                  </div>
                  <Button
                    size="sm"
                    variant="danger"
                    icon={<Trash2 size={14} />}
                    loading={uninstallingWasm === key}
                    onClick={() => handleUninstallWasm(entry.name, entry.version)}
                  >
                    {t('agents.uninstall')}
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </SectionCard>

      {/* External Agents */}
      <SectionCard
        title={t('agents.externalAgents')}
        icon={<Boxes size={16} />}
        count={externalLobes.length}
        isOpen={expanded.external}
        onToggle={() => toggle('external')}
        action={
          <Button
            variant="secondary"
            size="sm"
            icon={<ScanLine size={16} className={cn(scanning && 'animate-spin')} />}
            loading={scanning}
            onClick={handleScan}
          >
            {t('agents.scanExternal')}
          </Button>
        }
      >
        {scanError && (
          <div className="mb-4 flex items-start gap-2 rounded-md border border-red-500/30 bg-red-500/10 p-2 text-sm text-red-500">
            <AlertCircle size={14} />
            <span>{scanError}</span>
          </div>
        )}

        {scannedAgents.length > 0 && (
          <div className="mb-4 rounded-md border border-border bg-muted/30 p-4">
            <p className="mb-3 text-sm font-medium text-foreground">{t('agents.scannedAgents')}</p>
            <div className="space-y-2">
              {scannedAgents.map((p) => {
                const already = externalLobes.some((l) => l.name === p.provider_id);
                return (
                  <div key={p.provider_id} className="flex items-center justify-between rounded-md border border-border bg-background p-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium">{p.provider_label}</span>
                        {already && <Badge variant="success" size="sm">{t('agents.synced')}</Badge>}
                        {!p.reachable && p.endpoint && <Badge variant="warning" size="sm">{t('agents.unreachable')}</Badge>}
                      </div>
                      <div className="font-mono text-xs text-muted-foreground">
                        {p.detected_path}
                        {p.version ? ` · ${p.version}` : ''}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant={already ? 'outline' : 'primary'}
                      icon={<Link2 size={14} />}
                      loading={syncingId === p.provider_id}
                      disabled={already}
                      onClick={() => handleSyncOne(p.provider_id)}
                    >
                      {already ? t('agents.synced') : t('agents.sync')}
                    </Button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {externalLobes.length === 0 ? (
          <EmptyState
            icon={<Boxes size={48} />}
            title={t('agents.noExternalAgents')}
            description={t('agents.noExternalAgentsDesc')}
            action={{ label: t('agents.scanExternal'), onClick: handleScan }}
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {externalLobes.map((lobe) => (
              <InternalAgentCard
                key={lobe.name}
                lobe={lobe}
                showUnlink
                mcpBindings={mcpBindingsByAgent[lobe.name]}
                onUnbindMcp={(sid) => handleUnbindMcp(lobe.name, sid)}
                onOpenMcpBind={openBindModal}
                onModelChange={handleModelChange}
                providers={providers}
                providersUnreadable={providersState === 'unreadable'}
              />
            ))}
          </div>
        )}
      </SectionCard>

      {/* Modals */}
      {showCreatePrompt && (
        <CreateCustomAgentModal
          onClose={() => setShowCreatePrompt(false)}
          onCreated={(created) => {
            setShowCreatePrompt(false);
            addAgent({
              id: crypto.randomUUID(),
              name: created.name,
              category: 'built-in',
              role: 'executor',
              status: 'online',
              capabilities: created.skills,
              description: created.description ?? '',
              createdAt: new Date(),
              updatedAt: new Date(),
            });
          }}
        />
      )}
      {bindModalAgent && (
        <McpBindModal
          agentName={bindModalAgent}
          servers={availableMcpServers}
          onClose={() => setBindModalAgent(null)}
          onBind={submitBind}
          submitting={bindSubmitting}
          error={mcpBindError}
        />
      )}
    </div>
  );
}

// ─── Agent Sub-components ─────────────────────────────────────────────────────

function McpBindingsPanel({
  bindings,
  onUnbind,
}: {
  bindings: McpAgentBinding[];
  onUnbind: (serverId: string) => void;
}) {
  const { t } = useTranslation();
  if (bindings.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">
        {t('settings.mcpAgentBindingsEmpty')}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs font-medium text-muted-foreground">
        {t('mcpAgentBindings')} ({bindings.length})
      </p>
      <div className="flex flex-wrap gap-1">
        {bindings.map((b) => (
          <Badge
            key={b.server_id}
            variant="outline"
            size="sm"
            className="cursor-pointer"
            onClick={() => onUnbind(b.server_id)}
            title={`server: ${b.server_id.slice(0, 8)}…`}
          >
            <span className="font-mono text-xs">{b.server_id.slice(0, 8)}…</span>
          </Badge>
        ))}
      </div>
    </div>
  );
}

function McpBindModal({
  agentName,
  servers,
  onClose,
  onBind,
  submitting,
  error,
}: {
  agentName: string;
  servers: McpServerRecord[];
  onClose: () => void;
  onBind: (serverId: string) => void;
  submitting: boolean;
  error: string | null;
}) {
  const { t } = useTranslation();
  return (
    <Modal
      isOpen
      onClose={onClose}
      title={t('mcpBindTitle', { agent: agentName })}
      size="md"
    >
      {servers.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('mcpBindNoEligible')}</p>
      ) : (
        <div className="flex flex-col gap-2">
          {servers.map((s) => (
            <div
              key={s.id}
              className="flex items-center justify-between rounded-md border border-border bg-muted/30 p-3"
            >
              <div>
                <span className="text-sm font-medium">{s.name}</span>
                <span className="ml-2 font-mono text-xs text-muted-foreground">
                  {s.wasm.name}@{s.wasm.version}
                </span>
              </div>
              <Button
                size="sm"
                variant="primary"
                loading={submitting}
                onClick={() => onBind(s.id)}
              >
                {t('mcpBind')}
              </Button>
            </div>
          ))}
        </div>
      )}
      {error && (
        <div className="mt-3 flex items-start gap-2 rounded-md border border-red-500/30 bg-red-500/10 p-2 text-sm text-red-500">
          <AlertCircle size={14} />
          <span>{error}</span>
        </div>
      )}
    </Modal>
  );
}

function InternalAgentCard({
  lobe, showUnlink, mcpBindings, onUnbindMcp, onOpenMcpBind, onModelChange, providers,
  providersUnreadable,
}: {
  lobe: import('../lib/encephalonClient').LobeInfo;
  showUnlink?: boolean;
  mcpBindings?: McpAgentBinding[];
  onUnbindMcp?: (serverId: string) => void;
  onOpenMcpBind?: (agentName: string) => void;
  onModelChange?: (agentName: string, modelId: string) => void;
  providers?: import('../lib/encephalonClient').ModelProvider[];
  // ⚠️ **「读不到」不是「没有」** ⇒ ⇒ 供应商列表读失败时 ⇒ ⇒ 这个下拉
  // ⇒ ⇒ 不许只剩下「不设默认模型」一个选项（那等于在告诉用户「你没模型」）
  // ⇒ ⇒ 而真正的原因（门关着 / 大脑没起）一个字都没人告诉他。
  providersUnreadable?: boolean;
}) {
  const { t } = useTranslation();
  const healthy = lobe.health_status === 'healthy';
  const config = lobe.config as Record<string, unknown> | undefined;
  const requiredCaps = (config?.required_capabilities as string[]) || [];
  const matchedModels = (config?.matched_models as Record<string, { model_id: string }>) || {};

  return (
    <SettingsCard
      headerClassName="items-start"
      bodyClassName="flex flex-col gap-3"
      icon={
        <span className="flex h-12 w-12 items-center justify-center rounded-md bg-primary text-primary-foreground">
          <Brain size={24} />
        </span>
      }
      title={
        <>
          {/* ⚠️ **显示名走 i18n**（2026-11-22）—— 大脑给的是英文原名 ⇒ ⇒
              界面顶着英文名 ⇒ ⇒ 「各个agent都是英语名称」。认不出的名字
              **原样显示**（那是它自己的名字，不许吞）。 */}
          <span className="block">{lobeDisplayName(t, lobe.agent_card.name)}</span>
          {/* ⚠️ **机器原名也留着**（2026-11-22）—— 译名做标题、大脑登记表的
              真名做副行 ⇒ ⇒ 用户能抄那个键进 API ⇒ ⇒ 排查时对得上机器。
              显示名 ＝ 原名时（认不出的名字）**不重复**摆。 */}
          {lobeRawName(t, lobe.agent_card.name) && (
            <span className="block font-mono text-xs font-normal text-muted-foreground">
              {lobeRawName(t, lobe.agent_card.name)}
            </span>
          )}
          <span className="block text-xs font-normal text-muted-foreground">
            {lobe.kind} · {lobe.agent_card.metadata.input_modalities.join(', ') || 'text'}
          </span>
        </>
      }
      badge={<Badge variant={healthy ? 'success' : 'outline'}>{lobe.health_status}</Badge>}
      footer={
        <div className="flex items-center justify-between">
          {onOpenMcpBind ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onOpenMcpBind(lobe.name)}
              icon={<Link2 size={12} />}
            >
              {t('mcp.bind')}
            </Button>
          ) : <span />}
          {showUnlink ? (
            <Button size="sm" variant="ghost" icon={<Unlink size={14} />}>
              {t('agents.unlink')}
            </Button>
          ) : null}
        </div>
      }
    >
      {lobe.agent_card.description && (
        <p className="text-xs text-muted-foreground line-clamp-3">{lobe.agent_card.description}</p>
      )}
      <div className="flex flex-wrap gap-1">
        {lobe.skills.slice(0, 5).map((s) => (
          <Badge key={s} variant="outline" size="sm">{s}</Badge>
        ))}
      </div>
      {requiredCaps.length > 0 && (
        <div className="space-y-1">
          <span className="text-xs font-medium text-muted-foreground">{t('agents.requiredCapabilities')}:</span>
          <div className="flex flex-wrap gap-1">
            {requiredCaps.map((cap) => (
              <Badge key={cap} variant="secondary" size="sm">{cap}</Badge>
            ))}
          </div>
        </div>
      )}
      {Object.keys(matchedModels).length > 0 && (
        <div className="space-y-1">
          <span className="text-xs font-medium text-muted-foreground">{t('agents.matchedModels')}:</span>
          <div className="space-y-1">
            {Object.entries(matchedModels).map(([cap, model]) => (
              <div key={cap} className="flex items-center gap-2 text-xs">
                <Badge variant="outline" size="sm">{cap}</Badge>
                <span className="text-muted-foreground">→</span>
                <span className="font-mono">{model.model_id}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {onModelChange && providers && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">{t('agents.defaultModel')}:</span>
          <NativeSelect
            className="flex-1 rounded-md border border-border bg-popover px-2 py-1 text-xs text-popover-foreground"
            value={config?.model_id as string || ''}
            onChange={(e) => onModelChange(lobe.name, e.target.value)}
            disabled={providersUnreadable}
          >
            {providersUnreadable ? (
              <option value="">{t('agents.providersUnreadable')}</option>
            ) : (
              <>
                <option value="">{t('agents.noDefaultModel')}</option>
                {providers.map((p) => (
                  <optgroup key={p.id} label={p.name}>
                    {p.models.map((m) => (
                      // ⚠️ **候选同走归一**（2026-12-20）—— 下发链用的是那份
                      // 归一 ⇒ ⇒ 这里给的候选必须是**同一个形状**
                      // ⇒ ⇒ 否则界面上选的那枚与真正下发的那枚不是同一枚
                      // ⇒ ⇒ 失败长得像成功。
                      <option key={m.id} value={neuronBareId(m.id)}>{m.name}</option>
                    ))}
                  </optgroup>
                ))}
              </>
            )}
          </NativeSelect>
          {providersUnreadable && (
            <span className="text-xs text-muted-foreground">{t('agents.providersUnreadableHint')}</span>
          )}
        </div>
      )}
      {mcpBindings && onUnbindMcp && onOpenMcpBind ? (
        <McpBindingsPanel
          bindings={mcpBindings}
          onUnbind={onUnbindMcp}
        />
      ) : null}
    </SettingsCard>
  );
}

function CustomAgentCard({
  agent, onDelete, onToggleStatus,
}: {
  agent: import('../types').Agent;
  onDelete: () => void;
  onToggleStatus: () => void;
}) {
  const { t } = useTranslation();
  return (
    <SettingsCard
      headerClassName="items-start"
      bodyClassName="flex flex-col gap-3"
      icon={
        <span className="flex h-12 w-12 items-center justify-center rounded-md bg-violet-500 text-white">
          <Wand2 size={24} />
        </span>
      }
      title={
        <>
          <span className="block">{agent.name}</span>
          <span className="block text-xs font-normal text-muted-foreground">
            {t('agents.customAgentKind')}
          </span>
        </>
      }
      badge={<Badge variant={agent.status === 'online' ? 'success' : 'outline'}>{agent.status}</Badge>}
      footer={
        <div className="flex gap-2">
          <Button size="sm" variant="outline" icon={<Play size={12} />} onClick={onToggleStatus}>
            {t('agents.start')}
          </Button>
          <Button size="sm" variant="ghost" icon={<Settings size={12} />} />
          <Button size="sm" variant="ghost" icon={<Trash2 size={12} />} onClick={onDelete} />
        </div>
      }
    >
      {agent.description && <p className="text-xs text-muted-foreground line-clamp-3">{agent.description}</p>}
      {agent.capabilities.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {agent.capabilities.slice(0, 5).map((c) => (
            <Badge key={c} variant="outline" size="sm">{c}</Badge>
          ))}
        </div>
      )}
    </SettingsCard>
  );
}

function CreateCustomAgentModal({
  onClose, onCreated,
}: {
  onClose: () => void;
  onCreated: (created: { name: string; description: string | null; skills: string[] }) => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [systemPrompt, setSystemPrompt] = useState('');
  const [skills, setSkills] = useState('');
  // ⚠️ **agent 注册时要声明「需要哪些模型能力」** —— 不声明 ⇒ ⇒ 大脑只能
  // 「有什么给什么」⇒ ⇒ 一个只要语音识别的 agent 也可能被塞一个对话模型
  // ⇒ ⇒ **配了但没人用**。
  const [requiredCapabilities, setRequiredCapabilities] = useState<string[]>([]);
  const [description, setDescription] = useState('');
  const [generatingDesc, setGeneratingDesc] = useState(false);
  const [generateDescError, setGenerateDescError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // ⚠️ **创建失败要让人看见**（2026-11-09 真 CI 实测修的）：原先这里是**空 catch**
  //   ⇒ ⇒ 创建失败被**吞掉**⇒ ⇒ 弹窗既不报错也不提示 ⇒ ⇒ 界面看起来像
  //   「没反应」⇒ ⇒ 那正是「失败被伪装成成功」⇒ ⇒ 现在把错误**显出来**
  //   （沿用本组件已有的 `generateDescError` 那套红条范式，不需要新的 i18n 键）。
  const [submitError, setSubmitError] = useState<string | null>(null);

  const handleGenerateDescription = useCallback(async () => {
    if (!systemPrompt.trim()) return;
    setGeneratingDesc(true);
    try {
      const result = await encephalonClient.generateAgentDescription(systemPrompt);
      setDescription(result.description.trim());
    } catch (e) {
      setGenerateDescError(e instanceof Error ? e.message : String(e));
    } finally {
      setGeneratingDesc(false);
    }
  }, [systemPrompt]);

  const handleSubmit = useCallback(async () => {
    if (!name.trim() || !systemPrompt.trim()) return;
    setIsSubmitting(true);
    try {
      const skillList = skills.split(',').map((s) => s.trim()).filter(Boolean);
      const result = await encephalonClient.createPromptAgent({
        name: name.trim(),
        system_prompt: systemPrompt,
        description: description.trim() || undefined,
        skills: skillList,
        // ⚠️ **空 ⇒ 不声明**（不是空数组）——「没声明」与「声明了零项」在
        // 大脑那边是两件不同的事。
        required_capabilities: serializeRequiredCapabilities(
          requiredCapabilities,
        ),
      });
      onCreated({ name: result.name, description: result.description, skills: result.skills });
      setSubmitError(null);
    } catch (e) {
      // ⚠️ **不许空 catch** —— 创建失败必须**说给人听**（见上面那句注释）。
      setSubmitError(e instanceof Error ? e.message : String(e));
    } finally {
      setIsSubmitting(false);
    }
  }, [name, systemPrompt, description, skills, requiredCapabilities, onCreated]);

  return (
    <Modal isOpen onClose={onClose} title={t('agents.newCustomAgent')} size="lg">
      <div className="flex flex-col gap-4">
        <div>
          <label className="mb-1 block text-sm font-medium">{t('agents.fieldName')}</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
            placeholder="my-coding-assistant"
          />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">{t('agents.fieldSystemPrompt')}</label>
          <textarea
            value={systemPrompt}
            onChange={(e) => setSystemPrompt(e.target.value)}
            rows={8}
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm font-mono"
            placeholder={t('agents.fieldSystemPromptPlaceholder')}
          />
        </div>
        <div className="flex items-end gap-2">
          <button
            type="button"
            disabled={!systemPrompt.trim() || generatingDesc}
            onClick={handleGenerateDescription}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-muted px-3 py-1.5 text-xs hover:bg-muted/70 disabled:opacity-50"
          >
            <Sparkles size={12} className={cn(generatingDesc && 'animate-spin')} />
            {generatingDesc ? t('agents.generating') : t('agents.generateDescription')}
          </button>
        </div>
        {generateDescError && (
          <div className="flex items-start gap-2 rounded-md border border-red-500/30 bg-red-500/10 p-2 text-xs text-red-500">
            <AlertCircle size={12} />
            <span>{generateDescError}</span>
          </div>
        )}
        <div>
          <label className="mb-1 block text-sm font-medium">{t('agents.fieldDescription')}</label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
            placeholder={t('agents.fieldDescriptionPlaceholder')}
          />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">{t('agents.fieldSkills')}</label>
          <input
            value={skills}
            onChange={(e) => setSkills(e.target.value)}
            placeholder={t('agents.fieldSkillsPlaceholder')}
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
          />
        </div>
        {/* ⚠️ **「需要哪些模型能力」** —— 注册时声明，大脑按严格词表校验。 */}
        <AgentCapabilityPicker
          value={requiredCapabilities}
          onChange={setRequiredCapabilities}
        />
        {submitError && (
          <div className="flex items-start gap-2 rounded-md border border-red-500/30 bg-red-500/10 p-2 text-xs text-red-500">
            <AlertCircle size={12} />
            <span>{submitError}</span>
          </div>
        )}
        <div className="flex justify-end gap-2 border-t border-border pt-3">
          <Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" onClick={handleSubmit} loading={isSubmitting} disabled={!name.trim() || !systemPrompt.trim()}>
            {t('agents.create')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

// ─── Integrations Section ────────────────────────────────────────────────────

function IntegrationsSection() {
  const { t } = useTranslation();
  const [feishuEnabled, setFeishuEnabled] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void safeInvoke<boolean>('document_feishu_enabled')
      .then((v) => { if (!cancelled) setFeishuEnabled(v); })
      .catch((e: unknown) => {
        if (!cancelled) {
          setFeishuEnabled(false);
          setError(e instanceof Error ? e.message : String(e));
        }
      });
    return () => { cancelled = true; };
  }, []);

  const toggle = async (next: boolean) => {
    setSaving(true);
    setError(null);
    try {
      await safeInvoke('document_set_feishu_enabled', { on: next });
      setFeishuEnabled(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <SettingsCard
        title={t('conversation.integrations.title')}
        description={t('conversation.integrations.description')}
        icon={<PlugZap size={20} />}
      >
        <div className="flex items-center justify-between gap-4 py-1">
          <div className="flex-1">
            <div className="text-sm font-medium text-foreground">
              {t('conversation.integrations.feishu.title')}
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {t('conversation.integrations.feishu.description')}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground/80">
              {t('conversation.integrations.feishu.runtimeNote')}
            </p>
          </div>
          <Button
            variant={feishuEnabled ? 'secondary' : 'primary'}
            size="sm"
            disabled={saving || feishuEnabled === null}
            onClick={() => { void toggle(!feishuEnabled); }}
          >
            {saving
              ? '…'
              : feishuEnabled
                ? t('conversation.integrations.feishu.disable')
                : t('conversation.integrations.feishu.enable')}
          </Button>
        </div>
        {error && (
          <p className="mt-2 text-xs text-destructive">{error}</p>
        )}
      </SettingsCard>
    </div>
  );
}

// ─── UI Section ───────────────────────────────────────────────────────────────

function UISection() {
  const { t, i18n } = useTranslation();
  const { theme, setTheme, appearance, setAppearance } = useThemeStore();
  const showTokenStats = useChatDisplayStore((s) => s.showTokenStats);
  const setShowTokenStats = useChatDisplayStore((s) => s.setShowTokenStats);
  // ⚠ **「默认渲染档」** —— 设置页这一项（对话内的临时覆盖优先于它）。
  const renderTier = useChatDisplayStore((s) => s.renderTier);
  const setRenderTier = useChatDisplayStore((s) => s.setRenderTier);

  // 任意色号：hex 草稿 + 系统取色器。预设只是快捷方式，不是边界。
  const [hexDraft, setHexDraft] = useState(appearance.accentSeed);
  const [hexInvalid, setHexInvalid] = useState(false);
  const [bgError, setBgError] = useState<string | null>(null);
  const colorInputRef = useRef<HTMLInputElement>(null);
  const bgFileInputRef = useRef<HTMLInputElement>(null);

  // 主题色从别的入口变（预设 / 取色器 / 海马体回灌）时，草稿跟着对齐。
  useEffect(() => {
    setHexDraft(appearance.accentSeed);
  }, [appearance.accentSeed]);

  const commitHexDraft = () => {
    const normalized = normalizeHexColor(hexDraft);
    if (!normalized) {
      setHexInvalid(true);
      return;
    }
    setHexInvalid(false);
    setHexDraft(normalized);
    setAppearance({ accentSeed: normalized });
  };

  const handleBackgroundFile = async (file?: File | null) => {
    if (!file) return;
    setBgError(null);
    try {
      const dataUrl = await fileToBackgroundDataUrl(file);
      setAppearance({ chatBackground: dataUrl });
    } catch (e) {
      // 失败要把真因说出来 —— 不许静默吞掉让用户以为设置成功了。
      setBgError(
        t('settings.chatBackgroundFailed', {
          reason: e instanceof Error ? e.message : String(e),
        }),
      );
    }
  };

  const changeLanguage = (lng: string) => {
    i18n.changeLanguage(lng);
  };

  const accentLabel = (id: string): string => {
    switch (id) {
      case 'slate':
        return t('settings.accentSlate');
      case 'indigo':
        return t('settings.accentIndigo');
      case 'cyan':
        return t('settings.accentCyan');
      case 'emerald':
        return t('settings.accentEmerald');
      case 'amber':
        return t('settings.accentAmber');
      case 'rose':
        return t('settings.accentRose');
      default:
        return t('settings.accentNeutral');
    }
  };

  const surfaceLabel = (hex: string | null): string => {
    if (!hex) return t('settings.followTheme');
    switch (hex.toUpperCase()) {
      case '#0A0A0B':
        return t('settings.surfaceInk');
      case '#18181B':
        return t('settings.surfaceDeep');
      case '#F4F4F5':
        return t('settings.surfaceNeutral');
      default:
        return t('settings.surfaceLight');
    }
  };

  return (
    <div>
      <SettingsCard
        title={t('settings.appearance')}
        description={t('settings.appearanceDesc')}
        icon={<Monitor size={20} />}
      >
        <SettingRow label={t('settings.themeLabel')}>
          <div className="flex gap-2">
            <Button
              variant={theme === 'light' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setTheme('light')}
              icon={<Sun size={14} />}
            >
              {t('settings.light')}
            </Button>
            <Button
              variant={theme === 'dark' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setTheme('dark')}
              icon={<Moon size={14} />}
            >
              {t('settings.dark')}
            </Button>
            {/* 跟随系统 —— 默认档：系统翻面，界面跟着翻（解析在 themeStore）。 */}
            <Button
              variant={theme === 'system' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setTheme('system')}
              icon={<Monitor size={14} />}
            >
              {t('settings.followSystem')}
            </Button>
          </div>
        </SettingRow>

        <SettingRow
          label={t('settings.accentColor')}
          description={t('settings.accentColorDesc')}
        >
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
            {accentPresets.map((preset) => {
              const selected =
                preset.hex.toUpperCase() === appearance.accentSeed.toUpperCase();
              return (
                <button
                  key={preset.id}
                  type="button"
                  title={accentLabel(preset.id)}
                  aria-label={accentLabel(preset.id)}
                  aria-pressed={selected}
                  onClick={() => setAppearance({ accentSeed: preset.hex })}
                  className={cn(
                    'h-7 w-7 rounded-full border-2 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    selected
                      ? 'scale-110 border-foreground'
                      : 'border-transparent hover:scale-105',
                  )}
                  style={{ backgroundColor: preset.hex }}
                />
              );
            })}
            <button
              type="button"
              title={t('settings.accentCustom')}
              aria-label={t('settings.accentCustomPick')}
              data-testid="settings-accent-custom"
              onClick={() => colorInputRef.current?.click()}
              className={cn(
                'flex h-7 w-7 items-center justify-center rounded-full border-2 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                !accentPresets.some(
                  (p) => p.hex.toUpperCase() === appearance.accentSeed.toUpperCase(),
                )
                  ? 'scale-110 border-foreground'
                  : 'border-border hover:scale-105',
              )}
              style={{ backgroundColor: appearance.accentSeed }}
            >
              <Pipette
                size={13}
                style={{ color: bestForeground(appearance.accentSeed) }}
              />
            </button>
            <input
              ref={colorInputRef}
              type="color"
              value={appearance.accentSeed}
              onChange={(e) => {
                setHexInvalid(false);
                setHexDraft(e.target.value.toUpperCase());
                setAppearance({ accentSeed: e.target.value.toUpperCase() });
              }}
              className="sr-only"
              aria-hidden="true"
              tabIndex={-1}
            />
            <input
              type="text"
              value={hexDraft}
              onChange={(e) => {
                setHexDraft(e.target.value);
                setHexInvalid(false);
              }}
              onBlur={commitHexDraft}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitHexDraft();
              }}
              placeholder={t('settings.accentHexPlaceholder')}
              aria-label={t('settings.accentHexLabel')}
              data-testid="settings-accent-hex"
              className={cn(
                'w-24 rounded-md border bg-background px-2 py-1 font-mono text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                hexInvalid ? 'border-destructive' : 'border-border',
              )}
            />
            </div>
            {hexInvalid && (
              <p
                className="text-xs text-destructive"
                data-testid="settings-accent-hex-invalid"
              >
                {t('settings.accentHexInvalid')}
              </p>
            )}
          </div>
        </SettingRow>

        <SettingRow
          label={t('settings.glassIntensity')}
          description={t('settings.glassIntensityDesc')}
        >
          <div className="flex items-center gap-3">
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={appearance.glassIntensity}
              onChange={(e) =>
                setAppearance({ glassIntensity: Number(e.target.value) })
              }
              className="h-1 w-40 cursor-pointer appearance-none rounded-full bg-muted accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label={t('settings.glassIntensity')}
            />
            <span className="w-16 text-right text-xs text-muted-foreground">
              {appearance.glassIntensity <= 0.01
                ? t('settings.glassOff')
                : `${Math.round(appearance.glassIntensity * 100)}%`}
            </span>
          </div>
        </SettingRow>

        <SettingRow
          label={t('settings.background')}
          description={t('settings.backgroundDesc')}
        >
          {/* 聊天背景图与对话框底色合并成一个「背景」设置项：
              图与纯色是两种值类型，分槽存；合的只是入口。 */}
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <p className="text-xs font-medium text-muted-foreground">
                {t('settings.chatBackground')}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {isChatBackgroundDataUrl(appearance.chatBackground) && (
                  <span
                    aria-hidden
                    data-testid="settings-chat-background-thumb"
                    className="h-9 w-14 rounded border border-border bg-cover bg-center"
                    style={{ backgroundImage: `url(${appearance.chatBackground})` }}
                  />
                )}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => bgFileInputRef.current?.click()}
                  data-testid="settings-chat-background-pick"
                >
                  {t('settings.chatBackgroundPick')}
                </Button>
                {appearance.chatBackground && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setBgError(null);
                      setAppearance({ chatBackground: null });
                    }}
                    data-testid="settings-chat-background-clear"
                  >
                    {t('settings.chatBackgroundClear')}
                  </Button>
                )}
              </div>
              {bgError && (
                <p
                  className="text-xs text-destructive"
                  data-testid="settings-chat-background-error"
                >
                  {bgError}
                </p>
              )}
            </div>
            <div className="flex flex-col gap-1">
              <p className="text-xs font-medium text-muted-foreground">
                {t('settings.dialogBackground')}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant={appearance.surfaceOverride ? 'outline' : 'default'}
                  size="sm"
                  onClick={() => setAppearance({ surfaceOverride: null })}
                >
                  {t('settings.followTheme')}
                </Button>
                {surfaceOverrides.map((option) => (
                  <Button
                    key={option.id}
                    variant={
                      appearance.surfaceOverride?.toUpperCase() === option.hex
                        ? 'default'
                        : 'outline'
                    }
                    size="sm"
                    onClick={() => setAppearance({ surfaceOverride: option.hex })}
                  >
                    {surfaceLabel(option.hex)}
                  </Button>
                ))}
              </div>
            </div>
          </div>
        </SettingRow>
        <input
          ref={bgFileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          className="sr-only"
          aria-hidden="true"
          tabIndex={-1}
          onChange={(e) => {
            void handleBackgroundFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </SettingsCard>

      <SettingsCard
        title={t('settings.tokenStats.title')}
        description={t('settings.tokenStats.desc')}
        icon={<Sparkles size={20} />}
      >
        <SettingRow
          label={t('settings.tokenStats.label')}
          description={t('settings.tokenStats.help')}
        >
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              className="h-4 w-4 cursor-pointer rounded border-border bg-background accent-primary"
              onChange={(e) => setShowTokenStats(e.target.checked)}
              checked={showTokenStats}
              data-testid="settings-show-token-stats"
            />
            <span className="text-xs text-muted-foreground">
              {showTokenStats ? t('settings.enabled') : t('settings.disabled')}
            </span>
          </label>
        </SettingRow>
      </SettingsCard>

      {/* ⚠ **「默认渲染档」**（2026-12-23 桌面端那一刀）—— 对话正文按哪一档渲染。
          * ⚠ 三选一：**只加值**（枚举的唯一真相源在 `lib/openui/renderTier`）。
          * ⚠ 对话内那枚芯片的**临时覆盖优先于**这一项。 */}
      <SettingsCard
        title={t('settings.renderTier.title')}
        description={t('settings.renderTier.desc')}
        icon={<Sparkles size={20} />}
      >
        <SettingRow
          label={t('settings.renderTier.label')}
          description={t('settings.renderTier.help')}
        >
          <NativeSelect
            className="w-[180px]"
            value={renderTier}
            onChange={(e) => setRenderTier(normalizeRenderTier(e.target.value))}
            data-testid="settings-render-tier"
            aria-label={t('settings.renderTier.label')}
          >
            <option value="auto">{t('settings.renderTier.auto')}</option>
            <option value="openui">{t('settings.renderTier.openui')}</option>
            <option value="text">{t('settings.renderTier.text')}</option>
          </NativeSelect>
        </SettingRow>
      </SettingsCard>

      <SettingsCard
        title={t('settings.language')}
        description={t('settings.languageDesc')}
        icon={<Globe size={20} />}
      >
        <SettingRow label={t('settings.languageLabel')}>
          <Select value={i18n.language} onValueChange={changeLanguage}>
            {/* ⚠ **combobox 必须有可访问名** —— UI 组里现在有两枚下拉
                （语言 ＋ 默认渲染档）⇒ ⇒ 不给名字的话，读屏用户分不清
                哪一枚是哪一枚 ⇒ ⇒ 判据也只能靠名字认（不许靠位置认）。 */}
            <SelectTrigger className="w-[180px]" aria-label={t('settings.languageLabel')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="zh-CN">{t('settings.zh-CN')}</SelectItem>
              <SelectItem value="en-US">{t('settings.en-US')}</SelectItem>
            </SelectContent>
          </Select>
        </SettingRow>
      </SettingsCard>
    </div>
  );
}

// ─── Shortcuts Section ────────────────────────────────────────────────────────

/**
 * Global shortcut bindings — keyboard chords and Mi Bluetooth remote
 * buttons. Binding capture runs through the Rust low-level keyboard
 * hook (gk_start_capture / gk-capture events), so remote media keys and
 * navigation keys are recorded exactly like ordinary chords, with the
 * app focused or not. Escape always cancels; bare typing keys need an
 * explicit confirm because they are swallowed system-wide once bound.
 */
export function ShortcutsSection() {
  const { t, i18n } = useTranslation();
  const bindings = useShortcutStore((s) => s.bindings);
  const setBinding = useShortcutStore((s) => s.setBinding);
  const clearBinding = useShortcutStore((s) => s.clearBinding);
  const [capturingAction, setCapturingAction] = useState<string | null>(null);
  const [pendingRisky, setPendingRisky] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const unlistenCaptureRef = useRef<(() => void) | null>(null);

  const teardownCapture = useCallback(async () => {
    unlistenCaptureRef.current?.();
    unlistenCaptureRef.current = null;
    await stopGlobalKeyCapture();
  }, []);

  const handleCapturedChord = useCallback(
    async (actionId: string, chord: string) => {
      if (chord === 'Escape') {
        await teardownCapture();
        setCapturingAction(null);
        return;
      }
      const current = useShortcutStore.getState().bindings;
      const holder = Object.entries(current).find(
        ([id, c]) => id !== actionId && c === chord,
      );
      if (isBareTypingChord(chord)) {
        // Disarm capture first: otherwise the hook would swallow the
        // Enter/click that confirms this dialog.
        await teardownCapture();
        setPendingRisky(chord);
        return;
      }
      await teardownCapture();
      setCapturingAction(null);
      setBinding(actionId, chord);
      if (holder) {
        setNotice(
          t('shortcuts.stoleNotice', {
            action: t(`shortcuts.actions.${holder[0]}.label`),
          }),
        );
      }
    },
    [setBinding, t, teardownCapture],
  );

  const beginCapture = useCallback(
    async (actionId: string) => {
      setNotice('');
      setPendingRisky(null);
      setCapturingAction(actionId);
      // Register the capture listener before arming the hook so an
      // immediate keypress cannot fall through the gap.
      unlistenCaptureRef.current?.();
      unlistenCaptureRef.current = await onGlobalKeyCapture((chord) => {
        void handleCapturedChord(actionId, chord);
      });
      await startGlobalKeyCapture();
    },
    [handleCapturedChord],
  );

  const confirmRiskyBinding = useCallback(() => {
    if (!capturingAction || !pendingRisky) return;
    setBinding(capturingAction, pendingRisky);
    setNotice(t('shortcuts.riskyBound'));
    setPendingRisky(null);
    setCapturingAction(null);
  }, [capturingAction, pendingRisky, setBinding, t]);

  const handleClear = useCallback(
    (actionId: string) => {
      clearBinding(actionId);
      setNotice('');
    },
    [clearBinding],
  );

  // Unmount mid-capture (section switch): never leave the global hook
  // swallowing every key.
  useEffect(() => {
    return () => {
      unlistenCaptureRef.current?.();
      void stopGlobalKeyCapture();
    };
  }, []);

  return (
    <div>
      <SettingsCard
        title={t('shortcuts.title')}
        description={t('shortcuts.desc')}
        icon={<Keyboard size={20} />}
      >
        <div className="flex flex-col" data-testid="shortcut-list">
          {SHORTCUT_ACTION_IDS.map((id) => {
            const chord = bindings[id] ?? '';
            const isCapturing = capturingAction === id;
            return (
              <div
                key={id}
                className="flex items-center justify-between gap-3 border-b border-border py-3 last:border-b-0"
                data-testid={`shortcut-row-${id}`}
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">
                    {t(`shortcuts.actions.${id}.label`)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {t(`shortcuts.actions.${id}.desc`)}
                  </p>
                </div>
                <div className="flex flex-shrink-0 items-center gap-2">
                  {chord ? (
                    <span
                      className="rounded-md border border-border bg-muted px-2 py-1 font-mono text-xs text-foreground"
                      data-testid={`shortcut-chord-${id}`}
                    >
                      {formatChord(chord, i18n.language)}
                    </span>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      {t('shortcuts.unbound')}
                    </span>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void beginCapture(id)}
                    disabled={capturingAction !== null && !isCapturing}
                    data-testid={`shortcut-capture-${id}`}
                  >
                    {isCapturing ? t('shortcuts.capturing') : t('shortcuts.capture')}
                  </Button>
                  {chord && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleClear(id)}
                      data-testid={`shortcut-clear-${id}`}
                    >
                      {t('shortcuts.clear')}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        {notice && (
          <p className="mt-3 text-xs text-muted-foreground" data-testid="shortcut-notice">
            {notice}
          </p>
        )}
      </SettingsCard>

      <SettingsCard
        title={t('shortcuts.remoteHelpTitle')}
        description={t('shortcuts.remoteHelp')}
        icon={<Bluetooth size={20} />}
      >
        <p className="text-sm text-muted-foreground">{t('shortcuts.remoteHelpHint')}</p>
      </SettingsCard>

      <Modal
        isOpen={capturingAction !== null}
        onClose={() => {
          void teardownCapture();
          setCapturingAction(null);
        }}
        title={t('shortcuts.captureTitle')}
        size="sm"
      >
        <div className="flex flex-col items-center gap-3 py-6">
          <Keyboard size={32} className="text-muted-foreground" />
          <p className="text-sm text-foreground">{t('shortcuts.capturePrompt')}</p>
          <p className="text-xs text-muted-foreground">{t('shortcuts.captureCancelHint')}</p>
        </div>
      </Modal>

      <Modal
        isOpen={pendingRisky !== null}
        onClose={() => {
          setPendingRisky(null);
          setCapturingAction(null);
        }}
        title={t('shortcuts.riskyTitle')}
        size="sm"
      >
        <p className="text-sm text-foreground">
          {t('shortcuts.riskyDesc', {
            chord: pendingRisky ? formatChord(pendingRisky, i18n.language) : '',
          })}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setPendingRisky(null);
              setCapturingAction(null);
            }}
            data-testid="shortcut-risky-cancel"
          >
            {t('shortcuts.cancel')}
          </Button>
          <Button
            variant="default"
            size="sm"
            onClick={confirmRiskyBinding}
            data-testid="shortcut-risky-confirm"
          >
            {t('shortcuts.confirm')}
          </Button>
        </div>
      </Modal>
    </div>
  );
}

// ─── Data Section ─────────────────────────────────────────────────────────────

function DataSection() {
  return (
    <div>
      {/* ⚠️ **记忆存储的真相源已经搬到大脑配置中心**（2026-11-12）——
          这里渲染的是能配「本地 / S3 / OSS」的新卡片。旧的
          `HippocampusStorageCard`（Tauri 命令 get/set_hippocampus_storage，
          只支持本地目录）**不再渲染**：两个入口各说一套就是两个真相源。
          命令本身保留作底层兼容（`hippocampus_data_dir` 仍是宿主给的那一格）。 */}
      <MemoryStorageCard />

      {/* ⚠️ **「多久遗忘」是另一格，不是存储的附属**（2026-12-02）——
          存储说「落在哪」，保留期说「留多久」；真相源都在大脑配置中心
          （`memory` / `retention_days`），但**两个段**。 */}
      <MemoryRetentionCard />

      {/* ⚠️ **「完全重置所有记忆」是核按钮**（2026-12-03）—— 用户逐字要的
          「打字确认才触发」那一格。⚠️ 它排在保留期之后：一个是「留多久」，
          一个是「全清掉」⇒ ⇒ 两格不许混成一句。 */}
      <MemoryResetCard />

      <IdentityPanel />
    </div>
  );
}

/**
 * Where the hippocampus (long-term memory) keeps its Lance data.
 *
 * ⚠️ The path shown here is the **real** one — the desktop asks the
 * hippocampus itself (the same rule its storage layer uses) instead of
 * printing a placeholder. The old footer said `~/.hippocampus`, a path
 * that does not exist on any machine: the interface claimed a location
 * nothing wrote to.
 */
type HippocampusStorage = {
  /** What the user picked, if anything. */
  configured: string | null;
  /** Where the memory actually is (or will be, after a restart). */
  effective: string;
  /** The platform default the hippocampus itself resolves to. */
  defaultRoot: string;
  /** Whether that directory is on disk right now. */
  exists: boolean;
  /** The environment points at a non-local store. */
  remote: boolean;
  /** The configured root turned out to be unusable at boot. */
  degraded: boolean;
  /** Why it was unusable (technical detail). */
  degradedReason: string | null;
  /** The setting differs from what this launch is using. */
  pendingRestart: boolean;
};

export function HippocampusStorageCard() {
  const { t } = useTranslation();
  const [info, setInfo] = useState<HippocampusStorage | null>(null);
  const [draft, setDraft] = useState('');
  const [unreadable, setUnreadable] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      // ⚠️ `safeInvoke` swallows the error and returns a fallback — that
      // would turn "cannot read it" into "there is nothing there",
      // which is exactly the shape this card is fixing.
      const res = await safeInvokeOrThrow<HippocampusStorage>(
        'get_hippocampus_storage',
      );
      setInfo(res);
      setDraft(res.configured ?? '');
      setUnreadable(false);
      setError('');
    } catch {
      setUnreadable(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async (next: string | null) => {
    setBusy(true);
    try {
      const res = await safeInvokeOrThrow<HippocampusStorage>(
        'set_hippocampus_storage',
        { dir: next },
      );
      setInfo(res);
      setDraft(res.configured ?? '');
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const dirty = info
    ? draft.trim() === ''
      ? info.configured !== null
      : draft.trim() !== info.configured
    : false;

  return (
    <SettingsCard
      title={t('settings.memoryIntegration')}
      description={t('settings.memoryIntegrationDesc')}
      icon={<Database size={20} />}
      footer={
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <HardDrive size={12} />
          {unreadable ? (
            <span>{t('settings.hippocampusStorageUnreadable')}</span>
          ) : info ? (
            <span className="break-all font-mono" title={info.effective}>
              {info.effective}
            </span>
          ) : (
            <span>…</span>
          )}
        </div>
      }
    >
      <SettingRow label={t('settings.statusLabel')}>
        <span className="rounded-full bg-green-500/15 px-3 py-0.5 text-xs font-medium text-green-500">
          {t('settings.connected')}
        </span>
      </SettingRow>

      <SettingRow
        label={t('settings.storagePath')}
        description={t('settings.hippocampusStorageHint')}
      >
        <div className="flex w-full items-center gap-2">
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={info?.defaultRoot ?? ''}
            disabled={unreadable || busy}
            className="font-mono text-xs"
            data-testid="hippocampus-storage-path"
          />
          <Button
            size="sm"
            onClick={() => void save(draft.trim() === '' ? null : draft.trim())}
            disabled={!dirty || busy}
            data-testid="hippocampus-storage-save"
          >
            {t('common.save')}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void save(null)}
            disabled={busy || (info?.configured ?? null) === null}
            data-testid="hippocampus-storage-reset"
          >
            {t('settings.reset')}
          </Button>
        </div>
      </SettingRow>
      {info?.degraded && (
        <p
          className="mt-2 text-sm text-destructive"
          data-testid="hippocampus-storage-degraded"
        >
          {t('settings.hippocampusStorageDegraded')}
          {info.degradedReason ? `: ${info.degradedReason}` : ''}
        </p>
      )}
      {info?.pendingRestart && !info.degraded && (
        <p
          className="mt-2 text-xs text-muted-foreground"
          data-testid="hippocampus-storage-pending"
        >
          {t('settings.hippocampusStoragePending')}
        </p>
      )}
      {error && (
        <p
          className="mt-2 text-sm text-destructive"
          data-testid="hippocampus-storage-error"
        >
          {t('common.error')}: {error}
        </p>
      )}
    </SettingsCard>
  );
}

// ─── System Section ───────────────────────────────────────────────────────────

function SystemSection() {
  const { t } = useTranslation();
  return (
    <div>
      {/* 「应用信息」—— 版本 / 构建时间 / 构建提交 / 平台（2026-12-21）。 */}
      {isTauri() && <AboutCard />}
      {isTauri() && <UpdateChecker />}
      {isTauri() && (
        <SettingsCard
          title={t('settings.systemTray')}
          description={t('settings.systemTrayDesc')}
          icon={<Monitor size={20} />}
        >
          <div className="grid grid-cols-3 gap-2">
            <Button variant="secondary" onClick={() => safeInvoke('show_window')} icon={<Monitor size={16} />}>
              {t('settings.showWindow')}
            </Button>
            <Button variant="secondary" onClick={() => safeInvoke('hide_window')} icon={<Bell size={16} />}>
              {t('settings.hideWindow')}
            </Button>
            <Button variant="secondary" onClick={() => safeInvoke('minimize_window')} icon={<Keyboard size={16} />}>
              {t('settings.minimize')}
            </Button>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">{t('settings.trayHint')}</p>
        </SettingsCard>
      )}
    </div>
  );
}
