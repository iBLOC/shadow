package com.ibloc.shadow

/**
 * **内置权重的落点口径** —— **纯 Kotlin**（一个 Android 类型都不碰）
 * ⇒ ⇒ 于是它能进 **JVM 单测**（`app/src/test/java/com/ibloc/shadow/`）
 * ⇒ ⇒ 这条不变量**不必等真机**就有读数（与 `ScreenBudget` 同一路数）。
 *
 * ## 为什么它得是纯的、且单独成文件
 *
 * 早先那一格是**内联在拷贝循环里**的（`asset.removePrefix(...)`）⇒ ⇒
 * **没有任何判据能碰到它** ⇒ ⇒ 它只是**一句注释** ⇒ ⇒ 于是「摊平」
 * 这个缺陷**静悄悄地活着** —— 在声纹上它**碰巧是对的**（只有一件、且在
 * 模型根下）⇒ ⇒ 没人看得出来 ⇒ ⇒ 直到 VAD 这种**带子目录**的权重
 * 才炸 ⇒ ⇒ 「失败长得像成功」。
 *
 * ## 它钉住的不变量（与 neuron 同一个口径）
 *
 * neuron 找 VAD 权重的口径是 **`<模型根>/vad/<家族 id>/<图>`**：
 *   · 加载面 `vad::resolve_vad_model_dir`（`src/vad/mod.rs`）
 *   · 登记面 `VadRuntimeRegistry::try_register_downloaded`（`src/vad/registry.rs`）
 * ⇒ ⇒ 两者**同一个口径** ⇒ ⇒ assets 里的
 * `models/vad/silero-vad/silero_vad.onnx` **必须**落在
 * `<模型根>/vad/silero-vad/silero_vad.onnx` ⇒ ⇒ **一个字都不能错**。
 */
object BuiltinModelPaths {
    /** assets 里的权重路径**相对模型根**的那一段前缀。 */
    const val MODELS_PREFIX = "models/"

    /**
     * **VAD 那一族在模型根下的那一格**（`<家族 id>/`）—— 与 neuron 的
     * 加载面／登记面**同一个口径**（家族 id ＝ `silero-vad`）。
     */
    const val VAD_FAMILY_DIR = "vad/silero-vad/"

    /**
     * assets 路径 → **模型根内**的相对路径（**保路径**）。
     *
     * ⚠️⚠️ **不许**改成「只取文件名」（`substringAfterLast('/')`）——
     * ⇒ ⇒ 那叫**摊平** ⇒ ⇒ VAD 那种带子目录的权重会落在模型根下
     * ⇒ ⇒ neuron **找不到** ⇒ ⇒ 「拷了」与「能用」**两件事**
     * ⇒ ⇒ **失败长得像成功**。
     *
     * ⚠️ 这一格**只此一份** —— `BuiltinModels.install()` 必须调它
     * ⇒ ⇒ 否则「判据钉住的是一份没人调的函数」＝ **灯没接线**。
     */
    fun relativeToModelRoot(asset: String): String = asset.removePrefix(MODELS_PREFIX)

    /**
     * 这个落点**是不是** neuron 找 VAD 权重的那个位置。
     *
     * ⚠️ 这是**判据那一格**（不是装饰）⇒ ⇒ JVM 单测直接调它
     * ⇒ ⇒ 「摊平 ⇒ 红」这件事**在主机上就有读数**。
     */
    fun isNeuronVadLanding(asset: String): Boolean =
        relativeToModelRoot(asset).startsWith(VAD_FAMILY_DIR)

    /** 落点的最后一段（文件名）—— neuron 的 `VAD_GRAPH_SETS` 里那件图。 */
    fun fileNameOf(asset: String): String =
        relativeToModelRoot(asset).substringAfterLast('/')
}
