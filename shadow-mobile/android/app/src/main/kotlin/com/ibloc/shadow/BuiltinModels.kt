package com.ibloc.shadow

import android.content.Context
import android.util.Log
import java.io.File

/**
 * **内置权重**（声纹 ＋ 关键词唤醒）—— 从 APK 的 assets 拷到 App 的私有目录。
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
 * ## 两种形状
 *
 * ❶ **单文件**（声纹）：assets/models/campplus.onnx → filesDir/models/campplus.onnx
 * ❷ **目录树**（关键词唤醒那一族）：assets/models/kws/<family>/ 下的**整棵树**
 *    → filesDir/models/kws/<family>/
 *    ⇒ ⇒ **为什么这一族必须是一棵树**：引擎要**同一个目录里**同时有
 *    三件图（encoder／decoder／joiner）＋ 建模单元词表（tokens.txt）
 *    ＋ **唤醒词表**（keywords.txt）⇒ ⇒ 少一件，引擎就**建不起来**
 *    （实测：没有 keywords.txt 时 sherpa 的 KeywordSpotter::create
 *    回**空指针** ⇒ ⇒ 「没配关键词」与「没人喊」长得一模一样）。
 *
 * ## 幂等
 *
 * 已在位且**大小**对得上 ⇒ 不重拷。
 * ⚠️ **在位判据为什么是「大小」而不是「哈希」** —— APK 的 assets 是**压缩
 *    条目** ⇒ ⇒ openFd 拿不到长度、open 也不给长度 ⇒ ⇒ 判不了
 *    ⇒ ⇒ 用构建期写下的 **weights.json**（每个文件的字节数 ＋ sha256，
 *    由 scripts/fetch-bundled-models.mjs 写进打包位）⇒ ⇒ 按长度判在位。
 *    没有 weights.json ⇒ ⇒ 照拷（只是判不了「在位」）。
 */
object BuiltinModels {
    /** 日志标签 —— 失败要**出声**（静默的 catch ＝「失败长得像成功」）。 */
    private const val TAG = "BuiltinModels"
    /** 声纹权重：CAM++（192 维）—— 随 APK 走。 */
    const val SPEAKER_EMBEDDING = "models/campplus.onnx"

    /**
     * **KWS 家族的根**（不是某一族）—— 每一族是它下面的**一个目录**。
     *
     * ⚠️ **目录名就是模型 id** —— neuron 侧扫盘按 <models>/kws/<id>/ 认
     *    （resolve_kws_model_dir）⇒ ⇒ 这一格对不上 ⇒ ⇒ 引擎**建不起来**。
     *
     * ⚠️⚠️ **枚举，不写死某一族** —— 加一族（**另一种语言**）⇒ ⇒ 只改
     *    **清单与发行链** ⇒ ⇒ 安装面**一个字都不用改** ⇒ ⇒ 那一族自动
     *    被装上 ⇒ ⇒ 「多语言」这件事**不落在代码里** ⇒ ⇒ 落在**清单**里
     *    ⇒ ⇒ 而清单有闸逐条对账（闸 G31）⇒ ⇒ 落错族当场红。
     */
    const val KWS_ROOT_ASSET_DIR = "models/kws"

