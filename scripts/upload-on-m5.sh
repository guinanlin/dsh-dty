#!/bin/bash
# Runs on the InstaBox machine m5, next to the catalog it already built.
set -euo pipefail
export PATH="/data/home/.local/bin:${PATH}"
if ! command -v node >/dev/null 2>&1; then
  echo "node is missing on m5" >&2
  exit 1
fi
mkdir -p /tmp/cosup
if [[ ! -d /tmp/cosup/node_modules/cos-nodejs-sdk-v5 ]]; then
  npm init -y --prefix /tmp/cosup >/dev/null
  npm install --prefix /tmp/cosup --registry https://registry.npmmirror.com cos-nodejs-sdk-v5
fi
node /data/home/dsh-dty/scripts/upload-catalog-cos.mjs /data/home/dsh-dty/dist/pages/v1
