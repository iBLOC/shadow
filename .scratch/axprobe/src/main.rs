use axum::{extract::Path, routing::post, Router};
use std::sync::Arc;

#[tokio::main]
async fn main() {
    // 与大脑 providers 面同形：
    //   POST /models/providers/{id}/fetch-models —— handler **只取 Path，不读 body**
    //   POST /echo —— handler **读 body**（Json/String extractor）
    let app = Router::new()
        .route("/models/providers/{id}/fetch-models", post(fetch_models))
        .route("/echo", post(echo));

    let listener = tokio::net::TcpListener::bind(("127.0.0.1", 39272)).await.unwrap();
    println!("[srv] axum 0.8 listening 39272");
    axum::serve(listener, app).await.unwrap();
}

async fn fetch_models(Path(id): Path<String>) -> &'static str {
    println!("[srv] fetch-models id={id} (body NOT read)");
    "{}"
}

async fn echo(body: String) -> String {
    println!("[srv] echo body={body}");
    body
}
