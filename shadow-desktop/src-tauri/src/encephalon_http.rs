//! 大脑 HTTP 面 —— 桌面端的通信必须走 大脑 → 大脑 → 叶区。
//!
//! ## 为什么需要它
//!
//! Tauri 构建里大脑是**进程内嵌**的（`encephalon::Embedded::boot()`），
//! 而 `Embedded::boot()` 只起了 neuron（**router-only**，它不再自己监听
//! 一个口）—— 大脑的 HTTP 面根本没起。前端够不到大脑，于是桌面对话只能直连 neuron 的
//! `/v1/chat/completions`（`encephalonClient.ts` 的 `streamMessageNeuron`）。
//!
//! 那条路**绕过了大脑和叶区**：意图路由、工具、flow、人格注入全都不在
//! 链路上，桌面端因此**永远收不到 `tool_call` 事件** —— 这正是
//! 「影子给客户端换主题」在桌面端不成立的根因。
//!
//! 这里补上那一段：把大脑的 HTTP 面挂到**回环上由系统分配的端口**
//!
//! ## 挂载形状
//!
//! 和独立运行的大脑**完全一致**（`encephalon::api::build_full_app`）：
//!
//! ```text
//! 127.0.0.1:<系统分配的端口>
//!   ├── /shadow/v1/*            大脑的 shadow API（会话 / agent）
//!   ├── /api/encephalon/*    大脑的管理面（状态 / provider / agent）
//!   ├── /hippocampus/api/*      海马体（长时记忆）
//!   └── /v1/chat/completions    neuron 的 OpenAI 兼容面（挂在根）
//! ```
//!
//! ⚠️ **端口是随机的**（2026-12-10）⇒ ⇒ 前端**拿不到**一个编译期常量地址
//! ⇒ ⇒ 前端的地址来自 **Rust 侧交过来的实际地址**（`get_brain_face_status`
//! 的 `addr`）⇒ ⇒ `hippocampusClient.ts` 打的
//! `{base}/hippocampus/api/*` 正好落在这个前缀下。
//!
//! ## 组装：统一入口，不再各拼各的
//!
//! ⚠️ **2026-11-03 起，这张面由大脑仓的 `encephalon::surface::build_brain_face`
//! 组装** —— 桌面端 / 移动端 / 独立服务器**同一个入口、同一种形状、同一扇门**
//! ⇒ ⇒ 此前三处各拼各的（形状一样但代码有三份 ⇒ 迟早漂 ⇒ 而且「门罩住谁」
//! 三处也不同 ⇒ ⇒ neuron 面与海马体面在门外这件事没人说得清是设计还是巧合）。
//!
//! ## 叶区的 LLM 端点
//!
//! 叶区（native lobe）默认的 LLM 端点是一个**占位地址**
//! （`NativeLobeRegistry::with_temporal()`）—— 桌面上那个端口**没有**任何
//! 东西在听 ⇒ ⇒ 端点由统一入口的 `note_bound` 在**监听之后**指过去。
//!
//! ⚠️ **router-only 形态**：neuron 不再自己监听一个口 ⇒ ⇒ 它没有
//! `neuron_addr` ⇒ ⇒ 叶区指向的是**大脑这张面自己**（`/v1/chat/completions`
//! 挂在脑面的根上）⇒ ⇒ 那一跳是**主人门**（大脑的叶区带进程内内部凭据）。
//!
//! ## 海马体只有一份
//!
//! 海马体状态由 `encephalon::boot::build_app_state_with` 建，路由由
//! `encephalon::boot::build_hippocampus_router` 从**同一个**状态挂出来
//! ⇒ ⇒ 两份 Lance 指向同一份存储会互相抢锁 ⇒ ⇒ 只留一份。
//!
//! 大脑侧的 `hippocampus` feature 在桌面端是**开着的** —— 但**不是**桌面端
//! 自己写 `features = ["hippocampus"]`（那条边 2026-11-05 已删）⇒ ⇒ 现在是
//! `Cargo.toml` 里**大脑**的 `features` 显式列了 `"hippocampus"` ⇒ ⇒ 由大脑
//! 转发 `hippocampus` + `dep:hippocampus-server` ⇒ ⇒ 否则没有
//! 那份状态，桌面端就没有 `/hippocampus` 面可挂。

use std::net::{IpAddr, Ipv4Addr, SocketAddr};
use std::panic::AssertUnwindSafe;
use std::time::Duration;

use encephalon::Embedded;
use futures_util::FutureExt;

use crate::brain_face::{self, BrainFaceHandle};

/// 脑面**要绑的地址** —— **端口 0 ＝ 由系统当场分配一个空闲端口**。
///
/// ⚠️ **为什么不再写死 60080**（2026-12-10 随机端口那一刀）：
/// 本机实测 **60080 上坐着一台真的脑面**（`live_tool_card_server.exe`）
/// ⇒ ⇒ 写死 60080 的桌面端与它**正面撞口** ⇒ ⇒ 随机化是**必需**的，
/// 不是「更优雅」而已。
///
/// ⚠️ **端口 0 的含义**：交给 OS ⇒ ⇒ 每次启动拿到的口都**不一样**
/// ⇒ ⇒ 那个地址上坐的**只可能是我们自己**（我们自己占住了它）。
///
/// ⚠️ **暴露面不变**：仍然是**回环**（局域网那条腿已于 2026-12-04
/// 整条删除 ⇒ 暴露面闸 `check-bind-exposure.mjs` 钉的就是这一格）。
pub const BIND_ADDR: SocketAddr = SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), 0);

/// 夹具用的**绑定端口覆盖** —— 环境变量 `SHADOW_ENCEPHALON_BIND_PORT`。
///
/// ⚠️ **默认永远是 0（随机）** —— 产品路径**从不**走这个覆盖 ⇒ ⇒ 两次启动
/// ⇒ ⇒ 两个不同的口 ⇒ ⇒ 那个口上坐的**只可能是我们自己**。
///
/// ⚠️ **为什么需要这一格**（2026-12-10 随机端口那一刀）：桌面 e2e 夹具
/// ⇒ ⇒ 必须在**浏览器会话起来之前**就知道脑面在哪个口 ⇒ ⇒ 而产品那个口
/// ⇒ ⇒ 是**运行时**才知道的 ⇒ ⇒ 夹具需要一条**显式**的通道把它钉住。
///
/// ⚠️ **这不是「换个写死的口」**：这一格**不钉**任何具体端口 ⇒ ⇒ 默认仍是
/// ⇒ ⇒ 随机 ⇒ ⇒ 「写死 60080」那种撞车在产品路径上**不可能**再发生。
pub const BIND_PORT_ENV: &str = "SHADOW_ENCEPHALON_BIND_PORT";

/// 夹具端口覆盖 ⇒ ⇒ **纯函数**（**不读环境变量**）⇒ ⇒ 能被单测钉住。
///
/// ⚠️ **非法值 ⇒ ⇒ 落回随机**（端口 0）—— 不是落回某个写死的口
/// ⇒ ⇒ 「猜一个端口」那种形状（那正是 2026-11-02 那次事故的成因）。
pub fn bind_addr_for_port_override(port_override: Option<&str>) -> SocketAddr {
    let raw = port_override.map(str::trim).filter(|v| !v.is_empty());
    match raw {
        None => BIND_ADDR,
        Some(v) => match v.parse::<u16>() {
            // 0 ＝ 显式地说「还是随机」
            Ok(0) => BIND_ADDR,
            Ok(p) => SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), p),
            Err(_) => BIND_ADDR,
        },
    }
}

/// 脑面**要绑的地址** —— 默认端口 0（系统当场分配）⇒ ⇒ 夹具可用环境变量钉住。
pub fn bind_addr() -> SocketAddr {
    let raw = std::env::var(BIND_PORT_ENV).ok();
    let trimmed = raw.as_deref().map(str::trim).unwrap_or("");
    let addr = bind_addr_for_port_override(raw.as_deref());
    if !trimmed.is_empty() && trimmed != "0" && addr.port() == 0 {
        tracing::warn!(
            "{BIND_PORT_ENV}=\"{trimmed}\" 不是合法端口 ⇒ ⇒ 落回**随机**（端口 0）"
        );
    }
    addr
}

/// **大脑内部那些「问 neuron」的查找打的是哪个地址** —— 由**宿主**告诉它。
///
/// ⚠️⚠️ **这一格是 2026-12-16「桌面端大脑一直起不来」的根因**（真机实测读数）：
///
/// * 桌面脑面绑的是 `127.0.0.1:0` ⇒ ⇒ **端口是系统当场分配的** ⇒ ⇒
///   大脑**自己猜不出**那个口；
/// * 而大脑内部凡是「问 neuron」的查找（`api/system_status.rs` 的模型目录、
///   `visual_qa` 的推理面、叶区的兜底端点）读的是**进程环境**里的
///   `ENCEPHALON_NEURON_URL` ⇒ ⇒ 宿主**没设** ⇒ ⇒ 它们落回**写死的
///   `http://localhost:60080`** ⇒ ⇒ 那个口上**没人听** ⇒ ⇒ 每一次查找
///   都要烧掉一次 TCP 连接超时（本机实测 ~2.4s）⇒ ⇒ `/api/encephalon/status`
///   **一次要 ~5s** ⇒ ⇒ 前端那道「等大脑就绪」的门（**3 秒上界**）**每一跳
///   都超时** ⇒ ⇒ 界面永远停在「正在启动大脑…」⇒ ⇒ 而**大脑面其实好好地
///   活着**（同一张面别的端点 8ms 就答）。
///
/// ⇒ ⇒ 所以：**绑上口之后、开机之前，把「neuron 在哪」告诉它**。
pub const NEURON_URL_ENV: &str = "ENCEPHALON_NEURON_URL";

