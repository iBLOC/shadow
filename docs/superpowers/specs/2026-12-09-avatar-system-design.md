# 形象系统 —— 两档形态、VRM 的落点（mirage）、自定义形象的接缝

> 2026-12-09 · 承接《影子的外观与人格》（`docs/superpowers/architecture/2026-10-29-shadow-persona-and-appearance.md⟧）
> 触发：用户逐字「虚拟形象的建设我们早有方案，考虑到允许用户自定义形象我们使用vrm格式对吧」
> 状态：**第 ❶ 档已落地**（两端都接上了默认那张脸）；第 ❷ 档（VRM）**整档未做**（渲染由家族仓 `mirage⟧ 负责）；自定义形象的**挑图入口未做**

---

## 0. 一句话结论（这一段就是回答那句话的）

**方向对，但 VRM 的落点不是对话页右上角那一枚小的。**

形象分**两档**，它们共享同一个概念与同一套资产纪律，但**技术选型不同**：

| | ❶ **一枚小的** | ❷ **数字人屏幕** |
|---|---|---|
| 落在哪 | 对话页右上角（移动端 AppBar ／ 桌面端对话页头部形态栏） | 全屏数字人（直播声卡模式） |
| 多大 | 32 px（移动端）／ 28 px（桌面端） | 全屏（mirage 口径：小窗 RGBA 23MB/s，全屏 207MB/s ⇒ ⇒ 全屏要等零拷贝帧） |
| 长什么样 | 一张**静态 2D** 图 | **3D**，可动、可有表情与口型 |
| 格式 | PNG（投影产物） | **VRM**（用户自带 VRoid 模型） |
| 谁渲染 | 直接一张图 | **家族仓 `mirage⟧**（Rust + Bevy，一条 ABI 三种宿主） |
| 现状 | ✅ **两端已接**（2026-12-09 这一刀） | ⬜ 未做（对应 v2.6 延期项 ＋ mirage 的未接线格） |

**为什么 40 px 的 3D 是糊团**：一个 VRM 在 32 px 下只剩几团色块，看不出是谁；而且常驻渲染要跟 VAD／TTS 抢 CPU ⇒ ⇒ 那一格**不该**是 3D。

**为什么第 ❷ 档才轮到 VRM**：那一档是**全屏**的，用户看的正是**模型本身**，而且用户要求「允许用户自定义形象」⇒ ⇒ 自带的必须是**可编辑的 3D 模型**，而不是一张图 ⇒ ⇒ **VRM**（或 Live2D）是那一档的格式问题，与第 ❶ 档无关。

---

## 1. 第 ❶ 档：那一枚小的（**已落地**）

### 1.1 资产链：真相源 → 生成器 → 闸

- **真相源** —— `brand/avatar/shadow-avatar.png⟧（设计师原画 1280×1913）
- **生成器** —— `brand/gen-avatar.mjs⟧
- **产物分两种性质**（这一刀的关键设计）：
  - **投影产物**（海报 640×960 ／ 方图 512×512 ／ **两端那份**）⇒ ⇒ **逐字重算**对账；
  - **定稿产物**（横幅 2912×1440，H3 图像模型以原画为参考出的 key art）⇒ ⇒ **哈希**对账（模型出图不可复现 ⇒ ⇒ 闸对它只能对账，不能重算）。
- **闸** —— `node brand/gen-avatar.mjs --check⟧ ⇒ ⇒ 改了原画忘了重投影 ⇒ ⇒ **当场红**；写模式**不许覆盖定稿资产**。

### 1.2 端侧投影：两端画的是**同一张**

| 端 | 投影落点 | 尺寸 |
|---|---|---|
| 移动端 | `shadow-mobile/assets/brand/shadow-avatar.png⟧ | 512×512 |
| 桌面端 | `shadow-desktop/public/shadow-avatar.png⟧ | 512×512 |

