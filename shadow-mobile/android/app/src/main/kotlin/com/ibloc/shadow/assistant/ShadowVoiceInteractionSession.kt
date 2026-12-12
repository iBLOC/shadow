package com.ibloc.shadow.assistant

import android.app.assist.AssistContent
import android.app.assist.AssistStructure
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.service.voice.VoiceInteractionSession
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import android.widget.TextView
import com.ibloc.shadow.AppLog
import com.ibloc.shadow.MainActivity
import com.ibloc.shadow.R

/**
 * **影的会话** —— 系统把「用户当时在看的那一屏」交给影的那一瞬间。
 *
 * ## 这一刀它真干了什么
 *
 * ❶ 把系统交来的协助上下文**记下来**（窗口数、文本量）
 *    ⇒ ⇒ 这是「系统真的把这一屏给影了」的**证据**（真机日志里可见）。
 * ❷ **把影自己的界面拉起来** ⇒ ⇒ 用户按助理键 ⇒ ⇒ 看到的是影，不是空气。
 *
 * ## ⚠️ 它**没有**干什么（下一刀的事）
 *
 * - **没有**把这一屏的上下文交给 Flutter 那一侧的对话编排
 *   ⇒ ⇒ 那是「会话编排下沉」，下一刀。
 * - **没有**在原生侧做识别 ⇒ ⇒ 识别还在 Flutter 进程里
 *   ⇒ ⇒ 所以 ShadowRecognitionService 此刻是**响亮失败**，不是假成功。
 *
 * ⚠️ **为什么这一刀就只做这些**：这一刀要证明的是**门槛判据**
 * ——「影能不能出现在系统选择器的『其他支持的应用程序』里」
 * ⇒ ⇒ 那是 manifest ＋ XML 的事 ⇒ ⇒ 会话里塞更多东西只会把
 * 「资格那一格」和「能力那一格」搅在一起 ⇒ ⇒ 出问题时分不清是谁的锅。
 */
class ShadowVoiceInteractionSession(context: Context) : VoiceInteractionSession(context) {

    /** 会话面板上的那一行状态（**空着比撒谎好** ⇒ ⇒ 任何时候都有话说）。 */
    private var statusView: TextView? = null

