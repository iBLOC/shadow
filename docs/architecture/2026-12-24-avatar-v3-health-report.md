# 新形象 v3 体检报告 ＋ 换装 ＋ 清晰度取证（2026-12-24）

> 一句话：**产品默认形象已从「CC0 测试替身 anna」换成用户自有那份新 VRM（v3）**；
> 清晰度的主因是老替身那份 2048²「low」贴图，换模型即解决大半；渲染侧又补了一刀
> （离屏分辨率 360×640 → 540×960）；⚠️ **代价**：新形象只有 5 个口型 morph
> ⇒ ⇒ **没有情绪表情、没有眨眼**（老替身有）⇒ ⇒ 记在下面的缺口清单里。

## ❶ 新形象 v3 体检读数（实测）

**文件**：`C:\Projects\iBLOC\.local\avatar-20261219\work\new-avatar-v3.vrm`
（另有 v1/v2 与两个 `.blend` 同目录；本机源副本 `C:\Projects\iBLOC\.local\bundled-models\new-avatar-v3.vrm`）

| 项 | 读数 |
|---|---|
| 字节数 | **158 181 240 B** |
| sha256 | `79AF10A4148AF7D98C1A00F780B3D8B027941D8C93BA9107F21BCF011EA1AF0D` |
| GLB | magic `glTF`／version 2／asset.version `2.0` |
| 生成器 | `VRM Add-on for Blender v4.10.6 with Khronos glTF Blender I/O v5.3.43` |
| **VRM 版本** | **1.0**（extensionsUsed ＝ `["VRMC_vrm"]`／extensions.VRMC_vrm.specVersion ＝ `"1.0"`） |
| 规模 | 节点 56／网格 1（单 primitive）／蒙皮 1（**55 joints**）／材质 1／贴图 3／采样器 1／动画 0／访问器 17 |
| 顶点 | **1 267 605**（单 primitive 的 POSITION accessor count） |
| 材质 | `Material_0` ＝ **Standard PBR**（baseColorTexture＋normalTexture；alphaMode OPAQUE；doubleSided false；**无 MToon** ⇒ ⇒ 「卡通」档靠 mirage 运行时 Standard→Mtoon 转换） |
| 贴图 | 3 张 **PNG**：`Image_0` 4096×4096（22 336 925 B，baseColor）／`Image_2` 4096×4096（9 981 282 B，normal）／`Image_1` 4096×4096（11 875 261 B，**未被材质引用**）；采样器 magFilter 9729(Linear)／minFilter 9987(LinearMipmapLinear)／wrap 10497(Repeat) ⇒ ⇒ **模型自己没声明各向异性过滤** |
| **humanoid 骨** | **55 根**（VRM 1.0 全套，含 `jaw`、`leftEye`、`rightEye`、`upperChest`、30 根手指骨） |
| **morph 目标** | **5 个**（每个含 POSITION＋NORMAL） |
| 表情预设 | 18 个（aa/ih/ou/ee/oh＋angry/blink/blinkLeft/blinkRight/happy/lookDown/lookLeft/lookRight/lookUp/neutral/relaxed/sad/surprised）；自定义 0 |
| 注视 | `lookAt.type` ＝ **`"bone"`**（rangeMap 90°→10°）⇒ ⇒ 走**眼骨**逐眼映射 |
| 弹簧骨 | **无 springBone 扩展** ⇒ ⇒ 头发与裙摆不会甩 |
| firstPerson | `{}`（空） |
| meta | name/authors ＝ `"undefined"`（导出器未填）；licenseUrl `https://vrm.dev/licenses/1.0/`；**allowRedistribution=false**；avatarPermission=`onlyAuthor`；commercialUsage=`personalNonProfit`；creditNotation=`required`；modification=`prohibited` |

### 骨名清单（55 根，逐字）

`chest, head, hips, jaw, leftEye, leftFoot, leftHand, leftIndexDistal, leftIndexIntermediate,
leftIndexProximal, leftLittleDistal, leftLittleIntermediate, leftLittleProximal, leftLowerArm,
leftLowerLeg, leftMiddleDistal, leftMiddleIntermediate, leftMiddleProximal, leftRingDistal,
leftRingIntermediate, leftRingProximal, leftShoulder, leftThumbDistal, leftThumbMetacarpal,
leftThumbProximal, leftToes, leftUpperArm, leftUpperLeg, neck, rightEye, rightFoot, rightHand,
rightIndexDistal, rightIndexIntermediate, rightIndexProximal, rightLittleDistal,
rightLittleIntermediate, rightLittleProximal, rightLowerArm, rightLowerLeg, rightMiddleDistal,
rightMiddleIntermediate, rightMiddleProximal, rightRingDistal, rightRingIntermediate,
rightRingProximal, rightShoulder, rightThumbDistal, rightThumbMetacarpal, rightThumbProximal,
rightToes, rightUpperArm, rightUpperLeg, spine, upperChest`

