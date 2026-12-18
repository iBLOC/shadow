# 2026-12-18 · shadow 仓 master 与远端对齐 · 在飞改动保全与合线记录

> 本文件是一次**仓内对齐操作**的记录（不是一刀产品功能）：
> ① 把主检出那 41 条在飞改动逐条盘点归属、用可还原的方式保全（一条不丢）；
> ② 把本地 master 推进到远端（`84937f62`），再把用户授权的「所有的修改都可以合并到 master」落到 master 上；
> ③ 推上远端并做**两条独立路径**的读回核对。
> 执行目录＝`C:\Projects\iBLOC\shadow`（主检出本身，本刀没有另开工作树）。

## 0. 结论（先看这一段）

| 项 | 读数 |
|---|---|
| 在飞面保全 | 分支 `wip/inflight-preserve-20261218-masteralign`（`7bf3ced9`）＝ **44 个文件逐字节留档**（41 源码与文档面 ＋ 3 跑测与调试产物） |
| master 前进 | `01f219ed` → **快进** `84937f62`（远端 8 提交，只改 2 个文件）→ `be442a84` 并入 NSIS 修复 → `db73d987` 并入在飞面 → `032a0674` 判据修复 → 本报告这一笔 |
| 远端读回 | `origin/master` ＝ **`032a0674bec41ab4ea49eceb73f6ac41e6fca51f`** ／ tree ＝ **`a43e57029cca1b89208894858b47e147bd2eb741`**；本地 master 与它**逐字相同**（两条独立路径各读一遍，见 §7） |
| NSIS 那笔 | `928a8654` 已并进 master（`git merge-base --is-ancestor 928a8654 master` ＝ 0）；`shadow-desktop/src-tauri/installer-hooks.nsh` 在 master 上的 blob ＝ **`af140b0b8fb150e2ac3293bd116df514faf663d1`** ＝ 该提交里的 blob **逐字一致**（合之前 origin/master 那份是 `02f71dd0…`，确实不是同一份） |
| 在飞面零丢失 | 41 条 status 条目（22 改 ＋ 19 新）＝ **44 个文件**，归属见 §1；保全分支上 `git diff 4a7afa4b wip/…` 只多那 3 个产物 ⇒ ⇒ 第一笔**逐字**＝合 master 前的原状态 |
| 闸 | 替换字符闸「未登记」从 4 处降到 **3 处**（上游返工修掉 1 处）⇒ ⇒ **本笔零新增**；其余各道见 §5 |
| 判据/编译 | 移动端全量 **2102 过／17 跳／0 红**（EXIT=0）｜桌面端全量 **2216 过／19 红／40 跳**（4 个红文件全在基线名单内 ⇒ **零新增红**）｜桌面 `tsc --noEmit` EXIT=0｜移动 `flutter analyze` 零 issue |
| 家族各仓 | 22 仓逐条读回：**20 仓逐字一致**；`shadow` 本刀推后一致；`agent-memory-benchmark` 本地落后 4 提交 → **已快进对齐**（`5a6d0f0a`）；`hippo-base`／`hippo-iso` 是 hippocampus 的隔离副本（detached，不存在自己的默认分支）⇒ 见 §8 |

## 1. 在飞面逐条盘点（41 条 status 条目 ＝ 44 个文件）

盘点口径：`git status --porcelain` 41 条 ＝ 22 条已跟踪改动 ＋ 19 条未跟踪；把未跟踪的 3 个目录展开后是 **22 个新文件** ⇒ ⇒ **22 改 ＋ 22 新 ＝ 44 个文件**。

### 线 1 ｜ 桌面端启动画面重做（用户原话「重构电脑启动loading画面 美化最好能个动画」· 台账 `U+3C28`）—— 10 个

- 新 `shadow-desktop/src/components/StartupScreen.tsx`（四张脸 ＋ 退场层 ＋ 第一帧接力）
- 新 `shadow-desktop/src/styles/startup.css`
- 新 `shadow-desktop/src/components/__tests__/StartupScreen.test.tsx`
- 新 `shadow-desktop/src/lib/__tests__/bootTheme.test.ts`（首帧主题引导＝**下一刀**的开头）
- 改 `shadow-desktop/src/components/AppInitializer.tsx`（只留「门开没开」＋ 退场过渡）
- 改 `shadow-desktop/src/components/__tests__/AppInitializer.test.tsx`
- 改 `shadow-desktop/index.html`（第一帧静态蚀标 ＋ 摘掉 Google Fonts 外链）
- 改 `shadow-desktop/src/index.css`（引 startup.css ＋ 主题色补 `hsl()`）
- 改 `shadow-desktop/src/stores/themeStore.ts`（导出 `THEME_STORAGE_KEY`／`DEFAULT_THEME`）
- 改 `scripts/lib/desktop-overlay-surface-registry.mjs`（退场层登记进白名单）＋ 改 `shadow-desktop/AGENTS.md`（台账那条）

