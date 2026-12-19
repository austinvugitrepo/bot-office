#!/bin/sh
# Bundle the static Three.js site into a fresh app-web/ folder.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
cd "$ROOT"

if [ ! -d node_modules/three ] || [ ! -d node_modules/esbuild ]; then
  echo "Installing web dependencies..."
  npm install
fi

rm -rf app-web
mkdir -p app-web/js app-web/css app-web/assets

npx esbuild js/main.js \
  --bundle \
  --format=esm \
  --platform=browser \
  --target=es2020 \
  --legal-comments=none \
  --outfile=app-web/js/app.js

# Source index uses an import map + js/main.js. The shipped page loads the bundle.
awk '
  /<script type="importmap">/ { skip=1 }
  skip { if (/<\/script>/) skip=0; next }
  /<script type="module" src="js\/main.js"><\/script>/ {
    print "  <script type=\"module\" src=\"js/app.js\"></script>"
    next
  }
  { print }
' index.html > app-web/index.html

cp status.json app-web/
cp css/style.css app-web/css/
cp -R assets/. app-web/assets/
echo "Built app-web/ (bundled Three.js)"