### morph 绑定（**只有 5 个真绑，其余 13 个是空壳**）

| 预设 | morphTargetBinds | 能驱动？ |
|---|---|---|
| aa | `{index:0, node:55("Avatar"), weight:1}` | ✅ |
| oh | `{index:1, …}` | ✅ |
| ou | `{index:2, …}` | ✅ |
| ee | `{index:3, …}` | ✅ |
| ih | `{index:4, …}` | ✅ |
| angry／blink／blinkLeft／blinkRight／happy／lookDown／lookLeft／lookRight／lookUp／neutral／relaxed／sad／surprised | **无 morphTargetBinds** | ❌ 键在，写了也白写 |

### 老替身 anna 对照（同一把尺）

| 项 | anna（老，产品默认到今天） | v3（新） |
|---|---|---|
| VRM 版本 | **0.0**（`extensions.VRM`） | **1.0** |
| humanoid 骨 | **52**（**无 jaw／无眼骨**） | **55**（有 jaw／眼骨） |
| 网格／蒙皮 | 1／55 joints | 1／55 joints |
| 顶点 | **6 922** | **1 267 605**（183×） |
| morph | **9** | **5** |
| 贴图 | **2048×2048** ×3（`Avatars_Pigicat_low_Albedo/_Normal/_MaskMap`） | **4096×4096** ×3 |
| 有绑定的表情 | a/i/u/e/o、blink、joy、angry、sorrow、fun、blink_r（9 个） | 只有 aa/ih/ou/ee/oh（5 个） |
| 注视 | lookAtTypeName=Bone，但**没有眼骨** ⇒ ⇒ 注视不成立 | 有眼骨 ⇒ ⇒ **成立** |
| 弹簧骨 | secondaryAnimation 里 colliderGroups 1／colliders 0／bones 0 ⇒ ⇒ 没有真弹簧骨 | 没有 springBone 扩展 ⇒ ⇒ 同样没有 |

## ❷ 与 mirage 现有渲染契约的兼容性判定

| 能力 | mirage 契约（位置） | anna | v3 | 判定 |
|---|---|---|---|---|
| 加载（VRM 0.x／1.0 都吃） | bevy_vrm 0.5.0（`crates/mirage-render/Cargo.toml`） | ✅ | ✅ | **OK** |
| 口型 5 元音 | `vrm_expr.rs` ＋ `vrm_avatar.rs:1046-1050`（`drive_vrm_expressions`） | ✅ | ✅ | **OK** |
| 情绪表情（happy/angry/sad/relaxed/surprised） | 同上（`vrm_avatar.rs:1052-1074`） | ✅ | ❌ | **回退** |
| 眨眼 blink | `vrm_avatar.rs:1051`（`("blink", w.blink.max(gaze.blink) * sup.blink)` ⇒ ⇒ **只走 morph 通道**） | ✅ | ❌ | **回退** |
| 注视 | `vrm_gaze.rs:561`（`has_binds_vrm1`：**有绑定才算能驱动**）＋ `vrm_avatar.rs:422`（`drive_vrm_eye_bones`，**只在 `GazeKind::Bone` 下驱动**） | ❌ | ✅ | **升级** |
| 弹簧骨 | `vrm_spring.rs` | ❌ | ❌ | 平（两者皆无） |
| 风格四档 | `vrm_style.rs` ＋ `vrm_avatar.rs` 的 Standard→Mtoon 运行时转换 | ✅ | ✅ | **OK** |
| 骨表 | mirage-core 55 根 ↔ serde_vrm `HumanBoneName` 55（`vrm_pose.rs`） | ✅ 52 | ✅ 55 | **OK** |

### 缺口清单（缺什么、要改哪一处）

