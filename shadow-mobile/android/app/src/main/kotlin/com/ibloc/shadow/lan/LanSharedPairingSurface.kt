package com.ibloc.shadow.lan

import android.util.Log
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStream
import java.net.Inet4Address
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.util.Locale
import java.util.concurrent.atomic.AtomicBoolean

/**
 * **配对面** —— 本机作为提供方（A）时，局域网对端来认领的那一张面。
 *
 * ## 它只挂两条路由（契约 §2.3 / §2.5）
 *
 * | 方法 | 路径 | 语义 |
 * |---|---|---|
 * | POST | /lan/pair/claim | 对端拿一次性码来认领（⇒ 等本机人工确认） |
 * | GET  | /lan/pair/claim/{claim_id} | 对端轮询取票据 |
 *
 * ⚠️ **能力面（/lan/infer）不在这里** —— 手机这一版**不代理本机推理**
 * ⇒ ⇒ 原因与缺口登记在交付报告里（端脑那一侧还没有共享面的移动端入口）。
 *
 * ## 三道闸（顺序固定）
 *
 * ```text
 * ❶ 一次性码（6 位 / TTL 120 秒 / 用掉即废）
 * ❷ 限流（每对端 device.id 每分钟最多 10 次）
 * ❸ 三维白名单（设备 × 网段 × SSID）—— 本机当前网络身份对得上
 * ```
 *
 * ⚠️ **白名单是共享授权的硬条件**（第 0 刀裁定）⇒ ⇒ 没进白名单的对端
 * 认领不动 ⇒ ⇒ 不是「码对了就自动连」。
 */
class LanSharedPairingSurface {

    companion object {
        private const val TAG = "LanSharedPairingSurface"

        /** 请求体上限（签名要算摘要 ⇒ ⇒ 整块读进来）。 */
        private const val MAX_BODY_BYTES = 64 * 1024

        /** 认领路由（契约 §2.3）。 */
        const val PAIR_CLAIM_PATH = "/lan/pair/claim"
    }

    /** 主人那一侧的回调（**由 [LanSharedBridge] 实现**）。 */
    interface Host {
        /** 处理一次认领（**返回**响应体 JSON 与 HTTP 状态码）。 */
        fun onClaim(body: JSONObject): PairResponse

        /** 处理一次取票据（**返回**响应体 JSON 与 HTTP 状态码）。 */
        fun onPoll(claimId: String): PairResponse

        /** 本机当前网络身份（**读不到就是 null**）。 */
        fun currentIdentity(): JSONObject
    }

    /** 一次 HTTP 响应（状态码 ＋ JSON 体）。 */
    data class PairResponse(val status: Int, val body: JSONObject)

    private var host: Host? = null
    private var server: ServerSocket? = null
    private var acceptThread: Thread? = null
    private val running = AtomicBoolean(false)

    /** 真实监听端口（**系统当场分配** ⇒ 每次都不一样）。 */
    @Volatile
    var port: Int = 0
        private set

    /** 这张面开着吗。 */
    fun isRunning(): Boolean = running.get() && server != null

    /** 起这张面（**端口 0 ⇒ 系统分配**）。 */
    fun start(host: Host): Boolean {
        if (running.get()) return true
        this.host = host
        return try {
            val socket = ServerSocket(0)
            socket.reuseAddress = true
            server = socket
            port = socket.localPort
            running.set(true)
            acceptThread = Thread({ acceptLoop(socket) }, "lan-pairing-surface")
            acceptThread?.isDaemon = true
            acceptThread?.start()
            true
        } catch (e: Exception) {
            Log.w(TAG, "pairing surface start failed: " + e.javaClass.simpleName)
            running.set(false)
            server = null
            port = 0
            false
        }
    }

    /** 停这张面（**放掉监听** ⇒ 端口释放）。 */
    fun stop() {
        running.set(false)
        try {
            server?.close()
        } catch (e: Exception) {
            // ⚠️ 关不掉也要继续往下走（端口最终会释放）。
        }
        server = null
        port = 0
        acceptThread = null
    }

    /** 本机在局域网里的 IPv4（**读不到就是 null** ⇒ ⇒ 不许编）。 */
    fun localIpv4(): String? {
        return try {
            for (item in NetworkInterface.getNetworkInterfaces()) {
                for (address in item.inetAddresses) {
                    if (address is Inet4Address && !address.isLoopbackAddress) {
                        return address.hostAddress
                    }
                }
            }
            null
        } catch (e: Exception) {
            null
        }
    }

