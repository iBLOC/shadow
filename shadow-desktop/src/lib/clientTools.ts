import { useThemeStore } from '../stores/themeStore';
// ⚠️ **为什么 lib 层要 i18n** ——
// ① `show_a2ui_surface` 的 `report` 那一句**用户看得见**（结果卡片会渲染它）
//    ⇒ ⇒ 它必须走**真的** i18n（`src/i18n/*.json`）
//    ⇒ ⇒ 不能在 lib 里另抄一份字典（两份迟早漂 ⇒ 漂了就是「英文用户看到中文」）；
// ② 这个文件本来就直接用**全局 store**（`useThemeStore`）
//    ⇒ ⇒ 拿全局 i18n 实例是同一层级的依赖，不是破例。
//
// ⚠️ **为什么 import 的是 `../i18n/core` 而不是 `../i18n`** ——
// `../i18n` 那一侧带 **React 绑定**（`initReactI18next`）⇒ ⇒ lib 被拖上 React
// ⇒ ⇒ 而测试里 **35 个文件各自 mock 了一份 react-i18next**（多数**没有**
// `initReactI18next`）⇒ ⇒ 谁 import 谁炸（模块加载即失败）。
// `core` 是**同一个实例**、只是不带 React（见 `src/i18n/core.ts` 的文件头）。
import { ensureI18n } from '../i18n/core';
// ⚠️ **为什么契约类型用 i18next 自己的 `TOptions`** —— i18next 27 起，
// `t` 的类型是**重载＋泛型**的（`TFunction`），返回类型也不再是纯 `string`
// ⇒ ⇒ **自己声明一个 `(key, opts?) => string` 去接它，接不住**（TS2345）。
// ⇒ ⇒ 契约直接用上游的 `TOptions`（options **必填**）⇒ ⇒ 形状与上游一致。
import type { TOptions } from 'i18next';
import { encephalonClient } from './encephalonClient';
import type {
  BookkeepingEntry,
  BookkeepingEntryDraft,
  BookkeepingLedger,
} from './encephalonClient';
import { safeInvokeOrThrow } from './tauriSafe';
import {
  describeDisposition,
  formatCuError,
  isCuErrorPayload,
  type CuDisposition,
  type CuOutcome,
} from './cuErrors';
import { weatherClient } from './weatherClient';
// ⚠️ **资料库的归档那一半**（2026-11-20，与移动端同一刀的桌面半边）——
// 文档面客户端（海马体 /api/documents/*，`kind=artifact`）。
// 单例在调用时才读 store（地址／钥匙／租户），模块加载无副作用
// ⇒ node 环境的判据 import 本文件不受影响。
import { documentsClient } from './documentsClient';
import { turnAttachmentArtifactIds } from './chatAttachmentArtifacts';
// ⚠️⚠️ **协议层不静态 import** —— a2uiClient / a2uiProtocol 会拖进官方 React
//   渲染器（@a2ui/react），而它在**模块求值**时就要 HTMLElement
//   ⇒ ⇒ node 环境（没有 DOM）里静态 import 它 ⇒ 直接 ReferenceError
//   ⇒ ⇒ 这一份被 src/lib/agui/bridge.ts import ⇒ ⇒ node 环境里的判据
//   （例：src/lib/agui/__tests__/agui.live.test.ts）会在**收集阶段**就炸。
//   ⇒ ⇒ 只在**真调这个工具**时才动态加载（浏览器 / jsdom 里才有 DOM）。
import type { ToolField } from '../components/chat/ClientToolForm';
import type { OpenAiTool, ToolParameters } from './encephalonClient';

/**
 * **客户端工具** —— 在**用户这台设备上**执行的那一半。
 *
 * 大脑的 `tool_call` SSE 事件带着工具名和参数。工具分两种：
 * - **大脑本地工具**（`encephalon::tools`）：改大脑自己的状态；
 * - **客户端工具**（本文件）：改**用户眼前这台设备**的状态 —— 主题色、
 *   明暗、窗口、剪贴板、通知。
 *
 * 客户端执行完把结果回传大脑（`encephalonClient.reportToolResult`），
 * 大脑再把结果喂回模型 —— 这一整条闭环就是「模型自己让客户端换主题」。
 *
 * 与移动端的关系：两端各有一份注册表，因为**能做什么由设备决定**
 * —— 手机没有窗口可最小化，桌面端没有麦克风权限可申请。
 */
export interface ClientTool {
  /** 工具名 —— 大脑点名用的那一个。 */
  name: string;

  /** 一句话说明这个工具干什么（显示在卡片上）。 */
  description: string;

  /** 要用户点头才执行吗？ */
  requiresApproval?: boolean;

  /**
   * 要用户先补输入才执行吗？
   *
   * 为 true 时客户端先渲染一个表单（`ClientToolForm`），拿到用户填的
   * 内容再执行 —— 字段声明在 [fields] 里；留空则退回单个文本框。
   */
  collectsInput?: boolean;

  /** 表单字段声明（`collectsInput` 为 true 时用）。 */
  fields?: ToolField[];

  /**
   * 参数的 **JSON Schema** —— **告诉模型这个工具吃什么**。
   *
   * 没有它，模型只知道有 `set_theme` 这个工具，不知道它要一个 `color`
   * 还是 `dark` ⇒ 只能瞎猜，或者干脆不调。
   *
   * ⚠️ **和 [fields] 不是一回事**：`fields` 描述的是**输入框**（UI 变体），
   * 这里描述的是**参数**（JSON Schema）。两个都要有，各管各的。
   */
  parameters?: ToolParameters;

  /**
   * 真正干活的地方。**抛异常 = 执行失败**（错误会回传给大脑，
   * 这样模型知道自己这条路走不通，而不是卡在等结果上）。
   */
  execute(
    args: Record<string, unknown>,
    ctx: ClientToolContext,
  ): Promise<unknown>;
}

/** 执行客户端工具时需要的东西。 */
export interface ClientToolContext {
  /** 用户在表单里填的内容（没有表单就是 undefined）。 */
  input?: Record<string, unknown>;
  /**
   * 这次工具调用的**稳定 id**（同一次调用重试/重批复用同一个）。
   * 记账的 `clientEntryId` 由它派生 ⇒ ⇒ 网络失败重试不会重复入账。
   */
  toolCallId?: string;
}

/** 客户端工具注册表 —— 工具名 → 工具。 */
export class ClientToolRegistry {
  private readonly tools = new Map<string, ClientTool>();

  register(tool: ClientTool): this {
    this.tools.set(tool.name, tool);
    return this;
  }

  lookup(name: string): ClientTool | undefined {
    return this.tools.get(name);
  }

  supports(name: string): boolean {
    return this.tools.has(name);
  }

  get names(): string[] {
    return [...this.tools.keys()];
  }
}

/**
 * 一份工具结果有**两个读者**：**界面**（要整棵组件树）与**模型**（要一句话）。
 *
 * ⚠️ 把组件树原样喂回模型 ⇒ 模型上下文被一堆 JSON 淹了 ⇒ ⇒
 * 这里只把 `report` 那一句交出去 ⇒ ⇒ 界面那份仍然完整。
 *
 * ⚠️ **产物引用（`artifacts`）跟着 report 一起过去**（2026-11-20 资料库
 * 那一刀）：只有 id／mime／名字的引用清单（几十字节），**没有 base64**
 * ⇒ ⇒ 大脑把它逐字落进 `[tool_result]` 轮文本 ⇒ ⇒ 重开会话时客户端
 * 据此按引用取回字节。**与移动端 `pickReportPayload` 同一处规则**。
 *
 * ⚠️ 没有 `report` 的工具**原样回传**（别把别人的结果改形状）。
 */
export function pickReportPayload(result: unknown): unknown {
  if (result && typeof result === 'object' && !Array.isArray(result)) {
    const report = (result as { report?: unknown }).report;
    if (typeof report === 'string' && report.trim() !== '') {
      const refs = artifactRefsOf(result);
      return { report, ...(refs.length > 0 ? { artifacts: refs } : {}) };
    }
  }
  return result;
}

/** 工具结果里的**产物引用**（`{ artifacts: [{ id, mime, name, size? }] }`）。 */
export interface ArtifactRef {
  id: string;
  mime: string;
  name: string;
  size?: string;
}

/** 抽产物引用清单 —— **只有引用，永无 base64**；认不出的条目跳过。 */
export function artifactRefsOf(result: unknown): ArtifactRef[] {
  if (!result || typeof result !== 'object' || Array.isArray(result)) return [];
  const artifacts = (result as { artifacts?: unknown }).artifacts;
  if (!Array.isArray(artifacts)) return [];
  const out: ArtifactRef[] = [];
  for (const item of artifacts) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const id = (item as { id?: unknown }).id;
    if (typeof id !== 'string' || id === '') continue;
    const mimeRaw = (item as { mime?: unknown }).mime;
    const nameRaw = (item as { name?: unknown }).name;
    const sizeRaw = (item as { size?: unknown }).size;
    out.push({
      id,
      mime: typeof mimeRaw === 'string' ? mimeRaw : '',
      name: typeof nameRaw === 'string' ? nameRaw : '',
      ...(typeof sizeRaw === 'string' && sizeRaw !== '' ? { size: sizeRaw } : {}),
    });
  }
  return out;
}

/**
 * **参考图 ⇒ data URL**（2026-11-26）—— 与移动端同一份形状。
 *
 * ⚠️ `data:` URL 原样；`artifact:<id>` ⇒ 取回资料库那份；
 * ⚠️ `last`（用户刚发的那张）**桌面端取不到** ⇒ ⇒ 明确失败（不许悄悄
 * 按文生图跑 ⇒ ⇒ 那会让用户以为「按这张图生成的」）。
 */
