#!/usr/bin/env pwsh
# 探针 —— **真机 App 自己那一跳（VAD 那一族）**（2026-12-08）。
# ============================================================================
#
# ## 它量的是什么
#
#   **手机产品面**上那张 `/v1/audio/vad`：
#     · 门罩没罩（无凭据 ⇒ ⇒ 401）
#     · handler 在不在（点名模型 ⇒ ⇒ 200 且出区间）
#     · 注册表被问没被问（不点名 ⇒ ⇒ 走注册表里那一枚）
#     · 权重能不能走**产品链**下来（`/v1/models/pull` ⇒ ⇒ 盘上那枚图）
#     · **App 自己那条代码路径**（录麦 → WAV → multipart → 手机内嵌大脑那张面）
#       能不能切出语音区间（正控有段 ＋ 负控零段）
#
#   ⚠️ **与上一刀那四段读数的区别**：上一刀是 **主机 curl 打手机那张面**
#   ⇒ ⇒ 这一刀补的是「**App 自己的 Dart 发起的**」那一跳 ⇒ ⇒ 两段读数
#   ⇒ ⇒ 分开记，不许混成一句。
#
# ## 出口码
#
#   0 绿 / 1 红（判据不成立） / 2 判不了（前提缺）。

param(
  [string]$Device = '',
  [string]$Pkg = 'com.ibloc.shadow',
  [string]$Action = 'com.ibloc.shadow.action.SELF_TEST_VAD',
  [string]$Label = 'vad',
  [string]$Model = 'silero-vad',
  [string]$SoundWav = "$env:USERPROFILE/.neuron/models/asr/sensevoice-small/en.wav",
  [string]$ExpectedRatio = '0.7614654',
  [string]$NeuronRepo = 'C:/Projects/iBLOC/neuron',
  [switch]$SkipAppLeg,
  [switch]$SkipCrossDevice,
  [switch]$NoPlay,
  [switch]$Strict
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

# ---- 前提：App 必须 DEBUGGABLE（自测入口只在 debug 产物里）----
$dbg = (& adb -s $Device shell "dumpsys package $Pkg | grep -i debuggable") -join ' '
if ($dbg -notmatch 'flags=\[.*DEBUGGABLE') {
  Die "$Pkg 在这台机器上不是 DEBUGGABLE ⇒ ⇒ 自测入口不在这个产物里 ⇒ ⇒ 这一格判不了"
}
Write-Host '前提   : DEBUGGABLE ✔'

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

# ---- 前提：扬声器得是响的 ----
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

# ⚠️ **启动阶段的日志要留住** —— 「Dart 侧已接上自测通道」那一行是 **App 起来时**
# ⇒ ⇒ 打的 ⇒ ⇒ 后面触发自测前那次 `logcat -c` 会把它清掉 ⇒ ⇒ 判据红的是
# ⇒ ⇒ **判据自己**（清日志的那一刀）⇒ ⇒ 这里先存下来。
$startupRaw = @((& adb -s $Device logcat -d | Select-String -Pattern 'ShadowSelfTest|ASR-SELFTEST') | ForEach-Object { $_.ToString() })

# ---- forward + 读两把钥匙 ----
$hostPort = 44999
& adb -s $Device forward "tcp:$hostPort" "tcp:$port" | Out-Null
$adm = ((& adb -s $Device shell "run-as $Pkg cat files/admin.key") -join '').Trim()
$shk = ((& adb -s $Device shell "run-as $Pkg cat files/shadow.key") -join '').Trim()
if (-not $adm -or -not $shk) { Die '读不到钥匙（admin.key / shadow.key）⇒ ⇒ 这一格判不了' }
Write-Host ("钥匙   : admin={0} shadow={1} 字符（不打印内容）" -f $adm.Length, $shk.Length)

function Post-Vad([string]$file, [string]$model, [switch]$NoCreds) {
  $bodyFile = Join-Path $env:TEMP 'vad_probe_body.json'
  $cargs = @('-s', '-m', '180', '-o', $bodyFile, '-w', '%{http_code}', '-X', 'POST')
  if (-not $NoCreds) {
    $cargs += @('-H', "X-Admin-Token: $adm")
    $cargs += @('-H', "X-Shadow-Key: $shk")
  }
  if ($model) { $cargs += @('-F', "model=$model") }
  $cargs += @('-F', "file=@$file;type=audio/wav")
  $cargs += @("http://127.0.0.1:$hostPort/v1/audio/vad")
  $code = (& curl.exe @cargs) -join ''
  $body = ''
  if (Test-Path -LiteralPath $bodyFile) { $body = (Get-Content -LiteralPath $bodyFile -Raw) }
  return @{ code = $code; body = $body }
}

function Get-Models() {
  $bodyFile = Join-Path $env:TEMP 'vad_probe_models.json'
  $code = (& curl.exe -s -m 60 -o $bodyFile -w '%{http_code}' -H "X-Admin-Token: $adm" -H "X-Shadow-Key: $shk" "http://127.0.0.1:$hostPort/v1/models") -join ''
  $body = ''
  if (Test-Path -LiteralPath $bodyFile) { $body = (Get-Content -LiteralPath $bodyFile -Raw) }
  return @{ code = $code; body = $body }
}

# ---- 静�� WAV（自合成，不引外部文件）----
$sil = Join-Path $env:TEMP 'vad_silence_3s.wav'
if (-not (Test-Path -LiteralPath $sil)) {
  $sr = 16000; $n = $sr * 3; $db = $n * 2
  $ms = [System.IO.MemoryStream]::new()
  $bw = [System.IO.BinaryWriter]::new($ms)
  $bw.Write([System.Text.Encoding]::ASCII.GetBytes('RIFF')); $bw.Write([int](36 + $db))
  $bw.Write([System.Text.Encoding]::ASCII.GetBytes('WAVE')); $bw.Write([System.Text.Encoding]::ASCII.GetBytes('fmt ')); $bw.Write([int]16)
  $bw.Write([int16]1); $bw.Write([int16]1); $bw.Write([int]$sr); $bw.Write([int]($sr * 2)); $bw.Write([int16]2); $bw.Write([int16]16)
  $bw.Write([System.Text.Encoding]::ASCII.GetBytes('data')); $bw.Write([int]$db)
  $bw.Write((New-Object byte[] $db)); $bw.Flush()
  [System.IO.File]::WriteAllBytes($sil, $ms.ToArray())
}

Write-Host ''
Write-Host '=== ❶ 门（不带凭据 ⇒ ⇒ 期望 401）===' -ForegroundColor Cyan
$r = Post-Vad $sil '' -NoCreds
Write-Host "status=$($r.code) body=$($r.body)"
if ($r.code -ne '401') { Bad "无凭据那一跳不是 401（是 $($r.code)）⇒ ⇒ 门没罩住这一格 ⇒ ⇒ 红" } else { Write-Host '✔ 门罩着（401）' -ForegroundColor Green }

Write-Host ''
Write-Host '=== ❹ 目录面（GET /v1/models）===' -ForegroundColor Cyan
$rm = Get-Models
Write-Host "status=$($rm.code)"
if ($rm.code -ne '200') { Bad "目录面不是 200（是 $($rm.code)）⇒ ⇒ 红" }
elseif ($rm.body -notmatch 'vad/silero-vad') { Bad '目录面里没有 vad/silero-vad 那一行 ⇒ ⇒ 红' }
else { Write-Host '✔ 目录面列得出 vad/silero-vad' -ForegroundColor Green }

Write-Host ''
Write-Host '=== ❺ 权重产品链（手机自己下 ⇒ ⇒ 盘上那枚图）===' -ForegroundColor Cyan
$want = 1807522
$onDisk = (& adb -s $Device shell "run-as $Pkg ls -l files/models/vad/$Model/silero_vad.onnx") -join ' '
Write-Host "盘上   : $onDisk"
if ($onDisk -notmatch [string]$want) {
  $pull = (& curl.exe -s -m 300 -X POST -H 'Content-Type: application/json' -H "X-Admin-Token: $adm" -H "X-Shadow-Key: $shk" --data-raw '{"reference":"hf-mirror:csukuangfj/vad","id":"silero-vad","engine":"vad"}' "http://127.0.0.1:$hostPort/v1/models/pull") -join ''
  Write-Host "pull   : $pull"
  $jobId = ''
  if ($pull -match '"job_id"\s*:\s*"([^"]+)"') { $jobId = $Matches[1] }
  if ($jobId) {
    for ($i = 0; $i -lt 60; $i++) {
      $st = (& curl.exe -s -m 60 -H "X-Admin-Token: $adm" -H "X-Shadow-Key: $shk" "http://127.0.0.1:$hostPort/v1/models/pull/$jobId") -join ''
      if ($st -match '"status"\s*:\s*"completed"') { Write-Host "下载   : $st"; break }
      if ($st -match '"status"\s*:\s*"(failed|cancelled)"') { Write-Host "下载   : $st"; break }
      Start-Sleep -Seconds 3
    }
  }
  $onDisk = (& adb -s $Device shell "run-as $Pkg ls -l files/models/vad/$Model/silero_vad.onnx") -join ' '
  Write-Host "盘上   : $onDisk"
}
if ($onDisk -match [string]$want) { Write-Host "✔ 权重在盘上（$want B）" -ForegroundColor Green }
else { Bad "权重没落位（期望 $want B）⇒ ⇒ 这一格红" }

Write-Host ''
Write-Host '=== ❷ ❸ 主机侧打那张面（点名 / 不点名）===' -ForegroundColor Cyan
$r2 = Post-Vad $SoundWav $Model
Write-Host "点名   : status=$($r2.code) body=$($r2.body)"
$ratio = ''; $segCount = 0
if ($r2.code -eq '200') {
  $j = $r2.body | ConvertFrom-Json
  $ratio = [string]$j.speech_ratio
  $segCount = @($j.segments).Count
  Write-Host ("✔ 区间 : {0} 段（ratio={1}）" -f $segCount, $ratio)
} else { Bad "点名模型那一跳不是 200（是 $($r2.code)）⇒ ⇒ 红" }
if ($segCount -lt 1) { Bad '真语音却零段 ⇒ ⇒ 红（引擎没切出来）' }
if ($ExpectedRatio) {
  if ($ratio -eq $ExpectedRatio) { Write-Host "✔ 跨设备逐位相同（ratio=$ratio）" -ForegroundColor Green }
  elseif ($Strict) { Bad "ratio 与桌面端读数不同（手机 $ratio vs 桌面 $ExpectedRatio）⇒ ⇒ 红" }
  else { Warn "ratio 与桌面端读数不同（手机 $ratio vs 桌面 $ExpectedRatio）⇒ ⇒ 不当成红（-Strict 才当红）" }
}
$r3 = Post-Vad $SoundWav ''
Write-Host "不点名 : status=$($r3.code) body=$($r3.body)"
if ($r3.code -ne '200') { Bad "不点名那一跳不是 200（是 $($r3.code)）⇒ ⇒ 注册表那一枚没被选中 ⇒ ⇒ 红" }
else {
  $j3 = $r3.body | ConvertFrom-Json
  if ([string]$j3.speech_ratio -eq $ratio) { Write-Host '✔ 不点名与点名逐位相同' -ForegroundColor Green }
  else { Bad "不点名与点名不同（$($j3.speech_ratio) vs $ratio）⇒ ⇒ 红" }
}

Write-Host ''
Write-Host '=== ❻ 主机侧静音负控（期望零段）===' -ForegroundColor Cyan
$r4 = Post-Vad $sil $Model
Write-Host "静音   : status=$($r4.code) body=$($r4.body)"
if ($r4.code -eq '200') {
  $j4 = $r4.body | ConvertFrom-Json
  if (@($j4.segments).Count -eq 0) { Write-Host '✔ 零段' -ForegroundColor Green }
  else { Bad "静音却切出 $(@($j4.segments).Count) 段 ⇒ ⇒ 红" }
} else { Bad "静音那一跳不是 200（是 $($r4.code)）⇒ ⇒ 红" }

$script:Unknown = 0
$appWav = ''
$appRatio = ''
$appSpeechSegs = 0
$appSilenceSegs = 0
$spk = @()

# ---- ❼ App 自己那一跳 ----
if (-not $SkipAppLeg) {
  Write-Host ''
  Write-Host '=== ❼ App 自己那一跳（录麦 → WAV → /v1/audio/vad）===' -ForegroundColor Cyan
  & adb -s $Device logcat -c | Out-Null
  $play = if ($NoPlay) { '' } else { 'auto' }
  $a = @('-s', $Device, 'shell', 'am', 'start', '-n', "$Pkg/.MainActivity", '-a', $Action, '--es', 'label', $Label)
  if ($play) { $a += @('--es', 'play', $play) }
  & adb @a | Out-Null

  $deadline = (Get-Date).AddSeconds(420)
  $done = $false
  $raw = @()
  while ((Get-Date) -lt $deadline) {
    $raw = @((& adb -s $Device logcat -d | Select-String -Pattern 'VAD-SELFTEST|ShadowSelfTest') | ForEach-Object { $_.ToString() })
    if ($raw | Where-Object { $_ -match ('VAD-SELFTEST\[' + [regex]::Escape($Label) + '\]\[silence\]') }) { $done = $true; break }
    Start-Sleep -Seconds 5
  }
  $raw | ForEach-Object { Write-Host $_ }
  if (-not $done) { Die 'App 那一跳没跑完（超时没等到静音那一腿的读数）⇒ ⇒ 这一格判不了' }

  # ⚠️ **报到与回执** —— 「通道/方法名拼错」那一族会在这里露出来
  if (-not (($startupRaw + $raw) | Where-Object { $_ -match 'Dart 侧已接上自测通道' })) {
    Bad 'Dart 侧没向宿主报到（自测通道没接上）⇒ ⇒ 静默失聪那一族 ⇒ ⇒ 红'
  }
  if (-not ($raw | Where-Object { $_ -match 'VAD 自测已受理' })) {
    Bad '宿主没收到 Dart 的回执（runVadSelfTest 没被接住）⇒ ⇒ 红'
  }

  $spk = @($raw | Where-Object { $_ -match ('VAD-SELFTEST\[' + [regex]::Escape($Label) + '\]\[speech\]') })
  $sil = @($raw | Where-Object { $_ -match ('VAD-SELFTEST\[' + [regex]::Escape($Label) + '\]\[silence\]') })
  $appSpeechSegs = @($spk | Where-Object { $_ -match '✅ 段 ' }).Count
  $appSilenceSegs = @($sil | Where-Object { $_ -match '✅ 段 ' }).Count
  $rm2 = $spk | Where-Object { $_ -match 'ratio=' } | Select-Object -Last 1
  if ($rm2 -and $rm2 -match 'ratio=([-0-9.]+)') { $appRatio = $Matches[1] }
  $wavm = $spk | Where-Object { $_ -match 'WAV 已落盘' } | Select-Object -Last 1
  if ($wavm) { $appWav = (($wavm -replace '^.*WAV 已落盘\s+', '') -split '\s+')[0] }

  Write-Host ("App 那一跳 : 正控 {0} 段（ratio={1}）／负控 {2} 段" -f $appSpeechSegs, $appRatio, $appSilenceSegs)
  if ($appSpeechSegs -lt 1) { Bad 'App 那一跳的正控零段 ⇒ ⇒ 引擎没切出来 ⇒ ⇒ 红' }
  if ($appSilenceSegs -ne 0) { Bad "App 那一跳的负控切出 $($appSilenceSegs) 段 ⇒ ⇒ 红" }
}

# ---- ❽ 同一段字节跨机对照 ----
if (-not $SkipCrossDevice) {
  Write-Host ''
  Write-Host '=== ❽ 同一段字节跨机对照（主机侧同一个引擎重跑）===' -ForegroundColor Cyan
  if (-not $appWav) {
    Warn '没有那段 WAV（App 那一跳没落盘）⇒ ⇒ 这一格判不了'
    $script:Unknown = 1
  } else {
    $rel = $appWav -replace ('^/data/user/0/' + [regex]::Escape($Pkg) + '/'), ''
    $rel = $rel -replace ('^/data/data/' + [regex]::Escape($Pkg) + '/'), ''
    $b64 = ((& adb -s $Device shell "run-as $Pkg base64 $rel") -join '') -replace '\s', ''
    if (-not $b64) {
      Warn '拉不回那段 WAV ⇒ ⇒ 这一格判不了'
      $script:Unknown = 1
    } else {
      $local = Join-Path $env:TEMP 'vad_app_recording.wav'
      [System.IO.File]::WriteAllBytes($local, [Convert]::FromBase64String($b64))
      Write-Host ("拉回     : {0} ({1} B)" -f $local, (Get-Item $local).Length)
      $exe = Join-Path $NeuronRepo 'target/release/examples/sherpa_vad_smoke.exe'
      if (-not (Test-Path -LiteralPath $exe)) {
        Warn '主机侧参照器没编 ⇒ ⇒ 这一格判不了（编它：cargo build --release --example sherpa_vad_smoke --features sherpa）'
        $script:Unknown = 1
      } else {
        $hostOut = @((& $exe $local 2>&1) | ForEach-Object { $_.ToString() })
        $hostOut | ForEach-Object { Write-Host $_ }
        $hostRatio = ''
        $hm = $hostOut | Where-Object { $_ -match 'ratio [0-9.]+' } | Select-Object -First 1
        if ($hm -and $hm -match 'ratio ([0-9.]+)') { $hostRatio = $Matches[1] }
        $hostSegs = @()
        foreach ($l in $hostOut) {
          if ($l -match '^\s*\[\d+\]\s+([0-9.]+) s \.\. ([0-9.]+) s') { $hostSegs += ,@([double]$Matches[1], [double]$Matches[2]) }
        }
        $appSegs = @()
        foreach ($l in $spk) {
          if ($l -match '✅ 段 ([-0-9.]+) \.\. ([-0-9.]+)') { $appSegs += ,@([double]$Matches[1], [double]$Matches[2]) }
        }
        Write-Host ("App 段 : {0} ／ 主机段 : {1}" -f $appSegs.Count, $hostSegs.Count)
        if ($appSegs.Count -ne $hostSegs.Count) {
          Bad '同一段字节在两台机器上段数不同 ⇒ ⇒ 红'
        } else {
          $worst = 0.0
          for ($i = 0; $i -lt $appSegs.Count; $i++) {
            $ds = [Math]::Abs($appSegs[$i][0] - $hostSegs[$i][0])
            $de = [Math]::Abs($appSegs[$i][1] - $hostSegs[$i][1])
            if ($ds -gt $worst) { $worst = $ds }
            if ($de -gt $worst) { $worst = $de }
          }
          if ($worst -gt 0.002) { Bad ("区间不同（最大偏差 {0} s）⇒ ⇒ 红" -f $worst) }
          else { Write-Host ("✔ 同一段字节跨机区间一致（最大偏差 {0} s）" -f $worst) -ForegroundColor Green }
        }
        if ($appRatio -and $hostRatio) {
          $d = [Math]::Abs([double]$appRatio - [double]$hostRatio)
          if ($d -le 0.002) { Write-Host ("✔ ratio 一致（app {0} vs 主机 {1}）" -f $appRatio, $hostRatio) -ForegroundColor Green }
          else { Bad ("ratio 不同（app {0} vs 主机 {1}）⇒ ⇒ 红" -f $appRatio, $hostRatio) }
        }
      }
    }
  }
}

Write-Host ''
Write-Host '=== 汇总 ===' -ForegroundColor Cyan
if ($script:Red -gt 0) { Write-Host '✖ 有判据不成立 ⇒ ⇒ EXIT=1' -ForegroundColor Red; exit 1 }
if ($script:Unknown -gt 0) { Write-Host '⚠ 有格子判不了 ⇒ ⇒ EXIT=2' -ForegroundColor Yellow; exit 2 }
Write-Host '✔ 全部承重判据成立 ⇒ ⇒ EXIT=0' -ForegroundColor Green
exit 0
