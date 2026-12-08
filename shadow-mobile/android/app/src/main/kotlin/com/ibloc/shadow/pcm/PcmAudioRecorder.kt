/*
 * Copyright 2025 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package com.ibloc.shadow.pcm

import android.annotation.SuppressLint
import android.content.Context
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Handler
import android.os.Looper
import android.util.Log
import com.ibloc.shadow.AppLog
import io.flutter.plugin.common.EventChannel
import java.io.ByteArrayOutputStream
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private const val TAG = "PcmAudioRecorder"

const val SAMPLE_RATE = 16000
private const val CHANNEL_CONFIG = AudioFormat.CHANNEL_IN_MONO
private const val AUDIO_FORMAT = AudioFormat.ENCODING_PCM_16BIT
private const val MAX_DURATION_MS = 30000L

/**
 * **APM 的帧长** —— 10 ms（16 kHz ⇒ 160 样本）。
 *
 * ⚠️ WebRTC 的 APM **只吃整 10 ms** ⇒ ⇒ 采集块凑不齐整帧时，**零头留到
 *   下一块**（见 [applyAec]）⇒ ⇒ 不许让每块尾巴绕过 AEC。
 */
private const val FRAME_SAMPLES = 160

class PcmAudioRecorder(private val context: Context) {

    /**
     * **音源三档** —— 回声消不消得掉**取决于音源** ⇒ ⇒ 哪一档能消 ⇒ ⇒ **只能实测**。
     *
     * ⚠️ **为什么必须测**：平台的 AEC（`AcousticEchoCanceler`）多数机型
     * ⇒ ⇒ 只在**通信类音源**上生效（厂商 HAL 路径）⇒ ⇒ 用 `MIC` 录 ⇒ ⇒
     * ⇒ ⇒ **回声原样进来**（真机读数 2026-12-08：录麦与声源的语音段边界
     * ⇒ ⇒ **逐位对齐** ⇒ ⇒ 没有任何抑制）⇒ ⇒ 「全双工」那一格必须自己兜。
     */
    enum class Source { MIC, VOICE_COMMUNICATION, VOICE_RECOGNITION }

    private var source: Source = Source.MIC

    /** **换音源** —— 下一次 [startRecording] 生效。 */
    fun setSource(s: Source) {
        source = s
    }

    /** **平台音频效果器的可用性**（真机读数用）—— AEC／NS／AGC 各一档。 */
    fun audioEffectsAvailability(): String {
        fun flag(x: Boolean) = if (x) "yes" else "no"
        return "aec=" + flag(android.media.audiofx.AcousticEchoCanceler.isAvailable()) +
            " ns=" + flag(android.media.audiofx.NoiseSuppressor.isAvailable()) +
            " agc=" + flag(android.media.audiofx.AutomaticGainControl.isAvailable())
    }
    private var audioRecord: AudioRecord? = null

    /**
     * **回声消除**（WebRTC APM）—— 全双工的地基（2026-12-08 台账 U+3A0B）。
     *
     * ⚠️ **平台 AEC 那一格已被实测判死**（`aec=yes` 但对 app 自己的播放
     *   **完全不生效**：三档音源包络相关 0.92-0.94）⇒ ⇒ 根因是**平台拿不到
     *   远端参考** ⇒ ⇒ 那一格**只能自己兜**：参考＝我们自己播出去的那份 PCM
     *   （`PcmTrackPlayer` ⇒ ⇒ `EchoReference` ⇒ ⇒ 喂给 APM）。
     *
     * ⚠️ **算法不是自己写的** —— 是 **WebRTC 的 APM（AEC3，BSD-3）**，本仓只
     *   做胶水（`ShadowAec`）⇒ ⇒ 自研 NLMS 是这一族里最差的一档（已放弃）。
     */
    private var aec: com.ibloc.shadow.audio.ShadowAec? = null

    /** **要不要开回声消除**（这一格由上层选：探针要做 A/B 对照）。 */
    private var aecEnabled = false

