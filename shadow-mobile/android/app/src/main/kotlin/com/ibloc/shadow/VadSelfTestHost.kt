package com.ibloc.shadow

import android.content.Intent
import android.util.Log
import io.flutter.plugin.common.MethodChannel

/**
 * **真机自测入口（VAD 那一支）的宿主侧**（2026-12-08）。
 *
 * ## 为什么单独一个文件
 *
 * ⚠️ **与 [AsrSelfTestHost] 分开** —— 那一支是「录音 → 端脑 → neuron → **文本**」
 * ⇒ ⇒ 这一支是「**同一段音频** → neuron → **语音区间**」⇒ ⇒ 两支的语义、
 * 判据、读数口径**全不一样** ⇒ ⇒ 混在一个文件里 ⇒ ⇒ 迟早把「区间」当成
 * 「文本」读。
 *
 * ⚠️ **通道名不同** ⇒ ⇒ Dart 侧两个 handler 互不覆盖（同一个通道名 ⇒ ⇒
 * ⇒ 后挂的那个把前一个顶掉 ⇒ ⇒ 一支静默失聪）。
 *
 * ## 触发方式
 *
 * ```sh
 * adb shell am start -n com.ibloc.shadow/.MainActivity \\
 *   -a com.ibloc.shadow.action.SELF_TEST_VAD
 * ```
 *
 * ## 证据
 *
 * logcat tag：`ShadowSelfTest`（与 ASR 那一支同款 ⇒ ⇒ 一条 grep 收两支）。
 */
object VadSelfTestHost {
    private const val TAG = "ShadowSelfTest"

    // ⚠️ **这一支与 ASR 那一支共用同一条通道**（`AsrSelfTestHost.CHANNEL`）
    // ⇒ ⇒ 两个 method（`runSelfTest` / `runVadSelfTest`）⇒ ⇒ Dart 侧只接一次。
    //
    // ⚠️ **原来这一支单开过一条通道**（`com.ibloc.shadow/vad_self_test`）
    // ⇒ ⇒ 而 Dart 侧把 `runVadSelfTest` 挂在 **ASR 那条**通道上
    // ⇒ ⇒ **没有人接那个方法** ⇒ ⇒ 意图进得来、**静默失聪**
    // ⇒ ⇒ （真机实测：logcat 只有 `ShadowSelfTest: VAD 自测入口被触发`，
    // ⇒ ⇒ **一条 Dart 读数都没有**）⇒ ⇒ 纪律：**通道名只有一个真相源**。

    /** 自测意图的 action —— 与 Dart 侧 `VadSelfTest.action` 一致。 */
    const val ACTION_SELF_TEST_VAD = "com.ibloc.shadow.action.SELF_TEST_VAD"

    /**
     * **判这条意图是不是自测** —— 「action 精确匹配」才认。
     *
     * ⚠️ **不许看 extras 里有没有某个键** ⇒ ⇒ 别的 app 也能塞同名 extra
     * ⇒ ⇒ 那就变成「任意 app 都能触发 App 去开麦」⇒ ⇒ 那是**权限面的洞**。
     */
    fun isSelfTest(intent: Intent?): Boolean =
        intent != null && intent.action == ACTION_SELF_TEST_VAD

    /**
     * **把自测请求递给 Dart** —— 递「要跑」＋「这一轮叫什么」＋「放不放声源」。
     *
     * ⚠️ **只带这两个参数** —— 那一档（`vad/silero-vad`）是**产品面既定**的
     * ⇒ ⇒ 不给客户端挑 ⇒ ⇒ 免得「测的是哪一枚」变成一个变量。
     */
    fun dispatch(
        channel: MethodChannel?,
        label: String?,
        play: String?,
        mode: String? = null,
        source: String? = null,
        aec: String? = null,
        delay: String? = null
    ) {
        Log.i(TAG, "VAD 自测入口被触发 ⇒ ⇒ 递进 Dart label=" + (label ?: "-") +
            " play=" + (play ?: "-") + " mode=" + (mode ?: "-"))
        if (channel == null) {
            Log.e(TAG, "✖ 没有通道 ⇒ ⇒ 这一格判不了")
            return
        }
        // ⚠️ **要回执** —— 没有回执 ⇒ ⇒ 「方法名/通道名拼错」那一族
        // ⇒ ⇒ 表现为**什么都没有**（静默失聪）⇒ ⇒ 这次真机实测踩到过。
        try {
            // ⚠️ **按 mode 选方法** —— 一条通道、若干 method ⇒ ⇒ 通道名只有一个真相源。
            // ⚠️ **三条自测支线 ⇒ ⇒ 三个 method**（一条通道、若干 method ⇒ ⇒
            // ⇒ ⇒ 通道名只有一个真相源 ⇒ ⇒ 不会「静默失聪」）。
            val method = when (mode) {
                "companion" -> "runCompanionSelfTest"
                "aecprobe" -> "runAecProbeSelfTest"
                else -> "runVadSelfTest"
            }
            channel.invokeMethod(
                method,
                // ⚠️ **source 也要递** —— 回声取证那一族要**逐档音源**各录一遍
                // ⇒ ⇒ 以前这个参数**没递** ⇒ ⇒ Dart 侧永远拿到 null ⇒ ⇒ 三档
                // ⇒ ⇒ 测成同一档 ⇒ ⇒ **假读数**（判红时先问「是判据错还是被测物错」）。
                mapOf(
                    "label" to label,
                    "play" to play,
                    "mode" to mode,
                    "source" to source,
                    // ⚠️ **aec=on/off** ⇒ ⇒ 回声消除那一格要 **A/B 对照**
                    // ⇒ ⇒ 同一段声源、同一档音源 ⇒ ⇒ 只差「APM 开没开」。
                    "aec" to aec,
                    // ⚠️ **delay=帧数**（参考延后多少帧 —— 对齐那一格）。
                    "delay" to delay
                ),
                object : MethodChannel.Result {
                    override fun success(result: Any?) {
                        Log.i(TAG, "VAD 自测已受理（回执：$result）")
                    }

                    override fun error(code: String, msg: String?, details: Any?) {
                        Log.e(TAG, "VAD 自测被 Dart 拒了：$code ${msg ?: ""}")
                    }

                    override fun notImplemented() {
                        Log.e(TAG, "✖ Dart 侧没有 runVadSelfTest ⇒ ⇒ 通道/方法名拼错了（静默失聪）")
                    }
                }
            )
        } catch (e: Exception) {
            Log.e(TAG, "✖ 递进 Dart 失败：${e.message}")
        }
    }
}