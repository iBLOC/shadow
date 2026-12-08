package com.ibloc.shadow.audio

/**
 * **回声消除的「远端参考」环形缓冲** —— 存的是「**我们自己播出去的 PCM**」。
 *
 * ⚠️ **为什么必须有它**（2026-12-08 台账 U+3A0B）：
 *   回声＝扬声器放出去的那份声音绕回麦克风 ⇒ ⇒ 要消它 ⇒ ⇒ 必须知道
 *   「**放出去的是什么**」⇒ ⇒ 平台 AEC 之所以对 app 自己的播放**无效**，
 *   就是因为平台**拿不到这份参考**（它的参考来自系统级通话流）⇒ ⇒
 *   ⇒ 这一格**只能自己兜**。
 *
 * ⚠️ **谁往里写**：[PcmTrackPlayer]（自己解码 ＋ AudioTrack 出声的那一路）。
 * ⚠️ **谁从里读**：[com.ibloc.shadow.pcm.PcmAudioRecorder] 的回声消除那一格。
 *
 * ⚠️ **同步口径**：读与写都按**实时**速率走（16 kHz）⇒ ⇒ 只要播放与采集
 *   同时在跑，队列里的第 N 帧就对应「采集侧的第 N 帧附近」⇒ ⇒ 回声真正
 *   到达采集侧还差一个**声学延迟** ⇒ ⇒ 那一段由 AEC 自己估（我们不给提示）。
 */
object EchoReference {

    /** 一秒的容量（16 kHz）—— 够覆盖任何合理的播放缓冲。 */
    private const val CAPACITY = 16000

    private val lock = Any()
    private val buffer = ShortArray(CAPACITY)
    private var writeIndex = 0
    private var stored = 0

    /**
     * **延迟线**（把参考往后推多少帧）——
     *
     * ⚠️ **为什么需要它**（2026-12-08 真机读数）：这台机器的**麦克风通路本身**
     *   就有 **~1060 ms** 的延迟（真机量到：录到的回声比声源晚 1060 ms）⇒ ⇒
     *   ⇒ 「播放侧喂进去的参考」与「麦克风收到的回声」**差了 106 帧** ⇒ ⇒
     *   ⇒ 不对齐 ⇒ ⇒ AEC3 对不上 ⇒ ⇒ 残消不掉。
     *
     * ⚠️ **做法**：参考先进 `pending`，**压住 delaySamples 不给**⇒ ⇒ 交付给
     *   AEC 的那份就比「刚播出去的那份」**晚 delaySamples**⇒ ⇒ 两边对齐。
     */
    private var pending = ShortArray(0)

    /** **延迟多少帧**（10 ms 一帧）—— 由上层按实测设。 */
    @Volatile
    var delayFrames: Int = 0

    private val frameSamples = 160

    /** **写入**（播放侧调用）—— 满了就**丢最旧的**（宁可参考旧，也别让队列涨爆）。 */
    fun push(samples: ShortArray, count: Int = samples.size) {
        synchronized(lock) {
            for (i in 0 until count) {
                buffer[writeIndex] = samples[i]
                writeIndex = (writeIndex + 1) % CAPACITY
                if (stored < CAPACITY) stored++
            }
        }
    }

    /**
     * **取参考帧**（采集侧调用）—— 取**最旧**的那些；**不够就补零**。
     *
     * ⚠️ **补零是对的**：播放还没开始 ⇒ ⇒ 没有回声 ⇒ ⇒ 补零＝「没有参考」
     *   ⇒ ⇒ AEC 那一格不会凭空造出回声来。
     */
    fun pull(count: Int): ShortArray {
        val out = ShortArray(count)
        synchronized(lock) {
            // ❶ **先把 FIFO 里的新数据搬进 pending**（FIFO 只出不进）
            // ⚠️⚠️ **只能同速搬**（每轮搬 count 个）—— 若多搬 `keep` 个 ⇒ ⇒
            // ⚠️ pending **越撑越大** ⇒ ⇒ 延迟一路漂 ⇒ ⇒ 越跑越偏（真撞：写完自查抓到）。
            val take = minOf(count, stored)
            if (take > 0) {
                val moved = ShortArray(take)
                var readIndex = (writeIndex - stored + CAPACITY) % CAPACITY
                for (i in 0 until take) {
                    moved[i] = buffer[readIndex]
                    readIndex = (readIndex + 1) % CAPACITY
                }
                stored -= take
                pending = pending + moved
            }
            // ❷ **压住 delaySamples** ⇒ ⇒ 交付的那份就晚了那么多
            val keep = delayFrames * frameSamples
            // ⚠️ **pending 的常驻长度就是延迟量** ⇒ ⇒ 起始**预填 keep 个零**
            // ⚠️ （预填之后，每轮「搬 count 个／交 count 个」⇒ ⇒ 长度恒定）。
            if (pending.size < keep + count) {
                // ⚠️ **还没攒够** ⇒ ⇒ 这一块**没有参考**（补零）⇒ ⇒
                // ⇒ ⇒ 不许把「还没对齐」当成「消掉了」。
                return out
            }
            System.arraycopy(pending, 0, out, 0, count)
            pending = pending.copyOfRange(count, pending.size)
        }
        return out
    }

    /** **队列里还剩多少样本**（真机读数：看参考跟不跟得上）。 */
    fun availableSamples(): Int = synchronized(lock) { stored }

    /** **清空**（每一轮开始前调 ⇒ ⇒ 不把上一轮的参考带进来）。 */
    fun reset() {
        synchronized(lock) {
            writeIndex = 0
            stored = 0
            // ⚠️ **预填 keep 个零** ⇒ ⇒ pending 的常驻长度＝延迟量 ⇒ ⇒
            // ⇒ 每轮同速搬运 ⇒ ⇒ 延迟**恒定**（不预填 ⇒ ⇒ 延迟会一路缩水）。
            pending = ShortArray(delayFrames * frameSamples)
        }
    }

    /** **延迟线里压了多少样本**（真机读数：看对齐有没有跟上）。 */
    fun pendingSamples(): Int = synchronized(lock) { pending.size }
}