$ErrorActionPreference='SilentlyContinue'
$o=@()
function DirSize($p){ $s=(Get-ChildItem -LiteralPath $p -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum; if($null -eq $s){0}else{$s} }
$o += '=== verify-r6 ci-layout shadow internals'
$t='C:\Projects\iBLOC\.local\verify-r6-20261217\ci-layout\shadow'
if(Test-Path $t){ Get-ChildItem $t -Force | ForEach-Object { $cs = if($_.PSIsContainer){ DirSize $_.FullName } else { $_.Length }; if($cs -gt 10MB){ $o += ('   - ' + $_.Name + ' [' + $(if($_.PSIsContainer){'D'}else{'F'}) + '] MB=' + [math]::Round($cs/1MB,1)) } } }
$o += '=== rust build mass in main checkouts (RETAIN scope check)'
foreach($p in @('C:\Projects\iBLOC\encephalon\target','C:\Projects\iBLOC\encephalon\target-android','C:\Projects\iBLOC\mirage\target','C:\Projects\iBLOC\neuron\target','C:\Projects\iBLOC\shadow\shadow-mobile\build','C:\Projects\iBLOC\shadow\shadow-mobile\.dart_tool','C:\Projects\iBLOC\shadow\benchmark\target')){
  $o += ('   ' + $p + ' exists=' + (Test-Path $p) + ' MB=' + $(if(Test-Path $p){[math]::Round((DirSize $p)/1MB,1)}else{0}))
}
$o += '=== .minimax/tmp breakdown (REPORT ONLY)'
Get-ChildItem 'C:\Users\87462\.minimax\tmp' -Directory -Force -ErrorAction SilentlyContinue | ForEach-Object { $cs=DirSize $_.FullName; if($cs -gt 50MB){ $o += ('   - ' + $_.Name + ' MB=' + [math]::Round($cs/1MB,1)) } }
$o += '=== .tgt (KEEP)'
$o += ('   C:\Projects\iBLOC\.tgt MB=' + [math]::Round((DirSize 'C:\Projects\iBLOC\.tgt')/1MB,2))
$o += '=== mavis-trash.js usage contract (head)'
$o += ((Get-Content 'C:\Users\87462\.minimax\bin\mavis-trash.js' -TotalCount 60) -join [Environment]::NewLine)
$o | Set-Content -Encoding UTF8 'C:\Projects\iBLOC\shadow\.scratch\probe6.txt'
Write-Output OK