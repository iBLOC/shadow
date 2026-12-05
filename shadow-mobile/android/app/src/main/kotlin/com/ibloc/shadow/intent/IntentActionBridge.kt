package com.ibloc.shadow.intent

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel

/**
 * **一次 Intent 动作的规格** —— 纯数据（**不含任何 Android 对象**）。
 *
 * ## 为什么规格与执行要分成两层
 *
 * ⚠️ **因为 plain JVM 单测碰不到 Android 对象**：
 * - `Intent` / `Uri` / `ContactsContract` 这些在 unit test 里要么抛
 *   「not mocked」，要么是 null ⇒ ⇒ 于是「动作 → 意图」这张映射表
 *   **测不到** ⇒ ⇒ 而这张表**就是这一层的全部业务**（写错了 = 点了
 *   「新建日程」却打开了别的 app）。
 * ⇒ ⇒ 所以把它拆成两半：
 * - [IntentActionSpec] ＋ [IntentActionSpecs] ⇒ **纯 Kotlin**（只出字符串与数字）
 *   ⇒ ⇒ JVM 单测直接钉住；
 * - [IntentActionBridge.buildIntent] ⇒ **只做 Android 那一层**（把规格变成
 *   `Intent`）⇒ ⇒ 薄到没有分支可测。
 *
 * ⚠️ **动作 wire 名与 Dart 侧逐字对齐**（`intent_ops.dart` 的
 * `IntentActions`）⇒ ⇒ 有道闸钉着
 * （`scripts/check-mobile-intent-contract.mjs`）
 * ⇒ ⇒ 谁改了一边没改另一边 ⇒ ⇒ 闸红 ⇒ ⇒ 不会静悄悄漂移。
 */
data class IntentActionSpec(
    /** Android 的 action（字面量，与 `Intent.ACTION_*` 逐字相同）。 */
    val action: String,
    /** 数据的 URI（`mailto:` / `geo:` / `content://…`）；null ⇒ 不带。 */
    val data: String?,
    /** 额外的键值（**类型敏感**：毫秒时间戳是 Long，不是字符串）。 */
    val extras: Map<String, Any>,
)

/**
 * 规格**建不出来**时的那一格 —— 错在哪、说什么，都带着。
 *
 * ⚠️ **为什么要有自己的异常类型**：`bad_args`（模型给错了参数）与
 * `unknown_action`（动作名不认识）是**两种错** ⇒ ⇒ 模型的下一步动作
 * 不一样（前者改参数，后者改工具名）⇒ ⇒ 混成一句 = 「重试吧」= 无效回合。
 */
class IntentActionSpecException(
    /** 错误码（与 Dart 侧逐字对齐）。 */
    val code: String,
    message: String,
) : Exception(message)

/**
 * **动作 → 意图** 的映射表 —— 这一层的全部业务，纯函数。
 *
 * ## 这一族动作是什么（对标 Google AI Edge Gallery 的 "Mobile Actions"）
 *
 * **不是** UI 级手机操控（那是 `mobile_use` 那条无障碍腿），**而是**
 * 「把一件确定的事**交给系统或第三方 app 去做**」⇒ ⇒ 落点是 Android 的
 * **公开 Intent** ⇒ ⇒ **不需要无障碍服务**。
 *
 * ⚠️ **代价要说清楚**：交给 app 之后，**用户还得在那个 app 里自己确认**
 * （发邮件要按「发送」、建联系人要按「保存」）⇒ ⇒ 所以这一族的结果
 * 只能说「**已转交**」，**不能说**「已发送 / 已保存」。
 *
 * ## 为什么这一族**一个系统权限都不要**
 *
 * 首批这五个动作用的都是「**插入型 / 打开型**」Intent
 * （`ContactsContract.Intents.Insert` / `Intent.ACTION_INSERT` /
 * `Intent.ACTION_SENDTO` / `Intent.ACTION_VIEW` / `Settings.ACTION_WIFI_SETTINGS`）
 * ⇒ ⇒ **写入由目标 app 自己完成**（它在系统里本来就有那份权限）
 * ⇒ ⇒ 于是**我们这一侧不需要 WRITE_CONTACTS / WRITE_CALENDAR / SEND_SMS**
 * ⇒ ⇒ 「开箱即用、无需额外授权」这件事才成立。
 *
 * ⚠️ **手电筒为什么不在首批**：`CameraManager.setTorchMode` 要
 * **CAMERA** 运行时权限 ⇒ ⇒ 放进来就会让这一族「不要权限」这句话
 * **变成假话** ⇒ ⇒ 另立一档（或者另立一个动作 + 一条权限）再说。
 */
