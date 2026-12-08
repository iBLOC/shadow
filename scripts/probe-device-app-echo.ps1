#!/usr/bin/env pwsh
# 探针 —— **真机回声取证 ＋ 回声消除 A/B 对照 ＋ 延迟对齐扫描**（全双工那一族，2026-12-08）。
# ============================================================================
#
# ## 它量的是什么
#
#   **「麦克风里有没有 agent 自己的声音」** —— 这是「全双工」的地基：
#     · 朗读期间麦克风**不关** ⇒ ⇒ agent 的声音顺着扬声器回到麦克风
#     · ⇒ ⇒ 回声**消不掉** ⇒ ⇒ 用户的话被吞 ⇒ ⇒ 「全双工」＝两个声音互相吵
#     · ⇒ ⇒ 回声**消得掉** ⇒ ⇒ 全双工才成立
#
#   ⇒ ⇒ **逐档音源各录一遍**（MIC／VOICE_COMMUNICATION／VOICE_RECOGNITION）
#   ⇒ ⇒ 因为平台 AEC 多数机型**只在通信类音源上生效** ⇒ ⇒ 这一格**只能实测**。
#
# ## A/B 对照（这一刀的承重判据）
#
#   **同一段声源、同一档音源、同一条出声路径** ⇒ ⇒ **只差「APM 开没开」**
#   ⇒ ⇒ 残差相关**必须掉下来** ⇒ ⇒ 「消掉了」才是读数，不是嘴上说的。
#
#   ⚠️ **出声路径统一**（两轮都走 `AudioTrack` 自己解码那一路）⇒ ⇒
#   ⚠️ ① 播出去的波形**拿得到** ⇒ ⇒ 回声消除才有远端参考；
#   ⚠️ ② A/B 两轮**只差 APM** ⇒ ⇒ 差值才有意义。
#
# ## 延迟扫描（对齐那一格）
#
#   真机读数（2026-12-08）：这台机器的**麦克风通路本身**带 **~1060 ms** 延迟
#   ⇒ ⇒ 「播放侧喂的参考」与「麦克风收到的回声」差了 ~106 帧 ⇒ ⇒
#   ⇒ 不对齐 ⇒ ⇒ AEC3 对不上 ⇒ ⇒ 残消不掉 ⇒ ⇒ ⇒ **扫延迟**，找最省事的那一档。
#
# ## 出口码
#
#   0 绿（AEC 把回声压下去了）／ 1 红（没压下去）／ 2 判不了（前提缺）。

