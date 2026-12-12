<#
.SYNOPSIS
    在真机上验「组件级目录键那条路」—— 退出码即结论。

.DESCRIPTION
    这一格量的是：**端脑今天真发的那份形状**（组件级**裸** `catalogId`）
    ⇒ ⇒ 官方 A2UI SDK（0.10.0）在**真设备**上把 `TaskCard` **真的画出来**。

    ## 为什么要有这条（进程内 widget 测试证不了的那一格）

    ⚠️ 进程内 widget 测试跑在 **800×600／dpr 1.0** 的测试视口里
      ⇒ ⇒ 「面在真机屏幕上画出来了」那一格（真字体／真像素／真分辨率）
      **没被量过** ⇒ ⇒ 而通知面那一族走的是**面级**目录
      ⇒ ⇒ **不覆盖**组件级覆盖 ⇒ ⇒ 端脑真正在用的那条路
      （`component.insert("catalogId", ...)`）**今天零真机读数**。

    ## 为什么用 `flutter drive` 而不是 `flutter test -d`

    ⚠️ `flutter test -d` 的 host 端会**无条件**
      `streamListen('integration_test.VmServiceProxyGoldenFileComparator')`
      ⇒ ⇒ 那条流只有 app 侧真 postEvent 过才存在 ⇒ ⇒ 不比对 golden 图时
      它**从来不存在** ⇒ ⇒ VM 拒：`streamListen: invalid 'streamId' parameter`
      ⇒ ⇒ flutter_tools 那个调用**既没 await 也没 try/catch** ⇒ ⇒ 未捕获的
      异步错误 ⇒ ⇒ 被记成「loading 那个伪用例失败」⇒ ⇒ **整次退出码非 0**，
      哪怕真用例全过 ⇒ ⇒ **失败长得像成功**。

    ⇒ ⇒ `flutter drive` 走主机侧驱动 + app 侧 `ext.integration_test` 回调
      ⇒ ⇒ 压根不碰那条 golden 监听 ⇒ ⇒ 退出码由**驱动脚本自己**判。

    ## 退出码为什么可信（fail-closed）

    ⚠️ 官方的 `integrationDriver()` 按 `response.allTestsPassed` 判成败
      ⇒ ⇒ 那个值**只收 `testWidgets` 的失败** ⇒ ⇒ 我们这些普通
      `test()` 的失败它**看不见** ⇒ ⇒ 「用例红了、驱动说全过、退出码 0」。

    ⇒ ⇒ 这里只用 app 侧**自己报的**结论（`reportData['shadow_verdict']`）
      ⇒ ⇒ **没有结论一律判失败** ⇒ ⇒ 双保险：驱动退出码 ＋ 扫一遍日志里
      那行 `--- VERDICT ---`。

.PARAMETER DeviceId
    adb 设备号（`adb devices` 里那一列）。

.PARAMETER TimeoutSeconds
    整次运行的上限（构建 ＋ 安装 ＋ 用例）。

.PARAMETER SelfCheck
    只跑解析判据的离线自检（**不碰设备**）⇒ ⇒ CI 里没真机也能验这些判据。

.EXAMPLE
    pwsh -File shadow-mobile/scripts/verify-a2ui-catalog-on-device.ps1 -DeviceId 192.168.31.193:38049
#>
param(
    [string]$DeviceId = '',
    [int]$TimeoutSeconds = 1200,
    [switch]$SelfCheck
)

$ErrorActionPreference = 'Stop'

# ── 日志里那行结论长什么样 ───────────────────────────────────────
# ⚠️ **只认 app 侧自己报的那行** ⇒ ⇒ 官方驱动的「All tests passed.」
#    **不作为依据**（它对普通 `test()` 的失败是瞎的）。
function Get-VerdictFromLog {
    param([string]$LogText)
    $m = [regex]::Matches($LogText, '--- VERDICT --- (PASS|FAIL)');
    if ($m.Count -eq 0) { return 'NONE' }
    return $m[$m.Count - 1].Groups[1].Value
}

