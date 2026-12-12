# shadow 落地页 · 家庭局域网共享用户故事

> **本文是新增文件**（2026-12-11）。落位理由：shadow 仓内**没有**落地页／营销／用户故事类文档位置 ——
> `README.md` 自述「只做落地页摘要」，`docs/superpowers/` 下只有 `architecture`（带日期的设计/审计/实测快照）、
> `plans`（实施计划）、`scenarios`（历史场景设计）、`specs`（设计稿）四类，**没有**面向落地页文案的用户故事类目录。
> ⇒ ⇒ 按仓内惯例（`docs/superpowers/<类目>/YYYY-MM-DD-<主题>.md`，日期前缀 + 主题 kebab-case），
> 本文件落在**新类目** `docs/superpowers/landing/` 下，作为落地页文案与用户故事的事实底稿。
>
> **口径纪律**：本文只描述**已提交**的行为。凡未上线的部分一律显式标注所依赖的仓库与提交；
> 核不出来的一律写「未测到＋原因」，不许估算、不许留空。
>
> **盘点基准（提交树面，2026-12-11）**：
> shadow 父仓 `ed29c917`｜telencephalon `ef00cce`｜encephalon `befc606`｜hippocampus `bac063c`｜
> neuron `bc3b5dc`｜synapse `38c90af`｜resonance `476ddc7`。
>
> **状态标签四档**（每条故事逐能力标注）：
> **✅ 已具备可承诺**（对着已提交行为核对过）｜**🟡 规划中**（依赖哪一笔提交／尚未实现）｜
> **⚪ 未测到＋原因**｜**🔴 不建议对外讲**。
>
> **与「局域网大脑组网」设计稿的关系**：本文件的 🟡 档判定**沿用**已回传并核对通过的那份小结 ——
> 仓内设计稿 `docs/superpowers/architecture/2026-12-11-lan-brain-mesh-and-shared-authorization.md`
> （提交 `shadow@1e216a6a`，分支 `feat/lan-simple-mode-design-20261211`）§8「已具备／规划中小结」。
> ⇒ ⇒ 两份文档的状态口径**同源**，不许各判各的。

---

## 一、落地页短文案（可直接复制）

> 纪律：短文案里**只出现 ✅ 已具备可承诺**的能力。
> 🟡（含「设计已定稿」的那几格）与 ⚪／🔴 的能力一律不进短文案。

**US-01 · 家里的高配机先把模型跑起来**

模型文件走国内镜像（魔搭优先），断了能续传，下完就直接能用。

**US-02 · 每个家人的记忆写进自己那一格**

记忆按身份分桶存、分开检索 —— 你的私人记录不会写进别人的那一格。

**US-03 · 记忆可以自己设保留期，也能一键清空**

「记多久」你自己配；到期就忘；想彻底清掉，一键清空。

**US-04 · 影子在谁身上跑，你自己说了算**

客户端的「大脑地址」可以自己改、自己记住 —— 换台机器接同一套大脑，由你决定。

---

## 二、用户故事（详细版，给设计与文案）

### US-01 · 家里那台高配电脑的主人 —— 模型下载（家庭场景的入口）

**角色**：家里那台高配电脑的主人（带宽好、有独显，先在这台机器上把模型准备好）。

**场景与具体痛点**：
第一次装 shadow，最卡的就是模型：几十个 G 从公网拉，断了要重来，家里人的手机各拉一遍，
带宽被抢光，手机流量跑得精打光。

**用到哪些能力**：
① 模型从国内镜像源下载（魔搭 → hf-mirror → HF）；
② 断点续传与下载进度；
③ 下载完就能用（懒注册）；
④ 权重字节的 sha256 校验契约。

**用户得到什么价值**：
不下重复的、也不下慢的；断了能接着下；下完不等重启。

**该故事依赖的能力当前状态**：

