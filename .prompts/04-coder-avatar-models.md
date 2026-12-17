Edit ONLY `js/characters.js` in this directory (`/workspace/bot-office`).
STRICT OWNERSHIP RULE: Do NOT create, edit, or delete any other file (another developer is concurrently editing `main.js`, `hud.js`, `status.js`, `office.js`, `css/`, `index.html`, `bin/`, and `README.md`). Do NOT run `git commit` or `git push`.

Goal: Replace the humanoid character meshes in `js/characters.js` with minimal 3D versions of the literal avatars, preserving the exact exported API:
`export function createCharacter(bot, slot, audience)`
returning `{ id, root, get state(), apply(next), tick(time, dt), focusPoint(out), dispose() }`.

1. **Literal avatar models (no humanoid parts — no bodies, limbs, faces, or accessories):**
   Put the model builders in a clean registry `const MODELS = { grok: makeGrok, coder: makeCoder }` with a default `makeGenericOrb(bot)` fallback for future bot ids.
   Each builder returns `{ group, materials, baseRadius, applyAvatarImage?(image) }` where `group` is centered at `(0, 0, 0)` and oriented so local `+Z` faces the viewer/camera.

   - **`grok` (`makeGrok`, modeled after `assets/avatars/grok.png`):**
     - A glossy jet-black sphere (`SphereGeometry(0.35, 36, 28)`), `MeshPhysicalMaterial` (`color: 0x060606`, `roughness: 0.08`, `metalness: 0.05`, `clearcoat: 1.0`, `clearcoatRoughness: 0.05`, `reflectivity: 1.0`).
     - Literally nothing added except the two white elongated rounded pill/capsule shine marks on the upper-right of the front face (`+Z` side), tilted so their tops lean left (~32° CCW, matching `assets/avatars/grok.png`):
       - Inner/left mark: slightly larger flattened `CapsuleGeometry` (`MeshBasicMaterial({ color: 0xffffff })`) positioned on the upper-right-center of the sphere surface, aligned to the surface normal and tilted ~32° CCW, hovering just above the surface (~0.008) so there is zero z-fighting.
       - Outer/right mark: slightly smaller/narrower flattened `CapsuleGeometry` further up-right on the sphere surface, following the curvature and tilted similarly.
     - Nothing else.

   - **`coder` (`makeCoder`, modeled after `assets/avatars/coder.png`):**
     - A squishy orange pumpkin (`#ff6f0f`, `MeshPhysicalMaterial({ color: 0xff6f0f, roughness: 0.42, metalness: 0.02, clearcoat: 0.25, clearcoatRoughness: 0.35 })`):
       - Build from a high-segment `SphereGeometry(0.35, 40, 30)` displaced radially so it is slightly wider/oblate (`scaleY ~ 0.88`) with soft vertical pumpkin lobes/ribs (`n = 7` or `8` rounded lobes using `cos(n * theta)` attenuated smoothly toward the poles with `sin(phi)` so the silhouette looks scalloped and organic, like `assets/avatars/coder.png`), and call `computeVertexNormals()`.
     - A short curved dark charcoal-gray stem (`#363636`, `MeshStandardMaterial({ color: 0x363636, roughness: 0.85, metalness: 0.02 })`) emerging from the upper-left top of the pumpkin and curving gently up-left (using `TubeGeometry` along a 3-point `CatmullRomCurve3`, capped neatly at the top with a slightly lighter `#525252` flat disc so it matches the cut stem in `coder.png`).
     - Two white rounded pill/capsule shine marks on the upper-right front (`+Z` side), tilted tops-leaning-left (~26–30° CCW), placed cleanly just above the displaced pumpkin surface normal, matching `assets/avatars/coder.png`.
     - Nothing else.

   - **Fallback (`makeGenericOrb`):**
     - Glossy colored sphere (`radius 0.34`, `MeshPhysicalMaterial`, `roughness: 0.18`, `clearcoat: 0.7`) colored from the dominant non-transparent non-white color sampled from `assets/avatars/<id>.png` (falling back to a deterministic hue from `bot.id`), with a small floating circular avatar badge next to it and 15s retry if the avatar image 404s.

2. **Placement, orientation, and shadow:**
   - Hover the bot above the desk chair at `HOVER_Y = 1.18` (slight forward offset `z = -0.04` in seat-local space so it never clips the chair backrest or desk top at `y = 0.74`).
   - Orient the bot group's yaw toward `audience` (the default home camera position) — with a gentle upward pitch (~0.18 rad) so the two white shine marks read clearly from the default camera angle. Note: local `+Z` faces the viewer, so compute `total = Math.atan2(dx, dz)` and subtract `slot.rotation`.
   - Add a soft radial-gradient contact shadow disc (`CircleGeometry`, `CanvasTexture` radial falloff, `depthWrite: false`) hovering just above the chair seat (`y = 0.535`) that subtly shrinks and softens as the bot bobs upward.

3. **Animations & states:**
   - **`working`**: lively faster vertical floating bob (`speed ~3.6`, `amp ~0.055`) PLUS volume-preserving squash-and-stretch (`scaleY = 1 + s`, `scaleX = scaleZ = 1 / Math.sqrt(scaleY)`, subtle `~0.08` amplitude synced with the bob) and a slight playful tilt. Monitor screen glows brighter with subtle flicker and scrolling texture (`setScreen("working", time)`). Status bubble visible above name tag showing current task.
   - **`idle`**: slow, calm floating bob (`speed ~1.6`, `amp ~0.03`), neutral scale `(1, 1, 1)`, dim monitor (`setScreen("idle", time)`), status bubble hidden.
   - **`away`**: bot remains visible as a dimmed translucent ghost (`opacity: 0.32`, `transparent: true`, `depthWrite: false` on its materials; very slow subtle float, no squash-and-stretch), small `"away"` pill sprite visible, monitor off (`setScreen("away", time)`). Restore full opacity (`opacity: 1`, `transparent: false`, `depthWrite: true`) when returning to `working` or `idle`.

4. **Name tag & status bubble legibility:**
   - Keep the billboard name tag above the bot (`y ~ 1.72`) and the status bubble above that (`y ~ 2.28`, staggered slightly by `(hueFromId(bot.id) % 3) * 0.14` so neighboring bots' bubbles don't overlap).
   - Render name tag and status bubble canvases at **1024px wide** with large bold sans-serif text and high contrast so they remain crisp and legible on phone portrait (`390×844`) as well as desktop (`1280×800`).
   - Update `focusPoint(out)` to return the bot's hovering center world position (`y ~ slot.position.y + 1.18`).
   - Clean up all created geometries, materials, textures, and timers in `dispose()`.

5. **Verification:**
   - Run `node --check /workspace/bot-office/js/characters.js` to verify zero syntax errors.
   - Print a concise summary of what changed in `js/characters.js`.
