$ErrorActionPreference='SilentlyContinue'
$o=@()
$o += '=== A. orphan dirs under shadow/.worktrees: real or junction? ==='
foreach($n in @('amygdala','baseline-master-20261216','baseline-premerge-20261213','diencephalon','encephalon','engine-readiness-tier-20261213','feat-brain-endpoint-fix-20261215','hippocampus','lan-shared-auth-20261213','neuron','occipital','parietal','prefrontal','synapse','temporal','ziti-rust')){
  $p='C:\Projects\iBLOC\shadow\.worktrees\'+$n
  if(Test-Path $p){ $i=Get-Item $p -Force; $o += ('  ' + $n + ' | link=' + $i.LinkType + ' | target=' + ($i.Target -join ',')) }
}
$o += '=== B. node_modules in verify-wt4/5/5-old: link or real? ==='
foreach($n in @('verify-wt4','verify-wt5','verify-wt5-old')){
  $p='C:\Projects\iBLOC\shadow\.local\'+$n+'\shadow-desktop\node_modules'
  if(Test-Path $p){ $i=Get-Item $p -Force; $o += ('  ' + $n + ' link=' + $i.LinkType + ' target=' + ($i.Target -join ',')) } else { $o += ('  ' + $n + ' node_modules ABSENT') }
}
$o += '=== C. build-release-master-20261217 breakdown (protected dir body) ==='
$p='C:\Projects\iBLOC\shadow\.worktrees\build-release-master-20261217'
Get-ChildItem $p -Force -Directory | ForEach-Object {
  $s=(Get-ChildItem $_.FullName -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum
  if($s -gt 20MB){ $o += ('  ' + $_.Name + ' MB=' + [math]::Round($s/1MB,1) + ' link=' + $_.LinkType) }
}
$o += '  -- shadow-desktop/src-tauri --'
Get-ChildItem ($p+'\shadow-desktop') -Force | ForEach-Object { $s= if($_.PSIsContainer){(Get-ChildItem $_.FullName -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum}else{$_.Length}; if($s -gt 20MB){ $o += ('    ' + $_.Name + ' MB=' + [math]::Round($s/1MB,1) + ' link=' + $_.LinkType) } }
$o += '=== D. feat-natural-motion-host target: mtime (stale vs live)? ==='
$t='C:\Projects\iBLOC\shadow\.worktrees\feat-natural-motion-host-20261218\shadow-desktop\src-tauri\target'
if(Test-Path $t){
  $o += ('  exists=True')
  $newest = Get-ChildItem $t -Recurse -File -Force -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 3
  foreach($f in $newest){ $o += ('    newest: ' + $f.LastWriteTime + '  ' + $f.FullName.Substring($t.Length)) }
  $o += ('  .tgt/nm-shadow newest:')
  Get-ChildItem 'C:\Projects\iBLOC\.tgt\nm-shadow' -Recurse -File -Force -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 2 | ForEach-Object { $o += ('    ' + $_.LastWriteTime + ' ' + $_.FullName.Substring(30)) }
}
$o += '=== E. any process running from brain-live / .local dirs? ==='
Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -match '\.local' } | ForEach-Object { $o += ('  ' + $_.ProcessId + ' ' + $_.ExecutablePath) }
$o += '=== F. mig-20261213 = migration source? ==='
$m='C:\Projects\iBLOC\shadow\.local\mig-20261213'
if(Test-Path $m){ Get-ChildItem $m -Force | ForEach-Object { $o += ('  ' + $_.Name + ' ' + $(if($_.PSIsContainer){'D'}else{'F'}) + ' ' + [math]::Round($_.Length/1MB,1) + 'MB') } }
$o += '=== G. total disk before ==='
$d=Get-PSDrive C; $o += ('  Free=' + $d.Free + ' (' + [math]::Round($d.Free/1GB,2) + ' GB)')
$o | Set-Content -Encoding UTF8 'C:\Projects\iBLOC\shadow\.scratch\probe9.txt'
Write-Output OK