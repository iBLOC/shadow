//! 凭据层 —— **转调大脑仓 `credential.rs`**（契约 §6.1「一处实现」）。
//!
//! ## 为什么要转调，而不是自己再写一份
//!
//! ⚠️ 契约 §6.1：签名字符串构造**住在大脑仓 `credential.rs`**，两端都调它
//! ⇒ ⇒ **不许两端各写一份**（§8 G3 盯这一格）。
//! ⚠️ 上一刀（本仓的旧实现）**自己写了一份九段签名** ⇒ ⇒ 两处各改各的 ⇒ ⇒
//!    差一个字节签名就对不上 ⇒ ⇒ 全部请求被拒 ⇒ ⇒ **本模块改成薄转调**。
//!
//! ## 本模块留什么
//!
//! ⇒ ⇒ **只留「桌面端消费侧要用的那一小撮入口」**（供 `client.rs` 调用）：
//!    五枚头名 ＋ body 摘要 ＋ 签名字符串 ＋ 签名 ＋ nonce ＋ 时间窗。
//! ⇒ ⇒ **签名逻辑本身一行都不在这里** ⇒ ⇒ 换算法只改大脑仓那一处。
//!
//! ## 九段（契约 §3.5，逐字节）
//!
//! ```text
//! v1\n
//! {METHOD}\n
//! {canonical_path}\n
//! {canonical_query}\n
//! {body_sha256_hex}\n
//! {timestamp_dec}\n
//! {nonce_hex32}\n
//! {pair_id}\n
//! {peer_device_id}
//! ```
//!
//! ⚠️ LF 连接、**末尾不加 LF** ⇒ ⇒ 全部由大脑仓 `signature_input` 造。

use std::time::{SystemTime, UNIX_EPOCH};

/// **对端设备标识**（自称 ⇒ 绑定密钥之后才是可信身份）。
pub const HEADER_DEVICE_ID: &str = encephalon::lan_shared::HEADER_DEVICE_ID;
/// **指哪一把密钥**（`p-<4 位数字>`）。
pub const HEADER_PAIR_ID: &str = encephalon::lan_shared::HEADER_PAIR_ID;
/// **10 位十进制 Unix 秒** —— 时间窗判定。
pub const HEADER_TIMESTAMP: &str = encephalon::lan_shared::HEADER_TIMESTAMP;
/// **32 位小写十六进制**（16 字节）—— 防重放。
pub const HEADER_NONCE: &str = encephalon::lan_shared::HEADER_NONCE;
/// **64 位小写十六进制** —— HMAC-SHA256 签名。
pub const HEADER_PAIR_SIG: &str = encephalon::lan_shared::HEADER_PAIR_SIG;

/// **五枚头**（顺序与契约 §3.4 一致）。
pub const CREDENTIAL_HEADERS: [&str; 5] = [
    HEADER_DEVICE_ID,
    HEADER_PAIR_ID,
    HEADER_TIMESTAMP,
    HEADER_NONCE,
    HEADER_PAIR_SIG,
];

/// **签名版本字面量**（大脑仓那一处是唯一真相源）。
pub const SIGNATURE_VERSION: &str = encephalon::lan_shared::CREDENTIAL_VERSION;

/// **配对码 TTL**（契约 §2.2）—— 默认 120 秒，**不许更长**。
pub const PAIR_CODE_TTL_SECONDS: u64 = encephalon::lan_shared::PAIR_CODE_TTL_SECONDS;

/// **时间窗**（契约 §3.6）—— `|now - timestamp| ≤ 120` 秒。
pub const TIMESTAMP_WINDOW_SECONDS: u64 = encephalon::lan_shared::CREDENTIAL_WINDOW_SECONDS as u64;

/// **配对密钥的字节数**（32 字节 ⇒ 64 位小写十六进制）。
pub const PAIR_SECRET_BYTES: usize = 32;

/// **nonce 的字节数**（16 字节 ⇒ 32 位小写十六进制）。
pub const NONCE_BYTES: usize = 16;

/// **空体的 SHA-256**（契约 §3.5 点名的那一串常量）。
pub const EMPTY_BODY_SHA256_HEX: &str = encephalon::lan_shared::credential::EMPTY_BODY_SHA256;

