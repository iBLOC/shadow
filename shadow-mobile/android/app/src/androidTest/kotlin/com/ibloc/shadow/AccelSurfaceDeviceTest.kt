package com.ibloc.shadow

import android.util.Log
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Assert.assertEquals;
import org.junit.Assert.assertTrue;
import org.junit.Test;
import java.io.File
import java.io.InputStream;
import java.net.Socket;

/**
 * 真机那一格：**端脑那三条 accel 路由在手机这个进程里真的活着**。
 *
 * 为什么单测测不到：端脑在手机上是**内嵌**的（neuron 那个 crate 被链进
 * libencephalon.so）⇒ ⇒ 路由要么在那个进程里真的听着，要么不存在 ⇒ ⇒
 * 只能真机验。
 *
 * 为什么走 instrumentation 而不是「装 APK ＋ 起 app ＋ 读 logcat」：
 * 兄弟在飞面的 Dart 改动让 `flutter build` 编不过（map_screen.dart 引用了
 * arb 里还没有的 l10n 键）⇒ ⇒ 走 Dart 的那条路今天拿不到 APK ⇒ ⇒
 * 而这条腿**不需要 Flutter 引擎、不需要 Dart** —— instrumentation 跑在
 * app 进程里，直接调 JNI 起端脑 ⇒ ⇒ 于是它既不依赖兄弟那一格，
 * 又真的测到了同一件事：端脑在这个手机进程里起了 HTTP 面，三条路由在。
 *
 * 为什么用 raw Socket 而不是 HttpURLConnection：Android 9+ 默认禁明文
 * 流量 ⇒ ⇒ URLConnection 打 127.0.0.1 会被 cleartext 策略挡掉 ⇒ ⇒
 * 失败会长成「网络问题」而不是「路由不在」⇒ ⇒ raw socket 不受那条策略管。
 */
class AccelSurfaceDeviceTest {

    // ⚠️ 这一行存在是为了让「打包产物」有真实的输入变化 ⇒ ⇒ 否则 Gradle 会拿
    //    上一次那个 **0 字节** 的空 APK 当成「已经是最新」⇒ ⇒ 打包这一步形同没跑。

    private companion object {
        const val TAG = "AccelSurfaceDeviceTest"
        const val SHADOW_KEY = "device-probe-shadow-key"
        const val ADMIN_TOKEN = "device-probe-admin-token"

        /** 真权重（GGUF）在设备上的模型 id —— 与宿主脚本放的那一份同名。 */
        const val MODEL_ID = "qwen2.5-0.5b-instruct-q4_k_m"
    }

