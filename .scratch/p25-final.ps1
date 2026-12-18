$ErrorActionPreference = 'Continue'
$out = New-Object System.Collections.ArrayList
function Add-Line($s){ [void]$out.Add([string]$s) }
function RealSize([string]$p){
  if(-not (Test-Path -LiteralPath $p)){ return -1 }
  $sum=[int64]0; $stack=New-Object System.Collections.ArrayList; [void]$stack.Add($p)
  while($stack.Count -gt 0){
    $cur=$stack[$stack.Count-1]; $stack.RemoveAt($stack.Count-1)
    foreach($it in @(Get-ChildItem -LiteralPath $cur -Force -ErrorAction SilentlyContinue)){
      $rp = (($it.Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0)
      if($it.PSIsContainer){ if($rp){ [void]$stack.Add($it.FullName) } } else { if($rp){ $sum=$sum+[int64]$it.Length } }
    }
  }
  return $sum
}
Add-Line ("=== NOW " + (Get-Date).ToString('o') + " C_FREE=" + (Get-PSDrive C).Free)
Add-Line "=== zombie proc start times ==="
foreach($pid in @(46760,27288,32340,49628)){
  try { $p = Get-Process -Id $pid -ErrorAction Stop; Add-Line ("  PID " + $pid + " start=" + $p.StartTime.ToString('yyyy-MM-dd HH:mm:ss') + " name=" + $p.ProcessName) } catch { Add-Line ("  PID " + $pid + " GONE") }
}
Add-Line "=== .local top-level (junction-safe) ==="
$tot=[int64]0
foreach($d in @(Get-ChildItem -LiteralPath 'C:\Projects\iBLOC\.local' -Force -ErrorAction SilentlyContinue | Sort-Object Name)){
  if($d.PSIsContainer){
    $j = (($d.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0)
    $s = if($j){-2}else{RealSize $d.FullName}
    if(-not $j){ $tot=$tot+[int64]$s }
    Add-Line ("  L|" + $d.Name + "|" + $s + "|j=" + $j)
  } else { Add-Line ("  F|" + $d.Name + "|" + $d.Length); $tot=$tot+[int64]$d.Length }
}
Add-Line ("  LOCAL_TOTAL=" + $tot)
Add-Line "=== shadow\.local top-level (junction-safe) ==="
$tot2=[int64]0
foreach($d in @(Get-ChildItem -LiteralPath 'C:\Projects\iBLOC\shadow\.local' -Force -ErrorAction SilentlyContinue | Sort-Object Name)){
  if($d.PSIsContainer){
    $j = (($d.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0)
    $s = if($j){-2}else{RealSize $d.FullName}
    if(-not $j){ $tot2=$tot2+[int64]$s }
    Add-Line ("  S|" + $d.Name + "|" + $s + "|j=" + $j)
  } else { Add-Line ("  S|" + $d.Name + "|" + $d.Length + "|file"); $tot2=$tot2+[int64]$d.Length }
}
Add-Line ("  SHADOW_LOCAL_TOTAL=" + $tot2)
Add-Line "=== shadow\.local scratch dirs children ==="
foreach($p in @('tmp-commit','commit_claim','probe-incr','tmp-hf2','asr-probe','apk')){
  $full = 'C:\Projects\iBLOC\shadow\.local\' + $p
  Add-Line ("  -- " + $p)
  foreach($it in @(Get-ChildItem -LiteralPath $full -Force -ErrorAction SilentlyContinue | Select-Object -First 12)){
    $s = if($it.PSIsContainer){(RealSize $it.FullName)}else{$it.Length}
    Add-Line ("     " + $it.Name + "|" + $s + "|" + $it.LastWriteTime.ToString('MM-dd HH:mm'))
  }
}
Add-Line "=== pet-merge inflight refs to wt- ==="
foreach($f in @('inflight-manifest.json','inflight-snapshot-sha256.txt')){
  $full = 'C:\Projects\iBLOC\.local\pet-merge-20261218\' + $f
  Add-Line ("  -- " + $f)
  if(Test-Path -LiteralPath $full){
    $txt = Get-Content -LiteralPath $full -Raw -ErrorAction SilentlyContinue
    $hits = ([regex]::Matches($txt, '[^
]*wt-(master-after|master-baseline|merge)[^
]*')).Count
    Add-Line ("     totalLen=" + $txt.Length + " wtRefs=" + $hits)
  }
}
Add-Line "=== manifests ==="
foreach($m in @('C:\Projects\iBLOC\shadow\Cargo.toml','C:\Projects\iBLOC\neuron\Cargo.toml','C:\Projects\iBLOC\mirage\Cargo.toml')){
  Add-Line ("  " + $m + " exists=" + (Test-Path -LiteralPath $m))
}
Add-Line "=== .local merge-exec / natural-merge / pet-merge wt registration ==="
foreach($p in @('C:\Projects\iBLOC\.local\merge-exec-20261217','C:\Projects\iBLOC\.local\natural-merge-20261218','C:\Projects\iBLOC\.local\pet-merge-20261218')){
  Add-Line ("  " + $p + " exists=" + (Test-Path -LiteralPath $p) + " size=" + (RealSize $p))
}
$out | Set-Content -LiteralPath 'C:\Projects\iBLOC\shadow\.scratch\p25-final.txt' -Encoding UTF8
Write-Output ("LINES=" + $out.Count)