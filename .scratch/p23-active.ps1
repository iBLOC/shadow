$ErrorActionPreference = 'Continue'
$out = New-Object System.Collections.ArrayList
function Add-Line($s){ [void]$out.Add([string]$s) }
Add-Line ("=== NOW " + (Get-Date).ToString('o') + " C_FREE=" + (Get-PSDrive C).Free)
Add-Line "=== 20260717 path existence ==="
foreach($p in @('C:\Projects\iBLOC\shadow\.worktrees\camera-fullbleed-20260717','C:\Projects\iBLOC\shadow\.worktrees\openui-tts-20260717','C:\Projects\iBLOC\shadow\.worktrees\camera-fullbleed-20261217','C:\Projects\iBLOC\shadow\.worktrees\openui-tts-20261217')){
  Add-Line ($p + " exists=" + (Test-Path -LiteralPath $p))
}
Add-Line "=== mirage-probe Cargo.toml on master ==="
$m = & git -C 'C:\Projects\iBLOC\shadow' show master:shadow-desktop/mirage-probe/Cargo.toml 2>$null
if($m){ $i=0; foreach($l in $m){ $i++; if($l -match 'paths*=' -or $l -match 'mirage'){ Add-Line ("  L" + $i + ": " + $l) } } }
Add-Line "=== master tracked file referencing host-wire ==="
& git -C 'C:\Projects\iBLOC\shadow' grep -n --fixed-strings 'feat-desktop-host-wire-20261216' master -- 2>$null | ForEach-Object { Add-Line ("  " + $_) }
Add-Line "=== fix-mirage-probe-paths worktree contents ==="
foreach($d in @(Get-ChildItem -LiteralPath 'C:\Projects\iBLOC\shadow\.worktrees\fix-mirage-probe-paths-20261218' -Force -ErrorAction SilentlyContinue)){
  Add-Line ("  " + $d.Name + " len=" + $(if($d.PSIsContainer){'DIR'}else{$d.Length}) + " mtime=" + $d.LastWriteTime.ToString('HH:mm:ss'))
}
Add-Line "=== local menu-redesign dir ==="
Add-Line ("  C:\Projects\iBLOC\.local\menu-redesign-20261217 exists=" + (Test-Path -LiteralPath 'C:\Projects\iBLOC\.local\menu-redesign-20261217'))
Add-Line "=== shadow-desktop/src-tauri/target presence in candidate worktrees ==="
foreach($w in @(Get-ChildItem -LiteralPath 'C:\Projects\iBLOC\shadow\.worktrees' -Directory -Force | Where-Object { (($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0) })){
  $t = Join-Path $w.FullName 'shadow-desktop\src-tauri\target'
  if(Test-Path -LiteralPath $t){
    $i = Get-Item -LiteralPath $t -Force
    Add-Line ("  " + $w.Name + " target mtime=" + $i.LastWriteTime.ToString('yyyy-MM-dd HH:mm:ss'))
  }
}
Add-Line "=== files modified in last 6 min under shadow worktrees (top 40) ==="
$cut = (Get-Date).AddMinutes(-6)
Get-ChildItem -LiteralPath 'C:\Projects\iBLOC\shadow\.worktrees' -Directory -Force | Where-Object { (($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0) } | ForEach-Object {
  try {
    Get-ChildItem -LiteralPath $_.FullName -Recurse -Force -File -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTime -gt $cut } | Select-Object -First 5 | ForEach-Object { Add-Line ("  RECENT|" + $_.FullName + "|" + $_.LastWriteTime.ToString('HH:mm:ss')) }
  } catch {}
}
Add-Line "=== .tgt subdir sizes ==="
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
foreach($d in @(Get-ChildItem -LiteralPath 'C:\Projects\iBLOC\.tgt' -Directory -Force -ErrorAction SilentlyContinue)){
  Add-Line ("  TGT|" + $d.Name + "|" + (RealSize $d.FullName) + "|mtime=" + $d.LastWriteTime.ToString('yyyy-MM-dd HH:mm:ss'))
}
$out | Set-Content -LiteralPath 'C:\Projects\iBLOC\shadow\.scratch\p23-active.txt' -Encoding UTF8
Write-Output ("LINES=" + $out.Count)