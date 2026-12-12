package com.ibloc.shadow.device

import android.content.Context
import com.ibloc.shadow.AppLog
import com.ibloc.shadow.HostSecrets
import com.ibloc.shadow.assistant.ShadowAsrClient
import java.net.HttpURLConnection
import java.net.URL
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject

/**
 * **通知入账的客户端** —— 设备把一条通知递进端脑的入账面。
 *
 * ## 走的是哪条腿
 *
 * `POST http://127.0.0.1:{agentPort}/api/telencephalon/notifications/ingest`
 * ⇒ ⇒ 端脑**直接调用前额叶**判性质与金额 ⇒ ⇒ 前额叶落海马体那两张表
 * ⇒ ⇒ 这一侧**只递事实**（不许在设备上判「这笔是不是钱」）。
 *
 * ## 为什么自己敲 HTTP 而不用现成的库
 *
 * ⚠️ Android 模块**零** HTTP 依赖 ⇒ ⇒ `HttpURLConnection` 是唯一不新增依赖的选择。
 *
 * ## 为什么 loopback 明文 HTTP 没问题
 *
 * `res/xml/network_security_config.xml` 里 `127.0.0.1` / `localhost` **明文放行**
 * ⇒ ⇒ 这一面走的是**本机回环** ⇒ ⇒ 不出设备。
 */
object NotificationIngestClient {
    private const val TAG = "ShadowNotifyIngest"

    /** 连接超时（毫秒）—— 回环本不该慢。 */
    private const val CONNECT_TIMEOUT_MS = 5_000

    /** 读超时（毫秒）—— 端脑那一段要调模型 ⇒ ⇒ 慢是正常的。 */
    private const val READ_TIMEOUT_MS = 60_000

    /**
     * **递一条通知** ⇒ ⇒ 端脑那边前额叶判完落表。
     *
     * ⚠️ **失败要说真话** ⇒ ⇒ 回 false ＋ 日志说清哪一族 ⇒ ⇒ 不许
     * 「递了但没入账」长得像「入账了」。
     */
    suspend fun ingest(
        context: Context,
        packageName: String,
        key: String,
        title: String,
        text: String,
        postedAtMs: Long,
        appLabel: String?,
    ): Boolean = withContext(Dispatchers.IO) {
        // ⚠️ **端脑得在** —— 它不在 ⇒ ⇒ 没人判性质与金额 ⇒ ⇒ 这一格不存在。
        val port = ShadowAsrClient.ensureBrain(context)
        if (port <= 0) {
            AppLog.e(TAG, "❌ 端脑没起来 ⇒ ⇒ 这条通知没入账")
            return@withContext false
        }

        val body = JSONObject()
        body.put(NotificationIngestWire.FIELD_PACKAGE, packageName)
        body.put(NotificationIngestWire.FIELD_KEY, key)
        body.put(NotificationIngestWire.FIELD_TITLE, title)
        body.put(NotificationIngestWire.FIELD_TEXT, text)
        body.put(NotificationIngestWire.FIELD_POSTED_AT_MS, postedAtMs)
        if (!appLabel.isNullOrEmpty()) {
            body.put(NotificationIngestWire.FIELD_APP_LABEL, appLabel)
        }
        val payload = body.toString().toByteArray(Charsets.UTF_8)

        val shadowKey = HostSecrets.read(context.filesDir, HostSecrets.SHADOW_KEY_FILE)
        val adminToken = HostSecrets.read(context.filesDir, HostSecrets.ADMIN_TOKEN_FILE)

        var status = -1
        var raw = ""
        try {
            val conn = URL("http://127.0.0.1:" + port + NotificationIngestWire.ENDPOINT_PATH)
                .openConnection() as HttpURLConnection
            try {
                conn.requestMethod = "POST"
                conn.doOutput = true
                conn.useCaches = false
                conn.connectTimeout = CONNECT_TIMEOUT_MS
                conn.readTimeout = READ_TIMEOUT_MS
                conn.setRequestProperty(
                    NotificationIngestWire.HEADER_CONTENT_TYPE,
                    NotificationIngestWire.CONTENT_TYPE_JSON,
                )
                if (shadowKey.isNotEmpty()) {
                    conn.setRequestProperty(NotificationIngestWire.HEADER_SHADOW_KEY, shadowKey)
                }
                if (adminToken.isNotEmpty()) {
                    conn.setRequestProperty(
                        NotificationIngestWire.HEADER_ADMIN_TOKEN,
                        adminToken,
                    )
                }
                conn.outputStream.use { it.write(payload) }
                status = conn.responseCode
                val stream = if (status in 200..299) conn.inputStream else conn.errorStream
                raw = stream?.use { it.readBytes().toString(Charsets.UTF_8) } ?: ""
            } finally {
                conn.disconnect()
            }
        } catch (e: Exception) {
            AppLog.e(TAG, "❌ 端脑不可达：", e)
            return@withContext false
        }

        if (status != 200) {
            AppLog.e(TAG, "❌ 端脑回了 HTTP " + status + "：" + raw.take(300))
            return@withContext false
        }

        // ⚠️ **回执里「要不要人复核」是这一格的关键** ⇒ ⇒ 记下来 ⇒ ⇒
        // 「入账了但要复核」与「入账了」不是同一件事。
        AppLog.i(TAG, "✅ 通知已递给端脑：" + raw.take(300))
        true
    }
}
