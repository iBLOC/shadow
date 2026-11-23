#include <jni.h>
#include <android/log.h>
#include <dlfcn.h>
#include <sstream>
#include <string>
#include <mutex>

#define LOG_TAG "PrefrontalMNN"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, LOG_TAG, __VA_ARGS__)
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, __VA_ARGS__)

/**
 * MNN-LLM bridge (C++ side).
 *
 * ⚠️ **The shipped `libllm.so` exports the C++ API only.**
 * Its `.dynsym` has 65 exported FUNC symbols, every one of them a mangled
 * `MNN::Transformer::Llm::*` - there is **no** `MNN_LLM_Create` /
 * `MNN_LLM_LoadModel` / `MNN_LLM_Generate` C entry point. (Verified by
 * parsing the `.so` we ship in `jniLibs/arm64-v8a/libllm.so`, not by
 * guessing from MNN's docs.)
 *
 * ⇒ An earlier version of this file dlsym'd five `MNN_LLM_*` names that do
 * not exist ⇒ every pointer stayed null ⇒ the code fell into a "stub mode"
 * that **returned TRUE for initialize and a fake answer string for
 * generate** ⇒ the on-device benchmark reported a plausible, identical
 * speed for every backend. **A missing symbol is a failure, never a stub.**
 *
 * The symbols below are the exact mangled names, read out of that `.so`.
 * `std::string` / `std::ostream` are the NDK's libc++ (`__ndk1`) types -
 * the same ABI the `.so` was built against.
 *
 * API shape (read from MNN's `llm.hpp`, not remembered):
 *   Llm* Llm::createLLM(const std::string& config_path);
 *   bool  Llm::load();
 *   bool  Llm::set_config(const std::string& json);   // merges into the TOP-LEVEL config
 *   void  Llm::response(const std::string& prompt, std::ostream* os,
 *                        const char* end_with, int max_new_tokens);
 *   void  ~Llm();
 *
 * ⚠️ **Why `set_config` carries the backend**: MNN reads `backend_type`
 * from the config JSON - and `set_config` merges into the **top-level**
 * config object (`llm.cpp:143`), which is exactly where `backend_type` and
 * `thread_num` are read from. The runtime is built inside `load()`, so the
 * overrides must be applied **before** it.
 *
 * ⚠️ **Why `tmp_path` is per-run**: MNN's weight-mmap cache lives there and
 * carries no model identity. `llm_demo.cpp` says it in so many words: a
 * later run with another model silently reuses the previous model's cache
 * and produces **garbage output**. The benchmark runs many models x many
 * backends in one process, so each run gets its own directory.
 */

static const char* kCreateLLM =
    "_ZN3MNN11Transformer3Llm9createLLMERKNSt6__ndk112basic_stringIcNS2_11char_traitsIcEENS2_9allocatorIcEEEE";
static const char* kLoad = "_ZN3MNN11Transformer3Llm4loadEv";
static const char* kSetConfig =
    "_ZN3MNN11Transformer3Llm10set_configERKNSt6__ndk112basic_stringIcNS2_11char_traitsIcEENS2_9allocatorIcEEEE";
static const char* kResponse =
    "_ZN3MNN11Transformer3Llm8responseERKNSt6__ndk112basic_stringIcNS2_11char_traitsIcEENS2_9allocatorIcEEEEPNS2_13basic_ostreamIcS5_EEPKci";
static const char* kDelete = "_ZN3MNN11Transformer3LlmD1Ev";

using LlmCreate = void* (*)(const std::string&);
using LlmLoad = bool (*)(void*);
using LlmSetConfig = bool (*)(void*, const std::string&);
using LlmResponse = void (*)(void*, const std::string&, std::ostream*, const char*, int);
using LlmDelete = void (*)(void*);

static std::mutex g_mutex;
static void* g_llm = nullptr;  // MNN::Transformer::Llm*
static LlmCreate g_create = nullptr;
static LlmLoad g_load = nullptr;
static LlmSetConfig g_set_config = nullptr;
static LlmResponse g_response = nullptr;
static LlmDelete g_delete = nullptr;

static std::string g_config_path;
static std::string g_backend;
static int g_threads = 0;
static std::string g_tmp_path;

