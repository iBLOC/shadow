> ⚠️ **本文只描述「已提交」的行为。** 凡涉及**未上线**的部分（分支 `feat/brain-random-port-20261210` @ `83742c53` 等），一律在正文里**显式标注所依赖的提交**。
>
> ⚠️ **本文是设计与缺口清单，不是实现。** 文中出现的任何「将要」「计划」「建议」都是**尚未存在**的东西；每一条都标了归属仓与人日量级（见 §8）。
>
> ⚠️ **盘点基准（提交树面）**：shadow 父仓 `ed29c917`｜telencephalon `ef00cce`｜encephalon `befc606`｜hippocampus `bac063c`｜neuron `bc3b5dc`｜synapse `38c90af`｜amygdala `74b74b2`｜temporal `249b938`｜prefrontal `08fe222`｜resonance `476ddc7`｜ziti-rust `dd4a977`。

# 局域网大脑组网与共享授权 —— 设计文档与缺口清单

**状态**：设计稿（**第 0 刀「共享授权地基」已落地** ⇒ 见专章
> `docs/superpowers/architecture/2026-12-13-lan-shared-auth-foundation.md`；
> 第 1–4 刀**仍是规划中**）。
>
> **第 1 刀「推理共享」的对端协议与数据结构契约已定稿** ⇒ ⇒ 见 `docs/superpowers/architecture/2026-12-14-lan-shared-inference-contract.md`（**独立共享面** ＋ **五枚请求头** ＋ **逐字节签名串** ＋ **能力项授权表** ＋ **两端调用面** ＋ **验收判据清单**）。⚠️ **本文四格被契约取代**：§2.1／§2.4／§5.2.2（共享闸挂在脑面最外层）、§2.5（请求头一枚头 ＋ **换网即密钥失效**）、§2.4（`pair_secret` 与 `grants` 同级 ＋ `network_scope` 形状）⇒ ⇒ **本文两格沿用**：§2.3 配对六步（细化为八态）、§2.4 的 `grants` 四键形状。
>
> ⚠️ **本轮新裁定（2026-12-13，用户逐字）**：「不使用零信任网络，亦可以允许设备选择白名单设备
> 和白名单 网段 wifi网络下 可以看白名单SSID 考虑到用户可能不了解网络基础 所以要尽可能的自动化和
> 开箱即用」⇒ ⇒ **白名单三维（设备 × 网段 × SSID）＝ 共享授权的唯一真相源**；
> **换网语义＝冻结 ＋ 自动恢复**；**Android 取 SSID 的权限例外**（13+ 用
> `ACCESS_NEARBY_WIFI_DEVICES`；≤12 需位置权限，拒绝 ⇒ 降级成按网段判定）
> ⇒ ⇒ 这三条的完整口径在第 0 刀专章里。
**一句话**：在**没有零信任网关**的家庭局域网内，让两台大脑互相发现、配对，并按「**能力项 × 网络身份 × 对端身份**」授权共享 —— 模型推理、模型文件、记忆区、逐个 agent —— 未授权的能力调不动，授权可撤销，换网络即失效。

**用户原话（2026-12-11）**：

> 桌面端和移动端的功能开发完成后我们将来实践局域网内大脑互相组网共享模型和agent 我考虑了一下 零信任网络固然是好的但是开箱即用需要建立零信任网络网关 我们需要提供一种简单模式 在没有零信任网络的情况下依然可以在家庭局域网内完成互相发现与模型共享 配对的大脑可以选择我要想另一个大脑共享什么 包含 模型推理能力 记忆 哪些agen这样可以实现权限控制

**本文覆盖**：① 现有面盘点 → ② 简单模式设计（发现／配对／授权／路由／越权防护）→ ③ 与零信任的取舍 → ④ 安全与隐私边界 → ⑤ 四类能力（模型文件分发／模型推理／记忆区／逐 agent）的分项设计 → ⑥ 网络白名单 → ⑦ 缺口清单与落地顺序 → ⑧ 已具备／规划中小结。

---

## 1. 现有面盘点（只写已提交行为）

### 1.1 局域网发现 —— **整条已被删除（不是「关着」，是「没有这一格」）**

| 事实 | 落点 |
|---|---|
| 用户逐字裁定「局域网发现是十分不安全的删除这个功能」（2026-12-04） | `shadow-desktop/src-tauri/src/mdns.rs:5-16`（模块头） |
| 桌面端**不再自报** `_ibloc-brain._tcp` | `mdns.rs` 里 `BRAIN_SERVICE_TYPE` 已删；`scripts/check-lan-discovery.mjs` 判「查无」 |
| 脑面**只绑回环**（`127.0.0.1:60080`） | `shadow-desktop/src-tauri/src/telencephalon_http.rs:70` `DEFAULT_ADDR` |
| 旧的「`lan-discovery.json` 打开 ⇒ 宽绑 + 自报」整条退场 | 提交 `bb3aaa1e`（`feat(settings+discovery): …局域网发现退场…`） |
| 退场前的样子（供对照） | 旧 `mdns.rs` 有 `advertise(service_type, instance, host_label, port, txt)` 与 `advertise_brain(port, txt)`；旧 `telencephalon_http.rs` 里 `lan_enabled` 分支会 `Ipv4Addr::UNSPECIFIED` 宽绑并自报 `bound_addr.port()` |
| **`lan-discovery.json` 这个文件今天不存在** | `scripts/check-lan-discovery.mjs` 的 `MUST_NOT_EXIST` 把它列为红条件（连同 `lan_discovery_config.rs` / `lanDiscoveryConfig.ts` / `LanDiscoveryCard.tsx` / `lan_brain_settings_group.dart`） |
| 设备发现页**受零信任门控** | 桌面 `shadow-desktop/src/pages/DiscoveryPage.tsx`（读 `getZitiClientConfig`、`zeroTrustRequired`）；移动 `shadow-mobile/lib/screens/discovery_screen.dart` |
| 共鸣那条 browse 路径**活着**（唯一活路径） | `mdns.rs:44` `RESONANCE_SERVICE_TYPE = "_shadow._tcp"`；`mdns.rs:57` `browse_services`；真 roundtrip 单测 `mdns.rs:190` `resonance_advertise_then_browse_finds_it` |

**⇒ 对本刀的直接含义**：`check-lan-discovery.mjs` 是一道**负向锚**（钉「这条链每一格都不在」）。本刀若要落地，**必须先翻转这道闸的锚**（像 2026-12-04 那样翻），否则新写的发现面会把闸跑红 —— 而那道闸红的意思是「用户裁定的删除被回退了」。**这不是「闸坏了」，是「锚要按新裁定翻」。**

### 1.2 零信任那条路

| 事实 | 落点 |
|---|---|
| 大脑那张面**双面挂载**：回环 TCP ＋ 零信任 dark service | `encephalon/src/ziti.rs`（模块头「形态：双面挂载」）；服务端唯一 serve 入口纪律见 `scripts/check-ziti-face.mjs` 规则 1 |
| 零信任面**显式 opt-in**，没配 `ZITI_HOST_IDENTITY` 就不起 | `encephalon/src/ziti.rs` 的「配置」段 |
| **零信任不解决应用层授权** | `encephalon/src/ziti.rs` 模块头明写「零信任面用的是**同一扇门**（`telencephalon::api::apply_door`）⇒ 客户端仍要递 `X-Shadow-Key` / `X-Admin-Token`」 |
| 客户端模式：**60080 上坐的是零信任本地代理**，不是大脑那张面 | `shadow-desktop/src-tauri/src/telencephalon_http.rs:287` `serve_client_proxy`；判据 `encephalon::ziti_client::is_client_mode()` |
| 零信任客户端的设置面（非密钥） | `shadow-desktop/src-tauri/src/ziti_client_config.rs`；前端 `shadow-desktop/src/components/settings/ZitiClientCard.tsx` |
| 凭据走环境变量，不进设置页落盘 | `ZITI_CLIENT_SHADOW_KEY` / `ZITI_CLIENT_ADMIN_TOKEN`（`encephalon/src/ziti_client.rs:50,52`） |
| 「60080 上是本地代理」这句话**今天字面为真** | 见上；但 **`ZitiClientCard.tsx` 的注释与 i18n 文案仍写「60080」** ⇒ 见 §1.7 坑表 |
| 零信任线路层是自建 v2（不依赖第三方 SDK） | `ziti-rust` 仓 `crates/ziti-v2`（`README.md:7,8`） |
| **enrollment 流程查无**（只消费 enrollment 的产物：身份 JSON） | `ziti-rust/crates/ziti-v2/src/identity.rs:1` 注释；仓内无 `POST /enrollments` 代码 |
| **零信任网络本身一次都没跑过** | `encephalon/src/ziti.rs` 模块头自陈「今天没有 controller ＋ edge router ⇒『ziti 那条路能通』这件事**仍未验**」 |

### 1.3 脑面与端脑面的路由

| 面 | 前缀 | 落点 |
|---|---|---|
| neuron 的 OpenAI 兼容面 | `/v1/chat/completions`、`/v1/embeddings`、`/v1/models`、`/v1/info` | `neuron/src/server/mod.rs:99-102,65,66,82`；挂在**脑面根**上 |
| 端脑的 shadow API | `/shadow/v1/*`（会话／agent） | `telencephalon/src/api/shadow.rs:86-121` |
| 端脑的管理面 | `/api/telencephalon/*` | `telencephalon/src/api/lobe_manifest.rs:48-89`、`system_status.rs:6`、`agents.rs` |
| 端脑 → 叶区的 A2A | `/shadow/v1/*` 之外，另有 `POST /a2a/tasks/send` | `telencephalon/src/api/a2a_gateway.rs:15` |
| 海马体（记忆） | `/hippocampus/*`（内层自带 `/api/*`） | nest：`telencephalon/src/api/mod.rs:374-375` `outer.nest("/hippocampus", h)` |
| **统一入口**（桌面／移动／独立服务器同一个） | `encephalon::surface::build_brain_face` | `encephalon/src/surface.rs:410` |
| 海马体由**宿主**建（端脑只算落点） | — | `encephalon/src/surface.rs:405-412`（2026-12-09 用户裁决） |

**⇒ 对本刀的直接含义**：**brain face 已经是「一张面 + 一扇门」的形状**。共享能力**不需要新造一张面** —— 只需要在这张面上再叠一层「**这台大脑允许共享哪些能力给谁**」的授权判定。

### 1.4 影子锁与 admin token 的读写纪律

| 事实 | 落点 |
|---|---|
| 门型表：`<路径模式> <METHOD|*> <门型>`；**匹配不到任何一条 ⇒ 关着（403）** | `telencephalon/src/api/door_policy.txt:1-22`（288 行） |
| 门型五种：`open` / `read` / `admin` / `owner` / `auto` | `door_policy.txt:6-13` |
| **读门 = 影子锁 ∪ admin token**；**写门 = 只认 admin token**（fail-closed）；**主人门 = 进程内内部凭据 ∪ admin token** | `telencephalon/src/api/shadow_auth.rs:44-73` `require_shadow_key`；`telencephalon/src/security/api_key.rs:6,7`（头名常量 `x-admin-token` / `x-shadow-key`） |
| 内部凭据 `x-brain-internal`：进程内 `OnceLock`，**只开一条路由** | `telencephalon/src/security/internal_token.rs:47,50-61,66-71`；开的路由 `POST /api/telencephalon/chat/completions`（门型 `owner`） |
| 桌面端 admin token：**每台安装自己一把**，环境变量 → 持久化文件 → 首次生成 | `shadow-desktop/src-tauri/src/admin_token.rs:20-31,56-59,97-105`（32 字节 ⇒ hex 64；Unix `0600`） |
| 桌面端**把 admin token 也当影子锁用**（没有独立 shadow key） | `shadow-desktop/src-tauri/src/telencephalon_http.rs:374`（`shadow_api_key: Some(desktop_admin_token())`） |
| 移动端：宿主造钥匙并递进去（`<data_dir>/shadow.key` / `admin.key`） | `encephalon/src/mobile/host.rs:19-24,43-63`；读点 `encephalon/src/mobile/mod.rs:706-712` |
| 「新增路由默认关」有机器在盯 | `scripts/check-door-policy.mjs`（对照源码侧与表侧）；权威在 Rust 的 `src/api/door.rs`，JS 是镜像，由 `scripts/check-door-policy-parity.mjs` 对账 |
| **影子锁空 ⇒ 开发模式全放行** | `telencephalon/src/api/shadow_auth.rs:56-58`（这是移动端必须由宿主递钥匙的原因） |

### 1.5 叶区（lobe）与 agent 路由

