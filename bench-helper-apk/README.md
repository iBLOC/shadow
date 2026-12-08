# bench-helper —— 设备端后端/EP 探针

一个独立 Android APK，用来在**真机上**回答一个问题：

> **这台手机上，哪些推理后端真的能用？快多少？**

它**不是**产品的一部分，而是**宿主 app 的先验**。产品侧的模型评估在宿主里（见下）。

## 它测什么

| 探针 | 后端 | 目的 |
|---|---|---|
| MNN `benchmark.out` | CPU / OpenCL / Vulkan / QNN | MNN 四条腿在 app 域的可用性与速度 |
| ONNX Runtime `OrtEpProbeActivity` | CPU / NNAPI（＋ XNNPACK） | ORT 各 EP 在 app 域的可用性与速度；**落点**（算子真跑在哪个 EP 上） |

## 为什么需要它（2026-11-22 的实测结论）

**QNN（NPU）在零售机上对三方 app 不可达**，根因是设备节点的 Unix 权限位：

```
/dev/adsprpc-smd:  crw-rw-r--  u:object_r:vendor_qdsp_device:s0   ← others 无「写」
/dev/kgsl-3d0:      crw-rw-rw-  u:object_r:gpu_device:s0           ← GPU 节点人人可读写
```

QNN 的 transport 层必须**读写**打开 DSP 节点，而该节点只给 owner 写 ⇒ `transport instance
4000` → `deviceCreate 14001` → segfault。**shell 域与 untrusted_app 域双双如此**
（MIX 4 / SM8350 与 zfld5 / SM8550 各自取证，六条排除实验：skel 版本、SDK 版本、目录位置、
deviceConfig、厂商 `libsnap_qnn`、Play Services 无 QNN delegate）。

**GPU 腿则可以走通**，但有个陷阱：vendor 的 `libOpenCL.so` / `libgsl.so` / `libCB.so` /
`libq3dtools_adreno.so` 的 SELinux 上下文是 `same_process_hal_file` ⇒ **untrusted_app 不可
exec** ⇒ MNN 会**静默 fallback 成 CPU**（数字长得像 GPU，其实是 CPU）。解法＝**把这 4 个库
打包进宿主 APK 的 jniLibs**（`libcutils` / `libvndksupport` 是 `system_lib_file`，系统提供，
不用打包）⇒ app 域 OpenCL 真起来（实测 resnet 快 1.46×）。

## 它与宿主评估器（产品）的关系

```
bench-helper（探针）                  宿主 app（产品）
─────────────────────                ────────────────────
「哪些后端在这台机上能用？」   ──▶   只测那些后端（省时间）
「每个后端大概多快？」        ──▶   作为评估的先验/对照
                                     枚举已下载模型 × 后端 → 画像 JSON
                                     （shadow.device-model-profile/1）
                                            │
                                            ▼
                                     scripts/recommend-model.mjs
                                     → 每设备最优模型 ＋ 跨设备推荐
```

## 探针模型从哪来（合成，Rust 产出）

ORT EP 探针用的那张 `probe_conv_gemm_*.onnx` 是**合成**的（不是下载来的），由仓里的
零依赖 Rust 工具生成：

```powershell
cargo run --release --manifest-path bench-helper-apk/tools/onnx-probe/Cargo.toml -- `
  make --out bench-helper-apk/app/src/main/assets/probe_conv_gemm_256.onnx
