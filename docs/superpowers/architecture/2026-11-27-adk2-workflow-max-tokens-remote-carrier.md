# ADK 2.0 工作流：对面那一格不许停在「送到」（prefrontal 消费链 ＋ 叶区主线的靶点清单）

> **日期**：2026-11-27 ｜ **性质**：实施刀（**有生产代码改动**——synapse ＋ prefrontal 已提交；父仓闸 ＋ CI 本刀落）
> **触发**：用户逐字（「继续」）＋ 承 父仓 U+3928 条（上一刀：送到与生效两格）
> **本刀的追问**：上一刀证明「对面读得到」（synapse 一个读法）⇒ ⇒ 但「读得到」≠「用得上」
>   ⇒ ⇒ 真正消费那一格的承载体在哪、它用了吗？
> **续篇**：⟪2026-11-27-adk2-workflow-max-tokens-effectiveness.md⟫（上一刀：送到／生效）
>   ＋ ⟪2026-11-27-adk2-workflow-reachability.md⟫（在册／可达）

---

## 0. 结论先行（两句 ＋ 五个数字）

1. **这一刀之前，「对面生效」那一段是空的**：端脑把上限**送到**（过线）＋ synapse **读得到**
   （⟪SkillContext::max_tokens()⟫ 唯一读法）⇒ ⇒ 但**没有任何承载体把它喂进自己的那次 LLM 调用**
   ⇒ ⇒ 上限在远端形态下**依然不生效** ⇒ ⇒ 与上一刀修掉的「送到≠生效」**同一个病，换了一跳**。
2. **这一刀之后，prefrontal 那条腿接通**（三段真判）：入口**唯一读法**
   （⟪crate::a2a::protocol::extract_max_tokens⟫）→ ⟪process_with_tools_capped⟫
   （**过线优先 ＋ 配置档兜底**）→ **provider 请求体**（⟪max_tokens: request.max_tokens⟫）
   ⇒ ⇒ 真 socket 为证：带上限 32 ⇒ 请求体里是 32；没带 ⇒ 4096 走配置档。
   **但 prefrontal 是支线** —— 架构侦察纠错：叶区那一族（temporal／parietal／occipital）
   **真的在调模型**，第五刀「temporal 不调 LLM、prefrontal 是唯一真调 LLM 承载体」的侦察结论**已证错**
   ⇒ ⇒ **P0 主线＝叶区那一族消费**（下一刀，靶点清单见 §6）。
3. 五个数字：闸判据 **21**（20 ⇒ 21）／闸自检 **37**（34 ⇒ 37）／
   prefrontal 真 socket 新判据 **2** 条／真文件反向验证 **3** 组／旧探针复跑 **5/5**。
4. ⚠️ **不许说「远端形态已生效」** —— prefrontal 一条腿**进程内 ＋ 真 socket**通了；
   叶区那一族**一格都没动**；真机级与流水线级照旧欠。

---

## 1. 问的是什么

上一刀把链修到「对面读得到」。四段链现在是：

| 段 | 问的是什么 | 第五刀之后 | 本刀之后 |
|---|---|---|---|
| **声明** | 参数住在哪一格 | ✔（第二刀做实） | ✔ |
| **送到** | 有没有过线 | ✔（真 socket 抓过线请求体） | ✔ |
| **对面读得到** | 对面有没有一个读法 | ✔（synapse 唯一读法，B11） | ✔ |
| **对面生效** | 承载体有没有把它喂进**推理请求体** | ✘ **空** | **prefrontal ✔（B12）；叶区那一族 ✘（主线，下一刀）** |

⚠️ **B11 与 B12 分工**：B11 量「对面**读得到**」（读法存在 ⇒ 读到就算过）；
B12 量「对面**真消费**」（钉到**调用点**与**请求体那一段**）⇒ ⇒ 两条缺一不可，
但**谁也不能替代谁** —— 读法存在、没人调用，照样是「失败长得像成功」。

---

## 2. 撞出来的事实

### 2.1 承载体在部署仓：prefrontal 是现存支线

「用不用这一格」发生在**消费方自己组请求体**的那一刻 ⇒ ⇒ 承载体**不在端脑、不在 synapse**，
在**部署仓**。生态里现存两个消费面：

