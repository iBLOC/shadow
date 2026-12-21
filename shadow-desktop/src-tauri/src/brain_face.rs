//! 脑面的状态 —— 起来了吗？**实际**在哪个口上？
//!
//! ## 端口是**随机的**（2026-12-10）
//!
//! 桌面脑面绑的是 `127.0.0.1:0` ⇒ ⇒ **端口由系统当场分配** ⇒ ⇒
//! 每一次启动拿到的口都**不一样** ⇒ ⇒ 于是：
//!
//! * **本机 60080 上坐着的那个服务与桌面端不再抢口** —— 本机实测：
//!   60080 上是一台**真的脑面**（`live_tool_card_server.exe`）⇒ ⇒
//!   写死 60080 的桌面端与它**正面撞车** ⇒ ⇒ 随机化是**必需**的，
//!   不是「更优雅」而已。
//! * 「60080 是不是我的大脑」这个问题**不再成立** ⇒ ⇒ 前端拿到的
//!   地址来自**本进程自己占住的 listener**（`listener.local_addr()`）
//!   ⇒ ⇒ 那个口上坐的**只可能是我们自己**。
//! * 端口是**系统分配的** ⇒ ⇒ 每次启动都不一样 ⇒ ⇒ 「上次那个口还在吗」
//!   这个问题**也不再成立**。
//!
//! ## 为什么这件事必须能被界面看见
//!
//! 前端**只**认 Rust 侧交过来的**实际**地址（`get_brain_face_status`
//! 的 `addr`）⇒ ⇒ 桌面端自己的脑面起不来时，前端**不会**
//! 说「连不上自己的大脑」⇒ ⇒ 它**照常连上去**⇒ ⇒ 而那个端口上是谁，
//! 桌面端不控制 ⇒ ⇒ 可能是一台**别的**大脑（独立大脑服务器 / 上一轮
//! 留下的残留进程）⇒ ⇒ 用户的对话跑进了**陌生的大脑**（身份、记忆、
//! 叶区全不是他的）⇒ ⇒ 而且**失败长得像成功**：界面只显示大脑自己
//! 吐的那句错 ⇒ ⇒ 没人知道桌面端的大脑压根没上线。
//!
//! ⇒ ⇒ **端口随机化把这一格从「结构上防不住」变成「结构上不存在」**：
//! ⇒ ⇒ 前端连的地址**只可能**是本进程自己占住的那个 ⇒ ⇒ 那个口上
//! ⇒ ⇒ 坐的**只可能是我们自己** ⇒ ⇒ 「陌生的大脑」这一格**消失**。
//!
//! ## 这里只做两件事
//!
//! 1. **自愈**：端口被占 ⇒ 一直重试 ⇒ 占的人一走，桌面端立刻接管；
//! 2. **说真话**：状态可查 ⇒ 界面能说「现在连的不是这个 App 的大脑」。
//!
//! ⚠️ 「自己」是谁在管这件事：**只有桌面端进程内的那一面**才算「自己的」。
//! 端口上恰好有别人的大脑 ⇒ 那是**别人**的大脑 ⇒ `owned = false`。

use std::net::SocketAddr;
use std::sync::{Arc, OnceLock, RwLock};
use std::time::Duration;

use serde::Serialize;
use tokio::net::TcpListener;

/// 状态值 —— 与前端 `src/lib/brainFace.ts` 一一对应。
pub const STATE_STARTING: &str = "starting";
/// **端口已经占住，但那张面还没开始服务**（2026-12-20 真机实测那一刀）。
///
/// ⚠️ **为什么多这一态**：以前「bind 成功」就直接写成 `listening`
/// ⇒ ⇒ 前端一看 `listening` 就以为脑面在线 ⇒ ⇒ 其实那一刻
/// `axum::serve` **还没跑** ⇒ ⇒ 中间任何一次死（海马体打开 Lance 记忆库
/// 3 秒连不上就 panic）⇒ ⇒ 口被释放 ⇒ ⇒ 前端探活拿到 "Failed to
/// fetch" ⇒ ⇒ 界面永远停在「正在启动大脑…」。
pub const STATE_BOUND: &str = "bound";
pub const STATE_LISTENING: &str = "listening";
/// 端口被别人占着（Windows 上是 os error **10048**）。
pub const STATE_CONFLICT: &str = "conflict";
/// 别的失败（不是「端口被占」）。
pub const STATE_FAILED: &str = "failed";