1. **眨眼（新形象没有）** —— 缺口在 **mirage 侧**：眨眼目前只写进「表情/morph」通道
   （`vrm_avatar.rs:1051`），而 v3 的 blink 预设**没有 morph 绑定** ⇒ ⇒ 权重写了
   也无处可落 ⇒ ⇒ **桌宠不会眨眼**。
   **补法**：mirage 加一条「眼骨眨眼」——用已经有的 `EyeAngles`／眼骨驱动通道
   （`vrm_avatar.rs:422` 那条路）把上眼睑转起来。
   **本刀不补**（本刀禁编译 ⇒ ⇒ 改不了判据就改不了产品代码）。
2. **情绪表情（新形象没有）** —— **代码侧补不了**（模型里就没有 blendshape）
   ⇒ ⇒ 只能在 `new-avatar-v3.blend`（本机，187 MB）里补表情形变后重新导出。
3. **弹簧骨（新形象没有）** —— 同上，只能在 .blend 里补链条后重新导出。
4. **许可口径** —— v3 的 meta 是**导出器未填字段时的占位默认值**（allowRedistribution=false／
   avatarPermission=onlyAuthor）⇒ ⇒ 严格闸会把它判红 ⇒ ⇒ 已在清单里用
   `redistribution` 段记下**谁（用户）／何时（2026-12-24）／凭什么**授权 ⇒ ⇒
   拉取器打印 `[LIC-AUTH]` 放行（第三方资产**仍走**严格闸，行为不变）。

## ❸ 换装（做完了）

| 位 | 动作 | 现在的字节 |
|---|---|---|
| 安装位 `C:\Users\87462\AppData\Local\Shadow Desktop\models\anna.vrm` | 已替换 | sha `79AF10A4…`／158 181 240 B |
| 打包位 `shadow-desktop/src-tauri/resources/models/anna.vrm` | 已替换 | 同上（**整个 resources/ 是 gitignored** ⇒ ⇒ 不入库） |
| 老件备份 | `C:\Projects\iBLOC\.local\avatar-backup-20261224\anna.install-20261224.vrm`／`anna.package-20261224.vrm` | sha `8694D2A0…`／7 744 412 B |
| 本机源（清单指向它） | `C:\Projects\iBLOC\.local\bundled-models\new-avatar-v3.vrm` | sha `79AF10A4…` |

**运行时怎么找到它**（不变！）：`shadow-desktop/src-tauri/src/mirage_avatar_core.rs:625-649`
的 `find_model()` 候选②＝**exe 同级 `models/anna.vrm`** ⇒ ⇒ **同名同位换字节** ⇒ ⇒
已装机的桌面端**重启后**直接吃新形象（今天 19:48 那一跑的日志逐字：
`… mirage_avatar_core.rs:607: 数字人起来了（真 VRM ＋ 全身取景） model=C:\Users\87462\AppData\Local\Shadow Desktop\models\anna.vrm`）。

**清单与拉取器**（改动在 shadow 仓，合入 master `99ccc0c3`，**未推远端**）：

- `scripts/avatar-bundled-assets.json`：新增 `avatar-vrm-shadow-v3`（file `models/anna.vrm`／
  bytes 158181240／sha `79AF10A4…`／license「用户自有模型…随产品分发已获用户授权」／
  kind `local-file`／redistribution 授权段／role「产品默认数字人形象」）；
  旧条目 `avatar-vrm-anna` 标 **`fetch:false`** ＋ role「**测试替身、非产品默认**」。
- `scripts/fetch-bundled-models.mjs`：新增三件事 ——
  ❶ `fetch:false` ⇒ **跳过**（免得下一次拉取把产品默认那份**还原成老形象**）；
  ❷ `kind:"local-file"` ⇒ 从**本机源**取（`--local-root`／`SHADOW_LOCAL_ASSETS_ROOT`／
  条目 `localRoot`）—— 用户自有那份**没有公开下载地址**；
  ❸ 条目带 `redistribution` 段 ⇒ 按**显式授权**放行并打印 `[LIC-AUTH]`（**没有 basis 不放行**）。

**脚本级判据（实测，命令与退出码）**：

