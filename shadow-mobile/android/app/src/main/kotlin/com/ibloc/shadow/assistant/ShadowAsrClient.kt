package com.ibloc.shadow.assistant

import android.content.Context
import android.util.Base64
import com.ibloc.shadow.AppLog
import com.ibloc.shadow.BuiltinModels
import com.ibloc.shadow.EncephalonRuntime
import com.ibloc.shadow.HostSecrets
import java.net.HttpURLConnection
import java.net.URL
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject

/**
 * **一次转写的失败是哪一族** —— 原生这一侧特有的几族（与端脑的归因分开）。
 *
 * ⚠️ **为什么分两套归因**：
 * - [ShadowAsrWire.FailureKind] 是**端脑那侧**的归因（「没装引擎」／「那枚没注册」／
 *   「真失败」）⇒ ⇒ 它由**响应体的字形**决定 ⇒ ⇒ 与 Dart 侧逐字同源；
 * - 这一族是**原生这一侧**的（「没录到声音」／「端脑没起来」……）⇒ ⇒ 决定
 *   **回给系统哪个错误码**（`ERROR_NO_MATCH` 还是 `ERROR_SERVER`）。
 * */
enum class ShadowAsrError {
    /** 成了。 */
    NONE,

    /** 一个字节都没录到。 */
    NO_AUDIO,

    /** 端脑回了 200，但文本是空的（没听出内容）。 */
    EMPTY_TEXT,

    /** 端脑回了 200，但**回应解不开**。 */
    DECODE_FAILED,

    /** 端脑没起来／不可达。 */
    BRAIN_UNAVAILABLE,

    /** 端脑回了非 200。 */
    HTTP_FAILED,
}

/**
 * **一次转写的结果** —— 失败要带出去（不许只留一行日志）。
 *
 * ⚠️ [detail] 是**端脑原话**（证据）⇒ ⇒ 只进日志，不进界面。
 */
class ShadowAsrResult(
    val ok: Boolean,
    val text: String?,
    val reason: String?,
    val kind: ShadowAsrWire.FailureKind?,
    val detail: String?,
    val error: ShadowAsrError,
)

/**
 * 「影」的**原生 ASR 客户端** —— 一段 PCM ⇒ 一段文字。
 *
 * ## 走的是哪条腿
 *
 * 与 Dart 侧 [AsrEngine] **完全同一条**：
 * `POST http://127.0.0.1:{agentPort}/api/telencephalon/voice/transcribe`。
 * ⇒ ⇒ **请求体不带 model** ⇒ ⇒ 端脑自己按「显式 → 叶区覆盖 → 全局默认」解析
 * ⇒ ⇒ 「能力页那张『语音识别』档说了算」⇒ ⇒ 客户端不猜模型。
 *
 * ## 为什么自己敲 HTTP 而不用现成的库
 *
 * ⚠️ Android 模块**零** HTTP 依赖（`okhttp` 随 MNN 那一族整个退役了）
 * ⇒ ⇒ `HttpURLConnection` 是**唯一**不新增依赖的选择。
 *
 * ## 为什么 loopback 明文 HTTP 没问题
 *
 * `res/xml/network_security_config.xml` 里 `127.0.0.1` / `localhost` **明文放行**
 * ⇒ ⇒ 这一面走的是**本机回环** ⇒ ⇒ 不出设备。
 */
object ShadowAsrClient {
    private const val TAG = "ShadowNativeAsr"

    /** 连接超时（毫秒）—— 回环本不该慢，慢就是**出事了**。 */
    private const val CONNECT_TIMEOUT_MS = 10_000

    /** 读超时（毫秒）—— 本地 ASR 可能要几十秒。 */
    private const val READ_TIMEOUT_MS = 120_000

