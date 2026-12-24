; Shadow Desktop —— 安装／卸载的**用户数据策略**（2026-12-13）
;
; ⚠️ **为什么要有这个文件**（用户逐字：「后续打包的 release 版本不会删除用户的数据
;    就可以了」）：
;    * 用户数据**住在 %APPDATA%\shadow**（用户级目录）⇒ ⇒ **升级／卸载都不会
;      动它**；
;    * 但「卸载时到底怎么处理它」必须**说清楚** ⇒ ⇒ 这一段就是那句话。
;
; ⚠️ **Tauri 自带的那一格覆盖不到我们**（读的是本机装的 tauri-cli 2.12.6 的
;    模板原文）：
;      RmDir /r "$APPDATA\${BUNDLEID}"      ← \${BUNDLEID} ＝ com.ibloc.shadow-desktop
;      RmDir /r "$LOCALAPPDATA\${BUNDLEID}"
;    ⇒ ⇒ 它删的是 **identifier 那一份**，**不是** %APPDATA%\shadow ⇒ ⇒
;    ⇒ 我们的数据**不在它的射程里** ⇒ ⇒ 这一段专门管我们那一份。
;
; ⚠️ **默认保留** —— 卸载**不删**用户数据；要删必须**用户明确说「是」**。
;    静默／被动模式（/S、/P）与更新模式（/UPDATE）⇒ ⇒ **一律不弹窗、不删**
;    ⇒ ⇒ 「升级安装绝不删用户数据」这条因此是**结构上**成立的。

!define SHADOW_DATA_DIR "$APPDATA\shadow"
!define SHADOW_DELETE_FLAG "$TEMP\shadow-desktop-delete-userdata.flag"
!define SHADOW_DATA_NOTICE "$APPDATA\shadow\DATA-NOTICE.txt"
!define SHADOW_GPU_NOTICE "$APPDATA\shadow\GPU-NOTICE.txt"

; ── 装完：把「数据在哪、卸载会怎么处理」写成一份**用户可见**的说明 ──────────
!macro NSIS_HOOK_POSTINSTALL
  SetShellVarContext current
  CreateDirectory "$APPDATA\shadow"
  FileOpen $0 "${SHADOW_DATA_NOTICE}" w
  FileWriteUTF16LE $0 "Shadow Desktop 的用户数据（记忆／身份／密钥／供应商配置）保存在：$APPDATA\shadow\"
  FileWriteUTF16LE $0 "$\r$\n"
  FileWriteUTF16LE $0 "· 升级安装不会删除这个目录里的东西。"
  FileWriteUTF16LE $0 "$\r$\n"
  FileWriteUTF16LE $0 "· 卸载时默认保留它；卸载程序会问你要不要一并删掉。"
  FileWriteUTF16LE $0 "$\r$\n"
  FileWriteUTF16LE $0 "· 想彻底清掉：直接删掉这个目录即可。"
  FileWriteUTF16LE $0 "$\r$\n"
  FileWriteUTF16LE $0 "$\r$\n"
  FileWriteUTF16LE $0 "Shadow Desktop keeps your data (memory / identity / keys / providers) in: $APPDATA\shadow\"
  FileWriteUTF16LE $0 "$\r$\n"
  FileWriteUTF16LE $0 "· Upgrading never deletes it. Uninstalling keeps it unless you ask for deletion."
  FileClose $0
  ; ⚠ **GPU 加速那一半的说明**（2026-12-24）—— CUDA 组件**已随包**，
  ;   但 **NVIDIA 驱动不能随包**（法律上也不该）⇒ ⇒ 这一句必须让用户看见。
  ;   ⇒ ⇒ 写进同一个数据目录（卸载不会删它，用户随时找得到）。
  FileOpen $0 "${SHADOW_GPU_NOTICE}" w
  FileWriteUTF16LE $0 "Shadow Desktop 的 GPU 加速（CUDA）说明"
  FileWriteUTF16LE $0 "$\r$\n"
  FileWriteUTF16LE $0 "$\r$\n"
  FileWriteUTF16LE $0 "· **CUDA 组件已经全部装进这个安装包了**（onnxruntime CUDA EP ＋ cudart ＋ cuBLAS）"
  FileWriteUTF16LE $0 "$\r$\n"
  FileWriteUTF16LE $0 "  ⇒ ⇒ **不需要联网下载**，离线也能装上、也能用。"
  FileWriteUTF16LE $0 "$\r$\n"
  FileWriteUTF16LE $0 "· **NVIDIA 驱动需要你自己装**（驱动不随包分发）—— 版本下限：**需支持 CUDA 13**"
  FileWriteUTF16LE $0 "$\r$\n"
  FileWriteUTF16LE $0 "  （Windows 侧一般要 NVIDIA r580 及以上；**这一条下限待按 NVIDIA 官方 CUDA 13 发布说明核对**）。"
  FileWriteUTF16LE $0 "$\r$\n"
  FileWriteUTF16LE $0 "  下载：https://www.nvidia.com/Download/index.aspx"
  FileWriteUTF16LE $0 "$\r$\n"
  FileWriteUTF16LE $0 "· **首次运行自检**：程序启动时会自己探显卡与驱动。"
  FileWriteUTF16LE $0 "$\r$\n"
  FileWriteUTF16LE $0 "  ⇒ ⇒ 探到 ⇒ 走 CUDA 档；**探不到或驱动太老 ⇒ ⇒ 自动退回 CPU 档**（不会装不上、不会崩溃），"
  FileWriteUTF16LE $0 "$\r$\n"
  FileWriteUTF16LE $0 "  当前档位与降级原因可在「系统状态」里看到。"
  FileWriteUTF16LE $0 "$\r$\n"
  FileWriteUTF16LE $0 "· 若装完仍提示 **ORT EP 加载失败**：多半是 **VC++ 2015-2022 运行库**没装"
  FileWriteUTF16LE $0 "$\r$\n"
  FileWriteUTF16LE $0 "  （Windows 10/11 自带的大多数机器不用管；缺了就装：https://aka.ms/vs/17/release/vc_redist.x64.exe）"
  FileWriteUTF16LE $0 "$\r$\n"
  FileWriteUTF16LE $0 "$\r$\n"
  FileWriteUTF16LE $0 "GPU acceleration (CUDA) notes for Shadow Desktop"
  FileWriteUTF16LE $0 "$\r$\n"
  FileWriteUTF16LE $0 "· CUDA components are bundled in this installer (no download needed)."
  FileWriteUTF16LE $0 "$\r$\n"
  FileWriteUTF16LE $0 "· The NVIDIA **driver** is NOT bundled — please install it yourself (a CUDA 13 capable driver is required)."
  FileWriteUTF16LE $0 "$\r$\n"
  FileWriteUTF16LE $0 "· At first launch the app probes the GPU: with a usable driver it runs the CUDA tier;"
  FileWriteUTF16LE $0 "$\r$\n"
  FileWriteUTF16LE $0 "  without one it **falls back to CPU automatically** (the current tier and the reason are visible in System Status)."
  FileWriteUTF16LE $0 "$\r$\n"
  FileWriteUTF16LE $0 "· If you see ORT EP load failed, the Microsoft Visual C++ 2015-2022 redistributable is usually the cause."
  FileWriteUTF16LE $0 "$\r$\n"
  FileClose $0
