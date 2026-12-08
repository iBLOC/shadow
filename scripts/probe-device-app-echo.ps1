#!/usr/bin/env pwsh
# 探针 —— **真机回声取证**（全双工那一族，2026-12-08）。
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
#   ⚠️ **口径**：不是看 RMS（回声被放大过也还是「原样」）⇒ ⇒ 看**与原始
#   ⇒ ⇒ 声源的相关性**（语音段的**边界**能不能逐位对上 ⇒ ⇒ 那就是回声）。
#
# ## 出口码
#
#   0 绿 / 1 红（判据不成立） / 2 判不了（前提缺）。

param(
  [string]$Device = '',
  [string]$Pkg = 'com.ibloc.shadow',
  [string]$Action = 'com.ibloc.shadow.action.SELF_TEST_VAD',
  [string]$Label = 'echo',
  [string[]]$Sources = @('mic', 'voiceCommunication', 'voiceRecognition'),
  [string]$SoundWav = "$env:USERPROFILE/.neuron/models/asr/sensevoice-small/en.wav",
  [double]$EchoThreshold = 0.35,
  [int]$TimeoutSec = 180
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

# ---- 冷启 → 等大脑起来 ----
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
Start-Sleep -Seconds 10

$cmp = Join-Path (Split-Path -Parent $PSScriptRoot) 'scripts/compare-wav-echo.mjs'
if (-not (Test-Path -LiteralPath $cmp)) { Die "对照器不在位：$cmp ⇒ ⇒ 这一格判不了" }

Write-Host ''
Write-Host '=== ❶ 平台效果器可用性 ===' -ForegroundColor Cyan
$raw = @((& adb -s $Device logcat -d | Select-String -Pattern 'AEC-PROBE\[') | ForEach-Object { $_.ToString() })
foreach ($l in $raw) { Write-Host $l }

Write-Host ''
Write-Host '=== ❷ 逐档音源：录麦 ＋ 放声源 ⇒ ⇒ 与原始声源逐样本对照 ===' -ForegroundColor Cyan
$rows = @()
foreach ($src in $Sources) {
  & adb -s $Device logcat -c | Out-Null
  $a = @('-s', $Device, 'shell', 'am', 'start', '-n', "$Pkg/.MainActivity", '-a', $Action, '--es', 'label', $Label, '--es', 'mode', 'aecprobe', '--es', 'source', $src, '--es', 'play', 'auto')
  & adb @a | Out-Null
  $deadline = (Get-Date).AddSeconds($TimeoutSec)
  $ok = $false
  while ((Get-Date) -lt $deadline) {
    $hit = (& adb -s $Device logcat -d | Select-String -Pattern ('WAV 已落盘 .*aec_' + [regex]::Escape($Label) + '_' + [regex]::Escape($src) + '\.wav')) | Select-Object -Last 1
    if ($hit) { $ok = $true; break }
    Start-Sleep -Seconds 5
  }
  if (-not $ok) {
    Warn ("音源 $src 那一轮没跑完（超时）⇒ ⇒ 这一格判不了")
    continue
  }
  $b64 = ((& adb -s $Device shell "run-as $Pkg base64 app_flutter/aec_${Label}_$src.wav") -join '') -replace '\s', ''
  if (-not $b64) {
    Warn ("音源 $src 那一段拉不回来 ⇒ ⇒ 这一格判不了")
    continue
  }
  $local = Join-Path $env:TEMP ("aec_{0}_{1}.wav" -f $Label, $src)
  [System.IO.File]::WriteAllBytes($local, [Convert]::FromBase64String($b64))
  Write-Host "--- 音源 $src（落盘 $((Get-Item $local).Length) B）---"
  $out = @((& node $cmp $local $SoundWav 16000 2>&1) | ForEach-Object { $_.ToString() })
  $out | ForEach-Object { Write-Host ("    " + $_) }
  $envLine = $out | Where-Object { $_ -match '包络归一化互相关=' } | Select-Object -Last 1
  $corr = 0.0
  if ($envLine -and $envLine -match '包络归一化互相关=([0-9.]+)') { $corr = [double]$Matches[1] }
  $rows += [pscustomobject]@{ source = $src; corr = $corr }
}

Write-Host ''
Write-Host ('=== 汇总（包络相关 ≥ {0} ⇒ ⇒ 回声在）===' -f $EchoThreshold) -ForegroundColor Cyan
foreach ($r in $rows) {
  $verdict = if ($r.corr -ge $EchoThreshold) { '回声在' } else { '回声不在' }
  Write-Host ("  {0,-22} corr={1} ⇒ ⇒ {2}" -f $r.source, $r.corr, $verdict)
}
$clean = @($rows | Where-Object { $_.corr -lt $EchoThreshold })
if ($clean.Count -eq 0) {
  Bad ("三档音源都没消掉回声 ⇒ ⇒ 「全双工」得自己写回声处理")
} else {
  Ok ("有 $($clean.Count) 档消掉了回声（$($clean.source -join ', ')）⇒ ⇒ 全双工有地基")
}

Write-Host ''
Write-Host '=== 出口 ===' -ForegroundColor Cyan
if ($script:Red -gt 0) { Write-Host '✖ 有判据不成立 ⇒ ⇒ EXIT=1' -ForegroundColor Red; exit 1 }
if ($script:Unknown -gt 0) { Write-Host '⚠ 有格子判不了 ⇒ ⇒ EXIT=2' -ForegroundColor Yellow; exit 2 }
Write-Host '✔ 全部承重判据成立 ⇒ ⇒ EXIT=0' -ForegroundColor Green
exit 0
