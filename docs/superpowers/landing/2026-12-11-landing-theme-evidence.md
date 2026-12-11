# 落地页四主题 · 取证对照表（主张 → 出处）

> **落位理由**：本仓已有一份《家庭局域网共享用户故事》（`docs/superpowers/landing/2026-12-11-landing-user-stories-family-lan-sharing.md`），
> 那一篇覆盖的是**用户故事**（角色／痛点／价值）与**三件规划中**的能力。
> 2026-12-11 落地页主线改成「本地优先／隐私与安全／记忆会学习／仿生大脑架构」之后，
> 这四个主题各自的主张需要**逐条**对着已提交代码核一遍 ⇒ ⇒ 于是另起本篇做**取证对照表**。
>
> **口径纪律**：本篇只描述**已提交**行为。
> 每条「已具备／架构事实」都要用 `git show <rev>:<path>`（或 `git grep <rev> -- <path>`）对着**提交树**核过；
> 核不出来的一律写「**未测到＋原因**」或「**规划中（依赖哪一笔／尚未实现）**」，不许估算、不许留空、不许把未实现写成已具备。
>
> **盘点基准（提交树面，2026-12-11）**：
> shadow 父仓 `b8668251`（本刀的基线）｜telencephalon `ef00cce`｜encephalon `befc606`｜hippocampus `bac063c`｜
> neuron `bc3b5dc`｜amygdala `74b74b2e`｜synapse `38c90af`。
>
> ⚠️ **shadow 那一笔为什么引 `b8668251`**：它是「落地页首版」那一笔的提交树，
> 与 `ed29c917` 的**产品代码面逐字节相同** —— 两者的 diff 只落在 `landing/`、措辞闸、Pages workflow、
> `AGENTS.md` 与用户故事文档 ⇒ ⇒ ⇒ 对**产品代码**的取证两笔等价 ⇒ ⇒ ⇒ 本篇与**页面出处表**统一取
> **较新的那一笔**（`b8668251`），免得同一页上出现两个 shadow 提交号、读起来像两套口径。
> ⚠️ 兄弟仓在飞面（neuron 69 项／端脑 72 项未提交）**一个字都没进页面**。

---

## 取证方法

| 步骤 | 命令 | 用途 |
|---|---|---|
| 取一件已提交的文件 | `git -C <repo> show <rev>:<path>` | 核「这句话在提交树里是不是真的」 |
| 在提交树里搜 | `git -C <repo> grep -n "<pattern>" <rev> -- <path>` | 核「有没有调用点／有没有接线」 |
| 看调用点而非定义 | 同上（搜**符号名**） | 区分「组件已提交」与「能力已接线」 |
| 看文件是否存在 | `git -C <repo> ls-tree -r --name-only <rev> -- <path>` | 核「这条路径在提交树里存不存在」 |

> ⚠️ **纪律**：**不以工作树为准** ⇒ ⇒ 兄弟仓工作区里有大量未提交的在飞改动 ⇒ ⇒ 只认提交号。

---

## 一、主题一 · 本地优先（Local-first）

| 主张 | 状态 | 出处（仓库 · 提交 · 文件＋行号） | 核法 |
|---|---|---|---|
| 桌面端把「大脑那张面」绑在 `127.0.0.1:60080` | 已具备 | shadow · `b8668251` · `shadow-desktop/src-tauri/src/telencephalon_http.rs` — `DEFAULT_ADDR = SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), 60080)` | `git show` |
| 独立服务器**默认只听回环**，宽绑必须显式 `--bind` | 已具备 | encephalon · `befc606` · `src/bin/encephalon-server.rs` — 注释逐字「**默认回环** —— 宽绑定必须显式」＋ `src/a2a_server.rs::standalone_bind_host` | `git show` |
| 推理跑在本机引擎上（llama.cpp／candle／mistral.rs／LiteRT／MNN） | 已具备 | neuron · `bc3b5dc` · `src/llm/llamacpp_runtime.rs` ＋ `candle_runtime.rs` ＋ `mistralrs_runtime.rs` ＋ `litert_runtime.rs` ＋ `mnn_runtime.rs` | `git ls-tree` |
| 客户端不直接调推理，只走端脑 | 已具备（架构事实） | shadow · `b8668251` · `ARCHITECTURE.md`「改代码前必读的约束」第 1 条（桌面端 `neuron_infer` 命令已整个拆掉） | `git show` |
| 记忆存在本机盘上的 Lance 数据集 | 已具备 | hippocampus · `bac063c` · `hippocampus-storage/src/lance/config.rs` — `StorageMode::Local`；根目录 `HIPPOCAMPUS_DATA_DIR`，缺省是程序同级 `data/lance` | `git show` |
| 权重落在本机，按 sha256 对账，对不上就删并以退出码 2 失败 | 已具备 | shadow · `b8668251` · `scripts/neuron-bundled-models.json`（逐条钉 sha256／bytes／许可／上游）＋ `scripts/fetch-bundled-models.mjs` | `git show` |

