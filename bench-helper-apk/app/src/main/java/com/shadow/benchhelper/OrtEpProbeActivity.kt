package com.shadow.benchhelper

import android.os.Bundle
import android.util.Log
import androidx.activity.ComponentActivity
import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtLoggingLevel
import ai.onnxruntime.OrtSession
import java.io.File
import java.nio.FloatBuffer
import kotlin.system.measureNanoTime

/**
 * ONNX Runtime Mobile execution-provider probe.
 *
 * Question: on a retail phone, inside an ordinary app, does ORT's GPU path
 * (Vulkan EP) work at all - and how much faster is it than the CPU EP?
 *
 * Why this matters for neuron: neuron's vision leg is already ONNX Runtime
 * (.onnx models via src/vision/ort_runtime.rs). If the Vulkan EP works here,
 * the vision models can use the GPU without vendoring any Qualcomm library
 * (libvulkan.so is a system library; only MNN's OpenCL path needs the
 * vendored libgsl/libCB/libOpenCL stack).
 *
 * API shapes below were read from the AAR with javap, not guessed:
 *   - SessionOptions is the NESTED class OrtSession.SessionOptions
 *   - OnnxValue (what Result.get returns) must be cast to OnnxTensor to
 *     reach getFloatBuffer()
 *   - EP registration: addNnapi() / addCUDA() / addXnnpack() / ... ;
 *     there is NO addVulkan() and OrtProvider has NO VULKAN member.
 */
class OrtEpProbeActivity : ComponentActivity() {

    private val tag = "SHADOWBENCH"

    /** Input side length is 256 - the file name carries it (see below). */
    private val inputSide = 256

