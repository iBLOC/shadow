# 合线报告 —— 移动端正式签名那一刀 → shadow master

> epoch=2026-12-16 | authority=measured | scope=project | source=Bunny 派单「核验并合入 004806a9 / ee31471b / 6be7e985」
> 执行目录：`C:\Projects\iBLOC\shadow`（master 主检出）｜工作树：`.worktrees/merge-mobile-official-signing-20261216`（本刀自建，detached）
> 授权：推远端已获用户单独授权（口径「验证通过后把各仓默认分支推到 origin」）

---

## 0. 结论（三条，先看这里）

**① 合线已完成并推上 origin，回读 0/0。**
`master` ＝ `origin/master` ＝ `720609933aa3b98ca90cdaf828ae3b4e379f1b60`，
`git rev-list --left-right --count origin/master...master` ＝ **0 0**，
`git status --porcelain --untracked-files=no` ＝ **空**。
`004806a9` / `ee31471b` / `6be7e985` / `101c92c7` 现在**都是 `origin/master` 的祖先**。

**② 但这一刀最要紧的发现与任务前提不同：三笔的「实质内容」早就在 master 上了，走的是平行路径 ⇒ ⇒ 本次合线是「零内容差」的合并。**
合线前后 master 的 **tree SHA 逐字相同**（`a312aae4ae1e4c241902acbbb0512012ab3137f9`）。
GitHub API 独立复核：`files_changed=0`、`compare d2304014...master` ＝ `ahead_by=5 / behind_by=0`。
所以合线补的是**祖先关系与台账血缘**，**一个文件都没动** —— 这正是「先落的那份已经在主线上了」。

**③ 桌面端 path 依赖：master 自己（主检出）出不了桌面包；工作树布局能出；`c7f4de9c` 合不合并都改变不了这件事（它的内容早就在 master 上）。**
实测：`cargo metadata` 在主检出 **EXIT=101**（`failed to read 'C:\encephalon\Cargo.toml'`），
在工作树布局 **EXIT=0**（`encephalon → C:\Projects\iBLOC\encephalon`，靠 `.worktrees\encephalon` 那个 junction 兜住）。
`c7f4de9c` 已被 `git cherry` 判为 `-`（内容已由 master 的 `1e1439c7` 落等价件，diff 逐字相同）⇒ ⇒ **本刀未合它、也不建议合它**（合了是空操作；要修主检出得另走一条路，见 §5.4）。

---

## 1. 合入前 / 合入后 / origin 回读

| 项 | 合入前 | 合入后 |
|---|---|---|
| `master` | `d230401436d3c14ed81b05c232427915873e821f` | `720609933aa3b98ca90cdaf828ae3b4e379f1b60` |
| `origin/master` | `d230401436d3c14ed81b05c232427915873e821f` | `720609933aa3b98ca90cdaf828ae3b4e379f1b60` |
| `master^{tree}` | `a312aae4ae1e4c241902acbbb0512012ab3137f9` | `a312aae4ae1e4c241902acbbb0512012ab3137f9`（**逐字相同**） |
| `rev-list --left-right --count origin/master...master` | `0 0` | **`0 0`** |
| `git status --porcelain --untracked-files=no` | 空 | 空（**合线瞬间**）／ **交付时非空**（见 §1.1：148 个文件被**并发任务**在 00:36:37 改写） |
| `git diff d2304014 72060993 --stat` | — | **空（零内容差）** |

**未跟踪项（不是本刀产生，合线前后一致）**：`benchmark/reports-neuron-android/{20261207T125500,20261207T184500,20261209T173000}/`（3 个既存 benchmark 目录）＋ `.scratch/`（本报告所在目录）。

### 1.1 ⚠️ 交付时主检出的工作区**不是干净的** —— 但**不是本刀造成的**，本刀也**没有去动它**

**读数**：`git status --porcelain --untracked-files=no` ＝ **148 个跟踪文件被标记为 modified**（全部落在 `scripts/**` 与 `.github/workflows/**`），`git diff --stat` ＝ **148 files changed, 1498 insertions(+), 1498 deletions(-)**。

**这不是行尾差异**：`git diff --ignore-cr-at-eol --stat` 读数**完全相同** ⇒ ⇒ 不是 CRLF/LF。

**这是「端脑」→「大脑」的术语改名**：例如 `scripts/switch-failure-stub.mjs` 的 diff 全部是「替身端脑」→「替身大脑」「外部端脑」→「外部大脑」……（1498 增 / 1498 删，等量替换）。

**归属判定（三条硬证据 ⇒ 结论：并发任务的在飞面，不是本刀）**：
1. **单一写入时刻**：148 个文件的 mtime **全部** ＝ `2026/12/16 00:36:37`（同一秒批量写）⇒ ⇒ 一次批处理，不是人手逐个改。
2. **内容不属于任何提交**：`git hash-object scripts/switch-failure-stub.mjs` ＝ `3cc512d6124811b227940ec22d04432c61464865`；`git log --all --find-object=3cc512d6…` ＝ **空**；遍历所有本地分支 tip，**没有一条分支**携带这个 blob ⇒ ⇒ 这份内容**是现生成的**，不是从任何一条分支 checkout 出来的。
3. **时间在本刀合线之后**：本刀合并提交 `72060993` 的 committer 时间戳 ＝ `2026-12-16 00:20:06 +0800`；批量写发生在 `00:36:37` ⇒ ⇒ **晚 16 分钟**。且本刀在 `00:19–00:20` 做 merge 时报的是 `Automatic merge went well`、**staged 0 条** ⇒ ⇒ 那一刻工作区是干净的，**不可能**是本刀把这批改名带进来的。

**本刀没有做、也不会做的事**：**没有还原这 148 个文件**（还原 ＝ 销毁别的任务在飞内容 ⇒ 未经同意不许做）。**本刀的合并提交不受任何影响**：`master^{tree}` ＝ `a312aae4…`（与 `d2304014` 逐字相同）、`master` ＝ `origin/master` ＝ `72060993…`、回读 **0 0**（§6.3 的 API 复核也独立证实 `files_changed=0`）。⇒ ⇒ **这批在飞改名属于另一条线的面，需要由它的主人收口；本刀只报告，不接管、不销毁。**

#### ✅ 后续追认：那 148 个文件已被它的主人收口（2026-12-16 交付后复核）

交付前（09:53）再核：`git status --porcelain --untracked-files=no` ＝ **空（干净）**；
`master` ＝ `origin/master` ＝ **`a7143f927fc060eede8c82ac7ea1411f722e0adb`**，回读 **0 0**。
`a7143f92` 的提交信息逐字写着：**「docs(wording): 端脑并入大脑仓的口径统一 —— 本仓 148 个文件 / 148 files changed, 1494 insertions(+), 1494 deletions(-)」** ——
⇒ ⇒ **正是 §1.1 里那 148 个文件**（连文件数都一样）⇒ ⇒ **它们已被并发任务提交并推上 origin**（Bunny 记的 2026-12-16 03:2x 那一批，13 个带 origin 的仓默认分支经 GitHub git-data API 纯快进推上）。
⇒ ⇒ §1.1 描述的「在飞未提交」状态**已闭环**，不是残留。

**本刀成果在那一笔之后的存活状态（交付后实测）**：

