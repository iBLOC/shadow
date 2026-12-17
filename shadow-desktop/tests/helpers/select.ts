/**
 * 「下拉选择」的判据抓手 —— **开、读、选**三件事的同一把尺。
 *
 * ## 为什么需要它
 *
 * 2026-12-17 菜单整体重建那一刀把桌面端 **18 处原生 `<select>`** 换成了
 * 组件库的 Select（Radix 底座 ＋ 我们的菜单语言）⇒ ⇒ **判据面跟着换了形状**：
 * · 原生面：`select.options` / `select.value` / `userEvent.selectOptions`
 * · 组件库面：**触发器（role=combobox）＋ 弹层里的候选项（role=option）**
 *
 * ⇒ ⇒ 这一份把「怎么开、怎么读候选、怎么选、怎么读当前值」收成**四个函数**
 * ⇒ ⇒ 各处判据不必各写一套「开弹层」的仪式 ⇒ ⇒ **也不会各写各的错**。
 *
 * ## 读数从哪来（不许凭空捏造）
 *
 * ⚠️ Radix 的候选项**不把 value 放进 DOM**（实读 @radix-ui/react-select 2.4 的
 * `dist/index.mjs`：Item 上只有 role/aria-labelledby/data-state/data-disabled，
 * **没有 data-value**）⇒ ⇒ 「这一档的候选里有没有那个模型 id」这种断言
 * **在组件库面上无处可读**。
 * ⇒ ⇒ 所以 NativeSelect 在**触发器与每一枚候选**上都挂了 `data-value`
 * （原生口径的值，不是 Radix 的哨兵）⇒ ⇒ 判据读的是**真值**，不是猜的。
 *
 * ## 为什么用 `fireEvent.click` 而不是 `userEvent.click`
 *
 * ⚠️ **实读 Radix 的事件契约**（@radix-ui/react-select 2.4）：
 * · 触发器：`onPointerDown` 要求 `pointerType === 'mouse'` 才开；
 *   `onClick` 则在 `pointerTypeRef.current !== 'mouse'` 时开
 *   ⇒ ⇒ 那个 ref 的**初值是 'touch'** ⇒ ⇒ **单发一个 click 就会开**。
 * · 候选项：同构 ⇒ ⇒ `onClick`（ref 仍是 'touch'）会选中。
 * ⇒ ⇒ `userEvent.click` 会先发 `pointerdown`（把 ref 改成 'mouse'）
 *   ⇒ ⇒ 触发器改由 pointerdown 开 ⇒ ⇒ 随后 user-event 的 mousedown 把焦点
 *   抢回触发器 ⇒ ⇒ 弹层被「焦点跑到外面」关掉 ⇒ ⇒ **在 jsdom 里点不开**。
 * ⇒ ⇒ 所以这里用 `fireEvent.click`（仓库既有写法：tests/pages/WorkflowStudioPage.test.tsx）。
 * ⚠️ 真浏览器里那条路是通的（实拍证据：Playwright 真渲染的改后截图里下拉弹层开着）。
 */

import { expect } from 'vitest';
import { fireEvent, waitFor } from '@testing-library/react';

/** 弹层里的一枚候选。 */
export interface OptionInfo {
  /** 原生口径的 value（空串＝「没选」那一项）。 */
  value: string;
  /** 候选的可见文字。 */
  label: string;
  /** 这一枚此刻不可选。 */
  disabled: boolean;
}

/**
 * 触发器 —— 组件库 Select 的按钮（Radix 给它 `role="combobox"`）。
 *
 * ⚠️ **为什么按 role 找而不是按 tagName** —— 换装之后页面上**再没有原生
 * `<select>`** ⇒ ⇒ 判据若还找 `select` 元素 ⇒ ⇒ 「找得到」这件事本身就
 * 变成了假话（找不到时才会红）⇒ ⇒ 找**角色**才是找**控件**。
 */
export function triggerOf(scope: ParentNode): HTMLElement {
  const el = scope.querySelector<HTMLElement>('[role="combobox"]');
  if (!el) {
    throw new Error('这个范围内没有下拉选择的触发器（role=combobox）');
  }
  return el;
}

/** 当前值 —— 触发器上的 `data-value`（原生口径）。 */
export function selectedValue(trigger: HTMLElement): string {
  return trigger.getAttribute('data-value') ?? '';
}

/** 已经打开着的弹层里的候选清单（不负责开）。 */
export function readOptions(): OptionInfo[] {
  return [...document.querySelectorAll<HTMLElement>('[role="option"]')].map((el) => ({
    value: el.getAttribute('data-value') ?? '',
    label: (el.textContent ?? '').trim(),
    disabled: el.getAttribute('aria-disabled') === 'true',
  }));
}

/** 打开弹层 ⇒ ⇒ 返回候选清单。 */
export async function openOptions(trigger: HTMLElement): Promise<OptionInfo[]> {
  fireEvent.click(trigger);
  await waitFor(() => {
    expect(document.querySelectorAll('[role="option"]').length).toBeGreaterThan(0);
  });
  return readOptions();
}

/**
 * 关掉此刻开着的弹层。
 *
 * ⚠️ **为什么必须有这一步** —— 实读 Radix 的实现：每个 Select 根**各有各的**
 *   open 状态 ⇒ ⇒ **两个弹层可以同时开着** ⇒ ⇒ 两个弹层的候选项**同时留在
 *   DOM 里** ⇒ ⇒ `readOptions()`（document 范围地读）读到的是**串台**的清单
 *   ⇒ ⇒ 读第二个下拉之前必须先关掉第一个。
 * ⚠️ 按 Escape 收尾（Radix 的 DismissableLayer 认它）⇒ ⇒ 弹层关掉后
 *   `[role="option"]` 归零 ⇒ ⇒ 这一格等的是「真的关掉了」。
 */
export async function closeOptions(trigger: HTMLElement): Promise<void> {
  fireEvent.keyDown(trigger, { key: 'Escape' });
  await waitFor(() => {
    expect(document.querySelectorAll('[role="option"]').length).toBe(0);
  });
}

/**
 * 选一枚候选（**按 value**，不按文字）。
 *
 * ⚠️ **为什么按 value 而不是按文字** —— 候选的**文字**是给人看的标签
 * （「Qwen2.5 7B Instruct」），**值**才是那枚候选的身份（模型 id）
 * ⇒ ⇒ 判据要钉的是**身份** ⇒ ⇒ 按文字钉会随文案改写而失真。
 */
export async function selectValue(trigger: HTMLElement, value: string): Promise<void> {
  const options = await openOptions(trigger);
  if (!options.some((o) => o.value === value)) {
    throw new Error(
      `下拉里没有 value=${JSON.stringify(value)} 的候选（现有：${options
        .map((o) => o.value)
        .join(', ')}）`,
    );
  }
  const el = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (o) => (o.getAttribute('data-value') ?? '') === value,
  );
  if (!el) throw new Error(`value=${JSON.stringify(value)} 的候选节点不见了`);
  fireEvent.click(el);
  await waitFor(() => {
    expect(trigger.getAttribute('data-state')).not.toBe('open');
  });
}
