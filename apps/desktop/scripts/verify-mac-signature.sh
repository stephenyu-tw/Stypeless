#!/usr/bin/env bash
set -euo pipefail

TARGET="${1:-}"
if [[ -z "$TARGET" ]]; then
  echo "usage: verify-mac-signature.sh /path/to/Stypeless.app|file.dmg|file.zip" >&2
  exit 2
fi

WORKDIR=""
cleanup() {
  if [[ -n "$WORKDIR" && -d "$WORKDIR" ]]; then
    if [[ -n "${MOUNT_POINT:-}" && -d "${MOUNT_POINT}" ]]; then
      hdiutil detach "$MOUNT_POINT" -quiet || true
    fi
    rm -rf "$WORKDIR"
  fi
}
trap cleanup EXIT

resolve_app() {
  local input="$1"
  if [[ -d "$input" && "$input" == *.app ]]; then
    APP_PATH="$input"
    return
  fi
  WORKDIR="$(mktemp -d)"
  if [[ "$input" == *.dmg ]]; then
    MOUNT_POINT="$WORKDIR/mnt"
    mkdir -p "$MOUNT_POINT"
    hdiutil attach "$input" -nobrowse -readonly -mountpoint "$MOUNT_POINT" >/dev/null
    APP_PATH="$(find "$MOUNT_POINT" -maxdepth 2 -name 'Stypeless.app' -print -quit)"
  elif [[ "$input" == *.zip ]]; then
    unzip -q "$input" -d "$WORKDIR/unzipped"
    APP_PATH="$(find "$WORKDIR/unzipped" -maxdepth 3 -name 'Stypeless.app' -print -quit)"
  else
    echo "unsupported artifact: $input" >&2
    exit 1
  fi
  if [[ -z "${APP_PATH:-}" || ! -d "$APP_PATH" ]]; then
    echo "Stypeless.app not found inside $input" >&2
    exit 1
  fi
}

resolve_app "$TARGET"

echo "== codesign --verify --deep --strict =="
codesign --verify --deep --strict --verbose=2 "$APP_PATH"

echo "== codesign -dv --verbose=4 =="
DETAILS="$(codesign -dv --verbose=4 "$APP_PATH" 2>&1 || true)"
echo "$DETAILS"

if [[ ! -f "$APP_PATH/Contents/_CodeSignature/CodeResources" ]]; then
  echo "Contents/_CodeSignature/CodeResources is missing" >&2
  exit 1
fi
if grep -q "Sealed Resources=none" <<<"$DETAILS"; then
  echo "sealed resources are missing" >&2
  exit 1
fi
if grep -q "Info.plist=not bound" <<<"$DETAILS"; then
  echo "Info.plist is not bound" >&2
  exit 1
fi
if grep -q "linker-signed" <<<"$DETAILS"; then
  echo "bundle still has a linker-signed Electron signature" >&2
  exit 1
fi
if grep -q "Identifier=Electron$" <<<"$DETAILS"; then
  echo "bundle identifier is still Electron" >&2
  exit 1
fi
if ! grep -q "Identifier=app.stypeless.desktop" <<<"$DETAILS"; then
  echo "expected Identifier=app.stypeless.desktop" >&2
  exit 1
fi

if grep -q "Signature=adhoc" <<<"$DETAILS" && grep -q "TeamIdentifier=not set" <<<"$DETAILS"; then
  echo "== ad-hoc Hardened Runtime / Library Validation =="
  if grep -Eq 'flags=.*runtime' <<<"$DETAILS"; then
    ENTITLEMENTS="$(codesign -d --entitlements :- "$APP_PATH" 2>/dev/null || true)"
    if ! grep -q "com.apple.security.cs.disable-library-validation" <<<"$ENTITLEMENTS"; then
      echo "ad-hoc signature has flags=runtime without com.apple.security.cs.disable-library-validation" >&2
      echo "macOS Library Validation will reject Electron Framework.framework because Team IDs do not match" >&2
      exit 1
    fi
  fi
fi

BUNDLE_ID="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$APP_PATH/Contents/Info.plist")"
if [[ "$BUNDLE_ID" != "app.stypeless.desktop" ]]; then
  echo "CFBundleIdentifier is $BUNDLE_ID" >&2
  exit 1
fi

echo "== nested Mach-O signatures =="
while IFS= read -r -d '' macho; do
  if file "$macho" | grep -q "Mach-O"; then
    codesign --verify --strict "$macho"
  fi
done < <(find "$APP_PATH/Contents" -type f -print0)

if [[ "$(uname -s)" == "Darwin" ]]; then
  echo "== ELECTRON_RUN_AS_NODE dyld smoke =="
  APP_BIN="$APP_PATH/Contents/MacOS/Stypeless"
  if [[ ! -x "$APP_BIN" ]]; then
    echo "missing executable $APP_BIN" >&2
    exit 1
  fi
  if ! SMOKE_OUT="$(ELECTRON_RUN_AS_NODE=1 "$APP_BIN" -e "console.log('ok')" 2>&1)"; then
    echo "$SMOKE_OUT" >&2
    echo "dynamic linker smoke check failed; Electron Framework.framework did not load" >&2
    exit 1
  fi
  if ! grep -q "ok" <<<"$SMOKE_OUT"; then
    echo "$SMOKE_OUT" >&2
    echo "dynamic linker smoke check did not print ok" >&2
    exit 1
  fi
  echo "$SMOKE_OUT"
fi

if [[ "${REQUIRE_GATEKEEPER:-}" == "1" ]]; then
  echo "== spctl --assess --type execute =="
  spctl --assess --type execute -vv "$APP_PATH"
  echo "== stapler validate =="
  xcrun stapler validate "$APP_PATH"
  if [[ "$TARGET" == *.dmg ]]; then
    echo "== stapler validate DMG =="
    xcrun stapler validate "$TARGET"
    DMG_DETAILS="$(codesign -dv --verbose=2 "$TARGET" 2>&1 || true)"
    if grep -q "Authority=Developer ID" <<<"$DMG_DETAILS"; then
      spctl --assess --type open --context context:primary-signature -vv "$TARGET"
    else
      echo "DMG is not Developer ID signed" >&2
      exit 1
    fi
  fi
fi

echo "macOS signature verification passed for $TARGET"
