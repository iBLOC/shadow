$ErrorActionPreference='Continue'
$ErrorActionPreference='SilentlyContinue'
$outFile='C:\Projects\iBLOC\shadow\.scratch\probe10.txt'
Set-Content -Encoding UTF8 $outFile ''
function Add-Line($t){ Add-Content -Encoding UTF8 -Path $outFile -Value $t }
function RealSize([string]$p){
  $sum=[int64]0
  $stack=New-Object 'System.Collections.ArrayList'
  [void]$stack.Add($p)
  while($stack.Count -gt 0){
    $cur=$stack[$stack.Count-1]; $stack.RemoveAt($stack.Count-1)
    $items = @(Get-ChildItem -LiteralPath $cur -Force)
    foreach($it in $items){
      if($it.PSIsContainer){
        if((($it.Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0)){ [void]$stack.Add($it.FullName) }
      } else {
        if((($it.Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0)){ $sum = $sum + [int64]$it.Length }
      }
    }
  }
  return $sum
}
Add-Line '=== junction-safe sizes of .local top dirs ==='
foreach($root in @('C:\Projects\iBLOC\.local','C:\Projects\iBLOC\shadow\.local')){
  Add-Line ('ROOT ' + $root)
  foreach($d in @(Get-ChildItem $root -Directory -Force)){
    $rs = RealSize $d.FullName
    if($rs -gt 30000000){ Add-Line ('   ' + $d.Name + ' REAL_MB=' + [math]::Round($rs/1MB,1) + ' link=' + $d.LinkType) }
  }
}
Add-Line '=== orphan real dirs under shadow/.worktrees ==='
foreach($n in @('baseline-master-20261216','baseline-premerge-20261213','engine-readiness-tier-20261213','feat-brain-endpoint-fix-20261215','lan-shared-auth-20261213')){
  $p='C:\Projects\iBLOC\shadow\.worktrees\'+$n
  if(Test-Path $p){ Add-Line ('   ' + $n + ' REAL_MB=' + [math]::Round((RealSize $p)/1MB,1) + ' hasGit=' + (Test-Path ($p+'\.git'))) }
}
Add-Line '=== tops ==='
foreach($t in @('C:\Projects\iBLOC\.local\verify-r6-20261217','C:\Projects\iBLOC\.local\ci-log-20261217','C:\Projects\iBLOC\.local\merge-inventory-20261217','C:\Projects\iBLOC\.local\verify-tally-20261217')){
  Add-Line ('-- ' + $t)
  foreach($d in @(Get-ChildItem $t -Force)){ Add-Line ('   ' + $d.Name + ' REAL_MB=' + [math]::Round((RealSize $d.FullName)/1MB,1)) }
}
Write-Output DONE