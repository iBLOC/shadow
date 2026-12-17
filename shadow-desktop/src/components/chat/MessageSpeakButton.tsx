import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Volume2, VolumeX } from 'lucide-react';

import { ttsService } from '../../lib/tts';
import { detectTextLanguage, localeForLanguage, parseLanguageHint } from '../../lib/language';

/**
 * 助手消息的「朗读」按钮 —— TTS 兜底策略在**最前端 UI** 的落点。
 *
 * ⚠️ 产品裁定（2026-11-13）：**TTS 模型没设置 ⇒ 系统默认 TTS 兜底**，
 * 移动端与桌面端同一策略。这里只负责按下并调 `ttsService.speak`：
 * - 大脑 neuron 注册了 TTS 引擎 ⇒ 走 `/v1/audio/speech` 真音频；
 * - 没配置（`NoRegisteredModel` / 404 / STRUCT_ERROR|5030）⇒ tts.ts
 *   自动降级到 **Web Speech API（系统原生语音）**；
 * - 网络 / 门禁类错误**不降级**（`tts.ts` 设计上向上抛）—— 这里
 *   `console.warn` 出真因：朗读是对话的附属，既不许静默吞失败，
 *   也不该弹红条打断阅读。
 *
 * ⚠️ **设备静音 ⇒ 跳过**（2026-11-16）：设备静音时合成出来的音频**没人
 * 听得见** ⇒ ⇒ 那一发纯属浪费 ⇒ ⇒ `tts.ts` **一次请求都不发** ⇒ ⇒
 * 这里收到 `skippedMuted` ⇒ ⇒ **必须让用户看见**：点了朗读却毫无动静
 * ⇒ ⇒ 不说一声 ⇒ ⇒ 就是「失败长得像成功」。
 */
/**
 * **音色 locale** —— 按**内容**判语种，界面语言**只兜底**。
 *
 * ⚠️ **「界面语言决定音色」是缺陷**（2026-12-08 第六刀）—— 中文界面里
 * 收到一句英文答复 ⇒ ⇒ 旧逻辑给 zh-CN ⇒ ⇒ **英文被中文嗓子念** ⇒ ⇒
 * **胡话**（听着是中文调、其实不成句）⇒ ⇒ **失败长得像成功**。
 * ⇒ ⇒ 语种是**从字节读出的事实** ⇒ ⇒ 检测优先；界面语言只在判不出时兜底。
 *
 * ⚠️ **五档 locale**（zh-CN／en-US／ja-JP／ko-KR／zh-HK）—— 与移动端那份
 * 逐字一致（`kTextLanguageLocales`）⇒ ⇒ 跨仓闸钉住。
 */
export function pickVoiceLocale(text: string, uiLanguage?: string | null): string {
  const detected = detectTextLanguage(text);
  const lang = detected !== 'unknown' ? detected : (parseLanguageHint(uiLanguage) ?? 'unknown');
  return localeForLanguage(lang);
}

