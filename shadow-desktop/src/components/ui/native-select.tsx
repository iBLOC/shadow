import * as React from 'react';

import { cn } from '@/lib/utils';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from './select';

/* ============================================================
 * NativeSelect —— **原生 <select> 的迁移适配层**（2026-12-17 菜单重建那一刀）
 * ============================================================
 *
 * ## 它是什么
 *
 * 桌面端曾有 **18 处原生 `<select>`（9 个文件）** ⇒ ⇒ 它们的弹层是
 * **浏览器画的那一块**（WebView2/Chromium 的原生控件）⇒ ⇒ 阴影、圆角、
 * 行高、滚动条**全部不受我们控制** ⇒ ⇒ 同一个界面里，组件库菜单与
 * 原生菜单**长得不一样**（用户原话：「整体重新设计菜单使用组件库组件」）。
 *
 * ⇒ ⇒ 这一层把**原生形状**（`<option>` 子节点 ＋ `onChange(e)`）
 *   接到**组件库的 Select 原语**上 ⇒ ⇒ 调用点只换标签名，语义逐字不变。
 *
 * ⚠️ **这是适配层，不是第二套组件库**：底下仍然是
 *   `@radix-ui/react-select`（本仓唯一的 Radix 菜单类底座，理由见 select.tsx）
 *   ⇒ ⇒ **不引第二套 UI 框架**。
 *
 * ## 为什么要留这一层（而不是把 18 处都改成 Select 的 API）
 *
 * 18 处里有 `<optgroup>`、有 `value=""` 的占位项、有 `disabled` 的 option、
 * 有 `onChange(e)` 里直接读 `e.target.value` 的写法
 * ⇒ ⇒ 一次性全改会把**行为**也一起改（Radix 不允许空串 value）
 *   ⇒ ⇒ 这一刀先把**长相**统一（视觉与可达性），
 *   行为逐字不动 ⇒ ⇒ 后续刀再把 18 处逐个改成 Select 原生 API。
 *
 * ## 三个必须知道的语义差
 *
 * ❶ **空串 value**：Radix 的 `<Select.Item>` **不接受空串**（会抛错）
 *    ⇒ ⇒ 这里用一个哨兵值（`__shadow_empty_option__`）把「空串」搬进搬出
 *    ⇒ ⇒ 调用点看到的 `e.target.value` 仍然是 `''`（逐字不变）。
 * ❷ **onChange 的事件**：原生事件是 `React.ChangeEvent<HTMLSelectElement>`，
 *    这里给的是一个**窄接口**（只有 `target.value`）⇒ ⇒ 调用点读 `e.target.value`
 *    照旧работает；读别的字段（比如 `e.target.selectedOptions`）会读不到
 *    ⇒ ⇒ 本仓 18 处**没有一处**读那些字段（已逐处核对）。
 * ❸ **不给 value 时选中第一枚**：原生 `<select>` 不给 `value` 时**选中第一项**
 *    （不是空值）⇒ ⇒ 不受控时这里取 `defaultValue ?? 第一枚候选`，逐字同构。
 *
 * ## 为什么值要挂到 DOM 上（`data-value`）
 *
 * ⚠️ **实读**（@radix-ui/react-select 2.4 的 `dist/index.mjs`）：候选项上只有
 * `role="option"` / `aria-labelledby` / `data-state` / `data-disabled`
 * ⇒ ⇒ **value 不在 DOM 里** ⇒ ⇒ 「这一档的候选里有没有那个模型 id」这句话
 * 在组件库面上**无处可读**。
 * ⇒ ⇒ 所以：**触发器挂 `data-value`（当前值）、每一枚候选挂 `data-value`（自己的值）**
 * ⇒ ⇒ 判据读的是**真值**（原生口径，不是 Radix 的哨兵）⇒ ⇒ e2e 与界面级判据
 * 也有一把同样的尺。
 */

const EMPTY_SENTINEL = '__shadow_empty_option__';

/** 窄接口 —— 原生 select 的 onChange 只用得上 `target.value`。 */
export interface NativeSelectChangeEvent {
  target: { value: string };
}

export interface NativeSelectProps {
  value?: string | number;
  defaultValue?: string | number;
  onChange?: (event: NativeSelectChangeEvent) => void;
  disabled?: boolean;
  className?: string;
  style?: React.CSSProperties;
  id?: string;
  title?: string;
  'data-testid'?: string;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  children?: React.ReactNode;
}

interface ParsedOption {
  /** **原生口径**的 value（空串就是空串 —— 哨兵只在交给 Radix 的那一刻才出现）。 */
  value: string;
  label: React.ReactNode;
  disabled: boolean;
}

