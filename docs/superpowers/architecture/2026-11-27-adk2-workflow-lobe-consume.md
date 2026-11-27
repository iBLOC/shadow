# ADK 2.0 工作流：叶区那一族把上限真消费进各自那次 LLM 调用

> **日期**：2026-11-27 ｜ **性质**：实施刀（**有生产代码改动**：temporal／parietal／occipital 三仓）
> **触发**：用户逐字（「继续」）＋ 承 父仓 U+392A 条（上一刀：prefrontal 支线真消费）
> **本刀的追问**：上一刀把 B12 销在了 prefrontal ⇒ ⇒ 叶区三仓的技能**各自调 LLM** ⇒ ⇒ 每一处消费点怎么办？
> **续篇**：⟪2026-11-27-adk2-workflow-max-tokens-remote-carrier.md⟫（上一刀：对面真消费）
>   ＋ ⟪2026-11-27-adk2-workflow-max-tokens-effectiveness.md⟫（第五刀：送到 ≠ 生效）

---

## 0. 结论先行（两句 ＋ 五个数字）

1. **这一刀之前，上限那一格在叶区是「读得到」不是「用得上」**：synapse 给了唯一读法
   （⟪SkillContext::max_tokens()⟫，B11 钉住）⇒ ⇒ 而叶区三仓的技能**没有一处把它喂进自己的 LLM 请求**
   —— temporal 直送／翻译不带、parietal 预测不带、occipital 硬编码 512／1024
   ⇒ ⇒ 图上写的上限在叶区**不生效** ⇒ ⇒ **失败长得像成功**（与第五刀同一族病，换了个承载体）。
2. **这一刀之后，三仓七处消费点全部接上**：读法只用技能层那一格（⟪ctx.max_tokens()⟫，
   **不许自抄** protocol——B13 零引用判据钉住三棵 src 树）⇒ ⇒ 各自请求体那一格真的写它
   ⇒ ⇒ **上限按路分家**（哪条路认、哪条路不认，逐条写在闸里）。
3. 五个数字：闸判据 **33**（21 ⇒ 33，B13 十二条）／闸自检 **49**（37 ⇒ 49）／
   真文件反向验证 **4** 组（恰好红 B13）／三仓新增判据测试 **11** 条／occipital 存量红 **2** 条（基线复现，归属不在本刀）。
4. ⚠️ **读数等级**：判据级 ＋ 真 socket 级（进程内）——**真机级欠**（没在真机上点过一次）。

---

## 1. 问的是什么

B12 的承载体是 prefrontal；叶区三仓是**另一族承载体**。同一份上限（⟪ctx.max_tokens()⟫）
在三仓各有自己的消费面：

| 仓 | 消费点 | 这一刀之前 |
|---|---|---|
| temporal | 直送（⟪direct_audio.rs⟫ send 的 body） | 不带那一格 |
| temporal | 翻译（⟪translation.rs⟫ translate_with 的 body） | 不带那一格 |
| parietal | 预测（⟪llm_client.rs⟫ complete 的 body） | 不带那一格 |
| occipital | VLM 顶上那条腿（⟪understand_image⟫ 的 body） | **硬编码 512** |
| occipital | 视频理解（⟪stream_video⟫ 的 body，死链） | **硬编码 1024** |

**「读得到」不等于「用得上」** —— B11 量到「对面有唯一读法」就停了 ⇒ ⇒ 每个承载体
「真消费」那一格要**按仓单列**（B12 是 prefrontal，B13 是叶区三仓）。

---

## 2. 撞出来的事实

### 2.1 上限按路分家（每仓一条口径，不许一刀切）

- **temporal**：意图分类是**纯函数**（不走 LLM）天然不继承 ⇒ ⇒ 直送＋翻译两条 LLM 路**都带**。
- **parietal**：只有**对话模型顶上**那条路认（⟪forecast_with_llm⟫ ⇒ ⟪complete⟫）；
  时序模型那条路（⟪/v1/forecast⟫）不是 OpenAI chat 形状 ⇒ ⇒ **没有这一格**（不许把同一格塞进两种请求）。
- **occipital**：只有 **VLM 顶上**那条 chat 腿认；纯识别模型（⟪/v1/vision/detect⟫）、人脸嵌入、caption 都不认
  ⇒ ⇒ 没带 ⇒ ⟪unwrap_or(512)⟫／⟪unwrap_or(1024)⟫ **存量默认**（行为**逐字一致**——不给旧行为翻案）。

### 2.2 「死链」的侦察结论会翻案

temporal ⟪translation.rs⟫ 一度被判「死链」（⟪translate_with⟫ 疑无生产调用方）⇒ ⇒ 复核发现
⟪resolve_translation⟫ 被两个技能 handle **生产调用** ⇒ ⇒ **翻译是活链** ⇒ ⇒ 按「活链接线」接
（handle 传上限）；⟪translate()⟫ 老包装器才是真死链（传 ⟪None⟫，同口径不接线）。