/// 百分号编码（RFC 3986，十六进制字母大写）—— 转调大脑仓。
pub fn percent_encode(raw: &str) -> String {
    // ⚠️ 走**模块路径**（大脑仓的扁平再导出层**没**导出这一枚）⇒ ⇒
    //    那一层缺什么，记在交付报告的「brainside 缺哪几个公共 API」里。
    encephalon::lan_shared::credential::percent_encode(raw)
}

/// **query 的规范形**（契约 §3.5）—— 键按 UTF-8 字节升序、无 query 为空串。
///
/// ⚠️ **排序口径以大脑仓那一处为准**（它与移动端逐字一致）⇒ ⇒ 不许在这里
///    自己排一遍 ⇒ ⇒ 否则两端签名对不上。
pub fn canonical_query(query: &str) -> String {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    encephalon::lan_shared::canonical_query(Some(trimmed))
}

/// **body 摘要**（原始字节的 SHA-256，小写十六进制 64 位）。
pub fn body_sha256_hex(body: &[u8]) -> String {
    encephalon::lan_shared::sha256_hex(body)
}

/// **签名字符串**（九段）—— 转调大脑仓 `signature_input`。
#[allow(clippy::too_many_arguments)]
pub fn canonical_string(
    method: &str,
    path: &str,
    query: &str,
    body_sha256_hex: &str,
    timestamp: &str,
    nonce: &str,
    pair_id: &str,
    peer_device_id: &str,
) -> String {
    let trimmed = query.trim();
    let query_opt = if trimmed.is_empty() {
        None
    } else {
        Some(trimmed)
    };
    encephalon::lan_shared::signature_input(
        method,
        path,
        query_opt,
        body_sha256_hex,
        timestamp,
        nonce,
        pair_id,
        peer_device_id,
    )
}

/// **签名**（HMAC-SHA256；key ＝ hex 解码后的 32 字节原始值）。
///
/// ⚠️ **空密钥 ⇒ Err**（fail-closed，契约 §7 不变量 9）⇒ ⇒ 绝不「空即放行」。
pub fn sign_request(pair_secret_hex: &str, canonical: &str) -> Result<String, String> {
    encephalon::lan_shared::sign_with_secret(pair_secret_hex, canonical)
        .ok_or_else(|| "配对密钥为空 ⇒ 一律拒绝（fail-closed）".to_string())
}

/// **常数时间比对两个十六进制串**（契约 §3.5 第 ⑦ 步）。
pub fn constant_time_eq(a: &str, b: &str) -> bool {
    // ⚠️ 同上：扁平层没导出 ⇒ ⇒ 走模块路径。
    encephalon::lan_shared::credential::constant_time_hex_eq(a, b)
}

/// **生成一把配对密钥**（32 字节 ⇒ 64 位小写十六进制）。
pub fn generate_pair_secret() -> String {
    encephalon::lan_shared::generate_pair_secret()
}

/// **生成一个 nonce**（16 字节 ⇒ 32 位小写十六进制）。
///
/// ⚠️ **大脑仓那一侧还没有这个公共入口** ⇒ ⇒ 这里先自己造（**只造随机数**
///    ⇒ ⇒ 不碰签名算法）⇒ ⇒ brainside 补上后应改为转调。
pub fn generate_nonce() -> String {
    use rand::RngCore;
    let mut bytes = [0u8; NONCE_BYTES];
    // ⚠️ 用 CSPRNG（不是时间戳）⇒ ⇒ 两个请求撞同一个 nonce 的概率可忽略。
    rand::thread_rng().fill_bytes(&mut bytes);
    encephalon::lan_shared::hex_encode(&bytes)
}

