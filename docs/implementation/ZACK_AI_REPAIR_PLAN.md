# Zack AI — Phased Repair & Capability Completion Plan (Phases 1–8)

**Baseline Commit:** `9cabcd0cc83fb278dd4f45ec08c040a2781658c7`  
**Audit Reference:** [ZACK_AI_REPAIR_BASELINE.md](../audit/ZACK_AI_REPAIR_BASELINE.md)  
**Priority Schedule:** P0 (Baseline/Safety) → P1 (P0/P1 Reliability Fixes) → P2 (UI System, Showroom, 3D Eyes) → P3 (Wide Patrol) → P4 (Assistant Capabilities) → P5 (QA, Perf, Packaging)

---

## 0. Prerequisite Environment Unblock (Before Phase 1 Edits)

- **Issue:** `npm 11.20.0` gated lifecycle scripts under `allowScripts`, skipping `electron@35.7.5` `postinstall` (`node install.js`). Consequently `tests/unit/pet-bounds.test.ts` fails (`Electron failed to install correctly`) and `tests/e2e/electron-startup.e2e.test.ts` + live GUI screenshots cannot run.
- **Remediation (No `package.json` version edits):**
  1. Run `node node_modules/electron/install.js` (using existing `$env:LOCALAPPDATA\electron\Cache` or npm registry download) and mock `'electron-store'` cleanly inside `tests/unit/pet-bounds.test.ts` so pure unit math never breaks even in Electron-free headless containers.
  2. Re-run `npm run build` followed by `npm test` to achieve **26/26 suites passing** before starting Phase 1 source edits.

---

## 1. Phase Execution Roadmap & Dependencies

```
[Phase 0 Baseline + Backup]
         │
         ├──► [Phase 1: UI Primitives, 20 Selects & ModelPicker Portal] (P1/P2)
         │            │
         │            ├──► [Phase 2: Responsive Orbital Showroom] (P2)
         │            │            │
         │            │            └──► [Phase 3: 3D Eye & Surface Calibration] (P2)
         │            │
         │            └──► [Phase 5: Voice STT/TTS Reliability & Diagnostics] (P1)
         │            └──► [Phase 6: File Attachment Pipeline & Diagnostics] (P1)
         │
         ├──► [Phase 4: Wide Safe Patrol & Zero Hover Scaling] (P1/P3)
         │
         └──► [Phase 7: Web Search Tool, Coding Workflow, Computer Safety, Router] (P4)
                      │
                      ▼
               [Phase 8: Perf, Security, Accessibility, Windows Build & QA Report] (P5)
```

> Note per priority rule: While numbered sequentially (Phases 1–8), P1 defects inside Phases 1 (`ModelPicker` collision), 4 (`introScale`/hover safety), 5 (Voice STT/TTS failures), and 6 (File attachment failures) are prioritized so no broken P1 defect blocks downstream UX testing.

---

## 2. Phase-by-Phase File Plan & Acceptance Criteria

### Phase 1 — Shared UI Control System, Native `<select>` Migration & `ModelPicker` Portal
**Target Files:**
- **New directory:** `src/renderer/components/ui/`
  - `OverlayPortal.tsx` (floating positioning engine: `getBoundingClientRect()` anchor, bottom/top flip, start/end RTL clamping inside viewport, scroll/resize listeners, Escape & outside-pointer dismissal, focus restoration)
  - `Select.tsx` (single-value select with keyboard arrows/Home/End/Enter/Escape, ARIA listbox semantics, optional search off, disabled/error states, RTL-safe alignment)
  - `Combobox.tsx` (searchable option filter for long lists such as TTS voices / AI models)
  - `Menu.tsx` (action/context menu with dividers and trailing badges)
  - `Popover.tsx`, `Dialog.tsx` (focus-trapped modal wrapper), `Tooltip.tsx`
  - `ui-primitives.css` (imported cleanly in `main.tsx` / `globals.css` bottom without rewriting existing 3,470 lines)
- **Batch A `<select>` Migration (Chat, Tasks, Computer Assist, Appearance):**
  - `src/renderer/components/chat/ChatView.tsx` (L397 `chat-mode-select`)
  - `src/renderer/features/tasks/TasksView.tsx` (L107 skill select)
  - `src/renderer/features/computer-use/ComputerAssistView.tsx` (L152 duration, L165 interval)
  - `src/renderer/features/settings/SettingsView.tsx` (L164 WebGL quality tier)
