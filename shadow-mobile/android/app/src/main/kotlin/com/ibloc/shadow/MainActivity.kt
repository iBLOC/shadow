package com.ibloc.shadow

import android.content.Context
import android.content.Intent
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import android.provider.Settings
import android.util.Base64
import android.view.View
import android.view.ViewGroup
import android.accessibilityservice.AccessibilityServiceInfo
import android.view.accessibility.AccessibilityManager
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.embedding.android.FlutterView
import io.flutter.plugin.common.EventChannel
import io.flutter.plugin.common.MethodChannel
import com.ibloc.shadow.pcm.PcmAudioRecorder
import com.ibloc.shadow.tts.TtsManager
import com.ibloc.shadow.provision.BleProvisioningService
import com.ibloc.shadow.audio.UsbAudioRouter
import java.io.File
import com.ibloc.shadow.device.DeviceDataBridge
import com.ibloc.shadow.lan.LanSharedBridge
import com.ibloc.shadow.lan.NetworkIdentityBridge
import com.ibloc.shadow.media.MediaActionsBridge
import com.ibloc.shadow.intent.IntentActionBridge
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** 等无障碍服务连上的上限（毫秒）—— 真机实测系统重启服务约 1 秒。 */
private const val SERVICE_WAIT_TIMEOUT_MS = 3000L

/** 等无障碍服务连上时的轮询间隔（毫秒）。 */
private const val SERVICE_WAIT_POLL_MS = 100L

/** 无障碍这一层的日志 tag。 */
private const val A11Y_LOG_TAG = "ShadowA11y"

class MainActivity : FlutterActivity() {
    private val A11Y_CHANNEL = "com.ibloc.shadow/accessibility"
    private val MDNS_CHANNEL = "com.ibloc.shadow/mdns"
    private val LOG_CHANNEL = "com.ibloc.shadow/mnn_logs"
    private val TTS_CHANNEL = "com.ibloc.shadow/tts"
    private val PCM_AUDIO_CHANNEL = "com.ibloc.shadow/pcm_audio"
    private val PCM_AUDIO_STREAM_CHANNEL = "com.ibloc.shadow/pcm_audio_stream"
    private val BLE_PROVISION_CHANNEL = "com.ibloc.shadow/ble_provision"
    private val USB_AUDIO_CHANNEL = "com.ibloc.shadow/usb_audio"
    private val ENCEPHALON_CHANNEL = "com.ibloc.shadow/encephalon_runtime"
    private val DEVICE_DATA_CHANNEL = "com.ibloc.shadow/device_data"

    /// **应用信息**（2026-12-21）—— 设置「系统与诊断」那张卡读的面
    /// （版本／构建时间／构建提交／平台；真值在宿主，见 device/AppInfoBridge.kt）。
    private val APP_INFO_CHANNEL = "com.ibloc.shadow/app_info"

    /// 「聊天里的图片」那两个动作（2026-11-17）—— **保存到相册** ＋ **分享到微信**。
    ///
    /// ⚠️ 这两件事是**操作系统**的动作（MediaStore / Intent）⇒ ⇒ 大脑那侧
    /// 碰不到 ⇒ ⇒ 只能落在宿主这一侧（**不是**「两端各写一份」—— 只有
    /// Android 有「系统相册」与「微信 Intent」这两样东西）。
    private val MEDIA_ACTIONS_CHANNEL = "com.ibloc.shadow/media_actions"

    /// **Intent 快捷路径**通道（2026-12-05）—— 发邮件 / 建联系人 / 建日程 /
    /// 地图找地方 / 开 Wi-Fi 设置。
    ///
    /// ⚠️ **它与无障碍那条腿是「两件事」**：这一族走的是 **Android 公开
    /// Intent** ⇒ ⇒ **不需要无障碍服务** ⇒ ⇒ 落点有限，但开箱即用。
    private val INTENT_ACTIONS_CHANNEL = "com.ibloc.shadow/intent_actions"

    /// **自测通道**（2026-12-08）—— 外部意图递进 Dart 用。
    ///
    /// ⚠️ **ASR 那一支与 VAD 那一支共用这一条**（两个 method）—— 原来 VAD
    /// 单开了一条通道，而 Dart 侧把 `runVadSelfTest` 挂在 ASR 那条上
    /// ⇒ ⇒ **没有人接** ⇒ ⇒ 意图进得来、**静默失聪**（真机实测踩到）。
    private var asrSelfTestChannel: MethodChannel? = null
    private val scope = CoroutineScope(Dispatchers.Main + SupervisorJob())
    
    private var nsdManager: NsdManager? = null

    /// 「局域网大脑共享」那一跳的桥（第 1 刀）—— **惰性建** ⇒ ⇒ 不拖冷启。
    private var lanSharedBridge: LanSharedBridge? = null
    private val discoveredServices = ConcurrentHashMap<String, NsdServiceInfo>()
    
    private var ttsManager: TtsManager? = null
    private var pcmAudioRecorder: PcmAudioRecorder? = null
    /**
     * **我们自己的出声路径**（回声消除那一格的声源播放器）——
     *
     * ⚠️ **不许**用 `MediaPlayer` 那一路（它自己解码 ⇒ ⇒ 拿不到播出去的波形
     *   ⇒ ⇒ AEC 没有远端参考 ⇒ ⇒ 回声消不掉）。
     */
    private var trackPlayer: com.ibloc.shadow.audio.PcmTrackPlayer? = null
    private var usbAudioRouter: UsbAudioRouter? = null
    private var bleProvisioner: BleProvisioningService? = null

    // 设备数据桥（日历 / 联系人 / 短信 / 相册）——
    // ⚠️ 之所以留一个字段，是为了让 `onRequestPermissionsResult`
    // 能把**异步的权限申请结果**转回去（申请权限是弹窗，系统回调才到）。
    private var deviceDataBridge: DeviceDataBridge? = null