### 线 2 ｜ 移动端启动画面与品牌标记 —— 13 个

- 新 `shadow-mobile/lib/widgets/brain/startup_face.dart`、新 `shadow-mobile/lib/widgets/brand/shadow_mark.dart`
- 新 `shadow-mobile/test/widget/startup_face_test.dart`
- 改 `shadow-mobile/lib/widgets/brain/brain_startup_gate.dart` ＋ 改 `shadow-mobile/test/widget/brain_startup_gate_test.dart`
- 新 `shadow-mobile/android/app/src/main/res/drawable/shadow_launch_mark.xml`、改 `launch_background.xml`（`drawable/` 与 `drawable-v21/` 各一）
- 新 `shadow-mobile/android/app/src/main/res/values/colors.xml` ＋ `values-night/colors.xml`
- 改 `shadow-mobile/lib/l10n/app_zh.arb` ＋ `app_en.arb`（各加 2 键：`layoutBrandName`／`layoutBrandSubtitle`；并把 15 个 neuron 键挪到文件末尾）
- 改 `shadow-mobile/lib/generated/l10n/` 三份生成物（与 arb 同源，见 §5 l10n 闸）

### 线 3 ｜ 移动端「打开摄像头时收起键盘」（台账 `U+3B8F`）—— 6 个

- 改 `shadow-mobile/lib/widgets/chat/in_app_camera_overlay.dart`（`dismissKeyboardForCamera()`）
- 改 `shadow-mobile/lib/screens/chat_screen.dart`（`cameraDriverFactory` 透传）
- 新 `shadow-mobile/test/widget/fake_in_app_camera_driver.dart`（假驱动共享件）
- 改 `shadow-mobile/test/widget/in_app_camera_overlay_test.dart` ＋ 改 `shadow-mobile/test/widget/chat_screen_test.dart`
- 改 `shadow-mobile/AGENTS.md`（台账那条）

### 线 4 ｜ 文档面 —— 3 个

- 改 `docs/superpowers/architecture/INDEX.md`
- 新 `docs/superpowers/architecture/2026-12-17-model-memory-ledger-assessment.md`
- 新 `docs/superpowers/architecture/2026-12-18-vrm-avatar-swap-library-costume-feasibility.md`

### 线 5 ｜ 跑测与调试产物 —— 9 个（**6 个进主线，3 个不进**）

- **进主线**（`.gitignore` 里 `!benchmark/reports-neuron-android/` 是显式放行，且仓里已有 10 个同类目录在跟踪）：
  - `benchmark/reports-neuron-android/20261207T125500/neuron-android-report.json`、`raw-tiers.json`
  - `benchmark/reports-neuron-android/20261207T184500/neuron-android-report.json`、`neuron-android-report.md`
  - `benchmark/reports-neuron-android/20261209T173000/neuron-android-report.json`、`neuron-android-report.md`
- **不进主线**（是产物不是源码；上一次会话留下的 `WIP_MSG.txt` 自己就写明「未纳入 .scratch/ ／ abi_min_host.obj ／ benchmark 跑测产物」）：
  - `.scratch_probe.txt`（另一个会话的探针路径草稿，125 B）
  - `WIP_MSG.txt`（上一次会话的在飞面说明，785 B）
  - `abi_min_host.obj`（一次 ABI 探针的目标文件，23 777 B）

## 2. 保全方式与还原路径

### 2.1 保全落在哪

分支 **`wip/inflight-preserve-20261218-masteralign`**（基线＝`01f219ed`，即本刀开始时的主检出 HEAD）：

| 提交 | 内容 |
|---|---|
| `4a7afa4b` | **41 个文件**（源码与文档面）—— 逐字原样，与合 master 前的主检出状态**逐字节相同** |
| `7bf3ced9` | **3 个文件**（跑测与调试产物）—— 同样逐字原样 |

核验：`git diff 4a7afa4b wip/inflight-preserve-20261218-masteralign` 只多出那 3 个产物 ⇒ ⇒ 第一笔就是原状态本身。