    /**
     * **APM 帧零头**（上一块没凑满 10 ms 的那些）——
     *
     * ⚠️ **为什么要有它**：APM 只吃**整 10 ms**（16 kHz ⇒ 160 样本）⇒ ⇒
     *   采集块的大小由设备决定（Fold 5 上是 1600 样本＝整 10 帧，但别的机器
     *   不一定）⇒ ⇒ **零头必须留到下一块** ⇒ ⇒ 否则每块尾巴那一小段**绕过
     *   了 AEC**（⇒ ⇒ 回声从缝里漏回来 ⇒ ⇒ 「消掉了」是假的）。
     */
    private var aecCarry = ByteArray(0)
    private val isRecording = AtomicBoolean(false)
    private val audioStream = ByteArrayOutputStream()
    private var recordingStartTime: Long = 0
    private var audioEventSink: EventChannel.EventSink? = null
    private val streamChunkSize = 4096

    /// **最近一拍的 RMS 振幅**（0..32767）—— 客户端 VAD 的**唯一真源**。
    ///
    /// ⚠️ **以前这里恒 0** ⇒ ⇒ `amplitudeStream` 只好拿「时间取模」伪造一条
    /// 波形 ⇒ ⇒ 那不是 VAD，是**动画** ⇒ ⇒ 「说完自动停」永远做不出来。
    /// ⇒ ⇒ 现在由**录制循环自己算**（读到的样本就地算 RMS）⇒ ⇒ 真值。
    ///
    /// ⚠️ `@Volatile` —— 录制循环在 IO 线程写、`getAmplitude()` 在主线程读。
    @Volatile
    private var lastRms: Int = 0

    /** 录制循环**自己跑**用的作用域（见 [launchRecordingLoop]）。 */
    private val recordingScope = CoroutineScope(Dispatchers.IO + SupervisorJob())

