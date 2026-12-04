# Zack AI — Redesign Architecture, Preservation & Phased Plan

**Phase:** 0 (Architecture & Planning Contract — Zero Production Code Changes)  
**Verified Tech Stack:** Electron `35.7.5`, React `19.3.1`, React-DOM `19.3.1`, Vite `6.4.5`, `electron-vite` `3.0.x`, `zustand` `5.0.16`, `dexie` `4.4.7`, `pdfjs-dist` `6.5.438`, `pixi.js` `8.22.0` (existing pet overlay), `vitest` `3.2.7`  

---

## 1. Existing Modules, Services & Security Boundaries That MUST Be Preserved

No rewrite is permitted. The following existing subsystems work cleanly, carry verified unit/security test coverage, and must be preserved and evolved incrementally:

### 1.1 Main Process Services & Security (`src/main/`)
- **Window & Navigation Hardening:** `src/main/windows/main-window.ts`, `src/main/windows/pet-window.ts` (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `reclampPetWindowToDisplay`, multi-monitor/DPI bounds `clampPetCoordinates`), `src/main/ipc/validator.ts` (`validateSender`, `hardenWindowNavigation`), `src/main/tray/tray.ts`.
- **Preload Boundaries:** `src/preload/main-preload.ts` (`window.electronAPI`), `src/preload/pet-preload.ts` (`window.petAPI`).
- **AI Provider Abstraction & Key Security:** `src/main/providers/secure-storage.ts` (OS DPAPI `safeStorage`), `src/main/providers/registry.ts`, `src/main/providers/router.ts` (`ModelRouter`, daily token/cost budget tracking, privacy/sensitivity routing, `localOnly` flag), and adapters (`gemini-adapter.ts`, `openai-adapter.ts`, `anthropic-adapter.ts`, `ollama-adapter.ts`, `sse-utils.ts`).
- **Security & Governance:** `src/main/security/path-guard.ts` (`fs.realpathSync`, UNC/reserved-device blocks, approved roots), `src/main/security/permission-policy.ts` (risk-tiered approvals & audit log).
- **Agent & File Rollback Runtime:** `src/main/agent/orchestrator.ts`, `src/main/agent/task-store.ts` (startup `interrupted` recovery), `src/main/tools/registry.ts`, `src/main/tools/file-tools.ts`, `src/main/tools/system-tools.ts`, `src/main/tools/rollback-journal.ts`.
- **Computer Assistance Safety:** `src/main/computer-use/service.ts`, `screen-capture.ts`, `session-manager.ts`, `ui-automation.ts` (password/credential redaction), `automation-adapter.ts` (explicit approval & post-action check).
- **Memory, Knowledge & Skills Engines:** `src/main/memory/service.ts` (category isolation, secret scrubbing, exclusions), `src/main/knowledge/service.ts` (approved-folder indexing, strict isolation from memory), `src/main/skills/builtin-skills.ts`, `src/main/skills/service.ts` (`<UNTRUSTED_SKILL_DATA>` fencing & tool allowlist intersection — to be hardened fail-closed in P0).
- **Voice, Sync, Diagnostics & Updates:** `src/main/voice/service.ts`, `stt-gemini.ts`, `tts-windows.ts`, `src/main/sync/sync-engine.ts` + `conflict-resolver.ts` + `supabase/migrations/0001_initial_sync_schema.sql` (strict RLS), `src/main/diagnostics/crash-reporter.ts` (regex secret scrubbing), `src/main/updater/auto-updater.ts` (`autoDownload = false`), `src/main/storage/preferences-store.ts`.

### 1.2 Shared & Renderer Foundations (`src/shared/`, `src/renderer/`)
- `src/shared/types.ts`, `src/shared/constants/ipc-channels.ts`, `src/shared/characters/catalog.ts` (to evolve into `CelestialCharacterDefinition`).
- `src/renderer/db/database.ts` (`Dexie` v3 `zack-ai-db` schema for conversations, messages, PDF notes/bookmarks, backup export/restore).
- `src/renderer/stores/*` (`chat-store.ts`, `agent-store.ts`, `computer-store.ts`, `memory-skills-store.ts`, `voice-store.ts`).
- `src/renderer/voice/audio-engine.ts` and `src/renderer/i18n/*` (`ar.ts`, `en.ts`, live RTL/LTR switching).
- All IPC handlers (`src/main/ipc/*.ts`) and 21 existing test files (`tests/**`).

