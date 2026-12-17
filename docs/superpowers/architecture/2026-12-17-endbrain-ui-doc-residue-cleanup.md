# 端脑这一层废除后的残留清理 —— 用户可见 UI 与项目文档面（2026-12-17）

> **分支** `feat/legacy-residue-cleanup-20261217` ｜ **基线** `703d39a92`（master 当时的头）
> **本刀不动任何闸的判据／扫描范围／豁免清单；不动任何台账；未合 master、未推远端。**

## 0. 一句话结论

用户点名的「**残留 3 处**」**一处都不在用户可见界面里** —— 它们是**两道闸自己说明书里的同一句话**（同一段话在两个文件里各存一份）⇒ ⇒ 按本刀纪律「不许为了让闸变绿而改闸的判据」，**这 3 处不动** ⇒ ⇒ `check-legacy-residue` **仍然红**（EXIT=1），且**红得与改前逐条相同**。

本刀真正清掉的是**闸看不见的 9 行**：1 处用户可见 UI ＋ 1 处用户可见文档 ＋ 7 处能力清单（`agent-surface.json`）里用**现在时**写的已废除层名。

## 1. 三处残留逐条定位（根范围）

| # | 位置 | 原文（逐字） | 性质分类 | 出现在用户可见界面？ | 本刀动作 |
|---|---|---|---|---|---|
| 1 | `scripts/check-endbrain-residue.mjs:8` | `*   （scripts/lib/legacy-residue.mjs:71 的判据本体是 CORTEX_RE = /cortex/i）` | **③ 闸脚本／判据族文件里的跨闸引用** | **否** | **不动**（理由见 §4.1） |
| 2 | `scripts/lib/endbrain-residue-registry.mjs:12` | `*   scripts/lib/legacy-residue.mjs:71 的判据本体是 CORTEX_RE = /cortex/i` | **③ 同上** | **否** | **不动** |
| 3 | `scripts/lib/endbrain-residue-registry.mjs:13` | `*   ⇒ ⇒ 它盯 cortex，**不盯 telencephalon，也不盯「端脑」二字**。` | **③ 同上** | **否** | **不动** |

### 1.1 为什么判定它们「不是用户可见」

1. **零命中于一切用户屏幕**：i18n（`shadow-desktop/src/i18n`）、移动 l10n（`shadow-mobile/lib/l10n` ＋ 生成物）、落地页（`landing/`）、桌面端源码（`shadow-desktop/src`）、移动端源码（`shadow-mobile/lib`）—— **本刀独立逐文件复扫，命中 0**（§2 的 `2_UI_TEXT` 那一档本刀前后都是 0）。
2. **仓自己就把这两个文件标成「说明书」**：`scripts/lib/endbrain-residue-registry.mjs:199-275` 的 `CRITERION_FAMILY_ALLOWED`（15 条）里，收录了 `scripts/check-endbrain-residue.mjs`（理由：「**本闸的入口**…提到「端脑」是在**说自己在量什么**」）与 `scripts/lib/endbrain-residue-registry.mjs`（理由：「**判据族注册表**…「端脑」是**被量的那个词**」）⇒ ⇒ 这两个文件里的旧名是**尺子的说明书**，不是产品文案。
3. **它们是同一句话的两份拷贝**：三行合起来是 2026-12-15 那次实测的结论（「「端脑」二字没有任何一道闸在盯 ⇒ ⇒ legacy 闸的判据本体是 `CORTEX_RE = /cortex/i` ⇒ ⇒ 它盯 cortex，不盯 telencephalon，也不盯「端脑」二字」）—— 这段文字在「为什么要造这道闸」的自述里，**是历史**。

### 1.2 ⚠️ 一个必须记下的事实（它让这三行「过时」，但**不是**本刀该改的）

那段自述**今天已经不成立了**：

