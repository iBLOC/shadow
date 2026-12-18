$ErrorActionPreference='Continue'
$cfg = @(
  @{Repo='C:\Projects\iBLOC\shadow'; Def='master'},
  @{Repo='C:\Projects\iBLOC\mirage'; Def='master'},
  @{Repo='C:\Projects\iBLOC\neuron'; Def='main'}
)
$res=@()
foreach($c in $cfg){
  $lines = & git -C $c.Repo worktree list --porcelain
  $cur=$null
  $entries=@()
  foreach($l in $lines){
    if($l -like 'worktree *'){ $cur=[PSCustomObject]@{Path=$l.Substring(9); Branch=''; Detached=$false}
      $entries+=$cur }
    elseif($l -like 'branch *'){ $cur.Branch=$l.Substring(7) }
    elseif($l -eq 'detached'){ $cur.Detached=$true }
  }
  $defSha = (& git -C $c.Repo rev-parse $c.Def | Out-String).Trim()
  foreach($e in $entries){
    $p = $e.Path -replace '/','\'
    if($p -eq $c.Repo){ continue }
    if(-not (Test-Path $p)){ $res+=[PSCustomObject]@{Repo=(Split-Path $c.Repo -Leaf);Path=$p;Exists=$false}; continue }
    $st = @(& git -C $p status --porcelain)
    $dirty = @($st | Where-Object { $_ -and $_.ToString().Trim() -ne '' }).Count
    $head = (& git -C $p rev-parse HEAD | Out-String).Trim()
    $merged=$false
    if($head){ & git -C $c.Repo merge-base --is-ancestor $head $defSha; if($LASTEXITCODE -eq 0){$merged=$true} }
    $uniq = 0
    if($head){ $u = (& git -C $c.Repo rev-list --count "$($c.Def)..$head" | Out-String).Trim(); if($u){$uniq=[int]$u} }
    $unpushed = 0
    if($head -and $uniq -gt 0){
      $pp = (& git -C $c.Repo rev-list --count --not --remotes $head | Out-String).Trim()
      if($pp){ $unpushed=[int]$pp }
    }
    $res+=[PSCustomObject]@{
      Repo=(Split-Path $c.Repo -Leaf); Path=$p; Branch=($e.Branch -replace 'refs/heads/',''); Detached=$e.Detached
      Head=$head.Substring(0,8); Dirty=$dirty; Merged=$merged; Uniq=$uniq; Unpushed=$unpushed
    }
  }
}
$res | ConvertTo-Json -Depth 3 | Set-Content -Encoding UTF8 'C:\Projects\iBLOC\shadow\.scratch\wt-audit.json'
Write-Output "WROTE $($res.Count)"
