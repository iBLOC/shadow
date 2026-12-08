#!/usr/bin/env pwsh
# 探针 —— **真机陪伴回路**（第十刀，2026-12-08）。
# ============================================================================
#
# ## 它量的是什么
#
#   **手机产品面那一份陪伴回路**在真机上能不能**连着转**：
#     · 端脑面（手机内嵌大脑）起来没有
#     · 麦克风开起来没有
#     · **端脑那档真 VAD** 切没切出区间（⇒ ⇒ 不是客户端振幅启发式）
#     · 交出去之后 **麦克风自己又开了** ⇒ ⇒ 第二轮照样转起来
#
#   ⚠️ **承重的是「两轮」** —— 一轮不算陪伴（那是发一条）⇒ ⇒ 目标轮数可调。
#
#   ⚠️ **与第九刀那支探针的区别**：那一支量「单次请求能不能切出区间」
#   ⇒ ⇒ 这一支量「**回路能不能自己转**」⇒ ⇒ 两支读数分开记，不许混成一句。
#
# ## 出口码
#
#   0 绿 / 1 红（判据不成立） / 2 判不了（前提缺）。

param(
  [string]$Device = '',
  [string]$Pkg = 'com.ibloc.shadow',
  [string]$Action = 'com.ibloc.shadow.action.SELF_TEST_VAD',
  [string]$Label = 'companion',
  [string]$Mode = 'companion',
  [int]$TargetTurns = 2,
  [string]$SoundWav = "$env:USERPROFILE/.neuron/models/asr/sensevoice-small/en.wav",
  [int]$TimeoutSec = 420
)

$ErrorActionPreference = 'Continue'
$script:Red = 0
$script:Unknown = 0

function Die($msg) { Write-Host "✖ $msg" -ForegroundColor Red; exit 2 }
function Bad($msg) { Write-Host "✖ $msg" -ForegroundColor Red; $script:Red = 1 }
function Warn($msg) { Write-Host "⚠ $msg" -ForegroundColor Yellow; $script:Unknown = 1 }
function Ok($msg) { Write-Host "✔ $msg" -ForegroundColor Green }

if (-not $Device) {
  $line = (& adb devices | Select-String -Pattern 'sdevice$' | Select-Object -First 1)
  if (-not $line) { Die '没有一台状态是 device 的机器' }
  $Device = ($line.ToString() -split '\s+')[0]
}
Write-Host "device : $Device"

# ---- 前提：App 必须 DEBUGGABLE（自测入口只在 debug 产物里）----
$dbg = (& adb -s $Device shell "dumpsys package $Pkg | grep -i debuggable") -join ' '
if ($dbg -notmatch 'flags=\[.*DEBUGGABLE') {
  Die "$Pkg 在这台机器上不是 DEBUGGABLE ⇒ ⇒ 自测入口不在这个产物里 ⇒ ⇒ 这一格判不了"
}
Write-Host '前提   : DEBUGGABLE ✔'

# ---- 前提：VAD 权重得在盘上（否则回路切不出区间 ⇒ ⇒ 判不了）----
$vadOnDisk = (& adb -s $Device shell "run-as $Pkg ls -l files/models/vad/silero-vad/silero_vad.onnx") -join ' '
Write-Host "VAD权重: $vadOnDisk"
if ($vadOnDisk -notmatch 'silero_vad.onnx') {
  Die '盘上没有 VAD 权重 ⇒ ⇒ 回路切不出区间 ⇒ ⇒ 这一格判不了（先跑 probe-device-app-vad.ps1 让手机自己下）'
}

