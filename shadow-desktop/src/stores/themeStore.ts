import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  deriveAccentTones,
  glassSurfaceAlpha,
  hexToRgb,
  hslTriplet,
} from '../styles/accent.g';
import { recallAccent, rememberAccent } from '../lib/appearanceMemory';

/**
 * 明暗档 —— `system` = **跟随系统**（默认）：实际画哪一档由系统偏好决定，
 * 用户不替系统做选择；系统翻面，界面跟着翻。
 */
export type Theme = 'dark' | 'light' | 'system';

/** 实际在画的那一档（`system` 已按系统解析完，只可能是亮或暗）。 */
export type ResolvedTheme = 'dark' | 'light';

/**
 * 本地存储的键 ＋ 默认主题 ＋ 「问系统」的那一串 —— **三处读同一个值**：
 * 这里的 `persist`，与 `index.html` 里那段「首帧主题引导」的内联脚本
 * （它在 React 起来**之前**给 `<html>` 打上 `.dark`，否则暗色用户每次启动
 * 先看到一帧亮色页）。内联脚本 import 不了模块 ⇒ 那边只能是字面量
 * ⇒ 判据钉着两处逐字相等（`src/lib/__tests__/bootTheme.test.ts`）。
 */
export const THEME_STORAGE_KEY = 'theme-storage';
export const DEFAULT_THEME: Theme = 'system';
export const SYSTEM_DARK_QUERY = '(prefers-color-scheme: dark)';

function hasMatchMedia(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function';
}

/**
 * 系统现在是不是深色。
 *
 * 问不到（环境里没有 `matchMedia`）⇒ **按深色算** —— 与引入「跟随系统」之前
 * 的默认一致：不因为「问不到」就把界面翻成另一档。
 */
export function systemPrefersDark(): boolean {
  return hasMatchMedia() ? window.matchMedia(SYSTEM_DARK_QUERY).matches : true;
}

/**
 * 把用户选的那一档解析成**实际在画**的那一档。
 *
 * 只有 `light` / `dark` 是固定档 —— 其余一律按「跟随系统」算
 * （与 `index.html` 的引导脚本同一条规矩 ⇒ 两处对同一份存值永远给同一个答案）。
 */
export function resolveTheme(theme: Theme): ResolvedTheme {
  if (theme === 'dark' || theme === 'light') return theme;
  return systemPrefersDark() ? 'dark' : 'light';
}

/**
 * 用户的外观偏好 —— 「每个人的影子有自己的样子」。
 *
 * 设计数值在 `styles/tokens.css`（由仓根 design-tokens.json 生成），
 * 这里只存「这个用户选了什么」。
 */
export interface Appearance {
  /** 主题色（hex）。默认中性 —— 影子本身没有颜色。 */
  accentSeed: string;
  /** 玻璃（半影层）强度 0..1。0 = 关掉玻璃，1 = 全强度。 */
  glassIntensity: number;
  /** 对话框 / 面板背景覆盖（hex）。null = 跟随主题。 */
  surfaceOverride: string | null;
  /**
   * 聊天区背景图（压缩后的 data URL）。null = 不用背景图。
   * 只住本地（localStorage）—— 不进海马体：图片跟着机器走，
   * 换设备后的「同一张图」没有意义（路径/体积都不跨设备）。
   */
  chatBackground: string | null;
}

export const DEFAULT_APPEARANCE: Appearance = {
  accentSeed: '#71717A',
  glassIntensity: 1,
  surfaceOverride: null,
  chatBackground: null,
};

interface ThemeState {
  /** 用户选的那一档（偏好）。`system` = 跟随系统。 */
  theme: Theme;
  /**
   * 实际在画的那一档 —— `theme` 为 `system` 时按系统偏好解析的结果。
   * **派生值**：不落盘（见 `partialize`），系统翻面时由监听刷新。
   */
  resolvedTheme: ResolvedTheme;
  appearance: Appearance;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  /** 改外观。主题色变了会**顺带让影子记住**（写一条海马体记忆）。 */
  setAppearance: (patch: Partial<Appearance>) => void;
  /**
   * 从海马体读回影子记住的主题色并应用。
   *
   * 「主题色也是记忆的一部分」—— 启动时把影子记住的偏好恢复回来。
   * 读不到（大脑没起 / 离线）就用本地那一份，不报错。
   */
  hydrateFromMemory: () => Promise<void>;
}

