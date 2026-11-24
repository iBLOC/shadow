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
            val model = File(filesDir, modelName)
            if (!model.exists() || model.length() == 0L) {
                assets.open(modelName).use { input ->
                    model.outputStream().use { output -> input.copyTo(output) }
                }
            }
            log("model=${model.absolutePath} len=${model.length()}")

            val env = OrtEnvironment.getEnvironment()
            log("ort env ready")

            val input = FloatArray(3 * inputSide * inputSide) { (it % 97) / 97f }
            val shape = longArrayOf(1, 3, inputSide.toLong(), inputSide.toLong())

            // 2. CPU EP
            bench("CPU", env, model, input, shape, null)

            // 3. Vulkan EP (GPU). `ep_vulkan` is the ORT session config key.
            bench("VULKAN", env, model, input, shape,
                mapOf(
                    "ep_vulkan" to "1",
                    "ep_vulkan_device_type" to "GPU",
                    "ep_vulkan_graph_mode" to "1",
                ))

            // 4. NNAPI (the vendor driver path - NPU/GPU through Android)
            bench("NNAPI", env, model, input, shape, mapOf("ep_nnapi" to "1"))

            log("ALL DONE")
        } catch (t: Throwable) {
            log("FATAL ${t.javaClass.simpleName}: ${t.message}")
            t.stackTrace.take(8).forEach { Log.i(tag, "ORT:   at $it") }
        }
    }

    private fun bench(
        label: String,
        env: OrtEnvironment,
        model: File,
        input: FloatArray,
        shape: LongArray,
        extra: Map<String, String>?,
    ) {
        var session: OrtSession? = null
        try {
            val opts = OrtSession.SessionOptions()
            // ORT's own log lines tell us which EP actually took the graph
            // (the Java API in 1.22 has no getEpAssignments()).
            opts.setSessionLogLevel(OrtLoggingLevel.ORT_LOGGING_LEVEL_VERBOSE)
            extra?.forEach { (k, v) -> opts.addConfigEntry(k, v) }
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
            log("$label: median=${sorted[sorted.size / 2]} ms  min=${sorted.first()} ms  max=${sorted.last()} ms")
            log("$label: all=$times")
        } catch (t: Throwable) {
            log("$label: FAILED ${t.javaClass.simpleName}: ${t.message}")
        } finally {
            session?.close()
        }
    }
}
