#!/bin/bash
set -euo pipefail

BASE64BUNDLE="return '$(base64 < dist/index.js | tr -d '\r\n')'"
VERSION="$(grep version package.json | sed -e 's/..version....//g' -e 's/...$//g')"
COMMITHASH="$(git rev-parse --short HEAD 2>/dev/null || echo "unknown")"
printf "%s\n" "$BASE64BUNDLE" > bundle.b64
sed -e "s/WISPCRAFTVERSION/$VERSION/g" -e "s/WISPCRAFTCOMMITHASH/$COMMITHASH/g" -e "/WISPCRAFTSRCBUNDLE/r bundle.b64" -e "/WISPCRAFTSRCBUNDLE/d" "index.html" > dist/injector.html
rm bundle.b64
echo "Injector Build Complete!"
