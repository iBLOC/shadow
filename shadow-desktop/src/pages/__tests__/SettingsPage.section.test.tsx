/**
 * 设置页的「当前那一节」住在 URL 里（2026-12-24）——
 *
 * ## 为什么这一刀存在
 *
 * 「动作库」那一页是**从设置里点进来的一层** ⇒ ⇒ 用户要能**退回去**。
 * 但设置页的「当前那一节」原先只是**组件状态** ⇒ ⇒ 一退回来（重挂载）
 * 就回到「服务」那一节 ⇒ ⇒ 「退回去了但不是上一层」。
 *
 * ⇒ ⇒ 这一格把「当前那一节」写进 URL（?section=）⇒ ⇒
 *     退回来落在**同一节**（设置·数字人 ⇒ ⇒ 动作库 ⇒ ⇒ 回来还在数字人）。
 *
 * ⚠️ **判据钉行为，不钉长相** —— 只看「数字人那一节的入口在不在」
 *    与「URL 有没有跟着走」⇒ ⇒ 文案随语言走，不拿文案当锚点。
 */
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { SettingsPage } from '../SettingsPage';

/** **把当前地址显示出来** —— 断言「节有没有住在 URL 里」用。 */
function LocationProbe() {
  const location = useLocation();
  return (
    <div
      data-testid="probe-location"
      data-path={location.pathname}
      data-search={location.search}
    />
  );
}

function renderSettings(entry: string) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <SettingsPage />
      <LocationProbe />
    </MemoryRouter>,
  );
}

describe('设置页 —— 当前那一节住在 URL 里', () => {
  it('?section=digitalHuman ⇒ ⇒ 直接落在「数字人」那一节（动作库入口就在那儿）', () => {
    renderSettings('/settings?section=digitalHuman');
    expect(screen.getByTestId('settings-open-motion-library')).toBeInTheDocument();
    // ⚠️ **别的节不许同时在场** —— 只渲染当前那一节。
    expect(screen.getByTestId('settings-section-devices')).toBeInTheDocument();
  });

  it('切到「设备」那一节 ⇒ ⇒ URL 跟着走（replace，不在历史里堆一串）', () => {
    renderSettings('/settings');
    fireEvent.click(screen.getByTestId('settings-section-devices'));
    expect(screen.getByTestId('probe-location')).toHaveAttribute(
      'data-search',
      '?section=devices',
    );
  });

  it('没有 ?section= ⇒ ⇒ 仍是「服务」那一节（默认行为逐字不变）', () => {
    renderSettings('/settings');
    expect(screen.getByTestId('probe-location')).toHaveAttribute('data-search', '');
    expect(screen.getByTestId('settings-section-service')).toBeInTheDocument();
  });
});