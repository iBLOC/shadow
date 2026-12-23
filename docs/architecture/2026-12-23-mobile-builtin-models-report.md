# 移动端「本地模型」页 · 内置模型分区 —— 取证报告与实现记录

> epoch=2026-12-23 ｜ authority=measured（源码级取证 ＋ 编译级读数；真机级未测到）｜
> scope=shadow 仓内移动端这一侧 ｜ 本报告随本刀同批提交。

---

## 〇、结论先写

1. **「本地模型」页的清单，端到端只有一条来源链**：页面 → `neuronPullProvider` →
   neuron's 目录面 `GET /v1/models` → 目录面「编译期目录 ＋ 盘上事实」三合一。
   **客户端那张种子表（`known_models.dart`）不参与目录呈现**（它只喂「添加自持
   模型」表单的出厂默认值，文件第 52 行自己就是这么写的）。
2. **随包内置的三件，此前一件都没在该页露脸，各有各的确切原因**（逐件见 §三）：
   VAD 那一件其实**在目录面里**（宿主在起大脑之前就把它拷到了模型根），但客户端
   把它当**普通下载件**画 ⇒ ⇒ **带着删除入口**；声纹与关键词唤醒**根本不是引擎
   槽** ⇒ ⇒ 目录面**永远不会**收它们。
3. **本刀落了什么**（全在 shadow 仓内）：「内置」分区（可见 ＋ 「内置」标识 ＋
   三种状态）＋ **内置件根本不在可删集合里**（不是禁用按钮）＋ 随包那几件
   **默认生效** ＋ **替代通路**（下载件可被设为该档「当前实现」，内置件让位但
   **不删**、留作兜底）。
4. **关键词唤醒（KWS）这一格：本刀只做到「可见 ＋ 标内置 ＋ 不可删」**，界面上
   如实标「**随包未启用**」；**没有**把它放上可下载面；**没有**说它「默认生效」
   （大脑侧今天没有 KWS 槽 ⇒ ⇒ 说「默认生效」＝失败长得像成功）。
   许可结论归**另一把刀**（neuron 仓，开 KWS 真槽那一刀）—— 本报告只给**可证
   的事实**（§五）。

---

## 一、清单的端到端来源链（逐段文件 ＋ 行号）

| 段 | 谁 | 文件 ＋ 行号 | 事实 |
|---|---|---|---|
| ❶ 页面取数 | 本地模型页 | `shadow-mobile/lib/screens/model_management_screen.dart:200` | `final pull = ref.watch(neuronPullProvider);` |
| ❷ 列表数据 | 同一个 provider | `…/model_management_screen.dart:306` | `final catalog = pull.catalog;`（null ＝ 还在拉 ⇒ ⇒ 界面画「读不到」而不是「没有模型」） |
| ❸ provider 取目录 | 拉取 notifier | `shadow-mobile/lib/providers/neuron_pull_provider.dart:160` / `:176` | `load()` ⇒ `_client.neuronCatalog()` |
| ❹ HTTP | 客户端 | `shadow-mobile/lib/services/encephalon/encephalon_client.dart:2616` | `neuronCatalog()` ⇒ 脑面 `GET /v1/models`（带 `X-Admin-Token`） |
| ❺ 目录面本体 | **neuron** | `neuron/src/models/catalog.rs:343` | `entries()` ＝ 编译期目录 ＋ 盘上事实 ＋ 不支持行 三合一 |
| ❻ 「在不在盘上」 | **neuron** | `neuron/src/models/catalog.rs:369` | `available: on_disk.is_some()` ⇒ ⇒ 「盘上事实」来自 `registry.get(...)` |
| ❼ 盘上事实 | **neuron** | `neuron/src/models/registry.rs:218` | `get()` ⇒ `<模型根>/<引擎段>/<id>` 那个**目录**在不在（扫文件数／字节数；`.part` 半截不算、空目录不算） |
| ❽ 行形状 | 客户端 | `…/encephalon_client.dart:3580` / `:3652` / `:3692` | `NeuronCatalogEntry` ＋ `fromJson` ＋ `isOnDisk`（`available && !(size==0 && file==0)`） |
| ❾ 卡片上画的 id | 客户端 | `…/encephalon_client.dart:3703` | `modelId` ＝ **裸名**（引擎段被剥掉）⇒ ⇒ 卡片上写 `silero-vad`，不是 `vad/silero-vad` |
| ❿ 删除 | 客户端 → neuron | `…/neuron_pull_provider.dart:419` / `:422` | `delete()` ⇒ `POST /v1/models/delete`（**服务端执行**，客户端不碰盘上文件） |

