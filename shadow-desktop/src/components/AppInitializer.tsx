import { useEffect, useState } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import { Loader2 } from 'lucide-react';
import { isTauri } from '../lib/platform';
import { useTelencephalonStore } from '../stores/telencephalonStore';
// ⚠️⚠️ **「有没有配好模型」这个判定现在只有一份实现。**
// ⇒ ⇒ 这一页以前**自己抄了一份**（hasConfiguredModelsTauri / ...Web）⇒ ⇒
// ⇒ ⇒ 于是「改了一边忘了另一边」⇒ ⇒ 同一个病、两处症状。
// ⇒ ⇒ 现在两处都把「探到的原始结果」喂给同一个 combineModelConfig。
import {
  combineModelConfig,
  probeCloudProviders,
  probeLocalModels,
  type ModelConfigState,
  type ProviderProbeResult,
  type LocalModelProbeResult,
} from '../lib/modelConfigProbe';

/**
 * ⚠️ **一张面，一个 base —— 由 lib/modelConfigProbe.ts 自己拥有。**
 *
 * * **大脑那张面**（`telencephalonClient.getBaseUrl()`）⇒ 两发都在它上面：
 *   `/models/providers`（云供应商）＋ `/v1/models`（本地模型 —— neuron's
 *   route table 被端脑挂在**根**上，由端脑转发）。
 *
 * ⚠️⚠️ **旧代码把本地模型那一发打到了另一个后端**（neuron 自己的端口）
 * ⇒ ⇒ 用户改了大脑地址 ⇒ ⇒ 两发打两台 ⇒ ⇒ 「列表读到了、探针说问不到」
 * ⇒ ⇒ 而且大脑那一侧看不见「谁在管本地模型」⇒ ⇒ 现在两发**同一台**。
 *
 * ⇒ ⇒ 这个 base **只在一个模块里** ⇒ ⇒ 打不错面。
 */

// Paths that should be accessible even without models
const MODEL_SETUP_PATHS = ['/models', '/models/download', '/providers', '/setup'];

/**
 * ⚠️ **等大脑就绪的「有界重试」**（2026-11-23 用户逐字：「大脑启动的 loading
 * 应该覆盖每一个页面，在大脑启动前所有页面的接口请求都会报错，用户体验很差，
 * 为应用增加一个加载过程直到大脑启动」）。
 *
 * ## 为什么第一发探活会落空
 *
 * 桌面端的内嵌大脑**是在 Rust 里 spawn 出来的**
 * （`src-tauri/src/lib.rs`：`tauri::async_runtime::spawn(async move {
 * telencephalon_http::serve(...).await; })`）⇒ ⇒ **端脑面还没绑定端口时，
 * 前端已经在发请求了** ⇒ ⇒ 第一发探活必然落空 ⇒ ⇒ 只探一次 ⇒ ⇒ 判成
 * 「连不上」⇒ ⇒ 页面全在报错。
 *
 * ## 为什么必须有上界
 *
 * 「问不到」**不是**「永远起不来」⇒ ⇒ 无限重试 ⇒ ⇒ 用户被永远锁在加载页
 * ⇒ ⇒ 那是另一种骗人（把「起不来」画成「还在启动」）。⇒ ⇒ 到点就放行，
 * 让各页自己报真话（侧栏指示器会画「未连接」）。
 */
const BRAIN_READY_TIMEOUT_MS = 10_000;
const BRAIN_PROBE_INTERVAL_MS = 1_000;

interface AppInitializerProps {
  children?: React.ReactNode;
}

/**
 * 「有没有配好模型」的三态。
 *
 * ⚠️ **为什么不能只有「有 / 没有」两态** —— 因为「**问不到**」既不是「有」
 * 也不是「没有」：
 *
 * * `/models/providers` 在端脑那边**被放到了 admin 门后面** ⇒ **没配 token
 *   ⇒ 401** ⇒ 而 **web 部署没有 sidecar ⇒ 没有 admin token ⇒ 问不到**是
 *   **常态**，不是异常；
 * * 探测失败 / 端脑没起 / 网关 5xx ⇒ 也是「问不到」。
 *
 * ⇒ ⇒ 以前「问不到」被折成「**没有**」⇒ ⇒ `hasCloud=false` ⇒ ⇒
 * ⇒ `if (!configured) navigate('/onboarding')` ⇒ ⇒ **用户明明配好了，
 * 却被踢回向导**（⇒ 「失败长得像成功」的又一个实例）。
 *
 * ⇒ ⇒ 现在：**只有「确认没配」才说「没配」**；问不到 ⇒ `unknown` ⇒
 * ⇒ **不踢**（宁可让用户自己逛，也别断言他没配好）。
 */
