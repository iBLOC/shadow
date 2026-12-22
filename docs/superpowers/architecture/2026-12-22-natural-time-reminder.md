# 自然时间的提醒 —— 修复报告（2026-12-22）

> 台账条目：父仓 AGENTS.md **U+3D6E（㵮）**
> 症状来源：用户逐字「我中午要去理发，还要给车充电，记得中午提醒我」
> 权威等级：**measured**（分档读数见 §5，未测到的逐条列在 §6）

---

## 1. 症状

用户说「我中午要去理发，还要给车充电，记得中午提醒我」时：

- 整轮请求 **502**（转发面文案：`prefrontal returned 502 Bad Gateway: …`）；
- **提醒一个都没建出来**（不是提醒漏响，而是任务根本没落库）；
- 前端只看得见「服务端挂了」——用户完全不知道是**自己那句话没说清**。

## 2. 根因归哪一层（判定 ＋ 依据）

**判定：脑仓 `encephalon` 的 `src/lobes/task_store.rs`**（**不是**前额叶仓 `prefrontal`）。

依据三条（逐条读过源码，不是推测）：

1. **报错字符串逐字来自那一层** —— `parse_remind_before` 只认 `<N>min`／`<N>h` 两种记法，其余一律 `Err`；「中午」落在 `Err` 那支 ⇒ ⇒ 错误文本逐字可追到那一行。
2. **`remind_before` 的语义所有者只有它** —— 落库形状 `ReminderConfig` ＋ 触发窗口 `get_tasks_needing_reminder` 都在这一层；「相对量」与「绝对时刻」的取舍**必须**在落库前定。
3. **前额叶仓拿不到用户原话** —— `prefrontal/src/reminder_pool/` 只消费**已经算好的** `remind_before_minutes: i64` ⇒ ⇒ 它**物理上不可能**在那一层解析「中午」。

⇒ ⇒ **口径＝与 `due_time` 的解析同层同族**（`parse_due_time_at`／`parse_clock` 就在隔壁）。
⇒ ⇒ 与用户倾向的「前额叶」不同，**按实读更正**。

## 3. 改了什么

### 3.1 脑仓 `encephalon`（分支 `feat/natural-time-reminder-20261222` @ `860c110`，基点 `94b04d6`）

| 文件 | 改动 |
|---|---|
| `src/lobes/task_store.rs` | **新** `RemindTiming`（`Before{minutes}` ／ `At{at}`）＋ `parse_remind_timing`（相对走旧口径、绝对走自然时间）＋ `parse_natural_at` ＋ `looks_like_clock`（整串形状校验）＋ `default_clock_of_period` ＋ `NATURAL_PERIODS`／`NATURAL_DAY_PREFIXES` ＋ `shanghai_wall`／`shanghai_instant`／`format_shanghai` ＋ `reminder_is_due`（纯函数，+`REMIND_AT_GRACE_MINUTES = 10`）＋ `ReminderConfig.remind_at` |
| `src/api/error.rs` | **新** `invalid_input`（产出 `STRUCT_ERROR|4000|…|`）／ `parse_struct_error`／ `status_for_code`／ `humanize_error`（后两个从 `api/shadow.rs` **逐字搬来同住**） |
| `src/api/prefrontal.rs` | 原生分支按**码**映射状态码（结构化错误 ⇒ 400），不再一律 5022 |
| `src/api/shadow.rs` | 删本地两个私有函数 ⇒ 改用 `api::error` 那套；两个流式错误出口改 `humanize_error` |
| `src/api/tasks_admin.rs` | REST 面 `create_task` 错误改 `humanize_error` |
| `src/lobes/mod.rs` | `forward_to_prefrontal` 遇下游 **4xx** ⇒ 原样升级成 `STRUCT_ERROR|{code}|…|`（不再塌成 5022） |
| `tests/task_natural_time_reminder.rs`（新） | 8 条：解析器级 3 ＋ REST 面级 3 ＋ 对话面级 2（真起 HTTP 面） |

### 3.2 父仓 `shadow`（分支 `feat/natural-time-reminder-20261222`）

| 文件 | 改动 |
|---|---|
| `scripts/check-natural-time-reminder.mjs`（新） | 12 条判据 ＋ 9 条对抗式变异自检 ＋ 退出码 2（判不了）＋ 打印**所读仓根** |
| `.github/workflows/ci.yml` | 接进 CI（`run-gate-once.mjs` 步 ＋ `--self-test` 步 ＋ 该 job 有 `gate-tally.mjs --report` 汇总步） |
| `AGENTS.md` | 台账条目 U+3D6E |
| `docs/superpowers/architecture/2026-12-22-natural-time-reminder.md`（新） | 本报告 |