| 事实 | 落点 |
|---|---|
| 能力词表 11 档（`Capability::ALL`） | `telencephalon/src/lobes/manifest.rs:85-99`；每档的对外路由 `as_route()` `:48-79` |
| 叶区能力声明 `CapabilityRequirement` / `LobeManifest` | `telencephalon/src/lobes/manifest.rs:481-544` |
| 端脑内嵌 native 叶区 4 个：temporal / prefrontal / occipital / parietal | `telencephalon/src/lobes/mod.rs:4678-4684` `all_manifests()` |
| 叶区槽位单一真源（6 个叶区） | `telencephalon/src/lobes/model_slots.rs:48` `all_lobe_model_slots()` |
| **单 agent 可单独寻址** | 读：`GET /shadow/v1/agents/{name}`（`shadow.rs:87`）、`GET /api/telencephalon/lobes/manifest/{name}`（`lobe_manifest.rs:50-53`）；写：`PATCH /api/telencephalon/agents/{name}/config`（`agents.rs:17-21`） |
| **单 agent 可单独调用** | `POST /api/telencephalon/prefrontal/dispatch`（`prefrontal.rs:22`），请求体 `DispatchRequest{agent,text,skill,metadata}`（`:88-97`） |
| 派发的两条分支：native 进程内直调 ／ 外部走 `reachable_url()` | `prefrontal.rs:131`（native）／ `:212-243`（外部） |
| `reachable_url()` = `public_url` 优先，否则 `url` | `telencephalon/src/registry/mod.rs:70-72`；**公布地址的存在理由就是跨机**（`:39-49` 注释） |
| ⚠️ **跨机转发不带任何鉴权头** | `telencephalon/src/a2a/client.rs:85-96,275`（全文件 grep header/鉴权 **0 命中**）；接收端 `/a2a/tasks/*` 是 `open`（`door_policy.txt:29`） |
| `HealthStatus` 只有三档 `Unknown/Healthy/Degraded` | `telencephalon/src/registry/mod.rs:26-30`；**`Degraded` 全仓 0 处赋值**（只有读取） |
| A2A 信封：`skill` / `user_id` / `metadata` | `telencephalon/src/api/shadow.rs:2702-2780`（会话那一跳）；`a2a_gateway.rs:124-153`；打包前缀 `__telencephalon_meta_v1__`（`telencephalon/src/a2a/client.rs:583`） |

### 1.6 记忆面

| 事实 | 落点 |
|---|---|
| **海马体实现所在仓 = `C:\Projects\iBLOC\hippocampus`**（独立仓，6 个 crate 一个 workspace） | `hippocampus/Cargo.toml:2-9`（`hippocampus-core/-storage/-server/-cli/-mcp/-bench`） |
| `Memory` 字段（**没有 owner、没有可见域字段**） | `hippocampus-core/src/types.rs:104-129`：`id/uri/content/embedding/layer/dimension/session_id/tenant_id/created_at/updated_at/metadata/memory_type/parent_id/observation/valid_*/is_active/superseded_by` |
| 三条分类轴：`Dimension`（user/agent/session/resources）、`Layer`（L0/L1/L2）、`MemoryType`（raw/fact/observation/insight/event） | `types.rs:9,41,69` |
| L0/L1 摘要**不落盘**，即时算 | `hippocampus-core/src/layers/manager.rs:22,36,111` |
| 记忆 API 面 | `hippocampus-server/src/lib.rs:934-1215`：`/api/memory`（POST/GET）、`/api/memory/{id}`（GET/PUT/DELETE）、`/api/search`、`/api/sessions/*`、`/api/ontology/*`、`/api/graph/*` 等 |
| **授权粒度 = 租户（persona）级**：`Grant{readable, writable}` | `hippocampus-server/src/auth.rs:238-245,267-273` |
| 写方法判定（POST/PUT/PATCH/DELETE＝写） | `auth.rs:437` |
| tenant 从 body/query/path 三处绑定，缺失时注入凭据的默认 persona | `auth.rs:30-52`（模块头 `:67-75` 解释顺序理由） |
| 端脑侧的记忆读／写面 | `telencephalon/src/api/hippocampus_public.rs:60-92`（写认 admin 或 `x-subsystem-token`＋scope `hippocampus.write`） |
| **注入链：检索与注入都只按 tenant 过滤，没有「按人」的二次过滤** | 检索 `telencephalon/src/lobes/mod.rs:2976-3029`（`POST {base}/hippocampus/api/search`，body 带 `tenantId`）；注入侧只筛 dimension==user ／ uri 前缀 ／ 遗忘窗口（`:3057-3088`） |
| 「这一轮是谁」在端脑侧**存在但未用于记忆过滤** | `extract_user_id`（`lobes/mod.rs:1372`）、`HippoAuth::principal()`（`telencephalon/src/hippo_store.rs:298`） |
| Lance 数据集**只检测不迁移**（rule 10） | `hippocampus-storage/src/lance/schema_guard.rs:1-17,64-86`（`HIPPOCAMPUS_STRICT_SCHEMA=on` 才硬失败） |
| **加列先例可仿**（messages 表的 `speaker` 列） | `hippocampus-storage/src/lance/temporal_dataset.rs:70-102`（`add_columns(NewColumnTransform::AllNulls(...))`），调用点 `:136-141`；`memory.lance` **没有** `ensure_*` 补列代码（`dataset.rs:202-235`） |
| 审计：**只有类型与一个从未实例化的内存服务，读取路径无埋点** | `hippocampus-core/src/audit/mod.rs:5-19`（含 `MemoryRead`）；`services/mod.rs:11-59`（`AuditService::create|new` 全仓 **0 命中**） |
| 「公共区／私人区」概念 | **三个仓里查无任何实现、文档或预留字段** |

### 1.7 端脑面随机端口（未合入 master —— 本刀设计依赖它）

| 事实 | 落点 |
|---|---|
| 分支 | `feat/brain-random-port-20261210` @ `83742c53`（**未合 master**；master 仍是 `ed29c917`） |
| 桌面端脑面改绑 `127.0.0.1:0`（系统当场分配） | `BIND_ADDR`（该分支 `telencephalon_http.rs`） |
| 真实端口从 **listener 自己取**，不是猜的 | 该分支 `brain_face.rs` `bind_until_owned` 成功路径：`face.set_bound(bound); set_runtime_addr(bound);` |
| 前端从 Rust 侧拿真实地址 | 该分支新增 `shadow-desktop/src/lib/runtimeBrainAddr.ts`（`setRuntimeBrainAddr` / `getRuntimeBrainAddr` / `isUsableBrainAddr`〔端口 0 判不可用〕/ `brainBaseUrlFromAddr`）与 `shadow-desktop/src/lib/brainEndpoint.ts`（`resolveBrainBaseUrl` 的四级优先级） |
| 移动端不再把桌面脑面默认当 60080 | 该分支新增 `shadow-mobile/lib/services/endbrain_endpoint.dart`（提交 `41db063d`） |
| 桌面端 `lanDiscoveryRemoved.test.ts` 同步改了断言 | 该分支：`expect(http).not.toContain('60080')` ＋ `expect(http).toMatch(/BIND_ADDR[^;]*LOCALHOST[^;]*,\s*0\s*\)/)` |

**⚠️ 表述纪律**：本文一切「随机端口」相关的说法都**依赖未合入 master 的 `feat/brain-random-port-20261210` @ `83742c53`**。master 今天仍是**回环 + 固定 60080**。

---

## 2. 简单模式设计

### 2.1 总形状（一句话）

**不新造一张面** —— 复用已有的**大脑那张面**（`/v1/*`、`/shadow/v1/*`、`/api/telencephalon/*`、`/hippocampus/api/*`）与**已有的门型表**，在它前面再叠一层「**这台大脑允许共享什么给谁**」的**授权闸**。

```text
┌─ 局域网（家庭 Wi-Fi / 网线）──────────────────────────────┐
│                                                          │
│  设备 A 的 shadow（提供方）                              │
│    ├─ mDNS 自报  _ibloc-brain._tcp  ← 只报「有这一台」    │
│    │     TXT: ver / brain_id / 能力摘要 / 真实端口        │
│    └─ 脑面（绑 LAN 口，宽绑需显式）                      │
│         │  既有 router + 既有门型表（读门/写门/主人门）    │
│         └─ ★ 新增：共享授权闸（本刀要写的）               │
│              判定 = 能力项 × 网络身份 × 对端身份         │
│                                                          │
│  设备 B 的 shadow（使用方）                              │
│    ├─ 扫 mDNS ⇒ 得到候选 + 真实端口                      │
│    ├─ 配对（一次性码 + 双向确认）⇒ 得到对端身份 + 配对密钥 │
│    └─ 发起请求时带上：配对密钥 + 能力票据 + 网络身份声明   │
└──────────────────────────────────────────────────────────┘
```

### 2.2 发现

**复用 mDNS 这条既有路径**（`shadow-desktop/src-tauri/src/mdns.rs` 的 `browse_services` 已经能泛化扫任意服务类型；移动端 `shadow-mobile/lib/services/mdns_discovery.dart` 走 Android `NsdManager`，`discover(serviceType)` 也是泛化入口）。

| 项 | 设计 | 落点（已有件 vs 新写） |
|---|---|---|
| 服务类型 | 复用被删掉的那一枚 `_ibloc-brain._tcp`（**恢复**，不是新造一个名字） | 旧实现见 `bb3aaa1e^` 的 `mdns.rs` `BRAIN_SERVICE_TYPE` |
| 谁自报 | **只有开了共享的人自报**（默认关） | 新写 |
| 自报 TXT 带什么 | `ver`、`brain_id`、`instance_name`、能力摘要（**只报「有哪些能力档」，不报模型名/文件清单**）、**真实端口** | 新写 |
| ⚠️ **TXT 里绝不放密钥** | 既有纪律，闸在盯 | `scripts/check-secret-plaintext.mjs`（专门扫 mDNS TXT） |
| 移动端扫 | Android `NsdManager.resolveService` ⇒ `resolvedInfo.port`（**真实端口**） | 已有：`shadow-mobile/android/app/src/main/kotlin/com/ibloc/shadow/MainActivity.kt:739-754` |

**⇒ 关于「mDNS 自报是不是带真实端口」这一格（第⑥条要核的）**：

- **机制层面带真端口**：`mdns-sd` 的 `ServiceInfo::new(..., port, ...)` 把端口写进服务记录，`discovered_from` 取 `info.get_port()`。**旧的 `advertise_brain(port, txt)` 也是把端口作为参数传进去的**（旧 `mdns.rs`）⇒ 机制上一直是真端口。
- **旧调用点传的是 `bound_addr.port()`**（旧 `telencephalon_http.rs` 的 `advertise_brain(bound_addr.port(), ...)`）⇒ **旧实现是对的**：传的是「真在监听的那个口」，不是常量。
- **⚠️ 但这正是脑面改随机端口后最容易踩的坑**：常量端口时代，写死 `60080` 恰好等于真端口；随机端口时代，**任何「自报时写死端口」都会让发现到的地址连不上** ⇒ ⇒ **自报必须取 `listener.local_addr()`，与 `brain_face.rs` 的 `set_bound` 同一个真源**。
- **⇒ 结论**：**不是「mDNS 不带端口」，是「自报时取错端口来源」**。本刀的纪律：**自报端口必须与 `bind_until_owned` 写进 `BrainFaceStatus.addr` 的那个 `local_addr()` 逐字同源**。

### 2.3 配对

**形状：一次性码 ＋ 双向确认 ＋ 谁主动发起由用户选**。

| 步 | 提供方（A） | 使用方（B） |
|---|---|---|
| 1 | 用户说「我要把这一台共享出去」⇒ A 生成一个**一次性配对码**（6 位数字，**有效期 120 秒**，单次使用） | — |
| 2 | A 在 mDNS TXT 里**不带码**（码只在屏幕上/二维码里给 B） | B 扫到 A ⇒ 界面上显示「配对码」输入框 |
| 3 | — | B 输入码 ⇒ 带着码请求 A 的 `POST /pair/claim` |
| 4 | A 校验码（未过期、未用过）⇒ **弹确认**：「是否允许 <B 的实例名> 连接？将共享：推理／记忆公共区／agent X」 | B 等 A 的答复 |
| 5 | 用户在 A 上**逐项勾选**要共享的能力（见 §2.4）⇒ A 生成**配对密钥**（见 §2.5）并落盘 | — |
| 6 | — | B 收到**配对票据**（含配对密钥、能力清单、网络白名单、A 的 `brain_id`）⇒ B 落盘 |

**要点**：

- **码只在带外走**（屏幕／二维码），**不进 mDNS** ⇒ 局域网广播面永远看不到配对凭据。
- **A 侧必须有人工确认**（不能「码对了就自动连」）⇒ 这一步是「谁能用我的大脑」的唯一人工闸。
- **能力勾选发生在 A 侧**（提供方决定给什么）⇒ 与用户原话一致：「配对的大脑可以选择我要向另一个大脑共享什么」。

### 2.4 授权模型（核心）

**授权三元组**：

```text
授权 = (能力项, 网络身份, 对端身份)
```

#### 能力项（四档）

| 档 | 粒度 | 对应既有路由面 |
|---|---|---|
| **① 模型文件分发** | 按**模型条目**（每个 GGUF 一条授权） | 新写（见 §5.1） |
| **② 模型推理** | 按**能力档**（`llm` / `embedding` / `vision` / …，即 `Capability::ALL` 那 11 档） | `/v1/*`（neuron 面） |
| **③ 记忆区** | 按**区**（公共区 / 私人区）＋**读/写** | `/hippocampus/api/*`（海马体面） |
| **④ agent** | **逐个 agent**（按 `lobe.name`，不是笼统的「全部」） | `/shadow/v1/agents/{name}`、`POST /api/telencephalon/prefrontal/dispatch` |

#### 网络身份

**「在哪个网络上共享」** 这一维 —— 见 §6（网络白名单专章）。

#### 对端身份

**「共享给哪一台 shadow」** —— 每配对一把密钥（见 §2.5）。

#### 授权的存储形状（建议）

```json
{
  "pair_id": "p-0001",
  "peer_brain_id": "<对端 brain_id>",
  "peer_instance_name": "<对端实例名，仅供人读>",
  "network_scope": { "mode": "ssid+bbsid", "values": ["HomeWiFi|aa:bb:.."] },
  "grants": {
    "inference":  { "capabilities": ["llm", "embedding"] },
    "files":      { "model_ids": ["qwen3-8b-gguf"] },
    "memory":     { "zones": ["public"], "modes": ["read"] },
    "agents":     { "names": ["prefrontal", "temporal"] }
  },
  "pair_secret": "<每配对一把，绑定 network_scope>",
  "issued_at": "...",
  "revoked_at": null
}
```

