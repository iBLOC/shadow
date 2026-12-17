// @vitest-environment jsdom
/**
 * `AppInitializer` —— **两道门**：①「有没有配好模型」②「大脑就绪」。
 *
 * ## 为什么要有这个文件
 *
 * ①「有没有配好模型」这一发判定**决定用户会不会被踢回设置向导**，而它的输入有两半：
 *
 * * **云**（`/models/providers`）⇒ 在**脑面**上 ⇒ 大脑正把它放到
 *   **admin 门**后面 ⇒ **没配 token ⇒ 401** ⇒ 而 **web 部署没有 sidecar
 *   ⇒ 没有 admin token ⇒ 「问不到」是常态**；
 * * **本地**（`/v1/models`）⇒ 在 **neuron 面**上 ⇒ **不在脑面**。
 *
 * ⚠️⚠️ 以前这两处都打**脑面** ⇒ ⇒ 恒 404 ⇒ ⇒ 「配没配好」**完全**取决于
 * 云那半 ⇒ ⇒ 而云那半一 401 ⇒ ⇒ **必然**把用户踢回向导 ⇒ ⇒
 * **用户明明配好了，却被说成「没配模型」** —— 那是「失败长得像成功」。
 *
 * ## ⚠️⚠️ **这一刀改了这扇门 ⇒ ⇒ 判据也跟着改**
 *
 * 旧门：`BRAIN_READY_TIMEOUT_MS = 10_000` ＋ 「到点就放行」。
 * ⇒ ⇒ **那是个假承诺** ⇒ ⇒ 实测：探活挂住时那个上界**根本轮不到检查**
 * ⇒ ⇒ 脑若真起不来 ⇒ ⇒ 门**永远转圈**（用户被锁死）。
 *
 * ⇒ ⇒ 现在这扇门：**每一跳探活自带上界**（挂住只算「这一跳没问着」）
 * ⇒ ⇒ **没有自动放行**（用户逐字要的是「**直到大脑启动**」）
 * ⇒ ⇒ **有权威失败信号就画「起不来」**（脑面 conflict/failed ＋ 系统原话）
 * ⇒ ⇒ **过了逃生窗口给一个「不等了，进入」**（用户**自己**决定）。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';

const navigateMock = vi.fn();

// ⚠️ `vi.mock` 会被 vitest **提升**到 import 之前 ⇒ 下面 import 组件时
// 拿到的就是这些替身。
vi.mock('react-router-dom', () => ({
  useNavigate: () => navigateMock,
  useLocation: () => ({ pathname: '/' }),
  Outlet: () => null,
}));

// ⚠️ **形态开关**：只有这两个分支会因形态而异。
const tauri = vi.hoisted(() => ({ flag: false }));

vi.mock('../../lib/platform', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/platform')>();
  return { ...actual, isTauri: () => tauri.flag, prefrontalUrl: () => 'http://encephalon.test' };
});

// ⚠️ admin token 在 web 形态拿不到 ⇒ 免掉 @tauri-apps 的 import。
vi.mock('../../lib/adminToken', () => ({
  getAdminToken: async () => undefined,
  adminHeaders: async () => ({}),
  __resetAdminTokenCache: () => {},
}));

// ⚠️⚠️ 脑面的 base 取自 **client**（用户可配的地址）—— 这一发与
// 「列表」必须打**同一台**大脑。
vi.mock('../../lib/encephalonClient', () => ({
  encephalonClient: {
    getBaseUrl: () => 'http://encephalon.test',
    getApiKey: () => undefined,
    // ⚠️ 本地模型那发走 readHeaders()（门罩整张面）⇒ mock 缺了它
    // ⇒ TypeError 被 catch 吞掉 ⇒ 一发都没发出去 ⇒ ⇒ 断言全红。
    readHeaders: async () => ({}),
  },
}));

// ⚠️ **大脑就绪门要探活**（2026-11-23）。
//
// ⚠️⚠️ **不装替身会怎样**：真 store 的 `refreshStatus` 会去**打真的大脑**
// ⇒ ⇒ 测试环境里那叫「连不上」⇒ ⇒ 门一直挡着 ⇒ ⇒ 下面那些
// 「配没配好模型」的判据**永远等不到 child** ⇒ ⇒ 全红（而那不是缺陷，
// 是我没给替身 ⇒ ⇒ **失败长得像实现坏了**）。
vi.mock('../../stores/encephalonStore', () => ({
  useEncephalonStore: Object.assign(
    (sel: (s: unknown) => unknown) => sel({ status: 'running' }),
    {
      getState: () => ({
        status: 'running',
        error: null,
        // ⚠️ 门的探活要**地址**（用户可配的那一个）。
        connection: { baseUrl: 'http://encephalon.test', apiKey: '' },
        refreshStatus: async () => {},
      }),
    },
  ),
  useEncephalonConnected: () => true,
}));

import { AppInitializer } from '../AppInitializer';
import { STARTUP_EXIT_MS } from '../StartupScreen';

type Reply = { status: number; body?: unknown; throws?: string };

/**
 * **大脑探活**的形态 —— 门的第一发（⇒ ⇒ **不是**模型那几发）。
 *
 * ⚠️ 为什么单独一档 —— 以前「大脑没起」是用「第一发 fetch 抛错」来演的
 * ⇒ ⇒ 现在第一发是**大脑探活** ⇒ ⇒ 那个替身会**顺带**把门也关掉
 * ⇒ ⇒ 「模型那几发问不到」那一格就测不到了 ⇒ ⇒ 必须分开。
 */
