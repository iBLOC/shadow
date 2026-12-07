#!/usr/bin/env pwsh
# 探针 —— **真机 App 自己那一跳**（2026-12-08）。
# ============================================================================
#
# ## 它量的是什么
#
#   **App 自己那条路**（不是独立探针）：
#   Kotlin `PcmAudioRecorder.kt`（**AudioRecord**）→ PCM 16 kHz／单声道／PCM16
#   → Dart `AsrEngine.pcmToWav`（**44 字节 RIFF 头**）→ base64
#   → `POST /api/telencephalon/voice/transcribe` → **端脑** → **neuron** → 文本
#
#   ⇒ ⇒ 与上一刀的 AAudio 独立探针**不是同一条** ⇒ ⇒ 这一格补的是
#   「**App 自己那条代码路径**」到底通不通。
#
# ## 四段（每一段都留证据）
#
#   A **App 那一跳（默认腿）** —— 不带 model ⇒ ⇒ 走端脑自己选的那条腿。
#   B **App 那一跳（显式 llamacpp 腿）** —— `--es model qwen3-asr-0.6b`。
#   C **同一段音频、两个引擎** —— 从设备拉回那段 WAV ⇒ ⇒ 主机上打两次
#     端脑（一次 sherpa 腿、一次 llamacpp 腿）⇒ ⇒ 录的是「引擎的差别」。
#   D **与上游 transformers 逐字对照** —— 同一段 WAV ⇒ ⇒ 主机上游 oracle
#     （Qwen3-ASR-0.6B）⇒ ⇒ 与真机 llamacpp 腿**词级逐字**比。
#
# ## 为什么触发方式是意图
#
#   ⚠️ **设备不许 `input` 注入**（台账明载：MIX4 上 `adb shell input tap` 无效果）
#   ⇒ ⇒ 「按住说话」那个手势在真机上**按不出来**
#   ⇒ ⇒ App 里加了一个 **debug-only** 的意图入口
#   （`com.ibloc.shadow.action.SELF_TEST_ASR`）⇒ ⇒ **只进 debug 产物**。
#
# ## 怎么跑
#
#   pwsh -File scripts/probe-device-app-asr.ps1 -Device ee6b4832
#
#   · `-Device`   adb serial
#   · `-Seconds`  App 录多少秒（默认 8，与 App 侧常量一致）
#   · `-Strict`   上游对照不一致 ⇒ ⇒ 退出码 1（默认只报告）
#   · `-SkipUpstream` / `-SkipHostLegs`  跳过对应段
#
# ## 退出码
#
#   0 绿 / 1 红（判据不成立） / 2 判不了（前提缺）。

param(
  [string]$Device = '',
  [int]$Seconds = 8,
  [string]$Pkg = 'com.ibloc.shadow',
  [string]$Action = 'com.ibloc.shadow.action.SELF_TEST_ASR',
  [string]$SherpaModel = 'sensevoice-small',
  [string]$LlamaModel = 'qwen3-asr-0.6b',
  [switch]$SkipUpstream,
  [switch]$SkipHostLegs,
  [switch]$Strict,
  # ⚠️ **不放声源** ⇒ ⇒ 那一轮录的是环境音（真机上房间里没人说话 ⇒ ⇒ 录到静音）
  # ⇒ ⇒ 用来做**负控**（端脑仍回 200 ＋ 非空文本 ⇒ ⇒ 「有文本」不是成功判据）。
  [switch]$NoPlay
)

$ErrorActionPreference = 'Continue'

function Fail($msg, [int]$code = 2) {
  Write-Host "✖ $msg" -ForegroundColor Red
  exit $code
}

if (-not $Device) {
  $line = (& adb devices | Select-String -Pattern 'sdevice$' | Select-Object -First 1)
  if (-not $line) { Fail '没有一台状态是 device 的机器' }
  $Device = ($line.ToString() -split '\s+')[0]
}
Write-Host "device : $Device"

# ---- 前提：App 必须 DEBUGGABLE（意图入口只在 debug 产物里）----
$dbg = (& adb -s $Device shell "dumpsys package $Pkg | grep -i debuggable") -join ' '
if ($dbg -notmatch 'flags=\[.*DEBUGGABLE') {
  Fail "$Pkg 在这台机器上**不是 DEBUGGABLE** ⇒ ⇒ 自测入口不在这个产物里 ⇒ ⇒ 这一格判不了"
}
Write-Host '前提   : DEBUGGABLE ✔'

function Get-SelfLog {
  (& adb -s $Device logcat -d | Select-String -Pattern 'ASR-SELFTEST')
}

