# neuron 的打包 ＝ 大脑的「渠道」（2026-11-25）

## ① 一句话结论

**neuron 自己不打包 —— 它是「大脑的一个零件」；打包的是大脑，按渠道产出不同产物。**

- **「neuron 只有大脑能引用」是绝对禁止** —— 实测（2026-11-25，CI 检出的 14 个仓）：neuron's 依赖边**只有端脑那一条** ⇒ ⇒ 叶区（diencephalon／hippocampus／prefrontal／synapse）的依赖图里**没有 neuron**（**「不在图里」**），桌面端也没有 neuron 依赖边 ⇒ ⇒ 规则**目前守住了** ⇒ ⇒ 但它必须被**钉住**（闸 G13）⇒ ⇒ 否则它只是一句口头纪律。
- **「neuron 的 feature 集由渠道决定」** —— 渠道＝大脑按宿主形态（桌面／手机／独立服务器）产出的不同产物 ⇒ ⇒ 渠道 ⇒ 大脑的档 ⇒ 端脑的档 ⇒ neuron 的档，**逐跳转发** ⇒ ⇒ 「源码里有」与「产品里有」之间隔着的就是这条链（见 §⑪⓬ 那一刀）。

## ② 渠道表（唯一真相：`scripts/neuron-channels.json`）

| 渠道 | 宿主 | 构造档 | 产物 | neuron 打开的档 | 注 |
|---|---|---|---|---|---|
| `desktop-cpu` | 桌面端 | `--features face-embedding` | `shadow-desktop.exe`（内嵌大脑） | `candle` | **出厂默认发行档**（刀 11 起由发行入口按渠道表决定） |
| `desktop-gpu` | 桌面端 | `--features flash-attn,face-embedding` | `shadow-desktop.exe`（带 CUDA FA2） | `candle／cuda／flash-attn` | **构建期要 nvcc**；**发行档切这一档已落（刀 11）** ⇒ ⇒ 只发 windows／linux（macOS 的 GPU 是 Metal ⇒ 见 known_gaps） |
| `mobile-android` | 移动端 | `--no-default-features --features mobile-memory` | `libencephalon.so`（aarch64-linux-android） | `candle` | Android 没有 CUDA ⇒ 一律不带 GPU／FA |
| `standalone-server` | 独立大脑 | `--no-default-features --features "telencephalon hippocampus"` | `encephalon-server.exe` | `candle` | 代理运行时 ＋ 端脑 ＋ 海马体 |

⇒ ⇒ 这张表**不许**只活在文档里 ⇒ ⇒ 它是 JSON ＋ **闸 G15／G16 拿它跟各仓 manifest 对账**（沿转发边算出来的 neuron 档，必须等于表里写的）。

**⚠ 平台 × 后端（刀 11 补的）** —— 渠道表原来把「GPU 档」写成**一个跨三平台的档** ⇒ ⇒ 那是一句**假话**（Windows／Linux 是 CUDA，macOS 是 Metal）⇒ ⇒ 现在每个渠道都写清 `platforms` ＋ `gpu_backend`，且顶层有一张**平台表** ⇒ ⇒ 闸 **G18** 逐条核对 ⇒ ⇒ 而 macOS 的 Metal 那一档（`neuron/metal`）**一跳都没转** ⇒ ⇒ 它明写在表里的 `known_gaps` ⇒ ⇒ 闸 **G20** 逐跳核对「真的还没接」（不许偷偷接了却还记成 gap）。

**⚠ 发行段（`release`）** —— 「这一档怎么发出去」也是表的一部分：命令、构建期前置条件（`requires`）、缺前置条件时怎么办（`missing_requirement_behavior`）⇒ ⇒ 闸 **G19** 拿它跟发行入口对账 ⇒ ⇒ **发行链不许硬编码 feature**。

## ③ 三条纪律

1. **持有方唯一** —— 除端脑／大脑外，任何仓不许有 neuron 依赖边（那是**第二个推理宿主**的入口）⇒ 闸 **G13**。
2. **逐跳转发** —— 渠道 ⇒ 大脑 ⇒ 端脑 ⇒ neuron，每一跳都要**显式**写；GPU 档每跳显式蕴含 CUDA ⇒ 闸 **G1～G8**。
3. **默认档不带 GPU** —— 构建期要 nvcc ⇒ ⇒「**能编**」比「快」更要紧 ⇒ 闸 **G9～G12**。

## ④ 读数（分档）

