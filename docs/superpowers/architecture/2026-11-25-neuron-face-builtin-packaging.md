# 人脸模型内置 ＋ 随发行包走 —— 「零配置」是怎么兑现的

> 状态：**2026-11-25 落地**（neuron 侧实现 ＋ 桌面安装包打包 ＋ 闸 G17）。
> 配套台账：父仓 `AGENTS.md` U+38DC 条。

## 0. 一句话

用户要的是「人脸模型**内置在枕叶**中、**无需配置**、**打包进安装包**」——
而实测的落点是：**权重落在 neuron（大脑）里，不落在枕叶里**；
枕叶**按仓内既有架构**（「视觉推理委派 neuron over HTTP」）只负责调用与身份串联。

## 1. 为什么落点是 neuron 而不是枕叶

| 事实 | 读数 |
|---|---|
| 枕叶**不在安装包里** | 移动端 `.so` ＝ thalamus ＋ ACP ＋ telencephalon ＋ 单一 neuron（`shadow-mobile/AGENTS.md` 明载「不含枕叶」）；枕叶是独立进程（`LobeApp` 127.0.0.1:9300） |
| 端脑**没有**枕叶依赖 | `telencephalon/Cargo.toml` 无 `occipital` 路径依赖 |
| 枕叶**自己不做推理** | `occipital/Cargo.toml` 明写「All vision inference is delegated to neuron via HTTP. No local ML deps」 |

⇒ ⇒ 「打包进安装包」⇒ ⇒ 只能落在 **neuron**（安装包里的大脑）⇒ ⇒ 枕叶继续当调用方。

## 2. 两个模型（都 Apache-2.0）

| 角色 | 模型 | 尺寸 | 许可 |
|---|---|---|---|
| 检脸 ＋ 5 关键点 | **YuNet**（OpenCV Zoo，2023mar 导出） | 232,589 B | Apache-2.0 |
| 128 维嵌入 | **MobileFaceNet**（Qualcomm AI Hub Models v0.67.0，ArcFace loss 训的，模型卡称 LFW 99.48%） | 378,799 B ＋ 外部权重 3,947,008 B | Apache-2.0 |

⚠️ MobileFaceNet 的 ONNX 是 **external data** 布局 ⇒ ⇒ `.data` **必须与 `.onnx` 同目录**
（neuron 的 `resolve_face_models` 会检查并明确报错）。

## 3. 执行后端：tract（纯 Rust）

⇒ ⇒ **发行包不必带 `onnxruntime.dll`**（实测那东西 22.6 MB）。

⚠️ **代价写在脸上**：同一份 YuNet，onnxruntime **3.3 ms** vs tract **1900 ms**（约 577×）。
tract 是朴素 conv ＋ 单线程 ⇒ ⇒ 这条能力目前**不适合逐帧实时**。
下一刀该给 face 模块一个 onnxruntime 后端（声纹那条腿已经用 ort 了）。

## 4. YuNet 解码口径（**由 cv2 官方正控逐像素验证** —— 别凭直觉改）

这份导出是 **12 个输出张量**（**不是**「一个 `[1,N,15]` 的大张量」）：
`cls_8/16/32`、`obj_8/16/32`、`bbox_8/16/32`、`kps_8/16/32`。

| 项 | 口径 | 备注 |
|---|---|---|
| 输入 | 整图 resize 到 **640×640**（不保持长宽比），**raw 0..255**，**BGR** | 除 255 会让 obj 头恒 0 |
| 中心 | `((col + b0)·stride, (row + b1)·stride)` | 不是 `col·stride` |
| 宽高 | `w = exp(b2)·stride`、`h = exp(b3)·stride` | **是 exp** |
| 分数 | **√(cls × obj)** | cv2 报的是**几何平均**（实测四张脸全部吻合） |
| 关键点 | `((col + k0)·stride, (row + k1)·stride)` | **网格口径**，不是 `center + k·(w,h)` |
| NMS | IoU 0.3，且框**取整**（OpenCV 用整数 `Rect`） | 源码 `Rect2i(int(x1), int(y1), int(w), int(h))` ⇒ ⇒ **截断**（C++ `int()`），**不是四舍五入**、也不是 `x2 − x1` |

## 5. 关键点顺序：**图像左右**，不是被摄者左右

曾按「被摄者左右」把眼睛与嘴角**两两对调** ⇒ ⇒ 5 点拟合残差 **~27 px**（模板像素）。
实测 **as-is 只有 3–5 px** ⇒ ⇒ YuNet 与 arcface 模板**都是「图像左右」口径** ⇒ ⇒ **不许换位**。

## 6. 归一化：arcface 口径