- `scripts/lib/legacy-residue.mjs:76` —— `const CORTEX_RE = /cortex/i;`（自述里写的行号是 **71**，**已漂**）
- `scripts/lib/legacy-residue.mjs:79` 起 —— 「**「端脑」同族判据（2026-12-16 加）—— 本引擎的**第二族**」
- `scripts/lib/legacy-residue.mjs:308-309` / `335` —— 引擎现在会同时判 `cortex` 与「端脑」两族
- `scripts/lib/legacy-registry.mjs:776` —— `export const REPO_FAMILIES = ['cortex', 'endbrain'];`（**默认全开**）
- `scripts/check-legacy-residue-all.mjs:506` —— 关掉「端脑」族必须显式写 `familiesReason`

⇒ ⇒ **「端脑」二字今天有闸在盯**（legacy 引擎的第二族）⇒ ⇒ 那句「没有任何一道闸在盯」是 **2026-12-15 的实测**，到 2026-12-16 就过期了。

**为什么本刀仍然不动它**：改它是**改闸的自述**（＝闸家族的文件），而本刀纪律明写「不要为了让闸变绿而改闸的判据或扫描范围」；且这三行的**去留会连带影响 `check-legacy-residue` 的读数** ⇒ ⇒ 若本刀顺手改掉，读数就会从「闸的红」变成「本刀的红」⇒ ⇒ **分不清是谁的责任**。⇒ ⇒ 处置见 §6.2（**下一刀**动，本刀只写报告）。

## 2. 全仓扫描口径与结果

扫法：`git ls-files` 全量跟踪文件 → 逐行匹配 `端脑面|端脑|cortex|telencephalon`（大小写不敏感）→ 按**性质**分档。

| 档 | 含义 | 改前命中行 | 改后命中行 | 处置 |
|---|---|---|---|---|
| 1_LEDGER_台账 | 三本 `AGENTS.md`（只追加不改写） | 4617 | 4617 | 不动 |
| 2_UI_TEXT_用户可见文案 | i18n ＋ l10n ＋ 生成物 ＋ 落地页 | **0** | **0** | 已清零 |
| 3_GATE_闸与CI | `scripts/` ＋ `.github/` | 637 | 637 | 不动 |
| 4_VENDOR_第三方 | `shadow-desktop/src-tauri/vendor/` | 2 | 2 | 不动（§4.4） |
| 5_HISTORIC_决策史档案／审计快照／带日期记录／集成记录 | `docs/superpowers/**` 等 | 5441＋1＋46＋10 | 同 | 不动（§4.2） |
| 6_CURRENT_现状文档 | 现状真相源面（README／ARCHITECTURE／INDEX／子仓文档） | 76 | **75** | **清 1 行**（§3.2） |
| 7_FIRMWARE_固件 | `shadow-esp32/**` | 28 | 28 | 不动（§4.3） |
| 8_BENCHMARK_基准 | `benchmark/**` | 12 | 12 | 不动 |
| 9_TOOLS_工具目录 | `tools/**` | 1 | **0** | **清 1 行**（§3.1） |
| A_CODE_代码 | 其余源码／夹具 | 265 | **258** | **清 7 行**（§3.3） |
| B_OTHER | 其余 | 75 | 75 | 不动 |
| **总命中行数** | | **11211** | **11202** | **−9** |

## 3. 本刀清掉的 9 行（逐条）

### 3.1 用户可见 UI（1 行）—— `tools/astryx-spike/src/App.tsx:32`

- 改前：`subheading="端脑已连接"`
- 改后：`subheading="大脑已连接"`
- 为什么算「用户可见」：那是 astryx 尖峰里 `SideNavHeading` 的 `subheading` ⇒ ⇒ **真的渲染在屏幕上**（侧栏头部）。
- 为什么闸没盯住：端脑残留闸的 R1 代码面只有 `shadow-desktop/src`、`shadow-desktop/src-tauri/src`、`shadow-mobile/lib`、`shadow-desktop/tests`、`shadow-mobile/test` ⇒ ⇒ `tools/` **不在任何面里** ⇒ ⇒ 这行是**闸的盲区**（见 §6.4）。

