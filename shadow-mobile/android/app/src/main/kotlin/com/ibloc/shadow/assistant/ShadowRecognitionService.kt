package com.ibloc.shadow.assistant

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionService
import android.speech.SpeechRecognizer
import com.ibloc.shadow.AppLog
import com.ibloc.shadow.pcm.PcmAudioRecorder
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * 「影」的**识别服务** —— 系统语音面板里那个麦克风按钮，落到影身上时走这里。
 *
 * ## 这一格现在是什么
 *
 * **真的能听**：录一段（16 kHz / 单声道 / 16 bit）⇒ ⇒ 补 WAV 头 ⇒ ⇒ POST 端脑
 * `voice/transcribe` ⇒ ⇒ 把文字**回给系统**（`RESULTS_RECOGNITION`）
 * ⇒ ⇒ 失败**按族**回错误码（不许沉默、不许回空结果）。
 *
 * ## ⚠️ **回调的名字是服务端那一套**
 *
 * `RecognitionService.Callback`（**服务端**）的方法叫 `readyForSpeech` /
 * `beginningOfSpeech` / `endOfSpeech` / `error` / `results`
 * ⇒ ⇒ 而 `onReadyForSpeech` / `onError` / `onResults` 那一套是
 * **客户端**（`SpeechRecognizer.RecognitionListener`）的
 * ⇒ ⇒ **两套名字长得极像，却不是同一个东西**
 * ⇒ ⇒ 抄错 ⇒ ⇒ 编译期红（这一刀就撞过一回 ⇒ ⇒ 照 `javap` 抄，别凭记忆写）。
 *
 * ## ⚠️ 为什么上一刀是「响亮失败」
 *
 * 上一刀识别还在 Flutter 进程里 ⇒ ⇒ 原生这一侧**没有引擎** ⇒ ⇒ 回
 * `ERROR_CLIENT`（响亮失败）⇒ ⇒ 那**是对的**（失败要出声）
 * ⇒ ⇒ 但那一格**不算功能成立** ⇒ ⇒ 这一刀把引擎接上来。
 *
 * ## ⚠️ 为什么**不**借系统/Google 的识别器顶替
 *
 * 那样出来的字**不是影听懂的**⇒ ⇒ 影拿别人的结果当自己的 ⇒ ⇒ 那是**撒谎**。
 *
 * ## ⚠️ 为什么跑在**主进程**（不是 `:interactor`）
 *
 * 端脑（`libencephalon.so`）**一份**只能在一个进程里 ⇒ ⇒ 识别服务挪进
 * `:interactor` ⇒ ⇒ 那边也会起一份 brain ⇒ ⇒ 两个 brain 抢同一个 filesDir
 * ⇒ ⇒ 记忆与配置互相踩 ⇒ ⇒ 这里**必须**留在主进程。
 */
class ShadowRecognitionService : RecognitionService() {

    private val scope = CoroutineScope(Dispatchers.IO + SupervisorJob())
    private val main = Handler(Looper.getMainLooper())

    /** 这一轮被系统取消了没有（取消后**不许再回调**）。 */
    @Volatile
    private var cancelled = false

    private var recorder: PcmAudioRecorder? = null
    private var stopSignal: CompletableDeferred<String>? = null
    private var session: Job? = null

    override fun onStartListening(intent: Intent?, recognizer: RecognitionService.Callback?) {
        // ⚠️ Callback 是**平台类型**（无注解）⇒ ⇒ 真的可能为 null
        // ⇒ ⇒ 这里不许假设它非空。
        if (recognizer == null) {
            AppLog.e(TAG, "❌ 系统没给回调 ⇒ ⇒ 连错误都报不出去（这一格判不了）")
            return
        }
        session?.cancel()
        cancelled = false
        val signal = CompletableDeferred<String>()
        stopSignal = signal
        AppLog.i(TAG, "系统叫影开始识别（意图=" + (intent?.action ?: "无") + "）")
        session = scope.launch { runSession(recognizer, signal) }
    }

    override fun onStopListening(recognizer: RecognitionService.Callback?) {
        AppLog.i(TAG, "系统叫停了这一轮 ⇒ ⇒ 收工（停录 → 转写）")
        stopSignal?.complete("system-stop")
    }

    override fun onCancel(recognizer: RecognitionService.Callback?) {
        cancelled = true
        AppLog.i(TAG, "系统取消了这一轮 ⇒ ⇒ 作废（**不再回调**）")
        recorder?.cancelRecording()
        recorder = null
        stopSignal?.complete("cancelled")
    }

    override fun onDestroy() {
        cancelled = true
        recorder?.cancelRecording()
        recorder = null
        scope.cancel()
        super.onDestroy()
    }

