# VRM 换形象 / 形象库 / 换装 —— 现有栈可行性取证与分档设计

> **口径**：本文件是**只读取证与设计**。本次**不改代码、不合主线、不 push、不建分支**。
> **取证日期**：2026-12-18
> **仓状态**：mirage `3697bfb`（master，**无 remote**）｜shadow `46617e91`（master；`15673341`「探针那三条 mirage path 改回 canonical」是它的祖先）
> **已知既存红（不是本报告引入）**：桌面端那三条五级相对 mirage path 依赖只在 `.worktrees/<名字>/` 下成立（`shadow-desktop/src-tauri/Cargo.toml:260-262`）⇒ 主检出 cargo 编不过；桌面端真 Tauri 窗口里跑 mirage 这层**尚未验过**（只到「编得过＋判据全绿」）。
> **行号口径**：全部按本次实读的仓内文件给出（`file:line`）；查不到的一律写「未找到证据」，不用印象代替。

---

## 0. 三句话结论

| 事情 | 可行性 | 一句话依据 |
|---|---|---|
| ① 用户自己换 VRM 形象 | **可行**（桌面端宿主层就够，**不必先改 mirage**） | mirage 侧模型路径**建时定死**（`offscreen.rs:250-257` 的 `SceneKind::Vrm{path}`、`:372` 的 `with_vrm_shot`），**运行中换模型无 API**（`offscreen.rs:188` 的 `Cmd` 枚举与 `frame.rs:74` 的 `Renderer` trait 都没有换模型这一条）；但桌面端宿主可以**丢掉旧渲染器重建**——`mirage_avatar_core.rs:476 build()` 已经是这条路的现成实现，`offscreen.rs:664 impl Drop for BevyRenderer` 保证丢得干净 |
| ② 客户端形象库 | **可行但量大**（UI ＋ 清单 ＋ 持久化 ＋ 文件选择器 ＋ 许可展示） | 两端**零**形象数据面：桌面端 8 条 mirage 命令里没有一条与「选模型/列表/删除」有关（`mirage_avatar.rs` 全部命令 + `src-tauri/src/lib.rs:557-571` 注册表）；移动端 `shadow-mobile/lib` 全量 grep `mirage` **零命中** |
| ③ 换装 | **当前栈的真实形态＝整模换**；同模换件**代码层可行但零实现**，且受限于「模型是否分件」 | 材质覆盖**已实现**（`vrm_avatar.rs:628 apply_vrm_style`，四档＝**换渲染风格**，不是换装）；节点显隐**全仓零实现**（grep `Visibility/Hidden/hide/Despawn` 只命中 `offscreen.rs:1812` 的截图实体回收）；但 Bevy 0.20.1 有 `Visibility` 组件、bevy_vrm 0.5.0 把 VRM 当普通 glTF 加载 ⇒ 技术上可做；**且 VRM 1.0 规范本身没有「服装槽」** |

---

## 1. mirage 侧的加载面

### 1.1 公开 API：只有「建时给路径」