!macroend

; ── 卸载前：问一句（**只在交互式**、**不在更新模式**） ──────────────────────
!macro NSIS_HOOK_PREUNINSTALL
  SetShellVarContext current
  ; ⚠️ **先把上一轮可能残留的旗标清掉**（2026-12-13 复核时发现的那个洞）——
  ;   旗标只应活到「本次卸载」结束 ⇒ ⇒ 静默／更新模式（不弹窗）时若留着
  ;   旧旗标 ⇒ ⇒ 卸完后会**误删**用户数据 ⇒ ⇒ 这里先无条件清一次。
  Delete "$SHADOW_DELETE_FLAG"
  ; ⚠️ **静默（/S）判定用 `IfSilent`** —— NSIS 的 `$PassiveMode` 是**安装器**的变量，
  ;   卸载器壳**不给它赋值** ⇒ ⇒ 旧写法 `$PassiveMode != 1` **恒真** ⇒ ⇒
  ;   每次 `uninstall.exe /S` 都会弹那个「是否一并删除用户数据？」的框
  ;   ⇒ ⇒ 「静默卸载」根本不静默。`IfSilent` 读的是 NSIS **自己的**静默标志
  ;   （/S 会置位，卸载器里也一样）⇒ ⇒ 静默时直接跳过弹窗。
  IfSilent shadow_silent_skip
  ${If} $UpdateMode != 1
    MessageBox MB_YESNO|MB_ICONQUESTION "是否一并删除 Shadow 的用户数据？$\r$\n$\r$\n$APPDATA\shadow\$\r$\n$\r$\n选择「否」将保留它（推荐：记忆、身份与密钥都在里面）。" IDYES shadow_delete_userdata IDNO shadow_keep_userdata
    shadow_delete_userdata:
      FileOpen $0 "$SHADOW_DELETE_FLAG" w
      FileWrite $0 "delete"
      FileClose $0
      Goto shadow_userdata_decided
    shadow_keep_userdata:
      Delete "$SHADOW_DELETE_FLAG"
    shadow_userdata_decided:
  ${EndIf}
  shadow_silent_skip:
!macroend

; ── 卸完后：**只有用户说了「是」**才删 ─────────────────────────────────────
!macro NSIS_HOOK_POSTUNINSTALL
  SetShellVarContext current
  IfFileExists "$SHADOW_DELETE_FLAG" 0 +2
    RMDir /r "$APPDATA\shadow"
    Delete "$SHADOW_DELETE_FLAG"
!macroend
