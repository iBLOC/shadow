#!/usr/bin/env pwsh
# 探针 —— **真机上的 TTS 语种路由**（2026-12-08）。
# ============================================================================
#
# ## 它量的是什么
#
#   手机内嵌大脑那张面上的 TTS：
#     · **英文文本 ⇒ ⇒ 走中英双语族**（不再落进纯中文族 ⇒ ⇒ 不再出胡话）
#     · **负控：纯中文族 ＋ 英文 ⇒ ⇒ 400 ＋「cannot speak」**（响亮拒绝）
#     · **不点名模型 ⇒ ⇒ 按语种路由**（英文不许被喂进纯中文族）
#     · **中文 ⇒ ⇒ 老行为不变**（默认腿还是那一枚）
#     · **端脑面（App 真正走的那条路）⇒ ⇒ 英文也有声音**
#     · **权重走产品链**（`/v1/models/pull` ⇒ ⇒ 盘上那枚双语图）
#
# ## 出口码
#
#   0 绿 / 1 红（判据不成立） / 2 判不了（前提缺）。

param(
  [string]$Device = '',
  [string]$Pkg = 'com.ibloc.shadow',
  [string]$Bilingual = 'vits-melo-tts-zh_en',
  [string]$ChineseOnly = 'vits-zh-aishell3',
  [string]$HostPort = '44998',
  [string]$English = 'The tribal chieftain called for the boy to come closer.',
  [string]$Chinese = '今天天气不错，我们一起出去走走吧。',
  [switch]$SkipTelencephalonLeg,
  [switch]$SkipPull
)

$ErrorActionPreference = 'Continue'
$script:Red = 0

function Die($msg) { Write-Host "✖ $msg" -ForegroundColor Red; exit 2 }
function Bad($msg) { Write-Host "✖ $msg" -ForegroundColor Red; $script:Red = 1 }
function Warn($msg) { Write-Host "⚠ $msg" -ForegroundColor Yellow }

if (-not $Device) {
  $line = (& adb devices | Select-String -Pattern 'sdevice$' | Select-Object -First 1)
  if (-not $line) { Die '没有一台状态是 device 的机器' }
  $Device = ($line.ToString() -split '\s+')[0]
}
Write-Host "device : $Device"

# ---- 前提：App 必须 DEBUGGABLE（admin.key 读不出来 ⇒ ⇒ 门那一格判不了）----
$dbg = (& adb -s $Device shell "dumpsys package $Pkg | grep -i debuggable") -join ' '
if ($dbg -notmatch 'flags=\[.*DEBUGGABLE') {
  Die "$Pkg 在这台机器上不是 DEBUGGABLE ⇒ ⇒ 读不到 files/admin.key ⇒ ⇒ 这一格判不了"
}
Write-Host '前提   : DEBUGGABLE ✔'

# ---- 冷启 → 等大脑起来（端口每次冷启都变 ⇒ ⇒ 每轮重读）----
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
if ($port -le 0) { Die '大脑面端口没起来（logcat 里没有 Encephalon started on port）⇒ ⇒ 这一格判不了' }
Write-Host "大脑面 : $port" -ForegroundColor Cyan
Start-Sleep -Seconds 12

& adb -s $Device forward "tcp:$HostPort" "tcp:$port" | Out-Null
$adm = ((& adb -s $Device shell "run-as $Pkg cat files/admin.key") -join '').Trim()
$shk = ((& adb -s $Device shell "run-as $Pkg cat files/shadow.key") -join '').Trim()
if (-not $adm) { Die '读不到 admin.key ⇒ ⇒ 门那一格判不了' }
Write-Host ("钥匙   : admin={0} 字符（不打印内容）" -f $adm.Length)

function Post-Speech([string]$body, [string]$outFile) {
  if (Test-Path -LiteralPath $outFile) { Remove-Item -LiteralPath $outFile -Force }
  $code = (& curl.exe -s -m 180 -o $outFile -w '%{http_code}' -X POST `
    -H 'Content-Type: application/json' `
    -H "X-Admin-Token: $adm" `
    -H "X-Shadow-Key: $shk" `
    --data-raw $body `
    "http://127.0.0.1:$HostPort/v1/audio/speech") -join ''
  return $code
}

function Post-Endpoint([string]$path, [string]$body, [string]$outFile) {
  if (Test-Path -LiteralPath $outFile) { Remove-Item -LiteralPath $outFile -Force }
  $code = (& curl.exe -s -m 180 -o $outFile -w '%{http_code}' -X POST `
    -H 'Content-Type: application/json' `
    -H "X-Admin-Token: $adm" `
    -H "X-Shadow-Key: $shk" `
    --data-raw $body `
    "http://127.0.0.1:$HostPort$path") -join ''
  return $code
}

