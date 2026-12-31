#!/bin/sh
# Prints where Effect's own example apps are, of the version we have installed.
# The first time it downloads them, 3 MB, for all checkouts together.
set -eu
root=$(git rev-parse --show-toplevel)
version=$(node -p "require('$root/node_modules/effect/package.json').version")
folder="${XDG_CACHE_HOME:-$HOME/.cache}/effect-ui-examples/$version"

if [ ! -d "$folder" ]; then
  mkdir -p "$(dirname "$folder")"
  download=$(mktemp -d "$folder.XXXXXX")
  trap 'rm -rf "$download"' EXIT
  git clone --quiet --depth 1 --filter=blob:none --sparse \
    --branch "effect@$version" -c advice.detachedHead=false \
    https://github.com/Effect-TS/effect "$download"
  git -C "$download" sparse-checkout set --no-cone /examples/ui/ /LICENSE
  mv "$download" "$folder"
fi
echo "$folder/examples/ui"
