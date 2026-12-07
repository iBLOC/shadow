# 真机判据：「日志落盘」那一族 —— **猝死**那一格（退出码即结论）。
#
# ## 这一族回答什么
#
# 上一刀证了「进程被杀之后日志还在」—— 但那是**被杀**（am force-stop）：
# 进程是**好好退**的 ⇒ ⇒ 那些行早已被定时器刷到盘上 ⇒ ⇒ **没量到猝死**。
#
# ⚠️ **猝死（SIGKILL／native 崩溃）时，异步写盘可能什么都没写下去**
# ⇒ ⇒ 「崩溃前的最后几行」—— 那恰恰是**取证对象** —— 会丢。
# ⇒ ⇒ 这一族在真机上**自己 SIGKILL 自己** ⇒ ⇒ 任何钩子都不会跑。
#
# ## 三步，结论在**盘上**与**读回**上
#
# ❶ 跑「猝死段」⇒ ⇒ **App 自己把自己杀了** ⇒ ⇒ ⚠️ **退出码必然非 0**
#    ⇒ ⇒ 那是**预期**，不是失败 ⇒ ⇒ 这一步**不判成败**。
# ❷ **读盘**（run-as 直读真机文件）⇒ ⇒ 失败那条**在**、流水那条**不在**
#    ⇒ ⇒ 这一步是**判据**（分级是真的）。
# ❸ 跑「崩溃现场读回段」⇒ ⇒ 它的 verdict 就是结论 ⇒ ⇒ 退出码即结论。
#
# ## 跑法
#
#     pwsh -File shadow-mobile/scripts/verify-log-persistence-crash-on-device.ps1 -DeviceId <设备号>
param(
    [string]$DeviceId = '',
    [string]$PackageName = 'com.ibloc.shadow',
    [int]$TimeoutSeconds = 1800
)

# ⚠️ **Continue 而不是 Stop** —— 这一族里**原生命令非零退出是预期的**
# （❶ 那一段会把 App 杀掉 ⇒ ⇒ drive 的退出码必然非 0）⇒ ⇒ 用 Stop 会把
# 脚本**掐在读盘之前** ⇒ ⇒ 那就永远拿不到结论。
$ErrorActionPreference = 'Continue'
if (-not (Get-Command flutter -ErrorAction SilentlyContinue)) {
    Write-Error '找不到 flutter ⇒ ⇒ 这一族没法跑'
    exit 1
}
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$mobileRoot = Split-Path -Parent $scriptDir
Set-Location $mobileRoot

# ---- 设备号：没给就自己找唯一的一台 ----
if ([string]::IsNullOrWhiteSpace($DeviceId)) {
    $devices = @(& adb devices | Select-Object -Skip 1 | Where-Object { $_ -match '\s+device$' } | ForEach-Object { ($_ -split '\s+')[0] })
    if ($devices.Count -ne 1) {
        Write-Error "需要 -DeviceId：当前在线设备 $($devices.Count) 台（$($devices -join ', ')）"
    }
    $DeviceId = $devices[0]
}
Write-Host "== 设备 $DeviceId =="

# ---- ❶ 猝死段（**预期它失败**：App 把自己杀了） ----
$crashTarget = "integration_test/log_persistence_device_crash_test.dart"
$readbackTarget = "integration_test/log_persistence_device_crashreadback_test.dart"
$driver = "test_driver/log_persistence_device_test.dart"

Write-Host "== ❶ 跑猝死段（App 会 SIGKILL 自己 ⇒ ⇒ 退出码非 0 是**预期**） =="
$crashExit = 0
& flutter drive --driver=$driver --target=$crashTarget -d $DeviceId --keep-app-running
$crashExit = $LASTEXITCODE
Write-Host "== 猝死段退出码 = $crashExit（预期非 0：App 已经死了） =="

# ---- ❷ 读盘：失败那条在、流水那条不在 ----
Write-Host "== ❷ 读盘（分级是真的吗） =="
$logPath = "app_flutter/shadow_logstream.current.jsonl"
$raw = (& adb -s $DeviceId shell run-as $PackageName cat $logPath 2>&1 | Out-String)
if (-not $raw.Contains('IBLOC_PERSIST_CRASH_ERROR_V1')) {
    Write-Host '!! 盘上没有那条**失败**日志 ⇒ ⇒ 猝死时取证对象丢了 ⇒ ⇒ 判失败'
    exit 1
}
if ($raw.Contains('IBLOC_PERSIST_CRASH_INFO_V1')) {
    Write-Host '!! 盘上竟有那条**流水**日志 ⇒ ⇒ 「分级」不成立（要么全丢要么全不丢） ⇒ ⇒ 判失败'
    exit 1
}
Write-Host "  ✅ 失败那条在盘上、流水那条没在 ⇒ ⇒ 分级成立"

# ---- ❸ 崩溃现场读回段（verdict 即结论） ----
Write-Host "== ❸ 跑崩溃现场读回段（重开 ⇒ ⇒ 取证对象回到面板里） =="
& flutter drive --driver=$driver --target=$readbackTarget -d $DeviceId --keep-app-running
$readbackExit = $LASTEXITCODE
if ($readbackExit -ne 0) {
    Write-Host "!! 读回段红（退出码 $readbackExit） ⇒ ⇒ 崩溃现场的取证对象没回到面板"
    exit $readbackExit
}
Write-Host "== 全过：猝死时取证对象不丢、崩溃现场读得回来 =="
exit 0