### 2.2 还原方式（逐条命令，随时可跑）

```powershell
# ① 取回三个产物到工作树（它们至今仍以未跟踪状态留在盘上，没被删）
git -C C:\Projects\iBLOC\shadow checkout wip/inflight-preserve-20261218-masteralign -- .scratch_probe.txt WIP_MSG.txt abi_min_host.obj

# ② 把在飞面（源码与文档面）整块取回工作树
git -C C:\Projects\iBLOC\shadow diff master 4a7afa4b -- <路径...> | git -C C:\Projects\iBLOC\shadow apply

# ③ 只看「合 master 之前那一面」长什么样（不落地）
git -C C:\Projects\iBLOC\shadow show --stat 4a7afa4b

# ④ 回到「远端对齐后、在飞面还没并进来」的那个点
git -C C:\Projects\iBLOC\shadow checkout 84937f62

# ⑤ 整段保全分支还在不在（不在了就从 4a7afa4b 重建）
git -C C:\Projects\iBLOC\shadow log --oneline wip/inflight-preserve-20261218-masteralign -3
```

⚠️ ④ 那条是**移动 HEAD**，不是删内容；真要删保全分支之前先确认上面 ⑤ 还在（保全分支本身就在仓里）。

## 3. master 前进过程（逐笔）

| # | 动作 | 提交 | 理由 |
|---|---|---|---|
| 1 | **快进** `01f219ed` → `84937f62` | `84937f62` | 远端那 8 个提交只改 2 个文件（`shadow-mobile/AGENTS.md` ＋ 陪伴视频交付报告）；其中 `AGENTS.md` 与在飞面**重叠** ⇒ ⇒ 所以**先保全再快进**（`git merge --ff-only`，不用 reset、不用 force） |
| 2 | 并入 NSIS 修复 | `be442a84`（`--no-ff`，双亲 `84937f62` ＋ `928a8654`） | 用户点名的「下一版整包要踩坑」那一笔；分支 `build/release-master-20261218` 只领先 `84937f62` **一个**提交（`git log 84937f62..928a8654` 实读），只动 `installer-hooks.nsh` 一个文件 ⇒ ⇒ 冲突面为零 |
| 3 | 并入在飞面 | `db73d987`（`--no-ff`，双亲 `be442a84` ＋ `7bf3ced9`） | 用户授权「所有的修改都可以合并到 master」；保全分支带进来 41 个文件 |
| 4 | 判据修复 | `032a0674` | 见 §4.2：在飞面自带的 `bootTheme.test.ts` ❸ 是红的（替身打在 `Storage.prototype` 上，jsdom 里拦不到）⇒ ⇒ 只改替身打哪儿 |
| 5 | 本报告 | 本文件 | 把上面的过程与读数留在仓里 |

## 4. 两处「真撞」，以及各自怎么解

### 4.1 唯一那处合并冲突（`shadow-mobile/AGENTS.md`）—— 解法＝**两边都留**

- 远端那一刀把台账条目 㮃 的读数段扩成 ⑦⑧⑨⑩⑪（在飞面那边是旧的 ⑦）；
- 在飞面在同一位置**插入**了一条新条目 㮏（相机收键盘那一族，37 行）；
- ⇒ ⇒ 冲突就落在这一处 ⇒ ⇒ 解法不是二选一，而是**取远端那条改过的 ⑦⑧⑨⑩⑪ ＋ 后面接在飞面那条 㮏**。

双向证明（冲突解完后各对一次父提交）：

- 对 `84937f62`：**只多 37 行**（就是 㮏 那一条）⇒ ⇒ 远端那刀的读数一个字没丢；
- 对 `wip/inflight-preserve-20261218-masteralign`：只多 **25 行／删 9 行**（就是 ⑦⑧⑨⑩⑪ 那一段）⇒ ⇒ 在飞面那条一个字没丢；
- 台账条目数 **195 ≥ 194**（提交前钩子自报），行尾 **3242 行全 CRLF、零裸 LF、无 BOM**。

### 4.2 在飞面自带的判据有一条是红的（`bootTheme.test.ts` ❸）