**⇒ 这条形状落在哪**：新写一份 `peer_grants.json`（放在**已有秘密目录约定**下 —— 桌面 `<config>/shadow/`、移动 `<data_dir>/`，见 `admin_token.rs:56-59` 与 `encephalon/src/mobile/host.rs:19-24`）。**不新建存储体系**。

#### 授权闸落在哪（关键设计决定）

**不新建一张 router。** 共享授权闸挂在**已有 router 的最外层**，与**门型表的那道门并列**：

```text
请求 ─▶ 共享授权闸（新） ─▶ 门型表那扇门（既有：读门/写门/主人门） ─▶ 路由
```

- 顺序：**先共享闸，后既有门** ⇒ 两道闸都过才放行 ⇒ **未授权能力调不动**。
- 共享闸的判据：`(路径+方法 ⇒ 能力项)` 映射 ＋ `(配对密钥 ⇒ 对端身份 + 网络白名单)`。
- **复用既有判据的形状**：既有代码已经有「按路径模式匹配 ⇒ 门型」的机器可读表（`door_policy.txt`，288 行，`scripts/check-door-policy.mjs` 盯着）⇒ **共享授权表照那张表的形状做**，另写一个 `scripts/check-share-policy.mjs` 盯它。**一条规则一处实现**（仓内既有纪律）。

### 2.5 每配对一把密钥

| 事实 | 设计 |
|---|---|
| 生成 | 32 字节随机（照 `admin_token.rs:97-105` 的做法：`rand::rngs::OsRng` ＋ hex 64） |
| 存储 | 与 admin token 同一套秘密目录与权限约定（Unix `0600`） |
| **不落日志** | 既有纪律（`admin_token.rs` 模块头「绝不打日志」） |
| **绑定网络白名单** | 配对密钥的验证必须**同时**满足：密钥正确 ＋ **当前网络身份在白名单内** ⇒ 换网络 ⇒ 密钥自动失效 |
| 传输 | 请求头 `X-Shadow-Pair: <pair_id>:<hmac>`（HMAC over 请求体摘要 + 时间戳 + nonce）⇒ **不能重放** |
| 与既有影子锁的关系 | **不替代**。既有影子锁仍是「本机 ↔ 本机客户端」的门闩（`shadow_auth.rs:35-40` 明写「这把钥匙是宿主与自己客户端之间的门闩，**不是用户凭证**、不出设备」）⇒ 共享面用**另一把**、只在这对端之间用 |

**⚠️ 一条既有的坑要在这一格特别处理**：`shadow_auth.rs:56-58` —— **影子锁为空 ⇒ 开发模式全放行**。共享闸**绝不能**继承这个「空即放行」的语义 ⇒ **共享密钥为空 ⇒ 一律拒绝**（fail-closed）。

### 2.6 传输与路由（被共享方怎么把请求路由到提供方）

**问题**：B 想用 A 的推理能力 ⇒ B 的请求怎么落到 A 的 `/v1/chat/completions`？

**答案：直连，四类能力各走各自既有的那一张面**。

| 能力项 | 路由形状 | 落点 |
|---|---|---|
| **模型推理** | B 的客户端**直连 A 的脑面地址**（发现时拿到的 `host:port`），请求打 A 的 `/v1/chat/completions` | 复用既有 neuron 面；**不新开路由** |
| **记忆区** | B 直连 A 的 `/hippocampus/api/*`（read） | 复用既有海马体面 |
| **agent** | B 直连 A 的 `POST /api/telencephalon/prefrontal/dispatch`（`agent` 指名） | 复用既有派发面 |
| **模型文件** | B 从 A 取字节（见 §5.1，新写一条 `/lan/models/*`） | 新写 |

**⇒ 与既有「外部叶区登记」的关系**（重要）：

- 既有机制 `LobeRecord.public_url` / `reachable_url()`（`telencephalon/src/registry/mod.rs:50,70-72`）**已经是「跨机」的形状** ⇒ 「把 A 登记成 B 的一个外部叶区」是**已有机制**。
- ⚠️ **但那条路跨机转发不带任何鉴权头**（`a2a/client.rs:85-96,275` 全文件 0 命中）⇒ **共享场景不能直接用它** ⇒ 本刀建议：共享面**另走直连**，把 `lobe_cache` 那条路留给「已登记的叶区」语义，避免两套鉴权混在一处。
- ⚠️ `POST /api/telencephalon/prefrontal/dispatch` 的门型是 **admin**（`door_policy.txt:216`）⇒ 共享方**不能**用自己的 admin token 去打（那是 A 的 admin）⇒ ⇒ **共享闸必须在 admin 门之前放行**，且**共享闸自己完成对端鉴权**。**这是本刀最需要小心的一格**：不得把 `prefrontal/dispatch` 的门型从 admin 改成 read（那会把整个 admin 面敞开）。

### 2.7 越权防护

| 威胁 | 防护 | 落点 |
|---|---|---|
| 未授权能力被调用 | 共享闸：`(路径+方法 ⇒ 能力项)` 映射里没有 ⇒ **403**，且**在既有门之前** | 新写（§2.4） |
| 冒用别人的配对密钥 | 每配对一把密钥 ＋ HMAC 签名（不可重放）＋ 密钥绑定网络白名单 | 新写（§2.5） |
| 拿 A 的 admin token 打 A | 共享面**不递 admin**；A 的 admin 只在本机 | 既有纪律（`admin_token.rs`） |
| 读别人的记忆 | 记忆区授权按**区**（公共/私人）＋ tenant 过滤 | 既有 tenant 过滤（`auth.rs:267-273`）＋ 新增 owner/可见域（§5.3） |
| 私有区记忆被注入到别人的对话里 | **注入侧二次过滤**（现网**没有**，见 §1.6） | 新写（§5.3） |
| 授权撤销后仍能访问 | 撤销即删条目 ＋ 轮换密钥；网络白名单变更即冻结 | 新写 |
| 配对关系失效（对端消失） | 配对有 TTL（默认 30 天）＋ 每次访问心跳续期 ＋ 撤销即时生效 | 新写 |
| 审计 | 见 §6.5 | 新写（海马体侧**完全没有**埋点） |

### 2.8 简单模式**不做**什么（边界）

- **不做**跨物理网络（那是零信任那条路）。
- **不做**「随便扫到就能连」—— 必须配对。
- **不做**「共享给所有同网设备」—— 授权是**逐对端**的。
- **不做**替 A 决定「给不给」—— **A 侧必须人工确认**。

---

## 3. 与零信任模式的关系：取舍与推荐

### 3.1 结论先行

**推荐：两者是「并列的两档」，不是替代关系。**

- **简单模式 ＝ 降级档**（同一 LAN 内、无网关、够用、防护靠配对密钥 ＋ 网络白名单 ＋ 应用层门）。
- **零信任模式 ＝ 强身份档**（跨物理网络、自带身份与加密、**物理网络变化不使其失效**）。
- **推荐做法**：把**网络白名单做成统一的一层**（§6），零信任是这一层的**最高档** ⇒ ⇒ 「换个网络就不成立」这条用户要求，对简单模式是**硬约束**，对零信任是**自动满足**（因为它不看物理网络，看身份）。

### 3.2 为什么不是「替代」

| 维度 | 简单模式 | 零信任 |
|---|---|---|
| 覆盖范围 | 同一 LAN | 跨物理网络 |
| 身份 | 配对密钥（应用层）＋ 设备 `device.id` | mTLS 身份文件（enrollment 产物） |
| 加密 | 依赖 HTTP（**明文**）⇒ 靠 LAN 本身不可信 | 通道自带加密 |
| 开箱成本 | 低（无网关） | 高（要 controller ＋ edge router） |
| 现网状态 | **未实现** | 承载级实现已在，**但零信任网络本身一次都没跑过**（`encephalon/src/ziti.rs` 模块头自陈） |

⇒ 用户说的「零信任固然好但开箱即用要建网关」**在现网成立**：零信任那一半的服务端实现是有的，但**没有 controller 就没有网**。

### 3.3 两者并存时的端口与监听面冲突判断

**结论：会冲突，但冲突点已知且可控 —— 关键是「脑面现在绑什么」。**

| 宿主 | 脑面绑定（master `ed29c917`） | 脑面绑定（随机端口分支 `83742c53`，**未合**） |
|---|---|---|
| 桌面端 | 回环 `127.0.0.1:60080`（`telencephalon_http.rs:70`） | 回环 `127.0.0.1:0`（系统分配） |
| 移动端 | 回环 `127.0.0.1:0`（`encephalon/src/mobile/mod.rs:743`） | 同（未改） |
| 独立服务器 | `--port`（**宽绑/回环查无**，未取读数） | 同 |

**三条并存判断**：

1. **零信任面 ＋ 简单模式面 ≠ 端口冲突**：零信任面**不是 TCP 监听**（它是 ziti 网络上的 dark service，由 edge router 承载）⇒ ⇒ 两者**不抢端口**。
2. **回环脑面 ＋ 简单模式 LAN 面**：⚠️ **这是真冲突点** —— 若简单模式直接复用脑面那张 listener 并改成宽绑 ⇒ ⇒ ① 暴露面闸 `check-bind-exposure.mjs` 会红（它钉「源码里不许有 `0.0.0.0` / `Ipv4Addr::UNSPECIFIED`」）；② 既有所有面（`/v1/*`、`/shadow/v1/*`、`/api/telencephalon/*`、`/hippocampus/api/*`）会**整张暴露到局域网**，而其中约 30 张 router 尚未上锁（见 `docs/superpowers/architecture/2026-10-31-agent-surface-endpoint-lock-matrix.md` 的既有结论）。
   ⇒ ⇒ **本刀的形状决定：简单模式要另起一张 LAN 面（独立 listener、独立端口），而不是把脑面宽绑。**
3. **零信任客户端代理 ＋ 简单模式**：客户端模式下 60080（或随机口）上坐的是**零信任本地代理**（`telencephalon_http.rs:287` `serve_client_proxy`）⇒ ⇒ 那台机器**本来就不提供自己的大脑** ⇒ ⇒ 此时它的「简单模式提供方」角色**应当关闭**（一台正在用别人的大脑的机器，不该同时对外提供自己的记忆）⇒ ⇒ **互斥**，需在设计里写死。

**⇒ 端口策略（建议）**：

| 面 | 绑定 | 端口 |
|---|---|---|
| 脑面（本机自用） | 回环 | 系统分配（依赖 `feat/brain-random-port-20261210` @ `83742c53`）或 60080（master 现状） |
| **简单模式 LAN 面（新）** | **宽绑（必须显式）** | **独立随机端口**，与脑面分开 |
| 零信任面 | 不占 TCP 端口 | — |

⚠️ **宽绑的纪律要显式声明**：`check-bind-exposure.mjs` 允许**同行写 `bind-exposure: <理由>` 放行** ⇒ ⇒ 简单模式的 LAN 面**必须带这一行理由**，理由要写明「默认关 ＋ 只在用户显式开启共享时起」⇒ ⇒ 这不是绕过闸，是**按闸设计的形状使用闸**。

### 3.4 与既有纪律的咬合

| 既有纪律 | 落点 | 本刀怎么用 |
|---|---|---|
| 宽绑必须显式 | `scripts/check-bind-exposure.mjs` | LAN 面带 `bind-exposure:` 理由 ＋ 默认关 |
| 公布地址不许是标签 | `scripts/check-publish-address.mjs` R2b | 自报地址用**真监听地址**，`instance_name` 只作人读标签 |
| 防火墙只放 Private/Domain | `scripts/dev-firewall.ps1:16-19,57-64` | 家庭 Wi-Fi 常被 Windows 判成「公用网络」⇒ ⇒ **这条会挡路**，需在缺口清单里记 |
| 新增路由默认关 | `telencephalon/src/api/door_policy.txt` | 共享闸照那张表的形状做 ＋ 新闸盯着 |

---

## 4. 安全与隐私边界

### 4.1 家庭 LAN 内「无认证直连」的风险面（问题里点名的四条）

| 风险面 | 在现网（无简单模式） | 在简单模式（设计后） |
|---|---|---|
| **谁能读别人的记忆** | 读不到 —— 脑面只绑回环，局域网连不上 | ⚠️ **仍是一格**：记忆面 `/hippocampus/api/*` 在 LAN 面上会暴露 ⇒ ⇒ 必须由共享闸按「区 ＋ 读/写」判（§5.3） |
| **能否把别人的脑当推理后端白嫖算力** | 不能 —— 连不上 | ⚠️ **仍是一格**：推理面 `/v1/*` 会暴露 ⇒ ⇒ 必须由共享闸按「能力档」判，且**未授权能力 403** |
| **能否注入 agent 请求** | 不能 | ⚠️ **仍是一格**：`prefrontal/dispatch` 是 admin 门，但共享闸要放行「配对方 ＋ 已授权 agent」⇒ ⇒ **这一格最容易出事**（§2.6 末） |
| **能否读走模型与供应商密钥** | 不能 | ⚠️ **要盯**：`/models/providers` 是读门（回吐掩码）；`/model/defaults` 是读门；**写门全是 admin** ⇒ ⇒ 共享面**不得**把 admin 门的能力开放出去 |

### 4.2 最小可行防护（四件套 —— 与要求逐条对齐）

| # | 防护 | 具体做法 | 落在哪 |
|---|---|---|---|
| **1** | **能力项白名单** | 共享闸：`(路径 + 方法) ⇒ 能力项` 的机器可读映射；**表里没有 ⇒ 403**；表照 `door_policy.txt` 的形状做，另写一个闸盯 | 新写（§2.4） |
| **2** | **每配对一把密钥** | 32 字节随机 ＋ 每对端一把 ＋ 存既有秘密目录 ＋ Unix `0600` ＋ 不落日志 ＋ **绑定网络白名单** | 新写（§2.5） |
| **3** | **请求带凭据** | `X-Shadow-Pair: <pair_id>:<hmac>`，HMAC over（请求体摘要 ＋ 时间戳 ＋ nonce）⇒ 不可重放；**空密钥一律拒绝**（不继承影子锁「空即放行」的语义） | 新写（§2.5） |
| **4** | **可审计** | 每次共享访问落一条审计（谁／何时／在哪个网络／用了哪项能力／结果）；**海马体侧现网完全没有读取埋点** ⇒ 需新建 | 新写（§6.5） |

