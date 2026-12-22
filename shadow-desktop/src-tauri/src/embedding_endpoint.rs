//! **把向量端点递给海马体** —— 桌面端这一侧。
//!
//! ⚠ **为什么必须在运行时递**（2026-12-21）：脑面的口是**系统当场分配**的
//! ⇒ ⇒ 每次重启都换一个口 ⇒ ⇒ 冻在海马体启动那一刻的地址会失联 ⇒ ⇒ 请求失败
//! ⇒ ⇒ 静默回落 hash-bag（失败长得像成功）⇒ ⇒ 「用时取」，不是「启动时取」。
//!
//! ⚠ **递过去的是什么**：脑面**当前**的地址（带 x-admin-token 那一格门头）
//! ＋ **用哪枚向量模型**（那一格 slot 终于有主人了）。

use std::sync::Mutex;
use std::time::Duration;

/// 海马体接「向量端点」的那条路由（挂在脑面的 /hippocampus 前缀下）。
const EMBEDDING_ENDPOINT_ROUTE: &str = "/hippocampus/api/embedding-endpoint";
/// 脑面那份「所有档位的默认模型」的那一面。
const MODEL_DEFAULTS_ROUTE: &str = "/model/defaults";
/// 多久取一次当前端点（换口 ⇒ ⇒ 下一轮就会重新递一次）。
const SYNC_INTERVAL_SECS: u64 = 3;

/// **上一次递过去的那一份**（只有变了才递 ⇒ ⇒ 不做无谓的写入）。
#[derive(Clone, PartialEq, Eq, Debug)]
struct PushedEndpoint {
    base: String,
    model: Option<String>,
}

/// **把向量端点递给海马体**。
pub struct EmbeddingEndpointSync {
    last: Mutex<Option<PushedEndpoint>>,
}

impl Default for EmbeddingEndpointSync {
    fn default() -> Self {
        Self::new()
    }
}

impl EmbeddingEndpointSync {
    pub fn new() -> Self {
        Self {
            last: Mutex::new(None),
        }
    }

    /// **递一次** —— 取脑面**当前**的地址、门头、以及用哪枚向量模型。
    pub async fn sync_once(&self, client: &reqwest::Client) -> Result<(), String> {
        let Some(base) = crate::brain_face::runtime_base_url() else {
            return Err("the brain face is not up yet".to_string());
        };
        // ⚠️ **模型那一格是「粘」的**（2026-12-22 真机实测的根因）——
        // 这一轮没查到模型名 ⇒ ⇒ **不许把它递成 null** ⇒ ⇒ 沿用上一次递过去的
        // 那一枚 ⇒ ⇒ 否则「擦掉 ⇒ ⇒ provider 回落兜底名 ⇒ ⇒ 上游 404 ⇒ ⇒
        // ⇒ ⇒ 静默回落 hash-bag」这一族会**每 3 秒复现一次**。
        let model = match self.current_embedding_model(client, &base).await {
            Some(model) => Some(model),
            None => self.last_model(),
        };
        let endpoint = PushedEndpoint {
            base: base.clone(),
            model: model.clone(),
        };
        {
            let last = self
                .last
                .lock()
                .map(|g| g.clone())
                .unwrap_or_else(|e| e.into_inner().clone());
            if last.as_ref() == Some(&endpoint) {
                // ⚠ **没变 ⇒ ⇒ 不递** —— 递一次就够，别把海马体写忙。
                return Ok(());
            }
        }
        self.set_embedding_model(client, &base, model.as_deref()).await
    }

    /// **上一次递过去的那枚模型**（这一轮没查到时的沿用值）。
    ///
    /// ⚠️ **「不知道」≠「不要这一枚」** ⇒ ⇒ 沿用上一枚（**粘**）。
    /// 擦掉的后果真机实测得到过：provider 回落到兜底名 ⇒ ⇒ 上游 404 ⇒ ⇒
    /// ⇒ ⇒ 静默回落 hash-bag ⇒ ⇒ 索引被另一个空间的向量污染。
    fn last_model(&self) -> Option<String> {
        match self.last.lock() {
            Ok(slot) => slot.clone().and_then(|p| p.model),
            Err(poisoned) => poisoned.into_inner().clone().and_then(|p| p.model),
        }
    }

    /// **把「用哪枚向量模型」写进那一格 slot** —— 它终于有主人在改了。
    pub async fn set_embedding_model(
        &self,
        client: &reqwest::Client,
        base: &str,
        model: Option<&str>,
    ) -> Result<(), String> {
        let token = crate::admin_token::admin_token().to_string();
        // ⚠ **推理面挂在脑面的根上** ⇒ ⇒ 向量那一面在 {base}/v1。
        let payload = serde_json::json!({
            "base": format!("{base}/v1"),
            "adminToken": token,
            "model": model,
        });
        let url = format!("{base}{EMBEDDING_ENDPOINT_ROUTE}");
        let response = client
            .post(&url)
            .header("x-admin-token", &token)
            .json(&payload)
            .send()
            .await
            .map_err(|e| format!("could not hand over the vector endpoint: {e}"))?;
        if !response.status().is_success() {
            return Err(format!(
                "the hippocampus refused the vector endpoint: {}",
                response.status()
            ));
        }
        // ⚠️ **2026-12-22 编译修**：`map(...).unwrap_or_else(into_inner)` 的
        //    unwrap 侧回的是 MutexGuard 而不是 `()` ⇒ 编不过（E0308）。
        //    语义不变：锁着就写，毒化了就跳过这一次写入。
        if let Ok(mut slot) = self.last.lock() {
            *slot = Some(PushedEndpoint {
                base: base.to_string(),
                model: model.map(|m| m.to_string()),
            });
        }
        Ok(())
    }

    /// **此刻用哪枚向量模型** —— 脑面 defaults 里的 embedding 那一档。
    async fn current_embedding_model(&self, client: &reqwest::Client, base: &str) -> Option<String> {
        let token = crate::admin_token::admin_token().to_string();
        let url = format!("{base}{MODEL_DEFAULTS_ROUTE}");
        let response = client
            .get(&url)
            .header("x-admin-token", &token)
            .send()
            .await
            .ok()?;
        let value: serde_json::Value = response.json().await.ok()?;
        // ⚠ **载荷是平铺两格**（defaults / lobe_defaults）—— 键是能力词。
        value
            .get("defaults")
            .and_then(|d| d.get("embedding"))
            .and_then(|v| v.as_str())
            .map(|s| s.to_string())
            .or_else(|| {
                value
                    .get("embedding")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string())
            })
    }

    /// **一直递** —— 每一轮都取当前端点 ⇒ ⇒ 换了口，下一轮就重新递。
    pub async fn run_forever(self: std::sync::Arc<Self>, client: reqwest::Client) {
        loop {
            if let Err(reason) = self.sync_once(&client).await {
                tracing::debug!("vector endpoint not handed over yet: {reason}");
            }
            tokio::time::sleep(Duration::from_secs(SYNC_INTERVAL_SECS)).await;
        }
    }
}