function Wait-Leg([string]$leg, [int]$timeoutSec) {
  $deadline = (Get-Date).AddSeconds($timeoutSec);
  while ((Get-Date) -lt $deadline) {
    $log = Get-SelfLog;
    $t = $log | Select-String -Pattern ("ASR-SELFTEST\[" + [regex]::Escape($leg) + "\]: ✅ 转写=") | Select-Object -Last 1;
    $x = $log | Select-String -Pattern ("ASR-SELFTEST\[" + [regex]::Escape($leg) + "\]: ✖") | Select-Object -Last 1;
    if ($t) { return @{ ok = $true; text = ($t.ToString() -replace '^.*✅ 转写=', '') } }
    if ($x) { return @{ ok = $false; text = $x.ToString() } }
    Start-Sleep -Seconds 4;
  }
  return @{ ok = $false; text = "（超时 ${timeoutSec}s 没等到这一腿的读数）" }
}

function Get-LegField([string]$leg, [string]$field) {
  $log = Get-SelfLog;
  $m = $log | Select-String -Pattern ("ASR-SELFTEST\[" + [regex]::Escape($leg) + "\]: " + [regex]::Escape($field)) | Select-Object -Last 1;
  if (-not $m) { return '' }
  return ($m.ToString() -replace ('^.*: ' + [regex]::Escape($field)), '').Trim()
}

function Run-AppLeg([string]$leg, [string]$model, [string]$play = 'auto') {
  Write-Host ""
  Write-Host "=== App 那一跳：$leg（model=$model play=$play）===" -ForegroundColor Cyan
  $a = @('-s', $Device, 'shell', 'am', 'start', '-n', "$Pkg/.MainActivity", '-a', $Action, '--es', 'label', $leg);
  if ($model) { $a += @('--es', 'model', $model) }
  if ($play) { $a += @('--es', 'play', $play) }
  & adb @a | Out-Null;
  $r = Wait-Leg $leg 420;
  $lines = Get-SelfLog | Where-Object { $_.ToString() -match ("ASR-SELFTEST\[" + [regex]::Escape($leg) + "\]") };
  $lines | ForEach-Object { Write-Host $_.ToString() };
  if (-not $r.ok) {
    Write-Host "✖ 这一腿没跑成：$($r.text)" -ForegroundColor Red;
    return @{ ok = $false; leg = $leg; text = ''; wav = ''; dur = '' };
  }
  $dur = Get-LegField $leg '✅ duration_secs=';
  $wav = Get-LegField $leg 'WAV 已落盘';
  if ($wav) { $wav = ($wav -split '\s+')[0] }
  Write-Host "✔ $leg ⇒ 转写：$($r.text)" -ForegroundColor Green;
  Write-Host "✔ $leg ⇒ duration_secs=$dur" -ForegroundColor Green;
  if ($wav) { Write-Host "✔ $leg ⇒ WAV 落盘 $wav" -ForegroundColor Green };
  return @{ ok = $true; leg = $leg; text = $r.text; wav = $wav; dur = $dur };
}

function Pull-Wav([string]$absPath) {
  # ⚠️ **run-as 的 cwd = /data/user/0/<pkg>** ⇒ ⇒ 绝对路径要**相对化**。
  $rel = $absPath -replace ('^/data/user/0/' + [regex]::Escape($Pkg) + '/'), '';
  $rel = $rel -replace ('^/data/data/' + [regex]::Escape($Pkg) + '/'), '';
  if (-not $rel) { return '' };
  $raw = (& adb -s $Device shell "run-as $Pkg base64 $rel") -join '';
  $raw = $raw -replace "`r|`n", '';
  if (-not $raw) { return '' };
  $out = Join-Path $env:TEMP ("app_asr_" + $rel.Replace('/', '_'));
  try {
    [IO.File]::WriteAllBytes($out, [Convert]::FromBase64String($raw));
  } catch {
    Write-Host "✖ base64 落盘失败：$($_.Exception.Message)" -ForegroundColor Red;
    return '';
  };
  Write-Host ("✔ 拉回 {0} ⇒ {1} ({2} B)" -f $rel, $out, (Get-Item $out).Length) -ForegroundColor Green;
  return $out;
}