### 必须联网的两处（页面如实写出，不藏）

| 环节 | 状态 | 出处 |
|---|---|---|
| 模型下载：魔搭 → hf-mirror → Hugging Face，走断点续传 | 已具备 | neuron · `bc3b5dc` · `src/models/supported.rs:66` `SOURCE_PRIORITY = ["modelscope","hf-mirror","huggingface"]`；`src/models/resumable.rs`（HTTP `Range` ＋ `.part` 游标） |
| **记忆的巩固与反思要调一个 LLM**；端点优先级 `LLM_API_BASE` ＞ 大脑那张面 ＞ 云端默认 | 已具备（机制）／⚠️ **默认可能走云端** | hippocampus · `bac063c` · `hippocampus-server/src/lib.rs:517`（注释逐字「优先级：显式的 `LLM_API_BASE` > 大脑那张面 > 云端默认」）；`hippocampus-core/src/multimodal.rs::brain_endpoint_from_env`（脑面端点要 `HIPPOCAMPUS_BRAIN_BASE` 才有）⇒ ⇒ ⇒ **桌面端没有设这个变量** ⇒ ⇒ ⇒ 未配置时那一步走云端 |
| 局域网内从家里那台机器取模型文件 | **规划中（尚未实现）** | neuron · `bc3b5dc` 的 `src/models/source.rs` 只注册三个公网源；`GET /v1/models/{engine}/{id}` 只回元数据与文件名清单，不回字节 ⇒ ⇒ 没有对端源、没有本地目录源 |

---

## 二、主题二 · 隐私与安全（Privacy & security）

| 主张 | 状态 | 出处（仓库 · 提交 · 文件＋行号） |
|---|---|---|
| 记忆按身份分桶（数据面一等列 ＋ 谓词下推） | 已具备 | hippocampus · `bac063c` · `hippocampus-storage/src/lance/dataset.rs` — `tenant_id` 是 NOT NULL 顶层列 |
| 检索按租户隔离过滤 | 已具备 | hippocampus · `bac063c` · `hippocampus-core/src/hybrid_rag/engine.rs:637` — 检索体必带 `tenant_id` |
| persona 级三角色授权（owner／collaborator／reader） | 已具备 | hippocampus · `bac063c` · `hippocampus-server/src/auth.rs:238-273`（`Grant{readable,writable}`）＋ `src/auth/jwt.rs` |
| 门型与钥匙纪律，**匹配不到即关** | 已具备 | telencephalon · `ef00cce` · `src/api/door_policy.txt`（读门／写门／主人门）＋ `src/api/shadow_auth.rs:44-73`（读门＝影子锁 ∪ admin token；写门＝只认 admin token） |
| 保留期可配 ＋ 到期真删（不是「不召回但还躺在盘上」） | 已具备 | shadow · `b8668251` · `scripts/check-memory-retention.mjs`（8 条判据）＋ telencephalon · `ef00cce` · `src/memory_policy.rs`（端脑侧算年龄，不改存储契约） |
| 一键清空（两端设置页，手打确认才触发） | 已具备 | shadow · `b8668251` · 提交 `236b160a`（两端设置界面）＋ `54e1605f`（桌面端核按钮与打字确认） |
| 零信任**承载级实现**已在；零信任网络本身未验 | 已具备（承载级）／⚠️ **未测到＋原因** | encephalon · `befc606` · `src/ziti.rs` 模块头自陈「零信任网络本身**一次都没跑过**（今天没有 controller ＋ edge router）」 |
| 客户端可配并持久化「大脑地址」 | 已具备 | shadow · `b8668251` · `shadow-desktop/src/stores/telencephalonStore.ts:90`（`setBaseUrl` ＋ `onRehydrateStorage`）＋ `shadow-mobile/lib/providers/telencephalon_provider.dart:275` |

