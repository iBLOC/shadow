# 局域网大脑共享 —— 第 1 刀「推理共享」对端协议与数据结构契约

> **状态**：**契约已定稿**（本文＝第 1 刀服务端与两端客户端实现与验收的**唯一真相源**）。
> **一句话**：把「谁是谁、凭什么能调、调什么、调了留什么痕」这四件事，
> 逐字段、逐字节、逐退出码地钉死 —— **配对状态机 ＋ 凭据与防重放 ＋ 能力项授权表 ＋ 两端调用面**。
>
> **本文只写契约，不写实现** ⇒ ⇒ 第 1 刀按本文实现；实现**偏离本文**即为实现有错，不是本文有错。
>
> **盘面基准（提交树面，2026-12-14 12:1x 实读）**：shadow 父仓 `6abe90a5`（master，本分支基点）｜encephalon `0b1a79c`（master，第 0 刀已合主线）。
>
> ✅ **两仓的第 0 刀代码现在都在 master 上** ⇒ ⇒ **本文引用的每一个文件:行，两边都能直接按行读**：
> 大脑仓 `src/lan_shared/**`、`src/mds_discovery/advertise.rs`（master `0b1a79c`）；
> shadow `shadow-desktop/src-tauri/src/lan_shared/**`、`shadow-mobile/**`、两份设计稿、`scripts/check-lan-shared-auth.mjs`（master `6abe90a5`）。
>
> ⚠️ **记账订正（2026-12-14 实读，本条第 3 次订正）**：第 0 刀专章文档 `2026-12-13-lan-shared-auth-foundation.md`
> **在 master 上引入它的那一笔，是合并提交 `6abe90a5`**（父＝`9985809e` ＋ `322002b8`）；
> **但真正新增这两个文件的是分支提交 `e7d2a8ce`**（`git log --diff-filter=A` 实读 ⇒ ⇒ 专章文档 ＋ 闸脚本 `scripts/check-lan-shared-auth.mjs`（952 行）**均由它新增**）。
> ⇒ ⇒ **`6abe90a5` 是「合入点」，不是「新增点」** ⇒ ⇒ 说「第 0 刀专章的创建提交是 `6abe90a5`」**不准确** ⇒ ⇒ 正确说法＝**「合入点 `6abe90a5`，新增点 `e7d2a8ce`」**。
> ⇒ ⇒ 另：`322002b8` 是**后续补记**（补落点／读数／教训 ＋ 台账条目 U+3B84），**既不是**新增点**也不是**合入点。

---

## 0. 这一刀的边界（先把「不做什么」钉死）

| 做 | 不做 |
|---|---|
| 配对**协议**：状态机、字段、超时、失败与重试 | 配对**实现**（本文只定契约） |
| 凭据：**每配对一把密钥**、请求头、**签名字符串的逐字节构成**、防重放 | 密钥管理**体系**（沿用既有秘密目录约定，不新造） |
| 能力项授权表：四档 × 路由映射、判定点、错误码 | 记忆区（**第 2 刀**）／模型文件分发（**第 3 刀**）／逐 agent（**第 3 刀**） |
| **推理**能力的请求/响应形状（唯一落地的能力） | 审计**消费界面**（第 1 刀只落记录） |
| 两端调用面：Tauri 命令名 ＋ 移动端 op ＋ 共用 JSON 键名 | 客户端**业务逻辑**（谁决定用哪台算力） |
| 验收判据清单（新增可执行判据 ＋ 正控/负控用例） | 闸的实现（闸是第 1 刀的一部分，本文定它要钉什么） |

⇒ ⇒ **第 1 刀交付的用户可见功能 ＝ 「两台机器配对，A 把推理能力给 B，B 用 A 算力」**
⇒ ⇒ **记忆共享、文件分发、逐 agent 共享在这一刀里一律调不动**（路由不存在 ⇒ ⇒ 不是「没授权」，是「没有这条路」）。

---

## 1. 角色、术语与两条门

| 角色 | 术语 | 说明 |
|---|---|---|
| **A** | 提供方（provider） | 持有算力、开共享面、**决定给什么**的那台 |
| **B** | 使用方（consumer） | 用 A 的算力的那台 |
| **共享面** | shared face | **A 上那张 LAN 面**（独立 listener、独立端口、默认关）—— 大脑仓 `src/lan_shared/face.rs:124`（`build_shared_face`）、`:194`（`bind("0.0.0.0:0")`） |
| **脑面** | brain face | A 上**原来那张面**，只听回环（桌面单测 `shadow-desktop/src-tauri/src/lan_shared/mod.rs:229-234` 钉着 `BIND_ADDR` 回环 ＋ 端口 0） |
| **授权表** | grants table | 谁被允许调什么（第 1 刀新增形状，§4.1） |
| **配对票据** | ticket | 配对成功后下发给 B 的那张凭据（**含那把密钥**） |

### 1.1 两条门，分工不同（本刀最核心的一条）

```text
B 的请求 ─▶ ① 入口闸（身份 ＋ 凭据 ＋ 白名单三维） ─▶ ② 能力闸（这一项能力授权了吗） ─▶ handler
```

| | ① **入口闸** | ② **能力闸** |
|---|---|---|
| 判什么 | 你是谁（凭据验签）／白名单三维此刻成立吗 | 这对端有没有**这项**能力 |
| 判在哪 | 共享面**全局 middleware**（大脑仓 `face.rs:65` `gate` 那一层，第 0 刀已有） | **能力路由的 handler 内部**（§4.3 解释为什么不能放入口） |
| 认识能力项吗 | **不认识**（第 0 刀那道门是纯身份门） | 认识 |
| 不通过 | `403` ＋ `reason` | `403` ＋ `reason: capability_not_granted` |

⚠️ **第 0 刀那道入口闸现在只认一个头**（`x-shadow-device-id`，大脑仓 `face.rs:35`、`:68`）
⇒ ⇒ **在第 1 刀之前，那个头是「自称」**（对端自己填什么就是什么）⇒ ⇒ 它只能判「网段／SSID 条件」，**判不了身份**。
⇒ ⇒ **第 1 刀把真正身份那一层补上**（§3.1）⇒ ⇒ 补完之后，**那个头不再是门**，它降级成「签名的输入之一」。

---

## 2. 配对流程状态机（唯一真相源）

### 2.1 状态机全图

```text
A 侧（提供方）                          B 侧（使用方）
─────────────                          ─────────────
[S0 idle]
   │ lan_shared_pair_begin（本地，不发网络）
   │  生成 6 位一次性码，TTL 120s
   ▼
[S1 code_issued]  ─── 屏幕／二维码带外给 B ───▶  B 拿到码
   │                                              │ POST /lan/pair/claim
   │                                              ▼
   │                                        [S2 claimed]  ← claim_id
   │  lan_shared_pair_claims() 看到待确认
   │  用户勾选能力项
   │  lan_shared_pair_decide(approve, grants)
   ▼                                              │ GET /lan/pair/claim/{claim_id}（轮询）
[S3 granted] ─── 下发票据（pair_id + 那把密钥）──▶ [S4 paired]
   │                                              │ 落盘票据与密钥
   │                                              ▼
[S5 paired(A)]（A 侧视角，可吊销）  ‖  [S4 paired]（B 侧视角，可吊销）
```

⚠️ **最后一行的两个框不是一次迁移** —— `S5 paired(A)`（A 侧视角）与 `S4 paired`（B 侧视角）是**同一个配对关系的两面**
⇒ ⇒ **`S4` 与 `S5` 互不迁移**（把它读成 `S4 → S5` **不成立**）⇒ ⇒ **权威出口见下方八态表**（两者的唯一出口都是「显式吊销 → `S7`」）。

**八态**（每个态都有**唯一**出口，不留「待定」；`S4` ＝ **B 侧视角**、`S5` ＝ **A 侧视角**，是同一个配对关系的两面）：

| 态 | 含义 | 谁持有 | 出口 |
|---|---|---|---|
| `S0 idle` | 无进行中的配对 | A | `pair_begin` → `S1` |
| `S1 code_issued` | 一次性码已生成，未被认领 | A | 被人认领 → `S2`；超时（120s）→ `S0` |
| `S2 claimed` | B 已认领，**等 A 的人工确认** | A 持有 `claim_id` | A 批准 → `S3`；A 拒绝 → `S6`；超时 → `S0` |
| `S3 granted` | 已批准，票据已生成待下发 | A | 票据被取走 → `S5`；超时 → `S0`（并作废那把密钥） |
| `S4 paired` | B 已持有票据与密钥 | A ＋ B | 显式吊销 → `S7` |
| `S5 paired(A)` | 同上，**A 侧视角**（A 也持有票据与密钥） | A | 显式吊销 → `S7` |
| `S6 denied` | A 拒绝 | A | 立即 → `S0`（**不留下可用凭据**） |
| `S7 revoked` | 已吊销 | A ＋ B | 终态；吊销后**立即生效**，不等到 TTL |

⚠️ **一条码只能用一次** ⇒ ⇒ `S1 → S2` 是**一次性**的（§2.6 给出失败码）。

### 2.2 步 1：发起（A 侧，**本地**，不发网络）

**Tauri 命令**（桌面端新增）：

```rust
lan_shared_pair_begin(ttl_seconds: Option<u64>) -> Result<PairBegin, String>
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `ttl_seconds` | `u64?`（入参） | **默认 120**（契约常量 `PAIR_CODE_TTL_SECONDS = 120`）⇒ ⇒ **钳制语义（写死，不许两种读法并存）**：入参 **< 1** ⇒ ⇒ 取 **1**；入参 **> 120** ⇒ ⇒ **夹到 120**（**不许延长**）⇒ ⇒ 实际生效值 ＝ `min(max(入参, 1), 120)` |
| `code` | `String`（返回） | **6 位十进制数字**（`"482913"`），零填充到 6 位 |
| `expires_at` | `String` | RFC3339 UTC（`"2026-12-14T03:44:00Z"`） |
| `ttl_seconds` | `u64`（返回） | **实际生效值** ＝ `min(max(入参, 1), 120)` ⇒ ⇒ **必落在 1..=120**；入参 > 120 时这一格返回 **120**（调用方据此知道「没有延长」） |

⚠️ **码只在带外走**（屏幕／二维码）⇒ ⇒ **不进 mDNS**（§7 不变量 3）⇒ ⇒ **A 不需要暴露「生成码」的路由** ⇒ ⇒ 减少一条能被扫到的面。

### 2.3 步 2：认领（B → A）

**路由**（共享面上，**新增**）：

```
POST /lan/pair/claim
```

**请求体**：

| 键 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `code` | `String` | 是 | 6 位数字，一次性码 |
| `device_id` | `String` | 是 | **B 自称的** device.id（形状 `device-<hex16>`，见大脑仓 `identity.rs:71` `NetworkIdentity.device_id`） |
| `device_name` | `String?` | 否 | B 的实例名，**仅供人读**（对应 mDNS 实例名 `shadow-<8 字符>`，桌面 `lan_shared/mod.rs:173-181`） |
| `requested` | `String[]` | 否 | B 想要的能力词（§4.1 的 11 枚）；**只是请求，不是授权** |

**响应 200**：

```json
{
  "claim_id": "pc-0001",
  "state": "pending",
  "expires_at": "2026-12-14T03:44:00Z",
  "poll_after_ms": 1500
}
```

⚠️ `device_id` 是**自称** ⇒ ⇒ 这一步**还不建立身份** ⇒ ⇒ 它只用于「A 界面上显示『<B 的实例名> 想连我』」。

### 2.4 步 3：人工确认 ＋ 能力勾选（A 侧，**本地**）

**Tauri 命令**（桌面端新增）：

```rust
lan_shared_pair_claims() -> Result<Vec<PairClaim>, String>
lan_shared_pair_decide(claim_id: String, decision: String, grants: Option<Grants>) -> Result<(), String>
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `decision` | `String` | **只允许 `"approve"` 或 `"deny"`**；其它值一律 `Err`（不静默当拒绝，也不静默当批准） |
| `grants` | `Grants?` | `decision == "approve"` 时**必填**（缺 ⇒ `Err`，不许默认全开） |

