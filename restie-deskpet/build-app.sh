#!/bin/zsh
set -euo pipefail

ROOT="${0:A:h}"
cd "$ROOT"

APP="$ROOT/outputs/Mycoto.app"
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
SWIFTC="/Applications/Xcode.app/Contents/Developer/Toolchains/XcodeDefault.xctoolchain/usr/bin/swiftc"
SDK="/Applications/Xcode.app/Contents/Developer/Platforms/MacOSX.platform/Developer/SDKs/MacOSX26.sdk"
MODULE_CACHE="$ROOT/work/module-cache"
mkdir -p "$MODULE_CACHE"

SWIFT_FILES=("$ROOT/Sources/LumiPet/"*.swift)
SWIFT_FILES+=("$ROOT/Sources/LumiPet/Room/"*.swift)

CLANG_MODULE_CACHE_PATH="$MODULE_CACHE" "$SWIFTC" -O -sdk "$SDK" -target arm64-apple-macosx12.0 \
  -framework AppKit -framework IOKit -framework EventKit -framework Carbon -framework CoreLocation -framework UserNotifications \
  "${SWIFT_FILES[@]}" \
  -o "$APP/Contents/MacOS/Mycoto"

cp "$ROOT/Info.plist" "$APP/Contents/Info.plist"
cp "$ROOT/Sources/LumiPet/Resources/sprite-sheet.png" "$APP/Contents/Resources/sprite-sheet.png"
mkdir -p "$APP/Contents/Resources/frames" "$APP/Contents/Resources/reactions" "$APP/Contents/Resources/room"
cp "$ROOT/Sources/LumiPet/Resources/frames/"*.png "$APP/Contents/Resources/frames/"
cp "$ROOT/Sources/LumiPet/Resources/reactions/"*.png "$APP/Contents/Resources/reactions/"
cp -R "$ROOT/Sources/LumiPet/Resources/room/." "$APP/Contents/Resources/room/"
cp "$ROOT/Sources/LumiPet/Resources/AppIcon.icns" "$APP/Contents/Resources/AppIcon.icns" 2>/dev/null || true

codesign --force --deep --sign - "$APP"
echo "$APP"
