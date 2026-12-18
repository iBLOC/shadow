$ErrorActionPreference = 'Continue'
$out = New-Object System.Collections.ArrayList
function Add-Line($s){ [void]$out.Add([string]$s) }

Add-Line "=== ALL dart/flutter/cargo/rustc/node procs ==="
Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^(dart|flutter_tester|cargo|rustc|flutter|java|node|adb)' } | ForEach-Object {
  Add-Line ("P|" + $_.ProcessId + "|" + $_.Name + "|" + ($_.CommandLine -replace '\s+',' '))
}

Add-Line "=== .tgt now ==="
if(Test-Path -LiteralPath 'C:\Projects\iBLOC\.tgt'){
  foreach($d in @(Get-ChildItem -LiteralPath 'C:\Projects\iBLOC\.tgt' -Force -ErrorAction SilentlyContinue)){
    Add-Line ("TGT|" + $d.Name + "|" + $d.LastWriteTime.ToString('yyyy-MM-dd HH:mm:ss'))
  }
} else { Add-Line "TGT DIR ABSENT" }

Add-Line "=== mirage target dir ==="
foreach($p in @('C:\Projects\iBLOC\mirage\target','C:\Projects\iBLOC\mirage\.worktrees\feat-natural-motion-20261218')){
  Add-Line ($p + " exists=" + (Test-Path -LiteralPath $p))
}

Add-Line "=== openui-tts dart_tool/build ==="
foreach($p in @('C:\Projects\iBLOC\shadow\.worktrees\openui-tts-20261217\shadow-mobile\.dart_tool','C:\Projects\iBLOC\shadow\.worktrees\openui-tts-20261217\shadow-mobile\build')){
  if(Test-Path -LiteralPath $p){ $i=Get-Item -LiteralPath $p -Force; Add-Line ($p + " exists=True mtime=" + $i.LastWriteTime.ToString('yyyy-MM-dd HH:mm:ss')) } else { Add-Line ($p + " exists=False") }
}

Add-Line "=== TRACKED PATH REFERENCES (shadow master) ==="
$names = @('build-release-0.0.1-20261213','ci-mirage-checkout-20261216','endbrain-family-gate-20261216','feat-auto-20261214-befaf470','feat-auto-20261216-3cada399','feat-auto-20261216-97eb63fd','feat-auto-20261216-cb17bd38','feat-auto-20261217-9b4b19f9','feat-auto-20261217-ddbe8c7e','feat-desktop-menu-native-20261216','feat-desktop-menu-overlay-20261215','feat-desktop-mirage-wire-20261216','feat-endbrain-residue-20261216','gate-tally-20261217','image-context-desktop-20261217','menu-redesign-20261217','merge-master-20261216','visual-pull-20261217','openui-tts-20261217','feat-mobile-openui-20261210')
foreach($n in $names){
  $hits = & git -C 'C:\Projects\iBLOC\shadow' grep -n --fixed-strings $n master -- 2>$null
  if($hits){ foreach($h in $hits){ Add-Line ("REF|shadow|" + $n + "|" + $h) } } else { Add-Line ("REF|shadow|" + $n + "|NONE") }
}

Add-Line "=== TRACKED PATH REFERENCES (neuron main) ==="
foreach($n in @('endbrain-residue-20261216','neuron-head-20261217','feat-lowvram-h3-design-20261214')){
  $hits = & git -C 'C:\Projects\iBLOC\neuron' grep -n --fixed-strings $n main -- 2>$null
  if($hits){ foreach($h in $hits){ Add-Line ("REF|neuron|" + $n + "|" + $h) } } else { Add-Line ("REF|neuron|" + $n + "|NONE") }
}
Add-Line "=== TRACKED PATH REFERENCES (mirage master) ==="
foreach($n in @('feat-motion-format-20261215','feat-abi-motion-pose-20261216','feat-host-artifact-20261216','feat-desktop-host-wire-20261216')){
  $hits = & git -C 'C:\Projects\iBLOC\mirage' grep -n --fixed-strings $n master -- 2>$null
  if($hits){ foreach($h in $hits){ Add-Line ("REF|mirage|" + $n + "|" + $h) } } else { Add-Line ("REF|mirage|" + $n + "|NONE") }
}
$out | Set-Content -LiteralPath 'C:\Projects\iBLOC\shadow\.scratch\p22-refs.txt' -Encoding UTF8
Write-Output ("LINES=" + $out.Count)