**`PairClaim` 的字段**（B 侧结构，§6.3 ②）：

```json
{
  "claim_id": "pc-0001",
  "code_masked": "482***",
  "peer_device_id": "device-3f2a91c4d0b7e5a8",
  "peer_name": "shadow-3f2a91c4",
  "requested": ["llm", "embedding"],
  "state": "pending",
  "created_at": "2026-12-14T03:42:00Z",
  "expires_at": "2026-12-14T03:44:00Z"
}
```

⚠️ **码在列表里必须打码**（`"482***"`）⇒ ⇒ 屏幕共享／日志里不漏码（审计也不落明文码）。

⚠️ **A 侧必须有人工确认** ⇒ ⇒ **没有「码对了就自动连」的路径** ⇒ ⇒ 这是「谁能用我的大脑」的唯一人工闸。

⚠️ **能力勾选发生在 A 侧**（提供方决定给什么）⇒ ⇒ 与用户原话一致：「配对的大脑可以选择我要向另一个大脑共享什么」。

### 2.5 步 4：下发票据（B 轮询取）

**路由**（共享面上，**新增**）：

```
GET /lan/pair/claim/{claim_id}
```

**响应 200**（五种态，一个形状）—— ⚠️ **本路由恒返 HTTP 200**（`claim_id` 不存在、格式非法也走 200 ＋ `state: "unknown"`）⇒ ⇒ **HTTP 404 在本刀任何配对路由上都不出现** ⇒ ⇒ `claim_not_found` **只作为 200 体里的 `reason`** 出现（`state: "unknown"` 时）⇒ ⇒ **一码一义**（§2.6、§4.4 同此口径）。

```json
{ "state": "pending",  "ticket": null }
{ "state": "granted",  "ticket": { ...见下... } }
{ "state": "denied",   "ticket": null, "reason": "owner_denied" }
{ "state": "expired",  "ticket": null, "reason": "claim_expired" }
{ "state": "unknown",  "ticket": null, "reason": "claim_not_found" }
```

**票据（ticket）字段**：

| 键 | 类型 | 说明 |
|---|---|---|
| `pair_id` | `String` | 形如 `p-0001`（**独立命名空间 ＝ 配对池**；**不与**白名单条目 `entries[].id` 共用，也不与它同形 —— §4.1 ①） |
| `pair_secret` | `String` | **那把密钥**，64 位小写十六进制（32 字节）⇒ ⇒ §3.2 |
| `peer_device_id` | `String` | **A 的** device.id（B 侧记下 **A 的** device.id，**仅供人读与核对**；签名的 `peer_device_id` 段取自**发起方自己的请求头** `x-shadow-device-id`（见 §3.5）） |
| `peer_instance_name` | `String` | A 的实例名（人读） |
| `grants` | `Grants` | A 勾选的能力（§4.1 ③） |
| `issued_at` | `String` | RFC3339 UTC |
| `expires_at` | `String` | **配对 TTL 到期时刻**（默认 **30 天**，见 §3.3） |
| `network_scope` | `Object` | `{"mode": "device+cidr+ssid", "cidr": "192.168.1.0/24", "ssid": "HomeWiFi"}` ⇒ ⇒ 绑定**当前网络条件**（§3.3） |

⚠️ **票据里有凭据** ⇒ ⇒ 它**只在共享面上点对点传**（局域网内、A↔B 直连）⇒ ⇒ **不进 mDNS、不进日志、不进备份**（§7）。

### 2.6 超时、失败与重试路径（逐条）

| 场景 | HTTP | `reason` | 中文 `error` | B 侧动作 | A 侧状态 |
|---|---|---|---|---|---|
| 码不对（位数对、值不对） | 400 | `code_invalid` | 配对码不对 | 留在输入界面，**可重试**（限流内） | `S1` 不变 |
| 码已被用过 | 409 | `code_used` | 配对码已被使用 | 回 A 重新取码 | `S2`（认领已被受理） |
| 码过期（>120s） | 410 | `code_expired` | 配对码已过期 | 回 A 重新取码 | `S0` |
| 认领不存在／claim_id 乱填 | **200 ＋ `state: "unknown"`** | `claim_not_found` | 认领不存在 | 放弃 | — |
| A 拒绝 | 200 + `state: "denied"` | `owner_denied` | 对方拒绝了这次配对 | 放弃，**不重试** | `S6 → S0` |
| A 一直不确认（认领超时） | 200 + `state: "expired"` | `claim_expired` | 认领已过期 | 放弃 | `S0` |
| 尝试过于频繁 | 429 | `too_many_claims` | 尝试过于频繁，请稍后再试 | **退避 30s** 再试 | `S1` 不变 |
| 票据已取走后再取 | 200 + `state: "granted"` | — | — | **同一 `claim_id` 重复取，返回同一张票据**（幂等） | `S5` |

**重试规则（逐字）**：
- `code_invalid` ⇒ ⇒ **可立即重试**，但**同一个码最多 5 次**；第 6 次 ⇒ ⇒ `429 too_many_claims`（锁 30s）。
- `429` ⇒ ⇒ 退避 **30 秒**再试，**最多 3 次**；再失败 ⇒ ⇒ 提示用户「请在 A 上重新取码」。
- `409/410` ⇒ ⇒ **不可重试** ⇒ ⇒ 必须回 A 取新码。
- 网络层失败（连接超时/拒绝）⇒ ⇒ 退避 **1s → 2s → 4s**，最多 3 次 ⇒ ⇒ 再失败 ⇒ ⇒ 提示「连不上对端」。
- **B 侧轮询** `GET /lan/pair/claim/{claim_id}`：间隔取 `poll_after_ms`（默认 **1500ms**），**总时长不超过 120s**（与码 TTL 同长）⇒ ⇒ 超时 ⇒ ⇒ B 放弃并提示「对方没有确认」。

**限流（入口）**：`POST /lan/pair/claim` **每对端 device.id 每分钟最多 10 次** ⇒ ⇒ 超了 `429`。

---

## 3. 凭据与防重放

### 3.1 身份的两段论（本刀要立住的一条）

| 段 | `x-shadow-device-id` 头的性质 | 谁能判它 |
|---|---|---|
| **绑定密钥之前**（第 0 刀的世界） | **自称**（self-asserted）⇒ ⇒ 对端填什么就是什么 ⇒ ⇒ **可冒用** | 只能判**网段／SSID 条件**（大脑仓 `auth.rs:288` `decide`）⇒ ⇒ **判不了身份** |
| **绑定密钥之后**（第 1 刀的世界） | **可信身份** | 验签通过 ⇒ ⇒ `pair_id` 查到授权表 ⇒ ⇒ 表里的 `peer_device_id` 与头里的**逐字相等** ⇒ ⇒ **这一格才是身份** |

⇒ ⇒ **纪律**：**在第 1 刀之后，`x-shadow-device-id` 头不再是「门」** ⇒ ⇒
**真正的门 ＝ 验签通过 ＋ `pair_id` 在授权表里 ＋ 未吊销 ＋ 未过期 ＋ 头里的 device.id 与表里的逐字相等 ＋ 白名单三维此刻仍然成立 ＋ 能力项匹配**。

⇒ ⇒ **推论（必须写进 UI）**：第 0 刀那道「设备维」在第 1 刀之后**不再是身份保证** ⇒ ⇒
「白名单三维 ＝ 唯一真相源」这句话要补一句：**三维是环境条件；身份由每配对一把密钥承担**（§7 不变量 1）。

### 3.2 密钥：生成、长度、存储

| 项 | 契约 |
|---|---|
| **粒度** | **每配对一把**（一把密钥 ＝ 一个 `pair_id` ⇒ ⇒ B 拿到两把不同的密钥 ＝ 两份独立的授权） |
| **生成方** | **A**（提供方）⇒ ⇒ 因为 A 是入站请求的**验证方** ⇒ ⇒ 密钥由验证方生成 |
| **算法** | **32 字节 CSPRNG** ⇒ ⇒ **64 位小写十六进制**（与仓内 admin token 的做法同族：`shadow-desktop/src-tauri/src/admin_token.rs:100` `generate_token`） |
| **生成位置** | 大脑仓 `src/lan_shared/credential.rs`（**新写**）—— 宿主只负责**存取**，**不自己生成** ⇒ ⇒ 一处实现 |
| **落盘（A 侧）** | 桌面：`<data_root>/lan-shared-pairs.key`，**Unix `0600`**（照 `admin_token.rs:85-94` 的 `write_stored` 写法：`set_permissions(...from_mode(0o600))`）；Windows 靠同目录 ACL |
| **落盘（B 侧）** | 同名两文件，落在应用私有目录；**移动端额外走 Android Keystore** 保护（Dart 侧只拿句柄，不拿明文） |
| **与授权表分离** | **授权表**（`<data_root>/lan-shared-grants.json`）**不含凭据** ⇒ ⇒ 可备份、可进审计、可被人读；**密钥文件**（`lan-shared-pairs.key`）**只含 `pair_id=secret` 逐行** ⇒ ⇒ 两者同目录、不同文件、不同权限 |
| **不落日志** | 任何 `tracing::*`／`println!` **不许**打出密钥、HMAC、票据全文（§8 E12） |
| **不进广播面** | 任何 mDNS TXT 键 **不许**含密钥/码（大脑仓 `advertise.rs:59-65` 已明写这条纪律；桌面 `mdns.rs:209` `sanitize_txt` 在**代码里**保证） |

⚠️ **不继承影子锁的「空即放行」** —— 大脑仓 `src/api/shadow_auth.rs:50-51` 明写 `if expected.is_empty() { return Ok(next.run(req).await); }`
⇒ ⇒ **共享面那一处绝不许出现这个形状** ⇒ ⇒ **配对密钥为空 ⇒ 一律拒绝**（fail-closed，§8 E11）。

### 3.3 轮换与吊销