**客户端种子表在哪**： `shadow-mobile/lib/services/models/known_models.dart:52`
逐字写着「⚠️ 这是一张**客户端内置**的种子表」⇒ ⇒ 它**只**管「这个家族的出厂
参数默认是多少」，**不**回答「有哪些模型／哪一档／能不能下」。

**类型（哪一档）也不在客户端**： 档位来自 neuron's 类型面
（`GET /v1/models/categories`），客户端判读在
`shadow-mobile/lib/services/models/neuron_model_surface.dart`（`neuronTypeWords`
／`neuronLocalTypeIds`）⇒ ⇒ 两端不许各抄一份档表。

---

## 二、随包内置的资产，实际在哪儿（盘上事实）

| 件 | APK assets 路径 | 字节数 | 宿主拷到哪儿 | 契约登记 |
|---|---|---|---|---|
| VAD（Silero VAD） | `models/vad/silero-vad/silero_vad.onnx` | 1,807,522 | `filesDir/models/vad/silero-vad/silero_vad.onnx` | `scripts/neuron-bundled-models.json`（`vad-silero`，MIT） |
| 声纹（CAM++） | `models/campplus.onnx` | 28,303,423 | `filesDir/models/campplus.onnx` | 同上（`campplus`，Apache-2.0） |
| 关键词唤醒（sherpa-onnx zipformer，5 件） | `models/kws/sherpa-onnx-kws-zipformer-wenetspeech-3.3M-2024-01-01/` | 181,025＋4,807,159＋65,208＋1,627＋974 | **宿主不拷**（`BuiltinModels.ASSETS` 只有前两件） | **不在契约里** |

- 宿主那一份拷贝清单：`shadow-mobile/android/app/src/main/kotlin/com/ibloc/shadow/BuiltinModels.kt:47`（`SPEAKER_EMBEDDING`）／`:55`（`VAD_SILERO`）／`:58`（`ASSETS = listOf(...)`）／`:67`（`install()`）。
- 拷贝发生在**起大脑之前**：`…/MainActivity.kt:1255`（`BuiltinModels.install(appContext)`，
  在 `bootBrainBlocking` 里、**先于** `runtime.start(...)`）⇒ ⇒ 大脑起来第一眼
  就看得见那份权重 ⇒ ⇒ 目录面认它（`registry.get()` 扫的是同一个目录）。
- 权重**不入库**：`.gitignore:71`（`*.onnx`）／`.gitignore:137-143`（KWS 那一族
  整体不入库）⇒ ⇒ 发行构建前跑 `scripts/fetch-bundled-models.mjs` 拉下来并按
  sha256 校验。

---

## 三、为什么三件此前都不显示（逐件，各有确切原因）

### ❶ 内置的 VAD（`vad/silero-vad`）—— **它其实在列表里**，只是被当成普通下载件

- 宿主把它拷到 `filesDir/models/vad/silero-vad/silero_vad.onnx`
  ⇒ ⇒ 目录面 `registry.get(vad, silero-vad)` 命中 ⇒ ⇒ `available=true`、
  `size_bytes=1807522` ⇒ ⇒ 客户端 `isOnDisk` 为真 ⇒ ⇒ **它进得了「已下载」
  分区**。
- 但客户端**没有任何「它是内置的」概念** ⇒ ⇒ 它和用户下载的那一件长得一模一样
  ⇒ ⇒ **带着删除入口**（用户逐字要的就是这一条不许有）。
- ⇒ ⇒ 这就是「用户说『看不到内置的 VAD』」的**确切原因**：不是没进列表，而是
  **进了，但看不出来是内置的，而且能删**。

### ❷ 内置的声纹（`campplus.onnx`）—— **目录面永远不会有它**

- 声纹是 neuron 的 **feature**（`speaker-embedding`），**不是引擎档** ⇒ ⇒ 目录面
  每一行都对应一个引擎槽（`neuron/src/models/catalog.rs:358`
  `capabilities: vec![engine_str.clone()]`）⇒ ⇒ **声纹不在任何引擎档里** ⇒ ⇒
  目录面**没有它** ⇒ ⇒ 客户端这一格**永远拿不到它**。