function Normalize-Words([string]$s) {
  $t = $s.ToLowerInvariant();
  $t = $t -replace '<asr_text>', ' ';
  $t = $t -replace '<\|[^>]*\|>', ' ';
  # ⚠️⚠️ **上游那份前面挂着 `language English` 那个标记**（2026-12-08 真机实测踩到）——
  #   上游模型吐的是 `language English<asr_text>正文<|im_end|>` ⇒ ⇒ 不剥掉它
  #   ⇒ ⇒ 上游那一侧会**多出两个词**（`language` ＋ `english`）⇒ ⇒
  #   ⇒ ⇒ 于是「逐字对照」判红（词数 16 vs 18）⇒ ⇒ **判据自己的错会伪装成被测物的错**。
  #   ⇒ ⇒ 纪律同上一刀：**判据红的时候先问「是判据错还是被测物错」**。
  #   ⇒ ⇒ 只剥**开头那一个**标记（锚定 ^）⇒ ⇒ 正文里的同形词不受影响。
  $t = $t -replace '^\s*language\s+[a-z]+\s*', ' ';
  $t = $t -replace '[^a-z0-9\u4e00-\u9fff\s]', ' ';
  $words = @($t -split '\s+' | Where-Object { $_ -ne '' });
  return $words;
}

function Compare-Words([string]$a, [string]$b) {
  $wa = Normalize-Words $a;
  $wb = Normalize-Words $b;
  $n = [Math]::Min($wa.Count, $wb.Count);
  $same = 0;
  for ($i = 0; $i -lt $n; $i++) { if ($wa[$i] -eq $wb[$i]) { $same++ } else { break } };
  $identical = ($wa.Count -eq $wb.Count) -and ($same -eq $wa.Count);
  Write-Host "  A（设备）  : $($wa.Count) 词 ⇒ $($wa -join ' ')";
  Write-Host "  B（上游）  : $($wb.Count) 词 ⇒ $($wb -join ' ')";
  Write-Host "  逐字     : $(if ($identical) { '相同 ✔' } else { "不同（共同前缀 $same 词）" })";
  return @{ identical = $identical; a = $wa; b = $wb; common = $same };
}

# ============================================================================
# 前提：**扬声器得是响的**（不然录到的是静音 ⇒ ⇒ 端脑仍回 200 ＋ 非空文本）
# ============================================================================
# ⚠️ **为什么这一段必须自带**（2026-12-08 实测踩到）：
#   真机上设备开着**扰音**（`zen_mode=1`）⇒ ⇒ `dumpsys audio` 里
#   `STREAM_MUSIC: Muted: true` ⇒ ⇒ **扬声器根本没出声** ⇒ ⇒ 麦克风录到的
#   是静音 ⇒ ⇒ 而端脑照样回 **200 ＋ 非空文本**（「嗯。」）⇒ ⇒
#   ⇒ ⇒ **失败长得像成功** ⇒ ⇒ 不检查这一格，脚本会「绿着交一份静音读数」。
#   ⇒ ⇒ 这里**自己查、自己开、并如实说改了设备的什么**。
$audioState = (& adb -s $Device shell dumpsys audio 2>$null) -join "`n"
if ($audioState -match 'STREAM_MUSIC:([\s\S]{0,120}?)Muted:\s*true') {
  Write-Host '⚠ 扬声器是静音的 ⇒ ⇒ 这一轮会录到静音 ⇒ ⇒ 先把它打开（改的是设备状态，如实记下）' -ForegroundColor Yellow
  & adb -s $Device shell settings put global zen_mode 0 | Out-Null
  & adb -s $Device shell settings put global zen_mode_config 0 | Out-Null
  & adb -s $Device shell cmd media_session volume --stream 3 --set 150 | Out-Null
  Start-Sleep -Seconds 2
  $audioState2 = (& adb -s $Device shell dumpsys audio 2>$null) -join "`n"
  if ($audioState2 -match 'STREAM_MUSIC:([\s\S]{0,120}?)Muted:\s*true') {
    Write-Host '✖ 扬声器仍然是静音的 ⇒ ⇒ 这一轮录到的会是静音 ⇒ ⇒ 判不了' -ForegroundColor Red
    exit 2
  }
  Write-Host '✔ 扬声器已打开（zen_mode=0 ＋ STREAM_MUSIC=150）' -ForegroundColor Green
} else {
  Write-Host '前提   : 扬声器有声 ✔'
}

# ============================================================================
# 清日志 → 冷启 → 等大脑起来
# ============================================================================
& adb -s $Device logcat -c | Out-Null;
& adb -s $Device shell am force-stop $Pkg | Out-Null;
Start-Sleep -Seconds 2;
& adb -s $Device shell am start -n "$Pkg/.MainActivity" | Out-Null;

$port = 0;
for ($i = 0; $i -lt 30; $i++) {
  $m = (& adb -s $Device logcat -d | Select-String -Pattern 'Encephalon started on port') | Select-Object -Last 1;
  if ($m -and $m.ToString() -match 'port (\d+)') { $port = [int]$Matches[1]; break };
  Start-Sleep -Seconds 2;
}
if ($port -le 0) { Fail '端脑面端口没起来（logcat 里没有 Encephalon started on port）⇒ ⇒ 这一格判不了' };
Write-Host "端脑面 : $port" -ForegroundColor Cyan;
Start-Sleep -Seconds 12;

