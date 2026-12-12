package com.ibloc.shadow.assistant

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.w3c.dom.Element
import java.io.File
import javax.xml.parsers.DocumentBuilderFactory

/**
 * **「影」能不能当系统数字助理** —— 这一格的**门槛判据**是纯静态的：
 * manifest ＋ 两份契约 XML 写得对不对。
 *
 * ⚠️ **为什么值得用单测钉住**：这一格的判据**不在代码里**，在 XML 里
 * ⇒ ⇒ 改坏了**不会编译红**，只会「影悄悄从系统选择器里消失」
 * ⇒ ⇒ 而「消失」在开发期极难察觉（没人天天去点那个选择器）
 * ⇒ ⇒ 所以这里把它钉成一个**会红的测试**。
 *
 * ⚠️ **为什么它能在 plain JVM 里跑**：它只读文件、只解析 XML
 * ⇒ ⇒ 不碰任何 Android 类型 ⇒ ⇒ 不需要 Robolectric。
 *
 * ⚠️ **为什么用字面量而不引框架常量**：这一层钉的是**契约本身**
 * ⇒ ⇒ 契约是平台侧的约定 ⇒ ⇒ 用平台侧的写法钉才说得清。
 */
class VoiceInteractionContractTest {

    // ── 被钉住的那三份契约 ─────────────────────────────────────

    @Test
    fun interactionServiceXml_rootTagIsVoiceInteractionService() {
        // ⚠️ AOSP 的解析器只认这一个根标签 ⇒ ⇒ 别的名字 ⇒ 整份声明作废。
        val root = parseRoot(moduleFile(INTERACTION_REL))
        assertEquals("voice-interaction-service", root.tagName)
    }

    @Test
    fun interactionServiceXml_declaresBothSessionAndRecognition() {
        // ⚠️ **两个都必须有** —— 缺任何一个 ⇒ 解析器置 mParseError
        // ⇒ ⇒ 整条 voice-interaction 声明作废 ⇒ ⇒ 连「能出现在选择器里」都做不到。
        val root = parseRoot(moduleFile(INTERACTION_REL))
        val session = root.attr("android:sessionService")
        val recognition = root.attr("android:recognitionService")
        assertTrue("sessionService 缺了 ⇒ 整条 voice-interaction 声明作废", !session.isNullOrBlank())
        assertTrue("recognitionService 缺了 ⇒ 整条 voice-interaction 声明作废", !recognition.isNullOrBlank())
        assertEquals(SERVICE_SESSION, session)
        assertEquals(SERVICE_RECOGNITION, recognition)
    }

    @Test
    fun interactionServiceXml_supportsAssistIsTrue() {
        // ⚠️ **这是 ASSISTANT 角色的显式标志** —— AOSP roles.xml 明写：
        // always-on 那条腿要求「app 有显式标志表明该 service 能处理 assist 动作」。
        // ⚠️ 没有它 ⇒ ⇒ 影不在系统选择器的候选名单里 ⇒ ⇒ 这一格直接归零。
        val root = parseRoot(moduleFile(INTERACTION_REL))
        assertEquals("true", root.attr("android:supportsAssist"))
    }

    @Test
    fun recognitionServiceXml_rootTagIsRecognitionService() {
        // ⚠️ AOSP 的 RecognitionService 文档：android.speech 那份契约的根标签
        // 必须是 recognition-service 或 on-device-recognition-service。
        val root = parseRoot(moduleFile(RECOGNITION_REL))
        assertEquals("recognition-service", root.tagName)
    }

    // ── manifest 那三段 ─────────────────────────────────────────

    @Test
    fun manifest_declaresVoiceInteractionServiceWithItsContract() {
        val service = manifestService(SERVICE_VIA)
        assertEquals("android.permission.BIND_VOICE_INTERACTION", service.attr("android:permission"))
        // ⚠️ exported 漏了 ⇒ targetSdk 31+ **构建直接红** ⇒ ⇒ 必须显式声明。
        assertEquals("true", service.attr("android:exported"))
        val meta = service.children("meta-data")
            .firstOrNull { it.attr("android:name") == "android.voice_interaction" }
        assertNotNull("缺少 android.voice_interaction 那份契约", meta)
        assertEquals("@xml/interaction_service", meta!!.attr("android:resource"))
        assertTrue(
            "缺少 android.service.voice.VoiceInteractionService 这个 action",
            service.actions().contains("android.service.voice.VoiceInteractionService"),
        )
    }

    @Test
    fun manifest_declaresSessionServiceExported() {
        // ⚠️ 系统是**跨 uid** 绑这个服务的 ⇒ ⇒ 不 exported ⇒ ⇒ 绑不上
        // ⇒ ⇒ 「按助理键什么也不发生」。
        val service = manifestService(SERVICE_SESSION)
        assertEquals("true", service.attr("android:exported"))
        assertEquals("android.permission.BIND_VOICE_INTERACTION", service.attr("android:permission"))
    }