param(
  [string]$Device = '',
  [string]$Pkg = 'com.ibloc.shadow',
  [string]$Action = 'com.ibloc.shadow.action.SELF_TEST_VAD',
  [string]$Label = 'echo',
  [string[]]$Sources = @('mic'),
  [string[]]$AecModes = @('off', 'on'),
  [int[]]$Delays = @(0, 60, 100, 106, 130),
  [string]$SoundWav = "$env:USERPROFILE/.neuron/models/asr/sensevoice-small/en.wav",
  [double]$EchoThreshold = 0.35,
  [double]$MinDrop = 0.20,
  [int]$TimeoutSec = 240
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

# ---- 声源（设备上要有，且主机上要有**同一份**才谈得上对照）----
if (-not (Test-Path -LiteralPath $SoundWav)) { Die "主机上找不到声源：$SoundWav ⇒ ⇒ 这一格判不了" }
$have = (& adb -s $Device shell "run-as $Pkg ls files/en_play.wav") -join ''
if (-not $have) {
  & adb -s $Device push $SoundWav /data/local/tmp/en_play.wav | Out-Null
  & adb -s $Device shell "cat /data/local/tmp/en_play.wav | run-as $Pkg sh -c 'cat > files/en_play.wav'" | Out-Null
  $have = (& adb -s $Device shell "run-as $Pkg ls files/en_play.wav") -join ''
  if (-not $have) { Die '声源没放进去（run-as 写盘失败）⇒ ⇒ 这一格判不了' }
}
Write-Host '声源   : files/en_play.wav ✔'

# ---- 冷启 → 等大脑起来 → **等 Dart 侧接上通道** ----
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
if ($port -le 0) { Die '端脑面端口没起来 ⇒ ⇒ 这一格判不了' }
Write-Host "端脑面 : $port" -ForegroundColor Cyan

# ⚠️⚠️ **必须等 Dart 侧把自测通道接上** —— 端脑端口起来**不等于**通道能收
# ⚠️ 意图（Flutter 引擎起得更晚）⇒ ⇒ 早触发 ⇒ ⇒ **意图发出去没人接** ⇒ ⇒
# ⚠️ 那一轮「静默失聪」⇒ ⇒ 探针只能等到超时（真撞：2026-12-08）。
$attached = $false
for ($i = 0; $i -lt 40; $i++) {
  $hit = (& adb -s $Device logcat -d | Select-String -Pattern 'Dart 侧已接上自测通道') | Select-Object -Last 1
  if ($hit) { $attached = $true; break }
  Start-Sleep -Seconds 3
}
if (-not $attached) { Die 'Dart 侧没接上自测通道 ⇒ ⇒ 触发也没人接 ⇒ ⇒ 这一格判不了' }
Write-Host '自测通道: Dart 侧已接上 ✔'
Start-Sleep -Seconds 3

$cmp = Join-Path (Split-Path -Parent $PSScriptRoot) 'scripts/compare-wav-echo.mjs'
if (-not (Test-Path -LiteralPath $cmp)) { Die "对照器不在位：$cmp ⇒ ⇒ 这一格判不了" }

Write-Host ''
Write-Host '=== ❶ 逐档音源 × AEC 开关 × 延迟扫描 ===' -ForegroundColor Cyan
$rows = @()
foreach ($src in $Sources) {
  foreach ($mode in $AecModes) {
    # ⚠️ **AEC=off 是基线**（延迟无关 ⇒ ⇒ 只跑一档 delay=0）
    # ⚠️⚠️ **局部变量名不许与 `$Delays` 只差大小写** —— PowerShell 变量
    # ⚠️ **大小写不敏感** ⇒ ⇒ `$delays = … else { $Delays }` 等于**把参数
    # ⚠️ 自己覆盖成 @(0)** ⇒ ⇒ 延迟扫描**只剩一档**（真撞：2026-12-08 ——
    # ⚠️ 扫完 d0 就收摊，还以为「只有一档能跑」）。
    $delayList = if ($mode -eq 'off') { @(0) } else { $Delays }
    foreach ($d in $delayList) {
      & adb -s $Device logcat -c | Out-Null
      $a = @('-s', $Device, 'shell', 'am', 'start', '-n', "$Pkg/.MainActivity", '-a', $Action,
             '--es', 'label', $Label, '--es', 'mode', 'aecprobe', '--es', 'source', $src,
             '--es', 'play', 'auto', '--es', 'aec', $mode, '--es', 'delay', "$d")
      & adb @a | Out-Null
      # ⚠️ **文件名必须与 App 侧逐字一致** —— App 侧（`aec_probe_self_test.dart`）
      # ⚠️ 落盘名是 `aec_${leg}_${src}_${aecTag}d${delayFrames}.wav`（`ond0`／`ond60`）
      # ⚠️ ⇒ ⇒ 这里**不能**多写一个下划线（真撞：2026-12-08 —— 探针等
      # ⚠️ `aec_echo_mic_off_d0` ⇒ ⇒ 产物在盘上却判「超时 ⇒ 判不了」）。
      $tag = "aec_${Label}_${src}_${mode}d${d}"
      $deadline = (Get-Date).AddSeconds($TimeoutSec)
      $ok = $false
      while ((Get-Date) -lt $deadline) {
        $hit = (& adb -s $Device logcat -d | Select-String -Pattern ('WAV 已落盘 .*' + [regex]::Escape($tag) + '\.wav')) | Select-Object -Last 1
        if ($hit) { $ok = $true; break }
        Start-Sleep -Seconds 5
      }
      if (-not $ok) {
        Warn ("音源 $src／AEC=$mode／延迟=$d 那一轮没跑完（超时）⇒ ⇒ 这一格判不了")
        continue
      }
      # ⚠️⚠️ **声源没播出来 ⇒ ⇒ 这一轮**没有读数**（不是「没消掉」）——
      # ⚠️ 录到的是环境音 ⇒ ⇒ 相关数**没有意义** ⇒ ⇒ 必须判「判不了」。
      $played = (& adb -s $Device logcat -d | Select-String -Pattern '开始播=true') | Select-Object -Last 1
      if (-not $played) {
        Warn ("音源 $src／AEC=$mode／延迟=$d 那一轮**声源没播出来**⇒ ⇒ 没有读数 ⇒ ⇒ 判不了")
        continue
      }
      $b64 = ((& adb -s $Device shell "run-as $Pkg base64 app_flutter/$tag.wav") -join '') -replace '\s', ''
      if (-not $b64) {
        Warn ("音源 $src／AEC=$mode／延迟=$d 那一段拉不回来 ⇒ ⇒ 这一格判不了")
        continue
      }
      $local = Join-Path $env:TEMP ("aec_{0}_{1}_{2}_d{3}.wav" -f $Label, $src, $mode, $d)
      [System.IO.File]::WriteAllBytes($local, [Convert]::FromBase64String($b64))
      $out = @((& node $cmp $local $SoundWav 16000 2>&1) | ForEach-Object { $_.ToString() })
      $envLine = $out | Where-Object { $_ -match '包络归一化互相关=' } | Select-Object -Last 1
      $corr = 0.0
      if ($envLine -and $envLine -match '包络归一化互相关=([0-9.]+)') { $corr = [double]$Matches[1] }
      $rmsLine = $out | Where-Object { $_ -match 'RMS   rec=' } | Select-Object -Last 1
      $rmsRatio = 0.0
      if ($rmsLine -and $rmsLine -match '比=([0-9.]+)') { $rmsRatio = [double]$Matches[1] }
      $lagLine = $out | Where-Object { $_ -match '包络归一化互相关=' } | Select-Object -Last 1
      $lagMs = -1
      if ($lagLine -and $lagLine -match '@ lag=\d+ 帧 \((\d+) ms\)') { $lagMs = [int]$Matches[1] }
      $rows += [pscustomobject]@{ source = $src; aec = $mode; delay = $d; corr = $corr; rms = $rmsRatio; lag = $lagMs }
      Write-Host ("  {0,-20} AEC={1,-3} 延迟={2,-4} corr={3}  rms比={4}  最佳延迟={5}ms" -f $src, $mode, $d, $corr, $rmsRatio, $lagMs)
    }
  }
}

Write-Host ''
Write-Host ('=== 汇总（AEC 关掉时相关 ≥ {0} ⇒ ⇒ 回声在）===' -f $EchoThreshold) -ForegroundColor Cyan
$best = $null
foreach ($src in $Sources) {
  $off = $rows | Where-Object { $_.source -eq $src -and $_.aec -eq 'off' } | Select-Object -First 1
  if (-not $off) {
    Warn ("音源 $src 的基线（AEC=off）没跑成 ⇒ ⇒ 这一格判不了")
    continue
  }
  Write-Host ("  {0,-20} 基线（AEC=off）corr={1}  rms比={2}" -f $src, $off.corr, $off.rms)
  $ons = $rows | Where-Object { $_.source -eq $src -and $_.aec -eq 'on' }
  foreach ($on in $ons) {
    $drop = $off.corr - $on.corr
    $verdict = if ($on.corr -lt $EchoThreshold -and $drop -ge $MinDrop) { '回声消掉了' } else { '没消掉' }
    Write-Host ("  {0,-20} 延迟={1,-4} corr={2}  掉={3}  ⇒ ⇒ {4}" -f $src, $on.delay, $on.corr, $drop, $verdict)
    if ($verdict -eq '回声消掉了' -and (-not $best -or $on.corr -lt $best.corr)) { $best = $on }
  }
}

Write-Host ''
Write-Host '=== 出口 ===' -ForegroundColor Cyan
if ($script:Red -gt 0) { Write-Host '✖ 有判据不成立 ⇒ ⇒ EXIT=1' -ForegroundColor Red; exit 1 }
if ($script:Unknown -gt 0) { Write-Host '⚠ 有格子判不了 ⇒ ⇒ EXIT=2' -ForegroundColor Yellow; exit 2 }
if (-not $best) {
  Write-Host '✖ 没有一档把回声压下去 ⇒ ⇒ 全双工还缺回声处理 ⇒ ⇒ EXIT=1' -ForegroundColor Red
  exit 1
}
Ok ("回声消掉了（最好的一档：延迟=$($best.delay) 帧 残差相关=$($best.corr)）⇒ ⇒ 全双工有地基 ⇒ EXIT=0")
exit 0