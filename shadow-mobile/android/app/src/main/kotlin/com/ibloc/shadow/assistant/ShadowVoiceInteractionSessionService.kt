package com.ibloc.shadow.assistant

import android.os.Bundle
import android.service.voice.VoiceInteractionSession
import android.service.voice.VoiceInteractionSessionService
import com.ibloc.shadow.AppLog

/**
 * **会话宿主** —— 系统每要开一次影的会话，就来这儿要一个新的 VoiceInteractionSession。
 *
 * ## 为什么它与 ShadowVoiceInteractionService 是两个类
 *
 * AOSP 的分工是刻意的：
 * - VoiceInteractionService ⇒ 「影在这儿」—— 常驻、轻、可以被单独重启；
 * - VoiceInteractionSessionService ⇒ 「这一轮会话」—— 重、要 host UI。
 *
 * ⇒ ⇒ 两个生命周期 ⇒ ⇒ 两个类。
 *
 * ## ⚠️ 它跑在**主进程**（Flutter 引擎在这儿）
 *
 * 这是本刀**刻意**的选择：会话要 host 影自己的界面
 * ⇒ ⇒ 而影的界面是 Flutter ⇒ ⇒ 引擎必须在能碰到它的进程里。
 *
 * ⚠️ **代价（下一刀的真难点）**：真要把「会话编排」沉到 :interactor，
 * 这一层就得搬过去 ⇒ ⇒ 而那儿**没有 Flutter 引擎**
 * ⇒ ⇒ 那时候要重新设计「原生怎么拿到端脑的端口与凭据」。
 */
class ShadowVoiceInteractionSessionService : VoiceInteractionSessionService() {

    override fun onNewSession(args: Bundle?): VoiceInteractionSession {
        // ⚠️ args 是**平台类型**（无注解）⇒ ⇒ 真的可能是 null（AOSP 那边
        // 从 Binder 取出来的）⇒ ⇒ 这里不许假设它非空。
        AppLog.i(
            TAG,
            "系统来要一个新的影会话 —— args=" + (args?.keySet()?.size ?: 0) + " 项",
        )
        return ShadowVoiceInteractionSession(this)
    }

    companion object {
        private const val TAG = "ShadowVoiceAssist"
    }
}
