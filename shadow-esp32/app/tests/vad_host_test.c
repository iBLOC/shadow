/* SPDX-License-Identifier: Apache-2.0 */

/*
 * 端点判定（客户端 VAD）的**宿主端判据**。
 *
 * ## 为什么要有这一份
 *
 * ⚠️ 这一族的核心是**判定逻辑** ⇒ ⇒ 它必须能**在开发机上被测** ⇒ ⇒
 * ⇒ ⇒ 于是 vad.c 是一个**纯 C99** 翻译单元（不依赖 Zephyr）⇒ ⇒ 这一份用
 * 宿主编译器直接编直接跑 ⇒ ⇒ ⇒ **读数是真的**（不是「CI 绿了就算」）。
 *
 * ⚠️ 固件整体仍由 CI 的 west build 兜底 —— 那是**编译级**证据；这一份是
 * **判据级**证据（逻辑对不对）⇒ ⇒ 两级**不许**互相顶替。
 *
 * ## 怎么跑
 *
 *   ./run_host_tests.sh                 （Linux / macOS / WSL / MSYS）
 *   powershell -File run_host_tests.ps1 （Windows）
 *
 * 退出码 0 = 全绿；非 0 = 有红（并打印是哪一条）。
 */

#include <shadow_esp32/vad.h>

#include <math.h>
#include <stdio.h>
#include <string.h>

static int g_failures = 0;
static int g_checks = 0;

#define CHECK(cond, ...)                                                   \
    do {                                                                   \
        g_checks++;                                                        \
        if (!(cond)) {                                                     \
            g_failures++;                                                  \
            printf("  [红] %s:%d  ", __FILE__, __LINE__);                  \
            printf(__VA_ARGS__);                                           \
            printf("\n");                                                 \
        }                                                                  \
    } while (0)

/* 固件那一拍是 16 kHz / 60 ms。 */
#define FRAME_MS 60u

/* 喂 n 拍同一个能量，返回触发端点的次数。 */
static int feed_level(struct shadow_vad *v, float level, int n)
{
    int ends = 0;
    for (int i = 0; i < n; i++) {
        enum shadow_vad_event ev = shadow_vad_push_level(v, level, FRAME_MS);
        if (ev == SHADOW_VAD_EVENT_SPEECH_END) {
            ends++;
        }
    }
    return ends;
}

/* 喂一拍同样的 PCM（常数），返回那一拍的能量。 */
static float feed_const_pcm(struct shadow_vad *v, int16_t sample)
{
    int16_t pcm[960];
    for (int i = 0; i < 960; i++) {
        pcm[i] = sample;
    }
    (void)shadow_vad_push_frame(v, pcm, 960, FRAME_MS);
    return shadow_vad_frame_level(pcm, 960);
}

