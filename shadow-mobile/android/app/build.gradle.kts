// ⚠️ **这两行 import 是必需的**（2026-12-13 编译实测）：
//    · `java` 在 build 脚本里是 **Android 的 java 扩展** ⇒ ⇒ `java.util.Properties`
//      会被遮蔽成「扩展上的 util 属性」⇒ ⇒ **Unresolved reference: util**；
//    · `TaskExecutionGraph.whenReady` 的参数类型是 **Closure** ⇒ ⇒ 从 Kotlin
//      直接传 lambda **推不出类型** ⇒ ⇒ 必须显式包一层 `Action`。
import java.util.Properties

// ⚠️ **这几个 import 也是必需的**（2026-12-21 编译实测）—— 同一个坑：
//    build 脚本里的 `java.time` 会被 Android 的 `java` 扩展遮蔽
//    ⇒ ⇒ 「Unresolved reference: time」⇒ ⇒ 与上面 `java.util.Properties`
//    同款修法：**顶上显式 import**，正文里用短名。
import java.time.ZoneOffset
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter

plugins {
    id("com.android.application")

    id("kotlin-android")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

// ══════════════════════════════════════════════════════════════════════════
// release 策略（2026-12-13，用户逐字：「后续打包的 release 版本不会删除
// 用户的数据就可以了」）
// ══════════════════════════════════════════════════════════════════════════

/**
 * **构建地板** —— 本分支的 versionCode **不能低于**它。
 *
 * ⚠️ **它是「构建期」的那道**：写在 `defaultConfig` 的 `require(...)` 里
 *    ⇒ ⇒ 版本位被改小 ⇒ ⇒ **连 debug 包都编不出来**。
 * ⚠️ **它不能高于本分支自己的 versionCode** ⇒ ⇒ 否则这条断言会**自己咬自己**
 *    （构建期就红 ⇒ ⇒ 连 debug 包都出不来）。
 *
 * ⚠️ **为什么这里是 1**：本分支携带 **versionCode = 1**（家族第一个**正式**
 *    发布）⇒ ⇒ 地板必须 **≤ 1** ⇒ ⇒ 地板自身不会把这一版咬死。
 */
val minVersionCode = 1

/**
 * **已正式发布的版本** —— 「发布地板」的基数。
 *
 * ⚠️ **口径（2026-12-13 用户裁决）**：**「已发布」只数正式签名的发布**。
 *    设备上那个 debug 签名的 `0.0.1+2`（实测：versionCode=2 /
 *    versionName=0.0.1 / 证书 `CN=Android Debug`）**从未作为正式发布发出去过**
 *    ⇒ ⇒ **不计入** ⇒ ⇒ 家族第一个正式发布从 **0** 起算
 *    ⇒ ⇒ 首个正式包携带 **versionCode = 1**（与版本名 `0.0.1` 起步一一对应）。
 *
 * ⚠️ **为什么这一格是 0 而不是 2**：「发布地板」要回答的是
 *    「下一个**正式发布**版的 versionCode 至少是多少」
 *    ⇒ ⇒ 基数必须是**正式发出去过的最大 versionCode**
 *    ⇒ ⇒ 而那一个（debug 签名的 2）**没发出去过**。
 */
val publishedVersionCode = 0

/**
 * **发布地板** —— 必须**严格大于**已正式发布的版本 ⇒ ⇒ **1**。
 *
 * ⚠️ **构建地板 ≤ 发布地板**：
 *   · `minVersionCode = 1` ⇒ ⇒ **本分支能构建**（断言在 defaultConfig）；
 *   · `minReleaseVersionCode = 1` ⇒ ⇒ 本分支的 versionCode=1 **刚好达标**
 *     （断言在下面那道「发布地板」里，只在**真的要出 release 包**时才触发）。
 * ⇒ ⇒ **这一版发出去之后** `publishedVersionCode` 才变成 **1**
 *   ⇒ ⇒ 下一版的发布地板才是 **2**（versionCode 硬约束：
 *   **≥ 已正式发布过的最大 versionCode + 1**）。
 */
val minReleaseVersionCode = publishedVersionCode + 1

/**
 * **keystore.properties 的位置**
 —— **不进 git**（仓根 .gitignore 已收）。
 *
 * 覆盖顺序：`-PshadowKeyProperties=<路径>` → 环境变量 `SHADOW_KEY_PROPERTIES`
 * → 默认 `android/app/key.properties`。
 *
 * ⚠️ 文件里**只有路径与密码**，keystore 本体另放（也不进 git）——
 * 做法见 docs/superpowers/architecture/2026-12-13-release-data-safety.md。
 */
// ⚠️ **这里用 `project.file`（＝ `:app` 目录），不是 `rootProject.file`**
//    （那会指向 `android/`）⇒ ⇒ **两边必须同一个目录**：文档写的、用户配的、
//    这里读的是**同一个** `shadow-mobile/android/app/key.properties`。
//    （2026-12-13 复核时发现的洞：原来读的是 `android/key.properties`，
//    而文档让用户配在 `android/app/` ⇒ ⇒ 用户照文档配好了，Gradle 却说
//    「材料不齐」⇒ ⇒ 构建红 ⇒ ⇒ 用户以为自己配错了。）
val keystorePropertiesFile = project.file(
    (project.findProperty("shadowKeyProperties") as String?)
        ?: System.getenv("SHADOW_KEY_PROPERTIES")
        ?: "key.properties"
)

val keystoreProperties = Properties().apply {
    if (keystorePropertiesFile.exists()) {
        keystorePropertiesFile.inputStream().use { load(it) }
    }
}

/**
 * **签名材料的取值** —— **环境变量优先**，properties 文件次之。
 *
 * ⚠️ **为什么要环境变量这一条**（2026-12-13，正式签名那一刀）：
 *   CI 里的 keystore 来自 **secret** ⇒ ⇒ 口令**不能落成文件**
 *   ⇒ ⇒ 只能用环境变量传进来。
 *   本机则可用**仓外**（且被 .gitignore 挡住）的 properties 文件。
 *
 * ⚠️ **优先级：环境变量 > properties 文件** ⇒ ⇒ CI 的 secret 不会被
 *   本机上的一份旧 properties 文件悄悄盖住。
 *
 * ⚠️ **四项缺一不可** —— 少任何一项 ⇒ ⇒ `hasReleaseKeystore=false`
 *   ⇒ ⇒ release 构建**抛错**（**不回退 debug 签名**）。
 */
val releaseStoreFile = (System.getenv("SHADOW_KEYSTORE_FILE")
    ?: keystoreProperties.getProperty("storeFile"))?.takeIf { it.isNotBlank() }
val releaseStorePassword = (System.getenv("SHADOW_KEYSTORE_PASSWORD")
    ?: keystoreProperties.getProperty("storePassword"))?.takeIf { it.isNotBlank() }
val releaseKeyAlias = (System.getenv("SHADOW_KEY_ALIAS")
    ?: keystoreProperties.getProperty("keyAlias"))?.takeIf { it.isNotBlank() }
val releaseKeyPassword = (System.getenv("SHADOW_KEY_PASSWORD")
    ?: keystoreProperties.getProperty("keyPassword"))?.takeIf { it.isNotBlank() }

/** **正式签名材料齐了吗** —— 四项缺一不可。 */
val hasReleaseKeystore = releaseStoreFile != null
    && releaseStorePassword != null
    && releaseKeyAlias != null
    && releaseKeyPassword != null

/**
 * **显式放行「debug 签名的 release 包」** —— 只给本机自测用。
 *
 * ⚠️ 它是**逃生门**，不是默认：默认路径下没有正式签名 ⇒ ⇒ **构建失败**
 * （悄悄回退 ＝ 又发出去一个 debug 签名的包 ＝ 把用户的记忆推向那次
 * 必然的丢失）。
 */
val allowDebugSignedRelease =
    (project.findProperty("shadowAllowDebugSignedRelease") as String?) == "true"

/**
 * **发布地板的两道硬断言** —— 只在**真的要出 release 包**时才触发。
 *
 * ⚠️ **为什么不在配置期抛**（2026-12-13 复核后改）：
 *   原来那条「没有 keystore ⇒ ⇒ 抛 GradleException」写在 buildTypes 里 ⇒ ⇒
 *   **配置期就会执行** ⇒ ⇒ **连 debug 包都编不出来** ⇒ ⇒ 「debug 包只留
 *   本机开发用」这句话就落空了。⇒ ⇒ 挪到这里：**只有真的要出 release 包**
 *   时才拦 ⇒ ⇒ debug／自测包照常能构建。
 *
 * ⚠️ **第一道：正式签名** —— 没有正式签名、也没放行逃生门 ⇒ ⇒ **拒绝出包**
 *   （Android 换签名必须先卸载 ⇒ ⇒ 卸载 ＝ 记忆/身份/密钥全丢）。
 * ⚠️ **第二道：versionCode 严格大于已发布版本** —— 覆盖安装要求严格递增。
 */
/* ── 发布地板（release floor）BEGIN ── */
/**
 * **这次是不是要出 release 包** —— 靠**请求的任务名**判定。
 *
 * ⚠️ **为什么不用 `taskGraph.whenReady`**（2026-12-13 编译实测）：Kotlin DSL
 *    里 `whenReady` 有 Closure 与 Action 两个重载 ⇒ ⇒ 直接传 lambda 会被推成
 *    Closure 重载 ⇒ ⇒ **编译不过**（"Closure<(raw) Any!>! was expected"）；
 *    包成 `Action<TaskExecutionGraph> { … }` 也推不出参数类型 ⇒ ⇒
 *    ⇒ ⇒ 改用**配置期**判「请求的任务名」⇒ ⇒ 简单、可编译、够用。
 *
 * ⚠️ **任务名的逐字来源**：flutter_tools 的 `_taskFor('assemble', …)` ⇒ ⇒
 *    出 APK 是 `assembleRelease`、出 AAB 是 `bundleRelease` ⇒ ⇒ 认这两个；
 *    另把聚合任务 `assemble`／`build` 也算成「要出 release」（**保守**：
 *    它们确实会连带构建 release 变体 ⇒ ⇒ 不能放过）。
 */
val releaseRequested = gradle.startParameter.taskNames.any { n ->
    val t = n.substringAfterLast(":")
    t.equals("build", ignoreCase = true) ||
        t.equals("assemble", ignoreCase = true) ||
        ((t.startsWith("assemble") || t.startsWith("bundle") || t.startsWith("package")) &&
            t.contains("Release", ignoreCase = true))
}

if (releaseRequested) {
    // 第一道：**正式签名** —— 没有正式签名、也没放行逃生门 ⇒ ⇒ 拒绝出包。
    if (!hasReleaseKeystore && !allowDebugSignedRelease) {
        throw GradleException(
            "release 签名未配置 —— 拒绝产出一个 debug 签名的 release 包。\n" +
            "  为什么：Android 换签名必须先卸载 ⇒ ⇒ 卸载 ＝ 记忆/身份/密钥全丢。\n" +
            "  怎么办：按 docs/superpowers/architecture/2026-12-13-release-data-safety.md\n" +
            "  的「正式签名方案」生成 keystore.properties 与 keystore（**不入 git**），\n" +
            "  再重跑。仅本机自测可用 -PshadowAllowDebugSignedRelease=true 放行（会打警告）。"
        )
    }
    // 第二道：**versionCode 严格大于已发布版本** —— 覆盖安装要求严格递增。
    if (flutter.versionCode < minReleaseVersionCode) {
        throw GradleException(
            "release 包的 versionCode 必须 ≥ $minReleaseVersionCode（已发布的是 $publishedVersionCode）" +
            " —— 现在是 ${flutter.versionCode}。\n" +
            "  为什么：覆盖安装要求 versionCode 严格递增 ⇒ ⇒ 否则装不上（被拒）。\n" +
            "  怎么办：把 shadow-mobile/pubspec.yaml 的 version 抬到 ≥ $minReleaseVersionCode" +
            "（versionName 保持 0.0.1），再重跑。"
        )
    }
}
/* ── 发布地板（release floor）END ── */

// ══════════════════════════════════════════════════════════════════════════
// 「应用信息」卡（设置 → 系统与诊断）的编译期事实（2026-12-21）
// ══════════════════════════════════════════════════════════════════════════

/**
 * **构建时间（UTC）** —— 环境变量可覆盖（可复现构建注入固定值）；
 * 默认值 = gradle 配置那一刻的 UTC（ISO 8601 形状）。
 */
val shadowBuildTime = System.getenv("SHADOW_BUILD_TIME")
    ?: ZonedDateTime.now(ZoneOffset.UTC)
        .format(DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss'Z'"))

/**
 * **构建提交（git 短哈希）** —— 环境变量优先；取不到（无 .git／git 不在
 * PATH）⇒ 诚实写 `unknown`，**不许让构建红**，也不许编一个假哈希。
 */
val shadowBuildCommit = System.getenv("SHADOW_BUILD_COMMIT") ?: run {
    try {
        val process = ProcessBuilder("git", "rev-parse", "--short", "HEAD")
            .directory(rootProject.projectDir)
            .start()
        val out = process.inputStream.bufferedReader().readText().trim()
        if (process.waitFor() == 0 && out.isNotEmpty()) out else "unknown"
    } catch (_: Exception) {
        "unknown"
    }
}

android {
    namespace = "com.ibloc.shadow"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = "30.0.14904198"

    // 「应用信息」卡要读 BuildConfig 的两枚编译期字段（构建时间／构建提交）
    // ⇒ ⇒ AGP 8 默认不生成 BuildConfig，必须显式开。
    buildFeatures {
        buildConfig = true
    }

    // 移动端实际支持的 ABI —— 取值必须与 android/app/src/main/jniLibs/ 下
    // 实际有哪些 ABI 的原生库一致。
    //
    // 为什么必须**同时**设 defaultConfig 和每个 buildType：
    // Flutter 的 Gradle 插件在「插件 apply 阶段」（也就是本文件的 android {}
    // 块被求值**之前**）给每个 buildType 写死了 DEFAULT_PLATFORMS
    // （arm64-v8a / armeabi-v7a / x86_64），而 buildType 上的 abiFilters
    // 会**覆盖** defaultConfig 的。只在 defaultConfig 写，哪怕写对了，
    // 也拦不住插件那三个。
    //
    // 为什么在意这个：APK 宣称支持一个 ABI、而包里没有那个 ABI 的原生
    // 运行时 = 那些设备**装得上**（badging 的 native-code 是声明值），
    // 但那个运行时根本不存在，表现为功能整个消失。
    //
    // ⚠️ **2026-11-11 订正**：上面那句「只构建 arm64-v8a 与 x86_64 两份」
    // **是错的** —— 端脑运行时**只入库存了 arm64-v8a 一份**（jniLibs 下只有
    // arm64-v8a/）。而 x86_64 之所以仍出现在 APK 里，是**引擎/插件/CMake**
    // 带来的那 9 个库（libflutter.so 等）**凑**出来的 ⇒ ⇒ APK 逐字声明
    // `native-code: 'arm64-v8a' 'x86_64'`，而 `lib/x86_64/` 里**没有**
    // libencephalon.so ⇒ ⇒ **x86_64 设备装得上、脑面却整个消失**
    // （Kotlin 把 UnsatisfiedLinkError catch 掉 ⇒ ⇒ **失败长得像成功**）。
    // ⇒ ⇒ 所以**只声明真正有运行时的那一个** —— x86_64 设备改走
    // `INSTALL_FAILED_NO_MATCHING_ABIS`（**失败长得像失败**）。
    // ⇒ ⇒ 要恢复 x86_64 声明的前提是：把 x86_64 的端脑运行时**编出来**
    // （encephalon/scripts/build-android.ps1 有 x86_64 目标，✅ 59.1 MB）
    // **并**把同目录的随包库补齐（libc++_shared.so）。
    //
    // **armeabi-v7a 暂不做**（2026-10-29 决定）—— 背景：阻断
    // 是 cranelift-codegen（wasmtime 的代码生成器）：
    // "no supported isa found for arch `armv7`"。见 encephalon 仓
    // scripts/README.md。
    //
    // ⚠️ 2026-11-01 记一笔差点成真的事：`mobile` feature **试过**带上
    // hippocampus（用户拍板：手机上的会话要落在本机，不能随 App 重启
    // 消失），真机实测**被平台挡住**了 —— Lance 发布文件靠 `fs::hard_link`，
    // 而 Android 的 SELinux **不允许 App 在自己的数据目录里建硬链接**
    // ⇒ ⇒ 端脑直接起不来 ⇒ ⇒ 移动端改用**文件版**会话存储（端脑侧见
    // encephalon/AGENTS.md ㋞ 条）⇒ ⇒ `mobile` 不带 hippocampus，
    // .so 也就留在 159 MB。
    // ⇒ ⇒ 若将来要恢复 hippocampus，armv7 就会多一个阻断：上游
    // lance-core 的 32 位 ARM SIMD 探针（它的 `#[cfg]` 只有 aarch64 /
    // x86_64 / loongarch64 三支，没有 `target_arch = "arm"` ⇒ 32 位 ARM
    // 上闭包体被编译掉、返回 `()` 而不是 `SimdSupport`）。
    val supportedAbis = listOf("arm64-v8a")

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = JavaVersion.VERSION_17.toString()
    }

    // ── 正式签名（2026-12-13）───────────────────────────────────────────
    // ⚠️ **只在材料齐了的时候才建** —— 没有它，release 构建会**失败**
    //    （见下面 buildTypes 里的说明），而不是悄悄用 debug key。
    signingConfigs {
        if (hasReleaseKeystore) {
            create("release") {
                storeFile = file(releaseStoreFile!!)
                storePassword = releaseStorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
            }
        }
    }

    defaultConfig {
        applicationId = "com.ibloc.shadow"
        // 最低支持 **Android 7.0（API 24）**。
        //
        // 历史一：钉 31 时 Android 11 设备根本装不上（`INSTALL_FAILED_OLDER_SDK`）⇒
        // 2026-10-31 降到 30 实测：构建无依赖要求 31、整条链在 Android 11 全部跑通。
        // 历史二：2026-11-07 降到 24 —— MI MAX 2（Android 7.1.1 / API 25）兼容尝试。
        // 依赖层读数：插件全链最大 minSdk = 24（image_picker_android / url_launcher_android
        // 等）、litertlm-android AAR = 23 ⇒ 没有依赖顶到 25 以上。
        // ⚠️ 原生库档位：encephalon/scripts/build-android.ps1 的交叉目标 API 是 **21**
        // （低于 24 ⇒ libencephalon.so 理论上不引用更高档的 libc 符号）；
        // API 24/25 上的 dlopen/符号实际读数以真机为准（闸B）。
        minSdk = 24
        targetSdk = flutter.targetSdkVersion
        versionCode = flutter.versionCode
        versionName = flutter.versionName

        // 「应用信息」卡（device/AppInfoBridge.kt）读的两枚编译期事实。
        // 版本名／版本号不走这里 —— 它们已经从 pubspec 经 flutter.versionName
        // /versionCode 进了 manifest（真相源只认 pubspec 一处）。
        buildConfigField("String", "SHADOW_BUILD_TIME", "\"$shadowBuildTime\"")
        buildConfigField("String", "SHADOW_BUILD_COMMIT", "\"$shadowBuildCommit\"")

        // ⚠️ **versionCode 严格递增**（2026-12-13）—— 这一格是「装得上」的
        //    那一格：`adb install -r` 要求新包 versionCode **更高**。
        //    ⚠️ 写成**断言**而不是注释 —— 忘了抬地板 ⇒ ⇒ 当场红。
        require(flutter.versionCode >= minVersionCode) {
            "versionCode 必须 ≥ ${minVersionCode}（现在 ${flutter.versionCode}）—— " +
                "严格递增，否则覆盖安装会被拒（INSTALL_FAILED_VERSION_DOWNGRADE）。"
        }

        ndk {
            // 注意是 clear() + addAll()，不是 `=` 也不是 `+=`：
            // abiFilters 在 AGP 的 Kotlin DSL 里是
            // `val abiFilters: MutableSet<String>` —— 不能赋值（报
            // "Val cannot be reassigned"）；而 `+=` 是往插件已经写进去的
            // 集合上**追加**，等于什么都没限制。
            abiFilters.clear()
            abiFilters.addAll(supportedAbis)
        }

    }

    buildTypes {
        // buildType 上的 abiFilters **覆盖** defaultConfig 的，而 Flutter
        // 的 Gradle 插件正是在插件 apply 阶段给每个 buildType 写死了
        // arm64-v8a / armeabi-v7a / x86_64 —— 那个阶段早于本文件被求值，
        // 所以这里再写一次才能真正把它限住。
        //
        // 插件的代码（FlutterPlugin.kt）自己也是 clear() + add()，但它加的
        // 是 DEFAULT_PLATFORMS 全集；我们要的是「jniLibs 里真有运行时」的
        // 那几个。见上面 supportedAbis 的注释。
        getByName("debug") {
            // ⚠️ **debug 包只留本机开发用**（2026-12-13 用户定）⇒ ⇒ debug
            // 签名**不得**出现在任何发出去的包里。
            //
            // ⚠️ **debug 变体用独立 applicationId**（2026-12-18，设备级读数那一刀）：
            // 设备级集成测试（`flutter drive`）装的是 **debug 签名**的包 ⇒ ⇒ 与
            // 设备上**正式签名**的正式包（`com.ibloc.shadow`）**签名不同**
            // ⇒ ⇒ 覆盖安装**必被拒**（`INSTALL_FAILED_UPDATE_INCOMPATIBLE`）
            // ⇒ ⇒ 而「卸载正式包再装」＝ **把用户的记忆/身份/密钥全丢**
            // ⇒ ⇒ 不许。
            // ⇒ ⇒ 唯一不丢数据的路是**装成另一个包**（与正式包**并存**）
            // ⇒ ⇒ 正式包与用户数据**一个字都不碰**。
            // ⚠️ **release 变体不受影响** —— 它仍然是 `com.ibloc.shadow`（正式包）。
            applicationIdSuffix = ".devicetest"
            signingConfig = signingConfigs.getByName("debug")
            ndk {
                abiFilters.clear()
                abiFilters.addAll(supportedAbis)
            }
        }
        getByName("release") {
            // ⚠️⚠️ **release 必须是「正式签名」** —— 2026-12-13 用户定：
            //    「第一次装机就用 release keystore（debug 包只留本机开发用）」。
            //
            //    **为什么这条是硬规则**：Android 的**换签名 ＝ 必须先卸载**
            //    ⇒ ⇒ 卸载 ＝ 私有目录被清 ⇒ ⇒ **记忆、身份、密钥全丢**
            //    ⇒ ⇒ 「debug 签的包先装着，以后换正式签名」这条路**必然丢一次**
            //    ⇒ ⇒ 第一个发出去的包就必须是正式签名。
            //
            //    ⚠️ **没有 keystore ⇒ 构建失败**（不是「悄悄用 debug 签名」）——
            //    悄悄回退 ＝ 又发出去一个 debug 签名的包 ＝ 把用户的记忆推向
            //    那次必然的丢失。失败信息里写清怎么办。
            //
            //    📄 keystore 怎么生成／放哪／CI 怎么用：
            //    docs/superpowers/architecture/2026-12-13-release-data-safety.md
            //    （**待用户执行/授权**：本刀**不生成** keystore、**不猜**密码）。
            // ⚠️ **正式签名 vs 逃生门**（2026-12-13 复核后改）——
            //    debug 签名**只**在逃生门放行时用；
            //    ⚠️ 这里**不再**在配置期抛错 ⇒ ⇒ **debug 包照常能构建**
            //    ⇒ ⇒ 真正的拦截在下面那道「发布地板」（只在**真的要出 release
            //    包**时才触发）。
            if (hasReleaseKeystore) {
                signingConfig = signingConfigs.getByName("release")
            } else if (allowDebugSignedRelease) {
                println(
                        "\n" +
                        "╔══════════════════════════════════════════════════════════════╗\n" +
                        "║ ⚠️ 这次 release 包用的是 **debug 签名**（逃生门放行）           ║\n" +
                        "║    它**只能**本机自测用 —— 一旦装到用户设备上，                 ║\n" +
                        "║    将来换正式签名就必须先卸载 ⇒ ⇒ **记忆/身份/密钥全丢**。       ║\n" +
                        "╚══════════════════════════════════════════════════════════════╝\n"
                    )
                signingConfig = signingConfigs.getByName("debug")
            }
            // ⚠️ **没有正式签名、也没放行逃生门 ⇒ ⇒ 这里不配签名** ⇒ ⇒
            //    出包前那道「发布地板」会抛 GradleException ⇒ ⇒ **不会**悄悄
            //    产出一个 debug 签名的 release 包。
            ndk {
                abiFilters.clear()
                abiFilters.addAll(supportedAbis)
            }
        }
    }

    packaging {
        jniLibs {
            pickFirsts.add("**/libc.so")
            pickFirsts.add("**/libm.so")
        }
    }
}

flutter {
    source = "../.."
}

dependencies {
    // ⚠️ 2026-11-08：本地推理**归 neuron 管**（进程内 adapter 管线）⇒ ⇒
    // 这里不再有 LiteRT-LM / nanohttpd / okhttp 依赖：
    // - `litertlm-android` —— 随 `litert/LitertEngine.kt` 出仓；
    // - `nanohttpd` + `okhttp` —— 随 `mnn/OpenAIServer*`（本地 HTTP 面）
    //   与 `http/MobileActionServer` 出仓。
    // 三者在 Kotlin 源码里已**零引用** ⇒ ⇒ 留着只是白拉依赖。
    //
    // ⚠️ 2026-12-07：**MNN 那一族也整个退役了** —— 宿主不再带 MNN 运行时
    // （jniLibs 里的 libMNN*/libllm/libdiffusion 已删）、不再有 JNI 桥
    // （`cpp/mnn_bridge.cpp` 与 `kotlin/.../mnn/` 已删）、Dart 侧不再有
    // `com.ibloc.shadow/mnn` 通道 ⇒ ⇒ 宿主**零**推理后端，推理只归 neuron。

    // ⚠️ **Android 模块的第一个 JVM 单测位**（2026-11-03 建）。
    //
    // 为什么建：Android 模块此前**一个单测都没有** ⇒ ⇒ Kotlin 侧的纯逻辑
    // 完全没被钉住 ⇒ ⇒ 「ScreenBudget」那种刻意不碰 Android 类型的类
    // 明明可以单测，却只能靠编译通过来担保。
    //
    // ⚠️ **版本钉在 4.12**：本机 gradle 缓存里就是 4.12 ⇒ ⇒ `--offline` 能跑
    // ⇒ ⇒ CI 与本地都不会因为拉不动依赖而红。（4.13.2 是更新版本，但拉它要联网。）
    testImplementation("junit:junit:4.12")
}
