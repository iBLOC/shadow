package com.ibloc.shadow.mnn

import com.ibloc.shadow.AppLog
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel

/**
 * Method-channel bridge for the MNN-LLM runtime.
 *
 * Channel: `com.ibloc.shadow/mnn` (the constant already existed in
 * MainActivity, but no handler was ever installed - this class is the
 * missing half).
 *
 * The channel deliberately exposes only **primitives** (initialize /
 * loadModel / generate / modelInfo / release). The model *evaluation*
 * (enumerate the models on this device, run each one on each backend,
 * time it) lives on the Dart side: it needs no new native code, and it
 * stays unit-testable without a device.
 *
 * ⚠️ The bridge holds a **single** MNN instance (the C++ side is a
 * singleton): `release` must be called before switching model or backend,
 * otherwise the old instance stays loaded and the new one is ignored.
 */
class MnnBridge {
    companion object {
        private const val TAG = "MnnBridge"
    }

    fun handle(call: MethodCall, result: MethodChannel.Result) {
        try {
            when (call.method) {
                "initialize" -> {
                    val path = call.argument<String>("modelPath") ?: ""
                    val threads = call.argument<Int>("threadNum") ?: 4
                    val backend = call.argument<Int>("backendType") ?: 0
                    AppLog.i(TAG, "initialize path=$path threads=$threads backend=$backend")
                    result.success(PrefrontalMNN.nativeInitialize(path, threads, backend))
                }

                "loadModel" -> {
                    val configPath = call.argument<String>("configPath") ?: ""
                    AppLog.i(TAG, "loadModel config=$configPath")
                    result.success(PrefrontalMNN.nativeLoadModel(configPath))
                }

                "generate" -> {
                    val prompt = call.argument<String>("prompt") ?: ""
                    result.success(PrefrontalMNN.nativeGenerate(prompt))
                }

                "modelInfo" -> {
                    result.success(PrefrontalMNN.nativeGetModelInfo())
                }

                "release" -> {
                    PrefrontalMNN.nativeRelease()
                    result.success(true)
                }

                else -> {
                    // Unknown method: answer with a message the Dart side can
                    // surface, instead of silently succeeding.
                    result.error("unknown_method", "unknown method: ${call.method}", null)
                }
            }
        } catch (t: Throwable) {
            AppLog.e(TAG, "mnn call failed: ${call.method} ${t.javaClass.simpleName}: ${t.message}")
            result.error("mnn_bridge_error", "${t.javaClass.simpleName}: ${t.message}", null)
        }
    }
}