    /**
     * Check if audio recording permission is granted
     */
    fun hasPermission(): Boolean {
        return context.checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) ==
            android.content.pm.PackageManager.PERMISSION_GRANTED
    }

    /**
     * Start recording PCM audio
     * @return true if recording started successfully
     */
    @SuppressLint("MissingPermission")
    suspend fun startRecording(): Boolean = withContext(Dispatchers.IO) {
        if (isRecording.get()) {
            AppLog.w(TAG, "Already recording")
            return@withContext false
        }

        val minBufferSize = AudioRecord.getMinBufferSize(SAMPLE_RATE, CHANNEL_CONFIG, AUDIO_FORMAT)
        if (minBufferSize == AudioRecord.ERROR || minBufferSize == AudioRecord.ERROR_BAD_VALUE) {
            AppLog.e(TAG, "Invalid buffer size: $minBufferSize")
            return@withContext false
        }

        try {
            // ⚠️ **音源是选出来的**（见 [Source]）—— 回声消不消得掉全看这一行。
            val audioSource = when (source) {
                Source.MIC -> MediaRecorder.AudioSource.MIC
                Source.VOICE_COMMUNICATION -> MediaRecorder.AudioSource.VOICE_COMMUNICATION
                Source.VOICE_RECOGNITION -> MediaRecorder.AudioSource.VOICE_RECOGNITION
            }
            audioRecord = AudioRecord(
                audioSource,
                SAMPLE_RATE,
                CHANNEL_CONFIG,
                AUDIO_FORMAT,
                minBufferSize * 2
            )

            if (audioRecord?.state != AudioRecord.STATE_INITIALIZED) {
                AppLog.e(TAG, "AudioRecord failed to initialize")
                audioRecord?.release()
                audioRecord = null
                return@withContext false
            }

            audioStream.reset()
            // ⚠️ **上一轮攒的零头也不许带进这一轮** ⇒ ⇒ 块不许跨会话拼接。
            pendingChunk.reset()
            audioRecord?.startRecording()
            // ⚠️ **回声消除那一格**（没开 ⇒ ⇒ 原样，不许「悄悄开了」）。
            if (aecEnabled) {
                com.ibloc.shadow.audio.EchoReference.reset()
                aec = com.ibloc.shadow.audio.ShadowAec.create(
                    SAMPLE_RATE, FRAME_SAMPLES, true, true, true,
                )
                if (aec == null) {
                    AppLog.w(TAG, "APM 起不来 ⇒ ⇒ 这一格判不了（回声消不掉）")
                } else {
                    AppLog.d(TAG, "APM 就绪 ⇒ ⇒ 回声消除开着")
                }
            }
            isRecording.set(true)
            recordingStartTime = System.currentTimeMillis()

            AppLog.d(TAG, "Recording started")

            // ⚠️⚠️ **录制循环必须自己跑（不许 await）** ——
            //
            // ⚠️ 以前这里是 `launchRecordingLoop(minBufferSize)` **直接 await**：
            // 那个函数是 `suspend` ＋ `while (isRecording.get())` ⇒ ⇒ 它**一直
            // 挂到录音结束**（30 秒上限）才返回 ⇒ ⇒ 于是 `startRecording()` 这个
            // 「**开始**」调用要 30 秒才回话 ⇒ ⇒ Dart 那边 `await` 30 秒才拿到
            // 「开始录上了」⇒ ⇒ `isRecordingAudio` 一直是假 ⇒ ⇒ **松手时那个
            // `if (isRecording)` 判假 ⇒ ⇒ 停录/转写那条路整个死锁**。
            //
            // ⇒ ⇒ 真机读数（2026-11-15）：`Recording started` 23:22:41 ⇒ ⇒
            //     `Max duration reached` 23:23:11 ⇒ ⇒ 界面到 23:25:33 才翻成
            //     「录音中…」—— **晚了整整 30 秒**。
            recordingScope.launch { launchRecordingLoop(minBufferSize) }
            AppLog.d(TAG, "Recording loop detached (start returns immediately)")

            true
        } catch (e: Exception) {
            AppLog.e(TAG, "Failed to start recording", e)
            audioRecord?.release()
            audioRecord = null
            false
        }
    }

    private suspend fun launchRecordingLoop(minBufferSize: Int) = withContext(Dispatchers.IO) {
        val buffer = ByteArray(minBufferSize)

        try {
            while (isRecording.get()) {
                val elapsed = System.currentTimeMillis() - recordingStartTime
                if (elapsed >= MAX_DURATION_MS) {
                    // ⚠️⚠️ **这里不许把麦克风关上** —— 以前到上限就
                    // ⇒ ⇒ `releaseRecorder()` + `break` ⇒ ⇒ **麦克风死了**
                    // ⇒ ⇒ 而 Dart 侧**还显示「在听」**⇒ ⇒ **失败长得像成功**
                    // ⇒ ⇒（真机读数 2026-12-08：陪伴回路的麦只活 30 秒 ⇒ ⇒
                    // ⇒ ⇒ 之后那一路是**聋的**，而界面一点没说）
                    //
                    // ⇒ ⇒ 现在：**滚动重启**（换一个新的 AudioRecord，缓冲区清零）
                    // ⇒ ⇒ ⇒ 麦克风**一直开着**（「陪伴」就靠这个）
                    // ⇒ ⇒ ⇒ 缓冲**有界**（每轮清零 ⇒ ⇒ 不涨内存）。
                    AppLog.d(TAG, "Max duration reached ($MAX_DURATION_MS ms) ⇒ ⇒ 滚动重启（麦克风不许死）")
                    audioStream.reset()
                    recordingStartTime = System.currentTimeMillis()
                    if (!restartCapture(minBufferSize)) break
                    continue
                }

                // ⚠️ `stopRecording()` 会先 `stop()` 录音器 ⇒ ⇒ 阻塞中的 `read`
                // 抛异常是**正常收尾**、不是故障 ⇒ ⇒ 记一笔就收工（不许炸）。
                val bytesRead = try {
                    audioRecord?.read(buffer, 0, buffer.size) ?: 0
                } catch (e: Exception) {
                    AppLog.d(TAG, "Recording loop closed: $e")
                    break
                }
                if (bytesRead > 0) {
                    // ⚠️ **先过回声消除**（开了才过）⇒ ⇒ 录下来的、发给
                    // 客户端的、算振幅的，**都是消过回声的那一份** ⇒ ⇒
                    // VAD／ASR 看到的才是「用户的话」而不是「agent 的话」。
                    val processed = applyAec(buffer, bytesRead)
                    if (processed.isNotEmpty()) {
                        audioStream.write(processed, 0, processed.size)
                        // ⚠️ **真振幅**：这一拍读到的样本就地算 RMS ⇒ ⇒ 客户端
                        // 拿得到**真**能量 ⇒ ⇒ VAD 才有地基。
                        lastRms = computeRms(processed, processed.size)
                        emitChunks(processed, processed.size)
                    }
                }
            }
        } catch (e: Exception) {
            // ⚠️ 这个循环现在**自己跑**（不再被 `startRecording` await）⇒ ⇒
            // 这里的异常**没有调用方接着** ⇒ ⇒ 必须自己兜住（否则整个 App 崩）。
            AppLog.e(TAG, "Recording loop crashed", e)
        }
    }

    /**
     * **滚动重启**（换一个新的 AudioRecord）—— 麦克风不许在中途死掉。
     *
     * ⚠️ 旧的先 `releaseRecorder()`（它会把 `audioRecord` 置空）⇒ ⇒ 然后
     *   再造一个新的 ⇒ ⇒ ⇒ 一次 read 的空档只有几毫秒（可接受）。
     */
    private fun restartCapture(minBufferSize: Int): Boolean {
        try {
            releaseRecorder()
            // ⚠️ **音源是选出来的**（见 [Source]）—— 回声消不消得掉全看这一行。
            val audioSource = when (source) {
                Source.MIC -> MediaRecorder.AudioSource.MIC
                Source.VOICE_COMMUNICATION -> MediaRecorder.AudioSource.VOICE_COMMUNICATION
                Source.VOICE_RECOGNITION -> MediaRecorder.AudioSource.VOICE_RECOGNITION
            }
            audioRecord = AudioRecord(
                audioSource,
                SAMPLE_RATE,
                CHANNEL_CONFIG,
                AUDIO_FORMAT,
                minBufferSize * 2
            )
            if (audioRecord?.state != AudioRecord.STATE_INITIALIZED) {
                AppLog.e(TAG, "AudioRecord failed to initialize (滚动重启)")
                releaseRecorder()
                return false
            }
            audioRecord?.startRecording()
            AppLog.d(TAG, "Capture restarted (滚动重启完成)")
            return true
        } catch (e: Exception) {
            AppLog.e(TAG, "滚动重启失败", e)
            releaseRecorder()
            return false
        }
    }

    /**
     * **过一遍回声消除** —— 没开 / APM 起不来 ⇒ ⇒ 原样返回。
     *
     * ⚠️ **为什么参考从 [com.ibloc.shadow.audio.EchoReference] 取**：AEC 要的
     *   是「**我们自己播出去的那份波形**」⇒ ⇒ 平台 AEC 之所以对 app 自己的
     *   播放无效（真机实测 0.92-0.94），就是因为**它没有这份参考**。
     *
     * ⚠️ **零头不许丢**：凑不满整帧的部分**留到下一块**（[aecCarry]）⇒ ⇒
     *   否则每块尾巴那一小段**绕过 AEC** ⇒ ⇒ 「消掉了」是假的。
     */
    private fun applyAec(buffer: ByteArray, length: Int): ByteArray {
        val apm = aec ?: return buffer.copyOfRange(0, length)
        val frameBytes = FRAME_SAMPLES * 2
        val input = if (aecCarry.isEmpty()) {
            buffer.copyOfRange(0, length)
        } else {
            aecCarry + buffer.copyOfRange(0, length)
        }
        val usable = (input.size / frameBytes) * frameBytes
        if (usable == 0) {
            // ⚠️ **还没凑满一帧** ⇒ ⇒ 这一段先欠着（下一块再一起过）⇒ ⇒
            // ⇒ **不许**把它当成「处理过了」发出去。
            aecCarry = input
            return ByteArray(0)
        }
        aecCarry = input.copyOfRange(usable, input.size)
        val samples = usable / 2
        val shorts = ShortArray(samples)
        for (i in 0 until samples) {
            val lo = input[i * 2].toInt() and 0xFF
            val hi = input[i * 2 + 1].toInt()
            shorts[i] = ((hi shl 8) or lo).toShort()
        }
        // ⚠️ **参考帧从播放侧取**（同一份 PCM ⇒ ⇒ 逐样本一致）。
        val render = com.ibloc.shadow.audio.EchoReference.pull(samples)
        val out = apm.process(shorts, render, -1)
        val bytes = ByteArray(out.size * 2)
        for (i in out.indices) {
            val v = out[i].toInt()
            bytes[i * 2] = (v and 0xFF).toByte()
            bytes[i * 2 + 1] = ((v shr 8) and 0xFF).toByte()
        }
        return bytes
    }

    /** **要不要开回声消除**（探针要做 A/B 对照 ⇒ ⇒ 做成可选）。 */
    fun setAecEnabled(enabled: Boolean) {
        aecEnabled = enabled
    }

    /**
     * **参考信号延后多少帧**（10 ms 一帧）——
     *
     * ⚠️ **为什么要有这一档**（2026-12-08 真机读数）：这台机器的**麦克风通路**
     *   本身带 **~1060 ms** 延迟 ⇒ ⇒ 播放侧喂的参考与麦克风收到的回声**差 106 帧**
     *   ⇒ ⇒ 不对齐 ⇒ ⇒ AEC3 对不上 ⇒ ⇒ 残消不掉 ⇒ ⇒ 这一档就是**对齐那一格**。
     */
    fun setAecDelayFrames(frames: Int) {
        com.ibloc.shadow.audio.EchoReference.delayFrames = frames.coerceAtLeast(0)
    }

    /** **回声消除的统计量**（ERL／ERLE／延迟 —— 真机读数用）。 */
    fun aecStats(): String = aec?.stats() ?: ""

    /** 关掉并释放录音器（**麦克风不许一直被占着**）。 */
    private fun releaseRecorder() {
        try {
            audioRecord?.stop()
        } catch (e: Exception) {
            AppLog.e(TAG, "Error stopping recorder", e)
        }
        audioRecord?.release()
        audioRecord = null
    }

    /// **凑够一块再发**（2026-12-08）—— 事件流这一段以前是**死的**。
    ///
    /// ⚠️ 以前那一行是 `if (bytesRead >= streamChunkSize)` ⇒ ⇒ **一次 `read`
    ///   回来的字节数必须 ≥ 4096 才发** ⇒ ⇒ 而 16 kHz／单声道／16 bit 的
    ///   `getMinBufferSize` 在真机上只有 **3200 B** ⇒ ⇒ ⇒ **一块都发不出去**
    ///   ⇒ ⇒ ⇒ **Dart 侧一个字节都收不到** ⇒ ⇒ 客户端那套振幅判定也是死的
    ///   ⇒ ⇒ ⇒（没人发现 ⇒ ⇒ 因为「说完自动停」从来没成立过）
    ///
    /// ⚠️ **真机读数（2026-12-08）**：陪伴回路**开了麦、放了声源、一刀都没切出来**
    ///   ⇒ ⇒ 而界面还显示「在听」⇒ ⇒ **失败长得像成功**。
    ///
    /// ⇒ ⇒ 现在：**先攒，攒够 `streamChunkSize` 再发**（块大小恒定 ⇒ ⇒
    ///   下游那套窗口算得准）⇒ ⇒ 停录时把**剩下的零头**也发出去（不许丢尾巴）。
    private val pendingChunk = ByteArrayOutputStream()

    /** 往事件流里送字节 —— **攒够一块才发**。 */
    private fun emitChunks(buffer: ByteArray, length: Int) {
        val sink = audioEventSink ?: return
        pendingChunk.write(buffer, 0, length)
        while (pendingChunk.size() >= streamChunkSize) {
            val all = pendingChunk.toByteArray()
            val chunk = all.copyOfRange(0, streamChunkSize)
            pendingChunk.reset()
            pendingChunk.write(all, streamChunkSize, all.size - streamChunkSize)
            Handler(Looper.getMainLooper()).post { sink.success(chunk) }
        }
    }

    /** 停录时把**剩下的零头**也发出去（不许丢尾巴 ⇒ ⇒ 那一句话不许被砍掉）。 */
    private fun flushPending() {
        val sink = audioEventSink ?: return
        if (pendingChunk.size() == 0) return
        val chunk = pendingChunk.toByteArray()
        pendingChunk.reset()
        Handler(Looper.getMainLooper()).post { sink.success(chunk) }
    }

    /**
     * Stop recording and return the PCM audio data
     * @return ByteArray of 16-bit PCM audio data, or null if not recording
     */
    fun stopRecording(): ByteArray? {
        if (!isRecording.getAndSet(false)) {
            AppLog.w(TAG, "Not recording")
            return null
        }

        releaseRecorder()
        // ⚠️ **APM 那一格也要收**（不收 ⇒ ⇒ native 句柄漏着）。
        val stats = aecStats()
        aec?.release()
        aec = null
        aecCarry = ByteArray(0)
        if (stats.isNotEmpty()) AppLog.d(TAG, "APM stats: $stats")

        // ⚠️ **零头也要发出去** ⇒ ⇒ 那一句话的尾巴不许被砍掉。
        flushPending()

        val recordedBytes = audioStream.toByteArray()
        AppLog.d(TAG, "Recording stopped. Recorded ${recordedBytes.size} bytes (${recordedBytes.size / 2} samples)")

        return recordedBytes
    }

    /**
     * Cancel recording and discard audio data
     */
    fun cancelRecording() {
        if (!isRecording.getAndSet(false)) {
            return
        }

        try {
            audioRecord?.stop()
        } catch (_: Exception) {}

        audioRecord?.release()
        audioRecord = null
        audioStream.reset()
        pendingChunk.reset()

        AppLog.d(TAG, "Recording cancelled")
    }

    /**
     * **当前振幅**（0..32767）—— 客户端 VAD 的判据输入。
     *
     * ⚠️ **这里以前恒返回 0** ⇒ ⇒ 客户端那条 `amplitudeStream` 只好拿
     * 「时间取模」造一条假波形 ⇒ ⇒ 那不是 VAD，是动画 ⇒ ⇒ 「说完自动停」
     * 永远做不出来（而且**长得像能停**）。
     *
     * ⚠️ 现在返回的是**录制循环自己算的 RMS** ⇒ ⇒ 真值。
     */
    fun getAmplitude(): Int = lastRms

    /**
     * **16-bit PCM 的 RMS**（0..32767）。
     *
     * ⚠️ **小端**：低字节在前 ⇒ ⇒ 样本 = `lo | (hi << 8)`。
     * ⚠️ **只看读到的那些字节**（`length` 可能小于缓冲区）。
     */
    private fun computeRms(buffer: ByteArray, length: Int): Int {
        var sum = 0L
        var count = 0
        var i = 0
        while (i + 1 < length) {
            val lo = buffer[i].toInt() and 0xFF
            val hi = buffer[i + 1].toInt()
            val sample = ((hi shl 8) or lo).toShort().toInt()
            sum += sample.toLong() * sample.toLong()
            count++
            i += 2
        }
        if (count == 0) return 0
        val rms = Math.sqrt(sum.toDouble() / count).toInt()
        return rms.coerceIn(0, 32767)
    }

    /**
     * Get elapsed recording time in milliseconds
     */
    fun getElapsedTimeMs(): Long {
        return if (isRecording.get()) {
            System.currentTimeMillis() - recordingStartTime
        } else {
            0
        }
    }

    fun setEventSink(eventSink: EventChannel.EventSink?) {
        audioEventSink = eventSink
    }

    fun isRecording(): Boolean = isRecording.get()

    fun release() {
        cancelRecording()
        audioEventSink = null
    }
}