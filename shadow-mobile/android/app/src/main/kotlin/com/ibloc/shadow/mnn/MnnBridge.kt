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
 *
 * ⚠️ **`libmnnbridge.so` is loaded here, lazily and explicitly.** An
 * earlier version of this chain never called `System.loadLibrary` at all,
 * so every native call died with `UnsatisfiedLinkError` - and the Dart
 * side had no way to tell "the bridge is not there" from "the model is
 * slow". Now a missing library is reported as such.
 */
class MnnBridge {
    companion object {
        private const val TAG = "MnnBridge"
        private const val LIBRARY = "mnnbridge"
    }

    private var nativeReady: Boolean? = null

    /**
     * Load the native library once. Returns false (and answers the call with
     * an error) when the library is not in the APK.
     */
    private fun ensureNative(result: MethodChannel.Result): Boolean {
        nativeReady?.let { return it }
        return try {
            System.loadLibrary(LIBRARY)
            nativeReady = true
            true
        } catch (t: Throwable) {
            nativeReady = false
            AppLog.e(TAG, "cannot load lib$LIBRARY.so: ${t.javaClass.simpleName}: ${t.message}")
            result.error(
                "mnn_native_unavailable",
                "lib$LIBRARY.so is not loadable: ${t.javaClass.simpleName}: ${t.message}",
                null,
            )
            false
        }
    }

    fun handle(call: MethodCall, result: MethodChannel.Result) {
        if (!ensureNative(result)) return
        try {
            when (call.method) {
                "initialize" -> {
                    val configPath = call.argument<String>("configPath") ?: ""
                    val backend = call.argument<String>("backendName") ?: "cpu"
                    val threads = call.argument<Int>("threadNum") ?: 4
                    val tmpPath = call.argument<String>("tmpPath") ?: ""
                    AppLog.i(TAG, "initialize config=$configPath backend=$backend threads=$threads")
                    result.success(
                        PrefrontalMNN.nativeInitialize(configPath, backend, threads, tmpPath),
                    )
                }

                "loadModel" -> {
                    result.success(PrefrontalMNN.nativeLoadModel())
                }

                "generate" -> {
                    val prompt = call.argument<String>("prompt") ?: ""
                    val maxTokens = call.argument<Int>("maxNewTokens") ?: 64
                    result.success(PrefrontalMNN.nativeGenerate(prompt, maxTokens))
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
