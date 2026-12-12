package com.ibloc.shadow.assistant

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * **原生 ASR 契约层**的判据 —— 纯 JVM（不碰任何 Android 类型 ⇒ 不需要 Robolectric）。
 *
 * ⚠️ **这一层为什么值得钉**：它是「Dart 那一侧」与「原生这一侧」**唯一的真相源**
 * ⇒ ⇒ 端点、门头、字段、WAV 头、失败归因全在它身上
 * ⇒ ⇒ 改坏了**不会编译红**（字面量改错照样编译通过）
 * ⇒ ⇒ 而后果是**静悄悄**的（404／401／空转写）⇒ ⇒ 所以钉成会红的测试。
 */
class ShadowAsrWireTest {

    // ── WAV 头（44 字节 RIFF）───────────────────────────────

    @Test
    fun wav_header_is_a_real_44_byte_riff() {
        val pcm = ByteArray(320) { (it % 251).toByte() }
        val wav = ShadowAsrWire.pcmToWav(pcm)
        assertEquals(44 + pcm.size, wav.size)
        assertEquals("RIFF", ascii(wav, 0, 4))
        assertEquals("WAVE", ascii(wav, 8, 4))
        assertEquals("fmt ", ascii(wav, 12, 4))
        assertEquals("data", ascii(wav, 36, 4))
        // ⚠️ RIFF 的长度字段是「整个文件 − 8」⇒ ⇒ 36 ＋ 数据长度。
        assertEquals(36 + pcm.size, le32(wav, 4))
        assertEquals(16, le32(wav, 16))
        assertEquals(1, le16(wav, 20))
        assertEquals(1, le16(wav, 22))
        assertEquals(16000, le32(wav, 24))
        assertEquals(16000 * 1 * 16 / 8, le32(wav, 28))
        assertEquals(2, le16(wav, 32))
        assertEquals(16, le16(wav, 34))
        assertEquals(pcm.size, le32(wav, 40))
        assertArrayEquals(pcm, wav.copyOfRange(44, wav.size))
    }

    @Test
    fun wav_header_of_empty_pcm_is_still_44_bytes() {
        val wav = ShadowAsrWire.pcmToWav(ByteArray(0))
        assertEquals(44, wav.size)
        assertEquals(36, le32(wav, 4))
        assertEquals(0, le32(wav, 40))
    }

    // ── 失败归因（**判据靠体里的形状，不靠状态码**）──────────

    @Test
    fun no_engine_registered_is_told_apart_from_a_real_failure() {
        assertEquals(
            ShadowAsrWire.FailureKind.NO_ENGINE_REGISTERED,
            ShadowAsrWire.classifyFailure(
                503,
                "{\"error\":\"NoRegisteredModel: register at least one ASR model\"}",
            ),
        )
        assertEquals(
            ShadowAsrWire.FailureKind.NO_ENGINE_REGISTERED,
            ShadowAsrWire.classifyFailure(503, "register at least one ASR model"),
        )
    }

    @Test
    fun model_not_registered_is_its_own_kind() {
        assertEquals(
            ShadowAsrWire.FailureKind.MODEL_NOT_REGISTERED,
            ShadowAsrWire.classifyFailure(503, "{\"error\":\"ModelNotRegistered: xxx\"}"),
        )
    }

    @Test
    fun everything_else_is_a_real_failure() {
        assertEquals(
            ShadowAsrWire.FailureKind.FAILED,
            ShadowAsrWire.classifyFailure(400, "{\"error\":\"bad request\"}"),
        )
        assertEquals(ShadowAsrWire.FailureKind.FAILED, ShadowAsrWire.classifyFailure(500, ""))
    }

    @Test
    fun no_engine_wins_over_model_not_registered() {
        // ⚠️ **次序**：两个令牌同时出现时判「没引擎」（与 Dart 侧逐字同序）。
        val body = "NoRegisteredModel ModelNotRegistered"
        assertEquals(
            ShadowAsrWire.FailureKind.NO_ENGINE_REGISTERED,
            ShadowAsrWire.classifyFailure(503, body),
        )
    }

    @Test
    fun the_two_config_gaps_get_two_different_sentences() {
        val noEngine = ShadowAsrWire.reasonFor(ShadowAsrWire.FailureKind.NO_ENGINE_REGISTERED, 503)
        val modelNot = ShadowAsrWire.reasonFor(ShadowAsrWire.FailureKind.MODEL_NOT_REGISTERED, 503)
        // ⚠️ **两句话不许同形** —— 「没装引擎」与「那枚没注册」是**两件不同的事**
        // ⇒ ⇒ 说成同一句 ⇒ ⇒ 用户只会去查错的那一头。
        assertTrue("没装引擎那句话里要有「还没装」：" + noEngine, noEngine.contains("还没装"))
        assertTrue("那枚没注册那句话里要有「还没注册」：" + modelNot, modelNot.contains("还没注册"))
        assertTrue("两句话不许一样", noEngine != modelNot)
        assertEquals("转写失败（HTTP 500）", ShadowAsrWire.reasonFor(ShadowAsrWire.FailureKind.FAILED, 500))
    }

    @Test
    fun excerpt_cuts_at_160_and_marks_it() {
        assertEquals("短", ShadowAsrWire.excerpt("短"))
        val out = ShadowAsrWire.excerpt("x".repeat(300))
        assertEquals(161, out.length)
        assertTrue("摘录要标出被截断了：" + out, out.endsWith("…"))
    }

    // ── 工具 ─────────────────────────────────────────────────

    private fun ascii(b: ByteArray, off: Int, len: Int): String =
        String(b, off, len, Charsets.US_ASCII)

    private fun le32(b: ByteArray, off: Int): Int =
        (b[off].toInt() and 0xFF) or
            ((b[off + 1].toInt() and 0xFF) shl 8) or
            ((b[off + 2].toInt() and 0xFF) shl 16) or
            ((b[off + 3].toInt() and 0xFF) shl 24)

    private fun le16(b: ByteArray, off: Int): Int =
        (b[off].toInt() and 0xFF) or ((b[off + 1].toInt() and 0xFF) shl 8)
}