### 已知缺口（页面必须写出来，且**不许**用绝对化措辞）

| 缺口 | 出处 | 页面口径 |
|---|---|---|
| **跨租户回落残留**：某些按 id 取记录的接口，本租户没命中时回落去扫所有租户 | hippocampus · `bac063c` · `hippocampus-server/src/auth.rs:86-90`（自陈「One residual hole」） | 「今天还不能承诺记忆不会跨租户外流」 |
| **注入侧没有按可见域的二次过滤**：记忆按人分「公共记忆区／私人记忆区」**尚未实现** | hippocampus · `bac063c` 全树 grep `visibility`／`owner_id`／`public_zone`／`private_zone` **零命中**（`Memory` 只有 `tenant_id` 一维）；telencephalon · `ef00cce` · `src/lobes/mod.rs` 有注入链挂点但**没有第二道过滤** | 标「**规划中**（设计已定稿、代码未实现）」 |
| **独立服务器的影子锁回落空串**：不配钥匙时读门提前放行 | encephalon · `befc606` · `src/a2a_server.rs`（`standalone_shadow_key`；该文件自陈「没配影子锁 ⇒ `/shadow/v1/*` 对任何能打到这个端口的人敞开」） | 「暴露到局域网之前，钥匙得自己配上；这不是默认值」 |
| 独立服务端对局域网的**入站鉴权**只有一层 CORS（Any），无 token 校验 | neuron · `bc3b5dc` · `src/server/mod.rs:139-147` | 属**规划中**一族的背景事实，本轮不进页面正文（只进本表） |

---

## 三、主题三 · 记忆会学习（A memory that learns）

> ⚠️ **这一主题最需要取证** ⇒ ⇒ ⇒ 已提交树里**有**机制，但「机制在仓内」≠「今天在你机器上生效」⇒ ⇒ ⇒ 两处限制写在页面上。

