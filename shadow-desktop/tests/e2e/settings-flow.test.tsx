import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { SettingsPage } from '../../src/pages/SettingsPage';
// ⚠️ 拿到的是下面 `vi.mock` 出来的那个替身 —— 判据靠它改「用户当前选的档」。
import { useThemeStore } from '../../src/stores/themeStore';

const { mockSetTheme, mockRefreshStatus, mockRefreshLobes, changeLanguageMock } = vi.hoisted(() => ({
  mockSetTheme: vi.fn(),
  mockRefreshStatus: vi.fn(),
  mockRefreshLobes: vi.fn(),
  changeLanguageMock: vi.fn(),
}));

vi.mock('../../src/stores/themeStore', () => {
  const state = {
    theme: 'dark',
    setTheme: mockSetTheme,
    appearance: {
      accentSeed: '#71717A',
      glassIntensity: 1,
      surfaceOverride: null,
    },
    setAppearance: vi.fn(),
  };
  // ⚠️ **用 Object.assign 挂 getState** —— 原来给 `vi.fn(...)` 挂属性
  //   ⇒ ⇒ TS 只看得见 Mock 的调用签名 ⇒ ⇒ TS2339（getState 不存在）⇒ ⇒
  //   ⇒ Object.assign 让**形状**真实反映在类型里（不改行为）。
  const hook = Object.assign(vi.fn(() => state), { getState: vi.fn(() => state) });
  return { useThemeStore: hook };
});

vi.mock('../../src/stores/encephalonStore', () => {
  const state = {
    status: 'running',
    connection: { baseUrl: 'http://127.0.0.1:60080', apiKey: '' },
    encephalonId: 'encephalon-test',
    defaultAgent: 'temporal',
    lobes: [
      { name: 'temporal', kind: 'native', url: 'http://temporal:60080', enabled: true, skills: ['routing:prefrontal'], agent_card: { name: 'temporal', description: '', version: '0.1', url: '', metadata: { input_modalities: ['text'], output_modalities: ['text'], capabilities: [] } }, health_status: 'healthy' },
      { name: 'memory', kind: 'native', url: 'http://memory:60080', enabled: true, skills: ['memory:recall'], agent_card: { name: 'memory', description: '', version: '0.1', url: '', metadata: { input_modalities: ['text'], output_modalities: ['text'], capabilities: [] } }, health_status: 'healthy' },
    ],
    flows: [],
    lastCheck: null,
    error: null,
    supervisor: { enabled: true, restartCount: 0 },
    refreshStatus: mockRefreshStatus,
    refreshLobes: mockRefreshLobes,
    refreshFlows: vi.fn(),
    startEncephalon: vi.fn(),
    stopEncephalon: vi.fn(),
    setBaseUrl: vi.fn(),
    setApiKey: vi.fn(),
  };
  const hook = Object.assign(vi.fn((selector?: any) => selector ? selector(state) : state), {
    getState: vi.fn(() => state),
  });
  return { useEncephalonStore: hook };
});

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(() => Promise.resolve()),
}));

const mockI18n = {
  language: 'en-US',
  changeLanguage: changeLanguageMock,
};

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: mockI18n,
  }),
}));

