import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { isTauri } from '../lib/platform';
import { useEncephalonStore } from '../stores/encephalonStore';
import { probeBrain, BRAIN_PROBE_TIMEOUT_MS } from '../lib/brainProbe';
import {
  brainStartupPhaseOf,
  brainStartupMessageOf,
  type BrainStartupPhase,
} from '../lib/brainStartupGate';
import { getBrainFaceStatus, type BrainFaceStatus } from '../lib/brainFace';
import { brainBaseUrlFromAddr } from '../lib/runtimeBrainAddr';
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
 * * **大脑那张面**（`encephalonClient.getBaseUrl()`）⇒ 两发都在它上面：
 *   `/models/providers`（云供应商）＋ `/v1/models`（本地模型 —— neuron's
 *   route table 被大脑挂在**根**上，由大脑转发）。
 *
 * ⚠️⚠️ **旧代码把本地模型那一发打到了另一个后端**（neuron 自己的端口）
 * ⇒ ⇒ 用户改了大脑地址 ⇒ ⇒ 两发打两台 ⇒ ⇒ 「列表读到了、探针说问不到」
 * ⇒ ⇒ 而且大脑那一侧看不见「谁在管本地模型」⇒ ⇒ 现在两发**同一台**。
 *
 * ⇒ ⇒ 这个 base **只在一个模块里** ⇒ ⇒ 打不错面。
 */

// Paths that should be accessible even without models
// ⚠️ **模型那三页**（2026-12-18 拆三页那一刀）—— 没配模型时这几页
//    **也要进得来**（用户就是去那几页配的）⇒ ⇒ 「默认模型」页也在内。
const MODEL_SETUP_PATHS = [
  '/models',
  '/models/defaults',
  '/models/download',
  '/providers',
  '/setup',
];

/**
 * ⚠️ **等大脑就绪的「有界重试」**（2026-11-23 用户逐字：「大脑启动的 loading
 * 应该覆盖每一个页面，在大脑启动前所有页面的接口请求都会报错，用户体验很差，
 * 为应用增加一个加载过程直到大脑启动」）。
 *
 * ## 为什么第一发探活会落空
 *
 * 桌面端的内嵌大脑**是在 Rust 里 spawn 出来的**
 * （`src-tauri/src/lib.rs`：`tauri::async_runtime::spawn(async move {
 * encephalon_http::serve(...).await; })`）⇒ ⇒ **脑面还没绑定端口时，
 * 前端已经在发请求了** ⇒ ⇒ 第一发探活必然落空 ⇒ ⇒ 只探一次 ⇒ ⇒ 判成
 * 「连不上」⇒ ⇒ 页面全在报错。
 *
 * ## ⚠️⚠️ **「10 秒到点就放行」是假话 —— 它已经被实测证伪了**
 *
 * 旧实现：`deadline = Date.now() + 10_000`，循环里**先**
 * `await refreshStatus()`、**后**查 deadline ⇒ ⇒ **探活挂住 ⇒ ⇒
 * 那个上界永远轮不到检查** ⇒ ⇒ 脑若真起不来 ⇒ ⇒ 门**永远转圈**
 * （用户被锁死）。
 *
 * ⇒ ⇒ 而且「到点就放行」**本身**也是骗人：放行时大脑**还没起来**
 * ⇒ ⇒ 页面照旧发请求、照旧报错 ⇒ ⇒ 用户逐字要的是「**直到大脑启动**」
 * ⇒ ⇒ 不是「等到 10 秒就当它好了」。
 *
 * ⇒ ⇒ 现在这扇门：
 *
 * * **每一跳探活自带上界**（`lib/brainProbe.ts`）⇒ ⇒ 挂住只算
 *   「这一跳没问着」⇒ ⇒ **循环不冻**；
 * * **没有自动放行** ⇒ ⇒ 只有「大脑真的答了」才放行；
 * * **有权威失败信号就画「起不来」**（脑面 conflict/failed ＋ 系统原话）；
 * * **过了逃生窗口给一个「不等了，进入」** ⇒ ⇒ 用户**自己**决定要不要
 *   带着「大脑还没好」进去 ⇒ ⇒ 替代「到点就放行」那个**替用户做的决定**。
 */
const BRAIN_PROBE_INTERVAL_MS = 1_000;

/**
 * 「不等了，进入」**出现**的时刻。
 *
 * ⚠️ 为什么是 30 秒 —— 原生冷启动实测脑在 **T0+14.4s** 起来（真机读数）
 * ⇒ ⇒ 30 秒是它的两倍多 ⇒ ⇒ 不是「正常启动时间」⇒ ⇒ 是「久到该让用户
 * 自己拿主意了」。
 */
