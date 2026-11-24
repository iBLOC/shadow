#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
#
# 宿主端判据跑法 —— 纯 C 模块（app/src/vad.c）不依赖 Zephyr ⇒ ⇒ 可以在
# 开发机上直接编直接跑。
#
# 默认用 cc；有别的编译器就用 CC=... 覆盖。
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
APP="$(cd "$HERE/.." && pwd)"
CC="${CC:-cc}"
OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT

# ⚠️ -Wno-unused-command-line-argument —— 有些宿主（Windows 的 clang）不链接
# 独立的 libm ⇒ ⇒ -lm 会被判「没用的命令行参数」⇒ ⇒ 而 -Werror 会把它
# 变成编译失败 ⇒ ⇒ 这一条不许删。
"$CC" -std=c99 -Wall -Wextra -Werror -Wno-unused-command-line-argument -O1 \
  -I "$APP/src/include" \
  "$APP/src/vad.c" "$HERE/vad_host_test.c" \
  -o "$OUT/vad_host_test" -lm

"$OUT/vad_host_test"
