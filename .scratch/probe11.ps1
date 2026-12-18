$ErrorActionPreference='SilentlyContinue'
$out='C:\Projects\iBLOC\shadow\.scratch\probe11.txt'
Set-Content -Encoding UTF8 $out ''
function A($t){ Add-Content -Encoding UTF8 -Path $out -Value $t }
A '=== 1. live cargo test cwd: which neuron dir? (fingerprint mtimes) ==='
foreach($p in @('C:\Projects\iBLOC\neuron\target','C:\Projects\iBLOC\neuron-head-20261217','C:\Projects\iBLOC\neuron\.worktrees\feat-lowvram-h3-design-20261214\.target-lowvram','C:\Projects\iBLOC\neuron\.worktrees\feat-lowvram-h3-design-20261214\.target-lowvram-nofeat')){
  $t = if($p -match 'lowvram'){ $p } else { $p + '\debug' }
  if(Test-Path $t){
    $f = @(Get-ChildItem $t -Recurse -File -Force -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1)
    if($f.Count -gt 0){ A ('   ' + $p + ' newest=' + $f[0].LastWriteTime) } else { A ('   ' + $p + ' (empty)') }
  } else { A ('   ' + $p + ' ABSENT') }
}
A '=== 2. verify-r6 ci-layout / agent-memory-benchmark outputs+data ==='
$b='C:\Projects\iBLOC\.local\verify-r6-20261217\ci-layout\shadow\agent-memory-benchmark'
foreach($s in @('data','outputs')){
  $p=$b+'\'+$s
  if(Test-Path $p){ A ('   -- ' + $s); Get-ChildItem $p -Force | Select-Object -First 12 | ForEach-Object { A ('      ' + $_.Name + ' [' + $(if($_.PSIsContainer){'D'}else{'F'}) + ']') } }
}
A '=== 3. brain-live exes: referenced anywhere in repo? ==='
A ((& git -C 'C:\Projects\iBLOC\shadow' grep -n -I -- 'brain-live' 2>$null | Select-Object -First 6) -join [Environment]::NewLine)
A '=== 4. mirage-window-check ab/same-exe + probe contents ==='
foreach($p in @('C:\Projects\iBLOC\.local\mirage-window-check-20261217\ab\same-exe','C:\Projects\iBLOC\.local\mirage-window-check-20261217\ab\with-model')){
  if(Test-Path $p){ A ('   -- ' + $p); Get-ChildItem $p -Force | Select-Object -First 8 | ForEach-Object { A ('      ' + $_.Name + ' [' + $(if($_.PSIsContainer){'D'}else{'F'}) + '] ' + [math]::Round($_.Length/1MB,1) + 'MB') } }
}
A '=== 5. build-release-master src-tauri/node_modules: junction? ==='
$nm='C:\Projects\iBLOC\shadow\.worktrees\build-release-master-20261217\shadow-desktop\src-tauri\node_modules'
if(Test-Path $nm){ $i=Get-Item $nm -Force; A ('   link=' + $i.LinkType + ' target=' + ($i.Target -join ',')) }
A '=== 6. orphan .worktrees dirs file counts ==='
foreach($n in @('baseline-master-20261216','baseline-premerge-20261213','engine-readiness-tier-20261213','feat-brain-endpoint-fix-20261215','lan-shared-auth-20261213')){
  $p='C:\Projects\iBLOC\shadow\.worktrees\'+$n
  if(Test-Path $p){ $f=@(Get-ChildItem $p -Recurse -File -Force -ErrorAction SilentlyContinue); A ('   ' + $n + ' files=' + $f.Count + ' bytes=' + (($f | Measure-Object Length -Sum).Sum)) }
}
A '=== 7. mirage-window-check target dir ==='
$t='C:\Projects\iBLOC\.local\mirage-window-check-20261217\target'
if(Test-Path $t){ $s=(Get-ChildItem $t -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum; A ('   target MB=' + [math]::Round($s/1MB,1)) }
A '=== 8. neuron-head-20261217 identity ==='
$nh='C:\Projects\iBLOC\neuron-head-20261217'
if(Test-Path $nh){ A ('   git=' + (Test-Path ($nh+'\.git')) + ' status=' + (@(& git -C $nh status --porcelain)).Count + ' head=' + ((& git -C $nh rev-parse HEAD) -join '')) }
A '=== 9. free space NOW (same command as baseline) ==='
$d=Get-PSDrive C; A ('   Free=' + $d.Free + ' bytes')
Write-Output DONE