- **Batch B `<select>` Migration (Memory, Companion, Routing, Voice):**
  - `src/renderer/features/memory/MemoryView.tsx` (L200 `newScope`, L282 `editScope`, L387 `defaultProjectScope`)
  - `src/renderer/features/settings/CompanionSettings.tsx` (L136 `bubbleDelayMs`, L151 `bubbleDurationMs`)
  - `src/renderer/features/settings/RoutingAndLocalSettings.tsx` (L324 per-task preference, L411 preview task, L422 preview sensitivity)
  - `src/renderer/features/settings/VoiceSettings.tsx` (L106 STT provider, L123 TTS provider, L139 voice profile, L156 input device, L172 output device, L310 per-character AR voice `Combobox`, L328 per-character EN voice `Combobox`)
- **`ModelPicker` Portal Repair:**
  - `src/renderer/components/chat/ModelPicker.tsx`: Render `.model-picker-popover` inside `OverlayPortal` clamped to `window.innerWidth × innerHeight` (max-height dynamic from available vertical space, automatically flipping above trigger when bottom headroom `< 260px`, retaining provider-scoped grouping, search, auto-route, technical ID disclosure).
  - `src/renderer/styles/tokens.css` & `src/renderer/styles/globals.css`: Unify focus rings, active glass pill borders, scrollbars, RTL logical properties (`inset-inline-start` / `margin-inline`).

**Acceptance Criteria:**
- `rg "<select" src/renderer/` returns **0** UI `<select>` matches (only documented comment if any).
- Unit/DOM tests verify keyboard navigation, RTL/LTR placement, viewport edge flipping, `ModelPicker` non-overlap on composer, and setting persistence.

---

### Phase 2 — Responsive Orbital Showroom Redesign
**Target Files:**
- `src/renderer/components/celestial/OrbitalShowroom.tsx`
- `src/shared/celestial/OrbitalShowroomEngine.ts`
- `src/renderer/styles/globals.css` (`.characters-view*`, `.orbital-showroom*`, `.orbital-inspector*`)
- `src/renderer/i18n/locales/{ar,en}.ts` (expandable details toggle copy if needed)

**Planned Changes:**
- Replace fixed `.orbital-showroom-stage { height: 310px; }` with responsive `clamp(380px, 52vh, 620px)` + flex layout inside `.characters-view` so the active 3D companion dominates on `1366×768`, `1920×1080`, and scaled laptops without forcing page scroll to view the planet + name.
- Increase hero foreground scale and camera framing contrast in `OrbitalShowroomEngine.ts` relative to peripheral orbiters; refine `.orbital-dock` compact arc/strip spacing.
- Streamline `.orbital-inspector-card`: show **Name + Classification badge + Active badge + One-line role/tagline + Emotion preview pills + distinct Primary (`Select Companion`) & Secondary (`Preview Voice`) buttons** at a glance; tuck extended scientific identity, orbital accent explanation, and voice metadata into a clean expandable *"Details"* disclosure (`<details>` or button-toggled panel).
- Retain clean 2D fallback & texture-error banner with status recovery.

**Acceptance Criteria:**
- Zero vertical clipping at `1366×768`, `1920×1080`, and `800×600` minimum window dimensions in both AR RTL and EN LTR.
- All 6 celestial bodies switch smoothly, render textures accurately, and dispose non-active WebGL textures/geometries cleanly.

---

### Phase 3 — Per-Character 3D Facial/Eye & Celestial Visual Calibration
**Target Files:**
- `src/shared/characters/catalog.ts` (update stale header doc from "4 bodies" to "6 celestial companions"; calibrate individual `EyeStyleDefinition` metrics + optional proportions for each of `sun`, `moon`, `earth`, `mars`, `saturn`, `neptune`)
- `src/shared/celestial/eye-system.ts` (refine socket recess/contouring, replace heavy `TorusGeometry` ring silhouette with subtle contoured planetary rim bevel, soften sclera roughness & albedo luminosity so eyes never look like flat glowing stickers, add subtle iris radial tinting/limbal ring, refine key-light-aligned specular highlight & subtle upper lid curvature)
- `src/shared/celestial/body-builder.ts` & `src/shared/celestial/shaders.ts` (character-specific silhouette polish: Sun dynamic corona + plasma limb granulation; Moon high-contrast crater normal/relief lighting + subtle lunar silver rim; Earth crisp landmass/ocean specular balance + drifting translucent clouds; Mars warm ochre dust limb + explicitly labeled synthetic orbital accent; Saturn clean Cassini-style ring translucency & axial tilt; Neptune rich azure atmosphere + subtle storm band rim)
- **Review Helper / Test:** `tests/unit/celestial-engine.test.ts` + deterministic comparison verification across Showroom, Chat Viewport (`compact`), and Desktop Overlay distances.