- **prefrontal**（对话型叶区 agent）：⟪a2a_handler::handle_task⟫ 收线 ⇒ ⇒ 自己组 LLM 请求
  ⇒ ⇒ **这一刀接通**。
- **叶区那一族**（temporal／parietal／occipital 的技能）：**各自调 LLM** ⇒ ⇒ **一格都没动**
  ⇒ ⇒ **下一刀的主线**（§2.3 靶点清单）。

### 2.2 架构侦察纠错（第五刀的一条侦察结论**已证错**）

第五刀侦察记过「temporal 不调 LLM ⇒ ⇒ prefrontal 是唯一真调 LLM 的承载体」。本刀复侦察证错：

| 仓 | 靶点 | 形态 |
|---|---|---|
| temporal | ⟪src/translation.rs:300⟫（打端脑 ⟪/v1/chat/completions⟫）＋ ⟪src/direct_audio.rs⟫（neuron 面） | 自己组请求体 |
| parietal | ⟪src/llm_client.rs:80⟫ ＋ ⟪src/forecast.rs⟫（neuron 面） | 自己组请求体 |
| occipital | ⟪src/neuron_client.rs⟫（**硬编码** ⟪max_tokens: 512/1024⟫）＋ ⟪src/video_pipeline.rs⟫ | **硬编码**，不读 wire 也不读配置 |
| synapse（旁支） | ⟪src/lobe/provider_set.rs⟫（⟪from_env⟫）＋ ⟪src/lobe/history.rs⟫（摘要器带 ⟪max_tokens⟫ 构造参数） | 环境内 ＋ 构造参数 |

⇒ ⇒ **P0 主线＝叶区那一族消费**：把上限喂进各自那次 LLM 调用；
occipital 的硬编码是**最顽固的一格**（连配置档都没有）。

### 2.3 CI 接线是闸的一部分

B12 把 prefrontal 的三个文件加进 ⟪SOURCE_FILES⟫ ⇒ ⇒ ⟪unwired-gates.yml⟫ 若不检出 prefrontal
⇒ ⇒ ⟪readSources⟫ 读不到 ⇒ ⇒ **整道闸判不了**（退出码 2）⇒ ⇒ **连带既有 20 条全没判**
⇒ ⇒ 检出必须**同刀补**（私有仓走 ⟪IBLOC_TOKEN⟫ ＋ ⟪if⟫ 守卫——token 缺时跳过检出，
闸自己会以「判不了」说话，**不许装绿**）。

### 2.4 覆盖语义与薄壳（行为逐字一致）

⟪process_with_tools_capped⟫ 的上限取 ⟪max_tokens.or(self.llm_config.max_tokens)⟫：
**过线那一格优先 ＋ 本地配置档兜底**；薄壳 ⟪process_with_tools⟫ 传 ⟪None⟫
⇒ ⇒ 没带时行为与从前**逐字一致**（4096 走配置档那条真 socket 判据钉的就是这一格）。

### 2.5 大脑边界口径（用户逐字，三句合起来）

「大脑统一控制对外调用……大脑只是把网络调用方法转化为内部方法」＋
「叶区才是真正的 agent，大脑只是集成」＋「大脑中只允许提供基础工具／环境／服务，
不要掺杂 agent 代码；ADK 2.0 的 workflow 可以在大脑中执行」＋「flow 引擎要在大脑中，
因为还要包含 tools 调用、丘脑调用等等」⇒ ⇒ 按部署：**prefrontal 是叶区不是大脑**；
neuron 是统一模型面；端脑内置对话路（⟪TemporalLobe::handle⟫ → ⟪call_llm_with_token⟫）
是「agent 代码在大脑里」的**待退场存量**（合规形态＝表达成 ADK 2.0 flow 由引擎执行）——
处置**待用户裁**，本刀只记账、不单方面动。

---

## 3. 这一刀落了什么

### 3.1 synapse：唯一读法全族（⟪70cdcbd⟫）

- ⟪src/a2a/protocol.rs⟫：⟪TELENCEPHALON_META_PREFIX⟫／⟪CORTEX_META_PREFIX⟫／
  ⟪decode_packed_metadata⟫／⟪cap_from_value⟫／⟪max_tokens_from_metadata⟫／
  ⟪extract_max_tokens(&Message)⟫（**两读法**：直接键 ＋ name 打包）。