/// 「neuron 在哪」——**面根**（**不带** `/v1`）。
///
/// ⚠️ **为什么是根**：大脑那个旋钮的读法是「根 ＋ 路径」——
/// `system_status` 拼 `/v1/info`、`visual_qa` 拼 `/v1/chat/completions`
/// ⇒ ⇒ 塞进去的必须是**根** ⇒ ⇒ 塞 `…/v1` 会拼出 `…/v1/v1/info`。
/// ⚠️ 这也正是旧默认 `http://localhost:60080` 的形状 ⇒ ⇒ 形状不变。
pub fn neuron_url_for_bound(addr: SocketAddr) -> String {
    format!("http://{addr}")
}

/// 把「neuron 在哪」写进**进程环境**（大脑读的那一个旋钮）。
///
/// ⚠️ **必须在开机之前** ⇒ ⇒ 大脑 boot 期建叶区注册表时会读它
/// ⇒ ⇒ 晚了就只对「每次请求现读」的那几处生效。
/// ⚠️ 这里**不是**密钥 ⇒ ⇒ 放进环境不违反「凭据不进环境」那条纪律
/// ⇒ ⇒ （那条守的是 admin token / 影子锁）。
fn publish_neuron_url(addr: SocketAddr) {
    let url = neuron_url_for_bound(addr);
    std::env::set_var(NEURON_URL_ENV, &url);
    tracing::info!(
        "neuron url published to the embedded brain = {url} \
         (大脑内部那些「问 neuron」的查找从此打的是**这张面自己**)"
    );
}

/// 大脑的 shadow API 前缀（会话 / agent）—— 前端 `encephalonClient.ts`
/// 的 `createConversation` / `streamMessage` 打的就是这里。
pub const SHADOW_API_PREFIX: &str = "/shadow/v1";

/// 海马体在脑面上的前缀 —— 和大脑自己的挂法一致
/// （`encephalon/src/api/mod.rs`：`outer.nest("/hippocampus", h)`）。
pub const HIPPOCAMPUS_PREFIX: &str = "/hippocampus";

/// 脑面被占时，多久重试一次 —— 占着那个口的进程一走，桌面端就接管。
const BIND_RETRY_SECS: u64 = 3;

/// **大脑 boot 的预算** —— 整次 boot 的上界（2026-12-20 真机实测那一刀）。
///
/// ⚠️ **为什么要有上界**：海马体打开 Lance 记忆库时**上游**有 3 秒预算
///     （`hippocampus-server/src/lib.rs:341`）⇒ ⇒ 那 3 秒一过就 panic
///     ⇒ ⇒ 但**别的**环节（控制面、密钥仓库、叶区存储）**没有**上界
///     ⇒ ⇒ 曾经出现「已等待 464 秒」也没人告诉他 ⇒ ⇒ 这一格给整次 boot
///     一个上界 ⇒ ⇒ 超时 ＝ 失败 ⇒ ⇒ 走降级重建 ⇒ ⇒ 界面说真话。
const BRAIN_FACE_BOOT_BUDGET: Duration = Duration::from_secs(120);

/// 桌面端递给大脑的 admin token。
///
/// ⚠️ **2026-10-31：这不再是那个常量了。**
///
/// 旧的实现是「环境变量 ⇒ 缺省 `dev-admin-key`」⇒ 而大脑那边恰好有一条
/// 「`expected == "dev-admin-key"` ⇒ **认任何人**」的后门（已删）⇒ ⇒
/// 桌面端的 admin 面**任何请求都过** ⇒ 叠加脑面的
/// `CorsLayer::permissive()` ⇒ **任意网站**都能插 agent、读走 LLM 密钥。
///
/// ⇒ 现在这把钥匙由 [`crate::admin_token`] 负责：**环境变量 → 持久化文件
/// → 首次生成一把随机的** ⇒ 每台安装一把自己的、猜不到的。
fn desktop_admin_token() -> String {
    crate::admin_token::admin_token().to_string()
}

/// 脑面给海马体的**地址** —— 「本地推理只由大脑中的 neuron 提供」
/// 这条在桌面端的落点。
///
/// ⚠️ **为什么必须由宿主注入**：海马体是**大脑**在 boot 时建的那一份
/// ⇒ ⇒ 它自己**不知道**脑面在哪 ⇒ ⇒ 只有宿主知道脑面地址（**运行时**那个 —— 端口是系统当场分配的）。
///
/// ⚠️ **地址为什么带 `/v1`**：neuron 的 OpenAI 兼容面被 merge 在脑面**根**上
/// ⇒ ⇒ 推理面是 `http://127.0.0.1:<实际端口>/v1/...`（`/v1/chat/completions`、
/// `/v1/embeddings`）。
///
/// ⚠️⚠️ **这里只有地址，没有钥匙**（2026-11-09 实测后改的形状）：
/// ⇒ ⇒ 桌面端**不再**把 admin token 写进**进程环境**（`HIPPOCAMPUS_BRAIN_TOKEN`）
/// ⇒ ⇒ 那条通道会把凭据摊给同用户进程 / 子进程 / 崩溃转储 / 日志采集
/// ⇒ ⇒ 明文密钥落盘闸盯的就是那一格；
/// ⇒ ⇒ 钥匙改由**大脑自己那把 admin token** 出（大脑手里本来就是同一把）
/// ⇒ ⇒ 秘密只活在**进程堆里**。
/// ⚠️⚠️ **零参的那一版已经删掉**（2026-12-10 随机端口那一刀）：端口由系统
/// ⇒ ⇒ 当场分配 ⇒ ⇒ 编译期**不存在**「脑面地址」这个常量 ⇒ ⇒ 而零参函数
/// ⇒ ⇒ 只能拿常量拼 ⇒ ⇒ 那就是**猜一个**⇒ ⇒ 那个口上坐的可能是**陌生进程**
/// ⇒ ⇒ ⇒ 海马体会把记忆与推理送进**别人的大脑**（界面上看不出异常）⇒ ⇒
/// ⇒ ⇒ 地址**必须**来自**真在监听的那个 listener**（下面那个带参的）。

/// 脑面地址 —— **按真在监听的那个地址算**（2026-11-09）。
///
/// ⚠️ **为什么不再用常量**：此前海马体拿到的地址是**猜的**（一个固定端口）
/// ⇒ ⇒ 而那只是「桌面端**打算**用哪个口」⇒ ⇒ 大脑 boot 时那个口上坐的
///    **未必是它** ⇒ ⇒ 详见 `serve` 里「顺序是这一刀的全部」那段。
/// ⇒ ⇒ 现在地址取自**我们自己占住的那个 listener** ⇒ ⇒ 那个地址上坐的
///    **只可能是我们自己** ⇒ ⇒ 海马体不可能打进**陌生的大脑**。
pub fn brain_face_base_for(addr: SocketAddr) -> String {
    format!("http://{addr}/v1")
}

/// **这一格现在由谁接**（2026-11-09 实测后改的形状）：
///
/// ⚠️ 此前是「桌面端把**地址 ＋ 钥匙**塞进**进程环境**」（`HIPPOCAMPUS_BRAIN_BASE`
/// / `HIPPOCAMPUS_BRAIN_TOKEN`）⇒ ⇒ 凭据落在进程环境里 ⇒ ⇒ 同用户进程 / 子进程 /
/// 崩溃转储 / 日志采集都会把它带走 ⇒ ⇒ **明文密钥落盘闸红的就是那一格**。
///
/// ⚠️ **现在**：桌面端只把**地址**递进大脑的 `BuildOptions::brain_face_base`
/// ⇒ ⇒ **钥匙由大脑自己那把 admin token 出**（大脑手里本来就是同一把 ——
/// `BuildOptions::admin_token` 已经是它了）⇒ ⇒ 秘密只活在**进程堆里**。
///
/// ⚠️ **为什么地址仍由宿主给**：大脑**不知道**自己的面挂在哪个**宿主端口**上
/// （桌面端是**运行时**那个口）⇒ ⇒ 那是宿主的事实 ⇒ ⇒ 与 `control_plane` / `identity_dir`
/// 同一套路：**引导参数从初始化方法进来**。
///
/// ⚠️ 这条通道现在**没有函数**了 —— 因为**它不再需要在 boot 前做任何事**：
/// ⇒ ⇒ 地址随 `BuildOptions` 一起进 `build_app_state_with` ⇒ ⇒ 海马体在
/// boot 期就拿到了它 ⇒ ⇒ **时序天然对**（此前那版「boot 前写 env、
/// boot 期读 env」是**两处**，中间任何一次 `remove_var` 都会掐断它）。

