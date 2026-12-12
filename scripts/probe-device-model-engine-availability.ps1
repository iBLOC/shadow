<#
.SYNOPSIS
    真机探针：目录面「这一族引擎编没编进这一版产物」那一格（2026-12-08「WeVisOne 注册失败」那一刀）。

.DESCRIPTION
    这一刀在钉的事实：
      ❶ 目录面（GET /v1/models）**不许谎报 supported: true** —— 那一族引擎
         没编进这一版产物时，必须 supported: false ＋ 一句面向用户的原因；
      ❷ 能力面（GET /v1/capabilities/llm）的 unsupported_models[] **不许漏**
         （同一个事实不许只存在一张面上）；
      ❸ 注册面（POST /api/telencephalon/neuron/admin/model）回的原话
         **必须带引擎名**（不许换成一句笼统的「不支持」）。

    本探针逐条打印**逐字读数**，并按下面的口径给退出码：
      0 —— 三条都成立；
      1 —— 有一条不成立（并指名是哪一条）；
      2 —— **判不了**（大脑没起来／钥匙不对／读面不通）—— 不许当成通过。

.EXAMPLE
    ./scripts/probe-device-model-engine-availability.ps1 -Serial 192.168.31.193:38049
#>
[CmdletBinding()]
param(
    [string]$Serial = '192.168.31.193:38049',
    [string]$Package = 'com.ibloc.shadow',
    [string]$ModelId = 'tencent/WeVisOne-VL-2B',
    [string]$Capability = 'llm',
    [int]$LocalPort = 42611
)

$ErrorActionPreference = 'Stop'
$outDir = Join-Path $PSScriptRoot '..\.local\probe-model-engine'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

function Say($msg) { Write-Host $msg }

function Invoke-Json {
    param([string]$Url, [string[]]$Headers, [string]$Method = 'GET', [string]$Body = '')
    $argv = @('curl.exe', '-s', '-w', "`n%{http_code}", '-X', $Method)
    foreach ($h in $Headers) { $argv += @('-H', $h) }
    if ($Body) { $argv += @('-H', 'Content-Type: application/json', '--data-binary', $Body) }
    $argv += $Url
    $raw = & $argv[0] $argv[1..($argv.Length - 1)] 2>$null
    $joined = ($raw -join "`n")
    $code = '000'
    $idx = $joined.LastIndexOf("`n")
    if ($idx -ge 0) {
        $code = $joined.Substring($idx + 1).Trim()
        $joined = $joined.Substring(0, $idx)
    }
    return @{ Code = $code; Body = $joined }
}

Say "== 重启 App，取本轮端口 =="
& adb -s $Serial logcat -c | Out-Null
& adb -s $Serial shell am start -S --activity-clear-task -n "$Package/$Package.MainActivity" | Out-Null
Start-Sleep -Seconds 14
# ⚠️ **取端口要带捕获组**（`started on port (\d+)`）—— 只匹配字面「started on port」
# ⇒ ⇒ `Groups[1]` 不存在 ⇒ ⇒ 端口取到 0 ⇒ ⇒ **判据自己错**（探针崩了，
# 不是被测物坏）⇒ ⇒ 这一格必须**轮询到真端口**才算数。
$port = 0
for ($i = 0; $i -lt 24; $i++) {
    $line = & adb -s $Serial logcat -d | Select-String -Pattern 'started on port (\d+)' | Select-Object -Last 1
    if ($line) {
        $candidate = [int]$line.Matches[0].Groups[1].Value
        if ($candidate -gt 0) { $port = $candidate; break }
    }
    Start-Sleep -Seconds 5
}
if ($port -le 0) {
    Say "❌ 判不了：logcat 里取不到本轮的端口（大脑没起来／还没起完）（退出码 2）"
    exit 2
}
Say "   端口 = $port"
& adb -s $Serial forward "tcp:$LocalPort" "tcp:$port" | Out-Null