| 机制 | 状态 | 出处（仓库 · 提交 · 文件＋行号） | 是否**接线**（不是只写了文件） |
|---|---|---|---|
| **巩固**：后台把攒下的记忆提炼成「洞见」并写回记忆 | 已具备（机制级✔） | hippocampus · `bac063c` · `hippocampus-core/src/consciousness/consolidate.rs`（`Consolidator::run` → `insight.as_memory`）＋ `daemon.rs`（阈值 20／批量 50／轮询 1 s，见 `config.rs`） | **是**：`hippocampus-server/src/main.rs` 起 `ConsolidatorDaemon`；`src/handlers.rs:332` 记录插入计数；仓内有行为级见证 `hippocampus-server/tests/consolidator_e2e.rs`（低于阈值不跑／关掉不跑／写进一条记忆会累加计数） |
| **反思**：按问题检索并给出关键发现／相关记忆／建议 ⚠️ **带开关** | 已具备（机制级✔）／⚠️ **关掉 ⇒ 503** | hippocampus · `bac063c` · `hippocampus-core/src/consciousness/reflect.rs`（`OnDemandReflect::reflect`）＋ `hippocampus-core/src/consciousness/config.rs`（`ReflectConfig::default()` ⇒ `enabled = true`，**缺省开**） | **是**：服务端路由 `hippocampus-server/src/handlers.rs:898`；⚠️ **`reflect.enabled` 关掉 ⇒ 直接 `503 SERVICE_UNAVAILABLE`（`reflection_not_enabled`）**，不是悄悄降级成空结果 |
| **观察与摘要**：写入时记时间线事实 ＋ 两级摘要（L0／L1） | 已具备（机制级✔） | hippocampus · `bac063c` · `hippocampus-core/src/consciousness/observer.rs` ＋ `summary.rs` | **是**：`hippocampus-server/src/handlers.rs:346`（`HIPPOCAMPUS_OBSERVER=off` 可关） |
| **实体图谱随记忆生长**：抽实体、建节点、加共现边 | 已具备（机制级✔） | hippocampus · `bac063c` · `hippocampus-core/src/extraction/linker.rs`（`EpisodeLinker::link_memory`）＋ `entity_extractor.rs` | **是**：`hippocampus-server/src/handlers.rs:398`（写入即异步建图）；洞见也进图谱（`:948`） |
| **用户亲口传授**：用户说的事实优先级**高于**自动总结 | 已具备（机制级✔） | hippocampus · `bac063c` · `hippocampus-core/src/ontology/teaching.rs`（`TeachingRequest`） | **是**：`hippocampus-server/src/handlers_ontology.rs:103`（`POST /api/ontology/{tenant}/teach`） |
| **工作流自学习**：从成功轨迹泛化出草稿，**人工 promote** 才生效 | 已具备（机制级✔） | telencephalon · `ef00cce` · `src/flow/learner/mod.rs`（`fetch_grouped_recent` → `build_summary_prompt` → `try_parse`／`try_validate` → 草稿）＋ `src/flow/api/mod.rs:55`（`POST /api/flows/draft/{id}/promote`） | **是**：草稿路由与 promote 路由都在（`src/flow/api/drafts.rs`） |

### 三条限制（页面写在「还没接上的那一格」里）

| 限制 | 状态 | 依据 |
|---|---|---|
| **从一整段对话自动抽事实的抽取器，服务端零调用点** | **规划中（尚未接线）** | hippocampus · `bac063c` · `hippocampus-core/src/extraction/extractor.rs`（能分「偏好／实体／事件／技能」四类）**已提交**，但 `git grep "MemoryExtractor|extract_from_session" bac063c` **只命中定义与 re-export**（`extraction/mod.rs:10`）⇒ ⇒ ⇒ **今天不会自动从对话里长出记忆** |
| 巩固／反思需要一个 LLM 端点 | 已具备（机制）／⚠️ 默认可能走云端 | `hippocampus-server/src/lib.rs:517`（端点优先级 `LLM_API_BASE` ＞ 大脑那张面 ＞ 云端默认） |
| 「工作流自学习」只覆盖**工作流**这一族 | 事实 | telencephalon · `ef00cce` · `src/flow/`（learner 只吃 flow 的 trace）⇒ ⇒ ≠「从任意一轮对话里长出新能力」 |

---

## 四、主题四 · 仿生大脑架构（Lobe-based brain）

> ⚠️ 这一节是**架构说明**，不是产品承诺 ⇒ ⇒ 页面原文这么写 ⇒ ⇒ 图上每个盒子都要有出处。

