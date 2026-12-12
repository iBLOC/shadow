package com.ibloc.shadow.assistant

import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.SpeechRecognizer
import com.ibloc.shadow.AppLog
import kotlinx.coroutines.CompletableDeferred

/**
 * **自测用的识别监听** —— 客户端那一侧（`SpeechRecognizer` 的回调）。
 *
 * ## ⚠️ 为什么单独一个文件
 *
 * `android.speech.RecognitionListener`（**顶层**那个）是 **API 28** 才有的
 * ⇒ ⇒ 本仓 minSdk 是 **24** ⇒ ⇒ 实现这个接口的类**单独放一个文件**
 * ⇒ ⇒ 它**只在自测那条路上**才被加载 ⇒ ⇒ 老系统上 App 照常起得来。
 *
 * ## ⚠️ **客户端**这一侧的回调名是 `onXxx`（与服务端那一套**不是**同一个东西）
 *
 * 服务端 `RecognitionService.Callback` 叫 `error` / `results` / …
 * ⇒ ⇒ 客户端 `RecognitionListener` 叫 `onError` / `onResults` / …
 * ⇒ ⇒ 两套**长得极像** ⇒ ⇒ 抄错就是编译期红。
 */
class NativeAsrListener(private val done: CompletableDeferred<String>) : RecognitionListener {

    override fun onReadyForSpeech(params: Bundle?) {
        AppLog.i(TAG, "① 系统说「可以说话了」⇒ ⇒ 影的识别服务已 ready")
    }

    override fun onBeginningOfSpeech() {
        AppLog.i(TAG, "② 听到人声了 ⇒ ⇒ 影的识别服务在报语音起点")
    }

    override fun onRmsChanged(rmsdB: Float) {
        // 不记（太吵）⇒ ⇒ 证据看 logcat 里 RMS 那一行。
    }

    override fun onBufferReceived(buffer: ByteArray?) {
        // 不记（音频太大）⇒ ⇒ 证据看「录到 N B」那一行。
    }

    override fun onEndOfSpeech() {
        AppLog.i(TAG, "③ 语音结束 ⇒ ⇒ 影的识别服务交回结果")
    }

    override fun onError(error: Int) {
        AppLog.e(TAG, "❌ 识别出错 error=" + error)
        done.complete("error:" + error)
    }

    override fun onResults(results: Bundle?) {
        val list = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
        AppLog.i(TAG, "✅ 识别结果：" + (list?.joinToString(" | ") ?: "<空>"))
        done.complete("ok")
    }

    override fun onPartialResults(partialResults: Bundle?) {
        // 不记 ⇒ ⇒ 端脑那条腿是一次性的，没有中间结果。
    }

    override fun onEvent(eventType: Int, params: Bundle?) {
        // 不记 ⇒ ⇒ 事件类型与本族无关。
    }

    companion object {
        private const val TAG = "ShadowNativeAsr"
    }
}