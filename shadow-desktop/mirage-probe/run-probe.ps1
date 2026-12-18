param(
  # mirage 的**canonical 仓根** —— 探针现在编的就是它那三个 crate（path 依赖已改回 canonical）
  # ⇒ ⇒ 产物落它自己的 target ⇒ ⇒ 复用 mirage 那一侧已经编好的 Bevy 产物（省一整轮重编）。
  # ⚠️ **不再指任何工作树** —— 2026-12-18 那一刀：工作树按纪律迟早要删 ⇒ ⇒ 删了这里就跑不通。
  [string]$MirageRoot = 'C:\Projects\iBLOC\mirage',
  # 真模型（开发期从源码仓取；出包后走 exe 同级 models/）
  [string]$Model = 'C:\Projects\iBLOC\mirage\crates\mirage-render\assets\anna.vrm'
)

$ErrorActionPreference = 'Continue'

# ① 产物落哪：复用 mirage **canonical 仓根**的 target（Bevy 那份产物在那儿）
$env:CARGO_TARGET_DIR = Join-Path $MirageRoot 'target'

# ② rustflags 必须与 mirage 那一侧逐字同档。
#    shadow 仓的 .cargo/config.toml 给桌面端加了 -C link-arg=/DEBUG
#    ⇒ ⇒ 依赖指纹变了 ⇒ ⇒ Bevy 整树重编（本机磁盘不够）⇒ ⇒ 这里显式清空。
$env:RUSTFLAGS = ''

# ③ 模型在哪（候选顺序在桌面端核心层里：SHADOW_MIRAGE_VRM 最靠前）
$env:SHADOW_MIRAGE_VRM = $Model

# ④ 帧落盘（人眼能看一眼画面是不是真的变了）
$env:PROBE_OUT = Join-Path $PSScriptRoot 'out'

Set-Location $PSScriptRoot
cargo run --release --offline
exit $LASTEXITCODE