| 架构事实 | 出处（仓库 · 提交 · 文件） |
|---|---|
| 大脑 = 间脑（thalamus）＋ ACP 总线 ＋ 端脑 ＋ **单一** neuron 运行时 | shadow · `b8668251` · `ARCHITECTURE.md` 组件与职责表；encephalon · `befc606` · `src/surface.rs`（`build_brain_face` 是脑面的唯一组装处） |
| 端脑 = agent 运行时（会话／agent 注册表／A2A 网关／WASM host／MCP 管理／意图路由／工具调用／工作流） | shadow · `b8668251` · `ARCHITECTURE.md`；telencephalon · `ef00cce` · `src/lobes/manifest.rs` |
| **叶区是端脑进程内的 native lobe**：颞叶（对话／意图）· 前额叶（任务）· 顶叶（编排／感知扫描）· 枕叶（图像理解） | telencephalon · `ef00cce` · `src/lobes/mod.rs`（`TemporalLobe`／`ParietalLobe`／`forward_to_prefrontal`／枕叶 VLM 路径） |
| **杏仁核是独立进程**的叶区：实时情绪判断，走**确定性打分器**（亚毫秒，不等模型），模型精修不在热路径 | amygdala · `74b74b2e` · `README.md`；shadow · `b8668251` · `ARCHITECTURE.md` 组件表 |
| **能力词表 11 档** ⚠️ **「有没有路由」与「端脑服务不服务」是两句话** | telencephalon · `ef00cce` · `src/lobes/manifest.rs:92`（`pub const ALL: [Capability; 11]`，11 档：llm／asr／tts／vad／rerank／embedding／vision／forecast／image_gen／video_gen／translation）｜**推理侧有独立路由的 8 档**＝`neuron_available_capabilities()`（llm／asr／tts／rerank／embedding／vision／forecast／image_gen）｜⚠️ `src/lobes/manifest.rs:65` `Capability::VideoGen => ""`（**视频那档在推理侧没有对外路由**）＋ `src/api/videos.rs:53`（端脑**自有**门面 `POST /api/telencephalon/videos/generations` ＋ `GET …/{task_id}`）｜⚠️ `src/lobes/manifest.rs:70` `Translation => "/v1/chat/completions"`（**翻译那档没有独立端点**，复用语言那条）｜✅ **端脑对外服务 10 档**＝`served_capabilities()`（`src/lobes/manifest.rs:573/576/586`：上述 8 档 ＋ `video_gen` ＋ `translation`，**端点检测不在内**；测试断言 `:937/941`）⇒ ⇒ ⇒ **翻译是端脑对外服务的一档**（对外能力表的 `served` 列取自它：`src/api/lobe_manifest.rs:209/217`）｜⚠️ **`manifest.rs:66-69` 与 `:222-223` ＋ `lobe_manifest.rs:297` 三处注释是过期的**（它们说「翻译不在 `served` 里」）⇒ ⇒ ⇒ **以可执行代码与断言为准**（`assert!(served_capabilities().contains(&Capability::Translation))`） |
| **门型表**：每条路由归哪扇门、拿哪把钥匙，匹配不到即关 | telencephalon · `ef00cce` · `src/api/door_policy.txt` ＋ `src/api/shadow_auth.rs` |
| neuron = **唯一**推理实例，OpenAI 兼容面挂在大脑那张面根上（router-only，没有自己的端口） | shadow · `b8668251` · `ARCHITECTURE.md` 链路与端口两节；neuron · `bc3b5dc` · `src/server/mod.rs:70-126` |
| hippocampus = 长时记忆（巩固／反思／图谱／本体） | hippocampus · `bac063c`；shadow · `b8668251` · `ARCHITECTURE.md` |
| synapse = 连接层（provider／RAG／A2A／MCP／WASM 隔离／ACP） | synapse · `38c90af` · `README.md` 能力表 |

---

## 五、支撑证据（原四件能承诺能力，口径未变）

| 主张 | 出处（仓库 · 提交 · 文件＋行号） |
|---|---|
| 模型走国内镜像 | neuron · `bc3b5dc` · `src/models/supported.rs:66` |
| 断点续传 | neuron · `bc3b5dc` · `src/models/resumable.rs` |
| 权重 sha256 校验 | shadow · `b8668251` · `scripts/neuron-bundled-models.json` ＋ `scripts/fetch-bundled-models.mjs` |
| 「大脑地址」可配可持久化 | shadow · `b8668251` · `shadow-desktop/src/stores/telencephalonStore.ts:90` ＋ `shadow-mobile/lib/providers/telencephalon_provider.dart:275` |
| 记忆按身份分桶 ＋ 检索按租户隔离 | hippocampus · `bac063c` · `hippocampus-storage/src/lance/dataset.rs` ＋ `hippocampus-core/src/hybrid_rag/engine.rs:637` |
| 保留期可配 ＋ 一键清空 | shadow · `b8668251` · `scripts/check-memory-retention.mjs` ＋ 提交 `236b160a`／`54e1605f` |
| 记忆层真的被用上（模型会用检索到的事实） | shadow · `b8668251` · `scripts/check-memory-layer-surface.mjs`（5 条判据） |
| 零信任承载级实现 | encephalon · `befc606` · `src/ziti.rs` |

