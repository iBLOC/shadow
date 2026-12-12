package com.ibloc.shadow.assistant

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.w3c.dom.Element
import java.io.File
import javax.xml.parsers.DocumentBuilderFactory

/**
 * **原生识别这一族的静态契约** —— 钉住「不许悄悄退回响亮失败」。
 *
 * ⚠️ **为什么它读源码而不是调代码**：这一族的**危险**不是「跑不起来」
 * ⇒ ⇒ 而是「**跑得起来、但悄悄退回去了**」
 * ⇒ ⇒（识别服务回 `ERROR_CLIENT` —— 那在上一刀是**对的**，但它**不算功能成立**）
 * ⇒ ⇒ 所以这里把「**必须真的去转写、必须真的把文字回给系统**」钉成会红的测试。
 *
 * ⚠️ **为什么它能在 plain JVM 里跑**：只读文件 ⇒ ⇒ 不碰 Android 类型。
 */
class NativeAsrContractTest {

    @Test
    fun the_recognition_service_really_transcribes() {
        val src = assistantSource("ShadowRecognitionService.kt")
        assertTrue("识别服务必须真的去端脑转写", src.contains("ShadowAsrClient.transcribe"))
        assertTrue("识别服务必须把文字回给系统", src.contains("SpeechRecognizer.RESULTS_RECOGNITION"))
        assertTrue("识别服务必须真的开麦", src.contains("startRecording()"))
        // ⚠️ **服务端那一套回调名**（`RecognitionService.Callback`）——
        // ⚠️ 客户端那套（`onError` / `onResults`）是**另一个接口**的名字。
        assertTrue("必须回结果（服务端 API 是 results）", src.contains("callback.results("))
        assertTrue("必须回错误（服务端 API 是 error）", src.contains("callback.error("))
        assertTrue("必须报「可以说话了」", src.contains("callback.readyForSpeech("))
        assertTrue("必须报语音起点", src.contains("callback.beginningOfSpeech()"))
        assertTrue("必须报语音结束", src.contains("callback.endOfSpeech()"))
    }

    @Test
    fun the_recognition_service_is_no_longer_a_loud_failure() {
        val src = assistantSource("ShadowRecognitionService.kt")
        // ⚠️ **上一刀那声「响亮失败」不许留在代码里** —— 那一刀是对的（失败要出声）
        // ⇒ ⇒ 但引擎接上来之后，它就是**功能倒退**了。
        // ⚠️ **只看「调用形状」** —— 源码的**注释里**提到上一刀那声响亮失败
        // ⇒ ⇒ 那是**该有的解释** ⇒ ⇒ 禁掉整个词会把解释也禁掉
        // ⇒ ⇒ 禁的是「真的去回那个错」。
        assertTrue(
            "不许再回 ERROR_CLIENT（那是上一刀的响亮失败）",
            !Regex("callback\\.error\\(\\s*(SpeechRecognizer\\.)?ERROR_CLIENT").containsMatchIn(src),
        )
        assertTrue("不许再说「还没下沉」", !src.contains("还没下沉"))
        assertTrue("失败仍必须出声（回错误码）", src.contains("callback.error("))
        assertTrue("失败必须按族回码（不许一律一个码）", src.contains("callback.error(errorCodeFor("))
    }

    @Test
    fun the_self_test_action_is_declared_exactly_once() {
        val host = assistantSource("NativeAsrSelfTestHost.kt")
        val all = Regex("ACTION\\w*\\s*=\\s*\"([^\"]+)\"")
            .findAll(host)
            .map { it.groupValues[1] }
            .toList()
        assertEquals("宿主这一侧只许有一枚自测 action（多一枚 ⇒ ⇒ 别的 app 能塞同名 extra 混进来）", 1, all.size)
        assertTrue("自测 action 必须是本仓那一个：" + all[0], all[0].startsWith("com.ibloc.shadow.action."))
    }

    @Test
    fun main_activity_actually_wires_the_self_test() {
        val main = mainActivitySource()
        assertTrue("MainActivity 得认这条自测意图", main.contains("NativeAsrSelfTestHost.isSelfTest(intent)"))
        assertTrue("MainActivity 得真的跑它", main.contains("NativeAsrSelfTestHost.run("))
    }

    @Test
    fun the_brain_is_started_under_the_same_lock_on_both_sides() {
        // ⚠️ **两个 brain 抢同一个 filesDir ⇒ ⇒ 记忆与配置互相踩** ⇒ ⇒ 数据损坏。
        // ⇒ ⇒ 所以「叫醒大脑」这件事**必须全进程只有一份**。
        val main = mainActivitySource()
        val client = assistantSource("ShadowAsrClient.kt")
        assertTrue("端脑启动必须锁住运行时", main.contains("synchronized(runtime)"))
        assertTrue("原生侧叫醒大脑必须锁同一把锁", client.contains("synchronized(runtime)"))
        assertTrue("端脑启动必须幂等（已在跑就别再起一份）", main.contains("runtime.isRunning()"))
    }

    @Test
    fun the_recognition_service_stays_in_the_main_process() {
        // ⚠️ **不许把它挪进 :interactor** —— 那边会起**第二份** brain
        // ⇒ ⇒ 两个 brain 抢同一个 filesDir ⇒ ⇒ 记忆与配置互相踩。
        val service = manifestRecognitionService()
        assertTrue(
            "识别服务不许声明 android:process（会起第二份大脑）",
            !service.hasAttribute("android:process"),
        )
    }

    // ── 工具 ─────────────────────────────────────────────────

    private fun assistantSource(name: String): String {
        val f = File(moduleDir(), "src/main/kotlin/com/ibloc/shadow/assistant/" + name)
        assertTrue("找不到源码：" + f.path, f.isFile)
        return f.readText()
    }

    private fun mainActivitySource(): String {
        val f = File(moduleDir(), "src/main/kotlin/com/ibloc/shadow/MainActivity.kt")
        assertTrue("找不到源码：" + f.path, f.isFile)
        return f.readText()
    }

    private fun manifestRecognitionService(): Element {
        val manifest = parseRoot(File(moduleDir(), "src/main/AndroidManifest.xml"))
        val service = manifest.children("application")
            .flatMap { it.children("service") }
            .firstOrNull { it.attr("android:name")?.endsWith("ShadowRecognitionService") == true }
        assertTrue("manifest 里没有声明识别服务", service != null)
        return service!!
    }

    private fun parseRoot(file: File): Element {
        val factory = DocumentBuilderFactory.newInstance()
        // ⚠️ **故意不开命名空间** ⇒ ⇒ 属性名按字面量读（android:process 这样）
        factory.isNamespaceAware = false
        return factory.newDocumentBuilder().parse(file).documentElement
    }

    private fun Element.attr(name: String): String? =
        if (hasAttribute(name)) getAttribute(name) else null

    private fun Element.children(tag: String): List<Element> {
        val out = ArrayList<Element>()
        val nodes = childNodes
        for (i in 0 until nodes.length) {
            val node = nodes.item(i)
            if (node is Element && node.tagName == tag) out.add(node)
        }
        return out
    }

    private fun moduleDir(): File {
        var dir: File? = File(System.getProperty("user.dir") ?: ".").absoluteFile
        while (dir != null) {
            if (File(dir, "src/main/AndroidManifest.xml").isFile) return dir
            dir = dir.parentFile
        }
        throw AssertionError(
            "找不到 shadow-mobile/android/app 模块目录（从 " +
                System.getProperty("user.dir") + " 往上找，找不到 manifest）",
        )
    }
}