⇒ ⇒ 两端那份与 `brand/avatar/shadow-avatar-square.png⟧ **逐字相同** ⇒ ⇒ 「这一刀改了哪一端」这个问题**不存在**。

### 1.3 两端的接缝（renderer seam）

| 端 | 组件 | 位置 |
|---|---|---|
| 移动端 | `AvatarFace⟧（Flutter widget） | `shadow-mobile/lib/widgets/chat/avatar_face.dart⟧ |
| 桌面端 | `AvatarFace⟧（React 组件） | `shadow-desktop/src/components/brand/AvatarFace.tsx⟧ |

两者都负责**同一组事**：尺寸、圆形裁切、读屏语义（Semantics ／ alt）、**缺图兜底**（退回一枚中性圆，不许因此画崩）。
⇒ ⇒ 这一格**没有写死成「一张图片」** ⇒ ⇒ 将来这一格改由 mirage 喂帧时，调用方（对话页）**一个字都不用改**。

### 1.4 判据（这一刀新增）

| 面 | 文件 | 读数 |
|---|---|---|
| 移动端（组件级） | `shadow-mobile/test/widget/avatar_face_test.dart⟧ | 4 passed／0 failed |
| 移动端（对话页级） | `shadow-mobile/test/widget/chat_screen_home_test.dart⟧ | ⬜ **本刀写好了，暂跑不了** —— 那一族要经 `app_router.dart⟧ ⇒ ⇒ 而兄弟的 `map_screen.dart⟧ 正在在飞（`mapPage*⟧ 键连 arb 都还没写）⇒ ⇒ 整族**加载不了**（不归本刀，不代修） |
| 桌面端（组件级） | `shadow-desktop/src/components/brand/__tests__/AvatarFace.test.tsx⟧ | 5 passed／0 failed |
| 桌面端（页面级） | `shadow-desktop/src/components/chat/__tests__/conversationModeSwitcher.avatar.test.tsx⟧ | 2 passed／0 failed |
| 类型 | `npx tsc -b⟧（桌面端） | EXIT=0 |
| 静态 | `flutter analyze⟧（移动端三个文件） | No issues found |

### 1.5 一条产品判断：**它不可点**

那一枚脸**不带任何交互** ⇒ ⇒ 不给它加假交互（**没接的动作比没有更糟**）。

---

## 2. 「允许用户自定义形象」怎么落 —— **沿用既有方案，不另起炉灶**

《影子的外观与人格》已拍板：**外观不是「App 的主题」，是「影子对这个用户的偏好」，存在海马体 `dimension=Agent⟧ 里**（既有实现：主题色写一条 `preference://theme/accent⟧ 记忆；桌面端已通，移动端因**脑不带海马体**而未通）。

⇒ ⇒ **形象沿用同形**：

| 层 | 内容 | 存哪 |
|---|---|---|
| **本地** | 图片**字节** | 用户目录（移动端 app 私有目录 ／ 桌面端 Tauri app data）—— **不进仓**（那是用户数据，不是资产） |
| **配置** | 指向那张图的**路径** | 两端各自的本地配置（移动端 `app_config.json⟧ ／ 桌面端 localStorage） |
| **记忆** | `preference://appearance/avatar⟧（**路径**，不是字节） | 海马体 `dimension=Agent⟧ ⇒ ⇒ 跟着人格走 ⇒ ⇒ 多端同步 |

### 2.1 接缝已留，**链还没通**

- 两端的 `AvatarFace⟧ 都留了「用户自带那张」的入口（移动端 `filePath⟧ ／ 桌面端 `src⟧）⇒ ⇒ **组件层已经能换图**（各有判据钉着）。
- **缺的是**：❶ 挑图入口（移动端 `image_picker⟧ ／ 桌面端 Tauri 文件对话框）；❷ 复制落盘（移动端已有 `ChatBackgroundService.copyToAppDirectory⟧ 这个范式可抄）；❸ 写本地配置；❹ 写记忆那一半（移动端还卡在「脑不带海马体」）。
- ⚠️ **本刀刻意没做这一段**：两端 i18n 资源文件（`app_zh.arb⟧ ／ `en-US.json⟧）此刻**都在兄弟的在飞面上** ⇒ ⇒ 本刀**不新增任何用户可见文案**，只复用现成键（移动端 `appTitle⟧、桌面端 `layout.brandName⟧）⇒ ⇒ 挑图入口那一刀连同文案一起做。

---

## 3. 第 ❷ 档：数字人屏幕 ＝ VRM（**整档未做；渲染归 `mirage⟧**）

### 3.0 两条用户裁决（2026-12-09，逐字）

1. **Live2D 方案废弃，不再考虑，只考虑 VRM 方案。**
2. **上级目录有一个项目专门负责 VRM 方案渲染。**

⇒ ⇒ 这一节按这两条改写：**❶ Live2D 出局**；**❷ 渲染不落在 shadow 里，落在家族仓 `mirage⟧**。

### 3.1 渲染落点：`mirage⟧（家族根 `C:\Projects\iBLOC\mirage⟧）

`mirage⟧ ＝ **实时数字人（口型／表情），Rust + Bevy，一条 ABI 三种宿主**：

```
shadow-mobile  ─┐
shadow-desktop ─┼→  mirage  ─→  RGBA 帧  ─→  宿主自己合成
OpenXR         ─┘
```

