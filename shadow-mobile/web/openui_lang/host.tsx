/**
 * WebView 里的**宿主** —— 官方 `Renderer` ＋ 与 Dart 的桥。
 *
 * ## 这一层是「移动端特有」的那一半
 *
 * ⚠️ 桌面端那一半（`shadow-desktop/src/components/chat/OpenUiSurface.tsx`）
 * 直接把组件树画进 React 树 ⇒ ⇒ 移动端**不能**那样做（Flutter 进程里没有
 * React）⇒ ⇒ 移动端把官方渲染器**放进 WebView**，Dart 与 JS 之间用
 * **JavaScriptChannel** 对话。
 *
 * ## 桥的两条方向
 *
 * · **Dart → JS**：`window.shadowOpenUi.setProgram(text, streaming)`
 *   （Dart 侧用 `runJavaScript` 调它）。
 * · **JS → Dart**：`window.flutterBridge.postMessage(JSON.stringify(...))`
 *   （Dart 侧用 `addJavaScriptChannel('flutterBridge')` 收它）。
 *
 * ⚠️ **为什么用官方 `Renderer` 而不是自己画**：官方渲染器按官方那套规则
 * 解析与求值（组件树 / 状态 / 动作 / 错误）⇒ ⇒ 移动端**不自己画**组件树
 * ⇒ ⇒ 协议漂移只可能发生在官方那一侧。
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
import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Renderer } from '@openuidev/react-lang';
import type { OpenUIError, ParseResult } from '@openuidev/react-lang';

import { openUiLibrary } from './catalog';

/** JS → Dart 的通道名（**必须与 Dart 侧 addJavaScriptChannel 的名字逐字一致**）。 */
export const BRIDGE_CHANNEL = 'flutterBridge';

/** 官方渲染结果 ⇒ 回报给 Dart 的那一份（**形状逐字固定**）。 */
export interface OpenUiFrameReport {
  /** 这一份的 kind。 */
  kind: 'ready' | 'frame';
  /** 组件根的类型名（TaskCard / AgentStatusIndicator / null）。 */
  rootType: string | null;
  /** 官方解析器的错误条数（**官方判据**，不是我们自己数的）。 */
  errorCount: number;
  /** 官方解析器的人话化错误。 */
  errors: string[];
  /** 收到这一份时的宿主时钟（ms）—— 用来量「渲染段」延迟。 */
  at: number;
  /** 官方渲染器是否把卡片**真的画上屏**了（DOM 里有节点）。 */
  painted: boolean;
  /** 这一段是否还在流（false = 收流后的最终结论）。 */
  streaming: boolean;
}

/** Dart → JS 的入口（Dart 侧 `runJavaScript` 调它）。 */
declare global {
  interface Window {
    shadowOpenUi?: {
      setProgram: (text: string, streaming: boolean) => void;
    };
  }
}

/**
 * **还没挂上 React 时先存着的那一段程序**。
 *
 * ⚠️ **为什么要有这一格**：宿主的「页面加载完了」回调（`onPageFinished`）
 * **可能早于** React 的第一次提交 ⇒ ⇒ 那一刻 `window.shadowOpenUi` 还不存在
 * ⇒ ⇒ 宿主那句 `window.shadowOpenUi && …` 会**短路** ⇒ ⇒ ⇒ **程序被静默
 * 丢掉** ⇒ ⇒ 「面没画出来」会**长得像「模型没产出程序」**。
 *
 * ⇒ ⇒ 所以两件事都要做：**API 同步挂上** ＋ **先到的程序存着**。
 */
let pendingProgram: { text: string; streaming: boolean } | null = null;

/** React 那边的「真的把程序画上去」入口（React 挂好之后才有）。 */
let applyProgram: ((text: string, streaming: boolean) => void) | null = null;

function postToDart(report: OpenUiFrameReport): void {
  const bridge = (window as unknown as { flutterBridge?: { postMessage: (s: string) => void } })
    .flutterBridge;
  if (!bridge) return;
  try {
    bridge.postMessage(JSON.stringify(report));
  } catch {
    // ⚠️ **回报失败不许把面弄崩** —— 界面照旧画，只是这一份读数丢了。
  }
}

