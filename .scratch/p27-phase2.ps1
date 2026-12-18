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
$freeBefore = (Get-PSDrive C).Free
L ("=== PHASE2 START " + (Get-Date).ToString('o'))
L ("C_FREE_BEFORE_P2=" + $freeBefore)
$sumA2=[int64]0

$retry = @(
 @{repo='C:\Projects\iBLOC\shadow'; def='master'; p='C:\Projects\iBLOC\shadow\.worktrees\feat-desktop-mirage-wire-20261216'},
 @{repo='C:\Projects\iBLOC\shadow'; def='master'; p='C:\Projects\iBLOC\shadow\.worktrees\feat-endbrain-residue-20261216'},
 @{repo='C:\Projects\iBLOC\shadow'; def='master'; p='C:\Projects\iBLOC\shadow\.worktrees\image-context-desktop-20261217'},
 @{repo='C:\Projects\iBLOC\shadow'; def='master'; p='C:\Projects\iBLOC\shadow\.worktrees\menu-redesign-20261217'},
 @{repo='C:\Projects\iBLOC\shadow'; def='master'; p='C:\Projects\iBLOC\shadow\.worktrees\openui-tts-20261217'}
)
$sharedNM = 'C:\Projects\iBLOC\shadow\shadow-desktop\node_modules'
foreach($c in $retry){
  $p = $c.p
  if(-not (Test-Path -LiteralPath $p)){ L ("P2-NOTEXIST|" + $p); continue }
  # --- four criteria, recomputed now
  $defSha = (& git -C $c.repo rev-parse $c.def 2>$null).Trim()
  $head = (& git -C $p rev-parse HEAD 2>$null).Trim()
  & git -C $c.repo merge-base --is-ancestor $head $defSha 2>$null
  $merged = ($LASTEXITCODE -eq 0)
  $dirty = @(& git -C $p status --porcelain 2>$null | Where-Object { $_.ToString().Trim() -ne '' }).Count
  $uniq = (& git -C $c.repo rev-list --count ($defSha + '..' + $head) 2>$null).Trim()
  L ("P2-CRITERIA|" + $p + "|def=" + $defSha + "|merged=" + $merged + "|dirty=" + $dirty + "|uniq=" + $uniq)
  if(-not $merged -or $dirty -ne 0 -or $uniq -ne '0'){ L ("P2-SKIP-CRITERIA|" + $p); continue }
  # --- detach every junction/symlink that points OUTSIDE the worktree (link only, target untouched)
  $rootFull = (Resolve-Path -LiteralPath $p).Path
  $level = New-Object System.Collections.ArrayList; [void]$level.Add($rootFull)
  $links = New-Object System.Collections.ArrayList
  for($d=0; $d -lt 4; $d++){
    $next = New-Object System.Collections.ArrayList
    foreach($dir in $level){
      foreach($k in @(Get-ChildItem -LiteralPath $dir -Force -ErrorAction SilentlyContinue)){
        if((($k.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0)){
          $tp = $null
          try { $tg = (Get-Item -LiteralPath $k.FullName -Force).Target; if($tg){ if($tg -is [array]){ $tp = $tg[0] } else { $tp = $tg } } } catch {}
          if($tp){
            try { $tp = [IO.Path]::GetFullPath($tp) } catch {}
            if(-not $tp.StartsWith($rootFull, [StringComparison]::OrdinalIgnoreCase)){ [void]$links.Add(@{link=$k.FullName; target=$tp; type=$k.LinkType}) }
          }
        } elseif($k.PSIsContainer){ [void]$next.Add($k.FullName) }
      }
      if($next.Count -gt 40000){ break }
    }
    $level = $next
    if($level.Count -eq 0){ break }
  }
  if($links.Count -eq 0){ L ("P2-NOLINK|" + $p) }
  foreach($l in $links){
    $tExistBefore = Test-Path -LiteralPath $l.target
    $tSizeBefore = if($tExistBefore){ RealSize $l.target } else { -1 }
    try { [System.IO.Directory]::Delete($l.link) } catch { L ("  LINKDEL-ERR|" + $l.link + "|" + $_.Exception.Message) }
    $tExistAfter = Test-Path -LiteralPath $l.target
    $tSizeAfter = if($tExistAfter){ RealSize $l.target } else { -1 }
    L ("  LINKDETACH|" + $l.link + "|type=" + $l.type + "|target=" + $l.target + "|targetExistsBefore=" + $tExistBefore + "|targetExistsAfter=" + $tExistAfter + "|targetSizeBefore=" + $tSizeBefore + "|targetSizeAfter=" + $tSizeAfter)
  }
  $dirty2 = @(& git -C $p status --porcelain 2>$null | Where-Object { $_.ToString().Trim() -ne '' }).Count
  if($dirty2 -ne 0){ L ("P2-DIRTY-AFTER-LINK|" + $p + "|dirty=" + $dirty2); continue }
  $before = RealSize $p
  $rm = & git -C $c.repo worktree remove $p 2>&1
  $rc = $LASTEXITCODE
  $forced = 'no'
  if($rc -ne 0){
    $rm = & git -C $c.repo worktree remove --force $p 2>&1
    $rc = $LASTEXITCODE; $forced = 'yes-status-clean'
  }
  $after = if(Test-Path -LiteralPath $p){ RealSize $p } else { 0 }
  if($after -eq 0){ $sumA2 = $sumA2 + [int64]$before }
  L ("P2-REMOVE|" + $p + "|rc=" + $rc + "|force=" + $forced + "|before=" + $before + "|after=" + $after)
  if($rc -ne 0){ L ("  out: " + (($rm | Select-Object -First 6) -join ' | ')) }
}
L ("GROUP_A2_FREED=" + $sumA2)
L ("SHARED_NM_EXISTS=" + (Test-Path -LiteralPath $sharedNM) + "|size=" + (RealSize $sharedNM))

# ---- GROUP C retry : flutter build output of feat-mobile-openui-20261210
$proj = 'C:\Projects\iBLOC\shadow\.worktrees\feat-mobile-openui-20261210\shadow-mobile'
$bdir = Join-Path $proj 'build'
if(Test-Path -LiteralPath $bdir){
  $before = RealSize $bdir
  Push-Location -LiteralPath $proj
  $o = & flutter clean 2>&1
  $rc = $LASTEXITCODE
  Pop-Location
  $after = if(Test-Path -LiteralPath $bdir){ RealSize $bdir } else { 0 }
  if($after -eq $before){
    L ("FL2-NOOP|rc=" + $rc + "|out=" + (($o | Select-Object -First 5) -join ' / '))
    Set-Location -LiteralPath 'C:\Users\87462\AppData\Local\Temp'
    $trashExe = 'C:\Users\87462\.minimax\bin\mavis-trash-f474ea6c95d1.cmd'
    $to = & $trashExe $bdir 2>&1
    $trc = $LASTEXITCODE
    $after2 = if(Test-Path -LiteralPath $bdir){ RealSize $bdir } else { 0 }
    L ("FL2-TRASH|" + $bdir + "|rc=" + $trc + "|before=" + $before + "|after=" + $after2)
    if($after2 -eq 0){ L ("GROUP_C_FREED=" + ([int64]$before) + " (trash-pending)") }
    else { L ("GROUP_C_FREED=0") }
  } else {
    L ("FL2-CLEAN|" + $bdir + "|rc=" + $rc + "|before=" + $before + "|after=" + $after)
    L ("GROUP_C_FREED=" + ([int64]$before - [int64]$after))
  }
} else { L ("FL2-ABSENT|" + $bdir); L "GROUP_C_FREED=0" }

foreach($r in @('C:\Projects\iBLOC\shadow','C:\Projects\iBLOC\mirage','C:\Projects\iBLOC\neuron')){ & git -C $r worktree prune 2>&1 | Out-Null; L ("PRUNE2|" + $r + "|rc=" + $LASTEXITCODE) }
$freeAfter = (Get-PSDrive C).Free
L ("C_FREE_AFTER_P2=" + $freeAfter)
L ("C_FREE_DELTA_P2=" + ([int64]$freeAfter - [int64]$freeBefore))
L ("=== PHASE2 END " + (Get-Date).ToString('o'))
$log | Set-Content -LiteralPath 'C:\Projects\iBLOC\shadow\.scratch\p27-phase2-log.txt' -Encoding UTF8
