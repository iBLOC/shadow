import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { ProvidersPage } from '../../src/pages/ProvidersPage';

// ⚠️⚠️ **云供应商页不摆 neuron 卡**（2026-12-03 用户逐字：「在云供应商
// 管理中移除neuron卡片」）—— 内置条目（neuron）是**本地引擎**的读视图，
// 不是云供应商 ⇒ 整张卡不许出现在这一页；它的模型与下载入口住在
// **模型页**（NeuronCatalogCard）。
//
// ⚠️ **正控承重**：同包里的云条目（OpenAI）必须**照常出现** ⇒ ⇒ 否则
// 「过滤」与「整页坏了」长得一样。此前这一页钉的是「内置卡要有徽章、
// 没下载的不能选」—— 那是 2026-12-03 裁定之前的判据，**判据过期**，
// 不是实现退化（卡摘了 ⇒ 那些格自然不存在）。

const invokeMock = vi.fn();

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

const PRESETS = [
  {
    id: 'openai',
    name: 'OpenAI',
    base_url: 'https://api.openai.com/v1',
    api_standard: 'openai',
    default_model: 'gpt-4o',
    requires_key: true,
  },
];

// ⚠️ 内置条目（新脑形状：`builtin: true`）。
const builtinEntry = {
  id: 'builtin-neuron',
  name: '本地 neuron（内置）',
  base_url: 'http://127.0.0.1:60080/v1',
  api_standard: 'openai',
  enabled: true,
  builtin: true,
  selected_model: 'qwen3-0.6b',
  models: [
    { id: 'qwen3-0.6b', display_name: 'qwen3-0.6b', capability: 'llm', available: true },
  ],
};

const normalEntry = {
  id: 'p1',
  name: 'OpenAI',
  preset_id: 'openai',
  base_url: 'https://api.openai.com/v1',
  api_standard: 'openai',
  enabled: true,
  models: [{ id: 'gpt-4o' }],
};

/** 卡片根节点（从标题往上找带 rounded-lg 的那层）。 */
function cardOf(name: string): HTMLElement {
  const heading = screen.getByRole('heading', { name });
  const card = heading.closest('div.rounded-lg');
  expect(card).not.toBeNull();
  return card as HTMLElement;
}

describe('ProvidersPage built-in provider card', () => {
  beforeEach(() => {
    invokeMock.mockReset();
    invokeMock.mockImplementation((cmd: string) => {
      switch (cmd) {
        case 'provider_presets':
          return Promise.resolve(PRESETS);
        case 'provider_list':
          return Promise.resolve([builtinEntry, normalEntry]);
        default:
          return Promise.resolve([]);
      }
    });
  });

  it('⚠️ built-in (neuron) card must NOT appear; the cloud card stays (positive control)', async () => {
    render(<ProvidersPage />);
    // ⚠️ neuron 卡整张不在：名字、徽章、本地模型芯片都不许出现。
    expect(
      screen.queryByRole('heading', { name: '本地 neuron（内置）' }),
    ).toBeNull();
    expect(screen.queryByText('providers.builtinBadge')).toBeNull();
    expect(screen.queryByText('qwen3-0.6b')).toBeNull();
    // ⚠️ **正控**：云条目照常（卡、编辑、删除都在）。
    await screen.findByRole('heading', { name: 'OpenAI' });
    const card = cardOf('OpenAI');
    expect(within(card).getByText('common.edit')).toBeInTheDocument();
    expect(within(card).getByText('common.delete')).toBeInTheDocument();
  });

  // ⚠️ **「老脑形状（provider_type=neuron、无 builtin）」那一格归移动端**
  // —— 桌面这份读视图经 Rust 映射层 ⇒ `provider_type` 到不了前端
  // ⇒ 只认 `builtin`（见 ProvidersPage.loadAll 的注释）。
  it('⚠️ a list that is ONLY builtin ⇒ empty state (filter lands before the empty check)', async () => {
    invokeMock.mockImplementation((cmd: string) => {
      switch (cmd) {
        case 'provider_presets':
          return Promise.resolve(PRESETS);
        case 'provider_list':
          return Promise.resolve([builtinEntry]);
        default:
          return Promise.resolve([]);
      }
    });
    render(<ProvidersPage />);
    // 空态文案（t 透传 ⇒ 键即文案）＋ neuron 卡不在。
    await screen.findByText('providers.empty');
    expect(
      screen.queryByRole('heading', { name: '本地 neuron（内置）' }),
    ).toBeNull();
  });

  it('keeps every action on a normal provider card (positive control)', async () => {
    render(<ProvidersPage />);
    await screen.findByRole('heading', { name: 'OpenAI' });
    const card = cardOf('OpenAI');
    expect(within(card).getByText('common.edit')).toBeInTheDocument();
    expect(within(card).getByText('common.delete')).toBeInTheDocument();
    // ⚠️ 2026-12-17 菜单重建那一刀：这张卡上的模型下拉从原生 `<select>`
    //   换成了组件库的 Select ⇒ ⇒ DOM 里**再没有 select 元素**
    //   ⇒ ⇒ 判据改认**触发器**（role=combobox）—— 找「控件」，不找「标签名」。
    expect(card.querySelector('[role="combobox"]')).not.toBeNull();
    // 启停开关 + 刷新 + **导出到外部工具** + 编辑 + 删除。
    // ⚠️ 「导出」是 ae76841（外部工具接线）加进来的 ⇒ ⇒ 这条正对照测试的计数
    //    从 4 变 5 ⇒ ⇒ **数得对，但要说清多出来的是哪一个**（否则下一个人不知道）。
    expect(within(card).getAllByRole('button')).toHaveLength(5);
  });
});