const brain = vi.hoisted(() => ({
  /** 'ok' ⇒ 200；'throw' ⇒ 连接层失败；'hang' ⇒ **永远不答**。 */
  mode: 'ok' as 'ok' | 'throw' | 'hang',
  /** 'ok' 时的状态码（401 / 503 那一格用它）。 */
  status: 200,
  /** 探活发了几发。 */
  probes: 0,
}));

/**
 * 按**完整 URL**（含主机）回不同的响应。
 *
 * ⚠️⚠️ **为什么必须按主机区分**：第一版只按路径片段匹配
 * ⇒ ⇒ 「本地模型那一发打去了哪张面」**测不出来**
 * ⇒ ⇒ 断言⑤（云问不到 + 本地有模型 ⇒ 不踢）在**base 打错**时**照样绿**
 * ⇒ ⇒ 断言没有分辨力（这是反向验证当场抓到的）。
 * ⇒ ⇒ 现在：`neuron.test` 的 `/v1/models` 回 200，`encephalon.test` 的**同一条
 * 路由**回 404 —— **脑面上确实没有它**。
 */
let replies: Array<[string, Reply]> = [];

const fetchMock = vi.fn(async (input: unknown) => {
  const url = String(input);
  // ⚠️ **大脑探活**（形态决定打哪条路 ⇒ 两种都认）。
  if (url.includes('/.well-known/agent.json') || url.includes('/api/encephalon/status')) {
    brain.probes += 1;
    if (brain.mode === 'throw') throw new Error('network down');
    if (brain.mode === 'hang') return new Promise<Response>(() => {}); // 永远不答
    return {
      ok: brain.status >= 200 && brain.status < 300,
      status: brain.status,
      json: async () => ({ id: 'encephalon' }),
      text: async () => 'brain said no',
    } as unknown as Response;
  }
  const hit = replies.find(([frag]) => url.includes(frag));
  const reply = hit ? hit[1] : { status: 404, body: {} };
  if (reply.throws) throw new Error(reply.throws);
  return {
    ok: reply.status >= 200 && reply.status < 300,
    status: reply.status,
    json: async () => reply.body ?? {},
    text: async () => '',
  } as unknown as Response;
});

function renderInit() {
  return render(
    <AppInitializer>
      <div data-testid="child" />
    </AppInitializer>
  );
}

/** 等探测跑完（跑完才会把 children 放出来）。 */
async function settled() {
  await waitFor(() => expect(screen.getByTestId('child')).toBeTruthy());
}

/**
 * **假时钟下**让「探活 ⇒ 就绪 ⇒ 问模型 ⇒ 门开」这条微任务链走完。
 *
 * ⚠️ 为什么要两步 —— 第一推只走到「链开始跑」；链本身全是微任务 ⇒ ⇒ 要等
 * `act` 收尾时才冲干净 ⇒ ⇒ 门一开时挂上的那个摘除定时器落在**第一推之后**
 * ⇒ ⇒ 所以再推一步 0ms，让「已经在门开那一刻到点」的定时器也发得出去。
 * （推完假时钟 ≤ 100ms —— 离退场起点远不到 STARTUP_EXIT_MS。）
 */