| 动作 | 触发 | 效果 | 实现落点 |
|---|---|---|---|
| **轮换** | ① 用户显式点「换密钥」；② 配对 TTL 到期自动续期；③ 检测到疑似泄露 | 生成新密钥、**作废旧密钥**、`pair_id` **不变** ⇒ ⇒ 授权范围不变、身份不变 | 大脑仓 `credential.rs` 的 `rotate_pair_secret` |
| **吊销** | 用户显式点「撤销配对」 | `pair_id` 标 `revoked_at`，**立即生效**（不等 TTL）⇒ ⇒ 后续任何请求 `403 pair_revoked` | 授权表那一行 |
| **换网（冻结，非撤销）** | 离开白名单网络 | **授权表条目不删**、密钥不换 ⇒ ⇒ 此刻任何请求都过不了白名单三维（`403 cidr_mismatch`／`ssid_mismatch`／`identity_unavailable`）⇒ ⇒ **回到白名单网络自动恢复** | 第 0 刀既有语义（大脑仓 `auth.rs:288-329` 每次现问网络身份） |
| **严格档（切换项，不在这一刀实现）** | 用户选「离开即彻底撤销」 | 换网即吊销 | 设计稿登记，**本刀不实现**（§10） |

**配对 TTL**：默认 **30 天**（票据 `expires_at`）⇒ ⇒ 到期后请求 `403 pair_expired`；续期＝换密钥（§3.3 轮换第 ② 条）⇒ ⇒ **身份与授权范围都不变**。

### 3.4 请求头格式（五枚，逐字）

```text
x-shadow-device-id:  device-3f2a91c4d0b7e5a8
x-shadow-pair-id:    p-0001
x-shadow-timestamp:  1765716000
x-shadow-nonce:      3f2a91c4d0b7e5a8c1d2e3f4051627384
x-shadow-pair-sig:   9c1d…（64 位小写十六进制）
```

| 头 | 必填 | 形状 | 用途 |
|---|---|---|---|
| `x-shadow-device-id` | **是** | `device-<hex16>` | **自称的**对端标识 ⇒ ⇒ **必须与授权表里的 `peer_device_id` 逐字相等**（§3.1） |
| `x-shadow-pair-id` | **是** | `p-<4 位数字>` | 指哪一把密钥 |
| `x-shadow-timestamp` | **是** | **10 位十进制** Unix 秒 | 时间窗判定（§3.6） |
| `x-shadow-nonce` | **是** | **32 位小写十六进制**（16 字节） | 防重放 |
| `x-shadow-pair-sig` | **是** | **64 位小写十六进制** | HMAC-SHA256 签名（§3.5） |

⚠️ **头名大小写不敏感**（HTTP 语义）⇒ ⇒ 契约用**小写**书写，与既有常量 `HEADER_DEVICE_ID = "x-shadow-device-id"`（大脑仓 `face.rs:35`）同形。

⚠️ **这五枚头与主稿 §2.5 的 `X-Shadow-Pair: <pair_id>:<hmac>`（一枚头）不同** ⇒ ⇒ **本刀取代那一格**，理由见 §9。

### 3.5 签名字符串的**精确构成**（逐字节）

**签名输入（canonical string）** ＝ 以下 9 段，用 **LF（`\n`，0x0A）** 连接，**末尾不加 LF**：

```text
v1\n
{METHOD}\n
{canonical_path}\n
{canonical_query}\n
{body_sha256_hex}\n
{timestamp_dec}\n
{nonce_hex32}\n
{pair_id}\n
{peer_device_id}
```

| 段 | 取值规则（逐字） |
|---|---|
| `v1` | **协议版本字面量**，固定 `"v1"` ⇒ ⇒ 将来换算法时换这一段 |
| `{METHOD}` | HTTP 方法**大写**（`GET`／`POST`） |
| `{canonical_path}` | 请求路径，**不含 query**；必须以 `/` 开头；**逐字**（不做百分号解码、不折叠大小写、不合并多余斜杠）⇒ ⇒ 例：`/lan/infer` |
| `{canonical_query}` | query string：**键按 UTF-8 字节升序排序**，形如 `k=v&k2=v2`；值与键按 RFC 3986 百分号编码、**十六进制字母大写**；**无 query ⇒ 空串**（**不是** `?`） |
| `{body_sha256_hex}` | 请求体字节的 SHA-256，**小写十六进制 64 位**；**空体 ⇒ `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`**（SHA-256 of empty） |
| `{timestamp_dec}` | 与 `x-shadow-timestamp` 头**逐字相同**（10 位十进制，无前导零、无符号） |
| `{nonce_hex32}` | 与 `x-shadow-nonce` 头**逐字相同**（32 位小写十六进制） |
| `{pair_id}` | 与 `x-shadow-pair-id` 头**逐字相同** |
| `{peer_device_id}` | 与 `x-shadow-device-id` 头**逐字相同**（**取自请求头**，不是从表里查 ⇒ ⇒ 表里那一格在**验签之后**才比对） |

**签名值**：

```text
x-shadow-pair-sig = lowercase_hex( HMAC-SHA256( key = pair_secret 的 32 字节原始值, msg = 上面的签名字符串 ) )
```

⚠️ **三条必须钉死的细节**：
1. `pair_secret` 是 **64 位十六进制串**，但 **HMAC 的 key 用它的 32 字节原始值**（先 hex 解码）⇒ ⇒ 双方对「用字符串当 key」的理解必须一致 ⇒ ⇒ **规范：hex 解码后作 key**。
2. **body 的 SHA-256 必须覆盖原始字节**（压缩前的 body）⇒ ⇒ 签名要在**读 body 之前**算 ⇒ ⇒ 实现上先取 body 再重放。
3. **query 必须进签名** ⇒ ⇒ 否则「改 query 不改 body」就能绕过（例：`?model=x` 被改成 `?model=y`）。

**验签顺序（固定，判错先到先报）—— 入口闸 ①–⑨ 步 ＋ 能力闸 ⑩ 步，合称「十步验签」**：

```text
【入口闸（共享面全局 middleware）：第 ①–⑨ 步】
 1. 五枚头缺任何一枚            ⇒ 401 credential_missing
 2. pair_id 查不到              ⇒ 403 pair_not_found
 3. 该 pair 已吊销              ⇒ 403 pair_revoked
 4. 该 pair 已过期              ⇒ 403 pair_expired
 5. |now - timestamp| > 120s    ⇒ 403 timestamp_out_of_window
 6. nonce 已见过（同 pair_id）   ⇒ 403 replayed_nonce
 7. HMAC 不等（常数时间比较）   ⇒ 401 credential_invalid
 8. 头里的 device_id ≠ 授权表里的 ⇒ 403 pair_device_mismatch
 9. 白名单三维不成立             ⇒ 403 （沿用第 0 刀那六枚码，§4.4）

【能力闸（POST /lan/infer 的 handler 内部）：第 ⑩ 步】
10. 能力项未授权                ⇒ 403 capability_not_granted
```

⚠️ **第 ⑩ 步不在入口闸里** —— 入口闸**不认识能力项**（能力词在**请求体**里，入口那一刻读不到）⇒ ⇒ 第 ⑩ 步属**能力闸**（§4.3）⇒ ⇒ **入口闸＝第 ①–⑨ 步，能力闸＝第 ⑩ 步**，两处不许混。

⚠️ **第 7 步用常数时间比较**（仓内既有：大脑仓 `src/api/shadow_auth.rs:69-72` `constant_time_eq`）⇒ ⇒ 别让「猜签名」的人从响应时间读出前缀长度。

⚠️ **第 8 步的码是 `pair_device_mismatch`，不是 `peer_mismatch`** —— 后者是**白名单层**的码（对端不在白名单条目里，第 0 刀既有，`auth.rs:171`）⇒ ⇒ **两码不可合并**（§4.4）。

### 3.6 防重放：时间窗 ＋ nonce 去重缓存

| 项 | 契约 |
|---|---|
| **时间窗** | `|now - timestamp| ≤ 120` 秒 ⇒ ⇒ 超出 ⇒ `403 timestamp_out_of_window`（容忍两端时钟差 120s） |
| **nonce 去重键** | **`(pair_id, nonce)`** ⇒ ⇒ 同一个 nonce 在**不同配对**下互不干扰（但同一配对内重放必被挡） |
| **缓存放在哪一层** | **验签层**（大脑仓新写 `src/lan_shared/credential.rs` 的 `NonceCache`）⇒ ⇒ **不是**路由层、**不是**能力层 ⇒ ⇒ 因为「重不重放」与「请求打到哪条路由」无关 |
| **存活时长** | 条目存活 = **时间窗 × 2 ＝ 240 秒** ⇒ ⇒ 过了时间窗的 nonce 不必再记 |
| **落盘** | 落 `<data_root>/lan-shared-nonces.json`（追加式）；**进程启动时恢复**未过期条目 ⇒ ⇒ **共享面重启不丢防重放能力** |
| **落盘失败** | **不放行失败** ⇒ ⇒ 内存里仍然拦得住（本次进程内）⇒ ⇒ 只在「重启后」有窗口 ⇒ ⇒ 记 `warn`，**不许**静默 |
| **容量上限** | 100000 条 ⇒ ⇒ 超了按插入序淘汰最老的（**先过期的先走**）⇒ ⇒ 内存有界 |

⚠️ **诚实边界**：nonce 缓存落盘是**追加式文件**，**没有**跨机一致性 ⇒ ⇒ 两台 A（同一台机器的两个进程）各自一份 ⇒ ⇒ 但**每台 A 只验自己的入站**，所以不存在两处同时验同一个 pair 的问题。

---

## 4. 能力项授权表

### 4.1 三张表（形状逐字）

**① 白名单条目（第 0 刀既有，**一个字不改**）** —— 大脑仓 `auth.rs:117-138`：

```json
{
  "id": "wl-3f2a91c4d0b7e5a8",
  "peer_device_id": "device-3f2a91c4d0b7e5a8",
  "cidr": "192.168.1.0/24",
  "ssid": "HomeWiFi",
  "require": ["device", "cidr", "ssid"],
  "enabled": true,
  "note": "客厅那台"
}
```

⚠️ **它与票据里的 `pair_id` 是两个池，形状也不同形**：`entries[].id` ＝ 白名单条目 id（**`wl-<device_id>` 形** —— 大脑仓 `suggest_entry` 就是这么生成的，`auth.rs:345`）；`pair_id` ＝ 配对 id（**`p-<4 位数字>` 形**）
⇒ ⇒ **两者命名空间独立、字面形状也不同形** ⇒ ⇒ 闸必须能分辨 ⇒ ⇒ §8 **E1** 专门盯这一格（负控：把 `pair_id` 改成复用 `entries[].id`）。

**② 授权表条目（第 1 刀新增）**：

```json
{
  "pair_id": "p-0001",
  "peer_device_id": "device-3f2a91c4d0b7e5a8",
  "peer_instance_name": "shadow-3f2a91c4",
  "grants": {
    "inference": { "capabilities": ["llm", "embedding"] },
    "files":     { "model_ids": [] },
    "memory":    { "zones": [], "modes": [] },
    "agents":    { "names": [] }
  },
  "issued_at": "2026-12-14T03:42:00Z",
  "expires_at": "2027-01-13T03:42:00Z",
  "revoked_at": null,
  "state": "active"
}
```

**③ `Grants` 形状** —— **沿用主稿 §2.4（2026-12-11 主稿 231-247 行）逐字同形**，四个键一个不少：
`inference`／`files`／`memory`／`agents` ⇒ ⇒ **一份形状两处用**，不许各写一套。

### 4.2 四档能力 ↔ 路由映射（**这一刀只落地第一行**）