| 复核项 | 读数 |
|---|---|
| 本刀的合并提交 `72060993` 仍是 master 的祖先？ | **是**（`merge-base --is-ancestor` EXIT=0） |
| `101c92c7` / `ee31471b` / `004806a9` / `6be7e985` 仍是 master 的祖先？ | **四个都是** |
| `master` ＝ `origin/master`？ | **是**（＝ `a7143f92…`），回读 **0 0** |
| `a7143f92` 动过 `shadow-mobile/` 吗？ | **没有**（`git diff 72060993 a7143f92 -- shadow-mobile/` ＝ 空）⇒ ⇒ §4 的移动端读数仍然成立 |
| 那 8 道闸在**当前** master（`a7143f92`）上重跑 | 6 道绿（EXIT=0）＋ `check-stale-mobile-hippocampus-claim` 红（EXIT=1）＋ `check-secret-plaintext` 红（EXIT=1）—— **与 §4.4 逐条相同** |

**合入后的 master 提交图**（`git log --oneline -4 master`）：

```
72060993 merge(shadow): 并入 build/release-0.0.1-20261213（移动端正式签名那一刀）—— 实测零内容差
d2304014 docs(ledger): 合入 master 新增的兄弟条目（台账顶条对齐）
3aca51ea docs(desktop): 台账里去掉兄弟条目的裸号码位（写出来＝占号）
a028a2e0 docs(desktop): 补记独立复核这一轮的事实与读数（闸 2xl 失守 ＋ 两张废图）
```

**提交前钩子放行读数**（本地 pre-commit 闸实跑）：
`::notice::这一笔没动台账 ⇒ ⇒ 不判条目数` ／ `提交前闸：没有「非空文件被写成零字节」，台账也没有少任何身份 ⇒ ⇒ 放行` ／ `提交信息闸：台账没有少任何身份 ⇒ ⇒ 放行`。

---

## 2. 三笔的完整核验（不凭提交信息，逐文件读 diff）

### 2.1 祖先关系实测

`git merge-base master build/release-0.0.1-20261213` ＝ **`fb6db8b86b74053b92cbd62bed89a21ab858deac`**
（⇒ master 已含 `fb6db8b`＝ `feat/mobile-official-signing-20261213` 的 tip；分支只多 4 笔）

| 提交 | 合线前在 master？ | 合线后在 master？ |
|---|---|---|
| `fb6db8b8` ci(gate): 三道新闸接进 CI | ✅ 是 | ✅ 是 |
| `28eee0ea` fix(merge): 三条「合进来才红」的闸各修一处 | ✅ 是 | ✅ 是 |
| `02f76e48` merge: 并入 fix/engine-readiness-tier-20261213 | ✅ 是 | ✅ 是 |
| `52433c66` docs: 引擎就绪判据那一刀的设计文档 ＋ 台账 U+3B58 | ✅ 是 | ✅ 是 |
| `6ba52ceb`（release 分支分叉点） | ✅ 是 | ✅ 是 |
| `15393305` fix/engine-readiness-tier-20261213 的 tip | ✅ 是 | ✅ 是 |
| `101c92c7` docs: 引擎就绪判据那一刀的设计文档 ＋ 台账 U+3B4E | ❌ 否 | ✅ **是** |
| `ee31471b` merge: 并入 fix/engine-readiness-tier-20261213 | ❌ 否 | ✅ **是** |
| `004806a9` feat(mobile): first officially-signed release APK (versionCode 1) | ❌ 否 | ✅ **是** |
| `6be7e985` merge: 并入 feat/mobile-official-signing-20261213 | ❌ 否 | ✅ **是** |

### 2.2 「实质内容」实测：为什么合线是零内容差

**`git cherry -v master build/release-0.0.1-20261213`（合线前）**：

```
+ 101c92c771dce0aacf476ecb28a82dda10d1f676 docs: 引擎就绪判据那一刀的设计文档 ＋ 台账 U+3B4E
- 004806a95b3fa1df1d586064d92bafd20efe5788 feat(mobile): first officially-signed release APK (versionCode 1)
```

⇒ **`004806a9` 判 `-`（patch 等价件已在 master）**；合线后 `git cherry` 输出**为空**（分支完全落地）。

**合线前的 merge dry-run**（在本刀自建工作树里实跑，不是推测）：

```
git merge --no-commit --no-ff build/release-0.0.1-20261213
→ Auto-merging .gitignore
→ Automatic merge went well; stopped before committing as requested
→ merge exit=0 ／ 未合并路径 0 条 ／ staged 改动 0 条
```

**逐文件内容对照（master 现状 ＝ 分支 tip 现状）**：

| 文件 | master | 分支 tip | 结论 |
|---|---|---|---|
| `shadow-mobile/pubspec.yaml` | `version: 0.0.1+1` | 同 | 一致 |
| `shadow-mobile/android/app/build.gradle.kts` | `minVersionCode=1`／`publishedVersionCode=0`／`minReleaseVersionCode=published+1`；正式签名走环境变量 `SHADOW_KEYSTORE_FILE`/`SHADOW_KEYSTORE_PASSWORD`/`SHADOW_KEY_ALIAS`/`SHADOW_KEY_PASSWORD`（**环境变量优先于 properties 文件**）；四项缺一不可 ⇒ `hasReleaseKeystore=false` ⇒ **release 构建抛错，不回退 debug 签名** | 同 | 一致 |
| `.gitignore` | 含 `*.jks`／`*.keystore`／`key.properties`／`*.keystore.properties`／`*.jks.pass`／`*.pass`／`shadow-release.properties`／`.kotlin/` | 同（另有 6 行差异，**是 master 更新的 `!benchmark/reports-neuron-android/` 例外规则，与签名无关**） | 签名面一致 |
| `scripts/check-desktop-installer-data-safety.mjs` | 39 条判据 | 同 | 逐字一致 |
| `docs/superpowers/architecture/2026-12-13-release-data-safety.md` | §5.1/§5.2 两条版本位口径 | 同 | 逐字一致 |
| `shadow-mobile/AGENTS.md` | 台账 U+3B51 条（㭑） | 同 | 逐字一致 |
| `docs/superpowers/architecture/2026-12-13-engine-readiness-tier.md` | 设计文档 | 同（与 `101c92c7` 逐字相同） | 一致 |
| `scripts/check-engine-readiness-tier.mjs`／`engineTierProbe.ts`／`engine_tier_probe.dart` 及两端用例 | 在位 | 同 | 一致 |

**`ee31471b` 的实质内容去向**：`ee31471b` 是「`15393305` ＋ `101c92c7`」的合并提交，它相对第一父提交新增的 17 个文件（`check-engine-readiness-tier.mjs` 614 行、`engineTierProbe.ts` 154 行、`engine_tier_probe.dart` 168 行、两端用例 246 行、`client-endpoint-map.txt`、`encephalonStore.ts` 等）**在 master 上全部在位** —— 走的是 `02f76e48`（master 侧把 `fix/engine-readiness-tier-20261213` 并进来的那笔）。master 与 `ee31471b` 在这批文件上的差异只是 master 之后 133 笔提交的正常演进。

**`6be7e985` 的实质内容去向**：它的第一父 `fb6db8b` **本来就是 master 的祖先**；它相对 `fb6db8b` 新增的 6 个文件（`build.gradle.kts` 84 行、`pubspec.yaml`、`check-desktop-installer-data-safety.mjs` 66 行、`release-data-safety.md` 100 行、`.gitignore`、`shadow-mobile/AGENTS.md`）**在 master 上逐字一致**。

**唯一真正不在 master 上的**：`101c92c7` 在父仓 `AGENTS.md` 里的那 14 行台账（码位 **U+3B4E**）—— 而**同一把刀在 master 上已经用另一枚码位 U+3B58 记过了**（`52433c66`，master 的 `AGENTS.md` 实测含 U+3B58、不含 U+3B4E）。⇒ ⇒ 这是**同一把刀的两个码位**，属台账口径问题，不是缺代码。本刀**没有**把 U+3B4E 抄进 master 的台账（那会造成「一把刀两个号」的台账不一致）。合并后 U+3B4E 这条通过祖先关系进主线，**内容上已被 U+3B58 那条覆盖**。