**没碰**：移动端客户端（只**借**它那张族表做判据）／前额叶仓／提醒投递策略／主动消息那几刀的在飞面。

## 4. 口径与边界（为什么这么切）

1. **相对形态不许回退** —— `parse_remind_before`（旧口径）**一个字没改**，仍以截止时间为基准；`30min`／`2h` 行为不变 ⇒ 相对形态的 JSON 形状与旧客户端读到的**完全一致**。
2. **绝对形态另存一格** —— `remind_at: Option<DateTime<Utc>>`，带 `#[serde(default, skip_serializing_if = "Option::is_none")]` ⇒ ⇒ 旧快照**读得进**（向后兼容）＋ 相对形态不多一个字段。
   ⚠️ 为什么不能塞进「提前 N 分钟」那个整数：「提前 0 分钟」的窗口是**空的**（`now >= due && now < due` 恒假）⇒ ⇒ 相对量**表达不了**绝对时刻 ⇒ ⇒ 必须另存一格。
3. **时区＝固定 +08:00** —— Asia/Shanghai 自 1991 年起无夏令时 ⇒ ⇒ 与 IANA 时区**逐字等价** ⇒ ⇒ **零新增依赖**（不给脑仓加 `chrono-tz` 那条边）。
4. **「下一个发生时刻」** —— 自然时间按 Asia/Shanghai 解析到**下一个**该时刻；今天已过 ⇒ ⇒ 落到明天。
5. **形状校验防静默错** —— `parse_clock` 是宽松的（自由文本里找「点」并取它前面的数字）⇒ ⇒ 「两小时后提醒我」会被读成 02:00 ⇒ ⇒ 补 `looks_like_clock` 整串校验，不像钟点就报「没听懂」。
6. **时段前缀补齐** —— `parse_clock` 的时段换算只认「晚上」⇒ ⇒ 「明晚8点」会落成 08:00 ⇒ ⇒ 补 `明早`／`明晨`／`明晚`／`今晚` 四个隐含时段前缀。
7. **错误码沿用家族既有约定** —— `STRUCT_ERROR|<code>|<json>|`；码 **4000**（＝ 移动端 `FailureKind.invalidInput` 那一格）⇒ ⇒ 用户输入非法 ⇒ **400**（不是 4000 的数字当 HTTP 码，是**映射**出来的）。
8. **生产者与消费者必须同住** —— `parse_struct_error`／`status_for_code` 从 `api/shadow.rs` 搬到 `api/error.rs`（两份必漂）。
9. **「中文相对时长」只认中文形态**（「30分钟后」）—— 紧凑记法（`30min`／`2h`）留给相对形态 ⇒ ⇒ 同一个串**不出现两种口径**。

## 5. 读数（分档，不许用低档冒充高档）

### 5.1 判据级 ✔（真跑）

| 读法 | 退出码 | 读数 |
|---|---|---|
| **改前红**（对着脑仓 master `94b04d6` 的**干净导出**） | **1** | **29 条不成立** |
| **改后绿**（对着本刀工作树） | **0** | **12/12 条判据成立** |
| **变异自检** | **0** | **9/9 —— 每条变异都恰好被逮住** |

（改前红那遍用的是 `git archive 94b04d6` 干净导出到临时目录 ⇒ ⇒ **不带别刀的未提交改动** ⇒ ⇒ 不是假读数。）

### 5.2 语法级 ✔

`rustfmt --edition 2024 --emit stdout` 解析 6 个改过的 Rust 文件 ＋ 新测试文件 ⇒ ⇒ **EXIT=0**。

### 5.3 编译级（**裁剪档** ✔ ／ 整仓 ✗ 未测到）

- **裁剪档（最小 crate 直跑）✔**：让一个最小 crate 用 `#[path]` **原样包含**真实的 `src/lobes/task_store.rs`（**不是复制**）＋ **逐字**搬进 `api/error.rs` 的四个新函数 ⇒ ⇒ **EXIT=0 ｜ 33/33 单测全过**
  （31 条任务库单测——含本刀新增 8 条：自然时间／落到明天／中文提示／绝对窗口／相对窗口不变／落库留绝对时刻／拒绝而不是回落／相对形态不回退——＋ 2 条结构化错误↔状态码↔人话的断言）。
- **整仓编译级 —— 未测到**：脑仓冷构建（wasmtime／datafusion／candle…）在本机窗口内跑不完 ⇒ ⇒ 两次前台（`cargo test -p encephalon --lib --test task_natural_time_reminder`、`cargo check -p encephalon --lib --tests`，各 58 分钟）**都被掐断** ⇒ ⇒ 增量缓存留在工作树 `target/`（8.94 GiB）。
  **缺什么**：一次不限时的同款命令。**补测条件**：`cargo`／`rustc` ＝ 0 且空闲内存 ≥ 2048 MB，前台串行 `-j 1`。