/** 官方渲染器的挂载点。 */
function OpenUiSurface({
  response,
  isStreaming,
  onParseResult,
}: {
  response: string;
  isStreaming: boolean;
  onParseResult?: (result: ParseResult | null) => void;
}) {
  const [errors, setErrors] = useState<string[]>([]);

  return (
    <div className="oc-surface" data-testid="openui-surface" data-streaming={isStreaming ? 'true' : 'false'}>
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
        <div className="oc-errors" data-testid="openui-surface-errors">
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

export function mountOpenUiSurface(container: HTMLElement): void {
  // ⚠️ **React 19 的 `createRoot`** —— 官方渲染器是 React 组件 ⇒ ⇒ 这一侧
  // 必须有 React 运行时 ⇒ ⇒ 它被打进**同一份 bundle**（不是 CDN ⇒ ⇒ 离线可用）。
  const root = createRoot(container);
  const lastParse = { current: null as ParseResult | null };

  // ⚠️⚠️ **API 同步挂上（不许等 React 的第一次提交）** —— 宿主的「页面加载完了」
  // 回调**可能早于** React 的第一次提交 ⇒ ⇒ 那一刻 API 还不存在 ⇒ ⇒ 宿主
  // 那句 `window.shadowOpenUi && …` 会**短路** ⇒ ⇒ ⇒ **程序被静默丢掉**
  // ⇒ ⇒ 「面没画出来」长得像「模型没产出程序」⇒ ⇒ 这是**真机那一格**才
  // 撞出来的那一刀（宿主级 jsdom 那一族**喂得早** ⇒ ⇒ 撞不到）。
  window.shadowOpenUi = {
    setProgram: (text: string, nextStreaming: boolean): void => {
      pendingProgram = { text, streaming: nextStreaming };
      if (applyProgram) applyProgram(text, nextStreaming);
    },
  };

  const report = (painted: boolean, streaming: boolean): void => {
    const result = lastParse.current;
    const errors = (result?.meta.errors ?? []).map((err) => err.message);
    postToDart({
      kind: 'frame',
      rootType: result?.root ? result.root.typeName : null,
      errorCount: errors.length,
      errors,
      at: Date.now(),
      painted,
      streaming,
    });
  };

  const App = (): JSX.Element => {
    const [response, setResponse] = useState('');
    const [isStreaming, setIsStreaming] = useState(true);

    useEffect(() => {
      // ⚠️ **React 挂好了 ⇒ ⇒ 真的把程序画上去的那条路有了** ⇒ ⇒ 先存着的
      // 那一段**立刻**补喂（不许丢）。
      applyProgram = (text: string, nextStreaming: boolean): void => {
        setResponse(text);
        setIsStreaming(nextStreaming);
      };
      if (pendingProgram) {
        applyProgram(pendingProgram.text, pendingProgram.streaming);
      }
      postToDart({
        kind: 'ready',
        rootType: null,
        errorCount: 0,
        errors: [],
        at: Date.now(),
        painted: false,
        streaming: true,
      });
      return () => {
        applyProgram = null;
      };
    }, []);

    useEffect(() => {
      // ⚠️ **「画上屏」不是「解析出来了」** —— 解析出组件树 ≠ DOM 里有节点
      // ⇒ ⇒ 这里**轮询** DOM（不是查一次）⇒ ⇒ 因为 React 的提交时刻**不
      // 保证**在这一次 effect 之后 ⇒ ⇒ 查一次会**误报没画上** ⇒ ⇒ ⇒ 「面没
      // 画出来」长得像「模型没产出程序」。
      //
      // ⚠️ **最多轮 40 次 × 16 ms**（≈ 640 ms）⇒ ⇒ 超时之后**如实**报
      // 「没画上」⇒ ⇒ 不许无限等 ⇒ ⇒ 不许把「等不到」说成「画上了」。
      let tries = 0;
      let handle = 0;
      const check = (): void => {
        const painted =
          container.querySelector('[data-testid="openui-task-card"], [data-testid="openui-agent-status"]') !== null;
        if (painted || tries >= 40) {
          report(painted, isStreaming);
          return;
        }
        tries += 1;
        handle = window.setTimeout(check, 16);
      };
      handle = window.setTimeout(check, 0);
      return () => window.clearTimeout(handle);
    }, [response, isStreaming]);

    return (
      <OpenUiSurface
        response={response}
        isStreaming={isStreaming}
        onParseResult={(result) => {
          lastParse.current = result;
          report(false, isStreaming);
        }}
      />
    );
  };

  root.render(<App />);
}
