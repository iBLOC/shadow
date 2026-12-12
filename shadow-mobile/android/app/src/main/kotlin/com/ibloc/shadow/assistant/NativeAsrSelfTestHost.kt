package com.ibloc.shadow.assistant

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import com.ibloc.shadow.AppLog
import com.ibloc.shadow.AsrSelfTestHost
import com.ibloc.shadow.pcm.PcmAudioRecorder
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

/**
 * **原生 ASR 自测入口**（真机读数用）—— 这一刀要证明「影真的能听」。
 *
 * ## 为什么要有它
 *
 * ⚠️ **设备不许 `input` 注入**（台账明载）⇒ ⇒ 系统语音面板那个麦克风按钮
 * **按不出来** ⇒ ⇒ 而「识别服务」这一格**不能只靠源码级依据**
 * ⇒ ⇒ 所以开一个**意图入口**（沿用仓里 `AsrSelfTestHost` 的既有模式）。
 *
 * ```sh
 * adb shell am start -n com.ibloc.shadow/.MainActivity \
 *   -a com.ibloc.shadow.action.SELF_TEST_NATIVE_ASR \
 *   --es mode service --es seconds 6
 * ```
 *
 * ## 两路读数
 *
 * - `mode=service` —— **承重那一路**：用 `SpeechRecognizer` **绑到影自己的**
 *   `ShadowRecognitionService` ⇒ ⇒ 走**平台那一整套 RecognitionService 机制**
 *   ⇒ ⇒ 量的就是「系统语音面板点那个麦克风」时**真的走的那条路**
 *   ⇒ ⇒ （`readyForSpeech` → `beginningOfSpeech` → `endOfSpeech` →
 *   `results` 全都过一遍）。
 * - `mode=core` —— 只量「录 → 转写」那一段（**不经过**框架胶水）
 *   ⇒ ⇒ 用来把「胶水坏了」与「转写坏了」分开。
 *
 * ⚠️ **两路共用同一个 `ShadowAsrClient.transcribe`** ⇒ ⇒ 承重那一路真跑通了
 * ⇒ ⇒ 「录 → 转写」那一段就已经被真机覆盖过了。
 */
object NativeAsrSelfTestHost {
    private const val TAG = "ShadowNativeAsr"

    /** 自测意图的 action —— 与 MainActivity 那支**逐字相同**。 */
    const val ACTION_SELF_TEST_NATIVE_ASR = "com.ibloc.shadow.action.SELF_TEST_NATIVE_ASR"

    /** 等结果的上限（毫秒）—— 本地 ASR 可能要几十秒。 */
    private const val RESULT_TIMEOUT_MS = 180_000L

    /** 声源**先导**（毫秒）—— 要等录音窗口真的开了再播。 */
    private const val SOURCE_LEAD_IN_MS = 1500L

    /** 声源**间隔**（毫秒）—— 声源本身 ~7 秒 ⇒ ⇒ 间隔要大于它。 */
    private const val SOURCE_GAP_MS = 8000L

    private val scope = CoroutineScope(Dispatchers.IO + SupervisorJob())

    /**
     * **判这条意图是不是自测** —— 「action 精确匹配」才认。
     *
     * ⚠️ **不许看 extras 里有没有某个键** ⇒ ⇒ 别的 app 也能塞同名 extra
     * ⇒ ⇒ 那就变成「任意 app 都能触发 App 去开麦」⇒ ⇒ 那是**权限面的洞**。
     */
    fun isSelfTest(intent: Intent?): Boolean =
        intent != null && intent.action == ACTION_SELF_TEST_NATIVE_ASR

    /**
     * **跑一次自测** —— 在后台协程里跑（录音与 HTTP 都不能占主线程）。
     *
     * @param mode `service`（承重那一路）／`core`（只量录→转写）。
     * @param play 声源文件名（**相对 App 私有目录**）—— 空 ⇒ ⇒ 不播。
     *   ⚠️ **为什么要声源**：房间里没人说话时，端脑对**静音**也会回一段
     *   非空文本（比如「嗯。」）⇒ ⇒ **失败长得像成功**
     *   ⇒ ⇒ 那一格只有喂**已知内容**的声源才量得准。
     */
    fun run(context: Context, seconds: Int, mode: String, play: String?) {
        scope.launch {
            try {
                if (mode == "core") {
                    runCore(context, seconds, play)
                } else {
                    runViaService(context, seconds, play)
                }
            } catch (e: Exception) {
                AppLog.e(TAG, "❌ 自测炸了：" + e.message, e)
            }
        }
    }