int main(void)
{
    printf("shadow-esp32 端点判定（客户端 VAD）宿主判据\n");

    /* ❶ 能量必须是**真** RMS —— 不是 0，也不是常数。 */
    {
        struct shadow_vad v;
        shadow_vad_init(&v, NULL);

        int16_t zeros[960];
        memset(zeros, 0, sizeof(zeros));
        CHECK(shadow_vad_frame_level(zeros, 960) == 0.0f,
              "静音的能量必须是 0（实测 %f）",
              (double)shadow_vad_frame_level(zeros, 960));

        float half = feed_const_pcm(&v, 16384);
        CHECK(half > 0.49f && half < 0.51f,
              "半量程常数 ⇒ 能量约 0.5（实测 %f）", (double)half);

        int16_t pcm[960];
        for (int i = 0; i < 960; i++) {
            pcm[i] = (int16_t)(8000.0 * sin(2.0 * 3.14159265358979 * 1000.0 * i / 16000.0));
        }
        float sine = shadow_vad_frame_level(pcm, 960);
        CHECK(sine > 0.16f && sine < 0.18f,
              "1 kHz / 幅 8000 的正弦 ⇒ 能量约 0.1726（实测 %f）", (double)sine);
    }

    /* ❷ **安静期不许触发端点** —— 一进长对话就是安静 ⇒ ⇒ 那会把「还没说话」
     *     当成「说完了」。 */
    {
        struct shadow_vad v;
        shadow_vad_init(&v, NULL);
        int ends = feed_level(&v, 0.0f, 60);
        CHECK(ends == 0, "安静期不许触发端点（实测 %d 次）", ends);
        CHECK(shadow_vad_is_speaking(&v) == 0, "安静期不许判「在说话」");
    }

    /* ❸ 说话之后静音 ⇒ ⇒ **恰好一次**端点。 */
    {
        struct shadow_vad v;
        shadow_vad_init(&v, NULL);
        feed_level(&v, 0.5f, 10); /* 600 ms 的人声 */
        CHECK(shadow_vad_is_speaking(&v) == 1, "说了 600 ms ⇒ 判「在说话」");

        int ends = feed_level(&v, 0.0f, 14); /* 840 ms 的静音 ⇒ ≥ 800 hangover */
        CHECK(ends == 1, "说完之后静音够久 ⇒ 端点**恰好一次**（实测 %d 次）", ends);

        /* 端点之后再喂静音 ⇒ ⇒ **不许**再触发（否则一次话发两遍）。 */
        int again = feed_level(&v, 0.0f, 30);
        CHECK(again == 0, "端点之后不许再触发（实测 %d 次）", again);
    }

    /* ❹ **太短不算一段** —— 咳嗽／碰麦。 */
    {
        struct shadow_vad v;
        shadow_vad_init(&v, NULL);
        feed_level(&v, 0.5f, 3); /* 180 ms < 400 ms 下限 */
        int ends = feed_level(&v, 0.0f, 20);
        CHECK(ends == 0, "说得不够久 ⇒ 不许触发端点（实测 %d 次）", ends);
    }

    /* ❺ 噪声底会**适应**环境，但阈值**封顶** —— 恒定喂 0.4 时，低分位也是
     *     0.4 ⇒ ⇒ 没有上限的话阈值 = 1.2 ⇒ ⇒ 人声自己都高不过阈值 ⇒ ⇒
     *     端点**永不**触发。 */
    {
        struct shadow_vad v;
        shadow_vad_init(&v, NULL);
        int starts = 0;
        for (int i = 0; i < 60; i++) {
            if (shadow_vad_push_level(&v, 0.4f, FRAME_MS) == SHADOW_VAD_EVENT_SPEECH_START) {
                starts++;
            }
        }
        CHECK(starts == 1, "恒定 0.4 ⇒ 阈值封顶 ⇒ 人声仍认得出（实测开口 %d 次）",
              starts);
        CHECK(shadow_vad_threshold(&v) <= 0.35f + 1e-6f,
              "阈值不许超过上限（实测 %f）", (double)shadow_vad_threshold(&v));
    }

    /* ❻ **滚动窗口**是环形的 ⇒ ⇒ 噪声底只由**最近**的那些拍算。 */
    {
        struct shadow_vad_params p;
        struct shadow_vad v;
        shadow_vad_params_default(&p);
        p.window_size = 4;
        shadow_vad_init(&v, &p);

        feed_level(&v, 0.9f, 2);
        feed_level(&v, 0.1f, 4); /* 把那两拍高值挤出去 */

        float floor = shadow_vad_noise_floor(&v);
        CHECK(floor > 0.09f && floor < 0.11f,
              "窗口满了以后噪声底只算最近的几拍（实测 %f）", (double)floor);
    }

    /* ❼ 安静期**不许**发「开口」。 */
    {
        struct shadow_vad v;
        shadow_vad_init(&v, NULL);
        int starts = 0;
        for (int i = 0; i < 60; i++) {
            if (shadow_vad_push_level(&v, 0.0f, FRAME_MS) == SHADOW_VAD_EVENT_SPEECH_START) {
                starts++;
            }
        }
        CHECK(starts == 0, "安静期不许开口（实测 %d 次）", starts);
    }

    /* ❾ **窗口绕圈之后**，噪声底只由**最近**的那些拍算。
     *
     * ⚠️ 这一条钉的是**一个真 bug**：环形窗口的 head 曾经用物理数组长度
     * （64）取模，而不是**环长**（窗口长度）⇒ ⇒ 窗口绕圈之后 head 会越过
     * 有效区 ⇒ ⇒ 「按环序取」会取到从没写过的槽位 ⇒ ⇒ 噪声底算成 0。
     * ⇒ ⇒ 这一条喂的是**会变的值**（0.9 → 0.1）⇒ ⇒ 值全相等时那个 bug
     * **看不出来**。 */
    {
        struct shadow_vad_params p;
        struct shadow_vad v;
        shadow_vad_params_default(&p);
        p.window_size = 4;
        shadow_vad_init(&v, &p);

        feed_level(&v, 0.9f, 4);  /* 填满窗口 */
        feed_level(&v, 0.1f, 4);  /* 绕一圈，把四拍全换掉 */

        float floor = shadow_vad_noise_floor(&v);
        CHECK(floor > 0.09f && floor < 0.11f,
              "窗口绕圈之后噪声底只算最近的几拍（实测 %f）", (double)floor);
    }

    /* ❽ reset ⇒ ⇒ 状态归零（每次开一段都调）。 */
    {
        struct shadow_vad v;
        shadow_vad_init(&v, NULL);
        feed_level(&v, 0.5f, 10);
        CHECK(shadow_vad_is_speaking(&v) == 1, "先说一句");
        shadow_vad_reset(&v);
        CHECK(shadow_vad_is_speaking(&v) == 0, "reset ⇒ 不许还在说话");
        CHECK(shadow_vad_noise_floor(&v) == 0.0f, "reset ⇒ 噪声底归零");
        CHECK(shadow_vad_threshold(&v) > 0.0f, "reset 后阈值仍要有绝对下限");
    }

    printf("\n%d 项检查，%d 红\n", g_checks, g_failures);
    if (g_failures == 0) {
        printf("全绿\n");
        return 0;
    }
    printf("有红\n");
    return 1;
}