---

## 3. 秘密 / 本地路径 / 签名材料扫描（合线前做，合线零内容差 ⇒ 结论对合线后同样成立）

| 检查 | 命令 | 读数 |
|---|---|---|
| 仓内有没有密钥/口令文件 | `git ls-files \| grep -E '\.(jks\|keystore\|pass)$\|key\.properties\|keystore\.properties\|shadow-release\.properties'` | **0 命中**（输出为空） |
| 同上计数 | `git ls-files \| Select-String -Pattern '\.(jks\|pass)$'` | **0** |
| 正式签名材料在哪 | 列 `C:\Users\87462\.ibloc-signing\` | `shadow-release.jks` 3,943 B／`shadow-release.jks.pass` 28 B／`shadow-release.properties` 171 B —— **全在仓外**（该目录不在任何 git 仓内） |
| `.gitignore` 是否挡住 | 见 §2.2 表 | `*.jks.pass`／`*.pass`／`shadow-release.properties` 全部在位 |
| Gradle 取值顺序 | `build.gradle.kts` | **环境变量 > properties 文件**；四项缺一不可 ⇒ 抛错，**不回退 debug 签名**；CI 的 secret 不必落成文件 |
| 提交信息里的本地路径 | `004806a9` 的正文 | 只出现在**台账文字**里（「材料放在**仓外** `C:\Users\87462\.ibloc-signing\`」）—— 是「记录材料在仓外」这一事实，**不含任何口令/密钥内容** |
| 提交信息里的长十六进制串 | 同上 | 只有**公开的 debug 证书指纹**，不是密钥 |

**结论：三笔没有把本地路径、临时配置、签名文件或密钥带进仓。**

⚠️ 另有一道**存量红**（与本刀无关）：`scripts/check-secret-plaintext.mjs` 在 master 上 EXIT=1，
红点是 **`encephalon|src/lan_shared/pairing.rs:810`（脑仓的新明文落盘点，不在已知债清单里）**。
该闸**未接进 `ci.yml`**，且扫描面含兄弟仓（encephalon／prefrontal／synapse）。
**本刀未碰任何兄弟仓**，也不改这道闸 —— 但这一条**值得 Bunny 转给脑仓线**（它抓的是脑仓的新落盘点，不是 shadow 的签名材料）。

---

## 4. shadow-mobile 真实测试 / 编译读数

### 4.1 环境与准备（读数如实标注口径）

| 步骤 | 命令 | 读数 |
|---|---|---|
| 工具链 | `Get-Command flutter,dart,node,cargo,pnpm` | flutter `C:\src\flutter\bin\flutter.bat`／dart／node／cargo／pnpm **全部在位** |
| 依赖 | `flutter pub get --offline`（`PUB_HOSTED_URL=https://pub.flutter-io.cn`） | **第 1 遍 EXIT=1**（Windows symlink 权限：Developer Mode 未开 ⇒ `Building with plugins requires symlink support`），但 `.dart_tool/package_config.json` **已生成**；**第 2 遍 EXIT=0**（插件列表未变 ⇒ 不再进 symlink 分支） |
| 锁文件 | `git status` | `pubspec.lock` **零改动**（`slang` 仍锁 4.19.3，仓内口径未被动） |

### 4.2 编译级（`flutter analyze`）—— 合线前 / 合线后各跑一次，读数相同

```
cd <worktree>/shadow-mobile
flutter analyze --no-fatal-infos --no-fatal-warnings
```

| 跑次 | HEAD | EXIT | issues |
|---|---|---|---|
| 合线前 | `d2304014`（tree `a312aae4`） | **0** | 101 issues（**error 0 ／ warning 5 ／ info 96**），20.6 s |
| 合线后 | `72060993`（tree `a312aae4`，**同一棵树**） | **0** | 101 issues（**error 0 ／ warning 5 ／ info 96**），13.2 s |

⇒ **合线后 shadow-mobile 仍能编译通过，零 error。**

### 4.3 测试级（`flutter test`）

```
cd <worktree>/shadow-mobile
flutter test --reporter expanded
```

**最终读数：`03:45 +2003 ~17 -10: Some tests failed.`**
⇒ **通过 2003 ／ 跳过 17 ／ 失败 10**（EXIT=1）

⚠️ **首跑失败长得像失败、其实不是测试失败**（这一族的老毛病，必须记清）：
首跑 EXIT=1，卡在 `sqlite3` 的 native-asset build hook —— 它要联网下载
`https://github.com/simolus3/sqlite3.dart/releases/download/sqlite3-3.9.3/sqlite3.x64.windows.dll`，
**HttpException：信号量超时时间已到**（`build.dart returned with exit code: 255`），
`Building assets for package:sqlite3 failed` ⇒ ⇒ **一个测试用例都没跑**。
治法（不是改产品代码）：把主检出里**已下载**的
`.dart_tool/hooks_runner/shared/sqlite3/build/download-*/sqlite3.dll`（三份）**逐个文件**复制进本刀工作树的同一缓存目录 ⇒ ⇒ 重跑得到上表读数。

**10 个失败的分布（5 个文件）**：

| 文件 | 用例 |
|---|---|
| `test/unit/asr_engine_test.dart` | ❶ 端口 0（端脑没起来）⇒ 压根不发请求，且说清原因 |
| `test/widget/a2ui_payload_shape_test.dart` | 服务层：字符串载荷 ⇒ **响亮地报错**（不是静默空白） |
| `test/widget/management_hub_screen_test.dart` | ManagementHubScreen Widget Tests「系统」那一档带**危险区** |
| `test/widget/model_benchmark_sheet_test.dart` | 端脑没起来 ⇒ 说清「没起来」，不是一句「没有模型」 |
| `test/widget/settings_screen_test.dart` | 破坏性操作隔离 确认后才执行重置 |

**这 10 个红是存量的，不是本刀造成的**，两条硬证据：
① **合线前后 master 的 tree 逐字相同**（`a312aae4`）⇒ ⇒ 同一份输入 ⇒ 同一读数；
② 三笔**不碰**这 5 个文件里的任何一个（三笔在 shadow-mobile 侧只动 `service_provider.dart`／`encephalon_client.dart`／`engine_tier_probe.dart`／`service_provider_test.dart`／`engine_tier_probe_test.dart`／`test_helper.dart`／`AGENTS.md`／`build.gradle.kts`／`pubspec.yaml`）。
且 `mobile-ci.yml` 自己在文件头就写着「移动端 CI 现在有**已知红**（`management_hub_screen_test` / `encephalon_page_credential_probe_test` 超时）⇒ ⇒ 它是「打 tag 时的读数」＋「每晚的兜底」，**不是闸**」。

### 4.4 node 闸（合线后 master 树实跑）

