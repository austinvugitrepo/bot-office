#!/bin/sh
# Build the static Bot Office site into public/ for hosted serving.
# Also writes the bundled app-web/ folder used by local previews.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
cd "$ROOT"

if [ ! -d node_modules/three ] || [ ! -d node_modules/esbuild ]; then
  echo "Installing web dependencies..."
  npm install
fi

# Hosted output: the runnable v1.9 site, including vendored Three.js.
rm -rf public
mkdir -p public assets/models
if [ -f assets/models/grok-chan.glb ]; then
  printf '%s\n' '{"grok":true}' > assets/models/manifest.json
else
  printf '%s\n' '{"grok":false}' > assets/models/manifest.json
fi
cp index.html status.json public/
cp -R css js assets vendor public/
mkdir -p public/assets/models
cp -R assets/models/. public/assets/models/

# Local bundled preview.
rm -rf app-web
mkdir -p app-web/js app-web/css app-web/assets

npx esbuild js/main.js \
  --bundle \
  --format=esm \
  --platform=browser \
  --target=es2020 \
  --legal-comments=none \
  --outfile=app-web/js/app.js

# Source index uses an import map + js/main.js. The bundled page loads app.js.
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
mkdir -p app-web/assets/models
cp -R assets/models/. app-web/assets/models/
echo "Built public/ and app-web/"