---

## 2. Proposed 3D Rendering Architecture (`AUD-013`, `AUD-014`)

### 2.1 Compatibility Verification on Current Repository
Verified directly against installed dependencies and npm registry peer metadata:
- Installed `react` & `react-dom`: **`19.3.1`**, Vite **`6.4.5`**, Electron **`35.7.5`**.
- `@react-three/fiber` peer dependencies: `react >=19 <19.4`, `react-dom >=19 <19.4`, `three >=0.156` (latest `three`: `0.187.0`).
- **CSP Compatibility (`src/renderer/index.html`, `src/pet/index.html`):** Both enforce `default-src 'self'; script-src 'self'; img-src 'self' data: blob:; connect-src 'self';` (note `index.html` also includes `worker-src 'self' blob:`). Bundling local 3D textures/shaders through Vite avoids relaxing `connect-src` or adding remote CDNs.

### 2.2 Framework Tradeoff: Direct `Three.js` Core vs. React Three Fiber (`@react-three/fiber` + `@react-three/drei`)

| Criterion | Option A: Direct `three` Engine (`CelestialSceneEngine`) + Thin React Wrapper | Option B: `three` + `@react-three/fiber` v9 + `@react-three/drei` |
|---|---|---|
| **React 19 Coupling** | Zero reconciler version lock (survives React 19.4+ / 20 upgrades cleanly) | Strictly pinned to `react >=19 <19.4` (already near upper bound `19.3.1`) |
| **Dual-Window Reuse (`mainWindow` React + `petWindow` non-React TS)** | **Identical core runs in both React main window and vanilla TS `src/pet/` overlay** without dragging React + R3F reconciler into `pet-window` | Works inside `mainWindow` React components only; `petWindow` would either add React (~150 kB+) or maintain a separate Pixi/Three renderer |
| **Resource Disposal & Context Loss** | Explicit, deterministic `dispose()` (geometries, materials, textures, shader programs, render targets) + direct `webglcontextlost`/`restored` handlers | Automated for JSX meshes, but custom procedural textures/shaders still require imperative disposal |
| **Shader & Lighting Control** | Clean direct GLSL shader uniforms (`uEmotionWarmth`, `uAudioAmplitude`, `uTerminatorAngle`, `uReducedMotion`) | Equally capable via `<shaderMaterial>`, slightly extra reconciler overhead per frame |
| **Bundle Impact & Auditability** | Minimal (`three` tree-shakeable subset); zero third-party reconciler abstractions | Larger dependency graph (`@react-three/fiber`, `drei` subdeps, `its-fine`, `react-reconciler`) |

**Architectural Decision:** Adopt **Option A — a framework-agnostic TypeScript Three.js rendering kernel (`src/shared/celestial-engine/` or `src/renderer/celestial-engine/`) wrapped by lightweight React components (`CelestialViewport.tsx`, `OrbitalShowroom.tsx`)**. If R3F is ever desired purely for complex scene editing later, the underlying `CelestialCharacterDefinition` and GLSL materials migrate without loss, while Option A avoids React 19.4 peer-cap fragility and gives both `mainWindow` and `petWindow` one unified engine.

### 2.3 Dual-Window Renderer Strategy (`mainWindow` vs. `petWindow`)
Brief §3 highlights: *"avoid running two expensive renderers unnecessarily"*.
- **Phases 1–3 (Zero Premature Breakage):** Preserve `src/pet/main.ts` (`pixi.js` 8.22.0) untouched while refactoring navigation, composer, PDF, and providers. Zero risk of breaking the detached companion window prematurely.
- **Phase 4 (3D Scene Rollout in `mainWindow`):** Deploy `CelestialSceneEngine` inside `mainWindow` for the **Active Companion Stage** (compact interactive presence beside/above conversation, pausing animation loop cleanly during settings/hidden/blur/minimized) and **Orbital Showroom** (Phase 5).
- **Phase 6 (Overlay Unification & PixiJS Retirement):** Switch `src/pet/main.ts` to run the *same* `CelestialSceneEngine` (`compactOverlay: true` preset, DPR capped `<= 1.25`, WebGL `alpha: true` on `transparent: true` `petWindow`). Add coordination: when `mainWindow` is focused and actively displaying the companion stage, `petWindow` throttles/sleeps unless undocked; when `mainWindow` is minimized to tray (`main-window.ts` L86-91) and `petSettings.visible === true`, `petWindow` animates actively. Once parity & WebGL fallback pass tests, retire `pixi.js` cleanly (`package.json` dependency removal reduces bundle size; currently Pet bundle alone is `875.56 kB` due to Pixi WebGL+WebGPU renderers).