object IntentActionSpecs {

    /** 动作 wire 名（**与 Dart 侧逐字对齐**）。 */
    const val ACTION_SEND_EMAIL = "send_email"
    const val ACTION_CREATE_CONTACT = "create_contact"
    const val ACTION_CREATE_CALENDAR_EVENT = "create_calendar_event"
    const val ACTION_SHOW_ON_MAP = "show_on_map"
    const val ACTION_OPEN_WIFI_SETTINGS = "open_wifi_settings"

    /** 这一族认识的动作（全集）—— 未知动作 ⇒ **明确失败**，绝不挑一个默认值。 */
    val ACTIONS: List<String> = listOf(
        ACTION_SEND_EMAIL,
        ACTION_CREATE_CONTACT,
        ACTION_CREATE_CALENDAR_EVENT,
        ACTION_SHOW_ON_MAP,
        ACTION_OPEN_WIFI_SETTINGS,
    )

    // ── Android 的 action 字面量 ────────────────────────────────
    //
    // ⚠️ **为什么写字面量而不是直接引 `Intent.ACTION_SENDTO`**：
    // Kotlin 对 Java 的 `static final String` 常量**不保证**在字节码里内联
    // ⇒ ⇒ unit test 里读到的是 mockable android.jar 的 **null**
    // ⇒ ⇒ 映射表在单测里就是一张**全 null 的表** ⇒ ⇒ 钉不住。
    // ⇒ ⇒ 这里写**逐字相同的字面量**，并在下面标出它镜像的是哪个常量。
    //
    // ⚠️ **这些字面量必须与 Android 常量逐字相同** —— 对齐由
    // `scripts/check-mobile-intent-contract.mjs` 与 Kotlin 单测**双向**钉住。
    private const val ANDROID_ACTION_SENDTO = "android.intent.action.SENDTO" // Intent.ACTION_SENDTO
    private const val ANDROID_ACTION_INSERT = "android.intent.action.INSERT" // Intent.ACTION_INSERT / ContactsContract.Intents.Insert.ACTION
    private const val ANDROID_ACTION_VIEW = "android.intent.action.VIEW" // Intent.ACTION_VIEW
    private const val ANDROID_SETTINGS_WIFI = "android.settings.WIFI_SETTINGS" // Settings.ACTION_WIFI_SETTINGS

    // ── Intent extra 的键（Android 常量镜像）────────────────────
    private const val EXTRA_SUBJECT = "android.intent.extra.SUBJECT" // Intent.EXTRA_SUBJECT
    private const val EXTRA_TEXT = "android.intent.extra.TEXT" // Intent.EXTRA_TEXT
    private const val CONTACT_KEY_NAME = "name" // ContactsContract.Intents.Insert.NAME
    private const val CONTACT_KEY_PHONE = "phone" // ContactsContract.Intents.Insert.PHONE
    private const val CONTACT_KEY_EMAIL = "email" // ContactsContract.Intents.Insert.EMAIL
    private const val EVENT_KEY_TITLE = "title" // CalendarContract.Events.TITLE
    private const val EVENT_KEY_BEGIN = "beginTime" // CalendarContract.Events.BEGIN_TIME
    private const val EVENT_KEY_END = "endTime" // CalendarContract.Events.END_TIME
    private const val EVENT_KEY_LOCATION = "eventLocation" // CalendarContract.Events.EVENT_LOCATION
    private const val EVENT_KEY_DESCRIPTION = "description" // CalendarContract.Events.DESCRIPTION