| 能力 | 状态 | 依据（仓库 · 提交 · 落点） |
|---|---|---|
| 国内源优先级（魔搭 → hf-mirror → HF） | ✅ 已具备可承诺 | neuron `bc3b5dc → src/models/supported.rs:66` `SOURCE_PRIORITY = ["modelscope","hf-mirror","huggingface"]`；shadow 侧闸 `scripts/check-neuron-model-download.mjs` **15/15 绿**（本机实测 EXIT=0） |
| HTTP Range 断点续传 + 下载进度 + 计划层 | ✅ 已具备可承诺 | neuron `bc3b5dc → src/models/resumable.rs`（Range + `.part` 游标 + `200 + Content-Range` 也认）；同闸 N3／N9–N12 |
| 下载完即用（懒注册） | ✅ 已具备可承诺 | 同闸 N6：`runtime_for` miss 路径先 `try_register_downloaded` |
| 权重 sha256 校验契约 | ✅ 已具备可承诺 | shadow `ed29c917 → scripts/neuron-bundled-models.json`（每条钉 sha256／bytes／许可／上游）＋ `scripts/fetch-bundled-models.mjs`（对不上就删掉并以退出码 2 失败，不装坏字节） |
| **局域网内从家里那台机器取模型文件**（这一条才是用户原话里「一家人只下一份」） | 🟡 规划中（**尚未实现**） | neuron `bc3b5dc` 的模型源**只有三个公网源**（`src/models/source.rs:316-358`），**无对端源、无本地目录源、无「把本机模型字节发出去」的端点**；`GET /v1/models/{engine}/{id}` 只回元数据与文件名清单，不回字节（`src/models/handlers.rs:217-221`）。缺口：`/lan/models` 清单面、Range 字节面、种子节点选择规则、架构/版本不匹配的前置判定 —— 见设计稿 §5.1（shadow `1e216a6a`）。**可写「设计已定稿」，不能写「已能共享」** |

**这一条对落地页的意义**：短文案只留「国内镜像 + 断点续传 + 下完即用」；
「一家人只下一份」是 🟡，**不进短文案**。

---

### US-02 · 想省流量的家人 —— 把高配电脑当全家的推理机

**角色**：想省流量的家人（手机性能一般、不想在自己设备上跑模型，也不想手机流量被推理吃光）。

**场景与具体痛点**：
家里那台游戏电脑有独显、散热好，本该干正事；家人却各自在手机上跑推理，机器发热、速度慢，
手机流量还跑得精打光。

**用到哪些能力**：
① 一个独立进程把完整大脑端起来（可当家里的服务端）；
② 客户端把「大脑地址」指到家里那台机器；
③ 推理面是一整张 OpenAI 兼容的脸；
④ 多人共用一个推理实例时的排队、隔离与过载降级；
⑤ 「那个口上坐的是不是我以为的那台机器」的跨机判据。

**用户得到什么价值**：
算力集中在家里那台机器，手机只当终端；体验上像在用自己的机器，成本上只付家里那台的电费。

**该故事依赖的能力当前状态**：

