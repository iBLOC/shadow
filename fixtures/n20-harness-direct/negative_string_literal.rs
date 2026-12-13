//! ⚠️ **N20 反样本②** —— 编译宏只出现在**字符串字面量**（描述性文案）里 ⇒ ⇒ **不该报**。
//!
//! 这一族形态＝「回落原因里引用了构建缓存的实测值」⇒ ⇒ 那是**描述**，不是调用。

/// 回落原因：构建缓存实测 `MNN_OPENCL:BOOL=OFF` ⇒ ⇒ 回落 CPU。
pub const OPENCL_BUILD_FLAG: &str = "MNN_OPENCL:BOOL=OFF";

/// 回落原因：构建缓存实测 `MNN_NNAPI:BOOL=OFF` ⇒ ⇒ 这一档不可能跑在 NPU 上。
pub const NNAPI_BUILD_FLAG: &str = "MNN_NNAPI:BOOL=OFF";

/// 把两条实测值原样带出去（给人看的，不是编译开关）。
pub fn build_flags() -> (&'static str, &'static str) {
    (OPENCL_BUILD_FLAG, NNAPI_BUILD_FLAG)
}