- 症状：`expect(getItem).toHaveBeenCalledWith(THEME_STORAGE_KEY)` ⇒ **调用数 0**；
- 根因：替身打在 `Storage.prototype.getItem` 上，而 **jsdom 的 `Storage` 是一个 Proxy、`getItem` 是实例自有属性** ⇒ ⇒ 替身**根本没被走到** ⇒ ⇒「读不到 ⇒ 不炸」那一格其实没被考到（脚本走的是真 `getItem`，读到坏 JSON 后炸在 `JSON.parse` 上、再被 `catch` 兜住 ⇒ ⇒ 看着是绿的）；
- 修法：**只改替身打哪儿**（`Storage.prototype` → `window.localStorage`），判据的意图一个字没改 ⇒ ⇒ 改后 **6/6 绿**；
- ⚠️ 只动**判据**，不动产品代码（`index.html` 的引导脚本与 `themeStore.ts` 一个字没碰）⇒ ⇒ 原字节逐字留在保全分支第一笔。

### 4.3 两处 UTF-8 失真（U+FFFD）在并进主线前修掉

在飞面里有两处**真**替换字符（一个 3 字节的字符被失真成 3 个 U+FFFD）：

| 文件 | 处数 | 原意 | 处置 |
|---|---|---|---|
| `docs/superpowers/architecture/2026-12-18-vrm-avatar-swap-library-costume-feasibility.md` | 3 | 表格里那格箭头（`Placeholder` → `Vrm {...}`）应是 `⇒` | 恢复为 `⇒`（32363 → 32357 B） |
| `benchmark/reports-neuron-android/20261207T184500/neuron-android-report.json` | 7 | 模型回答里的「17 + 25 **等**于几？」 | 恢复为「等」（116777 → 116765 B） |

⇒ ⇒ 这两处修掉，替换字符闸在 master 面**零新增**（§5）⇒ ⇒ 原字节逐字留在保全分支。

## 5. 闸读数（master 面，`032a0674`）

| 闸 | 退出码 | 读数 |
|---|---|---|
| `check-replacement-chars` | 1 | 检出 **37 处／89 个** ｜ 基线登记 34 处 ｜ **未登记 3 处**（`AGENTS.md` ×2 ＋ `shadow-desktop/src-tauri/src/lan_shared/client.rs`）｜ **改前**（`01f219ed`）是 38 处／92 个／未登记 **4** 处 ⇒ ⇒ **本笔零新增**（少的那 1 处是上游返工把交付报告里 3 个 U+FFFD 修掉了） |
| `check-l10n-generated-sync` | 0 | 移动端 l10n 词表 ⇄ 生成物 **五条判据全绿** |
| `check-i18n-key-completeness` | 0 | 被引用键 **1354** ｜ 词表 zh **1880**／en **1880** ｜ 问题 **0** |
| `check-ledger-codepoints` | 0 | 三个面各 **1177 条条目**、零违规（48 条基线撞号 ＋ 234 处歧义引用 ＝ 基线豁免的 R1 那笔债） |
| `check-ledger-readability` | 0 | 三个面各 **6/6** 条判据 |
| `check-desktop-overlay-surface` | 0 | 扫描 462 个文件 ｜ 12 族判据全过 ｜ **28/28** 变异用例被抓住（新增的 StartupScreen 退场层登记在白名单里） |
| `check-state-surface` | 1 | **2 条 R6**（`.scratch/ledger_entry_3c37.md` ＋ `.scratch/merge-companion-20261217/backup/shadow-mobile/AGENTS.md`）⇒ ⇒ 都指向**别的会话**留在 `.scratch/` 下的草稿 ⇒ ⇒ **既存债，本笔零新增** |
| `check-gate-discipline` | 1 | **138** 道闸 ｜ 已接进 CI **132** ｜ **60 条违规**（另有存量债 1 条）｜ 逐条点名都在**别的闸**上（baseline-parity 族／`device-embedding`／`device-rerank`／`memory-reset-surface`／`neuron-accel-chain`／`state-surface` …）⇒ ⇒ 本刀**未增删任何闸** ⇒ ⇒ 零新增 |
| `check-ledger-codepoint-take --verify U+3C28` | — | **已被占用**（桌面端账本 工作树面／索引面／提交树面各 4／6）⇒ ⇒ 那条台账已随在飞面进 master，取号自洽 |

## 6. 编译级与判据级