/// **进程级真源** —— 脑面**本次实际**绑到的地址。
///
/// ⚠️ **为什么需要它**（2026-12-10 随机端口那一刀）：端口改成**系统分配**
/// ⇒ ⇒ 「脑面在哪」**不再是编译期常量** ⇒ ⇒ 桌面端**自己**要调脑面
/// （`provider_manager::brain_base()` 等二十多处）就**必须**有一处
/// **运行时**真源 ⇒ ⇒ 否则那些调用点会继续打某个**写死的口**
/// ⇒ ⇒ 那个口上坐的可能是**别人的**大脑 ⇒ ⇒ 「失败长得像成功」。
///
/// ⚠️ **进程级、每次启动写一次** ⇒ ⇒ 读它不花成本 ⇒ ⇒ 临界区里
/// 没有 await（和 `BrainFaceStatus` 一样用 `std::sync::RwLock`）。
/// **运行时真源**的可实例化存储 —— 进程里有一份（`RUNTIME_ADDR`），
/// 单测里可以自己造一份 ⇒ ⇒ 判据不必依赖「全局那一份被谁写过」。
#[derive(Default)]
pub struct RuntimeAddr {
    inner: RwLock<Option<SocketAddr>>,
}

impl RuntimeAddr {
    /// 写下脑面**本次实际**绑到的地址 —— **只由绑定成功的那条路调用**。
    pub fn set(&self, addr: SocketAddr) {
        *self.inner.write().unwrap_or_else(|e| e.into_inner()) = Some(addr);
    }

    /// 脑面**此刻**实际在哪个地址 —— **还没绑上 ⇒ `None`**。
    ///
    /// ⚠️ **`None` 是一句真话**（「这张面还没起来」）⇒ ⇒ 调用点必须**如实
    /// 失败**，不许拿一个**猜的**地址顶上去（那正是 2026-11-02 那次事故的形状）。
    pub fn get(&self) -> Option<SocketAddr> {
        *self.inner.read().unwrap_or_else(|e| e.into_inner())
    }

    /// 脑面地址（`http://127.0.0.1:<实际端口>`）—— **还没绑上 ⇒ `None`**。
    pub fn base_url(&self) -> Option<String> {
        self.get().map(|a| format!("http://{a}"))
    }
}

/// 进程里那**一份**运行时真源（桌面端自己的）。
static RUNTIME_ADDR: OnceLock<RuntimeAddr> = OnceLock::new();

/// 进程级那一份真源。
fn runtime_store() -> &'static RuntimeAddr {
    RUNTIME_ADDR.get_or_init(RuntimeAddr::default)
}

/// 写下脑面**本次实际**绑到的地址 —— **只由绑定成功的那条路调用**。
pub fn set_runtime_addr(addr: SocketAddr) {
    runtime_store().set(addr);
}

/// 脑面**此刻**实际在哪个地址 —— **还没绑上 ⇒ `None`**。
pub fn runtime_addr() -> Option<SocketAddr> {
    runtime_store().get()
}

/// 脑面地址（`http://127.0.0.1:<实际端口>`）—— **还没绑上 ⇒ `None`**。
pub fn runtime_base_url() -> Option<String> {
    runtime_store().base_url()
}

