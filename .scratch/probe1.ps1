$ErrorActionPreference='SilentlyContinue'
$o=@()
# 1. flutter_tester working dirs (is a flutter dev bridge alive?)
Get-CimInstance Win32_Process | Where-Object { $_.Name -match 'flutter|dart|node' -and $_.CommandLine -match 'shadow|iBLOC|flutter' } | ForEach-Object {
  $o += "PROC $($_.ProcessId) $($_.Name) :: $($_.CommandLine)"
}
# 2. mirage cargo config / shared target
foreach($p in @('C:\Projects\iBLOC\mirage\.cargo\config.toml','C:\Projects\iBLOC\mirage\.cargo\config','C:\Projects\iBLOC\mirage\Cargo.toml')){
  if(Test-Path $p){ $o += "--- $p"; $o += (Get-Content $p -Raw) }
}
# 3. contents of the 3 protected mirage worktrees
foreach($w in @('feat-motion-format-20261215','feat-abi-motion-pose-20261216','feat-host-artifact-20261216')){
  $p="C:\Projects\iBLOC\mirage\.worktrees\$w"
  if(Test-Path $p){ $o += "--- mirage wt $w"; $o += ((Get-ChildItem $p -Force | Select-Object -ExpandProperty Name) -join ', ') }
}
# 4. stale unregistered dirs
foreach($p in @('C:\Projects\iBLOC\shadow\.worktrees\feat-brain-endpoint-fix-20261215','C:\Projects\iBLOC\shadow\.local')){
  if(Test-Path $p){ $o += "--- $p"; $o += ((Get-ChildItem $p -Force | Select-Object Name,Mode | Out-String)) }
}
$o | Set-Content -Encoding UTF8 'C:\Projects\iBLOC\shadow\.scratch\probe1.txt'
Write-Output "OK"