**能力词表 ＝ 大脑仓 `src/lobes/manifest.rs:92-106` 的 `Capability::ALL`（11 枚）**，序列化形状是**小写**（`manifest.rs:7` `#[serde(rename_all = "lowercase")]`），
其中两枚有**显式改名**（`manifest.rs:22` `image_gen`、`manifest.rs:38` `video_gen`）⇒ ⇒ **拼写不许自造**。

| # | 能力词 | 共享面路由（第 1 刀） | 内部落到大脑仓哪条 | 门型（脑面那侧） | 本刀 |
|---|---|---|---|---|---|
| 1 | `llm` | `POST /lan/infer` | `/v1/chat/completions`（`manifest.rs:51`） | **owner**（`door_policy.txt:318`） | ✅ **落地** |
| 2 | `asr` | `POST /lan/infer` | `/v1/audio/transcriptions`（`:52`） | auto（`door_policy.txt:312` `/v1/* auto`） | 留位 |
| 3 | `tts` | `POST /lan/infer` | `/v1/audio/speech`（`:53`） | auto | 留位 |
| 4 | `vad` | `POST /lan/infer` | `/v1/audio/vad`（`:54`） | auto | 留位 |
| 5 | `rerank` | `POST /lan/infer` | `/v1/rerank`（`:55`） | auto | 留位 |
| 6 | `embedding` | `POST /lan/infer` | `/v1/embeddings`（`:56`） | auto | 留位 |
| 7 | `vision` | `POST /lan/infer` | `/v1/vision/detect`（`:57`） | auto | 留位 |
| 8 | `forecast` | `POST /lan/infer` | `/v1/forecast`（`:58`） | auto | 留位 |
| 9 | `image_gen` | `POST /lan/infer` | `/v1/images/generations`（`:59`） | auto | 留位 |
| 10 | `video_gen` | — | **空串**（`manifest.rs:65`）⇒ ⇒ neuron 那条链**没有这条路** | — | **不暴露**（§4.3） |
| 11 | `translation` | `POST /lan/infer` | `/v1/chat/completions`（`manifest.rs:70`，与 `llm` **同一条路由**，语义不同） | owner | 留位 |

⚠️ **`video_gen` 那一格是硬的**：`manifest.rs:60-64` 明写「空串 ＝ neuron 那一侧没有这条路 ⇒ 不许编一条路由（编了就是『界面说能调、调用必失败』）」
⇒ ⇒ **共享面不许把 `video_gen` 列进能力摘要**（能力摘要来自 `served_capabilities()`，不是 `as_route()`）⇒ ⇒ §8 F2 盯这一格。

⚠️ **`translation` 与 `llm` 同一条路由** ⇒ ⇒ **授权表里只写 `llm` 就能调到翻译那条** ⇒ ⇒ 这是**既有语义**（`manifest.rs:40-45`）⇒ ⇒ **第 1 刀不改** ⇒ ⇒ 但**必须在 UI 上写清**：勾了「聊天」也包含「翻译」⇒ ⇒ 登记在 §10「仍然欠着」里（第 2 刀再拆）。

**第 1 刀落地的路由清单（共享面上）**：

```text
GET  /lan/status          （第 0 刀既有，大脑仓 `face.rs:130`）
GET  /lan/peers           （第 0 刀既有，大脑仓 `face.rs:131`）
POST /lan/pair/claim      （新）
GET  /lan/pair/claim/{claim_id}  （新）
POST /lan/infer           （新，**唯一的能力路由**）
```

⚠️ **共享面**只挂 `/lan/*` ⇒ ⇒ **不挂** `/v1/*`、`/hippocampus/*`、`/shadow/v1/*`、`/api/encephalon/*`
⇒ ⇒ 「不得把共享推理做成对外通用推理 API」被**结构性地**保证（§7 不变量 6、§8 F1）。
⇒ ⇒ **脑面那张路由表一个字都不改** ⇒ ⇒ owner 门（`door_policy.txt:318`）、admin 门（`:216`）**都不动**。

### 4.3 判定点在哪一层（逐条回答）

| 问题 | 答案 | 理由 |
|---|---|---|
| **未授权能力在哪一层判掉？** | **能力路由的 handler 内部**（`POST /lan/infer` 里），**不是**在「请求进共享面时」 | 请求进共享面时**还不知道要哪项能力** —— 能力词在**请求体**的 `capability` 字段里 ⇒ ⇒ 入口闸那一刻读不到 |
| **那入口闸判什么？** | 身份 ＋ 凭据 ＋ 白名单三维（§3.5 的**第 ①–⑨ 步**） | 入口闸**不认识能力项**（第 0 刀那道门就是纯身份门，大脑仓 `face.rs:65-86`）⇒ ⇒ **第 ⑩ 步（能力项）在能力闸**，不在入口闸 |
| **能力闸判什么？** | **授权表里这对端的 `grants.inference.capabilities` 是否包含请求的 `capability`** | ⇒ ⇒ **不许信请求体说「我就是这一档」就算** ⇒ ⇒ 判据是**表** |
| **能力路由注册时判？** | **不判** | 注册时只知道「有哪些路由」，不知道「谁调」 ⇒ ⇒ 注册时判 = 把授权表读进路由表 ⇒ ⇒ **做不到，也不该做** |
| **推理内部转发时，要不要再过一次门？** | **要** —— 但**过的是 A 自己的 owner 门**，用 **A 自己的内部凭据**，**不是** B 的配对密钥 | 主稿 §5.2.2 明写「配对密钥绝不能当 admin 用：它只过共享闸，不递到 owner 门那一层」⇒ ⇒ **B 的密钥绝不越过共享面** |

⚠️ **一条要钉死的推论**：`POST /lan/infer` 的 handler **内部转发**到大脑仓自己的推理路径 ⇒ ⇒ **它必须用 A 进程内的内部凭据**（主人门那一档）⇒ ⇒
**共享面在 A 进程内**（大脑仓 `face.rs:194` 就在 A 进程里）⇒ ⇒ **这条转发是同进程调用，不走网络** ⇒ ⇒ **不会二次触发 owner 门** ⇒ ⇒ 但**契约要求**：转发时**显式带上 A 的内部凭据**，不许「靠同进程就省了」（那是把安全性押在部署细节上）。

### 4.4 错误码表（**全部**）

**A. 第 0 刀既有六枚（一字不改，来源：大脑仓 `auth.rs:167-175`）**：

| HTTP | `reason` | 中文 `error` |
|---|---|---|
| 403 | `no_entry` | 当前网络不在共享白名单 |
| 403 | `entry_disabled` | 共享白名单条目已停用，共享已暂停 |
| 403 | `peer_mismatch` | 对端设备未授权 |
| 403 | `cidr_mismatch` | 当前网络不在共享白名单 |
| 403 | `ssid_mismatch` | 当前网络不在共享白名单 |
| 403 | `identity_unavailable` | 读不到当前网络身份（`ssid`／`cidr`／其它） |

⚠️ **`peer_mismatch` 与 `pair_device_mismatch` 是两件事，不许合并**：前者＝**白名单层**（对端不在白名单条目里，第 0 刀既有码，来源 `auth.rs:171`）；后者＝**凭据层**（请求头里的 device.id 与这把配对**绑定的对端**不是同一台）。

**B. 第 1 刀新增（**一律带独立前缀域，不与既有六枚同义**）**：

| HTTP | `reason` | 中文 `error` | 判定层 |
|---|---|---|---|
| 400 | `bad_request` | 请求体格式不对 | handler |
| 400 | `code_invalid` | 配对码不对 | 配对 |
| 400 | `capability_unknown` | 未知的能力项 | 能力闸 |
| 401 | `credential_missing` | 未携带配对凭据 | 验签层 |
| 401 | `credential_invalid` | 配对凭据签名不对 | 验签层 |
| 403 | `pair_not_found` | 找不到这把配对 | 验签层 |
| 403 | `pair_revoked` | 这把配对已被撤销 | 验签层 |
| 403 | `pair_expired` | 这把配对已过期 | 验签层 |
| 403 | `timestamp_out_of_window` | 请求时间戳超出允许窗口 | 验签层 |
| 403 | `replayed_nonce` | 检测到重放请求 | 验签层 |
| 403 | `pair_device_mismatch` | 这把配对绑定的对端不是请求头里这台设备 | 验签层 |
| 403 | `capability_not_granted` | 这项能力没有授权给对端 | 能力闸 |
| 403 | `memory_read_only` | 记忆区 v1 只给读 | 能力闸（第 2 刀预留） |
| 200※ | `owner_denied` | 对方拒绝了这次配对 | 配对（**只在轮询响应体里出现**，见 §2.6） |
| 200※ | `claim_expired` | 这次认领已过期 | 配对（**只在轮询响应体里出现**，见 §2.6） |
| 200※ | `claim_not_found` | 认领不存在（**只在轮询响应体里出现**，见 §2.5／§2.6） | 配对 |
| 409 | `code_used` | 配对码已被使用 | 配对 |
| 410 | `code_expired` | 配对码已过期 | 配对 |
| 429 | `too_many_claims` | 尝试过于频繁，请稍后再试 | 配对 |
| 503 | `capability_unavailable` | 本机此刻不服务这项能力 | handler |

⚠️ **带 ※ 的三个 reason 不是 HTTP 错误码** —— 它们**只出现在轮询响应体里**：`GET /lan/pair/claim/{claim_id}` **恒回 HTTP 200** ＋ `state` 字段（`denied`／`expired`／`unknown`）＋ `reason` ⇒ ⇒ **§2.6 那张表的 200 口径为准** ⇒ ⇒ 其余行才是「HTTP 状态码 ＝ 那一行第一列」的错误码。
⚠️ **「本刀任何配对路由都不产生 HTTP 404」** —— `claim_id` 不存在／乱填也走 200 ＋ `state: "unknown"` ＋ `reason: "claim_not_found"` ⇒ ⇒ **`claim_not_found` 全仓只有一个含义**（＝轮询时服务端不认这个 claim）⇒ ⇒ 不再与「HTTP 层的 404」二义。

⚠️ **响应体形状全仓统一**：`{"error": "<中文>", "reason": "<机器代号>"}` ⇒ ⇒
**第 0 刀已定**（大脑仓 `face.rs:50-63`）⇒ ⇒ 第 1 刀**复用** ⇒ ⇒ **一处定义、两处用**（桌面端单测 `lan_shared/mod.rs:306-322` 已断言这两格）。

---

## 5. 审计

### 5.1 字段（第 0 刀那张表的**扩展**，不是替换）

第 0 刀的 §2.4 已有六格（actor／at／network／capability／action／result）⇒ ⇒ **第 1 刀在这六格之外加四格**（`reason`／`pair_id`／`request_id`／`model`）⇒ ⇒ **本刀共十格**：