/// 脑面此刻的状态 —— 给界面看的。
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BrainFaceStatus {
    /// `starting` / `listening` / `conflict` / `failed`
    pub state: String,
    /// 脑面地址 —— **本次实际绑到的那个**（端口是**系统分配**的
    /// ⇒ ⇒ 每次启动都不一样 ⇒ ⇒ 界面与客户端都靠它）。
    ///
    /// ⚠️ **还没绑上时**它是**请求**的地址（`127.0.0.1:0`）⇒ ⇒ 那个
    /// 端口号**不是**一个能连的地址 ⇒ ⇒ 前端看见 `state != listening`
    /// 就**不许**拿它去连。
    pub addr: String,
    /// 出错时的**真实原因**（系统错误原文）—— 不许换成别的理由。
    pub error: Option<String>,
    /// 桌面端**自己**的面是否在线。
    ///
    /// `false` ⇒ 前端此刻连的那个地址 **不是**这个 App 的大脑。
    pub owned: bool,
    /// **降级说明** —— 大脑**起来了**，但**长期记忆这次不可用**（2026-12-20）。
    ///
    /// ⚠️ **为什么要有这一格**：海马体连不上存储根 ⇒ ⇒ 上游 3 秒预算一到
    ///     就 panic ⇒ ⇒ 整张面起不来 ⇒ ⇒ 桌面端只能**降级重建**（换一根
    ///     空的临时根）⇒ ⇒ 大脑能用了，但**这次的新记忆落在临时根里**
    ///     ⇒ ⇒ 界面**必须说这件事**（否则「记忆空着」长得像「用户没有
    ///     记忆」⇒ ⇒ 失败长得像成功）。
    pub degraded: Option<String>,
}

/// 脑面状态的可共享句柄 —— 启动路径写，界面读。
///
/// ⚠️ 用 `std::sync::RwLock`（不是 tokio 的）⇒ ⇒ 临界区里没有 await
/// ⇒ ⇒ 既不会「持有异步锁跨 await」，测试也不需要执行器。
#[derive(Clone)]
pub struct BrainFaceHandle {
    inner: Arc<RwLock<BrainFaceStatus>>,
}

impl BrainFaceHandle {
    /// 新建一个「还没起来」的状态。
    pub fn new(addr: impl Into<String>) -> Self {
        Self {
            inner: Arc::new(RwLock::new(BrainFaceStatus {
                state: STATE_STARTING.to_string(),
                addr: addr.into(),
                error: None,
                owned: false,
                degraded: None,
            })),
        }
    }

    /// 当前状态（界面读这个）。
    pub fn status(&self) -> BrainFaceStatus {
        self.inner.read().unwrap_or_else(|e| e.into_inner()).clone()
    }

    /// 写状态 —— **一处实现**，启动路径与测试共用。
    ///
    /// ⚠️ `owned` 不是独立字段而是**由状态推出来的** ⇒ ⇒ 不存在
    /// 「状态说 listening、owned 却是 false」这种自相矛盾。
    pub fn set(&self, state: &str, error: Option<String>) {
        let mut guard = self.inner.write().unwrap_or_else(|e| e.into_inner());
        guard.state = state.to_string();
        guard.error = error;
        // ⚠️ **降级说明只属于「已经起来了」那一格** ⇒ ⇒ 别的状态一律清掉
        //     （不许留着上一轮的理由）。
        guard.degraded = None;
        guard.owned = state == STATE_LISTENING;
    }