// ⚠️ **三态的类型定义搬走了** ⇒ ⇒ 它的**唯一**定义在
// ⇒ ⇒ lib/modelConfigProbe.ts ⇒ ⇒ 这一份判定**不许**再抄第二遍。

/**
 * Tauri mode: the telencephalon sidecar is gone (replaced by the in-process
 * encephalon crate), so there is no `:60080/models/providers` to probe.
 * "Cloud configured" = the provider manager (ProvidersPage) has an enabled
 * entry with a key or a fetched model list, or the setup wizard's legacy
 * provider config has an API key. "Local configured" = a standalone
 * neuron (:8083) answers with an available llm model.
 */
async function hasConfiguredModelsTauri(): Promise<ModelConfigState> {
  const [cloudRes, localRes] = await Promise.allSettled([
    (async () => {
      const entries = await invoke<
        Array<{ enabled: boolean; api_key?: string | null; models: unknown[] }>
      >('provider_list');
      const managed = entries.some(
        (e) => e.enabled && (Boolean(e.api_key) || e.models.length > 0)
      );
      const legacy = await invoke<{ api_key?: string | null }>('get_provider_config');
      return managed || Boolean(legacy?.api_key);
    })(),
    // ⚠️ 本地那半**也走共享探测** ⇒ ⇒ 「本地模型在哪张面」这件事
    // ⇒ ⇒ **只在一个模块里** ⇒ ⇒ 打不错面（以前这里打错过面 ⇒ 恒 404）。
    probeLocalModels(),
  ]);
  // ⚠️ **判定搬进共享模块了** ⇒ ⇒ 这里只负责「把两发探到的原始结果喂给它」。
  // ⚠️ **等价性**：旧写法是「有云或有本地 ⇒ configured；invoke 成功 ⇒
  // ⇒ not-configured；invoke 抛了 ⇒ unknown」⇒ ⇒ 与 combineModelConfig
  // ⇒ ⇒ （cloud.known = invoke 有没有成功；cloud.count = 有没有云供应商）
  // ⇒ ⇒ **逐条等价**。
  const cloud: ProviderProbeResult = {
    known: cloudRes.status === 'fulfilled',
    count: cloudRes.status === 'fulfilled' && cloudRes.value === true ? 1 : 0,
  };
  const local: LocalModelProbeResult =
    localRes.status === 'fulfilled'
      ? localRes.value
      : { known: false, available: false };
  return combineModelConfig(cloud, local);
}

/**
 * Web build: probe the deployed telencephalon (端脑面) for cloud providers and the
 * neuron surface for local models.
 *
 * ⚠️ **两张面，两个 base** —— `/models/providers` 在**端脑面**，
 * `/v1/models` 在**neuron 面** ⇒ 以前两发都打端脑面 ⇒ 本地那发恒 404。
 */
async function hasConfiguredModelsWeb(): Promise<ModelConfigState> {
  // ⚠️ `/models/providers` 在端脑那边**被放到了 admin 门后面** ⇒ 这一发
  // 必须带钥匙 ⇒ 拿不到钥匙 ⇒ 401 ⇒ ⇒ 而 401 是「**问不到**」，
  // 不是「没配」（见上面 `ModelConfigState` 的说明）。
  const [cloud, local] = await Promise.all([
    probeCloudProviders(),
    probeLocalModels(),
  ]);
  return combineModelConfig(cloud, local);
}

