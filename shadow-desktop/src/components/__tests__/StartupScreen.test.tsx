// @vitest-environment jsdom
/**
 * `StartupScreen` —— 启动画面的**那张脸**（门开没开不归它管，见 AppInitializer）。
 *
 * 钉四族：
 * ❶ 四张脸各画各的 —— 「起不来」不许长得像「还在启动」（状态字 / 原话 / 按钮 / aria）；
 * ❷ 退场层 —— 门开了它盖在页面之上淡出：定位出手、不接事件、对读屏隐身；
 * ❸ 与 `index.html` 第一帧的接力 —— 一上就摘、几何与尺寸逐字相同（两张之间看不到「换了一张」）；
 * ❹ 减少动效 —— 「动＝在干活」那几条动效**只许**住在 `no-preference` 里。
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// ⚠️ 全局那份 i18n 替身只做「键透传」⇒ ⇒ 看不见插值 ⇒ ⇒ 证不了「原话原样进了
// 那一句」。本文件换一份**把插值摊开**的：有插值就写成 `键|值` ⇒ ⇒ 原话改没改、
// 秒数算没算，一眼可判。
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts && typeof opts === 'object' && 'message' in opts
        ? `${key}|${String(opts.message)}`
        : opts && typeof opts === 'object' && 'seconds' in opts
          ? `${key}|${String(opts.seconds)}`
          : key,
  }),
}));

import {
  BOOT_SPLASH_ID,
  STARTUP_EXIT_MS,
  STARTUP_MARK_PX,
  StartupScreen,
  prefersReducedMotion,
  retireBootSplash,
} from '../StartupScreen';

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('StartupScreen —— ❶ 四张脸各画各的', () => {
  it('还在启动：状态句 ＋ 已等多久 ＋ 探活原话 ＋ 提示；出口按钮只在我给你时才画', () => {
    const { rerender } = render(
      <StartupScreen phase="starting" message="Failed to fetch" waitedMs={4_200} />,
    );
    expect(screen.getByText('brainStartup.starting')).toBeInTheDocument();
    expect(screen.getByText('brainStartup.hint')).toBeInTheDocument();
    // 已等多久：4200ms ⇒ 4 秒（向下取整，不许四舍五入成 5）。
    expect(screen.getByTestId('brain-waiting').textContent).toBe('brainStartup.waiting|4');
    // ⚠️ **原话原样进了那一句** —— 不许换成一句自己编的文案。
    expect(screen.getByTestId('brain-last-probe').textContent).toBe(
      'brainStartup.lastProbe|Failed to fetch',
    );
    // 还在干活 ⇒ ⇒ 读屏知道「在忙」。
    expect(document.querySelector('.startup')).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByTestId('brain-skip')).toBeNull();
    expect(screen.queryByTestId('brain-retry')).toBeNull();

    // 给了出口才画；点了要原样回调。
    const onSkip = vi.fn();
    rerender(<StartupScreen phase="starting" waitedMs={31_000} onSkip={onSkip} />);
    fireEvent.click(screen.getByTestId('brain-skip'));
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it('起不来：状态字换成那一句、原话留着、「重试」在场；「上一跳探活」与出口都不画', () => {
    const onRetry = vi.fn();
    render(<StartupScreen phase="failed" message="encephalon 503: brain said no" onRetry={onRetry} />);

    expect(screen.getByText('brainStartup.failed')).toBeInTheDocument();
    expect(screen.queryByText('brainStartup.starting')).toBeNull();
    expect(screen.getByTestId('brain-failure-message').textContent).toContain('503');
    expect(screen.queryByTestId('brain-last-probe')).toBeNull();
    expect(screen.queryByTestId('brain-skip')).toBeNull();
    // 停了 ⇒ ⇒ 不再是「在忙」。
    expect(document.querySelector('.startup')).toHaveAttribute('aria-busy', 'false');
    expect(document.querySelector('.startup')).toHaveAttribute('data-phase', 'failed');

    fireEvent.click(screen.getByTestId('brain-retry'));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('没拿到钥匙：**不是**「起不来」—— 状态字分开，脸与「起不来」同一族', () => {
    render(<StartupScreen phase="unauthorized" message="encephalon 401: " />);
    expect(screen.getByText('brainStartup.unauthorized')).toBeInTheDocument();
    expect(screen.queryByText('brainStartup.failed')).toBeNull();
    expect(screen.getByTestId('brain-failure-message').textContent).toContain('401');
    expect(document.querySelector('.startup')).toHaveAttribute('data-phase', 'unauthorized');
  });

  it('检查模型配置：只换那一句状态，出口不画', () => {
    render(<StartupScreen phase="checking" onSkip={() => {}} onRetry={() => {}} />);
    expect(screen.getByText('modelSetup.checkingConfig')).toBeInTheDocument();
    expect(screen.queryByText('brainStartup.starting')).toBeNull();
    expect(screen.queryByTestId('brain-skip')).toBeNull();
    expect(screen.queryByTestId('brain-retry')).toBeNull();
    expect(document.querySelector('.startup')).toHaveAttribute('aria-busy', 'true');
  });
});

describe('StartupScreen —— ❷ 退场层', () => {
  it('门开了 ⇒ 定位出手、不接事件、对读屏隐身；沿用「还在启动」的脸、不画按钮', () => {
    render(
      <StartupScreen phase="checking" leaving onSkip={() => {}} onRetry={() => {}} />,
    );
    const splash = document.querySelector('.startup');
    expect(splash).toHaveClass('fixed', 'inset-0', 'z-50', 'pointer-events-none');
    expect(splash).toHaveAttribute('data-leaving');
    expect(splash).toHaveAttribute('aria-hidden', 'true');
    // ⚠️ **退场那一下不换字** —— 否则「检查模型配置」只闪三百毫秒就读不完了。
    expect(splash).toHaveAttribute('data-phase', 'starting');
    expect(screen.getByText('brainStartup.starting')).toBeInTheDocument();
    expect(screen.queryByText('modelSetup.checkingConfig')).toBeNull();
    expect(screen.queryByTestId('brain-skip')).toBeNull();
    // 淡出时长：表现层读的就是这一个数（JS 的摘除定时器同源）。
    expect(splash).toHaveStyle({ '--startup-exit-ms': `${STARTUP_EXIT_MS}ms` });
  });

  it('没在退场 ⇒ 在流内、不出手（全局错误框照旧能盖在它上面）', () => {
    render(<StartupScreen phase="starting" />);
    const splash = document.querySelector('.startup');
    expect(splash).not.toHaveClass('fixed', 'z-50', 'pointer-events-none');
    expect(splash).not.toHaveAttribute('aria-hidden');
    expect(splash).not.toHaveAttribute('data-leaving');
  });
});

describe('StartupScreen —— ❸ 与 index.html 第一帧的接力', () => {
  it('开机时 document 里有第一帧那张 ⇒ 这一张一挂就摘', () => {
    const boot = document.createElement('div');
    boot.id = BOOT_SPLASH_ID;
    document.body.appendChild(boot);

    render(<StartupScreen phase="starting" />);
    expect(document.getElementById(BOOT_SPLASH_ID)).toBeNull();
  });

  it('第一帧那张不在 ⇒ 摘除是空操作（幂等、不炸）', () => {
    expect(() => retireBootSplash()).not.toThrow();
    expect(document.getElementById(BOOT_SPLASH_ID)).toBeNull();
  });

  it('第一帧那张与 ShadowMark **几何逐字相同**、尺寸与接手的那一枚相同', () => {
    const pathsOf = (src: string) => [...src.matchAll(/\bd="([^"]+)"/g)].map((m) => m[1]);
    const html = read('../../../index.html');
    const frame = html.slice(html.indexOf(`id="${BOOT_SPLASH_ID}"`));
    const mark = read('../brand/ShadowMark.tsx');

    expect(pathsOf(frame)).toEqual(pathsOf(mark));
    // ⚠️ 两笔的**角色次序**也要相同（前 = 月盘 / 后 = 日轮）—— 只比路径集合看不出对调。
    expect([...frame.matchAll(/data-part="(\w+)"/g)].map((m) => m[1])).toEqual(['front', 'back']);
    const size = Number(/width="(\d+)"/.exec(frame)?.[1]);
    expect(size).toBe(STARTUP_MARK_PX);
    // ⚠️ **上提的偏移也是两边共用的** —— 第一帧写的是 `padding-bottom`（居中后
    // 再整体上提一半），接手的那张写的是舞台的 `top` ⇒ ⇒ 两个数必须对得上，
    // 否则 React 一接手蚀标会「跳」一下。
    const firstFrameLift =
      Number(html.match(/#boot-splash\s*\{[\s\S]*?padding-bottom:\s*(\d+)px/)?.[1]) / 2;
    const stageLift = Number(
      /\.startup-stage\s*\{[\s\S]*?top:\s*calc\(50% - (\d+)px\)/.exec(read('../../styles/startup.css'))?.[1],
    );
    expect(firstFrameLift).toBeGreaterThan(0);
    expect(stageLift).toBe(firstFrameLift);
  });

  it('蚀标「主题色那一笔」必须包着 hsl() —— 令牌是三元组，裸写会落回纯黑', () => {
    // ⚠️ **去注释之后才判** —— 解释这条规则的注释里**就会**写到那句裸写
    // （子串扫全文会把注释也算成越界 ⇒ 那是尺子在数自己的说明）。
    const css = read('../../index.css').replace(/\/\*[\s\S]*?\*\//g, '');
    // 亮色：后一笔吃主题色；暗色：前一笔吃主题色 —— 两处都得是**完整的颜色**。
    expect(css).toMatch(/\.shadow-mark \[data-part='back'\]\s*\{\s*fill: hsl\(var\(--shadow-accent\)\);/);
    expect(css).toMatch(/\.dark \.shadow-mark \[data-part='front'\]\s*\{\s*fill: hsl\(var\(--shadow-accent\)\);/);
    // ⚠️ 2026-10-29 起 `--shadow-accent` 是 HSL 三元组 ⇒ ⇒ 裸写是非法 fill 值 ⇒ ⇒ 纯黑。
    expect(css).not.toMatch(/fill:\s*var\(--shadow-accent\)/);
  });
});

describe('StartupScreen —— ❹ 减少动效', () => {
  const stubMedia = (query: string) => ({
    matches: query.includes('reduce') && !query.includes('no-preference'),
    media: query,
  });

  it('系统说「减少」⇒ 真；说「不减少」⇒ 假；没有 matchMedia（判不了）⇒ 当作没要求', () => {
    vi.stubGlobal('matchMedia', (q: string) => stubMedia(q));
    expect(prefersReducedMotion()).toBe(true);
    expect(window.matchMedia('(prefers-reduced-motion: no-preference)').matches).toBe(false);

    vi.stubGlobal('matchMedia', (q: string) => ({ ...stubMedia(q), matches: false }));
    expect(prefersReducedMotion()).toBe(false);

    vi.stubGlobal('matchMedia', undefined);
    expect(prefersReducedMotion()).toBe(false);
  });

  it('「动＝在干活」那几条动效**只许**住在 no-preference 里；起不来那一圈是静止的', () => {
    const css = read('../../styles/startup.css');
    const motion = css.slice(css.indexOf('@media (prefers-reduced-motion: no-preference)'));
    const rest = css.slice(0, css.indexOf('@media (prefers-reduced-motion: no-preference)'));
    // 等大脑的脸（轨道 / 光晕 / 入场）不许在媒体查询之外声明任何动画。
    expect(rest).not.toMatch(/\.startup-orbit::after\s*\{[^}]*animation(?!:\s*none)/);
    // 「起不来 / 没钥匙」那一圈：动画关掉、光晕不呼吸 —— 动＝在干活，静＝停了。
    for (const phase of ['failed', 'unauthorized']) {
      expect(css).toMatch(
        new RegExp(`\\.startup\\[data-phase='${phase}'\\] \\.startup-orbit::after[\\s\\S]*?animation: none;`),
      );
      expect(css).toMatch(
        new RegExp(`\\.startup\\[data-phase='${phase}'\\] \\.startup-halo::before[\\s\\S]*?animation: none;`),
      );
    }
    // 退场淡出也住在里面 ⇒ 减少动效时不会有「淡到一半」的残留。
    expect(motion).toMatch(/\.startup--leaving\s*\{/);
  });
});
