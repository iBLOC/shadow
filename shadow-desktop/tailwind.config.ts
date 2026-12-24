import type { Config } from "tailwindcss";
import animate from "tailwindcss-animate";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      colors: {
        // 注意：border / input / ring 的 CSS 变量自带 alpha
        // （暗色下是 12% 白），所以这三个**不能**用 <alpha-value> 形式 ——
        // 那会拼出 `hsl(0 0% 100% / 0.12 / 0.5)` 这种非法值，整条声明会被丢弃。
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background) / <alpha-value>)",
        foreground: "hsl(var(--foreground) / <alpha-value>)",
        primary: {
          DEFAULT: "hsl(var(--primary) / <alpha-value>)",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary) / <alpha-value>)",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive) / <alpha-value>)",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted) / <alpha-value>)",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent) / <alpha-value>)",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover) / <alpha-value>)",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card) / <alpha-value>)",
          foreground: "hsl(var(--card-foreground))",
        },
        // 主题色槽位 —— 用户可覆盖，默认中性。
        // 语义与 shadcn 的 `accent`（hover 底色）不同，别混用。
        brand: {
          DEFAULT: "hsl(var(--shadow-accent) / <alpha-value>)",
          foreground: "hsl(var(--shadow-accent-fg))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
        xl: "var(--shadow-radius-xl)",
        pill: "var(--shadow-radius-pill)",
      },
      // 全局统一光源方向（光源在左上，阴影一律朝右下）——
      // 两端叠在一起不打架的前提。数值来自 design-tokens.json。
      //
      // ⚠️⚠️ **必须覆盖全档**（2026-12-15 · 桌面端浮层阴影统一那刀）
      // ------------------------------------------------------------------
      // 以前只覆盖 sm / md / lg ⇒ ⇒ `shadow-xl` 与**裸** `shadow`
      // 会落回 Tailwind v4 内建的硬编码 rgba
      // （`0 20px 25px -5px var(--tw-shadow-color,#0000001a), …`）
      // ⇒ ⇒ 「浮层阴影走令牌」这件事**只对一半类名成立**
      // ⇒ ⇒ 而且产物 CSS 静态看是绿的（类在、声明在）⇒ ⇒ 只有读产物才逮得到。
      // 现在 DEFAULT / xl / 2xl 一并钉到 --shadow-elevation-* ⇒ ⇒
      // **任何** shadow-* 类都解析到令牌 ⇒ ⇒ 不再有「某一档偷偷漏回内建」的可能。
      // xl / 2xl 与 lg 同值：本仓抬升刻度只有三档，顶端那档就是浮层该用的那档
      // ⇒ ⇒ 不新造第四档，也不让某一档走内建。
      boxShadow: {
        DEFAULT: "var(--shadow-elevation-sm)",
        sm: "var(--shadow-elevation-sm)",
        md: "var(--shadow-elevation-md)",
        lg: "var(--shadow-elevation-lg)",
        xl: "var(--shadow-elevation-lg)",
        "2xl": "var(--shadow-elevation-lg)",
        // ⚠️⚠️ **2026-12-24（浮层阴影单一来源那一刀）：浮层档从 Tailwind 刻度里拿掉**
        //   以前这里有 overlay: "var(--shadow-overlay)" ⇒ ⇒ Tailwind 的
        //   `shadow-overlay` 工具类会把同一个令牌包成
        //   `--tw-shadow` ＋ 四道透明层（inset/ring/ring-offset）
        //   ⇒ ⇒ **同一个令牌两种计算值**（实测：菜单面 3 段、浮条 7 段）
        //   ⇒ ⇒ 浮层投影在全仓有了**两个出处** ⇒ ⇒ 每迁一次组件库就掉一处。
        //   ⇒ ⇒ 现在浮层档**只有一处出处**：styles/overlays.css ① 那条规则
        //      （取值仍是 var(--shadow-overlay)）⇒ ⇒ 工具类这一族整个撤掉。
        //   ⚠️ 想要浮层档 ⇒ ⇒ 挂 `overlay-surface` / `menu-surface` /
        //      `dialog-surface` 三个表面类之一（闸 R15 盯着这一格）。
        "2xs": "var(--shadow-elevation-sm)",
        xs: "var(--shadow-elevation-sm)",
        none: "none",
      },
      backdropBlur: {
        glass: "var(--shadow-glass-blur)",
        none: "0",
      },
      backdropSaturate: {
        glass: "var(--shadow-glass-saturation)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
      },
    },
  },
  plugins: [animate],
};

export default config;
