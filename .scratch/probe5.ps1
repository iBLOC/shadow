$ErrorActionPreference='SilentlyContinue'
$o=@()
function DirSize($p){ $s=(Get-ChildItem -LiteralPath $p -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum; if($null -eq $s){0}else{$s} }
$targets=@(
'C:\Projects\iBLOC\.local\verify-r6-20261217\ci-layout',
'C:\Projects\iBLOC\.local\mirage-window-check-20261217\ab',
'C:\Projects\iBLOC\.local\mirage-window-check-20261217\probe',
'C:\Projects\iBLOC\.local\merge-inventory-20261217\clone-wt2',
'C:\Projects\iBLOC\.local\merge-inventory-20261217\obj',
'C:\Projects\iBLOC\.local\merge-inventory-20261217\siblinggate',
'C:\Projects\iBLOC\.local\ci-log-20261217\clone-new',
'C:\Projects\iBLOC\.local\ci-log-20261217\oldtree-29f01b25',
'C:\Projects\iBLOC\.local\cleanup-audit-20261217\preserve',
'C:\Projects\iBLOC\.local\provider-recovery-20261213\LOCALAPPDATA-com.ibloc.shadow-desktop',
'C:\Projects\iBLOC\.local\brain-live',
'C:\Projects\iBLOC\.local\build-installers-20261215-target\android',
'C:\Projects\iBLOC\.local\synapse-android-tls-20261213\.worktrees'
)
foreach($t in $targets){
  if(-not (Test-Path $t)){ $o += ('MISSING ' + $t); continue }
  $o += ('=== ' + $t + '  TOTAL=' + [math]::Round((DirSize $t)/1MB,1) + ' MB')
  Get-ChildItem $t -Force -ErrorAction SilentlyContinue | ForEach-Object {
    $cs = if($_.PSIsContainer){ DirSize $_.FullName } else { $_.Length }
    $o += ('   - ' + $_.Name + ' [' + $(if($_.PSIsContainer){'D'}else{'F'}) + '] MB=' + [math]::Round($cs/1MB,1))
  }
}
$o | Set-Content -Encoding UTF8 'C:\Projects\iBLOC\shadow\.scratch\probe5.txt'
Write-Output OK