async function resolveReferenceImage(spec: string): Promise<string | null> {
  if (spec.startsWith('data:')) return spec;
  if (spec.startsWith('artifact:')) {
    const id = spec.slice('artifact:'.length).trim();
    if (!id) return null;
    try {
      const content = await documentsClient.download(id);
      const mime = content.mime || 'image/png';
      return `data:${mime};base64,${bytesToBase64(content.bytes)}`;
    } catch {
      return null;
    }
  }
  return null;
}

/** **字节 ⇒ base64**（浏览器面自带 `btoa`）。 */
function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** 图片生成工具（`generate_image`）执行结果里的**一张图片附件**。 */
export interface GeneratedImageAttachment {
  /** data URL（`data:image/png;base64,…`）—— 直接给 `<img src>` 用。 */
  url: string;
  /** `"WxH"`（大脑回的实际尺寸；拿不到就空串）。 */
  size: string;
}

/**
 * 从工具执行结果里抽**图片附件**（`{ images: [{ b64, size, mime? }] }`）。
 *
 * ⚠️ **shape 是两端共用的契约**（桌面 `ToolCallMessageCard` 与移动
 * `tool_call_card` 都吃它）⇒ ⇒ 改这里必须连移动端一起改
 * （`check-client-tools.mjs` 盯的是参数表，渲染形状靠这条注释守）。
 *
 * ⚠️ 认不出的条目**跳过**（不抛）—— 一张坏图不该把整块结果画崩。
 */
export function imageAttachmentsOf(result: unknown): GeneratedImageAttachment[] {
  if (!result || typeof result !== 'object' || Array.isArray(result)) return [];
  const images = (result as { images?: unknown }).images;
  if (!Array.isArray(images)) return [];
  const out: GeneratedImageAttachment[] = [];
  for (const item of images) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const b64 = (item as { b64?: unknown }).b64;
    if (typeof b64 !== 'string' || b64 === '') continue;
    const mimeRaw = (item as { mime?: unknown }).mime;
    const mime = typeof mimeRaw === 'string' && mimeRaw !== '' ? mimeRaw : 'image/png';
    const sizeRaw = (item as { size?: unknown }).size;
    const size = typeof sizeRaw === 'string' ? sizeRaw : '';
    out.push({ url: `data:${mime};base64,${b64}`, size });
  }
  return out;
}

/**
 * 工具结果里**按引用**的图片条目 —— 只有 `artifactId`（字节在资料库里），没有 b64。
 *
 * ⚠️ **shape 是两端共用的契约**（移动端孪生：`shadow-mobile/lib/services/
 * client_tools/client_tool_registry.dart` 的 `artifactImageRefsOf`）
 * ⇒ ⇒ 改这里必须连移动端一起改。
 *
 * ⚠️ **同时带 b64 的条目不进来** —— 现场生成的图两个都有 ⇒ ⇒ b64 那一支
 * 已经画了 ⇒ ⇒ 这里再画一遍就是**重复**（同一次生成画两张）。
 *
 * ⚠️ **这一支回答的是「重开之后那张图从哪儿来」**：历史里的工具卡**只有
 * 引用**（字节在资料库里，**不在会话历史里**）⇒ ⇒ 按 id 取回字节重画。
 */
export interface ArtifactImageRef {
  /** 资料库那条文档的 id（**字节在那一面**）。 */
  artifactId: string;
  /** MIME（`image/png` 之类）—— 取回字节后要按它建 blob。 */
  mime: string;
}

/**
 * 从工具执行结果里抽**按引用的图片附件**。
 *
 * ⚠️ 认不出的条目**跳过**（不抛）—— 一张坏图不该把整块结果画崩。
 */
export function artifactImageRefsOf(result: unknown): ArtifactImageRef[] {
  if (!result || typeof result !== 'object' || Array.isArray(result)) return [];
  const images = (result as { images?: unknown }).images;
  if (!Array.isArray(images)) return [];
  const out: ArtifactImageRef[] = [];
  for (const item of images) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const id = (item as { artifactId?: unknown }).artifactId;
    if (typeof id !== 'string' || id === '') continue;
    const b64 = (item as { b64?: unknown }).b64;
    if (typeof b64 === 'string' && b64 !== '') continue;
    const mimeRaw = (item as { mime?: unknown }).mime;
    const mime = typeof mimeRaw === 'string' && mimeRaw !== '' ? mimeRaw : 'image/png';
    out.push({ artifactId: id, mime });
  }
  return out;
}

/**
 * 工具结果里的**一段视频**（`{ video: { url?, artifactId?, status? } }`）。
 *
 * ⚠️ **shape 是两端共用的契约**（桌面 `ToolCallMessageCard` 与移动端
 * `tool_call_card` 都吃它）⇒ ⇒ 改这里必须连移动端一起改
 * （移动端那份叫 `videoSourceOfToolResult`，在
 * `shadow-mobile/lib/widgets/chat/media_preview.dart`）。
 *
 * ⚠️ **归档优先**（`artifactId` 优先于 `url`）：`generate_video` 的 CDN
 * 链接**有时效** ⇒ ⇒ 归档过就走归档那一份（字节在文档面，永不过期）
 * ⇒ ⇒ 没归档才退回 `url`（**如实**：哪天过期就播不了）。
 *
 * ⚠️ **processing 形状不给块**（`{ task_id, status: 'processing' }`）
 * ⇒ ⇒ 返回 null ⇒ ⇒ 界面**不给可点的块**（点不开的块比没有块更糟）。
 */
export interface GeneratedVideoAttachment {
  /** 归档那一份的文档 id（**优先** —— 永不过期）。 */
  artifactId?: string;
  /** 上游 CDN 直链（**有时效**）—— 没归档时的退路。 */
  url?: string;
}

/**
 * 从工具执行结果里抽**一段视频**。
 *
 * ⚠️ 认不出 / 还在生成 ⇒ ⇒ **null**（不画一块点不开的东西）。
 */
export function videoAttachmentOf(result: unknown): GeneratedVideoAttachment | null {
  if (!result || typeof result !== 'object' || Array.isArray(result)) return null;
  const video = (result as { video?: unknown }).video;
  if (!video || typeof video !== 'object' || Array.isArray(video)) return null;
  const artifactRaw = (video as { artifactId?: unknown }).artifactId;
  const artifactId =
    typeof artifactRaw === 'string' && artifactRaw !== '' ? artifactRaw : undefined;
  const urlRaw = (video as { url?: unknown }).url;
  const url = typeof urlRaw === 'string' && urlRaw !== '' ? urlRaw : undefined;
  if (!artifactId && !url) return null;
  return { ...(artifactId ? { artifactId } : {}), ...(url ? { url } : {}) };
}

/**
 * 大脑 `tool_call.args` 的线上形态有**两种**，必须都认：
 * - **字符串**（JSON 文本）—— 大脑的 `EncephalonStreamEvent::ToolCall`
 *   里 `args: String`，serde 序列化出来就是一段 JSON 文本；
 * - **对象** —— 有些路径传的是已经拆好的 map。
 *
 * 认错的后果很具体：拿到字符串还当对象用 ⇒ 参数全是空的，
 * 「把主题换成靛蓝」会退化成「换成默认色」，而且**看不出哪里错了**。
 */
export function parseToolArgs(raw: unknown): Record<string, unknown> {
  if (raw == null) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return { ...(raw as Record<string, unknown>) };
  }
  if (typeof raw === 'string') {
    const text = raw.trim();
    if (!text) return {};
    try {
      const decoded = JSON.parse(text);
      if (decoded && typeof decoded === 'object' && !Array.isArray(decoded)) {
        return decoded as Record<string, unknown>;
      }
      return { value: decoded };
    } catch {
      // 不是 JSON —— 当成纯文本参数，别把整个调用丢掉。
      return { value: text };
    }
  }
  return { value: raw };
}

/**
 * 把 `#RRGGBB` / `RRGGBB` / `#AARRGGBB` 归一成 `#RRGGBB`。
 *
 * 认不出的颜色名**不猜** —— 猜错一次，用户看到的主题色就和模型说的
 * 完全不是一回事，而模型以为自己成功了。
 */
export function parseHexColor(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let text = raw.trim();
  if (!text) return null;
  if (text.startsWith('#')) text = text.slice(1);
  if (text.length === 8) text = text.slice(2); // #AARRGGBB → #RRGGBB（**丢的是 alpha**）
  if (text.length !== 6) return null;
  if (!/^[0-9a-fA-F]{6}$/.test(text)) return null;
  return `#${text.toUpperCase()}`;
}

/**
 * 把注册表导成 OpenAI 的 `tools` 数组 —— **发给模型的那一份**。
 *
 * 大脑把它透传给 LLM；模型决定调某个工具时，大脑再把 `tool_call` 事件
 * 发回这台设备 ⇒ 这就是「模型自己让客户端换主题」的**起点**。
 *
 * ⚠️ **两端（桌面端 / 移动端）的同名工具必须导出同样的内容** ⇒ 不然同一个
 * 模型在手机上和桌面上行为不一样（「模型让手机换主题」换出来的颜色和桌面端
 * 对不上）。
 *
 * 没有 `parameters` 的工具 ⇒ 参数表是空的 ⇒ 模型只能不带参数调它 ⇒ 工具
 * 自己会明确失败（不默默什么也不做）。
 */
export function toOpenAiTools(registry: ClientToolRegistry): OpenAiTool[] {
  return registry.names.map((name) => {
    const tool = registry.lookup(name)!;
    return {
      type: 'function',
      function: {
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters ?? { type: 'object', properties: {} },
      },
    };
  });
}