    /**
     * 会话面板的内容 —— 一个极简的「影」。
     *
     * ⚠️ 为什么自己拼 view 而不用布局 XML：这一格只有一个标题加一行状态
     * ⇒ ⇒ 布局文件是**多余的间接层** ⇒ ⇒ 少一层就少一处会漂的地方。
     */
    override fun onCreateContentView(): View {
        val pad = (24 * context.resources.displayMetrics.density).toInt()
        val root = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(pad, pad, pad, pad)
            setBackgroundColor(BACKGROUND_COLOR)
        }
        val title = TextView(context).apply {
            text = context.getString(R.string.app_name)
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 26f)
        }
        val status = TextView(context).apply {
            text = context.getString(R.string.assistant_session_idle)
            setTextColor(SECONDARY_COLOR)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
        }
        statusView = status
        root.addView(title)
        root.addView(status)
        return root
    }

    /**
     * **系统把「用户当时在看的那一屏」交给影了。**
     *
     * ⚠️ AOSP 的 onHandleAssist(AssistState) 会**给每一个窗口**各调一次
     * ⇒ ⇒ 只有 index == 0 那一屏是「聚焦的那一屏」
     * ⇒ ⇒ 其余的是分屏/画中画 ⇒ ⇒ 不处理（处理了 = 把别的窗口当成这一屏）。
     */
    override fun onHandleAssist(state: VoiceInteractionSession.AssistState) {
        super.onHandleAssist(state)
        if (state.index != 0) {
            AppLog.d(TAG, "非聚焦窗口的协助数据（index=" + state.index + "）—— 不当作「这一屏」")
            return
        }
        val structure = state.assistStructure
        val data = state.assistData
        val content = state.assistContent
        val screenText = screenTextOf(structure)
        // ⚠️ 这一行是**真机证据**：它说明系统确实把上下文交到了影手里
        // ⇒ ⇒ 而不是「声明了 supportsAssist 于是出现在列表里，仅此而已」。
        AppLog.i(
            TAG,
            "系统把这一屏交给影了：data=" + (data != null) +
                " structure=" + (structure != null) +
                " content=" + (content != null) +
                " 窗口数=" + (structure?.windowNodeCount ?: 0) +
                " 文本=" + screenText.length + " 字",
        )
        statusView?.text = context.getString(R.string.assistant_session_got_screen)
        openShadowUi()
    }

    /** 顺带把**老入口**也接住（里面**不重复干活**）。 */
    override fun onHandleAssist(
        data: Bundle?,
        structure: AssistStructure?,
        content: AssistContent?,
    ) {
        // ⚠️ 真正干活的地方是上面那个 onHandleAssist(AssistState)
        // （它只在 index==0 时进来）⇒ ⇒ 这个重载是 AOSP 标了 @Deprecated
        // 的老入口 ⇒ ⇒ 留空即可 ⇒ ⇒ 不许在这里再动一次。
    }

    /**
     * **把影自己的界面拉起来。**
     *
     * ⚠️ 走 startAssistantActivity（系统的正规入口）：它会开一个
     * **assistant 层**的新任务，叠在别的任务之上 ⇒ ⇒ 这正是「助理」该有的样子。
     *
     * ⚠️ **兜底**：万一会话还没准备好（token 缺失）⇒ ⇒ startAssistantActivity
     * 会抛 IllegalStateException ⇒ ⇒ 那时**不许沉默** ⇒ ⇒ 直接起 Activity
     * ⇒ ⇒ 宁可丑一点，也不能「按了助理键什么也没发生」。
     */
    private fun openShadowUi() {
        val intent = Intent(context, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        try {
            startAssistantActivity(intent)
            AppLog.i(TAG, "已请系统拉起影的界面（assistant 层）")
            return
        } catch (e: Exception) {
            AppLog.w(TAG, "startAssistantActivity 起不来（" + e.message + "）⇒ ⇒ 兜底直接起 Activity")
        }
        try {
            context.startActivity(intent)
            AppLog.i(TAG, "已直接拉起影的界面（兜底路径）")
        } catch (e: Exception) {
            AppLog.e(TAG, "❌ 影的界面拉不起来：" + e.message, e)
        }
    }

    /**
     * **把 AssistStructure 里的文字捞出来** —— 只为**留证据**，不参与决策。
     *
     * ⚠️ **有上限**：协助结构可以很大（整个窗口树）⇒ ⇒ 不设上限就是
     * 「为一个日志去遍历十万个节点」⇒ ⇒ 真机上会把会话卡住。
     */
    private fun screenTextOf(structure: AssistStructure?): String {
        if (structure == null) return ""
        val sb = StringBuilder()
        var budget = MAX_ASSIST_NODES
        for (i in 0 until structure.windowNodeCount) {
            val root = structure.getWindowNodeAt(i).rootViewNode ?: continue
            appendNodeText(root, sb) { budget > 0 }
        }
        return sb.toString()
    }

    private fun appendNodeText(
        node: AssistStructure.ViewNode,
        sb: StringBuilder,
        budget: () -> Boolean,
    ) {
        if (!budget()) return
        val text = node.text?.toString()?.trim()
        if (!text.isNullOrEmpty()) {
            sb.append(text).append('\n')
        }
        for (i in 0 until node.childCount) {
            val child = node.getChildAt(i) ?: continue
            appendNodeText(child, sb, budget)
        }
    }

    companion object {
        private const val TAG = "ShadowVoiceAssist"

        /** 协助树最多遍历多少个节点（**证据够用就行** ⇒ ⇒ 别把会话卡住）。 */
        private const val MAX_ASSIST_NODES = 400

        private const val BACKGROUND_COLOR = 0xFF101014.toInt()
        private const val SECONDARY_COLOR = 0xFFB8B8C0.toInt()
    }
}
