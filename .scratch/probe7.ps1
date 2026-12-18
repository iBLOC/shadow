$ErrorActionPreference='SilentlyContinue'
$o=@()
function DirSize($p){ $s=(Get-ChildItem -LiteralPath $p -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum; if($null -eq $s){0}else{$s} }
$o += '=== .tgt contents (brief said 0.9MB, measured says 7.4GB)'
Get-ChildItem 'C:\Projects\iBLOC\.tgt' -Force -ErrorAction SilentlyContinue | ForEach-Object { $cs = if($_.PSIsContainer){ DirSize $_.FullName } else { $_.Length }; $o += ('   - ' + $_.Name + ' [' + $(if($_.PSIsContainer){'D'}else{'F'}) + '] MB=' + [math]::Round($cs/1MB,2) + ' link=' + (($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0)) }
$o += '=== verify-r6 agent-memory-benchmark internals'
$t='C:\Projects\iBLOC\.local\verify-r6-20261217\ci-layout\shadow\agent-memory-benchmark'
if(Test-Path $t){ Get-ChildItem $t -Force | ForEach-Object { $cs = if($_.PSIsContainer){ DirSize $_.FullName } else { $_.Length }; if($cs -gt 5MB){ $o += ('   - ' + $_.Name + ' [' + $(if($_.PSIsContainer){'D'}else{'F'}) + '] MB=' + [math]::Round($cs/1MB,1) + ' link=' + (($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0)) } } }
$o += '=== flutter build dirs inside worktrees (kept ones) ==='
foreach($p in @('C:\Projects\iBLOC\shadow\.worktrees\feat-mobile-openui-20261210\shadow-mobile\build','C:\Projects\iBLOC\shadow\.worktrees\camera-fullbleed-20261217\shadow-mobile\build','C:\Projects\iBLOC\shadow\.worktrees\build-release-master-20261217\shadow-desktop\src-tauri\target')){
  $o += ('--- ' + $p)
  if(Test-Path $p){ Get-ChildItem $p -Force -ErrorAction SilentlyContinue | Select-Object -First 12 | ForEach-Object { $o += ('     ' + $_.Name + ' [' + $(if($_.PSIsContainer){'D'}else{'F'}) + ']') } }
}
$o += '=== mirage three protected: any target anywhere (depth5) ==='
foreach($w in @('feat-motion-format-20261215','feat-abi-motion-pose-20261216','feat-host-artifact-20261216')){
  $p='C:\Projects\iBLOC\mirage\.worktrees\' + $w
  $tg=@(Get-ChildItem $p -Recurse -Directory -Filter target -Depth 5 -ErrorAction SilentlyContinue)
  $o += ('   ' + $w + ' targetdirs=' + $tg.Count + ' totalMB=' + [math]::Round((DirSize $p)/1MB,1))
}
$o += '=== mirage main target in use? cargo procs ==='
$o += ((Get-CimInstance Win32_Process | Where-Object { $_.Name -match 'cargo|rustc' } | ForEach-Object { $_.CommandLine.Substring(0,[math]::Min(120,$_.CommandLine.Length)) }) -join [Environment]::NewLine)
$o | Set-Content -Encoding UTF8 'C:\Projects\iBLOC\shadow\.scratch\probe7.txt'
Write-Output OK