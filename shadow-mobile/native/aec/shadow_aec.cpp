// shadow_aec.cpp —— **WebRTC APM（AEC3／NS／AGC）的 JNI 封装**。
//
// ⚠️ **为什么是 WebRTC 而不是自己写**（2026-12-08 台账 U+3A0B）：
//   事实标准就是 WebRTC 的 APM（AEC3，BSD-3）⇒ ⇒ 本文件**只做胶水**：
//   创建 APM ／ 喂参考帧 ／ 喂近端帧 ／ 取统计量。
//   ⚠️ **算法一行没写** ⇒ ⇒ 质量、功耗、可验证性三头都比自研强。
//
// ⚠️ **为什么用 int16 帧接口而不是 float**：APM 的帧长是 **10 ms**
//   （16 kHz ⇒ 160 样本）⇒ ⇒ Java 侧传进来的 PCM 正好按这个粒度切。
//
// ⚠️ **参考帧（render）从哪来**：AEC 要的是「**我们自己播出去的那份波形**」
//   ⇒ ⇒ 播放链必须「自己解码 ＋ AudioTrack」⇒ ⇒ 那条链在 Kotlin 侧
//   （`PcmTrackPlayer` ＋ `EchoReferenceBus`）⇒ ⇒ 本文件只管喂。
#include <jni.h>
#include <android/log.h>

#include <cstdio>
#include <cstring>
#include <string>
#include <vector>

#include "wrapper.hpp"

using webrtc_audio_processing_wrapper::AudioProcessing;
using webrtc_audio_processing_wrapper::Stats;

namespace {
constexpr const char* kTag = "ShadowAec";

/** 一条 APM 会话 —— **帧长固定 10 ms**（APM 只吃这个粒度）。 */
struct Session {
  AudioProcessing* ap = nullptr;
  webrtc::StreamConfig capture_cfg{0, 0};
  webrtc::StreamConfig render_cfg{0, 0};
  std::vector<float> cap_buf;
  std::vector<float> ren_buf;
  float* cap_ptr[1] = {nullptr};
  float* ren_ptr[1] = {nullptr};
  int error_count = 0;
};
}

extern "C" JNIEXPORT jlong JNICALL
Java_com_ibloc_shadow_audio_ShadowAec_nativeCreate(
    JNIEnv* env, jclass, jint sample_rate, jint frame_samples,
    jboolean use_aec, jboolean use_ns, jboolean use_agc) {
  (void)env;
  int error = 0;
  AudioProcessing* ap = webrtc_audio_processing_wrapper::create_audio_processing(nullptr, &error);
  if (ap == nullptr) {
    __android_log_print(ANDROID_LOG_ERROR, kTag, "create_audio_processing failed error=%d", error);
    return 0;
  }
  webrtc::AudioProcessing::Config config;
  // ⚠️ **mobile_mode = false ⇒ ⇒ 用 AEC3**（不是老的 AECM）——
  //   AECM 是给「手机基带通话」那一套的，延迟假设完全不同。
  config.echo_canceller.enabled = (use_aec == JNI_TRUE);
  config.echo_canceller.mobile_mode = false;
  config.noise_suppression.enabled = (use_ns == JNI_TRUE);
  config.gain_controller2.enabled = (use_agc == JNI_TRUE);
  config.high_pass_filter.enabled = true;
  // ⚠️ **内部处理率只允许 32000 或 48000**（别的值按 48000 处理）⇒ ⇒
  //   采集是 16 kHz ⇒ ⇒ 内部升到 32 kHz 处理（AEC3 的默认工作点）。
  config.pipeline.maximum_internal_processing_rate = 32000;
  webrtc_audio_processing_wrapper::set_config(ap, config);
  auto* s = new Session();
  s->ap = ap;
  s->capture_cfg = webrtc_audio_processing_wrapper::create_stream_config(sample_rate, 1);
  s->render_cfg = webrtc_audio_processing_wrapper::create_stream_config(sample_rate, 1);
  s->cap_buf.assign(frame_samples, 0.0f);
  s->ren_buf.assign(frame_samples, 0.0f);
  s->cap_ptr[0] = s->cap_buf.data();
  s->ren_ptr[0] = s->ren_buf.data();
  __android_log_print(ANDROID_LOG_INFO, kTag, "apm created rate=%d frame=%d aec=%d ns=%d agc=%d",
                      (int)sample_rate, (int)frame_samples, (int)use_aec, (int)use_ns, (int)use_agc);
  return reinterpret_cast<jlong>(s);
}

