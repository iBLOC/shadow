import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

// ⚠️ **本文件要用真翻译** —— 全局 setup（tests/setup.ts）把 react-i18next 的
//   `t` mock 成「键透传」⇒ ⇒ 渲染出来的是**键字符串**
//   ⇒ ⇒ 「两族必须分两句说」这件事**量不到词表里那两句是不是同一句**
//   （两个键被写成同一句中文 ⇒ 键透传下照样绿 ⇒ ⇒ 失败长得像成功）。
//   ⇒ ⇒ 这里在**文件级**把 mock 覆盖回真模块，再 import 真 i18n（zh-CN）
//   ⇒ ⇒ 断言落在**真正发给用户的那句话**上。
vi.mock('react-i18next', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-i18next')>();
  return { ...actual };
});

import '../../src/i18n';
import {
  WorkflowStudioPage,
  buildFlowDefinition,
  parseFlowDefinition,
  unboundBranchErrors,
} from '../../src/pages/WorkflowStudioPage';
import { encephalonClient } from '../../src/lib/encephalonClient';
// ⚠️ 2026-12-17 菜单重建那一刀：边上的分支绑定下拉从原生 `<select>` 换成了
//   组件库的 Select ⇒ ⇒ 判据走 tests/helpers/select 那一把尺（开／读／选）。
import { selectValue } from '../helpers/select';

/**
 * ⚠️ **canonical 的节点目录**（2026-11-27 这一刀）：画布**照着大脑给的目录**画
 *   ⇒ ⇒ 客户端不许另抄一份 kind 清单 ⇒ ⇒ 大脑加一种节点，这里自动多一个按钮。
 *
 * ⚠️ 以前这页抄的是 **parietal 那一族**（source／transform／agent／sink／rule）
 *   ⇒ ⇒ 与服务端那 16 种**零重叠**⇒ ⇒ 用户画的图服务端根本不认。
 */

vi.mock('../../src/lib/encephalonClient', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../src/lib/encephalonClient')>();
  return {
    ...actual,
    encephalonClient: {
      getFlowSchema: vi.fn(),
      createFlow: vi.fn(),
      runFlow: vi.fn(),
    },
  };
});

const mocked = encephalonClient as unknown as {
  getFlowSchema: ReturnType<typeof vi.fn>;
  createFlow: ReturnType<typeof vi.fn>;
  runFlow: ReturnType<typeof vi.fn>;
};

/**
 * 大脑目录的形状（**假的大脑也得照服务端那份形状** ⇒ ⇒ 夹具不许自成一族）。
 *
 * ⚠️ **「可达」那一格**（2026-11-27 第四刀）：大脑把**退役**的 kind
 *   **仍留在目录里**（老图仍要能反序列化）⇒ ⇒ 目录里带着 available 为假
 *   的那一种 ⇒ ⇒ 客户端不许给它按钮。
 */
const SCHEMA = {
  schema_version: '1.0',
  kinds: [
    { kind: 'start', params: [], available: true },
    {
      kind: 'llm',
      available: true,
      params: [
        { name: 'model', ty: 'string', required: true },
        { name: 'system_prompt', ty: 'string', required: false },
        { name: 'temperature', ty: 'number', required: false },
        // ⚠️ **list 那一族**（2026-11-29 这一刀）：参数表单以前对 json/list
        //   一律 textarea 裸存 ⇒ ⇒ 非法形状只有服务端 422 才说真话。
        { name: 'stop_sequences', ty: 'list', required: false },
      ],
    },
    {
      kind: 'tool',
      available: true,
      params: [
        { name: 'tool_name', ty: 'string', required: true },
        { name: 'call_arguments_template', ty: 'string', required: true },
      ],
    },
    // ⚠️ **必填的数字**（真目录里 loop 的 max_iterations 就是 `n(...)` ⇒ 必填）
    // —— 「必填而没填」这一格以前只有服务端 422 才说真话。
    {
      kind: 'loop',
      available: true,
      params: [
        { name: 'condition_expression', ty: 'string', required: true },
        { name: 'max_iterations', ty: 'number', required: true },
      ],
    },
    // ⚠️ **condition 那一族**（2026-11-29 这一刀）：服务端 ⟪validate.rs⟫ 判
    //   「condition 声明的每一分支必须有一条出边绑定它」⇒ ⇒ 夹具照真目录的形状
    //   （expression ＋ branches），answer 也补进来（服务端要求 ≥1 个 answer）。
    {
      kind: 'condition',
      available: true,
      params: [
        { name: 'expression', ty: 'string', required: true },
        { name: 'branches', ty: 'list', required: true },
      ],
    },
    {
      kind: 'answer',
      available: true,
      params: [{ name: 'value_template', ty: 'string', required: true }],
    },
    // ⚠️ **已退役**（大脑没有插件面）⇒ ⇒ 仍在目录里，但画不出来。
    {
      kind: 'plugin',
      available: false,
      params: [
        { name: 'plugin_id', ty: 'string', required: true },
        { name: 'manifest_path', ty: 'string', required: true },
      ],
    },
  ],
  node_params: [
    { name: 'timeout_ms', ty: 'number', required: false },
    { name: 'retry', ty: 'json', required: false },
  ],
};