`(x − 127.5) / 128`（**不是** `[0,1]`）。实测 ÷255 口径下同人与异人的余弦**几乎糊在一起**。

## 7. 打包契约（**零配置怎么兑现**）

- **清单唯一真相**：`scripts/neuron-bundled-models.json`（逐条钉 sha256 ＋ bytes ＋ 许可 ＋ 上游）；
- **拉取器**：`scripts/fetch-bundled-models.mjs`（自带最小 ZIP 解包器 ⇒ 不依赖 tar／unzip；
  拉来的字节**对不上 sha256 就不装**）；
- **落地**：`shadow-desktop/src-tauri/resources/models/face/` ⇒ ⇒ Tauri 的 `bundle.resources` 带走；
- **运行时找得到**：neuron 的 `builtin_model_dirs()` 覆盖 **4 种发行布局**
  （exe 同级／`resources/`／Linux deb 的 `../Resources`／macOS `Contents`）；
- **发行链自动拉**：发行入口 `scripts/release-desktop.mjs`（**CI 的桌面发行 job 走的就是它**）
  在**构建之前**先跑拉取器 ⇒ ⇒ **发行机也不配置** ⇒ ⇒ 权重对不上 sha256 ⇒ ⇒
  **不构建**（宁可没有包，不发一个没有权重的包）；
- **闸 G17**：`渠道 ⇒ 清单 ⇒ Tauri 映射` 三处对账（开 `face-embedding` 的渠道必须声明那些权重；
  清单的 `channels` 反向引用必须与渠道表一致；sha256／bytes／许可必须钉死）；
  **G17(f) 加固**：发行入口**必须真的调用**拉取器（原来只查「文件在不在」⇒ ⇒ 「文件在」≠「会被调用」）。

## 8. 读数

| 级别 | 读数 |
|---|---|
| 编译级✔ | neuron `--features face-embedding` ⇒ EXIT=0；枕叶 `cargo check` ⇒ EXIT=0（`--offline` 编不过是存量：`metrics-exporter-prometheus` 不在本地缓存） |
| 判据级✔ | neuron `--lib face` ⇒ **55 过 / 0 红**（⚠️ 复跑时先红了一条：`every_bundle_layout_is_a_candidate` 硬编码 POSIX 后缀 ⇒ Windows 上恒不匹配 ⇒ ⇒ 已改成用 `join` 构造期望路径 ⇒ ⇒ 跨平台判据才绿；**新 +1 条口径判据**把「cv2 用四舍五入」那个错假设钉死为假） |
| 真机级✔（运行时找得到） | **4 种发行布局各放一次真权重** ⇒ ⇒ **4/4 都解析成功**（① `<exe>/models/face` ② `<exe>/resources/models/face` ③ `<exe>/../Resources/models/face` ④ `<exe>/../models/face`）⇒ ⇒ external data（`mobile_facenet.data`）**每次都被认出来** ⇒ ⇒ 这一格从「候选列表存在」升级成「**每个候选位真能用**」 |
| 真机级✔（检脸·单脸） | 与 `cv2.FaceDetectorYN` **吻合到小数第 4 位**：obama 1 张 score 0.946716（cv2 0.9469，差 1.8e-4）、框差 ≤0.09 px、关键点差 ≤0.09 px；einstein 0.922362（cv2 0.9224） |
| 真机级△（检脸·密集小脸） | 群像（2048×1150）：Rust **79** 张 vs cv2 **78** 张 ⇒ ⇒ 差的是**分数 0.30–0.43 的边缘候选** ⇒ ⇒ **口径三重钉死**（OpenCV 源码 ＋ cv2 正控 ＋ ORT 复刻同得 78）⇒ ⇒ 差异归因＝**tract 与 onnxruntime 的 ~1e-4 数值差在阈值边缘翻转** ⇒ ⇒ **不是口径错** ⇒ ⇒ 但**不许说「逐张逐位一致」** |
| 真机级✔（判别力） | 40 张 LFW（身份标签来自文件名）：同人 34 对 [0.2715, 0.8001]、异人 746 对 [−0.2251, 0.4217] ⇒ ⇒ **最佳阈值 0.2896 ⇒ 准确率 99.23%**（同人命中 33/34，异人误判 5/746） |
| 真机级△（嵌入） | Rust 与 Python（onnxruntime＋cv2）的**嵌入余弦只有 0.78–0.94** ⇒ ⇒ 框/分数对齐了但**向量没逐位对上** ⇒ ⇒ 归因：5 点对齐的求解器不同（我们的 Horn 残差 3.0 px vs cv2 RANSAC 3.8 px ⇒ **我们更准**），而模型对 ~3 px 的对齐差很敏感 |
| 闸级✔ | 父仓 `check-neuron-accel-chain.mjs` ⇒ **20 条全绿**（含新闸 G17）＋ **G17 反向验证**（退化副本：拆 resources 映射／改坏 sha256 ⇒ ⇒ 必红；真源未动） |
| 产品级✔（打包落点） | **最小 Tauri 探针**（照抄同一份 `bundle.resources` 映射：源 `resources/models/face/…` ⇒ 目标 `models/face/…`）⇒ ⇒ Tauri v2 的 NSIS 打包器生成的 `installer.nsi` **逐字**写着 `CreateDirectory "$INSTDIR\models\face"` ＋ `File /a "/oname=models\face\yunet.onnx"` ⇒ ⇒ **权重装在 exe 同级**（exe 也在 `$INSTDIR`）⇒ ⇒ **命中 neuron 的第 1 个候选 `<exe>/models/face`**；安装包 **5.51 MiB**（exe 约 1.1 MB ＋ 4.4 MB 权重）｜⚠️ 探针解析到 tauri **2.12.7**（desktop 是 2.11.2，同一 2.x 线／同一 bundler）｜⚠️ **desktop 本体的真构建仍没跑过** —— 堵点是**存量**的：Rust `tauri` 2.11.2 vs NPM `@tauri-apps/api` 2.12.5 ⇒ Tauri CLI 要求 major/minor 一致 ⇒ ⇒ 直接拒绝构建（**与本刀零交集**） |
| 产品级△（发行链） | ✅ **发行链这一环已闭环**：`release-desktop.mjs`（**CI 的桌面发行 job 走的就是它**）在构建之前自动拉权重并校验 sha256（拉不到／校验不过 ⇒ ⇒ **不构建**）；本地实测 `fetch-bundled-models.mjs --check` ⇒ **3 个权重就位且 sha256 全过（EXIT=0）** |