    // ── 目标 content URI（Android 常量镜像）─────────────────────
    //
    // ⚠️ `ContactsContract.Intents.Insert.CONTENT_URI` = "content://com.android.contacts"
    // ⚠️ `CalendarContract.Events.CONTENT_URI` = "content://com.android.calendar/table/events"
    // ⚠️ 这两个是 **Uri 对象**（不是编译期常量）⇒ ⇒ 在 unit test 里读到 null
    // ⇒ ⇒ 所以写**逐字相同的字面量**（与上面同一个理由）。
    private const val CONTACTS_CONTENT_URI = "content://com.android.contacts"
    private const val CALENDAR_CONTENT_URI = "content://com.android.calendar/table/events"

    /**
     * 按动作名与参数建出规格。
     *
     * @throws IntentActionSpecException 参数不合法 / 动作不认识（**不猜**）。
     */
    fun build(action: String, params: Map<String, Any?>): IntentActionSpec {
        val trimmed = action.trim()
        return when (trimmed) {
            ACTION_SEND_EMAIL -> sendEmail(params)
            ACTION_CREATE_CONTACT -> createContact(params)
            ACTION_CREATE_CALENDAR_EVENT -> createCalendarEvent(params)
            ACTION_SHOW_ON_MAP -> showOnMap(params)
            ACTION_OPEN_WIFI_SETTINGS -> openWifiSettings(params)
            else -> throw IntentActionSpecException(
                "unknown_action",
                "unknown intent action \"$trimmed\" — expected one of: ${ACTIONS.joinToString(", ")}",
            )
        }
    }

    // ── 发邮件草稿 ─────────────────────────────────────────────
    private fun sendEmail(params: Map<String, Any?>): IntentActionSpec {
        val to = requireText(params["to"], ACTION_SEND_EMAIL, "to")
        val extras = LinkedHashMap<String, Any>()
        putText(extras, EXTRA_SUBJECT, params["subject"])
        putText(extras, EXTRA_TEXT, params["body"])
        // ⚠️ **SENDTO + mailto:**（不是 ACTION_SEND）⇒ ⇒ 直达「邮件 app」
        // ⇒ ⇒ 不弹系统的分享选择器 ⇒ ⇒ 模型要的是「写封邮件」不是「分享点什么」。
        return IntentActionSpec(
            action = ANDROID_ACTION_SENDTO,
            data = "mailto:" + percentEncode(to),
            extras = extras,
        )
    }

    // ── 新建联系人 ─────────────────────────────────────────────
    private fun createContact(params: Map<String, Any?>): IntentActionSpec {
        val name = requireText(params["name"], ACTION_CREATE_CONTACT, "name")
        val extras = LinkedHashMap<String, Any>()
        extras[CONTACT_KEY_NAME] = name
        putText(extras, CONTACT_KEY_PHONE, params["phone"])
        putText(extras, CONTACT_KEY_EMAIL, params["email"])
        // ⚠️ **INSERT + contacts content URI** ⇒ ⇒ 通讯录 app 自己开「新建联系人」
        // ⇒ ⇒ **我们这一侧不需要 WRITE_CONTACTS**（写入是它做的）。
        return IntentActionSpec(
            action = ANDROID_ACTION_INSERT,
            data = CONTACTS_CONTENT_URI,
            extras = extras,
        )
    }

    // ── 新建日历事件 ───────────────────────────────────────────
    private fun createCalendarEvent(params: Map<String, Any?>): IntentActionSpec {
        val title = requireText(params["title"], ACTION_CREATE_CALENDAR_EVENT, "title")
        val begin = requireEpochMillis(params["start_ms"], ACTION_CREATE_CALENDAR_EVENT, "start_ms")
        val extras = LinkedHashMap<String, Any>()
        extras[EVENT_KEY_TITLE] = title
        extras[EVENT_KEY_BEGIN] = begin
        // ⚠️ **结束时间缺省 = 开始 + 1 小时** ⇒ ⇒ 与日历 app 自己的默认一致
        // ⇒ ⇒ 用户在那个 app 里看得见一个**说得通**的区间，而不是空的。
        val end = optionalEpochMillis(params["end_ms"]) ?: (begin + DEFAULT_EVENT_DURATION_MS)
        extras[EVENT_KEY_END] = end
        putText(extras, EVENT_KEY_LOCATION, params["location"])
        putText(extras, EVENT_KEY_DESCRIPTION, params["description"])
        // ⚠️ **INSERT + calendar content URI** ⇒ ⇒ 日历 app 自己开「新建事件」
        // ⇒ ⇒ **我们这一侧不需要 WRITE_CALENDAR**。
        return IntentActionSpec(
            action = ANDROID_ACTION_INSERT,
            data = CALENDAR_CONTENT_URI,
            extras = extras,
        )
    }