# ---- 声源（房间里没人说话 ⇒ ⇒ 录到的是静音）----
$have = (& adb -s $Device shell "run-as $Pkg ls files/en_play.wav") -join ''
if (-not $have) {
  if (-not (Test-Path -LiteralPath $SoundWav)) { Die "找不到声源文件：$SoundWav ⇒ ⇒ 这一格判不了" }
  & adb -s $Device push $SoundWav /data/local/tmp/en_play.wav | Out-Null
  & adb -s $Device shell "cat /data/local/tmp/en_play.wav | run-as $Pkg sh -c 'cat > files/en_play.wav'" | Out-Null
  $have = (& adb -s $Device shell "run-as $Pkg ls files/en_play.wav") -join ''
  if (-not $have) { Die '声源没放进去（run-as 写盘失败）⇒ ⇒ 这一格判不了' }
}
Write-Host '声源   : files/en_play.wav ✔'

# ---- 前提：扬声器得是响的（声源是从扬声器放出来的）----
$audioState = (& adb -s $Device shell dumpsys audio 2>$null) -join [Environment]::NewLine
if ($audioState -match 'STREAM_MUSIC:([\s\S]{0,120}?)Muted:\s*true') {
  Write-Host '⚠ 扬声器是静音的 ⇒ ⇒ 这一轮会录到静音 ⇒ ⇒ 先把它打开（改的是设备状态，如实记下）' -ForegroundColor Yellow
  & adb -s $Device shell settings put global zen_mode 0 | Out-Null
  & adb -s $Device shell settings put global zen_mode_config 0 | Out-Null
  & adb -s $Device shell cmd media_session volume --stream 3 --set 150 | Out-Null
  Start-Sleep -Seconds 2
  $audioState2 = (& adb -s $Device shell dumpsys audio 2>$null) -join [Environment]::NewLine
  if ($audioState2 -match 'STREAM_MUSIC:([\s\S]{0,120}?)Muted:\s*true') {
    Die '扬声器仍然是静音的 ⇒ ⇒ 这一轮录到的会是静音 ⇒ ⇒ 判不了'
  }
  Write-Host '✔ 扬声器已打开（zen_mode=0 ＋ STREAM_MUSIC=150）' -ForegroundColor Green
} else {
  Write-Host '前提   : 扬声器有声 ✔'
}

# ---- 清日志 → 冷启 → 等大脑起来 ----
& adb -s $Device logcat -c | Out-Null
& adb -s $Device shell am force-stop $Pkg | Out-Null
Start-Sleep -Seconds 2
& adb -s $Device shell am start -n "$Pkg/.MainActivity" | Out-Null

$port = 0
for ($i = 0; $i -lt 40; $i++) {
  $m = (& adb -s $Device logcat -d | Select-String -Pattern 'Encephalon started on port') | Select-Object -Last 1
  if ($m -and $m.ToString() -match 'port (\d+)') { $port = [int]$Matches[1]; break }
  Start-Sleep -Seconds 2
}
if ($port -le 0) { Die '端脑面端口没起来（logcat 里没有 Encephalon started on port）⇒ ⇒ 这一格判不了' }
Write-Host "端脑面 : $port" -ForegroundColor Cyan
Start-Sleep -Seconds 12

# ⚠️ **启动阶段的日志要留住** —— 「Dart 侧已接上自测通道」那一行是 App 起来时打的
# ⇒ ⇒ 后面触发自测前那次 logcat -c 会把它清掉 ⇒ ⇒ 判据红的是判据自己
$startupRaw = @((& adb -s $Device logcat -d | Select-String -Pattern 'ShadowSelfTest|ASR-SELFTEST|COMPANION-SELFTEST') | ForEach-Object { $_.ToString() })

Write-Host ''
Write-Host "=== ❶ 触发陪伴自测（mode=$Mode，目标 $TargetTurns 轮）===" -ForegroundColor Cyan
& adb -s $Device logcat -c | Out-Null
$a = @('-s', $Device, 'shell', 'am', 'start', '-n', "$Pkg/.MainActivity", '-a', $Action, '--es', 'label', $Label, '--es', 'mode', $Mode, '--es', 'play', 'auto')
& adb @a | Out-Null

