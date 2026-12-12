//! 真产物级探针 —— **桌面端大脑的 neuron 目录面**（2026-12-08）。
//!
//! ## 这一刀钉的是什么
//!
//! 桌面端默认档的 neuron feature 集 ＝ candle／face-embedding／sherpa／
//! speaker-embedding／voxcpm（实测：`cargo tree -e features -i neuron --depth 1`）
//! ⇒ ⇒ **没有 mistralrs** ⇒ ⇒ 那一族模型（`llm/tencent/WeVisOne-VL-2B` …）在
//! **桌面这一版产物里起不来** ⇒ ⇒ 目录面那一列（`supported`／
//! `unsupported_reason`）必须**据实说不行** ⇒ ⇒ 客户端才拦得住（选它 ⇒ ⇒
//! 500「Invalid LLM engine: unknown LlmImpl: mistralrs」）。
//!
//! ⚠️ **这一格量的是「桌面端这一版产物」** —— 探针就编在桌面端的 default
//! feature 集里 ⇒ ⇒ 它答的就是「用户桌面上那一份」⇒ ⇒ **不是**手机那一档
//! （手机那一档的读数在上一刀：mobile-memory 档 ⇒ 那一族同样 unsupported）。
//!
//! ⚠️ **不许自己起一个 neuron**（2026-11-08 用户拍板）⇒ ⇒ 起的是端脑 owns 的
//! 那一个（router-only ⇒ 它**自己**没有口 ⇒ ⇒ 只有一个入口）。
//!
//! ## 怎么跑
//!
//! `cargo test --test neuron_catalog_engine_probe`（在 `shadow-desktop/src-tauri`）
//! ⇒ ⇒ 不需要模型库里有任何权重 ⇒ ⇒ 这一格在 CI 上也能跑（目录是**编译期**那份）。

use axum::body::Body;
use axum::http::Request;
use tower::ServiceExt; // `oneshot` —— 直接打 router，不开第二个口

/// **桌面端这一版产物的目录面必须据实说「那一族起不来」** —— 2026-12-08
/// 「WeVisOne 注册失败」那一刀的桌面端一格。
///
/// ⚠️ **承重处在 ❶** —— 那一列必须**逐字**点名 `mistralrs`（那一族引擎没编进
/// 这一版产物）⇒ ⇒ 换一个错法（说成内存不够／整列缺席）**也不算过**。
#[test]
fn the_desktop_builds_catalog_says_the_mistralrs_family_cannot_be_served() {
    let rt = tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
        .expect("tokio runtime");

    let body = rt.block_on(async move {
        // ⚠️ **大脑里那一个** neuron（端脑 owns 它）—— 不是自己起一个。
        let embed = encephalon::telencephalon::neuron_embed::start_neuron_router_only_default()
            .await
            .expect("the brain's neuron boots");
        assert!(
            embed.addr.is_none(),
            "大脑里的 neuron 自己不该有监听口（router-only）—— 有的话就是第二个入口"
        );
        let router = embed.router();

        let request = Request::builder()
            .method("GET")
            .uri("/v1/models")
            .body(Body::empty())
            .expect("catalog request");

        let response = router.oneshot(request).await.expect("catalog response");
        let status = response.status();
        let raw = axum::body::to_bytes(response.into_body(), 64 * 1024 * 1024)
            .await
            .unwrap_or_default();
        assert!(status.is_success(), "目录面失败：{status}");
        String::from_utf8_lossy(&raw).to_string()
    });

    let v: serde_json::Value = serde_json::from_str(&body).expect("catalog json");
    let rows = v["data"].as_array().expect("data[]").clone();
    assert!(!rows.is_empty(), "目录面是空的 ⇒ ⇒ 那一格没量");

    // ❶ **那一枚（mistralrs 那一族）据实说不行，并点名了哪一族引擎**。
    let wevis = rows
        .iter()
        .find(|r| r["id"].as_str() == Some("llm/tencent/WeVisOne-VL-2B"))
        .expect("目录面里必须有 llm/tencent/WeVisOne-VL-2B");
    assert_eq!(
        wevis["engine_impl"].as_str(),
        Some("mistralrs"),
        "那一枚的引擎族必须是 mistralrs（承重：这一列说的是**引擎**，不是模型）"
    );
    assert_eq!(
        wevis["supported"].as_bool(),
        Some(false),
        "桌面这一版产物没有 mistralrs ⇒ ⇒ 目录面必须说 supported=false（否则客户端会给一个必然失败的选项）"
    );
    let reason = wevis["unsupported_reason"].as_str().unwrap_or_default();
    assert!(
        reason.contains("mistralrs"),
        "理由必须点名那一族引擎（不许说成别的事）：{reason}"
    );
    assert!(
        reason.contains("candle"),
        "理由要点名这一版编进去哪几族（人要知道自己能换什么）：{reason}"
    );

    // ❷ **对照组：candle 那一族照旧说能服务**（不许把整族一起判成不行）。
    let candle = rows
        .iter()
        .find(|r| r["id"].as_str() == Some("llm/qwen3-0.6b"))
        .expect("目录面里必须有 llm/qwen3-0.6b");
    assert_eq!(
        candle["supported"].as_bool(),
        Some(true),
        "candle 在桌面这一版产物里 ⇒ ⇒ 必须照旧说能服务"
    );

    // ❸ **那一列真的在筛**（不是「全部 true」的摆设）。
    let supported_count = v["supported_count"].as_u64().unwrap_or(0);
    let total = rows.len() as u64;
    let by_column = rows
        .iter()
        .filter(|r| r["supported"].as_bool() == Some(true))
        .count() as u64;
    assert_eq!(
        supported_count, by_column,
        "supported_count 必须与那一列自洽"
    );
    assert!(
        supported_count < total,
        "桌面这一版产物里至少有一族起不来（没有 mistralrs）⇒ ⇒ 那一列不能全 true"
    );

    eprintln!(
        "目录面读数：总条数={total} supported={supported_count} unsupported={} 那一枚的理由={reason}",
        total - supported_count
    );
}