    private val modelName = "probe_conv_gemm_$inputSide.onnx"

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // ⚠️ The worker method is named `runProbe`, NOT `run`: inside a
        // `Thread { ... }` SAM lambda a bare `run()` can resolve to
        // `Thread.run()` (the empty override) instead of this class's
        // method - which silently starts a thread that does nothing.
        Thread { runProbe() }.start()
    }

    private fun log(msg: String) {
        Log.i(tag, "ORT: $msg")
    }

    private fun runProbe() {
        try {
            // 1. stage the model into the app's own storage
            //
            // ⚠️ The file name carries the input size on purpose: gradle's
            // asset merge can serve a stale copy under an unchanged name
            // (we shipped a 224-input model once while the code fed 256 -
            // every EP then failed with "Got: 256 Expected: 224").
            //
            // ⚠️⚠️ **每次都覆盖**（2026-12-08 修）：原来写的是「文件在 ⇒ 不写」⇒ ⇒ 换图之后
            //   **设备上那份残留**会被继续用 ⇒ ⇒ 读数对应的是**上一张图**⇒ ⇒ 而日志只打 len
            //   ⇒ 看不出来 ⇒ ⇒ **失败长得像成功**（实测：装进新图（1,107,604 B），设备上跑的
            //   仍是旧图（1,107,615 B））。⇒ ⇒ 现在无条件覆盖（1.1 MB，复制成本可忽略）。
            val model = File(filesDir, modelName)
            assets.open(modelName).use { input ->
                model.outputStream().use { output -> input.copyTo(output) }
            }
            log("model=${model.absolutePath} len=${model.length()}")

            val env = OrtEnvironment.getEnvironment()
            // ⚠️ **先问「这一支 build 到底有哪几个 EP」**（2026-12-08 加）——
            //   ORT 的 Java API 里 `ep_vulkan` / `ep_nnapi` 这种**配置项根本不存在**
            //   （实测：libonnxruntime.so 里连这两个字符串都搜不到）⇒ ⇒ 写进去**不报错**
            //   ⇒ ⇒ session 照样建起来 ⇒ ⇒ 读数照样出得来 ⇒ ⇒ **失败长得像成功**。
            //   ⇒ ⇒ 真注册是 `addNnapi()` 这类**方法**，不是配置项。
            val available = OrtEnvironment.getAvailableProviders().map { it.name }.sorted()
            log("PROVIDERS available=${available.joinToString(",")}")

            val input = FloatArray(3 * inputSide * inputSide) { (it % 97) / 97f }
            val shape = longArrayOf(1, 3, inputSide.toLong(), inputSide.toLong())

            // 2. CPU EP —— 基准档
            val cpu = bench("CPU", env, model, input, shape) { }
            val cpuPlace = placement(env, model, input, shape, "CPU") { }

            // 3. NNAPI —— **真注册**（addNnapi()，不是配置项）
            val nn = bench("NNAPI", env, model, input, shape) { it.addNnapi() }
            val nnPlace = placement(env, model, input, shape, "NNAPI") { it.addNnapi() }

            // 4. VULKANKEY —— **负控**：只塞配置项，看它会不会**真的**把算子放到 GPU
            //   （实测：不会 ⇒ ⇒ 上一轮那句「VULKAN session created」是**假的**）
            val vkKey = bench("VULKANKEY", env, model, input, shape) {
                it.addConfigEntry("ep_vulkan", "1")
            }
            val vkKeyPlace = placement(env, model, input, shape, "VULKANKEY") {
                it.addConfigEntry("ep_vulkan", "1")
            }

            // 5. VULKAN —— 这一支 AAR **没有** Vulkan EP ⇒ ⇒ 记 NA，**不许**记成一个
            //   「跑过了、就是慢」的数（那会把「没跑」说成「跑了但没赢」）。
            log("VULKAN NA —— 本 AAR 的 OrtProvider 枚举里没有 VULKAN，也没有 addVulkan()")

            // ⚠️ **摘要行** —— 「三档都没有」与「三档都跑了但都很慢」必须**分得开**⇒ ⇒
            //   少一行 ⇒ ⇒ 读日志的人只能靠「有没有数字」去猜 ⇒ ⇒ 失败长得像成功。
            log("SUMMARY CPU=${cpu ?: -1} NNAPI=${nn ?: -1} VULKANKEY=${vkKey ?: -1} VULKAN=NA")
            // ⚠️ **落点行** —— 「这一档的算子**真的**跑在哪个 EP 上」⇒ ⇒ 唯一能证伪
            //   「VULKAN/NNAPI 跑过了」这句话的东西（ORT 自己的 profile JSON 逐节点 provider）。
            log("PLACEMENT CPU=$cpuPlace NNAPI=$nnPlace VULKANKEY=$vkKeyPlace VULKAN=NA")
            log("ALL DONE")
        } catch (t: Throwable) {
            log("FATAL ${t.javaClass.simpleName}: ${t.message}")
            t.stackTrace.take(8).forEach { Log.i(tag, "ORT:   at $it") }
            // ⚠️ **显式的「没跑成」标记** —— 资产缺失／session 建不起来时，
            //   若没有这一行 ⇒ ⇒ 日志里只有一条 FATAL ⇒ ⇒ 与「跑完了但没数字」长得一样。
            log("SUMMARY ABORTED")
        }
    }

    /** 跑一档 EP ⇒ ⇒ 返回中位数（ms）；失败 ⇒ ⇒ null（摘要行里记 −1）。 */
    private fun bench(
        label: String,
        env: OrtEnvironment,
        model: File,
        input: FloatArray,
        shape: LongArray,
        configure: (OrtSession.SessionOptions) -> Unit,
    ): Long? {
        var session: OrtSession? = null
        try {
            val opts = OrtSession.SessionOptions()
            // ORT's own log lines tell us which EP actually took the graph
            // (the Java API in 1.22 has no getEpAssignments()).
            //
            // ⚠️ **每档一个 logger id**（2026-12-08 补）：ORT 的原生日志走 logcat 的
            //   `onnxruntime` 标签 ⇒ ⇒ 三档建 session 的「算子放在哪个 EP 上」日志
            //   **混在一起** ⇒ ⇒ 「VULKAN 到底拿到几个算子」根本分不清是哪一档的
            //   ⇒ ⇒ **失败长得像成功**。⇒ ⇒ 现在按档打 id（probe-CPU / probe-NNAPI /
            //   probe-VULKANKEY），归因才是确定的。
            opts.setLoggerId("probe-$label")
            opts.setSessionLogLevel(OrtLoggingLevel.ORT_LOGGING_LEVEL_VERBOSE)
            configure(opts)
            session = env.createSession(model.absolutePath, opts)
            log("$label: session created")

            // warmup (EP compile / shader warmup happens here)
            repeat(2) {
                OnnxTensor.createTensor(env, FloatBuffer.wrap(input), shape).use { t ->
                    session!!.run(mapOf("input" to t)).use { outs ->
                        (outs[0] as OnnxTensor).getFloatBuffer()
                    }
                }
            }

            val times = ArrayList<Long>()
            repeat(6) {
                val ns = measureNanoTime {
                    OnnxTensor.createTensor(env, FloatBuffer.wrap(input), shape).use { t ->
                        session!!.run(mapOf("input" to t)).use { outs ->
                            (outs[0] as OnnxTensor).getFloatBuffer()
                        }
                    }
                }
                times.add(ns / 1_000_000L)
            }
            val sorted = times.sorted()
            val median = sorted[sorted.size / 2]
            log("$label: median=$median ms  min=${sorted.first()} ms  max=${sorted.last()} ms")
            log("$label: all=$times")
            return median
        } catch (t: Throwable) {
            log("$label: FAILED ${t.javaClass.simpleName}: ${t.message}")
            return null
        } finally {
            session?.close()
        }
    }

    /**
     * 这一档的算子**真的**跑在哪个 EP 上？⇒ ⇒ 读 ORT 自己的 profile JSON（逐节点 provider）。
     *
     * WHY 不能只看「session created」：2026-12-08 实测踩到 ⇒ ⇒ `addConfigEntry("ep_vulkan","1")`
     *   之后 session 照样建起来、读数照样出得来 ⇒ ⇒ 而 ORT 的 `Node placements` 明写
     *   `All nodes placed on [CPUExecutionProvider]. Number of nodes: 8` ⇒ ⇒ **GPU 一格没拿到**
     *   ⇒ ⇒ 「VULKAN 跑过、只是慢」与「VULKAN 压根没注册」**长得一模一样**。
     *
     * ⇒ ⇒ 这里单开一个 session（开 profiling）把落点**读回来**：
     *   返回值形如 `CPUExecutionProvider=8,NnapiExecutionProvider=0`（⇒ ⇒ 全在 CPU）。
     */
    /**
     * 数「一个核吃进去几个张量」—— **括号要配平**。
     *
     * ⚠️⚠️ **这里撞过一次「尺子失明」**（2026-12-08）：正则 `\[(.*?)\]` 是**非贪婪**的
     *   ⇒ ⇒ 它在**第一个** `]` 处停下 ⇒ ⇒ 而那个 `]` 藏在第一个张量的 `[1,3,256,256]` 里
     *   ⇒ ⇒ 数出来**恒为 1** ⇒ ⇒ 读数「max_inputs=1」⇒ ⇒ 看着像「只吃了一个张量」
     *   ⇒ ⇒ 而真值是 **11**（NNAPI 那个融合核吃掉了整张图）⇒ ⇒ **失败长得像成功**。
     * ⇒ ⇒ 改**配平括号**：数元素级的 `{`。
     */
    private fun countShapeEntries(line: String, marker: Regex): Int {
        val m = marker.find(line) ?: return 0
        var i = m.range.last + 1 // 第一个 '[' 之后
        var depth = 1
        var count = 0
        while (i < line.length && depth > 0) {
            when (line[i]) {
                '[' -> depth++
                ']' -> depth--
                '{' -> if (depth == 1) count++
            }
            i++
        }
        return count
    }

    private fun placement(
        env: OrtEnvironment,
        model: File,
        input: FloatArray,
        shape: LongArray,
        label: String,
        configure: (OrtSession.SessionOptions) -> Unit,
    ): String {
        var session: OrtSession? = null
        return try {
            val opts = OrtSession.SessionOptions()
            opts.setLoggerId("probe-$label-place")
            opts.setSessionLogLevel(OrtLoggingLevel.ORT_LOGGING_LEVEL_VERBOSE)
            configure(opts)
            // ⚠️ profiling 文件**必须给绝对路径**：Android 上进程的 CWD 是 `/`（只读）
            //   ⇒ ⇒ 只给前缀名 ⇒ ⇒ ORT 写不出来 ⇒ ⇒ 静默没有 profile ⇒ ⇒ 落点判不了。
            val prefix = File(filesDir, "ortprof-$label").absolutePath
            opts.enableProfiling(prefix)
            session = env.createSession(model.absolutePath, opts)
            OnnxTensor.createTensor(env, FloatBuffer.wrap(input), shape).use { t ->
                session!!.run(mapOf("input" to t)).use { outs ->
                    (outs[0] as OnnxTensor).getFloatBuffer()
                }
            }
            val path = session.endProfiling()
            session.close()
            session = null
            if (path.isNullOrBlank() || !File(path).exists()) {
                return "UNKNOWN(profile='$path')"
            }
            val text = File(path).readText()
            val nodeLine = Regex("\"cat\"\\s*:\\s*\"Node\"")
            val provRe = Regex("\"provider\"\\s*:\\s*\"([^\"]+)\"")
            val inputsRe = Regex("\"input_type_shape\"\\s*:\\s*\\[")
            val byProvider = LinkedHashMap<String, MutableList<Int>>()
            for (line in text.lines()) {
                if (!nodeLine.containsMatchIn(line)) continue
                val prov = provRe.find(line)?.groupValues?.get(1) ?: continue
                // ⚠️ **max_inputs** —— 「一个核吃进去几个张量」⇒ ⇒ 看得出**融合**得有多狠。
                //   NNAPI 那档会把**整张图**融成**一个**核（11 个张量）⇒ ⇒ 光看「1 个核」
                //   会被误读成「NNAPI 只拿到了 1 个算子」⇒ ⇒ **读法上的失败长得像成功**。
                val inputs = countShapeEntries(line, inputsRe)
                byProvider.getOrPut(prov) { mutableListOf() }.add(inputs)
            }
            if (byProvider.isEmpty()) {
                "UNKNOWN(profile 里没有 Node 事件，len=${text.length})"
            } else {
                byProvider.entries.sortedBy { it.key }.joinToString(",") { (p, ins) ->
                    "$p:kernels=${ins.size},max_inputs=${ins.maxOrNull() ?: 0}"
                }
            }
        } catch (t: Throwable) {
            "UNKNOWN(${t.javaClass.simpleName}: ${t.message})"
        } finally {
            session?.close()
        }
    }
}