| API | 位置 | 说明 |
|---|---|---|
| `BevyRenderer::with_vrm(width, height, path)` | `crates/mirage-render/src/offscreen.rs:292` | 建一个画真 .vrm 的离屏渲染器 |
| `BevyRenderer::with_vrm_shot(width, height, path, shot)` | `crates/mirage-render/src/offscreen.rs:372` | 同上 ＋ 指定取景（默认 `VrmShot::Head`，全身要 `FullBody`） |
| `fn prepare_vrm(path)` | `offscreen.rs:150` | **适配层**：VRM 0.x 的 shader 字面量 `serde_vrm` 不认 ⇒ 改字面量后写一份**派生副本**到 `temp_dir()/mirage-vrm-cache/<stem>-<fnv1a>.vrm`（内容指纹命名）⇒ **原文件一个字不动** |
| `fn absolute_model_path(path)` | `offscreen.rs:123` | canonicalize ＋ 去掉 Windows 的 `\\?\` 前缀 ＋ 必须是文件 |
| `enum SceneKind` | `offscreen.rs:250-257` | `Placeholder` ��� `Vrm { path: PathBuf, shot }` ⇒ **路径是构造期参数** |

### 1.2 运行中换模型：**命令面与 trait 面都没有这一条**

- **渲染线程命令枚举** `enum Cmd`（`offscreen.rs:188-233`）全量：
  `Weights / Report / Gaze / SetTime / Style / Pose / PlayMotion / MotionStep / MotionClock / MotionStop / IdleEnabled / IdleStep / NaturalEnabled / NaturalSpeaking / NaturalSeed / NaturalReport / ResetSpring / SpringClock`
  ⇒ **没有** `SetModel` / `Reload` / `LoadVrm`。
- **核心 trait** `pub trait Renderer: Send`（`crates/mirage-core/src/frame.rs:74`）全量方法：
  `desc / render / set_gaze(:89) / set_time / set_pose(:117) / set_style(:129) / play_motion(:141) / set_motion_step / set_motion_clock / stop_motion / set_idle_enabled / set_idle_step / set_natural_enabled / set_natural_speaking / set_natural_seed / natural_state(:235)`
  ⇒ **没有换模型的方法**（既有纪律是「追加式、默认明确失败」，本条根本不存在）。
- **嵌入层** `Mirage`（`crates/mirage-embed/src/lib.rs:29`）只做转发：`with_renderer`（`:52`）／`set_pose`（`:92`）／`set_style`（`:102`）／`set_gaze`（`:114`）…… 同样没有模型面。
- **C ABI** `mirage_create_vrm`（`crates/mirage-embed/src/abi.rs:331`）／`mirage_create_vrm_shot`（`:379`）是**建实例时**给路径 ⇒ 移动端那条线同样是**建时一次**。

⇒ **结论：mirage 侧现在只能在「建实例」时加载一个 VRM；运行中换模型在 mirage 侧无 API、无命令、无 trait 方法、无 ABI 函数。**

### 1.3 但「换模型」不必先改 mirage —— 宿主可以重建渲染器

证据链（全部实读）：

1. `shadow-desktop/src-tauri/src/mirage_avatar_core.rs:476 build()` 已经写着
   `BevyRenderer::with_vrm_shot(FRAME_WIDTH, FRAME_HEIGHT, &path, VrmShot::FullBody)` → `Mirage::with_renderer(16_000, Box::new(renderer))`。
2. `Avatar` 结构体（`mirage_avatar_core.rs:155`）的 `mirage: Option<Mirage>` **是可替换字段**；宿主句柄是 `Arc<Mutex<Avatar>>`（`:232 Avatar::shared()`）⇒ **可以在锁内换掉里面的 `mirage`**。
3. `impl Drop for BevyRenderer`（`offscreen.rs:664`）＝ 断命令通道 → `handle.join()` 等渲染线程退出 ⇒ **丢弃是安全的**（不留跑在已卸载 DLL 里的线程，这一条本身是 2026-12-16 真撞出来的）。
4. 模型路径的**唯一**来源 `fn find_model()`（`mirage_avatar_core.rs:508`）的候选表：`SHADOW_MIRAGE_VRM` 环境变量 → exe 同级 `models/anna.vrm` → exe 同级 `anna.vrm` → `CARGO_MANIFEST_DIR/resources/models/anna.vrm` → 五级相对路径兜底。

⇒ 桌面端「换模型」＝ 锁 → 取走旧 `mirage` → drop → `build_with(new_path)` → 放回。**mirage 仓零改动。**

### 1.4 换的时候会丢什么（逐项）

| 状态 | 归属 | 换模型后 | 补救 |
|---|---|---|---|
| 摄像机取景 | 渲染线程**每帧**重算（`vrm_avatar.rs:171 frame_vrm_camera`，挂在 Update 链 `offscreen.rs:973-991`） | **自动**按新模型头骨重算 | 不需要 |
| 主光 | `vrm_avatar.rs:229 frame_vrm_light`（跟着脸走） | 自动重算 | 不需要 |
| 注视目标 yaw/pitch | 宿主侧 `set_gaze`（`frame.rs:89`） | **丢** | 宿主重放 |
| 混合姿势（宿主 `set_pose`） | 宿主侧 `set_pose`（`frame.rs:117`） | **丢** | 宿主重放 |
| 当前动作与播放位置 | 渲染线程资源 `VrmMotion`（`vrm_motion.rs:40`）；**播放器没有 seek**（`set_motion_clock` 只钉 idle 呼吸那一层，见 `offscreen.rs:467` 注释） | **丢** | 重播 |
| 自然动作控制器（库/冷却/防抖/去重/种子/计数） | `VrmMotion.controller: NaturalMotionController`（`vrm_motion.rs:45`） | **归零** | 宿主重放 `set_natural_seed`（`offscreen.rs:546`）＋ `set_natural_enabled` |
| 弹簧骨状态 | 渲染线程 `VrmSpringJoints`（`vrm_spring.rs:50`），每帧重盘（`:76 survey_spring_bones`） | 自动重盘 | 不需要 |
| 风格档（原样/真实/卡通/素模） | 渲染线程 `VrmStyleState`（`vrm_avatar.rs:598`，含原材质缓存） | **归零** | 宿主重放 `set_style` |
| 表情表 / 注视声明 | **建时**从文件读（`vrm_avatar.rs:58 VrmExpressions::read`、`:266 VrmGazeModel::read`；插资源在 `offscreen.rs:896`、`:926`） | 重建 ⇒ 重新读 | 自动 |
| VRM 的 morph 绑定 | 随模型加载 | 随模型 | 自动 |

⇒ **只有「宿主下过的指令」会丢**（注视/姿势/风格/自然动作开关与种子/动作步长）⇒ **换模型后宿主必须重放这几条**，否则新形象是「歪着头、不动、风格回原样」。

### 1.5 `vrm` feature 边界与默认档成本

- `crates/mirage-render/Cargo.toml:18`：`vrm = ["bevy", "dep:bevy_vrm", "dep:bevy_shader_mtoon", "vrm-meta"]`；`:34 bevy = { version = "0.20", optional = true }`；`:35 bevy_vrm = { version = "0.5.0", optional = true }`
- 没开 `vrm` 时 `with_vrm`/`with_vrm_shot` **明确失败**（`offscreen.rs:292-310`、`:372-395` 的 `#[cfg(not(feature = "vrm"))]` 分支返回 `MirageError::Unavailable`）；没开 `bevy` 时 `BevyRenderer` 是桩（`crates/mirage-render/src/lib.rs:138-152`）
- **对「用户自带模型」意味着什么**：
  1. 用户自带 VRM **必须**走 `vrm` feature ⇒ Bevy 0.20.1 ＋ bevy_vrm 0.5.0 ＋ wgpu 全套进二进制。桌面端已经显式开了（`shadow-desktop/src-tauri/Cargo.toml:261-262`）⇒ **「默认档零 Bevy 代价」只对不接数字人的宿主成立**；桌面端早付了这份代价。
  2. `prepare_vrm`（`offscreen.rs:150`）**给每个用户模型写一份派生副本**进 `temp_dir()/mirage-vrm-cache/` ⇒ **用户自带的每个模型都会在磁盘留一份副本** ⇒ 删模型要连带清这个缓存，否则是残留文件。
  3. 适配层只改 shader 字面量（`vrm_surgery.rs:603 patch_shader_literals`）⇒ **VRM 0.x 与 1.0 都能进**（bevy_vrm 0.5.0 同吃两版）；VRM 0.x 的 MToon 字面量 serde_vrm 不认 ⇒ 靠这层适配（`vrm_surgery.rs:115 Variant::MToonV0Spec` 的注释即此事）。

