# 真机判据：「影」能不能当 Android 的**系统默认数字助理**。
#
# ## 这一刀要证明的是什么
#
# 不是「影能不能自己聊」（那是会话编排下沉，下一刀），而是**门槛判据**：
# 影的 voice-interaction 契约写得对不对 => 影能不能出现在
# 「设置 -> 数字助理应用程序 -> 其他支持的应用程序」里 => 能不能被设为默认。
#
# ## 三类读数必须**分开报**，不许混成一句绿
#
# 1. **静态资格**（系统按 manifest + 那两份契约 XML 判定）—— 这一刀证明它。
# 2. **系统已经认了**（secure voice_interaction_service / assistant 指向影）。
# 3. **角色归属**（dumpsys role 的 holders）—— 这是**系统的判决**，最有分量。
#
# ## 为什么这份探针只查「设备上看得见的那几样」
#
# ⚠️ `dumpsys package` **不打印 service 的 meta-data**，而且**没有 intent-filter 的
# 组件（会话服务）根本不进 Service Resolver Table** => ⇒ 那两格在设备上**查不到**。
# ⇒ ⇒ 它们由 **JVM 判据**钉着（`VoiceInteractionContractTest`）。
# ⇒ ⇒ 探针只查设备真能回答的那几格 —— 查不到的**不许假装查到了**。
#
# ## 退出码
#
# 0 = 全绿 ｜ 1 = 有红 ｜ **2 = 判不了**（设备不在 / 影没装 / 命令读不到）
# ⇒ ⇒ 「判不了」与「判红」必须**不同码** —— 两红长得一样是最坏的一种。

param(
    # adb 设备序号；留空 => 取第一台在线设备。
    [string]$Device = "",
    [string]$Package = "com.ibloc.shadow",
    # 真的去把它设成默认数字助理（可逆：见 -Restore）。
    [switch]$SetDefault,
    # 把它从默认数字助理的位置上摘掉（恢复用）。
    [switch]$Restore,
    # 哪个角色（Android 9+ 的 role 框架）。
    [string]$Role = "android.app.role.ASSISTANT"
)

$ErrorActionPreference = "Stop"

$script:Pass = 0
$script:Fail = 0

function Say([string]$text) { Write-Output $text }

function Check([string]$name, [bool]$pass, [string]$detail) {
    if ($pass) {
        $script:Pass++
        Say ("  [PASS] " + $name + " -- " + $detail)
    } else {
        $script:Fail++
        Say ("  [FAIL] " + $name + " -- " + $detail)
    }
}

function Note([string]$name, [string]$detail) {
    Say ("  [STATE] " + $name + " -- " + $detail)
}

# ⚠️ **函数名不许叫 Adb** —— PowerShell 的命令解析**不区分大小写**
# => => 函数 Adb 会把命令 adb **自己**叫起来 => => 无限递归
# => => 「由于调用深度溢出」—— 那是**脚本自己**的错，不是 adb 的错。
function Invoke-Adb([string[]]$argv) {
    $out = & adb -s $Device @argv 2>&1 | Out-String
    return $out
}

function Flat([string]$s) { return ($s -replace "\s+", " ").Trim() }

# -- 1. 设备在不在 ----------------------------------------------
if ([string]::IsNullOrWhiteSpace($Device)) {
    $online = @(adb devices | Select-String "device$" | ForEach-Object { ($_ -split "\s+")[0] })
    if ($online.Count -eq 0) {
        Say "判不了：没有在线的 adb 设备（退出码 2）"
        exit 2
    }
    $Device = $online[0]
}

$state = (Invoke-Adb @("get-state")).Trim()
if ($state -ne "device") {
    Say ("判不了：设备 " + $Device + " 不在线（get-state = " + $state + "）（退出码 2）")
    exit 2
}
Say ("设备：" + $Device)

# -- 2. 影装没装 ----------------------------------------------
$pkgDump = Invoke-Adb @("shell", "dumpsys", "package", $Package)
if ($pkgDump -notmatch [regex]::Escape($Package)) {
    Say ("判不了：设备上没有 " + $Package + "（先装上去再看）（退出码 2）")
    exit 2
}

# -- 3. 静态资格：三个组件进没进 Service Resolver Table -----------
# ⚠️ dumpsys 把组件印成**相对形式**（pkg/.assistant.X）而不是全限定名
# => => 判据必须照着**设备实际的形状**写，否则「红」是判据自己的错。
$via = $Package + "/.assistant.ShadowVoiceInteractionService"
$recognition = $Package + "/.assistant.ShadowRecognitionService"

Check "VoiceInteractionService 已注册" ($pkgDump -match [regex]::Escape($via)) ("Service Resolver Table 里有 " + $via)
Check "VoiceInteractionService 的 action 对" ($pkgDump -match "android\.service\.voice\.VoiceInteractionService") "action = android.service.voice.VoiceInteractionService"
Check "VoiceInteractionService 的权限对" ($pkgDump -match "permission android\.permission\.BIND_VOICE_INTERACTION") "permission = android.permission.BIND_VOICE_INTERACTION"
Check "RecognitionService 已注册" ($pkgDump -match [regex]::Escape($recognition)) ("Service Resolver Table 里有 " + $recognition)
Check "RecognitionService 的 action 对" ($pkgDump -match "android\.speech\.RecognitionService") "action = android.speech.RecognitionService"

# -- 4. 系统认没认（状态，不是判定）------------------------------
$activeVia = Flat (Invoke-Adb @("shell", "settings", "get", "secure", "voice_interaction_service"))
Check "系统已把影绑成语音交互服务" ($activeVia -match [regex]::Escape($Package)) ("secure voice_interaction_service = " + $activeVia)

$activeAssist = Flat (Invoke-Adb @("shell", "settings", "get", "secure", "assistant"))
Note "secure assistant" $activeAssist

$holders = Flat (Invoke-Adb @("shell", "cmd", "role", "get-role-holders", "--user", "0", $Role))
Check "影是 ASSISTANT 角色持有者" ($holders -match [regex]::Escape($Package)) ("holders = " + $holders)

# -- 5. 让系统自己判「影合不合格」（最有分量的一格）--------------
# 这一格是**系统自己的判决**：不合格的 app，cmd role 会**拒绝**加 holder
# => => 「系统肯不肯让影当默认助理」就是最硬的那道门槛判据。
if ($SetDefault) {
    $add = Flat (Invoke-Adb @("shell", "cmd", "role", "add-role-holder", "--user", "0", $Role, $Package))
    $after = Flat (Invoke-Adb @("shell", "cmd", "role", "get-role-holders", "--user", "0", $Role))
    if ($add -match "Exception|not qualified|Error|denied|failed|Unable") {
        Check "系统肯让影当默认数字助理" $false ("系统拒绝了：" + $add)
    } else {
        Check "系统肯让影当默认数字助理" ($after -match [regex]::Escape($Package)) ("holders = " + $after + "（回话：" + $add + "）")
    }
}

if ($Restore) {
    $rm = Flat (Invoke-Adb @("shell", "cmd", "role", "remove-role-holder", "--user", "0", $Role, $Package))
    $after = Flat (Invoke-Adb @("shell", "cmd", "role", "get-role-holders", "--user", "0", $Role))
    Note "已把影从默认数字助理的位置摘掉" ("回话：" + $rm + "；现在的 holders = " + $after)
}

# -- 6. 收口 ----------------------------------------------------
Say ("真判 " + $script:Pass + " | 红 " + $script:Fail)
if ($script:Fail -gt 0) { exit 1 }
exit 0