    @Test
    fun manifest_declaresRecognitionServiceWithItsContract() {
        val service = manifestService(SERVICE_RECOGNITION)
        assertEquals("true", service.attr("android:exported"))
        val meta = service.children("meta-data")
            .firstOrNull { it.attr("android:name") == "android.speech" }
        assertNotNull("缺少 android.speech 那份契约", meta)
        assertEquals("@xml/recognition_service", meta!!.attr("android:resource"))
        assertTrue(
            "缺少 android.speech.RecognitionService 这个 action",
            service.actions().contains("android.speech.RecognitionService"),
        )
        assertTrue(
            "缺少 android.intent.category.DEFAULT 这个 category",
            service.categories().contains("android.intent.category.DEFAULT"),
        )
    }

    // ── 契约里写的类必须真的存在 ───────────────────────────────

    @Test
    fun everyDeclaredAssistantClass_existsAsSource() {
        // ⚠️ 契约里写的是**类名字面量** ⇒ ⇒ 改名漏改契约 ⇒ ⇒ 系统绑不上
        // ⇒ ⇒ 而那在开发期极难察觉 ⇒ ⇒ 这里当**源码存在性**来钉。
        val srcDir = File(moduleDir(), "src/main/kotlin/com/ibloc/shadow/assistant")
        for (name in listOf(SERVICE_VIA, SERVICE_SESSION, SERVICE_RECOGNITION)) {
            val simple = name.substringAfterLast('.')
            val file = File(srcDir, simple + ".kt")
            assertTrue(
                "契约里写的类没有源码：" + name + "（期望 " + file.path + "）",
                file.isFile,
            )
        }
    }

    // ── 工具 ───────────────────────────────────────────────────

    private fun manifestService(name: String): Element {
        val manifest = parseRoot(moduleFile(MANIFEST_REL))
        val service = manifest.children("application")
            .flatMap { it.children("service") }
            .firstOrNull { it.attr("android:name") == name }
        assertTrue("manifest 里没有声明这个服务：" + name, service != null)
        return service!!
    }

    private fun parseRoot(file: File): Element {
        val factory = DocumentBuilderFactory.newInstance()
        // ⚠️ **故意不开命名空间** ⇒ ⇒ 属性名按字面量读（android:supportsAssist 这样）
        // ⇒ ⇒ 契约文件里写的就是它 ⇒ ⇒ 读的就是同一串字。
        factory.isNamespaceAware = false
        val document = factory.newDocumentBuilder().parse(file)
        return document.documentElement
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

    private fun Element.actions(): List<String?> =
        children("intent-filter").flatMap { it.children("action") }.map { it.attr("android:name") }

    private fun Element.categories(): List<String?> =
        children("intent-filter").flatMap { it.children("category") }.map { it.attr("android:name") }

    private fun moduleFile(relative: String): File = File(moduleDir(), relative)

    /**
     * 找模块目录 —— **认两个标记文件**，不认目录名。
     *
     * ⚠️ 为什么不能只认目录名：unit test 的工作目录（user.dir）在不同
     * Gradle 版本 / 不同机器上可能是**模块目录**也可能是**仓库根**
     * ⇒ ⇒ 只认一个名字会在别的机器上找不到文件 ⇒ ⇒ 那个红是**环境红**，
     * 不是**契约红** ⇒ ⇒ 两红长得一样 ⇒ ⇒ 那是最坏的一种。
     */
    private fun moduleDir(): File {
        var dir: File? = File(System.getProperty("user.dir") ?: ".").absoluteFile
        while (dir != null) {
            if (File(dir, MANIFEST_REL).isFile && File(dir, INTERACTION_REL).isFile) return dir
            dir = dir.parentFile
        }
        throw AssertionError(
            "找不到 shadow-mobile/android/app 模块目录（从 " +
                System.getProperty("user.dir") + " 往上找，找不到 manifest ＋ interaction_service.xml）",
        )
    }

    companion object {
        private const val PKG = "com.ibloc.shadow.assistant"
        private const val SERVICE_VIA = PKG + ".ShadowVoiceInteractionService"
        private const val SERVICE_SESSION = PKG + ".ShadowVoiceInteractionSessionService"
        private const val SERVICE_RECOGNITION = PKG + ".ShadowRecognitionService"

        private const val MANIFEST_REL = "src/main/AndroidManifest.xml"
        private const val INTERACTION_REL = "src/main/res/xml/interaction_service.xml"
        private const val RECOGNITION_REL = "src/main/res/xml/recognition_service.xml"
    }
}