### 4.3 明确不做（避免「看起来安全」）

- ❌ **不做** mDNS 广播面带任何凭据（既有纪律，`check-secret-plaintext.mjs` 盯着）。
- ❌ **不做**「扫到就能连」（必须配对 ＋ A 侧人工确认）。
- ❌ **不做**「共享给所有同网设备」（逐对端授权）。
- ❌ **不做** 简单模式跨物理网络（那是零信任那档）。
- ❌ **不做** 简单模式里共享 admin 门的能力（配置写入、供应商密钥、MCP 管理）。

---

## 5. 四类能力的分项设计

### 5.1 能力①：模型文件分发（局域网内共享权重）

**目标**：一台设备已持有权重 ⇒ 局域网内其他设备从它取，避免各自从互联网下载。

#### 5.1.1 既有可复用的东西

| 既有件 | 落点 | 复用方式 |
|---|---|---|
| **模型分发的既有契约**（逐条钉 sha256 ＋ bytes ＋ license ＋ url/mirror） | `scripts/neuron-bundled-models.json`（字段见每条 `models[]`） | **照抄这张表的形状**做运行时清单 |
| 下载器已钉「**不装坏字节**」 | `scripts/fetch-bundled-models.mjs:159-168`（`got !== m.sha256` ⇒ 失败；`bytes.length !== m.bytes` ⇒ 失败） | 同一套校验逻辑 |
| **断点续传已落地**（HTTP Range ＋ `.part` 游标 ＋ 206/Content-Range/416 三种形状） | `neuron/src/models/resumable.rs:12-28,57-69,92`（`PART_SUFFIX = ".part"`、`MAX_STALLED_ATTEMPTS = 8`、`MAX_TOTAL_ATTEMPTS = 100`、`STREAM_IDLE_TIMEOUT = 30s`） | **直接复用同一份续传实现** |
| 断点信息持久化 | `neuron/src/models/jobs_store.rs:66`（`.pull-jobs.json`） | 同形 |
| 源优先级（国内镜像优先） | `neuron/src/models/supported.rs:66` `SOURCE_PRIORITY = ["modelscope", "hf-mirror", "huggingface"]` | 局域网取不到时**回落**到这条链 |
| ⚠️ **neuron 本身不校验字节内容**（只校验尺寸） | `neuron/src` 全树 sha256 命中仅 2 处注释 | ⇒ **LAN 分发必须自己钉 sha256** |

#### 5.1.2 设计

| 项 | 设计 |
|---|---|
| **谁当种子节点** | **用户显式指定**，不自动选。规则：① 用户手动标记「这台是种子」；② 被别人拉过且完整校验过的机器，可被推荐为种子（但**不自动成为**）。理由：自动选种子 ⇒ 抢带宽、耗电、隐私外泄，且「谁是种子」本质是用户意图。 |
| **清单接口** | 新写一条 `GET /lan/models`：返回本机**可分发**的权重条目（`model_id` / `file_name` / `bytes` / `sha256` / `arch` / `quant` / `engine`）。⚠️ **现网查无此面** —— `/v1/models` 有 `size_bytes`/`file_count`/`path` 但**无 hash**（`neuron/src/models/handlers.rs:74-140`），`/v1/models/{engine}/{id}` 的 `files` 只是文件名列表（`neuron/src/models/registry.rs:68`）。 |
| **字节接口** | 新写 `GET /lan/models/{model_id}/{file_name}`：支持 **HTTP Range**（⇒ 直接复用 `resumable.rs` 的续传形状）⇒ ⇒ 断点续传与部分下载**不是新发明**，是**把 neuron's 那套搬到 LAN 通道上**。 |
| **权重校验** | **必须逐文件 sha256**（照 `neuron-bundled-models.json` 的字段与 `fetch-bundled-models.mjs:159-168` 的判定）⇒ ⇒ **不能**照抄 neuron 的「只校验尺寸」那一档。清单里的 sha256 由种子机**现算**并随清单一起给（不是查库）。 |
| **架构/版本不匹配** | 清单项带 `arch`（x86_64 / aarch64）、`engine`（llamacpp / mistralrs / …）、`quant`、`gguf_version`。**拉之前先比对** ⇒ 不匹配 ⇒ **明确拒绝并说清差在哪**（不是下完再失败）。**种子机只分发自己架构上能跑的** ⇒ 默认只暴露本机 `arch` 匹配的条目；请求不匹配 ⇒ 404 ＋ 原因。 |
| **与「用户自己下载 GGUF」的既有口径的关系** | **两条路并存，不互相取代**：① 用户自己下（走 neuron's `POST /v1/models/pull`，落本机 `models/`）⇒ 这是**主路**；② LAN 取（新增）⇒ 这是**加速路**。⇒ ⇒ **口径统一在「盘上有什么」这一层**：两条路落的是同一个模型目录、同一个清单 ⇒ ⇒ 用户在界面看到的是「这台设备上有哪些模型」，而不是「我是从哪下的」。⚠️ 桌面端浏览器那条 IndexedDB 路线（`shadow-desktop/src/lib/modelDownloadService.ts:82-227`，落 IndexedDB `shadow-models`）与真机路径**本就是两回事**（`shadow-desktop/src/components/models/NeuronCatalogCard.tsx:31` 注释明说）⇒ ⇒ **LAN 分发只服务真机那条路**（neuron 的模型目录），**不去动 IndexedDB 那条**。 |

#### 5.1.3 授权面

- 授权项：**按 `model_id`**（不是「全部模型」）⇒ 用户说「只给你那个 7B 的 GGUF」。
- 传输面：`GET /lan/models/*` 挂在**共享闸**后面 ⇒ 未授权的模型 ⇒ 403（不是 404，因为清单里可能有它、只是没授权 ⇒ ⇒ 界面上要说清「有但没给你」）。
- **写门不进共享面**（局域网取权重是只读下载 ⇒ 只开放 GET）。

### 5.2 能力②：模型推理（局域网内共享大脑算力）

**目标**：高配机器跑 shadow 推理，同一 LAN 的家庭设备把请求转给它。

#### 5.2.1 调用侧怎么发现并选择算力节点

| 步 | 做法 | 落点 |
|---|---|---|
| 发现 | mDNS 自报里带**能力摘要**（`llm` / `embedding` / … 那 11 档里它**能服务哪几档**）⇒ ⇒ B 扫到时就知道「这台能给我推理」 | 新写（§2.2）；能力词表复用 `telencephalon/src/lobes/manifest.rs:85-99` `Capability::ALL` |
| 选择 | **用户选**，不自动选。理由：算力节点可能正在被别人用、可能正在睡觉、可能费电；自动选 = 隐式替用户决定把对话发到哪台机器 ⇒ ⇒ **对话内容发到哪台机器是隐私决定**。⇒ 界面给「这台机器有一台算力伙伴（型号/能力/在线）」，用户点头才用。 | 新写 |
| 兜底 | 用户选的那台**不可用** ⇒ ⇒ 回落**本地**（而不是拒绝）⇒ 除非用户明确选了「只用它」。 | 新写（§5.2.3） |

#### 5.2.2 凭据与授权怎么随请求走

- 每次请求带 `X-Shadow-Pair`（§2.5）⇒ **授权在请求层**，不是「连上就信」。
- 打的是 A 的 `/v1/chat/completions` —— ⚠️ **那道门是 `owner`（主人门）**：`door_policy.txt:318` `/v1/chat/completions * owner`，`owner` ＝ 进程内内部凭据 ∪ admin token。
- ⇒ ⇒ **共享闸必须在 owner 门之前放行**，且只放行「配对方 ＋ 授权能力档 ＋ 路径匹配」这一个组合。**绝不可**把 owner 门降级成 read（那会把「端脑自己那条链」敞开给任何人）。
- ⇒ ⇒ **配对密钥绝不能当 admin 用**：它只过共享闸，不递到 owner 门那一层。

#### 5.2.3 健康与过载时怎么降级

| 判据 | 说明 |
|---|---|
| **「脑面在不在」** | ⚠️ **脑面不提供 `/healthz` 与 `/encephalon/health`** —— 那两条只在**独立大脑 server** 那一形（`encephalon/src/a2a_server.rs:269,270`）⇒ 桌面内嵌面恒 404。⇒ ⇒ 判据必须落在**已存在的路由**上。 |
| **判据候选（按强弱）** | ① `GET /shadow/v1/agents`（读门）—— 响应含 **`telencephalon.id` ＋ `telencephalon.instance_name`**（`telencephalon/src/api/shadow.rs:1031-1038`）⇒ **唯一能证明「是这台大脑」的强判据**；② `GET /.well-known/agent.json`（**open**，无凭据）⇒ 证明「有个 shadow 在」＋ agent card 自述字段（`telencephalon/src/api/well_known_router.rs:9`）；③ `GET /v1/models`（读门）—— 只证明「neuron 在、有什么模型」，**无身份字段**；④ `GET /api/telencephalon/status`（读门）—— 只有 `neuron_reachable` / `actual_models_count`，**无身份** ⇒ **不能用来认人**。 |
| **「别的服务占着同一个口」怎么区分** | 桌面端既有机制：`bind_until_owned` 绑不上时把状态写成 `conflict`（Windows `WSAEADDRINUSE` = 10048 ⇒ `STATE_CONFLICT`，`shadow-desktop/src-tauri/src/brain_face.rs:95-102`），且 `owned` 由 `state == LISTENING` 推出（`:86`）⇒ ⇒ **「那个口上不是我」本地就能判**。⚠️ **但它识别不了「那个口上是谁」** ⇒ ⇒ 跨机侧**必须**用 ① 的 `telencephalon.id` 来认人 ⇒ ⇒ **共享闸应要求请求带的 `X-Shadow-Pair` 与被访问脑面的 `telencephalon.id` 匹配** ⇒ ⇒ 「连到了别人的脑」这一格被堵死。 |
| **过载** | ⚠️ **现网没有过载概念**：`HealthStatus` 只有 `Unknown/Healthy/Degraded`（`telencephalon/src/registry/mod.rs:26-30`），且 **`Degraded` 全仓 0 处赋值**（只有读取）⇒ ⇒ 过载判据**要新做**（建议：并发请求数 / 排队长度 / 首 token 延迟，超阈值 ⇒ 降级）。 |
| **降级取向** | **默认回落本地**：算力节点过载或失联 ⇒ ⇒ 回落本地推理（若本地有模型）⇒ ⇒ 界面说清「刚才那轮没走远端算力，已回落本地」。⚠️ **不建议**「拒绝」为默认 ⇒ ⇒ 那会让「家里那台高配机器在忙」变成整个家庭不可用。⇒ ⇒ 但**若用户显式选了「只用它」**，则拒绝并说清原因。 |

#### 5.2.4 与随机端口脑面的并存

- 随机端口分支（`feat/brain-random-port-20261210` @ `83742c53`，**未合 master**）里，**真实端口由 Rust 侧交给前端**：`bind_until_owned` 成功路径 `face.set_bound(bound); set_runtime_addr(bound);`；前端 `shadow-desktop/src/lib/runtimeBrainAddr.ts`（`setRuntimeBrainAddr` / `getRuntimeBrainAddr` / `isUsableBrainAddr`〔端口 0 判不可用〕/ `brainBaseUrlFromAddr`）＋ `shadow-desktop/src/lib/brainEndpoint.ts`（`resolveBrainBaseUrl` 四级优先级：用户配的 → 构建期 → **运行时实际地址** → 兜底）。
- ⇒ ⇒ **共享面的地址来源也必须是「真在监听的那个」**：提供方自报时取 `listener.local_addr()`（与 `set_bound` 同源）⇒ 使用方拿到的 `host:port` 一定能连。
- ⇒ ⇒ **⚠️ 冲突点**：随机端口下，**脑面端口每次启动都不同** ⇒ ⇒ 「A 昨天告诉 B 的地址」今天失效 ⇒ ⇒ **共享地址必须每次重新发现或续期**，不能静态存一份 `host:port`。⇒ ⇒ 建议：**配对票据里存 `brain_id`（稳定），不存 `host:port`（不稳定）**；地址每次从 mDNS 发现现取。
- ⇒ ⇒ 桌面端 `feature/brain-random-port` 分支已有 `runtimeBrainAddr` 单例 ⇒ ⇒ **共享面与它共用同一份「真地址」真源**，不另造一份。

### 5.3 能力③：记忆区（公共区 / 私人区）

#### 5.3.1 海马体实现所在仓（**先定位，不假定**）

**`C:\Projects\iBLOC\hippocampus`**（独立 git 仓，一个 workspace 六个 crate）：

| crate | 职责 | 与本刀的关系 |
|---|---|---|
| `hippocampus-core` | 类型、存储抽象、RAG 引擎、审计类型 | **改**（`types.rs` 加字段；`audit` 接线） |
| `hippocampus-storage` | Lance 落盘（冷/热表、图谱、文档索引） | **改**（加列 ＋ schema 检测） |
| `hippocampus-server` | HTTP 面 ＋ 鉴权 | **改**（请求体 ＋ 授权模型 ＋ 过滤） |
| `hippocampus-cli` / `-mcp` / `-bench` | 工具面 | **查无是否第二条读写路径**（未核，见 §9 未知） |

