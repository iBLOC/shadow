/* SPDX-License-Identifier: Apache-2.0 */

/*
 * 端点判定（**客户端** VAD）—— 判「这一段话说完了没」。
 *
 * ## 为什么在**设备端**（而不是端脑）
 *
 * ⚠️ **大脑是通用 AG-UI 服务** ⇒ ⇒ 它不认识「麦克风」⇒ ⇒ 音频流、端点判定
 * **都在客户端**⇒ ⇒ 端脑**零改动**（这一族不做任何服务端 VAD）。
 *
 * ## 为什么是**纯 C**（不依赖 Zephyr）
 *
 * ⚠️ 这一族的核心是**判定逻辑** ⇒ ⇒ 它必须能**在开发机上被测** ⇒ ⇒
 * ⇒ ⇒ 不许把 Zephyr 头文件拖进来 ⇒ ⇒ 于是它是一个**纯 C99** 翻译单元 ⇒ ⇒
 * ⇒ ⇒ app/tests/vad_host_test.c 用宿主编译器直接编直接跑 ⇒ ⇒ ⇒ 固件整体
 * 仍由 CI 的 west build 兜底。
 *
 * ## 它判的是什么
 *
 * - **开口** ⇒ ⇒ 连续几拍能量高于阈值 ⇒ ⇒ 进入「正在说话」。
 * - **说完** ⇒ ⇒ 说话之后连续静音够久（hangover）⇒ ⇒ **端点** ⇒ ⇒ 这一段
 *   该交出去转写了。
 *
 * ## 噪声底怎么估（这一格最容易做错）
 *
 * ⚠️ **不能用「只在没人说话时更新」那种做法** —— 那是个**死循环**：环境噪声
 * 一上来（车里）⇒ ⇒ 每一拍都「像在说话」⇒ ⇒ 噪声底**永远学不到**⇒ ⇒
 * 阈值永远停在绝对下限 ⇒ ⇒ 噪声被当成人声。
 *
 * ⇒ ⇒ 改成**滚动窗口的低分位**：最近 N 拍里第 20 百分位 ≈ 噪声底 ⇒ ⇒
 * ⇒ ⇒ 就算这 N 拍里大半是人声，**安静的那些**仍把分位拉回真实噪声。
 *
 * ## 三条不许
 *
 * ❶ **不许拿伪造的能量判** —— 判据的输入必须是**真** RMS（就地算）。
 * ❷ **不许在安静期触发端点** —— 一进长对话就是安静 ⇒ ⇒ 那会把「还没说话」
 *   当成「说完了」⇒ ⇒ 发一段空音频出去。
 * ❸ **不许把「太短」当一句话** —— 咳嗽/碰麦 ⇒ ⇒ 那不是一段话。
 *
 * ## 时钟是**显式**的
 *
 * ⚠️ 移动端那份用墙上时钟（可注入）⇒ ⇒ 这一份用**帧长累加** ⇒ ⇒
 * ⇒ ⇒ 嵌入式里更贴切（不依赖 RTOS 时钟）⇒ ⇒ ⇒ 且**判据完全确定**。
 */

#include <shadow_esp32/vad.h>

#include <math.h>
#include <string.h>

void shadow_vad_params_default(struct shadow_vad_params *out)
{
    if (out == NULL) {
        return;
    }
    out->absolute_floor = 0.02f;
    out->noise_factor = 3.0f;
    out->speech_on_frames = 3;
    out->silence_hangover_ms = 800;
    out->min_speech_ms = 400;
    out->window_size = 50;
    out->noise_percentile = 0.2f;
    out->max_threshold = 0.35f;
}

void shadow_vad_init(struct shadow_vad *v, const struct shadow_vad_params *params)
{
    if (v == NULL) {
        return;
    }
    if (params != NULL) {
        v->params = *params;
    } else {
        shadow_vad_params_default(&v->params);
    }
    if (v->params.window_size == 0) {
        v->params.window_size = 1;
    }
    if (v->params.window_size > SHADOW_VAD_MAX_WINDOW) {
        v->params.window_size = SHADOW_VAD_MAX_WINDOW;
    }
    shadow_vad_reset(v);
}

void shadow_vad_reset(struct shadow_vad *v)
{
    if (v == NULL) {
        return;
    }
    v->window_len = 0;
    v->window_head = 0;
    v->hot_frames = 0;
    v->hot_ms = 0;
    v->silence_ms = 0;
    v->elapsed_ms = 0;
    v->speaking = 0;
    v->speech_start_ms = 0;
}

float shadow_vad_frame_level(const int16_t *pcm, size_t n_samples)
{
    if (pcm == NULL || n_samples == 0) {
        return 0.0f;
    }
    double acc = 0.0;
    for (size_t i = 0; i < n_samples; i++) {
        double s = (double)pcm[i] / 32768.0;
        acc += s * s;
    }
    double rms = sqrt(acc / (double)n_samples);
    if (rms < 0.0) {
        rms = 0.0;
    }
    if (rms > 1.0) {
        rms = 1.0;
    }
    return (float)rms;
}

