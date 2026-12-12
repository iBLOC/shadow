import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ModelInputModalities } from '../ModelInputModalities';

// ⚠️ 全局 setup 把 `react-i18next` 的 `t` 做成**键透传** ⇒ 断言里用的是键名。
//
// ⚠️ **为什么这条判据盯「来源」**：只给最终模态、不说来源 ⇒ ⇒「上游真给的」
// 与「我们按官方文档预设的」在界面上长得一样 ⇒ ⇒ 猜错了没人发现。

describe('ModelInputModalities（输入模态 ＋ 来源）', () => {
  // ⚠️ 2026-11-28（D2）：Badge 本体换成 astryx ⇒ title 挪到了根（children
  //    被包进内层 span）⇒ 判据按**语义**取最近的带 title 祖先，不伸进内部。
  const titleOf = (el: HTMLElement) =>
    el.closest('[title]')?.getAttribute('title') ?? null;

  it('显示模态，并把来源写进 title', () => {
    render(<ModelInputModalities modalities={['text', 'image']} source="catalog" />);
    const badge = screen.getByText('text / image');
    expect(badge).toBeInTheDocument();
    expect(titleOf(badge)).toContain('models.inputModalitiesSource');
    expect(titleOf(badge)).toContain('models.inputModalitiesSourceCatalog');
  });

  it('三种来源显示不同的话（上游 / 文档预设 / 默认）', () => {
    const first = render(<ModelInputModalities modalities={['text']} source="upstream" />);
    expect(titleOf(screen.getByText('text'))).toContain(
      'models.inputModalitiesSourceUpstream',
    );
    first.unmount();
    render(<ModelInputModalities modalities={['text']} source="default" />);
    expect(titleOf(screen.getByText('text'))).toContain(
      'models.inputModalitiesSourceDefault',
    );
  });

  it('没有模态 ⇒ 什么都不画（老数据没这个字段）', () => {
    const { container } = render(<ModelInputModalities />);
    expect(container.textContent).toBe('');
  });

  // ⚠️⚠️ **两条轴不许混**（2026-12-12「向量化模型也有输入的类型」那一刀）——
  // 官方模型卡说本地那条 `embeddinggemma-2` 吃**四模态** ⇒ ⇒ 而**本机这一条
  // 的实现**只吃文本 ⇒ ⇒ 界面必须**两个徽章都在**（一个是部署真相，一个是
  // 官方文档预设）⇒ ⇒ 少一个 ⇒ ⇒ 用户只看到「只支持文本」⇒ ⇒ **失败长得
  // 像成功**。
  it('官方模型卡那一列与部署真相**不同** ⇒ 两个徽章都在', () => {
    render(
      <ModelInputModalities
        modalities={['text']}
        source="upstream"
        documented={['text', 'image', 'audio', 'video']}
        documentedDoc="https://huggingface.co/google/embeddinggemma-2"
      />,
    );
    // 部署真相（引擎自报）。
    expect(screen.getByText('text')).toBeInTheDocument();
    // 模型卡真相（官方文档预设）＋ 出处在 title 里。
    const doc = screen.getByText('text / image / audio / video');
    expect(doc).toBeInTheDocument();
    expect(titleOf(doc)).toContain('models.inputModalitiesSourceCatalog');
    expect(titleOf(doc)).toContain(
      'https://huggingface.co/google/embeddinggemma-2',
    );
  });

  it('官方那一列与部署真相**一样** ⇒ 不画第二遍（那是噪音）', () => {
    render(
      <ModelInputModalities
        modalities={['text']}
        source="upstream"
        documented={['text']}
      />,
    );
    expect(screen.getAllByText('text')).toHaveLength(1);
  });

  it('部署真相空、官方文档有 ⇒ 只画官方那一列（不许空着）', () => {
    render(
      <ModelInputModalities
        documented={['text', 'image']}
        documentedDoc="https://huggingface.co/jinaai/jina-embeddings-v4"
      />,
    );
    expect(screen.getByText('text / image')).toBeInTheDocument();
  });
});
