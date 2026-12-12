<#
.SYNOPSIS
    在真机上跑「加速中枢面」那条 instrumentation 判据。

.DESCRIPTION
    这一格要证的是：**端脑那三条 accel 路由在手机这个进程里真的活着**。

    端脑在手机上是**内嵌**的（neuron 被链进 libencephalon.so）⇒ ⇒ 路由要么在
    那个进程里真的听着，要么不存在 ⇒ ⇒ 单测测不到，只能真机验。

    为什么走 instrumentation 而不是「装 APK ＋ 起 app ＋ 读 logcat」：
    ① 起 app 那条路要 Flutter 引擎 ⇒ ⇒ 要 Dart 编得过 ⇒ ⇒ 兄弟在飞面的
       `map_screen.dart`（引用了 arb 里还没有的 l10n 键）今天挡着 ⇒ ⇒
       那条路今天拿不到 APK；
    ② instrumentation 跑在**同一个 app 进程**里 ⇒ ⇒ 直接调 JNI 起端脑 ⇒ ⇒
       **不需要 Flutter 引擎、不需要 Dart** ⇒ ⇒ 于是它测的仍然是同一件事：
       端脑在这个手机进程里起了 HTTP 面，三条路由在。

    判据在 `android/app/src/androidTest/kotlin/com/ibloc/shadow/
    AccelSurfaceDeviceTest.kt`（新建文件；依赖与 runner 由 `.local/` 下的
    一次性 init-script 注入 ⇒ ⇒ **仓内共享文件一行没改**）。

.PARAMETER DeviceId
    adb 设备号（`adb devices` 里那一列）。默认取第一台。

.PARAMETER ApkPath
    app APK 路径（默认 build/app/outputs/apk/debug/app-debug.apk）。

.PARAMETER TestApkPath
    androidTest APK 路径（默认 build/app/outputs/apk/androidTest/debug/
    app-debug-androidTest.apk）。

.PARAMETER SkipInstall
    只跑不装。

.EXAMPLE
    pwsh -File shadow-mobile/scripts/run-accel-instrumentation-on-device.ps1 -DeviceId 192.168.31.193:38049
#>
param(
    [string]$DeviceId = '',
    [string]$ApkPath = '',
    [string]$TestApkPath = '',
    [switch]$SkipInstall
)

$ErrorActionPreference = 'Stop'

$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$outDir = Join-Path $repo 'shadow-mobile\build\app\outputs\apk'
if (-not $ApkPath) { $ApkPath = Join-Path $outDir 'debug\app-debug.apk' }
if (-not $TestApkPath) { $TestApkPath = Join-Path $outDir 'androidTest\debug\app-debug-androidTest.apk' }

$adb = Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools\adb.exe'
if (-not (Test-Path -LiteralPath $adb)) { Write-Host '❌ 没有 adb'; exit 2 }

if (-not $DeviceId) {
    $first = (& $adb devices | Select-Object -Skip 1 | Where-Object { $_ -match '\sdevice$' } | Select-Object -First 1)
    if (-not $first) { Write-Host '❌ 没有设备'; exit 2 }
    $DeviceId = ($first -split '\s+')[0]
}
Write-Host "device : $DeviceId"
Write-Host "apk    : $ApkPath"
Write-Host "testApk: $TestApkPath"

foreach ($p in @($ApkPath, $TestApkPath)) {
    if (-not (Test-Path -LiteralPath $p)) { Write-Host "❌ 不在：$p"; exit 2 }
}

if (-not $SkipInstall) {
    Write-Host '==> 装 app APK（含新出的 libencephalon.so）'
    & $adb -s $DeviceId install -r -d $ApkPath
    if ($LASTEXITCODE -ne 0) { Write-Host '❌ app APK 装不上'; exit 1 }
    Write-Host '==> 装 androidTest APK'
    & $adb -s $DeviceId install -r -d $TestApkPath
    if ($LASTEXITCODE -ne 0) { Write-Host '❌ androidTest APK 装不上'; exit 1 }
}

Write-Host '==> 清日志并跑判据'
& $adb -s $DeviceId logcat -c
$run = & $adb -s $DeviceId shell am instrument -w `
    -e class com.ibloc.shadow.AccelSurfaceDeviceTest `
    com.ibloc.shadow.test/androidx.test.runner.AndroidJUnitRunner 2>&1
$run | ForEach-Object { Write-Host $_ }

Write-Host ''
Write-Host '==> 端脑侧关键日志（双保险：HTTP 读数 ＋ 端脑自己的日志）'
$tail = & $adb -s $DeviceId logcat -d 2>&1 | Select-String -Pattern 'EncephalonRuntime|AccelSurfaceDeviceTest|accel' | Select-Object -Last 25
if ($tail) { $tail | ForEach-Object { '  ' + $_.Line } } else { Write-Host '  （无相关日志行）' }

$text = ($run | Out-String)
if ($text -match 'OK \(1 test\)' -or $text -match 'OK \(\d+ tests?\)') {
    Write-Host "`nOK —— 真机判据全绿"
    exit 0
}
Write-Host "`nFAIL —— 真机判据红（上面是原话）"
exit 1