const BRAIN_ESCAPE_AFTER_MS = 30_000;

/**
 * 读脑面状态 —— **带界**。
 *
 * ⚠️ 为什么也要带界 —— 它是一次 Tauri IPC ⇒ ⇒ 它挂住的话，
 * `Promise.all` 整个冻住 ⇒ ⇒ 循环停摆 ⇒ ⇒ 门永远转圈
 * ⇒ ⇒ 而这一格的**全部意义**就是「不许冻住」。
 */
async function readBrainFaceBounded(timeoutMs = 1_000): Promise<BrainFaceStatus | null> {
  const timeout = new Promise<null>((resolve) => {
    setTimeout(() => resolve(null), timeoutMs);
  });
  // ⚠️ `getBrainFaceStatus` 走 `safeInvoke` ⇒ ⇒ 它**不会 reject** ⇒ ⇒
  // `Promise.race` 之后不会留下「没人接的 rejection」。
  return Promise.race([getBrainFaceStatus(), timeout]);
}

interface AppInitializerProps {
  children?: React.ReactNode;
}

/**
 * 「有没有配好模型」的三态。
 *
 * ⚠️ **为什么不能只有「有 / 没有」两态** —— 因为「**问不到**」既不是「有」
 * 也不是「没有」：
 *
 * * `/models/providers` 在大脑那边**被放到了 admin 门后面** ⇒ **没配 token
 *   ⇒ 401** ⇒ 而 **web 部署没有 sidecar ⇒ 没有 admin token ⇒ 问不到**是
 *   **常态**，不是异常；
 * * 探测失败 / 大脑没起 / 网关 5xx ⇒ 也是「问不到」。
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
 * Tauri mode: the encephalon sidecar is gone (replaced by the in-process
 * encephalon crate), so there is no `:60080/models/providers` to probe.
 * ⚠️ (The brain face's port is OS-assigned; the probe uses the address
 * the Rust side reported.)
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
 * Web build: probe the deployed encephalon (脑面) for cloud providers and the
 * neuron surface for local models.
 *
 * ⚠️ **两张面，两个 base** —— `/models/providers` 在**脑面**，
 * `/v1/models` 在**neuron 面** ⇒ 以前两发都打脑面 ⇒ 本地那发恒 404。
 */