### 3.2 用户可见文档（1 行）—— `shadow-mobile/docs/NDK_INTEGRATION_GUIDE.md:112`

- 改前：`| \`scripts/check-cortex-residue.mjs\`（本仓） | 旧嵌入式 Prefrontal 运行时**不许回来**… |`
- 改后：`| \`scripts/check-legacy-residue.mjs\`（本仓） | 旧嵌入式 Prefrontal 运行时**不许回来**… |`
- 为什么是过时内容：那一行让读者去跑一个**已经不存在的文件**。2026-11-06 改名刀把 `check-cortex-residue.mjs` / `check-cortex-residue-all.mjs` 改姓为 `check-legacy-residue*.mjs`，**闸名 / CI job / step / 横幅同步改**，但**这份集成指南漏了**。
- 实证：`shadow-mobile/scripts/` 里现存的正是 `check-legacy-residue.mjs`，且它确实有那第二组判据（`旧嵌入式 Prefrontal 运行时`，0 条残留）＋ 带 `--self-test` ⇒ ⇒ 改后的指向是**真的**。

### 3.3 能力清单（7 行）—— `agent-surface.json`（现状真相源面）

| 行 | 改前（片段） | 改后 | 性质 |
|---|---|---|---|
| 121 | 端脑把面 paint 成官方 | 大脑把面 paint 成官方 | 现在时（谁在画面） |
| 123 | 服务端产出面在端脑 `POST /a2a` | …在大脑 `POST /a2a` | 现在时 |
| 123 | （端脑 `POST /shadow/v1/conversations/{id}/ag-ui:stream` 的官方…） | （大脑 …） | 现在时 |
| 123 | （端脑 `a2ui::render_view`） | （大脑 `a2ui::render_view`） | 现在时（产出函数现在在大脑仓） |
| 304 | 读端脑代理的海马体图谱面 | 读**大脑**代理的海马体图谱面 | 现在时 |
| 318 | 读端脑的执行轨迹面 | 读**大脑**的执行轨迹面 | 现在时 |
| 560 | 端脑代理的海马体图谱 | **大脑**代理的海马体图谱 | 现在时 |
| 582 | `"source": "端脑（encephalon）"` | `"source": "大脑（encephalon）"` | 现在时的**标签值** |
| 588 | 由端脑运行时决定 | 由**大脑**运行时决定 | 现在时 |

- **为什么算过时内容**：端脑这一层 2026-12-12 已废除并并入大脑仓 ⇒ ⇒ 清单里这些**现在时**的句子都在描述一个**今天不存在的层** ⇒ ⇒ 读者会去找「端脑」这个层。
- **为什么安全**：改的全是**说明性文字与一个标签值**；导航生成器 `scripts/lib/nav.mjs` 只读 `id / labelKey / icon / route / group / aliases / form / nav` ⇒ ⇒ **不读 `_note` / `_embeddedIn` / `source`** ⇒ ⇒ 生成物**逐字节不受影响**（实测：`gen_nav --check` 的漂移集合改前改后**完全一样**，§5）。
- **留下的 3 行（历史，不动）**：第 71 行「**端脑没有这条路由**（端脑只有 /api/sessions 与 … 那些请求-应答路由）」、第 164 行「端脑**没有** group 这个概念（`/api/group/*` 一律 404）」、第 505 行「**端脑没有这条路由**」—— 这三句描述的是**已退役那台服务器当时有哪些路由** ⇒ ⇒ 改掉＝改假历史。

## 4. 未动的项与不动的理由（逐条）

### 4.1 那 3 处残留 —— 闸脚本／判据族文件（**分类 ③**）