| 字段 | 类型 | 本刀落点 |
|---|---|---|
| `at` | RFC3339 UTC | 判定时刻 |
| `actor` | `String` | 对端 `device.id`（**不是 IP**）—— 第 0 刀既有口径 |
| `action` | `String` | `"pair_claim"`／`"pair_decide"`／`"pair_revoke"`／`"infer"` |
| `capability` | `String?` | 这次用到的能力词；`"pair_*"` 那些为 `null` |
| `result` | `String` | `"allowed"`／`"denied"` |
| **`reason`** | `String?` | **新增** ⇒ ⇒ 拒绝时给 `reason` 码（§4.4） |
| `network` | `Object` | `{"kind":"wifi","ssid":"HomeWiFi","cidr":"192.168.1.0/24","ssid_present":true}` —— **拿不到的维写「读不到」**，不写空串冒充「无」（第 0 刀既有口径） |
| **`pair_id`** | `String?` | **新增** ⇒ ⇒ 审计能追到「哪一把配对」 |
| **`request_id`** | `String?` | **新增** ⇒ ⇒ 与 `/lan/infer` 响应的 `request_id` 逐字相同 ⇒ ⇒ 能从审计追到响应 |
| **`model`** | `String?` | **新增**（仅 `infer`）⇒ ⇒ 知道这次用了哪个模型 |

### 5.2 落在哪台机器上

⇒ ⇒ **落在 A（提供方）那台机器上**，**只有 A 落**。

| 项 | 决定 | 理由 |
|---|---|---|
| 谁落 | **A**（提供方） | 「授权判定」发生在 A ⇒ ⇒ 「授权给谁、结果如何」只有 A 知道 ⇒ ⇒ B 侧落的那份**只能证明『我被允许』**，不能证明「谁给了什么」 |
| B 侧落不落 | **不落** | ⇒ ⇒ 免得两台机器各有一份、互相矛盾 |
| 落盘路径 | `<data_root>/lan-shared-audit.jsonl`（**追加式 JSONL**，一行一条） | 与 `lan-shared.json`／`lan-shared-pairs.key` **同目录、不同文件** ⇒ ⇒ 审计文件**不含凭据** ⇒ ⇒ 可以被备份 |
| 审计里**不许**有 | `pair_secret`／`x-shadow-pair-sig`／**配对码明文**／nonce | ⇒ ⇒ 与 `check-secret-plaintext.mjs` 的纪律一致 ⇒ ⇒ §8 F9 盯这一格 |
| 码在审计里怎么留 | **打码**（`"482***"`） | ⇒ ⇒ 屏幕共享不漏码 |

### 5.3 审计的**消费**（本刀不做）

第 0 刀明写「本刀**只落记录**，不建消费界面 ⇒ ⇒『审计可查』是第 1 刀的事」（第 0 刀专章 §2.4 第 124 行）
⇒ ⇒ **第 1 刀落记录 ＋ 提供一个只读查询**（`GET /lan/audit?limit=100`，**只返回本机自己落的**、**只返回不含凭据的行**）⇒ ⇒ 界面留给第 2 刀。

---

## 6. 两端调用面

### 6.1 桌面端：Tauri 命令（**逐个列出**）

**已有 7 条（第 0 刀；后端定义 `shadow-desktop/src-tauri/src/lib.rs:893-935`，注册 `:520-526`；前端封装 `shadow-desktop/src/lib/lanSharedClient.ts:54-86`）**：

| 命令名 | 参数 | 返回 | 前端函数 |
|---|---|---|---|
| `lan_shared_status` | 无 | `LanSharedStatus` | `lanSharedStatus()` |
| `lan_shared_set_enabled` | `enabled: boolean` | 无 | `lanSharedSetEnabled(enabled)` |
| `lan_shared_identity` | 无 | `LanSharedIdentity` | `lanSharedIdentity()` |
| `lan_shared_list` | 无 | `LanSharedEntry[]` | `lanSharedList()` |
| `lan_shared_add_current_peer` | `peerDeviceId: string`, `peerName?: string` | `LanSharedEntry[]` | `lanSharedAddCurrentPeer(peerDeviceId, peerName?)` |
| `lan_shared_remove` | `entryId: string` | 无 | `lanSharedRemove(entryId)` |
| `lan_shared_browse` | `timeoutMs: number` | `LanSharedPeer[]` | `lanSharedBrowse(timeoutMs)` |

**新增 6 条（第 1 刀）**：

| 命令名 | 参数 | 返回 | 语义 |
|---|---|---|---|
| `lan_shared_pair_begin` | `ttlSeconds?: number` | `PairBegin` | 生成一次性码（**本地**，不发网络） |
| `lan_shared_pair_claims` | 无 | `PairClaim[]` | 本机待确认的认领 |
| `lan_shared_pair_decide` | `claimId: string`, `decision: string`, `grants?: Grants` | 无 | 人工确认 ＋ 能力勾选 |
| `lan_shared_pair_list` | 无 | `PairGrant[]` | 已建立的配对（授权表） |
| `lan_shared_pair_revoke` | `pairId: string` | 无 | 吊销一把配对 |
| `lan_shared_peer_infer` | `peerDeviceId: string`, `capability: string`, `body: object` | `LanInferResult` | **消费侧客户端**（第 0 刀缺的那一格：③「没有任何客户端代码向对端共享面发请求」） |

⚠️ **`lan_shared_peer_infer` 是本刀补上的最关键一格** ⇒ ⇒ 它是 **B 侧**发起请求的那一跳 ⇒ ⇒ 内部必须**按 §3.5 签名** ⇒ ⇒
**B 侧的签名代码必须与 A 侧的验签代码同源** ⇒ ⇒ **签名字符串构造住在大脑仓 `credential.rs`**，两端**都**调它 ⇒ ⇒ 一处实现 ⇒ ⇒ **不许两端各写一份**（§8 G3 盯这一格）。

### 6.2 移动端：**既有那条通道**

**通道**：`com.ibloc.shadow/encephalon_runtime`（**既有**，Kotlin `MainActivity.kt:56` 定义、Dart `lan_shared.dart:227-228` 引用）
**方法**：`lanShared`（**既有约定**，Dart 侧 `lan_shared.dart:415-437` 已写死载荷形状）

⚠️ **缺口 ⑥ 的实读结论**：**Kotlin 侧 `lanShared` 零命中** —— `MainActivity.kt` 的 `when (call.method)`（`:855`）里有 `"networkIdentity"`（`:869-873`），**没有** `"lanShared"`
⇒ ⇒ Dart 侧调 `lanShared` **必然抛 `MissingPluginException`** ⇒ ⇒ 而 Dart 侧 `setEnabled` 把它**静默吞掉**（`lan_shared.dart:277-283`）⇒ ⇒ **「启停共享面」那一跳断在 Kotlin 侧**，且**失败长得像成功**。
⇒ ⇒ **第 1 刀必须在 Kotlin 侧补上 `"lanShared"` 分支**（§8 G2 专门盯这一格）。

**Kotlin 侧 `lanShared` 的 op 名单（新增部分，与 Dart 逐字一致）**：

| op | 入参 | 返回 |
|---|---|---|
| `setEnabled` | `{"enabled": bool}` | `{"enabled": bool}` |
| `status` | — | `{"enabled": bool, "port": int?, "peers": [...]}` |
| `list` | — | `{"entries": [...]}` |
| `addCurrentPeer` | `{"peerDeviceId": String}` | 同 `list` |
| `remove` | `{"entryId": String}` | 同 `list` |
| `browse` | `{"timeoutMs": int}` | `{"peers": [...]}` |
| **`pairBegin`** | `{"ttlSeconds": int?}` | `{"code": String, "expires_at": String, "ttl_seconds": int}` |
| **`pairClaims`** | — | `{"claims": [...]}` |
| **`pairDecide`** | `{"claimId": String, "decision": String, "grants": Object?}` | `{"ok": bool}` |
| **`pairList`** | — | `{"grants": [...]}` |
| **`pairRevoke`** | `{"pairId": String}` | `{"ok": bool}` |
| **`peerInfer`** | `{"peerDeviceId": String, "capability": String, "body": Object}` | `{"result": Object}` |

⚠️ 前六条 op 是 **Dart 侧已写死的既有约定**（`lan_shared.dart:420-425`）⇒ ⇒ **Kotlin 必须按这份清单实现**，不是反过来。

### 6.3 两端共用的 JSON 数据结构（**键名逐个列出**）

**① `LanSharedEntry`（白名单条目，三端逐字同形）**
`id`｜`peer_device_id`｜`cidr`｜`ssid`｜`require[]`｜`enabled`｜`note`
⇒ 大脑仓 `auth.rs:117-138`（Rust）｜Dart `lan_shared.dart:91-99`（`toJson`）｜TypeScript `lanSharedClient.ts:28-36`

**② `LanNetworkIdentity`（网络身份）**
`ssid`｜`cidr`｜`kind`｜`device_id`
⇒ Dart `lan_shared.dart:146-151`｜Rust `identity.rs:71-82`（`NetworkIdentity`：`device_id`／`ssid`／`cidr`／`kind`）｜Kotlin `NetworkIdentityBridge.kt:77` 返回 `{ ssid, cidr, kind, device_id }`

**③ `LanSharedStatus`（桌面）**
`running`｜`addr`｜`identity{device_id,ssid,cidr,kind}`｜`entries`｜`sharing_enabled`
⇒ 桌面 `lan_shared/mod.rs:62-73`｜TS `lanSharedClient.ts:38-44`
⚠️ **共享面自己那份**（大脑仓 `face.rs:98-106`）字段名**不同**：`device_id`｜`kind`｜`ssid_present`｜`cidr`｜`entries`｜`capabilities`
⇒ ⇒ **两个形状不许混**（一个是「本机状态」，一个是「对端看到的状态」）⇒ ⇒ §8 G3 盯这一格。

**④ `LanSharedPeer`（mDNS 扫到的对端）**
`name`｜`host`｜`port`｜`device_id`｜`capabilities[]`
⇒ 桌面 `lan_shared/mod.rs:207-213`｜TS `lanSharedClient.ts:46-52`
⚠️ **`capabilities` 是能力摘要**，来自 mDNS TXT（大脑仓 `advertise.rs:80` 的 `"caps"` 键）⇒ ⇒ **只放能对外服务的能力词**（`:65` 的 `video_gen` 那一格不出现）⇒ ⇒ **不含凭据**。

**⑤ `PairClaim`（新增）**
`claim_id`｜`code_masked`｜`peer_device_id`｜`peer_name`｜`requested[]`｜`state`｜`created_at`｜`expires_at`

**⑥ `PairGrant`（新增，授权表一行）**
`pair_id`｜`peer_device_id`｜`peer_instance_name`｜`grants`｜`issued_at`｜`expires_at`｜`revoked_at`｜`state`

**⑦ `Grants`（新增）**
`inference{capabilities[]}`｜`files{model_ids[]}`｜`memory{zones[],modes[]}`｜`agents{names[]}`

**⑧ `LanInferRequest`（新增，`POST /lan/infer` 请求体）**

| 键 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `capability` | `String` | **是** | 能力词，§4.2 那 11 枚之一 |
| `model` | `String?` | 否 | 不给 ⇒ 用本机默认模型 |
| `input` | `Object` | **是** | **不是**通用 OpenAI 形状（§6.4） |
| `params` | `Object?` | 否 | `{"temperature":0.7,"max_tokens":512}` |
| `timeout_ms` | `u64?` | 否 | 默认 30000，上限 120000 |

**⑨ `LanInferResult`（新增，成功响应）**

