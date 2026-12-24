import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { MotionLibraryPage } from '../MotionLibraryPage';
import {
  deleteMotion,
  fetchMotionLibrary,
  fetchMotionLibraryRoot,
  registerMotion,
  renameMotion,
  type MotionEntry,
} from '../../lib/motionLibrary';

/**
 * 动作库管理页 —— 判据钉的是**行为**，不是长相。
 *
 * ⚠️ **五件事**（用户原话：列出／导入／删除／改名／预览）——
 *   ❶ 清单渲染（内置与用户库**分区**）
 *   ❷ 导入成功
 *   ❸ 导入失败 ⇒ ⇒ **后端的原话**透出来（不是一句「导入失败」）
 *   ❹ 删除**要确认**
 *   ❺ 改名
 *
 * ⚠️ **失败分型** —— 「本来就没有」**安静跳过**；「越界」是**安全事件**
 *    ⇒ ⇒ 界面那一行必须**按分型**取话，不许一律「操作失败」。
 *
 * ⚠️ **替身不许空转** —— 断言里必须核「替身真被调用过」
 *    （闸 R5「替身空转」抓的就是恒绿用例：装配了失败，却没人证明这条路径
 *    真的走到它）。
 */

// ⚠️ **平台判据** —— 页面里「这个构建没有动作库接口」那一格由 isTauri 决定
//    ⇒ ⇒ 这里说「是桌面端」⇒ ⇒ 导入按钮**不许**是禁用的。
vi.mock('../../lib/platform', () => ({ isTauri: () => true }));

// ⚠️ **数字人那一面** —— 帧泵与按 id 播放都不许真跑（这一族判的是管理页）。
vi.mock('../../lib/mirageAvatar', () => ({
  fetchAvatarStatus: vi.fn(async () => ({
    ok: true,
    value: { ready: false, reason: '没找到 VRM 模型文件', width: 360, height: 640, model: null },
  })),
  playAvatarMotionById: vi.fn(async () => ({ ok: true, value: true })),
  subscribeFrames: vi.fn(() => () => undefined),
  drawAvatarFrame: vi.fn(() => true),
}));

// ⚠️ **动作库那一面** —— 只换掉「调接口」那几扇门；
//    readFileBytes **留真的**（它读的是 jsdom 的 File ⇒ 要真跑一遍）。
vi.mock('../../lib/motionLibrary', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/motionLibrary')>();
  return {
    ...actual,
    fetchMotionLibrary: vi.fn(),
    fetchMotionLibraryRoot: vi.fn(),
    registerMotion: vi.fn(),
    deleteMotion: vi.fn(),
    renameMotion: vi.fn(),
  };
});

const BUILTIN = {
  id: 'greet_wave',
  displayName: '挥手',
  origin: 'builtin' as const,
  fileName: '',
  path: '',
  sizeBytes: 0,
  durationMs: 1200,
  fps: 30,
  boneCount: 3,
  keyCount: 9,
  tags: ['greet'],
  installed: true,
};

const USER = {
  id: 'u_my_wave',
  displayName: '我的挥手',
  origin: 'user' as const,
  fileName: 'wave.mirage-motion',
  path: 'C:\\motions\\u_my_wave.mirage-motion',
  sizeBytes: 456,
  durationMs: 900,
  fps: 24,
  boneCount: 5,
  keyCount: 12,
  tags: [],
  installed: true,
};

/** 一条「文件不在位」的用户动作（有人在库外把它删了）。 */
const GONE = {
  ...USER,
  id: 'u_gone',
  displayName: '没了的那条',
  installed: false,
};

const ROOT = 'C:\\Users\\me\\AppData\\Local\\mirage\\motions';

function listOf(entries: MotionEntry[]) {
  return { entries, builtinError: null, loadError: null, root: ROOT };
}