export function MessageSpeakButton({
  text,
  lang: langOverride,
}: {
  text: string;
  /**
   * **语种覆盖**（可选）—— OpenUI 程序那条路上语种**已经判好了**
   * （嘴和词必须同一档 ⇒ ⇒ 否则是「胡话」）⇒ ⇒ 那一档由外面给。
   * 不给 ⇒ ⇒ 照旧按**内容**判（界面语言只兜底）。
   */
  lang?: string;
}) {
  const { t, i18n } = useTranslation();
  const [speaking, setSpeaking] = useState(false);
  const [skippedMuted, setSkippedMuted] = useState(false);
  /**
   * **被打断**（用户开始语音输入 ⇒ ⇒ 那一记朗读被主动掐掉）。
   *
   * ⚠️ **与移动端同形** —— 移动端 `TtsSpeakResult.interrupted`
   * ⇒ ⇒ 「被打断」既不是故障、也不是「静音跳过」⇒ ⇒ 它**必须有自己的
   * 名字**（混进「没出声」里 ⇒ ⇒ 界面会把「按我说的做」说成「出错了」）。
   */
  const [interrupted, setInterrupted] = useState(false);
  /**
   * ⚠️⚠️ **降级出声的原话**（2026-12-05「选了 A、跑了 B」那一刀）——
   * 配置的语音模型本机跑不动（`model_too_large`／`InsufficientResources`）
   * ⇒ Web Speech 兜底**出声了** ⇒ 必须说清是谁在说、为什么（不许静默
   * 冒充配置生效）。null ＝ 没有降级。
   */
  const [downgradedReason, setDowngradedReason] = useState<string | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    return () => {
      mounted.current = false;
    };
  }, []);

  const onClick = async () => {
    if (speaking) {
      ttsService.stop();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    setSkippedMuted(false);
    setInterrupted(false);
    setDowngradedReason(null);
    try {
      // ⚠️ lang 只影响 Web Speech 兜底腿的音色选择 ⇒ ⇒ 按**内容**判语种
      // （界面语言只兜底）⇒ ⇒ 中文界面里的英文答复不会被中文嗓子念。
      const lang = langOverride ?? pickVoiceLocale(text, i18n.language);
      const result = await ttsService.speak(text, { lang });
      // ⚠️ **静音跳过要看得见**（见文件头注释）—— 跳过不是失败，但也
      // 不许静默。
      if (result?.skippedMuted && mounted.current) {
        setSkippedMuted(true);
      }
      // ⚠️ **被打断要看得见** —— 与「静音跳过」同一形状（不弹红条）⇒ ⇒
      // 用户知道「它停是因为我开口了」⇒ ⇒ 而不是「它坏了」。
      if (result?.interrupted && mounted.current) {
        setInterrupted(true);
      }
      // ⚠️⚠️ **降级要有名字**（与移动端同一教义）—— 出声了但不是配置的
      // 那个引擎说的 ⇒ 挂那一行小字（不打断阅读，跟静音提示同一形状）。
      if (result?.downgradedReason && mounted.current) {
        setDowngradedReason(result.downgradedReason);
      }
    } catch (e) {
      console.warn('[tts] read aloud failed:', e);
    } finally {
      if (mounted.current) setSpeaking(false);
    }
  };

  /**
   * **「仍要朗读」** —— 用户点了那个开关 ⇒ ⇒ 绕过静音判定，强制出声。
   *
   * ⚠️ **为什么要有这一格**：跳过**不是失败** ⇒ ⇒ 文字还在屏上 ⇒ ⇒ 用户
   * 可能真的想听这一条 ⇒ ⇒ 得给他一条**能出声的路**（否则「跳过」就变成
   * 「吞掉了」）。
   */
  const speakAnyway = async () => {
    setSpeaking(true);
    setDowngradedReason(null);
    try {
      const lang = langOverride ?? pickVoiceLocale(text, i18n.language);
      // ⚠️ **force** ⇒ ⇒ 用户既然点了，就别替他省这一次算力。
      await ttsService.speak(text, { lang, force: true });
      if (mounted.current) setSkippedMuted(false);
    } catch (e) {
      console.warn('[tts] forced read aloud failed:', e);
    } finally {
      if (mounted.current) setSpeaking(false);
    }
  };

  const label = t(speaking ? 'conversation.stopSpeaking' : 'conversation.speak');

  return (
    <span className="inline-flex items-center gap-1">
      <button
        type="button"
        onClick={() => {
          void onClick();
        }}
        title={label}
        aria-label={label}
        data-testid="message-speak"
        className="rounded p-0.5 text-muted-foreground hover:text-foreground"
      >
        {speaking ? <VolumeX size={12} /> : <Volume2 size={12} />}
      </button>
      {skippedMuted && (
        <span className="inline-flex items-center gap-1">
          <span
            role="status"
            data-testid="message-speak-skipped"
            className="text-[10px] text-muted-foreground"
          >
            {t('conversation.speakSkippedMuted')}
          </span>
          {/* ⚠️ **开关** —— 用户 2026-11-16 原话：「回复的时候给个开关提示
              如果用户执意要打开也可以打开」⇒ ⇒ 点它 ⇒ ⇒ 强制出声。 */}
          <button
            type="button"
            data-testid="message-speak-anyway"
            onClick={() => {
              void speakAnyway();
            }}
            className="rounded px-1 text-[10px] text-foreground underline"
          >
            {t('conversation.speakAnyway')}
          </button>
        </span>
      )}
      {interrupted && (
        <span
          role="status"
          data-testid="message-speak-interrupted"
          className="text-[10px] text-muted-foreground"
        >
          {t('conversation.speakInterrupted')}
        </span>
      )}
      {downgradedReason && (
        <span
          role="status"
          data-testid="message-speak-downgraded"
          title={downgradedReason}
          className="max-w-[280px] truncate text-[10px] text-muted-foreground"
        >
          {t('conversation.speakDowngraded', { reason: downgradedReason })}
        </span>
      )}
    </span>
  );
}
