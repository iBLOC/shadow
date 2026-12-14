package com.ibloc.shadow.lan

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * 局域网共享的**本地落盘** —— 白名单表、配对表、每配对一把密钥、审计。
 *
 * ## 四个文件、四个语义（契约 §3.2 / §5.2）
 *
 * | 文件 | 装什么 | 能被谁读 |
 * |---|---|---|
 * | `lan-shared.json` | 白名单表 ＋ 共享开关 | 人（界面）／审计 |
 * | `lan-shared-pairs.json` | **授权表**（不含凭据）＋ 待确认的认领 | 人（界面）／审计 |
 * | `lan-shared-pairs.key` | **每配对一把密钥**（**Keystore 加密**） | 只有本进程 |
 * | `lan-shared-audit.jsonl` | 审计（一行一条） | 人（界面） |
 *
 * ⚠️ **授权表与密钥文件分开**（契约 §3.2）⇒ ⇒ 授权表可备份、可进审计、可被人读；
 * 密钥文件只含 `pair_id=密文` 逐行 ⇒ ⇒ 两者同目录、不同文件、不同保护级别。
 *
 * ⚠️ **审计里不许有凭据**（契约 §5.2 / §8 F9）⇒ ⇒ 本文件写审计的那一格
 * **只写** actor／at／action／result／reason／network／pair_id／request_id／model。
 */
class LanSharedStore(context: Context) {

    companion object {
        private const val TAG = "LanSharedStore"

        /** 落盘目录（App 私有目录 ⇒ 别的 App 读不到）。 */
        private const val DIR_NAME = "lan-shared"

        /** 白名单表 ＋ 共享开关。 */
        const val TABLE_FILE = "lan-shared.json"

        /** 授权表 ＋ 认领（**不含凭据**）。 */
        const val PAIRS_FILE = "lan-shared-pairs.json"

        /** 每配对一把密钥（Keystore 加密后的密文）。 */
        const val KEYS_FILE = "lan-shared-pairs.key"

        /** 审计（JSONL，一行一条）。 */
        const val AUDIT_FILE = "lan-shared-audit.jsonl"

        private const val KEYSTORE = "AndroidKeyStore"

        /** Keystore 里的那把 AES 密钥（只用来裹住配对密钥本身）。 */
        private const val KEY_ALIAS = "shadow.lan.shared.keys.v1"

        private const val TRANSFORMATION = "AES/GCM/NoPadding"
        private const val IV_LENGTH = 12
        private const val TAG_LENGTH_BITS = 128
    }

    private val appContext = context.applicationContext

    /** 落盘目录（**不存在就建**）。 */
    private val dir: File
        get() = File(appContext.filesDir, DIR_NAME).apply { if (!exists()) mkdirs() }

    private fun file(name: String): File = File(dir, name)

    // ── 白名单表 ＋ 共享开关 ───────────────────────────────────────────────

    /** 读白名单表（读坏了 ⇒ 空表 ⇒ 默认拒绝）。 */
    fun loadTable(): JSONObject {
        val parsed = readJson(TABLE_FILE)
        return parsed ?: JSONObject().apply { put("enabled", false); put("entries", JSONArray()) }
    }

    /** 写白名单表（**原子写**：先写临时文件再改名 ⇒ ⇒ 断电不会留半个文件）。 */
    fun saveTable(table: JSONObject) = writeJson(TABLE_FILE, table)

    // ── 授权表 ＋ 认领 ─────────────────────────────────────────────────────

    /** 读授权表 ＋ 认领（**不含凭据**）。 */
    fun loadPairs(): JSONObject {
        val parsed = readJson(PAIRS_FILE)
        return parsed ?: JSONObject().apply { put("pairs", JSONArray()); put("claims", JSONArray()) }
    }

    /** 写授权表 ＋ 认领。 */
    fun savePairs(pairs: JSONObject) = writeJson(PAIRS_FILE, pairs)

    // ── 每配对一把密钥（Keystore 保护） ───────────────────────────────────

    /**
     * 存一把配对密钥 —— **先经 Keystore 加密**再落盘。
     *
     * ⚠️ **Keystore 不可用 ⇒ 不写**（fail-closed）⇒ ⇒ 密钥不会以明文落盘。
     */
    fun putSecret(pairId: String, secretHex: String): Boolean {
        val blob = encrypt(secretHex) ?: return false
        val lines = readLines(KEYS_FILE).filter { !it.startsWith("$pairId=") }.toMutableList()
        lines.add("$pairId=$blob")
        writeLines(KEYS_FILE, lines)
        return true
    }

    /** 读一把配对密钥（读不到 / 解不开 ⇒ null ⇒ **调用方必须 fail-closed**）。 */
    fun getSecret(pairId: String): String? {
        val line = readLines(KEYS_FILE).firstOrNull { it.startsWith("$pairId=") } ?: return null
        val blob = line.substringAfter('=')
        return decrypt(blob)
    }

