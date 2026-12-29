// @vitest-environment node
/**
 * **OpenUI 面的挂载点** —— 判据钉的是「面挂在哪儿、什么条件下挂、提示词怎么送出去」。
 *
 * ⚠️ **为什么是源码面判据**：这一格是**接线**（哪一页、哪个分支、哪条注入）
 * ⇒ ⇒ 把它渲染出来测的成本是把整个对话页（含 store／Tauri／大脑）搬进 jsdom
 * ⇒ ⇒ 而接线错**长得像成功**（页面照常跑，只是没有面）⇒ ⇒ 源码面判据
 * 是**最便宜且最直接**的那把尺子（与 `src/__tests__/pageRouting.test.ts` 同族）。
 *
 * ⚠️ **承重在哪**：四条判据分别钉住「挂载」「分支条件」「提示词注入」「默认关」
 * ⇒ ⇒ 抽掉任何一条 ⇒ ⇒ **恰好红**。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const pageSource = readFileSync(join(here, '..', '..', '..', 'pages', 'ConversationPage.tsx'), 'utf8');

describe('OpenUI 面的挂载点', () => {
  it('对话页引入了官方渲染面与两个官方工具', () => {
    expect(pageSource).toContain("import { OpenUiSurface } from '../components/chat/OpenUiSurface';");
    expect(pageSource).toContain('looksLikeOpenUiProgram');
    expect(pageSource).toContain('openUiTurnInstruction');
  });

  it('面**只**在「这一段是 OpenUI 程序」时挂（普通回复仍是文字气泡）', () => {
    expect(pageSource).toContain('looksLikeOpenUiProgram(msg.content)');
    // ⚠ **text 档的旁路** —— 程序按原文显示（不画成面）。
    expect(pageSource).toContain('allowsProgramSurface(messageRenderTierOf(msg.id))');
    expect(pageSource).toContain('<OpenUiSurface');
    // ⚠️ **普通那条路不许被吞掉** —— 否则界面会把所有回复都当程序画。
    expect(pageSource).toContain("msg.content.trim() !== '' || !msg.a2ui_surface");
  });

  it('官方提示词随**那一轮的用户内容**发出去（AG-UI 请求面没有 system 字段）', () => {
    expect(pageSource).toContain('openUiTurnInstruction(systemPrompt)');
    // ⚠ **注入按档位** —— 只有 openui 档注入（auto／text 都不注入）。
    expect(pageSource).toContain('injectsOpenUiInstruction(turnRenderTier)');
  });

  it('模式开关**默认关**（普通对话一个字都不受影响）', () => {
    // ⚠ **默认值不在页面上写死** ⇒ ⇒ 收在 `lib/openui/renderTier` 的
    // ⇒ ⇒ `DEFAULT_RENDER_TIER` 一个常量里（翻它只改一处）。
    expect(pageSource).toContain("from '../lib/openui/renderTier'");
    expect(pageSource).toContain('selectEffectiveRenderTier');
    // ⚠️ 2026-12-27 用户逐字：主界面那枚渲染档芯片**撤了** ⇒ ⇒ 页面上
    // **不许**再有它（渲染档只在设置页里设）⇒ ⇒ 这一格钉的是「撤干净了」。
    expect(pageSource).not.toContain('data-testid="conversation-render-tier"');
    // ⚠ **页面上不许再留着那枚布尔开关** —— 那等于「页面自己另有一个默认」。
    expect(pageSource).not.toContain('openUiMode');
  });
});