**⇒ 记忆共享改造主要落在 hippocampus 仓 ＋ 端脑仓（注入侧）两处。**

#### 5.3.2 字段设计（owner 与可见域）

**现状**：`Memory`（`hippocampus-core/src/types.rs:104-129`）有 `tenant_id`（persona 级）、`dimension`、`layer`、`memory_type`、`metadata`（JSON）—— **没有 owner、没有可见域**。

**建议新增两个字段**（与 `tenant_id` **正交**，不是替换）：

```rust
// hippocampus-core/src/types.rs
pub struct Memory {
    /* …既有字段不动… */
    pub owner_id: Option<String>,      // 谁的记忆（None = 公共/系统写入）
    pub visibility: MemoryVisibility,  // 可见域
}

pub enum MemoryVisibility {
    Private,          // 只有 owner 自己（默认）
    Shared,           // 公共区：同网络白名单内的配对方可读
}
```

| 决策 | 理由 |
|---|---|
| **默认 `Private`** | 老数据（无 owner）迁移后**默认私密** ⇒ ⇒ 保守默认 ⇒ ⇒ 「忘了设公共」的后果是「不共享」，不是「意外共享」⇒ ⇒ 这与仓内既有纪律一致（门型表「新增路由默认关」、影子锁「空 ⇒ 开发模式」都是 fail-closed）。 |
| `owner_id` 用**什么** | 建议用端脑侧的**用户标识**（`extract_user_id` 的来源 / `HippoAuth::principal()`，见 §5.3.4）⇒ 而不是 `device.id`（那是机器）。 |
| `visibility` 与 `tenant_id` 的关系 | **正交**：`tenant_id` ＝ 「这是谁的记忆空间」（隔离用，**不可共享**）；`visibility` ＝ 「这条记忆允不允许被共享」。⇒ ⇒ 公共区 = 某个 tenant 空间里被标 `Shared` 的子集。 |
| **落到盘上** | ⚠️ 两条路，各有代价：① **走 `metadata` JSON**（`types.rs:115` 已有）—— 零 schema 变更，但**旧行没有该键** ⇒ 读回走 `serde_json::from_str::<Memory>`（`hippocampus-storage/src/lance/storage.rs:677,836`）⇒ **必须加 `#[serde(default)]`**（先例：`Message.speaker` 的 `types.rs:219-223` 写法）。② **加 Lance 列** —— 有先例可仿（`hippocampus-storage/src/lance/temporal_dataset.rs:70-102` 的 `ensure_message_speaker_column`，`add_columns(NewColumnTransform::AllNulls(...))`）⇒ ⚠️ 但 `memory.lance` **没有** `ensure_*` 补列代码（`dataset.rs:202-235`）⇒ 要新写 ＋ 要处理 `schema_guard` 的严格模式（`HIPPOCAMPUS_STRICT_SCHEMA=on` 时列差异会硬失败，`schema_guard.rs:78-85`）。⇒ ⇒ **推荐先走 ①（metadata ＋ serde default）**，把 ② 留给「真要按列查/按列索引」时再做。 |

#### 5.3.3 授权粒度：从「记忆读写范围」细化为「公共区可共享 / 私人区不共享」

| 层 | 现状 | 改造后 |
|---|---|---|
| 海马体内部授权 | `Grant{readable, writable}`（tenant/persona 集合，`auth.rs:238-245,267-273`） | **不变**（tenant 隔离仍是底座） |
| **共享授权（新增）** | **无** | 授权项形如 `{ zones: ["public"], modes: ["read"] }` ⇒ **只允许读公共区** |
| 写 | tenant 写门不变 | ⚠️ **共享面一律不给写**（v1）⇒ 理由：写公共区意味着「我的记忆被对方改了」，这与「共享」语义冲突 ⇒ ⇒ 若将来要「共同写公共区」，那是另一刀 |

#### 5.3.4 私人记忆在「查询」与「注入」两层都按当前用户过滤

| 层 | 现状 | 缺口 | 改造 |
|---|---|---|---|
| **查询**（`POST /api/search` / `GET /api/memory`） | 按 **tenant** 过滤：检索侧 `hippocampus-core/src/hybrid_rag/engine.rs:637-647` 隔离过滤；存储侧 `hippocampus-storage/src/lance/storage.rs:1146-1179` | **没有 owner / visibility 过滤** ⇒ ⇒ 同一 tenant 内，被标 Private 的记忆**会被检索到** | 在检索的隔离过滤**之外**再叠一层 `visibility` 判定：共享凭据 ⇒ 只能命中 `Shared`；本机凭据 ⇒ 命中全部 |
| **注入**（喂给模型 / agent 的上下文） | 端脑每轮召回：检索 `telencephalon/src/lobes/mod.rs:2976-3029`（`POST {base}/hippocampus/api/search`，body 带 `tenantId`）→ 客户端侧只筛 dimension==user ／ uri 前缀 ／ 遗忘窗口（`:3057-3088`）→ 拼进 `[相关记忆]`（`MEMORY_BLOCK_HINT` 在 `lobes/mod.rs:1155`，装配在 `:1243-1276`） | ⚠️ **注入侧完全没有「按用户」的二次过滤** ⇒ ⇒ 它**信任检索时的 tenant 过滤** ⇒ ⇒ 若检索侧只按 tenant 过滤，**私密记忆会被注入进别人的对话** | **注入侧加一道独立过滤**：按 `owner_id`／`visibility` 再筛一次，**不信任检索侧已过滤**。⇒ 现网**已有**可用信号：`extract_user_id`（`lobes/mod.rs:1372`，注释 `:1365-1371` 明说「memory per person 在没有这个 id 时是假的」）与 `HippoAuth::principal()`（`hippo_store.rs:298`）⇒ 但**两者在现网是否恒等未验证**（§9 未知）⇒ ⇒ **注入侧过滤的判定源要先定这个恒等性** |

#### 5.3.5 既有记忆的迁移口径（老数据归谁）

| 决策 | 内容 | 理由 |
|---|---|---|
| 老数据归**本机原 tenant** | 迁移时 `owner_id = None`（⇒ 「公共/系统写入」或「来源不明」）＋ `visibility = Private` | **保守**：不确定归属 ⇒ 不共享 ⇒ ⇒ 宁可「忘了共享」，不可「意外共享」 |
| 归属**不按设备**分 | 老数据不按 `device.id` 分 | 换机导入账号后老数据仍在（`identity.rs:187-200` 的 `import()` **只换 account.key、保留本机 device.id**）⇒ ⇒ 按设备分会让「换机」丢记忆 |
| 迁移时机 | **首次打开该库时的一次性回填**（写 `owner_id=null` ＋ `visibility=private`），**不搬数据** | Lance 数据集**只检测不迁移**（rule 10，`schema_guard.rs:1-17`）⇒ ⇒ 走 metadata 路线时，回填只是**改 JSON**，不重建数据集 ⇒ ⇒ 不触发 `schema_guard` 的严格失败 |
| 用户可**逐条提升**为公共 | 界面提供「这条设为公共」 | 公共区应是**用户主动构建**的，而不是「历史全共享」 |

#### 5.3.6 最小改造面

| 改哪 | 文件:行号 |
|---|---|
| 记忆结构加字段 | `hippocampus-core/src/types.rs:104-129`（结构）、`:132`（构造器） |
| 落盘（走 metadata 路线） | 写入 `hippocampus-storage/src/lance/storage.rs:713`；读回 `:677`、`:836`（**加 `#[serde(default)]` 兼容旧行**） |
| 落盘（走加列路线，备选） | 冷表 `hippocampus-storage/src/lance/dataset.rs:49-88`、热表 `hot_dataset.rs:66-88`、`MemoryRow` `dataset.rs:100-111`、行组装 `storage.rs:715-726` 等；加列先例 `temporal_dataset.rs:70-102`、调用 `:136-141` |
| 写入请求体（要带归属人则必改） | `hippocampus-server/src/handlers.rs:207-216`（`AddMemoryRequest`）、`:257-285`；端脑侧 `telencephalon/src/hippo_store.rs:360-371,533-540` |
| 授权模型 | `hippocampus-server/src/auth.rs:237-248`（`Grant`）、`:267-274`（判定）、`auth/jwt.rs:430-451,464-493` |
| 检索侧过滤 | `hippocampus-server/src/handlers.rs:725-732,734-766`；`hippocampus-core/src/hybrid_rag/engine.rs:637-647`；`hippocampus-storage/src/lance/storage.rs:1146-1179` |
| **注入侧二次过滤** | `telencephalon/src/lobes/mod.rs:3057-3088`（客户端筛）、`:1243-1276` ＋ `:1155`（提示词装配）、`:152-193`（召回入口 `turn_prompt`） |
| **审计（新建）** | 现有只有类型 `hippocampus-core/src/audit/mod.rs:5-19`（含 `MemoryRead`）＋ **从未实例化**的内存服务 `services/mod.rs:11-59` ⇒ ⇒ 读取路径**零埋点** ⇒ 需新建 |

### 5.4 能力④：逐个 agent

| 项 | 设计 | 落点 |
|---|---|---|
| 授权粒度 | 按 `lobe.name`（**逐个**，不是笼统的「全部」）⇒ 例：只共享 `prefrontal` ＋ `temporal` | 既有单 agent 寻址与调用**已经可用**：`GET /shadow/v1/agents/{name}`（`shadow.rs:87`）、`PATCH /api/telencephalon/agents/{name}/config`（`agents.rs:17-21`）、`POST /api/telencephalon/prefrontal/dispatch`（`prefrontal.rs:22`，请求体 `DispatchRequest{agent,...}`） |
| 「本机有哪些 agent」怎么给对端 | `GET /shadow/v1/agents` 的 `agents[]`（`shadow.rs:1037`）—— ⚠️ 它在**读门**后面 ⇒ ⇒ 共享面要另给一条「只列**已授权**给该对端的 agent」的读面（或在共享闸放行 `/shadow/v1/agents` 时**裁剪**响应，只留已授权项）⇒ ⇒ **推荐后者**（不新开路由） |
| 派发时的鉴权 | 共享闸判「`agent` ∈ 该配对的授权名单」⇒ 才放行到 `prefrontal/dispatch`（既有门型 admin）⇒ ⇒ **注意该路由的既有分支**：native 走进程内直调（`prefrontal.rs:131`），外部走 `reachable_url()`（`:212-243`）⇒ ⇒ 共享面打的是**提供方那台机器的本地 agent** ⇒ 走 native 分支 ⇒ 不涉及跨机无鉴权的那条 A2A 转发（那是另一格，见 §2.6 的告警） |
| ⚠️ 一个已知缺口 | `GET /api/telencephalon/agents/exposed`（`agents.rs:16`）只回 `enabled` 的叶区；`HealthStatus` 的 `Degraded` 无生产者 ⇒ ⇒ 「这个 agent 现在能不能用」在现网**判不全** ⇒ 共享面要给「授权了但此刻不可用」一个明确说法 |

---

## 6. 网络白名单（硬要求专章）

> ⚠️ **本刀定案（2026-12-13）**：白名单的**唯一真相源**是**三维合取** ——
> **白名单设备（对端 `device.id`） × 白名单网段（CIDR） × 白名单 SSID**，
> **三维同时满足才共享；任一维不满足即不共享**；**默认拒绝**；
> **「读不到 SSID ⇒ 按网段判定」的降级只允许发生在条目自己声明了不要求 SSID 的场合**。
> ⇒ ⇒ 完整的数据结构、判定式、自动化流程、权限例外与闸的重锚口径 ⇒ ⇒
> ⇒ ⇒ **见专章 `2026-12-13-lan-shared-auth-foundation.md`**（本节是总纲，细节以专章为准）。

### 6.1 用户要求（逐字要点）

> 网络共享要有**网络白名单**，而且白名单同时限定两件事——「在哪个网络上共享」与「共享给哪一台 shadow」。用户只愿意在当前这个网络上、只共享给这一个 shadow；换个网络（换 Wi-Fi、连别人热点、插网线、走蜂窝）就必须不成立。零信任网络被用户视为这张白名单的一个**特殊档**：身份即网络，自带身份与加密，跨物理网络仍然认。

### 6.2 授权三元组（网络身份这一维）

```text
授权 = (能力项, 网络身份, 对端身份)
        │          │           └─ device.id（已有）+ 每配对一把密钥
        │          └─ 白名单条目（网络身份标识符）
        └─ 推理 / 文件 / 记忆区 / 逐 agent
```

**⇒ 网络白名单同时限定「在哪个网络上共享」与「共享给哪一台 shadow」**：

- 「在哪个网络上共享」＝ **网络身份**这一维 ⇒ 决定**这次请求此刻**合不合法。
- 「共享给哪一台 shadow」＝ **对端身份**这一维 ⇒ 决定**对谁**合法。
- ⇒ ⇒ **两者是合取**：对端对了但网络不对 ⇒ **不成立**；网络对了但对端不对 ⇒ **不成立**。

### 6.3 网络身份怎么取（分档，逐档说清够不够）

#### ① 传输类型（最弱，但**现成**）

| 事实 | 落点 |
|---|---|
| 移动端已有 `connectivity_plus: ^6.0.0` | `shadow-mobile/pubspec.yaml` |
| 移动端已有 `ACCESS_NETWORK_STATE` 权限 | `shadow-mobile/android/app/src/main/AndroidManifest.xml:4` |
| ⚠️ **没有** `ACCESS_WIFI_STATE`、`NEARBY_WIFI_DEVICES`、`ACCESS_FINE_LOCATION` | 同上（查无） |
| ⚠️ **桌面端 Rust 侧查无任何网络枚举 API**（`get_if_addrs` / `NetworkInterface` / `ipconfig` / `netsh` 全零命中） | `shadow-desktop/src-tauri/src` |
| 桌面端 Rust 依赖里**没有** `if-addrs` / `network-interface` / `sysinfo` | `shadow-desktop/src-tauri/Cargo.toml` |

