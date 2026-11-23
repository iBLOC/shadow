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
 * - `nativeInitialize` takes the model's **own** `config.json` path. Do not
 *   hand it a copy from another directory: MNN resolves `llm_model` /
 *   `llm_weight` / `tokenizer_file` against the **directory of the config
 *   file** (`llmconfig.hpp`), so a copy elsewhere points at weights that
 *   are not there.
 * - The **backend** is a name (`cpu` / `opencl` / `vulkan` / `qnn`), not a
 *   number: MNN's llm config carries `backend_type` as a string.
 * - `nativeLoadModel` takes no path: the instance was already created from
 *   the config in `nativeInitialize`, and MNN's `Llm::load()` reads it.
 * - There is no reset: switching model or backend means
 *   `nativeRelease()` → `nativeInitialize(...)` → `nativeLoadModel()`.
 * - `nativeGenerate` returns **null** when nothing was produced - the Dart
 *   side turns that into a failed run instead of a fake measurement.
 */
class PrefrontalMNN {
    companion object {
        /**
         * @param configPath the model's own MNN-LLM `config.json`.
         * @param backendName `cpu` / `opencl` / `vulkan` / `qnn`.
         * @param threadNum intra-op thread count.
         * @param tmpPath per-run weight-cache directory (must be unique per
         *   model **and** backend: MNN's cache carries no model identity and
         *   a reused one produces garbage output).
         */
        external fun nativeInitialize(
            configPath: String,
            backendName: String,
            threadNum: Int,
            tmpPath: String,
        ): Boolean

        /** Load the weights. False means the load really failed. */
        external fun nativeLoadModel(): Boolean

        /**
         * @param prompt the prompt.
         * @param maxNewTokens token budget for this run.
         * @return the generated text, or null when nothing was produced.
         */
        external fun nativeGenerate(prompt: String, maxNewTokens: Int): String?

        /** Model/runtime description for diagnostics. */
        external fun nativeGetModelInfo(): String?

        /** Release the LLM instance and reset the bridge's single-instance state. */
        external fun nativeRelease()
    }
}
