#!/usr/bin/env pwsh
# 构建移动端的 **WebRTC APM** native 库（`libshadow_aec.so`）。
# ============================================================================
#
# ## 它做什么
#
#   ❶ 从 crates.io 拉**固定版本**的 `webrtc-audio-processing-sys`（内含 WebRTC
#      APM 的 meson 工程 —— 526 个 C++ 文件，含 `aec3/`）
#   ❷ **sha256 对账**（版本钉死 ⇒ ⇒ 不许悄悄换源）
#   ❸ meson ＋ NDK 交叉编译（arm64 Android，**静态库**）
#   ❹ 用 NDK clang++ 编 **wrapper.cpp（C ABI，来自同一份 crate）＋ 本仓的
#      `shadow_aec.cpp`（JNI 胶水）** ⇒ ⇒ 链成一个 `.so`
#   ❺ 落进 `shadow-mobile/android/app/src/main/jniLibs/arm64-v8a/`
#
# ## 为什么不是「自己写 AEC」
#
#   事实标准是 WebRTC 的 APM（AEC3，BSD-3）⇒ ⇒ 本脚本只**编现成的**
#   ⇒ ⇒ 算法一行没写 ⇒ ⇒ 质量／功耗／可验证性三头都比自研强
#   （台账 U+3A0B：自研 NLMS 是这一族里最差的一档）。
#
# ## 前提
#
#   · meson ＋ ninja：`python -m pip install meson ninja`
#   · Android NDK（默认 `28.2.13676358`；**16 KB 页对齐在这一版默认就位**）
#   · 联网（只用来拉那一份 crate；其余全在本机）
#
# ## 出口码
#
#   0 编出来了 ／ 1 对账不过（源被换过）／ 2 前提缺。

param(
  [string]$NdkVersion = '28.2.13676358',
  [string]$CrateVersion = '2.1.0',
  [string]$CrateSha256 = 'f8f6c2b4b20a03b165378172f0dbe23c49b2630b70091026589afbe04e79cd3e',
  [string]$WorkDir = '',
  [switch]$KeepWork,
  [switch]$DryRun
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
if (-not $WorkDir) { $WorkDir = Join-Path $env:TEMP 'shadow-aec-build' }
$crateName = 'webrtc-audio-processing-sys'
$crateFile = Join-Path $WorkDir ("$crateName-$CrateVersion.crate")
$crateDir = Join-Path $WorkDir ("$crateName-$CrateVersion")
$buildDir = Join-Path $WorkDir 'webrtc-ap-build'
$installDir = Join-Path $WorkDir 'webrtc-ap-install'

function Die($m) { Write-Host "✖ $m" -ForegroundColor Red; exit 2 }
function Ok($m) { Write-Host "✔ $m" -ForegroundColor Green }

# ---- 前提：meson／ninja／NDK ----
# ⚠️ **pip 装的 meson／ninja 落在 Python 的 Scripts 目录** ⇒ ⇒ 那目录不一定在
# ⚠️ PATH ⇒ ⇒ 这里**自己把它加进去**（不然脚本在别人的机器上莫名其妙判不了）。
$py = Get-Command python -ErrorAction SilentlyContinue
if ($py) {
  $scriptsDir = (& python -c "import sysconfig;print(sysconfig.get_path('scripts'))" 2>$null)
  if ($scriptsDir -and (Test-Path $scriptsDir)) { $env:PATH = "$scriptsDir;$env:PATH" }
}
if (-not (Get-Command meson -ErrorAction SilentlyContinue)) { Die 'meson 不在 PATH ⇒ ⇒ `python -m pip install meson ninja` 后再跑' }
if (-not (Get-Command ninja -ErrorAction SilentlyContinue)) { Die 'ninja 不在 PATH ⇒ ⇒ `python -m pip install ninja` 后再跑' }
$ndkRoot = Join-Path $env:ANDROID_SDK_ROOT "ndk\$NdkVersion"
if (-not (Test-Path $ndkRoot)) { Die "NDK 不在：$ndkRoot ⇒ ⇒ 这一格判不了" }
$ndkBin = Join-Path $ndkRoot 'toolchains\llvm\prebuilt\windows-x86_64\bin'
$clangxx = Join-Path $ndkBin 'aarch64-linux-android21-clang++.cmd'
if (-not (Test-Path $clangxx)) { Die "NDK clang 不在：$clangxx" }
Ok "工具链：meson $((Get-Command meson).Source) ｜ NDK $NdkVersion"

New-Item -ItemType Directory -Force -Path $WorkDir | Out-Null

# ---- ❶❷ 拉源 ＋ 对账 ----
if (-not (Test-Path $crateFile)) {
  $url = "https://static.crates.io/crates/$crateName/$crateName-$CrateVersion.crate"
  Write-Host "拉源：$url"
  Invoke-WebRequest -Uri $url -OutFile $crateFile -UseBasicParsing -TimeoutSec 300
}
$actual = (Get-FileHash -LiteralPath $crateFile -Algorithm SHA256).Hash.ToLower()
if ($actual -ne $CrateSha256) {
  Write-Host "✖ sha256 对账不过" -ForegroundColor Red
  Write-Host "  期望：$CrateSha256"
  Write-Host "  实际：$actual"
  exit 1
}
Ok "源对账通过（sha256 $actual）"

if (-not (Test-Path (Join-Path $crateDir 'src\wrapper.cpp'))) {
  Push-Location $WorkDir
  & tar.exe -xzf $crateFile
  Pop-Location
}
if (-not (Test-Path (Join-Path $crateDir 'src\wrapper.cpp'))) { Die '解包后没找到 wrapper.cpp' }

$webrtcSrc = Join-Path $crateDir 'webrtc-audio-processing'
$webrtcInc = Join-Path $webrtcSrc 'webrtc'
$abslSrc = Join-Path $webrtcSrc 'subprojects\abseil-cpp-20240722.0'

# ---- ❸ meson 交叉编译（静态） ----
$crossPath = Join-Path $WorkDir 'android-arm64.txt'
$cross = @"
[binaries]
c = 'aarch64-linux-android21-clang.cmd'
cpp = 'aarch64-linux-android21-clang++.cmd'
ar = 'llvm-ar.exe'
strip = 'llvm-strip.exe'

[host_machine]
system = 'android'
cpu_family = 'aarch64'
cpu = 'aarch64'
endian = 'little'

[properties]
needs_exe_wrapper = true
"@
Set-Content -Path $crossPath -Value $cross -Encoding UTF8
$env:PATH = "$ndkBin;$env:PATH"

if (-not $DryRun) {
  # ⚠️ **meson 那一步很慢**（428 个编译单元）⇒ ⇒ 已经配过就**别重来**
  # ⇒ ⇒ 迭代时省几分钟（真要重来：把 $buildDir 删掉）。
  if (-not (Test-Path (Join-Path $buildDir 'build.ninja'))) {
    if (Test-Path $buildDir) { & 'C:\Users\87462\.minimax\bin\mavis-trash-f474ea6c95d1.cmd' $buildDir | Out-Null }
    & meson setup $buildDir $webrtcSrc --cross-file $crossPath --buildtype release -Ddefault_library=static
    if ($LASTEXITCODE -ne 0) { Die "meson setup 失败（exit=$LASTEXITCODE）" }
  } else {
    Write-Host 'meson 已配过 ⇒ ⇒ 跳过 setup（要重来就删掉 build 目录）'
  }
  & ninja -C $buildDir
  if ($LASTEXITCODE -ne 0) { Die "ninja 失败（exit=$LASTEXITCODE）" }
  Ok 'APM 静态库编出来了'
} else {
  Write-Host '[dry-run] 跳过 meson/ninja'
}

# ---- ❹ 编 JNI ⇒ 一个 .so ----
$jniSrc = Join-Path $repo 'shadow-mobile\native\aec\shadow_aec.cpp'
if (-not (Test-Path $jniSrc)) { Die "JNI 源不在：$jniSrc" }
$wrapperCpp = Join-Path $crateDir 'src\wrapper.cpp'
$wrapperInc = Join-Path $crateDir 'src'

$abslBuild = Join-Path $buildDir 'subprojects\abseil-cpp-20240722.0'
$libs = @(Get-ChildItem $buildDir -Recurse -Filter '*.a' -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName })
if ($libs.Count -eq 0) { Die '没找到静态库 ⇒ ⇒ meson 那一步没成功' }
Ok ("静态库 " + $libs.Count + " 个")

