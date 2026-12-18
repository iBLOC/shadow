$ErrorActionPreference='SilentlyContinue'
$out='C:\Projects\iBLOC\shadow\.scratch\probe13.txt'
Set-Content -Encoding UTF8 $out ''
function A($t){ Add-Content -Encoding UTF8 -Path $out -Value $t }
A '=== ming-ref contents (is .venv needed?) ==='
$m='C:\Projects\iBLOC\shadow\.local\ming-ref'
if(Test-Path $m){ Get-ChildItem $m -Force | ForEach-Object { A ('   ' + $_.Name + ' [' + $(if($_.PSIsContainer){'D'}else{'F'}) + ']') } }
A '=== verify-r6 clone data/outputs vs REAL repo: identical? ==='
$vb='C:\Projects\iBLOC\.local\verify-r6-20261217\ci-layout\shadow\agent-memory-benchmark'
$real='C:\Projects\iBLOC\agent-memory-benchmark'
foreach($s in @('data','outputs')){
  $c=$vb+'\'+$s; $r=$real+'\'+$s
  $cf=@(Get-ChildItem $c -Recurse -File -Force -ErrorAction SilentlyContinue)
  $rf=@(Get-ChildItem $r -Recurse -File -Force -ErrorAction SilentlyContinue)
  A ('   ' + $s + ': clone files=' + $cf.Count + ' bytes=' + (($cf|Measure-Object Length -Sum).Sum) + ' | real files=' + $rf.Count + ' bytes=' + (($rf|Measure-Object Length -Sum).Sum))
  if($cf.Count -gt 0){ $n=$cf | Sort-Object LastWriteTime -Descending | Select-Object -First 1; A ('      clone newest: ' + $n.LastWriteTime + ' ' + $n.Name) }
  if($rf.Count -gt 0){ $n2=$rf | Sort-Object LastWriteTime -Descending | Select-Object -First 1; A ('      real  newest: ' + $n2.LastWriteTime + ' ' + $n2.Name) }
}
A '=== CANDIDATE worktree re-verify (now) ==='
$cands=@(
 'C:\Projects\iBLOC\shadow\.worktrees\image-context-desktop-20260717',
 'C:\Projects\iBLOC\shadow\.worktrees\build-release-0.0.1-20260713',
 'C:\Projects\iBLOC\shadow\.worktrees\ci-mirage-checkout-20260716',
 'C:\Projects\iBLOC\shadow\.worktrees\endbrain-family-gate-20260716',
 'C:\Projects\iBLOC\shadow\.worktrees\feat-auto-20260714-befaf470',
 'C:\Projects\iBLOC\shadow\.worktrees\feat-auto-20260716-3cada399',
 'C:\Projects\iBLOC\shadow\.worktrees\feat-auto-20260716-97eb63fd',
 'C:\Projects\iBLOC\shadow\.worktrees\feat-auto-20260716-cb17bd38',
 'C:\Projects\iBLOC\shadow\.worktrees\feat-auto-20260717-9b4b19f9',
 'C:\Projects\iBLOC\shadow\.worktrees\feat-auto-20260717-ddbe8c7e',
 'C:\Projects\iBLOC\shadow\.worktrees\feat-desktop-menu-native-20260716',
 'C:\Projects\iBLOC\shadow\.worktrees\feat-desktop-menu-overlay-20260715',
 'C:\Projects\iBLOC\shadow\.worktrees\feat-desktop-mirage-wire-20260716',
 'C:\Projects\iBLOC\shadow\.worktrees\feat-endbrain-residue-20260716',
 'C:\Projects\iBLOC\shadow\.worktrees\gate-tally-20260717',
 'C:\Projects\iBLOC\shadow\.worktrees\menu-redesign-20260717',
 'C:\Projects\iBLOC\shadow\.worktrees\merge-master-20260716',
 'C:\Projects\iBLOC\shadow\.worktrees\visual-pull-20260717',
 'C:\Projects\iBLOC\.local\merge-exec-20260717\wt-mutation-probe',
 'C:\Projects\iBLOC\.local\merge-exec-20260717\wt-shadow-base',
 'C:\Projects\iBLOC\.local\merge-exec-20260717\wt-shadow-master',
 'C:\Projects\iBLOC\.local\pet-merge-20260718\wt-master-after',
 'C:\Projects\iBLOC\.local\pet-merge-20260718\wt-master-baseline',
 'C:\Projects\iBLOC\.local\pet-merge-20260718\wt-merge',
 'C:\Users\87462\AppData\Local\Temp\shadow-ledger\baseline-head'
)
$reg=@((git -C 'C:\Projects\iBLOC\shadow' worktree list --porcelain | Select-String '^worktree ' | ForEach-Object { $_.Line.Substring(9) -replace '/','\' }))
$defSha=(& git -C 'C:\Projects\iBLOC\shadow' rev-parse master).Trim()
foreach($c in $cands){
  if(-not (Test-Path $c)){ A ('   MISSING ' + $c); continue }
  $st=@(& git -C $c status --porcelain)
  $dirty=@($st | Where-Object { $_.ToString().Trim() -ne '' }).Count
  $head=(& git -C $c rev-parse HEAD).Trim()
  & git -C 'C:\Projects\iBLOC\shadow' merge-base --is-ancestor $head $defSha; $merged=($LASTEXITCODE -eq 0)
  $isReg = ($reg -contains $c)
  A ('   ' + $c.Replace('C:\Projects\iBLOC\','') + ' | reg=' + $isReg + ' merged=' + $merged + ' dirty=' + $dirty)
}
A '=== free space (same cmd) ==='
$d=Get-PSDrive C; A ('   Free=' + $d.Free)
Write-Output DONE