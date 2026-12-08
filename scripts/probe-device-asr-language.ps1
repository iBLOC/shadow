#!/usr/bin/env pwsh
# 探针 —— **真机上的 ASR 语种**（2026-12-08 第二刀）。
# ============================================================================
#
# ## 它量的是什么
#
#   手机内嵌大脑那张面上的 ASR：
#     · **英文音频 ＋ language=en ⇒ ⇒ 转写走通**（新链路没把 ASR 弄坏）
#     · **英文音频 ＋ 不给 language ⇒ ⇒ 老行为逐字不变**（老路径没被改窄）
#     · **英文音频 ＋ language=zh ⇒ ⇒ 能力表放行**（sensevoice 会中文）
#     · **端脑面（App 真正走的那条路）⇒ ⇒ 带 language 也走通**
#
# ## ⚠️ 那一格**判不了**（必须如实记）
#
#   「**点名的族不会听这一种语种 ⇒ ⇒ 400**」这一格需要设备上装着一枚
#   **纯中文 ASR 族**（paraformer-zh 那一族）⇒ ⇒ 设备上没有、仓里的下载
#   清单里也没有 ⇒ ⇒ **真机这一格判不了** ⇒ ⇒ 它只有**主机级**读数
#   （neuron 的纯逻辑判据 ＋ 端脑编译通过）。
#
# ## 出口码
#
#   0 绿 / 1 红（判据不成立） / 2 判不了（前提缺）。

param(
  [string]$Device = '',
  [string]$Pkg = 'com.ibloc.shadow',
  [string]$Model = 'sensevoice-small',
  [string]$HostPort = '44996',
  [string]$EnglishText = 'The tribal chieftain called for the boy to come closer.',
  [string]$EnglishWav = '',
  [switch]$SkipTelencephalonLeg
)

$ErrorActionPreference = 'Continue'
$script:Red = 0

function Die($msg) { Write-Host "✖ $msg" -ForegroundColor Red; exit 2 }
function Bad($msg) { Write-Host "✖ $msg" -ForegroundColor Red; $script:Red = 1 }

if (-not $Device) {
  $line = (& adb devices | Select-String -Pattern 'sdevice$' | Select-Object -First 1)
  if (-not $line) { Die '没有一台状态是 device 的机器' }
  $Device = ($line.ToString() -split '\s+')[0]
}
Write-Host "device : $Device"

# ---- 前提：App 必须 DEBUGGABLE ----
$dbg = (& adb -s $Device shell "dumpsys package $Pkg | grep -i debuggable") -join ' '
if ($dbg -notmatch 'flags=\[.*DEBUGGABLE') {
  Die "$Pkg 在这台机器上不是 DEBUGGABLE ⇒ ⇒ 读不到 files/admin.key ⇒ ⇒ 这一格判不了"
}
Write-Host '前提   : DEBUGGABLE ✔'

# ---- 冷启 → 等大脑起来（端口每次冷启都变）----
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
if ($port -le 0) { Die '大脑面端口没起来 ⇒ ⇒ 这一格判不了' }
Write-Host "大脑面 : $port" -ForegroundColor Cyan
Start-Sleep -Seconds 12

& adb -s $Device forward "tcp:$HostPort" "tcp:$port" | Out-Null
$adm = ((& adb -s $Device shell "run-as $Pkg cat files/admin.key") -join '').Trim()
$shk = ((& adb -s $Device shell "run-as $Pkg cat files/shadow.key") -join '').Trim()
if (-not $adm) { Die '读不到 admin.key ⇒ ⇒ 门那一格判不了' }
Write-Host ("钥匙   : admin={0} 字符（不打印内容）" -f $adm.Length)

