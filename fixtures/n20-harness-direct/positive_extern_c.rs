//! ⚠️ **N20 正样本②** —— harness 自己 `extern "C"` 绑 MNN 的符号 ⇒ ⇒ **必须报**。
//!
//! 这一族形态＝N20 要抓的违规：benchmark harness 不许自己绑推理后端的原生符号。

use core::ffi::c_void;

extern "C" {
    fn MNN_Transformer_create(cfg: *const c_void) -> *mut c_void;
    fn MNN_Transformer_destroy(t: *mut c_void);
}

/// 直接绑 MNN 的 C API（违规形态）。
pub fn make_transformer(cfg: *const c_void) -> *mut c_void {
    unsafe { MNN_Transformer_create(cfg) }
}