<#
.SYNOPSIS
    在真机上跑「跑一遍 benchmark ⇒ ⇒ 落盘 ⇒ ⇒ 下次读得到」那一格。

.DESCRIPTION
    这一格要证的是：**用户跑一遍 benchmark 之后，那份读数真的落在盘上，而且
    下一次读得到**（同一进程换个读法读得到 ⇒ ⇒ 跨进程、跨重启自然也读得到 ⇒ ⇒
    「一次 benchmark 的价值不该随进程一起消失」这句话在真机上成立）。

    判据在 `android/app/src/androidTest/kotlin/com/ibloc/shadow/
    AccelSurfaceDeviceTest.kt` 的 `benchCellRunsLandsAndIsReadBackOnDevice`。

    为什么**先放权重再跑判据**：端脑一启动就**扫描模型库并注册** ⇒ ⇒ 权重不在
    盘上，注册面压根看不到这一枚模型 ⇒ ⇒ 「注册」那一格必红 ⇒ ⇒ 前置必须先把
    权重放到位（而不是让判据去猜）。

    为什么用「shell 读 → 管道 → 以 app 的 uid 写」而不是 `adb push` 进 app 的
    私有目录：`adb push` 是以 **shell** 身份写的 ⇒ ⇒ 写不进 app 的私有目录；
    `/data/local/tmp` 的权限是 0771（shell 组）⇒ ⇒ app 的 uid 读不到 ⇒ ⇒ 唯一
    稳的一条是让 shell 读、再以 app 的 uid 写（`run-as` + `dd of=`）。

.PARAMETER DeviceId
    adb 设备号（`adb devices` 里那一列）。默认取第一台。

.PARAMETER ModelFile
    要放到手机上的那枚 GGUF 权重。默认取 `shadow-mobile/.local/models/<ModelId>.gguf`。

.PARAMETER ModelId
    模型 id（**必须与设备上的目录名一致** —— 那就是注册面看到的 id）。

.PARAMETER SkipStage
    权重已经在设备上时用这个（只跑判据，不重放权重）。

.EXAMPLE
    pwsh -File shadow-mobile/scripts/run-bench-cell-on-device.ps1 -DeviceId 192.168.31.193:38049
#>
param(
    [string]$DeviceId = '',
    [string]$ModelFile = '',
    [string]$ModelId = 'qwen2.5-0.5b-instruct-q4_k_m',
    [switch]$SkipStage
)

$ErrorActionPreference = 'Stop'

$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$adb = Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools\adb.exe'
if (-not (Test-Path -LiteralPath $adb)) { Write-Host '❌ 没有 adb'; exit 2 }

if (-not $DeviceId) {
    $first = (& $adb devices | Select-Object -Skip 1 | Where-Object { $_ -match '\sdevice$' } | Select-Object -First 1)
    if (-not $first) { Write-Host '❌ 没有设备'; exit 2 }
    $DeviceId = ($first -split '\s+')[0]
}
Write-Host "device : $DeviceId"
Write-Host "model  : $ModelId"

if (-not $ModelFile) {
    $ModelFile = Join-Path $repo ".local\models\$ModelId.gguf"
}
if (-not (Test-Path -LiteralPath $ModelFile)) { Write-Host "❌ 权重不在：$ModelFile"; exit 2 }
$size = (Get-Item -LiteralPath $ModelFile).Length
Write-Host ("weight : {0} ({1:N1} MB)" -f $ModelFile, ($size / 1MB))

if (-not $SkipStage) {
    Write-Host '==> 放到设备上（app 私有目录的 models/llamacpp/<id>/model.gguf）'
    & $adb -s $DeviceId push $ModelFile "/data/local/tmp/$ModelId.gguf"
    if ($LASTEXITCODE -ne 0) { Write-Host '❌ 权重推不上设备'; exit 1 }
    & $adb -s $DeviceId shell "run-as com.ibloc.shadow mkdir -p files/models/llamacpp/$ModelId"
    if ($LASTEXITCODE -ne 0) { Write-Host '❌ 建目录失败'; exit 1 }
    & $adb -s $DeviceId shell "cat /data/local/tmp/$ModelId.gguf | run-as com.ibloc.shadow dd of=files/models/llamacpp/$ModelId/model.gguf"
    if ($LASTEXITCODE -ne 0) { Write-Host '❌ 权重写不进 app 私有目录'; exit 1 }
    & $adb -s $DeviceId shell "run-as com.ibloc.shadow ls -l files/models/llamacpp/$ModelId"
    $remote = (& $adb -s $DeviceId shell "run-as com.ibloc.shadow stat -c %s files/models/llamacpp/$ModelId/model.gguf").Trim()
    Write-Host "on device: $remote bytes（本地 $size bytes）"
    if ([int64]$remote -ne [int64]$size) { Write-Host 
❌ 设备上的权重大小对不上
; exit 1 }
}

Write-Host '==> 跑真机判据（装 APK → 跑 instrumentation）'
& pwsh -NoProfile -File (Join-Path $PSScriptRoot 'run-accel-instrumentation-on-device.ps1') -DeviceId $DeviceId
$code = $LASTEXITCODE

Write-Host ''
Write-Host '==> 双保险：宿主侧直接读盘上那份落盘'
& $adb -s $DeviceId shell "run-as com.ibloc.shadow cat files/neuron/bench.json"
Write-Host ''
exit $code