$deadline = (Get-Date).AddSeconds($TimeoutSec)
$done = $false
$raw = @()
while ((Get-Date) -lt $deadline) {
  $raw = @((& adb -s $Device logcat -d | Select-String -Pattern 'COMPANION-SELFTEST|ShadowSelfTest|CompanionLoop') | ForEach-Object { $_.ToString() })
  if ($raw | Where-Object { $_ -match '==== 结束：' }) { $done = $true; break }
  Start-Sleep -Seconds 5
}
$raw | ForEach-Object { Write-Host $_ }
if (-not $done) { Die '陪伴自测没跑完（超时没等到结束那行）⇒ ⇒ 这一格判不了' }

Write-Host ''
Write-Host '=== ❷ 通道那一格（报到 ＋ 回执）===' -ForegroundColor Cyan
if (-not (($startupRaw + $raw) | Where-Object { $_ -match 'Dart 侧已接上自测通道' })) {
  Bad 'Dart 侧没向宿主报到（自测通道没接上）⇒ ⇒ 静默失聪那一族 ⇒ ⇒ 红'
} else { Ok 'Dart 侧已向宿主报到' }
if (-not ($raw | Where-Object { $_ -match '自测已受理' })) {
  Bad '宿主没收到 Dart 的回执（runCompanionSelfTest 没被接住）⇒ ⇒ 红'
} else { Ok '宿主收到了回执' }

Write-Host ''
Write-Host '=== ❸ 端脑面 ＋ 开麦 ===' -ForegroundColor Cyan
$pm = $raw | Where-Object { $_ -match '端脑面 port=(\d+)' } | Select-Object -Last 1
if (-not $pm) { Bad '自测没报端脑面端口 ⇒ ⇒ 红' }
else {
  if ($pm -match '端脑面 port=(\d+)') {
    $selfPort = [int]$Matches[1]
    if ($selfPort -gt 0) { Ok ("自测看见的端脑面端口 = $selfPort") } else { Bad '自测看见的端脑面端口是 0 ⇒ ⇒ 红' }
  }
}
$mic = $raw | Where-Object { $_ -match '开麦 ⇒ ⇒ (true|false)' } | Select-Object -Last 1
if (-not $mic) { Bad '没有「开麦」那一行 ⇒ ⇒ 麦克风那一格没走 ⇒ ⇒ 红' }
elseif ($mic -match '开麦 ⇒ ⇒ true') { Ok '麦克风开起来了' }
else { Bad "麦克风没开起来（$mic）⇒ ⇒ 红" }

Write-Host ''
Write-Host '=== ❹ 轮次（承重：两轮 ⇒ ⇒ 陪伴，不是发一条）===' -ForegroundColor Cyan
# ⚠️ **两份证据都要数** —— ① 回路自己打的（`[CompanionLoop] 交出去第 N 轮`）
# ⇒ ⇒ ② 自测打的（`★ 第 N 轮交出去了`）⇒ ⇒ **两份必须一致**
# ⇒ ⇒ ⇒ 不一致 ⇒ ⇒ 说明有一边在记账上撒谎 ⇒ ⇒ 红
# ⇒ ⇒ （真机踩到过：自测那一版的循环条件是 `turns < maxTurns` ⇒ ⇒ 最后一轮
# ⇒ ⇒ ⇒ 的「★」那行**永远打不出来** ⇒ ⇒ ⇒ 探针数成「少一轮」⇒ ⇒ 红）
$loopLines = @($raw | Where-Object { $_ -match '\[CompanionLoop\] 交出去第 \d+ 轮' })
$starLines = @($raw | Where-Object { $_ -match '★ 第 \d+ 轮交出去了' })
$turns = $loopLines.Count
$stars = $starLines.Count
Write-Host ("轮次   : 回路 {0} ／ 自测 {1}（目标 {2}）" -f $turns, $stars, $TargetTurns)
foreach ($l in $loopLines) { Write-Host ("  " + ($l -replace '^.*flutter : ', '')) }
foreach ($l in $starLines) { Write-Host ("  " + ($l -replace '^.*COMPANION-SELFTEST', 'COMPANION-SELFTEST')) }
if ($turns -lt $TargetTurns) { Bad ("回路只交了 $turns 轮（目标 $TargetTurns）⇒ ⇒ 没有自动续听 ⇒ ⇒ 红") }
else { Ok ("回路交了 $turns 轮 ⇒ ⇒ 麦克风自己又开了") }
if ($stars -lt $TargetTurns) { Bad ("自测只记了 $stars 轮（目标 $TargetTurns）⇒ ⇒ 证据缺一行 ⇒ ⇒ 红") }
if ($turns -ne $stars) { Bad "两份证据对不上（回路 $turns ／ 自测 $stars）⇒ ⇒ 有一边在记账 ⇒ ⇒ 红" }