interface ParsedGroup {
  label?: string;
  options: ParsedOption[];
}

/** 把原生 `<option>` / `<optgroup>` 子节点读成数据。 */
export function parseNativeSelectChildren(children: React.ReactNode): ParsedGroup[] {
  const groups: ParsedGroup[] = [];
  const walk = (nodes: React.ReactNode, group?: ParsedGroup) => {
    for (const node of React.Children.toArray(nodes)) {
      if (!React.isValidElement(node)) continue;
      const type = node.type;
      if (type === 'option') {
        const props = node.props as {
          value?: string | number;
          disabled?: boolean;
          children?: React.ReactNode;
        };
        const option: ParsedOption = {
          value: props.value === undefined ? '' : String(props.value),
          label: props.children,
          disabled: !!props.disabled,
        };
        if (group) group.options.push(option);
        else groups.push({ options: [option] });
      } else if (type === 'optgroup') {
        const props = node.props as { label?: string; children?: React.ReactNode };
        const g: ParsedGroup = { label: props.label, options: [] };
        groups.push(g);
        walk(props.children, g);
      }
    }
  };
  walk(children);
  return groups;
}

/** 原生 value → Radix value（空串 ⇄ 哨兵）。 */
export function toRadixValue(value: string | number | undefined): string | undefined {
  if (value === undefined) return undefined;
  const s = String(value);
  return s === '' ? EMPTY_SENTINEL : s;
}

/**
 * 原生 value → Radix value（**非空**那一档 —— 候选项的值不许是 undefined）。
 *
 * ⚠️ 为什么单开一个函数：`toRadixValue` 还要应付「没有值」那种 undefined
 *   （根上的 value 可以是 undefined）⇒ ⇒ 候选项那边拿它会得到
 *   `string | undefined` ⇒ ⇒ Radix 的 `Select.Item` 的 value 只收 `string`
 *   ⇒ ⇒ **类型不过**（TS2322，实测 2026-12-17）。
 */
export function toRadixItemValue(value: string): string {
  return value === '' ? EMPTY_SENTINEL : value;
}

/** Radix value → 原生 value（哨兵 → 空串）。 */
export function toNativeValue(value: string): string {
  return value === EMPTY_SENTINEL ? '' : value;
}

export function NativeSelect({
  value,
  defaultValue,
  onChange,
  disabled,
  className,
  style,
  id,
  title,
  children,
  ...rest
}: NativeSelectProps) {
  const groups = React.useMemo(() => parseNativeSelectChildren(children), [children]);

  // ⚠️ **不受控时的初值＝defaultValue，否则＝第一枚候选** —— 原生 `<select>`
  // 不给 value 时选中的是**第一项**（不是空值）⇒ ⇒ 这里逐字同构，
  // 否则「没给初值」这一格会从「选中第一项」退化成「空着」。
  const firstValue = groups[0]?.options[0]?.value ?? '';
  const [inner, setInner] = React.useState<string>(() => String(defaultValue ?? firstValue));
  const controlled = value !== undefined;
  const current = controlled ? String(value) : inner;

  const handleValueChange = React.useCallback(
    (next: string) => {
      const native = toNativeValue(next);
      if (!controlled) setInner(native);
      onChange?.({ target: { value: native } });
    },
    [controlled, onChange],
  );

  return (
    <Select
      value={toRadixValue(current)}
      onValueChange={handleValueChange}
      disabled={disabled}
    >
      {/* ⚠️ `data-value`＝**当前值**（原生口径）⇒ ⇒ 判据与 e2e 读的是真值。 */}
      <SelectTrigger
        className={cn('w-full', className)}
        style={style}
        id={id}
        title={title}
        data-value={current}
        {...rest}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {groups.map((group, gi) =>
          group.label ? (
            <SelectGroup key={`g-${gi}`}>
              <SelectLabel>{group.label}</SelectLabel>
              {group.options.map((option) => (
                <SelectItem
                  key={option.value}
                  value={toRadixItemValue(option.value)}
                  data-value={option.value}
                  disabled={option.disabled}
                >
                  {option.label}
                </SelectItem>
              ))}
            </SelectGroup>
          ) : (
            group.options.map((option) => (
              <SelectItem
                key={option.value}
                value={toRadixItemValue(option.value)}
                data-value={option.value}
                disabled={option.disabled}
              >
                {option.label}
              </SelectItem>
            ))
          ),
        )}
      </SelectContent>
    </Select>
  );
}
