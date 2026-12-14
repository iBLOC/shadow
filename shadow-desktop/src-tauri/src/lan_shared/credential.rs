//! 凭据层 —— **契约 §3.4 的五枚头 ＋ §3.5 的签名字符串（逐字节）**。
//!
//! ## 唯一真相源
//!
//! 契约：`docs/superpowers/architecture/2026-12-14-lan-shared-inference-contract.md`
//! （第 1 刀「推理共享」对端协议与数据结构契约）⇒ ⇒ **字段名、签名串构造、
//! 时间窗与 nonce 防重放规则，全部以它为准**。
//!
//! ## 签名字符串（**九段，LF 连接，末尾不加 LF**）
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
//! ⚠️ **三条钉死的细节**（契约 §3.5 末尾）：
//!   ❶ `pair_secret` 是 64 位十六进制串，但 **HMAC 的 key 用它的 32 字节原始值**
//!      （先 hex 解码）⇒ ⇒ 规范：**hex 解码后作 key**。
//!   ❷ **body 的 SHA-256 必须覆盖原始字节**（压缩前的 body）。
//!   ❸ **query 必须进签名** ⇒ ⇒ 否则「改 query 不改 body」就能绕过。
//!
//! ## 与大脑仓那一侧的关系（**一处实现的约定**）
//!
//! 契约 §6.1 写明「签名字符串构造住在大脑仓 `credential.rs`，两端都调它
//! ⇒ ⇒ **不许两端各写一份**」。
//!
//! ⚠️ **本刀（桌面端）落地时，大脑仓那一侧的 `credential.rs` 还没写**
//! （服务端是**并行**的一笔任务）⇒ ⇒ 本模块是**契约 §3.5 的本端实现**，
//! 它是**整条链上唯一的签名单词表** ⇒ ⇒ 大脑仓那一侧落地后，
//! **本模块改成转调它**（落点只有下面三个入口：
//! `canonical_string` / `sign_request` / `generate_pair_secret`）。
//!
//! ⇒ ⇒ **纪律**：签名逻辑**不许散到别的文件** ⇒ ⇒ 换算法只改 `v1` 那一段。

use hmac::{Hmac, Mac};
use sha2::{Digest, Sha256};

type HmacSha256 = Hmac<Sha256>;

/// **对端设备标识**（自称 ⇒ 绑定密钥之后才是可信身份）。
pub const HEADER_DEVICE_ID: &str = "x-shadow-device-id";
/// **指哪一把密钥**（`p-<4 位数字>`）。
pub const HEADER_PAIR_ID: &str = "x-shadow-pair-id";
/// **10 位十进制 Unix 秒** —— 时间窗判定。
pub const HEADER_TIMESTAMP: &str = "x-shadow-timestamp";
/// **32 位小写十六进制**（16 字节）—— 防重放。
pub const HEADER_NONCE: &str = "x-shadow-nonce";
/// **64 位小写十六进制** —— HMAC-SHA256 签名。
pub const HEADER_PAIR_SIG: &str = "x-shadow-pair-sig";

/// **五枚头**（顺序与契约 §3.4 一致 ⇒ ⇒ 界面与日志都能逐字对）。
pub const CREDENTIAL_HEADERS: [&str; 5] = [
    HEADER_DEVICE_ID,
    HEADER_PAIR_ID,
    HEADER_TIMESTAMP,
    HEADER_NONCE,
    HEADER_PAIR_SIG,
];

/// **签名版本字面量** —— 将来换算法时换**这一段**。
pub const SIGNATURE_VERSION: &str = "v1";

/// **配对码 TTL**（契约 §2.2）—— 默认 120 秒，**不许更长**。
pub const PAIR_CODE_TTL_SECONDS: u64 = 120;

/// **时间窗**（契约 §3.6）—— `|now - timestamp| ≤ 120` 秒。
pub const TIMESTAMP_WINDOW_SECONDS: u64 = 120;