```

图结构：`input[1,3,256,256]` → 4 组 `Conv(3×3)+Relu`（64/64/128/128）→ `MaxPool(2×2)` →
`GlobalAveragePool` → `Flatten(axis=1)` → `Gemm` → `output[1,128]`（opset 13，ir_version 8）。

⚠️ **它必须能逐字节复现** —— 「同一张图跑三个 EP」这句话的前提就是「图是同一张」。
它的权重与 `numpy.random.RandomState(seed).randn(...)` **逐位相同**（种子：conv 用
`fnv1a64("cN") % 2^31`、gemm 用 99）⇒ ⇒ 同输入 ⇒ 产物逐字节相同。
对账闸：`node scripts/check-probe-model-parity.mjs`。

## EP 注册：必须走**方法**，不许走**配置项**（2026-12-08 真机实测）

ORT 1.22 的 Java API 里 **没有 `ep_vulkan` / `ep_nnapi` 这两个配置项**（实测
`libonnxruntime.so` 里连这两个字符串都搜不到）⇒ ⇒ 写进去**不报错** ⇒ ⇒ session 照样建起来
⇒ ⇒ 读数照样出得来 ⇒ ⇒ 而 ORT 自己的 `Node placements` 明写
`All nodes placed on [CPUExecutionProvider]` ⇒ ⇒ **GPU/NPU 一格没拿到**。

⇒ ⇒ **「VULKAN 跑过、只是慢」与「VULKAN 压根没注册」长得一模一样** ⇒ ⇒ 失败长得像成功。

| 真注册（方法） | 这一支 AAR 有没有 |
|---|---|
| `opts.addNnapi()` | ✅ 有 |
| `opts.addVulkan()` | ❌ **没有**（`OrtProvider` 枚举里也没有 `VULKAN`） |
| `opts.addXnnpack(map)` | ✅ 有 |

⇒ ⇒ 这一支 AAR 的 `OrtEnvironment.getAvailableProviders()` ＝ **CPU, NNAPI, XNNPACK**
⇒ ⇒ **GPU 那条路在 ORT 这边根本不存在**（⇒ ⇒ neuron 的 GPU 腿只能走 llama.cpp Vulkan，
与「burn 的 Vulkan 算错」那条老账合看）。

⇒ ⇒ 所以探针现在**自己把落点读回来**（ORT 的 profile JSON 逐节点 `provider`）：

```
ORT: PROVIDERS available=CPU,NNAPI,XNNPACK
ORT: SUMMARY CPU=249 NNAPI=578 VULKANKEY=252 VULKAN=NA
ORT: PLACEMENT CPU=CPUExecutionProvider:kernels=8,max_inputs=3 \
                NNAPI=NnapiExecutionProvider:kernels=1,max_inputs=11 \
                VULKANKEY=CPUExecutionProvider:kernels=8,max_inputs=3 VULKAN=NA
```

读法：`kernels`＝该 EP 跑了几个核；`max_inputs`＝一个核最多吃进几个张量 ⇒ ⇒ NNAPI 那档
把**整张图融成 1 个核**（11 个张量）⇒ ⇒ 而 CPU 那档是 8 个核（每个 3 个张量）。
`VULKANKEY` 是**负控**：只塞配置项 `ep_vulkan=1` ⇒ ⇒ 落点与 CPU 一模一样 ⇒ ⇒ 证明
那个键**什么也没做**。`VULKAN=NA` 是**老实**：这一支 AAR 没有 Vulkan EP ⇒ ⇒ **不许**
把它记成一个数（那会把「没跑」说成「跑了但没赢」）。

## 怎么用

```powershell
# ⚠️ **先编 Rust 工具 ＋ 生成那张图 ＋ 与入仓基准对账，再编 APK**（仓库根，一键）
pwsh -NoProfile -File scripts/build-bench-helper-apk.ps1          # 全量
pwsh -NoProfile -File scripts/build-bench-helper-apk.ps1 -SkipApk # 只生成图并对账

# 手动编（仓库根）
cd bench-helper-apk
./gradlew assembleDebug      # Windows: gradlew.bat

# 推上去跑（手机屏幕要亮；WiFi 设备息屏会让 adbd 挂起）
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb shell am start -n com.shadow.benchhelper/.MainActivity        # 四后端，自动跑
adb shell am start -n com.shadow.benchhelper/.OrtEpProbeActivity  # ORT 各 EP
adb logcat -d -s SHADOWBENCH
```

⚠️ **为什么必须先生成那张图** —— `*.onnx` 被 gitignore ⇒ ⇒ 全新 clone 的仓**没有**它
⇒ ⇒ 但**缺资产不报错**（APK 照样编得出来）⇒ ⇒ 装机后 `assets.open(...)` 抛异常 ⇒ ⇒
**探针什么都没跑**，而界面与日志都看不出 ⇒ ⇒ **失败长得像成功**。⇒ ⇒ 所以生成这一步在
脚本里**排在编 APK 之前**，且摘要对不上就**当场失败**。

一键全量基准（llama.cpp ＋ MNN ＋ 模型）在仓库根的
`scripts/prove-android-inference-bench.ps1`。

## 产物在哪

- 设备端：`logcat -s SHADOWBENCH`（MNN 四后端） ＋ `logcat -s MNNJNI`（QNN 的 DSP 侧原话）
- 主机端：`bench-tools/android-bench-results/`（含 `REPORT.md` 终版判决与全部读数）

## 体积说明

`app/src/main/jniLibs/arm64-v8a/` 里的 MNN／QNN／高通 GPU 库**不入库**（241MB，是从真机上
取的第三方二进制）。完整形态要跑四后端时，把 `bench-tools/jni-backup/*.so` 复制回该目录再编
⇒ APK 约 128MB；只跑 ORT EP 探针则保持现状 ⇒ APK 约 30MB。
`app/build.gradle.kts` 里的 `abiFilters += listOf("arm64-v8a")` 是为省 13MB 加的。