async function hasConfiguredModelsWeb(): Promise<ModelConfigState> {
  // ⚠️ `/models/providers` 在大脑那边**被放到了 admin 门后面** ⇒ 这一发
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
  const location = useLocation();
  const [isChecking, setIsChecking] = useState(true);
  // ⚠️ **大脑就绪没？** —— 这一格管的是**页面能不能被渲染**。
  // ⚠️ **四态**（不是两态）—— 「还在启动」「起不来」「没钥匙」「好了」
  // ⇒ ⇒ 每一种都画自己的脸 ⇒ ⇒ 不许把「起不来」画成「还在启动」。
  const [brainPhase, setBrainPhase] = useState<BrainStartupPhase>('starting');
  /** 出错时的**原话** —— 不许换成自己编的文案。 */
  const [brainMessage, setBrainMessage] = useState<string | null>(null);
  /** 已经等了多久（真话 ⇒ ⇒ 界面上写出来）。 */
  const [brainWaitedMs, setBrainWaitedMs] = useState(0);
  /** 用户**自己**点了「不等了，进入」⇒ ⇒ 带着「大脑还没好」进去。 */
  const [brainBypass, setBrainBypass] = useState(false);
  /** 第几次尝试 ⇒ ⇒ 「重试」按钮靠它重启那一轮。 */
  const [brainAttempt, setBrainAttempt] = useState(0);

  const brainReady = brainPhase === 'ready' || brainBypass;

  // ⚠️ **等大脑就绪**（2026-11-23）—— 这一道门**盖住每一个页面**
  // ⇒ ⇒ 大脑没起来之前，页面那些接口请求**压根没发出去**
  // ⇒ ⇒ 而不是「发了再失败」（那才是用户说的「体验很差」）。
  useEffect(() => {
    let cancelled = false;
    const startedAt = Date.now();
    setBrainPhase('starting');
    setBrainMessage(null);
    setBrainWaitedMs(0);

    const waitForBrain = async () => {
      while (!cancelled) {
        // ⚠️⚠️ **先读脑面状态，再探活** —— 端口是**系统当场分配**的
        // ⇒ ⇒ 前端**编译期不知道**那个口 ⇒ ⇒ 它只能从 Rust 侧问出来
        // ⇒ ⇒ ⇒ 不先问 ⇒ ⇒ 探活打的是「还没绑上」的地址 ⇒ ⇒ 白问一轮。
        const face = await readBrainFaceBounded();
        if (face && face.state === 'listening') {
          // ⚠️ **实际地址** ⇒ ⇒ 交给 store（它按优先级决定要不要用它：
          // ⇒ ⇒ 用户配过 ⇒ ⇒ 不动；没配过 ⇒ ⇒ 用这个）。
          const runtimeBase = brainBaseUrlFromAddr(face.addr);
          if (runtimeBase) {
            useEncephalonStore.getState().setRuntimeBaseUrl(runtimeBase);
          }
        }
        const conn = useEncephalonStore.getState().connection;
        // ⚠️ **探活带界**：它挂住 ⇒ ⇒ 循环**整个冻住** ⇒ ⇒ 「10 秒上界」
        // ⇒ ⇒ 根本轮不到检查 ⇒ ⇒ 脑若真起不来 ⇒ ⇒ 门**永远转圈**。
        const probe = await probeBrain({
          baseUrl: conn.baseUrl,
          shadowKey: conn.apiKey,
          timeoutMs: BRAIN_PROBE_TIMEOUT_MS,
        });
        if (cancelled) return;
        const phase = brainStartupPhaseOf({ probe, face });
        setBrainPhase(phase);
        setBrainMessage(brainStartupMessageOf({ probe, face }));
        setBrainWaitedMs(Date.now() - startedAt);
        // ⚠️ **只有「还在启动」才继续等** ⇒ ⇒ 「起不来」/「没钥匙」是**终态**
        // ⇒ ⇒ 不许自己一直重试（用户点「重试」才再来一次）。
        if (phase !== 'starting') return;
        await new Promise((resolve) => setTimeout(resolve, BRAIN_PROBE_INTERVAL_MS));
      }
    };
    void waitForBrain();
    return () => {
      cancelled = true;
    };
  }, [brainAttempt]);

  useEffect(() => {
    // ⚠️ **启动即探活** —— 全仓原来只有 SettingsPage 一个调用点：
    // 用户不开设置页，status 就永远停在初始 'stopped' ⇒ 侧栏画「未连接」、
    // MCP 页画「请先启动大脑内核」，而大脑明明在跑（ hippocampus 面能
    // 200 就是证明）。探活失败会如实落 'unreachable'，不吞。
    // 每次路由变化顺路刷一次（一发 HTTP，换全应用的新鲜状态）。
    void useEncephalonStore.getState().refreshStatus();
  }, [location.pathname]);

  useEffect(() => {
    // ⚠️⚠️ **首启初始化流程 —— 2026-12-13 用户定：去掉** ⇒ ⇒ **首启直接可用**。
    //
    // ⚠️ **被去掉的是「首启路径上的强制跳转」，不是那两页本身** ⇒ ⇒
    // `/setup`（设主密码 ＋ 配供应商）与 `/onboarding`（模型下载引导）
    // **仍然在路由表里**（App.tsx）⇒ ⇒ 想走那条路的人**随时能自己走**。
    //
    // ⚠️ **对 identity／admin.key／口令生成的影响**（逐条，如实）：
    //   * **identity** —— **零影响**。桌面端 identity 由**大脑**生成
    //     （`encephalon` 仓的 ziti identity 那一族）⇒ ⇒ 与这条向导**没有一条边**。
    //   * **admin.key** —— **零影响**。它由大脑在启动时自己生成并落盘
    //     （`%APPDATA%/shadow/admin.key`）⇒ ⇒ 向导从来不碰它。
    //   * **口令（主密码）** —— **这一格才是真被去掉的**：向导第①步的
    //     `set_password` 不再在首启时自动发生 ⇒ ⇒ 它的唯一作用
    //     （给**遗留** model_store 当 AES-256-GCM 主密钥）也就**不再被设置**。
    //     ⇒ ⇒ 后果**实测边界**：遗留 model_store 的 api_key **写**会失败
    //     （`Master key not set`），**读**照常（解不开就原样留着）⇒ ⇒
    //     而**活着的供应商面根本不走它**（走大脑的 `/models/providers`＋
    //     `secrets.db`）⇒ ⇒ 用户可感知的供应商功能**不受影响**。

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
        // ⚠️ `unknown` = **问不到**（大脑那扇门关着 / 大脑没起 / 网络不通）
        // ⇒ ⇒ **不能**当成「用户没配模型」⇒ ⇒ 不踢（宁可让用户自己逛，
        // 也别把「问不到」说成「没配好」—— 那是「失败长得像成功」）。
        // ⚠️ **2026-12-13（用户定）：不再把用户踢去 `/onboarding`** ⇒ ⇒
        // 「还没配模型」现在**只是事实**，不是**拦路的东西** ⇒ ⇒ 首启即可用。
        // （没配模型 ⇒ ⇒ 对话会如实说「没模型可用」，而不是先弹一个向导。）
        if (state === 'not-configured') {
          // ⚠️ **「设置向导做完没」这一格现在只是事实，不再拦路** ⇒ ⇒ 但它**仍然被记录**
          //    ⇒ ⇒ （SetupPage 写）⇒ ⇒ 这里**读它** ⇒ ⇒ 这个键不是孤儿键。
          // ⚠️ 为什么非得读：首启强制跳转那一刀删掉了**唯一读者** ⇒ ⇒ 这一格就变成
          //    ⇒ ⇒ 「配了不生效」（失败长得像成功）⇒ ⇒ 尺子会红
          //    ⇒ ⇒ （tests/settings/orphanSettings.test.ts）⇒ ⇒ 治法是**给它一条消费路径**，
          //    ⇒ ⇒ **不是**把尺子改松、也不是把写点删掉（删了尺子就空跑）。
          const setupCompleted = localStorage.getItem('shadow_setup_complete') === 'true';
          console.info(
            '[shadow] 还没配模型（不再强制跳引导页）—— 用户自己去「模型」页配。' +
              `（设置向导${setupCompleted ? '已完成' : '未完成'}）`,
          );
        }
      } catch {
        // ⚠️ 探测本身炸了 ⇒ 也是「问不到」⇒ **不踢**。
      }

      setIsChecking(false);
    };

    void init();
  }, [location.pathname, brainReady]);

  // ⚠️ **两道门** —— 大脑就绪 ＋ 模型配置检查。
  // ⇒ ⇒ 大脑没起来之前，**页面根本不渲染** ⇒ ⇒ 那些接口请求
  // **压根没发出去**（不是「发了再失败、再遮住」⇒ ⇒ 那还是骗人）。
  if (!brainReady || isChecking) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3 text-sm text-muted-foreground">
          {!brainReady ? (
            brainPhase === 'starting' ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                <span>{t('brainStartup.starting')}</span>
                <span className="max-w-md text-center text-xs opacity-70">
                  {t('brainStartup.hint')}
                </span>
                {/* ⚠️ **等了多久写出来** —— 用户有权知道自己在等多久。 */}
                <span className="text-xs opacity-60" data-testid="brain-waiting">
                  {t('brainStartup.waiting', {
                    seconds: Math.floor(brainWaitedMs / 1000),
                  })}
                </span>
                {/* ⚠️ **上一次探活的原话** —— 「问不到」也要说清楚。 */}
                {brainMessage ? (
                  <span
                    className="max-w-md break-all text-center text-xs opacity-60"
                    data-testid="brain-last-probe"
                  >
                    {t('brainStartup.lastProbe', { message: brainMessage })}
                  </span>
                ) : null}
                {/* ⚠️ **逃生门**：过了窗口 ⇒ ⇒ 让**用户自己**决定
                // ⇒ ⇒ 替代旧那个「到点自动放行」（那是替用户做的决定）。 */}
                {brainWaitedMs >= BRAIN_ESCAPE_AFTER_MS ? (
                  <button
                    type="button"
                    data-testid="brain-skip"
                    className="rounded border px-3 py-1 text-xs opacity-80 hover:opacity-100"
                    onClick={() => setBrainBypass(true)}
                  >
                    {t('brainStartup.skip')}
                  </button>
                ) : null}
              </>
            ) : (
              <>
                <AlertTriangle className="h-5 w-5 text-destructive" />
                <span>
                  {brainPhase === 'unauthorized'
                    ? t('brainStartup.unauthorized')
                    : t('brainStartup.failed')}
                </span>
                {/* ⚠️ **原话** —— 不许换成一句自己编的文案。 */}
                {brainMessage ? (
                  <span
                    className="max-w-md break-all text-center text-xs opacity-80"
                    data-testid="brain-failure-message"
                  >
                    {brainMessage}
                  </span>
                ) : null}
                <button
                  type="button"
                  data-testid="brain-retry"
                  className="rounded border px-3 py-1 text-xs opacity-80 hover:opacity-100"
                  onClick={() => setBrainAttempt((n) => n + 1)}
                >
                  {t('brainStartup.retry')}
                </button>
              </>
            )
          ) : (
            <span>{t('modelSetup.checkingConfig')}</span>
          )}
        </div>
      </div>
    );
  }

  return children ? <>{children}</> : <Outlet />;
}
