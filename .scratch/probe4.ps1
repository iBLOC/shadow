$ErrorActionPreference='SilentlyContinue'
$o=@()
function DirSize($p){ $s=(Get-ChildItem -LiteralPath $p -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum; if($null -eq $s){0}else{$s} }
$roots=@('C:\Projects\iBLOC\.local','C:\Projects\iBLOC\shadow\.local')
foreach($root in $roots){
  if(-not (Test-Path $root)){continue}
  $o += ('##### ROOT ' + $root)
  Get-ChildItem $root -Directory -Force -ErrorAction SilentlyContinue | ForEach-Object {
    $d=$_
    $isLink = ($d.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0
    $sz = DirSize $d.FullName
    if($sz -gt 30MB -or $isLink){
      $o += ('  DIR ' + $d.Name + ' | MB=' + [math]::Round($sz/1MB,1) + ' | link=' + $isLink + ' | target=' + $(if($isLink){$d.Target}else{''}))
      if($sz -gt 30MB -and -not $isLink){
        Get-ChildItem $d.FullName -Force -ErrorAction SilentlyContinue | ForEach-Object {
          $cs = if($_.PSIsContainer){ DirSize $_.FullName } else { $_.Length }
          if($cs -gt 20MB){ $o += ('      - ' + $_.Name + ' [' + $(if($_.PSIsContainer){'D'}else{'F'}) + '] MB=' + [math]::Round($cs/1MB,1) + ' link=' + (($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0)) }
        }
      }
    }
  }
}
$o += '##### is node_modules-shared-main linked from anywhere?'
$o += ((Get-ChildItem 'C:\Projects\iBLOC' -Recurse -Directory -Force -Depth 3 -ErrorAction SilentlyContinue | Where-Object { $_.LinkType -or $_.Target } | Select-Object FullName,LinkType,@{n='T';e={$_.Target -join ','}} | Where-Object { $_.T -match 'node_modules-shared|\.local' } | Out-String))
$o += '##### C:\t and C:\shadow_build exist?'
$o += ('C:\t=' + (Test-Path 'C:\t') + ' C:\shadow_build=' + (Test-Path 'C:\shadow_build'))
$o | Set-Content -Encoding UTF8 'C:\Projects\iBLOC\shadow\.scratch\local-breakdown.txt'
Write-Output OK