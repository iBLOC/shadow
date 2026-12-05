package com.ibloc.shadow

import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * 「零信任角色归端脑所有」这条**架构不变量**的守卫。
 *
 * ## 为什么这条判据长这样
 *
 * ⚠️ **这里原本是另一个文件**（`ZitiConfigTest.kt`）—— 它测的是
 * `ZitiRole`／`ZitiConfig` 两个**类型**，而那两个类型**在 Android 主源集里
 * 压根不存在** ⇒ ⇒ 于是 `:app:testDebugUnitTest` 在 **HEAD 上就编不过**
 * ⇒ ⇒ 这条判据的信号价值是**零**（它红，而且红得没有信息）。
 *
 * ### 病根
 *
 * 零信任角色的**权威**在端脑（`encephalon/src/mobile/host.rs` 读
 * `ziti.json` 判角色，2026-11-12 起）⇒ ⇒ Android 侧**只交出 `dataDir`**，
 * 不再判角色 ⇒ ⇒ 「角色枚举在 Kotlin 侧」这件事**本身就是过时的**。
 *
 * ### 修法（不是补回类型，是换掉判据）
 *
 * ⚠️ **补回 `ZitiRole`／`ZitiConfig` 会把已移除的架构复活** ⇒ ⇒ 那才是
 * 真错误 ⇒ ⇒ 所以这里**不补类型**，而是把判据换成**真的不变量**：
 *
 *   ❶ **Android 侧不许有角色枚举**（角色由端脑判 ⇒ ⇒ 两侧各判一次会
 *      分叉：端脑说 client，App 说 off ⇒ ⇒ 「明明进了网，App 却说没进」）；
 *   ❷ **同一族判据在 Dart 侧还在**（`ziti_config_service_test.dart`
 *      钉 wire 字面量 ＋ 认不得不猜 ＋ 完整性）⇒ ⇒ 原来那个 Kotlin 测试
 *      想钉的东西**并没有丢**，它搬到了 Dart 侧。
 *
 * ### 这条判据会怎么红
 *
 * ⚠️ **路径找不到 ⇒ ⇒ 判不了**（红）⇒ ⇒ 绝不当成「没问题」放过 ——
 * 否则这条守卫会**变成恒零的假读数**。
 */
class ZitiRoleOwnershipTest {

    /** 从当前工作目录逐级上溯，找一个相对路径命中的文件（找不到 ⇒ null）。 */
    private fun findUp(relative: String): File? {
        var dir: File? = File(".").absoluteFile
        while (dir != null) {
            val candidate = File(dir, relative)
            if (candidate.isFile) return candidate
            dir = dir.parentFile
        }
        return null
    }

    /** Android 主源集目录（unit test 的工作目录是 app 模块目录）。 */
    private fun mainSources(): File {
        val dir = File("src/main/kotlin")
        assertTrue(
            "找不到 Android 主源集目录（${dir.absolutePath}）⇒ ⇒ 这条判据判不了",
            dir.isDirectory,
        )
        return dir
    }

    /** ❶ Android 侧不许复活零信任角色枚举。 */
    @Test
    fun androidSideHasNoZitiRoleEnum() {
        val offenders = mutableListOf<String>()
        mainSources().walkTopDown()
            .filter { it.isFile && it.name.endsWith(".kt") }
            .forEach { file ->
                val text = file.readText()
                val declaresRole = text.contains("enum class ZitiRole") ||
                    text.contains("class ZitiConfig") ||
                    text.contains("enum class ZitiMode")
                if (declaresRole) offenders += file.name
            }
        assertTrue(
            "Android 侧不该有零信任角色枚举（角色由端脑 ziti.json 判）" +
                "⇒ ⇒ 出现在：$offenders",
            offenders.isEmpty(),
        )
    }

    /** ❷ 同一族判据在 Dart 侧还在（原来那个 Kotlin 测试的判据搬到了那儿）。 */
    @Test
    fun theSameJudgementLivesOnTheDartSide() {
        // ⚠️ **上溯找**而不是写死相对层级 —— unit test 的工作目录是 app 模块
        // 目录 ⇒ ⇒ app 的上一级是 android/，再上一级才是 shadow-mobile/
        // ⇒ ⇒ 写死 "../test/unit/..." 会**指向 android/test/unit/**（不存在）
        // ⇒ ⇒ 于是这条判据会红在一个**与逻辑无关**的地方（路径写错）
        // ⇒ ⇒ 找不着就红（判不了），但绝不因为层级写错而红。
        val dartTest = findUp("test/unit/ziti_config_service_test.dart")
        assertTrue(
            "Dart 侧的同族判据不见了" +
                "⇒ ⇒ 「角色归端脑」这条不变量的另一半就没人守了",
            dartTest != null,
        )
        val text = dartTest!!.readText()
        assertTrue(
            "Dart 侧判据里应钉住 wire 字面量映射（zitiModeFromWire）与完整性（isComplete）",
            text.contains("zitiModeFromWire") && text.contains("isComplete"),
        )
    }
}
