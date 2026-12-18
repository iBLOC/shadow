$ErrorActionPreference = 'Continue'
$log = New-Object System.Collections.ArrayList
function L($s){ [void]$log.Add([string]$s); Write-Output ([string]$s) }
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
L ("=== PHASE3 VERIFY " + (Get-Date).ToString('o'))

# --- leftover of openui-tts
$leftover = 'C:\Projects\iBLOC\shadow\.worktrees\openui-tts-20261217'
if(Test-Path -LiteralPath $leftover){
  L ("LEFTOVER-EXISTS|size=" + (RealSize $leftover))
  foreach($it in @(Get-ChildItem -LiteralPath $leftover -Force -ErrorAction SilentlyContinue)){ L ("  LEF|" + $it.Name + "|" + $(if($it.PSIsContainer){'DIR'}else{$it.Length})) }
  $reg = (& git -C 'C:\Projects\iBLOC\shadow' worktree list --porcelain | Select-String -SimpleMatch $leftover)
  if($reg){ L ("  STILL-REGISTERED") } else { L ("  NOT-REGISTERED (registration already pruned)") }
  Set-Location -LiteralPath 'C:\Users\87462\AppData\Local\Temp'
  $trashExe = 'C:\Users\87462\.minimax\bin\mavis-trash-f474ea6c95d1.cmd'
  $before = RealSize $leftover
  $o = & $trashExe $leftover 2>&1
  $rc = $LASTEXITCODE
  $after = if(Test-Path -LiteralPath $leftover){ RealSize $leftover } else { 0 }
  L ("LEFTOVER-TRASHED|rc=" + $rc + "|before=" + $before + "|after=" + $after)
} else { L "LEFTOVER-ABSENT" }

# --- worktree registry state
foreach($r in @('C:\Projects\iBLOC\shadow','C:\Projects\iBLOC\mirage','C:\Projects\iBLOC\neuron')){
  $n = @(& git -C $r worktree list --porcelain | Select-String -SimpleMatch '^worktree ').Count
  L ("WTREG|" + $r + "|count=" + $n)
}
L "--- shadow worktree list ---"
& git -C 'C:\Projects\iBLOC\shadow' worktree list --porcelain | Select-String -SimpleMatch '^worktree ' | ForEach-Object { L ("  " + $_.Line) }

# --- main checkout untouched
$ms = @(& git -C 'C:\Projects\iBLOC\shadow' status --porcelain | Where-Object { $_.ToString().Trim() -ne '' })
L ("MAIN-CHECKOUT dirty items=" + $ms.Count)
$mn = @(& git -C 'C:\Projects\iBLOC\neuron' status --porcelain | Where-Object { $_.ToString().Trim() -ne '' })
L ("NEURON-MAIN dirty items=" + $mn.Count)
L ("MAIN-CHECKOUT head=" + (& git -C 'C:\Projects\iBLOC\shadow' rev-parse HEAD).Trim())
L ("SHARED-NODE_MODULES exists=" + (Test-Path -LiteralPath 'C:\Projects\iBLOC\shadow\shadow-desktop\node_modules') + "|size=" + (RealSize 'C:\Projects\iBLOC\shadow\shadow-desktop\node_modules'))

# --- protected paths still alive
foreach($p in @(
 'C:\Projects\iBLOC\shadow\.worktrees\feat-natural-motion-host-20261218',
 'C:\Projects\iBLOC\shadow\.worktrees\fix-mirage-probe-paths-20261218',
 'C:\Projects\iBLOC\mirage\.worktrees\feat-desktop-host-wire-20261216',
 'C:\Projects\iBLOC\mirage\.worktrees\feat-natural-motion-20261218',
 'C:\Projects\iBLOC\mirage\.worktrees\feat-motion-format-20261215',
 'C:\Projects\iBLOC\mirage\.worktrees\feat-abi-motion-pose-20261216',
 'C:\Projects\iBLOC\mirage\.worktrees\feat-host-artifact-20261216',
 'C:\Projects\iBLOC\.tgt\nm-desktop-fix',
 'C:\Projects\iBLOC\.local\merge-exec-20261217',
 'C:\Projects\iBLOC\.local\natural-merge-20261218',
 'C:\Users\87462\AppData\Local\Temp\shadow-ledger\baseline-head',
 'C:\Projects\iBLOC\neuron\.worktrees\feat-lowvram-h3-design-20261214'
)){
  L ("PROTECTED|" + $p + "|exists=" + (Test-Path -LiteralPath $p) + "|size=" + (RealSize $p))
}

# --- remaining dir counts
L ("SHADOW-WT-DIRS=" + @(Get-ChildItem -LiteralPath 'C:\Projects\iBLOC\shadow\.worktrees' -Directory -Force -ErrorAction SilentlyContinue).Count)
L ("NEURON-WT-DIRS=" + @(Get-ChildItem -LiteralPath 'C:\Projects\iBLOC\neuron\.worktrees' -Directory -Force -ErrorAction SilentlyContinue).Count)
$tot=[int64]0
foreach($d in @(Get-ChildItem -LiteralPath 'C:\Projects\iBLOC\.local' -Force -ErrorAction SilentlyContinue)){
  if($d.PSIsContainer){ if((($d.Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0)){ $tot=$tot+[int64](RealSize $d.FullName) } } else { $tot=$tot+[int64]$d.Length }
}
L ("LOCAL-TOTAL-NOW=" + $tot)
$tot2=[int64]0
foreach($d in @(Get-ChildItem -LiteralPath 'C:\Projects\iBLOC\shadow\.local' -Force -ErrorAction SilentlyContinue)){
  if($d.PSIsContainer){ if((($d.Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0)){ $tot2=$tot2+[int64](RealSize $d.FullName) } } else { $tot2=$tot2+[int64]$d.Length }
}
L ("SHADOW-LOCAL-TOTAL-NOW=" + $tot2)
L ("C_FREE_NOW=" + (Get-PSDrive C).Free)
L ("=== PHASE3 END " + (Get-Date).ToString('o'))
$log | Set-Content -LiteralPath 'C:\Projects\iBLOC\shadow\.scratch\p28-verify-log.txt' -Encoding UTF8