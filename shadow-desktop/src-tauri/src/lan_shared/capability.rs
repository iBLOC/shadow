//! 能力项 —— **词表与大脑仓 `Capability::ALL` 同源**（契约 §4.2 ＋ §8.3 F2）。
//!
//! ## 为什么词表**不自己抄一份**
//!
//! 契约 §4.2：「能力词表 ＝ 大脑仓 `src/lobes/manifest.rs` 的 `Capability::ALL`（11 枚）
//! …… **拼写不许自造**」⇒ ⇒ 本模块**直接问大脑仓那一侧要**（同一个 crate、同一个枚举）
//! ⇒ ⇒ 一处定义 ⇒ ⇒ 界面那一列不可能与大脑仓漂移。
//!
//! ## 路由映射（**共享面这一侧的路由**，不是脑面那一侧）
//!
//! 契约 §4.2：推理这一族**全部**落在 `POST /lan/infer`；`video_gen` **没有路由**
//! ⇒ ⇒ **不暴露**（列进能力摘要就是「界面说能调、调用必失败」）。
//!
//! ⚠️ **`translation` 与 `llm` 同一条路由** ⇒ ⇒ 勾了「聊天」也含「翻译」
//! ⇒ ⇒ 这是**既有语义**，本刀不改 ⇒ ⇒ 但界面必须写清（契约 §4.2 末尾）。

use encephalon::lobes::manifest::Capability;

/// **共享面上唯一的能力路由**（契约 §4.2 的路由清单）。
pub const SHARED_ROUTE_INFER: &str = "/lan/infer";

/// **配对路由**（契约 §2.3／§2.5）。
pub const SHARED_ROUTE_PAIR_CLAIM: &str = "/lan/pair/claim";
/// **票据轮询路由**（契约 §2.5）。
pub const SHARED_ROUTE_PAIR_CLAIM_POLL: &str = "/lan/pair/claim/{claim_id}";

/// **全部 11 枚能力词**（含 `video_gen`）—— 逐字来自大脑仓的枚举。
pub fn all_words() -> Vec<String> {
    Capability::ALL
        .iter()
        .map(|c| c.as_str().to_string())
        .collect()
}

/// **这一枚能力在共享面上的路由** —— `None` ＝ **没有这条路**（不许暴露）。
pub fn shared_route(word: &str) -> Option<&'static str> {
    match Capability::parse(word) {
        // ⚠️ **`video_gen` 那一格是硬的** —— neuron 那条链没有这条路
        // ⇒ ⇒ 共享面不许把它列进能力摘要。
        Some(Capability::VideoGen) => None,
        Some(_) => Some(SHARED_ROUTE_INFER),
        None => None,
    }
}

/// **可对外服务的能力词**（＝ 有路由的那些 ⇒ ⇒ `video_gen` 不在其中）。
pub fn servable_words() -> Vec<String> {
    all_words()
        .into_iter()
        .filter(|w| shared_route(w).is_some())
        .collect()
}

/// **能力词 → 共享面路由**的那张表（界面要逐项显示它）。
pub fn route_table() -> Vec<serde_json::Value> {
    Capability::ALL
        .iter()
        .map(|c| {
            let word = c.as_str().to_string();
            let route = shared_route(&word);
            serde_json::json!({
                "word": word,
                "route": route,
                "served": route.is_some(),
            })
        })
        .collect()
}

/// **未知的能力词**（契约 §4.4 的 `capability_unknown`）。
pub fn is_known(word: &str) -> bool {
    Capability::parse(word).is_some()
}

/// **记忆 v1 只给读**（契约 §7 不变量 4 ＋ §8.3 F6）⇒ ⇒ 模式只有 `read`。
pub const MEMORY_MODES_V1: [&str; 1] = ["read"];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_word_list_is_the_brain_repo_one() {
        let words = all_words();
        assert_eq!(words.len(), 11, "大脑仓的 `Capability::ALL` 是 11 枚");
        for expected in [
            "llm",
            "asr",
            "tts",
            "vad",
            "rerank",
            "embedding",
            "vision",
            "forecast",
            "image_gen",
            "video_gen",
            "translation",
        ] {
            assert!(words.iter().any(|w| w == expected), "缺这一枚：{expected}");
        }
    }

    #[test]
    fn video_gen_has_no_route_and_is_not_exposed() {
        assert_eq!(shared_route("video_gen"), None);
        assert!(!servable_words().iter().any(|w| w == "video_gen"));
        // ⚠️ 拼写不许自造 —— `image_gen` 不是 `imagegen`。
        assert!(servable_words().iter().any(|w| w == "image_gen"));
        assert!(!servable_words().iter().any(|w| w == "imagegen"));
    }

    #[test]
    fn every_inference_capability_lands_on_the_one_shared_route() {
        for word in servable_words() {
            assert_eq!(
                shared_route(&word),
                Some(SHARED_ROUTE_INFER),
                "推理这一族都落在 {SHARED_ROUTE_INFER}：{word}"
            );
        }
    }

    #[test]
    fn memory_v1_is_read_only() {
        assert_eq!(MEMORY_MODES_V1, ["read"]);
    }
}