### 2.3 读法只有一份

三仓技能层一律 ⟪ctx.max_tokens()⟫（synapse trait 唯一读法）⇒ ⇒ **不许自抄** ⟪protocol::max_tokens_from_metadata⟫
⇒ ⇒ B13 的零引用判据量**三棵 src 树**（自抄可能发生在任何一个文件里）⇒ ⇒ 闸真跑验证三仓树干净。

---

## 3. 这一刀落了什么

### 3.1 temporal（直送 ＋ 翻译两条路）

- ⟪direct_audio.rs⟫：⟪send⟫ 加 ⟪max_tokens: Option<u32>⟫ ＋ **条件写入**那一格（没带 ⇒ body 与从前逐字一致，不塞 null）。
- ⟪translation.rs⟫：⟪translate_with⟫／⟪resolve_translation⟫ 同口径；⟪translate()⟫ 老包装器传 ⟪None⟫。
- ⟪main.rs⟫：⟪decide_audio⟫ 签名加参；**两个 handle** 都读 ⟪ctx.max_tokens()⟫；两个 ⟪resolve_translation⟫ 调用点带上限。
- 判据测试：直送正／负（777 进 body／没带没有那一格）＋ 翻译正／负 ＋ 端到端（metadata 777 ⇒ 捕获 body 777）。

### 3.2 parietal（对话模型顶上那条路）

- ⟪llm_client.rs⟫：⟪complete⟫ 加参 ＋ 条件写入。
- ⟪forecast.rs⟫：handle 读 ⟪ctx.max_tokens()⟫ ⇒ ⟪forecast_with_llm⟫ ⇒ ⟪complete⟫ 透传（末位参数）。
- 判据测试：负向（没带 ⇒ body 没有那一格）＋ 正向（Some(96) ⇒ body 96）。

### 3.3 occipital（存量默认 ＋ 接线）

- ⟪neuron_client.rs⟫：⟪understand_image⟫ 512 硬编码 ⇒ ⟪unwrap_or(512)⟫；⟪stream_video⟫ 1024 ⇒ ⟪unwrap_or(1024)⟫（死链同口径）；
  ⟪detect_objects_via_vlm⟫／⟪detect_objects⟫／⟪process⟫ 五层透传链。
- ⟪main.rs⟫：⟪FaceDetector::detect⟫ 加参 ＋ handle 读 ⟪ctx.max_tokens()⟫ ＋ 调用点带上。
- 判据测试：存量默认断言（512）＋ 覆盖（Some(64) ⇒ body 64）＋ 端到端（metadata 96 ⇒ VLM body 96）。

### 3.4 父仓闸：21 ⇒ 33 条（自检 37 ⇒ 49）

- **B13 十二条**：直送 body／直送调用点／读法两个 handle／翻译 body／翻译调用点／翻译透传／
  parietal body／parietal 透传链／occipital 存量默认 ×2／occipital 接线／**不许自抄**（三棵 src 树零引用）。
- 每条判据一道变异（12 条，自检「恰好红 B13 一条」）；SOURCE_FILES 补三仓七文件 ＋ readSources 补三棵树。
- CI：unwired-gates 补**三仓检出块**（三仓 PRIVATE ⇒ ⟪IBLOC_TOKEN⟫ ＋ ⟪if⟫ 守卫，仿 prefrontal）。

---

## 4. 六处真撞（这一刀自己撞出来的）

1. **⟪tests/⟫ 集成测试在「改签名」的视野外** —— src 里七处补齐了、⟪tests/⟫ 里还有 **13 处 E0061 ＋ 1 处 E0277**
   ⇒ ⇒ 编译闸（⟪cargo check --all-targets⟫）一跑全曝出来 ⇒ ⇒ 通形：**改签名要全仓收口（含 tests/）**。
2. **侦察结论动笔前要复核调用方** —— 「死链」翻案成活链（见 §2.2）⇒ ⇒ 通形：**接线与跳过是两个决定，别用同一段侦察文本糊过去**。
3. **⟪--offline⟫ 首跑必缺** —— parietal 从没跑过 cargo ⇒ 缓存缺 ⟪atoi_simd⟫ ⇒ ⟪cargo fetch⟫ 在线补齐
   ⇒ ⇒ 通形：**离线是缓存态，不是承诺**；首跑全量前先 fetch。
4. **worktree 副本要复刻依赖的相对拓扑** —— occipital 的 ⟪Cargo.toml⟫ 依赖 ⟪../hippocampus/...⟫
   ⇒ ⇒ 副本放 ⟪shadow/.local/⟫ 断链（101），放 ⟪iBLOC/⟫ 与真仓同级才成立 ⇒ ⇒ 通形：**相对路径依赖跟着目录形状走**。