| 键 | 类型 | 说明 |
|---|---|---|
| `request_id` | `String` | 与审计里的 `request_id` 逐字相同 |
| `capability` | `String` | 回带 |
| `model` | `String` | 实际用的模型 |
| `output` | `Object` | `{"text": "...", "finish_reason": "stop"}` |
| `usage` | `Object` | `{"prompt_tokens":12,"completion_tokens":34,"total_tokens":46}` |
| `latency_ms` | `u64` | |
| `served_by` | `String` | **A 的** device.id |

### 6.4 `POST /lan/infer` 的**请求/响应形状**（这一刀唯一的落地能力）

**请求**：

```json
{
  "capability": "llm",
  "model": "qwen3-8b",
  "input": { "messages": [ { "role": "user", "content": "你好" } ] },
  "params": { "temperature": 0.7, "max_tokens": 512 },
  "timeout_ms": 30000
}
```

**响应 200**：

```json
{
  "request_id": "inf-7c1d9a2b4e6f8a10",
  "capability": "llm",
  "model": "qwen3-8b",
  "output": { "text": "你好！", "finish_reason": "stop" },
  "usage": { "prompt_tokens": 12, "completion_tokens": 34, "total_tokens": 46 },
  "latency_ms": 812,
  "served_by": "device-3f2a91c4d0b7e5a8"
}
```

**响应 4xx**（**沿用 §4.4 的两格形状**）：

```json
{ "error": "这项能力没有授权给对端", "reason": "capability_not_granted", "request_id": "inf-7c1d9a2b4e6f8a10" }
```

⚠️ **`input` **不是**通用 OpenAI `messages` 形状的直译** —— 它是**按能力档分派**的载荷（`llm` 档带 `messages`，`embedding` 档带 `input` 字符串数组，`asr` 档带 `audio_base64`）
⇒ ⇒ **这一条就是「不得把共享推理做成对外通用推理 API」在数据形状上的保证** ⇒ ⇒ §8 F1 盯路由面、§8 F3 盯能力映射。

---

## 7. 边界与不变量（**逐条，都可被闸钉住**）

| # | 不变量 | 依据 |
|---|---|---|
| 1 | **白名单三维是环境条件；身份由「对端 device.id ＋ 每配对一把密钥」承担** ⇒ ⇒ **SSID 可被 evil-twin 冒充**（主稿 616 行）⇒ ⇒ 三维**不能单独**当身份 | §3.1；大脑仓 `auth.rs:288` |
| 2 | **共享面独立监听、不宽绑脑面**：脑面只听回环 ＋ 端口 0（桌面单测 `lan_shared/mod.rs:229-234`）；共享面另起 listener、另拿端口、**默认关** | 大脑仓 `face.rs:194`（`bind("0.0.0.0:0")`）、`:219`（`is_shared_face_enabled` 读 `mds_discovery.enabled` 默认 false） |
| 3 | **mDNS TXT 不含凭据**：TXT 只放 `device_id`／`instance_type`／`port`／`caps` | 大脑仓 `advertise.rs:59-65`（纪律）、`:72-81`（实际写入的四个键）；桌面 `mdns.rs:209` `sanitize_txt`（**代码里**保证） |
| 4 | **记忆 v1 只给读**：`grants.memory.modes` 只允许 `["read"]` ⇒ ⇒ 出现 `write` 即违约 | 主稿 §5.3；§8 F6 |
| 5 | **离开白名单网络即不共享、回到即恢复**（**冻结而非撤销**）⇒ ⇒ 条目**不删**、密钥**不换** | 大脑仓 `auth.rs:288-329`（每次现问网络身份）；第 0 刀专章 §3 |
| 6 | **不得把共享推理做成对外通用推理 API** ⇒ ⇒ 共享面**只挂 `/lan/*`** ⇒ ⇒ **不挂** `/v1/*`／`/hippocampus/*`／`/shadow/v1/*`／**`/api/encephalon/*`** | §4.2；§8 F1 |
| 7 | **配对码只在带外走**（屏幕／二维码）⇒ ⇒ **不进 mDNS** | §2.2；§8 E2 |
| 8 | **A 侧必须有人工确认**（码对了不自动连）⇒ ⇒ **能力勾选发生在 A 侧** | §2.4；§8 E3 |
| 9 | **配对密钥为空 ⇒ 一律拒绝**（**不继承影子锁「空即放行」**） | 大脑仓 `src/api/shadow_auth.rs:50-51`；§8 E11 |
| 10 | **B 的配对密钥绝不当 admin 用** ⇒ ⇒ 它只过共享面，**不递到 owner 门那一层** | 主稿 §5.2.2；§4.3 |
| 11 | **授权表不含凭据** ⇒ ⇒ 审计能读授权、审计读不到密钥 | §3.2；§8 F9 |
| 12 | **共享默认关**、自报只在显式开启后发生 | 大脑仓 `face.rs:219`；桌面 `lan_shared/face.rs:104-109`（`if enabled { advertise_brain_at(...) }`） |

---

## 8. 验收判据清单（第 1 刀要在闸里新增什么）

### 8.1 闸的现状与处置

| 项 | 现状 | 本刀处置 |
|---|---|---|
| 既有闸 | `scripts/check-lan-shared-auth.mjs`，`RULE_COUNT = 30`（第 60 行），四组：A 三维(8)／B 独立面(6)／C 身份与自报(9)／D 口径(7)；`--self-test` 33/33 | **扩组，不新起闸** ⇒ ⇒ 新增 **E 组（配对与凭据，12 条）** ＋ **F 组（能力与审计，9 条）** ＋ **G 组（两端调用面，4 条）** ⇒ ⇒ `RULE_COUNT` 30 → **55** |
| 判据对象形状 | `{ id, group, what, file, check(sources) ⇒ 失败原因数组 }`（第 130-131 行）⇒ ⇒ **纯函数** ⇒ ⇒ 自检能喂合成夹具 ⇒ ⇒ 自检不会恒绿 | 新判据**沿用同一形状** ⇒ ⇒ 自检按同一套路加变异用例 |
| 退出码 | **0 绿 / 1 红 / 2 判不了**（源没读全 ⇒ ≠ 没问题） | 不变 ⇒ ⇒ **并写死：判据对象所在仓的源读不全 ⇒ ⇒ 退出码必须是 `2`（判不了），绝不许降成 `0`**（见本节下方那条纪律） |

⚠️ **「判不了」这一档必须留** ⇒ ⇒ 第 1 刀要**新收 6 个源键** ⇒ ⇒ 读不到任一个 ⇒ ⇒ **EXIT=2**，不是 EXIT=0：

| 源键 | 文件 | 性质 | 谁写／为什么是它 |
|---|---|---|---|
| `brainPairing` | 大脑仓 `src/lan_shared/pairing.rs` | **新写** | 配对状态机（一次性码、认领、人工确认、票据）—— E1／E3／E4 的落点 |
| `brainGrants` | 大脑仓 `src/lan_shared/grants.rs` | **新写** | 授权表形状 ＋ 能力判定 ＋ 审计行构造 —— F2／F3／F6／F7／F9 的落点 |
| `brainCredential` | 大脑仓 `src/lan_shared/credential.rs` | **新写** | 签名字符串、验签十步（**＝入口闸九步 ＋ 能力闸一步**，§3.5 ＋ §4.3）、nonce 缓存 —— E5–E12／F8 的落点 |
| `brainManifest` | 大脑仓 `src/lobes/manifest.rs` | **既有**（第 0 刀之前就在，master `0b1a79c`） | 能力词表与路由映射的**唯一真相源**（`Capability::ALL`，`:92-106`；`as_route()`，`:49-71`）—— **F2／F3 的对照源** |
| `brainShadowAuth` | 大脑仓 `src/api/shadow_auth.rs` | **既有**（master `0b1a79c`） | 「空密钥 ⇒ 放行」那个形状的**反面对照源**（`:50-51`）—— E11 靠它区分「影子锁那一处（就是放行）」与「共享面那一处（不许放行）」 |
| `docContract` | `docs/superpowers/architecture/2026-12-14-lan-shared-inference-contract.md` | **本文** | D 组口径判据的读法来源（本文即契约本体） |

⇒ ⇒ **这 6 个源键必须进 `collect()` 的 `CRITICAL` 名单** ⇒ ⇒ 缺任一个 ⇒ ⇒ **EXIT=2**（不是 0）。
⇒ ⇒ ⚠️ **既有闸的 `collect()`（`:652-681`）目前没有 `brainManifest`**（只有 `brainAuth`／`brainIdentity`／`brainFace`／`brainSurface`／`brainMdnsAdvertise`／`brainConfig`／`brainCargo`）⇒ ⇒ **不补它，F2／F3 就永远判不到「能力词表到底比没比过」** ⇒ ⇒ 那就是「EXIT=0 掩盖了没比过」⇒ ⇒ **本刀必须补**。

⚠️ **退出码这一格写死（不可降格）** —— **判据对象所在仓的源读不全 ⇒ ⇒ 退出码必须是 `2`（判不了）**，**绝不允许降成 `0`** ⇒ ⇒ 「按 side 打『判不了』标 ＋ EXIT=0」**不成立** —— 那正是「**EXIT=0 掩盖了没比过**」。
⇒ ⇒ **允许的是报告方式，不是结论**：闸可以在报告里逐条列出「哪几条判不了／哪个源键没读到／读到了哪几面」；桌面端那套「**按 side 标注判不了**」**可以采用**，但它必须**与 EXIT=2 同时出现** —— 它是**报告方式**，**不能替代退出码**。
⇒ ⇒ **判据**：一份闸输出里如果出现「某 side 判不了」而退出码是 `0` ⇒ ⇒ **那把闸判红**（§8.5 的正控 **P3** 就是这一格：大脑仓读不到 ⇒ **EXIT=2**，不是 0）。

### 8.2 E 组：配对与凭据（12 条）

