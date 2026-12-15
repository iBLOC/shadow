import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 「已装机的用户」那条**全链路**判据 —— 钉的是**复原那一刻**的真实形状。
 *
 * ## 为什么不止钉 migrate 函数
 *
 * `migrate` 只是迁移函数本身 ⇒ ⇒ 钉住它**不等于**钉住「用户重启 App 后会怎样」
 * ⇒ ⇒ 而用户能不能恢复**全靠**复原那一刻 ⇒ ⇒ 所以这里造一份**真的落盘值**
 * （v2 ＋ 旧默认族 ＋ `userConfigured: true`）塞进 localStorage
 * ⇒ ⇒ 让 zustand 走**真的复原路径**（读 blob ⇒ ⇒ 版本不符 ⇒ ⇒ 迁移 ⇒ ⇒ 灌回 store
 * ⇒ ⇒ 再落盘一次）⇒ ⇒ 然后断言用户看到的那几格。
 *
 * ⚠️ **这正是 2026-12-15 真机事故的形状**：大脑面已经起来了（Rust 侧报 127.0.0.1:49307）
 * ⇒ ⇒ 而前端拿着**旧默认族**的地址 ⇒ ⇒ 每秒探一个没人听的口
 * ⇒ ⇒ 界面永远停在「正在启动大脑…」。
 */

vi.mock('../../lib/encephalonClient', () => ({
  encephalonClient: {
    setBaseUrl: vi.fn(),
    setApiKey: vi.fn(),
    getBaseUrl: () => 'http://127.0.0.1:0',
    getApiKey: () => undefined,
  },
}));

vi.mock('../../lib/platform', () => ({
  prefrontalUrl: () => 'http://127.0.0.1:0',
}));

const STORE_KEY = 'shadow-encephalon-store';

describe('已装机的用户 —— 复原那一格', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('v2 落盘值（旧默认族 ＋ userConfigured:true）⇒ ⇒ 复原后地址清空 ＋ 运行时端口接管', async () => {
    // ⚠️ **这就是「已装机用户」盘上真的那份 blob** —— 旧判据把 localhost 那一种拼法
    //   洗白成了「用户自己配的」⇒ ⇒ userConfigured 落成 true。
    const blob = {
      state: {
        connection: {
          baseUrl: 'http://localhost:60080',
          apiKey: 'k',
          userConfigured: true,
        },
      },
      version: 2,
    };
    const disk: Record<string, string> = {};
    disk[STORE_KEY] = JSON.stringify(blob);

    vi.stubGlobal('localStorage', {
      getItem: (k: string) => disk[k] ?? null,
      setItem: (k: string, v: string) => {
        disk[k] = v;
      },
      removeItem: (k: string) => {
        delete disk[k];
      },
      clear: () => {
        for (const k of Object.keys(disk)) delete disk[k];
      },
    });

    vi.resetModules();
    const { useEncephalonStore } = await import('../encephalonStore');
    // ⚠️ **等复原那一跳落地** —— localStorage 是同步存储 ⇒ ⇒ 但 zustand 仍走 promise 链
    await new Promise((resolve) => setTimeout(resolve, 0));

    const restored = useEncephalonStore.getState();
    // ⚠️ **旧默认族 ⇒ ⇒ 不是用户配的** ⇒ ⇒ 那一格被重算成 false
    expect(restored.connection.userConfigured).toBe(false);
    // ⚠️ **地址不许留着** ⇒ ⇒ 留着就是每秒探一个没人听的旧口
    expect(restored.connection.baseUrl).not.toBe('http://localhost:60080');
    // ⚠️ **key 不许丢**（用户配过的钥匙不是这一族的问题）
    expect(restored.connection.apiKey).toBe('k');

    // ⚠️ **运行时实际端口接管** —— Rust 侧 bind 成功后报上来的那个
    restored.setRuntimeBaseUrl('http://127.0.0.1:49307');
    expect(useEncephalonStore.getState().connection.baseUrl).toBe('http://127.0.0.1:49307');
    expect(useEncephalonStore.getState().connection.userConfigured).toBe(false);

    // ⚠️ **复原后落盘的那份也不许再是旧默认族** ⇒ ⇒ 下一轮启动不会回到同一个坑
    expect(disk[STORE_KEY]).not.toContain('localhost:60080');

    vi.unstubAllGlobals();
  });
});
