param(
  [Parameter(Mandatory=$true)][string]$Out,
  [string]$ProcName = 'shadow-desktop',
  [switch]$Front
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
if (-not ('NativeCap' -as [type])) {
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class NativeCap {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr hWnd, IntPtr hdcBlt, uint nFlags);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
}
"@
}
$p = Get-Process -Name $ProcName -ErrorAction Stop | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $p) { Write-Output 'NO-WINDOW'; exit 3 }
$h = $p.MainWindowHandle
if ($Front) { [void][NativeCap]::ShowWindow($h, 9); Start-Sleep -Milliseconds 300; [void][NativeCap]::SetForegroundWindow($h); Start-Sleep -Milliseconds 400 }
$r = New-Object NativeCap+RECT
[void][NativeCap]::GetWindowRect($h, [ref]$r)
$w = $r.Right - $r.Left; $ht = $r.Bottom - $r.Top
$bmp = New-Object System.Drawing.Bitmap($w, $ht, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$hdc = $g.GetHdc()
$ok = [NativeCap]::PrintWindow($h, $hdc, 2)
$g.ReleaseHdc($hdc)
$g.Dispose()
$dir = Split-Path -Parent $Out
if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
$bmp.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
# quick stats: is it blank/black?
$dark = 0; $total = 0
for ($y = 0; $y -lt $ht; $y += 7) {
  for ($x = 0; $x -lt $w; $x += 7) {
    $c = $bmp.GetPixel($x, $y); $total++
    if (($c.R + $c.G + $c.B) -lt 24) { $dark++ }
  }
}
$bmp.Dispose()
Write-Output ("PRINTWINDOW=" + $ok + " SIZE=" + $w + "x" + $ht + " DARK=" + $dark + "/" + $total + " OUT=" + $Out)