| 级 | 读数 |
|---|---|
| 桌面端编译 | `pnpm exec tsc --noEmit` ⇒ ⇒ **EXIT=0** |
| 移动端编译 | `flutter analyze --no-pub`（本刀动过的 5 个文件）⇒ ⇒ **No issues found!**（EXIT=0）｜⚠️ 全仓 analyze 未跑 |
| 移动端全量判据 | `flutter test --no-pub` ⇒ ⇒ **2102 过／17 跳／0 红**（`All tests passed!`，EXIT=0）｜⚠️ 移动端 CI 仍不编 APK |
| 桌面端全量判据 | `pnpm exec vitest run` ⇒ ⇒ **2216 过／19 红／40 跳**（278 个文件，126.7 s）｜4 个红文件：`lanDiscoveryRemoved`（1）／`settings-persistence`（14）／`ConversationPageTokenStats`（1）／`ConversationPageAgui`（3）—— **全在基线名单内**（基线是 5 文件 20 红）⇒ ⇒ **零新增红** |
| 桌面端被触碰的三份判据 | `StartupScreen.test.tsx` ＋ `AppInitializer.test.tsx` ＋ `bootTheme.test.ts` ⇒ ⇒ **33/33 绿**（改前 32 过 1 红，§4.2） |
| 移动端被触碰的四份判据 | `startup_face_test` ／ `brain_startup_gate_test` ／ `in_app_camera_overlay_test` ／ `chat_screen_test` ⇒ ⇒ **全绿**（EXIT=0） |
| 真机级 | **未测** —— 启动画面那一族没有真机读数（它自带的那份台账也写着真机原生窗口级未测到） |
| CI 级 | **未跑** —— 推上远端后这一轮 Actions 没在本机验证（见 §9） |

## 7. 远端读回（两条独立路径）

通道：代理 `127.0.0.1:7897` **在监听**（`Get-NetTCPConnection` 实读）；本仓 `http.https://github.com.proxy` 为空（沿用仓里既有那一条，**原样保留**）⇒ ⇒ 实走**直连**，`git ls-remote` 约 2 s 通；`git push --no-follow-tags` 退出码 **0**。

推送结果：`84937f62..032a0674  master -> master`（**快进**，不需要 force）。

| 路径 | sha | tree |
|---|---|---|
| 路径一：`git ls-remote origin refs/heads/master` ＋ 本地 `git fetch` 后读 `origin/master` | `032a0674bec41ab4ea49eceb73f6ac41e6fca51f` | `a43e57029cca1b89208894858b47e147bd2eb741` |
| 路径二：**全新裸仓浅取**（`git init --bare` ＋ `fetch --depth=1`，不借本地任何 ref） | `032a0674bec41ab4ea49eceb73f6ac41e6fca51f` | `a43e57029cca1b89208894858b47e147bd2eb741` |
| 本地 master | `032a0674bec41ab4ea49eceb73f6ac41e6fca51f` | `a43e57029cca1b89208894858b47e147bd2eb741` |

⇒ ⇒ **sha 与 tree 三处逐字一致**。

## 8. 家族各仓默认分支对齐读数（逐条实读）