---

## 2. 换装：当前栈的真实形态

### 2.1 规范侧：VRM 1.0 **没有**「服装槽」

VRMC_vrm 扩展的字段只有 `specVersion / humanoid / meta / firstPerson / expressions / lookAt`（官方规范 `VRMC_vrm-1.0/README.md`，本次实读）⇒ **没有 outfit / clothing 一类的槽位**。
⇒ 「换装」在 VRM 体系里**不是格式能力，是应用层能力**。

### 2.2 代码层实测能做什么

| 能力 | 状态 | 证据 |
|---|---|---|
| 换**渲染风格**（原样/真实/卡通/素模） | **已实现** | `vrm_avatar.rs:628 apply_vrm_style`：逐网格换 `MeshMaterial3d<StandardMaterial>` / `<MtoonMaterial>`；原材质缓存在 `vrm_avatar.rs:598 VrmStyleState`（切回要靠它） |
| 换**节点显隐**（同模换件的前提） | **零实现** | mirage 仓全量 grep `Visibility / Hidden / hide / Despawn` ⇒ 仅 `offscreen.rs:1812`（截图实体回收）一处命中；**没有任何一处操作模型节点的可见性** |
| 换**网格/材质集合**（文件级） | **工具已就位，但没有「换装」变体** | `vrm_surgery.rs:173 apply(bytes, variant)` ＋ `:191 write_vrm` ＋ `:208 to_vrm10`；`:115 Variant` 现有 10 个变体（vrm0 / vrm1.0 / mtoon×3 / multimesh / eyes / eyebones / spring-humanoid / no-spring）—— **`MultiMesh` 是「复制网格挪到画面外」，不是换装** |
| 运行时按节点名找到实体 | **可以（Bevy 层）** | bevy_vrm 0.5.0 把 VRM 当**普通 glTF** 加载：`bevy_vrm-0.5.0/src/loader.rs:20 pub struct Vrm { pub gltf: Gltf }`；bevy_gltf 0.20.1 把 glTF 节点名写进 Bevy `Name`（`bevy_gltf-0.20.1/src/loader/mod.rs:1050`、`:1779/1802/1830 entity.insert(Name::new(...))`）；Bevy 0.20.1 的 `Visibility` 组件在 `bevy_camera-0.20.1/src/visibility/mod.rs:83` |

### 2.3 结论（不凭印象）

**当前栈上「换装」的真实形态＝整模换（换整个 .vrm 文件）。**

理由三条：
1. **材质切换 ≠ 换装**：已实现的四档是**渲染风格**（卡通/素模/写实），改的是同一套网格的着色，不是服装。
2. **同模换件缺两个前提**：① 节点显隐在 mirage 侧**零实现**（要新写）；② **更根本的是模型通常不分件** —— 随包那份 `anna.vrm` 是「**单网格 1 个**」（`scripts/avatar-bundled-assets.json` 的 `role` 字段）⇒ **没有「衣服节点」可切**。
3. **VRM 1.0 没有服装槽**（§2.1）⇒ 任何「换件」都是应用自定的约定，不是格式给的。

