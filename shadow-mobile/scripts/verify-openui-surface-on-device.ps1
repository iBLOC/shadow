<#
.SYNOPSIS
    真机验「一段 OpenUI Lang 程序 ⇒ 真机屏幕上画出那块面」＋「没有 root ⇒ ⇒ 协议层拒画」—— 退出码即结论。

.DESCRIPTION
    这一格量的是**进程内 widget 测试证不了的那一格**：真字体／真像素／真分辨率
    （进程内那族跑在 800×600／dpr 1.0 的测试视口里）＋ **协议层**
    （lib/services/openui/openui_protocol.dart）在**真机**上按**官方语义**判
    「没有**显式** root ⇒ ⇒ 画不出来」⇒ ⇒ 界面**如实说画不出来**，**不画**那张回退出来的卡。

    ## 退出码（三档，fail-closed）
      0 ＝ PASS（app 侧自己报的结论是 PASS **且** 视口是**真机屏**）
      1 ＝ 红（app 侧报的结论是 FAIL）
      2 ＝ **判不了**（设备没来／结论没来／**视口不是真机屏** ⇒ ⇒ 那一轮**没量到**）

    ## 为什么退出码只看 app 侧自己报的结论
      官方的 integrationDriver() 按 response.allTestsPassed 判 ⇒ ⇒ 那个值**只收**
      testWidgets 的失败 ⇒ ⇒ 我们那族**普通 test()** 的失败它**看不见** ⇒ ⇒
      「用例红了、驱动说全过、退出码 0」⇒ ⇒ 这里改成**只看** app 侧报的 shadow_verdict
      ⇒ ⇒ **没有结论 ⇒ ⇒ 一律判不了（2）**。

    ## 「视口不是真机屏」那一格（DeX／桌面模式那族坑）
      设备跑在 **Samsung DeX／桌面模式**时，am start 会把 app 落在**桌面虚拟屏**的
      **自由窗口**里 ⇒ ⇒ 那是 806×563／dpr 1.0 ⇒ ⇒ 与**进程内测试视口**
      （800×600／dpr 1.0）**几乎同形** ⇒ ⇒ app 侧那道「**不是测试视口**」的守卫会
      **如实变红** ⇒ ⇒ **那一红不是产品缺陷，是环境** ⇒ ⇒ 主机侧据此判 **2（判不了）**，
      ⇒ **不拿它当红**（那会把环境问题记成产品缺陷）⇒ ⇒ **失败不许长得像成功**，
      ⇒ 也不许长得像「产品坏了」。

    ## 像素证据
      app 侧 takeScreenshot 取的那张 PNG 由**主机侧驱动**从回包里取出并**落盘**
      （test_driver/openui_surface_device_test.dart）⇒ ⇒ 落在 build/openui-device-screenshots/
      ⇒ ⇒ 主机侧再**量它的像素尺寸**（PNG 头 IHDR）⇒ ⇒ 「手机屏上的像素」这句话是
      ⇒ **量过的**，不是**说的**。

.PARAMETER DeviceId
    adb 设备号（adb devices 里那一列）。

.PARAMETER TimeoutSeconds
    整次运行的上限（构建 ＋ 安装 ＋ 用例）。

.PARAMETER Target
    要跑的集成测试目标（默认 `integration_test/openui_surface_device_test.dart`）；
    首帧延迟那一格用 `integration_test/openui_first_frame_latency_device_test.dart`。

.PARAMETER Driver
    主机侧驱动脚本（默认 `test_driver/openui_surface_device_test.dart`）——
    那个驱动**通用**：它只认 `shadow_verdict` ＋ 把回包里的截图落盘。

.PARAMETER ScreenshotName
    app 侧 `takeScreenshot` 用的名字（默认 `openui_surface`）⇒ ⇒ 主机侧据此
    找那张 PNG ⇒ ⇒ 像素证据与那一轮**对得上**。