    /// 主线程的 handler —— 等无障碍服务**连上**时用它轮询。
    ///
    /// ⚠️ 必须是**主线程**：无障碍实例**只能在主线程访问**
    /// ⇒ ⇒ 而 MethodChannel 的 handler 本来就在主线程
    /// ⇒ ⇒ 轮询也回主线程 ⇒ ⇒ 既不阻塞、又守住了那条规矩。
    private val a11yWaitHandler = Handler(Looper.getMainLooper())

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)

        nsdManager = getSystemService(Context.NSD_SERVICE) as NsdManager
        pcmAudioRecorder = PcmAudioRecorder(this)
        usbAudioRouter = UsbAudioRouter(this)
        bleProvisioner = BleProvisioningService(this)

        setupAccessibilityChannel(flutterEngine)
        setupMdnsChannel(flutterEngine)
        setupLogcatChannel(flutterEngine)
        setupTtsChannel(flutterEngine)
        setupPcmAudioChannel(flutterEngine)
        setupEncephalonRuntimeChannel(flutterEngine)
        setupDeviceDataChannel(flutterEngine)
        setupAppInfoChannel(flutterEngine)
        setupMediaActionsChannel(flutterEngine)
        setupIntentActionChannel(flutterEngine)
        setupAsrSelfTestChannel(flutterEngine)
        setupBleProvisionChannel(flutterEngine)
        setupUsbAudioChannel(flutterEngine)
    }

    /// 「保存到相册」＋「分享到微信」的通道（2026-11-17）。
    ///
    /// ⚠️ **桥自己那一侧查权限、查微信在不在** —— Dart 说「有」不算数
    /// ⇒ ⇒ 原生这里才是真的那道门（与 `DeviceDataBridge` 同一纪律）。
    private fun setupMediaActionsChannel(flutterEngine: FlutterEngine) {
        val bridge = MediaActionsBridge(applicationContext)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, MEDIA_ACTIONS_CHANNEL)
            .setMethodCallHandler { call, result ->
                bridge.handle(call, result)
            }
    }
    
    /// **Intent 快捷路径**通道（2026-12-05）。
    ///
    /// ⚠️ 桥自己那一侧查参数、查目标 app 在不在 ⇒ ⇒ Dart 说「有」不算数
    /// ⇒ ⇒ 原生这里才是真的那道门（与 [MediaActionsBridge] 同一纪律）。
    private fun setupIntentActionChannel(flutterEngine: FlutterEngine) {
        val bridge = IntentActionBridge(applicationContext)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, INTENT_ACTIONS_CHANNEL)
            .setMethodCallHandler { call, result ->
                bridge.handle(call, result)
            }
    }

    /// **真机自测入口的通道**（2026-12-08）—— 外部意图 ⇒ ⇒ 递进 Dart。
    ///
    /// ⚠️ **只有自测那条 action 会走这里** ⇒ ⇒ 别的意图一律不碰。
    private fun setupAsrSelfTestChannel(flutterEngine: FlutterEngine) {
        asrSelfTestChannel =
            MethodChannel(flutterEngine.dartExecutor.binaryMessenger, AsrSelfTestHost.CHANNEL)
        asrSelfTestChannel?.setMethodCallHandler { call, result ->
            when (call.method) {
                // ⚠️ Dart 侧问「能不能跑」⇒ ⇒ 宿主只答**前提**（端脑起没起、
                // 麦克风权限在不在），**不**替它跑（跑要占用麦克风 ⇒ ⇒
                // ⇒ 那是 Dart 侧那一段的职责）。
                "isAvailable" -> result.success(isAsrSelfTestAvailable())
                // ⚠️ **大脑的权重根** —— `filesDir/models`（`EncephalonMobileService`
                // ⇒ ⇒ `data_dir/models`）⇒ ⇒ 宿主最清楚它在哪儿 ⇒ ⇒ 由它给。
                // ⇒ ⇒ Dart 侧靠它判「盘上已有那一枚」⇒ ⇒ **幂等**那一格才成立。
                "modelsDir" -> result.success(filesDir.absolutePath)
                // ⚠️ **Dart 侧接上通道时报个到** ⇒ ⇒ 「Dart 到底接没接上这条通道」
                // ⇒ ⇒ 当场有回执 ⇒ ⇒ 通道名拼错**在 App 起来时**就出声
                // ⇒ ⇒ 而不是等到触发自测才「静默失聪」（真机实测踩过那一族）。
                "selfTestReady" -> {
                    Log.i(
                        "ShadowSelfTest",
                        "Dart 侧已接上自测通道 ⇒ ⇒ 支持：" +
                            call.argument<List<String>>("methods")
                    )
                    result.success(true)
                }
                // ⚠️ **声源**（自测用）：把一段 WAV 放到扬声器上播 ⇒ ⇒ 让麦克风
                // ⇒ ⇒ 录到**已知内容**的语音（房间里没人说话时是录不到内容的）。
                "playWav" -> {
                    val path = call.argument<String>("path") ?: ""
                    result.success(
                        if (path.isEmpty()) false
                        else AsrSelfTestHost.playWavFile(this, path)
                    )
                }
                // ⚠️ **声源（走我们自己的出声路径）** —— 回声消除那一格要的是
                // 「**我们自己播出去的那份波形**」⇒ ⇒ `MediaPlayer` 拿不到波形
                // ⇒ ⇒ 这一格必须用 **AudioTrack** 播（自己解码）⇒ ⇒ 顺便把
                // **同一份 PCM** 喂进参考缓冲 ⇒ ⇒ AEC 才有远端参考。
                "playWavTracked" -> {
                    val path = call.argument<String>("path") ?: ""
                    val usage = call.argument<String>("usage") ?: "media"
                    result.success(playWavTracked(path, usage))
                }
                else -> result.notImplemented()
            }
        }
    }

    /**
     * **用我们自己的出声路径播一段 WAV**（回声消除的参考从这儿来）。
     *
     * ⚠️ **为什么不用 `MediaPlayer`**（台账 U+3A0B）：`MediaPlayer` 自己解码 ⇒ ⇒
     *   我们**拿不到**播出去的波形 ⇒ ⇒ AEC 没有远端参考 ⇒ ⇒ 回声消不掉。
     */
    private fun playWavTracked(path: String, usage: String): Boolean {
        if (path.isEmpty()) return false
        val file = if (path.startsWith("/")) File(path) else File(filesDir, path)
        if (!file.exists()) {
            Log.w("ShadowSelfTest", "playWavTracked: 声源不在 ⇒ ⇒ $file")
            return false
        }
        trackPlayer?.stop()
        val player = com.ibloc.shadow.audio.PcmTrackPlayer(this)
        // ⚠️ **同一份 PCM 一路出声、一路当参考** ⇒ ⇒ 逐样本一致。
        player.tap = { samples -> com.ibloc.shadow.audio.EchoReference.push(samples) }
        trackPlayer = player
        return player.playWav(file, usage)
    }

    /// 自测能不能跑 —— **脑面**起来没（端口 > 0）＋ 麦克风权限在不在。
    private fun isAsrSelfTestAvailable(): Boolean {
        val port = EncephalonRuntime.getInstance().getAgentPort()
        val perm = pcmAudioRecorder?.hasPermission() == true
        Log.i("ShadowSelfTest", "自测可用性：agentPort=$port micPerm=$perm")
        return port > 0 && perm
    }

    /// **外部意图入口**（singleTop ⇒ ⇒ 走这里而不是 onCreate）。
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        // ⚠️ **两支自测各走各的 action** ⇒ ⇒ 先问「是不是这一支」再递。
        if (VadSelfTestHost.isSelfTest(intent)) {
            Log.i("ShadowSelfTest", "收到 VAD 自测意图 ⇒ ⇒ 递进 Dart")
            VadSelfTestHost.dispatch(
                asrSelfTestChannel,
                intent.getStringExtra("label"),
                intent.getStringExtra("play"),
                // ⚠️ **mode=companion** ⇒ ⇒ 跑陪伴回路那一族（同一张面、同一条通道）。
                intent.getStringExtra("mode"),
                // ⚠️ **source=...** ⇒ ⇒ 回声取证那一族要**逐档音源**（见 VadSelfTestHost）。
                intent.getStringExtra("source"),
                // ⚠️ **aec=on/off** ⇒ ⇒ 回声消除那一格要 **A/B 对照**（同一段
                // 声源、同一档音源 ⇒ ⇒ 只差「APM 开没开」）。
                intent.getStringExtra("aec"),
                // ⚠️ **delay=帧数** ⇒ ⇒ 参考延后多少帧（对齐那一格）。
                intent.getStringExtra("delay")
            )
            return
        }
        if (!AsrSelfTestHost.isSelfTest(intent)) return
        Log.i("ShadowSelfTest", "收到自测意图 ⇒ ⇒ 递进 Dart")
        // ⚠️ **只带两个可选参数** —— 选哪条腿（model）＋ 这一轮叫什么（label）
        // ⇒ ⇒ 不带 model 就是「走默认那条腿」。
        AsrSelfTestHost.dispatch(
            asrSelfTestChannel,
            intent.getStringExtra("model"),
            intent.getStringExtra("label"),
            intent.getStringExtra("play")
        )
    }

    private fun setupAccessibilityChannel(flutterEngine: FlutterEngine) {
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, A11Y_CHANNEL).setMethodCallHandler { call, result ->
            when (call.method) {
                // ⚠️⚠️ **「开关」与「连接」是两件事** —— 这里答的是**开关**。
                //
                // ⚠️ 为什么不能答「连接」：系统的无障碍服务**会被系统自己重启**
                // （真机实测：点按之后约 1 秒里 service 被 destroy 再 connected，
                // 进程没死 ⇒ ⇒ 不是 app 崩了）⇒ ⇒ 那 1 秒里 instance 是 null
                // ⇒ ⇒ 若这里答 instance != null ⇒ ⇒ 「用户在设置里开了没」
                // 这个问题的答案会**跟着系统抖** ⇒ ⇒ 调用方据此抛
                // 「请去系统设置里打开」⇒ ⇒ **报错说了一个假原因**
                // ⇒ ⇒ 模型会劝用户去动一个本来就是开的开关。
                "isEnabled" -> result.success(isAccessibilityServiceEnabledInSettings())
                // ⚠️ **连接态**（瞬时）—— 派发失败时用它区分「没派发出去」
                // 与「服务正在重启」⇒ ⇒ 报错要说**真因**。
                "isServiceConnected" -> result.success(PrefrontalAccessibilityService.instance != null)
                // ⚠️⚠️ **「现在能不能动手」** —— 与「isEnabled」（答「用户开没开」）
                // **不是同一件事** ⇒ ⇒ 判据必须**等得起**：
                // ⇒ ⇒ 真机实测：系统重启无障碍服务的那 1 秒里，**连「已启用列表」
                // 都是空的**（enabled=0 / matched=false）⇒ ⇒ 一读就下结论
                // ⇒ ⇒ 会把「系统正在重启它」说成「用户没开」⇒ ⇒ **假原因**。
                // ⇒ ⇒ ⇒ 所以这里**等服务连上**（≤3 秒）再答 ⇒ ⇒ 抗得住抖。
                "isReady" -> withAccessibilityService(result) { svc -> true }
                "openSettings" -> {
                    val intent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    startActivity(intent)
                    result.success(null)
                }
                "tap" -> {
                    val x = (call.argument<Number>("x")?.toFloat()) ?: 0f
                    val y = (call.argument<Number>("y")?.toFloat()) ?: 0f
                    // ⚠️ **等服务连上**再派发 —— 系统重启服务的那 1 秒窗口里
                    // ⇒ ⇒ 直接派发只会拿到 false ⇒ ⇒ 白白让模型以为手势坏了。
                    withAccessibilityService(result) { svc -> svc.performTap(x, y) }
                }
                "longPress" -> {
                    val x = (call.argument<Number>("x")?.toFloat()) ?: 0f
                    val y = (call.argument<Number>("y")?.toFloat()) ?: 0f
                    // ⚠️ 同 tap ⇒ ⇒ 等服务连上再派发。
                    withAccessibilityService(result) { svc -> svc.performLongPress(x, y) }
                }
                "swipe" -> {
                    val x1 = (call.argument<Number>("x1")?.toFloat()) ?: 0f
                    val y1 = (call.argument<Number>("y1")?.toFloat()) ?: 0f
                    val x2 = (call.argument<Number>("x2")?.toFloat()) ?: 0f
                    val y2 = (call.argument<Number>("y2")?.toFloat()) ?: 0f
                    val d = (call.argument<Number>("durationMs")?.toLong()) ?: 300L
                    withAccessibilityService(result) { svc -> svc.performSwipe(x1, y1, x2, y2, d) }
                }
                "globalAction" -> {
                    val action = call.argument<String>("action") ?: "back"
                    // ⚠️ **六个动作都要认** —— Dart 侧的 GlobalAction 枚举列了
                    // back / home / recents / notifications / quick_settings / power_dialog
                    // ⇒ ⇒ 以前这里只认 back 与 home ⇒ ⇒ 其余**静悄悄地**变成了
                    // 「back」（模型要「最近任务」却收到两个「返回」—— 比失败更糟）。
                    // ⇒ ⇒ wire 名用 **snake_case**（与 Dart 侧显式对齐）。
                    val id = when (action) {
                        "back" -> android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_BACK
                        "home" -> android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_HOME
                        "recents" -> android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_RECENTS
                        "notifications" -> android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_NOTIFICATIONS
                        "quick_settings" -> android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_QUICK_SETTINGS
                        "power_dialog" -> android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_POWER_DIALOG
                        else -> -1
                    }
                    if (id < 0) {
                        // ⚠️ 认不出来的动作 ⇒ **明确失败**，别静悄悄变成「返回」。
                        result.success(false)
                    } else {
                        withAccessibilityService(result) { svc -> svc.performGlobalActionById(id) }
                    }
                }
                "readScreen" -> {
                    // ⚠️ **读屏**（可访问性树）—— 只读，不碰任何输入。
                    //
                    // ⚠️ MethodChannel 的 handler 跑在**平台主线程**上 ⇒ ⇒
                    // 这里访问无障碍服务是安全的（见 android/AGENTS.md 那条
                    // 「无障碍实例只能在主线程访问」的规矩）。
                    //
                    // null = 服务没连上 / 没有可读的前台窗口 ⇒ ⇒ Dart 侧据此
                    // 报「无障碍服务未开启」，而不是回一段空白。
                    withAccessibilityService(result) { svc -> svc.readScreenContent() }
                }
                "readScreenSnapshot" -> {
                    // ⚠️ **一次采样** —— 树与「这是谁的屏」**同一个窗口**。
                    //
                    // ⚠️⚠️ **为什么不能分两次问**（2026-11-11 真机实测）：
                    // ⇒ ⇒ 分两次 ⇒ ⇒ 两次 `rootInActiveWindow` 可能落在**不同**窗口
                    // ⇒ ⇒ ⇒ 实测逐字：`pkg=com.android.settings rawPkg=com.miui.home`
                    // ⇒ ⇒ ⇒ 同一时刻，工具层说「设置」、原生说「桌面」
                    // ⇒ ⇒ ⇒ ⇒ ⇒ **张冠李戴** ⇒ ⇒ 模型拿到**错的归属**。
                    //
                    // ⚠️ 走**服务**那一层 ⇒ ⇒ 与 `readScreen` **同一份遍历逻辑**
                    // ⇒ ⇒ 两边不会漂。
                    withAccessibilityService(result) { svc -> svc.readScreenSnapshot() }
                }
                "getViewGeometry" -> {
                    // ⚠️ **自家窗口在屏幕上的原点** —— 自家 app 的语义树坐标是
                    // 「**本窗口**」的物理像素 ⇒ ⇒ 而手势派发用的是**整屏**
                    // 物理像素 ⇒ ⇒ 两者差一个窗口原点 ⇒ ⇒ 不知道它就没法
                    // 把自家窗口的坐标拿去点。
                    // ⚠️ **量**而不是算：窗口在屏幕上的位置取决于 edge-to-edge、
                    // 分屏、折叠屏、多屏 ⇒ ⇒ 算不出来 ⇒ ⇒ 只能量。
                    // ⚠️ 拿不到就回 **null** ⇒ ⇒ Dart 侧**不换算**
                    // ⇒ ⇒ 宁可换一个坐标口径，也不给一个错的偏移（错偏移会点歪）。
                    val origin = flutterViewOriginOnScreen()
                    if (origin == null) {
                        result.success(null)
                    } else {
                        result.success(
                            mapOf(
                                "originX" to origin[0].toDouble(),
                                "originY" to origin[1].toDouble()
                            )
                        )
                    }
                }
                "getScreenSize" -> {
                    // ⚠️ **屏幕尺寸**（物理像素）—— 用来判「坐标在不在屏内」。
                    //
                    // ⚠️⚠️ 为什么需要它（2026-11-10 真机实测）：手势派发 API 对**越界坐标**
                    // ⇒ ⇒ 照样回「派发成功」⇒ ⇒ 实测滑动起点 y=3084 而屏高 2400
                    // ⇒ ⇒ ⇒ 派发成功但**界面一动不动** ⇒ ⇒ **失败长得像成功**
                    // ⇒ ⇒ ⇒ 所以派发**之前**先判坐标在不在屏内 ⇒ ⇒ 越界就**明确失败**。
                    //
                    // ⚠️ 口径：**默认屏**（display 0）⇒ ⇒ 与手势派发去的那块屏一致。
                    withAccessibilityService(result) { svc ->
                        val (w, h) = svc.screenSize()
                        mapOf("width" to w.toDouble(), "height" to h.toDouble())
                    }
                }
                "getForegroundPackage" -> {
                    // ⚠️ **前台是谁** —— 当前可读窗口的包名。
                    //
                    // ⚠️⚠️ **为什么需要它**（2026-11-11 真机实测）：
                    // ⇒ ⇒ 读屏给模型的**只有一棵树** ⇒ ⇒ 而「这棵树是哪个 app 的」
                    // ⇒ ⇒ 模型**看不出来** ⇒ ⇒ 它看到「日历」二字可能以为那是自家界面。
                    // ⇒ ⇒ ⇒ 而且**判据**也缺这一项：长按桌面图标与点按桌面图标，
                    // ⇒ ⇒ ⇒ **两条路的分界正是「前台有没有换人」**。
                    //
                    // ⚠️ null = 没有可读的前台窗口 ⇒ ⇒ Dart 侧据此说「读不到」，
                    // ⇒ ⇒ **不许**回空串（那是「失败长得像成功」的一族）。
                    withAccessibilityService(result) { svc -> svc.foregroundPackage() }
                }
                "setDeviceActionsAllowed" -> {
                    // ⚠️ **把「手机操作」那一档推给原生侧** ⇒ ⇒
                    // 原生那两个平行面（HTTP `/api/mobile/action`、A2A 的
                    // `executeAction`）据此决定放不放行 ⇒ ⇒ 否则它们绕开闸。
                    //
                    // ⚠️ 认不出来 / 不是 true ⇒ ⇒ 按**拒绝**处理（fail-closed）。
                    DeviceActionGate.setAllowed(call.argument<Boolean>("allowed") == true)
                    result.success(true)
                }
                "findAndClickByText" -> withAccessibilityService(result) { svc -> svc.findAndClickByText(call.argument<String>("text") ?: "") }
                else -> result.notImplemented()
            }
        }
    }

    /**
     * 「用户在系统设置里开了本 app 的无障碍服务没有」—— **权威判据**。
     *
     * ⚠️ 为什么不用 `PrefrontalAccessibilityService.instance != null`：
     * 那是**连接态** ⇒ ⇒ 系统重启服务时会短暂为 false ⇒ ⇒ 用它当「开关」
     * ⇒ ⇒ 会在系统重启的那一秒里**误杀**一次调用 ⇒ ⇒ 而且报出来的是
     * 「请去系统设置里打开」—— **假原因**。
     */
    private fun isAccessibilityServiceEnabledInSettings(): Boolean {
        val manager = getSystemService(Context.ACCESSIBILITY_SERVICE) as? AccessibilityManager
            ?: return false
        // ⚠️ **带参数的那个**自 API 29 起被弃用，但 minSdk=24 ⇒ ⇒ 只能用它
        // ⇒ ⇒ 那个弃用警告是**故意的**（无参数的版本 API 29 才有）。
        @Suppress("DEPRECATION")
        val enabled = manager.getEnabledAccessibilityServiceList(
            AccessibilityServiceInfo.FEEDBACK_ALL_MASK
        ) ?: return false
        val self = PrefrontalAccessibilityService::class.java.name
        val matched = enabled.any { info ->
            val si = info.resolveInfo?.serviceInfo
            si != null && si.packageName == packageName && si.name == self
        }
        // ⚠️ 读数落在**判定行**上 ⇒ ⇒ 真机上能直接看到「系统那边认不认我们」。
        AppLog.d(A11Y_LOG_TAG, "a11y switch: enabled=${enabled.size} self=$self matched=$matched")
        return matched
    }

    /**
     * 等无障碍服务**连上**，再派发动作。
     *
     * ⚠️ 为什么要有这一层：系统的无障碍服务**会被系统自己重启**
     * ⇒ ⇒ 重启那 1 秒里 `PrefrontalAccessibilityService.instance` 是 null
     * ⇒ ⇒ 直接派发只会拿到「没派发出去」⇒ ⇒ 而真因是「服务在重启」。
     *
     * ⚠️ **不能阻塞**：MethodChannel 的 handler 跑在**平台主线程**上
     * ⇒ ⇒ 而无障碍实例**只能在主线程访问** ⇒ ⇒ 所以用主线程的
     * `postDelayed` 轮询 ⇒ ⇒ 既不阻塞、又还在主线程上。
     *
     * @param timeoutMs 等多久；超时回 null（Dart 侧映射成 false / 读不到）。
     */
    private fun <T> withAccessibilityService(
        result: MethodChannel.Result,
        timeoutMs: Long = SERVICE_WAIT_TIMEOUT_MS,
        action: (PrefrontalAccessibilityService) -> T,
    ) {
        val deadline = SystemClock.uptimeMillis() + timeoutMs
        var waited = false
        fun attempt() {
            val svc = PrefrontalAccessibilityService.instance
            if (svc != null) {
                result.success(action(svc))
                return
            }
            if (SystemClock.uptimeMillis() >= deadline) {
                AppLog.d(
                    A11Y_LOG_TAG,
                    "accessibility service did not connect within ${timeoutMs}ms"
                )
                result.success(null)
                return
            }
            // ⚠️ **等得起** —— 真机实测：ART baseline profile 装完那一下，系统会把
            // ⇒ ⇒ 无障碍服务**重启一次** ⇒ ⇒ 那 1 秒里实例是 null
            // ⇒ ⇒ ⇒ 这里等它回来 ⇒ ⇒ 而不是「一读不到就报没开」。
            if (!waited) {
                waited = true
                AppLog.d(
                    A11Y_LOG_TAG,
                    "a11y service not connected yet — waiting for it to come back"
                )
            }
            a11yWaitHandler.postDelayed({ attempt() }, SERVICE_WAIT_POLL_MS)
        }
        attempt()
    }

    /**
     * FlutterView 在**屏幕**上的原点（物理像素）；找不到就 null。
     *
     * ⚠️ 为什么**量**而不是算：窗口在屏幕上的位置取决于 edge-to-edge、
     * 分屏、折叠屏、多屏 ⇒ ⇒ 算不出来 ⇒ ⇒ 只能量。
     */
    private fun flutterViewOriginOnScreen(): IntArray? {
        val decor = window?.decorView ?: return null
        val view = findFlutterView(decor) ?: return null
        val location = IntArray(2)
        view.getLocationOnScreen(location)
        return location
    }

    /**
     * 在视图树里**递归**找 FlutterView。
     *
     * ⚠️ 为什么递归：宿主把 FlutterView 放在**容器**里
     * ⇒ ⇒ 只看 decorView 的直接孩子会找不到。
     */
    private fun findFlutterView(view: View): View? {
        if (view is FlutterView) return view
        if (view is ViewGroup) {
            for (i in 0 until view.childCount) {
                findFlutterView(view.getChildAt(i))?.let { return it }
            }
        }
        return null
    }
    
    private fun setupLogcatChannel(flutterEngine: FlutterEngine) {
        EventChannel(flutterEngine.dartExecutor.binaryMessenger, LOG_CHANNEL).setStreamHandler(
            object : EventChannel.StreamHandler {
                // 原先这里起 `Runtime.exec("logcat …")` 回读自己的日志 ——
                // MIUI 对 app uid 的 logcat 是彻底封锁的（挂死且零输出），
                // 面板因此永远空白。现在订阅进程内的 AppLog（写入端抄送），
                // onListen 先回放存量再实时跟随。通道名沿用 `mnn_logs`
                // —— 两侧（Kotlin/Dart）约定一致即可，改名没有额外收益。
                override fun onListen(arguments: Any?, events: EventChannel.EventSink?) {
                    AppLog.subscribe(replay = true) { entry ->
                        events?.success(entry)
                    }
                }

                override fun onCancel(arguments: Any?) {
                    AppLog.unsubscribe()
                }
            }
        )
    }
    
    private fun setupMdnsChannel(flutterEngine: FlutterEngine) {
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, MDNS_CHANNEL).setMethodCallHandler { call, result ->
            when (call.method) {
                "discoverMdns" -> {
                    val serviceType = call.argument<String>("serviceType") ?: "_shadow._tcp"
                    val timeout = call.argument<Int>("timeout") ?: 5000
                    discoverMdnsServices(serviceType, timeout, result)
                }
                "resolveMdns" -> {
                    val serviceName = call.argument<String>("serviceName") ?: ""
                    resolveMdnsService(serviceName, result)
                }
                else -> result.notImplemented()
            }
        }
    }
    
    private fun setupTtsChannel(flutterEngine: FlutterEngine) {
        ttsManager = TtsManager(this)
        
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, TTS_CHANNEL).setMethodCallHandler { call, result ->
            when (call.method) {
                "speak" -> {
                    val text = call.argument<String>("text") ?: ""
                    val lang = call.argument<String>("lang") ?: "zh-CN"
                    // ⚠️ **在轮末才 resolve** —— 「这一轮结束了没有」是**两端同一
                    // 契约**（桌面端 `ttsService.speak()` 等到轮末才返回）⇒ ⇒
                    // 原生在播完／被打断时才回话 ⇒ ⇒ Dart 侧才判得出「播到一半
                    // 被用户语音输入掐断了」⇒ ⇒ 「被打断」那一格报得出来。
                    var settled = false
                    val settle: (Boolean) -> Unit = { ok ->
                        if (!settled) {
                            settled = true
                            result.success(ok)
                        }
                    }
                    val manager = ttsManager
                    if (manager == null) settle(false) else manager.speak(text, lang, settle)
                }
                "playAudio" -> {
                    // ⚠️ **端脑合成回来的音频** —— 真播（MediaPlayer 在 TtsManager 里）。
                    // 形状：**base64**（MethodChannel 的 ByteArray 会走 StandardMessageCodec，
                    // 但这里用 base64 ⇒ ⇒ 免掉 codec 的版本坑）。
                    val b64 = call.argument<String>("bytes") ?: ""
                    val bytes = try {
                        Base64.decode(b64, Base64.DEFAULT)
                    } catch (e: Exception) {
                        AppLog.e("ShadowTts", "playAudio: base64 decode failed: $e")
                        ByteArray(0)
                    }
                    // ⚠️ **同 [speak]** —— 在轮末才 resolve（播完 true ／ 被打断或
                    // 出错 false）⇒ ⇒ Dart 侧那一格才判得出「被掐断」。
                    var settled = false
                    val settle: (Boolean) -> Unit = { ok ->
                        if (!settled) {
                            settled = true
                            result.success(ok)
                        }
                    }
                    val manager = ttsManager
                    if (manager == null) {
                        settle(false)
                    } else {
                        val started = manager.playAudioBytes(bytes, settle)
                        // ⚠️ **没起来 ⇒ ⇒ 自己了结**（原生不会回调）⇒ ⇒ 别让
                        // Dart 那边永远等在「轮末」上。
                        if (!started) settle(false)
                    }
                }
                "stop" -> {
                    ttsManager?.stop()
                    result.success(true)
                }
                "isSpeaking" -> {
                    result.success(ttsManager?.isSpeaking?.value ?: false)
                }
                "isInitialized" -> {
                    result.success(ttsManager?.isInitialized() ?: false)
                }
                "deviceSilentState" -> {
                    // ⚠️ **三档，每档各自三态**（volume / ringer / dnd）——
                    // 「查不到」不是「有声音」⇒ ⇒ Dart 侧按「没静音」处理
                    // （宁可多合成一次，也绝不静默吞掉声音）。
                    result.success(
                        ttsManager?.deviceSilentState()
                            ?: mapOf(
                                "volume" to "unknown",
                                "ringer" to "unknown",
                                "dnd" to "unknown",
                            )
                    )
                }
                else -> result.notImplemented()
            }
        }
    }

    private fun setupPcmAudioChannel(flutterEngine: FlutterEngine) {
        EventChannel(flutterEngine.dartExecutor.binaryMessenger, PCM_AUDIO_STREAM_CHANNEL).setStreamHandler(
            object : EventChannel.StreamHandler {
                override fun onListen(arguments: Any?, events: EventChannel.EventSink?) {
                    pcmAudioRecorder?.setEventSink(events)
                }

                override fun onCancel(arguments: Any?) {
                    pcmAudioRecorder?.setEventSink(null)
                }
            }
        )

        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, PCM_AUDIO_CHANNEL).setMethodCallHandler { call, result ->
            when (call.method) {
                "hasPermission" -> {
                    result.success(pcmAudioRecorder?.hasPermission() ?: false)
                }
                "startRecording" -> {
                    scope.launch {
                        // ⚠️ **音源是选出来的** —— 回声消不消得掉全看这一档
                        // ⇒ ⇒ 平台 AEC 多数机型**只在通信类音源上生效**
                        // ⇒ ⇒ 不给参数就是老行为（MIC）⇒ ⇒ 零回归。
                        val source = when (call.argument<String>("source")) {
                            "voiceCommunication" -> PcmAudioRecorder.Source.VOICE_COMMUNICATION
                            "voiceRecognition" -> PcmAudioRecorder.Source.VOICE_RECOGNITION
                            else -> PcmAudioRecorder.Source.MIC
                        }
                        pcmAudioRecorder?.setSource(source)
                        // ⚠️ **回声消除那一格**（探针要做 A/B 对照 ⇒ ⇒ 可选）。
                        pcmAudioRecorder?.setAecEnabled(call.argument<Boolean>("aec") == true)
                        // ⚠️ **参考延后多少帧**（对齐那一格 —— 真机实测这台机器的
                        // ⚠️ 麦克风通路带 ~1060 ms 延迟 ⇒ ⇒ 参考要对齐）。
                        pcmAudioRecorder?.setAecDelayFrames(call.argument<Int>("delay") ?: 0)
                        val success = pcmAudioRecorder?.startRecording() ?: false
                        result.success(success)
                    }
                }
                // ⚠️ **平台效果器可用性**（真机读数）—— 「aec=yes ns=yes agc=no」。
                "getAudioEffects" -> {
                    result.success(pcmAudioRecorder?.audioEffectsAvailability() ?: "unknown")
                }
                // ⚠️ **回声消除的统计量**（ERL／ERLE／延迟 —— 「消掉了多少」的第一手读数）。
                "getAecStats" -> {
                    result.success(pcmAudioRecorder?.aecStats() ?: "")
                }
                "stopRecording" -> {
                    val pcmData = pcmAudioRecorder?.stopRecording()
                    if (pcmData != null) {
                        result.success(pcmData)
                    } else {
                        result.success(null)
                    }
                }
                "cancelRecording" -> {
                    pcmAudioRecorder?.cancelRecording()
                    result.success(true)
                }
                "isRecording" -> {
                    result.success(pcmAudioRecorder?.isRecording() ?: false)
                }
                "getElapsedTimeMs" -> {
                    result.success(pcmAudioRecorder?.getElapsedTimeMs() ?: 0L)
                }
                // ⚠️ **真振幅**（客户端 VAD 的判据输入）—— 以前这条通道**不存在**
                // ⇒ ⇒ 客户端只能伪造波形 ⇒ ⇒ 「说完自动停」做不出来。
                "getAmplitude" -> {
                    result.success(pcmAudioRecorder?.getAmplitude() ?: 0)
                }
                else -> result.notImplemented()
            }
        }
    }

    /// 「局域网大脑共享」那一跳的桥（**惰性建** ⇒ ⇒ 不拖冷启）。
    private fun lanSharedBridge(): LanSharedBridge {
        val existing = lanSharedBridge
        if (existing != null) return existing
        val created = LanSharedBridge(
            applicationContext,
            NetworkIdentityBridge(applicationContext),
        ) { serviceType, timeoutMs -> browseMdnsBlocking(serviceType, timeoutMs) }
        lanSharedBridge = created
        return created
    }

    /// 扫局域网（**复用既有那条 mDNS 栈** ⇒ ⇒ 不另起一套 DNS-SD 实现）。
    ///
    /// ⚠️ 这条跑在**后台线程**上（共享面那一跳不许占主线程）⇒ ⇒ 用闩锁等它回来。
    private fun browseMdnsBlocking(serviceType: String, timeoutMs: Int): List<Map<String, Any?>> {
        val latch = java.util.concurrent.CountDownLatch(1)
        val holder = arrayOfNulls<List<Map<String, Any>>>(1)
        discoverMdnsServices(serviceType, timeoutMs, object : MethodChannel.Result {
            override fun success(value: Any?) {
                @Suppress("UNCHECKED_CAST")
                holder[0] = value as? List<Map<String, Any>> ?: emptyList()
                latch.countDown()
            }

            override fun error(errorCode: String, errorMessage: String?, errorDetails: Any?) {
                latch.countDown()
            }

            override fun notImplemented() {
                latch.countDown()
            }
        })
        latch.await(timeoutMs.toLong() + 2000L, java.util.concurrent.TimeUnit.MILLISECONDS)
        return holder[0] ?: emptyList()
    }

    private fun discoverMdnsServices(serviceType: String, timeout: Int, result: MethodChannel.Result) {
        val manager = nsdManager
        if (manager == null) {
            result.success(emptyList<Map<String, Any>>())
            return
        }
        
        discoveredServices.clear()
        val services = mutableListOf<Map<String, Any>>()
        
        val discoveryListener = object : NsdManager.DiscoveryListener {
            override fun onDiscoveryStarted(serviceType: String) {}
            
            override fun onServiceFound(serviceInfo: NsdServiceInfo) {
                if (serviceInfo.serviceType == serviceType || serviceInfo.serviceType == "$serviceType.") {
                    discoveredServices[serviceInfo.serviceName] = serviceInfo
                }
            }
            
            override fun onServiceLost(serviceInfo: NsdServiceInfo) {
                discoveredServices.remove(serviceInfo.serviceName)
            }
            
            override fun onDiscoveryStopped(serviceType: String) {}
            
            override fun onStartDiscoveryFailed(serviceType: String, errorCode: Int) {}
            
            override fun onStopDiscoveryFailed(serviceType: String, errorCode: Int) {}
        }
        
        try {
            manager.discoverServices(serviceType, NsdManager.PROTOCOL_DNS_SD, discoveryListener)
            
            Handler(Looper.getMainLooper()).postDelayed({
                try {
                    manager.stopServiceDiscovery(discoveryListener)
                } catch (_: Exception) {}
                
                val resolvedServices = mutableListOf<Map<String, Any>>()
                val latch = java.util.concurrent.CountDownLatch(discoveredServices.size)
                
                discoveredServices.forEach { (name, serviceInfo) ->
                    val resolveListener = object : NsdManager.ResolveListener {
                        override fun onResolveFailed(serviceInfo: NsdServiceInfo, errorCode: Int) {
                            latch.countDown()
                        }
                        
                        override fun onServiceResolved(resolvedInfo: NsdServiceInfo) {
                            val txtRecords = mutableMapOf<String, String>()
                            resolvedInfo.attributes?.forEach { (key, value) ->
                                txtRecords[key] = String(value ?: byteArrayOf())
                            }
                            
                            synchronized(resolvedServices) {
                                resolvedServices.add(mapOf(
                                    "name" to resolvedInfo.serviceName,
                                    "host" to (resolvedInfo.host?.hostAddress ?: ""),
                                    "port" to (resolvedInfo.port ?: 0),
                                    "txtRecords" to txtRecords
                                ))
                            }
                            latch.countDown()
                        }
                    }
                    
                    try {
                        manager.resolveService(serviceInfo, resolveListener)
                    } catch (_: Exception) {
                        latch.countDown()
                    }
                }
                
                latch.await((timeout / 2).toLong(), java.util.concurrent.TimeUnit.MILLISECONDS)
                result.success(resolvedServices)
            }, timeout.toLong())
        } catch (e: Exception) {
            result.success(emptyList<Map<String, Any>>())
        }
    }
    
    private fun resolveMdnsService(serviceName: String, result: MethodChannel.Result) {
        val manager = nsdManager
        if (manager == null) {
            result.success(null)
            return
        }
        
        val pendingInfo = discoveredServices[serviceName]
        if (pendingInfo == null) {
            result.success(null)
            return
        }
        
        val resolveListener = object : NsdManager.ResolveListener {
            override fun onResolveFailed(serviceInfo: NsdServiceInfo, errorCode: Int) {
                result.success(null)
            }
            
            override fun onServiceResolved(resolvedInfo: NsdServiceInfo) {
                val txtRecords = mutableMapOf<String, String>()
                resolvedInfo.attributes?.forEach { (key, value) ->
                    txtRecords[key] = String(value ?: byteArrayOf())
                }
                
                result.success(mapOf(
                    "name" to resolvedInfo.serviceName,
                    "host" to (resolvedInfo.host?.hostAddress ?: ""),
                    "port" to (resolvedInfo.port ?: 0),
                    "txtRecords" to txtRecords
                ))
            }
        }
        
        try {
            manager.resolveService(pendingInfo, resolveListener)
        } catch (e: Exception) {
            result.success(null)
        }
    }

    /// 设备数据通道（`com.ibloc.shadow/device_data`）——
    ///
    /// 读日历 / 写日历 / 读联系人 / 读短信 / 读相册**元数据**。
    ///
    /// ⚠️ 桥自己**再查一遍**权限 —— Dart 说「有权限」不算数 ⇒ ⇒
    /// 原生这里才是真的那道门（Dart 侧逻辑出 bug 也拦得住）。
    ///
    /// ⚠️ 桥拿 `applicationContext`（内容查询不依赖 Activity 生命周期），
    /// 只有**申请权限**需要 Activity（系统弹窗要宿主 Activity）。
    private fun setupDeviceDataChannel(flutterEngine: FlutterEngine) {
        val bridge = DeviceDataBridge(applicationContext, this)
        deviceDataBridge = bridge
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, DEVICE_DATA_CHANNEL)
            .setMethodCallHandler { call, result ->
                bridge.handle(call, result)
            }
    }

    /// **应用信息**（2026-12-21）—— 纯只读、零权限、零状态 ⇒ 桥不用留字段
    /// （不像 DeviceDataBridge 还要接权限回调）。
    private fun setupAppInfoChannel(flutterEngine: FlutterEngine) {
        val bridge = com.ibloc.shadow.device.AppInfoBridge(applicationContext)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, APP_INFO_CHANNEL)
            .setMethodCallHandler { call, result ->
                bridge.handle(call, result)
            }
    }

    /// 系统权限申请的回调 —— **异步**的那一半。
    ///
    /// ⚠️ 申请权限要弹系统框，用户在别的界面上点 ⇒ ⇒ 原生那边必须等
    /// 这个回调才敢答复 Dart ⇒ ⇒ 没有它，`requestPermission` 会永远挂着。
    ///
    /// ⚠️ 桥按 requestCode 自己判断是不是它的（不是它的就原样放过）
    /// ⇒ ⇒ Flutter 插件那条回调链不受影响。
    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray,
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        deviceDataBridge?.onRequestPermissionsResult(requestCode, grantResults)
    }

    private fun setupEncephalonRuntimeChannel(flutterEngine: FlutterEngine) {
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, ENCEPHALON_CHANNEL)
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    // LLM 上游（OpenAI 兼容）—— 必须在 "start" 之前调用。
                    //
                    // neuron 的 remote 引擎只认环境变量，而 Android App 进程的
                    // 环境变量由 zygote 决定、宿主注入不了 —— 所以这条通道是
                    // 「手机上跑一个云端模型」唯一的入口。
                    // 「局域网大脑共享」—— 当前网络身份（SSID / 网段 / 传输类型）。
                    //
                    // ⚠️ **走这条既有通道，不新起第二条**（仓内纪律：一个职责一条通道）
                    //    ⇒ ⇒ 这一格是**纯 Android 事实**（不碰端脑 ⇒ ⇒ 不需要新的
                    //    JNI 符号 ⇒ ⇒ Rust 那一侧不用动）。
                    //
                    // ⚠️ **device_id 那一格给 null** —— 设备身份只有端脑有
                    //    （`/shadow/v1/identity`）⇒ ⇒ Dart 侧补（同一把钥匙、同一份真相）。
                    // 「局域网大脑共享」（第 1 刀）—— **配对面 + 消费面**。
                    //
                    // ⚠️ **走这条既有通道，不新起第二条**（仓内纪律：一个职责一条通道）
                    //    ⇒ ⇒ 方法名 `lanShared`，**op 在载荷里**（契约 §6.2 那张名单）。
                    //    ⇒ ⇒ 第 0 刀断掉的那一跳（Kotlin 侧零分支 ⇒ 一调就
                    //    MissingPluginException ⇒ 而 Dart 侧把失败静默吞掉）**在这一格补上**。
                    "lanShared" -> {
                        lanSharedBridge().handle(call, result)
                    }

                    "networkIdentity" -> {
                        result.success(
                            NetworkIdentityBridge(applicationContext).identity(this)
                        )
                    }

                    "setLlmProvider" -> {
                        val baseUrl = call.argument<String>("baseUrl") ?: ""
                        val apiKey = call.argument<String>("apiKey") ?: ""
                        val model = call.argument<String>("model") ?: ""
                        try {
                            result.success(
                                EncephalonRuntime.getInstance()
                                    .setLlmProvider(baseUrl, apiKey, model)
                            )
                        } catch (e: Exception) {
                            result.success(false)
                        }
                    }

                    // 模型路由（全局默认 + 每叶区覆盖）—— 必须在 "start" 之前调用。
                    //
                    // 模型使用的最小单位是叶区：全局默认决定「默认各叶区都走
                    // 本地 / 都走云端」，per-lobe 覆盖决定「某一个叶区单独换
                    // 一边」。一次调用下发整份路由。
                    "setModelRouting" -> {
                        val json = call.argument<String>("json") ?: ""
                        try {
                            result.success(
                                EncephalonRuntime.getInstance().setModelRouting(json)
                            )
                        } catch (e: Exception) {
                            result.success(false)
                        }
                    }

                    "start" -> {
                        val port = call.argument<Int>("port") ?: 0
                        // App 私有目录 —— 端脑的 flow（工作流）存储要写在那里。
                        // Android 没有 $HOME，进程工作目录是 /（不可写）。
                        val dataDir = call.argument<String>("dataDir")
                            ?: filesDir?.absolutePath
                        // ⚠️ **两把宿主秘密不再由 Android 生成**（2026-11-12）——
                        // 大脑在 `start` 里读或生成 `<dataDir>/shadow.key` /
                        // `admin.key`（0600），与桌面端同一套语义
                        // （`encephalon/src/mobile/host.rs`）。Android 只在
                        // **start 之后**把它们读回来交给 App 自己的客户端
                        // （客户端要用同一把钥匙敲门：X-Shadow-Key / X-Admin-Token）。
                        // ⚠️⚠️ **起大脑不许跑在 platform 主线程上**（2026-12-19 真机冷启动取证）
                        // —— `nativeStart` 是**同步** JNI：boot 没完它不回 ⇒ ⇒
                        // 在主线程上调它 ＝ 主线程被**占死**。真机（MIX 4 / Android 13）：
                        // 主线程 R 态连续 **9.0 秒**（`/proc/<pid>/task/<pid>/stat`
                        // 逐 200ms 采样），`am start -W` ⇒ `TotalTime 9251ms`
                        // ⇒ Flutter **一帧都画不出来**（没有 traversal、没有 vsync）
                        // ⇒ 启动画面那整段时间屏幕上只有原生底图那张静态的标
                        // ⇒ 等主线程松开时大脑已经就绪 ⇒ 启动动画只在退场里闪一下。
                        // 与下面 "infer" 同一条纪律：**阻塞 JNI ⇒ IO 线程 ⇒ 回主线程答复**
                        // （`scope` 是 `Dispatchers.Main` ⇒ `withContext` 返回后就在主线程）。
                        // ⚠️ 上下文先在主线程取好再进 IO 线程（IO 线程上不碰 Activity）。
                        val appContext = applicationContext
                        val secretsDir: File? = filesDir
                        scope.launch {
                            val reply = withContext(Dispatchers.IO) {
                                bootBrainBlocking(port, dataDir, appContext, secretsDir)
                            }
                            val values = reply.values
                            if (values != null) {
                                result.success(values)
                            } else {
                                result.error(
                                    reply.errorCode ?: "START_FAILED",
                                    reply.errorMessage ?: "Unknown error",
                                    null
                                )
                            }
                        }
                    }

                    // 导出账号密钥 —— 拿去另一台设备导入。
                    //
                    // ⚠️ **这串东西就是身份本身** —— 持有它的人**就是**那个人
                    // （记忆也归那个人）。所以导出**不走端脑的 HTTP 面**：
                    // 那张面在 loopback 上，能连上它就意味着「本机任意
                    // 进程」，把账号密钥放到那儿等于把身份发出去。
                    //
                    // 这里的 dataDir 必须与 "start" 传的是同一个 —— 账号
                    // 身份目录在它下面，端脑写记忆时用的也是那一份。
                    "exportAccount" -> {
                        val dataDir = call.argument<String>("dataDir")
                            ?: filesDir?.absolutePath
                            ?: ""
                        try {
                            val code = EncephalonRuntime.getInstance().exportAccount(dataDir)
                            if (code == null) {
                                result.error(
                                    "EXPORT_FAILED",
                                    "the account could not be exported",
                                    null
                                )
                            } else {
                                // ⚠️ 不 log 内容 —— 它是明文的恢复凭据。
                                result.success(code)
                            }
                        } catch (e: UnsatisfiedLinkError) {
                            result.error("SO_NOT_LOADED", "Encephalon .so not loaded: ${e.message}", null)
                        } catch (e: Exception) {
                            result.error("EXPORT_FAILED", e.message ?: "Unknown error", null)
                        }
                    }

                    "stop" -> {
                        // ⚠️ 与 "start" 同一条纪律：`nativeStop` 要抢大脑那把槽位锁 ⇒ ⇒
                        // boot 途中（锁被起大脑那条线程握着）在主线程上调它 ＝
                        // 主线程干等到 boot 结束 ⇒ ⇒ 挪到 IO 线程，答复回主线程。
                        scope.launch {
                            val stopped = withContext(Dispatchers.IO) {
                                try {
                                    EncephalonRuntime.getInstance().stop()
                                } catch (e: Exception) {
                                    false
                                }
                            }
                            result.success(stopped)
                        }
                    }

                    "getPort" -> {
                        try {
                            result.success(EncephalonRuntime.getInstance().getPort())
                        } catch (e: Exception) {
                            result.success(0)
                        }
                    }

                    "isHealthy" -> {
                        try {
                            result.success(EncephalonRuntime.getInstance().isHealthy())
                        } catch (e: Exception) {
                            result.success(false)
                        }
                    }

                    "getStatus" -> {
                        try {
                            val runtime = EncephalonRuntime.getInstance()
                            result.success(mapOf(
                                "running" to runtime.isRunning(),
                                "port" to runtime.getPort(),
                                "agentPort" to runtime.getAgentPort(),
                                "healthy" to runtime.isHealthy(),
                                // ⚠️ 钥匙跟运行态一起回 —— isolate 重建后走「接管」
                                // 路径的新 isolate 没跑过 "start"（大脑一直在跑），
                                // 客户端的 X-Shadow-Key / X-Admin-Token 只能从
                                // 这里拿。**只读**：生成与落盘在大脑里
                                // （`encephalon/src/mobile/host.rs`），
                                // Android 不造钥匙（安全语义见 "start" 分支注释）。
                                "shadowKey" to HostSecrets.read(filesDir, HostSecrets.SHADOW_KEY_FILE),
                                "adminToken" to HostSecrets.read(filesDir, HostSecrets.ADMIN_TOKEN_FILE)
                            ))
                        } catch (e: Exception) {
                            result.success(mapOf(
                                "running" to false,
                                "port" to 0,
                                "agentPort" to 0,
                                "healthy" to false
                            ))
                        }
                    }

                    "infer" -> {
                        val path = call.argument<String>("path")
                        val body = call.argument<ByteArray>("body")
                        if (path == null || body == null) {
                            result.error("INVALID_ARGS", "Missing path or body", null)
                            return@setMethodCallHandler
                        }
                        // nativeInfer 是阻塞调用（Rust 侧 rt.block_on），
                        // 放 IO 线程，别卡住 UI。
                        scope.launch {
                            val inference = withContext(Dispatchers.IO) {
                                try {
                                    EncephalonRuntime.getInstance().infer(path, body)
                                } catch (e: Exception) {
                                    null
                                }
                            }
                            if (inference == null) {
                                result.error("INFER_FAILED", "infer failed", null)
                            } else {
                                result.success(mapOf(
                                    "status" to inference.status,
                                    "body" to inference.body
                                ))
                            }
                        }
                    }

                    // ⚠️⚠️ **调试口**（局域网可达 ＋ **免鉴权**）—— 必须在 "start" 之前调用。
                    //
                    // 开了之后同一局域网里任何人都能读写这台大脑（记忆、配置、
                    // 推理面）。默认关；只在设置页显式打开才下发。
                    "setDebugLan" -> {
                        val enabled = call.argument<Boolean>("enabled") ?: false
                        val port = call.argument<Int>("port") ?: 0
                        try {
                            result.success(
                                EncephalonRuntime.getInstance().setDebugLan(enabled, port)
                            )
                        } catch (e: Exception) {
                            result.success(false)
                        }
                    }

                    // 调试口现在的端口：>0 真在监听；0 没开；<0 起失败；
                    // DEBUG_LAN_UNSUPPORTED = 这个 .so 没有调试口入口（旧包）。
                    //
                    // ⚠️ catch 里**不许回 0** —— 0 的意思是「没开」，而调用失败
                    //    是「判不了」，两者不许同形。
                    "getDebugLanPort" -> {
                        try {
                            result.success(EncephalonRuntime.getInstance().getDebugLanPort())
                        } catch (e: Exception) {
                            result.success(EncephalonRuntime.DEBUG_LAN_UNSUPPORTED)
                        }
                    }

                    else -> result.notImplemented()
                }
            }
    }

    private fun setupBleProvisionChannel(flutterEngine: FlutterEngine) {
        bleProvisioner?.attach(flutterEngine)
    }

    private fun setupUsbAudioChannel(flutterEngine: FlutterEngine) {
        val router = usbAudioRouter ?: return
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger,
                       USB_AUDIO_CHANNEL).setMethodCallHandler { call, result ->
            when (call.method) {
                "listRoutes" -> {
                    scope.launch {
                        try {
                            val routes = router.listSinks()
                            result.success(routes)
                        } catch (e: Exception) {
                            result.error("USB_AUDIO_LIST", e.message, null)
                        }
                    }
                }
                "routeTo" -> {
                    val id = call.argument<Number>("id")?.toInt() ?: -1
                    if (id < 0) {
                        result.error("USB_AUDIO_ID", "missing id", null)
                    } else {
                        try {
                            router.routeTo(id)
                            result.success(true)
                        } catch (e: Exception) {
                            result.error("USB_AUDIO_ROUTE", e.message, null)
                        }
                    }
                }
                else -> result.notImplemented()
            }
        }
    }

    /// `"start"` 的答复 —— **在 IO 线程里拼好**，回主线程再发。
    ///
    /// `values` 非空 ＝ 成功（运行态 ＋ 两把读回来的钥匙）；否则 `errorCode` 有货。
    private class StartReply(
        val values: Map<String, Any?>? = null,
        val errorCode: String? = null,
        val errorMessage: String? = null,
    )

    /// 起大脑 —— **同步阻塞，秒级**（真机 9 秒）⇒ **只许在 IO 线程上调**。
    ///
    /// 调用点纪律见 `"start"` 分支：`withContext(Dispatchers.IO) { bootBrainBlocking(...) }`。
    /// 这里**不碰 `result`** —— 答复属于主线程。
    private fun bootBrainBlocking(
        port: Int,
        dataDir: String?,
        appContext: Context,
        secretsDir: File?,
    ): StartReply = try {
        val runtime = EncephalonRuntime.getInstance()
        // ⚠️ **内置权重（声纹）先落地** —— APK 的 assets 是
        // 压缩包里的条目，neuron（.so）读不到 ⇒ ⇒ 拷到
        // filesDir/models（大脑那一侧的 model_dir 就是它）
        // ⇒ ⇒ 必须在 brain 起来**之前**。
        BuiltinModels.install(appContext)
        val started = runtime.start(port, dataDir)
        // 第一次启动时这两个文件是大脑刚写下的 ⇒ 必须
        // start 之后读（否则读到空串 ⇒ 客户端不带钥匙 ⇒ 401）。
        val shadowKey =
            HostSecrets.read(secretsDir, HostSecrets.SHADOW_KEY_FILE)
        val adminToken =
            HostSecrets.read(secretsDir, HostSecrets.ADMIN_TOKEN_FILE)
        StartReply(mapOf(
            "success" to started,
            "port" to runtime.getPort(),
            "agentPort" to runtime.getAgentPort(),
            // 客户端要靠它给端脑请求带 X-Shadow-Key。
            // 同一把，端脑守门、客户端敲门。
            "shadowKey" to shadowKey,
            // 同理：客户端要靠它给 admin 请求带
            // X-Admin-Token ⇒ **App 自己的** MCP/agent
            // 管理功能在手机上才不是 401。
            "adminToken" to adminToken
        ))
    } catch (e: UnsatisfiedLinkError) {
        StartReply(
            errorCode = "SO_NOT_LOADED",
            errorMessage = "Encephalon .so not loaded: ${e.message}",
        )
    } catch (e: Exception) {
        StartReply(errorCode = "START_FAILED", errorMessage = e.message ?: "Unknown error")
    }

    override fun onDestroy() {
        super.onDestroy()
        ttsManager?.release()
        ttsManager = null
        pcmAudioRecorder?.release()
        pcmAudioRecorder = null
    }
}
