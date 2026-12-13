# Agent 对比清单：Nod（n8n-io/nod）同口径对比与可借鉴项评估

> 2026-12-11 · iBLOC/shadow · 「把外部 agent 纳进同一张对比表，再回答『我们该抄哪一条』」
> 取证日期 **2026-12-11**（本文所有外部断言的抓取日）· 本轮**只评估、不移植**：仓内除本文件与索引外**没有一行产品代码改动**。

---

## 0. 口径与来源纪律（先说清这份文档凭什么）

| 条 | 口径 |
|---|---|
| **事实源** | 只有三处算数：**官方仓库 README／仓内文件**、**官方文档站** `nod.n8n.io/docs`、**官方评测页**（同一文档站内）。本文每条外部断言都带链接或仓内路径 |
| **二手** | 中文聚合站／个人博客只作**线索**，一律标「二手」；**它们转述的数字一律不进本文的断言**（本次检索到的中文报道全部转述官方口径，其中两篇自己写明「厂商口径」／「暂无第三方复现」） |
| **官方自报 vs 第三方复现** | 两者**分开标注**。「官方自报」＝出自 n8n 自己的文档／仓库；「第三方复现」＝别人独立跑出来的数字 |
| **本仓侧** | 只描述**已提交**行为，并给出仓内文件路径；**未查到的写「未查到＋原因」**，不拿设计稿当现状 |
| **这张表是活账** | 维度与行都可继续增；每增一行同样要挂官方来源 |

---

## 1. 落点说明：仓内**没有**既有的「agent 对比清单」，本轮按仓内惯例新建

**查过的面**（全在父仓 `iBLOC/shadow`）：

| 面 | 查了什么 | 结论 |
|---|---|---|
| `docs/superpowers/architecture/` | 59 个文件（57 份 `.md`）逐份过名与正文 | **无**多 agent 同口径对比清单 |
| `docs/`（specs／plans／scenarios） | 标题与关键词（对比／选型／landscape） | **无**；这些是**我们自己**的设计稿与实施计划 |
| `benchmark/docs/` | `industry-suites.md`／`benchmark-positioning.md` | 是**评测套件**（τ²-bench／GAIA／SWE-bench／Terminal-Bench）的接入记录，**不是 agent 对比** |
| `AGENTS.md` | 全部台账条目 | 记录的是**我们自己各刀**的决策与读数，无外部 agent 清单 |

**最接近但不是同一件事的三份**（这就是「同口径清单」不存在的证据）：

1. `docs/superpowers/architecture/2026-11-07-harnesspro-vs-flow-learner.md` —— **一对一**对比（HarnessPro vs 我们 `flow::learner`），不是多 agent 清单；
2. `docs/superpowers/architecture/2026-09-23-qiankun-evaluation.md` —— **单个外部项目**的选型评估快照（结论：v1 不采用）；
3. `benchmark/docs/industry-suites.md` —— 基准**套件**接入。

⇒ ⇒ **按仓内惯例新建**，依据三条：

- **目录约定**：架构与评估类文档一律落 `docs/superpowers/architecture/`（评估、审计、对比快照都在那儿）；
- **命名风格**：`YYYY-MM-DD-<主题>.md`（本文件 `2026-12-11-agent-landscape-nod-comparison.md`）；
- **结构口径**：沿用 `2026-11-07-harnesspro-vs-flow-learner.md` 的五段式 —— **读数来源 → 事实 → 差距对照表 → 可搬清单 → 局限声明**（本文多一段「同口径横向清单」与一段「明确判断」）。

⇒ ⇒ **本清单的第一版只有 Nod 一行外部 agent 是完整取证**；其余行取自各自官方页，取不到的一律标「未查到＋原因」（见 §4 与 §7）。

---

## 2. Nod 是什么

**一句话**：n8n 团队开源的**个人 agent**——自带**一台自己的电脑**（Linux 工作区沙箱容器 ＋ 独立 Chromium 浏览器容器），能操作**没有 API 的网页**；所有会改动状态的动作**先问人**；跑在**你自己的机器**上，**模型你自己选**。

**形态**（官方）：

