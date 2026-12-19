import { useLayoutEffect, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle } from 'lucide-react';
import { ShadowMark } from './brand/ShadowMark';
import { Button } from './ui/button';
import { cn } from '../lib/utils';
import { BOOT_SPLASH_ID, retireBootSplash } from '../lib/bootSplash';

/**
 * StartupScreen —— 桌面端启动画面的**那张脸**。
 *
 * ⚠️ **「门开没开」不在这里判** —— 那是 `AppInitializer` 的事（两道门：
 * 大脑就绪 ＋ 模型配置）；这一层只负责「把现在的状态画出来」：
 *
 * | phase         | 脸                                                          |
 * |---------------|-------------------------------------------------------------|
 * | `starting`    | 彗星扫轨 ＋ 光晕呼吸 ＋ 已等多久 ＋ 上一跳探活原话 ＋ 出口   |
 * | `checking`    | 同上（大脑好了，正在问「配没配模型」）—— 只换那一句状态      |
 * | `failed`      | 整圈**静止**、读状态色 ＋ 原话 ＋「重试」                    |
 * | `unauthorized`| 同上 —— 但那是「没拿到钥匙」，不是「起不来」，文案分开        |
 *
 * ⚠️ **每一种都画自己的脸** ⇒ ⇒ 不许把「起不来」画成「还在启动」。
 *
 * ## 与 `index.html` 第一帧的接力
 *
 * `index.html` 里有一张**静态**的蚀标（React 挂载之前先画它，不空屏）
 * ⇒ ⇒ 这一张一上（同一次提交里）就把那张摘掉 ⇒ ⇒ 中间没有空帧；
 * 位置、尺寸与那张**逐字相同**（见下方两个常量 ⇒ ⇒ 判据钉着）。
 */
export type StartupPhase = 'starting' | 'checking' | 'failed' | 'unauthorized';

/**
 * 退场过渡的时长（毫秒）—— **JS 的摘除定时器与 CSS 的淡出动画读同一个数**
 * （组件把它写成 `--startup-exit-ms` ⇒ ⇒ 表现层不另写一份）。
 */
export const STARTUP_EXIT_MS = 320;

/** 蚀标的边长（px）—— 与 `index.html` 第一帧那张**必须**同尺寸。 */
export const STARTUP_MARK_PX = 80;

/** ⚠️ **从 `lib/bootSplash` 转出来** —— 那一格是**文档级**的
 *    （`index.html` 里的 `#boot-splash`）⇒ ⇒ 不只启动屏要摘
 *    （桌宠那一面也要摘）⇒ ⇒ 真相源在 `lib/bootSplash`
 *    ⇒ ⇒ 这里只做**转出**（对外形状不变 ⇒ ⇒ 既有调用点一字不改）。
 */
export { BOOT_SPLASH_ID, retireBootSplash };

/**
 * 系统有没有要求「减少动效」。
 *
 * ⚠️ 判不了（没有 `matchMedia`）⇒ ⇒ 当作**没要求** ⇒ ⇒ 动效照演
 * ⇒ ⇒ 宁可多演，也不许因为判不了就把用户锁在一张不动的画上。
 */
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export interface StartupScreenProps {
  /** 现在是哪一张脸。 */
  phase: StartupPhase;
  /** 出错 / 问不到时的**原话** —— 不许换成一句自己编的文案。 */
  message?: string | null;
  /** 已经等了多久（真话 ⇒ ⇒ 界面上写出来）。 */
  waitedMs?: number;
  /** 用户**自己**点了「不等了，进入」。不传 ⇒ 不画那个按钮。 */
  onSkip?: () => void;
  /** 用户点了「重试」。不传 ⇒ 不画那个按钮。 */
  onRetry?: () => void;
  /**
   * 退场中 —— 门开了，页面已经在下面挂好，这一层盖在上面淡出。
   * 这一下它**不再拦任何东西**（pointer-events 关掉）。
   */
  leaving?: boolean;
}

