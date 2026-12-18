$ErrorActionPreference='SilentlyContinue'
$out='C:\Projects\iBLOC\shadow\.scratch\probe15.txt'
Set-Content -Encoding UTF8 $out ''
function A($t){ Add-Content -Encoding UTF8 -Path $out -Value $t }
function RealSize([string]$p){
  if(-not (Test-Path -LiteralPath $p)){ return -1 }
  $sum=[int64]0; $stack=New-Object 'System.Collections.ArrayList'; [void]$stack.Add($p)
  while($stack.Count -gt 0){
    $cur=$stack[$stack.Count-1]; $stack.RemoveAt($stack.Count-1)
    foreach($it in @(Get-ChildItem -LiteralPath $cur -Force)){
      if($it.PSIsContainer){ if((($it.Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0)){ [void]$stack.Add($it.FullName) } }
      else { if((($it.Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0)){ $sum=$sum+[int64]$it.Length } }
    }
  }
  $sum
}
function Audit($repo,$def,$label){
  A ('##### ' + $label + '  default=' + $def + '  sha=' + ((& git -C $repo rev-parse $def).Trim()))
  $lines=@(& git -C $repo worktree list --porcelain)
  $cur=$null; $ents=@()
  foreach($l in $lines){
    if($l -like 'worktree *'){ $cur=[PSCustomObject]@{Path=($l.Substring(9) -replace '/','\'); Branch=''}; $ents+=$cur }
    elseif($l -like 'branch *'){ $cur.Branch=$l.Substring(7) -replace 'refs/heads/','' }
  }
  $defSha=(& git -C $repo rev-parse $def).Trim()
  foreach($e in $ents){
    $p=$e.Path
    if($p -eq $repo){ continue }
    $exists=Test-Path -LiteralPath $p
    if(-not $exists){ A ('   [GONE-DIR] ' + $p + '  (still registered)'); continue }
    $h=(& git -C $p rev-parse HEAD 2>$null | Out-String).Trim()
    if([string]::IsNullOrWhiteSpace($h)){ A ('   [GIT-FAIL] ' + $p); continue }
    $st=@(& git -C $p status --porcelain 2>$null | Where-Object { $_.ToString().Trim() -ne '' })
    $dirty=$st.Count
    & git -C $repo merge-base --is-ancestor $h $defSha 2>$null; $merged=($LASTEXITCODE -eq 0)
    $u=(& git -C $repo rev-list --count "$def..$h" 2>$null | Out-String).Trim(); if([string]::IsNullOrWhiteSpace($u)){$u='0'}
    $sz=RealSize $p
    A ('   ' + $p + ' | br=' + $e.Branch + ' | dirty=' + $dirty + ' merged=' + $merged + ' uniq=' + $u + ' | MB=' + [math]::Round($sz/1MB,1))
  }
}
Audit 'C:\Projects\iBLOC\shadow' 'master' 'SHADOW'
Audit 'C:\Projects\iBLOC\mirage' 'master' 'MIRAGE'
Audit 'C:\Projects\iBLOC\neuron' 'main' 'NEURON'
A '=== mirage .worktrees dir actual contents ==='
foreach($d in @(Get-ChildItem 'C:\Projects\iBLOC\mirage\.worktrees' -Directory -Force -ErrorAction SilentlyContinue)){ A ('   ' + $d.Name + ' exists MB=' + [math]::Round((RealSize $d.FullName)/1MB,1)) }
A '=== neuron .worktrees dir actual contents ==='
foreach($d in @(Get-ChildItem 'C:\Projects\iBLOC\neuron\.worktrees' -Directory -Force -ErrorAction SilentlyContinue)){ A ('   ' + $d.Name + ' exists MB=' + [math]::Round((RealSize $d.FullName)/1MB,1)) }
A '=== free space ==='
$dd=Get-PSDrive C; A ('   Free=' + $dd.Free)
Write-Output DONE