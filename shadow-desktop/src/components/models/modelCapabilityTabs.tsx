import type React from 'react';
import {
  Brain,
  Mic,
  Ear,
  RefreshCw,
  Package,
  Cpu,
  ScanText,
  GitBranch,
  Image as ImageIcon,
  AudioWaveform,
  Music,
  Boxes,
} from 'lucide-react';

/**
 * **能力档 ⇒ 界面上的 tab** —— **从 neuron 的面派生**，不是客户端写死的表。
 * ============================================================================
 *
 * ## 为什么不能写死
 *
 * neuron's `EngineType` 有 **11 档**（`llm` / `tts` / `asr` / `rerank` /
 * `embedding` / `vision` / `decision` / `ocr` / `imagegen` / `vad` /
 * `music`）⇒ ⇒ 客户端写死一份六档的 tab 表 ⇒ ⇒ **另外五档被客户端藏
 * 起来了** ⇒ ⇒ 用户根本看不见那些模型存在（OCR 那一档尤其致命：用户
 * 以为「这产品没有 OCR」）⇒ ⇒ 「不可用时按 neuron 给的原因显示」这一格
 * 也就无从谈起（那一档压根没露出来）。
 *
 * ⇒ ⇒ **档名来自 neuron 的类型面**（`lib/neuronModelSurface.ts` 的
 * `neuronLocalTypeIds` —— 入参就是 neuron's `types[].id`）⇒ ⇒ 客户端只补
 * **图标** ＋ **原样显示档名**（翻译档名＝客户端自造一份词表 ⇒ ⇒ neuron
 * 将来加一档客户端就不认识）。
 *
 * ⚠️ **入参换成了类型 id**（施工单 D9）—— 逻辑一个字未改（类型 id ＝ 引擎
 * 槽位，图标表已覆盖那 11 档）⇒ ⇒ **兜底图标保留**（neuron 将来加一档
 * 立刻能露出来）。
 *
 * ## ⚠️ 图标表是**开放的**
 *
 * 未知档名 ⇒ ⇒ 兜底图标（`Boxes`）＋ **原样显示词** ⇒ ⇒ neuron's 新档
 * 立刻能露出来（不许静悄悄消失）。
 */

/** 一个能力档 tab。 */
export interface ModelCapabilityTab {
  /** neuron's 档名（原样，不翻译）。 */
  key: string;
  label: string;
  icon: React.ReactNode;
}

/** 已知档名 ⇒ 图标（**开放的** —— 未知档走兜底）。 */
const ICONS: Record<string, React.ReactNode> = {
  llm: <Brain size={16} />,
  tts: <Mic size={16} />,
  asr: <Ear size={16} />,
  rerank: <RefreshCw size={16} />,
  embedding: <Package size={16} />,
  vision: <Cpu size={16} />,
  decision: <GitBranch size={16} />,
  ocr: <ScanText size={16} />,
  imagegen: <ImageIcon size={16} />,
  vad: <AudioWaveform size={16} />,
  music: <Music size={16} />,
};

/**
 * **档词 ⇒ tab** —— 顺序照抄 neuron's 面（不重排）⇒ ⇒ 界面与 neuron's
 * 的面同一顺序 ⇒ ⇒ 两端看起来一样。
 */
export function modelCapabilityTabs(words: readonly string[]): ModelCapabilityTab[] {
  return (words ?? []).map((w) => ({
    key: w,
    label: w,
    icon: ICONS[w] ?? <Boxes size={16} />,
  }));
}