function applyAppearance(appearance: Appearance, dark: boolean) {
  const root = document.documentElement;
  const tones = deriveAccentTones(appearance.accentSeed);

  // 主色是**反色**：暗底上是光，亮底上是影。
  // 与移动端 GlassTheme.build 的取色规则一致。
  root.style.setProperty(
    '--primary',
    hslTriplet(dark ? tones.darkTone : tones.lightTone),
  );
  root.style.setProperty(
    '--primary-foreground',
    hslTriplet(dark ? tones.darkToneFg : tones.lightToneFg),
  );
  root.style.setProperty('--shadow-accent', hslTriplet(appearance.accentSeed));
  root.style.setProperty('--shadow-accent-fg', hslTriplet(tones.fg));

  // 光源跟着主题色走 —— 玻璃要有东西可模糊。
  const { r, g, b } = hexToRgb(appearance.accentSeed);
  root.style.setProperty(
    '--ambient-glow',
    `rgb(${r} ${g} ${b} / ${dark ? 0.16 : 0.12})`,
  );
  root.style.setProperty(
    '--ambient-glow-2',
    `rgb(${r} ${g} ${b} / ${dark ? 0.08 : 0.07})`,
  );

  // ⚠️ **astryx 的主题色跟着用户走**（2026-11-28）—— astryx 组件读的是
  // **它自己的** token（`--color-accent`），不是我们的 `--primary`。
  // 不接这一格 ⇒ 用户换了主题色，astryx 组件（EmptyState 的按钮等）仍停在
  // 上游黑白反色 ⇒ 「主题功能正常使用」被打破。
  // light-dark(亮色值, 暗色值)：与 astryx 上游同构（亮色下近影、暗色下近光），
  // 两个值都来自我们的 deriveAccentTones ⇒ 同一个 seed 两端同色调。
  root.style.setProperty(
    '--color-accent',
    `light-dark(${tones.lightTone}, ${tones.darkTone})`,
  );
  // ⚠️ 2026-12-25（跨端 astryx 角色表那一刀）：同样这两个值，再写一份到
  //   **不会被主题层重声明**的变量名上 ⇒ ⇒ 主题层的 --color-accent 指过来时
  //   取到的就是这一份（否则主题层自己的上游中性色会盖住上面的内联值 ⇒ ⇒
  //   用户的主题色进不了 astryx 组件）。
  root.style.setProperty(
    '--shadow-accent-tone',
    `light-dark(${tones.lightTone}, ${tones.darkTone})`,
  );
  root.style.setProperty(
    '--shadow-accent-tone-fg',
    `light-dark(${tones.lightToneFg}, ${tones.darkToneFg})`,
  );
  root.style.setProperty(
    '--color-on-accent',
    `light-dark(${tones.lightToneFg}, ${tones.darkToneFg})`,
  );
  // hover/pressed 用的 muted 档（astryx 的 accent-muted 语义）
  // ⚠️ **2026-12-25（跨端 astryx 角色表那一刀）**：公式改成「**seed @ 12%**」。
  //   桌面端原先是 color-mix(tone 80%, white/black)（一端混色），移动端是
  //   seed @ alpha 0.12（一端叠色）⇒ ⇒ 两端算出来的是**两个不同的颜色** ⇒ ⇒
  //   收成同一个公式（= design-tokens.json 的 color.accent.soft）。
  root.style.setProperty(
    '--color-accent-muted',
    `rgb(${r} ${g} ${b} / 0.12)`,
  );
  // ⚠️ 同上：accent-muted 的运行时值也写一份到主题层不重声明的变量名上。
  root.style.setProperty(
    '--shadow-accent-soft',
    `rgb(${r} ${g} ${b} / 0.12)`,
  );

  // 玻璃强度：alpha 往 1 走就是「关掉玻璃」（落回实心表面）。
  const base = dark ? glassSurfaceAlpha.dark : glassSurfaceAlpha.light;
  const k = Math.min(1, Math.max(0, appearance.glassIntensity));
  const alpha = base.alpha * k + (1 - k);
  root.style.setProperty(
    '--glass-surface',
    `rgb(${base.rgb.join(' ')} / ${Math.round(alpha * 1000) / 1000})`,
  );

  // 对话框 / 面板背景覆盖
  if (appearance.surfaceOverride) {
    root.style.setProperty('--card', hslTriplet(appearance.surfaceOverride));
    root.style.setProperty('--popover', hslTriplet(appearance.surfaceOverride));
  } else {
    root.style.removeProperty('--card');
    root.style.removeProperty('--popover');
  }
}