理由：① 零命中于一切用户屏幕；② 仓自己用 `CRITERION_FAMILY_ALLOWED` 把这两个文件登记成「**必须留**的措辞」；③ 改它＝改闸的自述，且会让读数从「闸的红」变成「本刀的红」⇒ ⇒ **责任不可分**。⇒ ⇒ 处置写进 §6.2，**下一刀**动。

### 4.2 决策史档案／带日期记录／台账 —— **分类 ④ 真实历史记录**

- 三本 `AGENTS.md`（4617 行）：家族纪律「**只追加不改写**」。
- `docs/superpowers/{specs,plans,scenarios,architecture}/**`（5441 行）：根 `README.md` 第 7 节自己写着「**历史设计记录（描述的是当时 的决策，不是现状）**」。
- 带日期的文件名（46 行）：仓自己的口径「文件名带日期 ⇒ ⇒ 史证 ⇒ ⇒ 不改原文」。
- `docs/audit-snapshots/`（1 行）、`benchmark/docs/integration-notes/`（10 行）：同上。

### 4.3 固件文档（`shadow-esp32/**`，28 行）—— **历史 ＋ 第三方命名**

- `shadow-esp32/docs/RESEARCH.md`、`docs/adr/0001-stack-choice-zephyr-c.md`、`docs/adr/0002-*.md`：2026-08 的调研与 ADR 决策记录，里面的 `cortex` 是**当时的仓名**（`iBLOC/cortex` → 2026-09 改名 `iBLOC/encephalon`）与**当时的 Rust 模块路径**（`cortex::webrtc_route` 等）⇒ ⇒ 改掉＝改假历史。
- 同一批里的 `-p qemu_cortex_m0` / `qemu_cortex_m3` / 「Cortex A7 CPU」：**ARM CPU 架构名**，**本来就不是端脑概念** ⇒ ⇒ 不许误伤。
- `shadow-esp32/README.md` 的 4 行：指向带日期的历史文件名与 changelog 行（其中 `发给 cortex + Answer 解析`、`CONFIG_SHADOW_CORTEX_HOST` 两条**已登记**在 legacy 闸的史证清单里）⇒ ⇒ 不动。

### 4.4 第三方 vendor（2 行）

`shadow-desktop/src-tauri/vendor/sherpa-onnx/README.md:287-288` 的「Suitable for **Cortex A7** CPU」—— **ARM 处理器架构**，出现在 **vendored 第三方 README** 里 ⇒ ⇒ 既不是端脑概念，也不许改别人的代码。

### 4.5 兼容层保留标识符（用户 2026-12-16 明令不许清理）

- `CORTEX_ADMIN_KEY` / `CORTEX_SKIP_NEURON` / `CORTEX_PORT` / `CORTEX_URL` / `cortex_url` / `cortex_api_key` / `shadow-cortex-store` / `api/cortex` / `cortex-status` / `cortex_router` / `CORTEX_NEURON_URL`（桌面端 doc 注释里那份）—— 改了会让老部署失效、让用户已配的地址与 API key 留在磁盘上、让路由别名断链。
- 端脑的 **Latin** 标识符面（`telencephalon` 那 161 处）—— 用户明写「**不清理兼容层保留标识符**」。

### 4.6 闸脚本、CI、负控夹具、夹具文件

`scripts/**`（637 行）、`.github/workflows/ci.yml`、`fixtures/release/coverage-matrix.json`（夹具里的「端脑连接／状态页」等**测试面标签**）、`shadow-desktop/scripts/check-legacy-residue.mjs` 等各端自有闸 ⇒ ⇒ **闸的允许清单与负控夹具不许动**（用户 2026-12-16 明令）。

### 4.7 `AGENTS.md` —— 本刀**一个字都不改**

除家族纪律「只追加不改写」外，Bunny 的现行约束里已经写明：shadow 仓 `AGENTS.md` 上那条「未推任何远端／未合 master」的台账**修正属另开一刀** ⇒ ⇒ 本刀不落台账条目（**故本刀不涉及取号纪律**）。