| 能力 | 状态 | 依据（仓库 · 提交 · 落点） |
|---|---|---|
| 独立进程端起完整大脑（可当家里的服务端） | ✅ 已具备可承诺 | encephalon `befc606 → src/bin/encephalon-server.rs`（`--port`／`--neuron-port`／`--bind`）；**默认只听回环**，暴露到局域网必须显式 `--bind 0.0.0.0` |
| 客户端可配置并持久化「大脑地址」 | ✅ 已具备可承诺 | shadow `ed29c917 → shadow-desktop/src/pages/TelencephalonStatusPage.tsx`（设置页可改 `connection.baseUrl`）＋ `src/stores/telencephalonStore.ts:90`（`setBaseUrl` 同步 client）＋ `onRehydrateStorage`（重启复原） |
| 推理面是 OpenAI 兼容的一整张脸 | ✅ 已具备可承诺 | neuron `bc3b5dc → src/server/mod.rs:70-126`（`/v1/chat/completions`、`/v1/models`、`/v1/models/pull`…）；脑面统一入口 `encephalon@befc606 → src/surface.rs:410` |
| 门型与钥匙纪律（共享面要复用的那套） | ✅ 已具备可承诺 | telencephalon `ef00cce → src/api/door_policy.txt`（288 行，**匹配不到即关**）＋ `src/api/shadow_auth.rs:44-73`（读门＝影子锁 ∪ admin token；写门＝只认 admin token；主人门＝内部凭据 ∪ admin token） |
| 能力词表 11 档（共享粒度要用它） | ✅ 已具备可承诺 | telencephalon `ef00cce → src/lobes/manifest.rs:92-105`（⚠️ **不是每档一个对外路由**：推理侧有路由的是 8 档；视频那档路由为空串、翻译那档复用 `/v1/chat/completions`；端脑**对外服务**的是 10 档 ＝ 那 8 档 ＋ 视频 ＋ 翻译） |
| 身份锚 `device.id`（对端身份那一维的现成锚） | ✅ 已具备可承诺 | telencephalon `ef00cce → src/security/identity.rs:59` |
| 健康判据候选（"那个口上是谁"） | ✅ 已具备可承诺 | `GET /shadow/v1/agents`（带 `telencephalon.id`，`src/api/shadow.rs:1031-1038`）、`/.well-known/agent.json`；桌面端冲突状态面 `shadow-desktop/src-tauri/src/brain_face.rs:95-102` |
| **跨网络推理路由**（把请求送到对端那台大脑去算） | 🟡 规划中（**尚未实现**） | 设计稿第 1 刀已定稿（shadow `1e216a6a` §2.6／§5.2）——**可写「设计已定稿，落地方案见设计稿」，不能写「已能共享」**。缺的格子：共享授权闸、算力节点的用户选择、过载判据与降级、"那个口上是别人"的跨机判据 |
| **局域网内两台大脑互相发现** | 🟡 规划中（**今天在仓里不存在**） | 2026-12-04 用户逐字「局域网发现是十分不安全的删除这个功能」⇒ 整条链已删（shadow `ed29c917 → bb3aaa1e`），`lan-discovery.json` 也不存在；闸 `scripts/check-lan-discovery.mjs` 已**翻成负向锚**（本机实测 10/10 绿）。**可复用的组件**：桌面 `shadow-desktop/src-tauri/src/mdns.rs:50` `browse_services`（泛化 browse）＋ 移动 `shadow-mobile/lib/services/mdns_discovery.dart`；**缺的格子**：`_ibloc-brain._tcp` 自报恢复、自报带能力摘要、独立 LAN 面的暴露门控、「发现页」在无零信任时的可用形态 |
| **配对**（授权的前提） | 🟡 规划中（**仓内基本全无**） | 仓内查无 pairing／配对码／授权票据；设计稿 §2.5 已定稿（一次性码、双向确认、能力勾选 UI、配对票据、TTL/心跳） |
| **按能力项的授权**（共享授权闸） | 🟡 规划中（**尚未实现**） | 设计稿 §2.4／§4.2 已定稿（能力项白名单、每配对一把密钥、`X-Shadow-Pair` HMAC 不可重放、共享侧审计） |
| **网络白名单**（在哪个网络、共享给哪一台） | 🟡 规划中（**尚未实现**） | 可复用：`device.id`、移动端 `connectivity_plus` ＋ `ACCESS_NETWORK_STATE`、宽绑显式化纪律 `scripts/check-bind-exposure.mjs`、防火墙 Private/Domain 规则；缺：桌面 SSID 采集、移动 `ACCESS_WIFI_STATE`（**待用户裁定**）、网关/网段识别、VPN 独立档、换网冻结/恢复状态机、网络变更审计 |
| 多人共用一个推理实例的**隔离与配额** | 🟡 规划中（**尚未实现**） | neuron `bc3b5dc` 全仓无 tenant／per-client／rate-limit（唯一命中是 `src/mage_vl/runtime.rs:44` 一句 `single-tenant` 的 KV cache 注释，与此无关）；只有模型级并发租约（默认 4 并发、300 s 排队，`src/scheduler/mod.rs:87-131`），且**只对 LLM 生效**（`src/server/dispatch.rs:75`） |
| 独立服务端对局域网的**鉴权** | 🟡 规划中（**尚未实现**） | neuron `bc3b5dc → src/server/mod.rs:139-147` 只有一层 `CorsLayer`（origin/methods/headers 全 `Any`），**无入站 token 校验**（`NEURON_REMOTE_API_KEY` 是**出站**的）。端脑侧独立服务器靠 `TELENCEPHALON_SHADOW_KEY`／`TELENCEPHALON_ADMIN_KEY` 兜底（`encephalon@befc606 → src/a2a_server.rs` `standalone_shadow_key`）——**不配就回落空串**，读门会提前放行（该文件自陈「没配影子锁 ⇒ `/shadow/v1/*` 对任何能打到这个端口的人敞开」） |

**这一条对落地页的意义**：短文案只留「客户端可配置大脑地址」；
「自动发现家里那台机器」「全家共用算力」是 🟡，**不进短文案**。

---

### US-03 · 在意隐私的家庭成员 —— 记忆分公共区与私人区

**角色**：在意隐私的家庭成员（自己的日记、账号、就医记录都在 shadow 里，不想被同住的家人翻到）。

**场景与具体痛点**：
一家人共用一台机器（或一台高配机 ＋ 几台手机），各自都让 shadow 记了点东西；
一不小心，某个人的私密记录被召回进另一个人的对话里 —— 这是**最坏的一种错**。
用户原话：「我可以选择把我的海马体公共记忆区共享给我的家人；这里需要改造海马体增加私人记忆区，
能力（让）用户区分哪些是私密记忆。」

**用到哪些能力**：
① 记忆按「身份（persona／租户）」分桶写、读、检索；
② 检索侧按租户隔离过滤；
③ 注入链按租户取数；
④ **公共区／私人区的划分（可见域字段 + 逐条提升）**；
⑤ 注入侧按可见域的**二次过滤**；
⑥ 记忆读取审计。