- **依赖图级✔**：叶区四仓（diencephalon／hippocampus／prefrontal／synapse）的依赖图里**没有 neuron**（闸的措辞是「**不在图里**」）；桌面端也没有 neuron 依赖边 ⇒ ⇒ 活仓**只有端脑**引用 neuron。
- **产物层✔**：手机 APK 的 `libencephalon.so` ／ 桌面端 `shadow-desktop.exe` ／ android-target 的 `libencephalon.so` ⇒ ⇒ **每个渠道一个带 runtime 的产物** ⇒ ⇒ **没有第二套运行时**（这正是「分渠道打不同的 so」在产物层的形状）。
- **闸级✔**：父仓 `scripts/check-neuron-accel-chain.mjs` ⇒ **20 条全绿**（EXIT=0）—— G17 是内置权重对账（另一个会话落的），G18／G19／G20 是刀 11 的三条。
- **声明层✔**：4 个渠道的「neuron 打开的档」**逐个对账对上**（沿转发边算出来的 == 表里写的）。
- ✅ **解析层（刀 11 解了桌面端那一半）**：桌面端锁文件里 `regex 1.13.1` 与 mistralrs 的 `serde-saphyr`（要 `<1.13`）冲突 ⇒ ⇒ 桌面端**解析不过** ⇒ ⇒ **已把 `regex` 钉到 1.12.4**（`open-lark` 的 `^1.10` 仍满足）⇒ ⇒ 解析恢复 ⇒ ⇒ ⚠️ **兄弟仓（telencephalon／encephalon）自己那份锁冲突仍在** ⇒ ⇒ 那一格仍靠 scratch 探针取读数。

## ⑤ 仍然欠着的

1. ✅ **发行档切 GPU 档**（刀 11 已落，§⑦）—— 发行链现在**按渠道表**决定档位（`scripts/release-desktop.mjs`）⇒ ⇒ Windows 发行 job 装 CUDA 工具链 ⇒ ⇒ 走 **desktop-gpu** 档；ubuntu／macOS 没有 nvcc ⇒ ⇒ 脚本**退 CPU 档并出声** ⇒ ⇒ 闸 G19 钉住「表与发行不许各说各的」。
2. ⚠️ **CI 的 GPU 档覆盖了一半**（刀 11）—— **发行链**那侧已经装上 CUDA 工具链（Windows 档）⇒ ⇒ 但**端脑／neuron 的 CI** 那条 `--all-features` job 仍然缺 nvcc ⇒ ⇒ 那一格仍欠（修法仍是二选一：装 CUDA 工具链／把 GPU 档从「全 feature 扫描」里排除——后者会**静默缩小**覆盖面 ⇒ 「假绿」的味道）。
3. **化石副本里还有旧形态的 neuron 边** —— `tele-iso` 的 hippocampus-core／server **直接依赖 neuron**（`features = ["candle","asr-audio"]`／`["candle","asr-audio","tract"]`）、旧桌面端副本有 neuron 的 dev-dependency ⇒ ⇒ 那些仓**不在 CI 检出清单里**（闸 G13 的范围＝那 14 个仓）⇒ ⇒ 它们若复活就是「第二套运行时」⇒ ⇒ 该删或该更新。
4. **归属闸当前红在 N15**（`encephalon/src/mobile/mod.rs` 的常量字面量脑面地址）⇒ ⇒ 那是**别的会话在飞**的文件（未暂存改动）⇒ ⇒ 与本刀零交集，但「闸红」这件事要如实记。
5. **渠道与产物的一一对应还没有结构化判据** —— 产物层那一格目前是**按文件分组**判的（把带运行时字节痕迹的产物归到渠道）⇒ ⇒ 「每个渠道恰好一个带 runtime 的产物」还只是**读数**，不是**闸**。


## ⑦ 发行档切 GPU 档（刀 11，2026-11-25）

**这一刀切的是刀 8 记下的最后一米。** GPU／FA 在出厂 feature 图里**通了**（§⑪⓬）⇒ ⇒ 但发布工作流的 desktop job 跑的是 `pnpm tauri build`（**不传任何 feature**）⇒ ⇒ **发出去的三个平台全是 CPU 档** ⇒ ⇒ 「neuron 支持 GPU／FA」在**出厂二进制**里**仍然不成立**（不是「慢」，是「没有」）。

### ⑦.1 改动面

