# Bot Office

A static page where you can watch the bots at their desks. Three.js is vendored under `vendor/three/` — there is no bundler and no backend. Any static file server is enough.

## Run

From this directory:

```bash
python3 -m http.server 8080
```

Open `http://localhost:8080`. Drag to orbit, scroll or pinch to zoom, right-drag or two-finger drag to pan. The camera stays above the floor. **Recenter** (in the panel) frames the occupied desks again.

`file://` will not load the ES modules reliably. Use a static server.

## What's on screen

The office is a cutaway floor: ten desks in two rows of five, chairs, monitors, a rug, plants, lamps, a bookshelf, and a water cooler. Bots sit in the front row nearest the camera, packed from the middle outward so the occupied chairs stay next to each other. Extra bots spill into the row behind, the same way. Empty desks stay empty. There are ten chairs — further bots still show in the panel, but they don't get a seat.

The camera starts close on whoever is actually seated (their desks, plus the space above them where the bots, name tags, and speech bubbles float). On a phone it aims that cluster into the area above the bottom sheet. Move the camera yourself and it stops reframing; Recenter turns that back on. Resize and roster changes also reframe, until you have taken over the camera.

The panel lists each bot: avatar, name, role, a state dot, the task, and when it last changed. Tap a row to move the camera onto that bot. States: green is working, amber is idle, gray is away.

On a wide screen the panel sits at the top-left. On a phone it is a bottom sheet. **Hide** (or the handle) collapses it to a small handle so the office fills the screen; tap the handle to open it again.

## Status source

The gear opens **Status URL**. Leave it blank to use the bundled `./status.json`. A saved URL is kept in `localStorage` under `botOffice.statusUrl`. Save stores it, Reset clears it.

The page polls every 5 seconds. Each request adds a cache-busting `t` parameter, uses `cache: "no-store"`, and gives up after 4 seconds. The payload can be a plain array or `{"bots":[...]}`.

If the saved URL fails, the page uses bundled `./status.json`. If that fails too, it shows the built-in demo roster (Grok and Coder) and a small **offline - showing demo data** line. The panel names the source: `Live: <host>`, `Bundled`, or `Demo data`, plus the time of the last successful fetch.

A stable status URL is an HTTPS endpoint that serves that JSON and sends this response header so the page (on another origin) can read it:

```
Access-Control-Allow-Origin: *
```

Without that header the browser blocks the response, the URL counts as failed, and the page falls back as above.

## status.json

An array of flat objects at the repo root, or the same objects under a `bots` key:

```json
{
  "id": "grok",
  "name": "Grok",
  "role": "Personal Assistant",
  "avatar": "assets/avatars/grok.png",
  "state": "working",
  "task": "Building the Bot Office with Grok Build",
  "updatedAt": "2026-12-17T15:09:00Z"
}
```

`state` is `working`, `idle`, or `away`.

- **working** — typing, the monitor glows, a speech bubble shows the task
- **idle** — a quiet breathing bob, monitor dim
- **away** — the chair is empty, a small "away" tag, monitor off

If an avatar file is missing, the bot wears a colored initials face and the page retries the image every 15 seconds.

## Adding more bots

Drop a picture at `assets/avatars/<id>.png` (a square PNG works best; transparency is fine) and run the helper from anywhere:

```bash
bin/office-status <id> <state> "<task>" --name "Display Name" --role "Role"
```

The helper edits `status.json` next to itself (not your current directory), sets `updatedAt` to the current UTC time, writes the file atomically, and prints the updated entry. It accepts either a JSON array or `{"bots":[...]}` and keeps whichever shape the file already has. Pass `--name` and `--role` when you add someone; if you leave `--name` off, the name defaults to the id. Later calls with the same id update state, task, and timestamp, and only change the name or role when you pass those flags.

List whoever is in the file (tab-separated id, state, task):

```bash
bin/office-status --list
```

Suggested roster:

| Bot | id | Example |
| --- | --- | --- |
| Job Hunter | `job-hunter` | `bin/office-status job-hunter working "Scanning listings" --name "Job Hunter" --role "Job Hunter"` |
| Deals Finder | `deals-finder` | `bin/office-status deals-finder idle "Watching prices" --name "Deals Finder" --role "Deals Finder"` |
| Google Guy | `google-guy` | `bin/office-status google-guy working "Checking the docs" --name "Google Guy" --role "Research"` |
| Tutor | `tutor` | `bin/office-status tutor idle "Waiting for a question" --name "Tutor" --role "Tutor"` |
| Writer | `writer` | `bin/office-status writer working "Drafting the notes" --name "Writer" --role "Writer"` |
| Doomscroller | `doomscroller` | `bin/office-status doomscroller away "Out scrolling" --name "Doomscroller" --role "Doomscroller"` |
| System Admin | `system-admin` | `bin/office-status system-admin working "Checking the logs" --name "System Admin" --role "System Admin"` |

Put the matching image at `assets/avatars/job-hunter.png` (and so on) before or after the command. The face swaps in on its own once the file is there.

Change someone who is already in the file without touching the name:

```bash
bin/office-status coder working "Tightening the desk spacing"
```

`state` must be `working`, `idle`, or `away`. Anything else is rejected and `status.json` is left alone.

## Layout

- `index.html` — import map for the vendored Three.js build
- `js/main.js` — renderer, orbit controls, desk assignment, resize, animation, polling
- `js/camera.js` — framing the occupied desks
- `js/office.js` — room and desk slots
- `js/characters.js` — bot rigs, faces, bubbles, monitor glow
- `js/hud.js` — the roster overlay, Recenter, and the status URL field
- `js/status.js` — fetch, fallback, and diff
- `js/settings.js` — `localStorage` key `botOffice.statusUrl`
- `js/demo-data.js` — roster used when every fetch fails
- `bin/office-status` — the helper above
- `vendor/three/` — `three@0.170.0` (`three.module.js` and `OrbitControls.js`)

Orbit, lighting, and the seated pose are all in those modules. Proportions and motion are deliberately simple so they can be restyled without touching the data flow.