⇒ **只能区分「Wi-Fi / 以太网 / 蜂窝 / VPN」这一层** ⇒ ⇒ **不够**（Wi-Fi 那一档里换了个网络，它认不出来）。

#### ② SSID（Wi-Fi 名字）

| 问题 | 答案 |
|---|---|
| **SSID 够不够？** | **不够**，但它是「唯一能表达『我家那个 Wi-Fi』的可读标识」⇒ ⇒ **SSID 必取，但不可单独作白名单键**。 |
| **同一 SSID 的不同 AP / mesh 算不算同一个网络？** | **算不算要看用户意图**：家庭 mesh 的多个 AP 通常同 SSID ⇒ 用户视角是「同一个网络」⇒ ⇒ 白名单应当按 **SSID** 认定，**而不是**按 BSSID ⇒ ⇒ 否则换了个 mesh 节点就失效（用户会以为「我还在家啊」）。 |
| **BSSID 呢？** | BSSID ＝ 具体那个 AP 的 MAC ⇒ **太严**（漫游/mesh/多 AP 会漂）⇒ ⇒ **不进白名单键**，但可作为**辅助信号**（见 §6.6）。 |
| **SSID 能伪造吗？** | **能** —— evil-twin AP 可以广播同名 SSID ⇒ ⇒ **SSID 单独用 = 可被冒充** ⇒ ⇒ 必须配合对端身份（配对密钥）与 HMAC ⇒ ⇒ **SSID 是「环境约束」，不是「身份」**。 |
| **移动端读得到吗？** | **要新增权限**（`ACCESS_WIFI_STATE`；Android 13+ 邻近 Wi-Fi 还要 `NEARBY_WIFI_DEVICES`；旧系统读 SSID 仍要位置权限）⇒ ⇒ ⚠️ 与仓内**明确拒绝** `ACCESS_FINE_LOCATION` 的立场冲突（`AndroidManifest.xml:6-11` 注释）⇒ ⇒ **这是需要用户裁定的产品取舍**（见 §9 待裁决）。 |
| **桌面端读得到吗？** | Windows 需 `WlanQueryInterface`（Native API 胶水）⇒ ⇒ **要新写**。 |

#### ③ 以太网 / 热点 / 蜂窝（没有 SSID 时）

| 网络类型 | 建议的网络身份 | 理由 |
|---|---|---|
| **Wi-Fi** | `wifi:<SSID>` ＋（辅助）BSSID ＋（可选）本机网关 | SSID 是用户唯一能认出来的 |
| **以太网（插网线）** | `ethernet:<网关/前缀>` | ⚠️ 用户说「插网线就必须不成立」⇒ ⇒ **以太网与 Wi-Fi 是不同的网络身份** ⇒ ⇒ 用网线接入时**不继承** Wi-Fi 那条白名单 ⇒ ⇒ 这正是用户要的 |
| **热点** | `hotspot:<网关>`（**独立一档**） | 「连别人热点」＝ 到了别人的网络 ⇒ ⇒ 不成立 |
| **蜂窝** | `cellular`（独立一档，**不含具体运营商**） | 「走蜂窝」必须不成立 ⇒ ⇒ 蜂窝**永远不匹配**任何 Wi-Fi/以太网白名单 ⇒ ⇒ **天然 fail-closed** |
| **VPN** | ⚠️ **建议：算独立网络**（`vpn:<隧道接口标识>`） | VPN 的语义是「把流量送到别处」⇒ ⇒ 在 VPN 上继续共享 = 用户没预期 ⇒ ⇒ 保守：VPN 生效时**不匹配**任何物理网络白名单 ⇒ ⇒ 用户要么显式加 VPN 档，要么在 VPN 下不共享 |

#### ④ 代理 |

- ⇒ ⇒ **代理不影响网络身份**（代理是路由选择，不是「你在哪个网络上」）⇒ ⇒ 白名单按**底层物理网络**判定。
- ⇒ ⇒ 但 ⚠️ 若用户用代理访问**外网**，请求会经过别人的服务器 ⇒ ⇒ 那是**零信任那档**该管的事（端到端加密）⇒ ⇒ **简单模式的 LAN 面不解决这个**，界面要说清「简单模式只在你的家庭局域网内有效，不要用它访问不可信的中转」。

#### ⑤ MAC 随机化 / 换 AP

- **Android 起的 Wi-Fi 扫描会做 MAC 随机化**（Android 10+ 默认 per-network 随机化）⇒ ⇒ **不能用 MAC 当网络身份**。
- ⇒ ⇒ 白名单键**不含 MAC**；MAC 最多作**辅助弱信号**（用来发现「换了个 AP」），**不作判定依据**。

#### ⑥ 推荐的网络身份形状（建议）

```json
{
  "mode": "wifi-ssid",
  "ssid": "HomeWiFi",
  "aux_signals": ["bssid:a1:b2:c3:d4:e5:f6"],
  "require": ["ssid"]
}
```

| 判定 | 规则 |
|---|---|
| **匹配** | 当前网络的 **SSID** 在白名单里 **且** 类型对得上（Wi-Fi 档只认 Wi-Fi）⇒ ⇒ 且 **对端 `device.id`** 匹配 **且** 配对密钥正确 |
| **不匹配** | SSID 不同 / 类型不同 / 蜂窝 / VPN 生效 ⇒ ⇒ **不成立** |
| **读不到 SSID**（权限没给 / 桌面胶水没写） | ⇒ ⇒ **fail-closed**（不共享），**并且界面上说清「读不到当前网络 ⇒ 已暂停共享」** |

### 6.4 换网络之后的行为：三种取向

| 取向 | 含义 | 优点 | 缺点 |
|---|---|---|---|
| **① 立即撤销** | 离开白名单 ⇒ **立刻停止响应 + 不再被发现** | 最符合用户字面要求（「换个网络就必须不成立」）⇒ ⇒ **零残留** | 体验硬：用户从家走到咖啡店又走回来，**要重新配对** |
| **② 只拒绝新访问，授权冻结** | 离开白名单 ⇒ 拒绝访问但**保留授权**；回到白名单网络**自动恢复** | 体验顺（来回切网不用重配） | 授权**长期挂着** ⇒ 过期/被拷走的风险窗口更长 |
| **③ 按能力分别处理** | 例如推理可继续、文件分发停 | 细粒度 | 复杂度最高；且「哪些能力能跨网」本身就要用户决策 |

**⇒ ✅ 用户已裁定（2026-12-13）：默认 ②（拒绝新访问 + 授权冻结 + 自动恢复），把「撤销」做成显式动作；并在「共享」这一格提供「离开网络即彻底撤销」的开关。**
**⇒ ⇒ 落地纪律：离开白名单**不许删授权条目**（否则回来要重配）⇒ ⇒ 由闸 `check-lan-shared-auth.mjs` 的 **D7** 钉住。

| | 默认（推荐） | 可选「严格」档 |
|---|---|---|
| 离开白名单网络 | **立即停止响应 + 不再自报 + 授权冻结**（不删除，回来自动恢复） | **立即撤销**（删除配对与授权，回来要重配） |
| 回到白名单网络 | **自动恢复**（不需要重新配对） | 不恢复 |
| 用户可见提示 | 「已离开共享网络，共享暂停。回到 HomeWiFi 自动恢复。」 | 「已离开共享网络，共享已撤销。需要重新配对。」 |

**理由（三条）**：

1. **②在安全上够用**：授权冻结 ⇒ **能力调不动**（这才是「不成立」的实质）⇒ ⇒ 攻击者拿不到能力。①比②多出来的那点收益（删掉条目）主要是**卫生**，不是**安全**。
2. **①的代价与用户的「必须不成立」并不匹配**：用户要的是「**不能用了**」，不是「**必须重新配一次**」。⇒ ⇒ ② 已经满足前者。
3. **③留作后续**：等 §5 四类能力都跑通、且用户明确表达「哪些能力想跨网」再拆。⇒ ⇒ 现在拆 = 过早。

**⇒ 冻结的实现形状**：网络身份不在白名单 ⇒ ⇒ ① 共享闸**在入口直接拒绝**（403 ＋ 原因「当前网络不在共享白名单」）；② **停止 mDNS 自报**（⇒ 不再被发现）；③ 审计落一条「网络变更事件」（§6.5）。

### 6.5 零信任作为白名单的最高档

| 档 | 网络身份怎么判 | 物理网络变化 | 身份与加密 |
|---|---|---|---|
| **简单模式** | **物理网络标识**（SSID/网关/类型） | **失效**（离开白名单即冻结/撤销） | 应用层：配对密钥 ＋ HMAC；**传输层无加密**（靠 LAN） |
| **零信任（最高档）** | **不看物理网络** ⇒ 判据是 **ziti 身份**（enrollment 产物：`ztAPI`/`id`/`cert`/`key`/`ca`，`ziti-rust/crates/ziti-v2/src/identity.rs:6-13`） | **仍认**（身份即网络）⇒ ⇒ **跨物理网络仍然成立** | **自带**：mTLS ＋ 通道加密（`ziti-rust` 自建 v2 线路层） |

**⇒ 这就是「零信任是白名单的特殊档」的实现形状**：**白名单这一层做成「可插拔的网络身份提供器」**，简单模式提供一个（物理网络），零信任提供一个（身份）。⇒ ⇒ 授权三元组里的「网络身份」这一维**不换语义**，只换判据来源 ⇒ ⇒ **上层授权表不用改**。

**零信任不可用时的降级路径**：

| 情形 | 建议 | 理由 |
|---|---|---|
| 零信任面起不来（没配身份 / controller 不可达） | **显式失败**（界面说「零信任不可用：<真实原因>」），**不自动回落简单模式** | ⇒ 回落 = 用户以为在用强身份档、实际降到了弱档 ⇒ ⇒ **失败长得像成功** ⇒ ⇒ 仓内纪律（`brain_face.rs` 的 `conflict` 状态、`telencephalon_http.rs` 的 `STATE_FAILED`）就是这个形状 |
| 用户**没开**零信任 | 走简单模式 | 这是**显式选择**，不是降级 |
| 用户**开了**零信任但此刻网络不通 | **显式失败**，并提示「可切到简单模式（在同一局域网内）」—— **由用户决定** | 自动回落 = 替用户降级安全档 |

⇒ ⇒ **零信任档不可用 ⇒ 绝不静默降级**。

### 6.6 审计（网络变更事件）

**每条审计记录要能回答：「谁、何时、在哪个网络、共享了哪项能力」。**

| 字段 | 含义 | 落点 |
|---|---|---|
| `actor` | 对端 `device.id`（**不是** IP —— IP 会变） | 已有 `device.id`（`telencephalon/src/security/identity.rs:59,314-320`） |
| `at` | 时间戳 | — |
| `network` | 当时的网络身份（SSID/类型/网关，**不记 BSSID 为判定依据**） | §6.3 |
| `capability` | 用了哪一项能力（推理档 / 模型 id / 记忆区 / agent name） | §2.4 |
| `action` | 发现 / 配对 / 授权 / 访问 / **网络变更** / 撤销 | — |
| `result` | 允许 / 拒绝（**含拒绝原因**：网络不在白名单 / 未授权能力 / 密钥不符） | — |

**落点**：

- **共享闸的访问审计** ⇒ 新写（父仓 ＋ 端脑面）。
- ⚠️ **海马体侧现网完全没有读取埋点** —— `AuditAction::MemoryRead` 只有类型（`hippocampus-core/src/audit/mod.rs:34`），`AuditService` **从未被实例化**（`services/mod.rs:11-59`，`AuditService::create|new` 全仓 0 命中）⇒ ⇒ 记忆读取的审计**要新建**（落点见 §5.3.6）。
- ⇒ ⇒ **「记忆区共享」这一档的审计是本刀里最缺的一块**（要动 hippocampus 仓）。

### 6.7 威胁面

| 威胁 | 简单模式下的暴露 | 防护 |
|---|---|---|
| **同一 SSID 的陌生人**（同一家咖啡厅） | ⛔ 高 —— 同一 SSID ⇒ **网络身份相同** | ① **对端身份**这一维挡住：只有**配对过**的那台 `device.id` 才能进 ⇒ ⇒ SSID 相同但没配对 ⇒ 请求根本不被认；② 配对必须 **A 侧人工确认** ⇒ ⇒ 陌生人拿不到码；③ 建议：配对确认界面**显示对端实例名与用户自定义标签**，让用户认得 |
| **evil-twin AP**（伪造同名 SSID） | ⛔ 高 —— SSID 可伪造 | ① SSID **不作身份**（§6.3）⇒ 真正的门是**对端身份 ＋ 配对密钥**；② 攻击者即便在同 SSID 下，**没有配对密钥**⇒ 请求过不了共享闸；③ 若用户把 A 配对给了 B，攻击者要冒充 B 就得拿到 B 的密钥 ⇒ ⇒ 密钥是唯一真正的凭据 |
| **伪造 SSID**（同上，无 evil-twin 硬件，只是广播同名） | ⛔ 高 | 同上 |
| **热点共享账号**（一家人共用一个热点） | ⛔ 中 —— 同一个热点 ⇒ 同一网络身份 | ① 对端身份挡住；② **建议**：热点这一档**默认不写进白名单**（用户显式加才加）⇒ ⇒ 「连别人热点就不成立」这条由**默认**保证，而不是靠用户记得 |
| **多人共用一台设备** | ⛔ 中 —— 那一台设备上只有一个 `device.id` ⇒ ⇒ 配对授权是「给这台机器」的，不是「给这个人的」 | ① 审计里记 `device.id` **＋** 请求里带的用户标识（若客户端有）⇒ 至少**可追**；② **已知局限**：`device.id` 是**机器**标识 ⇒ 同一台机器上的不同人**共用同一份授权** ⇒ ⇒ 若要「同一台机器上不同人不同授权」，需要把授权键从 `device.id` 换成**用户标识** ⇒ ⇒ **这是本设计的已知边界，写在明处** |
| **配对密钥被拷走** | ⛔ 高 | 密钥绑网络白名单 ⇒ 拷走也要在同一网络才能用；配对 TTL ＋ 撤销即时生效 |

