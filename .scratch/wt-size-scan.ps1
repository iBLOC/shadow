$ErrorActionPreference='SilentlyContinue'
$out = @()
$repos = @('C:\Projects\iBLOC\shadow','C:\Projects\iBLOC\mirage','C:\Projects\iBLOC\neuron')
foreach($r in $repos){
  $lines = & git -C $r worktree list --porcelain
  $paths = @()
  foreach($l in $lines){ if($l -like 'worktree *'){ $paths += $l.Substring(9) } }
  foreach($p in $paths){
    if(Test-Path $p){
      $bytes = (Get-ChildItem $p -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum
      if($null -eq $bytes){$bytes=0}
      $out += [PSCustomObject]@{ Repo=(Split-Path $r -Leaf); Path=$p; MB=[math]::Round($bytes/1MB,1); Bytes=$bytes }
    } else {
      $out += [PSCustomObject]@{ Repo=(Split-Path $r -Leaf); Path=$p; MB=-1; Bytes=-1 }
    }
  }
}
$out | Sort-Object Bytes -Descending | ConvertTo-Json -Depth 3