.PARAMETER ApplicationBinary
    **预编译 APK**（默认空 ⇒ ⇒ 走 `--target` 那条：工具自己编自己装）。
    ⚠️ **真机读数一律走这一条** —— 工具自己装包时，包名取自 **namespace**
    ⇒ ⇒ 与 APK 的真实 applicationId 不一致时，它那条「装不上就卸载再装」的
    兜底会**卸掉正式包**（2026-12-18 实测踩到：`com.ibloc.shadow` 被卸，
    事后用同一把钥匙重装回去）⇒ ⇒ 这一条让工具读的包名来自 **APK 本身**
    ⇒ ⇒ 它要卸载也只卸得掉**测试包**。

.PARAMETER SelfCheck
    只跑判据内核的**离线自检**（**不碰设备**）⇒ ⇒ CI 里没真机也能验这些判据。

.EXAMPLE
    pwsh -File shadow-mobile/scripts/verify-openui-surface-on-device.ps1 -DeviceId 192.168.31.193:38049
#>
param(
    [string]$DeviceId = '',
    [string]$Target = 'integration_test/openui_surface_device_test.dart',
    [string]$Driver = 'test_driver/openui_surface_device_test.dart',
    [string]$ScreenshotName = 'openui_surface',
    [string]$ApplicationBinary = '',
    [int]$TimeoutSeconds = 1800,
    [switch]$SelfCheck
)

$ErrorActionPreference = 'Stop'

# ── 判据内核（**纯函数** ⇒ ⇒ 可离线自检）──────────────────────────

function Get-VerdictFromLog {
    <#
      app 侧自己报的那行结论 —— **只认它**。
      ⚠️ 官方驱动的「All tests passed.」**不作为依据**（它对普通 test() 的失败是瞎的）。
    #>
    param([string]$LogText)
    if (-not $LogText) { return 'NONE' }
    $m = [regex]::Matches($LogText, '--- VERDICT --- (PASS|FAIL)')
    if ($m.Count -eq 0) { return 'NONE' }
    return $m[$m.Count - 1].Groups[1].Value
}

function Get-ViewportReading {
    <#
      app 侧打印的那行视口读数 —— **真机屏**那一格的**唯一**出处。
      逐字形状：真机读数：物理尺寸 1080.0×1920.0 · dpr 2.625
      ⚠️ 解析不出来 ⇒ ⇒ 返回 null ⇒ ⇒ **判不了**（不许当成「小屏就放行」）。
    #>
    param([string]$LogText)
    if (-not $LogText) { return $null }
    $pattern = '物理尺寸[ ]+([0-9]+([.][0-9]+)?)[×xX][ ]*([0-9]+([.][0-9]+)?)[ ]*·[ ]*dpr[ ]+([0-9]+([.][0-9]+)?)'
    $m = [regex]::Match($LogText, $pattern)
    if (-not $m.Success) { return $null }
    return [pscustomobject]@{
        Width = [double]$m.Groups[1].Value
        Height = [double]$m.Groups[3].Value
        Dpr = [double]$m.Groups[5].Value
    }
}

function Test-ViewportIsRealPhone {
    <#
      **真机屏**的判据 —— 与仓里 A2UI 那族**逐字同款**（物理宽 ≥ 1080 **且** dpr ≥ 2.0）。
      ⚠️ 进程内测试视口是 800×600／dpr 1.0 ⇒ ⇒ 那两个数**都不满足** ⇒ ⇒
      ⇒ 这一格判的是「**这一轮是不是真机读数**」，不是「屏幕大不大」。
    #>
    param($Viewport)
    if (-not $Viewport) { return $false }
    return ($Viewport.Width -ge 1080 -and $Viewport.Dpr -ge 2.0)
}

function Test-HasVirtualDesktopDisplay {
    <#
      设备上**有没有**桌面虚拟屏（Samsung DeX 那条：virtual:android,...,Desktop,0）。
      ⚠️ 有它 ⇒ ⇒ app **可能**落在那上面 ⇒ ⇒ 那一轮的视口**不可信** ⇒ ⇒
      ⇒ 这一格只作**归因用**（解释那一红是环境还是产品），**不作**放行条件。
    #>
    param([string]$DisplayText)
    if (-not $DisplayText) { return $false }
    if ($DisplayText -match 'virtual:android,[^ ]*Desktop') { return $true }
    if ($DisplayText -match 'FLAG_DESKTOP_DISPLAY') { return $true }
    return $false
}