| 仓 | 本地默认分支 | 本地 sha | 远端默认分支 | 远端 sha | 判定 |
|---|---|---|---|---|---|
| shadow | master | db73d987 → 推后 `032a0674` | master | 84937f62 → 推后 `032a0674` | **本刀推后逐字一致** |
| neuron | main | 63a2553d9b2255b88e25e90b05dbe55286b11614 | main | 63a2553d9b2255b88e25e90b05dbe55286b11614 | 逐字一致 |
| mirage | master | f48f50c521a468c23227c0c5ffe3f2e0bed5af92 | master | f48f50c521a468c23227c0c5ffe3f2e0bed5af92 | 逐字一致 |
| encephalon | master | 618ed8d4631e2c0040f0dab60c1f2d62517b081f | master | 618ed8d4631e2c0040f0dab60c1f2d62517b081f | 逐字一致 |
| synapse | master | 7827cff2aba8c56919b2751ed5e414dc0f3c692d | master | 7827cff2aba8c56919b2751ed5e414dc0f3c692d | 逐字一致 |
| agent-memory-benchmark | main | 3fb68f87 → **快进后 5a6d0f0a18f8146ad5c0ee8ed9a841915411a852** | main | 5a6d0f0a18f8146ad5c0ee8ed9a841915411a852 | **本地落后 4 提交 → 已快进对齐**（只进 iBLOC 的 origin，不回推 upstream） |
| amygdala | master | 9fb3cce7c3e2c7780d5434f93b692712bdc2d677 | master | 9fb3cce7c3e2c7780d5434f93b692712bdc2d677 | 逐字一致 |
| diencephalon | master | 3068c11122c028ff2c33e3f0c08aacd26c20a993 | master | 3068c11122c028ff2c33e3f0c08aacd26c20a993 | 逐字一致 |
| hengjian | master | 60bbdfedb54e2b4205030d38523d1e292a40c186 | master | 60bbdfedb54e2b4205030d38523d1e292a40c186 | 逐字一致 |
| hippocampus | master | ae96a7808c489cacf0e03c643c41e4a0edee6f52 | master | ae96a7808c489cacf0e03c643c41e4a0edee6f52 | 逐字一致 |
| hippo-base | （detached `5e8b1e76`） | master ref ＝ ae96a780 | master（= hippocampus） | ae96a7808c489cacf0e03c643c41e4a0edee6f52 | 隔离副本，**无自己的默认分支**；它那份 master ref 与 hippocampus 一致 |
| hippo-iso | （detached `5e8b1e76`） | master ref ＝ ae96a780 | master（= hippocampus） | ae96a7808c489cacf0e03c643c41e4a0edee6f52 | 同上 |
| ibloc-hr-agent | master | 5ea5373e1cad91bf6ecab21790b7184d89646311 | master | 5ea5373e1cad91bf6ecab21790b7184d89646311 | 逐字一致 |
| ibloc-hr-tools | master | 9f72701069502a5dc9eaffba996b47b52cccb5b3 | master | 9f72701069502a5dc9eaffba996b47b52cccb5b3 | 逐字一致（origin 在 gitee） |
| lance-graph | main | 9061c70699d4cde48c6ba2df0ea78d54b09f60ed | main | 9061c70699d4cde48c6ba2df0ea78d54b09f60ed | 逐字一致 |
| mcp-wasm | main | 2b9bcc703b89bec58fa8d8df51df3442eb4415fa | main | 2b9bcc703b89bec58fa8d8df51df3442eb4415fa | 逐字一致 |
| occipital | master | 1136933bef40afafc606e16752a1812a386cf4e5 | master | 1136933bef40afafc606e16752a1812a386cf4e5 | 逐字一致 |
| parietal | master | 585d52a223a169adf77cba037c692b52d05a5d4b | master | 585d52a223a169adf77cba037c692b52d05a5d4b | 逐字一致 |
| prefrontal | main | 81f1aa2659f2579694d47e07196f0199f78ea418 | main | 81f1aa2659f2579694d47e07196f0199f78ea418 | 逐字一致 |
| resonance | master | 760d326d9431fd749e3e735a7b79e6c66b56f9a0 | master | 760d326d9431fd749e3e735a7b79e6c66b56f9a0 | 逐字一致 |
| temporal | master | 2f57839a79ba6f5944d3b6d7a6422acda681c91d | master | 2f57839a79ba6f5944d3b6d7a6422acda681c91d | 逐字一致 |
| ziti-rust | master | 4106485a2af5beea15f59f50b26dc4104a5fa22a | master | 4106485a2af5beea15f59f50b26dc4104a5fa22a | 逐字一致 |

另有三处**不是独立默认分支**、本刀一律没碰：`synapse-wip`（detached `345ba351`，本地 master ref ＝ 远端 master）、`bench-tools`（**不是 git 仓**）、以及 49 棵工作树（`git worktree list`）—— 它们是别的会话在跑的活面。

## 9. 仍然欠着的（如实记账）

1. **真 CI 未跑** —— 这一刀推上远端后，Actions 那一轮没在本机验证过 ⇒ ⇒ 「CI 绿」这一格是空的；
2. **真机级读数全空** —— 启动画面那一族（桌面 ＋ 移动端）没有真机读数，它自带的那份台账也写着真机原生窗口级未测到；
3. **三个产物仍以未跟踪状态留在主检出**（`.scratch_probe.txt`／`WIP_MSG.txt`／`abi_min_host.obj`）—— 没删、逐字在保全分支第二笔；
4. **移动端 CI 仍不编 APK**（存量欠账）；
5. **两条既存红**：`check-state-surface`（别的会话 `.scratch/` 草稿）与闸纪律 60 条 —— 都不是本刀引入；
6. **`hippo-base`／`hippo-iso`／`synapse-wip` 是 detached 隔离副本** —— 它们各自的默认分支与远端一致，但没有「切回默认分支」这回事，故未动；
7. **本刀没有写台账条目** —— 这是仓内对齐操作，不是产品一刀 ⇒ ⇒ 没有占新圈码（`U+3C28`／`U+3B8F` 是随在飞面带进来的既有条目，取号自洽，见 §5）。
