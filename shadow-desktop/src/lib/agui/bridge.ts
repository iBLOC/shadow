import { pickReportPayload } from '../clientTools';
import type { ClientToolRegistry } from '../clientTools';
import { buildAguiUserContent } from './client';
import type { AguiInlineFile } from './client';
import type { AguiContentPart, AguiTool } from './types';
import type { ClientToolOutcome } from './toolOutcomeGate';
import { failedOutcome } from './toolOutcomeGate';

/**
 * 桌面端 ⇒ ⇒ AG-UI 的**形状转换**（这一层唯一干这件事的地方）。
 *
 * ⚠️ **为什么单独一层**：页面里散着两处形状转换（工具清单 ＋ 用户内容）
 * ⇒ ⇒ 换协议时它们会各改各的 ⇒ ⇒ 这一层把它们钉在一起 ⇒ ⇒ 判据也钉在这里。
 */

/**
 * 设备工具清单 ⇒ ⇒ AG-UI 的**扁平**形状。
 *
 * ⚠️ AG-UI 的工具是 `{name, description?, parameters?}`（**不套 function**）
 * ⇒ ⇒ 端脑自己再包成 OpenAI 形状（端脑那一侧有判据钉着）⇒ ⇒ 两端各包一次是
 * **两处真相** ⇒ ⇒ 客户端这一处**不许**包。
 */
export function toAguiTools(registry: ClientToolRegistry): AguiTool[] {
  return registry.names.map((name) => {
    const tool = registry.lookup(name)!;
    return {
      name: tool.name,
      ...(tool.description ? { description: tool.description } : {}),
      parameters: tool.parameters ?? { type: 'object', properties: {} },
    };
  });
}

/** 一张待发的图片（**data URL**）。 */
export interface StagedImage {
  id: string;
  dataUrl: string;
}

const DATA_URL = /^data:([a-z0-9.+-]+\/[a-z0-9.+-]+);base64,([a-z0-9+/=\s]*)$/i;

/**
 * data URL ⇒ ⇒ （MIME ＋ base64）。
 *
 * ⚠️ **形状不对 ⇒ 响亮地拒**（端脑那侧也是响亮地拒）⇒ ⇒ **不许**静默丢图
 * ⇒ ⇒ 丢了图用户只看到「它没看我发的东西」。
 */
export function parseDataUrl(dataUrl: string): AguiInlineFile {
  const m = DATA_URL.exec(dataUrl.trim());
  if (!m) throw new Error('staged image is not a base64 data URL');
  return { mediaType: m[1].toLowerCase(), base64: m[2].replace(/\s+/g, '') };
}

/**
 * 这一轮的用户内容（文本 ＋ **内联**图片）—— AG-UI 规范形状。
 *
 * ⚠️ **只给内联、不给远程 URL**：端脑**不去拉**远程 URL ⇒ ⇒ 客户端必须内联字节
 * ⇒ ⇒ 这一层只提供「内联」这一种入口。
 */
export function buildAguiUserParts(
  text: string,
  images: StagedImage[] = [],
  /** 第 i 张图归档后的资料库引用（归档失败的没有 ⇒ 那一张不带）。 */
  artifactIds?: ReadonlyMap<number, string>,
): AguiContentPart[] {
  const files = images.map((img, index) => ({
    ...parseDataUrl(img.dataUrl),
    artifactId: artifactIds?.get(index),
  }));
  return buildAguiUserContent(text, files);
}