/**
 * computer-use 的**客户端工具** —— 让模型能在这台设备上「看」和「动」。
 *
 * ## 为什么走「客户端工具」这条路，而不是另开一个 MCP 面
 *
 * 大脑早就有一条**闭环**：桌面端把 `toOpenAiTools(desktopClientTools)`
 * 交给模型 ⇒ 模型点名 ⇒ 大脑发 `tool_call` SSE ⇒ **这台设备执行**
 * ⇒ 结果回传大脑喂回模型（见 `aiSdkEncephalonTransport.ts` 与
 * `ConversationPage` 的 `runClientToolCall`）⇒ ⇒
 * ⇒ ⇒ 所以 computer-use 只要**注册进这张表**，agent 立刻就调得到
 * ⇒ ⇒ **不必**新造一个 MCP server ＋ 一套注册流程。
 *
 * ## 为什么只暴露「语义」那四个，不暴露坐标点击
 *
 * ❶ `cu_mouse_click(x, y)` 是**盲点击** —— 模型看不到屏幕 ⇒ ⇒ 点下去
 *    命中什么全凭猜 ⇒ ⇒ 与 agent-desktop 的做法相反（它用无障碍树
 *    给出**可寻址的元素**，而不是给坐标）。
 * ❷ 本仓的 UIA 侧虽然浅（只列根的直接子元素 ＋ 按 Name 子串找），
 *    但**返回的是文本** ⇒ ⇒ 模型看得懂 ⇒ ⇒ 于是「先看元素、再按名字点」
 *    这条路**今天就能用** ⇒ ⇒ 坐标那套**先不暴露**（等有像素/无障碍
 *    观察面再说）⇒ ⇒ 这是**故意不暴露**，不是漏了。
 *
 * ## 失败必须带「投递判定」
 *
 * 失败可能意味着「什么都没发生」（可重试）或「可能已经落地」（重试会
 * 重复生效）⇒ ⇒ 只回一句错误文本 ⇒ ⇒ 模型会盲重试 ⇒ ⇒
 * ⇒ 所以这里把 `disposition` 一起带回去（见 `cuErrors.ts`）。
 */

/** 投递判定缺失时的**保守**取值：不知道 ⇒ ⇒ 不许说「没落地」。 */
const UNKNOWN_DISPOSITION: CuDisposition = {
  delivery: 'delivery_uncertain',
  retry: 'unsafe',
}

/** 一个 UI 元素（与 Rust 侧 `UiElement` 一一对应）。 */
interface CuUiElement {
  name: string
  automation_id: string
  control_type: string
  class_name: string
  x: number
  y: number
  width: number
  height: number
}

/** 必填参数缺失 ⇒ ⇒ **明确失败**（不许默默什么都不做）。 */
function requireString(raw: unknown, field: string): string {
  if (typeof raw !== 'string' || raw.trim() === '') {
    throw new Error(`computer-use: "${field}" is required (a non-empty string)`)
  }
  return raw
}

/** 调一条 `cu_*` 命令 ⇒ ⇒ **成功与失败都带形状**。 */
async function runCu(
  action: string,
  command: string,
  args: Record<string, unknown>,
): Promise<{ action: string; disposition: CuDisposition }> {
  try {
    const outcome = await safeInvokeOrThrow<CuOutcome>(command, args)
    return {
      action,
      disposition: outcome?.disposition ?? UNKNOWN_DISPOSITION,
    }
  } catch (e) {
    if (isCuErrorPayload(e)) {
      // 结构化失败 ⇒ ⇒ 判定就在里头 ⇒ ⇒ 原样带出去。
      // ⚠️ **原错对象也要留住**（`{ cause }`）：文本带出去是「用户看得见」，
      //   cause 留住是「排查时还拿得到栈与原字段」（eslint 10 的
      //   `preserve-caught-error` 正是这一条纪律的机器版）。
      throw new Error(
        `computer-use ${action} failed [${e.code}]: ${e.message} — ${describeDisposition(e.disposition)}`,
        { cause: e },
      )
    }
    // 环境级失败（web build 没有 Tauri／命令不存在）⇒ ⇒ **不知道有没有落地**
    // ⇒ ⇒ 保守地说「不确定」，**不许**说「没落地」。
    throw new Error(
      `computer-use ${action} failed: ${formatCuError(e)} — delivery unknown (retry unsafe)`,
      { cause: e },
    )
  }
}

/** 把元素清单压成给模型看的一行行文本（有上限，别把上下文淹了）。 */
function describeElements(elements: CuUiElement[]): string {
  const lines = elements.map((el, i) => {
    const name = el.name?.trim() || '(no name)'
    const id = el.automation_id ? ` #${el.automation_id}` : ''
    const rect = `@${el.x},${el.y} ${el.width}x${el.height}`
    return `${i}: [${el.control_type}] ${name}${id} ${rect}`
  })
  const text = lines.join('\n')
  return text.length > 3000 ? `${text.slice(0, 3000)}\n…(truncated)` : text
}

/** 快照里的一个节点（与 Rust 侧 `UiNode` 一一对应）。 */
interface CuUiNode {
  ref_id: string
  role: string
  name: string
  automation_id: string
  x: number
  y: number
  width: number
  height: number
  depth: number
  actions: string[]
  /**
   * 这个节点**能不能被寻址**（有身份 ＋ 树上唯一）。
   *
   * ⚠️ **故意是可选的，而且「缺」＝ 不可寻址**（fail-closed）⇒ ⇒
   * 后端少给一个字段 ⇒ ⇒ 前端当它不可用 ⇒ ⇒ 不许拿「不知道」当「可以」。
   */
  addressable?: boolean
}

/** 一次 UIA 树快照。 */
interface CuUiSnapshot {
  snapshot_id: string
  nodes: CuUiNode[]
  complete: boolean
  truncated_by: string | null
  /** 这次快照的**作用域**：「focused-window」｜「desktop」。 */
  scope?: string
}

/** 把快照压成给模型看的一行行文本（**ref 必须在里面** —— 那是动作的地址）。 */
function describeNodes(nodes: CuUiNode[]): string {
  const lines = nodes.map((n) => {
    const name = n.name?.trim() || '(no name)'
    const acts = n.actions?.length ? ` (${n.actions.join(',')})` : ''
    // ⚠️ **automation_id 要列出来** —— 「可寻址」的判据之一就是
    // 「同名同角色但开发者 id 不同」⇒ ⇒ 模型得**看得见**这个 id
    // 才分得清哪个才是它要点的那一个。
    const aid = n.automation_id ? ` #${n.automation_id}` : ''
    // ⚠️ **不可寻址的 ref 必须标出来** —— 「捕获时唯一性证明」那一刀
    // （匿名元素／树上不唯一 ⇒ ⇒ 那个 ref 一律不许动作）⇒ ⇒
    // 模型看不见这个标记就会去用一个根本不该动的 ref ⇒ ⇒ 命令拒它
    // ⇒ ⇒ 模型白跑一趟 ⇒ ⇒ 所以标记要**紧挨着 ref**。
    // ⚠️ **缺 addressable 字段 ⇒ ⇒ 当成不可寻址**（fail-closed）。
    const flag = n.addressable === true ? '' : ' ⚠不可寻址'
    return `${n.ref_id}${flag} [${n.role}] ${name}${aid} @${n.x},${n.y} ${n.width}x${n.height}${acts}`
  })
  const text = lines.join('\n')
  return text.length > 4000 ? `${text.slice(0, 4000)}\n…(truncated)` : text
}

/** 调一条**只读**的 `cu_*` 命令（不发任何输入 ⇒ 失败一律 not_delivered）。 */
async function runCuRead<T>(
  action: string,
  command: string,
  args: Record<string, unknown>,
): Promise<T> {
  try {
    return await safeInvokeOrThrow<T>(command, args)
  } catch (e) {
    if (isCuErrorPayload(e)) {
      throw new Error(
        `computer-use ${action} failed [${e.code}]: ${e.message} — ${describeDisposition(e.disposition)}`,
        { cause: e },
      )
    }
    throw new Error(`computer-use ${action} failed: ${formatCuError(e)}`, { cause: e })
  }
}

/**
 * **出图是枕叶的活**（大脑的叶区占位记录里，枕叶管「视觉处理」）。
 *
 * ⚠️ 大脑**没有**「会话 → 叶区」那张映射 ⇒ ⇒ 叶区只能由调用方直说；
 * 不说 ⇒ 用户配的枕叶 `image_gen` 覆盖永远不生效（「存得进去、用不了」）。
 */
const IMAGE_LOBE = 'occipital';

/**
 * **视频生成的轮询预算** —— 官方那套是**异步**（几十秒到几分钟）⇒ ⇒ 同步
 * 等会撞 HTTP 超时 ⇒ ⇒ 这里有**明确的预算**。
 *
 * ⚠️ **超时不许假装失败** —— 任务还在上游跑着 ⇒ ⇒ 报「还在生成」＋ 任务
 * id ⇒ ⇒ 用户（或模型）过一会儿可以再来取（**失败长得像成功**的另一种
 * 形态是「超时被说成失败」）。
 */
const VIDEO_POLL_INTERVAL_MS = 3000;
const VIDEO_POLL_BUDGET_MS = 180000;

/** base64 → 字节（归档上传用；文档面的 body 是**裸字节**）。 */
function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

/**
 * **视频的归档那一半**（2026-11-20 资料库那一刀）—— 成功形状的回包
 * **当场**把上游 CDN 的 mp4 下载下来归档进文档面（那个链接**有时效**，
 * 过期就永远取不回）。失败**不掩盖生成成功**：视频还是这个 url
 * （report 里照旧带着），只是资料库里没有 ⇒ 顶层 `archiveErrorText`
 * 如实说（不静默）。⇒ **与移动端 `archiveVideoIfNeeded` 同一处规则**。
 */
