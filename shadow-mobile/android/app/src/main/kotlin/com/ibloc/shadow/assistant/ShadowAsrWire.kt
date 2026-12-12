package com.ibloc.shadow.assistant

/**
 * 「影」的**原生 ASR 契约** —— **纯 Kotlin**（一个 Android 类型都不碰）。
 *
 * ## 为什么要有这一层
 *
 * ⚠️ **同一份契约有两处实现**（Dart 的 `lib/asr_engine.dart` ＋ 这里的 Kotlin）
 * ⇒ ⇒ 各写各的 ⇒ ⇒ 漂了**没有任何编译器会告诉你**
 * ⇒ ⇒ 而漂了的后果**全是静悄悄的**：
 *
 * - 端点路径漂了 ⇒ ⇒ 原生那侧打**别的路由** ⇒ ⇒ 404 ⇒ ⇒ 「转写失败」；
 * - 门头名漂了 ⇒ ⇒ 端脑**不开门** ⇒ ⇒ 401 ⇒ ⇒ 界面说「没连上」；
 * - 响应字段漂了 ⇒ ⇒ 200 ＋ 空文本 ⇒ ⇒ 「端脑回了空转写」
 *   ⇒ ⇒ **失败长得像成功**（用户以为影没听见，其实是压根没解析到）。
 *
 * ⇒ ⇒ 所以：**契约的字面量只在这一层**（纯 Kotlin ⇒ ⇒ plain JVM 单测钉得住它）
 * ⇒ ⇒ 两端之间由 `scripts/check-mobile-asr-contract.mjs` 那道闸对齐
 * ⇒ ⇒ **不许各写各的**。
 *
 * ## 为什么这里一个 Android 类型都不碰
 *
 * plain JVM 单测**没有 Android 运行时** ⇒ ⇒ 碰了 `android.*` 就**跑不起来**
 * ⇒ ⇒ 这一层只放**字面量与纯算法**（WAV 头、失败归因）⇒ ⇒ 判据能钉住它。
 *
 * ## ⚠️ 与 Dart 侧**逐字同源**
 *
 * 端点 / 门头 / 字段 / WAV 参数 / 失败归因的令牌与顺序，**全部**与
 * `shadow-mobile/lib/asr_engine.dart` 逐字相同 ⇒ ⇒ 两端对同一件事说同一句话。
 */
object ShadowAsrWire {

    // ── 端点（端脑那张面）────────────────────────────────────

    /** 转写路由 —— 与 Dart 侧 `_postBytes` 的那一条逐字相同。 */
    const val ENDPOINT_PATH = "/api/telencephalon/voice/transcribe"

    /** 请求头名 —— 与 Dart 侧 `doorHeaders()` 逐字相同。 */
    const val HEADER_CONTENT_TYPE = "Content-Type"
    const val HEADER_SHADOW_KEY = "X-Shadow-Key"
    const val HEADER_ADMIN_TOKEN = "X-Admin-Token"

    /** 请求头值 —— 与 Dart 侧逐字相同。 */
    const val CONTENT_TYPE_JSON = "application/json"

    // ── 请求体 / 响应体的字段名 ───────────────────────────────

    /** 请求体：音频（WAV 的 base64）。 */
    const val FIELD_AUDIO = "audio"

    /** 请求体：叶区（可选，**不带**就是走全局默认那一档）。 */
    const val FIELD_LOBE = "lobe"

    /** 响应体：转写文本。 */
    const val FIELD_TEXT = "text"

    // ── WAV 参数（16 kHz / 单声道 / 16 bit）──────────────────

    const val SAMPLE_RATE = 16000
    const val CHANNELS = 1
    const val BITS_PER_SAMPLE = 16

    /** WAV 头 44 字节 —— RIFF/WAVE/fmt /data 四段。 */
    const val WAV_HEADER_BYTES = 44

    // ── 失败归因的三个令牌（**判据靠体里的形状，不靠状态码**）──

    /** 「一个 ASR 引擎都没注册」。 */
    const val TOKEN_NO_REGISTERED_MODEL = "NoRegisteredModel"

    /** 「至少注册一个 ASR 模型」—— 端脑给这一族的那句原话。 */
    const val TOKEN_REGISTER_AT_LEAST_ONE = "register at least one ASR model"

    /** 「配的那枚还没注册」。 */
    const val TOKEN_MODEL_NOT_REGISTERED = "ModelNotRegistered"

    /** 日志摘录的上限 —— 与 Dart 侧 `_excerpt` 逐字相同。 */
    const val EXCERPT_LIMIT = 160

