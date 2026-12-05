package com.ibloc.shadow

import com.ibloc.shadow.intent.IntentActionSpec
import com.ibloc.shadow.intent.IntentActionSpecException
import com.ibloc.shadow.intent.IntentActionSpecs
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

/**
 * **Intent 快捷路径的映射表** —— 纯 JVM 单测（不碰 Android 对象）。
 *
 * ⚠️ **为什么这一格能测**：映射表那一层（[IntentActionSpecs]）刻意**不引**
 * 任何 Android 类 ⇒ ⇒ unit test 里读到的就是**它自己写的那些字面量**
 * ⇒ ⇒ 「动作 → 意图」这条线**钉得住**。
 *
 * ⚠️ **为什么必须钉住**：写错了 = 用户说「新建日程」结果打开的是**别的 app**
 * ⇒ ⇒ 那不是「不优雅」，是**做错了事还说自己做成了**。
 */
class IntentActionSpecTest {

    // ── 发邮件 ─────────────────────────────────────────────────

    @Test
    fun sendEmail_buildsSendToIntentWithMailtoData() {
        val spec = IntentActionSpecs.build(
            IntentActionSpecs.ACTION_SEND_EMAIL,
            mapOf(
                "to" to "someone@example.com",
                "subject" to "Hi",
                "body" to "there",
            ),
        )
        assertEquals("android.intent.action.SENDTO", spec.action)
        assertEquals("mailto:someone@example.com", spec.data)
        assertEquals("Hi", spec.extras["android.intent.extra.SUBJECT"])
        assertEquals("there", spec.extras["android.intent.extra.TEXT"])
    }

    @Test
    fun sendEmail_withoutTo_failsLoudly() {
        try {
            IntentActionSpecs.build(IntentActionSpecs.ACTION_SEND_EMAIL, mapOf("subject" to "Hi"))
            fail("expected an IntentActionSpecException")
        } catch (e: IntentActionSpecException) {
            assertEquals("bad_args", e.code)
            assertTrue(e.message!!.contains("to"))
        }
    }

    // ── 新建联系人 ─────────────────────────────────────────────

    @Test
    fun createContact_buildsInsertIntentOnContactsProvider() {
        val spec = IntentActionSpecs.build(
            IntentActionSpecs.ACTION_CREATE_CONTACT,
            mapOf("name" to "Zhang San", "phone" to "123", "email" to "z@example.com"),
        )
        assertEquals("android.intent.action.INSERT", spec.action)
        assertEquals("content://com.android.contacts", spec.data)
        assertEquals("Zhang San", spec.extras["name"])
        assertEquals("123", spec.extras["phone"])
        assertEquals("z@example.com", spec.extras["email"])
    }

    @Test
    fun createContact_withoutName_failsLoudly() {
        try {
            IntentActionSpecs.build(IntentActionSpecs.ACTION_CREATE_CONTACT, mapOf("phone" to "123"))
            fail("expected an IntentActionSpecException")
        } catch (e: IntentActionSpecException) {
            assertEquals("bad_args", e.code)
        }
    }

    // ── 新建日历事件 ───────────────────────────────────────────

    @Test
    fun createCalendarEvent_buildsInsertIntentOnCalendarProvider() {
        val spec = IntentActionSpecs.build(
            IntentActionSpecs.ACTION_CREATE_CALENDAR_EVENT,
            mapOf(
                "title" to "Standup",
                "start_ms" to 1_700_000_000_000L,
                "location" to "Room 3",
            ),
        )
        assertEquals("android.intent.action.INSERT", spec.action)
        assertEquals("content://com.android.calendar/table/events", spec.data)
        assertEquals("Standup", spec.extras["title"])
        assertEquals(1_700_000_000_000L, spec.extras["beginTime"])
        // ⚠️ 缺省结束时间 = 开始 + 1 小时（**类型必须是 Long**，不是字符串）。
        assertEquals(1_700_000_000_000L + 3_600_000L, spec.extras["endTime"])
        assertEquals("Room 3", spec.extras["eventLocation"])
    }

    @Test
    fun createCalendarEvent_withExplicitEnd_usesIt() {
        val spec = IntentActionSpecs.build(
            IntentActionSpecs.ACTION_CREATE_CALENDAR_EVENT,
            mapOf(
                "title" to "Standup",
                "start_ms" to 1_700_000_000_000L,
                "end_ms" to 1_700_000_900_000L,
            ),
        )
        assertEquals(1_700_000_900_000L, spec.extras["endTime"])
    }

    @Test
    fun createCalendarEvent_withBadStart_failsLoudly() {
        try {
            IntentActionSpecs.build(
                IntentActionSpecs.ACTION_CREATE_CALENDAR_EVENT,
                mapOf("title" to "Standup", "start_ms" to "not-a-number"),
            )
            fail("expected an IntentActionSpecException")
        } catch (e: IntentActionSpecException) {
            assertEquals("bad_args", e.code)
        }
    }