**Acceptance Criteria:**
- Distinct calibrated eye proportions per body (`eyeScale`, `separationRad`, `elevationRad`, iris/sclera/socket palette) — no identical cookie-cutter values across Moon/Earth/Mars/Neptune.
- Natural surface integration verified without z-fighting, detached sockets, heavy dark rings, or toy-like white discs.

---

### Phase 4 — Wide Safe Autonomous Desktop Patrol & Zero Hover Scaling
**Target Files:**
- `src/shared/celestial/overlay-motion.ts`
- `src/main/ipc/pet-handlers.ts`
- `src/main/windows/pet-window.ts`
- `src/main/storage/preferences-store.ts` & `src/shared/types.ts` (optional user settings with safe backward-compatible defaults: `patrolMode?: 'anchored' | 'wide'`, `patrolRange?: 'compact' | 'balanced' | 'full'`, `patrolSpeed?: 'slow' | 'normal' | 'lively'`, `patrolRestMs?: number`, default `'wide'` / `'balanced'` per approved user direction!)
- `src/pet/main.ts` & `src/renderer/features/settings/CompanionSettings.tsx` & `src/shared/celestial/CelestialSceneEngine.ts`
- `tests/unit/pet-bounds.test.ts`

**Planned Changes:**
1. **Replace Narrow `computeSafePatrolWaypoints`:** Build a deterministic `computeWidePatrolPlan` generating safe multi-zone anchor candidates distributed across the active display's `workArea` (bottom corners, mid/side safe rails, top corners with extra bubble headroom), enforcing safe screen/taskbar margins (`>= 12px`) and avoiding tight clustering (`< 160px` anchor lock removed).
2. **Respect Priorities & Interaction:**
   - Immediate pause on `pointerdown`/drag (`MANUAL_INTERACTION_PRIORITY_MS` grace preserved), plus pause while cursor hovers active speech bubble (`PET_BUBBLE_HOVER` / interaction signal).
   - Expose observable patrol states (`resting | preparing | gliding | arrived | user-dragged | paused`), `"Return Home"` button/command restoring saved anchor, and patrol speed/range/rest controls in `CompanionSettings.tsx` using Phase 1 `Select`.
   - Multi-monitor handling: stay strictly clamped within `screen.getDisplayMatching(bounds).workArea`; handle `display-metrics-changed`/`display-added`/`display-removed` cleanly.
3. **Eliminate Accidental Enlargement:**
   - Fix `CelestialSceneEngine.setCharacter` (`L248`) `introScale` transition so switching/reloading does not shrink/grow unexpectedly unless explicitly flagged (`animateIntro`).
   - Audit `pet-window.ts` DPI/scale handling (`Math.round` coordinates & pass fixed `width`/`height` matching `activeMetrics` only during explicit size changes preserving visual center).
   - Ensure zero `:hover` / `:active` CSS scale transforms exist anywhere on `.celestial-viewport`, `#pet-stage`, or `#pet-canvas` (keep subtle iris gaze & gentle atmospheric rim feedback on hover).

**Acceptance Criteria:**
- Unit tests verify multi-quadrant `workArea` reachability, strict taskbar/screen containment across single/multi-monitor negative rects, immediate drag interruption, mode gating (`focus`/`quiet`/`hidden`/`reducedMotion`), and zero hover window-bounds mutation.

---

