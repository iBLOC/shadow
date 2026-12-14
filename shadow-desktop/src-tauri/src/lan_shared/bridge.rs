//! 桌面端 ↔ 大脑仓（`encephalon::lan_shared`）的**唯一接缝**。
//!
//! # 为什么有这一层
//!
//! ⚠️ 契约 §6.1：签名字符串构造**住在大脑仓 `credential.rs`**，两端都调它
//! ⇒ ⇒ **一处实现**（不许两端各写一份）。
//! ⚠️ 契约 §8.1：配对状态、授权表、密钥、审计的**唯一权威在大脑仓**
//! `src/lan_shared/**`。
//! ⇒ ⇒ 桌面端**不许**再实现一套配对状态机、**不许**自己落一份
//!    `lan-shared-codes.json`／`lan-shared-claims.json`。
//! ⇒ ⇒ **本文件是唯一引用 `encephalon::lan_shared::*` 的地方** ⇒ ⇒
//!    brainside 那一侧改 API 时，桌面端**只改这一个文件**。
//!
//! # 为什么「同一个对象」比「两份读同一组文件」强
//!
//! ⚠️ 两端各读一组文件 ⇒ ⇒ 写的那一端**不通知**读的那一端 ⇒ ⇒
//! A 侧批准了、B 侧轮询**看不见** ⇒ ⇒ 端到端跑不起来（而两边都「看起来正常」）。
//! ⇒ ⇒ 唯一解是**同一个进程里的同一个 `PairStore`** —— 这就是本模块存在的理由。
//!
//! # 接线（[Wiring]）—— **一组对象**，不是几份文件
//!
//! | 件 | 谁持有 | 落盘文件（都在 `credential::data_root()` 那一个目录下） |
//! |---|---|---|
//! | 配对状态 ＋ 授权表 | `PairStore` | `lan-shared-grants.json` |
//! | 每配对一把密钥 | `SecretStore` | `lan-shared-pairs.key`（0600） |
//! | nonce 去重缓存 | `NonceCache` | `lan-shared-nonces.json` |
//! | 审计 | `AuditLog` | `lan-shared-audit.jsonl` |
//!
//! ⚠️ **拿不到落盘根 ⇒ 退化成纯内存**（但不静默：状态那一格会报出来）。

use std::path::PathBuf;
use std::sync::{Arc, OnceLock};

use encephalon::lan_shared::{
    data_root, AuditLog, AuthTable, LanSharedApi, NetworkIdentityProvider, NonceCache, PairStore,
    SecretStore, SharedFaceDeps, AUDIT_FILE_NAME, GRANTS_FILE_NAME, NONCES_FILE_NAME,
    SECRETS_FILE_NAME,
};

use super::identity::SharedFaceIdentityProvider;

/// 落盘根目录（`<user_data>/lan-shared/`）—— **拿不到就退化成纯内存**。
pub fn storage_root() -> Option<PathBuf> {
    let root = data_root()?;
    if std::fs::create_dir_all(&root).is_err() {
        return None;
    }
    Some(root)
}

/// **进程内那一份身份提供者**（共享面与配对状态机共用同一份 ⇒ 同一张脸）。
static PROVIDER: OnceLock<Arc<dyn NetworkIdentityProvider>> = OnceLock::new();

pub fn provider() -> Arc<dyn NetworkIdentityProvider> {
    PROVIDER
        .get_or_init(|| Arc::new(SharedFaceIdentityProvider::new(super::identity_provider())))
        .clone()
}

/// **接线** —— 共享面与界面命令**共用的那一组对象**。
///
/// ⚠️ **一组对象**（不是「几份文件」）⇒ ⇒ 面与 A 侧 API 拿到的是**同一个
///    `PairStore`** ⇒ ⇒ 桌面端在这里批准 ⇒ ⇒ 对端
///    `GET /lan/pair/claim/{claim_id}` **立刻**看得到。
///
/// ⚠️ **生产用 [Wiring::on_disk]**（落盘 ＋ 进程里那一份单例），
///    **测试用 [Wiring::in_memory]**（不碰真实用户目录 —— 本仓那条纪律：
///    单测不许写真实用户目录）。
#[derive(Clone)]
pub struct Wiring {
    provider: Arc<dyn NetworkIdentityProvider>,
    pairs: Arc<PairStore>,
    nonces: Arc<NonceCache>,
    audit: Arc<AuditLog>,
}

impl Wiring {
    /// **落盘接线**（生产）—— 落在大脑仓 `data_root()` 下面那一个根。
    pub fn on_disk(root: PathBuf, provider: Arc<dyn NetworkIdentityProvider>) -> Wiring {
        let secrets = Arc::new(SecretStore::open(root.join(SECRETS_FILE_NAME)));
        let pairs = Arc::new(PairStore::open(
            provider.clone(),
            secrets,
            root.join(GRANTS_FILE_NAME),
        ));
        Wiring {
            provider,
            pairs,
            nonces: Arc::new(NonceCache::open(root.join(NONCES_FILE_NAME))),
            audit: Arc::new(AuditLog::open(root.join(AUDIT_FILE_NAME))),
        }
    }