/// **配对密钥的字节数**（32 字节 ⇒ 64 位小写十六进制）。
pub const PAIR_SECRET_BYTES: usize = 32;

/// **nonce 的字节数**（16 字节 ⇒ 32 位小写十六进制）。
pub const NONCE_BYTES: usize = 16;

/// **空体的 SHA-256**（契约 §3.5 点名的那一串常量）。
pub const EMPTY_BODY_SHA256_HEX: &str =
    "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

/// 百分号编码里**不转义**的那一批（RFC 3986 的 unreserved）。
fn is_unreserved(b: u8) -> bool {
    b.is_ascii_alphanumeric() || matches!(b, b'-' | b'.' | b'_' | b'~')
}

/// RFC 3986 百分号编码 —— **十六进制字母大写**。
pub fn percent_encode(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    for b in raw.as_bytes() {
        if is_unreserved(*b) {
            out.push(*b as char);
        } else {
            out.push('%');
            out.push_str(&format!("{b:02X}"));
        }
    }
    out
}

/// 百分号**解码**（只认 `%XX`；`+` **不是**空格 —— RFC 3986 没这一条）。
fn percent_decode(raw: &str) -> String {
    let bytes = raw.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(bytes.len());
    let mut i = 0usize;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let hi = (bytes[i + 1] as char).to_digit(16);
            let lo = (bytes[i + 2] as char).to_digit(16);
            if let (Some(hi), Some(lo)) = (hi, lo) {
                out.push((hi * 16 + lo) as u8);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// **canonical_query** —— 契约 §3.5 那一格：
///
/// * 键按 **UTF-8 字节升序**排序（稳定排序 ⇒ 同键保持原序）；
/// * 键与值都按 RFC 3986 百分号编码（**十六进制字母大写**）；
/// * **无 query ⇒ 空串**（**不是** `?`）。
pub fn canonical_query(query: &str) -> String {
    let query = query.trim_start_matches('?');
    if query.is_empty() {
        return String::new();
    }
    let mut pairs: Vec<(String, String)> = Vec::new();
    for segment in query.split('&') {
        if segment.is_empty() {
            continue;
        }
        let (k, v) = match segment.split_once('=') {
            Some((k, v)) => (k, v),
            None => (segment, ""),
        };
        pairs.push((percent_decode(k), percent_decode(v)));
    }
    pairs.sort_by(|a, b| a.0.as_bytes().cmp(b.0.as_bytes()));
    pairs
        .iter()
        .map(|(k, v)| format!("{}={}", percent_encode(k), percent_encode(v)))
        .collect::<Vec<String>>()
        .join("&")
}

/// **请求体字节的 SHA-256**（小写十六进制 64 位；**覆盖原始字节**）。
pub fn body_sha256_hex(body: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(body);
    hex::encode(hasher.finalize())
}

/// **签名字符串**（契约 §3.5 的九段，**逐段顺序固定**）。
///
/// ⚠️ **顺序是判据钉住的一格**（契约 §8.2 E8）⇒ ⇒ 下面这九段**不许调换**。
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
    let mut canonical = String::new();
    // ❶ v1
    canonical.push_str(SIGNATURE_VERSION);
    canonical.push('\n');
    // ❷ METHOD（大写）
    canonical.push_str(&method.to_uppercase());
    canonical.push('\n');
    // ❸ canonical_path（逐字：不解码、不折叠大小写、不并斜杠）
    canonical.push_str(path);
    canonical.push('\n');
    // ❹ canonical_query（无 query ⇒ 空串）
    canonical.push_str(&canonical_query(query));
    canonical.push('\n');
    // ❺ body_sha256_hex
    canonical.push_str(body_sha256_hex);
    canonical.push('\n');
    // ❻ timestamp_dec
    canonical.push_str(timestamp);
    canonical.push('\n');
    // ❼ nonce_hex32
    canonical.push_str(nonce);
    canonical.push('\n');
    // ❽ pair_id
    canonical.push_str(pair_id);
    canonical.push('\n');
    // ❾ peer_device_id（**取自请求头** ⇒ 头里是什么就签什么）
    canonical.push_str(peer_device_id);
    canonical
}

/// **签名值** —— `lowercase_hex(HMAC-SHA256(key = pair_secret 的 32 字节原始值, msg = 签名字符串))`。
///
/// ⚠️ **空密钥 ⇒ 一律拒绝**（契约 §3.2 末尾 ＋ §8.2 E11）⇒ ⇒
/// **不继承影子锁的「空即放行」**。
pub fn sign_request(pair_secret_hex: &str, canonical: &str) -> Result<String, String> {
    let trimmed = pair_secret_hex.trim();
    if trimmed.is_empty() {
        return Err("配对密钥为空 ⇒ 一律拒绝（fail-closed）".to_string());
    }
    let key = hex::decode(trimmed).map_err(|e| format!("配对密钥不是合法 hex: {e}"))?;
    if key.is_empty() {
        return Err("配对密钥为空 ⇒ 一律拒绝（fail-closed）".to_string());
    }
    let mut mac = HmacSha256::new_from_slice(&key).map_err(|e| format!("HMAC 初始化失败: {e}"))?;
    mac.update(canonical.as_bytes());
    Ok(hex::encode(mac.finalize().into_bytes()))
}

/// **常数时间比较**（契约 §3.5 第 7 步 —— 别让「猜签名」的人从响应时间读出前缀长度）。
pub fn constant_time_eq(a: &str, b: &str) -> bool {
    let a = a.as_bytes();
    let b = b.as_bytes();
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (x, y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

/// **生成那把密钥** —— 32 字节 CSPRNG ⇒ 64 位小写十六进制。
pub fn generate_pair_secret() -> String {
    use rand::RngCore;
    let mut bytes = [0u8; PAIR_SECRET_BYTES];
    rand::rngs::OsRng.fill_bytes(&mut bytes);
    hex::encode(bytes)
}

/// **生成 nonce** —— 16 字节 CSPRNG ⇒ 32 位小写十六进制。
pub fn generate_nonce() -> String {
    use rand::RngCore;
    let mut bytes = [0u8; NONCE_BYTES];
    rand::rngs::OsRng.fill_bytes(&mut bytes);
    hex::encode(bytes)
}

/// **此刻的 Unix 秒**（10 位十进制，无前导零、无符号）。
pub fn now_unix() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or_default()
}

/// **时间窗判定** —— `|now - timestamp| ≤ TIMESTAMP_WINDOW_SECONDS`。
pub fn within_window(timestamp: u64, now: u64) -> bool {
    let diff = if now >= timestamp {
        now - timestamp
    } else {
        timestamp - now
    };
    diff <= TIMESTAMP_WINDOW_SECONDS
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_empty_body_digest_is_the_constant_the_contract_pins() {
        assert_eq!(body_sha256_hex(b""), EMPTY_BODY_SHA256_HEX);
    }

    #[test]
    fn the_signature_string_has_nine_segments_in_the_pinned_order() {
        let s = canonical_string(
            "post",
            "/lan/infer",
            "",
            EMPTY_BODY_SHA256_HEX,
            "1765716000",
            "3f2a91c4d0b7e5a8c1d2e3f4051627384",
            "p-0001",
            "device-3f2a91c4d0b7e5a8",
        );
        let parts: Vec<&str> = s.split('\n').collect();
        assert_eq!(parts.len(), 9, "九段：{s}");
        assert_eq!(parts[0], "v1");
        assert_eq!(parts[1], "POST", "方法必须大写");
        assert_eq!(parts[2], "/lan/infer");
        assert_eq!(parts[3], "", "无 query ⇒ 空串（不是 '?'）");
        assert_eq!(parts[4], EMPTY_BODY_SHA256_HEX);
        assert_eq!(parts[5], "1765716000");
        assert_eq!(parts[6], "3f2a91c4d0b7e5a8c1d2e3f4051627384");
        assert_eq!(parts[7], "p-0001");
        assert_eq!(parts[8], "device-3f2a91c4d0b7e5a8");
        assert!(!s.ends_with('\n'), "末尾不加 LF");
    }

    #[test]
    fn the_signature_covers_the_body_and_the_query() {
        let base = canonical_string(
            "POST",
            "/lan/infer",
            "",
            EMPTY_BODY_SHA256_HEX,
            "1765716000",
            "3f2a91c4d0b7e5a8c1d2e3f4051627384",
            "p-0001",
            "device-3f2a91c4d0b7e5a8",
        );
        let other_body = canonical_string(
            "POST",
            "/lan/infer",
            "",
            &body_sha256_hex(b"{\"capability\":\"llm\"}"),
            "1765716000",
            "3f2a91c4d0b7e5a8c1d2e3f4051627384",
            "p-0001",
            "device-3f2a91c4d0b7e5a8",
        );
        assert_ne!(base, other_body, "body 改了签名必变");
        let with_query = canonical_string(
            "POST",
            "/lan/infer",
            "model=x",
            EMPTY_BODY_SHA256_HEX,
            "1765716000",
            "3f2a91c4d0b7e5a8c1d2e3f4051627384",
            "p-0001",
            "device-3f2a91c4d0b7e5a8",
        );
        assert_ne!(base, with_query, "query 改了签名必变");
    }

    #[test]
    fn the_query_is_sorted_and_percent_encoded_with_uppercase_hex() {
        assert_eq!(canonical_query(""), "");
        assert_eq!(canonical_query("?"), "");
        assert_eq!(canonical_query("b=2&a=1"), "a=1&b=2");
        assert_eq!(canonical_query("k=a%20b"), "k=a%20b");
        assert_eq!(canonical_query("k=%2f"), "k=%2F", "十六进制字母必须大写");
    }

    #[test]
    fn the_hmac_key_is_the_decoded_bytes_and_an_empty_secret_is_refused() {
        let secret = "00".repeat(32);
        let canonical = canonical_string(
            "POST",
            "/lan/infer",
            "",
            EMPTY_BODY_SHA256_HEX,
            "1765716000",
            "3f2a91c4d0b7e5a8c1d2e3f4051627384",
            "p-0001",
            "device-3f2a91c4d0b7e5a8",
        );
        let sig = sign_request(&secret, &canonical).expect("签得出");
        assert_eq!(sig.len(), 64);
        assert!(sig.chars().all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase()));
        // ⚠️ **空密钥 ⇒ 一律拒绝**（fail-closed，不继承影子锁的「空即放行」）。
        assert!(sign_request("", &canonical).is_err());
        assert!(sign_request("   ", &canonical).is_err());
    }

    #[test]
    fn the_generated_secret_and_nonce_have_the_pinned_shapes() {
        let secret = generate_pair_secret();
        assert_eq!(secret.len(), 64);
        assert!(secret.chars().all(|c| c.is_ascii_hexdigit()));
        assert_ne!(secret, generate_pair_secret());
        let nonce = generate_nonce();
        assert_eq!(nonce.len(), 32);
        assert!(nonce.chars().all(|c| c.is_ascii_hexdigit()));
    }

    #[test]
    fn the_window_is_bounded_at_one_hundred_and_twenty_seconds() {
        assert!(within_window(1000, 1120));
        assert!(within_window(1000, 880));
        assert!(!within_window(1000, 1121));
        assert!(!within_window(1000, 879));
        assert_eq!(TIMESTAMP_WINDOW_SECONDS, 120);
        assert_eq!(PAIR_CODE_TTL_SECONDS, 120);
    }

    #[test]
    fn the_constant_time_comparison_is_a_real_comparison() {
        assert!(constant_time_eq("abc", "abc"));
        assert!(!constant_time_eq("abc", "abd"));
        assert!(!constant_time_eq("abc", "abcd"));
    }
}
