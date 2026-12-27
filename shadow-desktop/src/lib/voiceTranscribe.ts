/**
 * **录一段 ⇒ 转写成文字** —— 桌面端语音输入的**两条腿**与它们的解析序。
 *
 * ## 这一份是**共用实现**
 *
 * ⚠️ 「按住说话」那一枚钮（components/ui/voice-button.tsx）与**长对话条**
 * （components/chat/LongConversationBar.tsx）**都要**「录一段 → 一次性
 * 转写」⇒ ⇒ 若各写一份 ⇒ ⇒ 格式转换、叶区名、出错的说法**迟早会漂**
 * ⇒ ⇒ ⇒ 通形：**两个界面用同一个能力 ⇒ ⇒ 抽成一份**。
 *
 * ## 两条腿（2026-12-28 桌面语音输入那一刀）
 *
 * · **脑腿**（`brain`）—— 大脑那一面的薄客户端：
 *   `POST /api/encephalon/voice/transcribe`（**不是** /api/cortex/*）；
 *   相对路径打的是前端自己的源，在 Tauri 里必然失败。
 *   ⇒ ⇒ 带上叶区（大脑先查颞叶的 asr 覆盖，per-lobe 优先于全局分档默认）。
 * · **本机腿**（`local`）—— **进程内**的 sherpa-onnx（SenseVoice ＋
 *   Silero VAD）⇒ ⇒ 原生命令 `voice_transcribe_local`。
 *
 * ## 解析序：**脑腿优先，本机腿兜底**
 *
 * ⚠️ **为什么不是「反过来」**：用户配了云 ASR（或者配了脑侧那一枚本地
 * 模型）⇒ ⇒ 那**是用户的配置** ⇒ ⇒ 本机腿抢在前面 ⇒ ⇒ 就是「选 A、
 * 实际跑 B」⇒ ⇒ 那是最坏的一种（失败长得像成功）。
 *
 * ⚠️ **本机腿什么时候接管**（`shouldFallBackToLocal`）：
 * ❶ **大脑够不着**（传输层失败，不是 HTTP 错误）—— 桌面端那个内嵌大脑
 *    没起来时，本机腿是唯一还能走通的那条；
 * ❷ 大脑回「**这台大脑没装引擎**」（`NoRegisteredModel`）——
 *    ⚠️ 这是**实测**过的那一格：大脑那条解析序的最后一条（按语种挑）
 *    **只看注册表、不扫盘** ⇒ ⇒ 权重明明在盘上也回这一句。
 *
 * ⚠️ **其余一律照实报**（配错了、真的坏了）⇒ ⇒ **不许**拿本机腿盖掉
 * 一个真故障。
 *
 * ## 为什么本机腿与大脑的本地腿**不是两份真相**
 *
 * ⚠️ 两边**同一份模型库、同一族引擎**（SenseVoice）⇒ ⇒ 区别只在于
 * **认路的方式**：大脑那条要过「注册表 ＋ 分档默认」两道解析，本机腿
 * 直接去模型库找 ⇒ ⇒ **认出来的字不会分叉**。
 *
 * ## 录音那一段不需要浏览器那趟往返
 *
 * ⚠️ 原生采集（`mic_record_stop`）产出的**已经是** 16 kHz 单声道
 * 16-bit PCM WAV（base64）⇒ ⇒ 这一层**直接**把它递给两条腿
 * ⇒ ⇒ **不再**走 WebAudio 的「解一遍再编一遍」（那一趟在打包形态下
 * 可能直接失败，而且它描述的还是**早已不存在的** webm 世界）。
 */

import { invoke } from '@tauri-apps/api/core';

import {
  AsrTranscribeError,
  LocalAsrError,
  classifyAsrFailure,
} from './asrFailure';
import { EncephalonError, encephalonClient } from './encephalonClient';
import { notifyAvatarUserEvent } from './mirageAvatar';
import { recordAvatarAction } from './avatarAction';

/**
 * ⚠️ 这里直说叶区名，**不**递会话 id：大脑**没有**「会话 → 叶区」那张映射
 * ⇒ ⇒ 递 conversation_id 会被静默丢掉 ⇒ ⇒ 用户配的颞叶语音模型永远不生效
 * （失败长得像成功）。语音是**颞叶**的声明技能。
 */
export const VOICE_LOBE = 'temporal';

/** **哪条腿出的字** —— 写进回执 ⇒ ⇒ 「哪台引擎认的」可核对。 */
export type VoiceAsrLeg = 'brain' | 'local';

/** **一次转写的结果** —— 文字 ＋ 哪条腿 ＋ 哪台引擎。 */
export interface VoiceTranscription {
  /** 认出来的字（**空串** ＝ 录到的东西里没有说话）。 */
  text: string;
  /** **哪条腿**出的字。 */
  leg: VoiceAsrLeg;
  /**
   * **引擎 id** —— 本机腿是 `sherpa-sensevoice`；**脑腿没回**这一项
   * ⇒ ⇒ 空串（**不许编**）。
   */
  engineId: string;
}

/** 原生侧本机腿的回执形状（`voice_transcribe_local`）。 */
interface LocalTranscriptionResult {
  text: string;
  engine: string;
  segments: number;
}

