# 上游关键文档逐字节选（dimina）

> **来源**：`didi/dimina` @ `8c50055ea074e58e3bc5b6915c71248beb954f0f`（2026-12-21），Apache-2.0。
> **性质**：**逐字节选**（只删节，不改写）。仅保留与「许可 / 宿主 / 包格式 / 签名 / 授权 / 沙箱边界」直接相关的段落。
> **取件**：`git clone --depth 1 https://ghproxy.net/https://github.com/didi/dimina.git`。

---

## 1. `desktop/README.md` —— 身份与运行边界（**最关键的一段**）

> ## 身份与运行边界
>
> Go 通过实际调用窗口确定 appId，业务不能通过传入另一个 appId 访问它的存储；同步端点和选择文件的临时授权也绑定到窗口生命周期。MyGo Session 隔离浏览器存储，Go 存储以 appId 分目录。
>
> 该宿主用于认可的本地包与内置示例。**同源 iframe + Worker 不是恶意第三方代码的完整沙箱**；未提供网络域名授权清单、任意文件系统 API、强制独占进程或 CPU/内存配额。跨小程序跳转返回不支持，避免在同一窗口里混用两个 appId 的宿主权限。微信登录、支付、经典蓝牙、BLE 外设模式、主动设置 MTU、Android 专用 `TCPSocket.bindWifi`、mDNS 服务发现尚无内置桌面实现。

同文件「使用」段（导入与窗口口径）：

> - 导入小程序时，选择含 `main/app-config.json`、`main/logic.js` 的 **Dimina 编译产物目录**。不直接执行小程序源码或微信原始 wxapkg。
> - 导入文件复制到宿主数据目录，限制为 256 MiB / 20000 文件，拒绝符号链接。不会覆盖已导入版本。
> - 小程序默认以 414×736 的窗口打开。`app.json` 省略 `resizable` 或设为 `false` 时，逻辑宽度固定为 414…

同文件「构建与运行」段（工具链与平台依赖）：

> 需要 Go **1.27.3+**、Node.js **22.22.3+**、pnpm **12.28.0+**、Rust stable（含 Cargo）。MyGo 固定为 `v0.9.0`。
>
> Windows 需要 WebView2 Runtime；Linux 需要 GTK 3、WebKitGTK 4.1 和系统 D-Bus / BlueZ。蓝牙辅助程序随运行时打包，接入方不需要安装 Rust。…脚本只生成可运行产物；生成 DMG、Windows 安装器或通过商店分发时，需另行配置打包和代码签名。

---

## 2. `desktop/sdk/README.md` —— 打包形态与 Tauri 接入

> 在已有 Electron、Tauri、Qt、.NET 客户端中调用 SDK，以独立窗口打开 Dimina 小程序。SDK 启动并管理配套桌面运行时，运行时负责窗口、资源加载、网络、文件、剪贴板、同步/异步存储和小程序生命周期。
>
> 业务侧不需要编写 HTML、资源服务器或 WebView 桥接，也不需要安装 Go。**嵌入现有窗口、Widget 或 Control 的模式尚未提供。**

构建产物结构（逐字）：

```text
dist/
├── runtime/{platform-arch}/    # 完整运行时目录，包含必要的原生依赖
├── node/dimina-desktop-sdk.tgz
├── qt/                        # CMake 库源码
├── dotnet/                    # .NET 类库项目
├── tauri/                     # Tauri 2 Rust 插件源码
├── licenses/                  # 原生依赖许可证
├── version.json               # 版本与目标平台
├── Native-APIs.md              # 移动 API 的桌面原生适配
└── README.md
```

小程序资源布局（逐字）：

```text
your-product/
├── dimina-runtime/             # 将 runtime/{platform-arch}/ 整个目录复制到这里
└── miniapps/
    └── your-app-id/
        ├── main/app-config.json
        ├── main/logic.js
        ├── main/static/        # 编译器收集的本地图片
        ├── main/...            # 页面脚本和样式
        └── sub_xxx/...         # 有分包时一并保留
```

编译命令（逐字）：

> `npx @dimina/compiler build -c . -s ./dist`

---

## 3. `desktop/sdk/tauri/README.md` —— Tauri 2 接入（逐字节选）

> 通过 `tauri-plugin-dimina` 在 Tauri 2 的 macOS、Windows、Linux 客户端中打开独立小程序窗口。Rust 插件负责启动配套运行时、转发调用和退出回收；前端通过 `@dimina/desktop-sdk/tauri` 调用。**小程序不会嵌入 Tauri 自身的 WebView。**

