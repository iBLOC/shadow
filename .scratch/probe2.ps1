$ErrorActionPreference='SilentlyContinue'
$o=@()
$procs = Get-CimInstance Win32_Process
$byId=@{}; foreach($p in $procs){ $byId[$p.ProcessId]=$p }
foreach($p in $procs){
  if($p.CommandLine -match 'iBLOC' -or $p.Name -match 'flutter|dart|cargo|rustc|java|gradle'){
    $ppid=$p.ParentProcessId; $par=''
    if($byId.ContainsKey($ppid)){ $par=$byId[$ppid].Name + ' [' + $ppid + '] :: ' + $byId[$ppid].CommandLine }
    $o += ('PID=' + $p.ProcessId + ' ' + $p.Name)
    $o += ('  CMD=' + $p.CommandLine)
    $o += ('  PARENT=' + $par)
  }
}
$o += '=== shadow/.local'
foreach($n in @('C:\Projects\iBLOC\shadow\.local','C:\Projects\iBLOC\shadow\.scratch')){
  if(Test-Path $n){ $s=(Get-ChildItem $n -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum; $o += ($n + ' => ' + [math]::Round($s/1MB,1) + ' MB') }
}
$o += '=== mirage target dirs'
foreach($w in @('feat-motion-format-20261215','feat-abi-motion-pose-20261216','feat-host-artifact-20261216','feat-desktop-host-wire-20261216')){
  $p='C:\Projects\iBLOC\mirage\.worktrees\' + $w
  if(Test-Path $p){
    $tg = @(Get-ChildItem $p -Recurse -Directory -Filter target -Depth 3 -ErrorAction SilentlyContinue)
    $cc = @(Get-ChildItem $p -Recurse -Directory -Filter '.cargo' -Depth 2 -ErrorAction SilentlyContinue)
    $o += ($w + ' : targetdirs=' + $tg.Count + ' cargodirs=' + $cc.Count)
    foreach($t in $tg){ $s=(Get-ChildItem $t.FullName -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum; $o += ('   target => ' + $t.FullName + ' ' + [math]::Round($s/1MB,1) + ' MB') }
  }
}
$o += ('CARGO_TARGET_DIR env: ' + $env:CARGO_TARGET_DIR)
foreach($p in @('C:\Projects\iBLOC\mirage\target','C:\Projects\iBLOC\mirage\.cargo')){ $o += ($p + ' exists=' + (Test-Path $p)) }
$o += '=== feat-brain-endpoint-fix-20261215'
$p='C:\Projects\iBLOC\shadow\.worktrees\feat-brain-endpoint-fix-20261215'
if(Test-Path $p){ $o += (Get-ChildItem $p -Force | Out-String); $o += (Get-ChildItem $p -Recurse -Force -Depth 2 | Select-Object -First 25 | Out-String) }
$o | Set-Content -Encoding UTF8 'C:\Projects\iBLOC\shadow\.scratch\probe2.txt'
Write-Output OK