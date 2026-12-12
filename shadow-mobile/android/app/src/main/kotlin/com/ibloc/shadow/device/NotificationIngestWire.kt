package com.ibloc.shadow.device

/**
 * **通知入账的契约层** —— **纯 Kotlin**（一个 Android 类型都不碰）。
 *
 * ## 为什么要有这一层
 *
 * ⚠️ 端脑那一侧收的是 **camelCase** 的 JSON（serde 那边 `rename_all = "camelCase"`）
 * ⇒ ⇒ 字段名**两边各写一遍** ⇒ ⇒ 改坏**不会编译红**（字面量改错照样编译过）
 * ⇒ ⇒ 后果是端脑回 **422**（字段对不上 ⇒ 请求体解不开）。
 *
 * ⇒ ⇒ 所以：**契约的字面量只在这一层**（纯 Kotlin ⇒ ⇒ plain JVM 单测钉得住它）。
 *
 * ⚠️ **精确身份不在这一层** —— 幂等键（`package ＋ key ＋ 投递毫秒`）由**端脑**
 * 算（海马体那张表按它去重）⇒ ⇒ 这里再抄一份就是**两份真相源**
 * ⇒ ⇒ 迟早漂 ⇒ ⇒ 漂了的后果是「同一格通知入账两次」。
 */
object NotificationIngestWire {

    // ── 端点（端脑那张面）────────────────────────────────────

    /** 入账路由 —— 与端脑 `src/api/notification_ingest.rs` 的那条路由逐字相同。 */
    const val ENDPOINT_PATH = "/api/telencephalon/notifications/ingest"

    /** 请求头名 —— 与端脑那一侧的门头逐字相同。 */
    const val HEADER_CONTENT_TYPE = "Content-Type"
    const val HEADER_SHADOW_KEY = "X-Shadow-Key"
    const val HEADER_ADMIN_TOKEN = "X-Admin-Token"

    /** 请求头值。 */
    const val CONTENT_TYPE_JSON = "application/json"

    // ── 请求体字段名（camelCase，与 serde 的 rename_all 逐字对齐）──

    /** 通知来自哪个应用（包名）。 */
    const val FIELD_PACKAGE = "package"

    /** 系统给的通知键（同一应用内唯一）。 */
    const val FIELD_KEY = "key"

    /** 标题。 */
    const val FIELD_TITLE = "title"

    /** 正文。 */
    const val FIELD_TEXT = "text"

    /** 投递时刻（**毫秒**）—— 精确身份的一半。 */
    const val FIELD_POSTED_AT_MS = "postedAtMs"

    /** 应用显示名（可省）。 */
    const val FIELD_APP_LABEL = "appLabel"
}
