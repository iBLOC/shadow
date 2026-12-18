$ErrorActionPreference='SilentlyContinue'
$out='C:\Projects\iBLOC\shadow\.scratch\probe16.txt'
Set-Content -Encoding UTF8 $out ''
function A($t){ Add-Content -Encoding UTF8 -Path $out -Value $t }
function RealSize([string]$p){
  if(-not (Test-Path -LiteralPath $p)){ return -1 }
  $sum=[int64]0; $stack=New-Object 'System.Collections.ArrayList'; [void]$stack.Add($p)
  while($stack.Count -gt 0){ $cur=$stack[$stack.Count-1]; $stack.RemoveAt($stack.Count-1)
    foreach($it in @(Get-ChildItem -LiteralPath $cur -Force)){
      if($it.PSIsContainer){ if((($it.Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0)){ [void]$stack.Add($it.FullName) } }
      else { if((($it.Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0)){ $sum=$sum+[int64]$it.Length } }
    }
  }
  $sum
}
A '=== 1. manifests for cargo clean ==='
foreach($p in @('C:\Projects\iBLOC\shadow\.worktrees\image-context-desktop-20261217\shadow-desktop\src-tauri\Cargo.toml','C:\Projects\iBLOC\shadow\.worktrees\build-release-master-20261217\shadow-desktop\src-tauri\Cargo.toml','C:\Projects\iBLOC\neuron\.worktrees\feat-lowvram-h3-design-20261214\Cargo.toml')){
  A ('   ' + $p + ' exists=' + (Test-Path $p))
}
A '=== 2. neuron lowvram target dirs ==='
foreach($t in @('C:\Projects\iBLOC\neuron\.worktrees\feat-lowvram-h3-design-20261214\.target-lowvram','C:\Projects\iBLOC\neuron\.worktrees\feat-lowvram-h3-design-20261214\.target-lowvram-nofeat')){
  A ('   ' + $t + ' exists=' + (Test-Path $t) + ' MB=' + [math]::Round((RealSize $t)/1MB,1) + ' cachedir=' + (Test-Path ($t+'\CACHEDIR.TAG')))
}
A '=== 3. clone-wt2 cwt-* plain dirs or junctions? ==='
$c='C:\Projects\iBLOC\.local\merge-inventory-20261217\clone-wt2'
foreach($d in @(Get-ChildItem $c -Directory -Force)){
  $i=Get-Item $d.FullName -Force
  A ('   ' + $d.Name + ' link=' + $i.LinkType + ' MB=' + [math]::Round((RealSize $d.FullName)/1MB,1))
}
A '=== 4. verify-wt4/5 real sizes (junction-follow?) ==='
foreach($n in @('verify-wt4','verify-wt5','verify-wt5-old')){ $p='C:\Projects\iBLOC\shadow\.local\'+$n; A ('   ' + $n + ' REAL_MB=' + [math]::Round((RealSize $p)/1MB,1)) }
A '=== 5. shadow .worktrees orphan non-junction dirs (empty?) ==='
foreach($d in @(Get-ChildItem 'C:\Projects\iBLOC\shadow\.worktrees' -Directory -Force)){
  $i=Get-Item $d.FullName -Force
  if(-not $i.LinkType){ $f=@(Get-ChildItem $d.FullName -Recurse -File -Force -ErrorAction SilentlyContinue); A ('   ' + $d.Name + ' files=' + $f.Count + ' MB=' + [math]::Round((RealSize $d.FullName)/1MB,2)) }
}
A '=== 6. mirage 3 protected: any target anywhere (full depth) ==='
foreach($w in @('feat-motion-format-20260715','feat-abi-motion-pose-20261216','feat-host-artifact-20261216')){
  $p='C:\Projects\iBLOC\mirage\.worktrees\'+$w
  $t=@(Get-ChildItem $p -Recurse -Directory -Filter 'target' -Force -ErrorAction SilentlyContinue)
  A ('   ' + $w + ' targetdirs=' + $t.Count + ' REAL_MB=' + [math]::Round((RealSize $p)/1MB,1))
}
A '=== 7. image-context-desktop: what is big inside ==='
$ic='C:\Projects\iBLOC\shadow\.worktrees\image-context-desktop-20261217'
foreach($d in @(Get-ChildItem $ic -Directory -Force)){ A ('   ' + $d.Name + ' REAL_MB=' + [math]::Round((RealSize $d.FullName)/1MB,1)) }
$sd=$ic+'\shadow-desktop'
foreach($d in @(Get-ChildItem $sd -Directory -Force)){ A ('     shadow-desktop/' + $d.Name + ' REAL_MB=' + [math]::Round((RealSize $d.FullName)/1MB,1)) }
A '=== 8. trash launcher ==='
A ('   mavis-trash-f474ea6c95d1.cmd exists=' + (Test-Path 'C:\Users\87462\.minimax\bin\mavis-trash-f474ea6c95d1.cmd'))
A '=== 9. free space ==='
$dd=Get-PSDrive C; A ('   Free=' + $dd.Free)
Write-Output DONE