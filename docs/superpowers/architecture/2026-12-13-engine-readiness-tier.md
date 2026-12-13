# 引擎自报生效档 —— 「模型已就绪／可以服务」的唯一判据（2026-12-13）

> 信封：epoch=2026-12-13 | authority=measured | scope=project | status=active | supersedes=none
> 分支：`fix/engine-readiness-tier-20261213`（基线 `656ede10`）｜工作树：`C:\Projects\iBLOC\shadow\.worktrees\engine-readiness-tier-20261213`

## 1. 为什么要改口径（事实）

⚠️ **独立复跑实测（2026-12-13）**：neuron 的 `/health` 答 healthy 时**权重尚未加载**：

| 读数 | 值 |
| --- | --- |
| `/health` 答 healthy 时的进程工作集 | **15 MB** |
| 同时刻 loader 日志 | **0 行** |
| 模型装进去的时机 | **第一条** `/v1/embeddings` 请求 |
| 那一刻的工作集 | **2127 MB** |

⇒ ⇒ **「面通」≠「模型可服务」** ⇒ ⇒ 拿 `/health` 当「模型已就绪／可以服务」判据 ＝
**失败长得像成功**（面通着、用户以为能用，一发请求才炸）。

⇒ ⇒ 「模型已就绪／可以服务」这一格**只**认**引擎自报的生效档**：
`/v1/accel/status` 的 `engine_effective` 栏。

## 2. 三态 ＋ 按槽（不许塌成两态）

| 状态 | 含义 | 界面该怎么说 |
| --- | --- | --- |
| `effective` | 引擎**自报**了那一槽的生效档 | 「引擎自报生效在 X 档」 |
| `notReported` | 面**答了**，但那一格**没有** | 「引擎还没报生效档（第一句话会触发加载）」 |
| `unknown` | 面**问不到** | 「**问不到**」（**不是**「起不来」） |

- ⚠️ `unknown` **≠** 不可用 ⇒ ⇒ 问不到只是问不到（引擎还没合进那个分支时就是它）⇒ ⇒ 不许说「起不来」。
- ⚠️ **按槽**：`engine_effective` 是一个**按槽**的表 ⇒ ⇒ 这里只判**要的那一槽**（默认 `llm`）
  ⇒ ⇒ **不是全局就绪闸**（asr 有没有生效与 llm 无关）。

## 3. 为什么它**不是**阻塞门

引擎自报那一栏是**运行时注册表**里写的（neuron 的 `report_effective_accel`）⇒ ⇒ **引擎真正跑起来之后才有值**
⇒ ⇒ 启动时等它 ⇒ ⇒ **自锁**（永远等不到）⇒ ⇒ 这一格只当**读数**，不当**门**。

⇒ ⇒ 两端的 `refreshStatus()` 里它是**独立探**的，**不参与** `status`（可达／不可达）的判定。
闸 `scripts/check-engine-readiness-tier.mjs` 的 D 段专门钉这一条。

## 4. 两端落地位置

### 桌面端（`shadow-desktop`）

| 东西 | 位置 |
| --- | --- |
| client 打 `/v1/accel/status`（走 `request()` ⇒ 带读门钥匙） | `src/lib/encephalonClient.ts:1713` |
| 探针（三态 ＋ 按槽 ＋ 失败落 unknown） | `src/lib/engineTierProbe.ts:39`（类型）／`:86`（取值）／`:123`（探针） |
| 状态面挂 `engineTier` | `src/stores/encephalonStore.ts:59` |
| `refreshStatus()` 里独立探一次 | `src/stores/encephalonStore.ts:191` |
| `/health` 调用点的口径注释（前额叶面） | `src/lib/prefrontalClient.ts:467` |
| `/health` 调用点的口径注释（发现面） | `src/lib/discoveryClient.ts:79` |

### 移动端（`shadow-mobile`）