### ❸ 关键词唤醒（5 件）—— **既不在契约里，也没落地，还没有读者**

- **不在发行契约**：`scripts/neuron-bundled-models.json` 里**没有**这一族 ⇒ ⇒
  没有 sha256／许可／渠道登记 ⇒ ⇒ `scripts/fetch-bundled-models.mjs`
  **不会拉它**（它只读那两本清单）。
- **宿主不拷**：`BuiltinModels.ASSETS` 只有声纹 ＋ VAD ⇒ ⇒ 那 5 件**永远不进
  `filesDir/models`** ⇒ ⇒ 大脑的模型根里**没有它**。
- **没有读者**：neuron 侧明确「不单开」——
  `neuron/src/vad/mod.rs:23` 逐字：「| 关键词唤醒（KWS） | 无 | **不单开**
  （大脑无槽 ⇒ 不许造『选得到、调不了』的条目）」⇒ ⇒ 即便把它塞进目录面，
  大脑也**调不通**。

---

## 四、本刀落了什么（shadow 仓内，逐条给文件 ＋ 行号）

### ❶ 新增客户端内置清单

`shadow-mobile/lib/services/models/builtin_models.dart`（新增）

- `:105` `kBuiltinModels` —— 三件（VAD／声纹／KWS）。
- `:163` `isBuiltinModelId` —— **按目录面 id 逐字比**（带引擎段那一份）⇒ ⇒
  拿裸名比会判不出来（内置件会重新长出删除入口）⇒ ⇒ 单测专门钉了这一条。
- `:181` `builtinModelForCapability` —— 能力档 → 内置件（一档至多一件）。
- `:209` `BuiltinModelInventory` ／ `:226` `installedModels()` —— **盘上事实**
  （落点文件在且非零字节才算「已装」；读不到盘 ⇒ 空表，**不**说成「没有内置件」）。
- `:259` `builtinCurrentImplementationId` —— 「当前实现是谁」：大脑面那份说了算；
  没配 ⇒ 内置那件兜底。

### ❷ 「内置」分区（页面）

`shadow-mobile/lib/screens/model_management_screen.dart`

- `:424-437` 内置分区（**排在最上面** —— 随包那一批是「本来就在」的，不该排在
  下载件后面）。
- `:333` `builtinIds` ＋ `:335` `.where((e) => !builtinIds.contains(e.id))`
  ⇒ ⇒ **内置件从「已下载」分区里摘出去** ⇒ ⇒ **它们根本不在可删集合里**
  （不是「按钮点了没反应」——那是「看得见、点不动」的假入口）。
- `:791` `_BuiltinCard` ＋ `:872` `_BuiltinTag` —— 「内置」标识（锁形图标 ＋
  徽标）、三种状态（「当前实现」／「兜底」／「随包未启用」）、**没有删除入口**。
- 能力标签：`shadow-mobile/lib/widgets/models/capability_labels.dart:30`
  （`kws` → 关键词唤醒）／`:43`（`speaker-embedding` → 声纹）⇒ ⇒ 界面上不出现
  生词。

### ❸ 默认生效 ＋ 替代通路（下载件顶上、内置件兜底）

- 「当前实现是谁」读**大脑面**那份默认模型（`GET /model/defaults`，
  `shadow-mobile/lib/services/encephalon/encephalon_client.dart:2243`）⇒ ⇒
  「默认生效」是**读出来的事实**，不是界面自己编的。
- `:376` `canSetCurrent` —— 三条判据：① 这一档有内置件；② **大脑认这个能力
  词**（不认识 ⇒ 写进去会被大脑**整份拒掉** ⇒ ⇒ 不给那个出口）；③ 它此刻不是
  当前实现。
- `:120` `_setCurrent` —— 写路径与「默认模型」卡**同一把尺**（读大脑当前值当
  合并基线 → 合并 → 整份 PUT → **大脑收下了才落本地** → 让界面从大脑重读），
  逐字照抄 `shadow-mobile/lib/widgets/brain/capability_default_section.dart` 的
  `_apply`（两份实现必然漂）。
- ⇒ ⇒ **内置件不删**：切走之后它仍在列表里、仍带「内置」标识，只是状态从
  「当前实现」变成「**兜底**」。

### ❹ 新增闸

