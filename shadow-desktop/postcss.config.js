export default {
  plugins: {
    // ⚠️ **tailwind v4 起 PostCSS 插件换包名** —— v3 的 `tailwindcss` 入口在
    // v4 里**不再是 PostCSS 插件**（v4 默认走 `@tailwindcss/vite` 或
    // `@tailwindcss/postcss`）⇒ ⇒ 沿用旧名字会**静默不生效**
    // ⇒ ⇒ 症状是「build 绿、CSS 里一条工具类都没有」。
    '@tailwindcss/postcss': {},
    autoprefixer: {},
  },
};