/// 起大脑的 HTTP 面。
///
/// 大脑 + neuron（根）+ 海马体（`/hippocampus`）三张面合成一台服务，
/// 形状与独立运行的大脑**完全一致**。
pub async fn serve(stack: &Embedded, hippocampus_data_dir: Option<String>, face: BrainFaceHandle) {
    // ⚠️⚠️ **panic 不许无声**（2026-12-20 真机实测那一刀）
    // ⇒ ⇒ 海马体打开 Lance 记忆库 **3 秒连不上就 panic**
    //     （hippocampus-server/src/lib.rs:350）⇒ ⇒ 那个 panic 会把
    //     **这张面**一起带走 ⇒ ⇒ `axum::serve` **从来没跑过**
    // ⇒ ⇒ 口被释放 ⇒ ⇒ 前端探活拿到 "Failed to fetch" ⇒ ⇒ 界面
    //     永远停在「正在启动大脑…」⇒ ⇒ **没有失败出口**。
    // ⇒ ⇒ 这里把整个启动过程兜起来 ⇒ ⇒ panic ⇒ ⇒ 状态说真话
    //     （failed ＋ panic 原文）⇒ ⇒ 界面立刻说「起不来」。
    let outcome = AssertUnwindSafe(serve_inner(stack, hippocampus_data_dir, face.clone()))
        .catch_unwind()
        .await;
    if let Err(payload) = outcome {
        let reason = panic_payload_text(&payload);
        tracing::error!(
            "encephalon http: the brain face startup panicked ({reason}) — the face is NOT serving"
        );
        face.set(
            brain_face::STATE_FAILED,
            Some(format!("brain face startup panicked: {reason}")),
        );
    }
}

/// panic 的载荷 ⇒ 人能读的文本（不许丢）。
fn panic_payload_text(payload: &(dyn std::any::Any + Send)) -> String {
    if let Some(s) = payload.downcast_ref::<&'static str>() {
        (*s).to_string()
    } else if let Some(s) = payload.downcast_ref::<String>() {
        s.clone()
    } else {
        "unknown panic payload".to_string()
    }
}

/// 这张面的真正干活处（`serve` 把它整个兜起来）。
async fn serve_inner(
    stack: &Embedded,
    hippocampus_data_dir: Option<String>,
    face: BrainFaceHandle,
) {
    // ⚠️ **客户端模式**（2026-11-03）—— 这台机器**不拿这张面提供大脑**，
    // 而是经零信任网访问**别的**设备上的大脑 ⇒ ⇒ 那个口上坐的是
    // **零信任本地代理** ⇒ ⇒ 前端的 baseUrl 由 **Rust 侧交过来的实际地址**
    // 决定 ⇒ ⇒ 前端**一个字都不用改**。
    //
    // ⚠️ 这是**显式**决定 —— 没有 `ZITI_CLIENT_IDENTITY` ⇒ ⇒ 不是客户端
    // ⇒ ⇒ 行为与今天一模一样。
    //
    // ⚠️ 本地那栈（thalamus / JDM 编辑器 / 进程内推理）**照旧起** ——
    // 桌面端自己的功能还要用它 ⇒ ⇒ 客户端模式换掉的只是「前端这一张面」。
    if encephalon::ziti_client::is_client_mode() {
        match serve_client_proxy(&face).await {
            Ok(()) => return,
            Err(e) => {
                tracing::error!("零信任客户端代理起不来: {e}");
                face.set(
                    brain_face::STATE_FAILED,
                    Some(format!("zero-trust client proxy: {e}")),
                );
                return;
            }
        }
    }

    // ⚠️⚠️⚠️ **顺序是这一刀的全部**：**先占住脑面那个口，再建大脑**
    // （2026-11-09 真机实测 + 用户拍板「大脑延迟放行」）。
    //
    // ⇒ ⇒ **为什么**：大脑 boot 期就把脑面**地址**递给了海马体 ⇒ ⇒ 海马体
    //    的本地推理/嵌入请求打的是那个地址 ⇒ ⇒ 而此前 **bind 发生在
    //    build_face 之后** ⇒ ⇒ **boot 到 bind 之间**那段时间里那个口上
    //    坐的可能是**占着它的陌生进程**（独立大脑服务器 / 上一轮的残留）
    //    ⇒ ⇒ 海马体的记忆与推理就落进了**陌生的大脑**（身份、记忆、叶区
    //    全不是他的）⇒ ⇒ 而**界面上看不出任何异常**（请求成功 ⇒ 只是
    //    回了一个**别人的**答案）⇒ ⇒ **失败长得像成功**。
    //
    // ⇒ ⇒ 现在：**端口先被我占住** ⇒ ⇒ 大脑 boot 时那个地址上坐的
    //    **只可能是我自己** ⇒ ⇒ 「延迟放行」＝「绑定成功前，地址不交出去」。
    //
    // ⚠️ **绑不上 ⇒ ⇒ 大脑不 boot ⇒ ⇒ 地址不递出去**（不是「递一个
    //    可能被别人占的地址」）⇒ ⇒ 那一格海马体**还不存在** ⇒ ⇒ 它的
    //    推理请求会**诚实地失败**（而不是悄悄打进别人的大脑）
    //    ⇒ ⇒ 界面上的 `brain_face` 状态同时会说真话（conflict ＋ 原因）。
    // ⚠️ `bind_until_owned` **不返回 Err** —— 端口被别人占着时它**无限重试**
    // ⇒ ⇒ 这一行在端口没被占着之前**不会**返回 ⇒ ⇒ **大脑也就不会
    //    在端口被别人占着的时候 boot** ⇒ ⇒ 「延迟放行」就落在这**一行**上
    //    ⇒ ⇒ 绑不上 ⇒ **地址不递出去**（海马体连大脑都还没建出来）
    //    ⇒ ⇒ 而不是「递一个可能被别人占的地址」。
    //
    // ⇒ ⇒ 状态由 `bind_until_owned` **自己**写（conflict ＋ 真实原因）
    // ⇒ ⇒ 界面能说真话：「现在连的那个口不是这个 App 的大脑」。
    // ⚠️ **默认姿态是回环**（2026-12-04，用户裁定「局域网发现是十分不安全的
    //    删除这个功能」）—— 脑面**只**监听回环 ⇒ ⇒ 局域网里的设备既扫不到
    //    它，也连不上它（暴露面闸 `check-bind-exposure.mjs` 钉死的纪律）。
    //    门策略照旧（读门 shadow∪admin、写门 admin）——「门锁上了」不因绑面变化而变。
    // ⚠️ **端口 0** ⇒ ⇒ 由系统当场分配 ⇒ ⇒ 那个口上坐的**只可能是我们自己**
    //    （本机 60080 上坐着**另一台真的脑面** ⇒ ⇒ 写死就是正面撞车）。
    // ⚠️ **默认端口 0（随机）** ⇒ ⇒ 夹具可用 `SHADOW_ENCEPHALON_BIND_PORT` 钉住
    //    ⇒ ⇒ 但产品路径**永远是随机** ⇒ ⇒ 两次启动两个口 ⇒ ⇒ 撞不上别人的脑面。
    let bind_target = bind_addr();
    let listener = brain_face::bind_until_owned(
        &face,
        bind_target,
        Duration::from_secs(BIND_RETRY_SECS),
    )
    .await;

    // ⚠️ **地址从「真的那个 listener」取** —— 不是从常量猜 ⇒ ⇒ 端口被换过
    //    （将来桌面端换口）时，海马体拿到的仍然是**真在监听的那个**。
    let bound_addr = listener.local_addr().unwrap_or(bind_target);

    // ⚠️⚠️ **把「neuron 在哪」告诉大脑**（2026-12-16 真机实测撞出来的根因）——
    // ⇒ ⇒ 必须在**开机之前** ⇒ ⇒ 大脑 boot 期建叶区注册表时就会读它。
    // ⇒ ⇒ 不告诉 ⇒ ⇒ 大脑内部那些「问 neuron」的查找落回**写死的 60080**
    // ⇒ ⇒ 那个口上没人听 ⇒ ⇒ `/api/encephalon/status` 一次要 ~5s
    // ⇒ ⇒ 前端那道 3 秒上界的就绪门**每一跳都超时** ⇒ ⇒ 界面永远停在
    // 「正在启动大脑…」⇒ ⇒ 而大脑面其实好好地活着。
    publish_neuron_url(bound_addr);

    // ⚠️ **内部接线留在回环**：`build_face` / `note_bound` 递出去的地址是
    //    海马体与叶区**自己打自己**用的 ⇒ ⇒ 递回环派生地址（同一个端口，
    //    回环那侧本来就被这张 listener 服务着）⇒ ⇒ 与绑定的地址口径一致。
    let face_addr = SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), bound_addr.port());

    // ⚠️⚠️⚠️ **两次机会**（2026-12-20 真机实测那一刀的续刀）——
    // ⇒ ⇒ 海马体打开 Lance 记忆库 **3 秒连不上就 panic**
    //     （hippocampus-server/src/lib.rs:350）⇒ ⇒ 那个 panic 会把
    //     **整张面**一起带走 ⇒ ⇒ 脑面从来没服务过 ⇒ ⇒ 界面永远转圈。
    // ⇒ ⇒ 现在：**第一次照旧用用户那份存储根**（连不上 ⇒ 说出真话）⇒ ⇒
    //     **第二次降级重建**：换一根**空的临时根** ＋ **关掉控制面**
    //     ⇒ ⇒ 大脑能起来 ⇒ ⇒ 但**这次的新记忆落在临时根里** ⇒ ⇒
    //     必须**大声说**（状态里带降级说明 ⇒ 界面出横幅 ⇒ 说真话）。
    let (brain_face, degraded) = match boot_brain_face(
        stack,
        FaceBoot::User {
            hippocampus_data_dir,
        },
        face_addr,
    )
    .await
    {
        BootOutcome::Ready(f) => (f, None),
        BootOutcome::Failed(reason) => {
            tracing::error!(
                "encephalon http: the brain face could not boot with the configured memory \
                 store ({reason}); retrying with an empty temporary memory root"
            );
            let root = degraded_memory_root(&crate::data_root::resolve_all().root);
            match boot_brain_face(
                stack,
                FaceBoot::Degraded { root: root.clone() },
                face_addr,
            )
            .await
            {
                BootOutcome::Ready(f) => (f, Some(degraded_reason(&reason, &root))),
                BootOutcome::Failed(reason2) => {
                    tracing::error!(
                        "encephalon http: the brain face could not boot even with a temporary \
                         memory root ({reason2}) — the face is NOT serving"
                    );
                    face.set(
                        brain_face::STATE_FAILED,
                        Some(format!("{reason}; and the degraded boot failed too: {reason2}")),
                    );
                    return;
                }
            }
        }
    };

    // ⚠️ **写回真实地址 ＋ 把叶区指过来**（统一入口的 `note_bound`）——
    // ⇒ 大脑的**自环回**（前额叶转发 / 记忆查询 / agent 清单）打的是
    // `bind.http` ⇒ ⇒ 不写回就是打到一个**没人监听**的端口 ⇒ ⇒
    // connection refused ⇒ ⇒ **而且不报错**。
    //
    // ⚠️ 「router-only」形态下 neuron 没有独立 listener ⇒ ⇒ 叶区的 LLM
    // 端点指的就是**这张面** ⇒ ⇒ 这一步是推理链的最后一跳。
    brain_face.note_bound(face_addr).await;

    tracing::info!(
        "encephalon http listening on http://{face_addr} \
         (大脑 → 叶区：{SHADOW_API_PREFIX}/*, 海马体：{HIPPOCAMPUS_PREFIX}/*)"
    );

    // ⚠️ **双面挂载**（2026-11-03）—— 见 `encephalon::ziti` 的模块文档。
    // ⇒ ⇒ 回环 TCP 面留着（大脑自环回 + 前端 + SSE/WS），另起一张零信任面
    // ⇒ ⇒ 没配 `ZITI_HOST_IDENTITY` ⇒ **不起** ⇒ ⇒ 桌面端行为与今天**一模一样**。
    //
    // ⚠️ **状态要被看见** —— 「这张面起没起」此前**只有一行日志**
    // ⇒ ⇒ 现在句柄带状态（`starting` / `ready` / `failed(原因)`）。
    // ⚠️ 先取 options、再 spawn：`spawn_if_configured` 返回的是
    //    `Option<JoinHandle<()>>`（所有平台都一样）——句柄上没有 `.options()`。
    //    这一行此前的 `face.options().identity_source` **从来没有编译过**：
    //    encephalon 的 `ZitiOptions` 里没有 `identity_source` 这个字段，
    //    而桌面端的 lib 此前只在 Windows 上编过（2026-09），这行是
    //    2026-11-03 加的 ⇒ ⇒ 第一台真的编到它的机器就是 CI 的 Windows。
    match encephalon::ziti::options_from_env() {
        Some(opts) => {
            let _face = encephalon::ziti::spawn_with(brain_face.router.clone(), &opts);
            tracing::info!(
                service = %opts.service_name,
                identity_path = %opts.identity_path,
                "零信任面已启动（terminator 就绪后可 dial）"
            );
        }
        None => tracing::info!("零信任面未配置（没配 ZITI_HOST_IDENTITY）—— 行为与今天一致"),
    }

    // ⚠️ **只有真的开始服务了才写 `listening`**（2026-12-20 真机实测那一刀）
    // ⇒ ⇒ 以前这一步在 **bind 成功** 时就写了 ⇒ ⇒ 「占住口」被当成
    // 「在线」⇒ ⇒ 中间死了（海马体 panic）⇒ ⇒ 状态还在撒谎。
    //
    // ⚠️ **降级也要说真话**：大脑起来了，但长期记忆这次不可用 ⇒ ⇒
    //     状态里带上**降级说明** ⇒ ⇒ 界面出黄色横幅 ⇒ ⇒ 不许静悄悄
    //     地「记忆空着」（那看起来像「用户没有记忆」）。
    match degraded {
        Some(reason) => {
            tracing::warn!(
                "encephalon http: the brain face is serving, but the long-term memory store \
                 is unavailable — {reason}"
            );
            face.mark_serving_degraded(face_addr, reason);
        }
        None => face.mark_serving(face_addr),
    }

    if let Err(e) = axum::serve(listener, brain_face.router).await {
        tracing::error!("encephalon http server stopped: {e}");
        face.set(
            brain_face::STATE_FAILED,
            Some(format!("server stopped: {e}")),
        );
    }
}