`scripts/check-mobile-builtin-models.mjs`（新增，8 条判据 ＋ 自检 ＋ 变异探针）：
发行渠道 ⇒ 客户端清单对账｜客户端清单 ⇒ 发行契约（字节逐字一致）｜落点与宿主
同口径（保路径）｜**内置件不在可删集合里**｜默认面（许可未清那件既不「随包
安装」也不「默认生效」）｜标签面｜**不许自造下载项**｜替代通路真接线。

---

## 五、关键词唤醒（KWS）这一格：可证的事实 ＋ 差的到底是什么

### 可证的事实（本仓读得到，逐条给出处）

1. **不在发行契约**：`scripts/neuron-bundled-models.json` 的 `models[]` 里**没有**
   任何 KWS 条目 ⇒ ⇒ **没有 sha256、没有许可、没有渠道登记** ⇒ ⇒ 发行拉取器
   （`scripts/fetch-bundled-models.mjs`，它只读 `neuron-bundled-models.json` ＋
   `avatar-bundled-assets.json`）**不会拉它**。
2. **渠道表也没有**：`scripts/neuron-channels.json` 的 `mobile-android` 渠道
   `bundled_models` ＝ `["campplus", "vad-silero"]` ⇒ ⇒ **KWS 不在发行契约
   内**（闸 G17 就是对账这一本与那一本）。
3. **宿主不落地**：`BuiltinModels.kt:58` 的 `ASSETS` 里没有它 ⇒ ⇒ 那 5 件在
   APK 里也不会进 `filesDir/models` ⇒ ⇒ 大脑的模型根里**没有它**。
4. **大脑没有读者**：`neuron/src/vad/mod.rs:23`（KWS 不单开）。
   另：VAD 那一族的登记面 `neuron/src/vad/registry.rs:133`
   `try_register_downloaded` 也**只认 `silero-vad`** 一个家族。
5. **字节在库里、但不属这一仓的契约**：`.gitignore:137-143` 逐字写着 KWS 那一族
   是「同一个拉取产物的其余三件 ⇒ ⇒ 同属『不入库』」⇒ ⇒ 它**按设计**是发行
   构建期拉进来的产物，**不是**仓内契约登记过的那一件。

### 差的是什么（要接上「可下载替代」，缺三件）

| 缺哪件 | 归谁 | 说明 |
|---|---|---|
| **① 契约登记**（sha256／许可／渠道） | 许可结论那一刀 | 许可未清 ⇒ ⇒ 本刀**不许**把它放上可下载面；`.gitignore` 已说明它是「不入库」的发行产物 ⇒ ⇒ 要随包发，就得进那本清单并钉住 sha256 ＋ 许可 |
| **② 宿主落地**（拷到 `filesDir/models/kws/<家族>/`） | 本仓（宿主那一侧） | 宿主不拷 ⇒ ⇒ 大脑永远读不到 ⇒ ⇒ 「随包」三个字对大脑不成立 |
| **③ 大脑能力槽 ＋ 引擎接线** | neuron 那一刀 | 目录面要有这一行、注册面要认这一族、默认槽要能解析它 ⇒ ⇒ 否则就是 neuron 自己反对的那族「目录宣传它、界面选得到、调用必失败」 |

⇒ ⇒ **本刀的取舍**：只做「**看得见 ＋ 标内置 ＋ 不可删**」，并如实标「随包未
启用」；**不做**「可下载」「可替代」「默认生效」。

### ⚠️ 契约待对齐项（给 neuron 那一刀）

- 客户端这一侧**没有写死** KWS 的能力档标识：内置清单里登记的是 `kws`
  （`builtin_models.dart:146-155`），界面上那一行的**标签**由
  `capability_labels.dart:30` 提供 ⇒ ⇒ **若 neuron 那一刀定的标识与 `kws`
  不同，改这两处即可**（清单里那一格 ＋ 标签那一行）⇒ ⇒ 其余逻辑
  （内置分区／不可删／当前实现判读）**不依赖那个词**。
- 「可替代」那一格在客户端**已经接好**：只要大脑的能力词表里出现那个标识、
  且目录面给出那一行的条目，客户端的「设为当前实现」就会自动对那一档的下载件
  亮起（判据是**大脑自己的**能力词表 ＋ 内置清单，不是客户端写死的清单）⇒ ⇒
  **不需要客户端再改一行**。

---

## 六、读数（分档，不许用低档冒充高档）

### ❶ 编译级（类型面 ＝ 这一刀的「借用检查器」读数）

