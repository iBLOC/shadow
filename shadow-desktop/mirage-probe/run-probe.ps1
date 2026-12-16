param(
  # mirage 的在飞工作树 —— 探针复用它 target 里的 Bevy 产物（省一整轮重编）
  [string]$MirageWorktree = 'C:\Projects\iBLOC\mirage\.worktrees\feat-desktop-host-wire-20261216',
  # 真模型（开发期从源码仓取；出包后走 exe 同级 models/）
  [string]$Model = 'C:\Projects\iBLOC\mirage\crates\mirage-render\assets\anna.vrm'
)

$ErrorActionPreference = 'Continue'

# ① 产物落哪：复用 mirage 工作树的 target（Bevy 那份产物在那儿）
$env:CARGO_TARGET_DIR = Join-Path $MirageWorktree 'target'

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
