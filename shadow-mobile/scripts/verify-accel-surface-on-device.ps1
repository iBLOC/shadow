<#
.SYNOPSIS
    在真机上验证「加速中枢面真的在手机上」—— 端脑那三条 accel 路由。

.DESCRIPTION
    这一格**单测测不到**：那三条路由住在端脑的 HTTP 面里 ⇒ ⇒ 端脑在手机上是
    **内嵌**的（neuron 那个 crate 被链进 libencephalon.so）⇒ ⇒ 路由要么在
    那个进程里真的活着，要么不存在 ⇒ ⇒ 只能**真机**验。

    本脚本把整条流程脚本化，六件**缺一不可**的事：
      ① 装 APK（**新编的那份**，里面躺的是刚出包的 .so）；
      ② 起 app ⇒ ⇒ 端脑在**随机端口**上起 HTTP 面（`mobile/mod.rs`：
         「现在它与 `agent_port` 是同一个端口」⇒ ⇒ 手机上只有一个端口）；
      ③ 从 **logcat** 读回那个真实端口（`✅ Encephalon started on port N`）；
      ④ `adb forward` 把那个端口转到本机 ⇒ ⇒ 因为端脑绑的是**回环**，
         外面连不上；
      ⑤ 真的调那三条路由：两条 read（影子锁）＋ 一条 admin（admin token）；
      ⑥ **双保险判成败**：HTTP 读数 ＋ logcat 里的端脑侧日志 ⇒ ⇒ 因为
         「端脑没起来」与「路由不存在」在 HTTP 层长得**一模一样**（都 404）。

    ⚠️ **探针走本机请求，不走设备上的 curl** —— 多数 Android 镜像**没有
    curl**（toybox 不带）⇒ ⇒ 「设备上没有 curl」会长成「路由不在」⇒ ⇒
    所以先 `adb forward`，再由**本机**去打那个转发口。

.PARAMETER DeviceId
    adb 设备号（`adb devices` 里那一列）。

.PARAMETER ApkPath
    APK 路径。默认依次找 gradle 与 flutter 两个出包落点。

.PARAMETER SkipInstall
    只验不装（假定设备上已经是这一份）。

.PARAMETER SelfCheck
    只跑解析判据的离线自检（**不碰设备**）⇒ ⇒ CI 里没真机也能验这些判据。

.EXAMPLE
    pwsh -File shadow-mobile/scripts/verify-accel-surface-on-device.ps1 -DeviceId 192.168.31.193:38049
#>
param(
    [string]$DeviceId = '',
    [string]$ApkPath = '',
    [switch]$SkipInstall,
    [switch]$SelfCheck
)

$ErrorActionPreference = 'Stop'

# ---- 三条路由：**单一真源** --------------------------------------------------
# ⚠️ 自检档与设备面**必须**用同一份字面 ⇒ ⇒ 拼错就 404，而 404 与
#    「端脑没起」同形 ⇒ ⇒ 两处各抄一份必然漂。
$script:AccelRoutes = @(
    '/api/telencephalon/neuron/accel/match',
    '/api/telencephalon/neuron/accel/bench',
    '/api/telencephalon/neuron/accel/bench/run'
)

# ---- 端口解析：自检档与设备面**共用同一个函数** ---------------------------
# ⚠️ 自检必须验**真解析**，不能只验「正则字面还在」⇒ ⇒ 判据与被测
#    是同一段代码，尺子才有牙。
function Get-EncephalonPort([string[]]$Lines) {
    foreach ($line in $Lines) {
        $m = [regex]::Match([string]$line, 'started on port (\d+)')
        if ($m.Success) { return [int]$m.Groups[1].Value }
    }
    return 0
}

# ---- 离线自检档：只验解析判据（不碰设备）------------------------------------
if ($SelfCheck) {
    $fail = 0
    function Check([string]$name, [bool]$ok) {
        if ($ok) { Write-Host "  [PASS] $name" } else { Write-Host "  [FAIL] $name"; $script:fail++ }
    }
    Write-Host '真机探针解析判据自检'

    # ❶ 端口那行日志 —— 用**真 logcat 行**的形状（带时间戳/tag/emoji）
    #    ⇒ ⇒ 正样本要能解出数字，负样本要解不出。
    $good = '12-10 21:33:45.123  9999  9999 I EncephalonRuntime: ✅ Encephalon started on port 45678 (agent surface: 45678)'
    $notNum = '12-10 21:33:45.123  9999  9999 I EncephalonRuntime: ✅ Encephalon started on port N/A (agent surface: N/A)'
    Check '端口日志能解析出数字' ((Get-EncephalonPort @($good)) -eq 45678)
    Check '端口不是数字就不认（不硬编）' ((Get-EncephalonPort @($notNum)) -eq 0)
    Check '没有那行就不认' ((Get-EncephalonPort @('some unrelated log line')) -eq 0)

    # ❷ 三条路由的路径
    $bad = @($script:AccelRoutes | Where-Object { $_ -notlike '/api/telencephalon/neuron/accel*' }).Count
    Check '三条路由都以 /api/telencephalon/neuron/accel 开头' ($bad -eq 0)
    Check '正好三条' ($script:AccelRoutes.Count -eq 3)

    # ❸ admin 那条是 POST 且要钥匙
    Check 'bench/run 是 POST 那一路' ($script:AccelRoutes[2] -like '*/run')

    if ($fail -gt 0) { Write-Host "`nFAIL: $fail 条"; exit 1 }
    Write-Host "`nOK —— 自检全绿"
    exit 0
}