    @Test
    fun accelSurfaceIsAliveOnDevice() {
        val ctx = InstrumentationRegistry.getInstrumentation().targetContext
        val runtime = EncephalonRuntime.getInstance()

        assertTrue("影子锁没设上", runtime.setShadowApiKey(SHADOW_KEY))
        assertTrue("admin token 没设上", runtime.setAdminToken(ADMIN_TOKEN))

        val started = runtime.start(0, ctx.filesDir.absolutePath)
        assertTrue("端脑没起来（.so 没装进 APK，或起失败）", started)

        val agent = runtime.getAgentPort()
        val port = if (agent > 0) agent else runtime.getPort()
        assertTrue(
            "端脑 HTTP 面端口没起来（agent=$agent port=${runtime.getPort()}）",
            port > 0
        )
        Log.i(TAG, "端脑面端口 = $port（agent=$agent port=${runtime.getPort()}）")

        // ❶ 两条读面：带影子锁 ⇒ ⇒ 期望 200
        val m = probe(port, "GET", "/api/telencephalon/neuron/accel/match", mapOf("x-shadow-key" to SHADOW_KEY))
        Log.i(TAG, "accel/match => ${m.first} ${m.second.take(300)}")
        assertEquals("accel/match 路由不在（404 ＝ 端脑没起或路由没挂）", 200, m.first)

        val b = probe(port, "GET", "/api/telencephalon/neuron/accel/bench", mapOf("x-shadow-key" to SHADOW_KEY))
        Log.i(TAG, "accel/bench => ${b.first} ${b.second.take(300)}")
        assertEquals("accel/bench 路由不在（404 ＝ 端脑没起或路由没挂）", 200, b.first)

        // ❶b **落盘根**：Android 没有 `$HOME` ⇒ ⇒ 旧行为退化成相对路径
        //    （`./.neuron/bench.json`）⇒ ⇒ 进程工作目录 `/` 不可写 ⇒ ⇒
        //    「跑一遍 benchmark ⇒ ⇒ 下次注册按它走」那条链在手机上断了。
        //    ⇒ ⇒ 判据要钉的是「**绝对路径 ＋ 落在 app 私有目录的 neuron 子目录**」。
        val idxMatch = Regex("\\\"index_path\\\":\\\"([^\\\"]*)\\\"").find(b.second)
        val idxPath = idxMatch?.groupValues?.get(1) ?: ""
        Log.i(TAG, "bench 落盘根 = '$idxPath'")
        assertTrue("bench 读面没回 index_path：${b.second.take(200)}", idxPath.isNotEmpty())
        assertTrue("落盘根不是绝对路径（HOME 退化了）：'$idxPath'", idxPath.startsWith("/"))
        assertTrue("落盘根不在 app 私有目录的 neuron 子目录里：'$idxPath'", idxPath.endsWith("/neuron/bench.json"))

        // ❷ 不带任何钥匙 ⇒ ⇒ 读门应当拒绝 ⇒ ⇒ 门在守，不是敞开
        val noKey = probe(port, "GET", "/api/telencephalon/neuron/accel/match", emptyMap())
        Log.i(TAG, "accel/match（不带钥匙）=> ${noKey.first} ${noKey.second.take(200)}")
        assertTrue(
            "不带钥匙竟然过了读门（门型在真机上失效）：HTTP ${noKey.first}",
            noKey.first == 401 || noKey.first == 403
        )

        // ❸ 写面：带 admin token ⇒ ⇒ **路由存在** 就是这一格要证的
        //    ⚠️ **这条路由的 404 含义是「那一格模型不存在」**，不是「路由不在」
        //    ⇒ ⇒ 判据只看「门开着 ＋ 方法对」⇒ ⇒ 404/400 都算「路由在」。
        val r = probe(
            port, "POST", "/api/telencephalon/neuron/accel/bench/run",
            mapOf("x-admin-token" to ADMIN_TOKEN), "{\"model\":\"probe-model\",\"engine\":\"candle\"}"
        )
        Log.i(TAG, "accel/bench/run => ${r.first} ${r.second.take(300)}")
        assertTrue("accel/bench/run 门没开（401/403）", r.first != 401 && r.first != 403)
        assertTrue("accel/bench/run 方法不对（405）", r.first != 405)

        // ❹ 入账那条路由：只证「路由在」（它会真的调前额叶 ⇒ ⇒ 真机上
        //    没有模型时是 500/502 ⇒ ⇒ 那不是「路由不在」）
        val ing = probe(
            port, "POST", "/api/telencephalon/notifications/ingest",
            mapOf("x-admin-token" to ADMIN_TOKEN),
            "{\"package\":\"com.ibloc.shadow\",\"key\":\"probe-1\",\"title\":\"probe\",\"text\":\"probe\",\"postedAtMs\":1796887876702}"
        )
        Log.i(TAG, "notifications/ingest => ${ing.first} ${ing.second.take(300)}")
        assertTrue("notifications/ingest 路由不在（404）", ing.first != 404)
    }

