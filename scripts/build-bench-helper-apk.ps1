# 生成 ORT EP 探针图 ＋ 编 bench-helper-apk 的 APK。
#
# WHY 这份脚本存在：
#   探针那张图是**合成**的（不下载），而 `*.onnx` 被仓库 gitignore ⇒ ⇒ 全新 clone 的
#   仓**没有**那张图 ⇒ ⇒ 若没人先生成，APK 照样编得出来（**缺资产不报错**）⇒ ⇒
#   装机后 `assets.open(...)` 抛异常、被 Activity 的外层 catch 吞掉 ⇒ ⇒ **探针什么都没跑**，
#   而界面与日志都看不出「它压根没跑」⇒ ⇒ 失败长得像成功。
#
#   所以：生成这一步**必须**在编 APK 之前，且**失败就要当场失败**。
#
# 文件名不写死：从 Kotlin 的 `inputSide` 推导（`probe_conv_gemm_$inputSide.onnx`）
#   ⇒ ⇒ 改输入边长时，名字**跟着**变 ⇒ ⇒ 不会「改了码却忘了改名」（那坑撞过：
#   曾把 224 输入的模型当 256 喂 ⇒ 每个 EP 都报 "Got: 256 Expected: 224"）。
#
# 用法：
#   pwsh scripts/build-bench-helper-apk.ps1            # 生成图 ＋ 编 APK
#   pwsh scripts/build-bench-helper-apk.ps1 -SkipApk  # 只生成图并校验

param(
    [switch]$SkipApk
)

$ErrorActionPreference = 'Stop'

$Repo = Split-Path -Parent $PSScriptRoot
$Crate = Join-Path $Repo 'bench-helper-apk/tools/onnx-probe/Cargo.toml'
$ApkDir = Join-Path $Repo 'bench-helper-apk'
$Assets = Join-Path $ApkDir 'app/src/main/assets'
$Kotlin = Join-Path $ApkDir 'app/src/main/java/com/shadow/benchhelper/OrtEpProbeActivity.kt'
$Golden = Join-Path $Repo 'fixtures/probe-model-golden.json'

Write-Host '== 1/4 读 Kotlin 的 inputSide（名字的唯一真相源）=='
if (-not (Test-Path $Kotlin)) { throw "找不到 OrtEpProbeActivity.kt：$Kotlin" }
$src = Get-Content -Raw -Encoding UTF8 $Kotlin
$m = [regex]::Match($src, 'private val inputSide = (\d+)')
if (-not $m.Success) { throw '在 Kotlin 里读不到 inputSide（那张图的输入边长）' }
$Side = [int]$m.Groups[1].Value
$Name = "probe_conv_gemm_$Side.onnx"
Write-Host "   inputSide = $Side  =>  $Name"

Write-Host '== 2/4 编 Rust 工具（零依赖）=='
cargo build --release --manifest-path $Crate
if ($LASTEXITCODE -ne 0) { throw "onnx-probe 编不过（exit $LASTEXITCODE）" }
$exe = Join-Path $Repo 'bench-helper-apk/tools/onnx-probe/target/release/onnx-probe.exe'
if (-not (Test-Path $exe)) { $exe = Join-Path $Repo 'bench-helper-apk/tools/onnx-probe/target/release/onnx-probe' }
if (-not (Test-Path $exe)) { throw '找不到编出来的 onnx-probe 可执行文件' }

Write-Host '== 3/4 生成那张图 ＋ 与入仓基准对账 =='
New-Item -ItemType Directory -Force -Path $Assets | Out-Null
$asset = Join-Path $Assets $Name
& $exe make --out $asset --size $Side
if ($LASTEXITCODE -ne 0) { throw "生成失败（exit $LASTEXITCODE）" }
$got = (& $exe digest $asset) -replace '^DIGEST ', ''
$want = (Get-Content -Raw -Encoding UTF8 $Golden | ConvertFrom-Json).full_digest
if ($got -ne $want) { throw "那张图与入仓基准对不上：$got != $want" }
Write-Host "   摘要一致：$got"

if ($SkipApk) {
    Write-Host '== 跳过编 APK（-SkipApk）=='
    exit 0
}

Write-Host '== 4/4 编 APK =='
Push-Location $ApkDir
try {
    & ./gradlew.bat assembleDebug
    if ($LASTEXITCODE -ne 0) { throw "gradle assembleDebug 失败（exit $LASTEXITCODE）" }
} finally {
    Pop-Location
}
$apk = Join-Path $ApkDir 'app/build/outputs/apk/debug/app-debug.apk'
if (-not (Test-Path $apk)) { throw "APK 不在预期位置：$apk" }
Write-Host "APK：$apk（$((Get-Item $apk).Length) B）"
Write-Host "资产：$asset（$((Get-Item $asset).Length) B）"