    /**
     * **承重那一路** —— 通过平台的 `SpeechRecognizer` **绑到影自己的识别服务**。
     *
     * ⚠️ **必须在主线程建 `SpeechRecognizer`**（它的构造函数要当前线程有 Looper）
     * ⇒ ⇒ 这里 `withContext(Dispatchers.Main)`。
     *
     * ⚠️ **Android 9（API 28）以下这一格判不了** —— 顶层那个
     * `android.speech.RecognitionListener` 是 API 28 才有的 ⇒ ⇒ 老系统上
     * **明确说判不了**，不许假装测过。
     */
    private suspend fun runViaService(context: Context, seconds: Int, play: String?) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) {
            AppLog.e(TAG, "❌ Android 9 以下判不了（顶层 RecognitionListener 是 API 28 才有的）")
            return
        }
        val app = context.applicationContext
        val component = ComponentName(app, ShadowRecognitionService::class.java)
        val done = CompletableDeferred<String>()

        val recognizer = withContext(Dispatchers.Main) {
            try {
                SpeechRecognizer.createSpeechRecognizer(app, component)
            } catch (e: Exception) {
                AppLog.e(TAG, "❌ 建 SpeechRecognizer 失败：" + e.message, e)
                null
            }
        }
        if (recognizer == null) {
            AppLog.e(TAG, "❌ 这一格判不了（连 recognizer 都建不起来）")
            return
        }

        // ⚠️ **必须在主线程设监听** —— 平台的 `SpeechRecognizerImpl` 每个方法都断言
        // 「当前线程是主线程」⇒ ⇒ 在 IO 线程调 ⇒ ⇒ 逐字：
        // `SpeechRecognizer should be used only from the application's main thread`。
        withContext(Dispatchers.Main) {
            recognizer.setRecognitionListener(NativeAsrListener(done))
        }

        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
        intent.putExtra(
            RecognizerIntent.EXTRA_LANGUAGE_MODEL,
            RecognizerIntent.LANGUAGE_MODEL_FREE_FORM,
        )
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "zh-CN")
        intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
        intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)

        AppLog.i(TAG, "开麦（走真的 RecognitionService），录 " + seconds + " 秒后叫停")
        withContext(Dispatchers.Main) { recognizer.startListening(intent) }

        scope.launch {
            delay(seconds * 1000L)
            withContext(Dispatchers.Main) { recognizer.stopListening() }
        }

        // ⚠️ **声源**（已知内容）—— 录着的同时把它播出去
        // ⇒ ⇒ 端脑收到的必须是**已知内容**，不能是静音。
        // ⚠️ **为什么循环播**：平台大约 1 秒后才真的调 `onStartListening`
        // ⇒ ⇒ 第一遍要**等**到录音窗口里 ⇒ ⇒ 之后每 8 秒一遍（声源本身 ~7 秒）。
        if (!play.isNullOrEmpty()) {
            scope.launch {
                delay(SOURCE_LEAD_IN_MS)
                while (!done.isCompleted) {
                    val played = AsrSelfTestHost.playWavFile(app, play)
                    AppLog.i(TAG, "声源开播：" + play + " ⇒ ⇒ " + (if (played) "开出去了" else "没开成（文件不在？）"))
                    delay(SOURCE_GAP_MS)
                }
            }
        }

        val outcome = withTimeoutOrNull(RESULT_TIMEOUT_MS) { done.await() }
        AppLog.i(TAG, "自测结局：" + (outcome ?: "超时（判不了）"))
        withContext(Dispatchers.Main) { recognizer.destroy() }
    }

    /** **对照那一路** —— 只量「录 → 转写」，**不经过**框架胶水。 */
    private suspend fun runCore(context: Context, seconds: Int, play: String?) {
        val app = context.applicationContext
        val rec = PcmAudioRecorder(app)
        if (!rec.hasPermission()) {
            AppLog.e(TAG, "❌ 没录音权限 ⇒ ⇒ 判不了")
            return
        }
        if (!rec.startRecording()) {
            AppLog.e(TAG, "❌ 录音器起不来 ⇒ ⇒ 判不了")
            return
        }
        AppLog.i(TAG, "录 " + seconds + " 秒（不经过 RecognitionService，只量「录→转写」这一段）")
        if (!play.isNullOrEmpty()) {
            scope.launch {
                delay(SOURCE_LEAD_IN_MS)
                while (true) {
                    val played = AsrSelfTestHost.playWavFile(app, play)
                    AppLog.i(TAG, "声源开播：" + play + " ⇒ ⇒ " + (if (played) "开出去了" else "没开成（文件不在？）"))
                    delay(SOURCE_GAP_MS)
                }
            }
        }
        delay(seconds * 1000L)
        val pcm = rec.stopRecording()
        if (pcm == null || pcm.isEmpty()) {
            AppLog.e(TAG, "❌ 没录到声音 ⇒ ⇒ 判不了")
            return
        }
        val result = ShadowAsrClient.transcribe(app, pcm)
        if (result.ok) {
            AppLog.i(TAG, "✅ 转写结果：" + result.text)
        } else {
            AppLog.e(TAG, "❌ 转写失败 [" + result.error + "]：" + result.reason + "（" + result.kind + "）· " + result.detail)
        }
    }
}