describe('Settings Flow E2E', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    changeLanguageMock.mockClear();
    // 替身是模块级的 —— 上一条判据改过的档要摆回「深色」，别串到下一条。
    useThemeStore.getState().theme = 'dark';
  });

 const renderWithRouter = (component: React.ReactElement) => {
 return render(
 <MemoryRouter initialEntries={['/settings']}>
 <Routes>
 <Route path="/settings" element={component} />
 </Routes>
 </MemoryRouter>
 );
 };

 it('renders page header and subtitle', async () => {
 renderWithRouter(<SettingsPage />);

 await waitFor(() => {
 expect(screen.getByText('settings.title')).toBeInTheDocument();
 expect(screen.getByText('settings.subtitle')).toBeInTheDocument();
 });
 });

  it('renders encephalon status section with both lobes', async () => {
  renderWithRouter(<SettingsPage />);

  await waitFor(() => {
  expect(screen.getAllByText('temporal').length).toBeGreaterThan(0);
  expect(screen.getAllByText('memory').length).toBeGreaterThan(0);
  });
  });

  it('renders language selector with current value en-US', async () => {
    renderWithRouter(<SettingsPage />);

    const uiButton = screen.getByRole('button', { name: /settings.section.ui/i });
    fireEvent.click(uiButton);

    await waitFor(() => {
      const comboboxes = screen.getAllByRole('combobox');
      const langSelect = comboboxes.find(
        (el) => el.textContent?.includes('en-US')
      );
      expect(langSelect).toBeInTheDocument();
    });
  });

  it('calls i18n.changeLanguage when language select changed', async () => {
    renderWithRouter(<SettingsPage />);

    const uiButton = screen.getByRole('button', { name: /settings.section.ui/i });
    fireEvent.click(uiButton);

    await waitFor(() => {
      expect(screen.getByText('settings.languageLabel')).toBeInTheDocument();
    });

    const comboboxes = await screen.findAllByRole('combobox');
    const langSelect = comboboxes.find(
      (el) => el.textContent?.includes('en-US')
    ) as HTMLElement;
    fireEvent.click(langSelect);
    const zhOption = await screen.findByRole('option', { name: /zh-CN/i });
    fireEvent.click(zhOption);

    await waitFor(() => {
      expect(changeLanguageMock).toHaveBeenCalledWith('zh-CN');
    });
  });

  it('renders theme buttons (light, dark, and follow-system)', async () => {
    renderWithRouter(<SettingsPage />);

    const uiButton = screen.getByRole('button', { name: /settings.section.ui/i });
    fireEvent.click(uiButton);

    await waitFor(() => {
      expect(screen.getByText('settings.light')).toBeInTheDocument();
      expect(screen.getByText('settings.dark')).toBeInTheDocument();
      expect(screen.getByText('settings.followSystem')).toBeInTheDocument();
    });
  });

  it('calls setTheme with system when the follow-system button is clicked', async () => {
    renderWithRouter(<SettingsPage />);

    const uiButton = screen.getByRole('button', { name: /settings.section.ui/i });
    fireEvent.click(uiButton);

    await waitFor(() => {
      expect(screen.getByText('settings.themeLabel')).toBeInTheDocument();
    });

    const systemButton = await screen.findByRole('button', {
      name: /settings.followSystem/i,
    });
    fireEvent.click(systemButton);

    await waitFor(() => {
      expect(mockSetTheme).toHaveBeenCalledWith('system');
    });
  });

  it('highlights follow-system (and only it) as active when theme is system', async () => {
    useThemeStore.getState().theme = 'system';
    renderWithRouter(<SettingsPage />);

    const uiButton = screen.getByRole('button', { name: /settings.section.ui/i });
    fireEvent.click(uiButton);

    await waitFor(() => {
      expect(screen.getByText('settings.themeLabel')).toBeInTheDocument();
    });

    const buttonFor = (label: string) =>
      screen.getByText(label).closest('button') as HTMLButtonElement;
    expect(buttonFor('settings.followSystem').className).toContain('bg-primary');
    expect(buttonFor('settings.light').className).not.toContain('bg-primary');
    expect(buttonFor('settings.dark').className).not.toContain('bg-primary');
  });

  it('calls setTheme when light theme button clicked', async () => {
    renderWithRouter(<SettingsPage />);

    const uiButton = screen.getByRole('button', { name: /settings.section.ui/i });
    fireEvent.click(uiButton);

    await waitFor(() => {
      expect(screen.getByText('settings.themeLabel')).toBeInTheDocument();
    });

    const lightButton = await screen.findByRole('button', {
      name: /settings.light/i,
    });
    fireEvent.click(lightButton);

    await waitFor(() => {
      expect(mockSetTheme).toHaveBeenCalledWith('light');
    });
  });

  it('calls setTheme when dark theme button clicked', async () => {
    renderWithRouter(<SettingsPage />);

    const uiButton = screen.getByRole('button', { name: /settings.section.ui/i });
    fireEvent.click(uiButton);

    await waitFor(() => {
      expect(screen.getByText('settings.themeLabel')).toBeInTheDocument();
    });

    const darkButton = await screen.findByRole('button', {
      name: /settings.dark/i,
    });
    fireEvent.click(darkButton);

    await waitFor(() => {
      expect(mockSetTheme).toHaveBeenCalledWith('dark');
    });
  });

  it('calls encephalon refresh on mount', async () => {
    renderWithRouter(<SettingsPage />);

    await waitFor(() => {
      expect(mockRefreshStatus).toHaveBeenCalled();
      expect(mockRefreshLobes).toHaveBeenCalled();
    });
  });
});