    /**
     * **转写** —— 一段 PCM ⇒ 一段文字。
     *
     * @param lobe 带了 ⇒ 端脑先查**那个叶区**的分档覆盖，再回落全局默认。
     */
    suspend fun transcribe(
        context: Context,
        pcm: ByteArray,
        lobe: String? = null,
    ): ShadowAsrResult = withContext(Dispatchers.IO) {
        if (pcm.isEmpty()) {
            return@withContext ShadowAsrResult(
                ok = false,
                text = null,
                reason = "没录到声音",
                kind = null,
                detail = null,
                error = ShadowAsrError.NO_AUDIO,
            )
        }

        val port = ensureBrain(context)
        if (port <= 0) {
            return@withContext ShadowAsrResult(
                ok = false,
                text = null,
                reason = "端脑没起来（端口未知）",
                kind = null,
                detail = null,
                error = ShadowAsrError.BRAIN_UNAVAILABLE,
            )
        }

        val wav = ShadowAsrWire.pcmToWav(pcm)
        val body = JSONObject()
        body.put(ShadowAsrWire.FIELD_AUDIO, Base64.encodeToString(wav, Base64.NO_WRAP))
        if (!lobe.isNullOrEmpty()) body.put(ShadowAsrWire.FIELD_LOBE, lobe)
        val payload = body.toString().toByteArray(Charsets.UTF_8)

        val shadowKey = HostSecrets.read(context.filesDir, HostSecrets.SHADOW_KEY_FILE)
        val adminToken = HostSecrets.read(context.filesDir, HostSecrets.ADMIN_TOKEN_FILE)

        AppLog.i(TAG, "→ 转写请求已发 port=$port pcm=${pcm.size} B wav=${wav.size} B")

        var status = -1
        var raw = ""
        try {
            val conn = URL("http://127.0.0.1:" + port + ShadowAsrWire.ENDPOINT_PATH)
                .openConnection() as HttpURLConnection
            try {
                conn.requestMethod = "POST"
                conn.doOutput = true
                conn.useCaches = false
                conn.connectTimeout = CONNECT_TIMEOUT_MS
                conn.readTimeout = READ_TIMEOUT_MS
                conn.setRequestProperty(
                    ShadowAsrWire.HEADER_CONTENT_TYPE,
                    ShadowAsrWire.CONTENT_TYPE_JSON,
                )
                if (shadowKey.isNotEmpty()) {
                    conn.setRequestProperty(ShadowAsrWire.HEADER_SHADOW_KEY, shadowKey)
                }
                if (adminToken.isNotEmpty()) {
                    conn.setRequestProperty(ShadowAsrWire.HEADER_ADMIN_TOKEN, adminToken)
                }
                conn.outputStream.use { it.write(payload) }
                status = conn.responseCode
                val stream = if (status in 200..299) conn.inputStream else conn.errorStream
                raw = stream?.use { it.readBytes().toString(Charsets.UTF_8) } ?: ""
            } finally {
                conn.disconnect()
            }
        } catch (e: Exception) {
            AppLog.e(TAG, "❌ 端脑不可达：" + e.message, e)
            return@withContext ShadowAsrResult(
                ok = false,
                text = null,
                reason = "端脑不可达：" + e.message,
                kind = null,
                detail = null,
                error = ShadowAsrError.BRAIN_UNAVAILABLE,
            )
        }

        if (status != 200) {
            val kind = ShadowAsrWire.classifyFailure(status, raw)
            val detail = ShadowAsrWire.excerpt(raw)
            val reason = ShadowAsrWire.reasonFor(kind, status)
            AppLog.e(TAG, "❌ 端脑回了 HTTP " + status + " [" + kind + "]：" + detail)
            return@withContext ShadowAsrResult(
                ok = false,
                text = null,
                reason = reason,
                kind = kind,
                detail = detail,
                error = ShadowAsrError.HTTP_FAILED,
            )
        }

        val text = try {
            JSONObject(raw).optString(ShadowAsrWire.FIELD_TEXT, "").trim()
        } catch (e: Exception) {
            AppLog.e(TAG, "❌ 端脑的转写回应解不开：" + e.message, e)
            return@withContext ShadowAsrResult(
                ok = false,
                text = null,
                reason = "端脑的转写回应解不开：" + e.message,
                kind = null,
                detail = ShadowAsrWire.excerpt(raw),
                error = ShadowAsrError.DECODE_FAILED,
            )
        }

        if (text.isEmpty()) {
            AppLog.e(TAG, "❌ 端脑回了空转写（没听出内容）")
            return@withContext ShadowAsrResult(
                ok = false,
                text = null,
                reason = "端脑回了空转写（没听出内容）",
                kind = null,
                detail = null,
                error = ShadowAsrError.EMPTY_TEXT,
            )
        }

        AppLog.i(TAG, "✅ 转写成功：" + text)
        ShadowAsrResult(
            ok = true,
            text = text,
            reason = null,
            kind = null,
            detail = null,
            error = ShadowAsrError.NONE,
        )
    }

    /**
     * **把大脑叫起来**（幂等）⇒ ⇒ 返回端脑面的端口；起不来回 0。
     *
     * ⚠️ **为什么要有这一步**：识别服务**可能**在 Flutter 那一侧还没起来时
     * 就被系统叫到了（用户先按助理键，后开 App）⇒ ⇒ 原生这一侧要能**自给自足**。
     *
     * ⚠️ **锁住运行时**：MainActivity 的 "start" 分支锁**同一把锁**
     * ⇒ ⇒ 「叫醒大脑」这件事**全进程只有一份** ⇒ ⇒ 不会起两个 brain
     * ⇒ ⇒ （两个 brain 抢同一个 filesDir ⇒ ⇒ 记忆与配置互相踩）。
     */
    fun ensureBrain(context: Context): Int {
        val runtime = EncephalonRuntime.getInstance()
        synchronized(runtime) {
            if (runtime.isRunning()) {
                val port = runtime.getAgentPort()
                if (port > 0) {
                    AppLog.i(TAG, "端脑已在跑（agentPort=" + port + "）⇒ ⇒ 复用")
                    return port
                }
                AppLog.w(TAG, "大脑在跑但端脑面没起来（agentPort=0）⇒ ⇒ 不再起第二份")
                return 0
            }
            AppLog.i(TAG, "端脑没起来 ⇒ ⇒ 原生这一侧把它叫醒")
            BuiltinModels.install(context)
            val started = runtime.start(0, context.filesDir.absolutePath)
            val port = runtime.getAgentPort()
            if (started && port > 0) {
                AppLog.i(TAG, "✅ 端脑已就绪，agentPort=" + port)
                return port
            }
            AppLog.e(TAG, "❌ 端脑起不来（started=" + started + " agentPort=" + port + "）")
            return 0
        }
    }
}