### Phase 5 — Voice Pipeline Reliability (STT / TTS Separation, Watchdogs, Arabic Support)
**Target Files:**
- `src/main/voice/service.ts` (`resolveVoiceSynthesisPlan`, optional opt-in cloud neural TTS adapter interface)
- `src/main/voice/tts-windows.ts` (reliable voice discovery, PS process error messages, timeout/stderr capture)
- `src/main/voice/tts-openai-optional.ts` *(NEW — strictly opt-in neural TTS behind explicit setting + OpenAI API key + cost/privacy notice, NEVER auto-enabled without user opt-in and key)*
- `src/renderer/voice/audio-engine.ts` (`waitForBrowserVoices`, stuck-utterance watchdog timer `speechSynthesis`, MediaRecorder `onstop` failsafe timeout, explicit `setSinkId` failure disclosure callback, track cleanup)
- `src/renderer/stores/voice-store.ts` (fix `'windows-sapi'` explicit-selection stripping bug on L394; merge Chromium `speechSynthesis.getVoices()` + SAPI voices into `VoiceSettings`; enrich STT/TTS diagnostics with device ID, byte size, duration, fallback reason, without logging private audio/transcript text; guarantee cleanup of `isRecording`, `isTranscribing`, `isSpeaking`)
- `src/renderer/components/chat/ChatView.tsx` & `src/renderer/features/settings/VoiceSettings.tsx` (strict UI separation between **Mic Capture**, **Speech-to-Text Transcribing**, and **Assistant Speaking** badges; per-message authoring `characterId` attribution preserved when reading history)
- `tests/unit/voice-service.test.ts`

**Acceptance Criteria:**
- STT & TTS diagnostics tested independently across failure modes (no key, denied mic, empty recording, hung `speechSynthesis`, explicit `setSinkId` rejection, barge-in cancel).
- Replaying old messages uses message's `characterId` voice profile even after switching active companion.
- No silent cloud uploads; neural TTS requires explicit toggle + API key + disclosure.

---

