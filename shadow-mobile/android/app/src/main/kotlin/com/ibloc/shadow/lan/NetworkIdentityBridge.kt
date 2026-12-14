package com.ibloc.shadow.lan

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.wifi.WifiManager
import android.os.Build
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import java.net.Inet4Address

/**
 * 「这台设备现在在哪个网络上」—— 局域网大脑共享那一维的**事实来源**。
 *
 * ## 它答什么
 *
 * 返回当前网络的身份：**SSID**（Wi-Fi 名字）／**网段**（CIDR）／**传输类型**。
 * 身份是「白名单三维」里的两维（设备那一维由端脑的账号身份提供）。
 *
 * ## ⚠️ 为什么读 SSID 要权限（而 Android 13+ 不需要位置权限）
 *
 * * **Android 13（API 33）及以上** —— 邻近 Wi-Fi 设备权限就够，**不需要**
 *   位置权限 ⇒ ⇒ 这一档**不碰定位**。
 * * **Android 12（API 32）及以下** —— 平台规定：读 Wi-Fi 名字**必须**有
 *   位置权限 ⇒ ⇒ 这一档是**用户裁定的例外**（manifest 里用
 *   `maxSdkVersion="32"` 把它**限死在 ≤12** ⇒ ⇒ 13+ 的设备**永远拿不到**）。
 * * **用户拒绝** —— **降级**，不是放行、也不是崩：SSID 读不到 ⇒ ⇒ 那一格报
 *   `null` ⇒ ⇒ 白名单条目**不再要求 SSID 那一维**（只要求设备 + 网段）⇒ ⇒
 *   界面**明说**「读不到 Wi-Fi 名称 → 只能按网段判定」。
 *
 * ## ⚠️ 为什么蜂窝与 VPN 一律 `cidr = null`（fail-closed）
 *
 * 蜂窝的网段**永远不是**家里的 Wi-Fi 网段；VPN 的 link address 是**隧道那头**
 * 的虚拟地址（比如 10.8.0.2/32），也不是用户以为的那个局域网 ⇒ ⇒ 两者都
 * **不许**参与网段匹配 ⇒ ⇒ 否则一条 Wi-Fi 网段白名单会被一条蜂窝/VPN 链路
 * 意外命中。
 */
class NetworkIdentityBridge(private val context: Context) {

    companion object {
        /** 传输类型词表 —— 与桌面端 / 大脑仓的 `NetKind` **逐字同形**。 */
        const val KIND_WIFI = "wifi"
        const val KIND_ETHERNET = "ethernet"
        const val KIND_CELLULAR = "cellular"
        const val KIND_VPN = "vpn"
        const val KIND_UNKNOWN = "unknown"

        /** Android 13（API 33）起读 SSID 用的邻近 Wi-Fi 权限。 */
        const val PERM_NEARBY_WIFI = "ACCESS_NEARBY_WIFI_DEVICES"

        /** Android 12 及以下读 SSID 必须的位置权限（**限 ≤12**）。 */
        const val PERM_FINE_LOCATION = "ACCESS_FINE_LOCATION"

        /** 系统**拒绝**给 Wi-Fi 名字时给的那句占位符。 */
        private const val UNKNOWN_SSID = "<unknown ssid>"

        /**
         * 运行期权限申请的 request code —— **自家一个**，不与设备数据那族
         * （DeviceDataBridge）撞号 ⇒ ⇒ 两个通道各管各的回调。
         */
        private const val REQUEST_SSID_PERMISSION = 0x51A0
    }

    /** 本次进程里**已经弹过一次** SSID 权限 ⇒ ⇒ 不重复打扰用户。 */
    private var permissionRequested = false

    /**
     * 当前网络身份。
     *
     * @param activity 用来弹运行期权限框（**可空** ⇒ ⇒ 读不到就只降级，不弹）。
     * @return `{ ssid, cidr, kind, device_id }`
     */
    fun identity(activity: Activity?): Map<String, Any?> {
        val connectivity =
            context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
        val network = connectivity?.activeNetwork
        val capabilities = network?.let { connectivity.getNetworkCapabilities(it) }
        val kind = kindOf(capabilities)
        return mapOf(
            "ssid" to if (kind == KIND_WIFI) readSsid(activity) else null,
            "cidr" to cidrOf(connectivity, network, kind),
            "kind" to kind,
            // ⚠️ **设备身份只有端脑有**（账号身份 = `AccountIdentity::device_id`）
            // ⇒ ⇒ 原生这一格给 null ⇒ ⇒ Dart 从 `/shadow/v1/identity` 取
            // （同一把钥匙、同一份真相）⇒ ⇒ **不需要新增 JNI 符号**。
            "device_id" to null,
        )
    }

