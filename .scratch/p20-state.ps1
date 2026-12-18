$ErrorActionPreference = 'Continue'
$out = New-Object System.Collections.ArrayList
function Add-Line($s){ [void]$out.Add([string]$s) }
Add-Line ("=== NOW === " + (Get-Date).ToString('o'))
Add-Line ("=== C_FREE === " + (Get-PSDrive C).Free)
$repos = @(
  @{path='C:\Projects\iBLOC\shadow'; def='master'},
  @{path='C:\Projects\iBLOC\mirage'; def='master'},
  @{path='C:\Projects\iBLOC\neuron'; def='main'}
)
foreach($r in $repos){
  Add-Line ("=== REPO " + $r.path + " def=" + $r.def)
  $defSha = (& git -C $r.path rev-parse $r.def 2>$null).Trim()
  Add-Line ("defSha=" + $defSha)
  $raw = & git -C $r.path worktree list --porcelain
  $entries = New-Object System.Collections.ArrayList
  $cur = $null
  foreach($line in $raw){
    if($line -like 'worktree *'){
      if($null -ne $cur){ [void]$entries.Add($cur) }
      $cur = @{ p = $line.Substring(9); branch=''; head=''; bare=$false }
    } elseif($null -ne $cur -and $line -like 'branch *'){ $cur.branch = $line.Substring(7) }
    elseif($null -ne $cur -and $line -like 'HEAD *'){ $cur.head = $line.Substring(5) }
    elseif($null -ne $cur -and $line -eq 'bare'){ $cur.bare = $true }
  }
  if($null -ne $cur){ [void]$entries.Add($cur) }
  foreach($e in $entries){
    $p = $e.p
    $exists = Test-Path -LiteralPath $p
    $dirty = -1; $merged = 'NA'; $uniq = 'NA'
    if($exists -and -not $e.bare){
      $d = @(& git -C $p status --porcelain 2>$null | Where-Object { $_.ToString().Trim() -ne '' })
      $dirty = $d.Count
      & git -C $r.path merge-base --is-ancestor $e.head $defSha 2>$null
      if($LASTEXITCODE -eq 0){ $merged = 'true' } else { $merged = 'false' }
      $uniq = (& git -C $r.path rev-list --count ($defSha + '..' + $e.head) 2>$null).Trim()
    }
    Add-Line ("WT|" + $p + "|exists=" + $exists + "|dirty=" + $dirty + "|merged=" + $merged + "|uniq=" + $uniq + "|branch=" + $e.branch + "|head=" + $e.head)
  }
}
Add-Line "=== PROCS ==="
Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and $_.CommandLine -match 'iBLOC' } | ForEach-Object {
  Add-Line ("PROC|" + $_.ProcessId + "|" + $_.Name + "|" + ($_.CommandLine -replace '\s+',' '))
}
$out | Set-Content -LiteralPath 'C:\Projects\iBLOC\shadow\.scratch\p20-state.txt' -Encoding UTF8
Write-Output ("LINES=" + $out.Count)