**用户得到什么价值**：
各记各的；共享一台机器也不串；而且是**数据面强制**（不是靠 UI 藏起来）；
愿意共享的那部分，可以单独放进「公共区」给家人看。

**该故事依赖的能力当前状态**：

| 能力 | 状态 | 依据（仓库 · 提交 · 落点） |
|---|---|---|
| 记忆按租户分桶（数据面一等列 + 谓词下推） | ✅ 已具备可承诺 | hippocampus `bac063c → hippocampus-storage/src/lance/dataset.rs`：`tenant_id` 是 **NOT NULL 顶层列**（不在 metadata JSON 里），谓词下推进 FTS／向量扫描（`storage.rs` 侧 `filter("tenant_id = '…'")` ＋ `prefilter(true)`） |
| persona 级 Grant 授权模型（owner／collaborator／reader） | ✅ 已具备可承诺 | hippocampus `bac063c → hippocampus-server/src/auth.rs:238-273`（`Grant{readable,writable}`）；`src/auth/jwt.rs` 三角色判定（协作者可读写被授权人格） |
| 检索侧隔离过滤 | ✅ 已具备可承诺 | hippocampus `bac063c → hippocampus-core/src/hybrid_rag/engine.rs:637-647`；端脑侧检索体必带 `tenantId`（`telencephalon@ef00cce → src/lobes/mod.rs` 判据「检索体必须带 `tenantId`」） |
| 注入链的位置（已具备挂点，缺的是过滤） | ✅ 已具备可承诺 | `telencephalon@ef00cce → src/lobes/mod.rs:2976-3029`（召回入口）、`:3057-3088`（客户端侧筛选）、`:1155`（`MEMORY_BLOCK_HINT` 装配） |
| 加列先例（将来加可见域字段有路可仿） | ✅ 已具备可承诺 | hippocampus `bac063c → hippocampus-storage/src/lance/temporal_dataset.rs:70-102`（`ensure_message_speaker_column` ＋ `add_columns(NewColumnTransform::AllNulls(...))`） |
| 审计类型已具备（`MemoryRead` 在位） | ✅ 已具备可承诺 | hippocampus `bac063c → hippocampus-core/src/audit/mod.rs:34` |
| 客户端把「身份」接到「租户」上 | ✅ 已具备可承诺 | shadow `ed29c917 → shadow-desktop/src/stores/memoryStore.ts:214`（人格 id 同时是海马体租户）；移动端 `shadow-mobile/lib/providers/identity_provider.dart:187-202`；`shadow-desktop/src/lib/hippocampusClient.ts:119` 注释逐字：「将来『一个海马体、多个灵魂』是明确要支持的场景 —— 家庭里只部署一个海马体，但每个人都有自己的个人助理」 |
| **「公共记忆区／私人记忆区」这个划分本身**（用户原话的主目标） | 🟡 规划中（**零基础**） | 已提交树里**没有**任何可见域字段：hippocampus `bac063c` 全树 grep `visibility`／`owner_id`／`public_zone`／`private_zone` **零命中**（`Memory` 只有 `tenant_id` 一维），hippocampus 与 telencephalon 的工作区里也 grep 不到「公共区／私人区」改造痕迹 ⇒ ⇒ 没有未提交的在飞面可指。缺：`owner_id`／`visibility` 字段、老数据迁移口径（默认 Private）、**注入侧二次过滤**（现网没有）、读取审计埋点（`AuditService` 从未实例化）、「公共区」的构建入口（逐条提升）—— 见设计稿 §5.3（shadow `1e216a6a`） |
| 端脑侧「把某个人格授权给家人」的**自助入口** | 🟡 规划中（**已提交但未接线**） | telencephalon `ef00cce` 有 `src/acl/`（principal／persona／grant／credential／revoked_jti 五张表，libSQL 承载，`src/lib.rs:20` `pub mod acl;`），但 `git grep acl -- src/api src/boot.rs` **零命中** ⇒ ⇒ 控制面**已提交、未接线** ⇒ 用户今天无法自助授权 |
| **一台机器多账号**（多家人共用一台） | 🟡 规划中（**尚未实现**） | 端脑账号→人格是**进程级**单例（telencephalon `ef00cce → src/security/identity.rs:81` `PROCESS_ACCOUNT`）⇒ ⇒ 一台端脑进程今天只有一个账号 ⇒ 「一个海马体多个灵魂」在产品接线上还差这一格 |
| 已知的越权残留 | ⚪ 未测到＋原因 | hippocampus `bac063c → hippocampus-server/src/auth.rs:86-90` 自陈「One residual hole」：`GraphDecisionStore::get` 在本租户未命中时**回落到扫描所有租户** ⇒ ⇒ `GET /api/decisions/{id}` 仍可能返回他人的决策 ⇒ ⇒ **「私人记忆绝不外泄」这句话今天不能写进落地页** |