---

## 六、核不出来 ⇒ 页面怎么写的（对照表）

| 核不出来的 | 页面上的写法 | 依据 |
|---|---|---|
| 对话级自动抽取（抽取器已提交、服务端零调用点） | 「不会自动从对话里长出记忆」＋ 标**规划中** | `extraction/extractor.rs` 无调用点 |
| 局域网内取模型文件 | 「在家里那台机器上直接取模型文件」＋ 标**规划中**（设计已定稿、代码未实现） | neuron 只注册三个公网源 |
| 跨网络推理路由（全家共用一台机器算） | 标**规划中** | 设计稿已定稿，代码未实现 |
| 记忆公共区／私人区 ＋ 注入侧二次过滤 | 标**规划中** | 已提交树零命中 |
| 零信任网络真的跑起来 | 「承载级实现已在，网络未验」 | `src/ziti.rs` 模块头自陈 |
| 零信任 enrollment（发身份文件） | 不进正文（属规划中一族） | 仓内只**消费**身份 JSON，无发证流程 |
| 一台机器多账号（一家人共用一台端脑） | 不进正文（属规划中一族） | telencephalon · `ef00cce` · `src/security/identity.rs:81` `PROCESS_ACCOUNT`（进程级单例） |
| 局域网设备查找 | **一个字都不写** | 2026-12-04 整条链已删（`bb3aaa1e`），负向锚 `scripts/check-lan-discovery.mjs` |

---

## 七、与措辞闸的关系

本篇与 `scripts/check-landing-claims.mjs` 的 **P3 主张表**（`COMMITABLE_CLAIMS`）**同源**：
闸里每条主张的 `evidence` 字段，就是本篇对应行的文件路径 ⇒ ⇒ ⇒
「页面上的话 ↔ 本表的出处 ↔ 闸里的判据」三处不许各写各的 ⇒ ⇒ ⇒ 改一处要同时改三处。

> ⚠️ **计数口径（三处必须是同一个数）**：
> **P3 主张表 29 条** ＝ **页面 29 枚 `data-claim` 标记** ＝ **出处表 29 行 `data-evidence`** ⇒ ⇒ ⇒
> 2026-12-11 复核前，P3 表只有 **26** 条 ⇒ ⇒ ⇒ 页面上「一键清空入口」「注入侧无二次过滤」「独立服务器影子锁回落空串」
> 这三枚标记**不在 P3 里**，只靠 P8（每行必带提交号）与 P9（行↔标记绑定）兜底 ⇒ ⇒ ⇒
> **本轮按「登记进 P3」这条路处理**（更严：每枚标记都自己带锚点 ＋ 出处判据）⇒ ⇒ ⇒ P3 由 26 ⇒ 29，
> 三处计数自此对齐 ⇒ ⇒ ⇒ 另有一处 id 改名：页面的 `ziti-transport` ⇒ `zero-trust`（与 P3 同名）。

| 闸族 | 管什么 | 与本篇的关系 |
|---|---|---|
| P1 禁语 | 10 条逐字禁语（自动发现族 ＋ 绝对化承诺族） | 本篇 §二 的缺口写法就是为它准备的 |
| P2 状态标注 | 4 件规划中项必须挨着「规划中」标签 | 本篇 §六 的「规划中」清单 |
| P3 证据锚 | **29 条**能对外承诺／如实披露的主张，每条都要有出处 | 本篇全篇 |
| P4／P5／P6 | 零依赖／外链白名单／无自吹 | 与本篇无关（站点面） |
| P7 主线骨架 | 四个主题必须真的是四节且导航能点到 | 本篇 §一–§四 |
| P8 出处行的提交号 | 出处表每行必须带 7 位以上提交号 | 本篇每行的「提交」列 |
| P9 主张 ↔ 出处行绑定 | 页面上的 `data-claim` 与表里的 `data-evidence` 一一对应 | 本篇 §一–§五 的行 |