| 东西 | 位置 |
| --- | --- |
| client 打 `/v1/accel/status` | `lib/services/encephalon/encephalon_client.dart:1338` |
| 探针（三态 ＋ 按槽 ＋ 失败落 unknown） | `lib/services/encephalon/engine_tier_probe.dart:31`（类型）／`:123`（取值）／`:155`（探针） |
| 状态面挂 `engineTier` | `lib/providers/encephalon_provider.dart:29` |
| `refreshStatus()` 里独立探一次 | `lib/providers/encephalon_provider.dart:352` |
| 服务状态块的口径注释（「面通不通」＝不是就绪） | `lib/providers/service_provider.dart:38` |
| 服务状态块**显示的路由 ＝ 实际探的路由**（原来标 `/health`，其实探的是 `/.well-known/agent.json` ⇒ 口径骗人） | `lib/providers/service_provider.dart`（`ServiceInfo.path` 默认值 ＋ `_rows()`） |

### 端点表登记

`scripts/client-endpoint-map.txt` 里两条新调用点（桌面端 client ＋ 移动端 client）⇒ ⇒
端点表闸不会说「客户端有调用点、表里没登记」。

## 5. 引擎侧依赖 ＋ 今天的诚实降级

⚠️ **`/v1/accel/status` 不在 neuron main** ⇒ ⇒ 它只在 neuron 分支
**`feat/accel-single-package-20261213`**（提交 `0ee235e`「档位枚举扩到 12 档＋探测面九项三态＋回落链四类＋可观测两栏」）
上 ⇒ ⇒ 端脑把 neuron 的路由**并在自己的根上** ⇒ ⇒ 客户端打脑面就行，不必直连 neuron。

⇒ ⇒ **今天客户端这一格会落 `unknown`**（面 404）⇒ ⇒ 这是**诚实降级**，不是谎报就绪：

- 引擎侧合并属**兄弟仓**（不在本刀归属内）⇒ ⇒ 本刀只**登记依赖**，不代合。
- 端点表里这两条按今天的端脑面记 `missing`（**不谎报「有」**）⇒ ⇒ 神经侧合进 main 之后，
  这两行要改成 `outer`，否则端点表闸会说「表说谎了」（那时是**闸在正常工作**）。

## 6. 闸

`scripts/check-engine-readiness-tier.mjs`（含 `--self-test`）：

- **A** 这一格在两端都在位（client 打对路由 ＋ 探针 ＋ 状态面）
- **B** 三态不许塌成两态
- **C** `/health` 的每个调用点都带「不是就绪」的口径 ＋ **禁句**（把那个面说成就绪 ⇒ 判红，订正句放过）
- **D** 生效档不许被当阻塞门（`while (... engineTier ...)`／`await ... engineTier` ⇒ 判红）
- **E** 按槽（默认 llm）
- **F** 端点表登记
- **G** 文档口径
- **H** **表外不许还有 `/health` 调用点**（没人看守的 ⇒ 判红）

⚠️ **「写在注释里的主张」不是尺子** ⇒ ⇒ C 段去**读源码**（去注释后的代码 ＋ 注释行），
而不是去读文档里的一句承诺；且每条判据统一 `judge()` ⇒ ⇒ **失败时条数不变**。

## 7. 仍然欠着的

1. **P1 引擎侧还没合** —— `/v1/accel/status` 只在 neuron 的未合分支上 ⇒ ⇒ 今天这一格恒为 `unknown`。
2. **P1 界面那一格没接** —— 桌面端／移动端的**服务状态块**仍只显示「可达」，没有把
   「可达」与「引擎档位」分开画 ⇒ ⇒ 要动 4 个 l10n 键 ＋ 两套生成物 ⇒ ⇒ **另一刀**。
3. **P1 真机级欠** —— 这一刀只改**读数面 ＋ 口径 ＋ 判据**，**没上真机**。
4. **P2 CI 级欠** —— 本仓**未推远端** ⇒ ⇒ 以上全是**主机级**读数。
5. **P2 旧文档里「`/health` → healthy」这类句子**是**路由事实**，不是就绪主张 ⇒ ⇒
   闸的禁句只扫**客户端代码**，不扫 `docs/`（扫了就是假红工厂）。