5. **读数要落在盘上，不悬在管道里** —— 后台任务结束后 ⟪Select-String⟫ 管道缓冲丢失，⟪test result⟫ 行没了
   ⇒ ⇒ 改 ⟪Out-File⟫ 落文件再读 ⇒ ⇒ 通形：**管道是过客，文件才是读数**。
6. **存量红要基线副本做铁证** —— occipital 两条红（⟪embed_face_returns_512_dim_vector⟫／⟪detector_populates_persons_on_face_match⟫）
   ⇒ ⇒ 基线副本（HEAD ⟪3e4f1df⟫，隔离 worktree）复现**同样 2 红**（41 过 2 红 vs 本刀 43 过 2 红，差额恰为本刀新增判据数）
   ⇒ ⇒ **存量红，归属不在本刀** ⇒ ⇒ 通形：**不许拿存量红冒充本刀红，也不许拿本刀绿掩盖存量红**。

---

## 5. 读数（分级 ＋ 权威等级）

| 级 | 读数 | 判 |
|---|---|---|
| **判据级** | temporal 全量 **167 过 / 0 红**（70 lib ＋ 81 bin ＋ 16 集成）｜ parietal 全量 **143 过 / 0 红**｜ occipital **43 过 / 2 红**（两条红是存量——见「基线级」）｜ 父仓 ADK 闸 **33/33** ＋ 自检 **49/49** | ✔ |
| **反向验证级** | 真文件**内存退化 4/4 恰好红 B13**（直送 body 没了／512 硬编码回退／parietal 读法断／自抄 protocol 读法）⇒ ⇒ 共享工作树**一个字都没动** ⇒ ⇒ 尺子有牙且不误伤 | ✔ |
| **基线级** | occipital 基线副本（HEAD ⟪3e4f1df⟫，隔离 worktree，与真仓同级）复现**同样 2 红** ⇒ ⇒ 差额（41 vs 43）恰为本刀新增端到端判据数 ⇒ ⇒ **归属不在本刀** | ✔ |
| **编译级** | 三仓 ⟪cargo test --offline⟫ 全量编过并跑完（temporal 补参 9 处后全绿）｜ parietal ⟪cargo fetch⟫ 补齐 ⟪atoi_simd⟫ 后全绿 | ✔ |
| **闸级** | ADK 闸真跑 **33/33**（三仓真树上，含「不许自抄」零引用判据——三仓树干净）＋ CI 检出块就位（三仓 PRIVATE ⇒ token 守卫） | ✔ |
| ⚠️ **真机级欠** | **没在真机上点过一次** ⇒ ⇒ 没有「真桌面端画一条带上限的 lobe 节点 → 存 → 跑一次」⇒ ⇒ 读数是**进程内 ＋ 真 socket** | — |
| ⚠️ **流水线级欠** | 本刀**尚未提交** ⇒ ⇒ CI 还没跑过这一刀（三仓检出块已就位） | — |
| ⚠️ **归属不在本刀** | occipital 存量红 2 条：⟪embed_face⟫ 测试 mock 缺嵌入路由（404 face-embedding）；⟪detector_populates⟫ 的 face match 链断（persons 空）⇒ ⇒ 本刀 diff 与这两条链**零交集**，要在 occipital 另开刀 | — |

---

## 6. 仍然欠着的

- **P1** occipital 存量红 2 条（另开刀：⟪embed_face⟫ 测试的 mock 缺嵌入路由；⟪detector_populates⟫ 的 face match 链）。
- **P1** occipital ⟪video_pipeline.rs⟫ 整条死链（无入口无 ctx，本刀只记欠账）；⟪stream_video⟫ 加了参数但没有调用方接线（死链同口径）。
- **P1** 真机级；**P1** CI 流水线（提交后由 CI 判）。
- **P2** ⟪code⟫ 节点直通桩；客户端工具（设备族）；工作流面与对话面完全合流。

---

## 7. 参考

- ⟪2026-11-27-adk2-workflow-max-tokens-remote-carrier.md⟫（上一刀：prefrontal 真消费）
- ⟪2026-11-27-adk2-workflow-max-tokens-effectiveness.md⟫（第五刀：送到 ≠ 生效）
- ⟪2026-11-26-adk2-workflow-and-tools-assessment.md⟫（那把评估——P0⑤ 本刀全销）
- temporal：⟪src/direct_audio.rs⟫ ／ ⟪src/translation.rs⟫ ／ ⟪src/main.rs⟫（＋ ⟪tests/translation_e2e.rs⟫ ／ ⟪tests/model_slot_e2e.rs⟫）
- parietal：⟪src/llm_client.rs⟫ ／ ⟪src/forecast.rs⟫
- occipital：⟪src/neuron_client.rs⟫ ／ ⟪src/main.rs⟫
- 父仓：⟪scripts/check-adk2-workflow-tools.mjs⟫（B13）／⟪.github/workflows/unwired-gates.yml⟫（三仓检出）
