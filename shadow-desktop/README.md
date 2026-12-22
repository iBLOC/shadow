# shadow-desktop

Shadow 的**桌面端**：Tauri 2 + React 19 的外壳，Rust sidecar 在**同一个进程**里跑着大脑、叶区和唯一的 neuron 实例。

桌面端与移动端是同一个 agent 的两个终端 —— 通信链路完全一致：**大脑 → 叶区**。

## ⬇️ 下载

安装包在**本仓**的 [Releases 页面](https://github.com/iBLOC/shadow/releases/latest)：
Windows `*.msi` ／ macOS `*.dmg` ／ Linux `*.deb` `*.AppImage` `*.rpm`。
桌面端的自动更新也从这个页面取 `latest.json`。

## 技术栈

| 领域 | 选型 |
|---|---|
| 外壳 | Tauri 2（Rust sidecar + 系统 WebView） |
| UI | React 19.1 + TypeScript ~5.8.3 + Vite 7 |
| 状态 / 路由 | Zustand 5.0.2 / React Router 7.1.1 |
| 组件 | shadcn/ui（Radix + CVA）+ Tailwind 3.4.19 + lucide-react |
| 测试 | Vitest 3.1（单测）+ Playwright（E2E）+ WebdriverIO（Tauri / Web） |
| 其他 | i18next（en-US / zh-CN）、zod、swr、echarts、@modelcontextprotocol/sdk |

## 运行

```bash
pnpm install

pnpm tauri dev     # 桌面应用（会编译 Rust sidecar）
pnpm dev           # 只跑前端开发服务器
pnpm dev:web       # 纯 Web / PWA 构建的开发服务器
```

> `pnpm tauri dev` 需要**与本仓同级**的兄弟仓目录。桌面 crate 现在**只直接 path 依赖两个**：`../encephalon` 与 `../synapse`；大脑 / 海马体 / 叶区 / neuron 由 `encephalon` **传递**引入（`../encephalon` 那条 path 依赖在**大脑仓**的 `Cargo.toml` 里）⇒ ⇒ 但 `encephalon` 自己又 path 依赖 `../neuron` 与 `../prefrontal` ⇒ ⇒ **这两个也得在同级**（少一个就编不过）。它们是**本地 path 依赖**（不是 crates.io / git）。
>
> 纯 Web 构建**没有 sidecar**（那张脑面不在包里）⇒ ⇒ 必须**显式指一台真脑**：构建期 `VITE_PREFRONTAL_URL`（⚠️ 名字是历史遗留，它指的是**大脑/脑面**不是前额叶），或在设置页里改地址 ⇒ ⇒ **没有同源兜底**，也**没有默认口** —— 兜底是 `http://127.0.0.1:0`（**端口 0 ＝ 不可连**）。

## 目录

```text
shadow-desktop/
├── src/                    React 前端
│   ├── pages/              路由页面（对话 / 任务 / 能力 / 设置 …）
│   ├── components/         组件（ui = shadcn 原语，另有 chat / task / brand / business …）
│   ├── stores/             Zustand store（theme / conversation / encephalon / taskBoard …）
│   ├── lib/                客户端（encephalonClient / hippocampusClient / openaiClient / tts …）
│   ├── navigation/nav.g.ts   ← 生成物
│   ├── styles/tokens.css     ← 生成物
│   ├── styles/accent.g.ts    ← 生成物
│   ├── i18n/               en-US / zh-CN
│   └── config/
├── src-tauri/              Rust 侧（**与前端同一个进程**，不是独立 sidecar 进程）
│   └── src/
│       ├── lib.rs            启动：boot 嵌入式大脑 + spawn 那张面
│       ├── encephalon_http.rs  宿主起面：bind 127.0.0.1:0（系统当场分配的随机口）＋ serve `brain_face.router`
│       ├── computer_use.rs   宿主 RPA（鼠标 / 键盘 / Windows UI Automation）
│       ├── provider_manager.rs / model_store.rs   模型与供应商
│       ├── mcp_catalog.rs / feishu_mcp/            MCP 目录与飞书 MCP
│       ├── config_manager.rs / crypto.rs           配置与加密
│       └── recording/ / ws_client.rs / mdns.rs …   录制 / WS / 发现
├── e2e-tests/              WebdriverIO 用例（打 Tauri 应用本体）
├── tests/                  Vitest 用例 + API 契约快照；Playwright 用例在 `tests/e2e-ui/`
└── web/                    纯 Web 目标的部署配置（vercel.json / netlify.toml）
```

## 通信

前端**只**跟**大脑那张面**说话（`src/lib/encephalonClient.ts`）；地址的**唯一口径**在 `src/lib/brainEndpoint.ts`：**用户自己配的** →（Tauri 形态）**运行时实际口**（Rust 侧 bind 成功后报上来的那个，系统当场分配）→ **构建期 `VITE_PREFRONTAL_URL`**（web 形态没有 sidecar ⇒ ⇒ 它优先）→ 兜底 `http://127.0.0.1:0`（**端口 0 ＝ 不可连**）。⚠️ 构建期地址是**构建那一刻烧进去**的 ⇒ ⇒ 运行时可能已经死了 ⇒ ⇒ 它**探不通就永久作废**（`src/lib/buildTimeLiveness.ts`）⇒ ⇒ 那条死口不许盖住运行时那个活口。

| 场景 | 端点 |
|---|---|
| 会话（创建 / 列表 / 发消息 / 流式） | `/shadow/v1/conversations*` |
| agent（列表 / 详情） | `/shadow/v1/agents*` |
| 大脑状态 | `/api/encephalon/status` |
| 记忆 | `/hippocampus/api/*` |
| **推理** | **客户端不许碰** `/v1/chat/completions` |

人设走**会话创建**：`composeSystemPrompt(persona)` → `createConversation({ system })` —— 与移动端同一机制。

细节见 [`ARCHITECTURE.md`](ARCHITECTURE.md)。

## 脚本

| 命令 | 作用 |
|---|---|
| `pnpm dev` / `pnpm dev:web` | 开发服务器 |
| `pnpm build` / `pnpm build:web` | 构建（Tauri / 纯 Web）；两者前置都会跑 `pnpm test:api` |
| `pnpm exec vitest run` | 单元测试 |
| `pnpm test:api` | API 契约测试（先抓端点快照再跑） |
| `pnpm test:e2e` | WebdriverIO E2E（打 Tauri 应用本体，需要 `xvfb-run`） |
| `pnpm exec playwright test` | Playwright E2E（`tests/e2e-ui/`，**没有**对应的 npm script，要手动跑这个命令） |
| `pnpm test:wdio` | WebdriverIO（Web） |
| `pnpm test:tauri` | WebdriverIO（Tauri 应用） |
| `pnpm lint` | ESLint |

## 约定

- **行尾是 CRLF**（仓库 `core.autocrlf=true`）。新写或生成的 `.tsx` 记得转成 CRLF。
- 设计 token 与导航是**生成物**：改 `../design-tokens.json` 或 `../agent-surface.json` 之后要跑 `node ../scripts/gen_tokens.mjs` / `node ../scripts/gen_nav.mjs` —— CI 会查漂移。
- 主题色派生算法（`deriveAccentTones`）与移动端是**同一套规则**，契约快照在 `../scripts/accent-tones.fixture.json`，两端各断言一次。
- 不要在客户端引入直连推理的代码路径 —— `node ../scripts/check-brain-chain.mjs` 会拦（`Brain chain check`）。
- **出包前必须先有前端产物**：release 档缺**内嵌前端**（`shadow-desktop/dist/index.html`）⇒ ⇒ **编译期就红**（`src-tauri/build_gate.rs`）⇒ ⇒ 先跑 `pnpm build`；否则编出来的 exe 会回落 devUrl ⇒ ⇒ 运行时加载**别人**的前端。

## 相关

- 平台架构：[`../ARCHITECTURE.md`](../ARCHITECTURE.md)
- 链路改造全文：[`../docs/superpowers/architecture/2026-10-29-brain-chain.md`](../docs/superpowers/architecture/2026-10-29-brain-chain.md)
- 本目录知识库：[`AGENTS.md`](AGENTS.md)