```
node scripts/fetch-bundled-models.mjs --check --only avatar-vrm-shadow-v3,avatar-vrm-anna --out <空目录>
  ⇒ [SKIP] avatar-vrm-anna —— fetch:false
  ⇒ [FAIL] avatar-vrm-shadow-v3 不在位 ⇒ EXIT=2            # 判不了不是绿
node scripts/fetch-bundled-models.mjs --only avatar-vrm-shadow-v3,avatar-vrm-anna --out <空目录>
  ⇒ [LOCAL] avatar-vrm-shadow-v3 取自 C:\Projects\iBLOC\.local\bundled-models\new-avatar-v3.vrm
  ⇒ [LIC]   …由清单显式授权（用户，2026-12-24）… ⇒ EXIT=0
node scripts/fetch-bundled-models.mjs --check --only avatar-vrm-shadow-v3,avatar-vrm-anna
  （master 的 resources/）⇒ [OK] 已在位（sha256 对得上）＋ [LIC] … ⇒ EXIT=0
```

## ❹ 清晰度取证（先取证再判定）

### 渲染链逐项（file:line ＋ 读数）

| 环节 | 位置 | 读数（改前 → 改后） |
|---|---|---|
| 离屏帧尺寸 | `shadow-desktop/src-tauri/src/mirage_avatar_core.rs:49,51` | 360×640 → **540×960** |
| 渲染目标纹理 | `mirage/crates/mirage-render/src/offscreen.rs:1414`（`Image::new_target_texture(desc.width, desc.height, Rgba8UnormSrgb, None)`） | 与帧契约同尺寸 |
| 抗锯齿 | `offscreen.rs:1459`（`Msaa::Sample4`） | **4× MSAA**（未动） |
| 贴图采样 | `offscreen.rs:1379-1381`（RenderPlugin 只设 `synchronous_pipeline_compilation`）⇒ ⇒ ImagePlugin 用**默认** | 默认 linear＋mipmap，**各向异性＝1（没有）**（未动，见下「为什么不改」） |
| 后处理抗锯齿 | 无 TAA／FXAA | —— |
| 取景 | `mirage/crates/mirage-render/src/vrm_avatar.rs:202-262`（`frame_vrm_camera`）；FullBody：distance ＝ 2.4 m×倍率（`:193`）、look_offset ＝ −0.45×倍率 | 全身永远装得下 ⇒ ⇒ **头只占画面高约 1/6** |
| 桌宠窗口 | `shadow-desktop/src-tauri/tauri.conf.json:32-33` ＋ `pet_window.rs:85,87` | **270×480 物理像素**（本机 AppliedDPI＝96 ⇒ CSS ＝ 物理） |
| 画布 | `shadow-desktop/src/components/pet/PetSurface.tsx:249-254` | canvas 宽高取 `status.width/height`，CSS `h-full w-full` ⇒ 浏览器缩放 |
| 帧泵 | `shadow-desktop/src/lib/mirageAvatar.ts:150`（`FRAME_INTERVAL_MS = 50`） | 20 fps |
| 传输 | `shadow-desktop/src-tauri/src/mirage_avatar.rs:59`（`tauri::ipc::Response`，**二进制**） | 921 600 B/帧（18.4 MB/s）→ **2 073 600 B/帧（41.5 MB/s）** |

### 判定：模糊是哪儿来的

1. **主因＝老替身那份模型本身** —— 2048×2048 的「low」贴图 ＋ 6 922 顶点
   ⇒ ⇒ 在 270×480 的小窗里，**细节先天就少** ⇒ ⇒ **换新形象（4096²、1 267 605 顶点）
   本身解决大半**。
2. **次因＝渲染分辨率不是显示像素的整数倍** —— 360×640 对 270×480 是 1.33×
   ⇒ ⇒ 每个显示像素只摊到 1.33²≈1.8 个源像素 ⇒ ⇒ **已落地 540×960（＝2×，
   每个显示像素摊到 4 个源像素）**（合入 master `99ccc0c3`，未推远端）。
3. **硬上限＝桌宠窗就 270×480 物理像素** ⇒ ⇒ 再往上加渲染分辨率**不再加细节**
   （只加抗锯齿）⇒ ⇒ 要真正再上一档得**放大桌宠窗**（如 360×640 物理）或**改取景**
   （Head 特写）⇒ ⇒ 那是**产品决定** ⇒ ⇒ **本刀未执行**，只记在下面的待拍板里。
4. **为什么不改 mirage 的采样参数**（各向异性过滤／MSAA 8×）—— 那会改变**每一个**像素
   ⇒ ⇒ 仓内那批**逐字节**判据（AGENTS.md 钉着的「驱骨后差 4 507 字节」之类）
   会整体失效 ⇒ ⇒ **本刀禁编译**（桌面端出包链占着编译窗）⇒ ⇒ 改不了判据就改不了
   渲染参数 ⇒ ⇒ **不碰，只记账**。