/// **客户端模式**：**系统分配的**那个口上起**零信任代理**，而不是大脑那张面。
///
/// ⇒ ⇒ 前端的 baseUrl 由 **Rust 侧交过来的实际地址**决定 ⇒ ⇒ 前端**零改动**
/// ⇒ ⇒ ⇒ 请求经代理转成 ziti 上的 HTTP 流 ⇒ ⇒ 落到**远端**的大脑上。
async fn serve_client_proxy(face: &BrainFaceHandle) -> Result<(), String> {
    let mut options = encephalon::ziti_client::configured_options()
        .ok_or_else(|| "客户端模式没有配置".to_string())?;

    // ⚠️ **端口 0** ⇒ ⇒ 代理也拿一个**系统分配的**口 ⇒ ⇒ 前端必须从
    //    `get_brain_face_status` 读**实际**地址（下面把它交出去）。
    options = options.with_bind(bind_addr());

    let addr = encephalon::ziti_client::spawn_client_proxy(&options)
        .await
        .map_err(|e| format!("{e:#}"))?;

    tracing::info!(
        "零信任客户端代理已起：http://{addr} ⇒ 远端大脑服务 = {}",
        options.service_name
    );
    // ⚠️ **实际地址要交出去** —— 代理的口是系统分配的 ⇒ ⇒ 前端**必须**知道它
    //    ⇒ ⇒ 写进状态（前端读 `get_brain_face_status`）＋ 写进**进程级真源**
    //    （桌面端自己调脑面的那二十几处走它）。
    face.set_bound(addr);
    brain_face::set_runtime_addr(addr);
    Ok(())
}

/// 组装大脑的 HTTP 面。
///
/// `neuron` 挂在**根**上，和大脑自己的 `build_full_app` 一个形状 ——
/// 前端和叶区看到的路径完全一致。
/// 组装「大脑那张面」。
///
/// ⚠️ **统一入口**（2026-11-03）—— 桌面端 / 移动端 / 独立服务器都走大脑仓的
/// `encephalon::surface::build_brain_face` ⇒ ⇒ **同一张面、同一扇门**
/// ⇒ ⇒ 不再各拼各的（此前桌面端自己拼 `build_full_app`、独立服务器自己
/// merge ⇒ ⇒ 形状一样但**代码有三份** ⇒ ⇒ 迟早漂）。
/// **这一轮 boot 用哪一份记忆存储。**
enum FaceBoot {
    /// **用户那份** —— 控制面说了算；宿主给的根只是兜底。
    User {
        hippocampus_data_dir: Option<String>,
    },
    /// **降级** —— 一根**空的临时根** ＋ **控制面关掉**。
    Degraded {
        root: std::path::PathBuf,
    },
}

/// 一次 boot 的结果 —— 只有两种：**成了** / **没成（带真话）**。
enum BootOutcome {
    Ready(encephalon::surface::BrainFace),
    Failed(String),
}

/// **带预算、带 panic 兜底**地跑一次 boot ⇒ ⇒ 只剩两种结果。
///
/// ⚠️ **预算**：整次 boot 的上界 ⇒ ⇒ 不许无限等（用户曾等了 464 秒）。
/// ⚠️ **panic 兜底必须在这一层**（不是只在 `serve` 那一层）：海马体连不上
///     存储根就 panic ⇒ ⇒ 那个 panic 会把**整个 boot** 带走 ⇒ ⇒ 若只在
///     最外层兜 ⇒ ⇒ 就没有**第二次机会**（降级重建）⇒ ⇒ 大脑仍起不来。
async fn guarded_boot<T>(
    budget: Duration,
    fut: impl std::future::Future<Output = Result<T, String>>,
) -> Result<T, String> {
    let guarded = async {
        match tokio::time::timeout(budget, fut).await {
            Ok(Ok(v)) => Ok(v),
            Ok(Err(e)) => Err(e),
            Err(_) => Err(format!(
                "the brain face did not finish booting within {}s",
                budget.as_secs()
            )),
        }
    };
    match AssertUnwindSafe(guarded).catch_unwind().await {
        Ok(Ok(v)) => Ok(v),
        Ok(Err(reason)) => Err(reason),
        Err(payload) => Err(format!(
            "the brain face startup panicked: {}",
            panic_payload_text(payload.as_ref())
        )),
    }
}