⇒ 若一定要「同模换装」，**当前栈上唯一现成的落点是文件级手术**：`vrm_surgery` 加一个变体（例如「换材质组」或「标记某节点为隐藏」），用 `write_vrm` 产出派生 .vrm，再走 §1.3 的重建路径换上去。
**代价**：每个装扮一份磁盘副本 ＋ 一次渲染器重建 ＋ 手术台要新增变体与判据 ＋ **许可前置**（见 §5.3：`modification` 为 `prohibited` 的模型不许改）。

---

## 3. 客户端形象库

### 3.1 现在有什么：几乎为零

| 面 | 桌面端（Tauri 2 ＋ React） | 移动端（Flutter） |
|---|---|---|
| 形象数据面/命令 | 只有 8 条：`mirage_avatar_status / _frame / _set_pose / _play_motion / _reset / _natural_enabled / _natural_speaking / _natural_state`（`src-tauri/src/mirage_avatar.rs:31-163`；注册在 `src-tauri/src/lib.rs:557-571`）⇒ **没有一条与「选模型/列表/删除」有关** | **零** —— `shadow-mobile/lib` 全量 grep `mirage` **零命中**（数字人那条线在移动端整条未接） |
| 当前模型持久化 | **无**。路径来自 `find_model()`（`mirage_avatar_core.rs:508`）的候选表 ⇒ **没有「用户选过哪个」这个状态位** | 无 |
| 存储位 | 已有 `localStorage` 包装（`shadow-desktop/src/lib/storage.ts`）、`settingsStore.ts`、`tauri-plugin-store`（`src-tauri/Cargo.toml:216`）、海马体偏好面（`src/lib/appearanceMemory.ts`，uri `preference://theme/accent`） | `path_provider: ^2.1.0`（`pubspec.yaml:62`，仓内已多处用 `getApplicationDocumentsDirectory()` / `getApplicationSupportDirectory()`，如 `lib/services/ziti_config_service.dart:158`；Android 上映射到 app 私有 `filesDir`，见该文件 `:134-135`） |
| 文件选择器 | **没有** —— `src-tauri/Cargo.toml` 里**无** `tauri-plugin-dialog`；`package.json` 里**无** `@tauri-apps/plugin-dialog` | **已有** —— `file_picker: ^8.0.0`（`pubspec.yaml:120`）、`image_picker: ^1.1.0`（`:118`）、`permission_handler: ^11.3.1`（`:124`） |
| 许可展示 | 无 | 无 |
| 内置资产清单 | **有**（`scripts/avatar-bundled-assets.json`：id/file/bytes/sha256/license/upstream/kind/url/role/note）⇒ 形象库清单可以照它的结构做 | 无 |

### 3.2 形象库需要哪些面 ＋ 两端各自怎么落

| 面 | 桌面端落点 | 移动端落点 |
|---|---|---|
| 导入 | 新增 **Tauri 2 官方对话框插件** `tauri-plugin-dialog`（<https://v2.tauri.app/plugin/dialog/>）选 .vrm → Rust 侧复制进**应用私有目录**（Tauri 2 的 `app.path().app_data_dir()`，<https://v2.tauri.app/develop/calling-rust/#filesystem-and-path>） | `file_picker`（已在依赖里）→ `path_provider` 的 `getApplicationSupportDirectory()` |
| 列表 | 一份 JSON 清单（照 `scripts/avatar-bundled-assets.json` 的结构）＋ 私有目录扫描 | 同款 JSON 清单（放 app 私有目录） |
| 选中设为当前 | 新命令 `mirage_avatar_set_model(path)` → 宿主重建渲染器（§1.3） | **数字人在移动端未接** ⇒ 这一格要先接数字人 |
| 删除 | 删私有目录副本 ＋ 清单条目 ＋ 清 `temp_dir()/mirage-vrm-cache/` 派生副本 | 同款 |
| 当前形象持久化 | `storage.ts saveJson('avatar.current', …)` 或 `tauri-plugin-store` | `shared_preferences`（仓内已在用，见 `pubspec.yaml:107` 注释）或私有目录 JSON |

### 3.3 许可读数面：**已有，但字段不全**（形象库的硬前置）

- `crates/mirage-render/src/vrm_file.rs:139 pub struct VrmLicense` 现读字段：`title / license_name / license_url / license_type / allowed_user_name / commercial_usage_name / credit_notation / allow_redistribution / modification / spec`
  - `:167 from_json` **两版字段名都认**（0.x `allowedUserName` / 1.0 `avatarPermission`；0.x `commercialUssageName` / 1.0 `commercialUsage`；0.x `title` / 1.0 `name`）
  - `:227 is_cc0`（三条判据缺一不可）、`:259 allows_everyone`、`:271 allows_commercial_use`
