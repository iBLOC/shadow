$ErrorActionPreference='SilentlyContinue'
$out='C:\Projects\iBLOC\shadow\.scratch\probe12.txt'
Set-Content -Encoding UTF8 $out ''
function A($t){ Add-Content -Encoding UTF8 -Path $out -Value $t }
A '=== 1. verify-r6 agent-memory-benchmark: data/outputs vs REAL repo ==='
$real='C:\Projects\iBLOC\agent-memory-benchmark'
A ('   real repo exists=' + (Test-Path $real))
foreach($s in @('data','outputs')){
  $p=$real+'\'+$s
  if(Test-Path $p){ $n=@(Get-ChildItem $p -Force); A ('   REAL/' + $s + ' entries=' + $n.Count + ' -> ' + (($n | Select-Object -First 5 -ExpandProperty Name) -join ',')) } else { A ('   REAL/' + $s + ' ABSENT') }
}
$vb='C:\Projects\iBLOC\.local\verify-r6-20261217\ci-layout\shadow\agent-memory-benchmark'
A ('   clone .git is real dir=' + (-not (Test-Path ($vb+'\.git') -PathType Leaf)))
A '=== 2. feat-mobile-openui build/ contents ==='
$b='C:\Projects\iBLOC\shadow\.worktrees\feat-mobile-openui-20261210\shadow-mobile\build'
Get-ChildItem $b -Force | ForEach-Object { A ('   ' + $_.Name) }
$apk=@(Get-ChildItem $b -Recurse -File -Filter '*.apk' -Force -ErrorAction SilentlyContinue)
A ('   APK count=' + $apk.Count)
foreach($a in $apk){ A ('     ' + $a.FullName.Substring($b.Length) + '  ' + [math]::Round($a.Length/1MB,1) + 'MB') }
A '=== 3. merge-inventory obj/obj2/siblinggate content types ==='
foreach($p in @('C:\Projects\iBLOC\.local\merge-inventory-20261217\obj','C:\Projects\iBLOC\.local\merge-inventory-20261217\obj2','C:\Projects\iBLOC\.local\merge-inventory-20261217\siblinggate')){
  A ('   -- ' + $p)
  Get-ChildItem $p -Recurse -File -Force | Select-Object -First 4 | ForEach-Object { A ('      ' + $_.Name + ' ' + [math]::Round($_.Length/1MB,2) + 'MB') }
}
A '=== 4. mirage target reality check: any target dir with >20GB anywhere named target under iBLOC ==='
Get-ChildItem 'C:\Projects\iBLOC' -Directory -Recurse -Depth 3 -Force -ErrorAction SilentlyContinue | Where-Object { $_.Name -eq 'target' } | ForEach-Object { A ('   ' + $_.FullName + ' link=' + $_.LinkType) }
A '=== 5. mirage main target size + live? ==='
A ('   mirage\target newest=' + (Get-ChildItem 'C:\Projects\iBLOC\mirage\target' -Recurse -File -Force -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1).LastWriteTime)
A '=== 6. brain-live exes: are they copies of repo build outputs? ==='
A ('   repo target has server exe? ' + (@(Get-ChildItem 'C:\Projects\iBLOC\encephalon\target' -Recurse -File -Filter 'encephalon-server*.exe' -Force -ErrorAction SilentlyContinue).Count))
A '=== 7. stray .obj ==='
A ('   ' + ((Get-Item 'C:\Projects\iBLOC\.local\stray\prefrontal-NONE-20261213.obj' -Force | Select-Object Length,LastWriteTime | Out-String)))
A '=== 8. mirage-window-check exe vs evidence files ==='
$mw='C:\Projects\iBLOC\.local\mirage-window-check-20261217'
A ('   PNG=' + (@(Get-ChildItem $mw -File -Filter '*.png').Count) + ' JSON=' + (@(Get-ChildItem $mw -File -Filter '*.json').Count) + ' log=' + (@(Get-ChildItem $mw -File -Filter '*.log').Count) + ' md=' + (@(Get-ChildItem $mw -File -Filter '*.md').Count))
A '=== 9. free space ==='
$d=Get-PSDrive C; A ('   Free=' + $d.Free)
Write-Output DONE