## 5. 前后读数

基线 = `703d39a92`（master 当时的头，本分支的父）；改后 = 本分支工作树。**两道未动的闸读数逐条相同**。

| 闸 | 改前 | 改后 | 判读 |
|---|---|---|---|
| `check-legacy-residue`（根范围） | EXIT=1 ｜ **残留 3 处**（§1 三行）｜ 顶层对账 **2 处缺口**（`landing`、`.gitattributes`）｜ 桌面端范围 EXIT=1 ｜ 移动端范围 EXIT=0（残留 0 处 / 590 文件）｜ 跨仓范围「没检出 ⇒ 没判」 | EXIT=1 ｜ **残留 3 处（同一三行）**｜ 顶层对账 **2 处缺口（同一两个）**｜ 桌面端 EXIT=1（**同一 3 处**）｜ 移动端 EXIT=0（残留 0 处）｜ 跨仓「没判」 | **逐条相同 ⇒ 无回归**（红因**不是**用户可见残留，见 §1） |
| `check-endbrain-residue` | EXIT=0 ｜ 判据 6/6 ｜ 扫了 2287 个文件 | EXIT=0 ｜ 判据 6/6 ｜ 扫了 2287 个文件 | **无回归** |
| `check-agent-surface` | EXIT=1 ｜ 阻断 **1** 项（`nav.g.dart` 与清单不同步）｜ C1–C4 违规 0 条 | EXIT=1 ｜ 阻断 **1** 项（**同一条**）｜ C1–C4 违规 0 条 | **无回归**（那一条是**存量债**，见 §6.5） |
| `gen_nav --check` | EXIT=1（`nav.g.dart` 不同步；`nav.g.ts` 已是最新） | EXIT=1（**同一**） | **无回归**（本刀改的字段**不进生成物**，§3.3） |
| `check-landing-claims` | EXIT=0 ｜ 12/12 族 | EXIT=0 ｜ 12/12 族 | 无回归 |
| `check-readme-claims` | EXIT=0 ｜ 6/6 族 | EXIT=0 ｜ 6/6 族 | 无回归 |
| `check-i18n-key-completeness` | EXIT=0 | EXIT=0 | 无回归 |
| `check-mobile-single-a2ui-carrier` | EXIT=0 | EXIT=0 | 无回归 |
| `check-neuron-ownership` | EXIT=1（N15：`encephalon/src/mobile/mod.rs`） | EXIT=1（**同一条**） | **存量债**：它判的是**兄弟仓**（脑仓）里的文件，本刀一个字都没碰 ⇒ 与本刀无关 |
| **残留命中行数（全仓扫描）** | **11211** | **11202** | **−9**（§3 的 9 行） |

## 6. 判据口径问题 —— **本刀一条都没改**（只报告）

### 6.1 「顶层目录/文件没有交代」把**已有闸管的入口**当成违规

- `landing/`：顶层对账说它「没人判」⇒ ⇒ **事实上有人判**：端脑残留闸的 R5 面里有 `landing`（`scripts/lib/endbrain-residue-registry.mjs:90-103`），R4 直接调落地页措辞闸的 P12 判据本体（`scripts/check-landing-claims.mjs:106`）⇒ ⇒ 而且本刀**逐文件复扫**：`landing/` 里「端脑／cortex」**命中 0**。
- `.gitattributes`：版本控制配置 ⇒ ⇒ 与已登记的 `.gitignore`（skip，理由「版本控制配置（不含业务字面量）」）**同族** ⇒ ⇒ 全仓扫描里它的命中数 **0**。
- ⇒ ⇒ **口径问题**：顶层对账要求「每个顶层条目都被**这一道闸**交代」，**不认别的闸管它** ⇒ ⇒ 「残留 0 处」在那一格是空话，但**那一格确实没有残留**。⇒ ⇒ **判据口径，不在本刀改**（改＝改扫描范围／豁免登记）。

