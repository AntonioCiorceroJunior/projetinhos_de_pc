#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
NODE_BIN="$(command -v node)"
APP_DIR="${1:-$PROJECT_DIR/dist/Bingo Pro.app}"
CONTENTS_DIR="$APP_DIR/Contents"
MACOS_DIR="$CONTENTS_DIR/MacOS"
RESOURCES_DIR="$CONTENTS_DIR/Resources"
ICON_SRC="$PROJECT_DIR/launcher/bingo.icns"
SWIFT_SRC="$PROJECT_DIR/launcher/BingoProApp.swift"
BIN_OUT="$MACOS_DIR/BingoPro"

echo "Building standalone native macOS application bundle at: $APP_DIR"

mkdir -p "$MACOS_DIR" "$RESOURCES_DIR"

if [[ -f "$ICON_SRC" ]]; then
  cp "$ICON_SRC" "$RESOURCES_DIR/bingo.icns"
else
  echo "Warning: Icon not found at $ICON_SRC; continuing without custom icon." >&2
fi

cat > "$CONTENTS_DIR/Info.plist" << 'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>pt_BR</string>
  <key>CFBundleDisplayName</key>
  <string>Bingo Pro</string>
  <key>CFBundleExecutable</key>
  <string>BingoPro</string>
  <key>CFBundleIconFile</key>
  <string>bingo.icns</string>
  <key>CFBundleIdentifier</key>
  <string>com.bingo.pro</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>Bingo Pro</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>2.0.0</string>
  <key>CFBundleVersion</key>
  <string>2.0.0</string>
  <key>LSMinimumSystemVersion</key>
  <string>12.0</string>
  <key>NSHighResolutionCapable</key>
  <true/>
  <key>NSCameraUsageDescription</key>
  <string>O Bingo Pro usa a câmera offline para ler e validar cartelas físicas de bingo.</string>
  <key>NSMicrophoneUsageDescription</key>
  <string>O Bingo Pro usa o microfone para reconhecer comandos de voz 100% offline em português.</string>
  <key>NSSpeechRecognitionUsageDescription</key>
  <string>O Bingo Pro usa o reconhecimento de fala offline para comandos do apresentador.</string>
  <key>NSAppTransportSecurity</key>
  <dict>
    <key>NSAllowsLocalNetworking</key>
    <true/>
  </dict>
</dict>
</plist>
EOF

/usr/bin/plutil -insert BingoProjectDirectory -string "$PROJECT_DIR" "$CONTENTS_DIR/Info.plist"
/usr/bin/plutil -insert BingoNodePath -string "$NODE_BIN" "$CONTENTS_DIR/Info.plist"

echo "Compiling native Swift macOS app (Dock + Menu Bar Tray + AVFoundation Offline Mic + WKWebView)..."
swiftc -O -framework Cocoa -framework WebKit -framework AVFoundation "$SWIFT_SRC" -o "$BIN_OUT"
chmod +x "$BIN_OUT"

# Ad-hoc code sign so macOS Privacy & Security (Microphone / Camera) cleanly tracks Bingo Pro.app
codesign --force --deep --sign - "$APP_DIR"

touch "$APP_DIR"

echo "Done! Created standalone native macOS app: $APP_DIR"
