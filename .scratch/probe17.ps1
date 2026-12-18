$ErrorActionPreference='SilentlyContinue'
$out='C:\Projects\iBLOC\shadow\.scratch\probe17.txt'
Set-Content -Encoding UTF8 $out ''
function A($t){ Add-Content -Encoding UTF8 -Path $out -Value $t }
A '=== 1. shadow MASTER version of shadow-desktop/mirage-probe/Cargo.toml ==='
(& git -C 'C:\Projects\iBLOC\shadow' show 'master:shadow-desktop/mirage-probe/Cargo.toml' 2>&1) | ForEach-Object { A ('   ' + $_) }
A '=== 2. any TRACKED file in shadow master referencing .worktrees paths ==='
$hits=@(& git -C 'C:\Projects\iBLOC\shadow' grep -n -I -e '.worktrees' -e 'worktrees\\' 'master' -- '*.toml' '*.rs' '*.dart' '*.json' '*.mjs' '*.js' '*.yaml' '*.yml' '*.ps1' '*.sh' 2>$null)
foreach($h in @($hits)){ A ('   ' + $h) }
A '=== 3. main checkout mirage-probe/Cargo.toml (in-flight version) ==='
$p='C:\Projects\iBLOC\shadow\shadow-desktop\mirage-probe\Cargo.toml'
if(Test-Path $p){ Get-Content $p | ForEach-Object { A ('   ' + $_) } }
A '=== 4. does anything reference feat-desktop-host-wire? ==='
$h2=@(& git -C 'C:\Projects\iBLOC\shadow' grep -n -I 'feat-desktop-host-wire' 'master' 2>$null)
foreach($x in @($h2)){ A ('   ' + $x) }
A '=== 5. mirage natural-motion worktree mtime (in-flight?) ==='
$mn='C:\Projects\iBLOC\mirage\.worktrees\feat-natural-motion-20261218'
$f=@(Get-ChildItem $mn -Recurse -File -Force -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 4)
foreach($x in $f){ A ('   ' + $x.LastWriteTime + ' ' + $x.Name) }
A ('   now = ' + (Get-Date))
A '=== 6. shadow feat-natural-motion-host worktree mtime ==='
$sn='C:\Projects\iBLOC\shadow\.worktrees\feat-natural-motion-host-20261218'
$f2=@(Get-ChildItem $sn -Recurse -File -Force -ErrorAction SilentlyContinue | Where-Object { $_.FullName -notmatch '\\target\\|node_modules' } | Sort-Object LastWriteTime -Descending | Select-Object -First 4)
foreach($x in $f2){ A ('   ' + $x.LastWriteTime + ' ' + $x.Name) }
A '=== 7. build-release-master shadow-mobile contents ==='
$bm='C:\Projects\iBLOC\shadow\.worktrees\build-release-master-20260717\shadow-mobile'
foreach($d in @(Get-ChildItem $bm -Directory -Force)){ A ('   ' + $d.Name + ' link=' + $d.LinkType) }
A '=== 8. mirage host-wire worktree: what does mirage-probe depend on ==='
A ('   host-wire exists=' + (Test-Path 'C:\Projects\iBLOC\mirage\.worktrees\feat-desktop-host-wire-20260716'))
A '=== 9. free space (same cmd) ==='
$dd=Get-PSDrive C; A ('   Free=' + $dd.Free)
Write-Output DONE