### 2.4 Performance, Quality & Fallback Safeguards (`§13`)
1. **Hardware Tier & Quality Presets (`Auto / High / Balanced / Low`):**
   - `High`: 2K textures, normal+cloud+corona shaders, DPR `<= 2.0`, 60 fps cap.
   - `Balanced` (default Auto on integrated GPUs): 1K textures, DPR `<= 1.5`, simplified starfield.
   - `Low`: 512px textures, static ambient lighting, DPR `1.0`, 30 fps throttle, no volumetric blur/bloom passes.
2. **`reducedMotion` (`petSettings.reducedMotion` or OS `prefers-reduced-motion`):** Stops camera sway/orbital drift, locks slow axial drift or static lit sphere, preserves interactive controls cleanly.
3. **Lifecycle Pause & Disposal:** Pause `requestAnimationFrame` on `document.hidden`, Electron window `hide`/`minimize`, and non-stage routes (e.g., long-form Settings views). Full `WebGLRenderer.dispose()`, geometry/material/texture cache cleanup on unmount.
4. **WebGL Context-Loss & 2D Fallback:** Listen to `webglcontextlost` (`e.preventDefault()`) / `webglcontextrestored`; if WebGL2 fails or hardware context cannot initialize, automatically switch `CelestialViewport` and `OrbitalShowroom` to a clean **accessible 2D textured astronomical card fallback** (static planetary raster preview + clear keyboard controls—never blocking app use or character selection).

### 2.5 Planetary Asset Pipeline & Licensing (`§0.9`, `§3`, `AUD-014`)
- Store curated planetary assets locally in `assets/celestial/<body-id>/` (e.g., `albedo_1k.webp`, `albedo_2k.webp`, `normal_1k.webp`, `clouds_1k.webp` for Earth) and load via Vite asset imports so CSP (`default-src 'self'; img-src 'self' data: blob:`) remains maximally strict.
- **Permitted Sources Only:** Public-domain NASA SVS / JPL / USGS planetary maps (e.g., LRO Moon, Blue Marble Earth, Viking/MRO Mars) and/or Solar System Scope CC-BY 4.0 equirectangular textures (properly credited). Solar photosphere granulation/corona rendered via seedable GLSL procedural plasma shader or verified NASA SDO imagery.
- Document every asset URL, license, author attribution, resolution, and checksum in `docs/assets/ASSET_SOURCES.md` during Phase 4 before committing assets.
- **UI Iconography:** Add `lucide-react` (MIT license) in Phase 1 to eliminate emoji nav icons consistently.

---

## 3. Master Phased Implementation Plan (P0–P3 & Phases 1–8)

Brief §14 defines Phases 1–8 sequentially, while §18.4 strictly mandates resolving **P0 security and correctness defects** before shipping visual upgrades. To satisfy both safely:

```text
[Phase 0: Audit & Contract (DONE)]
   │
   ├─► [Phase 1: IA Simplification + Urgent P0 Security/Copy/CI Gates]
   │      ├── P0 Security: AUD-018 (Fail-closed unverified skills)
   │      ├── P0 Copy:     AUD-019 (Truthful privacy center & cloud disclosure)
   │      ├── P0 CI/Test:  AUD-020 (Build before E2E in ci.yml; fail in CI if dist missing)
   │      └── Phase 1 UI:  Sidebar simplification, 9-group Settings shell, Design Tokens CSS, Lucide icons, deep-link drawers
   │
   ├─► [Phase 2: Unified Chat Composer & File/PDF Contextual Pipeline] (depends on Phase 1)
   │      └── Unified composer (attach/drag/paste/voice/tools), File Capability Registry,
   │          Contextual PDF Study Drawer (AUD-007 chunk RAG, AUD-008 OCR/consent fallback, AUD-009 verified citations),
   │          Knowledge Base RAG integration into Chat & Agent (AUD-016, AUD-017) & opt-in Memory approval (AUD-015)
   │
   ├─► [Phase 3: Provider-First Settings & Capability Routing] (parallelizable after P0, integrates cleanly after Phase 1)
   │      └── AUD-001 (Exact per-model capability catalog & API discovery), AUD-002 (Provider-scoped model lists,
   │          hide unconfigured provider models, friendly names), routing explanations & error recovery
   │
   ├─► [Phase 4: True 3D Celestial Engine & Asset Pipeline] (depends on Phase 1 tokens + Zack brand confirmation gate)
   │      └── Install `three`, create CelestialSceneEngine, `docs/assets/ASSET_SOURCES.md`,
   │          licensed Sun/Moon/Earth/Mars assets + shaders, Quality/Reduced-Motion/Fallback, WebGL smoke tests
   │
   ├─► [Phase 5: Orbital Character Showroom] (depends on Phase 4 + AUD-014 data-driven catalog)
   │      └── Curved 3D carousel, smooth focus transitions, hover/focus previews, keyboard/wheel/button nav,
   │          voice preview trigger, accessible 2D fallback
   │
   ├─► [Phase 6: Emotion, Animation, Behavior & Voice Integration] (depends on Phases 4 & 5 + Phase 3 providers)
   │      └── AUD-010 (Fix AR/EN character prompt selection), AUD-011 (Connect per-character TTS voices & SAPI discovery),
   │          AUD-012 (Viseme/amplitude luminescence/pulse telemetry), separated Emotion/Animation/Behavior layers,
   │          optional unification of `petWindow` onto CelestialSceneEngine & PixiJS retirement
   │
   ├─► [Phase 7: Agent Iterative Loop & Computer-Use Semantic Verification] (depends on Phase 2/3 & P0 security review)
   │      └── AUD-003 (Observe->Verify->Replan loop), AUD-004 (Policy-gated bounded terminal/build-test tool),
   │          AUD-005 (Controlled interval/event observation HUD), AUD-006 (Pre/Post UIA semantic verification)
   │
   └─► [Phase 8: Windows Installer Branding, Release Quality & E2E] (depends on Phases 1–7)
          └── AUD-021 (NSIS branding assets + `.nsh` AR RTL / EN LTR install/uninstall/preservation verification),
              accessibility audit, iGPU multi-DPI testing, release notes & CHANGELOG
```

### Key Risks & Mitigations
| Risk | Affected Phases | Mitigation |
|---|---|---|
| **Zack brand ambiguity (`AUD-014`)** blocks bespoke 3D asset sourcing | Phase 4–5 | Surface Option A vs Option B explicitly in Phase 0 report for user approval before downloading textures; build Sun/Moon/Earth/Mars textures first. |
| **Dual WebGL contexts** (`mainWindow` + `petWindow`) exhaust integrated GPU memory on laptops | Phase 4, 6 | Keep PixiJS isolated cleanly until Phase 6; pause background WebGL loops immediately on window blur/hide/minimize; enforce DPR & texture caps (`Quality: Auto/Low`). |
| **Arbitrary shell execution vulnerability (`AUD-004`)** in agent development workflows | Phase 7 | Terminal/process tool remains **disabled by default**, isolated behind explicit permission toggle, approved-root `cwd`, strict command allowlist/denylist, output size caps, timeouts, kill-on-cancel, and audit entries. |
| **OCR bundle bloat or CSP breakage (`AUD-008`)** from heavy WASM OCR engines | Phase 2 | Evaluate lightweight local OCR worker vs. explicit user-consented Vision API path for scanned pages first; preserve `'self'` CSP `worker-src` rules and honest *"OCR unavailable"* UI state if neither is configured. |
| **NSIS RTL rendering bugs in Arabic Windows Installer (`AUD-021`)** | Phase 8 | Test actual built NSIS `.exe` in Windows Arabic & English system locales; preserve `%APPDATA%` on uninstall by default; only evaluate custom bootstrapper/MSIX if NSIS MUI2 fails RTL acceptance. |
| **Breaking existing persisted Dexie / `electron-store` state** across IA refactors | Phase 1–3 | Add defensive schema readers & migrations (`activeCharacterId`, `routingPolicy`, `view` state, `sidebar` state) so upgrades preserve 100% of user chats, keys, memories, and settings. |

---

## 4. Proposed Smallest Safe Scope for Phase 1

To establish immediate architectural momentum cleanly without breaking chat, persistence, or 3D pet rendering, **Phase 1** should contain **two tightly bounded tracks** that leave all tests green:

### Track 1A — Immediate P0 Security, Trust & CI Fixes (`AUD-018`, `AUD-019`, `AUD-020`)
1. **`AUD-018` (`src/main/skills/service.ts`):** Fail closed on external/custom skills missing a valid `expectedHash` (mark `enabled: false` / block activation of `'unverified'` external skills; update `SkillsService.toggle` / `getEnabledSkill` + add adversarial unit tests in `tests/security/skills-and-knowledge.test.ts`).
2. **`AUD-019` (`src/renderer/i18n/locales/ar.ts`, `en.ts`, `PrivacyAndSyncSettings.tsx`):** Replace stale Phase-1 copy (*"remain disabled in this phase"*) with accurate 4-tier Local/Cloud/Sync/Diagnostic truth and add a lightweight first-use cloud-transmission notice banner before sending first cloud AI request.
3. **`AUD-020` (`.github/workflows/ci.yml`, `tests/e2e/electron-startup.e2e.test.ts`):** Run `npm run build` *before* `npm test` in CI, and throw an explicit failure if `process.env.CI === 'true'` and `dist-electron/main/index.js` is absent.

### Track 1B — Non-Destructive UI Information Architecture & Token Foundation (`§5`, `§10`)
1. **Install ONLY `lucide-react`** (lightweight MIT icon set; keep `pixi.js` untouched; defer `three` until Phase 4) and create deep-space design tokens (`src/renderer/styles/tokens.css` imported by `globals.css`) while keeping existing functionality intact.
2. **Simplify `Sidebar.tsx` (`AppView`):** Remove top-level `study`, `memory`, `skills`, `tasks`, `computer` navigation clutter cleanly:
   - Sidebar retains **New Conversation**, **Conversation Search & History**, **Active Companion button** (temporary entry to existing `CharactersView` until Phase 5 Showroom replaces it), and **Settings**.
   - Move `MemoryView` -> **Settings Group 4 (`Memory & Knowledge`)** and `SkillsView` -> **Settings Group 5 (`Skills & Extensions`)** inside `SettingsView.tsx` (expanded cleanly toward the 9-group Settings IA).
   - Expose **Tasks**, **Computer Assist**, and **Document/PDF Study** as accessible **Contextual Drawer buttons** in `ChatView` header/composer toolbar (opening existing components inside a clean side drawer beside chat without rewriting them yet!).
3. Add `CHANGELOG.md` tracking Phase 0 & Phase 1 changes cleanly.
4. **Verification Gate for Phase 1:** Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and live Electron startup E2E.

---

## 5. Phase Implementation Log & Next Scope

