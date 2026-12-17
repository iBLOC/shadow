package com.ibloc.shadow

import android.content.Context
import android.util.Log
import java.io.File

/**
 * **内置权重**（声纹 ＋ VAD）—— 从 APK 的 assets 拷到 App 的私有目录。
 *
 * ## 为什么必须拷
 *
 * APK 的 assets 是**压缩包里的条目**，不能当普通文件读 ⇒ ⇒ neuron（.so）
 * 必须读一个**真实路径** ⇒ ⇒ 落到 filesDir/models/。
 *
 * ## 落点与大脑那一侧同源
 *
 * encephalon/src/mobile/mod.rs 逐字：
 * model_dir: data_dir.map(|d| PathBuf::from(format!("{d}/models")))
 * ⇒ ⇒ 大脑把 filesDir/models 指给 neuron（NEURON_MODELS_DIR）
 * ⇒ ⇒ **零配置**：用户什么都不用做。
 *
 * ## ⚠️ 拷贝**必须保路径**（2026-12-17 那一刀的真撞）
 *
 * 早先这一格是 `File(modelsDir, asset.substringAfterLast('/'))` ⇒ ⇒ **摊平**。
 * 声纹只有一件（`campplus.onnx`）⇒ ⇒ 摊平与保路径**碰巧一样** ⇒ ⇒ 没人看出来。
 * VAD 不是：neuron 找的是 `<模型根>/vad/<模型 id>/`（`vad::resolve_vad_model_dir`
 * 与 `VadRuntimeRegistry::try_register_downloaded` **同一个口径**）
 * ⇒ ⇒ 摊平会把那份图落在 `<模型根>/silero_vad.onnx` ⇒ ⇒ neuron **找不到**
 * ⇒ ⇒ 「拷了」与「能用」**两件事** ⇒ ⇒ **失败长得像成功**。
 * ⇒ ⇒ 所以这里保路径：`models/vad/silero-vad/silero_vad.onnx` ⇒ ⇒
 * `<模型根>/vad/silero-vad/silero_vad.onnx`。
 *
 * ## ⚠️ 幂等判断曾经**从来没生效过**（同一刀）
 *
 * 判「已在位且大小对得上」用的是 `assets.openFd(asset)` —— ⚠️ **压缩的 asset
 * 拿不到 fd**（`openFd` 对压缩条目直接抛）⇒ ⇒ APK 里的 asset 全是 deflate
 * 压缩的（实测 `assets/models/campplus.onnx` 的压缩方法＝8）⇒ ⇒ 取大小
 * 一直返回 -1 ⇒ ⇒ 「大小对得上」这个条件**永远不成立** ⇒ ⇒ **每次启动都重拷
 * 28 MB ＋ 1.8 MB** ⇒ ⇒ 注释里写的「不重拷」是**一句假话**。
 * ⇒ ⇒ 现在改成：先试 openFd（未压缩时快），拿不到就**流式数长度**。
 */
object BuiltinModels {
    /** 日志标签 —— 失败要**出声**（静默的 catch ＝「失败长得像成功」）。 */
    private const val TAG = "BuiltinModels"

    /** 声纹权重：CAM++（192 维）—— 随 APK 走。 */
    const val SPEAKER_EMBEDDING = "models/campplus.onnx"

    /**
     * VAD 权重：Silero VAD（1.8 MB）—— 随 APK 走。
     *
     * ⚠️ **保路径**：neuron 找的是 `<模型根>/vad/silero-vad/`（模型 id ＝ 家族 id
     * ＝ `silero-vad`）⇒ ⇒ 这条路径**一个字都不能错**。
     */
    const val VAD_SILERO = "models/vad/silero-vad/silero_vad.onnx"

    /** 随包走的内置权重清单。 */
    private val ASSETS = listOf(SPEAKER_EMBEDDING, VAD_SILERO)

    /**
     * 把 assets 里的内置权重拷到 filesDir/models/（**保路径**）。
     *
     * @return 装好的目录；建不出来时返回 null。
     *   **不抛** —— 缺权重不该让 App 起不来：声纹／VAD 那两条腿会**诚实地说不可用**，
     *   而不是拿零向量冒充。
     */
    fun install(context: Context): File? {
        val modelsDir = File(context.filesDir, "models")
        if (!modelsDir.exists() && !modelsDir.mkdirs()) return null
        for (asset in ASSETS) {
            // ⚠️ **保路径**（不许摊平）—— 见文件头那一节。
            // ⚠️ 口径**只此一份**（在纯 Kotlin 的 `BuiltinModelPaths` 里）
            //    ⇒ ⇒ JVM 单测钉的是**这一格真正在用的那份** ⇒ ⇒ 否则
            //    「判据钉住一份没人调的函数」＝ **灯没接线**。
            val rel = BuiltinModelPaths.relativeToModelRoot(asset)
            val target = File(modelsDir, rel)
            val expected = assetSize(context, asset)
            if (expected > 0 && target.exists() && target.length() == expected) continue
            try {
                target.parentFile?.let { if (!it.exists()) it.mkdirs() }
                context.assets.open(asset).use { input ->
                    target.outputStream().use { out -> input.copyTo(out) }
                }
                Log.i(TAG, "copied $asset -> $target (${target.length()} B)")
            } catch (e: Exception) {
                // ⚠️ **不许把失败吞掉**（2026-11-26 真机实测）—— 静默的 catch
                // ⇒ ⇒ 「装了但没装成功」**长得像成功**（App 照常起来、端脑照常起来）
                // ⇒ ⇒ 而「用户零配置」这件事**没兑现** ⇒ ⇒ ⇒ 失败要说真话。
                // ⚠️ **别把「这个包没带它」当理由**：发行链（release.yml）**必须**
                //   在 Build APK **之前**把权重拉进 assets ⇒ ⇒ 到这里还没带 ⇒ ⇒
                //   **那就是发行链漏了一步**，不是「开发期构建」的正常情况。
                Log.w(TAG, "copy $asset -> $target FAILED: ${e.javaClass.simpleName}: ${e.message}")
            }
        }
        return modelsDir
    }

    /**
     * assets 里那个条目的字节数（读不到 ⇒ -1）。
     *
     * ⚠️ **压缩的 asset 拿不到 fd** ⇒ ⇒ `openFd` 抛 ⇒ ⇒ **必须**有第二条路
     * （流式数长度）⇒ ⇒ 否则「已在位就不重拷」**永远不成立**（每次启动重拷 28 MB）。
     */
    private fun assetSize(context: Context, asset: String): Long {
        try {
            context.assets.openFd(asset).use { return it.length }
        } catch (e: Exception) {
            // ⚠️ 压缩条目走这里 —— **不是错误**，是常态。
        }
        return try {
            context.assets.open(asset).use { input ->
                var total = 0L
                val buf = ByteArray(64 * 1024)
                while (true) {
                    val n = input.read(buf)
                    if (n <= 0) break
                    total += n
                }
                total
            }
        } catch (e: Exception) {
            -1L
        }
    }
}
