import { describe, expect, it } from 'vitest';

import {
  approxBytes,
  collectCarriedMedia,
  priorImageArtifactIds,
} from '../carriedMedia';

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function fetcher(map: Record<string, { bytes: Uint8Array; mime: string }>) {
  const asked: string[] = [];
  const fn = async (id: string) => {
    asked.push(id);
    return map[id] ?? null;
  };
  return { fn, asked };
}

describe('collectCarriedMedia', () => {
  it('前面几轮的那张图 ⇒ ⇒ 这一轮**带上**（规范形状 ＋ 资料库引用）', async () => {
    const { fn } = fetcher({ a1: { bytes: PNG, mime: 'image/png' } });
    const parts = await collectCarriedMedia({ artifactIds: ['a1'], fetchBytes: fn });
    expect(parts).toHaveLength(1);
    expect(parts[0].type).toBe('image');
    const src = (parts[0] as { source: { type: string; value: string; mimeType?: string } }).source;
    expect(src.type).toBe('data');
    expect(src.mimeType).toBe('image/png');
    expect(src.value.length).toBeGreaterThan(0);
    expect((parts[0] as { metadata?: { artifactId?: string } }).metadata?.artifactId).toBe('a1');
  });

  it('这一轮已经带过的那张 ⇒ ⇒ **不许带两遍**', async () => {
    const { fn, asked } = fetcher({ a1: { bytes: PNG, mime: 'image/png' } });
    const parts = await collectCarriedMedia({
      artifactIds: ['a1'],
      excludeArtifactIds: ['a1'],
      fetchBytes: fn,
    });
    expect(parts).toHaveLength(0);
    expect(asked).toEqual([]);
  });

  it('**只带图**（文本类附件不带走）', async () => {
    const { fn } = fetcher({
      d1: { bytes: PNG, mime: 'application/pdf' },
      i1: { bytes: PNG, mime: 'image/png' },
    });
    const parts = await collectCarriedMedia({
      artifactIds: ['d1', 'i1'],
      fetchBytes: fn,
    });
    expect(parts).toHaveLength(1);
    expect((parts[0] as { source: { mimeType?: string } }).source.mimeType).toBe('image/png');
  });

  it('份数预算 ⇒ ⇒ 最近的先留（**从近往远**）', async () => {
    const { fn } = fetcher({
      a1: { bytes: PNG, mime: 'image/png' },
      a2: { bytes: PNG, mime: 'image/png' },
      a3: { bytes: PNG, mime: 'image/png' },
      a4: { bytes: PNG, mime: 'image/png' },
    });
    const parts = await collectCarriedMedia({
      artifactIds: ['a4', 'a3', 'a2', 'a1'],
      fetchBytes: fn,
      maxCount: 2,
    });
    // ⚠️ 结果是**时间序**（老的在前）⇒ ⇒ 留下的那两张是 a3／a4。
    const ids = parts.map(
      (p) => (p as { metadata?: { artifactId?: string } }).metadata?.artifactId,
    );
    expect(ids).toEqual(['a3', 'a4']);
  });

  it('字节预算超了 ⇒ ⇒ **停**（不是只跳这一张）', async () => {
    const big = new Uint8Array(64);
    const { fn } = fetcher({
      b1: { bytes: big, mime: 'image/png' },
      b2: { bytes: big, mime: 'image/png' },
      s1: { bytes: PNG, mime: 'image/png' },
    });
    const parts = await collectCarriedMedia({
      artifactIds: ['b1', 'b2', 's1'],
      fetchBytes: fn,
      maxBytes: 100,
    });
    expect(parts).toHaveLength(1);
    expect((parts[0] as { metadata?: { artifactId?: string } }).metadata?.artifactId).toBe('b1');
  });

  it('取不回来 ⇒ ⇒ 跳过那一张，**这一轮照样发**', async () => {
    const { fn } = fetcher({ ok1: { bytes: PNG, mime: 'image/png' } });
    const parts = await collectCarriedMedia({
      artifactIds: ['missing', 'ok1'],
      fetchBytes: fn,
    });
    expect(parts).toHaveLength(1);
    expect((parts[0] as { metadata?: { artifactId?: string } }).metadata?.artifactId).toBe('ok1');
  });

  it('取回抛异常 ⇒ ⇒ 跳过那一张，**不许把这一轮打死**', async () => {
    const parts = await collectCarriedMedia({
      artifactIds: ['boom'],
      fetchBytes: async () => {
        throw new Error('资料库炸了');
      },
    });
    expect(parts).toEqual([]);
  });

  it('base64 长度 ⇒ ⇒ 解码后字节数（与大脑那一档同一口径）', () => {
    expect(approxBytes('AAAA')).toBe(3);
  });
});

describe('priorImageArtifactIds', () => {
  const messages = [
    { id: 'm1', role: 'user', attachments: [{ id: 'a1', type: 'image' }] },
    { id: 'm2', role: 'assistant' },
    {
      id: 'm3',
      role: 'user',
      attachments: [
        { id: 'a2', type: 'image' },
        { id: 'd1', type: 'document' },
      ],
    },
  ];

  it('近→远，只取 user 那一面的**图**', () => {
    expect(priorImageArtifactIds(messages)).toEqual(['a2', 'a1']);
  });

  it('这一轮自己那条 ⇒ ⇒ 不算「前面几轮」', () => {
    expect(priorImageArtifactIds(messages, 'm3')).toEqual(['a1']);
  });

  it('同一张图不许出现两遍', () => {
    const dup = [
      { id: 'm1', role: 'user', attachments: [{ id: 'a1', type: 'image' }] },
      { id: 'm2', role: 'user', attachments: [{ id: 'a1', type: 'image' }] },
    ];
    expect(priorImageArtifactIds(dup)).toEqual(['a1']);
  });
});