export function StartupScreen({
  phase,
  message = null,
  waitedMs = 0,
  onSkip,
  onRetry,
  leaving = false,
}: StartupScreenProps) {
  const { t } = useTranslation();

  // ⚠️ **这一张一上，第一帧那张就退** —— 用 layout effect ⇒ ⇒ 与这次
  // DOM 提交**同一帧**里完成 ⇒ ⇒ 不会出现「两张都在」或「一张都没有」的空帧。
  useLayoutEffect(() => retireBootSplash(), []);

  // ⚠️ **退场那一下沿用「还在启动」的脸** —— 大脑刚好在这一刻好了的话，
  // 状态句会翻成「检查模型配置」⇒ ⇒ 而它只存在三百毫秒就跟着淡没了
  // ⇒ ⇒ 那是一句读不完的闪现 ⇒ ⇒ 退场中不换字、也不画按钮。
  const face: StartupPhase = leaving ? 'starting' : phase;
  const working = face === 'starting' || face === 'checking';
  const broken = face === 'failed' || face === 'unauthorized';

  const status =
    face === 'starting'
      ? t('brainStartup.starting')
      : face === 'checking'
        ? t('modelSetup.checkingConfig')
        : face === 'unauthorized'
          ? t('brainStartup.unauthorized')
          : t('brainStartup.failed');

  return (
    <div
      className={cn(
        'startup shadow-ambient relative flex h-screen w-full flex-col items-center justify-center overflow-hidden bg-background text-foreground',
        // ⚠️ **只有退场那一下才 fixed 盖住页面** —— 等大脑的时候这一层在流内、
        // 不出手 ⇒ ⇒ 全局错误框 / 通知照旧能盖在它上面（与改前一致）。
        leaving && 'startup--leaving fixed inset-0 z-50 pointer-events-none',
      )}
      data-phase={face}
      data-leaving={leaving ? '' : undefined}
      aria-busy={working}
      aria-hidden={leaving ? true : undefined}
      style={
        leaving ? ({ '--startup-exit-ms': `${STARTUP_EXIT_MS}ms` } as CSSProperties) : undefined
      }
    >
      {/* 舞台：蚀标（不动）＋ 轨道（彗星）＋ 光晕 */}
      <div className="startup-stage" aria-hidden="true">
        <div className="startup-halo" />
        <div className="startup-orbit" />
        <ShadowMark size={STARTUP_MARK_PX} className="startup-mark" />
      </div>

      {/* 字标 */}
      <div className="startup-lockup startup-rise" aria-hidden="true">
        <span className="startup-lockup-name">{t('layout.brandName')}</span>
        <span className="startup-lockup-sub">{t('layout.brandSubtitle')}</span>
      </div>

      {/* 状态区 */}
      <div className="startup-panel">
        {/* ⚠️ **live region 本体不换**（换的是里面的字）⇒ ⇒ 读屏才念得出「变了」 */}
        <p role="status" aria-live="polite" className="startup-rise">
          <span
            key={face}
            className={cn(
              'inline-flex items-center gap-2 text-sm font-medium',
              broken && 'text-destructive',
            )}
          >
            {broken ? (
              <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
            ) : null}
            {status}
          </span>
        </p>

        {face === 'starting' ? (
          <>
            {/* ⚠️ **等了多久写出来** —— 用户有权知道自己在等多久。 */}
            <p
              data-testid="brain-waiting"
              className="startup-rise text-xs tabular-nums text-muted-foreground"
            >
              {t('brainStartup.waiting', { seconds: Math.floor(waitedMs / 1000) })}
            </p>
            {/* ⚠️ **上一跳探活的原话** —— 「问不到」也要说清楚。 */}
            {message ? (
              <p
                data-testid="brain-last-probe"
                className="startup-rise max-w-md font-mono text-xs text-muted-foreground [overflow-wrap:anywhere]"
              >
                {t('brainStartup.lastProbe', { message })}
              </p>
            ) : null}
          </>
        ) : null}

        {/* ⚠️ **原话** —— 不许换成一句自己编的文案。 */}
        {broken && message ? (
          <p
            data-testid="brain-failure-message"
            className="startup-rise max-w-md font-mono text-xs text-destructive [overflow-wrap:anywhere]"
          >
            {message}
          </p>
        ) : null}

        {face === 'starting' ? (
          <p className="startup-rise text-xs text-muted-foreground">
            {t('brainStartup.hint')}
          </p>
        ) : null}

        {/* 出口：退场中不画（这一层已经不接事件了） */}
        {!leaving && face === 'starting' && onSkip ? (
          <div className="startup-actions">
            <Button data-testid="brain-skip" variant="outline" size="sm" onClick={onSkip}>
              {t('brainStartup.skip')}
            </Button>
          </div>
        ) : null}
        {!leaving && broken && onRetry ? (
          <div className="startup-actions">
            <Button data-testid="brain-retry" size="sm" onClick={onRetry}>
              {t('brainStartup.retry')}
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