- `crates/mirage-render/src/vrm_report.rs:45 VrmReport`（含 `license: VrmLicense`、meshes/bones/expressions/gaze/gaze_config/style）＋ `:119 vrm_report(path)` ⇒ **这份「模型体检报告」就是形象库该用的元数据面**
- ⚠️ **缺口**：VRM 1.0 的 `meta` 里 **`authors` / `copyrightInformation` / `contactInformation` / `references` / `thirdPartyLicenses` / `thumbnailImage` / `otherLicenseUrl` / 四个内容限制布尔（`allowExcessivelyViolentUsage` 等）**，`VrmLicense` **一个都没读**
  ⇒ 而 VRM 1.0 的 `creditNotation: required`（要署名）恰恰靠 `authors` ＋ `copyrightInformation` 落地 ⇒ **形象库要展示许可，必须先扩 `vrm_file.rs:139`**。

---

## 4. 宿主接线

### 4.1 桌面端：加一条命令就够（不必先改 mirage）

| 落点 | 改什么 |
|---|---|
| `shadow-desktop/src-tauri/src/mirage_avatar_core.rs` | `Avatar`（`:155`）加 `set_model(path)`：锁 → 取走旧 `mirage` → drop（安全，`offscreen.rs:664`）→ `build_with(path)` → 放回 → **重放**宿主侧状态（gaze / pose / style / natural enabled / seed / motion step）；`find_model()`（`:508`）加「显式路径优先」 |
| `shadow-desktop/src-tauri/src/mirage_avatar.rs` | 新命令 `mirage_avatar_set_model(path: String) -> Result<AvatarStatus, AvatarError>`（挨着 `:31-163` 那一族） |
| `shadow-desktop/src-tauri/src/lib.rs:557-571` | 注册新命令 |
| `shadow-desktop/src/lib/mirageAvatar.ts` | 新增 `setAvatarModel()`（照 `fetchAvatarStatus` / `callAvatar` 的形状） |
| `shadow-desktop/src/components/chat/MirageAvatarDialog.tsx` | 一个「选择 VRM 文件」入口（已有状态/帧/自然动作读数三块 ＋ 两个开关） |

⚠️ **重建不是瞬时的**：新渲染器要走一次 GPU 冷启动 ＋ 着色器编译（`offscreen.rs` 的 `INIT_TIMEOUT_MS = 60_000`、`RENDER_INIT_TIMEOUT_MS = 30_000`）⇒ 命令**必须异步**，界面先显示「正在换…」，否则 UI 会卡住。
⚠️ **冷启动实际耗时：未找到仓内读数**（本任务未实测）。

### 4.2 VRM 路径现在怎么传给 mirage：**环境变量**（不是运行时通道）

- 唯一通道是**进程启动前**的环境变量 `SHADOW_MIRAGE_VRM`（`mirage_avatar_core.rs:508 find_model()` 的候选 ①）⇒ 改它要**重启进程**
- ⇒ 交互式切换**不该**继续走环境变量；正确形态是**宿主把路径直接交给渲染器构造**（`with_vrm_shot(…, path, …)`），也就是 §4.1 那条命令
- 判据已钉住这个口子：`scripts/check-mirage-desktop.mjs:249-250`（"Rust 侧没有 SHADOW_MIRAGE_VRM 这个口子 ⇒ ⇒ 用户没法换模型"）⇒ 那一族判据把「换模型的入口」当成**必须存在**的东西

### 4.3 移动端与 VR 宿主线：**第一版只做桌面端**

- 移动端：`shadow-mobile/lib` 零 mirage 命中 ⇒ 数字人在移动端**整条线未接**（连帧通道都没有）⇒ 形象库建在没有画面的端上没有承载体
- VR：`apps/mirage-vr/src/main.rs:131` 现在只解析 **OpenXR 运行库**路径（`mirage_xr::loader::resolve_library_path(&json, &m.library_path)`）⇒ VR 是**独立进程、全屏独占**，VRM 加载路径尚未出现在那儿
- ⇒ **建议：第一版只做桌面端**。理由：① 桌面端是唯一有数字人承载体的一端；② 移动端数字人本身未接；③ VR 与前两者**不共享进程** ⇒ 库/清单/持久化三件都要各做一份，而第三份在 VR 侧尚无数字人 ⇒ 现在做等于造出第三套没人用的面。

---

## 5. 许可与合规

### 5.1 仓内已有的政策口径（不用重写）

- `docs/superpowers/specs/2026-12-09-avatar-system-design.md:135`：
  「许可写在 VRM 自己的 meta 里（VRM 1.0）⇒ ⇒ 我们**不打包任何模型、不代分发** ⇒ ⇒ 只在用户本地加载 ⇒ ⇒ 我们的义务是**读出并展示**许可，不是替用户做授权。」