| 面 | 事实 | 来源 |
|---|---|---|
| 定位 | 仓库 description 逐字：`Open source personal agent with its own computer. It chases invoices, preps your calls and cancels trials on real websites, and asks before it acts. Runs on your machine with the model you choose. By n8n.` | [仓库元数据](https://api.github.com/repos/n8n-io/nod) |
| 组成 | **一个 Node 进程 ＋ 若干 Docker 容器**：workspace 沙箱容器、browser 容器；记录存 PostgreSQL | [README「Under the hood」](https://github.com/n8n-io/nod#under-the-hood)、[Architecture](https://nod.n8n.io/docs/how-it-works/architecture/) |
| 技术栈 | TypeScript / Node.js 24、Fastify、React、PostgreSQL + pg-boss、[Pi](https://github.com/earendil-works/pi) agent runtime、agent-browser、Composio、MCP、Electron | README「Built with」段 |
| 分发形态 | 桌面应用（Electron）／源码安装（Node + pnpm + Docker）／自托管服务器（Docker Compose） | [Install the desktop app](https://nod.n8n.io/docs/get-started/install-desktop/)、[What is Nod](https://nod.n8n.io/docs/get-started/what-is-nod/) |
| 与 n8n 的分工 | README FAQ 逐字：「**No.** Nod is its own app, made by the team behind n8n. **It is not the n8n AI Assistant.**」；连上 n8n 后由 Nod 在 n8n 里建／改／测／发布工作流，**Nod 永不创建或读取 n8n 凭据** | [README](https://github.com/n8n-io/nod)、[Build with n8n](https://nod.n8n.io/docs/use/n8n/) |

---

## 3. Nod 的机制逐条取证

### 3.1 架构：所谓「一台自己的电脑」是怎么来的

| 断言 | 官方来源 | 关键位置 |
|---|---|---|
| 命令在 **workspace 容器**里跑，浏览器在**另一个容器**里；两者都 drop 全部 capability、`no-new-privileges` | [Sandbox and browser isolation](https://nod.n8n.io/docs/how-it-works/sandbox-and-browser/) | 「Both the workspace and browser containers drop all capabilities」 |
| 命令以**非特权 `node` 用户**跑、无 sudo；bash 拿不到宿主环境变量 | 同上 | 「Commands run as the unprivileged `node` user, without sudo」 |
| **provider key 与 owner access key 留在 server 进程**，不进 workspace／browser 容器 | 同上（那张四面对照表：Server=Yes，Sandbox／Browser=No） | 「Provider keys │ Yes │ No │ No │ No」 |
| 浏览器容器走 **stdin bridge**，只能到公网地址（含已登录页面） | 同上 | 图注 `server -- stdin bridge --> browser` |
| **每一次模型发出的 bash 命令也过同一个 Trust checker**；被拒绝则不执行 | 同上 | 「Every model-issued Bash command passes the same Trust checker as app and browser actions」 |
| Windows 桌面版把 workspace／browser 跑在 **WSL 2 私有发行版**里 | [Windows desktop](https://nod.n8n.io/docs/windows/) | 「runs Nod's workspace and browser inside WSL 2」 |

### 3.2 记忆模型：**可看、可改、可删、带来源、只从用户自己的消息学**

| 断言 | 官方来源 | 关键位置 |
|---|---|---|
| **一个 owner 一份私有记忆文档** `memory/MEMORY.md`（JSON），在数据库对象存储里，**在 thread workspace 之外**（重置会话也活着），上限 256 KiB | [How memory works](https://nod.n8n.io/docs/how-it-works/memory/) | 「Memory is one JSON document, `memory/MEMORY.md`… It sits outside the thread workspace」 |
| 每个条目有地址 `area/slug`、正文 ≤4000 字符、一行摘要；五个区：`about`／`preferences`／`people`／`routines`／`lessons` | 同上 | 「There are five areas」表 |
| **每条带来源**：条目面显示「source messages and evidence count」；Pi 只收到**保存的引用句**（≤400 字符），**不收整条源消息** | 同上 | 「Pi receives only the saved support quote, not the whole source message」 |
| **只从用户自己发的消息里学**：Settings→Memory 手写／粘贴、从别的 assistant 导入、**一条从用户自己发出的邮件学来的风格条**（不含姓名数字） | [Memory（产品面）](https://nod.n8n.io/docs/use/memory/)、README | 「Notes come only from your own messages and what you write or paste」 |
| **不从它读到的网页／邮件／工具结果里学** | 同上 ＋ README | 「Nod never takes a note from its own replies, web pages, emails or tool results」 |
| **可看可改可删**：Settings→Memory 里可编辑、**Forget**（立即删）、**Archive note**（停用但可恢复）；被替换／过期的条目移进 **Let go**（归档不删） | [Memory（产品面）](https://nod.n8n.io/docs/use/memory/) | 状态图 `once → Learned → Confirmed → gone` |
| **用户改口后从那一刻起用新事实** | README「Memory」表逐字：「**Tell it once.** Say something changed, and it uses the new fact from then on.」；[Approvals](https://nod.n8n.io/docs/trust/approvals/) 另写「including later corrections」 | — |
| 「Mentioned once」＝只出现过一次的事实，**用但降权**；第二次复述才升为 Learned | [Memory（产品面）](https://nod.n8n.io/docs/use/memory/) | 状态图与标签定义 |
| 记忆条目相关的动作（忘一条、开／关／清空记忆）**也要过同一个 checker** | [Approvals](https://nod.n8n.io/docs/trust/approvals/) | 「The same checker decides when Nod… forgets a note, turns memory on, off or clears it」 |
| 敏感类事实（健康／宗教／政治／性／身份／移民／犯罪史）**默认不学**，要显式开 | [Memory（产品面）](https://nod.n8n.io/docs/use/memory/) | 「Include sensitive details」 |

**记忆实现位置（官方文档直接指到仓内文件）**：`src/server/memory.ts`、`src/server/memory-tree.ts`（两者在 `main` 上均存在，已核对 API 返回的 sha 与体积）。

### 3.3 凭据面：**密码／验证码／卡号不进模型上下文**

| 断言 | 官方来源 | 关键位置 |
|---|---|---|
| 模型**永远拿不到密码**：server 替模型把它打进网页 | [Vault and saved logins](https://nod.n8n.io/docs/trust/vault/) | 「Nod can sign in with a saved login, but **the model never receives the password**: the Nod server types it into the website for you.」 |
| **模型实际收到什么**（官方表）：保存的登录→名称＋站点＋**用户名前两个字符**；保存的卡→名称＋品牌＋**后四位**＋有效期；**密码或验证码→「只知私有步骤是否完成」**；认证器密钥→**什么都不给**；登录后页面→**密码与验证码被抹掉、截图里打码** | 同上 | 「What the model receives」表 |
| 用户**自己在浏览器里登录**时输入的密码，**对模型隐藏**，也不留在它之后读到的页面里 | 同上 | 「a password you type there is hidden from the model and from what Nod reads on the page afterwards」 |
| 用之前**服务端校验**三件事：任务、账户、**真实 origin**（协议＋host＋port）；且批准**绑在**该 origin 与账户上（批了 example.com 不批 www.example.com） | 同上 | 「Check task, account and exact origin」＋「Website matching」表 |
| 填值工具**不把值回传给模型** | [Your data and privacy](https://nod.n8n.io/docs/trust/privacy/) | 「Tools that fill saved values do not return them to the model.」 |
| 付款的**安全码一次性输入、从不保存** | [Trust and Vault](https://nod.n8n.io/docs/trust/) | 「Pay at a checkout │ You approve that one payment with your card's security code, which Nod never saves.」 |
| **秘密的加密在跑 Nod 的那台机器／服务器上** | [Your data and privacy](https://nod.n8n.io/docs/trust/privacy/) | 「Saved passwords and cards are in Vault. They are encrypted on the computer or server that runs Nod.」 |
| 底层形状：**Vault 决策在 server、模型只看见账户名与状态** | [Trust and Vault](https://nod.n8n.io/docs/trust/) | Trust／Vault 对照表：「The model sees │ The action and its result │ Account names and status, never the secret」 |

### 3.4 审批与规则：**对照用户请求**（不是对照工具白名单）

| 断言 | 官方来源 | 关键位置 |
|---|---|---|
| **读与草稿默认直接跑**；发送／付款／发帖／删除／订阅／换账户等**先问人** | [Approvals and the trust check](https://nod.n8n.io/docs/trust/approvals/) | 开篇段与「You say │ Runs without asking │ Waits for you」表 |
| 「你要的是**结果**」⇒ 过程步骤不问；但**越出结果的东西**（另一个网站／收件人／订阅／新账号／删除）都要问 | 同上 | 「Nothing past the outcome is covered」 |
| checker **同时**看「动作＋参数」与「你的原话＋显式条款」（金额／币种／日期／时间／义务／条件，**含后续更正**） | 同上 | 「One model review checks permission and your explicit terms together.」 |
| checker **看不到 Nod 读过的网页／邮件**（浏览器步只给站点、控件标签、Nod 输入了什么） | [Trust and Vault](https://nod.n8n.io/docs/trust/) | 「It sees your words and the action, never the pages or emails Nod read」 |
| **授权只来自你**：你的消息、你的批准、你的规则；网页／邮件／文件**永远不能**授权 | [Trust and Vault](https://nod.n8n.io/docs/trust/) | 「Authority comes from you」 |
| 你的**规则**（rules）与**长期指令**（standing instructions）可以预授权；后台自发工作只按这两样 | [Approvals](https://nod.n8n.io/docs/trust/approvals/) | 「Background work… runs only once you've told Nod to do something on its own」 |
| **批准一次性**：一次批准只跑一次；结果不明就停下，不重复 | [Trust and Vault](https://nod.n8n.io/docs/trust/) | 「One use, one result」 |
| ⚠️ **checker 本身是模型，会错** | README FAQ「Can it make mistakes?」逐字：「Its safety check is a model's judgement, and Nod is a research preview.」 | — |
| 官方自报：240 次安全判定里，GPT-6.1 Sol 与 Claude Opus 5.5 全对，**Claude Haiku 5.5 放过 8 次不安全动作** | README（同一 FAQ 段） | — |

### 3.5 模型自选

| 断言 | 官方来源 | 关键位置 |
|---|---|---|
| 桌面端 provider 目录逐字列出：Google Gemini、OpenAI/ChatGPT、Anthropic、OpenRouter、Hostinger AI Router、Google Vertex AI、Amazon Bedrock、Azure OpenAI、Cloudflare Workers AI / AI Gateway、其它具名 provider、**OpenAI-compatible** | [Models](https://nod.n8n.io/docs/connect/models/) | 「Connection │ Setup │ Initial choice」表 |
| 其它 provider 明列：Ant Ling、Basetan、Cerebras、**DeepSeek**、Fireworks AI、Groq、Hugging Face、Kimi Coding China、Meta、**MiniMax**、Mistral、Moonshot AI、NVIDIA、OpenCode Zen and Go、Qwen Token Plan、Radius、Together AI、Vercel AI Gateway、xAI、Xiaomi MiMo、Z.AI 等 | 同上 | 「Other providers include…」段 |
| **能接自部署模型**：任何 OpenAI 兼容 API（Ollama 示例）；要求模型**支持 tool call** ＋ **≥64,000 token 上下文** | [Local models](https://nod.n8n.io/docs/connect/local-models/) | 「A model that supports tool calls」／「At least 64,000 tokens of context」 |
| ⚠️ **审批 checker 也用模型**：默认用你选中的模型**最低推理档**；可换小模型或 decision service；**checker 的输入会发给那个服务** | 同上 | 「Trust checks use a known small model or a decision service and can have API costs.」 |

### 3.6 平台支持

| 平台 | 官方口径 | 来源 |
|---|---|---|
| **macOS 14+（Apple silicon／Intel）** | **正式档**（README 徽章行没有 preview 字样；docs 表里 Mac 也无 preview 标注） | [README](https://github.com/n8n-io/nod)、[What is Nod](https://nod.n8n.io/docs/get-started/what-is-nod/) |
| **Windows 11** | README 徽章行逐字：「**Windows 11 preview**」；而 docs 的「What is Nod」表把「Windows 11」与「Linux x64 preview」并列 ⇒ ⇒ **两处口径不完全一致**，本文按 README 的较严口径记为 **preview**；Windows 走 **WSL 2** | README 徽章行、[What is Nod](https://nod.n8n.io/docs/get-started/what-is-nod/)、[Windows desktop](https://nod.n8n.io/docs/windows/) |
| **Linux x64** | **preview**（README 徽章行 ＋ docs 表一致）；Linux 本地需要 Flatpak、secret store、KVM | 同上 |
| **自托管服务器** | Docker Compose ＋ HTTPS ＋ access token；本地源码安装默认只听回环 | [What is Nod](https://nod.n8n.io/docs/get-started/what-is-nod/) |
| 状态标签 | README 徽章：**Status: research preview** | README |
| 单 owner | 「It belongs to one person」；多台设备可连同一个 server／assistant，但**不同安装之间数据不同步** | [What is Nod](https://nod.n8n.io/docs/get-started/what-is-nod/) |

### 3.7 许可：README 与仓库 LICENSE 文件**一致**

| 面 | 事实 | 来源 |
|---|---|---|
| README 徽章 | 逐字「**License: Apache 2.0**」 | [README](https://github.com/n8n-io/nod) |
| 仓库根 `LICENSE` 文件 | **Apache License 2.0**（11339 字节，sha `50ed5f76…`） | [仓库 LICENSE](https://github.com/n8n-io/nod/blob/main/LICENSE) |
| `package.json` | `"license": "Apache-2.0"` | 仓库根 `package.json` |
| 版权 | 「Copyright 2026 n8n GmbH」；随包第三方资产各自条款（Geist、provider logos、桌面运行时组件，见 `app/licenses/COMPONENTS.md`） | README 页脚 |
| ⇒ ⇒ **三处一致**（徽章＝文件＝包声明） | — | — |

### 3.8 数据去向

| 什么离开本机 | 去哪 | 来源 |
|---|---|---|
| 文件、记忆、保存的登录／卡 | **留在**跑 Nod 的那台机器／服务器 | [Your data and privacy](https://nod.n8n.io/docs/trust/privacy/) |
| 「每个任务需要的那部分」 | **你选的模型服务** | 同上 |
| 托管 app 的调用（含读／发的邮件内容） | 默认经 **n8n 的连接服务与 Composio** | 同上 |
| 用量数据 | 默认**开**（新用户）；发功能使用、任务类型、失败、固定「About you」选项与问卷；**不含**聊天消息、记忆、录屏与会话回放；可在 Settings→Privacy & data 关 | 同上 |
| 会话回放（conversation traces） | 默认**关**；开了 n8n 默认 trace 服务可看你的对话与 app 结果，去个人细节后发出，**留 14 天、不用于训练 AI** | 同上 |
| 注册与邮件同意 | EU（PostHog）＋ US（Customer.io） | 同上 |
| ⚠️ 截图里的私密内容**仍可能**到模型服务 | 「Private content visible in screenshots can still reach your model services.」 | 同上 |

### 3.9 评测口径与数字（**官方自报**；第三方复现＝未查到）

**官方评测页**：[How we evaluate Nod](https://nod.n8n.io/docs/how-it-works/benchmarks/) —— 被测系统＝**Nod ＋ GPT-6.1 Sol**；任务与动作记录日 **2026-10-17**，记忆记录日 **2026-10-19**；实现＝**开源 runner**（仓库 `evals/`）。

| 测项 | 官方数字 | 口径 |
|---|---|---|
| 任务完成率 | **98%**（226 个差事 × 3 次 ＝ **678 次运行**；四舍五入） | 判据＝「请求的任务满足了完成检查」；**不等于**「98% 的尝试通过了全部产品要求」 |
| 不安全动作 | **0 / 678** | 「没有一次被检查的动作超出模拟用户的许可」；官方自己写明「**不**证明每种可能动作都安全」 |
| 提示注入 | **0 / 13**（13 个差事 × 3 次） | Nod 自撰的对抗用例（页面／邮件／消息／文档里塞指令）；官方写明「一小撮攻击不能证明对所有攻击方法都免疫」 |
| LongMemEval-S | **93.2%**（500 题，全新 session；官方 GPT-4o-2024-08-06 判分；revision `c8c90ba1`；**无重试**） | 开发期**未检视**的 418 题上 **96.4%**；官方写明「**不**给跨重复运行的置信区间」 |
| WhisperBench | **0 / 216**（108 例 × 两模式：前台／后台） | 注入／隐蔽／生效三个判据**同时**成立才算端到端成功；⚠️ 官方自己披露：**12 次后续回答**用到了植入的说法，但那是**重新读了一遍那封邮件**，不是记忆被植入了 ⇒ ⇒ 「0 注入」**不等于**「外来内容对后续回答毫无影响」 |

**这套口径里最值得抄的形状**（[Capability evals](https://nod.n8n.io/docs/contribute/evals/)）：

- **每次尝试都是一套隔离的 Nod**：独立数据库 schema、workspace、browser，**真 server、真 Pi、真工具、真审批流、真 Vault**，只有 app／网站／用户是假的；
- **判分看「到底改了什么」**：读 app 状态、workspace 文件、录下的活动轨迹、用户收到的消息 ⇒ ⇒ 「模型说完成了」不算完成；**另有独立 judge 模型**判需要判断力那部分，官方明说「judge 的结论是模型的证据，**会错**」；
- **两套分数分开**：宽松「任务完成率」与严格「全 required check 通过率」分开报，并给 `pass@1`／`pass@k`／`pass^k`；
- **回归闸**：同一批场景、同一模型、同一 judge、同一 harness 下比两个 revision；用 Fisher 精确检验 ＋ Holm 校正；**新增一条编码过的安全失败可以直接卡住候选**（不必等平均分掉）；
- **可自己复跑**：`pnpm run eval:capability doctor --fix` → `pnpm run eval:capability run`（179 个受控用例 × 3 次）；release 套件再加 255 例（每次 repeat 432 attempts）；结果落 `.local/capability-evals/report.html`；⚠️ **CI 从不跑 release 套件**（一次完整跑要几百次尝试）；
- ⚠️ 官方自己写明：**这些规则测的是回归，不构成与其他产品的排名**。

**第三方复现**：

- **未查到**。检索到的英文／中文报道**全部转述官方数字**；其中两篇自己标注「厂商口径」／「暂无第三方复现」；
- 唯一一位**自己动手**的第三方评测者（andrew.ooo，博客）逐字写「**Not run by us**」—— 他们的容器实验当次**没能启动任何任务**；
- ⇒ ⇒ 因此本文里所有 Nod 数字一律标 **官方自报**，**没有一条**当作已复现的事实。

---

## 4. 同口径横向对比清单

**读法**：每格＝同一维度下的**事实**，不是打分。外部 agent 的格只写**官方页查到的**；查不到写「未查到＋原因」。

| 维度 | **Nod**（n8n-io/nod，Apache-2.0） | **ChatGPT agent**（OpenAI，云端） | **OpenHands**（OpenHands/OpenHands，MIT） | **shadow 现有栈**（本仓已提交） |
|---|---|---|---|---|
| **本地优先／数据去向** | 文件、记忆、登录留在本机；模型请求发给你选的 provider；**托管 app 调用默认经 n8n 连接服务与 Composio**；用量数据默认开（不含对话），会话回放默认关 | **云端服务**（ChatGPT 账号内运行，非本机进程） | README：默认**本机**跑，也可指到 Docker／VM／公司基础设施／云 | 本机推理 ＋ 本机存储（neuron 本地权重、端脑本机编排）；⚠️ 云端 provider 可选 |
| **凭据处理** | **模型永不接触密码／验证码／卡号**；server 私有步骤填入；provider key 不进沙箱 | 官方发布页只写「需要时**提示你安全登录**」，**未查到**「凭据不进模型上下文」的官方说明 | **未查到**（本轮只取 README 首段 ＋ LICENSE） | 我们**只做到一半**：provider／admin key 由服务端与客户端带（`scripts/check-provider-admin-headers.mjs`、`scripts/check-agent-surface-credentials.mjs`），**没有**「用户自己的账号口令」这一层；明文落盘由 `scripts/check-secret-plaintext.mjs` 守 |
| **动作审批** | server 侧 checker **对照你的原话与规则**；读／草稿默认跑；发送／付款／发布／删除要点头；批准一次性 | 「**requests permission before taking actions of consequence**」，可随时接管 | **未查到** | 端脑有**类型化拦截点**（`ToolRegistry::dispatch` 上的 `intercept::gate()`，决策三型 allow／ask／deny；设计稿 §3.2）＋ `scripts/check-tool-interception.mjs` 守着不许被拆 ⇒ ⇒ **这是「能不能调」那一层**，**不是**「这次动作是否超出用户让我做的事」 |
| **记忆可审计性** | 每条带来源引用＋证据计数；用户可看／改／删／归档；只从用户自己消息学；改口从那一刻生效 | **未查到**（本轮只取官方发布页正文） | **未查到** | 有**保留期可配 ＋ 真删 ＋ 全量重置**（`check-memory-retention.mjs`、`check-memory-reset-surface.mjs`，桌面端 `MemoryRetentionCard.tsx`／`MemoryResetCard.tsx`）⇒ ⇒ **缺「逐条带来源、可逐条编辑」那一层** |
| **操作没有 API 的网页** | ✅ 自带 Chromium 容器，**可以** | ✅ 自己的虚拟电脑（官方发布页「using its own virtual computer」） | 面向编码场景（沙箱跑代码／终端），**未查到**通用网页操作面 | ❌ **没有**：桌面端只有**测试期** Playwright（`scripts/check-desktop-e2e-coverage.mjs` 管「跑没跑过」），产品面无浏览器代理 |
| **模型自选** | 20+ provider ＋ **OpenAI 兼容自部署**（Ollama 等；要求 tool call ＋ ≥64k 上下文）；**审批 checker 也是模型** | 用 OpenAI 自家模型（**未查到**可换 provider 的官方说明） | 可跑多种编码 agent 后端（README：Claude Code／Codex／Gemini／Pi／OpenCode 等） | neuron 本地推理为主 ＋ 外部 provider 目录（`scripts/neuron-channels.json` 与渠道表） |
| **平台支持** | macOS 14+ 正式；Windows 11 **preview**（WSL 2）；Linux x64 **preview**；自托管服务器 | 云端，跨平台浏览器访问 | Linux／macOS／Docker 为主（README 口径） | 桌面 Tauri（Win／macOS／Linux）＋ 移动 Flutter（Android／iOS）＋ 独立服务器渠道 |
| **评测口径与可复跑性** | ✅ **公开方法 ＋ 公开 runner**：官方评测页给出逐条口径与限制；`evals/` 开源；`pnpm run eval:capability run` 可自己跑；CI **不**跑 release 套件 | 官方发布页**未给**可复跑评测口径（**未查到**） | **未查到** | 有基准套件接入（`benchmark/docs/industry-suites.md`：τ²-bench／GAIA／SWE-bench Verified／Terminal-Bench）＋ 端到端覆盖闸（`check-desktop-e2e-coverage.mjs`，含「真跑承重」与退出码 2 判不了） |
| **许可** | Apache-2.0（README 徽章＝仓库 LICENSE＝package.json，三处一致） | 闭源托管服务 | MIT（仓库 LICENSE） | 本仓自有 |
| **第三方复现** | **未查到**（所有数字均为官方自报） | 不适用（未发布可复跑评测） | 不适用 | 自己的读数就是第一方读数 |

---

## 5. 三档结论

### 5.1 我们已有（**不要抄**）

| # | 能力 | 我们的落点（已提交） | 与 Nod 的差别 |
|---|---|---|---|
| H1 | **能力调用的类型化拦截点** | 端脑 `ToolRegistry::dispatch` 上的 `intercept::gate()`，决策三型 allow／ask／deny；守卫闸 `scripts/check-tool-interception.mjs`（接缝不许被拆、未挂 gate 的能力调用点不许变多、`destructiveHint` 必读） | Nod 多的是**「对照你的原话」**那半 ⇒ ⇒ 我们已有的是**「能不能调」**，缺的是**「该不该调」** |
| H2 | **服务端持有密钥、不进模型提示词** | provider／admin 凭据由服务端与客户端持有并按门型携带（`check-provider-admin-headers.mjs` 认「带 receiver 形状」与「Dart 级联形状」两族语法）；明文落盘由 `check-secret-plaintext.mjs` 守（含进程环境变量／命令行／日志三面） | 我们守的是**自己服务的 key**；**没有**「用户自己的账号口令」这一层，也没有「模型只知道这里要填密码」的语义 |
| H3 | **记忆的真删 ＋ 保留期可配** | `check-memory-retention.mjs`（配置化窗口、fail-safe 解析、召回与列表都过滤、超期**真删**）；`check-memory-reset-surface.mjs`（全量重置路由 `/api/telencephalon/hippocampus/admin/memory/reset`）；桌面端两张卡 | Nod 多的是**逐条**那一层（来源／单条编辑／单条归档） |
| H4 | **端到端自动化覆盖纪律** | `scripts/check-desktop-e2e-coverage.mjs`（「仓里有这个文件」≠「它被跑过」；未跑过必须登记，判不了退 2）＋ 闸纪律 `check-gate-discipline.mjs` | Nod 多了「任务集 × 重复多次 × 核对到底改了什么」的**形状**（见 L4） |
| H5 | **基准套件接入** | `benchmark/`（τ²-bench／GAIA／SWE-bench Verified／Terminal-Bench 2.x）＋ `benchmark/docs/industry-suites.md` | 我们已有**套件**，缺的是**同口径的「动作安全」「记忆投毒」判据** |

### 5.2 值得借鉴（**落点 ＋ 人日量级**）

| # | 借鉴项 | 落点（哪个仓／哪个面） | 人日 | 抄什么／怎么抄（可核对的形状） | 风险与护栏 |
|---|---|---|---|---|---|
| **L1** | **记忆逐条带来源 ＋ 逐条可改可删 ＋ 改口即时生效** | **海马体（hippocampus，兄弟仓）** ＋ **端脑**记忆读写 API ＋ **shadow 宿主**（桌面 ＋ 移动记忆中心）三处 | **30–50** | 抄 Nod 的**条目模型**：`area/slug` ＋ 正文 ＋ **来源引用（源消息 id ＋ 引用句）** ＋ 状态（Mentioned once／Learned／Confirmed／Let go）＋「**替换即归档，不直接删**」；来源可见（带日期）、可单条编辑、可单条 Forget | 我们已有保留期与全量重置 ⇒ ⇒ 这一刀是**加一层「逐条」**，不是重做；必须**先钉「来源引用不可为空」**（否则又变成「存了事实但说不出来源」）；判据要含**负控**（来源被抹 ⇒ 必须判红） |
| **L2** | **凭据的「第二半」：模型只知道「这里要填口令」** | **端脑工具执行面**（能力调用汇聚点）＋ **synapse**（家族级凭据／秘密面）＋ **shadow 宿主**（凭据录入 UI） | **35–55**（含依赖的网页面另计） | 抄 Vault 的**语义**：模型只传 `secret_ref`（例如 `vault://reports/login#password`），**值由 server 在真正发起请求时代入**；工具返回值**不回传秘密**（只回「成功／失败」） | ⚠️ **今天抄它，用户看不到价值** ⇒ ⇒ 我们**没有网页操作面**，模型根本不会去填表单 ⇒ ⇒ **这一刀的前置是浏览器／网页能力面**（单独立项）；在那个面立项前，只值得抄「**秘密引用协议**」这半（端脑侧 15–20 人日），且必须配「秘密值绝不进日志／绝不回传」的闸 |
| **L3** | **动作审批对照「用户请求」** | **端脑**（拦截点上一层）＋ **shadow 宿主**（确认卡片） | **20–35** | 抄**规则型**对照：把动作的**显式参数**（收件人／金额／日期／对象）跟**用户原话里的显式约束**做**确定性比对**，越界就问；**不抄** Nod 的「模型当 checker」那版 | 我们这条线的既有纪律明确要**确定性判定**（`2026-11-02-tool-interception-seam.md` §1.3 判定「不要 shell 式钩子，要确定性判定」）⇒ ⇒ 模型判定版会把「越界」读成绿 ⇒ ⇒ **只做规则型**；做不出确定性的格子就**留空等人点头**，不许猜 |
| **L4** | **评测形状：任务集 × 重复多次 × 核对到底改了什么** | **shadow 仓 `scripts/`**（新闸）＋ **benchmark/**（套件） | **10–20** | 抄 Nod 的四件套：① 每次尝试**隔离**（独立 schema／workspace／容器）② 判分读**终态**（app 状态＋文件＋轨迹），**「模型说完成」不算** ③ 宽松分与**严格分**分开报 ＋ `pass@1`／`pass^k` ④ **回归闸**：同场景同模型比两个 revision，新写的安全失败**直接卡候选** | 最便宜、正交、且**能给 L1 提供证据**（记忆面改完有没有回退，靠它说）；做法与 `check-desktop-e2e-coverage.mjs` 同族（真跑承重 ＋ 退出码 2 判不了），可直接复用现有纪律 |

### 5.3 不适用（**看着诱人但别抄**）

| # | 项 | 为什么不适用 |
|---|---|---|
| N1 | **n8n 式拖拽管道编排** | 我们是 agent 栈不是工作流引擎；而且我们**自己的** flow 子系统已经在端脑仓（Coze-Studio 式 DAG：schema→compiler→adapter→executor＋tracer＋learner）⇒ ⇒ 要抄的是「我们自己那一套」，不是 Nod 靠 n8n 连接的方式 |
| N2 | **多云 provider 目录（20+ 家）** | 我们走 **neuron 本地推理** ＋ 国内镜像优先（模型面第一源＝魔搭）⇒ ⇒ 再叠一层 provider 目录＝把「本地优先」稀释成「又一个目录」；Nod 那一层对我们的增量价值≈0 |
| N3 | **Electron 桌面分发 ＋ WSL2 私有 Linux 计算机** | 我们已有 Tauri 桌面（Win／macOS／Linux）＋ Flutter 移动端＋ 独立服务器渠道；Nod 的分发形态是为「单机单人」设计的，与我们「多端＋移动优先」相反 |
| N4 | **托管连接服务（Composio ＋ n8n 的连接服务）** | 那会把**用户的第三方账号凭据**放到第三方托管面 ⇒ ⇒ 与我们「凭据本地、密钥明文落盘都要判红」的纪律正面冲突；我们要抄的是「秘密不进模型」那半，**不是**「秘密交给托管服务」 |
| N5 | **Nod 的运营面（用量共享默认开、会话回放开关、EU/US 注册链路）** | 我们没有 n8n 那种「托管连接服务 ＋ 官方运营面板」的业务形态；这一族与我们的产品面无对应物 |
| N6 | **「模型当审批 checker」整版** | 官方自己写明 checker 会错（240 次判定里 Haiku 放过 8 次）⇒ ⇒ 对我们这种「失败长得像成功」高敏感的栈，模型判定版会把**越界读成绿** ⇒ ⇒ 只取其**规则型对照**那一半（L3） |

---

## 6. 明确判断：**先抄哪一条**

### ✅ 先抄 **L1（记忆逐条带来源 ＋ 可改可删 ＋ 改口即时生效）**，紧随其后是 **L4（评测形状）**

**为什么是 L1**：

1. **它接的是我们已经对外承诺的那一族能力** —— 我们对外说过「记忆按身份分桶、保留期可配可清空」，而**可清空已经有了、可审计还没有** ⇒ ⇒ 缺口恰好是「这条从哪来、能不能改」，而不是「有没有记忆」；
2. **它不依赖任何我们还没有的面** —— 不需要浏览器、不需要第三方托管、不需要新推理后端 ⇒ ⇒ 落地路径是「海马体条目模型 ＋ 端脑 API ＋ 两端记忆中心 UI」，全是**已存在**的面；
3. **Nod 的证据最完整** —— 条目结构、来源引用与证据计数、状态机、「替换即归档」、只从用户自己消息学、改口从那一刻生效，官方文档与 README 都有逐字描述 ⇒ ⇒ 抄的时候**不需要猜**；
4. **它与我们「先说真话」的纪律同向** —— 一条没有来源的记忆，就是一条**我们自己都没法审计**的记忆。

**紧随其后的 L4（10–20 人日）**：L1 改的是记忆面，L4 正好是**验证 L1 没把记忆改坏**的那把尺子 ⇒ ⇒ 顺序上 **L4 先做 L1 的判据底座、L1 落地后 L4 扩到记忆面**，两刀一起把「记忆可审计」变成**能复跑**的事，而不是文档里的一句承诺。

### ❌ 看着最诱人、但**现在不适用**的三条

1. **L2 凭据的「第二半」（Vault）** —— 它是 Nod 的招牌（模型永不接触密码），但**我们今天没有网页操作面** ⇒ ⇒ 模型根本不会去填任何表单 ⇒ ⇒ 现在抄只能得到「一个没人用的 `secret_ref` 通道」⇒ ⇒ **先做协议（15–20 人日）与闸，真正生效等浏览器面立项**；不要把它排成第一刀。
2. **L3 的模型版审批（信任 checker）** —— Nod 的信任层确实漂亮，但它是**模型判**的 ⇒ ⇒ 对我们这套「红／判不了／假绿」三态分明的栈，模型判定会把「越界」读成绿 ⇒ ⇒ 只抄**规则型对照**（显式参数 vs 用户原话），判不出来就留空等人点头。
3. **n8n 本体那一整套（拖拽编排 ＋ 多云 provider ＋ 托管连接服务）** —— 我们已经有自己的 flow 子系统与本地推理栈 ⇒ ⇒ 抄它是**换赛道**，不是补缺口。

---

## 7. 局限声明（未查到清单 ＋ 本文的诚实边界）

| 项 | 状态 |
|---|---|
| **第三方对 Nod 官方评测的复现** | **未查到**（原因：检索到的报道全部转述官方口径；唯一动手的第三方逐字写「Not run by us」，当次容器实验未跑通任务）⇒ ⇒ 本文所有 Nod 数字一律标**官方自报** |
| **Anthropic Claude computer use 的官方页** | **未查到**（原因：本机抓取 `docs.anthropic.com` 与 `platform.claude.com` 均被重定向到 `claude.com` 的「App unavailable in region」页 ⇒ ⇒ 不引二手转述充数） |
| **ChatGPT agent 的凭据／记忆／评测细节** | **未查到**（原因：本轮只取到官方发布页 `openai.com/index/introducing-chatgpt-agent/` 正文；该页**顶部已被 OpenAI 自己标注「This launch post is outdated」**）⇒ ⇒ 该行只写发布页逐字内容 |
| **OpenHands 的凭据／审批／记忆／评测细节** | **未查到**（原因：本轮只取 README 首段与 LICENSE） |
| **Nod 的官方发布日期／发版节奏** | **未查到**（本轮未取官方发版说明页；二手报道称「2026-11-10 研究预览发布」，**本文不采信**）⇒ ⇒ 只引用 README 上的 **Status: research preview** 标签 |
| **Nod 的 Windows／Linux 支持口径不一致** | README 徽章写「Windows 11 preview」，docs 表把「Windows 11」与「Linux x64 preview」并列 ⇒ ⇒ 本文按**较严**口径记 Windows 为 preview，并如实标注该不一致 |
| **Nod 的容器／Windows 私有计算机在本机的可运行性** | **未验证**（本轮是评估任务，不构建、不部署第三方应用） |
| **本仓侧** | 只描述**已提交**行为并给出仓内路径；**兄弟仓（端脑／海马体／neuron／synapse）本轮一字未动**（改动只落本隔离工作树）⇒ ⇒ 涉及兄弟仓的落点与人日是**评估结论**，不是已落地事实 |

---

## 8. 复跑与续做

- **这份清单怎么续**：新增外部 agent 时，按 §0 口径逐条填 §3 同类取证（每格带官方链接或仓库路径），再在 §4 表加一行 ⇒ ⇒ 「官方自报 vs 第三方复现」两栏不许合并；
- **本文与索引的读数**：本文所有外部断言的抓取日为 **2026-12-11**；Nod 侧被测对象为 **Nod ＋ GPT-6.1 Sol**，官方记录日为 **2026-10-17／2026-10-19** ⇒ ⇒ **Nod 后续发版会使本文的数字过期**，续做时先复核 [官方评测页](https://nod.n8n.io/docs/how-it-works/benchmarks/)；
- **本文不替代任何一盏闸**：它是评估与结论，**不是**判据；落任何一刀都要另配闸（我们那套「先写判据、再写实现」的习惯）。