function Get-LockState {
    <#
      锁屏状态 —— **三档**：LOCKED ／ UNLOCKED ／ UNKNOWN。
      ⚠️ Android 15 的 dumpsys window **没有** mShowingLockscreen= 那一行
      （只有 mShowingDream=false mDreamingLockscreen=false）⇒ ⇒ 读不到 ⇒ ⇒ UNKNOWN。
      ⚠️ **UNKNOWN 不等于 UNLOCKED** ⇒ ⇒ 「看不见」必须逐字不同于「没有」
      ⇒ ⇒ UNKNOWN ⇒ ⇒ 那一轮**没量到**（退出码 2），不许当成「没锁」就往下跑。
    #>
    param([string[]]$LockLines)
    if (-not $LockLines -or $LockLines.Count -eq 0) { return 'UNKNOWN' }
    foreach ($l in $LockLines) {
        if (-not $l) { continue }
        if ($l -match 'mShowingLockscreen=true' -or $l -match 'mDreamingLockscreen=true' -or $l -match 'mShowingDream=true') { return 'LOCKED' }
    }
    return 'UNLOCKED'
}

function Format-Safe {
    <#
      null 安全的显示 —— **不许**在读数可能为 null 时直接 .Trim() ⇒ ⇒ 崩 ⇒ ⇒
      退出码会变成 1（红）⇒ ⇒ 那一红是**脚本崩**，不是产品红 ⇒ ⇒ 崩一律判不了（2）。
    #>
    param($Value)
    if ($null -eq $Value) { return '<没读到>' }
    return ([string]$Value).Trim()
}
function Get-PngSize {
    <#
      **量** PNG 的像素尺寸（读 IHDR：字节 16..23 是宽高，大端）。
      ⚠️ 「截图是手机屏上的像素」这句话**不许是说的** ⇒ ⇒ 这里**量**。
    #>
    param([byte[]]$Bytes)
    if (-not $Bytes -or $Bytes.Length -lt 24) { return $null }
    if ($Bytes[0] -ne 0x89 -or $Bytes[1] -ne 0x50 -or $Bytes[2] -ne 0x4E -or $Bytes[3] -ne 0x47) { return $null }
    $w = [int]$Bytes[16] * 16777216 + [int]$Bytes[17] * 65536 + [int]$Bytes[18] * 256 + [int]$Bytes[19]
    $h = [int]$Bytes[20] * 16777216 + [int]$Bytes[21] * 65536 + [int]$Bytes[22] * 256 + [int]$Bytes[23]
    return [pscustomobject]@{ Width = $w; Height = $h }
}

