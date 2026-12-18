$ErrorActionPreference='SilentlyContinue'
$out='C:\Projects\iBLOC\shadow\.scratch\probe14.txt'
Set-Content -Encoding UTF8 $out ''
function A($t){ Add-Content -Encoding UTF8 -Path $out -Value $t }
function RealSize([string]$p){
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
A '=== main checkout dirty status (is AGENTS.md dirty?) ==='
$st=@(& git -C 'C:\Projects\iBLOC\shadow' status --porcelain)
A ('   total dirty entries=' + $st.Count)
A ('   AGENTS.md dirty? ' + (@($st | Where-Object { $_ -match 'AGENTS.md' }).Count))
A '=== shadow/benchmark crate? ==='
A ('   benchmark/Cargo.toml exists=' + (Test-Path 'C:\Projects\iBLOC\shadow\benchmark\Cargo.toml'))
A ('   benchmark/target ignored? ' + ((& git -C 'C:\Projects\iBLOC\shadow' check-ignore -v 'benchmark/target') -join ''))
A ('   benchmark/target MB=' + [math]::Round((RealSize 'C:\Projects\iBLOC\shadow\benchmark\target')/1MB,1))
A '=== build-release-master shadow-mobile build parts ==='
$bm='C:\Projects\iBLOC\shadow\.worktrees\build-release-master-20260717\shadow-mobile'
foreach($n in @('build','.dart_tool')){ $p=$bm+'\'+$n; if(Test-Path $p){ A ('   ' + $n + ' MB=' + [math]::Round((RealSize $p)/1MB,1)) } }
A '=== mirage 4th worktree re-verify vs NEW master 3697bfb ==='
$md=(& git -C 'C:\Projects\iBLOC\mirage' rev-parse master).Trim()
A ('   mirage master=' + $md)
foreach($w in @('feat-desktop-host-wire-20260716','feat-motion-format-20260715','feat-abi-motion-pose-20260716','feat-host-artifact-20260716','feat-natural-motion-20260718')){
  $p='C:\Projects\iBLOC\mirage\.worktrees\'+$w
  $h=(& git -C $p rev-parse HEAD).Trim()
  & git -C 'C:\Projects\iBLOC\mirage' merge-base --is-ancestor $h $md; $m=($LASTEXITCODE -eq 0)
  $d=@(& git -C $p status --porcelain).Count
  $u=(& git -C 'C:\Projects\iBLOC\mirage' rev-list --count "master..$h").Trim()
  A ('   ' + $w + ' merged=' + $m + ' dirty=' + $d + ' uniq=' + $u + ' MB=' + [math]::Round((RealSize $p)/1MB,1))
}
A '=== neuron re-verify vs NEW main fbd0edb ==='
$nd=(& git -C 'C:\Projects\iBLOC\neuron' rev-parse main).Trim()
A ('   neuron main=' + $nd)
foreach($w in @('endbrain-residue-20260716','feat-lowvram-h3-design-20260714','feat-skeleton-20260711','wevisone-vl-smoke-20260713')){
  $p='C:\Projects\iBLOC\neuron\.worktrees\'+$w
  $h=(& git -C $p rev-parse HEAD).Trim()
  & git -C 'C:\Projects\iBLOC\neuron' merge-base --is-ancestor $h $nd; $m=($LASTEXITCODE -eq 0)
  $d=@(& git -C $p status --porcelain).Count
  A ('   ' + $w + ' merged=' + $m + ' dirty=' + $d + ' MB=' + [math]::Round((RealSize $p)/1MB,1))
}
$np='C:\Projects\iBLOC\neuron-head-20261217'
$nh=(& git -C $np rev-parse HEAD).Trim()
& git -C 'C:\Projects\iBLOC\neuron' merge-base --is-ancestor $nh $nd
A ('   neuron-head-20261217 merged=' + ($LASTEXITCODE -eq 0) + ' dirty=' + @(& git -C $np status --porcelain).Count + ' MB=' + [math]::Round((RealSize $np)/1MB,1))
A '=== shadow re-verify vs master 65c9f23e (dirty + merged + uniq) ==='
$sd=(& git -C 'C:\Projects\iBLOC\shadow' rev-parse master).Trim()
$list=@(& git -C 'C:\Projects\iBLOC\shadow' worktree list --porcelain)
A ('   shadow master=' + $sd)
A '   (full per-wt re-verify in next step)'
A '=== free space (same cmd as baseline) ==='
$d2=Get-PSDrive C; A ('   Free=' + $d2.Free)
Write-Output DONE