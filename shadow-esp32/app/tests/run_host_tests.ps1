# SPDX-License-Identifier: Apache-2.0
#
# 宿主端判据跑法（Windows）—— 纯 C 模块（app/src/vad.c）不依赖 Zephyr。
#
# 自动定位 MSVC（cl.exe）并把 INCLUDE/LIB 摆好；也可以用 -Cc 指定别的编译器。
# 用 gcc/clang 跑的话不需要这一步（头文件由工具链自带）。
param(
  [string]$Cc = $env:CC
)

$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$app = Split-Path -Parent $here

function Initialize-MsvcEnv {
  $vsRoot = 'C:\Program Files\Microsoft Visual Studio'
  $vs = Get-ChildItem $vsRoot -Directory -ErrorAction SilentlyContinue |
    ForEach-Object { Get-ChildItem $_.FullName -Directory -ErrorAction SilentlyContinue } |
    Where-Object { $_.Name -in @('Enterprise','Professional','Community','BuildTools') } |
    Sort-Object FullName -Descending | Select-Object -First 1
  if (-not $vs) { return $null }
  $msvcRoot = Join-Path $vs.FullName 'VC\Tools\MSVC'
  $msvc = Get-ChildItem $msvcRoot -Directory -ErrorAction SilentlyContinue |
    Sort-Object Name -Descending | Select-Object -First 1
  if (-not $msvc) { return $null }
  $cl = Join-Path $msvc.FullName 'bin\HostX64\x64\cl.exe'
  if (-not (Test-Path $cl)) { return $null }
  $kits = 'C:\Program Files (x86)\Windows Kits\10'
  $kv = (Get-ChildItem (Join-Path $kits 'Include') -Directory -ErrorAction SilentlyContinue |
    Sort-Object Name -Descending | Select-Object -First 1).Name
  if (-not $kv) { return $null }
  $env:INCLUDE = (Join-Path $msvc.FullName 'include') + ';' +
    (Join-Path $kits "Include\$kv\ucrt") + ';' +
    (Join-Path $kits "Include\$kv\shared") + ';' +
    (Join-Path $kits "Include\$kv\um")
  $env:LIB = (Join-Path $msvc.FullName 'lib\x64') + ';' +
    (Join-Path $kits "Lib\$kv\ucrt\x64") + ';' +
    (Join-Path $kits "Lib\$kv\um\x64")
  return $cl
}

$out = Join-Path ([System.IO.Path]::GetTempPath()) 'vad_host_test.exe'

if ($Cc) {
  & $Cc -std=c99 -Wall -Wextra -Werror -Wno-unused-command-line-argument -O1 `
    -I (Join-Path $app 'src/include') `
    (Join-Path $app 'src/vad.c') (Join-Path $here 'vad_host_test.c') `
    -o $out -lm
  if ($LASTEXITCODE -ne 0) { throw ('编译失败 EXIT=' + $LASTEXITCODE) }
} else {
  $cl = Initialize-MsvcEnv
  if (-not $cl) {
    Write-Error '找不到编译器 —— 装 Visual Studio Build Tools，或用 -Cc <gcc/clang 路径>'
    exit 2
  }
  # ⚠️ /utf-8 —— 源文件里有中文注释；不指定的话 MSVC 会按 GBK 解码
  # ⇒ ⇒ 多字节字符会吃掉引号 ⇒ ⇒ 「常量中有换行符」那一族编译错误。
  & $cl /nologo /utf-8 /std:c11 /W4 /WX /O2 "/Fe:$out" `
    "/I$(Join-Path $app 'src/include')" `
    (Join-Path $app 'src/vad.c') (Join-Path $here 'vad_host_test.c')
  if ($LASTEXITCODE -ne 0) { throw ('编译失败 EXIT=' + $LASTEXITCODE) }
}

& $out
exit $LASTEXITCODE
