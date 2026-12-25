package com.ibloc.shadow.lan

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

/**
 * "局域网大脑共享" 的 Kotlin 那一跳 —— 契约 6.2 那张 op 名单的实现。
 *
 * ## 这一跳补的是什么
 *
 * 第 0 刀把 Dart 侧的调用形状写死了（那六个 op），但 Kotlin 侧一个分支都没有
 * => Flutter 一调就抛 MissingPluginException => 而 Dart 侧把失败静默吞掉
 * => "启停共享面" 那一跳断在 Kotlin 侧，且失败长得像成功。
 *
 * => 本文件把那条通道逐个实现（方法名、参数结构、返回结构、错误回传）。
 *
 * ## 两张面（本机这一版）
 *
 * | 面 | 谁调 | 路由 |
 * |---|---|---|
 * | 配对面 | 局域网对端 | POST /lan/pair/claim、GET /lan/pair/claim/{id} |
 * | 消费面 | 本机去调对端 | POST /lan/infer（带五枚头 + 签名） |
 *
 * 能力面（对端来调本机推理）这一版没有 —— 手机不代理本机推理，
 * 原因与缺口登记在交付报告里（端脑那一侧还没有共享面的移动端入口）。
 *
 * 三条不许越界的线：
 *
 * 1. 密钥不进日志（契约 E12）=> 本文件只写审计的元数据。
 * 2. 授权表不含凭据（契约 3.2）=> 密钥只在 Keystore 裹住的那份文件里。
 * 3. 默认拒绝 => 对端没进白名单 / 码不对 / 过期 => 一律拒绝。
 */
