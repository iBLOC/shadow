param(
  [Parameter(Mandatory=$true)][string]$Src,
  [Parameter(Mandatory=$true)][string]$Out,
  [int]$X=0,[int]$Y=0,[int]$CW=0,[int]$CH=0,[int]$Zoom=3
)
$ErrorActionPreference='Stop'
# ⚠️ 纯 PowerShell 实现（不 Add-Type C#）：pwsh 7 的 .NET 里 System.Drawing 的
#    GDI+ 类型搬到 System.Private.Windows.GdiPlus ⇒ ⇒ 用 C# 片段编译会报 CS0012。
Add-Type -AssemblyName System.Drawing
$srcFull = (Resolve-Path $Src).Path
$img = [System.Drawing.Bitmap]::FromFile($srcFull)
try {
  if ($CW -le 0) { $CW = $img.Width - $X }
  if ($CH -le 0) { $CH = $img.Height - $Y }
  $big = New-Object System.Drawing.Bitmap ([int]($CW * $Zoom)), ([int]($CH * $Zoom))
  try {
    $g = [System.Drawing.Graphics]::FromImage($big)
    try {
      $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
      $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half
      $dstRect = New-Object System.Drawing.Rectangle 0, 0, ([int]($CW * $Zoom)), ([int]($CH * $Zoom))
      $srcRect = New-Object System.Drawing.Rectangle ([int]$X), ([int]$Y), ([int]$CW), ([int]$CH)
      $g.DrawImage($img, $dstRect, $srcRect, [System.Drawing.GraphicsUnit]::Pixel)
    } finally { $g.Dispose() }
    $outFull = if ([System.IO.Path]::IsPathRooted($Out)) { [System.IO.Path]::GetFullPath($Out) } else { [System.IO.Path]::GetFullPath((Join-Path (Get-Location) $Out)) }
    $dir = Split-Path -Parent $outFull
    if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    $big.Save($outFull, [System.Drawing.Imaging.ImageFormat]::Png)
  } finally { $big.Dispose() }
} finally { $img.Dispose() }
Write-Output ("CROPPED " + $X + "," + $Y + " " + $CW + "x" + $CH + " x" + $Zoom + " -> " + $outFull)
