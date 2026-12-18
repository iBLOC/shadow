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
      if($it.PSIsContainer){ if($rp){ [void]$stack.Add($it.FullName) } }
      else { if($rp){ $sum=$sum+[int64]$it.Length } }
    }
  }
  return $sum
}
Add-Line ("=== NOW " + (Get-Date).ToString('o') + " C_FREE=" + (Get-PSDrive C).Free)

Add-Line "=== WT DIR LISTINGS ==="
foreach($root in @('C:\Projects\iBLOC\shadow\.worktrees','C:\Projects\iBLOC\mirage\.worktrees','C:\Projects\iBLOC\neuron\.worktrees')){
  Add-Line ("-- " + $root)
  foreach($d in @(Get-ChildItem -LiteralPath $root -Directory -Force -ErrorAction SilentlyContinue | Sort-Object Name)){
    $isJ = (($d.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0)
    $n = 0
    if(-not $isJ){ $n = @(Get-ChildItem -LiteralPath $d.FullName -Force -ErrorAction SilentlyContinue).Count }
    Add-Line ("DIR|" + $d.Name + "|junction=" + $isJ + "|children=" + $n)
  }
}

Add-Line "=== CANDIDATE SIZES ==="
$cands = @(
 'C:\Projects\iBLOC\shadow\.worktrees\build-release-0.0.1-20261213',
 'C:\Projects\iBLOC\shadow\.worktrees\ci-mirage-checkout-20261216',
 'C:\Projects\iBLOC\shadow\.worktrees\endbrain-family-gate-20261216',
 'C:\Projects\iBLOC\shadow\.worktrees\feat-auto-20261214-befaf470',
 'C:\Projects\iBLOC\shadow\.worktrees\feat-auto-20261216-3cada399',
 'C:\Projects\iBLOC\shadow\.worktrees\feat-auto-20261216-97eb63fd',
 'C:\Projects\iBLOC\shadow\.worktrees\feat-auto-20261216-cb17bd38',
 'C:\Projects\iBLOC\shadow\.worktrees\feat-auto-20261217-9b4b19f9',
 'C:\Projects\iBLOC\shadow\.worktrees\feat-auto-20261217-ddbe8c7e',
 'C:\Projects\iBLOC\shadow\.worktrees\feat-desktop-menu-native-20261216',
 'C:\Projects\iBLOC\shadow\.worktrees\feat-desktop-menu-overlay-20261215',
 'C:\Projects\iBLOC\shadow\.worktrees\feat-desktop-mirage-wire-20261216',
 'C:\Projects\iBLOC\shadow\.worktrees\feat-endbrain-residue-20261216',
 'C:\Projects\iBLOC\shadow\.worktrees\gate-tally-20261217',
 'C:\Projects\iBLOC\shadow\.worktrees\image-context-desktop-20261217',
 'C:\Projects\iBLOC\shadow\.worktrees\menu-redesign-20261217',
 'C:\Projects\iBLOC\shadow\.worktrees\merge-master-20261216',
 'C:\Projects\iBLOC\shadow\.worktrees\visual-pull-20261217',
 'C:\Projects\iBLOC\neuron\.worktrees\endbrain-residue-20261216',
 'C:\Projects\iBLOC\neuron-head-20261217',
 'C:\Projects\iBLOC\shadow\.worktrees\feat-mobile-openui-20260710',
 'C:\Projects\iBLOC\shadow\.worktrees\openui-tts-20260717',
 'C:\Projects\iBLOC\shadow\.worktrees\feat-natural-motion-host-20261218',
 'C:\Projects\iBLOC\shadow\.worktrees\camera-fullbleed-20261217',
 'C:\Projects\iBLOC\shadow\.worktrees\build-release-master-20261217',
 'C:\Projects\iBLOC\shadow\.worktrees\fix-mirage-probe-paths-20261218'
)
foreach($c in $cands){
  $b = RealSize $c
  $mt = '-'
  if(Test-Path -LiteralPath $c){ $mt = (Get-Item -LiteralPath $c -Force).LastWriteTime.ToString('yyyy-MM-dd HH:mm:ss') }
  Add-Line ("SZ|" + $c + "|" + $b + "|mtime=" + $mt)
}

Add-Line "=== TARGET DIRS ==="
$targets = @(
 'C:\Projects\iBLOC\shadow\.worktrees\image-context-desktop-20261217\shadow-desktop\src-tauri\target',
 'C:\Projects\iBLOC\shadow\.worktrees\build-release-master-20261217\shadow-desktop\src-tauri\target',
 'C:\Projects\iBLOC\shadow\.worktrees\camera-fullbleed-20261217\shadow-mobile\build',
 'C:\Projects\iBLOC\shadow\.worktrees\feat-mobile-openui-20260710\shadow-mobile\build',
 'C:\Projects\iBLOC\shadow\.worktrees\feat-mobile-openui-20261210\shadow-mobile\build',
 'C:\Projects\iBLOC\neuron\.worktrees\feat-lowvram-h3-design-20261214\.target-lowvram',
 'C:\Projects\iBLOC\neuron\.worktrees\feat-lowvram-h3-design-20261214\.target-lowvram-nofeat',
 'C:\Projects\iBLOC\shadow\.local\armv7-probe-target',
 'C:\Projects\iBLOC\shadow\.local\openssl-repro-target',
 'C:\Projects\iBLOC\shadow\benchmark\target',
 'C:\Projects\iBLOC\shadow\shadow-mobile\build',
 'C:\Projects\iBLOC\shadow\shadow-mobile\.dart_tool',
 'C:\Projects\iBLOC\neuron\target',
 'C:\Projects\iBLOC\mirage\target',
 'C:\Projects\iBLOC\.tgt\nm-shadow',
 'C:\Projects\iBLOC\mirage\.worktrees\feat-motion-format-20261215\target',
 'C:\Projects\iBLOC\mirage\.worktrees\feat-abi-motion-pose-20261216\target',
 'C:\Projects\iBLOC\mirage\.worktrees\feat-host-artifact-20261216\target'
)
foreach($t in $targets){
  $b = RealSize $t
  $mt = '-'
  if(Test-Path -LiteralPath $t){ $mt = (Get-Item -LiteralPath $t -Force).LastWriteTime.ToString('yyyy-MM-dd HH:mm:ss') }
  Add-Line ("TG|" + $t + "|" + $b + "|mtime=" + $mt)
}
$out | Set-Content -LiteralPath 'C:\Projects\iBLOC\shadow\.scratch\p21-sizes.txt' -Encoding UTF8
Write-Output ("LINES=" + $out.Count)