**⇒ 一句话**：**网络白名单管「在哪」，对端身份管「是谁」，密钥管「真的假的」** —— 三者缺一不可；只有 SSID 那一条是**可被冒充的**，所以它只能当环境约束。

---

## 7. 缺口清单与落地顺序

### 7.1 仓内已有（可直接接线）

| # | 已有件 | 落点 | 本刀怎么用 |
|---|---|---|---|
| H1 | mDNS 泛化 browse 路径 | `shadow-desktop/src-tauri/src/mdns.rs:57` `browse_services` | 发现面直接复用 |
| H2 | 移动端泛化 mDNS 入口（真实端口） | `shadow-mobile/lib/services/mdns_discovery.dart`；`MainActivity.kt:739-754` | 同上 |
| H3 | **大脑那张面**（统一入口，三宿主同一） | `encephalon/src/surface.rs:410` `build_brain_face` | 共享能力不新造面 |
| H4 | **门型表**（机器可读 ＋ 闸盯着） | `telencephalon/src/api/door_policy.txt`（288 行）；`scripts/check-door-policy.mjs` | 共享授权表照它的形状做 |
| H5 | 读门/写门/主人门三道门 | `telencephalon/src/api/shadow_auth.rs:44-73`；`security/api_key.rs:6,7` | 共享闸与之**并列**（不是替代） |
| H6 | admin token 的生成/存储/权限约定 | `shadow-desktop/src-tauri/src/admin_token.rs:20-31,56-59,97-105` | 配对密钥照它的形状做 |
| H7 | **`device.id`**（稳定、持久、跨端、与账号解耦） | `telencephalon/src/security/identity.rs:59,314-320` | **对端身份这一维的现成锚** |
| H8 | 能力词表 11 档 ＋ 每档对外路由 | `telencephalon/src/lobes/manifest.rs:48-99` | 推理授权按「能力档」 |
| H9 | 单 agent 寻址与派发 | `shadow.rs:87`；`prefrontal.rs:22,88-97` | 逐 agent 授权 |
| H10 | **HTTP Range 断点续传** | `neuron/src/models/resumable.rs:12-28,92` | 文件分发直接复用 |
| H11 | 模型清单的 sha256/bytes 契约 | `scripts/neuron-bundled-models.json`；`scripts/fetch-bundled-models.mjs:159-168` | LAN 分发的权重校验照抄 |
| H12 | 源优先级（国内镜像优先） | `neuron/src/models/supported.rs:66` | LAN 取不到时的回落链 |
| H13 | 海马体 tenant 隔离 ＋ persona 级授权 | `hippocampus-server/src/auth.rs:238-273`；`engine.rs:637-647` | 记忆共享的底座 |
| H14 | 记忆注入链的现成位置 | `telencephalon/src/lobes/mod.rs:2976-3029`（检索）、`:3057-3088`（客户端筛）、`:1155`（提示词块） | 注入侧二次过滤的落点 |
| H15 | Lance 加列先例 | `hippocampus-storage/src/lance/temporal_dataset.rs:70-102` | 记忆加字段的备选路径 |
| H16 | 零信任双面挂载 ＋ 客户端本地代理 | `encephalon/src/ziti.rs`；`shadow-desktop/src-tauri/src/telencephalon_http.rs:287` | 零信任档（白名单最高档）的现成承载 |
| H17 | 宽绑显式化纪律 ＋ 逃生阀 | `scripts/check-bind-exposure.mjs`（含 `bind-exposure:` 标记） | LAN 面的绑定形状 |
| H18 | 公布地址纪律（端口来自真监听） | `scripts/check-publish-address.mjs` R1/R2b | 自报地址的形状 |
| H19 | 秘密不落广播面的闸 | `scripts/check-secret-plaintext.mjs` | TXT 里不放凭据 |
| H20 | 端口级防火墙脚本 | `scripts/dev-firewall.ps1`（60080 那条在 `:37`） | LAN 面的端口放行（但见缺口 G9） |
| H21 | 审计类型（含 `MemoryRead`） | `hippocampus-core/src/audit/mod.rs:5-19` | 审计字段的起点（但无埋点，见 G13） |
| H22 | 桌面端「冲突/失败」状态面 | `shadow-desktop/src-tauri/src/brain_face.rs:41-102` | 「那个口上不是我」的判据 |
| H23 | 脑面真地址单例（**分支，未合**） | `feat/brain-random-port-20261210` @ `83742c53`：`runtimeBrainAddr.ts` / `brainEndpoint.ts` / `set_runtime_addr` | 自报地址与前端地址同源 |

### 7.2 要新写（本仓）

| # | 缺口 | 落点建议 | 人日 |
|---|---|---|---|
| G1 | **共享授权闸**（能力 × 网络 × 对端 的判定 ＋ 审计埋点） | 端脑面最外层（与门罩并列） | **4–6** |
| G2 | **共享授权表** ＋ `scripts/check-share-policy.mjs`（照 `check-door-policy.mjs` 的形状） | 父仓 `scripts/` ＋ 端脑 `src/api/` | **2–3** |
| G3 | **配对面**（一次性码、双向确认、能力勾选 UI、票据下发） | 桌面设置页 ＋ 移动设置页 | **5–8** |
| G4 | **mDNS 自报恢复**（`_ibloc-brain._tcp`，带真端口 ＋ 能力摘要） ＋ **翻转 `check-lan-discovery.mjs` 的锚** | `shadow-desktop/src-tauri/src/mdns.rs`；`scripts/check-lan-discovery.mjs` | **2–3** |
| G5 | **独立 LAN 面**（宽绑、独立随机端口、只在共享开启时起） | 端脑面组装处（`surface.rs`）＋ 桌面 `telencephalon_http.rs` | **4–6** |
| G6 | **网络身份采集**：桌面 `WlanQueryInterface` 胶水 ＋ 网卡/网关枚举 | 桌面 Rust（新模块） | **4–6** |
| G7 | **网络身份采集**：移动 `ACCESS_WIFI_STATE` ＋ `ConnectivityManager`/NsdManager 侧；**含权限裁定的产品决策** | 移动 Kotlin ＋ Manifest | **3–5** |
| G8 | **网络变更监听 ＋ 冻结/恢复状态机**（两端） | 桌面 Rust ＋ 移动 Kotlin/Dart | **4–6** |
| G9 | **防火墙/端口面**：家庭 Wi-Fi 常被判「公用网络」⇒ 现有 `dev-firewall.ps1` 的 Private/Domain 规则**会挡路** | `scripts/dev-firewall.ps1` | **1–2** |
| G10 | **模型文件分发面**：`GET /lan/models`（清单，带 sha256/arch）＋ `GET /lan/models/{id}/{file}`（Range） | 端脑/neuron 侧新 router | **5–8** |
| G11 | **算力节点的健康/过载判据**（现网 `HealthStatus` 无 `Degraded` 生产者、无过载概念） | 端脑 `registry/mod.rs` ＋ 新判据 | **3–5** |
| G12 | **本机模型清单面**（`/v1/models` 无 hash ⇒ 要现算 sha256 并暴露） | neuron 侧 | **2–3** |

### 7.3 要新写（跨仓）

| # | 缺口 | 仓 | 人日 |
|---|---|---|---|
| G13 | **记忆 owner/可见域字段** ＋ 迁移 ＋ 授权 ＋ 注入二次过滤 ＋ 审计埋点 | **hippocampus**（core/storage/server ＋ 端脑 `lobes/mod.rs`） | **10–15** |
| G14 | 共享闸在**端脑面**的接线（`surface.rs` 组装处） | **encephalon** | **3–5** |
| G15 | 逐 agent 授权时的「只列已授权 agent」裁剪 | **telencephalon** | **2–3** |
| G16 | 零信任档作为「白名单最高档」的可插拔网络身份提供器 | **ziti-rust** / **encephalon** | **4–6**（可延后） |

### 7.4 需跨仓协调（不是本刀能定的）

| # | 事项 | 涉及仓 |
|---|---|---|
| C1 | **`feat/brain-random-port-20261210` @ `83742c53` 何时合入 master** —— 本刀的「真端口同源」依赖它（不依赖也能做，但要自己取 `local_addr()`） | shadow |
| C2 | **`hippocampus-cli` / `hippocampus-mcp` 是否有第二条读写路径**（改了结构要同步） | hippocampus |
| C3 | **注入侧过滤的判定源**：`extract_user_id`（`lobes/mod.rs:1372`）与 `HippoAuth::principal()`（`hippo_store.rs:298`）在现网**是否恒等** | telencephalon |
| C4 | **移动端位置权限立场**：仓内明确拒绝 `ACCESS_FINE_LOCATION`（`AndroidManifest.xml:6-11`），而旧系统读 SSID 需要位置权限 ⇒ ⇒ **需用户裁定** | 用户 |
| C5 | **`resonance` 仓要不要复用**：它的能力图/派发/心跳**已存在但落地度低**（发现只自报、`invoke` 是回声、证书是桩）⇒ ⇒ **本刀不依赖它**，但若将来要「多机能力市场」，它是候选落点 | resonance |

### 7.5 建议的落地顺序

> **第 0 刀状态（2026-12-13）**：**已落地**（分支上，未合 master、未推远端）⇒ ⇒
> ⇒ 落点与读数见专章 `2026-12-13-lan-shared-auth-foundation.md` 的 §11；
> ⇒ **合入次序：大脑仓先、桌面端后**（桌面端依赖大脑仓的新模块）。
>
> **提交**：大脑仓 `b2492f9`（地基）＋ `b1a52a7`（补扁平再导出层）；
> shadow `e7d2a8ce`（地基）＋ `5f56e46c`（胶水对齐真实签名）＋ `1584dcad`（宽绑字面量修复）。
>
> ⚠️ **第 0 刀挖出的真问题**：桌面胶水与真实大脑模块的交界处**有 7 处编译红**
> ⇒ ⇒ 原先的**桩验证**只证明「自己跟自己自洽」⇒ ⇒ 真相靠「真源码 × 真源码」
> ⇒ ⇒ 验证台取得（详见专章 §11.3）。

```text
第 0 刀 ── 地基（不产出用户可见功能，但不做它后面都白做）
  ├─ G4  恢复 mDNS 自报（带真端口）＋ 翻转 lan-discovery 闸的锚
  ├─ G2  共享授权表的形状 ＋ check-share-policy.mjs（先只有表，没有实现）
  ├─ G5  独立 LAN 面（宽绑，默认关，先不做任何能力）
  └─ G6/G7 网络身份采集（两端）  ← 含 C4 权限裁定

第 1 刀 ── 最小可用：推理共享（用户原话的主目标）
  ├─ G1  共享授权闸（含审计埋点）
  ├─ G3  配对面（一次性码 ＋ 双向确认 ＋ 能力勾选）
  └─ 落一条能力：模型推理（按 Capability 的 11 档）

第 2 刀 ── 记忆区共享（公共/私人）
  ├─ G13 海马体 owner/可见域 ＋ 注入二次过滤 ＋ 审计
  └─ 落一条能力：记忆区（只读公共区）

第 3 刀 ── 文件分发与逐 agent
  ├─ G10 LAN 模型面 ＋ G12 清单面
  ├─ G15 已授权 agent 的裁剪
  └─ 落一条能力：模型文件分发 ＋ 逐个 agent

第 4 刀 ── 加固（健康/过载/降级、零信任档、审计补全）
  ├─ G11 过载判据 ＋ 降级策略
  ├─ G16 零信任作为白名单最高档
  └─ G9 防火墙面收口
```

| 刀 | 产出（用户可见） | 人日合计 |
|---|---|---|
| 第 0 刀 | **无**（只有地基） | **13–20** |
| 第 1 刀 | 「两台电脑互相配对，A 把推理能力给 B」 | **9–14** |
| 第 2 刀 | 「A 把记忆公共区给家人，私人区不给」 | **10–15** |
| 第 3 刀 | 「B 从 A 取权重」「A 只给 B 两个 agent」 | **9–14** |
| 第 4 刀 | 「算力过载会回落」「零信任档也能用」 | **8–13** |
| **合计** | | **49–76** |

**⇒ 推荐先做第 0 刀 ＋ 第 1 刀**（合计 **22–34 人日**）：第 1 刀交付的「推理共享」正是用户原话的主目标（「共享模型推理能力」），而第 0 刀的地基（尤其是**独立 LAN 面**与**网络身份采集**）不做就白做。

**⇒ 记忆区（第 2 刀）建议排在文件分发（第 3 刀）之前** —— 理由：记忆共享涉及**跨仓改数据结构**（hippocampus）＋ **注入链**（端脑）⇒ ⇒ 越早做越能与「公共/私人」的产品语义一起定；文件分发是**纯增量**（新 router ＋ 复用续传）⇒ ⇒ 放后面风险更低。

### 7.6 未测到 ＋ 原因（不许估算）

