package com.ibloc.shadow.audio

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import com.ibloc.shadow.AppLog
import java.io.File
import java.io.RandomAccessFile

/**
 * **用 AudioTrack 播一段 WAV** —— app 自己的出声路径（**不是 MediaPlayer**）。
 *
 * ⚠️ **为什么不用 MediaPlayer**（2026-12-08 台账 U+3A0B）：
 *   `MediaPlayer` 只吃文件／URL ⇒ ⇒ 它**自己**解码 ⇒ ⇒ 我们**拿不到**播出去
 *   的波形 ⇒ ⇒ 回声消除要的「远端参考」就**没有** ⇒ ⇒ 而没有参考 ⇒ ⇒
 *   回声消不掉 ⇒ ⇒ 全双工不成立。
 *   ⇒ ⇒ 自己解码 ＋ AudioTrack ⇒ ⇒ **同一份 PCM** 一路出声、一路当参考。
 *
 * ⚠️ **本类只处理 WAV**（16-bit PCM）—— 端脑／neuron 那两条腿回的是 **mp3**
 *   ⇒ ⇒ 那两条腿要拿到参考，得再用 `MediaCodec` 解一遍 ⇒ ⇒ **那一格还没做**
 *   （台账里如实记着）。
 */
class PcmTrackPlayer(private val context: Context) {

    private var track: AudioTrack? = null
    private var thread: Thread? = null

    /** 采样率（16 kHz 那一档）。 */
    var sampleRate: Int = 16000
        private set

    /** **渲染 PCM 的出口** —— 回声消除的远端参考从这里出去。 */
    var tap: ((ShortArray) -> Unit)? = null

    /** 播完（主线程之外调用）。 */
    var onFinished: (() -> Unit)? = null

    /**
     * **播一个 WAV 文件**。
     *
     * @param usage `media`（普通播放）／`voice`（通信类音源 ⇒ ⇒ 走 HAL 的 voice 通路）
     * @return 真的开始播了没有。
     */
    fun playWav(file: File, usage: String = "media"): Boolean {
        stop()
        if (!file.exists()) {
            AppLog.w(TAG, "playWav: 文件不在 ⇒ ⇒ $file")
            return false
        }
        val wav = readWav(file) ?: run {
            AppLog.w(TAG, "playWav: 解不出 WAV ⇒ ⇒ $file")
            return false
        }
        sampleRate = wav.rate
        val usageAttr = if (usage == "voice") {
            AudioAttributes.USAGE_VOICE_COMMUNICATION
        } else {
            AudioAttributes.USAGE_MEDIA
        }
        val attrs = AudioAttributes.Builder()
            .setUsage(usageAttr)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
            .build()
        val format = AudioFormat.Builder()
            .setSampleRate(wav.rate)
            .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
            .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
            .build()
        val minBuf = AudioTrack.getMinBufferSize(
            wav.rate, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT
        )
        if (minBuf <= 0) {
            AppLog.w(TAG, "playWav: AudioTrack 最小缓冲算不出来 ⇒ ⇒ $minBuf")
            return false
        }
        // ⚠️ **缓冲别太大** —— 缓冲越大 ⇒ ⇒ 声音真正出声的时刻离「写进去」越远
        // ⇒ ⇒ 回声到达麦克风时比参考晚得越多 ⇒ ⇒ AEC 的延迟搜索负担越重。
        val bufferBytes = maxOf(minBuf, FRAME_SAMPLES * 2 * 4)
        return try {
            val t = AudioTrack.Builder()
                .setAudioAttributes(attrs)
                .setAudioFormat(format)
                .setBufferSizeInBytes(bufferBytes)
                .setTransferMode(AudioTrack.MODE_STREAM)
                .build()
            if (t.state != AudioTrack.STATE_INITIALIZED) {
                AppLog.w(TAG, "playWav: AudioTrack 没起来")
                t.release()
                return false
            }
            track = t
            t.play()
            thread = Thread({
                val samples = wav.samples
                var off = 0
                val chunk = ShortArray(FRAME_SAMPLES)
                while (off < samples.size && !Thread.currentThread().isInterrupted) {
                    val n = minOf(FRAME_SAMPLES, samples.size - off)
                    java.util.Arrays.fill(chunk, 0, n, 0.toShort())
                    System.arraycopy(samples, off, chunk, 0, n)
                    val written = t.write(chunk, 0, n)
                    if (written < 0) break
                    // ⚠️ **参考从这里出去** —— 与「真正写进 AudioTrack 的那份」
                    // ⇒ ⇒ **同一个数组** ⇒ ⇒ 逐样本一致（不是「差不多」）。
                    tap?.invoke(chunk.copyOf(n))
                    off += n
                }
                onFinished?.invoke()
            }, "PcmTrackPlayer")
            thread?.start()
            AppLog.d(TAG, "playWav: 开始播 ${file.name} rate=${wav.rate} samples=${wav.samples.size}")
            true
        } catch (e: Exception) {
            AppLog.e(TAG, "playWav 失败: $e")
            false
        }
    }

    /** **停**（打断朗读时会调）。 */
    fun stop() {
        thread?.interrupt()
        thread = null
        runCatching { track?.stop() }
        runCatching { track?.release() }
        track = null
    }

    /** **WAV 的内容**（单声道 16-bit）。 */
    private data class Wav(val rate: Int, val samples: ShortArray)

