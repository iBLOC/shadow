param(
  # ⚠️ **端口默认不是 60080** —— 那是桌面端自己那台大脑 ⇒ ⇒ 台架去抢它 ⇒ ⇒
  # ⇒ ⇒ 桌面端的大脑当场缺席 ⇒ ⇒ 用户的对话跑进陌生的大脑（2026-11-02 那次真事故）。
  [int]$Port = 60091,
  [string]$ProofDir = 'C:\Projects\iBLOC\encephalon\target\a2ui-proof',
  # ⚠️ **默认模型钉在「没有引擎」那一档** —— `llm/Qwen` 是个**目录**（不是模型）
  # ⇒ ⇒ 回合**秒失败** ⇒ ⇒ 读数 60 毫秒内拿到。
  # ⇒ ⇒ 换成**真模型**（本地 candle 在 CPU 上一轮要几分钟 ⇒ ⇒ 没有 max_tokens）
  # ⇒ ⇒ 这一格会**超时** ⇒ ⇒ 那是**模型太慢**，不是面出问题。
  [string]$Model = 'llm/Qwen',
  [string]$DesktopDir = 'C:\Projects\iBLOC\shadow\shadow-desktop'
)

$ErrorActionPreference = 'Stop'

# ⓪ 两把钥匙**只写进程环境变量、不打印**。
$shadowKey = (Get-Content (Join-Path $ProofDir 'shadow.key') -Raw).Trim()
$adminKey  = (Get-Content (Join-Path $ProofDir 'admin.key')  -Raw).Trim()
$base = 'http://127.0.0.1:' + $Port

# ❶ **先把默认模型钉死** ⇒ ⇒ 这一格量的是「面到不到用户眼前」，
#    ⇒ ⇒ 那一圈（生产那一圈）必然**等这一轮结束** ⇒ ⇒ 模型必须结束得掉。
try {
  $body = @{ model = $Model } | ConvertTo-Json -Compress
  $r = Invoke-WebRequest "$base/model/default" -Method POST `
    -ContentType 'application/json' -Headers @{ 'X-Shadow-Key' = $shadowKey } `
    -Body $body -TimeoutSec 10
  Write-Output ('default model pinned: ' + $Model + ' (HTTP ' + $r.StatusCode + ')')
} catch {
  Write-Output ('⚠️ 钉模型失败（这一格仍可跑，只是回合的快慢不定）：' + $_.Exception.Message)
}

# ❷ 跑**桌面端那条活体判据**（真的大脑 ⇒ 真客户端 ⇒ 真 DOM）。
$env:AGUI_LIVE_URL         = $base
$env:AGUI_LIVE_KEY         = $shadowKey
$env:AGUI_LIVE_ADMIN_TOKEN = $adminKey
Set-Location $DesktopDir
pnpm vitest run src/lib/agui/__tests__/aguiA2uiLive.test.tsx
exit $LASTEXITCODE