    private fun acceptLoop(socket: ServerSocket) {
        while (running.get()) {
            try {
                val client = socket.accept()
                Thread({ serve(client) }, "lan-pairing-conn").apply { isDaemon = true }.start()
            } catch (e: Exception) {
                if (!running.get()) return
            }
        }
    }

    /** 处理一次连接（**只认那两条路由**；其它一律 404）。 */
    private fun serve(client: Socket) {
        try {
            client.use {
                val reader = BufferedReader(InputStreamReader(client.getInputStream(), Charsets.UTF_8))
                val requestLine = reader.readLine() ?: return
                val parts = requestLine.split(" ")
                if (parts.size < 2) return
                val method = parts[0].uppercase(Locale.US)
                val path = parts[1]

                var contentLength = 0
                while (true) {
                    val line = reader.readLine() ?: break
                    if (line.isEmpty()) break
                    val colon = line.indexOf(':')
                    if (colon <= 0) continue
                    val name = line.substring(0, colon).trim().lowercase(Locale.US)
                    val value = line.substring(colon + 1).trim()
                    if (name == "content-length") {
                        contentLength = value.toIntOrNull() ?: 0
                    }
                }
                val bodyText = StringBuilder()
                if (contentLength > 0) {
                    val chunk = CharArray(minOf(contentLength, MAX_BODY_BYTES))
                    var read = 0
                    while (read < chunk.size) {
                        val n = reader.read(chunk, read, chunk.size - read)
                        if (n < 0) break
                        read += n
                    }
                    bodyText.append(chunk, 0, read)
                }

                val response = route(method, path, bodyText.toString())
                write(client.getOutputStream(), response)
            }
        } catch (e: Exception) {
            Log.w(TAG, "pairing surface connection failed: " + e.javaClass.simpleName)
        }
    }

    /** 路由（**只有那两条**）。 */
    private fun route(method: String, path: String, bodyText: String): PairResponse {
        val current = host ?: return PairResponse(503, errorBody("host_unavailable", "本机这一格还没准备好"))
        return try {
            when {
                method == "POST" && path.startsWith(PAIR_CLAIM_PATH) -> {
                    val body = if (bodyText.isEmpty()) JSONObject() else JSONObject(bodyText)
                    current.onClaim(body)
                }
                method == "GET" && path.startsWith(PAIR_CLAIM_PATH + "/") -> {
                    val claimId = path.substringAfter(PAIR_CLAIM_PATH + "/").substringBefore("?")
                    current.onPoll(claimId)
                }
                else -> PairResponse(404, errorBody("route_not_found", "共享面不提供这条路由"))
            }
        } catch (e: Exception) {
            PairResponse(400, errorBody("bad_request", "请求体格式不对"))
        }
    }

    /** 写响应（**两格形状**：error 中文 ＋ reason 代号）。 */
    private fun write(stream: OutputStream, response: PairResponse) {
        val payload = response.body.toString().toByteArray(Charsets.UTF_8)
        val head = StringBuilder()
        head.append("HTTP/1.1 ")
        head.append(response.status)
        head.append(" ")
        head.append(statusText(response.status))
        head.append(10.toChar())
        head.append("Content-Type: application/json; charset=utf-8")
        head.append(10.toChar())
        head.append("Content-Length: ")
        head.append(payload.size)
        head.append(10.toChar())
        head.append("Connection: close")
        head.append(10.toChar())
        head.append(10.toChar())
        stream.write(head.toString().toByteArray(Charsets.UTF_8))
        stream.write(payload)
        stream.flush()
    }

    private fun statusText(status: Int): String = when (status) {
        200 -> "OK"
        400 -> "Bad Request"
        403 -> "Forbidden"
        404 -> "Not Found"
        409 -> "Conflict"
        410 -> "Gone"
        429 -> "Too Many Requests"
        503 -> "Service Unavailable"
        else -> "Error"
    }

    /** 错误体（**两格**：中文 error ＋ 机器代号 reason）。 */
    private fun errorBody(reason: String, message: String): JSONObject {
        val body = JSONObject()
        body.put("error", message)
        body.put("reason", reason)
        return body
    }
}