async function archiveVideoIfNeeded(
  result: { report: string; video: Record<string, unknown> },
): Promise<{
  report: string;
  video: Record<string, unknown>;
  artifacts?: ArtifactRef[];
  archiveErrorText?: string;
}> {
  const video = result.video;
  const url = video['url'];
  if (typeof url !== 'string' || url === '') return result;
  try {
    // ⚠️ **先下载、后归档** —— CDN 链接有时效（大脑 videos.rs 文档原话）。
    // 云上游的 CDN 通常不给跨域头 ⇒ 浏览器侧 fetch 可能被 CORS 拦下
    // ⇒ 那一格**如实**进 archiveErrorText（资料库里没有这条视频，
    // 聊天里的链接还能用一会儿 —— 用户得知道重开取不回）。
    const resp = await fetch(url);
    if (!resp.ok) {
      throw new Error(`video download failed (HTTP ${resp.status})`);
    }
    const bytes = new Uint8Array(await resp.arrayBuffer());
    const doc = await documentsClient.upload({
      name: `video-${Date.now()}.mp4`,
      bytes,
      mime: 'video/mp4',
      kind: 'artifact',
      source: 'generate_video',
    });
    return {
      ...result,
      video: { ...video, artifactId: doc.id },
      artifacts: [
        { id: doc.id, mime: doc.mime || 'video/mp4', name: doc.name },
      ],
    };
  } catch (e) {
    return {
      ...result,
      archiveErrorText: e instanceof Error ? e.message : String(e),
    };
  }
}

/**
 * **一个视频任务的工具结果** —— **成功 / 还在跑** 两种形状。
 *
 * ⚠️ **失败不走这里** —— 上游说 failed / cancelled ⇒ ⇒ **抛出去**（让这一
 * 次工具调用真的是失败的）⇒ ⇒ 不许做成一句「生成失败」的报告 ⇒ ⇒ 那会让
 * 模型把失败说成「视频好了」。
 */
function videoToolResult(
  i18n: { t: (key: string, vars: TOptions) => string },
  view: { status: string; url?: string; error?: string },
  taskId: string,
  model: string,
): { report: string; video: Record<string, unknown> } {
  if (view.status === 'succeeded' && view.url) {
    return {
      report: i18n.t('clientTools.videoGenerated', { url: view.url }),
      video: { url: view.url, status: view.status, task_id: taskId, model },
    };
  }
  return {
    report: i18n.t('clientTools.videoProcessing', { taskId, model }),
    video: { task_id: taskId, status: 'processing', model },
  };
}

/**
 * **记账**工具的固定词表 —— 与大脑 `src/bookkeeping/mod.rs` 的
 * `DIRECTIONS` / `CATEGORIES` **逐字一致**（大脑是权威；这里只是给模型
 * 的 JSON Schema 枚举，以及客户端拦截明显传错的参数）。
 */
const BOOKKEEPING_DIRECTIONS = ['expense', 'income'] as const;
const BOOKKEEPING_CATEGORIES = [
  'food',
  'transport',
  'shopping',
  'housing',
  'entertainment',
  'medical',
  'education',
  'salary',
  'red_packet',
  'refund',
  'other',
] as const;

function bookkeepingText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

/**
 * 模型给的参数 → 大脑写路由的草稿。
 *
 * ⚠️ **拿不准就抛**（不许悄悄记一笔错的）：方向/金额/日期缺了或读不出
 * ⇒ ⇒ 明确失败，模型会看到原因并去问用户。
 * ⚠️ `clientEntryId` 是**幂等键**：**同一次工具调用**（toolCallId）只生成
 * 一次、重试/重批都复用它；大脑按它落同一个本体主体（属性后写取代先写）
 * ⇒ ⇒ 网络失败重试不会重复入账。
 */
const bookkeepingEntryIds = new Map<string, string>();

function bookkeepingEntryIdFor(toolCallId: string | undefined): string {
  if (!toolCallId) return crypto.randomUUID();
  const existing = bookkeepingEntryIds.get(toolCallId);
  if (existing) return existing;
  const id = crypto.randomUUID();
  bookkeepingEntryIds.set(toolCallId, id);
  return id;
}

function bookkeepingDraftFromArgs(
  args: Record<string, unknown>,
  toolCallId?: string,
): BookkeepingEntryDraft {
  const direction = bookkeepingText(args.direction)?.toLowerCase() ?? '';
  if (!(BOOKKEEPING_DIRECTIONS as readonly string[]).includes(direction)) {
    throw new Error(
      `bookkeeping_record: direction must be "expense" or "income" (got ${JSON.stringify(
        args.direction,
      )})`,
    );
  }

  const rawAmount = typeof args.amount === 'number' ? args.amount : Number(args.amount);
  if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
    throw new Error(
      `bookkeeping_record: amount must be a positive number (got ${JSON.stringify(
        args.amount,
      )})`,
    );
  }

  const occurredAt =
    bookkeepingText(args.occurred_at) ?? bookkeepingText(args.occurredAt);
  if (!occurredAt) {
    throw new Error(
      'bookkeeping_record: occurred_at is required — ask the user when the screenshot has no date',
    );
  }

  const currencyRaw = bookkeepingText(args.currency);
  const currency = currencyRaw?.toUpperCase();
  if (currency && (currency.length !== 3 || !/^[A-Z]{3}$/.test(currency))) {
    throw new Error(
      `bookkeeping_record: currency must be a 3-letter ISO 4217 code (got ${JSON.stringify(
        currencyRaw,
      )})`,
    );
  }

  const categoryRaw = bookkeepingText(args.category)?.toLowerCase();
  if (
    categoryRaw &&
    !(BOOKKEEPING_CATEGORIES as readonly string[]).includes(categoryRaw)
  ) {
    throw new Error(
      `bookkeeping_record: category is not in the fixed vocabulary (got ${JSON.stringify(
        categoryRaw,
      )})`,
    );
  }

  return {
    clientEntryId: bookkeepingEntryIdFor(toolCallId),
    direction: direction as BookkeepingEntryDraft['direction'],
    amount: rawAmount,
    ...(currency ? { currency } : {}),
    ...(bookkeepingText(args.merchant)
      ? { merchant: bookkeepingText(args.merchant) }
      : {}),
    occurredAt,
    ...(categoryRaw ? { category: categoryRaw } : {}),
    ...(bookkeepingText(args.note) ? { note: bookkeepingText(args.note) } : {}),
    // 人／地点 ⇒ 本体图里的**实体**（大脑把关系类型也一并登记）。
    ...(bookkeepingText(args.person)
      ? { person: bookkeepingText(args.person) }
      : {}),
    ...(bookkeepingText(args.place)
      ? { place: bookkeepingText(args.place) }
      : {}),
    // 证据图：这一轮那张订单/收据截图归档后的 artifactId（客户端带，
    // 模型不填这一格）。⚠️ 只放**引用**，账目里没有图片字节。
    ...(turnAttachmentArtifactIds()[0]
      ? { evidenceArtifactId: turnAttachmentArtifactIds()[0] }
      : {}),
  };
}

/** 入账成功的**回执**（模型看到的那一句 —— 卡片的完整形状留在本地）。 */
function bookkeepingReceipt(entry: BookkeepingEntry): string {
  const merchant = entry.merchant ? ` at ${entry.merchant}` : '';
  return `recorded: ${entry.occurredAt} ${entry.direction} ${entry.currency} ${entry.amount.toFixed(
    2,
  )}${merchant} (${entry.category}) [${entry.id}]`;
}

/** 账目读面的**回执**（月汇总 ＋ 最多 50 条明细）。 */
function bookkeepingLedgerReport(ledger: BookkeepingLedger): string {
  const head =
    ledger.summary
      .map(
        (row) =>
          `${row.currency} expense ${row.expense.toFixed(2)} / income ${row.income.toFixed(
            2,
          )} (${row.count})`,
      )
      .join('; ') || 'no entries';
  const shown = ledger.entries.slice(0, 50);
  const lines = shown.map((entry) => {
    const merchant = entry.merchant ? ` ${entry.merchant}` : '';
    return `- ${entry.occurredAt} ${entry.direction} ${entry.currency} ${entry.amount.toFixed(
      2,
    )}${merchant} (${entry.category})`;
  });
  const more =
    ledger.entries.length > shown.length
      ? `\n… ${ledger.entries.length - shown.length} more`
      : '';
  return `${ledger.month}: ${head}\n${lines.join('\n')}${more}`;
}

/**
 * 桌面端内置的客户端工具。
 *
 * 主题色的两端色调由 `styles/accent.g.ts` 的 `deriveAccentTones` 派生
 * （与移动端 `app_colors.dart` 同一套算法）：两端算出来的明暗两端色调
 * 必须一致，否则「模型让手机换主题」换出来的颜色和桌面端对不上。
 */