    // ── 在地图上找地方 ─────────────────────────────────────────
    private fun showOnMap(params: Map<String, Any?>): IntentActionSpec {
        val query = requireText(params["query"], ACTION_SHOW_ON_MAP, "query")
        val builder = StringBuilder("geo:0,0?q=").append(percentEncode(query))
        val label = (params["label"] as? String)?.trim()
        if (!label.isNullOrEmpty()) {
            builder.append("&label=").append(percentEncode(label))
        }
        return IntentActionSpec(
            action = ANDROID_ACTION_VIEW,
            data = builder.toString(),
            extras = emptyMap(),
        )
    }

    // ── 打开 Wi-Fi 设置 ─────────────────────────────────────────
    private fun openWifiSettings(params: Map<String, Any?>): IntentActionSpec {
        return IntentActionSpec(
            action = ANDROID_SETTINGS_WIFI,
            data = null,
            extras = emptyMap(),
        )
    }

    // ── 参数取值的几件小工具 ───────────────────────────────────
    private const val DEFAULT_EVENT_DURATION_MS = 60L * 60L * 1000L

    /** 必填的文本参数 —— 缺了 / 空串 ⇒ **明确失败**（不猜、不静悄悄丢掉）。 */
    private fun requireText(
        raw: Any?,
        action: String,
        key: String,
    ): String {
        val text = raw?.toString()?.trim() ?: ""
        if (text.isEmpty()) {
            throw IntentActionSpecException(
                "bad_args",
                "\"$action\" needs a non-empty \"$key\"",
            )
        }
        return text
    }

    /** 必填的毫秒时间戳 —— **要数字**（模型偶尔传字符串 ⇒ 也收，但必须是数字）。 */
    private fun requireEpochMillis(
        raw: Any?,
        action: String,
        key: String,
    ): Long {
        val value = when (raw) {
            is Long -> raw
            is Int -> raw.toLong()
            is Number -> raw.toLong()
            is String -> raw.trim().toLongOrNull()
            else -> null
        } ?: throw IntentActionSpecException(
            "bad_args",
            "\"$action\" needs \"$key\" as epoch milliseconds",
        )
        if (value <= 0L) {
            throw IntentActionSpecException(
                "bad_args",
                "\"$action\" needs \"$key\" as a positive epoch-millisecond timestamp",
            )
        }
        return value
    }

    /** 可选的毫秒时间戳。 */
    private fun optionalEpochMillis(raw: Any?): Long? {
        if (raw == null) return null
        return when (raw) {
            is Long -> raw
            is Int -> raw.toLong()
            is Number -> raw.toLong()
            is String -> raw.trim().toLongOrNull()
            else -> null
        }
    }

    /** 可选的文本参数 —— 空串**不写进 extras**（少一个空字段，好过多个空字段）。 */
    private fun putText(extras: MutableMap<String, Any>, key: String, raw: Any?) {
        val text = raw?.toString()?.trim() ?: ""
        if (text.isNotEmpty()) extras[key] = text
    }

    /**
     * 百分号编码 —— **纯 Kotlin**（不引 `android.net.Uri`，那玩意儿在
     * unit test 里是 null）。
     *
     * ⚠️ 保留 `@`（邮件地址里它有含义）⇒ ⇒ 其余非「未保留字符」一律编码。
     */
    internal fun percentEncode(raw: String): String {
        val out = StringBuilder(raw.length)
        for (ch in raw) {
            val keep = ch in 'A'..'Z' || ch in 'a'..'z' || ch in '0'..'9' ||
                ch == '-' || ch == '_' || ch == '.' || ch == '~' || ch == '@'
            if (keep) {
                out.append(ch)
            } else {
                for (byte in ch.toString().toByteArray(Charsets.UTF_8)) {
                    out.append('%')
                    out.append(HEX[(byte.toInt() shr 4) and 0x0F])
                    out.append(HEX[byte.toInt() and 0x0F])
                }
            }
        }
        return out.toString()
    }

