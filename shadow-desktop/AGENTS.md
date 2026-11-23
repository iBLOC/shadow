**Updated**: 2026-11-23 (㢪 **「桌面端那扇门终于有了三态」—— 而这一刀真正的收获:**「10 秒硬放行」是假话**（上界要靠那一发回来才能执行 ⇒ ⇒ 探活挂住 ⇒ ⇒ 那个上界**从没被执行过** ⇒ ⇒ 脑若真起不来 ⇒ ⇒ 门**永远转圈**）；而且**「起不来」的原话不用新造** —— Rust 侧的端脑面**早就有** `conflict`／`failed` ＋ **系统原话** ⇒ ⇒ 这一刀**零 Rust 改动** ⇒ ⇒ 「宿主通常已经知道自己起没起来」** —— 用户逐字（「继续」）＋ 上一刀的真机读数，本条记**这一刀落了什么**、**三处真撞**、**读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-23 | authority=measured | scope=project | source=用户逐字（「继续」）＋ 上一刀的真机读数（原生冷启动：内嵌脑 `T0+14.4s` 才开始服务 ⇒ ⇒ 门 `T0+15.2s` 放行 ⇒ ⇒ 那一格**不是**上界执行的） | 改动：桌面端（**新** src/lib/brainProbe.ts〔**带界、带形状**的一跳探活〕｜ **新** src/lib/brainStartupGate.ts〔**四态纯判定**〕｜ **改** src/components/AppInitializer.tsx〔**取消 10 秒硬放行** ＋ 四态 ＋ 每跳带界 ＋ 逃生窗口〕｜ **新** src/lib/__tests__/brainProbe.test.ts〔**11 条**〕｜ **新** src/lib/__tests__/brainStartupGate.test.ts〔**9 条**〕｜ **改** src/components/__tests__/AppInitializer.test.tsx〔**13 条**〕｜ **改** src/i18n/zh-CN.json ＋ en-US.json〔**新** 6 键 ＋ 修既有 `{addr}` 漏替换〕）｜ **零改动**：Rust 侧（`brain_face.rs` **早就有** `conflict`／`failed` ＋ 系统原话 ⇒ ⇒ 这一刀只是**接上**）／端脑／移动端／父仓 | 读数：本刀判据 **33 过 / 0 红**｜桌面端**全量** vitest（**工作树面**）**1865 过 / 30 跳 / 0 红**（213 文件）｜**提交态树** vitest **1823 过 / 24 跳 / 0 红**（那 1 个文件级 PostCSS 失败在 HEAD 树里**同样红** ⇒ ⇒ 既存）｜`tsc --noEmit`（工作树面）**EXIT=0**｜**提交态与 HEAD 树逐条相同**（3 条既存 i18next TFunction 错 ⇒ ⇒ **零新增**）｜eslint（本刀 6 文件）**EXIT=0**｜⚠️ **真机级✘**（这一刀**没上真机** ⇒ ⇒ **不许说「真机已验证」**）| status=active | supersedes=none

① **✅ 这一刀落了什么（桌面端那扇门）** —— ❶ **「10 秒硬放行」删掉**（`BRAIN_READY_TIMEOUT_MS` 那个常量整个没了）⇒ ⇒ 只在「大脑真的答了」时放行（用户逐字：「**直到大脑启动**」）⇒ ⇒ 顺带把账本里那句**假承诺**改口。❷ **每一跳探活自带上界**（**新** `src/lib/brainProbe.ts`，默认 **3 秒**，罩住**整跳**——含读门那次 IPC）⇒ ⇒ 挂住只算「这一跳没问着」⇒ ⇒ **循环不再被冻住**。❸ **四态**（**新** `src/lib/brainStartupGate.ts`）：**还在启动**（转圈 ＋ 已等待秒数 ＋ 上一跳原话）／**起不来**（**系统原话** ＋ 「重试」）／**没拿到钥匙**（401／403）／**就绪** ⇒ ⇒ 移动端那扇门是三态，桌面端**多一态**（因为桌面端**真的能撞上** 401）。❹ **「起不来」的原话来自 Rust 侧**：`src-tauri/src/brain_face.rs` 的 `BrainFaceHandle` **早就有** `conflict`（端口被别人占着 ⇒ os error 10048）／`failed`（绑定失败）＋ **真实原因**，经 `get_brain_face_status` 命令 ⇒ ⇒ 前端 `src/lib/brainFace.ts` **早就有**读口 ⇒ ⇒ 这一刀**零 Rust 改动**。❺ **逃生窗口**（**30 秒**）⇒ ⇒ 出现「**不等了，进入**」⇒ ⇒ **用户自己**点才进去 ⇒ ⇒ 替代「到点自动放行」那个**替用户做的决定**。

② **⚠️ 三处真撞（这一刀自己撞出来的）** —— ❶ **「上界」是假的** ⇒ ⇒ 旧实现把 `await refreshStatus()` 放在 `deadline` 检查**之前** ⇒ ⇒ **探活挂住 ⇒ ⇒ 循环整个冻住 ⇒ ⇒ 那个 10 秒上界**从没被执行过** ⇒ ⇒ 而真机读数里那个「`T0+15.2s` 放行」**不是上界执行的**，是**脑真起来了** ⇒ ⇒ ⇒ 通形：**「上界要靠那一发回来才能执行」** ⇒ ⇒ 凡是把 `await` 放在检查**之前**的循环，它的「超时」都只是**许诺**。❷ **「能力早就在那儿」⇒ ⇒ 新造通道是最慢的做法** ⇒ ⇒ 「大脑起不来」这一格**本来就有**权威信号（Rust 侧）⇒ ⇒ 前端读口也**早就有**（只是没人接）⇒ ⇒ 这一刀**零 Rust 改动**就拿到了那一格 ⇒ ⇒ ⇒ 通形：**要「它知道自己起没起来」的信号 ⇒ ⇒ 先去宿主进程里找** ⇒ ⇒ 宿主通常**已经知道** ⇒ ⇒ 新造一条通道＝多一处真相。❸ **「问不到」与「答了但不行」不是一件事** ⇒ ⇒ 连接层失败（还在启动）／HTTP 层失败（它活着，它在说不行）／401（它活着，只是没给钥匙）⇒ ⇒ 三种塌成**一句字符串** ⇒ ⇒ 「起不来」会被误报 ⇒ ⇒ 「没拿到钥匙」会被说成「起不来」（⇒ ⇒ 用户点「重试」⇒ ⇒ 重试一万次还是 401）⇒ ⇒ ⇒ 通形：**探活必须带形状** ⇒ ⇒ **判据要问内容，不能只看「有没有」**。

③ **⚠️ 读数与权威等级** —— **判据级✔**（本刀 **33 过 / 0 红**：探活 11 条〔形态决定 URL ＋ **与 `telencephalonClient.health()` 逐字同一条路** ＋ 挂住也有答案 ＋ 三种形状 ＋ 影子锁递得出去〕＋ 纯判定 9 条〔四态逐条钉〕＋ 门 13 条〔**旧那条「有上界 ⇒ 最终放行」反过来钉成「没有自动放行」** ＋ **挂住不冻** ＋ **起不来专屏带原话** ＋ **重试再探一次** ＋ **逃生门**〕）｜**编译级✔**（`tsc --noEmit`（**工作树面**）**EXIT=0**；**提交态树与 HEAD 树逐条相同** ⇒ ⇒ **零新增**；eslint（本刀 6 文件）**EXIT=0**）｜**桌面端全量级**（**工作树面** vitest **1865 过 / 30 跳 / 0 红**／213 文件通过 ＋ 7 跳过；**提交态树** **1823 过 / 24 跳 / 0 红** ＋ 那 1 个文件级 PostCSS 失败（**HEAD 树里同样红** ⇒ ⇒ 既存）⇒ ⇒ **零新增红**）｜⚠️ **真机级✘**（这一刀**没上真机** ⇒ ⇒ **不许说「真机已验证」** ⇒ ⇒ 只许说「上一刀的 web 形态与 Tauri 原生形态已取证」）。

④ **⚠️ 仍然欠着的** —— ❶ **真机级整格欠**（这一刀的**新行为**没上过真机：四态屏、逃生按钮、「起不来」原话 ⇒ ⇒ 要重编前端 ＋ 起真壳 ＋ 造一个「端脑面绑不上」的现场）❷ **「没拿到钥匙」这一格的产品口径**（401 时要不要**直接**提示「去设置里检查影子锁」？本刀只画了原话 ＋ 重试）❸ **web 形态没有端脑面可问** ⇒ ⇒ 那一形态**只有** HTTP 形状能判失败 ⇒ ⇒ 「远端大脑永远起不来」时**永远**是「还在启动」＋ 逃生按钮 ⇒ ⇒ **该按形态分流**（待用户拍板）❹ **「停止」那一态**桌面端没有（移动端有 `stoppedByUser`）❺ **父仓状态面闸那 20 处 R10 仍是存量**（**不代修**）❻ **本刀已提交**（父仓 `5f868fae`）—— 共享工作树混着兄弟在飞面 ⇒ ⇒ **逐路径 add**，绝不 `git add -A`。

⑤ **⚠ 圈码：本条占 U+38AA（㢪）** —— 官方口径（父仓 `scripts/check-ledger-codepoint-take.mjs --next`：**落笔前**那一遍才作数 ⇒ ⇒ 桌面端工作树面水位 **U+3892** ⇒ ⇒ 官方候选自 **U+3883** 起）＋ **全树自扫**（**173 本** AGENTS.md，**码位＋字形双查**，逐字计数用 `split().length-1` ⇒ ⇒ **绝不用正则**——加号是量词会数出假零）⇒ ⇒ **负控**：U+3881 命中 **29** 处码位 ＋ **2** 处字形 ⇒ ⇒ 扫描器**不是恒零的假读数** ⇒ ⇒ **U+38A9／U+38AA 全树码位与字形双零** ⇒ ⇒ 本条取 **U+38AA（桌面端）／U+38A9（父仓）**（两枚**互不相同**）⇒ ⇒ 字形由 `String.fromCodePoint()` 生成，**不手打** ⇒ ⇒ 落笔后**再扫一遍** ＋ 复跑父仓 `check-ledger-codepoints.mjs`（dup-codepoint 必须零）与 `check-state-surface.mjs`（**零新增、零条指向本刀**）⇒ ⇒ ⇒ 通形：**「取号 → 落笔 → 再扫」是一段更长的窗口** ⇒ ⇒ 落笔后**还得再扫一遍**才敢说**不撞号**。⚠️ **本刀真撞了一次「取号那一遍不作数」**：第一遍扫的时候 **U+38A8 还是双零** ⇒ ⇒ 落笔前的复扫报它**已被占**（synapse 与端脑两本）⇒ ⇒ **守卫当场中止，一个字都没写进两本账本** ⇒ ⇒ 顺延到 **U+38A9／U+38AA**。

**Updated**: 2026-11-23 (㢂 **「桌面端那道门 —— 而这一刀真正的收获：**端脑面是 Rust 里 spawn 出来的 ⇒ ⇒ 首探**必**落空 ⇒ ⇒ 只探一次就会把「还在启动」误判成「连不上」**（⇒ ⇒ 那正是「失败长得像成功」那一族）」** —— 用户逐字（「大脑启动的loading应该覆盖每一个页面在担保启动前所有页面的接口请求都会报错用户体验很差 为应用增加一个加载过程直到大脑启动」），本条记**这一刀落了什么**、**三处真撞**、**读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-23 | authority=measured | scope=project | source=用户逐字（「大脑启动的loading应该覆盖每一个页面在担保启动前所有页面的接口请求都会报错用户体验很差 为应用增加一个加载过程直到大脑启动」） | 改动：**改** src/components/AppInitializer.tsx〔**等大脑就绪**那道门：`refreshStatus()` **有界重试**（10s 上界／1s 间隔）⇒ ⇒ 期间只画「正在启动大脑…」加载页；**到点就放行**（不把用户锁死）｜ **顺序改成「先等大脑、再查模型配置」**｜ 加载画面分两态（等大脑 vs 查配置）〕｜ **改** src/components/__tests__/AppInitializer.test.tsx〔**新** 3 条（大脑就绪门）＋ 给既有 6 条补 **store 替身**（不装替身 ⇒ ⇒ 真 store 会去打真端脑 ⇒ ⇒ 门一直挡着 ⇒ ⇒ 既有判据全红 ⇒ ⇒ **失败长得像实现坏了**）〕｜ **新** src/lib/__tests__/telencephalonHealthProbe.test.ts〔**3 条**：web 形态打**身份面** `/.well-known/agent.json`／Tauri 形态打**模型面** `/api/telencephalon/status`／探活非 2xx ⇒ ⇒ **原话说出来**〕｜ **新** src/stores/__tests__/telencephalonStoreReadiness.test.ts〔**2 条〕：**探活回 200 ⇒ ⇒ 判就绪**（body 说 `neuron_reachable:false` 也不例外）＋ 探活失败 ⇒ ⇒ 判不可达**并且记下原因**〕｜ **改** src/i18n/zh-CN.json ＋ en-US.json〔**新** `brainStartup` 段：`starting`／`hint`〕 | 读数：**判据级✔**（本刀判据 **14 过 / 0 红**——`AppInitializer.test.tsx` 9 条 ＋ **新** 探活契约 5 条）｜**编译级✔**（`tsc --noEmit` **EXIT=0**；`eslint` **EXIT=0**）｜**桌面端全量级**（vitest **1815 过 / 30 跳 / 0 红**／207 文件通过 ＋ 7 跳过）｜**真机级✔（web 形态那一半）**（同一份 `dist` 跑 `vite preview` ⇒ ⇒ 加载屏原文真机可见 ⇒ ⇒ 探活真打到端脑（web 形态打 `/.well-known/agent.json`）⇒ ⇒ 端脑可达时 identity／memory／tasks／models **全部打到真端脑**（租户 `persona-f65bb9d50407679b`）⇒ ⇒ 端脑不可达时探活 **121ms 内失败** ⇒ ⇒ 到 **10 秒上界** ⇒ ⇒ 转入「检查模型配置中……」⇒ ⇒ 主界面渲染（对话／任务／记忆／能力）⇒ ⇒ **到点让路**成立）｜**真机级✔（Tauri 原生形态那一半）**（**新** release 二进制 `target/release/shadow-desktop.exe`（405 MB，13:46:58）＋ 内嵌脑真起（原生日志：`13:47:37` 启动 ⇒ ⇒ `13:47:55` `telencephalon http listening on http://127.0.0.1:60080`）⇒ ⇒ 前端经 **WebView2 的 CDP** 取证（`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333`）⇒ ⇒ **加载屏原文真机可见**（`ms=995`：「正在启动大脑... 端脑面是后台起来的 —— 这期间页面不请求它（不报错，只等）。」）＋ **探活真的打的是 Tauri 分支**（`GET http://127.0.0.1:60080/api/telencephalon/status`）＋ 冷启动实测 **内嵌脑 `T0+14.4s` 才开始服务**、前端第一发探活 `T0+0.94s` 就打出去 ⇒ ⇒ **探活挂住 ⇒ ⇒ 门一直等到脑真起来（`T0+15.2s` 放行）**） | status=active | supersedes=none

① **✅ 这一刀落了什么** —— ❶ **App 根部多了一道「等大脑就绪」**：`AppInitializer` 是**每一个页面**的根（`/` 那条路由套着 `<AppInitializer><Layout /></AppInitializer>`）⇒ ⇒ 门在这儿 ⇒ ⇒ **每一个页面**都被罩住。❷ **有界重试**（10s 上界／1s 间隔）⇒ ⇒ 内嵌大脑的端脑面是 Rust 里 `tauri::async_runtime::spawn` 出来的 ⇒ ⇒ **首探必然落空** ⇒ ⇒ 只探一次就会误判 ⇒ ⇒ 重试才是对的那一格。❸ **到点让路** —— ⚠️ **这一条已被实测证伪并换掉**（2026-11-23：**上界要靠那一发回来才能执行** ⇒ ⇒ 探活挂住 ⇒ ⇒ 那个 10 秒上界**从没被执行过** ⇒ ⇒ 脑若真起不来 ⇒ ⇒ 门**永远转圈**）⇒ ⇒ 现在改成**四态**：**还在启动**／**起不来**（带系统原话 ＋ 重试）／**没拿到钥匙**／**就绪** ⇒ ⇒ 过了逃生窗口给「不等了，进入」（**用户自己**点）⇒ ⇒ 详见 U+38AA 条。

② **⚠️ 七处真撞（❶❷❸ 这一刀自己撞出来的；❹❺❻❼ 是**真机取证**撞出来的）** —— ❶ **「等大脑」与「问模型配置」有顺序**：先问 ⇒ ⇒ 问到一个还没起来的脑 ⇒ ⇒ 判成「问不到」⇒ ⇒ **永远不踢去向导** ⇒ ⇒ 用户明明没配模型却没人提醒 ⇒ ⇒ ⇒ 所以改成**先等大脑就绪、再查模型配置**（而且「设置向导做完了没」那一格**不等大脑** —— 第一次装机时用户该去的是向导，不是干等）。❷ **判据自己会骗人**：我第一版判据把探活做成「一个挂起的 promise」⇒ ⇒ 而**路由变化那条 effect 也会探一次** ⇒ ⇒ 挂起的是**两个** ⇒ ⇒ 我只放行了最后一个 ⇒ ⇒ **第一个永远挂着** ⇒ ⇒ 门永远不放行 ⇒ ⇒ **失败长得像功能坏了** ⇒ ⇒ ⇒ 探针读数（`probes=2`）把它逮住 ⇒ ⇒ 改成「挂起的探活是**数组**，放行全部」＋ 状态更新必须包在 `act` 里。❸ **「等大脑」在两种形态里等的是不同的东西**：web 形态没有 sidecar ⇒ ⇒ 那道门等的是**远端端脑**（网络往返）⇒ ⇒ 而 Tauri 形态等的是**内嵌端脑**（Rust 里 `spawn` 出来的进程）⇒ ⇒ 「首探落空」的成因**不是同一个** ⇒ ⇒ ⇒ 通形：**一道门要两条读数**：端脑**可达**时验「会放行」，端脑**不可达**时验「会到点放行」⇒ ⇒ 而「首探落空后重试几次才成功」这一格**只属于内嵌脑那条路** ⇒ ⇒ web 形态上**验不到**它（探活只打了 2 次并发）⇒ ⇒ ⇒ **不许拿一种形态的读数替另一种形态背书**。❹ **「就绪」这个词在两种形态下指的是不同的面**：web 形态探的是**身份面**（`/.well-known/agent.json`）⇒ ⇒ Tauri 形态探的是**模型面**（`/api/telencephalon/status`）⇒ ⇒ 而 store 的口径是「**探活回 200 就叫就绪**」（**不看** `neuron_reachable`）⇒ ⇒ 于是一台**脑活着但一个模型都没配**的机器上，那道门**照样秒放行**（后面「检查模型配置」那一格才去说「没配模型」）⇒ ⇒ ⇒ 通形：**「等大脑就绪」这四个字必须说清「等的是哪个面」** ⇒ ⇒ 真机读数也必须带形态。❺ **原生形态里「门没递钥匙」长得像「脑没起来」**：Tauri 的 IPC **按 origin 授权** ⇒ ⇒ 我把窗口导航到 `http://127.0.0.1:1420`（配置里的 devUrl 是 `http://localhost:1420`）⇒ ⇒ `invoke('get_admin_token')` **被拒** ⇒ ⇒ 前端**拿不到钥匙** ⇒ ⇒ 探活一律回 **401** ⇒ ⇒ 看着像「脑起不来」⇒ ⇒ 真相是**钥匙压根没递上** ⇒ ⇒ ⇒ 通形：**原生形态取证必须用配置里那个 origin** ⇒ ⇒ 否则会把「钥匙没递上」读成「服务没起来」。❻ **`cargo build --release` 出来的 Tauri app **走的是 devUrl** ⇒ ⇒ 它要 dev server 才开得了**：Tauri 的环境变量（`TAURI_ENV_*`）是 **`tauri` CLI** 打的 ⇒ ⇒ 裸 `cargo build` **没打** ⇒ ⇒ 二进制以为自己在 dev 模式 ⇒ ⇒ 于是去加载 `devUrl` ⇒ ⇒ 没有 dev server 就是一张 ERR_CONNECTION_REFUSED ⇒ ⇒ ⇒ 通形：**原生形态取证＝「真原生壳」＋「同一份 src 由 dev server 供」** ⇒ ⇒ 前端源码同一份（不是另一份构建）⇒ ⇒ 而壳那一侧（内嵌脑 boot、端口绑定、IPC origin 授权）**是真的新二进制**。❼ **「到点让路」的上界在探活挂住时形同虚设**：原生冷启动实测 —— app 起于 `T0`，前端 `T0+0.94s` 打出第一发探活 ⇒ ⇒ 那时**端口还没在服务** ⇒ ⇒ 那一发**挂住**（不是失败）⇒ ⇒ 重试循环卡在那一发上 ⇒ ⇒ **10 秒上界根本没轮到检查** ⇒ ⇒ 直到 `T0+14.4s` 内嵌脑开始在 60080 上服务 ⇒ ⇒ 挂住的那几发才一起回 **200** ⇒ ⇒ `T0+15.2s` 门放行（路由切到 `/conversation`）⇒ ⇒ ⇒ 通形：**上界要靠那一发回来才能执行** ⇒ ⇒ 「到点让路」是**许诺**，不是**保证** ⇒ ⇒ 而用户逐字要的是「**直到大脑启动**」⇒ ⇒ 这条恰好是用户要的那件事（等到脑真起来）⇒ ⇒ 只是**上界不是保证** ⇒ ⇒ 要不要给探活加**自带超时**（让上界真的生效，代价是可能放行一个还没起来的脑）⇒ ⇒ **产品口径待用户拍板**。

③ **⚠️ 读数与权威等级** —— **判据级✔**（**9 过 / 0 红**：新 3 条＝❶ 大脑没起来 ⇒ 页面**不渲染** ＋ 加载文案在场 ❷ 大脑起来 ⇒ 放行 ❸ 探活一直不通 ⇒ **有上界** ⇒ 最终放行（且断言**重试过**））｜**编译级✔**（`tsc --noEmit` **EXIT=0**；`eslint` **EXIT=0**）｜**全量级✔**（vitest **1815 过 / 30 跳 / 0 红**——上一刀是 1812 ⇒ ⇒ 正好 **+3**）｜**真机级✔（web 形态那一半）**（同一份 `dist` ＋ `vite preview` ＋ 真端脑（三星那颗经 `adb forward` 透到 PC）：❶ **加载屏原文真机可见**——「正在启动大脑... 端脑面是后台起来的 —— 这期间页面不请求它（不报错，只等）。」❷ **探活真打到端脑**（web 形态 `GET /.well-known/agent.json`）⇒ ⇒ 端脑**不可达**时探活 **121ms 内失败**（不是超时，是**连不上**）❸ 到 **10 秒上界** ⇒ ⇒ 转入「**检查模型配置中……**」⇒ ⇒ 随后主界面渲染（对话／任务／记忆／能力）⇒ ⇒ **到点让路**成立 ❹ 端脑**可达**时 resource-timing 显示 identity／memory／tasks／models **全部打到真端脑**，租户 `persona-f65bb9d50407679b`）❺ **端脑同时服务两条探活路**（真机直打）：`GET /api/telencephalon/status` 回 **200**，body 是 `{neuron_reachable:false, actual_models_count:0, available_models:[]}` ⇒ ⇒ **这台设备一个模型都没配** ⇒ ⇒ 按 store 口径「回 200 就算就绪」⇒ ⇒ 那道门**照样秒放行** ⇒ ⇒ ⇒ 同一句「就绪」在两种形态下**指向不同的面** ⇒ ⇒ **不许拿一种形态的读数替另一种形态背书**｜**真机级✔（Tauri 原生形态那一半）**（❶ **加载屏原文真机可见**（`ms=995`：「正在启动大脑... 端脑面是后台起来的 —— 这期间页面不请求它（不报错，只等）。」）❷ **探活真的打的是 Tauri 分支**：`GET http://127.0.0.1:60080/api/telencephalon/status` ⇒ ⇒ 门开着时 **4 发全 200**（`ms=590`～`610`）❸ 门没递上钥匙时（**401**）**重试严格 1s 一跳**（`ms=1372/2386/3407/4424/5439/6458/7475/8492/9521/10541`）❹ **冷启动**：内嵌脑 `T0+14.4s` 才开始服务，前端第一发探活 `T0+0.94s` ⇒ ⇒ 那一发**挂住** ⇒ ⇒ 门一直等到脑真起来（`T0+15.2s` 放行 ⇒ ⇒ 侧栏「连接中」→「已连接」）❺ 真原生窗口截图存证：画出对话／任务／群组／能力与脑里真会话（14 条消息）｜⚠️ **前端那半是 dev server 供的**（`cargo build` 不带 Tauri 环境变量 ⇒ ⇒ 走 devUrl）⇒ ⇒ **壳那一侧是真的新二进制**）｜⚠️ **仍欠**：**「首探落空后重试几次才成功」**那一格（探活**挂住** ⇒ ⇒ 量到的是「卡在那一发上」）⇒ ⇒ **不许说「桌面端已验证」**（只许说「桌面端 web 形态与 Tauri 原生形态都已取证」）｜**真机级✔（移动端那一半）**（三星 SM-F946U 冷启动：整屏只有大脑启动中那一屏 ⇒ ⇒ **页面一个都没渲染** ⇒ ⇒ 12:12:45 脑起来才放行 ⇒ ⇒ 真对话页渲染出来）。

④ **⚠️ 仍然欠着的** —— ❶ **真机级还欠的那一格是「首探落空后重试几次才成功」**（原生形态上那一格量出来的是「**卡在那一发上**」——探活**挂住** ⇒ ⇒ 不是「失败后重试」⇒ ⇒ 要量它得等一个**快速失败**的脑；原生那一格**已取证**：加载屏原文可见 ⇒ ⇒ 探活打 Tauri 分支 ⇒ ⇒ 门一直等到脑真起来）⚠️ **契约已钉住**（**新** 5 条判据：形态决定探活 URL ＋ 回 200 即就绪）⇒ ⇒ **产品口径待用户拍板**：要不要给探活加自带超时（让 10 秒上界真的生效）❷ **原句说「起不来」的专屏没有 —— 这一刀补上了**（2026-11-23：四态 ＋ 端脑面 conflict／failed 的**系统原话** ＋ 「重试」按钮）⇒ ⇒ 详见 U+38AA 条❸ **web 构建**没有 sidecar ⇒ ⇒ 「问不到」是常态 ⇒ ⇒ 这道门对它来说是 10s 的等待（到点放行）⇒ ⇒ 该不该按形态分流，**待用户拍板** ❹ **本刀已提交**（父仓 `dcfa9f22`）。

⑤ **⚠ 圈码：本条占 U+3882（㢂）** —— 官方口径（父仓 `scripts/check-ledger-codepoint-take.mjs --next`）＋ **全树自扫**（**165 本** AGENTS.md，**码位＋字形双查**，逐字计数用 `split().length-1` ⇒ ⇒ **绝不用正则**）⇒ ⇒ **U+3882 全树双零** ⇒ ⇒ 字形由 `String.fromCodePoint(0x3882)` 生成，**不手打** ⇒ ⇒ 落笔后复跑 `check-ledger-codepoints.mjs`（dup-codepoint 必须零）与 `check-state-surface.mjs` ⇒ ⇒ 通形：**取号那一遍的读数不作数，只有落笔前那一遍作数**。


**Updated**: 2026-11-23 (㡹 **「桌面上一个 `<video>` 都没有 —— 而这一刀真正的收获：**两处来源，一处渲染**（聊天里的工具产物 ＋ 资源页里的条目 ⇒ ⇒ 走**同一个组件** ⇒ ⇒ 两处永远说同一件事）」** —— 用户逐字（「聊天记录和文件库中无法播放视频」），本条记**这一刀落了什么**、**三处真撞**、**读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-23 | authority=measured | scope=project | source=用户逐字（「聊天记录和文件库中无法播放视频」） | 改动：**新** src/components/chat/VideoAttachment.tsx〔**唯一一份**视频组件：按 artifactId 走 `documentsClient.download()` 取**裸字节** ⇒ ⇒ 造 blob object URL ⇒ ⇒ `<video controls preload="metadata">`；没有归档才退回直链；取不回 ⇒ ⇒ **原话说出来**（不是一块永远黑着的框）；卸载时 `revokeObjectURL`〕｜ **改** src/lib/clientTools.ts〔**新** `GeneratedVideoAttachment` ＋ `videoAttachmentOf(result)`（artifactId 优先于 url；认不出／processing ⇒ ⇒ `null`）〕｜ **改** src/components/chat/ToolCallMessageCard.tsx〔`const video = videoAttachmentOf(call.result)`；`displayOutput` 把它计入抑制条件 ⇒ ⇒ 原始 JSON 不再甩给用户；渲染 `tool-call-video` 区块〕｜ **改** src/pages/ResourcesPage.tsx〔**新** `previewId` state；视频／图片条目加「看」按钮（`resource-preview-` ＋ 文档 id）；条目下方内联预览（视频走 `VideoAttachment`，图片另写 `ResourceImagePreview`：取字节 ⇒ blob URL，取不回说原话）〕｜ **改** src/i18n/zh-CN.json ＋ en-US.json〔`resources.preview`／`resources.previewFailed`；**新** `video` 段（`loading`／`inline`／`unavailable`／`noSource`）〕｜ **新** src/lib/__tests__/clientTools.videoAttachment.test.ts〔**4 条**〕｜ **新** src/components/chat/__tests__/videoAttachment.test.tsx〔**3 条**〕｜ **改** src/pages/__tests__/ResourcesPage.test.tsx〔**新** 3 条〕 | 读数：**判据级✔**（新判据 **7 过 / 0 红** ＋ `ResourcesPage.test.tsx` **14 过 / 0 红**）｜**编译级✔**（`tsc --noEmit` **EXIT=0**；`eslint`（本刀 7 文件）**EXIT=0**）｜**全量级✔**（vitest **1812 过 / 30 跳 / 0 红**／207 文件通过 ＋ 7 跳过）｜**真机级✔（web 形态那一半）**（同一份 `dist` 跑 `vite preview` ⇒ ⇒ 资源页从**真端脑**列出 `fixture.mp4`（artifact／114.1 KB／video/mp4）⇒ ⇒ 点「看」⇒ ⇒ 预览面板 `resource-preview-panel-<id>` 打开、标题「生成视频（可播放）」⇒ ⇒ `<video>` 挂载且 **src 是 blob URL** ⇒ ⇒ blob **116,800 字节**、头 `00 00 00 20 66 74 79 70 69 73 6f 6d`（ftypisom）**真 MP4**、content 请求 **d=186ms** ⇒ ⇒ Edge 里 `rs=4`／`dur=4`／`480×360`／`currentTime 0.01→3.72→4.0` ⇒ ⇒ **真解码并播完整段**）｜⚠️ **真机级欠（聊天里那块工具视频）**（要真起一次 `generate_video`） | status=active | supersedes=none

① **✅ 这一刀落了什么** —— ❶ **聊天里的工具视频真的能播**：`generate_video` 成功、归档之后，对话里**不再只有 report 那一行字** ⇒ ⇒ 全仓**第一个** `<video>` 出现在聊天里 ⇒ ⇒ 归档过的那份**按 artifactId 取字节**（CDN 直链有时效 ⇒ ⇒ 归档那份永不过期）。❷ **资源页（桌面的文件库）的条目能就地看**：视频与图片都多一个「看」⇒ ⇒ 预览**内联在条目下方**（不跳页、不弹窗）⇒ ⇒ 用户不用离开列表。❸ **只有一份播放器**：`VideoAttachment` 被聊天工具卡与资源页**共用** ⇒ ⇒ 两处永远说同一件事（抄第二份迟早漂）⇒ ⇒ 桌面端的 `videoAttachmentOf` 与移动端的 `videoSourceOfToolResult` **同构**（两端各写一份 ⇒ ⇒ 必漂 ⇒ ⇒ 口径写成同一句）。

② **⚠️ 三处真撞（这一刀自己撞出来的）** —— ❶ **「给一块东西」与「给一块点得开的东西」是两件事**：`processing` 形状（还在生成）⇒ ⇒ **不给可点的块**（点不开的块比没有块更糟）⇒ ⇒ `videoAttachmentOf` 认不出就返回 `null`。❷ **取不回必须说真话**：字节取不回来时 ⇒ ⇒ **原话说出来**（`role="alert"` ＋ 服务端那句话）⇒ ⇒ **不许**留一个永远黑着的框假装在播 ⇒ ⇒ 三态都画（转圈／原话／播）。❸ **「`<video>` 挂上了」与「画面真解码」是两件事**：判据能断言 `readyState`／`currentTime`，但真机上**宿主浏览器可以合法地推迟媒体加载**（标签页 hidden ⇒ ⇒ `readyState=0`／`networkState=2`）⇒ ⇒ 「看起来不播」既可能是**产品坏了**，也可能是**宿主在推迟** ⇒ ⇒ ⇒ 必须先把这一族分开（让页面可见：`Emulation.setFocusEmulationEnabled` ＋ `Page.bringToFront` ⇒ ⇒ `visibilityState` hidden→visible ⇒ ⇒ **立刻**正常解码）⇒ ⇒ 而本机 Chrome 进程表里**没有 `media.mojom.MediaService`** ⇒ ⇒ 连手工造的 `<video>` 都不加载 ⇒ ⇒ 那是**本机环境**，不是产品缺陷 ⇒ ⇒ ⇒ 通形：**「播放不出来」要分三层**：**字节取到了吗**／**元素挂上了吗**／**宿主允许解码吗** ⇒ ⇒ 三层各要一条读数。

③ **⚠️ 读数与权威等级** —— **判据级✔**（`clientTools.videoAttachment` **4 条** ＋ `videoAttachment` **3 条** ⇒ ⇒ **7 过 / 0 红**；`ResourcesPage.test.tsx` **14 过 / 0 红**）｜**编译级✔**（`tsc --noEmit` **EXIT=0**；`eslint` 本刀 7 文件 **EXIT=0**）｜**全量级✔**（vitest **1812 过 / 30 跳 / 0 红**）｜**真机级✔（web 形态那一半）**（同一份 `dist` ＋ `vite preview` ＋ 真端脑：❶ 资源页从**真端脑**列出 `fixture.mp4`（artifact／114.1 KB／video/mp4）❷ 点「看」⇒ ⇒ 预览面板 `resource-preview-panel-<id>` 打开、标题「生成视频（可播放）」❸ `<video>` 挂载且 **src 是 blob URL** ⇒ ⇒ blob **116,800 字节**、头 `00 00 00 20 66 74 79 70 69 73 6f 6d`（ftypisom）**真 MP4**（不是海报、不是空壳）❹ content 请求 **d=186ms** ❺ Edge 里 `rs=4`／`dur=4`／`480×360`／`currentTime 0.01→3.72→4.0` ⇒ ⇒ **真解码并播完整段**）｜⚠️ **真机级欠（聊天里那块工具视频）**（要真起一次 `generate_video` 看那块卡亮起来——这一格**还没验**）｜⚠️ **真机级欠（Tauri 原生形态）**（Rust release 构建未完成 ⇒ ⇒ 原生壳里的同一份前端没在原生形态下跑过）｜**真机级✔（移动端那一半）**（三星 SM-F946U：资料库点播放 ⇒ ⇒ 画面真解码 ＋ 系统音频栈 `event:started` ⇒ ⇒ **移动端那一格已验证**）。

④ **⚠️ 仍然欠着的** —— ❶ **真机级还欠的那一格是聊天里那块工具视频**（要真起一次 `generate_video`，看那块卡真的亮起来、真的能拖进度——**资源页那一格已取证**：web 形态从真端脑取回真 MP4 并播完整段；移动端**已取证**：SM-F946U 上资料库点播放）⚠️ **前置是设备配置**：`generate_video` 走**云模型档** ⇒ ⇒ 要端脑配好带凭据的云视频模型 ⇒ ⇒ 而这台三星端脑 `actual_models_count:0`（**一条模型都没配**）⇒ ⇒ 这一格**在这台设备上跑不出来** ⇒ ⇒ 它是**设备配置缺口**，不是代码缺口 ⇒ ⇒ 待端脑配好云视频模型后补验｜❹ **原生形态的资源页那一格也欠**：原生那颗脑的**文档面写入 500** —— `Storage error: lance insert document: Append with different schema: `embedding` should have type fixed_size_list:float:1536 but type was fixed_size_list:float:384` ⇒ ⇒ 这台机器的**海马体存储维度漂移**（另一个子系统）⇒ ⇒ 文档列表空 ⇒ ⇒ **没有可点的条目** ⇒ ⇒ 那一格**欠在存储漂移上**，待那把刀收口后补验❷ **桌面端聊天历史里的工具视频**不会重建（桌面端**零**「从轮文本重建工具卡」的代码 ⇒ ⇒ 端脑历史只有 role＋text）⇒ ⇒ 工具视频**只在本次会话里**亮着 ⇒ ⇒ 那是**服务端协议层**的更大一刀，本刀**不碰**。❸ **本刀已提交**（父仓 `dcfa9f22`）。

⑤ **⚠ 圈码：本条占 U+3879（㡹）** —— 官方口径（父仓 `scripts/check-ledger-codepoint-take.mjs --next`）＋ **全树自扫**（**169 本** AGENTS.md，**码位＋字形双查**，逐字计数用 `split().length-1` ⇒ ⇒ **绝不用正则**）⇒ ⇒ **U+3879 全树双零** ⇒ ⇒ 字形由 `String.fromCodePoint(0x3879)` 生成，**不手打** ⇒ ⇒ 落笔后复跑 `check-ledger-codepoints.mjs`（dup-codepoint 必须零）与 `check-state-surface.mjs` ⇒ ⇒ 通形：**取号那一遍的读数不作数，只有落笔前那一遍作数**。


**Updated:** 2026-11-18 (㟃 **「桌面端：对话与 A2UI 合成**一个页面** —— 摘掉那块走 A2A 的独立面板，A2UI 只剩 AG-UI 一条承载；摘的是重复的承载，不是能力」** —— 承 父仓 U+37B3 条（移动端单页那一刀）⑦❷＋ 用户「开始桌面端改造吧」，本条记**桌面端这一侧落了什么**、**真变异**、**读数**，以及**仍然欠着的**；父仓那条另落：U+37C2（㟂）)

> 信封：epoch=2026-11-18 | authority=measured | scope=project | source=用户指令（「开始桌面端改造吧」）＋ 承 父仓 U+37B3 条 ⑦❷ ｜ 改动：桌面端（**删** src/components/chat/A2uiPanel.tsx〔删除前工作树字节快照存父仓 .local/a2ui-panel-removed-backup/，sha256 7D7BAEABA63D48B6 —— 本文件有兄弟会话未提交的 v1.0 升级 ⇒ 快照不丢在飞面〕＋ **删** src/components/chat/__tests__/a2ui.abort.test.tsx〔纯面板套件；abort 机制有 src/lib/__tests__/abort.test.ts 独立覆盖〕＋ **改** src/pages/ConversationPage.tsx〔摘面板 import ＋ showA2ui ＋ toggle 行＋按钮 ＋ 条件渲染；**内联承载（A2uiOpsSurface ＋ onA2uiSurface ＋ msg.a2ui_surface）一字不动**〕＋ **改** src/components/chat/__tests__/a2ui.test.tsx〔八条面板挂载用例删；两条「空/非空面可判」**改挂共享渲染器保留**＋协议纯文本保留〕＋ **改** src/components/chat/__tests__/a2ui.live.test.tsx〔面板挂载活体条删；agents 视图与 401 两条客户端级直调**保留**〕＋ **改** src/lib/abort.ts〔头注释摘面板 bullet，机制保留〕＋ **改** src/i18n/zh-CN.json ＋ en-US.json〔删 surface.a2ui ＋ surface.agents 两把面板专属死键〕）＋ 父仓（**新** scripts/check-desktop-single-a2ui-carrier.mjs ＋ **改** ci.yml〔desktop-build 接两步〕＋ **改** scripts/check-a2ui-session-identity.mjs〔桌面腿退场〕＋ **新** docs/superpowers/architecture/2026-11-18-desktop-single-page-a2ui-agui.md ＋ 本条——父仓那条另落：U+37C2）｜ 读数：新闸 **8/8**（自检 **17/17**）＋ 五道真文件真变异（各恰好面板族红 ＋ 还原 sha256 逐字一致）＋ 会话身份闸 **0 红**（自检 **10/10**）＋ 移动端闸 **8/8**（不回归）＋ wire 闸 **8/8**（a2uiClient.ts 保留 ⇒ W7 成立）＋ 桌面 tsc --noEmit **0 error** ＋ eslint 触及 5 文件 **0** ＋ 全量 vitest **1790 过 / 1 红 / 24 跳**（1 红＝**存量**跨端措辞漂移「端脑…vs 大脑…」，零命中本刀） | status=active | supersedes=none

① **✅ 桌面端的三条承载只剩一条** —— ❶ AG-UI 内联（面画在它被点名的那句话下面，**记会话**）＝**唯一承载**；❷ 独立 A2A 面板（顶部另一块、自带视图切换、**不记会话**：每次请求现造 messageId）＝**本刀摘除**；❸ 客户端工具画的内联面（`show_a2ui_surface` 取数走 A2A）＝保留（与移动端同一笔债：端脑给工具结果挂 `a2ui_operations` 是端脑侧下一刀）⇒ ⇒ `a2uiClient.ts` 因此保留 ⇒ wire 闸 W7「桌面 /a2a 仍在」继续成立。

② **✅ 能力零损失（与移动端同构的三条）** —— 面板只有 tasks/agents 两个视图；端脑 AG-UI 路用同一套 `a2ui::render_view` 产出同样两个视图（wire 闸 W6 钉）；关键词兜底生效（说「我的任务」就出面）⇒ ⇒ 内联那条**还记会话** ⇒ ⇒ 摘的是重复，净收益。

③ **✅ 新闸八条（父仓 scripts/check-desktop-single-a2ui-carrier.mjs）** —— **五条负控**（M1 对话页不许挂面板／M2 面板文件不许在〔现名＋复活别名 a2ui_panel.tsx／Agent2UIPanel.tsx〕／M3 面板模式 provider 零命中／M4 开关按钮族全仓零命中／M8 面板族标识符跨全仓 .ts/.tsx 零命中）＋ **三条正控**（M5 AG-UI 内联三跳／M6 `AGUI_KNOWN_EVENT_TYPES` 块内认得 ACTIVITY_SNAPSHOT〔块判定不是裸词〕／M7 内联面不另说会话身份）⇒ ⇒ 负控扫源跳 `.` 开头目录 ⇒ `.mimosa` hook-state 基线不进判读面（实测：grep 看得见、闸看不见）。

④ **✅ 真文件上的真变异（五道，各恰好面板族红）** —— ❶ 真 ConversationPage 加回面板 import ⇒ **M1＋M8**；❷ 从快照恢复面板文件本体 ⇒ **M2＋M8×2**；❸ 真 types.ts 块内删 ACTIVITY_SNAPSHOT ⇒ **恰好 M6**；❹ 真 a2uiActivity.ts 字面量改名 ⇒ **恰好 M5**；❺ 真 A2uiToolSurface.tsx 塞面板族标识符 ⇒ **恰好 M8** ⇒ ⇒ 五次还原 sha256 逐字一致（8771EB2C…／AC7E02D1…／67A2288C…／E8023649…）⇒ 闸面回 **8/8**。⚠️ 变异前闸对着「面板还在」的真树跑过 ⇒ **4/8 红** ⇒ 「闸有牙」先于摘面板成立。

⑤ **⚠️ 自曝一处** —— 大文件的字节级搬运（快照＋真变异还原）走「Read→手工转写→Write」**连坏三次**（两次写出残缺内容＋cp 被 Mimosa 拦）⇒ 最终 `node copyFileSync`（sha256 两侧一致）才作数 ⇒ ⇒ **大文件搬运一律走 node，不走手工转写**（与父仓 U+37B8 条 ⑥「限行读＋整文件写回」同族）。

⑥ **⚠️ 仍然欠着的** —— ❶ **真桌面那一格未验**（测试级＋闸级 ⇒ 不许说「桌面真机已验证」）；❷ **活体 DOM 证据随面板退场**（原 live「面板把活的字节画成 DOM」删了 ⇒ 内联承载的活体画格欠着）；❸ 客户端工具取数归位（端脑侧下一刀，两端共用）；❹ **未提交**（用户未要求；共享工作树兄弟在飞面大）⇒ ⇒ 圈码闸的**索引面／提交树面**那 8 条红是**存量**（别人的枚举引用了兄弟尚未落库的桌面端码位）⇒ ⇒ **工作树面零违规**。

⑦ **⚠ 圈码：本条占 U+37C3（㟃）** —— 官方口径（--next：桌面端候选 U+37C2 起）＋ 逐字扫 **28 本** AGENTS.md（全 iBLOC 树，工作树面）⇒ **U+37C3 全局零命中**、高于桌面水位（U+37C1）＋ 与父仓那枚（U+37C2）互不相同 ⇒ 字形由 String.fromCodePoint(0x37C3) 生成（roundtrip 验过），不手打。

**Updated:** 2026-11-18 (㟁 **「桌面端这一侧只落一行：`model_dir: None` **显式不挪窝** —— 模型库的默认落点（`$HOME/.neuron/models`）在桌面上是可写的 ⇒ 已下载的模型库一个字节都不动；而「显式写 None」本身是闸钉着的形状」** —— 承 父仓 U+37BD 条（本地模型下载那一刀：`EmbeddedConfig` 新增 `model_dir` 字段），本条记**落点**、**为什么不挪窝**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-18 | authority=measured | scope=project | source=父仓 U+37BD 条（本地模型下载那一刀）｜ 改动：桌面端（**改** `src-tauri/src/lib.rs` 一行：`EmbeddedConfig` 构造补 `model_dir: None`）｜ 读数：桌面 `cargo check --lib`（src-tauri）**零 error** ＋ 父仓新闸 **7/7**（N5 钉着这一行的形状——缺了它就是「谁把桌面默认改成挪窝，历史下载全部变成没下载」） | status=active | supersedes=none

① **✅ 落点与理由** —— neuron 那一刀给 `encephalon::EmbeddedConfig` 加了 `model_dir: Option<PathBuf>` 字段（宿主可指定本地模型库落点；手机侧从 `data_dir` 派生，因为 Android 进程没有 `$HOME`）⇒ ⇒ 桌面构造点必须显式表态：**None**。桌面进程有 `$HOME` ⇒ 默认落点 `~/.neuron/models` 可写 ⇒ 既有模型库不挪窝（挪了＝历史下载全部「变成没下载」＝失败长得像成功）。⚠️ 父仓闸 N5 钉着这一行：不是「可写可不写」，是**必须显式写 None**。

② **⚠️ 仍然欠着的** —— ❶ **桌面下载面板没有两段式**（LocalEnginePanel 不认 `recommended` ⇒ 老模型照样混在推荐档）⇒ 另一刀；❷ 真机／真上游那一格与本刀无关，不占。

③ **⚠ 圈码：本条占 U+37C1（㟁）** —— 承 父仓 U+37BD 条的取号（逐字扫十二本账本 ⇒ U+37C1 全局零命中 ＋ 高于本账水位 U+37A4；⚠️ U+37C0 已被兄弟在飞面占着 ⇒ 顺延跳过）⇒ 字形由 String.fromCodePoint() 生成，不手打。

**Updated:** 2026-11-17 (㞤 **「桌面端这一侧 —— AG-UI 流里那块面**认得、**取得出**、**画在它被点名的那句话下面**；而归约器**不许吞掉** activity（吞掉＝面静默消失＝失败长得像成功）」** —— 承影仓 U+37A1 条（AG-UI 承载 A2UI 那一族）＋ 用户裁决逐字（「agui 主要是对用户 和 agent 间无关」／「多种协议尽量都要兼容 所以保留 a2a」），本条记**落点**、**判据与真变异**、**读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-17 | authority=measured | scope=project | source=影仓 U+37A1 条（AG-UI 承载 A2UI 那一族）＋ 用户裁决逐字（「agui 主要是对用户 和 agent 间无关」＋「多种协议尽量都要兼容 所以保留 a2a」） ｜ 改动：桌面端（**新** `src/lib/agui/a2uiActivity.ts`（官方字面量 ＋ 提取器 ＋ surfaceId 取法）＋ **改** `src/lib/agui/types.ts`（认得 `ACTIVITY_SNAPSHOT` ＋ 活动记录形状）＋ **改** `src/lib/agui/protocol.ts`（归约器收着 activity，**不许吞掉**）＋ **改** `src/lib/agui/driver.ts`（交出 `a2ui_surface`）＋ **改** `src/lib/agui/conversationTurn.ts`（把它交给界面那一层）＋ **改** `src/types/index.ts`（消息上挂面）＋ **改** `src/components/chat/A2uiToolSurface.tsx`（**新** `A2uiOpsSurface`）＋ **改** `src/pages/ConversationPage.tsx`（面画在**那条消息下面**）＋ **新** `src/lib/agui/__tests__/aguiA2uiActivity.test.ts`（8 条）＋ **新** `src/lib/agui/__tests__/fixtures/agui_activity_v1.json`（契约副本））｜ 读数：新增判据 **8/8 绿** ＋ `tsc --noEmit` **exit 0**（0 错）＋ 全量 vitest **1 failed / 203 passed / 5 skipped（209 文件）｜ Tests 1 failed / 1799 passed / 25 skipped（1825）** ⇒ ⇒ 那 1 红是**跨端措辞漂移**（两端文案文件都在别人在飞面 ⇒ ⇒ **零命中本刀文件**）｜ 闸：影仓 **64 道闸全跑：52 绿 / 9 红 / 3 判不了 / 0 超时** ⇒ ⇒ 新闸 **绿** ＋ 余下 9 道红**零命中本刀** | status=active | supersedes=none

① **✅ 落点** —— ❶ `src/lib/agui/a2uiActivity.ts`（**新**）：官方字面量 `a2ui-surface` ＋ `a2ui-surface-`（**逐字照抄官方那一处**，不手打）＋ `a2uiOpsFromEvent()`（三档读数：不是 activity ⇒ null；别的 activity ⇒ null；**形状不对 ⇒ 抛**）＋ `a2uiSurfaceIdOf()`（取法照官方顺序）。❷ `types.ts` 认得 `ACTIVITY_SNAPSHOT`（**不认 ⇒ 那条 activity 被当成「不认识」⇒ ⇒ 面静默消失**）＋ `protocol.ts` 的归约器**收着** activity（**不许吞掉**：与 CUSTOM 同一纪律）＋ `driver.ts` 交出 `a2ui_surface` ＋ `conversationTurn.ts` 交给界面。❸ **界面那一格**：`A2uiOpsSurface`（官方 SDK 渲染器）＋ 页面在**那条消息下面**画出面（不是顶部面板、不是另开一页）＋ 「只有面、没有话」那一轮**也落一条消息**（否则面无处安放 ⇒ ⇒ 用户什么都看不到）。

② **✅ 判据与真变异** —— ❶ **新** `src/lib/agui/__tests__/aguiA2uiActivity.test.ts` **8 条**：契约逐字是那五个字段／ops **逐字**取出（零翻译）／不是 activity 与别的 activity 都**不碰**／形状不对**响亮地拒**（含 v0.8 旧信封）／归约器**不许吞掉**／**官方 SDK 收下这份契约 ⇒ 面真的存在**／driver 交出 `a2ui_surface`／别的 activity 不画 ⇒ ⇒ **8/8 绿**。❷ **M2**（把 `ACTIVITY_SNAPSHOT` 从已知事件类型里删掉）⇒ ⇒ 桌面 **2 条当场红**（归约器那条 ＋ driver 那条）＋ 父仓那道闸 **1 条红**（W4）⇒ ⇒ 这一格正是「**面静默消失**」那个形状 ⇒ ⇒ 还原后 sha256 **67A2288C… 逐字一致**、**8/8 回到绿**。

③ **⚠️ 仍然欠着的** —— ❶ **真机那一格仍空**（设备未授权）⇒ ⇒ 「桌面上真能画出这块面」**未验**。❷ **真上游仍打不动**（无 key ⇒ 官方 401）⇒ ⇒ 官方**服务端**那一格没法在官方服务上验。❸ **发布链那一格**：本刀**没改** CI。❹ 全量 vitest 那 **1 条红**（**跨端措辞漂移**：桌面「端脑这次没有画界面。」vs 移动「大脑这次没有画界面。」）⇒ ⇒ **两份文案文件都在别人在飞面** ⇒ ⇒ **只报告不代修**。❺ 本刀**未提交** ⇒ ⇒ 只读提交树面的那道闸**仍红**。

④ **⚠ 圈码：本条占 U+37A4（㞤）** —— 落笔前**逐字重扫**六本账本 ⇒ ⇒ 桌面端工作树面水位 **U+379F**、**提交树面**水位 **U+357B** ⇒ ⇒ 取 **U+37A4**（桌面端）／**U+37A1**（父仓）／**U+37A2**（移动端）／**U+37A3**（端脑）—— 四枚**互不相同**、各自高于自己那一本的水位、提交树面也零命中 ⇒ ⇒ 字形由 `String.fromCodePoint()` 生成，不手打。

**Updated:** 2026-11-17 (㞟 **「桌面端那一笔老债 —— **撒出去的 `any`**：`A2UI_CATALOGS` 声明成 `readonly Catalog<any>[]` ⇒ ⇒ 调用点只好再强转一次 ⇒ ⇒ 那个 `any` 是**上一刀带进来的**，而**真上界其实存在**（两个目录里的组件实现都是 `ComponentApi` 的子类型）⇒ ⇒ 这一刀把 `any` 收掉；顺带把**跨端措辞漂移**那条红**查清归属**（不是本刀引入，也不是本刀能修）」** —— 承影仓 U+3797 条（A2UI 升官方 v1.0 那一族）＋ 用户指令逐字（「及时清理老的技术债务」），本条记**落点**、**为什么这个 `any` 收得掉**、**那条红的归属**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-17 | authority=measured | scope=project | source=用户指令逐字（「及时清理老的技术债务」）＋ 影仓 U+3797 条（A2UI 升官方 v1.0 那一族） ｜ 改动：桌面端（**改** `src/lib/a2uiProtocol.ts`（`A2UI_CATALOGS` ⇒ `readonly Catalog<ComponentApi>[]` ＋ 去掉调用点强转））｜ 读数：`tsc --noEmit` **exit 0**（0 错）／ `eslint`（4 个相关文件）**exit 0、0 error / 0 warning**（上一刀唯一那处 `any` warning **销账**）／ a2ui 家族 vitest **47 过 / 1 红 / 4 跳（6 文件｜52 条）** ／ 全量 vitest **1 failed / 202 passed / 5 skipped（208 文件）｜ Tests 1 failed / 1791 passed / 25 skipped（1817）** ｜ 闸：影仓 **63 道闸全跑：51 绿 / 9 红 / 3 判不了 / 0 超时** ⇒ ⇒ 余下 9 道红**零命中本刀** | status=active | supersedes=none

① **✅ 落点** —— ❶ `src/lib/a2uiProtocol.ts`：`A2UI_CATALOGS` 的类型从 `readonly Catalog<any>[]` 改成 `readonly Catalog<ComponentApi>[]` ⇒ ⇒ ❷ 调用点的强转**去掉** ⇒ ⇒ ❸ 官方 SDK 的构造签名本身就是 `Catalog<any>[]` ⇒ ⇒ 那个 `any` **由官方扛**，不是我们这份仓的债。

② **⚠️ 为什么这个 `any` 收得掉（不是「换个地方藏」）** ——
　❶ 目录里两个组件（`TaskCard`／`AgentStatusIndicator`）的实现**都是** `ComponentApi` 的子类型 ⇒ ⇒ `Catalog<ComponentApi>[]` 是**真上界**（不是把 `any` 换个名字）。
　❷ ⚠️ **不许顺手把官方 SDK 的 `any` 也收掉** ⇒ ⇒ 那是**官方类型**（`@a2ui/web_core` 的构造签名就是 `Catalog<any>[]`）⇒ ⇒ 我们把**自己这份声明**收窄就够了 ⇒ ⇒ 越界去改官方类型 ⇒ ⇒ 那是**替官方做决定**。
　❸ `eslint` 上一刀唯一那处 warning（`a2uiProtocol.ts` 里那条 `any`）**销账** ⇒ ⇒ 现在 4 个相关文件 **0 error / 0 warning**。

③ **⚠️ 全量 vitest 那条红：归属查清了（不是本刀引入，也不是本刀能修）** ——
　❶ 剩的这 1 条红在 `src/lib/__tests__/clientTools.a2ui.test.ts`：它断言 `i18n.t('a2ui.surfaceNotDrawnSilent')` **等于**移动端 `app_zh.arb` 里的 `a2uiSurfaceReportNoSurface` ⇒ ⇒ 而桌面端 `zh-CN.json` 里那一句是「**端脑**这次没有画界面。」移动端 arb 里那一句还是「**大脑**这次没有画界面。」⇒ ⇒ **跨端措辞漂移** ⇒ ⇒ 那条断言来自 **2026-11-04 的老提交** `54aaed48` ⇒ ⇒ **不是上一刀带进来的**。
　❷ **两份文案文件都在别人在飞面**（`shadow-mobile/lib/l10n/app_*.arb` 与 `shadow-desktop/src/i18n/*.json` 现在都是 M 状态）⇒ ⇒ **只报告不代修**（动了就撞在飞面）。
　❸ ⚠️ 而且它**不是一行的事**：移动端 `app_zh.arb` 里「大脑」**43 处**、「端脑」**6 处** ⇒ ⇒ 那是一次**用词迁移** ⇒ ⇒ 不在本刀范围 ⇒ ⇒ 本刀**只销掉**那个 `any`。
　❹ ⚠️ 比上一刀记的「4 failed / 7 failed」**少了 3 条**（e2eStrictness／cloudProviders／VoicePage i18n）⇒ ⇒ 本刀在桌面端**只改了一个类型标注** ⇒ ⇒ 那 3 条**不是本刀修的** ⇒ ⇒ 是工作树里别人的在飞改动带过去的 ⇒ ⇒ **不代认**。

④ **⚠️ 仍然欠着的** ——
　❶ 那 1 条跨端措辞漂移**仍红**（归属见 ③）⇒ ⇒ 要修就得**同时**动两端文案 ⇒ ⇒ 两端都在飞 ⇒ ⇒ 本刀不碰。
　❷ 真机那一格仍空（设备未授权）⇒ ⇒ 「桌面上真能画出这块面」**未验**。
　❸ **真上游仍打不动**（无 key ⇒ 官方 401）⇒ ⇒ 官方**服务端**那一格没法在官方服务上验。
　❹ 桌面端那把 admin token 要不要给一个「填远端端脑 admin key」的口子 ⇒ ⇒ **产品决定**，不猜。

⑤ **⚠ 圈码：本条占 U+379F（㞟）** —— 落笔前**逐字重扫**六本账本（父仓／移动端／桌面端／端脑／海马体／前额叶）⇒ ⇒ 父仓水位 U+379A、端脑水位 U+379B ⇒ ⇒ **两枚都是兄弟会话刚占的** ⇒ ⇒ 取 **U+379C**（父仓）／**U+379D**（移动端）／**U+379E**（端脑）／**U+379F**（桌面端）—— 四枚**互不相同**、各自高于自己那一本的水位、全局零命中 ⇒ ⇒ 字形由 `String.fromCodePoint()` 生成，不手打。

**Updated:** 2026-11-17 (㕽 **「桌面端换官方 A2UI SDK —— 自写的 TS 协议栈退场，`@a2ui/web_core` ＋ `@a2ui/react` 0.15.0 上位；**客户端不许自己实现协议层**」** —— 承影仓 U+3797 条（A2UI 升 v1.0 那一族），本条记**落点**、**改线要点**、**判据与读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-17 | authority=measured | scope=project | source=影仓父仓 U+3797 条（A2UI 升官方 v1.0 那一族） | 改动：桌面端（**改** `package.json` ＋ `pnpm-lock.yaml`（加 `@a2ui/react` ＋ `@a2ui/web_core` 0.15.0）＋ `src/lib/a2uiProtocol.ts`（**重写** ⇒ 官方 SDK 薄适配）＋ `src/lib/a2uiClient.ts`（**重写** ⇒ 只做传输）＋ `src/lib/clientTools.ts`（`show_a2ui_surface` 那段 ＋ 协议层改动态 import）＋ `src/components/chat/A2uiSurface.tsx`（**重写** ⇒ 包官方 `A2uiSurface`）＋ `src/components/chat/A2uiPanel.tsx`（**重写** ⇒ 五种 phase）＋ 六个 A2UI 判据文件（`a2ui.test.tsx`／`a2ui.inline.test.tsx`／`a2ui.live.test.tsx`／`a2ui.realbytes.test.tsx`／`clientTools.a2ui.test.ts`／`tests/api-contract/a2ui-live.test.ts`）＋ **新** `src/lib/__tests__/a2ui.catalog.test.ts`） ｜ 读数：`tsc --noEmit` **exit 0**（0 错）／ `eslint`（12 个相关文件）**exit 0**（0 error / 1 warning）／ a2ui 家族合跑 **44 过 / 1 红 / 4 跳** ／ 全量 vitest **4 failed / 199 passed / 5 skipped（208 文件）｜ Tests 7 failed / 1785 passed / 25 skipped（1817）** ／ 真变异 A 与 A2 **各 13 条当场红** ／ 新增目录契约判据 **5 过** ｜ 闸：影仓 **62 道闸全跑 46 绿 / 14 红 / 2 判不了 / 0 超时** ⇒ ⇒ 14 条红**零命中本刀文件**（本刀引入的那 1 处空 `catch` 已同刀销账） | status=active | supersedes=none

① **✅ 落点** —— ❶ **依赖**：`package.json` 加 `@a2ui/react` ＋ `@a2ui/web_core` 0.15.0（＋ lockfile）。❷ **协议层**：`src/lib/a2uiProtocol.ts` 改成官方 SDK 的**薄适配**（`@a2ui/web_core/v1_0` ＋ 官方 `basicCatalog` ＋ 自己的 `shadowCatalog` ＋ `createA2uiProcessor`）⇒ ⇒ **不再自己实现 A2UI 协议**（**只留**传输层与「从 A2A 事件里挖消息」那一层）。❸ **面组件**：`A2uiSurface.tsx` 包官方 `A2uiSurface`（来自 `@a2ui/react`）＋ Markdown 渲染（`react-markdown` ＋ `remark-gfm`）⇒ ⇒ **协议值原样显示**（不翻译）。

② **⚠️ 改线要点（本刀踩出来的三处）** ——
　❶ **组件级目录键是 `catalogId`（无 `@`）**：官方 SDK 里 `@catalogId` **零命中**；v1.0 的 `@` 是**保留指令前缀**（只有 `@path`／`@call`）⇒ ⇒ **不许**做「`@catalogId` → `catalogId`」的客户端改写层（官方自己读无 @ 的键）⇒ ⇒ **客户端不许自己实现协议层**这条规矩在这里最容易被绕过去。
　❷ **组件 id 必须是合法 UAX #31 标识符** ⇒ ⇒ **连字符不合法**（`task-0` 不行，`task0` 才行）⇒ ⇒ 端脑那侧已改。
　❸ **载荷在 `parts[].data` 里必须是对象**（不是 JSON 字符串）⇒ ⇒ 写成字符串会被整条跳过 ⇒ ⇒ 界面空白且不报错。

③ **✅ 判据与读数** —— ❶ **协议层不再是自写栈**：`a2uiProtocol.ts` 现在只做三件 —— **传输**（SSE 解帧 ＋ A2A 信封里挖消息）、**目录 ＋ 处理器工厂**（官方 `Catalog`／`createComponentImplementation`／`MessageProcessor`，版本字段**显式**给 `1.0`、`reportErrorsOnly` 与 `allowUnknownElements` 都开）、**判据专用**（`isValidComponentId` 只是包一层官方 `isValidUax31Identifier`，**不改写任何东西**）⇒ ⇒ **零协议翻译**（没有键名改写、没有载荷重排、没有组件 id 修补）⇒ ⇒ 端脑不合规就是官方 SDK 拒 ⇒ ⇒ 客户端**如实报出来**。❷ **判据**：a2ui 家族合跑 **44 过 / 1 红 / 4 跳**（加 `agui.live` ⇒ 44 过 / 1 红 / 6 跳）⇒ ⇒ 那 1 条红是**既存的跨端措辞漂移**（桌面「端脑这次没有画界面。」vs 移动 `app_zh.arb`「大脑这次没有画界面。」⇒ 修它要动 i18n/arb ⇒ **禁改范围** ⇒ 只报告不代修）。❸ **全量 vitest**：**4 failed / 199 passed / 5 skipped（208 文件）｜ Tests 7 failed / 1785 passed / 25 skipped（1817）** ⇒ ⇒ 7 条红**逐条核对**：e2eStrictness 2 条（cwd 找父仓 `tests/e2e-ui/*.spec.ts` 而该目录不存在）＋ cloudProviders 3 条（MiniMax base url，**带网络** ⇒ ⇒ 并行负载下会飘）＋ VoicePage.i18n 1 条（tts 并行改动）＋ **clientTools.a2ui 1 条 —— 既存的跨端措辞漂移**（桌面「端脑这次没有画界面。」vs 移动 `app_zh.arb`「大脑这次没有画界面。」⇒ ⇒ 两端那两份文案**都在别的会话在飞** ⇒ ⇒ 修它要动别人正在改的文件 ⇒ ⇒ **只报告不代修**）⇒ ⇒ **零命中本刀引入的形状**。❹ **真变异两道各当场红**：变异 A（**面级** `catalogId` 加 `@`）⇒ ⇒ 13 条当场红；变异 A2（**组件级** `catalogId` 加 `@`）⇒ ⇒ 13 条当场红，且**第一条正是「端脑发的就是 `catalogId`，客户端原样交给官方 SDK」** ⇒ ⇒ 「零翻译」那条判据确实在钉 ⇒ ⇒ 还原后 **sha256 逐字一致**（`686B68AC…DCFD`）。❺ **本刀补的目录契约判据（5 条，绿）**：发布目录契约与桌面端**在代码里注册**的那份目录**逐字一致**（catalogId／协议版本／组件集合／三档枚举）⇒ ⇒ 且它**接受**端脑真字节里的每一个业务组件。❻ **官方 SDK 的实测出入（以 `node_modules/@a2ui/*` 的 .d.ts 为准）**：`@a2ui/react` **没有** v1_0 子路径（exports 只有 `.`／`./v0_8`／`./v0_9`／`./styles`）且类型**锚定 `@a2ui/web_core/v0_9`**；`MessageProcessor` 的**默认** `version` 是 `v0.9` ⇒ ⇒ 必须**显式**给 `1.0`；v1.0 构造器第二参是**版本号**（旧「第二参是 components」是 deprecated 重载）；官方渲染准备发生在**建面**阶段（`node.impl` 建面就绑定）⇒ ⇒ **事后往目录表注入实现太晚**。❼ **本刀一度自己引入了一个红**（node 环境收集期 `HTMLElement is not defined`：`agui.live.test.ts` → `agui/bridge.ts` → `clientTools.ts` → `a2uiProtocol.ts` → `@a2ui/react`）⇒ ⇒ 修法是 `clientTools.ts` 改**动态 import**（协议层必须能在 node 环境加载）⇒ ⇒ 全量 **6 failed → 5 failed**。

④ **⚠️ 仍然欠着的** —— ❶ **真机／活端脑那一格**：`tests/api-contract/a2ui-live.test.ts` 走**活端脑**（端脑不在 ⇒ 整组**跳过**，不是假绿）⇒ ⇒ 本刀那格**未取到真读数**。❷ **跨端宽严不一致**：桌面端 `extractA2uiMessages` **对象／字符串两种形状都收**，移动端**只收对象** ⇒ ⇒ 两端对同一批字节的宽容度不同 ⇒ ⇒ **跨端一致性那一格仍开着**。❸ 本仓的 `AGENTS.md` 那一本**没被本刀改**（除本条）⇒ ⇒ 其余落点见影仓父仓 U+3797 条。

⑤ **⚠ 圈码：本条占 U+357D（㕽）** —— 落笔前**逐字重扫**五本账本 ⇒ ⇒ 本仓水位 U+357B ⇒ ⇒ 取 **U+357D**（高于本仓水位、与影仓三枚**互不相同**、全局零命中）⇒ ⇒ 字形由 `String.fromCodePoint()` 生成，不手打。

**Updated:** 2026-11-17 (㕻 **「桌面端「资源管理」页 —— 文件与产物能上传、能搜、能取回、能改名、能删；且「读不到」不许画成「没有」」** —— 承海马体 U+3283／U+3284 两条（文档面）与影仓 U+357A 条，本条记**本仓落点**、**判据与真变异**、**承载级真读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-17 | authority=measured | scope=project | source=承海马体 U+3283／U+3284 两条（文档面）与影仓 U+357A 条｜ 改动：src/lib/documentsClient.ts（**新**）＋ src/pages/ResourcesPage.tsx（**新**）＋ src/App.tsx（路由）＋ src/i18n/{zh-CN,en-US}.json ＋ src/navigation/nav.g.ts（重生成）＋ src/lib/__tests__/documentsClient.test.ts（**新**，13 条）＋ src/pages/__tests__/ResourcesPage.test.tsx（**新**，11 条）＋ tests/lib/resourcesLive.test.ts（**新**，7 条）＋ 本条 ⇒ ⇒ **10 文件** ＋ 零新增依赖 ＋ 零新增端点 ｜ 读数：本仓判据 **24 过 / 0 红**（客户端 13 ＋ 页面 11）＋ 承载级 live **7 过 / 0 红**（真 hippocampus 服务 ＋ 真 blob 目录）＋ 桌面全量 **1782 过 / 1 红 / 18 跳**（那 1 红 ＝ **存量债**：桌面 i18n「端脑这次没有画界面。」vs 移动端 ARB「大脑这次没有画界面。」⇒ ⇒ **HEAD 就是红的**，零命中本刀文件）＋ tsc -b **0 错** ＋ eslint **0 问题** ｜ **5 道真变异**各当场红（1／2／1／1／1）、还原后 sha256 逐字一致 ｜ 闸：**45 绿 / 15 红 / 2 判不了**（62 道脚本闸全跑；十五道红**逐字零命中本刀文件** ⇒ ⇒ 不代修、不销账 —— ⚠️ 两处提到 agent-surface.json 的是**存量债**：替换字符闸那边 HEAD／工作树／提交版**都是 3 个 U+FFFD**（本刀**零新增**），遗留残留闸**自己写着**「能力清单正在被别的会话改，本轮不动它」；⚠️ 2 道**判不了**（exit 2，不算红）：check-ci-actually-ran（要 CI 上下文）＋ check-msrv-floor（仓级脚本）） | status=active | supersedes=none

① **⚠️ 本仓落点** —— ❶ src/lib/documentsClient.ts（**新**）：六个动词 ＋ **裸字节通道**（上传／下载都不走 JSON）＋ **两半方言**（请求 camelCase／响应 snake_case）＋ 租户只认身份 store 的人格。❷ src/pages/ResourcesPage.tsx（**新**）：列表／搜索／上传／下载／改名／删除；**读不到 ≠ 没有**（读失败**只画错误**，空态**不画**）；**删除三事实分开说**（deleted／bytesDeleted／bytesError ⇒ ⇒「索引删了、字节还在」**走错误通道**）。❸ 接线：src/App.tsx 加 /resources 路由 ＋ src/i18n/{zh-CN,en-US}.json 加 surface.resources 与 resources.* 一段（26 键）＋ src/navigation/nav.g.ts 重生成（进「能力与资源」组，紧挨「记忆」）。

② **✅ 判据与真变异** —— ❶ 客户端契约 **13 条**（含「上传走裸字节」「删除回包是 snake_case」「两个通道分开回」「地址跟随端脑配置」）。❷ 页面行为 **11 条**（含「读失败不画空态」「空名字不许提交」）。❸ 承载级 live **7 条**（describe.skipIf(!LIVE) ⇒ 默认整组跳过 ⇒ **不假装绿**）。❹ **5 道真变异**各**当场红**（1／2／1／1／1）⇒ ⇒ 每道还原后 **sha256 逐字一致**。

③ **✅ 承载级真读数** —— 真 hippocampus 服务（独立形态 ＋ BLOB_BACKEND=fs）＋ 真 HTTP ＋ 真 blob 目录 ⇒ ⇒ **live 判据 7/7** ⇒ ⇒ 上传的**二进制逐字节取回一致**（sha256 相同 ⇒ ⇒ 没有被悄悄转成 Base64）＋ 改名后列表真的变了 ＋ 删除回包三事实齐 ＋ 负控（删后再取 ⇒ 404）。⚠️ 客户端打的是 {端脑}/hippocampus/... ⇒ ⇒ 真读数里用**代理**补上那一层嵌套 ⇒ ⇒ 客户端**一字不改**。

④ **⚠️ 仍然欠着的** —— ❶ **落盘**（选目录保存）没有：桌面端无 fs/dialog 插件 ⇒ ⇒ 下载走浏览器下载通道。❷ **按 kind 过滤**没有（metadata.kind 是自由词表）。❸ **PDF/DOCX 抽取**没有 ⇒ ⇒ 二进制**只能按名字**搜到（行里如实标）。❹ **真端脑里跑**没有（端脑编不过 ⇒ ⇒ 本刀的承载级读数是**真 hippocampus ＋ 代理**）。❺ **端点映射表**没有登记本仓这个新客户端（那道闸只扫移动端全树 ＋ 表内文件 ⇒ ⇒ 如实标注）。

⑤ **⚠ 圈码：本条占 U+357B (㕻)** —— 落笔前**逐字重扫**五本账本（Node 读文件）⇒ ⇒ 桌面端水位 U+3579 ⇒ ⇒ 从 U+357A 起五本皆 0 命中 ⇒ ⇒ 桌面端取 **U+357B**（高于自己那一本的水位；父仓那条取 U+357A、移动端那条取 U+357C ⇒ ⇒ 三枚**互不相同**）⇒ ⇒ 字形由 String.fromCodePoint() 生成，不手打。

**Updated**: 2026-11-17 (㕹 **「桌面这一侧多了 AG-UI 的活体联调判据 —— 客户端代码第一次能对着**活的**端脑被验」** —— 承影仓 U+3573 条（真机那一格），本条记**本仓落点**、**判据形状**、**读数状态**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-17 | authority=measured | scope=project | source=承影仓 U+3573 条（真机那一格）｜ 改动：`src/lib/agui/__tests__/agui.live.test.ts`（**新**）＋ 本条 ⇒ ⇒ **2 文件** ＋ 零新增依赖 ＋ 零新增端点 ｜ 读数：`tsc --noEmit` **0 错** ＋ 本仓 AG-UI 判据 **45 过 / 0 红 / 2 跳**（活体那 2 条**没设备时整组跳过** ⇒ ⇒ **不是「跑过」**）| status=active | supersedes=none

① **⚠️ 本仓落点** —— `src/lib/agui/__tests__/agui.live.test.ts`（**新**）：**影仓自己的** `AguiClient` 与 `AguiDriver` 对着**活的**端脑跑一轮 ⇒ ⇒ 断言**真端脑那 5 帧**逐字 ＋ driver 的**收口事件**是 `finished` ＋ 真模型回话非空。⚠️ **请求面照生产那一版**（生产 `runAguiTurn` 发的是 `{messages, tools?}`，**不带 `threadId`／`runId`** ⇒ ⇒ 端脑认的是**路径里**的会话 id；内容用生产那个 `buildAguiUserParts` ⇒ ⇒ `ContentPart[]`）⇒ ⇒ 这一条判据跑的**就是生产发的那个形状** ⇒ ⇒ 形状错了这里就红。⚠️ 形状照同族 `a2ui.live.test.tsx`：`describe.skipIf(!live)` ＋ 三个环境变量（`AGUI_LIVE_URL/KEY/ADMIN_TOKEN`）⇒ ⇒ **没设就整组跳过** ⇒ ⇒ 常规 `vitest run` 不受影响（不许让「端脑没起」变成一条红）。⚠️ **只删本次建的会话** ＋ **会话 id 不打印**。

② **⚠️ 读数状态（如实）** —— 落笔时**真机读数没取到**：设备已换成另一台且**未授权**（`RFCW70FK31W unauthorized`）⇒ ⇒ 这 2 条**一条都没跑**（整组跳过）⇒ ⇒ 端脑侧那一格（上一刀）有读数、**客户端侧这一格还没有** ⇒ ⇒ 等设备回来跑 `scripts\prove-agui-live-client.ps1` 取。

③ **⚠️ 仍然欠着的** —— ❶ 本仓页面已换线 AG-UI，但**从没对着活端脑跑过** ⇒ ⇒ 这一格等上面的读数。❷ 移动端那一半**还没接 AG-UI**（页面接线等兄弟放行 `chat_provider.dart`）⇒ ⇒ 两端都还欠「客户端真跑 AG-UI」。❸ 本仓上一刀那条**没替换的码位占位符**已在本刀修掉（父仓那条同理）⇒ ⇒ 台账闸新增 **R8**（未替换的占位符 ⇒ ⇒ 红）⇒ ⇒ 那一族以后机器自己看着。

④ **⚠ 圈码：本条占 U+3579 (㕹)** —— 落笔前**逐字重扫**五本账本（Node 读文件）⇒ ⇒ 桌面端水位 U+3571 ⇒ ⇒ 从 U+3578 起五本皆 0 命中 ⇒ ⇒ 桌面端取 **U+3579**（高于自己那一本的水位）⇒ ⇒ 父仓那条取 U+3578（两枚互不相同）⇒ ⇒ 字形由 `String.fromCodePoint()` 生成，不手打。

**Updated**: 2026-11-17 (㕱 **「桌面这一侧：`generate_video` 客户端工具 —— 创建→轮询→交产物；失败真的失败，超时说还在生成」** —— 承影仓 U+356D 条（输入格式收口那一族）与端脑 U+356F 条（视频门面那一族），本条记**本仓落点**、**判据与真变异**、**读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-17 | authority=measured | scope=project | source=影仓 U+356D 条（输入格式收口那一族）与端脑 U+356F 条（视频门面那一族）｜ 改动：`src/lib/telencephalonClient.ts`（`generateVideo`／`queryVideo` ＋ 类型）＋ `src/lib/clientTools.ts`（`generate_video` 工具 ＋ 轮询）＋ `src/i18n/zh-CN.json` ＋ `src/i18n/en-US.json` ＋ `src/lib/capabilityDefaults.ts`（**只改注释** ＋ 修 2 个 U+FFFD）＋ `src/lib/__tests__/clientTools.videoGen.test.ts`（**新**，11 条）⇒ ⇒ **6 文件** ＋ 零新增依赖 ＋ **零新增端点**（走端脑已开的那两条）｜ 读数：新判据 **11 过 / 0 红** ＋ 桌面全量 **1758 过 / 1 红 / 16 跳**（那 1 红 ＝ 兄弟在飞的跨端措辞，**零命中本刀文件**；基线 1747／1／16 ⇒ ⇒ ＋11 正是本刀）＋ `tsc --noEmit` **0 错** ｜ **1 道真变异**（恰好 1 红）、还原后逐字一致 ｜ 闸：影仓 ****44 绿 / 16 红 / 2 判不了**（十六道红**逐字零命中本刀文件** ⇒ ⇒ 不代修、不销账；⚠️ 本刀**唯一**新增的阻断是 `brain-route-surface` 那两条 —— 手机端 `libencephalon.so` 落后于源码 ⇒ ⇒ 真机上就是 404 ⇒ ⇒ 「失败长得像成功」；⚠️ `check-cross-client` 是**连带**红（因上一条）；⚠️ `check-door-policy`（8 条 voice.rs 存量）与 `check-endpoint-matrix`（23 条存量）**delta 0** ⇒ ⇒ 本刀那两条视频路由**门型与锁矩阵都对得上**）**  | status=active | supersedes=none

① **⚠️ 取证：视频与出图同族，但官方是**两步** ⇒ ⇒ 客户端工具内部必须轮询** —— ❶ 桌面已有 `generate_image` 那一族（云供应商模型 ＋ 客户端工具）⇒ ⇒ 视频沿用同一形状 ⇒ ⇒ **不新造一套工具体系**。❷ ⚠️ 官方视频是「创建 ⇒ 回 task_id ⇒ 轮询查询 ⇒ 产物 URL 在查询响应里」⇒ ⇒ **同步等**会撞 HTTP 超时（官方任务几十秒到几分钟）⇒ ⇒ 客户端工具内部自己轮询 ⇒ ⇒ 对模型只呈现**一次工具调用**。❸ ⚠️ **端脑不落状态** ⇒ ⇒ 查询必须带 `model`（「哪个供应商拥有这个任务」只能靠模型 id 找回）⇒ ⇒ 客户端从**创建响应**里取回**端脑实际用的**模型 id ⇒ ⇒ 再去轮询 ⇒ ⇒ **不许瞎问一家**（会问到别人的任务上去）。

② **✅ 落点 A：`telencephalonClient.ts` —— 两个方法 ＋ 三个类型** —— ❶ `generateVideo()`（POST）＋ `queryVideo(taskId, model)`（GET）。❷ ⚠️ `queryVideo` 的路径**必须是单个模板字面量**（`/api/telencephalon/videos/generations/${encodeURIComponent(taskId)}?model=${encodeURIComponent(model)}`）⇒ ⇒ **端点映射闸按字面量扫调用点** ⇒ ⇒ 拼接出来的路径它**看不见** ⇒ ⇒ 写成拼接 ＝ 那一格闸是瞎的。❸ 类型：`GenerateVideoRequest`／`GenerateVideoResponse`／`VideoTaskResponse`。

③ **✅ 落点 B：`clientTools.ts` —— `generate_video` 工具（**失败不许长得像成功**）** —— ❶ 参数表：prompt／model／duration／resolution／ratio／task_id，**无 required**（prompt 与 task_id 二选一 ⇒ ⇒ 运行时校验）。❷ 轮询间隔 **3s**、预算 **180s**。❸ 三种结局**分开说**：**成功** ⇒ ⇒ 回 `{report, video}`；**失败／取消** ⇒ ⇒ **抛出去**（⇒ ⇒ 这次工具调用**真的是失败** ⇒ ⇒ 模型能看见失败并改口径）；**超时** ⇒ ⇒ 回 `{status:'processing', task_id}` ⇒ ⇒ **不许说失败**（那是「失败长得像成功」的另一形态：把「还在生成」说成「生成不出来」）。❹ **查回路径**要同时给 task_id ＋ model（端脑不落状态）⇒ ⇒ 少了 model 就**报错**，不许猜。

④ **✅ 落点 C：i18n 两份同键 ＋ 兜底名单**只改注释**（**不是**又改一次事实）** —— ❶ `src/i18n/zh-CN.json` ＋ `src/i18n/en-US.json` 同加 `clientTools.videoGenerated` ＋ `clientTools.videoProcessing`（i18n 完整性闸逐键比两份）。❷ ⚠️ `src/lib/capabilityDefaults.ts` 里的兜底名单**保留 `video_gen` 不动** —— 那是**老**端脑的产品事实（老端脑确实不服务那一档）⇒ ⇒ 新端脑下发的 `served` 含它 ⇒ ⇒ 客户端**自动**放行 ⇒ ⇒ **两端不必各改一次** ⇒ ⇒ 本刀只把注释改成真话。❸ 顺带修掉传输层留下的 **2 个 U+FFFD**（替换字符闸）。

⑤ **✅ 判据（11 条，`src/lib/__tests__/clientTools.videoGen.test.ts`）** —— ❶ 注册与**参数表逐字**（含 enum）② 成功路径 ③ **轮询用端脑给回来的模型 id**（不是客户端自己拼的）④ **失败真的抛** ⑤ **fake timers 下超时 ⇒ processing**（不许说失败）⑥ task_id 查回 ⑦ 缺 model 报错 ⑧ 空 prompt 报错 ⑨ **可选参数不外塞**（不把 undefined 塞进请求体）⑩ `pickReportPayload` ⑪ **桌面 i18n ↔ 移动 arb 互读比对**（两句逐字一致 ⇒ ⇒ 两端措辞不许漂）。

⑥ **⚠️ 变异 M4（当场红 ＋ 还原逐字一致）** —— 把「失败 ⇒ 抛」改成「失败 ⇒ 返回报告」⇒ ⇒ **恰好 1 红**（那条判据）⇒ ⇒ 证明「失败不许长得像成功」这件事**有牙**（不是判据自说自话）⇒ ⇒ 还原后**逐字一致**。

⑦ **⚠️ 仍然欠着的** —— ❶ **真机那一格未跑**（本刀只过判据面）。❷ **真上游仍打不动**（无 key ⇒ ⇒ 官方 401）⇒ ⇒ 不能说「视频真能用」。❸ ⚠️ 手机端那份 `libencephalon.so` 落后于源码 ⇒ ⇒ `check-brain-route-surface.mjs` 阻断由 1 条变 3 条 ⇒ ⇒ 修法是重编 `.so`（**本刀不代跑**：会把兄弟在飞的端脑代码一起编进去）⇒ ⇒ 如实记账。❹ **视频产物在聊天里怎么呈现／下载**（官方链接**有时效**）留后续一刀。

本条占 U+3571（㕱）

**Updated**: 2026-11-16 (㌺ **「桌面这一侧：页面真的走 AG-UI 了 —— 判据抓到「工具清单没进请求」这一格」** —— 承影仓 U+3567 条（页面换线那一族），本条记**本仓落点**、**判据抓到的真 bug**、**更正一处说错**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-16 | authority=measured | scope=project | source=影仓 U+3567 条（页面换线那一族）｜ 改动：`src/pages/ConversationPage.tsx` ＋ `src/lib/agui/{toolOutcomeGate,bridge,conversationTurn}.ts`（**新**）＋ `src/lib/agui/driver.ts` ＋ `src/lib/agui/__tests__/{aguiGate,aguiBridge,aguiTurn}.test.ts`（**新**）＋ `src/types/index.ts` ＋ `src/components/chat/ToolCallMessageCard.tsx` ＋ `tests/pages/ConversationPageAgui.test.tsx`（**新**）＋ `tests/pages/ConversationPageTokenStats.test.tsx` ⇒ ⇒ **12 文件** ＋ 零新增依赖 ＋ 零新增端点 ｜ 读数：AG-UI 判据 **51 过 / 0 红**（含**页面级 6 条**）＋ `tsc --noEmit` **0 错** ｜ **23 道真变异**各只红目标判据所在机制族 ｜ 桌面全量 **1747 过 / 1 红**（那 1 红＝兄弟在飞的跨端措辞，**零命中本刀文件**）｜ 闸：**13 绿 / 8 红**（零命中本刀文件）| status=active | supersedes=none

① **✅ 本仓落点（十二文件，零新依赖）** —— ❶ **页面换线**：聊天那一路从 legacy SSE 换成 **AG-UI**（`ag-ui:stream` ＋ SSE）⇒ ⇒ 图片这一路顺带**内联**进请求（端脑不去拉远程 URL）⇒ ⇒ 页面第一次能带图。❷ **三个新模块**：`toolOutcomeGate.ts`（**结算闸**：一次调用只兑现一次；放弃时每条都兑现成失败 ⇒ ⇒ 模型不干等）、`bridge.ts`（**形状转换层**：工具清单→扁平形状／data URL→内联 part／工具结果→`{ok, content, error?}`）、`conversationTurn.ts`（**运输层无关**的一轮驱动 ⇒ ⇒ 页面只跟这层说话 ⇒ ⇒ 换协议不再改页面那一大段）。❸ **卡片措辞**：新增 `delivery: 'inline'` ⇒ ⇒ 脚注写「result carried in the next turn」⇒ ⇒ **不**写「reported to telencephalon」（那一路上没有旁路回传 ⇒ ⇒ 那句话是假的）。

② **⚠️⚠️ 判据抓到一个**真 bug**（差点上线）** —— driver 当时只发 `{messages}` ⇒ ⇒ **工具清单根本没进请求** ⇒ ⇒ 模型**不知道这台设备会什么** ⇒ ⇒ 设备工具**静默失灵**（界面什么都不显示，模型也不调用）⇒ ⇒ 「失败长得像成功」的**产品级**形态。⇒ ⇒ 现在请求面**整份带**（messages ＋ tools ＋ threadId?/runId?）⇒ ⇒ 补一条**页面级**判据钉住「工具清单随请求出去」。

③ **⚠️ 一道变异红 0 ⇒ ⇒ 判据没覆盖 ⇒ ⇒ 补判据** —— 把页面的工具清单改成空 ⇒ ⇒ **红 0** ⇒ ⇒ 补判据后再变异 ⇒ ⇒ **当场红**⇒ ⇒ 「红 0 比红 1 更值钱」：它指的是**判据的缺口**。

④ **⚠️ 更正一处说错（不改历史条目）** —— 影仓 U+3338 条里写着「该页**零判据覆盖**」⇒ ⇒ **事实是页面有判据**（`tests/pages/ConversationPage*.test.tsx` ＋ `tests/e2e/conversation-lifecycle.test.tsx`）⇒ ⇒ 那是**取证时只在 `src/` 下找、漏了 `tests/`** ⇒ ⇒ **更正写在这里**，历史条目不动。

⑤ **⚠️ 仍然欠着的** —— ❶ **真机那一格没跑**（只过了判据面：页面在 jsdom 里真跑了一遍续轮闭环）⇒ ⇒ 真机上的端脑 ＋ 真模型这一跳**没验过**。❷ **移动端接线仍欠**（兄弟在飞面）⇒ ⇒ 本仓这一刀**不混**。❸ 桌面全量里那道**次序型偶发**（e2e 空状态那条）单跑是绿的 ⇒ ⇒ 不销账、如实记。❹ 本刀**没动** `src/lib/telencephalonClient.ts`（兄弟在飞面）⇒ ⇒ 零撞号；但页面**不再调用**它的 `streamMessage` ⇒ ⇒ 那把 legacy 传输**只留给别的调用方**。

⑥ **⚠ 圈码：本条占 U+333A (㌺)** —— 落笔前**重扫**全树：官方候选（U+3562／3563／3339）**已被兄弟并发占掉** ⇒ ⇒ 真判据是**自己逐字扫**整个 iBLOC 树 ⇒ ⇒ 33xx 段自 U+333A 起零命中 ⇒ ⇒ 取 **U+333A** ⇒ ⇒ 与父仓／移动端那两枚**互不相同**（R1′）＋ 高于桌面端自己的水位（U+3338）⇒ ⇒ 字形由 `String.fromCodePoint()` 生成，不手打。

**Updated**: 2026-11-16 (㌹ **「桌面这一侧：视频生成有自己的桶 —— 且这一档端脑**不服务**（明说，不装能用）」** —— 承影仓 U+3562 条（第 10 档那一族），本条记**本仓落点**、**「用不了」的两种原因**、**判据与变异**、**读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-16 | authority=measured | scope=project | source=影仓 U+3562 条（第 10 档那一族）｜ 改动：`src/lib/capabilityDefaults.ts` ＋ `src/lib/telencephalonClient.ts` ＋ `src/components/business/CapabilityDefaultsCard.tsx` ＋ `src/pages/ProvidersPage.tsx` ＋ `src/i18n/{zh-CN,en-US}.json` ＋ `src/lib/__tests__/capabilityDefaults.test.ts` ⇒ ⇒ **6 文件** ＋ 零新增依赖 ＋ **零新增端点** ｜ 读数：`vitest src/lib/__tests__/capabilityDefaults.test.ts` **13 过 / 0 红**（上一刀 8 ＋ 本刀 5）＋ 卡片判据 **7 过 / 0 红**（上一刀 6 ＋ 本刀 1）＋ 全量 **1747 过 / 1 红 / 16 跳**（那 1 红＝兄弟在飞的跨端措辞，**零命中本刀文件**；⚠️ 同一份代码三次读数 1~3 红 ⇒ ⇒ 本套件**自身 flaky** ⇒ ⇒ 报数要带「哪一次」；本刀的判据文件连跑稳定绿）＋ `tsc --noEmit` **0 错** ｜ **2 道真变异**（去掉「端脑不服务」兜底档 ⇒ ⇒ 红 3；拿掉下拉的 `disabled` ⇒ ⇒ 红 1）｜ 闸：**13 绿 / 9 红**（九道红**零命中本刀文件** ⇒ ⇒ 不代修、不销账；多出的那道＝兄弟在飞面新落的 `tests/pages/ConversationPageAgui.test.tsx`〔R3 弱断言独占〕⇒ ⇒ **不是本刀的** ⇒ ⇒ 按纪律不代修）| status=active | supersedes=none

① **⚠️ 本仓落点（六个文件，零新增端点）** —— ❶ `src/lib/capabilityDefaults.ts`（纯模块）：新增 `TELEENCEPHALON_UNSERVED_TIERS`（＝ `{'video_gen'}`）＋ `isServedCapability(cap, info)`。❷ `src/lib/telencephalonClient.ts`：`CapabilityDefaultsView` 增 `served?: string[]`（端脑**已经在下发**的那个字段，**不需要新接口**）。❸ `src/components/business/CapabilityDefaultsCard.tsx`：把 `engineInfo` 接上 `served` ＋ 把「用不了」**拆成两段**（见 ②）＋ `CAPABILITY_FALLBACK_LABELS` 补 `video_gen`。❹ `src/pages/ProvidersPage.tsx`：**首屏兜底词表**从 9 档补成 **10 档**（端脑下发后会覆盖这份）。❺ `src/i18n/{zh-CN,en-US}.json`：新增 `capabilityDefaults.video_gen` ＋ `capabilityDefaults.unservedNow` ＋ `capabilityDefaults.optionUnserved`（zh/en 两份都有值 ⇒ ⇒ 过 i18n 键位完整性闸）。❻ ⚠️ **补上一格真缺口（2026-11-17）**：`usableNow: false` 纯模块**算出来了**，但**卡片渲染里根本没读它** ⇒ ⇒ 下拉里那一档**照常可选** ⇒ ⇒ 「不许给用户一个必然失败的选项」在桌面上**没兑现** ⇒ ⇒ 现在：不可用的候选 `disabled` ＋ 后面补一句原因（`optionUnserved`）⇒ ⇒ 光标成 disabled 用户只会以为「这个模型没了」。

② **⚠️ 「用不了」必须分成两种原因（不许混成一句）** —— ❶ **端脑不服务这一档**（`unservedNow`）：`video_gen` 背后整条链**没有调用入口** ⇒ ⇒ 注册引擎也救不了 ⇒ ⇒ 混进「还没注册」那句 ⇒ ⇒ 用户会去注册引擎 ⇒ ⇒ 白跑一趟。❷ **端脑服务这一档、但那个 id 还没注册**（`unusableNow`，既有那句）。❸ 判据顺序：**端脑说的为准**（`served`）→ ⇒ 没有才退回产品事实（静态兜底）⇒ ⇒ 老端脑（没这个字段）不会让 `video_gen` 变成「可用」⇒ ⇒ 将来端脑真加了门面，这一档**自动放行**（不必再改客户端）。

③ **⚠️ 候选一律标「此刻用不了」** —— `capabilityOptionsByCapability` 里，非引擎解析档原本**恒为** `usableNow: true` ⇒ ⇒ 那一档若端脑不服务，就会给用户一个**必然失败**的选项 ⇒ ⇒ 现在那一档的候选一律 `false`（仍可显示，但标成不可用）⇒ ⇒ 「存得进去、用不了」那一格在**候选面**就被堵住。

④ **✅ 判据与变异** —— ❶ `capabilityDefaults.test.ts` **＋5 条**：老端脑（没 `served`）⇒ 视频档判「不服务」＋ 别的档照旧服务（不许一刀切全灭）＋ 兜底档里**只有**视频这一档；端脑给了 `served` ⇒ 以端脑为准（含「将来放行」那条）；候选一律 `usableNow: false`；配了视频那一档 ⇒ 要报「用不了」；端脑说服务了 ⇒ 不再报。❷ 卡片那条判据（＋1）：端脑的 `served` 里没有那一档 ⇒ ⇒ 那一档的候选**不可选**、且**说清原因**；负控：端脑**服务**的那档照旧可选（不许一刀切全禁）⇒ ⇒ 顺带把卡判据里过时的**九档**假数据改成**十档** ＋ 加上 `served` ⇒ ⇒ 否则那张卡在测一个**不存在的端脑**。❸ **变异**：把 `TELEENCEPHALON_UNSERVED_TIERS` 清空 ⇒ ⇒ **3 条当场红**（13 过／3 红）；把下拉的 `disabled={!c.usableNow}` 拿掉 ⇒ ⇒ **1 条当场红**（卡片 7 过／1 红）⇒ ⇒ 判据**真的承重** ⇒ ⇒ 还原后 sha256 逐字一致。

⑤ **⚠️ 仍然欠着的** —— ❶ **视频门面本身没做** ⇒ ⇒ 这一档**调不通**（桌面只是**说清**了，不是**能用了**）⇒ ⇒ 界面那句「端脑还没服务」是**实话**，不是修好了。❷ 真机那一格没跑（只过了判据面）；真 CI 待取。❸ 本刀**没动** `src/lib/agui/*`（兄弟在飞面）⇒ ⇒ 零撞号。

本条占 U+3339（㌹）

**Updated**: 2026-11-16 (㌸ **「桌面这一侧：AG-UI 协议层 ＋ driver —— 设备工具的结果随**下一次请求**带回去」** —— 承影仓 U+3560 条（客户端接入那一族），本条记**本仓落点**、**两档失败语义**、**判据与读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-16 | authority=measured | scope=project | source=影仓 U+3560 条（客户端接入那一族）｜ 改动：`src/lib/agui/{types,protocol,client}.ts` ＋ `src/lib/agui/driver.ts` ＋ `src/lib/agui/__tests__/{aguiClient,aguiDriver}.test.ts`（**6 个新文件**）＋ 本条 ⇒ ⇒ **零新增依赖** ＋ **零新增端点** ｜ 读数：`vitest src/lib/agui/__tests__` **27 过 / 0 红**（协议层 19 ＋ driver 8）＋ `tsc --noEmit` **0 错** ｜ **16 道真变异**（协议层 10 ＋ driver 6）**各只红目标判据所在机制族**、还原后 sha256 逐字一致 ｜ 闸：**13 绿 / 8 红**（八道红**零命中本刀文件** ⇒ ⇒ 不代修、不销账）| status=active | supersedes=none

① **⚠️ 本仓落点（四个新文件，零新依赖）** —— ❶ `src/lib/agui/types.ts`：事件类型（**只认端脑真发的那几种**）＋ 请求面类型。❷ `src/lib/agui/protocol.ts`：SSE **按行取 data** ＋ 事件解析 ＋ **归约器**。❸ `src/lib/agui/client.ts`：**客户端薄绑定**（POST ＋ SSE ＋ 内联附件构造）。❹ `src/lib/agui/driver.ts`：**一轮对话的驱动**（设备工具的续轮闭环）。⚠️ **为什么不引官方包**：官方**没有** React 组件包；`@ag-ui/client` 的 `HttpAgent` 抽象与影仓「会话史在服务端、自己写 driver」的架构不合 ⇒ ⇒ 协议用官方的形状，**依赖不引官方的**。

② **⚠️ 两档失败语义（本仓最危险的那族）** —— ❶ **坏 JSON ⇒ 抛**；**未知事件类型 ⇒ 忽略但出声**（记进 `unknownEventTypes`）；**非 2xx ⇒ 抛且带端脑的原话**。❷ **driver 那一档**：工具失败 ⇒ ⇒ 回传的消息**必须带 `error`**（端脑那边「error 在场 ⇒ 状态就是 failed」）；这台设备干不了的工具 ⇒ ⇒ **合成一条失败结果**回传 ⇒ ⇒ 模型不干等；流没跑完就断（没有 RUN_FINISHED）⇒ ⇒ **抛** ⇒ ⇒ 不许当成「跑完了」。

③ **⚠️ AG-UI 的工具闭环是「下一次请求带回去」** —— 端脑在 AG-UI 路**不等**设备回传（`may_wait=false`）⇒ ⇒ 客户端跑完工具**必须重发**这一轮（`messages[]` 末尾追加 tool 消息）⇒ ⇒ 端脑当**续轮**喂回模型 ⇒ ⇒ 模型这一轮就能接着说「换好了」。

④ **✅ 判据与读数** —— ❶ **27 过 / 0 红**（协议层 19 ＋ driver 8）＋ `tsc --noEmit` **0 错**。❷ **16 道真变异**：协议层 10 道（半行丢／坏 JSON 静默／缺 type 静默／未知类型不记／CUSTOM 被吞／RUN_ERROR 丢 runId／端脑状态被吞／端脑原话被吞／MIME 分档错／最后一帧丢）＋ driver 6 道（失败不带 error／干不了却报成功／没收完也当跑完／RUN_ERROR 被吞／结果不回传／lobe 结果被吞）⇒ ⇒ 每道**当场红**且只红目标判据所在的机制族 ⇒ ⇒ **无旁支红** ⇒ ⇒ 还原后 sha256 逐字一致 ＋ 推 mtime。❸ 途中两格：改 `types.ts` 加 `error` 字段后有一处 import 指错模块（**编译级红**，当场修）；第一版归约器把 **CUSTOM** 当成未知类型丢掉 ⇒ ⇒ 补上（端脑的 lobe 工具结果只走 CUSTOM 这一条路）。

⑤ **⚠️ 仍然欠着的** —— ❶ **页面换线仍欠**：`src/pages/ConversationPage.tsx` 的设备工具状态机（审批／输入／pending／`reportToolResult`）与 AG-UI 的续轮语义**不同** ⇒ ⇒ 要重接那一段；且该页**零判据覆盖**（只有 store／lifecycle 有测试）⇒ ⇒ 单独一刀：**先补判据，再换线**。❷ **端脑那一面变了，本仓会跟着变**（形状逐字对着端脑 `agui.rs` 的翻译表）⇒ ⇒ 改那边要改这边。❸ 真机那一格没跑（只过了判据面）；真 CI 待取。❹ 本刀**没动** `src/lib/telencephalonClient.ts`（兄弟在飞面）⇒ ⇒ 零撞号。

⑥ **⚠ 圈码：本条占 U+3338 (㌸)** —— 官方 `--next` 给桌面端的候选只当**线索** ⇒ ⇒ 真判据是自己逐字扫 ＋ 用闸自己的判据库算水位：桌面端水位 **U+3337** ⇒ ⇒ 33xx 段自 U+3338 起零命中全树 ⇒ ⇒ 取 **U+3338** ⇒ ⇒ 与父仓／移动端那两枚**互不相同**（R1′）＋ 高于桌面端自己的水位 ⇒ ⇒ 字形由 `String.fromCodePoint()` 生成，不手打。

**Updated**: 2026-11-16 (㌷ **「桌面这一侧：上游没列的模型**标出来** —— 「按官方文档补的」不许混在上游那批里」** —— 承影仓 U+355C 条（MiniMax 出图模型消失那族）与 U+3336 条（真上游那一格那族），本条记**落点**、**判据与读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-16 | authority=measured | scope=project | source=影仓 U+355C 条（MiniMax 出图模型消失那族）｜ 改动：`src/components/business/ModelEntrySource.tsx`（**新**）＋ `src/pages/ProvidersPage.tsx` ＋ `src/i18n/{zh-CN,en-US}.json` ＋ `src-tauri/src/provider_manager.rs` ＋ `src/pages/__tests__/ProvidersPage.modelsSource.test.tsx`（**新**）⇒ ⇒ **5 文件** ＋ 零新增依赖 ｜ 读数：该判据文件 **5 过 / 0 红** ＋ 桌面全量 **1694 过 / 1 红 / 16 跳**（那 1 红＝兄弟在飞的跨端措辞，**零命中本刀文件**）＋ `tsc --noEmit` **0 错** ＋ `src-tauri cargo check` **exit 0** ｜ 闸：**14 绿 / 8 红**（八道红**零命中本刀文件**；另有一道红命中**上一刀本仓自己写的**那个判据文件〔R5 替身空转〕⇒ ⇒ **已认领并修掉**）| status=active | supersedes=none

① **⚠️ 取证：这一格为什么**必须**标出来（不许靠颜色暗示）** —— ❶ 端脑读面把「上游那份」＋「出厂清单里上游没列的」**合并**成一份列表返回 ⇒ ⇒ 若桌面一视同仁 ⇒ ⇒ 用户看到「MiniMax-H3-Image 在列表里」⇒ ⇒ 会以为**上游真的列了它**⇒ ⇒ **来源标签说谎**（本仓纪律：失败不许长得像成功；「这一条不是实时拉的」也属于这一类）。❷ 上一刀（输入模态那族）已经立过规矩：**逐条**标来源（`upstream`／`catalog`）⇒ ⇒ 这一刀沿用**同一个形状**，不新造第二套措辞。

② **✅ 落点** —— ❶ 新组件 `src/components/business/ModelEntrySource.tsx`：**只给 `model_source==='preset'` 画徽章**（上游列的那批是**默认那一批** ⇒ ⇒ 不画 ⇒ ⇒ 满屏徽章＝噪音）＋ `title` 带来源说明（「上游的模型列表没列它 —— 这是按官方文档补上的」）。❷ `ProvidersPage.tsx`：**模型行与预览行都挂徽章**（不只一处 ⇒ ⇒ 两处不会漂）＋ 列表级提示 `providers.modelsPartlyFromDocs`（「其中 N 条按官方文档预设补齐」）⇒ ⇒ **列表级只说「其中 N 条」**，不逐条重复。❸ i18n zh-CN／en-US **各 3 键**（`models.entrySourcePreset`／`models.entrySourcePresetHint`／`providers.modelsPartlyFromDocs`）⇒ ⇒ 两份都有值（i18n 键位完整性闸管这一格）。❹ ⚠️ **Tauri 层这次必须透传**：`src-tauri/src/provider_manager.rs` 的 `ModelSummary` 字面量加 `model_source`（加字段 ⇒ ⇒ 编译级要求 ⇒ ⇒ 这一刀踩到了上一刀「Tauri 层不用改」的**例外**）。

③ **✅ 判据与读数** —— ❶ 新判据 2 条（`src/pages/__tests__/ProvidersPage.modelsSource.test.tsx`）：上游那条**不出现**徽章 ＋ 补进来的那条**出现**徽章；列表级提示**在**（N 条）＋ **不在**（上游全列时）⇒ ⇒ 钉住「**只给补的画**」＋「**提示别乱挂**」。❷ 该文件 **5 过 / 0 红**。❸ 桌面全量 **1694 过 / 1 红 / 16 跳**（那 1 红＝兄弟在飞的跨端措辞，**零命中本刀文件**）＋ `tsc --noEmit` **0 错** ＋ `src-tauri cargo check` **exit 0**。❹ **顺带还掉上一刀欠的一道红**：`desktop-test-assertions` 的 **R5 替身空转**命中的是**上一刀本仓自己写的** `ProvidersPage.inputModalities.test.tsx`（装了 spy、返回值被丢弃、没有「它被调用」的断言 ⇒ ⇒ 那条用例可能恒绿）⇒ ⇒ 三个用例各补一条 `expect(capSpy).toHaveBeenCalled()` ⇒ ⇒ 该闸 **R5 = 0**（断言数 3589 ⇒ ⇒ **3592**）⇒ ⇒ 闸读数由 **13 绿 / 9 红** 变成 **14 绿 / 8 红**。

④ **⚠️ 仍然欠着的** —— ❶ **真机那一格没跑**（判据是页面级）⇒ ⇒ 真机上「刷新模型」之后那一行徽章长什么样**没看过**。❷ 这一格吃的是**端脑回来的形状**（见端脑 U+355E 条）⇒ ⇒ 端脑那一面变了，桌面这一格会跟着变。❸ **移动端零改动**（那一侧没有「刷新模型」入口）⇒ ⇒ 这一格只落桌面。

⑤ **⚠ 圈码：本条占 U+3337 (㌷)** —— 官方 `--next` 给桌面端的候选只当**线索**（它按提交树面算 ⇒ ⇒ 工作树里已占的那几枚它看不见）⇒ ⇒ 真判据是自己逐字扫 ＋ 用闸自己的判据库算水位：桌面端水位 **U+3332** ⇒ ⇒ **跳过 U+3333**（父仓正文里那个字指的是**并体事故的形状**、不是一条真实条目 ⇒ ⇒ 拿它当条目号会让人误读）＋ **跳过 U+3334／U+3335**（端脑那两枚）⇒ ⇒ 取 **U+3336**（上一刀）／**U+3337**（本刀）⇒ ⇒ 两枚互不相同 ＋ 高于桌面端自己的水位 ＋ 零命中全树。字形由 `String.fromCodePoint()` 生成，不手打。

**Updated**: 2026-11-16 (㌶ **「预览那一格也显示模态 ＋ 来源 —— 「测试并获取模型」看得见每条吃什么」** —— 承影仓 U+3543 条（输入格式收口那族）的「真上游读数」那一格，本条记**取证**、**落点**、**判据与读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-16 | authority=measured | scope=project | source=影仓 U+3543 条（输入格式收口那族）的「真上游读数」那一格｜ 改动：`src/pages/ProvidersPage.tsx`（预览行复用 `<ModelInputModalities>`）＋ `src/pages/__tests__/ProvidersPage.inputModalities.test.tsx`（＋1 条判据）⇒ ⇒ **2 文件** ＋ 零新增依赖 ｜ 读数：该判据文件 **3 过 / 0 红**（上一刀 2 ＋ 本刀 1）＋ 桌面全量 **1694 过 / 1 红 / 16 跳**（那 1 红＝兄弟在飞的跨端措辞）＋ `tsc --noEmit` **0 错** ＋ `src-tauri cargo check` **exit 0** ｜ 闸：**14 绿 / 8 红**（**更正**：上一稿写「13 绿 / 9 红」⇒ ⇒ 其中一道红命中**本刀自己写的**那个判据文件〔R5 替身空转〕⇒ ⇒ **已认领并修掉** ⇒ ⇒ 八道红零命中本刀文件） | status=active | supersedes=none

① **⚠️ 取证：预览那一格本来**没有**徽章** —— 模型列表的模型行接上了模态（上一刀），但「测试并获取模型」的预览行**只画了名字**（＋ context 长度）⇒ ⇒ 用户在**添加供应商之前**看不到每条吃什么 ⇒ ⇒ 而**上游真值恰好在这一格最准**（刷新面那份是入库后算的，预览这一格是**当场**问上游要来的）⇒ ⇒ 这一格**才是**上游真值最该露脸的地方。

② **✅ 落点** —— ❶ 预览行**复用** `<ModelInputModalities>`（不另写一遍 ⇒ ⇒ 徽章 ＋ 来源进 `title` 的行为与模型行**一致** ⇒ ⇒ 两处不会漂）。❷ **Tauri 层不用改**：`provider_preview_fetch` 反序列化的是 `synapse::providers::catalog::ModelSummary` ⇒ ⇒ 上游那两字段**自动透传**（⇒ ⇒ 这正是上一刀「Tauri 层要透传」那条教训的**复用面** ⇒ ⇒ 同一个 `ModelSummary` 形状 ⇒ ⇒ 三处共用）。

③ **✅ 判据与读数** —— ❶ 新判据 1 条：走「**不要钥匙**的预设」那条路（点了就**自动**预览 ⇒ ⇒ **判据不依赖防抖时间**）⇒ ⇒ 断言徽章是 `audio / pdf / image / text / video`（＝**真上游**那一轮跑出来的形状：上游的 `file` 已归一成 `pdf`）＋ `title` 里是 `models.inputModalitiesSourceUpstream`（**不是**「按文档预设的」）⇒ ⇒ 钉的是「**预览这一格也接上了**」＋「**来源标签没串**」。❷ 该文件 **3 过 / 0 红**（＋1）。❸ 桌面全量 **1694 过 / 1 红 / 16 跳** ＋ `tsc --noEmit` **0 错** ＋ `src-tauri cargo check` **exit 0**。

④ **⚠️ 仍然欠着的** —— ❶ **真桌面那一格没跑**（判据是页面级）⇒ ⇒ 真机上「添加供应商 → 测试并获取模型」那一格的徽章长什么样**没看过**。❷ 真上游的读数在**端脑**那一侧（U+355D 条）⇒ ⇒ 桌面这格吃的是**端脑回来的形状**。

⑤ **⚠ 圈码：本条占 U+3336 (㌶)** —— 官方 `--next` 给桌面端的候选只当**线索**（它按提交树面算 ⇒ ⇒ 工作树里已占的那几枚它看不见：端脑的 3329／332B／332C、桌面自己的 3328／332A／3332）⇒ ⇒ 真判据是自己逐字扫 ＋ 用闸自己的判据库算水位：桌面端水位 **U+3332** ⇒ ⇒ **跳过 U+3333**（父仓正文里那个字指的是**并体事故的形状**、不是一条真实条目）＋ **跳过 U+3334／U+3335**（端脑那两枚）⇒ ⇒ 取 **U+3336**（本刀）／**U+3337**（下一刀）⇒ ⇒ 互不相同 ＋ 高于桌面端自己的水位 ＋ 零命中全树。字形由 `String.fromCodePoint()` 生成，不手打。

**Updated**: 2026-11-16 (㌲ **「「仍要朗读」—— 用户执意要听，就别替他省那一次」** —— 承影仓 U+3556 条（设备静音 ⇒ 不合成那一族）与影仓 U+3558 条（静音模式 ＋ 可恢复开关那族），本条记**桌面端这一侧的落点**、**判据与读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-16 | authority=measured | scope=project | source=影仓 U+3558 条（静音模式 ＋「仍要朗读」开关）｜ 改动：`src/lib/tts.ts` ＋ `src/components/chat/MessageSpeakButton.tsx` ＋ `src/i18n/{zh-CN,en-US}.json` ＋ `src/lib/__tests__/tts.test.ts` ＋ `src/components/chat/__tests__/MessageSpeakButton.test.tsx` ｜ 读数：vitest **37 过 / 0 红**（上一刀 35 ⇒ ⇒ **+2**）＋ `tsc --noEmit` **0 问题** ＋ 变异**当场红 1 条** ｜ 闸：影仓 U+3558 条的闸读数（**13 绿 / 9 红**，九道红**零命中本刀文件** ⇒ ⇒ 不代修、不销账）| status=active | supersedes=none

① **⚠️ 取证：桌面端这一侧「谁在出声」** —— ❶ **只有手动按钮**：`MessageSpeakButton` 是**唯一**调 `ttsService.speak` 的地方（逐字扫 `src/`）⇒ ⇒ 桌面端**没有**自动朗读 ⇒ ⇒ 这一侧的「跳过」只发生在**用户点了按钮**之后。❷ 那一发是 OpenAI 兼容的 **`/v1/audio/speech`** ⇒ ⇒ **一次请求＝一次模型合成**。❸ **兜底腿**（Web Speech API）是**系统本地**声音（零算力）⇒ ⇒ 但静音时**同样没人听得见** ⇒ ⇒ 一并跳过。

② **⚠️ 取证：这一格是「恢复的路」，不是「省算力」** —— ❶ 桌面端**没有**系统级响铃静音档（Windows 没有；macOS 的专注模式**只管通知**）⇒ ⇒ 「静音模式」那一档**只在 Android 侧**⇒ ⇒ 桌面端仍只查端点音量。❷ 但用户诉求里的第二半（「**回复的时候给个开关提示如果用户执意要打开也可以打开**」）**两端都要有** ⇒ ⇒ 上一刀的桌面端只有「已跳过」那一行提示 ⇒ ⇒ **点不动的提示等于没有路** ⇒ ⇒ 这一刀补上那个开关。

③ **✅ 落点 A：`tts.ts` 加 `force` 旁路** —— ❶ `TtsOptions` 加 `force?: boolean`（默认 `false`）⇒ ⇒ `DEFAULT_OPTIONS` 补 `force: false`。❷ `speak()` 里把 `opts` 的构造**提到探针之前** ⇒ ⇒ 判定改成 `if (!opts.force) { …探针… }` ⇒ ⇒ **force 时探针压根不被问**（不是「问到了但没跳」）。❸ ⚠️ **force 只绕过静音判定** ⇒ ⇒ 其余策略（降级腿、缓存、`shadow.tts.enabled` 偏好）**一字未动**。

④ **✅ 落点 B：按钮旁多一个「仍要朗读」** —— ❶ `MessageSpeakButton.tsx`：跳过提示旁出 `data-testid="message-speak-anyway"` 的按钮 ⇒ ⇒ 点它 ⇒ ⇒ `ttsService.speak(text, { lang, force: true })`。❷ 强制出声成功后 ⇒ ⇒ 那句「已跳过」提示**消失**（不然用户以为没点动）。❸ i18n 新键 `conversation.speakAnyway`（中英各一份）。❹ ⚠️ **既有判据的口径没变**：普通那条路仍逐字断言 `speak(text, { lang })` ⇒ ⇒ **不许**给普通路径也塞上 `force: false`（那会让既有判据失真）。

⑤ **⚠️ 途中一格（这一刀自己踩出来的）** —— **替身的返回值形状必须与真接口一致**：`ttsService.speak` 的替身要回 `{ spoke, skippedMuted }` ⇒ ⇒ 回 `undefined` ⇒ ⇒ 按钮读 `result.skippedMuted` 会炸 ⇒ ⇒ **假替身比假断言更早露馅**。⇒ ⇒ 这一刀新加的判据**逐字**断言 `toHaveBeenLastCalledWith('任何文本', { lang: 'zh-CN', force: true })` ⇒ ⇒ 因为「按钮看着能点、实际还是没声」是**失败长得像成功**那一族 ⇒ ⇒ 参数形状必须钉住。

⑥ **✅ 判据与读数** —— ❶ **新增 2 条**：`tts.test.ts`（**force ⇒ 探针压根不被问** ＋ 照常合成 ＋ `skippedMuted == false`）／ `MessageSpeakButton.test.tsx`（被跳过 ⇒ 出现「仍要朗读」⇒ 点它 ⇒ **逐字**带 `force: true` ⇒ ⇒ 成功后提示消失）。❷ **变异当场红**：把 `if (!opts.force)` 改成 `if (true)` ⇒ ⇒ **1 条红**，逐字是 `expected "spy" to not be called at all, but actually been called 1 times` ⇒ ⇒ 判据承重（不是「跑过就算」）。❸ **读数**：vitest **37 过 / 0 红**（上一刀 35 ⇒ ⇒ 本刀净增 2）＋ `tsc --noEmit` **0 问题**。

⑦ **⚠️ 仍然欠着的** —— ❶ **桌面端没有 quiet-mode 那一档** ⇒ ⇒ 「静音模式也不需要 tts」在桌面端**不成立**（Windows／macOS 没有系统级响铃静音档）⇒ ⇒ 那一档**只在 Android 侧**。❷ **macOS 那格只过了类型检查**（`cargo check` 在 Windows 上**编不到** macOS 分支）⇒ ⇒ 真机未验 ⇒ ⇒ 若它编不过，**macOS 构建会红**（风险在这一句里）。❸ **Linux 仍是「查不到」** ⇒ ⇒ 那一档**白烧算力**（但绝不吞声音）—— **故意**的取舍。❹ **兜底 `waveOutGetVolume` 没在本机走过**（COM 端点那一路先成功了）⇒ ⇒ 兜底路径未验。❺ **只查默认输出设备** ⇒ ⇒ 用户在音量混合器里**单独静音某个应用**，探针查不到 ⇒ ⇒ 那一格仍会白烧（**漏检只浪费算力，不吞声音**）。❻ **端脑/neuron 仓零改动** ⇒ ⇒ 省的是「**那一发合成**」，**不是**「模型常驻」。❼ 真 CI 待取（本仓未推远端）。

⑧ **⚠ 圈码：本条占 U+3332（㌲）** —— 插前**逐字扫全部账本**（`C:\Projects\iBLOC` 下 Depth 3 的每一本 `AGENTS.md`）⇒ ⇒ U+3558／3559／3332 **各 0 处** ⇒ ⇒ 取 **U+3558**（父仓）／ **U+3559**（移动端）／ **U+3332**（桌面端）⇒ ⇒ 三本**互不相同**（R1′ 跨账本不撞号）⇒ ⇒ ⚠️ 桌面端这枚**不是** `--next` 给的 332C ⇒ ⇒ 逐字扫出来 332C／332D／332E／332F／3330／3331／3333 **全部已被端脑或父仓占掉**（端脑账本占了 332C–3330，父仓账本占了 3331／3333）⇒ ⇒ 只有 **3332** 空着 ⇒ ⇒ **官方候选当线索，真判据是自己扫**。字形由 `String.fromCodePoint()` 生成，不手打。

**Updated**: 2026-11-16 (㌫ **「桌面端那一声**也不合成** —— 设备静音 ⇒ 省一次 TTS 算力」** —— 承影仓 U+3556 条（设备静音 ⇒ 不合成那一族），本条记**桌面端这一侧的落点**、**途中一格**、**判据与读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-16 | authority=measured | scope=project | source=影仓 U+3556 条（设备静音 ⇒ 不合成 TTS）｜ 改动：`src-tauri/src/device_audio.rs` **新** ＋ `src-tauri/src/lib.rs` ＋ `src-tauri/Cargo.toml` ＋ `src/lib/deviceAudio.ts` **新** ＋ `src/lib/tts.ts` ＋ `src/components/chat/MessageSpeakButton.tsx` ＋ `src/i18n/{zh-CN,en-US}.json` ＋ `src/lib/__tests__/deviceAudio.test.ts` **新** ＋ `src/lib/__tests__/tts.test.ts` ＋ `src/components/chat/__tests__/MessageSpeakButton.test.tsx` ｜ 读数：vitest **35 过 / 0 红** ＋ `tsc --noEmit` **0 问题** ＋ `cargo check --lib` **exit 0** ＋ `cargo test --lib device_audio` **9 过 / 0 红**（含**本机真读数** `{ muted: false, known: true }`）＋ 变异**当场红 2 条** ｜ 闸：影仓 U+3556 条的闸读数（**13 绿 / 9 红**，九道红**零命中本刀文件** ⇒ ⇒ 不代修、不销账）| status=active | supersedes=none

① **⚠️ 取证：桌面端这一侧「谁在出声」** —— ❶ **只有手动按钮**：`MessageSpeakButton` 是**唯一**调 `ttsService.speak` 的地方（逐字扫 `src/`）⇒ ⇒ 桌面端**没有**自动朗读 ⇒ ⇒ 这一侧省得比移动端少，但**用户点了也不该白烧**。❷ 那一发是 OpenAI 兼容的 **`/v1/audio/speech`** ⇒ ⇒ **一次请求＝一次模型合成** ⇒ ⇒ 静音时不该发。❸ **兜底腿**（Web Speech API）是**系统本地**声音（零算力）⇒ ⇒ 但静音时**同样没人听得见** ⇒ ⇒ 一并跳过。❹ **网页版没有系统音量 API** ⇒ ⇒ 那一格是「查不到」⇒ ⇒ 行为与今天**逐字一致**。

② **✅ 落点 A：Rust 探针（三态，零新增依赖）** —— `src-tauri/src/device_audio.rs`（**新**）⇒ ⇒ 命令 `device_audio_state`（**异步**：COM 初始化 + 跨进程查询要几毫秒 ⇒ ⇒ 同步命令会占住主线程）⇒ ⇒ 回 `{ muted, known }`。❶ **Windows**：COM **端点音量**（`IAudioEndpointVolume`：`GetMute` 拿**托盘静音**那个真开关 ＋ `GetMasterVolumeLevelScalar` 拿主音量标量）⇒ ⇒ ⚠️ **COM 必须先在本线程初始化**（Tauri 的命令跑在 tokio 工作线程上 ⇒ ⇒ 那些线程**没有** COM apartment ⇒ ⇒ 不初始化就 `CoCreateInstance` ⇒ ⇒ 直接 `CO_E_NOTINITIALIZED`，探针静默失效）；兜底 `waveOutGetVolume`（只看得到滑块）。❷ **macOS**：CoreAudio 默认输出设备（`mute` ＋ `volm`）。❸ **其它**：**查不到**（Linux 上 PulseAudio/PipeWire/ALSA 各有各的协议，零依赖读不出来）⇒ ⇒ 如实说「查不到」，不猜。❹ **规则只有一份**（`decide_muted`，纯函数 ⇒ ⇒ 可测）⇒ ⇒ 同一规则写两份实现 ⇒ ⇒ 变异只打掉一份时另一份会把断言喂饱（假绿教训）。❺ ⚠️ **零新增依赖**：`windows` 本来就是本仓的直接依赖 ⇒ ⇒ 只加 3 个 **feature**（`Win32_Media_Audio` ／ `Win32_Media_Audio_Endpoints` ／ `Win32_System_Com`）⇒ ⇒ **Cargo.lock 逐字未变**（sha256 `F6CC49FE…`，本刀前后同值）。

③ **✅ 落点 B：TS 侧跳过（一次都不发）** —— `src/lib/deviceAudio.ts`（**新**）⇒ ⇒ `probeDeviceAudio()` 用 `safeInvoke` ⇒ ⇒ **网页版自动落回「查不到」**（不抛、不猜）。`src/lib/tts.ts` ⇒ ⇒ `speak()` 最前面查探针 ⇒ ⇒ 静音 ⇒ ⇒ **`openaiClient.speech` 一次都不调** ⇒ ⇒ 连 Web Speech 兜底也不走 ⇒ ⇒ 零算力。⚠️ **「查不到」不跳** ⇒ ⇒ 宁可多合成一次，也绝不静默吞掉声音。

④ **✅ 落点 C：跳过要看得见** —— `MessageSpeakButton.tsx` ⇒ ⇒ 静音跳过时按钮旁出提示（`role="status"` ＋ `data-testid="message-speak-skipped"`）⇒ ⇒ 点了朗读却毫无动静又不一声 ⇒ ⇒ 就是「失败长得像成功」。⇒ ⇒ 提示**只挂一次**（没静音时**不许**一直挂着一句）。

⑤ **⚠️ 途中一格（这一刀自己踩出来的）** —— **`speak()` 的返回值口径变了**：从 `Promise<void>` 改成回 `TtsSpeakResult`（`{ spoke, skippedMuted }`）⇒ ⇒ 既有一条判据断言的是 `resolves.toBeUndefined()` ⇒ ⇒ 改成断言**真形状**（`{ spoke:false, skippedMuted:false }`）⇒ ⇒ 改口径≠ 降标准（新判据**更狠**：静音时**合成请求必须一次都没有**）⇒ ⇒ ⚠️ 替身的返回值形状也必须跟着改（替身回 `undefined` ⇒ ⇒ 按钮读 `result.skippedMuted` 会炸）⇒ ⇒ **假替身比假断言更早露馅**。

⑥ **✅ 判据与读数** —— ❶ **Rust 9 条**（`device_audio.rs` 内）：静音标志压过一切 ／ 主音量为 0 ⇒ 静音 ／ **「几乎为 0」也算静音**（浮点量化过 ⇒ ⇒ 漏检＝白烧算力）／ 有声 ⇒ 不静音 ／ **两样都没查到 ⇒ unknown（不是 unmuted）** ／ 三态构造 ／ **探针不许自己造出静音** ／ **本机真读数**（跑**真 COM**，不是打桩）。❷ **TS 12 条**：静音 ⇒ **合成请求 0 次** ＋ **Web Speech 0 次** ＋ 结果 `{spoke:false, skippedMuted:true}` ／「查不到」⇒ 照常合成 ／ 有声 ⇒ 照常合成 ／ **静音 ⇒ 连兜底腿都不走** ／ 探针四种降级（网页版／形状不认识／invoke 抛了 ⇒ 一律「查不到」）／ 按钮**看得见**跳过提示 ／ 没静音 ⇒ **不许一直挂着一句**。❸ **变异当场红**：把静音判定改成「永不跳过」⇒ ⇒ **2 条红**，逐字是 `expected "spy" to not be called at all, but actually been called 1 times` ⇒ ⇒ 判据承重。❹ **读数**：vitest **35 过 / 0 红** ＋ `tsc --noEmit` **0 问题** ＋ `cargo check --lib` **exit 0**（**零新增告警**：本仓那 1 条是**存量**的 `brain_face_base`）＋ `cargo test --lib device_audio` **9 过 / 0 红**（**本机真读数**：`[device_audio] 本机读数 = DeviceAudioState { muted: false, known: true }` ⇒ ⇒ COM 那一路在本机**真的查得到**，不是打桩）。

⑦ **⚠️ 仍然欠着的** —— ❶ **macOS 那格只过了类型检查**（`cargo check` 在 Windows 上**编不到** macOS 分支）⇒ ⇒ 真机未验 ⇒ ⇒ 若它编不过，**macOS 构建会红**（风险在这一句里）。❷ **Linux 仍是「查不到」** ⇒ ⇒ 那一档**白烧算力**（但绝不吞声音）—— **故意**的取舍。❸ **兜底那格（`waveOutGetVolume`）没在本机走过**（COM 端点那一路先成功了）⇒ ⇒ 兜底路径未验。❹ **只查默认输出设备** ⇒ ⇒ 用户在音量混合器里**单独静音某个应用**，探针查不到 ⇒ ⇒ 那一格仍会白烧（漏检只浪费算力，不吞声音）。❺ **端脑/neuron 仓零改动** ⇒ ⇒ 省的是「**那一发合成**」，**不是**「模型常驻」。❻ 真 CI 待取（本仓未推远端）。

⑧ **⚠ 圈码：本条占 U+332B（㌫）** —— 插前**逐字扫七本账本**（父仓 ＋ 移动端 ＋ 桌面端 ＋ src-tauri ＋ mobile/lib ＋ desktop/src ＋ mobile/android kotlin）⇒ ⇒ U+332B **0 处** ⇒ ⇒ 取 **U+332B**（桌面端自己的编号段；与父仓 U+3556、移动端 U+3557 **互不相同** ⇒ ⇒ R1′ 跨账本不撞号）⇒ ⇒ 字形由 `String.fromCodePoint()` 生成，不手打。

**Updated**: 2026-11-16 (㌪ **「供应商页那处模型行也显示模态 —— 覆盖面补齐：模型管理页 ＋ 供应商页」** —— 承影仓 U+3543 条（输入格式收口那族），本条记**落点**、**判据与读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-16 | authority=measured | scope=project | source=影仓 U+3543 条（输入格式收口那族）｜ 改动：`src-tauri/src/provider_manager.rs`（`entries_from_brain` 透传两字段）＋ `src/pages/ProvidersPage.tsx`（`ModelSummary` 接口补两字段 ＋ 模型类型行渲染 `<ModelInputModalities>`）＋ `src/pages/__tests__/ProvidersPage.inputModalities.test.tsx`（**新**，2 条判据）⇒ ⇒ **3 文件** ＋ 零新增依赖 ＋ 零新增端点 ｜ 读数：桌面端全量 **192 文件 / 1679 用例过 / 0 红 / 16 跳**（上一刀 191／1677 ⇒ ⇒ ＋1 文件 ＋2 用例）＋ `tsc --noEmit` **0 错** ＋ `src-tauri` `cargo check` **通过**（⚠️ 需 `RUST_MIN_STACK=67108864` ⇒ ⇒ 见 ③）| status=active | supersedes=none

① **⚠️ 落点：三处缺一不可** —— ❶ **Tauri 层要透传**：`src-tauri/src/provider_manager.rs` 的 `entries_from_brain` 从端脑响应里取模型清单 ⇒ ⇒ 不透传 ⇒ ⇒ Tauri 这层的 `ModelSummary` 里**根本没有模态字段** ⇒ ⇒ 前端再对也画不出来（**这才是上一刀那格「供应商页还没显示模态」的真正堵点**，不是前端漏画）。❷ **页面接口补字段**：`src/pages/ProvidersPage.tsx` 的 `ModelSummary` 补 `input_modalities`／`input_modalities_source` ⇒ ⇒ 不用 `any` 糊过去。❸ **复用组件**（不另写一遍）：模型类型行渲染 `<ModelInputModalities>` ⇒ ⇒ 徽章 ＋ 来源进 `title` 的行为**与模型管理页一致** ⇒ ⇒ 两页不会漂。

② **✅ 判据与读数** —— ❶ 新判据 `src/pages/__tests__/ProvidersPage.inputModalities.test.tsx` **2 条**：❶ 模型行**渲染出模态徽章**（`text / image / video`）**且来源进 `title`**（不许只给最终值 ⇒ ⇒ 「上游给的」与「我们按文档预设的」不许长得一样）；❷ **老数据没这个字段 ⇒ 不画徽章**（空 ＝ **不知道**，**不是**「只能吃文本」⇒ ⇒ 不骗人）⇒ ⇒ 两条都在**页面层**（不是组件层）⇒ ⇒ 钉的是「这一页真的接上了」。❷ 桌面端全量 **192 文件 / 1679 用例过 / 0 红 / 16 跳** ＋ `tsc --noEmit` **0 错**。

③ **⚠️ 途中一格：`src-tauri` 的 `cargo check` 先崩在**rustc 自己**身上** —— 首跑 exit `0xc0000409`（`STATUS_STACK_BUFFER_OVERRUN`）⇒ ⇒ 栈帧落在 `rustc_trait_selection`／`rustc_hir_analysis` ⇒ ⇒ **不是本刀代码的问题**（本刀那处只多透传两个字段）⇒ ⇒ 负控：**加 `RUST_MIN_STACK=67108864` 重跑** ⇒ ⇒ **通过**（`Checking shadow-desktop v0.1.0` ⇒ ⇒ `Finished dev profile in 1m 15s`）⇒ ⇒ **环境不是代码**（与 synapse 那条 502 同款：先分清环境还是代码，别照着猜想改）。

④ **⚠️ 仍然欠着的** —— ❶ **真桌面那一格没跑**（判据是页面级 ⇒ ⇒ 真机上供应商页模型行旁边那个徽章长什么样**没看过**）⇒ ⇒ 「组件接上了」≠「用户看得见」。❷ **真上游读数缺**（端脑那侧判据全用假上游）⇒ ⇒ 真供应商那份清单的模态**没在真上游验过**。❸ 真 CI 待取（本刀未推远端）。

⑤ **⚠ 圈码：本条占 U+332A（㌪）** —— 官方脚本给的候选是 **U+3329**（桌面端工作树面水位 U+3328）⇒ ⇒ 但 **U+3329 已被端脑那条在飞条目占着**（逐字扫命中 2 处）⇒ ⇒ 「落笔以提交树面为准」**≠** 可以不看别的账本 ⇒ ⇒ 逐字扫五本账本（父仓 ＋ 移动端 ＋ 桌面端 ＋ synapse ＋ 端脑）的 U+331E..U+3340 字形命中 ⇒ ⇒ U+3329 = 2 ／ **U+332A = 0** ⇒ ⇒ 取 **U+332A**。字形由 `String.fromCodePoint(0x332A)` 生成，不手打。

**Updated**: 2026-11-16 (㌨ **「桌面这一侧也要说清每条模型吃什么输入、那份模态是从哪来的」** —— 承影仓 U+3543 条（输入格式收口成一份真源），本条记**落点**、**判据**、**读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-16 | authority=measured | scope=project | source=影仓 U+3543 条｜ 改动：src/components/business/ModelInputModalities.tsx（**新**）＋ src/pages/ModelsPage.tsx（模型行接上）＋ src/lib/telencephalonClient.ts ＋ src/components/business/AddProviderModal/types.ts（两个类型补字段）＋ src/i18n/zh-CN.json ＋ en-US.json（各 5 键）＋ src/components/business/__tests__/ModelInputModalities.test.tsx（**新**，3 条判据）⇒ ⇒ **7 个文件** ＋ 零新增依赖 ｜ 读数：桌面端全量 **191 文件 / 1677 用例过 / 0 红 / 16 跳**（＋1 文件 ＋3 用例）＋ tsc --noEmit **0 错** ＋ 父仓 i18n 闸 **1064/1064 零问题**（zh 1602 / en 1602） | status=active | supersedes=none

① **⚠️ 为什么单独抽一个组件** —— 「吃什么」与「从哪来」要在**两处**用（模型管理页的模型行 ＋ 将来的供应商页模型行）⇒ ⇒ 两处各写一遍 ⇒ ⇒ 迟早漂 ⇒ ⇒ 收成一个组件；徽章显示模态词（`text / image`），**来源进 `title`**（悬停可见）⇒ ⇒ 不占版面但**说得清**。

② **✅ 落点** —— ❶ 新组件 `ModelInputModalities.tsx`：无模态 ⇒ **什么都不画**（老数据没这个字段 ⇒ ⇒ 不许画空徽章）；来源三种（上游／官方文档预设／默认）⇒ ⇒ 三种话不同。❷ 模型管理页的模型行接上（`models.input_modalities` ＋ `models.input_modalities_source`）⇒ ⇒ 顺手把「视觉」徽章的口径修好（端脑现在按**模态**推 ⇒ ⇒ 那个徽章终于会亮）。❸ 两份词表各 5 键（zh/en 都写）⇒ ⇒ 父仓那道 i18n 闸不红（它要求**被引用键在两份词表里都有值**）。

③ **✅ 判据与读数** —— ❶ 新组件判据 **3 条**：显示模态 ＋ **来源进 title**（不许只给最终值）＋ 三种来源显示不同的话 ＋ 没模态就不画。❷ 桌面端全量 **191 文件 / 1677 用例过 / 0 红 / 16 跳**（比上轮 ＋1 文件 ＋3 用例）＋ `tsc --noEmit` **0 错** ＋ 父仓 i18n 闸 **1064/1064 零问题**。

④ **⚠️ 仍然欠着的** —— ❶ **供应商页**那处模型行还没显示模态（只有模型管理页有）⇒ ⇒ 组件已抽好 ⇒ ⇒ 接上是「一行」的活。❷ **真桌面那一格没跑**（判据是组件级 ⇒ ⇒ 真机上模型行旁边那个徽章长什么样没看过）。❸ 两端**供应商页**的覆盖面暂不齐（手机有、桌面没有）。

⑤ **⚠ 圈码：本条占 U+3328（㌨）** —— 插前**逐字扫五本账本**（父仓 ＋ 移动 ＋ 桌面 ＋ synapse ＋ 端脑）的字形命中 ⇒ ⇒ 取 **U+3328**（五本皆 0 命中）⇒ ⇒ 字形由 `String.fromCodePoint(0x3328)` 生成，不手打。

**Updated**: 2026-11-16 (㌦ **「供应商卡片要说出这份模型清单是『实时拉的』还是『按官方文档预设的』」** —— 承影仓 U+3541 条（云供应商里 MiniMax 三四条 ＋ 「拉不到可用模型」那一格），本条记**落点**、**判据**、**读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-16 | authority=measured | scope=project | source=影仓 U+3541 条｜ 改动：src/pages/ProvidersPage.tsx（`ProviderEntry` 加 `models_source` ＋ 卡片上标出「按官方文档预设」＋ 图标导入加 `FileText`）＋ src/i18n/zh-CN.json ＋ en-US.json（各 1 键 `providers.modelsFromDocs`）＋ src/pages/__tests__/ProvidersPage.modelsSource.test.tsx（**新**，3 条判据）＋ 本条 ⇒ ⇒ **5 个文件** ＋ 零新增依赖 ｜ 读数：桌面端全量 **190 文件 / 1674 用例过 / 0 红 / 16 跳**（比上轮 +1 文件 +3 用例）＋ tsc --noEmit **0 错** ＋ 父仓 i18n 闸 **1063/1063 零问题**（词表 zh 1597 / en 1597 对齐） | status=active | supersedes=none

① **⚠️ 为什么要标出来** —— 同影仓 U+3541 条：端脑在「上游没有『模型列表』这个接口」时会顶上**按官方文档预设的清单**⇒ ⇒ 界面不说 ⇒ ⇒ 用户以为「拉通了」⇒ ⇒ 「失败长得像成功」。

② **✅ 落点** —— ❶ `ProviderEntry` 加 `models_source?: string`（与端脑那条 `models_source` 逐字对齐）❷ 卡片上「上次更新」那行下面加一行（琥珀色 ＋ `FileText` 图标）「这份清单按官方文档预设（不是实时拉的）」⇒ ⇒ 只在 `models_source === 'preset'` 时出现 ⇒ ⇒ 实时拉的那份**不标**。❸ 两份词表各 1 键（zh/en 都写）⇒ ⇒ 父仓那道 i18n 闸不红（它要求**被引用键在两份词表里都有值** ⇒ ⇒ 只加中文会判红）。

③ **✅ 判据（新文件 3 条）** —— ❶ 「按文档预设」⇒ ⇒ 界面标出来；❷ 「实时拉的」⇒ ⇒ 不标；❸ 老数据没这字段 ⇒ ⇒ 不标（「不知道来源」时不许乱标）。

④ **⚠️ 仍然欠着的** —— ❶ **真机那一格**：读数是**宿主跑 vitest**，真机上「刷新模型」后那行字未验。❷ 桌面端那**三份本地旧清单**（`src/lib/cloudProviders.ts` ＋ `src/pages/ModelsPage.tsx` ＋ `src/pages/SetupPage.tsx` 各抄一份 `DEFAULT_API_BASE` ＋ 类型表）**还在**⇒ ⇒ 它们与大脑目录**各说各话**（哪些供应商在目录里都不一样）⇒ ⇒ 「一个真相源」那笔老账本刀**没销**（只钉住了 MiniMax 那两行的值，既有闸 `cloudProviders.test.ts` 仍绿）。❸ 端脑那条兜底**只按预设 id 生效**⇒ ⇒ 自定义供应商（没有预设）拉不到时**照旧失败**（不糊弄）⇒ ⇒ 这是有意的。

**Updated:** 2026-11-11 (㌡ **「下拉『选项』黑底黑字 —— 弹层是原生控件，而页面从来没告诉它自己处于什么主题」** —— 承「失败长得像成功」族（下拉看起来像『主题坏了』，实际是**两套配色系统各画各的**），本条记**取证（三份 CSS ＋ 全仓 9 处原生 select 逐处读数 ＋ 主题挂载点）**、**第一因（原生弹层不读 CSS 变量，color-scheme 全仓零声明）**、**第二因（6 处 select 无显式文字色 ⇒ 可读性挂在 body 继承链上）**、**落点（三层修法）**、**全应用同类扫描清单**，以及**仍然欠着的**。)

> 信封：epoch=2026-11-11 | authority=measured | scope=project | source=官方读数（src/index.css ＋ src/App.css ＋ src/styles/tokens.css 全文；grep color-scheme 仅命中 .dark 选择器本身 ⇒ 零声明；全仓原生 <select> 9 处 className 逐处；stores/themeStore.ts:107 .dark 挂 documentElement）｜ 改动：src/index.css（:root/.dark color-scheme ＋ select option 钉 popover token ＋ option:disabled 灰化）＋ src/pages/ProvidersPage.tsx（4 处补 text-foreground）＋ src/pages/JdmEditorPage.tsx（1 处）＋ src/components/business/CapabilityDefaultsCard.tsx（1 处）＋ 本条 ⇒ ⇒ **5 个文件** ⇒ ⇒ 零新增文件 ＋ 零新增依赖 ＋ 零 ci.yml 改动 ＋ 不碰兄弟在飞面（git status 逐条核对：DocumentPage/i18n/src-tauri 两文件/ci.yml/scripts/playwright-report 均与本刀路径不相交）| status=active | supersedes=none

① **⚠️ 取证（「选项纯黑、字体也黑」的机械证据链）**
　❶ **主题侧**：tokens.css 由 design-tokens.json 生成（勿手改）；亮色 --foreground: 240 10% 3.9%（近黑）／暗色 0 0% 98%（近白）；.dark class 由 themeStore.ts:107 toggle 在 **documentElement** 上。
　❷ **弹层侧**：原生 <select> 的下拉弹出层是 WebView2/Chromium 的**原生控件窗口**，底色与文字色由 UA 按 **color-scheme** 决定 —— 而 grep 三份 CSS，color-scheme **零声明** ⇒ ⇒ 弹层按「系统」深浅画底色，option 文字却继承页面前景色（CSS 变量算的）⇒ ⇒ **系统深色 ＋ 页面亮色**的组合 ＝ 黑底 ＋ 黑字 ⇒ ⇒ 用户看到的正是这个。
　❸ **承载面清单（全仓 9 处原生 select，逐处读数）**：ProvidersPage L938/L967（模型选择，无文字色）／L1071（导出，有 text-foreground）／L1283/L1399（接口标准，无）｜SettingsPage L1139（有 text-popover-foreground）｜JdmEditorPage L500（无）｜CapabilityDefaultsCard L205（无）｜TaskEditDialog L177/L199（有）｜EndbrainTaskSection L266（有；注释说明故意用原生 select 以便 jsdom fireEvent.change 可测、不用 Radix）⇒ ⇒ **6 处无显式文字色**。

② **⚠️ 第一因：原生弹层不读 CSS 变量 —— 「主题」只对文档树成立，对原生控件不成立**
　❶ 整个主题体系（tokens.css ＋ Tailwind 语义色）只作用在**文档树**上；原生 select 弹层是另一个绘制世界，只认 color-scheme 与 UA 默认 ⇒ ⇒ 「设了 --background」对弹层是**空气**。
　❷ ⇒ ⇒ **通用形态：凡是「系统原生控件」（select 弹层／滚动条／checkbox／autofill）都必须用 color-scheme 显式登记主题，否则它跟系统走、页面跟 token 走 —— 两个真相源必然打架。**

③ **⚠️ 第二因：可读性挂在隐式继承链上**
　❶ body 有 text-foreground ⇒ 后代全继承；6 处 select 自己不写色 ⇒ 表面正常、依赖链脆弱（中间插入一层带色容器就翻车）⇒ ⇒ **通用形态：承载可读性的关键色要显式写在离内容最近的一层。**

④ **✅ 落点（三层修法，5 个文件）**
　❶ **src/index.css @layer base**：:root { color-scheme: light } ＋ .dark { color-scheme: dark }（根治弹层 UA 色脱钩）＋ select option { background-color: hsl(var(--popover)); color: hsl(var(--popover-foreground)) } ＋ option:disabled 用 muted-foreground（「未下载不能选」仍灰化可见）⇒ 弹层可读**不再依赖 UA 默认配色**（双保险；tokens.css 是生成文件 ⇒ 规则只能住 index.css）。
　❷ **6 处补 text-foreground**：ProvidersPage ×4 ＋ JdmEditorPage ×1 ＋ CapabilityDefaultsCard ×1（已有色的 3 处不动）。

⑤ **✅ 全应用同类扫描清单（「还有很多处」的完整答案）**
　❶ **排除（有意设计、可读）**：bg-black/60~80＋text-white 的遮罩/删除钮（ConversationPage L1056、ModelsPage L1126、LocalEnginePanel L691、alert-dialog L21、dialog L22）｜彩色底＋text-white 的按钮/徽标 13 处（ui/button.tsx success/warning/info、FlowsPage、SetupPage、VoicePage 等）｜SetupPage L42 Vercel 品牌色 #000000｜内联动态色均配底色或 bestForeground 机制（SettingsPage L1583/L1601/L1605、AgentCard L45/L50、ProviderCard L33、ModelsPage L399）。
　❷ **顺带登记（不是可辨识性缺陷，是风格债，本轮不动）**：FlowsPage L31/L51 bg-blue-500/bg-green-500 硬编码彩色（与 token 体系脱钩）｜ModelsPage L399 内联 color:#fff。⇒ ⇒ 「黑底黑字／白底白字」级的**可辨识性**缺陷：**select 弹层这一族是全部**。

⑥ **✅ 判据与分级读数**
　❶ **承载级**：vite build **EXIT=0**（✓ built in 29.31s）＋ tsc --noEmit **EXIT=0**（全仓，含在飞面）＋ 产物 CSS（dist/assets/index-*.css）逐字含 color-scheme 与 select option 规则（select option 命中 **2** 处 ＝ 含 :disabled）＋ 改动形状（index.css 一块插入 ＋ 4 文件 className 各补 1 个 token）。
　❷ **行为面（亮色零变化论证）**：亮色下 color-scheme:light ＝ UA 默认 ⇒ 原本正常的亮色弹层**零行为变化**；暗色／系统深色下弹层从「系统色」改挂「主题 token」⇒ 缺陷面修复。
　❸ **真机级**：⚠️ **待用户复看**（WebView2 原生弹层是 OS 窗口，自动化取不到屏幕读数）—— 复看路径：系统深色模式下打开应用，开任一下拉（ProvidersPage 模型选择最直接）。

⑦ **⚠️ 仍然欠着的**
　❶ 真机级读数（见 ⑥❸）。
　❷ **原生 select 无法完全消灭**（EndbrainTaskSection 注释：Radix 在 jsdom 里只能靠指针事件 ⇒ 判据钉不住 ⇒ 故意保留原生）⇒ color-scheme ＋ option 兜底就是这一族的**长期形状**，不是权宜。
　❸ FlowsPage/ModelsPage 风格债（见 ⑤❷），另刀。

⑧ **⚠ 圈码：本条占 U+3321 (㌡)** —— 号按官方口径取（取样时刻 2026-11-11T08:09:00.058Z ＠ HEAD 27705270；取号闸逐 space 候选**已自动跳过**被移动端占用的 U+3320 ⇒ 桌面端三面候选头一个 ＝ U+3321；码位闸三面零违规 EXIT=0）⇒ 方块字由 String.fromCodePoint 生成，不手打。
**Updated:** 2026-11-02 (㋱ **「端脑换实例 ⇒ 桌面端静默重建会话 ⇒ 模型上下文被静默清零」** —— 承父仓㋫ 条里那条**只到读源码**的桌面端同族缺陷（松散子串判错误类型 ⇒ 静默重试 ⇒ 失败长得像成功），本条把它变成**真浏览器里跑出来的读数**：真 React 代码 ＋ 真 HTTP ＋ 真 SSE ＋ 真 localStorage。)
① **⚠️ 病（为什么它是「失败长得像成功」）**：桌面端发送重试（`src/pages/ConversationPage.tsx:578`）用**五个松散子串**判「这是不是会话错误」：`session` / `not found` / `invalid` / `expired` / `conversation` ⇒ 命中且是第一次尝试 ⇒ `setSessionId(id, '')` ⇒ **静默重建** ⇒ `continue` ⇒ ⇒ **第一次失败被吞掉** ⇒ ⇒ 界面**零异常** ⇒ ⇒ 而模型那边已经换了一个**空会话**。
② **✅ 真机读数（浏览器形态，Chromium 151）**：**23 条断言 / 0 红 / EXIT=0**（四模式）—— `live` 6 过（正控：认识会话 ⇒ 不重建，服务端历史轮数 = 3，模型说「记得」）／ `notfound` 8 过（主案：404 ⇒ **换了会话 id**（`stale-session-xyz` → `srv-1`）⇒ **服务端历史轮数 = 0** ⇒ 模型明说「看不到你前面说过的话」⇒ **界面没有报错**）／ `substring` 5 过（反向验证）／ `other` 4 过（同族更坏）。
③ **⭐ 上下文被清零是「界面看得见」的证据，不是推断**：替身端脑给每个会话数轮次，并在 SSE 里回报「服务端这一轮看到的历史轮数」⇒ ⇒ 那句回复**本身就是服务端视角**（界面上写着「（服务端这一轮看到的历史轮数：0）我这边看不到你前面说过的话。」）⇒ ⇒ 同时**旧消息仍在界面上** ⇒ ⇒ 用户以为上下文还在，模型其实已经失忆。
④ **✅ 反向验证（判据有分辨力）**：① **把响应体的 `conversation not found` 换成不含那五个子串的句子** ⇒ ⇒ 读数**翻转**（不重建 ⇒ 界面报错）⇒ ⇒ 说明判据盯的是那个行为，不是恒绿；② **把 `isSessionError` 拆成恒 false**（临时改，**验完按哈希逐字还原**：`C57DE0C1…`）⇒ ⇒ 主案**恰好 5 条红**、正控与反向验证**仍全绿** ⇒ ⇒ 断言承重。
⑤ **⚠️⚠️ 同族更坏的一条**：`other` 模式＝**500 + `conversation service unavailable`**（**根本与会话无关**的故障）⇒ ⇒ 照样命中 `conversation` 子串 ⇒ ⇒ 照样静默重建 ⇒ ⇒ **上下文照样被清**、界面照样零异常 ⇒ ⇒ 「松散子串」不只是「会话失效时误判」，而是**任何提到 conversation 的错误都会清掉模型上下文**。
⑥ **⚠️ 边界（必须说清）**：① **浏览器形态 ≠ Tauri 真机窗口** ⇒ 读数只覆盖「客户端这一侧」，Tauri 那一侧仍未验；② 跑的是 **生产构建**（`vite build --mode web`）⇒ ⇒ 那一次 404 **不会**弹全局错误框（`lib/httpInterceptor.ts` 只在 `import.meta.env.DEV` 或 `?debug=1` 时装）⇒ ⇒ 「界面零异常」在**真实用户形态**成立；③ 替身端脑是**宿主端的假端脑** ⇒ 验的是客户端（路由 → 真 client → 真 HTTP → 真 404 → 真重建 → 真控件树 → 真浏览器屏幕）。
⑦ **📄 复跑办法（已入库）**：`shadow-desktop/scripts/prove-session-loss-silent-reset.mjs --all`（+`scripts/session-loss-stub.mjs` 替身端脑）⇒ ⇒ 每次自己 `vite build` ⇒ ⇒ 跑的是当前代码；产物在 `artifacts/desktop-session-loss/<mode>/`（含界面文字、截图、替身端脑逐条记账）。
⑧ **⚠️ 还欠的（且有三个产品决定未拍板）**：① **修法归产品/同伴**：要不要对用户说「上下文被重置了」？② 「五个松散子串」要不要换成**确切形状**（状态码/错误码）？③ 端脑换实例时**客户端能不能提前知道**（而不是事后靠 404 猜）？⇒ ⇒ 这三条**本轮只取证、没改产品代码**。
⑨ **✅ 顺带量到的一条（2026-11-08 已收口 ⇒ 见父仓 `AGENTS.md` ㏄ 条）**：`lib/prefrontalClient.ts` **曾** 在**模块加载时**就 `new PrefrontalClient(prefrontalUrl())` ⇒ `setBaseUrl` ⇒ ⇒ **它会覆盖掉 localStorage 里用户配的端脑地址**（store 的 `onRehydrateStorage` 随后又同步给 client）⇒ ⇒ 地址的真相源其实有**两处**，而**模块加载顺序**决定谁赢 ⇒ ⇒ 本实验因此**不能**靠 localStorage 预置地址 ⇒ 只能靠 `VITE_PREFRONTAL_URL` 指过去 ⇒ ⇒ **真相源已并成一处**（store 的 `connection.baseUrl`）⇒ ⇒ 现在**可以**靠 localStorage 预置地址了（真浏览器读数：用户配的那台收到全部流量、构建期那台**零请求**；同一脚本只退回那一个文件重跑 ⇒ **读数翻转** ⇒ user=0/build=4 ⇒ ⇒ 断言承重）。

⑩ **✅ 桌面端旧方言清理（2026-11-08 已收口 ⇒ 见父仓 `AGENTS.md` 㐇 条）**：peer 注册失败以前被 `.catch(() => {})` 吞掉、然后**编造**一个 `reachable: true` 的 peer 加进列表（失败长得像成功）⇒ ⇒ 现在失败就失败、**说出来**、**不许**进列表；peer 列表读失败以前显示「未发现节点」的空态（**读不到 ≠ 没有**）⇒ ⇒ 现在说「读不到」＋带出原因，**空态只在真的读到空列表时出现**；错误呈现＝**上下文（译文）＋ 原因（原文）两者都在**（不再把裸 `HTTP 404` 甩给用户）；`agentStore.fetchAgents`（打旧的 `/api/agents`、且会**静默覆盖**用户自建的 custom agents、无调用方）**删掉**，`PrefrontalClient.listAgents/getAgent` 同删 ⇒ ⇒ 端点对照表 **154 → 152 条**（18 differs → 16 differs）；读数：vitest **147 文件 / 1393 passed / 1 failed**（唯一那条红＝**在飞**的 `accent.g.ts` 生成物漂移，不归本刀）、`tsc --noEmit` **EXIT=0**、两个对话框 **44 条全过**（含 4 条新增纪律断言）＋ **反向验证两轮**（退回旧组件 ⇒ 3 红；注入「失败也照样编造 peer」⇒ 那条单独红）⇒ ⇒ 断言承重。

⑪ **✅ 「失败长得像成功 / 读不到 ≠ 没有」第二刀（2026-11-08 已收口 ⇒ 见父仓 `AGENTS.md` 㐉 条）**：`stores/videoSourceStore.ts` 的推送以前是 `.catch(() => {})` ⇒ ⇒ PUT 失败被吞、`sync` 仍是 `'idle'` ⇒ ⇒ `VideoSourcesCard` 的徽章显示**「已同步」**（界面与端脑说的不是一回事）⇒ ⇒ 现在失败 ⇒ ⇒ `sync='stale'` ＋ 记下**原始原因**（新增 `syncError`），成功 ⇒ ⇒ `'idle'` ＋ 时间戳；`pages/DocumentPage.tsx` 以前读失败是 `.catch(() => setEvents([]))` ⇒ ⇒ 渲染成「No events recorded for this session.」（**读不到被说成没有**）⇒ ⇒ 现在**说「读不到」＋原因**，那个「没有事件」的文案只在**真的读到空列表**时出现，报告读失败也有**明确的一行**；读数：vitest **149 文件 / 1398 passed / 1 failed**（唯一那条红＝**在飞**的 `accent.g.ts` 生成物漂移，不归本刀）、`tsc --noEmit` **EXIT=0**、新增 **5 条**测试全过 ＋ **反向验证**（两个源文件退回旧版 ⇒ **3 条纪律断言变红**、**2 条孪生仍绿**）⇒ ⇒ 断言承重。

⑫ **✅ 「失败长得像成功」闸已落地（2026-11-08 ⇒ 见父仓 `AGENTS.md` 㐎 条）**：新增 `scripts/check-failure-masking.mjs` —— 五条**形状**判据（R1 `.catch(() => {})` / R2 吞成标量 / R3 吞成空数组 / R4 读失败⇒渲染成空 / R5 空 catch 块），判据跑在**剥掉注释**的文本上（注释里的字样不算命中）＋ **债务清单 9 条**（每条写清 why / when）＋ **自检 14/14**（每条规则都有正控 ＋ 孪生 ＋ 判定逻辑三条）⇒ ⇒ 读数：扫 **266** 个源文件、落点 **10 处** ⇒ ⇒ **绿**；已接进 CI（「Brain gates」job 两步，YAML 闸 6 文件全过）⇒ ⇒ ⚠️ 落点里 **4 条是真缺陷**（`RecordingPanel` 报告读失败 / `ResonancePage` 复制失败被吞 / `HfTokenSettings` 读 token 失败静默 / `telencephalonStore.refreshFlows` 空 catch）⇒ ⇒ **下一刀逐个修**，每修一处 ⇒ ⇒ 从债务清单**销账**（闸会红着提醒）⇒ ⇒ 清单**只会变短**。

⑬ **✅ 「失败长得像成功」族销账 1/4（2026-11-08 ⇒ 见父仓 `AGENTS.md` 㐏 条）**：`stores/telencephalonStore.ts` 的 `refreshFlows` 以前是 `catch { }` ⇒ ⇒ 读失败 ⇒ 列表空着、**连错误都不记** ⇒ ⇒ 界面说「没有流程」（**读不到被说成没有**）⇒ ⇒ 改成**记错误**（与同 store 的 `refreshLobes`/`checkHealth` 同款）＋ 成功时清空 `error`；新增 **2 条**测试全过 ＋ **反向验证**（退回旧版 ⇒ 两条全红）⇒ ⇒ **闸的销账机制第一次实战跑通**：修好后命中消失 ⇒ ⇒ 闸红 ⇒ ⇒ 从债务清单删掉那一条 ⇒ ⇒ 闸回绿（**9 → 8 条**）⇒ ⇒ 剩下 **3 条**真缺陷（`RecordingPanel` 报告读失败 / `ResonancePage` 复制失败被吞 / `HfTokenSettings` 读 token 失败静默）⇒ ⇒ 下一刀逐个修 ＋ 逐个销账。
⑭ **✅ 「失败长得像成功」族销账 2/4（2026-11-08 ⇒ 见父仓 `AGENTS.md` 㐒 条）**：`RecordingPanel` 的报告/事件读失败以前被 `.catch(() => null)` 吞掉 ⇒ ⇒ 「读不到」被说成「没有报告」；`ResonancePage` 的复制失败被 `.catch(() => {})` 吞掉 ⇒ ⇒ 用户以为配对码已复制（复制按钮那处连 catch 都没有）；`HfTokenSettings` 读 token 失败**根本进不了 catch**（`safeInvoke` 自己吞成 null ⇒ ⇒ 界面永远显示「未配置」）⇒ ⇒ 现在三处都改成**三态**（读失败说「读不到」＋原因 / 读到空才说「没有」），并各配一个**孪生**测试；顺带把闸的两个判据盲区量出来并升级（R4 补 try/catch 形态、R5 扩到跨行 ⇒ ⇒ 实测跨行空 catch 漏网 **27 处** ⇒ ⇒ 逐条分类登记进债务清单）⇒ ⇒ 闸自检 14/14 → **22/22**。
⑮ **✅ 「失败长得像成功」族销账 3/4（2026-11-08 ⇒ 见父仓 `AGENTS.md` 㐓 条）**：`WorkflowStudioPage` 的存档读写以前是**两个空 catch** —— 读失败 ⇒「无存档 — 空画布」（**读不到被说成没有**）、写失败（配额满）⇒「静默」（**写不进被说成写进了**）⇒ ⇒ 现在两个方向都有「上下文（译文）＋ 原因（原文）」；另两条**零调用方**的孤儿 API 直接删掉（`storage.clearKey` / `ttsService.setEnabled` —— 写失败静默 ＋ 没人调用）⇒ ⇒ 债务清单 **21 → 18 条**、⚠️ 真缺陷 **4 → 1 条**（剩下那条在并行会话在飞的 `SettingsPage.tsx` 里 ⇒ 不碰）。



# PROJECT KNOWLEDGE BASE

**Updated:** 2026-11-02 (㋰ **「桌面端不再自己管供应商 —— 它管的是大脑真正在用的那份」** —— 承父仓㋰ 条与端脑仓㋯ 条（用户拍板「云端供应商、本地模型、agent、mcp 等等都由大脑直接提供接口，两端保持一致」），本条记**`provider_manager.rs` 整文件改成薄代理**、**旧注册表的一次性导入**、**单测**与**读数**。)
① **✅ `src-tauri/src/provider_manager.rs` 整文件重写为薄代理**（19 KB）：`brain_base()` = `http://{telencephalon_http::DEFAULT_ADDR}`（127.0.0.1:60080）＋ `brain_headers()` 递 `x-admin-token`（**一把** ⇒ 读门与写门都开；⚠️ 绝不塞空串 —— 空串与空串相等 ⇒ 等于把门骗开）＋ `brain_get/post/put/delete`（**错误原样带出**）＋ 纯函数 `entry_from_brain` / `derive_standard` / `entries_from_brain` / `legacy_to_add_body` / `ids_present`（⇒ 单测能直接钉形状）＋ `provider_presets()` **直接读 `synapse::providers::catalog`**（⚠️ `ProviderPreset` 的字段是 `&'static str` ⇒ 只能由那份**静态目录**构造 ⇒ 而大脑那个端点回的**正是同一份** ⇒ ⇒ **一个来源、零漂移**）⇒ ⇒ **12 个命令的名字与返回类型一字未改** ⇒ ⇒ 前端 `ProvidersPage.tsx` **零改动**。
② **✅ 旧本地注册表一次性导入**：条件 = 本机还没导过（标记文件）⇒ ⇒ **逐条幂等**（同 id 跳过）⇒ ⇒ **失败可重试**（标志只在真干完之后才置位）⇒ ⇒ 导完**不删**旧文件 ⇒ ⇒ `new_manager()` 保留（只作旧文件的读取源）⇒ ⇒ **`lib.rs` 一个字节不用动**。
③ **⚠️⚠️ 顺带修掉一处「失败长得像成功」**：大脑回的**不是 JSON** 时，错误原本只有一句「形状不对：expected value at line 1 column 1」⇒ ⇒ 真原因（存储错误 / schema 过期）被换掉了 ⇒ ⇒ 现在错误里**带上大脑的原话**（`大脑回的形状不对：…（大脑原话：…）`）—— 与移动端那次「先读文本 ⇒ 是 JSON 就解析 ⇒ 不是就把服务端那句话原样说出来」是同一条纪律。
④ **✅ 单测（13 条）**：`cargo test --lib provider_manager` ⇒ **13 passed / 0 failed**（9 条纯函数：base_url 别名 / api_base 回落 / api_standard 派生 / 大脑说的赢过派生的 / 旧数据没 enabled ⇒ 默认启用 / 没 key ⇒ None 而不是空串 / 默认模型来自目录 / 旧配置导入带真 key / 列表形状不对 ⇒ 报错而不是空列表；**4 条对着「假大脑」跑真链路**：大脑的原话进错误 / 非 JSON 的回带出大脑原话 / 按预设加**只发 key**（不自己编 base_url 与模型列表）/ 大脑不在要说「连不上大脑」）⇒ ⇒ ⚠️ **反向验证**：把「大脑原话」那段退回原样 ⇒ ⇒ **恰好 1 条红** ⇒ ⇒ 断言承重、不是恒绿。
⑤ **⚠️⚠️ 顺带修掉一处「桌面端单测一直没人跑过」**：`src-tauri/src/config_manager.rs:235`（`684be0f`，今天 00:05）把 `ConfigManager` 的 `update_hippocampus_data_dir` 当成 `AppConfig` 的方法调 ⇒ ⇒ **`cargo test --lib` 整个编不过** ⇒ ⇒ 改 1 行（直接设字段）才跑得出上面这些 ⇒ ⇒ **教训**：仓库里「有测试」不等于「测试跑得起来」。
⑤ **⚠️ 还欠的**：**桌面端那 10 分钟周期刷新仍挂在旧的本地管理器上**（`src-tauri/src/lib.rs:297-302`，**在飞文件** ⇒ ⇒ 本轮没碰）⇒ ⇒ 它刷的是**没人读**的那份 ⇒ ⇒ 周期刷新要搬进端脑；**`ProviderCard.tsx:68` 用 `model.enabled` 判状态，而 `ModelSummary` 没有这个字段** ⇒ ⇒ 徽章恒为 offline（界面在说谎，未处理）；**真机 UI 未验**。

**Updated:** 2026-11-02 (Cortex 清干净 ＋ **收尾**：闸升级成「白名单 ＋ 上下文限定」＋ video-sources 三方归一 —— 见文末「STATE STATUS (2026-11-02, Cortex 清干净的**收尾** —— 闸从「词级白名单」升级成「白名单 ＋ 上下文限定」，顺带修掉 video-sources 的三方三种写法)」)**Project:** shadow-desktop (Layer 4 — Interaction)
**Sprint-2 status:** ✅ MCP management wired through cortex — AgentsPage per-card binding panel + bind modal + 12 new cortexClient methods + 18 i18n keys. 10 AgentsPage + 10 chartbi + 20 lib vitest tests passing. TypeScript clean. **Post-audit-cycle (2026-09-24/25)**: recording mode R1-R4 closed, MCP catalog 5×28 + transport-aware MCPPage, Workflow Studio v1 (R-12/R-13), subsystem management panel client, cortex sidecar replaced with embedded encephalon. Companion E2E assessment: [`../../docs/superpowers/architecture/2026-09-25-e2e-coverage-assessment.md`](../../docs/superpowers/architecture/2026-09-25-e2e-coverage-assessment.md).

## ARCHITECTURAL ROLE

Shadow-Desktop is the **Interaction Layer** (Layer 4) of the Shadow Platform 4-layer architecture. It is a **thin UI client** that talks to:

- **Agent Layer** (Prefrontal) via OpenAI `/v1/*` and A2A protocols
- **Engine Layer** (optional, when bundling local models) via OpenAI `/v1/*`

**Reference**: `/home/ibloc/Projects/docs/superpowers/specs/2026-06-04-shadow-architecture-redesign.md`

## KEY PRINCIPLE: THIN CLIENT

The desktop app should NOT directly know about LLM/TTS/ASR internals. It only:
1. Sends user input to Agent (OpenAI `/v1/chat/completions` or A2A)
2. Receives streamed responses (SSE / WebSocket)
3. Plays TTS (via browser `Audio` element from `/v1/audio/speech` response)
4. Captures mic audio (WebRTC for Companion Mode)
5. Renders UI (React 19 + Tauri 2)

## UI COMPONENTS

**必须优先使用 shadcn/ui 组件**，避免自行实现基础 UI 功能。详见 `UI_COMPONENT_SPEC.md`。

已安装的 shadcn/ui 组件：Button, Input, Textarea, Label, Select, Dialog, AlertDialog, Tabs, Badge, Card, Progress, Skeleton, Separator, Toast (Sonner), Tooltip, Popover, Dropdown Menu, Command, Table, Calendar, DatePicker 等。

## STRUCTURE

```
shadow-desktop/
├── src/                          # TypeScript frontend (React 19)
│   ├── App.tsx                   # Root
│   ├── main.tsx                  # Entry
│   ├── pages/                    # Routes
│   │   ├── ConversationPage.tsx  # Includes CompanionModePanel (WebRTC)
│   │   ├── AgentsPage.tsx
│   │   ├── SettingsPage.tsx      # Models section = provider CRUD + LocalEnginePanel
│   │   ├── SetupPage.tsx
│   │   ├── MCPPage.tsx
│   │   ├── MemoryPage.tsx
│   │   ├── SkillsPage.tsx
│   │   └── TaskBoardPage.tsx
│   ├── components/
│   │   ├── AppInitializer.tsx
│   │   ├── Layout.tsx
│   │   ├── DatabaseSettings.tsx
│   │   ├── business/             # Business components
│   │   └── ui/                   # Reusable UI primitives
│   ├── stores/                   # Zustand stores
│   │   ├── companionModeStore.ts # NEW: WebRTC companion state
│   │   ├── conversationStore.ts
│   │   ├── agentStore.ts
│   │   ├── resonanceStore.ts
│   │   └── ...
│   ├── lib/                      # Utilities
│   │   ├── webrtcCompanion.ts    # NEW: RTCPeerConnection + WebSocket signaling
│   │   ├── prefrontalClient.ts   # OpenAI-style HTTP client
│   │   └── ...
│   ├── i18n/
│   ├── hooks/
│   └── types/
└── src-tauri/                    # Tauri 2 backend (RUST — Layer 3 host)
    ├── src/lib.rs                # Prefrontal embedding + window mgmt
    └── Cargo.toml
```

## INBOUND PROTOCOLS (calls Prefrontal)

All HTTP calls go to standard endpoints. **No custom Tauri invoke for chat!**

```typescript
// LLM Chat (streaming)
POST {host}/v1/chat/completions
  body: { model, messages, stream: true }
  returns: SSE

// TTS
POST {host}/v1/audio/speech
  body: { model: "tts-1", input: "Hello", voice: "alloy", response_format: "mp3" }
  returns: audio/mpeg

// ASR (when needed)
POST {host}/v1/audio/transcriptions
  body: multipart { file, model: "whisper-1" }
  returns: { text }

// Sessions
POST {host}/api/sessions
GET  {host}/api/sessions/{id}

// WebSocket streaming
WS {host}/api/sessions/{id}/ws

// WebRTC (Companion Mode)
POST {host}/api/sessions/{id}/webrtc/offer  → { sdp: answer, ice: ... }

// Agent discovery
GET  {host}/.well-known/agent.json  → A2A AgentCard

## CORTEX-SPECIFIC ENDPOINTS (Sprint 1)

> **DEPRECATED 2026-09-22:** the cortex sidecar has been replaced by the
> embedded `encephalon` crate (at `C:/Projects/iBLOC/encephalon/`) — see
> the rewrite in `src-tauri/` (`Cargo.toml`, `src/lib.rs`, `src/video_source.rs`).
> The Rust backend now boots an in-process `Encephalon` + `diencephalon::Thalamus`
> in `setup()`; the old `cortex_manager.rs` sidecar spawner is deleted.
> This **frontend** cortexClient still hits the listed `/api/cortex/*` HTTP
> endpoints, which **do not currently exist** on the in-process encephalon.
> A follow-up PR must either (a) add an HTTP surface to encephalon mirroring
> these routes, or (b) rewrite cortexClient.ts to call Tauri commands instead.
> Until then the corticalAgent MCP UI is non-functional.

The actual runtime talks to **Cortex**, not Prefrontal. The cortexClient in `src/lib/cortexClient.ts` is the canonical caller for everything except chat/TTS/ASR (which still go through `prefrontalClient.ts` against the cortex `/v1/*` shim).

```typescript
// AgentsPage surface (Sprint 1)
GET    /api/cortex/agents                  → list installed lobes (Native + Wasm + Prompt + External)
POST   /api/cortex/agents/scan            → probe 6 external CLIs (opencode, claude-code, codex, openclaw, aider, continue)
POST   /api/cortex/agents/sync/{provider_id} → promote scan row → LobeKind::External
GET    /api/cortex/agents/discover        → A2A-shaped discovery payload
GET    /api/cortex/agents/search?skill=&q= → lexical agent search (desktop AgentsPage search bar)
GET    /api/cortex/agents/mirror?limit=N  → raw hippocampus Dimension::Agent memory rows

// Admin (requires CORTEX_ADMIN_KEY)
POST   /api/cortex/admin/agents/create         → pure-prompt agent with system_prompt
POST   /api/cortex/admin/agents/install        → base64 / URL WASM upload
GET    /api/cortex/admin/agents/installed      → list installed WASM with sha256 + size
DELETE /api/cortex/admin/agents/{name}/{version} → uninstall WASM (cleans up filesystem mirror)
POST   /api/cortex/admin/agents/generate-description → LLM-backed description generator

// MCP surface (Sprint 2 — wasm-only transport)
GET    /api/cortex/mcp/servers                  → McpServerList (id, name, wasm, state, tools)
GET    /api/cortex/mcp/servers/{id}/tools       → live McpToolSummary[] (lazy fetch)
GET    /api/cortex/mcp/agents/{name}/servers    → bindings for an agent
GET    /api/cortex/mcp/agents/{name}/tools      → flattened tools across all bindings
POST   /api/cortex/admin/mcp/servers            → register (name + wasm ref + sha256)
DELETE /api/cortex/admin/mcp/servers/{id}       → uninstall (cascade bindings)
POST   /api/cortex/admin/mcp/servers/{id}/start → run JSON-RPC initialize + tools/list
POST   /api/cortex/admin/mcp/servers/{id}/stop  → state=Stopped
POST   /api/cortex/admin/mcp/agents/{name}/servers/{id}  → bind
DELETE /api/cortex/admin/mcp/agents/{name}/servers/{id}  → unbind

// Chat stream surface (Sprint 1 ChatBI)
POST   /shadow/v1/conversations/{id}/messages:stream → SSE stream; payload may carry ChartPayload (viz_type + columns[] + rows[][])

// Subsystem management surface (Sprint 3 — 3-tier auth)
cortexClient.thalamus.listSensors()                  → GET /api/cortex/thalamus/preview/sensors
cortexClient.thalamus.getStats(name)                 → GET /api/cortex/thalamus/preview/sensors/{name}/stats
cortexClient.thalamus.tail(name, limit)              → GET /api/cortex/thalamus/preview/sensors/{name}/tail?limit=N
cortexClient.thalamus.query(template, sensor, limit) → POST /api/cortex/thalamus/preview/query
cortexClient.thalamus.register({name, kind, capacity}) → POST /api/cortex/thalamus/manage/sensors
cortexClient.thalamus.deregister(name)              → DELETE /api/cortex/thalamus/manage/sensors/{name}
cortexClient.thalamus.updateConfig(name, {capacity}) → PUT /api/cortex/thalamus/manage/sensors/{name}/config
cortexClient.hippocampus.stats()                    → GET /api/cortex/hippocampus/preview/stats
cortexClient.hippocampus.recent({layer, dimension, limit}) → GET /api/cortex/hippocampus/preview/recent
cortexClient.hippocampus.consolidator()             → GET /api/cortex/hippocampus/preview/consolidator
cortexClient.hippocampus.graphNode(nodeId)          → GET /api/cortex/hippocampus/preview/graph/{node_id}
cortexClient.neuron.models()                         → GET /api/cortex/neuron/preview/models
cortexClient.neuron.stats()                           → GET /api/cortex/neuron/preview/stats
cortexClient.issueSubsystemToken(scopes, ttlSeconds) → POST /api/cortex/admin/token (via Tauri command cortex_issue_subsystem_token)
```

Discovery is centralised in `src/lib/cortexClient.ts`. Stale data in the desktop is *not* modelled — every read goes through cortex with `refreshLobes` on a 5s polling interval. Fetching more than a polled refresh (e.g. after a write) calls the affected method directly.
```

## mDNS SERVICE DISCOVERY

On startup, browser uses WebRTC mDNS or HTTP-based discovery to find nearby Prefrontal instances:

```typescript
// mDNS query for _shadow._tcp services
// then for each found service, GET /.well-known/agent.json
// display in settings UI: "Found Agent: home-server.local:8082"
```

## COMPANION MODE (WebRTC)

The `webrtcCompanion.ts` service uses:
- `RTCPeerConnection` (browser native) for peer connection
- `WebSocket` to `ws://{host}/api/sessions/{id}/ws` for signaling (SDP/ICE)
- Microphone via `navigator.mediaDevices.getUserMedia`
- Opus codec (auto-negotiated)
- Audio playback via `<audio>` element

## CONVENTIONS

- React 19 with TypeScript
- Zustand for state management
- React Router 7
- i18next + react-i18next
- Zod for validation
- NEVER use Tauri invoke for chat — always HTTP
- Tauri only for OS-level (window, tray, notifications, fs)

## MODEL MANAGEMENT CONSOLIDATION (added 2026-08-23)

- **SettingsPage is the only home for model management.** Its Models section (`ModelsSection`) now covers: cloud provider CRUD (per-row Edit/Delete buttons + `AddProviderModal` in add or edit mode via `initialProvider`/`initialType` props), and local engine models via `components/business/LocalEnginePanel` (type tabs, neuron `/v1/models` list, download queue with job polling, install/release, source-repo download dialog — ported verbatim from the deleted ModelsPage).
- **Deleted as deprecated:** `pages/ModelsPage.tsx`, `pages/ProvidersPage.tsx`, `pages/ModelDownloadPage.tsx`, `stores/modelDownloadStore.ts`. Routes `/models`, `/models/download`, `/providers` removed from `App.tsx`.
- **Provider constants live in `src/lib/cloudProviders.ts`** (`CLOUD_PROVIDER_TYPES` + `DEFAULT_API_BASE`), shared by SettingsPage; `AddProviderModal` resolves its base URL via `prefrontalUrl()` (no more hardcoded `:60080`).
- **`AppInitializer.MODEL_SETUP_PATHS = ['/settings', '/setup']`** — `/settings` must stay in this whitelist or users without models loop between `/onboarding` and `/settings` forever. `ModelOnboardingPage` navigates to `/settings`.
- Provider edit/delete backend: cortex `PUT/DELETE /models/providers/{id}`; client methods `cortexClient.updateProvider/deleteProvider`.
- Tests: ModelsPage-exclusive test files deleted; `tests/e2e/setup-lifecycle.test.tsx` platform mock now exports `prefrontalUrl`.

## DEFAULT ROUTE & TTS PLAYBACK (added 2026-08-23)

- **Default entry** is `ConversationPage` (`<Route index element={<ConversationPage />} />` in `App.tsx`). `TaskBoardPage` is reachable via `/tasks` but no longer the index.
- **TTS playback** of agent responses lives in `src/lib/tts.ts` (wraps `openaiClient.speech()` + browser `HTMLAudioElement` + per-text audio cache). Triggered automatically when an assistant message is added (skipped for ChatBI chart payloads to avoid noisy narration). User can disable via the TTS toggle in the conversation header; preference persists in `localStorage` (`shadow.tts.enabled`). Per-message Volume2/VolumeX buttons let the user replay or stop the current playback. Architecture follows the synapse-first standard: TTS request goes through `OpenAIProvider::chat`-style abstraction (`openaiClient.speech` is the wrapped OpenAI client).

## BUILD COMMANDS

```bash
pnpm dev                  # Vite dev (Tauri) on :1420
pnpm dev:web              # Vite dev (web SPA) on :5173
pnpm build                # tsc -b && vite build
pnpm build:web            # Web SPA build → dist-web/
pnpm preview:web          # Serve the built web SPA on :4173
pnpm tauri dev            # Tauri dev with hot reload
pnpm tauri build          # Production native bundle
pnpm test                 # Vitest
pnpm lint                 # ESLint over src/
pnpm test:tauri           # Wdio Tauri E2E (full stack — auto-xvfb on Linux)
pnpm test:tauri:headed    # Wdio Tauri E2E without xvfb (use existing display)
pnpm test:tauri:reuse     # Reuse already-running Tauri + cortex
pnpm test:tauri:spec      # Run a single spec file
```

### Tauri Wdio E2E (full stack)

Runs the actual Tauri WebView shell + cortex sidecar via the W3C
WebDriver protocol exposed by `tauri-plugin-wdio-webdriver` at
port 4445. Use for testing platform-specific features (system tray,
IPC, native dialogs) and the cortex-sidecar launch path.

State reset between specs hits `POST /api/cortex/admin/test/reset`
(see `cortex/src/api/test_reset.rs`). Single worker (`maxInstances:1`)
because of `tauri-plugin-single-instance` — bypass env var
`TAURI_TEST_NO_SINGLE_INSTANCE=1` is set by `global-setup.ts`.

The cortex sidecar receives test-specific env vars via
`SHADOW_CORTEX_CONFIG` (YAML file with `LANCE_URI`, etc.) —
`cortex_manager.rs` loads this file and merges
into the cortex child process env. Production behavior is unchanged
when `SHADOW_CORTEX_CONFIG` is unset.

## BUILD TARGETS

The same `src/` produces **two artefacts**:

| Command | Output | Run-time |
|---|---|---|
| `pnpm build` → `pnpm tauri build` | `src-tauri/target/release/bundle/...` | Native binary (Linux/macOS/Windows) |
| `pnpm build:web` | `dist-web/` | Static SPA — host on Vercel / Netlify / S3 / GitHub Pages |

`src/lib/platform.ts` is the single source of truth for which target is in use. Tauri-only calls go through `src/lib/tauriSafe.ts::safeInvoke()` which returns `null` on the web build.

## STATE STATUS (2026-09-02, post-supervisor)

**Completed** ✅ (since 2026-09-02):
- **Cortex sidecar supervisor** (commit `cd84a71`) — `cortex_manager.rs` now respawns the cortex sidecar on unexpected exit. Backoff schedule is 1s → 2s → 4s → 8s → ... → 30s, capped at 5 consecutive failures before parking the manager in `Error` state. User-initiated `stop()` disables the supervisor so a deliberate shutdown is never undone; toggleable at runtime via `cortex_set_supervision`. Frontend wired in SettingsPage with `supervisor` state on `cortexStore` and 6 new i18n keys (`supervisor` / `supervisorEnabled` / `supervisorDisabled` / `supervisorHelp` / `restartCount`). 4 unit tests on the supervisor lifecycle + 1 unit test on `check_process_alive_when_no_child_is_none`. **45 lib tests pass.**

> **⚠ Sidecar replaced** — `be50b7f` (2026-09-23) removed `cortex_manager.rs` entirely; the Tauri shell now boots an in-process `Encephalon` + `diencephalon::Thalamus` in `setup()`. The supervisor lifecycle block above describes the intermediate state — see the CORTEX-SPECIFIC ENDPOINTS note at line 104+ for the runtime-truth on what the embedded mode actually exposes.

## STATE STATUS (2026-09-25, post-audit-cycle)

**Completed** ✅ (since 2026-09-23 audit; 39+ commits):

### Recording mode R1-R4 (commits `a1e3509` → `afa8d60` → `3600166` → `0390379` → `965bc15` → `ec467b7`)
- `a1e3509` — design spec for 录音/录像记录模式 (recording mode)
- `de0913e` — R1: data model + Tauri commands (`recording_start/stop/status/events/list/report`)
- `8520c31` — lobe ownership rule: 音频 → 颞叶, 视觉 → 枕叶
- `afa8d60` — RecordingPage UI + repair corrupted i18n JSON
- `3600166` / `30d7f59` — temporal-lobe audio pipeline + occipital-lobe video pipeline
- `0390379` / `856621c` — recording summary + LanceGraph edges (R4) + neuron-backed adapters
- `965bc15` / `ec467b7` — 4-lobe split: pipelines moved to lobe repos, deps repointed at real GitHub homes
- **e2e gap**: no Playwright/WDIO test exercises `RecordingPage` or any `recording_*` command (see E2E assessment §2.1)

### MCP catalog 5×28 + transport-aware MCPPage (commits `ccae5ce`, `1c0c3ec`, `5679021`, `f02ba35`)
- 5 built-in servers × 28 tools, runtime registry via `src-tauri/src/mcp_catalog.rs`
- Transport-aware add form: stdio / http / wasm
- Button import fix from UI lib (not lucide-react)
- Duplicate StatusBadge import removed
- **e2e gap**: `tests/e2e-ui/mcp.spec.ts` is page-smoke only; no test for `add_server / remove_server / builtin_servers` runtime

### Workflow Studio v1 — R-12/R-13 closure (commit `4023493`)
- Drag-drop workflow editor; backend lives at `telencephalon/apps/editor` (originally `cerebellum/apps/editor`, commit `b4730e2`; moved to the telencephalon on 2026-10-14, after which the `cerebellum` concept was retired)
- `93f4ef9` — WorkflowStudio syntax + Univer locale/core deps for dev runtime
- **e2e gap**: zero Playwright/WDIO/tauri-driver spec references Workflow Studio

### Computer Use R-10/R-11 (commits `84418a2`, `9c46327`, `c37b163`, `b5743fc`)
- 11 `cu_*` Tauri commands (`cu_screenshot`, `cu_mouse_click/move/scroll`, `cu_keyboard_type/combo`, `cu_set/get_enabled`, `cu_list_ui_elements`, `cu_click_ui_by_name`, `cu_read_ui_text`, `cu_set_ui_value`)
- ComputerUsePage in nav
- Windows UI Automation surface (4 Windows-only cu_* commands)
- Preview-before-commit modal
- **e2e gap**: zero coverage of any `cu_*` command

### Document productization DOC-01..05 (commits `2bb8932`, `90878db`, `00c43fc`, `d7d1466`, `8bbc260`, `2aa0d3b`, `37feb88`, `1cb6ba2`)
- `<UniverSheet>` component + `/document/:taskId` route
- Feishu MCP bridge + open-lark backend + feishu_mcp Tauri module
- FeishuPublishedCard wired into chat
- Feishu Settings toggle
- UniverSheet i18n wired
- Per-task result management with local git
- Scenario doc DOC-01..05

### Browser-use R-08/R-09 (commits `b834d20`, `858f0df`)
- WebviewWindow per-task replaces iframe preview
- PreviewButton in TaskDetailDialog + PreviewsPage in nav

### AudioEventChip R-01 (commit `c08da1d`)
- R-11 SSE schema + UniverSheet i18n — closes UI/UX audit R-01

### History tab R-04/05 (commit `f246c31`)
- TaskDetailDialog History tab — closes R-04/R-05

### Build fixes (commits `cc1b787`, `2fee8eb`, `73b4cda`, `8f01cde`, `89e478b`)
- ziti-sdk patch + dep-graph + API-drift compile fixes
- vitest component tests + smoke script + pre-push checks
- `@univerjs/core` 0.6.10 lock + pnpm lock update
- Univer locale imports → default (CJS interop)

### Recording R1-R4 in detail
- `src-tauri/src/recording/mod.rs` defines `RecordingStore` with `start_session`, `add_event`, `summarize`
- 6 Tauri commands registered in `src-tauri/src/lib.rs`
- `RecordingPage.tsx` mounted under `/recording` route
- Voiceprint enrolment wired into `hippocampus::voiceprint` (server-side, commit `6aea5e1`)

## STATE STATUS (2026-07-13, post-Sprint-2)

**Completed** ✅ (since 2026-07-13):
- **MCP management UI** (commits `0109bad`-precedent, `40ba82e`, `445df73`) — `MCPPage` and AgentsPage's per-card binding panel both read from the cortex admin API (no more browser-local mcpStore for MCP). 12 new methods on `cortexClient` (listMcpServers / create / delete / start / stop / bind / unbind / etc.) plus McpServerRecord / McpToolSummary / McpAgentBinding / McpServerList TS types matching the cortex wire format. AgentsPage now shows a McpBindingsPanel below each InternalAgentCard with truncated server_id chips that unbind on click, plus a 'Bind MCP' button that opens a per-agent modal showing currently-running servers not yet bound. 18 new i18n keys (mcpTitle / mcpStart / mcpStop / mcpBind / etc.) added to both zh-CN and en-US.
- **WASM fs-mirror + agent search bar** (commits `0109bad`) — Already in Sprint 1.

**Completed earlier** ✅:
- **ChatBI frontend** (commits `acc45be`, `f1e8e31` followup) — ConversationPage parses `ChartPayload` from cortex SSE and renders `ChartCard` via `echarts-for-react`; chartRegistry builds ECharts option per `VizType`. `isChatBiPayload` guard at `src/lib/chatbi/guards.ts`. 10 chartbi tests passing.
- **Agent search bar** (commit `0109bad`) — full-width Find-Agent panel above the internal section: skill filter + text query backed by `cortexClient.searchAgents({skill, q})`. Skill filter is exact; text is case-insensitive substring across name / description / skills / url.
- **Generate-description wired through cortex** (commit `b4f1f2c`) — replaced inline `openaiClient.chatCompletions({model:"gpt-4o-mini"})` in CreateCustomAgentModal with `cortexClient.generateAgentDescription(systemPrompt)`. Errors surface in a red banner; 503 → "Cortex LLM not configured".
- **WASM install UI** (commit `82f5494`) — AgentsPage WASM section between Custom and External. Lists installed binaries with size/sha/source badges. Delete per row. Refresh button. Disabled-when-cortex-stopped empty state. Cortex stores these in Lance `cortex_wasm_binaries` and mirrors to `${CORTEX_WASM_DIR or exe_dir}/wasm_modules/`.
- **Sprint 1 backend alignment** — fixed pre-existing flow-agent.rs test compile errors (`FlowContext`/`FlowError` imports) and one agent_management.rs route that used axum 0.7 `:name` syntax (axum 0.8 wants `{name}`).

**Completed earlier** ✅:
- React 19 + Tauri 2 foundation
- Zustand stores for all entities (with Sprint 1 selector-pattern refactor to avoid Maximum-update-depth loop)
- PrefrontalClient (HTTP) with `/v1/*` standard + `/api/*` Prefrontal-specific methods
- New `lib/openaiClient.ts` typed wrapper for OpenAI /v1/* (chatCompletions, speech, transcriptions, listModels)
- ConversationPage with text chat
- **CompanionModePanel (WebRTC)** — `lib/webrtcCompanion.ts` + `stores/companionModeStore.ts` (VAD-driven, barge-in, multi-turn)
- **Discovery page** (`pages/DiscoveryPage.tsx`) — mDNS browser, manual add, active node, localStorage persistence
- i18n (zh-CN + en-US) — 100+ keys across chatbi / install / search / HF token / ngrok URLs etc.
- mDNS service discovery (HTTP-based via Prefrontal `/api/discovery/*`)
- **Tauri invoke migration** — `agentStore.fetchAgents()` now uses `prefrontalClient.listAgents()` over HTTP instead of `invoke('prefrontal_list_agents')`
- A2A-ready: HTTP client can talk to `/api/a2a/peers` for cross-service agent delegation
- **Lance-only storage** — hippocampus now ships with Lance as the single backend (no Postgres / pgsql UI or embedded binary). See commits `b4939e5`–`8e590b8` for the cleanup.
- **FlowsPage i18n** — "Cortex Flows" → "思维定式"
- **ResonancePage** — 独立共鸣管理页面，支持多实例配置、主实例设置、Agent 开放选择
- **AgentsPage unified** — Cortex & Lobe 合并入智能体页面，所有 lobe 视为内部智能体，支持为内部智能体设置模型
- **ModelOnboardingPage** — 应用启动时通过 neuron API 检查模型配置，若无可用模型则跳转引导页。下载由 neuron 后端处理（`POST /v1/models/pull`），用户可在下载期间自由导航

**Planned** 📋:
- Tauri Rust backend → embed Prefrontal core (drop in-process, no separate service)
- Finish SetupPage Tauri invoke migration (needs Rust HTTP endpoints for secure_auth + model_storage)
- Cross-device session transfer
- A2A peer card in Discovery page (promote a discovered node to a delegatable A2A peer)
- 思维定式编辑能力 — 用户可修改已抽象的流程
- Resonance 连接测试 — 实际 HTTP 连接检测 + 延迟测量
- 后端持久化 — lobe 模型绑定保存到 cortex/agent.json

## STATE STATUS (2026-10-30, 客户端工具执行回路)

**Completed** ✅:

- **客户端工具（client tools）—— 端脑让这台设备干的活** ——
  `src/lib/clientTools.ts` + `src/components/chat/ToolCallMessageCard.tsx`。
  端脑的工具分两种：**端脑本地工具**（`telencephalon::tools`，改端脑自己的
  状态）与**客户端工具**（改**用户眼前这台设备**的状态 —— 主题色、明暗、
  窗口、剪贴板、通知）。**两端各有一份注册表** —— **能做什么由设备决定**：
  手机没有窗口可最小化，桌面端没有麦克风权限可申请。
  - `ClientTool`（名字 / 说明 / 要不要用户点头 / `collectsInput` 要不要先收
    输入 / 字段声明 / 真正干活的 `execute`，**抛异常 = 执行失败**）+
    `ClientToolRegistry`（工具名 → 工具）+ `parseToolArgs` + `parseHexColor`；
  - 内置两个工具：`set_theme`（`color` → 换主题色，`dark` → 切明暗）与
    **`ask_user`**（模型反问用户 —— `collectsInput: true`，先渲染
    `ClientToolForm` 收答案再执行）。**`ClientToolForm` 那个骨架终于有消费方
    了**（以前是零消费方）。
  - 主题色的两端色调由 `styles/accent.g.ts` 的 `deriveAccentTones` 派生
    （与移动端 `app_colors.dart` **同一套算法**）—— 两端算出来的明暗两端色调
    必须一致，否则「模型让手机换主题」换出来的颜色和桌面端对不上。
- **执行回路**（`pages/ConversationPage.tsx`）—— 端脑只负责**点名**（工具名 +
  参数），真正干活的是这台设备，干完再把结果回传端脑
  （`telencephalonClient.reportToolResult`）—— 端脑把它喂回模型，模型才知道
  「主题已经换好了」，否则模型会一直等一个不来的结果。端脑点了一个这台设备
  不会的活 ⇒ **明确失败并回传**，不闷着不吭声。
- **⚠️ 认错的代价很具体**（三处都写在代码注释里）：① `args` 线上有两种形态
  （端脑的 `ToolCall.args` 是 `String` ⇒ 序列化出来是 JSON 文本；有些路径传
  的是已经拆好的 map）⇒ 拿到字符串还当对象用 ⇒ 参数全是空的，「把主题换成
  靛蓝」会退化成「换成默认色」，而且**看不出哪里错了**；② 端脑的 `tool_call` 事件**现在带 `tool_call_id`**
  （uuid）⇒ 两端把它回传，端脑按 id 对上号（老端脑没有才自己合成）；③ 工具在本地跑成了 **≠** 端脑知道了 ⇒ 两端要
  分开显示（否则「本地换了主题、端脑那头模型还在等」会被看成成功）。
- **客户端工具的 JSON Schema（2026-10-30 补）** —— `ClientTool.parameters`
  （JSON Schema，独立于 `fields`）+ `toOpenAiTools(registry)` 导出成 OpenAI
  function-calling 数组，随 `SendMessageRequest.tools` 发给端脑。
  - **为什么必须有**：没有它，模型只知道有 `set_theme`，**不知道它要一个
    `color` 还是 `dark`** ⇒ 只能瞎猜，或者干脆不调。
  - **⚠️ `parameters` 与 `fields` 不是一回事**：`fields` 描述**输入框**（UI
    变体），`parameters` 描述**参数**（JSON Schema）⇒ 各管各的。
  - **⚠️ 两端同名工具必须导出同样的内容** ⇒ **两端测试各自断言同一份字面量**
    （桌面 `src/lib/__tests__/clientTools.test.ts` / 移动
    `shadow-mobile/test/unit/client_tool_registry_test.dart`）⇒ **任一端漂移
    则该端测试立刻变红** —— 跨仓没有共享运行时，这是唯一可行的保证方式。
  - **`color` 与 `dark` 都不是必填** —— 给哪个都算一次合法调用；两个都不给时
    工具**明确失败**而不是默默什么也不做。
  - **端脑今天还不认识 `tools` 这个字段** ⇒ serde 默认忽略未知字段 ⇒ **带上
    无害** ⇒ 客户端可以先发，等端脑接上即生效。
  - **⚠️ 两条桌面端的路必须给模型看**同一份工具清单**：`pages/ConversationPage.tsx`
    （现役）与 `lib/aiSdkTelencephalonTransport.ts`（AI SDK 适配器，**今天零消费方**）
    —— 后者原先**不带** `tools` ⇒ 一旦被接上就是「同一个模型、同一个问题，走哪条路
    决定模型能不能调 `set_theme`」，而这个差异在界面上**完全看不出来**。
    现在两条路都是 `toOpenAiTools(desktopClientTools)`（**同一个来源**），
    并由 `src/lib/__tests__/aiSdkTransportClientTools.test.ts`（3 条）锁住。

**修掉一个真 bug**：`parseHexColor` 对 `#AARRGGBB` 取的是**前** 6 位（把 alpha
当成了红通道）⇒ `#FF71717A` 会变成 `#FF7171`（蓝通道错了）。新写的测试把它
逮住了，已改成 `slice(2)`（丢的是 alpha）。

**验证**：`npx tsc --noEmit` **EXIT=0**（TypeScript clean）；`npx vitest run` ⇒
**114 个测试文件 / 1161 passed / 2 skipped / 0 failed**（本轮 **+5** ——
`src/lib/__tests__/clientTools.test.ts` 现有 16 条：参数两种形态、非 JSON 不丢
调用、数组不当参数表、颜色归一化与「不猜」、注册表查找，外加 `toOpenAiTools`
5 条：导出形状 / `set_theme` 的 **schema 字面量（跨端契约）** / 两个都非必填 /
无 schema 时空参数表 / 空注册表）。

**⚠️ 闭环通了一半**：端脑的**接收端路由已经补上** ——
`POST /shadow/v1/conversations/{id}/tool-results`（`telencephalon/src/api/shadow.rs`）
⇒ 结果**记进会话历史**（agent 角色 + `[tool_result] ` 前缀）⇒ 下一轮模型看得见
「我调过这个工具、结果是什么」；`tool_call` 事件**现在带 `tool_call_id`**（端脑
生成的 uuid）⇒ 同一轮里同名工具调两次也分得清。**还差的是叶区 `call_llm` 带
`tools`** —— native 叶区今天既产生不了工具调用、也接不了工具结果 ⇒
「模型自己决定调客户端工具」目前**只对外部 A2A 对端成立**。
⚠️ **客户端这边已经把 `tools` 发过去了（但还是惰性的）** —— 桌面端与移动端
现在都随消息把**这台设备能跑的客户端工具**（含 JSON Schema）发给端脑
（`SendMessageRequest.tools`）⇒ **端脑今天还不认识这个字段**（serde 忽略未知
字段 ⇒ 带上无害）⇒ **端脑那侧接上之前，模型看不见这些工具**。

---

## STATE STATUS (2026-10-31, A2UI 桌面端接入)

**Completed** ✅:

桌面端现在能消费端脑的 A2UI 产出面（`POST {baseUrl}/a2a`）⇒
**两端连的是同一张服务端画出来的界面** ⇒ 跨端契约的 fixture
（`shadow/fixtures/a2ui/`）有了**第三个消费者**。

- **⚠️ 第一件事是把「硬约束」与「我的判断」分开** ——
  能力清单 `agent-surface.json` 的 `a2ui.desktop` 原先写着
  「更划算的是让现有那套渲染（`ToolPartRouter` / `ClientToolForm` /
  `ToolCallMessageCard`）接受 A2UI 的数据模型，而不是再实现一遍协议栈」。
  **本轮没有照做**，而是**在 TypeScript 里另写了一份协议栈**。拆开看：
  - **(a)「再实现一遍协议栈」在桌面端是硬约束** —— `genui` / `genui_a2ui` 是
    **Flutter 包**（Dart），桌面端是 React/TS + Tauri ⇒ **进程里没有 Dart
    运行时** ⇒ 那套栈在桌面端**一行都跑不了**（`package.json` 里也确实没有
    `genui` 依赖）⇒ **不是选择**。
  - **(b)「不复用现有那套渲染」才是我的判断** —— 现有那套吃的是 **AI SDK 的
    `UIMessage` part 形状**、长在**聊天消息列表**里；而 A2UI surface 是
    **另一条链路**（自己的 surface id、自己的组件树、自己的 `POST /a2a`
    请求，**不是一条消息**）⇒ 要复用就得让**消息 store** 学会
    「有一类东西不是消息」⇒ **代价** = 多维护一份协议栈（~250 行 TS），
    **收益** = 两种模型不搅在一起。
  - ⇒ ⚠️ **这一片因此偏离了清单的建议**（清单已改写成如实描述）。
    **若将来 A2UI surface 要内联进对话流**，那时才该合并，
    而不是继续维护两份。

- **落地了什么**（`shadow-desktop/`）：
  - `src/lib/a2uiProtocol.ts`（新）—— **纯协议**：SSE 分帧、A2UI 载荷抽取、
    surface 模型。**不碰网络、不碰 React**（协议能被单独测）。
  - `src/lib/a2uiClient.ts`（新）—— `POST {baseUrl}/a2a` + `X-Shadow-Key` +
    `X-A2A-Extensions` + **流式** SSE 读取。
  - `src/components/chat/A2uiSurface.tsx`（新）—— 只画端脑**实际会发的 4 种**
    组件（`Column` / `Text` / `TaskCard` / `AgentStatusIndicator`）；
    **未知组件类型降级成占位**（新版大脑不能把旧版桌面端白屏）。
  - `src/components/chat/A2uiPanel.tsx`（新）—— 加载 / 空 / 错误 / 就绪 四态
    + 视图切换。
  - `src/pages/ConversationPage.tsx`（改）—— **只改这一个干净文件**
    （一个按钮 + 面板挂载）。
  - `src/i18n/{en-US,zh-CN}.json`（改）—— 新增 `a2ui.*` **4 个** key
    （`i18next/no-literal-string` 是 **error** ⇒ 诊断文案必须进 i18n）。
    ⚠️ **加在文件末尾**而不是 `surface` 段旁边 —— 那两个文件**正被并行会话改着**
    ⇒ 追加在末尾 + 用**唯一锚点**编辑 ⇒ 冲突时是**响亮地失败**而不是静默覆盖。

- **⚠️ 四个「照抄协议，不自作主张」**：
  1. **两段式语义** —— `surfaceUpdate` 只**缓存**、`beginRendering` 才**渲染**
     ⇒ 不会画出「组件还没到齐」的半成品；
  2. **载荷位置** —— `result.status.message.parts[]` 里 `kind === "data"` 的 part；
  3. **扩展声明走请求头** —— `X-A2A-Extensions: https://a2ui.org/a2a-extension/a2ui/v0.8`
     （与移动端自造 transport 时的 `authHeaders` 同一个常量）；
  4. **状态 / 优先级显示协议原值而不翻译** —— 移动端也是这么做的
     ⇒ **两端对同一个 surface 的读法不会分叉**。

- **⚠️ 三个「我的判断」**：
  1. **视图用 `metadata.a2ui.view` 显式指定**，不靠关键词匹配 ——
     关键词会被用户文案带偏（用户说「我的日程」就不命中「任务」）；
  2. **「空」与「失败」分开** —— 端脑对「这次没有可渲染的视图」的回答是
     **一段纯文本**、**不是错误** ⇒ 面板把**大脑的原话**显示出来，
     而不是笼统的「无数据」（那样会把大脑说了什么藏起来）；
  3. **未知组件类型不抛异常**。

- **⚠️ 钥匙没有新开通道** —— 面板的钥匙来自 `telencephalonClient.getApiKey()`
  ⇒ **与桌面端现有的 `/shadow/v1/*` 请求同源同值** ⇒ 不会出现
  「A2UI 带了钥匙、其它请求没带」的分叉。
  ⚠️ **既有缺口（非本片引入）**：桌面端**没有**输入 shadow key 的界面
  （store 有 `connection.apiKey`、会持久化、rehydrate 时会补设，
  `IdentityPanel.tsx:43` 在读它，但**没有设置入口**）⇒ 若端脑配了 key 而
  客户端手里没有 ⇒ 面板 **401**（面板会**明说**）⇒ **这一格对桌面端所有请求
  都一样**，不是本片欠的。

**验证**：

- 新测试 **15 条**（协议 5 + 客户端 3 + 渲染 4 + 面板 3）**全绿**；
- **反向验证四连**（每一条都精确对应一处故意破坏，其余断言仍绿）：
  ① 拆掉 `X-Shadow-Key` 注入 ⇒ **恰好 1 条红**；
  ② 让 `surfaceUpdate` 也能渲染 ⇒ **恰好 1 条红**；
  ③ 把载荷路径改成 `result.message.parts` ⇒ **恰好 6 条红**
  （**4 条不依赖抽取的仍绿**）；
  ④ 把判环守卫退回「全树已见集合」（**忠实复刻旧写法**）⇒ **恰好 1 条红**
  ⇒ ⇒ **断言有分辨力、不是整片红**；
- ⚠️ **第 ④ 处对应一个真缺陷**：第一版的判环用「全树已见集合」
  ⇒ **同一个组件被引用两次时，第二次会整个消失**（用户莫名少一块界面）
  ⇒ **已改成祖先路径**（每层一份拷贝）⇒ 重复引用**照画两次**、
  自引用仍被截断（不会爆栈）⇒ **这条是写测试时才发现的，不是读代码时想到的**；
- 桌面端**全量** `vitest run` ⇒ **120 个测试文件 / 1209 passed / 2 skipped /
  0 failed**（基线 119 文件 / 1194 passed，**+1 文件 / +15 条**）；
- `tsc --noEmit -p tsconfig.json` **EXIT=0**；`eslint`（6 个改动文件）**EXIT=0**；
- `vite build --outDir dist-a2ui-verify` **EXIT=0**（`✓ built in 19.95s`）
  ⇒ 打完已用可恢复删除清掉；
- `node scripts/check-agent-surface.mjs` ⇒ **阻断 0 / 提示 0**（⚠️ 中途**短暂**出现过
  2 条提示 —— 那是**并行会话**新登记的 `a2ui` / `identity` 两个能力的 `labelKey`
  在**移动端 ARB** 里还没补上 ⇒ 已被他们的 `5ebd5a4` 补齐
  ⇒ **不是本片引入**：本片**没新增能力、没动任何 labelKey**）。
- ⚠️ `node scripts/validate-i18n-keys.mjs` **EXIT=1**，但那 **260 条缺失全是
  既有缺口**（`identity` / `computerUse` / `subsystem` / `preview` / `voice` /
  `questionnaire` …）⇒ 本轮用到的 **11 个 key 逐个核对，全部在两份 i18n 里存在**。

⚠️ **还欠的**：

- **桌面端从未对着一个活的端脑跑过** —— 测试喂的是**录下来的**端脑字节
  （`fixtures/a2ui/tasks_sse.txt`）。
  ⚠️ 但「桌面的端脑真的提供 `/a2a`」**可静态证明**：桌面 sidecar 起的是
  `telencephalon::api::build_full_app`（`src-tauri/src/cortex_http.rs:212`）
  ⇒ 包着 `build_with_conversation_store` ⇒ 而 `telencephalon/src/api/mod.rs:99`
  在那张 router 上 merge 了 `a2ui_gateway::router` ⇒ **`/a2a` 与那道 shadow
  key 门都在** ⇒ **还差的是「桌面客户端真的把界面画出来」那段运行时证据**；
- **设备端（ESP32）零 A2UI** ⇒ ⇒ **已定：不是欠账**（ESP32 只是**输入设备**，2026-11-01 用户定）；
- 界面文案本地化（服务端出的 chrome 仍是英文）—— 桌面端这侧**本地化只覆盖了
  诊断文案**，组件内容是服务端给的原文。

## STATE STATUS (2026-10-31, 桌面端 admin 钥匙不再常量)

**这一档**：桌面端递给端脑的 admin token **不再是那个常量**。

- **⚠️ 原来的洞（两条叠起来）**：
  - 端脑有一条后门：`verify_admin_token` 里
    `if expected == "dev-admin-key" { return Ok(()); }` ⇒ expected 恰好是那个
    **源码里的字面量**时，**连请求头都不看**就放行；
  - 而桌面端递进去的 expected **恰好就是** `dev-admin-key`
    （旧的 `desktop_admin_token()` 的默认值）⇒ ⇒ 桌面端的 admin 面
    **任何请求都过**；
  - 再叠加端脑面的 `CorsLayer::permissive()`（任意 origin 可跨域、**能读到
    响应**）⇒ ⇒ **浏览器里任意一个网站**都能往用户的大脑里插一个它自己写的
    叶区（`POST /api/telencephalon/admin/agents/create`）＝ 往模型面前插一条
    自己写的路。
  - 端脑那一刀在 `telencephalon` 仓（`src/security/api_key.rs`）⇒ 本仓是
    **另一半**：得有真钥匙可递。
- **做了什么**：
  - 新增 `src-tauri/src/admin_token.rs` —— **环境变量 → 持久化文件 → 首次生成
    一把随机的**（32 字节 ⇒ hex 64 字符）⇒ 每台安装一把自己的、猜不到的；
    持久化位置 `<配置目录>/shadow/admin.key`；Unix 下 `0600`；
    **绝不打日志**（只报长度与来源）；进程内用 `OnceLock` 缓存 ⇒ sidecar 与
    前端命令拿到的**是同一把**；
  - 新增 Tauri 命令 `get_admin_token` ⇒ 前端拿得到那把钥匙；
  - 新增 `src/lib/adminToken.ts` —— Tauri 走 sidecar，web 走
    `localStorage['shadow-admin-token']` ⇒ **拿不到就 `undefined`**；
  - `telencephalonClient.request()` 统一带上 `X-Admin-Token`；
  - `issueSubsystemToken` 里那个 `?? 'dev-admin-key'` **字面量删掉**
    （它打进前端产物 ⇒ 从来不是秘密 ⇒ 而端脑曾对它「认任何人」）。
- **⚠️ 一条设计取舍**：**没有钥匙就不带那个头**（不塞占位值）⇒ 因为**空的
  `X-Admin-Token` 在旧实现里与空串 `ct_eq` 相等 ⇒ 等于带对了** ⇒ 宁可不带
  （端脑回 401 且说人话）。
- **⚠️ 契约套件跟着改**（`tests/api-contract/*`）：admin token **只从环境变量
  来**（`SHADOW_TEST_ADMIN_TOKEN`）⇒ 没有就**跳过** admin 类探测并说清原因
  ⇒ 以前那个字面量默认值让套件在默认安装下**不带凭据也能过** ⇒ 等于没测。
- **验证**：`cargo check --lib` **EXIT=0**；`tsc --noEmit` **EXIT=0**；
  全量 `vitest run` ⇒ **121 文件 / 1216 passed / 6 skipped / 0 failed**
  （基线 120 / 1209 ⇒ **+1 文件 / +7 条**）；端脑侧 `--lib` **617 passed**、
  端到端 **5 passed**、跨域取证 **2 passed**；项目静态闸
  `scripts/check-auth-backdoors.mjs` ⇒ **4 → 0**。
- **✅ 反向验证**：去掉客户端的 header 注入 ⇒ **恰好 2 条红**（断言「带上了」
  +「两个域」），另 2 条（「没有就不带」）仍绿；端脑放回那条后门 ⇒ **恰好 1 条
  红**（其余 13 条仍绿）；端脑让 providers 的掩码失效 ⇒ **恰好 2 条红**
  （写回那条仍绿 —— 它测的是回写逻辑，本就不依赖掩码）。
- **⚠️ 新测试当场抓到一个真 bug**：JS 里 `'   '` 是 **truthy** ⇒ 「
  `if (adminToken)`」这个判据太松 ⇒ **空白值会被当成一把钥匙发出去** ⇒ ⇒
  改成「trim 之后还剩东西吗」。
- **⚠️ 本机跑不了桌面端的 Rust 单测**（既有环境限制，非本档引入）：
  dev-dependency `neuron` ⇒ `lance` ⇒ `lance-encoding` 的 build script 需要
  **`protoc`**（本机没有）⇒ ⇒ 改用 `rustc --test` **单编那个模块** ⇒
  **4 passed** ⇒ ⇒ 至少证明 `#[cfg(test)]` 那段**编得过、跑得过**。
- **⚠️ 还欠的**：`CorsLayer::permissive()` **没收**（这张面同时是 webview 的
  目标 ⇒ 收它要带 allowlist）；`/models/providers` **仍零鉴权**（端脑仓改成
  掩码了 ⇒ 密钥不再出网，但「删光供应商」仍可做 ⇒ 加门归 router 层那一档）；
  独立端脑服务器现在**默认 admin 面关着**（没配 `TELENCEPHALON_ADMIN_KEY`）
  ⇒ 桌面端若指向它，两边要用**同一个**环境变量。

## STATE STATUS (2026-11-01, A2UI 真机实测 + 叶区状态不许撒谎)

**Completed** ✅:

桌面端这一侧本轮只动了一处，但它是**同一条链上的一块**：

- **✅ 父仓 `shadow/AGENTS.md` ㋊ 条记整条真机链路**（手机第一次真的把 A2UI
  界面画出来 ⇒ `scripts/prove-a2ui-on-device.ps1` ⇒ 7 条机器可判 + 截图）
  ⇒ 端脑那一侧见 `telencephalon/AGENTS.md` ㉝ 条，移动端那一侧见
  `shadow-mobile/AGENTS.md` ㋀ 条 ⇒ **本条只记桌面端这一侧的形状**。
- **⚠️⚠️ 修掉一个「失败长得像成功」**：`AgentStatusIndicator` 的 `status`
  以前**不认识的值一律落回 `idle`**（`A2uiSurface.tsx:255`）⇒ ⇒ 端脑说
  `unknown`（=「我们从没探活过它」）⇒ 桌面端会画成 `idle`；端脑哪天**多说一个词**
  ⇒ 同样落成 `idle` ⇒ ⇒ **又一次「失败长得像成功」**。
  ⇒ **改法**：① `status` 联合类型加 `unknown`；② `AGENT_STATUS_STYLE` 加
  `unknown`（**虚线框** ⇒ 形状上就与 `idle` 分得开，不靠颜色赌）；
  ③ **兜底从 `idle` 改成 `unknown`**；④ **缺 `status` 声明 ⇒ 缺省 `unknown`**
  （「没说」和「没事」是两件事）。
- **✅ 测试 + 反向验证**：`src/components/chat/__tests__/a2ui.test.tsx` 新增一条
  （断言**形状**与 `data-status`：三行分别给 `unknown` / 端脑多说的词 / `idle`，
  外加一行**根本不说 status**）⇒ ⚠️ **反向验证**：把兜底改回 `idle` ⇒
  **恰好 1 红**，其余 15 条仍绿 ⇒ ⇒ **断言有分辨力，不是恒绿**。
  ⇒ 全量 `pnpm exec vitest run` ⇒ **124 文件 / 1230 通过 / 6 跳过 / 0 失败**。
- **⚠️ 还欠的**：**服务端产出的界面文案仍是英文**（`Tasks (1)` / `HIGH` /
  `not probed`）⇒ 桌面端面板现在中英混排；「空 / 失败」在协议层是**三种**状态
  （有内容 / 有 surface 但空 / 纯文本），面板仍并成两种；**桌面端没有 shadow key
  输入入口**（既有缺口）⇒ 端脑配了 key 而桌面端没有 ⇒ 面板 401（面板会明说）。
## STATE STATUS (2026-11-01, 界面文案随用户的语言走)

**Completed** ✅:

- **✅ 父仓 `shadow/AGENTS.md` ㋐ 条记整片**（端脑产的界面文案随用户的语言走 ⇒
  两端界面不再是中英混排）⇒ 端脑那一侧见 `telencephalon/AGENTS.md` ㉟ 条，
  移动端那一侧见 `shadow-mobile/AGENTS.md` ㋁ 条 ⇒ **本条只记桌面端这一侧的形状**。
- **✅ 机制**：面板把 i18next 的 `i18n.language`（`zh-CN` / `en-US`）交给客户端
  ⇒ 客户端发成 `Accept-Language` 头（`src/lib/a2uiClient.ts` 的
  `buildA2uiHeaders(apiKey, locale)`）⇒ 端脑据此产出中文界面
  （真相源在服务端：`telencephalon/src/a2a/a2ui_i18n.rs`）。
  ⚠️ **不碰 `telencephalonClient.ts`**（那个文件此刻被并行会话在飞改动占着）
  ⇒ 沿用面板原来那条独立通道（与 A2UI 接入那片同一个取舍）。
- **✅ 测试 + 反向验证**：`src/components/chat/__tests__/a2ui.test.tsx` 新增 **3** 条
  （① 客户端带 `Accept-Language`；② **没语言时就不带** —— 端脑会落英文，
  与本功能之前**逐字相同** ⇒ 跨端契约 fixture 继续有效、旧客户端不受影响；
  ③ **面板把 i18n 的语言交下去** —— `tests/setup.ts` 把 `react-i18next`
  mock 成 `i18n: { language: 'en' }` ⇒ 断言请求头是 `en`）
  ⇒ `a2ui.test.tsx` **19 passed**；全量 **124 文件 / 1233 通过 / 6 跳过 / 0 失败**；
  `tsc --noEmit` EXIT=0；`eslint`（改动的 3 个文件）EXIT=0。
- **⚠️ 协议值仍在英文**：`TaskCard.status` / `priority` /
  `AgentStatusIndicator.status` 是 **A2UI 目录里的枚举** ⇒ 翻了客户端就解析不出来
  ⇒ `HIGH` / `in_progress` 不翻；⚠️ 但两端**显示**是一致的（桌面端徽标带
  `uppercase` 的 CSS、手机端显式 `toUpperCase()` ⇒ 两边都显示 `HIGH`）。
- **⚠️ 还欠的**：**移动端真机那一截**（设备上的 APK 与内嵌端脑都是旧的 ⇒ 看不到中文界面）；
  **协议值仍是英文**；**「空 / 失败」三态**（`Tasks (0)` 现在被当「成功」）仍未拆；
  **桌面端没有 shadow key 输入入口**（既有缺口）⇒ 端脑配了 key 而桌面端没有 ⇒ 面板 401。
- **⚠️⚠️ 2026-11-02 订正（本机真机实测：这台机器上的端脑**不认** `Accept-Language`）**：
  「端脑据此产出中文界面」这句话**只验到源码与单测**，**没验到运行** ⇒ ⇒
  2026-11-02 从**活着的**端脑上打 `POST http://127.0.0.1:60080/a2a`（带 `Accept-Language: zh-CN`）
  ⇒ ⇒ 端脑**仍回英文**（`Tasks (0)` / `No tasks yet.`）⇒ ⇒ 真因是**本机跑的是旧构建**：
  进程 `encephalon-server.exe`（`iBLOC/encephalon` 这个**宿主仓**编出来的 —— 它用 `../telencephalon`
  作 path 依赖，所以**端脑源码真相源仍是 `telencephalon`**）**构建于 2026-10-31 23:28**
  ⇒ ⇒ 早于「界面文案随语言走」那笔提交（`telencephalon` 的 `c51780c`，**2026-11-01 01:33**）
  ⇒ ⇒ **代码是对的，跑的是旧的** ⇒ ⇒ 本条上面那句「端脑据此产出中文界面」**在本机不成立**
  ⇒ ⇒ （面板显示英文看板 ＋ 中文界面 ⇒ 界面不自洽，而且**没人报错**）。
  ⚠️ **所以「还欠的」要加上本机这一截**：不只移动端，**桌面端本机**也欠 ——
  要把端脑**重新编一遍**（编 `iBLOC/encephalon` ⇒ 它 path 依赖 `../telencephalon`）才能验。
- **✅ 把「真端脑 ↔ 客户端」这条链做成**打包时**自动复验**（新 `tests/api-contract/a2ui-live.test.ts`）：
  `pnpm test:api`（= `pnpm prebuild` 的一部分）⇒ ⇒ 打**活端脑**，而且**用客户端自己的
  `requestA2uiSurface()`** 打（不是在探针里另抄一份）⇒ ⇒ 验的是整条真实链路：
  请求头 ⇒ SSE 解码 ⇒ 协议解析 ⇒ 能不能画出一块界面。
  ⚠️ **硬断言**：协议层问题必须为 0 ＋ 事件非空 ＋ 能建出**可渲染**的 surface
  （端脑改了信封 ⇒ 这里立刻红 ⇒ 而不是界面上静悄悄地变成一块空白）。
  ⚠️ **软断言（只警告，不卡打包）**：① 端脑回的文案**不是中文** ⇒ ⇒ **它在喊「我是旧构建」**
  （本机实测就是它喊的：`title="Tasks (0)"`）；② 活端脑的事件**形状**与冻结的 fixture
  不一致 ⇒ ⇒ fixture 该重新抓了（**不是**客户端的锅 ⇒ 不该卡死打包）。
  ⇒ ⇒ **反向验证：拆掉协议层 ⇒ 恰好 2 红**（形状那条仍绿）⇒ ⇒ 有分辨力。
- **⚠️⚠️ 顺带发现：这台机器上**桌面端打不出包**（不是本轮引入的）**：
  `pnpm prebuild` → `pnpm test:api` ⇒ ⇒ 既有 api-contract 套件对着**这台旧端脑**有 **4 条红**
  （`GET /api/telencephalon/thalamus/preview/sensors` 与 `…/sensors/{name}/stats` 两条 **503**
  ＋ `GET /api/telencephalon/video-sources` ＋ 同一条的 schema 断言）
  ⇒ ⇒ **端脑版本问题**，不是桌面端代码问题 ⇒ ⇒ 要把端脑**重新编一遍**才能打包。
  ⚠️ **顺带确认了两件事**：① 端脑**有** `tools` 透传 ＋ `await_tool_result` 那条路
  （`telencephalon/src/api/shadow.rs:402/470/642/1302`）⇒ ⇒ 桌面端发的 `tools` 能到模型；
  ② ⚠️ 但 `shadow.rs:402` 有个**硬约束**：客户端工具**必须走流式端点**
  （否则端脑直接回 400 `client tools require the streaming endpoint`）
  ⇒ ⇒ 桌面端 `ConversationPage.tsx:398` 走的正是 `telencephalonClient.streamMessage(...)` ⇒ ⇒ 满足。

## STATE STATUS (2026-11-01, 「空 / 失败」三态)

- **✅ 端脑有三种回答，客户端以前并成了两种，还把端脑的原话丢了**
  （父仓 `shadow/AGENTS.md` ㋕ 条记整片；移动端那一侧见 `shadow-mobile/AGENTS.md` ㋂ 条）。
  - **⚠️ 病**：纯文本与「什么都没有」并成 `empty` ⇒ 界面上先压一句**「暂无数据」**
    再显示端脑的原话 ⇒ ⇒ **「端脑明明说了话」被说成「没有数据」**。
  - **✅ 修**：`a2uiProtocol.ts` 新增 `isStructurallyEmptySurface`（**结构规则**：
    除 `Column`/`Text` 之外没有别的组件 ⇒ 空 ⇒ ⚠️ **规则反过来写**，
    端脑加新组件时**不会**把有内容的界面说成空的）；
    `A2uiSurface.tsx` 把「空」标到 DOM（`data-surface-empty="true|false"` ⇒ **机器可判**）；
    `A2uiPanel.tsx` 的 `PanelState` 增 `text` 档 ⇒ **纯文本时只显示端脑的原话**，
    `empty` 档**只**留给「端脑什么都没说」。
  - **⚠️ 一条刻意的决定**：空 surface 与「有内容」的 surface **界面上长得一样** ——
    因为**端脑自己已经在空 surface 里说了实话**（「任务（0）」「还没有任务」）
    ⇒ 客户端**不再补一句**概括 ⇒ 两处文案不打架；⇒ 但**状态可判**（`data-surface-empty`）。
  - **✅ 测试 + 反向验证**：`a2ui.test.tsx` **19 ⇒ 24 passed**（新 5 条）⇒
    全量 **124 文件 / 1238 通过 / 6 跳过 / 0 失败**；`tsc --noEmit` EXIT=0；`eslint` EXIT=0；
    ⚠️ **反向验证**：把「暂无数据」放回纯文本分支（＝**修复前的形状**）⇒ **恰好 1 条红**、
    其余 23 条仍绿 ⇒ 断言有分辨力、不是恒绿。
  - **⚠️ 顺带记一条：上面那个「失败说真话」的洞**只在移动端** ——
    桌面端同一件事**本来是对的**（`requestA2uiSurface` 对非 2xx 抛 `A2uiHttpError`
    ⇒ 面板的 `.catch` 直接进 `phase: 'error'`）；
    ⚠️ 但桌面端那条错误文案是**硬编码中文**（`a2uiClient.ts` 的 `A2uiHttpError`）
    ⇒ **英文界面里也是中文** ⇒ 既有小瑕疵（i18n 文件当时在飞 ⇒ 没动）。
  - **⚠️ 还欠的**：**移动端真机那一截**；**「空」仍是客户端的结构推断**
    （端脑还没显式声明状态）；**桌面端没有 shadow key 输入入口**。

## STATE STATUS (2026-11-01, 「读不到」不许长得像「没有」—— 桌面端三态收进一份实现)

**Completed** ✅:

- **⚠️ 病（三处，同一个病：「问不到」被折成「没有」）**：
  - `pages/SettingsPage.tsx` 两处 `fetchProviders` 的 `catch { setProviders([]) }`
    ⇒ ⇒ 供应商列表**读不到**时界面显示「**暂无模型供应商**」⇒ ⇒ 用户于是去
    **重复配置已经配好的东西**⇒ ⇒ 而真正的原因（门关着 / 端脑没起）
    **一个字都没人告诉他**；
  - 同文件 `InternalAgentCard` 的**模型下拉** ⇒ ⇒ 读不到时只剩「不设默认模型」
    一个选项 ⇒ ⇒ 等于告诉用户「你没模型」；
  - `pages/ModelOnboardingPage.tsx` ⇒ ⇒ 云那半 401（门关着）⇒ ⇒ 这一页说
    「**你没配模型**」⇒ ⇒ 而 `AppInitializer` 那一处**已经修好了**（不踢）
    ⇒ ⇒ **同一个病、两处症状**⇒ ⇒ 而用户看到的恰恰是**没好的那一处**
    （onboarding 页就是「说没配」的那张脸）。
- **✅ 修（一份实现，多处调用）**：新模块 `src/lib/modelConfigProbe.ts`
  ⇒ ⇒ 三态判定（`configured` / `not-configured` / `unknown`）+ 两发探测
  （`probeCloudProviders` / `probeLocalModels`）+ 列表三态
  （`providerListState`：`ready` / `empty` / `unreadable`）
  ⇒ ⇒ **`AppInitializer` 与 `ModelOnboardingPage` 现在共用它**
  ⇒ ⇒（以前各抄一份 ⇒ ⇒ 改了一边忘了另一边 ⇒ ⇒ 一个病两处症状）。
  - ⚠️ **`combineModelConfig` 是「搬运」不是「改判」**：与 `AppInitializer`
    修复前的行为**逐条等价**（云那半问到了才算「没配」；本地那半只在「有」
    时加分 —— 本地读不到 ≠ 用户没配）⇒ ⇒ **Tauri 路径也改走它**（本地那半
    原来自己打 neuron 面，现在也走共享探测 ⇒ ⇒ 「本地模型在哪张面」只写一次）。
  - ⚠️ **唯一一处比旧代码更严**：云那半 **200 但 body 形状不对**（端脑回的是
    `Json<Vec<ProviderView>>` ＝ 数组；拿到别的形状 ⇒ 这一发**没问对**）
    ⇒ ⇒ 旧写法当成「确认空」（＝确认没配）⇒ ⇒ 现在归「**问不到**」
    ⇒ ⇒ 免得一个版本不匹配的部署**把用户踢回向导**。
- **✅ 界面**：onboarding 页新增 `unknown` 分支（「连不上端脑」＋「稍后配置」
  ⇒ ⇒ **不放也不拒**）；设置页供应商列表三态（`unreadable` ⇒ 「读不到供应商
  列表」＋原因提示，**不用**「暂无模型供应商」）＋ 底部计数三态；内部代理卡片
  的模型下拉在读不到时**禁用**并显示读不到的原因（**不许**只剩「不设默认模型」）。
- **⚠️ 一条可复用的工程事实（本轮当场踩到并验掉）**：**模块加载时求值**会引入
  隐性耦合 —— 新模块若在**导入时**就调 `prefrontalUrl()` / `neuronUrl()`
  ⇒ ⇒ 那些对 `platform` 做**部分 mock** 的既有测试（只给 `isTauri` /
  `prefrontalUrl`）**直接加载失败**（vitest：No "neuronUrl" export is defined）
  ⇒ ⇒ ⇒ 改成**函数里惰性求值** ⇒ ⇒ 导入本模块不再碰 `platform` ⇒ ⇒ 老测试照旧
  ⇒ ⇒ **「新模块在加载时碰了谁」是一条要付的税**。
- **⚠️ 另一条：机器闸判不判得了，取决于「形状」**：闸
  `scripts/check-provider-admin-headers.mjs` 要在**同一个文件里**找到
  ① base 的赋值 ② 凭据的来源 ⇒ ⇒ 把 base 做成**形参** ⇒ ⇒ 闸**判不了**
  （判不了 ≠ 没问题 ⇒ ⇒ 闸会报红）⇒ ⇒ ⇒ 所以共享模块**自己拥有**两张面与
  凭据（`adminHeaders()` 只在这一处出现）⇒ ⇒ 闸直接判绿：「headers（简写）
  —— 它来自 admin 凭据」⇒ ⇒ **闸绿 8 / 红 0 / 判不了 0**。
- **✅ 证据**：`tsc --noEmit` EXIT=0；新 `src/lib/__tests__/modelConfigProbe.test.ts`
  **21 条**；`AppInitializer.test.tsx` **6 条**（重构后逐条仍绿 ⇒ 证明等价）；
  `ModelOnboardingPage.test.tsx` **3 ⇒ 6 条**（新 3 条钉「问不到 ≠ 没配」）；
  `tests/e2e/settings-lifecycle.test.tsx` **20 条**（加载失败那条已修）。
  ⚠️ **反向验证**：把 `combineModelConfig` 的「问不到 ⇒ unknown」翻回病灶
  （⇒ `not-configured`）⇒ ⇒ **恰好 6 红**（模块 ③⑤ / onboarding ④⑥ /
  AppInitializer ①①b），其余 25 条纹丝不动；再把「形状不对 ⇒ 问不到」那条
  拆掉 ⇒ ⇒ **恰好 2 红**（模块 ⑥ / onboarding ⑥）⇒ ⇒ 断言钉在真东西上、不是恒绿。
- **⚠️ 全量回归里的 1 条 flaky（既有，非本轮引入）**：
  `tests/e2e/conversation-lifecycle.test.tsx` 的「shows select or create message
  when no active conversation」—— 它 `await` 动态 import 之后**同步**断言
  （**没有 `waitFor`**）⇒ ⇒ 全量并发高负载时 import 还没解析完就断言 ⇒ ⇒
  偶发红；⇒ ⇒ 单跑 **18/18 全绿** ⇒ ⇒ 与本轮改动零交集（`ConversationPage`
  不碰本轮任何文件）。
- **⚠️ 还欠的**：**web 形态 6 处条件 401**（没有 sidecar ⇒ admin token 要用户
  自备 `localStorage`）⇒ ⇒ 「web 放钥匙的入口」是**另一个决定**；
  **桌面端 shadow key 输入入口**仍然欠着（但它**不是**上锁的阻塞项）；
  **真机 UI 未验**（本轮只有单测与机器闸）；**「形状不对」这条更严的判定**
  对 `AppInitializer` 也是新的（以前非数组 ＝「确认空」）⇒ ⇒ 行为**收紧**了
  一点点（方向：宁可说「问不到」，也不说「你没配」）。

## STATE STATUS (2026-11-01, 真浏览器那一发 —— 「看起来对不对」只有眼睛能钉)

- **✅ 上一条欠的「真机 UI 未验」，本轮换成「真浏览器已验」**：新 Playwright spec
  `tests/e2e-ui/three-state-providers.spec.ts`（4 条）⇒ ⇒ 真 Chromium + **构建产物**
  ⇒ ⇒ **4 passed / 10.3 秒** ⇒ ⇒ 三档各钉在 `data-state` 上（`unreadable` /
  `empty` / `ready`），**不钉文案**（文案随语言走 ⇒ ⇒ 默认 zh-CN）。
- **⚠️ 为什么是「构建产物」而不是 dev server**：本机被别人会话的编译占满
  （4 cargo + 4 rustc、load 99%）⇒ ⇒ vite 逐模块 transform 把浏览器**饿死**
  （首屏 `GET /` 实测 **38.4 秒**；`/settings` 的 `load` **180 秒**没等到
  ⇒ ⇒ 失败截图**全白**）⇒ ⇒ ⇒ 改跑**静态预览**（`vite build --config
  vite.config.web.ts` 约 24 秒 ⇒ ⇒ 浏览器只下一个 bundle ⇒ ⇒ 页面**秒开**）
  ⇒ ⇒ ⇒ 为此 `playwright.config.ts` 加了三个环境变量（`SHADOW_E2E_BASE_URL`
  / `SHADOW_E2E_SERVER_URL` / `SHADOW_E2E_SERVER_CMD`）⇒ ⇒ **dev server 与
  构建产物两条路都能跑**（默认仍是 dev server ⇒ ⇒ 不影响既有 spec）。
- **⚠️ 断言要比**决定性字段**：④ 原本比两档的整块 `innerText` ⇒ ⇒ 提示语不同就能
  蒙过去 ⇒ ⇒ 改成比**标题那一行**（`innerText` 的第一行）⇒ ⇒ ⇒ 断言这才钉在「用户
  第一眼看到的那句话」上。
- **✅ 反向验证（在真浏览器里做）**：把「空档」的标题换成「读不到档」的标题 ⇒ ⇒
  **恰好 2 红**（② ④），① ③ 绿 ⇒ ⇒ 还原后 **4/4 再绿** ⇒ ⇒ 断言钉在真东西上、不是恒绿。
- **✅ 其余**：`tsc --noEmit` EXIT=0；定向 vitest **33 条**；全量 vitest __VITEST__；
  **七道闸全 EXIT=0**。
- **⚠️ 还欠的**：**Tauri 真机 UI 仍未验**（本轮是真浏览器 + 构建产物，不是桌面真机）；
  **web 形态 6 处条件 401**（web 版没有 sidecar ⇒ admin token 要用户自备 `localStorage`）
  ⇒ ⇒ 「web 放钥匙的入口」是**另一个决定**；**桌面端 shadow key 输入入口**仍欠（**不是**
  上锁的阻塞项）。

## STATE STATUS (2026-11-01, 探针与列表读的是**同一张面**，却递了**不同的钥匙**)

- **⚠️ 病（自相矛盾）**：客户端有**两发**读 `/models/providers`（读门 = shadow ∪ admin）：
  ① **列表**（`SettingsPage` → `telencephalonClient.listProviders()` → `request()`）
     ⇒ ⇒ **shadow ∪ admin 两把都递**（`telencephalonClient.ts`：`if (this.apiKey) headers['X-Shadow-Key'] = …`
     ＋ `X-Admin-Token`）⇒ ⇒ ⇒ **读门认哪把都能过**；
  ② **探针**（`modelConfigProbe.probeCloudProviders()`）⇒ ⇒ **只递 admin**
     （`adminHeaders()`）⇒ ⇒ ⇒ **shadow key 它拿不到**。
  ⇒ ⇒ 于是在「**独立端脑服务器** + 那台机器**配了 shadow key** + 桌面端**填了 shadow key**」
  这一个形态上（端脑的 admin 面是 **fail-closed** 的 ⇒ 桌面 sidecar 那把 admin token
  **对不上** ⇒ ⇒ 读面只剩 **shadow** 那把）⇒ ⇒ **列表读得到、探针读不到** ⇒ ⇒
  ⇒ ⇒ **`AppInitializer` 与 onboarding 那一格会说「问不到端脑」** ⇒ ⇒ **而设置页那一格
  明明列出了供应商** ⇒ ⇒ ⇒ **同一个客户端、同一个端脑，两处给出互相矛盾的说法**。
- **⚠️ 根因是上一轮那条决策的前提不成立**：探针里写着「**刻意不发 `X-Shadow-Key`**：
  读门认的是 shadow ∪ admin，admin 是另一把钥匙 ⇒ 这一发带 admin 就够」⇒ ⇒
  **「带 admin 就够」只在「客户端手里有 admin token」时成立** ⇒ ⇒ 而独立端脑服务器形态
  **没有**（端脑只认 `TELENCEPHALON_ADMIN_KEY`，且 fail-closed）⇒ ⇒ ⇒ **前提是假的**。
- **✅ 修法（一条规则）**：**客户端读面的凭据集合必须与门形一致** ⇒ ⇒ 读门 = shadow ∪ admin
  ⇒ ⇒ ⇒ 客户端读面就递 **shadow ∪ admin**（**不是**二选一）⇒ ⇒ ⇒ 于是「列表能读、探针读不到」
  这件事**结构上不可能**发生。
- **✅ 那个口子开了（`7e45429` → `8781373`）**：`getApiKey()` 已入库 ⇒ ⇒ store → client
  的同步也入库了 ⇒ ⇒ ⇒ **这个矛盾从那一刻起是「活的」**（在那之前客户端**根本递不出**
  shadow key ⇒ ⇒ 两发都只递 admin ⇒ ⇒ **一致** ⇒ ⇒ 矛盾**不活**）
  ⇒ ⇒ ⇒ 探针那笔修复合入 `8781373`（探针递 **shadow ∪ admin**）⇒ ⇒ ⇒ 已在活仓 HEAD 上复验。
  ⚠️ **订正上一句**：HEAD 上**连 `setApiKey` 都没有**（不只是缺 `getApiKey`）⇒ ⇒
  当时那句「只有私有的 `this.apiKey` 与 `setApiKey`」**不成立** ⇒ ⇒ ⇒ 以本条为准。
- **⚠️ 一条可复用的判据**：**同一个端点、客户端有两发读它** ⇒ ⇒ 先核「两发带的凭据集合
  是不是同一个」⇒ ⇒ **不是的话，先出现的矛盾是「一处说读到了、另一处说读不到」**
  ⇒ ⇒ 而不是「都读不到」⇒ ⇒ ⇒ 而这种矛盾**单测很难发现**（两条路各自都绿）。
## STATE STATUS (2026-11-01, 桌面端那把 shadow key 真的能用了 —— 探针与列表终于递同一套钥匙)

- **✅ 病（一个客户端、同一张面，两处互相矛盾）**：`/models/providers` 这张面在端脑那边是
  **读门（shadow ∪ admin）**，而客户端有**两发**读它：
  - **列表**（`SettingsPage` → `telencephalonClient.listProviders()` → `request()`）⇒ **shadow ∪ admin 两把都递**；
  - **探针**（`modelConfigProbe.probeCloudProviders()` ⇒ 裸 fetch）⇒ 以前**只递 admin**。

  ⇒ ⇒ 于是在「**独立端脑服务器** + 那台机器**配了 shadow key** + 桌面端**填了 shadow key**」
  这一个形态上（端脑的 admin 面 **fail-closed** ⇒ 桌面 sidecar 那把 admin token **对不上**
  ⇒ ⇒ 读面只剩 **shadow** 那把）⇒ ⇒ **列表读得到、探针读不到**
  ⇒ ⇒ ⇒ `AppInitializer` 与 onboarding 那一格说「**问不到端脑**」
  ⇒ ⇒ **而设置页那一格明明列出了供应商** ⇒ ⇒ ⇒ **同一个客户端、同一张面，两处互相矛盾**。
- **⚠️ 根因是一句写进注释的假前提**：「读门认的是 shadow ∪ admin，admin 是**另一把**钥匙
  ⇒ 这一发带 admin 就够 ⇒ 不多递一把」⇒ ⇒ **那个前提只在「客户端手里握有 admin token」时成立**。
- **✅ 修（一条规则）**：**客户端读面的凭据集合必须与门形一致** ⇒ 门认哪几把，客户端就递哪几把
  ⇒ ⇒ 探针现在把 `telencephalonClient.getApiKey()` 那把**一并递上**
  ⇒ ⇒ 拿不到就**不带那个头**（绝不塞空串：空串与空串相等 ⇒ 等于带对了 ⇒ 反而把门骗开）
  ⇒ ⇒ 顺带把「shadow key 的唯一出处」钉成 client（与发请求的那个 client 是**同一把**）
  ⇒ ⇒ 「列表用一把、探针用另一把」结构上不可能。
- **✅ 顺带把「那把 shadow key 真的能用了」补齐（`7e45429`）**：
  - `telencephalonClient` 补 `setApiKey()` / `getApiKey()`（之前**没有 getter** ⇒
    「client 到底有没有拿到 key」**无法从外部观察**，只能靠猜）；
  - `telencephalonStore.setApiKey` 现在**同步给 client**（以前只改 store ⇒ client 永远拿不到 key
    ⇒ 端脑一开 `shadow.api_key` ⇒ 客户端**全量 401**）；
  - `telencephalonStore` 补 `onRehydrateStorage` ⇒ 重启后把 baseUrl 与 apiKey **推回 client**
    （`persist` 只灌 store ⇒ 用户改完地址**重启后又打回默认**，而 store 里看着是对的）；
  - `TelencephalonStatusPage` 不再写死 `localhost:60080`（改读 store），路径前缀从**根本不存在的**
    `/api/cortex/*` 改成 `/api/telencephalon/*`（服务端 `system_status.rs:6-7` ⇒ 那一页以前一直 404）；
  - zh-CN 的 `cortexStatus.connectionHint` 改成插值 `{{url}}` ⇒ 否则中文界面会告诉用户一个**写死的端口**。
- **⚠️⚠️ 一条被实测钉住的读数：「HEAD 编译不过」** —— 在 `7e45429` 之前，
  `ConversationPage.tsx` 调用 `telencephalonClient.getApiKey()`，而 client 类**没有那个方法**
  ⇒ ⇒ **实测**（把旧 client 文件放回去跑 `tsc --noEmit`）⇒ **3 条 TS2339**
  ⇒ ⇒ ⇒ **桌面端在那一版 HEAD 上根本编译不过** ⇒ ⇒ 「getter 还没入库」不只是「少个方法」，
  是**整个桌面端构建是断的** ⇒ ⇒ ⇒ **凡是说「HEAD 缺 X」的读数，都要先问「那 HEAD 编译过吗」**。
- **✅ 证据 + 反向验证**：探针单测 **21 ⇒ 24 passed**（新增 3 条）；store 单测**新增 5 条**；
  `tsc --noEmit` EXIT=0；全量 vitest **1262 ⇒ 1265 passed / 0 failed**；
  闸 `scripts/check-provider-admin-headers.mjs` ⇒ **绿 8 / 红 0 / 判不了 0**、EXIT=0，
  且它现在把探针那一发报成「**直接带 shadow 凭据（这道门认 shadow 或 admin）**」⇒ ⇒ 机器闸看得见两把钥匙了；
  ⚠️ 反向验证：拆掉 shadow key 那一把 ⇒ **恰好 2 红**；拆掉 `setApiKey` 的同步 ⇒ **恰好 2 红**；
  拆掉 `onRehydrateStorage` ⇒ **恰好 2 红**；其余纹丝不动。
- **⚠️ 还欠的**：**桌面端没有「输入 shadow key」的入口** ⇒ ⇒ setter 有、但**没有 UI 调用方**
  ⇒ ⇒ 「配了能生效、但**无处可配**」⇒ ⇒ 那个入口仍欠；
  **en-US.json 没有根级 `cortexStatus`** ⇒ 英文界面落回代码里的默认值（那句默认值是**中文**）；
  **web 形态的 6 处条件 401**（web 没有 sidecar ⇒ admin token 要用户自备）。

## STATE STATUS (2026-11-01, 「同一张面」有**两个字**：**钥匙**与**地址** —— 钥匙已补齐，**地址还在分叉**)

- **⚠️ 病（同一个病，换了个面）**：客户端**两发**读 `/models/providers`（读门 = shadow ∪ admin），
  「同一张面」这件事其实有**两个**条件：**同一个地址** + **同一套钥匙**。
  ⇒ ⇒ **钥匙**那一半已由 `8781373` 补齐（探针递 shadow ∪ admin）⇒ ⇒ **地址**那一半还分叉：
  * **列表**（`telencephalonClient.listProviders()`）⇒ 打 **client 的地址**
    （`store.connection.baseUrl` ⇒ 用户可配 ⇒ 持久化 ⇒ 重启复原 ⇒ `7e45429` 之后才不是写死的）；
  * **探针**（`modelConfigProbe.probeCloudProviders()`）⇒ 以前打 **`prefrontalUrl()`**
    ⇒ ⇒ 那是 platform 里**写死**的 `localhost:60080`（`platform.ts:57-63`）。
  ⇒ ⇒ ⇒ 用户改过端脑地址之后 ⇒ ⇒ **列表打新地址、探针打老地址** ⇒ ⇒
  ⇒ ⇒ ⇒ 「列表读到了、探针说问不到端脑」—— **自相矛盾，只是这次错的是地址**。
  ⇒ ⇒ ⇒ 而**探针那半只在 web 形态跑**（Tauri 形态走 `invoke('provider_list')`）
  ⇒ ⇒ ⇒ ⇒ ⇒ **web 形态下这个分叉是常态**（web 没有 sidecar ⇒ 地址只能用户自己配）
  ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ **而 web 形态恰恰是 shadow key 最要紧的那个形态**。
- **✅ 修（一条规则，两件事）**：**两发读同一张面 ⇒ 必须同一个地址、同一套凭据**
  ⇒ ⇒ 探针的 base 改成 `telencephalonClient.getBaseUrl()`（= 列表那一发的地址）
  ⇒ ⇒ ⇒ 「同一张面」从此不是口号，而是**结构上的同一**。
- **⚠️ 一条通用代价：「判不了」必须当红** —— 机器闸 `check-provider-admin-headers.mjs`
  的 `classifySurface()` 原来只认 `prefrontalUrl()` / `store.connection.baseUrl`
  ⇒ ⇒ **新的形状它认不出来** ⇒ ⇒ ⇒ 闸当场报「**判不了**」（红 ⇒ EXIT=1）
  ⇒ ⇒ ⇒ ⇒ 这条规矩又生效了一次：形状变了而闸没跟上 ⇒ **闸报红是对的**
  ⇒ ⇒ ⇒ ⇒ 修法是**升级闸**（不是让它猜）：多认 `telencephalonClient.getBaseUrl()`
  ⇒ ⇒ ⇒ ⇒ + `--self-test` 里加一条钉它 ⇒ ⇒ ⇒ ⇒ 回到 **绿 8 / 红 0 / 判不了 0 / EXIT=0**。
- **✅ 新增证据（运行时，不是「读代码觉得对」）**：新文件
  `shadow-desktop/src/lib/__tests__/readDoorCredentials.test.ts`（**5 条**）
  ⇒ ⇒ **真 client + 真 probe**（只替换传输层 fetch 与两把钥匙的来源 ⇒ ⇒ 路径/请求头/解析全是生产代码在跑）
  ⇒ ⇒ **stub 就是那道门**（读门 = shadow ∪ admin ⇒ 有任一把就放行 ⇒ 一把都没有就 401）
  ⇒ ⇒ ⇒ ① **只有 shadow key** ⇒ 两发都过得去（**这正是曾经坏掉的那个形态**）
  ⇒ ⇒ ⇒ ② 只有 admin token ⇒ 两发也都过得去
  ⇒ ⇒ ⇒ ③ 两把都没有 ⇒ **两发一起失败**，而探针说的是「**问不到**」（`known:false`）不是「没有」
  ⇒ ⇒ ⇒ ④ 两发递的是**同一个钥匙集合**
  ⇒ ⇒ ⇒ ⑤ 两发打的是**同一个地址**
- **✅ 反向验证（断言钉在真东西上、不是恒绿）**：把探针退回「**只递 admin**」⇒ ⇒ **恰好 2 红**（① ④）
  ⇒ ⇒ 退回「**写死地址**」⇒ ⇒ **恰好 1 红**（⑤）⇒ ⇒ ⇒ 还原后 **5/5 再绿**。
- **✅ 其余证据**：`tsc --noEmit` EXIT=0；全量 vitest **127 文件(+1 跳过) / 1271 通过 / 6 跳过 / 0 失败**
  （基线 1265 ⇒ +6：跨会话 5 + 探针地址 1）；真浏览器 E2E **4 passed (8.5s)**（构建产物那条路）；
  **七道闸全 EXIT=0**。
- **⚠️ 还欠的**：**Tauri 真机 UI 仍未验**（本轮是真浏览器 + 构建产物）；
  **web 形态 6 处条件 401**（web 没有 sidecar ⇒ admin token 要用户自备 `localStorage`）
  ⇒ ⇒ 「web 放钥匙的入口」是**另一个决定**（⚠️ 一旦落地 ⇒ ⇒ 钥匙进 store → client
  ⇒ ⇒ ⇒ **两发同时生效** ⇒ ⇒ 因为探针现在也递 shadow ∪ admin）；
  **桌面端 shadow key 输入入口**仍欠（**不是**上锁的阻塞项）。


## STATE STATUS (2026-11-01, 「读面的凭据集合必须与门形一致」—— 桌面端剩下那几处读面递的是**半套钥匙**)

- **⚠️ 病（半套钥匙 ⇒ 同一张面两处互相矛盾）**：桌面端有 **4 处**读面是**裸 fetch**，
  其中 **3 处只递 `X-Admin-Token`**（`TelencephalonStatusPage.tsx` 的 status/logs
  + `telencephalonClient.health()` 的 Tauri 分支）⇒ ⇒ 而门形是**读门 = 影子锁 ∪ admin token**
  ⇒ ⇒ **少递一把** ⇒ ⇒ 在「客户端手里只有影子锁」的形态上（独立端脑服务器 + 那台机器
  配了 shadow key + 桌面 sidecar 那把 admin token 对不上）⇒ ⇒ 那 3 处 **401**
  ⇒ ⇒ 而同一张面的另一发（`telencephalonClient.request()`）**读得到**
  ⇒ ⇒ ⇒ 「列表读得到、状态页读不到」。
- **✅ 修（一条规则、一处实现）**：新模块 `src/lib/readDoorHeaders.ts`
  ⇒ `readDoorHeaders(shadowKey?)` ⇒ **影子锁 ∪ admin token**（各一把，**有就带**；
  **拿不到就不带那个头** ⇒ 绝不塞空串 ⇒ 空串与空串 `ct_eq` 相等 ⇒ 等于把门骗开）
  ⇒ ⇒ client 的 `readHeaders()` / `request()` / `streamMessage()` 与端脑状态页的
  status/logs **都走它** ⇒ ⇒ 不再各抄一份。
- **⚠️⚠️ 一条必须钉住的边界：钥匙只递给它所属的那张面** —— `ModelsPage.tsx` 的读面
  （`GET /models/providers`）**本轮故意没改** ⇒ 因为它打的地址是 `prefrontalUrl()`
  （**构建期口径**）⇒ ⇒ 与 client 那张面（用户可配 ⇒ 持久化）**可能不是同一台**
  ⇒ ⇒ 把 client 的影子锁递过去 = **把一把机器级钥匙递给另一台机器**
  ⇒ ⇒ ⇒ 要统一得先定「web 形态的地址契约」（**另一个决定**）
  ⇒ ⇒ 本轮**只修地址明确同源的那几处**（状态页的地址取自 store ⇒ 而 store 的
  `setBaseUrl`/`setApiKey` **同步给 client** ⇒ ⇒ 那就是 client 那张面）。
- **✅ 证据（运行时，不是「读代码觉得对」）**：新增 **9 条**
  （`src/lib/__tests__/readDoorHeaders.test.ts` 7 + `src/pages/__tests__/TelencephalonStatusPage.test.tsx` **2**
  ⇒ 那一页**真的渲染** ⇒ ⇒ 钉的是「它**实际发出去**的请求头」）
  ⇒ ⇒ `tsc --noEmit` **EXIT=0**；eslint **0 error**（7 条 `any` warning 是既有的）
  ⇒ ⇒ 三道闸（providers / door-policy / client-endpoint-map）**EXIT=0**
  ⇒ ⇒ 全量 vitest **1281 passed / 0 failed**（1271 ⇒ +10）。
- **✅ 反向验证**：把 `readDoorHeaders` 退回「**只递 admin**」⇒ ⇒ **恰好 5 红**
  （① ② ⑥ ⑦ + 页面那条）⇒ ⇒ 其余 4 条仍绿 ⇒ ⇒ 还原后 **9/9 再绿**。
- **⚠️⚠️ 一条从兄弟会话借来的纪律（「读不到」不许长得像「没有」）**：页面那条**不许只钉
  「发出去的头」** ⇒ ⇒ 只钉请求头 ⇒ ⇒ **页面走失败分支也照样绿** ⇒ ⇒ 「因为失败而绿」
  = 恒绿 ⇒ ⇒ 现在它**同时**钉两件事：① 响应被解析并**画出来了**（模型 id 出现在页面上）；
  ⇒ ⇒ ② 读失败时页面**说真话**（显示 `HTTP 401`、且**不**画成有数据）⇒ ⇒
  ⇒ ⇒ 反向验证：把成功路径的响应改成失败 ⇒ ⇒ 页面那条**恰好 1 红**
  ⇒ ⇒ ⇒ 它不再能「因为失败而绿」。
- **⚠️ 还欠的**：**Tauri 真机 UI 仍未验**（本轮是单测 + 真渲染）；**`ModelsPage` 的地址契约**
  （见上）；**web 形态 6 处条件 401**；**桌面端 shadow key 输入入口**仍欠。


## STATE STATUS (2026-11-01, 「海马体存在哪」—— 那句 `~/.hippocampus` 是**假地址**，现在换成**真路径 + 可编辑入口**)

- **⚠️ 病（界面在撒谎）**：设置页「记忆集成」卡片的页脚**写死** `~/.hippocampus`
  （`i18n/*.json` 的 `settings.storagePathDefault`）⇒ ⇒ 而真实落点是 `%APPDATA%\shadow\lance`
  ⇒ ⇒ `~/.hippocampus` **在任何机器上都不存在** ⇒ ⇒ 「界面说一个地方、盘上是另一个地方」。
- **✅ 修（三层）**：
  - **默认根收成一处实现**（海马体仓）：`DatabaseConfig::default_local_root()` ＋
    `local_root()`（从 `file://` URI 反解；远端 URI ⇒ None）＋ server 的
    `default_storage_root()` / `effective_storage_root()` ⇒ ⇒ 桌面端**读海马体自己那套规则**
    （自己算一份 ⇒ 两份实现、迟早漂 ⇒ 漂了 ⇒ 界面报的路径没有任何东西往那儿写）。
  - **配置层**：`AppConfig.hippocampus_data_dir: Option<String>`（**`#[serde(default)]`**
    ⇒ 旧 `config.json` 仍读得了）＋ 两个 Tauri 命令（`get_hippocampus_storage` /
    `set_hippocampus_storage`）⇒ ⇒ 保存时**当场**校验（绝对路径 / 能建 / **能写**）。
  - **端脑那一跳**：`cortex_http::serve(stack, hippocampus_data_dir)` ⇒ ⇒
    `BuildOptions.hippocampus_data_dir` ⇒ ⇒ **显式根赢过** `LANCE_URI` / `HIPPOCAMPUS_DATA_DIR`。
- **⚠️ 诚实性（三条都写进界面）**：**(a) 换存储位置 = 换一批数据，不是迁移**（原来那份留在原处）；
  **(b) 重启桌面端后生效**（端脑在 boot 期建海马体）；**(c)「读不到」不许长得像「没有」**
  ⇒ ⇒ 用 `safeInvokeOrThrow`（`safeInvoke` 吞错返回 fallback ⇒ 会把「读不到」画成「空」）。
- **✅ 证据**：前端 **4 条真渲染测试全绿**（`src/pages/__tests__/HippocampusStorageCard.test.tsx`：
  真路径出现 / 那句假地址**不**出现 / 读不到时说真话 / 保存失败说出来）
  ⇒ ⇒ **反向验证三处各恰好 1 红**（写死假地址 ⇒ 恰好 1 红；吞掉「读不到」⇒ 恰好 1 红；
  吞掉「保存失败」⇒ 恰好 1 红）⇒ ⇒ 还原后 4/4 再绿；`tsc --noEmit` **EXIT=0**；
  桌面 `cargo check` **EXIT=0**（35 个既有 warning）。
- **⚠️ 还欠的**：**桌面 `config.json` 的路径 ⇒ 端脑 `BuildOptions` 那一跳**只有 3 行直白代码、
  **没有自动化断言**；**「打开文件夹」按钮没做**（要 dialog 插件 ⇒ 新依赖 ⇒ 不做）；
  **桌面端真机 UI 未验**（本轮是单测 + 真渲染）；**旧数据要不要迁移**是另一个决定。

## STATE STATUS (2026-11-01, 「配好了不等于能用」—— 路径在下次启动可能已经坏了)

- **⚠️ 病（保存时的校验只管那一刻）**：设置页保存时校验过路径（绝对 / 可建 / 可写）
  ⇒ ⇒ 但**明天**那个盘可能拔了 ⇒ ⇒ 端脑建不出那个根就 **panic** ⇒ ⇒ panic 发生在
  spawn 出去的那张 HTTP 面任务里 ⇒ ⇒ **桌面端进程不死，但端脑面压根没起来**
  ⇒ ⇒ 前端读到「端脑连不上」⇒ ⇒ **真实原因（你配的路径没了）被换成了另一个原因**。
- **✅ 修（启动时先探，并如实降级）**：桌面端启动时先探配置里的根（`probe_storage_root`：
  能建 + 能写）⇒ ⇒ 探不过 ⇒ **不递那个根**（端脑回落默认根 ⇒ 桌面端照常起来）
  ⇒ ⇒ 降级原因记进 `AppState.hippocampus_boot` ⇒ ⇒ 命令把 `degraded` / `degradedReason` /
  `pendingRestart` 报给界面。
- **✅ 一处实现、两个调用方**：保存时的校验与启动时的探针**收成同一个** `probe_storage_root`
  ⇒ ⇒ 两份规则迟早漂（保存时答应能写、启动时不认）。
- **✅ 界面说真话**：**`effective` 是「本次运行真正在用的那个根」**，不是「用户配的那个」
  ⇒ ⇒ 降级时显示默认位置（真正在用的）＋ 红字说明「你配的位置现在不可用：<原因>」
  ⇒ ⇒ `pendingRestart` ⇒ 改了没重启明说「重启后生效」；没改过则**不**显示那条提示。
- **✅ 证据**：前端 **7 条真渲染测试全绿**（新增 3 条）⇒ ⇒ **反向验证两条各恰好 1 红**
  ⇒ ⇒ 还原后 7/7 再绿；`tsc --noEmit` **EXIT=0**。
- **⚠️ 还欠的**：**桌面端真机 UI 未验**；**后端 Rust 单测未跑出绿灯**（本机 cargo 锁被并行会话
  占着、且桌面 lib test 的**链接**阶段极慢 ⇒ 本轮改用 `cargo check` 验证编译 ⇒ 测试随代码提交、
  待 CI 或下一轮跑）；**迁移**是另一个决定。

## STATE STATUS (2026-11-02, 「模型在对话里点名要界面」—— surface 内联在消息里)

- **⚠️ 病（「有事件」不等于「画出来了」）**：客户端工具 `show_a2ui_surface` 执行完要回两样东西 ——
  **给界面**的事件 ＋ **给模型**的一句话 ⇒ ⇒ 判据一开始写成「事件数 > 0」
  ⇒ ⇒ 而端脑**只回纯文本**时**也有事件**（那条 text 事件）⇒ ⇒
  「没画界面」被说成「**已展开**」⇒ ⇒ **失败长得像成功**。
- **✅ 修（判据收进协议层）**：`buildSurfaceFromEvents()`（`src/lib/a2uiProtocol.ts`）
  ⇒ 「有没有收到 `beginRendering`」才是「画出来没有」⇒ ⇒ 与面板那条路**同一套判据**（一处实现）。
- **✅ 界面那一半与模型那一半分开**：`pickReportPayload()` ⇒ 只有 `report` 那一句进模型上下文；
  事件**不进**（组件树进模型上下文 ⇒ 上下文被一堆 JSON 淹了）。
- **✅ 结果卡片不甩原始 JSON**：`ToolOutputCard` 会把对象 `JSON.stringify` 出来 ⇒ ⇒
  把整个结果丢进去 ⇒ 用户看到的是**一坨协议字节** ⇒ ⇒ 卡片只显示 `report` 那句人话
  （界面那一半**已经画成图**了）。
- **✅ `report` 走真 i18n**：它**用户看得见** ⇒ ⇒ 中英两端各一份词条
  （`a2ui.surfaceDrawn` / `surfaceNotDrawn` / `surfaceNotDrawnSilent` / `labelTasks` / `labelAgents`）
  ⇒ ⇒ 用例钉「两端都在、且**不是副本**」。
- **⚠️⚠️ 顺带量到的一处病（lib 层不该被 React 绑住）**：为了让 lib 里的工具能拿到 i18n，
  `clientTools.ts` import 了 `../i18n` ⇒ ⇒ 而那一侧带 **React 绑定**（`initReactI18next`）
  ⇒ ⇒ **测试里 35 个文件各自 mock 了一份 `react-i18next`**（多数**没有** `initReactI18next`）
  ⇒ ⇒ **谁 import 谁炸**（模块加载即失败）⇒ ⇒ 全量 vitest **3 个套件直接挂掉**。
- **✅ 修（i18n 拆成「内核」＋「React 绑定」）**：新 `src/i18n/core.ts`
  （实例 + 词条 + 配置 + `ensureI18n()`）⇒ ⇒ `src/i18n/index.ts` 只留 **React 绑定**
  （`use()` → `init()`）⇒ ⇒ **同一个实例**（`i18next` 的默认导出是单例）
  ⇒ ⇒ lib import `core` ⇒ ⇒ **不再拖 React**。
  ⚠️ **顺序不能反**：i18next v24 的 `use()` 只是**排队**（`i18next.js:1954`），
  真正调 `module.init(instance)` 的是 **`init()`**（`i18next.js:1834`）
  ⇒ ⇒ 反了 ⇒ `useTranslation()` 拿不到实例 ⇒ ⇒ **界面全是 key、而且不报错**。
- **✅ 两端 `report` 的措辞对齐 ＋ **机器钉住**：`report` 是**给模型看的那一句**
  ⇒ ⇒ 两端措辞不一样 ⇒ ⇒ 同一个模型在手机上和桌面上**读到的是两句话** ⇒ ⇒ 那也是漂移
  ⇒ ⇒ 桌面端文案改成与移动端**逐字相同**，并且桌面端用例**直接读移动端的 arb** 比对
  （中英各 4 句）⇒ ⇒ 任何一边改措辞 ⇒ 那条立刻红（**不是人工对齐一次就算**）。
  ⚠️ **坑**：i18next 的 `t(key, opts, lng)` **第三个参数不是语言**（是 defaultValue）
  ⇒ ⇒ 传了也还是中文 ⇒ ⇒ 断言会「看着像绿、其实比的是中文」⇒ ⇒ 切语言用 `getFixedT('en-US')`。
- **✅ 证据 + 反向验证**：新增 **11 条**（工具 8 ＋ 内联渲染 3）⇒ ⇒ 相关 6 个文件 **43 passed**；
  `tsc --noEmit` **EXIT=0**；⚠️ **反向验证三处各恰好 1 红**（判据退回「事件数 > 0」⇒ **恰好 1 红**；
  事件那一半不过滤 ⇒ **恰好 1 红**；卡片回退到原始结果 ⇒ **恰好 1 红**）＋ 措辞那条 **恰好 1 红**
  ⇒ ⇒ 有分辨力、不是恒绿。
- **⚠️ 还欠的**：**桌面端真机 UI 未验**（本轮是单测 ＋ 真渲染 ＋ 闸）；
  **端脑零改动**（走已有的 `tools` 透传 ＋ `tool_call` ＋ `await_tool_result` 管道 ⇒ 不新增协议
  ⇒ ⇒ `ConversationPage.tsx:404` 已经把 `tools` 发出去、`:408` 已经开了 `await_tool_result: true`）。
- **✅ 移动端那份已落地**（并行会话做的）：同一份契约（执行结果 = `{ report, a2ui_events }`，
  事件与 `fixtures/a2ui/tasks_sse.txt` **逐字同形**）⇒ ⇒ 全量 `flutter test` **507 passed / 0 failed**
  ⇒ ⇒ 跨端闸 `scripts/check-client-tools.mjs` **阻断 0 项**（`enum` / `required` / description 三处对齐）。
  ⚠️ **移动端那条「桌面端 report 写死中文 / 判据用事件数」的提醒是过期读数** ——
  它读的是本会话**修之前**的桌面快照 ⇒ ⇒ 桌面端**已本地化**（真 i18n，中英两端）＋ **判据已是 `beginRendering`**。


## STATE STATUS (2026-11-02, Cortex 清干净 —— 旧名按语义分家 ＋ 闸从「有闸」变成「机器可判」)

**Updated:** 2026-11-02 (Cortex 是过时概念，清理它以免与新方案（端脑 / telencephalon）混淆 —— 详见根 `AGENTS.md` 同日 ㋮ 条)

- **⚠️ 病（一个旧名指两样东西）**：「Cortex」同时指着**端脑进程/服务状态**与**海马体任务**
  （`tasks.cortexTasks` 的**值**本来就写着「海马体任务」，**键名**却还在说 Cortex）⇒ ⇒ 改名**按语义分家**，
  不能一刀切 ⇒ ⇒ 端脑族 ⇒ `telencephalon*`（界面文案统一「端脑」）／海马体任务族 ⇒ `hippocampus*`。
- **✅ 桌面端源码侧（32 个文件）**：i18n 中英（**zh 48 个含 Cortex 的键 / en 34 个**全部改掉，
  另**补上英文缺失的整段** `telencephalonStatus.*` —— 此前英文下整段回落**中文默认值**）＋ store（7 个字段/方法）
  ＋ lib ＋ pages ＋ components ＋ **`CortexTaskSection.tsx` ⇒ `HippocampusTaskSection.tsx`**（组件名 ＋ testid）
  ＋ 传输层类型（`CortexWireChunk` ⇒ `TelencephalonWireChunk` 等）＋ `src-tauri` 的
  **`cortex_http.rs` ⇒ `telencephalon_http.rs`**（模块 ＋ tracing 前缀 ＋ 6 处引用 ＋ `Cargo.toml` 注释）。
- **✅ 顺带清掉的三处「界面在说谎」**：① `discover_cortex` 这个 Tauri 命令**压根没注册** ⇒ 「Cortex 实例」
  那段 UI **永远空** ⇒ 整段删了；② `AgentsResponse.cortex` 是**过期字段**（服务端 `shadow.rs:288` 早就返回
  `"telencephalon"`）⇒ 客户端 `resp.cortex?.id` **永远是 undefined** ⇒ 改读 `resp.telencephalon?.…`；
  ③ 两个**假落点**：`/api/cortex/admin/agents/install`（真路径是 `/api/telencephalon/admin/agents/install`）
  与 `~/.shadow/cortex/llm-config.json`（**Rust 侧压根没人读它**）⇒ 改成真路径 ＋ 把旧名写进注释当**历史对照**。
- **⚠️⚠️ 顺带量到的真病（video-sources 的 wire 是坏的）**：桌面端发 camelCase、服务端 DTO 是 snake_case
  ⇒ ⇒ `device` 块整体反序列化失败 ⇒ ⇒ PUT body 被拒（**422**）⇒ ⇒ 而客户端 `.catch(() => {})` 吞掉 ⇒ ⇒
  **失败长得像成功** ⇒ ⇒ 服务端 DTO 加 `#[serde(rename_all = "camelCase")]`（**服务端惯例本就是 camelCase**，
  见 `hippo_store.rs:193` ＋ `api/neuron_public.rs:27`；`hippo_store.rs:175-183` 记着「`rename_all` **曾经漏过一次**」）
  ＋ 客户端 `cortexVersion` ⇒ `telencephalonVersion`。
- **⚠️⚠️ 旧的 `scripts/check-cortex-residue.sh` 是「有闸」三个字的空壳**：**① 只看标识符** ⇒ 界面那句
  「启动 Cortex」**不在判据里**；**② 没进 CI** ⇒ 绿不绿没人知道；**③ 是 `.sh`** ⇒ 这台 Windows 机器**跑不了**
  （本机 WSL 无发行版）⇒ ⇒ **重写成 Node**（`scripts/lib/cortex-residue.mjs` **一处实现** ＋ 本目录薄壳）
  ⇒ ⇒ **词级判据** ＋ **兼容契约豁免清单**（token + 理由，**逐条登记**）＋ **防腐烂检查**（登记的 token 必须
  真的还在仓库里出现过，否则**退出码 2** = 判不了）＋ `--self-test`（4 条）＋ **接进 CI**。
  本目录现登记 **17 个 token / 40 处**豁免：旧环境变量别名（`CORTEX_ADMIN_KEY` 等）、旧 localStorage 键
  （`cortex_url`/`cortex_api_key` —— 改了旧 API key 就**擦不掉**）、旧持久化键（`shadow-cortex-store`）、
  真 PG 表名（`cortex_video_sources`）、wire 字段（`cortex_version`）、历史注释里的**被删类型名**
  （`CortexManager`）、旧路由（`/api/cortex/*` —— 保留当**历史对照**）、内部路由 `/cortex-status`。
- **✅ 顺带修好一道一直红的闸**：`scripts/check-brain-chain.mjs` 的 `desktop-sidecar-mounts-cortex` 规则
  **要求** `src-tauri/src/telencephalon_http.rs` 存在 ⇒ ⇒ 文件还叫 `cortex_http.rs` 时，这道闸**一直是红的**
  （`requireRule` 对缺文件是**阻断项**）⇒ ⇒ 本轮改名 ⇒ ⇒ **阻断 0 项 / EXIT=0**。
- **✅ 读数**：`tsc --noEmit` **EXIT=0**；全量 vitest **1334 passed / 1 failed**（唯一那条红是**基线红**：
  `tests/e2e/settings-lifecycle.test.tsx > Memory integration > renders storage path` —— 别人在飞地删了
  `settings.storagePathDefault` 键，**不是本轮引入**）；本目录闸 **0 残留 / EXIT=0**；**闸的反向验证**：
  真范围里种一次残留 ⇒ **恰好 1 红 / EXIT=1** ⇒ 删掉 ⇒ **0 红 / EXIT=0**；`src-tauri` `cargo check` **EXIT=0**
  （反向验证：模块名改回旧名 ⇒ **EXIT=101**，`error[E0583]: file not found for module cortex_http`）。
- **⚠️ 还欠的**：**真机 UI 未验**；**supervisor 徽章在撒谎**（`supervisor.enabled` 实为「端脑已挂载」，界面却写
  「监督器已启用」；`restartCount` **任何地方都不写** ⇒ 永远 0；`supervisorHelp` 描述的是**一个已被 `be50b7f`
  删掉的 respawn 机制**）⇒ ⇒ 本轮**只改措辞、没改语义** ⇒ ⇒ 那是另一个决定；**一批改名后仍是死键**
  （`agents.telencephalonStatus` 等无调用点）；**locale 大量既有缺键**（`identity.*`/`preview.*`/`voice.*`…）。

## STATE STATUS (2026-11-02, 「端口被占了，凭什么不告诉你」—— 端脑面抢占 ＋ 自愈 ＋ 说真话)

- **⚠️ 事故（02:57）**：用户报「错误: Failed to get models: error sending request for url
  (http://127.0.0.1:56334/v1/models)」。
- **✅ 真因（三段取证）**：
  - **(a)** 桌面端自己的端脑面**没起来** —— 启动日志
    `target/debug/logs/shadow.2026-11-01.log:214`：
    `bind 127.0.0.1:60080 failed (…只允许使用一次。 (os error 10048))`
    ⇒ 占着 60080 的是一台**独立端脑服务器**（`encephalon-server.exe --port 60080`）。
  - **(b)** 旧代码只 warn 一句就**放弃** ⇒ ⇒ 前端**照常**连 60080 ⇒ ⇒ 连上的是**别人的端脑**。
  - **(c)** 那台独立端脑的叶区指向**它自己的临时端口 neuron**
    （`encephalon/src/a2a_server.rs:122` 的 `neuron_port: 0` ⇒ `point_lobes_at_neuron`
    ⇒ **56334**）⇒ ⇒ 那颗 neuron 已经不在了 ⇒ ⇒ `get_available_model`
    （`telencephalon/src/lobes/mod.rs:445`）打 `/v1/models` 被拒 ⇒ ⇒ 端脑把那句
    transport 错误**原样**吐给界面。
  - ⇒ ⇒ **用户不是在跟自己的大脑说话** —— 他跟一台残留的独立端脑说话，
    而那台还在跟一颗死掉的 neuron 说话。
- **✅ 修（一处实现，两个动作）**：新 `src-tauri/src/brain_face.rs`
  （`BrainFaceStatus` ＋ `BrainFaceHandle` ＋ `classify_bind_error` ＋ `bind_until_owned`）：
  - **(a) 自愈**：绑不上 ⇒ 记下**真实原因** ⇒ **每 3s 重试** ⇒ 占的人一走就接管
    ⇒ ⇒ 桌面端从此**拥有** 60080（前端不再可能连到陌生的大脑）。
  - **(b) 说真话**：Tauri 命令 `get_brain_face_status` 暴露状态 ⇒ 前端
    `src/components/chat/BrainFaceBanner.tsx` 在 `conflict`/`failed` 时出**红字横幅**
    （带系统错误原文）⇒ 「现在连的不是这个 App 的大脑」摆到明面上。
- **✅ 顺带修的（客户端那一半）**：`src/lib/hippocampusClient.ts` 的响应解析改成
  「先读文本 ⇒ 是 JSON 就解析 ⇒ 不是 ⇒ **把服务端那句话原样说出来**」
  ⇒ ⇒ 不再抛「Unexpected token ''S'', "Storage er"... is not valid JSON」
  （= 用户上一条报的那句），而是显示真正的理由
  （「服务端回的不是 JSON（HTTP 200）：Storage error: … No field named tenant_id」）。
- **✅ 证据 + 反向验证**：
  - **独立验证台**（`%TEMP%\brain-face-check`，用 `#[path]` **直接引入真模块**）：
    占住端口 ⇒ `conflict / owned=false / error=Some("…os error 10048")`（系统错误原文）
    ⇒ 占的人一走 ⇒ `listening / owned=true` ⇒ **接管成功**（`SELF-HEAL OK`）。
    **反向验证**：削弱①（失败时不说 conflict）⇒ **恰好 1 条断言红**；
    削弱②（接管后不说 listening）⇒ **恰好 1 条断言红**；还原 ⇒ EXIT=0。
  - 前端横幅 **6 条真渲染测试**全绿 ⇒ 削弱「横幅永远不出现」⇒ **恰好 3 红**、
    「不渲染真实原因」⇒ **恰好 1 红**、还原 ⇒ 6/6 再绿。
  - 海马体客户端 **13 条**全绿 ⇒ 退回**真旧代码**（`response.json()` 且没有 catch）
    ⇒ **恰好 1 红**。
  - `cargo check --lib` **EXIT=0**（35 个既有 warning，零新增）；
    `tsc --noEmit` 我的三个文件**零红**（其余红在并行会话在飞的文件里）。
  - **全量 vitest：138 文件 / 1335 passed / 0 failed / 5 skipped** ⇒ ⇒ 顺带把
    **上一轮留下的**一条过期断言收了（`tests/e2e/settings-lifecycle.test.tsx` 还在等
    `settings.storagePathDefault` —— 那个键早就删了 ⇒ ⇒ 现在改成钉
    「**显示真路径** ＋ **假地址不许回来**」）。
- **⚠️ 还欠的**：
  - **(a)** 桌面端 **exe 没能重新链出来** —— 两个原因叠着：① `link.exe` 连撞
    **LNK1102 内存不足**（这台机器同时有别人的 cargo 在编，峰值 4.5GB+）；
    ② **海马体仓有在飞的改动把编译搞挂了**
    （`hippocampus-storage/src/lance/temporal_dataset.rs:193/194/208` 的
    `replace('\'', ''')` 转义被改坏 ⇒ ⇒ 桌面端依赖它 ⇒ ⇒ 链不出来）
    ⇒ ⇒ 「App 进程内自愈 ＋ 真机横幅」等这两样都清了再验（**不是我的改动挡着**）。
    ⚠️ **用户现在跑的还是 02:54 那个旧 exe**（它的端脑面**绑得上** 60080 ⇒ ⇒
    「Failed to get models」已经好了）⇒ ⇒ **新代码要等重链才生效**。
  - **(b)** **服务端**那一半没改：海马体的 handler 仍把 `Err` 映射成 **200 + 纯文本**
    ⇒ 应改成 4xx/5xx ＋ JSON 错误体（第三仓改动 ＋ 重链）。
  - **(c)** **schema 迁移**没做：盘上那份 `memory.lance` 是旧版写的、缺 `tenant_id` 列
    ⇒ ⇒ 海马体仓**故意**不做自动迁移（`schema_guard.rs` 模块注释：「rule 10」）⇒ ⇒
    「迁移（保留旧记忆）」还是「重灌（丢旧记忆）」**要用户拍板**。
- **✅ 顺带把「地址归属」定下来（台架脚本那一半）**：`scripts/start-a2ui-live-brain.ps1`
  的**默认端口就是桌面端端脑面的 60080** ⇒ ⇒ 它是**故意**抢同一个端口 ⇒ ⇒
  这就是本次事故的**根** ⇒ ⇒ 三处改动：
  ① **默认端口改 60091**（台架用自己那份，**别抢**）；
  ② **端口已被占 ⇒ 报出是谁（进程名 ＋ pid）并拒绝起**（退出码 3）
  —— 旧实现是「端口上在听的统统杀掉」⇒ ⇒ 那可能是**用户的桌面端**；
  ③ **`-Stop` 只停这个脚本自己起的那个**（记 pid 文件）⇒ ⇒ 旧实现按端口杀
  ⇒ ⇒ 一句 `-Stop` 会**杀掉用户的桌面端**。
  ⇒ ⇒ **真机验证**：`-Port 60080` ⇒ 「端口 60080 已经被占用：shadow-desktop
  (pid=51308)」＋「不抢、不杀」＋ **EXIT=3**，桌面端**毫发无损**；
  `-Stop -Port 60080` ⇒ 「没有本脚本起过的实例记录 —— 什么都不停」＋
  桌面端**仍在**。

## STATE STATUS (2026-11-02, Cortex 清干净的**收尾** —— 闸从「词级白名单」升级成「白名单 ＋ 上下文限定」，顺带修掉 video-sources 的三方三种写法)

- **✅ 闸读数**：桌面端主流程 **0 处残留 / EXIT=0**（491 个文件）；自检 **5 条全绿**
  （本轮新增第 ⑤ 条「`history` 类豁免的**上下文限定**必须生效」）。
- **⚠️⚠️ 判据升级（豁免分两类）**：`contract`（真契约 ⇒ 任何位置豁免）＋ `history`
  （史证 ⇒ **只在注释 / 文档行**豁免，出现在代码行 ⇒ 判红）⇒ ⇒ 桌面端那 7 条
  「只在注释里出现的旧名」（`CORTEX_CONFIG` / `cortex_configure_llm` / `.shadow/cortex` /
  `\`cortex\`` / `cortexVersion` / `CortexManager` / `test_cortex_manager_initial_state`）
  全部降级为 `history` ⇒ ⇒ **注释里的改名史合法、代码里的旧名判红** ⇒ ⇒ 而
  `cortex_url` / `cortex_api_key` / `shadow-cortex-store` / `cortex-status` / `api/cortex`
  **落在代码行**（localStorage 键、路由、e2e 里「断言旧路由不存在」）⇒ ⇒ 留 `contract`。
- **⚠️ 顺带订正一处假话**：桌面端那条 `cortex_video_sources` 的理由原写「真实 PG 表名 ——
  改了查不到数据」⇒ ⇒ **实测是假话**（该表早已 RENAME，B2d 后数据在海马体）⇒ ⇒ 已删
  （随 `src-tauri/src/video_source.rs` 的注释改写一并消失，闸的防腐烂判据随即报「已腐烂」
  ⇒ ⇒ **这条机制当场证明自己有用**）。
- **⚠️⚠️ 顺带修掉一处真 wire 不匹配（video-sources 三方三种写法）**：端脑 DTO 说 snake_case、
  桌面端 TS 说 camelCase、桌面端 Rust 壳又说 `cortex_version` ⇒ ⇒ **桌面端 PUT 一直 422**
  （serde 静默丢字段 ⇒ 整块 `device` 反序列化失败）⇒ ⇒ 而客户端是 `.catch(() => {})`
  ⇒ ⇒ **失败长得像成功**；**GET 侧**桌面端读 `activeId`、服务端回 `active_id`
  ⇒ ⇒ 活动源恒为 undefined ⇒ ⇒ 目录看着永远是空的。
  - 改法：端脑三个 DTO 加 `#[serde(rename_all = "camelCase")]` ＋ `Option` 字段补 `default`；
    **桌面端 Rust 壳**（`src-tauri/src/video_source.rs`）的 `cortex_version` ⇒
    `telencephalon_version`，三个 DTO 一并加 camelCase。
- **⚠️⚠️ 顺带发现一条死路径**：`src-tauri/src/video_source.rs` 那 4 个 Tauri command
  （`enumerate_uvc` / `probe_capabilities` / `push_thalamus` / `sync_health`）
  **在前端一个调用点都没有** —— 桌面端走的是 HTTP `/api/telencephalon/video-sources`
  ⇒ ⇒ 本轮只改名 ＋ 把注释改成说实话（它原注释说「保留 `device.cortex_version` 以兼容旧
  wire」⇒ ⇒ **它根本不过 HTTP** ⇒ ⇒ 那是句空话）⇒ ⇒ **删它**是另一笔（牵动在飞的
  `src-tauri/src/lib.rs`）。
- **✅ 证据 + 反向验证**：`tsc --noEmit` **EXIT=0**；闸 **0 处 / EXIT=0**；**反向验证**：
  在 `src/` 种一次普通残留 ⇒ ⇒ **恰好 1 红** ⇒ ⇒ 撤掉 ⇒ ⇒ **0 红**（正控）。
- **⚠️ 还欠的**：**两端真机 UI 都未验**；桌面端 `src-tauri` 的 `cargo check` 本轮**跑不了**
  —— 被**海马体仓的在飞改动**挡住（`hippocampus-storage` 编不过 ⇒ 端脑编不过 ⇒ 桌面端也编不过）
  ⇒ ⇒ ⚠️ 端脑那条「只关 hippocampus feature」的绕法**对桌面端不适用**（本仓**直接依赖**
  `hippocampus-server` ＋ **显式开** `features = ["hippocampus"]`）⇒ ⇒ 本轮用**独立 serde 小台**
  验掉了 serde 语义（桌面端 Rust 壳那三个 DTO 与端脑的**逐字同形** ⇒ ⇒ 已被覆盖）＋ grep 确认
  `DeviceBlock` **只在 `video_source.rs` 里出现** ⇒ ⇒ 改名**无其它引用面**
  ⇒ ⇒ ⚠️ 但**编译器没证过**（桌面端**绕不过**：本仓**直接依赖** `hippocampus-server` ＋ **显式开** `features = ["hippocampus"]` ⇒ ⇒ 端脑那条「只关 hippocampus feature」的路**对桌面端不适用** ⇒ ⇒ 端脑那边已用这条路证过（lib ＋ test cfg 各 `EXIT=0` ＋ 3 条 wire 单测**真跑通过**），桌面端只能等海马体仓那笔收尾）；⚠️ **2026-11-02 更新：欠因换了一个，欠账本身还在** —— 海马体仓那 3 个语法错**已被那个会话修好**（`hippocampus-storage/src/lance/temporal_dataset.rs` 现在是 `replace('\'', "''")`）⇒ ⇒ 端脑 `cargo check --all-targets` 本轮 **`CARGO_EXIT=0`**（端脑那 14 个「编不过的集成测试文件」本轮清零，详见父仓 ㋵ 条）⇒ ⇒ 但**桌面端 `cargo check` 仍红**：端脑 `BuildOptions` **被并行会话新加了 `control_plane` 字段**（未提交）⇒ ⇒ 桌面端 `src/telencephalon_http.rs:145` 的初始化少这个字段 ⇒ ⇒ **`E0063 missing field control_plane`** ⇒ ⇒ **`CARGO_EXIT=101`**。⚠️ 那个文件是**未跟踪的新文件**（并行会话刚创建）⇒ ⇒ **在飞** ⇒ ⇒ **不碰**（碰了就是覆盖在飞工作）⇒ ⇒ 也**不能**用 `paths` 覆盖绕开（端脑 HEAD 没有 `control_plane`，但那个在飞文件用的 `build_app_state_with` / `build_full_app` 也可能是新 API ⇒ ⇒ 覆盖只会把「一个错」换成「一大片错」）⇒ ⇒ 桌面端 Rust 侧本轮只有**降级证据**：① 桌面端 `video_source.rs` 的三个 DTO 字段名与 camelCase 约定**与端脑那份逐项一致**（唯一差别：时间字段 `String` vs `DateTime<Utc>`，serde 层面同为 ISO8601 文本 ⇒ 方向兼容）② `telencephalon_version` **全仓无外部引用点** ⇒ ⇒ **改名本身的编译风险为零** ⇒ ⇒ 但**编译器仍然没证过**（等并行会话接上 `control_plane`）；**全量 vitest** 本轮未重跑（本轮只动 Rust 壳 ＋ 闸脚本，不碰 TS 源码）。

## STATE STATUS (2026-11-02, 客户端收成一张面 —— 「所有的入口都在大脑」)

- **✅ 用户拍板**：「**坚持嵌入式，所有的入口都在大脑，由大脑负责路由和分发**」⇒ ⇒ 本仓的
  客户端**只有一个**后端地址（大脑那张面）⇒ ⇒ `src/lib/platform.ts` 的 `neuronUrl()`
  （`VITE_NEURON_URL` / `:8085` / `:8083`）**删掉**（留一段历史注释说明它为什么没了）。
- **⚠️⚠️ 订正一个假前提（它还写在三处测试里）**：旧断言说「端脑面上**没有** `/v1/models`，
  本地模型只可能走 neuron 自己的端口」⇒ ⇒ **那是错的** —— 端脑**把 neuron's route table 挂在
  根上**（`telencephalon/src/api/mod.rs` 的 `build_full_app` ⇒ `outer.merge(neuron_router)`）
  ⇒ ⇒ 脑面上**本来就有** `/v1/models`。
  - **运行时实测**（2026-11-02，桌面端 pid 51308 活着）：`GET 60080/v1/models?engine=llm`
    ⇒ **200 / total=13 / available=4**，与 `GET 8085/v1/models?engine=llm` **逐项相同**
    ⇒ ⇒ 同一份 registry ⇒ ⇒ 「绕过去看的是另一份清单」这个担心**不成立**。
- **✅ 改了什么**：
  - `src/lib/modelConfigProbe.ts`：两发探测（`/models/providers` ＋ `/v1/models`）**同一个 base**
    （`telencephalonClient.getBaseUrl()`）⇒ ⇒ 「同一张面」从注释变成**结构**。
  - `src/pages/ModelsPage.tsx` ＋ `src/components/business/LocalEnginePanel/LocalEnginePanel.tsx`：
    14 处 base 全部改成**函数内**的 `const BRAIN_BASE = telencephalonClient.getBaseUrl();`
    ⇒ ⇒ ⚠️ **模块级常量在 import 时就定死** ⇒ ⇒ 用户改了设置里的地址，这两页还在打老地址
    ⇒ ⇒ 「供应商来自新大脑、本地模型来自老机器」—— 同一个页面两张脸。
  - `src/components/AppInitializer.tsx`：那段「两张面，两个 base」的注释**订正**成「一张面」。
- **⚠️⚠️ 顺带修掉一处「我的改法把闸判失效了」**：providers 凭据闸靠「URL 里第一个
  `${标识符}` ⇒ 追它的赋值」判「这一发打的是哪张面」⇒ ⇒ 我第一版写成 `${brainBase()}`（**带括号**）
  ⇒ ⇒ 闸退到第二个插值 `${id}` 上 ⇒ ⇒ 4 处「**判不了**」（= 判不了 ≠ 没问题）⇒ ⇒ **没有改闸**，
  而是**把代码改回仓库既有惯例** ⇒ ⇒ 闸恢复 **绿 8 / 红 0 / 判不了 0**。
- **✅ 闸长到 8 条 ＋ 自检**（`scripts/check-brain-chain.mjs`）：⑦「客户端不许知道 neuron's 地址」
  （代码行里有 `neuronUrl` / `VITE_NEURON_URL` / `:8085` / `:8083` ⇒ 判红；**注释里提到 ⇒ 不判红**）
  ＋ ⑧「本地模型那一半必须从 client 取 base」（且 `platform.ts` 不得再导出 `neuronUrl`）
  ⇒ ⇒ `--self-test` **9 条全绿**（含正控）⇒ ⇒ **反向验证**：真范围种一次残留 ⇒ **恰好 1 红 /
  EXIT=1**；同一 token 挪到注释行 ⇒ **0 红 / EXIT=0**；删掉 ⇒ **0 红**。
- **⚠️⚠️ 顺带量到一个真缺口（本轮没改）**：脑面上的 **`/v1/*` 不过门** ⇒ ⇒ 实测
  `GET 60080/v1/models`（**不带任何钥匙**）→ **200**，而 `GET 60080/models/providers` → **401**
  ⇒ ⇒ neuron's OpenAI 兼容面（含 **`/v1/chat/completions` = 推理面**）在脑的端口上**敞开**
  ⇒ ⇒ 桌面上是 loopback（威胁模型 = 本机进程）⇒ ⇒ 但独立端脑 `--bind 0.0.0.0` 时等于把推理面敞开
  ⇒ ⇒ 那是**端脑仓门型表**的范围 ⇒ ⇒ 本轮没改，登记在此。
- **✅ 验证**：`tsc --noEmit` **EXIT=0**；全量 vitest **140 文件 / 1351 通过 / 0 失败 / 5 跳过**；
  脑链闸 **EXIT=0**（442 文件）；凭据闸 **EXIT=0**；其余 10 道客户端闸全绿。
- **⚠️ 还欠的**：本轮改动**未提交**（共享工作树混有他人在飞的改名 sweep）；**两端真机 UI 未验**
  （这一轮是静态闸 ＋ 单测 ＋ 活机 HTTP 取证）；「本地模型那一族」的其余部分（5 份硬编码供应商表
  ＋ 移动端 SQLite 模型库）还没统一。