- **新** `scripts/release-desktop.mjs` —— **发行入口**：档位**只从渠道表取** ⇒ ⇒ 查构建期前置条件（GPU 档要 `nvcc`）⇒ ⇒ **没有 nvcc ⇒ ⇒ 退 CPU 档并出声**（不许假装着 GPU 档）⇒ ⇒ Windows 上把 **MSVC 环境**注进来（nvcc 要 `cl.exe`）＋ 注入 `NVCC_PREPEND_FLAGS`（CUDA 13.x 的两个上游 bug 的本地绕法）。
- **改** `scripts/neuron-channels.json` —— 每个渠道加 `platforms` ＋ `gpu_backend` ＋ **`release` 段**（命令／构建期前置条件／缺前置条件时怎么办）；顶层加**平台表**（每个平台的 GPU 后端）与 **`known_gaps`**。
- **改** `scripts/check-neuron-accel-chain.mjs` —— **＋3 条闸**（G18／G19／G20）。
- **改** `.github/workflows/release.yml` —— Windows 那格**装 CUDA 工具链** ⇒ ⇒ 走发行入口；job timeout 150 ⇒ ⇒ **240**（GPU 档要多编一整套 CUDA 内核）。

### ⑦.2 三条纪律

1. **档位只从表取** —— 发行链里**不许**硬编码 feature ⇒ ⇒ 表与发行不许各说各的（闸 **G19**）。
2. **缺前置条件就退档并出声** —— 没有 nvcc ⇒ ⇒ **退 CPU 档 ＋ 说清楚为什么退** ⇒ ⇒ 不许发一个「看起来带 GPU、其实没有」的产物。
3. **GPU 不是一个跨平台的档** —— 每个带 GPU 的渠道必须写清 `platforms` ＋ `gpu_backend`（闸 **G18**）；macOS 的 Metal 那一档**没转** ⇒ ⇒ 明写在 `known_gaps`（闸 **G20** 逐跳核对「真的还没接」）。

### ⑦.3 读数（分档）

- **发行入口级✔**：dry-run 两条路径都验过 —— 本机（有 nvcc）⇒ ⇒ **决定 desktop-gpu**（后端 cuda，features = flash-attn,face-embedding）；把 PATH 掐掉 nvcc 重跑 ⇒ ⇒ **退 desktop-cpu 并出声**（「这一档**没有** CUDA／FA」）⇒ ⇒ 诚实链那一格是通的。
- **闸级✔**：`scripts/check-neuron-accel-chain.mjs` ⇒ **27 条全绿**（EXIT=0；闸数随别的会话增补而动 —— 本刀那条是 **G24**）—— G18 平台×后端／G19 发行命令 ↔ 渠道声明／G20 gap 逐跳核对／**G21** 编 GPU 档的 CI job 必须接上 CUDA 工具链 ＋ 断言 nvcc（刀 13）／**G22** 会解析依赖的 CI job 必须把 path 依赖的兄弟仓检出成同级（刀 14 —— 没有它，GPU 档那一格**连依赖都解析不过**）／**G23** llamacpp 腿必须把 accel 层的「专家下沉」那一档接上（决策 → 执行 → 读回）／**G24** 「这一档跑得起来吗」必须同时落在策略层与运行时，且运行时那格在**物化权重之前**（刀 15 —— 没有它，qwen3 ＋ CUDA ＋ f32 就是「**加载成功、生成炸**」）。
- **声明层✔**：发行命令启用的档 == 渠道声明的档（逐个渠道对账）。
- **CI 接线✔（声明层）**：发布工作流的 desktop job 现在有「装 CUDA 工具链」＋「按渠道表决定档位」两步；YAML 实测可解析（`yaml.safe_load` ⇒ 5 个 job、26 步）。
- ⚠️ **发行链本身（真正发出去的那一次）仍没跑过** —— 本机不是发行 runner ⇒ ⇒ **产物级读数（发出去的 exe 里有没有 CUDA／FA）仍欠** ⇒ ⇒ **不许说「桌面端发行版带 FA」**。
- ⚠️ **产物级读数：本机拿不到** —— **不是编不过，是机器装不下这个构建**（2026-11-25 真跑）—— 在本机真跑了一次桌面端 GPU 档的 release 构建（`cargo build --release --features flash-attn`）⇒ ⇒ 跑了约 1 小时后 **3 个 crate 崩在 rustc 里**（`datafusion`／`lance-index`／`tokenizers`）⇒ ⇒ 退出码 **0xc0000409 STATUS_STACK_BUFFER_OVERRUN**，栈里是 `alloc::alloc::handle_alloc_error` ⇒ ⇒ **内存耗尽**（本机物理内存 **15.91 GiB**，同一时段还有别的会话在编译，free 只剩 0.5–0.9 GiB）⇒ ⇒ ⇒ 通形：**「编不过」与「没编完」是两件事** —— 前者要改代码，后者要改机器（并发度／内存）⇒ ⇒ **这一格仍欠**，且**不许**拿「代码没错」冒充「发行链通了」。