### 6.2 legacy 闸的注册表**少登记一条**（那 3 行的正解）

- 事实：那 3 行属 legacy 闸**已有**的 `kind: 'history'` 那一类（「改名史（史证：只抹掉历史、不坏东西 ⇒ ⇒ **只在注释 / 文档行**豁免）」），而该清单里**已有 12 条同族条目**（`Cortex 残留闸`、`Cortex 是过时概念应该删除`、`启动 Cortex`、`cortex = 残留`、`2026-08-16-cortex-data-channel-device-router.md`…）⇒ ⇒ **唯独这 3 行没登记**。
- 处置：**登记豁免 = 改判据数据** ⇒ ⇒ 本刀**不做** ⇒ ⇒ 留给下一刀（登记时要带 why ＋ until ＋ 指向 §1.2 的「引擎已补第二族」这一事实）。

### 6.3 桌面端 legacy 闸的 3 处，两条不同性质

1. `shadow-desktop/src-tauri/src/encephalon_http.rs:932` —— `/// ⚠️ 大脑读的是 \`ENCEPHALON_NEURON_URL\`（旧拼法 \`CORTEX_NEURON_URL\` 只是过渡层，命中会打一条弃用警告）…` ⇒ ⇒ **兼容层保留标识符**（用户 2026-12-16 明令不许清理）＋ 桌面端注册表里**同族的 `kind:'history'` 条目已有 8 条**，独缺这一条 ⇒ ⇒ 同 §6.2，**只报告**。
2. `shadow-desktop/src-tauri/vendor/sherpa-onnx/README.md:287-288` —— 「Suitable for **Cortex A7** CPU」⇒ ⇒ **ARM CPU 架构** ＋ **vendored 第三方 README** ⇒ ⇒ 最干净的「不许误伤」样本 ⇒ ⇒ **只报告**（正解是把这目录登记成「刻意不扫」，属判据变更）。

### 6.4 端脑残留闸的**覆盖面**有两处盲区（本刀清掉的 9 行正好落在盲区里）

- `tools/` **不在任何面**（CODE_FACES 只有 `shadow-desktop/src`、`shadow-desktop/src-tauri/src`、`shadow-mobile/lib`、`shadow-desktop/tests`、`shadow-mobile/test`）⇒ ⇒ `tools/astryx-spike` 那句「端脑已连接」**闸看不见**。
- 仓根 `agent-surface.json` **不在任何面**（R5 只有 i18n／l10n／生成物／落地页；R6 只有 `.md`）⇒ ⇒ 清单里那 7 处现在时的旧层名**闸也看不见**。
- ⇒ ⇒ 本刀清掉的 9 行**没有任何一道闸会判红** ⇒ ⇒ 「清了但没有自动化证据」⇒ ⇒ 补面属**判据口径**，**不在本刀改**。

### 6.5 存量债（本刀顺带看见，未碰）

- `shadow-mobile/lib/navigation/nav.g.dart` 与 `agent-surface.json` 不同步 ⇒ ⇒ `check-agent-surface` 在 **master 上就是红的**（阻断 1 项）⇒ ⇒ 修法一条命令：`node scripts/gen_nav.mjs`（本刀**故意没跑**，免得把无关的生成物 diff 混进本刀）。
- `check-neuron-ownership` 的 N15 指向**兄弟仓** `encephalon/src/mobile/mod.rs` ⇒ ⇒ 与本刀无关。

## 7. 本刀的边界

- **未改**任何闸的判据／扫描范围／豁免清单／族数／探针。
- **未改**任何台账（`AGENTS.md` 一个字都没动 ⇒ ⇒ 不涉及取号纪律）。
- **未改**任何 API 契约、端点集合、路由、兼容层标识符。
- **未合 master、未推远端、未发任何分支删除** ⇒ ⇒ 合线与推送留给主对话。
- **未动**主检出的在飞面（本刀只在本隔离工作树里改 3 个文件）。