    /**
     * **真机那一格：「跑一遍 benchmark ⇒ ⇒ 落盘 ⇒ ⇒ 下次读得到」这一整条。**
     *
     * ⚠️ **前置是「设备上真的放了权重」** —— 没放 ⇒ ⇒ 这一格测不了 ⇒ ⇒ 如实红，
     *   **不许静默跳过**（跳过会让「这一格绿」变成一句假话）。
     *
     * ⚠️ **这一格量的是四件事**（少一件都不算这一格成立）：
     *   ① `bench/run` **真的量到了**（`status=measured`）—— 不是「没报错就绿」；
     *   ② 读数**真的落在盘上**（进程自己读那个文件 ⇒ 不靠 HTTP 自证）；
     *   ③ **读面吃到了那份落盘**（换一个读法 ⇒ 结论变成「实测选出来的」）；
     *   ④ **注册面把这一枚 GGUF 注册了** —— GGUF 本来就没有 config.json ⇒ ⇒
     *      以前注册面压根不认它 ⇒ ⇒ 这一枚模型压根不会被注册。
     */
    @Test
    fun benchCellRunsLandsAndIsReadBackOnDevice() {
        val ctx = InstrumentationRegistry.getInstrumentation().targetContext
        val runtime = EncephalonRuntime.getInstance()

        assertTrue("影子锁没设上", runtime.setShadowApiKey(SHADOW_KEY))
        assertTrue("admin token 没设上", runtime.setAdminToken(ADMIN_TOKEN))
        val started = runtime.start(0, ctx.filesDir.absolutePath)
        assertTrue("端脑没起来（.so 没装进 APK，或起失败）", started)
        val agent = runtime.getAgentPort()
        val port = if (agent > 0) agent else runtime.getPort()
        assertTrue("端脑 HTTP 面端口没起来", port > 0)

        // ❶ 前置：权重在不在（设备没放 ⇒ 这一格测不了 ⇒ 如实红）
        val gguf = File(ctx.filesDir, "models/llamacpp/$MODEL_ID/model.gguf")
        Log.i(TAG, "权重 = $gguf（存在=${gguf.isFile} 大小=${if (gguf.isFile) gguf.length() else -1}）")
        assertTrue("设备上没放权重：$gguf ⇒ 这一格测不了", gguf.isFile)

        // ❷ 真跑一格（llama.cpp × cpu）—— 这一格是**本机 CPU 真的解码**
        val body = """{"model":"$MODEL_ID","engine":"llamacpp","device":"cpu","warmup":0,"repeats":1}"""
        val r = probe(
            port, "POST", "/api/telencephalon/neuron/accel/bench/run",
            mapOf("x-admin-token" to ADMIN_TOKEN), body
        )
        Log.i(TAG, "bench/run => ${r.first} ${r.second.take(800)}")
        assertEquals("bench/run 没跑起来（门／方法／参数）", 200, r.first)
        assertTrue("这一格没量到：${r.second.take(800)}", r.second.contains("\"status\":\"measured\""))
        assertTrue("这一格没落盘：${r.second.take(800)}", r.second.contains("\"saved\":\"ok\""))

        // ❸ 落盘文件真的在盘上（**进程自己读** ⇒ 不靠 HTTP 自证）
        val index = File(ctx.filesDir, "neuron/bench.json")
        assertTrue("落盘文件不在：$index", index.isFile)
        val text = index.readText()
        Log.i(TAG, "bench.json = ${text.take(500)}")
        assertTrue("落盘文件里没有这一枚模型：$MODEL_ID", text.contains(MODEL_ID))
        assertTrue("落盘文件里没有 measured 这一格", text.contains("measured"))

        // ❹ 读面吃到了那份落盘 ⇒ ⇒ 选优结论变成「实测选出来的」
        val b = probe(
            port, "GET", "/api/telencephalon/neuron/accel/bench?model=$MODEL_ID",
            mapOf("x-shadow-key" to SHADOW_KEY)
        )
        Log.i(TAG, "accel/bench?model => ${b.first} ${b.second.take(800)}")
        assertEquals("bench 读面不在", 200, b.first)
        assertTrue("选优结论不是「实测选出来的」：${b.second.take(800)}", b.second.contains("\"kind\":\"measured\""))
        assertTrue("选出来的不是 llama.cpp：${b.second.take(800)}", b.second.contains("llamacpp"))

        // ❺ 注册面把这一枚 GGUF 注册在 llama.cpp 那条腿上
        val pm = probe(
            port, "GET", "/api/telencephalon/neuron/preview/models",
            mapOf("x-shadow-key" to SHADOW_KEY)
        )
        Log.i(TAG, "preview/models => ${pm.first} ${pm.second.take(800)}")
        assertEquals("preview/models 不在", 200, pm.first)
        assertTrue("注册面没注册这一枚 GGUF：${pm.second.take(800)}", pm.second.contains(MODEL_ID))
        assertTrue("注册面没把它注册在 llama.cpp 上：${pm.second.take(800)}", pm.second.contains("LlamaCpp"))
        // ⚠ **分类目录不是模型** —— 「llamacpp」是**装着模型的分类目录** ⇒ ⇒
        //   把它注册成一枚模型 ⇒ ⇒ 注册面上却加载不了 ⇒ ⇒ 判据要钉住这一格。
        assertTrue(
            "注册面把分类目录当成模型了：${pm.second.take(800)}",
            !pm.second.contains("\"model_id\":\"llamacpp\"")
        )
    }

    /** 一次 HTTP/1.1 往返 ⇒ ⇒ (状态码, 正文)。 */
    private fun probe(
        port: Int,
        method: String,
        path: String,
        headers: Map<String, String>,
        body: String? = null
    ): Pair<Int, String> {
        val sock = Socket("127.0.0.1", port)
        sock.soTimeout = 120000
        try {
            val out = sock.getOutputStream()
            val req = StringBuilder()
            req.append("$method $path HTTP/1.1\r\n")
            req.append("Host: 127.0.0.1:$port\r\n")
            req.append("Connection: close\r\n")
            headers.forEach { (k, v) -> req.append("$k: $v\r\n") }
            val payload = body?.toByteArray()
            if (payload != null) {
                req.append("Content-Type: application/json\r\n")
                req.append("Content-Length: ${payload.size}\r\n")
            }
            req.append("\r\n")
            out.write(req.toString().toByteArray(Charsets.UTF_8))
            if (payload != null) out.write(payload)
            out.flush()

            val raw = readAll(sock.getInputStream())
            val split = raw.indexOf("\r\n\r\n")
            val head = if (split >= 0) raw.substring(0, split) else raw
            val text = if (split >= 0) raw.substring(split + 4) else ""
            val firstLine = head.lines().firstOrNull() ?: ""
            val code = firstLine.split(" ").getOrNull(1)?.toIntOrNull() ?: 0
            return code to text
        } finally {
            try { sock.close() } catch (ignored: Throwable) { }
        }
    }

    private fun readAll(input: InputStream): String {
        val buf = ByteArray(8192)
        val sb = StringBuilder()
        while (true) {
            val n = input.read(buf)
            if (n <= 0) break
            sb.append(String(buf, 0, n, Charsets.UTF_8))
        }
        return sb.toString()
    }
}