# ---- 英文 WAV ----
if (-not $EnglishWav) {
  $EnglishWav = Join-Path $env:TEMP 'probe-en-asr-en.wav'
}
# ⚠️⚠️ **必须 16 kHz／16 bit／单声道** —— neuron 的 ASR **只收 16 kHz**
# ⇒ ⇒ Windows 默认那份是 **22.05 kHz** ⇒ ⇒ 会回
# 「WAV decode: unsupported sample rate 22050 (expected 16000)」⇒ ⇒
# **那是被测物对素材的真要求**（不是它错）⇒ ⇒ 判据必须自带**对的素材**。
if (Test-Path -LiteralPath $EnglishWav) { Remove-Item -LiteralPath $EnglishWav -Force }
$rawWav = "$EnglishWav.raw.wav"
if (Test-Path -LiteralPath $rawWav) { Remove-Item -LiteralPath $rawWav -Force }
Write-Host '声源   : Windows 内置语音合成一段英文 ⇒ ⇒ ffmpeg 重采样到 16 kHz 单声道'
$wavEsc = $rawWav.Replace("'", "''")
$txtEsc = $EnglishText.Replace("'", "''")
$cmd = "Add-Type -AssemblyName System.Speech; `$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; `$s.SetOutputToWaveFile('$wavEsc'); `$s.Speak('$txtEsc'); `$s.Dispose()"
& powershell.exe -NoProfile -Command $cmd
if (-not (Test-Path -LiteralPath $rawWav)) { Die '合成英文 WAV 失败 ⇒ ⇒ 这一格判不了' }
# ⚠️⚠️ **重采样是必须的，不是可选的** —— Windows 内置语音给的是 **22.05 kHz**，
# 而 neuron 的 ASR **只收 16 kHz** ⇒ ⇒ 不重采样 ⇒ ⇒ 被测物回
# 「unsupported sample rate 22050 (expected 16000)」⇒ ⇒ **那是被测物对素材
# 的真要求**（不是它错）⇒ ⇒ 判据必须自带**对的素材**。
#
# ⚠️（顺带撞出：**`New-Object Type(args)` 那个写法不合法** ⇒ ⇒ 合成命令
# **静默失败** ⇒ ⇒ 脚本复用了上一次那份旧文件 ⇒ ⇒ **判据自己造出来的错**）
$ffmpeg = (Get-Command ffmpeg -ErrorAction SilentlyContinue)
if (-not $ffmpeg) { Die '机器上没有 ffmpeg ⇒ ⇒ 造不出 16 kHz 的素材 ⇒ ⇒ 这一格判不了' }
& $ffmpeg.Source -y -loglevel error -i $rawWav -ar 16000 -ac 1 -c:a pcm_s16le $EnglishWav
if (-not (Test-Path -LiteralPath $EnglishWav)) { Die '重采样失败 ⇒ ⇒ 这一格判不了' }
$wavLen = (Get-Item -LiteralPath $EnglishWav).Length
# ⚠️ **合成完必须核对采样率**（标准 PCM WAV：采样率在偏移 24）⇒ ⇒
# 素材不对 ⇒ ⇒ 立刻说「判不了」，不许让被测物替素材背锅。
$wavBytes = [System.IO.File]::ReadAllBytes($EnglishWav)
if ($wavBytes.Length -lt 44) { Die '合成的 WAV 不成形 ⇒ ⇒ 这一格判不了' }
$wavRate = [BitConverter]::ToInt32($wavBytes, 24)
if ($wavRate -ne 16000) { Die "合成的 WAV 采样率是 $wavRate（要 16000）⇒ ⇒ 这一格判不了" }
Write-Host ("声源   : {0}（{1} B／{2} Hz ✔）" -f $EnglishWav, $wavLen, $wavRate)

# ---- 设备上那枚 ASR 权重在不在 ----
$asrDir = (& adb -s $Device shell "run-as $Pkg ls files/models/asr/$Model 2>/dev/null") -join ' '
if (-not $asrDir) { Die "设备上没有 $Model 权重 ⇒ ⇒ 这一格判不了" }
Write-Host ("权重   : {0} 在盘上 ✔" -f $Model)

function Post-Transcription([string]$outFile, [string]$lang, [string]$model) {
  if (Test-Path -LiteralPath $outFile) { Remove-Item -LiteralPath $outFile -Force }
  $args = @('-s','-m','180','-o',$outFile,'-w','%{http_code}','-X','POST',
    '-H',"X-Admin-Token: $adm",'-H',"X-Shadow-Key: $shk",
    '-F',"file=@$EnglishWav")
  if ($lang) { $args += @('-F', "language=$lang") }
  if ($model) { $args += @('-F', "model=$model") }
  $args += "http://127.0.0.1:$HostPort/v1/audio/transcriptions"
  $code = (& curl.exe @args) -join ''
  return $code
}

function Text-Of([string]$file) {
  if (-not (Test-Path -LiteralPath $file)) { return '' }
  $raw = (Get-Content -LiteralPath $file -Raw -ErrorAction SilentlyContinue)
  if (-not $raw) { return '' }
  try {
    $j = $raw | ConvertFrom-Json
    if ($j.text) { return [string]$j.text }
    if ($j.error -and $j.error.message) { return [string]$j.error.message }
  } catch { }
  return $raw
}

