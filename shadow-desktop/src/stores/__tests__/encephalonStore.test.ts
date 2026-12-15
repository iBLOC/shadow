import { beforeEach, describe, expect, it, vi, afterEach } from 'vitest';

// ⚠️⚠️ **全局替换的还原**（2026-11-09 真机实测加的）
//   vitest 默认 unstubGlobals: false ⇒ ⇒ **本文件 stub 出去的东西不会自动还原**
//   ⇒ ⇒ 在**单 worker**下它会**泄漏给同一 worker 的后续文件**（探针实测 leaked=true）
//   ⇒ ⇒ 后面那个文件可能拿到**上一个文件的 mock** ⇒ ⇒ 失败长得像成功。
//   ⇒ ⇒ 装在 beforeEach（每个测试都有一份新的）＋ 还原在 afterEach（不外泄）。
beforeEach(() => {
  // 每个测试前重装（afterEach 清过 ⇒ ⇒ 这里补回来）
  vi.stubGlobal('fetch', mockFetch);
});
afterEach(() => {
  // 还原 ⇒ ⇒ 不泄漏给同 worker 的后续文件
  vi.unstubAllGlobals();
});


/**
 * 大脑连接配置的行为测试 —— 钉的是**「改了要生效」**这条语义。
 *
 * ## 为什么要有这个
 *
 * 2026-10-31 的对齐审计撞出两个**静默**失效（A11）：
 *
 * 1. `setApiKey` 只改了 store、**没同步给 client** ⇒ client 永远拿不到 key
 *    ⇒ 所有走 `encephalonClient.request()` 的请求都不带 `X-Shadow-Key`
 *    ⇒ 大脑一旦开了 `shadow.api_key`（非开发模式），客户端**全量 401**；
 * 2. `persist` 只把 `connection` 灌回 store、**不会**推给 client
 *    ⇒ 用户改完大脑地址，**重启 App 后又打回默认地址** ——
 *    而 store 里看着是对的（最迷惑的那种坏法）。
 *
 * 两条都不会让任何现有测试变红 —— 因为**没有测试断言过「client 拿到了配置」**。
 * 这个文件就是来钉它的。
 */

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

// 只 mock 我们要断言的那几个方法；其余走真实实现。
const setBaseUrlSpy = vi.fn();
const setApiKeySpy = vi.fn();

vi.mock('../../lib/encephalonClient', () => ({
  encephalonClient: {
    setBaseUrl: setBaseUrlSpy,
    setApiKey: setApiKeySpy,
    getBaseUrl: () => 'http://127.0.0.1:60080',
    getApiKey: () => undefined,
  },
}));

vi.mock('../../lib/platform', () => ({
  prefrontalUrl: () => 'http://127.0.0.1:60080',
}));

// ⚠️ store 模块在 import 时就会读 localStorage —— 必须在 mock 之后 import。
const { useEncephalonStore } = await import('../encephalonStore');