    @Test
    fun createCalendarEvent_withoutTitle_failsLoudly() {
        try {
            IntentActionSpecs.build(
                IntentActionSpecs.ACTION_CREATE_CALENDAR_EVENT,
                mapOf("start_ms" to 1_700_000_000_000L),
            )
            fail("expected an IntentActionSpecException")
        } catch (e: IntentActionSpecException) {
            assertEquals("bad_args", e.code)
        }
    }

    // ── 地图 ───────────────────────────────────────────────────

    @Test
    fun showOnMap_buildsGeoViewIntent() {
        val spec = IntentActionSpecs.build(
            IntentActionSpecs.ACTION_SHOW_ON_MAP,
            mapOf("query" to "Tiananmen Square"),
        )
        assertEquals("android.intent.action.VIEW", spec.action)
        assertEquals("geo:0,0?q=Tiananmen%20Square", spec.data)
    }

    @Test
    fun showOnMap_withLabel_appendsIt() {
        val spec = IntentActionSpecs.build(
            IntentActionSpecs.ACTION_SHOW_ON_MAP,
            mapOf("query" to "coffee", "label" to "Best coffee"),
        )
        assertEquals("geo:0,0?q=coffee&label=Best%20coffee", spec.data)
    }

    @Test
    fun showOnMap_withoutQuery_failsLoudly() {
        try {
            IntentActionSpecs.build(IntentActionSpecs.ACTION_SHOW_ON_MAP, mapOf("label" to "x"))
            fail("expected an IntentActionSpecException")
        } catch (e: IntentActionSpecException) {
            assertEquals("bad_args", e.code)
        }
    }

    // ── Wi-Fi 设置 ─────────────────────────────────────────────

    @Test
    fun openWifiSettings_buildsSettingsIntentWithoutData() {
        val spec = IntentActionSpecs.build(IntentActionSpecs.ACTION_OPEN_WIFI_SETTINGS, emptyMap())
        assertEquals("android.settings.WIFI_SETTINGS", spec.action)
        assertNull(spec.data)
        assertTrue(spec.extras.isEmpty())
    }

    // ── 未知动作 ───────────────────────────────────────────────

    @Test
    fun unknownAction_failsLoudly_andNeverGuesses() {
        try {
            IntentActionSpecs.build("turn_on_flashlight", emptyMap())
            fail("expected an IntentActionSpecException")
        } catch (e: IntentActionSpecException) {
            assertEquals("unknown_action", e.code)
        }
    }

    // ── 编码 ───────────────────────────────────────────────────

    @Test
    fun percentEncode_keepsUnreservedAndAt_sign() {
        assertEquals("a-b_c.d~e@x.com", IntentActionSpecs.percentEncode("a-b_c.d~e@x.com"))
    }

    @Test
    fun percentEncode_encodesSpaceAndNonAscii() {
        assertEquals("a%20b", IntentActionSpecs.percentEncode("a b"))
        assertEquals("%E5%8C%97%E4%BA%AC", IntentActionSpecs.percentEncode("北京"))
    }

    // ── 词表 ───────────────────────────────────────────────────

    @Test
    fun actionList_isExactlyTheFiveSupportedOnes() {
        // ⚠️ **防空绿**：动作表为空 ⇒ 上面的用例全红 ⇒ 这里先钉住「恰好五个」。
        assertEquals(5, IntentActionSpecs.ACTIONS.size)
        assertTrue(IntentActionSpecs.ACTIONS.contains(IntentActionSpecs.ACTION_SEND_EMAIL))
        assertTrue(IntentActionSpecs.ACTIONS.contains(IntentActionSpecs.ACTION_CREATE_CONTACT))
        assertTrue(
            IntentActionSpecs.ACTIONS.contains(IntentActionSpecs.ACTION_CREATE_CALENDAR_EVENT)
        )
        assertTrue(IntentActionSpecs.ACTIONS.contains(IntentActionSpecs.ACTION_SHOW_ON_MAP))
        assertTrue(
            IntentActionSpecs.ACTIONS.contains(IntentActionSpecs.ACTION_OPEN_WIFI_SETTINGS)
        )
    }

    @Test
    fun everyListedAction_buildsSomething() {
        // ⚠️ **每个登记在册的动作都要能建出规格** ⇒ ⇒ 防止「登记了但没实现」。
        for (action in IntentActionSpecs.ACTIONS) {
            val params = when (action) {
                IntentActionSpecs.ACTION_SEND_EMAIL -> mapOf("to" to "a@b.com")
                IntentActionSpecs.ACTION_CREATE_CONTACT -> mapOf("name" to "n")
                IntentActionSpecs.ACTION_CREATE_CALENDAR_EVENT ->
                    mapOf("title" to "t", "start_ms" to 1_700_000_000_000L)
                IntentActionSpecs.ACTION_SHOW_ON_MAP -> mapOf("query" to "q")
                else -> emptyMap()
            }
            val spec: IntentActionSpec = IntentActionSpecs.build(action, params)
            assertTrue("action ${action} must carry an android action", spec.action.isNotEmpty())
        }
    }
}
