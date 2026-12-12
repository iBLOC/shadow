package com.ibloc.shadow.device

import android.app.Notification
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/// **通知使用权服务** —— Android 的 `NotificationListenerService`。
///
/// ## 它是什么
/// Android 没有「读通知栏」的运行时权限 —— 读通知靠**绑定一个服务**
///（用户在 系统设置 → 通知使用权 里逐应用授权）⇒ ⇒ 这是一条**服务开关**，
/// 与日历/联系人那种「弹框批一次」的运行时权限在**语义上完全不同**：
/// - 没有系统弹窗可弹 ⇒ ⇒ 一键入口只能把用户送到设置页；
/// - **授权**（开关开了）与**连接**（服务被系统绑上）是两个状态 —— 开关刚打开，
///   系统可能还没把服务绑上 ⇒ ⇒ 读的时候要分得清这两种「还没准备好」。
///
/// ## 生命周期
/// 系统负责绑定/解绑；连接后 [onListenerConnected] 把实例记进 companion，
/// 解绑时清掉并在 API 26+ 主动 [requestRebind]（系统掉线自动重绑的官方姿势）。
class DeviceNotificationListener : NotificationListenerService() {

    override fun onListenerConnected() {
        connected = this
    }

    override fun onListenerDisconnected() {
        if (connected === this) {
            connected = null
        }
        // ⚠️ 系统把监听断掉了（多半是服务被重启）⇒ ⇒ 主动请求重绑，
        // 不然「已授权但永远读不到」会一直装成正常（requestRebind 要 API 24+）。
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            requestRebind(ComponentName(this, DeviceNotificationListener::class.java))
        }
    }

    /**
     * **新通知到了** —— 递给端脑（前额叶判性质与金额）。
     *
     * ⚠️ **这一跳是「通知入账链」的起点**（2026-12-10）：设备 ⇒ 端脑入账面
     * ⇒ ⇒ 前额叶 ⇒ ⇒ 落表。
     *
     * ⚠️ **自家通知跳过** —— 那是我们自己发的常驻条（与读通知那一族同一把尺）。
     *
     * ⚠️ **回调在主线程** ⇒ ⇒ 网络那一段**不许**在这儿做 ⇒ ⇒ 丢进 IO 协程。
     */
    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        val posted = sbn ?: return
        if (posted.packageName == packageName) return
        val pkg = posted.packageName
        val key = posted.key
        val title = titleOf(posted)
        val text = textOf(posted)
        val postedAtMs = posted.postTime
        val label = runCatching {
            val pm = packageManager
            pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString()
        }.getOrDefault(pkg)
        scope.launch {
            NotificationIngestClient.ingest(
                applicationContext,
                pkg,
                key,
                title,
                text,
                postedAtMs,
                label,
            )
        }
    }
    override fun onDestroy() {
        if (connected === this) {
            connected = null
        }
        super.onDestroy()
    }

    /// 读当前还在通知栏里的通知，按投递时间**倒序**取前 [limit] 条。
    ///
    /// ⚠️ 默认滤三件事：自家 app 的通知（那是我们自己发的常驻条）、
    /// 常驻通知（includeOngoing 才收 —— 它们不是「发生了什么」）、
    /// 组摘要（纯折叠占位，没有内容）。
    fun readActiveNotifications(
        limit: Int,
        includeOngoing: Boolean,
        includeOwn: Boolean,
    ): List<Map<String, Any?>> {
        val active = activeNotifications ?: return emptyList()
        val pm = packageManager
        return active.asSequence()
            .filter { includeOwn || it.packageName != packageName }
            .filter { includeOngoing || !it.isOngoingNotification() }
            .filter { !it.isGroupSummaryNotification() }
            .sortedByDescending { it.postTime }
            .take(limit)
            .map { sbn ->
                val title = titleOf(sbn)
                val text = textOf(sbn)
                val app = runCatching {
                    pm.getApplicationLabel(pm.getApplicationInfo(sbn.packageName, 0)).toString()
                }.getOrDefault(sbn.packageName)
                mapOf(
                    "id" to sbn.key,
                    "app" to app,
                    "package" to sbn.packageName,
                    "title" to title,
                    "text" to text,
                    "postedAtMs" to sbn.postTime,
                    "ongoing" to sbn.isOngoingNotification(),
                )
            }
            .toList()
    }

    /** 标题 —— 两处读法（读通知那一族与通知到了那一个）必须同一个口径。 */
    private fun titleOf(sbn: StatusBarNotification): String =
        sbn.notification.extras.getCharSequence(Notification.EXTRA_TITLE)?.toString() ?: ""

    /** 正文 —— 正文缺失时退到大正文（那才是真正的内容）。 */
    private fun textOf(sbn: StatusBarNotification): String =
        (sbn.notification.extras.getCharSequence(Notification.EXTRA_TEXT)
            ?: sbn.notification.extras.getCharSequence(Notification.EXTRA_BIG_TEXT))?.toString() ?: ""
    /// 「常驻」判定 —— API 29 起有现成的 [StatusBarNotification.isOngoing]，
    /// 之前读 flags（FLAG_ONGOING_EVENT 在 API 29 起弃用，但旧系统只能读它）。
    private fun StatusBarNotification.isOngoingNotification(): Boolean =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            isOngoing
        } else {
            (notification.flags and Notification.FLAG_ONGOING_EVENT) != 0
        }

    /// 「组摘要」判定 —— 同上（API 29 起 isGroup，之前读 flags）。
    private fun StatusBarNotification.isGroupSummaryNotification(): Boolean =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            isGroup
        } else {
            (notification.flags and Notification.FLAG_GROUP_SUMMARY) != 0
        }

    companion object {

        @Volatile
        private var connected: DeviceNotificationListener? = null

        /**
         * 通知回调的 IO 协程域 —— 系统回调在主线程 ⇒ ⇒ 网络那一段不许在那儿做。
         *
         * ⚠️ **不在 `onDestroy` 里取消** —— 服务会被系统重启 ⇒ ⇒ 取消了就永远不复活。
         */
        private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

        /// 「通知使用权」的**授权位** —— 查系统设置里 enabled_notification_listeners
        /// 有没有本应用的这个服务。
        ///
        /// ⚠️ 只查**授权**，不查**连接** —— 两个状态（见类注释），调用方要分开问：
        /// 「授权了但没连上」要说「稍后重试」，不是「没授权」。
        fun isAccessGranted(context: Context): Boolean {
            val flat = Settings.Secure.getString(
                context.contentResolver,
                "enabled_notification_listeners",
            ) ?: return false
            val expected = ComponentName(context, DeviceNotificationListener::class.java)
            return flat.split(":").any { entry ->
                val cn = ComponentName.unflattenFromString(entry.trim())
                cn != null &&
                    cn.packageName == expected.packageName &&
                    cn.className == expected.className
            }
        }

        /// 当前**已连接**的服务实例（没有 ⇒ null —— 「已授权但未连接」）。
        fun connectedInstance(): DeviceNotificationListener? = connected

        /// 打开系统的「通知使用权」设置页（**主线程**调用）。
        fun openAccessSettings(context: Context) {
            val intent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(intent)
        }
    }
}
