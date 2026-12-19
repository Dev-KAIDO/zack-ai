# Zack AI — Phase 0 Baseline & Verification Report

- **Date:** 2026-12-13
- **Target Snapshot (`HEAD`):** `a11a7354fb6a20530c5e0f39662f15bf456d2ff4` (`version: 0.1.0`)
- **Working Tree State Before Phase 0:** Clean (`git status --short` empty, `package-lock.json` present)
- **Phase Gate Status:** Phase 0 Complete — **ZERO edits made to `src/` or `package.json`**
- **Environment:** Windows (`win32`), Display `1536×864` logical (`workArea 1536×824`, `1.25×` DPI scaling), Node.js `v26.13.0`, npm `11.20.0`, Electron `35.7.5`

---

## 1. Snapshot & Persistence Verification (§2.1–2.3)

### 1.1 Repository & Companion Identity Check
- `git rev-parse HEAD` confirmed `a11a7354fb6a20530c5e0f39662f15bf456d2ff4` (matches target snapshot).
- Six celestial companions confirmed intact in `src/shared/characters/catalog.ts`: `sun`, `moon`, `earth`, `mars`, `saturn`, `neptune` (`DEFAULT_CHARACTER_ID` / `'earth'`).
- Renderer IndexedDB (`zack-ai-db` via Dexie in `src/renderer/db/database.ts`) retains schema versions `v1 -> v2 -> v3 -> v4` (`conversations`, `messages`, `studyBookmarks`, `studyNotes`, `attachedDocs`).

### 1.2 Persistence Inventory & Offline Backup
Active user persistence verified under `%APPDATA%\zack-ai` (no secret values read or logged):
- Main-process `electron-store` JSON stores: `zack-preferences.json` (806 B), `zack-routing.json` (582 B), `zack-permissions.json` (7,061 B), `zack-skills.json` (9,456 B), `zack-sync.json` (59,292 B), `zack-secrets.json` (189 B, Windows DPAPI `safeStorage`), `zack-memory.json` (182 B), `zack-knowledge.json` (33 B), `zack-ollama.json` (41 B), `zack-rollback.json` (18 B), `zack-tasks.json` (16 B).
- Browser storage folders: `IndexedDB/`, `Local Storage/`, `Session Storage/`, `WebStorage/`, `logs/main.log`.
- **Backup Executed:** Non-destructive mirror (`80` source files -> `80` backup files verified) copied to:
  `C:\Users\LENOVO\.gemini\antigravity\brain\9740b79f-7994-4a45-a33c-c0fba6572166\scratch\phase0-a11a735-backup\zack-ai`

### 1.3 Restore Procedure
1. Fully exit any running Zack AI instance via System Tray -> **`خروج`** (`app.quit()`, setting `isQuitting = true`).
2. Restore user data non-destructively in PowerShell:
   ```powershell
   Copy-Item -Recurse -Force `
     "C:\Users\LENOVO\.gemini\antigravity\brain\9740b79f-7994-4a45-a33c-c0fba6572166\scratch\phase0-a11a735-backup\zack-ai\*" `
     "$env:APPDATA\zack-ai\"
   ```
3. Relaunch Zack AI and confirm conversations, companion preset, and encrypted keys remain intact.

---

## 2. Baseline Verification Command Results (§2.4)

