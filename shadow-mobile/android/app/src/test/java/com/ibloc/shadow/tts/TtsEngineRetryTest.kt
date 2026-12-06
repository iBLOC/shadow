package com.ibloc.shadow.tts

import android.speech.tts.TextToSpeech
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * 「默认引擎起不来 ⇒ 逐个显式试已装的引擎」的判定格 —— **纯函数**部分
 * 的判据（TtsEngineRetry）。
 *
 * 背景（2026-12-06 真机 503 截图）：`TextToSpeech(context, this)` 绑系统
 * **默认**引擎；MIX 4 实测 `onInit: status=-1`（机器上只有
 * `com.xiaomi.mibrain.speech`）⇒ 以前初始化失败就永远失败 ⇒ 端脑腿一挂
 * ＋回退腿瘫痪 ＝ 彻底没声音。修法＝默认引擎失败后按包名逐个显式再试。
 * 这里钉住判定格的两个决定：**清单怎么去重**、**谁上岗**。
 */
class TtsEngineRetryTest {
    @Test
    fun distinctPackages_keeps_first_occurrence_order_and_dedupes() {
        val got = TtsEngineRetry.distinctPackages(
            listOf(
                "com.xiaomi.mibrain.speech",
                "com.google.android.tts",
                "com.xiaomi.mibrain.speech", // 同一引擎包注册多条 TTS_SERVICE ⇒ 不去重会把同一引擎试一遍又一遍
            ),
        )
        assertEquals(
            listOf("com.xiaomi.mibrain.speech", "com.google.android.tts"),
            got,
        )
    }

    @Test
    fun distinctPackages_drops_null_and_blank_names() {
        // mockable android.jar 下 ResolveInfo.serviceInfo 可为 null ⇒ 枚举
        // 映射出的包名列表里会混进 null ⇒ 不丢会在显式构造时炸。
        val got = TtsEngineRetry.distinctPackages(listOf(null, "", "  ", "com.iflytek.speech"))
        assertEquals(listOf("com.iflytek.speech"), got)
    }

    @Test
    fun shouldAdmit_first_success_wins_and_late_successes_cannot_take_over() {
        // 第一个成功上岗。
        assertTrue(TtsEngineRetry.shouldAdmit(TextToSpeech.SUCCESS, alreadyInitialized = false))
        // 迟到的成功（另一个候选也回了 SUCCESS）不许抢，就地关掉。
        assertFalse(TtsEngineRetry.shouldAdmit(TextToSpeech.SUCCESS, alreadyInitialized = true))
        // 失败（ERROR = -1）永远不上岗。
        assertFalse(TtsEngineRetry.shouldAdmit(TextToSpeech.ERROR, alreadyInitialized = false))
    }
}