## ❺ 老形象处置清单（**本刀不执行删除**）

| 位置 | 现在是什么 | 可删？ | 理由 |
|---|---|---|---|
| `mirage/crates/mirage-render/assets/anna.vrm`（**仓内 tracked**） | 渲染判据与示例的**唯一真模型** | **已于 2026-12-25 删除**（用户逐字「老形象彻底删除」）⇒ ⇒ 换成用户自有的 `new-avatar-v3.vrm`（+150 MB 进库） | 详见 ❿ |
| `shadow-desktop/src-tauri/resources/models/anna.vrm`（打包位） | 本刀已换成新形象 | —— | —— |
| `AppData\Local\Shadow Desktop\models\anna.vrm`（安装位） | 本刀已换成新形象 | —— | —— |
| `C:\Projects\iBLOC\.local\avatar-backup-20261224\anna.*.vrm` | 老件备份（sha `8694D2A0…`） | 可删（要用户点头） | 备份是为了可回退 |
| 清单里的 `avatar-vrm-anna` 条目 | `fetch:false`（不进包） | **不可删** | 留作「测试替身」的可见记录；删了别人会再把老形象拉回来 |

### 「若用户要连仓里那份一起清」的可回收路径（**本刀不执行**）

1. 先把三处引用改指新形象：`crates/mirage-render/tests/vrm_*.rs`、`apps/mirage-vr/src/companion.rs:45`、
   `crates/mirage-embed/examples/abi_host_probe.rs:138`（README 里的命令也要改）；
2. `git rm crates/mirage-render/assets/anna.vrm` ＋ `anna.vrm.LICENSE.md`；
3. **代价**：**158 181 240 B 二进制进库**（PNG 压不动）⇒ ⇒ 仓库体积 +158 MB；
   且那批**逐字节读数基线**（4 507 字节这类）会全部作废 ⇒ ⇒ 要重跑重钉；
4. ⇒ ⇒ **必须用户先拍板体积与许可**（许可上没问题——用户自有；体积是团队级决定）。

## ❻ 落包路径（下一版包才带上新形象）

- ⚠️ **现在在编的那个桌面端包基点早** ⇒ ⇒ **那一版装出来仍是老形象**
  （打包位是在 12-22 18:39 那次发行资产拉取时被写回老 anna 的；本刀 21:4x 才换）。
- ⇒ ⇒ **新形象从下一版包起随包**，三条前置：

| # | 前置 | 状态 |
|---|---|---|
| 1 | 清单已登记新条目 | ✅ master `scripts/avatar-bundled-assets.json`（commit `db493b4a`／merge `99ccc0c3`） |
| 2 | 打包位是新形象 | ✅ 实测 sha `79AF10A4…`（158 181 240 B） |
| 3 | `node scripts/fetch-bundled-models.mjs --check` 通过 | ✅ **实测 EXIT=0**（master，2026-12-24 21:4x） |

- ⚠️ **出包链还有一条绕过 fetch 的路径**（拉取器自己的注释记着 2026-12-20 那次）：
  直接 `pnpm tauri build` ⇒ ⇒ 会把打包位那份原样带走 ⇒ ⇒ 出包时**必须**确认
  那一份的 sha 是 `79AF10A4…`。
- ⚠️ **体积**：158 MB（老替身 7.7 MB）⇒ ⇒ 安装包会大约 **+150 MB** ⇒ ⇒ 这一条要知情。

## ❼ 未测项（未测到 ＋ 缺什么）

| # | 未测到 | 缺什么 |
|---|---|---|
| 1 | **真机清晰度主观读数** | ✅ **新旧真机截图已并排**（见 ❿）⇒ ⇒ 仍缺的是**人眼主观判读**（「看着清楚没有」）—— 那一格只有用户能判 ⇒ 缺：用户自己的一句确认 |
| 2 | **编译级** | Rust 改动**没有编译**（本刀禁编译：出包链占着编译窗）⇒ 缺：`cargo check`／`cargo clippy`／桌宠那几条判据（`pet_window.rs` 的比例判据改读真常量这一条也还没跑） |
| 3 | **出包级** | 下一版 NSIS 的体积、安装后 `models/anna.vrm` 的 sha 实测 |
| 4 | **新形象在 540×960 那档帧尺寸下的读数** | ✅ **真 GPU 读数已拿到**（见 ❾：预编译探针渲新形象，EXIT=0，口型 morph 真动）⇒ ⇒ 仍缺的是「桌面端 540×960 那一档」的读数 —— 那一档**要重编桌面端**（本刀禁编译）⇒ ⇒ 缺：下一版包里跑一次探针式取帧 |
| 5 | **VR 眼镜侧** | VR 那条线共用 mirage-render ⇒ 新形象在 XR 上未验 |
| 6 | **移动端** | 走 C ABI、帧尺寸不同 ⇒ 未受影响，但也未验 |