    /** 传输类型 —— **VPN 优先**（VPN 起来以后 active network 就是它）。 */
    private fun kindOf(capabilities: NetworkCapabilities?): String {
        if (capabilities == null) return KIND_UNKNOWN
        return when {
            capabilities.hasTransport(NetworkCapabilities.TRANSPORT_VPN) -> KIND_VPN
            capabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> KIND_WIFI
            capabilities.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> KIND_ETHERNET
            capabilities.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> KIND_CELLULAR
            else -> KIND_UNKNOWN
        }
    }

    /**
     * 当前网段（CIDR）—— 只取**活动传输**的那一个 IPv4 地址 + 前缀长度。
     *
     * ⚠️ 蜂窝与 VPN 一律 `null`（见类注释的 fail-closed 那段）。
     */
    private fun cidrOf(
        connectivity: ConnectivityManager?,
        network: Network?,
        kind: String,
    ): String? {
        if (connectivity == null || network == null) return null
        if (kind == KIND_CELLULAR || kind == KIND_VPN) return null
        val properties = try {
            connectivity.getLinkProperties(network)
        } catch (e: SecurityException) {
            null
        } ?: return null
        for (address in properties.linkAddresses) {
            val inet = address.address
            if (inet is Inet4Address) {
                val host = inet.hostAddress ?: continue
                return "$host/${address.prefixLength}"
            }
        }
        return null
    }

    /**
     * 当前 Wi-Fi 名字 —— **拿不到就是 null**（不许抛、不许编）。
     *
     * ① 权限没批 ⇒ ⇒ **弹一次**系统框（用户拒绝 ⇒ 下一行直接降级）；
     * ② 权限批了但系统仍不给 ⇒ ⇒ 一样降级。
     */
    private fun readSsid(activity: Activity?): String? {
        val wifi = context.applicationContext
            .getSystemService(Context.WIFI_SERVICE) as? WifiManager ?: return null
        val permission = requiredSsidPermission()
        if (ContextCompat.checkSelfPermission(context, permission)
            != PackageManager.PERMISSION_GRANTED
        ) {
            // ⚠️ **还没批** ⇒ ⇒ 先弹一次框（最多一次），这一轮**读不到**。
            requestSsidPermission(activity, permission)
            return null
        }
        @Suppress("DEPRECATION")
        val raw = try {
            wifi.connectionInfo?.ssid
        } catch (e: SecurityException) {
            null
        }
        return cleanSsid(raw)
    }

    /** 这一档读 SSID **要哪一条**权限 —— **按系统版本分家**。 */
    private fun requiredSsidPermission(): String {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            PERM_NEARBY_WIFI
        } else {
            PERM_FINE_LOCATION
        }
    }

    /** 弹一次运行期权限框（**最多一次** ⇒ ⇒ 不反复打扰用户）。 */
    private fun requestSsidPermission(activity: Activity?, permission: String) {
        if (activity == null) return
        if (permissionRequested) return
        permissionRequested = true
        ActivityCompat.requestPermissions(
            activity,
            arrayOf(permission),
            REQUEST_SSID_PERMISSION,
        )
    }

    /**
     * 清掉 SSID 外面那层引号（平台给的是 `"HomeWiFi"`）⇒ ⇒ 并把
     * `<unknown ssid>`（系统**拒绝**给名字时给的那句）**当成没有**。
     */
    private fun cleanSsid(raw: String?): String? {
        if (raw == null) return null
        var value = raw.trim()
        if (value.length >= 2 && value.startsWith("\"") && value.endsWith("\"")) {
            value = value.substring(1, value.length - 1)
        }
        if (value.isEmpty()) return null
        if (value == UNKNOWN_SSID) return null
        return value
    }
}