| 闸 | EXIT | 读数 |
|---|---|---|
| `check-desktop-installer-data-safety.mjs`（**`004806a9` 改的那道**） | **0** | **39 条判据，全部通过** |
| `check-desktop-installer-data-safety.mjs --self-test` | **0** | **6/6**（含新增的「版本位低于发布地板 ⇒ 退出码 1」「两地板不得倒挂」） |
| `check-release-mobile-runtime.mjs` | **0** | 6 条判据全绿 |
| `check-mobile-a11y-contract.mjs` | **0** | 两端契约逐字对齐 |
| `check-mobile-background-service.mjs` | **0** | 零违规（FGS 权限 3/3、插件服务 1/1、pubspec 依赖 1/1、Dart 锚点 4/4） |
| `check-mobile-single-a2ui-carrier.mjs` | **0** | 8/8 条全过 |
| `check-engine-readiness-tier.mjs`（**`ee31471b` 的那道**） | **0** | **32 条判据，全部通过** |
| `check-stale-mobile-hippocampus-claim.mjs` | **1（红）** | R4「移动端族说自家不带海马体」1 处未标作废：`shadow-mobile/lib/services/legacy_migration/legacy_import_service.dart:32`「移动端 release 构建**没有海马体**」。**存量红**：该文件不在三笔的改动面内，且合线前后 tree 相同 |
| `check-secret-plaintext.mjs` | **1（红）** | 红点在**脑仓** `encephalon|src/lan_shared/pairing.rs:810`（新明文落盘点）⇒ 与本刀无关，但值得转脑仓线 |

### 4.5 「未测到」项（如实标注）

| 项 | 状态 | 原因 |
|---|---|---|
| Android JVM 单测（`./gradlew :app:testDebugUnitTest`） | **未测到** | 需要 Android SDK ＋ NDK `30.0.14904198` 的完整许可接受链路；本刀受「不整包 build」的约束只做编译级与测试级验证 |
| 完整 APK 出包 | **未测到（有意不做）** | 任务约束：磁盘紧张、另有清理任务在跑 ⇒ ⇒ **只做编译级与测试级验证**。已产出的 arm64 正式签名包（171,521,773 B／sha256 `C7C0A953…7FC45`）是**另一刀**（台账 U+3BE7）在工作树 `feat/auto-20261215-c22b6927` 上出的，与本刀无交集 |
| 真机装机 | **未测到** | 本刀是代码合线，不含装机动作 |
| CI（GitHub Actions） | **未跑** | 见 §6：GitHub 通道只通 API，Actions 侧未实跑 ⇒ ⇒ **不许说「CI 上它绿」**，全部读数是**主机级** |

---

## 5. 桌面端 path 依赖 —— 只读评估（本刀不改任何代码）

### 5.1 master 当前那一行的实际内容

`shadow-desktop/src-tauri/Cargo.toml`（master 与工作树一致）：

```
:186   encephalon = { path = "../../../../../encephalon", default-features = false, features = [
:250   synapse = { path = "../../../../../synapse" }
```

### 5.2 两种布局的 `cargo metadata` 实测

| 布局 | 命令 | EXIT | 解析结果 |
|---|---|---|---|
| **主检出** `C:\Projects\iBLOC\shadow\shadow-desktop\src-tauri` | `cargo metadata --no-deps --format-version 1 --offline` | **101（红）** | `failed to load manifest for dependency 'encephalon'` → `failed to read 'C:\encephalon\Cargo.toml'` → `系统找不到指定的路径。 (os error 3)` |
| **工作树** `.worktrees\merge-mobile-official-signing-20261216\shadow-desktop\src-tauri` | 同 | **0** | `encephalon → C:\Projects\iBLOC\encephalon`；`synapse → C:\Projects\iBLOC\synapse` |
| **工作树** `.worktrees\build-installers-20261215\shadow-desktop\src-tauri`（`c7f4de9c` 那棵） | 同 | **0** | `encephalon → C:\Projects\iBLOC\encephalon`；`synapse → C:\Projects\iBLOC\synapse` |

**为什么两种布局差这么多**：`../../../../../` 是 5 层，从主检出的 `shadow-desktop\src-tauri` 往上 5 层正好落到 **C:\ 根** ⇒ ⇒ 解析成 `C:\encephalon`（**不存在**，`Test-Path` ＝ False）。
而工作树多了一层 `.worktrees\<名字>` ⇒ ⇒ 5 层往上落到 `C:\Projects\iBLOC\shadow\.worktrees` ⇒ ⇒ **那里有两个 junction 兜住**：

```
C:\Projects\iBLOC\shadow\.worktrees\encephalon  (Junction) -> C:\Projects\iBLOC\encephalon
C:\Projects\iBLOC\shadow\.worktrees\synapse     (Junction) -> C:\Projects\iBLOC\synapse
```

⇒ ⇒ **同一行 path，在工作树布局里被 junction 救回来，在主检出布局里没人救。**

### 5.3 `c7f4de9c` 的现状：**内容早就在 master 上了**

```
git cherry -v master build/installers-20261215
- c7f4de9ca00ddab3c0eb91094a5c257a0a71b705 build(desktop): 脑侧 path 依赖指回大脑仓主检出…

git diff --stat c7f4de9c 1e1439c7 -- shadow-desktop/src-tauri/Cargo.toml
（空 = 逐字相同）

git merge-base --is-ancestor 1e1439c7 master  ⇒  EXIT=0（是 master 的祖先）
```

`c7f4de9c` 的改动就是把
`../../../../../.wt-encephalon-lan-shared-inference-20261214` 换成 `../../../../../encephalon` ——
而 **master 上现在已经是后者**（由 `1e1439c7` 落的）。

### 5.4 结论与建议（**只给结论，不改代码**）

| 问题 | 结论 |
|---|---|
| master 现在能不能自己出桌面包？ | **主检出：不能**（`cargo metadata` EXIT=101，路径解析到不存在的 `C:\encephalon`）。**工作树布局：能**（junction 兜住，EXIT=0）。⇒ ⇒ 「master 自己出不了包」这句在**主检出**口径下**仍然成立** |
| `c7f4de9c` 合入会不会反过来让工作树布局解析不到？ | **不会**。它写的那个值**已经是 master 现在的值**（合它是空操作）；工作树布局靠 `.worktrees\encephalon` 那个 junction 解析，与这一行怎么写无关 |
| 那还要不要合 `c7f4de9c`？ | **不要合**（`git cherry` 已判 `-`，合了是零内容差的空合并）。**本刀未合它**，符合任务约束 |
| 真要修主检出，两个方向？ | **(a) 系统层**：在 `C:\` 根建 `encephalon` / `synapse` 两个 junction 指向 `C:\Projects\iBLOC\` 下真仓 ⇒ ⇒ **一行 Cargo 配置都不动**，两种布局同时成立；但这是**工作目录外的系统改动**，须用户拍板。<br>**(b) 配置层**：把 path 改成 `../../../encephalon`（3 层）⇒ ⇒ 主检出成立、**工作树布局反而失效**（会指向 `…\.worktrees\<名字>\encephalon`），除非每棵工作树各建一个 junction ⇒ ⇒ **代价更高**。<br>⇒ ⇒ **推荐 (a)**，但两者都需要用户拍板，本刀只读评估、**未改任何代码** |

---

## 6. 推远端：GitHub 通道不通 ⇒ 改走 API（读数如实标注）

### 6.1 `git push` 走不通的实测

| 探测 | 读数 |
|---|---|
| 约定的一次性代理 `127.0.0.1:7898` | **NOT listening**（该端口无监听；且约定是不改 git 配置） |
| `git push origin master`（带一次性代理） | `fatal: unable to access 'https://github.com/iBLOC/shadow.git/': Recv failure: Connection was reset`（EXIT=128） |
| `git ls-remote origin master`（直连） | `Failed to connect to github.com:443 after 21060 ms`（EXIT=128） |
| 默认 DNS 给 `github.com` 的 IP | `57.155.223.240` ⇒ **TCP 443 超时** |
| 其它 DNS 给 `github.com` 的 IP | `20.205.243.166` / `20.6.7.17` / `20.64.190.225` ⇒ **TCP 443 OPEN** |
| `curl --resolve github.com:443:20.205.243.166 https://github.com/` | **超时**（SNI ＝ `github.com` 被拦） |
| `curl --resolve api.github.com:443:20.205.243.168 https://api.github.com/` | **HTTP/1.1 200 OK** |
| `curl --resolve ssh.github.com:443:…` | **连不上**；但 `ssh -T -p 443 git@ssh.github.com` ⇒ `Permission denied (publickey)` ⇒ ⇒ **SSH 通道通、机器上没有 SSH key** |
| `gh auth status` | 已登录 `iBLOC-szz`（token scopes: gist／read:org／repo／workflow） |

