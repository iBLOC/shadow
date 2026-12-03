// @vitest-environment jsdom
/**
 * 设置页的**卡片皮统一** —— 四条钉死（2026-12-04）。
 *
 * ① **只有一张皮**：设置页里每一张卡都带 `data-settings-card`（共享皮的
 *    机器可判锚点）⇒ ⇒ 「这张卡用的是哪套皮」能判，不靠看类名；
 * ② **第三套皮（手写 `rounded-lg…p-4` ＋ 内联 h3）退休了** ⇒ ⇒ 那些卡
 *    （零信任 / 后台常驻）的根节点不再带 `p-4`；
 * ③ 记忆三卡也换过来了（它们原来用的是 `components/ui` 的 `Card` 族——
 *    标题还是 `text-2xl`，与设置页其余卡差一个字号档）⇒ ⇒ 判据**钉行为**
 *    不钉皮相 ⇒ ⇒ 换皮不动行为；
 * ④ 共享卡本身：标题 / 说明 / 徽章 / footer 四个位置都真的画出来了；
 * ⑥ 视频源卡与子系统面板也换过来了 —— 前者原来用 `components/ui` 的 `Card` 族，
 *    后者原来**自带**一套手写 `rounded-lg border…` ⇒ 「设置页只有一张皮」才真的成立。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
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

const invokeState = vi.hoisted(() => ({
  stored: { enabled: false, identity_path: '', service: '' } as Record<string, unknown>,
  runtimeMode: false as boolean | null,
}));

vi.mock('../../../lib/tauriSafe', () => ({
  safeInvoke: async (cmd: string) => {
    if (cmd === 'ziti_client_get_config') return invokeState.stored;
    if (cmd === 'ziti_client_runtime_mode') return invokeState.runtimeMode;
    return undefined;
  },
  safeInvokeOrThrow: async () => ({}),
}));

vi.mock('../../../lib/backgroundRun', () => ({
  isAutostartEnabled: async (): Promise<boolean | null> => false,
  setAutostartEnabled: async (): Promise<void> => {},
}));

import { SettingsCard, SettingRow } from '../SettingsCard';
import { ZitiClientCard } from '../ZitiClientCard';
import { BackgroundRunCard } from '../BackgroundRunCard';
import { MemoryResetCard } from '../MemoryResetCard';

beforeEach(() => {
  invokeState.stored = { enabled: false, identity_path: '', service: '' };
  invokeState.runtimeMode = false;
});

/** 那张共享皮的根节点（`data-settings-card` 是它的锚点）。 */
function sharedCard(container: HTMLElement): HTMLElement {
  const el = container.querySelector('[data-settings-card]');
  if (!el) throw new Error('这张卡没有用共享皮（缺 data-settings-card）');
  return el as HTMLElement;
}

describe('设置页 —— 卡片皮统一', () => {
  it('① 零信任卡 / 后台常驻卡 / 记忆重置卡 ⇒ 都用共享皮', async () => {
    const ziti = render(<ZitiClientCard />);
    await waitFor(() => screen.getByTestId('ziti-client-enabled'));
    expect(sharedCard(ziti.container)).toBeTruthy();
    ziti.unmount();

    const bg = render(<BackgroundRunCard />);
    await waitFor(() => screen.getByTestId('background-run-enabled'));
    expect(sharedCard(bg.container)).toBeTruthy();
    bg.unmount();

    const reset = render(<MemoryResetCard />);
    expect(sharedCard(reset.container)).toBeTruthy();
    reset.unmount();
  });

  it('② 第三套皮退休了 ⇒ 根节点不再带那套手写的 p-4', async () => {
    const ziti = render(<ZitiClientCard />);
    await waitFor(() => screen.getByTestId('ziti-client-enabled'));
    const root = sharedCard(ziti.container);
    expect(root.className).not.toContain('p-4');
    // ⚠️ 共享皮的根**有**自己的锚点（钉住「共享皮」这一件事本身）。
    expect(root.getAttribute('data-settings-card')).toBe('');
    ziti.unmount();
  });

  it('③ 记忆三卡都换成了共享皮（源码形状）—— 行为由它们自己的判据负责', () => {
    for (const file of ['MemoryStorageCard.tsx', 'MemoryRetentionCard.tsx', 'MemoryResetCard.tsx']) {
      const src = readFileSync(join(ROOT, 'src/components/settings', file), 'utf8');
      expect(src).toContain("from './SettingsCard'");
      // ⚠️ `components/ui` 的 `Card` 族（第三套皮）不再被这三张卡直接使用。
      expect(src).not.toContain('CardHeader');
      expect(src).not.toContain('CardTitle');
      expect(src).not.toContain('CardDescription');
      expect(src).not.toContain('CardContent');
    }
  });

  it('④ 共享卡：标题 / 说明 / 徽章 / footer 四个位置都画出来了', () => {
    render(
      <SettingsCard
        icon={<span>i</span>}
        title="标题"
        description="说明"
        badge={<span data-testid="badge">徽章</span>}
        footer={<span data-testid="footer">页脚</span>}
      >
        <span data-testid="body">正文</span>
      </SettingsCard>,
    );
    expect(screen.getByText('标题')).toBeInTheDocument();
    expect(screen.getByText('说明')).toBeInTheDocument();
    expect(screen.getByTestId('badge')).toBeInTheDocument();
    expect(screen.getByTestId('footer')).toBeInTheDocument();
    expect(screen.getByTestId('body')).toBeInTheDocument();
  });

  it('⑤ SettingRow：左边是名，右边是控件', () => {
    render(
      <SettingsCard title="卡">
        <SettingRow label="名字" description="说明">
          <span data-testid="control">控件</span>
        </SettingRow>
      </SettingsCard>,
    );
    expect(screen.getByText('名字')).toBeInTheDocument();
    expect(screen.getByText('说明')).toBeInTheDocument();
    expect(screen.getByTestId('control')).toBeInTheDocument();
  });

  it('⑥ 视频源卡 / 子系统面板也换成了共享皮（源码形状）—— 它们原来各带一套皮', () => {
    const video = readFileSync(
      join(ROOT, 'src/components/business/VideoSourcesCard/VideoSourcesCard.tsx'),
      'utf8',
    );
    expect(video).toContain("from '../../settings/SettingsCard'");
    expect(video).not.toContain('CardHeader');
    expect(video).not.toContain('CardTitle');
    expect(video).not.toContain('CardContent');

    const subsystem = readFileSync(
      join(ROOT, 'src/components/business/SubsystemPanel/SubsystemPanel.tsx'),
      'utf8',
    );
    expect(subsystem).toContain("from '../../settings/SettingsCard'");
    // ⚠️ 它原来**自带**一套手写皮（`rounded-lg border border-border bg-card`）⇒ 不许再出现。
    expect(subsystem).not.toContain('rounded-lg border border-border bg-card');

    // ⚠️ 智能体四组的**可折叠容器**原来也自带一套皮 ⇒ 同样不许再出现。
    const page = readFileSync(join(ROOT, 'src/pages/SettingsPage.tsx'), 'utf8');
    expect(page).not.toContain('overflow-hidden rounded-lg border border-border bg-card');
  });
});
