<#
.SYNOPSIS
    从 **已有的 DLL** 生成 MSVC 导入库（import .lib）—— 出包前的一步。

.DESCRIPTION
    为什么需要它（2026-12-14 桌面端出包一刀实测）：

    · 桌面端这条链的链接参数里有两枚导入库：sherpa-onnx-c-api.lib + onnxruntime.lib
      （由 sherpa-onnx-sys 的构建脚本发出 cargo:rustc-link-lib=dylib=… ⇒ ⇒ MSVC 链接器
      按 <名字>.lib 找导入库 ⇒ ⇒ **只放 .dll 不够** ⇒ ⇒ 少一个就是
      "LINK : fatal error LNK1181: 无法打开输入文件 sherpa-onnx-c-api.lib"）。

    · 上游那两份导入库来自 GitHub 上的 sherpa-onnx 预编译包
      （sherpa-onnx-v1.13.8-win-x64-shared-MT-Release-lib.tar.bz2 的 lib/ 目录），
      而 **那条下载通道本机不通** ⇒ ⇒ 构建脚本自己去下载会直接死在编译期
      （Network Error … os error 10060）。

    ⇒ ⇒ 所以：**用 DLL 自己生成导入库** —— dumpbin /exports 读导出表
      ⇒ ⇒ 写成 .def ⇒ ⇒ lib.exe /DEF 生成导入库 ⇒ ⇒ **全程离线、只用本机 MSVC 工具**。

    · 导入库是**惰性**的：只有被引用到的符号才会被导入 ⇒ ⇒
      而 Rust 侧引用的是 C API **函数** ⇒ ⇒ 全部按函数导出即可（无需区分数据导出）。

.PARAMETER BinDir
    DLL 所在目录（默认 shadow-desktop/src-tauri/resources/bin）——
    也就是 SHERPA_ONNX_LIB_DIR 指的那个目录。

.EXAMPLE
    pwsh -File scripts/make-windows-import-libs.ps1
#>
[CmdletBinding()]
param(
    [string]$BinDir = (Join-Path $PSScriptRoot '..\shadow-desktop\src-tauri\resources\bin')
)

$ErrorActionPreference = 'Stop'

function Resolve-MsvcTool {
    param([string]$Name)

    $vswhere = 'C:\Program Files (x86)\Microsoft Visual Studio\Installer\vswhere.exe'
    if (Test-Path $vswhere) {
        $root = & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
        if ($root) {
            $hit = Get-ChildItem (Join-Path $root 'VC\Tools\MSVC') -Directory -ErrorAction SilentlyContinue |
                Sort-Object Name -Descending |
                ForEach-Object { Join-Path $_.FullName ('bin\Hostx64\x64\' + $Name) } |
                Where-Object { Test-Path $_ } |
                Select-Object -First 1
            if ($hit) { return $hit }
        }
    }

    foreach ($base in @($env:ProgramFiles, "C:\Program Files (x86)")) {
        if (-not $base) { continue }
        $hit = Get-ChildItem $base -Directory -Filter 'Microsoft Visual Studio' -ErrorAction SilentlyContinue |
            ForEach-Object { Get-ChildItem $_.FullName -Directory -ErrorAction SilentlyContinue } |
            ForEach-Object { Get-ChildItem (Join-Path $_.FullName 'VC\Tools\MSVC') -Directory -ErrorAction SilentlyContinue } |
            Sort-Object Name -Descending |
            ForEach-Object { Join-Path $_.FullName ('bin\Hostx64\x64\' + $Name) } |
            Where-Object { Test-Path $_ } |
                Select-Object -First 1
        if ($hit) { return $hit }
    }
    return $null
}

$dumpbin = Resolve-MsvcTool 'dumpbin.exe'
$lib     = Resolve-MsvcTool 'lib.exe'
if (-not $dumpbin -or -not $lib) {
    Write-Error '找不到 MSVC 的 dumpbin.exe / lib.exe ⇒ ⇒ 装 Visual Studio 的「使用 C++ 的桌面开发」工作负载即可。'
    exit 2
}

$BinDir = (Resolve-Path $BinDir).Path
Write-Host ("· DLL 目录    ：" + $BinDir)
Write-Host ("· dumpbin.exe ：" + $dumpbin)
Write-Host ("· lib.exe     ：" + $lib)

$made = 0
foreach ($dll in (Get-ChildItem $BinDir -Filter '*.dll' | Sort-Object Name)) {
    $raw = & $dumpbin /exports $dll.FullName 2>&1

    # 导出表行：  <ordinal>  <hint>  <RVA>  <name>
    $names = @()
    foreach ($line in $raw) {
        if ($line -match '^\s+(\d+)\s+([0-9A-Fa-f]+)\s+([0-9A-Fa-f]+)\s+(\S+)\s*$') {
            $names += $Matches[4]
        }
    }

    if ($names.Count -eq 0) {
        Write-Host ("· " + $dll.Name + " —— 没有导出符号（插件型 DLL，运行时按需加载）⇒ ⇒ 不需要导入库")
        continue
    }

    $defPath = Join-Path $BinDir ($dll.BaseName + '.def')
    $libPath = Join-Path $BinDir ($dll.BaseName + '.lib')
    $def = @( ('LIBRARY ' + $dll.BaseName), 'EXPORTS' )
    $def += ($names | ForEach-Object { '    ' + $_ })
    Set-Content -LiteralPath $defPath -Value $def -Encoding ascii

    & $lib /NOLOGO /DEF:$defPath /OUT:$libPath /MACHINE:X64 2>&1 | ForEach-Object { "    $_" }
    if ($LASTEXITCODE -ne 0) {
        Write-Error ("lib.exe 失败：" + $dll.Name + "（exit=" + $LASTEXITCODE + "）")
        exit $LASTEXITCODE
    }
    Write-Host ("· " + $dll.Name + " —— " + $names.Count + " 个导出 ⇒ ⇒ " + (Split-Path $libPath -Leaf) + "（" + (Get-Item $libPath).Length + " 字节）")
    $made++
}

Write-Host ("· 完毕：生成 " + $made + " 枚导入库")
exit 0