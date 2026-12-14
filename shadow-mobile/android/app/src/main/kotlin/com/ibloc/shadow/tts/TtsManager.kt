package com.ibloc.shadow.tts

import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.media.MediaPlayer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.util.Log
import com.ibloc.shadow.AppLog
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import java.io.File
import java.util.Locale

/**
 * **「默认引擎起不来 ⇒ 逐个显式试已装的引擎」**的判定格 —— **纯函数**
 * （mockable android.jar 下可 JVM 单测；`TextToSpeech.SUCCESS` 是编译期
 * 常量 ⇒ 进测试字节码不炸）。
 *
 * ⚠️ 为什么要这一格（2026-12-06 真机 503 截图）：`TextToSpeech(context, this)`
 * 绑的是**系统默认**引擎 —— MIX 4 实测 `onInit: status=-1`（机器上只有
 * `com.xiaomi.mibrain.speech`）⇒ 以前初始化失败就**永远**失败，回退腿
 * 整条瘫 ⇒ 端脑腿一挂就彻底没声音。**默认引擎失败 ≠ 没有引擎**：显式
 * 按包名逐个再试是标准救法（默认设置指向的引擎坏了/被禁用时尤其有效）。
 */
internal object TtsEngineRetry {
    /** 保序去重＋丢弃空包名 —— 同一引擎包会注册多条 TTS_SERVICE，不去重会把同一引擎试一遍又一遍。 */
    fun distinctPackages(packages: List<String?>): List<String> =
        packages.filterNotNull().filter { it.isNotBlank() }.distinct()

    /** 「这个实例能不能上岗」的闸 —— **第一个成功赢**，迟到的成功不许抢。 */
    fun shouldAdmit(status: Int, alreadyInitialized: Boolean): Boolean =
        status == TextToSpeech.SUCCESS && !alreadyInitialized
}

class TtsManager(private val context: Context) : TextToSpeech.OnInitListener {
    private var tts: TextToSpeech? = null
    private var isInitialized = false
    private var pendingText: String? = null

    /// 显式重试链的闸（只起一次）＋ 在途候选的强引用（**候选拿不到引用
    /// 会被 GC 掐断初始化**；回调里也要能拿到实例本身）。
    private var retryStarted = false
    private val pendingCandidates = mutableListOf<TextToSpeech>()

    /// **端脑合成回来的音频**的播放器（MediaPlayer）。
    ///
    /// ⚠️ 以前这一格在 Dart 侧**只 debugPrint**（「Playing N bytes」）⇒ ⇒
    /// 音频取到了却从来没响过 ⇒ ⇒ 「取到了」被当成了「播出来了」。
    /// ⇒ ⇒ 播放落到**原生**（MediaPlayer）⇒ ⇒ 零新增依赖。
    private var mediaPlayer: MediaPlayer? = null

    private val _isSpeaking = MutableStateFlow(false)
    val isSpeaking: StateFlow<Boolean> = _isSpeaking

    /**
     * **在途那一轮的结束回调** —— 只留**最新**那一轮。
     *
     * ⚠️ **为什么要有这一格** —— 「这一轮结束了没有」是**两端同一契约**
     * （桌面端 `ttsService.speak()` 等到轮末才返回）⇒ ⇒ 原生必须**在轮末才
     * resolve** 通道调用 ⇒ ⇒ 否则 Dart 侧分不出「播完了」与「播到一半被用户
     * 语音输入掐断了」⇒ ⇒ 「被打断」那一格就永远报不出来（失败长得像成功）。
     */
    private var pendingEnd: ((Boolean) -> Unit)? = null

    /**
     * **了结这一轮** —— 只了结一次（true ＝ 播完；false ＝ 被打断或出错）。
     */
    private fun finishRound(ok: Boolean) {
        val cb = pendingEnd
        pendingEnd = null
        if (cb == null) return
        runCatching { cb.invoke(ok) }
    }

    init {
        tts = TextToSpeech(context, this)
    }

    override fun onInit(status: Int) {
        if (status == TextToSpeech.SUCCESS) {
            AppLog.d("TtsManager", "onInit: default engine SUCCESS")
            admitInstance(tts, "default")
            return
        }
        // ⚠️ **默认引擎失败 ≠ 没有引擎**（2026-12-06）—— 以前这里只把
        // isInitialized 落 false ⇒ 一条回退腿整条瘫（真机 503 截图的
        // 「Android 内置 TTS 没初始化」）。现在：起**显式重试链**，逐个
        // 按包名试已装的引擎；清单与每一步都留痕（logcat 取证点）。
        AppLog.w(
            "TtsManager",
            "onInit: default engine FAILED (status=$status) — starting explicit engine retry",
        )
        startExplicitEngineRetry()
    }

