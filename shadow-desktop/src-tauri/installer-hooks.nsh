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