# ============================================================================
# A 段 —— App 那一跳（默认腿）
# ============================================================================
$play = if ($NoPlay) { '' } else { 'auto' }
$legA = Run-AppLeg 'default' '' $play;

# ============================================================================
# B 段 —— App 那一跳（显式 llamacpp 腿）
# ============================================================================
$legB = Run-AppLeg 'llamacpp' $LlamaModel $play;

if (-not $legA.ok -and -not $legB.ok) {
  Write-Host '✖ 两腿都没跑成 ⇒ ⇒ App 那一跳这一格判不了' -ForegroundColor Red;
  exit 1;
}

# ============================================================================
# C 段 —— 同一段音频、两个引擎（主机侧打端脑）
# ============================================================================
$sameAudio = '';
if ($legB.ok -and $legB.wav) { $sameAudio = Pull-Wav $legB.wav };
if (-not $SkipHostLegs -and $sameAudio) {
  $tel = 38999;
  & adb -s $Device forward "tcp:$tel" "tcp:$port" | Out-Null;
  $tok = ((& adb -s $Device shell "run-as $Pkg cat files/admin.key") -join '').Trim();
  $shk = ((& adb -s $Device shell "run-as $Pkg cat files/shadow.key") -join '').Trim();
  Write-Host ("钥匙长度 : admin={0} shadow={1}（不打印内容）" -f $tok.Length, $shk.Length);
  $b64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes($sameAudio));
  foreach ($mid in @($SherpaModel, $LlamaModel)) {
    $bodyFile = Join-Path $env:TEMP ("asr_body_" + $mid + ".json");
    $payload = @{ audio = $b64; model = $mid } | ConvertTo-Json -Compress;
    [IO.File]::WriteAllText($bodyFile, $payload, (New-Object System.Text.UTF8Encoding($false)));
    $resp = (& curl.exe -s -m 900 -X POST -H "x-admin-token: $tok" -H "x-shadow-key: $shk" -H 'Content-Type: application/json' --data-binary "@$bodyFile" "http://127.0.0.1:$tel/api/telencephalon/voice/transcribe") -join '';
    Write-Host "同一段音频 · $mid ⇒ $($resp.Substring(0, [Math]::Min(300, $resp.Length)))";
  }
} elseif (-not $SkipHostLegs) {
  Write-Host '⚠ 拿不到 WAV ⇒ ⇒ C 段（同一段音频两腿）判不了' -ForegroundColor Yellow;
}

# ============================================================================
# D 段 —— 与上游 transformers 逐字对照
# ============================================================================
$verdict = $null;
if (-not $SkipUpstream -and $sameAudio) {
  $oracle = Join-Path $PSScriptRoot 'qwen3asr-upstream-oracle.py';
  if (-not (Test-Path -LiteralPath $oracle)) {
    Write-Host "✖ 找不到上游 oracle：$oracle" -ForegroundColor Red;
    exit 2;
  }
  $out = (& python $oracle $sameAudio 2>&1) -join "`n";
  Write-Host '--- 上游 oracle 输出 ---';
  $out -split "`n" | ForEach-Object { Write-Host $_ };
  $upText = '';
  foreach ($line in ($out -split "`n")) {
    if ($line -match '^\[[^\]]*\]\s*(.*)$') { $upText = $Matches[1].Trim() };
  }
  if (-not $upText) {
    Write-Host '✖ 上游 oracle 没给出文本 ⇒ ⇒ 这一格判不了' -ForegroundColor Red;
    exit 2;
  }
  Write-Host '';
  Write-Host '=== 上游逐字对照（真机 llamacpp 腿 vs 上游 transformers）===' -ForegroundColor Cyan;
  $verdict = Compare-Words $legB.text $upText;
} elseif (-not $SkipUpstream) {
  Write-Host '⚠ 拿不到 WAV ⇒ ⇒ 上游对照判不了' -ForegroundColor Yellow;
}

Write-Host '';
if ($legA.ok) { Write-Host "✔ A 段（App 那一跳 · 默认腿）：$($legA.text)" -ForegroundColor Green };
if ($legB.ok) { Write-Host "✔ B 段（App 那一跳 · llamacpp 腿）：$($legB.text)" -ForegroundColor Green };
if ($verdict) {
  if ($verdict.identical) { Write-Host '✔ 上游逐字相同' -ForegroundColor Green }
  else {
    Write-Host '⚠ 上游**不**逐字相同（见上）' -ForegroundColor Yellow;
    if ($Strict) { exit 1 };
  };
};
exit 0