| id | 钉什么 | **判据对象（扫哪个文件／源键）** | **正控（现状）** | **负控（改什么 ⇒ 判红）** |
|---|---|---|---|---|
| **E1** | `pair_id` 与白名单条目 `id` 是**两个池**、**不同形** | `brainGrants`（授权表的 `pair_id` 字段）＋ `brainPairing`（票据里的 `pair_id`） | 两处**分开且不同形**（`p-0001` vs `wl-<device_id>`） | 把 `pair_id` 改成复用 `entries[].id` ⇒ ⇒ **E1 红**，EXIT=1 |
| **E2** | 配对码**不进 mDNS**：TXT 键集合里不许有 `code`／`pair_code`／`otp`／`pin` | `brainMdnsAdvertise`（大脑仓 TXT 构造）＋ `deskMdns`（桌面 `sanitize_txt`） | TXT 只有四个键 | 往 `advertise.rs` 的 TXT 里 `insert("pair_code", ...)` ⇒ ⇒ **E2 红** |
| **E3** | 配对**必须有人工确认**：存在「决策」入口，且**没有**「码对了自动通过」的形状 | `brainPairing`（决策入口）＋ `deskLan`（桌面 `lan_shared/pairing.rs`） | 有 `pair_decide` 决策入口 | 把 `pair_decide` 改成「码对了自动 approve」⇒ ⇒ **E3 红** |
| **E4** | 配对码**一次性** ＋ **TTL ≤ 120s** | `brainPairing`（TTL 常量 ＋ 「用掉即废」标记） | TTL 常量 120 ＋ 「用掉即废」 | 把 TTL 常量改成 600 ⇒ ⇒ **E4 红** |
| **E5** | 请求头**五枚齐全**：device-id／pair-id／timestamp／nonce／pair-sig | `brainCredential`（五枚头常量 ＋ 读取处） | 五枚都在 | 从头常量里删掉 nonce 那一枚 ⇒ ⇒ **E5 红** |
| **E6** | 签名字符串**含 body 摘要**（body 改了签名必变） | `brainCredential`（签名字符串构造） | 串里有 body_sha256 | 从签名字符串里去掉 body 摘要段 ⇒ ⇒ **E6 红** |
| **E7** | 签名字符串**含 query** | `brainCredential`（签名字符串构造） | 串里有 canonical_query | 去掉 query 段 ⇒ ⇒ **E7 红** |
| **E8** | 签名字符串**按固定顺序 9 段**（v1／method／path／query／body／ts／nonce／pair_id／device_id） | `brainCredential`（九段拼接顺序） | 顺序固定 | 把 timestamp 段与 nonce 段**对调** ⇒ ⇒ **E8 红** |
| **E9** | 时间窗**有界**（≤120s） | `brainCredential`（窗口常量 ＋ 比较处） | 有窗口常量 120 | 把窗口改成 3600 ⇒ ⇒ **E9 红** |
| **E10** | nonce 去重缓存**存在** ＋ **按 (pair_id, nonce) 记** ＋ **落盘跨重启不丢** | `brainCredential`（`NonceCache` ＋ 启动恢复处） | 有 `NonceCache` ＋ 启动时从盘上恢复 | 把 nonce 检查整段删掉 ⇒ ⇒ **E10 红** |
| **E11** | **密钥为空 ⇒ 拒绝**（不继承影子锁「空即放行」） | `brainCredential` ＋ `brainFace` ＋ `deskLan`（共享面那一族）＋ `brainShadowAuth`（**反面对照源**） | 共享面那一族是 fail-closed | 在共享面那一族加一句「空密钥 ⇒ 放行」⇒ ⇒ **E11 红** |
| **E12** | 密钥**不进日志**：共享面那一族不许把密钥/HMAC/票据全文打出来 | `brainCredential` ＋ `brainGrants` ＋ `deskLan`（日志语句） | 无泄露形状 | 加一行 `println!("{secret}")` ⇒ ⇒ **E12 红** |

### 8.3 F 组：能力与审计（9 条）

| id | 钉什么 | **判据对象（扫哪个文件／源键）** | **正控** | **负控（改什么 ⇒ 判红）** |
|---|---|---|---|---|
| **F1** | 共享面**不得对外注册** `/v1/`、`/hippocampus/`、`/shadow/v1/`、**`/api/encephalon/`** 路由（**LAN 面上不许出现这些路径** —— **四个前缀一个都不能少**，§4.2 列的就是这四个）⇒ ⇒ §4.3 那条**内部转发**（A 进程内、用 A 自己的内部凭据）**不算违规** | `brainFace` ＋ `brainPairing` ⇒ ⇒ **只扫路由注册处**（`.route("…")` 的字面量），**不扫进程内调用处** | 共享面只注册 `/lan/*` | 给共享面 `route("/v1/chat/completions", ...)`（**外部注册**）⇒ ⇒ **F1 红**；或 `route("/api/encephalon/...", ...)` ⇒ ⇒ **F1 红**（**这一条就是「不得做成对外通用推理 API」的牙齿**） |
| **F2** | 能力词表与大脑仓 `Capability::ALL` **同源**：11 枚，`image_gen`／`video_gen` **拼写一致** | `brainManifest`（**对照源**）＋ `brainGrants`（第 1 刀那侧的能力词表） | 11 枚拼写一致 | 把第 1 刀那侧写成 `imagegen` ⇒ ⇒ **F2 红** |
| **F3** | 每项能力都有**路由映射**，且 `video_gen` **不暴露**（无路由 ⇒ 不列） | `brainManifest`（`as_route()`，`video_gen` 为空串）＋ `brainGrants`（能力摘要生成处） | 映射表齐；`video_gen` 不在摘要里 | 把 `video_gen` 列进能力摘要 ⇒ ⇒ **F3 红** |
| **F4** | 未授权能力 ⇒ **403** ＋ `capability_not_granted`（不是 404、不是 200 空结果） | `brainGrants`（能力闸的返回码）＋ `brainFace` | 403 + 该码 | 把返回码改成 404 ⇒ ⇒ **F4 红** |
| **F5** | 能力判定**在能力路由上**，**不在**共享面入口 | `brainGrants`（能力闸所在函数）＋ `brainFace`（共享面全局 middleware 里**不许**出现能力判定） | 能力闸在 `/lan/infer` 里 | 把能力判定挪进共享面全局 middleware ⇒ ⇒ **F5 红** |
| **F6** | 记忆 v1 **只给读**：`grants.memory.modes` 的**取值域**只允许 `read` ⇒ ⇒ ⚠️ **本刀只钉「形状域」（定义层），不钉实现**（记忆区是第 2 刀，本刀没有那一档的实现） | `brainGrants`（授权表形状定义里的 `memory.modes` 取值域） | 取值域只允许 `read` | 把取值域放开成含 `write` ⇒ ⇒ **F6 红** |
| **F7** | 审计字段齐（**十格**）：actor／at／network／capability／action／result／**reason**／**pair_id**／**request_id**／**model** | `brainGrants`（审计行构造处）＋ `brainCredential` | 十格齐 | 审计行里删掉 `pair_id` ⇒ ⇒ **F7 红** |
| **F8** | 审计**落在提供方**（写入点在**验签/判定那一侧**） | `brainCredential`（审计写入点所在模块）＋ `brainFace` ⇒ ⇒ 判「写入点在**大脑仓**这一侧，不在客户端侧」 | A 侧写 | 把审计写入挪到客户端侧（桌面 `lan_shared/`）⇒ ⇒ **F8 红** |
| **F9** | 审计里**不许有凭据**（secret／sig／明文码） | `brainGrants` ＋ `brainCredential`（审计行的字段集合） | 无 | 把 `pair_secret` 写进审计行 ⇒ ⇒ **F9 红** |

### 8.4 G 组：两端调用面（4 条）

| id | 钉什么 | **判据对象（扫哪个文件／源键）** | **正控** | **负控（改什么 ⇒ 判红）** |
|---|---|---|---|---|
| **G1** | 桌面 Tauri 命令名**后端 ＝ 前端**（`#[tauri::command]` 的函数名 ＝ TS 里的 `invoke()` 串） | `deskLib`（`#[tauri::command]` 的函数名）＋ `tsClient`（`invoke()` 串） | 7 条齐 | 把前端一个 invoke 串改错一个字符 ⇒ ⇒ **G1 红** |
| **G2** | 移动端 `lanShared` 的 **op 名单两端一致**（Dart 侧清单 ＝ Kotlin 侧 `when` 分支） | `dartLan`（Dart 侧 op 清单）＋ `kotlin`（Kotlin `when` 分支） | 12 个 op 两边齐 | 在 Dart 侧加一个 op 而 Kotlin 不接 ⇒ ⇒ **G2 红**（**这一条直接堵住缺口 ⑥**） |
| **G3** | 两端共用 JSON **键名逐字一致**（白名单条目 / 身份 / 授权表 / 推断请求响应） | `dartLan` ＋ `tsClient` ＋ `brainGrants`（键名三处一致） | 逐字一致 | 把 Dart 侧的 `peer_device_id` 写成 `peerDeviceId` ⇒ ⇒ **G3 红** |
| **G4** | 移动端**有配对入口 UI**（能发起、能输入码、能确认） | `dartLan`（`lib/widgets/settings/` 下的配对入口组件）＋ `mobileSettings`（设置页挂载点） | 有入口组件**且已挂载** | 删掉配对入口组件 ⇒ ⇒ **G4 红**（**堵住缺口 ⑦**） |

### 8.5 正控/负控用例清单（**「什么改动 ⇒ 哪个退出码」**）

**正控（P）**：

| 用例 | 命令 | 期望 |
|---|---|---|
| **P1** 基线全绿 | `node scripts/check-lan-shared-auth.mjs --brain <大脑仓工作树>` | **EXIT=0**，**55 条**判据全过 |
| **P2** 闸的自检 | `node scripts/check-lan-shared-auth.mjs --self-test --brain <...>` | **EXIT=0**，**58 条全过** ⇒ ⇒ 算术：**55 条判据各一条变异 ＋ 1 条基线 ＋ 2 条元检查**〔判据条数与 `RULE_COUNT` 一致、变异覆盖每一条〕＝ **55 + 1 + 2 = 58**（既有 30 条时同式 ＝ 30 + 1 + 2 = 33） |
| **P3** 大脑仓读不到 ⇒ 判不了 | 把 `--brain` 指向一个没有 `src/lan_shared/` 的目录 | **EXIT=2**（不是 0） |

**负控（N）** —— 每一条都是**改一处 ⇒ 跑闸 ⇒ 还原**：

| # | 对应判据 | 改动 | 期望 |
|---|---|---|---|
| N1 | **E1** | 把 `pair_id` 改成复用白名单条目的 `entries[].id` | **EXIT=1**，判据点名 **E1** |
| N2 | **E2** | 往大脑仓 TXT 里 `insert("pair_code", ...)` | **EXIT=1**，点名 **E2** |
| N3 | **E3** | 把 `pair_decide` 改成「码对了自动 approve」 | **EXIT=1**，点名 **E3** |
| N4 | **E4** | 把配对码 TTL 常量从 120 改成 600 | **EXIT=1**，点名 **E4** |
| N5 | **E5** | 从请求头常量里删掉 nonce 那一枚 | **EXIT=1**，点名 **E5** |
| N6 | **E6** | 签名字符串里去掉 body 摘要段 | **EXIT=1**，点名 **E6** |
| N7 | **E7** | 签名字符串里去掉 query 段 | **EXIT=1**，点名 **E7** |
| N8 | **E8** | 把 timestamp 段与 nonce 段**对调** | **EXIT=1**，点名 **E8** |
| N9 | **E9** | 把时间窗从 120 改成 3600 | **EXIT=1**，点名 **E9** |
| N10 | **E10** | 把 nonce 去重整段删掉 | **EXIT=1**，点名 **E10** |
| N11 | **E11** | 在共享面那一族加一句「空密钥 ⇒ 放行」 | **EXIT=1**，点名 **E11** |
| N12 | **E12** | 加一行 `println!("{secret}")` | **EXIT=1**，点名 **E12** |
| N13 | **F1** | 给共享面**注册**一条 `/v1/chat/completions` 路由（**外部注册**）⇒ ⇒ ⚠️ **把 §4.3 的内部转发改成路由注册才红；内部转发本身不判红** | **EXIT=1**，点名 **F1** |
| N14 | **F2** | 把第 1 刀那侧的能力词写成 `imagegen` | **EXIT=1**，点名 **F2** |
| N15 | **F3** | 把 `video_gen` 列进能力摘要 | **EXIT=1**，点名 **F3** |
| N16 | **F4** | 把未授权能力的返回码从 403 改成 404 | **EXIT=1**，点名 **F4** |
| N17 | **F5** | 把能力判定挪进共享面全局 middleware | **EXIT=1**，点名 **F5** |
| N18 | **F6** | 把 `grants.memory.modes` 的取值域放开成含 `write` | **EXIT=1**，点名 **F6** |
| N19 | **F7** | 审计行里删掉 `pair_id` | **EXIT=1**，点名 **F7** |
| N20 | **F8** | 把审计写入挪到客户端侧（桌面 `lan_shared/`） | **EXIT=1**，点名 **F8** |
| N21 | **F9** | 审计行里加进 `pair_secret` | **EXIT=1**，点名 **F9** |
| N22 | **G1** | 把前端一个 invoke 串改错一个字符 | **EXIT=1**，点名 **G1** |
| N23 | **G2** | Kotlin 侧删掉 `"lanShared"` 分支 | **EXIT=1**，点名 **G2** |
| N24 | **G3** | Dart 侧 `peer_device_id` 改成 `peerDeviceId` | **EXIT=1**，点名 **G3** |
| N25 | **G4** | 删掉移动端配对入口组件 | **EXIT=1**，点名 **G4** |