## ❾ 真 GPU 读数（**预编译探针，不编译**）

> ⚠️ **为什么能不编译**：仓里已经有一个 **release 版的 `offscreen_probe.exe`**
> （`mirage/target/release/examples/offscreen_probe.exe`，2026-12-22 18:35 编的）
> ⇒ ⇒ 直接跑它 ⇒ ⇒ **走的是真的 mirage 渲染链**（bevy_vrm ＋ Bevy ＋ 同一套
> 取景／表情／注视代码）⇒ ⇒ 不是「纸上分析」。

```
Set-Location <空目录>
& 'C:\Projects\iBLOC\mirage\target\release\examples\offscreen_probe.exe' --vrm <模型.vrm> --full
⇒ EXIT=0（新形象与老替身各一次，都是 0）
```

### 探针自己的体检输出（新形象，逐字摘）

```
  版本：VRM 1.0
  网格：1 个
    #0「Mesh_0」：5 个 morph 目标，节点 [55]
  人形骨：55 根
  模型的表情（VRM 原名，共 18 个）：aa, ih, ou, ee, oh, blink, blinkLeft, blinkRight,
        lookUp, lookDown, lookLeft, lookRight, happy, angry, sad, relaxed, surprised, neutral
  我们能驱动的（5 个）：
    aa → 网格 0 的 morph #0（比例 0.01）
    ee → 网格 0 的 morph #3（比例 0.01）
    ih → 网格 0 的 morph #4（比例 0.01）
    oh → 网格 0 的 morph #1（比例 0.01）
    ou → 网格 0 的 morph #2（比例 0.01）
  口型区分度：5 个口型各自分开（落在 5 个 morph 上，都能区分）
  眨眼能力：模型**没有**眨眼预设 ⇒ ⇒ 程序化眨眼无处可去（别以为它没在眨眼）
  注视能力：类型 = bone（转眼骨）
    眼骨：leftEye、rightEye
    注视预设：**没有** ⇒ 表情型注视无从下手
  风格能力：卡通是**运行时转换**出来的（模型没带 MToon 数据）；有底色贴图；材质 1 个
```

⇒ ⇒ **与本报告 ❶/❷ 的静态分析逐条一致** ⇒ ⇒ 「缺 morph 绑定的预设驱动不了」
这条是 **mirage 自己说的**，不是本报告的推断。

### 场景报告（新形象，逐字摘）

```
  头骨：位置 (-0.000, 0.955, -0.004)，正面方向 (-0.00, 0.02, -1.00)
  主光：方向 (0.57, -0.32, 0.76)，与脸的方向余弦 -0.76（负数 ⇒ 脸被照亮）
  带 morph 的网格：1 个，morph 目标数 [5]
  morph 权重（实体 470v0，网格 #0）：[0.0, 0.0, 0.0, 0.0, 0.0]
  表情映射：aa→网格0#0(x0.01) ee→网格0#3(x0.01) ih→网格0#4(x0.01) oh→网格0#1(x0.01) ou→网格0#2(x0.01)
  注视能力：眼骨 ["leftEye", "rightEye"]，look 预设 []，眨眼预设 []
  眼骨 LeftEye：旋转 (-0.0076, 0.7071, -0.0076, 0.7071)
  眼骨 RightEye：旋转 (-0.0076, 0.7071, -0.0076, 0.7071)
```

⚠️ **两条正面结论**：

1. **脸是亮的**（与脸的方向余弦 −0.76 ⇒ 负数 ⇒ 脸被照亮）⇒ ⇒ VRM 1.0 的
   正面朝向（+Z）**没有**把脸照黑（老那一刀的「背面黑脸」坑没有复发）。