| Command | Exit Code | Result & Observed Details |
|---|---|---|
| `npm ci --prefer-offline` | **`0`** | `added 681 packages, and audited 682 packages` in `73.0s`. **Environment note:** npm `11.20.0` `allow-scripts` is unset (`""`), skipping lifecycle install scripts for `@google/genai@1.52.0`, `electron@35.7.5`, `esbuild@0.25.12`, `protobufjs@7.6.6`. Consequently `node_modules\electron\dist\electron.exe` was `False` immediately after `npm ci`. |
| `npm run lint` (`eslint src/`) | **`0`** | Passed cleanly (`0` errors). |
| `npm run typecheck` (`tsc --noEmit`) | **`0`** | Passed cleanly across Main, Preload, Shared, Renderer, and Pet targets. |
| `npm test` *(post-`npm ci`, pre-Electron restore)* | **`0`** | **`28 passed \| 1 skipped (29)`** test files; **`134 passed \| 1 skipped (135)`** tests in `7.92s`. `tests/e2e/electron-startup.e2e.test.ts` skipped because `electron.exe` and `dist-electron/main/index.js` were absent. |
| `npm run build` (`electron-vite build`) | **`0`** | Built cleanly: Main `4.27s` (`1,039.04 kB`), Preload `97ms` (`2.70 kB` + `16.45 kB`), Renderer + Pet + WebP textures + `pdf.worker.min` `8.34s`. |
| Electron binary restore from verified local cache | **`0`** | Verified SHA-256 (`b87b2d6167845ece1d373eb37f5ce49868a07ec90203de44b6bd415d6c673c6d`) on `$env:LOCALAPPDATA\electron\Cache\...\electron-v35.7.5-win32-x64.zip` and extracted `electron.exe` + `path.txt` (`node_modules/electron/dist/electron.exe` = `True`). |
| `npm test` *(with `ELECTRON_RUN_AS_NODE` cleared)* | **`0`** | **`29 passed (29)`** test files; **`135 passed (135)`** tests in `20.99s`, including real `tests/e2e/electron-startup.e2e.test.ts` (`10,987ms`). |

---

## 3. Code-vs-Prompt §3 Discrepancy Register (§0 / §3)

Because `a11a735` includes prior incremental repair commits (`9cabcd0` -> `f12d1b5` -> `a11a735`), three premises listed in Master Prompt §3 differ from current verified source code:

| §3 Statement | Verified Fact at `a11a735` | Planned Treatment |
|---|---|---|
| "`ModelPicker` is custom, but the source audit found 21 native `<select>` controls across nine renderer files." | `rg -n "<select" src/renderer/` returns **0 live `<select>` controls** (only 1 historical comment line in `src/renderer/components/chat/ModelPicker.tsx:4`). Custom `Select`, `Combobox`, `Menu`, `Popover`, `Dialog`, `Tooltip`, `OverlayPortal` already live under `src/renderer/components/ui/`. | Preserve accessible custom primitives; focus Phase 4 on upgrading smoky-frosted glass materials, starry Milky Way calm depth, menu dividers, tooltip dismissal (`01b`/`10` capture bug), and verified Settings -> Chat return behavior to align with the 7 new visual references. |
| "The showroom stage currently has a fixed 310px CSS height." | `src/renderer/styles/globals.css:3270` already sets `height: clamp(380px, 55vh, 560px); min-height: 360px;` (`1054×421` rendered at `1366×768`). | Keep responsive base and evolve Phase 3 geometry/spacing, initial texture availability (eliminating the `04`/`06` untextured sphere lag), background sibling occlusion, and redesigned 3D eyes. |
| "The default agent tool registry has file/system/workspace tools but lacks a general web research/search tool." | `src/main/tools/registry.ts:55-58` already registers `web_search` and `web_fetch_page` from `src/main/tools/web-research-tool.ts` (`tests/unit/web-research-and-routing.test.ts` passes). | Preserve SSRF-hardened web research tools; validate end-to-end live flow and ensure UI exposure/citations work seamlessly in Phase 7. |

---

## 4. Live Windows Electron Baseline Reproduction & Capture Evidence (§2.5)

Executed `dist-electron/main/index.js` on Windows (`node_modules/electron/dist/electron.exe` with `ELECTRON_RUN_AS_NODE` cleared and isolated temp `userData` at `C:\Users\LENOVO\AppData\Local\Temp\zack-phase0-repro-honCaV`) via `scratch/phase0-a11a735-captures/run-phase0-repro.cjs` -> `PHASE0_REPRO_OK` (exit code `0`).

All raw captures and `phase0-metrics.json` live at:
`C:\Users\LENOVO\.gemini\antigravity\brain\9740b79f-7994-4a45-a33c-c0fba6572166\scratch\phase0-a11a735-captures\`

### Verified Behaviors (Keep Intact)
- **Close-to-Tray & Pet Survival (`phase0-metrics.json` `trayLifecycle`):** Calling `mainWindow.close()` logged `Main window hidden to tray` (`afterCloseMainDestroyed: false`, `afterCloseMainVisible: false`, `afterClosePetVisible: true`); `tray.ts` (`L83-86`) routes explicit **`خروج`** (`Exit`) to `app.quit()` -> `setQuitting(true)`.
- **Windows DWM Overlay Transparency (`07-before-pet-capture.png`, `08-before-pet-dwm-light-dark.png`):** `htmlBg` and `bodyBg` compute as `rgba(0, 0, 0, 0)`, PNG corner alpha samples are `a: 0`, and DWM screen compositing over a split `#ffffff` Light / `#080c18` Dark test window shows zero dark rectangle or border behind the spherical pet.
- **No Hover/Click Enlargement (`petOverlay`):** `boundsBefore` (`900, 16, 340, 360`) remained identical (`boundsChangedOnHoverOrClick: false`) during hover at center and click.

