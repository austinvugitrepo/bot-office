# Bot Office

A static page where you can watch the bots at their desks. Three.js is vendored under `vendor/three/` — there is no bundler and no backend. Any static file server is enough.

## Run

From this directory:

```bash
python3 -m http.server 8080
```

Open `http://localhost:8080`. Drag to orbit, scroll or pinch to zoom, right-drag or two-finger drag to pan. The camera stays above the floor.

`file://` will not load the ES modules reliably. Use a static server.

## What's on screen

The office is a cutaway floor: ten desks in two rows of five, chairs, monitors, a rug, plants, lamps, a bookshelf, and a water cooler. Bots in `status.json` sit at those desks in order. A new entry takes the next free chair; empty desks stay empty. There are ten chairs — further bots still show in the panel, but they don't get a seat.

The panel (top-left on a wide screen, a bottom sheet on a phone) lists each bot. Tap a row to move the camera onto that bot. States: green is working, amber is idle, gray is away.

## status.json

An array of flat objects at the repo root:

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

`state` is `working`, `idle`, or `away`. The page polls the file every 5 seconds (cache-busted) and adds, removes, or updates characters live.

- **working** — typing, the monitor glows, a speech bubble shows the task
- **idle** — a quiet breathing bob, monitor dim
- **away** — the chair is empty, a small "away" tag, monitor off

If an avatar file is missing, the bot wears a colored initials face and the page retries the image every 15 seconds.

## Adding more bots

Drop a picture at `assets/avatars/<id>.png` (a square PNG works best; transparency is fine) and run the helper from anywhere:

```bash
bin/office-status <id> <state> "<task>" --name "Display Name" --role "Role"
```

The helper edits `status.json` next to itself (not your current directory), sets `updatedAt` to the current UTC time, and writes the file atomically. Pass `--name` and `--role` when you add someone; if you leave `--name` off, the name defaults to the id. Later calls with the same id update state, task, and timestamp, and only change the name or role when you pass those flags.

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
- `js/main.js` — renderer, camera, orbit controls, resize, animation, polling
- `js/office.js` — room and desk slots
- `js/characters.js` — bot rigs, faces, bubbles, monitor glow
- `js/hud.js` — the roster overlay
- `js/status.js` — fetch and diff
- `bin/office-status` — the helper above
- `vendor/three/` — `three@0.170.0` (`three.module.js` and `OrbitControls.js`)

Orbit, lighting, and the seated pose are all in those modules. Proportions and motion are deliberately simple so they can be restyled without touching the data flow.