    /** 吊销一把 ⇒ **密钥当场作废**（不是只标一个 revoked 标记）。 */
    fun removeSecret(pairId: String) {
        writeLines(KEYS_FILE, readLines(KEYS_FILE).filter { !it.startsWith("$pairId=") })
    }

    // ── 审计 ───────────────────────────────────────────────────────────────

    /** 追加一条审计（一行一条 JSONL）。 */
    fun appendAudit(record: JSONObject) {
        try {
            file(AUDIT_FILE).appendText(record.toString() + 10.toChar(), Charsets.UTF_8)
        } catch (e: Exception) {
            // ⚠️ **审计写失败不许崩**（也不许静默）：记一条日志（**不含凭据**）。
            Log.w(TAG, "audit append failed: " + e.javaClass.simpleName)
        }
    }

    /** 读最近的审计（**只读本机自己落的**、**只读不含凭据的行**）。 */
    fun recentAudit(limit: Int): JSONArray {
        val out = JSONArray()
        val lines = readLines(AUDIT_FILE)
        val start = maxOf(0, lines.size - limit)
        for (index in start until lines.size) {
            val line = lines[index].trim()
            if (line.isEmpty()) continue
            try {
                out.put(JSONObject(line))
            } catch (e: Exception) {
                // ⚠️ **读坏的一行跳过**（不许让整份审计读不出来）。
            }
        }
        return out
    }

    // ── 内部：文件读写 ─────────────────────────────────────────────────────

    private fun readJson(name: String): JSONObject? {
        val target = file(name)
        if (!target.exists()) return null
        return try {
            JSONObject(target.readText(Charsets.UTF_8))
        } catch (e: Exception) {
            null
        }
    }

    private fun writeJson(name: String, value: JSONObject) {
        val target = file(name)
        val temp = File(dir, name + ".tmp")
        temp.writeText(value.toString(), Charsets.UTF_8)
        if (!temp.renameTo(target)) {
            target.writeText(value.toString(), Charsets.UTF_8)
            temp.delete()
        }
    }

    private fun readLines(name: String): List<String> {
        val target = file(name)
        if (!target.exists()) return emptyList()
        return try {
            target.readLines(Charsets.UTF_8).filter { it.isNotBlank() }
        } catch (e: Exception) {
            emptyList()
        }
    }

    private fun writeLines(name: String, lines: List<String>) {
        file(name).writeText(lines.joinToString(10.toChar().toString()), Charsets.UTF_8)
    }

    // ── 内部：Keystore ────────────────────────────────────────────────────

    /** Keystore 里那把 AES 密钥（**没有就建一把**）。 */
    private fun secretKey(): SecretKey? {
        return try {
            val keyStore = KeyStore.getInstance(KEYSTORE).apply { load(null) }
            val existing = keyStore.getKey(KEY_ALIAS, null)
            if (existing is SecretKey) return existing
            val generator =
                KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE)
            generator.init(
                KeyGenParameterSpec.Builder(
                    KEY_ALIAS,
                    KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
                )
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .build(),
            )
            generator.generateKey()
        } catch (e: Exception) {
            Log.w(TAG, "keystore key unavailable: " + e.javaClass.simpleName)
            null
        }
    }

    /** 加密一段明文（**Keystore 不可用 ⇒ null** ⇒ 调用方不许写明文）。 */
    private fun encrypt(plain: String): String? {
        val key = secretKey() ?: return null
        return try {
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.ENCRYPT_MODE, key)
            val iv = cipher.iv
            val cipherText = cipher.doFinal(plain.toByteArray(Charsets.UTF_8))
            Base64.encodeToString(iv + cipherText, Base64.NO_WRAP)
        } catch (e: Exception) {
            Log.w(TAG, "encrypt failed: " + e.javaClass.simpleName)
            null
        }
    }

    /** 解密（**解不开 ⇒ null** ⇒ 调用方必须 fail-closed）。 */
    private fun decrypt(blob: String): String? {
        val key = secretKey() ?: return null
        return try {
            val raw = Base64.decode(blob, Base64.NO_WRAP)
            if (raw.size <= IV_LENGTH) return null
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(
                Cipher.DECRYPT_MODE,
                key,
                GCMParameterSpec(TAG_LENGTH_BITS, raw, 0, IV_LENGTH),
            )
            String(
                cipher.doFinal(raw, IV_LENGTH, raw.size - IV_LENGTH),
                Charsets.UTF_8,
            )
        } catch (e: Exception) {
            Log.w(TAG, "decrypt failed: " + e.javaClass.simpleName)
            null
        }
    }
}