资源配置（逐字）：

> ```json
> {
>   "bundle": {
>     "resources": {
>       "dimina-runtime/": "dimina-runtime/",
>       "miniapps/": "miniapps/"
>     }
>   }
> }
> ```

Rust 注册（逐字）：

> ```rust
> tauri::Builder::default()
>     .plugin(tauri_plugin_dimina::init(
>         tauri_plugin_dimina::PluginOptions::new(runtime, "miniapps"),
>     ))
>     .run(tauri::generate_context!())
>     .expect("failed to run application");
> ```

权限（逐字）：

> 在现有 `src-tauri/capabilities/default.json` 的权限列表加入 `dimina:default`…若宿主还需要从用户选中的绝对路径导入编译产物，额外加入 `dimina:allow-import`。无需配置 shell/process 插件权限，也无需向前端传递运行时可执行文件路径或控制凭据。

前端调用（逐字）：

> ```js
> import { Dimina } from '@dimina/desktop-sdk/tauri'
>
> const dimina = await Dimina.start()
> const app = await dimina.openApp({ appId: 'your-app-id', name: '我的小程序' })
> await app.focus()
> await app.close()
> ```
>
> 还提供 `windows()`、`closeAll()`、`importApp(absolutePath)`。

---

## 4. `desktop/sdk/Native-APIs.md` —— 原生 API 接入面（**内置能力默认开**的关键）

> 桌面端沿用移动 SDK 的 `wx` API 名称、参数和结果结构。**内置网络、剪贴板、文件选择和存储继续走运行时实现**；宿主可以注册移动 SDK 已有 API 的原生处理器…

内置桌面能力（逐字节选）：

> | HTTP、存储、剪贴板、文件选择 | `request`、存储同步/异步 API、`setClipboardData` / `getClipboardData`、`chooseMessageFile` |
> | 上传 / 下载 | `uploadFile`（进度、响应头、abort）、`downloadFile`… |
> | TCP | `createTCPSocket`… |
> | UDP | `createUDPSocket`… |
> | 扫码 | `scanCode`… |
> | BLE | 适配器开关与状态、发现设备、连接、服务与特征查询、读写、通知订阅、RSSI / MTU 查询… |

注册规则（逐字）：

> 注册名称按 [公共 API 参考] 中 Android / iOS / Harmony 已提供的入口校验，**不会增加任意顶层 `wx` 方法**。实际可用能力由桌面运行时与宿主提供的实现决定。

覆盖内置实现（逐字）：

> `wx.canIUse` 可查询上述原生入口。**宿主仍可注册允许的一次性移动 API 来覆盖内置异步实现**；同步方法、对象方法和持续事件由运行时管理。

Tauri / Rust 注册样例（逐字）：

> ```rust
> let options = PluginOptions::new(runtime_path, packages_dir).api(
>     "getNetworkType",
>     NativeApiOptions {
>         app_ids: vec!["your-app-id".into()],
>         timeout_ms: 30000,
>     },
>     |_params, context| async move {
>         let network_type = query_network_type(context).await?;
>         Ok(json!({ "networkType": network_type }))
>     },
> );
> ```

范围与生命周期（逐字）：

> 在 `openApp` 前完成注册；每次调用都按实际窗口的 appId 校验。授权列表为空或省略时允许当前 SDK 托管的小程序调用；提供列表时只允许列出的 appId。
>
> 自定义业务模块沿用移动端的 [第三方扩展 Bridge 协议]。当前独立窗口 SDK 的此通道**不提供跨进程扩展模块注册及持续订阅**。

---

## 5. `docs/Host-Package-Management.md` —— 包安装与版本管理

> 本地安装接收 **Dimina ZIP**。`packagePath` 是宿主可读的本地文件绝对路径，不是网络地址。
>
> ZIP 根目录至少包含：
> ```text
> config.json
> main/app-config.json
> main/logic.js
> ```

> - **校验与原子替换**：安装前校验 `appId`、非负整数版本号及必要文件，先在临时目录解压再发布；校验失败时保留旧包。支持首次安装、升级、同版本替换和降级；安装器不会主动删除源 ZIP…

宿主接口（逐字）：

> | 查询已安装包 | `isExistsApp(appId)` |
> | 查询已安装版本 | `getAppVersionInfo(appId)` |
> | 从本地包安装 | `installMiniProgram(appId, packagePath)` |
> | 配置胶囊显隐 | Android `setShowCapsule`；iOS / Harmony `showCapsule` |

