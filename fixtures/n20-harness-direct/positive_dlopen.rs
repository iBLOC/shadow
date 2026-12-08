//! ⚠️ **N20 正样本①** —— harness 自己 `dlopen("libMNN.so")` ⇒ ⇒ **必须报**。
//!
//! 这一族形态＝N20 要抓的违规：benchmark harness 不许自己拉起推理后端 ⇒ ⇒
//! 那样测出来的就不是 neuron 的能力，而是 harness 自己的旁路。

/// 直接加载 MNN 的动态库（违规形态）。
pub fn load_mnn() -> *mut core::ffi::c_void {
    unsafe { libc::dlopen(c"libMNN.so".as_ptr(), libc::RTLD_NOW) }
}