⚠️ **每条负控必须「点名」那条规则**（不是只说「红了」）⇒ ⇒ 与既有闸的做法一致（既有 A3 就会把具体句子推出来）⇒ ⇒ **失败长得像成功**这一族要堵死。

⚠️ **既有闸不许被本刀改绿** ⇒ ⇒ 第 0 刀那 30 条**一条不许删** ⇒ ⇒ 判据数只许增（30 → 55）⇒ ⇒ **判据是「从红变绿且判据变多」，不是「把红判成绿」**。

### 8.6 真机级验收（闸之外，**这一刀不许冒充**）

| 项 | 状态 | 说明 |
|---|---|---|
| 两台机器真配对 ＋ 真发一次推理 | **第 1 刀实现后才可能** | 本刀是契约 ⇒ ⇒ 这一格现在**欠** |
| 真机移动端配对入口 | **欠** | 缺口 ⑦ |
| 真机移动端 `lanShared` 那一跳 | **欠** | 缺口 ⑥ |

---

## 9. 与既有设计稿的关系（**逐条核对，不冲突**）

| 既有稿 | 条款 | 本刀处置 |
|---|---|---|
| 2026-12-11 主稿 | §2.1／§2.4／§5.2.2「**不新造一张面**，共享闸挂在**已有 router 的最外层**（先共享闸、后既有门）」 | ⚠️ **被第 0 刀取代**（2026-12-13 专章 §6 定「**独立 LAN 面**，脑面只听回环」）⇒ ⇒ 本刀**沿用独立面**、**不改脑面路由表** ⇒ ⇒ 主稿那一格**不再适用** ⇒ ⇒ 主稿里已加一行指向本文并注明取代关系 |
| 2026-12-11 主稿 | §2.5「请求头 `X-Shadow-Pair: <pair_id>:<hmac>`（**一枚头**）」 | ⚠️ **本刀取代**：拆成**五枚头**（§3.4）⇒ ⇒ 理由：一枚头塞不下 body 摘要＋query＋时间戳＋nonce 的**逐项判定与逐项错误码** ⇒ ⇒ 签名输入必须**逐段可核对**（§3.5） |
| 2026-12-11 主稿 | §2.3 配对六步 | **本刀细化为八态**（在主稿六步之上补「认领已受理」`S2` 与「票据已下发待取」`S3` 两态）⇒ ⇒ **语义一致**，粒度更细 |
| 2026-12-11 主稿 | §2.4 的 `grants` 形状（`inference`/`files`/`memory`/`agents`） | **逐字沿用**（§4.1 ③）⇒ ⇒ **一份形状两处用** |
| 2026-12-11 主稿 | §2.4 第 243 行「`pair_secret` 与 `grants` **同级**放在同一份授权里」 | ⚠️ **本刀取代**：**授权表不含凭据** ⇒ ⇒ `grants` 与 `pair_secret` **分文件、不同权限**（授权表 `lan-shared-grants.json` 可备份可审计；密钥 `lan-shared-pairs.key` Unix 0600）⇒ ⇒ 理由：**「审计能读授权、审计读不到密钥」**（§3.2） |
| 2026-12-11 主稿 | §2.4 第 236 行 `network_scope` 形状 `{"mode":"ssid+bbsid","values":[…]}` | ⚠️ **本刀取代**：改成 `{"mode":"device+cidr+ssid","cidr":…,"ssid":…}`（§2.5）⇒ ⇒ 理由：绑定的是**三维里的哪几维** ＋ **那几维的值** ⇒ ⇒ 主稿那一格里的 `bbsid`（BSSID）**本刀不引入**（白名单三维是 设备×网段×SSID，**不含 BSSID**） |
| 2026-12-11 主稿 | §2.5 第 270 行「**换网络 ⇒ 密钥自动失效**」 | ⚠️ **本刀取代**：换成「**授权条目不删、密钥不换**；离开白名单网络即**不共享**（授权**冻结**），回到白名单网络**自动恢复**」（§3.3、§7 不变量 5）⇒ ⇒ 依据＝用户 2026-12-13 23:1x 定的口径（**冻结而非立即撤销**）⇒ ⇒ 主稿那一格**不再适用** |
| 2026-12-11 主稿 | §5.2.2「配对密钥绝不能当 admin 用」 | **沿用并加严**（§4.3：转发时**显式带 A 的内部凭据**） |
| 2026-12-11 主稿 | §5.3.2 记忆 `owner_id`／`visibility` 字段设计 | **本刀不实现**（第 2 刀）⇒ ⇒ 但**授权表形状**先留位（`grants.memory`） |
| 2026-12-13 第 0 刀专章 | 三维判定式、错误码六枚、独立面、默认关、自动化、权限例外、闸重锚口径 | **全部沿用，一个字不改** ⇒ ⇒ **只有 §2.4 那张审计表是「沿用 ＋ 扩展」**：六格 → **十格**（新增 `reason`／`pair_id`／`request_id`／`model`，§5.1）⇒ ⇒ 其余各表一字不改 ⇒ ⇒ 本刀**只在其上**加「凭据」与「能力」两层 ⇒ ⇒ ⚠️ **专章那行指向已同步**（2026-12-14 第 1 刀第 3 轮订正：把「审计表六格 → 十格」写进专章的指向行 ⇒ ⇒ 两份稿不再各说各话） |
| 2026-12-13 第 0 刀专章 | §2.4「审计**只落记录**，不建消费界面 ⇒ ⇒『审计可查』是第 1 刀的事」 | 本刀**兑现这一格**：落记录 ＋ 提供只读查询（§5.3）⇒ ⇒ **界面仍留给第 2 刀** ⇒ ⇒ ⚠️ **但字段表本身被扩展了**（六格 → 十格，见上一行）⇒ ⇒ 「只落记录」那一层口径**不变** |

⚠️ **行号基准（本节所有「第 N 行」都按这一份）** —— 本节引用的主稿／专章行号，以**当前工作树**为准：
2026-12-11 主稿 **＋ 2 行**、2026-12-13 专章 **＋ 2 行**（两处都是**本刀第 1 轮自己加的指向行**）⇒ ⇒
**主稿**：`network_scope` **236 行**／`pair_secret` **243 行**／`grants` 块 **231-247 行**／「换网络 ⇒ 密钥自动失效」**270 行**／「SSID 能伪造吗」**616 行**；**专章**：「只落记录」**124 行**。
⇒ ⇒ **纪律**：这两份稿子**日后任何一处增删行**，本节这几处行号都要**重算** ⇒ ⇒ 不许沿用上一刀抄来的数（**本轮第 1 条必改项就是这么来的**）。

⚠️ **一处必须说清的口径变化**：第 0 刀专章 §2.1 把「白名单三维」称为「共享授权的**唯一真相源**」
⇒ ⇒ **本刀补一句**：**三维是环境条件；身份由每配对一把密钥承担**（§3.1、§7 不变量 1）⇒ ⇒
**这不是推翻第 0 刀**，而是**把第 0 刀那一格从「唯一」改成「环境那一维的真相源」** ⇒ ⇒
理由：SSID 可被 evil-twin 冒充（主稿 616 行）⇒ ⇒ 三维单独用**判不了身份**。

---

## 10. 仍然欠着的（本刀**只登记，不动手**）

| # | 欠项 | 归属 | 备注 |
|---|---|---|---|
| 1 | **记忆区共享**（公共/私人、只读、owner_id／visibility 字段、注入二次过滤） | **第 2 刀** | 本刀只留 `grants.memory` 的形状与 `memory_read_only` 错误码 |
| 2 | **模型文件分发**（`GET /lan/models`、Range、sha256） | **第 3 刀** | 本刀只留 `grants.files` 的形状 |
| 3 | **逐 agent 授权** | **第 3 刀** | 本刀只留 `grants.agents` 的形状 |
| 4 | **`translation` 与 `llm` 同路由** ⇒ 勾了「聊天」也含「翻译」 | 第 2 刀再拆 | §4.2 已登记，**本刀不改既有语义** |
| 5 | **审计消费界面** | 第 2 刀 | 本刀只提供只读查询 |
| 6 | **严格档「离开即彻底撤销」** | 用户拍板后 | §3.3 已登记 |
| 7 | **`video_gen` 端点**（neuron 那条链没有） | 不在家族范围 | 共享面**不暴露**这一档（§4.2） |
| 8 | **真机级验收**（两台机器真配对、真推理） | 第 1 刀实现后 | §8.6 |

---

## 11. 本文的自检清单（**发布前逐条核对**）

- [ ] 配对**八态**每态都有唯一出口（§2.1）
- [ ] 每一步的请求/响应字段、超时、失败码、重试策略都写死了（§2.2-§2.6）
- [ ] 签名字符串**逐字节**给出（9 段、LF 连接、无尾 LF、body 空体常量）（§3.5）
- [ ] **`peer_device_id` 两处语义不打架** —— 票据里那一格（§2.5）＝**对端（A）的 device.id，仅供人读与核对**；签名的 `peer_device_id` 段（§3.5）＝**发起方自己的请求头** `x-shadow-device-id` ⇒ ⇒ 实现者**不许**把两者当成同一个值
- [ ] 时间窗与 nonce 去重缓存**放在哪一层**写死了（§3.6）
- [ ] `device.id` 在绑定密钥前是**自称**、绑定后才是**可信身份**（§3.1）
- [ ] 四档能力 ↔ 路由映射逐项列出，且**只有推理落地**（§4.2）
- [ ] 未授权能力**在哪一层**判掉、**返回什么码**写死了（§4.3-§4.4）
- [ ] 审计字段、落在哪台机器、什么不许落，都写死了（§5）
- [ ] 两端调用面：Tauri 命令名 ＋ 移动端 op ＋ 共用 JSON 键名，逐个列出（§6）
- [ ] 边界与不变量逐条，且每条都能被闸钉住（§7）
- [ ] 验收判据清单 ＋ 「什么改动 ⇒ 哪个退出码」的负控用例（§8）
- [ ] 与既有设计稿的**取代关系**逐条列明（§9）
