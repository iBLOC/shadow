import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import { useState } from 'react';
import { NativeSelect } from '../../src/components/ui/native-select';
import { openOptions, selectValue, selectedValue, triggerOf } from './select';

/**
 * 这一份是 **抓手自己的判据** —— 「开／读／选」这把尺本身也要有牙：
 * 尺子坏了 ⇒ ⇒ 用它的那些判据会**一起绿**（失败长得像成功）⇒ ⇒
 * ⇒ ⇒ 尺子自己先被钉住。
 */

function Controlled({ onChange }: { onChange: (v: string) => void }) {
  const [v, setV] = useState('');
  return (
    <NativeSelect
      value={v}
      onChange={(e) => {
        setV(e.target.value);
        onChange(e.target.value);
      }}
    >
      <option value="">未设置</option>
      <option value="a">甲</option>
      <option value="b" disabled>乙</option>
    </NativeSelect>
  );
}

describe('下拉选择的判据抓手', () => {
  it('开、读、选三件事都成立', async () => {
    const onChange = vi.fn();
    render(<Controlled onChange={onChange} />);
    const trigger = triggerOf(document.body);
    expect(selectedValue(trigger)).toBe('');
    const opts = await openOptions(trigger);
    expect(opts.map((o) => o.value)).toEqual(['', 'a', 'b']);
    expect(opts[2].disabled).toBe(true);
    expect(opts[1].label).toContain('甲');
    await selectValue(trigger, 'a');
    expect(onChange).toHaveBeenCalledWith('a');
    expect(selectedValue(trigger)).toBe('a');
  });

  it('不受控：不给 value 时选中第一枚候选（原生语义）', () => {
    render(
      <NativeSelect>
        <option value="">未设置</option>
        <option value="a">甲</option>
      </NativeSelect>,
    );
    expect(selectedValue(triggerOf(document.body))).toBe('');
  });

  it('⚠️ 负控：选一枚**不存在**的候选 ⇒ ⇒ 必须当场说清（不许静默选错一枚）', async () => {
    render(
      <NativeSelect value="">
        <option value="">未设置</option>
        <option value="a">甲</option>
      </NativeSelect>,
    );
    const trigger = triggerOf(document.body);
    await expect(selectValue(trigger, 'zzz')).rejects.toThrow(/zzz/);
  });
});
