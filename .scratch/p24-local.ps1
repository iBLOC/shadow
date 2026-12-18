$ErrorActionPreference = 'Continue'
$out = New-Object System.Collections.ArrayList
function Add-Line($s){ [void]$out.Add([string]$s) }
function RealSize([string]$p){
  if(-not (Test-Path -LiteralPath $p)){ return -1 }
  $sum=[int64]0; $stack=New-Object System.Collections.ArrayList; [void]$stack.Add($p)
  while($stack.Count -gt 0){
    $cur=$stack[$stack.Count-1]; $stack.RemoveAt($stack.Count-1)
    foreach($it in @(Get-ChildItem -LiteralPath $cur -Force -ErrorAction SilentlyContinue)){
      $rp = (($it.Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0)
      if($it.PSIsContainer){ if($rp){ [void]$stack.Add($it.FullName) } } else { if($rp){ $sum=$sum+[int64]$it.Length } }
    }
  }
  return $sum
}
function Dump([string]$p){
  Add-Line ("-- " + $p + " exists=" + (Test-Path -LiteralPath $p))
  if(-not (Test-Path -LiteralPath $p)){ return }
  foreach($it in @(Get-ChildItem -LiteralPath $p -Force -ErrorAction SilentlyContinue | Sort-Object Name)){
    $j = (($it.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0)
    if($it.PSIsContainer){
      $s = if($j){0}else{RealSize $it.FullName}
      Add-Line ("   D|" + $it.Name + "|" + $s + "|j=" + $j + "|mtime=" + $it.LastWriteTime.ToString('MM-dd HH:mm'))
    } else {
      Add-Line ("   F|" + $it.Name + "|" + $it.Length + "|mtime=" + $it.LastWriteTime.ToString('MM-dd HH:mm'))
    }
  }
}
foreach($p in @(
 'C:\Projects\iBLOC\.local\stray',
 'C:\Projects\iBLOC\.local\mirage-window-check-20260717',
 'C:\Projects\iBLOC\.local\pet-merge-20261218',
 'C:\Projects\iBLOC\.local\build-installers-20251215-target',
 'C:\Projects\iBLOC\.local\build-desktop-268b67ef',
 'C:\Projects\iBLOC\.local\build-image-context-20260717',
 'C:\Projects\iBLOC\.local\verify-tally-20260717',
 'C:\Projects\iBLOC\.local\res-commit',
 'C:\Projects\iBLOC\.local\endbrain-family-20260716',
 'C:\Projects\iBLOC\.local\synapse-android-tls',
 'C:\Projects\iBLOC\.local\preserved-20261213',
 'C:\Projects\iBLOC\.local\sherpa-md',
 'C:\Projects\iBLOC\.local\baseline-0.0.1-en',
 'C:\Projects\iBLOC\.local\ort-1.28.2'
)){ Dump $p }
Add-Line "=== shadow\.local real dirs ==="
foreach($p in @('armv7-probe-target','openssl-repro-target','tmp-commit','commit_claim','probe-incr','tmp-hf2','asr-probe','apk','jni-android-tls-20251215','asr-ref-venv')){
  $full = 'C:\Projects\iBLOC\shadow\.local\' + $p
  $cc = Test-Path -LiteralPath (Join-Path $full 'Cargo.toml')
  $ct = Test-Path -LiteralPath (Join-Path $full 'CACHEDIR.TAG')
  Add-Line ("  SL|" + $p + "|size=" + (RealSize $full) + "|Cargo.toml=" + $cc + "|CACHEDIR.TAG=" + $ct)
}
Add-Line "=== extra sizes ==="
foreach($p in @(
 'C:\Projects\iBLOC\shadow\.worktrees\openui-tts-20261217',
 'C:\Projects\iBLOC\shadow\.worktrees\feat-mobile-openui-20261210\shadow-mobile\.dart_tool',
 'C:\Projects\iBLOC\neuron\.worktrees\feat-lowvram-h3-design-20261214\target',
 'C:\Projects\iBLOC\shadow\.local\armv7-probe-target\Cargo.toml'
)){
  Add-Line ("  X|" + $p + "|" + (RealSize $p) + "|exists=" + (Test-Path -LiteralPath $p))
}
Add-Line ("=== NOW " + (Get-Date).ToString('o') + " C_FREE=" + (Get-PSDrive C).Free)
$out | Set-Content -LiteralPath 'C:\Projects\iBLOC\shadow\.scratch\p24-local.txt' -Encoding UTF8
Write-Output ("LINES=" + $out.Count)