| crate | 是什么 | 状态（据 mirage 自己的台账，本节只引公开接口与状态） |
|---|---|---|
| `mirage-core⟧ | VRM 1.0 的表情参数空间（aa/ih/ou/ee/oh ＋ 表情 ＋ blink）＋ 驱动契约（音频 → 权重）＋ 帧契约（RGBA） | ✅ 判据 16 条 |
| `mirage-embed⟧ | 宿主入口：C ABI ＋ 安全 Rust API（产出 cdylib／staticlib／rlib） | ✅ 判据 8 条 |
| `mirage-render⟧ | Bevy 渲染后端 | ✅ 接线（Bevy 0.20.1 ＋ `bevy_vrm1⟧ 0.11.1）｜⛔ **离屏回读**（Bevy → RGBA）未做｜⛔ VRM 资产卡在 MToon 二选一 |
| `mirage-xr⟧ | OpenXR 后端 | ✅ 骨架（目标已锁华为 VR Glass，PC 腿闭环达成） |

⇒ ⇒ **对 shadow 这一侧的三条含义**：

1. **数字人的渲染、口型、表情都不是 shadow 的活** ⇒ ⇒ shadow 只需要做**宿主那一层**（拿帧 ＋ 合成）。
2. **shadow 端不引入任何 3D 依赖** ⇒ ⇒ 不进包、不写着色器、不碰 three.js。
3. **ABI 是 mirage 与宿主之间唯一的契约** ⇒ ⇒ 换渲染器时 shadow **一个字都不用改**（mirage 那边换了，帧契约不变）。

⚠️ **纪律边界**：mirage 自己的纪律写明「**不把本仓结论同步回 `shadow⟧ 的账本**」⇒ ⇒ 本节只引用它的**公开接口与状态**，**不复述**它的内部结论。

### 3.2 VRM 是什么

- `.vrm⟧ ＝ **glTF ＋ VRM 扩展**（VRM 1.0 规范；官网 <https://vrm.dev/>，规范仓库 `vrm-c/vrm-specification⟧；Unity 侧由 UniVRM 导入）。
- 生态：**VRoid** 产出的模型是现成的一大片 ⇒ ⇒ 「用户自带 VRM」有真实素材来源，而不是让用户先学 Blender。
- **许可写在 VRM 自己的 meta 里**（VRM 1.0）⇒ ⇒ 我们**不打包任何模型、不代分发** ⇒ ⇒ 只在用户本地加载 ⇒ ⇒ 我们的义务是**读出并展示**许可，不是替用户做授权。

### 3.3 只剩 VRM 之后，剩下的二选一在**资产路线**上

仓里 2026-08-16 那条「Live2D Cubism **或** react-three-fiber + VRM」的二选一**就此关闭**（那一行已加订正，见 §6）。
⇒ ⇒ 现在要选的不是「VRM 还是 Live2D」，而是「**VRM 在 mirage 里走哪个 crate**」：

| crate | 版本 | VRM 版本 | MToon |
|---|---|---|---|
| `bevy_vrm⟧ | 0.5.0（2026-10-13） | **0.x** | ✅ 依赖 `bevy_shader_mtoon ^0.5.0⟧ |
| `bevy_vrm1⟧ | 0.11.1（2026-11-14） | **1.0**（＋VRMA） | ❌ 依赖列表里没有（**待核**） |

⚠️ **选错 crate ＝ 资产全废**（两者的 VRM 版本不兼容）⇒ ⇒ 这一格**没核过就不能选** ⇒ ⇒ 它是第 ❷ 档的**第一前置**。

### 3.4 代价与前置（按依赖顺序，不按难度）

1. **离屏回读** —— Bevy → RGBA（`mirage-render⟧ 未做）⇒ ⇒ 宿主还拿不到帧 ⇒ ⇒ **第 ❷ 档的第一格**。
2. **宿主接通** —— 桌面端 Tauri（rlib → RGBA → canvas）＋ 移动端 JNI（C ABI → RGBA → `FlutterExternalTexture⟧）⇒ ⇒ mirage 自己的台账把移动端 embed 腿标成 **P0 主战场**。
3. **VRM 资产**（MToon 二选一，见 §3.3）⇒ ⇒ 卡通着色路线随之定。
4. **口型** —— ✅ **不卡在 TTS**：`mirage-core⟧ 的**兜底驱动是共振峰**（音频 → 权重；演练里五个元音分得开、静音闭嘴）⇒ ⇒ ONNX 驱动只是升级项。
   ⚠️ **本规格上一版写「口型的前置在 TTS 侧（viseme 时间戳）」—— 这一条作废**：mirage 走的是**音频驱动**，不等 TTS 出 viseme。