- ⟪src/lobe/a2a_server.rs⟫：**删本地读法**，改 ⟪use crate::a2a::protocol⟫ ⇒ ⇒ 读法**只剩一份**。
- ⟪src/lobe/stateless_skill.rs⟫：⟪JsonCtx::max_tokens()⟫ 接唯一读法 ⇒ ⇒ 技能层不再各自挖。

### 3.2 prefrontal：入口唯一读法（⟪d5cfaf5⟫）

⟪src/server/a2a_handler.rs⟫ 的 ⟪handle_task⟫ 用
⟪crate::a2a::protocol::extract_max_tokens(&message).map(|n| n as usize)⟫ 接入
⇒ ⇒ **不许自抄一份**（B12 的 M-B12a 变异钉的就是这一格）。

### 3.3 prefrontal：⟪process_with_tools_capped⟫

⟪src/agent.rs⟫ 新增 ⟪process_with_tools_capped(max_tokens: Option<usize>)⟫：
⟪max_tokens.or(self.llm_config.max_tokens)⟫ ⇒ ⇒ 薄壳 ⟪process_with_tools⟫ 传 ⟪None⟫
⇒ ⇒ 既有调用方**一个不改**。

### 3.4 prefrontal：provider 请求体透传

⟪src/llm.rs⟫ ⟪OpenAiCompatibleProvider::chat⟫ 里 ⟪max_tokens: request.max_tokens⟫
（OllamaProvider 同族）⇒ ⇒ 那一格**真的进请求体**。⚠️ Anthropic 那一族 ⟪unwrap_or(4096)⟫
是**存量**，B12 这一刀**没有覆盖**（照实记账）。

### 3.5 判据（真 socket 两条）

| 判据 | 量的是 |
|---|---|
| ⟪recording_llm_face⟫ ＋「带上限」那条 | **正向**：过线带上限 32 ⇒ 请求体里**真的是 32** |
| 「没带」那条 | **负向**：没带 ⇒ 走配置档 4096 ⇒ **行为与从前逐字一致** |

### 3.6 父仓闸 B12（**20 ⇒ 21 条**，自检 **34 ⇒ 37 格**）

**B12「对面那一格不许停在『送到』」**（阻断型）三格分段钉：
❶ 入口**唯一读法**（钉 ⟪crate::a2a::protocol::extract_max_tokens(&message)⟫）
❷ ⟪process_with_tools_capped⟫ **段内**钉 ⟪max_tokens.or(self.llm_config.max_tokens)⟫
（⟪segmentBetween⟫ 从函数签名到 ⟪chat(request)⟫ 调用点，标记落在**代码**上）
❸ provider **段内**（⟪OpenAiCompatibleProvider⟫ struct 到 ⟪OllamaProvider⟫ struct）
钉 ⟪max_tokens: request.max_tokens⟫ ⇒ ⇒ 自检三变异 M-B12a／M-B12b／M-B12c，
每处退化**恰好红一条**。

### 3.7 CI：⟪unwired-gates.yml⟫ 三处

❶ synapse 检出之后**插 prefrontal 检出**（私有仓 ⟪IBLOC_TOKEN⟫ ＋ ⟪if⟫ 守卫，
注释写明「不检出 ⇒ 整道闸判不了 ⇒ 连带既有 20 条全没判」）❷ ⟪adk2-workflow-tools⟫
步骤注释的跨仓清单加 prefrontal ❸ checkout 面注释加 prefrontal。

---

## 4. 六处真撞（这一刀自己撞出来的）

1. **「读得到」≠「用得上」** —— B11 量读法存在 ⇒ 读到就算过 ⇒ 「读到了却没人用」没人量
   ⇒ ⇒ 通形：**同一条链上每一步都要单独钉**（声明／送到／读得到／用得上）。
2. **覆盖语义要显式** —— ⟪or(配置档)⟫ 而不是硬塞默认值 ⇒ ⇒ 「没带」与「带了 4096」
   **分得开**（负向判据才成立）⇒ ⇒ 通形：**缺省与显式不许共享同一个值**。
3. **CI 接线是闸的一部分** —— 闸的清单扩到哪，CI 的检出就要跟到哪 ⇒ ⇒ 不检出 ⇒ 判不了
   ⇒ ⇒ 假 skipped 会**连坐**整道闸 ⇒ ⇒ 通形：**尺子搬家，电源要跟着搬**。