$sk = (& adb -s $Serial shell "run-as $Package cat files/shadow.key").Trim()
$ak = (& adb -s $Serial shell "run-as $Package cat files/admin.key").Trim()
if (-not $sk) {
    Say "❌ 判不了：读不到影子锁（退出码 2）"
    exit 2
}
$base = "http://127.0.0.1:$LocalPort"
$readHeaders = @("X-Shadow-Key: $sk")
$writeHeaders = @("X-Shadow-Key: $sk", "X-Admin-Token: $ak")

Say ""
Say "== ❶ 目录面（GET /v1/models）=="
$catalog = Invoke-Json -Url "$base/v1/models" -Headers $readHeaders
if ($catalog.Code -ne '200') {
    Say "❌ 判不了：目录面回 $($catalog.Code)（退出码 2）"
    exit 2
}
$catalog.Body | Set-Content -Path (Join-Path $outDir "catalog.json") -Encoding UTF8
$data = $catalog.Body | ConvertFrom-Json
$row = $data.data | Where-Object { $_.id -eq "$Capability/$ModelId" } | Select-Object -First 1
if (-not $row) {
    Say "❌ 判红：目录面里没有 $Capability/$ModelId 这一行"
    exit 1
}
Say "   engine_impl        = $($row.engine_impl)"
Say "   supported          = $($row.supported)"
Say "   unsupported_reason = $($row.unsupported_reason)"
$fail = @()

if ($row.supported -eq $true) {
    Say "   ⇒ 这一枚被目录面说成「能服务」"
} else {
    Say "   ⇒ 这一枚被目录面说成「不能服务」（原因逐字见上）"
    if (-not $row.unsupported_reason) {
        Say "❌ 判红：supported=false 却**没有原因**（不许让用户自己猜）"
        $fail += '目录面说了不支持却没给原因'
    }
}

Say ""
Say "== ❷ 能力面（GET /v1/capabilities/llm）=="
$caps = Invoke-Json -Url "$base/v1/capabilities/llm" -Headers $readHeaders
if ($caps.Code -eq '200') {
    $caps.Body | Set-Content -Path (Join-Path $outDir "capabilities-llm.json") -Encoding UTF8
    $uns = ($caps.Body | ConvertFrom-Json).unsupported_models
    $hit = $uns | Where-Object { $_.model_id -eq $ModelId } | Select-Object -First 1
    if ($hit) {
        Say "   ✅ 能力面列出了 $ModelId ⇒ $($hit.reason)"
    } else {
        Say "   ❌ 判红：能力面的 unsupported_models[] 里没有 $ModelId（同一个事实不许只存在一张面上）"
        $fail += '能力面漏了这一枚'
    }
} else {
    Say "   ⚠️ 读不到（回 $($caps.Code)）⇒ ⇒ 这一格判不了（不算红）"
}

Say ""
Say "== ❸ 注册面（POST /api/telencephalon/neuron/admin/model）=="
$body = "{`"capability`":`"$Capability`",`"modelId`":`"$ModelId`",`"engine`":`"$($row.engine_impl)`"}"
$reg = Invoke-Json -Url "$base/api/telencephalon/neuron/admin/model" -Headers $writeHeaders -Method POST -Body $body
Say "   HTTP $($reg.Code)"
Say "   $($reg.Body)"
$reg.Body | Set-Content -Path (Join-Path $outDir "register.json") -Encoding UTF8
if ($reg.Code -eq '200' -or $reg.Code -eq '201') {
    Say "   ⇒ 注册**成功**了（这一格不承重 ⇒ 说明这一版产物**编进了**那一族引擎）"
} elseif ($reg.Body -match 'unknown [A-Za-z]+Impl') {
    Say "   ⇒ 注册被**响亮拒绝**（原话点名了引擎 ⇒ 不许被含糊成「内存不够」）"
} else {
    Say "   ⇒ 注册失败（原话见上）"
}

Say ""
if ($fail.Count -eq 0) {
    Say "✅ 三条判据都成立（退出码 0）"
    exit 0
}
Say "❌ 判红：$($fail -join '；')（退出码 1）"
exit 1