# ── 设备锁屏那格：装机前必须知道 ────────────────────────────────
# ⚠️ **锁着的设备装不上** ⇒ ⇒ MIUI 的「继续安装」弹窗弹不到前台 ⇒ ⇒
#    `adb install` 与 `pm install` **两条路**都报
#    `INSTALL_FAILED_USER_RESTRICTED` ⇒ ⇒ 而那**看着像「网络慢」**。
function Get-DeviceScreenState {
    param([string]$Id)
    $wake = ((& adb -s $Id shell dumpsys power 2>$null) -join "`n")
    $wakeLine = (($wake -split "`n") | Where-Object { $_ -match 'mWakefulness=' } | Select-Object -First 1)
    $win = ((& adb -s $Id shell dumpsys window 2>$null) -join "`n")
    $lockLine = (($win -split "`n") | Where-Object { $_ -match 'mShowingLockscreen=' } | Select-Object -First 1)
    return @{ Wake = $wakeLine; Lock = $lockLine }
}

# ── 自检（离线，零设备依赖）──────────────────────────────────────
if ($SelfCheck) {
    $cases = @(
        @{ Name = 'PASS 行'; Text = '--- VERDICT --- PASS failures=[]'; Want = 'PASS' },
        @{ Name = 'FAIL 行'; Text = '--- VERDICT --- FAIL failures=[组件级目录键那格：xxx]'; Want = 'FAIL' },
        @{ Name = '没有结论'; Text = 'All tests passed.'; Want = 'NONE' },
        @{ Name = '最后一行说了算'; Text = "--- VERDICT --- FAIL failures=[a]`n--- VERDICT --- PASS failures=[]"; Want = 'PASS' }
    )
    $bad = 0
    foreach ($c in $cases) {
        $got = Get-VerdictFromLog -LogText $c.Text
        $ok = ($got -eq $c.Want)
        if (-not $ok) { $bad++ }
        $mark = 'FAIL'; if ($ok) { $mark = 'PASS' }
        Write-Host ("  [{0}] {1}（要 {2}，实得 {3}）" -f $mark, $c.Name, $c.Want, $got)
    }
    Write-Host ("判据自检：{0}/{1}" -f ($cases.Count - $bad), $cases.Count)
    if ($bad -gt 0) { exit 1 }
    Write-Host "✅ 自检通过"
    exit 0
}

# ── 设备 ────────────────────────────────────────────────────────
if ([string]::IsNullOrWhiteSpace($DeviceId)) {
    $devices = @(& adb devices | Select-Object -Skip 1 | Where-Object { $_ -match '\s+device$' } | ForEach-Object { ($_ -split '\s+')[0] })
    if ($devices.Count -ne 1) {
        Write-Error "需要 -DeviceId：当前在线设备 $($devices.Count) 台（$($devices -join ', ')）"
        exit 2
    }
    $DeviceId = $devices[0]
}

Write-Host "== 设备：$DeviceId =="

# ── 锁屏那格：先说清，再跑 ──────────────────────────────────────
$screen = Get-DeviceScreenState -Id $DeviceId
Write-Host ("== 屏幕状态：wake={0} lock={1} ==" -f $screen.Wake, $screen.Lock)
if ($screen.Lock -match 'mShowingLockscreen=true') {
    Write-Error "设备**锁着** ⇒ ⇒ 装机大概率报 INSTALL_FAILED_USER_RESTRICTED ⇒ ⇒ 请先解锁"
    exit 2
}

# ── 跑 ────────────────────────────────────────────────────────
$mobileRoot = Split-Path -Parent $PSScriptRoot
$logPath = Join-Path ([IO.Path]::GetTempPath()) ("a2ui-catalog-device-" + (Get-Date -Format 'yyyyMMdd-HHmmss') + ".log")

Write-Host "== 起 flutter drive（日志：$logPath）=="