**这一条对落地页的意义**：短文案只留「记忆按身份分桶、分开检索」；
「公共区／私人区」「授权给家人」是 🟡，**一句都不能进**。

---

### US-04 · 在意隐私的家庭成员 —— 记忆保留期与一键清空

**角色**：介意记忆留太久的家人（希望它忘掉该忘掉的，也希望能彻底清干净）。

**场景与具体痛点**：
不知道 shadow 到底记了什么、记多久；想清空又怕「删了一半」（界面说清了，盘上还在）。

**用到哪些能力**：
① 用户可配的遗忘窗口；② 记忆清空面；③ 记忆层的用法说明（让模型真的用上检索到的记忆）。

**用户得到什么价值**：
「多久遗忘」自己说了算；一键清空且**真的**从存储里删掉。

**该故事依赖的能力当前状态**：

| 能力 | 状态 | 依据（仓库 · 提交 · 落点） |
|---|---|---|
| 保留期可配 + 超期不再被想起 + 超期从存储里真删 | ✅ 已具备可承诺 | shadow `ed29c917 → scripts/check-memory-retention.mjs` **8/8 绿**（本机实测 EXIT=0）：M1 配置面／M2 非法值 fail-safe（永不过期）／M3 召回面过滤／M4 列表面过滤／M5 真删／M6 行为级见证在位 |
| 两端设置页有「记忆保留」与「完全清空」入口 | ✅ 已具备可承诺 | shadow `ed29c917 → 236b160a`（两端设置界面补上「记忆保留」那一格）、`54e1605f`（桌面端五个核按钮 ＋ 打字确认才触发） |
| 记忆层真的被用上（模型会用检索到的事实） | ✅ 已具备可承诺 | shadow `ed29c917 → scripts/check-memory-layer-surface.mjs` **5/5 绿**（本机实测 EXIT=0） |

---

### US-05 · 家里人 —— 零信任那条路（不跑本地大脑，直接用家里那台）

**角色**：手机性能不够、也不想在自己设备上开脑子的家人。

**场景与具体痛点**：
手机跑不动大模型；装了个 App 却发现每句话都要等、风扇呼呼转。

**用到哪些能力**：
① 零信任客户端模式（本地只起代理，脑子在远端）；② 零信任发布模式（本机把脑面发到零信任网）。

**用户得到什么价值**：
手机只当终端，脑子在别处；换网络也不必重配。

**该故事依赖的能力当前状态**：

| 能力 | 状态 | 依据（仓库 · 提交 · 落点） |
|---|---|---|
| 零信任**双面挂载**（服务端承载级实现已在） | ✅ 已具备可承诺 | encephalon `befc606 → src/ziti.rs` 模块头：「形态：双面挂载」；客户端本地代理 `shadow-desktop/src-tauri/src/telencephalon_http.rs:287`；ziti v2 线路层 `ziti-rust/crates/ziti-v2` |
| 零信任客户端／发布模式的设置面在位 | ✅ 已具备可承诺 | shadow `ed29c917 → shadow-desktop/src/components/settings/ZitiClientCard.tsx`；移动端 `shadow-mobile/android/.../EncephalonRuntime.kt:298` `setZitiClient(...)`、`:341` `setHippocampusBaseUrl(...)`；发现页受零信任门控（移动端 `discovery_screen.dart:168`、桌面 `DiscoveryPage`） |
| **零信任网络真的跑起来** | ⚪ 未测到＋原因 | `encephalon@befc606 → src/ziti.rs` 模块头自陈：「零信任网络本身**一次都没跑过**（今天没有 controller ＋ edge router）⇒ ⇒『ziti 那条路能通』这件事**仍未验**」⇒ ⇒ **只能说「承载级实现已在，网络未验」**，不能写成「已通」 |
| 零信任 **enrollment**（发身份文件） | 🟡 规划中（**尚未实现**） | 仓内只**消费** enrollment 的产物（身份 JSON），**无**发证流程（ziti-rust 查无 `POST /enrollments` 一类代码）；`shadow-mobile/ARCHITECTURE.md` 也记着「身份文件分发 UI 没做」⇒ ⇒ 用户今天拿不到身份文件 |
| 零信任不可用时的**显式失败**（不静默降级） | 🟡 规划中（**尚未实现**） | 设计稿 §3.4／§8（shadow `1e216a6a`） |

---

