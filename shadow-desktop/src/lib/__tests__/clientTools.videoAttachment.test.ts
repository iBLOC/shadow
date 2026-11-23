import { describe, it, expect } from 'vitest';

import { videoAttachmentOf } from '../clientTools';

/**
 * **视频附件的形状抽取**（2026-11-23）——
 *
 * ⚠️ **为什么这条判据存在**：桌面端以前**一个 `<video>` 都没有** ⇒ ⇒
 * `generate_video` 的结果在对话里只有 report 那一行字 ⇒ ⇒
 * 「视频生成了、归档了，用户却看不到也播不了」⇒ ⇒ **失败长得像成功**。
 *
 * ⚠️ **shape 是两端共用的契约** —— 移动端那份叫 `videoSourceOfToolResult`
 * （`shadow-mobile/lib/widgets/chat/media_preview.dart`）⇒ ⇒ 改一边必须改另一边。
 *
 * ⚠️ 三条规矩各自都有钉：
 * · **归档优先**（artifactId 优先于 url）—— CDN 链接**有时效**；
 * · **processing 形状不给块**（点不开的块比没有块更糟）；
 * · 认不出 ⇒ null（不抛）。
 */
describe('videoAttachmentOf（视频附件抽取）', () => {
  it('归档过 ⇒ 取 artifactId（CDN 链接有时效，归档那份永不过期）', () => {
    const out = videoAttachmentOf({
      report: 'ok',
      video: {
        url: 'https://cdn.example/v.mp4',
        artifactId: 'art-1',
        status: 'succeeded',
      },
    });
    expect(out).not.toBeNull();
    expect(out!.artifactId).toBe('art-1');
  });

  it('没归档 ⇒ 退回 url（**如实**：哪天过期就播不了）', () => {
    const out = videoAttachmentOf({
      video: { url: 'https://cdn.example/v.mp4', status: 'succeeded' },
    });
    expect(out).not.toBeNull();
    expect(out!.url).toBe('https://cdn.example/v.mp4');
    expect(out!.artifactId).toBeUndefined();
  });

  it('processing 形状 ⇒ null（不给一块点不开的东西）', () => {
    expect(
      videoAttachmentOf({ video: { task_id: 't1', status: 'processing' } }),
    ).toBeNull();
  });

  it('没有 video 格 / 不是对象 ⇒ null（不抛）', () => {
    expect(videoAttachmentOf({ report: 'no video at all' })).toBeNull();
    expect(videoAttachmentOf(null)).toBeNull();
    expect(videoAttachmentOf('text')).toBeNull();
    expect(videoAttachmentOf({ video: 'nope' })).toBeNull();
    expect(videoAttachmentOf({ video: { url: '' } })).toBeNull();
  });
});
