import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const desktopRoot = resolve(here, '..');

/**
 * astryx 跨端基准片 —— 桌面端渲染面的**独立**构建配置。
 *
 * 为什么单独一份：这一页不接后端、不进正式路由，只是把主题层渲染成一张图
 * ⇒ ⇒ 不能挂在应用的主构建上（那会把整包拖进来）。
 * 它用的是**同一份**主题对象与同一份令牌投影（见 main.tsx 的注释）。
 */
export default defineConfig({
  root: desktopRoot,
  plugins: [react()],
  base: './',
  build: {
    // ⚠️ 目录名取 **dist**（不是 dist-desktop）⇒ ⇒ 命中仓根 .gitignore 的
    //    `dist/` ⇒ ⇒ 构建产物**不入库**（读数入库，产物不入库）。
    outDir: resolve(desktopRoot, '..', 'astryx-parity', 'dist'),
    emptyOutDir: true,
    rollupOptions: {
      input: { parity: resolve(here, 'index.html') },
    },
  },
});
