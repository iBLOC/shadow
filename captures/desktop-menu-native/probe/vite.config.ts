import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
/** 桌面端产品源码目录（探针渲染的是**产品接线**，不是另写一份） */
const DESKTOP = path.resolve(__dirname, '../../../shadow-desktop');

export default defineConfig({
  root: __dirname,
  // ⚠️ **base 必须带 /probe/** —— 否则产物 HTML 里是 '/assets/xxx.js'（绝对路径）
  //   ⇒ ⇒ 页面在 /probe/ 下会去找根目录的 assets ⇒ ⇒ 拿到的是**别的**chunk。
  base: '/probe/',
  plugins: [react()],
  resolve: { alias: { '@': path.join(DESKTOP, 'src') } },
  // ⚠️ Tailwind v4 的 PostCSS 插件配置在 shadow-desktop/postcss.config.js
  //   ⇒ ⇒ 这里指过去（否则「build 绿、CSS 里一条工具类都没有」）。
  css: { postcss: DESKTOP },
  build: {
    // 落在产品的 dist 下面 ⇒ ⇒ CDP 拦截（换资源不换 origin）能直接取到。
    outDir: path.join(DESKTOP, 'dist', 'probe'),
    emptyOutDir: true,
  },
});
