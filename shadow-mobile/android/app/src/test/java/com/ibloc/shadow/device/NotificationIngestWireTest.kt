package com.ibloc.shadow.device

import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * **通知入账契约层**的判据 —— 纯 JVM（不碰任何 Android 类型 ⇒ 不需要 Robolectric）。
 *
 * ⚠️ **这一层为什么值得钉**：它是设备与端脑之间**唯一的字面量来源**
 * ⇒ ⇒ 端点、门头、字段名全在它身上
 * ⇒ ⇒ 改坏**不会编译红**（字面量改错照样编译过）
 * ⇒ ⇒ 而后果是**静默默**的（422 / 401）⇒ ⇒ 所以钉成会红的测试。
 */
class NotificationIngestWireTest {

    @Test
    fun the_endpoint_is_the_ingest_face() {
        assertEquals(
            "/api/telencephalon/notifications/ingest",
            NotificationIngestWire.ENDPOINT_PATH,
        )
    }

    @Test
    fun the_door_headers_are_the_ones_the_brain_answers_to() {
        assertEquals("Content-Type", NotificationIngestWire.HEADER_CONTENT_TYPE)
        assertEquals("application/json", NotificationIngestWire.CONTENT_TYPE_JSON)
        assertEquals("X-Shadow-Key", NotificationIngestWire.HEADER_SHADOW_KEY)
        assertEquals("X-Admin-Token", NotificationIngestWire.HEADER_ADMIN_TOKEN)
    }

    @Test
    fun the_field_names_are_camel_case() {
        assertEquals("package", NotificationIngestWire.FIELD_PACKAGE)
        assertEquals("key", NotificationIngestWire.FIELD_KEY)
        assertEquals("title", NotificationIngestWire.FIELD_TITLE)
        assertEquals("text", NotificationIngestWire.FIELD_TEXT)
        assertEquals("postedAtMs", NotificationIngestWire.FIELD_POSTED_AT_MS)
        assertEquals("appLabel", NotificationIngestWire.FIELD_APP_LABEL)
    }
}