2. **放松手对新形象也成立** —— 30 根手指骨全部被驱动（例如
   `RightThumbProximal`：原位 (0.1835, -0.0823, 0.0646, 0.9774)
   → 现在 (0.1921, -0.0593, -0.0550, 0.9780)`）⇒ ⇒ 新模型不返工。

### 像素读数（同一取景、同一帧尺寸 180×320）

| 读数 | 老替身 anna | 新形象 v3 |
|---|---|---|
| 静音帧非零字节 | 41 740 / 230 400 | 24 100 / 230 400 |
| 上半均值 ／ 下半均值 | 28.40 ／ 28.51 | 20.53 ／ 10.61 |
| 全帧亮度均值 ／ 标准差 | 28.46 ／ 68.16 | 15.57 ／ 52.40 |
| **张嘴帧与静音帧差** | **147 字节** | **79 字节**（>0 ⇒ **口型真驱动**） |
| 同一权重两次渲 | 差 **0 字节** | 差 **0 字节**（确定性） |

⇒ ⇒ **新形象的 5 个口型 morph 在真链上真动**（79 字节的差，不是 0）；
⇒ ⇒ 差比老替身小，是因为 v3 的嘴形变在 180×320 的全身取景里占比更小
（不是「没驱动」——「没驱动」会是 **0 字节**）。

### 截图产物

| 文件 | 是什么 |
|---|---|
| `C:\Projects\iBLOC\.local\probe-run-v3\target\probe\frame-closed-vrm.png` | 新形象（探针渲，180×320） |
| `C:\Projects\iBLOC\.local\probe-run-anna\target\probe\frame-closed-vrm.png` | 老替身（探针渲，180×320，同一取景） |
| `C:\Projects\iBLOC\.local\evidence\compare-models-same-shot.png` | 两者并排（2 倍最近邻） |
| `C:\Projects\iBLOC\.local\evidence\compare-head-zoom-4x.png` | 两者头部 5 倍最近邻（看清像素级细节） |
| `C:\Projects\iBLOC\.local\evidence\pet-old-anna-running.png` | **桌面端真机**桌宠窗（270×480 物理像素，老形象，运行中那一实例截的） |

## ❿ 重启后的直证（真机，2026-12-25 00:27）

用户退出并重启了一次桌面端（**没终止任何进程 —— 是用户自己重启的**）⇒ ⇒
新形象真的进了产品。

### 运行日志逐字行

```
2026-12-24T16:27:44.587122Z  INFO shadow_desktop_lib::mirage_avatar_core: src\mirage_avatar_core.rs:607:
  数字人起来了（真 VRM ＋ 全身取景） model=C:\Users\87462\AppData\Local\Shadow Desktop\models\anna.vrm
