You are building "Bot Office" in the current directory (/workspace/bot-office): a static web page where Austin watches his AI bots working in a 3D office. Do all the coding yourself and create every file.

Tech:
- Three.js, vendored locally: run `npm init -y && npm install three@0.170.0` then copy node_modules/three/build/three.module.js and node_modules/three/examples/jsm/controls/OrbitControls.js (and anything it imports, e.g. three.core.js if present) into vendor/three/. Use an import map in index.html mapping "three" and "three/addons/" to those local files. No bundler, no backend: must run from any static file server.
- Modular ES modules in js/: main.js (bootstrap, renderer, camera, OrbitControls with touch support, resize, animation loop, polling), office.js (building/floor scene), characters.js (bot character factory + animation + bubbles), hud.js (2D overlay panel), status.js (fetch + diff status.json). Keep code clean and commented; another developer (Coder) will polish layout, rigs and animations later.

Scene (office.js):
- Cutaway open-plan office floor viewed at an isometric-ish angle: floor, two partial walls with large windows (bright sky outside / emissive window panes), a grid of 10 desks (2 rows x 5), each with monitor, keyboard, office chair; potted plants, a rug, a couple of ceiling lamps, a bookshelf or water cooler. Warm lighting: hemisphere + warm directional with soft shadows + a couple of warm point lights. Pleasant palette (wood desks, warm beige floor, muted teal/green accents). Export a function that returns desk slots {position, rotation, monitorScreenMesh}.

Characters (characters.js):
- Stylized low-poly character per bot: body (rounded box/capsule torso), arms, legs, seated in the chair at its desk facing its monitor, but the head should be turned/visible to the camera enough that the face is seen. Head: a sphere or rounded box with the bot's avatar image (assets/avatars/<id>.png) textured on a front face plane/disc so the avatar is clearly visible as the face. Also add a billboard name tag (canvas texture sprite) above the head with the bot's name.
- If an avatar image fails to load, use a generated canvas texture (colored circle with initials, color hashed from id) and retry loading the real image every 15s so it swaps in automatically when the file appears.
- Animations: idle = subtle breathing bob; working = arms typing (fast small oscillation), monitor screen glows (emissive brighter, slight color flicker, scrolling code lines texture is a bonus), and a floating speech bubble sprite above the head showing the task text (word-wrapped, max ~60 chars, readable). away = character hidden or chair empty with a small "away" tag, monitor off.
- Bots are assigned to desks in order of status.json; empty desks remain empty.

Data: status.json at project root, an array of flat entries:
[{"id","name","role","avatar","state":"working"|"idle"|"away","task","updatedAt"}]
Seed with:
- id "grok", name "Grok", role "Personal Assistant", avatar "assets/avatars/grok.png", state "working", task "Building the Bot Office with Grok Build"
- id "coder", name "Coder", role "Head Coder", avatar "assets/avatars/coder.png", state "idle", task "Waiting to polish the office layout"
updatedAt as ISO timestamps.
status.js polls status.json every 5s with cache-busting (?t=Date.now(), cache: "no-store"), and main.js adds/removes/updates characters live (adding a new entry makes a new character appear at the next free desk).
Add a README.md section explaining how to add more bots later (Job Hunter, Deals Finder, Google Guy, Tutor, Writer, Doomscroller, System Admin): drop avatar into assets/avatars/<id>.png and run the helper.

HUD (hud.js + css/style.css): a small translucent overlay panel (top-left on desktop, collapsible bottom sheet on narrow/mobile screens) listing each bot: small round avatar, name, role, colored state dot (green working, amber idle, gray away), task text, and relative "updated 2m ago". Title "Bot Office". Readable on a phone (min 14px text), with a toggle button. Tapping a bot in the HUD should smoothly focus the camera on that bot.

CLI helper bin/office-status (POSIX sh + jq, chmod +x):
  bin/office-status <id> <state> "<task>" [--name NAME] [--role ROLE]
Validates state is working|idle|away. Updates that bot's entry (or adds it if missing, with avatar assets/avatars/<id>.png, name defaulting to id) and sets updatedAt to current UTC ISO time. Writes atomically: jq to a temp file in the same directory (mktemp), then mv over status.json. Use flock on a lock file if flock is available, to avoid races. Locate status.json relative to the script's own directory.

Also add a .gitignore (node_modules). Make sure the page has no console errors. Use renderer.setPixelRatio(Math.min(devicePixelRatio, 2)), antialias, sRGB output, ACES tone mapping. Camera must start framed so all occupied desks and characters are visible on both a desktop (1280x800) and a phone portrait (390x844) viewport (adjust distance by aspect ratio). Limit OrbitControls polar angle so the camera never goes below the floor, and enable damping.

When finished, print a short summary of files created.