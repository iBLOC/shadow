<#
.SYNOPSIS
    **出移动端 arm64 APK 的配方**（可复跑 ⇒ ⇒ 不再手写依赖文件）。

.DESCRIPTION
    这一份脚本是 2026-12-26/27 那次出包**踩坑之后**落成的正式配方。

    ## 为什么要有它（2026-12-27 MIX 4 真机实读）

    上一次出包走的是 --no-pub ⇒ ⇒ flutter_command.dart:2056 的
    regeneratePlatformSpecificToolingIfApplicable 直接 return ⇒ ⇒ injectPlugins
    整段不跑 ⇒ ⇒ **GeneratedPluginRegistrant.java 从未生成** ⇒ ⇒ **26 个
    Android 插件一个都没注册** ⇒ ⇒ com.github.dart_lang.jni.JniPlugin 不注册
    ⇒ ⇒ JVM 从不 attach ⇒ ⇒ package:jni 抛 NoJvmInstanceError ⇒ ⇒
    界面底部红字「没存上: No JNI instance is available」。

    ⇒ ⇒ 本脚本把「生成注册表」这一格**焊进出包流程**，并在出包后**拿闸量包**。

    ## 步骤

    1. 把构建所需的**未入库**材料从一份可信源码树搬过来：
       .flutter-plugins-dependencies ／ .dart_tool/package_config.json ／
       .dart_tool/hooks_runner ／ 内建模型 assets ／ 端脑 libencephalon.so；
    2. **生成 Android 插件注册表**（debug 档保留 dev 插件，release 档摘掉）；
    3. flutter build apk --no-pub；
    4. **拿闸量包**：node scripts/check-android-release-registrant.mjs --apk <包>
       ⇒ ⇒ 注册表不在 ⇒ ⇒ EXIT≠0 ⇒ ⇒ 这一刀**不许把包交出去**。

.PARAMETER MobileDir
    要出包的 shadow-mobile 目录（隔离工作树里的那份）。

.PARAMETER SourceDir
    一份**可信**的 shadow-mobile 源码树（用来搬未入库的构建材料）。

.PARAMETER EncephalonSo
    端脑运行时 libencephalon.so 的来源（**已发布同签包解出的那颗**）。

.PARAMETER OutDir
    产物落哪儿（默认：C:\Projects\iBLOC\.local\mobile-apk-<tag>）。

.PARAMETER Mode
    debug 或 release（决定注册表档位）。

.PARAMETER SkipBuild
    只做 staging ＋ 生成注册表，不编（用来先查那一格）。