- 同文件 `:158` 把「许可 —— 读出并展示 VRM meta 里的许可」列为第 ❷ 档的**第 7 条前置**
- 随包那份 `anna.vrm` 的许可已被逐条钉住：`scripts/avatar-bundled-assets.json`（`license: "CC0-1.0"` ＋ sha256 ＋ upstream 出处），且 `scripts/check-mirage-desktop.mjs:264-273` 判它必须带 sha256/bytes/许可/上游

### 5.2 规范侧要点（官方来源，本次实读）

- VRM 1.0 的 meta 在 `extensions.VRMC_vrm.meta`（0.x 在 `extensions.VRM.meta`）
  官方：<https://github.com/vrm-c/vrm-specification/blob/master/specification/VRMC_vrm-1.0/README.md> 与 <https://github.com/vrm-c/vrm-specification/blob/master/specification/VRMC_vrm-1.0/meta.md>
- **必填**：`name` / `authors` / `licenseUrl`（1.0 的 `licenseUrl` 应指向 VRM Public License <https://vrm.dev/licenses/1.0/>）
- **权限字段**（应用可据此**程序化**执行）：`avatarPermission`（onlyAuthor / onlySeparatelyLicensedPerson / everyone，默认 onlyAuthor）、`commercialUsage`（personalNonProfit / personalProfit / corporation，默认 personalNonProfit）、`modification`（prohibited / allowModification / allowModificationRedistribution，默认 prohibited）、`allowRedistribution`（默认 false）、`creditNotation`（required / unnecessary，默认 required）、四个内容限制布尔（默认全 false）
- ⚠️ **元数据是元数据，不是锁**：卖家的书面许可仍然管辖你买到的模型 ⇒ 两份都要读

### 5.3 结论与落点

**客户端要不要展示许可？—— 要。** ① 仓内政策已写死（§5.1）；② 展示是唯一能提醒用户「作者要求署名 / 禁止修改 / 只允许本人使用」的手段。

**授权责任边界**：用户自带模型 ⇒ **授权责任在用户**（我们不分发、不打包用户的模型）⇒ 客户端的义务是「**读出并展示**」＋「**不做会让用户越界的事**」。

落到落点：
1. **读** —— 扩 `crates/mirage-render/src/vrm_file.rs:139 VrmLicense`（补 `authors` / `copyrightInformation` / `thumbnailImage` / 内容限制布尔）⇒ 这是**形象库能展示许可的硬前置**
2. **传** —— 把 `vrm_report`（`vrm_report.rs:119`）经宿主命令暴露给前端（桌面端 rlib 直调即可）
3. **展** —— 库列表每条显示：模型名 / 作者 / 许可 / 允许谁用 / 能否商用 / 能否改 / 要不要署名，来源**一律取文件自带的 meta**
4. **不许越界的事**：
   - 客户端**不许**把用户模型**再分发**（不做「上传形象库 / 云同步」，除非用户显式同意且 `allowRedistribution` 为真）
   - 客户端**不许**做**模型修改**（换装＝改模型 ⇒ 走手术台派生副本前先看 `modification`：**prohibited 就不许改**；`allowModification` 允许改但不许再分发）
   - 内置随包那份 `anna.vrm` 是 CC0-1.0 ⇒ 可自由改
5. **一句必须有的提示**：导入用户模型时提示「该模型的授权由你负责；请遵守模型自带的许可（作者 / 商用 / 修改 / 署名）」——**只在导入时提示一次**，不在每次切换/每帧刷（遵循「交互本身自然，不加多余提示」）

---

## 6. 分档工作量

### 档 ① 一刀能做完的最小版：桌面端「选一个 VRM 路径并热切换」

**范围**：桌面端；只换**一个**模型；不做库、不做删除、不做移动端、不做换装、**不动 mirage 仓**。

| 落点文件 | 改什么 |
|---|---|
| `shadow-desktop/src-tauri/src/mirage_avatar_core.rs` | `Avatar`（`:155`）加 `set_model(path)`；`build()`（`:476`）泛化成 `build_with(path)`；`find_model()`（`:508`）加「显式路径优先」 |
| `shadow-desktop/src-tauri/src/mirage_avatar.rs` | 新命令 `mirage_avatar_set_model` |
| `shadow-desktop/src-tauri/src/lib.rs:557-571` | 注册新命令 |
| `shadow-desktop/src/lib/mirageAvatar.ts` | `setAvatarModel(path)` |
| `shadow-desktop/src/components/chat/MirageAvatarDialog.tsx` | 「选择 VRM 文件」入口（**第一刀可以先不加 `tauri-plugin-dialog`**，用路径输入框；插件留给库那一刀） |
| `scripts/check-mirage-desktop.mjs` | 加判据（现 77 条那一族） |