## **音频判据**（peak/rms ⇒ ⇒ 一段静音的 WAV 也算失败）。
function Measure-Wav([string]$path) {
  if (-not (Test-Path -LiteralPath $path)) { return $null }
  $bytes = [System.IO.File]::ReadAllBytes($path)
  if ($bytes.Length -lt 44) { return $null }
  # ⚠️ **先认 RIFF/WAVE 魔数** —— 否则拿一段 JSON 错误体当 WAV 量 ⇒ ⇒
  # 数据块长度是乱的 ⇒ ⇒ 读越界抛异常 ⇒ ⇒ **报错那一格变成脚本崩**（判据
  # 自己错，掩盖了被测物的真错）。
  $magic = [System.Text.Encoding]::ASCII.GetString($bytes, 0, 4)
  $wave = [System.Text.Encoding]::ASCII.GetString($bytes, 8, 4)
  if ($magic -ne 'RIFF' -or $wave -ne 'WAVE') { return $null }
  $sr = [BitConverter]::ToInt32($bytes, 24)
  $dataLen = [BitConverter]::ToInt32($bytes, 40)
  $n = [Math]::Min([int]($dataLen / 2), [int](($bytes.Length - 44) / 2))
  $peak = 0; $sum = 0.0
  for ($i = 0; $i -lt $n; $i++) {
    $s = [BitConverter]::ToInt16($bytes, 44 + $i * 2)
    $a = [Math]::Abs([int]$s)
    if ($a -gt $peak) { $peak = $a }
    $sum += $s * $s
  }
  $rms = if ($n -gt 0) { [Math]::Sqrt($sum / $n) } else { 0.0 }
  return @{ bytes = $bytes.Length; sampleRate = $sr; seconds = $n / [Math]::Max($sr, 1); peak = $peak; rms = $rms }
}