    /**
     * **读 WAV**（RIFF/WAVE，`fmt ` ＋ `data` 两块）⇒ ⇒ 单声道 16-bit。
     *
     * ⚠️ **只认 16-bit PCM** —— 别的形状（如 8-bit／浮点）⇒ ⇒ 老实说「不认识」。
     */
    private fun readWav(file: File): Wav? {
        return try {
            RandomAccessFile(file, "r").use { raf ->
                val header = ByteArray(12)
                raf.readFully(header)
                if (String(header, 0, 4, Charsets.US_ASCII) != "RIFF" ||
                    String(header, 8, 4, Charsets.US_ASCII) != "WAVE"
                ) {
                    // ⚠️ **失败要说真话** —— 说清「头就不是 RIFF/WAVE」⇒ ⇒ 别只丢一个 null。
                    AppLog.w(TAG, "readWav: 头不是 RIFF/WAVE ⇒ ⇒ ${file.name}")
                    return null
                }
                var rate = 0
                var channels = 0
                var bits = 0
                var dataOffset = -1L
                var dataLength = 0L
                while (raf.filePointer + 8 <= raf.length()) {
                    val id = ByteArray(4)
                    raf.readFully(id)
                    // ⚠️⚠️ **尺寸必须按小端读** —— WAV 是小端 ⇒ ⇒ 而
                    // ⚠️ `RandomAccessFile.readInt()` 是**大端** ⇒ ⇒ 用它读
                    // ⚠️ 「fmt 」的 16 会变成 0x10000000 ⇒ ⇒ 指针直接跳飞 ⇒ ⇒
                    // ⚠️ **找不到 data 块** ⇒ ⇒ 「解不出 WAV」（真撞：2026-12-08）。
                    val size = readLeInt(raf)
                    val chunkId = String(id, 0, 4, Charsets.US_ASCII)
                    if (chunkId == "fmt ") {
                        val fmt = ByteArray(16)
                        raf.readFully(fmt)
                        // ⚠️⚠️⚠️ **三个字段全按小端读**（WAV 是小端）——
                        // ⚠️ 这一处我**写反了三回**（`fmt[2] shl 8 | fmt[3]` 那是
                        // ⚠️ **大端**）⇒ ⇒ 读出来是 channels=256／rate=2151546880／
                        // ⚠️ bits=4096 ⇒ ⇒ 真值 1／16000／16（真撞：2026-12-08）。
                        // ⚠️ 纪律：**字节级解析先在主机上跑一遍同一份逻辑**。
                        channels = ((fmt[3].toInt() and 0xFF) shl 8) or (fmt[2].toInt() and 0xFF)
                        rate = (((fmt[7].toLong() and 0xFF) shl 24) or
                            ((fmt[6].toLong() and 0xFF) shl 16) or
                            ((fmt[5].toLong() and 0xFF) shl 8) or
                            (fmt[4].toLong() and 0xFF)).toInt()
                        bits = ((fmt[15].toInt() and 0xFF) shl 8) or (fmt[14].toInt() and 0xFF)
                        raf.skipBytes((size - 16).toInt())
                    } else if (chunkId == "data") {
                        dataOffset = raf.filePointer
                        dataLength = size
                        break
                    } else {
                        raf.skipBytes(size.toInt())
                    }
                    if ((size and 1L) == 1L) raf.skipBytes(1)
                }
                if (dataOffset < 0 || rate <= 0 || channels <= 0) {
                    // ⚠️ **失败要说真话** —— 把读到的东西报出来（不然只能猜）。
                    AppLog.w(
                        TAG,
                        "readWav: 块没读全 ⇒ ⇒ dataOffset=$dataOffset rate=$rate " +
                            "channels=$channels bits=$bits（${file.name}）",
                    )
                    return null
                }
                if (bits != 16) {
                    AppLog.w(TAG, "readWav: 只认 16-bit ⇒ ⇒ 这一段是 $bits-bit")
                    return null
                }
                val bytes = ByteArray((dataLength).toInt())
                raf.seek(dataOffset)
                raf.readFully(bytes)
                val frames = bytes.size / 2 / channels
                val out = ShortArray(frames)
                for (i in 0 until frames) {
                    var acc = 0
                    for (c in 0 until channels) {
                        val idx = (i * channels + c) * 2
                        val lo = bytes[idx].toInt() and 0xFF
                        val hi = bytes[idx + 1].toInt()
                        acc += ((hi shl 8) or lo).toShort().toInt()
                    }
                    out[i] = (acc / channels).toShort()
                }
                Wav(rate, out)
            }
        } catch (e: Exception) {
            AppLog.e(TAG, "readWav 失败: $e")
            null
        }
    }

    companion object {
        private const val TAG = "PcmTrackPlayer"

        /** **小端读一个 32 位整数**（WAV 的 chunk 尺寸就是小端）。 */
        private fun readLeInt(raf: RandomAccessFile): Long {
            val b0 = raf.read()
            val b1 = raf.read()
            val b2 = raf.read()
            val b3 = raf.read()
            if (b0 < 0 || b1 < 0 || b2 < 0 || b3 < 0) return -1L
            return (b0.toLong() and 0xFF) or ((b1.toLong() and 0xFF) shl 8) or
                ((b2.toLong() and 0xFF) shl 16) or ((b3.toLong() and 0xFF) shl 24)
        }

        /** **10 ms 一帧**（16 kHz ⇒ 160 样本）—— APM 的帧粒度。 */
        const val FRAME_SAMPLES = 160
    }
}