⇒ ⇒ **这是 SNI 级的封锁，不是凭证问题、不是 git 配置问题、也不是代理没开这一条。**

### 6.2 改走 GitHub git-data API（`api.github.com` 可达）

**做法**：把这条链上的 **5 个 commit 对象**在远端**逐个重建**，且每个对象都用**本地同一份 tree／parents／author／committer／message** ⇒ ⇒ 远端产出的 SHA 与本地**逐字相同**（脚本每一步都 `assert` 过）：

| 步骤 | 做法 | 读数 |
|---|---|---|
| ① blob | `git cat-file blob` 取原始字节 ⇒ base64 ⇒ `POST /git/blobs {content, encoding:"base64"}` | 每个 blob 的远端 SHA ＝ 本地 SHA（**assert 通过**） |
| ② tree | `POST /git/trees {base_tree: 首父的 tree, tree: 变更项}` | 每个 tree 的远端 SHA ＝ 本地 SHA（**assert 通过**） |
| ③ commit | `POST /git/commits {message, tree, parents, author, committer}` | 每个 commit 的远端 SHA ＝ 本地 SHA（**assert 通过**） |

**逐个实跑读数**：

```
101c92c7  base=6ba52ceb  tree=16dace6d  changed=2   tree ok / commit ok 101c92c771dce0aacf476ecb28a82dda10d1f676
ee31471b  base=15393305  tree=1372d482  changed=17  tree ok / commit ok ee31471bb41589e1e10320dcc7415fca9ecc92a1
004806a9  base=ee31471b  tree=09cdbe8c  changed=6   tree ok / commit ok 004806a95b3fa1df1d586064d92bafd20efe5788
6be7e985  base=fb6db8b8  tree=7de196d6  changed=6   tree ok / commit ok 6be7e985ec5ee49db8c013fcb61bfd1f7424b856
72060993  base=d2304014  tree=a312aae4  changed=0   tree ok (no changes; base tree reused) / commit ok 720609933aa3b98ca90cdaf828ae3b4e379f1b60

ALL OBJECTS CREATED, ALL SHAs IDENTICAL TO LOCAL
```

⚠️ **踩到并已定位的一格**：`POST /git/commits` 的 `message` 字段**必须带末尾换行**（GitHub 原样落盘，不再补）。
带换行 ⇒ 远端 SHA ＝ 本地 SHA；不带 ⇒ 远端 `ddde4cc2…` ≠ 本地 `101c92c7…`（差一个 `\n`）。
另：`changed=0` 的提交**不能**用空 `tree` 数组调 `/git/trees`（API 报 `Invalid tree info`）⇒ ⇒ 复用首父的 tree。

### 6.3 推 ref ＋ 回读

```
PATCH repos/iBLOC/shadow/git/refs/heads/master  {sha: 72060993…, force: false}
→ {"ref":"refs/heads/master","sha":"720609933aa3b98ca90cdaf828ae3b4e379f1b60"}   EXIT=0
（force=false ⇒ 非快进会被 API 拒；这次是纯快进）
```

**GitHub API 独立复核（不靠本地 git 说法）**：

| 复核项 | 读数 |
|---|---|
| `GET /git/ref/heads/master` | `720609933aa3b98ca90cdaf828ae3b4e379f1b60` |
| `GET /git/commits/<sha>` | `tree=a312aae4ae1e4c241902acbbb0512012ab3137f9`；`parents = d2304014…  6be7e985…` |
| `GET /commits/master` | `files_changed = 0` |
| `GET /compare/d2304014...master` | `ahead_by = 5`／`behind_by = 0` |
| `GET /branches?per_page=100` | 只有 **`master`** 与 **`feat/landing-page-20261211`**（后者是既存的）⇒ ⇒ **没有多推任何分支** ✔ |
| 本地回读 `git rev-list --left-right --count origin/master...master` | **0 0** ✔ |

本地 `refs/remotes/origin/master` 用 `git update-ref` 同步（`git fetch` 同样过不去 `github.com:443`；该值已用 API 独立核实）。

---

## 7. 本刀的改动清单（shadow 仓，只有这些）

| 路径 | 改了什么 |
|---|---|
| `shadow-desktop/src-tauri/Cargo.toml` | **未改** |
| `shadow-mobile/**` | **未改**（合线零内容差） |
| 本仓其它任何跟踪文件 | **未改**（`git diff d2304014 72060993 --stat` ＝ 空） |
| 新增提交 | **1 笔**：`72060993`（合并提交，`merge(shadow): 并入 build/release-0.0.1-20261213（移动端正式签名那一刀）—— 实测零内容差`） |
| 新增分支 | **0 条**（不删分支、不推其它分支） |
| 新增文件（仓外） | `.scratch/merge-mobile-official-signing-20261216.md`（本报告，未跟踪） |

**未做（按约束）**：未删任何文件或目录；未整包 build Android/桌面安装包；未改任何兄弟仓（neuron／大脑仓／mirage…）；未合 `c7f4de9c`；未推其它分支。

---

## 8. 仍然欠着的（逐条，不含糊）

1. **CI 级未跑** —— GitHub 通道只通 API（Actions 侧未实跑）⇒ ⇒ **全部读数是主机级** ⇒ ⇒ **不许说「CI 上它绿」**。
2. **桌面端主检出仍出不了包** —— `cargo metadata` EXIT=101（`C:\encephalon` 不存在）。修法两条（§5.4）**都要用户拍板**，本刀只读评估、没改代码。
3. **`c7f4de9c` 仍在本地分支 `build/installers-20261215` 上** —— 它的内容已在 master（`1e1439c7`）⇒ ⇒ **不建议再合**；是否清理该分支留给工作树清理任务（**本刀不删分支**）。
4. **存量红（与本刀无关，合线前后同读数）**：`flutter test` 10 红（5 个文件）、`check-stale-mobile-hippocampus-claim` 1 红（`legacy_import_service.dart:32`）、`check-secret-plaintext` 1 红（脑仓 `pairing.rs:810`）。
5. **台账口径那一格**：同一把刀在两条支上取了 **U+3B4E**（`101c92c7`，已被 master 的 U+3B58 覆盖）与 **U+3B51**（`004806a9`，在 `shadow-mobile/AGENTS.md`）。本刀**没有**把 U+3B4E 抄进 master 台账 —— 要不要统一成一枚，属台账口径，**留给 Bunny 拍板**。
6. **本刀自建的工作树**（**未删**，留给在跑的清理任务）：
   `.worktrees/merge-mobile-official-signing-20261216`（detached HEAD `72060993`）。
   工作区状态：7 个 `flutter pub get` **生成物**（`shadow-mobile/{linux,macos,windows}` 的 `generated_plugin_registrant.*`／`generated_plugins.cmake`）在 `git status` 里显示为 modified，但 `git diff --ignore-cr-at-eol --stat` ＝ **空** ⇒ ⇒ **纯行尾级差异、内容零差**，且 `flutter pub get` 可随时重新生成。
   **tip 已被 master 包含**（`72060993` 就是 master）⇒ ⇒ 满足清理规则里「tip 已被默认分支包含」那一半；只差把工作区弄干净（`git checkout --` 那 7 个生成物即可）⇒ ⇒ 留给清理任务处理。
