#!/usr/bin/env bash
# CI 用的 Android 端脑运行时构建（**可移植** ⇒ ⇒ Linux / macOS runner 上真跑得起来）。
#
# # 为什么 CI 需要**自己**编这一份 .so
#
# ⚠️ `libencephalon.so` **不入 git**（.gitignore:72）⇒ ⇒ checkout 拿不到
# ⇒ ⇒ 发出去的 APK **没有端脑运行时** ⇒ ⇒ Kotlin 把 UnsatisfiedLinkError
#    **catch 掉** ⇒ ⇒ App 起得来、但**没有脑** ⇒ ⇒ 失败长得像成功。
#
# ⚠️ **为什么不调兄弟仓那个 build-android.ps1**（2026-11-22 实测）：
#   · 那个脚本是 **Windows 专用**（`Join-Path` 里写死反斜杠、`$env:TEMP`、
#     `$env:USERPROFILE`、`prebuilt\windows-x86_64`）⇒ ⇒ **Linux runner 上必炸**；
#   · 而 CI 检出的兄弟仓是**钉死的 commit** ⇒ ⇒ 那个仓里**还没有** `-Profile`
#     ⇒ ⇒ 连参数都传不进去。
# ⇒ ⇒ 所以 CI 这一份**必须住在本仓**（本仓的内容 CI 永远是当前 HEAD）。
#
# # 档位怎么定（**不许抄**）
#
# ⚠️ 「移动端要带海马体」这件事**由检出的那份 encephalon 决定**：
#   · 它声明了 `mobile-memory` 档 ⇒ ⇒ 用它；
#   · 它只有 `mobile` + `hippocampus` ⇒ ⇒ 用这**两个**（等价档）；
#   · 都没有 ⇒ ⇒ **响亮地拒**（不许悄悄编出一个没有记忆系统的 .so）。
#
# ⚠️ 而且还要看它**真的把记忆面挂上去**吗（`FaceContent::Full`）——
#   「编进去了」≠「挂上去了」⇒ ⇒ 旧档恒 `EndbrainPlusNeuron` ⇒ ⇒ 记忆面 404。
#
# 用法：
#   bash scripts/build-android-ci.sh
# 环境变量（都有默认值）：ENCEPHALON_DIR / SHADOW_DIR / NDK_ROOT / NDK_VERSION
#                     TARGET / ABI / API_LEVEL
set -euo pipefail

# ---- 定位 ----------------------------------------------------------------
SHADOW_DIR="${SHADOW_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
WORKSPACE_ROOT="${WORKSPACE_ROOT:-$(dirname "$SHADOW_DIR")}"
ENCEPHALON_DIR="${ENCEPHALON_DIR:-$WORKSPACE_ROOT/encephalon}"
TARGET="${TARGET:-aarch64-linux-android}"
ABI="${ABI:-arm64-v8a}"
API_LEVEL="${API_LEVEL:-21}"

die() { echo "::error::$1"; exit 1; }

[ -d "$ENCEPHALON_DIR" ] || die "找不到 encephalon 仓：$ENCEPHALON_DIR（CI 上它在 workspace 根）"

# ---- 档位（从检出的那份 manifest 读，**不许抄**）----------------------------
CARGO_MANIFEST="$ENCEPHALON_DIR/Cargo.toml"
[ -f "$CARGO_MANIFEST" ] || die "找不到 $CARGO_MANIFEST"

FEATURES=""
if grep -qE '^mobile-memory[[:space:]]*=' "$CARGO_MANIFEST"; then
  FEATURES="mobile-memory"
elif grep -qE '^mobile[[:space:]]*=' "$CARGO_MANIFEST" && grep -qE '^hippocampus[[:space:]]*=' "$CARGO_MANIFEST"; then
  FEATURES="mobile,hippocampus"
fi
[ -n "$FEATURES" ] || die "这份 encephalon **没有**带海马体的移动档（mobile-memory / mobile+hippocampus 都找不到）⇒ ⇒ 编出来的 .so 没有记忆系统 ⇒ ⇒ 停下。"

# ⚠️ 「编进去了」≠「挂上去了」——旧档恒 FaceContent::EndbrainPlusNeuron
#    ⇒ ⇒ 记忆面 404 ⇒ ⇒ 而 APK 看着正常 ⇒ ⇒ 失败长得像成功。
MOB_RS="$ENCEPHALON_DIR/src/mobile/mod.rs"
if [ -f "$MOB_RS" ]; then
  if ! grep -q 'FaceContent::Full' "$MOB_RS"; then
    die "这份 encephalon 的 src/mobile/mod.rs **没有** FaceContent::Full ⇒ ⇒ 它**不挂** /hippocampus 面 ⇒ ⇒ 装上去记忆面永远是 404 ⇒ ⇒ **把 release.yml 里的 encephalon pin 钉到更新的 commit**（2026-11-05 那一版恒 EndbrainPlusNeuron）"
  fi
fi

echo "features : $FEATURES"
echo "encephalon: $ENCEPHALON_DIR"

