package com.ibloc.shadow.mnn

/**
 * JNI declarations for the MNN-LLM bridge in
 * `android/app/src/main/cpp/mnn_bridge.cpp`.
 *
 * ## Why the names look the way they do
 *
 * The C++ side registers
 * `Java_com_ibloc_shadow_mnn_PrefrontalMNN_00024Companion_nativeXxx`.
 * `_00024` is the JNI mangling of `$`, i.e. the native functions live in the
 * **companion object** of `PrefrontalMNN` (not in the class itself).
 *
 * ⚠️ **Do NOT add `@JvmStatic`**: that would move the symbol to
 * `PrefrontalMNN.nativeXxx` and break the existing registration - the C++
 * file is the source of truth here, not our preference.
 *
 * ## Shape notes (read from mnn_bridge.cpp, not guessed)
 *
 * - `nativeGenerate` takes **only** the prompt: the token budget (512) is
 *   hard-coded on the C++ side.
 * - There is no reset: switching model or backend means
 *   `nativeRelease()` → `nativeInitialize(...)` → `nativeLoadModel(...)`.
 * - The backend is chosen by the **config file** handed to
 *   `nativeInitialize` / `nativeLoadModel` (MNN reads `backend_type` from
 *   the LLM config JSON); `backendType` is only logged by the bridge.
 */
class PrefrontalMNN {
    companion object {
        /**
         * @param modelPath model directory or config path (empty allowed: the
        *   bridge then only resolves the MNN symbols).
         * @param threadNum intra-op thread count.
         * @param backendType MNN forward type (0 CPU / 3 OpenCL / 7 Vulkan / 16 QNN).
         */
        external fun nativeInitialize(modelPath: String, threadNum: Int, backendType: Int): Boolean

        /** @param configPath path to the MNN-LLM `config.json`. */
        external fun nativeLoadModel(configPath: String): Boolean

        /** @param prompt the prompt; the token budget is fixed on the C++ side. */
        external fun nativeGenerate(prompt: String): String?

        /** Model/runtime description for diagnostics. */
        external fun nativeGetModelInfo(): String?

        /** Release the LLM instance and reset the bridge's single-instance state. */
        external fun nativeRelease()
    }
}