/**
 * ⚠️ **读不到 ≠ 没有 / 写不进 ≠ 写进了** —— 工作流存档这一族。
 *
 * 以前这里是两个**空 catch**：读失败 ⇒ 「无存档 — 空画布」⇒ ⇒ **读不到被说成没有**；
 * 写失败（配额满）⇒ 「静默」⇒ ⇒ **写不进被说成写进了**（刷新就没了）。
 */

/** 装一个**可控**的 localStorage（jsdom 的 Storage 不方便 spyOn ⇒ 整个换掉）。 */
function installStorage(opts: {
  failRead?: boolean;
  failWrite?: boolean;
  /** 预置草稿（key 就是 'shadow.workflow.<name>'）。 */
  seed?: Record<string, string>;
}) {
  const store = new Map<string, string>(Object.entries(opts.seed ?? {}));
  const fake = {
    getItem: vi.fn((k: string) => {
      if (opts.failRead) throw new Error('SecurityError: localStorage is not available');
      return store.has(k) ? store.get(k)! : null;
    }),
    setItem: vi.fn((k: string, v: string) => {
      if (opts.failWrite) throw new DOMException('quota', 'QuotaExceededError');
      store.set(k, v);
    }),
    removeItem: vi.fn((k: string) => { store.delete(k); }),
    clear: vi.fn(() => { store.clear(); }),
    key: vi.fn(() => null),
    length: 0,
  };
  Object.defineProperty(window, 'localStorage', { value: fake, configurable: true, writable: true });
  return fake;
}

/**
 * ⚠️ **换掉 localStorage 之后必须还原**。
 *
 * 原生的 Object.defineProperty **不受** vi.unstubAllGlobals 保护
 * ⇒ ⇒ 装在测试里的 mock 会**泄漏给后续文件**⇒ ⇒ 后续受害者从 mock 读到
 * null／undefined（而不是真 Storage 的语义）⇒ ⇒ 断言随机翻转、**红点逐轮漂**。
 */
const __origLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
afterEach(() => {
  if (__origLocalStorage) Object.defineProperty(globalThis, 'localStorage', __origLocalStorage);
  else Reflect.deleteProperty(globalThis, 'localStorage');
});