> **以下 US-08 是同一集合里的另一条**（US-01…US-05 讲「家庭局域网共享」，这一条讲「数字人学动作」）。
> 字段、语气、粒度、状态四档全部沿用上面那几条 —— **既有故事的措辞一个字未改**。
>
> **编号取 US-08**：US-06／US-07 已被音乐创作那两条占用（分支 `feat/user-stories-music-20261211@5b91d558`，不在本分支上）⇒ ⇒ 两条线合并时不撞号。
>
> **口径纪律（与本文一致）**：数字人学动作这条能力**尚未实现** ⇒ ⇒ 这一条**整体是 🟡 规划中（数字人线，尚未实现）** ⇒ ⇒
> **不进落地页短文案、不进能力清单、不进任何下载承诺**；最多进路线图那一格。
> 凡未实测的**识别精度／延迟／体积**数字 ⇒ ⇒ **一律不写**。
>
> **事实来源（提交树面，2026-12-12）**：shadow `a93cd30d`｜neuron `main@6692ac4`｜neuron `feat/skeleton-20261211@5f9be3f`｜mirage `41dd54d`。

### US-08 · 想让数字人学自己动作的人 —— 打开摄像头学动作，学会后复现或跟随

**角色**：想让数字人（Mirage）学自己动作的人（想在镜头前做一个姿态或手势，让影子学会；
学会以后它能照着做出来，或者自己一动它就跟着动）。

**场景与具体痛点**：
数字人今天会看、会眨、会说话，身体动作却要靠人事先把动作准备好；用户想让数字人学的是**自己**的动作 ——
在镜头前抬个手、挥个手、比一个手势，希望它学会以后能复现出来，或者自己一动它就跟着动。
今天没有这条路：既没有「为了学动作而打开摄像头」的入口，也没有把学到的动作用回数字人身上的那一段。
用户原话（2026-12-12）：「数字人还需要支持打开摄像头学习用户的动作」。

**用到哪些能力**：
① 打开摄像头采集用户的动作（姿态、手势）；
② 从画面里提取骨骼／关键点（这一格要靠骨骼提取能力）；
③ 把一次或几次示范「学成」一段可复用的动作（关键帧／动作库：存哪、怎么寻址、怎么删）；
④ 复现：数字人把学到的动作播出来；
⑤ 跟随：数字人实时跟着用户当前的动作动；
⑥ 摄像头画面怎么处理 —— 这是**这条故事对实现提出的要求**（采集要由用户明确开启；画面怎么处理、
   动作存不存、存多久、怎么删，要由实现给出并交用户决定），**不是今天已有的保证**。

**用户得到什么价值**：
数字人不只是播别人做好的动作，而是能学「你的」动作：学会之后能复现给你看，也能跟着你一起动。

**该故事依赖的能力当前状态**：**🟡 规划中（数字人线，尚未实现）** —— 整条链没有一格是已具备的。

| 能力 | 状态 | 依据（仓库 · 提交 · 落点） |
|---|---|---|
| 打开摄像头采集用户动作 | 🟡 规划中（**尚未实现**） | shadow `a93cd30d` 已提交树里的摄像头采集只服务拍照／多模态输入／视觉问答那一族（`shadow-mobile/lib/services/in_app_camera_service.dart`、`shadow-desktop/src-tauri/src/video_source.rs` 等）⇒ ⇒ **没有**「为了学动作而采集」这一格；neuron `main@6692ac4` 与骨骼分支 `feat/skeleton-20261211@5f9be3f` 上 `git grep -il camera` 都只命中两个词表文件（`models/MiniCPM5-2B/tokenizer.json`、`models/sherpa-sensevoice/tokens.txt`）⇒ ⇒ **无摄像头采集实现** |
| 骨骼／关键点提取（学动作要靠它） | 🟡 规划中（**在开发分支上，未并入 neuron 主线**） | 数字人骨骼分支 `feat/skeleton-20261211` **还在开发、未并入 neuron 主线**：neuron `main@6692ac4` 的已提交树 `git grep -il dwpose main` **零命中**（退出码 1）；骨骼提取（DWPose 全身 ONNX，`POST /v1/pose/detect` 与 `POST /v1/pose/video`）只在 tip `5f9be3f` 上，`git branch --all --contains feat/skeleton-20261211` **只含它自己**；该笔自陈「未做：视频容器解码、进程内 dispatch、tract 腿、Android 真机读数」⇒ ⇒ 没有任何可对外讲的实跑读数 |
| 把示范「学成」可复用的动作（动作库、存哪、怎么寻址） | 🟡 规划中（**尚未实现**） | 数字人仓 mirage `41dd54d` 的 README 自陈：骨骼那一刀「**只有通道，没有动作本体**」——`.mirage-motion` 格式、动作库、触发、离线生成管线都在后面的刀里 ⇒ ⇒ 「学动作」这一格没有任何已提交实现 |
| 复现（把学到的动作播出来） | 🟡 规划中（**尚未实现**） | mirage `41dd54d` 只有 Rust 侧的姿态通道（`mirage_core::pose` ＋ `set_pose`），README 自陈「**C ABI 上还没有姿态函数** ⇒ ⇒ 宿主（Flutter／JNI）暂时驱动不了动作」⇒ ⇒ 从宿主到数字人这一段没接 |
| 跟随（实时跟着用户动） | 🟡 规划中（**尚未实现**） | 同上；实时这一格连设计与判据都查无 ⇒ ⇒ **没有任何已提交实现** |
| 摄像头画面怎么处理（开不开启、存不存、怎么删） | 🟡 规划中（**这是这条故事对实现的要求，不是现有保证**） | 已提交树里没有任何实现或判据能支撑对外说法 ⇒ ⇒ 今天**不许**对摄像头画面给出任何隐私或安全结论；这一格只能写成**实现时必须满足的要求**，落地后逐条对着已提交行为核过才可能升级 |

