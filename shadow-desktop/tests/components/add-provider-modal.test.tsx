import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

import { AddProviderModal } from '../../src/components/business/AddProviderModal';

// ⚠️ **商店要换掉** —— 真 store 会去连端脑 ⇒ ⇒ 测试里那条路是噪声。
vi.mock('../../src/stores/telencephalonStore', () => ({
  useTelencephalonStore: (selector: (s: unknown) => unknown) =>
    selector({ connection: { baseUrl: 'http://127.0.0.1:60080' } }),
}));

const BRAIN = 'http://127.0.0.1:60080';

type FetchCall = [string, RequestInit | undefined];

const fetchMock = vi.fn();

/** 「加一个供应商」那一条写请求（**别把拉模型那条算进来**）。 */
function addCalls(): FetchCall[] {
  return fetchMock.mock.calls.filter(
    ([url, init]) =>
      String(url).endsWith('/models/providers') && (init as RequestInit)?.method === 'POST',
  );
}

function jsonResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

function renderModal() {
  return render(
    <AddProviderModal
      isOpen
      onClose={() => {}}
      providerTypes={[{ id: 'openai', name: 'OpenAI', color: '#10a37f' }]}
      defaultApiBase={{ openai: `${BRAIN}/v1` }}
    />,
  );
}

describe('AddProviderModal —— 「添加」按钮的连点（2026-12-03）', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    // ⚠️ **默认回 201**（成功那一路）⇒ ⇒ 每条用例只管自己关心的那次调用。
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).includes('/fetch-models')) {
        return jsonResponse(200, { count: 0 });
      }
      return jsonResponse(201, { id: 'prov-new' });
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    // ⚠️ **还原** —— 不还原 ⇒ ⇒ 泄漏给同 worker 的后续文件 ⇒ ⇒ 失败长得像成功。
    vi.unstubAllGlobals();
  });

  /** 填好「名字」与「API Key」（地址由 defaultApiBase 给好了）。 */
  function fillForm() {
    fireEvent.change(screen.getByPlaceholderText('OpenAI'), {
      target: { value: 'OpenAI' },
    });
    fireEvent.change(screen.getByPlaceholderText('sk-...'), {
      target: { value: 'sk-one-key' },
    });
  }

  it('⚠️ 连点两下 ⇒ 只发一次「加供应商」请求', async () => {
    // ⚠️⚠️ **把请求卡住** —— 第一版这条判据是**假绿**：第一次点击后
    // ⇒ ⇒ 弹窗就关掉了 ⇒ ⇒ 第二次点击**根本没落在按钮上** ⇒ ⇒ 绿得
    // ⇒ ⇒ 没有意义。⇒ ⇒ 现在把回包卡住 ⇒ ⇒ 弹窗一直开着 ⇒ ⇒ 两次
    // ⇒ ⇒ 点击落在**同一个在飞的窗口**里 ⇒ ⇒ 那才是「连点」的真实形状。
    let release: (() => void) | null = null;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).includes('/fetch-models')) {
        return jsonResponse(200, { count: 0 });
      }
      await held;
      return jsonResponse(201, { id: 'prov-new' });
    });

    renderModal();
    fillForm();

    const addButton = screen.getByRole('button', { name: /common\.add/i });
    fireEvent.click(addButton);
    fireEvent.click(addButton);

    await waitFor(() => {
      expect(addCalls().length).toBeGreaterThan(0);
    });
    expect(
      addCalls().length,
      1,
      '连点两下 ⇒ 大脑只该收到一次（两次 = 落了两条重复的供应商）',
    );

    release?.();
  });

  it('✅ 提交中 ⇒ 「添加」按钮被禁用（点不动）', async () => {
    // ⚠️ **把请求卡住** ⇒ ⇒ 提交中的那一格看得见。
    let release: (() => void) | null = null;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).includes('/fetch-models')) {
        return jsonResponse(200, { count: 0 });
      }
      await held;
      return jsonResponse(201, { id: 'prov-new' });
    });

    renderModal();
    fillForm();

    const addButton = screen.getByRole('button', { name: /common\.add/i });
    fireEvent.click(addButton);

    await waitFor(() => {
      expect(addButton).toBeDisabled();
    });

    release?.();
  });

  it('⚠️ 大脑说「已经加过了」(409) ⇒ 界面说的是「已经加过了」', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).includes('/fetch-models')) {
        return jsonResponse(200, { count: 0 });
      }
      return jsonResponse(409, {
        error: {
          code: 4090,
          message: '这个 API Key 已经添加过了（已有供应商：OpenAI）',
        },
      });
    });

    renderModal();
    fillForm();

    fireEvent.click(screen.getByRole('button', { name: /common\.add/i }));

    await waitFor(() => {
      expect(
        screen.getByText('models.providerAlreadyExists'),
        '「重了」要说清楚（不许把一段 JSON 糊在脸上）',
      );
    });
  });
});