    /// **内存接线**（测试用）—— **不碰真实用户目录**。
    pub fn in_memory(provider: Arc<dyn NetworkIdentityProvider>) -> Wiring {
        let pairs = Arc::new(PairStore::new(
            provider.clone(),
            Arc::new(SecretStore::in_memory()),
        ));
        Wiring {
            provider,
            pairs,
            nonces: Arc::new(NonceCache::in_memory()),
            audit: Arc::new(AuditLog::in_memory()),
        }
    }

    /// **共享面的依赖** —— 与本接线**共用同一组对象**。
    ///
    /// ⚠️ `inference: None` ⇒ ⇒ **本机共享面不服务推理**（桌面端没有可直接
    ///    注入的 `neuron::ServerState`）⇒ ⇒ 这一格是 brainside 侧的缺口，
    ///    交付报告里点名。
    pub fn deps(
        &self,
        table: AuthTable,
        provider: Arc<dyn NetworkIdentityProvider>,
    ) -> SharedFaceDeps {
        SharedFaceDeps {
            table,
            provider,
            pairs: self.pairs.clone(),
            nonces: self.nonces.clone(),
            audit: self.audit.clone(),
            inference: None,
        }
    }

    /// **A 侧公共 API** —— 与本接线**共用同一组对象**。
    pub fn api(&self) -> LanSharedApi {
        LanSharedApi::from_deps(&self.deps(AuthTable::default(), self.provider.clone()))
    }
}

/// **进程里那一份接线**（生产路径用它）⇒ ⇒ 面与界面命令**共用同一组对象**。
static WIRING: OnceLock<Wiring> = OnceLock::new();

/// **进程里那一份接线** —— 落盘版；拿不到落盘根 ⇒ ⇒ 退化成纯内存。
fn wiring() -> &'static Wiring {
    WIRING.get_or_init(|| match storage_root() {
        Some(root) => Wiring::on_disk(root, provider()),
        None => Wiring::in_memory(provider()),
    })
}

/// **共享面的依赖（落盘版）** —— 共享面与界面命令**共用同一份 `PairStore`**。
pub fn shared_deps(
    table: AuthTable,
    provider: Arc<dyn NetworkIdentityProvider>,
) -> SharedFaceDeps {
    wiring().deps(table, provider)
}

/// **A 侧公共 API 门面** —— 桌面端所有配对／授权／审计动作都走它。
///
/// ⚠️ **优先取大脑仓登记的那一份**（`start_shared_face_with` 会自动
///    `install_shared_api`）⇒ ⇒ 桌面端拿到的是**面在用的那个对象**
///    ⇒ ⇒ 不是「同一组静态单例重建的等价物」。
/// ⚠️ 面还没起时退回本模块的接线（**同一组对象**，一样共享）。
pub fn api() -> LanSharedApi {
    if let Some(registered) = encephalon::lan_shared::shared_api() {
        return (**registered).clone();
    }
    wiring().api()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// **落盘根与brainside 的 `data_root()` 同源** —— 不许桌面端自己另定一个。
    #[test]
    fn the_storage_root_is_the_brainside_one() {
        // 拿得到落盘根 ⇒ ⇒ 它必须**就是** brainside 的那个根（不许桌面端另定一个）。
        assert_eq!(storage_root(), data_root());
    }

    /// **共享面与 A 侧 API 共用同一份 `PairStore`** —— 这是接缝成立的那一格。
    ///
    /// ⚠️ **走内存接线** ⇒ ⇒ 不碰真实用户目录（本仓纪律：单测不写真实用户目录）。
    #[test]
    fn the_api_and_the_shared_face_share_one_pair_store() {
        let wiring = Wiring::in_memory(provider());
        let api = wiring.api();
        let deps = wiring.deps(AuthTable::default(), provider());

        // 认领从**配对状态机**进去 ⇒ ⇒ **A 侧 API 立刻**看得到
        // ⇒ ⇒ 这一条为真，就说明 API 与面拿的是**同一个 `PairStore`**。
        let begin = api.pair_begin(Some(60));
        assert_eq!(begin.code.len(), 6);
        let claim = deps
            .pairs
            .claim(&begin.code, "peer-a", Some("peer".to_string()), vec!["llm".to_string()])
            .expect("认领必须成功");
        let pending = api.pending_claims();
        assert_eq!(pending.len(), 1, "API 与面共用同一份状态");
        assert_eq!(pending[0].claim_id, claim.claim_id);
        assert_eq!(api.served_capabilities(), vec!["llm".to_string()]);
    }
}
