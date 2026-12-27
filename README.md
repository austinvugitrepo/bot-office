# Bot Office

A live 3D virtual office where you can watch your AI bots working at their desks, explore the surrounding 3D city, and walk around as Austin. Built with vendored Three.js (`vendor/three/`, zero bundler or backend required) and packaged for Android via Capacitor 6.

## Highlights (v1.9)

- **Live Bot Status Feed:** Polls a public GitHub Gist (`api.github.com` with `ETag` / `304 Not Modified` caching and raw fallback) every 5 seconds, backed by a background watcher daemon (`scripts/watch-status.mjs`) and CLI heartbeat helper (`scripts/set-status.mjs`).
- **2×5 Cubicle Office & Surrounding 3D City:** Ten straight, axis-aligned desks and cubicles plus a dedicated south-east creative art cubicle for **Artist** (11 bots total, with drawing tablet, paint palette, and brush cup) inside an enclosed office building surrounded by city blocks, streets, crosswalks, lane-centered moving traffic, parks, trees, and streetlights.
- **Real-Time Local Day/Night Cycle:** Follows your local clock (`new Date()`) across dawn, midday, sunset, and starry night, with a visible Sun, Moon, stars, glowing streetlights, warmly lit city windows, and a warmly lit office interior at night. Pass `?hour=<0..24>` in the URL to preview any time of day.
- **Walk Mode:** Toggle between **Overhead** and **Walk** mode to step into the world as Austin outside the open front doors, stroll through the city sidewalks and streets, and walk right inside the Bot Office (the roof and ceiling automatically hide indoors). Supports desktop **WASD / arrow keys + mouse-drag look** and mobile **virtual joystick + touch-drag look**.
- **Clean Roster HUD:** Displays each bot's avatar, role, live status dot (green = working, amber = idle, gray = away), current task, and last-updated time. Working bots show floating task bubbles; idle bots show clean name labels only.

## Run Locally

From the repository root:

```bash
python3 -m http.server 8080
```

Open `http://localhost:8080` in your browser (`file://` will not load ES modules reliably).

- **Overhead controls:** Drag to orbit, scroll or pinch to zoom freely (from desk close-up out to the city skyline), right-drag or two-finger drag to pan, and click **Recenter** to re-frame the office.
- **Walk controls:** Click **Walk** in the top panel, move with **WASD / arrow keys** (or the on-screen joystick on touchscreens), drag to look around, and click **Overhead** to return to the overview camera.

## Live Status Feed & Watcher

By default, the app polls the public live status Gist configured in `js/settings.js`. Click the gear icon in the HUD to set a custom HTTPS `status.json` URL (stored in `localStorage` under `botOffice.statusUrl`) or leave it blank to use the bundled `./status.json`.

To manually set a bot's live heartbeat from the command line:

```bash
node scripts/set-status.mjs <botId> <working|idle|away> "<task>" [minutes]
```

## Android APK (Capacitor 6)

The Android project lives under `android/` (application ID `com.austinvu.botoffice`, currently `v1.9` / `versionCode 10`). Build the web bundle with:

```bash
bash scripts/build-web.sh
```

Then sync and assemble with Capacitor and Gradle (`npx cap sync android && cd android && ./gradlew assembleDebug`).

## Repository Layout

- `index.html` — entry point and import map for vendored Three.js
- `css/style.css` — desktop/mobile HUD, Walk mode joystick, and responsive styles
- `js/main.js` — renderer, animation loop, camera modes, and status polling
- `js/office.js` — 3D office interior, 2×5 cubicles, exterior city, traffic, and Sun/Moon day/night cycle
- `js/walk.js` — Austin player avatar, third-person follow camera, collisions, and keyboard/joystick controls
- `js/characters.js` — bot rigs, avatars, animations, working bubbles, and monitor glow
- `js/camera.js` — overhead orbit camera and automatic desk framing
- `js/hud.js` — roster panel, Walk/Overhead toggle, Recenter, and Status URL settings
- `js/life.js` — ambient office life and roaming paths
- `js/status.js` & `js/settings.js` — live Gist polling (`ETag`/304), fallback chain, and persisted settings
- `scripts/watch-status.mjs` & `scripts/set-status.mjs` — live status watcher daemon and heartbeat CLI
- `vendor/three/` — vendored `three@0.170.0` (`three.module.js` and `OrbitControls.js`)
- `android/` — Capacitor 6 Android project