- `flutter analyze --no-pub`（`shadow-mobile/`）⇒ ⇒ **本刀碰到的文件零 error**
  （`lib/services/models/builtin_models.dart` 两处 `prefer_interpolation_to_compose_strings`
  的 info 已当场改掉 ⇒ ⇒ 本刀文件零 info）；全仓 103 条 info/warning 是**既存
  债**（未新增）。
- ⚠️ 口径：`flutter analyze` 只判 **Dart 侧**；本刀**零 Rust 改动** ⇒ ⇒
  **不抢 Rust 编译窗**（本机另有 `cargo build --release` 在跑）。

### ❷ 单测级

- `flutter test test/unit/builtin_models_test.dart` ⇒ ⇒ **17/17 EXIT=0**
  （清单形状／id 形状／能力档映射／当前实现判读／盘上事实四组）。
- `flutter test test/widget/model_management_screen_test.dart` ⇒ ⇒ **3/3 EXIT=0**
  （含新增那一条「内置分区：随包那几件看得见、不可删、且只出现一次」⇒ ⇒
  断言「删除」按钮**只**给盘上那件非内置模型 ⇒ ⇒ 内置件不在可删集合里）。

### ❸ 闸级

- `node scripts/check-mobile-builtin-models.mjs` ⇒ ⇒ **8/8 EXIT=0**。
- `node scripts/check-mobile-builtin-models.mjs --self-test` ⇒ ⇒ **16/16 EXIT=0**
  （含 13 条**变异探针**：每条判据都有「只动那一件事」的变异 ⇒ ⇒ 尺子有牙；
  含「掏空 ⇒ 不许零红」与「解析器负控」两条）。

### ❹ 真机级 —— **未测到**（如实记）

- 缺什么数据：① 真机 APK 上「本地模型」页的**内置分区**实际渲染（内置 VAD
  显示「当前实现」、内置件**无删除入口**）；② 用户下完另一枚同档模型后，
  「设为当前实现」**真的生效**（大脑面那份 `defaults` 变化 ＋ 内置那件变成
  「兜底」）。
- 补测条件：编 APK（需 Rust 侧编 `.so` ⇒ ⇒ **排队等 Rust 编译窗**）＋ 装机
  ＋ `adb` 实测；本机当前 `adb` 未连设备 ⇒ ⇒ 这一格**未测到**，不是「测不过」。
- ⚠️ KWS 在真机上的字节是否真在这个 APK 里，**客户端判不了**（它不在发行契约
  里 ⇒ ⇒ 没有 sha256 钉住 ⇒ ⇒ 客户端只能按声明显示「随包未启用」）。

---

## 七、改动面（逐文件）

| 文件 | 性质 | 说明 |
|---|---|---|
| `shadow-mobile/lib/services/models/builtin_models.dart` | **新增** | 客户端内置清单 ＋ 状态判读（纯函数 ＋ 盘上事实） |
| `shadow-mobile/lib/providers/builtin_models_provider.dart` | **新增** | 「已装的那几件」的 provider |
| `shadow-mobile/lib/screens/model_management_screen.dart` | 改 | 内置分区 ＋ 可删集合摘出 ＋ 当前实现徽标 ＋ 设为当前实现 |
| `shadow-mobile/lib/widgets/models/capability_labels.dart` | 改 | ＋`kws`／`speaker-embedding` 两个标签 |
| `shadow-mobile/lib/l10n/app_zh.arb`／`app_en.arb` | 改 | 内置分区那几行文案 |
| `shadow-mobile/lib/generated/l10n/*.dart` | 改 | `flutter gen-l10n` 重新生成 |
| `shadow-mobile/test/unit/builtin_models_test.dart` | **新增** | 17 条判据 |
| `shadow-mobile/test/widget/model_management_screen_test.dart` | 改 | 假 client 补答那两面 ＋ 新增内置分区那一条 |
| `scripts/check-mobile-builtin-models.mjs` | **新增** | 8 条判据 ＋ 自检 |
| `AGENTS.md` | 改 | 台账条目 |

**未碰**：neuron 仓／脑仓／桌面端／任何 Rust 源码／任何产品版本号／任何既有闸
的判据代码；**主检出的在飞面一字未动**（本刀全程在隔离工作树
`C:\Projects\iBLOC\shadow\.worktrees\feat-auto-20261223-b02171c9` 内）。