    /// **「这一格上岗」的唯一闸** —— 第一个成功赢；迟到的成功（别的
    /// 候选也回了 SUCCESS）不许抢，就地关掉不漏资源。上岗三件事：
    /// 语言、进度监听、把排队的那句放出来。
    private fun admitInstance(instance: TextToSpeech?, source: String) {
        if (instance == null) return
        if (isInitialized) {
            if (instance !== tts) runCatching { instance.shutdown() }
            return
        }
        tts = instance
        isInitialized = true
        AppLog.d("TtsManager", "TTS ready via $source")
        instance.language = Locale.CHINA
        instance.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(utteranceId: String?) {
                _isSpeaking.value = true
            }

            override fun onDone(utteranceId: String?) {
                _isSpeaking.value = false
                // ⚠️ **轮末 ⇒ 了结这一轮**（播完了 ⇒ true）。
                finishRound(true)
            }

            override fun onError(utteranceId: String?) {
                _isSpeaking.value = false
                AppLog.e("TtsManager", "onError: utteranceId=$utteranceId")
                finishRound(false)
            }

            override fun onError(utteranceId: String?, errorCode: Int) {
                _isSpeaking.value = false
                AppLog.e("TtsManager", "onError: utteranceId=$utteranceId, errorCode=$errorCode")
                finishRound(false)
            }
        })
        pendingText?.let { speak(it); pendingText = null }
    }

    /// **显式引擎重试链** —— 用 PackageManager 枚举真装的 TTS 引擎
    /// （`queryIntentServices` 不依赖任何 TextToSpeech 实例，默认引擎
    /// 失败也能查），逐个按包名显式实例化；谁先成功谁上岗。
    ///
    /// ⚠️ **Android 11+ 包可见性**：manifest 必须带 `TTS_SERVICE` 的
    /// `<queries>` 声明 ⇒ ⇒ 否则枚举恒空、重试链静默空转（那格「查不到」
    /// 也要留痕）。⚠️ 全部失败 ⇒ isInitialized 照旧 false ⇒ Dart 侧的
    /// 失败横幅原样走（那条人话没错，只是现在**先试尽了**才轮到它）。
    private fun startExplicitEngineRetry() {
        if (retryStarted) return
        retryStarted = true
        val pkgs = installedTtsEnginePackages(context)
        if (pkgs.isEmpty()) {
            AppLog.w(
                "TtsManager",
                "explicit retry: no installed TTS engines visible (package visibility?) — init stays failed",
            )
            return
        }
        AppLog.d("TtsManager", "explicit retry: installed engines=$pkgs — trying each")
        for (pkg in pkgs) {
            // ⚠️ 回调捕获构造完的那个实例本身（lateinit 在构造返回后才
            // 赋值；onInit 经 looper 派发，构造线程是主线程 ⇒ 回调最早
            // 也要等本方法返回 ⇒ 赋值必然先发生）。
            lateinit var candidate: TextToSpeech
            try {
                candidate = TextToSpeech(context, { st ->
                    pendingCandidates.remove(candidate)
                    if (TtsEngineRetry.shouldAdmit(st, isInitialized)) {
                        admitInstance(candidate, pkg)
                    } else {
                        AppLog.w(
                            "TtsManager",
                            "explicit retry: engine $pkg failed (status=$st, alreadyInitialized=$isInitialized)",
                        )
                        runCatching { candidate.shutdown() }
                    }
                }, pkg)
            } catch (e: Exception) {
                AppLog.w("TtsManager", "explicit retry: engine $pkg construction failed: $e")
                continue
            }
            pendingCandidates.add(candidate)
        }
    }

    private fun installedTtsEnginePackages(context: Context): List<String> {
        val pm = context.packageManager
        val intent = Intent(TextToSpeech.Engine.INTENT_ACTION_TTS_SERVICE)
        val resolved = runCatching { pm.queryIntentServices(intent, 0) }.getOrDefault(emptyList())
        return TtsEngineRetry.distinctPackages(resolved.map { it.serviceInfo?.packageName })
    }

    /**
     * **用系统 TTS 出声** —— [onEnd] 在**轮末**回调（播完 true ／ 被打断或
     * 出错 false）⇒ ⇒ 与 [playAudioBytes] 同一形状 ⇒ ⇒ Dart 侧一条路。
     */
    fun speak(text: String, lang: String = "zh-CN", onEnd: ((Boolean) -> Unit)? = null) {
        // ⚠️ **上一轮还没了结 ⇒ ⇒ 先了结它**（新一轮接管了 ⇒ ⇒ 那一轮算被掐断）
        // ⇒ ⇒ 否则 Dart 那边会永远等在那一轮上（界面停在「正在朗读」）。
        finishRound(false)
        // ⚠️ **只登记有回调的那一次** —— 没有回调的调用（例如引擎刚起来时把
        // 排队那句放出来）不许把在途那一轮的回调擦掉。
        if (onEnd != null) pendingEnd = onEnd
        AppLog.d("TtsManager", "speak called: text length=${text.length}, isInitialized=$isInitialized")
        if (text.isBlank()) {
            AppLog.w("TtsManager", "speak: text is blank")
            finishRound(false)
            return
        }
        if (!isInitialized) {
            AppLog.w("TtsManager", "speak: not initialized, queueing text")
            pendingText = text
            // ⚠️ **这一轮现在不会响** ⇒ ⇒ 别让 Dart 那边永远等「轮末」。
            finishRound(false)
            return
        }

        val locale = when (lang) {
            "zh-CN" -> Locale.CHINA
            "en-US" -> Locale.US
            else -> Locale.getDefault()
        }

        tts?.language = locale
        tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "tts_${System.currentTimeMillis()}")
        AppLog.d("TtsManager", "speak: tts.speak called")
    }

    /**
     * **播放端脑合成回来的音频字节** —— 真播。
     *
     * 形状：`MediaPlayer` 只能吃**文件或 URL** ⇒ ⇒ 落到 cache 目录的临时
     * 文件（**每次新名** ⇒ ⇒ 不会撞上正在播的那一份）。
     *
     * @return 真的开始播了没有（false ⇒ 调用方要如实报「没播出来」）。
     */
    fun playAudioBytes(bytes: ByteArray, onEnd: ((Boolean) -> Unit)? = null): Boolean {
        // ⚠️ **上一轮还没了结 ⇒ ⇒ 先了结它**（新一轮接管了 ⇒ ⇒ 那一轮算被掐断）。
        finishRound(false)
        // ⚠️ **只登记有回调的那一次** —— 不许擦掉在途那一轮的回调。
        if (onEnd != null) pendingEnd = onEnd
        if (bytes.isEmpty()) {
            AppLog.w("TtsManager", "playAudioBytes: empty bytes")
            finishRound(false)
            return false
        }
        var file: File? = null
        return try {
            val dir = File(context.cacheDir, "tts")
            if (!dir.exists()) dir.mkdirs()
            file = File(dir, "tts_${System.currentTimeMillis()}_${bytes.size}.mp3")
            file.writeBytes(bytes)

            val mp = MediaPlayer()
            mp.setDataSource(file.absolutePath)
            mp.setOnPreparedListener {
                // ⚠️ **打断（barge-in）可能已经把这播放器收了** ⇒ ⇒ 这一格
                // **不许再 start** —— 对已 release 的 MediaPlayer 调 start
                // ⇒ ⇒ 抛 IllegalStateException ⇒ ⇒ 崩在主线程上。
                // ⇒ ⇒ 「用户开始语音输入 ⇒ ⇒ 掐掉朗读」这一刀会让 stop
                // 来得更频繁 ⇒ ⇒ 这一格必须自己站得住。
                synchronized(this@TtsManager) {
                    if (mediaPlayer !== mp) return@setOnPreparedListener
                }
                it.start()
                _isSpeaking.value = true
                AppLog.d("TtsManager", "playAudioBytes: started (${bytes.size} bytes)")
            }
            mp.setOnCompletionListener {
                _isSpeaking.value = false
                // ⚠️ **轮末 ⇒ 了结这一轮**（播完了 ⇒ true）。
                finishRound(true)
                // ⚠️ **stop() 可能已经 release 过它了** ⇒ ⇒ 二次 release 要
                // 兜住（不兜 ⇒ IllegalStateException ⇒ ⇒ 崩在主线程上）。
                runCatching { it.release() }
                synchronized(this@TtsManager) {
                    if (mediaPlayer === it) mediaPlayer = null
                }
                // 播完就删（cache 不该越攒越多）。
                runCatching { file?.delete() }
            }
            mp.setOnErrorListener { player, what, extra ->
                _isSpeaking.value = false
                finishRound(false)
                AppLog.e("TtsManager", "playAudioBytes: MediaPlayer error what=$what extra=$extra")
                runCatching { player.release() }
                synchronized(this@TtsManager) {
                    if (mediaPlayer === player) mediaPlayer = null
                }
                runCatching { file?.delete() }
                true
            }
            mp.prepareAsync()
            synchronized(this@TtsManager) {
                mediaPlayer?.release()
                mediaPlayer = mp
            }
            true
        } catch (e: Exception) {
            AppLog.e("TtsManager", "playAudioBytes failed: $e")
            runCatching { file?.delete() }
            finishRound(false)
            false
        }
    }

    fun stop() {
        // ⚠️ **这一行是取证点** —— 真机 logcat 里要能看见「原生这一格真的停了」。
        AppLog.d("TtsManager", "stop: 打断朗读")
        // ⚠️ **先了结这一轮**（打断 ⇒ 这一轮「没播完」）⇒ ⇒ 别让 Dart 那边
        // 永远等在「轮末」上（界面会停在「正在朗读」⇒ ⇒ 而声音早就没了）。
        finishRound(false)
        tts?.stop()
        synchronized(this@TtsManager) {
            runCatching { mediaPlayer?.stop() }
            runCatching { mediaPlayer?.release() }
            mediaPlayer = null
        }
        _isSpeaking.value = false
    }

    fun release() {
        // ⚠️ **在途那一轮也要了结**（管理器都没了 ⇒ ⇒ 那一轮永远不会结束）。
        finishRound(false)
        tts?.stop()
        tts?.shutdown()
        tts = null
        isInitialized = false
        // ⚠️ **在途的显式重试候选一并收掉** —— 不收 ⇒ 回调迟到时对一个
        // 已释放的 manager admit ⇒ 资源与状态都不干净。
        for (candidate in pendingCandidates) {
            runCatching { candidate.shutdown() }
        }
        pendingCandidates.clear()
        retryStarted = false
        synchronized(this@TtsManager) {
            runCatching { mediaPlayer?.release() }
            mediaPlayer = null
        }
        _isSpeaking.value = false
    }

    /**
     * **设备是不是「该安静了」** —— 三档合起来看：媒体音量、响铃档、勿扰。
     *
     * ⚠️ **每一档各自三态**（`"muted"` / `"unmuted"` / `"unknown"`）⇒ ⇒
     * 上层按「**任何一档确定该静 ⇒ 跳过**；任何一档查不到 ⇒ 那一档**不算
     * 数**」判定 ⇒ ⇒ **查不到永远不会导致跳过**（宁可多合成一次，也绝不静
     * 默吞掉声音）⇒ ⇒ 规则只有这一份（同一规则写两份 ⇒ ⇒ 变异只打掉一份
     * 时另一份会把断言喂饱 —— 假绿教训）。
     *
     * ⚠️ **响铃档与勿扰在物理上并不让媒体流闭嘴** —— 静音模式管的是**通
     * 知/铃声**，媒体流照常有声 ⇒ ⇒ 这两档是**产品裁定**（用户说「静音模
     * 式也不需要 tts」⇒ ⇒ 尊重用户意图、少烧算力）⇒ ⇒ **不是**「没人听
     * 得见」⇒ ⇒ 措辞必须如实，别写成「没人听得见」。
     */
    fun deviceSilentState(): Map<String, String> {
        val am = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
        val state = mapOf(
            "volume" to volumeState(am),
            "ringer" to ringerState(am),
            "dnd" to dndState(nm),
        )
        AppLog.d("TtsManager", "deviceSilentState: $state")
        return state
    }

    /**
     * **媒体音量那一档** —— 「媒体音量为 0」**或**「媒体流被静音」。
     *
     * ⚠️ **两个条件都要查**（真机读数：MI MAX 2 / Android 7.1 的
     * `dumpsys audio` 逐字）—— `STREAM_MUSIC: Muted: false /
     * Current: 10`，而**别的流**出现 `Muted: true` 却 `Current: 10`
     * ⇒ ⇒ **「流被静音」与「音量为 0」是两件事**（滑块没动，流被 mute
     * 了）⇒ ⇒ 只查音量 ⇒ ⇒ 漏掉那一格 ⇒ ⇒ 那一格仍会白烧算力。
     * ⚠️ `isStreamMute` 是**公开 API**（android.jar 逐字命中：API 28／33／
     * 36 都有；它自 API 1 起就是公开的）。
     *
     * ⚠️ **固定音量设备**（车机 / kiosk 那种）⇒ ⇒ 音量旋钮不在系统手里
     * ⇒ ⇒ 「音量是不是 0」这件事**没有意义** ⇒ ⇒ 如实说「查不到」，别猜。
     */
    private fun volumeState(am: AudioManager?): String {
        if (am == null) return "unknown"
        return try {
            if (am.isVolumeFixed) {
                AppLog.d("TtsManager", "volumeState: volume is fixed on this device")
                return "unknown"
            }
            val muted = am.getStreamVolume(AudioManager.STREAM_MUSIC) == 0 ||
                am.isStreamMute(AudioManager.STREAM_MUSIC)
            if (muted) "muted" else "unmuted"
        } catch (e: Exception) {
            AppLog.e("TtsManager", "volumeState failed: $e")
            "unknown"
        }
    }

    /**
     * **响铃档那一档** —— 静音 / 振动 / 正常。
     *
     * ⚠️ **静音与振动都算「该安静」**（用户拍板：这两档都不触发 TTS）⇒ ⇒
     * 两档都回 `"muted"` ⇒ ⇒ 上层只需要一档判定，不必再细分。
     *
     * ⚠️ `getRingerMode()` 自 API 23 起公开 ⇒ ⇒ 本仓 minSdk=24 ⇒ ⇒ 不必
     * 做版本判断（做版本判断反而会在旧机上退化成「查不到」）。
     */
    private fun ringerState(am: AudioManager?): String {
        if (am == null) return "unknown"
        return try {
            when (am.ringerMode) {
                // ⚠️ **静音与振动回各自的档名**（不是都回 "muted"）⇒ ⇒
                // 真机 logcat 能逐档认出「这一格查到了什么」⇒ ⇒ 判据也能
                // 分别钉住静音档与振动档。
                AudioManager.RINGER_MODE_SILENT -> "silent"
                AudioManager.RINGER_MODE_VIBRATE -> "vibrate"
                AudioManager.RINGER_MODE_NORMAL -> "normal"
                else -> "unknown"
            }
        } catch (e: Exception) {
            AppLog.e("TtsManager", "ringerState failed: $e")
            "unknown"
        }
    }

    /**
     * **勿扰那一档** —— 开着没有。
     *
     * ⚠️ **`INTERRUPTION_FILTER_UNKNOWN` 必须当「查不到」**（真机读数：
     * MI MAX 2 的 `settings get global zen_mode` = 4）⇒ ⇒ 拿它当「勿扰开
     * 着」⇒ ⇒ 那台机器上**每一轮都被跳过**（用户永远听不到）⇒ ⇒ 那是「查
     * 不到长得像确定」。
     *
     * ⚠️ **「仅闹钟」档（PRIORITY）也算开着** ⇒ ⇒ 它同样是不许打扰的档。
     * ⚠️ `getCurrentInterruptionFilter()` 自 API 23 起公开 ⇒ ⇒ minSdk=24
     * ⇒ ⇒ 不必做版本判断。
     */
    private fun dndState(nm: NotificationManager?): String {
        if (nm == null) return "unknown"
        return try {
            when (nm.currentInterruptionFilter) {
                // ⚠️ **「开着」与「关着」分开回**（不是布尔）⇒ ⇒ 「查不到」
                // 有地方待 ⇒ ⇒ 真机 logcat 能看出这一格是**读到了**还是
                // **读不出来**。
                NotificationManager.INTERRUPTION_FILTER_ALL -> "off"
                NotificationManager.INTERRUPTION_FILTER_PRIORITY,
                NotificationManager.INTERRUPTION_FILTER_NONE -> "on"
                else -> "unknown"
            }
        } catch (e: Exception) {
            AppLog.e("TtsManager", "dndState failed: $e")
            "unknown"
        }
    }

    fun isInitialized(): Boolean = isInitialized
}