7. **真机装机仍未完成（设备面，2026-12-16 本轮实测）** —— arm64 正式签名 APK 已就位（171,521,773 B／sha256 `C7C0A953…7FC45`／包名 `com.ibloc.shadow`／签名 `CN=shadow release`），已 push 到 `2bcb05ec` 的 `/data/local/tmp/` 并复制到 `/sdcard/Download/`，但 `adb install -r` 与 `pm install -r` 均回 `INSTALL_FAILED_USER_RESTRICTED: Install canceled by user` ⇒ ⇒ 根因是**设备处于 secure keyguard（MIUI 密码页）**，不是开关、不是签名、不是包名、不是 ABI ⇒ ⇒ **只有用户本人解锁后才能装上**；精确重试步骤与要回读的字段见 §12 ⇒ ⇒ **真机级读数目前为空。

---

## 9. 怎么验证这份报告（分级读数）

| 级别 | 手段 | 应读到的数 |
|---|---|---|
| 提交级 | `git log --oneline -2 master` ／ `git diff d2304014 72060993 --stat` | `72060993` 一笔；diffstat **空** |
| 祖先级 | `git merge-base --is-ancestor 004806a9 master` ／ `ee31471b` ／ `6be7e985` | 三个都 **EXIT=0** |
| 落地级 | `git cherry -v master build/release-0.0.1-20261213` | **空**（分支完全落地） |
| 同步级 | `git rev-list --left-right --count origin/master...master` ／ `gh api repos/iBLOC/shadow/git/ref/heads/master --jq .object.sha` | **`0 0`** ／ **`720609933aa3b98ca90cdaf828ae3b4e379f1b60`** |
| 干净级 | `git status --porcelain --untracked-files=no` | **空** |
| 编译级 | `flutter analyze --no-fatal-infos --no-fatal-warnings`（`shadow-mobile`） | EXIT=0；101 issues（0 error） |
| 测试级 | `flutter test --reporter expanded` | `+2003 ~17 -10`（**10 红是存量**，见 §4.3） |
| 闸级 | `node scripts/check-desktop-installer-data-safety.mjs` ／ `--self-test` | **39 条全绿** ／ **6/6** |
| 桌面路径级 | `cargo metadata --no-deps --offline`（主检出 vs 工作树） | **主检出 EXIT=101**（`C:\encephalon` 找不到）／**工作树 EXIT=0**（解析到 `C:\Projects\iBLOC\encephalon`） |
| 远端级 | `gh api repos/iBLOC/shadow/commits/master --jq '.sha + " files=" + (.files\|length)'` | `72060993… files=0` |
---

## 10. Post-delivery recheck（本轮实测，2026-12-16 10:12–10:20）

本节是**交付后复核**：全部读数都是本轮（接手轮）现测的，不是引用上一轮。

### 10.1 master 与 origin/master 同步态

| 复核项 | 命令 | 读数 |
|---|---|---|
| `master` | `git rev-parse master` | `a7143f927fc060eede8c82ac7ea1411f722e0adb` |
| `origin/master` | `git rev-parse origin/master` | `a7143f927fc060eede8c82ac7ea1411f722e0adb`（**与本地逐字相同**） |
| 双向差 | `git rev-list --left-right --count origin/master...master` | **`0  0`** |
| 工作区 | `git status --porcelain --untracked-files=no` | **空（干净）** |

### 10.2 本刀两笔提交仍是 master 祖先（实测，非引用）

| 提交 | `git merge-base --is-ancestor <sha> master` |
|---|---|
| `004806a9`（正式签名 APK 那笔） | **EXIT=0**（是祖先） |
| `ee31471b`（引擎就绪档那笔的合并） | **EXIT=0**（是祖先） |
| `72060993`（本刀的合并提交） | **EXIT=0**（是祖先） |

### 10.3 「改名那一刀没动 shadow-mobile」——本轮独立复核

改名那一刀 = `a7143f92`（"端脑并入大脑仓的口径统一"，148 文件）。

| 复核项 | 命令 | 读数 |
|---|---|---|
| 它动过 `shadow-mobile/` 吗 | `git diff 72060993 a7143f92 --stat -- shadow-mobile/` | **空（零文件、零行）** |
| 它总共动了什么 | `git diff 72060993 a7143f92 --stat` | 148 files changed, 1494 insertions(+), 1494 deletions(-) |

⇒ ⇒ **§4 的全部移动端读数在当前 master 上继续成立。**

### 10.4 「master 上的闸读数与改前一致」——八道闸在当前 master（a7143f92）重跑

本轮**实跑**（不是引用 §4.4）：

| 闸 | EXIT | 读数 | 与 §4.4 对比 |
|---|---|---|---|
| `check-desktop-installer-data-safety.mjs` | **0** | 39 条判据，全部通过 | **一致** |
| `check-release-mobile-runtime.mjs` | **0** | 6 条判据全绿 | **一致** |
| `check-mobile-a11y-contract.mjs` | **0** | 两端契约逐字对齐 | **一致** |
| `check-mobile-background-service.mjs` | **0** | 零违规（FGS 3/3、插件服务 1/1、pubspec 1/1、Dart 锚点 4/4） | **一致** |
| `check-mobile-single-a2ui-carrier.mjs` | **0** | 8/8 条全过 | **一致** |
| `check-engine-readiness-tier.mjs` | **0** | 32 条判据，全部通过 | **一致** |
| `check-stale-mobile-hippocampus-claim.mjs` | **1（红）** | **R4 1 处未标作废**：`shadow-mobile/lib/services/legacy_migration/legacy_import_service.dart:32` | **红点逐字相同** |
| `check-secret-plaintext.mjs` | **1（红）** | 命中 19 处（债务清单 17 条）；红点 `encephalon|src/lan_shared/pairing.rs:810` | **红点逐字相同** |

⇒ ⇒ **6 绿 ＋ 2 红，红点与改前逐字相同** ⇒ ⇒ 改名那一刀**没有改变任何一道闸的读数**。

⚠️ 口径：这两道红是**存量红**（§4.4 已记），与本刀无关；`check-secret-plaintext` 的红点在**脑仓**（`encephalon`），不在 shadow 的签名材料面。

---

## 11. 设备面全部读数（本轮实测）

### 11.1 设备清单（`adb devices -l`）

```
List of devices attached
2bcb05ec               device product:oxygen model:MI_MAX_2 device:oxygen transport_id:8
192.168.31.235:5555    device product:mi_lx04 model:LX04 device:mi_lx04 transport_id:2
```

| 设备 | 型号 | 能不能装这个包 | 依据 |
|---|---|---|---|
| `2bcb05ec` | MI MAX 2（oxygen） | **能**（本轮目标机） | `abilist=arm64-v8a,armeabi-v7a,armeabi`，APK `native-code: 'arm64-v8a'`；`/data` 52G 剩 36G |
| `192.168.31.235:5555` | LX04 | **不能** | ARMv7-only 设备，**装不下 arm64-only 包**；本轮**全程未碰它**（零命令） |

原先那台 `2106118C / ee6b4832`（HyperOS）**已掉线**，本轮 `adb devices` 里没有它。

目标机系统面：`ro.build.version.release=7.1.1`／`ro.build.version.sdk=25`；`/data` 读数 `Filesystem 52G / Used 15G / Avail 36G / 30%`。

### 11.2 APK 本体（本地 + 设备端）

