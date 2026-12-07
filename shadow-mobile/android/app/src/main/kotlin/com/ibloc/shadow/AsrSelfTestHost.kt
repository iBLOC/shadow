package com.ibloc.shadow

import android.content.Context
import android.content.Intent
import android.media.MediaPlayer
import android.util.Log
import io.flutter.plugin.common.MethodChannel
import io.flutter.embedding.engine.FlutterEngine

/**
 * **真机自测入口的宿主侧**（2026-12-08）—— 「手机录音 → 端脑 → neuron」那一跳。
 *
 * ## 为什么要有它
 *
 * ⚠️ **设备不许 `input` 注入**（台账明载：MIX4 上 `adb shell input tap` 无效果）
 * ⇒ ⇒ App 的「按住说话」那条路**在真机上按不出来**
 * ⇒ ⇒ 而上一刀的读数是**独立探针**（AAudio）⇒ ⇒ **App 自己那条路**仍未量。
 *
 * ⇒ ⇒ 这里开一个**意图入口**：
 * ```sh
 * adb shell am start -n com.ibloc.shadow/.MainActivity \
 *   -a com.ibloc.shadow.action.SELF_TEST_ASR
 * ```
 * ⇒ ⇒ `singleTop` ⇒ ⇒ 走 [onNewIntent] ⇒ ⇒ 把 action 递给 Dart
 * ⇒ ⇒ Dart 侧 [`AsrSelfTest`] 跑**真实那条链路**并打证据日志。
 *
 * ## 为什么宿主侧要过一道
 *
 * ⚠️ 「**桥自己那一侧查参数、查前提**」是仓里既有纪律（IntentActionBridge 那条）
 * ⇒ ⇒ 这里只负责**把外部的意图递进去**（参数与前提由 Dart 侧判）
 * ⇒ ⇒ **不**在这里替 Dart 判「能不能测」。
 *
 * ## 证据
 *
 * logcat tag：`ShadowSelfTest`
 */
object AsrSelfTestHost {
    private const val TAG = "ShadowSelfTest"

    /** 通道名 —— Dart 侧同名。 */
    const val CHANNEL = "com.ibloc.shadow/asr_self_test"

    /** 自测意图的 action —— 与 Dart 侧 `AsrSelfTest.action` 一致。 */
    const val ACTION_SELF_TEST_ASR = "com.ibloc.shadow.action.SELF_TEST_ASR"

    /**
     * **判这条意图是不是自测** —— 「action 精确匹配」才认。
     *
     * ⚠️ **不许看 extras 里有没有某个键** ⇒ ⇒ 别的 app 也能塞同名 extra
     * ⇒ ⇒ 那就变成「任意 app 都能触发 App 去开麦」⇒ ⇒ 那是**权限面的洞**。
     * ⇒ ⇒ 只有**显式的 action** 才是入口（用户/adb 明确要求）。
     */
    fun isSelfTest(intent: Intent?): Boolean =
        intent != null && intent.action == ACTION_SELF_TEST_ASR

    /**
     * **把自测请求递给 Dart** —— 递「要跑」＋「选哪条腿」＋「这一轮叫什么」。
     *
     * ## 为什么允许带一个 `model`
     *
     * ⚠️ **action 精确匹配才是入口**（见 [isSelfTest]）⇒ ⇒ 别人进不来。
     * ⇒ ⇒ 而 `model` 只是**显式选引擎的 id**（端脑那一面 `TranscribeRequest.model`）
     * ⇒ ⇒ 它**不授予任何新能力**（麦克风权限仍在 App 手里、仍在录自己那一段）
     * ⇒ ⇒ 但没有它就**没法在真机上指定腿** ⇒ ⇒ 「设备不许 input 注入」
     * ⇒ ⇒ 手势换不了引擎 ⇒ ⇒ 这一格就量不了。
     * */
    /**
     * **把一段 WAV 放到扬声器上播**（自测用的**声源**）。
     *
     * ## 为什么需要它
     *
     * ⚠️ 真机上**房间里没有人说话** ⇒ ⇒ 麦克风录到的是**静音／底噪**
     * ⇒ ⇒ 端脑会回 **200 ＋ 非空文本**（比如「嗯。」）⇒ ⇒ **失败长得像成功**
     * ⇒ ⇒ 要与上游**逐字对照**，就必须有一段**已知内容**的语音进到麦克风。
     *
     * ⚠️ **为什么不复用 TTS 那条通道**（`com.ibloc.shadow/tts` 的 `playAudio`）：
     *   那一路把字节落成 **`tts_*.mp3`** ⇒ ⇒ **扩展名与内容不符** ⇒ ⇒
     *   ⇒ ⇒ `MediaPlayer` 选解封装器会挑错 ⇒ ⇒ 这里**按真实路径**播 ⇒ ⇒
     *   ⇒ ⇒ 扩展名与内容**始终同形**。
     *
     * @param path WAV 的**绝对路径**（在 App 自己的 files 目录里）。
     * @return 真的开始播了没有。
     */
    fun playWavFile(context: Context, path: String): Boolean {
        // ⚠️ **相对名按 App 自己的 files 目录解**（宿主才知道 filesDir 在哪）
        // ⇒ ⇒ Dart 侧不必知道绝对路径 ⇒ ⇒ 也就不会「换台设备就找不着」。
        val file = if (java.io.File(path).isAbsolute) java.io.File(path)
        else java.io.File(context.filesDir, path)
        if (!file.exists()) {
            Log.w(TAG, "声源不存在：$path")
            return false
        }
        return try {
            val mp = MediaPlayer()
            mp.setDataSource(file.absolutePath)
            mp.setOnCompletionListener { it.release() }
            mp.prepare()
            mp.start()
            Log.i(TAG, "声源开播：$path（${file.length()} B）")
            true
        } catch (e: Exception) {
            Log.w(TAG, "声源开播失败：$e")
            false
        }
    }

    fun dispatch(channel: MethodChannel?, model: String?, label: String?, play: String?) {
        Log.i(TAG, "自测入口被触发 ⇒ ⇒ 递进 Dart model=" + (model ?: "-") + " label=" + (label ?: "-") + " play=" + (play ?: "-"))
        channel?.invokeMethod(
            "runSelfTest",
            mapOf("model" to model, "label" to label, "play" to play)
        )
    }
}