package com.ibloc.shadow.lan

import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Locale
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * 配对凭据的**签名字符串** —— 契约 §3.5 的**逐字节**实现（移动端唯一一份）。
 *
 * ## 九段、LF 连接、末尾不加 LF
 *
 * ```text
 * v1
 * {METHOD}
 * {canonical_path}
 * {canonical_query}
 * {body_sha256_hex}
 * {timestamp_dec}
 * {nonce_hex32}
 * {pair_id}
 * {peer_device_id}
 * ```
 *
 * ## 三条钉死的细节（契约 §3.5）
 *
 * ❶ **HMAC 的 key 是 pair_secret 的 32 字节原始值**（先 hex 解码）⇒ ⇒
 *    两端对「用字符串当 key」的理解必须一致 ⇒ ⇒ **规范：hex 解码后作 key**。
 * ❷ **body 的 SHA-256 覆盖原始字节**（压缩前的 body）⇒ ⇒ 空体用契约给的那枚常量。
 * ❸ **query 必须进签名** ⇒ ⇒ 否则「改 query 不改 body」就能绕过。
 *
 * ## ⚠️ 为什么这一份住在 Kotlin（而不是 Dart）
 *
 * 契约 §6.1 说「签名字符串构造住在大脑仓 credential.rs，两端都调它 ⇒ ⇒ 一处实现」。
 * 移动端**调不到**那份 Rust（端脑的 JNI 入口里没有共享面那一格 ⇒ ⇒ 改大脑仓
 * 不在本刀授权内）⇒ ⇒ 移动端必须**自己**有一份 ⇒ ⇒ 于是这一份就是**移动端的
 * 唯一一份**（Dart 侧不重复实现签名）⇒ ⇒ 缺口已登记在交付报告里。
 *
 * ## ⚠️ 密钥不许进日志（契约 §8 E12）
 *
 * 本文件只提供**计算**能力，不打印任何密钥／签名／票据全文。
 */
object LanSharedSigner {

    /** 协议版本字面量（契约 §3.5 第一段）。 */
    const val SIGNING_VERSION = "v1"

    /** 对端设备标识（自称，但验签之后要与授权表逐字相等）。 */
    const val HEADER_DEVICE_ID = "x-shadow-device-id"

    /** 指哪一把密钥。 */
    const val HEADER_PAIR_ID = "x-shadow-pair-id"

    /** 时间窗判定用的 Unix 秒（10 位十进制）。 */
    const val HEADER_TIMESTAMP = "x-shadow-timestamp"

    /** 防重放用的 nonce（32 位小写十六进制）。 */
    const val HEADER_NONCE = "x-shadow-nonce"

    /** HMAC-SHA256 签名（64 位小写十六进制）。 */
    const val HEADER_PAIR_SIG = "x-shadow-pair-sig"

    /** 时间窗：|now - timestamp| <= 120 秒（契约 §3.6）。 */
    const val TIMESTAMP_WINDOW_SECONDS = 120L

    /** 空体的 SHA-256（契约 §3.5 给的那枚常量）。 */
    const val EMPTY_BODY_SHA256 =
        "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"

    /** nonce 的字节数（16 字节 ⇒ 32 位小写十六进制；契约 §3.4）。 */
    const val NONCE_BYTES = 16

    /** nonce 的十六进制长度（32 位 ＝ 16 字节）。 */
    const val NONCE_HEX_LENGTH = 32

    /** 配对密钥的十六进制长度（64 位 = 32 字节）。 */
    const val SECRET_HEX_LENGTH = 64

    /**
     * **时间窗判定**（契约 §3.6）—— `|now - timestamp| <= 120 秒`。
     *
     * ⚠️ **窗口的判定权在验证方**（大脑仓 `credential.rs` 的 `within_window`）⇒ ⇒
     *    移动端这一侧**不判对端的窗口** ⇒ ⇒ 这一格判的是「**我们自己签出去的
     *    那个时间戳**是不是还新鲜」⇒ ⇒ 设备时钟跳变、或请求在队列里放了太久时，
     *    **本地就说真话**（不签、不发），而不是发出去换一个远端 403。
     */
    fun isWithinWindow(timestampSec: Long, nowSec: Long): Boolean {
        val skew = if (nowSec >= timestampSec) nowSec - timestampSec else timestampSec - nowSec
        return skew <= TIMESTAMP_WINDOW_SECONDS
    }

    /** 段与段之间的分隔符（LF = 0x0A）。 */
    private const val LF = "\n"

    /** RFC 3986 的 unreserved 集合（百分号编码时原样保留）。 */
    private const val UNRESERVED =
        "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~"

    private val random = SecureRandom()

