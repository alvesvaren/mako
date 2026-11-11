#!/usr/bin/env bash
# Builds libass.so for 32- and 64-bit ARM into modules/mako-libass, from the sources of the ass-kt release that
# the expo-video patch depends on. That release compiles libass, fribidi, fontconfig, expat and unibreak without
# optimisation, which makes heavy typesetting several times slower. See docs/PERFORMANCE_HISTORY.md, change 13.
#
# Needs git, autoconf, automake, libtool, autopoint, gperf, make, and the Android NDK and CMake from the SDK.
# Usage: scripts/build-libass.sh [work directory]. A work directory that holds the sources already is reused.
set -euo pipefail

VERSION=v0.5.1
ABIS=(armeabi-v7a arm64-v8a)
SDK=${ANDROID_HOME:?Set ANDROID_HOME to the Android SDK}
NDK=${ANDROID_NDK_HOME:-$(ls -d "$SDK"/ndk/* | sort -V | tail -1)}
CMAKE=$(ls -d "$SDK"/cmake/*/bin/cmake | sort -V | tail -1)
OUT=$(cd "$(dirname "$0")/.." && pwd)/modules/mako-libass/android/src/main/jniLibs
WORK=${1:-$(mktemp -d)}
CPP=$WORK/src/lib_ass/src/main/cpp
DEPS=$CPP/libass-cmake

[ -d "$WORK/src" ] || git clone --branch "$VERSION" --depth 1 --recurse-submodules --shallow-submodules \
  https://github.com/peerless2012/libass-android "$WORK/src"

# The fault: the autotools projects get CFLAGS without the build type's flags, so without -O.
sed -i 's/"CFLAGS=${CMAKE_C_FLAGS} -fPIC/"CFLAGS=${CMAKE_C_FLAGS} -O2 -DNDEBUG -fPIC/' "$DEPS/CMakeLists.txt"
sed -i 's/"CXXFLAGS=${CMAKE_CXX_FLAGS} -fPIC/"CXXFLAGS=${CMAKE_CXX_FLAGS} -O2 -DNDEBUG -fPIC/' "$DEPS/CMakeLists.txt"
grep -q -- '-O2 -DNDEBUG -fPIC' "$DEPS/CMakeLists.txt"

# Without this, pkg-config also finds the build machine's libraries, and fontconfig's tests link json-c from there.
sed -i -E 's|(PKG_CONFIG_PATH=\$\{CMAKE_BINARY_DIR\}/lib/pkgconfig)\)|\1 PKG_CONFIG_LIBDIR=)|' "$DEPS/CMakeLists.txt"
grep -q 'PKG_CONFIG_LIBDIR=' "$DEPS/CMakeLists.txt"

# fribidi's man pages need c2man. Build and install without its doc directory.
sed -i -E 's/BUILD_COMMAND make\r?$/BUILD_COMMAND make "SUBDIRS=gen.tab lib"/' "$DEPS/cmake/fribidi.cmake"
sed -i -E 's/INSTALL_COMMAND make install\r?$/INSTALL_COMMAND make install SUBDIRS=lib/' "$DEPS/cmake/fribidi.cmake"
grep -q 'SUBDIRS=lib' "$DEPS/cmake/fribidi.cmake"

for project in unibreak fribidi fontconfig ass; do
  (cd "$DEPS/src/$project" && NOCONFIGURE=1 ./autogen.sh)
done
(cd "$DEPS/src/expat/expat" && ./buildconf.sh)

for abi in "${ABIS[@]}"; do
  "$CMAKE" -S "$CPP" -B "$WORK/$abi" -G 'Unix Makefiles' \
    -DCMAKE_TOOLCHAIN_FILE="$NDK/build/cmake/android.toolchain.cmake" \
    -DANDROID_ABI="$abi" -DANDROID_PLATFORM=android-23 -DANDROID_STL=c++_shared -DCMAKE_BUILD_TYPE=Release
  # FreeType's pkg-config file requires zlib, which the NDK has but does not describe.
  mkdir -p "$WORK/$abi/lib/pkgconfig"
  printf 'Name: zlib\nDescription: zlib from the Android NDK\nVersion: 1.2.13\nLibs: -lz\n' > "$WORK/$abi/lib/pkgconfig/zlib.pc"
  "$CMAKE" --build "$WORK/$abi" -j "$(nproc)"
  mkdir -p "$OUT/$abi"
  "$NDK/toolchains/llvm/prebuilt/linux-x86_64/bin/llvm-strip" -o "$OUT/$abi/libass.so" "$WORK/$abi/libass.so"
done

ls -l "$OUT"/*/libass.so