describe('WorkflowStudioPage —— canonical 的节点目录', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.getFlowSchema.mockResolvedValue(SCHEMA);
    mocked.createFlow.mockResolvedValue({});
    mocked.runFlow.mockResolvedValue({ status: 'completed', outputs: { ok: true } });
    installStorage({});
  });

  it('目录读得到 ⇒ 画布按**大脑给的** kind 出按钮', async () => {
    render(<WorkflowStudioPage />);

    await waitFor(() => {
      expect(screen.getByTestId('workflow-add-llm')).toBeInTheDocument();
    });
    expect(screen.getByTestId('workflow-add-tool')).toBeInTheDocument();
    expect(screen.queryByTestId('workflow-schema-error')).not.toBeInTheDocument();
  });

  it('⚠️ **parietal 那一族不许再出现**（那 5 种与服务端零重叠 ⇒ ⇒ 画了也跑不了）', async () => {
    render(<WorkflowStudioPage />);

    await waitFor(() => {
      expect(screen.getByTestId('workflow-add-llm')).toBeInTheDocument();
    });
    for (const gone of ['source', 'transform', 'agent', 'sink', 'rule']) {
      expect(screen.queryByTestId('workflow-add-' + gone)).not.toBeInTheDocument();
    }
  });

  it('⚠️ **已退役的 kind 不许有按钮**（大脑仍把它留在目录里，但画出来必定编不出来）', async () => {
    render(<WorkflowStudioPage />);

    await waitFor(() => {
      expect(screen.getByTestId('workflow-add-llm')).toBeInTheDocument();
    });
    // ⚠️ **在册 ≠ 可达** —— plugin 仍在目录里（老图仍要能反序列化）
    //   ⇒ ⇒ 但它 available 为假 ⇒ ⇒ 不给按钮。
    expect(screen.queryByTestId('workflow-add-plugin')).not.toBeInTheDocument();
    expect(screen.queryByTestId('workflow-add-tool')).toBeInTheDocument();
  });

  it('⚠️ **草稿里「已退役」与「不认」分两句说**（不许混成一句）', async () => {
    installStorage({
      seed: {
        'shadow.workflow.my-workflow': JSON.stringify({
          nodes: [
            { id: 'n0', kind: 'llm', x: 0, y: 0, params: {}, policy: {} },
            { id: 'n1', kind: 'plugin', x: 0, y: 0, params: {}, policy: {} },
            { id: 'n2', kind: 'source', x: 0, y: 0, params: {}, policy: {} },
          ],
          edges: [],
        }),
      },
    });
    render(<WorkflowStudioPage />);

    await waitFor(() => {
      expect(screen.getByTestId('workflow-retired-kinds')).toBeInTheDocument();
    });
    // ⚠️ **两族各说各的** —— 「大脑不认」与「大脑已停用」是**两件事**。
    //   断言落在**真正发给用户的那句话**上（键透传量不到「两句是不是同一句」）。
    const retired = screen.getByTestId('workflow-retired-kinds').textContent ?? '';
    const dropped = screen.getByTestId('workflow-dropped-kinds').textContent ?? '';
    expect(retired).toContain('plugin');
    expect(retired).not.toContain('source');
    expect(dropped).toContain('source');
    expect(dropped).not.toContain('plugin');
    // ⚠️ **两句不许是同一句** —— 「不认」与「已退役」是**两件不同的事**。
    expect(retired).not.toBe(dropped);

    // ⚠️ **能用的那个留着**（丢的只是那两种不该有的）。
    await waitFor(() => {
      expect(screen.getAllByTestId(/^workflow-node-/).length).toBe(1);
    });
  });

  it('⚠️ **目录读不到 ⇒ 如实说读不到**（不许回落成一份硬编码清单）', async () => {
    mocked.getFlowSchema.mockRejectedValue(new Error('boom'));
    render(<WorkflowStudioPage />);

    await waitFor(() => {
      expect(screen.getByTestId('workflow-schema-error')).toBeInTheDocument();
    });
    const el = screen.getByTestId('workflow-schema-error');
    expect(el.textContent).toContain('读不到节点目录');
    expect(el.textContent).toContain('boom');
    // ⚠️ **回落 = 客户端又抄了一份清单** ⇒ ⇒ 一个 kind 按钮都不许出现。
    expect(screen.queryByTestId('workflow-add-llm')).not.toBeInTheDocument();
    expect(screen.queryByTestId('workflow-add-source')).not.toBeInTheDocument();
  });

  it('⚠️ **作者面真接通 /api/flows**（不许只存 localStorage）', async () => {
    render(<WorkflowStudioPage />);

    await waitFor(() => {
      expect(screen.getByTestId('workflow-add-llm')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId('workflow-add-llm'));
    await waitFor(() => {
      expect(screen.getAllByTestId(/^workflow-node-/).length).toBe(1);
    });
    // ⚠️ **model 是必填字符串**（㤢⑵）—— 留空存被拦 ⇒ 先填
    fireEvent.change(screen.getByTestId('workflow-param-model'), { target: { value: 'gpt-4o' } });

    fireEvent.click(screen.getByTestId('workflow-save'));

    await waitFor(() => {
      expect(mocked.createFlow).toHaveBeenCalledTimes(1);
    });
    const def = mocked.createFlow.mock.calls[0][0] as {
      schema_version: string;
      nodes: { id: string; type: Record<string, unknown>; params: unknown }[];
    };
    // ⚠️ **服务端形状**：版本号取目录那份，配置住在节点的 type 那一格。
    expect(def.schema_version).toBe('1.0');
    expect(def.nodes[0].type.type).toBe('llm');
    // ⚠️ 必填字符串**填了就在**（以前留空存成 `''` —— 㤢⑵ 判住了那一格）
    expect(def.nodes[0].type.model).toBe('gpt-4o');
    expect(typeof def.nodes[0].params).toBe('object');
  });

  // ── 「能编辑」与「能存」是两格（㤨④④：目录的参数编辑还粗） ──

  it('⚠️ **list 有两读法**：每行一项 ⇒ 存成数组（以前只认 JSON ⇒ 写两行存成一整条字符串，只有服务端 422 说真话）', async () => {
    render(<WorkflowStudioPage />);
    await waitFor(() => expect(screen.getByTestId('workflow-add-llm')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('workflow-add-llm'));
    await waitFor(() => expect(screen.getAllByTestId(/^workflow-node-/).length).toBe(1));
    // 必填 model 先填（留空存被拦 —— 㤢⑵）
    fireEvent.change(screen.getByTestId('workflow-param-model'), { target: { value: 'gpt-4o' } });

    const ta = screen.getByTestId('workflow-param-stop_sequences') as HTMLTextAreaElement;
    fireEvent.change(ta, { target: { value: 'alpha\nbeta' } });
    // 每行一项是**合法**形状 ⇒ 没有提示
    expect(screen.queryByTestId('workflow-param-error-stop_sequences')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('workflow-save'));
    await waitFor(() => expect(mocked.createFlow).toHaveBeenCalledTimes(1));
    const def = mocked.createFlow.mock.calls[0][0] as {
      nodes: { type: Record<string, unknown> }[];
    };
    expect(def.nodes[0].type.stop_sequences).toEqual(['alpha', 'beta']);

    // 另一读法：真 JSON 数组也认 ⇒ ⇒ 存的是数组，不是字符串
    fireEvent.change(ta, { target: { value: '["x","y"]' } });
    fireEvent.click(screen.getByTestId('workflow-save'));
    await waitFor(() => expect(mocked.createFlow).toHaveBeenCalledTimes(2));
    const def2 = mocked.createFlow.mock.calls[1][0] as {
      nodes: { type: Record<string, unknown> }[];
    };
    expect(def2.nodes[0].type.stop_sequences).toEqual(['x', 'y']);
  });

  it('⚠️ **存之前形状判住**：半截 JSON 打字中途不报错，但**存被拦＋原话挂到字段下面**（不 POST）', async () => {
    render(<WorkflowStudioPage />);
    await waitFor(() => expect(screen.getByTestId('workflow-add-llm')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('workflow-add-llm'));
    await waitFor(() => expect(screen.getAllByTestId(/^workflow-node-/).length).toBe(1));
    // 必填 model 先填 ⇒ 拦住的**只有** retry 那一格
    fireEvent.change(screen.getByTestId('workflow-param-model'), { target: { value: 'gpt-4o' } });

    const retry = screen.getByTestId('workflow-policy-retry') as HTMLInputElement;
    fireEvent.change(retry, { target: { value: '{1,2' } });

    // inline 提示**原话**落在界面上（照 ArtifactImageTile 的先例：原因原样说出来）
    await waitFor(() => expect(screen.getByTestId('workflow-policy-error-retry')).toBeInTheDocument());
    expect(screen.getByTestId('workflow-policy-error-retry').textContent).toContain('要合法 JSON');

    fireEvent.click(screen.getByTestId('workflow-save'));
    // ⚠️ **不 POST** ⇒ 服务端不会被撞、用户不白折腾
    await waitFor(() => expect(screen.getByTestId('workflow-error')).toBeInTheDocument());
    expect(mocked.createFlow).not.toHaveBeenCalled();
    const banner = screen.getByTestId('workflow-error').textContent ?? '';
    expect(banner).toContain('retry');
    expect(banner).toContain('要合法 JSON');

    // 修好 ⇒ 提示消失、存成功 ⇒ 「判住」不是「禁编辑」
    fireEvent.change(retry, { target: { value: '{"a":1}' } });
    expect(screen.queryByTestId('workflow-policy-error-retry')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('workflow-save'));
    await waitFor(() => expect(mocked.createFlow).toHaveBeenCalledTimes(1));
  });

  it('⚠️ **list 只许两读法**：JSON 对象不是数组 ⇒ 当场提示＋存被拦（两读法不等于任意形状）', async () => {
    render(<WorkflowStudioPage />);
    await waitFor(() => expect(screen.getByTestId('workflow-add-llm')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('workflow-add-llm'));
    await waitFor(() => expect(screen.getAllByTestId(/^workflow-node-/).length).toBe(1));

    const ta = screen.getByTestId('workflow-param-stop_sequences') as HTMLTextAreaElement;
    fireEvent.change(ta, { target: { value: '{"a":1}' } });

    await waitFor(() => expect(screen.getByTestId('workflow-param-error-stop_sequences')).toBeInTheDocument());
    expect(screen.getByTestId('workflow-param-error-stop_sequences').textContent).toContain('每行一项');

    fireEvent.click(screen.getByTestId('workflow-save'));
    await waitFor(() => expect(screen.getByTestId('workflow-error')).toBeInTheDocument());
    expect(mocked.createFlow).not.toHaveBeenCalled();
  });

  // ── 「没填」与「填了 0」是两格（大脑那侧 0 是 Some(0) ⇒ 立即超时） ──

  it('⚠️ **可选数字不预填 0**：新建 llm 节点 ⇒ 存出的形状里**没有** temperature 键（「没填」不许被说成「填了 0」）', async () => {
    render(<WorkflowStudioPage />);
    await waitFor(() => expect(screen.getByTestId('workflow-add-llm')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('workflow-add-llm'));
    await waitFor(() => expect(screen.getAllByTestId(/^workflow-node-/).length).toBe(1));
    // 必填 model 先填（留空存被拦 —— 㤢⑵）
    fireEvent.change(screen.getByTestId('workflow-param-model'), { target: { value: 'gpt-4o' } });

    fireEvent.click(screen.getByTestId('workflow-save'));
    await waitFor(() => expect(mocked.createFlow).toHaveBeenCalledTimes(1));
    const def = mocked.createFlow.mock.calls[0][0] as {
      nodes: { type: Record<string, unknown> }[];
    };
    // ⚠️ **「键缺席」与「键存在且为 0」是两格** —— ⟪build.rs⟫ 把 0 读成 Some(0)
    //   ⇒ ⇒ 每次派发立即超时。没填的可选参数必须**不发送**。
    expect('temperature' in def.nodes[0].type).toBe(false);
    // 界面上那一格是**空的**，不是 0
    const ta = screen.getByTestId('workflow-param-temperature') as HTMLInputElement;
    expect(ta.value).toBe('');
  });

  it('⚠️ **清空数字字段 = 回到「没填」**（不是静默存成 0）：填 5 存成功 ⇒ 清空 ⇒ 键消失 ⇒ 再存不发送那一格', async () => {
    render(<WorkflowStudioPage />);
    await waitFor(() => expect(screen.getByTestId('workflow-add-llm')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('workflow-add-llm'));
    await waitFor(() => expect(screen.getAllByTestId(/^workflow-node-/).length).toBe(1));
    // 必填 model 先填
    fireEvent.change(screen.getByTestId('workflow-param-model'), { target: { value: 'gpt-4o' } });

    const ta = screen.getByTestId('workflow-param-temperature') as HTMLInputElement;
    fireEvent.change(ta, { target: { value: '5' } });
    fireEvent.click(screen.getByTestId('workflow-save'));
    await waitFor(() => expect(mocked.createFlow).toHaveBeenCalledTimes(1));
    const def1 = mocked.createFlow.mock.calls[0][0] as {
      nodes: { type: Record<string, unknown> }[];
    };
    expect(def1.nodes[0].type.temperature).toBe(5);

    // 清空 ⇒ 「没填」那一格回来 ⇒ 那一格**不在**存出的形状里
    fireEvent.change(ta, { target: { value: '' } });
    expect(screen.queryByTestId('workflow-param-error-temperature')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('workflow-save'));
    await waitFor(() => expect(mocked.createFlow).toHaveBeenCalledTimes(2));
    const def2 = mocked.createFlow.mock.calls[1][0] as {
      nodes: { type: Record<string, unknown> }[];
    };
    expect('temperature' in def2.nodes[0].type).toBe(false);
  });

  // ── 「必填而没填」也是一格形状（以前只有服务端 422 才说真话） ──

  it('⚠️ **必填数字清空 ⇒ 存被拦＋原话挂到字段下面**（字段一直显示 `*`，以前只有存时撞服务端 422 才知道)', async () => {
    render(<WorkflowStudioPage />);
    await waitFor(() => expect(screen.getByTestId('workflow-add-loop')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('workflow-add-loop'));
    await waitFor(() => expect(screen.getAllByTestId(/^workflow-node-/).length).toBe(1));
    // 必填字符串先填 ⇒ 拦住的**只有** max_iterations 那一格
    fireEvent.change(screen.getByTestId('workflow-param-condition_expression'), { target: { value: 'x < 3' } });

    // 必填的数字预填 0（键存在）—— 用户清空它
    const ta = screen.getByTestId('workflow-param-max_iterations') as HTMLInputElement;
    expect(ta.value).toBe('0');
    fireEvent.change(ta, { target: { value: '' } });

    await waitFor(() => expect(screen.getByTestId('workflow-param-error-max_iterations')).toBeInTheDocument());
    expect(screen.getByTestId('workflow-param-error-max_iterations').textContent).toContain('必填');

    fireEvent.click(screen.getByTestId('workflow-save'));
    await waitFor(() => expect(screen.getByTestId('workflow-error')).toBeInTheDocument());
    // ⚠️ **不 POST** ⇒ 服务端没机会 422，用户不白折腾
    expect(mocked.createFlow).not.toHaveBeenCalled();
    const banner = screen.getByTestId('workflow-error').textContent ?? '';
    expect(banner).toContain('max_iterations');
    expect(banner).toContain('必填，不能留空');

    // 填回 ⇒ 提示消失、存成功 ⇒ 「判住」不是「禁编辑」
    fireEvent.change(ta, { target: { value: '7' } });
    expect(screen.queryByTestId('workflow-param-error-max_iterations')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('workflow-save'));
    await waitFor(() => expect(mocked.createFlow).toHaveBeenCalledTimes(1));
    const def = mocked.createFlow.mock.calls[0][0] as { nodes: { type: Record<string, unknown> }[] };
    expect(def.nodes[0].type.max_iterations).toBe(7);
  });

  it('⚠️ **孪生负控：可选数字没填不触发「必填」判** —— 三值语义（缺席 ≠ 0）属于可选参数，不许被守卫压成「必须填)', async () => {
    render(<WorkflowStudioPage />);
    await waitFor(() => expect(screen.getByTestId('workflow-add-llm')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('workflow-add-llm'));
    await waitFor(() => expect(screen.getAllByTestId(/^workflow-node-/).length).toBe(1));
    // 必填 model 先填 ⇒ 「没填」这一格测的是 temperature
    fireEvent.change(screen.getByTestId('workflow-param-model'), { target: { value: 'gpt-4o' } });

    const ta = screen.getByTestId('workflow-param-temperature') as HTMLInputElement;
    fireEvent.change(ta, { target: { value: '' } });
    // 可选 ＋ 没填 ⇒ 既不提示也不拦
    expect(screen.queryByTestId('workflow-param-error-temperature')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('workflow-save'));
    await waitFor(() => expect(mocked.createFlow).toHaveBeenCalledTimes(1));
    const def = mocked.createFlow.mock.calls[0][0] as { nodes: { type: Record<string, unknown> }[] };
    expect('temperature' in def.nodes[0].type).toBe(false);
  });

  // ── 「留空」就是「没填」—— 每一类型都成立（㤢⑵：必填字符串以前 `''` 一路放行） ──

  it('⚠️ **必填字符串留空 ⇒ 存之前判住＋当场挂提示**（以前只有服务端存一份空模板才算「成功」—— 失败再前一格)', async () => {
    render(<WorkflowStudioPage />);
    await waitFor(() => expect(screen.getByTestId('workflow-add-llm')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('workflow-add-llm'));
    await waitFor(() => expect(screen.getAllByTestId(/^workflow-node-/).length).toBe(1));

    // model 是必填字符串（目录里的 ⟪s("model")⟫）⇒ **当场**提示，不用等存撞 422
    await waitFor(() => expect(screen.getByTestId('workflow-param-error-model')).toBeInTheDocument());
    expect(screen.getByTestId('workflow-param-error-model').textContent).toContain('必填，不能留空');

    fireEvent.click(screen.getByTestId('workflow-save'));
    await waitFor(() => expect(screen.getByTestId('workflow-error')).toBeInTheDocument());
    // ⚠️ **不 POST** ⇒ 服务端没机会存一份「空模板」再在跑的时候失败
    expect(mocked.createFlow).not.toHaveBeenCalled();
    const banner = screen.getByTestId('workflow-error').textContent ?? '';
    expect(banner).toContain('model');

    // 填回 ⇒ 提示消失、存成功 ⇒ 「判住」不是「禁编辑」
    fireEvent.change(screen.getByTestId('workflow-param-model'), { target: { value: 'gpt-4o' } });
    expect(screen.queryByTestId('workflow-param-error-model')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('workflow-save'));
    await waitFor(() => expect(mocked.createFlow).toHaveBeenCalledTimes(1));
    const def = mocked.createFlow.mock.calls[0][0] as { nodes: { type: Record<string, unknown> }[] };
    expect(def.nodes[0].type.model).toBe('gpt-4o');
  });

  it('⚠️ **孪生负控：可选字符串留空不触发「必填」判，且存出的形状里键缺席**（「没填」不许被存成 `""` —— 承 ⑲ 三值语义到字符串那一格)', async () => {
    render(<WorkflowStudioPage />);
    await waitFor(() => expect(screen.getByTestId('workflow-add-llm')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('workflow-add-llm'));
    await waitFor(() => expect(screen.getAllByTestId(/^workflow-node-/).length).toBe(1));
    fireEvent.change(screen.getByTestId('workflow-param-model'), { target: { value: 'gpt-4o' } });

    const sp = screen.getByTestId('workflow-param-system_prompt') as HTMLInputElement;
    // 填了再清空 ⇒ 正当的「没填」：不提示、不拦，且**键不在**存出的形状里
    fireEvent.change(sp, { target: { value: 'be brief' } });
    fireEvent.change(sp, { target: { value: '' } });
    expect(screen.queryByTestId('workflow-param-error-system_prompt')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('workflow-save'));
    await waitFor(() => expect(mocked.createFlow).toHaveBeenCalledTimes(1));
    const def = mocked.createFlow.mock.calls[0][0] as { nodes: { type: Record<string, unknown> }[] };
    expect('system_prompt' in def.nodes[0].type).toBe(false);
  });

  it('⚠️ **可选 JSON 清空不许误判「要合法 JSON」**（以前清空 ⟪retry⟫ 被拦成形状不对 —— 守卫判**必填的空**，放行**可选的空**)', async () => {
    render(<WorkflowStudioPage />);
    await waitFor(() => expect(screen.getByTestId('workflow-add-llm')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('workflow-add-llm'));
    await waitFor(() => expect(screen.getAllByTestId(/^workflow-node-/).length).toBe(1));
    fireEvent.change(screen.getByTestId('workflow-param-model'), { target: { value: 'gpt-4o' } });

    const retry = screen.getByTestId('workflow-policy-retry') as HTMLInputElement;
    fireEvent.change(retry, { target: { value: '{1,2' } });
    await waitFor(() => expect(screen.getByTestId('workflow-policy-error-retry')).toBeInTheDocument());

    // 清空 ⇒ 「没填」那一格 ⇒ 提示消失（不是「要合法 JSON」）⇒ 存成功 ⇒ 键缺席
    fireEvent.change(retry, { target: { value: '' } });
    expect(screen.queryByTestId('workflow-policy-error-retry')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('workflow-save'));
    await waitFor(() => expect(mocked.createFlow).toHaveBeenCalledTimes(1));
    const def = mocked.createFlow.mock.calls[0][0] as { nodes: { params: Record<string, unknown> }[] };
    expect('retry' in def.nodes[0].params).toBe(false);
  });

  // ⚠️ **condition 的分支绑定**（2026-11-29 这一刀）：服务端判「声明的每一分支
  //   必须有一条出边绑定它」，而画布以前把 ⟪branch⟫ 写死成 null ⇒ ⇒
  // **结构性**画不出合法图（存一次撞一次 422，且用户无从修）。四格：绑定进 wire／
  //   存前判住／孪生负控／草稿往返。节点 id 是随机的 ⇒ ⇒ 判据用**前缀正则**。
  it('⚠️ **分支绑定真进 wire**（画布选「yes」⇒ 存出的那条边 ⟪branch⟫ 就是 yes；画布上也**看得见**那个 label —— 以前那一格写死 null）', async () => {
    render(<WorkflowStudioPage />);
    await waitFor(() => expect(screen.getByTestId('workflow-add-condition')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('workflow-add-answer'));
    fireEvent.change(screen.getByTestId('workflow-param-value_template'), { target: { value: 'done' } });
    fireEvent.click(screen.getByTestId('workflow-add-condition'));
    await waitFor(() => expect(screen.getAllByTestId(/^workflow-node-/).length).toBe(2));

    fireEvent.change(screen.getByTestId('workflow-param-expression'), { target: { value: 'score > 3' } });
    fireEvent.change(screen.getByTestId('workflow-param-branches'), { target: { value: 'yes' } });
    fireEvent.click(screen.getByTestId(/^workflow-connect-condition/));
    fireEvent.click(screen.getByTestId(/^workflow-connect-answer/));
    await selectValue(screen.getByTestId(/^workflow-edge-branch-condition/), 'yes');

    fireEvent.click(screen.getByTestId('workflow-save'));
    await waitFor(() => expect(mocked.createFlow).toHaveBeenCalledTimes(1));
    const def = mocked.createFlow.mock.calls[0][0] as {
      nodes: { type: Record<string, unknown> }[];
      edges: { from: string; to: string; branch: string | null }[];
    };
    expect(def.edges.length).toBe(1);
    expect(def.edges[0].branch).toBe('yes');
    // 「绑定」不许只住在数据里 —— 画布那条边上要**看得见**绑的是哪个分支。
    expect(screen.getByTestId(/^workflow-edge-label-condition/).textContent).toContain('yes');
  });

  it('⚠️ **声明的分支没绑定 ⇒ 存前判住**（inline 原话 ＋ 横幅点名「no」 ＋ 不 POST；补第二条出边绑定「no」 ⇒ 存成功、两条边各自带自己的 label)', async () => {
    render(<WorkflowStudioPage />);
    await waitFor(() => expect(screen.getByTestId('workflow-add-condition')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('workflow-add-answer'));
    fireEvent.change(screen.getByTestId('workflow-param-value_template'), { target: { value: 'ok' } });
    fireEvent.click(screen.getByTestId('workflow-add-answer'));
    fireEvent.change(screen.getByTestId('workflow-param-value_template'), { target: { value: 'ok' } });
    fireEvent.click(screen.getByTestId('workflow-add-condition'));
    await waitFor(() => expect(screen.getAllByTestId(/^workflow-node-/).length).toBe(3));

    fireEvent.change(screen.getByTestId('workflow-param-expression'), { target: { value: 'score > 3' } });
    // list 那一族的「每行一项」读法 ⇒ ⇒ 两行＝两个分支声明
    fireEvent.change(screen.getByTestId('workflow-param-branches'), { target: { value: 'yes\nno' } });
    fireEvent.click(screen.getByTestId(/^workflow-connect-condition/));
    fireEvent.click(screen.getAllByTestId(/^workflow-connect-answer/)[0]);
    await selectValue(screen.getByTestId(/^workflow-edge-branch-condition/), 'yes');

    // inline：**哪一个**分支没绑定，原话说出来（不许泛泛「分支有问题」）
    const inline = screen.getByTestId('workflow-branch-error-no');
    expect(inline.textContent).toContain('no');
    expect(screen.queryByTestId('workflow-branch-error-yes')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('workflow-save'));
    await waitFor(() => expect(screen.getByTestId('workflow-error')).toBeInTheDocument());
    const banner = screen.getByTestId('workflow-error').textContent ?? '';
    expect(banner).toContain('分支绑定不完整');
    expect(banner).toContain('no');
    // ⚠️ **不 POST** —— 服务端那侧的 422 不是用户该撞的墙（画布能判住就先判住）
    expect(mocked.createFlow).not.toHaveBeenCalled();

    // 补一条出边绑定「no」 ⇒ 提示消失 ⇒ 存成功，两条边各自的绑定都在 wire 上
    fireEvent.click(screen.getByTestId(/^workflow-connect-condition/));
    fireEvent.click(screen.getAllByTestId(/^workflow-connect-answer/)[1]);
    const selects = screen.getAllByTestId(/^workflow-edge-branch-condition/);
    await selectValue(selects[1], 'no');
    expect(screen.queryByTestId('workflow-branch-error-no')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('workflow-save'));
    await waitFor(() => expect(mocked.createFlow).toHaveBeenCalledTimes(1));
    const def = mocked.createFlow.mock.calls[0][0] as { edges: { branch: string | null }[] };
    expect(def.edges.map((e) => e.branch).sort()).toEqual(['no', 'yes']);
  });

  it('孪生负控：**非 condition 的边**不许被凭空绑一个分支（⟪branch⟫ 照旧 null —— 「兜底」那一格不许变成绑定)', async () => {
    render(<WorkflowStudioPage />);
    await waitFor(() => expect(screen.getByTestId('workflow-add-llm')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('workflow-add-answer'));
    fireEvent.change(screen.getByTestId('workflow-param-value_template'), { target: { value: 'done' } });
    fireEvent.click(screen.getByTestId('workflow-add-llm'));
    await waitFor(() => expect(screen.getAllByTestId(/^workflow-node-/).length).toBe(2));
    fireEvent.change(screen.getByTestId('workflow-param-model'), { target: { value: 'gpt-4o' } });
    fireEvent.click(screen.getByTestId(/^workflow-connect-llm/));
    fireEvent.click(screen.getByTestId(/^workflow-connect-answer/));

    fireEvent.click(screen.getByTestId('workflow-save'));
    await waitFor(() => expect(mocked.createFlow).toHaveBeenCalledTimes(1));
    const def = mocked.createFlow.mock.calls[0][0] as { edges: { branch: string | null }[] };
    expect(def.edges[0].branch).toBeNull();
    expect(screen.queryByTestId(/^workflow-edge-label-llm/)).not.toBeInTheDocument();
  });

  it('⚠️ **草稿往返**：存进草稿的绑定重开还在（label 在画布上看得见，存出的 wire 带 ⟪branch⟫ —— 不许「重开丢绑定」)', async () => {
    installStorage({
      seed: {
        // ⚠️ **key 是「shadow.workflow.<默认工作流名>」** —— 草稿按名字存
        'shadow.workflow.my-workflow': JSON.stringify({
          nodes: [
            {
              id: 'cond',
              kind: 'condition',
              x: 0,
              y: 0,
              params: { expression: 'x > 1', branches: ['yes'] },
              policy: {},
            },
            { id: 'end', kind: 'answer', x: 200, y: 0, params: { value_template: 'done' }, policy: {} },
          ],
          edges: [{ from: 'cond', to: 'end', branch: 'yes' }],
        }),
      },
    });
    render(<WorkflowStudioPage />);
    await waitFor(() => expect(screen.getByTestId('workflow-edge-label-cond-end')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('workflow-save'));
    await waitFor(() => expect(mocked.createFlow).toHaveBeenCalledTimes(1));
    const def = mocked.createFlow.mock.calls[0][0] as { edges: { branch: string | null }[] };
    expect(def.edges[0].branch).toBe('yes');
  });

  it('⚠️ **导入带绑定的合法图再存，绑定不许丢**（⟪parseFlowDefinition⟫ 的 ⟪branch⟫ 那一格以前**没有任何尺子量** —— 反向验证 V3 删它照样全绿 ⇒ ⇒ 每个消费方都要单独钉，承 㤢⑯❶）', () => {
    const serverShape = {
      nodes: [
        { id: 'cond', type: { type: 'condition', expression: 'x > 1', branches: ['yes', 'no'] } },
        { id: 'a1', type: { type: 'answer', value_template: 'ok' } },
        { id: 'a2', type: { type: 'answer', value_template: 'nope' } },
      ],
      edges: [{ from: 'cond', to: 'a1', branch: 'yes' }],
    };
    const { nodes, edges } = parseFlowDefinition(serverShape);
    expect(edges[0].branch).toBe('yes');
    // 「no」没绑定 ⇒ 同一句判据（服务端 ⟪UnboundBranchLabel⟫ 的客户端镜像）点名它
    expect(unboundBranchErrors(nodes, edges).map((b) => b.label)).toEqual(['no']);
    const def = buildFlowDefinition('f1', 'imported', SCHEMA as never, nodes, edges);
    expect(def.edges[0].branch).toBe('yes');
  });

  it('存档读失败 ⇒ 说出「读不到」＋原因', async () => {
    installStorage({ failRead: true });
    render(<WorkflowStudioPage />);

    await waitFor(() => {
      expect(screen.getByTestId('workflow-storage-error')).toBeInTheDocument();
    });
    const el = screen.getByTestId('workflow-storage-error');
    // 上下文（译文）＋ 原因（原文）**两者都在**
    expect(el.textContent).toContain('读不到已保存的工作流');
    expect(el.textContent).toContain('SecurityError: localStorage is not available');
  });

  it('孪生：存档**真的读到空** ⇒ **没有**错误条', async () => {
    render(<WorkflowStudioPage />);

    await waitFor(() => {
      expect(screen.getByTestId('workflow-add-llm')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('workflow-storage-error')).not.toBeInTheDocument();
  });

  it('存档写失败（配额满）⇒ 说出「保存失败」＋原因', async () => {
    installStorage({ failWrite: true });
    render(<WorkflowStudioPage />);

    await waitFor(() => {
      expect(screen.getByTestId('workflow-add-llm')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId('workflow-add-llm'));

    await waitFor(() => {
      expect(screen.getByTestId('workflow-storage-error')).toBeInTheDocument();
    });
    const el = screen.getByTestId('workflow-storage-error');
    expect(el.textContent).toContain('保存工作流失败');
    expect(el.textContent).toContain('quota');
  });
});