/// **带预算、带 panic 兜底**地 boot 大脑 ⇒ ⇒ 成 / 不成（带真话）。
async fn boot_brain_face(
    stack: &Embedded,
    boot: FaceBoot,
    bound_addr: SocketAddr,
) -> BootOutcome {
    match guarded_boot(BRAIN_FACE_BOOT_BUDGET, async move {
        build_face(stack, boot, bound_addr)
            .await
            .map_err(|e| format!("building the brain face failed: {e}"))
    })
    .await
    {
        Ok(face) => BootOutcome::Ready(face),
        Err(reason) => BootOutcome::Failed(reason),
    }
}

/// **降级用的临时记忆根** —— `<数据根>/degraded/lance`。
///
/// ⚠️ **为什么不是用户那份**：那份连不上（上游 3 秒预算一过就 panic）⇒ ⇒
///     用它重试 ＝ 再 panic 一次 ⇒ ⇒ 等于没降级。
/// ⚠️ **为什么必须连控制面一起关**：控制面里**写着**记忆存储的 URI
///     （实测 `file://C:/Users/87462/AppData/Roaming/shadow/lance`）⇒ ⇒
///     大脑那边**控制面说了算**（`encephalon/src/boot.rs:1241`）⇒ ⇒
///     不关它 ⇒ ⇒ 降级还是连**同一份连不上的库** ⇒ ⇒ 等于没降。
/// ⚠️ **为什么放在数据根底下**：用户的其它数据（identity / secrets /
///     admin.key）都在那儿 ⇒ ⇒ 这一份「临时记忆」也放在那儿 ⇒ ⇒
///     用户找得到、也删得掉（不用去猜它在哪）。
fn degraded_memory_root(root: &std::path::Path) -> std::path::PathBuf {
    root.join("degraded").join("lance")
}

/// **降级说明** —— 一句**真话**（界面会照原话显示）。
///
/// ⚠️ 必须说清三件事：**原因为什么**、**这次落在哪**、**原来的数据没被动**。
fn degraded_reason(reason: &str, root: &std::path::Path) -> String {
    format!(
        "the long-term memory store is unavailable ({reason}); this run uses an empty \
         temporary memory root at {} — your original memories were not touched",
        root.display()
    )
}

async fn build_face(
    stack: &Embedded,
    boot: FaceBoot,
    bound_addr: SocketAddr,
) -> Result<encephalon::surface::BrainFace, String> {
    // 大脑自己的 AppState（配置 / lobe 存储 / flow / 会话存储 / 海马体接线）。
    // neuron 传**同一个**嵌入实例 —— 进程内只有一份推理运行时。
    //
    // `identity_dir` 指向**账号身份目录**：账号密钥派生 principal 与
    // 默认人格 ⇒ 这台机器属于哪个人、记忆写进哪个人格，是**这台机器
    // 自己的**属性（不是每请求的属性），所以放在 boot 期解析一次。

    // ⚠️ 2026-12-13：桌面端**显式接管**大脑要用的落点（不再让大脑自己回落）。
    let paths = crate::data_root::resolve_all();
    // ⚠️ **这一轮用哪一份记忆存储** —— 用户那份，还是**降级**用的临时根。
    let (hippocampus_data_dir, control_plane) = match boot {
        FaceBoot::User { hippocampus_data_dir } => (
            hippocampus_data_dir,
            desktop_control_plane(Some(paths.root.clone())),
        ),
        // ⚠️⚠️ **控制面必须关掉**（2026-12-20 真机实测那一刀）——
        // ⇒ ⇒ 控制面里**写着**记忆存储的 URI ⇒ ⇒ 大脑那边**控制面说了算**
        //     （`encephalon/src/boot.rs:1241`）⇒ ⇒ 不关它 ⇒ ⇒ 降级还是连
        //     **同一份连不上的库** ⇒ ⇒ 等于没降。
        FaceBoot::Degraded { root } => (Some(root.display().to_string()), None),
    };
    let options = encephalon::boot::BuildOptions {
        // ⚠️ **flow 目录以前是坏的** —— 大脑回落 `std::env::var("HOME")` ⇒ ⇒
        // Windows 上没有 HOME ⇒ ⇒ 退成 "." ⇒ ⇒ **相对进程工作目录** ⇒ ⇒
        // 实测落在**安装目录**（物证：`%LOCALAPPDATA%\Shadow Desktop\.local\
        // share\shadow\flows`）⇒ ⇒ 升级即丢。现在显式指到**数据根**。
        flow_dir: Some(paths.flow_dir.display().to_string()),
        // ⚠️ **身份目录绝不搬** —— 两份 identity 的 sha256 不同 ⇒ ⇒ 搬错 ＝
        // **换账号** ⇒ ⇒ 这里指的就是数据根下那一份（与今天同一处）。
        identity_dir: Some(paths.identity_dir.display().to_string()),
        identity: None,
        // ⚠️⚠️⚠️ **这把钥匙以前根本不存在** —— 旧注释写的是
        // 「桌面端**有配置文件** ⇒ shadow key 从配置文件来（`config.toml`）」，
        // ⇒ ⇒ **那句话是假的**（2026-11-01 当场核过）：
        //
        // * 桌面端仓里**没有任何 `config.toml`**（glob 零命中）；
        // * **也没有任何代码**去设 `ENCEPHALON_CONFIG` / `CORTEX_CONFIG`
        //   ⇒ 而大脑**只**从那个环境变量读配置 ⇒ ⇒ `shadow.api_key` 取默认
        //   **空串**；
        // * 空串 ⇒ `require_shadow_key` **放行一切** ⇒ ⇒
        //   **`/shadow/v1/*` 与 `POST /a2a` 在桌面默认安装上一直是敞开的**
        //   （同机任意进程都能打 ⇒ 包括 `POST /shadow/v1/identity`
        //   ⇒ **换掉「这台机器是谁」**）。
        //
        // ⇒⇒⇒ 现在把**宿主这把 admin token** 同时当 shadow key 递进去：
        //
        // * **为什么复用 admin token**：这台桌面端**只有一把宿主钥匙**
        //   （`admin_token.rs` 生成并持久化）⇒ 而大脑的**读门 =
        //   shadow ∪ admin** ⇒ ⇒ **递什么值都不改变「谁能进」** ⇒ ⇒
        //   **不为它另造一把没人递的钥匙**。
        // * **admin 那一支是 fail-closed**（没配 admin token ⇒ 不放行）。
        // * ⚠️ 桌面前端的 `X-Shadow-Key` **仍然递不出来** ⇒ ⇒ 它走的是
        //   **admin 那一支** ⇒ ⇒ 大脑侧与前端侧**必须同时**改，否则桌面端会
        //   **把自己锁在外面**（门掐断主人）。
        shadow_api_key: Some(desktop_admin_token()),
        // 海马体（本地长期记忆）的存储根 —— **None = 桌面端仍走环境变量**
        // （`LANCE_URI` / `HIPPOCAMPUS_DATA_DIR`）。
        //
        // 桌面设置页可以指一个目录（config.json 的 hippocampus_data_dir）
        // ⇒ ⇒ 显式根**赢过**环境变量：拥有这份数据的宿主说了算。
        //
        // ⚠️ 换根 = **换一批数据**，不是迁移：原来那份留在原处。
        hippocampus_data_dir,
        // 会话存储文件：None = 桌面走海马体（Lance）。
        conversation_store_file: None,
        // ⚠️ **脑面地址** —— 告诉大脑「进程内那份海马体的本地推理指这儿」。
        //
        // ⚠️⚠️ **这里只有地址，没有钥匙**（2026-11-09 实测后改的形状）：
        // ⇒ ⇒ 桌面端**不再**把 admin token 写进**进程环境**
        //    （`HIPPOCAMPUS_BRAIN_TOKEN`）⇒ ⇒ 那条通道会把凭据摊给同用户进程 /
        //    子进程 / 崩溃转储 / 日志采集 ⇒ ⇒ **明文密钥落盘闸红的就是那一格**；
        // ⇒ ⇒ 钥匙改由**大脑自己那把 admin token** 出（大脑手里本来就是同一把
        //    —— 下面那个 `admin_token` 字段就是它）⇒ ⇒ 秘密只活在**进程堆里**。
        //
        // ⚠️ **为什么地址仍由宿主给**：大脑**不知道**自己的面挂在哪个**宿主端口**
        // 上（这里是**运行时**那个口）⇒ ⇒ 那是宿主的事实。
        brain_face_base: Some(brain_face_base_for(bound_addr)),
        // 桌面端**显式**声明 admin token —— 大脑**不再**替宿主发明一把
        // 开发用的钥匙了。
        //
        // ⚠️ 环境变量优先（`ENCEPHALON_ADMIN_KEY` / 旧的
        // `CORTEX_ADMIN_KEY`）。
        admin_token: Some(desktop_admin_token()),
        // ⚠️ **本地控制面**（配置中心）—— 记忆存储的设置写在这里，**不是**
        // 写在 Tauri 自己的 config.json 里（2026-11-12）。
        //
        // 为什么要给：大脑的配置中心**只从 `BuildOptions::control_plane`
        // 进来**，没有环境变量兜底 ⇒ 宿主不递 ⇒ 它一直是 `disabled`
        // ⇒ 「记忆存储」设置页写了也读不回来（读面答 503「控制面未连接」）。
        //
        // ⚠️ **本地文件模式**（`Bootstrap { token: None }`）：桌面端本来就编了
        // `turso`（本地 libSQL）⇒ 一个库文件就够，不必依赖
        // 任何远端 Turso。位置与 identity 目录同源（`config_dir/shadow/`）。
        //
        // ⚠️ 生效时机：控制面在 boot 时打开一次 ⇒ 改配置后**重启**才生效
        // （读面回包的 `applies_when` 就是 `restart`）。
        //
        // ⚠️⚠️ **拿不到配置目录 ⇒ 控制面本次不启用（`None`），绝不退化成
        // `:memory:`**（2026-11-13 用户裁定：**持久化数据不许落在内存库里，
        // 缓存才可以**）。内存库在这条链上比「不可用」更糟：写成功、读得回、
        // **重启即失** ⇒ 用户以为存住了 ⇒ **失败长得像成功**。`None` 会让
        // 读面如实答「控制面未连接」，界面说真话。
        control_plane,
        // ⚠️ **密钥仓库由大脑自己推导**（2026-11-14 用户裁定：「secret_store 应该
        // 在大脑中实现 这样就可以跨平台了 使用turso存储就好了」）：宿主**零接线**，
        // 大脑见 `control_plane` 是本地文件路径 ⇒ 自己开同目录 `secrets.db`
        // （turso 后端；此前的 `desktop_secret_store` 宿主接线已被这条裁定收编
        // 拆除）。推导不出／打不开 ⇒ 大脑退内存＋大声 warn（诚实纪律不变）。
        // `secret_store` 字段保留为**覆盖槽**（特殊部署／测试用）。
        // ⚠️ **会话存储的兜底文件**（2026-11-13）：只在「这次运行**没有 Lance**」
        // 时生效（记忆面关掉：storage_uri 的 scheme 不支持 / Android 本地根
        // 未放行 / 构建没编 hippocampus）⇒ ⇒ 没有它，那种桌面运行的会话就只剩
        // **纯内存**（重启即失 ⇒ 违反「持久化数据不许住内存库」）。
        //
        // ⚠️ **不能复用 `conversation_store_file`** —— 那个字段**赢过**
        // Lance（移动端用它绕 SELinux 的硬链接限制）⇒ 桌面拿它当兜底会把
        // 自己的 Lance 会话切到 JSON。兜底是**第三档**，只在没有 Lance 时用。
        conversation_store_fallback_file: desktop_conversations_fallback(
            Some(paths.root.clone()),
        ),
        // **记忆存储换根的断点文件**（2026-11-13）：与 identity / 控制面同源
        // （`config_dir/shadow/`）—— 迁移途中退出、再打开时从这里续跑。
        // ⚠️ 它**不是记忆数据**：只记「搬到哪一步／目标是谁」，不含明文密钥。
        migration_state_file: Some(
            paths
                .root
                .join("storage-migration.json")
                .display()
                .to_string(),
        ),
        // ⚠️ **其余字段走 Default** —— `BuildOptions` 手写了 `Default`
        // ⇒ ⇒ 新增字段时不必在这里补 ⇒ ⇒ 也就不必「改一处、漏一处」
        // （E0063：缺 `control_plane` / `secret_store`）。
        ..Default::default()
    };
    // ⚠️ **门罩住「合并后」的最外层** ⇒ ⇒ neuron 面与 /hippocampus 面**也在**
    // 门型表管辖内 ⇒ ⇒ 它们不再是「同机任何进程都能直连」的后门。
    //
    // ⚠️ **海马体路由由大脑挂**（`encephalon::boot::build_hippocampus_router`）
    // ⇒ ⇒ 桌面端**不再**自己摸 `hippocampus_server` ⇒ ⇒ 也就不会与大脑
    // 各挂一份形状不同的面。
    //
    // ⚠️ **叶区的 LLM 端点**由 `note_bound` 在**监听之后**指过去 ⇒ ⇒
    // router-only 形态下它指向**这张面自己**（neuron 没有独立 listener）。
    // ⚠️ 2026-12-12（端脑并入大脑仓）：**第四个参数没有了** ——
    // 旧的 `UnlockedFace::No`（桌面端不要那份不套门的 router）是**端脑 crate**
    // 那一版的 `build_brain_face` 的参数 ⇒ ⇒ 端脑 crate 随并仓一起消失 ⇒ ⇒
    // 现在这张面是**大脑仓自己的** `build_brain_face(options, neuron, content)`
    // ⇒ ⇒ 门（`crate::api::apply_door`）**永远罩在最外层** ⇒ ⇒
    // 「桌面端不要免鉴权调试口」这条语义**由门本身保证** ⇒ ⇒ 不再需要那个参数。
    encephalon::surface::build_brain_face(
        options,
        Some(stack.neuron().as_ref()),
        encephalon::surface::FaceContent::Full,
    )
    .await
    .map_err(|e| format!("build_brain_face: {e}"))
}

