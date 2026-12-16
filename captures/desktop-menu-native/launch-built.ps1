$ErrorActionPreference = 'Stop'
$tauri = 'C:\Projects\iBLOC\shadow\.worktrees\feat-desktop-menu-native-20261216\shadow-desktop\src-tauri\target'
$exe = Join-Path $tauri 'release\shadow-desktop.exe'
if (-not (Test-Path $exe)) { Write-Output 'NO-EXE'; exit 3 }

# ---- 1) 把模型与原生件放到 exe 旁边（不打安装包时的布局） ----
$res = 'C:\Projects\iBLOC\shadow\.worktrees\feat-desktop-menu-native-20261216\shadow-desktop\src-tauri\resources'
New-Item -ItemType Directory -Force -Path (Join-Path $tauri 'release\models\face') | Out-Null
Copy-Item (Join-Path $res 'models\campplus.onnx') (Join-Path $tauri 'release\models\') -Force
Copy-Item (Join-Path $res 'models\face\*') (Join-Path $tauri 'release\models\face\') -Force
Get-ChildItem (Join-Path $res 'bin\*.dll') | ForEach-Object { Copy-Item $_.FullName (Join-Path $tauri 'release\') -Force }

# ---- 2) 停掉已装的旧实例（单实例插件会让第二个实例直接退出） ----
$old = Get-Process -Name 'shadow-desktop' -ErrorAction SilentlyContinue
if ($old) { $old | Stop-Process -Force; Start-Sleep -Seconds 2; Write-Output ('STOPPED-OLD-PIDS=' + ($old.Id -join ',')) }

# ---- 3) 起本工作树构建出来的原生窗口 ----
$env:TAURI_WEBDRIVER_PORT = '4445'
$p = Start-Process -FilePath $exe -WorkingDirectory (Join-Path $tauri 'release') -PassThru
Write-Output ('STARTED-PID=' + $p.Id)

# ---- 4) 等 wdio 评估通道与脑面起来 ----
$ok = $false
for ($i = 0; $i -lt 120; $i++) {
  Start-Sleep -Seconds 2
  try {
    $r = Invoke-WebRequest -Uri 'http://127.0.0.1:4445/status' -TimeoutSec 3 -UseBasicParsing
    if ($r.StatusCode -eq 200) { $ok = $true; break }
  } catch {}
}
if (-not $ok) { Write-Output 'WDIO-NOT-READY'; exit 4 }
Write-Output 'WDIO-READY'
Get-Process -Name 'shadow-desktop' | Select-Object Id,ProcessName | Format-Table -AutoSize | Out-String