extern "C" JNIEXPORT jshortArray JNICALL
Java_com_ibloc_shadow_audio_ShadowAec_nativeProcess(
    JNIEnv* env, jclass, jlong handle, jshortArray capture, jshortArray render,
    jint delay_ms) {
  Session* s = reinterpret_cast<Session*>(handle);
  if (s == nullptr || capture == nullptr) return nullptr;
  const jsize cap_len = env->GetArrayLength(capture);
  jshort* cap = env->GetShortArrayElements(capture, nullptr);
  jshort* ren = nullptr;
  jsize ren_len = 0;
  if (render != nullptr) {
    ren = env->GetShortArrayElements(render, nullptr);
    ren_len = env->GetArrayLength(render);
  }
  const int frame = static_cast<int>(s->cap_buf.size());
  for (int off = 0; off + frame <= cap_len; off += frame) {
    for (int i = 0; i < frame; ++i) {
      s->cap_buf[i] = cap[off + i] / 32768.0f;
      const int idx = off + i;
      s->ren_buf[i] = (ren != nullptr && idx < ren_len) ? ren[idx] / 32768.0f : 0.0f;
    }
    // ⚠️ **延迟提示**（render 帧与它的回声在 capture 里的间隔）——
    //   传 -1 ⇒ ⇒ 不给提示（让 AEC3 自己估）。
    if (delay_ms >= 0) {
      webrtc_audio_processing_wrapper::set_stream_delay_ms(s->ap, delay_ms);
    }
    webrtc_audio_processing_wrapper::process_render_frame(s->ap, s->render_cfg, s->ren_ptr);
    const int err = webrtc_audio_processing_wrapper::process_capture_frame(s->ap, s->capture_cfg, s->cap_ptr);
    if (err != 0) {
      if (s->error_count < 5) {
        __android_log_print(ANDROID_LOG_WARN, kTag, "process_capture_frame error=%d", err);
      }
      ++s->error_count;
    }
    for (int i = 0; i < frame; ++i) {
      float v = s->cap_buf[i];
      if (v > 1.0f) v = 1.0f;
      if (v < -1.0f) v = -1.0f;
      cap[off + i] = static_cast<jshort>(v * 32767.0f);
    }
  }
  env->ReleaseShortArrayElements(capture, cap, 0);
  if (ren != nullptr) env->ReleaseShortArrayElements(render, ren, JNI_ABORT);
  return capture;
}

extern "C" JNIEXPORT jstring JNICALL
Java_com_ibloc_shadow_audio_ShadowAec_nativeStats(JNIEnv* env, jclass, jlong handle) {
  Session* s = reinterpret_cast<Session*>(handle);
  if (s == nullptr) return env->NewStringUTF("");
  const Stats st = webrtc_audio_processing_wrapper::get_stats(s->ap);
  char buf[256];
  snprintf(buf, sizeof(buf),
           "erl=%.1f;erle=%.1f;delay=%d;rel=%.4f;relmax=%.4f;voice=%d;errors=%d",
           st.echo_return_loss.has_value ? st.echo_return_loss.value : -1.0,
           st.echo_return_loss_enhancement.has_value ? st.echo_return_loss_enhancement.value : -1.0,
           st.delay_median_ms.has_value ? st.delay_median_ms.value : -1,
           st.residual_echo_likelihood.has_value ? st.residual_echo_likelihood.value : -1.0,
           st.residual_echo_likelihood_recent_max.has_value ? st.residual_echo_likelihood_recent_max.value : -1.0,
           st.voice_detected.has_value ? (st.voice_detected.value ? 1 : 0) : -1,
           s->error_count);
  return env->NewStringUTF(buf);
}

extern "C" JNIEXPORT void JNICALL
Java_com_ibloc_shadow_audio_ShadowAec_nativeDestroy(JNIEnv*, jclass, jlong handle) {
  Session* s = reinterpret_cast<Session*>(handle);
  if (s == nullptr) return;
  if (s->ap != nullptr) webrtc_audio_processing_wrapper::delete_audio_processing(s->ap);
  delete s;
}