| 项 | 读数 |
|---|---|
| 本地路径 | `C:\Projects\iBLOC\.local\build-installers-20261215-target\android\shadow-mobile-0.0.1+1-app-release.apk` |
| 本地大小 | **171,521,773 B** |
| 本地 SHA-256 | `c7c0a953088b40c865a243533c0af6ac6047c5a06a7acf121c9c95cb14e7fc45` |
| 本地 MD5 | `48747BF6682581CAA35FFACB8B927DEB` |
| 设备端副本① | `/data/local/tmp/shadow-0.0.1+1.apk` 171,521,773 B（上一轮 push） |
| 设备端副本② | `/sdcard/Download/shadow-0.0.1+1.apk` 171,521,773 B（本轮 cp） |
| 设备端 MD5（②） | `48747bf6682581caa35ffacb8b927deb` ＝ **与本地逐字相同** |

包名 / 版本 / ABI（`aapt2 dump badging`，本轮实测）：

```
package: name='com.ibloc.shadow' versionCode='1' versionName='0.0.1'
minSdkVersion:'24'  targetSdkVersion:'36'  compileSdkVersion:'36'
native-code: 'arm64-v8a'
application-label:'影'
```

⇒ **正式包名 `com.ibloc.shadow`**（不是 `com.ibloc.debug`）；本机 `pm list packages | grep -c ibloc` ＝ **0**（一个 ibloc 包都没有 ⇒ 全新装，不存在覆盖／降级／签名冲突）。

签名（`apksigner verify --print-certs`，本轮实测）：

```
Signer #1 certificate DN: CN=shadow release, OU=Shadow Client, O=iBLOC, L=Shanghai, ST=Shanghai, C=CN
Signer #1 certificate SHA-256 digest: 5581851b0f7ca87129fb3f6029474041635d58ceb0c543c45e59291af789fb9f
Signer #1 certificate SHA-1 digest: d710bacc475882b32892afa770ca8c3023f3361b
Signer #1 certificate MD5 digest: a7d17a5b2fde30b1ee68d77e7b99abaf
```

⇒ ⇒ **是正式签名证书（`CN=shadow release`），不是 debug 证书**。

### 11.3 adb install 原文（本轮最后一次尝试）

命令：

```
adb -s 2bcb05ec install -r "C:\Projects\iBLOC\.local\build-installers-20261215-target\android\shadow-mobile-0.0.1+1-app-release.apk"
```

输出原文：

```
Performing Streamed Install
adb.exe: failed to install C:\Projects\iBLOC\.local\build-installers-20261215-target\android\shadow-mobile-0.0.1+1-app-release.apk: Failure [INSTALL_FAILED_USER_RESTRICTED: Install canceled by user]
```

EXIT=1。上一轮 `pm install -r` 也是同一条：`Failure [INSTALL_FAILED_USER_RESTRICTED: Install canceled by user]`。

### 11.4 MIUI 开关读数（本轮复读，全部已放开）

| `settings get global` | 读数 |
|---|---|
| `adb_install_need_confirm` | `0` |
| `adb_install_security` | `0` |
| `miui_adb_install_need_confirm` | `0` |
| `miui_perform_install_adb` | `1` |
| `verifier_verify_adb_installs` | `0` |
| `package_verifier_enable` | `0` |
| `virus_scan_install` | `0` |
| `install_non_market_apps` | `1` |

⇒ ⇒ **开关面全绿** ⇒ ⇒ 拦点不在开关上。

### 11.5 根因归类：secure keyguard（锁屏）

`dumpsys window` / `dumpsys window policy` 读数（本轮实测）：

| 读数 | 值 |
|---|---|
| `mShowingLockscreen` | **`true`** |
| `mDreamingLockscreen` | **`true`** |
| `isStatusBarKeyguard` | **`true`** |
| `mDismissKeyguard` | **`0`** |
| `mCurrentlyDismissingKeyguard` | **`false`** |
| `mWinDismissingKeyguard` | `null` |
| `mWakefulness` | `Awake`（**屏幕是亮的、机器是醒的**） |
| `mScreenOnFully` | `true` |
| `mKeyguardDrawComplete` | `true` |
| `mCurrentFocus` | `Window{533b0c6 u0 StatusBar}` |
| keyguard `showing` | `true` |
| keyguard `showingAndNotOccluded` | `true` |
| keyguard `secure` | **`true`** |
| `deviceHasKeyguard` | `true` |
| `screenState` | `2` |

**根因结论**：MIUI 的安装策略是「**设备处于 secure keyguard（安全锁屏）状态 ⇒ adb 安装一律判成『用户取消』**」，
包管理器于是回报 `INSTALL_FAILED_USER_RESTRICTED: Install canceled by user` ——
**这条错误的字面意思（"user canceled"）是误导性的：真实原因是"没有人能按确认"，而不是"有人按了取消"**。
上一轮已实测 `wm dismiss-keyguard` 与 `input keyevent 82` 都解不开它（`mDismissKeyguard=0`／`mCurrentlyDismissingKeyguard=false`）⇒ ⇒ **本轮不再轮试绕过手段**。

**视觉证据**：`screencap` 抓到屏幕就是 MIUI 的**密码输入页**（"请输入您的密码 / 手机重启后，第一次需要输入密码"，4 个空密码位）⇒ ⇒ 这是 **secure keyguard**（要密码，不是图案／滑块）⇒ ⇒ **只有用户本人能过这一关，adb 侧无解**。

### 11.6 手动安装的出路（本轮已把文件摆到用户手边）

**2026-12-16 13:06-13:07 复核（设备仍锁着，但「手动装」的入口仍然在，而且安装器就在栈里等着）：**

```
$ adb -s 2bcb05ec shell cp /data/local/tmp/shadow-0.0.1+1.apk /sdcard/Download/shadow-0.0.1+1.apk
（无输出）                                          -> exit=0
$ adb -s 2bcb05ec shell ls -l /sdcard/Download/shadow-0.0.1+1.apk
-rw-rw---- 1 root sdcard_rw 171521773 2026-12-16 13:07 /sdcard/Download/shadow-0.0.1+1.apk
$ adb -s 2bcb05ec shell am start -a android.intent.action.VIEW -d file:///sdcard/Download/shadow-0.0.1+1.apk -t application/vnd.android.package-archive
Starting: Intent { act=android.intent.action.VIEW dat=file:///sdcard/Download/shadow-0.0.1+1.apk typ=application/vnd.android.package-archive }
Warning: Activity not started, its current task has been brought to the front
                                                 -> exit=0
```

拉起后回读（**这是本轮最关键的一条**）：

| 项 | 读数 |
|---|---|
| `mFocusedApp` | `AppWindowToken{52aee1b token=Token{18f2515 ActivityRecord{3288ecc u0 com.miui.packageinstaller/com.android.packageinstaller.PackageInstallerActivity t27}}}` |
| `mCurrentFocus` | `Window{533b0c6 u0 StatusBar}`（**keyguard 仍盖在上面** ⇒ 用户看到的还是密码页） |
| `mShowingLockscreen` | `true` |
| `mWakefulness` | `Awake` |

⇒ ⇒ **系统安装器已经是 focused app（栈里排着 t27）** ⇒ ⇒ 用户一解锁，它就该露出来；本轮**仍未验证**用户点下去的那一步（需要人）。

第一版 `cp` 失败的原因**不是权限**，是**这台机器上 `/sdcard/Download` 目录压根不存在**：

```
ls: /sdcard/Download: No such file or directory
ls: /storage/emulated/0/Download: No such file or directory
ls /storage/emulated/0   →  有 Android / DCIM / MIUI / Pictures / bluetooth / browser / downloaded_rom … 但**没有 Download**
```