/// 桌面端的**配置中心**引导参数（本地 libSQL **文件**）。
///
/// ⚠️⚠️ **拿不到系统配置目录 ⇒ 返回 `None`（控制面本次不启用），
/// 绝不退化成 `:memory:`**（2026-11-13 用户裁定：**持久化数据不许落在
/// 内存库里，缓存才可以**）。
///
/// 为什么内存库在这条链上比「不可用」更糟：
/// · 写成功（200）＋ 读得回（同一进程内）⇒ 界面显示「已保存」；
/// · **重启即失** ⇒ 用户以为存住了 ⇒ **失败长得像成功**；
/// · 而 `None` 会让读面如实答「控制面未连接」（503）⇒ 界面说真话。
///
/// 纯函数（不碰文件系统）：`Some(root)` ⇒ `root/control-plane.db`；
/// `None` ⇒ `None` ＋ 一条 error 日志（大声，不静默）。
///
/// ⚠️ 2026-12-13：入参从「系统配置目录」改成**数据根** ⇒ ⇒ 便携档时
/// 控制面跟着数据走（release 档两者同一处 ⇒ ⇒ 老用户**原地不动**）。
fn desktop_control_plane(
    root: Option<std::path::PathBuf>,
) -> Option<encephalon::config_center::Bootstrap> {
    let Some(dir) = root else {
        tracing::error!(
            "拿不到系统配置目录 ⇒ 配置中心本次**不启用**（绝不退化成 :memory: —— \
             那会让「保存成功」变成重启即失）。记忆存储等设置页会如实显示「读不到」。"
        );
        return None;
    };
    Some(encephalon::config_center::Bootstrap {
        url: dir
            .join("control-plane.db")
            .to_string_lossy()
            .to_string(),
        token: None,
    })
}

