# 进度笔记 —— 局域网共享记忆「家人可写」这一刀

> ⚠️ **可续写**：应用反复重启时，**先读这份**，再动手；**不要重跑已拿到的读数**。
> 本文件**不进台账**（它不是契约，也不是产品面）—— 落笔完成后由本刀自己删掉，或留作交接。

## 本刀目标（逐字）

用户 2026-12-28 定「局域网共享记忆允许家人写入，不再只读」⇒ 走**选项②（允许写）**。
三件必做：①写路径授权模型 ②审计 ③冲突处理。
交付：契约设计 ＋ 第一刀实现 ＋ 读数 ＋ 界面落点建议。
口径：最优设计、无技术债；**不许留双份真相源或临时兼容层**；与既有约定对齐
（海马体是会话与记忆正本／跨端命名空间收敛／单一写者）。

## 已完成（含读数，逐条已实跑）

| # | 段 | 产物 | 读数 |
|---|---|---|---|
| 1 | 侦察 | 三仓实读（脑仓 `dc8922c`／海马体 `42399cd6`／shadow `b7b48230`） | 事实清单见下「关键事实」 |
| 2 | 契约 | `docs/superpowers/architecture/2026-12-28-lan-shared-memory-write-contract.md` | 已落盘 **30,645 B** |
| 3 | 判据核心 | `scripts/lib/lan-memory-write-policy.mjs` | 已落盘 **13,294 B** |
| 4 | 核心自测 | `scripts/lib/lan-memory-write-policy.test.mjs` | **42/42 全绿，EXIT=0** ✔ |
| 5 | H 组闸 | `scripts/check-lan-memory-write.mjs` | 自检 **12/12 全绿，EXIT=0** ✔；实跑 **12 判定／红 11／绿 1，EXIT=1**（红＝脑面未实现的真缺口）✔ |
| 6 | CI | `.github/workflows/lan-memory-write.yml` | 独立 workflow（不碰共享 ci.yml）✔ |
| 7 | 纪律核验 | 用纪律闸**纯函数** `classifyGate` 判本闸 | **findings=[] statuses=[]** ⇒ **零新增红** ✔ |
| 8 | 占号 | `scripts/ledger-remote-codepoints.mjs --org-scan` | 窗内最高双零 ＝ **U+3E4D**；负控 U+3E47 字形 37／串 98 ✔ |
| 9 | 台账 | 父仓 `AGENTS.md` 顶部插入本条（占 U+3E4D） | 已落盘（total 10,904,129 B） |

## 关键事实（实读，下一刀直接用，**不要重查**）

- 海马体 `Memory`（hippocampus-core/src/types.rs:104-129）**无** owner/visibility ⇒ **无** public/private 分区字段。
- 唯一的命名空间轴 ＝ `tenant_id`（types.rs:112；dataset.rs:75 NOT NULL 列）。
- 海马体授权模型 **已经是**「区×模式」：`Grant{readable: HashSet<tenant>, writable: HashSet<tenant>}`（server/src/auth.rs:238-274）。
- 存储 **append-only**（lance/dataset.rs:439）；「更新」＝ **delete 谓词＋再 append**（storage.rs:1123-1180）；**零 CAS／零 etag／零 merge_insert**。
- 进程内单写者靠 `pending` Mutex（storage.rs:156／:1049-1052）；**跨进程无锁**（hippocampus/AGENTS.md:683）。
- 软删原语已备：`is_active`/`valid_to`/`superseded_by`/`invalidate()`（types.rs:122-129、:160-164）。
- 海马体 **写审计零落盘**：`AuditService` 纯内存 Vec（core/src/services/mod.rs:11），server 全目录 grep `audit` 零命中；唯一落盘是 `consolidation_runs.lance`。
- 脑仓共享面 6 条路由（face.rs:840-845），**无任何记忆区路由**；能力闸在 handler 内（face.rs:658-690）。
- 既有审计十字段（grants.rs:418-430）；`action` 闭集**四枚**（grants.rs:425-437）；`audit_recent(limit)` **无过滤参数**（grants.rs:530／api.rs:288）⇒ ⇒ 对端能看全量。
- 既有 `memory.zones`/`memory.modes` 是**纯占位**（grants.rs:82 只在 `granted_tiers` 非空判断，不参与判定）。
- 既有 **F6**（check-lan-shared-auth.mjs:1830-1842）把「memory.modes 出现 write」判红 ⇒ ⇒ v2 必须**改写它**（本刀未碰）。
- 脑仓进程内**直接持有** `state.hippocampus_state`（api/hippocampus_public.rs:79-100）⇒ ⇒ 共享面可**进程内**调海马体，不需网络绕行。
- 既有 `memory_read_only` 403 作废（v2 允许写 ⇒ 留着即双份口径）。

## 三个裁决（已写进契约）

1. **记忆区 ＝ tenant_id**（不新造 zone 字段 ⇒ 不造第二根命名空间轴）。
2. **审计唯一落脑面**（海马体另落一份 ＝ 双份真相源）。
3. **冲突处理＝只追加（append-only），不覆盖**（复用既有软删原语 ⇒ 零债）。

## 未完成 / 下一步（按序）

- [ ] **查清 `check-ledger-codepoints.mjs` 的 EXIT=1 是我的条目引入还是存量**（上一次跑被运行时重启打断，只知 exit=1）。
      ⇒ 必须与**基线**（未落笔那一面）逐条 diff，才知是不是我引入的。
- [ ] 跑 `check-ledger-readability.mjs`（上一次被重启打断，未知）。
- [ ] 跑 `check-gate-tally-coverage.mjs`。
- [ ] 纪律闸**顺序**跑尖端（不许并发：既有纪律 2026-12-27）。
- [ ] 提交本刀（零 push；分支留在本会话这棵工作树）。

## ⚠️ 边界（不许越）

- 本刀**零产品代码改动**；运行时实现落在**脑仓**（路由＋区块闸＋审计扩格）与**海马体**（落笔 metadata，零 schema 变更）⇒ ⇒ **另起一刀**。
- **未推远端**（零 push／零 force）。
- **未动主检出**（另有并行刀在飞：主检出 HEAD `0b84e958`，脏行 15 项，**不是本刀的面**）。
- 执行约定：写工作目录以外的文件、推远端 ⇒ ⇒ 先 ask_user。

## 复现命令（读数可重放）

```powershell
cd C:ProjectsiBLOCshadow.worktreeseat-auto-20261228-0d16b752
node scripts/lib/lan-memory-write-policy.test.mjs
node scripts/check-lan-memory-write.mjs --self-test
node scripts/check-lan-memory-write.mjs --brain C:ProjectsiBLOCencephalon
node scripts/check-ledger-codepoints.mjs
```