**这一条对落地页的意义**：整条是 🟡（数字人线，尚未实现）⇒ ⇒ **不进短文案、不进能力清单、不进任何下载承诺**；最多进路线图那一格。
**不许**把它写成「数字人已经能学你的动作」或「能跟着你动」；也**不许**替它写任何关于摄像头画面的隐私或安全结论。

---

## 三、故事 vs 实现现状 —— 差距清单

> 只指**缺口**与**依赖**，不承诺时间与形态。
> 缺口编号 G1–G11 与设计稿 §7／§8 同源（shadow `1e216a6a`）。

| # | 缺口 | 挡在哪 | 依赖（仓库 · 提交/分支） | 涉及的故事 |
|---|---|---|---|---|
| G1 | **模型文件分发**：无 `/lan/models` 清单面、无 Range 字节面、无种子节点选择规则、无架构/版本前置判定 | neuron `bc3b5dc` 的 `Source` 可插拔但只注册了三个公网源（`src/models/source.rs:316-358`）；`GET /v1/models/{engine}/{id}` 只回元数据（`src/models/handlers.rs:217-221`） | 设计稿 §5.1（shadow `1e216a6a`）。可复用的已具备件：`neuron/src/models/resumable.rs`、`shadow@ed29c917 scripts/neuron-bundled-models.json` ＋ `fetch-bundled-models.mjs:159-168` | US-01 |
| G2 | **局域网互相发现**：`_ibloc-brain._tcp` 自报不存在 | 2026-12-04 整条删除（`shadow@ed29c917 → bb3aaa1e`）；`lan-discovery.json` 不存在；闸 `scripts/check-lan-discovery.mjs` 已翻成**负向锚** | 落地前必须**先按新裁定翻这道负向锚**（同 2026-12-04 那样翻），不是「把闸修好」。可复用的已具备件：泛化 browse（桌面 `mdns.rs:50`、移动 `mdns_discovery.dart`）、真实端口解析 | US-02 |
| G3 | **配对**：仓内查无 pairing／配对码／授权票据 | — | 设计稿 §2.5（一次性码、双向确认、能力勾选 UI、配对票据、TTL/心跳） | US-02 |
| G4 | **共享授权闸**（能力项 × 网络身份 × 对端身份）：无 `/lan` 面、无授权表、无闸 | 既有门型表（`door_policy.txt`）里没有共享那一维；`check-bind-exposure.mjs` 钉着「源码级不许宽绑」 | 设计稿 §2.4／§4.2（能力项白名单表照门型表的形状做 ＋ 另写 `check-share-policy.mjs` 盯它；每配对一把密钥 ＋ `X-Shadow-Pair` HMAC 不可重放；空密钥一律拒绝，**不继承影子锁「空即放行」**） | US-02 |
| G5 | **跨网络推理路由**（把请求送到对端那台机器去算）：无共享授权闸、无算力节点的用户选择、无过载判据与降级、无「那个口上是别人」的跨机判据 | — | 设计稿第 1 刀（§2.6／§5.2）。可复用的已具备件：脑面统一入口、能力词表 11 档、`/v1/chat/completions` 与门型、`device.id`、健康判据候选、桌面端冲突状态面 | US-02 |
| G6 | **网络白名单**：无桌面 SSID 采集、无移动 `ACCESS_WIFI_STATE`（**待用户裁定**）、无网关/网段识别、无 VPN 独立档、无换网冻结/恢复状态机、无网络变更审计 | 桌面 Rust 侧查无任何网络枚举 API（无 `if-addrs`／`network-interface`／`sysinfo` 依赖） | 设计稿 §6（网络身份分四档：`wifi:<SSID>`／`ethernet:<网关>`／`hotspot:<网关>`／`cellular`／`vpn:<隧道>`；蜂窝与 VPN 永远不匹配 ⇒ 天然 fail-closed）。可复用的已具备件：`device.id`、`connectivity_plus` ＋ `ACCESS_NETWORK_STATE`、宽绑显式化纪律、防火墙 Private/Domain 规则 | US-02 |
| G7 | **多人共用一个推理实例的隔离与配额** | neuron `bc3b5dc` 全仓无 tenant／per-client／rate-limit；只有模型级并发租约（4 并发）且只对 LLM 生效（`src/scheduler/mod.rs:87-131`、`src/server/dispatch.rs:75`） | 设计稿 §2.4／§4.2 | US-02 |
| G8 | **独立服务端对局域网的鉴权**：入站只有一层 CORS（Any），无 token 校验 | neuron `bc3b5dc → src/server/mod.rs:139-147` | 端脑侧独立服务器现靠 `TELENCEPHALON_SHADOW_KEY`／`TELENCEPHALON_ADMIN_KEY` 兜底，**不配即回落空串** ⇒ 读门放行（`encephalon@befc606 → src/a2a_server.rs`） | US-02 |
| G9 | **「公共记忆区／私人记忆区」**：无 `owner_id`／`visibility` 字段 | 已提交树零命中（`Memory` 只有 `tenant_id` 一维）；hippocampus 与 telencephalon 的工作区也无在飞改造 | 设计稿 §5.3：加字段（走 metadata ＋ `#[serde(default)]` 兼容旧行）、检索侧按可见域过滤、**注入侧二次过滤**（现网没有）、读取审计埋点（`AuditService` 从未实例化）、「公共区」构建入口 | US-03 |
| G10 | **端脑 ACL 控制面未接线**（用户无法自助授权/撤销）+ **一台机器多账号** | `telencephalon@ef00cce → src/lib.rs:20` 有 `pub mod acl;`，但 `src/api`、`src/boot.rs` 里 grep **零命中**；账号→人格是**进程级**单例（`src/security/identity.rs:81` `PROCESS_ACCOUNT`） | 给 `src/acl` 补路由（数据面 grant 模型已在：hippocampus `bac063c → hippocampus-server/src/auth/jwt.rs` 三角色）＋ 多账号形态 | US-03 |
| G11 | **零信任 enrollment 与「不可用时显式失败」**；**已知越权残留** | ziti-rust 查无发证流程；hippocampus `bac063c → hippocampus-server/src/auth.rs:86-90` 自陈 `GraphDecisionStore::get` 跨租户回落（`GET /api/decisions/{id}` 可能返回他人决策） | enrollment 流程（今日查无）＋ 显式失败（设计稿 §3.4／§8）；残留洞要改 `DecisionStore` 契约（给 tenant 时不跨租户回落），连带处理迁移前 `default` 桶 ⇒ 是**迁移决策**，不是机械改动 | US-03 / US-05 |

