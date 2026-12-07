allprojects {
    repositories {
        google()
        mavenCentral()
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
