#!/bin/sh
# Copy the static site into a fresh app-web/ folder for Capacitor.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
cd "$ROOT"

rm -rf app-web
mkdir app-web
cp index.html status.json app-web/
cp -R css js vendor assets app-web/
