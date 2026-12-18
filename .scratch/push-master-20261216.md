# shadow master → origin/master 推送报告（GitHub git-data API 通道）

- 日期：2026-12-16
- 仓库：C:\Projects\iBLOC\shadow（github.com/iBLOC/shadow，默认分支 master）
- 授权：用户 2026-12-16「所有的修改都可以合并到master」＋ 既有单独授权「推 origin 默认分支」
- 结论：**成功**。远端 master 由 `a7143f92` 快进到 `feb8b5e9`，5 笔提交逐笔在远端建出，
  **远端 sha 与本地 sha 逐字相同**，compare 读数 ahead 0 / behind 0 / files_changed 0。

## 一、通道与边界（全程遵守）

| 项 | 做法 | 读数 |
|---|---|---|
| 通道 | git push / fetch 不通 ⇒ 走 GitHub git-data API（`POST /git/blobs` → `/git/trees` → `/git/commits` → `PATCH /git/refs`） | api.github.com 直连 200 |
| 建 tree 字段 | `base_tree`（不是 base） | 每笔 tree sha 断言＝本地 `git rev-parse <sha>^{tree}` |
| 改动文件内容 | 上传 **HEAD 侧**内容（不是父侧） | 26 个 blob 全部断言 sha ＝ 本地 `git rev-parse HEAD:<路径>`，且本地重算 sha1 一致 |
| ref 更新 | `PATCH /git/refs/heads/master` **force=false**，且先本地断言 `a7143f92` 是 `feb8b5e9` 的祖先 | 200，returned sha ＝ feb8b5e9 |
| 读后写缓存延迟 | PATCH 后回读 ref，第 1 次即命中 | attempt 1 match=true |
| 未 force | 全程只做过一次 PATCH，force=false | — |
| 标签 | 未创建、未移动 | 远端仍 1 枚 `v0.0.1`；本地仍 2 枚（`v0.0.1`、`rescue-parallel-eced13b`） |
| 非默认分支 | 一个都没推 | 远端仍 2 个分支：`master`、`feat/landing-page-20261211` |
| gitconfig | 未动 | 全局 `http.https://github.com.proxy=http://127.0.0.1:7897` 原样保留；本仓 config 未改 |
| 本地 master / 工作树 | 未改 | master ＝ feb8b5e9，HEAD ＝ feb8b5e9，tracked 改动 0 |
| 其他仓 | 未碰 | — |

## 二、逐笔 sha 对照（远端 API 回读 vs 本地）

| 笔 | 本地 sha ＝ 远端 sha | tree（本地＝远端） | parents（顺序逐字一致） |
|---|---|---|---|
| 1 | `93d9efdd2c52716eb0766cb2fa601dcd93fae9b8` | `6edf3e84…` | d2304014 |
| 2 | `eba9c19226ed9b4ca1aff67d402f03f951f5efee` | `263a283b…` | a7143f92 → 93d9efdd（双父） |
| 3 | `155d9245fa9a6800122edc547569fb70c01542fd` | `221f8f5b…` | d2304014 |
| 4 | `6a9a7a29e29359eb18d01eb6a43b400916b5bbce` | `4eb2ae29…` | 155d9245 |
| 5 | `feb8b5e95c6f9dc2da466ad04b9e3c13dca27bba` | `ebe21007…` | eba9c192 → 6a9a7a29（双父） |

复刻要点（每笔首轮即命中，无需回退）：
- tree sha 逐笔断言，不符即停；
- parents 按本地 `git log -1 --format=%P` 顺序逐个给全（两笔双父 merge）；
- message **含末尾换行**（去掉末尾换行的变体算出的 sha 与本地不符，故保留）；
- author / committer 的 name/email/**原始时区偏移**（+0800 ⇒ ISO 带 `+08:00`），
  API 回读显示为 UTC（如 `2026-12-15T16:41:10Z`）是 GitHub 的展示口径，
  实际入库存的是同一时刻同一偏移 ⇒ 落盘 commit 对象逐字节相同（否则 sha 不可能相等）。

## 三、收尾读数

- 远端 master ＝ `feb8b5e95c6f9dc2da466ad04b9e3c13dca27bba` ＝ 本地 master ＝ 本地 HEAD
- `git rev-list --left-right --count master...origin/master` ＝ **0 0**
  （本地 `refs/remotes/origin/master` 已用 `git update-ref` 手工同步，fetch 不通）
- `compare/master...master`：ahead_by 0 / behind_by 0 / files_changed 0 / status identical
- `compare/a7143f92...master`：ahead_by 5 / behind_by 0 / total_commits 5（正是这 5 笔）
- 远端 HEAD tree 与本地 `git ls-tree -r HEAD` 全量比对：2915 vs 2915 文件，sha 集合完全相等，差异 0
- 标签：远端 `v0.0.1` 未动；本地 2 枚未动
- 远端分支数未变（未推非默认分支）；本地 37 个分支未增未删

## 四、如实登记（非本次动作造成）

- 主检出多出一个未跟踪文件 `abi_min_host.obj`（23777 B，创建时间 2026-12-16 18:14:33）。
  读进程表：**另一会话的 `cargo`（18:14:22 起）／`rustc`（18:16:17 起）编译在跑**，产出物落在主检出根目录。
  本次任务的命令全部是只读 git 查询 ＋ API 调用，不写工作树；**未删除该文件**（属他会话在飞面，删除会毁掉它的编译产物）。
- `.scratch/` 与 3 个 `benchmark/reports-neuron-android/` 目录为既有未跟踪项，未改动。

## 五、验证阶梯（读数归属）

| 级别 | 手段 | 读数 |
|---|---|---|
| 判据级 | 26 blob sha 断言 ＋ 5 tree sha 断言 ＋ 5 commit sha 断言 | 全绿（任一不符脚本即停） |
| 承载级 | GitHub API 逐笔回读 sha/tree/parents ＋ compare ＋ 全量 tree 比对 | 全绿 |
| 真机级 | **未跑**（本刀不启应用、不装包）；远端状态已由 GitHub 自身 API 读数确认 | 主机级读数 |
