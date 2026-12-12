/**
 * 渲染一块 **OpenUI Lang** 面 —— **官方** `@openuidev/react-lang` 的渲染器。
 *
 * ## 为什么是官方渲染器
 *
 * ⚠️ 协议层是**官方那一份**（@openuidev/lang-core 的解析器 ＋ 官方
 * `@openuidev/react-lang` 的 `Renderer`）⇒ ⇒ 桌面端**不自己画**组件树
 * ⇒ ⇒ 组件签名、状态、动作、错误**全按官方那一套**。
 *
 * ## ⚠️ 失败不许长得像成功
 *
 * 官方把解析结果交给 `onParseResult`（里面的 `meta.errors` 是**官方已经
 * 人话化**的错误）⇒ ⇒ 这一层**把它显示出来**
 * ⇒ ⇒ 「模型产出了一段解析不了的程序」不会长得像「什么都没发生」。
 *
 * ⚠️ **流式期间不报**：半截程序本来就会有错（缺参数、引用还没到）
 * ⇒ ⇒ 流式期间那些错**不是**最终结论 ⇒ ⇒ 只在**收流之后**报。
 */
import { useState } from 'react';
import { Renderer } from '@openuidev/react-lang';
import type { OpenUIError, ParseResult } from '@openuidev/react-lang';

import { openUiLibrary } from '../../lib/openui/catalog';

export interface OpenUiSurfaceProps {
  /** 这一条回复的**原文**（OpenUI Lang 程序）—— 原样喂给官方渲染器。 */
  response: string;
  /** 这一轮**还在流**（官方渲染器据此关掉交互）。 */
  isStreaming?: boolean;
  /** 官方解析结果回调（判据与读数用）。 */
  onParseResult?: (result: ParseResult | null) => void;
}

export function OpenUiSurface({ response, isStreaming, onParseResult }: OpenUiSurfaceProps) {
  const [errors, setErrors] = useState<string[]>([]);

  return (
    <div
      className="flex flex-col gap-2"
      data-testid="openui-surface"
      data-streaming={isStreaming ? 'true' : 'false'}
    >
      <Renderer
        response={response}
        library={openUiLibrary}
        isStreaming={isStreaming}
        onParseResult={(result) => {
          // ⚠️ **官方解析器的错**（`meta.errors` 已经是人话化的）⇒ ⇒ 显示它。
          setErrors((result?.meta.errors ?? []).map((err) => err.message));
          onParseResult?.(result);
        }}
        onError={(next: OpenUIError[]) => {
          // ⚠️ 官方运行时的错（查询/工具那一族）⇒ ⇒ 与解析错**合并**显示。
          setErrors((prev) => [...prev, ...next.map((err) => err.message)]);
        }}
      />
      {!isStreaming && errors.length > 0 ? (
        <div
          className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
          data-testid="openui-surface-errors"
        >
          {errors.map((message, index) => (
            <div key={index} data-testid="openui-surface-error">
              {message}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