export function AppInitializer({ children }: AppInitializerProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [isChecking, setIsChecking] = useState(true);
  // ⚠️ **大脑就绪没？** —— 这一格管的是**页面能不能被渲染**。
  const [brainReady, setBrainReady] = useState(false);

  // ⚠️ **等大脑就绪**（2026-11-23）—— 这一道门**盖住每一个页面**
  // ⇒ ⇒ 大脑没起来之前，页面那些接口请求**压根没发出去**
  // ⇒ ⇒ 而不是「发了再失败」（那才是用户说的「体验很差」）。
  useEffect(() => {
    let cancelled = false;
    const deadline = Date.now() + BRAIN_READY_TIMEOUT_MS;
    const waitForBrain = async () => {
      while (!cancelled) {
        try {
          await useTelencephalonStore.getState().refreshStatus();
        } catch {
          // ⚠️ **不许空 catch** —— store 自己把错误记进 state（不吞）。
        }
        if (useTelencephalonStore.getState().status === 'running') {
          setBrainReady(true);
          return;
        }
        // ⚠️ **必须有上界** —— 起不来就把用户永远锁在加载页 ⇒ ⇒
        // 那是另一种骗人。放行，让各页自己报真话。
        if (Date.now() >= deadline) {
          setBrainReady(true);
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, BRAIN_PROBE_INTERVAL_MS));
      }
    };
    void waitForBrain();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    // ⚠️ **启动即探活** —— 全仓原来只有 SettingsPage 一个调用点：
    // 用户不开设置页，status 就永远停在初始 'stopped' ⇒ 侧栏画「未连接」、
    // MCP 页画「请先启动端脑内核」，而大脑明明在跑（ hippocampus 面能
    // 200 就是证明）。探活失败会如实落 'unreachable'，不吞。
    // 每次路由变化顺路刷一次（一发 HTTP，换全应用的新鲜状态）。
    void useTelencephalonStore.getState().refreshStatus();
  }, [location.pathname]);

  useEffect(() => {
    // ① **本地那一格**：设置向导做完了没 —— **不需要大脑**
    // ⇒ ⇒ 不等大脑（第一次装机时大脑可能还没起来，而用户该去的是向导）。
    const setupComplete = localStorage.getItem('shadow_setup_complete');
    if (!setupComplete) {
      navigate('/setup', { replace: true });
      setIsChecking(false);
      return;
    }

    // ② **模型配置那一格** —— **要问大脑** ⇒ ⇒ 等大脑就绪再问。
    // ⚠️ 顺序反了 ⇒ ⇒ 问到一个还没起来的脑 ⇒ ⇒ 判成「问不到」
    // ⇒ ⇒ 永远不踢去向导 ⇒ ⇒ 用户明明没配模型却没人提醒。
    if (!brainReady) return;

    // Allow access to model setup paths without checking
    if (MODEL_SETUP_PATHS.some(p => location.pathname.startsWith(p))) {
      setIsChecking(false);
      return;
    }

    if (location.pathname === '/onboarding') {
      setIsChecking(false);
      return;
    }

    const init = async () => {
      try {
        const state = await (isTauri() ? hasConfiguredModelsTauri() : hasConfiguredModelsWeb());
        // ⚠️ **只有「确认没配」才把用户踢去向导。**
        //
        // ⚠️ `unknown` = **问不到**（端脑那扇门关着 / 端脑没起 / 网络不通）
        // ⇒ ⇒ **不能**当成「用户没配模型」⇒ ⇒ 不踢（宁可让用户自己逛，
        // 也别把「问不到」说成「没配好」—— 那是「失败长得像成功」）。
        if (state === 'not-configured') {
          navigate('/onboarding', { replace: true });
        }
      } catch {
        // ⚠️ 探测本身炸了 ⇒ 也是「问不到」⇒ **不踢**。
      }

      setIsChecking(false);
    };

    void init();
  }, [location.pathname, navigate, brainReady]);

  // ⚠️ **两道门** —— 大脑就绪 ＋ 模型配置检查。
  // ⇒ ⇒ 大脑没起来之前，**页面根本不渲染** ⇒ ⇒ 那些接口请求
  // **压根没发出去**（不是「发了再失败、再遮住」⇒ ⇒ 那还是骗人）。
  if (!brainReady || isChecking) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3 text-sm text-muted-foreground">
          {!brainReady ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" />
              <span>{t('brainStartup.starting')}</span>
              <span className="max-w-md text-center text-xs opacity-70">
                {t('brainStartup.hint')}
              </span>
            </>
          ) : (
            <span>{t('modelSetup.checkingConfig')}</span>
          )}
        </div>
      </div>
    );
  }

  return children ? <>{children}</> : <Outlet />;
}