beforeEach(() => {
  vi.mocked(fetchMotionLibrary).mockResolvedValue({ ok: true, value: listOf([BUILTIN, USER]) });
  vi.mocked(fetchMotionLibraryRoot).mockResolvedValue({ ok: true, value: { root: ROOT } });
  vi.mocked(registerMotion).mockResolvedValue({ ok: true, value: USER });
  vi.mocked(deleteMotion).mockResolvedValue({ ok: true, value: true });
  vi.mocked(renameMotion).mockResolvedValue({ ok: true, value: true });
});

afterEach(() => {
  vi.restoreAllMocks();
});

/**
 * **把当前地址显示出来** —— 断言「退到哪一层」用（不许只看按钮在不在）。
 */
function LocationProbe() {
  const location = useLocation();
  return (
    <div
      data-testid="probe-location"
      data-path={location.pathname}
      data-search={location.search}
    />
  );
}

/**
 * **渲染那一页** —— 这一页**有路由**（返回键要退上一层）⇒ ⇒ 必须给路由上下文。
 *
 * ⚠️ `initialEntries` 给两条 ＋ `initialIndex=1` ⇒ ⇒ 有「上一层」；
 *    只给一条 ⇒ ⇒ `location.key === 'default'` ⇒ ⇒ **没有上一层**（深链进来）。
 */
function renderPage(opts: { entries?: string[]; index?: number } = {}) {
  const entries = opts.entries ?? ['/motion-library'];
  return render(
    <MemoryRouter initialEntries={entries} initialIndex={opts.index ?? 0}>
      <MotionLibraryPage />
      <LocationProbe />
    </MemoryRouter>,
  );
}

/** 造一个 .mirage-motion 文件（jsdom 的 File 真能被 FileReader 读）。 */
function motionFile(name = 'wave.mirage-motion', bytes = [1, 2, 3, 4]) {
  return new File([new Uint8Array(bytes)], name, { type: 'application/octet-stream' });
}

