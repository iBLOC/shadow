/* SPDX-License-Identifier: Apache-2.0 */
#ifndef SHADOW_ESP32_VAD_H
#define SHADOW_ESP32_VAD_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

/* 噪声底滚动窗口的**物理上限** —— 帧率 16 kHz / 60 ms 一拍 ⇒ 50 拍 = 3 秒。 */
#define SHADOW_VAD_MAX_WINDOW 64

/* 判定器吐出来的事件。 */
enum shadow_vad_event {
    /* 这一拍什么都没发生。 */
    SHADOW_VAD_EVENT_NONE = 0,
    /* 连续几拍高于阈值 ⇒ **开口了**。 */
    SHADOW_VAD_EVENT_SPEECH_START = 1,
    /* 说话之后静音够久 ⇒ **端点** ⇒ 这一段该交出去了。 */
    SHADOW_VAD_EVENT_SPEECH_END = 2,
};

/* 判定参数 —— 默认值与移动端那份**逐条对齐**（见 app/tests/vad_host_test.c）。 */
struct shadow_vad_params {
    /* 绝对能量下限（归一化 0..1）—— 再安静也不低于它。 */
    float absolute_floor;
    /* 相对噪声底的几倍 —— 阈值跟着环境走（嘈杂的车里要更狠）。 */
    float noise_factor;
    /* 连续几拍高于阈值才算「开口」。 */
    uint16_t speech_on_frames;
    /* 连续静音多久算「说完」（毫秒）。 */
    uint32_t silence_hangover_ms;
    /* 一段话至少要说这么久（毫秒）—— 太短不算一段。 */
    uint32_t min_speech_ms;
    /* 噪声底的滚动窗口长度（拍）。 */
    uint16_t window_size;
    /* 取窗口里的第几个百分位当噪声底。 */
    float noise_percentile;
    /* 阈值的**上限** —— 噪声底估过头时阈值不许涨到「人声都认不出」。 */
    float max_threshold;
};

/* 判定器状态 —— 调用方自己持有（栈上或静态都行）。 */
struct shadow_vad {
    struct shadow_vad_params params;
    float window[SHADOW_VAD_MAX_WINDOW];
    uint16_t window_len;
    uint16_t window_head;
    /* 连续「高于阈值」的拍数。 */
    uint16_t hot_frames;
    /* 这一段说了多久（毫秒）—— 只累计「高于阈值」的那部分。 */
    uint32_t hot_ms;
    /* 连续「低于阈值」的毫秒数。 */
    uint32_t silence_ms;
    /* 走过的总时长（毫秒）—— 事件时刻用它，不用墙上时钟。 */
    uint32_t elapsed_ms;
    /* 当前是不是在说话。 */
    int speaking;
    /* 这一段开口的时刻（elapsed_ms 口径）。 */
    uint32_t speech_start_ms;
};

/* 填默认参数。 */
void shadow_vad_params_default(struct shadow_vad_params *out);

/* 初始化（params 为 NULL ⇒ 用默认参数）。 */
void shadow_vad_init(struct shadow_vad *v, const struct shadow_vad_params *params);

/* 重新开始听（每次开一段都调）。 */
void shadow_vad_reset(struct shadow_vad *v);

/* 一拍 PCM ⇒ 归一化能量（0..1）—— RMS 除以满量程。 */
float shadow_vad_frame_level(const int16_t *pcm, size_t n_samples);

/* 当前噪声底（滚动窗口的**低分位**）。 */
float shadow_vad_noise_floor(const struct shadow_vad *v);

/* 当前阈值：绝对下限 ＋ 相对噪声底 ＋ **上限封顶**。 */
float shadow_vad_threshold(const struct shadow_vad *v);

/* 当前是不是在说话（判据，不是「麦克风开没开」）。 */
int shadow_vad_is_speaking(const struct shadow_vad *v);

/* 喂一拍**能量** ⇒ ⇒ 返回这一拍的事件。 */
enum shadow_vad_event shadow_vad_push_level(struct shadow_vad *v, float level,
                                            uint32_t frame_ms);

/* 喂一拍 **PCM** ⇒ ⇒ 算能量再喂进去（省得调用方自己算一遍）。 */
enum shadow_vad_event shadow_vad_push_frame(struct shadow_vad *v, const int16_t *pcm,
                                            size_t n_samples, uint32_t frame_ms);

#ifdef __cplusplus
}
#endif

#endif /* SHADOW_ESP32_VAD_H */
