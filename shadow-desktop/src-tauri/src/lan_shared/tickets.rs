//! **消费侧（B 侧）私有的两样东西** —— 对端地址簿 ＋ 从对端拿到的票据。
//!
//! ## 为什么桌面端还要存一份票据
//!
//! ⚠️ 大脑仓那个 `PairStore` 是 **A 侧（提供方）** 的 —— 里面是「我给了谁什么」。
//! ⚠️ 桌面端作为 **B 侧（使用方）** 时，手里那张票是**对端（A）发下来的**
//! ⇒ ⇒ 它**不归**大脑仓那一侧管 ⇒ ⇒ 本模块是 **B 侧私有的**，
//!    与 A 侧的授权表**不是同一份东西**、也**不是**它的镜像。
//!
//! ## 票据里的 `peer_device_id` 是 **A 的 id**（契约 §2.5／L218）
//!
//! ⚠️ 票据记的是 **A 自己的 device.id** —— B 侧记下来**仅供人读与核对**。
//! ⚠️ **签名的 `peer_device_id` 段取自发起方自己的请求头** `x-shadow-device-id`
//!    （契约 §3.5）⇒ ⇒ 两处**不是同一个东西**，别混。
//! ⇒ ⇒ 消费侧拿它当**寻址索引键**（找 A 的地址、找 A 发来的票）。

use std::path::PathBuf;

use encephalon::lan_shared::{Grants, NetworkScope};
use serde::{Deserialize, Serialize};

/// **对端地址簿**（mDNS 扫到的那几台）。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct PeerAddress {
    /// 对端 device.id。
    pub device_id: String,
    /// 对端实例名。
    pub name: Option<String>,
    /// 主机地址。
    pub host: String,
    /// **共享面**的端口（mDNS 自报的那个）。
    pub port: u16,
}

/// **从对端拿到的票据**（B 侧私有）。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ConsumerTicket {
    /// 配对 id（`p-0001`）。
    pub pair_id: String,
    /// **那把密钥**（64 位小写十六进制）—— ⚠️ 不进日志、不进 mDNS。
    pub pair_secret: String,
    /// **A 的** device.id（契约 §2.5／L218）。
    pub peer_device_id: String,
    /// A 的实例名（人读）。
    pub peer_instance_name: Option<String>,
    /// A 勾给我们的能力。
    pub grants: Grants,
    /// RFC3339 UTC。
    pub issued_at: String,
    /// RFC3339 UTC。
    pub expires_at: String,
    /// 绑定的网络条件。
    pub network_scope: NetworkScope,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct TicketsFile {
    #[serde(default)]
    tickets: Vec<ConsumerTicket>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct PeersFile {
    #[serde(default)]
    peers: Vec<PeerAddress>,
}

/// **消费侧那一格**（地址簿 ＋ 票据簿）。
pub struct ConsumerStore {
    root: PathBuf,
}

impl ConsumerStore {
    /// 从桌面端数据根建一个。
    pub fn from_data_root() -> Self {
        ConsumerStore {
            root: crate::data_root::resolve_all().root,
        }
    }

    /// 指定一个根（测试与隔离副本用）。
    pub fn with_root(root: PathBuf) -> Self {
        ConsumerStore { root }
    }

    /// 数据根（给命令层看路径用）。
    pub fn root(&self) -> &std::path::Path {
        &self.root
    }

    fn tickets_path(&self) -> PathBuf {
        self.root.join("lan-shared-consumer-tickets.json")
    }

    fn peers_path(&self) -> PathBuf {
        self.root.join("lan-shared-peers.json")
    }

    /// **记下一个对端的地址**（mDNS 扫到就记）。
    pub fn remember_peer(&self, peer: &PeerAddress) -> Result<(), String> {
        let mut file: PeersFile = read_json(&self.peers_path()).unwrap_or_default();
        file.peers.retain(|p| p.device_id != peer.device_id);
        file.peers.push(peer.clone());
        write_json(&self.peers_path(), &file)
    }

    /// **查某个对端的地址**（消费侧发请求前用）。
    pub fn peer_address(&self, device_id: &str) -> Option<PeerAddress> {
        let file: PeersFile = read_json(&self.peers_path()).unwrap_or_default();
        file.peers.into_iter().find(|p| p.device_id == device_id)
    }

    /// **存一张从对端拿到的票**。
    pub fn put_ticket(&self, ticket: ConsumerTicket) -> Result<(), String> {
        let mut file: TicketsFile = read_json(&self.tickets_path()).unwrap_or_default();
        file.tickets.retain(|t| t.pair_id != ticket.pair_id);
        file.tickets.push(ticket);
        write_json(&self.tickets_path(), &file)
    }

    /// **按 A 的 device.id 找票**（契约 §2.5：票里记的是 A 的 id）。
    pub fn ticket_for_peer(&self, peer_device_id: &str) -> Option<ConsumerTicket> {
        let file: TicketsFile = read_json(&self.tickets_path()).unwrap_or_default();
        file.tickets
            .into_iter()
            .find(|t| t.peer_device_id == peer_device_id)
    }

    /// **全部票**（界面看用）。
    pub fn tickets(&self) -> Vec<ConsumerTicket> {
        let file: TicketsFile = read_json(&self.tickets_path()).unwrap_or_default();
        file.tickets
    }
}

fn read_json<T: for<'de> Deserialize<'de>>(path: &std::path::Path) -> Option<T> {
    let raw = std::fs::read_to_string(path).ok()?;
    serde_json::from_str(&raw).ok()
}

fn write_json<T: Serialize>(path: &std::path::Path, value: &T) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("建目录失败: {e}"))?;
    }
    let raw = serde_json::to_string_pretty(value).map_err(|e| format!("序列化失败: {e}"))?;
    std::fs::write(path, raw).map_err(|e| format!("写文件失败: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp_store(tag: &str) -> ConsumerStore {
        let root = std::env::temp_dir().join(format!("shadow-consumer-tickets-{tag}"));
        let _ = std::fs::remove_dir_all(&root);
        ConsumerStore { root }
    }

    /// **地址簿记了就找得回来**。
    #[test]
    fn a_remembered_peer_is_found_again() {
        let store = tmp_store("peers");
        let peer = PeerAddress {
            device_id: "device-a".into(),
            name: Some("shadow-a".into()),
            host: "192.168.1.9".into(),
            port: 51234,
        };
        store.remember_peer(&peer).expect("写得下");
        assert_eq!(store.peer_address("device-a"), Some(peer));
        assert!(store.peer_address("device-b").is_none());
    }

    /// **票按 A 的 device.id 找**（契约 §2.5／L218 的那一格）。
    #[test]
    fn a_ticket_is_looked_up_by_the_providers_device_id() {
        let store = tmp_store("ticket");
        let ticket = ConsumerTicket {
            pair_id: "p-0001".into(),
            pair_secret: "a".repeat(64),
            peer_device_id: "device-a".into(),
            peer_instance_name: Some("shadow-a".into()),
            grants: Grants::none(),
            issued_at: "2026-12-14T00:00:00Z".into(),
            expires_at: "2027-01-13T00:00:00Z".into(),
            network_scope: NetworkScope {
                mode: "device+cidr+ssid".into(),
                cidr: Some("192.168.1.0/24".into()),
                ssid: Some("HomeWiFi".into()),
            },
        };
        store.put_ticket(ticket.clone()).expect("存得下");
        assert_eq!(store.ticket_for_peer("device-a"), Some(ticket));
        assert!(store.ticket_for_peer("device-b").is_none());
        let _ = std::fs::remove_dir_all(&store.root);
    }
}