class LanSharedBridge(
    private val context: Context,
    private val identityBridge: NetworkIdentityBridge,
    private val browsePeers: (String, Int) -> List<Map<String, Any?>>,
) : LanSharedPairingSurface.Host {

    companion object {
        private const val TAG = "LanSharedBridge"

        /** 配对码长度（契约 2.2：6 位十进制，零填充）。 */
        const val PAIR_CODE_LENGTH = 6

        /** 配对码有效期上限（秒）—— 契约 2.2：不许传大于 120。 */
        const val PAIR_CODE_TTL_SECONDS = 120L

        /** 认领限流：每对端 device.id 每分钟最多 10 次（契约 2.6）。 */
        const val CLAIM_RATE_LIMIT_PER_MINUTE = 10

        /** 轮询间隔（毫秒）—— 契约 2.3 的 poll_after_ms。 */
        const val POLL_AFTER_MS = 1500L

        /** 配对票据有效期（30 天，契约 3.3）。 */
        const val PAIR_TTL_SECONDS = 30L * 24L * 60L * 60L

        /** 认领路由（契约 2.3）。 */
        const val PAIR_CLAIM_PATH = "/lan/pair/claim"

        /** 推理路由（契约 4.2 / 6.4）—— 共享面唯一的能力路由。 */
        const val PEER_INFER_PATH = "/lan/infer"

        /** 扫对端用的那两种服务类型（复用既有那条 mDNS 栈）。 */
        val BROWSE_SERVICE_TYPES = listOf("_ibloc-brain._tcp", "_shadow._tcp")
    }

    private val store = LanSharedStore(context)
    private val worker = Executors.newCachedThreadPool()
    private val main = Handler(Looper.getMainLooper())

    /** 配对面（本机作为提供方时对外的那张面）。 */
    private val surface = LanSharedPairingSurface()

    /** 认领限流计数（每对端 device.id 一分钟一次窗口）。 */
    private val claimRate = ConcurrentHashMap<String, LongArray>()

    // -----------------------------------------------------------------------
    // 通道入口
    // -----------------------------------------------------------------------

    /** Flutter 侧调进来的那一个方法（lanShared）—— op 在载荷里。 */
    fun handle(call: MethodCall, result: MethodChannel.Result) {
        val op = call.argument<String>("op") ?: ""
        try {
            when (op) {
                "setEnabled" -> setEnabled(call, result)
                "status" -> status(result)
                "list" -> list(result)
                "addCurrentPeer" -> addCurrentPeer(call, result)
                "remove" -> remove(call, result)
                "browse" -> browse(call, result)
                "pairBegin" -> pairBegin(call, result)
                "pairClaims" -> pairClaims(result)
                "pairDecide" -> pairDecide(call, result)
                "pairList" -> pairList(result)
                "pairRevoke" -> pairRevoke(call, result)
                "peerInfer" -> peerInfer(call, result)
                // 下面四条是契约 6.2 那张名单之外的补充 ——
                // 契约 3.2 要求"移动端额外走 Android Keystore 保护（Dart 侧
                // 只拿句柄，不拿明文）" => 于是"存票据""取票据""读审计"
                // 这几格必须落在原生侧（明文不许过 Dart）=> 两端同名单。
                "pairClaim" -> pairClaim(call, result)
                "pairTicketList" -> pairTicketList(result)
                "pairTicketDelete" -> pairTicketDelete(call, result)
                "pairAudit" -> pairAudit(call, result)
                else -> result.error("OP_UNKNOWN", "不认识的 lanShared op: " + op, null)
            }
        } catch (e: Exception) {
            Log.w(TAG, "lanShared op failed: " + e.javaClass.simpleName)
            result.error("OP_FAILED", e.message ?: "这一格失败了", null)
        }
    }

    // -----------------------------------------------------------------------
    // 共享面：启停 + 白名单 + 浏览
    // -----------------------------------------------------------------------

    /** setEnabled —— 开共享面（默认关 => 关着时局域网里看不到这台机器）。 */
    private fun setEnabled(call: MethodCall, result: MethodChannel.Result) {
        val enabled = call.argument<Boolean>("enabled") ?: false
        rememberDeviceId(call.argument<String>("deviceId"))
        val table = store.loadTable()
        if (enabled) {
            val started = surface.start(this)
            if (!started) {
                // 起不来 => 开关不许留在"开"那一边（失败长得像成功）。
                table.put("enabled", false)
                store.saveTable(table)
                result.error(
                    "SHARED_FACE_START_FAILED",
                    "共享面起不来（监听没能绑上）",
                    null,
                )
                return
            }
        } else {
            surface.stop()
        }
        table.put("enabled", enabled)
        store.saveTable(table)
        val out = JSONObject()
        out.put("enabled", enabled)
        out.put("port", if (surface.isRunning()) surface.port else JSONObject.NULL)
        out.put("host", surface.localIpv4() ?: JSONObject.NULL)
        result.success(jsonToChannel(out))
    }

    /** status —— 共享面此刻的样子。 */
    private fun status(result: MethodChannel.Result) {
        val table = store.loadTable()
        val out = JSONObject()
        out.put("enabled", table.optBoolean("enabled", false))
        out.put("port", if (surface.isRunning()) surface.port else JSONObject.NULL)
        out.put("host", surface.localIpv4() ?: JSONObject.NULL)
        out.put("device_id", table.optString("device_id", ""))
        val peers = JSONArray()
        val entries = table.optJSONArray("entries") ?: JSONArray()
        for (index in 0 until entries.length()) {
            val entry = entries.optJSONObject(index) ?: continue
            val peer = JSONObject()
            peer.put("device_id", entry.optString("peer_device_id", ""))
            peer.put("name", entry.optString("note", ""))
            peers.put(peer)
        }
        out.put("peers", peers)
        result.success(jsonToChannel(out))
    }

    /** list —— 白名单条目（第 0 刀那张表，字段名逐字同形）。 */
    private fun list(result: MethodChannel.Result) {
        val out = JSONObject()
        out.put("entries", store.loadTable().optJSONArray("entries") ?: JSONArray())
        result.success(jsonToChannel(out))
    }

    /** addCurrentPeer —— 一键把当前对端加进白名单（用户零输入）。 */
    private fun addCurrentPeer(call: MethodCall, result: MethodChannel.Result) {
        val peerDeviceId = call.argument<String>("peerDeviceId") ?: ""
        if (peerDeviceId.isEmpty()) {
            result.error("BAD_REQUEST", "没有对端设备标识", null)
            return
        }
        val peerName = call.argument<String>("peerName")
        val current = currentIdentity()
        val table = store.loadTable()
        val entries = table.optJSONArray("entries") ?: JSONArray()
        val entry = JSONObject()
        entry.put("id", nextEntryId(entries))
        entry.put("peer_device_id", peerDeviceId)
        entry.put("cidr", current.optString("cidr", "").takeIf { it.isNotEmpty() } ?: JSONObject.NULL)
        entry.put("ssid", current.optString("ssid", "").takeIf { it.isNotEmpty() } ?: JSONObject.NULL)
        val require = JSONArray()
        require.put("device")
        if (!current.optString("cidr", "").isEmpty()) require.put("cidr")
        if (!current.optString("ssid", "").isEmpty()) require.put("ssid")
        entry.put("require", require)
        entry.put("enabled", true)
        entry.put("note", peerName ?: "")
        // 同一条对端只留一条（重复的会让"加了没生效"变成玄学）。
        val kept = JSONArray()
        for (index in 0 until entries.length()) {
            val item = entries.optJSONObject(index) ?: continue
            if (item.optString("peer_device_id", "") != peerDeviceId) kept.put(item)
        }
        kept.put(entry)
        table.put("entries", kept)
        store.saveTable(table)
        val out = JSONObject()
        out.put("entries", kept)
        result.success(jsonToChannel(out))
    }

    /** remove —— 删一条白名单条目（用户显式撤销这一格）。 */
    private fun remove(call: MethodCall, result: MethodChannel.Result) {
        val entryId = call.argument<String>("entryId") ?: ""
        val table = store.loadTable()
        val entries = table.optJSONArray("entries") ?: JSONArray()
        val kept = JSONArray()
        var removed = false
        for (index in 0 until entries.length()) {
            val item = entries.optJSONObject(index) ?: continue
            if (item.optString("id", "") == entryId) {
                removed = true
                continue
            }
            kept.put(item)
        }
        if (!removed) {
            result.error("ENTRY_NOT_FOUND", "白名单里没有这一条: " + entryId, null)
            return
        }
        table.put("entries", kept)
        store.saveTable(table)
        val out = JSONObject()
        out.put("entries", kept)
        result.success(jsonToChannel(out))
    }

    /** browse —— 扫局域网里的对端（复用既有那条 mDNS 栈）。 */
    private fun browse(call: MethodCall, result: MethodChannel.Result) {
        val timeoutMs = call.argument<Int>("timeoutMs") ?: 3000
        worker.execute {
            val peers = JSONArray()
            try {
                for (serviceType in BROWSE_SERVICE_TYPES) {
                    val found = browsePeers(serviceType, timeoutMs)
                    for (item in found) {
                        val txt = item["txtRecords"] as? Map<*, *> ?: emptyMap<String, Any?>()
                        val peer = JSONObject()
                        peer.put("name", item["name"] as? String ?: "")
                        peer.put("host", item["host"] as? String ?: "")
                        peer.put("port", (item["port"] as? Int) ?: 0)
                        peer.put("device_id", txt["device_id"] as? String ?: "")
                        val caps = JSONArray()
                        val raw = txt["caps"] as? String ?: ""
                        for (cap in raw.split(",")) {
                            val trimmed = cap.trim()
                            if (trimmed.isNotEmpty()) caps.put(trimmed)
                        }
                        peer.put("capabilities", caps)
                        peers.put(peer)
                    }
                    if (peers.length() > 0) break
                }
            } catch (e: Exception) {
                // 读不到就是读不到 => 空列表（不假装有设备）。
            }
            val out = JSONObject()
            out.put("peers", peers)
            reply(result) { out }
        }
    }

    // -----------------------------------------------------------------------
    // 配对面（提供方 A 的本地状态机）
    // -----------------------------------------------------------------------

    /** pairBegin —— 生成一次性码（本地，不发网络）。 */
    private fun pairBegin(call: MethodCall, result: MethodChannel.Result) {
        rememberDeviceId(call.argument<String>("deviceId"))
        val requested = call.argument<Int>("ttlSeconds") ?: PAIR_CODE_TTL_SECONDS.toInt()
        // 不许延长（契约 2.2）：大于 120 一律夹到 120。
        val ttl = requested.toLong().coerceIn(1L, PAIR_CODE_TTL_SECONDS)
        val pairs = store.loadPairs()
        val code = newPairCode(pairs)
        val now = System.currentTimeMillis()
        val pending = JSONObject()
        pending.put("code", code)
        pending.put("created_at", isoOf(now))
        pending.put("expires_at", isoOf(now + ttl * 1000L))
        pending.put("code_used", false)
        pairs.put("pending_code", pending)
        store.savePairs(pairs)
        val out = JSONObject()
        out.put("code", code)
        out.put("expires_at", pending.optString("expires_at", ""))
        out.put("ttl_seconds", ttl)
        result.success(jsonToChannel(out))
    }

    /** pairClaims —— 本机待确认的认领。 */
    private fun pairClaims(result: MethodChannel.Result) {
        val pairs = store.loadPairs()
        val out = JSONObject()
        out.put("claims", pairs.optJSONArray("claims") ?: JSONArray())
        result.success(jsonToChannel(out))
    }

    /** pairDecide —— 人工确认 + 能力勾选（这是"谁能用我的大脑"的唯一人工闸）。 */
    private fun pairDecide(call: MethodCall, result: MethodChannel.Result) {
        val claimId = call.argument<String>("claimId") ?: ""
        val decision = call.argument<String>("decision") ?: ""
        val grants = call.argument<Map<*, *>>("grants")
        if (decision != "approve" && decision != "deny") {
            result.error("DECISION_INVALID", "决定只能是 approve 或 deny", null)
            return
        }
        if (decision == "approve" && grants == null) {
            // 不许默认全开（契约 2.4：缺 grants => Err）。
            result.error("GRANTS_REQUIRED", "批准时必须给出能力授权", null)
            return
        }
        val pairs = store.loadPairs()
        val claims = pairs.optJSONArray("claims") ?: JSONArray()
        var claim: JSONObject? = null
        for (index in 0 until claims.length()) {
            val item = claims.optJSONObject(index) ?: continue
            if (item.optString("claim_id", "") == claimId) {
                claim = item
                break
            }
        }
        if (claim == null) {
            result.error("CLAIM_NOT_FOUND", "认领不存在", null)
            return
        }
        if (claim.optString("state", "") != "pending") {
            result.error("CLAIM_NOT_PENDING", "这一条认领已经定过了", null)
            return
        }
        if (decision == "deny") {
            claim.put("state", "denied")
            claim.put("decided_at", isoOf(System.currentTimeMillis()))
            store.savePairs(pairs)
            audit(
                action = "pair_decide",
                actor = claim.optString("peer_device_id", ""),
                result = "denied",
                reason = "owner_denied",
                pairId = null,
            )
            val out = JSONObject()
            out.put("ok", true)
            result.success(jsonToChannel(out))
            return
        }
        // 批准 => 签发这一对的那把密钥（每配对一把）。
        val secret = LanSharedSigner.newSecret()
        val pairId = nextPairId(pairs.optJSONArray("pairs") ?: JSONArray())
        // Keystore 裹不住 => 不许落明文（fail-closed）=> 这一对签不出来。
        if (!store.putSecret(pairId, secret)) {
            result.error("KEYSTORE_UNAVAILABLE", "这一格存不进密钥（Keystore 不可用）", null)
            return
        }
        val record = JSONObject()
        record.put("pair_id", pairId)
        record.put("peer_device_id", claim.optString("peer_device_id", ""))
        record.put("peer_instance_name", claim.optString("peer_name", ""))
        record.put("grants", JSONObject(grants ?: emptyMap<String, Any?>()))
        val issuedAt = System.currentTimeMillis()
        record.put("issued_at", isoOf(issuedAt))
        record.put("expires_at", isoOf(issuedAt + PAIR_TTL_SECONDS * 1000L))
        record.put("revoked_at", JSONObject.NULL)
        record.put("state", "active")
        val pairsArray = pairs.optJSONArray("pairs") ?: JSONArray()
        pairsArray.put(record)
        pairs.put("pairs", pairsArray)
        claim.put("state", "granted")
        claim.put("pair_id", pairId)
        claim.put("decided_at", isoOf(issuedAt))
        store.savePairs(pairs)
        audit(
            action = "pair_decide",
            actor = claim.optString("peer_device_id", ""),
            result = "allowed",
            reason = null,
            pairId = pairId,
        )
        val out = JSONObject()
        out.put("ok", true)
        result.success(jsonToChannel(out))
    }

    /** pairList —— 已建立的配对（授权表，不含凭据）。 */
    private fun pairList(result: MethodChannel.Result) {
        val pairs = store.loadPairs()
        val out = JSONObject()
        out.put("grants", pairs.optJSONArray("pairs") ?: JSONArray())
        result.success(jsonToChannel(out))
    }

    /** pairRevoke —— 吊销一把（立即生效，不等 TTL）。 */
    private fun pairRevoke(call: MethodCall, result: MethodChannel.Result) {
        val pairId = call.argument<String>("pairId") ?: ""
        val pairs = store.loadPairs()
        val array = pairs.optJSONArray("pairs") ?: JSONArray()
        var found = false
        var actor = ""
        for (index in 0 until array.length()) {
            val item = array.optJSONObject(index) ?: continue
            if (item.optString("pair_id", "") != pairId) continue
            found = true
            actor = item.optString("peer_device_id", "")
            item.put("revoked_at", isoOf(System.currentTimeMillis()))
            item.put("state", "revoked")
        }
        if (!found) {
            result.error("PAIR_NOT_FOUND", "找不到这一把配对", null)
            return
        }
        store.savePairs(pairs)
        // 密钥当场作废（不是只标一个 revoked 标记）。
        store.removeSecret(pairId)
        audit(
            action = "pair_revoke",
            actor = actor,
            result = "allowed",
            reason = null,
            pairId = pairId,
        )
        val out = JSONObject()
        out.put("ok", true)
        result.success(jsonToChannel(out))
    }

    // -----------------------------------------------------------------------
    // 消费面（使用方 B：认领 + 取票据 + 签名调对端）
    // -----------------------------------------------------------------------

    /**
     * pairClaim —— 整段流程：认领 => 轮询 => 取票 => 落盘（Keystore）。
     *
     * 那把密钥不许过 Dart（契约 3.2：Dart 侧只拿句柄）=> 本 op
     * 只回不含密钥的那几格。
     */
    private fun pairClaim(call: MethodCall, result: MethodChannel.Result) {
        val host = call.argument<String>("host") ?: ""
        val port = call.argument<Int>("port") ?: 0
        val code = call.argument<String>("code") ?: ""
        val deviceId = call.argument<String>("deviceId") ?: ""
        val deviceName = call.argument<String>("deviceName") ?: ""
        val requested = call.argument<List<*>>("requested") ?: emptyList<String>()
        if (host.isEmpty() || port <= 0) {
            result.error("BAD_REQUEST", "对端地址不对", null)
            return
        }
        if (code.length != PAIR_CODE_LENGTH) {
            result.error("CODE_INVALID", "配对码不对", null)
            return
        }
        rememberDeviceId(deviceId)
        worker.execute {
            try {
                val body = JSONObject()
                body.put("code", code)
                body.put("device_id", deviceId)
                if (deviceName.isNotEmpty()) body.put("device_name", deviceName)
                body.put("requested", JSONArray(requested))
                val claimed = httpJson("POST", baseUrl(host, port) + PAIR_CLAIM_PATH, body, null)
                if (claimed.status !in 200..299) {
                    val out = JSONObject()
                    out.put("state", "error")
                    out.put("reason", claimed.body.optString("reason", "claim_failed"))
                    out.put("error", claimed.body.optString("error", "认领失败"))
                    reply(result) { out }
                    return@execute
                }
                val claimId = claimed.body.optString("claim_id", "")
                val pollAfter = claimed.body.optLong("poll_after_ms", POLL_AFTER_MS)
                val deadline = System.currentTimeMillis() + PAIR_CODE_TTL_SECONDS * 1000L
                while (System.currentTimeMillis() < deadline) {
                    Thread.sleep(pollAfter.coerceAtLeast(300L))
                    val polled = httpJson(
                        "GET",
                        baseUrl(host, port) + PAIR_CLAIM_PATH + "/" + claimId,
                        null,
                        null,
                    )
                    if (polled.status !in 200..299) {
                        val out = JSONObject()
                        out.put("state", "error")
                        out.put("reason", polled.body.optString("reason", "claim_not_found"))
                        out.put("error", polled.body.optString("error", "取票据失败"))
                        reply(result) { out }
                        return@execute
                    }
                    val state = polled.body.optString("state", "")
                    if (state == "granted") {
                        val ticket = polled.body.optJSONObject("ticket")
                        val secret = ticket?.optString("pair_secret", "") ?: ""
                        if (ticket == null || secret.isEmpty()) {
                            val out = JSONObject()
                            out.put("state", "error")
                            out.put("reason", "ticket_missing_secret")
                            out.put("error", "票据里没有那把密钥")
                            reply(result) { out }
                            return@execute
                        }
                        val pairId = ticket.optString("pair_id", "")
                        if (!store.putSecret(pairId, secret)) {
                            val out = JSONObject()
                            out.put("state", "error")
                            out.put("reason", "keystore_unavailable")
                            out.put("error", "这一格存不进密钥（Keystore 不可用）")
                            reply(result) { out }
                            return@execute
                        }
                        val record = JSONObject()
                        record.put("pair_id", pairId)
                        record.put("peer_device_id", ticket.optString("peer_device_id", ""))
                        record.put("peer_instance_name", ticket.optString("peer_instance_name", ""))
                        record.put("grants", ticket.optJSONObject("grants") ?: JSONObject())
                        record.put("issued_at", ticket.optString("issued_at", ""))
                        record.put("expires_at", ticket.optString("expires_at", ""))
                        record.put("network_scope", ticket.optJSONObject("network_scope") ?: JSONObject())
                        record.put("host", host)
                        record.put("port", port)
                        record.put("local_device_id", deviceId)
                        saveTicket(record)
                        audit(
                            action = "pair_claim",
                            actor = deviceId,
                            result = "allowed",
                            reason = null,
                            pairId = pairId,
                        )
                        val out = JSONObject()
                        out.put("state", "granted")
                        out.put("pair_id", pairId)
                        out.put("peer_device_id", record.optString("peer_device_id", ""))
                        out.put("peer_instance_name", record.optString("peer_instance_name", ""))
                        out.put("grants", record.optJSONObject("grants") ?: JSONObject())
                        out.put("expires_at", record.optString("expires_at", ""))
                        reply(result) { out }
                        return@execute
                    }
                    if (state == "denied" || state == "expired" || state == "unknown") {
                        val out = JSONObject()
                        out.put("state", state)
                        out.put("reason", polled.body.optString("reason", ""))
                        out.put("error", polled.body.optString("error", ""))
                        reply(result) { out }
                        return@execute
                    }
                }
                val out = JSONObject()
                out.put("state", "expired")
                out.put("reason", "claim_expired")
                out.put("error", "对方没有确认")
                reply(result) { out }
            } catch (e: Exception) {
                val out = JSONObject()
                out.put("state", "error")
                out.put("reason", "network_failed")
                out.put("error", "连不上对端")
                reply(result) { out }
            }
        }
    }

    /** pairTicketList —— 本机存着的对端票据（不含密钥）。 */
    private fun pairTicketList(result: MethodChannel.Result) {
        val out = JSONObject()
        out.put("tickets", tickets())
        result.success(jsonToChannel(out))
    }

    /** pairTicketDelete —— 忘掉本机这一边的票据（连密钥一起删）。 */
    private fun pairTicketDelete(call: MethodCall, result: MethodChannel.Result) {
        val pairId = call.argument<String>("pairId") ?: ""
        val all = tickets()
        val kept = JSONArray()
        var found = false
        for (index in 0 until all.length()) {
            val item = all.optJSONObject(index) ?: continue
            if (item.optString("pair_id", "") == pairId) {
                found = true
                continue
            }
            kept.put(item)
        }
        if (found) {
            val pairs = store.loadPairs()
            pairs.put("tickets", kept)
            store.savePairs(pairs)
            store.removeSecret(pairId)
        }
        val out = JSONObject()
        out.put("ok", true)
        out.put("tickets", kept)
        result.success(jsonToChannel(out))
    }

    /** pairAudit —— 本机落的审计（只读、只读本机自己落的）。 */
    private fun pairAudit(call: MethodCall, result: MethodChannel.Result) {
        val limit = call.argument<Int>("limit") ?: 100
        val out = JSONObject()
        out.put("records", store.recentAudit(limit.coerceIn(1, 1000)))
        result.success(jsonToChannel(out))
    }

    /**
     * peerInfer —— 消费侧请求客户端（契约 6.4）。
     *
     * 这一跳带五枚头（契约 3.4）+ 九段签名（契约 3.5）+
     * 时间窗（3.6）+ nonce（防重放）。
     */
    private fun peerInfer(call: MethodCall, result: MethodChannel.Result) {
        val peerDeviceId = call.argument<String>("peerDeviceId") ?: ""
        val capability = call.argument<String>("capability") ?: ""
        val bodyArg = call.argument<Map<*, *>>("body")
        // ⚠️ **query 与 timestamp 是签名字符串里那两段**（契约 §3.5 ＋ §3.6）
        //    ⇒ ⇒ 调用方给不给都给：不给就现算（空 query ⇒ 空串那一段）。
        val queryArg = call.argument<Map<*, *>>("query")
        val timestampArg = call.argument<Number>("timestamp")
        if (peerDeviceId.isEmpty() || capability.isEmpty() || bodyArg == null) {
            result.error("BAD_REQUEST", "请求体格式不对", null)
            return
        }
        val ticket = findTicket(peerDeviceId)
        if (ticket == null) {
            result.error("PAIR_NOT_FOUND", "没有这一对的配对（先配对再调）", null)
            return
        }
        val pairId = ticket.optString("pair_id", "")
        val secret = store.getSecret(pairId)
        if (secret.isNullOrEmpty()) {
            // 密钥为空 => 一律拒绝（fail-closed，契约 E11）。
            result.error("CREDENTIAL_MISSING", "这一对没有密钥", null)
            return
        }
        val localDeviceId = ticket.optString("local_device_id", "")
        if (localDeviceId.isEmpty()) {
            result.error("CREDENTIAL_MISSING", "本机设备标识读不到", null)
            return
        }
        val host = ticket.optString("host", "")
        val port = ticket.optInt("port", 0)
        if (host.isEmpty() || port <= 0) {
            result.error("PEER_UNREACHABLE", "对端地址不对", null)
            return
        }
        worker.execute {
            try {
                val payload = JSONObject(bodyArg)
                payload.put("capability", capability)
                if (!payload.has("input")) {
                    val out = JSONObject()
                    out.put("error", "请求体格式不对")
                    out.put("reason", "bad_request")
                    reply(result) { out }
                    return@execute
                }
                val bytes = payload.toString().toByteArray(Charsets.UTF_8)
                // ⚠️ **时间戳是请求发起那一刻的**（调用方给的，没给就现算）⇒ ⇒
                //    契约 §3.6 那一格：签出去的时间戳必须落在 120 秒窗口内 ⇒ ⇒
                //    本地先判一次 —— 落在窗外就说真话，不发出去换一个远端 403。
                val nowSec = System.currentTimeMillis() / 1000L
                val timestamp = timestampArg?.toLong() ?: nowSec
                if (!LanSharedSigner.isWithinWindow(timestamp, nowSec)) {
                    val out = JSONObject()
                    out.put("reason", "timestamp_out_of_window")
                    out.put("error", "本机时钟与请求时间差太大（超过 120 秒），请重新发起")
                    reply(result) { out }
                    return@execute
                }
                // ⚠️ **query 必须进签名**（契约 §3.5 第 ③ 条）⇒ ⇒ 同一份 query
                //    既进签名串、也进请求 URL ⇒ ⇒ 两边逐字一致 ⇒ ⇒ 对端算出来
                //    的那份也一样（否则「改 query 不改 body」就能绕过）。
                val query = LanSharedSigner.canonicalQuery(queryPairs(queryArg))
                val nonce = LanSharedSigner.newNonce()
                val canonical = LanSharedSigner.canonicalString(
                    method = "POST",
                    path = PEER_INFER_PATH,
                    query = query,
                    bodySha256 = LanSharedSigner.bodySha256(bytes),
                    timestamp = timestamp,
                    nonce = nonce,
                    pairId = pairId,
                    peerDeviceId = localDeviceId,
                )
                val signature = LanSharedSigner.sign(secret, canonical)
                val headers = mapOf(
                    LanSharedSigner.HEADER_DEVICE_ID to localDeviceId,
                    LanSharedSigner.HEADER_PAIR_ID to pairId,
                    LanSharedSigner.HEADER_TIMESTAMP to timestamp.toString(),
                    LanSharedSigner.HEADER_NONCE to nonce,
                    LanSharedSigner.HEADER_PAIR_SIG to signature,
                )
                val querySuffix = if (query.isEmpty()) "" else "?" + query
                val url = baseUrl(host, port) + PEER_INFER_PATH + querySuffix
                val response = httpJson(
                    "POST",
                    url,
                    payload,
                    headers,
                    bytes,
                )
                if (response.status !in 200..299) {
                    val out = JSONObject()
                    out.put("reason", response.body.optString("reason", "peer_denied"))
                    out.put("error", response.body.optString("error", "对端拒绝了这次调用"))
                    reply(result) { out }
                    return@execute
                }
                val out = JSONObject()
                out.put("result", response.body)
                reply(result) { out }
            } catch (e: Exception) {
                val out = JSONObject()
                out.put("reason", "network_failed")
                out.put("error", "连不上对端")
                reply(result) { out }
            }
        }
    }

    // -----------------------------------------------------------------------
    // 配对面回调（对端来认领 / 来取票）
    // -----------------------------------------------------------------------

    override fun onClaim(body: JSONObject): LanSharedPairingSurface.PairResponse {
        val code = body.optString("code", "")
        val peerDeviceId = body.optString("device_id", "")
        val peerName = body.optString("device_name", "")
        val requested = body.optJSONArray("requested") ?: JSONArray()
        if (code.length != PAIR_CODE_LENGTH) {
            return errorResponse(400, "code_invalid", "配对码不对")
        }
        if (peerDeviceId.isEmpty()) {
            return errorResponse(400, "bad_request", "请求体格式不对")
        }
        // 限流（每对端 device.id 每分钟最多 10 次）。
        if (!allowClaim(peerDeviceId)) {
            return errorResponse(429, "too_many_claims", "尝试过于频繁，请稍后再试")
        }
        // 一次性码（用掉即废 + TTL 120 秒）。
        val pairs = store.loadPairs()
        val pending = pairs.optJSONObject("pending_code")
        if (pending == null) {
            return errorResponse(400, "code_invalid", "配对码不对")
        }
        if (pending.optBoolean("code_used", false)) {
            return errorResponse(409, "code_used", "配对码已被使用")
        }
        if (pending.optString("code", "") != code) {
            return errorResponse(400, "code_invalid", "配对码不对")
        }
        val expiresAt = pending.optString("expires_at", "")
        if (isExpired(expiresAt)) {
            return errorResponse(410, "code_expired", "配对码已过期")
        }
        // 三维白名单（共享授权的硬条件）=> 没进白名单 => 调不动。
        val gate = whitelistGate(peerDeviceId)
        if (gate != null) return gate
        pending.put("code_used", true)
        val claims = pairs.optJSONArray("claims") ?: JSONArray()
        val claim = JSONObject()
        claim.put("claim_id", nextClaimId(claims))
        claim.put("code_masked", maskCode(code))
        claim.put("peer_device_id", peerDeviceId)
        claim.put("peer_name", peerName)
        claim.put("requested", requested)
        claim.put("state", "pending")
        claim.put("created_at", isoOf(System.currentTimeMillis()))
        claim.put("expires_at", expiresAt)
        claims.put(claim)
        pairs.put("claims", claims)
        store.savePairs(pairs)
        audit(
            action = "pair_claim",
            actor = peerDeviceId,
            result = "allowed",
            reason = null,
            pairId = null,
        )
        val out = JSONObject()
        out.put("claim_id", claim.optString("claim_id", ""))
        out.put("state", "pending")
        out.put("expires_at", expiresAt)
        out.put("poll_after_ms", POLL_AFTER_MS)
        return LanSharedPairingSurface.PairResponse(200, out)
    }

    override fun onPoll(claimId: String): LanSharedPairingSurface.PairResponse {
        val pairs = store.loadPairs()
        val claims = pairs.optJSONArray("claims") ?: JSONArray()
        var claim: JSONObject? = null
        for (index in 0 until claims.length()) {
            val item = claims.optJSONObject(index) ?: continue
            if (item.optString("claim_id", "") == claimId) {
                claim = item
                break
            }
        }
        if (claim == null) {
            val out = JSONObject()
            out.put("state", "unknown")
            out.put("ticket", JSONObject.NULL)
            out.put("reason", "claim_not_found")
            return LanSharedPairingSurface.PairResponse(200, out)
        }
        val state = claim.optString("state", "pending")
        if (state == "pending" && isExpired(claim.optString("expires_at", ""))) {
            claim.put("state", "expired")
            store.savePairs(pairs)
            val out = JSONObject()
            out.put("state", "expired")
            out.put("ticket", JSONObject.NULL)
            out.put("reason", "claim_expired")
            return LanSharedPairingSurface.PairResponse(200, out)
        }
        if (state != "granted") {
            val out = JSONObject()
            out.put("state", state)
            out.put("ticket", JSONObject.NULL)
            if (state == "denied") out.put("reason", "owner_denied")
            return LanSharedPairingSurface.PairResponse(200, out)
        }
        val pairId = claim.optString("pair_id", "")
        val record = findPairRecord(pairId)
        val secret = store.getSecret(pairId)
        if (record == null || secret.isNullOrEmpty()) {
            val out = JSONObject()
            out.put("state", "unknown")
            out.put("ticket", JSONObject.NULL)
            out.put("reason", "claim_not_found")
            return LanSharedPairingSurface.PairResponse(200, out)
        }
        val ticket = JSONObject()
        ticket.put("pair_id", pairId)
        ticket.put("pair_secret", secret)
        ticket.put("peer_device_id", record.optString("peer_device_id", ""))
        ticket.put("peer_instance_name", record.optString("peer_instance_name", ""))
        ticket.put("grants", record.optJSONObject("grants") ?: JSONObject())
        ticket.put("issued_at", record.optString("issued_at", ""))
        ticket.put("expires_at", record.optString("expires_at", ""))
        ticket.put("network_scope", networkScope(record))
        val out = JSONObject()
        out.put("state", "granted")
        out.put("ticket", ticket)
        return LanSharedPairingSurface.PairResponse(200, out)
    }

    override fun currentIdentity(): JSONObject {
        val raw = identityBridge.identity(null)
        val out = JSONObject()
        for (key in raw.keys) {
            val value = raw[key]
            out.put(key, value ?: JSONObject.NULL)
        }
        return out
    }

    // -----------------------------------------------------------------------
    // 内部：判定 + 工具
    // -----------------------------------------------------------------------

    /**
     * 三维白名单判定 —— 本机当前网络身份对不对得上那条条目。
     *
     * 缺维 fail-closed（读不到 => 拒绝，不是跳过那一维）。
     */
    private fun whitelistGate(peerDeviceId: String): LanSharedPairingSurface.PairResponse? {
        val table = store.loadTable()
        val entries = table.optJSONArray("entries") ?: JSONArray()
        var matched: JSONObject? = null
        for (index in 0 until entries.length()) {
            val item = entries.optJSONObject(index) ?: continue
            if (item.optString("peer_device_id", "") == peerDeviceId) {
                matched = item
                break
            }
        }
        if (matched == null) {
            return errorResponse(403, "no_entry", "当前网络不在共享白名单")
        }
        if (!matched.optBoolean("enabled", true)) {
            return errorResponse(403, "entry_disabled", "共享白名单条目已停用，共享已暂停")
        }
        val current = currentIdentity()
        val require = matched.optJSONArray("require") ?: JSONArray()
        for (index in 0 until require.length()) {
            val dim = require.optString(index, "")
            if (dim == "cidr") {
                val now = current.optString("cidr", "")
                val allowed = matched.optString("cidr", "")
                if (now.isEmpty() || allowed.isEmpty()) {
                    return errorResponse(403, "identity_unavailable", "读不到当前网络身份")
                }
                if (!cidrContains(allowed, now)) {
                    return errorResponse(403, "cidr_mismatch", "当前网络不在共享白名单")
                }
            }
            if (dim == "ssid") {
                val now = current.optString("ssid", "")
                val allowed = matched.optString("ssid", "")
                if (now.isEmpty() || allowed.isEmpty()) {
                    return errorResponse(403, "identity_unavailable", "读不到当前网络身份")
                }
                if (now != allowed) {
                    return errorResponse(403, "ssid_mismatch", "当前网络不在共享白名单")
                }
            }
        }
        return null
    }

    /** 这一对的网络范围（票据里带给对端看）。 */
    private fun networkScope(record: JSONObject): JSONObject {
        val table = store.loadTable()
        val entries = table.optJSONArray("entries") ?: JSONArray()
        for (index in 0 until entries.length()) {
            val item = entries.optJSONObject(index) ?: continue
            if (item.optString("peer_device_id", "") != record.optString("peer_device_id", "")) {
                continue
            }
            val scope = JSONObject()
            scope.put("mode", "device+cidr+ssid")
            scope.put("cidr", item.optString("cidr", "").takeIf { it.isNotEmpty() } ?: JSONObject.NULL)
            scope.put("ssid", item.optString("ssid", "").takeIf { it.isNotEmpty() } ?: JSONObject.NULL)
            return scope
        }
        val scope = JSONObject()
        scope.put("mode", "device+cidr+ssid")
        scope.put("cidr", JSONObject.NULL)
        scope.put("ssid", JSONObject.NULL)
        return scope
    }

    /**
     * 调用方给的 query ⇒ ⇒ **规范形状**（键 ⇒ 值列表）。
     *
     * ⚠️ 值允许是字符串或字符串列表（多值 query 的形状）⇒ ⇒ 都收进列表里。
     */
    private fun queryPairs(raw: Map<*, *>?): Map<String, List<String>> {
        if (raw == null) return emptyMap()
        val out = LinkedHashMap<String, List<String>>()
        for (entry in raw) {
            val name = entry.key?.toString() ?: continue
            val values = when (val value = entry.value) {
                is List<*> -> value.mapNotNull { it?.toString() }
                is String -> listOf(value)
                null -> listOf("")
                else -> listOf(value.toString())
            }
            out[name] = values
        }
        return out
    }

    /** 认领限流（每对端 device.id 每分钟 10 次）。 */
    private fun allowClaim(peerDeviceId: String): Boolean {
        val now = System.currentTimeMillis()
        val window = claimRate.getOrPut(peerDeviceId) { LongArray(2) }
        synchronized(window) {
            if (now - window[0] > 60_000L) {
                window[0] = now
                window[1] = 0
            }
            if (window[1] >= CLAIM_RATE_LIMIT_PER_MINUTE) return false
            window[1] += 1
            return true
        }
    }

    /** 码打码（审计与列表里都不许漏明文码）。 */
    private fun maskCode(code: String): String {
        if (code.length <= 3) return "***"
        return code.substring(0, 3) + "***"
    }

    /** 生成一枚没被占用的 6 位码。 */
    private fun newPairCode(pairs: JSONObject): String {
        val used = HashSet<String>()
        val pending = pairs.optJSONObject("pending_code")
        if (pending != null && !pending.optBoolean("code_used", false)) {
            used.add(pending.optString("code", ""))
        }
        while (true) {
            val code = String.format(Locale.US, "%06d", (Math.random() * 1_000_000L).toInt())
            if (!used.contains(code)) return code
        }
    }

    /** 下一个配对号（p-0001 那种人读的号）。 */
    private fun nextPairId(pairs: JSONArray): String {
        var max = 0
        for (index in 0 until pairs.length()) {
            val item = pairs.optJSONObject(index) ?: continue
            val id = item.optString("pair_id", "")
            if (!id.startsWith("p-")) continue
            val number = id.substring(2).toIntOrNull() ?: 0
            if (number > max) max = number
        }
        return String.format(Locale.US, "p-%04d", max + 1)
    }

    /** 下一个白名单条目号（与 Dart 侧逐字同形）。 */
    private fun nextEntryId(entries: JSONArray): String {
        var max = 0
        for (index in 0 until entries.length()) {
            val item = entries.optJSONObject(index) ?: continue
            val id = item.optString("id", "")
            if (!id.startsWith("p-")) continue
            val number = id.substring(2).toIntOrNull() ?: 0
            if (number > max) max = number
        }
        return String.format(Locale.US, "p-%04d", max + 1)
    }

    /** 下一个认领号（pc-0001）。 */
    private fun nextClaimId(claims: JSONArray): String {
        var max = 0
        for (index in 0 until claims.length()) {
            val item = claims.optJSONObject(index) ?: continue
            val id = item.optString("claim_id", "")
            if (!id.startsWith("pc-")) continue
            val number = id.substring(3).toIntOrNull() ?: 0
            if (number > max) max = number
        }
        return String.format(Locale.US, "pc-%04d", max + 1)
    }

    private fun findPairRecord(pairId: String): JSONObject? {
        val pairs = store.loadPairs()
        val array = pairs.optJSONArray("pairs") ?: JSONArray()
        for (index in 0 until array.length()) {
            val item = array.optJSONObject(index) ?: continue
            if (item.optString("pair_id", "") == pairId) return item
        }
        return null
    }

    private fun tickets(): JSONArray {
        val pairs = store.loadPairs()
        return pairs.optJSONArray("tickets") ?: JSONArray()
    }

    private fun saveTicket(record: JSONObject) {
        val pairs = store.loadPairs()
        val array = pairs.optJSONArray("tickets") ?: JSONArray()
        val kept = JSONArray()
        for (index in 0 until array.length()) {
            val item = array.optJSONObject(index) ?: continue
            if (item.optString("pair_id", "") == record.optString("pair_id", "")) continue
            kept.put(item)
        }
        kept.put(record)
        pairs.put("tickets", kept)
        store.savePairs(pairs)
    }

    private fun findTicket(peerDeviceId: String): JSONObject? {
        val array = tickets()
        for (index in 0 until array.length()) {
            val item = array.optJSONObject(index) ?: continue
            if (item.optString("peer_device_id", "") == peerDeviceId) return item
        }
        return null
    }

    /** 记住本机 device_id（只有端脑知道 => Dart 侧从 /shadow/v1/identity 取）。 */
    private fun rememberDeviceId(deviceId: String?) {
        if (deviceId.isNullOrEmpty()) return
        val table = store.loadTable()
        if (table.optString("device_id", "") == deviceId) return
        table.put("device_id", deviceId)
        store.saveTable(table)
    }

    /** 审计一条（契约 5.1 的九格；不含任何凭据）。 */
    private fun audit(
        action: String,
        actor: String,
        result: String,
        reason: String?,
        pairId: String?,
        capability: String? = null,
        requestId: String? = null,
        model: String? = null,
    ) {
        val current = currentIdentity()
        val network = JSONObject()
        network.put("kind", current.optString("kind", "unknown"))
        network.put("ssid", current.optString("ssid", "").takeIf { it.isNotEmpty() } ?: JSONObject.NULL)
        network.put("cidr", current.optString("cidr", "").takeIf { it.isNotEmpty() } ?: JSONObject.NULL)
        network.put("ssid_present", !current.optString("ssid", "").isEmpty())
        val record = JSONObject()
        record.put("at", isoOf(System.currentTimeMillis()))
        record.put("actor", actor)
        record.put("action", action)
        record.put("capability", capability ?: JSONObject.NULL)
        record.put("result", result)
        record.put("reason", reason ?: JSONObject.NULL)
        record.put("network", network)
        record.put("pair_id", pairId ?: JSONObject.NULL)
        record.put("request_id", requestId ?: JSONObject.NULL)
        record.put("model", model ?: JSONObject.NULL)
        store.appendAudit(record)
    }

    /** 错误响应（两格形状：中文 error + 机器代号 reason）。 */
    private fun errorResponse(
        status: Int,
        reason: String,
        message: String,
    ): LanSharedPairingSurface.PairResponse {
        val body = JSONObject()
        body.put("error", message)
        body.put("reason", reason)
        return LanSharedPairingSurface.PairResponse(status, body)
    }

    /** RFC3339 UTC（契约 2.2 那一格）。 */
    private fun isoOf(millis: Long): String {
        val format = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US)
        format.timeZone = TimeZone.getTimeZone("UTC")
        return format.format(Date(millis))
    }

    private fun isExpired(iso: String): Boolean {
        if (iso.isEmpty()) return true
        return try {
            val format = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US)
            format.timeZone = TimeZone.getTimeZone("UTC")
            val at = format.parse(iso)?.time ?: return true
            at < System.currentTimeMillis()
        } catch (e: Exception) {
            true
        }
    }

    /** 网段包含判定（掩码比较，与 Dart 侧逐字同形）。 */
    private fun cidrContains(network: String, address: String): Boolean {
        val net = parseCidr(network) ?: return false
        val addr = parseCidr(address) ?: return false
        val mask = if (net.second == 0) 0 else (0xFFFFFFFFL shl (32 - net.second)) and 0xFFFFFFFFL
        return (net.first and mask) == (addr.first and mask)
    }

    private fun parseCidr(raw: String): Pair<Long, Int>? {
        val parts = raw.trim().split("/")
        if (parts.size != 2) return null
        val octets = parts[0].split(".")
        if (octets.size != 4) return null
        var value = 0L
        for (octet in octets) {
            val number = octet.toIntOrNull() ?: return null
            if (number < 0 || number > 255) return null
            value = (value shl 8) or number.toLong()
        }
        val prefix = parts[1].toIntOrNull() ?: return null
        if (prefix < 0 || prefix > 32) return null
        return Pair(value, prefix)
    }

    private fun baseUrl(host: String, port: Int): String = "http://" + host + ":" + port

    /** 一次 HTTP 请求（明文 HTTP —— 简单模式没有 TLS，这是已知边界）。 */
    private fun httpJson(
        method: String,
        url: String,
        body: JSONObject?,
        headers: Map<String, String>?,
        rawBody: ByteArray? = null,
    ): HttpResult {
        var connection: HttpURLConnection? = null
        return try {
            connection = (URL(url).openConnection() as HttpURLConnection).apply {
                requestMethod = method
                connectTimeout = 5000
                readTimeout = 15000
                setRequestProperty("Content-Type", "application/json")
                for ((name, value) in headers.orEmpty()) {
                    setRequestProperty(name, value)
                }
                if (body != null || rawBody != null) {
                    doOutput = true
                }
            }
            val payload = rawBody ?: body?.toString()?.toByteArray(Charsets.UTF_8)
            if (payload != null) {
                connection.outputStream.use { it.write(payload) }
            }
            val status = connection.responseCode
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val text = StringBuilder()
            if (stream != null) {
                BufferedReader(InputStreamReader(stream, Charsets.UTF_8)).use { reader ->
                    var line = reader.readLine()
                    while (line != null) {
                        text.append(line)
                        line = reader.readLine()
                    }
                }
            }
            val parsed = try {
                if (text.isEmpty()) JSONObject() else JSONObject(text.toString())
            } catch (e: Exception) {
                JSONObject()
            }
            HttpResult(status, parsed)
        } catch (e: Exception) {
            HttpResult(0, JSONObject())
        } finally {
            try {
                connection?.disconnect()
            } catch (e: Exception) {
                // 断开失败不影响结果。
            }
        }
    }

    /** 一次 HTTP 的结果（状态码 + JSON 体）。 */
    private data class HttpResult(val status: Int, val body: JSONObject)

    /**
     * 把一个值转成 **Flutter 标准通道认识的形状**（Map / List / 标量）。
     *
     * ⚠️ **为什么必须有这一格** —— Flutter 的 `StandardMessageCodec` 只认
     *   null／布尔／整数／长整数／双精度／字符串／字节数组／列表／映射
     * ⇒ ⇒ **它不认 `org.json.JSONObject`**
     * ⇒ ⇒ 直接 `result.success(jsonObject)` 会在**编解码那一跳**抛
     *   「Unsupported value: … of type class org.json.JSONObject」
     * ⇒ ⇒ Dart 侧收到的是**错误信封**（不是那一格的数据）
     * ⇒ ⇒ 界面显示裸错，**而原生那一格其实已经做完了**
     *   （共享面已经起起来、开关已经落盘）⇒ ⇒ **失败长得像成功**。
     *
     * ⚠️ **JSON null 那一格** —— `JSONObject.NULL` 必须落成 `null`
     *   （原样送出去 ⇒ ⇒ 通道照样不认 ⇒ ⇒ 同一个坑）。
     *
     * ⚠️ **Float 不认** —— 标准通道只认双精度 ⇒ ⇒ Float 一律升成 Double。
     */
    private fun jsonToChannel(value: Any?): Any? = when (value) {
        null -> null
        JSONObject.NULL -> null
        is JSONObject -> {
            val out = LinkedHashMap<String, Any?>()
            for (key in value.keys()) {
                out[key] = jsonToChannel(value.opt(key))
            }
            out
        }
        is JSONArray -> {
            val out = ArrayList<Any?>()
            for (index in 0 until value.length()) {
                out.add(jsonToChannel(value.opt(index)))
            }
            out
        }
        is Float -> value.toDouble()
        is Map<*, *> -> {
            val out = LinkedHashMap<String, Any?>()
            for ((key, item) in value) {
                out[key?.toString() ?: ""] = jsonToChannel(item)
            }
            out
        }
        is List<*> -> value.map { jsonToChannel(it) }
        else -> value
    }

    /** 回到主线程回话（MethodChannel 的结果必须在主线程回）。 */
    private fun reply(result: MethodChannel.Result, block: () -> JSONObject) {
        main.post {
            try {
                result.success(jsonToChannel(block()))
            } catch (e: Exception) {
                result.error("OP_FAILED", e.message ?: "这一格失败了", null)
            }
        }
    }
}