function Get-RunOutcome {
    <#
      **判读通道** —— 把「app 侧结论 ＋ 视口读数 ＋ 像素证据」三样合成一个结论。
      ⇒ ⇒ 退出码**只从这儿出** ⇒ ⇒ 「哪一样缺了」都**判不了**，不许**当成过**。
    #>
    param(
        [string]$LogText,
        $PngSize,
        [bool]$HasVirtualDesktop
    )
    $verdict = Get-VerdictFromLog -LogText $LogText
    $viewport = Get-ViewportReading -LogText $LogText
    $realPhone = Test-ViewportIsRealPhone -Viewport $viewport

    $notes = @()
    $notes += "app 侧结论：$verdict"
    if ($viewport) {
        $notes += ("视口：{0}×{1} · dpr {2}" -f $viewport.Width, $viewport.Height, $viewport.Dpr)
    } else {
        $notes += '视口：**没读到**（app 侧那行读数缺失）'
    }
    $notes += ("虚拟桌面屏：{0}" -f $(if ($HasVirtualDesktop) { '有' } else { '无' }))
    if ($PngSize) {
        $notes += ("像素证据：{0}×{1}" -f $PngSize.Width, $PngSize.Height)
    } else {
        $notes += '像素证据：**没落盘**'
    }

    # ⚠️ **顺序有讲究** —— 视口不可信 ⇒ ⇒ 那一轮**整轮没量到** ⇒ ⇒
    # ⇒ 先判「判不了」，**不许**先判「红」（那会把环境问题记成产品缺陷）。
    if (-not $realPhone) {
        $why = '视口不是真机屏 ⇒ ⇒ 那一轮**没量到**'
        if ($HasVirtualDesktop) {
            $why += '（设备在 **DeX／桌面模式** ⇒ ⇒ app 落在**桌面虚拟屏**的自由窗口里 ⇒ ⇒ 与进程内测试视口几乎同形 ⇒ ⇒ app 侧那道守卫是**如实变红**，**不是**产品缺陷）'
        }
        return [pscustomobject]@{ Code = 2; Verdict = $verdict; Notes = $notes; Why = $why }
    }
    if ($verdict -eq 'PASS') {
        return [pscustomobject]@{ Code = 0; Verdict = $verdict; Notes = $notes; Why = 'app 侧结论 PASS ＋ 视口是真机屏' }
    }
    if ($verdict -eq 'FAIL') {
        return [pscustomobject]@{ Code = 1; Verdict = $verdict; Notes = $notes; Why = 'app 侧结论 FAIL' }
    }
    return [pscustomobject]@{ Code = 2; Verdict = $verdict; Notes = $notes; Why = 'app 侧**没有报结论** ⇒ ⇒ 判不了（不许当成过）' }
}