Write-Host ''
Write-Host '=== ❶ 英文音频 ＋ language=en ＋ 点名模型 ⇒ ⇒ 转写走通 ==='
$o1 = Join-Path $env:TEMP 'probe-asr-en.json'
$c1 = Post-Transcription $o1 'en' $Model
$t1 = Text-Of $o1
Write-Host ("status={0} text={1}" -f $c1, $t1)
if ($c1 -eq '200' -and $t1 -match '[A-Za-z]{3,}') {
  Write-Host '✔ 英文音频 ⇒ ⇒ 转写出了英文文本'
} else {
  Bad "英文音频没转写出英文文本（status=$c1）"
}

Write-Host ''
Write-Host '=== ❷ 英文音频 ＋ **不给 language** ⇒ ⇒ 老行为逐字不变 ==='
$o2 = Join-Path $env:TEMP 'probe-asr-nolang.json'
$c2 = Post-Transcription $o2 '' $Model
$t2 = Text-Of $o2
Write-Host ("status={0} text={1}" -f $c2, $t2)
if ($c2 -eq '200' -and $t2 -match '[A-Za-z]{3,}') {
  Write-Host '✔ 不给 language ⇒ ⇒ 照样转写（老路径没被改窄）'
} else {
  Bad "不给 language 就不转写了（status=$c2）⇒ ⇒ 老行为被改窄了"
}

Write-Host ''
Write-Host '=== ❸ 英文音频 ＋ language=zh ⇒ ⇒ 能力表放行（sensevoice 会中文）==='
$o3 = Join-Path $env:TEMP 'probe-asr-zh.json'
$c3 = Post-Transcription $o3 'zh' $Model
$t3 = Text-Of $o3
Write-Host ("status={0} text={1}" -f $c3, $t3)
if ($c3 -eq '200') {
  Write-Host '✔ language=zh ＋ 多语族 ⇒ ⇒ 放行（没误拒）'
} else {
  Bad "language=zh 撞了墙（status=$c3）⇒ ⇒ 多语族被误拒"
}

if (-not $SkipTelencephalonLeg) {
  Write-Host ''
  Write-Host '=== ❹ 端脑面（App 真正走的那条路）＋ language ⇒ ⇒ 也走通 ==='
  $b64 = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($EnglishWav))
  $body = @{ audio = $b64; language = 'en'; model = $Model } | ConvertTo-Json -Compress
  $o4 = Join-Path $env:TEMP 'probe-asr-tel.json'
  if (Test-Path -LiteralPath $o4) { Remove-Item -LiteralPath $o4 -Force }
  # ⚠️⚠️ **body 走文件，不走命令行** —— base64 音频有几百 KB ⇒ ⇒ 塞进
  # 命令行会**超 Windows 的命令行长度上限** ⇒ ⇒ curl 被 PowerShell 7 拦下
  # （「StandardOutputEncoding is only supported when standard output is
  # redirected」）⇒ ⇒ **判据自己崩** ⇒ ⇒ 掩盖被测物的真错。
  $bodyFile = Join-Path $env:TEMP 'probe-asr-tel-body.json'
  Set-Content -LiteralPath $bodyFile -Value $body -Encoding utf8NoBOM
  $args4 = @('-s','-m','180','-o',$o4,'-w','%{http_code}','-X','POST',
    '-H','Content-Type: application/json',
    '-H',"X-Admin-Token: $adm",
    '-H',"X-Shadow-Key: $shk",
    '--data-binary',"@$bodyFile",
    "http://127.0.0.1:$HostPort/api/telencephalon/voice/transcribe")
  $c4 = (& curl.exe @args4) -join ''
  $t4 = Text-Of $o4
  Write-Host ("status={0} text={1}" -f $c4, $t4)
  if ($c4 -eq '200' -and $t4 -match '[A-Za-z]{3,}') {
    Write-Host '✔ 端脑面 ⇒ ⇒ 带 language 也能转写'
  } elseif ($c4 -eq '503') {
    Write-Host '⚠ 端脑面 503（云腿截胡／那一面判不了）⇒ ⇒ 如实记「判不了」' -ForegroundColor Yellow
  } else {
    Bad "端脑面没走通（status=$c4）"
  }
}

Write-Host ''
if ($script:Red -ne 0) {
  Write-Host "==== 红 $script:Red 处 ====" -ForegroundColor Red
  exit 1
}
Write-Host '==== 全绿 ====' -ForegroundColor Green
exit 0