    /// **绑定成功** ⇒ ⇒ 把**实际**地址写进状态 ⇒ ⇒ 界面拿到的端口
    /// 就是**这个 listener** 占住的那个（不是猜的、不是常量）。
    ///
    /// ⚠️ **为什么单独一个方法**：`set(STATE_LISTENING, None)` 只改状态
    /// ⇒ ⇒ `addr` 还会停在**请求**的地址（`127.0.0.1:0`）⇒ ⇒ 前端
    /// 拿它去连 ⇒ ⇒ 连的是**没人听的 0 号口** ⇒ ⇒ 界面说「连不上」而
    /// 真因是「地址没更新」⇒ ⇒ **失败长得像成功**。
    pub fn set_bound(&self, addr: SocketAddr) {
        let mut guard = self.inner.write().unwrap_or_else(|e| e.into_inner());
        // ⚠️ **「占住口」不等于「在服务」**（2026-12-20 真机实测那一刀）
        // ⇒ ⇒ 这一格只写 `bound` ⇒ ⇒ 真正开始服务时（`mark_serving`）
        // 才写 `listening` ⇒ ⇒ 中间死了 ⇒ ⇒ 状态说的是真话。
        guard.state = STATE_BOUND.to_string();
        guard.addr = addr.to_string();
        guard.error = None;
        guard.degraded = None;
        guard.owned = false;
    }

    /// **真的开始服务了** —— 只有这一刻才写 `listening`。
    ///
    /// ⚠️ 「占住口」与「在服务」是两件事 ⇒ ⇒ 前端探活失败时
    /// ⇒ ⇒ 说得清是「还在来」还是「已经死了」。
    pub fn mark_serving(&self, addr: SocketAddr) {
        let mut guard = self.inner.write().unwrap_or_else(|e| e.into_inner());
        guard.state = STATE_LISTENING.to_string();
        guard.addr = addr.to_string();
        guard.error = None;
        guard.degraded = None;
        guard.owned = true;
    }

    /// **起来了，但少了一块** —— 长期记忆这次不可用（2026-12-20 真机实测那一刀）。
    ///
    /// ⚠️ **为什么这一格要单独一个方法**：「起来了」与「什么都能用」**不是
    ///     一件事** ⇒ ⇒ 降级时**不许**说 `failed`（大脑确实在服务）⇒ ⇒
    ///     也不许说「一切正常」（记忆是空的）⇒ ⇒ 于是有这一格：**在线 ＋
    ///     带降级说明** ⇒ ⇒ 界面照原话显示 ⇒ ⇒ 说真话。
    pub fn mark_serving_degraded(&self, addr: SocketAddr, reason: impl Into<String>) {
        let mut guard = self.inner.write().unwrap_or_else(|e| e.into_inner());
        guard.state = STATE_LISTENING.to_string();
        guard.addr = addr.to_string();
        // ⚠️ `error` **不写** —— 这一格不是「失败」⇒ ⇒ 不许让「失败出口」
        //     把它当成起不来（那会把一个能用的脑面说成死的）。
        guard.error = None;
        guard.degraded = Some(reason.into());
        guard.owned = true;
    }
}

/// 一次 bind 失败 ⇒ 这是「端口被占」还是「别的错」？
///
/// ⚠️ Windows 上「地址已被占用」是 os error **10048**
/// （`WSAEADDRINUSE`）⇒ ⇒ `ErrorKind::AddrInUse` 在老工具链上不
/// 一定认得 ⇒ ⇒ 两个都判（`raw_os_error` 是跨工具链都稳的那一半）。
pub fn classify_bind_error(e: &std::io::Error) -> &'static str {
    const WIN_ADDR_IN_USE: i32 = 10048;
    if e.kind() == std::io::ErrorKind::AddrInUse || e.raw_os_error() == Some(WIN_ADDR_IN_USE) {
        STATE_CONFLICT
    } else {
        STATE_FAILED
    }
}

