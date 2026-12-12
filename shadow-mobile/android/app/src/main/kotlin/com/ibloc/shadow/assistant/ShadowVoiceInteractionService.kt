package com.ibloc.shadow.assistant

import android.os.Bundle
import android.service.voice.VoiceInteractionService
import com.ibloc.shadow.AppLog

/**
 * 「影」的**系统语音交互服务** —— 让影能被 Android 当成「数字助理」。
 *
 * ## 它在整条链上的位置
 *
 *     用户长按 Home / 按助理键
 *        → 系统（VoiceInteractionManagerService）
 *        → 本服务（:interactor 进程，常驻）
 *        → ShadowVoiceInteractionSessionService（主进程，host 会话）
 *        → ShadowVoiceInteractionSession（会话 UI）
 *
 * ## 为什么「能出现在系统选择器里」靠的是**那份 XML，不是这段代码**
 *
 * AOSP roles.xml 给 ASSISTANT 角色的资格写得很死：走 always-on 那条腿时，
 * 要求「**app 有显式标志表明该 service 能处理 assist 动作**」
 * ⇒ ⇒ 那个标志就是 android:supportsAssist
 * ⇒ ⇒ 它落在 res/xml/interaction_service.xml，不在代码里。
 * ⇒ ⇒ 所以这一刀真正的门槛判据在 **XML ＋ manifest**，
 * 而这段 Kotlin 只负责「被叫醒之后不装死」。
 *
 * ## 为什么这个服务单独一个进程（:interactor）
 *
 * AOSP 官方骨架就是这么分的：「我在这儿」与「会话要开多久」是**两种**生命周期
 * ⇒ ⇒ 前者要能被单独重启 ⇒ ⇒ 分进程。
 *
 * ⚠️ **代价（本刀已知欠账）**：:interactor 进程里**没有 Flutter 引擎**
 * ⇒ ⇒ 识别与端脑往返那一族**还留在 Flutter 进程**
 * ⇒ ⇒ 「会话编排下沉」是下一刀。
 */
class ShadowVoiceInteractionService : VoiceInteractionService() {

    override fun onReady() {
        super.onReady()
        // ⚠️ 这一行是「**影真的被系统绑上了**」的证据 —— 出现在选择器里
        // 只是静态资格；被绑上才是系统真的认了它。
        AppLog.i(TAG, "✅ VoiceInteractionService ready —— 系统绑上了影的语音交互服务")
    }

    override fun onShutdown() {
        super.onShutdown()
        AppLog.i(TAG, "VoiceInteractionService shutdown —— 系统把影的语音交互服务解绑了")
    }

    /**
     * **系统要开会话却开不起来** —— 影必须**响亮**说出来。
     *
     * ⚠️ 为什么不能静悄悄：这个回调只在「系统已经决定了要开影的会话、
     * 而**没能开成**」时触发 ⇒ ⇒ 用户看到的是「按了助理键，什么也没发生」
     * ⇒ ⇒ 不出声 ⇒ ⇒ 那就是「失败长得像成功」。
     */
    override fun onShowSessionFailed(args: Bundle) {
        super.onShowSessionFailed(args)
        AppLog.e(
            TAG,
            "❌ 系统要开影的会话但开不起来（onShowSessionFailed）—— args=" + args.keySet(),
        )
    }

    override fun onLaunchVoiceAssistFromKeyguard() {
        super.onLaunchVoiceAssistFromKeyguard()
        AppLog.i(TAG, "锁屏上启动了影的语音助理")
    }

    companion object {
        private const val TAG = "ShadowVoiceAssist"
    }
}