**前置条件**
1. 桌面端那三条五级相对 path 依赖**只在 `.worktrees/` 下成立**（既存红）⇒ 这一刀必须在**工作树**里做并在那里编、那里跑
2. 换模型后**重放**宿主侧状态（gaze / pose / style / natural enabled / seed / motion step）——§1.4
3. 命令**异步**（GPU 冷启动会卡）

**验收读数**
- `mirage_avatar_status().model`（前端 `AvatarStatus.model`）从旧路径变成新路径
- **画面指纹变了**：换前后两帧逐字节不同 ＋ 帧非全 0（读数：帧字节和／非零像素数）
- **换回来也成**：再切回旧路径仍 `ready: true`
- **不崩、不白屏**：失败时退回 2D 脸并带一句真原因（`AvatarStatus.reason`）
- **不许删用户原文件**（只读引用；派生副本在 `temp_dir()/mirage-vrm-cache/`，属可清理缓存）
- 判据级：`scripts/check-mirage-desktop.mjs` 全绿 ＋ `--self-test` 的变异探针被逮到

**工作量**：桌面端 Rust 约 80–120 行 ＋ 前端约 60–100 行 ＋ 判据 3–5 条 ＋（可选）插件依赖 1 行。**不需要动 mirage 仓。**

### 档 ② 需要补 mirage 侧能力的

| 能力 | 落点 | 说明 |
|---|---|---|
| 运行中换模型（渲染线程内，不重建） | `mirage-core/src/frame.rs:74 Renderer` 加 `set_model(path)`（**追加式默认失败**，遵守既有纪律）→ `mirage-embed/src/lib.rs` 转发 → `mirage-render/src/offscreen.rs:188 enum Cmd` 加 `SetModel(PathBuf)` → 渲染线程里 despawn 旧 `VrmInstance` ＋ `assets.load` 新文件 ＋ spawn 新的 | 表情表/注视声明现在是**建时**读的（`offscreen.rs:896`、`:926`）⇒ 命令里要**重新读**这两份并替换资源 |
| 重挂动作绑定 | 动作按**骨名**匹配（`crates/mirage-render/src/vrm_pose.rs` 的 `human_bone`/`our_bone`，导出见 `lib.rs:104`） | 新模型骨表不同（VRM 1.0 必填 15 根、0.x 17 根、anna 52 根；`vrm_surgery.rs:43 VRM1_BONE_NAMES` 是 55 根全集）⇒ 动作要**按新模型重映射/裁剪**，否则落空 |
| 同模换件（节点显隐） | mirage-render 新增「节点名 → 实体 → `Visibility`」（Bevy 侧可行：`bevy_camera-0.20.1/src/visibility/mod.rs:83`；节点名在 Bevy `Name` 上：`bevy_gltf-0.20.1/src/loader/mod.rs:1050`） | **先看模型分不分件**（多数 VRM 单网格）⇒ 这条先别做 |
| 换装（文件级手术） | `vrm_surgery.rs:115 Variant` 加变体 ＋ `:173 apply` ＋ `:191 write_vrm`；复用 `offscreen.rs:150 prepare_vrm` 的派生副本机制 | 许可前置：`modification == prohibited` 的模型不许做 |
| C ABI 那条线（移动端） | `mirage-embed/src/abi.rs:331/:379` 旁加 `mirage_set_model` ＋ `include/mirage.h` | ABI 纪律：**追加**函数，老宿主不受影响（`mirage/docs/2026-12-16-host-wiring-spec.md:119`） |

**工作量**：mirage 仓 Rust 约 300–500 行 ＋ 判据 10–20 条 ＋ ABI 头文件 1 处。
**什么时候值得做**：除非「热切换不能有冷启动卡顿」是硬要求，否则档 ① 之后先别动 mirage。

### 档 ③ 需要跨端与持久化的（形象库 UI ＋ 管理 ＋ 移动端）

| 落点 | 内容 |
|---|---|
| `crates/mirage-render/src/vrm_file.rs:139` | 扩许可字段（authors / copyrightInformation / thumbnailImage / 内容限制布尔） |
| `crates/mirage-render/src/vrm_report.rs:119` | 暴露体检报告给宿主 |
| 桌面端 | 新增 `tauri-plugin-dialog`（`src-tauri/Cargo.toml` ＋ `package.json`）＋ 私有目录（`app_data_dir`）＋ 清单 JSON ＋ `storage.ts` 存当前形象 ＋ 形象库面板 UI（挨着 `MirageAvatarDialog.tsx`） |
| 移动端 | `file_picker`/`path_provider` 已在依赖里；但**数字人本身要先接**（JNI / C ABI / FlutterExternalTexture）⇒ 这一格**跨两刀** |
| VR | `apps/mirage-vr` 独立应用 ⇒ 三件各做一份 ⇒ **建议不做**（§4.3） |