/**
 * 设备工具跑完 ⇒ ⇒ 交回端脑的那一句。
 *
 * ⚠️ **只把 `report` 那一句交出去**（组件树是给界面的）⇒ ⇒ 与 legacy 路
 * 同一条规则（`pickReportPayload`）⇒ ⇒ 两端模型看到的形状一致。
 * ⚠️ **失败必须带 error** ⇒ ⇒ 不能只把失败原因塞进 content。
 *
 * ⚠️⚠️ **官方 fixed schema 的信封**（2026-11-18 这一刀）：官方
 * `a2ui-middleware` v0.0.16 写的是「**backend tools** return an
 * `a2ui_operations` envelope」⇒ ⇒ 端脑在 **TOOL_CALL_RESULT** 上读它
 * ⇒ ⇒ 把它 paint 成 activity ⇒ ⇒ 我们没有那个 TS 中间件 ⇒ ⇒ 这一段
 * 就是它在**客户端这一侧**的等价物。
 *
 * ⇒ ⇒ 结果里带 A2UI 面 ⇒ ⇒ **回传时把官方信封一起带上**
 * （`{"a2ui_operations":[ …ops… ]}`）⇒ ⇒ 端脑画得出面 ⇒ ⇒ 客户端
 * **不必再走一次 A2A 取数**。
 *
 * ⚠️ **模型看不到信封**：端脑落账给模型时**剥掉**它（那边有判据钉着）
 * ⇒ ⇒ 两端「组件树不进模型上下文」这条规则**继续成立**。
 * ⚠️ **与移动端 `lib/agui/agui_bridge.dart` 逐字对等**（同口径 ⇒ 端脑改一处，
 *   两端都要改，且**改漏了会当场红**）。
 */
export function toToolOutcome(
  ok: boolean,
  result: unknown,
  errorText?: string,
): ClientToolOutcome {
  if (!ok) return failedOutcome(errorText ?? 'tool failed');
  const payload = pickReportPayload(result);
  const enriched = withA2uiEnvelope(payload, result);
  if (typeof enriched === 'string') return { ok: true, content: enriched };
  try {
    return { ok: true, content: JSON.stringify(enriched ?? null) };
  } catch {
    // 序列化不了 ⇒ ⇒ 说清是什么，不要让模型收到「undefined」。
    return { ok: true, content: '[tool result is not serializable]' };
  }
}

/**
 * 把**官方 fixed schema 的信封**加进要回传的那份（面 ⇒ 信封）。
 *
 * ⚠️ **官方形状**（`@ag-ui/a2ui-middleware` v0.0.16 的 `A2UI_OPERATIONS_KEY`
 * ＋ `Oe()`）：`{"a2ui_operations": [ …ops… ]}` ⇒ ⇒ 端脑按同一个键解。
 *
 * ⚠️ **ops 从哪来**：工具结果里的 `a2ui_operations`（**桌面端那条**由
 * `requestA2uiSurface` 直接给出 —— 那是官方 SDK 解出来的 A2UI v1.0 消息）
 * ⇒ ⇒ **移动端那条**是从 `a2ui_events` 经同一套口径转出来的
 * ⇒ ⇒ 两端**信封形状逐字一致**，端脑只认**一个**键。
 *
 * ⚠️ **没有面就原样返回** ⇒ ⇒ 普通工具的结果**一字不改**。
 * ⚠️ **与移动端逐字对等**（`shadow-mobile/lib/agui/agui_bridge.dart` 的
 *   `_withA2uiEnvelope`）。
 */
function withA2uiEnvelope(payload: unknown, rawResult: unknown): unknown {
  if (!isRecordLike(rawResult)) return payload;
  const ops = rawResult['a2ui_operations'];
  if (!Array.isArray(ops) || ops.length === 0) return payload;
  const out: Record<string, unknown> = {};
  if (isRecordLike(payload)) {
    for (const [k, v] of Object.entries(payload)) out[k] = v;
  }
  out['a2ui_operations'] = ops;
  return out;
}

/** 「这是个普通对象吗」—— 本地一份（**不去 import 协议层**：那个模块会拖
 * 官方 React 渲染器 ⇒ ⇒ 模块求值时就要 HTMLElement ⇒ ⇒ node 环境不许
 * 静态 import 它 —— 见 `clientTools.ts` 文件头那条纪律）。 */
function isRecordLike(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