if ($raw | Where-Object { $_ -match '没到 \d+ 轮' }) { Bad '自测自己说没到目标轮数 ⇒ ⇒ 红' }

# ⚠️ **区间要有效** —— 真 VAD 切出来的区间必须「起 < 止」
$segs = @()
foreach ($l in $loopLines) {
  if ($l -match '交出去第 \d+ 轮：([-0-9.]+)\.\.([-0-9.]+) s') { $segs += ,@([double]$Matches[1], [double]$Matches[2]) }
}
Write-Host ("区间   : {0} 条" -f $segs.Count)
foreach ($s in $segs) { Write-Host ("  {0} .. {1} s（长 {2} s）" -f $s[0], $s[1], ($s[1] - $s[0])) }
if ($segs.Count -ne $turns) { Bad "有 $turns 轮却只解析出 $($segs.Count) 条区间 ⇒ ⇒ 判据自己的解析不对 ⇒ ⇒ 红" }
foreach ($s in $segs) {
  if ($s[1] -le $s[0]) { Bad "区间不合法（$($s[0]) .. $($s[1])）⇒ ⇒ 红" }
  if (($s[1] - $s[0]) -lt 0.3) { Bad "区间太短（$(($s[1]-$s[0])) s）⇒ ⇒ 端点判定没切对 ⇒ ⇒ 红" }
}

# ⚠️ **「再放一次声源」那一行** ⇒ ⇒ 第二轮是**回路自己**转起来的
if ($turns -ge 2) {
  if (-not ($raw | Where-Object { $_ -match '再放一次声源' })) {
    Bad '没有「再放一次声源」那一行 ⇒ ⇒ 第二轮不是回路自己转的 ⇒ ⇒ 红'
  } else { Ok '第二轮之前有「再放一次声源」⇒ ⇒ 是回路自己续上的' }
}

Write-Host ''
Write-Host '=== ❺ 转写那一格（这一格不承重 ⇒ ⇒ 缺模型只记判不了）===' -ForegroundColor Cyan
$tr = $raw | Where-Object { $_ -match '转写 ⇒ ⇒ ok=(true|false)' } | Select-Object -Last 1
if (-not $tr) { Warn '没有转写那一行 ⇒ ⇒ 这一格判不了' }
elseif ($tr -match 'ok=true') {
  if ($tr -match '文本=(.*)$') {
    $txt = $Matches[1].Trim()
    if ($txt -and $txt -ne '(空)') { Ok ("转写出了文本：$txt") }
    else { Warn '转写 ok 但文本是空的 ⇒ ⇒ 这一格判不了' }
  }
} else {
  Warn ("转写没成（$tr）⇒ ⇒ 这一格判不了（ASR 权重不在盘上？⇒ ⇒ 先跑 probe-device-app-vad.ps1 那一族把权重下下来）")
}

Write-Host ''
Write-Host '=== 汇总 ===' -ForegroundColor Cyan
if ($script:Red -gt 0) { Write-Host '✖ 有判据不成立 ⇒ ⇒ EXIT=1' -ForegroundColor Red; exit 1 }
if ($script:Unknown -gt 0) { Write-Host '⚠ 有格子判不了 ⇒ ⇒ EXIT=2' -ForegroundColor Yellow; exit 2 }
Write-Host '✔ 全部承重判据成立 ⇒ ⇒ EXIT=0' -ForegroundColor Green
exit 0