### 8.1 口径三重钉死（**读数不是 claim**）

「与 cv2 一致」这句话，本刀**曾经写成过**「逐框逐分对齐」——**那是过度声称**。
追下去才发现：单脸那张确实吻合到小数第 4 位，**密集小脸那张差一张**。

| 钉法 | 手段 | 读数 |
|---|---|---|
| ① 源码 | OpenCV `modules/objdetect/src/face_detect.cpp` | `Rect2i(int(x1), int(y1), int(w), int(h))` ⇒ **截断**（C++ `int()`）｜`score = sqrt(cls·obj)`｜框 = `(cx−w/2, cy−h/2, w, h)`，**w/h 各自独立** |
| ② 官方正控 | `cv2.FaceDetectorYN`（同权重、同输入、同阈值） | 群像 **78** 张；obama score 0.9469 |
| ③ 独立后端复刻 | onnxruntime 自己跑同一份 ONNX ＋ 复刻解码/NMS | 群像 **78** 张（与 ② 一致）⇒ ⇒ **口径复刻正确** |

⇒ ⇒ 三条**互相独立**的路指向同一个口径 ⇒ ⇒ **口径这一格是钉死的**。

⚠️ **但 Rust 侧是 79 张** ⇒ ⇒ 差的 3 张是**分数 0.30–0.43 的边缘候选**
（一张在 ORT 侧存在但被 IoU>0.3 抑制、两张在 ORT 侧分数没过 0.3）
⇒ ⇒ 归因：**tract 与 onnxruntime 的数值差 ~1e-4**（obama 分数差 1.8e-4 就是它）
⇒ ⇒ **在阈值边缘（score≈0.3、IoU≈0.3）翻转了判定**。

⇒ ⇒ 通形：**「逐位一致」是 claim，「差 1e-4」才是读数** —— 把 claim 写成读数
就是**把不确定说成了确定**；而**数值差平时看不见，只在阈值边缘显形**
⇒ ⇒ 判「跨后端复现」对不对，要**专门造一个阈值边缘的样本**才测得出来。

## 9. 仍然欠着

1. **移动端（APK）**：权重要从 APK 的 assets 拷到 App 的 `filesDir`（Kotlin 交 `data_dir` 那条路）
   ⇒ ⇒ 那一格**没接** ⇒ ⇒ 移动端渠道**故意不声明** `face-embedding`（不许假装有）；
2. **独立服务器渠道**同理（没有 Tauri 的 resources）；
3. **发行构建**没跑过 ⇒ ⇒ 产物级读数欠；
4. **tract 的 577× 性能代价** ⇒ ⇒ face 模块的 onnxruntime 后端未做；
5. **嵌入没有与 cv2 流水线逐位对上**（余弦 0.78–0.94）⇒ ⇒ 是取舍待定，不是修不动；
6. 枕叶人脸链的**存储侧**（海马体 faces/persons 那条 `lance-graph` cfg 恒假）**仍未接**。