    /**
     * 一枚新 nonce（16 字节 ⇒ 32 位小写十六进制）。
     *
     * ⚠️ **长度是断言出来的，不是「约定」** —— 字节数走 `NONCE_BYTES` 那枚常量，
     * 长度走 `NONCE_HEX_LENGTH` ⇒ ⇒ 哪一头被改短，**这里当场就炸**
     * （对端那侧也会以 401／403 拒签 ⇒ ⇒ 两头都看得见）。
     */
    fun newNonce(): String {
        val hex = randomBytes(NONCE_BYTES).toHex()
        require(hex.length == NONCE_HEX_LENGTH) { "nonce 长度不对" }
        return hex
    }

    /** 一枚新配对密钥（32 字节 ⇒ 64 位小写十六进制）。 */
    fun newSecret(): String = randomBytes(32).toHex()

    private fun randomBytes(count: Int): ByteArray =
        ByteArray(count).also { random.nextBytes(it) }

    /** 请求体字节的 SHA-256（小写十六进制 64 位）。 */
    fun bodySha256(body: ByteArray): String {
        if (body.isEmpty()) return EMPTY_BODY_SHA256
        return MessageDigest.getInstance("SHA-256").digest(body).toHex()
    }

    /**
     * canonical_query —— 键按 **UTF-8 字节升序**排序，值与键按 RFC 3986 百分号
     * 编码（**十六进制字母大写**），形状 `k=v&k2=v2`；**无 query ⇒ 空串**。
     */
    fun canonicalQuery(query: Map<String, List<String>>): String {
        if (query.isEmpty()) return ""
        val keys = query.keys.sortedWith { a, b -> compareUtf8(a, b) }
        val parts = ArrayList<String>()
        for (key in keys) {
            for (value in query[key].orEmpty()) {
                parts.add(percentEncode(key) + "=" + percentEncode(value))
            }
        }
        return parts.joinToString("&")
    }

    /** 两个字符串按 UTF-8 字节序比较（不是按 UTF-16 码元）。 */
    private fun compareUtf8(a: String, b: String): Int {
        val left = a.toByteArray(Charsets.UTF_8)
        val right = b.toByteArray(Charsets.UTF_8)
        val limit = minOf(left.size, right.size)
        for (index in 0 until limit) {
            val diff = (left[index].toInt() and 0xFF) - (right[index].toInt() and 0xFF)
            if (diff != 0) return diff
        }
        return left.size - right.size
    }

    /** RFC 3986 百分号编码（**十六进制字母大写**）。 */
    fun percentEncode(value: String): String {
        val out = StringBuilder()
        for (byte in value.toByteArray(Charsets.UTF_8)) {
            val code = byte.toInt() and 0xFF
            val ch = code.toChar()
            if (UNRESERVED.indexOf(ch) >= 0) {
                out.append(ch)
            } else {
                out.append('%')
                out.append(String.format(Locale.US, "%02X", code))
            }
        }
        return out.toString()
    }

    /**
     * 签名字符串 —— 九段、LF 连接、**末尾不加 LF**（契约 §3.5）。
     */
    fun canonicalString(
        method: String,
        path: String,
        query: String,
        bodySha256: String,
        timestamp: Long,
        nonce: String,
        pairId: String,
        peerDeviceId: String,
    ): String {
        return listOf(
            SIGNING_VERSION,
            method.uppercase(Locale.US),
            path,
            query,
            bodySha256,
            timestamp.toString(),
            nonce,
            pairId,
            peerDeviceId,
        ).joinToString(LF)
    }

    /**
     * HMAC-SHA256 签名 —— **key 用 pair_secret 的 32 字节原始值**（hex 解码后）。
     */
    fun sign(secretHex: String, canonical: String): String {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(hexToBytes(secretHex), "HmacSHA256"))
        return mac.doFinal(canonical.toByteArray(Charsets.UTF_8)).toHex()
    }

    /** 十六进制 ⇒ 字节（解析不出来 ⇒ 空数组 ⇒ 验签必不过 ⇒ **fail-closed**）。 */
    fun hexToBytes(hex: String): ByteArray {
        val clean = hex.trim()
        if (clean.length % 2 != 0) return ByteArray(0)
        val out = ByteArray(clean.length / 2)
        for (index in out.indices) {
            val high = Character.digit(clean[index * 2], 16)
            val low = Character.digit(clean[index * 2 + 1], 16)
            if (high < 0 || low < 0) return ByteArray(0)
            out[index] = ((high shl 4) or low).toByte()
        }
        return out
    }

    /** 字节 ⇒ 小写十六进制。 */
    fun ByteArray.toHex(): String {
        val out = StringBuilder(size * 2)
        for (byte in this) {
            out.append(String.format(Locale.US, "%02x", byte.toInt() and 0xFF))
        }
        return out.toString()
    }
}
