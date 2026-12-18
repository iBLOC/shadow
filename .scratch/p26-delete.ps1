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
# ---- reparse-point scan (depth<=3), returns array of outside-target reparse points
function FindOutsideLinks([string]$root){
  $bad = New-Object System.Collections.ArrayList
  $rootFull = (Resolve-Path -LiteralPath $root).Path
  $level = New-Object System.Collections.ArrayList
  [void]$level.Add($rootFull)
  for($d=0; $d -lt 3; $d++){
    $next = New-Object System.Collections.ArrayList
    foreach($dir in $level){
      $kids = @(Get-ChildItem -LiteralPath $dir -Force -ErrorAction SilentlyContinue)
      foreach($k in $kids){
        if((($k.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0)){
          $t = $null
          try { $t = (Get-Item -LiteralPath $k.FullName -Force).Target } catch {}
          $tp = $null
          if($t){ if($t -is [array]){ $tp = $t[0] } else { $tp = $t } }
          if($tp){
            try { $rp2 = [IO.Path]::GetFullPath($tp) } catch { $rp2 = $tp }
            if(-not $rp2.StartsWith($rootFull, [StringComparison]::OrdinalIgnoreCase)){
              [void]$bad.Add($k.FullName + " => " + $rp2)
            }
          }
        } else {
          if($k.PSIsContainer){ [void]$next.Add($k.FullName) }
        }
      }
      if($next.Count -gt 30000){ break }
    }
    $level = $next
    if($level.Count -eq 0){ break }
  }
  return $bad
}

L ("=== CLEANUP START " + (Get-Date).ToString('o'))
$freeBefore = (Get-PSDrive C).Free
L ("C_FREE_BEFORE=" + $freeBefore)
$sumA=[int64]0; $sumB=[int64]0; $sumC=[int64]0; $sumD=[int64]0

# ================= GROUP A : worktree removal =================
$wtCands = @(
 @{repo='C:\Projects\iBLOC\shadow'; def='master'; p='C:\Projects\iBLOC\shadow\.worktrees\build-release-0.0.1-20261213'; tag='shadow'},
 @{repo='C:\Projects\iBLOC\shadow'; def='master'; p='C:\Projects\iBLOC\shadow\.worktrees\ci-mirage-checkout-20261216'; tag='shadow'},
 @{repo='C:\Projects\iBLOC\shadow'; def='master'; p='C:\Projects\iBLOC\shadow\.worktrees\endbrain-family-gate-20261216'; tag='shadow'},
 @{repo='C:\Projects\iBLOC\shadow'; def='master'; p='C:\Projects\iBLOC\shadow\.worktrees\feat-auto-20261214-befaf470'; tag='shadow'},
 @{repo='C:\Projects\iBLOC\shadow'; def='master'; p='C:\Projects\iBLOC\shadow\.worktrees\feat-auto-20261216-3cada399'; tag='shadow'},
 @{repo='C:\Projects\iBLOC\shadow'; def='master'; p='C:\Projects\iBLOC\shadow\.worktrees\feat-auto-20261216-97eb63fd'; tag='shadow'},
 @{repo='C:\Projects\iBLOC\shadow'; def='master'; p='C:\Projects\iBLOC\shadow\.worktrees\feat-auto-20261216-cb17bd38'; tag='shadow'},
 @{repo='C:\Projects\iBLOC\shadow'; def='master'; p='C:\Projects\iBLOC\shadow\.worktrees\feat-auto-20261217-9b4b19f9'; tag='shadow'},
 @{repo='C:\Projects\iBLOC\shadow'; def='master'; p='C:\Projects\iBLOC\shadow\.worktrees\feat-auto-20261217-ddbe8c7e'; tag='shadow'},
 @{repo='C:\Projects\iBLOC\shadow'; def='master'; p='C:\Projects\iBLOC\shadow\.worktrees\feat-desktop-menu-overlay-20261215'; tag='shadow'},
 @{repo='C:\Projects\iBLOC\shadow'; def='master'; p='C:\Projects\iBLOC\shadow\.worktrees\feat-desktop-mirage-wire-20261216'; tag='shadow'},
 @{repo='C:\Projects\iBLOC\shadow'; def='master'; p='C:\Projects\iBLOC\shadow\.worktrees\feat-endbrain-residue-20261216'; tag='shadow'},
 @{repo='C:\Projects\iBLOC\shadow'; def='master'; p='C:\Projects\iBLOC\shadow\.worktrees\gate-tally-20261217'; tag='shadow'},
 @{repo='C:\Projects\iBLOC\shadow'; def='master'; p='C:\Projects\iBLOC\shadow\.worktrees\image-context-desktop-20261217'; tag='shadow'},
 @{repo='C:\Projects\iBLOC\shadow'; def='master'; p='C:\Projects\iBLOC\shadow\.worktrees\menu-redesign-20261217'; tag='shadow'},
 @{repo='C:\Projects\iBLOC\shadow'; def='master'; p='C:\Projects\iBLOC\shadow\.worktrees\merge-master-20261216'; tag='shadow'},
 @{repo='C:\Projects\iBLOC\shadow'; def='master'; p='C:\Projects\iBLOC\shadow\.worktrees\openui-tts-20261217'; tag='shadow'},
 @{repo='C:\Projects\iBLOC\shadow'; def='master'; p='C:\Projects\iBLOC\shadow\.worktrees\visual-pull-20261217'; tag='shadow'},
 @{repo='C:\Projects\iBLOC\shadow'; def='master'; p='C:\Projects\iBLOC\.local\pet-merge-20261218\wt-master-after'; tag='pet-merge'},
 @{repo='C:\Projects\iBLOC\shadow'; def='master'; p='C:\Projects\iBLOC\.local\pet-merge-20261218\wt-master-baseline'; tag='pet-merge'},
 @{repo='C:\Projects\iBLOC\shadow'; def='master'; p='C:\Projects\iBLOC\.local\pet-merge-20261218\wt-merge'; tag='pet-merge'},
 @{repo='C:\Projects\iBLOC\neuron'; def='main'; p='C:\Projects\iBLOC\neuron\.worktrees\endbrain-residue-20261216'; tag='neuron'},
 @{repo='C:\Projects\iBLOC\neuron'; def='main'; p='C:\Projects\iBLOC\neuron-head-20261217'; tag='neuron'}
)
foreach($c in $wtCands){
  $p = $c.p
  if(-not (Test-Path -LiteralPath $p)){ L ("SKIP-NOTEXIST|" + $p); continue }
  $defSha = (& git -C $c.repo rev-parse $c.def 2>$null).Trim()
  if(-not $defSha){ L ("SKIP-NODEF|" + $p); continue }
  $head = (& git -C $p rev-parse HEAD 2>$null).Trim()
  if(-not $head){ L ("SKIP-NOHEAD|" + $p); continue }
  & git -C $c.repo merge-base --is-ancestor $head $defSha 2>$null
  $merged = ($LASTEXITCODE -eq 0)
  $dirty = @(& git -C $p status --porcelain 2>$null | Where-Object { $_.ToString().Trim() -ne '' }).Count
  $uniq = (& git -C $c.repo rev-list --count ($defSha + '..' + $head) 2>$null).Trim()
  if(-not $merged -or $dirty -ne 0 -or $uniq -ne '0'){
    L ("SKIP-CRITERIA|" + $p + "|merged=" + $merged + "|dirty=" + $dirty + "|uniq=" + $uniq); continue
  }
  $links = FindOutsideLinks $p
  if($links.Count -gt 0){
    L ("SKIP-LINK|" + $p + "|" + ($links -join ' ; '))
    continue
  }
  $before = RealSize $p
  $rm = & git -C $c.repo worktree remove $p 2>&1
  $rc = $LASTEXITCODE
  $forced = 'no'
  if($rc -ne 0){
    $dirty2 = @(& git -C $p status --porcelain 2>$null | Where-Object { $_.ToString().Trim() -ne '' }).Count
    if($dirty2 -eq 0 -and (Test-Path -LiteralPath $p)){
      $rm = & git -C $c.repo worktree remove --force $p 2>&1
      $rc = $LASTEXITCODE
      $forced = 'yes-status-clean'
    }
  }
  $after = if(Test-Path -LiteralPath $p){ RealSize $p } else { 0 }
  $freed = [int64]$before - [int64]$after
  if($after -eq 0){ $sumA = $sumA + [int64]$before }
  L ("WT-REMOVE|" + $p + "|rc=" + $rc + "|force=" + $forced + "|before=" + $before + "|after=" + $after + "|freed=" + $freed)
  if($rc -ne 0){ L ("  rmout: " + ($rm -join ' | ')) }
}
L ("GROUP_A_FREED=" + $sumA)

# ================= GROUP B : cargo clean =================
$cargoCands = @(
 @{m='C:\Projects\iBLOC\neuron\.worktrees\feat-lowvram-h3-design-20261214\Cargo.toml'; t='C:\Projects\iBLOC\neuron\.worktrees\feat-lowvram-h3-design-20261214\.target-lowvram'; tag='neuron-lowvram'},
 @{m='C:\Projects\iBLOC\neuron\.worktrees\feat-lowvram-h3-design-20261214\Cargo.toml'; t='C:\Projects\iBLOC\neuron\.worktrees\feat-lowvram-h3-design-20261214\.target-lowvram-nofeat'; tag='neuron-lowvram'},
 @{m='C:\Projects\iBLOC\shadow\.local\armv7-probe\Cargo.toml'; t='C:\Projects\iBLOC\shadow\.local\armv7-probe-target'; tag='shadow-local-armv7'},
 @{m='C:\Projects\iBLOC\shadow\.local\openssl-repro\Cargo.toml'; t='C:\Projects\iBLOC\shadow\.local\openssl-repro-target'; tag='shadow-local-openssl'}
)
$fallbackManifest = 'C:\Projects\iBLOC\neuron\Cargo.toml'
foreach($c in $cargoCands){
  $t = $c.t
  if(-not (Test-Path -LiteralPath $t)){ L ("TG-ABSENT|" + $t); continue }
  $before = RealSize $t
  $mf = $c.m
  if(-not (Test-Path -LiteralPath $mf)){ $mf = $fallbackManifest }
  $out = & cargo clean --manifest-path $mf --target-dir $t 2>&1
  $rc = $LASTEXITCODE
  $after = if(Test-Path -LiteralPath $t){ RealSize $t } else { 0 }
  if($rc -ne 0 -and $after -eq $before){
    L ("TG-CLEAN-FAIL|" + $t + "|rc=" + $rc + "|out=" + (($out | Select-Object -First 4) -join ' / '))
  } else {
    $sumB = $sumB + ([int64]$before - [int64]$after)
    L ("TG-CLEAN|" + $t + "|rc=" + $rc + "|manifest=" + $mf + "|before=" + $before + "|after=" + $after)
  }
}
L ("GROUP_B_FREED=" + $sumB)

# ================= GROUP C : flutter build output =================
$cDir = 'C:\Projects\iBLOC\shadow\.worktrees\feat-mobile-openui-20261210\shadow-mobile\build'
if(Test-Path -LiteralPath $cDir){
  $before = RealSize $cDir
  $out = & flutter clean --project-dir 'C:\Projects\iBLOC\shadow\.worktrees\feat-mobile-openui-20261210\shadow-mobile' 2>&1
  $rc = $LASTEXITCODE
  $after = if(Test-Path -LiteralPath $cDir){ RealSize $cDir } else { 0 }
  if($after -eq $before){
    L ("FL-CLEAN-NOOP|" + $cDir + "|rc=" + $rc)
  } else {
    $sumC = $sumC + ([int64]$before - [int64]$after)
    L ("FL-CLEAN|" + $cDir + "|rc=" + $rc + "|before=" + $before + "|after=" + $after)
  }
} else { L ("FL-ABSENT|" + $cDir) }
L ("GROUP_C_FREED=" + $sumC)

# ================= worktree prune =================
foreach($r in @('C:\Projects\iBLOC\shadow','C:\Projects\iBLOC\mirage','C:\Projects\iBLOC\neuron')){
  $o = & git -C $r worktree prune 2>&1
  L ("PRUNE|" + $r + "|rc=" + $LASTEXITCODE)
}

# ================= GROUP D : mavis-trash (recoverable) =================
Set-Location -LiteralPath 'C:\Users\87462\AppData\Local\Temp'
$trashExe = 'C:\Users\87462\.minimax\bin\mavis-trash-f474ea6c95d1.cmd'
$trashCands = @(
 'C:\Projects\iBLOC\.local\stray',
 'C:\Projects\iBLOC\shadow\.local\app-debug-good.apk',
 'C:\Projects\iBLOC\shadow\.local\app-debug-knife2.apk',
 'C:\Projects\iBLOC\shadow\.local\apk',
 'C:\Projects\iBLOC\shadow\.local\tmp-hf',
 'C:\Projects\iBLOC\shadow\.local\tmp-hf2',
 'C:\Projects\iBLOC\shadow\.local\probe-incr',
 'C:\Projects\iBLOC\shadow\.local\tmp-commit',
 'C:\Projects\iBLOC\shadow\.local\commit_claim',
 'C:\Projects\iBLOC\shadow\.worktrees\baseline-master-20260716',
 'C:\Projects\iBLOC\shadow\.worktrees\baseline-premerge-20261213',
 'C:\Projects\iBLOC\shadow\.worktrees\engine-readiness-tier-20261213',
 'C:\Projects\iBLOC\shadow\.worktrees\feat-brain-endpoint-fix-20260715',
 'C:\Projects\iBLOC\shadow\.worktrees\lan-shared-auth-20260713',
 'C:\Projects\iBLOC\neuron\.worktrees\feat-model-store',
 'C:\Projects\iBLOC\neuron\.worktrees\feat-music-probe-20261211'
)
foreach($t in $trashCands){
  if(-not (Test-Path -LiteralPath $t)){ L ("TR-ABSENT|" + $t); continue }
  $before = RealSize $t
  $o = & $trashExe $t 2>&1
  $rc = $LASTEXITCODE
  $after = if(Test-Path -LiteralPath $t){ RealSize $t } else { 0 }
  $freed = [int64]$before - [int64]$after
  if($after -eq 0){ $sumD = $sumD + [int64]$before }
  L ("TRASH|" + $t + "|rc=" + $rc + "|before=" + $before + "|after=" + $after)
  if($rc -ne 0){ L ("  out: " + (($o | Select-Object -First 5) -join ' / ')) }
}
L ("GROUP_D_TO_RECYCLE=" + $sumD)

L ("GROUP_A_FREED=" + $sumA)
L ("GROUP_B_FREED=" + $sumB)
L ("GROUP_C_FREED=" + $sumC)
L ("GROUP_D_TO_RECYCLE=" + $sumD)
$freeAfter = (Get-PSDrive C).Free
L ("C_FREE_AFTER=" + $freeAfter)
L ("C_FREE_DELTA=" + ([int64]$freeAfter - [int64]$freeBefore))
L ("PERMANENT_FREED_SUM=" + ([int64]$sumA + [int64]$sumB + [int64]$sumC))
L ("=== CLEANUP END " + (Get-Date).ToString('o'))
$log | Set-Content -LiteralPath 'C:\Projects\iBLOC\shadow\.scratch\p26-delete-log.txt' -Encoding UTF8