# ---- 设备面 ------------------------------------------------------------------
$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
if (-not $ApkPath) {
    $candidates = @(
        (Join-Path $repo 'shadow-mobile\build\app\outputs\flutter-apk\app-debug.apk'),
        (Join-Path $repo 'shadow-mobile\build\app\outputs\apk\debug\app-debug.apk')
    )
    $ApkPath = ($candidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1)
}
if (-not $ApkPath -or -not (Test-Path -LiteralPath $ApkPath)) {
    Write-Host '❌ 找不到 APK（先出包：shadow-mobile/android 下 gradlew :app:assembleDebug）'
    exit 2
}

$adb = Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools\adb.exe'
if (-not (Test-Path -LiteralPath $adb)) { Write-Host '❌ 没有 adb'; exit 2 }

if (-not $DeviceId) {
    $first = (& $adb devices | Select-Object -Skip 1 | Where-Object { $_ -match '\sdevice$' } | Select-Object -First 1)
    if (-not $first) { Write-Host '❌ 没有设备'; exit 2 }
    $DeviceId = ($first -split '\s+')[0]
}
Write-Host "device : $DeviceId"
Write-Host "apk    : $ApkPath"

if (-not $SkipInstall) {
    Write-Host '==> 装 APK'
    & $adb -s $DeviceId install -r -d $ApkPath
    if ($LASTEXITCODE -ne 0) { Write-Host '❌ 装不上'; exit 1 }
}

Write-Host '==> 起 app（端脑会在随机端口上起 HTTP 面）'
& $adb -s $DeviceId logcat -c
& $adb -s $DeviceId shell am force-stop com.ibloc.shadow
& $adb -s $DeviceId shell monkey -p com.ibloc.shadow -c android.intent.category.LAUNCHER 1 | Out-Null

$port = 0
for ($i = 0; $i -lt 60; $i++) {
    $logs = & $adb -s $DeviceId logcat -d -s EncephalonRuntime:* 2>&1
    $port = Get-EncephalonPort $logs
    if ($port -gt 0) { break }
    Start-Sleep -Seconds 2
}
if ($port -le 0) {
    Write-Host '❌ 60 轮内没读到端脑端口 ⇒ ⇒ 端脑没起来（或 .so 是旧的）⇒ ⇒ 判不了'
    & $adb -s $DeviceId logcat -d -s EncephalonRuntime:* 2>&1 | Select-Object -Last 30
    exit 2
}
Write-Host "port   : $port"

Write-Host '==> forward 到本机'
& $adb -s $DeviceId forward tcp:$port tcp:$port | Out-Null

function Probe([string]$Method, [string]$Path, [hashtable]$Headers, [string]$Body = '') {
    $params = @{
        Uri         = "http://127.0.0.1:$port$Path"
        Method      = $Method
        TimeoutSec  = 120
        UseBasicParsing = $true
        ErrorAction = 'Stop'
    }
    foreach ($k in $Headers.Keys) { $params[$k] = $Headers[$k] }
    if ($Body) { $params['Body'] = $Body; $params['ContentType'] = 'application/json' }
    try {
        $resp = Invoke-WebRequest @params
        return [pscustomobject]@{ Code = [int]$resp.StatusCode; Body = [string]$resp.Content }
    } catch {
        $code = 0
        if ($_.Exception.Response) { $code = [int]$_.Exception.Response.StatusCode }
        return [pscustomobject]@{ Code = $code; Body = $_.Exception.Message }
    }
}

$fail = 0
function Check([string]$name, [bool]$ok, [string]$detail) {
    if ($ok) { Write-Host "  [PASS] $name（$detail）" } else { Write-Host "  [FAIL] $name（$detail）"; $script:fail++ }
}

# ❶ 两条 read：带影子锁 ⇒ 200 才算路由在
$shadow = @{ 'x-shadow-key' = 'device-probe-shadow-key' }
$admin  = @{ 'x-admin-token' = 'device-probe-admin-token' }
$c1 = Probe 'GET' $script:AccelRoutes[0] $shadow
Check 'accel/match 路由存在' ($c1.Code -eq 200) "HTTP $($c1.Code)"
$c2 = Probe 'GET' $script:AccelRoutes[1] $shadow
Check 'accel/bench 路由存在' ($c2.Code -eq 200) "HTTP $($c2.Code)"

# ❷ 不带钥匙 ⇒ 读门应当拒绝 ⇒ ⇒ 门在守，不是敞开
$c0 = Probe 'GET' $script:AccelRoutes[0] @{}
Check 'accel/match 不带钥匙被读门挡住' ($c0.Code -eq 401 -or $c0.Code -eq 403) "HTTP $($c0.Code)"

# ❸ admin 那条：带 admin token ⇒ ⇒ 404 才算「不在」
#    （500/502 ＝ 路由在，但那一格自己失败 ⇒ ⇒ 那是另一条真读数）
$c3 = Probe 'POST' $script:AccelRoutes[2] $admin '{}'
Check 'accel/bench/run 路由存在' ($c3.Code -ne 404 -and $c3.Code -ne 405) "HTTP $($c3.Code)"

Write-Host ''
Write-Host '==> 端脑侧日志（双保险：路由存在 ⇒ ⇒ 端脑确实在处理）'
$tail = & $adb -s $DeviceId logcat -d 2>&1 | Select-String -Pattern 'accel|Accel' | Select-Object -Last 15
if ($tail) { $tail | ForEach-Object { '  ' + $_.Line } } else { Write-Host '  （无 accel 相关日志行 ⇒ ⇒ 记一笔，不据此判红）' }

if ($fail -gt 0) { Write-Host "`nFAIL: $fail 条"; exit 1 }
Write-Host "`nOK —— 三条路由在真机上都在"
exit 0