describe('encephalonStore —— 端脑连接配置', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // ⚠️ `userConfigured` 是**新加的一格**（2026-12-10 随机端口那一刀）：
    // ⇒ ⇒ 旧默认（60080）不是用户配的 ⇒ ⇒ ⇒ false。
    useEncephalonStore.setState({
      connection: { baseUrl: 'http://127.0.0.1:60080', apiKey: '', userConfigured: false },
    });
  });

  it('改了端脑地址 ⇒ 立刻同步给 client（不然请求还打老地址）', () => {
    useEncephalonStore.getState().setBaseUrl('http://192.168.1.50:7777');

    expect(setBaseUrlSpy).toHaveBeenCalledWith('http://192.168.1.50:7777');
    expect(useEncephalonStore.getState().connection.baseUrl).toBe(
      'http://192.168.1.50:7777',
    );
  });

  it('设了 shadow key ⇒ 同步给 client（不然端脑一开鉴权就全量 401）', () => {
    useEncephalonStore.getState().setApiKey('secret-key');

    expect(setApiKeySpy).toHaveBeenCalledWith('secret-key');
    expect(useEncephalonStore.getState().connection.apiKey).toBe('secret-key');
  });

  it('清空 shadow key ⇒ 也同步（空串要落成「不带 header」，而不是留着旧 key）', () => {
    useEncephalonStore.getState().setApiKey('secret-key');
    setApiKeySpy.mockClear();

    useEncephalonStore.getState().setApiKey('');

    expect(setApiKeySpy).toHaveBeenCalledWith('');
  });

  it('恢复持久化状态时 ⇒ 把 baseUrl 与 apiKey 都推给 client（重启后仍生效）', async () => {
    // 直接调用 persist 的恢复钩子，模拟「重启 App 后 hydrate」那一刻。
    const options = (
      useEncephalonStore as unknown as {
        persist: {
          getOptions: () => {
            onRehydrateStorage?: () => (state?: unknown) => void;
          };
        };
      }
    ).persist.getOptions();

    expect(typeof options.onRehydrateStorage).toBe('function');

    setBaseUrlSpy.mockClear();
    setApiKeySpy.mockClear();

    options.onRehydrateStorage!()({
      connection: {
        baseUrl: 'http://10.0.0.9:9000',
        apiKey: 'restored-key',
        // ⚠️ 用户配的 ⇒ ⇒ 不能被任何默认值盖掉。
        userConfigured: true,
      },
    });

    expect(setBaseUrlSpy).toHaveBeenCalledWith('http://10.0.0.9:9000');
    expect(setApiKeySpy).toHaveBeenCalledWith('restored-key');
  });

  it('恢复时状态为空（首次启动）⇒ 不炸，也不乱推', () => {
    const options = (
      useEncephalonStore as unknown as {
        persist: {
          getOptions: () => {
            onRehydrateStorage?: () => (state?: unknown) => void;
          };
        };
      }
    ).persist.getOptions();

    setBaseUrlSpy.mockClear();
    setApiKeySpy.mockClear();

    expect(() => options.onRehydrateStorage!()(undefined)).not.toThrow();
    expect(setBaseUrlSpy).not.toHaveBeenCalled();
    expect(setApiKeySpy).not.toHaveBeenCalled();
  });

  // ⚠️⚠️ 下面这三条钉的是**持久化语义**（2026-12-10 随机端口那一刀）
  //   ⇒ ⇒ 端口**每次启动都不一样** ⇒ ⇒ 落盘就成了一具**尸体**
  //   ⇒ ⇒ ⇒ 复原时连的是**没人听的旧口**⇒ ⇒ **失败长得像成功**。

  it('运行时实际端口 ⇒ ⇒ **不落盘**（只有用户配的地址才落盘）', () => {
    const options = (
      useEncephalonStore as unknown as {
        persist: {
          getOptions: () => {
            partialize?: (state: unknown) => unknown;
          };
        };
      }
    ).persist.getOptions();

    expect(typeof options.partialize).toBe('function');

    useEncephalonStore.setState({
      connection: { baseUrl: 'http://127.0.0.1:54321', apiKey: '', userConfigured: false },
    });
    const persisted = options.partialize!(useEncephalonStore.getState()) as {
      connection: { baseUrl: string; userConfigured: boolean };
    };

    // ⚠️ **端口 0 那一格**：不是用户配的 ⇒ ⇒ 地址**必须**是空的
    expect(persisted.connection.baseUrl).toBe('');
    expect(persisted.connection.userConfigured).toBe(false);

    useEncephalonStore.setState({
      connection: { baseUrl: 'http://192.168.1.50:7777', apiKey: '', userConfigured: true },
    });
    const persisted2 = options.partialize!(useEncephalonStore.getState()) as {
      connection: { baseUrl: string; userConfigured: boolean };
    };
    // ⚠️ 用户配的 ⇒ ⇒ **必须**落盘（用户配置不许被丢掉）
    expect(persisted2.connection.baseUrl).toBe('http://192.168.1.50:7777');
    expect(persisted2.connection.userConfigured).toBe(true);
  });

  it('迁移：旧持久化里的写死 60080 ⇒ ⇒ 认成**不是**用户配的 ⇒ ⇒ 地址一并清空', () => {
    const options = (
      useEncephalonStore as unknown as {
        persist: {
          getOptions: () => {
            migrate?: (persisted: unknown, version: number) => unknown;
          };
        };
      }
    ).persist.getOptions();

    expect(typeof options.migrate).toBe('function');

    const migrated = options.migrate!(
      { connection: { baseUrl: 'http://127.0.0.1:60080', apiKey: 'k' } },
      1,
    ) as { connection: { baseUrl: string; apiKey: string; userConfigured: boolean } };

    expect(migrated.connection.userConfigured).toBe(false);
    // ⚠️ **旧端口不许留着** ⇒ ⇒ 连的是**没人听的旧口**
    expect(migrated.connection.baseUrl).toBe('');
    expect(migrated.connection.apiKey).toBe('k');
  });

  it('迁移：用户自己配的地址 ⇒ ⇒ **保留**（不许被迁移丢掉）', () => {
    const options = (
      useEncephalonStore as unknown as {
        persist: {
          getOptions: () => {
            migrate?: (persisted: unknown, version: number) => unknown;
          };
        };
      }
    ).persist.getOptions();

    const migrated = options.migrate!(
      { connection: { baseUrl: 'http://192.168.1.50:7777', apiKey: '' } },
      1,
    ) as { connection: { baseUrl: string; userConfigured: boolean } };

    expect(migrated.connection.userConfigured).toBe(true);
    expect(migrated.connection.baseUrl).toBe('http://192.168.1.50:7777');
  });

  it('setRuntimeBaseUrl：写进 store ⇒ ⇒ 用户配过 ⇒ ⇒ **不动**', () => {
    useEncephalonStore.getState().setRuntimeBaseUrl('http://127.0.0.1:54321');
    expect(useEncephalonStore.getState().connection.baseUrl).toBe('http://127.0.0.1:54321');

    useEncephalonStore.getState().setBaseUrl('http://192.168.1.50:7777');
    useEncephalonStore.getState().setRuntimeBaseUrl('http://127.0.0.1:99999');
    // ⚠️ **用户配的永远赢** ⇒ ⇒ 运行时端口不许盖掉它
    expect(useEncephalonStore.getState().connection.baseUrl).toBe('http://192.168.1.50:7777');
  });

  it('setRuntimeBaseUrl：端口 0 ⇒ ⇒ **不动**（那是「还没绑上」）', () => {
    useEncephalonStore.getState().setRuntimeBaseUrl('http://127.0.0.1:0');
    expect(useEncephalonStore.getState().connection.baseUrl).not.toBe('http://127.0.0.1:0');
  });

  it('持久化版本是 3（旧默认族被洗白那一刀）', () => {
    const options = (
      useEncephalonStore as unknown as {
        persist: {
          getOptions: () => {
            version?: number;
          };
        };
      }
    ).persist.getOptions();

    expect(options.version).toBe(3);
  });

  it('迁移：v2 持久化里的旧默认族（localhost 那种拼法）＋ userConfigured:true ⇒ ⇒ 重算 ⇒ ⇒ 地址清空', () => {
    const options = (
      useEncephalonStore as unknown as {
        persist: {
          getOptions: () => {
            migrate?: (persisted: unknown, version: number) => unknown;
          };
        };
      }
    ).persist.getOptions();

    const migrated = options.migrate!(
      {
        connection: {
          baseUrl: 'http://localhost:60080',
          apiKey: 'k',
          userConfigured: true,
        },
      },
      2,
    ) as { connection: { baseUrl: string; apiKey: string; userConfigured: boolean } };

    // ⚠️ **旧默认族 ⇒ ⇒ 不是用户配的** ⇒ ⇒ 地址一并清空 ⇒ ⇒ 运行时端口接管
    expect(migrated.connection.userConfigured).toBe(false);
    expect(migrated.connection.baseUrl).toBe('');
    expect(migrated.connection.apiKey).toBe('k');
  });

  it('迁移：v2 持久化里用户**真的**配过的地址 ⇒ ⇒ **保留**（不许被重算丢掉）', () => {
    const options = (
      useEncephalonStore as unknown as {
        persist: {
          getOptions: () => {
            migrate?: (persisted: unknown, version: number) => unknown;
          };
        };
      }
    ).persist.getOptions();

    const migrated = options.migrate!(
      {
        connection: {
          baseUrl: 'http://192.168.1.50:7777',
          apiKey: '',
          userConfigured: true,
        },
      },
      2,
    ) as { connection: { baseUrl: string; userConfigured: boolean } };

    expect(migrated.connection.userConfigured).toBe(true);
    expect(migrated.connection.baseUrl).toBe('http://192.168.1.50:7777');
  });

  it('setRuntimeBaseUrl：持久化里的旧默认族被洗白成 userConfigured:true ⇒ ⇒ 运行时端口**接管**', () => {
    useEncephalonStore.setState({
      connection: { baseUrl: 'http://localhost:60080', apiKey: '', userConfigured: true },
    });

    useEncephalonStore.getState().setRuntimeBaseUrl('http://127.0.0.1:54321');

    // ⚠️ **旧默认族不是用户配的** ⇒ ⇒ 运行时端口**必须**接管
    expect(useEncephalonStore.getState().connection.baseUrl).toBe('http://127.0.0.1:54321');
    expect(useEncephalonStore.getState().connection.userConfigured).toBe(false);
  });

  it('setRuntimeBaseUrl：用户**真的**配过的地址 ⇒ ⇒ **仍然不动**（用户配的永远赢）', () => {
    useEncephalonStore.setState({
      connection: { baseUrl: 'http://192.168.1.50:7777', apiKey: '', userConfigured: true },
    });

    useEncephalonStore.getState().setRuntimeBaseUrl('http://127.0.0.1:54321');

    expect(useEncephalonStore.getState().connection.baseUrl).toBe('http://192.168.1.50:7777');
  });
});