/// 绑上面 —— 一直重试，直到**这个 App 自己的**脑面拿到这个端口。
///
/// ⚠️ 以前这里是「绑不上就 warn 一句然后放弃」⇒ ⇒ 桌面端的大脑就此
/// 缺席 ⇒ ⇒ 而前端**照常**连那个口 ⇒ ⇒ 连上的是**占着这个端口的
/// 别人**（独立大脑服务器 / 上一轮留下的残留进程）⇒ ⇒ 用户的对话跑进
/// **陌生的大脑**（身份、记忆、叶区全不是他的）⇒ ⇒ 界面上只剩大脑
/// 自己吐的那句错（「Failed to get models: error sending request for url
/// (http://127.0.0.1:56334/v1/models)」）⇒ ⇒ **失败长得像成功**。
///
/// ⇒ 现在：绑不上 ⇒ 记下真实原因（状态可查 ⇒ 界面能说真话）⇒ ⇒
/// **继续重试** ⇒ 占的人一走就接管。（这是后台任务 ⇒ 桌面端照常起来、
/// 设置页照常用。）
///
/// ⚠️ 它住在**状态模块**里（不是 HTTP 面那个文件里）⇒ ⇒ 一处实现、
/// 一处可测 —— 测试不必链接整个桌面端（那个 exe 的链接要 6GB 内存）。
pub async fn bind_until_owned(
    face: &BrainFaceHandle,
    addr: SocketAddr,
    retry: Duration,
) -> TcpListener {
    let mut reported = false;
    loop {
        match TcpListener::bind(addr).await {
            Ok(listener) => {
                // ⚠️ **地址取自**这个 listener **自己** ⇒ ⇒ 那个地址上坐的
                // **只可能是我们自己** ⇒ ⇒ 界面与自调用都用它。
                let bound = listener.local_addr().unwrap_or(addr);
                face.set_bound(bound);
                set_runtime_addr(bound);
                if reported {
                    tracing::info!(
                        "encephalon http: {addr} is free now — this app owns the encephalon \
                         face again."
                    );
                }
                return listener;
            }
            Err(e) => {
                let state = classify_bind_error(&e);
                face.set(state, Some(e.to_string()));
                if !reported {
                    tracing::error!(
                        "encephalon http: bind {addr} failed ({e}); the frontend will NOT be \
                         talking to this app's brain — retrying every {:?} until the port is free.",
                        retry
                    );
                    reported = true;
                }
                tokio::time::sleep(retry).await;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_fresh_handle_is_starting_and_not_owned() {
        let handle = BrainFaceHandle::new("127.0.0.1:0");
        let status = handle.status();
        assert_eq!(status.state, STATE_STARTING);
        assert_eq!(status.addr, "127.0.0.1:0");
        assert!(!status.owned);
        assert!(status.error.is_none());
    }

    #[test]
    fn listening_means_owned_and_a_conflict_means_not() {
        let handle = BrainFaceHandle::new("127.0.0.1:0");
        handle.set(STATE_LISTENING, None);
        let status = handle.status();
        assert_eq!(status.state, STATE_LISTENING);
        assert!(status.owned);
        assert!(status.error.is_none());

        handle.set(STATE_CONFLICT, Some("boom".into()));
        let status = handle.status();
        assert_eq!(status.state, STATE_CONFLICT);
        assert!(!status.owned, "别人的大脑 ⇒ 不是自己的大脑");
        assert_eq!(status.error.as_deref(), Some("boom"), "真实原因不许丢");
    }

    /// 用**真的**第二个 bind 去量这台机器上的错误形状。
    ///
    /// ⚠️ 为什么不能只测构造出来的 `Error`：2026-11-02 那次事故里的
    /// 真实错误是「通常每个套接字地址(协议/网络地址/端口)只允许使用一次。
    /// (os error 10048)」⇒ ⇒ 它到底落在 `ErrorKind::AddrInUse` 还是别的
    /// 变体上 ⇒ 是**操作系统 + 工具链**说了算 ⇒ ⇒ 不量就不知道分类判对了没有。
    #[tokio::test]
    async fn a_second_bind_to_a_taken_port_is_a_conflict() {
        let first = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = first.local_addr().unwrap();
        let second = tokio::net::TcpListener::bind(addr).await;
        let err = second.expect_err("binding a port twice must fail");
        assert_eq!(
            classify_bind_error(&err),
            STATE_CONFLICT,
            "os error shape: kind={:?} raw={:?} msg={err}",
            err.kind(),
            err.raw_os_error()
        );
    }

    /// 自愈：占着的时候状态是 **conflict**，占的人一走就**接管**。
    ///
    /// ⚠️ 这条就是 2026-11-02 那次事故的形状（端口被一台独立大脑服务器
    /// 占着 ⇒ 桌面端的大脑缺席 ⇒ 用户跟陌生的大脑说话）⇒ ⇒ 这里把它
    /// **做成一条会自己好的路径**，而不是一次性的失败。
    #[tokio::test]
    async fn the_face_takes_the_port_as_soon_as_it_is_free() {
        let squatter = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = squatter.local_addr().unwrap();
        let face = BrainFaceHandle::new(addr.to_string());

        let handle = face.clone();
        let task = tokio::spawn(async move {
            crate::brain_face::bind_until_owned(&handle, addr, Duration::from_millis(50)).await
        });

        // 占着的时候：状态必须是 conflict、而且**不是自己的**大脑
        tokio::time::sleep(Duration::from_millis(300)).await;
        let s = face.status();
        assert_eq!(s.state, STATE_CONFLICT, "端口被占 ⇒ 必须说 conflict");
        assert!(!s.owned, "别人的大脑 ⇒ 不是自己的大脑");
        assert!(s.error.is_some(), "真实原因不许丢");

        // 占的人走了 ⇒ 桌面端接管
        drop(squatter);
        let listener = task.await.unwrap();
        assert_eq!(listener.local_addr().unwrap(), addr);
        let s = face.status();
        // ⚠️ **占住口 ≠ 在服务** ⇒ ⇒ 这一格是 `bound`，不是 `listening`
        assert_eq!(s.state, STATE_BOUND, "刚占住口 ⇒ 还没开始服务");
        assert!(!s.owned, "还没服务 ⇒ 不许自称上线");
        // ⇒ ⇒ 真的开始服务了才轮到 listening
        face.mark_serving(addr);
        let s = face.status();
        assert_eq!(s.state, STATE_LISTENING);
        assert!(s.owned, "开始服务了 ⇒ 自己的大脑上线");
    }

    /// ⚠️⚠️ **两次启动 ⇒ ⇒ 两个不同的口**（2026-12-10 随机端口那一刀）——
    ///   这条走的是**产品那条路**（`bind_until_owned` ＝ 桌面脑面真正用的
    ///   那个函数）⇒ ⇒ 所以读数不是「std 会这么分」的常识，而是**产品路径**
    ///   的读数 ⇒ ⇒ 「两次启动两个口」这件事**被钉住了**。
    #[tokio::test]
    async fn two_starts_bind_two_different_ports() {
        let face_a = BrainFaceHandle::new("127.0.0.1:0");
        let face_b = BrainFaceHandle::new("127.0.0.1:0");
        let want: std::net::SocketAddr = "127.0.0.1:0".parse().unwrap();

        let listener_a =
            bind_until_owned(&face_a, want, Duration::from_millis(50)).await;
        let listener_b =
            bind_until_owned(&face_b, want, Duration::from_millis(50)).await;

        let addr_a = listener_a.local_addr().unwrap();
        let addr_b = listener_b.local_addr().unwrap();

        assert_ne!(
            addr_a.port(),
            addr_b.port(),
            "两次启动必须拿到两个**不同**的口 —— 写死一个口 = 与本机那台真的脑面撞车"
        );
        assert!(
            addr_a.port() > 0 && addr_b.port() > 0,
            "端口 0 不算「拿到口」"
        );
        assert!(
            addr_a.ip().is_loopback() && addr_b.ip().is_loopback(),
            "仍然是回环（暴露面不变）"
        );

        // ⚠️ **状态里写的是实际那个口** ⇒ ⇒ 前端拿到的就是它
        assert_eq!(face_a.status().addr, addr_a.to_string());
        assert_eq!(face_b.status().addr, addr_b.to_string());

        // ⚠️⚠️ **2026-12-20 语义变更的连带订正** —— 这一格**以前是绿的**，
        //    本刀（新增 `STATE_BOUND`）之后**故意**是红的 ⇒ ⇒ 原因要说清：
        //    「占住口」≠「在服务」⇒ ⇒ bind 成功那一刻的状态是 `bound`、
        //    **不是**自己的大脑 ⇒ ⇒ 旧断言「bind 完就 owned」编码的正是
        //    **本刀要消灭的那个说谎行为**（bind 成功就写 `listening`／
        //    `owned=true` ⇒ 状态字段说谎 ⇒ 中间死了界面还显示在线）
        //    ⇒ ⇒ **不许把这条删掉**（那等于把新契约钉不住）
        //    ⇒ ⇒ 改成断言**新契约**，且**比旧断言更强**：
        //    先「`bound` 且**不** owned」，再「`mark_serving` 后
        //    `listening` 且 owned」。
        assert_eq!(
            face_a.status().state,
            STATE_BOUND,
            "刚占住口 ⇒ 还没开始服务 ⇒ 不许说 listening"
        );
        assert!(
            !face_a.status().owned,
            "还没服务 ⇒ 不许自称上线"
        );
        assert_eq!(
            face_b.status().state,
            STATE_BOUND,
            "刚占住口 ⇒ 还没开始服务 ⇒ 不许说 listening"
        );
        assert!(
            !face_b.status().owned,
            "还没服务 ⇒ 不许自称上线"
        );

        // ⇒ ⇒ 真的开始服务了 ⇒ ⇒ 才轮到 listening／owned（这一格本刀新增）
        face_a.mark_serving(addr_a);
        face_b.mark_serving(addr_b);
        assert_eq!(face_a.status().state, STATE_LISTENING);
        assert!(
            face_a.status().owned,
            "开始服务了 ⇒ 自己的大脑上线"
        );
        assert_eq!(face_b.status().state, STATE_LISTENING);
        assert!(
            face_b.status().owned,
            "开始服务了 ⇒ 自己的大脑上线"
        );

        // ⚠️ **那个口上坐的是我们自己**（不是「碰巧没人听的空口」）
        tokio::net::TcpStream::connect(addr_a)
            .await
            .expect("刚绑上的口必须连得上（那上面坐的是我们自己）");
    }

    /// ⚠️ **降级 ≠ 失败**（2026-12-20 真机实测那一刀）—— 大脑**起来了**
    /// （在线、是自己的），只是长期记忆这次不可用 ⇒ ⇒ 状态得说清这两件
    /// 事 ⇒ ⇒ 不许说 `failed`（那是骗人：脑面明明在服务）。
    #[test]
    fn a_degraded_face_is_online_and_says_why() {
        let handle = BrainFaceHandle::new("127.0.0.1:0");
        let addr: SocketAddr = "127.0.0.1:54321".parse().unwrap();
        handle.mark_serving_degraded(addr, "the memory store is unavailable");
        let status = handle.status();
        assert_eq!(status.state, STATE_LISTENING, "降级不是失败");
        assert!(status.owned, "降级时大脑仍然在线");
        assert!(status.error.is_none(), "降级不是错误 ⇒ 不许占 error 那一格");
        assert_eq!(
            status.degraded.as_deref(),
            Some("the memory store is unavailable"),
            "降级原因不许丢"
        );
    }

    #[test]
    fn addr_in_use_is_a_conflict_and_other_errors_are_not() {
        let conflict = std::io::Error::from(std::io::ErrorKind::AddrInUse);
        assert_eq!(classify_bind_error(&conflict), STATE_CONFLICT);

        // Windows 的 10048：即便 ErrorKind 没认出来，raw_os_error 也要认。
        let raw = std::io::Error::from_raw_os_error(10048);
        assert_eq!(classify_bind_error(&raw), STATE_CONFLICT);

        let other = std::io::Error::from(std::io::ErrorKind::PermissionDenied);
        assert_eq!(classify_bind_error(&other), STATE_FAILED);
    }
}