/**
 * 把一档主题落到 DOM 上（`system` 先按系统解析）⇒ 返回实际画的那一档。
 * 整条明暗链只有这一个开关：`<html>` 上的 `.dark`。
 */
function applyTheme(theme: Theme): ResolvedTheme {
  const resolved = resolveTheme(theme);
  document.documentElement.classList.toggle('dark', resolved === 'dark');
  return resolved;
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set, get) => {
      /** 落地一次变更（DOM + store）。明暗变了，主题色的两端色调也要跟着换。 */
      const commit = (theme: Theme, appearance: Appearance) => {
        const resolved = applyTheme(theme);
        applyAppearance(appearance, resolved === 'dark');
        set({ theme, resolvedTheme: resolved, appearance });
      };

      // 「跟随系统」要**跟到底**：系统翻面（自动深色 / 用户改了系统设置）
      // 时，只有选了 `system` 的那一档跟着翻 —— 固定档是用户的明确选择，不动。
      if (hasMatchMedia()) {
        window.matchMedia(SYSTEM_DARK_QUERY).addEventListener('change', () => {
          if (get().theme === 'system') commit('system', get().appearance);
        });
      }

      return {
        theme: DEFAULT_THEME,
        resolvedTheme: resolveTheme(DEFAULT_THEME),
        appearance: DEFAULT_APPEARANCE,

        setTheme: (theme) => commit(theme, get().appearance),

        toggleTheme: () => {
          // 按**实际在画**的那一档翻 —— 跟随系统时「翻一下」= 改成与现在相反的固定档。
          const next = resolveTheme(get().theme) === 'dark' ? 'light' : 'dark';
          commit(next, get().appearance);
        },

        setAppearance: (patch) => {
          const previous = get().appearance;
          const next = { ...previous, ...patch };
          applyAppearance(next, resolveTheme(get().theme) === 'dark');
          set({ appearance: next });

          // 主题色变了 → 让影子记住它（海马体 `dimension=Agent`）。
          // 写失败不是致命错误：本地值已经是权威的那一份，下次连上再同步。
          if (next.accentSeed !== previous.accentSeed) {
            void rememberAccent(next.accentSeed).catch(() => {
              /* 海马体够不到 —— 下次连上时再补写 */
            });
          }
        },

        hydrateFromMemory: async () => {
          const seed = await recallAccent().catch(() => null);
          if (seed && seed !== get().appearance.accentSeed) {
            commit(get().theme, { ...get().appearance, accentSeed: seed });
          }
        },
      };
    },
    {
      name: THEME_STORAGE_KEY,
      // 只落「用户选的」—— `resolvedTheme` 是**算出来的**（系统翻面就变）⇒ 落盘即陈旧。
      partialize: (state) => ({ theme: state.theme, appearance: state.appearance }),
      // 盘上只有用户选的那一档 ⇒ 实际画的那一档**现算**
      // （上次退出时系统是深色、这次是浅色 ⇒ 存下来的那份就是错的）。
      merge: (persisted, current) => {
        const saved = persisted as Partial<ThemeState> | undefined;
        // 盘上那一档只可能来自本商店 ⇒ 出现别的字符串就是坏了 ⇒ 回当前那一档
        // （启动时当前 ＝ 默认 ⇒ 界面上亮起的也就是「跟随系统」）。
        const savedTheme = saved?.theme;
        const theme: Theme =
          savedTheme === 'dark' || savedTheme === 'light' || savedTheme === 'system'
            ? savedTheme
            : current.theme;
        return { ...current, ...saved, theme, resolvedTheme: resolveTheme(theme) };
      },
      onRehydrateStorage: () => (state) => {
        if (state) {
          document.documentElement.classList.toggle('dark', state.resolvedTheme === 'dark');
          applyAppearance(state.appearance ?? DEFAULT_APPEARANCE, state.resolvedTheme === 'dark');
        }
      },
    },
  ),
);