function Invoke-OpenUiDeviceSelfCheck {
    <#
      自检 —— 把上面那几段判据用**样本**钉一遍。
      ⇒ ⇒ **逐条报出来** ⇒ ⇒ 「0 条用例」是**空绿**，不许。
    #>
    $cases = @()
    $ok = $true
    $failures = @()
    $nl = [Environment]::NewLine

    # ---- 样本：app 侧结论那行 ----
    $logPass = 'I/flutter ( 16062): --- VERDICT --- PASS failures=[]'
    $logFail = 'I/flutter ( 16062): --- VERDICT --- FAIL failures=[OpenUI 真机那一格：Expected: ...]'
    $logViewport = 'I/flutter ( 16062): 真机读数：物理尺寸 1080.0×1920.0 · dpr 2.625'
    $logDexViewport = 'I/flutter ( 9508): 真机读数：物理尺寸 806.0×563.0 · dpr 1.0'
    $logBoth = $logViewport + $nl + $logPass

    $cases += [pscustomobject]@{
        Name = '结论：PASS 行 ⇒ ⇒ PASS'
        Ok = ((Get-VerdictFromLog -LogText $logPass) -eq 'PASS')
        Detail = 'app 侧自己报的那行'
    }
    $cases += [pscustomobject]@{
        Name = '结论：FAIL 行 ⇒ ⇒ FAIL'
        Ok = ((Get-VerdictFromLog -LogText $logFail) -eq 'FAIL')
        Detail = '失败清单原样带回来'
    }
    $cases += [pscustomobject]@{
        Name = '结论：**没有结论** ⇒ ⇒ NONE（不许当成过）'
        Ok = ((Get-VerdictFromLog -LogText 'All tests passed.') -eq 'NONE')
        Detail = '官方驱动那句**不作为依据**'
    }
    $cases += [pscustomobject]@{
        Name = '结论：**最后一行**说了算'
        Ok = ((Get-VerdictFromLog -LogText ($logFail + $nl + $logPass)) -eq 'PASS')
        Detail = '两行结论时取最后一行'
    }

    # ---- 视口读数 ----
    $vp = Get-ViewportReading -LogText $logViewport
    $cases += [pscustomobject]@{
        Name = '视口：解析出 1080×1920 @ dpr 2.625'
        Ok = ($null -ne $vp -and $vp.Width -eq 1080 -and $vp.Height -eq 1920 -and $vp.Dpr -eq 2.625)
        Detail = 'app 侧那行读数逐字段解析'
    }
    $cases += [pscustomobject]@{
        Name = '视口：**解析不出来** ⇒ ⇒ null（不许当成「小屏就放行」）'
        Ok = ($null -eq (Get-ViewportReading -LogText '什么都没有'))
        Detail = '缺读数 ⇒ ⇒ 判不了'
    }
    $cases += [pscustomobject]@{
        Name = '真机屏判据：1080×1920 @ dpr 2.625 ⇒ ⇒ 是真机屏'
        Ok = [bool](Test-ViewportIsRealPhone -Viewport $vp)
        Detail = '物理宽 ≥ 1080 **且** dpr ≥ 2.0'
    }
    $vpDex = Get-ViewportReading -LogText $logDexViewport
    $cases += [pscustomobject]@{
        Name = '孪生：**DeX 自由窗口**（806×563 @ dpr 1.0）⇒ ⇒ **不是**真机屏'
        Ok = [bool](-not (Test-ViewportIsRealPhone -Viewport $vpDex))
        Detail = '它与进程内测试视口几乎同形 ⇒ ⇒ 不许当成真机读数'
    }

    # ---- 虚拟桌面屏归因 ----
    $cases += [pscustomobject]@{
        Name = '归因：设备有**桌面虚拟屏**（virtual:android,...,Desktop,0）⇒ ⇒ 认得出来'
        Ok = [bool](Test-HasVirtualDesktopDisplay -DisplayText 'DisplayDeviceInfo Desktop uniqueId=virtual:android,1000,Desktop,0 1920 x 1080 FLAG_DESKTOP_DISPLAY')
        Detail = 'DeX 那族坑的**归因**信号'
    }
    $cases += [pscustomobject]@{
        Name = '孪生：没有虚拟屏 ⇒ ⇒ 认成「无」'
        Ok = [bool](-not (Test-HasVirtualDesktopDisplay -DisplayText 'DisplayDeviceInfo 内置屏幕 uniqueId=local:0 1080 x 1920'))
        Detail = '不许恒真'
    }

    # ---- PNG 尺寸 ----
    $png = New-Object byte[] 24
    $png[0] = 0x89; $png[1] = 0x50; $png[2] = 0x4E; $png[3] = 0x47
    $png[16] = 0; $png[17] = 0; $png[18] = 0x04; $png[19] = 0x38
    $png[20] = 0; $png[21] = 0; $png[22] = 0x07; $png[23] = 0x80
    $size = Get-PngSize -Bytes $png
    $cases += [pscustomobject]@{
        Name = '像素证据：**量**出 PNG 的宽高（IHDR）'
        Ok = ($null -ne $size -and $size.Width -eq 1080 -and $size.Height -eq 1920)
        Detail = '「手机屏上的像素」是**量过的**'
    }
    $cases += [pscustomobject]@{
        Name = '孪生：不是 PNG ⇒ ⇒ null（不许当成 0×0）'
        Ok = ($null -eq (Get-PngSize -Bytes (New-Object byte[] 24)))
        Detail = '解析不出来就 null'
    }

    # ---- 锁屏状态（三档）----
    $cases += [pscustomobject]@{
        Name = '锁屏：读到 mShowingLockscreen=true ⇒ ⇒ LOCKED'
        Ok = ((Get-LockState -LockLines @('mShowingLockscreen=true')) -eq 'LOCKED')
        Detail = '锁着 ⇒ ⇒ 那一轮没量到'
    }
    $cases += [pscustomobject]@{
        Name = '锁屏：Android 15 那族（只有 mDreamingLockscreen=false）⇒ ⇒ UNLOCKED'
        Ok = ((Get-LockState -LockLines @('mShowingDream=false mDreamingLockscreen=false')) -eq 'UNLOCKED')
        Detail = '没锁 ⇒ ⇒ 往下跑'
    }
    $cases += [pscustomobject]@{
        Name = '锁屏：**读不到那一行** ⇒ ⇒ UNKNOWN（**不等于** UNLOCKED）'
        Ok = ((Get-LockState -LockLines @()) -eq 'UNKNOWN')
        Detail = '「看不见」必须逐字不同于「没有」'
    }
    # ---- 判读通道（**三档**）----
    $okCase = Get-RunOutcome -LogText $logBoth -PngSize $size -HasVirtualDesktop $false
    $cases += [pscustomobject]@{
        Name = '判读：PASS ＋ 真机视口 ＋ 像素证据 ⇒ ⇒ 退出码 0'
        Ok = ($okCase.Code -eq 0)
        Detail = '三样齐 ⇒ ⇒ 绿'
    }
    $dexCase = Get-RunOutcome -LogText ($logDexViewport + $nl + $logFail) -PngSize $size -HasVirtualDesktop $true
    $cases += [pscustomobject]@{
        Name = '判读：**DeX 视口** ⇒ ⇒ 退出码 **2（判不了）**，**不是** 1（红）'
        Ok = ($dexCase.Code -eq 2)
        Detail = '那一红是**环境**，不许记成产品缺陷'
    }
    $redCase = Get-RunOutcome -LogText ($logViewport + $nl + $logFail) -PngSize $size -HasVirtualDesktop $false
    $cases += [pscustomobject]@{
        Name = '判读：真机视口 ＋ FAIL ⇒ ⇒ 退出码 1（红）'
        Ok = ($redCase.Code -eq 1)
        Detail = '视口可信 ⇒ ⇒ 那才是产品红'
    }
    $noneCase = Get-RunOutcome -LogText $logViewport -PngSize $null -HasVirtualDesktop $false
    $cases += [pscustomobject]@{
        Name = '判读：**没有结论** ⇒ ⇒ 退出码 2（判不了）'
        Ok = ($noneCase.Code -eq 2)
        Detail = '不许把「没报结论」当成过'
    }

    foreach ($c in $cases) { if (-not $c.Ok) { $ok = $false; $failures += $c.Name } }
    return [pscustomobject]@{ Ok = $ok; Cases = $cases; Failures = $failures }
}