    private const val HEX = "0123456789ABCDEF"
}

/**
 * **Intent 快捷路径** —— 桥（把 Dart 的请求变成 Android 的 Intent）。
 *
 * ## 这一族与「手机操作」（`mobile_use`）是**两件事**
 *
 * - `mobile_use` ⇒ **无障碍服务** ⇒ 能点屏幕上的**具体控件** ⇒ 风险面高；
 * - 这一族 ⇒ **公开 Intent** ⇒ **不需要无障碍** ⇒ 只能「把一件确定的事
 *   交给系统/第三方 app」⇒ ⇒ 落点有限但**开箱即用**。
 *
 * ⇒ ⇒ 两族各有各的能力档与授权（见 `Capability.intentAction`）。
 *
 * ## 失败为什么必须**响亮**
 *
 * ⚠️ 目标 app 没装（`ActivityNotFoundException`）⇒ ⇒ 回
 * `no_activity` ⇒ ⇒ **绝不能**静悄悄成功 ⇒ ⇒ 那会让模型以为「邮件发出去了」。
 */
class IntentActionBridge(private val context: Context) {

    /** 通道入口 —— 接线方（MainActivity）把 handler 指到这里。 */
    fun handle(call: MethodCall, result: MethodChannel.Result) {
        when (call.method) {
            "performAction" -> performAction(call, result)
            else -> result.notImplemented()
        }
    }

    private fun performAction(call: MethodCall, result: MethodChannel.Result) {
        val action = (call.argument<String>("action") ?: "").trim()
        @Suppress("UNCHECKED_CAST")
        val params = call.argument<Map<String, Any?>>("params") ?: emptyMap()
        val spec = try {
            IntentActionSpecs.build(action, params)
        } catch (e: IntentActionSpecException) {
            result.error(e.code, e.message, null)
            return
        }
        try {
            context.startActivity(buildIntent(spec))
        } catch (e: ActivityNotFoundException) {
            // ⚠️ **目标 app 没装** ⇒ ⇒ 这是最常见的一种失败 ⇒ ⇒ 必须说清
            // ⇒ ⇒ 模型才知道「换一个 app / 告诉用户装一个」。
            result.error(
                "no_activity",
                "no app on this phone can handle the \"$action\" action",
                null,
            )
            return
        } catch (e: Exception) {
            result.error("start_failed", e.message ?: "cannot start the \"$action\" action", null)
            return
        }
        // ⚠️ **只说「已转交」** ⇒ ⇒ 说「已发送 / 已保存」是**撒谎**
        // ⇒ ⇒ 用户还得在目标 app 里自己按确认。
        result.success(mapOf("ok" to true, "action" to action))
    }

    /**
     * 规格 → Android 的 `Intent`（**薄到没有分支** ⇒ ⇒ 没有可漏测的逻辑）。
     */
    private fun buildIntent(spec: IntentActionSpec): Intent {
        val intent = Intent(spec.action)
        if (spec.data != null) intent.data = Uri.parse(spec.data)
        for ((key, value) in spec.extras) {
            when (value) {
                is Long -> intent.putExtra(key, value)
                is Int -> intent.putExtra(key, value)
                is Boolean -> intent.putExtra(key, value)
                else -> intent.putExtra(key, value.toString())
            }
        }
        // ⚠️ **必须带 NEW_TASK** —— 这个桥拿的是 `applicationContext`
        // ⇒ ⇒ 从非 Activity 的 context 启 Activity 必须带这个 flag
        // ⇒ ⇒ 不带就是「Calling startActivity() from outside of an Activity
        // context requires the FLAG_ACTIVITY_NEW_TASK flag」的崩溃。
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return intent
    }
}