### Phase 6 — File Attachment & Document Pipeline Hardening
**Target Files:**
- `src/main/files/document-parser.ts` (normalize ZIP entry paths `replace(/\\/g, '/')` + case-insensitive lookup `word/document.xml` plus headers/footnotes `word/header*.xml`; report corrupt header/CRC errors explicitly instead of silent `continue`; validate PDF `%PDF-` magic header before base64 indexing)
- `src/renderer/stores/document-store.ts` (attach stage-tagged failure info `[validation | ipc-read | parser | pdf-index | persistence]`, retry/remove controls on errored cards without polluting ready attachments; keep ZIP bomb bounds intact; support persisting/restoring `attachedDocs` safely)
- `src/renderer/components/chat/ChatView.tsx` (fix drag-enter/leave counter ref so drag overlay doesn't flicker over child elements; clear display of attachment truncation warnings & unsupported reasons per chip)
- `tests/unit/file-capabilities-and-parsers.test.ts` & `tests/unit/pdf-retrieval-and-memory.test.ts`

**Acceptance Criteria:**
- Repeat tests pass for: selectable PDF, empty-text/scanned PDF (honest Vision OCR gate), DOCX (including backslash/mixed-case ZIP entries & headers), XLSX, PPTX, TXT/MD/CSV, PNG/JPG/WEBP, unsupported binary, >50 MB oversized, and corrupt ZIP/PDF.

---

### Phase 7 — Assistant Capability Completion (Chat, Web Research, Files, Coding, Computer)
**Target Files:**
- **Web Research Tool:** `src/main/tools/web-research-tool.ts` *(NEW)* + `src/main/tools/registry.ts` + `src/main/security/permission-policy.ts`
  - Safe bounded web research (`web_search`, `web_fetch_page`) with HTTPS-only allowlist (SSRF block against localhost / RFC1918 / link-local IPs), user-visible citations (URL, title, fetched timestamp), offline check, configurable search provider/DuckDuckGo/API abstraction — never arbitrary network/browser execution.
- **Coding Workflow:** `src/main/agent/orchestrator.ts` & `src/renderer/features/tasks/TasksView.tsx`
  - Enforce structured coding pattern: read-only inspect (`list_directory` / `search_files` / `read_file`) -> concise plan -> before-after line diff preview in approval UI before `write_file`/`create_file`/`delete_file` -> bounded `run_workspace_command` inside approved roots -> verified summary + one-click rollback trigger.
- **Computer Assistance:** `src/main/computer-use/service.ts` & `src/renderer/features/computer-use/ComputerAssistView.tsx`
  - Harden sensitive-field detection (password inputs, UAC/admin prompts, banking/credential dialogs), enforce previewed target coordinates/UIA control summary before approval, visible active indicator + Pause/Stop/Revoke everywhere.
- **Capability-Aware Router:** `src/main/providers/router.ts` & `src/main/providers/capability-catalog.ts`
  - Enforce capability checks (`web_research` offline guard + tool-call support check; `coding`/`tool_planning` rejects models without `functionCalling`; `vision` checks `capabilities.vision`), returning actionable UI explanation when unavailable.
- **E2E Verification Suite:** `tests/unit/agent-orchestrator.test.ts`, `tests/security/computer-use-safety.test.ts`, new `tests/unit/web-research-and-routing.test.ts`.

---

### Phase 8 — Performance, Security, Accessibility, Documentation & Release QA
**Target Activities:**
- WebGL lifecycle & memory check: repeat character switching in `CelestialSceneEngine` / `OrbitalShowroomEngine` verifying `disposeObjectSubtree` & texture disposal; profile 34ms glide loop CPU footprint.
- Re-run all security suites (`ipc-validator`, `path-guard`, `secure-storage`, `computer-use-safety`, `skills-and-knowledge`, `sync-rls-and-secrets`).
- Reconcile stale docs (`catalog.ts` header, `README.md`, `README.ar.md`, `docs/decisions/*` if needed) without altering product version (`0.1.0`) or installer AppData retention behavior (`deleteAppDataOnUninstall: false`).
- Final verification commands: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run package:dir` (as supported on host).
- Produce `docs/qa/ZACK_AI_REPAIR_TEST_REPORT.md` with exact passing/failing/NOT RUN matrices.

---

## 3. Data Migration & Rollback Plan

1. **Pre-Repair Backup:** Snapshot stored offline at `scratch/appdata-backup/zack-ai-20261204` (`zack-*.json` + `IndexedDB/`).
2. **Backward-Compatible Schema Rules:**
   - `PreferencesStore.mergePetSettings` (`src/main/storage/preferences-store.ts:132`): Any new fields (`patrolMode`, `patrolRange`, `patrolSpeed`, `patrolRestMs`) MUST default gracefully when missing from legacy `zack-preferences.json`. Existing `position`, `petSize`, `activeCharacterId` (`'zack' -> 'earth'`), and `voice` settings remain intact.
   - `VoiceSettings`: New optional neural TTS toggle/voice fields MUST default to disabled (`optIn: false`) so existing local SAPI/Browser configs behave identically until opted in.
   - `Dexie` (`src/renderer/db/database.ts`): Retain `zack-ai-db` v4 compatibility (`attachedDocs`, `conversations`, `messages`, `studyBookmarks`, `studyNotes`). Extend `restoreFromBackupBundle` optionally to handle `attachedDocs` if exported, keeping older bundles valid.
3. **Code Rollback Strategy:**
   - Isolate each Phase into clean cohesive changes verified by tests before moving forward (`git commit` or clean checkpoint per completed phase).
   - File mutations inside user workspaces continue flowing through `RollbackJournal` (`src/main/tools/rollback-journal.ts`).

---

## 4. UI / Visual / Windows Verification Checklist

| Area | Verification Checks |
|---|---|
| **Controls & Popovers** | All 20 selects + ModelPicker open without clipping at `800×600`, `1366×768`, `1920×1080`; keyboard Tab/Arrows/Escape/Enter; RTL mirror positioning |
| **Orbital Showroom** | Hero planet prominence without scroll on `1366×768` & `1920×1080`; all 6 planets + Saturn rings + Sun corona; 2D fallback mode |
| **3D Eyes & Faces** | Side-by-side check of all 6 bodies at Showroom, Chat Strip (`compact`), and Desktop Pet distances; blink, curious, sleepy, concerned, speaking poses |
| **Desktop Patrol Overlay** | Wide `workArea` roaming across bottom/side/top safe zones; taskbar avoidance; drag pause & 25s grace; bubble hover pause; zero scale jump on hover/click; explicit S/M/L center-preserving resize |
| **Voice & Attachments** | AR & EN STT capture/transcribe/cancel; AR & EN TTS playback, character voice retention on old messages, Stop/Barge-in; PDF/DOCX/XLSX/PPTX/TXT/Image/Corrupt/Oversized attachment stages |
| **Assistant Capabilities** | Normal chat + follow-up; Web research query with real URLs/citations; PDF `[Page X]` Q&A; Coding plan + diff preview + workspace tests + rollback; Computer session start/inspect/approve/pause/stop |
| **Accessibility & Security** | Reduced-motion honors pause; WCAG AA contrast; zero leaked secrets in logs/renderer; offline mode honest degradation |