### ⑦.4 这一刀撞出来的三处真撞

- ❶ **「渠道表」不是一张表，是一个决策** —— 它原来只写「哪个渠道有哪些 feature」⇒ ⇒ 发行链根本**没有**「发哪一档」的入口 ⇒ ⇒ 缺的不是一行命令，是**一整条发行入口** ⇒ ⇒ 通形：**「谁决定」这一格必须落成一处可执行的代码**，否则每个调用方都会自己决定一次。
- ❷ **GPU 不是一个跨平台的档** —— 渠道表把「desktop-gpu」写成一行跨三平台的承诺 ⇒ ⇒ 而 macOS 的 GPU 是 **Metal**，neuron 的 `flash-attn` 档（CUDA-only）在 macOS 上**没有意义** ⇒ ⇒ **那一行是假话** ⇒ ⇒ 通形：**能力表里的每一行都要带「在哪儿成立」**，否则跨平台读它的人会把一句承诺当真。
- ❹ **「发行链跑不通」的第一原因可能不是代码，是机器** —— 桌面端 release 链在 15.91 GiB 的机器上被 **rustc 的 OOM abort** 打断 ⇒ ⇒ 三个 crate 同时死、退出码 0xc0000409（一个像「栈溢出」其实不是的码）⇒ ⇒ ⇒ 通形：**读数的第一道闸是「机器装不装得下这个构建」**，不是「代码对不对」⇒ ⇒ 「编译级读数」必须能区分「编不过」与「没编完」。
- ❸ **共享工作树的锁会串台** —— 本刀的长构建被**别的会话**的一次联网下载**全局卡住**（cargo 的 package-cache 锁是**全局**的 ⇒ ⇒ 不同 target 目录也会被串住）⇒ ⇒ 而且那次的锁持有者**没有在推进**（registry 零写入、CPU 0.3 s）⇒ ⇒ 绕法＝**独立的 CARGO_HOME**（缓存用 junction 共享、锁文件独立）⇒ ⇒ ⇒ 通形：**「两个进程在不同目录」不等于「不会互相等」** —— 共享的锁在**更上层**。
## ⑥ 取证来源

- **neuron 依赖边扫描**：全树 351 份 `Cargo.toml` ⇒ 23 条 neuron 边 ⇒ ⇒ 活仓里**只有** `telencephalon → neuron`（`default-features = false`）⇒ ⇒ 其余全是**副本／验证副本／旧版／本地草稿**（`tele-iso`／`tel-oldwasm`／`tel-wt-build`／`telencephalon-verify*`／`wt-tel-verify`／`.trial-dlfix`／`shadow/.local/cilayout*`）。
- **归属闸**（父仓 `scripts/check-neuron-ownership.mjs`）：持有方＝neuron／telencephalon／encephalon（实现方 ＋ 大脑）＋ 6 个**同源副本**（按 crate 身份豁免）⇒ ⇒ 叶区面＝diencephalon／hippocampus／prefrontal／synapse ⇒ ⇒ 四者的图里**都没有 neuron**。
- **渠道闸**（父仓 `scripts/check-neuron-accel-chain.mjs`）：G1～G8 feature 逐跳／蕴含；G9～G12 默认档与移动端干净；**G13 持有方唯一**；G14 GPU 必须经大脑；**G15／G16 渠道表 ↔ manifest 对账**。
- **渠道表**（父仓 `scripts/neuron-channels.json`）—— 机器可读，闸读它。
- **发行入口**（父仓 `scripts/release-desktop.mjs`）：档位只从渠道表取；查构建期前置条件（nvcc）；缺前置条件 ⇒ ⇒ 退 CPU 档并出声；Windows 上注入 MSVC 环境 ＋ CUDA 13.x 的两个上游 bug 绕法（`NVCC_PREPEND_FLAGS`）。
- **新闸**（父仓 `scripts/check-neuron-accel-chain.mjs`）：G18 平台×后端；G19 发行命令 ↔ 渠道声明；G20 `known_gaps` 逐跳核对。
- ⚠️ **本刀的存量堵点（桌面端解析）**：桌面端 `Cargo.lock` 里 `regex 1.13.1` 与 mistralrs 的 `serde-saphyr`（要 `<1.13`）冲突 ⇒ ⇒ 桌面端**解析不过**（这是账本早记下的那笔债）⇒ ⇒ 解法＝把 `regex` 钉到 **1.12.4**（`open-lark` 的 `^1.10` 仍满足）⇒ ⇒ 解完才解析得过。
