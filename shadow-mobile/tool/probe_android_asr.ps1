# 真机判据：「影」的**识别服务**真的能听（原生这一刀）。
#
# ## 这一刀要证明的是什么
#
# 上一刀：影能当系统默认数字助理，但识别服务**响亮失败**（回 ERROR_CLIENT）。
# 这一刀：识别服务**真的接上了影自己的 ASR** ⇒ ⇒ 录一段 → 端脑转写 → 把文字回给系统。
#
# ## 为什么读数只能靠「原生自测意图」
#
# ⚠️ **设备不许 `input` 注入** ⇒ ⇒ 系统语音面板那个麦克风按钮**按不出来**
# ⇒ ⇒ 而识别服务在**那个按钮后面** ⇒ ⇒ 走 UI 那条路量不了。
# ⇒ ⇒ 所以沿用仓里 `AsrSelfTestHost` 的既有模式：开一个**意图入口**
# ⇒ ⇒ 用平台的 `SpeechRecognizer` **绑到影自己的** `ShadowRecognitionService`
# ⇒ ⇒ 走**平台那一整套 RecognitionService 机制**（readyForSpeech → results）
# ⇒ ⇒ 量的就是「系统点那个麦克风」时**真的走的那条路**。
#
# ## 三类读数必须**分开报**
#
# 1. **前提**（录音权限在不在 / 识别服务在不在）—— 不成立就别往下测。
# 2. **真跑**（自测那一路跑出来没有）—— 承重那一格。
# 3. **结局**（真的听懂了没有）—— 那一格。
#
# ## 退出码
#
# 0 = 全绿 ｜ 1 = 有红 ｜ **2 = 判不了**（设备不在 / 影没装 / 日志读不到 / 超时）
# ⇒ ⇒ 「判不了」与「判红」必须**不同码** —— 两红长得一样是最坏的一种。

param(
    # adb 设备序号；留空 => 取第一台在线设备。
    [string]$Device = "",
    [string]$Package = "com.ibloc.shadow",
    # 跑哪一路：service（承重，走真的 RecognitionService）/ core（只量录→转写）。
    [string]$Mode = "service",
    # 录几秒。
    [int]$Seconds = 6,
    # 等结果的上限（秒）。
    [int]$TimeoutSec = 150,
    # 声源（**已知内容**）—— 相对 App 私有目录；留空 ⇒ ⇒ 不播（那一格会被静音骗）。
    [string]$Play = "en_play.wav",
    # 转写里必须出现的那个词（用来判「听见的是不是那一段」）。
    [string]$Expect = "CHIEF"
)

$ErrorActionPreference = "Stop"

# ⚠️ **组件名必须提成变量** —— PowerShell 的 `@(...)` 数组字面量里写 `$Package + "/.MainActivity"`
# ⇒ ⇒ `+` 的优先级**低于** `,` ⇒ ⇒ 整个数组被**拼成一个字符串**
# ⇒ ⇒ 于是 `am start` 收到的是「缺了 /.MainActivity」的组件名
# ⇒ ⇒ 真机逐字：`java.lang.IllegalArgumentException: Bad component name: com.ibloc.shadow`
# ⇒ ⇒ 而探针自己一声不吭地等满 150 秒 ⇒ ⇒ 「意图没送达」与「没发生」长得一模一样。
$component = $Package + "/.MainActivity"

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
# => => 函数 Adb 会把命令 adb **自己**叫起来 => => 无限递归。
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

# -- 3. 前提：识别服务在不在 / 麦克风权限在不在 -------------------
# ⚠️ dumpsys 把组件印成**相对形式**（pkg/.assistant.X）而不是全限定名
# => => 判据必须照着**设备实际的形状**写，否则「红」是判据自己的错。
$recognition = $Package + "/.assistant.ShadowRecognitionService"
Check "RecognitionService 已注册" ($pkgDump -match [regex]::Escape($recognition)) ("Service Resolver Table 里有 " + $recognition)
Check "RecognitionService 的 action 对" ($pkgDump -match "android\.speech\.RecognitionService") "action = android.speech.RecognitionService"

# 录音权限：声明 ≠ 授予 ⇒ ⇒ 必须查**运行期**那一格。
# ⚠️ **`pm check-permission` 在这台设备上不存在**（Android 15 逐字回「Unknown command」）
# ⇒ ⇒ 改从 `dumpsys package` 的运行期权限表里读 `RECORD_AUDIO: granted=…`。
$micLine = Flat ((Invoke-Adb @("shell", "dumpsys", "package", $Package)) -split ([char]10) | Where-Object { $_ -match "android\.permission\.RECORD_AUDIO:\s*granted=" } | Select-Object -First 1)
if ($micLine -match "granted=true") {
    Check "麦克风权限已授予" $true ("运行期权限表 => " + $micLine)
} elseif ($micLine -match "granted=false") {
    Check "麦克风权限已授予" $false ("运行期权限表 => " + $micLine + "（可用 adb shell pm grant " + $Package + " android.permission.RECORD_AUDIO 补上）")
} else {
    Say ("  [STATE] 麦克风权限 -- 设备上读不到 RECORD_AUDIO 的授予态（这一格判不了）")
}