    /**
     * **失败归因的三档** —— 「没配」与「坏了」必须分开说。
     *
     * ⚠️ 归因名与 Dart 侧 `AsrFailureKind` **逐字同源**
     * （`noEngineRegistered` / `modelNotRegistered` / `failed`）。
     */
    enum class FailureKind {
        /** 这台大脑**一个 ASR 引擎都没注册**。 */
        NO_ENGINE_REGISTERED,

        /** 配置指向的那枚引擎**还没注册**。 */
        MODEL_NOT_REGISTERED,

        /** **真失败**（引擎跑了但失败／网络／门）。 */
        FAILED,
    }

    /**
     * **把端脑的失败回包归成三档**。
     *
     * ⚠️ **判据靠错误体的字形，不靠状态码**：端脑对「没装引擎」回 **503**、
     * 对「配了但那枚还没注册」也回 **503**、对「显式 id 不认识」回 **400**
     * ⇒ ⇒ 状态码**分不开**这三族 ⇒ ⇒ 必须按体里的形状判。
     *
     * ⚠️ **次序与 Dart 侧逐字相同**（先「没引擎」后「那枚没注册」）
     * ⇒ ⇒ 「NoRegisteredModel」与「ModelNotRegistered」同时出现时判前者。
     */
    fun classifyFailure(status: Int, body: String): FailureKind {
        if (body.contains(TOKEN_NO_REGISTERED_MODEL) ||
            body.contains(TOKEN_REGISTER_AT_LEAST_ONE)
        ) {
            return FailureKind.NO_ENGINE_REGISTERED
        }
        if (body.contains(TOKEN_MODEL_NOT_REGISTERED)) {
            return FailureKind.MODEL_NOT_REGISTERED
        }
        return FailureKind.FAILED
    }

    /**
     * **那一档的人话** —— 与 Dart 侧 `classifyAsrFailure` 的 reason **逐字相同**
     * ⇒ ⇒ 两端对同一族失败说同一句话。
     */
    fun reasonFor(kind: FailureKind, status: Int): String = when (kind) {
        FailureKind.NO_ENGINE_REGISTERED ->
            "这台大脑还没装语音识别引擎 —— 可以添加云供应商，或下载一个本地模型"
        FailureKind.MODEL_NOT_REGISTERED ->
            "配的那枚语音识别模型还没注册 —— 换一个能用的（添加云供应商，或下载一个本地模型）"
        FailureKind.FAILED -> "转写失败（HTTP $status）"
    }

    /** 日志用的响应体摘录（真因要看得见，但不许把整段糊进日志）。 */
    fun excerpt(s: String, limit: Int = EXCERPT_LIMIT): String =
        if (s.length <= limit) s else s.substring(0, limit) + "…"

    /**
     * **PCM（16 kHz / 单声道 / 16 bit）→ WAV**（补 44 字节 RIFF 头）。
     *
     * ⚠️ **为什么要补**：端脑的 ASR 腿把音频当**文件**转上去
     * ⇒ ⇒ 裸 PCM 上游不认 ⇒ ⇒ 必须自己装上 WAV 头。
     *
     * ⚠️ **与 Dart 侧 `pcmToWav` 逐字节同构**（44 字节 RIFF，小端）。
     */
    fun pcmToWav(
        pcm: ByteArray,
        sampleRate: Int = SAMPLE_RATE,
        channels: Int = CHANNELS,
        bitsPerSample: Int = BITS_PER_SAMPLE,
    ): ByteArray {
        val dataLen = pcm.size
        val byteRate = sampleRate * channels * bitsPerSample / 8
        val blockAlign = channels * bitsPerSample / 8
        val out = ByteArray(WAV_HEADER_BYTES + dataLen)
        var i = 0

        fun putAscii(s: String) {
            for (c in s) {
                out[i] = c.code.toByte()
                i++
            }
        }

        fun putU32(v: Int) {
            out[i] = (v and 0xFF).toByte()
            out[i + 1] = ((v shr 8) and 0xFF).toByte()
            out[i + 2] = ((v shr 16) and 0xFF).toByte()
            out[i + 3] = ((v shr 24) and 0xFF).toByte()
            i += 4
        }

        fun putU16(v: Int) {
            out[i] = (v and 0xFF).toByte()
            out[i + 1] = ((v shr 8) and 0xFF).toByte()
            i += 2
        }

        putAscii("RIFF")
        putU32(36 + dataLen)
        putAscii("WAVE")
        putAscii("fmt ")
        putU32(16) // fmt chunk size
        putU16(1) // PCM
        putU16(channels)
        putU32(sampleRate)
        putU32(byteRate)
        putU16(blockAlign)
        putU16(bitsPerSample)
        putAscii("data")
        putU32(dataLen)
        System.arraycopy(pcm, 0, out, i, dataLen)
        return out
    }
}