async function settleGate() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(100);
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
}

beforeEach(() => {
  navigateMock.mockClear();
  fetchMock.mockClear();
  replies = [];
  brain.mode = 'ok';
  brain.status = 200;
  brain.probes = 0;
  tauri.flag = false;
  // 越过「还没走过设置向导」那一关，否则它会先去 /setup 就返回了。
  localStorage.setItem('shadow_setup_complete', '1');
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('AppInitializer —— 「有没有配好模型」', () => {
  it('① 问不到（云那半 401）⇒ **不**把用户踢回 /onboarding', async () => {
    // ⚠️ 这就是**门一上之后 web 部署的常态**：没有 admin token ⇒ 401。
    replies = [
      ['http://encephalon.test/models/providers', { status: 401 }],
      ['http://encephalon.test/v1/models', { status: 404 }],
    ];
    renderInit();
    await settled();
    expect(navigateMock).not.toHaveBeenCalledWith('/onboarding', { replace: true });
  });

  it('①b 大脑那几发问不到（fetch 直接抛）⇒ 也是「问不到」⇒ **不**踢', async () => {
    replies = [
      ['http://encephalon.test/models/providers', { status: 0, throws: 'network down' }],
      ['http://encephalon.test/v1/models', { status: 404 }],
    ];
    renderInit();
    await settled();
    expect(navigateMock).not.toHaveBeenCalledWith('/onboarding', { replace: true });
  });

  // ⚠️⚠️ 2026-12-13（用户定）：**首启初始化流程去掉** ⇒ ⇒ 「确认没配模型」
  // **不再**把用户踢去 `/onboarding` ⇒ ⇒ **首启即可用**（模型没配 ⇒ ⇒
  // 对话如实说「没模型可用」，而不是先弹一个向导）。
  // ⇒ ⇒ 引导页**仍然在**（App.tsx 的路由表里）⇒ ⇒ 想配的人**自己去**。
  it('② 确认没配（云 200 且空 + 本地 200 且空）⇒ **不**踢回 /onboarding（首启初始化流程已去掉）', async () => {
    replies = [
      ['http://encephalon.test/models/providers', { status: 200, body: [] }],
      ['http://encephalon.test/v1/models', { status: 200, body: { data: [] } }],
    ];
    renderInit();
    await settled();
    expect(navigateMock).not.toHaveBeenCalledWith('/onboarding', { replace: true });
  });

  it('③ 配好了（云 200 且非空）⇒ 不踢', async () => {
    replies = [
      ['http://encephalon.test/models/providers', { status: 200, body: [{ id: 'p1' }] }],
      ['http://encephalon.test/v1/models', { status: 200, body: { data: [] } }],
    ];
    renderInit();
    await settled();
    expect(navigateMock).not.toHaveBeenCalledWith('/onboarding', { replace: true });
  });

  it('④ 本地模型那一发也打**大脑那张面**（neuron 路由挂在大脑面的根上）', async () => {
    replies = [
      ['http://encephalon.test/models/providers', { status: 401 }],
      ['http://encephalon.test/v1/models', { status: 200, body: { data: [{ available: true }] } }],
    ];
    renderInit();
    await settled();

    const urls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(urls.some((u) => u.startsWith('http://encephalon.test/v1/models'))).toBe(true);
    expect(urls.some((u) => u.startsWith('http://neuron.test'))).toBe(false);
    // ⚠️ 云那半打的是**脑面**（providers 面在大脑上）。
    expect(urls.some((u) => u.startsWith('http://encephalon.test/models/providers'))).toBe(true);
  });

  it('⑤ 云问不到、但本地有模型 ⇒ 算「配好了」⇒ 不踢', async () => {
    // ⚠️ 这一条在**修 base 之前**是做不到的：本地那发恒 404 ⇒ hasLocal 恒 false。
    replies = [
      ['http://encephalon.test/models/providers', { status: 401 }],
      ['http://encephalon.test/v1/models', { status: 200, body: { data: [{ available: true }] } }],
    ];
    renderInit();
    await settled();
    expect(navigateMock).not.toHaveBeenCalledWith('/onboarding', { replace: true });
  });
});

/**
 * **大脑就绪门**（2026-11-23 用户逐字：「大脑启动的 loading 应该覆盖每一个
 * 页面，在大脑启动前所有页面的接口请求都会报错，用户体验很差，为应用增加
 * 一个加载过程直到大脑启动」）。
 *
 * 钉六格：
 * ❶ 大脑没起来 ⇒ **页面不渲染**（⇒ 请求压根没发出去 ⇒ 不是「发了再遮住」）；
 * ❷ 大脑起来 ⇒ 放行；
 * ❸ **不再有 10 秒硬放行**（⇒ 推过 11 秒**仍然不放行**）；
 * ❹ **探活挂住 ⇒ 门不冻**（⇒ 上界到了就换下一跳 ⇒ 循环还在跳）；
 * ❺ 过了逃生窗口 ⇒ 出现「不等了，进入」（⇒ 用户**自己**决定）；
 * ❻ **「起不来」专屏**（⇒ 原话 ＋ 「重试」）与「没拿到钥匙」那一格；
 * ❼ **门一开 ⇒ 页面立刻挂载、启动画面在页面之上淡出**（⇒ 功能上一步不等动画）；
 * ❽ **系统要求「减少动效」⇒ 不演淡出，立刻摘**。
 */
describe('AppInitializer —— 大脑就绪门（盖住每一个页面）', () => {
  it('❶ 大脑没起来 ⇒ **页面不渲染** ＋ 加载文案在场', async () => {
    // ⚠️ **承重那一格** —— 页面没进 DOM ⇒ ⇒ 它的接口请求压根没发出去
    // （不是「发了再失败、再遮住」⇒ ⇒ 那还是骗人）。
    brain.mode = 'throw';
    renderInit();
    await waitFor(() => expect(brain.probes).toBeGreaterThan(0));
    expect(screen.queryByTestId('child')).toBeNull();
    expect(screen.getByText('brainStartup.starting')).toBeInTheDocument();
    // ⚠️ **等了多久写出来**（用户有权知道自己在等多久）。
    expect(screen.getByTestId('brain-waiting')).toBeTruthy();
  });

  it('❷ 大脑起来 ⇒ 放行（页面**立刻**挂载；启动画面盖在上面淡出，淡完才摘）', async () => {
    renderInit();
    await settled();
    // ⚠️ 页面一出来，启动画面**还在** —— 它是在页面之上淡出去的，
    // 不是「啪」地消失（退场层的形状见 ❼）。
    expect(screen.getByText('brainStartup.starting')).toBeTruthy();
    await waitFor(() => expect(screen.queryByText('brainStartup.starting')).toBeNull());
  });

  it('❼ 门一开 ⇒ 页面立刻挂载（请求不等动画），启动画面盖在上面退场 ⇒ 演完那一下才摘', async () => {
    vi.useFakeTimers();

    renderInit();
    await settleGate();
    // ⚠️ **承重** —— 页面已经在 DOM 里（功能上一步没等），而启动画面还在。
    expect(screen.getByTestId('child')).toBeTruthy();
    const splash = screen.getByText('brainStartup.starting').closest('.startup');
    expect(splash).toHaveAttribute('data-leaving');
    expect(splash).toHaveClass('fixed', 'inset-0', 'z-50', 'pointer-events-none');
    expect(splash).toHaveAttribute('aria-hidden', 'true');
    // 退场中不画按钮（这一层已经不接事件了）。
    expect(screen.queryByTestId('brain-skip')).toBeNull();

    // 淡出没演完 ⇒ ⇒ 还在（settle 之后假时钟离退场起点不足 200ms ＜ 320ms）。
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    expect(screen.getByText('brainStartup.starting')).toBeTruthy();

    // 演完 ⇒ ⇒ 摘掉；页面一直都在。
    await act(async () => {
      await vi.advanceTimersByTimeAsync(STARTUP_EXIT_MS);
    });
    expect(screen.queryByText('brainStartup.starting')).toBeNull();
    expect(document.querySelector('.startup')).toBeNull();
    expect(screen.getByTestId('child')).toBeTruthy();
    vi.useRealTimers();
  });

  it('❽ 系统要求「减少动效」⇒ 门一开启动画面**立刻**摘（不演淡出）', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('prefers-reduced-motion: reduce'),
      media: query,
    }));

    renderInit();
    await settleGate();
    // ⚠️ 与 ❼ 同一个时刻：那边启动画面**还在**淡出 ⇒ ⇒ 这边必须已经摘了。
    expect(screen.getByTestId('child')).toBeTruthy();
    expect(screen.queryByText('brainStartup.starting')).toBeNull();
    expect(document.querySelector('.startup')).toBeNull();
    vi.useRealTimers();
  });

  it('❸ **没有 10 秒硬放行**了 ⇒ ⇒ 推过 11 秒**仍然不放行**', async () => {
    vi.useFakeTimers();
    brain.mode = 'throw';

    renderInit();
    expect(screen.queryByTestId('child')).toBeNull();

    // ⚠️ 旧门在这一格**会放行**（`deadline = now + 10_000`）⇒ ⇒
    // 这一条现在必须**红** ⇒ ⇒ 它就是「假承诺」的那道判据。
    await act(async () => {
      await vi.advanceTimersByTimeAsync(11_000);
    });

    expect(screen.queryByTestId('child')).toBeNull();
    // ⚠️ **重试过**（不是只探一次就判死）⇒ ⇒ 「首探落空」那一格钉住了。
    expect(brain.probes).toBeGreaterThan(1);
    vi.useRealTimers();
  });

  it('❹ **探活挂住 ⇒ 门不冻**（上界到了就换下一跳）', async () => {
    vi.useFakeTimers();
    brain.mode = 'hang'; // 永远不答

    renderInit();
    await act(async () => {
      // ⚠️ 探活上界是 3 秒 ⇒ ⇒ 推过 4 秒 ⇒ ⇒ **第一跳**就该被判成 timeout
      // ⇒ ⇒ 而门必须**继续跳**（第二跳已经发出去了）。
      await vi.advanceTimersByTimeAsync(4_000);
    });

    expect(brain.probes).toBeGreaterThan(1);
    // ⚠️ 挂住**不许**变成放行（那才是「失败长得像成功」）。
    expect(screen.queryByTestId('child')).toBeNull();
    vi.useRealTimers();
  });

  it('❺ 过了逃生窗口 ⇒ 出现「不等了，进入」⇒ ⇒ 用户点了才放行', async () => {
    vi.useFakeTimers();
    brain.mode = 'throw';

    renderInit();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(31_000);
    });

    const skip = screen.getByTestId('brain-skip');
    expect(skip).toBeTruthy();
    expect(screen.queryByTestId('child')).toBeNull();

    await act(async () => {
      skip.click();
    });
    // ⚠️ **不用 `waitFor`** —— 假定时器下它不自己走 ⇒ ⇒ 会挂到超时
    // ⇒ ⇒ 显式推一下时钟，再直接断言。
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    expect(screen.getByTestId('child')).toBeTruthy();
    vi.useRealTimers();
  });

  it('❻ 服务端答了 5xx ⇒ ⇒ 「起不来」专屏 ＋ 原话 ＋ 「重试」', async () => {
    vi.useFakeTimers();
    brain.status = 503;

    renderInit();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });

    expect(screen.getByText('brainStartup.failed')).toBeInTheDocument();
    // ⚠️ **原话** —— 不许换成一句自己编的文案。
    expect(screen.getByTestId('brain-failure-message').textContent).toContain('503');
    // ⚠️ 「起不来」是**终态** ⇒ ⇒ 不许自己一直重探。
    const probesAtFailure = brain.probes;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    expect(brain.probes).toBe(probesAtFailure);

    // ⚠️ 「重试」⇒ ⇒ **再探一次**（用户拿主意才再来一次）。
    await act(async () => {
      screen.getByTestId('brain-retry').click();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    expect(brain.probes).toBeGreaterThan(probesAtFailure);
    vi.useRealTimers();
  });

  it('❻b 401 ⇒ ⇒ 「没拿到钥匙」那一格（**不是**「起不来」）', async () => {
    vi.useFakeTimers();
    brain.status = 401;

    renderInit();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });

    expect(screen.getByText('brainStartup.unauthorized')).toBeInTheDocument();
    expect(screen.queryByText('brainStartup.failed')).toBeNull();
    expect(screen.getByTestId('brain-failure-message').textContent).toContain('401');
    vi.useRealTimers();
  });
});
