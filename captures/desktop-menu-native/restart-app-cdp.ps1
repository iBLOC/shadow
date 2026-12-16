param([int]$CdpPort = 9222)
$ErrorActionPreference = 'Stop'
$exe = Join-Path $env:LOCALAPPDATA 'Shadow Desktop\shadow-desktop.exe'
if (-not (Test-Path $exe)) { Write-Output ('NO-EXE ' + $exe); exit 3 }

# ---- 1) 停掉旧实例（它正停在 5178 那个空页面上） ----
$old = Get-Process -Name 'shadow-desktop' -ErrorAction SilentlyContinue
if ($old) { $old | Stop-Process -Force; Start-Sleep -Seconds 2; Write-Output ('STOPPED-OLD-PIDS=' + ($old.Id -join ',')) }

# ---- 2) 带 WebView2 远程调试端口重启（原生源不变 ⇒ IPC 不被 ACL 挡） ----
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--remote-debugging-port=' + $CdpPort + ' --remote-allow-origins=*'
$p = Start-Process -FilePath $exe -WorkingDirectory (Split-Path -Parent $exe) -PassThru
Write-Output ('STARTED-PID=' + $p.Id)

# ---- 3) 等 CDP 端口与 wdio 通道都起来 ----
$cdp = $false; $wdio = $false
for ($i = 0; $i -lt 90; $i++) {
  Start-Sleep -Seconds 2
  if (-not $cdp) { try { $r = Invoke-WebRequest -Uri ('http://127.0.0.1:' + $CdpPort + '/json/version') -UseBasicParsing -TimeoutSec 3; if ($r.StatusCode -eq 200) { $cdp = $true } } catch {} }
  if (-not $wdio) { try { $r2 = Invoke-WebRequest -Uri 'http://127.0.0.1:4445/status' -UseBasicParsing -TimeoutSec 3; if ($r2.StatusCode -eq 200) { $wdio = $true } } catch {} }
  if ($cdp -and $wdio) { break }
}
Write-Output ('CDP-READY=' + $cdp + ' WDIO-READY=' + $wdio)
if (-not $cdp) { exit 4 }
try { (Invoke-WebRequest -Uri ('http://127.0.0.1:' + $CdpPort + '/json/list') -UseBasicParsing).Content } catch { Write-Output 'JSON-LIST-ERR' }
