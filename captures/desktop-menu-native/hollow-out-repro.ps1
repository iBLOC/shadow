# --------------------------------------------------------------------------
# 「把判据掏空 ⇒ 普通跑 EXIT=1」的复现脚本（2026-12-16）
#
#   用法（仓根下）：
#     pwsh -NoProfile -File captures/desktop-menu-native/hollow-out-repro.ps1
#
# 机制：把 R8（浮层表面阴影走浮层档）**掏空**（恒真 ＝ 永远不报违规）
#   ⇒ ⇒ 闸的「变异用例并入普通跑」机制会发现「这条改坏样本没被判红」
#   ⇒ ⇒ 普通跑直接红（kind=rule-disabled）⇒ ⇒ 退出码 1
#   ⇒ ⇒ 跑完自动还原判据文件（finally），不留残留。
$ErrorActionPreference = 'Stop'
$code = 0
$lib = 'scripts/lib/desktop-overlay-surface.mjs'
$bak = "$lib.hollowout.bak"
Copy-Item $lib $bak -Force
try {
  $t = Get-Content $lib -Raw
  $needle = 'export function ruleOverlaySurfaceShadow({ indexCss, tokensCss, selectTsx }) {'
  if (-not $t.Contains($needle)) { Write-Output 'NEEDLE-NOT-FOUND'; exit 2 }
  $inj = $needle + [Environment]::NewLine + '  return []; // ← 掏空：恒真（永远不报违规）'
  $t = $t.Replace($needle, $inj)
  Set-Content -Path $lib -Value $t -NoNewline -Encoding utf8
  node scripts/check-desktop-overlay-surface.mjs
  $code = $LASTEXITCODE
  Write-Output ('EXIT=' + $code)
} finally {
  Move-Item $bak $lib -Force
  Write-Output 'RESTORED'
}
# ⚠️ **本脚本的退出码＝闸的退出码** ⇒ ⇒ 这一条命令本身就能当 CI 判据用
#    （掏空 ⇒ 1；没掏空 ⇒ 0）—— 免得下一个人只看到输出里的 EXIT= 那一行。
exit $code