# ── 设备物理屏快照（**并发**抓帧，**辅助**用途）───────────────────
# ⚠️⚠️ **这一组帧不是「本 app 的画面」的证据** —— `flutter drive` 起的 app
#    **可能落在虚拟屏上**（仓里那族 a11y 真机脚本早就记着这一条）⇒ ⇒
#    物理屏上**可能**是别的东西（本次实测：是一个无关的系统设置页）
#    ⇒ ⇒ 所以它**只作设备状态参考**，**不许**当成「A2UI 面画出来了」的证据。
#
# ⚠️ **真正的像素证据** —— app 侧的 `binding.takeScreenshot` 那张 PNG
#    由**主机侧驱动**从回包里取出并**落盘**（`test_driver/…`）⇒ ⇒
#    落在 `build/a2ui-device-screenshots/`。
$shotDir = Join-Path ([IO.Path]::GetTempPath()) ("a2ui-catalog-shots-" + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Force -Path $shotDir | Out-Null
Write-Host "== 抓帧目录：$shotDir =="
$shotJob = Start-ThreadJob -ArgumentList $DeviceId, $shotDir -ScriptBlock {
    param($id, $dir)
    $i = 0
    while ($true) {
        $out = Join-Path $dir ("shot-{0:d3}.png" -f $i)
        try {
            # ⚠️ **二进制安全的抓法** —— `>` 重定向会把 PNG 当**文本**写坏。
            $psi = New-Object System.Diagnostics.ProcessStartInfo
            $psi.FileName = 'adb'
            $psi.Arguments = "-s $id exec-out screencap -p"
            $psi.RedirectStandardOutput = $true
            $psi.UseShellExecute = $false
            $proc = [System.Diagnostics.Process]::Start($psi)
            $ms = New-Object System.IO.MemoryStream
            $proc.StandardOutput.BaseStream.CopyTo($ms)
            $proc.WaitForExit()
            $bytes = $ms.ToArray()
            # ⚠️ **太小的是空白帧** ⇒ ⇒ 丢掉（免得把黑屏当证据）。
            if ($bytes.Length -gt 20000) {
                [IO.File]::WriteAllBytes($out, $bytes)
                $i++
            }
        } catch { }
        Start-Sleep -Milliseconds 1200
    }
}

Push-Location $mobileRoot
try {
    $driveArgs = @(
        'drive',
        '--target=integration_test/a2ui_component_catalog_device_test.dart',
        '--driver=test_driver/a2ui_component_catalog_device_test.dart',
        '-d', $DeviceId,
        '--no-pub'
    )
    & flutter @driveArgs 2>&1 | Tee-Object -FilePath $logPath | Out-Null
    $driveExit = $LASTEXITCODE
} finally {
    Pop-Location
    # ⚠️ **抓帧的线程要收掉** —— 否则它会一直跟到脚本结束。
    if ($shotJob) { Stop-Job $shotJob -ErrorAction SilentlyContinue; Remove-Job $shotJob -Force -ErrorAction SilentlyContinue }
}

# ── 结论：退出码 ＋ 日志双保险 ──────────────────────────────────
$logText = if (Test-Path -LiteralPath $logPath) { Get-Content -LiteralPath $logPath -Raw } else { '' }
$verdict = Get-VerdictFromLog -LogText $logText
Write-Host "== 驱动退出码：$driveExit ｜ app 侧结论：$verdict =="

# ── 抓帧结果（证据）────────────────────────────────────────────
$shots = @(Get-ChildItem -LiteralPath $shotDir -Filter '*.png' -ErrorAction SilentlyContinue | Sort-Object Name)
Write-Host ("== 设备物理屏快照：{0} 帧（{1}）—— ⚠️ **可能不是本 app 的画面**（虚拟屏）==" -f $shots.Count, $shotDir)
$pngDir = Join-Path $mobileRoot 'build/a2ui-device-screenshots'
if (Test-Path -LiteralPath $pngDir) {
    $pngs = @(Get-ChildItem -LiteralPath $pngDir -Filter '*.png' -ErrorAction SilentlyContinue)
    Write-Host ("== 像素证据（驱动落盘）：{0} 张（{1}）==" -f $pngs.Count, $pngDir)
    $pngs | Select-Object -First 5 | ForEach-Object { Write-Host ("  " + $_.Name + "  " + $_.Length + " 字节") }
} else {
    Write-Host '⚠️ 像素证据目录不存在 ⇒ ⇒ 这一轮没有 PNG 落盘'
}

Select-String -LiteralPath $logPath -Pattern '真机读数|VERDICT|All tests passed|Failure Details|\[E\]' -ErrorAction SilentlyContinue |
    Select-Object -First 20 | ForEach-Object { Write-Host ("  " + $_.Line.Trim()) }

if ($verdict -eq 'PASS' -and $driveExit -eq 0) {
    Write-Host '✅ 真机级：组件级裸 `catalogId` 那条路在真机上把 TaskCard 画出来了'
    exit 0
}

Write-Error "真机判据没过（app 侧结论=$verdict 驱动退出码=$driveExit）⇒ ⇒ 失败不许长得像成功"
exit 1