### 5.4 承载级 —— 未测到（要整仓编译）

`tests/task_natural_time_reminder.rs` **8 条**已写好（解析器级 3 ＋ REST 面级 3 ＋ 对话面级 2）⇒ ⇒ 待整仓编译后跑；它钉的是「真起 HTTP 面」那一格（自然时间建得出来／错是 400＋人话／对话面**不是** 502）。

### 5.5 真机级 —— 未测到

移动端真机那一轮对话要装机（**APK 未出**）⇒ ⇒ 「手机上说『中午提醒我』整轮不失败」这一格**未测到**。

### 5.6 台账三闸 ＋ 闸批

码位两两不同**零违规**（工作树面 1246 条条目）｜可读性 **6/6**（三面）｜替换字符 **3 处** ＝ **与未改基线逐字同 3 处**（既有欠账，本刀**零新增**）｜闸覆盖闸**零违规**（57 workflow）｜闸纪律闸：本刀新闸**已接进 CI**（D1–D5 成立）⇒ ⇒ 该闸**不在**基线 66 条既有 `not-wired-into-ci` 红名单里 ⇒ ⇒ **零新增**。

## 6. 仍然欠着的（如实记）

1. **整仓编译级／承载级读数**（条件见 §5.3）—— 不补齐就不算「编译级绿」。
2. **api 层那四个调用点的类型面未验**（`api/prefrontal.rs`／`api/shadow.rs`／`api/tasks_admin.rs`／`lobes/mod.rs`）—— 只**逐行复核过** ＋ 用仓里既有的同款写法 ⇒ ⇒ 整仓编译一次即可消掉。
3. **`task_update` 那一面没动**（认不得的 status／priority 仍会塌 502）—— 本次按范围纪律**只修提醒这一条链路**。
4. **口径差**：`due_time` 用**本机时区**，提醒用 **Asia/Shanghai** ⇒ ⇒ 两格一致但不是同一套代码 ⇒ ⇒ 将来统一是另刀。
5. **「重复提醒」（`repeat: daily/weekly`）仍旧不重复响**（既有语义，本次未动）。
6. **真机级**（APK 未出）。

## 7. 复现命令

```powershell
# 判据闸（判绿）
node shadow/scripts/check-natural-time-reminder.mjs --root=C:/Projects/iBLOC/shadow --encephalon=C:/Projects/iBLOC/encephalon
# 变异自检
node shadow/scripts/check-natural-time-reminder.mjs --root=C:/Projects/iBLOC/shadow --encephalon=C:/Projects/iBLOC/encephalon --self-test
# 整仓编译（本机窗口内跑不完，需不限时）
cargo test -p encephalon --lib --test task_natural_time_reminder
```

## 8. 合线与推送（sha 读数）

| 仓 | 合线提交（`--no-ff`） | 双亲 | 远端 master | 本地 master | 祖先判定 |
|---|---|---|---|---|---|
| 父仓 `shadow` | `8a93d799` | `8dc82323` ＋ `50489776` | `8a93d799` | `8a93d799` | `50489776`／`8dc82323` → origin/master **EXIT=0** |
| 脑仓 `encephalon` | `42d897d` | `860c110` ＋ `94b04d6` | `42d897d` | ⚠️ `94b04d6`（落后，见下） | `860c110`／`94b04d6` → origin/master **EXIT=0** |

父仓**三处 sha 逐字一致**；脑仓**两处一致**（远端 ＝ `refs/remotes/origin/master` ＝ 工作树分支 `merge/natural-time-reminder-20261222` ＝ `42d897d`）。

⚠️ **脑仓本地 `refs/heads/master` 仍停在 `94b04d6`**：主检出 `C:\Projects\iBLOC\encephalon` 被**别刀的未提交改动**占着（`src/lobes/mod.rs` 与本刀同一文件）⇒ ⇒ 本刀**不碰主检出**、**不移动 master 引用** ⇒ ⇒ 对齐归持有主检出的会话，三步：① 在飞面先落成一笔提交（或 `git stash push`）⇒ ⇒ ② `git merge --ff-only origin/master` ⇒ ⇒ ③ 把那一笔 rebase 到新尖端。

推送口径：一次性直连（`-c http.https://github.com.proxy=`）、**只推默认分支那一条引用、零 force**、gitconfig 逐字未改。

清理：父仓工作树已删（2.13 GiB）、父仓本刀分支已删；**脑仓工作树刻意留着**（整仓编译所缺的增量缓存 8.94 GiB ＋ 最小 crate 夹具）⇒ ⇒ 补编译读数时直接续跑。