### Reproduced Issues & Gaps Driving Phases 1–8
1. **Un-textured Spheres on Initial Showroom & Compare-6 Open (`04-before-showroom-earth.png`, `06-before-compare-6.png`):** After 2.2s on Showroom mount (`04`) and 1.6s on Compare-6 mount (`06`), Earth, Moon, Mars, Saturn, and Neptune still rendered solid un-textured matte albedo balls (textures only appeared later by `05`).
2. **3D Eye Readability & Identity Calibration (`04`, `05`, `06`, `07`, `08`, plus user photo `bb1f257f.jpg`):** Current tiny eyes (`rEye = 0.068 * eyeScale` in `eye-system.ts:153`) read like small bullseye rings/HUD pins on terrain/oceans (e.g., Earth Americas/Atlantic & Moon maria) rather than warm, expressive, proportionate celestial eyes (`3dd0f2a2.jpg` reference direction without pasted 2D decals).
3. **Showroom Neighbor Occlusion (`04`, `05`):** Sun edge peeks directly behind Moon's right limb and Earth's sub-moon crowds near Mars, warranting cleaner arc/depth framing and even more balanced foreground prominence.
4. **Win32 DPI Size Oscillation During Pet Glide (`autonomousMovement`):** Over a 4.4s `previewPetMovement()` glide (`589px`, `x: 900 -> 312`), `petWindow.getBounds()` oscillated `40` times between `340×360` and `338×358` under `1.25×` Windows scaling (`28ms` `setInterval` ticks), and default `7000ms` rest / fixed timer cadence warrants smoother scheduling and explicit responsive tuning.
5. **Chat-Embedded Computer Assistance Missing & Self-Window Listed (`01`, `03`, `10`, `chatAndTools`):**
   - `hasDirectInspectOnceInChat: false`, `hasDirectObservationInChat: false` (screen assistance only opens as a generic `مساعد الشاشة` side drawer).
   - `10-before-computer-drawer.png` confirms **`Zack AI Companion`** (the desktop pet overlay) and **`Zack AI`** appear as selectable sources inside `capture-sources-grid`, contravening §8 exclusion rules.
6. **Split `المذاكرة وPDF` Toolbar Button (`01`, `03`):** Both `.chat-tool-triggers` and Tools `Popover` still show a separate `المذاكرة وPDF` button alongside `إرفاق ملفات`, rather than one unified Files entry point with contextual PDF Study actions.
7. **Glass Polarity, Milky Way Backdrop & Sticky Tooltip (`01`, `01b`, `02`, `03`, `10`):**
   - `01b` & `10` show a floating tooltip (`الأدوات والأوضاع`) remaining visible after interaction.
   - `01` shows warm bottom-right amber wash and darker opaque popover fills (`rgba(22, 26, 40, 0.72)`) compared against the user's calm starry Milky Way (`94dfac86.jpg`) and clearer frosted glass / crisp hairline divider references (`e1d90890.jpg`, `40b7cc44.jpg`, `49961cea.jpg`, `559b90bb.jpg`).
8. **Voice Local Arabic Coverage (`voiceDiagnostics`, stdout):** Local Windows SAPI has only `en-US` voices (`Microsoft David Desktop`, `Microsoft Zira Desktop`); Arabic requests log `reason=sapi-missing-ar-fallback` (`audioByteLength: 0`), while `voice:list-voices` mixes neural cloud presets alongside local SAPI choices.
9. **Settings Navigation Automation Signal (`settingsNavigation.returnedToChat: false`):** Programmatic Settings-to-Chat navigation verification needs end-to-end state/scroll restoration audit and live UI verification in Phase 4.