/// 会话存储的**兜底文件**（只在该次运行**没有 Lance** 时生效）。
///
/// 与配置中心同目录（`config_dir/shadow/`）；拿不到配置目录 ⇒ `None`
/// （大脑会退回纯内存并**大声报错**：历史重启即失 —— 宁可说出来，
/// 也不假装持久）。
fn desktop_conversations_fallback(root: Option<std::path::PathBuf>) -> Option<String> {
    let dir = root?;
    Some(
        dir.join("conversations.json")
            .to_string_lossy()
            .to_string(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::routing::get;
    use axum::Router;
    use tower::ServiceExt;
    /// ⚠️ **持久化数据不许落在内存库里**（用户裁定 2026-11-13）：
    /// 拿得到配置目录 ⇒ 指向**文件**；拿不到 ⇒ **不启用**（绝不给 `:memory:`）。
    #[test]
    fn control_plane_is_a_file_and_never_in_memory() {
        let dir = std::path::PathBuf::from("C:/tmp/cfg/shadow");
        let b = desktop_control_plane(Some(dir)).expect("有目录 ⇒ 有引导参数");
        assert!(b.url.ends_with("shadow/control-plane.db") || b.url.ends_with("shadow\\control-plane.db"),
            "url 必须是文件路径，实际是 {}", b.url);
        assert!(!b.url.contains(":memory:"), "绝不许内存库");
        assert!(b.token.is_none(), "本地文件模式不需要 token");
    }

    #[test]
    fn control_plane_disabled_without_a_config_dir() {
        // 没有配置目录 ⇒ None（读面会如实答「控制面未连接」），
        // ⚠️ 不是 Some(":memory:") —— 那会「写成功、重启即失」。
        assert!(desktop_control_plane(None).is_none());
    }

    /// ⚠️ **panic 兜底在 boot 这一层**（2026-12-20 真机实测那一刀）——
    /// 海马体连不上存储根就 panic ⇒ ⇒ 若兜底只在最外层 ⇒ ⇒ 没有
    /// **第二次机会** ⇒ ⇒ 大脑仍然起不来 ⇒ ⇒ 这里量的是**内层**兜底。
    #[tokio::test]
    async fn a_panicking_boot_becomes_a_reason_not_a_dead_face() {
        let out: Result<(), String> = guarded_boot(Duration::from_secs(5), async {
            panic!("lance connect timed out after 3000ms")
        })
        .await;
        let reason = out.expect_err("panic 不许逃出去");
        assert!(reason.contains("panicked"), "要说真话：{reason}");
        assert!(
            reason.contains("lance connect timed out after 3000ms"),
            "panic 原文不许丢：{reason}"
        );
    }

    /// ⚠️ **有界预算** —— 不许无限等（用户曾等了 464 秒也没人告诉他）。
    #[tokio::test]
    async fn a_boot_that_never_finishes_is_cut_off_by_the_budget() {
        let out: Result<(), String> = guarded_boot(Duration::from_millis(50), async {
            tokio::time::sleep(Duration::from_secs(60)).await;
            Ok(())
        })
        .await;
        let reason = out.expect_err("超时必须算失败");
        assert!(
            reason.contains("did not finish booting"),
            "要说真话：{reason}"
        );
    }

    /// ⚠️ **降级根不许是用户那份** —— 用同一份重试 ＝ 再 panic 一次。
    #[test]
    fn the_degraded_memory_root_is_a_separate_place() {
        let root = std::path::Path::new("C:/Users/x/AppData/Roaming/shadow");
        let degraded = degraded_memory_root(root);
        assert_ne!(degraded, root.join("lance"), "不许是用户那份存储根");
        assert!(
            degraded.starts_with(root),
            "降级根必须在数据根底下（用户找得到、也删得掉）"
        );
        assert!(degraded.ends_with("lance"), "末端叫 lance ⇒ 与既有布局同形");
    }

    /// ⚠️ **降级说明必须说清三件事**：原因为什么、这次落在哪、原来的数据没被动。
    #[test]
    fn the_degraded_reason_says_what_happened_and_what_did_not() {
        let root = std::path::Path::new("C:/data/shadow");
        let reason = degraded_reason(
            "lance connect timed out after 3000ms",
            &degraded_memory_root(root),
        );
        assert!(
            reason.contains("lance connect timed out after 3000ms"),
            "真实原因不许丢：{reason}"
        );
        assert!(reason.contains("not touched"), "必须说清原数据没被动：{reason}");
    }

    // ⚠️ **密钥仓库的宿主侧测试已随接线拆除**（2026-11-14 用户裁定：大脑实现、
    // 宿主零接线）—— 推导判据与往返读数在大脑仓
    // `secret_store::turso::tests`（同目录推导／远程拒绝／真开文件往返）。
    /// ⚠️ **没有海马体的桌面运行也要落盘**（2026-11-13）：
    /// 兜底文件是**第三档**（只在没有 Lance 时生效），不能是内存。
    #[test]
    fn conversations_fallback_is_a_file_on_disk() {
        let dir = std::path::PathBuf::from("C:/tmp/cfg/shadow");
        let path = desktop_conversations_fallback(Some(dir)).expect("有目录 ⇒ 有兜底文件");
        assert!(
            path.ends_with("shadow/conversations.json")
                || path.ends_with("shadow\\conversations.json"),
            "兜底必须是文件路径，实际是 {path}"
        );
        assert!(!path.contains(":memory:"));
    }

    #[test]
    fn conversations_fallback_is_none_without_a_config_dir() {
        // 没有目录 ⇒ None（大脑会把「纯内存 + 历史会丢」打进 error 日志），
        // ⚠️ 不是编一个相对路径 —— 相对路径会落到不可预期的 cwd。
        assert!(desktop_conversations_fallback(None).is_none());
    }

    /// 前缀挂载：内层 `/api/memory` 对外是 `/hippocampus/api/memory`。
    ///
    /// 这里用桩 router 而不是真的海马体状态 —— Lance 初始化太重，而且
    /// 要测的是**挂载形状**（前缀 + 剥前缀），不是海马体自己的契约。
    /// 内层路由表用桩替身，海马体的端点契约另由
    /// `shadow-desktop/src/lib/__tests__/hippocampusClient.test.ts` 锁。
    #[tokio::test]
    async fn nests_inner_router_under_hippocampus_prefix() {
        let inner = Router::new().route("/api/memory", get(|| async { "ok" }));
        let app = Router::new().nest(HIPPOCAMPUS_PREFIX, inner);

        let hit = app
            .clone()
            .oneshot(
                axum::http::Request::builder()
                    .uri("/hippocampus/api/memory")
                    .body(axum::body::Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(
            hit.status(),
            200,
            "/hippocampus/api/memory must reach the inner router"
        );

        // 不带前缀应该落不到内层（axum 的 fallback = 404）。
        let miss = app
            .oneshot(
                axum::http::Request::builder()
                    .uri("/api/memory")
                    .body(axum::body::Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(
            miss.status(),
            404,
            "the inner router must not be reachable without the prefix"
        );
    }

    /// ⚠️ **端口是 0**（2026-12-10 随机端口那一刀）—— 桌面脑面绑
    /// `127.0.0.1:0` ⇒ ⇒ **端口由系统当场分配** ⇒ ⇒ 每一次启动拿到的口
    /// 都**不一样** ⇒ ⇒ 那个口上坐的**只可能是我们自己**。
    ///
    /// ⚠️ **为什么必须是 0 而不是「挑一个别的固定口」**：本机实测 60080 上
    /// 坐着一台**真的脑面** ⇒ ⇒ 写死 60080 就是**正面撞车** ⇒ ⇒ 换成一个
    /// 别的固定口也只是把撞车概率推后 ⇒ ⇒ **系统分配**才是唯一没有「猜」的
    /// 做法（那个口上坐的只可能是我们自己）。
    ///
    /// ⚠️ **暴露面不变**：仍然是**回环**（局域网那条腿已于 2026-12-04
    /// 整条删除 ⇒ 暴露面闸 `check-bind-exposure.mjs` 钉的就是这一格）。
    #[test]
    fn the_brain_face_binds_an_ephemeral_loopback_port() {
        assert_eq!(
            BIND_ADDR.port(),
            0,
            "the brain face must bind port 0 — the OS assigns a free port, so we never collide with another brain face on the machine"
        );
        assert!(
            BIND_ADDR.ip().is_loopback(),
            "the brain face must stay on loopback"
        );
    }

    /// ⚠️ **夹具端口覆盖**这一格（2026-12-10 随机端口那一刀）——
    ///   ⇒ ⇒ 桌面 e2e 夹具需要一个**已知**的口 ⇒ ⇒ 但产品路径**永远随机**
    ///   ⇒ ⇒ ⇒ 覆盖**不许**变成「另一个写死的口」。
    #[test]
    fn the_fixture_port_override_is_explicit_and_never_a_hardcoded_port() {
        // ⚠️ **没有覆盖 ⇒ ⇒ 端口 0**（系统当场分配）
        assert_eq!(bind_addr_for_port_override(None).port(), 0);
        assert_eq!(bind_addr_for_port_override(Some("")).port(), 0);
        assert_eq!(bind_addr_for_port_override(Some("   ")).port(), 0);

        // ⚠️ **夹具钉住 ⇒ ⇒ 就是那个口**
        assert_eq!(bind_addr_for_port_override(Some("54321")).port(), 54321);
        assert_eq!(
            bind_addr_for_port_override(Some(" 54321 ")).port(),
            54321,
        );

        // ⚠️ **非法值 ⇒ ⇒ 落回随机**（不是落回某个写死的口）
        assert_eq!(bind_addr_for_port_override(Some("not-a-port")).port(), 0);
        assert_eq!(bind_addr_for_port_override(Some("70000")).port(), 0);

        // ⚠️ **0 ＝ 显式地说「还是随机」**
        assert_eq!(bind_addr_for_port_override(Some("0")).port(), 0);

        // ⚠️ **覆盖**不许**改主机** ⇒ ⇒ 暴露面（回环）不变
        assert!(bind_addr_for_port_override(Some("54321")).ip().is_loopback());
    }

    /// **宿主注入给海马体的那一格**：地址必须是**脑面根上的 neuron 面**
    /// （带 `/v1`）。
    ///
    /// ⚠️ 这条钉的是「桌面端把脑面**地址**交给海马体」这个**事实**：
    /// ⇒ ⇒ 少了它，进程内那份海马体的本地推理就落到别处去了
    /// ⇒ ⇒ 「本地推理只由大脑中的 neuron 提供」这条在桌面端落不了地。
    ///
    /// ⚠️⚠️ **这里只钉地址，不钉钥匙** —— 钥匙**不再**由桌面端经进程环境递
    /// ⇒ ⇒ 改由**大脑自己那把 admin token** 出（大脑手里本来就是同一把）
    /// ⇒ ⇒ 秘密只活在**进程堆里**（同用户进程 / 子进程 / 崩溃转储都读不到）。
    #[test]
    fn the_hippocampus_endpoint_is_the_brain_face() {
        // ⚠️ **地址必须跟着实际端口走** ⇒ ⇒ 端口是系统分配的 ⇒ ⇒ 这里用
        //    一个**具体的**实际端口来钉形状（钉的是「根 + /v1」这件事）。
        let bound: SocketAddr = "127.0.0.1:54321".parse().unwrap();
        assert_eq!(
            brain_face_base_for(bound), "http://127.0.0.1:54321/v1",
            "the brain face serves neuron's OpenAI surface at the face root + /v1"
        );
    }

    /// ⚠️⚠️ **钥匙不许进进程环境**（2026-11-09 实测后改的形状的反向钉桩）——
    /// ⇒ ⇒ 「桌面端把 admin token 塞进 env」那条通道**必须**已经消失
    /// ⇒ ⇒ 否则明文密钥落盘闸（`check-secret-plaintext.mjs`）会红。
    ///
    /// ⚠️ **为什么用源码扫描而不是读进程环境**：测试进程自己的 env 未必有那
    /// 两个变量（没人 set 过）⇒ ⇒ 读 env 只能证明「此刻没设」，**证不了**
    /// 「代码里不会再设」⇒ ⇒ 判据必须落在**源码形状**上。
    #[test]
    fn the_desktop_does_not_put_the_brain_key_in_the_process_environment() {
        let src = include_str!("encephalon_http.rs");
        // ⚠️⚠️ **只扫 `mod tests` 之前那段** —— 否则这条测试**自己**会被扫到
        // ⇒ ⇒ 它的判据文本（`set_var` ＋ 那个变量名）**恰好**长得像违规
        // ⇒ ⇒ ⇒ **自指陷阱** ⇒ ⇒ 测试永远红 ⇒ ⇒ 等于没有这条钉桩。
        let product = src.split_once("mod tests {").map(|(head, _)| head).unwrap_or(src);
        for line in product.lines() {
            let t = line.trim();
            if t.starts_with("//") {
                continue;
            }
            assert!(
                !(t.contains("set_var") && t.contains("HIPPOCAMPUS_BRAIN")),
                "桌面端不许把脑面钥匙写进进程环境（{t}）—— 那条通道会把凭据摊给同用户进程 / 子进程 / 崩溃转储 / 日志采集"
            );
        }
    }

    /// ⚠️⚠️ **海马体的脑面地址必须来自「真在监听的那个 listener」**
    /// （2026-11-09 真机取证 + 用户拍板「大脑延迟放行」）。
    ///
    /// ⇒ ⇒ **为什么**：大脑 boot 期就把脑面**地址**递给了海马体 ⇒ ⇒ 海马体
    ///    的本地推理/嵌入请求打的就是那个地址 ⇒ ⇒ 若那地址是**猜的**
    ///    （一个固定端口）⇒ ⇒ boot 到 bind 之间那段时间里它上头坐的
    ///    **可能是陌生进程** ⇒ ⇒ 记忆与推理落进**陌生的大脑** ⇒ ⇒
    ///    **界面上看不出任何异常**（失败长得像成功）。
    /// ⇒ ⇒ 现在地址取自**我们自己占住的 listener** ⇒ ⇒ 那个地址上坐的
    ///    **只可能是我们自己**。
    ///
    /// ⚠️ **孪生**：换一个端口 ⇒ ⇒ 地址**必须跟着换** ⇒ ⇒ 若它仍然写死
    ///    一个常量端口 ⇒ ⇒ 这条钉桩要红（否则「按 listener 算」是假的）。
    #[test]
    fn the_brain_face_base_follows_the_bound_listener() {
        assert_eq!(
            brain_face_base_for(BIND_ADDR),
            "http://127.0.0.1:0/v1",
            "brain_face_base_for must format whatever address it is handed"
        );
        // ⚠️ **孪生**：端口换了 ⇒ ⇒ 地址必须跟着换（不是写死常量）。
        let other: SocketAddr = "127.0.0.1:61999".parse().unwrap();
        assert_eq!(
            brain_face_base_for(other),
            "http://127.0.0.1:61999/v1",
            "the brain face base must follow the listener we actually own, not a constant"
        );
    }

    /// ⚠️⚠️ **顺序钉桩：bind 必须先于 build_face**（2026-11-09）。
    ///
    /// ⇒ ⇒ 这是那一刀的**全部** ⇒ ⇒ 顺序反了 ⇒ ⇒ 海马体拿到的地址
    ///    上坐的**可能不是我们** ⇒ ⇒ 记忆打进陌生的大脑。
    ///
    /// ⚠️ **为什么用源码扫描**：这一格是**时序**，运行期看不到（海马体
    ///    只在第一次请求时才用那个地址）⇒ ⇒ 判据必须落在源码形状上。
    /// ⇒ ⇒ **孪生**：顺序反了的那份源码 ⇒ ⇒ 判据必须**红**（否则这条
    ///    钉桩恒绿 ⇒ ⇒ 等于没有）。
    #[test]
    fn the_brain_face_is_bound_before_the_encephalon_is_built() {
        let src = include_str!("encephalon_http.rs");
        let product = src.split_once("mod tests {").map(|(head, _)| head).unwrap_or(src);
        let bind_at = product.find("bind_until_owned(").expect("the bind call must exist");
        let build_at = product.find("build_face(").expect("the build call must exist");
        assert!(
            bind_at < build_at,
            "bind must come before build_face: the encephalon hands the hippocampus the brain address at boot, so the port must already be ours — otherwise the hippocampus may talk to a stranger's brain"
        );
    }

    /// ⚠️ **反向孪生**：顺序反了的那份源码 ⇒ ⇒ 判据**必须红**。
    ///
    /// ⇒ ⇒ 否则上面那条钉桩可能恒绿（判据没咬住）⇒ ⇒ 等于没有判据。
    #[test]
    fn the_order_judgement_rejects_a_reversed_source() {
        let reversed = "let f = build_face(x); let l = bind_until_owned(y);";
        let bind_at = reversed.find("bind_until_owned(").unwrap();
        let build_at = reversed.find("build_face(").unwrap();
        assert!(
            bind_at > build_at,
            "the twin source really is reversed — otherwise the twin proves nothing"
        );
        assert!(
            !(bind_at < build_at),
            "a reversed source must not satisfy the ordering judgement"
        );
    }
    /// 叶区清单不能变少 —— 少一个就少一条链路上能到达的能力
    /// （temporal = 对话 / 意图，prefrontal = 任务，parietal = 编排）。
    ///
    /// ⚠️ **判据换成「注册表里真的有」**（2026-11-03）—— 以前断言的是一个
    /// **硬编码名单**，而那份名单只说明「我们打算支持谁」；真正决定叶区能不能
    /// 被打到的是**注册表里有没有它** ⇒ ⇒ 断言必须对着真相源。
    #[test]
    fn native_lobes_cover_the_chain() {
        let lobes = encephalon::lobes::NativeLobeRegistry::with_temporal();
        let names: Vec<String> = lobes.all_manifests().into_iter().map(|m| m.name).collect();
        for expected in ["temporal", "prefrontal", "parietal"] {
            assert!(
                names.iter().any(|n| n == expected),
                "lobe {expected} must be registered — otherwise that capability is unreachable"
            );
        }
    }

    /// ⚠️⚠️ **「neuron 在哪」的形状** —— **面根**，**不带** `/v1`。
    ///
    /// ⚠️ **为什么钉这一格**：大脑那个旋钮的读法是「根 ＋ 路径」
    /// ⇒ ⇒ 塞 `…/v1` 会拼出 `…/v1/v1/info` ⇒ ⇒ 那一发**问不到**
    /// ⇒ ⇒ 而「问不到」在桌面端的表现是**模型目录永远空**
    /// ⇒ ⇒ **失败长得像成功**。
    #[test]
    fn the_neuron_url_is_the_face_root_without_the_v1_suffix() {
        let addr: SocketAddr = "127.0.0.1:54321".parse().unwrap();
        assert_eq!(
            neuron_url_for_bound(addr),
            "http://127.0.0.1:54321",
            "the brain knob wants the face root — it appends /v1/info and /v1/chat/completions itself"
        );
        assert!(
            !neuron_url_for_bound(addr).ends_with("/v1"),
            "a base that already carries /v1 would make the brain ask for /v1/v1/info"
        );
    }

    /// ⚠️⚠️ **旋钮名必须是**大脑**当前的**那个** —— 不是旧拼法。
    ///
    /// ⚠️ 大脑读的是 `ENCEPHALON_NEURON_URL`（旧拼法 `CORTEX_NEURON_URL`
    /// 只是过渡层，命中会打一条弃用警告）⇒ ⇒ 宿主必须写当前那个。
    #[test]
    fn the_neuron_url_knob_is_the_current_spelling() {
        assert_eq!(NEURON_URL_ENV, "ENCEPHALON_NEURON_URL");
    }

    /// ⚠️⚠️⚠️ **顺序钉桩：告诉大脑必须在「绑上之后、开机之前」**。
    ///
    /// ⇒ ⇒ 早于 bind ⇒ ⇒ 大脑拿到的是**请求**的地址（端口 0）⇒ ⇒ 问不到；
    /// ⇒ ⇒ 晚于 build_face ⇒ ⇒ 大脑 boot 期建叶区注册表时读到的还是**旧值**
    /// ⇒ ⇒ 叶区的兜底端点指着**没人听的旧口** ⇒ ⇒ 「失败长得像成功」。
    #[test]
    fn the_neuron_url_is_published_after_bind_and_before_boot() {
        let src = include_str!("encephalon_http.rs");
        let product = src.split_once("mod tests {").map(|(head, _)| head).unwrap_or(src);
        let bind_at = product.find("bind_until_owned(").expect("the bind call must exist");
        // ⚠️ 找的是**调用**（`publish_neuron_url(bound_addr)`）——
        // ⇒ ⇒ 函数**定义**在文件更靠前 ⇒ ⇒ 找定义会把顺序判反。
        let publish_at = product
            .find("publish_neuron_url(bound_addr)")
            .expect("the publish call must exist");
        let build_at = product.find("build_face(").expect("the build call must exist");
        assert!(
            bind_at < publish_at,
            "the brain may only be told the port after the port is actually ours"
        );
        assert!(
            publish_at < build_at,
            "the brain must be told the port before it boots — its lobe registry reads it at boot time"
        );
    }
}