# ---- NDK -----------------------------------------------------------------
# ⚠️ NDK 版本**从工程里读**（shadow-mobile/android/app/build.gradle.kts 钉死的那一版）
# ⇒ ⇒ 只有一个真源 ⇒ ⇒ 改了工程忘了改这里 ⇒ ⇒ 就会编出一份 ABI 不对的 .so。
GRADLE="$SHADOW_DIR/shadow-mobile/android/app/build.gradle.kts"
NDK_VERSION="${NDK_VERSION:-}"
if [ -z "$NDK_VERSION" ] && [ -f "$GRADLE" ]; then
  NDK_VERSION="$(sed -n 's/.*ndkVersion[[:space:]]*=[[:space:]]*"\([^"]*\)".*/\1/p' "$GRADLE" | head -n 1)"
fi
NDK_VERSION="${NDK_VERSION:-30.0.14904198}"

case "$(uname -s)" in
  Linux*)  HOST_TAG="linux-x86_64" ;;
  Darwin*) if [ "$(uname -m)" = "arm64" ]; then HOST_TAG="darwin-arm64"; else HOST_TAG="darwin-x86_64"; fi ;;
  *) die "这个脚本只认 Linux / macOS（当前：$(uname -s)）" ;;
esac

NDK=""
if [ -n "${NDK_ROOT:-}" ]; then NDK="$NDK_ROOT"; fi
if [ -z "$NDK" ] && [ -n "${ANDROID_NDK_HOME:-}" ]; then NDK="$ANDROID_NDK_HOME"; fi
if [ -z "$NDK" ]; then
  for sdk in "${ANDROID_HOME:-}" "${ANDROID_SDK_ROOT:-}"; do
    if [ -n "$sdk" ] && [ -d "$sdk/ndk/$NDK_VERSION" ]; then NDK="$sdk/ndk/$NDK_VERSION"; break; fi
  done
fi
NDKBIN="$NDK/toolchains/llvm/prebuilt/$HOST_TAG/bin"
[ -d "$NDKBIN" ] || die "NDK $NDK_VERSION 的工具链不在 $NDKBIN（host tag $HOST_TAG）⇒ ⇒ 装完 NDK 再跑这一步"

CLANG="$NDKBIN/aarch64-linux-android$API_LEVEL-clang"
CLANGXX="$NDKBIN/aarch64-linux-android$API_LEVEL-clang++"
AR="$NDKBIN/llvm-ar"
STRIP="$NDKBIN/llvm-strip"
[ -x "$CLANG" ]  || die "NDK 的 clang wrapper 不在：$CLANG"
[ -x "$AR" ]     || die "NDK 的 llvm-ar 不在：$AR"

# ⚠️ cc-rs 认的是**下划线**形式的目标后缀（`aarch64_linux_android`）。
export CARGO_TARGET_AARCH64_LINUX_ANDROID_LINKER="$CLANG"
export CC_aarch64_linux_android="$CLANG"
export CXX_aarch64_linux_android="$CLANGXX"
export AR_aarch64_linux_android="$AR"
export CARGO_TARGET_DIR="$ENCEPHALON_DIR/target-android"

# ---- 编 ------------------------------------------------------------------
echo "==> cargo build --features $FEATURES --target $TARGET --release"
cargo build \
  --manifest-path "$CARGO_MANIFEST" \
  --target "$TARGET" \
  --release \
  --no-default-features \
  --features "$FEATURES" \
  --lib

SRC="$CARGO_TARGET_DIR/$TARGET/release/libencephalon.so"
[ -f "$SRC" ] || die "cargo 说编成功了，但 $SRC 不在"

DEST_DIR="$SHADOW_DIR/shadow-mobile/android/app/src/main/jniLibs/$ABI"
mkdir -p "$DEST_DIR"
DEST="$DEST_DIR/libencephalon.so"
cp "$SRC" "$DEST"

# ---- strip（省 30 MB+；缺了只警告）---------------------------------------
if [ -x "$STRIP" ]; then
  "$STRIP" --strip-all "$DEST" || echo "::warning::llvm-strip 失败 ⇒ ⇒ 发的是未 strip 的那份"
else
  echo "::warning::找不到 llvm-strip ⇒ ⇒ 发的是未 strip 的那份"
fi

# ---- 出厂核验：这份 .so 真的有海马体、真的有 JNI 符号吗？------------------
# ⚠️ 两族「静默失败」：
#   ① **海马体没编进去** ⇒ ⇒ 记忆面 404 ⇒ ⇒ 而 APK 看着正常；
#   ② **JNI 符号少一个** ⇒ ⇒ Kotlin 把 UnsatisfiedLinkError catch 掉 ⇒ ⇒
#      端脑面**上锁静默失效** ⇒ ⇒ 同一台设备上别的 App 都能改「这台机器是谁」。
# ⇒ ⇒ 两族都在**这里**当场判死，不让错的二进制流进 APK。
for needle in hippocampus_server hippocampus-storage lance-core; do
  if ! grep -q "$needle" "$DEST"; then
    die "这份 .so 里**没有** $needle ⇒ ⇒ 海马体没编进去 ⇒ ⇒ 记忆面会 404 ⇒ ⇒ 停下（不许发）"
  fi
done

JNI_SRC="$ENCEPHALON_DIR/src/mobile/jni.rs"
if [ -f "$JNI_SRC" ]; then
  missing=0
  for sym in $(grep -oE 'fn Java_com_ibloc_shadow_EncephalonRuntime_[A-Za-z0-9_]+' "$JNI_SRC" | sed 's/^fn //' | sort -u); do
    if ! grep -q "$sym" "$DEST"; then
      echo "::error::这份 .so 缺少 JNI 符号：$sym"
      missing=1
    fi
  done
  [ "$missing" -eq 0 ] || die "出厂核验失败（JNI 符号不全）⇒ ⇒ 装上去会静默失效"
fi

echo "OK: $DEST ($(du -h "$DEST" | cut -f1)) — features=$FEATURES"