export const desktopClientTools = new ClientToolRegistry()
  .register({
    name: 'set_theme',
    description: 'Change the app theme colour',
    // **参数声明（给模型看的那一份）** —— 没有它，模型不知道这个工具
    // 要一个 `color` 还是 `dark` ⇒ 只能瞎猜。
    //
    // 三个参数都**不是必填**：`color` / `system` / `dark` 给哪个都算一次合法调用，
    // 一个都不给时工具**明确失败**（不默默什么也不做）。
    //
    // ⚠️ **`system`（跟随系统）不能省** —— 明暗档有三档之后，用户说「跟随系统」
    // 而工具只认 `dark: true/false` ⇒ 模型只能把它翻成**某一档** ⇒ 界面看着
    // 像成功了，其实把用户钉死在一档上（系统翻面它不跟）⇒ 那是失败长得像成功。
    parameters: {
      type: 'object',
      properties: {
        color: {
          type: 'string',
          description:
            'Hex colour in #RRGGBB form, e.g. #4F46E5. Use this to change the accent colour.',
        },
        dark: {
          type: 'boolean',
          description:
            'true = switch to dark mode, false = switch to light mode. Use this when the user only asks for light/dark.',
        },
        system: {
          type: 'boolean',
          description:
            'true = follow the system light/dark setting. Use this when the user asks to follow the system.',
        },
      },
    },
    execute: async (args) => {
      const color = parseHexColor(args.color);
      if (color) {
        useThemeStore.getState().setAppearance({ accentSeed: color });
        return { applied: 'accent', color };
      }

      // 「跟随系统」排在 `dark` **前面** —— 用户要的是「跟着系统走」，
      // 不是某一档 ⇒ 两个都给时以它为准。
      if (args.system === true) {
        useThemeStore.getState().setTheme('system');
        return { applied: 'mode', system: true };
      }

      const dark = args.dark;
      if (typeof dark === 'boolean') {
        useThemeStore.getState().setTheme(dark ? 'dark' : 'light');
        return { applied: 'mode', dark };
      }

      // 参数认不出来 ⇒ 明确失败，别默默什么也不做。
      throw new Error(
        'set_theme expects "color" (#RRGGBB), "dark" (boolean) or "system" (boolean)',
      );
    },
  })
  .register({
    name: 'ask_user',
    description: 'Ask the user a question and wait for their answer',
    // 模型反问用户 —— 用户填完，答案回传大脑，模型接着说。
    collectsInput: true,
    parameters: {
      type: 'object',
      properties: {
        question: {
          type: 'string',
          description: 'The question to ask the user.',
        },
      },
      required: ['question'],
    },
    execute: async (args, ctx) => {
      const question = typeof args.question === 'string' ? args.question : '';
      const raw = ctx.input?.value ?? ctx.input?.answer;
      const answer = typeof raw === 'string' ? raw : '';
      return { question, answer };
    },
  })
  .register({
    name: 'show_a2ui_surface',
    description:
      'Show the user a generated interface inside the conversation (task board or agent list). Use it when the user asks to SEE their tasks or agents instead of listing them as text.',
    // ⚠️ **参数声明要给模型看** —— 没有它，模型不知道要一个 `view`
    // ⇒ 只能瞎猜，或者干脆不调。
    parameters: {
      type: 'object',
      properties: {
        view: {
          type: 'string',
          enum: ['tasks', 'agents'],
          description:
            "Which interface to draw: 'tasks' = the task board, 'agents' = the registered agent list.",
        },
      },
      required: ['view'],
    },
    execute: async (args) => {
      // ⚠️ **确保 i18n 已初始化** —— 否则 `t()` 会退化成**返回 key**
      // （界面看着有字，其实全是 `a2ui.surfaceDrawn` 这种占位串）。
      const i18n = ensureI18n();
      // ⚠️ **认不出的 view 当 tasks** —— 模型偶尔会瞎填；
      // 宁可画错一块看板，也不要让这一轮失败。
      const view = args.view === 'agents' ? 'agents' : 'tasks';
      // ⚠️ **动态 import 协议层** —— 理由见文件头那处注释（node 环境不许拖进 React 渲染器）。
      const [{ requestA2uiSurface }, { hasRenderableContent }] = await Promise.all([
        import('./a2uiClient'),
        import('./a2uiProtocol'),
      ]);
      const result = await requestA2uiSurface({
        baseUrl: encephalonClient.getBaseUrl(),
        apiKey: encephalonClient.getApiKey(),
        view,
        // ⚠️ **界面文案随用户的语言走** —— 大脑据此挑中文/英文界面
        // （真相源在服务端：`encephalon/src/a2a/a2ui_i18n.rs`）。
        locale: i18n.language,
      });

      // ⚠️ **判据是「画出来没有」，不是「有没有事件」** ——
      // 大脑只回纯文本时**也有事件**（那条 text 事件）⇒
      // 拿「事件数 > 0」当判据 ⇒ 「没画界面」会被说成「已展开」
      // ⇒ ⇒ **失败长得像成功**。
      //
      // 「画出来没有」由**协议层**判（官方 SDK 真的把消息吃成了一块面
      // ⇒ ⇒ 有没有根组件）⇒ ⇒ 与面板那条路**同一套判据**（一处实现）。
      const surface = result.surface;
      const words = result.texts.join(' ').trim();

      if (!surface || !hasRenderableContent(surface)) {
        // ⚠️ **没画出来 ⇒ 如实说** —— 大脑这次回的是纯文本
        // （「这里能看什么」）⇒ ⇒ 那就把**它自己的话**带给模型，
        // 别假装画出来了（界面不许说谎，工具结果也不许）。
        return {
          report: words
            ? i18n.t('a2ui.surfaceNotDrawn', { words })
            : i18n.t('a2ui.surfaceNotDrawnSilent'),
          // ⚠️ **没画出来 ⇒ 事件那一半是空的**（不是「半张界面」）。
          a2ui_events: [],
        };
      }

      const label = i18n.t(view === 'agents' ? 'a2ui.labelAgents' : 'a2ui.labelTasks');
      return {
        report: i18n.t('a2ui.surfaceDrawn', { label }),
        // ⚠️ **事件那一半给界面，`report` 那一半给模型**（见 pickReportPayload）。
        a2ui_events: result.events,
        // ⚠️⚠️ **ops 那一半（2026-11-18 这一刀）** —— 官方
        // `a2ui-middleware` v0.0.16 的 fixed schema：「backend tools return an
        // `a2ui_operations` envelope」⇒ ⇒ 大脑在 **TOOL_CALL_RESULT** 上读它
        // ⇒ ⇒ 把它 paint 成 activity ⇒ ⇒ 客户端**不必再走一次 A2A 取数**。
        //
        // ⚠️ **ops 从哪来**：`requestA2uiSurface` 已经把官方 SDK 解出来的
        // **A2UI v1.0 消息**收在 `messages` 里 ⇒ ⇒ 那**就是** ops ⇒ ⇒
        // 不用再从原始事件重推一遍（也就不用碰协议层那个会拖 React 渲染器
        // 的模块 ⇒ ⇒ 协议层导入禁令不破）。
        a2ui_operations: result.messages,
      };
    },
  })
  .register({
    name: 'cu_list_ui_elements',
    description:
      'List the UI elements Windows UI Automation can see on this desktop (top-level windows and their direct controls). Each line has an index, control type, visible name and screen rectangle. Use it BEFORE clicking so you address an element by name instead of guessing coordinates.',
    parameters: { type: 'object', properties: {} },
    execute: async () => {
      const raw = await runCuRead<CuUiElement[]>('list_ui_elements', 'cu_list_ui_elements', {})
      const elements = Array.isArray(raw) ? raw : []
      return {
        report: `computer-use list_ui_elements: ${elements.length} element(s)\n${describeElements(elements)}`,
        elements,
      }
    },
  })
  .register({
    name: 'cu_read_ui_text',
    description:
      'Read the text of a desktop UI element by its visible name (Windows UI Automation). Use it to confirm what an element says before acting on it.',
    parameters: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          description: 'Visible name of the element (substring match, case-insensitive).',
        },
      },
      required: ['name'],
    },
    execute: async (args) => {
      const name = requireString(args.name, 'name')
      const text = await runCuRead<string>('read_ui_text', 'cu_read_ui_text', { name })
      return { report: `computer-use read_ui_text("${name}"): ${text}`, text }
    },
  })
  .register({
    name: 'cu_click_ui_by_name',
    description:
      'Click a desktop UI element by its visible name (Windows UI Automation). The user is asked to approve before it runs. The result says whether the click was delivered — only "not_delivered" may be retried safely.',
    // ⚠️ **要用户点头** —— 这是「人在回路」的那一格。
    requiresApproval: true,
    parameters: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          description: 'Visible name of the element to click (substring match, case-insensitive).',
        },
      },
      required: ['name'],
    },
    execute: async (args) => {
      const name = requireString(args.name, 'name')
      const { disposition } = await runCu('click_ui_by_name', 'cu_click_ui_by_name', { name })
      return {
        report: `computer-use click_ui_by_name("${name}"): ${describeDisposition(disposition)}`,
        disposition,
      }
    },
  })
  .register({
    name: 'cu_set_ui_value',
    description:
      'Set the value of a desktop UI element (text field, combo box) by its visible name (Windows UI Automation). The user is asked to approve before it runs. The result says whether the write was delivered — only "not_delivered" may be retried safely.',
    requiresApproval: true,
    parameters: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          description: 'Visible name of the element to write into (substring match, case-insensitive).',
        },
        value: {
          type: 'string',
          description: 'The text to put into the element.',
        },
      },
      required: ['name', 'value'],
    },
    execute: async (args) => {
      const name = requireString(args.name, 'name')
      // ⚠️ **value 允许是空串**（清空一个输入框是合法动作）⇒ ⇒ 只查类型。
      if (typeof args.value !== 'string') {
        throw new Error('computer-use: "value" is required (a string; empty string clears the field)')
      }
      const value = args.value
      const { disposition } = await runCu('set_ui_value', 'cu_set_ui_value', { name, value })
      return {
        report: `computer-use set_ui_value("${name}"): ${describeDisposition(disposition)}`,
        disposition,
      }
    },
  })
  .register({
    name: 'cu_snapshot_ui_tree',
    description:
      'Take a snapshot of the UI element tree of the focused window (Windows UI Automation). Each line has a ref (like @s0000002f:e7), the control type, the visible name, the developer id, the screen rectangle and what that element can do (Click / SetValue / Toggle). A ref marked "not addressable" is refused — that element is anonymous or not unique in the tree, so using it would be a guess. If the snapshot is reported as incomplete, every ref from it is refused too, because the tree was cut off and uniqueness cannot be proven; take a fresh snapshot. A ref is only valid for the snapshot it came from, so take a fresh snapshot after the UI changes.',
    parameters: {
      type: 'object',
      properties: {
        depth: {
          // ⚠️ 本仓的 `ToolParameterProperty.type` 只允许
          // string / number / boolean ⇒ ⇒ 这里用 number（不是 integer）。
          type: 'number',
          description: 'How deep to walk the tree (default and maximum 8).',
        },
      },
    },
    execute: async (args) => {
      const depth = typeof args.depth === 'number' ? Math.trunc(args.depth) : undefined
      const snapshot = await runCuRead<CuUiSnapshot>(
        'snapshot_ui_tree',
        'cu_snapshot_ui_tree',
        depth === undefined ? {} : { depth },
      )
      const nodes = Array.isArray(snapshot?.nodes) ? snapshot.nodes : []
      // ⚠️ **作用域要说出来** —— 模型得知道它看的是哪棵树（焦点窗口？
      // 整桌面？）⇒ ⇒ 才知道该往哪个方向找。
      const scope = snapshot?.scope ?? 'unknown'
      // ⚠️ **不完整要说清后果** —— 不是「树被截了」这一句，是「那批 ref
      // 都不能用了」⇒ ⇒ 模型才知道该重新拍一张，而不是换个 ref 再试。
      const truncated = snapshot?.complete
        ? ''
        : ` (truncated: ${snapshot?.truncated_by ?? 'unknown'} — refs from this snapshot cannot be used)`
      return {
        report: `computer-use snapshot_ui_tree: ${snapshot?.snapshot_id ?? '(no id)'} — scope=${scope} — ${nodes.length} node(s)${truncated}\n${describeNodes(nodes)}`,
        snapshot_id: snapshot?.snapshot_id,
        nodes,
      }
    },
  })
  .register({
    name: 'cu_click_ui_by_ref',
    description:
      'Click the UI element with the given ref (from cu_snapshot_ui_tree). The user is asked to approve before it runs. The result says whether the click was delivered — only "not_delivered" may be retried safely; a stale ref means take a fresh snapshot. A ref marked "not addressable", or a ref from an incomplete snapshot, is refused — pick an addressable ref from a complete snapshot.',
    requiresApproval: true,
    parameters: {
      type: 'object',
      properties: {
        target: {
          type: 'string',
          description: "The element ref, e.g. '@s0000002f:e7'.",
        },
      },
      required: ['target'],
    },
    execute: async (args) => {
      const target = requireString(args.target, 'target')
      const { disposition } = await runCu('click_ui_by_ref', 'cu_click_ui_by_ref', { target })
      return {
        report: `computer-use click_ui_by_ref(${target}): ${describeDisposition(disposition)}`,
        disposition,
      }
    },
  })
  .register({
    name: 'cu_set_ui_value_by_ref',
    description:
      'Set the value of the UI element with the given ref (from cu_snapshot_ui_tree). The user is asked to approve before it runs. The result says whether the write was delivered. A ref marked "not addressable", or a ref from an incomplete snapshot, is refused — pick an addressable ref from a complete snapshot.',
    requiresApproval: true,
    parameters: {
      type: 'object',
      properties: {
        target: {
          type: 'string',
          description: "The element ref, e.g. '@s0000002f:e7'.",
        },
        value: {
          type: 'string',
          description: 'The text to put into the element.',
        },
      },
      required: ['target', 'value'],
    },
    execute: async (args) => {
      const target = requireString(args.target, 'target')
      // ⚠️ **value 允许是空串**（清空一个输入框是合法动作）⇒ ⇒ 只查类型。
      if (typeof args.value !== 'string') {
        throw new Error('computer-use: "value" is required (a string; empty string clears the field)')
      }
      const { disposition } = await runCu('set_ui_value_by_ref', 'cu_set_ui_value_by_ref', {
        target,
        value: args.value,
      })
      return {
        report: `computer-use set_ui_value_by_ref(${target}): ${describeDisposition(disposition)}`,
        disposition,
      }
    },
  })
  .register({
    name: 'notification_read_events',
    description:
      'Read recent notifications on this device (app, title, text, time). Use when the user asks what notifications arrived, whether a message came in, or what is currently in the notification center.',
    requiresApproval: false,
    parameters: {
      type: 'object',
      properties: {
        required_permissions: {
          type: 'array',
          items: {
            type: 'string',
            enum: ['notifications_read'],
          },
          description:
            'Declare which device permission this call needs on this phone. It must be exactly ["notifications_read"] for this tool. The app checks the declaration against the real requirement and refuses the call if they do not match.',
        },
        limit: {
          type: 'integer',
          description: 'Maximum number of notifications to return. Defaults to 30.',
        },
        include_ongoing: {
          type: 'boolean',
          description: 'Include ongoing notifications (music playback, downloads). Defaults to false.',
        },
      },
    },
    execute: async (args) => {
      // ⚠️ 解析与移动端 _parseLimit 同一纪律：认不出来 ⇒ 用默认值；上限 200。
      let limit = 30
      const rawLimit = args.limit
      if (typeof rawLimit === 'number' && Number.isFinite(rawLimit) && rawLimit >= 1) {
        limit = Math.min(Math.floor(rawLimit), 200)
      } else if (typeof rawLimit === 'string') {
        const parsed = Number.parseInt(rawLimit.trim(), 10)
        if (Number.isFinite(parsed) && parsed >= 1) limit = Math.min(parsed, 200)
      }
      const includeOngoing = args.include_ongoing === true
      const result = await safeInvokeOrThrow<{ notifications: unknown[]; count: number }>(
        'notification_read_events',
        { limit, includeOngoing },
      )
      // ⚠️ 不设 report ⇒ 整份结果回给模型（与移动端同一语义：读就是让它看）。
      return result
    },
  })
  .register({
    // ⚠️ **工具名、参数表（JSON Schema）与移动端必须逐字一致**
    // （shadow/scripts/check-client-tools.mjs 逐字段比对 ⇒ 一边改了两边不改
    // 就红）。形状是：结果 = `{ report, images }` —— **整图留在本地给界面
    // 渲染**（`imageAttachmentsOf`），模型只拿到 `report` 那一句
    // （`pickReportPayload`），不把几百 KB 的 base64 塞回模型上下文。
    name: 'generate_image',
    description:
      'Generate an image from a text prompt. Use this when the user asks to draw, create, or generate a picture/illustration/photo. The generated image is shown to the user in the chat.',
    parameters: {
      type: 'object',
      properties: {
        prompt: {
          type: 'string',
          description:
            'What to draw. Describe the subject, style and composition concretely; the model on the other side cannot ask you questions.',
        },
        size: {
          type: 'string',
          description:
            'Image size as "WxH", e.g. "1024x1024". Width and height must be multiples of 16 and at most 2048. Omit for the default (1024x1024).',
        },
        model: {
          type: 'string',
          description:
            'Image model id to use. Omit to use the configured image_gen default (a cloud provider model or the local model, whichever is configured).',
        },
        required_permissions: {
          type: 'array',
          items: {
            type: 'string',
            enum: ['media_generate'],
          },
          description:
            'Declare which device permission this call needs on this phone. For the media-generation tools it must be exactly [\"media_generate\"] — the permission that lets the assistant create images and videos on this phone. The app checks the declaration against the real requirement and refuses the call if they do not match.',
        },
        reference_image: {
          type: 'string',
          description:
            'Reference image for the new picture. Use it when the user wants the new image based on an existing one (for example "make it like this photo"). Give a data URL ("data:image/png;base64,..."), "artifact:<id>" for an image generated earlier in this conversation (its id is in the tool result), or "last" for the image the user just sent in this message. Omit it for text-to-image.',
        },
      },
      required: ['prompt'],
    },
    execute: async (args) => {
      // ⚠️ **确保 i18n 已初始化** —— 否则 `t()` 退化成返回 key（同 a2ui 那条）。
      const i18n = ensureI18n();
      const prompt = typeof args.prompt === 'string' ? args.prompt.trim() : '';
      if (!prompt) {
        throw new Error('generate_image expects a non-empty "prompt"');
      }
      const size = typeof args.size === 'string' && args.size.trim() ? args.size.trim() : undefined;
      const model =
        typeof args.model === 'string' && args.model.trim() ? args.model.trim() : undefined;

      // ⚠️ **参考图**（2026-11-26，与移动端同一份形状）—— 解析成 data URL
      // ⇒ ⇒ 大脑那一侧拿它当「按这张图生成」。
      //
      // ⚠️ **解不出来 ⇒ ⇒ 明确失败** —— 不许悄悄按文生图跑。
      const reference =
        typeof args.reference_image === 'string' ? args.reference_image.trim() : '';
      let referenceImage: string | undefined;
      if (reference) {
        // ⚠️ **解不出来 ⇒ ⇒ 明确失败**（不许悄悄按文生图跑）。
        // ⚠️ **先收进局部量再判空** —— `resolveReferenceImage` 的返回是
        // `string | null`（解不出来就是 null）⇒ ⇒ 直接赋给 `string | undefined`
        // 那一格是**类型错**（存量，2026-11-27 这一刀顺手吸收）⇒ ⇒
        // 收窄之后再判空，行为**一个字不变**。
        const resolved = await resolveReferenceImage(reference);
        if (!resolved) {
          throw new Error(
            `generate_image: cannot resolve the reference image "${reference}"`,
          );
        }
        referenceImage = resolved;
      }

      const resp = await encephalonClient.generateImage({
        prompt,
        ...(size ? { size } : {}),
        ...(model ? { model } : {}),
        ...(referenceImage ? { reference_image: referenceImage } : {}),
        // ⚠️ **出图是枕叶的活**（视觉处理那一叶）⇒ 带上叶区 ⇒ 大脑先查枕叶
        // 的 `image_gen` 覆盖，再回落全局分档默认。不带 ⇒ 用户配的叶区
        // 覆盖永远不生效（「存得进去、用不了」那一族）。
        lobe: IMAGE_LOBE,
      });

      const images = resp.data.map((d) => ({
        b64: d.b64_json,
        size: d.size,
        mime: 'image/png' as const,
        // 归档成功后由下面那一步填上（资料库那条文档的 id）。
        artifactId: undefined as string | undefined,
      }));

      // ⚠️ **归档进资料库**（2026-11-20，与移动端同一刀的桌面半边）——
      // 生成的图**当场**上传文档面（`kind=artifact`）⇒ 资料库列得出来、
      // localStorage 被驱逐时图也还在。归档失败**不掩盖生成成功**：
      // 逐张如实标注，顶层 `archiveErrorText` 给卡片（不静默）。
      const archiveErrors: string[] = [];
      const artifacts: ArtifactRef[] = [];
      for (const img of images) {
        try {
          const doc = await documentsClient.upload({
            name: `image-${Date.now()}-${artifacts.length + 1}.png`,
            bytes: base64ToBytes(img.b64),
            mime: img.mime,
            kind: 'artifact',
            text: prompt,
            source: 'generate_image',
          });
          img.artifactId = doc.id;
          artifacts.push({
            id: doc.id,
            mime: doc.mime || img.mime,
            name: doc.name,
            ...(img.size ? { size: img.size } : {}),
          });
        } catch (e) {
          archiveErrors.push(e instanceof Error ? e.message : String(e));
        }
      }

      // ⚠️ **report ≠ 全量**：模型只需要「成了、多大了、给用户看了」这一句；
      // base64 的部分走 `images` 给界面。
      // ⚠️ **report 走真 i18n**（用户看得见 ⇒ 随用户语言走），且**键与文案
      // 两端同文**（移动端 arb 同键，测试互读比对 —— 同 a2ui 那一族）。
      return {
        report: i18n.t('clientTools.imageGenerated', {
          count: images.length,
          size: images[0]?.size ?? '',
        }),
        images,
        // ⚠️ **产物引用**（只有 id／mime／名字，**永无 base64**）——
        // `pickReportPayload` 会带着它一起回传大脑 ⇒ 落进 `[tool_result]`
        // 轮文本 ⇒ 客户端重开会话时据此重建这张卡。
        ...(artifacts.length > 0 ? { artifacts } : {}),
        ...(archiveErrors.length > 0 ? { archiveErrorText: archiveErrors.join('; ') } : {}),
      };
    },
  })
  .register({
    // ⚠️ **工具名、参数表（JSON Schema）与移动端必须逐字一致**
    // （shadow/scripts/check-client-tools.mjs 逐字段比对 ⇒ 一边改了两边不改
    // 就红）。形状是：结果 = `{ report, video }` —— **产物链接留在本地给
    // 界面渲染**，模型只拿到 `report` 那一句（不把长链接塞进上下文）。
    name: 'generate_video',
    description:
      'Generate a video from a text prompt. Use this when the user asks to make, create or render a video, animation or clip. The finished video link is shown to the user in the chat.',
    parameters: {
      type: 'object',
      properties: {
        prompt: {
          type: 'string',
          description:
            'What the video should show. Describe the subject, the motion and the camera concretely; the model on the other side cannot ask you questions. Omit it only when "task_id" is given.',
        },
        model: {
          type: 'string',
          description:
            'Video model id to use. Omit to use the configured video_gen default (a cloud provider model).',
        },
        duration: {
          type: 'integer',
          description: 'Length of the video in seconds, 4 to 15. Defaults to 5.',
        },
        required_permissions: {
          type: 'array',
          items: {
            type: 'string',
            enum: ['media_generate'],
          },
          description:
            'Declare which device permission this call needs on this phone. For the media-generation tools it must be exactly [\"media_generate\"] — the permission that lets the assistant create images and videos on this phone. The app checks the declaration against the real requirement and refuses the call if they do not match.',
        },
        resolution: {
          type: 'string',
          enum: ['480P', '768P', '2K'],
          description:
            'Output resolution. 2K is only supported by MiniMax-H3. Defaults to 768P.',
        },
        ratio: {
          type: 'string',
          enum: ['adaptive', '21:9', '16:9', '4:3', '1:1', '3:4', '9:16'],
          description:
            'Aspect ratio. "adaptive" is not allowed for text-only videos — pick a concrete ratio such as 16:9. Defaults to 16:9.',
        },
        task_id: {
          type: 'string',
          description:
            'Task id of a video generation that is still running. Pass it (with the model reported for that task) to fetch the finished video instead of starting a new one.',
        },
      },
    },
    execute: async (args) => {
      // ⚠️ **确保 i18n 已初始化** —— 否则 `t()` 退化成返回 key（同 a2ui 那条）。
      const i18n = ensureI18n();
      const taskId = typeof args.task_id === 'string' ? args.task_id.trim() : '';
      const prompt = typeof args.prompt === 'string' ? args.prompt.trim() : '';
      const model =
        typeof args.model === 'string' && args.model.trim() ? args.model.trim() : undefined;

      // ---- 查回上一轮还在跑的任务（不新建）----
      if (taskId) {
        if (!model) {
          throw new Error(
            'generate_video needs the "model" of the task when "task_id" is given (the brain does not remember it)',
          );
        }
        const view = await encephalonClient.queryVideo(taskId, model);
        return archiveVideoIfNeeded(videoToolResult(i18n, view, taskId, model));
      }

      if (!prompt) {
        throw new Error('generate_video expects a non-empty "prompt"');
      }
      const duration = typeof args.duration === 'number' ? args.duration : undefined;
      const resolution =
        typeof args.resolution === 'string' && args.resolution.trim()
          ? args.resolution.trim()
          : undefined;
      const ratio =
        typeof args.ratio === 'string' && args.ratio.trim() ? args.ratio.trim() : undefined;

      const created = await encephalonClient.generateVideo({
        prompt,
        ...(model ? { model } : {}),
        ...(duration != null ? { duration } : {}),
        ...(resolution ? { resolution } : {}),
        ...(ratio ? { ratio } : {}),
      });
      const usedModel = created.model || model || '';
      const id = created.task_id;

      // ⚠️ **轮询到完成或超时** —— 官方那套是异步 ⇒ ⇒ 这里有**明确的
      // 预算** ⇒ ⇒ 超时**不许**假装失败（那会让用户以为视频坏了）。
      const deadline = Date.now() + VIDEO_POLL_BUDGET_MS;
      for (;;) {
        const view = await encephalonClient.queryVideo(id, usedModel);
        if (view.status === 'succeeded') {
          if (!view.url) {
            throw new Error('generate_video: the task succeeded but no video url came back');
          }
          return archiveVideoIfNeeded(videoToolResult(i18n, view, id, usedModel));
        }
        if (view.status === 'failed' || view.status === 'cancelled') {
          throw new Error(
            `generate_video: the video task ${id} ${view.status}${view.error ? ' — ' + view.error : ''}`,
          );
        }
        if (Date.now() >= deadline) {
          return {
            report: i18n.t('clientTools.videoProcessing', { taskId: id, model: usedModel }),
            video: { task_id: id, status: 'processing', model: usedModel },
          };
        }
        await new Promise((resolve) => setTimeout(resolve, VIDEO_POLL_INTERVAL_MS));
      }
    },
  })
  .register({
    // ⚠️ **工具名、参数表（JSON Schema）与移动端必须逐字一致**
    // （shadow/scripts/check-client-tools.mjs 逐字段比对）。
    // ⚠️ **不设 report** ⇒ ⇒ 整份结果回传给模型（pickReportPayload 的规则：
    // 没有 report 的工具原样回传）⇒ ⇒ 模型拿到的是**真的数字**，而不是一句
    // 人话摘要（天气这类数据模型自己会挑重点，用户问哪句答哪句）。
    // ⚠️ 结果里带 source（Open-Meteo）—— CC BY 4.0 要求署名。
    name: 'get_weather',
    description:
      'Get the current weather and a short daily forecast for a place. Use this when the user asks about the weather, temperature, rain or forecast for a city or coordinates. Give the place as a city/place name in "location" (Chinese names work, e.g. "北京"), or as "latitude" plus "longitude".',
    parameters: {
      type: 'object',
      properties: {
        location: {
          type: 'string',
          description:
            'City or place name to look up, e.g. "北京" or "Tokyo". Chinese names are supported. Omit it only when latitude and longitude are given.',
        },
        latitude: {
          type: 'number',
          description:
            'Latitude in degrees, -90 to 90. Use with longitude instead of location when the exact coordinates are known.',
        },
        longitude: {
          type: 'number',
          description:
            'Longitude in degrees, -180 to 180. Use with latitude instead of location when the exact coordinates are known.',
        },
        days: {
          type: 'integer',
          description:
            'How many days of daily forecast to include, 1 to 7. Defaults to 3.',
        },
        units: {
          type: 'string',
          enum: ['celsius', 'fahrenheit'],
          description: 'Temperature unit for the result. Defaults to celsius.',
        },
      },
    },
    execute: async (args) =>
      weatherClient.fetchWeather({
        location: args.location,
        latitude: args.latitude,
        longitude: args.longitude,
        days: args.days,
        units: args.units,
      }),
  })
  // ── 记账（与移动端逐字同形；大脑 `src/bookkeeping` 是权威）─────────
  //
  // ⚠️ **`requiresApproval: true` 是本能力的安全阀**：模型的抽取结果先落
  // 成一张「待入账」卡，**用户点允许之后**才执行 ⇒ ⇒ 才把草稿交给大脑写进
  // 本体。没有这一格 ⇒ ⇒ 模型看错一次金额就直接记错了。
  .register({
    name: 'bookkeeping_record',
    description:
      "Record one expense or income entry in the user's bookkeeping ledger. Use this after reading an order, receipt, payment or transfer screenshot, or when the user dictates a transaction. The app shows a pending-entry card and the entry is written ONLY after the user approves it: never say it is recorded before that. If the direction, amount or date is unreadable, ask the user instead of guessing. To CORRECT an entry you already recorded (the user says the amount was wrong), use bookkeeping_correct instead - calling this tool again would create a SECOND entry. A screenshot that shows 实付 ¥0 because of pay-later is NOT a zero expense: record the amount that will actually be charged.",
    requiresApproval: true,
    parameters: {
      type: 'object',
      properties: {
        direction: {
          type: 'string',
          enum: ['expense', 'income'],
          description:
            'Money going out (expense) or coming in (income). Read it from the screenshot; never guess.',
        },
        amount: {
          type: 'number',
          description:
            'Positive amount in the receipt currency, e.g. 35.50. Never guess: if unreadable, ask the user.',
        },
        currency: {
          type: 'string',
          description:
            'ISO 4217 currency code, e.g. CNY or USD. Defaults to CNY when the screenshot shows ¥ or RMB.',
        },
        merchant: {
          type: 'string',
          description:
            'Merchant, payee or payer name exactly as printed. Omit it when unreadable.',
        },
        occurred_at: {
          type: 'string',
          description:
            'Date/time printed on the screenshot, ISO 8601 (YYYY-MM-DD or YYYY-MM-DDTHH:MM:SS). If the screenshot has no date, ask the user.',
        },
        category: {
          type: 'string',
          enum: [
            'food',
            'transport',
            'shopping',
            'housing',
            'entertainment',
            'medical',
            'education',
            'salary',
            'red_packet',
            'refund',
            'other',
          ],
          description: 'Best-fit category. Use other when unsure.',
        },
        note: {
          type: 'string',
          description:
            'Extra detail worth keeping (items, order id). Optional.',
        },
        person: {
          type: 'string',
          description:
            'Person tied to this transaction (consignee, buyer, payer), exactly as printed, e.g. a name on the shipping slip. It becomes a person entity in the ontology graph. Omit when unreadable.',
        },
        place: {
          type: 'string',
          description:
            'Place tied to this transaction (shipping address, pickup locker, store location), exactly as printed. It becomes a place entity in the ontology graph. Omit when unreadable.',
        },
      },
      required: ['direction', 'amount', 'occurred_at'],
    },
    execute: async (args, ctx) => {
      const entry = await encephalonClient.createBookkeepingEntry(
        bookkeepingDraftFromArgs(args, ctx.toolCallId),
      );
      return { report: bookkeepingReceipt(entry), entry };
    },
  })
  .register({
    name: 'bookkeeping_correct',
    description:
      "Correct one bookkeeping entry that was already recorded: it REVERSES the original entry (a reversing entry is written, the original stays untouched for the audit trail) and then records the corrected entry. Use this when the user says a recorded amount/date/merchant was wrong (e.g. \"实付 0 是先用后付，实际要付 8.9 元\" or \"刚才那笔记错了\"). You need the original entry id - take it from the [bookkeeping:<uuid>] part of the earlier receipt; if you do not have it, list the entries first. Do NOT call bookkeeping_record for the correction: that would create a second entry instead of correcting the first.",
    requiresApproval: true,
    parameters: {
      type: 'object',
      properties: {
        entry_id: {
          type: 'string',
          description:
            'The id of the entry to correct, e.g. "bookkeeping:8f14e45f-..." (from the earlier receipt). Required: never guess it.',
        },
        direction: {
          type: 'string',
          enum: ['expense', 'income'],
          description: 'Corrected direction (money out or coming in).',
        },
        amount: {
          type: 'number',
          description:
            'The CORRECTED amount - what will actually be charged (not the pay-later placeholder).',
        },
        occurred_at: {
          type: 'string',
          description:
            'The date of the transaction, ISO 8601 (YYYY-MM-DD or YYYY-MM-DDTHH:MM:SS). The reversing entry lands on this same date so the month balances.',
        },
        currency: {
          type: 'string',
          description:
            'ISO 4217 currency code, e.g. CNY or USD. Defaults to CNY.',
        },
        merchant: {
          type: 'string',
          description:
            'Merchant / payee exactly as printed. Omit when unreadable.',
        },
        category: {
          type: 'string',
          enum: [
            'food',
            'transport',
            'shopping',
            'housing',
            'entertainment',
            'medical',
            'education',
            'salary',
            'red_packet',
            'refund',
            'other',
          ],
          description: 'Best-fit category. Use other when unsure.',
        },
        note: {
          type: 'string',
          description: 'Extra detail worth keeping. Optional.',
        },
      },
      required: ['entry_id', 'direction', 'amount', 'occurred_at'],
    },
    execute: async (args) => {
      const entryId = bookkeepingText(args.entry_id);
      if (!entryId) {
        throw new Error(
          'bookkeeping_correct: entry_id is required — read the id from the earlier receipt or list the entries first',
        );
      }
      const direction = bookkeepingText(args.direction)?.toLowerCase() ?? '';
      if (!(BOOKKEEPING_DIRECTIONS as readonly string[]).includes(direction)) {
        throw new Error(
          `bookkeeping_correct: direction must be "expense" or "income" (got ${JSON.stringify(args.direction)})`,
        );
      }
      const rawAmount = args.amount;
      const amount =
        typeof rawAmount === 'number'
          ? rawAmount
          : Number(rawAmount);
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new Error(
          `bookkeeping_correct: amount must be a positive number (got ${JSON.stringify(rawAmount)})`,
        );
      }
      const occurredAt = bookkeepingText(args.occurred_at);
      if (!occurredAt) {
        throw new Error(
          'bookkeeping_correct: occurred_at is required — the reversing entry lands on the same date so the month balances',
        );
      }
      const currency = bookkeepingText(args.currency)?.toUpperCase();
      const category = bookkeepingText(args.category)?.toLowerCase();
      const merchant = bookkeepingText(args.merchant);
      const note = bookkeepingText(args.note);

      // ⚠️ **两跳，顺序与 UI 那条路逐字同形**：① 冲正原笔（写反向新笔、
      // 原笔不动）② 再记一条新的（新的幂等键）。
      const { t } = ensureI18n();
      await encephalonClient.reverseBookkeepingEntry(entryId, {
        clientEntryId: crypto.randomUUID(),
        occurredAt,
        note: `${t('bookkeeping.reverses')} ${entryId}`,
      });
      const entry = await encephalonClient.createBookkeepingEntry({
        clientEntryId: crypto.randomUUID(),
        direction: direction as BookkeepingEntryDraft['direction'],
        amount,
        ...(currency ? { currency } : {}),
        ...(merchant ? { merchant } : {}),
        occurredAt,
        ...(category ? { category } : {}),
        ...(note ? { note } : {}),
      });
      return {
        report: `corrected: reversed ${entryId} and recorded ${bookkeepingReceipt(entry)}`,
        reversed: entryId,
        entry,
      };
    },
  })
  .register({
    name: 'bookkeeping_list',
    description:
      "List the user's bookkeeping entries and the monthly totals (expense and income per currency). Use this when the user asks how much they spent or earned in a month.",
    parameters: {
      type: 'object',
      properties: {
        month: {
          type: 'string',
          description: 'Month as YYYY-MM. Omit for the current month.',
        },
        direction: {
          type: 'string',
          enum: ['expense', 'income'],
          description: 'Filter by direction. Omit for both.',
        },
        deleted: {
          type: 'boolean',
          description:
            'true lists the TRASH (soft-deleted entries waiting for restore or purge). Omit for the normal ledger.',
        },
      },
    },
    execute: async (args) => {
      const month = bookkeepingText(args.month);
      const direction = bookkeepingText(args.direction)?.toLowerCase();
      const ledger = await encephalonClient.listBookkeepingEntries({
        ...(month ? { month } : {}),
        ...(direction ? { direction } : {}),
        ...(args.deleted === true ? { deleted: true } : {}),
      });
      return { report: bookkeepingLedgerReport(ledger), ledger };
    },
  })
  // ⚠️ **回收站三操作**（2026-12-03）—— 账目页退场之后的**写面**承接：
  // delete＝软撤（进回收站、可捞回）／restore＝捞回／purge＝逐条 retract
  // （**不可恢复** —— 模型必须先向用户确认过才能发起这一档）。
  // ⚠️ 与 `bookkeeping_correct` 的分工：金额/日期记**错**了走 correct
  // （冲正留痕）；这笔**根本不该存在**才走 delete。
  // ⚠️ **两端同形**：与移动端 `bookkeeping_delete` 的描述／参数逐字一致。
  .register({
    name: 'bookkeeping_delete',
    description:
      "Move one bookkeeping entry to the trash (action=\"delete\", recoverable), bring a trashed entry back (action=\"restore\"), or ERASE it permanently (action=\"purge\", irreversible - confirm with the user before purging). Use this only when an entry should not exist at all (recorded twice, or the user says delete it). If the amount/date/merchant was WRONG, use bookkeeping_correct instead - correcting keeps the audit trail. You need the entry id - take it from the [bookkeeping:<uuid>] part of the earlier receipt; if you do not have it, list the entries first (pass deleted=true to see the trash). Never guess an id.",
    requiresApproval: true,
    parameters: {
      type: 'object',
      properties: {
        entry_id: {
          type: 'string',
          description:
            'The id of the entry, e.g. "bookkeeping:8f14e45f-..." (from the earlier receipt). Required: never guess it.',
        },
        action: {
          type: 'string',
          enum: ['delete', 'restore', 'purge'],
          description:
            '"delete" moves the entry to the trash (recoverable). "restore" brings a trashed entry back. "purge" erases it permanently - IRREVERSIBLE, only after the user confirmed.',
        },
      },
      required: ['entry_id', 'action'],
    },
    execute: async (args) => {
      const entryId = bookkeepingText(args.entry_id);
      if (!entryId) {
        throw new Error(
          'bookkeeping_delete: entry_id is required — read the id from the earlier receipt or list the entries first',
        );
      }
      const action = bookkeepingText(args.action)?.toLowerCase() ?? '';
      switch (action) {
        case 'delete':
          await encephalonClient.deleteBookkeepingEntry(entryId);
          return {
            report: `moved to trash: ${entryId} (restorable)`,
            action,
            entry_id: entryId,
          };
        case 'restore':
          await encephalonClient.restoreBookkeepingEntry(entryId);
          return {
            report: `restored: ${entryId}`,
            action,
            entry_id: entryId,
          };
        case 'purge':
          await encephalonClient.purgeBookkeepingEntry(entryId);
          return {
            report: `erased permanently: ${entryId} (cannot be undone)`,
            action,
            entry_id: entryId,
          };
        default:
          throw new Error(
            `bookkeeping_delete: action must be "delete", "restore" or "purge" (got ${JSON.stringify(args.action)})`,
          );
      }
    },
  })
;
