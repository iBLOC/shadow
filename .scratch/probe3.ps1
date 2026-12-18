$ErrorActionPreference='SilentlyContinue'
$res=@()
$roots=@('C:\Projects\iBLOC\.local','C:\Projects\iBLOC\shadow\.local')
foreach($root in $roots){
  if(-not (Test-Path $root)){continue}
  Get-ChildItem $root -Directory -Force -ErrorAction SilentlyContinue | ForEach-Object {
    $top=$_
    Get-ChildItem $top.FullName -Recurse -Directory -Force -Depth 3 -ErrorAction SilentlyContinue |
      Where-Object { $_.Name -in @('target','node_modules','build','.dart_tool','dist','out','release','debug','.next','coverage') } |
      ForEach-Object {
        $s=(Get-ChildItem $_.FullName -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum
        if($null -eq $s){$s=0}
        if($s -gt 5MB){ $res+=[PSCustomObject]@{MB=[math]::Round($s/1MB,1); Top=$top.Name; P=$_.FullName} }
      }
  }
}
$res | Sort-Object MB -Descending | Select-Object -First 60 | ConvertTo-Json -Depth 3 | Set-Content -Encoding UTF8 'C:\Projects\iBLOC\shadow\.scratch\local-artifacts.json'
$o=@()
$o += '=== dirty files in worktrees we keep but may clean artifacts in'
foreach($w in @('C:\Projects\iBLOC\neuron\.worktrees\feat-lowvram-h3-design-20261214','C:\Projects\iBLOC\shadow\.worktrees\build-release-master-20261217')){
  $o += ('--- ' + $w)
  $o += ((git -C $w status --porcelain) -join ' ;; ')
}
$o += '=== protected build-release-master worktree internals'
$p='C:\Projects\iBLOC\shadow\.worktrees\build-release-master-20261217'
$o += ((Get-ChildItem $p -Force | Select-Object Name,Mode | Out-String))
$o += '=== .local/build-release-master-20261217 contents'
$p2='C:\Projects\iBLOC\.local\build-release-master-20261217'
if(Test-Path $p2){ $o += ((Get-ChildItem $p2 -Force | Select-Object Name,Mode,Length | Out-String)) }
$o += '=== mirage-window-check-20261217 contents'
$p3='C:\Projects\iBLOC\.local\mirage-window-check-20261217'
if(Test-Path $p3){ $o += ((Get-ChildItem $p3 -Force | Select-Object Name,Mode,Length | Out-String)) }
$o += '=== pet-merge-20261218 contents'
$p4='C:\Projects\iBLOC\.local\pet-merge-20261218'
if(Test-Path $p4){ $o += ((Get-ChildItem $p4 -Force | Select-Object Name,Mode,Length | Out-String)) }
$o | Set-Content -Encoding UTF8 'C:\Projects\iBLOC\shadow\.scratch\probe3.txt'
Write-Output OK