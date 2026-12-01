#!/usr/bin/env bash
# Тегли шрифтовете (OFL) от npm в посочената папка: Open Sans, Noto Serif, Noto Serif Display, Noto Sans Math.
set -euo pipefail
out="${1:-fonts}"
mkdir -p "$out"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
for p in open-sans noto-serif noto-serif-display noto-sans-math; do
  (cd "$tmp" && npm pack "@expo-google-fonts/$p@0.4.2" --silent >/dev/null && tar -xzf expo-google-fonts-$p-0.4.2.tgz && mv package "$p")
done
for f in OpenSans_400Regular OpenSans_600SemiBold OpenSans_700Bold NotoSerif_400Regular NotoSerif_700Bold \
         NotoSerif_400Regular_Italic NotoSerifDisplay_400Regular NotoSansMath_400Regular; do
  find "$tmp" -name "$f.ttf" -exec cp {} "$out/" \;
done
ls "$out"
