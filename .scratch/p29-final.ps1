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
L ("=== PHASE4 " + (Get-Date).ToString('o'))

# --- leftover: retry trash with error capture
$leftover = 'C:\Projects\iBLOC\shadow\.worktrees\openui-tts-20261217'
if(Test-Path -LiteralPath $leftover){
  Set-Location -LiteralPath 'C:\Users\87462\AppData\Local'
  $trashExe = 'C:\Users\87462\.minimax\bin\mavis-trash-f474ea6c95d1.cmd'
  $o = & $trashExe $leftover 2>&1
  $rc = $LASTEXITCODE
  L ("LEFTOVER-RETRY|rc=" + $rc + "|out=" + (($o | Out-String) -replace '\r?\n',' / '))
  L ("LEFTOVER-EXISTS-AFTER=" + (Test-Path -LiteralPath $leftover) + "|size=" + (RealSize $leftover))
} else { L "LEFTOVER-ABSENT" }

# --- FINAL worktree audit, four criteria recomputed
foreach($r in @(@{p='C:\Projects\iBLOC\shadow';d='master'},@{p='C:\Projects\iBLOC\mirage';d='master'},@{p='C:\Projects\iBLOC\neuron';d='main'})){
  $defSha = (& git -C $r.p rev-parse $r.d).Trim()
  $raw = & git -C $r.p worktree list --porcelain
  $entries = New-Object System.Collections.ArrayList; $cur=$null
  foreach($line in $raw){
    if($line -like 'worktree *'){ if($null -ne $cur){ [void]$entries.Add($cur) }; $cur=@{p=$line.Substring(9);b='';h=''} }
    elseif($null -ne $cur -and $line -like 'branch *'){ $cur.b=$line.Substring(7) }
    elseif($null -ne $cur -and $line -like 'HEAD *'){ $cur.h=$line.Substring(5) }
  }
  if($null -ne $cur){ [void]$entries.Add($cur) }
  L ("=== REPO " + $r.p + " def=" + $r.d + " sha=" + $defSha + " count=" + $entries.Count)
  foreach($e in $entries){
    $ex = Test-Path -LiteralPath $e.p
    $dirty = -1; $merged='NA'; $uniq='NA'
    if($ex -and $e.h){
      $dirty = @(& git -C $e.p status --porcelain 2>$null | Where-Object { $_.ToString().Trim() -ne '' }).Count
      & git -C $r.p merge-base --is-ancestor $e.h $defSha 2>$null
      if($LASTEXITCODE -eq 0){ $merged='true' } else { $merged='false' }
      $uniq = (& git -C $r.p rev-list --count ($defSha + '..' + $e.h) 2>$null).Trim()
    }
    L ("WT|" + $e.p + "|exists=" + $ex + "|dirty=" + $dirty + "|merged=" + $merged + "|uniq=" + $uniq + "|size=" + (RealSize $e.p) + "|branch=" + $e.b)
  }
}

# --- protected / newly-constrained paths
foreach($p in @(
 'C:\Projects\iBLOC\shadow\.worktrees\build-release-master-20261217',
 'C:\Projects\iBLOC\.local\build-release-master-20261217',
 'C:\Projects\iBLOC\shadow\.worktrees\build-release-master-20261218',
 'C:\Projects\iBLOC\mirage\.worktrees\feat-desktop-host-wire-20261216',
 'C:\Projects\iBLOC\shadow\shadow-desktop\mirage-probe\run-probe.ps1'
)){
  if(Test-Path -LiteralPath $p -PathType Leaf){ L ("PROT|" + $p + "|FILE|size=" + (Get-Item -LiteralPath $p).Length) }
  else { L ("PROT|" + $p + "|exists=" + (Test-Path -LiteralPath $p) + "|size=" + (RealSize $p)) }
}
L "--- run-probe.ps1 default path line ---"
& git -C 'C:\Projects\iBLOC\shadow' show master:shadow-desktop/mirage-probe/run-probe.ps1 2>$null | Select-Object -First 6 | ForEach-Object { L ("  " + $_) }
L "--- mirage-probe Cargo.toml path lines on master ---"
& git -C 'C:\Projects\iBLOC\shadow' show master:shadow-desktop/mirage-probe/Cargo.toml 2>$null | Select-String -Pattern 'paths*=' | ForEach-Object { L ("  " + $_.Line) }

# --- .tgt + live builds
L "--- .tgt ---"
foreach($d in @(Get-ChildItem -LiteralPath 'C:\Projects\iBLOC\.tgt' -Force -ErrorAction SilentlyContinue)){ L ("  TGT|" + $d.Name + "|" + $(if($d.PSIsContainer){RealSize $d.FullName}else{$d.Length}) + "|mtime=" + $d.LastWriteTime.ToString('HH:mm:ss')) }
L "--- live cargo/rustc/flutter ---"
Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^(cargo|rustc|flutter_tester|dart|java)' } | ForEach-Object { L ("  P|" + $_.ProcessId + "|" + $_.Name + "|" + (($_.CommandLine -replace '\s+',' ').Substring(0,[Math]::Min(190,($_.CommandLine -replace '\s+',' ').Length)))) }

L ("C_FREE_FINAL=" + (Get-PSDrive C).Free)
L ("=== PHASE4 END " + (Get-Date).ToString('o'))
$log | Set-Content -LiteralPath 'C:\Projects\iBLOC\shadow\.scratch\p29-final-log.txt' -Encoding UTF8