describe('动作库管理页 —— 列出／导入／删除／改名／预览', () => {
  it('❶ 清单渲染：内置与用户库分区，两条都在', async () => {
    renderPage();

    const builtin = await screen.findByTestId('motion-entry-greet_wave');
    const user = await screen.findByTestId('motion-entry-u_my_wave');
    expect(builtin).toBeInTheDocument();
    expect(user).toBeInTheDocument();
    // ⚠️ **显示名是显示名** —— 标题照后端给的那一格，不许用文件名顶替。
    expect(user).toHaveTextContent('我的挥手');
    // ⚠️ **来源要标出来** —— 用户得知道哪条是自己导入的。
    expect(screen.getByText('motionLibrary.builtin')).toBeInTheDocument();
    expect(screen.getByText('motionLibrary.user')).toBeInTheDocument();
    // ⚠️ **库根目录由 mirage 说了算** —— 界面照它显示，不自己拼。
    expect(await screen.findByTestId('motion-library-root')).toHaveTextContent(
      'mirage',
    );
  });

  it('❷ 导入成功：字节原样递过去 ＋ 清单刷新 ＋ 有回执', async () => {
    renderPage();
    await screen.findByTestId('motion-entry-u_my_wave');

    const input = screen.getByTestId('motion-import-input');
    fireEvent.change(input, { target: { files: [motionFile()] } });

    await waitFor(() => expect(registerMotion).toHaveBeenCalledTimes(1));
    const [fileName, bytes] = vi.mocked(registerMotion).mock.calls[0];
    expect(fileName).toBe('wave.mirage-motion');
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect((bytes as Uint8Array).length).toBe(4);
    // ⚠️ **导入成功也要有回执**（不是静悄悄地发生）。
    expect(await screen.findByTestId('motion-notice')).toHaveTextContent(
      'motionLibrary.imported',
    );
  });

  it('❸ 导入失败 ⇒ ⇒ **后端的原话**透出来（不许合成一句「导入失败」）', async () => {
    vi.mocked(registerMotion).mockResolvedValue({
      ok: false,
      kind: 'failed',
      reason: 'x.mirage-motion 不是合法的 .mirage-motion：魔数是 "not "，要的是 "MGMO"',
    });
    renderPage();
    await screen.findByTestId('motion-entry-u_my_wave');

    const input = screen.getByTestId('motion-import-input');
    fireEvent.change(input, { target: { files: [motionFile('bad.mirage-motion')] } });

    const reason = await screen.findByTestId('motion-failure-reason');
    expect(reason).toHaveTextContent('MGMO');
    expect(reason).not.toHaveTextContent('导入失败');
    // ⚠️ **分型也要在** —— 界面按它分派，不自己猜。
    expect(screen.getByTestId('motion-failure-code')).toHaveTextContent('failed');
    // ⚠️ **失败不许报成功** —— 没有回执条。
    expect(screen.queryByTestId('motion-notice')).not.toBeInTheDocument();
  });

  it('❹ 删除**要确认**：确认之前不许删，确认之后按 id 删', async () => {
    renderPage();
    await screen.findByTestId('motion-entry-u_my_wave');

    fireEvent.click(screen.getByTestId('motion-delete-u_my_wave'));
    expect(await screen.findByTestId('motion-delete-dialog')).toBeInTheDocument();
    // ⚠️ **确认之前不许已经删了** —— 不可逆的动作不许一点就掉。
    expect(deleteMotion).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('motion-delete-confirm'));
    await waitFor(() => expect(deleteMotion).toHaveBeenCalledTimes(1));
    expect(vi.mocked(deleteMotion).mock.calls[0][0]).toBe('u_my_wave');
  });

  it('❺ 改名：改的是**显示名**（id 不变）', async () => {
    renderPage();
    await screen.findByTestId('motion-entry-u_my_wave');

    fireEvent.click(screen.getByTestId('motion-rename-u_my_wave'));
    const input = await screen.findByTestId('motion-rename-input-u_my_wave');
    fireEvent.change(input, { target: { value: '新的挥手' } });
    fireEvent.click(screen.getByTestId('motion-rename-save-u_my_wave'));

    await waitFor(() => expect(renameMotion).toHaveBeenCalledTimes(1));
    expect(vi.mocked(renameMotion).mock.calls[0]).toEqual(['u_my_wave', '新的挥手']);
  });

  it('❻ 「本来就没有」⇒ ⇒ **安静跳过**（不弹红条）', async () => {
    vi.mocked(deleteMotion).mockResolvedValue({
      ok: false,
      kind: 'not_installed',
      reason: '动作库里没有 u_my_wave',
    });
    renderPage();
    await screen.findByTestId('motion-entry-u_my_wave');

    fireEvent.click(screen.getByTestId('motion-delete-u_my_wave'));
    fireEvent.click(await screen.findByTestId('motion-delete-confirm'));

    // ⚠️ **没有红条** —— 「本来就没有」不是失败。
    await waitFor(() =>
      expect(screen.queryByTestId('motion-failure')).not.toBeInTheDocument(),
    );
    // ⚠️ **但要有回执** —— 静悄悄地发生不行。
    expect(await screen.findByTestId('motion-notice')).toHaveTextContent(
      'motionLibrary.errorNotInstalled',
    );
  });

  it('❼ 「越界」⇒ ⇒ 当**安全事件**说（不是一句「操作失败」）', async () => {
    vi.mocked(deleteMotion).mockResolvedValue({
      ok: false,
      kind: 'out_of_scope',
      reason: 'x.mirage-motion 不在动作库目录里面',
    });
    renderPage();
    await screen.findByTestId('motion-entry-u_my_wave');

    fireEvent.click(screen.getByTestId('motion-delete-u_my_wave'));
    fireEvent.click(await screen.findByTestId('motion-delete-confirm'));

    const failure = await screen.findByTestId('motion-failure');
    expect(failure).toHaveTextContent('motionLibrary.errorOutOfScope');
    expect(screen.getByTestId('motion-failure-code')).toHaveTextContent('out_of_scope');
    // ⚠️ **后端原话照样在** —— 分型不等于把原因吞了。
    expect(screen.getByTestId('motion-failure-reason')).toHaveTextContent(
      '不在动作库目录里面',
    );
  });

  it('❽ 文件不在位 ⇒ ⇒ **标出来**，而且不许预览它', async () => {
    vi.mocked(fetchMotionLibrary).mockResolvedValue({
      ok: true,
      value: listOf([BUILTIN, USER, GONE]),
    });
    renderPage();
    await screen.findByTestId('motion-entry-u_gone');

    expect(screen.getByTestId('motion-entry-missing-u_gone')).toHaveTextContent(
      'motionLibrary.missingFile',
    );
    // ⚠️ **预览一条不在位的动作必然失败** ⇒ ⇒ 不许让用户去点。
    expect(screen.getByTestId('motion-preview-u_gone')).toBeDisabled();
    // ⚠️ **别的条目照常能预览** —— 不许连坐。
    expect(screen.getByTestId('motion-preview-greet_wave')).not.toBeDisabled();
  });

  it('⚠️ 清单读不出来 ⇒ ⇒ 说真话，**不许**装成「库是空的」', async () => {
    vi.mocked(fetchMotionLibrary).mockResolvedValue({
      ok: false,
      kind: 'unavailable',
      reason: '动作库打不开：根目录建不出来',
    });
    renderPage();

    expect(await screen.findByTestId('motion-failure-reason')).toHaveTextContent(
      '根目录建不出来',
    );
    // ⚠️ **空态不许冒出来** —— 「读不到」≠「没有」（失败长得像成功）。
    expect(screen.queryByText('motionLibrary.emptyTitle')).not.toBeInTheDocument();
  });

  it('❾ **退出口**：有上一层 ⇒ ⇒ 退回**上一层**（不是乱退、不是退不动）', async () => {
    renderPage({
      entries: ['/settings?section=digitalHuman', '/motion-library'],
      index: 1,
    });
    await screen.findByTestId('motion-entry-u_my_wave');

    // ⚠️ **退出口必须在**（打包端没有浏览器后退键 ⇒ ⇒ 页面自己给）。
    const back = screen.getByTestId('motion-library-back');
    expect(back).toBeInTheDocument();
    expect(back).toHaveTextContent('motionLibrary.back');

    fireEvent.click(back);
    await waitFor(() =>
      expect(screen.getByTestId('probe-location')).toHaveAttribute(
        'data-path',
        '/settings',
      ),
    );
    // ⚠️ **退回来还在同一节**（数字人）—— 「上一层」不许变成「服务」。
    expect(screen.getByTestId('probe-location')).toHaveAttribute(
      'data-search',
      '?section=digitalHuman',
    );
  });

  it('❿ **退出口**：没有上一层（深链进来）⇒ ⇒ **不许退不动**，去设置页·数字人', async () => {
    // ⚠️ **只有一条历史** ⇒ ⇒ `location.key === 'default'` ⇒ ⇒ 退历史退不动。
    renderPage();
    await screen.findByTestId('motion-entry-u_my_wave');

    fireEvent.click(screen.getByTestId('motion-library-back'));
    await waitFor(() =>
      expect(screen.getByTestId('probe-location')).toHaveAttribute(
        'data-path',
        '/settings',
      ),
    );
    // ⚠️ **兜底也要落在数字人那一节**（这一页的入口就在那儿）。
    expect(screen.getByTestId('probe-location')).toHaveAttribute(
      'data-search',
      '?section=digitalHuman',
    );
  });

  it('⚠️ 内置那七条读不出来 ⇒ ⇒ **报出来**（静默缺失长得像成功）', async () => {
    vi.mocked(fetchMotionLibrary).mockResolvedValue({
      ok: true,
      value: {
        ...listOf([USER]),
        builtinError: '内置动作库读不出来：资产缺了一块',
      },
    });
    renderPage();

    expect(await screen.findByTestId('motion-failure-reason')).toHaveTextContent(
      '内置动作库读不出来',
    );
  });
});