5. **带宽** —— RGBA 是公约数不是最优解：360×640×25fps 的 RGBA8 ＝ 23MB/s，1080p25 ＝ 207MB/s ⇒ ⇒ 这条路**只适合小窗** ⇒ ⇒ 全屏那一档要等零拷贝帧（共享纹理／`AHardwareBuffer⟧）。
6. **失败兜底** —— 模型加载失败（格式不对、缺贴图、太重）⇒ ⇒ 必须退回**第 ❶ 档那张 2D 脸**，不许白屏。
7. **许可** —— 我们**不打包任何模型、不代分发** ⇒ ⇒ 只在用户本地加载 ＋ 读出并展示 VRM meta 里的许可。

### 3.5 建议的推进次序（**先静后动**）

1. **只加载不动**：选模型 → 解析 → 显示（可绕看）⇒ ⇒ 先证「两端能加载同一份 VRM」。
2. **加表情／动作**（模型自带动画）。
3. **最后才上口型**（权重 → 顶点那条链 mirage 已有）。

⇒ ⇒ **不建议**在第 ❶ 档还没做完「自定义形象挑图入口」之前就动第 ❷ 档。

---

## 4. 两档共享的东西（**别各造一套**）

| 共享项 | 说明 |
|---|---|
| **概念** | 「影」有一个可被用户替换的形象 ⇒ ⇒ 两端同一份语义（默认脸 ／ 用户自带 ／ 将来自带 VRM） |
| **资产纪律** | 默认脸 = **投影产物**（真相源 → 生成器 → 闸）；**用户自带的不进仓** |
| **renderer 接缝** | `AvatarFace⟧ 这一层只管几何／语义／兜底；底下换 renderer（2D 图 ／ mirage 的 RGBA 帧） |
| **缺图兜底** | 加载失败一律退回中性圆（2D）或默认脸（3D）⇒ ⇒ **不许白屏、不许崩** |
| **同步语义** | 记忆里存**指针**（路径／URI），不存字节 ⇒ ⇒ 跟《外观与人格》同形 |

---

## 5. 仍然欠着的（**如实清单**）

| 项 | 状态 | 备注 |
|---|---|---|
| **挑图入口**（两端） | ⬜ 未做 | 本刀**刻意**不做：两端 i18n 文件都在兄弟的在飞面上 ⇒ ⇒ 下一刀连文案一起做 |
| **自定义形象的两端同步**（记忆那一半） | ⬜ 未做 | 移动端卡在「脑不带海马体」（既有文档 §1.6）⇒ ⇒ 只能先本地、后记忆 |
| **VRM 那一档** | ⬜ 整档未做 | 见 §3.4 的前置顺序（离屏回读 → 宿主接通 → VRM 资产 → 口型） |
| **MToon 二选一**（`bevy_vrm⟧ vs `bevy_vrm1⟧） | ⬜ **本刀未核** | 它决定资产路线 ⇒ ⇒ 动手前必须自验（mirage 的架构文档把它列为 P0） |
| **移动端对话页那一格的 widget 级读数** | ⬜ 写好了，暂跑不了 | 兄弟的 `map_screen.dart⟧ 在飞（缺 9 个 l10n 键）⇒ ⇒ 整族加载不了 ⇒ ⇒ **不代修** |
| **真机／真浏览器观感** | ⬜ 未量 | 移动端那一格没在真机上看过；桌面端那条栏没在真浏览器里看过 |
| **GitHub 上横幅的像素观感** | ⬜ 未量 | 几何与字号已量（1012 px 列宽下 51.4／26.1／22.9 px），像素观感仍欠 |

---

## 6. 对旧记法的订正（**这一刀做的**）

| 文件 | 原记法 | 订正 |
|---|---|---|
| `shadow-mobile/docs/implementation-notes/2026-08-16-mode-comparison.md⟧ | 「数字人 avatar 缺 Live2D SDK ⇒ v2.6 集成 Live2D Cubism **或** react-three-fiber + VRM」 | **Live2D 已废弃（2026-12-09 用户裁决）** ⇒ ⇒ 只剩 VRM；且渲染落点是 `mirage⟧，不是两端各写 three.js |
| `shadow-mobile/docs/implementation-notes/2026-08-16-v2.6-modes.md⟧ | 「Live2D/VRM avatar — 本次不实施，留 v2.7」 | 同上：Live2D 出局；VRM 那一档的落点见本文档 §3 |

---

## 7. 参考

- 《影子的外观与人格》—— `docs/superpowers/architecture/2026-10-29-shadow-persona-and-appearance.md⟧（外观＝偏好，海马体 `dimension=Agent⟧）
- 形象资产与闸 —— `README.md⟧ 的「🎭 虚拟形象 / Virtual Avatar」一节 ＋ `brand/gen-avatar.mjs⟧
- 数字人延期项 —— `shadow-mobile/docs/implementation-notes/2026-08-16-mode-comparison.md⟧（已订正，见 §6）
- **数字人渲染** —— 家族仓 `C:\Projects\iBLOC\mirage⟧（Rust + Bevy；一条 ABI 三种宿主）
- VRM 规范 —— <https://vrm.dev/>
