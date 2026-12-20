/**
 * **录一段 → 转写成文字** —— 桌面端**唯一**的那条语音输入实现。
 *
 * ## 为什么抽出来
 *
 * ⚠️ 「按住说话」那一枚钮（components/ui/voice-button.tsx）与**长对话条**
 * （components/chat/LongConversationBar.tsx）**都要**「录一段 → 一次性
 * 转写」⇒ ⇒ 若各写一份 ⇒ ⇒ 格式转换（webm→wav16k）、叶区名（颞叶）、出错的
 * 说法**迟早会漂** ⇒ ⇒ ⇒ 通形：**两个界面用同一个能力 ⇒ ⇒ 抽成一份**。
 *
 * ## 这一份做的三件事
 *
 * ❶ **webm/opus ⇒ 16 kHz 单声道 WAV** —— 大脑 ASR **只认 RIFF/WAVE**
 *    （见 lib/audio.ts）。
 * ❷ **带上叶区** —— 大脑先查颞叶的 asr 覆盖（per-lobe 优先于全局分档默认）。
 * ❸ **走 encephalonClient** —— 大脑的路由是
 *    /api/encephalon/voice/transcribe（**不是** /api/cortex/*）；
 *    相对路径打的是前端自己的源，在 Tauri 里必然失败。
 */

import { bytesToBase64, webmToWav16k } from './audio';
import { AsrTranscribeError, classifyAsrFailure } from './asrFailure';
import { EncephalonError, encephalonClient } from './encephalonClient';
import { notifyAvatarUserEvent } from './mirageAvatar';
import { recordAvatarAction } from './avatarAction';

/**
 * ⚠️ 这里直说叶区名，**不**递会话 id：大脑**没有**「会话 → 叶区」那张映射
 * ⇒ ⇒ 递 conversation_id 会被静默丢掉 ⇒ ⇒ 用户配的颞叶语音模型永远不生效
 * （失败长得像成功）。语音是**颞叶**的声明技能。
 */
export const VOICE_LOBE = 'temporal';

/**
 * 一段录音 ⇒ 一段文字。
 *
 * ⚠️ 录到的东西**没有**说话 ⇒ ⇒ 返回**空串**（不是「没有错误」）⇒ ⇒ 调用方
 * 自己决定怎么告诉用户。
 */
export async function transcribeBlobToText(
  blob: Blob,
  locale = 'zh',
): Promise<string> {
  const wavBytes = await webmToWav16k(blob);
  const base64Audio = bytesToBase64(wavBytes);
  try {
    const result = await encephalonClient.transcribeAudio(
      base64Audio,
      'wav',
      locale,
      undefined,
      VOICE_LOBE,
    );
    const text = result.text ?? '';
    // ⚠️ **说话被识别出来了** ⇒ ⇒ 上报一个「说话」事件
    // ⇒ ⇒ 形象转一圈（判定、防抖、冷却全在 mirage 侧 ⇒ ⇒ 客户端只报事件）。
    // ⚠️ **这一处是共用实现** —— 「按住说话」那一枚钮与长对话条走同一条路
    // ⇒ ⇒ 一个接缝盖住两个界面（不许各写一份）。
    if (text) {
      // ⚠️ **回执不许再丢**（2026-12-20 这一刀）—— 说话这一路同样要能核读
      // ⇒ ⇒ 回执**原样**记进当前会话的账（见 lib/avatarAction.ts）。
      void notifyAvatarUserEvent('speech').then((outcome) => {
        recordAvatarAction('speech', outcome);
      });
    }
    return text;
  } catch (e) {
    // ⚠️ **按错误体的形状分因** —— 「这台大脑没装语音识别引擎」是**配置
    // 缺口**，「大脑转写失败」是**服务故障** ⇒ ⇒ 两件事不许混成一句
    // ⇒ ⇒ 更不许把原始 JSON 整段甩给用户。
    if (e instanceof EncephalonError) {
      const { kind, status, detail } = classifyAsrFailure(e.status, e.body);
      throw new AsrTranscribeError(kind, status, detail);
    }
    throw e;
  }
}
