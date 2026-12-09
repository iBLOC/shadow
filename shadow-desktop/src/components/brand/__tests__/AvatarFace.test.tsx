import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';

import { AVATAR_DEFAULT_SRC, AvatarFace } from '../AvatarFace';

/**
 * 「影」的那张脸（桌面端）的判据。
 *
 * ⚠️ 钉的是**两件事**：
 * ❶ 默认那张脸的路径**逐字**是投影产物（改了投影路径就红）；
 * ❷ 「用户自定义形象」的接缝**真的能换图**（不是写死的图片）。
 */
describe('AvatarFace —— 对话页右上角那一枚小的', () => {
  it('默认那张脸就是投影产物（路径逐字对得上生成器）', () => {
    render(<AvatarFace />);
    const img = screen.getByTestId('avatar-face') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/shadow-avatar.png');
    expect(AVATAR_DEFAULT_SRC).toBe('/shadow-avatar.png');
  });

  it('给了自定义形象 ⇒ 用自定义的那张（接缝是通的）', () => {
    render(<AvatarFace src="/custom/my-face.png" />);
    const img = screen.getByTestId('avatar-face') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/custom/my-face.png');
  });

  it('空串 / 空白 ⇒ 当没给 ⇒ 回到默认那张脸', () => {
    render(<AvatarFace src="   " />);
    const img = screen.getByTestId('avatar-face') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/shadow-avatar.png');
  });

  it('读屏念出来的是那一句（alt ＝ label）', () => {
    render(<AvatarFace label="影" />);
    expect(screen.getByAltText('影')).toBeTruthy();
  });

  it('直径按 size 给（那一格就是「一枚小的」）', () => {
    render(<AvatarFace size={28} />);
    const img = screen.getByTestId('avatar-face') as HTMLImageElement;
    expect(img.getAttribute('width')).toBe('28');
    expect(img.getAttribute('height')).toBe('28');
  });
});