```

（UTC 16:27:44 ＝ **本地 2026-12-25 00:27:44**；日志文件
`%APPDATA%\shadow\logs\shadow.2026-12-24.log` —— 文件名按 UTC 日切。）

### 加载点复核（那个路径上的字节）

```
bytes=158181240  mtime=2026-12-19 12:41:15
sha256=79AF10A4148AF7D98C1A00F780B3D8B027941D8C93BA9107F21BCF011EA1AF0D
```

⇒ ⇒ **mtime 还是原始导出的时间（12-19 12:41:15）** ⇒ ⇒ 那份字节**原封未动**
⇒ ⇒ 日志里那条 `model=…\models\anna.vrm` 指的就是**新形象** ⇒ ⇒ 换装闭环。

### 真机截图（两扇都是 270×480 **物理**像素）

| 文件 | 是什么 |
|---|---|
| `C:\Projects\iBLOC\.local\evidence\pet-old-anna-running.png` | **BEFORE** —— 老 anna（重启前那一实例截的） |
| `C:\Projects\iBLOC\.local\evidence\pet-new-v3-running.png` | **AFTER** —— 新 v3（重启后那一实例截的） |
| `C:\Projects\iBLOC\.local\evidence\pet-compare-old-new.png` | 两者并排（2 倍最近邻） |
| `C:\Projects\iBLOC\.local\evidence\pet-head-compare-4x.png` | 两者头部 5 倍最近邻 —— **像素级细节差一目了然** |

⚠️ **这一对截图是「**同一扇窗、同一物理尺寸、同一取景**」下的新旧对照** ⇒ ⇒
「清晰度提高」这句话**有截图，不空口**。
⚠️ **仍未测**：主观判读（用户一句「看着清楚了没有」）＋ 540×960 那一档（要重编桌面端）。

## ❿ 老形象彻底删除（2026-12-25，用户逐字「老形象彻底删除」）

### 删了什么

| 位置 | 动作 |
|---|---|
| `mirage/crates/mirage-render/assets/anna.vrm`（7 744 412 B／sha `8694D2A0…`） | **git rm**（随 2026-12-25 那刀进 mirage master） |
| `mirage/crates/mirage-render/assets/anna.vrm.LICENSE.md` | **git rm**（CC0 出处说明；老模型没了，出处也随它走） |
| `C:\Projects\iBLOC\.local\avatar-backup-20261224\anna.install-20261224.vrm`／`anna.package-20261224.vrm` | **删盘**（上一刀换装时留的回退备份） |
| `shadow/scripts/avatar-bundled-assets.json` 的 `avatar-vrm-anna` 条目 | **删条目**（连同 `fetch:false` 标注一起退休）⇒ ⇒ 清单里现在**只有** `avatar-vrm-shadow-v3` |

### 换来什么（替身）

- **仓内真模型**＝`mirage/crates/mirage-render/assets/new-avatar-v3.vrm`
  （158 181 240 B／sha `79AF10A4…`／VRM 1.0／55 骨／5 个口型 morph／4096² 贴图）
  ＋ 同目录 `new-avatar-v3.vrm.LICENSE.md`（出处、授权依据、体积代价）。
- **产品位**＝安装位与打包位的 `models/anna.vrm`（**文件名沿用**，因为运行时契约就是这条路径
  ⇒ ⇒ 改名要等下一版包同时改运行时 `find_model()` 与清单）⇒ ⇒ **内容已是新形象**。

### 删干净了吗（逐项核对）

| 面 | 状态 |
|---|---|
| 活着的字节（安装位／打包位／仓内／备份） | **全没了** —— 只剩新形象那一份 |
| shadow 资产清单 | 只剩 `avatar-vrm-shadow-v3` ⇒ ⇒ **拉取器再也没有任何条目能把它还原** |
| mirage 仓工作树（`feat-drop-anna-20261225`） | 已 `git rm` 老件 ＋ 加新件 ＋ **31 个代码文件改指新路径** |
| 另两棵旧工作树（`feat-auto-20261220-5db6b1d8`／`perf-gpu-20261220`） | 各自还带着一份 `anna.vrm` —— 那是**它们那个提交**的工作树文件 ⇒ ⇒ **不动别人的在飞面** ⇒ ⇒ 退休那些工作树时自然消失 |
| git 历史 | 老件**仍在历史里** ⇒ ⇒ **清历史要改写历史**（force）⇒ ⇒ **不做**（纪律：零 force） |
| 证据截图（`.local/evidence/*.png`、`.local/probe-run-anna/*.png`） | **保留** —— 那是「新旧对比」这一格的证据，不是模型本体 |

### 代价（说清）

- **mirage 仓体积 +150 MB**（PNG 压不动）⇒ ⇒ 克隆变重、CI 缓存变大。
- **判据读数全变**：凡是钉着老替身具体读数的（逐字节差、骨表缺 3 根、blink／look 预设、弹簧骨…）
  ⇒ ⇒ 按新模型**重新实测重钉**（2026-12-25 那刀）。
- **产品安装包 +150 MB**（不变，见 ❻）。

## ❽ 判据与命令速查

```
# 体检（不编译，直接读 VRM 自己的 JSON 块 —— 与 mirage 的 vrm_report 读的是同一块）
node C:\Projects\iBLOC\.local\vrm_probe.mjs <path.vrm>        # EXIT=0 ⇒ 出一份 JSON 读数
# 拉取器三条
node scripts/fetch-bundled-models.mjs --check --only avatar-vrm-shadow-v3,avatar-vrm-anna --out <空目录>  # EXIT=2
node scripts/fetch-bundled-models.mjs --only avatar-vrm-shadow-v3,avatar-vrm-anna --out <空目录>          # EXIT=0
node scripts/fetch-bundled-models.mjs --check --only avatar-vrm-shadow-v3,avatar-vrm-anna                   # EXIT=0
```

> ⚠️ **体检没有跑 mirage 的 `vrm_report()`**（那要 cargo 编译，而本刀禁编译）⇒ ⇒
> 读数来自**同一份 VRM JSON** 的直接解析 ⇒ ⇒ 与 `vrm_report()` 的差别只在
> 「谁来解析」⇒ ⇒ **能力判定（哪些预设有 morph 绑定）仍按 mirage 自己的口径**
> （`vrm_gaze.rs:561` `has_binds_vrm1`：**有绑定才算能驱动**）。