| 项 | 状态 | 原因 |
|---|---|---|
| **第 0 刀的实现** | **已落地（主机级）** | 提交 `e7d2a8ce`／`5f56e46c`／`1584dcad`（shadow）＋ `b2492f9`／`b1a52a7`（大脑仓）⇒ ⇒ 未合 master、未推远端 |
| 共享闸的行为 | **已测（承载级）** | 白名单满足 ⇒ 200 放行、陌生对端 ⇒ 403 ＋ 中文原因 ⇒ ⇒ **真发请求**的端到端断言（验证台 19/19 ＋ 大脑仓 20/20） |
| mDNS 自报在真机被扫到 | **未测** | 本刀未改代码；既有共鸣那条路径的真 roundtrip 单测存在（`mdns.rs:190`） |
| 移动端读 SSID/BSSID | **代码级已接，真机未测** | Kotlin 桥已落地（`NetworkIdentityBridge.kt`）＋ 权限例外已写进 Manifest ⇒ ⇒ **本机没有 Android 设备** ⇒ 真机读数欠 |
| 移动端**启停共享面**那一跳 | **未接** | 通道 `lanShared` 方法 → 内嵌大脑 JNI 共享面 ⇒ ⇒ 本刀移动端只能**管/读**白名单与身份 |
| 桌面端**整 crate** `cargo check --lib` | **未实跑** | 既有债（tauri-build 缺 bundled 资源 ＋ 兄弟仓 `neuron` 与当前 `ort` 版本不合）⇒ ⇒ 用「真源码 × 真源码」验证台取得等价读数，**不冒充整 crate 绿** |
| Lance 加列后旧行读取 | **未测** | 未改代码；⚠️ `schema_guard.rs` 的严格模式行为只有代码级推断 |
| 注入侧过滤的判定源恒等性 | **未测** | 未核实（C3） |
| 零信任网络真跑 | **未测** | `encephalon/src/ziti.rs` 自陈「今天没有 controller ＋ edge router」 |
| CI 上任何一道闸 | **未跑** | 本仓未推远端 ⇒ ⇒ **不许说「CI 上它绿了」** |

---

## 8. 已具备 / 规划中（供落地页用户故事任务取用）

**口径**：**「已具备」＝ 仓内已提交、可被本刀直接接线或复用的组件**；**「规划中」＝ 本刀设计里画的、今天还不存在的东西**。**不许把「规划中」写成「已具备」。**

> ⚠️ **第 0 刀（2026-12-13）落地后的口径补充**：**白名单三维、独立共享面、网络身份采集、mDNS 自报（默认关）** ⇒ ⇒ 归入「**已具备（地基）**」；
> ⇒ ⇒ **但「共享推理／共享记忆／共享文件」仍然是「规划中」** ⇒ ⇒ 落地页**不许**写「已支持局域网共享」

| 能力 | 已具备（可复用组件） | 规划中（尚不存在） |
|---|---|---|
| **互相发现** | ✅ mDNS 泛化 browse（桌面 `mdns.rs:57`、移动 `mdns_discovery.dart`）；✅ 真实端口解析（桌面 `info.get_port()`、移动 `resolvedInfo.port`） | ⬜ `_ibloc-brain._tcp` 自报恢复；⬜ 自报带能力摘要；⬜ 独立 LAN 面的暴露门控；⬜ 「发现页」在无零信任时的可用形态 |
| **配对** | ⬜ **基本全无**（仓内查无 pairing/配对码/授权票据） | ⬜ 一次性码；⬜ 双向确认；⬜ 能力勾选 UI；⬜ 配对票据；⬜ 配对 TTL/心跳 |
| **模型推理共享** | ✅ 脑面统一入口（`surface.rs:410`）；✅ 能力词表 11 档（`manifest.rs:48-99`）；✅ `/v1/chat/completions` 与门型（`door_policy.txt:318`）；✅ `device.id`（`identity.rs:59`）；✅ 健康判据候选 `/shadow/v1/agents`（带 `telencephalon.id`，`shadow.rs:1031-1038`）、`/.well-known/agent.json`；✅ 桌面端冲突状态面（`brain_face.rs:95-102`） | ⬜ 共享授权闸；⬜ 算力节点的用户选择；⬜ 过载判据与降级；⬜ 「那个口上是别人」的跨机判据 |
| **模型文件分发** | ✅ HTTP Range 断点续传（`neuron/src/models/resumable.rs`）；✅ sha256/bytes 清单契约（`neuron-bundled-models.json` ＋ `fetch-bundled-models.mjs:159-168`）；✅ 国内源优先级（`supported.rs:66`） | ⬜ `/lan/models` 清单面；⬜ Range 字节面；⬜ 种子节点的选择规则；⬜ 架构/版本不匹配的前置判定 |
| **记忆区共享（公共/私人）** | ✅ tenant 隔离 ＋ persona 级 Grant（`auth.rs:238-273`）；✅ 检索侧隔离过滤（`engine.rs:637-647`）；✅ 注入链位置（`lobes/mod.rs:2976-3029,3057-3088,1155`）；✅ 加列先例（`temporal_dataset.rs:70-102`）；✅ 审计类型（含 `MemoryRead`，`audit/mod.rs:34`） | ⬜ `owner_id` / `visibility` 字段；⬜ 老数据迁移口径；⬜ **注入侧二次过滤**（现网没有）；⬜ 记忆读取审计埋点（`AuditService` 从未实例化）；⬜ 「公共区」的构建入口 |
| **逐 agent 共享** | ✅ 单 agent 寻址（`shadow.rs:87`）；✅ 单 agent 派发（`prefrontal.rs:22`）；✅ agent 清单面（`shadow.rs:1037`） | ⬜ 授权名单落在 agent name 上；⬜ 「只列已授权 agent」的裁剪；⬜ 「授权了但此刻不可用」的准确说法 |
| **网络白名单** | ✅ `device.id`（对端身份这一维的现成锚）；✅ 移动端 `connectivity_plus` ＋ `ACCESS_NETWORK_STATE`；✅ 宽绑显式化纪律（`check-bind-exposure.mjs`）；✅ 防火墙 Private/Domain 规则（`dev-firewall.ps1:16-19`） | ⬜ 桌面 SSID 采集（`WlanQueryInterface`）；⬜ 移动 `ACCESS_WIFI_STATE`（**待用户裁定**，见 C4）；⬜ 网关/网段识别；⬜ VPN 独立档；⬜ 换网冻结/恢复状态机；⬜ 网络变更审计 |
| **越权防护** | ✅ 门型表（288 行，fail-closed ＋ 闸盯着）；✅ 读门/写门/主人门（`shadow_auth.rs:44-73`）；✅ admin token 纪律（`admin_token.rs`）；✅ 秘密不落广播面（`check-secret-plaintext.mjs`） | ⬜ 共享授权闸（能力×网络×对端）；⬜ 共享授权表 ＋ 闸；⬜ 每配对密钥 ＋ HMAC 不可重放；⬜ 共享侧审计 |
| **零信任（白名单最高档）** | ✅ 双面挂载（`encephalon/src/ziti.rs`）；✅ 客户端本地代理（`telencephalon_http.rs:287`）；✅ ziti v2 线路层（`ziti-rust/crates/ziti-v2`） | ⬜ enrollment 流程（**ziti-rust 查无**，只消费产物）；⬜ 身份即网络的判据接入；⬜ 零信任不可用时的**显式失败**（不静默降级） |

**⇒ 落地页可讲的「已具备」**：**发现路径、门型与钥匙纪律、能力词表、身份锚、续传与权重校验契约、记忆的 tenant 隔离**。

**⇒ 落地页只能标「规划中」的**：**配对、按能力项的授权、网络白名单、跨网络推理路由、模型文件分发、记忆公共/私人区、越权防护的共享闸**。

---

## 9. 顺带核出的既有坑（第⑥条）

| # | 坑 | 事实 | 归属 |
|---|---|---|---|
| K1 | **`lanDiscoveryRemoved.test.ts` 与那几处 60080 写死值** | 桌面端 `shadow-desktop/src/__tests__/lanDiscoveryRemoved.test.ts` 断言「`DEFAULT_ADDR` 仍是回环 60080」。**随机端口分支已把它改成** `expect(http).not.toContain('60080')` ＋ `expect(http).toMatch(/BIND_ADDR[^;]*LOCALHOST[^;]*,\s*0\s*\)/)`（该分支，**未合 master**）⇒ ⇒ master 上今天仍断言 60080。另有 `scripts/check-lan-discovery.mjs:138` 判「默认地址常量不再是回环 60080」也红。 | 随 `feat/brain-random-port-20261210` 合入而变；**本刀落地时必须按「已合/未合」两态写** |
| K2 | **`ZitiClientCard` 里「60080 上是本地代理」的说法** | 该说法在 **master 上字面为真**（`telencephalon_http.rs:287` `serve_client_proxy` 确实把代理绑在 `DEFAULT_ADDR`＝60080；`ZitiClientCard.tsx` 模块头「60080 上坐谁是**启动时**定死的」亦真）。⚠️ **随机端口分支后就不真了** —— 该分支把代理改成绑 `bind_addr()`（端口 0），且 `ZitiClientCard.tsx` 注释已跟着改（「那个口上坐的是**零信任本地代理**」）。⇒ ⇒ **master 与分支两态不同 ⇒ 文档/文案必须标注所依赖的提交。** | 随分支合入而变 |
| K3 | **mDNS 自报是不是带真实端口** | **机制带真端口**（`ServiceInfo::new(..., port, ...)` ＋ `discovered_from` 取 `info.get_port()`）⇒ **不是「mDNS 不带端口」**。⚠️ **真坑在调用点**：旧实现传的是 `bound_addr.port()`（对）⇒ 随机端口时代若传常量就错 ⇒ ⇒ **自报端口必须与 `bind_until_owned` 写进 `BrainFaceStatus.addr` 的同一个 `local_addr()` 同源**。 | 本刀的设计纪律（§2.2） |
| K4 | **脑面不提供 `/healthz` / `/encephalon/health`** | 那两条只在**独立大脑 server** 那一形（`encephalon/src/a2a_server.rs:269,270`）⇒ 桌面内嵌面恒 404 ⇒ ⇒ **健康判据必须落在 `/shadow/v1/*`、`/api/telencephalon/*`、`/hippocampus/api/*`、`/v1/chat/completions` 上** ⇒ ⇒ 且**只有 `/shadow/v1/agents` 带 `telencephalon.id`** 能认人。 | 本刀 §5.2.3 |
| K5 | **跨机 A2A 转发不带任何鉴权头** | `telencephalon/src/a2a/client.rs:85-96,275` 全文件 0 命中鉴权头；接收端 `/a2a/tasks/*` 是 `open`（`door_policy.txt:29`）⇒ ⇒ **共享面不能复用那条路**。 | 本刀 §2.6 的决定 |
| K6 | **`HealthStatus::Degraded` 无生产者** | 枚举三档（`registry/mod.rs:26-30`）但全仓 **0 处赋值** ⇒ ⇒ 「过载/降级」在现网**判不出来**。 | 缺口 G11 |
| K7 | **移动端没有 `ACCESS_WIFI_STATE`** | Manifest 里只有 `ACCESS_NETWORK_STATE` ⇒ ⇒ **读 SSID 今天连权限都不具备** ⇒ ⇒ 且仓内明确拒绝 `ACCESS_FINE_LOCATION` ⇒ ⇒ **需用户裁定**。 | 缺口 G7 ＋ C4 |
| K8 | **`telencephalon.id` / `instance_name` 默认空串** | `telencephalon/src/config/schema.rs:16-18`（`Default` 派生）＋ 桌面端**不产生**该配置文件（`telencephalon_http.rs:355-356` 注释）⇒ ⇒ **不能拿它们当设备标识**（会得到空名）⇒ ⇒ 用 `device.id`。 | 缺口 G7/G8 的键选择 |
| K9 | **`device.id` 是机器标识，不是人** | 同一台机器上多人共用 ⇒ 共用同一份授权 ⇒ ⇒ 「同一台设备上不同人不同授权」**不在本设计的射程内**（明写为已知边界，§6.7）。 | 已知边界 |
| K10 | **海马体审计只有类型没有埋点** | `AuditService` 从未实例化（`AuditService::create\|new` 全仓 0 命中）⇒ ⇒ 「共享了哪项能力」这一层审计**要从零建**。 | 缺口 G13 |
| K11 | **`hippocampus` 的 schema 只检测不迁移** | rule 10（`schema_guard.rs:1-17`）⇒ ⇒ 给 `Memory` 加字段**不能**靠自动迁移 ⇒ ⇒ 走 metadata ＋ `#[serde(default)]`（§5.3.2）。 | 本刀 §5.3.2 的决定 |
| K12 | **Windows 防火墙的 Private/Domain 规则会挡家庭 Wi-Fi** | `scripts/dev-firewall.ps1:16-19,57-64` 只放 Private/Domain ⇒ ⇒ 家庭 Wi-Fi 常被判「公用网络」⇒ ⇒ **入站被系统拦掉** ⇒ ⇒ 表现为「扫得到、连不上」。 | 缺口 G9 |

---

## 10. 未决与需用户裁定

| # | 事项 | 归属 |
|---|---|---|
| Q1 | 移动端**位置权限**立场：仓内明确拒绝 `ACCESS_FINE_LOCATION`，但旧系统读 SSID 需要它 ⇒ ⇒ 要么放弃 SSID 档、要么改立场 | 用户 |
| Q2 | 换网行为默认档：**②（冻结+自动恢复）**（本刀推荐）还是 **①（立即撤销）** | 用户 |
| Q3 | 简单模式是否允许「共享记忆的**写**」：本刀 v1 **只给读** | 用户 |
| Q4 | 「多人共用一台设备」是否需要「按人授权」（超出 `device.id` 的粒度） | 用户 |
| Q5 | 是否复用 `resonance` 仓作为「多机能力市场」的落点（本刀不依赖） | 用户 |
| Q6 | 零信任档与简单档在 UI 上是否并存两个开关（本刀建议并存 ＋ 显式互斥） | 用户 |

