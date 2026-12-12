pluginManagement {
    val flutterSdkPath =
        run {
            val properties = java.util.Properties()
            file("local.properties").inputStream().use { properties.load(it) }
            val flutterSdkPath = properties.getProperty("flutter.sdk")
            require(flutterSdkPath != null) { "flutter.sdk not set in local.properties" }
            flutterSdkPath
        }

    includeBuild("$flutterSdkPath/packages/flutter_tools/gradle")

    repositories {
        // ⚠️ **国内镜像**（2026-12-10）—— `repo.maven.apache.org` 在这台机上
        // ⇒ ⇒ **TLS 握手失败**（远端终止握手）⇒ ⇒ ⇒ 而 Flutter SDK 自带的
        // ⇒ ⇒ `integration_test` 插件声明的是**动态版本**
        // ⇒ ⇒ ⇒ （`androidx.test.espresso:espresso-core:3.3+`）⇒ ⇒ ⇒ 动态版本
        // ⇒ ⇒ ⇒ **必须联网列版本** ⇒ ⇒ ⇒ 列不到 ⇒ ⇒ ⇒ 整个 APK 编不出来
        // ⇒ ⇒ ⇒ （实测红在 `Failed to list versions for …espresso-core`）。
        // ⇒ ⇒ ⇒ 阿里云镜像**实测 200** ⇒ ⇒ ⇒ 放在最前面 ⇒ ⇒ ⇒ 动态版本才列得动。
        maven { url = uri("https://maven.aliyun.com/repository/public") }
        maven { url = uri("https://maven.aliyun.com/repository/google") }
        maven { url = uri("https://maven.aliyun.com/repository/gradle-plugin") }
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

// ⚠️ **国内镜像**（2026-12-10）—— 这个工程是 **prefer settings repositories**
// ⇒ ⇒ ⇒ **项目级仓库被忽略** ⇒ ⇒ ⇒ 镜像必须加在**设置层**（这一层才生效）
// ⇒ ⇒ ⇒ 而 Flutter SDK 自带的 `integration_test` 插件用的是**动态版本**
// ⇒ ⇒ ⇒ （`androidx.test:runner:1.2+`）⇒ ⇒ ⇒ 动态版本**必须联网列版本**
// ⇒ ⇒ ⇒ ⇒ 而这台机连 Maven Central／Google Maven 都是 TLS 握手失败
// ⇒ ⇒ ⇒ ⇒ ⇒ 阿里云镜像**实测 200** ⇒ ⇒ ⇒ ⇒ 不加这一层 ⇒ ⇒ ⇒ APK 编不出来。
dependencyResolutionManagement {
    repositories {
        maven { url = uri("https://maven.aliyun.com/repository/public") }
        maven { url = uri("https://maven.aliyun.com/repository/google") }
    }
}

plugins {
    id("dev.flutter.flutter-plugin-loader") version "1.0.0"
    id("com.android.application") version "8.11.1" apply false
    id("org.jetbrains.kotlin.android") version "2.2.20" apply false
}

include(":app")
