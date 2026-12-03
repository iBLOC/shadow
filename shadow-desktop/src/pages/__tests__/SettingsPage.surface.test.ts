/**
 * 设置页的**表面形状** —— 三条钉死（2026-12-04）。
 *
 * ## 为什么是「读源码」而不是「渲染」
 *
 * 这一刀的失败形态是「**多了 / 留着**」：
 *   · 页头那两颗**死按钮**（没有 onClick ⇒ 点了什么都没发生）；
 *   · 与 `/models`、`/providers` **重复**的 models 分区；
 *   · 第三套卡片皮（手写的 `rounded-lg border…p-4` ＋ 内联 h3）。
 *
 * ⇒ ⇒ 渲染测不出来（渲染只说「现在没长」）⇒ ⇒ 只有**形状**钉得住
 * （与父仓那一族闸同一口径）。
 *
 * ⚠️ 这份断言**只钉形状**，不钉行为 ⇒ ⇒ 行为由各自的判据（卡片/发现页）负责。
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/**
 * 仓根 —— 从 **cwd 往上找**（vitest 的 `import.meta.url` 在这个环境里
 * **不是** file: URL ⇒ ⇒ 不能拿它换算路径）。
 */
function findRoot(): string {
  let dir = process.cwd();
  for (let i = 0; i < 6; i++) {
    if (existsSync(join(dir, 'src', 'pages', 'SettingsPage.tsx'))) return dir;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return process.cwd();
}

const ROOT = findRoot();
const page = readFileSync(join(ROOT, 'src/pages/SettingsPage.tsx'), 'utf8');

describe('设置页 —— 死按钮与重复分区都摘掉了', () => {
  it('页头那两颗死按钮（重置全部 / 保存更改）不在了', () => {
    // ⚠️ 「重置全部」那颗：没有 onClick ⇒ 点了什么都没发生。
    expect(page).not.toContain('settings.resetAll');
    // 「保存更改」那颗：同样没有 onClick（设置页里每张卡各自保存）。
    expect(page).not.toContain('settings.saveChanges');
  });

  it('「重置所有设置」那颗死按钮（危险区）不在了', () => {
    expect(page).not.toContain('settings.resetAllSettings');
    expect(page).not.toContain('settings.dangerZone');
  });

  it('重复的 models 分区不在了（模型/供应商另有独立页）', () => {
    expect(page).not.toContain("id: 'models'");
    expect(page).not.toContain('settings.section.models');
    expect(page).not.toContain('ModelsSection');
  });

  it('卡片只剩一张皮：第三套皮（手写 rounded-lg…p-4）不再出现在设置页里', () => {
    expect(page).not.toContain('rounded-lg border border-border bg-card p-4');
    expect(page).toContain("from '../components/settings/SettingsCard'");
  });
});