$outSo = Join-Path $WorkDir 'libshadow_aec.so'
$incArgs = @('-I', $wrapperInc, '-I', $webrtcInc, '-I', $abslSrc)
if (Test-Path $abslBuild) { $incArgs += @('-I', $abslBuild) }
$groupArgs = @('-Wl,--start-group') + $libs + @('-Wl,--end-group')
# ⚠️ **驱动路径不许出现在参数里** —— 它是**命令**，不是输入文件 ⇒ ⇒
# ⚠️ 当成输入给 clang++ ⇒ ⇒ 链接器会去读那个 `.cmd`（"unknown directive: @"）。
$cmd = @('-std=c++17', '-O2', '-fPIC', '-shared') +
       $incArgs + @('-DWEBRTC_HAS_INTERNAL_HEADERS', '-Wno-unused-parameter') +
       @($wrapperCpp, $jniSrc, '-o', $outSo) + $groupArgs + @('-llog', '-lm')
Write-Host ('编译：' + $clangxx + ' ' + ($cmd -join ' '))
if (-not $DryRun) {
  & $clangxx @cmd
  if ($LASTEXITCODE -ne 0) { Die "clang++ 失败（exit=$LASTEXITCODE）" }
  if (-not (Test-Path $outSo)) { Die '没产出 .so' }
  $size = (Get-Item $outSo).Length
  Ok "libshadow_aec.so = $size B"
  $dest = Join-Path $repo 'shadow-mobile\android\app\src\main\jniLibs\arm64-v8a\libshadow_aec.so'
  Copy-Item -LiteralPath $outSo -Destination $dest -Force
  Ok "落进 jniLibs：$dest"
} else {
  Write-Host '[dry-run] 跳过 clang++'
}

Write-Host ''
Ok 'EXIT=0'