---

## 6. `docs/MiniProgram-Update.md` —— 签名这件事，上游明确推给宿主

> - manifest 与 zip 使用 HTTPS，并在发布系统中固定可信域名。
> - 生产包建议始终填写 `sha256`；**如需防止发布源被篡改，还应由宿主增加签名校验，而不只依赖哈希。**
> - 在下载前由宿主检查 Content-Length 或流式累计大小，设置包体上限与磁盘空间保护。

manifest 字段（逐字）：

> ```json
> "sha256": "可选，zip 文件的 SHA-256",
> ```
>
> `sha256` 可选，配置后 SDK 会校验 zip 内容；普通更新不一致会触发 `onUpdateFailed()`，首次安装则终止启动。

---

## 7. `docs/API-Reference.md` —— 第三方扩展 Bridge（自定义能力的通道）

> 第三方扩展 Bridge 允许宿主向小程序暴露自定义能力，小程序通过 `wx.extBridge`、`wx.extOnBridge`、`wx.extOffBridge` 三个 API 与之通信，**无需修改框架核心代码**。

通信模型（逐字）：

> ```text
> 小程序 JS
>   │  wx.extBridge / wx.extOnBridge / wx.extOffBridge
>   ▼
> Service 逻辑层（JS）
>   │  invokeAPI → container
>   ▼
> Container（Android / iOS / Harmony / Web）
>   │  路由到已注册的 ExtModuleHandler
>   ▼
> 宿主扩展模块
> ```

`wx.extBridge` 参数（逐字节选）：

> | `module` | string | 是 | 目标模块名，须与宿主注册时一致 |
> | `event` | string | 是 | 事件名称 |
> | `data` | object | 否 | 传递给模块的参数，默认 `{}` |
> | `success` | function | 否 | 调用成功的回调 |
> | `fail` | function | 否 | 调用失败的回调 |
> | `complete` | function | 否 | 调用结束（无论成功/失败）的回调 |

> ⚠️ **注意**：`module` 不能为空，也不能为保留名 `DMServiceBridgeModule`。

---

## 8. `docs/AI-MiniProgram-Web.md` —— 编码 agent 闭环的那一半（逐字节选）

> Web 首版提供模型适配、源码生成、浏览器本地编译、隔离预览和本地保存。**模型由宿主开发者提供，可以运行在云端；编译和小程序执行不经过编译服务器。Android、iOS、Harmony 的生成接入尚未实现。**

> ```js
> import {
>   createGenerator, createPreview, createProjectStore,
> } from '@dimina/generator'
>
> const provider = {
>   async generate({ system, prompt, files, messages, signal }) {
>     return myModel.generateProject({ system, prompt, files, messages, signal })
>   },
> }
> ```

> 默认在工程校验或编译失败后携带失败源码及诊断**自动修复一次**；`maxRepairs: 0` 可以关闭。

---

## 9. `fe/packages/compiler/package.json` —— 编译器的依赖与许可（逐字节选）

```json
{
  "name": "@dimina/compiler",
  "version": "1.5.2",
  "description": "星河编译工具",
  "license": "Apache-2.0",
  "engines": { "node": ">=22.22.3" },
  "bin": { "dmcc": "dist/bin/index.js" },
  "dependencies": {
    "@oxc-parser/binding-wasm32-wasip1": "0.163.0",
    "esbuild": "0.28.2",
    "esbuild-wasm": "0.28.2",
    "oxc-parser": "0.163.0",
    "sass": "^1.109.0",
    "less": "^4.9.1",
    "postcss": "^8.5.35"
  }
}
```

`oxc-parser@0.163.0` 的 optionalDependencies（含 Windows x64 原生包）：

> `"@oxc-parser/binding-win32-x64-msvc": "0.163.0"`

---

## 10. `jitpack.yml` —— Android SDK 的分发方式（**没有中央仓**）

```yaml
jdk:
  - openjdk17

before_install:
  - cd android
  - ./gradlew :dimina:copySharedJssdkToAssets

install:
  - cd "$(git rev-parse --show-toplevel)/android" && ./gradlew :engine_qjs:publishToMavenLocal :dimina:publishToMavenLocal :map-amap:publishToMavenLocal
```

⇒ ⇒ Android SDK 是**随仓源码 ＋ Gradle 本地发布**的形态 ⇒ ⇒ 我们接入要么 vendor 源码，要么依赖 jitpack 在线构建。
