import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DESKTOP = path.resolve(__dirname, '../../../../shadow-desktop');

export default defineConfig({
  root: __dirname,
  base: '/probe-before/',
  plugins: [react()],
  resolve: { alias: { '@': path.join(DESKTOP, 'src') } },
  css: { postcss: DESKTOP },
  build: { outDir: path.join(DESKTOP, 'dist', 'probe-before'), emptyOutDir: true },
});