---

## 四、给文案同学的取用口径

1. **能承诺的只有四件事**（全是 ✅，逐条对着上面表格里的提交核过）：
   ① 模型从国内镜像（魔搭优先）下载、可断点续传、下完即用、权重按 sha256 校验；
   ② 客户端可配置并持久化「大脑地址」；
   ③ 记忆按身份分桶、检索按租户隔离过滤；保留期可配、可一键清空；
   ④ 零信任的**承载级实现**已在（客户端代理与双面挂载）。
2. **只能标「规划中」的**（设计已定稿，落地方案见设计稿 `docs/superpowers/architecture/2026-12-11-lan-brain-mesh-and-shared-authorization.md`）：
   局域网互相发现、配对、按能力项的授权、网络白名单、跨网络推理路由、模型文件分发、记忆公共/私人区、越权防护的共享闸。
3. **一句都别暗示的**：
   「两台大脑能互相发现」（该功能整条删除，且闸是负向锚）、
   「已经能共享推理／共享模型文件」（设计成稿，未实现）、
   「记忆有公共区和私人区」（零基础）、
   「零信任已通」（网络一次没跑过，enrollment 查无）、
   「记忆绝不外泄」（注入侧无二次过滤，且有一个已登记的跨租户残留）。
4. **US-02 的措辞陷阱**：可以说「客户端能自己改大脑地址，指向家里那台机器」；
   **不可以说**「手机会自动发现家里的电脑」—— 发现那格今天不存在。
5. **不要把「组件已具备」写成「能力已具备」**：泛化 browse、门型表、能力词表、`device.id`、
   续传与 sha256 契约、tenant 隔离 —— 这些是**可复用的零件**，拼起来的那条用户路径才是「能力」。