# ---- 权重：产品链（手机自己下）⇒ ⇒ 盘上那枚图 ----
function Ensure-Weight([string]$modelId, [string]$ref, [long]$wantBytes, [string]$probeFile) {
  $onDisk = (& adb -s $Device shell "run-as $Pkg ls -l files/models/tts/$modelId/$probeFile") -join ' '
  Write-Host "盘上   : $modelId/$probeFile ⇒ $onDisk"
  if ($onDisk -match [string]$wantBytes) { Write-Host "✔ 权重在盘上（$wantBytes B）" -ForegroundColor Green; return $true }
  if ($SkipPull) { Warn '跳过了产品链下载 ⇒ ⇒ 这一格判不了'; return $false }
  $pull = (& curl.exe -s -m 300 -X POST -H 'Content-Type: application/json' `
    -H "X-Admin-Token: $adm" -H "X-Shadow-Key: $shk" `
    --data-raw ("{`"reference`":`"$ref`",`"id`":`"$modelId`",`"engine`":`"tts`"}") `
    "http://127.0.0.1:$HostPort/v1/models/pull") -join ''
  Write-Host "pull   : $pull"
  $jobId = ''
  if ($pull -match '"job_id"\s*:\s*"([^"]+)"') { $jobId = $Matches[1] }
  if ($jobId) {
    for ($i = 0; $i -lt 120; $i++) {
      $st = (& curl.exe -s -m 60 -H "X-Admin-Token: $adm" -H "X-Shadow-Key: $shk" "http://127.0.0.1:$HostPort/v1/models/pull/$jobId") -join ''
      if ($st -match '"status"\s*:\s*"completed"') { Write-Host "下载   : completed"; break }
      if ($st -match '"status"\s*:\s*"(failed|cancelled)"') { Write-Host "下载   : $st"; break }
      Start-Sleep -Seconds 5
    }
  }
  $onDisk = (& adb -s $Device shell "run-as $Pkg ls -l files/models/tts/$modelId/$probeFile") -join ' '
  Write-Host "盘上   : $modelId/$probeFile ⇒ $onDisk"
  if ($onDisk -match [string]$wantBytes) { Write-Host "✔ 权重在盘上（$wantBytes B）" -ForegroundColor Green; return $true }
  Bad "权重没落位（期望 $wantBytes B）⇒ ⇒ 这一格红"
  return $false
}

Write-Host ''
Write-Host '=== ❶ 权重走产品链（双语族 ＋ 纯中文族）===' -ForegroundColor Cyan
Ensure-Weight $Bilingual 'hf-mirror:csukuangfj/vits-melo-tts-zh_en' 53517430 'model.int8.onnx' | Out-Null
Ensure-Weight $ChineseOnly 'hf-mirror:csukuangfj/vits-zh-aishell3' 39870124 'vits-aishell3.int8.onnx' | Out-Null

# ⚠️⚠️ **必须重启一次大脑** —— 权重是**大脑起来之后**才下的 ⇒ ⇒ 而注册表是
# **开机扫盘**登记的（`auto_register_downloaded`）⇒ ⇒ 不重启 ⇒ ⇒ 「不点名按
# 语种路由」那一格看到的是**开机那一刻**的空注册表 ⇒ ⇒ 会误报「没有模型会说
# 英文」⇒ ⇒ **失败长得像成功**（那一格红了其实不是那一族的病）。
Write-Host ''
Write-Host '=== ❶-b 重启大脑（让开机扫盘看见刚下的权重）===' -ForegroundColor Cyan
& adb -s $Device shell am force-stop $Pkg | Out-Null
Start-Sleep -Seconds 3
& adb -s $Device logcat -c | Out-Null
& adb -s $Device shell am start -n "$Pkg/.MainActivity" | Out-Null
$port = 0
for ($i = 0; $i -lt 40; $i++) {
  $m = (& adb -s $Device logcat -d | Select-String -Pattern 'Encephalon started on port') | Select-Object -Last 1
  if ($m -and $m.ToString() -match 'port (\d+)') { $port = [int]$Matches[1]; break }
  Start-Sleep -Seconds 2
}
if ($port -le 0) { Die '重启后大脑面端口没起来 ⇒ ⇒ 这一格判不了' }
& adb -s $Device forward "tcp:$HostPort" "tcp:$port" | Out-Null
Write-Host "大脑面 : $port（重启后）" -ForegroundColor Cyan
Start-Sleep -Seconds 12

$tmp = Join-Path $env:TEMP 'tts_lang_probe'
New-Item -ItemType Directory -Force -Path $tmp | Out-Null

Write-Host ''
Write-Host '=== ❷ 英文 ＋ 双语族 ⇒ ⇒ 200 ＋ 真有声 ===' -ForegroundColor Cyan
$wav1 = Join-Path $tmp 'en-bilingual.wav'
$body1 = '{"model":"' + $Bilingual + '","input":"' + $English + '","language":"en","response_format":"wav"}'
$code1 = Post-Speech $body1 $wav1
$m1 = Measure-Wav $wav1
Write-Host ("status=$code1 " + $(if ($m1) { "bytes=$($m1.bytes) $($m1.sampleRate) Hz $([Math]::Round($m1.seconds,2)) s peak=$($m1.peak) rms=$([Math]::Round($m1.rms,1))" } else { 'body=<不是 WAV>' }))
if ($code1 -ne '200') { Bad "英文 ＋ 双语族不是 200（是 $code1）⇒ ⇒ 红" }
elseif (-not $m1) { Bad '回包不是 WAV ⇒ ⇒ 红' }
elseif ($m1.peak -lt 100) { Bad "英文那一段不是真声音（peak=$($m1.peak)）⇒ ⇒ 红" }
else { Write-Host '✔ 英文 ⇒ ⇒ 真有声' -ForegroundColor Green }

Write-Host ''
Write-Host '=== ❸ 负控：纯中文族 ＋ 英文 ⇒ ⇒ 400 ＋「cannot speak」===' -ForegroundColor Cyan
$wav2 = Join-Path $tmp 'en-chinese-only.bin'
$body2 = '{"model":"' + $ChineseOnly + '","input":"' + $English + '","response_format":"wav"}'
$code2 = Post-Speech $body2 $wav2
$txt2 = ''
if (Test-Path -LiteralPath $wav2) { $txt2 = (Get-Content -LiteralPath $wav2 -Raw) }
Write-Host "status=$code2 body=$txt2"
if ($code2 -ne '400') { Bad "纯中文族 ＋ 英文不是 400（是 $code2）⇒ ⇒ 没响亮拒绝 ⇒ ⇒ 红" }
elseif ($txt2 -notmatch 'cannot speak') { Bad '400 的文案里没有「cannot speak」⇒ ⇒ 红' }
else { Write-Host '✔ 响亮拒绝（400 ＋ cannot speak）' -ForegroundColor Green }

Write-Host ''
Write-Host '=== ❹ 英文 ＋ 不点名 ⇒ ⇒ 按语种路由 ===' -ForegroundColor Cyan
$wav3 = Join-Path $tmp 'en-auto.wav'
$body3 = '{"input":"' + $English + '","response_format":"wav"}'
$code3 = Post-Speech $body3 $wav3
$m3 = Measure-Wav $wav3
Write-Host ("status=$code3 " + $(if ($m3) { "bytes=$($m3.bytes) peak=$($m3.peak) rms=$([Math]::Round($m3.rms,1))" } else { 'body=<不是 WAV>' }))
if ($code3 -ne '200') { Bad "英文 ＋ 不点名不是 200（是 $code3）⇒ ⇒ 红" }
elseif (-not $m3 -or $m3.peak -lt 100) { Bad '不点名那一路不是真声音 ⇒ ⇒ 红' }
elseif ($m1 -and $m3 -and $m1.bytes -ne $m3.bytes) { Warn "不点名与点名的字节数不同（$($m3.bytes) vs $($m1.bytes)）⇒ ⇒ 不当成红" }
else { Write-Host '✔ 不点名 ⇒ ⇒ 也有真声音（英文没被落进纯中文族）' -ForegroundColor Green }

Write-Host ''
Write-Host '=== ❺ 中文 ＋ 不点名 ⇒ ⇒ 老行为不变 ===' -ForegroundColor Cyan
$wav4 = Join-Path $tmp 'zh-auto.wav'
$body4 = '{"input":"' + $Chinese + '","response_format":"wav"}'
$code4 = Post-Speech $body4 $wav4
$m4 = Measure-Wav $wav4
Write-Host ("status=$code4 " + $(if ($m4) { "bytes=$($m4.bytes) peak=$($m4.peak) rms=$([Math]::Round($m4.rms,1))" } else { 'body=<不是 WAV>' }))
if ($code4 -ne '200' -or -not $m4 -or $m4.peak -lt 100) { Bad '中文那一路没声音 ⇒ ⇒ 红（老行为变了）' }
else { Write-Host '✔ 中文 ⇒ ⇒ 老行为不变' -ForegroundColor Green }

if (-not $SkipTelencephalonLeg) {
  Write-Host ''
  Write-Host '=== ❻ 端脑面（App 真正走的那条路）⇒ ⇒ 英文也有声音 ===' -ForegroundColor Cyan
  $wav5 = Join-Path $tmp 'en-telencephalon.wav'
  $body5 = '{"text":"' + $English + '","language":"en"}'
  $code5 = Post-Endpoint '/api/telencephalon/voice/synthesize' $body5 $wav5
  $m5 = Measure-Wav $wav5
  Write-Host ("status=$code5 " + $(if ($m5) { "bytes=$($m5.bytes) peak=$($m5.peak) rms=$([Math]::Round($m5.rms,1))" } else { 'body=<不是 WAV>' }))
  if ($code5 -ne '200') { Bad "端脑面英文不是 200（是 $code5）⇒ ⇒ 红" }
  elseif (-not $m5 -or $m5.peak -lt 100) { Bad '端脑面那一段不是真声音 ⇒ ⇒ 红' }
  else { Write-Host '✔ 端脑面英文 ⇒ ⇒ 真有声' -ForegroundColor Green }
}

Write-Host ''
if ($script:Red -gt 0) {
  Write-Host "==== 红 $script:Red 处 ====" -ForegroundColor Red
  exit 1
}
Write-Host '==== 全绿 ====' -ForegroundColor Green
exit 0
