param(
  [Parameter(Mandatory=$true)][string]$Src,
  [int]$X=0,[int]$Y=0,[int]$W=0,[int]$H=0,
  [string]$Rgb='63,63,70',
  [int]$Tol=8
)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
# ⚠️ **循环变量不许叫 $x/$y** —— PowerShell 的变量名**大小写不敏感** ⇒ ⇒
#    $X 与 $x 是**同一个变量** ⇒ ⇒ 循环里每迭代一次都会改写边界
#    ⇒ ⇒ 越界到 GetPixel(Width) ⇒ ⇒ 抛 "Parameter must be positive and < Width"。
$bmp = [System.Drawing.Bitmap]::FromFile((Resolve-Path $Src))
try {
  if ($W -le 0) { $W = $bmp.Width - $X }
  if ($H -le 0) { $H = $bmp.Height - $Y }
  $x0 = $X; $y0 = $Y; $x1 = $X + $W; $y1 = $Y + $H
  Write-Output ('IMG ' + $bmp.Width + 'x' + $bmp.Height + ' REGION ' + $x0 + ',' + $y0 + ' -> ' + $x1 + ',' + $y1)
  $parts = $Rgb.Split(',')
  $tr=[int]$parts[0]; $tg=[int]$parts[1]; $tb=[int]$parts[2]
  $hits=0; $minX=999999; $minY=999999; $maxX=-1; $maxY=-1
  $colors = @{}
  for ($py=$y0; $py -lt $y1; $py++) {
    for ($px=$x0; $px -lt $x1; $px++) {
      $c = $bmp.GetPixel($px,$py)
      if ([math]::Abs($c.R-$tr) -le $Tol -and [math]::Abs($c.G-$tg) -le $Tol -and [math]::Abs($c.B-$tb) -le $Tol) {
        $hits++
        if ($px -lt $minX) { $minX = $px }
        if ($px -gt $maxX) { $maxX = $px }
        if ($py -lt $minY) { $minY = $py }
        if ($py -gt $maxY) { $maxY = $py }
      }
      $key = '' + $c.R + ',' + $c.G + ',' + $c.B
      if ($colors.ContainsKey($key)) { $colors[$key] = $colors[$key] + 1 } else { $colors[$key] = 1 }
    }
  }
  Write-Output ('TARGET=' + $Rgb + ' TOL=' + $Tol)
  Write-Output ('THUMB-HITS=' + $hits)
  if ($hits -gt 0) { Write-Output ('THUMB-BBOX=minX:' + $minX + ' minY:' + $minY + ' maxX:' + $maxX + ' maxY:' + $maxY + ' W=' + ($maxX-$minX+1) + ' H=' + ($maxY-$minY+1)) }
  $top = $colors.GetEnumerator() | Sort-Object Value -Descending | Select-Object -First 8
  foreach ($t in $top) { Write-Output ('  ' + $t.Key + ' x' + $t.Value) }
} finally { $bmp.Dispose() }