#>
param(
    [Parameter(Mandatory = $true)][string]$MobileDir,
    [Parameter(Mandatory = $true)][string]$SourceDir,
    [Parameter(Mandatory = $true)][string]$EncephalonSo,
    [Parameter(Mandatory = $true)][string]$OutDir,
    [string]$Mode = "debug",
    [string]$Tag = "manual",
    [switch]$SkipBuild,
    [switch]$SkipStage
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

function Copy-Tree($src, $dst) {
    if (-not (Test-Path $src)) { Write-Output "  (skip, 不存在) $src"; return }
    New-Item -ItemType Directory -Force -Path $dst | Out-Null
    Copy-Item -Path (Join-Path $src "*") -Destination $dst -Recurse -Force
}

Write-Output "== 1) staging（搬未入库的构建材料）=="
if (-not $SkipStage) {
    Copy-Item -Force (Join-Path $SourceDir ".flutter-plugins-dependencies") (Join-Path $MobileDir ".flutter-plugins-dependencies")
    New-Item -ItemType Directory -Force -Path (Join-Path $MobileDir ".dart_tool") | Out-Null
    Copy-Item -Force (Join-Path $SourceDir ".dart_tool\package_config.json") (Join-Path $MobileDir ".dart_tool\package_config.json")
    # ⚠️ **package_graph.json 也必须搬**（2026-12-27 首编实测）：少了它 ⇒ ⇒
    #    `gen_dart_plugin_registrant`／`build_hooks` 两个 target 读它读不到 ⇒ ⇒
    #    Gradle 报 "Flutter failed to read a file at ...package_graph.json" ⇒ ⇒ 包出不来。
    Copy-Item -Force (Join-Path $SourceDir ".dart_tool\package_graph.json") (Join-Path $MobileDir ".dart_tool\package_graph.json")
    foreach ($f in @("native_assets.yaml", "version")) {
        $src = Join-Path $SourceDir ".dart_tool\$f"
        if (Test-Path $src) { Copy-Item -Force $src (Join-Path $MobileDir ".dart_tool\$f") }
    }
    Copy-Tree (Join-Path $SourceDir ".dart_tool\hooks_runner") (Join-Path $MobileDir ".dart_tool\hooks_runner")
    Copy-Tree (Join-Path $SourceDir "android\app\src\main\assets") (Join-Path $MobileDir "android\app\src\main\assets")
    $jniDst = Join-Path $MobileDir "android\app\src\main\jniLibs\arm64-v8a"
    New-Item -ItemType Directory -Force -Path $jniDst | Out-Null
    Copy-Item -Force $EncephalonSo (Join-Path $jniDst "libencephalon.so")
    Write-Output ("  端脑 .so sha256 = " + (Get-FileHash (Join-Path $jniDst "libencephalon.so") -Algorithm SHA256).Hash)
}

Write-Output "== 2) 生成 Android 插件注册表 =="
$genArgs = @("--mobile-dir", $MobileDir, "--mode", $Mode)
& node (Join-Path $RepoRoot "scripts\gen-android-plugin-registrant.mjs") @genArgs
if ($LASTEXITCODE -ne 0) { throw "生成注册表失败 ⇒ ⇒ 退出码 $LASTEXITCODE" }

if ($SkipBuild) { Write-Output "== --SkipBuild ⇒ 到此为止 =="; exit 0 }

Write-Output "== 3) 构建 =="
Push-Location $MobileDir
try {
    & flutter build apk --debug --target-platform android-arm64 --no-pub 2>&1 | Tee-Object -FilePath (Join-Path $OutDir "build-$Tag.log")
    if ($LASTEXITCODE -ne 0) { throw "flutter build 失败 ⇒ ⇒ 退出码 $LASTEXITCODE" }
} finally { Pop-Location }

$apk = Join-Path $MobileDir "build\app\outputs\flutter-apk\app-debug.apk"
if (-not (Test-Path $apk)) { throw "构建说成功，但包不在：$apk" }
$dest = Join-Path $OutDir "shadow-mobile-$Mode-arm64-$Tag.apk"
Copy-Item -Force $apk $dest
Write-Output ("== 4) 拿闸量包 ⇒ " + $dest)
& node (Join-Path $RepoRoot "scripts\check-android-release-registrant.mjs") --apk $dest --expect-from $MobileDir --mode $Mode
if ($LASTEXITCODE -ne 0) { throw "包不合格（注册表读数不对）⇒ ⇒ 退出码 $LASTEXITCODE" }

# ⚠️ **release 档额外跑那一道「源码树」闸** —— 它判的是「注册表里有没有
#    dev 插件」（release 构建会编它 ⇒ ⇒ dev 插件在 ⇒ ⇒ 找不到符号 ⇒ ⇒ 包出不来）。
# ⚠️ **debug 档**注册表**必须**带 dev 插件（integration_test）⇒ ⇒ 那道闸在
#    debug 语境下会红 ⇒ ⇒ **debug 档不跑它**（家族口径：debug 保留、release 才摘）。
if ($Mode -eq "release") {
    Write-Output "== 4b) 源码树那一档（release 档才判：注册表里不许有 dev 插件）=="
    & node (Join-Path $RepoRoot "scripts\check-android-release-registrant.mjs")
    if ($LASTEXITCODE -ne 0) { throw "注册表里有 dev 插件 ⇒ ⇒ release 包出不来 ⇒ ⇒ 退出码 $LASTEXITCODE" }
}
Write-Output ("✅ 产物：" + $dest + "  (" + (Get-Item $dest).Length + " B)")