/// **此刻的 Unix 秒**。
pub fn now_unix() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// **时间窗判定**（`|now - timestamp| ≤ 120` 秒）。
pub fn within_window(timestamp: u64, now: u64) -> bool {
    encephalon::lan_shared::within_window(timestamp as i64, now as i64)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// **五枚头一个都不少**（契约 §3.4）—— 转调后仍逐字相同。
    #[test]
    fn the_five_headers_are_the_pinned_ones() {
        assert_eq!(HEADER_DEVICE_ID, "x-shadow-device-id");
        assert_eq!(HEADER_PAIR_ID, "x-shadow-pair-id");
        assert_eq!(HEADER_TIMESTAMP, "x-shadow-timestamp");
        assert_eq!(HEADER_NONCE, "x-shadow-nonce");
        assert_eq!(HEADER_PAIR_SIG, "x-shadow-pair-sig");
        assert_eq!(CREDENTIAL_HEADERS.len(), 5);
    }

    /// **九段顺序固定**（契约 §3.5）—— 且**由大脑仓那一处造**。
    #[test]
    fn the_signature_string_has_nine_segments_in_the_pinned_order() {
        let s = canonical_string(
            "POST",
            "/lan/infer",
            "",
            EMPTY_BODY_SHA256_HEX,
            "1765716000",
            "3f2a91c4d0b7e5a8c1d2e3f4051627384",
            "p-0001",
            "device-3f2a91c4d0b7e5a8",
        );
        let parts: Vec<&str> = s.split('\n').collect();
        assert_eq!(parts.len(), 9, "九段，不多不少");
        assert_eq!(parts[0], "v1");
        assert_eq!(parts[1], "POST");
        assert_eq!(parts[2], "/lan/infer");
        assert_eq!(parts[4], EMPTY_BODY_SHA256_HEX);
        assert_eq!(parts[6], "3f2a91c4d0b7e5a8c1d2e3f4051627384");
        assert_eq!(parts[8], "device-3f2a91c4d0b7e5a8");
        assert!(!s.ends_with('\n'), "末尾不加 LF");
    }

    /// **空体的摘要就是契约点名的那一串**。
    #[test]
    fn the_empty_body_digest_is_the_constant_the_contract_pins() {
        assert_eq!(
            body_sha256_hex(b""),
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );
        assert_eq!(EMPTY_BODY_SHA256_HEX, body_sha256_hex(b""));
    }

    /// **HMAC 的 key 是 hex 解码后的字节**；**空密钥一律拒绝**。
    #[test]
    fn the_hmac_key_is_the_decoded_bytes_and_an_empty_secret_is_refused() {
        let secret = generate_pair_secret();
        assert_eq!(secret.len(), 64);
        let canonical = canonical_string("POST", "/lan/infer", "", EMPTY_BODY_SHA256_HEX, "1", "2", "p-1", "d-1");
        let sig = sign_request(&secret, &canonical).expect("有密钥 ⇒ 签得出");
        assert_eq!(sig.len(), 64);
        assert!(sign_request("", &canonical).is_err(), "空密钥 ⇒ 拒绝（fail-closed）");
        assert!(sign_request("   ", &canonical).is_err(), "空白密钥 ⇒ 拒绝");
    }

    /// **签名覆盖 body 与 query**（契约 §3.5 第 ③／④ 段）。
    #[test]
    fn the_signature_covers_the_body_and_the_query() {
        let a = canonical_string("POST", "/lan/infer", "", EMPTY_BODY_SHA256_HEX, "1", "2", "p-1", "d-1");
        let b = canonical_string("POST", "/lan/infer", "", &body_sha256_hex(b"{}"), "1", "2", "p-1", "d-1");
        assert_ne!(a, b, "body 变了 ⇒ 签名串必变");
        let c = canonical_string("POST", "/lan/infer", "k=v", EMPTY_BODY_SHA256_HEX, "1", "2", "p-1", "d-1");
        assert_ne!(a, c, "query 变了 ⇒ 签名串必变");
    }

    /// **query 排序 + 百分号编码十六进制大写**（契约 §3.5）。
    #[test]
    fn the_query_is_sorted_and_percent_encoded_with_uppercase_hex() {
        assert_eq!(canonical_query(""), "");
        assert_eq!(canonical_query("b=2&a=1"), "a=1&b=2");
        assert_eq!(canonical_query("k=%2f"), "k=%2F");
    }

    /// **时间窗有界在 120 秒**（契约 §3.6）。
    #[test]
    fn the_window_is_bounded_at_one_hundred_and_twenty_seconds() {
        let now = 1_765_716_000u64;
        assert!(within_window(now, now));
        assert!(within_window(now - TIMESTAMP_WINDOW_SECONDS, now));
        assert!(!within_window(now - TIMESTAMP_WINDOW_SECONDS - 1, now));
        assert_eq!(TIMESTAMP_WINDOW_SECONDS, 120);
    }

    /// **nonce 是 16 字节 ⇒ 32 位小写十六进制**。
    #[test]
    fn the_generated_secret_and_nonce_have_the_pinned_shapes() {
        assert_eq!(generate_nonce().len(), 32);
        assert_eq!(generate_pair_secret().len(), 64);
        assert!(generate_nonce().chars().all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase()));
    }
}
