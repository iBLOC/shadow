//! 共享面（**独立的一张 LAN 面**）—— 起、停、状态、**自报**。
//!
//! ## 脑面不动；共享面另起监听
//!
//! 脑面（`crate::encephalon_http`）**只绑回环 ＋ 端口 0** —— 那一格一个字
//! 都不许动（判据 B1 钉着它）⇒ ⇒ 共享面**另起一个监听**、**另拿一个端口**
//! ⇒ ⇒ 两张面互不污染。
//!
//! ## 宽绑是**显式决定**
//!
//! 共享面是**宽绑**（`0.0.0.0` 语义）：bind-exposure: 共享面**故意**宽绑（局域网可达）——
//! 它是**独立的一张面**、**默认关**、且每个请求都过**白名单闸**（三维合取、
//! 缺维 fail-closed）⇒ ⇒ 宽绑这一格由**白名单**而不是由绑定地址兜底。
//!
//! ⚠️ 真正的绑定发生在**大脑仓**（`start_shared_face`）那一侧 ⇒ ⇒ 本文件
//! **没有**宽绑字面量（在代码里）⇒ ⇒ 仓内那道宽绑闸（`check-bind-exposure.mjs`）
//! 扫的是大脑仓那一处，不是这一处。

use std::net::SocketAddr;
use std::sync::RwLock;

use encephalon::lan_shared::{AuthTable, NetworkIdentityProvider, SharedFaceHandle};

/// 共享面的**实际**状态（给界面看）。
#[derive(Debug, Clone, Default)]
pub struct SharedFaceSnapshot {
    /// 共享面此刻在不在。
    pub running: bool,
    /// 共享面**实际**绑到的地址（端口是系统分配的 ⇒ 每次都不一样）。
    pub addr: Option<String>,
    /// 出错时的**真实原因**（不许换成别的理由）。
    pub error: Option<String>,
}

/// 进程里那**一份**共享面。
///
/// ⚠️ 默认是**空的** ⇒ ⇒ 默认没有共享面 ⇒ ⇒ 默认局域网里看不到这台机器。
pub struct SharedFaceManager {
    runtime: RwLock<Option<SharedFaceRuntime>>,
}

/// 共享面在跑时的那些东西。
struct SharedFaceRuntime {
    handle: SharedFaceHandle,
    addr: SocketAddr,
}

impl Default for SharedFaceManager {
    fn default() -> Self {
        Self::new()
    }
}

impl SharedFaceManager {
    /// 新建一个（**空的** ⇒ 没有共享面）。
    pub fn new() -> Self {
        Self {
            runtime: RwLock::new(None),
        }
    }

    /// 此刻的状态。
    pub fn snapshot(&self) -> SharedFaceSnapshot {
        match self.runtime.read() {
            Ok(guard) => match guard.as_ref() {
                Some(rt) => SharedFaceSnapshot {
                    running: true,
                    addr: Some(rt.addr.to_string()),
                    error: None,
                },
                None => SharedFaceSnapshot::default(),
            },
            Err(_poisoned) => SharedFaceSnapshot {
                running: false,
                addr: None,
                error: Some("共享面状态锁坏了（poisoned）".to_string()),
            },
        }
    }

    /// 共享面此刻在不在。
    pub fn is_running(&self) -> bool {
        self.snapshot().running
    }

    /// 起共享面（**端口 0 ⇒ 系统当场分配** ⇒ 不会撞上别人的面）。
    ///
    /// ⚠️ `enabled` ＝ 「用户显式开启了共享」这一个开关 ⇒ ⇒
    /// **自报（广播）只发生在它为真的时候** ⇒ ⇒ 默认关 ⇒ 启动时局域网里
    /// 看不到这台机器。
    pub async fn start(
        &self,
        enabled: bool,
        table: AuthTable,
        provider: std::sync::Arc<dyn NetworkIdentityProvider>,
        instance_name: &str,
    ) -> Result<SocketAddr, String> {
        // ⚠️ **必须用 `start_shared_face_with`（落盘版依赖）** —— `start_shared_face`
        //    走的是 `SharedFaceDeps::minimal` ⇒ ⇒ 配对状态在**内存**里 ⇒ ⇒
        //    界面批准了、对端轮询看不见 ⇒ ⇒ 端到端跑不起来。
        //    ⇒ ⇒ 这里注入的是 `bridge::shared_deps` ⇒ ⇒ **同一份 `PairStore`**。
        let deps = super::bridge::shared_deps(table, provider);
        let handle = encephalon::lan_shared::start_shared_face_with(deps)
            .await
            .map_err(|e| format!("共享面起不来: {e}"))?;
        // ⚠️ **地址取自真监听**（端口是系统分配的）⇒ ⇒ 界面拿到的是「实际那个」。
        let addr = handle.addr;

        // ⚠️ **自报只在「共享开着」时发生** —— 默认关 ⇒ 启动时不自报。
        if enabled {
            crate::mdns::advertise_brain_at(addr, instance_name)
                .await
                .map_err(|e| format!("共享面起来了但自报失败: {e}"))?;
        }

        if let Ok(mut guard) = self.runtime.write() {
            *guard = Some(SharedFaceRuntime { handle, addr });
        }
        Ok(addr)
    }

    /// 停共享面（**停掉自报** ＋ 放掉那个监听）。
    pub fn stop(&self) {
        // 顺序：**先撤自报**（别再被扫到）⇒ ⇒ 再放监听。
        crate::mdns::stop_brain_advertise();
        let taken = match self.runtime.write() {
            Ok(mut guard) => guard.take(),
            Err(poisoned) => poisoned.into_inner().take(),
        };
        if let Some(rt) = taken {
            // 放掉监听（大脑仓那侧提供的停法）。
            rt.handle.stop();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_fresh_manager_has_no_shared_face() {
        // ⚠️ 默认关 ⇒ 默认没有共享面。
        let m = SharedFaceManager::new();
        let s = m.snapshot();
        assert!(!s.running);
        assert!(s.addr.is_none());
        assert!(s.error.is_none());
    }
}