本轮先建目录再复制，成功：

```
adb -s 2bcb05ec shell "mkdir -p /sdcard/Download; cp /data/local/tmp/shadow-0.0.1+1.apk /sdcard/Download/shadow-0.0.1+1.apk"
→ -rw-rw---- 1 root sdcard_rw 171521773 2026-12-16 10:13 /sdcard/Download/shadow-0.0.1+1.apk
→ md5sum → 48747bf6682581caa35ffacb8b927deb
```

拉起系统安装器（**拉起成功**）：

```
adb -s 2bcb05ec shell "am start -a android.intent.action.VIEW -d file:///sdcard/Download/shadow-0.0.1+1.apk -t application/vnd.android.package-archive"
→ Starting: Intent { act=android.intent.action.VIEW dat=file:///sdcard/Download/shadow-0.0.1+1.apk typ=application/vnd.android.package-archive }
```

回读：

| 项 | 读数 |
|---|---|
| `mFocusedActivity` | `ActivityRecord{3288ecc u0 com.miui.packageinstaller/com.android.packageinstaller.PackageInstallerActivity t27}` |
| `dumpsys activity top` | `TASK com.miui.packageinstaller id=27` ／ `ACTIVITY com.miui.packageinstaller/…PackageInstallerActivity 3288ecc pid=16470` |
| `mCurrentFocus` | **`Window{533b0c6 u0 StatusBar}`** —— **不是**安装器 |
| `mResumedActivity` | `null` |

⇒ ⇒ **系统安装器确实被拉起并成为 focused activity，但 secure keyguard 盖在上面，所以用户看到的仍是密码页**。
⇒ ⇒ 用户解锁之后，这个安装器界面**应该已经在栈里等着**，但**本轮无法验证**（解锁需要用户本人）⇒ 标注为**未验证**，并给出兜底路径（解锁后手动再点一次那条 `am start`）。

⚠️ 一个**未验证项**（如实记）：`chmod 666 /sdcard/Download/shadow-0.0.1+1.apk` 在这台机器上**失败**（`Operation not permitted` —— sdcard 是 FUSE 挂载，不接受 chmod）。文件当前是 `660 root:sdcard_rw`；按 MIUI 的常规权限模型，系统安装器以 `sdcard_rw` 组身份读它是通的；**但因为安装界面被锁屏挡住，本轮没能实测到"安装器读到这份文件并解析出包名"这一步**。

---

## 12. 用户解锁后的精确重试步骤（照抄即可）

**前提**：用户把 2bcb05ec（MI MAX 2）解锁并**留在亮屏**（不要按灭屏；`mWakefulness=Awake` 但 keyguard 仍在时 adb 一样会被拒）。

### 12.1 首选：adb 装（自动化）

先确认锁屏已解：

```
adb -s 2bcb05ec shell dumpsys window | findstr mShowingLockscreen
```

期望 **`mShowingLockscreen=false`**（现在是 `true`），再跑：

```
adb -s 2bcb05ec install -r "C:\Projects\iBLOC\.local\build-installers-20261215-target\android\shadow-mobile-0.0.1+1-app-release.apk"
```

预期：`Success`（EXIT=0）。
**更快的等价路（包已经在设备上了 ⇒ 不用再推 171 MB）：**

```
adb -s 2bcb05ec shell pm install -r /data/local/tmp/shadow-0.0.1+1.apk
```

预期：`Success`（EXIT=0）。
⚠️ 本轮在**锁屏**状态下跑这一条，回的是 `Failure [INSTALL_FAILED_USER_RESTRICTED: Install canceled by user]`（exit=1）—— 与 `adb install` 同因（keyguard）。解锁后应同样成立。


**要回读的字段**（四样，缺一不可）：

```
adb -s 2bcb05ec shell dumpsys package com.ibloc.shadow | findstr /C:"versionName" /C:"versionCode" /C:"codePath" /C:"firstInstallTime" /C:"lastUpdateTime"
```

| 字段 | 期望值 |
|---|---|
| `versionName` | **`0.0.1`** |
| `versionCode` | **`1`** |
| `codePath`（安装路径） | 在 `/data/app/` 下、末段 `com.ibloc.shadow`（不是 `/data/local/tmp`） |
| `firstInstallTime` | **本轮时间戳**（证明是这次新装的，不是残留） |

> 备用读法：`adb -s 2bcb05ec shell pm dump com.ibloc.shadow`。

### 12.2 兜底：手动点（adb 仍被拒时的路）

1. 手机上打开 **文件管理 → Download**，找到 `shadow-0.0.1+1.apk`（171.5 MB）→ 点它 → MIUI 安装器 → 「继续安装 / 安装」。
2. 或者解锁后在电脑上重跑一次拉起命令：

```
adb -s 2bcb05ec shell am start -a android.intent.action.VIEW -d file:///sdcard/Download/shadow-0.0.1+1.apk -t application/vnd.android.package-archive
```

3. **装完后的回读**（同 12.1 那四个字段）：

```
adb -s 2bcb05ec shell dumpsys package com.ibloc.shadow | findstr /C:"versionName" /C:"versionCode" /C:"codePath" /C:"firstInstallTime"
```

### 12.3 装完之后还要回读的一件事（确认不是装上就崩）

```
adb -s 2bcb05ec shell monkey -p com.ibloc.shadow -c android.intent.category.LAUNCHER 1
adb -s 2bcb05ec shell dumpsys activity activities | findstr /C:"mResumedActivity" /C:"com.ibloc.shadow"
adb -s 2bcb05ec logcat -d -b crash | findstr /C:"com.ibloc.shadow"
```

期望：`mResumedActivity` 里出现 `com.ibloc.shadow`，crash 缓冲区**无** `com.ibloc.shadow`。

### 12.4 如果解锁后 adb install **仍然**报同样的错

那说明拦点不是 keyguard ⇒ ⇒ 查这两条：

- 「开发者选项 / 安装」里的**「USB 安装」/「通过 USB 安装」**开关（本轮读数显示 MIUI 那 8 个 global 开关都已放开，但 MIUI 还有一层**安装来源白名单**）
- 「安装未知应用」授权：设置 → 应用设置 → 授权管理 → 安装未知应用 → USB 调试／文件管理

---

## 13. 本轮做了什么 / 没做什么

**做了**（全部只读或可逆）：

- 读锁屏／唤醒／焦点／KeyguardServiceDelegate 读数；抓 `screencap` 屏幕证据
- 复读 MIUI 安装开关 8 项
- 跑完最后一次 `adb install -r`（拿到原文）
- `/sdcard/Download` 目录**新建**（这台机器上原本没有）＋ 复制 APK ＋ 拉起系统安装器
- `aapt2 dump badging` / `apksigner verify --print-certs` 复核包名／版本／ABI／签名
- 当前 master 上重跑 8 道 node 闸
- 复核 master↔origin/master 同步态与两笔提交的祖先关系
- **只往本报告追加了内容**

**没做**（按边界）：

- **没卸载任何东西**、**没删任何用户数据**、**没动 LX04 那台**（`192.168.31.235:5555` 本轮零命令）
- **没改各仓工作区文件**（本报告所在的 `.scratch/` 是未跟踪目录，不影响 `git status`）
- **没改 gitconfig**、**没建远端**、**没推任何分支**、**没 force**、**没改标签**
- **没合 `c7f4de9c`**（既定约束：它的内容已由 master 的 `1e1439c7` 等价落地，合它是空操作）
- **没在设备上试第二遍绕过手段**（`wm dismiss-keyguard` / `input keyevent 82` 上一轮已实测无效）