/**
 * **脑腿失败 ⇒ 落本机腿，还是照实报？**
 *
 * ⚠️ **纯函数**（判据可确定性驱动 ⇒ ⇒ 单测能钉住）⇒ ⇒ 解析序不许
 * 藏在别处。
 */
export function shouldFallBackToLocal(error: unknown): boolean {
  // ❶ **大脑够不着**（传输层失败，不是 HTTP 错误）⇒ ⇒ 本机腿接管。
  if (!(error instanceof EncephalonError)) return true;
  // ❷ 大脑回「这台大脑没装引擎」⇒ ⇒ 本机腿接管。
  //    ⚠️ 这一族**实测**过：大脑按语种挑的那条路只看注册表、不扫盘 ⇒ ⇒
  //    权重在盘上也会回这一句。
  if (classifyAsrFailure(error.status, error.body).kind === 'noEngineRegistered') {
    return true;
  }
  // ❸ 其余（配错了、真的坏了）⇒ ⇒ 照实报 —— 不许拿本机腿盖掉。
  return false;
}

/**
 * **一段录音 ⇒ 一段文字**（16 kHz 单声道 WAV 的 base64）。
 *
 * ⚠️ 录到的东西**没有**说话 ⇒ ⇒ 返回**空串**（不是「没有错误」）⇒ ⇒
 * 调用方自己决定怎么告诉用户。
 */
export async function transcribeWavToText(
  wavBase64: string,
  locale = 'zh',
): Promise<VoiceTranscription> {
  // ❶ **脑腿优先** —— 用户配了就用用户的。
  try {
    const result = await encephalonClient.transcribeAudio(
      wavBase64,
      'wav',
      locale,
      undefined,
      VOICE_LOBE,
    );
    const text = result.text ?? '';
    await reportSpeech(text);
    // ⚠️ **大脑没回是哪一枚引擎** ⇒ ⇒ 空串（不许编一个 id 出来）。
    return { text, leg: 'brain', engineId: '' };
  } catch (e) {
    if (!shouldFallBackToLocal(e)) {
      // ⚠️ **照实报** —— 按错误体的形状分因（「这台大脑没装引擎」是**配置
      // 缺口**，「大脑转写失败」是**服务故障**）⇒ ⇒ 两件事不许混成一句
      // ⇒ ⇒ 更不许把原始 JSON 整段甩给用户。
      if (e instanceof EncephalonError) {
        const { kind, status, detail } = classifyAsrFailure(e.status, e.body);
        throw new AsrTranscribeError(kind, status, detail);
      }
      throw e;
    }
  }

  // ❷ **本机腿** —— 进程内、离线、录音不出这台机器。
  return transcribeLocally(wavBase64);
}

/**
 * **本机腿** —— 原生命令 ⇒ ⇒ 进程内 sherpa-onnx。
 *
 * ⚠️ **错误分族**：原生侧的稳定码（`VOICE_MODEL_MISSING` 等）⇒ ⇒
 * 「这台机器还没装本地语音模型」是**配置缺口**（给真出口）⇒ ⇒ 其余是
 * 真失败（不给出口）⇒ ⇒ 两件事不许混成一句。
 */
async function transcribeLocally(wavBase64: string): Promise<VoiceTranscription> {
  let result: LocalTranscriptionResult;
  try {
    result = await invoke<LocalTranscriptionResult>('voice_transcribe_local', {
      wavBase64,
    });
  } catch (e) {
    const code = readNativeCode(e);
    const message = readNativeMessage(e);
    if (code === 'VOICE_MODEL_MISSING') {
      throw new LocalAsrError('localModelMissing', code, message);
    }
    throw new LocalAsrError('failed', code || 'VOICE_ASR_FAILED', message);
  }
  const text = (result?.text ?? '').trim();
  await reportSpeech(text);
  return { text, leg: 'local', engineId: result?.engine ?? '' };
}

/**
 * **说话被识别出来了 ⇒ ⇒ 上报一个「说话」事件** ⇒ ⇒ 形象转一圈
 * （判定、防抖、冷却全在 mirage 侧 ⇒ ⇒ 客户端只报事件）。
 *
 * ⚠️ **这一处是共用实现** —— 「按住说话」那一枚钮与长对话条走同一条路
 * ⇒ ⇒ 一个接缝盖住两个界面（不许各写一份）。
 */
async function reportSpeech(text: string): Promise<void> {
  if (!text) return;
  // ⚠️ **回执不许再丢**（2026-12-20 那一刀）—— 说话这一路同样要能核读
  // ⇒ ⇒ 回执**原样**记进当前会话的账（见 lib/avatarAction.ts）。
  const outcome = await notifyAvatarUserEvent('speech');
  recordAvatarAction('speech', outcome);
}

/** 原生侧错误体里的**稳定码**（Tauri 把命令的错误体原样抛过来）。 */
function readNativeCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string') return code;
  }
  return '';
}

/** 原生侧错误体里的**人话**（没有就退回原样）。 */
function readNativeMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return error instanceof Error ? error.message : String(error);
}