extern "C" {

JNIEXPORT jint JNICALL
JNI_OnLoad(JavaVM* vm, void* reserved) {
    LOGI("JNI_OnLoad called - MNN LLM bridge loaded");
    return JNI_VERSION_1_4;
}

JNIEXPORT void JNICALL
JNI_OnUnload(JavaVM* vm, void* reserved) {
    std::lock_guard<std::mutex> lock(g_mutex);
    if (g_llm && g_delete) {
        g_delete(g_llm);
        g_llm = nullptr;
    }
}

static std::string jstring_to_string(JNIEnv* env, jstring jstr) {
    if (!jstr) return "";
    const char* chars = env->GetStringUTFChars(jstr, nullptr);
    std::string result(chars ? chars : "");
    env->ReleaseStringUTFChars(jstr, chars);
    return result;
}

/** Resolve the real exported symbols. Returns false and names the gaps. */
static bool resolve_symbols(std::string* missing) {
    if (g_create) return true;

    void* handle = dlopen("libllm.so", RTLD_NOW);
    if (!handle) {
        const char* err = dlerror();
        *missing = std::string("dlopen libllm.so: ") + (err ? err : "unknown");
        return false;
    }

    g_create = (LlmCreate)dlsym(handle, kCreateLLM);
    g_load = (LlmLoad)dlsym(handle, kLoad);
    g_set_config = (LlmSetConfig)dlsym(handle, kSetConfig);
    g_response = (LlmResponse)dlsym(handle, kResponse);
    g_delete = (LlmDelete)dlsym(handle, kDelete);

    std::string gaps;
    if (!g_create) gaps += "Llm::createLLM ";
    if (!g_load) gaps += "Llm::load ";
    if (!g_set_config) gaps += "Llm::set_config ";
    if (!g_response) gaps += "Llm::response ";
    if (!g_delete) gaps += "Llm::~Llm ";
    if (!gaps.empty()) {
        *missing = gaps;
        return false;
    }
    return true;
}

static void release_llm_locked() {
    if (g_llm && g_delete) {
        g_delete(g_llm);
    }
    g_llm = nullptr;
}

/**
 * Step 1: create the LLM instance from the model's **own** config file.
 *
 * ⚠️ The config must be the model's original file, not a copy: MNN resolves
 * `llm_model` / `llm_weight` / `tokenizer_file` against `base_dir_`, which
 * is the **directory of the config file** (`llmconfig.hpp`). A copy in the
 * cache directory would point the engine at weights that are not there.
 */
JNIEXPORT jboolean JNICALL
Java_com_ibloc_shadow_mnn_PrefrontalMNN_00024Companion_nativeInitialize(
        JNIEnv* env,
        jobject thiz,
        jstring config_path,
        jstring backend_name,
        jint thread_num,
        jstring tmp_path) {
    std::lock_guard<std::mutex> lock(g_mutex);

    release_llm_locked();

    std::string missing;
    if (!resolve_symbols(&missing)) {
        LOGE("libllm.so is missing the symbols this bridge needs: %s", missing.c_str());
        return JNI_FALSE;
    }

    std::string cfg = jstring_to_string(env, config_path);
    std::string backend = jstring_to_string(env, backend_name);
    std::string tmp = jstring_to_string(env, tmp_path);
    if (cfg.empty()) {
        LOGE("initialize without a config path");
        return JNI_FALSE;
    }

    void* llm = g_create(cfg);
    if (!llm) {
        LOGE("Llm::createLLM failed for %s", cfg.c_str());
        return JNI_FALSE;
    }

    // backend_type / thread_num / tmp_path are applied BEFORE load():
    // the runtime is built inside load(), and set_config() merges into the
    // top-level config - where MNN reads backend_type from.
    std::ostringstream overrides;
    overrides << "{\"backend_type\":\"" << backend << "\""
              << ",\"thread_num\":" << static_cast<int>(thread_num)
              << ",\"tmp_path\":\"" << tmp << "\"}";
    if (!g_set_config(llm, overrides.str())) {
        LOGE("Llm::set_config failed");
        g_delete(llm);
        return JNI_FALSE;
    }

    g_llm = llm;
    g_config_path = cfg;
    g_backend = backend;
    g_threads = static_cast<int>(thread_num);
    g_tmp_path = tmp;
    LOGI("created LLM for %s (backend=%s threads=%d tmp=%s)",
         cfg.c_str(), backend.c_str(), g_threads, tmp.c_str());
    return JNI_TRUE;
}

/** Step 2: load the weights. A failure here is a failure - not a stub. */
JNIEXPORT jboolean JNICALL
Java_com_ibloc_shadow_mnn_PrefrontalMNN_00024Companion_nativeLoadModel(
        JNIEnv* env,
        jobject thiz) {
    std::lock_guard<std::mutex> lock(g_mutex);

    if (!g_llm) {
        LOGE("loadModel without an initialized instance");
        return JNI_FALSE;
    }
    if (!g_load(g_llm)) {
        LOGE("Llm::load() failed for %s", g_config_path.c_str());
        release_llm_locked();
        return JNI_FALSE;
    }
    LOGI("model loaded: %s", g_config_path.c_str());
    return JNI_TRUE;
}

/**
 * Step 3: generate. Returns **null** when nothing was produced - the Dart
 * side turns that into a failed run, so a broken backend stays visible
 * instead of turning into a fake number.
 */
JNIEXPORT jstring JNICALL
Java_com_ibloc_shadow_mnn_PrefrontalMNN_00024Companion_nativeGenerate(
        JNIEnv* env,
        jobject thiz,
        jstring prompt,
        jint max_new_tokens) {
    std::lock_guard<std::mutex> lock(g_mutex);

    if (!g_llm) {
        LOGE("generate without a loaded model");
        return nullptr;
    }
    std::string input = jstring_to_string(env, prompt);
    std::ostringstream out;
    g_response(g_llm, input, &out, nullptr, static_cast<int>(max_new_tokens));
    std::string text = out.str();
    if (text.empty()) {
        LOGE("generation produced no text");
        return nullptr;
    }
    return env->NewStringUTF(text.c_str());
}

/** Diagnostics: what is actually loaded right now. */
JNIEXPORT jstring JNICALL
Java_com_ibloc_shadow_mnn_PrefrontalMNN_00024Companion_nativeGetModelInfo(
        JNIEnv* env,
        jobject thiz) {
    std::lock_guard<std::mutex> lock(g_mutex);
    std::ostringstream info;
    info << "MNN LLM | loaded=" << (g_llm ? "yes" : "no")
         << " | config=" << g_config_path
         << " | backend=" << g_backend
         << " | threads=" << g_threads
         << " | tmp=" << g_tmp_path;
    return env->NewStringUTF(info.str().c_str());
}

JNIEXPORT void JNICALL
Java_com_ibloc_shadow_mnn_PrefrontalMNN_00024Companion_nativeRelease(
        JNIEnv* env,
        jobject thiz) {
    std::lock_guard<std::mutex> lock(g_mutex);
    release_llm_locked();
    g_config_path.clear();
    g_backend.clear();
    g_tmp_path.clear();
    g_threads = 0;
    LOGI("released MNN LLM");
}

}
