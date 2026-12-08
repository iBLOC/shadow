//! ⚠️ **N20 反样本①** —— MNN 只出现在**注释**里 ⇒ ⇒ **不该报**。
//!
//! 这一族形态＝「文档里提过那个后端」⇒ ⇒ 而提到 ≠ 引用 ⇒ ⇒ 判据必须只认代码位。
//!
//! ```text
//! let h = dlopen("libMNN.so", RTLD_NOW);
//! let t = MNN::Transformer::create();
//! ```
//!
//! 现在 harness 只走 neuron 的对外接口（HTTP 面）⇒ ⇒ 这段注释留着当历史说明。

/// harness 走 neuron 的 HTTP 面。
pub fn backend_note() -> &'static str {
    "harness 只走 neuron 的对外接口（/v1/chat/completions）"
}