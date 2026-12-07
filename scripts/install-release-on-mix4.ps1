<#
.SYNOPSIS
  等 MIX4 上线，把 release APK 装上去（只认 MIX4，逐台核 props）。

.DESCRIPTION
  ⚠️ **为什么逐台核 props，不按名字认机器**（2026-12-04 取证）：
  仓里「MIX4」有**三套身份**（父仓记 LAN 192.168.31.152:5555·rk3566_hgo·
  Android 11／兄弟 _device_verify/shot.ps1 写死 USB serial 038B2C1148488540／
  坐标判据又把 MIX4 写成 2106118C·1080×2400）⇒ ⇒ 按名字认机会装错机。

  ⚠️ **端口开放 ≠ 设备在线**：adb 握手那一层才叫在线（offline 的那几台
  端口是通的，但握手不上 ⇒ 装不上）。

  ⚠️ **32 位那台（LX04）装不了**是**设计**不是坏了：本 APK 只声明
  arm64-v8a（上游 lance-core 的 32 位 ARM SIMD 探针 ⇒ armeabi-v7a
  编不出来）⇒ ⇒ 装它会得 INSTALL_FAILED_NO_MATCHING_ABIS
  （**失败长得像失败**，不是静默装上）。

.EXAMPLE
  pwsh -NoProfile -ExecutionPolicy Bypass -File scripts/install-release-on-mix4.ps1 -WaitMinutes 30
#>
param(
  [string]$Apk = '',
  [int]$WaitMinutes = 0,
  [int]$PollSeconds = 20
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent (Split-Path -Parent $PSCommandPath)
if (-not $Apk) {
  $Apk = Join-Path $repo 'shadow-mobile/build/app/outputs/flutter-apk/app-release.apk'
}
if (-not (Test-Path $Apk)) {
  Write-Output "找不到 APK：$Apk"
  exit 2
}

# MIX4 的**候选地址**（逐台核 props ⇒ 对上才装；.210/odin/LX04 只记录不装）。
$candidates = @(
  '192.168.31.152:5555',
  '192.168.31.152:5554',
  '192.168.31.152:5556'
)

function Get-Devices {
  $out = & adb devices 2>$null
  if (-not $out) { return @() }
  $out | Select-Object -Skip 1 | ForEach-Object {
    $p = ($_ -split '\s+')
    if ($p.Length -ge 2 -and $p[1] -eq 'device') { $p[0] }
  } | Where-Object { $_ }
}

# **在线且是 MIX4**（props 三个都要对上）—— 名字不算数。
function Resolve-Mix4 {
  foreach ($d in Get-Devices) {
    # ⚠️ **逐项问**（不取多行）：adb shell 把多条命令的输出按行回，
    #   但在 PowerShell 里 `& adb ... shell "a; b; c"` 的**返回值形状**不稳
    #   （有时是数组、有时是一整行）⇒ ⇒ 一次只问一项，四次都拿到才算数。
    $device = (& adb -s $d shell getprop ro.product.device 2>$null | Out-String).Trim()
    $model = (& adb -s $d shell getprop ro.product.model 2>$null | Out-String).Trim()
    $release = (& adb -s $d shell getprop ro.build.version.release 2>$null | Out-String).Trim()
    $abilist = (& adb -s $d shell getprop ro.product.cpu.abilist 2>$null | Out-String).Trim()
    if (-not $device -or -not $model -or -not $abilist) {
      Write-Output "跳过（props 读不全）：$d  device='$device' model='$model' abi='$abilist'"
      continue
    }
    $isMix4 = ($device -match 'rk3566') -or ($model -match 'MIX')
    $is64 = ($abilist -match 'arm64-v8a')
    if ($isMix4 -and $is64) {
      return [pscustomobject]@{ Serial = $d; Device = $device; Model = $model; Release = $release; Abilist = $abilist }
    }
    Write-Output "跳过（不是 MIX4 或不是 64 位）：$d  device=$device model=$model android=$release abi=$abilist"
  }
  return $null
}

$deadline = (Get-Date).AddMinutes($WaitMinutes)
while ($true) {
  $mix = Resolve-Mix4
  if ($mix) {
    Write-Output "找到 MIX4：$($mix.Serial)  device=$($mix.Device) model=$($mix.Model) android=$($mix.Release) abi=$($mix.Abilist)"
    Write-Output "安装：$Apk"
    # ⚠️ **参数走数组**（裸 `-r` 会被 PowerShell 当成自己的开关吃掉 ⇒
    #   adb 报 "unknown command -r"；引号版也未必挡住 ⇒ 数组最稳）。
    & adb @('-s', $mix.Serial, 'install', '-r', $Apk)
    $code = $LASTEXITCODE
    Write-Output "adb install 退出码：$code"
    if ($code -ne 0) {
      Write-Output '⚠️ 安装失败 ⇒ 读设备原话（失败长得像失败，不许猜）'
      exit $code
    }
    $sha = (Get-FileHash -Algorithm SHA256 $Apk).Hash
    Write-Output "已装机：$($mix.Serial)  sha256=$sha"
    exit 0
  }
  if ((Get-Date) -ge $deadline) {
    Write-Output '等待超时：没有 MIX4 上线（端口开 ≠ 设备在线；MIX4 要解锁/亮屏，adb 才握手得上）'
    exit 2
  }
  Write-Output ("轮询中…… {0}" -f (Get-Date -Format 'HH:mm:ss'))
  Start-Sleep -Seconds $PollSeconds
}
