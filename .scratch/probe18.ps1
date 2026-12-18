$ErrorActionPreference='SilentlyContinue'
$out='C:\Projects\iBLOC\shadow\.scratch\probe18.txt'
Set-Content -Encoding UTF8 $out ''
function A($t){ Add-Content -Encoding UTF8 -Path $out -Value $t }
A '=== mirage .worktrees NOW ==='
foreach($d in @(Get-ChildItem 'C:\Projects\iBLOC\mirage\.worktrees' -Directory -Force)){ A ('   ' + $d.Name + ' exists') }
A '=== mirage worktree list NOW ==='
A ((& git -C 'C:\Projects\iBLOC\mirage' worktree list) -join [Environment]::NewLine)
A '=== host-wire direct checks ==='
$hw='C:\Projects\iBLOC\mirage\.worktrees\feat-desktop-host-wire-20261216'
A ('   Test-Path=' + (Test-Path $hw))
A ('   Get-ChildItem count=' + @(Get-ChildItem 'C:\Projects\iBLOC\mirage\.worktrees' -Force | Where-Object { $_.Name -like '*host-wire*' }).Count)
A '=== build-release-master shadow-mobile direct ==='
$bm='C:\Projects\iBLOC\shadow\.worktrees\build-release-master-20260717'
A ('   wt exists=' + (Test-Path $bm))
A ('   shadow-mobile exists=' + (Test-Path ($bm+'\shadow-mobile')))
A ('   children count=' + @(Get-ChildItem $bm -Force).Count)
A '=== .worktrees dir count NOW ==='
A ('   shadow/.worktrees dirs=' + @(Get-ChildItem 'C:\Projects\iBLOC\shadow\.worktrees' -Directory -Force).Count)
A '=== free space NOW ==='
$dd=Get-PSDrive C; A ('   Free=' + $dd.Free)
Write-Output DONE