/* 滚动窗口推入一格（**环形**）。
 *
 * ⚠️ ⚠️ **环长是 `cap`（窗口长度），不是物理数组长度** —— 这一格写错过一次：
 * head 用 `% SHADOW_VAD_MAX_WINDOW` 递增 ⇒ ⇒ 当 cap < 64 时 head 会**越过**
 * 物理数组的有效区 ⇒ ⇒ 窗口绕圈之后「按环序取」会取到**从没写过**的槽位
 * ⇒ ⇒ 噪声底算成 0 ⇒ ⇒ 阈值掉回绝对下限 ⇒ ⇒ 嘈杂环境里噪声被人声吞掉。
 * ⇒ ⇒ ⇒ 环上的一切运算**一律用 % cap**。 */
static void shadow_vad_window_push(struct shadow_vad *v, float value)
{
    uint16_t cap = v->params.window_size;

    if (v->window_len < cap) {
        uint16_t idx = (uint16_t)((v->window_head + v->window_len) % cap);
        v->window[idx] = value;
        v->window_len++;
        return;
    }
    v->window[v->window_head] = value;
    v->window_head = (uint16_t)((v->window_head + 1) % cap);
}

float shadow_vad_noise_floor(const struct shadow_vad *v)
{
    if (v == NULL || v->window_len == 0) {
        return 0.0f;
    }

    /* ⚠️ 环形窗口 ⇒ ⇒ **按环序**取出来（直接 memcpy 前 N 个会取到**陈旧**
     * 的槽位 ⇒ ⇒ 噪声底会算错）。 */
    float sorted[SHADOW_VAD_MAX_WINDOW];
    uint16_t cap = v->params.window_size;
    for (uint16_t i = 0; i < v->window_len; i++) {
        sorted[i] = v->window[(v->window_head + i) % cap];
    }

    /* 插入排序 —— 窗口 ≤ 64 个元素，O(n²) 完全够（而且不引第三方排序）。 */
    for (uint16_t i = 1; i < v->window_len; i++) {
        float key = sorted[i];
        int32_t j = (int32_t)i - 1;
        while (j >= 0 && sorted[j] > key) {
            sorted[j + 1] = sorted[j];
            j--;
        }
        sorted[j + 1] = key;
    }

    float pos = (float)(v->window_len - 1) * v->params.noise_percentile;
    int32_t idx = (int32_t)(pos + 0.5f);
    if (idx < 0) {
        idx = 0;
    }
    if (idx > (int32_t)v->window_len - 1) {
        idx = (int32_t)v->window_len - 1;
    }
    return sorted[idx];
}

float shadow_vad_threshold(const struct shadow_vad *v)
{
    if (v == NULL) {
        return 0.0f;
    }
    float base = shadow_vad_noise_floor(v);
    float rel = base * v->params.noise_factor;
    float thr = (rel > v->params.absolute_floor) ? rel : v->params.absolute_floor;
    if (thr > v->params.max_threshold) {
        thr = v->params.max_threshold;
    }
    return thr;
}

int shadow_vad_is_speaking(const struct shadow_vad *v)
{
    return (v != NULL && v->speaking) ? 1 : 0;
}

enum shadow_vad_event shadow_vad_push_level(struct shadow_vad *v, float level,
                                            uint32_t frame_ms)
{
    if (v == NULL) {
        return SHADOW_VAD_EVENT_NONE;
    }
    if (level < 0.0f) {
        level = 0.0f;
    }
    if (level > 1.0f) {
        level = 1.0f;
    }

    shadow_vad_window_push(v, level);
    float threshold = shadow_vad_threshold(v);
    enum shadow_vad_event event = SHADOW_VAD_EVENT_NONE;

    if (level > threshold) {
        v->hot_frames++;
        /* ⚠️ 只累计「高于阈值」的那部分 ⇒ ⇒ 尾部静音**不算**说话时长
         * ⇒ ⇒ 「咳嗽 ＋ 后面一段安静」不会被当成「说了一句话」。 */
        v->hot_ms += frame_ms;
        v->silence_ms = 0;
        if (!v->speaking && v->hot_frames >= v->params.speech_on_frames) {
            v->speaking = 1;
            v->speech_start_ms = v->elapsed_ms;
            event = SHADOW_VAD_EVENT_SPEECH_START;
        }
        v->elapsed_ms += frame_ms;
        return event;
    }

    v->hot_frames = 0;
    if (v->speaking) {
        v->silence_ms += frame_ms;
        if (v->silence_ms >= v->params.silence_hangover_ms) {
            uint32_t said_ms = v->hot_ms;
            v->speaking = 0;
            v->silence_ms = 0;
            v->hot_ms = 0;
            v->elapsed_ms += frame_ms;
            /* ⚠️ **说得不够久不算一段**（咳嗽／碰麦）⇒ ⇒ 不触发端点。 */
            if (said_ms >= v->params.min_speech_ms) {
                return SHADOW_VAD_EVENT_SPEECH_END;
            }
            return SHADOW_VAD_EVENT_NONE;
        }
    }
    v->elapsed_ms += frame_ms;
    return SHADOW_VAD_EVENT_NONE;
}

enum shadow_vad_event shadow_vad_push_frame(struct shadow_vad *v, const int16_t *pcm,
                                            size_t n_samples, uint32_t frame_ms)
{
    if (v == NULL) {
        return SHADOW_VAD_EVENT_NONE;
    }
    return shadow_vad_push_level(v, shadow_vad_frame_level(pcm, n_samples), frame_ms);
}
