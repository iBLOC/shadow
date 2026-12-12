allprojects {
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
        // ⚠️ **jitpack**（2026-12-09，flutter_webrtc 那一刀）—— `flutter_webrtc`
        // ⇒ ⇒ 的原生依赖之一 `com.github.davidliu:audioswitch` **只发在 jitpack**
        // ⇒ ⇒ （实测 HTTP 200）⇒ ⇒ ⇒ 默认仓库**没有它** ⇒ ⇒ 不加这一行 ⇒ ⇒ ⇒
        // ⇒ ⇒ Gradle 解析失败 ⇒ ⇒ ⇒ 「插件装不上」长成「网络坏了」。
        maven { url = uri("https://jitpack.io") }
        // ⚠️ **这里曾声明 LiteRT 的 Maven 仓库**（`com.google.ai.edge.litertlm`）
        // ⇒ ⇒ 2026-12-07 随宿主侧 LiteRT 面一起退役，删掉 ⇒ ⇒ 「本地推理归
        // neuron」这条不变量在**依赖面**上也成立（不再有第二条推理运行时可拉）。
    }
}

val newBuildDir: Directory =
    rootProject.layout.buildDirectory
        .dir("../../build")
        .get()
rootProject.layout.buildDirectory.value(newBuildDir)

subprojects {
    val newSubprojectBuildDir: Directory = newBuildDir.dir(project.name)
    project.layout.buildDirectory.value(newSubprojectBuildDir)
}
subprojects {
    project.evaluationDependsOn(":app")
}

tasks.register<Delete>("clean") {
    delete(rootProject.layout.buildDirectory)
}