    /**
     * **一轮识别** —— 权限 → 录 → 停 → 转写 → 回结果／回错误。
     */
    private suspend fun runSession(callback: RecognitionService.Callback, signal: CompletableDeferred<String>) {
        // ❶ 权限 —— 没有它就别装能听（那是骗人）
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            AppLog.e(TAG, "❌ 没有录音权限 ⇒ ⇒ 这一格判不了（不是「没听见」）")
            post { callback.error(ERROR_INSUFFICIENT_PERMISSIONS) }
            return
        }

        val rec = PcmAudioRecorder(this)
        recorder = rec
        post { callback.readyForSpeech(Bundle()) }

        val started = try {
            rec.startRecording()
        } catch (e: Exception) {
            AppLog.e(TAG, "录音器起不来：" + e.message, e)
            false
        }
        if (!started) {
            AppLog.e(TAG, "❌ 录音器起不来 ⇒ ⇒ 报音频错（不许假装听见了）")
            recorder = null
            post { callback.error(ERROR_AUDIO) }
            return
        }

        AppLog.i(TAG, "🎙 影在听（最长 " + MAX_LISTEN_MS + " ms）")

        // ❷ 等「叫停」或到顶；期间盯着 RMS ⇒ ⇒ 有人声才报「听到人声了」
        var speechSeen = false
        var maxRms = 0
        val deadline = System.currentTimeMillis() + MAX_LISTEN_MS
        var why = "timeout"
        while (true) {
            if (signal.isCompleted) break
            if (System.currentTimeMillis() >= deadline) {
                why = "timeout"
                break
            }
            val rms = rec.getAmplitude()
            if (rms > maxRms) maxRms = rms
            if (!speechSeen && rms >= SPEECH_RMS_THRESHOLD) {
                speechSeen = true
                post { callback.beginningOfSpeech() }
            }
            delay(POLL_INTERVAL_MS)
        }
        if (signal.isCompleted) {
            why = try {
                signal.await()
            } catch (e: Exception) {
                "unknown"
            }
        }

        // ❸ 系统取消了 ⇒ ⇒ 作废，**不许再回调**
        if (cancelled) {
            AppLog.i(TAG, "这一轮已被系统取消 ⇒ ⇒ 不再回调")
            rec.cancelRecording()
            recorder = null
            return
        }

        val pcm = rec.stopRecording()
        recorder = null
        if (pcm == null || pcm.isEmpty()) {
            AppLog.e(TAG, "❌ 没录到声音（why=" + why + "）⇒ ⇒ 报「没听清」")
            post { callback.error(ERROR_NO_MATCH) }
            return
        }

        post { callback.endOfSpeech() }
        AppLog.i(TAG, "🎙 录到 " + pcm.size + " B（" + pcm.size / 2 + " 样本）最大 RMS=" + maxRms + " ⇒ ⇒ 去端脑转写")

        val result = ShadowAsrClient.transcribe(this, pcm)
        if (result.ok) {
            val text = result.text ?: ""
            AppLog.i(TAG, "✅ 影听懂了：" + text)
            val bundle = Bundle()
            bundle.putStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION, arrayListOf(text))
            post { callback.results(bundle) }
            return
        }
        AppLog.e(TAG, "❌ 转写失败 [" + result.error + "]：" + result.reason + "（" + result.kind + "）· " + result.detail)
        post { callback.error(errorCodeFor(result.error)) }
    }

    /** **回给系统哪个错误码** —— 原生这一族的映射（端脑那一族归 [ShadowAsrError]）。 */
    private fun errorCodeFor(error: ShadowAsrError): Int = when (error) {
        ShadowAsrError.NO_AUDIO, ShadowAsrError.EMPTY_TEXT -> ERROR_NO_MATCH
        else -> ERROR_SERVER
    }

    /** 回调**回主线程**（平台那一侧本来就在主线程调，但我们的调用点在 IO 线程）。 */
    private fun post(block: () -> Unit) {
        main.post { block() }
    }

    companion object {
        private const val TAG = "ShadowNativeAsr"

        /** 一次最多听多久（毫秒）—— 一句请求用不了那么久。 */
        private const val MAX_LISTEN_MS = 15_000L

        /** 轮询间隔（毫秒）。 */
        private const val POLL_INTERVAL_MS = 100L

        /** 「有人声」的 RMS 门限（0..32767）—— 底噪之上一点点。 */
        private const val SPEECH_RMS_THRESHOLD = 500

        // ⚠️ **不用框架常量**：`SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS`
        // 是 API 33 才公开的 ⇒ ⇒ 这里写字面量 ⇒ ⇒ 老系统上也一样。

        /** 没有录音权限。 */
        private const val ERROR_INSUFFICIENT_PERMISSIONS = 9

        /** 音频这一层坏了。 */
        private const val ERROR_AUDIO = 3

        /** 没听清（没声／空转写）。 */
        private const val ERROR_NO_MATCH = 7

        /** 端脑那一侧的问题（含「没装引擎」这一族配置缺口）。 */
        private const val ERROR_SERVER = 4
    }
}