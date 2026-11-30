#!/usr/bin/env bash
set -euo pipefail
umask 077
if [[ $# != 3 || $3 != /* || ! -d $3/esbuild ]]; then
  printf '%s\n' 'Usage: bash pack-runtime.sh FULL_COMMIT /absolute/new-directory /absolute/node_modules' >&2
  exit 2
fi
commit=$1
dest=$2
dependencies=$3
template=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
repo=$(git -C "$template" rev-parse --show-toplevel)
[[ $(node -p 'require(process.argv[1]).version' "$dependencies/esbuild") == 0.28.2 ]]
bash "$template/pack.sh" "$commit" "$dest"
work=$(mktemp -d "$dest/.build.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
tar -xzf "$dest/jarvis-source.tar.gz" -C "$work"
ln -s -- "$dependencies" "$work/jarvis/node_modules"
product=$work/jarvis/deploy/shadverse/product
JARVIS_SOURCE_COMMIT="$commit" node "$product/build.mjs"
mkdir "$work/product"
cp -r -- "$product/dist" "$work/product/"
find "$product" -maxdepth 1 -type f \( -name '*.mjs' -o -name '*.py' \) \
  ! -name build.mjs -exec cp -- {} "$work/product/" \;
chmod -R u=rwX,go=rX "$work/product"
timestamp=$(git -C "$repo" show -s --format=%ct "$commit")
tar --sort=name --format=ustar --mtime="@$timestamp" --owner=0 --group=0 --numeric-owner \
  -C "$work" -cf - product | gzip -n > "$dest/jarvis-runtime.tar.gz"
(
  cd "$dest"
  sha256sum jarvis-source.tar.gz jarvis-runtime.tar.gz > SHA256SUMS
)