- **Phase 1 Status:** Completed and verified cleanly against all automated build/lint/typecheck/unit/security/E2E gates (`AUD-018`, `AUD-019`, `AUD-020` resolved; Sidebar simplified to New Chat/Search/History/Companion/Settings; `SettingsView` expanded to 9 coherent groups; Study/Tasks/Screen Assist accessible inside side-by-side contextual drawers in `ChatView`; deep-space tokens in `src/renderer/styles/tokens.css`; `lucide-react` icons).
- **Phase 2 Status:** Completed and verified (`79/79` tests across 23 files): Unified composer (multi-file attach, drag/drop, clipboard image paste, voice, contextual tools popover), File Capability Registry & safe OOXML (`.docx`/`.pptx`/`.xlsx`) + text/image/PDF parsers (`AUD-007` multi-page PDF chunk retrieval, `AUD-008` empty-text scan detection & explicit Vision OCR fallback, `AUD-009` grounded page citation verifier), per-conversation Dexie v4 `attachedDocs` persistence, Vision image IPC forwarding + explicit consent prompt, Knowledge Base BM25/IDF hybrid RAG wired into Chat & Agent (`AUD-016`, `AUD-017`), and opt-in post-chat memory candidate curation (`AUD-015`).
- **Phase 3 Status:** Completed and verified (`AUD-001`, `AUD-002`): Centralized capability catalog (`src/main/providers/capability-catalog.ts`) with negative-capability guards across Gemini/OpenAI/Anthropic/Ollama (`/api/show` metadata & `/models` discovery intersection), plain-language `ModelRouter` explanations + `modelName` + manual capability blocking, custom keyboard-accessible provider-scoped `ModelPicker.tsx`, setup-first provider cards (`ApiKeySettings.tsx`), and configured-only per-task routing pickers (`RoutingAndLocalSettings.tsx`).
- **Phase 4 Status:** Completed and verified (`AUD-014` done; `AUD-013` core Three.js scene done in `mainWindow`): Option A confirmed (`Zack AI` brand carried by `sun`, `moon`, `earth` [default], `mars`; legacy `'zack'` auto-migrated cleanly). Installed `three` (`@types/three`), built reusable `CelestialSceneEngine` (`src/shared/celestial/`), GLSL atmosphere/solar shaders, deep-space starfield, quality tiers (`Auto / High / Balanced / Low`), WebGL fallback/context-loss handling, licensed CC-BY-4.0 WebP maps documented in `docs/assets/ASSET_SOURCES.md`, and live `<CelestialViewport />` stages in `ChatView` & `CharactersView`.
- **Phase 5 Status:** Completed and verified: Refactored shared celestial assembly builder (`src/shared/celestial/body-builder.ts`) and orbital math (`orbital-math.ts`), built `OrbitalShowroomEngine` + accessible `OrbitalShowroom.tsx` carousel inside `CharactersView.tsx` with depth perspective arc, horizontal drag snap, 3D raycast picking, prev/next & keyboard arrows, scroll-safe horizontal wheel handling, emotion/voice preview, ARIA announcements, and 2D perspective arc fallback.
- **Phase 6 Status:** Completed and verified (`AUD-010`, `AUD-011`, `AUD-012`, `AUD-013`): Fixed AR/EN `buildCharacterSystemPrompt`, connected per-character TTS voices/rate/pitch overrides + missing Arabic SAPI fallback notice (`VoiceService`, `VoiceSettings`), added labeled viseme/RMS speech luminescence telemetry (`speech-telemetry.ts`), separated Emotion/Animation/Behavior layers (`behavior-engine.ts`), unified `src/pet/main.ts` onto `CelestialSceneEngine`, and cleanly retired/uninstalled `pixi.js`.
- **Phase 7 Status:** Completed and verified (`AUD-003`, `AUD-004`, `AUD-005`, `AUD-006`): Added bounded iterative `AgentOrchestrator` observe/verify/replan loop, opt-in disabled-by-default `run_workspace_command` (`shell: false`, allowlisted executables, `path-guard` `cwd`, `32 KB`/`30s` caps), bounded interval observation sessions + persistent HUD counters, and pre/post UIA foreground+control semantic verification (`semantic-verifier.ts`).
- **Phase 8 Status (Completed — Build & Config Verified):** Resolved `AUD-021`: created space-themed 24-bit `BI_RGB` NSIS MUI2 sidebars/headers (`installerSidebar.bmp`, `uninstallerSidebar.bmp`, `installerHeader.bmp`, `installerHeaderRtl.bmp`) and multi-resolution app icons (`build/icon.png` / `build/icon.ico`), added bilingual `ar`/`en` language selector & deterministic `ZackInstallModeShow` / `un.ZackInstallModeShow` Arabic (`1025`) callbacks inside UTF-8 BOM `build/installer.nsh`, enforced `deleteAppDataOnUninstall: false` with a default-No confirmation prompt during interactive uninstall, documented NSIS vs. MSIX / custom bootstrapper tradeoffs and `winCodeSign` symlink privilege caveats in `docs/decisions/004-windows-installer.md`, added `tests/unit/installer-and-release.test.ts`, compiled `release/Zack AI Setup 0.1.0.exe` (`warningsAsErrors: true`), and updated `README.md` / `README.ar.md` / `CHANGELOG.md`. (Interactive Win11 GUI click-through spot-check left as manual desktop verification step before public tagging.)
- **Evolution Phases 1–2 Addendum (2026-12):** Preserving the unified `Three.js` engine and `Zack AI` brand (Option A), **Phase 1** hardened chat speaker attribution (`characterId`/`providerId`/`modelId`), TTS provider precedence diagnostics, and attachment error visibility, and **Phase 2** expanded `CHARACTER_CATALOG` to **6 solar companions** (`sun`, `moon`, `earth`, `mars`, `saturn`, `neptune`) while intentionally superseding the earlier zero-eyes restraint with **sculpted 3D integrated orbital eyes** (`src/shared/celestial/eye-system.ts`), real Cassini-division Saturn rings, and an explicitly labeled stylized Phobos/Deimos orbital accent on Mars.