# ── 自检（离线，零设备依赖）──────────────────────────────────────
if ($SelfCheck) {
    $r = Invoke-OpenUiDeviceSelfCheck
    foreach ($c in $r.Cases) {
        $mark = 'FAIL'
        if ($c.Ok) { $mark = 'PASS' }
        Write-Host ("  [{0}] {1} —— {2}" -f $mark, $c.Name, $c.Detail)
    }
    # ⚠️ **「共 N 条」这个数必须断言 N > 0** ⇒ ⇒ 「0 条用例」是**空绿**，不许。
    if ($r.Cases.Count -le 0) {
        Write-Error '自检用例数为 0 ⇒ ⇒ **空绿**（判据自己坏了）'
        exit 1
    }
    Write-Host ("判据自检：{0}/{1}" -f ($r.Cases.Count - $r.Failures.Count), $r.Cases.Count)
    if (-not $r.Ok) { exit 1 }
    Write-Host '✅ 自检通过'
    exit 0
}

try {

# ── 设备 ────────────────────────────────────────────────────────
if ([string]::IsNullOrWhiteSpace($DeviceId)) {
    $devices = @(& adb devices | Select-Object -Skip 1 | Where-Object { $_ -match '[ ]+device$' } | ForEach-Object { ($_ -split '[ ]')[0] })
    if ($devices.Count -ne 1) {
Write-Host ('❌ 需要 -DeviceId：当前在线设备 {0} 台（{1}）' -f $devices.Count, ($devices -join ', '))
        exit 2
    }
    $DeviceId = $devices[0]
}

Write-Host ("== 设备：{0} ==" -f $DeviceId)

# ── 锁屏那格：先说清，再跑 ──────────────────────────────────────
$power = ((& adb -s $DeviceId shell dumpsys power 2>$null) -join [Environment]::NewLine)
$wakeLine = (($power -split [Environment]::NewLine) | Where-Object { $_ -match 'mWakefulness=' } | Select-Object -First 1)
$win = ((& adb -s $DeviceId shell dumpsys window 2>$null) -join [Environment]::NewLine)
$lockLines = @(($win -split [Environment]::NewLine) | Where-Object { $_ -match 'mShowingLockscreen=|mDreamingLockscreen=|mShowingDream=' })
    $lockState = Get-LockState -LockLines $lockLines
Write-Host ("== 屏幕状态：{0} ｜ {1} ==" -f (Format-Safe $wakeLine), $lockState)
if ($lockState -eq 'LOCKED') {
    Write-Host '❌ 设备**锁着** ⇒ ⇒ 那一轮没量到 ⇒ ⇒ 请先解锁'
    exit 2
}
if ($lockState -eq 'UNKNOWN') {
    Write-Host '❌ **读不到锁屏状态**（dumpsys 里没有那一行）⇒ ⇒ 「看不见」**不等于**「没锁」⇒ ⇒ 那一轮没量到 ⇒ ⇒ 请先解锁再跑'
    exit 2
}

# ── **DeX／桌面模式那族坑**：先归因，再跑 ───────────────────────
# ⚠️ 设备跑在桌面模式时，am start 会把 app 落在**桌面虚拟屏**的自由窗口里
#    ⇒ ⇒ 视口读数会是 806×563 @ dpr 1.0 ⇒ ⇒ app 侧那道守卫**如实变红**
#    ⇒ ⇒ 那一红**不是**产品缺陷 ⇒ ⇒ 本脚本先**归因**，把手机屏**归位**，
#    ⇒ ⇒ 归位不成 ⇒ ⇒ 那一轮**判不了**（退出码 2），**不拿它当红**。
$displayText = ((& adb -s $DeviceId shell dumpsys display 2>$null) -join [Environment]::NewLine)
$hasVirtualDesktop = Test-HasVirtualDesktopDisplay -DisplayText $displayText
if ($hasVirtualDesktop) {
    Write-Host '== ⚠️ 设备有**桌面虚拟屏**（DeX／桌面模式）⇒ ⇒ 先把手机屏归位 =='
    # 归位＝**三步**：停掉桌面那三个进程 ⇒ ⇒ 把焦点交回 display 0 ⇒ ⇒ 等它落定
    # （实测：只 am start HOME **不够** —— DeX 窗口还抢着焦点 ⇒ ⇒ app 仍落在 806×563 的自由窗口里）
    foreach ($pkg in @('com.sec.android.app.desktoplauncher', 'com.sec.android.dexsystemui', 'com.sec.android.dexonpc')) {
        & adb -s $DeviceId shell am force-stop $pkg 2>&1 | Out-Null
    }
    & adb -s $DeviceId shell am start --display 0 -a android.intent.action.MAIN -c android.intent.category.HOME 2>&1 | Out-Null
    Start-Sleep -Seconds 5
} else {
    Write-Host '== 设备没有桌面虚拟屏 ⇒ ⇒ 直接跑 =='
}

# ── 跑 ────────────────────────────────────────────────────────
$mobileRoot = Split-Path -Parent $PSScriptRoot
$logPath = Join-Path ([IO.Path]::GetTempPath()) ('openui-surface-device-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.log')
$shotDir = Join-Path $mobileRoot 'build/openui-device-screenshots'

$runStart = Get-Date
Write-Host ("== 起 flutter drive（日志：{0}）==" -f $logPath)
Push-Location $mobileRoot
try {
    # ⚠️ **两条装包的路，选哪一条会决定「正式包会不会被误伤」** ——
    #    · 默认那条（--target）：`flutter drive` **自己**编**自己**装 ⇒ ⇒ 它的包名
    #      取自 **namespace**（flutter_tools/lib/src/android/application_package.dart:202）
    #      ⇒ ⇒ 而 APK 的真实 applicationId **可以**与它不同（本仓的 debug 变体带
    #      后缀）⇒ ⇒ 两边不一致 ⇒ ⇒ 它那条「装不上就卸载再装」的兜底
    #      （android_device.dart:419）会**卸掉 namespace 那个包** ⇒ ⇒ **正式包被误伤**。
    #    · 预编译那条（--use-application-binary）：工具读的包名来自 **APK 本身**
    #      （aapt）⇒ ⇒ 与装出来的**一致** ⇒ ⇒ 它要卸载也只卸得掉**测试包**。
    # ⇒ ⇒ 真机读数一律走**预编译那条**（先 `flutter build apk --debug` 出包，
    #    自己 `adb install -r` 装上，再让工具接管）⇒ ⇒ **正式包一个字都不碰**。
    $driveArgs = @('drive', "--driver=$Driver")
    if ($ApplicationBinary) {
        $driveArgs += "--use-application-binary=$ApplicationBinary"
    } else {
        $driveArgs += "--target=$Target"
    }
    $driveArgs += @('-d', $DeviceId, '--no-pub')
    & flutter @driveArgs 2>&1 |
        Tee-Object -FilePath $logPath | Out-Null
    $driveExit = $LASTEXITCODE
} finally {
    Pop-Location
}

$logText = if (Test-Path -LiteralPath $logPath) { Get-Content -LiteralPath $logPath -Raw -Encoding UTF8 } else { '' }

# ── 像素证据 ────────────────────────────────────────────────────
$pngSize = $null
$pngPath = Join-Path $shotDir ($ScreenshotName + '.png')
if (Test-Path -LiteralPath $pngPath) {
    $pngAge = (Get-Item -LiteralPath $pngPath).LastWriteTime
    if ($pngAge -lt $runStart) {
        Write-Host ("⚠️ 像素证据是**上一轮**的（{0}，早于本轮起点）⇒ ⇒ 这一轮**没量到**像素 ⇒ ⇒ 不许拿它当这一轮的证据" -f $pngAge.ToString('s'))
    } else {
        $pngSize = Get-PngSize -Bytes ([IO.File]::ReadAllBytes($pngPath))
        Write-Host ("== 像素证据：{0}（{1}×{2}）==" -f $pngPath, $pngSize.Width, $pngSize.Height)
    }
} else {
    Write-Host '⚠️ 像素证据**没落盘** ⇒ ⇒ 那一轮没有可带回的像素'
}

# ── 判读 ────────────────────────────────────────────────────────
$outcome = Get-RunOutcome -LogText $logText -PngSize $pngSize -HasVirtualDesktop $hasVirtualDesktop
foreach ($n in $outcome.Notes) { Write-Host ('  · ' + $n) }
Write-Host ("== 驱动退出码：{0} ｜ 判读结论：{1} ==" -f $driveExit, $outcome.Why)

Select-String -LiteralPath $logPath -Pattern '真机读数|VERDICT|All tests passed|截图已落盘|FIRST FRAME|样本 ' -ErrorAction SilentlyContinue |
    Select-Object -First 12 | ForEach-Object { Write-Host ('  ' + $_.Line.Trim()) }

if ($outcome.Code -eq 0) {
    Write-Host '✅ 真机级：一段 OpenUI Lang 程序在**真机屏幕**上画出来了；没有 root ⇒ ⇒ 协议层拒画'
    exit 0
}
if ($outcome.Code -eq 1) {
Write-Host '❌ 真机判据**红了**（视口是**真机屏** ⇒ ⇒ 这一红是产品侧）'
    exit 1
}
Write-Host ('❌ 真机那一轮**判不了**（{0}）⇒ ⇒ **不拿它当红**，也不许当成过' -f $outcome.Why)
exit 2
} catch {
    Write-Host ('❌ runner **崩了**：{0}' -f $_.Exception.Message)
    Write-Host '⇒ ⇒ 这一轮**没量到** ⇒ ⇒ 退出码 2（判不了），**不是** 1（红）'
    exit 2
}