**验收读数**：导入一个用户 VRM ⇒ 库列表出现它（含许可字段 ＋ 缩略图）⇒ 设为当前 ⇒ 画面变了 ⇒ **重启应用后当前形象还在** ⇒ 删除 ⇒ 私有目录与缓存都清了 ⇒ **失败路径**：坏文件/非 VRM ⇒ 明确失败并说清原因，**不进库**。
**工作量**：桌面端库（不含移动端）约 400–700 行 ＋ 依赖 2 处 ＋ 判据 8–15 条；移动端另计（前置是数字人接线）；VR 不做。

---

## 7. 推荐的第一刀

**推荐：档 ①，范围再收一点 —— 只做「桌面端换模型命令 ＋ 路径入口 ＋ 宿主侧状态重放」；先不做文件选择器插件、不做库、不做换装。**

理由三条：
1. **它把「用户自己换形象」从「要改 mirage」变成「桌面端一刀」** —— 证据是 `mirage_avatar_core.rs:476 build()` 已经是现成的建渲染器实现，`offscreen.rs:664 impl Drop for BevyRenderer` 保证丢得干净 ⇒ **不必先动 mirage 仓**
2. **它是档 ②/③ 的必要前置**：没有「能换模型」这条命令，形象库 UI 背后没有可调用的后端（库＝一堆可切换的模型）
3. **它能立刻打掉最大的未知**：换模型时 GPU 冷启动要多久、宿主侧状态重放是否完整、失败兜底是否还在 2D 脸 —— 这三格**目前都没有读数**

**第一刀的边界（明确不做）**：不做库 / 不做删除 / 不做移动端 / 不做换装 / 不动 mirage 仓 / 不改版本号 / 不加 API 端点。
**第一刀的前置**：桌面端 cargo 编不过（既存红：五条五级相对 path 依赖）⇒ 这一刀要在 `.worktrees/<名字>/` 下做并在那里编、那里跑。

---

## 8. 未找到证据的地方（诚实清单）

| 问的 | 状态 |
|---|---|
| 桌面端「重建渲染器」的实际耗时（GPU 冷启动 ＋ 着色器编译） | **未找到仓内读数**；本任务未实测（只有 `INIT_TIMEOUT_MS=60_000`/`RENDER_INIT_TIMEOUT_MS=30_000` 这两个上限，`offscreen.rs`） |
| 桌面端真 Tauri 窗口里跑 mirage 这层 | 既存未验（只到「编得过＋判据全绿」）；本任务只读取证，未重跑 |
| 用户 VRM（尤其 VRM 1.0）在这条 Bevy 链上的真实加载/驱动读数 | 仓内真模型是 VRM 0.0（`anna.vrm`）；VRM 1.0 那条路有手术台变体与判据（`crates/mirage-render/tests/vrm_surgery.rs`），但**用户自带模型的真机读数没有** |
| 移动端 / VR 端的形象数据面 | **不存在**（移动端零 mirage 命中；VR 只解析 OpenXR 库路径） |
| `VrmLicense` 读 `authors` / 内容限制布尔 | **未实现**（`vrm_file.rs:139` 的字段清单里没有） |
| 「同模换件」在 bevy_vrm 0.5.0 上的节点级 API | **未找到 bevy_vrm 侧的现成 API**（它的 `Vrm` 资产只暴露 `gltf: Gltf`，`bevy_vrm-0.5.0/src/loader.rs:20`）⇒ 要自己走 glTF 节点名 ＋ Bevy `Name` 那一路 |
| 桌宠形态那条与形象库的交互 | 本任务未取证（不在问题面内） |

---

## 9. 外部来源

- VRM 1.0 扩展总览（实读）：<https://github.com/vrm-c/vrm-specification/blob/master/specification/VRMC_vrm-1.0/README.md>
- VRM 1.0 meta / 许可字段：<https://github.com/vrm-c/vrm-specification/blob/master/specification/VRMC_vrm-1.0/meta.md>
- VRM Public License 1.0：<https://vrm.dev/licenses/1.0/>
- VRM 官网：<https://vrm.dev/>
- Tauri 2 对话框插件：<https://v2.tauri.app/plugin/dialog/>
- Tauri 2 路径／文件系统 API：<https://v2.tauri.app/develop/calling-rust/#filesystem-and-path>
- Flutter `file_picker`：<https://pub.dev/packages/file_picker>
- Flutter `path_provider`：<https://pub.dev/packages/path_provider>
- bevy_vrm 0.5.0（本地 cargo registry 源码）：`~/.cargo/registry/src/<mirror>/bevy_vrm-0.5.0/src/loader.rs:20`
- bevy_gltf 0.20.1（glTF 节点名 → Bevy `Name`）：`~/.cargo/registry/src/<mirror>/bevy_gltf-0.20.1/src/loader/mod.rs:1050`
- bevy_camera 0.20.1（`Visibility` 组件）：`~/.cargo/registry/src/<mirror>/bevy_camera-0.20.1/src/visibility/mod.rs:83`
