package com.ibloc.shadow

import android.content.Context
import android.util.Log
import java.io.File

/**
 * **内置权重**（声纹）—— 从 APK 的 assets 拷到 App 的私有目录。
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
 * ## 幂等
 *
 * 已在位且**大小**对得上 ⇒ 不重拷（每次启动都拷 28 MB 是浪费）。
 */
object BuiltinModels {
    /** 日志标签 —— 失败要**出声**（静默的 catch ＝「失败长得像成功」）。 */
    private const val TAG = "BuiltinModels"
    /** 声纹权重：CAM++（192 维）—— 随 APK 走。 */
    const val SPEAKER_EMBEDDING = "models/campplus.onnx"

    /** 随包走的内置权重清单。 */
    private val ASSETS = listOf(SPEAKER_EMBEDDING)

    /**
     * 把 assets 里的内置权重拷到 filesDir/models/。
     *
     * @return 装好的目录；建不出来时返回 null。
     *   **不抛** —— 缺权重不该让 App 起不来：声纹那条腿会**诚实地说不可用**，
     *   而不是拿零向量冒充。
     */
    fun install(context: Context): File? {
        val modelsDir = File(context.filesDir, "models")
        if (!modelsDir.exists() && !modelsDir.mkdirs()) return null
        for (asset in ASSETS) {
            val target = File(modelsDir, asset.substringAfterLast('/'))
            val expected = assetSize(context, asset)
            if (expected > 0 && target.exists() && target.length() == expected) continue
            try {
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

    /** assets 里那个条目的字节数（读不到 ⇒ -1）。 */
    private fun assetSize(context: Context, asset: String): Long = try {
        context.assets.openFd(asset).use { it.length }
    } catch (e: Exception) {
        -1L
    }
}
