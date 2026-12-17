package com.ibloc.shadow

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * **内置权重的落点** —— 「保路径」这条不变量的**可执行判据**。
 *
 * ⚠️ **为什么它必须有**：早先那一格是**内联在拷贝循环里**的 ⇒ ⇒
 * **没有任何判据能碰到它** ⇒ ⇒ 它只是**一句注释** ⇒ ⇒ 于是「摊平」
 * 这个缺陷**静悄悄地活着** —— 在声纹上它**碰巧是对的** ⇒ ⇒ 没人
 * 看得出来 ⇒ ⇒ 直到 VAD 这种**带子目录**的权重才炸 ⇒ ⇒
 * 「失败长得像成功」。
 *
 * ⚠️ **这些用例跑在主机上**（JVM 单测 ⇒ ⇒ CI 的 `mobile-test` job 跑它
 * ⇒ ⇒ **不必等真机**就有读数）⇒ ⇒ 真机那一格欠着时，这条不变量
 * **仍然是被钉住的**。
 */
class BuiltinModelPathsTest {

    /** 声纹那件（**在模型根下**）。 */
    private val speaker = "models/campplus.onnx"

    /** VAD 那件（**带子目录** ⇒ ⇒ 落点必须带子目录）。 */
    private val vad = "models/vad/silero-vad/silero_vad.onnx"

    @Test
    fun `声纹 ⇒ 落在模型根下`() {
        assertEquals("campplus.onnx", BuiltinModelPaths.relativeToModelRoot(speaker))
    }

    @Test
    fun `VAD ⇒ 落在 vad 家族目录底下（子目录不许被摊平）』`() {
        assertEquals(
            "vad/silero-vad/silero_vad.onnx",
            BuiltinModelPaths.relativeToModelRoot(vad)
        )
    }

    /**
     * ⚠️ **摊平的对照** —— 「只取文件名」算出来的落点**不等于**保路径的
     * 落点 ⇒ ⇒ 这一族**只有一件**时两者**碰巧一样** ⇒ ⇒ 「这一族没出事」
     * **证明不了**保路径是对的 ⇒ ⇒ 必须把两者**并排**钉住。
     */
    @Test
    fun `摊平的落点与保路径的落点不是同一个`() {
        val flattened = vad.substringAfterLast('/')
        assertEquals("silero_vad.onnx", flattened)
        assertNotEquals(
            "摊平与保路径在 VAD 这一族上**必须**不同 ⇒ ⇒ 否则这族没出事证明不了什么",
            BuiltinModelPaths.relativeToModelRoot(vad),
            flattened,
        )
    }

    @Test
    fun `VAD 的落点正是 neuron 找的那个位置`() {
        assertTrue(
            "neuron 的加载面与登记面都找 <模型根>/vad/silero-vad/ ⇒ ⇒ 落点必须落在那儿",
            BuiltinModelPaths.isNeuronVadLanding(vad),
        )
    }

    /**
     * ⚠️ **负控：摊平 ⇒ neuron 找不到** —— 这一格是**牙口**所在。
     *
     * ⇒ ⇒ 「摊平看起来也行」的那个念头，在这里**当场红**。
     */
    @Test
    fun `摊平后的落点 ⇒ neuron 找不到（负控）』`() {
        val flattened = vad.substringAfterLast('/')
        assertFalse(
            "摊平的落点**不在** vad 家族目录下 ⇒ ⇒ neuron 加载面／登记面都找不到它",
            BuiltinModelPaths.isNeuronVadLanding(flattened),
        )
    }

    @Test
    fun `落点的最后一段是那件图（家族 id 那一层不许被吃掉）』`() {
        assertEquals("silero_vad.onnx", BuiltinModelPaths.fileNameOf(vad))
    }
}