4. **侦察结论也是读数，会错** —— 第五刀「temporal 不调 LLM」第六刀证错 ⇒ ⇒
   通形：**侦察结论要标证据级别，别当事实引用**（与「判据绿 ≠ 真机过」同一族）。
5. **硬编码是最顽固的形态** —— occipital 连配置档都没有 ⇒ ⇒ B12 那套「读法＋覆盖＋透传」
   的钉子对它**无效** ⇒ ⇒ 下一刀要**逐仓逐调用点**钉 ⇒ ⇒ 通形：**支线的尺子不能假设主线长同一个样子**。
6. **段切分要钉到消费那一段** —— B12 三格全部用 ⟪segmentBetween⟫（标记落在**函数签名／struct**
   这些**代码**上）而不是裸搜 ⟪max_tokens⟫ ⇒ ⇒ 测试段里写着同一个词元也**不误判**
   （与 B10 同一教训的延续）。

---

## 5. 读数（分级 ＋ 权威等级）

| 级 | 读数 | 判 |
|---|---|---|
| **判据级** | prefrontal ⟪cargo test --offline --lib a2a_handler⟫ **11/11**（含真 socket **2**：32 进请求体／4096 配置档）｜ synapse ⟪lobe::⟫ **26/26**（复跑）｜ 父仓 ⟪check-adk2-workflow-tools.mjs⟫ **21/21** ＋ 自检 **37/37** | ✔ |
| **反向验证级** | **真文件上 3/3**（M1 入口自抄／M2 覆盖没了／M3 provider 不写 ⇒ ⇒ 每处退化**恰好**红 B12 一条）＋ 旧探针复跑 **5/5**（B10×3／B11×2 **未被伤**） | ✔ |
| **编译级** | prefrontal ⟪cargo test --offline --lib a2a_handler⟫ 编过；闸脚本 ⟪node⟫ 跑通 | ✔ |
| ⚠️ **真机级欠** | **没在真桌面端点过一次** ⇒ ⇒ 没有「真桌面端挂 lobe 节点带上限 → prefrontal 跑一次」 | — |
| ⚠️ **流水线级欠** | CI 检出是**本刀落的** ⇒ ⇒ **CI 还没跑过这一刀**（三仓改动均未在 CI 上验证） | — |

---

## 6. 仍然欠着的

- **P0 主线**：**叶区那一族消费** —— 把上限喂进各自那次 LLM 调用：
  temporal ⟪translation.rs⟫（打端脑）／⟪direct_audio.rs⟫（neuron 面）；
  parietal ⟪llm_client.rs⟫／⟪forecast.rs⟫（neuron 面）；
  occipital ⟪neuron_client.rs⟫（**先干掉硬编码 512/1024**）。
- **P0 待裁**（大脑边界债，**本刀只记账**）：端脑内置对话路的退出机制；
  意图分类那一跳算「路由服务」还是「agent 代码」。
- **P1** 真机级（真桌面端 → 存 → 跑一次）；移动端作者面；目录参数编辑还粗；
  ⟪http_request⟫ 默认只准回环。
- **P2** ⟪code⟫ 节点直通桩；客户端工具（设备族）；工作流面与对话面合流；
  **prefrontal 直连云不走 neuron 统一面**（统一模型面偏差）。

---

## 7. 参考

- ⟪2026-11-27-adk2-workflow-max-tokens-effectiveness.md⟫（上一刀：送到／生效两格）
- ⟪2026-11-26-adk2-workflow-and-tools-assessment.md⟫（那把评估）
- synapse：⟪src/a2a/protocol.rs⟫（唯一读法全族）／⟪src/lobe/a2a_server.rs⟫／⟪src/lobe/stateless_skill.rs⟫
- prefrontal：⟪src/server/a2a_handler.rs⟫（入口）／⟪src/agent.rs⟫（⟪process_with_tools_capped⟫）／⟪src/llm.rs⟫（provider 透传）
- 父仓：⟪scripts/check-adk2-workflow-tools.mjs⟫（B12）＋ ⟪.github/workflows/unwired-gates.yml⟫（prefrontal 检出）