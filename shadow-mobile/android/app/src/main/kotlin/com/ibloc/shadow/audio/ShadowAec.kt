package com.ibloc.shadow.audio

import android.util.Log

/**
 * **WebRTC APM（AEC3／NS／AGC）的胶水** —— 本仓只做胶水，**算法一行没写**。
 *
 * ⚠️ **为什么是它**（2026-12-08 台账 U+3A0B）：事实标准就是 WebRTC 的 APM
 *   （AEC3，BSD-3）⇒ ⇒ 自己写 NLMS 是这一族里**最差的一档**（质量／功耗／
 *   可验证性三头都不如）⇒ ⇒ 本机已把 APM 交叉编译成 arm64 Android 的
 *   `libshadow_aec.so`（`scripts/build-mobile-aec-lib.ps1`）。
 *
 * ⚠️ **帧长固定 10 ms** —— APM 只吃这个粒度（16 kHz ⇒ 160 样本）⇒ ⇒
 *   传进来的 PCM 由原生侧按帧切好。
 *
 * ⚠️ **参考帧（render）从哪来**：AEC 要的是「**我们自己播出去的那份波形**」
 *   ⇒ ⇒ 播放链必须「自己解码 ＋ AudioTrack」⇒ ⇒ 那条链是 [PcmTrackPlayer]
 *   ＋ [EchoReference] ⇒ ⇒ 本类只管喂。
 */
class ShadowAec private constructor(private var handle: Long) {

    /** **处理一段 PCM** —— 返回处理后的（同一块内存，原地改）。 */
    fun process(capture: ShortArray, render: ShortArray, delayMs: Int = -1): ShortArray {
        if (handle == 0L) return capture
        return nativeProcess(handle, capture, render, delayMs) ?: capture
    }

    /** **统计量** —— 「回声消掉了多少」的第一手读数（ERL／ERLE／延迟）。 */
    fun stats(): String = if (handle == 0L) "" else nativeStats(handle)

    fun release() {
        if (handle != 0L) {
            nativeDestroy(handle)
            handle = 0L
        }
    }

    companion object {
        private const val TAG = "ShadowAec"

        init {
            try {
                System.loadLibrary("shadow_aec")
            } catch (e: UnsatisfiedLinkError) {
                // ⚠️ **不许崩** —— 这一格「有没有 AEC」不该让整个 App 挂掉
                // ⇒ ⇒ 加载不上就当「这一格判不了」⇒ ⇒ 上层会退回半双工。
                Log.e(TAG, "libshadow_aec.so 加载失败 ⇒ ⇒ 这一格判不了: ${e.message}")
            }
        }

        /** 库在不在（读一下那一格，不猜）。 */
        @JvmStatic
        fun available(): Boolean = try {
            System.loadLibrary("shadow_aec")
            true
        } catch (e: UnsatisfiedLinkError) {
            false
        }

        /**
         * **建一条 APM 会话**（失败 ⇒ ⇒ null ⇒ ⇒ 上层退回「没这一格」）。
         *
         * @param frameSamples **10 ms 一帧**的样本数（16 kHz ⇒ 160）。
         */
        @JvmStatic
        fun create(
            sampleRate: Int = 16000,
            frameSamples: Int = 160,
            useAec: Boolean = true,
            useNs: Boolean = true,
            useAgc: Boolean = true,
        ): ShadowAec? {
            if (!available()) return null
            val h = nativeCreate(sampleRate, frameSamples, useAec, useNs, useAgc)
            if (h == 0L) {
                Log.e(TAG, "APM 创建失败 ⇒ ⇒ 这一格判不了")
                return null
            }
            return ShadowAec(h)
        }

        @JvmStatic
        external fun nativeCreate(
            sampleRate: Int,
            frameSamples: Int,
            useAec: Boolean,
            useNs: Boolean,
            useAgc: Boolean,
        ): Long

        /** 处理一段 PCM（**原地改**）—— [capture] 是近端，[render] 是远端参考。 */
        @JvmStatic
        external fun nativeProcess(
            handle: Long,
            capture: ShortArray,
            render: ShortArray,
            delayMs: Int,
        ): ShortArray

        /** 统计量（ERL／ERLE／延迟／残余回声似然）—— 真机读数用。 */
        @JvmStatic
        external fun nativeStats(handle: Long): String

        @JvmStatic
        external fun nativeDestroy(handle: Long)
    }
}