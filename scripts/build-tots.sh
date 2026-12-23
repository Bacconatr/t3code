#!/usr/bin/env bash
# Builds the Linux x64 server archive of this fork, for private use on the
# owner's own server (never published: see TRADEMARK.md).
# Usage: build-tots.sh <commit> <version> <output dir>, on Linux x64.
set -euo pipefail
trap 'echo "build-tots: failed at line $LINENO" >&2' ERR
commit=$1 version=$2 out=$3
work=${TOTS_BUILD_DIR:-$HOME/tots-build}
node_version=26.14.0
export CI=1 DEBIAN_FRONTEND=noninteractive
mkdir -p "$work" "$out"
for tool in git curl patchelf cc make python3 xz; do
  command -v "$tool" >/dev/null || { echo "missing: $tool" >&2; exit 1; }
done
if [ ! -x "$work/node-$node_version/bin/node" ]; then
  name=node-v$node_version-linux-x64
  cd "$work"
  curl -fsSLO "https://nodejs.org/dist/v$node_version/$name.tar.xz"
  curl -fsSL "https://nodejs.org/dist/v$node_version/SHASUMS256.txt" | grep " $name.tar.xz\$" | sha256sum -c -
  mkdir -p "node-$node_version" && tar -xJf "$name.tar.xz" --strip-components=1 -C "node-$node_version"
  rm "$name.tar.xz"
fi
export PATH="$work/node-$node_version/bin:$HOME/.cargo/bin:$PATH"
[ -d "$work/src/.git" ] || git clone -q --filter=blob:none https://github.com/Bacconatr/t3code.git "$work/src"
cd "$work/src"
git fetch -q origin "$commit" && git checkout -q --detach "$commit" && git clean -qfd
pnpm=$(node -p "require('./package.json').packageManager")
npm install -g --silent "$pnpm"
pnpm install --frozen-lockfile --reporter=append-only
export PATH="$PWD/node_modules/.bin:$PATH"
(cd apps/web && vp build)
node apps/server/scripts/cli.ts build
cargo build --locked --release --manifest-path native/resource-monitor/Cargo.toml
mkdir -p "$work/monitor/linux-x64"
cp native/resource-monitor/target/release/t3-resource-monitor "$work/monitor/linux-x64/"
node apps/server/scripts/cli.ts build-exe
node scripts/build-cli-archive.ts --platform linux --arch x64 --version "$version" \
  --resource-monitor-dir "$work/monitor" --output-dir "$out"
node scripts/smoke-cli-archive.ts --archive "$out"/t3-"$version"-linux-x64.tar.gz --expect-version "$(node -p "require('./apps/server/package.json').version")"
cd "$out" && sha256sum t3-"$version"-linux-x64.tar.gz
