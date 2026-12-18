$ErrorActionPreference='SilentlyContinue'
$res=@()
$roots=@('C:\Projects\iBLOC\shadow\.worktrees','C:\Projects\iBLOC\mirage\.worktrees','C:\Projects\iBLOC\neuron\.worktrees','C:\Projects\iBLOC\.local','C:\Projects\iBLOC\mirage','C:\Projects\iBLOC\shadow')
foreach($root in $roots){
  if(-not (Test-Path $root)){continue}
  Get-ChildItem $root -Recurse -Directory -Depth 4 -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -in @('target','node_modules','build','.dart_tool','dist','out','release','debug') } |
    ForEach-Object {
      $s=(Get-ChildItem $_.FullName -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum
      if($null -eq $s){$s=0}
      if($s -gt 50MB){ $res+=[PSCustomObject]@{GB=[math]::Round($s/1GB,2); MB=[math]::Round($s/1MB,1); P=$_.FullName} }
    }
}
$res | Sort-Object MB -Descending | Select-Object -First 40 | ConvertTo-Json -Depth 3 | Set-Content -Encoding UTF8 'C:\Projects\iBLOC\shadow\.scratch\big-dirs.json'
Write-Output "DONE $($res.Count)"
