$ErrorActionPreference='SilentlyContinue'
$o=@()
$o += '=== FULL cargo/rustc command lines (which target dirs are live) ==='
Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^cargo|^rustc' } | ForEach-Object {
  $c=$_.CommandLine
  if($c.Length -gt 400){$c=$c.Substring(0,400)}
  $o += ('  PID=' + $_.ProcessId + ' :: ' + $c)
}
$o += '=== unregistered dirs under shadow/.worktrees (orphan check) ==='
$reg = @((git -C 'C:\Projects\iBLOC\shadow' worktree list --porcelain | Select-String '^worktree ' | ForEach-Object { $_.Line.Substring(9) }))
$regAbs = @($reg | ForEach-Object { $_ -replace '/','\' })
Get-ChildItem 'C:\Projects\iBLOC\shadow\.worktrees' -Directory -Force | ForEach-Object {
  if($regAbs -notcontains $_.FullName){ $o += ('  ORPHAN: ' + $_.FullName) }
}
$o += '=== unregistered dirs under mirage/.worktrees ==='
$regM = @((git -C 'C:\Projects\iBLOC\mirage' worktree list --porcelain | Select-String '^worktree ' | ForEach-Object { $_.Line.Substring(9) -replace '/','\' }))
Get-ChildItem 'C:\Projects\iBLOC\mirage\.worktrees' -Directory -Force | ForEach-Object { if($regM -notcontains $_.FullName){ $o += ('  ORPHAN: ' + $_.FullName) } }
$o += '=== unregistered dirs under neuron/.worktrees ==='
$regN = @((git -C 'C:\Projects\iBLOC\neuron' worktree list --porcelain | Select-String '^worktree ' | ForEach-Object { $_.Line.Substring(9) -replace '/','\' }))
Get-ChildItem 'C:\Projects\iBLOC\neuron\.worktrees' -Directory -Force | ForEach-Object { if($regN -notcontains $_.FullName){ $o += ('  ORPHAN: ' + $_.FullName) } }
$o += '=== natural-merge-20261218 identity (unregistered?) ==='
$nm='C:\Projects\iBLOC\.local\natural-merge-20261218'
if(Test-Path $nm){
  $o += ('  registered-in-shadow=' + ($regAbs -contains ($nm + '\wt-base')) + ' ' + ($regAbs -contains ($nm + '\wt-merge')))
  $o += ('  has .git file: ' + (Test-Path ($nm + '\wt-base\.git')) + ' / ' + (Test-Path ($nm + '\wt-merge\.git')))
  foreach($s in @('wt-base','wt-merge')){
    $p=$nm+'\'+$s
    if(Test-Path ($p+'\.git')){ $o += ('   ' + $s + ' .git content: ' + (Get-Content ($p+'\.git') -Raw)) }
    if(Test-Path $p){ $o += ('   ' + $s + ' HEAD=' + ((& git -C $p rev-parse HEAD) -join '') + ' status=' + (@(& git -C $p status --porcelain)).Count) }
  }
}
$o += '=== refs to baseline-head worktree ==='
$o += ((& git -C 'C:\Projects\iBLOC\shadow' grep -n -I -- 'shadow-ledger' -- '*.md' '*.mjs' '*.js' '*.ps1' 2>$null | Select-Object -First 12) -join [Environment]::NewLine)
$o | Set-Content -Encoding UTF8 'C:\Projects\iBLOC\shadow\.scratch\probe8.txt'
Write-Output OK