    /** 随包走的内置权重清单（单文件）。 */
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
        // ⚠️ **目录树那一族**（关键词唤醒）—— 引擎要那几个文件**同在一个目录**。
        //
        // ⚠️ **枚举**家族根下的**每一族**（不写死哪一族）⇒ ⇒ 加一族不用改代码。
        val families = context.assets.list(KWS_ROOT_ASSET_DIR) ?: emptyArray()
        for (family in families) {
            if (family.isEmpty() || family.contains('/')) continue
            installTree(
                context,
                "$KWS_ROOT_ASSET_DIR/$family",
                File(context.filesDir, "$KWS_ROOT_ASSET_DIR/$family"),
            )
        }
        return modelsDir
    }

    /**
     * 把 assets 里的**一棵目录树**拷到 filesDir 的**同一相对位置**。
     *
     * ⚠️ **写临时文件再改名** —— 直接写目标名 ⇒ ⇒ 崩在写一半时 ⇒ ⇒ 盘上留下
     *    一个**半截文件** ⇒ ⇒ 而「半截权重」与「没有权重」长得**一模一样**
     *    （引擎都建不起来）⇒ ⇒ 改成「先写 .part 再改名」⇒ ⇒ 盘上要么是
     *    完整的，要么**根本不存在**。
     */
    private fun installTree(context: Context, assetDir: String, targetDir: File): Boolean {
        val entries = context.assets.list(assetDir)
        if (entries == null || entries.isEmpty()) {
            // ⚠️ **出声** —— 「这个包没带它」是**发行链漏了一步**（不是正常情况）。
            Log.w(TAG, "asset tree $assetDir not found (or empty) -- FAILED to install it")
            return false
        }
        val expected = readWeightsManifest(context, assetDir)
        if (!targetDir.exists() && !targetDir.mkdirs()) {
            Log.w(TAG, "cannot create $targetDir -- FAILED to install $assetDir")
            return false
        }
        var ok = true
        for (name in entries) {
            val child = "$assetDir/$name"
            val target = File(targetDir, name)
            // ⚠️⚠️ **文件 vs 目录** —— **`assets.list()` 对「文件」回的是
            //    「空数组」，不是 null** ⇒ ⇒ 「list != null ⇒ 是目录」是**错的**
            //    ⇒ ⇒ 实测（Fold 5 真机，2026-12-09）：每个文件都被当成目录
            //    ⇒ ⇒ 递归进去当然找不到东西 ⇒ ⇒ 「not found (or empty)」
            //    ⇒ ⇒ **一个字节都没拷** ⇒ ⇒ 设备上的家族目录是**空的**。
            //    ⇒ ⇒ 改口径：**先当文件试**（open 读得到 ⇒ 是文件）⇒ ⇒ 读不到
            //    ⇒ ⇒ 才是目录 ⇒ ⇒ 递归。
            val isFile = try {
                context.assets.open(child).use { true }
            } catch (e: Exception) {
                false
            }
            if (!isFile) {
                if (!installTree(context, child, target)) ok = false
                continue
            }
            val want = expected[name]
            if (target.exists() && (want == null || target.length() == want)) continue
            val tmp = File(targetDir, "$name.part")
            try {
                context.assets.open(child).use { input ->
                    tmp.outputStream().use { out -> input.copyTo(out) }
                }
                if (want != null && tmp.length() != want) {
                    Log.w(TAG, "copy $child -> $target size mismatch: ${tmp.length()} != $want")
                    ok = false
                } else if (target.exists() && !target.delete()) {
                    Log.w(TAG, "cannot replace $target -- FAILED")
                    ok = false
                } else if (!tmp.renameTo(target)) {
                    // ⚠️ 改名失败 ⇒ ⇒ 退回拷贝（**不静默**）。
                    tmp.copyTo(target, overwrite = true)
                    tmp.delete()
                    Log.i(TAG, "copied $child -> $target (${target.length()} B) [rename fallback]")
                } else {
                    Log.i(TAG, "copied $child -> $target (${target.length()} B)")
                }
            } catch (e: Exception) {
                Log.w(TAG, "copy $child -> $target FAILED: ${e.javaClass.simpleName}: ${e.message}")
                ok = false
            }
        }
        return ok
    }

    /**
     * **构建期写下的家族清单** —— 每个文件的字节数。
     *
     * ⚠️ **没有它也要拷** —— 缺一份元数据**不许**变成「装不上」⇒ ⇒ 只是
     *    判不了「在位」（那就每次都拷）。
     */
    private fun readWeightsManifest(context: Context, assetDir: String): Map<String, Long> {
        val out = HashMap<String, Long>()
        try {
            val text = context.assets.open("$assetDir/weights.json").use {
                it.readBytes().toString(Charsets.UTF_8)
            }
            val files = org.json.JSONObject(text).optJSONArray("files") ?: return out
            for (i in 0 until files.length()) {
                val f = files.getJSONObject(i)
                out[f.getString("name")] = f.getLong("bytes")
            }
        } catch (e: Exception) {
            Log.w(
                TAG,
                "weights.json for $assetDir not readable (${e.javaClass.simpleName}: " +
                    "${e.message}) -- will copy without the size check"
            )
        }
        return out
    }

    /** assets 里那个条目的字节数（读不到 ⇒ -1）。 */
    private fun assetSize(context: Context, asset: String): Long = try {
        context.assets.openFd(asset).use { it.length }
    } catch (e: Exception) {
        -1L
    }
}
