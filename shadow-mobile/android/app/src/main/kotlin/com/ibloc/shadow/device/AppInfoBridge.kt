package com.ibloc.shadow.device

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import com.ibloc.shadow.BuildConfig
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel

/// **应用信息桥**（2026-12-21）—— 设置页「系统与诊断」那张卡读的面。
///
/// 用户原话：「桌面端设置 系统中增加 当前应用版本 构建时间等信息」⇒ ⇒
/// 移动端同一刀跟上（桌面端那半是 `app_info.rs`，这一半是宿主）。
///
/// ## ⚠️ 真相源各归各家（桥只搬真值，不猜）
///
/// · **版本名／版本号** → `PackageManager`（= pubspec.yaml 的 `version`，
///   Flutter 构建时写进 manifest）⇒ ⇒ 改版本只改 pubspec 一处；
///   ⚠️ 用 `context.packageName` 读（debug 变体是 `.devicetest` 后缀的
///   **另一个包** ⇒ 读死包名会拿错包）；
/// · **构建时间／构建提交** → `BuildConfig`（`app/build.gradle.kts` 在
///   构建期打进去；env `SHADOW_BUILD_TIME`／`SHADOW_BUILD_COMMIT` 可覆盖，
///   取不到提交时**诚实写 `unknown`**，不许编一个）；
/// · **系统档／ABI** → `Build.VERSION`／`Build.SUPPORTED_ABIS`。
///
/// ## ⚠️ 纯只读、零权限
///
/// 这张面**不需要任何权限**，也**不落任何状态** —— 读多少次都一样
/// （构建事实是编译期定死的，不是运行期能变的）。
class AppInfoBridge(private val context: Context) {

    fun handle(call: MethodCall, result: MethodChannel.Result) {
        when (call.method) {
            "getAppInfo" -> result.success(buildInfo())
            else -> result.notImplemented()
        }
    }

    private fun buildInfo(): Map<String, Any> {
        // ⚠️ **packageName 用运行期的这一个** —— debug 档是 `.devicetest`
        //    后缀的另一个包（见 app/build.gradle.kts 的 applicationIdSuffix）。
        val pm = context.packageManager
        val pkg = runCatching { pm.getPackageInfo(context.packageName, 0) }.getOrNull()
        return mapOf(
            "version" to (pkg?.versionName ?: "unknown"),
            // longVersionCode：versionCode 在 API 28 起是 long（本包 minSdk 24
            // ⇒ 可能撞 28+ 的 long 值 ⇒ 用 long 版拿全）。
            "versionCode" to (pkg?.longVersionCode ?: 0L),
            "packageName" to context.packageName,
            "buildTime" to BuildConfig.SHADOW_BUILD_TIME,
            "buildCommit" to BuildConfig.SHADOW_BUILD_COMMIT,
            "sdkInt" to Build.VERSION.SDK_INT,
            // SUPPORTED_ABIS[0] 是**首选 ABI**（64 位优先）—— 与 jniLibs
            // 只带 arm64-v8a 的口径一致。
            "abi" to (Build.SUPPORTED_ABIS.firstOrNull() ?: "unknown"),
        )
    }
}
