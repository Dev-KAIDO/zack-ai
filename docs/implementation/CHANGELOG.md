# Zack AI — Implementation Changelog (Phases 0–8)

This document summarizes all verified incremental changes executed from baseline commit `a11a7354fb6a20530c5e0f39662f15bf456d2ff4` (`version: 0.1.0`) through Phase 8 (`2026-12-19`). See also root [CHANGELOG.md](../../CHANGELOG.md).

## Phase 0 — Baseline, Backup & Live Reproduction
- Mirrored `%APPDATA%\zack-ai` cleanly (`80` files) to `scratch/phase0-a11a735-backup/zack-ai` without altering database schemas (`zack-ai-db` v4) or DPAPI secrets.
- Reproduced baseline behavior on Windows (`ELECTRON_RUN_AS_NODE` cleared), establishing initial metrics and `before` captures ([BASELINE_REPORT.md](./BASELINE_REPORT.md)).

## Phases 1–2 — Transparent Companion Overlay, DPI Stability & Wide Patrol
- **Files:** `src/main/windows/main-window.ts`, `src/main/tray/tray.ts`, `src/main/windows/pet-window.ts`, `src/main/ipc/pet-handlers.ts`, `src/pet/main.ts`, `src/shared/celestial/overlay-motion.ts`, `src/renderer/features/settings/CompanionSettings.tsx`, `tests/unit/pet-bounds.test.ts`
- Confirmed Tray close-to-hide vs Exit shutdown semantics, pure white wallpaper edge visibility with zero corner alpha, DPI integer coordinate stabilization eliminating `340×360` <-> `338×358` size oscillation, quadrant anti-repetition memory, `25s` manual drag priority, and strict `workArea` clamping (`9/9` unit tests + live Windows verification).

## Phase 3 — Orbital Showroom, Pre-Warmed 3D Textures & Expressive 3D Eyes
- **Files:** `src/shared/celestial/{eye-system.ts,body-builder.ts,OrbitalShowroomEngine.ts,orbital-math.ts,index.ts}`, `src/shared/characters/catalog.ts`, `src/renderer/celestial/texture-manifest.ts`, `src/renderer/features/characters/CharactersView.tsx`, `tests/unit/celestial-engine.test.ts`
- Eliminated cold un-textured spheres via `prewarmCelestialTextures`, tuned orbital rear separation (`0.42` inward pull + `0.82` elevation) preventing sibling occlusion, expanded `.orbital-showroom-stage`, and contoured legible iris/cornea geometry across all 6 companions (`sun`, `moon`, `earth`, `mars`, `saturn`, `neptune`).

## Phase 4 — Deep-Space Milky Way UI, Glass Hierarchy & Overlays
- **Files:** `src/renderer/styles/{tokens.css,globals.css}`, `src/renderer/components/ui/{ui-primitives.css,Tooltip.tsx}`, `src/renderer/App.tsx`, `tests/unit/ui-overlay-positioning.test.ts`
- Delivered calm Milky Way backdrop + frosted glass hierarchy (`base`/`elevated`/`floating`/`modal`), keyboard-only tooltip gating fixing sticky hover overlays, viewport/RTL-safe portals (`OverlayPortal`), and exact Chat scroll/draft preservation across Settings round-trips.

## Phase 5 — Computer Assistance Embedded Inside Chat
- **Files:** `src/main/computer-use/{screen-capture.ts,ui-automation.ts,automation-adapter.ts,service.ts}`, `src/main/ipc/computer-handlers.ts`, `src/preload/main-preload.ts`, `src/shared/{types.ts,constants/ipc-channels.ts}`, `src/renderer/stores/{computer-store.ts,chat-store.ts}`, `src/renderer/components/chat/{ChatView.tsx,ChatScreenBar.tsx,ScreenAssistPickerModal.tsx}`, `src/renderer/features/computer-use/ComputerAssistView.tsx`, `tests/security/computer-use-safety.test.ts`
- Excluded Zack's own `BrowserWindow`s from desktop pickers, redacted UIA password fields (`automationId`), added high-risk window blocking (`classifyComputerActionRisk`), cleared transient capture buffers on stop/expiry, and added in-Chat one-time capture & timed observation controls.

## Phase 6 — Unified File Ingestion & PDF Study Experience
- **Files:** `src/shared/files/capability-registry.ts`, `src/main/files/document-parser.ts`, `src/main/ipc/docs-handlers.ts`, `src/renderer/stores/document-store.ts`, `src/renderer/components/chat/{ChatAttachmentsBar.tsx,ChatView.tsx}`, `src/renderer/features/documents/StudyView.tsx`, `tests/unit/file-capabilities-and-parsers.test.ts`
- Unified File/PDF attachment entry, surfaced contextual post-drop actions and Supported Formats modal, added DOCX table formatting and UTF-8 BOM stripping, and migrated to `pdfjs-dist/legacy/build` fixing the Electron 35 / Chromium 134 `Uint8Array.prototype.toHex` crash.

## Phase 7 — Real Assistant Capabilities & Voice Reliability
- **Files:** `src/main/tools/web-research-tool.ts`, `src/renderer/stores/{chat-store.ts,voice-store.ts}`, `src/renderer/voice/audio-engine.ts`, `src/renderer/features/settings/VoiceSettings.tsx`, `src/renderer/i18n/locales/{ar.ts,en.ts}`, `tests/unit/voice-service.test.ts`, `tests/integration/assistant-capabilities-e2e.test.ts`
- Enforced `<untrusted_web_results>` / `<untrusted_web_page>` prompt-injection isolation + closing-tag breakout escaping, preserved partial streamed assistant replies on `cancelStream()`, added `activeSpeakGeneration` async race cancellation, stopped `MediaRecorder` tracks on init errors, raised explicit Chromium speech errors instead of silent resets, handled `devicechange`/`voiceschanged`, separated unavailable cloud voices from local missing-Arabic notices, and added inline OpenAI opt-in warnings.

## Phase 8 — Multi-DPI Regression, Packaging & Final Docs
- **Files:** `src/renderer/styles/globals.css`, `docs/implementation/{CHANGELOG.md,PHASE_PLAN.md,KNOWN_LIMITATIONS.md,TEST_EVIDENCE.md}`, `CHANGELOG.md`
- Added `@media (max-height: 690px)` responsive hero scaling eliminating compact `1024×640` / `150% DPI` CTA clipping, verified `100%` / `125%` / `150%` scaling + `suspend`/`resume` + close-to-tray + cross-restart persistence, rebuilt `release/win-unpacked/Zack AI.exe` & `release/Zack AI Setup 0.1.0.exe`, and finalized release documentation.
