**Updated**: 2026-11-23 (㢝 **「真机那一格的前置全绿，而那一格本身还欠着 —— 而这一刀真正的收获是：**「前置三格全绿」与「那一格取到了」是两件事**（APK 装上 ✔／模型进到 app 私有目录 ✔／**app 域读得到那份目录** ✔ ⇒ ⇒ 而**评估器那一格仍然没跑到**——因为**大脑启动门**把整个 app 罩住了 ⇒ ⇒ ⇒ 而且**那一格取不到的时候，归属要钉在门上**（不是钉在评估器上——它在门**后面**）**」** —— 用户逐字（「继续」）＋ 承 影仓 U+3899 条（那一屏落进产品那一刀），本条记**真机这一格的读数**、**三处真撞**、**仍然欠着的**.)

> 信封：epoch=2026-11-23 | authority=measured | scope=project | source=用户逐字（「继续」）＋ 影仓 U+3899 条 | 改动：移动端（**零代码改动**——本刀是**真机取证** ＋ 台账；产品代码在影仓 U+3899 条那一刀里）｜ **零改动**：端脑／桌面端／父仓闸 | 读数（**真机级·前置三格全绿**）：❶ **APK 装上了**（`lastUpdateTime=2026-11-23 16:07:07`／app 进程在／Flutter VM 在／**Impeller(Vulkan) 渲染后端起来了**）❷ **模型进了 app 的私有目录**（`files/models/qwen2.5-1.5b-mnn/`：`llm.mnn.weight` **820,955,378 字节** ＋ `llm.mnn` ＋ `tokenizer.mtok` ＋ `config.json` ＋ `llm_config.json`，逐条列出）❸ **app 域读得到那份目录**（`run-as` 能列出 `config-bench-*.json` ⇒ ⇒ **权限不是挡路的那一格**）｜ ⚠️ **那一格本身✘**：**评估器一次没跑起来**——整屏停在「**大脑启动中…**」那道门里（门是**兄弟在飞面那一族**，不在本刀里）⇒ ⇒ 且**重启后 WiFi adb 掉线**（设备息屏 ⇒ adbd 挂起 ⇒ ⇒ 端口被拒 10061）⇒ ⇒ **不许说「真机已验证」** | status=active | supersedes=none

① **⚠️ 真机这一格：前置三格全绿，而那一格本身还欠着** —— ❶ **APK 装上了**（三星 SM-F946U：`lastUpdateTime=2026-11-23 16:07:07`／app 进程在／**Flutter VM 起来了**／**Impeller(Vulkan) 渲染后端起来了**）⇒ ⇒ 说明**新编的那个 APK 确实进到了设备上**。❷ **模型进了 app 的私有目录**：`files/models/qwen2.5-1.5b-mnn/`（`llm.mnn.weight` **820,955,378 字节** ＋ `llm.mnn` ＋ `tokenizer.mtok` ＋ `config.json` ＋ `llm_config.json`）⇒ ⇒ **权重那份 821MB 真在设备上**（⇒ ⇒ 下一刀不用再推一次）。❸ **app 域读得到那份目录**（`run-as` 列得出里面的文件）⇒ ⇒ ⇒ **权限不是挡路的那一格**。

② **⚠️ 三处真撞（这一刀自己撞出来的）** —— ❶ **「装上了」与「跑起来了」是两件事**：APK 在、进程在、VM 在、**渲染后端都起来了** ⇒ ⇒ 而整屏**停在「大脑启动中…」那道门里** ⇒ ⇒ ⇒ 通形：**「装上了」「起来了」「用户能用上了」是三格**——**前两格全绿，第三格照样是空的**。❷ **「拷过去了」与「落在预期的位置」是两件事**：`adb push` 到 `/data/local/tmp/mnnmodel` ⇒ ⇒ `run-as cp -r` ⇒ ⇒ **`cp -r` 落的是**源目录名**（`files/models/mnnmodel`）⇒ ⇒ 目标名**对不上**（评估器要的是 `files/models/<模型 id>/`）⇒ ⇒ 得再 `mv` 一次才对 ⇒ ⇒ ⇒ 通形：**验的时候要按**目标路径**验，不是按「我拷了」验**——**「拷过去了」与「落在**它该在**的地方」是两件事**。❸ **读数会被日志缓冲的轮转吃掉**：头一轮抓 app 的日志时，**脑启动那几行一条都不剩**（Vulkan 驱动初始化刷了几万行 ⇒ ⇒ 把 logcat 环形缓冲挤爆了 ⇒ ⇒ 早期那几行**被轮转掉了**）⇒ ⇒ 头一轮 grep 零命中**不是「没有那件事」，是「那件事被冲掉了」**⇒ ⇒ ⇒ 通形：**取证要「**清缓冲 ⇒ ⇒ 触发 ⇒ ⇒ 抓**」三段式**——**抓之前先清**，否则你抓的是上一场的残留（或什么都没有）。

③ **⚠️ 那一格取不到的时候，归属要钉在门上** —— 这一格取不到，**但不是评估器挡的**（评估器在那一屏里，而那一屏在门**后面**）⇒ ⇒ 门是**兄弟在飞面的那一族**（大脑启动门）⇒ ⇒ ⇒ **不代修别人的债**，但**要把位置钉死**——否则下一刀会去查评估器，而评估器**一个字都没错**。

④ **⚠️ 仍然欠着的** —— ❶ **那一格本身**：等设备醒来 ⇒ ⇒ 脑起来 ⇒ ⇒ 点那枚 speed 按钮 ⇒ ⇒ **一个数 ＋ 三个失败**（CPU 那一格**许有数字**；OpenCL／Vulkan 那两格**必须判成失败**（bench 实测那两条 LLM 腿产乱码）＋ QNN 那格**必须判成失败**（权限墙））❷ **WiFi adb 会掉**（息屏 ⇒ adbd 挂起 ⇒ 端口被拒 10061）⇒ ⇒ **那一格需要有人在设备上点亮屏幕**❸ **logcat 抓取要三段式**（清 ⇒ ⇒ 重启 ⇒ ⇒ 抓）⇒ ⇒ 下一刀别再被环形缓冲骗一次 ❹ **本刀未提交**（工作树混着兄弟在飞面 ⇒ ⇒ 逐路径 add，绝不 `git add -A`）。

⑤ **⚠ 圈码：本条占 U+389D（㢝）** —— 官方口径（父仓 `scripts/check-ledger-codepoint-take.mjs --next`：**移动端工作树面水位 U+389B** ⇒ ⇒ 候选自 **U+389C** 起）＋ **全树自扫**（**173 本** AGENTS.md，**码位＋字形双查**，逐字计数用 `split().length-1` ⇒ ⇒ **绝不用正则**——加号是量词会数出假零）⇒ ⇒ 官方候选里 **U+389C 已被父仓那条占了** ⇒ ⇒ **U+389D 在全树码位与字形双零** ⇒ ⇒ 取 **U+389D（手机仓）**（父仓那条取 U+389C）⇒ ⇒ 字形由 `String.fromCodePoint()` 生成，**不手打** ⇒ ⇒ 落笔后复跑 `check-ledger-codepoints.mjs`（dup-codepoint 必须零）与 `check-state-surface.mjs`。⇒ ⇒ 通形：**取号那一遍的读数不作数，只有落笔前那一遍作数**（兄弟落笔的速度就是窗口的长度）。

**Updated**: 2026-11-23 (㢙 **「评估器终于有入口了 —— 而这一刀真正的收获是：**在共享词表面上只落自己那一份**是可以做到的，而**做法不是「等兄弟合并」**（arb 与 gen-l10n 产物都是**共享面** ⇒ ⇒ 直接提交会覆盖他的词条 ⇒ ⇒ 但**按「HEAD ＋ 我那几把」在临时目录里重生成**，就能得到一份**只含我的增量**的产物 ⇒ ⇒ 零污染落链）**；而且**这一格才是「用户能用」与「机制齐了」的分界**（评估器此前**没有入口** ⇒ ⇒ 它在真机上**跑不起来** ⇒ ⇒ 真机那一格根本无从取）**」** —— 用户逐字（「继续」）＋ 承 影仓 U+3896 条（判词那一格）与父仓 U+3895 条（闸那一格），本条记**手机这一面落了什么**、**三处真撞**、**读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-23 | authority=measured | scope=project | source=用户逐字（「继续」）＋ 影仓 U+3896 条 ＋ 父仓 U+3895 条 | 改动：移动端（**新** lib/widgets/brain/model_benchmark_sheet.dart〔评估那一屏：**逐模型 × 逐后端**列出 tok/s，**起不来的那一格用失败色并写出原因**（不许消失），末尾写明「这是速度不是质量」＋ 画像保存路径〕｜ **改** lib/screens/model_management_screen.dart〔AppBar **新**一枚 `Icons.speed` 按钮 ⇒ ⇒ 打开那一屏〕｜ **改** lib/l10n/app_en.arb ＋ app_zh.arb〔**新 6 键**（本机模型评估／开始评估／评估中／本机还没有可评估的模型／本机没有可用的 MNN 运行时／画像已保存到 {path}）〕｜ **改** lib/generated/l10n/〔`app_localizations.dart` ＋ `_en` ＋ `_zh`：**新 6 个取值器**（`modelBenchmarkSaved` 带 `{path}` 那个是**带参**的）〕）｜ **零改动**：端脑／桌面端（这一刀纯界面 ＋ 词表）| 读数：移动端 `flutter analyze`（本刀 3 文件）**零 issue**｜**APK 全量编过**（`flutter build apk --debug` **EXIT=0**／69.0s）｜父仓 `check-i18n-key-completeness` **EXIT=0**｜父仓闸 `check-mnn-bridge-symbols` **EXIT=0（9/9）＋ 自检 9/9**｜`check-ledger-codepoints` **EXIT=0**（三面零违规）｜`check-state-surface` **零违规**（隔离对照：带着本条与切掉本条**逐字相同**）｜⚠️ **真机级仍欠**（设备未授权 ⇒ ⇒ 「那一屏在真机上真的跑出**一个数 ＋ 三个失败**」**一格都没验** ⇒ ⇒ **不许说「真机已验证」**）| status=active | supersedes=none

① **✅ 手机这一面落了什么（评估器终于有入口了）** —— ❶ **那一屏**（`model_benchmark_sheet.dart`，**新**）：跑**本机已有的**模型 × **四个后端**，逐格给出 tok/s；**起不来的那一格用失败色并写出原因**（QNN 那格会写「权限墙」，OpenCL/Vulkan 那两格会写「输出退化」）⇒ ⇒ **不许从表里消失**；末尾写明「**这是速度与体积，不是质量排名**」。❷ **入口**（模型管理页 AppBar **新**一枚 `Icons.speed`）⇒ ⇒ 评估器从「机制」变成「**用户点得到**」。❸ **词表与产物**：六把键 ＋ 三个生成文件里的六个取值器（`modelBenchmarkSaved` 是**带参**的那个）。

② **⚠️ 三处真撞（这一刀自己撞出来的）** —— ❶ **在共享面上只落自己那一份，是可以做到的，而做法不是「等兄弟合并」**：arb 与 gen-l10n 产物都是**共享面**（兄弟那一族在飞面已经改了 **175 把键**、删了 **20 把**）⇒ ⇒ 直接 `git add` 会把他 175 把词条**一起提交** ⇒ ⇒ ⇒ 做法＝**在仓外临时目录里**放一份「**HEAD ＋ 我那六把**」的 arb ⇒ ⇒ 用**同一个** `l10n.yaml` 跑 `flutter gen-l10n` ⇒ ⇒ 产物 = 「HEAD 的生成物 ＋ 我那六个取值器」⇒ ⇒ **逐条比对确认只差我那六个**（比对脚本：临时产物 vs HEAD＝**只多我那 6 个取值器，零条 HEAD 侧缺失**）⇒ ⇒ ⇒ 通形：**「生成物不许手改」与「共享面不能整份提交」不冲突**——**在仓外重生成一份只含自己增量的产物**，再按路径落库。❷ **「机制齐了」与「用户能用」之间隔着一个入口**：评估器此前**没有入口** ⇒ ⇒ 它在真机上**根本跑不起来** ⇒ ⇒ 「真机那一格」**无从取** ⇒ ⇒ ⇒ 通形：**一个能力「能不能验」先看它**有没有入口**——没有入口的判据是空转**。❸ **共享面上的「等兄弟合并」是个陷阱**：等下去，这一格就一直欠着 ⇒ ⇒ 而欠着的每一格都会**顺延**（画像回传、真机取证、推荐面全排在它后面）⇒ ⇒ ⇒ 通形：**共享面要拆，不要等**——**拆得出来就拆，拆不出来才等**。

③ **⚠️ 读数与权威等级** —— **编译级✔**（移动端 `flutter build apk --debug` **EXIT=0**／69.0s ⇒ ⇒ 那一屏真编译过去了｜`flutter analyze`（本刀 3 文件）**零 issue**）｜**闸级✔**（父仓 `check-i18n-key-completeness` **EXIT=0**｜`check-mnn-bridge-symbols` **EXIT=0／9 条全绿** ＋ **自检 9/9**｜`check-ledger-codepoints` **EXIT=0**（三面零违规）｜`check-state-surface` **零违规**——**隔离对照**：把我这条按**精确字节**剥离后重跑 ⇒ ⇒ **逐字相同** ⇒ ⇒ **零条指向本刀**）｜**产物级✔**（临时生成的三个 l10n 产物与 HEAD 逐条比对 ⇒ ⇒ **只多我那六个取值器** ⇒ ⇒ 零条兄弟的词条被带进来）｜⚠️ **真机级✘**（设备未授权 ⇒ ⇒ 「那一屏在真机上真的跑出**一个数 ＋ 三个失败**」**一格都没验**）⇒ ⇒ **不许说「真机已验证」**。

④ **⚠️ 仍然欠着的** —— ❶ **真机那一格**（装新 APK ⇒ ⇒ 放一份 MNN 格式模型 ⇒ ⇒ 点那枚 speed 按钮 ⇒ ⇒ **一个数 ＋ 三个失败**——那才是这一刀真正要验的东西）❷ **模型语料**（`{appSupportDir}/models` 里**有没有** MNN 格式的模型，本刀**没量**；**没有** ⇒ ⇒ 那一屏会显示「本机还没有可评估的模型」⇒ ⇒ **空态是对的，不是坏了**）❸ **画像回传端脑**（现在只落在 `{appSupportDir}/bench-profiles/`，**没有**回传 ⇒ ⇒ 「跨设备推荐」要靠人把文件拷出来）❹ **推荐那一屏还没有**（推荐器在父仓 `scripts/recommend-model.mjs` ⇒ ⇒ **命令行**才有报告 ⇒ ⇒ **界面上还没有那一面**）❺ **宿主 APK 里的 GPU 腿**（那四个高通库还没打包；而 neuron's 视觉腿是 **ORT** ⇒ ⇒ **今天没有消费方**⇒ ⇒ 不许为它打包）❻ **QNN delegate 未测**（唯一还没排除的 NPU 通路）❼ **LX04 那一格作废**（它**是小爱音响**，跑不了这个 App）❽ **本仓未提交**（工作树混着兄弟在飞面 ⇒ ⇒ 逐路径 add，绝不 `git add -A`；⚠️ 本刀的 arb 与生成物是**按路径精确落库**的 ⇒ ⇒ 兄弟那 175 把词条**原样留在工作树**）。

⑤ **⚠ 圈码：本条占 U+3899（㢙）** —— 官方口径（父仓 `scripts/check-ledger-codepoint-take.mjs --next`：**移动端工作树面水位 U+3898** ⇒ ⇒ 候选自 **U+3899** 起）＋ **全树自扫**（**173 本** AGENTS.md，**码位＋字形双查**，逐字计数用 `split().length-1` ⇒ ⇒ **绝不用正则**——加号是量词会数出假零）⇒ ⇒ 官方候选里 **U+3893～U+3898 已被兄弟占了**（字形 1～3 处）⇒ ⇒ **U+3899…U+389D 在全树码位与字形双零** ⇒ ⇒ 取 **U+3899（手机仓）** ⇒ ⇒ 字形由 `String.fromCodePoint()` 生成，**不手打** ⇒ ⇒ 落笔后复跑 `check-ledger-codepoints.mjs`（dup-codepoint 必须零）与 `check-state-surface.mjs`（**零违规**）⇒ ⇒ ⇒ 通形：**取号那一遍的读数不作数，只有落笔前那一遍作数**（兄弟落笔的速度就是窗口的长度）。

**Updated**: 2026-11-23 (㢖 **「评估器最后那一格改成问文本了 —— 而这一刀真正的收获是：**一个「看起来有数字」的失败，比一个明显的失败更坏**（乱码照样折得出 token 数 ⇒ ⇒ 报出来的是**像模像样的速度** ⇒ ⇒ 用户照着它换模型 ⇒ ⇒ 换了个更差的）**；而且判据**不必等真机**（判词是**纯 Dart** ⇒ ⇒ 十条判据在开发机上就绿）**」** —— 用户逐字（「继续」）＋ 承 父仓 U+3895 条（父仓那一半：闸从 8 条长到 9 条），本条记**手机这一面落了什么**、**三处真撞**、**读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-23 | authority=measured | scope=project | source=用户逐字（「继续」）＋ 父仓 U+3895 条 | 改动：移动端（**新** lib/services/mnn/mnn_output.dart〔**判词那一份**：**纯 Dart**（无 Flutter、无插件）⇒ ⇒ **不用设备**就能判「这一轮到底有没有真的回答」；**三道门**：❶ 没出字 ❷ **太短**（token 数是从字符数折的 ⇒ ⇒ 短于 8 个字符**折不出有意义的数**）❸ **退化**（一个字符占了过半输出 ⇒ ⇒ bench 实测的「全 F」就死在这道）〕｜ **改** lib/services/mnn/mnn_runtime.dart〔`runOne` 改成**先问判词**：不通过 ⇒ 记成一次**失败**（**带上判词**）而不是折成速度 ⇒ ⇒ 于是「后端起不来」与「后端答得不对」在画像里**长得不一样**〕｜ **新** test/unit/mnn_output_judge_test.dart〔**10 条**〕）｜ **零改动**：原生／端脑／桌面端（这一刀纯 Dart ＋ 纯逻辑）| 读数：新判据 **10 过 / 0 红**｜`flutter analyze`（本刀 3 文件）**零 issue**｜**APK 全量编过**（`flutter build apk --debug` **EXIT=0**／69.0s）｜父仓闸 **EXIT=0（9/9 绿）＋ 自检 9/9**｜⚠️ **真机级仍欠**（设备未授权 ⇒ ⇒ **不许说「真机已验证」**）| status=active | supersedes=none

① **✅ 手机这一面落了什么（三处）** —— ❶ **判词那一份**（`lib/services/mnn/mnn_output.dart`，**新**）：**纯 Dart**（连 Flutter 都不 import）⇒ ⇒ **不用设备就能判**「这一轮到底有没有真的回答」⇒ ⇒ 那三条判据可以进 CI 天天跑 ⇒ ⇒ 而**评估器**（`mnn_runtime.dart`）改成**先问判词**：不通过 ⇒ ⇒ 记成一次**失败**（**带上判词原文**）⇒ ⇒ **不折速度**。❷ **三道门各有各的量纲**（不是拍脑袋）：「没出字」⇒ ⇒ 引擎什么都没说；「太短」⇒ ⇒ **token 数是从字符数折的**（chars/4）⇒ ⇒ 短于 8 个字符**折不出有意义的数**⇒ ⇒ 短答案本身也是「没真跑」的征兆；「退化」⇒ ⇒ **一个字符占了过半输出**⇒ ⇒ bench 真机实测的那种乱码（**全 F**）**恰好死在这道**⇒ ⇒ 而真人说话的最常见字符占比**远低于一半**。❸ **失败那一条把原因带出来**：画像里每一格 `ok=false` 都带一句**判词**（"generation looks degenerate (one character is 100% of the output)"）⇒ ⇒ 用户看得见**这一轮为什么被判失败**⇒ ⇒ 而不是一个空格子。

② **⚠️ 三处真撞（这一刀自己撞出来的）** —— ❶ **「有输出」与「有答案」是两条判据**：MNN 的 OpenCL／Vulkan 那两条 LLM 腿在两台真机上实测过——**OpenCL 全 F 乱码、Vulkan 静默挂**⇒ ⇒ 乱码**照样有字符** ⇒ ⇒ 照样折得出 token 数 ⇒ ⇒ 照样能报出一个**像模像样的速度** ⇒ ⇒ ⇒ 通形：**「有输出」与「有答案」不是一回事**——**判据要问内容，不能只看「有没有」**；而**空文本与乱码是同一族的两张脸**（一张是「没说」，一张是「说胡话」）。❷ **一个「看起来有数字」的失败，比一个明显的失败更坏**：明显失败（`ok=false`）用户会避开；**乱码折出来的速度是真的数字**（27.9 tok/s 这种）⇒ ⇒ 用户会**照着它换模型** ⇒ ⇒ 换一个更差的 ⇒ ⇒ ⇒ 通形：**假数字比假失败更贵**——**假失败挡住一次选择，假数字引导一次选择**。❸ **判据不必等真机**：判词做成**纯 Dart**（无 Flutter、无插件）⇒ ⇒ 十条判据在**开发机上**就绿 ⇒ ⇒ ⇒ 通形：**判据跑在开发机上，才可能在 CI 上天天跑**——**真机上的那一格是「它跑起来是什么样」，判据那一格是「它该怎么判」**，两格要分开。

③ **⚠️ 读数与权威等级** —— **判据级✔**（新判据 **10 过 / 0 红**：真答案放行 3（英文／中文／数字型）＋ 假答案判失败 7（空／null／全空白／太短／**全 F 乱码**／重复一个字／失败时没有文本可量）⇒ ⇒ **不用设备**）｜**编译级✔**（`flutter analyze`（本刀 3 文件）**零 issue**｜`flutter build apk --debug` **EXIT=0**／69.0s）｜**闸级✔**（父仓 `check-mnn-bridge-symbols` **EXIT=0／9 条全绿** ＋ **自检 9/9**——**新 M9** 守的就是「判词真的被用上了」那根接线）｜⚠️ **真机级✘**（设备未授权 ⇒ ⇒ 「真机上 OpenCL／Vulkan 那两格**判成失败**、CPU 那格**许有数字**」**一格都没验**）⇒ ⇒ **不许说「真机已验证」**。

④ **⚠️ 仍然欠着的** —— ❶ **真机那一格**（装新 APK ⇒ ⇒ 放一份 MNN 格式模型 ⇒ ⇒ 跑评估器 ⇒ ⇒ **一个数 ＋ 三个失败**——那才是这一刀要验的东西，而不是「四个数」）❷ **UI 那一格**（评估结果那张 sheet ＋ 模型管理页入口 ＋ 六把文案键 ＋ gen-l10n 产物**留在工作树未提交**——arb 与 gen-l10n 是**共享面**（兄弟也在改词表）⇒ ⇒ 随词表合并一起落）❸ **画像回传端脑**（现在只落在 `{appSupportDir}/bench-profiles/`）❹ **模型语料**（`{appSupportDir}/models` 里**有没有** MNN 格式的模型，本刀**没量**）❺ **宿主 APK 里的 GPU 腿**（那四个高通库还没打进宿主；而 neuron's 视觉腿是 **ORT** ⇒ ⇒ **今天没有消费方**⇒ ⇒ 不许为它打包）❻ **QNN delegate 未测**（唯一还没排除的 NPU 通路）❼ **本仓未提交**（工作树混着兄弟在飞面 ⇒ ⇒ 逐路径 add，绝不 `git add -A`）。

⑤ **⚠ 圈码：本条占 U+3896（㢖）** —— 官方口径（父仓 `scripts/check-ledger-codepoint-take.mjs --next`：**移动端工作树面水位 U+3894** ⇒ ⇒ 候选自 **U+3895** 起）＋ **全树自扫**（**173 本** AGENTS.md，**码位＋字形双查**，逐字计数用 `split().length-1` ⇒ ⇒ **绝不用正则**——加号是量词会数出假零）⇒ ⇒ 官方候选 **U+3893／U+3894 已被兄弟占了**（字形 2 处）⇒ ⇒ **U+3895…U+389E 在全树码位与字形双零** ⇒ ⇒ 取 **U+3896（手机仓）**，父仓那条取 **U+3895**（两枚**互不相同**）⇒ ⇒ 字形由 `String.fromCodePoint()` 生成，**不手打** ⇒ ⇒ 落笔后复跑 `check-ledger-codepoints.mjs`（dup-codepoint 必须零）与 `check-state-surface.mjs`。⇒ ⇒ 通形：**取号那一遍的读数不作数，只有落笔前那一遍作数**（兄弟落笔的速度就是窗口的长度）。

**Updated**: 2026-11-23 (㢁 **「手机上那十几秒终于只剩一件事：**等大脑** —— 而这一刀真正的收获：**「盖住」不够，得「换掉」**（遮罩之下页面照样被构建 ⇒ ⇒ 请求照样发出去 ⇒ ⇒ 只是看不见而已）」** —— 用户逐字（「大脑启动的loading应该覆盖每一个页面在担保启动前所有页面的接口请求都会报错用户体验很差 为应用增加一个加载过程直到大脑启动」），本条记**这一刀落了什么**、**两处真撞**、**读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-23 | authority=measured | scope=project | source=用户逐字（「大脑启动的loading应该覆盖每一个页面在担保启动前所有页面的接口请求都会报错用户体验很差 为应用增加一个加载过程直到大脑启动」） | 改动：**新** lib/widgets/brain/brain_startup_gate.dart〔`BrainStartupGate`（三态）＋ 纯函数 `brainStartupPhaseOf` ＋ `brainStartupGateStateProvider`（**可覆写的缝** ⇒ ⇒ 判据不必把真 provider 拉起来）〕｜ **改** lib/main.dart〔`MaterialApp.router.builder` 里把 child **换掉** ⇒ ⇒ 页面没被构建 ⇒ ⇒ 请求压根没发出去〕｜ **改** lib/services/encephalon/encephalon_mobile_provider.dart〔`EncephalonMobileState` ＋ `stoppedByUser`（构造器／`copyWith`／`stop()`／`start()`／读持久偏好那处）〕｜ **改** lib/l10n/app_zh.arb ＋ app_en.arb〔**新** 9 键：starting／stopping／failed／unknownError／stopped／stoppedHint／hint／retry／start〕｜ **改** lib/generated/l10n/〔`flutter gen-l10n` **EXIT=0**〕｜ **新** test/widget/brain_startup_gate_test.dart〔**7 条**〕 | 读数：**判据级✔**（新判据 **7 过 / 0 红**）｜**编译级✔**（`flutter analyze`（本刀 4 文件）**零 issue**）｜**移动端全量级**（`flutter test` **1299 过 / 15 跳 / 2 红**——2 红**全在存量**，见❸）｜**真机级✔**（三星 SM-F946U 冷启动：t=1s **整屏只有大脑启动中那一屏**、**页面一个都没渲染** ⇒ ⇒ 12:12:15.716 `.so loaded successfully` → 12:12:45.804 `started on port 35877` ⇒ ⇒ **隔 30 秒** ⇒ ⇒ 门放行后**真对话页**才渲染出来；脑面 35877 经 `adb forward` 探活回 **401**（门在、要钥匙 ⇒ ⇒ 脑面活着）） | status=active | supersedes=none

① **✅ 这一刀落了什么** —— ❶ **门挂在 App 根部**（`main.dart` 的 `MaterialApp.router.builder`）⇒ ⇒ **每一个页面**都被罩住（不是只罩对话页）。❷ **三态画全**：**启动中**（转圈 ＋ 「第一次启动要十几秒 —— 这期间页面不请求大脑」）／**起不来**（**原话说出来** ＋ 「重试」）／**用户喊停过**（「大脑已停止」 ＋ 「启动大脑」）。❸ **就绪才放行**：门在就绪之前**根本不把 child 放进 widget 树**⇒ ⇒ 页面**没被构建**⇒ ⇒ 那些接口请求**压根没发出去**。

② **⚠️ 两处真撞（这一刀自己撞出来的）** —— ❶ **「盖住」与「换掉」是两件事**：用遮罩盖住 ⇒ ⇒ 页面**照样被构建** ⇒ ⇒ `initState` 照样跑 ⇒ ⇒ 请求**照样发出去** ⇒ ⇒ 失败只是被藏起来 ⇒ ⇒ ⇒ 所以门是**换掉** child，不是盖一层。❷ **「还没开始启动」与「用户喊停过」都是 `stopped`**：分不清 ⇒ ⇒ 两种都转圈 ⇒ ⇒ 用户喊停之后整个 App 卡在「启动中」⇒ ⇒ **界面在骗人** ⇒ ⇒ ⇒ `stoppedByUser` 进**状态面**（`stop()` 记下、`start()` 清掉、构造器从持久偏好同步）⇒ ⇒ 门才分得出「该转圈」与「该说实话」。

③ **⚠️ 读数与权威等级** —— **判据级✔**（**7 过 / 0 红**：❶ 启动中 ⇒ **页面根本没被构建**（探针计数 0 ⇒ ⇒ 承重那一格）❷ 就绪 ⇒ 放行 ❸ 起不来 ⇒ 原话 ＋ 重试 ❹ 用户喊停 ⇒ **不是转圈** ❺ 点「启动大脑」⇒ 真的调了那个动作 ❻❼ 两条纯函数（四态映射 ＋ 两种 stopped 必须分开））｜**编译级✔**（`flutter analyze` 本刀 4 文件**零 issue**）｜**移动端全量级**（**1299 过 / 15 跳 / 2 红**）｜**真机级✔**（设备 SM-F946U：❶ 冷启动 t=1s **整屏只有大脑启动中那一屏**、**页面一个都没渲染** ⇒ ⇒ 这是判据里那条**构建次数=0**的真机对照 ❷ 12:12:45 脑起来 ⇒ ⇒ 门放行 ⇒ ⇒ **真对话页**（对话／任务／记忆／能力）渲染出来 ❸ 脑面探活 **401** ⇒ ⇒ 脑面活着 ❹ APK 字节**先钉死**：本地 debug APK 与设备 `base.apk` sha256 **逐字相同**（`7DD59E14…BEB886`）＋ 旧实例已 force-stop ⇒ ⇒ 跑的是新字节）。

④ **⚠️ 那 2 红的归属** —— ❶ `memory_center_screen_test`（第三格标签「本体图谱」→「本体记忆」，兄弟在飞面的改名 ⇒ ⇒ 旧判据钉的字面量过期）＋ ❷ 既有 `mobile_conversation_contract_test` ⇒ ⇒ **两条全在存量**。❸ **对照**：本刀之前的全量基线是 **3 红**（多一条同族的空态文案）⇒ ⇒ 本刀之后 **2 红** ⇒ ⇒ 兄弟修好了一条 ⇒ ⇒ **本刀零新增**。❹ 本刀改的那几个文件（`main.dart`／provider／新门／新判据）**零条**指向这两条红 ⇒ ⇒ 门只挂在 `ShadowApp` 上，而这两条判据**都不构建 `ShadowApp`**（全仓**零**个测试构建它 ⇒ ⇒ 已核）。

⑤ **⚠️ 仍然欠着的** —— ❶ **真机级还欠的那一格**（**桌面端那道门没在真机上真跑过** ⇒ ⇒ 要真起一次桌面端，看首探落空时是不是真的在重试而不是报错；移动端这边**已取证**：SM-F946U 冷启动整屏只有启动中那一屏 ⇒ ⇒ 页面一个都没渲染 ⇒ ⇒ 脑起才放行）❷ **端脑面**（`agentPort`）还没单独分态（大脑起来了但端脑面没起来 ⇒ ⇒ 门会放行 ⇒ ⇒ 页面仍会报错）❸ **对话页那条窄横幅**（2026-11-20 那一刀）**留着**（大脑重启时它仍然有用）⇒ ⇒ 两处不冲突 ❹ **本刀已提交**（父仓 `dcfa9f22`）。

⑥ **⚠ 圈码：本条占 U+3881（㢁）** —— 官方口径（父仓 `scripts/check-ledger-codepoint-take.mjs --next`）＋ **全树自扫**（**165 本** AGENTS.md，**码位＋字形双查**，逐字计数用 `split().length-1` ⇒ ⇒ **绝不用正则**）⇒ ⇒ **U+3881 全树双零** ⇒ ⇒ 字形由 `String.fromCodePoint(0x3881)` 生成，**不手打** ⇒ ⇒ 落笔后复跑 `check-ledger-codepoints.mjs`（dup-codepoint 必须零）与 `check-state-surface.mjs` ⇒ ⇒ 通形：**取号那一遍的读数不作数，只有落笔前那一遍作数**。


**Updated**: 2026-11-23 (㡸 **「资料库里的视频终于点得开了 —— 而这一刀真正的收获：**播放入口必须长在文件那一条上**（不是长在聊天里、也不是长在一个单独的预览页 ⇒ ⇒ 用户在文件库里看到视频 ⇒ ⇒ 那一行**就地**能点）」** —— 用户逐字（「聊天记录和文件库中无法播放视频」），本条记**这一刀落了什么**、**两处真撞**、**读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-23 | authority=measured | scope=project | source=用户逐字（「聊天记录和文件库中无法播放视频」） | 改动：lib/screens/library_screen.dart〔`_videoTile` **新**一个播放按钮（`Icons.play_circle_outline`，tooltip `l10n.libraryPlayVideo`）⇒ ⇒ 走**既有** `openVideoPreview(context, VideoPreviewSource(artifactId: doc.id))`；**加** `import '../widgets/chat/media_preview.dart';`；**下载到本机那个按钮留着**（不是唯一出路）〕｜ lib/l10n/app_zh.arb〔**新** `libraryPlayVideo`＝「播放视频」〕｜ lib/l10n/app_en.arb〔**新** `libraryPlayVideo`＝「Play video」〕｜ lib/generated/l10n/〔`flutter gen-l10n` 重生成 ⇒ ⇒ **EXIT=0**〕｜ **新** test/widget/library_screen_video_test.dart〔**5 条**〕 | 读数：**判据级✔**（新判据 **5 过 / 0 红**）｜**编译级✔**（`flutter analyze`（本刀 3 文件）**零 issue**）｜**移动端全量级**（`flutter test` **1291 过 / 15 跳 / 3 红**——那 3 红**全在存量**，见❸）｜**真机级✔**（三星 SM-F946U：ffmpeg 造的 fixture MP4（h264 480×360 ＋ aac，4s，116,800 bytes）经文档面入库 ⇒ ⇒ 资料库条目上**播放入口真机在场** ⇒ ⇒ 点它 ⇒ ⇒ **全屏播放页**打开 ⇒ ⇒ 画面**真解码**（00:01/00:04 → 00:04/00:04，两帧**内容不同**）⇒ ⇒ 系统音频栈 `player piid:1167 event:started`（`usage=USAGE_MEDIA content=CONTENT_TYPE_MOVIE`，uid 10429 ＝ com.ibloc.shadow）⇒ ⇒ **声音真的响了**） | status=active | supersedes=none

① **✅ 这一刀落了什么** —— ❶ **资料库的视频条目现在有「播放」入口**（`Icons.play_circle_outline`）⇒ ⇒ 点下去**真的**推一个全屏播放页（`VideoPreviewPage`）⇒ ⇒ 走的是**既有** `openVideoPreview` 通道 ⇒ ⇒ 那条通道里**已经有**「按 artifactId 去文档面取回字节再播」的能力 ⇒ ⇒ **不另写第二套播放器**。❷ **「下载到本机」留着**（用户要拿别的播放器打开）⇒ ⇒ 两个入口**并存**，不是二选一。❸ **键是新加的一个**（`libraryPlayVideo`）⇒ ⇒ 不重写 arb 既有条目（**共享面** ⇒ ⇒ 兄弟在改词表 ⇒ ⇒ 只能定点加）。

② **⚠️ 三处真撞（前两处这一刀自己撞出来的；第三处是**真机取证**撞出来的）** —— ❶ **「有文件」与「能看」是两件事**：资料库页此前把视频做成**只有下载**的条目 ⇒ ⇒ 用户看到视频**点不开** ⇒ ⇒ 「文件库里无法播放视频」的**移动端那一半**就在这里 ⇒ ⇒ ⇒ 通形：**界面上没有的功能＝没有那件事**（与记忆删除那一刀同一个病）。❷ **归档优先于直链**：资料库里那份字节**永远在**（归档过）⇒ ⇒ 直链**有时效** ⇒ ⇒ 所以走 `artifactId` 而不是链接 ⇒ ⇒ 两端**同一口径**。❸ **造数据要落在 App 真正用的那个租户**：真机取证时我先把 fixture 传进 `default` 桶 ⇒ ⇒ 文档面复查**确实有 1 条** ⇒ ⇒ 而 App 的资料库**空空如也** ⇒ ⇒ 差点被读成**功能坏了** ⇒ ⇒ 真相是**这台设备有账号** ⇒ ⇒ App 的租户是那个账号的人格（`persona-…`）⇒ ⇒ 与**读 default 写 persona**那个分叉同一族 ⇒ ⇒ ⇒ 通形：**取证造的数据落错桶 ⇒ ⇒ 界面「空的」会被误读成「功能坏了」⇒ ⇒ 落桶前先问「App 用的是哪个租户」**（`GET /shadow/v1/identity` 报出 `persona` 那一族）。

③ **⚠️ 读数与权威等级** —— **判据级✔**（**5 过 / 0 红**：❶ 播放入口在场 ＋ 「下载」仍在 ❷ 点它**真的**打开 `VideoPreviewPage` ❸ 走**归档那一份**（按 artifactId 去文档面取字节，URL 形状也被钉住）❹ **负控**：图片条目**不给**播放入口 ❺ **取不回 ⇒ 原话说出来**（不留一个永远黑着的框假装在播））｜**编译级✔**（`flutter analyze` 本刀 3 文件**零 issue**）｜**移动端全量级**（**1291 过 / 15 跳 / 3 红**）｜**真机级✔**（设备 SM-F946U：❶ 资料库条目上**播放入口在场**（圆形播放按钮，夹在下载与删除之间）❷ 点它 ⇒ ⇒ 播放页**真的**打开 ❸ 画面**真解码**（两帧内容不同 ⇒ ⇒ 不是一张海报）❹ 系统音频栈 `event:started` ⇒ ⇒ **整条链**走通：文档面取回 ⇒ 本地字节 ⇒ 播放器）。

④ **⚠️ 那 3 红的归属（隔离对照，不是自证）** —— ❶ **不靠「看着不像我干的」**：那 3 红＝`memory_center_screen_test`（第三格标签）与 `memory_center_test`（空态文案）＋ 既有 `mobile_conversation_contract_test` ⇒ ⇒ 前两条指向**兄弟在飞面的第三格改名**（「本体图谱」→「本体记忆」，`memory_center_screen.dart` 现在用的是 `l10n.memoryTabOntology` ⇒ ⇒ 旧判据钉的字面量过期）⇒ ⇒ 与本刀零交集。❷ **隔离对照**：把本刀的播放按钮**撤回**（并 sha256 自证）⇒ ⇒ 复跑同两条判据 ⇒ ⇒ **照样红在同一行** ⇒ ⇒ 归因不在本刀。❸ **l10n 那一格也对照过**：撤掉本刀那一个键再 `gen-l10n` ⇒ ⇒ 生成物差异**只有** `libraryPlayVideo` 三个 getter ⇒ ⇒ 本刀的 `gen-l10n` 对存量**零影响** ⇒ ⇒ 还原后 sha256 **逐字一致**。

⑤ **⚠️ 仍然欠着的** —— ❶ **真机级还欠的那一格**（**桌面端没在真机上真跑过播放** ⇒ ⇒ 要真起一次 `generate_video`，看那块卡真的亮起来、真的能拖进度；移动端这边**已取证**：SM-F946U 上资料库点播放 ⇒ ⇒ 画面真解码 ＋ 音频栈 `event:started`）❷ **端脑会话轮次没有附件字段** ⇒ ⇒ **用户自己发的视频不进历史** ⇒ ⇒ 重开会话后那条用户消息复原不了（服务端协议层的更大一刀，本刀**不碰**）❸ **移动端聊天历史里的工具视频能恢复**（`restoredToolCallFromTurnText` 重建 `video.artifactId`）⇒ ⇒ 那一格**本刀不动**（动了就是无谓改动 ＋ 词表共享面）❹ **设备上留着两条 fixture 视频**（`default` 桶一条 ＋ `persona` 桶一条 ⇒ ⇒ 前者在 App 里**看不见**）⇒ ⇒ **用户已拍板：删**（2026-11-23）⇒ ⇒ 两条都删成功（`deleted:true`／`bytes_deleted:true`）⇒ ⇒ 复核：端脑两个桶的文档列表都回到 0 条，设备 App 数据目录下零个 `.mp4` 残留 ❺ **本刀已提交**（父仓 `dcfa9f22`）。

⑥ **⚠ 圈码：本条占 U+3878（㡸）** —— 官方口径（父仓 `scripts/check-ledger-codepoint-take.mjs --next`）＋ **全树自扫**（**169 本** AGENTS.md，**码位＋字形双查**，逐字计数用 `split().length-1` ⇒ ⇒ **绝不用正则**）⇒ ⇒ **U+3878 全树双零** ⇒ ⇒ 字形由 `String.fromCodePoint(0x3878)` 生成，**不手打** ⇒ ⇒ 落笔后复跑 `check-ledger-codepoints.mjs`（dup-codepoint 必须零）与 `check-state-surface.mjs` ⇒ ⇒ 通形：**取号那一遍的读数不作数，只有落笔前那一遍作数**。


**Updated**: 2026-11-23 (㡭 **「那根线接上了 —— 而这一刀真正的收获是：**「接上了」不等于「接对了」**（那条通道的断点**不是一处，是四处**：handler 没装／Kotlin 类不存在／**原生库压根没加载**／**桥去 dlsym 的那个 C API 在随包 `.so` 里压根不存在** ⇒ ⇒ 而最后那一处**最凶**：它不报错，它**给你一个像模像样的速度**）**」** —— 用户逐字（「benchhelper不能融合到shadow里面吗顺便还可以帮用户评估已经下载的最优模型 我们可以给出每个设备的最优模型并给出用户推荐」）＋ 承 父仓 U+386C 条（融合刀在父仓那一半），本条记**取证（四处断点）**、**修法**、**读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-23 | authority=measured | scope=project | source=用户逐字（「benchhelper不能融合到shadow里面吗顺便还可以帮用户评估已经下载的最优模型 我们可以给出每个设备的最优模型并给出用户推荐」）＋ 父仓 U+386C 条 | 改动：移动端（**改** android/app/src/main/cpp/mnn_bridge.cpp〔**重写**：改绑**随包 `.so` 真的导出**的那五个 C++ 符号（真解析 `.dynsym` 抄下来的变形名）＋ **缺符号 ⇒ 失败**（不再是 stub）＋ 没出字 ⇒ 返回 null ＋ 后端/线程/tmp 目录走 `Llm::set_config`〕｜ **改** android/app/src/main/kotlin/com/ibloc/shadow/mnn/PrefrontalMNN.kt〔**新签名**（config 路径 ＋ 后端**名** ＋ 线程 ＋ tmp 目录／`loadModel` 不再收路径／`generate` 收 token 预算）〕｜ **改** android/app/src/main/kotlin/com/ibloc/shadow/mnn/MnnBridge.kt〔**显式 `System.loadLibrary("mnnbridge")`**（原来**没人加载过**）＋ 加载不了就报 `mnn_native_unavailable`〕｜ **改** lib/services/mnn/mnn_runtime.dart〔**不再复制 config**（MNN 按 **config 所在目录**解析权重）＋ 后端用**名字**＋ **每次唯一的 tmp 目录**＋ **没出字 ⇒ 记失败**＋ `generated_chars` 落进画像〕）｜ **零改动**：端脑／桌面端／父仓闸（本刀在手机仓内的四个文件 ＋ 父仓那道新闸） | 读数：`flutter analyze`（本刀 4 文件）**零 issue**｜NDK aarch64 编译 `mnn_bridge.cpp` **EXIT=0**｜**APK 全量编过**（`flutter build apk --debug` **EXIT=0**／69.9s）｜父仓新闸 **EXIT=0（8/8 绿）＋ 自检 8/8**｜**五个变形名逐个对过随包 `.so`**（**5/5 IN-SO**）｜⚠️ **真机级仍欠**（设备未授权 ⇒ ⇒ 「评估器在真机上给四个后端报出**四个不同的数**」**一格都没验** ⇒ ⇒ **不许说「真机已验证」**）| status=active | supersedes=none

① **⚠️ 取证：那条通道的断点是四处，不是一处** —— ❶ **handler 从来没装过**：`MainActivity` 里有 `CHANNEL = "com.ibloc.shadow/mnn"` 这个常量，但**没有一行 `setMethodCallHandler`** ⇒ ⇒ Dart 侧调过去是 `MissingPluginException`。❷ **JNI 名指向的 Kotlin 类不存在**：`mnn_bridge.cpp` 注册的是 `Java_com_ibloc_shadow_mnn_PrefrontalMNN_00024Companion_*`，而 `PrefrontalMNN.kt` **压根没有这个类** ⇒ ⇒ 符号在、类不在。❸ **原生库压根没人加载**：全仓只有 `EncephalonRuntime.kt` 调 `System.loadLibrary`（加载它自己的库）⇒ ⇒ `libmnnbridge.so` **从来没有被 load 过** ⇒ ⇒ 每个原生调用都会 `UnsatisfiedLinkError` ⇒ ⇒ 而外面看不见（异常在通道边界上被吃掉）。❹ **桥 dlsym 的五个名字在随包那个 `.so` 里不存在** ⇒ ⇒ **真解析 `.so` 的 `.dynsym`**：**65 个 FUNC 导出，逐个都是变形的 `MNN::Transformer::Llm::*`**（`createLLM`／`load`／`set_config`／`response`／`~Llm`）⇒ ⇒ **零个** `MNN_LLM_*` ⇒ ⇒ 那五个 `dlsym` 全返回 null ⇒ ⇒ 桥落进「stub 模式」⇒ ⇒ **`initialize` 仍然返回 TRUE、`generate` 仍然返回一句编出来的字符串** ⇒ ⇒ **评估器会给每一个后端报一个像模像样的速度**（**失败长得像成功**的教科书案例）。⇒ ⇒ 通形：**「接上了」不等于「接对了」**——**通道通**、**符号在**、**库加载了**、**符号名对得上**，是**四件事**。

② **⚠️ 另外两处会让「真数字」也变假的坑（都在源码里钉住）** —— ❶ **config 不能复制**：MNN 用 `base_dir_ + config_["llm_model"]` 解析权重与 tokenizer，而 `base_dir_` 是 **config 文件所在目录**（`llmconfig.hpp`）⇒ ⇒ 复制到 cache 目录 ⇒ ⇒ **权重不在那儿** ⇒ ⇒ 修法＝**不复制**，后端/线程/tmp 目录改走 `Llm::set_config`（它 merge 进**顶层** config，而 MNN 的 `backend_type` 正是从顶层读的）。❷ **权重缓存目录必须每次唯一**：MNN 的权重-mmap 缓存**不带模型身份**，`llm_demo.cpp` 原话是「后一次运行会静默复用上一个模型的缓存 ⇒ ⇒ 产出**乱码**」⇒ ⇒ 而评估器要连着跑「模型 × 后端」⇒ ⇒ **乱码照样能数出 token** ⇒ ⇒ 又是一个假数字 ⇒ ⇒ 修法＝**每次一个目录**（`{cache}/mnn-bench-tmp/{模型}-{后端}-{微秒戳}`）。

③ **✅ 修法（四刀，缺一不可）** —— ❶ **桥改绑真导出的符号**（五个变形名**逐个**从 `.so` 的导出表抄下来 ⇒ ⇒ 程序化对过：**5/5 IN-SO**）⇒ ⇒ 缺符号 ⇒ **返回失败**（**不再有 stub 那条退路**）。❷ **失败不返回编出来的句子**：没出字 ⇒ 返回 null ⇒ ⇒ Dart 侧把它记成**失败**（`ok=false` ＋ 原因）⇒ ⇒ 表里那一格**看得见**。❸ **原生库显式加载**：`MnnBridge` 里 `System.loadLibrary("mnnbridge")`，加载不了 ⇒ 报 `mnn_native_unavailable` ⇒ ⇒ 「桥不在」与「模型慢」**长得不一样**。❹ **一把新闸钉住这一族**（父仓 `scripts/check-mnn-bridge-symbols.mjs`，M1–M8 八条 ＋ **自检 8/8**）：桥不许碰那个 C API／每个变形名必须在**随包 `.so`** 的导出表里／五个指针逐个空指针检查／不许有写死的 stub 文本／Kotlin 侧必须加载库／Dart 侧不许复制 config／tmp 目录必须每次唯一／没出字必须判失败。

④ **⚠️ 一处**撤回**（读源码读回来的）** —— 我先前以为「MNN 的 `backend_type` 必须是**数字**（`MNNForwardType` 0/3/7/16）⇒ ⇒ 那个写法是错的」⇒ ⇒ **读源码后撤回**：MNN 的 llm config 里 `backend_type` 是**字符串**（`llm.cpp` 的 `backend_type_convert` 认 `"cpu"`／`"opencl"`／`"vulkan"`／`"qnn"`／`"npu"`／`"hexagon"`／`"metal"`／`"cuda"`）⇒ ⇒ 原来的写法**是对的** ⇒ ⇒ 但那个数字枚举**留在代码里就是个陷阱**（谁照它写 `backend_type: 16`，MNN 会**静默回落 CPU** ⇒ ⇒ 四个后端全测成 CPU）⇒ ⇒ 已把数字字段**删掉**，只留名字 ⇒ ⇒ ⇒ 通形：**「我以为」与「源码说」要分开记**——**记忆不是证据，源码才是**；而**两份真相（名字与数字）留在同一处**，迟早有人照错的那份写。

⑤ **⚠️ 读数与权威等级** —— **编译级✔**（`flutter build apk --debug` **EXIT=0**／69.9s ⇒ ⇒ Kotlin ＋ 原生 ＋ Dart **一起编过**——本刀改了 JNI 签名，编过就说明**两端签名对得上**｜`flutter analyze`（本刀 4 文件）**零 issue**｜NDK aarch64 单编 `mnn_bridge.cpp` **EXIT=0**）｜**闸级✔**（父仓新闸 **EXIT=0／8 条全绿** ＋ **自检 8/8**，八个坏法**各恰好命中自己那条**）｜**符号级✔**（五个变形名与随包 `.so` 的导出表**逐条对过**：**5/5 IN-SO**，而 `MNN_LLM_Create` 一个都没有）｜⚠️ **真机级✘**（设备未授权 ⇒ ⇒ 「评估器在真机上给四个后端报出**四个不同的数**」**一格都没验**）⇒ ⇒ **不许说「真机已验证」**。

⑥ **⚠️ 仍然欠着的** —— ❶ **真机那一格**（装新 APK ⇒ ⇒ 放一份 MNN 格式模型 ⇒ ⇒ 跑评估器 ⇒ ⇒ **四个后端四个数**，起不来的那个**必须记成失败**）❷ **UI 那一格**（评估结果那张 sheet ＋ 模型管理页入口 ＋ 六把文案键 ＋ gen-l10n 产物**留在工作树未提交**——arb 与 gen-l10n 是**共享面**（兄弟也在改词表）⇒ ⇒ 随词表合并一起落）❸ **画像回传**（现在落在 `{appSupportDir}/bench-profiles/`，**没有**回传端脑 ⇒ ⇒ 跨设备推荐要靠人把文件拷出来）❹ **MNN OpenCL 那条 GPU 腿**（benchhelper 那边已证「**打包高通那四个库** ⇒ app 域才上得了 GPU」，**宿主 APK 还没打包** ⇒ ⇒ 宿主里的 OpenCL 现在**大概率回落 CPU**）❺ **QNN delegate 未测**（唯一还没排除的 NPU 通路）❻ **「评估用户已下好的模型」在产品上还没通**（机制齐了，但**模型根目录里有没有 MNN 格式的模型**这件事本刀**没量**）❼ **本仓未提交**（工作树混着兄弟在飞面 ⇒ ⇒ 逐路径 add，绝不 `git add -A`）。

⑦ **⚠ 圈码：本条占 U+386D（㡭）** —— 官方口径（父仓 `scripts/check-ledger-codepoint-take.mjs --next`：**移动端工作树面水位 U+3867** ⇒ ⇒ 候选 U+3868 起）＋ **全树自扫**（**173 本** AGENTS.md，**码位＋字形双查**，逐字计数用 `split().length-1` ⇒ ⇒ **绝不用正则**——加号是量词会数出假零）⇒ ⇒ ⚠️ **落笔前那一遍量到 U+3868／U+3869／U+386A／U+386B 已被兄弟占了**（父仓／手机仓／端脑仓三本里都有**字形**命中 ⇒ ⇒ 那是占用不是提及）⇒ ⇒ 取 **U+386D（手机仓）**（双零命中）＋ 父仓那条取 **U+386C**（双零命中）⇒ ⇒ 字形由 `String.fromCodePoint()` 生成，**不手打** ⇒ ⇒ 落笔后复跑 `check-ledger-codepoints.mjs`（dup-codepoint 必须零）与 `check-state-surface.mjs`。⇒ ⇒ 通形：**取号那一遍的读数不作数，只有落笔前那一遍作数**（兄弟落笔的速度就是窗口的长度）。

**Updated**: 2026-11-18 (㞾 **「下载面板两段式 ＋ 引擎档亮行 ＋ 失败说真话 —— 而这一侧真正的收获是：失败行此前只画「下载失败」四个字，服务端的真原因（401／404／建目录失败）一个字都没亮过」** —— 用户逐字（「移动端模型还是下载失败国内模型从魔搭社区下载 如果社区有的话…像qwen2.5 这类的老模型不再推荐下载 用户可以在历史支持模型库中选择下载」）＋ 承 父仓 U+37BD 条（本地模型下载那一刀），本条记**这一侧落了什么**、**读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-18 | authority=measured | scope=project | source=用户逐字（「移动端模型还是下载失败国内模型从魔搭社区下载…像qwen2.5 这类的老模型不再推荐下载 用户可以在历史支持模型库中选择下载」）＋ 父仓 U+37BD 条 ｜ 改动：移动端（**改** lib/services/telencephalon/telencephalon_client.dart〔NeuronCatalogEntry 解析 engine_impl ／ recommended ／ source 三字段，缺字段兜底不炸〕＋ **改** lib/widgets/models/neuron_download_sheet.dart〔目录两段式：推荐段在上、老模型收进 ExpansionTile「历史支持模型库」＋ 行上引擎档徽标 ＋ 主源亮行 ＋ 失败行把 `j.error` 原样亮出来〕＋ **改** lib/l10n/app_zh.arb ＋ app_en.arb〔providersDownloadRecommended ／ providersDownloadLegacy(count) ／ providersDownloadLegacyHint〕＋ **改** test/unit/neuron_catalog_parse_test.dart（新字段一道）＋ **改** test/widget/model_management_screen_test.dart（两段式 widget 一道 ＋ 假目录改形状））｜ 读数：flutter test **1139 过 / 13 跳 / 0 红**（原 1137 ⇒ **+2**）＋ flutter analyze **61 issues 全存量**（0 error ＋ 0 warning ⇒ 与基线**逐数相同**）＋ 父仓新闸 **7/7**（自检 **11/11**；N7 钉着本侧的形状） | status=active | supersedes=none

① **✅ 这一侧落了什么** —— ❶ **解析面**（telencephalon_client.dart）：NeuronCatalogEntry 新增 `engineImpl`（candle/mistralrs/litert…）＋ `recommended`（缺字段兜底 **true** ⇒ 老服务的目录不会被整段画进历史库）＋ `source`（主源 id）；❷ **下载面板**（neuron_download_sheet.dart）：目录分**两段**——推荐段在上（当前世代），`recommended=false` 的收进 `ExpansionTile`「历史支持模型库(N)」（折叠 ⇒ 不占推荐位，展开照常可挑可下载 ⇒ **历史库不是隐藏，是不占推荐位**）；行标题右侧引擎档徽标（同一个模型在不同引擎下**要下载的文件不一样**，挑的必须是「引擎 × 模型」）＋ 副标题亮主源（modelscope／hf-mirror／huggingface——「国内模型从魔搭下载」在 UI 上要看得见）；❸ **失败说真话**：失败行此前只有「下载失败」四个字，服务端那行错误（`NeuronPullJob.error` 解析了却从没渲染过）原样亮出来（守卫 `(j.error ?? '').isNotEmpty`——父仓闸 N7 钉的就是这个守卫）；❹ **发起侧零改动**：`_download` 照旧发 `entry.defaultRepo` 当 reference ⇒ 国内默认走魔搭这件事由 neuron 目录的**源排序**完成（客户端不维护第二份清单）。

② **✅ 读数** —— flutter test **1139 过 / 13 跳 / 0 红**（+2：`neuron_catalog_parse_test.dart` 新字段一道〔老模型 recommended=false ＋ 缺字段兜底 true 两面〕＋ `model_management_screen_test.dart` 两段式一道〔推荐段头在场 ＋ qwen3-0.6b 直接可见 ＋ 历史库标题在场而 qwen2.5-0.5b **折叠时不在场** ＋ 展开后在 ＋ Download 入口照常〕）；flutter analyze **61 issues 全存量**；父仓新闸 **7/7**。

③ **⚠️ 仍然欠着的** —— ❶ **真机那一格仍空**（要重编 .so ＋ 真下载）⇒ **不许说「真机已验证」**；❷ 历史库段**不记忆展开状态**（每次开弹窗默认折叠）⇒ 小体验债；❸ 来源选择器没做（条目 `sources` 数组已解析在端脑回包里，客户端若某条魔搭镜像缺货，目前没有 UI 能切到 HF 兜底 ⇒ 下一刀按需做）。

④ **⚠ 圈码：本条占 U+37BE（㞾）** —— 承 父仓 U+37BD 条的取号（逐字扫十二本账本 ⇒ U+37BE 全局零命中 ＋ 高于本账水位 U+37B4）⇒ 字形由 String.fromCodePoint() 生成，不手打。

**Updated**: 2026-11-18 (㞴 **「对话与 A2UI 合成**一个页面**了 —— 而这一刀真正的收获是：**「摘掉重复的第二条承载」不等于「丢能力」**」** —— 用户诉求逐字（「现在移动端 对话也没按和agent2ui页面还是两个页面有没有一种可能合并为一个页面使用a2ui 传输协议使用ag-ui」）＋ 承 父仓 U+37B3 条（移动端 A2UI 承载收口那一刀），本条记**这一侧落了什么**、**读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-18 | authority=measured | scope=project | source=用户逐字（「现在移动端 对话也没按和agent2ui页面还是两个页面有没有一种可能合并为一个页面使用a2ui 传输协议使用ag-ui」）＋ 父仓 U+37B3 条 ｜ 改动：移动端（**改** lib/screens/chat_screen.dart（摘掉 AppBar 上那个面板开关 ＋ body 顶部那块独立面板）＋ **改** lib/providers/a2ui_provider.dart（摘掉 useA2uiModeProvider ＋ 四个只服务面板的观察面 provider）＋ **改** lib/screens/conversation_screen.dart（注释不许指向已删的文件）＋ **新** test/widget/a2ui_single_carrier_test.dart（三条）＋ **改** test/widget/chat_screen_home_test.dart ＋ test/widget/chat_screen_test.dart ＋ test/widget/message_quote_test.dart ＋ test/widget/test_helper.dart；**回收站（可恢复）**：lib/widgets/chat/a2ui_panel.dart ＋ a2ui_view.dart ＋ a2ui_answer_state.dart ＋ test/widget/a2ui_coexist_test.dart ＋ a2ui_empty_state_test.dart ＋ a2ui_answer_states_test.dart）｜ 读数：flutter analyze --no-pub **61 issues**（0 error ＋ 0 warning ＋ 61 存量 info ⇒ 与基线**逐数相同**）＋ flutter test --no-pub **1137 过 / 13 跳 / 0 红**（exit 0）＋ A2UI 相关测试 **23 过 / 0 红** ＋ 父仓新闸 **8/8**（自检 **14/14**） | status=active | supersedes=none

① **✅ 这一侧落了什么** —— ❶ **`lib/screens/chat_screen.dart`**：摘掉 AppBar 上那个常驻的 widgets 开关按钮 ＋ body 顶部那块独立面板（封顶屏高 42% 的那块）⇒ ⇒ 页面上**只剩对话那一个输入框**；❷ **`lib/providers/a2ui_provider.dart`**：摘掉 useA2uiModeProvider（面板开关）＋ **四个只服务面板的观察面 provider**（连接状态 ＋ surface 列表 ＋ 端脑原话 ＋ 失败原因）⇒ ⇒ 顺带甩掉一个坑：那四个都挂在**广播流**上（不重放 ⇒ 「回复先到、provider 后订阅」会漏掉那一句端脑原话，真机踩过）⇒ ⇒ 而 **AG-UI 路没有这个坑**（请求-应答的 SSE，一轮读完）⇒ ⇒ 不需要观察面；❸ **回收站（可恢复）**：a2ui_panel.dart ＋ a2ui_view.dart ＋ a2ui_answer_state.dart ＋ 三个只服务面板的测试；❹ **保留**：lib/services/a2ui/a2ui_agent_service.dart（AG-UI 内联**依赖**它的官方 processor）＋ lib/agui/ 那一整套 ＋ a2ui_inline_block.dart。

② **✅ 为什么摘面板不丢能力** —— 面板能给的只有 **tasks** 与 **agents** 两个视图 ⇒ ⇒ 端脑在 AG-UI 路里对**同样两个视图**用**同一套** a2ui::render_view 产出面 ⇒ ⇒ 两边**逐字同形** ⇒ ⇒ 端脑的关键词兜底同样生效（resolve_view：「任务」⇒ tasks）⇒ ⇒ 用户在**对话框**里说一句「我的任务」就出面 ⇒ ⇒ 而且**这一条记会话**（面板那条不记，端脑每次现造 context_id）。

③ **✅ 新判据** —— **新** test/widget/a2ui_single_carrier_test.dart 三条：AppBar 上**没有**「另一个界面」的开关 ＋ 页面上**只有对话那一个输入框**（面板那个输入框的占位文案不许再出现）＋ 对话的入口一个不少（摘面板没误伤）⇒ ⇒ 而「面**真的**内联在消息里」那条由 a2ui_inline_block_test.dart 钉着 ⇒ ⇒ 「**只有一条承载**」这句话**可判**。

④ **⚠️ 读数** —— flutter analyze --no-pub **61 issues**（0 error ＋ 0 warning ＋ 61 存量 info）⇒ ⇒ 与基线**逐数相同**（本刀一度多出 6 条 unused import warning ⇒ 已清）＋ flutter test --no-pub **1137 过 / 13 跳 / 0 红**（exit 0）＋ A2UI 相关测试 **23 过 / 0 红**。⚠️ 父仓那道闸**同刀加固过**（原先只盯**新名** a2ui_* ⇒ ⇒ **仓库 HEAD 里存的是旧名** agent2ui_* ⇒ ⇒ 把 HEAD 那份面板恢复回来会**从闸底下溜过去**）⇒ ⇒ 读数随之更新为 **8/8**（自检 **14/14**）＋ 真变异**八道**（七道各**恰好一条红** ＋ 「恢复 HEAD 那份真面板文件」那道红 **M2 ＋ M8**）⇒ ⇒ 八次还原 sha256 **逐字一致** ⇒ ⇒ 本刀摘掉的那三份**两代命名都在闸的名单里**（新名 a2ui_* ＋ 旧名 agent2ui_*）。

⑤ **⚠️ 仍然欠着的** —— ❶ **客户端工具画的那块面，取数还走 A2A**（chat_provider 的 fetchSurfaceEvents）⇒ ⇒ 呈现已内联、**数据源还没归位** ⇒ ⇒ 下一刀；❷ 四把 i18n 键（a2ui／askA2ui／a2uiReady／a2uiNoConnection 等）现在**没有读者**⇒ ⇒ 死键，i18n 闸只查完整性不查未使用 ⇒ ⇒ 不红；❸ **真机那一格仍空** ⇒ ⇒ 「手机上真的一个页面」**未在真机验过**；❹ 端脑关键词兜底会**过度触发**（随口说「这个任务的进度」也画看板）⇒ ⇒ 既有行为。

⑥ **⚠ 圈码：本条占 U+37B4（㞴）** —— 取号用**官方口径**（父仓 scripts/check-ledger-codepoint-take.mjs --next）⇒ ⇒ 候选那一枚（**父仓那条已占**）⇒ ⇒ 但**头一版取的那枚被兄弟会话在落笔之后抢走**（端脑那本占掉了它）⇒ ⇒ 逐字扫**八本账本**后**再往后取** ⇒ ⇒ U+37B4 起全局零命中 ⇒ ⇒ 字形由 String.fromCodePoint() 生成，不手打；本条只动移动端 ⇒ ⇒ **只占一枚**（父仓那条占 U+37B3）。⚠️ **这一枚改过一次** ⇒ ⇒ 改号重落 ＋ 立刻复跑圈码闸才作数。

**Updated**: 2026-11-17 (㞰 **「聊天框能发**表格**了 —— 而这一刀真正的收获是：**「二进制不许当文本解」那条纪律，在**放行**的时候也要守住」」** —— 用户诉求逐字（「……聊天框支持发送excel相关格式……」）＋ 承 父仓 U+37AE 条（表格导入 ⇒ agent 建本体那一刀），本条记**这一侧落了什么**、**读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-17 | authority=measured | scope=project | source=用户逐字（「……聊天框支持发送excel相关格式……」）＋ 父仓 U+37AE 条 ｜ 改动：移动端（**改** lib/multimodal/attachment_encoder.dart（**新** AttachmentKind.spreadsheet 这一档 ＋ xlsx／xlsm 的 MIME ＋ 按 MIME 反查档位时**大小写无关**）＋ **改** test/unit/attachment_wire_test.dart（Word 仍拒 ＋ 表格认得 ＋ MIME 大小写无关））｜ 读数：flutter test test/unit/attachment_wire_test.dart **20/20**（原 17 ⇒ **+3**）| status=active | supersedes=none

① **✅ 落点（两处）** —— ❶ **`lib/multimodal/attachment_encoder.dart`**：**新** `AttachmentKind.spreadsheet` 这一档 ＋ 扩展名表里加 xlsx（openxmlformats 那串）与 xlsm（macroEnabled 那串）＋ `kindForMime` 改成**大小写无关**比较（⚠️ xlsm 的 MIME 里有个大写 E ⇒ ⇒ 原来的比较会让它落 unsupported ⇒ ⇒ **不是新功能的问题，是旧比较的坑**）；❷ **`test/unit/attachment_wire_test.dart`**：原来那条「Word ／ Excel 那类二进制 → 还没接」**拆成两条** —— Word 仍拒（docx 落 unsupported）＋ **表格认得**（xlsx／xlsm 落 spreadsheet 且带对 MIME 与文件名）＋ 另加一条「按 MIME 反查档位时大小写无关」。

② **⚠️ 为什么表格**不是**文本那一档** —— xlsx 是 **zip ＋ xml** 的二进制 ⇒ ⇒ 当 UTF-8 解一遍 ⇒ ⇒ 乱码 ⇒ ⇒ **失败长得像成功** ⇒ ⇒ 它必须**原样**以 base64 走过去 ⇒ ⇒ 由**顶叶**（Rust 那侧）用 calamine 真解 ⇒ ⇒ 客户端**一个字节都不解释**。

③ **⚠️ 读数** —— `flutter test test/unit/attachment_wire_test.dart` **20 过 / 0 红**（原 17 ⇒ **+3**）⇒ ⇒ 其中新加的三条各钉一格：表格认得（xlsx／xlsm）＋ MIME 反查大小写无关 ＋ Word 仍拒。

④ **⚠️ 仍然欠着的** —— ❶ **客户端「界面新建本体」界面**（用户明确要的那一格 ⇒ ⇒ 今天只能靠 agent 推断出一份模板包）；❷ **「表格 ⇒ 数据那条路」在客户端这一侧**已经能发出去，但**端脑与顶叶那一侧的转发**还没接通（端脑发的 A2A 信封与 synapse 的叶区入口**形状对不上** ⇒ ⇒ 那是存量债，见 父仓 U+37AE 条 ④）；❸ **真机那一格**仍空。

⑤ **⚠ 圈码：本条占 U+37B0** —— 取号：逐字扫**八本账本**（hippocampus／shadow／shadow-mobile／shadow-desktop／telencephalon／synapse／prefrontal／parietal）⇒ ⇒ U+37AE／U+37AF／U+37B0 里 **U+37B0 起全局零命中**（37C0 已被占）⇒ ⇒ 字形由 `String.fromCodePoint()` 生成，不手打。
**Updated**: 2026-11-17 (㞩 **「三个存量 bug 里的**两个**在移动端这一侧 —— **记忆页读得出**（列表走列表面／搜索显式给 `minScore`／维度大小写无关）＋ **模型能设置聊天背景**（`set_chat_background` 工具 ＋ 原生层把相册图片搬进 App 目录）；而这一刀真正的收获是：**「归一」写了两份 ⇒ ⇒ 变异打掉一份测不出来**」** —— 用户指令逐字（「三个bug你都没修吗你在干什么 先修存量bug」）＋ 承影仓 U+37A7 条（那一族），本条记**取证**、**落点**、**判据与真变异**、**自曝一处**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-17 | authority=measured | scope=project | source=用户指令逐字（「三个bug你都没修吗你在干什么 先修存量bug」）｜ 改动：移动端（**改** `lib/screens/memory_screen.dart`（列表改走 `listMemories` ＋ 维度归一**收成一处** ＋ `copyWith` 哨兵）＋ **改** `lib/services/prefrontal_client.dart`（`searchMemory` 显式带 `minScore`）＋ **改** `lib/services/client_tools/client_tool_registry.dart`（**新** `set_chat_background` 工具 ＋ 背景落盘那一半注入）＋ **改** `lib/services/capabilities/capability_tools.dart`（**新** `setChatBackground` ＋ 参数先验／权限后问）＋ **改** `lib/services/capabilities/device_data_channel.dart`（**新** `copyMediaToAppFiles`）＋ **改** `lib/providers/chat_provider.dart`（接线 ＋ **去掉重复的 `QuotedMessage`**）＋ **改** `android/.../DeviceDataBridge.kt`（**新** `copyMediaToAppFiles` 原生那一半）＋ **改** `test/widget/memory_screen_test.dart`（假客户端跟着改走列表面）＋ **改** `test/unit/capability_declaration_model_test.dart`（能力工具 12 ⇒ 13）＋ **新** `test/unit/memory_face_read_test.dart`（4 条）＋ **新** `test/unit/set_chat_background_tool_test.dart`（7 条））｜ 读数：新判据 **11 条全绿**（记忆读面 4 ＋ 背景工具 7）＋ **两道真变异各当场红**（❶ 列表改回空查询的搜索 ⇒ ⇒ 恰好 1 条红；❷ 维度归一去掉大小写 ⇒ ⇒ **头一版没红**（尺子钝了）⇒ ⇒ 归一收成一处后 ⇒ ⇒ 恰好 1 条红）＋ 移动端全量 `flutter test --concurrency=1` **1149 过 / 13 跳 / 0 红**（上一刀 1133 ⇒ ⇒ **+16**）＋ `flutter analyze --no-pub` **0 error**（61 条**存量** info）｜ 闸：跨端工具闸 **绿**（`check-client-tools` 退出码 0 ＋ 新工具已登记为**端侧专属**）｜ 父仓那一侧见 U+37A8 条 | status=active | supersedes=none

① **⚠️ 取证：记忆页「一条都没有」是**读面自己**的三个毛病叠在一起**（都**不报错**）** ——
　❶ **列表走的是「空查询的搜索」**（`searchMemory('')`）⇒ ⇒ 空查询在混合检索里**没有词**⇒ ⇒ 得分低于服务端 `min_score`（**0.3**）⇒ ⇒ **整条被滤掉** ⇒ ⇒ 明明有记忆、页面是空的。
　❷ **维度筛选比的是大小写**：界面上的筛选值是 `User`，服务端给的是 `user` ⇒ ⇒ `!=` 比 ⇒ ⇒ **一条都对不上** ⇒ ⇒ 用户一点「用户」维度、列表**整个空了**。
　❸ **`copyWith` 把错误与维度悄悄清掉** ⇒ ⇒ 「加载失败」那条横幅下一次更新就没了 ⇒ ⇒ 用户只看到「空的记忆列表」⇒ ⇒ **失败长得像成功**。

② **✅ 落点（两处）** ——
　❶ **记忆页**（`lib/screens/memory_screen.dart` ＋ `lib/services/prefrontal_client.dart`）：列表改走 `GET /api/memory`（**列表面**，不是搜索面）＋ 搜索**显式**带 `minScore: 0.0`（不许让服务端那个 0.3 的默认把结果滤光）＋ 维度归一 ＋ `copyWith` 用**哨兵**（`error`／`selectedDimension` 两格改成「不传就不动」）。
　❷ **`set_chat_background` 工具**（`lib/services/client_tools/client_tool_registry.dart` ＋ `lib/services/capabilities/capability_tools.dart` ＋ `lib/services/capabilities/device_data_channel.dart` ＋ `android/.../DeviceDataBridge.kt` ＋ `lib/providers/chat_provider.dart`）：手机**本来就有**聊天背景（设置页能挑图、能落盘、能跨重启）⇒ ⇒ 但**模型调不到它** ⇒ ⇒ 用户说「把聊天背景换成这张」⇒ ⇒ 模型**只能**退回去用无障碍**盲点屏幕**（赌坐标）⇒ ⇒ **那才是用户看到的「模型只会瞎点」**。⇒ ⇒ 模型拿到的相册图片标识**就是** `content://` URI（`readPhotos` 给的 `contentUri`）⇒ ⇒ **Dart 读不了它** ⇒ ⇒ 原生层把字节**搬进 App 目录**（`copyMediaToAppFiles`）⇒ ⇒ 落盘的是**稳定副本**（content URI 的授权是临时的、重启会失效）⇒ ⇒ 再交给界面那一层（`themeAppearanceProvider.setChatBackgroundPath`）⇒ ⇒ **与设置页改的是同一份**。

③ **⚠️ 自曝一处（这一刀真正的收获）** —— **「归一」写了两份 ⇒ ⇒ 变异打掉一份测不出来**：维度大小写这一格，头一版是「`wanted` 归一一次 ＋ `m.dimension` 归一一次」⇒ ⇒ 那条规则**有两份实现** ⇒ ⇒ 我把其中一份改回**大小写敏感** ⇒ ⇒ 判据**照样绿**（另一份还在归一）⇒ ⇒ **「尺子钝了没人知道」**。⇒ ⇒ 现在归一走**同一个函数**（`normalizeDimension`）⇒ ⇒ 一处错 ⇒ ⇒ 两边一起错 ⇒ ⇒ 变异当场**恰好 1 条红**。

④ **⚠️ 仍然欠着的** ——
　❶ **真机那一格仍空**（设备未授权）⇒ ⇒ 「手机上真的能记住、真的读得出、真的能换背景」**未在真机验过**（不许说「真机已验证」）。
　❷ **「记住 X」那条写路**在端脑那一侧（见端脑 U+37AA 条）⇒ ⇒ 移动端**这一侧没有新按钮**（那是有意的：记忆是**模型**的活，不是用户的活）⇒ ⇒ 但**桌面端那条路**仍只有读（桌面没有写记忆的入口 ⇒ ⇒ 两端**不对等**，记在这里）。
　❸ **原生那一格只过了编译**：`:app:compileReleaseKotlin` **退出码 0**（那半个搬运真的编过了）⇒ ⇒ 但**真机读数仍欠**（设备未授权）⇒ ⇒ 「从相册选一张 ⇒ 背景真的换了」**未在真机验过**。
　❹ **这一刀没提交** ⇒ ⇒ 父仓那道「提交树面」的乱码闸仍红（**存量债**，本刀文件零命中）。
**Updated**: 2026-11-17 (㞦 **「长按气泡 ⇒ ⇒ **引用**到输入框 —— 而这一刀真正的收获是：**「引用」必须真的到模型那里**，否则界面上的引用条就是**失败长得像成功**」** —— 用户指令逐字（「对话气泡支持长按引用消息到输入」）＋ 承影仓 U+37A1（㞡）条（双承载那一族），本条记**取证**、**落点**、**引用为什么必须拼进正文**、**判据与真变异**、**自曝一处**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-17 | authority=measured | scope=project | source=用户指令逐字（「聊天记录中的图片长按需要支持保存到相册或者分享到微信，对话气泡支持长按引用消息到输入」） ｜ 改动：移动端（**新** `lib/utils/chat_quote.dart`（引文压行／截断／拼装，**纯函数**）＋ **改** `lib/providers/chat_provider.dart`（`QuotedMessage` ＋ `ChatState.quotedMessage` ＋ `quoteMessage`／`clearQuotedMessage` ＋ 漏斗里拼引用 ＋ **重试那条路改成直调漏斗**）＋ **改** `lib/widgets/chat/message_action_sheet.dart`（`MessageAction.quote` ＋ `canQuote` ＋ 菜单项）＋ **改** `lib/widgets/chat/local_chat_view.dart`（菜单接线 ＋ **引用条**画在输入框上方）＋ **改** `lib/l10n/app_zh.arb`／`app_en.arb`（5 键）＋ `lib/generated/l10n/*`（重生成）＋ **新** `test/unit/chat_quote_test.dart`（11 条）＋ **新** `test/widget/message_quote_test.dart`（5 条））｜ 读数：新判据 **16/16 绿**（纯函数 5 ＋ 承重 6 ＋ 接线 5）＋ **三道真变异各当场红**（❶ 引用没被拼进去 ⇒ ⇒ **恰好 1 条红**；❷ 重发那条路也拼引用 ⇒ ⇒ **恰好 1 条红**；❸ 引用条不画 ⇒ ⇒ **恰好 3 条红**）＋ 还原后 sha256 `C546AA87…C9F72`／`EA5438E1…D03F6`／`DE7F2986…F09B`／`F63ECB50…F267B`／`9955D433…68279`／`B05D004D…14F0` **逐字一致** ＋ 移动端全量 `flutter test --concurrency=1` **1133 过 / 13 跳 / 0 红**（上一刀 1117 ⇒ ⇒ **+16** ⇒ ⇒ 正是这 16 条）＋ `flutter analyze --no-pub` **0 error / 0 warning**（61 条**存量** info）｜ 闸：相关闸 **10 道**：**8 绿**（i18n-key-completeness／mobile-test-assertions／mobile-a11y-contract／jni-surface／legacy-residue／state-surface／yaml-valid／**ledger-codepoints**）／**2 红** ⇒ ⇒ `check-replacement-chars`（**存量债**：3 处全在别人在飞的文件，**零命中本刀文件**）／`check-failure-masking`（**6 处落点全在别人在飞的文件**，**零命中本刀文件**） | status=active | supersedes=none

① **⚠️ 取证：长按气泡原本只有「复制／复制 JSON／重试／撤销」** —— 菜单里**没有一个动作**能把某条消息**带进下一句** ⇒ ⇒ 用户想针对某一句追问，只能手打或复制粘贴整段 ⇒ ⇒ 「我指的是它说的哪一句」这件事在界面上**说不清** ⇒ ⇒ 这不是「少一个按钮」，是**追问这一交互压根没有**。

② **✅ 落点（四层）** ——
　❶ **纯函数**（**新** `lib/utils/chat_quote.dart`）：`quoteSnippet()`（引文压成**一行** ＋ 截到 200 字）＋ `composeQuotedPrompt()`（拼成**一条**：`标记 + 引文` 换行 `你的话`）。⚠️ **单独一份纯函数**（不塞在 provider 里）⇒ ⇒ 这一格的形状能被**单测**钉住，而 provider 那层要绑一整台假端脑才跑得起来。
　❷ **状态与动作**（**改** `chat_provider.dart`）：`QuotedMessage`（角色／原文／第几条）＋ `ChatState.quotedMessage`（**草稿**，不是历史）＋ `quoteMessage(index)`／`clearQuotedMessage()` ＋ `_consumePendingQuote()`（拼装 ＋ **用完即清**）。⚠️ 引用**带哨兵**进 `copyWith` ⇒ ⇒ 清得掉（`??` 那套清不掉）。
　❸ **菜单**（**改** `message_action_sheet.dart`）：`MessageAction.quote` ＋ `canQuote` ＋ 菜单项「引用」（紧跟「复制」——它也是「拿这条消息去做点什么」）。
　❹ **界面**（**改** `local_chat_view.dart`）：长按 ⇒ ⇒ 菜单里点「引用」⇒ ⇒ **引用条**画在**输入框上方**（写明「你的消息」还是「助手的回复」＋ 被引片段 ＋ 一个 ×）。

③ **⚠️ 这一刀真正的收获：引用**必须拼进正文**（不然就是「失败长得像成功」）** —— AG-UI 那一路**只发当轮那一条 user 消息** ⇒ ⇒ 引用若只活在界面上 ⇒ ⇒ 模型**压根不知道**被引的是哪一句 ⇒ ⇒ 界面上有引用条、模型那边**没有** ⇒ ⇒ 用户以为「我引用它了」⇒ ⇒ **失败长得像成功** ⇒ ⇒ 所以引用**拼进那一条正文**（`引用：<被引的那句>` ＋ 换行 ＋ `<你的话>`）⇒ ⇒ 而且**界面上那条气泡与发出去的那句话是同一个字符串** ⇒ ⇒ 用户看到的与模型收到的**不分叉**。

④ **⚠️ 三个容易做错的地方（都想过）** ——
　❶ **把拼装放在漏斗最前面** ⇒ ⇒ 「重发旧消息」也会把**现在**待引用的那条拼上去 ⇒ ⇒ 「重发原文」就不是原文了 ⇒ ⇒ 所以重试／重新生成那两条路**直调漏斗**、不带那个标记。
　❷ **在闸门之前消费引用** ⇒ ⇒ 切会话失败时（话**压根没发出去**）引用却没了 ⇒ ⇒ **失败长得像成功** ⇒ ⇒ 所以拼装放在**闸门之后**（`_sendToTelencephalon` 里那道 `failedSwitchSessionId` 守卫**之后**）。
　❸ **把引文塞进输入框里的字** ⇒ ⇒ 用户接着打的那句被占着 ⇒ ⇒ 单独一行、点 × 取消 ⇒ ⇒ 用户接着打的字**一个字都不用改**。

⑤ **✅ 判据与真变异（绿不算数）** ——
　❶ **16 条**（三层）：纯函数层 **5 条**（压行／截断／引文在前／空引文原样返回／空话只发引文）＋ 承重层 **6 条**（**端脑真的收到了被引的那句**〔真 driver ＋ 假运输层〕／**界面上那条气泡与发出去的那句是同一个字符串**／用完即清／取消得掉／**重发旧消息不拼引用**／空内容引用不了）＋ 接线层 **5 条**（菜单里有「引用」／**引用条画在输入框上方**／写明是谁说的／点 × 消失／**工具卡片的菜单里没有「引用」**）。
　❷ ⚠️ **承重那一格是这一刀的关键**：只钉「菜单里有个按钮」⇒ ⇒ 那是**假绿**；钉「端脑**真的收到**了被引的那句」⇒ ⇒ 才是真的。
　❸ **三道真变异，各当场红**：❶ 引用**没被拼进去**（`_consumePendingQuote` 直接返回原文）⇒ ⇒ **恰好 1 条红**（承重那条「端脑收到的那一句里含被引的那句」）⇒ ⇒ 其余 15 条仍绿；❷ 重发那条路**也**拼引用 ⇒ ⇒ **恰好 1 条红**（那条「重发旧消息不拼引用」）⇒ ⇒ 其余仍绿；❸ 引用条**不画** ⇒ ⇒ **恰好 3 条红**（三条「画出来了」的判据）⇒ ⇒ 「菜单里有引用」与「工具卡片没有引用」那两条**仍绿** ⇒ ⇒ 它们不是复本。
　❹ 还原后 sha256 **逐字一致**（六个文件）⇒ ⇒ 三道变异**没有**留下残迹。

⑥ **⚠️ 自曝一处：判据的夹具分叉，冒充成「实现坏了」** —— 第一版接线判据把消息塞给 widget 的 prop、**却不塞给 provider** ⇒ ⇒ 而生产里 `chat_screen` 是 `ref.watch(chatProvider)` ⇒ ⇒ prop 与 provider 的状态是**同一份** ⇒ ⇒ 夹具分叉 ⇒ ⇒ `quoteMessage(index)` 在 provider 的**空状态**里找不到那条 ⇒ ⇒ 「引用」那一格**必然红** ⇒ ⇒ 那是**夹具**的问题、不是实现的问题 ⇒ ⇒ 差点改错地方 ⇒ ⇒ 判据改成「消息**同时**在 provider 的状态里」（`SeedableChatNotifier`）⇒ ⇒ 才立得住。

⑦ **⚠️ 仍然欠着的** ——
　❶ **真机那一格仍空**（设备未授权）⇒ ⇒ 「手机上长按真能引用」**未验**（不许说「真机已验证」）。
　❷ **桌面端没有这一格** ⇒ ⇒ 两端**不对等**（桌面长按气泡也只有复制／重试／撤销）⇒ ⇒ **只报告不代修**（补齐要牵桌面端那条线 ⇒ ⇒ 那是另开一刀的事）。
　❸ **空输入按发送 ⇒ ⇒ 不发**（引用还在）⇒ ⇒ 「只引用、不发言」这条路**没有**。
　❹ **引用完不自动聚焦输入框**（`UnifiedInputBar` 的 FocusNode 是它**私有**的）⇒ ⇒ 用户得自己再点一下输入框。
　❺ **语音那条路也带引用**（转写后直接发 ⇒ ⇒ 走的是同一个漏斗）⇒ ⇒ 但**没有判据**钉它（那一格要真录音）。
　❻ **「引用一条**附件**／工具卡片」那一格没有** —— 菜单里按「有文字」裁掉了（内容是路径或空）⇒ ⇒ 是**故意**的，但也是**取舍**。
　❼ **本刀未提交** ⇒ ⇒ 台账这条也未进提交。

⑧ **⚠ 圈码：本条占 U+37A6（㞦）** —— 落笔前**逐字重扫全树 63 本账本**（Node 逐字读；⚠️ PowerShell 管道会把方块字读成 `?` ⇒ ⇒ 那是**假零**）⇒ ⇒ `㞦` **全树 0 命中** ⇒ ⇒ 高于本账本水位 U+37A5（上一条）⇒ ⇒ ⚠️ **兄弟那条（U+37A2）已在本刀期间落笔** ⇒ ⇒ 那一枚**不再是悬着的**⇒ ⇒ 本刀让开它、取 **U+37A6**（移动端）⇒ ⇒ 字形由 `String.fromCodePoint()` 生成，不手打。

**Updated**: 2026-11-17 (㞢 **「移动端这一侧 —— AG-UI 流里那块面**认得**、**取得到**、**画得出**；而这一刀真正的收获是：**第一次全量跑出来的红不是测试红，是编译红**；第二次全量跑**直接卡住**，而根因是 **`pub get` 不是测试**」** —— 承影仓 U+37A1 条（双承载那一族）＋ 用户裁决逐字（「agui 主要是对用户 和 agent 间无关」／「多种协议尽量都要兼容 所以保留 a2a」），本条记**落点**、**官方一手事实**、**判据与真变异**、**自曝两处**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-17 | authority=measured | scope=project | source=用户裁决逐字（「agui 主要是对用户 和 agent 间无关」＋「多种协议尽量都要兼容 所以保留 a2a」）＋ 影仓 U+37A1 条（双承载那一族） ｜ 改动：移动端（**新** `lib/agui/a2ui_activity.dart`（官方字面量 ＋ 三档提取器）＋ **新** `lib/services/a2ui/a2ui_message_shape.dart`（服务层与协议层**共用一份**判据）＋ **改** `lib/agui/agui_events.dart`（认得 `ACTIVITY_SNAPSHOT` ＋ 三个 getter）＋ **改** `lib/agui/agui_driver.dart`（交出 `a2ui_surface`）＋ **改** `lib/services/a2ui/a2ui_surface_events.dart`（改用共用判据）＋ **改** `lib/services/a2ui/a2ui_agent_service.dart`（**新** `ingestA2uiOps()` ＋ 抽出 `_clearSurfaces()`）＋ **改** `lib/providers/chat_provider.dart`（`a2uiSurfaceIds` ＋ 「只有面没有话」也算有答案）＋ **改** `lib/widgets/chat/a2ui_inline_block.dart`（`_A2uiSurfaces` ⇒ `A2uiSurfacesBlock`）＋ **改** `lib/widgets/chat/local_chat_view.dart`（消息下渲染面）＋ **新** `test/unit/agui_a2ui_activity_test.dart`（9 条）＋ **新** `test/support/fixtures/agui_activity_v1.json`）｜ 读数：新判据 **9/9 绿** ＋ 移动端全量 `flutter test`（并发度 1，**--no-pub**）**1117 过 / 13 跳 / 0 红**（exit 0；上一刀 1102 ⇒ ⇒ 本刀新判据 9 条在列 ⇒ ⇒ 余下增量**来自兄弟在飞面的新判据文件** ⇒ ⇒ **零红**） ＋ `flutter analyze --no-pub` **0 error / 0 warning**（本刀引入的 2 条 doc 注释尖括号**同刀清掉** ⇒ ⇒ 余下 62 条**存量** info）＋ **真变异 M3**（移动端自造 activity 名 `a2ui-surface-v2`）⇒ ⇒ 移动端 **5 条红** ＋ 形状闸 **1 条红（W3）** ⇒ ⇒ 还原后 sha256 `447038124A082D3EB0269DD1952C84F3CF63FC6241A2D2B29E200FAAB4BEF935` **逐字一致** ｜ 闸：影仓 **64 道闸全跑：52 绿 / 9 红 / 3 判不了 / 0 超时** ⇒ ⇒ 本刀新闸 **绿** ＋ 余下 **9 道红与上一刀逐条相同**（零新增） | status=active | supersedes=none

① **✅ 落点（九个文件，两新）** —— ❶ **协议层**（**新** `lib/agui/a2ui_activity.dart`）：官方字面量 `a2ui-surface` ＋ `a2ui-surface-`（**照抄官方那一处**，不手打）＋ `a2uiOpsFromEvent()`（**三档各有一档的读数**：不是 activity ⇒ `null`；是 activity 但**不是**那块面 ⇒ `null`（别的不归我们管）；是那块面但**形状不对** ⇒ ⇒ **抛** ⇒ ⇒ 响亮地拒）＋ `a2uiSurfaceIdOf()`。❷ **共用判据**（**新** `lib/services/a2ui/a2ui_message_shape.dart`）：`a2uiV1MessageKeys` ＋ `isA2uiV1Message` —— **服务层与协议层共用同一份** ⇒ ⇒ 两边对「这是不是 v1.0 消息」**不会各说各话**。❸ **事件层**（**改** `lib/agui/agui_events.dart`）：已知事件类型加 `ACTIVITY_SNAPSHOT` ＋ 三个 getter（`activityType`／`content`／`replace`）⇒ ⇒ **认不得就等于面静默消失**（失败长得像成功）。❹ **driver**（**改** `lib/agui/agui_driver.dart`）：交出 `a2uiOps` ＋ `ACTIVITY_SNAPSHOT` ⇒ `a2ui_surface`。❺ **服务层**（**改** `lib/services/a2ui/a2ui_agent_service.dart`）：抽出 `_clearSurfaces()` ＋ **新** `ingestA2uiOps()`（**先删旧面**再把 ops **原样**喂进官方 processor ⇒ ⇒ 零翻译 ⇒ ⇒ 面真的存在）。❻ **会话层**（**改** `lib/providers/chat_provider.dart`）：`ChatMessageModel.a2uiSurfaceIds` ＋ copyWith ＋ AG-UI 循环里 case `a2ui_surface` ⇒ `ingestA2uiOps` ＋ **「只有面、没有话」也算有答案**（⇒ ⇒ **不报「抱歉」**）＋ 面 id 挂在**那条消息**上。❼ **界面层**（**改** `lib/widgets/chat/a2ui_inline_block.dart`：`_A2uiSurfaces` ⇒ 公开的 `A2uiSurfacesBlock`；**改** `lib/widgets/chat/local_chat_view.dart`：面画在**那条消息下面**）。❽ **A2A 那条路一行没删**（移动端仍旧走 `message/stream`）⇒ ⇒ 由新闸的 **W7 负控**钉住（负控＝证明「旧路还在」的那条判据，拆了就红）。

② **✅ 官方一手事实（形状只认官方，不自造）** —— ❶ 现行规范 `https://a2ui.org/specification/v1.0-a2ui` 的 Transport bindings 段：**AG-UI 是 Agent↔User 的标准传输绑定**；**A2A Extension 映射给 agent↔agent** ⇒ ⇒ **面向用户的面归 AG-UI**，A2A 保留它自己的用途 ⇒ ⇒ 用户那两条裁决一字不改地落进布局。❷ 官方 npm `@ag-ui/a2ui-middleware` v0.0.16 的 `buildLifecycleActivity` **逐字**：`{type:"ACTIVITY_SNAPSHOT", messageId:"a2ui-surface-<surfaceId>", activityType:"a2ui-surface", content:<ops 数组>, replace:true}` ⇒ ⇒ **字段数恰为 5**。❸ 官方 npm `@ag-ui/core` v1.0.4：`EventType` 含 `ACTIVITY_SNAPSHOT`／`ACTIVITY_DELTA` ⇒ ⇒ 事件类型**有官方名**，不是我们自造的。❹ 契约**四处逐字一致**（父仓发布那份 ＋ 端脑／桌面端／移动端三份副本）⇒ ⇒ 闸 W2 对账（用**解析后 canonical JSON** 比 ⇒ 不受键序与缩进影响）。

③ **✅ 判据与真变异（绿不算数）** —— ❶ **新判据** `test/unit/agui_a2ui_activity_test.dart`（**9 条**）：契约逐字是官方那五个字段／从 activity 里取出 ops（**逐字不翻译**）／**这条事件认得**（认不得 ⇒ ⇒ 面静默消失）／不是 activity ⇒ null，别的 activity ⇒ null／**形状不对 ⇒ 响亮地拒**（不许静默吞）／driver 交成 `a2ui_surface`／别的 activity ⇒ 不画／**官方 SDK 真收下那份契约**（ops 喂进 processor ⇒ ⇒ 面真的存在）／**同一个面不许重复建**（上一轮的面要先删，否则这一轮没有界面）⇒ ⇒ **9/9 绿**。❷ **真变异 M3**（把移动端的 activity 名改成自造的 `a2ui-surface-v2`）⇒ ⇒ 移动端 **5 条红** ＋ 形状闸 **1 条红（W3）** ⇒ ⇒ 还原后 sha256 `447038124A082D3EB0269DD1952C84F3CF63FC6241A2D2B29E200FAAB4BEF935` **逐字一致** ⇒ ⇒ 「改错了会红」是**读数**，不是推测。

④ **⚠️ 自曝两处（这一刀真正的收获）** ——
　❶ **第一次全量跑出来的红不是测试红，是编译红**：`flutter test` 第一次跑 exit 1、**48 个测试文件加载失败** ⇒ ⇒ 根因是本刀中途那一版把 `ref.read(a2uiAgentServiceProvider)` 写进了 `ChatNotifier` —— 而它是个 `StateNotifier` ⇒ ⇒ **里面没有 `ref`** ⇒ ⇒ 那**不是「测试失败」，是编译不过** ⇒ ⇒ 修法是**构造注入**（`ChatNotifier` 收 `a2uiAgentService`，provider 侧注入）⇒ ⇒ `flutter analyze` **0 error** ⇒ ⇒ 「48 红」其实只是**一条编译错** ⇒ ⇒ **红的含义要先验，别急着归因**（差点把它记成「本刀引入了 48 处回归」）。
　❷ **第二次全量跑直接卡住，而根因不是测试**：那一轮**19 分钟 CPU 纹丝不动**（9.30 s ／ 4.70 s 两次采样**逐字相同**）、**没有任何 `flutter_tester` 进程** ⇒ ⇒ 「卡死」和「测试挂死」**长得一模一样** ⇒ ⇒ 但根因是 `flutter test` 隐式做的那步 **`pub get`**（`pubspec.yaml`／`pubspec.lock` 被兄弟在飞面动过 ⇒ ⇒ 包配置要重解析 ⇒ ⇒ 网络解析卡在那儿）⇒ ⇒ 加 `--no-pub` ⇒ ⇒ 单文件 **9/9 秒过**、全量 12 秒跑到 +173 ⇒ ⇒ **先看 CPU 有没有涨**，再判断是不是测试挂死 ⇒ ⇒ 这一格若不量 CPU，就会被写成「全量跑挂死」这种**假结论**。

　❸ **尺子自己也会骗自己（本刀第三次撞上同一族）**：落笔脚本里「数一数本条占号出现几次」那句我写成了正则 ⇒ ⇒ 正则里的 `+` 是**量词**不是字面 ⇒ ⇒ 它匹配的是「U37A2」⇒ ⇒ 数出来是 **0** ⇒ ⇒ 那道自检本来会**误报**「声明不是 2 次」⇒ ⇒ 幸好它偏在**误报**那一侧（宁红勿绿）⇒ ⇒ 改成**逐字数**（`split().length-1`）⇒ ⇒ **不经正则** ⇒ ⇒ 通用形态：**要数「带符号的码」就别用正则**（`+` 是元字符）⇒ ⇒ 同一族还有上一刀那条「词元是别个标识符的子串」⇒ ⇒ 两道都指向同一件事：**尺子要自己证明自己咬得动**。

⑤ **⚠️ 仍然欠着的** ——
　❶ **真机那一格仍空**（设备未授权）⇒ ⇒ 「手机上真能画出这块面」**未验**（不许说「真机已验证」）。
　❷ **真上游仍打不动**（无 key ⇒ 官方 401）⇒ ⇒ 官方**服务端**那一格没法在官方服务上验。
　❸ **A2UI 仍然没有消息流／流式原语** ⇒ ⇒ 会话流仍归 AG-UI ⇒ ⇒ 这条分界本刀**没有**动。
　❹ 桌面端那条**跨端措辞漂移**红（桌面「端脑这次没有画界面。」vs 移动「大脑这次没有画界面。」）⇒ ⇒ **两端文案都在别人在飞面** ⇒ ⇒ **只报告不代修**。
　❺ `check-secret-plaintext` 指的那笔（`app_config_service.dart` **明文存** admin token ＋ shadow key）**仍是真债** ⇒ ⇒ 修法是「搬进钥匙环」⇒ ⇒ 依赖与迁移决定，本刀**不猜**。
　❻ 本刀**未提交** ⇒ ⇒ `check-replacement-chars`（**只读提交树面**）仍红 ⇒ ⇒ 「这一刀已修好」只在**工作树面**成立。
　❼ 移动端**端点图**那一格：客户端端点映射表是**闸生成的产物**，而 AG-UI 那条路径在客户端是**动态拼出来**的（`'/shadow/v1/conversations/' + id + '/ag-ui:stream'`）⇒ ⇒ 生成器**抓不到它** ⇒ ⇒ **不手改生成物**（手改会被下一次生成覆盖）⇒ ⇒ 端点那一格改记在**判定表**（父仓矩阵文档）上。

⑥ **⚠ 圈码：本条占 U+37A2（㞢）** —— 落笔前**逐字重扫**六本账本（父仓／移动端／桌面端／端脑／海马体／前额叶）⇒ ⇒ 移动端**工作树面**水位 U+379F、**提交树面**水位 U+3782 ⇒ ⇒ **提交树面也零命中**（前额叶那本**不占号** ⇒ ⇒ 它不是这套圈码账本制）⇒ ⇒ 取 **U+37A1**（父仓）／**U+37A2**（移动端）／**U+37A3**（端脑）／**U+37A4**（桌面端）—— 四枚**互不相同**、各自高于自己那一本的水位 ⇒ ⇒ 字形由 `String.fromCodePoint()` 生成，**不手打**。

**Updated**: 2026-11-17 (㞥 **「聊天记录里的图片，长按 ⇒ ⇒ **存进相册**／**分享给微信** —— 而这一刀真正的收获是：**「分享成功」其实有三种**（真交到微信了／走了系统分享面板／压根没做成）⇒ ⇒ **三种必须说三句不同的话**，说错一句就是**失败长得像成功**」** —— 承影仓 U+37A1（㞡）条（AG-UI／A2UI 那一族）＋ 承端脑 U+3796（㞖）条（出图路由那一族），本条记**取证**、**落点**、**三种分享**、**判据与真变异**、**自曝一处**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-17 | authority=measured | scope=project | source=用户指令逐字（「聊天记录中的图片长按需要支持保存到相册或者分享到微信」） ｜ 改动：移动端（**新** `lib/services/media/media_actions.dart` ＋ **新** `lib/widgets/chat/image_action_sheet.dart` ＋ **新** `android/app/src/main/kotlin/com/ibloc/shadow/media/MediaActionsBridge.kt` ＋ **新** `android/app/src/main/res/xml/file_paths.xml` ＋ **改** `android/app/src/main/AndroidManifest.xml`（FileProvider ＋ `<queries>` ＋ `WRITE_EXTERNAL_STORAGE`）＋ **改** `android/app/src/main/kotlin/com/ibloc/shadow/MainActivity.kt` ＋ **改** `lib/widgets/chat/tool_call_card.dart`／`message_bubbles.dart`／`local_chat_view.dart` ＋ **改** `lib/l10n/app_zh.arb`／`app_en.arb`（8 键）＋ `lib/generated/l10n/*`（重生成）＋ **改** `lib/providers/chat_provider.dart`（**修兄弟在飞面的编译断点**，见 ⑥❶）＋ **新** `test/widget/image_action_sheet_test.dart`（6 条））｜ 读数：新增判据 **6/6 绿** ＋ **两道真变异各当场红**（❶ 失败也说成功 ⇒ ⇒ **恰好 1 条红**；❷ 通道打到了但字节没带过去 ⇒ ⇒ **恰好 1 条红**）＋ 还原后 sha256 `755C85C8…E7E8D5`／`FB56CFF3…64E7934` **逐字一致** ＋ 移动端全量 `flutter test --concurrency=1` **1117 过 / 13 跳 / 0 红** ＋ `flutter analyze` **0 error / 0 warning**（61 条**存量** info）＋ Gradle **BUILD SUCCESSFUL** ｜ 闸：相关闸 **10 道**：**7 绿**（i18n-key-completeness／mobile-test-assertions／mobile-a11y-contract／jni-surface／legacy-residue／state-surface／yaml-valid）／**3 红** ⇒ ⇒ `check-replacement-chars`（**存量债**：3 处全在别人在飞的文件，**零命中本刀文件**）／`check-failure-masking`（**6 处落点全在别人在飞的文件**，**零命中本刀文件**）／`check-ledger-codepoints`（**工作树面 2 条红**＝`enum-mismatch`：影仓与桌面端都写着「移动端 → U+37A2」⇒ ⇒ **移动端那本还没落笔** ⇒ ⇒ 兄弟那条在飞面 ⇒ ⇒ **本刀不代修**） | status=active | supersedes=none

① **⚠️ 取证：聊天里的图之前是「只读渲染」** —— ❶ 工具产出的那张图（`generate_image` 的 base64）与用户自己发进来的那张（磁盘上的文件）⇒ ⇒ 两处都**只渲染、不给任何出口** ⇒ ⇒ 「翻回聊天记录把那张图存下来」是**死路** ⇒ ⇒ 这一格不是「功能少」，是**图出了聊天记录就找不回来了**。
　❷ ⚠️ **这两个动作没法「两端各写一份」**：存进系统相册要 MediaStore、分享给微信要 `ACTION_SEND` ⇒ ⇒ 都是**操作系统**的动作 ⇒ ⇒ 只有 Android 宿主能做 ⇒ ⇒ 桌面端压根没有这两样东西 ⇒ ⇒ 本刀**只动移动端** ⇒ ⇒ 移动端账本占一枚，父仓不占。

② **✅ 落点（四层）** ——
　❶ **宿主那一侧**：**新** `MediaActionsBridge.kt` —— `saveToGallery`：API≥29 走 MediaStore ＋ **`IS_PENDING`**（写完才翻成 0 ⇒ ⇒ 别的 App 不会扫到半张图）；API≤28 走 legacy 外部存储目录、**先查权限**（没有就**响亮失败** `permission_denied`）／`shareToWeChat`：写进 `cacheDir/shared` ⇒ ⇒ `FileProvider` 换 `content://` ⇒ ⇒ `ACTION_SEND` ＋ **`setPackage("com.tencent.mm")`**；另有 `sanitizeFileName`／`mimeOf`。
　❷ **接线（清单与入口）**：`AndroidManifest.xml` 加 `FileProvider` ＋ **新** `res/xml/file_paths.xml`（`<cache-path name="shared" path="shared/">`）＋ `<queries><package android:name="com.tencent.mm"/></queries>`（Android 11+ 包可见性 ⇒ ⇒ 不声明就**看不见微信**）＋ `WRITE_EXTERNAL_STORAGE` 限 `maxSdkVersion=28`；`MainActivity.kt` 起 `com.ibloc.shadow/media_actions` 通道。
　❸ **客户端那一侧**：**新** `lib/services/media/media_actions.dart` —— `MediaActions`（**通道可注入** ⇒ ⇒ 判据能造假通道；`MediaActionResult{ok,code,message,viaWechat}` ⇒ ⇒ **失败带着原因出来**；`imageFileName`／`imageExtensionOf` 按**字节魔数**认 PNG／JPEG／WebP）＋ **新** `lib/widgets/chat/image_action_sheet.dart`（毛玻璃菜单：保存到相册／分享到微信／取消；`LongPressImage` 把长按接上；`runImageAction` 负责**说真话**；`showImageActionsForFile` 管**磁盘文件**那一路）。
　❹ **接线（界面）**：`tool_call_card.dart` 里工具产出的那张图 ⇒ ⇒ 换成 `LongPressImage`；`message_bubbles.dart` 的 `ImageMessageBubble` 加 `onLongPress`；`local_chat_view.dart` 把用户自己那张图接到 `showImageActionsForFile`。

③ **⚠️ 这一刀真正的收获：「分享成功」有三种，三种必须说三句不同的话** ——
　❶ **压根没做成**（写盘失败／没权限）⇒ ⇒ 界面说「**保存失败：…**」⇒ ⇒ **不许**说「已保存」（相册里其实没有那张图）。
　❷ **成了，但走的是系统分享面板**（没装微信 ⇒ ⇒ 原生把 `wechat=false` 带回来）⇒ ⇒ 界面说「**没检测到微信，已打开系统分享**」⇒ ⇒ **不许**说「已分享到微信」（微信**根本没收到**）。
　❸ **真交到微信了** ⇒ ⇒ 界面说「已分享到微信」。
　⇒ ⇒ 三句都长得像「分享」⇒ ⇒ 只钉前两种就够（第三种是默认分支）⇒ ⇒ **判据必须分别钉**。

④ **⚠️ 几个容易踩空的形状（都踩过）** ——
　❶ **`file://` 分享给微信在 Android 7+ 会炸**（`FileUriExposedException`）⇒ ⇒ 必须 `FileProvider` 换 `content://` ⇒ ⇒ `file_paths.xml` 少一行就分享不出去。
　❷ **MediaStore 写完不把 `IS_PENDING` 翻成 0** ⇒ ⇒ 图库里那张图**永远不出现**（还是半成品）⇒ ⇒ 写完必须翻牌。
　❸ **扩展名一律 `.jpg`** ⇒ ⇒ 云上游给的是 JPEG、**本地腿**给的是 PNG ⇒ ⇒ 一律 .jpg ⇒ ⇒ 相册里出现「扩展名是 jpg、内容是 png」⇒ ⇒ 有些图库**认不出**（用户看到「打不开」）⇒ ⇒ 按**字节魔数**认。
　❹ **Android 11+ 不声明 `<queries>` 就看不见微信** ⇒ ⇒ `setPackage` 分享会**静默**落到系统面板 ⇒ ⇒ 那一格的表现是「像回落、不是失败」⇒ ⇒ `wechat=false` 这个字段就是为它准备的。
　❺ **那张图可能已经被系统清掉**（App 缓存）⇒ ⇒ 读不到就响亮说「这张图已经读不到了」⇒ ⇒ **不假装有图**（弹出个空菜单更让人困惑）。

⑤ **✅ 判据与真变异（绿不算数）** ——
　❶ **6 条**：长按 ⇒ ⇒ 弹出那两项／点「保存到相册」⇒ ⇒ **真的打到了宿主那一侧（带字节）**／宿主说失败 ⇒ ⇒ 界面说「保存失败：…」且**不许**说「已保存」／`wechat:false` ⇒ ⇒ 界面说「没检测到微信…」且**不许**说「已分享到微信」／工具卡片里的那张图**带上了长按**（接线那一格）／扩展名按魔数来。
　❷ ⚠️ **通道可注入是这一刀的关键**：不注入的话，判据只能验到「按钮画出来了」⇒ ⇒ 那是**假绿**；注入之后才钉得住「点了菜单项 ⇒ ⇒ 真的打到了宿主那一侧」。
　❸ **真变异两道，各当场红**：❶ 把失败分支改成「失败也不出声」（说成功）⇒ ⇒ **恰好 1 条红**（诚实性那条：`Expected: no matching candidates / Actual: Found 1 widget with text "已保存到相册"`）⇒ ⇒ 其余 5 条仍绿 ⇒ ⇒ 那 5 条各自钉的是**别的**形状、不是这一条的复本；❷ 通道打到了但**字节没带过去** ⇒ ⇒ **恰好 1 条红**（带字节那条：`Actual: <null>`）⇒ ⇒ 其余 5 条仍绿。
　❹ 还原后 sha256 **逐字一致**（`755C85C8…E7E8D5`／`FB56CFF3…64E7934`）⇒ ⇒ 两道变异**没有**留下残迹。

⑥ **⚠️ 自曝一处：本刀动了一个别人的在飞文件** ——
　❶ 兄弟在 `chat_provider.dart` 里写了 `ref.read(a2uiAgentServiceProvider)` ⇒ ⇒ 但 `ChatNotifier` 是 `StateNotifier`（**没有 ref**）⇒ ⇒ 整个移动端**编译不过**（`compileFlutterBuildDebug` 直接挂）⇒ ⇒ 连「读数」都拿不到。
　❷ 本刀**没有**把那一格改成 provider（那是**兄弟的设计**）⇒ ⇒ 只把它**接好**：`ChatNotifier` 加一个可注入的 `A2uiAgentService?` ＋ `chatProvider` 那里 `ref.watch(a2uiAgentServiceProvider)` 递进来 ⇒ ⇒ **兄弟那一格的意思一个字没改**（还是「取那个服务」）⇒ ⇒ 但**本刀动了别人在飞的文件** ⇒ ⇒ 记账写明（他推的时候这一处会一起带上）。

⑦ **⚠️ 仍然欠着的** ——
　❶ **真机那一格仍空**（设备未授权）⇒ ⇒ 「手机上长按真能存进相册、真能拉起微信」**未验**（不许说「真机已验证」）。
　❷ **微信那一格没在真机验过** ⇒ ⇒ `setPackage("com.tencent.mm")` 能不能被目标机的微信接住，取决于对方的 Intent 过滤器 ⇒ ⇒ 未验 ⇒ ⇒ 那一格最坏的表现是「点了没反应」⇒ ⇒ **待真机取证**。
　❸ **API ≤ 28 那一档没在旧机验过**（legacy 分支写了，但没跑过）。
　❹ **用户自己发进来的那张图（磁盘文件那一路）只到「接线」** ⇒ ⇒ `showImageActionsForFile` 那一格**没有直接判据**（只钉了工具卡片那一路的接线）⇒ ⇒ **缺口写在这里**，不许当成「钉住了」。
　❺ **A2UI 面里出的图没接长按**（工具卡片那一路接了；A2UI 面那一路没接）。
　❻ **本刀未提交** ⇒ ⇒ 台账这条也未进提交 ⇒ ⇒ `check-ledger-codepoints` 那 2 条红**会跟着进提交**（那是兄弟那条的缺口，不是本刀的）。
　❼ 闸的账：`check-replacement-chars`／`check-failure-masking` **仍是红的** ⇒ ⇒ **存量债**（零命中本刀文件）⇒ ⇒ 不代修、不销账。

⑧ **⚠ 圈码：本条占 U+37A5（㞥）** —— 落笔前**逐字重扫全树 63 本账本**（Node 逐字读；⚠️ PowerShell 管道会把方块字读成 `?` ⇒ ⇒ 那是**假零**）⇒ ⇒ `㞥` **全树 0 命中** ⇒ ⇒ ⚠️ **为什么不是 U+37A2**：影仓 U+37A1（㞡）条（AG-UI／A2UI 那一族）**已经枚举**「移动端 → U+37A2」，而移动端那本**还没落笔**（`lib/agui/a2ui_activity.dart` 已经在工作树里，账还没写）⇒ ⇒ 那一枚**不是本刀的** ⇒ ⇒ 本刀**让开** ⇒ ⇒ 取 **U+37A5**（移动端）—— 高于本账本水位 U+379F、让开 U+37A0~U+37A4（那一族的四枚）⇒ ⇒ 字形由 `String.fromCodePoint()` 生成，不手打。

**Updated**: 2026-11-17 (㞝 **「移动端那一笔老债 —— **端脑把 A2UI 载荷发成 JSON 字符串时，客户端静默跳过**（界面上什么都没有，**也不报错**）；而桌面端同一件事**已经**会出声 ⇒ ⇒ 两端不一致 ⇒ ⇒ 一致地修：**都拒收，但都说真话**」** —— 承影仓 U+3797 条（A2UI 升官方 v1.0 那一族）＋ 用户指令逐字（「及时清理老的技术债务」），本条记**落点**、**为什么修在客户端而不是端脑**、**判据与真变异**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-17 | authority=measured | scope=project | source=用户指令逐字（「及时清理老的技术债务」）＋ 影仓 U+3797 条（A2UI 升官方 v1.0 那一族） ｜ 改动：移动端（**改** `lib/services/a2ui/a2ui_surface_events.dart`（**新** `hasStringA2uiPayload()`）＋ **改** `lib/services/a2ui/a2ui_agent_service.dart`（`_run()` 里字符串载荷 ⇒ `_reportFailure`）＋ **改** `test/support/a2ui_fixture.dart`（**新** `a2aEventWithRawData()`／`a2uiSseOf()`／`a2uiFixtureEventsWithStringPayload()`）＋ **新** `test/widget/a2ui_payload_shape_test.dart`（4 条））｜ 读数：新增判据 **4/4 绿**（对象载荷不报警／字符串载荷认得出／服务层响亮报错／正常载荷不误伤）＋ **真变异**（拆掉服务层那一格）⇒ ⇒ **恰好 1 条红**、其余 3 条仍绿 ⇒ ⇒ 还原后 sha256 `19B90F50FDDAF72E…` **逐字一致** ／ 移动端全量 `flutter test`（并发度 1）**1102 过 / 13 跳 / 0 红**（上一刀是 1098 ⇒ ⇒ **多 4** ⇒ ⇒ 正是这 4 条）｜ 闸：影仓 **63 道闸全跑：51 绿 / 9 红 / 3 判不了 / 0 超时** ⇒ ⇒ 余下 9 道红**零命中本刀** | status=active | supersedes=none

① **✅ 落点** ——
　❶ **生产代码**：`lib/services/a2ui/a2ui_surface_events.dart` **新** `hasStringA2uiPayload()`（认「A2A 事件里的载荷是**字符串**」这件事）＋ `lib/services/a2ui/a2ui_agent_service.dart` 的 `_run()` 里检出字符串载荷 ⇒ ⇒ `_reportFailure('端脑把 A2UI 载荷发成了 JSON 字符串（官方 v1.0 要求是对象）')` ⇒ ⇒ **错误原因上屏**（只 `_logger.warning` 的话 ⇒ ⇒ 界面上还是「已连接，但端脑这次没给出界面」⇒ ⇒ **失败长得像成功**）。
　❷ **判据**：`test/support/a2ui_fixture.dart` **新**三个助手（`a2aEventWithRawData()`／`a2uiSseOf()`／`a2uiFixtureEventsWithStringPayload()`）＋ **新** `test/widget/a2ui_payload_shape_test.dart`（4 条：对象载荷**不**报警／字符串载荷**认得出**／服务层**响亮报错**／正常载荷**不误伤**）⇒ ⇒ **4/4 绿**。

② **⚠️ 为什么修在客户端、而不是端脑** ——
　❶ 端脑那侧**已经**是官方 v1.0 产出面（官方形状是**对象**）⇒ ⇒ 字符串载荷**只可能**来自「有人把载荷序列化成了字符串」⇒ ⇒ 那正是上一刀自曝的**三处「失败长得像成功」**之一（A2A 信封里的载荷写成 JSON 字符串 ⇒ ⇒ 客户端提取器只认 `Map` ⇒ ⇒ **整条跳过**）⇒ ⇒ 端脑侧**现在**是对的。
　❷ 但**客户端不能因此就假装没看见** ⇒ ⇒ 「上游说了假话」这件事**必须让用户看见**（哪怕那不是客户端的错）⇒ ⇒ 否则这一格永远是「界面上什么都没有，也不报错」⇒ ⇒ **失败长得像成功**。
　❸ ⚠️ **两端必须一致**：桌面端的 `extractA2uiMessages` **已经**会 push warning（**不是**静默吞）⇒ ⇒ 若移动端继续静默 ⇒ ⇒ 就是**跨端宽严不一致**⇒ ⇒ 正确做法是「**都拒收，但都说真话**」⇒ ⇒ 本刀把移动端**对齐到桌面端那侧**。

③ **✅ 真变异（绿不算数）** —— 拆掉服务层那一格（让字符串载荷回到静默跳过）⇒ ⇒ **恰好 1 条红**（「服务层响亮报错」那条）⇒ ⇒ 其余 3 条**仍绿** ⇒ ⇒ 说明那 3 条各自钉的是**别的**形状（认得出／不报警／不误伤），**不是**服务层那一条的复本 ⇒ ⇒ 还原后 sha256 `19B90F50FDDAF72E…` **逐字一致**。

④ **⚠️ 仍然欠着的** ——
　❶ **真机那一格仍空**（设备未授权）⇒ ⇒ 「手机上真能画出这块面」**未验**。
　❷ `check-secret-plaintext` 指的那笔（`app_config_service.dart` **明文存** admin token ＋ shadow key）**是真债** ⇒ ⇒ 修法是「搬进钥匙环」⇒ ⇒ 依赖与迁移决定，本刀**不猜**。
　❸ 跨端措辞漂移那条（桌面「端脑这次没有画界面。」vs 移动「大脑这次没有画界面。」）**两处都在别人在飞面** ⇒ ⇒ **只报告不代修**。
　❹ 端脑那台设备上「载荷被发成字符串」的**真因**（谁发的）**未定位** ⇒ ⇒ 客户端这侧只能做到「**认出它并出声**」。
　❺ 本刀的移动端全量数字是**编译级＋判据级** ⇒ ⇒ 「真机上那张面画得出来」那一格**仍然空着**。

⑤ **⚠ 圈码：本条占 U+379D（㞝）** —— 落笔前**逐字重扫**六本账本（父仓／移动端／桌面端／端脑／海马体／前额叶）⇒ ⇒ 父仓水位 U+379A、端脑水位 U+379B ⇒ ⇒ **两枚都是兄弟会话刚占的** ⇒ ⇒ 取 **U+379C**（父仓）／**U+379D**（移动端）／**U+379E**（端脑）／**U+379F**（桌面端）—— 四枚**互不相同**、各自高于自己那一本的水位、全局零命中 ⇒ ⇒ 字形由 `String.fromCodePoint()` 生成，不手打。

**Updated**: 2026-11-17 (㞘 **「移动端换官方 A2UI SDK ＋ **把 GenUI／Agent2UI 那套旧名彻底换掉** —— `genui`／`genui_a2ui` 退场（官方点名弃用），`a2ui_core` ＋ `a2ui_flutter` 上位；随后**两轮改名**把目录、类、provider、判据文件名、i18n 键、用户可见文案一并换成官方 A2UI 命名（**功能零影响，名字不再骗人**）；这一刀自曝**两处**客户端上的「失败长得像成功」」** —— 承影仓 U+3797 条（A2UI 升 v1.0 那一族），本条记**落点**、**自曝两处**、**判据与读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-17 | authority=measured | scope=project | source=影仓父仓 U+3797 条（A2UI 升 v1.0 那一族） | 改动：移动端（**改** `pubspec.yaml`（去 `genui`／`genui_a2ui` ⇒ 加 `a2ui_core ^0.7.0` ＋ `a2ui_flutter ^0.3.0`）＋ `lib/services/a2ui/shadow_catalog.dart`＋`a2ui_surface_events.dart`＋`shadow_key_sse_transport.dart`＋`a2ui_agent_service.dart` ＋ `lib/widgets/chat/a2ui_view.dart`＋`a2ui_inline_block.dart` ＋ 八个 A2UI 判据文件（**迁移**，一个没删）＋ **新** `test/support/a2ui_fixture.dart` ＋ **新** `test/widget/a2ui_catalog_contract_test.dart` ＋ **改** `lib/providers/a2ui_provider.dart`（三处注释的**依据**从**已删除的 `genui_a2ui`／`genui-0.7.0`** 换成**我们自己那份传输层** ⇒ ⇒ 注释不再拿**不存在的包**当依据）＋ **改名两轮**（目录／类／provider／判据文件名／i18n 键／用户可见文案）＋ **改** `AGENTS.md` 现状树与 `README.md` 的**旧名条目**）｜ 读数：改名后全量 `flutter test`（并发度 1）**1098 过 / 13 跳 / 0 红**（与改名前**逐数相同** ⇒ ⇒ 零回归）／ `flutter analyze --no-pub` **0 error / 0 warning**（61 条存量 info）／ A2UI 家族合跑 **63 过 / 0 红** ／ 新增目录契约判据 **5 过** ／ 仓里 i18n 对账闸 **exit 0**（被引用键 1097 个，zh 1640／en 1640，0 问题）｜ 闸：改名后复跑 `check-failure-masking`（**6 处新增落点分布在 5 个文件**，全在别人在飞的范围，**零命中**本刀改名触及的文件）／ `check-replacement-chars`（红 1 ＝ **存量债** `scripts/lib/commit-revert-selftest.mjs`，零命中本刀文件）／ 移动端 legacy 闸 **残留 0 处** ／ **标识符层** `genui`／`agent2ui` **零命中**（`lib/` ＋ `pubspec.yaml` 里那 11 处**全是故意留的注释**） | status=active | supersedes=none

① **✅ 落点（生产代码四改 ＋ 两 widget ＋ 依赖换血 ＋ 两轮改名）** —— ❶ **依赖**：`pubspec.yaml` 去掉 `genui`／`genui_a2ui`（官方明确弃用）⇒ ⇒ 换 `a2ui_core ^0.7.0` ＋ `a2ui_flutter ^0.3.0`（`json_schema_builder` 抬到 `^0.1.7`）⇒ ⇒ lockfile 里零 genui。❷ **目录**（`lib/services/a2ui/shadow_catalog.dart`）：官方 `CatalogImplementation` ＋ 自建两个组件（`TaskCard`／`AgentStatusIndicator`）⇒ ⇒ **status 五档**（pending／in_progress／completed／cancelled／overdue）、**priority 三档**、`AgentStatusIndicator.status` 五档（idle／thinking／executing／error／unknown）⇒ ⇒ **枚举少一档 ⇒ 官方 SDK 校验会拒掉整条消息 ⇒ 界面「什么都没有」**。❸ **提取**（`a2ui_surface_events.dart`）：v1.0 消息从 `parts[].data` 里挖（旧形状**另外**检出，不静默混过去）＋ 纯文本 part ＋ 可画 surface id 名单。❹ **传输**（`shadow_key_sse_transport.dart`）：自写 HTTP＋SSE（官方 SDK 只给协议栈，不给传输）⇒ ⇒ 带 `X-Shadow-Key`／`X-Admin-Token`／`Accept-Language`／`X-A2A-Extensions`（v1.0 URI）⇒ ⇒ **空值绝不下发**。❺ **服务**（`a2ui_agent_service.dart`）：官方 `MessageProcessor<ComponentImplementation>`（**两个目录都注册**：官方基础 ＋ 自建）＋ `defaultVersion: v1_0` ＋ `reportErrorsOnly: true` ＋ surface 增删订阅（**每次发新的 List**，因为 `List == List` 是引用比较）＋ **旧形状 ⇒ 响亮报错**。❻ **两个 widget**：`GenUiSurface` ⇒ 官方 `A2uiSurface(surface:)`；找不到 surface 就画空白（不许画假界面）。❼ **两轮改名（SDK 身份层 ＋ 功能层）** —— ❶ **身份层**：`lib/services/genui/` ⇒ `lib/services/a2ui/`（`gen_ui_agent_service.dart` ⇒ `a2ui_agent_service.dart`）、`lib/providers/genui_provider.dart` ⇒ `lib/providers/a2ui_provider.dart`、`GenUIAgentService` ⇒ `A2uiAgentService`、`genUIAgentServiceProvider` ⇒ `a2uiAgentServiceProvider`；❷ **功能层**：`Agent2UIView`／`Agent2UIPanel`／`Agent2UIAnswerState`／`Agent2UIInputBar` ⇒ `A2uiView`／`A2uiPanel`／`A2uiAnswerState`／`A2uiInputBar`、`useAgent2UIModeProvider` ⇒ `useA2uiModeProvider`、`lib/widgets/chat/agent2ui_{view,panel,answer_state}.dart` ⇒ `a2ui_*.dart`、`test/widget/agent2ui_{coexist,empty_state}_test.dart` ⇒ `a2ui_*.dart`、七个 i18n 键（`agent2uiReady`／`agent2UI`／`agent2uiNoConnection`／`agent2uiWaiting`／`agent2uiNoSurface`／`agent2uiSurfaceHint`／`askAgent2UI`）⇒ `a2ui*`，**用户可见文案**「Agent2UI 就绪」→「A2UI 就绪」、「Agent2UI Ready」→「A2UI Ready」、标签「Agent2UI」→「A2UI」⇒ ⇒ **旧文件全走回收站**（不留残影）⇒ ⇒ **故意保留**的：`lib/providers/a2ui_provider.dart` 里引用**已弃用** `genui_a2ui`／`genui-0.7.0` 的注释（那三处**就是**「旧依据为何作废」的说明，删掉反而会说谎）＋ `lib/services/a2ui/shadow_key_sse_transport.dart` 里「当初照抄官方 `genui-0.7.0` 的 SSE 解析」那行**出处**。

② **⚠️ 自曝两处（worker 交付时点名 ⇒ 本刀同刀销掉）** ——
　❶ **协议层的错只进日志** ⇒ ⇒ 官方 SDK 的校验错只走 `model.onError` 一个出口 ⇒ ⇒ 客户端只 `_logger.warning` ⇒ ⇒ **界面上是「已连接，但端脑这次没给出界面」** ⇒ ⇒ **失败长得像成功**。⇒ ⇒ 改成 `_reportFailure`（`lastError` ＋ 错误原因上屏）⇒ ⇒ 并且 `_run()` 里**协议层报错就不许再报「已连接」**。
　❷ **同名 surface 的第二轮被官方 SDK 拒收** ⇒ ⇒ v1.0 **不许**同一个面被重复 `createSurface`（v0.8 那个「重复创建 ⇒ 再触发一次 SurfaceAdded」的机制没了）⇒ ⇒ 而 `sendMessage` 已把上一轮名单清空 ⇒ ⇒ **那一轮界面上「没有界面」**。⇒ ⇒ 客户端在每轮开始时把上一轮的面**从模型里删掉**（`model.deleteSurface(id)`）⇒ ⇒ 同名两轮都拿得到面。
　❸ ⚠️ **删面有两个坑（都踩过）**：❶ `deleteSurface` 会触发 `onSurfaceDeleted` ⇒ ⇒ 回调里会把名单**改掉** ⇒ ⇒ **不能一边遍历一边改**（并发修改异常，实测 5 条判据当场红）⇒ ⇒ 先复制再删；❷ 那次回调还会**再发一次空列表** ⇒ ⇒ 「空列表＝这一轮开始了」会有第二种含义 ⇒ ⇒ 清轮时**抑制**那次发送。

③ **✅ 判据与读数** —— ❶ **依赖换血**：`genui`／`genui_a2ui` 退场（官方点名弃用）⇒ ⇒ 换 `a2ui_core ^0.7.0` ＋ `a2ui_flutter ^0.3.0`（`json_schema_builder` 抬到 `^0.1.7`）⇒ ⇒ lockfile 里零 genui。❷ **判据迁移**：八个 A2UI 判据文件**全迁完**、**一个没删**（`chat_provider`／`capability_grants`／`capability_modes_e2e`／`chat_token_stats`／`chat_message_actions`／`mobile_session_switch`／`conversation_draft`／`mobile_conversation_contract`）＋ 另两个同类文件 ⇒ ⇒ 断言尽量**一字不改**（靠 `aguiSentText`／`aguiFramesFromStreamEvents` 翻译形状）⇒ ⇒ 钉的机制一个没变 ⇒ ⇒ A2UI 家族合跑 **63 过 / 0 红**。❸ **两处客户端债（同刀销掉，worker 交付时点名）**：协议层的错**只进日志** ⇒ ⇒ 界面看着像「没给出界面」⇒ ⇒ 改成 `_reportFailure`（`lastError` ＋ 错误原因上屏）＋ `_run()` 里协议层报错**不许再报「已连接」**；同名 surface 的第二轮**被官方 SDK 拒收** ⇒ ⇒ 每轮开始 `model.deleteSurface(id)` 删掉上一轮的面 ⇒ ⇒ 删面两个坑也踩过（`onSurfaceDeleted` 回调里改名单 ⇒ **并发修改异常**，实测 5 条判据当场红 ⇒ ⇒ 先复制再删；那次回调还会**再发一次空列表** ⇒ ⇒ 清轮时抑制那次发送）⇒ ⇒ 对应两条「钉现状」的判据已翻成「必须报出来」。❹ **本刀补的目录契约判据（5 条，绿）**：发布目录契约 `a2ui/catalogs/v1/catalog.json` 与移动端**在代码里注册**的那份目录**逐字一致**（catalogId／协议版本／组件集合／属性集／必填集／三档枚举）⇒ ⇒ 且它**接受**端脑真字节里的每一个业务组件 ⇒ ⇒ **这份「发布出去的契约」不再是一份没人验的声明**。❺ **全量**：**1098 过 / 13 跳 / 0 红** ⇒ ⇒ 零红。❻ **改名读数（零回归）**：改名后全量 `flutter test`（并发度 1）**1098 过 / 13 跳 / 0 红** ⇒ ⇒ **与改名前逐数相同**（两轮改名**零回归**）／ `flutter analyze --no-pub` **0 error / 0 warning**（61 条存量 info ＝ 存量 baseline）／ 仓里 i18n 对账闸 `check-i18n-key-completeness.mjs` **exit 0**（被引用键 1097 个，zh 1640／en 1640，**0 问题** ⇒ ⇒ arb ↔ 生成物 ↔ 两语言**对账通过**）／ 移动端 legacy 闸 **残留 0 处** ／ 改名后复跑两道闸：`check-failure-masking` 那 **6 处新增落点分布在 5 个文件**（`MemoryStorageCard.tsx` 两处／`agui/client.ts`／`documentsClient.ts`／`neuron_download_sheet.dart`／`storage_migration_dialog.dart`）**全在别人在飞的范围** ⇒ ⇒ **零命中**本刀改名触及的文件；`check-replacement-chars` 红 1 ＝ **存量债** `scripts/lib/commit-revert-selftest.mjs` ⇒ ⇒ **零命中**本刀文件。

④ **⚠️ 仍然欠着的** —— ❶ **真机那一格仍空**：手机嵌入式端脑那台设备未授权 ⇒ ⇒ 「手机上真能画出这块面」**未验**。❷ **不认识的 status 那一档**：v1.0 按目录 schema 校验 ⇒ `brand-new-status` 违反枚举 ⇒ ⇒ **整条 createSurface 被拒**（比落绿更响）⇒ ⇒ 但**错误只走 onError** ⇒ ⇒ 界面那一格现在会说「拒收了」而不是「不认识」——**语义差别**仍在。❸ **桌面端那一侧宽严不同**：它的 `extractA2uiMessages` **对象／字符串两种形状都收**，本仓**只收对象** ⇒ ⇒ 跨端一致性那一格仍开着（等桌面端那一刀收口）。❹ 本仓**没写台账之外的任何登记**（`agent-surface.json` 那条在父仓面）。❺ **✅ 命名残留已销（同一刀内做完两轮改名）** —— 原先记的是「`lib/services/genui/` 目录、`genui_provider.dart`、`GenUIAgentService`、`genUIAgentServiceProvider` **名字**还叫 GenUI，而**实现**已经是官方 SDK ⇒ ⇒ **功能零影响**，但**读代码的人会被名字骗**」⇒ ⇒ **两轮改名把它换掉了**（见 ① ❼）⇒ ⇒ **文档层**同刀清掉 6 处旧名（`AGENTS.md` 现状树 3 处 ＋ `CONVENTIONS` 依赖行 ＋ 「Planned」里那条**已完成**的 A2UI streaming ＋ `README.md` 2 处）⇒ ⇒ **空态判据里那条已过期的事实**（端脑「根本不产出 A2UI」）同刀订正（端脑自 2026-11-17 起**确实**产 v1.0，但「宣称就绪却永远空白」那个病**仍然成立** ⇒ ⇒ 那条判据**继续有效**）⇒ ⇒ ⚠️ **故意留着的**：`lib/` ＋ `pubspec.yaml` 里还有 11 处 `genui` 字样（3 在 `pubspec.yaml` 的弃用说明、3 在 `a2ui_view.dart`、1 在 `shadow_key_sse_transport.dart` 的**出处**、4 在 `a2ui_provider.dart`）⇒ ⇒ **全部是故意留的注释**（在说明「旧依据为何作废」／「SSE 解析当初照抄谁」）⇒ ⇒ **不是残留** ⇒ ⇒ 但**别让后来的人以为是残留** ⇒ ⇒ 这就是本条把它写下来的理由。

⑤ **⚠ 圈码：本条占 U+3798（㞘）** —— 落笔前**逐字重扫**五本账本 ⇒ ⇒ 本仓水位 U+3793 ⇒ ⇒ 取 **U+3798**（高于本仓水位、且与父仓／端脑／桌面三枚**互不相同**、全局零命中）⇒ ⇒ 字形由 `String.fromCodePoint()` 生成，不手打。⚠️ **本条在同日晚些时候被改写过一次**（两轮改名**并入本条** ⇒ ⇒ ④ ❺ 从「残留还在」改成「已销」＋ ① 补 ❼）⇒ ⇒ **码位不变**（U+3798）⇒ ⇒ 改写**没有**新增条目 ⇒ ⇒ 圈码自洽性不受影响。

**Updated**: 2026-11-17 (㞓 **「手机上的海马体这一格补上了 —— 但它**卡在两处**而不是一处：门（`/hippocampus/*` 是 auto 门 ⇒ 记忆面一个凭据头都不带 ⇒ 401）＋ 地址（记忆面指着一个**手机上永远没人监听**的端口 ⇒ 连接被拒）⇒ ⇒ 海马体建好了、路由挂上了、客户端照样读不到」** —— 承本仓 U+3782 条（移动端换线 AG-UI 那一族）与父仓 U+3792 条（海马体进包那一刀），本条记**落点**、**两处卡点**、**判据与真变异**、**读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-17 | authority=measured | scope=project | source=移动端全量单测 ＋ 三道真变异 ＋ 端脑门型表复核 | 改动：shadow-mobile（**改** `lib/providers/telencephalon_provider.dart` ＋ `lib/services/prefrontal_client.dart` ＋ `lib/services/encephalon/encephalon_mobile_provider.dart` ＋ `test/unit/prefrontal_client_endpoint_test.dart` ＋ **新** `test/unit/prefrontal_client_door_test.dart`） ｜ 读数：移动端全量 **1085 过 / 13 跳 / 0 红**（之前 1078 ⇒ ⇒ **+7**）＋ `flutter analyze` **No issues found** ＋ **3 道真变异各当场红**、还原后 **18/18 绿** ｜ 闸：影仓 **62 道脚本闸**：**绿 46 / 红 12 / 判不了 2 / 超时 2**（`check-commit-revert` **实测 104 s** ⇒ ⇒ 慢不是挂死；`check-gate-discipline` **存量挂死**）＋ 台账闸 **三个面零违规** ＋ 自检 **46/46**（本刀新加 R10 三条腿）＋ 演练腿全绿 | status=active | supersedes=none

① **⚠️ 取证：「记忆面读不到」有**两处**独立的因** —— ❶ **门**：端脑门型表有一条 `/hippocampus/*  *  auto` ⇒ ⇒ 读落**读门**（shadow key ∪ admin token）、写落**写门**（**只认** admin token）⇒ ⇒ 而**本仓的 `PrefrontalClient` 一个凭据头都不带** ⇒ ⇒ **401**。
　❷ **地址**：记忆面跟的是「用户配的那个端脑地址」⇒ ⇒ 而**移动端没有任何 UI 能改它**（`setConfiguredEndpoint` 在移动端**零调用方**；仓内注释自己写着「手机上永远没人监听 `localhost:60080`」「手机上必败」）⇒ ⇒ 它恒为 `null` ⇒ ⇒ 记忆面恒指 `http://127.0.0.1:60080` ⇒ ⇒ **连接被拒**。
　❸ ⇒ ⇒ 两处**各自独立地**让「读不到」看起来像「没有记忆」⇒ ⇒ 而**端脑那一侧把海马体编进去之后**，服务端其实已经就位 ⇒ ⇒ 这次是**客户端**欠了两步。

② **✅ 落点（三处 ＋ 一份新判据）** —— ❶ **门闩**（`lib/services/prefrontal_client.dart`）：`PrefrontalClient` 加 `_shadowKey` ＋ `_adminToken` ＋ `setShadowKey()` ＋ `setAdminToken()` ⇒ ⇒ `_request()` 里带上 `X-Shadow-Key` ／ `X-Admin-Token` ⇒ ⇒ **空值绝不下发**（塞空串头 ⇒ 401 且看不出原因 ⇒ ⇒ 那就是「失败长得像成功」的又一个形状）。
　❷ **地址**（`lib/providers/telencephalon_provider.dart`）：`TelencephalonState` 加 `memorySurfaceUrl` ／ `memorySurfaceKey` ／ `memorySurfaceAdminToken` ＋ 三个 getter（`memoryBaseUrl` ／ `memoryShadowKey` ／ `memoryAdminToken`）⇒ ⇒ **配置优先**（配了远端 ⇒ 仍指远端、用远端那把钥匙）⇒ ⇒ **没配 ⇒ 指本机内嵌端脑**（`mobile-memory` 档下它**带海马体**）⇒ ⇒ 内嵌大脑放手时**回到配置里那个**。
　❸ **接线**（`lib/services/encephalon/encephalon_mobile_provider.dart`）：`_pointClientsAtAgentSurface()` 在接管时把**内嵌端脑那把**门闩 ＋ admin token 递给记忆面 ⇒ ⇒ 与端脑面**同一台、同一把钥匙**。
　❹ **新判据**（`test/unit/prefrontal_client_door_test.dart`，**5 条**）：❶门闩真的发出去（断言**请求头**）／❷写操作带 admin token／❸空值**绝不下发**／❹接管时记忆面拿到内嵌那把 ＋ 地址跟本机／❺配了远端时**仍指远端**、用远端那把钥匙 ⇒ ⇒ 用仓内既有做法（`MockClient` 注入）⇒ ⇒ **不碰真网络**。

③ **⚠️ 一处差点踩坏的不变量** —— ❶ 「**两张面各归各位**」（2026-10-31 定的：端脑面归内嵌大脑、记忆面归配置）⇒ ⇒ 我第一版把门闩**写进 `state.connection`** ⇒ ⇒ 那就**夺走了端脑面的所有权** ⇒ ⇒ 既有判据（`telencephalon_endpoint_ownership_test.dart`）会红 ⇒ ⇒ 回退 ＋ 改成**记忆面单独一个地址事实**（`memorySurfaceUrl`）⇒ ⇒ 既有判据的语义（「配了远端就仍指远端」）**一字未改**，只**加**了两条新判据（「没配 ⇒ 指本机」「放手 ⇒ 回配置」）。

④ **✅ 判据与真变异** —— ❶ **3 道真变异各当场红**：**去掉 `X-Shadow-Key` 头** ⇒ ⇒ **2 条红**（❶❷）／**去掉 `X-Admin-Token` 头** ⇒ ⇒ **1 条红**（❷，精确命中）／**记忆面地址不跟本机** ⇒ ⇒ **3 条红**（❹ ＋ 两份既有判据）⇒ ⇒ 还原后 **18/18 绿** ＋ 零 `MUTATION-` 残留。
　❷ **移动端全量** `flutter test --concurrency=1` ⇒ ⇒ **1085 过 / 13 跳 / 0 红**（之前 **1078 过** ⇒ ⇒ **+7**）⇒ ⇒ `flutter analyze`（我改的三个文件 ＋ 新判据）**No issues found**。
　❸ **✅ 产物级真读数（服务端侧那一格已取）** —— `mobile-memory` 档交叉编译 **31m40s ／ error count 0** ⇒ ⇒ `.so` strip 后 **285.7 MB**（sha256 **37AE5F6C…CC3C0**）⇒ ⇒ **符号级差分**：新 `hippocampus_server` **5** ／ `hippocampus-server` **40** ／ `hippocampus-storage` **26** ／ `lance-core` **23**，旧那份（165,119,224 B，负控）**全是 0** ⇒ ⇒ 海马体真进了包 ⇒ ⇒ 产物级闸 `check-apk-surface.mjs`：debug **257.70 MB EXIT=0** ／ release **127.50 MB EXIT=0**（14 个 JNI 符号在位 ＋ APK 内那份与 `jniLibs` 那份逐字节相同）。⚠️ **一个坑**：`/hippocampus` 字符串旧包**也有 15 处**（门型表里的串）⇒ ⇒ 判别靠 `hippocampus_server`，不靠它。

⑤ **⚠️ 仍然欠着的** —— ❶ **真机读数没拿到**（设备 `192.168.31.235` 在线 ⇒ ⇒ 实测装**不上**：该机 `/data` 共 1.0 G、**只剩 153 MB**，而 debug APK **257.70 MB** ⇒ ⇒ **空间不够** ⇒ ⇒ 读数改由**用户远程**取）⇒ ⇒ **不许说「手机上记忆已通」**。
　❷ **本地海马体落点**（`files/lance`）在真机上**能不能写成**（硬链接退路那一条）**未验** ⇒ ⇒ 端脑起不来 ⇒ ⇒ **App 整个起不来**（那一刀的原阻断）⇒ ⇒ 这一格是**真机必验**。
　❸ 「**两端读写同一份记忆**」在手机上仍只是「**租户选对了**」⇒ ⇒ 真互通要等**存储落点统一**（控制面 `hippocampus` 段 ＋ `s3://`/`oss://`）。
　❹ **本条落账时自己也写错了三处，同一刀里销了**：❶ 圈码枚举里「父仓 U+3791／端脑 U+3781」**全是错的**（3791 谁都没占、3781 是别的条目）⇒ ⇒ 已改成 **U+3792／U+3794**；❷ 标题里的「父仓 U+3791 条」**悬空** ⇒ ⇒ 改成「父仓 U+3792 条」；❸ 三本账本是「**新的在前**」⇒ ⇒ 而本条**追加到了末尾**（第 79/80 条）⇒ ⇒ **已挪到顶部**（条目数 80 未变）⇒ ⇒ 顺带把这一族补成机器判据 **R10**（圈码枚举必须指向那本账本里真实存在的条目 ⇒ ⇒ 正控 1 红／负控 0 红／真变异：注回错枚举 ⇒ ⇒ 红 2）。
　❺ 移动端的**远端端脑 shadow key 没有配置入口**（`AppConfigService` 只有 baseUrl ＋ admin token）⇒ ⇒ 记忆面指向远端时**读门**可能过不了（远端那把要用户自己填）⇒ ⇒ 这一格欠着。

⑥ **⚠ 圈码：本条占 U+3793（㞓）** —— 落笔前**逐字重扫**三本账本 ⇒ ⇒ 父仓水位 U+3790／移动端 U+3782／端脑 U+3780 ⇒ ⇒ 取 **U+3792**（父仓）／**U+3793**（移动端）／**U+3794**（端脑）（三枚**互不相同**）⇒ ⇒ 字形由 `String.fromCodePoint()` 生成，不手打。

**Updated**: 2026-11-17 (㞂 **「手机这一侧终于走 AG-UI —— 对话那条流**换线**了，工具结果**随下一次请求**带回去」** —— 承影仓 U+3781 条（移动端换线那族），本条记**落点**、**判据三层**、**迁移八处**、**自曝三处**、**真变异五道**、**读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-17 | authority=measured | scope=project | source=承影仓 U+3781 条（移动端换线那族）｜ 改动：lib/agui/agui_device_tool.dart（**新**）＋ lib/providers/chat_provider.dart（**换线 AG-UI** ＋ 三处诚实性修正）＋ test/unit/agui_fakes.dart（**新**：共享假件）＋ **八个** legacy 判据文件（**迁移**）｜ 读数：移动端**全量 1078 过 / 13 跳 / 0 红**（本刀前 35 红）＋ analyze **0 错** ＋ 十一文件合跑 **152 过 / 0 红** ＋ 真变异 **5 道各当场红**、还原 sha256 逐字一致 ｜ 闸：影仓脚本闸 **13 绿 / 8 红**（零命中本刀文件）｜ 闸自检：check-brain-chain --self-test **11/11 绿** ＋ 闸本身真变异**当场红** | status=active | supersedes=none

① **✅ 落点（移动端第一次有 AG-UI）** —— ❶ **lib/agui/agui_device_tool.dart（新）**：设备工具判定**纯函数层** —— `decideAguiToolCall` 五道闸（名字空／这台设备不会这个活／能力「彻底关闭」／参数不是合法 JSON／权限声明对不上）＋ `aguiInlineFilesFromAttachments`（legacy 的 `media_type` ⇒ AG-UI 的 `mimeType`；**缺键响亮地拒**）。❷ **lib/providers/chat_provider.dart（换线）**：对话那条流从 legacy 的 `streamMessage` 换成 **AG-UI 的 `ag-ui:stream`**；工具执行器、审批流（**`Completer` 等点头**，拒绝也**必须**结束它）、结果回传（**随下一次请求**带回去）全部接上。❸ **test/unit/agui_fakes.dart（新）**：共享假件 —— `FakeAguiBrain` **只假运输层**（假 `http.Client`）⇒ ⇒ 真 driver／真 SSE 解析／真协议归约／真执行器**全在** ⇒ ⇒ 判据钉的是**生产那一路**。

② **⚠️ 为什么「不 await」是新的写法** —— AG-UI 的工具**在回合内**执行 ⇒ ⇒ driver **等**用户点头 ⇒ ⇒ `await generateResponse(...)` 在「等你点头」那一档会**挂死** ⇒ ⇒ 那一族判据必须改成「**先不等**，等卡片落到 `awaitingApproval` ⇒ ⇒ 再点头／拒绝 ⇒ ⇒ 再 await」。⚠️ 顺带一格：**档位在客户端这一侧生效** —— AG-UI 的入参**没有** `capability_modes` ⇒ ⇒ 「彻底关闭」⇒ 工具**不进** tools 清单；「每次询问」⇒ 等点头；「完全访问」⇒ 直接跑。

③ **⚠️ 自曝三处（都是「界面在说谎」那一族）** —— ❶ **失败与拒绝不亮「已回传」**：AG-UI 路的结果**随下一次请求**带回去 ⇒ ⇒ 那**就是**回传 ⇒ ⇒ 卡片不许停在「还没回传」⇒ ⇒ 两处补上（判定失败分支 ＋ `denyToolCall`）。❷ **「tool_failed」事件把整张工具卡片换掉** ⇒ ⇒ 连同「已回传」那一格 ＋ 能力／权限／参数那一格**一起抹掉** ⇒ ⇒ 用户看到的是工具名而不是「读取日历」⇒ ⇒ 改成**合并**。❸ **AG-UI 路走 legacy 旁路没人拦** ⇒ ⇒ 结果会**发两次** ⇒ ⇒ 补判据（`ToolMockClient.legacyReports` 必须是空）。

④ **✅ 判据三层（152 条合跑全绿）** —— ❶ 纯函数层 **13**（五道闸 ＋ 附件映射）；❷ provider 层 **7**（文本累积／RUN_ERROR 带端脑原话／无 RUN_FINISHED 抛／非 2xx 带原话／tools 清单形状／「彻底关闭」不进清单／附件内联）；❸ 工具语义层 **19**（结果随下一次请求带回去／tools 清单／未知工具失败带 error／工具抛异常／只有工具调用不算错／审批与拒绝／dispose 不崩／手机操作一轮一次／日历逐条弹／轨迹 ingest／A2UI surface id）。❹ **八个 legacy 判据文件迁完**（chat_provider／capability_grants／capability_modes_e2e／chat_token_stats／chat_message_actions／mobile_session_switch／conversation_draft／mobile_conversation_contract）—— **改判据不删判据**，钉的机制一个没变。

⑤ **✅ 真变异五道（各当场红 ＋ 还原 sha256 逐字一致）** —— ❶ 附件 MIME 接缝读错键名 ⇒ **红**（三条）；❷ 失败不亮「已回传」⇒ **红**（两条）；❸ tool_failed 整张换卡 ⇒ **红**（两条）；❹ 工具清单不进请求 ⇒ **红**（一条）；❺ AG-UI 路又走 legacy 旁路 ⇒ **红**（一条）。

⑥ **⚠️ 读数（如实）** —— ❶ `flutter analyze` **0 错**（61 条存量 info）。❷ 移动端**全量 1078 过 / 13 跳 / 0 红**（本刀之前 35 红）。❸ 十一文件合跑 **152 过 / 0 红**。❹ 闸 **13 绿 / 8 红**（八红逐条核对后**零命中本刀文件** ⇒ ⇒ 不代修、不销账）。

⑦ **⚠️ 仍然欠着的** —— ❶ **真机读数**：设备未授权（需人在设备点「允许 USB 调试」）⇒ ⇒ **那一格是空的**。❷ **附件的文件名在 AG-UI 这一路丢了**（part 只有 `{type, source:{type,value,mimeType}}`）⇒ ⇒ 桌面端同样丢 ⇒ ⇒ 判据只钉 MIME ＋ 字节 ⇒ ⇒ 缺口记在这里。❸ 真机端脑**重编**才有 `protocolVersion`。❹ 移动端设备工具在**旧 sidecar** 上能否点名，未知。❺ **G1 治本档**仍缓（兄弟未落库的 `synapse/src/a2a/server.rs`）。

⑧ **⚠ 圈码：本条占 U+3782 (㞂)** —— 落笔前**逐字重扫**三本账本 ⇒ ⇒ 父仓水位 U+377F／移动端 U+3780／桌面端 U+357B ⇒ ⇒ **U+3781 起**三本皆 0 命中 ⇒ ⇒ 父仓取 **U+3781**、移动端取 **U+3782**（两枚**互不相同**（R1′）＋ 各自高于自己那一本的水位）⇒ ⇒ 字形由 String.fromCodePoint() 生成，不手打。
**Updated**: 2026-11-17 (㞀 **「手机上那份大脑**换成带视频路由的**了 —— 产物级闸的阻断 3 → 1」** —— 承影仓 U+3570 条（分发链那族）＋ 端脑 U+3577 条（视频门面那族），本条记**落点（构建产物，不是跟踪文件）**、**读数**、**两台设备的真实情况**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-17 | authority=measured | scope=project | source=承影仓 U+3570 条（分发链那族）＋ 端脑 U+3577 条（视频门面那族）｜ 改动：android/app/src/main/jniLibs/arm64-v8a/libencephalon.so（**重编**；⚠️ **gitignore 的构建产物**，不是跟踪文件 ⇒ ⇒ 本条在 git 上**零改动**）＋ build/app/outputs/flutter-apk/app-release.apk ＋ app-debug.apk（**都是构建产物**）｜ 读数：新 .so **165,119,224 字节** ＋ sha256 **159E6389…8F9** ＋ **APK 内那份逐字相同** ＋ release APK **80,874,824 字节** ＋ debug APK 已重打（66.8s）｜ 闸：影仓 62 道闸 **45 绿 / 14 红 / 2 判不了 ＋ 1 挂死（check-gate-discipline，存量）** | status=active | supersedes=none

① **✅ 落点（都是构建产物 ⇒ git 上零改动 —— 说清楚，免得下次找不到「改了什么」）** —— ❶ android/app/src/main/jniLibs/arm64-v8a/libencephalon.so（**重编**；165,119,224 字节；sha256 159E6389…8F9）⚠️ **它在 .gitignore 里**（.gitignore:72）⇒ ⇒ **不是跟踪文件** ⇒ ⇒ 本条在 git 上**零改动**。❷ build/app/outputs/flutter-apk/app-release.apk（**80,874,824 字节**）＋ app-debug.apk（重打，66.8s）⇒ ⇒ 两者都是构建产物。

② **✅ 读数（这一格是「装上去的就是刚编的那份」的硬证据）** —— ❶ check-apk-surface.mjs **绿**：**APK 里那份 .so 与 jniLibs 那份逐字节相同**（sha256 159e63898e02…）⇒ ⇒ 上一轮「装错 .so ⇒ Kotlin 把 UnsatisfiedLinkError catch 掉 ⇒ 静默失效」那个老坑，现在有闸钉住。❷ .so 出厂核验：**14 个 JNI 符号全部在位**。❸ **本刀自己造成过一条红** ⇒ ⇒ 销掉了：check-apk-surface 默认查 app-debug.apk ⇒ ⇒ jniLibs 换新后它与**旧的** debug APK 不匹配 ⇒ ⇒ 红 ⇒ ⇒ **自己造成的债自己还** ⇒ ⇒ 重打 debug APK（66.8s）⇒ ⇒ 复跑回绿。

③ **⚠️ 两台设备** —— ❶ **无线那台＝小爱同学 XiaoAiTongXue LX04**（192.168.31.235:5555）⇒ ⇒ **只支持 armeabi-v7a**（32 位）⇒ ⇒ **装不上**：INSTALL_FAILED_NO_MATCHING_ABIS ⇒ ⇒ 应用 ABI 白名单只有 arm64-v8a ⇒ ⇒ 而 armv7 编不出来（端脑的非可选依赖 wasmtime ⇒ cranelift 无 armv7 后端）⇒ ⇒ 这一格要覆盖得**先解 wasmtime/armv7** ＋ 再翻应用的 ABI 决定。❷ **USB 那台**（RFCW70FK31W）⇒ ⇒ adb **unauthorized** ⇒ ⇒ 需要人在手机屏幕上点「允许 USB 调试」。

④ **⚠️ 仍然欠着的** —— ❶ **真机上的路由读数还没有**（一台装不上、一台没授权）⇒ ⇒ 探针已写好但**没跑过**。❷ 真上游仍打不动（无 key ⇒ 官方 401）⇒ ⇒ 最多证明「服务这一档」，**不能**证明「视频真能生成」。❸ 客户端那一格（App 里真的能点出 generate_video 并走通）仍未跑。

⑤ **⚠ 圈码：本条占 U+3780 (㞀)** —— 落笔前**逐字重扫**全部账本（Node 读文件）⇒ ⇒ 移动端水位 U+357C／端脑 U+3577／桌面端 U+357B／父仓 U+377D ⇒ ⇒ **U+377E~U+3780 全局 0 命中** ⇒ ⇒ 端脑取 **U+377E**、父仓取 **U+377F**、移动端取 **U+3780**（三枚**互不相同**，各自高于自己那一本的水位）⇒ ⇒ 字形由 String.fromCodePoint() 生成，不手打。
**Updated:** 2026-11-17 (㕼 **「移动端这一侧：清单登记 ＋ 文案补齐 —— 「资源管理」这一格在两端同名同义；移动端入口待接线」** —— 承影仓 U+357A 条（桌面端资源管理页），本条记**本仓那一半**、**为什么必须动移动端**、**读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-17 | authority=measured | scope=project | source=承影仓 U+357A 条（桌面端资源管理页）｜ 改动：lib/l10n/app_{en,zh}.arb（＋surfaceResources）＋ lib/generated/l10n/×3（重生成）＋ lib/navigation/nav.g.dart（重生成）＋ 本条 ⇒ ⇒ **7 文件** ＋ 零新增依赖 ＋ 零新增端点 ｜ 读数：flutter analyze（生成物两处）**No issues found** ＋ 跨端一致性闸 **0 阻断 / 0 提示** ＋ i18n 齐备度 **1100/1100** ｜ 闸：**45 绿 / 15 红 / 2 判不了**（62 道脚本闸全跑；十五道红**逐字零命中本刀文件** ⇒ ⇒ 不代修、不销账 —— ⚠️ 两处提到 agent-surface.json 的是**存量债**：替换字符闸那边 HEAD／工作树／提交版**都是 3 个 U+FFFD**（本刀**零新增**），遗留残留闸**自己写着**「能力清单正在被别的会话改，本轮不动它」；⚠️ 2 道**判不了**（exit 2，不算红）：check-ci-actually-ran（要 CI 上下文）＋ check-msrv-floor（仓级脚本）） | status=active | supersedes=none

① **⚠️ 为什么这一刀**必须**动本仓六份文件** —— ❶ 能力清单里的 labelKey 由 collectLabelKeys() **全部**收集 ⇒ ⇒ 连**桌面端专属**的能力（surface.computerUse／surface.jdmEditor／surface.trace）在移动端 ARB 里**也都有文案** ⇒ ⇒ 「资源管理」新增一格 ⇒ ⇒ 移动端 ARB **必须**有 surfaceResources，否则跨端闸报提示、且 nav.g.dart 会引用一个不存在的 getter ⇒ ⇒ **Dart 编译断**。❷ navLabel switch 覆盖**全部**能力 ⇒ ⇒ nav.g.dart 必改 ⇒ ⇒ 两份 nav 生成物与清单同源（gen_nav --check「已是最新」）。

② **✅ 本仓那一半** —— lib/l10n/app_{en,zh}.arb 各加 surfaceResources（＝「资源管理」／「Resources」）＋ lib/generated/l10n/×3 重生成 ＋ lib/navigation/nav.g.dart 重生成 ⇒ ⇒ **只动文案与生成物**，**零** Dart 业务代码改动 ⇒ ⇒ 本仓页面与路由**一个字没动** ⇒ ⇒ 移动端入口明确**待接线**（清单里 mobile.route: null ＋ _endSideExclusive 写清「桌面端专属 ≠ 能力专属」）。

③ **⚠️ 读数（如实）** —— ❶ flutter analyze（lib/navigation/nav.g.dart ＋ lib/generated/l10n）**No issues found** ⇒ ⇒ 新 getter 解析得到 ⇒ ⇒ 移动端仍编得过。❷ ⚠️ gen-l10n 前后**逐行比对**：只有**新增**、**零删除** ⇒ ⇒ 证明兄弟的 ARB 与生成物本来同步 ⇒ ⇒ 本次重生成**没有回退**任何在飞改动。❸ 跨端一致性闸 **0 阻断 / 0 提示**（桌面端路由 27 条／移动端 27 条／清单能力 34 条；导航生成物 2 个目标 0 过期）＋ i18n 齐备度 **1100/1100**。

④ **⚠️ 仍然欠着的** —— ❶ **移动端入口与页面**没做（本刀只把清单与文案登记齐 ⇒ ⇒ 能力清单里这一格在移动端是 route: null）。❷ **真机读数**欠着（本刀的真读数在桌面端 ＋ 真 hippocampus，不在手机上）。❸ **按 kind 过滤**与 **PDF/DOCX 抽取**欠着（服务端那一侧）。

⑤ **⚠ 圈码：本条占 U+357C (㕼)** —— 落笔前**逐字重扫**五本账本（Node 读文件）⇒ ⇒ 移动端水位 U+3575 ⇒ ⇒ 从 U+357A 起五本皆 0 命中 ⇒ ⇒ 移动端取 **U+357C**（高于自己那一本的水位；父仓 U+357A／桌面端 U+357B ⇒ ⇒ 三枚**互不相同**）⇒ ⇒ 字形由 String.fromCodePoint() 生成，不手打。

**Updated**: 2026-11-17 (㕵 **「真机那一格:手机里的端脑**真的**跑 AG-UI —— 真事件序列进判据面了」** —— 承影仓 U+356C 条（移动端 driver 那一族），本条记**本仓那一半**、**真机读数**、**一个真发现**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-17 | authority=measured | scope=project | source=承影仓 U+356C 条（移动端 driver 那一族）｜ 改动：`test/unit/agui_client_test.dart`（＋2 条真机 fixture 判据）＋ 本条 ⇒ ⇒ **2 文件** ＋ 零新增依赖 ＋ 零新增端点 ｜ 读数：移动端协议层判据 **21 过 / 0 红**（19 ＋ 真机 fixture 2）＋ 全量 **1064 过 / 0 红 / 13 跳** ｜ 真机：**5 帧真事件 ＋ 真模型回话**（探针在父仓 `scripts/prove-agui-on-device.ps1`，退出码 0）｜ 闸：**13 绿 / 8 红**（八道红**零命中本刀文件** ⇒ ⇒ 不代修、不销账）| status=active | supersedes=none

① **⚠️ 本仓那一半** —— `test/unit/agui_client_test.dart` ＋2 条判据：**真端脑抓到的帧**（脱敏后**逐字照抄**，不是手写）⇒ ⇒ 归约出「一条消息 ＋ 文本 ＋ finished」；真帧**没有** `protocolVersion` ⇒ ⇒ 客户端**仍**认得（**可选字段 ⇒ 不许炸**）⇒ ⇒ 这一格从「只过判据面」升级到「**判据面装的是真端脑的形状**」。

② **✅ 真机读数**（设备 ee6b4832）—— 真事件序列 5 帧（`RUN_STARTED → TEXT_MESSAGE_START → TEXT_MESSAGE_CONTENT → TEXT_MESSAGE_END → RUN_FINISHED`）＋ **真模型回话** ＋ 不带钥匙 401 对照 ⇒ ⇒ 真机那台端脑**支持 AG-UI**（端点回 422 `AguiStreamBody` ⇒ 端点存在且认形状）。

③ **⚠️ 一个真发现** —— 真机那台端脑发的 `RUN_STARTED` **没有 `protocolVersion`**（端脑仓 §6f 说 producer 必须声明 `"1.0"`）⇒ ⇒ **真机那台 sidecar 比仓 HEAD 旧** ⇒ ⇒ 「1.0 版本声明」那一格在真机上是**空的** ⇒ ⇒ 客户端这一格因此补了判据（可选字段不许炸）⇒ ⇒ 真机要补的那一格＝**重编端脑 sidecar**。

④ **⚠️ 仍然欠着的** —— ❶ **客户端侧的真机读数**：本仓 App **还没接 AG-UI**（⇒ 真机上跑出来仍是 legacy 路）⇒ ⇒ 页面接线仍等兄弟放行 `chat_provider.dart`。❷ **真模型耗时波动 3～162 秒** ⇒ ⇒ 探针超时给到 300 秒。❸ 本刀**没动** `lib/providers/chat_provider.dart` ＋ `lib/services/telencephalon/telencephalon_client.dart`（兄弟在飞面）⇒ ⇒ 零撞号。

⑤ **⚠ 圈码：本条占 U+3575 (㕵)** —— 落笔前**逐字重扫**五本账本（Node 读文件）⇒ ⇒ 移动端最高已声明 U+356E ⇒ ⇒ 35xx 段下一枚 **U+3575**（高于自己那一本的水位）⇒ ⇒ 父仓那条取 U+3573（两枚互不相同）⇒ ⇒ 字形由 `String.fromCodePoint()` 生成，不手打。

**Updated**: 2026-11-17 (㕲 **「手机这一侧：`generate_video` 客户端工具 —— 与桌面逐字同口径；没接线就响亮抛」** —— 承影仓 U+356D 条（输入格式收口那一族）与端脑 U+356F 条（视频门面那一族），本条记**本仓落点**、**判据与真变异**、**读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-17 | authority=measured | scope=project | source=影仓 U+356D 条（输入格式收口那一族）与端脑 U+356F 条（视频门面那一族）｜ 改动：`lib/services/client_tools/client_tool_registry.dart`（`generate_video` 注册 ＋ 轮询）＋ `lib/services/telencephalon/telencephalon_client.dart` ＋ `lib/providers/chat_provider.dart`（注入）＋ `lib/providers/brain_model_source_provider.dart`（**只改注释**）＋ `lib/l10n/app_zh.arb` ＋ `lib/l10n/app_en.arb` ＋ `lib/generated/l10n/`（×3，重生成）＋ `test/unit/generate_video_tool_test.dart`（**新**，11 条）⇒ ⇒ **10 文件** ＋ 零新增依赖 ＋ **零新增端点** ｜ 读数：新判据 **11 过 / 0 红** ＋ 移动端全量 **1062 过 / 0 红 / 13 跳**（基线 1025／0／13）｜ **1 道真变异**（恰好 1 红）、还原后逐字一致 ｜ 闸：影仓 ****44 绿 / 16 红 / 2 判不了**（十六道红**逐字零命中本刀文件** ⇒ ⇒ 不代修、不销账；⚠️ 本刀**唯一**新增的阻断是 `brain-route-surface` 那两条 —— 手机端 `libencephalon.so` 落后于源码 ⇒ ⇒ 真机上就是 404 ⇒ ⇒ 「失败长得像成功」；⚠️ `check-cross-client` 是**连带**红（因上一条）；⚠️ `check-door-policy`（8 条 voice.rs 存量）与 `check-endpoint-matrix`（23 条存量）**delta 0** ⇒ ⇒ 本刀那两条视频路由**门型与锁矩阵都对得上**）**  | status=active | supersedes=none

① **⚠️ 取证：手机这一侧的形状必须与桌面**逐字**一样** —— ❶ 跨端一致性闸（`check-client-tools.mjs`）**逐字段**比对工具名／描述／参数表（含 `enum`）⇒ ⇒ 两端各写一套 ⇒ ⇒ 闸当场红 ⇒ ⇒ 本刀**不新造形状** ⇒ ⇒ 直接与桌面同表登记。❷ ⚠️ 官方视频是**两步**（创建 ⇒ 回 task_id ⇒ 查询拿产物）⇒ ⇒ 手机这一侧也要**轮询** ⇒ ⇒ 工具内部轮询，对模型只呈现一次调用。

② **✅ 落点 A：`client_tool_registry.dart` —— 注册 ＋ 轮询 ＋ **可注入的预算**（**为了判据能缩到毫秒级**）** —— ❶ 注册 `generate_video`（工具名／描述／参数表与桌面**逐字一致**）。❷ 轮询间隔默认 **3s**、预算默认 **180s**，**可注入**（判据注入 20ms ⇒ ⇒ 不用真等三分钟）。❸ ⚠️ 那两个运输函数（`generateVideo`／`queryVideo`）**做成可空** —— 否则 10 个既有 `buildMobileClientTools` 调用点**编不过**（其中有兄弟在飞面的测试文件 ⇒ ⇒ **不改它们**）⇒ ⇒ 缺接线时**响亮抛**（`generate_video is not wired on this device`）⇒ ⇒ **不是静默不可用**。❹ 结局三态与桌面同口径：**失败真的抛** ＋ **超时报 processing**（不许说失败）。

③ **✅ 落点 B：接线与文案** —— ❶ `lib/services/telencephalon/telencephalon_client.dart` 加 `generateVideo(body)` ＋ `queryVideo(taskId, model)`。❷ `lib/providers/chat_provider.dart` 注入这两个（**read 不 watch**，理由同出图那一族）。❸ `lib/providers/brain_model_source_provider.dart` 的兜底名单**保留 `video_gen` 不动**（那是**老**端脑的产品事实 ⇒ ⇒ 新端脑的 `served` 优先 ⇒ ⇒ 自动放行）⇒ ⇒ 本刀**只改注释**。❹ l10n：`app_zh.arb` ＋ `app_en.arb` 加 `clientToolsVideoGenerated(url)` ＋ `clientToolsVideoProcessing(taskId, model)` ⇒ ⇒ `flutter gen-l10n` 重生成 `lib/generated/l10n/` ×3。

④ **✅ 判据（11 条，`test/unit/generate_video_tool_test.dart`）** —— ❶ 注册与**参数表逐字**（含 enum）② 成功路径 ③ **轮询用端脑给回来的模型 id** ④ **失败真的抛** ⑤ **超时 ⇒ processing**（注入 20ms 预算 ⇒ ⇒ 毫秒级跑完）⑥ task_id 查回 ⑦ 缺 model 报错 ⑧ 空 prompt 报错 ⑨ **没接线就响亮抛** ⑩ **可选参数不外塞** ⑪ **report 随语言走**（zh／en 两份文案都在）。

⑤ **⚠️ 变异 M5（当场红 ＋ 还原逐字一致）** —— 与桌面同一处变异（「失败 ⇒ 抛」改成「返回报告」）⇒ ⇒ **恰好 1 红** ⇒ ⇒ 两端**同一处机制**各自被钉住 ⇒ ⇒ 还原后**逐字一致**。

⑥ **⚠️ 仍然欠着的** —— ❶ **真机那一格未跑**。❷ **真上游仍打不动**（无 key ⇒ ⇒ 官方 401）⇒ ⇒ 不能说「视频真能用」。❸ ⚠️ 手机端那份 `libencephalon.so` 落后于源码（构建于 2026-11-16 14:55）⇒ ⇒ 缺端脑那两条视频路由 ⇒ ⇒ `check-brain-route-surface.mjs` 阻断 1 → 3 ⇒ ⇒ 修法是重编 `.so`（**cargo-ndk 未装**；且会把兄弟在飞的端脑代码一起编进去 ⇒ ⇒ **本刀不代跑**）⇒ ⇒ 如实记账。❹ 视频产物在聊天里的呈现／下载留后续一刀。

本条占 U+3572（㕲）

**Updated**: 2026-11-17 (㕮 **「手机这一侧：独立语音页整页删掉，直播／客服两格入口下线 —— 代码留着，放回来只要一行」** —— 承 U+331F 条（语音并进对话页那一族）与父仓 U+356D 条（隐藏那一族），本条记**取证**、**落点**、**判据与变异**、**读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-17 | authority=measured | scope=project | source=用户诉求逐字（「移动端语音对话页面已经没什么意义先删除吧」＋「直播和智能客服页面先隐藏」）｜ 改动：lib/screens/voice_conversation_screen.dart **删** ＋ test/widget/voice_conversation_screen_test.dart **删** ＋ lib/router/app_router.dart（三处注释改真话）＋ lib/navigation/nav.g.dart（生成物）＋ test/widget/nav_conversation_modes_test.dart **新** ＋ AGENTS.md（架构树／设计注／功能清单三处 ＋ 本条）⇒ ⇒ **6 个文件** ＋ 零新增依赖 ＋ 零新增端点 ｜ 读数：判据 **7 过 / 0 红** ＋ 移动端全量 **1051 过 / 0 红 / 13 跳** ＋ analyze 本刀三文件 **0 发现** ｜ 闸：**45 绿 / 15 红 / 2 判不了**（十五道红**零新增命中本刀改动** ⇒ ⇒ 不代修、不销账）| status=active | supersedes=none

① **⚠️ 取证：那个「语音对话页面」早就没入口了** —— ❶ `/voice` 自 2026-11-11 起渲染 **ChatScreen 本体**（对话页 ＋ 语音输入态）⇒ ⇒ 独立的 `VoiceConversationScreen` **只是留档** ⇒ ⇒ 用户今天说的「语音对话页面」＝那份留档 ⇒ ⇒ 删它**不动**语音能力。❷ 那份留档**不记记忆**：`LlmChatView` ＋ 进程内 `BrainLlmProvider` ⇒ ⇒ 推理**不进**端脑的 `/shadow/v1/conversations` ⇒ ⇒ 说过的话在会话列表里找不到 ⇒ ⇒ 「不记记忆的第二个房间」。❸ 它的测试是**假的**（**从没 import 那个页面**，只渲染一个占位 Text）⇒ ⇒ 页面删了它还绿 ⇒ ⇒ 它钉不到任何东西 ⇒ ⇒ 跟着一起走。

② **✅ 落点 A：删掉那份留档（两个文件）** —— ❶ `lib/screens/voice_conversation_screen.dart` **整文件删除**（`git rm` ⇒ ⇒ 进回收站，可恢复）⇒ ⇒ 「独立语音页」这个形状**在代码里不存在了**。❷ `test/widget/voice_conversation_screen_test.dart` **一起删**。❸ `lib/router/app_router.dart` 的三处注释改成真话（「留档不删」→「已删」＋ 直播／客服「入口已隐藏」＋ 恢复怎么做）⇒ ⇒ `/voice` 那条路由**留着**（它现在只表示「进对话页的语音输入态」）⇒ ⇒ 删的是**页面**，不是**语音**。❹ `AGENTS.md` 的架构树／设计注（v2.6 那句 USB 音频自动路由）／功能清单三处过期说法一并改成真话 ⇒ ⇒ **文档不许说假话**。

③ **✅ 落点 B：两格入口下线（真源在父仓）** —— ❶ 真源＝仓根 `agent-surface.json` 的 `navigation.mobile.conversationModes` ⇒ ⇒ 从 4 项变 2 项（`chat` ＋ `voice`）⇒ ⇒ 形态切换条只剩两格 ⇒ ⇒ **本仓零手改**（`nav.g.dart` 是生成物，重跑生成器即可）。❷ 两条能力**仍在清单里**（路由仍在、页面仍在）⇒ ⇒ 只是**入口下线** ⇒ ⇒ 放回来＝把两个 id 加回清单 ＋ 重跑 `node scripts/gen_nav.mjs`。❸ 客服页内部那个跳 `/livestream` 的按钮 ⇒ ⇒ 两页都从入口下线 ⇒ ⇒ **那一跳也一起看不见了**（客服页自己都进不去）。❹ 桌面端**零命中**（那一面的清单本来就只有 chat／voice ⇒ ⇒ 生成器复跑「桌面端已是最新」⇒ ⇒ **零漂移**）。

④ **✅ 判据（7 条，`test/widget/nav_conversation_modes_test.dart`）** —— ❶ 形态清单**逐字**等于 `['chat','voice']`（只钉「不含直播」不够 ⇒ ⇒ 清单被清空也会绿）❷ **留档可恢复**：两条路由常量还在 ＋ 两个页面文件还在 ❸ 底 tab 仍四个（**负控**：隐藏没顺手砍掉别的入口）❹ 语音这一格仍在（**负控**：用户只让删页面，没让删语音）❺ 独立语音页文件不在树里（死文件不许复活）❻ 那份假测试不在 ❼ **承载级**：真把 `ConversationModeSwitcher` 摆进 `MaterialApp.router` ⇒ ⇒ 界面上**只画两格**，直播／客服文案**看不见**。

⑤ **⚠️ 变异（两处，当场红 ＋ 复原 sha256 逐字一致）** —— ❶ 真源里把 `livestream` 加回 ＋ 重跑生成器 ⇒ ⇒ 判据 ❶ ＋ ❼ **当场红**（读数 `+5 -2`，恰好那两条，其余照绿）❷ 把 `voice_conversation_screen.dart` 放回去 ⇒ ⇒ 判据 ❺ **当场红**（读数 `+6 -1`，恰好那一条）❸ 复原后两个文件 sha256 与变异前**逐字一致** ⇒ ⇒ 复原面与落笔面同一份。

⑥ **⚠️ 读数** —— ❶ 判据 **7 过 / 0 红**（基线 7/7；变异两处各红一次；复原回 7/7）。❷ 移动端全量 **1051 过 / 0 红 / 13 跳**（⚠️ 共享工作树 ⇒ ⇒ 兄弟在飞面也在内 ⇒ ⇒ **不是本刀独占**的数）。❸ `flutter analyze` 本刀三文件 **No issues found**。❹ 跨端一致性闸 **0 阻断 / 0 提示**（导航生成物 **0 过期**）。❺ 失败伪装闸：那条点名被删文件的 D1 登记**同刀销掉** ⇒ ⇒ 债务清单 **28 条** ＋ **无「过期」段**（销对了 ⇒ ⇒ 否则这一刀落地就把那道闸打红）。

⑦ **⚠️ 闸读数（45 绿 / 15 红 / 2 判不了；取样时刻 2026-11-17 01:40（+08:00））** —— ❌ 15 红全部**零新增命中本刀改动**（其中替换字符闸点到的 `agent-surface.json` ＋ `scripts/check-failure-masking.mjs` 两处 U+FFFD，**HEAD 与工作树计数相同**（3／2）⇒ ⇒ 存量债 ⇒ ⇒ 不代修、不销账）｜ 两道**判不了**（exit 2，不算红）：`check-ci-actually-ran`（要 CI 上下文）＋ `check-msrv-floor`（仓级脚本）。

⑧ **⚠️ 仍然欠着的** —— ❶ **真机那一格没跑**（本刀读数全在判据面 ⇒ ⇒ 真机上「形态条只剩两格」没亲眼看过）。❷ **直播／客服那两页仍能靠 deep link 打开**（路由留档）⇒ ⇒ 「隐藏」＝**入口下线**，不是**路由下线** ⇒ ⇒ 要更彻底得另开一刀（路由也重定向）—— 本刀**没做**，因为用户说的是「**先**隐藏」。❸ **语音那一格现在没有承载页了** ⇒ ⇒ 原先那份语音页的 USB 音频自动路由（shadow-esp32）**没有落点** ⇒ ⇒ 设备侧诉求另行处理。❹ **客服页内部那个跳 `/livestream` 的按钮**随两页一起进不来 ⇒ ⇒ 想放回来时要连它一起看。❺ 真 CI 待取。❻ 本刀**零新增依赖**：`flutter_ai_toolkit` 与 `BrainLlmProvider` 仍被客服页用着 ⇒ ⇒ 不是孤儿依赖 ⇒ ⇒ pubspec 不动。

⑨ **⚠ 圈码：本条占 U+356E（㕮）** —— ⚠️ **这一格当场撞了一次**（不是演练）：官方取号闸给**父仓与移动端同一个候选 U+356B** ⇒ ⇒ 跨书撞号（R1′）⇒ ⇒ 真判据是**自己用 Node 逐字扫全树**（⚠️ PowerShell 管道会把方块字读成 `?` ⇒ ⇒ **假零**）⇒ ⇒ 先取 U+356B（父仓）＋ U+356C（本仓）⇒ ⇒ **落笔那一刻兄弟会话把同一窗口的两枚号占了、而且是「对调」**（父仓吃 U+356C、本仓吃 U+356B）⇒ ⇒ 圈码闸当场报两条「新增撞号」⇒ ⇒ 两枚全废 ⇒ ⇒ 改号重落。❹ ⚠️ **根因是我自己的护栏写窄了**：它只扫**目标那一个文件** ⇒ ⇒ 兄弟占的是**另外那一本** ⇒ ⇒ 查不到 ⇒ ⇒ **护栏必须扫「闸会读的那几本」**（父仓／移动端／桌面端），不是扫「我要写的那一本」。❺ 重扫后 U+356D 起零命中 ⇒ ⇒ 父仓取 **U+356D**、本仓取 **U+356E** ⇒ ⇒ 互不相同（R1′）＋ 各自高于自己那一本的水位（本仓 356B）⇒ ⇒ 字形由 `String.fromCodePoint()` 生成，不手打。
**Updated**: 2026-11-17 (㕫 **「手机这一侧的 driver 补上了 —— 与桌面逐字同口径的四件（请求面／结算闸／桥接层／一轮驱动）」** —— 承影仓 U+3568 条（页面换线那一族），本条记**本仓落点**、**三件必须同口径的**、**一格值得单独说**、**判据与八道真变异**、**途中那个坑**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-17 | authority=measured | scope=project | source=承影仓 U+3568 条（页面换线那一族）｜ 改动：`lib/agui/agui_types.dart` ＋ `lib/agui/agui_tool_outcome_gate.dart` ＋ `lib/agui/agui_bridge.dart` ＋ `lib/agui/agui_driver.dart` ＋ `test/unit/agui_driver_test.dart` ＋ `test/unit/agui_bridge_test.dart` ＋ `test/unit/agui_tool_outcome_gate_test.dart` ＋ 本条 ⇒ ⇒ **7 文件** ＋ 零新增依赖 ＋ 零新增端点 ｜ 读数：移动端 AG-UI 判据 **40 过 / 0 红**（协议层 19 ＋ 结算闸 4 ＋ 桥接 7 ＋ driver 10）＋ `flutter analyze`（改动文件）**No issues found** ＋ 全量 **1044 过 / 0 红 / 13 跳** ｜ **8 道真变异**各**当场红**、无一道红 0 ｜ 闸：**11 绿 / 10 红**（十道红**零命中本刀文件** ⇒ ⇒ 不代修、不销账）| status=active | supersedes=none

① **⚠️ 本仓落点（四个新文件 ＋ 三份判据）** —— ❶ `lib/agui/agui_types.dart`：**请求面**（`AguiMessage`／`AguiTool`／`AguiRunRequest` ＋ `toJson()`）⇒ ⇒ 事件那半在 `agui_events.dart` ⇒ ⇒ 两份合起来才是一份完整协议（与桌面端 `src/lib/agui/types.ts` 的请求面那半逐字对账）。❷ `lib/agui/agui_tool_outcome_gate.dart`：**结算闸**（`ToolOutcomeGate`：登记／兑现**只第一次有效**／放弃全部 ⇒ ⇒ 每一条都兑现成失败）＋ `failedOutcome`（失败原因**不许留空**）⇒ ⇒ 与桌面端 `toolOutcomeGate.ts` 同口径。❸ `lib/agui/agui_bridge.dart`：**形状转换层** —— 工具清单→**扁平**（AG-UI 的工具是 `{name, description?, parameters?}`，**不套 `function`** ⇒ ⇒ 端脑自己再包一次 ⇒ ⇒ 客户端这一处不许包）＋ data URL→**内联**（形状不对 ⇒ ⇒ **响亮地拒**，不许静默丢图）＋ 工具结果→`{ok, content, error?}`（失败**必须带 error**）。❹ `lib/agui/agui_driver.dart`：**一轮驱动** —— 工具结果随**下一次请求**带回去；失败**必须带 `error`**；这台设备干不了 ⇒ ⇒ **合成一条失败结果**（模型不干等）；流没跑完（没有 RUN_FINISHED）⇒ ⇒ **抛**；RUN_ERROR ⇒ ⇒ 抛且**带上端脑的原话**。

② **⚠️ 三件必须同口径的（桌面那边真踩过的坑，本刀逐字照抄）** —— ❶ **请求面要整份带**（`messages`＋`tools`＋`threadId`／`runId`）⇒ ⇒ 只发 `messages` ⇒ ⇒ 模型**不知道这台设备会什么** ⇒ ⇒ 设备工具**静默失灵**。❷ **失败必须带 `error`**（端脑那边「`error` 在场 ⇒ 状态就是 failed」）。❸ **干不了 ⇒ ⇒ 合成失败结果回传**。

③ **⚠️ 一格值得单独说：「工具清单随请求出去」这条判据** —— 桌面那边是在**页面级**判据里钉的；**手机页面还没接线** ⇒ ⇒ 那一格若等接线才钉 ⇒ ⇒ 中间这段**没人看着** ⇒ ⇒ 因此这一刀把它提到 **driver 级**：补「**工具清单随请求出去**」＋「**续轮不丢工具清单**」两条 ⇒ ⇒ 变异「请求面不带工具清单」⇒ ⇒ **当场红 2** ⇒ ⇒ 这一格**有人看着**。

④ **✅ 判据与八道真变异** —— ❶ 本仓 AG-UI 判据 **40 过 / 0 红**（协议层 19 ＋ 结算闸 4 ＋ 桥接 7 ＋ driver 10）⇒ ⇒ 与桌面端**逐字同口径**（driver 那 10 条里 8 条一一对应，另 2 条是这一端特有的）。❷ `flutter analyze`（改动文件）**No issues found**。❸ 全量 **1044 过 / 0 红 / 13 跳**（上一刀 1025 ⇒ 差 +19；本刀判据 +21 ⇒ ⇒ 在飞面净 −2 ⇒ ⇒ **跨刀全量数会漂，不做趋势判断**）。❹ **8 道真变异全部当场红、无一道红 0** ⇒ ⇒ 每道只红目标判据所在机制族 ⇒ ⇒ 还原后 sha256 **逐字一致** ＋ 推 mtime。

⑤ **⚠️ 途中那个坑：变异脚本自己也要判** —— 第一遍 8 道**全读成「红 0」** ⇒ ⇒ 按纪律那该判「8 个判据缺口」⇒ ⇒ **真相是解析器有缺口**（`flutter test` 的失败清单在 `Failing tests:` 段、路径给的是**绝对路径**而不是 `package:` 前缀）⇒ ⇒ **差点把「判据没缺口」误判成「判据全是缺口」** ⇒ ⇒ 探针抓了一份真实失败输出才发现 ⇒ ⇒ 补了自检（变异后若 `All tests passed` ⇒ ⇒ 立刻判「这条变异没生效或没读懂」）。

⑥ **⚠️ 仍然欠着的** —— ❶ **页面接线**（`lib/providers/chat_provider.dart` 带着兄弟在飞的改动）⇒ ⇒ **单独一刀**。❷ **真机那一格**没跑（只过了判据面）。❸ 本刀**没动** `lib/providers/chat_provider.dart` ＋ `lib/services/telencephalon/telencephalon_client.dart`（兄弟在飞面）⇒ ⇒ 零撞号。

⑦ **⚠ 圈码：本条占 U+356B (㕫)** —— 落笔前**逐字重扫**五本账本（Node 读文件；⚠️ `rg`／PowerShell 管道读这本账本会漏（父仓根目录那本实测零命中）⇒ ⇒ **必须用 Node 逐字读**）⇒ ⇒ 读数：移动端最高已声明 U+3569 ⇒ ⇒ 35xx 段下一枚取 **U+356B**（高于自己那一本的水位）⇒ ⇒ 父仓那条取 U+356C（两枚互不相同）⇒ ⇒ 字形由 `String.fromCodePoint()` 生成，不手打。

**Updated**: 2026-11-16 (㕩 **「手机这一侧：页面接线仍欠 —— 桌面那边已经把「工具闭环＝下一次请求带回去」这条路走通了，可照抄」** —— 承影仓 U+3567 条（页面换线那一族），本条记**本仓现状**、**可照抄的那三件**、**仍然欠着的**.)

> 信封：epoch=2026-11-16 | authority=measured | scope=project | source=影仓 U+3567 条（页面换线那一族）｜ 改动：**零代码改动**（本仓这一刀**不碰**兄弟在飞面；结论落账）｜ 读数：桌面端 AG-UI 判据 **51 过 / 0 红** ＋ 移动端既有 **19 过 / 0 红**（协议层）｜ 闸：**13 绿 / 8 红**（零命中本刀）| status=active | supersedes=none

① **⚠️ 本仓现状（据实）** —— ❶ **协议层已成**：`lib/agui/{agui_events,agui_client}.dart` ＋ **19 条判据**（与桌面端逐字同口径）⇒ ⇒ 两端不会各写各的。❷ **还没有 driver**：桌面端已有一份（设备工具的**续轮**闭环）⇒ ⇒ 手机侧要接设备工具时得**照那份同口径**补一份 ⇒ ⇒ 不许两份各写各的。❸ **页面接线仍欠**：`lib/providers/chat_provider.dart` 带着兄弟在飞的改动 ⇒ ⇒ 混刀会把兄弟那一刀卷进来 ⇒ ⇒ **单独一刀**。

② **⚠️ 可照抄的三件（桌面那边已经踩过坑了）** —— ❶ **结算闸**（一次调用只兑现一次；放弃时每条都兑现成失败 ⇒ ⇒ 模型不干等）：手机侧的批准／输入流同样会让一次调用**悬着**⇒ ⇒ 没有闸 ⇒ ⇒ 模型永远等。❷ **请求面要整份带**：只发 `messages` ⇒ ⇒ **工具清单没进请求** ⇒ ⇒ 模型不知道这台设备会什么 ⇒ ⇒ 设备工具**静默失灵**（桌面那边真踩过，判据当场抓到）。❸ **失败必须带 `error`**：端脑那边「`error` 在场 ⇒ 状态就是 failed」⇒ ⇒ 只把失败原因塞进 content ⇒ ⇒ 失败长得像成功。

③ **⚠️ 仍然欠着的** —— ❶ **页面接线**（兄弟放行后单独一刀）⇒ ⇒ 本刀**不混**。❷ **手机侧 driver**（照桌面那份同口径补）⇒ ⇒ 接线那一刀之前先补它。❸ **真机那一格没跑**（两端都只过了判据面）⇒ ⇒ 真 CI 待取。❹ 本刀**没动** `lib/services/telencephalon/telencephalon_client.dart`（兄弟在飞面）⇒ ⇒ 零撞号。

④ **⚠ 圈码：本条占 U+3569 (㕩)** —— 落笔前**重扫**全树：官方候选那几枚**已被兄弟并发占掉** ⇒ ⇒ 真判据是**自己逐字扫**整个 iBLOC 树 ⇒ ⇒ 35xx 段自 U+3569 起零命中 ⇒ ⇒ 取 **U+3569** ⇒ ⇒ 与父仓／桌面端那两枚**互不相同**（R1′）＋ 高于移动端自己的水位（U+3561）⇒ ⇒ 字形由 `String.fromCodePoint()` 生成，不手打。

**Updated**: 2026-11-16 (㕣 **「手机这一侧：视频生成有自己的标签 —— 且这一档端脑**不读**（不给下拉，只说一句）」** —— 承影仓 U+3562 条（第 10 档那一族），本条记**本仓落点**、**天然少一半的那一格**、**判据与变异**、**读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-16 | authority=measured | scope=project | source=影仓 U+3562 条（第 10 档那一族）｜ 改动：`lib/providers/brain_model_source_provider.dart` ＋ `lib/widgets/models/capability_labels.dart` ＋ `lib/widgets/brain/capability_default_section.dart` ＋ `lib/l10n/app_{zh,en}.arb` ＋ `lib/generated/l10n/{app_localizations,app_localizations_en,app_localizations_zh}.dart` ＋ `test/unit/capability_default_candidates_test.dart` ⇒ ⇒ **6 文件** ＋ 零新增依赖 ＋ **零新增端点** ｜ 读数：`flutter test test/unit/capability_default_candidates_test.dart` **38 过 / 0 红**（上一刀 33 ＋ 本刀 5）＋ 全量 **1025 过 / 0 红 / 13 跳** ＋ `flutter analyze`（改动文件）**No issues found** ｜ **1 道真变异**（去掉「端脑不服务」兜底档 ⇒ ⇒ 红 2）｜ 闸：**13 绿 / 9 红**（九道红**零命中本刀文件** ⇒ ⇒ 不代修、不销账；多出的那道＝兄弟在飞面新落的 `tests/pages/ConversationPageAgui.test.tsx`〔R3 弱断言独占〕⇒ ⇒ **不是本刀的** ⇒ ⇒ 按纪律不代修）| status=active | supersedes=none

① **⚠️ 本仓落点（六个文件）** —— ❶ `lib/providers/brain_model_source_provider.dart`：`CapabilityDefaultsView` 增 `served`（解析端脑下发的那个字段）＋ 新增 `telencephalonUnservedTiers`（＝ `{'video_gen'}`）＋ `isServedCapability(cap, served)`（**与桌面端 `capabilityDefaults.ts` 同源同口径** ⇒ ⇒ 两端不会各说各话）。❷ `unusableCapabilityDefaults` 增一个可选参数 `served`：端脑不服务的那一档**照样要报**（不论它是不是按引擎 id 解析的档）⇒ ⇒ 这一格**有依据**（不是凭空指控）。❸ `lib/widgets/models/capability_labels.dart`：switch 增 `case 'video_gen'` ⇒ ⇒ 界面上不再露出生词 `video_gen`。❹ `lib/widgets/brain/capability_default_section.dart`：把「用不了」**拆成两段**（端脑不服务／引擎没注册）＋ 传 `served`。❺ `lib/l10n/app_{zh,en}.arb` ＋ `lib/generated/l10n/*.dart`（3 份，`flutter gen-l10n` 重生成）：新增 `capVideoGen` ＋ `capabilityDefaultsUnservedNow`。

② **⚠️ 这一侧天然少一半（不必硬凑对称）** —— `consumedCapabilityTiers` 只给**端脑真读**的档 ⇒ ⇒ `video_gen` 落在「端脑不读」那一列（`unconsumedCapabilityTiers`）⇒ ⇒ **不给下拉**、只说一句「这几类端脑不读：视频生成」⇒ ⇒ 比桌面端（给下拉但标不可用）更保守，但**同样不撒谎** ⇒ ⇒ 两端**措辞不同、事实相同**（这是允许的：桌面有下拉可标，移动端没有下拉可标）。

③ **✅ 判据与变异** —— ❶ 该判据文件 **＋5 条**：老端脑（没 `served`）⇒ 视频档判「不服务」＋ 别的档照旧服务；端脑给了 `served` ⇒ 以端脑为准（含「将来放行」）；配了视频那一档 ⇒ 要报「用不了」；端脑说服务了 ⇒ 不再报；`CapabilityDefaultsView` 解析 `served`（老端脑没这个字段 ⇒ 空表）。❷ **判据词表也改了**（口径改写，已记账）：端脑词表从 9 档变 10 档 ⇒ ⇒ `unconsumedCapabilityTiers` 的期望值**多了 `video_gen`**。❸ **变异**：把 `telencephalonUnservedTiers` 清空 ⇒ ⇒ **2 条当场红**（38 过／2 红）⇒ ⇒ 判据**真的承重** ⇒ ⇒ 还原后逐字一致。

④ **⚠️ 仍然欠着的** —— ❶ **视频门面本身没做** ⇒ ⇒ 这一档**调不通**（移动端连下拉都不给）⇒ ⇒ 界面那句话说的是**实话**。❷ 真机那一格没跑（只过了判据面）；真 CI 待取。❸ 本刀**没动** `lib/providers/chat_provider.dart`（兄弟在飞面）⇒ ⇒ 零撞号。

本条占 U+3563（㕣）

**Updated**: 2026-11-16 (㕡 **「手机这一侧：AG-UI 协议层 —— 与桌面端逐字同口径（19 条对 19 条）」** —— 承影仓 U+3560 条（客户端接入那一族），本条记**本仓落点**、**两档失败语义**、**途中那一个坑**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-16 | authority=measured | scope=project | source=影仓 U+3560 条（客户端接入那一族）｜ 改动：`lib/agui/agui_events.dart` ＋ `lib/agui/agui_client.dart` ＋ `test/unit/agui_client_test.dart`（**3 个新文件**）＋ 本条 ⇒ ⇒ **零新增依赖** ＋ **零新增端点** ｜ 读数：`flutter test test/unit/agui_client_test.dart` **19 过 / 0 红** ＋ `flutter analyze`（改动文件）**No issues found** ｜ 判据与桌面端**逐字同口径**（19 条对 19 条）｜ 闸：**13 绿 / 8 红**（八道红**零命中本刀文件** ⇒ ⇒ 不代修、不销账）| status=active | supersedes=none

① **⚠️ 本仓落点（三个新文件，零新依赖）** —— ❶ `lib/agui/agui_events.dart`：事件类型 ＋ **归约器** ＋ `aguiToolResults`（从 CUSTOM 里挑出工具结果，**只挑端脑真发的那种名字**）。❷ `lib/agui/agui_client.dart`：SSE **按行取 data** ＋ **客户端薄绑定** ＋ `buildAguiUserContent`（**只给内联 data source**）＋ `shadowReadHeaders`（读门＝影子锁 ∪ admin token；**拿不到就不带那个头**，绝不塞空串）。❸ `test/unit/agui_client_test.dart`：**19 条判据**，与桌面端**逐字同口径** ⇒ ⇒ 两端不会各写各的 ⇒ ⇒ 端脑改一处两端都要改，且**改漏了会当场红**。

② **⚠️ 两档失败语义（与桌面端同一口径）** —— ❶ **坏 JSON ⇒ 抛**（`AguiProtocolException`）；**缺 type ⇒ 抛**；**未知 type ⇒ 不抛但记下来**（规范要求消费者忽略未知类型）。❷ **非 2xx ⇒ 抛且带端脑的原话**。❸ ⚠️ **与既有那把 transport 的差别（要说清）**：既有 `streamMessage` 对坏帧是 `// skip malformed`（**静默跳过**）⇒ ⇒ 这一层**刻意不学它** —— AG-UI 的帧是协议帧，掉一帧就是「回复少了一段」，必须响亮。

③ **⚠️ 途中那一个坑（值得记，因为会再来）** —— ❶ **JS 模板串会把 Dart 源码里的 `\n` 吃成真换行** ⇒ ⇒ 落笔后**编译级红**（「String starting with ' must end with '」）⇒ ⇒ 读文件时**看不出**（读出来一模一样）⇒ ⇒ 只能靠**编译**或**逐字节扫控制字符**发现 ⇒ ⇒ 修法：**按字节扫**（CR/换行落在两个单引号之间 ⇒ ⇒ 换成两字符的转义）＋ 落笔前先扫。❷ 移动端两条 `prefer_interpolation_to_compose_strings`（`info` 级）⇒ ⇒ 改成插值 ⇒ ⇒ `flutter analyze` 归零。

④ **✅ 判据与读数** —— ❶ **19 过 / 0 红** ＋ `flutter analyze` **No issues found**。❷ 判据覆盖面：SSE 三条（逐帧／CRLF 与注释／半行留 rest）＋ 解析三条（坏 JSON／缺 type／未知 type）＋ 归约七条（文本三段／工具三段／完成与失败／未知类型／CUSTOM 不丢／RUN_ERROR 的 runId／端脑状态原样）＋ 请求面三条（文本＋图片／**没有**远程 URL 入口／MIME 分档）＋ 客户端三条（请求体形状／非 2xx 带原话／最后一帧不丢）。

⑤ **⚠️ 仍然欠着的** —— ❶ **移动端接线仍欠**：`lib/providers/chat_provider.dart` 带着兄弟在飞的改动 ⇒ ⇒ 本刀**不混**（混刀会把兄弟那一刀卷进来）⇒ ⇒ 接线单独一刀。❷ **本仓这一侧还没有 driver**：桌面端已有一份 driver（设备工具的续轮闭环）⇒ ⇒ 移动端要接设备工具时得照那份**同口径**补一份 ⇒ ⇒ 不许两份各写各的。❸ 真机那一格没跑（只过了判据面）；真 CI 待取。❹ 本刀**没动** `lib/services/telencephalon/telencephalon_client.dart`（兄弟在飞面）⇒ ⇒ 零撞号。

⑥ **⚠ 圈码：本条占 U+3561 (㕡)** —— 官方 `--next` 给移动端的候选只当**线索**（它按**并集**给候选 ⇒ ⇒ 父仓与移动端会拿到**同一个**候选）⇒ ⇒ 真判据是**自己逐字扫**整个 iBLOC 树 ⇒ ⇒ 35xx 段由父仓／移动端／端脑共用 ⇒ ⇒ 全树已占到 U+355F ⇒ ⇒ 取 **U+3561** ⇒ ⇒ 与父仓那枚／桌面端那枚**互不相同**（R1′）＋ 高于移动端自己的水位（U+3559）⇒ ⇒ 字形由 `String.fromCodePoint()` 生成，不手打。

**Updated**: 2026-11-16 (㕙 **「手机上那一声：三档安静 ＋ 气泡上的「仍要朗读」」** —— 承影仓 U+3556 条（设备静音 ⇒ 不合成那一族）与影仓 U+3558 条（静音模式 ＋ 可恢复开关那族），本条记**移动端这一侧的落点**、**途中两格**、**判据与读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-16 | authority=measured | scope=project | source=影仓 U+3558 条（静音模式 ＋「仍要朗读」开关）｜ 改动：`lib/tts_engine.dart` ＋ `lib/providers/chat_provider.dart` ＋ `lib/widgets/chat/local_chat_view.dart` ＋ `lib/l10n/app_{zh,en}.arb` ＋ `lib/generated/l10n/`（3 份）＋ `android/.../tts/TtsManager.kt` ＋ `android/.../MainActivity.kt` ＋ `test/unit/tts_engine_muted_test.dart` ＋ `test/unit/chat_provider_test.dart` ＋ **9 个替身签名**（`capability_grants` ／ `capability_modes_e2e` ／ `conversation_draft` ／ `chat_provider_test` ／ `chat_provider_tool` ／ `chat_message_actions` ／ `chat_token_stats` ／ `mobile_conversation_contract` ／ `mobile_session_switch`）｜ 读数：`flutter test` **1001 过 / 0 红 / 13 跳**（上一刀 993 ⇒ ⇒ **+8**）＋ `flutter analyze` 改动文件 **0 新发现** ＋ Kotlin `:app:compileDebugKotlin` **BUILD SUCCESSFUL**（产物 `TtsManager.class` 里逐字命中 `deviceSilentState`／`ringerState`／`dndState`，且**旧的 `mediaVolumeState` 已不存在**）＋ 变异**当场红 6 条** ｜ 闸：影仓 U+3558 条的闸读数（**13 绿 / 9 红**，九道红**零命中本刀文件** ⇒ ⇒ 不代修、不销账）| status=active | supersedes=none

① **⚠️ 取证：手机这一侧「谁在出声」** —— ❶ **每轮回复都自动出声**（`chat_provider.dart`：流结束后 `_ttsEngine.speak(response, lobe: …)`）⇒ ⇒ 这是**最费算力**的一格。❷ 手动朗读（`speakLastResponse`）与语音消息（`playVoiceMessage`）是**用户明确要求出声**。❸ 设置页「试听」要试的就是**当前那条腿**（不许回退）。❹ **出声出口**：`TextToSpeech.speak` 与 `MediaPlayer` 默认都走 **`STREAM_MUSIC`**。

② **⚠️ 取证：三档在物理上不是一回事（这一格最容易骗自己）** —— ❶ **媒体音量 0** ⇒ ⇒ 合成出来的音频**没人听得见** ⇒ ⇒ 那一发纯属浪费。❷ **响铃档（静音／振动）与勿扰** ⇒ ⇒ ⚠️ **媒体流其实还有声**（静音模式管的是通知/铃声，不是媒体流）⇒ ⇒ 这两档是**产品裁定**（用户明确说「静音模式也不需要 tts」⇒ ⇒ 尊重用户意图、少烧算力）⇒ ⇒ **不是**「没人听得见」⇒ ⇒ 措辞必须如实，**不许**写成「没人听得见」⇒ ⇒ 否则那一格就是骗自己。❸ 用户已拍板 **B**（三档都跳）。

③ **✅ 落点 A：Kotlin 探针从「一档」扩成「三档，每档各自三态」** —— ❶ 通道方法 `mediaVolumeState`（单档字符串）**改名** `deviceSilentState`（回 **Map**）⇒ ⇒ 改名不是洁癖：**名字必须说清它查的是什么** ⇒ ⇒ 旧名会让后来人以为只查音量。❷ 三档：**volume**（`muted`／`unmuted`／`unknown`）／**ringer**（`silent`／`vibrate`／`normal`／`unknown`）／**dnd**（`on`／`off`／`unknown`）⇒ ⇒ ⚠️ **每档的取值空间不同** ⇒ ⇒ Dart 侧**三个映射函数**（不是一个通用函数）⇒ ⇒ 静音与振动在 Dart 侧都映射成 `muted`，但**档名保留在原生那一侧** ⇒ ⇒ 真机 logcat 能逐档认出「查到的是哪一档」。❸ ⚠️ **DND 的 `INTERRUPTION_FILTER_UNKNOWN` 必须当「查不到」**（真机读数：`settings get global zen_mode` = 4）⇒ ⇒ 拿它当「勿扰开着」⇒ ⇒ 那台机器上**每一轮都被跳过**（用户永远听不到）⇒ ⇒ 那是「查不到长得像确定」。❹ ⚠️ **零新增依赖**：`AudioManager`／`NotificationManager` 都是系统 API（`getRingerMode()` 与 `getCurrentInterruptionFilter()` 自 API 23 起公开 ⇒ ⇒ 本仓 minSdk=24 ⇒ ⇒ **不必**做版本判断；做版本判断反而会在旧机上退化成「查不到」）。❺ ⚠️ **规则只有一份**（Dart 侧 `DeviceAudioState.skipReason` 纯函数）⇒ ⇒ 任何一档 `unknown` **都不会导致跳过**。

④ **✅ 落点 B：跳过的那条消息上挂「仍要朗读」** —— ❶ `ChatMessageModel` 加 `ttsSkipped`／`ttsSkipReason` ＋ `copyWith` ⇒ ⇒ 被跳过的那条消息**自己**记着「为什么没声」。❷ **气泡下面**就地一行「已跳过朗读（原因）」＋ 一个「仍要朗读」按钮（`_TtsSkippedRow`）⇒ ⇒ 点它 ⇒ ⇒ `speakText(msg.content, force: true)` ⇒ ⇒ **绕过整个安静判定**。❸ ⚠️ **自动朗读那条路仍然 `reportSkip: false`**（静默）⇒ ⇒ 不弹全局横幅（每轮弹一次 ⇒ ⇒ 变成噪音）⇒ ⇒ 但**气泡上那行提示照旧出现**（就地 ⇒ ⇒ 不打断阅读）⇒ ⇒ 两者**不冲突**：横幅管「失败」，气泡管「这一条没出声」。❹ ⚠️ **开关是「那一条」的，不是持久偏好** ⇒ ⇒ 用户原话是「**回复的时候**给个开关」⇒ ⇒ 落成全局偏好 ⇒ ⇒ 一次打开就**永久废掉**省算力那一刀 ⇒ ⇒ 那是把一个开关做成一个陷阱。❺ ⚠️ **读文本而不是下标**：`onSpeakAnyway` 传**那段文字** ⇒ ⇒ 下标会随新消息漂移，文本不会。

⑤ **⚠️ 途中两格（这一刀自己踩出来的）** —— ❶ **给 `speak()` 加命名参数 ⇒ 9 个替身全部编译不过**（同上一刀那一族）：Dart 的覆写必须接受父类的**全部**命名参数 ⇒ ⇒ 加 `force` ⇒ ⇒ 9 个 `MockTts` 失配 ⇒ ⇒ **全量套件红**（编译级，不是断言级）⇒ ⇒ 修法：逐个补同名参数（**不是**删掉那个参数 —— 删掉就没法钉「force 时照常发」那一格）。❷ **产物逐字核验**：Kotlin `.class` 里 `deviceSilentState`／`ringerState`／`dndState` **命中**，而**旧的 `mediaVolumeState` 不存在** ⇒ ⇒ 证明改名彻底、**没有两份规则并存**（同一规则写两份 ⇒ ⇒ 变异只打掉一份时另一份会把断言喂饱 —— 假绿教训）。

⑥ **✅ 判据与读数** —— ❶ **新增 12 条**（`test/unit/tts_engine_muted_test.dart`）：音量 0 ⇒ **HTTP 0 次** ＋ 原生 0 次 ＋ `skipped == true` ／ 响铃档＝静音 ⇒ 跳过 ／ 响铃档＝振动 ⇒ 跳过 ／ 勿扰开 ⇒ 跳过 ／ 三档都正常 ⇒ 照常发 ／ **三档全「查不到」⇒ 照常发**（查不到 ≠ 该安静 —— 绝不静默吞声音）／ **一档确定 ⇒ 就跳**（其余档查不到也**不许稀释**这一档）／ 形状不认识（原生回的不是 Map）⇒ 落回「查不到」⇒ 照常发 ／ **force ⇒ 照常发** ／ `reportSkip` ⇒ 报出去 ／ `reportSkip:false` ⇒ 静默 ／ 探针三态**逐档**映射。❷ **新增 2 条**（`chat_provider_test.dart`）：自动朗读被跳过 ⇒ 那条气泡标上 `ttsSkipped` ＋ 原因（且**不许**被 force）／「仍要朗读」⇒ `force == true` ＋ 读的是**那一条**。❸ **变异当场红**：把安静判定改成「永不跳过」⇒ ⇒ **6 条红**，逐字是 `Actual: [Request:POST http://127.0.0.1:0/v1/audio/speech]` ⇒ ⇒ 请求**真的**发出去了 ⇒ ⇒ 判据承重。❹ **全量**：`flutter test` **1001 过 / 0 红 / 13 跳**（上一刀 993 ⇒ ⇒ 本刀净增 8）＋ `flutter analyze` **0 新发现** ＋ Kotlin `:app:compileDebugKotlin` **BUILD SUCCESSFUL**。

⑦ **⚠️ 仍然欠着的** —— ❶ **真机读数**：这一刀的 Kotlin 那一段（`ringerState`／`dndState`）**只过了编译**（产物里逐字命中）⇒ ⇒ 「**这三档真跑在设备上**」那一格**仍未验** ⇒ ⇒ 已重打 debug APK 待真机验（用户装到另一台手机试）⇒ ⇒ 逐档验法：改响铃档（静音／振动／勿扰）⇒ ⇒ 看 logcat 的 `deviceSilentState:` 那一行 ⇒ ⇒ 那一行会逐字给出三档各自的读数。❷ **Kotlin 侧没有 JVM 单测**（`AudioManager`／`NotificationManager` 要 Android 运行时 ⇒ ⇒ 这一格靠 Dart 替身 ＋ 真机两头兜）⇒ ⇒ 仍是欠项。❸ **只查 `STREAM_MUSIC`** ⇒ ⇒ 用户把声音走在**通话流／蓝牙流**上的那一格查不到 ⇒ ⇒ 那一格仍会白烧（漏检只浪费算力，不吞声音）。❹ **分路由音量公开 API 查不到**（真机 `dumpsys` 显示 `speaker: 0` 而 `default: 10`）⇒ ⇒ 同上。❺ **固定音量设备**（车机/kiosk）⇒ ⇒ 永远是「查不到」⇒ ⇒ 那一档按「未静音」处理（**故意**的取舍）。❻ 真 CI 待取（本仓未推远端）。

⑧ **⚠ 圈码：本条占 U+3559（㕙）** —— 插前**逐字扫全部账本**（`C:\Projects\iBLOC` 下 Depth 3 的每一本 `AGENTS.md`）⇒ ⇒ U+3558／3559／3332 **各 0 处** ⇒ ⇒ 取 **U+3558**（父仓）／ **U+3559**（移动端）／ **U+3332**（桌面端）⇒ ⇒ 三本**互不相同**（R1′ 跨账本不撞号）⇒ ⇒ ⚠️ 桌面端那枚**不是** `--next` 给的 332C ⇒ ⇒ 逐字扫出来 332C／332D／332E／332F／3330／3331／3333 **全部已被端脑或父仓占掉** ⇒ ⇒ 只有 **3332** 空着 ⇒ ⇒ **官方候选当线索，真判据是自己扫**。字形由 `String.fromCodePoint()` 生成，不手打。

**Updated**: 2026-11-16 (㕗 **「手机上那一声**不合成** —— 设备静音 ⇒ 省一次 TTS 算力」** —— 承影仓 U+3556 条（设备静音 ⇒ 不合成那一族），本条记**移动端这一侧的落点**、**途中两格**、**判据与读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-16 | authority=measured | scope=project | source=影仓 U+3556 条（设备静音 ⇒ 不合成 TTS）｜ 改动：`lib/tts_engine.dart` ＋ `lib/widgets/tts_error_banner.dart` ＋ `lib/providers/chat_provider.dart` ＋ `lib/l10n/app_{zh,en}.arb` ＋ `lib/generated/l10n/`（3 份）＋ `android/app/src/main/kotlin/com/ibloc/shadow/tts/TtsManager.kt` ＋ `android/app/src/main/kotlin/com/ibloc/shadow/MainActivity.kt` ＋ `test/unit/tts_engine_muted_test.dart` **新** ＋ `test/unit/chat_provider_test.dart` ＋ **8 个替身签名**（`capability_modes_e2e` ／ `capability_grants` ／ `conversation_draft` ／ `chat_message_actions` ／ `chat_provider_tool` ／ `chat_token_stats` ／ `mobile_conversation_contract` ／ `mobile_session_switch`）｜ 读数：`flutter test` **993 过 / 0 红 / 13 跳**（上一刀 987 ⇒ ⇒ **+6** ＝ 本刀新增）＋ `flutter analyze` 改动文件 **0 新发现** ＋ Kotlin `:app:compileDebugKotlin` **BUILD SUCCESSFUL**（产物 `TtsManager.class` 里逐字命中 `mediaVolumeState`）＋ 变异**当场红 2 条** ｜ 闸：影仓 U+3556 条的闸读数（**13 绿 / 9 红**，九道红**零命中本刀文件** ⇒ ⇒ 不代修、不销账）| status=active | supersedes=none

① **⚠️ 取证：移动端这一侧「谁在出声」** —— ❶ **每轮回复都自动出声**（`chat_provider.dart:733`：流结束后 `_ttsEngine.speak(response, lobe: …)`）⇒ ⇒ 用户把媒体音量调到 0 时，那一发**没人听得见** ⇒ ⇒ **这一刀省的就是它**。❷ 手动朗读（`speakLastResponse`）与语音消息（`playVoiceMessage`）是**用户明确要求出声**。❸ 设置页「试听」要试的就是**当前那条腿**（不许回退）⇒ ⇒ 静音时它也听不见 ⇒ ⇒ 必须说清「为什么没声」。❹ **出声出口**：`TextToSpeech.speak` 与 `MediaPlayer` 默认都走 **`STREAM_MUSIC`** ⇒ ⇒ 探针必须查这一条流。

② **✅ 落点 A：Kotlin 探针（三态字符串）** —— `TtsManager.mediaVolumeState()` ⇒ ⇒ 返回 `"muted"` ／ `"unmuted"` ／ `"unknown"` ⇒ ⇒ 通道方法 `mediaVolumeState`（`MainActivity` 的 `com.ibloc.shadow/tts`）⇒ ⇒ **零新增依赖**（`AudioManager` 是系统 API）。❶ **固定音量设备**（车机/kiosk，`isVolumeFixed`）⇒ ⇒ 「音量是不是 0」**没有意义** ⇒ ⇒ 如实说「查不到」，不猜。❷ **查不到 ≠ 有声音** ⇒ ⇒ Dart 侧按「没静音」处理（宁可多合成一次，也绝不静默吞掉声音）。❸ ⚠️ **通道协议是三态字符串**（不是布尔）⇒ ⇒ 理由同上：布尔会把「查不到」和「有声音」焊在一起 ⇒ ⇒ 焊在一起 ⇒ ⇒ 那台机器上的声音会**静默消失**。❹ ⚠️ **「流被静音」与「音量为 0」是两件事** —— 真机读数（`dumpsys audio` 逐字）：`STREAM_MUSIC: Muted: false / Current: 10`，而**别的流**出现 `Muted: true` 却 `Current: 10` ⇒ ⇒ 只查音量会**漏掉那一格** ⇒ ⇒ 所以判据是 `volume == 0 || isStreamMute(STREAM_MUSIC)`。

③ **✅ 落点 B：Dart 侧跳过（一次都不发）** —— ❶ `TtsEngine.speak` 在**最前面**查探针（`deviceAudioState()`）⇒ ⇒ 静音 ⇒ ⇒ **不读配置、不发 HTTP、连原生那条腿也不走** ⇒ ⇒ 零请求、零算力。❷ 探针失败／通道不存在 ⇒ ⇒ 落回「查不到」⇒ ⇒ 照常合成（**不对称**：误判静音＝吞声音，不可接受；误判有声＝白烧一次，可接受）。❸ **三态结果**：`TtsSpeakResult.spoke()` ／ `.failed(reason)` ／ **`.skippedMuted(reason)`**（跳过 ≠ 失败 ⇒ ⇒ 但也不许静默）。

④ **✅ 落点 C：跳过要看得见，但自动那条路要静默** —— ❶ 「因为静音而跳过」走**单独一条流**（`TtsEngine.skips` ＋ `lastSkip`）⇒ ⇒ **不混进失败流** ⇒ ⇒ 混进去 ⇒ ⇒ 横幅会用「语音没播出来」那套红字 ⇒ ⇒ 用户以为 TTS 坏了 ⇒ ⇒ 那是另一种骗法。❷ 横幅**琥珀色** ＋ 新文案键 `ttsSkipped`（中英各一份 ＋ 生成文件 3 份）。❸ **自动朗读**（每轮都来一次）⇒ ⇒ `reportSkip: false` ⇒ ⇒ **静默** ⇒ ⇒ 每轮弹一次横幅 ⇒ ⇒ 变成噪音 ⇒ ⇒ 那一格的静音跳过是**尊重用户意图**，不是故障 ⇒ ⇒ 手动朗读／试听那两条路才报出去。

⑤ **⚠️ 途中两格（这一刀自己踩出来的）** —— **给 `speak()` 加一个命名参数 ⇒ 8 个替身全部编译不过**：Dart 的覆写必须接受父类的**全部**命名参数 ⇒ ⇒ 我这一刀加了 `reportSkip` ⇒ ⇒ 8 个 `MockTts` 覆写失配 ⇒ ⇒ **全量套件 8 红**（全是「loading」级**编译**错，不是断言红）⇒ ⇒ 修法：8 个替身逐个补同名参数 ⇒ ⇒ ⚠️ **不是**「把那一个参数删掉」（删掉就没法钉「自动朗读静默」那一格）。❷ **真机读数当场暴露了漏检** —— 探针本来只查「媒体音量是不是 0」⇒ ⇒ 真机（MI MAX 2 / Android 7.1）的 `dumpsys audio` 一读 ⇒ ⇒ 别的流出现 `Muted: true` 却 `Current: 10` ⇒ ⇒ **「流被 mute」不等于「音量为 0」** ⇒ ⇒ 判据改成 `volume == 0 || isStreamMute(...)`（`isStreamMute` 是**公开 API**，android.jar 在 API 28／33／36 上逐字命中）⇒ ⇒ ⚠️ **打桩判据永远发现不了这一格**（替身回的是三态字符串，mute 标志那一层在 Kotlin 里）⇒ ⇒ 是**真机读数**逼出来的。

⑥ **✅ 判据与读数** —— ❶ **新增 6 条**（`test/unit/tts_engine_muted_test.dart`）：静音 ⇒ **HTTP 0 次** ＋ 原生 0 次 ＋ `skipped == true` ／「查不到」⇒ 照常发 ／ 有声 ⇒ 照常发 ／ 静音＋`reportSkip` ⇒ **报出去** ／ 静音＋`reportSkip:false` ⇒ **静默** ／ 探针三态各归各的（认不出来的值 ⇒ 「查不到」）。❷ **两条既有判据改口径**（`chat_provider_test.dart`）：自动朗读 ⇒ `reportSkip == false`（静默）／ 手动朗读 ⇒ `reportSkip == true`（报出去）⇒ ⇒ 改口径≠ 降标准。❸ **变异当场红**：把静音判定改成「永不跳过」⇒ ⇒ **2 条红**，读数逐字是 `Actual: [Request:POST http://127.0.0.1:0/v1/audio/speech]` ⇒ ⇒ 请求**真的**发出去了 ⇒ ⇒ 判据承重。❹ **全量**：`flutter test` **993 过 / 0 红 / 13 跳**（上一刀 987 ⇒ ⇒ 本刀净增 6）＋ `flutter analyze` **0 新发现** ＋ Kotlin `:app:compileDebugKotlin` **BUILD SUCCESSFUL**（编译产物里逐字命中 `mediaVolumeState` ⇒ ⇒ 那一格**不是**只过了 Dart）。

⑦ **⚠️ 仍然欠着的** —— ❶ **真机读数**：**前提**已在本机真机上读到（`dumpsys audio`：`STREAM_MUSIC: Muted: false / Current: 10`）⇒ ⇒ 缺的只剩「**我这段 Kotlin 真跑在设备上**」⇒ ⇒ **已打成 debug APK**（用户装到另一台手机实测）⇒ ⇒ 装完那一格就有读数。⚠️ **Android 只查流级音量**：真机 `dumpsys` 显示 `speaker: 0` 而 `default: 10` ⇒ ⇒ **分路由的音量公开 API 查不到** ⇒ ⇒ 用户若走那个 0 音量的路由，仍会白烧（漏检只浪费算力，不吞声音）。❷ **Kotlin 侧没有 JVM 单测**（`AudioManager` 要 Android 运行时 ⇒ ⇒ 这一格靠 Dart 替身 ＋ 真机两头来兜）⇒ ⇒ 仍是欠项。❸ **只查 `STREAM_MUSIC`** ⇒ ⇒ 用户把声音走在**通话流／蓝牙流**上的那一格，查不到 ⇒ ⇒ 那一格仍会白烧（漏检只浪费算力，不吞声音）。❹ **固定音量设备**（车机/kiosk）⇒ ⇒ 永远是「查不到」⇒ ⇒ 那一档按「未静音」处理（**故意**的取舍）。❺ 真 CI 待取（本仓未推远端）。

⑧ **⚠ 圈码：本条占 U+3557（㕗）** —— 插前**逐字扫七本账本**（父仓 ＋ 移动端 ＋ 桌面端 ＋ src-tauri ＋ mobile/lib ＋ desktop/src ＋ mobile/android kotlin）⇒ ⇒ U+3557 **0 处** ⇒ ⇒ 取 **U+3557**（与父仓 U+3556、桌面端 U+332B **互不相同** ⇒ ⇒ R1′ 跨账本不撞号）⇒ ⇒ 字形由 `String.fromCodePoint()` 生成，不手打。

**Updated**: 2026-11-16 (㕓 **「手机上的图**走不到枕叶** —— 枕叶**不在**移动端那个 `.so` 里」** —— 承影仓 U+3551 条（枕叶那一档的架构取证那族），本条记**逐字取证**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-16 | authority=measured | scope=project | source=影仓 U+3551 条（枕叶那一档的架构取证）｜ 改动：**零文件**（**纯取证**条目 ⇒ ⇒ 不改代码）｜ 读数：不适用（无代码改动）｜ 闸：台账圈码 **三面零违规** | status=active | supersedes=none

① **⚠️ 取证：移动端那个 `.so` 里**没有枕叶**（所以手机上的图**走不到枕叶**）** —— ❶ 手机装的是 `libencephalon.so`，而它的构成逐字写在 `shadow-mobile/android/app/src/main/kotlin/com/ibloc/shadow/EncephalonRuntime.kt` 的文件头：「**同一套 `Embedded`（thalamus ＋ ACP 总线 ＋ telencephalon ＋ 单一 neuron）**」⇒ ⇒ **不含枕叶**（也不含海马体 —— 承 U+3541 条「mobile 不带 hippocampus」）。❷ 而枕叶是个**独立进程**：`occipital/src/main.rs` 起一个 `LobeApp`（默认绑 `127.0.0.1:9300`）⇒ ⇒ 它**不是**移动端的一部分 ⇒ ⇒ 手机上**没有**一个能接这张图的枕叶。❸ ⇒ ⇒ **「移动端拍照 → 枕叶处理」这条路在架构上就不通** —— 不是「还没接线」，是**那个东西不在**。

② **✅ 但手机的图**已经能用了（走的是另一条路）** —— U+354E 那一刀把图片接成了「**模型直接看**」（`image_url`）⇒ ⇒ 手机上拍张照问一句，**模型真的看得见** ⇒ ⇒ ⇒ **「用户发一张照片，模型看不见」这件事今天已经不存在了** ⇒ ⇒ 而「走枕叶」只是**另一条**路（它的独有价值是**检测与人脸**，不是普通问答）。

③ **⚠️ 仍然欠着的** —— ❶ 若要「静态图 → 枕叶」在**手机**上成立 ⇒ ⇒ 只有一条路：**把枕叶编进移动端** ⇒ ⇒ 体量大（枕叶要 neuron 的 vision 模型，而移动端是「**单一** neuron」）⇒ ⇒ 本条**不做**（纯取证）。❷ 若要它在**桌面端**成立 ⇒ ⇒ 需要桌面端**先有发图 UI**（现在没有 —— 那个图片 input 是**聊天背景图**）⇒ ⇒ ⇒ 「静态图 → 枕叶」这一档今天**两端各缺一头** ⇒ ⇒ 现在做＝造一个**没人用**的能力 ⇒ ⇒ **不做**。❸ 端脑↔lobe 的 wire 形状缺口（承影仓 U+3551／本仓 U+3552 条）**一步都没修** ⇒ ⇒ 那条路**从未对上**。

④ **⚠ 圈码：本条占 U+3553（㕓）** —— 插前逐字扫九本账本（父仓 ＋ 移动端 ＋ 桌面端 ＋ src-tauri ＋ mobile/lib ＋ desktop/src ＋ mobile/android kotlin ＋ 端脑 ＋ synapse）⇒ ⇒ U+354E／354F／3550 各 2 处 ⇒ ⇒ **U+3553 各 0 处** ⇒ ⇒ 取 **U+3553**。字形由 `String.fromCodePoint(0x3553)` 生成，不手打。

**Updated**: 2026-11-16 (㕏 **「附件不止图片了 —— 而且界面上那个「端脑」该叫「大脑」」** —— 承影仓 U+354E 条（附件泛化那族），本条记**落点**、**文案口径**、**判据与变异**、**读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-16 | authority=measured | scope=project | source=影仓 U+354E 条（用户诉求逐字：「大脑为什么错误信息显示的是端脑，需要支持全类型文件格式」）｜ 改动：lib/multimodal/attachment_encoder.dart **新** ＋ lib/multimodal/image_input_handler.dart（撤掉上一刀的「图片专用编码器」）＋ lib/multimodal/multimodal.dart ＋ lib/multimodal/multimodal_input_manager.dart ＋ lib/providers/chat_provider.dart ＋ lib/utils/chat_state_l10n.dart ＋ lib/services/telencephalon/telencephalon_client.dart（`images` ⇒ `attachments`）＋ lib/l10n/app_{en,zh}.arb（**端脑→大脑** 24 处 ＋ 附件键收成一个）＋ lib/generated/l10n（3 份）＋ test/unit/attachment_wire_test.dart（**改名** ＋ 扩到 18 条）＋ test/unit/chat_provider_test.dart（附件族改口径 ＋ 扩到 6 条）＋ test/widget/flows_screen_test.dart ⇒ ⇒ **13 个文件** ＋ 零新增依赖 ｜ 读数：移动端全量 **987 过 / 0 红 / 13 跳**（上一刀 980 ＋ 本刀 7）＋ flutter analyze 改动文件 **0 新发现**（4 条 info 全在 `telencephalon_client.dart` 的**存量**行 786／787／1265／1441 ⇒ ⇒ 不代修）＋ 变异**一处当场红**（`toJson` 不带 `attachments` ⇒ **2** 条红）｜ 闸：**15 绿 / 8 红**（八道红**零命中本刀文件**）| status=active | supersedes=none

① **✅ 落点 A：附件按扩展名分档（新建 `attachment_encoder.dart`）** —— ❶ 扩展名 ⇒ MIME ⇒ 档（image／text／pdf／audio／**unsupported**）⇒ ⇒ 一律 **base64 内联**（**只有一种编码** ⇒ ⇒ 端脑只解一次）⇒ ⇒ 载荷带 `filename`（模型要知道这是个什么文件）。❷ ⚠️ **分档的依据是扩展名／MIME，不是「用户是从哪儿选的」** ⇒ ⇒ 「＋」里选的一个 `.txt` 与一个 `.jpg` 走**同一条路**（各自按自己的 MIME 分档）⇒ ⇒ 否则「从相册选」这个**来源**会决定能不能发 ⇒ ⇒ 用户会看到「同一份文件，换个入口就能发」。❸ ⚠️ **撤掉上一刀那个「图片专用」的编码器**（`image_input_handler` 里那份）⇒ ⇒ 避免**同一规则写两份实现** ⇒ ⇒ 变异只打掉一份、另一份把断言喂饱 ⇒ ⇒ 判据假绿。❹ ⚠️ **文本类的上限单独更严**（256KB）⇒ ⇒ 文本类会**整段进 prompt**（不是当图片那样由模型「看」）⇒ ⇒ 10MB 的文本会把这一轮的上下文顶爆 ⇒ ⇒ 「能发」不等于「发得出去」。❺ ⚠️ **零新增依赖**：MIME 用**扩展名表**（不引 `package:mime`）⇒ ⇒ 手机上的文件来自相机／相册／文件管理器，扩展名都是明确的。

② **✅ 落点 B：provider 按档真发，不支持的明确说清** —— ❶ 图片／纯文本／PDF／wav／mp3 ⇒ ⇒ **真发**；**还没接的那一档**（视频／Word/Excel／别的音频格式）⇒ ⇒ **明确报错**，且理由要说清是**「这一类还没接」**⇒ ⇒ 不是「你配得不对」⇒ ⇒ 用户去换模型**也没用**⇒ ⇒ 不能让他白折腾。❷ 附件那两个 l10n 键**收成一个**（`chatAttachmentFailed`，带 `{reason}`）⇒ ⇒ 理由变了 ⇒ ⇒ 两句合成一句 ⇒ ⇒ **不拆成两句** ⇒ ⇒ 用户看到的横幅**带原因**（「unsupported file type: .mp4」／「file is too large …」）。

③ **✅ 落点 C：界面上那个「端脑」改成「大脑」（口径写清）** —— ❶ 用户诉求逐字：「大脑为什么错误信息显示的是端脑」⇒ ⇒ 逐字扫 `app_zh.arb` ⇒ ⇒ **「端脑」出现 21 处** ⇒ ⇒ 不是一两处，是**系统性**的架构名外泄 ⇒ ⇒ 而产品里**「大脑」本来就是用户的说法**（`encephalonStart`「启动大脑」…）⇒ ⇒ 两种叫法在同一个界面里并存 ⇒ ⇒ 用户得自己猜。❷ ⚠️ **口径**（用户**没答**这一格 ⇒ ⇒ 按最佳判断定，并写进台账）：**普通用户**会读到的**错误提示与说明文字**（AG-UI 提示、身份页、任务提示、后台服务、MCP 读失败、导航标签）⇒ ⇒ 换成「大脑」；**运维配置项**（端脑后端地址／管理员令牌／影子锁）与**开发者日志**里的「端脑」⇒ ⇒ **保留** ⇒ ⇒ 那里它指的是**一个具体的服务实例**，换掉反而丢了信息。❸ 实际改了 **zh 16 处 ＋ en 8 处**（en 另有 4 处本就是「brain」/「Brain」）⇒ ⇒ 改完 en 里剩下的 4 处**恰好**是日志 1 处 ＋ 运维配置 3 处 ⇒ ⇒ 与口径**逐字吻合**。❹ ⚠️ `flows_screen_test.dart` 那条判据**逐字钉了**「Telencephalon Flows」⇒ ⇒ 改文案后它红 ⇒ ⇒ 改口径（→ 'Brain Flows'）⇒ ⇒ 并在注释里写清**为什么逐字钉**（那个测试把 widget locale 强制成 `en`，而 `currentL10n()` 取的是**系统语言**⇒ ⇒ 两者可能不一致 ⇒ ⇒ 用它断言会**时红时绿**）。

④ **⚠️ 途中一格（自己踩出来、当场修掉的）** —— **批量改 arb 时「整行替换」会把长文案的后半截丢掉** ⇒ ⇒ JSON 的字符串**没闭合** ⇒ ⇒ arb 整个坏掉 ⇒ ⇒ ⚠️ **而且报错指向的是「解析停下来」的地方，不是「真正坏的那行」**（`gen-l10n` 报第 399 行，真正坏的是第 372 行）⇒ ⇒ 得**逐行扫引号配对**才找得全 ⇒ ⇒ 修法：**行内替换**（只换行内那一段）⇒ ⇒ 这是「批量改文案」这一族的新坑 ⇒ ⇒ 记下来。

⑤ **✅ 判据与变异** —— ❶ `attachment_wire_test.dart`（**改名** ＋ 扩到 **18** 条）：扩展名→MIME→档逐条（含大写扩展名）／ 视频／Word/Excel／别的音频格式／无扩展名 ⇒ **带原因失败** ／ base64 与文件字节**逐字**一致 ／ **data 不带 `data:` 前缀** ／ **filename 带上** ／ 读不出 ／ 太大 ／ **文本类太大** ／ `toJson` 的键名与形状 ／ 没附件 ⇒ **不带** `attachments` 键 ／ 空列表 ⇒ 也不带。❷ `chat_provider_test.dart` 附件族改口径并扩到 **6** 条：**图片真发**（请求体带 attachments ＋ base64 **逐字**一致）／ **文本文件真发** ／ **PDF 真发** ／ **相机照片真发**（它就是一张图片）／ **这一档还没接 ⇒ 明确报错**（理由要说清）／ 格式不认识 ／ 读不出 ／ 件数超 ／ 「不是文件」的音频字节。❸ ⚠️ **三处旧判据的口径都变了**：旧判据钉的是「端脑只处理纯文本」⇒ ⇒ 现在那句话**对图片／相机照片／音频文件都是假的**⇒ ⇒ 同一个意图（「不许静默丢附件」）换更狠的钉法。❹ **变异**：`toJson` 不带 `attachments` ⇒ ⇒ **2** 条红 ⇒ ⇒ 证明判据有牙。

⑥ **⚠️ 仍然欠着的** —— ❶ **真机读数欠**（要真编 APK ＋ 真编 `.so`）⇒ ⇒ 「丢份 PDF 过去真能被读」那一格还没在 MIX 4 上跑过。❷ **视频仍未通**（明确说清「这一类还没接」）⇒ ⇒ 要通得**抽帧**（要引 ffmpeg）⇒ ⇒ 本刀**没引**。❸ **Word/Excel 那类二进制仍未通**（要通得先有解析器）。❹ ⚠️ 本刀的 arb 改动是**隔离 worktree** 落库的（兄弟在飞同一批 arb）⇒ ⇒ 主树工作树里他那 5 行**逐字未动**（diff 核对过：主树与隔离树的 arb 差异**恰好**是那 5 行）⇒ ⇒ 提交树面是「HEAD ＋ 我这些改动」。❺ 真 CI 待取（本刀未推远端）。❻ ⚠️ 移动端全量读数**不是本刀独占**（共享工作树：兄弟的内建相机重构那族也在飞）。

⑦ **⚠ 圈码：本条占 U+354F（㕏）** —— 插前逐字扫九本账本（父仓 ＋ 移动端 ＋ 桌面端 ＋ src-tauri ＋ mobile/lib ＋ desktop/src ＋ mobile/android kotlin ＋ 端脑 ＋ synapse）⇒ ⇒ U+354B／354C／354D 各 2 处（上一刀那三本）⇒ ⇒ **U+354F 各 0 处** ⇒ ⇒ 取 **U+354F**。字形由 `String.fromCodePoint(0x354F)` 生成，不手打。

**Updated**: 2026-11-16 (㕌 **「照片能真发出去了 —— 撤掉「端脑链路当前只处理纯文本」那道硬拦」** —— 承影仓 U+354B 条（端脑协议收图片位那族），本条记**落点**、**判据与变异**、**读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-16 | authority=measured | scope=project | source=影仓 U+354B 条｜ 改动：lib/multimodal/image_input_handler.dart（`ImageEncodeResult` ＋ `encodeForTelencephalon` ＋ 两个上限常量 ＋ 扩展名→MIME 表）＋ lib/multimodal/multimodal_input_manager.dart（露一个口）＋ lib/providers/chat_provider.dart（撤硬拦 ＋ 图片真发 ＋ `_setImageFailure`）＋ lib/utils/chat_state_l10n.dart（新错误键）＋ lib/services/telencephalon/telencephalon_client.dart（`SendMessageRequest.images` ＋ `toJson` 带出）＋ lib/l10n/app_{en,zh}.arb（各改 1 键 ＋ 增 1 键）＋ lib/generated/l10n（3 份）＋ test/unit/chat_provider_test.dart（改 1 条口径 ＋ 新 3 条）＋ test/unit/image_attachment_wire_test.dart **新** ⇒ ⇒ **12 个文件** ＋ 零新增依赖 ｜ 读数：移动端全量 **980 过 / 0 红 / 13 跳**（基线 960 ＋ 本刀 20）＋ flutter analyze 改动文件 **0 新发现**（4 条 info 全在 `telencephalon_client.dart` 的**存量**行 781／782／1260／1436 ⇒ ⇒ 不代修）＋ 变异**一处当场红**（`toJson` 不带 `images` ⇒ **2** 条红）｜ 闸：**15 绿 / 8 红**（八道红**零命中本刀文件**）| status=active | supersedes=none

① **⚠️ 取证：那道硬拦把**照片**也一并挡了** —— 用户实测逐字「端脑链路当前只处理纯文本，图片、文件等附件暂不支持」⇒ ⇒ 那是 `chat_provider.dart` 的 `generateResponseWithAttachments` ⇒ ⇒ 旧实现对**任何**附件都直接报错（本地 LiteRT 下线后，附件没有第二条路可走）⇒ ⇒ 但那句文案**对图片是假的**（图片本来就不该被这条拦住）⇒ ⇒ 而且它**只说结论不说原因**（用户不知道「换个模型行不行」「重拍行不行」）。

② **✅ 落点 A：读成 base64 ＋ 从扩展名推 MIME** —— ❶ `ImageInputHandler.encodeForTelencephalon` 读文件 ⇒ ⇒ `{media_type, data}`（`data` 是**纯 base64**、**不带** `data:` 前缀 ⇒ ⇒ 拼前缀是**端脑那一端**的活）⇒ ⇒ MIME 由**扩展名**推（jpg/jpeg/png/webp/gif）⇒ ⇒ 媒体类型这件事**只有这一层**知道 ⇒ ⇒ 别处各猜一份 ⇒ ⇒ 迟早漂。❷ ⚠️ **读不出／格式不认识／太大 ⇒ 一律带原因失败** ⇒ ⇒ **绝不许把一段未知字节假装成图片发出去**（上游会拿它当图片解 ⇒ ⇒ 然后报一个**指向别处**的错误）⇒ ⇒ HEIC 之类落在表外 ⇒ ⇒ 明确报错（相机插件默认出 JPEG ⇒ ⇒ 这四个覆盖了**实际会出现**的形态）。❸ ⚠️ **上限两端必须一致**（10MB／8 张，与端脑那侧同值）⇒ ⇒ 否则会出现「客户端放行、端脑拒」⇒ ⇒ 那种错会指向别处。

③ **✅ 落点 B：撤掉硬拦，图片**真发** ——** ❶ `generateResponseWithAttachments` 把附件**分类**：**图片**这一刀通了 ⇒ ⇒ 读成 base64 ⇒ ⇒ 填进 `images` ⇒ ⇒ **真发**；**视频／文件／音频** ⇒ ⇒ 仍然**明确报错**（这一刀只通图片）⇒ ⇒ 但**不许静默丢**。❷ ⚠️ **文案必须改准**：`chatAttachmentNotAvailable` 改成「图片可以直接发给模型看了；视频、文件、音频这条链路还没接上」⇒ ⇒ 一句假的提示比没有提示更坏（用户会以为图也没发出去）⇒ ⇒ 新增 `chatAttachmentImageFailed`（带 `{reason}`，形状与既有 `chatSorryError` 一致）⇒ ⇒ 界面**不说中文硬串**。❸ 发成功 ⇒ ⇒ **候选行清空** ⇒ ⇒ 否则用户再点一次发送 ⇒ ⇒ 那张图会被**再发一遍**。

④ **✅ 判据与变异** —— ❶ `test/unit/image_attachment_wire_test.dart` **14 条新**（扩展名→MIME 逐条 ／ 大写扩展名 ／ 不认得的格式带原因失败 ／ 没有扩展名带原因失败 ／ base64 与文件字节**逐字一致** ／ **data 不带 `data:` 前缀** ／ 读不出的文件带原因失败 ／ 太大的图带原因失败 ／ `toJson` 的键名与形状 ／ 没图 ⇒ **不带** `images` 这一键 ／ 空列表 ⇒ 也不带）。❷ `test/unit/chat_provider_test.dart`：**旧的那条判据「带图片 ⇒ 明确报错，且根本没到端脑」钉的是「端脑只处理纯文本」⇒ ⇒ 而那句话现在是假的** ⇒ ⇒ 同一个意图（「不许静默丢附件」）**换一条更狠的钉法** ⇒ ⇒ 请求体里必须带那张图，且 base64 与文件字节**逐字**一致 ⇒ ⇒ 另加「格式不认识 ⇒ 明确报错且根本没到端脑」／「文件读不出 ⇒ 同」／「视频附件 ⇒ 仍明确报错」／「相机照片 ⇒ 仍明确报错」／「音频 ⇒ 仍明确报错」。⚠️ Mock 加了 `lastRequest` ⇒ ⇒ 因为**图真的发了** ⇒ ⇒ 「没发」那个计数**证明不了**「图在不在里面」。❸ **变异**：`toJson` 不带 `images` ⇒ ⇒ **2** 条红 ⇒ ⇒ ⚠️ 补强**之前**只有 1 条（那条只断言了请求**对象**）⇒ ⇒ **「请求对象里有图」≠「请求体里有图」** ⇒ ⇒ 真机上发出去的是 `toJson()` 的结果 ⇒ ⇒ **两处都得钉**。

⑤ **⚠️ 仍然欠着的** —— ❶ **真机读数欠**（要真编 APK ＋ 真编 `.so`）⇒ ⇒ 「拍完真能问」那一格还没在 MIX 4 上跑过。❷ **视频附件仍未通**（界面明确报错，不说假话）⇒ ⇒ 那是「还没做」。❸ **桌面端零改动**：桌面端**对话页没有发图入口**（`SettingsPage` 那个图片 input 是**聊天背景图**）⇒ ⇒ 协议位已共用。❹ **兄弟在飞的重构**：`in_app_camera_page.dart` → `in_app_camera_overlay.dart` ＋ `in_app_camera_view.dart` 那一刀**在本刀期间**发生 ⇒ ⇒ 本刀**没碰**它 ⇒ ⇒ 但移动端全量读数**不是本刀独占**（共享工作树）。❺ 真 CI 待取（本刀未推远端）。❻ ⚠️ 本刀的 arb 改动是**隔离 worktree** 落库的（兄弟在飞同一批 arb）⇒ ⇒ 主树工作树里他那 5 行**逐字未动** ⇒ ⇒ 提交树面是「HEAD ＋ 我这两个键」。

⑥ **⚠ 圈码：本条占 U+354C（㕌）** —— 插前逐字扫九本账本（父仓 ＋ 移动端 ＋ 桌面端 ＋ src-tauri ＋ mobile/lib ＋ desktop/src ＋ mobile/android kotlin ＋ 端脑 ＋ synapse）⇒ ⇒ U+3544…U+354A 各 2–3 处（全在父仓）⇒ ⇒ **U+354C 各 0 处** ⇒ ⇒ 取 **U+354C**。字形由 `String.fromCodePoint(0x354C)` 生成，不手打。

**Updated**: 2026-11-16 (㌧ **「手机这一侧也要说清每条模型吃什么输入、那份模态是从哪来的」** —— 承影仓 U+3543 条（输入格式收口成一份真源），本条记**落点**、**判据**、**读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-16 | authority=measured | scope=project | source=影仓 U+3543 条｜ 改动：lib/services/telencephalon/telencephalon_client.dart（`RegisteredModel` 加 `inputModalities` ＋ `inputModalitiesSource` ＋ `fromJson` 读两个新字段）＋ lib/screens/providers_screen.dart（芯片文案里写模态 ＋ 供应商卡片加一行「输入模态来源」 ＋ 两个助手函数）＋ lib/services/models/known_models.dart（文件头明确「只管自持/本地模型」）＋ lib/l10n/app_zh.arb ＋ app_en.arb（各 4 键）＋ lib/generated/l10n（gen-l10n 重生成 3 份）＋ test/widget/providers_screen_test.dart（＋2 条判据）⇒ ⇒ **8 个文件** ＋ 零新增依赖 ｜ 读数：本刀文件 **16 过 / 0 红**（含新增 2 条）＋ 移动端全量 **945 过 / 0 红 / 13 跳**（＋2）＋ flutter analyze 改动三文件 **0 新发现**（存量 4 条 info 不代修） | status=active | supersedes=none

① **⚠️ 为什么要显示模态 ＋ 来源** —— 模态回答「这条模型吃什么」（能不能传图/音）；来源回答「那份模态是谁说的」（上游真给的 ＝ 还是我们按官方文档预设的）⇒ ⇒ **只给最终值不说来源** ⇒ ⇒「上游真给的」与「我们猜的」在界面上长得一样 ⇒ ⇒ 猜错了没人发现。

② **✅ 落点** —— ❶ `RegisteredModel` 加两个字段（`inputModalities` ＝ 词表里的模态；`inputModalitiesSource` ＝ `upstream`/`catalog`/`default`）⇒ ⇒ 字段名与端脑逐字一致（两端同一份数据）。❷ 芯片文案：`能力 · 模态 · id` —— **只吃文本不写模态**（那是兜底默认值 ⇒ ⇒ 每条都写出来全是噪音）⇒ ⇒ 只在「不止文本」时显示。❸ 供应商卡片加**一行**「输入模态来源：上游标注 · 按官方文档预设 · 默认」⇒ ⇒ 用到的来源**都列出来**（顺序固定）。❹ `known_models.dart` 文件头补一段：**它只管自持/本地模型**；云供应商那份**只走大脑** ⇒ ⇒ 两处不许各抄一份。

③ **✅ 判据与读数** —— ❶ **＋2 条**：模态进芯片文案（`llm · text/image · gpt-4o`）＋ 来源那一行在（`Preset from official docs`）；**负控**：只吃文本 ⇒ 芯片**不**写模态、但来源**照样**说（`Default (text only)`）。❷ 本刀文件 **16 过 / 0 红**；移动端全量 **945 过 / 0 红 / 13 跳**（＋2）＋ `flutter analyze` 改动三文件 **0 新发现**（存量 4 条 info 在 765/766/1244/1420 ⇒ ⇒ 不代修）。

④ **⚠️ 仍然欠着的** —— ❶ **真机那一格没跑**（判据用的是假上游 ⇒ ⇒ 真机上供应商页那一行长什么样没看过）。❷ **自持模型那张表**（`known_models.dart`）的词表比大脑那份少一个 `pdf` ⇒ ⇒ 暂不扩。❸ 桌面**供应商页**那处模型行还没显示模态（只有模型管理页有）⇒ ⇒ 手机与桌面的覆盖面暂不齐。

⑤ **⚠ 圈码：本条占 U+3327（㌧）** —— 插前**逐字扫五本账本**（父仓 ＋ 移动 ＋ 桌面 ＋ synapse ＋ 端脑）的字形命中 ⇒ ⇒ 取 **U+3327**（五本皆 0 命中）⇒ ⇒ 字形由 `String.fromCodePoint(0x3327)` 生成，不手打。

**Updated**: 2026-11-16 (㌥ **「供应商页要说出这份模型清单是『实时拉的』还是『按官方文档预设的』」** —— 承影仓 U+3541 条（云供应商里 MiniMax 三四条 ＋ 「拉不到可用模型」那一格），本条记**落点（端脑那条 `models_source` 落到手机这一侧）**、**判据**、**读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-16 | authority=measured | scope=project | source=影仓 U+3541 条（用户诉求逐字：「如果供应商不支持接口获取可用模型需要根据供应商接口文档预设」）｜ 改动：lib/services/telencephalon/telencephalon_client.dart（`RegisteredProvider` 加 `modelsSource` ＋ `fromJson` 读 `models_source`）＋ lib/screens/providers_screen.dart（供应商卡片上标出「这份清单按官方文档预设（不是实时拉的）」）＋ lib/l10n/app_zh.arb ＋ app_en.arb（各 1 键）＋ lib/generated/l10n（gen-l10n 重生成 3 份）＋ test/widget/providers_screen_test.dart（＋3 条判据）＋ 本条 ⇒ ⇒ **6 个文件** ＋ 零新增依赖 ｜ 读数：本刀文件 **14 过 / 0 红**（含新增 3 条）＋ 移动端全量 **940 过 / 0 红 / 13 跳**（比上轮 +3＝本刀那 3 条） | status=active | supersedes=none

① **⚠️ 为什么要标出来** —— 端脑在「上游**压根没有**『模型列表』这个接口」（Google 的 OpenAI 兼容面 ⇒ 404；百度千帆 ⇒ 302）时会顶上**按官方文档预设的清单** ⇒ ⇒ 那份清单**不是实时拉的** ⇒ ⇒ 界面不说 ⇒ ⇒ 用户以为「拉通了」⇒ ⇒ 「失败长得像成功」。

② **✅ 落点（对齐大脑那条字段）** —— ❶ `RegisteredProvider` 加 `modelsSource`（`json['models_source']`；老数据没这个键 ⇒ `null` ⇒ 界面**不乱标**）⇒ ⇒ 字段名与端脑逐字一致（两端同一份数据）。❷ 供应商卡片在**错误行下面**加一行「这份清单按官方文档预设（不是实时拉的）」⇒ ⇒ 与上面那条真因（`lastError`）同时在 ⇒ ⇒ 既有清单、又说清它的来历。❸ l10n 两个 arb 各 1 键（`providerModelsFromDocs`）＋ `flutter gen-l10n` 重生成（3 份生成物）⇒ ⇒ 界面不说中文硬串。

③ **✅ 判据（3 条）** —— ❶ 清单是「按文档预设」⇒ ⇒ 界面**标出来**；❷ 清单是实时拉的 ⇒ ⇒ **不标**（否则标记成摆设）；❸ 老数据没这个字段 ⇒ ⇒ **不标**（「不知道来源」时不许乱说）。

④ **⚠️ 仍然欠着的** —— ❶ **真机那一格**：本刀读数是**宿主跑单测**，装机后「刷新模型」看到那行字的那一格未跑。❷ `lib/services/models/known_models.dart` 里那条 MiniMax 族仍是**已下线**的 `['minimax-m2','abab']`（官方 FAQ 把 M2.x 列在**历史模型**里）⇒ ⇒ 那是**存量债**，本刀没碰（不代修、不销账）。❸ 移动端那条 `minimax-abab` 的图标映射（providers_screen.dart:641）还留着**退役**的预设 id ⇒ ⇒ 同属存量债。

**Updated:** 2026-11-12 (㌢ **「模拟用户行为一轮只授权一次 —— 支付等敏感前台包一出现，缓存当场作废退回逐次问」** —— 本条记**取证（执行时闸是无状态纯判定 ⇒ 每条调用都弹）**、**第一因（「每次询问」档的粒度是「每条调用」，用户要的粒度是「一轮任务」）**、**第二因（「一轮」的边界与「敏感」的判定都要落在机械可见的读数上）**、**第三因（共享工作树上按文件粒度提交会带走别人的在飞行 ⇒ 提交树要从 HEAD 重放自己的 hunk 构造）**、**这一刀的落点**、**途中那几课**、**判据与分级读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-12 | authority=measured | scope=project | source=官方取号闸 --next（取样时刻 2026-11-12T08:14:31.864Z ｜ HEAD 534da85 ⇒ 移动端提交树面水位 U+3320 ⇒ 候选头一个 U+3322（U+3321 已被桌面端 ㌡ 占，闸自动跳过））＋ 临时 worktree（HEAD 检出＋仅本刀 14 hunk）实证三件套 80/80 全绿 ＋ analyze 本刀文件零命中（全项目 57 条存量 info、零 error）＋ gen-l10n 产物 NotificationsRead 零命中（兄弟 6 键零混入）｜ 改动：lib/services/capabilities/sensitive_packages.dart（**新增** 敏感前台包清单＋纯函数）＋ lib/providers/chat_provider.dart（6 处：import／轮内两字段／漏斗清缓存／_needsApproval 一轮一次放行／_runToolCall 敏感守卫／approveToolCall 记缓存）＋ lib/widgets/settings/capability_grants_section.dart（2 处：调用点带能力参数＋_modeDescription 签名加参数＋mobileUse 分支）＋ lib/l10n 两个 arb（各 1 键）＋ lib/generated/l10n（gen-l10n 重生成 3 份）＋ test/unit/chat_provider_tool_test.dart（streamOverride 时序 mock＋6 条新测）＋ AGENTS.md（本条）⇒ ⇒ **11 个文件（1 新增）** ＋ 零新增依赖 ＋ 零 ci.yml 改动 ＋ **构造式提交**（从 HEAD 重放本刀 14 个 hunk，兄弟「通知读取」在飞面的 5 个 hunk 机械排除、原样留在共享工作树）⇒ ⇒ 不碰兄弟在飞面 ｜ 读数：见 ⑦ | status=active | supersedes=none

① **⚠️ 取证：执行时闸是无状态纯判定 ⇒ 「每次询问」档每条调用都弹**
　❶ 原 _needsApproval(ClientTool tool) 只看两件事：tool.requiresApproval ＋ 档位是否 askEveryTime —— **不看历史、不看现场** ⇒ ⇒ mobileUse 一族 6 个工具（mobile_read_screen／tap／long_press／swipe／find_and_click／global_action）在默认「每次询问」档下**每条调用**都弹 Allow/Deny 卡片。
　❷ 用户实测：任务页关掉后，每个动作都要授权、不授权无法进入下一步 ⇒ ⇒ 一轮 5 个动作 ＝ 5 张卡片 ＝ 任务被授权打断 5 次。
　❸ 「悬浮窗」全仓 grep **零命中** ⇒ ⇒ 用户句中点名的另一半诉求（无障碍以悬浮窗运行）是**功能缺失**，登记欠着（见 ⑧❶）。

② **⚠️ 第一因：「每次询问」档的粒度是「每条调用」，用户要的粒度是「一轮任务」**
　❶ 用户拍板的语义：模拟用户行为**一轮授权一次**，除非支付等更敏感的行为（仍逐次）。
　❷ ⇒ ⇒ **通用形态：执行闸的判定粒度要与用户心智的任务粒度对齐** —— 「能力 × 档位」二维表管不住「这是本轮第几次调用」，要在闸里引入**轮内状态**（缓存）。

③ **⚠️ 第二因：「一轮」的边界与「敏感」的判定都要落在机械可见的读数上**
　❶ 「一轮」＝ 一次发送：发送／重试／撤销重发全部入口都汇到 _sendToTelencephalon 漏斗 ⇒ ⇒ 缓存清零放漏斗开头，天然覆盖所有入口（缓存跟着「一轮」走，不跟着会话走）。
　❷ 「敏感」＝ 支付类 App 到前台：客户端唯一机械可见的「现在在谁家 App」是 mobile_read_screen 结果里的 foregroundPackage ⇒ ⇒ 敏感清单按包名判（支付宝／微信／云闪付 3 包），**宁短勿错**（放错包名 ＝ 例外永不生效 ＝ fail-open；银行族核真后另刀扩展）。
　❸ 方向性：敏感目标出现 ⇒ 缓存当场作废退回逐次问（宁可多问不可错放）；foregroundPackage 为 null 不升级（收紧需要证据）；数据面能力（日历/通知…）不进缓存、维持逐条问。

④ **⚠️ 第三因（本刀最贵的一课）：共享工作树上「按文件粒度提交」会带走别人的在飞行**
　❶ 拟提交的文件里，capability_grants_section.dart 有兄弟 3 个 hunk、两个 arb 各有兄弟 1 个 hunk（「通知读取」在飞面，其测试还带着 analyze error）⇒ ⇒ 直接 hash-object 整文件 ＝ 替别人提交半成品。
　❷ 上一刀曾论证「行级拆分不可行」（枚举/switch 穷尽性/gen-l10n 产物链耦合）⇒ ⇒ **本刀证伪**：那些耦合是「工作树合并态」的属性，不是「我的改动」的属性 —— 本刀每一个 hunk 都不含兄弟的行 ⇒ ⇒ 从 HEAD 出发只重放**本刀的 14 个 hunk**（git diff 按 hunk 机械过滤：本刀特征串保留、兄弟特征串丢弃），apply 到 HEAD 检出的临时 worktree。
　❸ ⇒ ⇒ **通用形态：共享工作树上的提交树不是「工作树文件的子集」，是「HEAD ＋ 自己的 diff」** ⇒ ⇒ 拆分的正确单位是 **hunk**，不是文件；可行性要拿「hunk 是否纯净」判，不要拿「文件是否共享」判。
　❹ 配套：gen-l10n 产物不能拿工作树那份（含兄弟 6 键的 getter）⇒ ⇒ 在 worktree 用过滤后的 arb 重跑 gen-l10n ⇒ ⇒ 产物回到「HEAD＋本刀键」的规范形状（实测 NotificationsRead 零命中）。

⑤ **✅ 这一刀的落点（11 个文件 ＋ 1 新增 ＋ 零新增依赖）**
　❶ **新增** lib/services/capabilities/sensitive_packages.dart —— sensitiveForegroundPackages（com.eg.android.AlipayGphone ＋ com.tencent.mm ＋ com.unionpay）＋ 纯函数 isSensitiveForegroundPackage(String?)。
　❷ **改** lib/providers/chat_provider.dart 6 处 —— import；_turnGrantedMobileUse（Set<Capability>）＋ _sensitiveTargetSeenThisTurn（bool）两字段；_sendToTelencephalon 开头清缓存（一轮＝一次发送）；_needsApproval 一轮一次放行分支（mobileUse 已点头 && 本轮未见敏感目标 ⇒ false）；_runToolCall 敏感守卫（mobileUse 且 result 是 Map 且 foregroundPackage 命中 ⇒ 置敏感标志＋清缓存）；approveToolCall 点头记缓存（只收 mobileUse）。
　❸ **改** lib/widgets/settings/capability_grants_section.dart 2 处 —— 副标题拼接把 capability 传进 _modeDescription；签名加参数＋mobileUse 在「每次询问」档改用新文案（设置页说的必须与闸的真实行为一致，否则设置页在说谎）。
　❹ **改** arb ×2 各 1 键 capabilityAuthAskMobileUseDesc ＋ gen-l10n 重生成 3 份。
　❺ **改** test/unit/chat_provider_tool_test.dart —— ToolMockClient 加 streamOverride（StreamController 实时流，模拟「端脑收到结果才发下一条」）＋ 新 group 6 条：首次弹／同轮第二次不弹／下一轮重新弹／敏感包出现缓存作废后续每步重弹／其他能力不受缓存影响／敏感清单纯函数。

⑥ **⚠️ 途中那几课**
　❶ 同一轮多条 tool_call 的时序测试：静态一次性 yield 的 mock 做不出「approve 后下一条自动放行」⇒ 必须 StreamController 实时 add（端脑本来就是这么发的：收到结果才发下一条）。
　❷ worktree 全量验证链在 Windows 上 pub get 报 Developer Mode（插件 symlink 需要）⇒ ⇒ 不影响 test／analyze／gen-l10n（80/80 绿）；真机构建时再看。
　❸ git diff 的 hunk 里「+ 行」是判断归属的依据，但 hunk 的**上下文行**可能含对方的代码 ⇒ apply 失败是 fail-closed 的安全失败（本刀 14 hunk 一次通过，未触发）。

⑦ **✅ 判据与分级读数（全部实测，都在「HEAD＋仅本刀」的临时 worktree 上取）**
　❶ **判据级**：三件套 **80/80 全绿**（chat_provider_tool_test 23 ＋ capability_grants_test 42 ＋ capability_tool_card_test 15）；flutter analyze 全项目 57 条（HEAD 存量 info）**本刀 5 个改动文件零命中、全项目零 error**。
　❷ **隔离级**：过滤 patch 丢弃兄弟 5 个 hunk（grants×3＋arb×2）、保留本刀 14 个；apply 后 worktree git status 恰 6 格（5 M ＋ 1 ??）⇒ ⇒ 兄弟的行零混入；共享工作树原样。
　❸ **预期读数变化（预期，非实测）**：真机一轮任务只弹 1 张授权卡；进入支付宝等敏感 App 后该轮每步重新弹；数据面能力仍逐条弹；设置页「每次询问」档手机操作的副标题变成新文案。真机级与真 CI 级**待取**（推 origin ＋ 真机）。

⑧ **⚠️ 仍然欠着的**
　❶ **悬浮窗运行模式**（用户句中点名的另一半）：无障碍服务以悬浮窗承载 ⇒ SYSTEM_ALERT_WINDOW 权限＋悬浮窗 UI＋生命周期，大件另刀（产品形状未定，开工前先问）。
　❷ **敏感清单只有 3 包**（宁短勿错）⇒ 银行族包名核真后另刀扩展。
　❸ push origin 待用户决定（本刀 ＋ 此前 d33e22f／2770527／534da85 都未推）。
　❹ 本刀在真 CI 上的读数待回填（构造式提交的第一次真 CI 验证）。

⑨ **⚠ 圈码：本条占 U+3322（㌢）** —— 号按**官方口径**在**提交树面**取（取样时刻 2026-11-12T08:14:31.864Z ｜ HEAD 534da85 ⇒ 移动端水位 U+3320 ⇒ 候选头一个 U+3322，U+3321 已被桌面端 ㌡ 占）⇒ ⇒ 方块字由 String.fromCodePoint 生成，不手打。

**Updated:** 2026-11-11 (㌠ **「助手回复也是一张卡片 —— 卡片下方带读数行：时间 · token 速度 · 总量」** —— 本条记**取证（端脑流两面都无 usage ＋ 桌面端先例）**、**口径（客户端估算 · 首 delta 起算 · 没流过不挂）**、**这一刀的落点**、**途中那几课**、**判据与分级读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-11 | authority=measured | scope=project | source=端脑 SSE 两面（客户端 `StreamEvent` 字段清单无 usage ＋ 服务端 shadow.rs 的 `TelencephalonStreamEvent` 形状 `Delta{ text }`／`Done{ reply, state, timestamp }` 无 usage）＋ 桌面端先例（`src/lib/tokenStats.ts` 注释逐字「do not reliably report usage on stream, so we approximate」＋ ConversationPage 的 meta 行：时间 HH:mm ＋ assistant 才挂「{{tokens}} tokens · {{speed}} tok/s」徽章）＋ 官方取号闸 --next（取样时刻 2026-11-11T07:55:51.586Z ｜ HEAD d33e22f5 ⇒ 移动端提交树面水位 U+331F ⇒ 候选头一个 U+3320）｜ 改动：lib/providers/chat_provider.dart（`MessageTokenStats` ＋ `estimateTokens`／`computeTokenStats` 与桌面端逐字同源 ＋ `ChatMessageModel` 增 createdAt／tokenStats ＋ 九个构造点全接线）＋ lib/widgets/chat_bubble.dart（助手气泡描边 ＋ `MessageMetaRow`）＋ lib/widgets/chat/local_chat_view.dart（读数行接线 ＋ HH:mm 格式化）＋ lib/l10n 两个 arb（各 1 键）＋ lib/generated/l10n（gen-l10n 重生成 3 份）＋ **新增** test/unit/chat_token_stats_test.dart（8 条）＋ **新增** test/widget/message_meta_row_test.dart（2 条）⇒ ⇒ **11 个文件（2 新增）** ＋ 零新增依赖 ＋ 不碰父仓 AGENTS.md 在飞面 ｜ 读数：见 ⑤ | status=active | supersedes=none

① **⚠️ 取证：端脑的流里没有 usage ⇒ 总量只能客户端算**
　❶ **客户端面**：`StreamEvent` 全字段（type／agent／delta／conversationId／state／timestamp／error／clarification／name／args／result／latencyMs／toolCallId）—— **没有 usage**；移动端 lib 里原本没有任何 token 读数链路。
　❷ **服务端面**：`telencephalon/src/api/shadow.rs` 的 SSE 形状 `Delta{ text }`／`ToolCall`／`ToolResult`／`Done{ reply, state, timestamp }`／`Error` —— **没有 usage** ⇒ ⇒ 移动端要显真值，端脑 SSE 带 usage 是**服务端仓的另一刀**。
　❸ **桌面端先例（同一道题已答的形状）**：`tokenStats.ts` 客户端估算（CJK ≈1 token／字、拉丁 ≈4 字符／token、至少 1）；ConversationPage 每条消息下时间（HH:mm），assistant 且有 token_stats 才挂速度／总量徽章 ⇒ ⇒ **移动端照搬同一条算法与同一组常量** —— 两端数字才可比。

② **⚠️ 口径（三条硬规则，全部落进实现与测试）**
　❶ **估算不自创** —— `estimateTokens` 与桌面端逐字同源（同码位区间、同 ceil、同「至少 1」）⇒ 两端显示的总量不分叉。
　❷ **起算点是首个 delta** —— 速度反映**生成**不是排队；窗口为 0 ⇒ 速度 0（不许出负数速度）。
　❸ **没流过就不挂读数** —— 没收到过 delta ⇒ 整份 stats 为 null ⇒ 服务端历史切进来的回复**只显时间**（不编数字）；新测里有一条专门钉这一格。

③ **✅ 这一刀的落点（11 个文件 ＋ 2 新增 ＋ 零新增依赖）**
　❶ **改** chat_provider.dart —— `MessageTokenStats`（tokens／durationMs／tokensPerSecond）＋ `estimateTokens`／`_isCjkCodePoint`／`computeTokenStats`；`ChatMessageModel` 增 **createdAt**（现发＝落笔时刻；历史＝端脑记的 `turn.timestamp`）与 **tokenStats**；九个构造点全接线（用户／助手／问候／错误 system／历史轮次／工具卡片 upsert **透传**不丢）。
　❷ **改** chat_bubble.dart —— 助手气泡加描边（桌面端 border border-border bg-card 的同源形状；用户实底／系统错误底不描边）＋ 新增 `MessageMetaRow` 纯展示件（两字段全空 ⇒ 什么都不画）。
　❸ **改** local_chat_view.dart —— 助手文本气泡的卡片下方接读数行（工具卡片与附件气泡不带）；`_formatMessageTime` 手拼 HH:mm（不拉 DateFormat，省 locale data 初始化）。
　❹ **改** arb ×2 ＋ gen-l10n 重生成 3 份 —— `messageTokenStatsSummary`（占位符 tokens:int／speed:String；**中英同文**，桌面端 zh/en 本来就同文）。
　❺ **新增** test/unit/chat_token_stats_test.dart（8 条：估算四形／负窗夹零／40t·2s⇒20 tok/s／流完挂读数＋createdAt／无 delta 无读数）＋ test/widget/message_meta_row_test.dart（2 条）。

④ **⚠️ 途中那几课**
　❶ **分析器把「抄来的形状」里用不上的那半截揪出来了** —— 桌面端 `computeTokenStats` 的文档写着「fall back to request start」，照抄声明了 `requestStartedAt` ⇒ analyze 红 `unused_local_variable`。追到桌面端那个回落只喂**流中实时读数**；最终读数本来就要求见过 delta ⇒ 移动端装配里这个兜底是死变量 ⇒ 删。⇒ ⇒ **通用形态：移植一段逻辑时，注释里的每个分支要问「在我的装配里是否真的可达」—— 不可达的分支不是「照抄安全」，是死代码**。

⑤ **✅ 判据与分级读数（全部实测）**
　❶ **判据级**：flutter analyze 本刀 8 个 lib/test 文件**零命中**（全项目回到存量 61 条，全在未触碰文件）；新测 **10/10**；含既有三件套合计 **37 条全过**。
　❷ **码位闸级**：码位闸三面零违规 ＋ 取号闸复跑 EXIT=0（落笔后工作树面水位 U+3320 ⇒ 候选 U+3321 起 ⇒ 本条字形确实占住了 U+3320）。
　❸ **预期读数变化（预期，非实测）**：真机上助手回复卡片下方应显「HH:mm · N tokens · X.X tok/s」；从会话列表切进来的历史回复**只有时间没有读数**；流式生成中的临时气泡不显读数（流完落定才挂）。真机级与真 CI 级**待取**（需推 origin ＋ 真机）。

⑥ **⚠️ 仍然欠着的**
　❶ **速度／总量是估算读数** —— 真值要端脑在 SSE 里带 usage（服务端仓另刀）；届时客户端改用真值、估算退为兜底。
　❷ **桌面端 showTokenStats 是设置开关（默认关）；移动端常显**（用户点名要）⇒ 两端「默认可见性」不一致是有意的，要收口另加设置键。
　❸ **流中实时速度未做**（桌面端有 liveStats）—— 移动端只在流完落定后显示一次。

⑦ **⚠ 圈码：本条占 U+3320** —— 号按**官方口径**在**提交树面**取（取样时刻 2026-11-11T07:55:51.586Z ｜ HEAD d33e22f5 ⇒ 移动端水位 U+331F ⇒ 候选头一个 U+3320）⇒ ⇒ 方块字由 String.fromCodePoint 生成，不手打。

**Updated:** 2026-11-11 (㌟ **「语音是输入模式，不是另一个房间 —— 独立语音页并进对话页；消息与错误长按出毛玻璃菜单（复制／重试／撤销）」** —— 本条记**取证（两套语音链路的面读数 ＋ 松手挂附件的缺陷链）**、**第一因（同一能力两套承载面 ⇒ 内容换了管线 ⇒ 记忆断）**、**第二因（语音对话态松手把 PCM 当附件挂上去 ⇒ 端脑只收纯文本 ⇒ 每说一句白红一次）**、**这一刀的落点**、**判据与分级读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-11 | authority=measured | scope=project | source=官方取号闸 --next（取样时刻 2026-11-11T07:31:46.848Z ｜ HEAD 193e16d1 ⇒ 移动端提交树面水位 U+331E ⇒ 候选头一个 U+331F）＋ flutter analyze（本刀 6 个 lib 文件零命中）＋ flutter test（新测 8/8 ＋ 三件套 27 条）＋ 码位闸三面零违规 ｜ 改动：lib/widgets/chat/message_action_sheet.dart（**新增** 毛玻璃操作菜单）＋ lib/widgets/chat/local_chat_view.dart（消息气泡与错误横幅接长按）＋ lib/providers/chat_provider.dart（undoMessage／retryFromUserMessage／retryAssistantMessage／retryLastFailure ＋ stopAudioRecording 增 keepAttachment）＋ lib/screens/chat_screen.dart（对话态松手不再挂附件）＋ lib/router/app_router.dart（/voice 改渲染对话页本体＋进页即切语音输入态）＋ lib/l10n 两个 arb（各 4 键）＋ lib/generated/l10n（gen-l10n 重生成 3 份）＋ **新增** test/unit/chat_message_actions_test.dart（8 条）⇒ ⇒ **12 个文件（2 新增）** ＋ 零新增依赖 ＋ 不碰父仓 AGENTS.md 在飞面 ｜ 读数：见 ⑤ | status=active | supersedes=none

① **⚠️ 取证：语音有两个「房间」，其中一个不记记忆**
　❶ **独立语音页**（/voice ⇒ VoiceConversationScreen）：flutter_ai_toolkit 的 LlmChatView ＋ 进程内 BrainLlmProvider（encephalonMobileServiceProvider）⇒ 推理不进端脑的 /shadow/v1/conversations ⇒ ⇒ **说过的话在会话列表里找不到**（会话记录 ＝ 记忆的来源）。
　❷ **对话页语音对话态**（input bar 的 mic）：音频块走 WS 实时流 ⇒ 服务端 ASR ⇒ transcriptionStream ⇒ generateResponse ⇒ **每一句都落端脑会话** ⇒ ⇒ 这才是「能被记住的语音」。
　❸ **缺陷链**：conversation mode 下松手（onLongPressEnd ⇒ _stopRecordingAndSend）⇒ stopAudioRecording() **无条件**把 PCM 文件挂进 attachments ⇒ _sendMessage 看到 hasAttachments ⇒ generateResponseWithAttachments ⇒ 端脑链路只收纯文本 ⇒ **错误横幅** ⇒ ⇒ 语音对话**每说一句**就白红一次（转写那条其实已经进对话了）。

② **⚠️ 第一因：同一能力两套承载面 ⇒ 用户以为在延续对话，管线却换了**
　❶ ⇒ ⇒ **通用形态：一个能力（语音）不能有两个不互通的承载面** ——「只是输入方式不同」是用户的合理预期 ⇒ 面的实现顺着这个预期合并，而不是各造一页。
　❷ ⇒ ⇒ 合并的**判据**：合并后语音里的每一句都必须走与文字**同一条**会话链路 ⇒ 记忆（会话列表）找得到。

③ **⚠️ 第二因：语音对话态的松手路径把「实时流的副本」又当附件发了一遍**
　❶ ⇒ ⇒ **通用形态：同一段输入有多条路时，要有一条是**权威**的，其余路径不得再触发发送副作用** —— WS 流是权威路，本地 PCM 文件只是录音副产物 ⇒ 挂附件是第二条路在重复触发「发送」。
　❷ ⇒ ⇒ 修法：stopAudioRecording 增 keepAttachment（对话态 false），_stopRecordingAndSend 按 conversation mode 分流 ⇒ 文本态语义不变（录完挂附件看得见）。

④ **✅ 这一刀的落点（12 个文件 ＋ 2 新增 ＋ 零新增依赖）**
　❶ **新增** lib/widgets/chat/message_action_sheet.dart —— 毛玻璃 ＝ BackdropFilter(blur 18) ＋ 半透明底板（alpha 0.55）＋ 淡遮罩（alpha 0.25）⇒ 菜单浮在对话上、上下文隐约可见；返回 MessageAction（copy／retry／undo／dismiss）。
　❷ **改** local_chat_view.dart —— 消息气泡（工具卡片除外）与错误横幅包 GestureDetector(onLongPress)；动作按消息类型裁剪：复制只给有文字的；重试只给 user／assistant 文本气泡；工具卡片整格不给（授权／执行／回传挂着号，撤了搅乱状态机）。
　❸ **改** chat_provider.dart —— 动作语义：**重试用户消息** ＝ 保留它之前的历史、它和之后的一切被重发的那轮换掉；**重试助手回复** ＝ 按前面最近一条用户消息重新生成；**撤销** ＝ 用户消息连回复整段截、助手／系统只截自己；**横幅重试** ＝ 撤掉失败那轮（含 system 错误气泡）原文重发。⚠️ 全部带 isLoading 守卫；横幅重试**不绕**切会话失败的闸门（failedSwitchSessionId 非空 ⇒ no-op）。
　❹ **改** chat_screen.dart —— 见 ③（keepAttachment 分流）。
　❺ **改** app_router.dart —— /voice 不再渲染独立语音页，改渲染 **ChatScreen 本体**；进页用 runOutsideBuild（build 期外）调 startConversationMode ⇒ 输入条直接是「按住说话」，消息列表同页可见 ⇒ 语音只是输入模式。VoiceConversationScreen **留档不删**（同 Group 入口下线先例，revert 即恢复）。
　❻ **改** arb ×2 ＋ gen-l10n 重生成 —— messageActionCopy／messageActionRetry／messageActionUndo／messageCopiedToast。

⑤ **✅ 判据与分级读数（全部实测）**
　❶ **判据级**：flutter analyze 本刀 6 个 lib 文件**零命中**（项目存量 61 条全在未触碰文件）；新测 **8/8**（undo 截断两形／越界 no-op／isLoading no-op／重试两种／横幅重试／闸门 no-op）。
　❷ **回归级**：三件套合计 **27 条全过**（8 新 ＋ 19 既有：chat_provider_tool_test ＋ voice_conversation_screen_test）⇒ 工具链与留档页未受扰动。
　❸ **码位闸级**：三面零违规；取号闸复跑 ⇒ 移动端三面水位 **U+331F** ⇒ 候选 U+3320 起 ⇒ 本条字形确实占住了号。
　❹ **预期读数变化（预期，非实测）**：/voice 进页后输入条应为「按住说话」且消息列表是同一条会话；语音态松手**不再**出「附件不可用」横幅。真机级与真 CI 级**待取**（需推 origin ＋ 真机）。

⑥ **⚠️ 仍然欠着的**
　❶ **撤销是视图级的**：端脑 shadow API 没有「删一条轮次」的端点 ⇒ 服务端记录动不了，切走再切回来历史原样回来。要真撤回 ⇒ 端脑先加端点，客户端再同步 —— 那半边在端脑仓。
　❷ **conversation mode 的会话创建仍走 PrefrontalClient.createSession（旧方言）** —— 若端脑不认，语音态起不来（输入条退回文本）；真机另校。
　❸ 附件气泡（voice／image／video／file）不支持复制／重试（内容是路径，复制无意义；端脑收不了附件 ⇒ 重试无意义）。
　❹ 独立语音页的 USB 音频路由（shadow-esp32）随合并失去入口 ⇒ 设备侧诉求另行处理。

⑦ **⚠ 圈码：本条占 U+331F（㌟）** —— 号按**官方口径**在**提交树面**取（取样时刻 2026-11-11T07:31:46.848Z ｜ HEAD 193e16d1 ⇒ 移动端提交树面水位 U+331E ⇒ 候选头一个 U+331F）⇒ ⇒ 方块字由 String.fromCodePoint 生成，不手打。

**Updated:** 2026-11-11 (㌞ **「同一个工具的同一个答案，树与『这是谁的屏』分两次采样 —— 真机上已经张冠李戴过」** —— 承 ㌛ 条（读屏结果的**形状**必须两边一样）＋ ㋘ 条（声称改过的两处从未进过任何提交），本条记**取证（真机逐字读数）**、**第一因（两次独立 `rootInActiveWindow`）**、**第二因（判据写成了「两次独立读数相等」）**、**第三因（两条路的头不同形）**、**这一刀的落点**、**判据与分级读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-11 | authority=measured | scope=project | source=真机级实测（odin ee6b4832 · MIUI 14）＋ 注入式反向验证 ＋ 判据自检｜ 改动：android/app/src/main/kotlin/com/ibloc/shadow/PrefrontalAccessibilityService.kt（新增 `readScreenSnapshot()` ＋ 两条路都补头 `package=`）＋ android/app/src/main/kotlin/com/ibloc/shadow/MainActivity.kt（新增通道方法 `readScreenSnapshot`）＋ lib/services/accessibility_controller.dart（新增 `readScreenSnapshot()`）＋ lib/services/capabilities/accessibility_ops.dart（抽象层加 `readScreenSnapshot()` 默认 null ＋ `kOwnAppPackage` 常量下移）＋ lib/services/capabilities/capability_tools.dart（工具层改走单次采样）＋ lib/services/capabilities/flutter_semantics_tree.dart（`_header` 补 `package=`）＋ lib/services/client_tools/client_tool_registry.dart（`mobile_read_screen` 描述：**只动那一行**）＋ **新增** test/unit/mobile_read_screen_description_test.dart（4 条）＋ **新增** test/unit/mobile_read_screen_single_sample_test.dart（3 条）＋ integration_test/a11y_mobile_use_test.dart（真机判据改成「同源」）＋ ../../scripts/lib/mobile-tool-description.mjs（**新增** 纯函数判据）＋ ../../scripts/check-mobile-a11y-contract.mjs（R7 接进闸 ＋ 13/13 自检）｜ 读数：见 ⑤ | status=active | supersedes=none

① **⚠️ 取证：同一时刻，工具层说「设置」，原生说「桌面」** —— 真机逐字读数：
　❶ `--- OTHER APP PKG --- source=android-a11y pkg=com.android.settings rawPkg=com.miui.home coordinateSpace=screen`
　❷ ⇒ ⇒ **`pkg` 与 `rawPkg` 不一致** ⇒ ⇒ 而这两个都出自**同一次调用** ⇒ ⇒ ⇒ 模型拿到的「这是谁的屏」与「这棵树是谁家的」**互相矛盾** ⇒ ⇒ ⇒ **通用形态：一个回答里的多个事实必须来自同一次采样** ⇒ ⇒ 否则它们之间可以互相矛盾 ⇒ ⇒ 而矛盾**长得像正常**。

② **⚠️ 第一因：工具层读「树」与读「这是谁的屏」是两次独立采样**
　❶ `PrefrontalAccessibilityService.readScreenContent()` 与 `foregroundPackage()` **各自**取一次 `rootInActiveWindow` ⇒ ⇒ 前台在两次读取**之间**切换 ⇒ ⇒ 两个答案落在**不同窗口**上 ⇒ ⇒ ⇒ **张冠李戴**（真机上已发生，不是理论风险）。
　❷ ⇒ ⇒ **落点是原生侧**：一次取 `rootInActiveWindow`，**先取包名再遍历** ⇒ ⇒ 树与包名**必然同源**；Dart 抽象层给**默认 null** ⇒ ⇒ 假实现不用改。

③ **⚠️ 第二因：第一版真机判据写成了「两次独立读数相等」** —— 那**正是缺陷本身**：
　❶ ⇒ ⇒ **通用形态：拿「两次独立读数相等」当判据 ⇒ ⇒ 就是在测「环境恰好没变」**。
　❷ ⇒ ⇒ **改法**：判据改成「**树与包名同源**」⇒ ⇒ 而「同源」要**独立地**验 ⇒ ⇒ 办法是**把属主写进树的头**（原生那棵的头写 `# source=android-a11y (package=…)`）⇒ ⇒ 头里的包名与那一格对得上 ⇒ ⇒ ⇒ **同源可自证**。

④ **⚠️ 第三因：同一个工具、同一个答案，却有两条写法**
　❶ 原生那棵的头只写 `source=android-a11y`，回落那棵的头写 `source=flutter-semantics` ＋ 口径 ⇒ ⇒ **形状不同** ⇒ ⇒ 模型得学两套读法 ⇒ ⇒ 它会挑错那套 ⇒ ⇒ ⇒ **通用形态：同一个结果的两种写法 ⇒ ⇒ 模型得自己猜哪套对**。
　❷ ⇒ ⇒ **修法**：两棵树的**头逐字同形**（都写 `source=… (package=…)`）⇒ ⇒ 差异只留在 `source` 的取值与口径说明上。
　❸ ⇒ ⇒ **顺带**：常量 `kOwnAppPackage` **搬到 `accessibility_ops.dart`**（两棵树的**共同下层**）⇒ ⇒ 否则两边互相 import ⇒ ⇒ 就是环。

⑤ **✅ 这一刀的落点（8 个移动端文件 ＋ 2 个尺子文件）**
　❶ **改** `android/.../PrefrontalAccessibilityService.kt`：**新增** `readScreenSnapshot()`（一次取 root ⇒ 先取 `pkg` 再遍历）；`readScreenContent()` 与新方法**都**补头行 `# source=android-a11y (package=…)`。
　❷ **改** `android/.../MainActivity.kt`：新增通道方法 `"readScreenSnapshot"`（走服务层**同一份遍历逻辑**）。
　❸ **改** `lib/services/accessibility_controller.dart`：新增 `static readScreenSnapshot()`（`Map<dynamic,dynamic>` → `Map<String,dynamic>`）。
　❹ **改** `lib/services/capabilities/accessibility_ops.dart`：新增 `readScreenSnapshot()`（**默认 null**）＋ Platform 委派；`kOwnAppPackage` 常量搬到此层。
　❺ **改** `lib/services/capabilities/capability_tools.dart`：工具层改走 `snapshot`（`'foregroundPackage': snapshot != null ? snapshot['package'] as String? : await _a11y.foregroundPackage()`）⇒ ⇒ **不再分两次问**。
　❻ **改** `lib/services/capabilities/flutter_semantics_tree.dart`：`_header` 补 `package=$pkg`（与原生那棵**逐字同形**），并改用字符串插值（消 2 条 lint）。
　❼ **改** `lib/services/client_tools/client_tool_registry.dart`：`mobile_read_screen` 描述**只动那一行**（＋1 −1）⇒ ⇒ 三格逐字段点名 ＋ 明写 `source` **不**说谁的屏 ⇒ ⇒ 别人在飞的 `required_permissions` **一字未动**。
　❽ **新增** `test/unit/mobile_read_screen_description_test.dart`（4 条）＋ **新增** `test/unit/mobile_read_screen_single_sample_test.dart`（3 条）⇒ ⇒ 后者用**调用计数**钉住「走的是一次采样那条路」（`separatePkgCalls == 0`）＋ 假实现**故意**让快照与分开读的包名不一致。
　❾ **改** `integration_test/a11y_mobile_use_test.dart`：真机用例判据**从「两个独立读数相等」改成「树与包名同源」**。
　❿ **新增** `../../scripts/lib/mobile-tool-description.mjs` ＋ **改** `../../scripts/check-mobile-a11y-contract.mjs`（R7 接进闸）⇒ ⇒ 描述口径那一格**也有尺子**。

⑥ **✅ 判据与分级读数（全部实测）**
　❶ **判据自检级**：`check-mobile-a11y-contract.mjs --self-test` ⇒ ⇒ **13/13**（新增 3 条 R7 反例各自都被抓到）⇒ ⇒ EXIT=0。
　❷ **判据真跑级**：改描述**之前** ⇒ ⇒ **当场判红** ⇒ ⇒ 改完 ⇒ ⇒ **EXIT=0**（通道两端一致 ｜ 方法 Dart 15 / Kotlin 15 ｜ 截断标记 [truncated] ｜ 预算 20/2000/20000 ｜ 自家包名两份一致）。
　❸ **反向验证级**：把描述注入回「android-a11y (another app)」⇒ ⇒ 闸 **恰 1 红** ＋ 单测 **恰 1 红** ⇒ ⇒ **两道尺子各自咬得住**（不是恒绿）⇒ ⇒ 还原后闸 EXIT=0 ＋ 单测 **4/4 全绿**。
　❹ **反向验证级（同源级 · 注入式）**：把工具层**改回**分两次问 ⇒ ⇒ 单测 **恰 1 红**（逐字 `Actual: com.miui.home` 而非 `com.android.settings`）⇒ ⇒ ⇒ 还原后 **3/3 全绿**。
　❺ **相关单测级**：四个相关单测文件 ⇒ ⇒ **26/26 全绿**。
　❻ **静态级**：`flutter analyze`（精确文件列表）⇒ ⇒ **零 error / 零 warning**。
　❼ **真机级（odin ee6b4832 · MIUI 14）**：见 ⑦。

⑦ **⚠️ 真机读数（修法后重跑，odin）**
　❶ **修法前**（第一次真机跑）：新增用例当场红 ⇒ ⇒ 逐字 `pkg=com.android.settings rawPkg=com.miui.home` ⇒ ⇒ **张冠李戴**当场复现。
　❷ **修法后重跑**（odin ee6b4832 · MIUI 14）：**13/13 全绿、退出码 0** ⇒ ⇒ 逐字 `--- SAME SOURCE PKG --- source=android-a11y pkg=com.miui.home coordinateSpace=screen len=20012 head=# source=android-a11y (package=com.miui.home)` ⇒ ⇒ ⇒ **树头 `package=` 与 `foregroundPackage` 逐字一致** ⇒ ⇒ ⇒ **同源成立**。
　❸ ⚠️ **这一轮采样时前台是桌面**（`com.miui.home`）⇒ ⇒ 「别家 app 在前台」那场景**这一轮没直接采到** ⇒ ⇒ ⇒ 但判据钉的是**关系**（「树头属主 ＝ 那一格」），不是**取值** ⇒ ⇒ ⇒ **任何前台都该过** ⇒ ⇒ ⇒ 而它**在修法前红过** ⇒ ⇒ ⇒ **判据咬得住**。
　❸ ⇒ ⇒ **通用形态：同一个缺陷要「先复现、后修、再复跑」** ⇒ ⇒ 只跑修后那一遍 ⇒ ⇒ 读到绿**不能**说明修法有用 ⇒ ⇒ 因为**判据可能压根没咬住缺陷**（恒绿）。

⑧ **⚠️ 圈码：本条占 U+331E（㌞）** —— 插前**当场重扫**（父仓/移动端/桌面端 × 工作树/索引/HEAD ＝ **9 面**，官方判据 `extractEntries`，**声明与提及分开**、码位按**十六进制**计）⇒ ⇒ 读数：移动端三面**齐平**（各 58 条 / 57 个声明，最高已声明 **U+331B**）⇒ ⇒ **U+331C 提及 3 次**（我上一条留的缓冲 ⇒ ⇒ **让开位**）＋ **U+331D 提及 3 次**（父仓那条提到的「移动端下一枚」⇒ ⇒ **让开位**）⇒ ⇒ ⇒ **U+331E 声明 0 次、提及 0 次** ✔ ⇒ ⇒ ⇒ ⇒ **通用形态：码位是全局资源 ⇒ ⇒ 取号前必须扫「所有账本的所有面」** ⇒ ⇒ 而且**自己上一轮留的缓冲也会被别人取走** ⇒ ⇒ 本条**不写「下一枚可取 ＝ X」**。
　❶ ⇒ ⇒ 本条**只引用已提交的码位**（U+331B）⇒ ⇒ ⚠️ **插完立刻复跑码位闸**是硬约束。

⑨ **⚠️ 仍然欠着的**
　❶ **模型行为级读数仍缺** ⇒ ⇒ 「模型拿到这三格**会不会真的用对**」⇒ ⇒ 那要**真机 ＋ 真模型**的一次端到端。
　❷ ✅ **`foregroundPackage()` 那条老路已被工具层彻底断掉**（2026-11-11 续刀）—— 原记的「欠一条『快照失败时的行为』判据」**已补上**：
　　❶ 工具层：快照失败 ⇒ ⇒ **那一格回 null**（`: await _a11y.foregroundPackage()` → `: null`）⇒ ⇒ **不再另问一次** ⇒ ⇒ 因为「另问一次」= **第二次独立采样** = 本条修的那个缺陷 ⇒ ⇒ ⇒ 而「快照失败」与「另问能成」几乎**不可能同时发生**（同一段遍历逻辑的两个出口 ⇒ ⇒ 判空条件相同）⇒ ⇒ ⇒ ⇒ ⇒ **「同源」是**无条件**性质，不许有「成功时同源、失败时不同源」的缝**。
　　❷ 单测：原「回落成两次问」那条改成「**不许**再单独问一次包名 ⇒ ⇒ 那一格回 null」⇒ ⇒ 假实现**故意给一个看着很真的值**（`com.miui.home`）⇒ ⇒ **反向验证**：改回另问一次 ⇒ ⇒ **恰 1 红**（逐字 `Actual: 'com.miui.home'`）⇒ ⇒ 还原后全绿。
　　❸ ⇒ ⇒ **通用形态：回退路径也不许偷偷换个来源** ⇒ ⇒ 「主路径失败了 ⇒ ⇒ 换一个**独立**的来源补上」⇒ ⇒ 看着像「更稳」⇒ ⇒ 实际上把**同一个缺陷**从主路径挪到了回退路径。
　　❹ ⚠️ **底层老路仍在**（Kotlin 的 `foregroundPackage()`、通道方法、抽象层方法）⇒ ⇒ 因为**真机探针**直接调它做「前后台对比」⇒ ⇒ 但**工具层**已无调用点 ⇒ ⇒ 「能力在、但没人用」≠「死代码」。
　❸ ⚠️ **机型那条的读数仍缺**（续刀 · **就地订正**：上面那句「在第二台机型上跑」是**假话**）—— odin 掉线（USB）⇒ ⇒ 续刀改在 **MI MAX 2（Android 7.1.1 · arm64-v8a）** 上跑 ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ **被设备策略闸拦下**（逐字 `INSTALL_FAILED_USER_RESTRICTED`）⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ MIUI 11 的「开发者选项 → **USB 安装**」**硬性要求插 SIM**（无卡只弹 toast）⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ **物理动作 ⇒ ⇒ 要用户插卡** ⇒ ⇒ ⇒ ⇒ ⇒ **LX04 装不上**（ABI `armeabi-v7a`，APK 只有 `arm64-v8a + x86_64`）⇒ ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ 需重编含 armeabi-v7a 的 APK（**改构建配置 ⇒ ⇒ 影响面大 ⇒ ⇒ 待拍板**）。
　　❶ ⇒ ⇒ **通用形态：「我把它写在台账里」≠「我拿到读数了」** ⇒ ⇒ 那句是**落笔时按计划写的** ⇒ ⇒ 而计划**当场被设备策略闸否掉** ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ **台账里凡是未来时的读数，必须标成「计划」而不是「读数」**。
　❹ `integration_test/` 仍不在 CI 里跑 ⇒ ⇒ 本条那条真机守卫也一样 ⇒ ⇒ **静悄悄绿**。
　❺ **iOS 未验** ⇒ ⇒ 本条全部读数都在 **Android**（`readScreenSnapshot` 是 Kotlin 侧）⇒ ⇒ iOS 侧那条回落路径**没有同源保证**。

**Updated:** 2026-11-11 (㌛ **「读屏结果的**形状**必须两边一样 —— 回落分支少一个键，模型就分不清『值是空』与『没实现』」** —— 承 ㋘ 条（U+32D8 那笔声称改过的两处**从未进过任何提交**），本条记**取证**、**第一因**、**第二因**、**这一刀的落点**、**判据与分级读数**，以及**仍然欠着的**.)

> 信封：epoch=2026-11-11 | authority=measured | scope=project | source=真机级实测（odin ee6b4832 · MIUI 14）＋ 判据自检 ＋ 注入式反向验证 ＋ 提交面机械构造取证｜ 改动：lib/services/capabilities/accessibility_ops.dart、lib/services/capabilities/capability_tools.dart、lib/services/client_tools/client_tool_registry.dart、test/unit/mobile_use_screen_truncation_test.dart、test/unit/flutter_semantics_tree_test.dart、../../scripts/check-mobile-a11y-contract.mjs（＋本条账本）｜ 读数：见 ④ ｜ 提交：`6d18b4a` | status=active | supersedes=none

① **⚠️ 取证：㋘ 条（U+32D8）声称改过的两处**从未进过任何提交** ⇒ ⇒ 「账本在说假话」** ——
　❶ `git log --all -S 'ktBudget' -- scripts/check-mobile-a11y-contract.mjs` ⇒ ⇒ **零命中**；`git log --all -S 'android-a11y for another app'` ⇒ ⇒ **零命中** ⇒ ⇒ 那批判据（预算常数比对／截断标记复用／嵌套泛型修复）与那一句工具描述**只在工作树与暂存区**。
　❷ ⇒ ⇒ 本条**一并补进提交树**（提交 `6d18b4a`）⇒ ⇒ 而不是把账本改软。

② **⚠️ 第一因：读屏结果的**形状**没有契约** —— 同一个 `mobile_read_screen`，两条分支给出两种形状：
　❶ 原生那棵树 ⇒ ⇒ 结果 map **有** `'foregroundPackage'`；
　❷ Flutter 语义树那棵（回落分支）⇒ ⇒ **没有这个键** ⇒ ⇒ 模型分不清「值是空」与「这一格没实现」。
　❸ ⇒ ⇒ 修法：回落分支补键（＝自家包名，因为回落的前提**就是**自家 app 在前台 ⇒ ⇒ 答案**已知**）⇒ ⇒ **两条分支形状一样**。

③ **⚠️ 第二因：工具层绕过了可注入抽象 ⇒ ⇒ 这一格只有真机能验** ——
　❶ 原生分支直连静态 `AccessibilityController.foregroundPackage()` ⇒ ⇒ 单测塞假的 `AccessibilityOps` **测不到**。
　❷ ⇒ ⇒ 修法：`AccessibilityOps` 加 `foregroundPackage()`（**默认回 null** ⇒ ⇒ 假实现不用改）＋ `PlatformAccessibilityOps` 委派静态控制器 ⇒ ⇒ 工具层改走 `_a11y`。
　❸ ⇒ ⇒ 工具描述（`client_tool_registry.dart`）补「这是谁的屏」＋「null ＝ 读不到」的口径 ⇒ ⇒ 模型看得见。

④ **✅ 判据与分级读数**
　❶ **判据自检级**：契约闸自检 **10/10** ＋ 主检查 **EXIT=0**（逐字：方法 Dart 14 / Kotlin 14；截断标记对齐；预算 20 / 2000 / 20000；**自家包名两份一致**）。
　❷ **静态级**：`flutter analyze` **零 issue**；读屏族两条单测 **19/19**。
　❸ **反向验证级**：注入「改回静态直连」⇒ ⇒ **恰 1 红**（`Actual: <null>`）；注入「删掉回落分支的键」⇒ ⇒ **恰 1 红**。
　❹ **提交面级**：`6d18b4a`（6 文件 / +319 −5）⇒ ⇒ registry **只动那一行**（＋1 −1）⇒ ⇒ 别人在飞的 `required_permissions` **一字未动**。
　❺ **真机级**：// 真机读数（填进台账的 ⑧❺ 那一行）
**真机级（odin `ee6b4832` · MIUI 14 / Android 13）**：读屏族 **12/12 全绿**，逐字 `--- VERDICT --- PASS failures=[]` ＋ `All tests passed.` ＋ **退出码 0**；长按腿逐字 `--- LONG PRESS TRY --- label=3° at 169.5,741.5 pkgBefore=com.miui.home pkgAfter=com.miui.home`（前台没换人 ⇒ ⇒ 没被当成点按）；截断那条逐字 `--- TOOL LAYER --- truncated=false marker=false len=2770`；MD5 对账一致 `13105b2ad55c5c2e9dea30bcf3ddc21e`；设备态已还原（无障碍 `null`/`0`、旋转 `1`/`0`）。
⚠️ **这一轮 APK 是从**工作树**构建的** ⇒ ⇒ 里面**含**能力授权那条线在飞的未提交改动 ⇒ ⇒ 所以真机读数是**工作树面**的读数，不是纯 `6d18b4a` 那一棵树上的读数。

⑤ **⚠️ 仍然欠着的**
　❶ 「模型会不会**真的用**这一格」还没验 ⇒ ⇒ 那要**模型行为级**的读数。
　❷ 真机腿仍**只在 odin 一台机型**上跑过（MIUI 14）⇒ ⇒ LX04 与 MI_MAX_2 **都得用户动手**。
　❸ `integration_test/` 仍不在 CI 里跑 ⇒ ⇒ 那 26 处守卫在 CI 里永远静悄悄绿。
　❹ 截断的 **20000 字符预算**本身没被重新论证过。

⑥ **⚠️ 圈码：本条占 U+331B（㌛）** —— 插前**当场重扫**（三本账本 × **三个面**，官方判据 `extractEntries`，声明与提及分开）⇒ ⇒ 移动端三面**齐平**（各 57 条 / 56 个声明，最高已声明 **U+32FD**）⇒ ⇒ ⚠️ **但只看移动端这一本会取错号** —— 全量扫（三本 × 三面）显示 **U+32FE…U+331A 都已被父仓那条线占着** ⇒ ⇒ **U+331B 声明 0 次、提及 0 次** ✔ ⇒ ⇒ 按惯例**再留一枚缓冲（U+331C）** ⇒ ⇒ ⚠️ 本条**只引用已提交的码位**（U+32D8）⇒ ⇒ **插完立刻复跑码位闸**是硬约束。

　⚠️ **途中的一次自我打脸（值得记）**：第一版本条取 **U+32FF**，插入后码位闸当场判红 ⇒ ⇒ 逐字：「❌ [dup-codepoint] 码位 U+32FF 被 2 条占用：父仓L5420, 移动端L1」⇒ ⇒ **移动端这一本**的 U+32FE–U+32FF 是空的，**父仓**早占了 ⇒ ⇒ 而我第一版**只扫了移动端那一本** ⇒ ⇒ ⇒ **通用形态：圈码要扫「所有账本的所有面」，不是「我这一本」** ⇒ ⇒ 另一处同款：**手打字形**也写错过一次（把 U+34B0 写成了 U+3370 的字形 ⇒ ⇒ 闸逐字报「注解写 U+34B0，而标题里的「㍰」真实码位是 U+3370」）⇒ ⇒ **字形要按码位算，不要手打**。

**Updated:** 2026-11-09 (㊭ **「CI 那条红不是『上游资产被换』—— 是 GitHub 的 504 页被当成了资产；这一刀让 Linux 干脆不去下载」** —— 承 ㊮ 条（滑动正路径），本条记**取证（坏哈希的真身）**、**这一刀的落点**、**判据与反向验证**、**分级读数**，以及**仍然欠着的**。)

> 信封：epoch=2026-11-09 | authority=measured | scope=project | source=真机实测（本地按字节复算 ＋ 上游 issue 核对 ＋ 本地全量 flutter test ＋ CI 复跑）｜ 改动：`shadow-mobile/pubspec.yaml`（`hooks.user_defines.sqlite3.source` **按 OS 分岔** ＋ sqlite3 提为显式 dev 依赖 ^3.9.1）、`shadow-mobile/pubspec.lock`（sqlite3 3.5.2→3.9.1／hooks 2.0.2→2.2.0／record_use 0.6.0→1.1.1）、**新增** `shadow-mobile/test/unit/sqlite_asset_source_contract_test.dart`（4 条）；**零产品逻辑改动** | status=active | supersedes=none

① **⚠️ 取证：坏哈希的真身是 GitHub 的 504 页（92 字节），不是「资产被掉包」** —— 现象：CI 的 `Mobile Test` job 在 **native asset 构建阶段**就红 ⇒ ⇒ `Bad state: Hash of downloaded file libsqlite3.x64.linux.so is bef140a1…, expected b1772918…` ⇒ ⇒ **连测试都没开始**（与「测试失败」是两件事）。取证五步：❶ 本地重下上游同一个 URL（1,801,592 字节 ⇒ sha256 ＝ `b1772918…`）⇒ ⇒ **上游资产完好**；❷ 枚举上游 **30 个 release × 1372 个资产**的官方 `digest` ⇒ ⇒ **没有一条是 `bef140a1…`** ⇒ ⇒ 坏字节**不是任何上游发布物**；❸ 把 GitHub 的 504 页**按字节复算**（LF ＋ 末尾换行 ＝ **92 字节**）⇒ ⇒ sha256 ＝ **`bef140a1…` 逐字一致**；❹ 上游 issue **simolus3/sqlite3.dart#435／#436** 用的**就是同一个哈希** ⇒ ⇒ 维护者实测：那是 **GitHub release CDN 的 504 页**；❺ 根因＝**上游 hook 不检查 `response.statusCode`** ⇒ ⇒ 错误页被当资产喂进哈希器 ⇒ ⇒ 报错长得像「资产被掉包」⇒ ⇒ **其实是「下载失败」**。

② **✅ 这一刀的落点：Linux 干脆不去下载** —— ❶ `pubspec.yaml` 加 `hooks.user_defines.sqlite3.source: {linux: system, default: sqlite3}` ⇒ ⇒ **Linux 走 dlopen 系统那份 libsqlite3.so**（CI 的 `Install SQLite runtime` 早就在装 `libsqlite3-dev` ⇒ ⇒ 那一步**从「顺手装的」变成「真正的提供者」**）⇒ ⇒ 这条路径**零网络** ⇒ ⇒ 上游 CDN 抖动**再也伤不到移动端 CI**；❷ `default: sqlite3` ⇒ ⇒ **Windows／Android／macOS 仍用包自带的预编译库** ⇒ ⇒ 本地开发与 APK 打包**一个字没变**；❸ **sqlite3 3.5.2 → 3.9.1**（连带 hooks 2.0.2 → 2.2.0、record_use 0.6.0 → 1.1.1）⇒ ⇒ 因为**按 OS 分岔 `source` 是 3.9.1 才有的能力**（3.5.2 的 `source` 是全局的 ⇒ ⇒ 全局设 `system` 会连带打断 Windows／Android）⇒ ⇒ ⇒ **升级与这段配置必须同刀**；❹ **零产品逻辑改动**（只动依赖版本 ＋ 构建期配置 ＋ 判据）。

③ **✅ 判据（新增 4 条，只承重这一族）** —— ❶ `pubspec.yaml` 的 `source` 必须是**按 OS 的映射**且 **`linux: system`**（不许回退成下载）；❷ **锁文件**里的 sqlite3 **≥ 3.9.1**（per-OS 映射能力）—— 降级会让映射**失效**（3.5.2 读到 Map 会直接抛 `Unknown source` ⇒ ⇒ **响亮地坏**，不是静默）；❸ **实际解析到的** sqlite3 版本（`.dart_tool/package_config.json` ＋ 包自己的 pubspec）**≥ 3.9.1**（锁文件说的不算，**这台机器真用的**才算）；❹ CI 的 workflow 里**仍装 `libsqlite3-dev`**（系统库是 Linux 分支的真正提供者 ⇒ ⇒ 少了它 CI 必红）。⇒ ⇒ 这四条**跑在每一次 `flutter test` 里** ⇒ ⇒ **不用改 `ci.yml`**（那个文件此刻有并行会话的在飞改动 ⇒ ⇒ 不碰）。

④ **✅ 反向验证（两档，各恰好 1 红）** —— ❶ 把 `linux: system` 改成 `linux: sqlite3` ⇒ ⇒ **恰好 1 红**（❶），报出的 Actual 逐字写着 `linux: sqlite3` ⇒ ⇒ 其余三条仍绿；❷ 把锁文件里的 sqlite3 改回 `3.5.2` ⇒ ⇒ **恰好 1 红**（❷）⇒ ⇒ 而 ❸ 仍绿（实际装着的还是 3.9.1）⇒ ⇒ **两条判据彼此独立**（锁文件说的 ≠ 实际用的）；❸ 两处复原后 ⇒ ⇒ **4/4 绿**。

⑤ **✅ 分级读数** —— ❶ **判据级**：新判据 **4/4 绿**（本地）；❷ **取证级**：坏哈希＝那张 504 页（**92 字节，sha256 逐字一致**）＋ 上游 **1372 个资产**里没有它 ＋ 上游 issue #435／#436 同一哈希；❸ **本地全量级**：移动端 `flutter test` **737 通过 / 12 跳过 / 0 失败**（**排除**并行会话**未跟踪**的在飞文件 `encephalon_page_credential_probe_test.dart` —— 它会把进程**卡死**（CPU 停在 48.38s 不再增长）⇒ ⇒ 那是**环境债**，本刀的账本里早有记载 ⇒ ⇒ 且它**没进仓** ⇒ ⇒ CI 看不到它）；❹ **CI 级**：run `42654668712`（提交 `e00d60cd`）⇒ ⇒ `Mobile Test` job **success** ⇒ ⇒ `flutter test` **675 通过 / 12 跳过 / 0 失败**（**含新判据那 4 条** ⇒ ⇒ 它们**在 Linux runner 上真跑过** ⇒ ⇒ ❶ ❷ ❸ 在那台机器上成立）⇒ ⇒ `Install SQLite runtime` 认到 `libsqlite3-dev 3.46.1` ⇒ ⇒ 全程**没有** `Building assets for package:sqlite3 failed`／`Hash of downloaded file` 那一族 ⇒ ⇒ 同一 run 其余 10 个 job 全绿（含 `Ledger codepoints`）✔ ⇒ ⇒ ⚠️ 「Linux 那条路**不再下载**」的运行时读数＝**按 3.9.1 的代码路径**（`system` 落在 `ExternalSqliteBinary` 那一支 ⇒ ⇒ **没有下载动作**）＋ CI 绿 ＋ 判据在 CI 内通过 ⇒ ⇒ 而**不是**「日志里没看到下载」（成功下载是**静默**的 ⇒ ⇒ 日志沉默**证不了**什么）。

⑥ **⚠️ 仍然欠着** —— ❶ **真机级**全欠（设备离线）；❷ **Android／macOS 仍走下载** ⇒ ⇒ 那条路**仍然暴露在同一张 504 页之下**（本刀只把 **Linux** 那条摘出来 ⇒ ⇒ APK 打包那条路**未摘**）；❸ 上游 3.9.1 只把报错改成「HTTP 504」**更诚实** ⇒ ⇒ **它不消除下载** ⇒ ⇒ 真正的摘除靠的是本条那两行 per-OS 映射；❹ `Mobile Test` 里 **Gradle 分发包**那一步的 504 是**同一族**的另一个面 ⇒ ⇒ CI 里已用重试挡着；❺ 上游那条 **「下载失败要报状态码」**的修法（3.9.1 才带）只让报错**诚实**，**不是**修复 ⇒ ⇒ 别把「升级」当修复。

⑦ **⚠ 圈码**：本条占 **U+32AD（㊭）** —— 插前**重扫**（三账本 × 三个面：工作树／HEAD／origin/master）⇒ ⇒ Enclosed CJK 段里 **0x32B0 ＝ 父仓**、**0x32AE／0x32AF ＝ 移动端**、再往下 **0x32AD 三面全空闲** ✔ ⇒ ⇒ 取 **U+32AD** ⇒ ⇒ 避开 **U+3300–U+33FF**（CJK 兼容表意文字 ⇒ NFKC 会变形 ⇒ ⇒ 闸明说不能拿 NFKC 判重）⇒ ⇒ 标题里的标记字形用 `String.fromCodePoint(0x32AD)` 逐字核对过 ✔ ⇒ ⇒ 插完立刻复跑码位闸。
**Updated:** 2026-11-09 (㊮ **「滑动正路径 —— 移动端这一侧补上了「滑 ⇒ ⇒ 看得见 ⇒ ⇒ 点得到」这一整条链的离线判据，真机那条端到端也写好了」** —— 承 ㊯ 条（自家窗口的整屏坐标），本条记**移动端这一侧**新增了什么、**离线读数**、**反向验证（含一根**没红**的钉）**，以及**仍然欠着的**。)

> 信封：epoch=2026-11-09 | authority=measured | scope=project | source=真机实测（新增 `test/unit/mobile_use_scroll_reachability_test.dart`、`integration_test/a11y_scroll_to_item_test.dart`、`test_driver/a11y_scroll_to_item_test.dart`；读数：analyze **0 issue**、离线单测 **4/4**、反向验证四根钉）| status=active | supersedes=none

① **✅ 新增三个文件**：离线判据（`test/unit/mobile_use_scroll_reachability_test.dart` **4 条**：视口外的项**看不见**／滑过去**看得见**且 bounds 与量出来的一致／看得见 ⇒ **按文字点得到**（控件自己的回调被触发）／**负控**：看不见的字不许点）＋ 真机端到端（`integration_test/a11y_scroll_to_item_test.dart`）＋ 配套驱动（`test_driver/a11y_scroll_to_item_test.dart`）。

② **✅ 真机那条钉的是**整条链**：读**自家窗口**的树（用原生原点 ⇒ ⇒ **整屏口径**）⇒ ⇒ **照着树给的坐标滑** ⇒ ⇒ 再读树 ⇒ ⇒ 断言出现**初始看不见**的项 ⇒ ⇒ **照着新树里的坐标点那一项** ⇒ ⇒ 断言**那一项自己的回调**被触发 ⇒ ⇒ 不是「派发出去了」。

③ **✅ 读数**：analyze **0 issue**、离线单测 **4/4**、码位闸**零违规**；另：反向验证复原后树模块的 blob ＝ `49d5f226`（与上一轮保险 blob **逐字相同**）⇒ ⇒ 复原是**可证的**。

④ **✅ 反向验证（含一根**没红**）**：摘掉 `performAction` ⇒ ⇒ 恰好 1 条红；不展开子树 ⇒ ⇒ 2 条红；把断言改成查一个不存在的编号 ⇒ ⇒ 那条红；⚠️ **把祖先上界改成 0 ⇒ ⇒ 没红** ⇒ ⇒ **源码事实**：那一项的语义节点**自己**就带 tap 动作 ⇒ ⇒ 「按文字点得到」靠的是它自己 ⇒ ⇒ **祖先上界那条判据在这一族上不承重**（承重的是探针那族：字在不可点的子节点里）。

⑤ **⚠ 仍然欠着**：**真机腿全欠**（新写的端到端一行都没跑过）；移动端**全量** `flutter test` 被并行会话在飞的 widget 测试挡住；**能力档位未拍板** ⇒ ⇒ 本刀**没新增任何模型侧工具**。

⑥ **⚠ 圈码**：本条占 **U+32AE（㊮）** —— 三账本里 **U+32FE–U+331A 全被占**（父仓那一段）⇒ ⇒ **U+3300–U+33FF 是 CJK 兼容表意文字**（NFKC 会变形 ⇒ ⇒ 闸明说不能拿 NFKC 判重 ⇒ ⇒ 避开）⇒ ⇒ 取 **U+32AE**（Enclosed CJK 段内、三账本 **0 命中** ✔；上一条占的 U+32AF 已用 ⇒ ⇒ 往下取一个空位）⇒ ⇒ 插入后复跑码位闸 ＋ 条目计数双钉住。

**Updated:** 2026-11-09 (㊯ **「自家窗口的坐标升级成**整屏口径** —— 原生侧量出 FlutterView 在屏幕上的原点 ⇒ ⇒ 语义树的 `bounds` 与原生那棵**逐字同名** ⇒ ⇒ 顺带修掉「空树当成功」⇒ ⇒ 探针接上新刀当裁判」** —— 承 ㋘ 条（自家 app 的界面模型），本条记**移动端这一侧**改了什么、**两棵树的坐标口径怎么分**、**离线读数**，以及**仍然欠着的**。)

> 信封：epoch=2026-11-09 | authority=measured | scope=project | source=真机实测（改动：`MainActivity.kt`（`getViewGeometry` ＋ 递归找 `FlutterView`）、`accessibility_controller.dart`（`viewGeometry()`）、`accessibility_ops.dart`（**默认 null** ＋ 真机委托）、`flutter_semantics_tree.dart`（`ViewOrigin`／`coordinateSpace`／空树守卫）、`capability_tools.dart`（换算原点 ＋ 口径跟快照）、`test/unit/flutter_semantics_tree_test.dart`（＋4 条）、`integration_test/a11y_own_ui_probe_test.dart`（语义标签 ＋ 原点当裁判）；读数：analyze **0 issue**、单测 **56/56**、Kotlin **BUILD SUCCESSFUL**、契约闸 **EXIT=0**（自检 9 条）、跨端闸**阻断 0**、码位闸**零违规**）| status=active | supersedes=none

① **✅ 原生侧**量**原点**（不是算）：`MainActivity.getViewGeometry` ⇒ ⇒ **递归**找 `FlutterView`（宿主把它放在容器里）⇒ ⇒ `getLocationOnScreen` ⇒ ⇒ **拿不到就 null**（分屏／折叠屏／DeX／edge-to-edge ⇒ ⇒ 算不出来）。

② **✅ Dart 侧三段**：通道方法 `AccessibilityController.viewGeometry()`（缺通道／异常 ⇒ null）⇒ ⇒ 抽象类 `AccessibilityOps.viewGeometry()` **默认实现回 null**（⇒ ⇒ 单测里的假实现**不用改** ⇒ ⇒ 「拿不到就不换算」这条纪律**默认就成立**）⇒ ⇒ 工具层回落时拿它换算。

③ **✅ 口径跟着原点走**：有原点 ⇒ ⇒ `bounds`（＝整屏物理像素，**与原生那棵逐字同名**）；无原点 ⇒ ⇒ `viewBounds`（本窗口口径）⇒ ⇒ **两套口径不许同时出现在一棵树上**；头行那一行也跟着改（口径**写进给模型看的文本**）⇒ ⇒ 模型据此知道自己能不能照着坐标点。

④ **✅ 空树 ⇒ null**（语义树存在 ≠ 有内容）⇒ ⇒ 但「**装不下**」≠「**空**」⇒ ⇒ 预算先耗尽 ⇒ ⇒ 给 `[truncated]` 标记，**不**回 null ⇒ ⇒ 判据 ＝「一个都没拍进去」**且**「不是因为预算」。

⑤ **✅ 离线读数**：analyze **0 issue**、单测 **56/56**（＋4 条）、Kotlin **BUILD SUCCESSFUL**、契约闸 **EXIT=0**（自检 **9 条**）、跨端闸**阻断 0**、码位闸**零违规**；反向验证**四根钉改坏必红**（原点换算错／空树守卫失效／工具层口径写死／闸抽取退化）。

⑥ **⚠ 仍然欠着**：**真机腿全欠**（设备离线 ⇒ ⇒ 原生原点没在真机上量过、探针当裁判那条没跑过、语义树在真机上的存在性没验过）；移动端**全量** `flutter test` 被并行会话在飞的 `encephalon_page_credential_probe_test.dart` 挡住；**能力档位未拍板** ⇒ ⇒ 本刀**没新增任何模型侧工具**。

⑦ **⚠ 圈码**：本条占 **U+32AF（㊯）** —— 三账本里 **U+32FE–U+331A 全被占**（父仓那一段）⇒ ⇒ 而 **U+3300–U+33FF 是 CJK 兼容表意文字**（NFKC 会变形 ⇒ ⇒ 闸明说不能拿 NFKC 判重 ⇒ ⇒ 避开）⇒ ⇒ 取 **U+32AF**（Enclosed CJK 段内、三账本 **0 命中** ✔）⇒ ⇒ 插入后复跑码位闸 ＋ 条目计数双钉住。

**Updated:** 2026-11-08 (㋘ **「自家 app 的界面模型 —— Flutter 语义树那一层落进移动端：既有 `mobile_read_screen` 在自家窗口上**不空着**（原生那棵树在自家窗口上**必然是空的**）⇒ ⇒ 结果**标明来源**（`android-a11y` vs `flutter-semantics`）⇒ ⇒ 两棵树的坐标**不混为一谈**」** —— 本条记**新增模块**、**工具层回落**、**离线自检**、**契约闸扩了一条**，以及**仍然欠着的**。)

> 信封：epoch=2026-11-08 | authority=measured | scope=project | source=真机实测（新增 `lib/services/capabilities/flutter_semantics_tree.dart`、改 `lib/services/capabilities/capability_tools.dart` ＋ `lib/services/client_tools/client_tool_registry.dart`、改 `scripts/check-mobile-a11y-contract.mjs`；新增单测 `test/unit/flutter_semantics_tree_test.dart`；读数：单测 **9/9**、受影响三文件 **52/52**、analyze 本刀文件 **0 issue**、契约闸 **EXIT=0**（自检 8 条）、跨端闸 **阻断 0**、反向验证 **三处全红**）| status=active | supersedes=none

① **✅ 新增模块**：`FlutterSemanticsTree` 从 **Flutter 语义树**读出「自家 app 自己的界面」⇒ ⇒ 拍成与原生侧**同一形状**的文本，但坐标字段**故意换名** `viewBounds` ⇒ ⇒ 与原生那棵的 `bounds`（整屏像素）**不可能被混用**；⚠️ **坐标本来就是物理像素**（`RenderView.semanticBounds` 的 rootTransform 已含 dpr）⇒ ⇒ 不许再乘一次。

② **✅ 工具层回落**：`mobile_read_screen` 原生树读不到 ⇒ ⇒ 回落到 Flutter 语义树 ⇒ ⇒ 结果带 `source` ＋ `coordinateSpace`；`mobile_find_and_click` 同理，但自家窗口那条路**走语义动作**（不用坐标）⇒ ⇒ 避开「本窗口坐标 ≠ 整屏坐标」。⚠️ **纪律**：回落的前提是「原生树读不到 **且** 自家 app 在前台」⇒ ⇒ 在别人的屏幕上找不到那个字 ⇒ ⇒ **明确失败**，不许去点自家 app。

③ **✅ 离线自检 ＋ 闸**：`test/unit/flutter_semantics_tree_test.dart` **9/9**（含「控件自己的回调被触发」＋ 两条负控）⇒ ⇒ 契约闸加了「两端口径的三个预算常数」＋「Flutter 那一棵必须复用同一个截断标记常量」⇒ ⇒ 自检 **8 条**全过 ⇒ ⇒ 反向验证三处**改坏必红**（坐标多乘 dpr / 前台守卫失效 / 两棵树混）。

④ **⚠️ 仍然欠着**：**真机腿没跑**（读数全是离线级）⇒ ⇒ 真机语义树是否存在、真机上的 `viewBounds` 是不是那个窗口的物理像素，**都还没在真机上验过**；**窗口偏移没解**（Flutter 侧拿不到本窗口在屏幕上的位置）⇒ ⇒ 自家窗口只能靠语义动作；**能力档位未拍板** ⇒ ⇒ 本刀**没有新增任何模型侧工具**。详见父仓 U+3410 条。

⑤ **⚠️ 圈码**：本条占 **U+32D8（㋘）** —— 插前 **fetch 远端失败**（代理拒连 ⇒ EXIT=128）⇒ ⇒ 只按**本地三账本**实测取码 ⇒ ⇒ U+32D8 三账本 **0 命中** ✔（U+32xx 段里**唯一**的空位）⇒ ⇒ 插入后复跑码位闸 ＋ 条目计数双钉住。
⑥ **⚠️ 这一刀落地途中被覆盖过一次** —— 两个**已跟踪**文件（`capability_tools.dart` / `client_tool_registry.dart`）的工作树内容**被恢复成 HEAD 版** ⇒ ⇒ 改动**当场蒸发** ⇒ ⇒ 已重放并复验（analyze 0 issue / 单测 52/52 / 三道闸全绿）⇒ ⇒ 四个文件的内容已 `git hash-object -w` 写进对象库当保险（`git cat-file -p <blob>` 可取回）⇒ ⇒ **判据：在飞文件裸放在共享工作树里不叫保存**。详见父仓 U+3410 条。

**Updated:** 2026-11-08 (㋺ **「移动端 widget 测试的一个 CI-only 飘红 —— `!timersPending` 在慢 runner 上随机红：启动链上的**真库**那条路没全断（模型元数据仓储）⇒ ⇒ 这一刀断掉一处，还欠一处」** —— 本条记**症状与证据**、**根因家族**、**这一刀断掉的那一处**、以及**仍然欠着的**。)

> 信封：epoch=2026-11-08 | authority=measured | scope=project | source=真机实测（父仓 CI run 42461305869 的 `Mobile Test` 红：attempt 1 红／attempt 2 绿 ⇒ CI-only 飘红；本地该文件 4/4 绿 ⇒ ⇒ 本地绿证不了 CI 不飘）| status=active | supersedes=none

① **⚠️ 症状（真撞上的一次，不是推演）** —— 父仓 CI run `42461305869` 的 `Mobile Test` job 红：逐字读是 `Failed assertion: line 2543 pos 12: '!timersPending'` ⇒ ⇒ 崩在 `test/widget/models_screen_test.dart` 的「状态条显示的是大脑运行时，不是本地引擎」⇒ ⇒ **同一次 run 复跑即绿**（attempt 1 红／attempt 2 绿）⇒ ⇒ **本地也一直绿**（该文件本地 4/4，5 秒）⇒ ⇒ 三件事合起来＝**典型的 CI-only 飘红**：不是代码缺陷，是**测试自身的环境依赖**在慢 runner 上露了出来。

② **✅ 根因家族（本仓早就写过，只是这一处漏了）** —— `testWidgets` 的 fake-async 区里，**真实 I/O（SQLite 真库／socket）永远不会完成** ⇒ ⇒ 那个 pending 句柄会挂到测试结束 ⇒ ⇒ Flutter 的 `!timersPending` 断言直接红。本仓对这条**已经有成套的既有做法**：凡是启动链碰到大脑／设置的 widget 测试，一律把仓储与 client 换成内存版（`appSettingsRepositoryProvider` → `_FakeAppSettings`、`telencephalonClientProvider` → `_FakeTelencephalonClient`、`brainProviderOptionsProvider` → 空目录），注释里白纸黑字写着「真库的读是真实文件 I/O，fake-async 里永远不会完成」⇒ ⇒ **模型管理页漏了一处**：它的 `initState` 会 `modelMetadataProvider.notifier.load()` ⇒ ⇒ 而 `modelMetadataRepositoryProvider` **没被 override** ⇒ ⇒ 真库那条读还留在启动链上 ⇒ ⇒ 慢 runner 上它没来得及「不算挂住」⇒ ⇒ 断言炸。

③ **✅ 这一刀断掉的** —— 给该测试补上内存版模型元数据仓储（`_FakeModelMetadata`，`implements ModelMetadataRepository`，四个方法 `get`/`getAll`/`put`/`delete`）＋ 在 `pumpModels` 的 overrides 里加一行 ⇒ ⇒ **与同文件既有两个 fake 同一个形状** ⇒ ⇒ 顺手也去掉了「本文件与别的测试文件共用 `shadow.db`」这个本仓账本自己记过的坑（㉓ 条⑦：真库的读会被别的文件的写锁住、永远不返回 ⇒ ⇒ 整个测试文件跟着挂）⇒ ⇒ 本地读数：`flutter analyze` **0 issue**、该文件 **4/4 绿**。

④ **⚠️ 仍然欠着** —— ❶ **还不能说这条飘红已经绝迹**：本地**复现不了**（本地本来就绿 ⇒ ⇒ **本地绿证不了 CI 不飘**）⇒ ⇒ 要证绝迹，需要一个**能在本机造出 pending Timer 的探针**（把真库那条读放进 fake-async 区并断言它没完成）⇒ ⇒ 或者靠多次 CI 跑都绿（弱证据）⇒ ⇒ **判据入库：CI-only 的飘红，本地复现不了时，不要拿「本地绿」当结论**；❷ **启动链上可能还有别的真 I/O 路径**没被逐个断掉（本次只钉住了模型元数据仓储这一处）⇒ ⇒ 要彻底，得把这条页面启动链上**每一个**真库／真 socket 依赖列全并逐个换掉；❸ **查重必须跨账本**：插入前把三个账本一起扫才发现，**移动端账本与桌面端账本共用同一条 U+32xx 标记序列**（桌面端已用到 ㋵）⇒ ⇒ 只查自己那个账本会撞号；本条占 **U+32FA（㋺）**（U+32F0…U+32F9 全被占，U+32FA 三账本 0 命中）。

**Updated:** 2026-11-02 (㋰ **「Cortex 清干净的收尾，移动端几乎没动 —— 但**判据**变了** —— 承㋮ 条（用户拍板「Cortex 是过时概念应该删除」）与父仓㋱ 条，本条记**移动端这一侧**的变化：**零处代码改动**、闸的**判据升级**、以及**为什么移动端那 4 处兼容面一个都不该改**。)
① **✅ 移动端代码零改动**：那 4 处（`telencephalon_client.dart` 与其测试里的 `json['cortex']` 回退、`prefrontal_client.dart` / `task_board_screen.dart` 注释里的 `cortex_router`）**全是兼容面** ⇒ ⇒ 一个都不该改（改了 = 断掉旧端脑的回退 / 编不过）⇒ ⇒ 仍登记在闸的豁免清单里。
② **⚠️ 但判据变了（引擎升级，本仓只吃红利）**：`history` 类的豁免**只在注释 / 文档行**生效 ⇒ ⇒ 移动端那两条 `cortex_router` 出现在 **README / ARCHITECTURE 的正文行**（不是注释）⇒ ⇒ 判为**代码行** ⇒ ⇒ 必须留 `contract`（它是**真模块名**）⇒ ⇒ 这条分类是**逐仓**定的，**不能一刀切**。
③ **✅ 读数**：移动端主流程 **0 条残留 / EXIT=0**（289 文件）；第二组判据（旧嵌入式 Prefrontal 运行时）**0 条**；自检**全绿**（cortex **5 条** ＋ Prefrontal **2 条** —— 本轮新增第 ⑤ 条「`history` 类豁免的上下文限定生效」）。
④ **⚠️ 还欠的**：**真机 UI 未验**（本轮是静态闸 ＋ 读数）；那 4 处兼容面要等「旧端脑退役」那天才能真删。

**Updated:** 2026-11-02 (㋯ **「手机端的供应商管理改打**大脑**那张面」—— 顺带把「端脑没这条路由 ⇒ 404 被画成『还没有供应商』」这个**失败长得像成功**治了，并让手机不再硬编码一份供应商清单** —— 承用户 2026-11-02 那句「云端供应商/本地模型/agent/mcp 等等都由大脑直接提供接口，两端保持一致」，本条记**手机这一侧**改了什么、**证据**与**还没做的**。)
① **⚠️ 病（打错了方言 ⇒ 那一页永远是空的）**：手机端供应商页走的是 `PrefrontalClient` 的**前额叶方言** `/api/providers`（`lib/services/prefrontal_client.dart:133-168`）⇒ ⇒ **端脑不提供那条路由**（实测 `GET /api/providers` ⇒ **404**，而 `GET /models/providers` ⇒ **200**）⇒ ⇒ 而且 `ProvidersState.error` **从没被渲染**（旧 `providers_screen.dart` 只有 loading / 空态 / 列表三支）⇒ ⇒ **404 被画成「还没有供应商」** ⇒ ⇒ 用户去查自己的 key，而真因是「没连上大脑」⇒ ⇒ **失败长得像成功**；另外那份**硬编码的 11 条 `ProviderType` 枚举已经漂了**（`qwen` 的地址与大脑目录不同、少了 8 个供应商）。
② **✅ 改（数据源换成大脑 ＋ 三态）**：新增 `TelencephalonClient` 的端脑方言方法（`listProviders` / `listProviderPresets` / `addProvider` / `updateProvider` / `deleteProvider`）＋ 与**大脑对齐**的模型类 `RegisteredProvider` / `RegisteredModel` / `ProviderPreset`（⚠️ **2026-11-03 改名**：原名 `BrainProvider` / `BrainModel` —— 「Brain」前缀是迁移期标记，2026-11-02 迁移完成后区分力归零 ⇒ ⇒ 去前缀；⚠️ 本仓另有一个 `BrainModelSource`（大脑模型来源/路由）是**另一个概念**，**没动**）（**字段名跟大脑一致**，不是两端各抄一套）⇒ ⇒ `providers_screen.dart` 整个换掉数据层：**预设目录来自大脑**（不再硬编码）、**启停/选模型**走 `PUT /models/providers/{id}`、**删除**走 `DELETE` ⇒ ⇒ 界面改成**三态互斥**：**读得到有** / **读得到空** / **读不到**（「读不到」时**只**显示失败原因 + 重试，**绝不**显示空态文案）⇒ ⇒ 顺带修掉旧 `copyWith` 的一个真 bug（`error: error` ⇒ **每次 copyWith 都把错误清空** ⇒ 就算界面想渲染错误也拿不到）。
③ **✅ 证据**：`flutter test test/unit/brain_provider_client_test.dart test/widget/providers_screen_test.dart` ⇒ **15 passed / 0 failed**（新增 **11 条**：8 条 client 契约 ＋ 3 条三态 widget；widget 侧含**承重断言**「读不到 ⇒ **不得**出现『No providers configured』」＋ **正控**「读到空 ⇒ 必须出现它」）⇒ ⇒ `flutter analyze` 我这两个文件 ⇒ **0 error**（只剩 **3 条既有 info**，且那两条 `prefer_initializing_formals` **不能改** —— 改成 initializing formal 会把公开参数名从 `apiKey` 变成 `_apiKey` ⇒ ⇒ 会打断所有调用点）。
④ **⚠️ 反向验证（断言承重，不是恒绿）**：把「读不到」那一支短路掉（＝复刻旧病）⇒ ⇒ **恰好 1 红**（那条「读不到」用例），而**正控**两条（读到空 / 读到有）**仍绿** ⇒ ⇒ 还原后 **15 passed**。
⑤ **⚠️ 还欠的**：**手机端真机 UI 未验**（本轮是 service 级 + widget 级）；**预设在手机上长什么样**（图标现在是「按 preset id 映射 ＋ 兜底云图标」⇒ 不是逐个品牌图标）；**「自定义供应商」仍要手填 base URL**（大脑那边要求 http(s) 开头）；**端脑实例 id 为空**那笔未动；**桌面端那份本地注册表**还没并到大脑（⇒ ⇒ 「两端一致」**桌面侧还没兑现**，见父仓那条）。

**Updated:** 2026-11-02 (㋮ **「Cortex 是过时概念应该删除」—— 移动端这边**几乎不用改**，但**闸必须重写**：旧闸只看标识符、没进 CI、而且在这台 Windows 机器上**根本跑不了** ⇒ ⇒ 等于「有闸」这件事只靠人记着** —— 承 ㋭ 条（旧嵌入式 Prefrontal 退役那条线）与用户那句「清理 cortex 避免与新方案产生混淆」，本条记**移动端的四处残留**、**旧闸的三处病**与**判据不许丢**。)
① **✅ 移动端活代码只剩 4 处 cortex，且**全部是兼容面**：① `lib/services/telencephalon/telencephalon_client.dart` 与 `test/telencephalon_client_test.dart` 的 `json['cortex']` —— 旧端脑的 AgentsResponse **信封旧键**（客户端优先读 `telencephalon`，读不到才回退）；② `lib/services/prefrontal_client.dart` 与 `lib/screens/task_board_screen.dart` 注释里的 `cortex_router` —— 端脑**兼容 shim 的真模块名**（`telencephalon::boot::cortex_router`）⇒ ⇒ **一个都不该改**（改了 = 断掉旧端脑的回退 / 编不过）。
⚠️ 但**「不该改」不等于「不用管」** ⇒ ⇒ 把它们登记进闸的**豁免清单**（token + 理由）⇒ ⇒ 哪天有人「顺手改成 telencephalon」⇒ ⇒ 闸立刻红 ⇒ ⇒ 旧端脑的回退路径断掉时**不会是无声的**（**失败长得像成功**的老形状）。
② **⚠️⚠️ 旧闸（`scripts/check-cortex-residue.sh`）有三个洞**（本轮实测）：**① 只看标识符**（`CortexStatus` / `cortexClient` …）⇒ ⇒ 用户**看得见**的那句「启动 Cortex」**根本不在判据里** ⇒ ⇒ 界面还在说 Cortex、闸一路绿；**② 没进 CI**（`shadow/.github/workflows/ci.yml` 里**没有**这一步）⇒ ⇒ 脚本只是文档，绿不绿没人知道；**③ 是 `.sh`** ⇒ ⇒ 这台 Windows 机器**根本跑不了**（本机 WSL 无发行版，`bash.exe` 只是个 WSL 启动器）⇒ ⇒ 「有闸」只能靠人记着。⇒ ⇒ 重写成 Node：`scripts/check-cortex-residue.mjs`（薄壳）＋ 共用引擎 `shadow/scripts/lib/cortex-residue.mjs`（**判据只有一处**）⇒ ⇒ **跨平台可跑 ＋ 进 CI**。
③ **✅ 判据不许丢**：旧 `.sh` 还管着**第二组**判据 ——「旧嵌入式 Prefrontal 运行时不许回来」（标识符级 ＋ 旧 `.so` 的存在性检查）⇒ ⇒ 那组判据**必须**搬进新闸 ⇒ ⇒ 新闸是**两组**（cortex 词级 ＋ Prefrontal 代码级）⇒ ⇒ 自检 **6 条**（cortex 4 条 ＋ Prefrontal 2 条）。
④ **✅ 反向验证（闸得有分辨力，不是恒绿）**：`--self-test` 四条 —— ① 造出来的残留**必须**被抓到；② **已登记**的 token **必须不**被误报；③ **真实配置**的分类器面对合成残留行**必须**判红；④ 豁免 token 在仓库里已经不存在时**必须**报「豁免条目已腐烂」⇒ ⇒ 退出码 **2**（= 判不了，不是干净）⇒ ⇒ **豁免清单不许变成垃圾桶**。
⑤ **✅ 读数**：移动端主流程 **0 条残留 / EXIT=0**（词级 10 处兼容面已逐条登记，4 个 token）；第二组判据（Prefrontal）**0 条**；自检 **6 条全绿 / EXIT=0**。
⑥ **⚠️ 还欠的**：**真机 UI 未验**（本轮是静态闸 ＋ 读数）；那 4 处兼容面要等「旧端脑退役」那天才能真删（届时**必须同时**改客户端回退与服务端信封）；⚠️ 桌面端那侧的改名与端脑仓那侧属于**同一笔**（见根 `AGENTS.md` 同日 ㋮ 条）。

**Updated:** 2026-11-02 (㋭ **「旧嵌入式 Prefrontal」整条退役** —— 它是 cortex / Layer-3 时代的产物（**绕开**「端脑→叶区→neuron」那条 canonical 链路 ⇒ 静默失效），而移动端现在嵌的是**大脑**（与桌面端同源）；本轮把代码、通道、Manifest 声明、**27.9 MB 的旧 `.so`**、管理页、路由、**94 个** l10n 键**全部删掉**，并把「旧运行时不许回来」变成一道**带自检的闸**。)
① **⚠️ 病（它为什么该退役 —— 不是「还没接完」，是「上一代架构」）**：旧那套是 `iBLOC/prefrontal` 仓（Layer-3 独立引擎，端口 18083）的 NDK 嵌入 ⇒ ⇒ 它跑的是**只有 lobe、没有大脑**的那代架构 ⇒ ⇒ **绕开了**「端脑 → 叶区 → neuron」这条链路（`docs/superpowers/architecture/2026-10-29-brain-chain.md`）⇒ ⇒ 绕过去是**静默失效**（收不到 `tool_call`、人格/记忆无处落地、对话退化成无状态单轮）⇒ ⇒ 而端脑 AGENTS ㋟ 条量过：**本机 8082 / 8085 / 18083 都没人在听** ⇒ ⇒ 它在手机上**常态是关着的**（唯一入口是设置页那个折叠区里的手动启动）。
② **⚠️ 一条更要紧的：两份大脑的 `.so` 一直在同一个包里**：旧的 `libprefrontal_core_lib.so`（**27.9 MB**）躺在 `jniLibs/arm64-v8a/`（构建产物、gitignore）⇒ ⇒ 每个 APK 都带着它 ⇒ ⇒ 而真正在跑的是 `libencephalon.so`（151.7 MB）⇒ ⇒ **两个都会 load、只有一个会起来** ⇒ ⇒ 「装上了」不等于「跑的是它」。
③ **✅ 删掉的全部清单**：Dart `lib/services/prefrontal/`（service / provider / cluster_page / README）＋ 路由 `/settings/prefrontal` ＋ 设置页「遗留运行时」折叠区；Kotlin `PrefrontalRuntime.kt` / `PrefrontalRuntimeService.kt` ＋ `MainActivity` 的 `prefrontal_runtime` 通道 ＋ `AndroidManifest` 的 `<service>` 声明；`jniLibs/arm64-v8a/libprefrontal_core_lib.so`（27.9 MB）；**94 个** l10n 键条目（含 `@` 配对条目，zh + en）；`agent-surface.json` 的 `prefrontal-embedded` 能力条目 ＋ 两端导航生成物里的 `surface.prefrontalEmbedded` 分支。
④ **⚠️ 一处「不许静默变成没有」**：日志面板那条 **SSE 路**（`GET /api/logs/stream`）**只有旧运行时有**（端脑没有那条路由）⇒ ⇒ 而 `LogSource.prefrontal` 这个来源**不只**装那条流 —— 它还装着**客户端错误**（`global_error_listener.dart` 喂的）⇒ ⇒ 名字与内容早已对不上（「界面写着『后端』、里面是客户端错误」）⇒ ⇒ 拆法：**删那条路、不删那个来源** —— 删掉 `PrefrontalLogStream` / `connectPrefrontal` / `disconnectPrefrontal` / 面板里的端口监听，把来源改名 **`LogSource.prefrontal` → `LogSource.client`**，界面筛选项从「后端」改成「客户端」。
⑤ **✅ 顺带清掉两处「过期读数」**：① **五处新文件里的注释还在引用已删的类名**（`PrefrontalRuntime` / `PrefrontalMobileService` / `PrefrontalMobilePage`）⇒ ⇒ 改成「更早那套内嵌运行时」；② **测试夹具摆着一套假拓扑**（`mockServiceInfos` = Resonance:8080 / **Prefrontal:8082** / Hippocampus:8081）⇒ ⇒ 那三个在手机上**一个都不存在**（真 provider 早就改成只探内嵌大脑，`service_provider_test.dart` 有那条回归）⇒ ⇒ 夹具改成**一行：内嵌大脑** ⇒ ⇒ 免得页面渲染出根本不存在的服务行（「界面上有服务、机器上没有」）。
⑥ **✅ 闸（从恒绿变成有分辨力）**：`scripts/check-cortex-residue.sh` 原来**只**查 `Cortex*` 标识符 ⇒ ⇒ 旧运行时那族（`prefrontal_runtime` / `PrefrontalRuntime*` / `PrefrontalMobile*` / `libprefrontal_core_lib` / `/settings/prefrontal`）**根本不在判据里** ⇒ ⇒ 对本问题**恒绿** ⇒ ⇒ 现在加**第二组判据**（**代码级**：只扫 `lib/ android/ test/`，**不扫** `docs/` 与本台账 —— **台账要记得历史**，历史里出现旧名字是对的，代码里出现才是回归）＋ **旧 `.so` 的存在性检查**（构建产物，文本扫不到）＋ **`--self-test`**（造一次残留确认闸看得见 ＋ 放三个**仍在用**的名字确认闸不误报）⇒ ⇒ 主流程 **0 条**、自检 **3 条全绿**。
⑦ **⚠️ 刻意保留（它们不是旧运行时）**：`lib/services/prefrontal_client.dart`（**客户端面**：记忆/任务/人格走**带海马体**的那台端脑，十几个页面在用）、`PrefrontalMNN.kt`（MNN 本地推理桥）、`PrefrontalAccessibilityService.kt`（无障碍）、以及叶区名 `prefrontal`（四个 native 叶区之一）⇒ ⇒ 闸的判据名单**故意不含**它们 ⇒ ⇒ 改名是**另一个决定**。
⑧ **✅ 验证**：闸 **0 条 / EXIT=0** ＋ 自检 **3 条全绿**；`flutter analyze` **0 error**（77 issues 全是既有 warning/info）；相关三条测试 **27 passed / 0 failed**；父仓 `scripts/check-jni-surface.mjs` **通过（0 条提示）**、**11 个 JNI 入口两边逐字对齐**、`libencephalon.so` 11 个符号全部在位 ⇒ ⇒ **删掉旧的没碰坏新的那条**。
⑨ **⚠️ 还欠的**：**真机未验**（本轮是单测 + 闸；删的是 Dart/Kotlin/Manifest/产物 ⇒ 要验得**重打 APK + 装机**）；**Kotlin 侧 `MobileActionAgent.kt` 里那个 `prefrontalUrl = "http://localhost:8082"`** 是**旧拓扑的硬编码**（那个类**没有接线点** ⇒ 现在是死代码 ⇒ 但它是另一笔「端口写死」的债）；**`prefrontal_client.dart` 这个类名与 `prefrontalUrl()` 这个函数名都在说谎**（承 端脑 ㋟ 条 ⑩，那笔债记在客户端侧）。

**Updated:** 2026-11-02 (㋬ **「Agent2UI 与对话同页共存」—— 用户拍板：不是「换一页」，是「上面多一块面板」** —— 承 ㋥ 条（A2UI 形态不记会话那条不变量），本条记**移动端这一侧的布局改动**、**那条不变量为什么与布局无关**，以及**顺带根治的一处溢出**。)
① **⚠️ 病（旧形状）：二选一 ⇒ 对话整块消失**：移动端以前是「形态互斥」—— `chat_screen.dart` 里 `Expanded(child: isAgent2UI ? const Agent2UIView() : LocalChatView(...))` ⇒ ⇒ 开 Agent2UI ⇒ **对话区被整块顶掉** ⇒ ⇒ 「问一句」和「看一眼界面」必须来回切 ⇒ ⇒ AppBar 上的对话入口（会话管理 / 继续在桌面 / 模式切换 / 设置）**也跟着让位**（都挂在 `if (!isAgent2UI)` 上）⇒ ⇒ 交互割裂。⚠️ 桌面端**早就是**同页共存（`ConversationPage.tsx:742` 的 `A2uiPanel` 长在消息列表**上方**）⇒ ⇒ **两端形状本就不一致**。
② **✅ 用户拍板（2026-11-02）：同页共存** ⇒ ⇒ 移动端改成**面板在上、对话在下**：`chat_screen.dart` 的 body 变成 `Column[对话形态切换器, if(isAgent2UI) Agent2UIPanel(高度封顶 42%, 夹在 180–420dp), Expanded(LocalChatView)]` ⇒ ⇒ **对话永远在** ⇒ ⇒ AppBar 那些入口**不再让位**；Agent2UI 那个按钮从「一键进入」改成**开关**（实心＝面板在，再点＝收起来）⇒ ⇒ 页面标题/图标**永远是对话页的**（A2UI 有自己的面板头，不借整页标题说事）。⚠️ **机器可读的真相源同步订正**：`agent-surface.json` 的 a2ui 条目两端本来就写着 `"route": null, "nav": false` ＋「**不是独立路由**」⇒ ⇒ 跨端闸 `check-agent-surface.mjs` / `check-cross-client.mjs` **EXIT=0**（阻断 0 / 提示 0）⇒ ⇒ 本轮只把移动端那行 `_embeddedIn` 的描述改成「同页共存」⇒ ⇒ **清单与代码不再有旧读数**。
③ **✅ 一处实现，不抄一份**：新 `lib/widgets/chat/agent2ui_panel.dart`（`Agent2UIPanel`）⇒ ⇒ **复用** `Agent2UIView`（连接状态栏 / surface / 输入条都在里面）⇒ ⇒ **不另抄一份实现** ⇒ ⇒ 连接状态、surface 渲染、失败文案**仍只有一处**。
④ **⚠️ 不变量没被破坏（㋥ 条那条）**：端脑 `/a2a` **不记会话**（每次请求现造 `context_id`）⇒ ⇒ A2UI 那条通道**不是**对话那条会话 ⇒ ⇒ **面板里不许出现会话身份** ⇒ ⇒ 新面板**没有**「当前会话」那一行 ⇒ ⇒ 「同页共存」只是**布局**，**没有**把两条通道混成一条。
⑤ **✅ 顺带根治的一处溢出（真机那族病）**：`_AnswerBlock`（`agent2ui_answer_state.dart`）那根 Column 在**矮容器**里会溢出（实测 73px 容器溢出 79px ⇒ 内容被画到输入栏上面）⇒ ⇒ 与 `chat_screen_small_screen_test.dart` 钉的「空状态图标被画到输入栏上面」是**同一族** ⇒ ⇒ 改成 `SingleChildScrollView` ⇒ ⇒ **不靠「面板够高」这种运气**。
⑥ **✅ 顺带把两个输入框分开了**：同页 ⇒ 两个输入框同屏 ⇒ 占位文案**不能一模一样** ⇒ ⇒ A2UI 那个输入框改说「让端脑画界面…」（新 l10n 词条 `askAgent2UI`）⇒ ⇒ 否则用户分不清在跟谁说话。
⑦ **✅ 证据 + 反向验证**：新增 `test/widget/agent2ui_coexist_test.dart`（**4 条**：面板在且对话也在 / 两个占位文案不重样 / AppBar 入口不让位 / 按钮是开关）＋ 改 `chat_screen_home_test.dart` 里那条钉**旧互斥形状**的断言 ⇒ ⇒ `flutter analyze` **零 issue**；受影响的 5 个测试文件 **28 条全绿**；**全量 `flutter test` 488 条全绿**；⚠️ **反向验证（逐条削弱）**：**回到互斥**（面板开着时把对话顶掉）⇒ ⇒ **恰好 4 条红**；**AppBar 入口又让位** ⇒ ⇒ **恰好 2 条红**；**两个占位文案又一样** ⇒ ⇒ **4 条红**（含「占位文案不重样」那条）⇒ ⇒ 还原后全绿 ⇒ ⇒ **有分辨力、不是恒绿**。
⑧ **⚠️ 还欠的**：**真机未验**（本轮是 widget 测试 + 源码；设备在别的会话手上）；**A2UI 那条通道仍不记会话**（端脑那一侧的活 ⇒ 跨仓 ⇒ 不越界）；⚠️ **`agent2ui_view.dart` 正被并行会话改着** ⇒ 本轮只动了它**一行**（占位文案）⇒ ⇒ 那笔 WIP 若整块覆盖 ⇒ 这条会**被悄悄回退**（编译不受影响 —— 没改 API）。
**Updated:** 2026-11-01 (㋫ **跨客户端核查：同一条「切会话失败 ⇒ 消息落错会话」的病在桌面端**结构上不存在**（切会话是纯本地的）；顺带查出一处**同族但更轻**的形状——「会话错误」用五个松散子串判 ⇒ ⇒ 任何含这些词的错误都会让客户端**静默重建服务端会话** —— 承 ㋠ 条（移动端那条病）与 ㋪ 条（真机验成），本条记**桌面端那一侧的核查结论**与**交给同伴那一笔**。)
① **⚠️ 为什么桌面端不会有同一条病（结构上的，不是「恰好没触发」）**：桌面端的会话列表在**本地 store**（`stores/conversationStore.ts` ⇒ zustand ＋ persist 到 `prefrontal-conversation-storage`）⇒ ⇒ 切换是**纯本地**的 `setActiveConversation(conv.id)`（`ConversationPage.tsx:697`）⇒ ⇒ **切换这一步根本没有网络往返** ⇒ ⇒ **没有「切会话失败」这回事** ⇒ ⇒ ⇒ 移动端那条病（切失败 ⇒ 用户以为在 B、消息落进 A）在桌面端**无处可生** ⇒ ⇒ ⇒ **证据**：桌面端的 `getConversation` / `listConversations`（`lib/telencephalonClient.ts:732/736`）**生产代码里零调用**（只有定义 ＋ 一条单测）⇒ ⇒ ⇒ 这同时**证实**了㋠ 条⑥ 那句「桌面端没有会话列表 UI（`listConversations` 仍无人调用）」——**不是漏看，是真的没人调**。
② **⚠️⚠️ 顺带查出一处**同族但更轻**的形状（桌面端，**本会话只读不改** ⇒ ⇒ 归同伴那条线）**：`ConversationPage.tsx` 的发送重试把错误按**五个松散子串**分类：`errorStr.includes('session') || includes('not found') || includes('invalid') || includes('expired') || includes('conversation')` ⇒ ⇒ 只要错误文本里含其中**任意一个词**，且是**第一次**尝试 ⇒ ⇒ 客户端就 `setSessionId(activeConversationId, '')` ⇒ ⇒ **清掉服务端会话 id** ⇒ ⇒ 重试时 `createConversation` **新建一条服务端会话** ⇒ ⇒ ⇒ ⇒ **后果**：① **模型的上下文没了**（新会话没有先前那些轮次）⇒ ⇒ ② **界面一点异常都没有**（本地消息列表照旧连着）⇒ ⇒ ③ 用户看到的现象是「**它忽然忘了我前面说过的话**」⇒ ⇒ ⇒ ⇒ ⇒ 这正是本项目反复治的那个形状——**失败长得像成功**（只是这次失败的是「上下文」而不是「消息」）。
③ **⚠️ 它什么时候会被触发（别夸大，也别当成理论风险）**：桌面端的本地会话**持久化** `sessionId` ⇒ ⇒ 而那个 id 属于**某一个具体的端脑实例** ⇒ ⇒ **换实例**（配置里改端脑地址、或 sidecar 重建）之后 ⇒ ⇒ 那个 id 在**新实例上不存在** ⇒ ⇒ 第一次尝试必然 404（"conversation not found" ⇒ ⇒ **正好命中那五个子串之一**）⇒ ⇒ ⇒ ⇒ ⇒ ⇒ **⇒ 这条路径不是理论风险**（换台端脑就走一次）⇒ ⇒ ⇒ ⇒ ⇒ 而「上下文没了」这件事**只有用户能察觉、界面不会说**（第一次的失败被 `continue` **吞掉** ⇒ ⇒ 界面只剩第二次成功的回复）⇒ ⇒ ⇒ ⇒ ⇒ ⚠️ **修法归产品/同伴拍板**（重建会话后要不要**明确告诉用户**「上下文重置了」？本会话**不替用户拍**、**不改同伴在飞的文件**）。
④ **⚠️ 还欠的**：**Tauri 真机 UI** 仍未验（桌面端这一侧的读数都还是**读源码**得出的，不是跑出来的）；**「会话上下文被静默重置」要不要对用户说** ⇒ ⇒ 产品决定；**「web 放钥匙的入口」** ⇒ ⇒ 另一个决定（同伴那条线）。
**Updated:** 2026-11-01 (㋪ **「切会话失败 ⇒ 消息不许落进另一条会话」在真机上验成（17 条 / 0 红）** —— 但**注入失败这件事真机上没有现成办法** ⇒ ⇒ 三条路都堵死 ⇒ ⇒ 绕到第四条（宿主端「替身端脑」）才跑通；顺带量到「**禁用态的输入框在无障碍树里不再是 EditText**」** —— 承 ㋤ 条（「切失败闸门」那一格当时未复核）与 ㋩ 条（「草稿不造垃圾」已验），本条记**切失败闸门的真机读数**、**注入失败的那套办法**，与**一条可观测性上的发现**。)
① **⚠️ 那一格到底有没有效，只有真机能说**：㋠ 条（2026-11-01）治的病是「切会话失败 ⇒ 消息**静默**落进另一条会话」⇒ ⇒ 修法是两层：**UI 层**（`canChat` 变假 ⇒ ⇒ 输入框与发送键禁用）＋ **provider 兜底**（`_sendToTelencephalon` 顶部守卫）⇒ ⇒ 兜底那层**只有 Dart 单测**；**UI 那层（用户能感知的那层）真机上没验过** ⇒ ⇒ 同伴说他验过、但没给复现步骤 ⇒ ⇒ 本轮**独立复跑** ⇒ ⇒ **真机验成**。
② **⚠️⚠️ 注入失败这件事，真机上没有现成办法（三条路都堵死）**：**(a)「把端脑停掉」** ⇒ ⇒ **列表刷新失败 ⇒ 列表被错误页顶掉**（`conversation_screen.dart` 的 build：`error != null` ⇒ ⇒ 渲染 `_ConversationLoadError` ⇒ ⇒ **旧列表不渲染**）⇒ ⇒ 用户**点不到**那条会话 ⇒ ⇒ 注入不进去；**(b)「让服务端取不到那条会话」** ⇒ ⇒ 端脑**没有删会话的端点**，且 `ConversationStore` 是**内存里的**（`load_from_db` 只在开机时跑一次 ⇒ ⇒ 改 `files/shadow/conversations.json` 不影响在跑的那份）⇒ ⇒ 造不出「列表里有、而服务端取不到」；**(c)「用 iptables 打断请求」** ⇒ ⇒ 手机**没有 root**（`su` 不存在、`shell` 只是 uid 2000）⇒ ⇒ 不行。⇒ ⇒ **第四条路（跑通了）**：把 App 切到「**外部端脑**」形态（`app_flutter/app_config.json` 里写 `telencephalonBaseUrl` ＋ `brainStoppedByUser:true` ⇒ ⇒ 内嵌大脑**不启动** ⇒ ⇒ 客户端指着 `127.0.0.1:<port>`）⇒ ⇒ `adb reverse` 把那个口接到**宿主那台「替身端脑」**（新 `scripts/switch-failure-stub.mjs`）⇒ ⇒ 替身给列表、给 A、**给 B 回 404** ⇒ ⇒ 那个 404 的**响应体是从真端脑抓的原样**（真端脑对不存在会话的响应：`{"error":{"code":4040,"message":"conversation not found: …"}}`）⇒ ⇒ 客户端看到的与「服务端真的找不到这条会话」**一模一样** ⇒ ⇒ ⇒ **配方就在脚本里**，下一台不用重新想一遍。
③ **⚠️⚠️ 第一版注入器写错了（**不是产品的错，是注入器的错**）**：第一版写成「**代理转发真端脑**」⇒ ⇒ 实测列表一条都读不到 ⇒ ⇒ 真因：**真端脑在手机上跑在 App 进程里** ⇒ ⇒ App 一旦切到外部形态，内嵌大脑就**不启动** ⇒ ⇒ 真端脑根本不在跑 ⇒ ⇒ 代理转发给一个**死端口** ⇒ ⇒ ⇒ **判据红了先问「产品的错还是判据的错」**（㋦ 条④ 同族）。
④ **✅ 真机读数（17 条 / 0 红 / EXIT=0）**（设备 `ee6b4832`，新 `scripts/prove-switch-failure-blocks-send.ps1`，**BOM+CRLF** ⇒ ⇒ 过 `check-ps1-portability.mjs`）：列表读得到 / **正控** 切到 A 成功 ⇒ ⇒ 当前会话行 = A、输入框 `enabled=true`、发送键 `enabled=true` / 切到 B **失败** ⇒ ⇒ 界面出现「**错误：…404…**」（**说真话**，不是装作切成功）/ 切失败 ⇒ ⇒ 「当前会话」**仍是 A**（用户看得见自己还在哪儿）/ 切失败 ⇒ ⇒ 输入框那一处 `enabled=false` / 切失败 ⇒ ⇒ **发送键 `enabled=false` 且 `clickable=false`**（用户按不动）/ **终局**：服务端**一条写请求都没有**（一条消息都没落）/ **正控**：放开注入 ⇒ ⇒ 切到 B 成功 ⇒ ⇒ 字打得进去 ⇒ ⇒ 点发送 ⇒ ⇒ 替身**记到了 POST** ⇒ ⇒ 「没落」那条读数**不是探测器瞎了** / 收尾：配置原样还原、大脑又起来了。
⑤ **⚠️⚠️ 顺带量到的一条真机事实（可观测性）**：**禁用态的输入框在 Android 无障碍树里不再是 `android.widget.EditText`** —— 真机实测：切失败后输入行那里只剩一个 `android.view.View enabled=false`（启用态是 `android.widget.EditText enabled=true`）⇒ ⇒ ⇒ 「输入框被禁用」**仍然可观测**（`enabled=false`）⇒ ⇒ 但判据若只认 `EditText` ⇒ ⇒ 就会把「禁用」读成「输入框不见了」⇒ ⇒ **判不了** ⇒ ⇒ ⇒ 修法：**按位置找那个节点**（同一个位置，启用态 `enabled=true`、禁用态 `enabled=false`）⇒ ⇒ **有分辨力**；⇒ ⇒ 附带一条**产品侧的小退化**：那个输入框**不再被播报为「输入框」**（对读屏用户是「没了」而不是「禁用」）⇒ ⇒ **归「产品要不要管」，本轮不改**。
⑥ **⚠️ 边界（如实标出）**：端脑那一侧是**替身** ⇒ ⇒ 本条验的是**客户端这一侧**（路由 → ⇒ 真实 HTTP client → ⇒ 真 404 → ⇒ 闸门 → ⇒ 真实控件树 → ⇒ 真机屏幕）⇒ ⇒ 端脑自己的行为由它的用例表覆盖 ⇒ ⇒ 「切失败闸门」这一格**在客户端侧已验**。
⑦ **⚠️ 还欠的**：**「web 放钥匙的入口」**（另一个决定）；**Tauri 真机 UI**；**禁用态输入框的无障碍可见性**（⑤，产品要不要管）；**「删一条会话」「给会话起名」仍无处可存**（端脑侧，跨仓）。
**Updated:** 2026-11-01 (㋩ **「点「新对话」⇒ 端脑不多一条会话」在真机上验成** —— 多会话脚本加到 **14 条 / 0 红**；顺带**驳掉一条跨会话结论**：「设备上那版 APK 不含草稿会话那笔」是**拿另一棵树的 HEAD 推出来的** ⇒ ⇒ 真相要看**产物出处**) —— 承 ㋤ 条（草稿会话）与 ㋦ 条（真机多会话 13 条），本条记**草稿那格的真机读数**与**「APK 里有没有某笔」这条判据**。)
① **✅ 真机验成（多会话脚本加到 14 条 / 0 红 / EXIT=0）**：`scripts/prove-mobile-multi-session-on-device.ps1` 新增第 (7) 段 ⇒ ⇒ **点「新对话」⇒ 端脑那边不许多一条会话** ⇒ ⇒ 判据钉在**端脑那边**（不是界面）：前后各 GET 一次 `/shadow/v1/conversations` ⇒ ⇒ 比 **id 集合**是否**逐字相同** ⇒ ⇒ 实测「点之前 5 条 ⇒ 点之后还是 5 条 ⇒ 新增：无」⇒ ⇒ 且这份列表响应里**看得见**我们播的 A/B/C ⇒ ⇒ 探测器**不是瞎的**（正控自带）⇒ ⇒ ⚠️ 收尾也补了一手：万一**旧行为**多建了一条 ⇒ ⇒ 它**不在** `$mine` 里 ⇒ ⇒ 得一起删掉（否则**留在共享设备上**，而端脑**又没有删会话的端点** ⇒ ⇒ 删不掉）。
② **⚠️⚠️ 一条判据（「APK 里有没有某笔」⇒ ⇒ **比产物出处**，别拿**另一棵树的 HEAD**推**）**：兄弟会话的结论是「设备上 18:35 那版 APK **不含**草稿会话那笔（`b9e34db`）⇒ ⇒ 验这一格**必须重打 APK**」⇒ ⇒ **那条结论不成立** ⇒ ⇒ 实测：`b9e34db` 提交于 **18:41:43**，而设备上那份 APK 的构建时间是 **18:58:06** ⇒ ⇒ **晚于**那笔 ⇒ ⇒ 含；⇒ ⇒ 且**设备上安装的那份 APK 的 MD5 与本地构建产物逐字一致**（`acd1bc3d91e672be276924ba3ba5a761`）⇒ ⇒ 设备跑的就是**我那棵树**编出来的那份 ⇒ ⇒ ⇒ 对方的结论是从 **`clean-apk` 那棵树的 git HEAD**（`d50f7c5`）推出来的 ⇒ ⇒ **那棵树不是设备上那份 APK 的来源** ⇒ ⇒ ⇒ **「产物里有没有那笔」的判据 = ① 构建时间 vs 提交时间 ＋ ② 设备上的指纹 == 本地产物的指纹** ⇒ ⇒ **别用另一棵树的 HEAD 代替产物**。
③ **⚠️ 就地订正**：㋤ 条⑤ 那句「**真机验收**（切会话 / 新对话 / 标题 / 切失败闸门）仍欠」⇒ ⇒ **前三个已验成**（本条 ①）⇒ ⇒ ⚠️ **就地订正（2026-11-01 晚）**：「切失败闸门」那一格**后来独立验成了**（㋪ 条：真机 **17 条读数 / 0 红**，脚本 `scripts/prove-switch-failure-blocks-send.ps1`）⇒ ⇒ **不再欠**。
④ **⚠️ 还欠的**：**「删一条会话」「给会话起名」仍无处可存**（端脑无 DELETE、无标题字段 ⇒ ⇒ 跨仓 ⇒ ⇒ 不越界）；**Tauri 真机 UI** 仍未验；**桌面端没有会话列表 UI**（`listConversations` 仍**无人调用**）；（「切失败闸门」的真机读数**已补** ⇒ ⇒ 见 **㋪ 条**）；**A2UI 形态不记会话/不进模型** ⇒ ⇒ 「A2UI 能不能真对话」是**端脑那一侧**的活。
**Updated:** 2026-11-01 (㋨ **「用户喊停」在真机上赢了** —— 点「停止大脑」⇒ 大脑停得下来、**35 秒内不自己回来**（当时实测的 ~21 秒复活窗口已被守卫堵住）；顺带记一条纪律：「没发生」类断言**必须带正控** —— 承 ㋞ 条（「用户喊停」必须赢）与 ㋦ 条（「红不等于产品坏」），本条记**真机验收**与**正控纪律**。)
① **⚠️ 背景（那一格当时为什么欠）**：早先真机实测量到：用户点「停止大脑」，**约 20 秒后大脑自己又起来**（12:48:53 stopped ⇒ 12:49:13 started = 20.5s；13:08:13 ⇒ 13:08:34 = 21.5s）⇒ ⇒ 当时明写「**机制没有完全锁定**，别把它当成已证根因」⇒ ⇒ 客户端这一侧后来加了两道守卫（`encephalon_mobile_provider.dart` 的 `_startWithRetry` **顶部**一道 ＋ native start **返回之后**一道）⇒ ⇒ 本条记那道守卫**在真机上赢没赢**。
② **✅ 真机验收（新脚本，3 条读数 / 0 红 / EXIT=0）**：新 `scripts/prove-brain-stop-holds-on-device.ps1`（**BOM + CRLF** ⇒ 过 `check-ps1-portability.mjs`）⇒ ⇒ 三段：**① 停得下来** —— 点「停止大脑」⇒ ⇒ logcat 出现 `Encephalon stopped`；**② 别自己回来** —— 等 **35 秒**（> 当时 ~21 秒的复活窗口）⇒ ⇒ logcat **没有**新的 `Encephalon started`；**③ 正控** —— 点「启动大脑」⇒ ⇒ logcat **出现新的** start ⇒ ⇒ 探测器**看得见** start ⇒ ⇒ 第 ② 条的「没有新 start」是**真读数**，不是探测器瞎了 ⇒ ⇒ 同时把设备**复原**成原样（「大脑在跑、没喊停过」）。
③ **✅ 守卫判据用 Kotlin 侧那行**：端脑自己的 `_log.info`（package:logging）**不进 logcat** ⇒ ⇒ 只能用 Kotlin 侧那行（`EncephalonRuntime.kt:326-329` 的 `✅ Encephalon started on port …` ＋ `:352` 的 `Encephalon stopped, result: …`）⇒ ⇒ **不靠猜**。
④ **⚠️⚠️ 一条纪律：「没发生」类断言**必须带正控** ⇒ ⇒ 否则「没看到 X」可能只是**探测器瞎了** ⇒ ⇒ 而你会把它当成「X 真的没发生」⇒ ⇒ 这次的正控（手动点「启动大脑」⇒ 确实看见了新的 start）**当场把探测器证伪了一次** ⇒ ⇒ 于是第 ② 条才算数。
⑤ **⚠️ 语义树形状的第三种**：底部导航的标签在语义树里是**合并节点** —— 「我 第 4 个标签，共 4 个」⇒ ⇒ **按精确匹配找「我」永远落空** ⇒ ⇒ 改走顶栏那个独立节点「**设置**」⇒ ⇒ 这一条与 ㋦ 条④ 的「合并卡片」同族 ⇒ ⇒ **语义树的合并节点有三种**：合并卡片（消息数＋标题＋副标签）、合并导航标签（标签＋位置提示）、带 a11y 位置提示的按钮 ⇒ ⇒ **先 dump 出来看一眼**再写定位器。
⑥ **✅ 用户已拍板（2026-11-01 19:2x，问卷）**：**「停过一次 ⇒ 之后每次启动 App 都不再自动起脑」这条产品语义 ⇒ ⇒ 保持现状**（用户在被问到「停过一次之后每次启动 App 该怎么办」时，选了「保持现状：停过一次就永久不再自动起脑」）⇒ ⇒ **不用改实现**、**不用改测试** ⇒ ⇒ 依据是「用户明确表达过『别自动起』⇒ ⇒ 当成**持久偏好**」⇒ ⇒ 恢复入口仍是脑页的「启动大脑」按钮（有单测钉着）⇒ ⇒ ⚠️ 兄弟会话 ③ 提的那句「值得有人拍板」**已有着落** ⇒ ⇒ 本条即那笔拍板记录。**仍欠的**：**Tauri 真机 UI** 仍未验；**桌面端没有会话列表 UI**；**「删一条会话」「给会话起名」仍无处可存**（端脑侧，跨仓）。
**Updated:** 2026-11-01 (㋧ **「手机上现在真的显示中文界面」—— 前提补齐后，那一格从「判不了」变成「真机 11 条读数 / 0 红」；顺带逮到「我的探针自己坏 ⇒ 报出**假的 401** ⇒ 差点把好门当成坏门」** —— 承 ㋁ 条⑥（「真机那一截还欠」）与 ㋦ 条（「红不等于产品坏」），本条记**中文界面在真机上验成**、**门没坏**（三组钥匙实测）与**判据自己坏**这三件事。)
① **✅ 真机验成（新脚本，11 条读数 / 0 红 / EXIT=0）**：新 `scripts/prove-a2ui-i18n-on-device.ps1`（**BOM + CRLF** ⇒ 过 `check-ps1-portability.mjs`）⇒ ⇒ 三段证据：**① 端脑认 `Accept-Language`** —— 同一个 `/a2a`、同一把钥匙、同一份 body ⇒ ⇒ **只换这一个头** ⇒ ⇒ 英文给 `Tasks (`、中文给 `任务（` ⇒ ⇒ **两组读数互为反证**（不是「碰巧是中文」）；**② 手机端送对了那个头** —— App 按**系统语言**送（设备 `zh-CN` ⇒ `zh`）⇒ ⇒ 屏幕上出现的是**中文**；**③ 界面不是「看着像」** —— 判据读 `uiautomator dump` 的**语义树**（按文字找，**不猜像素**）⇒ ⇒ 「任务（1）」在树里、「Tasks (」不在 ⇒ ⇒ 截图在 `artifacts/a2ui-i18n-device/`（`artifacts/` 被 `.gitignore` 忽略 ⇒ 不进仓）⇒ ⇒ 收尾用 `DELETE /api/telencephalon/tasks/{id}` 删掉自己建的那条任务 ⇒ **不在共享设备留垃圾**。
② **⚠️ 前提（这一格为什么当时判不了）**：㋁ 条⑥ 那句「设备上那份 `.so` 与 APK 都是旧的 ⇒ **手机上还看不到中文界面** ⇒ **真机未验**」**当时是对的** ⇒ ⇒ 现在前提补齐了：`.so` 重编（sha256 `63D3E61C…`，**中文字面量在二进制里** —— `任务（` / `还没有任务。` / `叶区（` 都查得到 ⇒ ⇒ **不靠源码推断**）+ APK 重打并装上（本地 APK 与设备上安装的 **MD5 逐字一致** ⇒ ⇒ 真机跑的就是那份产物）⇒ ⇒ 这一格**才**能验 ⇒ ⇒ **「判不了」与「绿了」之间隔着一个前提** ⇒ ⇒ 前提不齐就别急着说它好或坏。
③ **⚠️⚠️ 一条自罚的教训（**判据自己坏 ⇒ 报出与事实相反的读数**）**：我的 `/a2a` 探针连着报 **401** ⇒ ⇒ 第一反应是「**门坏了**」⇒ ⇒ **差点去改一个没坏的门**。⇒ ⇒ 真因是**我的请求头拼错了**：`@('X-Shadow-Key: ' + $k, 'X-A2A-Extensions: ' + $e)` ⇒ ⇒ **逗号比 `+` 结合更紧** ⇒ ⇒ 两个头被**拼成一条**畸形头 ⇒ ⇒ 服务端看到的是「一把错钥匙」⇒ ⇒ 401 ⇒ ⇒ **报出来的 401 是我自己的错**。⇒ ⇒ 修法两条：每个元素各自加括号 ＋ **在脚本里加一道守卫**（一个头必须形如 `Name: value`，值里**不许有空格** ⇒ ⇒ 拼错就**当场炸** ⇒ ⇒ 而不是让服务端回一个**假的 401** ⇒ ⇒ 把我引到「门坏了」上去）。
④ **✅ 门其实好得很（三组钥匙实测，设备 `ee6b4832`）**：**无钥匙 ⇒ 401**；**仅影子锁 ⇒ 200**；**仅 admin ⇒ 200** ⇒ ⇒ `/a2a` 是**读门 = 影子锁 ∪ admin**（`verify_read_credential` 先试 admin 再试 shadow ⇒ `telencephalon/src/security/api_key.rs`）⇒ ⇒ 与 `door_policy.txt` 里 `/a2a * read` **一致** ⇒ ⇒ **门没坏、策略表也没错**。
⑤ **⚠️ 还欠的**：**A2UI 形态不记会话、不进模型**（端脑 `/a2a` 每次新造 `task_id`/`context_id`）⇒ ⇒ 「A2UI 形态能不能真对话」是**端脑那一侧**的活；**「给会话起名」「删一条会话」仍无处可存**（端脑无 DELETE、无标题字段 ⇒ 跨仓，且门型那条线已就「软删」在走**产品问卷** ⇒ ⇒ **不抢**）；**Tauri 真机 UI** 仍未验；**桌面端没有会话列表 UI**（`listConversations` 仍**无人调用** ⇒ ㋠ 条⑥ 那句仍为真）。
**Updated:** 2026-11-01 (㋦ **「列表页只在新建时刷新」—— 真机逮到「退回即陈旧」⇒ ⇒ 加 `RouteObserver` / `RouteAware.didPopNext`；顺带把真机判据的两次假红钉死（「红」不等于「产品坏」）** —— 承 ㋤ 条（草稿会话）与 ㋥ 条（A2UI 不记会话），本条记**列表在退回时也要重拉**这条修复、**真机多会话证明脚本**这条证据，与**判据自己会假红**这条纪律。)
① **⚠️ 病（列表页只在「新建」时刷新 ⇒ ⇒ 退回即陈旧）**：会话列表页是**从对话页 push 上去**的 ⇒ ⇒ 退回时那一页**仍然挂载** ⇒ ⇒ `initState` **不会重跑** ⇒ ⇒ 只在 `initState` 拉 ⇒ ⇒ 「进入即刷新」只对**新建**列表页成立 ⇒ ⇒ 真机上退回列表后**新会话不出现**（列表停在旧值）⇒ ⇒ **Dart 单测全绿、产品是错的**（旧测试只验了「卸载/重进」那条路）。
② **✅ 修（一处实现，不新增 provider）**：`app_router.dart` 加 `appRouteObserver`（`RouteObserver<ModalRoute<void>>` ⇒ 挂进 `GoRouter(observers: [...])`）⇒ ⇒ `conversation_screen.dart` 的 `_ConversationScreenState` 混 `RouteAware` ⇒ ⇒ `didChangeDependencies` 订阅 / `dispose` 退订 ⇒ ⇒ **`didPopNext()` 里重拉**（post-frame ⇒ **不在构建期改 provider**）。
③ **✅ 真机验收（新脚本，13 条读数 / 0 红 / EXIT=0）**：新 `scripts/prove-mobile-multi-session-on-device.ps1`（**BOM + CRLF** ⇒ 过 `check-ps1-portability.mjs`）⇒ ⇒ 手法：开 App 自带无障碍服务 ⇒ `uiautomator dump` 按**文字**定位（**不猜像素**）⇒ ⇒ 从 logcat 取端脑端口 ⇒ `adb forward` ⇒ `run-as … cat files/shadow.key` 取钥匙 ⇒ ⇒ 用 **`POST /shadow/v1/conversations/{id}/import`** 播种（直接写历史 ⇒ **不调模型** ⇒ 快且不依赖云端）⇒ ⇒ 收尾**把自己播的会话从设备清掉**（端脑**无 DELETE** ⇒ 停 App 后改写 `files/shadow/conversations.json`）⇒ ⇒ **13 条全绿**：端脑会话面可读 / 播种 A、B / 两条**同叶区**会话标题**不一样** / 消息数**不含人设那条** / 切会话后对话页顶部显示的就是 B / **退回列表后新会话立刻出现（列表不陈旧）** / 服务端按 `updated_at` 倒序 / **UI 顺序 == 服务端顺序** / 我们这三条里最新的一条在最前 / 设备上不剩脚本播的会话。
④ **⚠️⚠️ 一条纪律（「红」不等于「产品坏」—— 真机脚本的判据自己会假红，**两次**）**：**(a)** 会话卡片在语义树里是**一个合并节点**（文本 = 「<消息数> <标题> <副标签>」）⇒ ⇒ 判据若把「标题」锚在**文本开头** ⇒ ⇒ **永远不成立** ⇒ ⇒ 报「新会话不在最前」；**(b)** 抽取器若**没先确认「这张卡片真含这个标题」** ⇒ ⇒ 每个卡片节点都把自己的 Y 写给所有标题 ⇒ ⇒ 三条全拿到**同一个 Y** ⇒ ⇒ 排序退化成原顺序 ⇒ ⇒ 报「UI 顺序 = A>B>C」（与真机**正好相反**的假读数）⇒ ⇒ 两次红**都是判据自己的错** ⇒ ⇒ 是**离线复核上一轮留下的 `ui-probe.xml`** 才逮到的（语义树里明明是 C(420) > B(657) > A(894)）⇒ ⇒ ⇒ **判据红时先问「这是产品的错，还是判据的错」** ⇒ ⇒ 修法：**拿服务端给的顺序当基准**（不猜「谁该最前」）⇒ ⇒ 顺带把「服务端自己是不是真按 `updated_at` 倒序」也量了 ⇒ ⇒ ⚠️ 还有一处 PowerShell 坑：`@($a, $b, $c | Where-Object {...})` 里的管道**只作用最后一个元素**。
⑤ **⚠️ 还欠的**：**「删一条会话」无处可存**（端脑无 DELETE 端点）⇒ ⇒ **「自己起个名」也无处可存**（端脑无标题字段）⇒ ⇒ 移动端这两个入口**没有**；**Tauri 真机 UI** 仍未验；**A2UI 形态**那条「当前会话」行按 ㋥ 条**不补**（那一形态不记会话）。
**Updated:** 2026-11-01 (㋥ **「A2UI 形态要不要补『当前会话』那一行」—— 兄弟会话给的前提与代码不符 ⇒ ⇒ 那一行**不该补**（补了就是界面说谎）⇒ ⇒ 补一把闸把这个决定钉成机器可判** —— 承 ㋤ 条（草稿会话）与 ㋠ 条（「界面显示的会话 == 消息落到的会话」），本条记**A2UI 形态不记会话**这条事实、**那一行不该补**这条决定，与那把闸。)
① **⚠️ 病（一个前提错了，而照它做会破掉自己刚立的不变量）**：兄弟会话问「A2UI 形态要不要也补一行『当前会话』？」，并给了前提「语义一样：那一形态下会话也是端脑那条」⇒ ⇒ **那条前提与代码不符** ⇒ ⇒ 而若照它补，会**破掉** ㋠ 条刚治好的那条不变量（「界面显示的这条会话 == 消息会落进去的那条」）⇒ ⇒ **界面开始说谎**（显示一条消息根本不落进去的会话）⇒ ⇒ 正是 ㋠ 条治的那个病的翻版。
② **✅ 实测钉死（三条链，都不是推测）**：**端脑 `POST /a2a` 不落会话** —— 每次请求新造 `task_id` + `context_id`（`telencephalon/src/api/a2ui_gateway.rs:68-69` 两个 `Uuid::new_v4()`），只读 `state.task_store`（:85）与 `state.lobe_cache`（:89），**从不碰 `ConversationStore`** ⇒ ⇒ **客户端 A2UI 发送不经 `chatProvider`** —— `Agent2UIInputBar` 直接 `service.sendMessage(text)`（`shadow-mobile/lib/widgets/chat/agent2ui_view.dart`）⇒ ⇒ **两端 A2UI 界面都不显示会话身份**（桌面 `A2uiPanel.tsx` 里 `conversation|session|title` 命中 **0** 次）⇒ ⇒ **A2UI 形态是一条「不记会话」的形态**（对端脑每次都是新的 `context_id`，没有「上一条会话」这回事）。
③ **✅ 决定：那一行**不该补**（不是「先不补」，是「补了就是界面说谎」）**：A2UI 的消息**不进** `chatProvider` 的会话 ⇒ ⇒ 那一行显示的会话**不是**消息会落进去的那条 ⇒ ⇒ 与 ㋠ 条的不变量直接冲突 ⇒ ⇒ **不许补**。⚠️ 顺带纠正一处**兄弟会话也用过的前提**：「A2UI 形态下会话也是端脑那条」不成立 ⇒ ⇒ 端脑那一侧也**没有**会话可显示 ⇒ ⇒ 两端都**不该**显示。
④ **✅ 修（把决定变成机器可判）**：新 `scripts/check-a2ui-session-identity.mjs` ⇒ 三条腿：**服务端**（`/a2a` 处理函数里**没有**会话存储的使用 ⇒ 「不落会话」）⇔ **客户端**（两端 A2UI 视图**不**说会话身份 ⇒ 「不说」）⇒ ⇒ 一致才通过；⚠️ **反了也红**（端脑哪天给 `/a2a` 加了会话落盘 ⇒ 客户端**必须**开始说 ⇒ 否则用户不知道消息落在哪条）⇒ ⇒ 这一刀**双向**承重。⚠️ **服务端读不出来 ⇒ 判不了 ⇒ 退出码 2**（不许当绿）。
⑤ **✅ 证据 + 反向验证**：自检 **9 条全绿**（含「处理函数**之外**提到会话存储 ⇒ 仍判『不落会话』」—— 只扫整个文件会误判）；主流程 **EXIT=0**（服务端「落会话？否」/ 移动端「说不说？否」/ 桌面端「说不说？否」）；⚠️ **反向验证打在真实文件的副本上**（不碰别人在飞的真文件）⇒ ⇒ 移动端注入「说会话身份」⇒ **恰好 1 条红**；桌面端注入 ⇒ **恰好 1 条红**；两端都注入 ⇒ **恰好 2 条红**；且红的原因指向「界面说谎」⇒ ⇒ **闸有分辨力、不是恒绿**。
⑥ **✅ 服务端侧运行时读数（`cargo test --lib a2ui`，端脑仓，**25 条全过 / 0 failed / EXIT=0**）**：25 条里**没有一条涉及会话存储** ⇒ ⇒ 与 ② 的源码读数一致（`resolve_view_by_keyword_zh_and_en` / `resolve_view_no_match_is_none` / `resolve_view_unknown_explicit_view_is_not_guessed` / `render_tasks_empty_still_produces_a_surface` / `a2ui_i18n` 那 10 条 locale 质量判定 …）⇒ ⇒ 端脑自己的用例表也**只**认「选视图 / 说不说 / 怎么翻」这三件事 ⇒ ⇒ 「`/a2a` 不记会话」这条不是我的推断，是**端脑自己的用例范围**。
⑦ **✅ 订正一条**过期**读数（「master 现在带着 9 条红」）**：兄弟会话 2026-11-01 19:0x 报「master 的测试是红的（从 `ba462ed` 起，可复现，9 条）」⇒ ⇒ **那 9 条红在 `ba462ed` 这一个**中间提交**上，不在 master HEAD** ⇒ ⇒ 读数**过期** ⇒ ⇒ 用 `git worktree add --detach` 在两棵树上各跑全量（**2026-11-01 实测**）：**HEAD（`3c74c36`）= `+475 All tests passed!` / EXIT=0（0 红）**，而 **`ba462ed` = `+460 -9 Some tests failed.`（恰好 9 条红）** ⇒ ⇒ 与他的读数**逐字吻合**（8 条是「条件在 Ns 内没成立」的形状）。⇒ ⇒ **治那 9 条红的三笔**都在 `ba462ed` **之后**（`158f68f` 逐例复位 / `98dd0ac` 落盘不挡路 + `test_helper.dart` 的 `configFileOverride`（**一处** ⇒ 31 个 widget 文件受益）/ `07086c9` 抗半截写入）⇒ ⇒ **下一轮别去改那些代码 —— 它们已经改对了**。
⑧ **⚠️ 那 9 条红的真正机制（实测，不是「读文件覆盖内存」）**：**`_stoppedByUser` 住在 `AppConfigService` 这个**单例**上** ⇒ ⇒ 第一条用例调 `stop()` 就把它置上 ⇒ ⇒ 后面 8 条「自动启动 / 门能等它就绪」全被污染 ⇒ ⇒ **失败长得像实现坏了**（条件在 Ns 内没成立）。⚠️ 另有一处**形状不同**的：`ba462ed` 上 `stop()` 是**在 `_service.stop()` 之前** `await` 落盘 ⇒ ⇒ 页面测试没有 override ⇒ 落盘抛异常 ⇒ ⇒ `_service.stop()` **根本没轮到** ⇒ ⇒ 失败形状是 `Expected: true / Actual: false`（**不是**异常名，被断言盖住了）⇒ ⇒ 而 HEAD 上 `stop()` 已改成**不 await**（落盘只排队）⇒ 且页面测试**已经**调 `testSetup()`（`test/widget/encephalon_mobile_page_test.dart:31`）⇒ ⇒ **那 3 行不用补**（补了是重复）⚠️ **且别在测试文件里直接写 `configFileOverride`** ⇒ ⇒ 那会**绕过** `testSetup()` 的逐例复位 ⇒ ⇒ 单例污染会**再回来** ⇒ ⇒ 要改就改 `test_helper.dart` **一处**。
⑨ **⚠️ 还欠的**：⚠️ **端脑 `/a2a` 仍然是「不记会话、不进模型」** —— 它按关键词/元数据选**视图**（任务看板 / 叶区列表），回不了纯文本答案 ⇒ ⇒ 「A2UI 形态能不能真对话」是**端脑那一侧**的活（⇒ ⇒ 跨仓 ⇒ ⇒ 本会话不越界）；⚠️ **A2UI 形态没有会话 ⇒ 也没有「新会话」入口**（那一格在 LocalChatView 形态才有）⇒ ⇒ 这条形态的**会话缺口**要在端脑落会话之后才谈得上；⚠️ **真机未验**（本轮是源码 + 判据层，设备已**交还兄弟会话** ⇒ ⇒ 本会话不再碰设备）。
**Updated:** 2026-11-01 (㋤ **「新对话」原来每点一次就在端脑留一条**删不掉**的空会话 —— 端脑**没有删会话的端点** ⇒ ⇒ 客户端必须**不制造**垃圾 ⇒ ⇒ 改成「草稿会话」：第一条消息才建** —— 承 ㋠ 条（会话身份）与 ㋡ 条（列表刷新），本条记**空会话堆积**这条病、**延迟建会话**这条修法，与**两处既有测试的契约变更**。)
① **⚠️ 病（自己制造自己的垃圾）**：移动端「新对话」是**立刻**在端脑建会话的（`chat_provider.dart` 的 `startNewConversation()` ⇒ `POST /shadow/v1/conversations`）⇒ ⇒ 用户点一下「新对话」又返回 ⇒ ⇒ 端脑那边就多一条**空**会话 ⇒ ⇒ 而端脑**没有删会话的端点**（实测 `telencephalon/src/api/shadow.rs` 的路由表：list / create / get / messages / messages:stream / tool-results / import ⇒ **没有 DELETE**）⇒ ⇒ 空会话还**落盘**（`FilePersistence::save_conversation` 每次 create 都写 `conversations.json` ⇒ 活过 App 重启）⇒ ⇒ ⇒ **永久留在列表里、且删不掉** ⇒ ⇒ 列表被自己的垃圾填满 ⇒ ⇒ 「管理多个会话」被「新对话」这个按钮堵住。（⚠️ 会话上限 `CONVERSATION_CAP = 1024` ⇒ ⇒ 暂时挤不掉真会话 ⇒ ⇒ 但垃圾只会单调增长。）⚠️ **旁证**：桌面端**本来就没有**这个病（`shadow-desktop/src/pages/ConversationPage.tsx:362` 的 `if (!conversationId || attempt > 0)` ⇒ ⇒ 桌面是「第一条消息才建」）⇒ ⇒ **移动端原来才是那个异类**。
② **✅ 修（延迟建会话 = 草稿）**：`startNewConversation()` **不再**打端脑 ⇒ ⇒ 只把客户端切到「草稿」态（`_currentSessionId = null` / `state.sessionId = null` / `activeConversationAgent = null` / messages 清空 / 闸门解封）⇒ ⇒ 第一条消息发出时才在端脑建（走 `_sendToTelencephalon` 里**已有**的「没有当前会话 ⇒ 先建一条」那条路 ⇒ **人设照旧随创建送过去**）⇒ ⇒ 点「新对话」又返回 ⇒ ⇒ 端脑**什么都没多**。⇒ ⇒ 顺带：列表页**不再**为「新对话」重拉一次列表（端脑没变 ⇒ 那是一次纯浪费的**全量**拉取，每条会话带着**完整 history**）⇒ ⇒ 「新对话」变快。⚠️ 草稿**没有**服务端会话 ⇒ ⇒ 对话页那行「当前会话」**不画**（`sessionId == null` ⇒ 没有会话可指）⇒ ⇒ 等第一条消息把它建出来，那行自己会出现。
⑥ **⚠️ 一个全局事件（记下来，免得下个会话以为自己的提交丢了）**：`origin/master` 在 2026-11-01 18:5x 被 **force-update** 回 `6dbacc3` ⇒ ⇒ **16 笔提交（含兄弟会话的闸与账本）从 origin 上消失**（`d50f7c5` / `13d743d` / `ae5561f` / `6fea938` / `e35c479` / `d0018d7` / `46a1785` / `eadb827` / `b809925` / `2897569` / `9ab3561` / `bfec9ce` / `ff6eaf4` / …）⇒ ⇒ **本地 master 仍是真相** ⇒ ⇒ 一次**快进**推送（`6dbacc3..b9e34db`）就把 22 笔全补回（`PUSH_EXIT=0`）⇒ ⇒ ⇒ **共享分支上「本地 master 是真相」；推之前先 `git merge-base --is-ancestor origin/master HEAD`** ⇒ 非祖先 ⇒ ⇒ **别硬推** ⇒ ⇒ 先查是谁 force 的。
③ **⚠️ 两处既有测试的**契约**变了（是「契约改了所以测试跟着改」，不是「改测试让它绿」）**：① `mobile_session_switch_test.dart` 的「startNewConversation：开一条新会话并切过去」⇒ 改成「开一条**草稿** ⇒ 端脑那边**什么都没多**」＋「第一条消息才建、且消息落进它」；② `mobile_conversation_contract_test.dart` 的「新开会话：真的 POST 建一条（人设随会话带过去）」⇒ 改成「**第一条消息**才 POST 建一条（人设随会话带过去）」⇒ ⇒ ⚠️ **原意一条没丢**：人设那条断言**保留**了，只是钉在「第一条消息」那一刻 ⇒ ⇒ 另外**新增**了「新对话 ⇒ **零**请求」这条 ⇒ ⇒ 契约既已改，测试就跟着改，但**必须说清为什么**。
④ **✅ 证据 + 反向验证**：新增 `test/widget/conversation_draft_test.dart`（**4 条**：真 client + 真传输层 ⇒ 断言钉在**端脑实际收到的请求**上，不是钉在「我们以为服务端长什么样」）⇒ ⇒ 全量 `flutter test` **483 条全绿 / EXIT=0**（基线 479 + 新增 4）；`flutter analyze` **76 issues = 基线持平**（我这两条新增的 `prefer_interpolation_to_compose_strings` 已修掉 ⇒ 零新增）。⚠️ **反向验证（把修复退回缺陷形状）**：`startNewConversation()` 退回「立刻建会话」⇒ ⇒ **恰好 5 条红**（草稿层 3：零请求 / 草稿没有 sessionId / 点「新对话」；契约层 1；切换层 1）⇒ ⇒ 而「草稿的第一条消息 ⇒ **恰好**建一条、消息落进它」那条**仍绿** ⇒ ⇒ 因为它钉的是**终态不变量**（消息落进新建那条会话）、**不是时机** ⇒ ⇒ 复原已 grep 核对（**半拆态的读数不作数**）。
⑤ **⚠️ 还欠的**：⚠️ **端脑仍然没有删会话端点、也没有标题字段** ⇒ ⇒ 「删掉一条会话」「给会话起个名」**仍然无处可存**（这两笔要动端脑 ⇒ ⇒ 跨仓 ⇒ ⇒ 本会话不越界）⇒ ⇒ 客户端这一侧只能做到「不制造垃圾」；⚠️ **真机验收**：**切会话 / 新对话 / 标题**三格**已在本会话的真机脚本里验成**（`scripts/prove-mobile-multi-session-on-device.ps1`，**14 条读数 / 0 红**，证据见㋩ 条）⇒ ⇒ ⚠️ **就地订正（2026-11-01 晚）**：**「切失败闸门」那一格后来独立验成了**（㋪ 条：真机 **17 条读数 / 0 红**）⇒ ⇒ 不再欠；⚠️ A2UI 形态（`agent2ui_view.dart`）**没有**「当前会话」行 ⇒ ⇒ 那个文件在兄弟会话手上 ⇒ ⇒ 本会话不碰。
**Updated:** 2026-11-01 (㋣ **「会话活不过 App 重启」那条红量的是「产物过期」，不是端脑代码 —— 而 App 自己的守卫日志**永远进不了 logcat** ⇒ ⇒ 拿它当判据会误判** —— 承 ㋽ 条（「用户喊停」跨 isolate）与㋞ 条（多会话与端脑落盘），本条记**产物出处**这条判据与**日志可见性**这条读数纪律。)
① **⚠️ 病（读数是过期的）**：2026-11-01 18:2x 在 odin（`ee6b4832`）上跑兄弟会话的 `scripts/prove-mobile-conversations-persist-on-device.ps1` ⇒ ⇒ **5 条读数 / 2 红**：建会话 PASS（id `776c801f-31f0-445f-947a-62576fe7d437`）／存储文件 PASS／重启后端脑起来 PASS／**「重启后那个会话还在」红**（HTTP 200，但 body 里**找不到那个 id**）／**「按 id 读回」红**（404）。
② **✅ 逐层查到真凶（产物过期，不是代码）**：① 设备上 `files/shadow/conversations.json` 的 **mtime 仍是 16:46**、里面只有旧会话 `d96b1987…` ⇒ ⇒ **本轮新建的会话根本没被写进去**；② 端脑那笔「会话落在一个 JSON」= **`c525c6a`（16:47:47）**；③ 而设备上的 `.so` 与两份本机 `.so`（主仓那份 14:07:56 / clean-apk 那份 01:50:48）**全都早于它** ⇒ ⇒ **那份 .so 压根不会写 `files/shadow/conversations.json`**（落盘实现在 `telencephalon/src/api/shadow/conversations.rs:462` 的 `ConversationStore::with_file_persistence` ⇒ `FilePersistence::save_conversation` **每次 create/append 都写**）⇒ ⇒ **那 2 条红量的是「产物过期」，不是功能没实现**。
③ **✅ 教训一（可复用的判据）**：「跨仓的东西没生效」⇒ ⇒ **先比产物的出处，别先怀疑代码** ⇒ ⇒ 本仓有 `scripts/prove-so-provenance-on-device.ps1` 专查这个 ⇒ ⇒ 它自己那条「设备那份 == 本机 jniLibs 那份」的**红**，正是**在提醒我这件事**（我自己装的那个 APK 带的就是旧 `.so`）。⚠️ 顺带：端脑 umbrella 仓 `C:\Projects\iBLOC\encephalon` 的 master **ahead 12**（`c525c6a` 只在本地、没推 origin）⇒ ⇒ 从 origin 拉的 clone **看不到那笔** ⇒ ⇒ 跨仓结论必须在**活仓**复核。
④ **⚠️ 教训二（读数纪律，会让人误判）**：Dart 的 **`package:logging` 的 info 行不进 logcat** ⇒ ⇒ 只有 `print()` 进 ⇒ ⇒ App 自己那行守卫日志（「用户主动停过大脑 —— 放弃启动」/「用户之前喊停过大脑 —— 不自动启动」）**在 logcat 里永远看不到** ⇒ ⇒ 拿它当判据 ⇒ ⇒ 会**误判成「守卫没挡住」** ⇒ ⇒ 判据要用 **Kotlin 侧**那行（`Encephalon started` / `Encephalon stopped`）。⇒ ⇒ 实测：守卫**确定跑过**的一轮里（大脑没起来），那三行守卫日志在 logcat 里出现 **0 次**；而 native 侧那几行与 `print()`（`[wake_word]` / `[ShadowApp] 租户迁移`）**都进**。
⑤ **✅ 已闭环（2026-11-01 18:35）**：从端脑 master（`c525c6a`）重编 `.so`（**159,058,056 B** / sha256 `63D3E61C…f7721` ⇒ 里面能搜到 `shadow/conversations.json` ⇒ ⇒ 落盘那一笔真在里面）⇒ ⇒ 重编 APK（**286,523,757 B** / `87018B3E…C3A50`）⇒ ⇒ 装到 odin ⇒ ⇒ 兄弟会话那条 `prove-mobile-conversations-persist-on-device.ps1` ⇒ **5 条读数 / 0 红 / EXIT=0**（**「重启后那个会话还在」** + 「按 id 读回会话」都 PASS）⇒ ⇒ **「会话活不过 App 重启」这笔债结清** ⇒ ⇒ 同批产物上：`prove-so-provenance-on-device.ps1` **16/16 绿**（出处一致 + 门矩阵）＋ 我那条 A2UI 失败态 **9/9 绿 / EXIT=0**。⚠️ 顺带：APK 比上一版大 23.7 MB **不是 `.so` 涨的** ⇒ ⇒ 是 `a072d08` 那笔 `build.gradle.kts` 改了 ABI 配置 ⇒ 现在**同时打进 x86_64**（35 个 lib 条目 / 未压缩 385 MB）⇒ ⇒ 设备是 arm64 不受影响，但**字节比对要用新指纹**。
⑥ **⚠️⚠️ 一个「成功的构建却什么也没换」的静默陷阱**：端脑 `scripts/build-android.ps1` 的 **`-JniLibsDir` 是 jniLibs 的「根目录」，脚本自己会拼 `arm64-v8a`** ⇒ ⇒ 传 `…/jniLibs/arm64-v8a` ⇒ ⇒ 产物落到 **`…/jniLibs/arm64-v8a/arm64-v8a/`**（嵌套一层）⇒ ⇒ **App 加载的仍是旧 `.so`** ⇒ ⇒ 而脚本**退出码 0、JNI 符号核验也过**（它核的是自己刚写的那份）⇒ ⇒ ⇒ **静默无操作** ⇒ ⇒ 教训：**构建完必须断言「App 真正加载的那个路径上的文件就是刚编出来的」**（比 sha/大小），否则嵌套会一直静默。
⑦ **⚠️ 还欠的**：⚠️ `c525c6a` 只在端脑本地（master **ahead 12**）⇒ ⇒ CI / 从 origin 拉的 clone **看不到那笔** ⇒ ⇒ 「会话活不过重启」在那边会复现成真缺陷 ⇒ ⇒ **推不推 origin 是另一条会话的事 ⇒ ⇒ 不越界**；⚠️ ⑥ 那个 `-JniLibsDir` 嵌套陷阱**该在端脑仓修**（不越界去改别人的仓）。
**Updated:** 2026-11-01 (㋽ **「大脑自己回来」的根因不是守卫漏了，而是它活在一个**会被丢掉的 isolate** 里 —— 而「进程没换、isolate 换了」这件事在 logcat 里有三行判据** —— 承 ㋞ 条（「用户喊停」的边界与其就地订正）与 ㋡ 条（列表刷新），本条记**根因四层链**、**判据**、**落盘不许挡路**与**测试隔离**这三族坑。)
① **⚠️ 病（㋞ 条 ③ 列的三个候选，实测落在第 (c) 个，但形态更细）**：真机 odin（`ee6b4832`）实测，**pid 全程不变** ⇒ ⇒ **不是**进程重启 ⇒ ⇒ 是 **Activity 被销毁 ⇒ 同一个进程里换了 Dart isolate** ⇒ ⇒ 那个**内存态**标记（`_stoppedByUser`）**归零** ⇒ ⇒ 三道守卫（就绪门 / `_init()` / `_startWithRetry` 顶部）**全拦不住** ⇒ ⇒ 大脑自己回来。
② **✅ 四层链（odin 真机 logcat，逐层可查）**：① Activity 被弹掉：`17:18:37.287 [FBP-Android] onDetachedFromEngine` → `17:18:37.443 Activity com.ibloc.shadow/.MainActivity onDestroy took 182ms`；② 新引擎 ⇒ 新 isolate：`17:18:42.153 Using the Impeller rendering backend (Vulkan)`（启动段同一条在 `17:16:58.575`）→ `17:18:42.516 onAttachedToEngine`；③ `main()` 重跑：`17:18:44.541 [ShadowApp] 租户迁移 → persona-1301bc0a58972419`（与启动段 `17:17:01.058` **逐字同构**、同一 persona id）；④ 守卫归零：`17:18:44.414 ✅ Encephalon started on port 39047` ⇒ 走的是 `_startWithRetry` ⇒ 而 `_stoppedByUser` 是**实例字段** ⇒ 新 isolate ⇒ false。
③ **✅ 判据（一眼认出「`main()` 又跑了一遍」）**：**「停脑之后 `[ShadowApp] 租户迁移 → persona-…` 又出现一次」** ⇒ ⇒ `main()` 重跑过（机器可判，不用看界面）。⚠️ 配套第二条：**`onAttachedToEngine` 出现次数 > 1** ⇒ Activity 被重建过 ⇒ ⇒ 证明脚本把「引擎 attach 次数 == 1」列成**前提**（前提不成立 ⇒ 那一轮作废 ⇒ 不许拿它说「修好了」）。
④ **⚠️ 落盘不许挡用户的路（产品缺陷，不是测试问题）**：把「用户喊停」落盘那一笔（`ba462ed`）把 `await …setBrainStoppedByUser(...)` 放在 `stop()` / `start()` 的**前面** ⇒ ⇒ 落盘要走平台通道（`path_provider`）⇒ ⇒ 通道一卡，用户的「停止大脑」「启动大脑」就被拖住 ⇒ ⇒ **大脑还在跑、界面却在转圈** ⇒ ⇒ 「失败长得像成功」。⇒ ⇒ 修法：内存标记**立刻**改（守卫马上生效）⇒ 落盘改成 `_persistBrainStoppedByUser()`：**有序（`_persistQueue`）／不阻塞／失败只记日志**。⚠️ **踩坑**：单测里给 `AppConfigService` 配了 `configFileOverride` ⇒ 落盘**秒回** ⇒ ⇒ 把这个缺陷**遮住了** ⇒ ⇒ **测试环境可以把产品缺陷藏起来** ⇒ ⇒ 改产品时要在「没有 override」的真实路径上再看一眼。
⑤ **⚠️ 测试隔离这一族（同一个单例，三种症状）**：「用户喊停」住在 **AppConfigService 单例**上 ⇒ ⇒ 一条用例调了 `stop()` ⇒ ⇒ 它就把标记置上了 ⇒ ⇒ **后面的用例全被污染**（它们默认期望「没喊停过」⇒ 大脑起不来 ⇒ 在「条件在 Ns 内没成立」上红 ⇒ ⇒ **失败长得像实现坏了**）⇒ ⇒ 三处都要治：① 单元测试文件逐例复位；② 共享 `test/widget/test_helper.dart` **一处** ⇒ 31 个 widget 测试文件都受益（落盘目标也指向临时文件 —— 单测里没有 `path_provider` 平台实现 ⇒ 真去调会抛 MissingPluginException ⇒ **落盘静默失败**）；③ 断言要**抗「半截写入」**（落盘不阻塞 ⇒ 读时可能撞上写了一半的 JSON ⇒ `jsonDecode` 抛 FormatException ⇒ 「等条件成立」自己就红了）⇒ ⇒ 收尾删临时目录也可能被**正在飞的写入**占着（`PathAccessException`）⇒ ⇒ **清理不许变成测试失败**。
⑥ **✅ 证据 + 反向验证**：单元测试文件 **21/21 全绿**（改之前 16 过 5 红）；页面测试文件 **8/8 全绿**（改之前 8 条里 4 红）；⚠️ **反向验证**：把产品修复退回修复前（`git checkout a7d2575 -- …provider.dart`）⇒ ⇒ **恰好 3 红**（正是那 3 条「跨 isolate」新测试）⇒ ⇒ 其余 18 条纹丝不动 ⇒ ⇒ 断言钉在真东西上、不是恒绿。
⑦ **⚠️ 证明脚本的三条纪律**（`scripts/prove-a2ui-failure-on-device.ps1`）：① **离开「嵌入式大脑」页只能按一次 BACK** —— 那个页是**压在对话页之上的路由** ⇒ 底栏 tab 点了 7 次**弹不掉** ⇒ ⇒ 而 BACK 按两层 ⇒ **task 被弹空 ⇒ Activity 销毁 ⇒ 新 isolate** ⇒ ⇒ 那一轮整轮作废 ⇒ ⇒ 且**先确认键盘已收**（否则第一下被搜狗 IME 吃掉：`17:35:08.111 SogouIME onKeyDown: code：4`）；② **全程开着 logcat 抓取写文件**（不是跑完再 `logcat -d`）—— 脚本自己每次 `uiautomator dump` 都会刷一屏 ⇒ ⇒ 缓冲几秒就被冲掉 ⇒ ⇒ 「logcat 里没看到守卫日志」**不能**当证据（⚠️ Dart 的 `print()` **会**进 logcat 的 `flutter` 标签 —— 旧注释说「Dart 日志不进 logcat」是**错的**）；③ **找元素前先确认 App 在前台**（MIUI 的通知面板/推广弹窗一盖 ⇒ 语义树 package 变成 `com.android.systemui` ⇒ ⇒ 找什么都是空 ⇒ ⇒ **误报成「App 没有那个按钮」**）。
⑧ **✅ 真机那一轮跑绿了（odin `ee6b4832`，2026-11-01 18:05）**：带落盘标记的新 APK（**262,794,948 B** / sha256 `CD90CBA0920121F6D81B50C3309B8315C0FC1EFA6DA82D2EB449A835EA2131D4`）⇒ ⇒ 证明脚本 **9/9 全过、EXIT=0** ⇒ ⇒ 「**错误：HTTP 401 Unauthorized**」**真的出现在界面上**（截图 `artifacts/a2ui-failure-on-device/04-a2ui-failure.png`）⇒ ⇒ 桩收到 **不带影子锁**的 `/a2a` 且回 **401** ⇒ ⇒ 红像素 **0 → 1736** ⇒ ⇒ ⚠️ 而这一轮**引擎被重建了**（attach=2 ⇒ 新 isolate 跑起 Dart）⇒ ⇒ **大脑仍然没有自己回来** ⇒ ⇒ 这就是「跨 isolate 也要赢」的**真证明**（判据因此从「引擎不许重建」改成「**重建过 ⇒ 必须拿出『新 isolate 跑起来了』+『大脑仍没回来』**」⇒ ⇒ 比「没重建」更强 ⇒ ⇒ 两个分支都承重）。⚠️ 设备上的 `app_config.json` 当时是 `{"brainStoppedByUser":true,…}` ⇒ ⇒ **落盘这件事本身在真机被证到了**。⚠️ **再补一条 A/B 对照（把因果钉死）**：光看「没起来」不够 ⇒ ⇒ 同一个 APK、
同一台设备、只换**一个变量**（配置里有没有那个标记）：**处理组**（brainStoppedByUser:true）
⇒ force-stop + 重启 ⇒ 等 **50 秒** ⇒ 「Encephalon started」**0 次**；**对照组**（无标记）
⇒ force-stop + 重启 ⇒ **0.3 秒**就「✅ Encephalon started on port 41385」⇒ ⇒ ⇒ **唯一变量就是那个标记**
⇒ ⇒ 「用户喊停」的效力**跨进程重启**也成立（上一条只证到 isolate 重建）。
⚠️ 顺带记两条读数习惯：① 「logcat 里没看到 App 的守卫那行」**不能**当「守卫没跑」的证据
（App 的 package:logging 的 info 级**没被放出来** ⇒ ⇒ 判据要用 Kotlin 侧那行「Encephalon started」）；
② MIUI 的 uiautomator dump 会**偶发**报 theme_compatibility.xml 缺失（第一次失败、第二次成功）
⇒ ⇒ dump 失败时那一轮的**界面判定不作数**（别把「没查到」当「没有」）。
⑨ **✅ 语义变更已由用户拍板（2026-11-01 19:2x）⇒ ⇒ 保持现状**（「停过一次 ⇒ 之后不再自动起脑」）⇒ ⇒ 「恢复自动启动」**已有入口**（脑页「启动大脑」按钮 ⇒ 它把标记抹掉）⇒ ⇒ **不新增入口**（免得同一个动作有两个地方做）；**Tauri 真机 UI 仍未验**；**桌面端那 6 处条件 401** 本轮未动。
**Updated:** 2026-11-01 (㋡ **「最近会话」名不副实 —— 回到列表时**不重新拉**，排序与条数都停在旧值；顺带把**消息数**里混进去的「人设那条」剔掉** —— 承 ㋠ 条（界面显示的会话 == 消息落到的会话）与 ㋟ 条（标题与端脑轮次前缀），本条记**列表的刷新时机**与**计数口径**。)

① **⚠️ 病一（列表是陈旧的）**：拉取在 `ConversationsNotifier` 的**构造函数**里 ⇒ ⇒ 它只在**第一次**进列表时发生 ⇒ ⇒ 而 `conversationsNotifierProvider` **不是** autoDispose ⇒ ⇒ notifier 一直活着 ⇒ ⇒ 聊完天再回到列表，**消息数**与**排序**（按 `updated_at` 倒序）**停在旧值** ⇒ ⇒ **刚聊过的那条会话不在最上面** ⇒ ⇒ 「最近会话」名不副实。
② **✅ 修一（进入即刷新）**：拉取挪到**列表页每次进入时**（`ConversationScreen.initState`）⇒ ⇒ 一次进入 = 一次拉取 ⇒ ⇒ 「最近会话」名副其实。⚠️ **不能直接在 `initState` 里拉**：Riverpod **不许在 widget 构建期改 provider**（`_debugCanModifyProviders` 直接抛错）⇒ ⇒ 只能等下一帧（`addPostFrameCallback`）。⚠️ 而「等下一帧」会闪一帧「**暂无会话**」⇒ ⇒ 那正是「**真的没有**」的样子 ⇒ ⇒ 所以 notifier 的**初始态改成 loading**（不是空列表）⇒ ⇒ 第一帧画的是**转圈**。
③ **⚠️ 病二（消息数把「人设」算进去了）**：端脑把**人设**存成会话的**第一条**轮次 ⇒ ⇒ `c.history.length` **含**它 ⇒ ⇒ 对话页**不画**它（㋟ 条的规则）⇒ ⇒ 列表里的条数却**算了**它 ⇒ ⇒ 用户数出来的条数与看到的对话**对不上** ⇒ ⇒ 现在两处**同一口径**（都不含人设那条）。
④ **✅ 证据 + ⚠️ 一条必须分清的账**：新增 **2 条**（进入即刷新 / 消息数口径）⇒ ⇒ 我这批全过；⚠️ 但**整包**在那时是 **479 条里 9 条红** ⇒ ⇒ 红的**全部**落在 `encephalon_mobile_provider_test.dart` / `encephalon_mobile_page_test.dart` ⇒ ⇒ **不是我的**：在 **HEAD 的 worktree**（`a072d08`，含我已提交的两片）上单跑那两个文件 ⇒ **26 条全过**；再把我在飞的这一片打进去 ⇒ **39 条全过**（26 + 我这批 13）⇒ ⇒ 红的来源是**工作树里别人的在飞改动**（`encephalon_mobile_provider.dart` 于 17:31:30 被改）⇒ ⇒ 已通报那条会话。⚠️ 那 9 条的形状是**超时**（「条件在 10s 内没成立」⇒ 大脑没在 10 秒内起来），不是断言不匹配。
⑤ **⚠️ 反向验证 + 一条踩坑**：退回「构造时拉一次」⇒ **恰好 1 红**（进入即刷新那条）；消息数退回「全算」⇒ **恰好 1 红**（消息数那条）⇒ ⇒ 其余纹丝不动。⚠️ **踩坑**：反向验证第一次**复原失败**（编辑的 old_text 与实际文本差一个空行）⇒ ⇒ 文件停在**半拆状态** ⇒ ⇒ 那一轮的「13 条全红」是**半拆态**的读数，**不作数**（⇒ 重做时每一步都**先 grep 核对文件真的被改到了**，再跑测试）。⚠️ 还顺手清掉了一个**孤儿 `flutter_tester`**：它的父进程已经退出，它却还攥着 `build/native_assets/windows/sqlite3.dll` ⇒ ⇒ 整个仓的 `flutter test` 都被它卡住（连试 6 次都是同一个锁）⇒ ⇒ 定位办法：`Get-CimInstance Win32_Process` 查父进程 + 逐进程扫 `Modules` 找持有者。
⑥ **⚠️ 还欠的**：**真机上仍未验**（设备在别的会话手上）；**Agent2UI 那面没有「当前会话」行**（`agent2ui_view.dart` 正在被别人改 ⇒ 本轮**不碰**）；端脑**仍然没有删会话端点**、**仍然没有标题字段**。
**Updated:** 2026-11-01 (㋠ **「界面显示的会话」与「消息落到的会话」必须同一条 —— 而「切会话失败」原来会静默把消息写进**另一条**会话** —— 承 ㋟ 条（标题与端脑轮次前缀）与 ㋝ 条（多会话真的能用了），本条记**会话身份**与**闸门**。)

① **⚠️ 病一（比「标题不好看」严重得多）**：`switchTo` 失败时只把错误塞进 state ⇒ ⇒ **`_currentSessionId` 仍是上一条** ⇒ ⇒ 用户接着打字 ⇒ ⇒ `_sendToTelencephalon` 用的**就是那条旧的** ⇒ ⇒ **消息落进了另一条会话** ⇒ ⇒ 而界面只有一句泛泛的错误 ⇒ ⇒ ⇒ 这是「失败长得像成功」的最坏形态：**消息看起来发出去了，却落在别处**。
② **⚠️ 病二（界面根本不显示会话身份）**：对话页从头到尾**没有一行**告诉用户「你现在在哪条会话」⇒ ⇒ 而端脑的会话**没有标题字段**⇒ ⇒ 多会话里唯一能识别的线索（**用户的第一句话**）**根本没露出来**⇒ ⇒ 「消息落到哪条会话」成了**用户猜**的事。
③ **✅ 修一（标题从「屏幕上真正显示的消息」派生）**：对话页顶部加一行「当前会话」（key = `active-conversation`）⇒ ⇒ 标题 = **第一条用户发言**⇒ ⇒ 判据源是 `state.messages`（**屏幕上真正显示的那些消息**）⇒ ⇒ **不是**另存一份 ⇒ ⇒ ⇒ 不变量「界面显示的这条 == 消息会落进去的那条」是**结构上**成立的。⚠️ 派生的**规则只有一份**（`lib/utils/conversation_title.dart` 的 `deriveConversationTitle`）⇒ 列表页（`Conversation.derivedTitle`）与对话页**共用** ⇒ ⇒ 不会分叉（分叉出来就是「有的按叶区名、有的按第一句话」⇒ 列表与对话页对不上）。⚠️ **不新增 i18n key**：空会话用既有的 `conversationNewSession`，叶区名是数据不是文案。
④ **✅ 修二（闸门：切失败就不许写）**：`ChatState.failedSwitchSessionId` 非空 ⇒ ⇒ `canChat` 为假 ⇒ ⇒ 输入框**禁用**（界面）+ `_sendToTelencephalon` **顶部**直接 return（漏斗）⇒ ⇒ **消息不可能落进别的会话**。⚠️ **守卫放在漏斗上**：UI 的禁用是**表现**，漏斗的守卫是**执行**⇒ ⇒ 所有入口都归它管。⚠️ **解闸的语义**：关掉错误横幅（`clearError()`）= 用户明确接受「我就留在当前这条」⇒ ⇒ 那时闸门打开 ⇒ 而界面**显示的仍是当前那条**（标题从 `state.messages` 派生）⇒ ⇒ 不变量依然成立。
⑤ **⚠️ 一条被改掉的口径**：`canChat` 以前是**恒真**（㉔ 条 ⑥ 特意说明过）⇒ 现在它**有了**唯一的前置条件：「**当前会话的身份是确定的**」。⚠️ 但**不是**回到「拿本地引擎状态当判据」那条老路（`425e666` 的教训：那个判据让没装模型的设备**一条消息都发不出去**）⇒ ⇒ 现在这个只在**切会话失败**时关门 ⇒ ⇒ 正常路径**恒真**（既有那条 `expect(state.canChat, isTrue)` 仍绿）。
⑥ **✅ 证据 + 反向验证**：新增 **6 条**（provider 层 3 + widget 层 3）⇒ ⇒ 全量 `flutter test` **474 passed / 0 failed**；`flutter analyze` **76 issues（基线持平）**、我这批文件**零 issue**；⚠️ **反向验证**：闸门退回「恒真」⇒ **恰好 3 红**（2 provider + 1 widget）；拆掉漏斗守卫 ⇒ **恰好 1 红**；顶部那行退回「没有」⇒ **恰好 3 红** ⇒ ⇒ 断言钉在真东西上、不是恒绿。
⑦ **⚠️ 还欠的**：**真机上仍未验**（设备在别的会话手上）；**Agent2UI 那面没有这行**（`agent2ui_view.dart` 正在被别人改 ⇒ 本轮**不碰**）⇒ ⇒ A2UI 形态下用户还是不知道自己在那条会话里；端脑**仍然没有删会话端点**、**仍然没有标题字段** ⇒ ⇒ 「让用户自己给会话起个名」依旧无处可存。
**Updated:** 2026-11-01 (㋟ **「多会话」在视觉上还不成立 —— 同一个叶区的会话**长得一模一样**；而切开会话会把**你的人设原文**当成大脑发言顶在最上面** —— 承 ㋝ 条（多会话真的能用了）与 ㋞ 条（「用户喊停」的边界），本条记**会话标题**与**端脑轮次前缀**这两条规则。)

① **⚠️ 病一（标题）：列表里的标题取的是 `agent`（叶区名）** ⇒ ⇒ **同一个叶区的所有会话在列表里长得一模一样** ⇒ ⇒ 用户根本分不出哪条是哪条 ⇒ ⇒ 「管理多个会话」这件事在**视觉上**就不成立 ⇒ ⇒ 而它无解的根子是：端脑的 `Conversation` **没有标题字段**（只有 `id` / `agent` / `created_at` / `updated_at` / `history`）⇒ ⇒ 「让用户自己起个名」**无处可存**（早先那个标题输入框因此被撤掉了 —— 那个框按了「创建」什么也没创建）。
② **✅ 修一（客户端、纯本地、**零额外请求**）**：标题 = **用户自己说过的第一句话** ⇒ ⇒ 判据源：端脑的 `ConversationView` **带着完整 `history`**（`telencephalon/src/api/shadow.rs`）⇒ ⇒ 客户端手里**本来就有** ⇒ ⇒ 不用多发一个请求。⚠️ **叶区名不丢** —— 它**降为副标签**（`agent · 时间`）⇒ ⇒ 标题让位了，信息还得在。⚠️ 空会话（用户还没说话）⇒ 退回「新会话」（既有 i18n key `conversationNewSession`，**不新增 arb key**）；⚠️ 超长 ⇒ 按**码点**截断（用 `runes` 而不是 `length` ⇒ 否则 emoji 这类星平面字符会被切出**半个代理对** ⇒ 渲染成豆腐块）。
③ **⚠️ 病二（更隐蔽）：切会话时 `conversation.history.map(_messageFromTurn)`** ⇒ ⇒ 端脑把会话的**人设**存成**第一条**轮次（`role=agent` + `[system] ` 前缀）⇒ ⇒ 原样画成气泡 ⇒ ⇒ **用户看到自己的配置原文被当成大脑发言顶在最上面**。⚠️ **这条病是多会话功能自己暴露的**：以前切不了会话 ⇒ 那条轮次**从来没被打开过** ⇒ ⇒ 一旦能切了，它就露出来了。
④ **✅ 修二（认端脑那两个机器前缀）**：判据源 = `telencephalon/src/api/shadow/conversations.rs` 的 `SYSTEM_TURN_PREFIX = "[system] "` 与 `telencephalon/src/api/shadow.rs` 的 `TOOL_RESULT_TURN_PREFIX = "[tool_result] "` ⇒ ⇒ **人设那条整条不画**（它是**配置**，不是对话）；**工具结果那条剥掉前缀再画**（用户该看见「工具跑过了」，不该看见协议内部标记）。⚠️ **口径与服务端一致**：端脑喂模型时 `history_of()` 也**只跳人设**，工具结果**留在**历史里（模型要读）⇒ ⇒ 客户端别自作主张多跳。
⑤ **✅ 证据 + 反向验证**：新增 **7 条**（列表**真渲染** 4 条 + 契约/provider 3 条）⇒ ⇒ 全量 `flutter test` **468 passed / 0 failed**（我这一片新增 7 条）；`flutter analyze` **76 issues（基线持平）**，我这批文件**零 issue**；⚠️ **反向验证**（退回缺陷形状 ⇒ 恰好该红的红）：标题退回叶区名 ⇒ **恰好 5 红**；不跳人设 ⇒ **恰好 1 红**；不剥前缀 ⇒ **恰好 1 红** ⇒ ⇒ 断言钉在真东西上、不是恒绿。⚠️ 顺带**订正**一条既有测试：契约里那条「标题取叶区名」**编码的正是那个缺陷** ⇒ 改成「标题取用户第一句话」（同族的「修好之后既有测试变红 ⇒ 先查它绿的原因」）。
⑥ **⚠️ 还欠的**：**真机上的多会话那一段仍未验**（设备在别的会话手上 ⇒ 本轮只有 Dart 侧证据：真 client + 真 HTTP 传输层 + 逐字照抄服务端 serde 形状的 JSON）；「**让用户自己给会话起名**」仍然无处可存（要动端脑模型 ⇒ 那是另一个决定）；**桌面端没有会话列表 UI**（`shadow-desktop/src/lib/telencephalonClient.ts` 有 `listConversations` / `getConversation`，**没有人调**）⇒ ⇒ 这条规则目前**只有移动端落地**。
**Updated:** 2026-11-01 (㋞ **「用户喊停」的效力到**进程结束**为止 —— 而「它又自己起来了」这个现象有**三个**候选，判据要用**守卫自己的日志行**，别用界面** —— 承 ㋟ 条（「用户喊停必须赢」）与 ㋝ 条（多会话），本条记**边界**与**读数判据**。)
① **✅ 先把边界钉死（读数，不是推测）**：`_stoppedByUser` 在整仓**只有 6 处**（声明 + 3 处守卫 + `stop()` 置 true + `start()` 置 false）⇒ ⇒ **没有任何持久化** ⇒ ⇒ **「用户喊停」的效力到进程结束为止** ⇒ ⇒ App 一重启，标记归零 ⇒ ⇒ 大脑按 `main.dart:57` 的 `ensureStarted()` 自动起来 ⇒ ⇒ **那是 App 的启动契约，不是「偷偷拉回来」** ⇒ ⇒ 把它当缺陷去修之前，先分清是「进程内」还是「跨进程」。
② **✅ 守卫现在在**漏斗**上（这是它能一次盖住所有入口的原因）**：`_startWithRetry` **顶部**（循环里每次尝试都查）⇒ ⇒ 所有入口都汇进它：`main.dart:57`（启动时）、`initialize()`、就绪门 `waitUntilReady()`、用户的 `start()` ⇒ ⇒ **一处实现 ⇒ 一套语义** ⇒ ⇒ 以前它只挂在就绪门上 ⇒ ⇒ 自动启动那条路不守 ⇒ ⇒ 两个入口两套语义 ⇒ ⇒ 那就是㋟ 条修的那笔（`cccd646`）。
③ **⚠️⚠️ 「大脑停不掉、约 20 秒后自己回来」⇒ 三个候选，一次测量可分**（2026-11-01 另一条会话在 odin 上实测：16:42:47 stopped ⇒ 16:43:07 started，**19.5 秒**，pid 全程未换）：
   - **(a) 缺守卫** —— 那次测的 APK 是 `8465c91`，而补守卫的 `cccd646` **不在它里面**（`git merge-base --is-ancestor` 核过）⇒ ⇒ 那个形态确实存在（已修）；
   - **(b) 误触「启动大脑」** ⇒ ⚠️ `encephalon_mobile_page.dart:502` 的按钮调的是 `notifier.start()` ⇒ 而 `start()` 的第一件事就是 **`_stoppedByUser = false`**（**清掉**标记）⇒ ⇒ **那个按钮一被点，大脑回来就是合法的** ⇒ ⇒ 而真机驱动的坑正好是「坐标被底栏遮住时照样 tap ⇒ 打到别的控件上」⇒ ⇒ 一次走偏的点击就够解释那 19.5 秒；
   - **(c) 进程重启** ⇒ ⇒ 标记是**内存态** ⇒ ⇒ 新进程 ⇒ 标记归零 ⇒ ⇒ 大脑自动起来是**设计如此**。
   ⇒ ⇒ **判据用守卫自己的日志行**（机器可判，不用看界面）：**「用户主动停过大脑 —— 放弃启动」** ⇒ 守卫在起作用 ⇒ ⇒ 是 (b)/(c)；**「Encephalon started on port …」** ⇒ ⇒ 守卫没挡住 ⇒ ⇒ 才需要继续查。
   ⇒ ⇒ 另记两条读数习惯：**App pid** 与**脑的 pid** 分开记（进程换了 ⇒ (c) 直接成立）；**原生侧不可能是拉它回来的** —— `libencephalon.so` 只能由 Dart 经 MethodChannel 的 `start` 启动，Kotlin 侧**没有**自动重启（`PrefrontalRuntimeService` 的 `START_STICKY` 是**前额叶**那套，不是大脑）⇒ ⇒ 拉它回来的**只能**在 Dart 侧。
④ **⚠️ 还欠的**：② 的守卫有**单测**（`encephalon_mobile_provider_test.dart`），但**真机上「停 ⇒ 停住」这一段还没有端到端证据**（设备在别的会话手上）⇒ ⇒ 真机那次量的到底是 (a)/(b)/(c) 哪一个，要等那次测量回来才写得进账 —— **没量之前不许写「已修好」**。
⑤ **⚠️⚠️ 就地订正（2026-11-01 17:40，同日另一条会话的提交 `ba462ed` 把本条 ① 的边界**改了**）**：那条提交（`fix(mobile): 「用户喊停」是持久偏好 ⇒ 跨 isolate 也要赢`）把标记**落盘**（`AppConfigService.brainStoppedByUser`）⇒ ⇒ ⇒ **本条 ① 说的「效力到进程结束为止」已过期** ⇒ ⇒ 现在它**跨进程 / 跨 isolate**都成立 ⇒ ⇒ ⚠️ 而这**不是**把旧读数当新事实，是**语义变更**：用户停过一次 ⇒ ⇒ **之后每次启动 App 都不再自动起脑** ⇒ ⇒ 产品语义要明确（这是好事还是坏事，是**另一个决定**）。⇒ ⇒ ⚠️ **代价（已实测）**：落盘位置是**共享**的 ⇒ ⇒ 一个测试里 `stop()` 写的标记**被后面的测试读到** ⇒ ⇒ 「自动启动」类测试的大脑**起不来** ⇒ ⇒ 10 秒超时 ⇒ ⇒ ⇒ **master 在那笔提交上是红的**（`encephalon_mobile_provider_test.dart` 5 条 + `encephalon_mobile_page_test.dart` 4 条 ⇒ 形状是「条件在 10s 内没成立」，**不是**断言不匹配）⇒ ⇒ ⇒ 便宜修法：测试里给 `AppConfigService` 一个**隔离的临时路径**，或每个用例前后**清掉**那份落盘（尤其那条「stop() 会把『用户喊停』落盘」—— 它自己就把标记写进了共享位置）⇒ ⇒ ⇒ **账本里的话也会过期 ⇒ 过期的要就地订正，别让下一轮读到假读数**。
**Updated:** 2026-11-01 (㋅ **「客户端读面的凭据集合必须与门形一致」—— 移动端这一侧读面**一把都不递** ⇒ ⇒ 外部端脑形态下读面必然 401；顺带把「影子锁**无处可配**」这个入口补上** —— 父仓 `shadow/AGENTS.md` ㋡ 条记**整片**，本条记**移动端这一侧**的形状与坑。)
① **⚠️ 病（读面递不全）**：`TelencephalonClient._headers()`（`lib/services/telencephalon/telencephalon_client.dart`）**只在 `admin: true` 时才带 `X-Admin-Token`** ⇒ ⇒ 读面（`_get` / `_getJson` / `_post`）**只递影子锁** ⇒ ⇒ 而门形是**读门 = 影子锁 ∪ admin token**（判据源 `telencephalon/src/api/door_policy.txt` ⇒ 实现 `security/api_key.rs::verify_read_credential`）⇒ ⇒ **少递一把** ⇒ ⇒ 那台端脑只认另一把时 ⇒ **401** ⇒ ⇒ 而界面把它画成「没有 / 连不上」⇒ ⇒ **失败长得像成功**。⚠️ 而在**外部端脑**形态下影子锁**又是空的**（`releaseAgentSurface()` 主动 `_client.setApiKey(null)`）⇒ ⇒ 读面**一把都不递** ⇒ ⇒ **必然 401**。
② **⚠️ 病（同一条规则的**第二个**落点）**：`POST /a2a` 也是**读门**（`telencephalon/src/api/shadow_auth.rs` ⇒ `require_shadow_key` ⇒ 同一个 `verify_read_credential`）⇒ ⇒ 而 A2UI 那条 SSE 路（`lib/services/genui/shadow_key_sse_transport.dart`）**只带 `X-Shadow-Key`** ⇒ ⇒ 它**不走** `_headers()` ⇒ ⇒ 改 client **修不到它** ⇒ ⇒ 「列表读得到、A2UI 连不上」的同族矛盾。
③ **⚠️ 病（入口缺口）**：影子锁**无处可配** —— `AppConfigService` 只有 `telencephalonBaseUrl` + `telencephalonAdminToken`（**没有影子锁字段**）⇒ `TelencephalonNotifier` 构造时**不应用**它 ⇒ `setConfiguredEndpoint` **没有这一项** ⇒ 设置页**没有输入框** ⇒ ⇒ 「配了不能生效」的同一族（setter 有、持久化位有 ⇒ 只差一个输入框 ⇒ ⇒ 补入口比补 setter 更靠近用户可感知的失败）。
④ **✅ 修（一条规则、四处落地）**：**客户端递的凭据集合必须与门形一致** ⇒ 门认哪几把，客户端就递哪几把 ⇒ ⇒ ① `_headers()` 递**手里有的全部钥匙**（拿不到就**不带那个头**，绝不塞空串：空串与空串 `ct_eq` 相等 ⇒ 等于把门骗开）；② `AppConfigService` 加 `telencephalonShadowKey`（落盘同名字段）+ `setTelencephalonShadowKey`；③ `TelencephalonNotifier` **三处**都应用它（构造时 / 内嵌大脑放手时放回**外部那把** / 改配置时）；④ 设置页「高级」区加**第三个输入框**（`settingsBackendShadowKeyHint`）+ A2UI transport 也递 `X-Admin-Token`（新增 `adminTokenProvider`）。
⑤ **⚠️ 顺手拆掉的一颗暗雷**：`setBaseUrl` 以前转发 `setConfiguredEndpoint(url, null)` ⇒ 那个 `null` **顺手把 admin token 清了** ⇒ ⇒ 「改个地址，钥匙没了」⇒ ⇒ 读面 401 ⇒ ⇒ **失败长得像成功** ⇒ ⇒ 现在 `setBaseUrl` **只改地址**。
⑥ **⚠️ 一条必须先复核的边界（不然不敢递 admin token）**：端脑的 `current_actor`（`telencephalon/src/api/shadow.rs`）**只看 `Authorization: Bearer`** ⇒ ⇒ **不看** `X-Shadow-Key` / `X-Admin-Token` ⇒ ⇒ 读面多递 admin token **不会**改变「当前是谁」的判定 ⇒ ⇒ 账号级身份**不受影响**。
⑦ **✅ 证据 + 反向验证**：新增 **16 条**（`test/unit/telencephalon_read_credential_test.dart` 11 / `test/unit/shadow_key_sse_transport_test.dart` 2 / `test/widget/backend_shadow_key_entry_test.dart` 3）⇒ 全量 `flutter test` **445 ⇒ 461 passed / 0 failed**；`flutter analyze` 我这几个文件**零新增 issue**（client 文件里那 3 条 info 是**既有**的，不在本次 diff 里）⇒ ⇒ ⚠️ 反向验证**七处**，每一处都「**恰好该红的红**」：`_headers` 退回「admin 只在写面」⇒ **恰好 2 红**；A2UI 的 admin 头摘掉 ⇒ **恰好 1 红**；构造时不应用存储里的影子锁 ⇒ **恰好 1 红**；放手时不放回外部那把 ⇒ **恰好 1 红**；`setConfiguredEndpoint` 不应用 ⇒ **恰好 2 红**（unit + widget）；`setBaseUrl` 退回转发 ⇒ **恰好 1 红**；设置页入口整个撤掉 ⇒ **恰好 3 红**（2 条新 + 既有那条「卡片有几个输入框」）。
⑧ **⚠️ 还欠的**：**真机未验**（本轮全在单测/静态层 —— 「外部端脑 + 只认一把钥匙」这条形态**还没在真机上跑过**）；**桌面端那 4 处读面裸 fetch**（`TelencephalonStatusPage.tsx:49,68` / `telencephalonClient.ts` 的 `health()` / `ModelsPage.ts:252`）仍只递 admin ⇒ ⇒ 与列表/探针矛盾 ⇒ ⇒ **本轮未动**（那些文件被别的会话在飞）。
**Updated:** 2026-11-01 (㋄ **「用户喊停」必须赢 —— 移动端那条规则只挂了一半 ⇒ 用户点了「停止大脑」，大脑会自己回来** —— 父仓 `shadow/AGENTS.md` ㋟ 条记**整片**（含真机 401 失败态的证明），本条记**移动端这一侧**的形状与坑。)
① **⚠️ 病（这条规则只挂了一半）**：「用户主动停过大脑」这个标记（`_stoppedByUser`）**只有就绪门（`waitUntilReady`）在守** ⇒ ⇒ 而自动启动那条路（`ensureStarted` → `_startWithRetry`）**自己不守** ⇒ ⇒ **两个入口、两套语义** ⇒ ⇒ 用户刚停掉的大脑会被偷偷拉回来 ⇒ ⇒ 界面只写「已停止」，**没人会发现** ⇒ ⇒ 「用户明确说的话」被系统悄悄推翻。
② **⚠️⚠️ 同族的一条：启动**途中**用户喊停** —— native 那次 boot 可能**已经在跑**了（冷启动要十几秒：抽 Flutter 资源 + 加载 150MB 的 `.so` + boot 端脑面）⇒ ⇒ 这时「停」必须赢 ⇒ ⇒ **刚起来的脑必须被关掉** ⇒ ⇒ 否则界面说「已停止」而大脑其实在跑 ⇒ ⇒ **「失败长得像成功」**。
③ **✅ 修（两处守卫，一条规则）**：`encephalon_mobile_provider.dart` —— ① `_startWithRetry` **顶部**（「用户停过 ⇒ 这一轮别开始」⇒ **自动入口与重试链都归它管**）；② native `start` **返回之后**（「启动途中喊停 ⇒ 关掉刚起来的脑」+ 复原端脑面 + 状态回 stopped）。
④ **⚠️ 一条刻意的取舍（反向验证逼出来的）**：第一版还在 `ensureStarted` 入口与退避前各加了一道守卫 ⇒ ⇒ **反向验证时发现那两道观测不到**（重试链顶部已经拦住了 ⇒ 拆掉它们，测试照样全绿）⇒ ⇒ 留着就是两条**恒绿的分支** ⇒ ⇒ **删掉** ⇒ ⇒ 「一条规则、一处实现」。⚠️ **教训**：守卫放在哪里，得靠「拆掉它 ⇒ 哪几条红」来定，**不是**靠「多写几道更保险」。
⑤ **⚠️ 一条被改掉的既有测试**：原来那条「stop 之后可以再拉起来」走的是 `ensureStarted`（**自动入口**）⇒ ⇒ 它**编码的正是那个不一致**（同一个文件里，另一条测试却断言「用户停掉之后门不会偷偷拉回来」）⇒ ⇒ 改成走 `start()`（= 用户点「启动大脑」）⇒ ⇒ **恢复入口仍然是用户的**。
⑥ **✅ 证据 + 反向验证**：provider 单测 **14 ⇒ 18 passed**（新增 4 条）；全量 **441 ⇒ 445 passed / 0 failed**；`flutter analyze`（两个文件）**零 issue**；⚠️ 反向验证：拆掉「重试链顶部」⇒ **恰好 2 红**（自动入口 + 重试链那两条）、拆掉「启动途中喊停」⇒ **恰好 1 红**，其余纹丝不动 ⇒ ⇒ 断言钉在真东西上、不是恒绿。
⑦ **⚠️ 真机那一截仍欠**：设备上那份 `.so` 是**陈旧**的（`nativeStart` 一直回 **-1**；那个 `-1` 的真凶**已由端脑仓定位并修好、但还没入库** ⇒ 设备要重编 `.so` + 重打 APK）⇒ ⇒ ⇒ **「停脑即停」的真机复验还欠着**；⚠️ 本轮真机已验成的是**失败态**：端脑回 401 时 App 如实显示「❌ 错误：HTTP 401 Unauthorized」（红像素 **0 → 3857**），脚本 `shadow/scripts/prove-a2ui-failure-on-device.ps1` **6 条机器可判全过**。
⑧ **⚠️ 外科式暂存**：provider 那个文件混着别的会话在飞改动（TTS 端口钩子 + 格式化）⇒ ⇒ **只把自己的两处守卫写进索引** ⇒ ⇒ 工作树里对方的改动原封不动（`git diff --stat` 仍是 19 增 13 删）。
**Updated:** 2026-11-01 (㋝ **移动端「多会话」真的能用了 —— 而本片先修掉的，是**它自己造的病**：会话列表「读不到」被画成「暂无会话」⇒ 失败长得像成功；顺带把「整个 client 都 mock 掉」这个测法，换成「真 client + 真传输层 + 逐字照抄服务端 serde 形状的 JSON」** —— 本条记**移动端这一侧**；父仓 `shadow/AGENTS.md` 此刻**被别人改着** ⇒ 按纪律**不碰** ⇒ 等它干净再补那一半。
① **⚠️ 病（先修它，因为它让整条功能在真机上不可信）**：会话列表页 `ConversationsState.error` **存了却从不显示** ⇒ `body` 只分「加载中 / 空 / 列表」⇒ ⇒ **读失败落进「空」那一支** ⇒ ⇒ 界面写「暂无会话」⇒ ⇒ **失败长得像成功**。⚠️ 而端脑面是 **shadow ∪ admin 的读门** ⇒ 「没带钥匙」「端脑没起来」全都走这条路 ⇒ ⇒ 不是假想。⇒ 同族的坑：A2UI 那面「空 surface / 纯文本 / 失败」曾经也被并成两种（`a2ui_answer_state.dart`）—— **同一个病，两处**。
② **✅ 修**：`conversation_screen.dart` 的 `body` 改成**四档**（加载 / **失败** / 真·空 / 列表）；失败档说**真因**（端脑回的状态码 + 正文）并给一个「刷新」重试按钮 ⇒ ⇒ **不新增任何 i18n key**（复用 `errorGeneric(detail)` + `commonRefresh`）⇒ ⇒ 也不去碰那两个 arb 文件（此刻别的会话可能正在改它们）。
③ **⚠️⚠️ 顺带逮到一件更有意思的事：既有测试为什么是绿的**：`test/widget/conversation_screen_test.dart` 里那两条（「has refresh button」「shows empty state when no conversations」）**没有覆盖 client** ⇒ 真 client 去打 `127.0.0.1:60080` ⇒ 本机没人监听 ⇒ **连接被拒** ⇒ 旧 UI 把失败画成空 ⇒ ⇒ **它以为在测「空列表」，其实测的是「失败」** ⇒ ⇒ 修好之后这两条当场变红 ⇒ ⇒ **红的不是我的修复，是它们钉着的缺陷** ⇒ ⇒ 已改成显式给一份响应（`MockClient` 回 `[]` / 回 401），并补一条「读不到 ⇒ 不是空态」。
④ **✅ 测法升级（本片最要紧的一条纪律）**：上一轮那份多会话测试**整个 mock 掉了 `TelencephalonClient`** ⇒ ⇒ 测的是「**我们以为服务端长什么样**」⇒ ⇒ **端点不存在 / JSON 形状对不上 / 钥匙没带 ⇒ 全都测不出来** ⇒ ⇒ 失败长得像成功。新 `test/widget/mobile_conversation_contract_test.dart`（**10 条**）改成：**真 client** + 只替换**传输层**（`package:http` 的 `MockClient`）+ **逐字照抄 Rust 那边的 serde 形状**（`ConversationView` / `ConversationTurn`）：`role` 是**小写** `user`/`agent`（不是 `assistant`）、时间是 chrono 的 RFC3339 ⇒ **可能带 9 位纳秒** ⇒ ⇒ 请求路径、请求头（`X-Shadow-Key`）、JSON 解析、错误映射**全是生产代码在跑**。⇒ ⇒ 这份文件把多会话的**三条路**都走了一遍：列表 / **切会话**（GET 那条会话 ⇒ 历史装进来 ⇒ 下一条消息**续在它上面**、不新建）/ **新开会话**（POST 建会话 + 人设随会话带过去）/ **路由级**（带 `sessionId` 导航 ⇒ 真 client 真的去拉那条会话）。
⑤ **⚠️ 一条差点踩空的（先验了才对）**：Dart 的 `DateTime.parse` 吃得下 **9 位**小数吗？—— 实测**吃得下**（截到微秒，不抛）⇒ ⇒ **不是病**（没验就改 = 改了个不存在的问题）。⚠️ 桌面端是 JS 的 `new Date()` ⇒ 本来就几位都行 ⇒ ⇒ 两端在「时间精度」上**本来就不对称**（JS 截毫秒 / Dart 截微秒）⇒ 记下来。
⑥ **✅ 证据 + 反向验证**：新文件 **10 条** + 改写后 `conversation_screen_test.dart` **7 条**；全量 **441 passed / 0 failed**（基线 430 + 新 11）；analyze **76 issues（基线持平）**；⚠️ **两组反向验证**：① 把失败档那一支退回缺陷形状 ⇒ ⇒ **恰好 2 条红**（失败态那两条：401 看不见 / 重试按钮不存在），其余 **5 条仍绿**；② 把路由退回「**不读 `state.extra`**」⇒ ⇒ **恰好 1 条红**（路由级那条：`sessionId` 是 null ⇒ 真 client 从没去拉那条会话），其余 **9 条仍绿** ⇒ ⇒ 断言钉在「真的说真话 / 真的切过去了」上、不是恒绿。
⑦ **⚠️ 还欠的**：**真机未验**（小米在 A2UI 那条线手上、三星在编 APK ⇒ 本片**没碰任何设备**）；**端脑没有删会话端点** ⇒ 移动端列表**无删除动作**（桌面端那个垃圾桶也只删本地条目）；**端脑 `Conversation` 没有标题字段** ⇒ 列表标题取叶区名（`agent`）⇒ 「给会话起名」得先动端脑模型；**海马体租户那半**仍属杏仁核那条线；⚠️ 移动端会话**持久化**正被另一条线改（`mobile = […, "hippocampus"]`）⇒ ⇒ 「手机上的会话活不过重启」在**已入库**状态里仍成立，但那条线正在改它 —— **别把那条线的读数当现状**。
**Updated:** 2026-11-01 (㋜ **「App 死在第一次 build」—— 一条**同步**日志桥在 build 期改了 provider ⇒ 整个 App 打断；而 Riverpod 那句错误消息是「假面」** —— 父仓 `shadow/AGENTS.md` 记**整片**，本条记**移动端这一侧**的形状与坑。
① **⚠️ 病（真机读数，不是推测）**：同伴报「设备上那份 App 启动会崩」⇒ 真机复现：**App 死在第一次 build**。栈（logcat 原文）：`#24 ShadowApp.build` → `#22 appRouter`（顶层 `final`，**在 build 里被惰性构造**）→ `#18 RouteConfiguration._onRoutingTableChanged` → `#17 go_router log()` → `#15 Logger._publish` → `#7 wireDartLoggingIntoLogPanel` → `#5 LogService.addLog` → `#0` Riverpod 抛 **"Tried to modify a provider while the widget tree was building."**
② **⚠️ 根因**：`package:logging` 的 `Logger.root.onRecord` 是 **`broadcast(sync: true)`** ⇒ 记录一产生就**当场**回调；而 go_router 在 `new GoRouter` 时打日志 ⇒ ⇒ 回调落在 **build 期** ⇒ 此时改 `logServiceProvider` 的 state ⇒ ⇒ **打断整个 App**。⚠️ 关键机制（`riverpod-2.6.1`）：`StateNotifierProviderElement.create()` 在**创建时**就 `addListener(setState, fireImmediately: true)` ⇒ **只要 provider 被 read 过**，之后任何写入都会走 `_notifyListeners` ⇒ ⇒ **不需要任何 watcher** 就会触发 build 期检查。
③ **⚠️⚠️ 一条「假面」（本条最该记）**：Riverpod 那句 **"Tried to modify a provider while the widget tree was building."** 是把 `markNeedsBuild()` 抛出的**任何**异常都改写出来的**同一句**（连「元素已 dispose」「widget tree was locked」也是这句）⇒ ⇒ **只看消息会判错方向，必须读栈**（同族于「HTTP 状态码 ≠ 路由不存在」）。
④ **✅ 修（两笔：`a975f47` + `759d752`）**：新 `lib/utils/build_phase_guard.dart` 的 `runOutsideBuild()` ⇒ **一律用微任务（`scheduleMicrotask`）推迟**，**不猜**当前是不是 build 期。⚠️ **第一版判据是错的**：用 `schedulerPhase == persistentCallbacks` 判 build 期 ⇒ **真机复验仍炸**（栈里 `#8 runOutsideBuild (build_phase_guard.dart:34)` = **同步那一行** ⇒ 判据放行了那次写入）⇒ **因为 App 死在 warm-up 那次构建上，那一刻的 phase 并不是 `persistentCallbacks`** ⇒ ⇒ Flutter 真正禁止的是「在 `BuildOwner.buildScope` 期间改 provider」（`owner._debugStateLocked`）⇒ 而 `buildScope` 是**同步**的 ⇒ ⇒ **微任务**是唯一不靠猜的推迟方式。
⑤ **✅ 证据 + 双向反向验证**：新 `test/widget/build_phase_guard_test.dart` **3 条**；⚠️ **撤掉防护 ⇒ 恰好 3 条全红**（第一版只有 2 条红 —— 那时第 3 条是**恒绿**）；改成「总是推迟」⇒ 恰好第 3 条红 ⇒ ⇒ 两条断言合起来挡住两个**相反方向**的回归；全量 **426 passed / 0 failed**、analyze **76 issues（基线持平）**、我这批文件**零 issue**；**真机**：干净树 @ `759d752` 编的 APK（sha256 `3963E3F6…`，内含 `libencephalon.so` = `4BE92B94…`，装机后 `adb shell sha256sum` **逐字节对得上**）⇒ 装到小米 2106118C ⇒ 同一条路径 ⇒ **走过 splash**（`[ShadowApp] 租户迁移` 那行 = `runApp` 已建树 ⇒ `routerConfig: appRouter` 已构造）⇒ **零崩溃**；⚠️ 对照：旧构建（`a975f47`，APK `1B42DEB9…`）在**同一个触发点**炸 ⇒ ⇒ **病自己指出病灶**。
⑥ **⚠️ 顺带落地的还有**：移动端日志面板那条线（此前**永远空白**：logcat 路被 MIUI 封锁 ⇒ **删 `LogcatReader.kt`**；Prefrontal SSE 路首帧只读一次端口 ⇒ 改 `listenManual` 跟随；端脑 `/api/telencephalon/logs` 路读写两端都死 ⇒ 换成**进程内桥** `AppLog` + EventChannel 回放）⇒ 面板条目显示**真实 tag**、`connectMnn`/`connectPrefrontal` **幂等**（设置页折叠区每次展开都重建面板 initState ⇒ 不幂等则回放被重复塞入）。
⑦ **⚠️ 一条可复用的排除法**：`StateNotifierProvider` 的 element **创建时**就订阅 notifier ⇒ ⇒ 「这个 provider 有没有 watcher」**不是**触发条件 ⇒ ⇒ 排查 build 期写入时**不要**用「没人用它」来排除嫌疑。
**Updated:** 2026-11-01 (㋃ **「这一轮消费完了」这个信号，被**我自己上一片**拆成了两义 ⇒ 移动端那条偶发红的根因终于钉住 —— 顺带逮到「dispose 之后的迟到失败会炸」的服务缺陷** —— 父仓 `shadow/AGENTS.md` ㋕ 条 ⑬ 记**整片**，本条记**移动端这一侧**的形状与坑。
① **⚠️ 病（一直没人认领的那条红）**：移动端全量测试**偶发一条红**，而且**轮换着**落在 `a2ui_locale_test` / `a2ui_shadow_key_test` 头上（单跑绿、全量不稳定复现）⇒ ⇒ 此前只被记成「与本轮改动零交集、归属 A2UI 那条线」⇒ ⇒ **根因从未被钉住**。
② **⚠️ 真根因（是我自己上一片埋的）**：`e8b6a0f` 让 `sendMessage` 在**发请求之前**把上一轮的 surface 清掉（`_surfaceIds.clear()` + 广播一个**空列表**）⇒ ⇒ `surfaceIdsStream` 多了一种事件：**空列表** ⇒ 而那两条测试拿「**列表变了**」当「响应已被消费完」的信号 ⇒ ⇒ **代理信号变了两义**（空列表 =「这一轮开始了，上一轮清干净了」／非空 =「端脑这次真的画了界面」）⇒ ⇒ 第二轮**提前 dispose** ⇒ transport 的 `http.Client` 当场关掉 ⇒ ⇒ **在飞的响应流报错** ⇒ 变成测试区里的**未处理异常** ⇒ ⇒ 偶发红。⚠️ 与㊻ 条那个老坑**同族**（「在客户端读完 SSE 之前就 dispose ⇒ 多文件并行时偶发失败」）⇒ 当时靠「**等 surface 出现**」绕过去 ⇒ 而「清空上一轮」这个新事件把那条绕法**又拆了**。
③ **⚠️⚠️ 顺带逮到服务的真缺陷（真机上像崩溃）**：`dispose()` 会关掉 `http.Client` ⇒ **在飞的请求当场断** ⇒ 那次失败**在 dispose 之后**才回来 ⇒ ⇒ 它要往**已经关掉**的流里写 ⇒ ⇒ 「**Bad state: Cannot add new events after calling close**」⇒ ⇒ **未处理异常** ⇒ ⇒ 真机上就是「App 崩了」—— 而它崩在一条**已经在收尾**的链路上（用户发完消息后**立刻离开** A2UI 面板）。⚠️ 而四个广播流里**只有 `_reportFailure` 一处**带了 `isClosed` 判断 ⇒ ⇒ **其余三个（surface 列表 / 原话 / 连接状态）同样会炸**。
④ **✅ 修（`ba564e0`）**：① `GenUIAgentService._emit` —— 把「**已关了就当作没这回事**」收成**一条规则、一处实现**，四个广播流统一走它；② 两条同族测试的「消费完了」信号改成「**非空**更新」（空列表只是「这一轮开始了」）。
⑤ **✅ 证据 + 反向验证**：新 `test/widget/a2ui_surface_reset_test.dart` **2 条**（服务端把 SSE **分两半发、中间停 400ms** ⇒ 「提前 dispose」从**竞态**变成**确定** ⇒ 断言钉得住）；⚠️ **反向验证**：退回旧信号 ⇒ **恰好**第 1 条红（「第二轮响应还没发完就 dispose 了」）；去掉关闭守卫 ⇒ **恰好**第 2 条红（报错正是「Cannot add new events after calling close」）⇒ 恢复 ⇒ 全绿；A2UI 组 **15 passed**；全量 **423 passed**（⚠️ 那 3 条红在 `build_phase_guard_test.dart` —— **并行会话在飞的新测试**，不属本线）；analyze **76 issues（基线持平）**。
⑥ **⚠️ 一条可复用的纪律**：**代理信号在「事件集合变大」时会静默变两义** ⇒ ⇒ 「surface 列表变了」原本唯一地表示「端脑画了界面」；加进「空列表」之后它**同时**表示「这一轮开始了」⇒ ⇒ 与「判据要覆盖会增长的集合 ⇒ 别写白名单，反过来写」**同族**：别拿「列表变了」代理「消费完了」，要拿「**非空**更新」。
⑦ **⚠️ 还欠的**：**真机上的「失败」那一档仍未验**（401 / 连不上**难以在真机上触发**）⇒ ⇒ 但**触发它的办法已经找到了**：**停掉内嵌大脑** ⇒ `agentPort` 变 null ⇒ A2UI 地址**退回外部端脑**（设备上没配 ⇒ 默认 `http://127.0.0.1:60080`）⇒ 外部端脑用宿主侧的「有门的端脑」桩（`scripts/a2ui-door-stub.mjs`，**已实测**：无钥匙/错钥匙 ⇒ **401 空体**、对钥匙 ⇒ **200 + SSE**，与 `telencephalon/src/api/shadow_auth.rs` 的 `require_shadow_key` 逐字一致）⇒ ⇒ 真机脚本 `scripts/prove-a2ui-failure-on-device.ps1` **已写好但还没在真机上跑过**（设备被并行会话占用 ⇒ 坐标是**推算**的 ⇒ 第一次跑要先校准）⇒ ⇒ **这一格还欠着，但债已经能还了**；**移动端没有「外部端脑 shadow key」设置入口**（既有缺口 —— 正是它让「外部端脑配了钥匙 ⇒ App 401」成为可能）。
**Updated:** 2026-11-01 (㋂ **「端脑的原话在手机上彻底消失」—— 手机这一侧把三态拆开、并让失败说真实原因** —— 父仓 `shadow/AGENTS.md` ㋕ 条记**整片**，桌面端那一侧见 `shadow-desktop/AGENTS.md` 文末 STATE STATUS 段，本条记**移动端这一侧**的形状与坑。
① **⚠️ 病**：`gen_ui_agent_service.dart` 的 `textResponseStream` 只 `_logger.info` ⇒ ⇒ **端脑的原话只进了日志** ⇒ 用户在手机上**一个字都看不到**；而 `errorStream` 把原因存进 `_lastError` ⇒ **存了但从不显示** ⇒ ⇒ 401 / 网络错在界面上显示成**「未连接到端脑」**（`agent2ui_view.dart` 的 `status == error` 分支走的是 `agent2uiNoConnection`）⇒ ⇒ **失败长得像「没连上」**。
② **✅ 修（两条广播流）**：service 新增 `textReplyStream`（端脑的原话）/ `errorReasonStream`（失败的原因），`sendMessage` 开头把上一轮的结果**清掉**（否则上一轮的话留在界面上 ⇒ 以为这一轮又说了那句）⇒ provider 暴露 `a2uiTextReplyProvider` / `a2uiErrorReasonProvider` ⇒ **新文件** `widgets/chat/agent2ui_answer_state.dart` 住判定 ⇒ 视图空态整块委托给它。
③ **⚠️ 广播流不重放** ⇒ 视图兜底读 `service.lastTextReply` / `service.lastError`（回复先到、provider 后订阅时会漏掉那一句）⇒ ⇒ **service 持有权威值 + 流负责通知**。
④ **⚠️ 判定顺序**：**失败优先于原话**（一次请求可能先吐半句话再失败 ⇒ 那时显示「失败 + 原因」比显示半句话诚实）⇒ 且 `status == error` 却**没拿到原因**时也不许说「还没给出界面」（那把失败说成「没内容」）。
⑤ **⚠️ 没动 arb**：桌面 i18n 与移动 arb 都有并行会话在飞改动 ⇒ **一行都不动** ⇒ 失败态复用**已有**的 `l10n.errorGeneric(detail)`，「没给出界面」沿用**已有**的 `agent2uiNoSurface`；⚠️ 顺带把视图里**硬编码的英文** `'Connection Error'` 换成**已有**的 `l10n.connectionError`。
⑥ **✅ 证据**：新增 `test/widget/a2ui_answer_states_test.dart`（**6 条**：四档 widget 判定 + **起真的本地 HTTP 服务**回放端脑**逐字形状**的纯文本 / 失败事件 ⇒ 断言原话与原因**真的**进了界面能拿到的流）⇒ 全量 **401 ⇒ 407 passed / 0 failed**；`flutter analyze --no-pub` **76 issues（基线持平）**，我改的文件**零 issue**。⚠️ **反向验证**：掐断「原话进流」⇒ **恰好 1 条红**（等待超时 10 秒）；掐断「显示失败原因」⇒ **恰好 1 条红**；其余 5 条纹丝不动。
⑦ **⚠️ 外科式暂存**：`agent2ui_view.dart` 与本文件此刻**混着别的会话的在飞改动**（响应式布局）⇒ 只把自己的那部分写进索引 ⇒ **没替别人提交**。
⑧ **⚠️ 真机那一截还欠**：设备那条会话从 `clean\` 树构建 ⇒ 本片的 Dart 改动**不会**进那个 APK ⇒ **要看到「端脑的原话」上屏必须重打正牌 APK + 安装**。
⑨ **⚠️ 还欠的**：**移动端没有「外部端脑 shadow key」设置入口**；**「空 surface」在手机上没有结构判定**（手机靠 `genui` 目录自己画 ⇒ 客户端**看不到**组件树 ⇒ 只能靠端脑自己的文字分辨）；**协议值仍是英文**。
⑩ **⚠️⚠️ 补记（同日）：「失败说真话」只兑现了一半** —— `errorStream` **只**报 A2A 的**任务状态**失败（`a2ui_agent_connector.dart:164-173`）⇒ ⇒ **HTTP 层**的失败（401 / 404 / 连接被拒）**不会**进那条流 ⇒ ⇒ 唯一的出口是 `sendMessage` 的 `.catchError` ⇒ ⇒ 而它**只打一行 warning** ⇒ ⇒ 界面停在 `connecting` ⇒ ⇒ **失败长得像「还在连」**（**红灯先行**：两条 service 级测试在修复前**都超时** —— 不是推测，是读数）⇒ ✅ **修**：`GenUIAgentService._reportFailure()`（**任何来源**的失败 ⇒ 真实原因 + 状态置 `error`）+ `_describeFailure()`（`A2AHttpException` ⇒ **`HTTP 401`**；⚠️ **状态码是协议值 ⇒ 不翻译**，承 §6.7.6；`A2ANetworkException` ⇒ 网络错误原文）⇒ ⚠️ 异常类型**上游不导出**（`lib/genui_a2ui.dart` 只导出 connector 与 content generator）⇒ 按类型读状态码要走**实现级导入**（同 `shadow_key_sse_transport.dart` 的做法）⇒ 该测试文件 **6 ⇒ 8 passed**；⚠️ **反向验证**：退回「只打日志」⇒ **恰好那 2 条红**、其余 6 条不动。
⑪ **⚠️⚠️ 真机逮到的：端脑回**纯文本**时面板永远转圈 —— 它的原话上不了屏** —— 父仓 `shadow/AGENTS.md` ㋕ 条 ⑫ 记**整片**，本条记**移动端这一侧**的形状与坑。① **⚠️ 病（真机读数，不是推测）**：状态栏已是绿色的「已连接到 Shadow A2A 服务器」（⇒ 端脑**确实回话了**），可内容区**只有一个永远转圈的圈** ⇒ ⇒ 端脑那句纯文本**一个字都没显示**；② **⚠️ 根因**：`surfaceIdsProvider` 订阅的 `surfaceIdsStream` 是**广播流** ⇒ 只在**有 surface 增删**时才发事件 ⇒ 而端脑**回纯文本**（它不画界面，只是说话）时**一个 surface 都不会有** ⇒ ⇒ provider **永远停在 `loading`** ⇒ ⇒ 视图那条 `loading:` 分支只剩一个圈 ⇒ ⇒ 答案块**永远轮不到渲染**；③ **⚠️ 为什么会漏**：㋂ 条的 widget 测试只测了 `Agent2UIAnswerState` **那个零件** ⇒ **从没走过「provider → 视图」那条真路** ⇒ ⇒ **「零件对了」≠「这条路通了」**；④ ✅ **修（两处）**：`surfaceIdsProvider` **先给一次「现在的列表」**（还没画界面时就是空）⇒ 立刻进 `data` ⇒ 答案块渲染 ⇒ 原话上屏 ＋ `sendMessage` **把上一轮的 surface 一起清掉**（**一次请求 = 一次回答** ⇒ 否则原话又被上一轮的界面盖住 ⇒ 同一个病）；⑤ **✅ 证据**：新增两条**视图级**测试（**只覆盖 service、绝不覆盖 `surfaceIdsProvider`** ⇒ 覆盖掉它就等于把 bug 盖起来）⇒ 该文件 **8 ⇒ 10 passed**；⚠️ **反向验证**（两处修复退回修复前的形状）⇒ **恰好那 2 条红**、其余 8 条不动；**真机**：新脚本 `scripts/prove-a2ui-text-reply-on-device.ps1` ⇒ **8 条机器可判全过**（含**修复前 / 修复后**两张截图）；⑥ **⚠️ 三条只有真机才知道的坑**：**(a)** Flutter 语义树**默认不暴露给 `uiautomator`** ⇒ dump 是**全空**的树 ⇒ 判「屏幕上有没有那句话」**一定判不出** ⇒ 改判**像素**；**(b)** 输入框 **y=2050** 才能聚焦（2076 / 2136 点了输入法**不弹**）且**发送键位置是「键盘弹起之后」的**；**(c)** **设备是共享的** ⇒ 别的会话同时驱动 ⇒ 截图会拍到**别的页面** ⇒ 每步都要**重新起 App + 截图核对**；⑦ **⚠️ 还欠的**：**真机上的「失败」那一档仍未验**（401 / 连不上**难以在真机上触发** ⇒ 只有 widget / service 级证据）。
**Updated:** 2026-11-01 (㋁ **界面文案随用户的语言走 —— 手机这一侧把「用户现在用什么语言」报给端脑** —— 父仓 `shadow/AGENTS.md` ㋐ 条记**整片**与两端那一侧，端脑那一侧见 `telencephalon/AGENTS.md` ㉟ 条，桌面端那一侧见 `shadow-desktop/AGENTS.md` 文末 STATE STATUS 段，本条记**移动端这一侧**的形状与坑。① **⚠️ 问题**：端脑画的界面**说的却是英文**（`Tasks (1)` / `not probed`）⇒ 手机 UI 是中文、界面是英文 ⇒ **中英混排**。② **✅ 机制**：`ShadowKeySseTransport.sendStream` 里加 `Accept-Language` 头 ⇒ 端脑据此产出中文界面（真相源在服务端：`telencephalon/src/a2a/a2ui_i18n.rs`）⇒ **客户端只负责报出「我要哪种语言」**。③ **⚠️ 和那把钥匙同一个套路：请求时现读** —— 传的是**回调** `String? Function()? localeProvider`（不是值）⇒ 构造时取值 ⇒ 用户换语言后界面停在旧语言；⚠️ 端脑那一侧按 `q` 解析（`zh-CN` → 中文、`en` → 英文、**不认识的一律英文**）。④ **⚠️ 语言从哪来**：App 的语言 = **系统语言** —— `main.dart` 用 `AppLocalizations.supportedLocales`（en / zh）+ `basicLocaleListResolution` ⇒ **没有 App 内语言开关** ⇒ `PlatformDispatcher.instance.locale.languageCode` 就是真相；⚠️ 选它而不是 `WidgetsBinding.instance` 是为了**不依赖 binding 初始化**（provider 里随时可读、测试里也不会炸）。⑤ **✅ 证据**：新增 `test/widget/a2ui_locale_test.dart`（**起真的本地 HTTP 服务**、回放端脑**真实** SSE 字节 ⇒ 断言请求头里的 `accept-language`，且**两次请求分别是 en / zh** ⇒ 证明「请求时现读」；⚠️ **回放真实字节 + 用「surface 出现」当消费完成信号**才不踩「dispose 时还在飞的流」那个老坑）⇒ 全量 **390 passed / 0 failed**；`flutter analyze --no-pub` **76 issues（基线持平）**，我改的 4 个文件**零 issue**。⑥ **✅ 真机那一截已验（2026-11-01 晚，证据见 ㋧ 条）**：当时的读数是「设备 `ee6b4832` 上那份 APK 与内嵌端脑**都是旧的** ⇒ **手机上还看不到中文界面** ⇒ **真机未验**」⇒ ⇒ **那条已被推翻** —— `.so` 重编（中文字面量在二进制里）＋ APK 重打并装上之后 ⇒ ⇒ 屏幕上**就是中文**（`任务（1）`）⇒ ⇒ 前提补齐后这一格才可验。⑦ **⚠️ 还欠的**：**移动端没有「外部端脑 shadow key」的设置入口**（既有缺口）；**协议值仍是英文**（`HIGH` / `in_progress` ⇒ 那是 A2UI 目录里的枚举，翻了客户端就解析不出来）。

**Updated:** 2026-11-01 (㋀ **A2UI 在真机上第一次真的画出了界面 —— 顺带修掉一个「失败长得像成功」：手机上「从没被探活过」的叶区本来是一片绿灯** —— 父仓 `shadow/AGENTS.md` ㋊ 条记**整条真机链路**与两端那一侧，端脑那一侧见 `telencephalon/AGENTS.md` ㉝ 条，本条记**移动端这一侧**的形状与坑。① **✅ 真机第一次**（设备 `ee6b4832` / 小米 2106118C / Android 13，装的是 `com.ibloc.shadow`，`lastUpdateTime = 2026-11-01 00:06:35` ⇒ **晚于** A2UI 那笔 Dart 提交 `6462ede`（23:49:36）⇒ 装上去的那份**含** A2UI 客户端）：点开对话页 AppBar 上的**「组件」按钮**（`Icons.widgets_outlined`）⇒ 状态栏变成**「已连接到 Shadow A2A 服务器」** ⇒ 输入 `a2ui:tasks` ⇒ 屏幕上真的出现 **`Tasks (1)`** + 任务卡（`A2UI-device-proof-…` + 描述 + **`HIGH`** 徽标）⇒ ⇒ ⚠️ **这才是「手机真的把界面画出来」的证据** —— 之前移动端的 A2UI 测试**全是喂录下来的字节**（`test/widget/a2ui_*_test.dart`）⇒ 录下来的字节**证明不了**真机上多出的三件事：**地址**（端脑面端口每次启动随机分配）、**钥匙**（`X-Shadow-Key`）、**真机渲染**。② **✅ 复跑脚本 `shadow/scripts/prove-a2ui-on-device.ps1`** —— **7 条机器可判**（无钥匙 ⇒ 401 / 对钥匙 ⇒ 200 + SSE / 载荷里有 `surfaceUpdate` / `beginRendering` / `shadow.tasks` / **本次运行独有那条任务的标题**）⇒ ⇒ ⚠️ **它凭什么能拿到钥匙**：`com.ibloc.shadow` 是 **debuggable** 的 ⇒ `adb shell run-as com.ibloc.shadow cat files/shadow.key` 可读（43 字符）⇒ ⇒ **钥匙只进 HTTP 头，绝不打印**。③ **⚠️⚠️ 顺带逮到「失败长得像成功」的第二处复发（本条最该记）**：真机截图上 `Agents (4)` 那四行是**绿点** —— 而那四条是端脑**自己种下**的**占位**叶区 ⇒ **从来没被联系过** ⇒ 端脑在**另一张面**说的是 `"health_status":"unknown"` ⇒ ⇒ **两张面互相矛盾** ⇒ ⇒ **根因在客户端这一侧**：目录里的 `switch` **没有 `unknown` 这一档** ⇒ 端脑发的 `unknown` 落进 `default` ⇒ 而 `default` 是**绿色** ⇒ ⇒ **「失败长得像成功」**；⚠️ **而且手机上这一格尤其糟** —— `AgentStatusIndicator` 在手机上**只显示颜色、不显示 status 文本** ⇒ **颜色就是全部的话** ⇒ 落绿 = 撒谎。④ **✅ 修（三处）**（`lib/services/genui/shadow_catalog.dart`）：**(a)** 加 `unknown` 档（灰 + `Icons.help_outline`）⇒ **「我们不知道」不是「没事」**；**(b)** ⚠️ **`default` 也落灰** —— 端脑哪天**多说一个词**（客户端还不认识）⇒ 旧代码照样画成绿灯 ⇒ ⇒ **兜底不许落回 `idle`**；**(c)** ⚠️ **缺 `status` 声明 ⇒ 缺省落 `unknown`**（不落 `idle`）—— 「没说」和「没事」是两件事。⑤ **✅ 测试 + 反向验证**：`test/widget/a2ui_agent_status_honesty_test.dart`（**断言颜色**，因为手机只显示颜色）⇒ ⚠️ **反向验证**：把 `default` 改回绿色 ⇒ **红**；把缺省改回 `idle` ⇒ **红**（line 130）⇒ ⇒ **有分辨力，不是恒绿**；⇒ 全量 `flutter test --concurrency=1` ⇒ **389 passed / 0 failed**。⑥ **⚠️ 真机才暴露的两个坑**（**「跑通了」不等于「脚本能复跑」**）：**(a)** App 已经在跑时 `am start` **不会重启它** ⇒ 没有新的「Encephalon started」那行 ⇒ 而 logcat 又被 `-c` 清过 ⇒ **端口永远读不到** ⇒ 脚本第一版卡死 ⇒ **必须先 `am force-stop`**；**(b)** `adb shell input tap` 要 **x y 两个坐标** ⇒ 写成单值 ⇒ 设备回 `IllegalArgumentException: Argument expected after "480"`。⑦ **⚠️ 还欠的**：服务端产的**界面文案仍是英文**（`Tasks (1)` / `HIGH`）⇒ 手机上是中英混排；「空 / 失败」三态仍并成两种；**移动端没有「外部端脑 shadow key」的设置入口**（既有缺口）。

**Updated:** 2026-10-31 (㊿ **「记忆面」与「端脑面」本来就该指**不同的端脑** —— 而今天它们连「谁说了算」都没定：配的地址重启后没人应用、设置页显示的是**被内嵌大脑接管的那个**、内嵌大脑一放手又被拽回「没配过的默认地址」；本轮把「记忆面指向**带海马体的那台端脑**」做成了产品事实（真机已验）** —— 承 ㊾ 条（admin 面）与 ㊸ 条（管理中枢那个会撒谎的 0），本轮记**两张面的分工**、**三个同族坑**、**所有权模型**与**真机取证**。① **⚠️ 先把「两张面」说清楚（这是这一轮最重要的判定）**：端脑面（聊天 / 身份 / agent 管理）走 `TelencephalonClient` ⇒ 内嵌大脑启动时把它指向**本机** `127.0.0.1:<agentPort>`（`EncephalonMobileNotifier._pointClientsAtAgentSurface`）⇒ 手机上的端脑面 = **本机内嵌那台**；记忆面（记忆 / 人格）走 `PrefrontalClient` ⇒ 打的路径是 `/hippocampus/api/*` ⇒ ⇒ **内嵌端脑不带海马体**（mobile profile 压根不编它 ⇒ 设备上实测 `/hippocampus/api/tasks` = **404**）⇒ ⇒ 记忆面**必须**打**另一台** —— 带海马体的那台（= 桌面 Tauri sidecar：`telencephalon::api::build_full_app` ⇒ `outer.nest("/hippocampus", h)` ⇒ 监听 `127.0.0.1:60080`，见 `shadow-desktop/src-tauri/src/cortex_http.rs`）⇒ ⇒ **两张面本来就该指不同的端脑**，而「记忆面跟着端脑 client 的实际地址走」是**错的**（会打到一台没有海马体的端脑 ⇒ 记忆页永远是空的）。⚠️ 而「海马体那张面**不在 shadow key 门后面**」—— 判据（2026-10-31 复核 `telencephalon/src/api/mod.rs`）：`/hippocampus` 是 `build_full_app` 里**外层** `nest` 的（与端脑 router **并列** merge），而影子锁那道门在 `shadow::router_with_store` **内部**（按路由挂）⇒ ⇒ 记忆面**不需要钥匙**就能通 ⇒ ⇒ 配了远端地址就**真的**能读到远端的记忆。⚠️ 别和 `hippocampus_public::router`（`/api/telencephalon/hippocampus/*`）混 —— 那是**另一组**路由，形状不同。② **⚠️ 坑一：「配置」在重启后没人应用**：`TelencephalonNotifier` 的初始 state 地址写死 `http://127.0.0.1:60080`，而设置页只在**用户改动那一刻**调 `setBaseUrl` ⇒ 而配置是**持久化**的 ⇒ ⇒ 「配了、存了、界面里还显示着，**重启后却不生效**」⇒ 现在**构造时**就从 `AppConfigService` 取，并**真正应用**给 client（地址 + admin token）。③ **⚠️ 坑二：设置页显示/保存的是「被接管的 client」** ⇒ 用户配的远端在界面上「消失」⇒ 而他**一点 Save** 就把**内嵌那台的地址 + 内嵌那把 admin token** 写进持久化配置 ⇒ ⇒ 用户配的远端**被覆盖**（失败长得像成功）⇒ 现在显示/保存一律用**配置值**（`AppConfigService`），**不读 client**。④ **⚠️ 坑三：内嵌大脑一放手，client 被拽回「没配过的默认地址」**（`TelencephalonClient.defaultBaseUrl`）⇒ ⇒ 配了远端也白配 ⇒ 现在复原到**配置里那个**。⑤ **✅ 新的不变量：「同一时刻只有一个主人」**（都在 `TelencephalonNotifier`）：`takeOverByAgentSurface()` / `releaseAgentSurface()` / `setConfiguredEndpoint()` 三个入口 ⇒ 内嵌大脑在跑 ⇒ 端脑面归**它**（此时改配置**不动** client ⇒ 聊天面不会被一条远端地址拽走）；没跑 ⇒ 端脑面归**配置**；而**记忆面永远**归配置（跟 state 走）⇒ ⇒ 「两张面各归各位」在代码里有了一个**可断言**的形状。⑥ **⚠️ 共享实例**：`prefrontalClientProvider` 返回**共享那个** `PrefrontalClient`（`sharedPrefrontalClient`）⇒ 换地址走 `setBaseUrl` **不换实例** ⇒ ⇒ 换实例会把**租户**重置回 `default` ⇒ 记忆页读到**另一个桶**（失败长得像成功）。⑦ **✅ 真机取证（设备 `ee6b4832`，小米 2106118C / Android 13）**：主机起一台**假海马体面**（只监听回环，形状与海马体一致：`GET /hippocampus/api/memory` 回**数组**、`POST /hippocampus/api/search` 回 `[{memory,score}]`）+ `adb reverse tcp:60099 tcp:60099`（**走隧道 ⇒ 不碰 Windows 防火墙**）+ 把 `app_flutter/app_config.json` 的 `telencephalonBaseUrl` 设成 `http://127.0.0.1:60099` ⇒ ⇒ **记忆页屏幕上出现了 `来自配置那台端脑的记忆-PROBE`**（`Agent / Score: 1.00`），探针日志里 **8 发**请求：`GET /hippocampus/api/memory?tenantId=default`、**`tenantId=persona-1301bc0a58972419`**（= 身份算出的租户 ⇒ 两端同身份 ⇒ 同一份记忆）、`GET /hippocampus/api/tasks`、管理中枢那四张卡（`/api/providers`、`/api/skills`、`/api/agents`、`/api/mcp/servers`）、`POST /hippocampus/api/search` ×2。⚠️ **反向验证（探针必须有分辨力，不能是恒绿）**：把配置里的地址去掉后**重跑同一套操作** ⇒ 探针日志**零请求**（不是「请求了但没数据」）⇒ 记忆页显示 **「暂无记忆」** ⇒ ⇒ 两次读数互为反证。⚠️ 顺带记一条取证纪律：**每轮都要先把探针日志清空再开始** —— 第一轮正控结束后，日志里还挂着一条**上一轮遗留**的 `POST /hippocampus/api/search`（端口号不同）⇒ 若不清空，那一轮的读数就会把上一轮的尾巴当成自己的 ⇒ 「干净读数」不是洁癖，是**判据**。⑧ **⚠️ 两个把测试拖死的形状（值得单独记）**：**(a)** `testWidgets` 的测试体跑在**假时钟**区里 ⇒ `await` 一个**真实文件 I/O**（`File.writeAsString` / `readAsString`）时，续体排在假时钟上 ⇒ 不 pump 就**永远不醒** ⇒ 测试**死等**（**不是报错**，而是挂住）⇒ 而真实 I/O 的**每一步 await 都要一轮**「`tester.runAsync` 让 I/O 落地」＋「`pump` 让续体跑」⇒ ⇒ 一次 `runAsync` 不够，得循环几轮（本次用 8 轮 `settleIo`）。**(b)** `ShadInput` 渲染的是 **`EditableText`**（不是 `TextField`）⇒ 找 `TextField` 会得到「0 个」⇒ 看着像「卡片没渲染出来」。⑨ **验证**：新增 3 个测试文件 **14 条** —— `test/unit/prefrontal_client_endpoint_test.dart` **5 条**（记忆面跟配置走 / 端脑面被接管时记忆面不动 / **换地址租户不丢** / 存储里的 admin token 真的递给 client）、`test/unit/telencephalon_endpoint_ownership_test.dart` **6 条**（所有权模型的每条边界）、`test/widget/backend_settings_card_test.dart` **3 条**（卡片显示**配置值** / Save 落盘且端脑面跟着走 / **Save 不会把内嵌那把 token 写进配置**）⇒ 全量 `flutter test` **388 passed / 0 failed**（上轮 374 ⇒ +14）；`flutter analyze` **0 error**、我这几个文件 **0 issue**；两道产物闸（`scripts/check-jni-surface.mjs` / `scripts/check-apk-surface.mjs`）**通过（0 条提示）**，APK 里那份 `.so` 与 `jniLibs` 那份 **sha256 逐字节一致**（本轮**没动 Rust**，`.so` 未变）。⚠️ **但那份 `.so` 自己并不「等于某个提交」**（2026-11-01 00:4x 追查，跨仓事实）：它是 **00:04:08 从工作树编的** ⇒ 那一版树里**含一份当时未入库的 `src/mcp/transport.rs`**（mtime 23:59:37 早于构建；该文件现已随 `517dded` 入库、内容未变）⇒ ⇒ **除 `src/a2a/a2ui.rs`（构建后又漂）之外，它现在可以在某个提交上复现** ⇒ ⇒ ⇒ **「装上去的 = 提交编出来的」今天仍不成立**（差一个文件）⇒ ⇒ 收口办法是**在干净提交上重编 + 比 sha256**（一致 ⇒ 不用重装；不一致 ⇒ 重装 + 重验）⇒ ⇒ **不要盲重编**：重编会覆盖 `jniLibs` 那份 ⇒ APK 守卫立刻报红 ⇒ 得重打 APK + 重装才能恢复。⚠️ 顺带：**本轮的证据链不依赖 `.so`**（改动全在 Dart）⇒ ⇒ 上面这条**不影响**本轮结论，但**要拿这台设备证明 Rust 侧行为**时必须先把它钉死。⑩ **⚠️ 还欠的**：**远端端脑的 shadow key 没有配置入口**（`AppConfigService` 只有 baseUrl + admin token）⇒ ⇒ 端脑面若要整体指向远端会 401（**记忆面不受影响** —— 它本来就在影子锁门外面）；**桌面 sidecar 只绑 `127.0.0.1`** ⇒ 跨机必须 `adb reverse` 或改绑定；**独立端脑服务器默认绑 `0.0.0.0:60080`**（局域网可达）；**设置页的 URL 字段现在只管「配置」** ⇒ 端脑面的地址仍归内嵌大脑管 ⇒ 要让**聊天面**也走远端是**另一个设计决定**（需要先给远端配 shadow key）。

**Updated:** 2026-10-31 (㊼ **手机上的 admin 面关上了 —— 而 App 自己的 admin 功能**顺带修好**（攻守两端同时对齐）** —— 父仓 `shadow/AGENTS.md` ㊻ 条记**整体结论与那三个更早的洞**，端脑那一侧见 `telencephalon/AGENTS.md` 同日条目，本条记**移动端这一侧**的形状与坑。① **⚠️ 先说清楚「为什么 App 侧必须动」**：端脑这一档把「**没配 admin token ⇒ admin 面关着**」变成了**统一语义**（fail-closed）⇒ ⇒ **App 必须把 token 带上**，否则 **App 自己的** MCP/agent 管理**全部 401**（这正是 ㊶ 条记的那个「攻守两端同时错位」：那时是**攻击者能进、正牌 App 进不去**；现在是**只有正牌 App 能进** ⇒ 攻守两端终于对齐）。② **两把钥匙，两个域**：`shadow.key`（客户端 ↔ 自己端脑的**门闩**）与 `admin.key`（**谁能改这台大脑的配置**的**凭据**）⇒ **一把不能开两扇门**（拿到门闩的人不该顺带就能装 agent）。⚠️ 实现上刻意**共用同一份逻辑**：`HostSecret`（`android/app/src/main/kotlin/com/ibloc/shadow/HostSecret.kt`）负责「读或生成 + 只给本人读写 + base64url 32 字节」，`ShadowKey` 与 `AdminKey` 都**委托**它 ⇒ ⇒ **两把钥匙不可能在实现上分叉**（各写一遍 ⇒ 迟早有一把的权限/格式不一样 ⇒ 而那把弱的就成洞）。③ **⚠️ 顺序铁律（同 shadow key）**：**先设 token，再改地址** —— 端脑是在 `start` 的时候读这个槽位的（Rust 侧）⇒ Kotlin **必须先 `setAdminToken` 再 `start`**；Dart 侧 **必须先 `setAdminToken` 再 `setBaseUrl`** ⇒ 反了就有一个「**指着新地址、却还没带钥匙**」的窗口 ⇒ 那个窗口里的请求会 **401**，而 **401 比 connection refused 难查得多**（前者是「到了但被拒」，后者是「根本没人听」）。④ **⚠️ 钥匙绝不能进日志**：Kotlin 只说「已设」不说是什么；Dart 侧日志也只说「已设/无」（`encephalon_mobile_service.dart`）⇒ 取证脚本同理（只打印长度与前 6 位）。⑤ **⚠️ 一个「为什么会坏」的形状**：`EncephalonRuntime.setAdminToken()` 把 `UnsatisfiedLinkError` **catch 掉并只打一行日志**（与 `setShadowApiKey` 同款）⇒ 旧 `.so`（少这个方法）下**token 送不到端脑** ⇒ 端脑起来、**但没设上 token** ⇒ ⇒ **admin 面仍然是敞开的**（= 今天的行为）⇒ **App 不会把自己锁在外面**（这一点是好的）⇒ 但**上锁会静默失效** ⇒ 装机前必须查那份二进制（父仓 `scripts/check-jni-surface.mjs` 已经在查）。⑥ **验证**：新增设备端 `integration_test/admin_token_test.dart`（**9 条**：读路由 不带 token ⇒ 401 / **空值 token ⇒ 401**（= 手机上前那个绕过）/ 错 token ⇒ 401 / 对 token ⇒ 200 / **shadow key 不能当 admin token 用**（两把钥匙互不相通）/ **写路由（建 agent）** 不带 token ⇒ 401 / 空值 token ⇒ 401 / 错 token ⇒ 401 / 对 token ⇒ 过鉴权（400「name is required」，**故意用空名字 ⇒ 什么都不会被创建**））⇒ ⚠️ 全部走**原始 socket**（`package:http` 可能**丢掉空值头** ⇒ 那样测的就不是「空值头」这条路了 ⇒ 而那正是绕过的形状）。⚠️ 那条「对 token ⇒ 400」的断言是**故意**的：写路由在鉴权**之后**才校验 body ⇒ 用**空名字**能让请求停在校验上 ⇒ **既证明它过了鉴权，又不产生任何副作用**（不往叶区存储/数据库里塞东西）。⇒ **⚠️ 真机复验（设备 `08IHNSXOW9`）⇒ 9/9 全过**（重编 `.so` ⇒ 出厂核验 11 个符号齐 ⇒ 重打 APK ⇒ 装机）；**回归三份旧测试全过**（`shadow_key_test` 5/5、`account_export_test` 1/1、`identity_resolution_test` 2/2）⇒ **无回归**。⇒ 另加一条落盘核对：token 与 shadow key 一样**必须落盘**（`<filesDir>/admin.key`）⇒ 否则重启后端脑与客户端各拿一把 ⇒ admin 面**突然** 401（⇒ 测试里直接读回落盘那份比对）。⑦ **⚠️ `flutter test integration_test` 会卸载 App** ⇒ `files/`（`identity/account.key`、`shadow.key`、**`admin.key`**）一起没 ⇒ **设备人格会变**；要取设备上的东西用 `flutter run --target=integration_test/…`（装完不卸载）。⑧ **⚠️ 还欠的**：**手机上的端脑面其余约 30 张 router 仍然开着**（父仓 ㊻ 条 ⑧ 的清单）；**neuron 面绑 `0.0.0.0`** ⇒ 手机上那台「大脑」的推理入口**同网段可达**（本轮未动）；**手机仍然够不着海马体** ⇒ 「两端读写同一份记忆」在手机上仍只能验到「**租户选对了**」。)

**Updated:** 2026-10-31 (㊻ **A2UI 的请求头是「焊死」的 ⇒ 端脑给 `/a2a` 加上那道门之后，App 必须**自己造**一个 transport 才带得上钥匙；而钥匙又**必须请求时现读**（地址先到、钥匙后到 ⇒ 401 比 connection refused 难查）** —— 父仓 `shadow/AGENTS.md` ㊺ 条 ⑥ 记的是**协作事实**（端脑加门 + 客户端自造 transport），本条记**移动端这一侧**的形状、验证与坑。① **⚠️ 根因**：A2UI 客户端的默认 connector 把请求头**焊死在构造函数里**（`genui_a2ui-0.7.0/lib/src/a2ui_agent_connector.dart:36-40`）⇒ 外面**塞不进去** `X-Shadow-Key` ⇒ 端脑一上锁，App 就 401 ⇒ ⇒ 只能**自造**：`A2uiAgentConnector({required this.url, A2AClient? client})` 与 `A2uiContentGenerator({required Uri serverUrl, A2uiAgentConnector? connector})` 都**接受注入** ⇒ 新文件 `lib/services/genui/shadow_key_sse_transport.dart`（`ShadowKeySseTransport extends SseTransport`）。⚠️ **实现级导入**：`A2AClient`/`SseTransport` **不在** `genui_a2ui` 的公开 API 里（`lib/genui_a2ui.dart` 只导出 connector 与 content generator）⇒ 只能 `package:genui_a2ui/src/a2a/client/…` ⇒ 已 `// ignore_for_file: implementation_imports` 并写明理由。② **⚠️ 自己造 transport 最容易漏的两件事**（都有断言钉着）：**(a)** **`X-A2A-Extensions` 忘了带** ⇒ 服务端认不出这是 A2UI 请求 —— ⚠️ 它**不能**靠 per-call 头补：`A2AClient.messageStream` 只在 `message.extensions != null` 时才加这个头（`a2a_client.dart:191-193`），而 A2UI 的发送路径**不带** extensions ⇒ 只能靠 `authHeaders`；**(b)** **`X-Shadow-Key` 忘了带** ⇒ 真机上是 401，而且**界面上什么都不显示**（`A2uiContentGenerator` 的错误只进 `errorStream`）。③ **⚠️ 钥匙必须「请求时现读」**（不是构造时取值）：真实时序是「**地址先到、钥匙后到**」——嵌入式大脑起来 ⇒ 状态里有了 `agentPort` ⇒ A2UI 地址确定；**之后**宿主才把钥匙交给端脑 client（`EncephalonMobileNotifier._pointClientsAtAgentSurface`）⇒ 构造时取值会造出「**指着新地址、却还没带钥匙**」的窗口 ⇒ 请求 401 ⇒ 而 **401 比 connection refused 难查得多**（前者是「到了但被拒」，后者是「根本没人听」）⇒ ⇒ 传下去的是**回调** `String? Function()? shadowKeyProvider`，发请求那一刻才问「现在的钥匙是几号」。④ **钥匙的真相来源**：`TelencephalonClient.apiKey`（`lib/services/telencephalon/telencephalon_client.dart:674`）—— 端脑 client 自己发 `/shadow/v1/*` 时用的就是同一个值 ⇒ 两边**天然一致**，不会各持一份而漂移。⚠️ 这把钥匙**绝不能进日志**（它不是用户凭证、不出设备；与账号密钥 `identity/account.key` = 身份本身是两回事）。⑤ **验证**：新增 `test/widget/a2ui_shadow_key_test.dart` **1 条**（起**真的本地 HTTP 服务**、回放端脑的**真实 SSE 字节**；断言①第一次请求**没有**这个头 ②第二次**有** ⇒ 证明是**请求时现读** ③`X-A2A-Extensions` 也在）⇒ **全绿**；**反向验证**（把 `X-Shadow-Key` 的注入注释掉）⇒ **恰好 1 条红**（`Expected: 'the-real-key' / Actual: <null>`）⇒ 其余断言仍绿 ⇒ 有分辨力。⚠️ **踩过的坑**：最初用 `data: {}` 当响应、且**在客户端读完 SSE 之前就 `dispose()`** ⇒ 多文件并行时**偶发**失败（症状是 `A2uiContentGenerator.sendRequest` 抛网络异常 —— transport 的 http.Client 一关，还在飞的流就报错 ⇒ 变成测试区里的未处理异常）⇒ 改成**回放端脑的真实 SSE 字节**，并用「**surface 出现**」当「这份响应已被消费完」的信号 ⇒ 消费完才 dispose ⇒ 连跑 3 次稳定。⑦ **⚠️ 顺带记一条协作坑（当场踩到）**：**提交前必须先 `git diff --cached --stat` 核一遍** —— ⇒ **别人已经 `git add` 过、还留在索引里的文件，会跟着你的 `git commit` 一起上车**（本轮就这样：并行会话已暂存的那 5 个 i18n 文件 —— `app_zh.arb` / `app_en.arb` + 三个生成的 `app_localizations*.dart`，内容是 `settingsBackendAdminTokenHint` 的文案修正「留空则使用开发模式」→「留空则用内嵌端脑那把」—— **被我捎带进了 `9d3f0c8` 那个 CI 提交**）⇒ ⇒ **内容自洽、没坏**（arb 与生成物同步），但**挂错了提交信息** ⇒ ⚠️ **已推送 ⇒ 不改历史**（force-push 到 master 会打断并行会话）⇒ 只能**记下来**。⚠️ **教训**：`git commit -F <msg>` 只提交**索引**里的东西 ⇒ ⇒ **在并行会话的仓库里，`git add` 之前先看 `git status`；`git commit` 之前先看 `git diff --cached --stat`** ⇒ 否则你会替别人提交、也会把别人的东西写进自己的提交信息里。⑥ **⚠️ 还欠的**：**真机上没跑过一次 A2UI 会话**（端脑面在手机上是随机端口）—— ⚠️ 但**端脑那一侧已经验到位了**（端脑仓新增的 `a2ui_is_served_on_the_agent_surface_router_with_the_shadow_key` 用的是 **`telencephalon::boot::cortex_router`** ⇒ **就是**嵌入式端脑起的那张 router ⇒ 「那台大脑真的提供 `/a2a`、而且门也在」已在端脑侧被证明）⇒ **还差的是 App 这一侧**（App 真的把界面画出来）；**移动端没有为「外部端脑」配 shadow key 的入口**（切回外部端脑时钥匙被清成 `null` ⇒ 外部端脑自己配了 key 时 A2UI 会 401 —— **属既有缺口**，与本片无关）；**JNI 宿主直测里那段 A2UI 黑盒断言暂时跑不了**（`encephalon` 仓当时处于**并行会话的在飞 WIP** ⇒ 那个 crate 编译不过 ⇒ 与本片无关；断言已写好、`javac` 单独编译已过 ⇒ 等那个仓编得过就能跑）。
**Updated:** 2026-10-31 (㊸ **管理中枢那格「流程数」之前是个**会撒谎的 UI** —— 恒为 0、而且静默；现在它用共享那个端脑 client（带钥匙、指着嵌入式端脑），读不到就显示「未知」** —— 父仓 `shadow/AGENTS.md` ㊸ 条记**判定表步 2** 的整体形状，本条记**移动端这一侧**。① **⚠️ 根因**：`lib/services/prefrontal_client.dart` 的 `HubNotifier` **自己 new 了一个 `TelencephalonClient()`** ⇒ ① **没带 `X-Shadow-Key`**；② **地址指着外部端脑** `http://127.0.0.1:60080` ⇒ **手机上没人监听那个端口**（嵌入式端脑在 App 进程内、端口每次启动都变）⇒ ⇒ 流程数**恒为 0**。⚠️ **它打的是 `GET /api/flows`**（`telencephalon_client.dart:1007`）—— 父仓 ㊷ 条记的 `/api/telencephalon/flows` **是错的**，实为 **flow router** 那 10 条里的一条（`/api/flows/{id}/run` 也在其中）⇒ ⇒ 父仓判定表点名的「最容易被忽略的开门路」，移动端**每天都在用**。② **⚠️ 静默是第二层问题**：那个 0 被 `catch (_) { flowCount = 0; }` 吞掉 ⇒ UI 写着「0 flows」⇒ **失败长得像成功**。⚠️ **开发机与手机两种表现**：开发机 `:60080` 恰好有端脑在跑（实测 `200 []`）⇒ 旧代码**偷偷读开发机的端脑**；手机上则没人听 ⇒ **两种都被说成「0 条流程」**。③ **修法两处**：**(a)** `hubNotifierProvider` **注入共享那个 client**（`ref.watch(telencephalonClientProvider)`）—— 它由 `EncephalonMobileNotifier._pointClientsAtAgentSurface()` 负责**先递钥匙、再改地址** ⇒ 带钥匙 + 地址对 ⇒ **端脑面整体上锁之后这条请求依然通**（App 不会先把自己锁在外面）；**(b)** `HubState` 加 `flowError` ⇒ **读不到**与**是 0** 分开 ⇒ UI 在读不到时显示 `l10n.unknown`（「未知」）而不是数字。⚠️ **没动 l10n 的 arb / 生成文件**（那两个文件别的会话正在改）⇒ 复用**已经存在**的 `unknown` 键。④ **⚠️ 一条值得记住的形状**：`HubNotifier` 的构造参数**本来就有** `telencephalonClient`，但**唯一的生产调用点没传** ⇒ 「参数在、接线没有」的洞，光看签名发现不了 ⇒ 接线要按**调用点**核。⑤ **验证**：新增 `test/unit/hub_flow_count_test.dart` **3 条**（① 走共享那个 client；② 请求**带着 `X-Shadow-Key`**、路径是 `/api/flows`；③ 读不到时**留下原因**）⇒ **全绿**；`flutter analyze --no-pub` ⇒ **我的三个文件零 issue**；**反向验证**（去掉注入 ⇒ 退回旧行为）⇒ **恰好 3 条全红**（`fake.calls == 0` / 路径没打出去 / `flowError` 为 null）⇒ 有分辨力、不是整片红。⚠️ 全套 `flutter test --concurrency=1` **369 passed / 1 failed**，那 1 条是**并发会话在飞的 A2UI SSE 回放测试**（`IOSink encoding is not mutable`）⇒ **与本次改动无关**，且是别人的**未跟踪 WIP 文件** ⇒ 我没动它。⑥ **⚠️ 还欠的**：**端脑面整体上锁（父仓判定表步 3）** 还没做 ⇒ 这一格现在通了，是因为它走的是**带钥匙的共享 client** ⇒ 步 3 落地时它**必须依然通** —— 那正是这条测试存在的意义（防止端脑面一锁，App 先把自己锁在外面）。)
**Updated:** 2026-10-31 (㊹ **新设备接进来了 —— 小米 2106118C / Android 13：装上、起来了、**影子锁与 admin 面都验过**；顺带在这台设备上逮到一个**真产品缺陷**（没有语音识别服务的设备上，唤醒词服务把启动流程炸成「未捕获的异步错误」），并补上一个让**全量单测编译不过**的 i18n 断层** —— 承 ㊸ 条那个「APK 产物级闸门」，本轮拿它守的那份 APK 上了**第二台真机**。① **设备与适配**：新设备 `ee6b4832`（product **odin** / model **2106118C** / 小米 / Android **13** / SDK 33 / 1080×2400 @440dpi / **`arm64-v8a`**，`abilist = arm64-v8a, armeabi-v7a, armeabi`）⇒ 与我们编的那份 `.so` **正好对口** ⇒ Android 13 ≥ minSdk 30 ✔ ⇒ ⇒ **不需要为它重编任何东西**（⚠️ 与上一台 `08IHNSXOW9`（RK3566 / yx15 / Android 11）是**两台不同的机器**）。② **装机**：装的是 ㊸ 条那道闸验过的 `app-debug.apk`（19:05:29：**正牌入口**、11 个 JNI 符号齐、与 `jniLibs` 那份**同一个 sha256** `98a6845d…`）⇒ `adb install -r -t` ⇒ **Success** ⇒ 启动 ⇒ logcat：`✅ Encephalon .so loaded successfully` → `✅ model routing set (147 bytes)` → `✅ shadow key set` → **`✅ admin token set (admin 面将要求 X-Admin-Token)`** → `✅ Encephalon started on port 39283 (agent surface: 38639)` → `[ShadowApp] 租户迁移 → persona-1301bc0a58972419：记忆 0 条、任务 0 条（2 条出错，下次还会再试）` ⇒ ⇒ **端脑起来了、两把钥匙都递进去了** ⇒ ㊸ 条⑥ 那笔「用正牌入口重打 APK」的账**已经还了**（⚠️ 上一台设备上**没有** `admin token set` 这一行 —— 因为那份 `.so` 是旧的、缺 `nativeSetAdminToken` ⇒ ⇒ **这正是「装进去的是不是对的那份二进制」的差别**）。③ **真机实测**：`/shadow/v1/identity` 不带 `X-Shadow-Key` ⇒ **401**／带对 key ⇒ **200**（`principal:952553f0…` / `persona-1301bc0a…` / `device-a202a367…` ⇒ **新设备自己生成了新账号人格**）；**admin 面**：空 `X-Admin-Token` 头 ⇒ **401**／完全不带 ⇒ **401**／错 token ⇒ **401**／**对的 admin token ⇒ 200** ⇒ ⇒ **「空值头就能过」那个洞在这台设备上确实关上了**（父仓 ㊻ 条⑨ 的结论在新设备上复现）；⚠️ **拿 shadow key 当 admin token ⇒ 401** ⇒ **两把钥匙互不相通**（`files/admin.key` 与 `files/shadow.key` 是两个文件、内容不同）；`/hippocampus/api/tasks` 与 `/memory` ⇒ **404** ⇒ **手机上依旧没有海马体**（任务看板/记忆页在手机上必然是空的）；`/proc/net/tcp` ⇒ 端脑面 `0100007F:96EF` = **127.0.0.1:38639**（同网段不可达 ✔）／neuron 面 `00000000:9973` = **0.0.0.0:39283** ⇒ ⚠️ **推理入口同网段可达**（父仓 ㊱ 条那条老账）⇒ ⚠️ **这一条后来在端脑仓修掉了**（`telencephalon` 提交 `4dc2ff8` + 记录 `f22d9c8`：嵌入式 neuron 顺手继承了 neuron **独立服务器**那个 `0.0.0.0` 默认 host ⇒ 改钉回环）⇒ ⇒ **端到端复验**：重编 `.so`（4m36s，出厂核验 11 个符号全在位）→ 重打 APK（正牌入口）→ 装机 → 设备上 `/proc/net/tcp` **三条监听全是 `0100007F`**、`00000000` **消失** ⇒ 且 neuron 面本地 `/v1/models` 与 `/v1/chat/completions` **仍 200** ⇒ ⇒ **洞真关上了、没伤到本机推理通道**（端脑面影子锁 401/200、admin 面 401/200 照旧）。④ **⚠️ 这台设备逮到的真缺陷（已修）**：logcat 里一条 **`E flutter: Unhandled Exception: PlatformException(recognizerNotAvailable, Speech recognition not available on this device)`** ⇒ 栈指向 `WakeWordService.start()` ⇒ ⇒ **根因**：这台设备**没有语音识别服务**（没装 Google 服务的国产 ROM），而 `speech_to_text` 插件的 `SpeechToText.initialize()` **自己不吞**这个异常 ⇒ 一路冒到 `start()` ⇒ 而调用方 `wake_word_provider.dart` 是 **fire-and-forget**（`unawaited(service.start())`）⇒ ⇒ 变成启动流程里的**未捕获异步错误**。⚠️ **讽刺**：作者本来写了优雅降级（`if (!_available) { addError; return false; }`）⇒ 但那条路**只在 initialize 返回 false 时才走得到** ⇒ **恰好在最需要降级的设备上走不到**。⇒ **修法两处**：`wake_word_service.dart` 把 `initialize` 与 `listen` **包进 try/catch**（抛了就当不可用）＋ `wake_word_provider.dart` 的订阅**补 `onError`**（否则服务层 `addError` 出来的错误会原样冒到 zone）。⚠️ 唤醒词只是锦上添花 ⇒ **它不可用时不能炸启动流程**。⑤ **⚠️ 补了单测**（`test/unit/wake_word_service_test.dart`，3 条）：mock `plugin.csdcorp.com/speech_to_text` 通道抛 `PlatformException(code: 'recognizerNotAvailable')` ⇒ 断言 **`start()` 不抛、返回 false、不标记运行中** ＋ **原因要报给订阅者**（⚠️ broadcast controller 是**异步**派发的 ⇒ 断言前要 `await pumpEventQueue()`，否则会误判成「没报错」）＋ **语音服务可用时正常成功**。⚠️ **反向验证**：把修复撤掉 ⇒ **恰好那 2 条**红（都指同一个缺陷：异常逃逸）、**第 3 条仍绿** ⇒ 断言**有分辨力**、不是整片红。⑥ **⚠️ 顺带修了一个让全量单测编译不过的断层**：并行会话给 `agent-surface.json` 加了新 surface（`a2ui` / `identity`）⇒ `gen_nav.mjs` 重生成 `nav.g.dart` ⇒ 它引用 `l10n.surfaceA2ui` / `l10n.surfaceIdentity`；而 `agent2ui_view.dart` 引用 `l10n.agent2uiNoConnection` / `agent2uiWaiting` / `agent2uiNoSurface` / `agent2uiSurfaceHint` ⇒ ⇒ **这 6 个 key 两个 arb 里都没有** ⇒ ⇒ **生成的 `app_localizations*.dart` 里也就没有那 6 个 getter** ⇒ ⇒ **6 个测试文件直接编译不过**（`flutter test` ⇒ `+337 -6`，6 条全是 loading 失败）。⇒ 已把 6 个 key **同时**加进 `app_zh.arb` 与 `app_en.arb` ⇒ `flutter gen-l10n` ⇒ **缺失归零**。⚠️ **教训（比这次修复更值钱）**：**改了 `agent-surface.json` / 新增界面 ⇒ 必须同时补 arb key 并重跑生成器** ⇒ 否则「生成物」会引用**不存在**的 getter ⇒ 而这个断层**只在编译期炸**（`flutter analyze` 报 undefined_getter），**不报在改的那一刻**。⑦ **⚠️ 截图没拿到（诚实记下）**：这台设备上 `screencap` 返回 **0 字节**（当前焦点是 `NotificationShade`／锁屏层 ⇒ 截屏失败）⇒ ⇒ **本轮只有功能证据、没有界面截图**（`dumpsys window` 的 `mFocusedApp` 确实是 `com.ibloc.shadow/.MainActivity`、进程 16513 还在）。
**Updated:** 2026-10-31 (㊸ **「产物级」这个名字之前**名不副实** —— 它查的是 `jniLibs/`，不是**真正装进手机的那份**；补上 APK 这一层之后，当场抓出「APK 是集成测试壳」和「APK 里那份 `.so` 落后于源码」两件真的** —— 承 ㊷ 条那个「白屏 = 装错 APK」的结论，本轮把它**变成一道自动闸门**（而不是靠人记住）。① **⚠️ 名不副实这件事**：上一版 `check-jni-surface.mjs` 的注释写着「**打包进 APK 的那份 `.so`**」，但实现查的是 `jniLibs/` 目录里那份 ⇒ **APK 完全可能是几小时前的旧构建** ⇒ **「装的到底是哪一份」根本没人查** ⇒ ⇒ 「装进去的是不是对的那份二进制」这条铁律**只守了一半**。② **⚠️ 新守卫 `scripts/check-apk-surface.mjs`**（查**真正装进手机**的那份）：**(a)** **入口是不是正牌 App** —— `assets/flutter_assets/kernel_blob.bin` 里若含 `IntegrationTestWidgetsFlutterBinding` / `package:integration_test` ⇒ **集成测试壳** ⇒ 装上去**纯白屏**；**(b)** APK 里**每一份** `libencephalon.so`（逐 ABI）是否含全部 JNI 符号（清单仍取自 Rust 源码，**不是手抄常量**）；**(c)** 该 `.so` 的 **ELF `DT_NEEDED`** 非系统库是否在**同一个 ABI 目录**里（缺 ⇒ `System.loadLibrary` 失败 = 那个 ABI 启动即崩）；**(d)** **APK 里那份 ↔ `jniLibs` 那份逐字节比对**（sha256）⇒ 不一致 ⇒ **你装的是旧 APK**。⚠️ ELF 解析抽成了共享模块 `scripts/lib/jni.mjs`（两个守卫共用同一份实现 ⇒ 不会出现「两个守卫各判各的」）。③ **⚠️ 这道闸当场把三件事分开看清楚了**：**(a)** **当前那份 `app-debug.apk` 是集成测试壳**（`IntegrationTestWidgetsFlutterBinding` PRESENT、`package:shadow_mobile/main.dart` ABSENT）⇒ ⚠️ **但「是测试壳」本身不是缺陷** —— 测试入口**不走 `main.dart`**、直接走 MethodChannel 起端脑 ⇒ ⇒ **在测试驱动下它照样能起端脑、照样能把钥匙递进去** ⇒ ⇒ 父仓 ㊻ 条⑨ 那次真机复验（`admin_token_test.dart` **9/9 全过** ⇒「手机上 admin 面真的关上了」）**成立**，与本条**不矛盾**。真正的缺陷只有一条：**把测试壳当 App 装** ⇒ 手动 `am start` ⇒ 入口在等驱动 ⇒ `main()` 没跑到起端脑 ⇒ **纯白屏**。⇒ ⇒ 所以守卫加了 **`--expect test-shell`** 显式声明用途：默认（当作 App 装）**判它错**；声明成测试壳 ⇒ **放行** ⇒ ⇒ **同一份 APK：默认红、声明后 EXIT=0** ⇒ 判据**可被审**、不假红。**(b)** ⚠️ **二进制那层已经修好了**：`jniLibs/arm64-v8a/libencephalon.so` 在 **18:40:57** 重编过 ⇒ **11 个 JNI 符号全部在位**（含 `nativeSetAdminToken`）⇒ `check-jni-surface.mjs` **转绿**；APK 里那份与 `jniLibs` 那份**同一个 sha256（`98a6845d…`）** ⇒ ⇒ **「重编 `.so`」与「重打 APK」是两件事**：前者修好了符号与 admin token，**后者仍带着测试壳入口** ⇒ ⇒ **闸门只红在入口这一项**，这恰好把「**白屏**」与「**二进制过期**」两个原因**彻底分开了** ⇒ 以前它们会互相顶包（看到白屏就以为 `.so` 也没更新）。**(c)** ⚠️ **顺带发现设备上的 App 已被卸载**（`pm list packages` 里没有 `com.ibloc.shadow`、`pidof` 为空）⇒ 是**集成测试跑完**把它卸掉的 ⇒ ⇒ **App 装了 → 集成测试跑一次 → App 没了（连 `files/identity/`、`files/shadow.key` 一起）** ⇒ ⇒ **凡是要在真机上复验「跨设备同一个人」这类东西，绝不能和集成测试交替跑** ⇒ 一律用 `flutter run --target=integration_test/…`（装完不卸载）。④ **⚠️ 反向验证（证明它有分辨力、不是恒红）**：`scripts/make-fake-apk.mjs` 造两份**只差入口标记**的对照包（里面的 `.so` 是**同一份真二进制**）⇒ 第 1 项**一绿一红**（✓ 正牌 / ✗ 测试壳）⇒ **有分辨力**；而第 2 项在**两份上都红** ⇒ 那是与入口无关的**真缺口**，**不是假绿**。⑤ **⚠️ 顺带记一条设备端事实**：本轮再查时，**设备上的 App 已经被卸载了**（`pm list packages` 里没有 `com.ibloc.shadow`、`pidof` 为空）⇒ **是并行会话跑 `flutter test integration_test` 干的**（父仓 ㊴ 条⑧ 记的那条坑**真实发生了**）⇒ ⇒ **设备的人格/身份文件又换了一批**（`files/identity/`、`files/shadow.key` 一起没）⇒ ⇒ **在真机上做「跨设备同一个人」这类复验时，绝不能和集成测试交替跑** ⇒ 要取设备上的东西一律用 `flutter run --target=integration_test/…`（装完不卸载）。⑥ **⚠️ 还欠的**：**只有当要把这份 APK「当 App 装给用户/手动启动」时**，才需要用正牌入口重打一遍 ⇒ `flutter build apk --debug --target=lib/main.dart`（或 `flutter run`）⇒ ⇒ **若只是跑集成测试 ⇒ `--expect test-shell` 即可，不必重打**（父仓 ㊻ 条⑨ 那次就是这么跑的）。⚠️ **二进制已经不用再动了**（18:40:57 那份就是对的）。⚠️ 顺带记一条给下一个人：**重编 `.so` 会临时改 `Cargo.toml`** ⇒ **别在别人有在飞改动时跑 `build-android.ps1`**（脚本备份后再还原 ⇒ 会把别人的改动覆盖掉）——本轮就因为这个**没去抢那次重编**。
**Updated:** 2026-10-31 (㊷ **「白屏」的根因查实了 —— 不是 App 的 bug，是**装错了 APK**（装的是**集成测试壳**）；顺手把 JNI 守卫的 **ABI 覆盖缺口**补上，当场抓到一份**装着就崩**的 x86_64 半成品 ABI，和一份**落后于源码**的 arm64 `.so`** —— 承 ㊶ 条那个「正常启动 App 是白屏」的记录，本轮把它查到底，并补上一道**之前没人守**的缺口。① **⚠️ 白屏根因（查实，不是推断）**：装上那份 APK ⇒ `am start` 后进程在、Flutter 引擎在、Dart VM service 在 44851，但**只有那一个监听端口**（不是端脑）⇒ 端脑压根没起来；截图**纯白**（只有系统栏）；logcat 里 `FlutterRenderer: Width is zero. 0,0`，且**一条 `EncephalonRuntime` / `[ShadowApp]` 日志都没有** ⇒ ⇒ **不是「进程没起来」，是「`main()` 没跑到起端脑那一步」**。⇒ 用 Dart VM service 反查：main isolate 在 `main.dart`、栈为空，`getIsolate` 的扩展列表里**没有 `ext.flutter.inspector`、却有 `ext.flutter.integrationTest`** ⇒ ⇒ **那份 APK 是测试壳**。⇒ **字节核验**（APK 内 `assets/flutter_assets/kernel_blob.bin`）：`integration_test` **PRESENT**、`IntegrationTestWidgetsFlutterBinding` **PRESENT**、**`package:shadow_mobile/main.dart` ABSENT** ⇒ ⇒ **坐实：APK 是用 `--target=integration_test/…` 编的**。② **⚠️ 修法（一行）**：构建/装机必须指定**正牌入口** ⇒ `flutter build apk --debug --target=lib/main.dart`（或直接 `flutter run`，默认就是 `lib/main.dart`）⇒ 重装后**全部正常**：`✅ Encephalon .so loaded successfully` → `✅ model routing set (54 bytes)` → `✅ shadow key set (端脑面将要求 X-Shadow-Key)` → `✅ Encephalon started on port 37241 (agent surface: 36211)` → `[ShadowApp] 租户迁移 → persona-881a2f20cbc9a3b9` ⇒ 截图确认 UI 正常渲染（对话 / 语音对话 / 直播 / 智能客服 + 底部 对话·任务·能力·我）。⇒ ⇒ **「白屏是个既有问题」这个说法不成立**；真正还没解决的是下面 ③ 那两条（**手机没有海马体** / **neuron 面绑 0.0.0.0**）。③ **⚠️ 顺带查实的另一组设备端事实**（设备 `08IHNSXOW9` / RK3566 / Android 11 / arm64-v8a）：`GET /shadow/v1/identity` **不带 `X-Shadow-Key` ⇒ 401**、**带对 key ⇒ 200** ⇒ **影子锁生效**；身份自报 `principal:aaff9a60…` / `persona-881a2f20cbc9a3b9` / `device-4798adb2…` ⇒ **新设备自己生成了新账号/新人格**（不是冒用别人）；`GET /hippocampus/api/tasks` ⇒ **404**、`/hippocampus/api/memory` ⇒ **404** ⇒ **手机上的端脑压根没挂 `/hippocampus`**（mobile profile 不编海马体）⇒ **任务看板/记忆页在手机上必然是空的**；`/proc/net/tcp` 里 `00000000:9179` = **0.0.0.0:37241** ⇒ **neuron 面仍绑 0.0.0.0**（推理入口同网段可达；父仓 ㊱ 条记的洞在这台设备上依然成立）。④ **⚠️ 守卫的缺口补上了**（`scripts/check-jni-surface.mjs`）：之前 `SO_RELPATH` **硬编码 arm64-v8a** ⇒ **别的 ABI 目录里那份 `.so` 无人守** ⇒ 现在改成**逐个 ABI** 查三件事：**(a)** 该 ABI 的 `.so` 是否含全部 JNI 符号（符号清单仍取自 `encephalon/src/mobile/jni.rs`，**不是手抄常量** ⇒ 端脑新增入口时自动跟着变）；**(b)** 该 `.so` 的 **ELF `DT_NEEDED`** 指向的随包库**必须同目录存在**（⇒ 否则 `System.loadLibrary` 直接失败 = 那个 ABI 装上就崩）；**(c)** **各 ABI 的随包库集合必须一致**（少一个就是**半成品 ABI**）。⚠️ 符号扫描改成**只读 `.dynstr`**（不再整份扫 151 MB）⇒ 又快又准。⑤ **⚠️ 一上来就抓到两件真的**：**(a)** `x86_64/libencephalon.so` 是 **10/29 的旧产物**（缺 5 个符号：`nativeExportAccount` / `nativeSetAdminToken` / `nativeSetLlmProvider` / `nativeSetModelRouting` / `nativeSetShadowApiKey`）⇒ 装上去**影子锁会静默失效**；**(b)** 那个目录**只有一片 `.so`**（缺 `libc++_shared.so` ⇒ **`dlopen` 失败 = 装上去直接崩**；也缺 `libMNN*` / `libdiffusion` / `libllm` / `libprefrontal_core_lib`）⇒ ⇒ **x86_64 模拟器从来就不是受支持配置**（仓库只入库存了 arm64 的随包库）⇒ **已把整个 `x86_64/` 目录删掉**（APK 不带它 ⇒ 那个 ABI **装不上**，而不是装了才崩）。⑥ **⚠️ 守卫当场又抓到一条活的**：arm64 那份 `.so` **缺 `nativeSetAdminToken`** ⇒ **Rust 侧（`encephalon/src/mobile/jni.rs`）已经有这个入口、Kotlin 侧已经在调它，而 jniLibs 里那份二进制还没跟上** ⇒ ⇒ **父仓 ㊶ 条那个 admin 面的修法，在这台设备上会静默失效**（Kotlin 侧照旧把 `UnsatisfiedLinkError` catch 掉、只打一行日志）⇒ ⇒ **装之前必须重编**：`encephalon/scripts/build-android.ps1` → 重打 APK ⇒ 再跑 `node scripts/check-jni-surface.mjs` 应当转绿。⚠️ 这正是「逐 ABI 查」的第二个好处：**以前只看 arm64 也一样会红**（同一个符号），但**x86_64 那两条只有逐 ABI 才看得见**。）
**Updated:** 2026-10-31 (㊶ **手机上的 admin 面（装 agent / 改 LLM 上游 / MCP 管理）是**开着的** —— 真机证实：一个**空的** `X-Admin-Token` 头就能过；而**正牌的 App 自己却是 401**（它的 admin 功能在手机上今天就是坏的）** —— 父仓 `shadow/AGENTS.md` ㊵ 条记**决定与结论**，端脑那一侧见 `telencephalon/AGENTS.md` 同日条目。① **⚠️ 真机取证**（设备 `08IHNSXOW9`，端脑面 40579，**原始 socket** 发请求 ⇒ `package:http` 可能丢掉空值头、那样测的就不是这条路了）：**不带任何头 ⇒ 401**／**空 `X-Admin-Token:` 头 ⇒ 200**（`GET /api/telencephalon/admin/agents/installed` **把已装的 agent 列出来了**）／**错的 token ⇒ 401** ⇒ ⇒ **同一台设备上任何别的 App 都能改这台手机的大脑怎么跑**：装 agent、增删启停 MCP、**把 LLM 上游指到别处**。⚠️ **比 shadow key 那个洞更大**：shadow key 护的是「这台机器是谁」，admin 面护的是「**大脑的整个控制面**」。② **⚠️ 讽刺的副作用**：**App 自己也进不去** —— `telencephalon_client.dart` 只有在用户**手动配了** `telencephalonAdminToken` 时才发 `X-Admin-Token`（`app_config_service.dart` 默认 null）⇒ ⇒ **手机上的 MCP/agent 管理功能 today 就是 401**，而攻击者用一个空头就进去了。③ **⚠️ 修法（与 shadow key 同形，三仓原子）**：**宿主生成一把独立的随机 admin token**（**不与 shadow key 共用** —— 两把钥匙两个域）⇒ 新的**纯增量 JNI 入口** ⇒ 端脑用它 ⇒ **同时交给 App 的客户端** ⇒ ⇒ **攻击面关闭，且 App 的 admin 功能顺带被修好**；**桌面端不受影响**（它本来就主动发 `X-Admin-Token`）。④ **⚠️ 顺带记一条设备端事实 —— 这条后来被查实并订正（见上面 ㊷ 条）**：**「正常启动 App 是白屏」** ⇒ ⚠️ **根因不是 App 的 bug，是装错了 APK**：那份 APK 是用 `--target=integration_test/…` 编出来的**集成测试壳**（`kernel_blob.bin` 里 `IntegrationTestWidgetsFlutterBinding` PRESENT、`package:shadow_mobile/main.dart` **ABSENT**）⇒ 入口在等测试驱动 ⇒ 屏就是白的 ⇒ **不是「既有问题」**；**用正牌入口 `lib/main.dart` 重装 ⇒ 一切正常**（UI 渲染 + 端脑起来 + 影子锁生效）。）

**Updated:** 2026-10-31 (㊵ **「端脑面上锁」在真机上差点被一份旧 `.so` 抹掉 —— Kotlin 侧那一环把 `UnsatisfiedLinkError` catch 掉了，于是**静默失效**；现在装机前就能查出「装的是不是对的那份二进制」** —— 父仓 `shadow/AGENTS.md` ㊴ 条记**决定与结论**，这一条记**移动端那一侧**。① **⚠️ 撞出来的事**：跑设备端账号导出测试 `account_export_test.dart` ⇒ **失败**（`Expected: (<401> or <403>)` / `Actual: <200>`）⇒ 端脑面**又是敞开的**（父仓 ㊳ 条刚验过是锁上的）。⇒ 根因是 `android/app/src/main/jniLibs/arm64-v8a/libencephalon.so` 被换成了一份**旧构建**（字节核验：**没有** `nativeSetShadowApiKey`、**没有** `X-Shadow-Key`）。⚠️ **归属**：那份旧 `.so` 是**并行会话故意换进去做反向验证的**（把旧 `.so` 装回去 ⇒ 断言必须变红 ⇒ 证明断言有分辨力）⇒ 11:27 已恢复 ⇒ **撞见失败的那个窗口正好落在那段时间里**；⇒ **但那个坑本身是真的** ⇒ 父仓那几道闸是对的。② **⚠️ 移动端这一侧最要紧的一环**：`EncephalonRuntime.setShadowApiKey()` 把 `UnsatisfiedLinkError` **catch 掉并只打一行日志** ⇒ 旧 `.so`（少这个方法）下**钥匙送不到端脑** ⇒ `MainActivity` 照常 `runtime.start(...)` ⇒ **端脑起来了、但没设上钥匙** ⇒ 端脑面敞开 ⇒ **App 一切正常、零报错**。⚠️ 这就是「**纯增量** JNI 入口（不动 `nativeStart` 的 ABI）」的**代价**：兼容性买到了（不会崩），**上锁却会静默失效**。⇒ 结论：**「端脑面上没上锁」不能靠「我调了 `setShadowApiKey`」来认定**，必须**查那份二进制**。③ **⚠️ `ShadowKey.kt` 的 `RELATIVE_PATH` 必须是 `"shadow.key"`**（与 `files/` 同级、与 `identity/account.key` 同级）—— 我改过一次（原来写的是 `"shadow/shadow.key"`）⇒ 它必须与集成测试 `readShadowKey()` 读的那个路径**逐字一致**，否则上锁在测试里**看不见**（会误判成「端脑面还开着」）。④ **两条设备端测试的分工（两条都得留着）**：`shadow_key_test.dart`（**门本身**，5 条：不带 key ⇒ 401 / 错 key ⇒ 401 / 对 key ⇒ 200 / 不带 key `POST /shadow/v1/identity` ⇒ 401 **且身份一字未变** / App 自己的客户端带 key 能读身份）+ `account_export_test.dart`（**导出 + 顺带验门**）⇒ ⚠️ **后者今天真的抓到了一次回归**（它先撞上「不带 key 应当被拒」那条）⇒ 它的价值不是「验导出」，是**兜底**。⑤ **⚠️ 装机前必查**：**APK 内 `lib/arm64-v8a/libencephalon.so` 的 sha 必须与 jniLibs 那份逐字节相同**（本轮实测 `abbfd1ed…`）—— 否则装上去的是另一份二进制，而 Kotlin **不会报错**。⇒ 产物级守卫已加在父仓 `scripts/check-jni-surface.mjs`（Kotlin ↔ 宿主直测的 Java 替身 ↔ 打包那份 `.so` 的符号核验），接在 `scripts/check-cross-client.mjs` 统一入口下。⑥ **⚠️ `flutter test integration_test` 会卸载 App** ⇒ `files/`（含 `identity/account.key`、`shadow.key`、`device.id`）**全没** ⇒ **设备人格会变**；要取设备上的东西用 `flutter run --target=integration_test/…`（装完不卸载）。⑦ **⚠️ 端口每次启动都变** ⇒ 从 logcat 读 `✅ Encephalon started on port <neuron> (agent surface: <端脑面>)`；`adb forward` 要跟着改，且**遗留项里混着别的服务**（`0xA61D`=42525 那个**不是**端脑面）。⑧ **剩余缺口（下一档）**：**admin 面在手机上也敞开**（`/api/telencephalon/admin/*` 无鉴权）；**neuron 面绑 `0.0.0.0`** ⇒ 同网段可达；**移动端仍然够不着海马体** ⇒ 「两端读写同一份记忆」在手机上目前只能验到「**租户选对了**」。)

**Updated:** 2026-10-31 (㊴ **手机上的端脑面：`/shadow/v1/` 那一扇门终于关上了 —— 宿主生成钥匙，端脑守门、客户端敲门（⚠️ 同一张面上其余 router 仍然开着）** —— 承 ㊲/㊱ 条那个「**手机上的端脑面要加 shadow key**」的欠账，**这一条把它做完了**（**三仓原子**：端脑 `telencephalon` / 大脑 `encephalon` / 移动端本仓）。① **⚠️ 先把「洞」说清楚**：**Android 进程设不了环境变量**（进程环境由 zygote 决定、宿主注入不了）⇒ 手机上的端脑**没有配置文件** ⇒ `telencephalon.shadow.api_key` 取默认 `""` ⇒ `require_shadow_key` **全部放行** ⇒ **同一台设备上任何别的 App 都能打整张 `/shadow/v1/` 面**，包括 **`POST /shadow/v1/identity`**（导入账号 ⇒ **换掉「这台机器是谁」** ⇒ 记忆改写进另一个人格、旧人格的记忆「看起来消失了」、**且不报错**）。⚠️ **这与桌面不一样**：桌面端有配置文件、有 key ⇒ 那张面受保护。⚠️ **这不是本轮引入的**（㊱ 条那会儿手机端脑就长这样），但它**顶着**「知道当前是谁」这件事 ⇒ 该修。② **钥匙归宿主**：新增 `ShadowKey.kt`（32 字节 `SecureRandom` → base64url → 存 `<filesDir>/shadow.key`，**仅本人读写**）—— **同一份**同时给端脑（**守门**）与 App 自己的客户端（**敲门**）。⚠️ **端脑自己拿一半 = 自锁**（App 连不上自己的大脑 ⇒ 身份解析**静默**退回 `default` 桶 ⇒ **不报错**，比敞开更糟）⇒ 这条必须**三仓原子**落地，不能只改一半。③ **⚠️ 顺序铁律**：Kotlin 侧 **先 `setShadowApiKey` 再 `start`**（Rust 侧是在 start 的时候读这个槽位的）；Dart 侧 **先 `setApiKey` 再 `setBaseUrl`** —— 反了就有一个「指着新地址、却还没带钥匙」的窗口 ⇒ 那个窗口里的请求会 **401**，而 **401 比 connection refused 难查得多**。④ **⚠️ 钥匙的边界**：它是**宿主与自己客户端之间的门闩**，**不是用户凭证**、**不出设备**、**绝不进日志**（Kotlin 只说「已设」不说是什么；Dart 只记「已设/无」）⇒ 它与**账号密钥**（`identity/account.key` = **身份本身**）是两回事，轮换节奏也不同。⑤ **⚠️ 降级路径是「敞开」而不是「报错」**：旧 `.so` 里没有 `nativeSetShadowApiKey` ⇒ Kotlin 抛 `UnsatisfiedLinkError` ⇒ 被接住 ⇒ **钥匙送不到端脑** ⇒ 端脑面保持敞开（= 今天的行为）⇒ **不会把 App 自己锁在外面**。⚠️ 这处「失败长得像成功」是**故意的**（宁可敞开，不要自锁）—— 但它也意味着「**装上了 ≠ 锁上了**」⇒ 所以才有下面那条设备端测试。⑥ **✅ 真机复验完成（设备 `08IHNSXOW9` / RK3566 / Android 11 / arm64-v8a）**：`.so` 重编 **5m18s**（213.1 → strip 后 **151.5 MB**）⇒ **字节核验**：`Java_com_ibloc_shadow_EncephalonRuntime_nativeSetShadowApiKey` / `shadow API key set by the host` / `x-shadow-key` **全在** ⇒ APK 打包 51s + 装机 27s ⇒ logcat **`✅ shadow key set (端脑面将要求 X-Shadow-Key)` 出现在 `✅ Encephalon started on port …` 之前**（顺序对了）⇒ **从开发机这一侧（= 别的 App 那一路）**：**不带 key ⇒ 401** / **错 key ⇒ 401** / **带对 key ⇒ 200**（拿到身份 JSON）⇒ **不带 key `POST /shadow/v1/identity` ⇒ 401**，事后复查身份 **principal / persona / device 一字未变**（换不掉「这台机器是谁」）。⑦ **新增设备端集成测试 `integration_test/shadow_key_test.dart` ⇒ 5 passed**：不带 key ⇒ 401 / 错 key ⇒ 401 / 带 key ⇒ 200 / **不带 key POST identity ⇒ 401 且身份未变** / **App 自己的客户端带 key 能读到身份**（= 没把自己锁在外面）。⑧ **⚠️⚠️ 别把这条读成「端脑面全关了」—— 只关了一扇门**：锁加在端脑仓 `shadow::router_with_store` **那一个 router** 上 ⇒ **只覆盖 `/shadow/v1/*`**。而端脑面（`telencephalon::api::router`）是**约 30 张 router 合并**出来的 ⇒ **其余全部仍然对同机任意进程敞开** —— 包括 **`/api/telencephalon/lobes/{name}`（叶区注册 ⇒ 别的 App 能往你的大脑里塞一个它自己的叶区）**、**`wasm_install` / `wasm_route`**、**`agent_management` / `agents_registry`**、**`mcp_admin`**、**`test_reset`**、**`subsystem_token_admin`**、**`llm_configure`**、**`a2a_gateway`**、以及 **neuron / thalamus 公共面**。⚠️ **其中几项比「换掉身份」更危险**（叶区注册 / WASM 安装 = 往模型面前塞一条自己写的路）⇒ **这一扇门只堵死了「我是谁」这条最要命的路，不是把整台机器围起来了**。⚠️ **为什么本轮不接着做**：把 `require_shadow_key` 从「shadow 那一个 router」提到「整张面」会**同时改变桌面端的行为**（桌面那张面走同一个 `api::router`）⇒ 那是**跨端行为变更**、边界要单独定 ⇒ 不该在这一档顺手做掉。⚠️ **下一档真要动这张面的话，先看这两个地雷**：① **`PrefrontalClient` 内部自己 new 了一个不带钥匙的 `TelencephalonClient`**（`prefrontal_client.dart:1621`，只在没显式传 client 时）⇒ 它 `listFlows()` 打的是 `/api/telencephalon/flows`（**今天不受锁管**）⇒ **一旦把锁提到整张面，它会第一个 401**；② **`defaultTelencephalonClient` 是全局单例**（`telencephalon_client.dart:1383`）⇒ 好处是 App 里所有走 `telencephalonClientProvider` 的调用**共用同一把钥匙**（`_pointClientsAtAgentSurface` 设一次就够），坏处是**谁都能改它** —— 例如 `_restoreExternalEndpoint()` 会把它清成 `null`（那是有意的：外部端脑用它自己的钥匙）。⑨ **⚠️ 还欠的**：**neuron 面仍绑 `0.0.0.0`**（推理入口**同网段可达**）—— 那是另一张面、另一件事，本轮**没动**；**上面 ⑧ 那张清单**；**签发侧接线**（`src/acl/` + `credential_signer.rs`）仍**未动**；**移动端仍然够不着海马体**（等「网络上海马体地址」定下来）。

**Updated:** 2026-10-31 (㊳ **移动端在真机上「不知道自己是谁」—— 解析只跑一次、失败就没有下一次 ⇒ 租户永远停在 `default`** —— 父仓 `shadow/AGENTS.md` ㊲ 条记根因与修法，本条只记**移动端这一侧**。① **症状**：端脑那边 `GET /shadow/v1/identity` **答得好好的**（`persona-…` / `principal:…`），而 App 的身份页显示「**背后没有人**」、记忆桶 `default`。⚠️ **不是端脑的问题，是客户端只问了一次**：`resolve()` 全 App **只被调过一次**（`main.dart` 启动那一次）⇒ 冷启动时大脑要**十几秒**才起得来（抽资源 + 加载 150MB 的 `.so` + boot 端脑面），而单次解析有 **15 秒上界** ⇒ **第一次大概率超时** ⇒ 而 `IdentityNotifier` 失败时**故意不**标记 resolved（注释：「下次还会再试」）—— **根本没有下次**。② **后果不是页面难看**：客户端按 `default` 桶读写，端脑按**账号人格桶**写 ⇒ **两边的数据不在同一个桶里** ⇒ 「两端读写同一份记忆」在手机上**其实没成立**，**且哪儿都不报错**。③ **修法**：`IdentityNotifier.resolveWithRetry()`（失败就再来一次，**有上界**：3 次 × 15s + 间隔）⇒ 把「下次还会再试」兑现；`main.dart` 改用它；**身份页 `initState` 再问一次**（这一页是「我是谁」的唯一真相出口 ⇒ 进去就重问 ⇒ 用户有自救手段）。⚠️ **迁移跟着走才对**：目标桶取 `state.tenantId`，解析失败时是 `default` ⇒ `migrateLegacyTenant` 返回 `target-is-default` 且**不写标记** ⇒ 以后解析成功了还能搬 ⇒ 所以**解析成功之后**再迁移，桶就是对的。④ **验证**：新增**设备端集成测试** `integration_test/identity_resolution_test.dart`（按冷启动真实顺序：大脑没起来 ⇒ `default`；大脑起来 ⇒ 走 App 自己那条路 ⇒ 租户落在**账号人格桶**）；Dart 单测 +2（「大脑后来才起来 ⇒ 解析自己会重试并切过去」/「一直连不上 ⇒ 有上界」）。⑤ **顺带修掉一条会带偏人的日志**：`EncephalonRuntime.kt` 里 8 处 `UnsatisfiedLinkError` 都写着「Encephalon .so not loaded」—— 但 `.so` **常常是加载了的**，缺的是**方法**（旧版 `.so`）⇒ 改成「native method missing — .so not loaded, or an old .so without this method」。⚠️ 并行会话就是被这句带偏的。⑥ **手机上的端脑面已经上锁了**（并行会话里做杏仁核那条拿的；父仓 `shadow/AGENTS.md` ㊲ 条 ⑥ 记实现与验证）：宿主生成钥匙 → 写 `<filesDir>/shadow.key` → 经 `nativeSetShadowApiKey` 递进端脑（**没动 `nativeStart` 的签名** ⇒ 旧 `.so` 与新 Kotlin 能共存 ⇒ App 不会把自己锁在外面）⇒ 客户端侧在 `setBaseUrl` **之前** `setApiKey` ⇒ 没有「指着新地址却还没带钥匙」的窗口。⚠️ **代价**：这是 **fail-open** —— 钥匙送不到端脑（旧 `.so`）时端脑面保持敞开 ⇒ 「锁上了」依赖 `.so` 是新版 ⇒ 装机必须 `.so` 与 APK 同一批。**验证（上锁后，真机）**：不带 key ⇒ 401 / 错 key ⇒ 401 / 对 key ⇒ 200 / **不带 key `POST /shadow/v1/identity` ⇒ 401 且身份一字未变**；**App 自己那条路** ⇒ 租户仍落在**账号人格桶**（不是 `default`）。⚠️ 移动端**仍然够不着海马体** ⇒ 「租户选对了」已可验，**读写互通**要等海马体地址。) ⑦ **⚠️ 一个会让人找错方向的报错形状**：`flutter test integration_test/…` 里如果 **Dart 编译不过**，冒出来的是「**Gradle task assembleDebug failed with exit code 1**」—— **不是 Dart 报错**（因为 App 的 Dart 是在 Gradle 里编的）⇒ 看到这句要去翻 **Gradle 的完整输出**；直接 `flutter build apk --debug --target=integration_test/<file>.dart` 能立刻看到 Dart 那几行（本轮就是这么定位到一个变量重名的）。⑧ **⚠️ 机器级的坑：C: 盘会被 Rust 的 target 目录吃光** —— 本轮实测：`telencephalon/target/debug` **302 GB** + `encephalon/target/debug` **125 GB**（Rust 的 debug 产物带 candle，链接一次就是几十 GB）⇒ 盘只剩 **~6 GB** 时，**Gradle 会以「磁盘满」的形式失败**（`BUILD FAILED`，报错指向 Kotlin 编译器，跟磁盘毫无关系 ⇒ 极难定位）。⚠️ **别在别人的在飞构建上 `cargo clean`**（target 目录里就是人家的活）⇒ 手头这轮 Rust 做完就清。
**Updated:** 2026-10-31 (㊂ **移动端的导出通道在真机上跑通了 —— 三方对账：端脑自报 / 密钥文件 / 导出返回值** —— 父仓 `shadow/AGENTS.md` ㊁ 条记整体结论与那条**安全发现**，本条只记**移动端这一侧**。① **新增设备端集成测试** `integration_test/account_export_test.dart`（用 `flutter test integration_test/… -d <设备>` 在**真机**上跑）：走**真实的 MethodChannel → JNI → Rust**，然后对三件事 —— **端脑自报的身份**（`GET /shadow/v1/identity`，问的是 App 进程内那张端脑面）、**端脑写记忆时读的那份密钥文件**（`<filesDir>/identity/account.key`）、**导出通道的返回值**。⚠️ 三者必须**全等**：导出与密钥文件不同 ⇒ 导出了另一个账号（导入后是另一个人、记忆分叉、**且不报错**）；导出派生的人格与端脑自报的不同 ⇒ 那串码根本不是「这个人」。② **⚠️ Dart 侧那套派生是「独立实现」**（`SHA256(domain || 0x00 || key)`，域分隔符 `shadow/persona/v1` / `shadow/principal/v1` 与端脑**逐字节**一致）—— 故意不抄 Rust：两边算出同一个人格，才说明「导出的码」真的是「端脑说的那个人」；同一份代码算两遍只能证明代码没坏。③ **⚠️ `getApplicationSupportDirectory()` 在 Android 上就是 `context.getFilesDir()`**（`path_provider_android` 的 `getApplicationSupportPath`）—— 端脑的身份目录正挂在它下面；`getTemporaryDirectory()` 则是 `getCacheDir()`（测试把导出的码落在这儿，供开发机 `run-as` 取走）。④ **⚠️ `flutter test integration_test` 会把 App 卸载掉** ⇒ App 私有目录（含 `files/identity/`）**一起没了** ⇒ 想取回设备上的东西要用 `flutter run --target=integration_test/…`（**装完不卸载**），再 `adb shell run-as com.ibloc.shadow cat cache/exported_account.txt`。⑤ **⚠️ 端脑的端口每次启动都变**（neuron / 端脑面各一个随机端口）⇒ 真机复验**先从 logcat 读** `✅ Encephalon started on port <neuron> (agent surface: <端脑面>)`，别猜也别扫 —— ⚠️ `/proc/net/tcp` 里还有**别的**监听（`0xA61D`=42525 是 App 里另一个服务，**不是端脑面**），打错端口会得到一个**误导性**的 403。⑥ **⚠️ 手机上的端脑面是**开着**的（不需要 shadow key）** —— Android 进程**没法设环境变量** ⇒ 端脑在手机上**没有配置文件** ⇒ `shadow.api_key` 取默认 `""` ⇒ **开发模式，所有 shadow 请求放行** ⇒ 本机任意进程（包括**手机上别的 App**）都能打这张面，**包括 `POST /shadow/v1/identity`（导入账号 ⇒ 换掉「这台机器是谁」）**。⚠️ 这是**既有形状**、不是本轮引入的，但顶着「知道当前是谁」⇒ **下一轮第一件事**（父仓 ㊁ 条「还差的」有方案）。⚠️ **⚠️ 本轮已把它「演示」了一遍**：从开发机 `adb forward` 到手机端脑面，**不带任何 key** 发 `POST /shadow/v1/identity` ⇒ **200**、端脑**当场换了人**（`persona-9d924d50229348fc` → `persona-367648c3bbe30cf4`），再把原来的码发回去 ⇒ **原样恢复**（`files/identity/account.key` 逐字节回到原值）。⇒ **手机上任何别的 App 都能换掉「这台机器是谁」**（记忆改写进另一个人格、**不报错**）；**读不到密钥**（导出刻意不在 HTTP 面上）。⚠️ 顺带：**neuron 面绑的是 `0.0.0.0`** ⇒ 手机上那台「大脑」的推理入口**同网段可达**。⑦ **验证**：真机 `flutter test integration_test/account_export_test.dart -d 08IHNSXOW9` ⇒ **通过**（`flutter run --target=integration_test/…` 形态再跑一次也通过）；`flutter analyze --no-pub integration_test/account_export_test.dart` ⇒ **0 issue**；整仓 `flutter analyze --no-pub` ⇒ **0 error / 75 issues**（与基线持平、**零新增**）；`flutter test --concurrency=1` ⇒ **359 全绿**（本轮 **+0** —— 新文件在 `integration_test/` 下，单测套件不收它）。)
**Updated:** 2026-10-31 (㉝ **移动端正式支持 Android 11 + 小屏横屏不再溢出 —— 这一条全是「真机上才发现的」** —— 父仓 `shadow/AGENTS.md` ㊱ 条记决定与结论，本条只记**移动端这一侧**。① **`minSdk` 31 → 30**（`android/app/build.gradle.kts`）：复验机 `08IHNSXOW9` 是 **RK3566 / Android 11（SDK 30）**，`minSdk = 31` 时安装直接 **`INSTALL_FAILED_OLDER_SDK`** —— 上一轮只能临时降、打完包又改回去（等于没支持）。现在**正式**降到 30 ⇒ 装机 **`Success`**。⚠️ **代价**：API 30 与 31 两档都要覆盖，**以后每次装机复验都必须用 30 的包**；`build.gradle.kts` 里写了「**为什么不是 31**」的注释（Android 11 实测证据 + 用户拍板 + 两档覆盖的代价），免得下一个人又把它改回去。② **⚠️ 修掉一个既有布局缺陷**：真机 1280x720 横屏、**空会话 + 键盘弹起**时，Flutter 在屏幕上画出一行红字「**BOTTOM OVERFLOWED BY 102 PIXELS**」，空状态图标被压在输入栏上面。根因：键盘弹起后消息区（`Expanded`）被压到 **0 高**，而空状态那个 `Column` 是 `mainAxisSize: max` ⇒ 在 `Center` 的**松约束**下它取 `maxHeight`(=0) ⇒ 64(图标) + 16(间距) + 22(文字) = **102px** 正好溢出。修法 = Flutter 官方「**可滚动区里居中**」配方（`LayoutBuilder` + `SingleChildScrollView` + `ConstrainedBox(minHeight: constraints.maxHeight)`）⇒ 有空间就居中、没空间就滚动。⚠️ **不改整页可滚动** —— 那会和消息列表自己的 `ListView` 抢滚动（Flutter 经典的嵌套滚动坑），代价大于收益。③ **⚠️ 已知边界（没修，如实记着）**：键盘 **≥540px**（视口的 83%）时**输入栏本身**（自然高度 ~85px）放不下 ⇒ 仍会溢出（错误链 `Column ← LocalChatView ← Expanded ← Column`，**不是**空状态那个）⇒ 本轮不修，理由写进了测试文件注释。④ **新增回归测试** `test/widget/chat_screen_small_screen_test.dart`：真机几何 **1280x648**（720 里 72px 是系统导航栏），扫键盘 200/260/300/340/380/420/460px，断言 `takeException()` 为空。⚠️ **扫描范围到 460 为止**的依据：真机「键盘 + App 底部导航栏」合计吃掉 298 + 80 = **378px**，换算到这条测试（没泵底部导航栏）就是 380px ⇒ 扫到 460 是留了两成余量。**反向验证**：撤掉修复 ⇒ 420px/460px 两条**当场变红**（报 5px / 45px 溢出）⇒ 确认这条测试真在断言、不是摆设。⑤ **⚠️ 真机级反向验证（不只靠单测）**：旧版布局**重打 APK 装机** ⇒ 同一台机同样操作 ⇒ **红字溢出条回来、图标压到输入框上**；修复版 ⇒ 屏幕干净 ⇒ 证明「真机上没报错」是**真阴性**不是**假阴性**。⚠️ **已排除的假设：布局溢出不进 logcat** —— 它只被**画在屏幕上**，`adb logcat` 里一条错误都没有 ⇒ **真机复验布局必须截图**。⑥ **验证**：`flutter test --concurrency=1` **359 全绿**（本轮 **+7**）；`flutter analyze --no-pub` **0 error / 75 issues**（与基线持平、零新增）；真机：装机 `Success`、端脑起得来、**同回合续说 PASS**（`tool_call → 回传 → delta "MOCK-OK" → done`，3 事件 96ms）。⑦ **⚠️ 真机脚手架事实（别再踩）**：**端脑端口是 App 每次启动随机分配的** —— 从 logcat 读 `✅ Encephalon started on port <neuron> (agent surface: <telencephalon>)` 再 `adb forward`；同一台机上 41379/44917 这次变成了 **43085/36265**、下一次又变 ⇒ 照抄旧端口必定 404。⚠️ **装完包别急着截图**：首启要抽 Flutter 资源 + 加载 150MB 的 `.so`，本机实测 **App 起来要 ~30 秒**，太早截图只会拍到一张白屏。）
**Updated:** 2026-10-31 (㉜ **移动端能导出账号了 —— 「同一个人」终于能跨设备搬过去（JNI 通道 + 身份页）** —— 承 ㉘ 条 ③ 记的「导出还没做 ⇒ 需要一条 JNI 通道 ⇒ 下一轮」，本轮把它补上；父仓 `shadow/AGENTS.md` ㉟ 条记整体形状，本条只记**移动端这一侧**。① **新增 JNI 通道**（`encephalon` 仓）：`nativeExportAccount(dataDir, output, outputLen): Int` —— Rust 侧 `encephalon_mobile_export_account(data_dir)` 读**端脑进程里那个账号**（`process_account()`）⇒ 导出的就是「这台机器现在是谁」。⚠️ **返回字符串走 buffer 协议**（与 `nativeInfer` 同一套：写入字节数 / 需求字节数 / 负数错误码），因为账号密钥是秘密、不能直接 `new_string` 返回；**失败路径绝不把密钥打进日志**。⚠️ **不能自己 `load_or_create`**：目录里没有密钥文件时它会**随机造一个** ⇒ 导出的码导入之后是**另一个人**，而端脑还在按原来那个人写记忆 ⇒ **两边人格分叉、记忆对不上，且不报错**。② **⚠️ 导出不走端脑的 HTTP 面** —— 那张面在 loopback 上，能连上它就意味着「本机任意进程」⇒ 把账号密钥放到那儿等于把身份发出去 ⇒ 导出是**宿主**的活（桌面走 Tauri 命令，移动走这条 JNI 通道）。③ **新增身份页** `lib/screens/identity_screen.dart`（路由 `/settings/identity`，挂在设置页「连接」组）：显示**人 / 人格 / 设备 / 记忆桶** + 导出 + 导入。⚠️ **导出的码默认不显示**，点了才亮出来（它不该出现在截屏、录屏或别人肩膀后面）；⚠️ **提示放在第一屏**而不是页面最底 —— ListView 是懒加载的，放最底时它可能压根没被构建（实测：消息找不到）。④ **导入之后必须强制重问端脑** —— 导入换了人 ⇒ 人格变了 ⇒ **租户也得跟着变**（`IdentityNotifier.importAccount` 内部走 `_resolveOnce` 重算并把租户落到海马体 client 上）；不重问的话这一轮还写在旧桶里。**导入失败要说话**，不能静默也不能假装成功。⑤ **service 依赖做成可选**：`IdentityNotifier` 的第三个构造参数（`EncephalonMobileService?`）可以是 null ⇒ 纯 Dart 测试里没有 MethodChannel，导出自然返回 null，而**身份解析与迁移不依赖它** ⇒ 两条路互不拖累。⑥ **验证**：`flutter test --concurrency=1` **352 全绿**（本轮 **+7**：导出/导入 3 条 + 身份页 widget 4 条）、`flutter analyze --no-pub` **0 error / 75 issues**（与基线持平、**零新增**）；**反向验证**：把「导入后强制重问」去掉 ⇒ 那条测试立刻变红（它断言 `asked == 2`）。⑦ **⚠️ 跨仓依赖提醒**：`encephalon` 仓改了 ⇒ **手机里的 `libencephalon.so` 变了** ⇒ 要重跑 `encephalon/scripts/build-android.ps1` + 重打 APK 装机，这一条 JNI 通道才真的在手机上（**真机复验仍待设备接上**）。)
**Updated:** 2026-10-30 (㉛ **移动端客户端工具的 JSON Schema —— 模型知道 `set_theme` 要吃 `color` 还是 `dark`** —— 承 ㉗ 条那条「客户端工具结果回传」的通道，本轮补上它的**前半截**：端脑发 `tool_call` 与客户端执行之间，缺了**「模型看得见工具的签名」**这一环。① **为什么必须有 schema**：没有它，模型只知道有 `set_theme` 这个工具，**不知道它要一个 `color` 还是 `dark`** ⇒ 只能瞎猜，或者干脆不调。② **⚠️ `parameters` 与界面表单的字段声明不是一回事** —— 后者描述的是**输入框**（UI 变体），前者描述的是**参数**（**JSON Schema**）⇒ 移动端用 `Map<String, dynamic>` 存这份 schema（**这份东西就是 JSON**，再包一层 Dart 类型只会多一次转换）。③ **⚠️ 两端同名工具必须导出同样的内容** —— 否则同一个模型在手机上和桌面上行为不一样 ⇒ **两端测试各自断言同一份字面量**（移动 `test/unit/client_tool_registry_test.dart` / 桌面 `shadow-desktop/src/lib/__tests__/clientTools.test.ts`）⇒ **任一端漂移则该端测试立刻变红** —— 跨仓没有共享运行时，这是唯一可行的保证方式。④ **`color` 与 `dark` 都不是必填** —— 给哪个都算一次合法调用；两个都不给时工具**明确失败**（`FormatException`）而不是默默什么也不做。⑤ **线上契约**：客户端发给端脑的字段叫 **`tools`**（OpenAI function-calling 数组），**端脑今天还不认识它** ⇒ serde 默认忽略未知字段 ⇒ **带上无害** ⇒ 等端脑那侧接上，模型才知道 `set_theme` 要吃一个 `color`。⑥ **能做什么由设备决定** —— 手机没有窗口可最小化 ⇒ 两端清单本来就该不一样。⑦ **验证**：`flutter test --concurrency=1` **334 全绿**（本轮 **+5**：导出形状 / schema 字面量 / 两个都非必填 / 无 schema 时空参数表 / 空注册表）、`flutter analyze --no-pub` **0 error**（78 issues 与基线逐条一致、**零新增**）；**反向验证**：把 `dark` 的 description 改一个字 ⇒ 该端 schema 断言**立刻变红**（`+8 -1`）⇒ 确认这条测试真在断言字面量、不是摆设。⑧ **⚠️ 还差的**：端脑侧 `SendMessageRequest.tools` → 叶区 LLM 请求带 `tools` → 解析 `tool_calls` → `tool_call` 事件 这条链**还没接** ⇒ **客户端现在发出去的 `tools` 是惰性的**。)
**Updated:** 2026-10-30 (㉘ **移动端也能「知道当前是谁」了 —— 账号级身份：手机与桌面是同一个人、写进同一份记忆** —— 端脑侧的实现见 `telencephalon/AGENTS.md` 同日条目与父仓 `shadow/AGENTS.md` ㉘ 条；本条只记**移动端这一侧**。① **端脑在 App 进程里现在有账号了**：`telencephalon::boot::BuildOptions` 加 `identity_dir`，移动端传 `<filesDir>/identity`（Android **没有 `$HOME`**、进程工作目录是 `/` 不可写 ⇒ 与 `flow_dir` 同理必须显式给目录）。账号密钥派生 **principal + 默认人格** ⇒ **手机与桌面导入同一个账号后是同一个人、写进同一个人格** ⇒ 记忆互通而不是各写各的。② **新增 `TelencephalonIdentity` / `IdentityPersona`**（`lib/services/telencephalon/telencephalon_client.dart`）+ `getIdentity()` —— 读端脑的 `GET /shadow/v1/identity`（报出人 / 人格 / 设备 / 可用空间与角色）；`importAccount(code)` → `POST /shadow/v1/identity`（导入另一台设备导出的账号，**立即生效**，不用重启大脑）。端点跟着 `X-Shadow-Key` 一起受保护（`_headers()` 已经带上）。③ **⚠️ 导出还没做（只做了导入）** —— 导出要读**端脑进程里的账号文件**，而移动端端脑是**嵌在 App 进程内**的（`encephalon_mobile_start` 拿不到端脑的 `AppState` 句柄）⇒ 需要一条 JNI 通道（`encephalon_mobile_export_account()`）⇒ **下一轮**。④ **⚠️ 客户端的 `tenantId` 仍写死 `'default'`**（`lib/services/prefrontal_client.dart:9` 的 `defaultTaskTenantId`）⇒ 端脑**自己**写记忆已经按账号人格分区了，但客户端**显式声明**的租户还是 `default` ⇒ **任务看板/记忆面看到的还不是同一份**；要切得在客户端初始化时先问端脑「我是谁」再定租户（客户端侧改造，桌面端 `taskBoardDataStore` 同理）。⑤ **⚠️ 前额叶 client 还指着外部端脑**（`http://localhost:60080`，前额叶方言 `/hippocampus/api/*`）—— 嵌入式大脑挂的是**端脑方言**，两者**没有交集** ⇒ 身份这条线目前只能走 `TelencephalonClient`（端脑方言）。⑥ **⚠️ 跨仓依赖提醒**：`telencephalon`（+ `encephalon`）改了 ⇒ **手机里的 `libencephalon.so` 变了** ⇒ 要重跑 `encephalon/scripts/build-android.ps1` + 重打 APK 装机，账号级身份才真的在真机上生效（**真机复验仍待设备接上**）。⑦ **验证**：`flutter analyze` **0 error**（3 条 info 全是既有 lint，与本轮改动无关）；`flutter test --concurrency=1` **329/329 全绿**（新增 2 条：`getIdentity()` 报出人/人格/设备/可用空间与角色、`importAccount()` 导入后答回新身份；既有 327 条无回归）。
**Updated:** 2026-10-30 (㉗ **移动端两个真 bug + 端脑的接收端开了（㉖ 条那个「闭环未通」现在通了接收这一半）** —— 承 ㉖ 条的「端脑这条路由还不存在 ⇒ 回传会 404 ⇒ 闭环未通」，本轮把**端脑那一半**补上（`telencephalon` 仓新增 `POST /shadow/v1/conversations/{id}/tool-results`），顺带修掉移动端两个真 bug。① **端脑侧**：结果回传现在 **200**，并**记进会话历史**（agent 角色 + `[tool_result] ` 前缀）⇒ **下一轮**模型看得见「我调过这个工具、结果是什么」；`tool_call` 事件**现在带 `tool_call_id`**（端脑生成的 uuid）⇒ 两端客户端本来就会解析并回传，**零改动**。**⚠️ 这一档没有做到「同一条 SSE 里端脑等结果后继续输出」** —— 上游 A2A 对端自己执行工具、从不等客户端，它的回合发完 `tool_call` 就结束了 ⇒ 要「续跑」得再发一次上游调用（= 一次新的 agent 回合）或在 synapse 里补反向通道 ⇒ 单独立项。② **⚠️ 移动端 bug（a）：8 位 ARGB 色两端不一致** —— 桌面端 `parseHexColor` 把 `#AARRGGBB` 归一成 `#RRGGBB`（丢 alpha），移动端 `_parseColor` 却保留 alpha ⇒ **同一个颜色两端显示不一样**；现在移动端也丢 alpha（主题色带透明度没有意义 —— 会跟背景混色）。③ **⚠️ 移动端 bug（b）：只有工具调用、没有正文的那一轮被当成错误** —— `_sendToTelencephalon` 原来「空回复 ⇒ 抛异常」，而端脑让客户端干完活之后**可能不再说话**（那一轮就只有一次工具调用）⇒ 用户看到的是一条红横幅 + 一个红色 system 气泡，而工具卡片其实就在上面；现在「这一轮有工具调用 ⇒ 空回复不是错误」，且**不插空气泡**。④ **⚠️ 一个被测试抓出来的真洞**：工具是在**后台**跑的（执行 + 回传不阻塞 SSE 读循环），用户在它跑完之前离开页面 ⇒ notifier 已 dispose ⇒ `_upsertToolCall` / `_toolCallById` 碰 `state` ⇒ 抛「Bad state: Tried to use ChatNotifier after `dispose` was called」⇒ **整个 App 崩**；现在两处都先看 `mounted`（**读 `state` 在 dispose 之后也会抛，不只是写**）。⑤ **新增测试** `test/unit/chat_provider_tool_test.dart`（14 条）：执行成功 / args 两种形态 / 未知工具 / 回传失败 / 工具抛异常 / 只有工具调用无正文 / 等点头 / 点头 / 拒绝 / `tool_call_id` 解析 / 客户端自己合成 id —— **反向验证**：把三处修复退回去 ⇒ **4 条变红**。⑥ **⚠️ 跨仓依赖提醒**：`telencephalon` 改了 ⇒ **手机里的 `libencephalon.so` 变了** ⇒ 要重跑 `encephalon/scripts/build-android.ps1` + 重打 APK 装机，回传才真的通（**真机复验仍待设备接上**）。
**Updated:** 2026-10-30 (㉖ **移动端的「客户端工具」这一半做完了：注册表 + tool_call 卡片 + 本地执行 + 结果回传（但端脑的接收端还没上 ⇒ 闭环未通）** —— 承 ㉑ 条留的「还差三件事」里的第 3 件事（两端客户端的渲染与执行），**移动端那一半**现在落地了。① **新增 `lib/services/client_tools/client_tool_registry.dart`**：`ClientTool`（名字 / 说明 / 要不要用户点头 / 真正干活的 `execute`，**抛异常 = 执行失败**）/ `ClientToolRegistry`（工具名 → 工具）/ `ToolCallModel`（含 `ToolCallStatus`：pending / running / awaitingApproval / succeeded / failed）+ `ClientToolOutcome`。**两端各有一份注册表** —— **能做什么由设备决定**：手机没有窗口可最小化，桌面端没有麦克风权限可申请。② **内置工具**：目前只有 `set_theme`（`color` → 换主题色，`dark` → 切明暗）。主题色的两端色调由 `app_colors.dart` 的 `deriveAccentTones` 派生（与桌面端 `accent.g.ts` **同一套算法**）—— 两端算出来的明暗两端色调必须一致，否则「模型让手机换主题」换出来的颜色和桌面端对不上。③ **执行回路**（`chat_provider.dart`）：端脑只负责**点名**（工具名 + 参数），真正干活的是**这台设备**，干完再把结果回传端脑（`TelencephalonClient.reportToolResult`）—— 端脑把它喂回模型，模型才知道「主题已经换好了」，否则模型会一直等一个不来的结果。端脑点了一个这台设备不会的活 ⇒ **明确失败并回传**，不闷着不吭声。④ **⚠️ 端脑今天不携带调用 id ⇒ 客户端自己合成**（`client-tool-<序号>-<工具名>`）—— 用**单调递增的序号**而不是随机串：同一次会话里序号唯一就够，而且卡片按 id 排序时稳定（随机串会让卡片顺序看起来乱跳）。⑤ **⚠️ `args` 线上有两种形态**（端脑的 `ToolCall.args` 是 `String` ⇒ 序列化出来是 JSON 文本；有些路径传的是已经拆好的 map）⇒ `parseToolArgs` 两种都认。**认错的后果很具体**：拿到字符串还当对象用 ⇒ 参数全是空的，「把主题换成靛蓝」会退化成「换成默认色」，而且**看不出哪里错了**。⑥ **⚠️ 两端要分开显示**：工具在本地跑成了 **≠** 端脑知道了 ⇒ `ToolCallModel.reported` / `reportErrorText` 单独记，否则「本地换了主题、端脑那头模型还在等」会被看成成功。**认不出的颜色名不猜** —— 猜错一次，用户看到的主题色就和模型说的完全不是一回事，而模型以为自己成功了。⑦ **⚠️ 闭环还没通**：客户端把结果回传到 `POST /shadow/v1/conversations/{id}/tool-results`，而**端脑这条路由还不存在**（客户端代码里也写了这条提醒）⇒ 现在回传会 404 ⇒「模型自己让客户端换主题」这件事**还没真跑通**。**桌面端那一半仍是骨架**（`ToolPartRouter` / `ClientToolForm`）零消费方。**验证**：`flutter analyze` **0 error**、`flutter test` **300/300 全绿**。
# PROJECT KNOWLEDGE BASE — shadow-mobile

**Updated:** 2026-10-30 (㉕ **模型使用的最小单位改成「叶区」：全局默认 + 每叶区单独覆盖（移动端 UI 落在「设置 → 嵌入式大脑」的两张卡片）** —— 承 ㉓ 条的「大脑模型来源」只有全局一档，现在按用户的要求改成**模型的使用最小单位是叶区**：默认设本地就各叶区都走本地，默认设云端就各叶区都走云端，**单个叶区可以覆盖**（前额叶本地 / 实际执行任务的区域云端 / 颞叶本地）。**用户随后追加三条架构纠正，已按它们把边界改准**：**外部 A2A 不需要配置模型信息**（端脑只转发，对端自己管）、**WASM agent 本质上是自定义叶区 ⇒ 独立配置**、**neuron 已由大脑内嵌、端脑不重复嵌**。① **两层结构**：`BrainModelRouting` = **全局默认**（`BrainModelSource`：`local` / `cloud:<modelId>` / 没选过=自动，自动档保持旧行为）+ **per-lobe 覆盖**（`Map<叶区名, BrainModelSource>`；「不在表里」= 跟随全局，`local` = 强制本地，`cloud:<id>` = 固定那条云端）。**「跟随全局」不落表**（不进表 = 没覆盖）⇒ 表里只存显式覆盖。② **持久化**：新的 `app_settings` 键 `brain_model_routing`（JSON `{default, lobes}`），**老键 `brain_model_source` 迁移**（读出来当全局默认 + 顺手写进新键，迁移幂等）；老键**继续写**（老版本 App 读得到全局默认）。③ **UI 两张卡片**：「大脑模型来源」（= 全局默认，`RadioGroup`，本地 neuron + 各云端供应商）+「**叶区模型路由**」（每叶区一个 `DropdownButton`：跟随全局 / 本地 / 各云端，下方一行小字显示「当前：…」）。**叶区列表从端脑读**（`GET /api/telencephalon/lobes/list` → `NativeLobeInfo`），**不硬编码**叶区名 ⇒ 端脑注册了哪些原生叶区就显示哪些；读不到时给一句「读不到端脑的叶区列表」+ 刷新按钮（**带 10s 超时**，否则端脑没起来时那个卡片会永远转圈）。**列表里只有 native 叶区** —— 外部 A2A（不需要配模型信息）与 WASM（自定义叶区、独立配置）都不在这一张表里。④ **⚠️「换来源」不再重启大脑**（推翻 ㉓ 条）：端脑的 `AppState.neuron_state` 就是**活着的**那份 neuron 状态 ⇒ 远端引擎可以**运行时**注册、叶区的 `default_model` 可以随时改 ⇒ 路由是**运行时的**，改完立刻生效（`POST /api/telencephalon/lobes/models`）。**重启只在「改了供应商配置本身」时才有意义** —— 而停大脑会让正在用的会话断掉。⑤ **⚠️ 客户端下发的必须是「覆盖集合」而不是「全量有效值」**（本轮修的第二个坑）：`buildModelRoutingPayload` 的 `lobe_models` **只装显式覆盖的叶区**，`default_model` 单独带 —— 要是把每个叶区的**有效值**都发下去，「跟随全局」就被**钉死**了，改全局默认时那些叶区不会跟着变。**两个面说的是同一份 JSON**：端脑 HTTP 面（`POST /api/telencephalon/lobes/models`）与大脑 Rust 槽位（`encephalon_mobile_set_model_routing`）的字段名统一成 `providers` / `default_model` / `lobe_models`。⑥ **⚠️「覆盖指向的供应商被删了」⇒ 那个覆盖作废 ⇒ 回到跟随全局**：新增 `effectiveLobeSource`（界面显示与负载构造用**同一套**算法，否则界面显示的跟实际跑的不是一回事）。⑦ **⚠️ 两套 id**：App `models` 表的 `id` 是本地记录 id（`cloud_1735…`），**`model` 才是上游模型 id**（neuron 的注册名、叶区请求用的名字）⇒ 路由负载里写的必须是后者。⑧ **⚠️ 三个坑**：**(a)** `DropdownButton` 的 value 必须**精确匹配**某一项 —— 覆盖指向的供应商被删了时，那个 value 不在下拉项里 ⇒ 断言失败、**整个设置页崩** ⇒ 下拉值要过一遍「可选项集合」，不在就退回「跟随全局」；**(b)** `group('x', { … })` 少写 `()` ⇒ Dart 把 `{…}` 当**集合字面量** ⇒ 一串看着像大段语法错误的假报错（`Set<void> can't be assigned to void Function()` / `Function expressions can't be named` / `Expected to find ','`）；**(c)** 页面多一张卡片 ⇒ 底部的推理卡片被推出屏幕，而 `ListView` 是**懒构建**的 ⇒ 测「推理输入框」的用例得先 `dragUntilVisible` 滚过去。⑨ **验证**：`flutter analyze` **0 error**、`flutter test` **300/300 全绿**（本轮新增 3 条：负载**只装显式覆盖**的叶区、供应商被删⇒覆盖作废、`effectiveLobeSource` 两态）。端脑 `cargo test -p telencephalon --lib --no-default-features --features "flow candle"` **475 passed / 0 failed**；大脑 `cargo check --no-default-features --features mobile --lib` **通过**。⚠️ **端脑的默认 feature 现在编译不过** —— `hippocampus` 仓有**未提交改动**把 `hippocampus-server` 改挂了（**不是本轮做的**）⇒ 端脑侧测试只能跑**移动端那套 feature**（hippocampus 关掉）。⑩ **⚠️ 跨仓依赖**：端脑（`telencephalon`）与大脑（`encephalon`）都改了 ⇒ **手机里的 `libencephalon.so` 变了** ⇒ 要重跑 `encephalon/scripts/build-android.ps1` + 重打 APK 装机，per-lobe 路由才会真的在真机上生效 —— **本轮没做真机复验（手上没设备）**。⑪ **⚠️「本地」在移动端仍是个抽象选项**：neuron 里没有本地权重、App 侧也没有本地模型目录（LiteRT 已下线）⇒ 「这个叶区用本地」目前等价于「不指定模型 id，去 neuron 的 `/v1/models` 里翻一个 `llm/` 前缀的可用模型」，翻不到就 `NO_MODEL_CONFIGURED`。

**Updated:** 2026-10-30 (㉔ **第三层：移动端下线本地 LiteRT + 首页 UI 重构 —— 「所有通信都走 大脑 → 端脑 → 叶区」在移动端也真的成立了**：承 ㉓ 条，移动端的对话链路从「端脑优先 + 本地 LiteRT 兜底」改成「**只有端脑一条路**」，首页跟着重做。① **本地 LiteRT 在对话这条线上整个下线**：`ChatNotifier` 的 `_initLiteRT` / `initLitert` / `downloadModel` / `_litertEngine` / `_convertAttachmentsToLitertFormat` / `processAudioSegment` / `processAudioSegmentAndContinue` / `selectAgent` / `runLiteRTDiagnostic` 全删，`ChatState` 的 `isInitialized` / `mode` / `isLitertReady` / `downloadProgress` / `currentAgent` / `isDownloading` / `modelNotFound` 与 `ChatMode` 枚举一起没了，`ChatNotifier` 构造函数从 `(Tts, Litert, Telencephalon, {skipInit, litertReady})` 收成 `(Tts, Telencephalon, {systemPromptProvider})`，死 provider `modelManagerProvider` / `litertEngineProvider` / `modelListProvider` / `availableAgentsProvider` 一并删（**全仓零外部引用**）。② **⚠️ 端脑不通现在直接报错，不再静默回退本地**：以前 catch 住端脑异常只打一条 `_log.warning('端脑对话失败, 回退到本地模型')` 就转去本地引擎 —— 而本地引擎**从来没起来过**（`_getModelPath()` 给的是**文件**路径，Kotlin `LitertEngine.kt:160` 的 `diagnoseModelDirectory` 要的是**目录**）⇒ 静默回退只是把失败藏起来，用户看到的是一条「已就绪」的红横幅和一句永远等不来的回复；现在端脑不通就是不通，错误直接进对话流（system 消息）+ 错误横幅。③ **附件一律明确报错**：端脑那条链路（`/shadow/v1/conversations`）**只处理纯文本**，附件没有第二条路 ⇒ 任何附件（图片/相机/音频/文件）都直接报错，而且**消息不进对话流**（否则用户会以为图发出去了，其实根本没发）；新增 l10n `chatAttachmentNotAvailable`（替换掉已经不成立的 `chatImageNotAvailable`「LiteRT 图片功能暂时不可用，请等待版本更新」）+ 新增 `ChatStateL10nKey.errorAttachmentNotAvailable` 并在 `displayErrorMessage` 里接上（以前 `errorLitertInitFailed` 不在 switch 里 ⇒ 裸文件路径直出）。④ **首页三个真 bug（都有代码证据）**：(a) **AppBar 右侧恒为空** —— 三个 action 都挂在 `chatState.isInitialized || chatState.isLitertReady` 上，而 `ChatState.isInitialized` **全仓无一处设成 true**、`isLitertReady` 在移动端永不可能为真 ⇒ 「设置」页从此进不去；判据改成 `canChat`。(b) **错误横幅关不掉** —— `local_chat_view.dart` 里横幅 × 的 `onPressed` 是**空闭包**（注释写着 "This will be handled by the parent"，而父级从来没处理），`ChatNotifier.clearError()` 是**零调用方**的死方法；现在接上了。(c) **红色 system 气泡** —— 启动旁白（`_initLiteRT` 塞的那条）走 `ChatRole.system`，而 `chat_bubble.dart` 把 system 映射成 `colorScheme.errorContainer` ⇒ 首页必然挂三条红气泡；旁白随 `_initLiteRT` 一起没了，现在对话流里剩下的 system 消息**只可能是真错误**，红色是对的 ⇒ `chat_bubble.dart` **不动**。⑤ **首页删掉「本地模型下载框」**：`_showDownloadDialog` / `_waitForWifiThenDownload` / `_downloadDialogShown` / `_wifiWaitSub` 整块删（本地模型不再由客户端下载，也没有「模型不存在」这个状态可言）；连带 `test/widget/chat_screen_wifi_test.dart` 整个删（它测的就是那条已不存在的流程）。⑥ **`canChat` 保留但改成恒 true**：`425e666` 的教训正是「别拿本地引擎状态当可用性判据」—— 以前 `isInitialized || isLitertReady || mode == ChatMode.off` 在没装本地模型的设备上让输入框**整个禁用**、一条消息都发不出去；本地引擎没了这个判据没必要了，但**留着这个口**（UI 仍可直接用）。⑦ **模型管理页**：`_EngineStatusBar`（显示本地 LiteRT 引擎 ⇒ `isLitertReady` 恒假 ⇒ **永远**显示「引擎未运行」）换成 `_BrainStatusBar`（显示**嵌入式大脑**的真实状态，复用现成的 `encephalonStatus*` / `settingsEncephalonEmbedded` / `encephalonPort` 文案，**不新增 l10n**）；「本地模型」tab 整个删（本地引擎模型没有引擎会注册、`ModelSource.internalService` **全仓没有任何一处**创建过 ⇒ 两个分段永远空；而它剩下的「云端供应商」分段又和「模型商店」tab **完全重复**）⇒ 两个 tab 合成一个列表，FAB 直接开「添加云端模型」。⑧ **Agent2UI 补了常驻入口**：它以前唯一的入口是「本地模型没装好 → 下载框 → Use Agent2UI」那个逃生口，下载框下线后就**只能进不能出**了 ⇒ AppBar 加 `Icons.widgets_outlined` 按钮。⑨ **顺带修掉一个真 bug**：`GenUIAgentService.dispose()` **双重释放** —— genui 包的 `GenUiConversation.dispose()` 已经会 dispose 它持有的 `contentGenerator` 和 `a2uiMessageProcessor`，服务自己再 dispose 一遍 ⇒ `A2uiContentGenerator.dispose()` 里的 `_isProcessing.dispose()` 抛「A ValueNotifier<bool> was used after being disposed」。这个坑一直藏着是因为 Agent2UI 压根**进不去**；补了入口之后它第一次真的被 dispose 到。⑩ **删掉的死文件**（依据是**零调用方**）：`lib/litert_engine.dart`、`lib/services/model_download_service.dart`、`lib/providers/model_download_provider.dart`、`lib/widgets/chat/prefrontal_chat_view.dart`、`lib/providers/ai/prefrontal_provider.dart`。**故意留下**：`lib/providers/ai/litert_provider.dart`（`LiteRTProvider`，语音对话/智能客服还在用）、`lib/widgets/chat/mode_switcher.dart`（**它其实是语音模式入口**，不是 LiteRT 开关）、Kotlin 的 `LitertEngine.kt` 与 `com.ibloc.shadow/litert` channel（上面两个页面还要）、`lib/services/prefrontal_client.dart`（十几个页面在用）、`lib/providers/network_provider.dart` + `network_service.dart`（通用连通性工具，不是 LiteRT 专属）。⑪ **⚠️ 本轮撞上的环境坑（值得单独记一笔）**：同仓**另一个会话**（任务看板那条线，session `mvs_8bbfff99…`）在同一棵树上写文件 ⇒ 两边抢 `flutter test` 的 `build/` 与 `.dart_tool/` ⇒ 测试进程被**直接杀掉**（`exit=-1`，**没有任何错误输出**），看着像代码崩了。**排查办法**：把改动 `git diff -- <只有我的文件> | git apply` 到一个 `git worktree add --detach <dir> HEAD` 里单独跑 ⇒ **逐个文件单跑全部 exit=0**、整包 `--concurrency=1` 也全绿 ⇒ **代码没问题**。剩下的解释是**环境**：本机 16 GB 内存，当时空闲只剩 1.4~2.8 GB（Chrome / Feishu / 另一个会话的 flutter test 一起吃），`flutter_tester` 被 OOM 杀掉；等内存松一点重跑就全绿。**教训**：撞到「进程毫无输出地退出（exit=-1）」先查内存和同仓并行会话，别急着改代码。⑫ **⚠️ 还没做的**：设备上那个 **2.41 GB** 的 `gemma-4-E4B-it.litertlm` 还没清、真机首页复验还没做（等设备接上）；移动端对端脑 `tool_call` 仍然**零渲染/执行**（㉑ 条记的缺口，不在本轮范围）。
**Updated:** 2026-10-30 (㉓ **移动端任务看板改走端脑方言（原来打的是前额叶方言 + 桌面端口，手机上必然取不到）** —— 用户报「手机端任务看板任务获取失败」。① **根因两层叠加**：看板走 `PrefrontalClient.getTasks()` → 前额叶方言的 `/hippocampus/api/tasks`，而 `PrefrontalClient` 的 baseUrl 恒为 `http://localhost:60080`（**桌面 sidecar** 的端口，手机上没人监听）；**且**移动端不编本地海马体、嵌入式大脑那条面是纯端脑方言 ⇒ `/hippocampus/api/*` 一条路由都没有。② **改走端脑**：`TelencephalonClient` 新增 `listTasks` / `createTask` / `updateTaskStatus` / `confirmTask` / `deleteTask`（`/api/telencephalon/tasks*`），看板的 `TasksNotifier` 整个换源；数据在 temporal lobe 的 `TaskStore`（**进程内存，重启即丢**）。③ **⚠️ 线上形状三个坑**：`status`/`priority` 是 serde **变体名**（PascalCase：`Pending`/`InProgress`/`Completed`/`Cancelled`/`Overdue` 与 `Low`/`Medium`/`High`/`Urgent`）；时间字段 **snake_case**（`due_time`/`created_at`/`updated_at`）；**没有子步骤**（`steps` 是海马体的概念）⇒ 详情弹窗「子任务」页签改成「确认点」（`confirmation_points`），编辑弹窗只开放**状态**（端脑只给状态提供更新端点；标题/优先级仅「待确认」的任务能靠确认端点顺带改；描述与标签只在创建时写入）。「待确认」的任务在详情页有「确认任务」按钮（端脑只调度**确认过**的任务）。④ **⚠️ 写操作本来会 503**：端脑 `tasks_admin::verify_admin` 在「没配 admin key」时回 503，而**嵌入式大脑配不出 admin key**（Android 环境变量由 zygote 决定）⇒ 已改成与 `agent_management`/`test_reset` 同一套约定（空 key = 开发模式放行）。**端脑改了 ⇒ 手机的 `libencephalon.so` 变了 ⇒ 要重编 + 重打 APK**。⑤ **大脑的模型来源可显式选择**（承 ㉒ 条）：以前是「第一个云端供应商 wins」，**没法切回本地 neuron 权重**。新增 `BrainModelSource`（`local` / `cloud:<modelId>` / 没选过 = 自动，自动档保持旧行为），存新的 `app_settings` 表（SQLite v3→v4），UI 在「设置 → 嵌入式大脑」页的「大脑模型来源」卡片。**⚠️ 切换会重启大脑**（LLM 上游是 Rust 侧全局槽位，`boot` 时读一次）⇒ `applyModelSource()` = 记选择 → stop → start。⑥ **验证**：`flutter analyze` **0 error**（80 issues 全是既有风格 info）；`flutter test` **285/285 全绿**（新增 24 条）。⑦ **两个测出来才发现的坑**：**(a)** `package:http` 的 `http.Response(body, 200)` 不带 content-type 时按 **latin1** 编码响应体 ⇒ 中文被 `AsciiCodec` 拒掉（`Invalid argument (string): Contains invalid characters.`）—— mock 响应必须带 `content-type: application/json; charset=utf-8`；**(b)** `flutter test` **并行**跑多个文件、共用同一个 `shadow.db` ⇒ 真库的读会被别的文件的写锁住、永远不返回 ⇒ 大脑自动启动卡住、整个测试文件跟着挂（症状是随机文件 `did not complete`）⇒ 凡是启动大脑的测试都要把 `appSettingsRepositoryProvider` 覆盖成内存版。⑧ **⚠️ 还没做的**：端脑任务存储是**进程内存**（重启即丢），要做持久化得让端脑落盘或回到海马体（海马体在移动端不编）；任务看板目前也只支持端脑这一种来源，桌面端那条「海马体任务」分区（`CortexTaskSection`）在移动端没有对应物。)
**Updated:** 2026-10-30 (㉒ **嵌入式大脑默认启动（不再需要开关）+ 端脑「等大脑就绪」的门 —— 真机验通**：承 ㉑ 条，把「嵌入式大脑」从「设置页里一个要手动点的开关」改成「App 一起来就在跑」。① **实现落在 notifier 的 `_init()`**：它是大脑状态的唯一所有者，也掌握云端供应商的交接顺序 ⇒ `_init()` 改成「查状态 → 已在跑就接管（并把 client 指向端脑面）→ 没在跑就自动 `ensureStarted()`」；`ensureStarted()` 是**幂等**入口（已在跑直接 true；用 `_startInFlight ??= _startWithRetry()` 防并发 boot）；失败自动重试 **3 次**（2s / 4s 退避）—— App 刚起来时端口/SQLite/native 库都可能在就绪途中，一次失败不该让用户手动再点一次。`main.dart` 改用 **app 生命周期的 `ProviderContainer` + `UncontrolledProviderScope`**（不用根 widget 的 `ref.watch` —— 那会让每次大脑状态变化都重建整个 `MaterialApp.router`），`runApp` **之后**调 `ensureStarted()`（放 runApp 之后，别挡首屏）。② **⚠️ 启动顺序不能反**：必须先 `_applyCloudProvider()`（等 `modelsProvider.notifier.ready`）再 `_service.start()` —— Rust 侧 boot 时读 `llm_provider` slot 并用它 `set_default_model_for_all_lobes(model)`，顺序反了叶区就 `NO_MODEL_CONFIGURED`；真机 logcat 里 `✅ LLM provider set` **永远在** `✅ Encephalon started` **之前**。③ **管理页按钮改成上下文式**：跑着时**只显示「停止大脑」**（OutlinedButton），没在跑时才出现「启动大脑」（FilledButton）—— 它不再是常驻开关，而是**失败/手动停掉之后的恢复入口**。真机实测：运行中页面只有「停止大脑」（**没有**那个常驻的禁用开关）→ 点停 → 状态变「已停止」、端口释放、「启动大脑」出现 → 点它 → 又回到「运行中」。④ **⚠️ 真机测出来的竞态（已修）**：端脑 client 是**单例**，`setBaseUrl` 直接改它 ⇒ 大脑起来之前它指着 `TelencephalonClient.defaultBaseUrl`（`http://127.0.0.1:60080`，**移动端没人监听**）⇒ 启动期间发出的第一条消息会 connection refused。**实测时间轴**（小米 MIX 4，冷启动，`START u0` 为 t0）：Flutter 首帧 t=2.165s → Activity `Displayed` t=2.434s → **端脑面就绪 t=2.458s** ⇒ **UI 可交互到大脑就绪只有 ~25ms**，人类基本碰不到；**但大脑启动重试时窗口会拉长到 2s / 4s**（`_startWithRetry` 的退避），那时就能撞上。**修法 = 给端脑 client 加「就绪门」**：`TelencephalonClient.readinessGate`（宿主挂上来的 `Future<void> Function()`），**门挂在 `_u()` 这个「读 `_baseUrl`」的唯一收口上**，不是发请求那一步 —— 地址是发请求前拼好的，等晚了拼出来的还是那个死端口；`EncephalonMobileNotifier` 在构造时把 `waitUntilReady` 挂上去：大脑没在跑 ⇒ **拉起来再等**（这就是「默认启动，不需要开关」），用户**主动停过**（`_stoppedByUser` 标记）⇒ 立即返回（**不偷偷把用户刚停掉的大脑拉回来**，恢复得他自己点「启动大脑」），上限 15s（起不来就让请求照常失败，别把用户永远吊在「发送中」）。⑤ **⚠️ 两条既有红测试的真相（都不是 bug，是断言过时）**：(a) `test/widget/chat_screen_test.dart`「can enter text and tap send button」—— 旧断言 `expect(find.text('Hello, Shadow!'), findsNothing)` 本意是「输入框被清空」，但 `find.text` **同时匹配 `Text` 和 `EditableText`**，消息真的发出去之后这句话会作为**用户消息气泡**留在会话里 ⇒ 命中的是气泡不是输入框。那条旧断言是在「消息根本发不出去」的年代写的（`425e666` 之前 `generateResponse` 带 `mode == litert && isLitertReady` 守卫，在没有本地模型的测试环境里**直接 return**，什么都不会发生，测试也就「绿」了）⇒ 改成断言 **TextField 的 controller 为空** + **气泡存在**（后者比「找不到文本」更能证明发送成功）。(b) `test/unit/chat_provider_test.dart` 那 2 条图片/相机用例 —— 根因**不是** `setMode(litert)` 自动 `initLitert()`（构造时 `litertReady: true` ⇒ `setMode` 根本不会调 `initLitert`），而是 `425e666` 把 `generateResponseWithAttachments` 的条件**反转**了：旧规则是「本地引擎**就绪** + 有图 ⇒ 报图片不可用」，可 `_convertAttachmentsToLitertFormat` 恰恰会把图片转成 `{'image': base64}` 喂给本地引擎 —— **旧规则和那段代码自相矛盾**，`425e666` 修的是真 bug ⇒ 改成按**正确契约**断言：本地引擎**没就绪** ⇒ 报「图片不可用」；本地引擎**就绪** ⇒ 交给本地引擎、不报错。⑥ **⚠️ widget 测试的陷阱（别再踩）**：`testWidgets` 的 fake-async 区里 **sqflite ffi 开库是真实文件 I/O、永不完成** ⇒ 自动启动卡在「等模型列表就绪」、状态永远 `starting` ⇒ 解法：在 `setUpAll`（真异步区）先 `await DatabaseHelper.instance.database;` 打开一次，之后 getter 直接返回缓存实例。`pumpAndSettle()` 也不足以等 MethodChannel + SQLite 的自动启动 ⇒ 自己写 pump 循环等状态条件。⑦ **⚠️ 真机坐标的坑**：`adb shell input` 要用 **uiautomator dump 出来的真实 bounds**（输入框 `[297,2014][893,2146]` → 中心 (595,2080)；**软键盘弹起后布局上移**，发送按钮变成 `[915,1306][1047,1438]` → 中心 (981,1372)）。按截图比例换算的坐标（y=2147）**刚好落在 bounds 外** ⇒ tap 静默落空、看起来像「App 没反应」，白排查半天。⑧ **真机验通**：`am force-stop` → `am start`（**不点任何按钮**）⇒ logcat `✅ LLM provider set: http://192.168.31.147:8899/v1 model=mock-model` → `✅ Encephalon started on port 40635 (agent surface: 38713)`；端脑面 `/.well-known/agent.json` 200 + `/shadow/v1/agents` 200（**四个 native 叶区** parietal/prefrontal/temporal/occipital 全 `health_status: healthy`）、neuron 面 `/health` → `{"status":"healthy","service":"neuron"}` + `/v1/models` 24 个；从 App UI 发一条 `GATE-CHECK` → **MOCK-OK** 回显，PC 上 mock 上游收到的原始请求里 `system` = 叶区默认人设 + 会话人设拼接（1150 字符）、`user` = `GATE-CHECK` ⇒ **人设与多轮真的穿过了每一跳**。⑨ **测试基线**：本轮结束时 `flutter test` **261 passed / 0 failed**（此前 249 passed / **3 failed**），`flutter analyze --no-pub` **84 issues / 0 error**（基线 87）。**反向验证**（每条都做过）：注释掉 `_init()` 里的 `ensureStarted()` ⇒ 3 条变红；把 `generateResponseWithAttachments` 的条件退回旧的 ⇒ 3 条变红；恢复 `generateResponse` 的旧守卫 ⇒ `chat_screen_test` 变红（`Found 0 widgets`）；短路 `_u()` 里的 `_awaitReady()` ⇒ 2 条门测试变红；去掉 `_stoppedByUser` ⇒ 1 条变红。)
**Updated:** 2026-10-30 (㉑ **端脑的 `tool_call` 分支以前是死的 —— 已在真机上验通（但「模型自己调客户端工具」还没做）**：承 ⑳ 条，端脑 SSE 的 `tool_call` 是「影子给客户端换主题」那条产品线的地基，这轮查到底并修好。① **定性**：端脑的 `tool_call` 只有**外部 A2A 对端**能触发（native 叶区路径全程只产 `Delta`/`Error`）⇒ 之前它**永远不可能出现**。② **根因在 synapse**（不是端脑、也不是设备）：A2A 官方 `StreamResponse` **没有任何一类能承载工具调用**；synapse 服务端把 `ToolStart` 拍平成纯文本 `Calling tool: name(args)`、客户端又把不是失败的 `StatusUpdate` **全部丢弃** ⇒ 工具调用在线上被消灭。③ **修法**：`StatusUpdate.metadata` 开一条结构化旁路（键 `synapse_tool_event`），服务端写、客户端还原；**纯文本保留** ⇒ 老对端行为不变。反向验证：短路客户端还原 ⇒ 圆跳测试 **FAILED**（`left: 0, right: 1`）。④ **真机验通**：新增 `tool/mock_a2a_agent.mjs`（确定性 A2A 对端）→ 用 `POST /api/telencephalon/admin/agents/register` 注册进**手机**的端脑 → 手机的端脑真的发出 `event: tool_call`（`name=set_theme`、`args={"color":"#71717A"}`）。⑤ **⚠️ 移动端这边的真实缺口**：端脑会发 `tool_call` 了，但**移动端没有任何渲染/执行它的代码**（桌面端有骨架 `ToolPartRouter`/`ClientToolForm` 但也**零消费方**）⇒ 「模型让客户端换主题」这条闭环在两端都还没接上；且跑通的那个 `tool_call` 来自**外部对端**，不是模型自己决定的（叶区 `call_llm` 还没带 `tools` 字段）。⑥ **⚠️ `.so` 的跨仓依赖**：`telencephalon` 是 `synapse` 的 path 依赖 ⇒ **synapse 改了手机里的 `libencephalon.so` 就变了**，改 synapse 后必须重跑 `scripts/build-android.ps1`（4-5 min）+ 重打 APK 装机，端脑能力才会真的变。
**Updated:** 2026-10-30 (⑳ **移动端对话页根本进不了端脑链路 —— 真机上撞出来的三个洞（都修了）**：⑲ 条把链路的断点定位到「叶区 → LLM」那一跳；这轮把那一跳补上并**在真机上验到底**，顺带挖出三个洞，其中一个是**「所有通信都要走大脑 → 端脑 → 叶区」这条规则在移动端 UI 面上一直是断的**。① **LLM 供给通道（不依赖环境变量）**：neuron's remote 引擎**只认** `NEURON_REMOTE_BASE_URL` / `NEURON_REMOTE_MODELS` / `NEURON_REMOTE_API_KEY`，而 Android App 进程的环境变量由 zygote 决定、宿主注入不了（Android 10+ 连 `/proc/<pid>/environ` 都读不到）⇒ 环境变量路线在移动端是**死的**。于是走程序化注册：宿主把本地 SQLite `models` 表里 `source='cloudProvider'` 的那条推给大脑（`EncephalonRuntime.setLlmProvider` → JNI `nativeSetLlmProvider` → `encephalon_mobile_set_llm_provider` → `Embedded::boot` 里注册进 neuron 的**派发表** `state.engines.llm`）。⚠️ **注册引擎 ≠ 叶区会用它**：叶区按**模型 id** 请求，宿主还必须 `set_default_model_for_all_lobes(model)`，两件都做才会通。**端点要含 `/v1`**（neuron 拼的是 `{base_url}/chat/completions`）。**供应商配置读的是本地 `models` 表，不是 `providers_screen.dart` 那条路** —— 后者走 Prefrontal 后端（移动端已内嵌/离线），且 `ProviderInfo.fromResponse` 把 `apiKey` 丢了。② **⚠️ 产品缺口：移动端**配不出**云端供应商** —— 空状态提示写着「点击右下角添加模型」（`modelEmptyHint`），但那个按钮**根本不存在**：`_addLocalModel` / `_addCloudModel` 定义了却**零调用方** ⇒ 那句提示是骗人的，用户点了右下角什么也不会发生。补上 FAB + `_showAddModelSheet`（本地 / 云端二选一）。顺带：`ModelsNotifier` 增加 `late final ready` —— 首次加载是异步的（开库 → 扫本地模型 → 查表），宿主等它才能读模型列表，不等会误判成「用户没配供应商」。③ **⚠️ 移动端对话页永远进不了端脑链路**（真机上卡在「初始化中…」、标题是 **LiteRT**）：`ChatNotifier` 构造函数无条件调 `_initLiteRT()`，而它**一上来就把 `mode` 设成 `ChatMode.litert`** ⇒ `chat_screen.dart` 的 `isLitertMode` 恒为 true ⇒ 恒渲染 **`PrefrontalChatView`** —— 而那条视图走的是**前额叶方言**（`/api/sessions`），「改嵌大脑」之后端脑面上**根本没有这条路由** ⇒ 永远转圈。更要命的是 `generateResponse` 的守卫 `mode == litert && isLitertReady` —— 两个条件说的都是**本地** LiteRT 引擎 ⇒ **没装本地模型的设备上一条消息都发不出去**（函数直接返回），`local_chat_view.dart` 里输入框的 `enabled` 也是同一个条件 ⇒ **输入框整个是禁用的**。修法（Dart 侧）：`mode` 只在**本地引擎真的就绪**时才设成 litert（从 `_initLiteRT()` 挪到 `initLitert()` 的成功分支）；`generateResponse` / `generateResponseWithAttachments` **总是**走 `_generateLitertResponse`（它自己的语义本来就是「**先端脑、后本地**」）；新增 `ChatState.canChat` 取代「本地引擎就绪」作为输入框可用的条件。**这条的意义不止是「聊天能用」** —— 它正是「两个客户端都要维持 大脑 → 端脑 → 叶区 这条链路」在移动端 **UI 面**的兑现。④ **装机验证（真机，逐段实测）**：模型管理页加云端供应商（`mock` / `http://192.168.31.147:8899/v1` / `testkey` / `mock-model`）→ 设置 → 嵌入式大脑 → 启动大脑 ⇒ 端脑面 `127.0.0.1:38535`、neuron 面 `127.0.0.1:40315`（端口每次随机，用 `adb forward` + `ss -tln` 找）；`POST /shadow/v1/conversations/{id}/messages` → **200 `"reply":"MOCK-OK"`**；**PC 上的 mock 上游收到的原始请求**里 `system` = 叶区默认人设 + 会话人设拼接、`messages` = 4 条（上一轮 user + 上一轮 assistant + 当前轮 user）⇒ **人设与多轮都真的穿过了每一跳**。**错误信息的形状是判据**：断链 = `Failed to get models: ... (http://localhost:60080/v1/models)`（端点错）→ 命中 neuron 但无模型 = `NO_MODEL_CONFIGURED` → 引擎注册错 = `no_engine_for_model` —— 三种形状指三个不同的洞。⑤ **⚠️ UI 操作的两个坑（别再试）**：`input keyevent 111`(ESC) 与 `input keyevent 4`(BACK) 都会**直接关掉**「添加云端模型」对话框（`input text` **不会**唤起软键盘）⇒ 只能填完**直接点「添加」**；而且**软键盘弹起后对话框会上移**，字段坐标会变 —— 要按键盘弹起后的坐标填，否则 URL 会落进「模型名称」那一栏。

**Updated:** 2026-10-30 (⑲ **真机复验：设置页白屏结案 + 链路最后一跳的根因**：设备重新接上（小米 MIX 4 / `2106118C` / Android 13 / arm64-v8a / Odin+SD835），把上一条挂着的「真机未验」与「设置页正文全白」一起做完了。① **「设置页正文全白」的根因不是渲染器，是旧 APK 的代码**：设备上那个包是 **10-29 08:34** 装的，而修它的提交 `8f293a8`（引入 ShadcnUI + 升 Flutter 3.47.8，给 `GlassCard` 的 child 套 `Material(type: transparency)`）是 **12:28** —— 旧包在它之前。旧版设置页正文用 `GlassCard` 包 **`ListTile`**，而 Flutter 3.47.8 在 `ListTile` 被有背景色的祖先包裹时 debug 模式会 `FlutterError.reportError`（`list_tile.dart:1147` `_debugCheckBackgroundIsHidden`）⇒ **body 子树构建中断 ⇒ 整片正文不画**，而 AppBar / 底栏（不在那个子树里）照常显示 —— 症状与「白屏」完全吻合。**AGENTS.md 里那条「widget 测试渲染出 52 段文本」不能用来排除代码 bug**：测试跑的是 `895e668` 重构**之后**的代码，不是旧包里的代码。**已排除的三条嫌疑（都实测过，别再走一遍）**：`--ez enable-impeller false` 的 A/B **无效** —— Flutter 3.47.8 里 opt-out 已 deprecated（`shell.cc:527` 打的是「Impeller opt-out deprecated」警告），但 `flutter_main.cc:124-139` 的 `SelectedRenderingAPI` 仍会返回 `kSkiaOpenGLES` ⇒ **确实切到了 Skia**（logcat 里 `AdrenoGLES-0` = GLES 路径），而设置页**照样全白**；`pm clear` 清空应用数据后**照样全白**（不是持久化状态）；logcat 里**没有任何 Flutter 异常**（`E/flutter` 一条都没有 —— 不是构建期抛错）。**像素级测量给出的真相**：设置页正文区域 maxChannel 只有 **19/255**（卡片其实**画出来了**，只是暗色玻璃 `surfaceDarkGlass = 0x14FFFFFF`（alpha 8%）+ 边框 `borderDarkDefault = 0x1FFFFFFF`（alpha 12%）在纯黑底上肉眼不可见）—— 而任务看板页同样的卡片 maxChannel 是 250（**可见**），因为它用的是另一套更亮的 `AppColors.darkSurfaceGlass` / `darkBorder`（**两条路径用了不同的玻璃色**）。切浅色模式（`cmd uimode night no`）验证：浅色玻璃 `0xB3FFFFFF`（alpha 70%）本该很显眼，**正文依然空白** ⇒ 推翻「alpha 太低」这个假设 ⇒ 回到「子树没构建」。**重装新包后设置页完全正常**（外观组 / 主题色含新 logo「绛」色 / 玻璃强度 / 语音与辅助 / 连接组 / 高级折叠全部渲染）。② **链路真机复验的结论（三段都活着，断点精确定位在最后一跳）**：重编 `libencephalon.so`（`encephalon/scripts/build-android.ps1`，33 分钟，150.5 MB）+ 重打 APK（含 `e0ae904` 链路改造的 Dart 代码）后装到真机 ⇒ **端脑面起来了**（`files/flows` 目录的 mtime 正好是点「启动大脑」那一刻；`ss -tln` 找到随机端口，`/.well-known/agent.json` 与 `/shadow/v1/agents` 都 200，三个 native 叶区 temporal/prefrontal/parietal/occipital 都在），**neuron 的 OpenAI 面也活着**（`/health` → `{"status":"healthy"}`，`/v1/models` → 25 个模型），**端脑会话创建也成功**（`POST /shadow/v1/conversations` → 200 + RFC3339 `created_at`，正是本文件上面记的那个 wire 形状）。**但发消息断在最后一跳**，错误把根因说得很清楚：`POST /shadow/v1/conversations/{id}/messages` 与 `:stream` 都返回 **`502` / `{"error":{"code":5022,"message":"Failed to get models: error sending request for url (http://localhost:60080/v1/models)"}}`** —— 叶区仍在打 **`localhost:60080`**（那是**桌面 sidecar 的端口**，移动端上没人监听），而 neuron 的真实地址是 `127.0.0.1:<随机端口>`。③ **根因是「改了一套存储、调用读的是另一套」**（已在上游 `telencephalon` 修）：`NativeLobeRegistry` 同时持有 `inner`（`Arc<dyn NativeLobe>`，**shadow API 走这条**）与 `runtimes`（`LobeRuntime`，带 `openai_base_url`）；`reconfigure` / `point_lobes_at_neuron` 改的是**后者**，而 `build_lobe_client_with` 拿的是**前者**，且 `LobeClient::NativeWithConfig` 自己读环境变量 `TELENCEPHALON_NEURON_URL`、读不到就退回硬编码的 `http://localhost:60080` ⇒ **`point_lobes_at_neuron` 对实际调用路径完全无效**（桌面端 `cortex_http.rs:126` 用的是同一个 `reconfigure`，**所以桌面端有完全相同的 bug**）。修法：让 `LobeClient` **携带宿主配好的端点**（新增 `NativeAt(lobe, config, url)` 变体，端点取自 registry 的 runtime），环境变量只作兜底；配 2 条回归测试（端点必须真的到 client 上 / 永远不许退回那个死端口）。④ **⚠️ 移动端还差最后一环**：neuron 里 `available_count = 0`（无本地模型），而 **neuron 的所有 LLM 后端（candle / litert / mistralrs / llamacpp / remote）都靠环境变量选**（`NEURON_LLM_RUNTIME` / `NEURON_REMOTE_BASE_URL` 等），**App 进程注入不了环境变量**（Android 的 zygote 决定）⇒ **「移动端怎么给 neuron 配 LLM」是个真问题**，现有 `model_download_service.dart` 走的是 **LiteRT `.litertlm`**（Kotlin 侧），与 neuron 的 candle/gguf 是**两套引擎**、**接不上**。这是真机验完链路后暴露的下一层，不是本条能顺手解掉的。
**Updated:** 2026-10-28 (移动端「改嵌大脑」落地：嵌入式运行时换成与桌面端**同一个**大脑 `encephalon`（`libencephalon.so` 经 MethodChannel `com.ibloc.shadow/encephalon_runtime` 加载），不再是前额叶 lobe —— **两端嵌入的运行时现在一致了**。嵌入运行时内**再挂一层端脑面**（telencephalon `cortex_router`，`127.0.0.1` 随机端口），Dart 侧把端脑 client 指过去，**对话**与**会话列表**从前额叶方言迁到端脑方言；soul / tasks / memory / providers / skills / mcp / agents 列表页与语音会话模式**仍在前额叶方言**（端脑面上一条前额叶路径都没有，见根 `AGENTS.md` §「移动端 agent 面：两套「方言」与嵌入式大脑」）。移动端**不编本地海马体**（记忆走零信任网络内其它设备）⇒ Lance 退出移动端依赖图。旧的嵌入式前额叶支线（`/settings/prefrontal` + `libprefrontal_core_lib.so`）仍在，但已是**遗留**路径)
**Updated:** 2026-10-28 (收口残留的 `:8082`：移动端主链是端脑 `:60080`，但 6 处代码仍按前额叶 `:8082` 走。其中 4 处是纯端口残留（服务健康检查清单 / continue-on-desktop 手工填端点 / localPeer / 注释），改成 `:60080`；1 处（log 面板的 `/api/logs/stream`）只有前额叶有该路由，改连**本机嵌入式前额叶的真实端口**；3 处属于 **WebRTC companion 死代码**（自引用闭环、零外部引用，且 WS 路径 `/api/sessions/{id}/ws` 是前额叶专属、端脑的是 `/api/webrtc/{modality}/...`），按孤儿代码惯例整段删除并摘掉 `flutter_webrtc` 依赖)
**Updated:** 2026-10-28 (补上 **嵌入式 Prefrontal 运行时**（NDK `.so`）这条支线：MethodChannel/JNI 链路、`.so` 来源与缺失降级、以及它在整体架构里的位置 —— 移动端主链是端脑 telencephalon，嵌入支线跑的是前额叶；桌面端已升级为嵌大脑 `encephalon`，**两端嵌入的运行时目前不一致**。另：补上 `com.ibloc.shadow/prefrontal_runtime` channel（此前漏登记）)
**Updated:** 2026-09-25 (post-audit-cycle: telencephalon-centric view confirmed; port `:60080` unified; references [`2026-09-25-e2e-coverage-assessment.md`](../../docs/superpowers/architecture/2026-09-25-e2e-coverage-assessment.md))
**Project:** shadow-mobile (Layer 4 Interaction + thin on-device Engine via Kotlin Native)

> **Note (2026-07-19)**: This doc was previously framed as a "Layer 4 + Layer 2 hybrid" with 3 user-configurable modes. That framing predates **Telencephalon** (Layer 3.5). Current architecture: mobile is **primarily Layer 4** (Flutter UI); the on-device inference capability lives in the **Kotlin Native** layer (OpenAIServer.kt + LiteRT/MNN), exposed as a sidecar HTTP server on `:8085` when the user opts in. The default mobile flow routes everything through **telencephalon** (`:60080`).

## ARCHITECTURAL ROLE

Shadow-Mobile is the **Interaction Layer (Layer 4)** mobile client of the Shadow Platform. It is a **thin UI client** that talks to:

- **Agent Orchestrator (Telencephalon, Layer 3.5)** via `/api/telencephalon/*` — **primary** path; the mobile app routes most agent / flow / MCP / conversation / discovery operations through telencephalon
- **Agent Layer (Prefrontal)** via OpenAI `/v1/*` and A2A — **fallback** when telencephalon unreachable (note: `dacbe83` removed automatic fallback for `continue-on-desktop`)
- **Embedded Encephalon runtime** as an in-process NDK `.so` (`libencephalon.so`) — the **same brain** shadow-desktop embeds (`encephalon::Embedded::boot()`): thalamus + ACP 总线 + 端脑 + 单一 neuron (see §EMBEDDED ENCEPHALON RUNTIME). Its embedded **agent surface** is the telencephalon `cortex_router` on `127.0.0.1:<random>` — the **telencephalon dialect** only
- **Embedded Prefrontal runtime** as an in-process NDK `.so` — a **legacy** path (see §EMBEDDED PREFRONTAL RUNTIME). It embeds a *lobe* (prefrontal), not the brain; superseded by the embedding above
- **Local inference** via Kotlin `OpenAIServer.kt` (MNN / LiteRT bindings) on `:8085` when in **Phone-as-Engine** opt-in mode

**Reference**: `/home/ibloc/Projects/docs/superpowers/specs/2026-06-04-shadow-architecture-redesign.md`

## KEY PRINCIPLE: THIN CLIENT

The mobile app should NOT directly know about LLM/TTS/ASR internals. It only:
1. Sends user input to Agent (OpenAI `/v1/chat/completions` or A2A)
2. Receives streamed responses (SSE / WebSocket)
3. Plays TTS (via `/v1/audio/speech` response)
4. Captures mic audio (VAD-driven `audio_ws_service`)
5. Renders UI (Flutter 3.11+ with Riverpod 2.5 + GoRouter 14.8)
6. Surfaces native-platform capabilities (Android Accessibility for automation, MNN/LiteRT for on-device inference)

## OPERATING MODES (v2.8+ — post 2026-08-18)

| Mode | Path | Route | What happens |
|---|---|---|---|
| **Voice Assistant** (default) | `/voice` | mic → ASR → LLM (telencephalon or LiteRT) → TTS → shadow-esp32 USB / phone / BT | Interactive speech dialog. phone runs everything; shadow-esp32 is USB Audio sink + mic source. |
| **Live Stream** | `/livestream` | phone TTS text input → TTS → shadow-esp32 USB / phone / BT | TTS playback / read-aloud mode. shadow-esp32 is USB Audio sink only. |
| **Customer Service** | `/customer-service` | phone cellular call → shadow-esp32 USB / wired earphone | AI auto-answer phone calls. shadow-esp32 plays caller voice + AI TTS. Earphone takeover when plugged in. |

Both modes route audio via `UsbAudioRouter` (v2.5) to whichever output the user selects in the screen header:

| Output | Code | Description |
|---|---|---|
| **phone speaker** | `ShadowOutputRoute.phoneSpeaker` | Built-in speaker / wired headset |
| **BT headset** | `ShadowOutputRoute.bluetoothHeadset` | Standard Android Bluetooth; phone handles pairing |
| **shadow-esp32** | `ShadowOutputRoute.shadowEsp32` | `UsbAudioRouter.routeTo()` → `AudioManager.preferredDevice` |

The `ShadowOperationModeProvider` / `ShadowOutputRouteProvider` Riverpod state holds the current selection. A "Live" bottom-nav tab (added to `MainShell`) drives to `/livestream`; tapping the mic icon from there jumps back to `/voice`.

## PLATFORM CHANNELS (registered in `MainActivity.configureFlutterEngine`)

| Channel | Direction | Purpose |
|---|---|---|
| `com.ibloc.shadow/litert` | ⇅ | Load / infer / diagnose LiteRT model |
| `com.ibloc.shadow/engine` | ⇅ | Start/stop OpenAIServer, mDNS, auth, port config |
| `com.ibloc.shadow/tts` | ⇅ | Android TTS engine |
| `com.ibloc.shadow/accessibility` | ⇅ | Android Accessibility automation |
| `com.ibloc.shadow/mdns` | ⇅ | Discover + resolve `_shadow._tcp` services |
| `com.ibloc.shadow/mnn_logs` | ← | EventChannel: logcat streaming |
| `com.ibloc.shadow/pcm_audio` | ⇅ | Start/stop 16kHz PCM recording |
| `com.ibloc.shadow/pcm_audio_stream` | ← | EventChannel: PCM chunks to Dart |
| `com.ibloc.shadow/http_server` | ⇅ | MobileActionServer start/stop |
| `com.ibloc.shadow/engine` | ⇅ | Phone-as-Engine OpenAI server |
| `com.ibloc.shadow/ble_provision` | **v2.5** ⇅ | `provision(ssid, psk)` writes shadow-esp32 Wi-Fi creds via GATT |
| `com.ibloc.shadow/usb_audio` | **v2.5** ⇅ | `listRoutes` / `routeTo(id)` route Android audio to shadow-esp32 USB sink |
| `com.ibloc.shadow/call_state` | **v2.8** ⇅ | InCallService call events: `onCallState(idle/ringing/active/ended)`, `onEarphoneTakeover(taken)`, `setAiAutoAnswer(enabled)`, `setPreferredDevice(device)` |

> **Design note (v2.6+):** `com.ibloc.shadow/ble_provision` and `com.ibloc.shadow/usb_audio` were added in v2.5 to support the BLE provisioning flow. The `livestream_screen.dart` screen automatically calls `UsbAudioRouter.routeTo()` on initialization when it detects a connected shadow-esp32 — no explicit user-tap needed after initial provisioning. ⚠️ **2026-11-16 更新**：原句里的 `voice_conversation_screen.dart` **已删**（独立语音页先并进对话页、后整体下线）⇒ ⇒ 语音这一格现在走对话页的输入条，**没有单独的页面**去自动路由 USB 音频；`livestream_screen.dart` 仍在，但**入口已隐藏** ⇒ ⇒ 真机上那条自动路由暂时**不会被触发**（设备侧诉求另行处理）。

```
shadow-mobile/
├── pubspec.yaml                         # Flutter package (Dart SDK ^3.13.0)
├── lib/
│   ├── main.dart                        # Entry — initializes AppConfig + ModelManager + Riverpod
│   ├── litert_engine.dart               # LiteRT LM engine wrapper
│   ├── litert_model.dart                # LiteRT model metadata + load
│   ├── mnn_engine.dart                  # MNN inference engine wrapper (uses Android Kotlin/C++ bridge)
│   ├── tts_engine.dart                  # TTS pipeline
│   ├── model_manager.dart               # Model registry + lifecycle
│   ├── model_config.dart                # Model configuration types
│   ├── router/
│   │   └── app_router.dart              # GoRouter declarative routes
│   ├── agents/                          # In-process agent runtimes
│   │   ├── a2a/                         # A2A client + message + server stubs (3 files)
│   │   ├── main_agent/                  # Main chat orchestrator (prompt + tools, 3 files)
│   │   ├── mobile_action_agent/         # Android-action sub-agent (Accessibility-based, 4 files)
│   │   └── providers/                   # agent_provider (Riverpod)
│   ├── screens/                         # 19 UI pages
│   │   ├── agents_screen.dart / chat_screen.dart / conversation_screen.dart
│   │   ├── flows_screen.dart            # Browse / run telencephalon flows (Sprint 1, commit 55ffc95)
│   │   ├── group_screen.dart / mcp_screen.dart / memory_screen.dart
│   │   ├── model_management_screen.dart / model_settings_screen.dart
│   │   ├── prompt_settings_screen.dart / providers_screen.dart / settings_screen.dart
│   │   ├── setup_wizard_screen.dart     # First-run wizard (telencephalon discovery + model check)
│   │   ├── skills_screen.dart / soul_screen.dart / task_board_screen.dart
│   │   └── manage/                      # Sub-management screens
│   ├── services/                        # Wire-level + service layer (23 files)
│   │   ├── cortex/                      # cortex_client.dart — HTTP to telencephalon :60080 (dir name kept for git history)
│   │   ├── prefrontal/                  # Embedded prefrontal (.so) JNI bridge + settings page (4 files)
│   │   ├── database/                    # SQLite repositories (11 files)
│   │   ├── a2ui/                        # A2UI helpers (official a2ui_core + a2ui_flutter)
│   │   ├── audio_ws_service.dart        # WebSocket audio streaming (VAD-driven)
│   │   ├── wake_word_service.dart       # Wake-word detection
│   │   ├── accessibility_controller.dart  # Android Accessibility API bridge
│   │   ├── session_transfer_service.dart  # Cross-device session transfer
│   │   ├── soul_service.dart            # "Soul" agent persistence
│   │   ├── model_download_service.dart  # Model puller (delegates to neuron `/v1/models/pull`)
│   │   ├── mdns_discovery.dart          # `_shadow._tcp` browsing
│   │   ├── network_service.dart         # connectivity_plus wrapper
│   │   ├── group_service.dart           # mTLS group manager
│   │   ├── engine_service.dart          # Inference engine coordination
│   │   ├── log_service.dart             # Rolling file logger (mobile-side)
│   │   ├── pcm_audio_recorder.dart      # PCM mic capture
│   │   ├── video_frame_collector.dart   # Camera frame capture for multimodal
│   │   ├── agent_review_service.dart    # Agent-review flow (approve / reject draft flows)
│   │   ├── app_config_service.dart      # App-level config init
│   │   └── prefrontal_client.dart       # HTTP client to telencephalon :60080 (/v1/* shim; chat/TTS/ASR)
│   ├── providers/                       # Riverpod state (14 providers)
│   │   ├── ai/                          # AI-specific providers (model registry, embeddings)
│   │   ├── cortex_provider.dart
│   │   ├── chat_provider.dart / conversation_mode_provider.dart
│   │   ├── flow_provider.dart / a2ui_provider.dart
│   │   ├── mnn_agent_integration.dart
│   │   ├── model_download_provider.dart / engine_models_provider.dart
│   │   ├── wake_word_provider.dart / theme_provider.dart / log_provider.dart
│   │   ├── service_provider.dart / error_dialog_provider.dart
│   ├── multimodal/                      # Audio / image / file input handlers (5 files)
│   ├── models/                          # Data classes (conversations, agents, flows, etc.)
│   ├── skills/                          # Skill definitions

│   ├── theme/                           # Material 3 + glassmorphism themes
│   ├── widgets/                         # Reusable widgets
│   ├── utils/                           # Helpers (logging, formatting, etc.)
│   ├── config/                          # Build-time config
│   ├── l10n/                            # i18n strings (zh / en arb files — see i18n section)
│   └── generated/l10n/                  # Generated AppLocalizations (from arb files)
├── android/                             # Android platform code (Kotlin + C++)
│   └── app/src/main/
│       ├── kotlin/com/ibloc/shadow/
│       │   ├── MainActivity.kt          # Platform Channels registration
│       │   ├── PrefrontalAccessibilityService.kt
│       │   ├── litert/LitertEngine.kt   # Google AI Edge LiteRT
│       │   ├── mnn/                     # MNN wrapper
│       │   ├── pcm/PcmAudioRecorder.kt  # 16kHz PCM recording
│       │   ├── tts/TtsManager.kt
│       │   ├── http/MobileActionServer.kt  # HTTP server for mobile-action sub-agent
│       │   ├── OpenAIServer.kt          # Phone-as-Engine OpenAI-compat server (port 8085)
│       │   └── ...
│       └── cpp/                         # C++ JNI bridge
│           └── mnn_bridge.cpp
├── ios/                                 # iOS platform code (Swift / Objective-C)
│   └── Runner.xcodeproj/
└── assets/
    ├── models/                          # Default model catalog (small JSONs)
    └── config/                          # Default config files
```

## INBOUND PROTOCOLS (calls Telencephalon, then Prefrontal as fallback)

All HTTP calls go to standard endpoints. **No direct engine calls** — the mobile app never speaks `/v1/chat/completions` directly when telencephalon is reachable.

```dart
// LLM Chat (streaming)
POST {host}/v1/chat/completions       // via telencephalon or prefrontal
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

// Conversations (telencephalon preferred — `/shadow/v1/conversations`)
POST {host}/shadow/v1/conversations                // create
GET  {host}/shadow/v1/conversations                // list
POST {host}/shadow/v1/conversations/{id}/messages  // send (may return SSE)

// WebSocket streaming (chat)
WS {host}/api/sessions/{id}/ws

// Agent discovery
GET  {host}/.well-known/agent.json  → A2A AgentCard
```

## TELENCEPHALON-SPECIFIC ENDPOINTS (Sprint 1+2)

`lib/services/telencephalon/telencephalon_client.dart` (~814 lines after 2026-09-27 telencephalon migration) is the canonical caller for everything except chat/TTS/ASR (which still go through `prefrontal_client.dart` against the telencephalon `/v1/*` shim).

```dart
// === Health / discovery ===
Future<Map<String, dynamic>> health()                  // GET /.well-known/agent.json
Future<AgentsResponse>    listAgents()                 // GET /shadow/v1/agents
Future<Map<String, dynamic>> getAgent(String name)     // GET /shadow/v1/agents/{name}

// === Conversations (Sprint 1 — telencephalon persistence) ===
Future<Conversation> createConversation({agent, systemPrompt})  // POST /shadow/v1/conversations
Future<Conversation> getConversation(String id)                 // GET  /shadow/v1/conversations/{id}
Future<List<Conversation>> listConversations()                  // GET  /shadow/v1/conversations
Future<Conversation> importSessionAsConversation(...)           // POST session-export → conversation
Future<SendMessageResponse> sendMessage(id, req)                // POST /shadow/v1/conversations/{id}/messages

// === Flows (Sprint 1 — flows via telencephalon) ===
Future<List<FlowMeta>>      listFlows({name, tag, isDraft})      // GET    /api/flows
Future<FlowDefinition>      createFlow(FlowDefinition flow)      // POST   /api/flows
Future<FlowDefinition>      getFlow(String id)                   // GET    /api/flows/{id}
Future<FlowRunResult>       runFlow(flowIdOrName, inputs, ...)   // POST   /api/flows/{id}/run
Future<List<FlowDefinition>> listDrafts()                       // GET    /api/flows/draft
Future<FlowDefinition>      promoteDraft(draftId)                // POST   /api/flows/draft/{id}/promote
void                       rejectDraft(draftId)                 // POST   /api/flows/draft/{id}/reject

// === Admin (via shared surface with desktop) ===
// MCP / WASM / agent install / LLM description — same routes as desktop's telencephalon client
```

Mobile-specific helpers (NOT in desktop's telencephalon client):
- `importSessionAsConversation(...)` — converts a `SessionExport` JSON into a telencephalon conversation so the phone can pick up where another device left off
- **continue-on-desktop flow** (per `dacbe83`) — uses telencephalon only (no prefrontal fallback); the mobile app discovers the desktop's telencephalon endpoint and routes the chat session there

### 端脑会话的 wire 形状（别照着前额叶方言抄）

端脑的 `ConversationTurn` 在 Rust 侧是 `{ role, text, at }`，`at: DateTime<Utc>`
序列化成 **RFC3339 字符串**：

```json
{ "role": "user", "text": "hi", "at": "2026-10-29T01:23:46.123456789Z" }
```

**字段名是 `at`，不是 `timestamp`。** 前额叶方言用的才是 `timestamp`（毫秒整数）。
只认 `timestamp` 的客户端读到一条历史就会 `(json['timestamp'] as num).toInt()`
撞上 `null` → `_TypeError`，于是**会话列表页和 session transfer 的导入响应
一起崩**。`ConversationTurn.fromJson` 现在两种形状都认（见
`lib/services/telencephalon/telencephalon_client.dart`），回归测试在
`test/telencephalon_client_test.dart` 的 *conversation wire shape* 组里。

其它容易抄错的地方：

| 字段 | 端脑实际发的 | 说明 |
|---|---|---|
| `created_at` / `updated_at` | RFC3339 字符串 | `DateTime.parse` 直接能解 |
| `history[].role` | `"user"` / `"agent"` | 不是 `"assistant"` |
| `history[].at` | RFC3339 字符串 | **不是 `timestamp`** |
| `SendMessageResponse.timestamp` | 毫秒整数 | 这个**是**整数 |
| `agents[].agent_card.metadata.*` | `input_modalities` / `output_modalities` / `capabilities` | 空数组会被 `skip_serializing_if` 省略 |

端脑注册了三个 native lobe：**`temporal` / `prefrontal` / `parietal`**
（`NativeLobeRegistry::with_temporal()`）。`createConversation()` 不带 agent 时
服务端用 `CORTEX_DEFAULT_AGENT` 或 `"temporal"`。

## OUTBOUND PROTOCOLS (when Mobile is in Phone-as-Engine mode)

When the user enables **Phone-as-Engine** in Settings, the Kotlin `OpenAIServer.kt` exposes an OpenAI-compatible HTTP server on `:8085`:

```
POST /v1/chat/completions    # Delegates to LiteRT.generateContent()
GET  /v1/models              # Lists installed .litertlm files
```

This allows a desktop/Prefrontal agent to call `http://mobile.local:8085/v1/chat/completions` and use the phone's local LLM. mDNS `_shadow._tcp` advertises the service with capabilities TXT records.

## mDNS SERVICE DISCOVERY

On startup, the app browses `_shadow._tcp` services via `mdns_discovery.dart`:

```dart
// mDNS query for _shadow._tcp services
// then for each found service:
//   - GET http://host:port/.well-known/agent.json  → A2A AgentCard
//   - POST http://host:60080/api/telencephalon/agents  → register self (if user opts in)
//   - open WS ws://host:60080/api/webrtc/... for companion mode（端脑确实有这条路由，
//     但移动端 2026-10-28 把旧的 WebRTC companion 链当死代码删了，尚未接回来）
```

Persist discovered hosts in `preferences` (or SQLite via `group_service.dart`); the user can pin favourites on the Group page (`group_screen.dart`).

## COMPANION MODE (WebRTC) —— 2026-10-28 整段删除

原实现三个文件（`lib/services/webrtc_companion.dart`、`lib/services/webrtc_signaling.dart`、
`lib/providers/companion_mode_provider.dart`）**自引用闭环、零外部引用**：`companionModeProvider`
从未被任何 screen/widget 读取，`CompanionModeNotifier.start()` 从未被调用，
`telencephalon_client.webrtcSignalingUrl()` 也从未被引用 —— 整条链不可达。

而且它指向的服务已经变了：`WebRtcSignaling` 拼的是 **`/api/sessions/{id}/ws`**，那是
**Prefrontal 专属**路由（`prefrontal/src/server/routes.rs:76`）；Telencephalon 的 WS 路由是
`/api/webrtc/{modality}/sessions/{id}/ws`（`telencephalon/src/api/webrtc_route.rs:36`）。
原代码的 primary 是端脑 `:60080`、fallback 是前额叶 `:8082` —— 两边的路径都对不上。

故按「孤儿代码」惯例删除（git 历史保留），并从 `pubspec.yaml` 摘掉 `flutter_webrtc`
（它唯一的使用者就是 `webrtc_companion.dart`；摘掉后 APK 不再带 `libjingle_peerconnection_so.so`）。

要重做 Companion Mode 时：`TelencephalonClient.webrtcSignalingUrl(sessionId, modality)`
已经是正确的 URL 构造器，直接接上 `flutter_webrtc` 即可。

> 消息式 **Conversation Mode**（WebSocket 一次性语音消息，非实时）不受影响 ——
> 那条路走 `conversation_mode_provider` + `audio_ws_service.dart`，仍在。

## AGENTS (in-process)

`lib/agents/` hosts three runtimes + their providers:

| Subdir | Files | Role |
|---|---|---|
| `a2a/` | `a2a_client.dart` / `a2a_message.dart` / `a2a_server.dart` | A2A message types + client (outbound HTTP to other telencephalon / prefrontal / external) + server stub |
| `main_agent/` | `main_agent.dart` / `main_agent_prompt.dart` / `main_agent_tools.dart` | Primary chat orchestrator; system prompt + tool registry; runs on-device in Standalone mode |
| `mobile_action_agent/` | `actions.dart` / `mobile_action_agent.dart` / `mobile_actions_tools.dart` / `mobile_actions_viewmodel.dart` | Sub-agent that calls `AccessibilityController` to tap / swipe / type on Android UI elements |
| `providers/` | `agent_provider.dart` | Riverpod glue |

The `main_agent` is intentionally thin — for any non-trivial task (file ops, code edits, browser automation), it delegates to a **telencephalon flow** via `TelencephalonClient.runFlow(...)`. The `mobile_action_agent` is one of the few exceptions (it must run on-device because it touches the Android Accessibility API).

## PLATFORM CHANNELS (Flutter ↔ Kotlin)

| Channel | Purpose |
|---|---|---|
| `com.ibloc.shadow/litert` | LiteRT model load + inference |
| `com.ibloc.shadow/mnn` | MNN model load + inference |
| `com.ibloc.shadow/tts` | Android TTS engine |
| `com.ibloc.shadow/accessibility` | Android Accessibility automation |
| `com.ibloc.shadow/mdns` | Network discovery |
| `com.ibloc.shadow/mnn_logs` | Logcat streaming |
| `com.ibloc.shadow/pcm_audio` | Audio recording control |
| `com.ibloc.shadow/pcm_audio_stream` | Audio data stream (EventChannel) |
| `com.ibloc.shadow/http_server` | Mobile action server |
| `com.ibloc.shadow/prefrontal_runtime` | 嵌入式 Prefrontal 运行时（NDK `.so`）：`start` / `stop` / `isHealthy` / `getStatus` / `registerAgent` / `invokeAgent` / `startAndroidService` / `stopAndroidService` |
| `com.ibloc.shadow/encephalon_runtime` | 嵌入式 **大脑** 运行时（NDK `libencephalon.so`）：`start`（入参 `port` + `dataDir`，返回 `success` / `port` / `agentPort`）/ `stop` / `getPort` / `isHealthy` / `getStatus`（返回 `running` / `port` / `agentPort` / `healthy`）/ `infer`。**端脑面端口**看 `agentPort`：正数 = 端脑面在监听；**0 = 大脑在跑但端脑面没起来**（此时客户端不指过去）；**-2 = 大脑整个没在跑** |
| `com.ibloc.shadow/engine` | Phone-as-Engine OpenAI server: `startServer` / `stopServer` / `isServerRunning` / `getServerUrl` / `getApiKey` / `setApiKey` / `setAuthEnabled` / `getServiceName` |
| `com.ibloc.shadow/ble_provision` | **v2.5** — `provision(ssid, psk)` writes shadow-esp32 Wi-Fi creds via GATT |
| `com.ibloc.shadow/usb_audio` | **v2.5** — `listRoutes` / `routeTo(id)` route Android audio to shadow-esp32 USB sink |

## EMBEDDED PREFRONTAL RUNTIME (NDK `.so`, 2026-10-28)

手机进程内嵌一份 Prefrontal（前额叶）运行时，让 agent 能力在**没有远端服务器**时也能用。

```
Flutter → MethodChannel(com.ibloc.shadow/prefrontal_runtime)
        → PrefrontalRuntimeService (Kotlin)
        → JNI (Java_com_ibloc_shadow_PrefrontalRuntime_*)
        → libprefrontal_core_lib.so (Rust, 40MB/ABI)
        → axum mini HTTP server (127.0.0.1:<port>)
```

- **Dart 侧**：`lib/services/prefrontal/prefrontal_mobile_service.dart`（MethodChannel + HTTP 客户端）、`prefrontal_mobile_provider.dart`（Riverpod 状态）、`prefrontal_mobile_cluster_page.dart`（管理页）
- **入口**：路由 `/settings/prefrontal`，从「设置 → 嵌入式 Prefrontal」进
- **Kotlin 侧**：`android/app/src/main/kotlin/com/ibloc/shadow/PrefrontalRuntime.kt`（6 个 `external fun`）+ `PrefrontalRuntimeService.kt`
- **`.so` 不入库**：兄弟仓 [prefrontal](https://github.com/iBLOC/prefrontal) 的构建产物，按需用它的 `scripts/build-android.sh` 编，拷到 `android/app/src/main/jniLibs/<abi>/`。名字必须是 `prefrontal_core_lib`（Kotlin 侧 `System.loadLibrary("prefrontal_core_lib")`）
- **`.so` 缺失不崩**：`PrefrontalRuntime` 的 `init{}` 不重抛 `loadLibrary` 失败，各 native 调用点自己 catch `UnsatisfiedLinkError`，错误落进 `MainActivity` 已有的 `SO_NOT_LOADED` 分支

**这条支线在整体架构里的位置（重要）**：移动端**主链**是端脑 telencephalon（`:60080`，见 `engine_models_provider.dart`「Telencephalon is the single platform entry point」），prefrontal 在 HTTP 侧只是 fallback（`:8082`）。嵌入支线跑的却是**前额叶**——即 telencephalon 管的 lobe 之一，不是「大脑」本身。桌面端已经升级为嵌**大脑**（`encephalon::Embedded::boot()`）。**2026-10-28 起，移动端也改成嵌大脑了**（见下一节），这条前额叶支线降级为**遗留**路径。

## EMBEDDED ENCEPHALON RUNTIME (NDK `.so`, 2026-10-28)

手机进程内嵌的**大脑**（与桌面端同一个 `encephalon`），让 agent 能力在**没有远端服务器**时也能用。

```
Flutter → MethodChannel(com.ibloc.shadow/encephalon_runtime)
        → MainActivity (Kotlin)
        → JNI (Java_com_ibloc_shadow_EncephalonRuntime_*)
        → libencephalon.so (Rust cdylib)
        ├─ neuron 面 (127.0.0.1:<port>)     推理 / OpenAI 兼容
        └─ 端脑面 (127.0.0.1:<agentPort>)  telencephalon cortex_router
```

- **Rust 侧**：`encephalon` 仓的 `mobile` feature（`src/mobile/{mod.rs,jni.rs}`）。`MobileStack` 里同时跑 **neuron**（推理）与**端脑面**（`telencephalon::boot::build_app_state_with(..)` + `cortex_router`，`axum::serve` 绑 `127.0.0.1:0` 取随机端口）。端脑面起不来**不影响**大脑本体，只是 agent 面暂时要退回外部端脑
- **Kotlin 侧**：`android/app/src/main/kotlin/com/ibloc/shadow/EncephalonRuntime.kt`（6 个 `external fun`）+ `MainActivity.setupEncephalonRuntimeChannel()`
- **Dart 侧**：`lib/services/encephalon/encephalon_mobile_service.dart`（MethodChannel 封装）+ `encephalon_mobile_provider.dart`（Riverpod 状态）+ `encephalon_mobile_page.dart`（管理页）
- **入口**：路由 `/settings/encephalon`，从「设置 → 嵌入式大脑」进
- **`.so` 不入库**：兄弟仓 [encephalon](https://github.com/iBLOC/encephalon) 的构建产物，用它的 `scripts/build-android.ps1` 编（`-Target` 切 ABI），拷到 `android/app/src/main/jniLibs/<abi>/`。名字必须是 `encephalon`
- **`.so` 缺失不崩**：`EncephalonRuntime` 的 `init{}` 不重抛 `loadLibrary` 失败，各 native 调用点自己 catch `UnsatisfiedLinkError`，错误落进 `MainActivity` 已有的 `SO_NOT_LOADED` 分支
- **`dataDir` 必须显式给**：Android 没有 `$HOME`、进程 CWD 是 `/`（不可写），端脑的 flow（工作流）存储要写在 App 私有目录里。`start` 的 `dataDir` 参数优先，缺省回落 `filesDir?.absolutePath`
- **默认启动，不需要开关**（2026-10-30 改）：App 一起来 `EncephalonMobileNotifier._init()` 就把大脑拉起来（已在跑就接管），用户**不必**去 `/settings/encephalon` 点「启动大脑」。管理页上那个按钮**只在没在跑时出现**（失败/手动停掉之后的恢复入口），跑着时只有「停止大脑」。详见本文顶部 ㉒ 条
- **端脑 client 有「等大脑就绪」的门**：`TelencephalonClient.readinessGate` 由 `EncephalonMobileNotifier` 挂上，**门挂在 `_u()`（读 `_baseUrl` 的唯一收口）上** ⇒ 大脑起来之前发出的请求会**等**，而不是打到一个没人监听的端口上

**移动端不编本地海马体**：记忆走零信任网络内其它设备上的 hippocampus 服务 ⇒ `telencephalon` 把 `hippocampus-server` 改 optional，**Lance 退出移动端依赖图**（实测 mobile profile 构建日志里没有 `lance` crate）。代价：移动端**没有本地长期记忆**，会话只留在内存里。

**端脑面只说端脑方言**：嵌入式端脑面 = telencephalon 的 `cortex_router`，它**一条前额叶路径都没有**。所以 `PrefrontalClient`（`/api/sessions`、`/api/agents`、`/api/soul/*` …）**不能**指过去 —— 指了只会把「连接被拒」换成「404」。只有 `TelencephalonClient` 指过去，且目前只用得上 `/shadow/v1/*` 与 `/.well-known/agent.json` 两条线（对话 + 会话列表）。完整的方言对照见根 `AGENTS.md` §「移动端 agent 面：两套「方言」与嵌入式大脑」。

**验证手段**（2026-10-30 更新）：宿主 JVM 直测 `encephalon` 仓 `scripts/jni-host-test/`（**21/21 全绿**，含端脑面端口、`/.well-known/agent.json` 200、`/shadow/v1/conversations` 有响应、flow 目录落在给定 `dataDir` 下）+ Flutter 单测 **261/261 全绿**（2026-10-30 复查）+ 交叉编译 `.so` + APK 打包验收。**真机**（小米 MIX 4 / 2106118C / Android 13 / arm64-v8a）：端脑面**已经跑起来并验通**（`/.well-known/agent.json` 200、`/shadow/v1/agents` 200 且四个 native 叶区全 `healthy`、neuron 面 `/health` healthy + `/v1/models` 24 个、从 App UI 发一条消息拿到上游的 `MOCK-OK`）—— 见本文顶部 ⑲ / ⑳ / ㉒ 条与下节「真机调试清单」。

### 真机调试清单（2026-10-29）

```powershell
$adb='C:\Users\87462\AppData\Local\Android\Sdk\platform-tools\adb.exe'
& $adb devices -l                       # USB 断了就是空；Windows 侧看不到 MTP/ADB 接口就是真没插
& $adb mdns services                    # 局域网里的无线调试设备（Android 11+ 走 mDNS）
& $adb install -r -g -d '<apk>'         # MIUI 可能拦：INSTALL_FAILED_USER_RESTRICTED
& $adb shell am start -n com.ibloc.shadow/.MainActivity
& $adb exec-out screencap -p > "$env:TEMP\shot.png"
& $adb logcat -d -v brief | Select-String 'flutter|Dart'
```

- **MIUI 安装拦截**：安全中心关掉「安装监控」之后 `adb install` 才能过。`settings`/`appops`/`pm install`/`file://` 唤起安装器/`adb root`（生产版不允许）全都无效。
- **无线调试**：`adb mdns services` 里会列出 `adb-<model>/<serial> _adb._tcp <ip>:<port>`。⚠️ **同网段可能混着别人的设备** —— 2026-10-29 扫到 `192.168.31.235:5555` 是一台 `mi_lx04`（armeabi-v7a / SDK 27 / 800×480），**不是**目标机，连上后确认 `ro.product.model` / `ro.build.version.sdk` / `wm size` 再操作，别往陌生设备上装 APK。
- **✅ 移动端可以走 WiFi 调试（2026-11-01 实测）** —— 走 **`adb tcpip`** 这条路（不是 Android 11+ 的「无线调试」开关，那台机的 `settings get global adb_wifi_enabled` = **0**，没开）：

  ```powershell
  & $adb -s ee6b4832 tcpip 5555      # 需先插着 USB；设备端改跑 TCP 模式
  & $adb connect 192.168.31.85:5555   # 连上后 mDNS 里会出现 adb-ee6b4832
  & $adb devices -l                   # USB 与 WiFi 两条通道同时在线
  ```

  ⚠️ **三条纪律**：**(a)** `tcpip` **要 USB 起步**（先插一次线切模式，再拔线）；**(b)** **脚本要显式传 `-Serial 192.168.31.85:5555`** —— 三支真机脚本不传 `-Serial` 时会数设备数，**两台在线 ⇒ 直接 exit 2**；**(c)** ⚠️ **`tcpip 5555` 是明文、无 TLS、无配对** ⇒ 同网段任何人可连 ⇒ 调试完 **`adb disconnect` + `adb -s <serial> usb`** 收回。

  ✅ **实测证据**：WiFi 序列号下 `shell` / `logcat` / `forward` / `run-as` 全通；`prove-provider-doors-on-device.ps1` **13 发探针红 0 条**（三道门 + 回归全绿）；`prove-a2ui-on-device.ps1 -SkipUi` **7 条全过**（真机 A2UI 链路成立）；`flutter devices` 同时列出 `ee6b4832` 与 `192.168.31.85:5555`。
- **关掉 Impeller 做 A/B（不用重打 APK）**：`FlutterShellArgs.fromIntent` 会读 intent extra `enable-impeller`（`engine/.../FlutterShellArgs.java:57,145-151`），Flutter 3.41.4 上实测 `--enable-impeller=false` 仍能落到 Skia 分支（`flutter_main.cc:127` 的 `warn_on_impeller_opt_out` + `SelectedRenderingAPI` 的 `kSkiaOpenGLES`）：
  - ✅ **2026-10-30 在 Flutter 3.47.8 上重新实测过，这条路径仍然有效**：`flutter_main.cc:268-303` 的 `SelectedRenderingAPI` 在 `enable_impeller == false` 时跳过 Impeller 分支、落到 `kSkiaOpenGLES` ⇒ `settings.enable_impeller = false`；日志里出现 `shell.cc:527` 的 `[Action Required]: Impeller opt-out deprecated` 警告 + `AdrenoGLES-0`（GLES 路径）就是「切到 Skia 了」的证据（opt-out 虽已 deprecated，但**仍被接受**）。

  ```powershell
  & $adb shell am force-stop com.ibloc.shadow
  & $adb shell am start -n com.ibloc.shadow/.MainActivity --ez enable-impeller false
  ```

**设置页在真机上正文全白（2026-10-30 已结案 —— 根因是旧 APK，不是渲染器）**：症状是 AppBar 与底部导航正常，正文整片不绘制。**当时的推理链是错的**，实测结论如下：
- ❌ **不是 Impeller / BackdropFilter**：上面那个 `--ez enable-impeller false` 的 A/B **实测无效** —— 确实切到了 Skia（`AdrenoGLES-0`），而设置页**照样全白**。
- ❌ **不是持久化状态**：`pm clear com.ibloc.shadow` 清空应用数据后**照样全白**。
- ❌ **不是 build 异常 / ErrorWidget 吞掉**：logcat 里 `E/flutter` **一条异常都没有**（只有 MIUI 系统噪音）。
- ❌ **不是「玻璃 alpha 太低」**：像素级测量显示正文区域 maxChannel 只有 **19/255** —— 卡片其实**画出来了**，只是暗色玻璃 `surfaceDarkGlass = 0x14FFFFFF`（alpha 8%）在纯黑底上不可见；任务看板页同样卡片可见是因为它用的是**另一套更亮的** `AppColors.darkSurfaceGlass` / `darkBorder`（**两条路径用了不同的玻璃色**）。但切浅色模式（浅色玻璃 alpha 70%，本该很显眼）后**正文依然空白** ⇒ 推翻这个假设。
- ✅ **真根因：设备上的 APK 太旧**。那个包是 **10-29 08:34** 装的，而修复它的提交 `8f293a8`（引入 ShadcnUI + 升 Flutter 3.47.8，给 `GlassCard` 的 child 套一层 `Material(type: transparency)`）是 **12:28** —— 旧包在它之前。旧版设置页正文用 `GlassCard` 包 **`ListTile`**，而 Flutter 3.47.8 在 `ListTile` 被有背景色的祖先包裹时，debug 模式会 `FlutterError.reportError`（`list_tile.dart:1147` `_debugCheckBackgroundIsHidden`）⇒ **body 子树构建中断 ⇒ 整片正文不画**；AppBar / 底栏不在那个子树里，所以照常显示。**重装新包后设置页完全正常。**
- ⚠️ **教训**：当时用「widget 测试里渲染出 52 段文本」来排除代码 bug 是**无效的** —— 测试跑的是 `895e668` 重构**之后**的代码，不是旧包里的代码。**真机症状与源码不一致时，先确认真机上跑的是哪份代码。**


**Android 交叉编译探针**：`scripts/android-cross-probe/`（2026-10-28 加）。验任意 Rust crate 能否编到 `aarch64-linux-android` —— 判断「改嵌大脑」可行性的唯一硬判据。实测结论：**wasmtime 不是 blocker，synapse 能编过；第一个真 blocker 是 `rquickjs-sys` 没有 Android 绑定**（`zen-engine` → `rquickjs` → `rquickjs-sys`，只支持 14 个桌面/musl/wasm32 平台）。用法与三条修法见该目录的 `README.md`。

## MULTIMODAL INPUT

`lib/multimodal/` wraps three input channels:
- `audio_input_handler.dart` — mic capture via `record` package; PCM chunks → `pcm_audio_recorder.dart`
- `image_input_handler.dart` — `image_picker` + `camera`; feeds `video_frame_collector.dart` for streaming
- `file_input_handler.dart` — `file_picker`; uploads to telencephalon via `TelencephalonClient`

`multimodal_input_manager.dart` multiplexes these into a single inbound stream consumed by `main_agent`.

## ANDROID NATIVE (MNN + LiteRT)

`android/app/src/main/cpp/mnn_bridge.cpp` is the JNI bridge between Dart (`lib/mnn_engine.dart`) and the MNN C++ runtime. MNN is the on-device inference engine for older / lower-end devices. LiteRT (via `lib/litert_engine.dart` + `lib/litert_model.dart`) is the newer path for devices that ship Google's LiteRT-LM. The Kotlin side wraps both into a single `OpenAIServer.kt` that exposes an OpenAI-compatible `/v1/*` surface on `:8085`.

**LiteRT init timeout + model-dir diagnosis** (recent fix): previously hanging forever; now 10s timeout, calls `diagnoseModelDirectory` first, shows download dialog immediately if model missing.

## i18n

Two ARB files (auto-generated Dart bindings live in `lib/generated/l10n/`):
- `lib/l10n/app_en.arb`
- `lib/l10n/app_zh.arb`

CI runs `flutter_localization_linter` — adding a UI string to only one locale fails the build.

## CONVENTIONS

- Flutter 3.47+ with Dart SDK `^3.13.0`（CI 固定 3.47.8 / Dart 3.13.7）
- Riverpod 2.5 for state management (`flutter_riverpod`)
- GoRouter 14.8 for declarative routing (`lib/router/app_router.dart`)
- speech_to_text 7.0 for ASR fallback
- sqflite 2.3 (mobile) + sqflite_common_ffi 2.3 (desktop tests) for local persistence
- a2ui_core 0.7 + a2ui_flutter 0.3 for A2UI (official SDK)
- flutter_ai_toolkit 1.0 for chat UI primitives
- freezed_annotation + json_annotation for DTOs
- **Never** call `/v1/chat/completions` directly from a screen — always go through a provider or service
- i18n strings MUST appear in both `app_en.arb` and `app_zh.arb`
- Kotlin 1.9, NDK 27.2, Gradle 8.14, Java 17
- mTLS for secure communication (via `group_service.dart`)
- Network security config permits cleartext to `localhost` / `127.0.0.1` / `10.0.2.2` / `*.local` (dev only)

## BUILD COMMANDS

```bash
flutter pub get
flutter run                                # debug on attached device
flutter test                               # unit tests
flutter test integration_test              # integration tests
dart analyze                               # linter; 100 info-level issues as of 2026-07-19 (0 errors)
flutter build apk --release                # Android APK
flutter build appbundle --release          # Android App Bundle
flutter build ios --release --no-codesign  # iOS (unsigned; signing handled by Xcode)
flutter build web --release                # Web SPA (experimental — not the primary target)

# Trigger phone-as-Engine mode (after UI button or automatic on Engine-Only config)
adb shell am start -n com.ibloc.shadow/.MainActivity

# Discover the phone from a Linux machine
avahi-browse -rt _shadow._tcp

# Tail mobile logs
adb logcat | grep shadow
```

## BUILD TARGETS

| Target | Output | Notes |
|---|---|---|
| Android (APK / App Bundle) | `build/app/outputs/{apk,flutter-apk,bundle}/*` | Primary target; on-device MNN / LiteRT for offline inference |
| iOS | `build/ios/iphoneos/Runner.app` | Secondary target; requires Apple Developer account |
| Web (experimental) | `build/web/` | No native inference; routes everything through telencephalon or prefrontal HTTP |

## CODE HEALTH

```
$ dart analyze
100 issues found.   # 0 errors, 100 info-level (deprecation warnings + avoid_print + use_null_aware_elements)
```

No errors, no warnings — only style-level info issues (deprecated `value` / `activeColor` form-field props, stray `print()` calls in services, null-check patterns that could use `?.` shorthand).

## STATE STATUS (2026-07-19)

**Completed** ✅ (recent additions marked 🆕):
- 🆕 **Telencephalon client** (`lib/services/cortex/cortex_client.dart`, ~814 lines after 2026-09-27 migration) — wired for agents / conversations / flows / drafts / agent mirror / import-session-as-conversation; all of Sprint 1+2 surface
- 🆕 **FlowsScreen** (`lib/screens/flows_screen.dart` + commit `55ffc95`) — browse / run telencephalon flows from the phone
- 🆕 **continue-on-desktop via telencephalon only** (`dacbe83`) — chat sessions hand off to a desktop telencephalon without falling back to prefrontal
- 🆕 **telencephalon-embedded neuron+hippocampus paths** (`05aa697`) — all hardcoded URLs updated to the telencephalon-embedded model (`:60080/hippocampus/api/...`)
- **VAD-driven barge-in** via `audio_ws_service.dart` + `wake_word_service.dart`（Companion Mode 的 WebRTC 那部分已于 2026-10-28 作为死代码删除，见 §COMPANION MODE）
- **Mobile sub-agent** (`lib/agents/mobile_action_agent/`) — AccessibilityController-driven UI automation as a telencephalon-flow tool
- **A2A message types + client** (`lib/agents/a2a/`) — outbound A2A delegation to other telencephalon / prefrontal instances
- **Main agent** (`lib/agents/main_agent/`) — system prompt + tool registry; runs locally in Standalone mode
- **Multimodal input** — audio / image / file via `lib/multimodal/`, including `video_frame_collector.dart` for camera-streaming
- **Wake-word detection** — `wake_word_service.dart` for "Hey Shadow"-style invocation
- **Session transfer** — `session_transfer_service.dart` + `SessionExport` for cross-device handoff
- **Soul agent persistence** — `soul_service.dart` for user-persona state
- **Model downloader** — delegates to neuron's `/v1/models/pull` via `model_download_service.dart` + `model_download_provider.dart`
- **mDNS discovery** — `mdns_discovery.dart` for `_shadow._tcp` browsing + `group_service.dart` for mTLS trust
- **i18n** — `app_en.arb` + `app_zh.arb` with `flutter_localization_linter` enforcement
- **Database layer** — `lib/services/database/` with repositories for agents / MCP servers / skills / models
- **Agent review** — `agent_review_service.dart` for approve / reject draft flows
- **Voice conversation** — 语音是**对话页的输入模式**（`/voice` ⇒ ChatScreen ＋ conversation mode）⇒ ⇒ 独立的 `voice_conversation_screen.dart` **已于 2026-11-16 删除**
- **Phone-as-Engine mode** (`OpenAIServer.kt` on port 8085, SSE streaming, bridged to `LitertEngine` via `EngineProvider`, mDNS `_shadow._tcp` advertisement with capabilities TXT records)
- **Engine Platform Channel** `com.ibloc.shadow/engine` (startServer/stopServer/isServerRunning/getServerUrl/getApiKey/setApiKey/setAuthEnabled/getServiceName)
- **Network security config** permitting cleartext to `localhost` / `127.0.0.1` / `10.0.2.2` / `*.local` (dev only)
- **LiteRT init timeout + model-dir diagnosis** — was hanging forever; now 10s timeout, calls `diagnoseModelDirectory` first, shows download dialog immediately if model missing

**In Progress** 🔄:
- Offline-first chat — main_agent can run locally for trivial replies but anything non-trivial still requires telencephalon or neuron HTTP
- **v2.5 — shadow-esp32 BLE provisioning flow** is wired (Kotlin + Dart) but the live-streaming screen doesn't yet auto-discover a shadow-esp32 over BLE; v2.6 adds an `onAttach` hook that opens the provisioning screen when the user plugs the device in
- **v2.5 — USB Audio routing** is wired at the platform-channel level (UsbAudioRouter.kt + usb_audio_routing_service.dart); the actual `setMode(MODE_NORMAL) / isSpeakerphoneOn = false / preferredDevice` calls land in v2.6 once the live-streaming screen flips them on user-tap
- **Provisioning — security** — SSID/PSK travel over BLE cleartext in v2.5; v2.6 enables BLE bonding + MITM protection to encrypt the GATT writes

**Planned** 📋:
- Companion Mode (WebRTC) 重做 —— 原实现已作为死代码删除（见 §COMPANION MODE）；重做时直接用 `TelencephalonClient.webrtcSignalingUrl()`
- Hot reload of telencephalon flows into the FlowsScreen without app restart (currently requires re-fetch via `flow_provider`)
- Voice wake word integration hardening
- ESP32 / hardware device pairing (per `2026-06-04-shadow-architecture-redesign.md` Phase 6)
- Voice cloning on mobile (per platform-wide v0.9+ backlog)
- ~~A2UI streaming on mobile~~ — **DONE** (official a2ui_core 0.7 + a2ui_flutter 0.3; widgets wired)
- Battery-aware inference scheduling (throttle MNN / LiteRT when device is unplugged or below 20% battery)
- ~~Prefrontal mobile (as library, not server) via Tauri embedding or FFI~~ — **DONE as A2A** (`c5812a3`); FFI scaffolding removed

## RELATED PROJECTS

| Project | Path | Role |
|---|---|---|
| Shadow umbrella | `https://github.com/iBLOC/shadow` | Container for mobile + desktop |
| Shadow-Desktop | `https://github.com/iBLOC/shadow/shadow-desktop` | Sibling Layer 4 client (Tauri + React) |
| Prefrontal | `https://github.com/iBLOC/prefrontal` | Layer 3 (Agent) — used as fallback when telencephalon unavailable |
| **Telencephalon** | `https://github.com/iBLOC/telencephalon` | **Layer 3.5 (Orchestrator) — primary HTTP target** |
| Hippocampus | `https://github.com/iBLOC/hippocampus` | Layer 0 (Memory) — reached via telencephalon on `:60080/hippocampus` |
| neuron | [github.com/ibloc/neuron](https://github.com/ibloc/neuron) | Layer 2 (Engine) — on-device MNN / LiteRT, plus remote `:8085` HTTP |
| Resonance | `https://github.com/iBLOC/resonance` | Layer 5 (Cross-user orchestration) — discovered via mDNS but mobile does not currently push tasks |

## ENVIRONMENT VARIABLES (mobile build-time)

```bash
# Optional — only needed when targeting a specific telencephalon / prefrontal in dev
# ⚠️ 2026-11-05：这里**曾经**是一个拼错的端脑地址变量（TELE_ULR —— TELE_URL 的字母换位）
#    ⇒ ⇒ 而且**全仓没有任何读者**：移动端的端脑地址走应用配置文件里的 telencephalonBaseUrl
#    （lib/services/app_config_service.dart ⇒ 默认 http://127.0.0.1:60080）
#    ⇒ ⇒ 它**不是**环境变量 ⇒ ⇒ 已删（生产默认走 mDNS 发现；端口 2026-09 统一为 :60080，此前是 :8443）
export PREFRONTAL_HOST="http://localhost:8082"     # fallback only — `dacbe83` removed automatic fallback

# Model download defaults
export NEURON_DEFAULT_SOURCE="modelscope"           # mobile's `model_download_provider.dart` defaults to ModelScope
export HF_TOKEN="..."                                # for gated HuggingFace repos
export MODELSCOPE_TOKEN="..."                       # for gated ModelScope repos
```

## E2E COVERAGE (audit 2026-09-25)

Per [`2026-09-25-e2e-coverage-assessment.md`](../../docs/superpowers/architecture/2026-09-25-e2e-coverage-assessment.md), mobile's e2e coverage is held back by:

- **Silent skip pattern** in `integration_test/*.dart`: `api_flow_test.dart`, `memory_flow_test.dart`, `group_flow_test.dart`, `model_share_test.dart` all start with `isPrefrontalRunning()` and `return;` on false. **No CI matrix boots prefrontal** before these.
- **Stub app context** in `app_test.dart`, `conversation_flow_test.dart`, `task_flow_test.dart`: `app.main()` runs against a stub context with **no live Telencephalon client**.
- **No real-telencephalon e2e**: `cortex_client_test.dart` uses `http_testing.MockClient` only — no real `:60080` exercise.
- **Zero BLE / USB / InCallService e2e**: `com.ibloc.shadow/{ble_provision,usb_audio,call_state}` channels all uncovered.
- **Zero Live Stream / Customer Service e2e**: `/livestream` and `/customer-service` modes uncovered.

Sibling desktop has the same shape — see E2E assessment §3.6-3.9 for the desktop-side gaps.

## Commits (mobile-only, last 10)

| Hash | Description |
|------|-------------|
| (v2.5) | feat(mobile): BLE provisioning of shadow-esp32 + USB Audio routing for digital-human livestream PoC; complements shadow-esp32 v2.4/v2.5; `BleProvisioningService.kt` + `UsbAudioRouter.kt`; Dart `ble_provisioning_service.dart` + `usb_audio_routing_service.dart` + `provisioning_screen.dart`; new channels `com.ibloc.shadow/ble_provision` and `com.ibloc.shadow/usb_audio` |
| 05aa697 | feat(shadow-mobile): update all paths to cortex-embedded neuron+hippocampus |
| dacbe83 | feat(mobile): continue-on-desktop uses cortex only (no prefrontal fallback) |
| 55ffc95 | feat(mobile): add FlowsScreen for browsing/running cortex flows |
| (older — see git log) | Cortex client wiring (Sprint 1+2); main_agent + mobile_action_agent split; WebRTC companion mode; wake-word service; multimodal input; session transfer |

> The mobile project shares its git repository with shadow-desktop (`https://github.com/iBLOC/shadow/.git`), so commits are interleaved. Filter with `git log --author ...` or by `feat(mobile)` / `feat(shadow-mobile)` prefix.