# -- 4. 跑自测 ------------------------------------------------
# ⚠️ **先把 App 拉起来** —— 入口挂在 `onNewIntent` 上 ⇒ ⇒ App 必须是**已存在**
# ⇒ ⇒ 冷启时那条意图只会进 `getIntent()` ⇒ ⇒ `onNewIntent` 不会被叫到。
Invoke-Adb @("shell", "am", "start", "-n", $component) | Out-Null
# ⚠️ **必须等「MainActivity 真的在前台」**，不能只看进程在不在 ——
#   真机实测踩到：App 刚装上还在冷启（要抽 Flutter 资源 ＋ 加载 343MB 的 .so
#   ⇒ ⇒ 十几秒）时发的那条意图会被**吞掉**（logcat 里一行都没有）
#   ⇒ ⇒ 「进程在」≠「界面在」⇒ ⇒ 那一格得等 `topResumedActivity` 是我们。
$top = ""
for ($i = 0; $i -lt 90; $i++) {
    $top = Invoke-Adb @("shell", "dumpsys", "activity", "activities")
    if ($top -match "topResumedActivity=.*com\.ibloc\.shadow/\.MainActivity") { break }
    Start-Sleep -Seconds 1
}
if ($top -notmatch "topResumedActivity=.*com\.ibloc\.shadow/\.MainActivity") {
    Say "判不了：MainActivity 没进前台（别的 Activity 占着）⇒ ⇒ 这一格量不了（退出码 2）"
    exit 2
}
Note "前台" "MainActivity 已在前台"

Invoke-Adb @("logcat", "-c") | Out-Null
# ⚠️ **清完要等一下** —— 真机实测踩到：`adb logcat -c` 的清理**在设备侧异步生效**
# ⇒ ⇒ 紧接着发的那条意图，它的日志**会被后到的清理擦掉**
# ⇒ ⇒ 症状是「探针跑完了，日志里一行都没有」⇒ ⇒ 那不是「没发生」，是「被擦了」。
Start-Sleep -Seconds 3
$startOut = Flat (Invoke-Adb @("shell", "am", "start", "-n", $component, "-a", "com.ibloc.shadow.action.SELF_TEST_NATIVE_ASR", "--es", "mode", $Mode, "--es", "seconds", "" + $Seconds, "--es", "play", $Play))
# ⚠️ **`am start` 的回话必须说出来** —— 静默吞掉 ⇒ ⇒ 探针会一直等
# ⇒ ⇒ 最后报「没动静」，而真因（意图压根没送达）**一个字都不说**。
Say ("  am start 回话：" + $startOut)
if ($startOut -match "Error|error:|Exception") {
    Check "意图送达" $false ("am start 回话：" + $startOut)
}
$sent = 1
$sent = 1

Say ("  自测已发起（mode=" + $Mode + " seconds=" + $Seconds + "）⇒ ⇒ 最多等 " + $TimeoutSec + " 秒")

$log = ""
$deadline = (Get-Date).AddSeconds($TimeoutSec)
# ⚠️ **意图可能因为前台有别的 Activity 而被吞掉**（真机实测踩到：
#   系统设置页「管理助理」在最前面时，那条 `am start` 没能把 App 提到前面）
# ⇒ ⇒ 所以这里**重发一次**：第一遍没动静 ⇒ ⇒ 20 秒后再发一遍。
$sent = 0
$started = Get-Date
while ((Get-Date) -lt $deadline) {
    $log = Invoke-Adb @("logcat", "-d", "-s", "ShadowNativeAsr:D", "*:S")
    if ($log -match "自测结局") { break }
    if ($sent -eq 1 -and ((Get-Date) - $started).TotalSeconds -gt 15 -and $log -notmatch "收到原生 ASR 自测意图") {
        Say "  （第一遍没动静 ⇒ ⇒ 重发一次）"
        Invoke-Adb @("shell", "am", "start", "-n", $Package + "/.MainActivity", "-a", "com.ibloc.shadow.action.SELF_TEST_NATIVE_ASR", "--es", "mode", $Mode, "--es", "seconds", "" + $Seconds, "--es", "play", $Play) | Out-Null
        $sent = 2
    }
    Start-Sleep -Seconds 3
}

if ([string]::IsNullOrWhiteSpace($log)) {
    Say "判不了：logcat 读不到 ShadowNativeAsr 的任何一行（退出码 2）"
    exit 2
}

foreach ($line in ($log -split ([char]10))) {
    if ($line -match "ShadowNativeAsr") { Say ("  | " + $line.Trim()) }
}

# -- 5. 判定 ------------------------------------------------
Check "自测真的跑起来了" ($log -match "开麦|录 ") ("看到「开麦」或「录 N 秒」那一行")
Check "识别服务真的开麦了" ($log -match "影在听") ("看到「🎙 影在听」那一行")

if ($log -match "识别结果：(.+)") {
    $transcript = $Matches[1]
    Check "影听见的是**那一段**（平台真的收到了这一句，不是静音的幻觉）" ($transcript.ToUpper().Contains($Expect.ToUpper())) ("平台收到的转写：" + $transcript + "（应当含 " + $Expect + "）")
    Check "平台收到的是**结果**（不是错误码）" ($log -match "自测结局：ok") ("自测结局那一行：" + (($log -split ([char]10) | Where-Object { $_ -match "自测结局" } | Select-Object -First 1) -replace ".*自测结局：", ""))
    # ⚠️ **这一条不许看服务内部那句**（"影听懂了"）—— 那是服务自己打的
    # ⇒ ⇒ 变异版（只回错误不回结果）时它**照样在** ⇒ ⇒ 看它＝假绿。
} elseif ($log -match "转写失败") {
    Check "影真的听懂了" $false ("这一轮转写失败（看上面那几行端脑原话）")
} elseif ($log -match "识别出错 error=(\d+)") {
    Check "影真的听懂了" $false ("系统收到识别错误 error=" + $Matches[1])
} else {
    Check "影真的听懂了" $false ("没看到「影听懂了」也没看到失败那一行 ⇒ ⇒ 这一格判不了")
}

# -- 6. 收口 ------------------------------------------------
Say ("真判 " + $script:Pass + " | 红 " + $script:Fail)
if ($script:Fail -gt 0) { exit 1 }
exit 0