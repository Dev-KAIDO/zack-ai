# Zack AI — Repair & Capability Completion QA Report

- **Date:** 2026-12-04
- **App Version:** `0.1.0` (preserved; `deleteAppDataOnUninstall: false` preserved)
- **Baseline Snapshot Backup:** Saved offline in session scratch directory (`appdata-backup/zack-ai-20261204`) before source modifications.
- **Target Scope:** Phases 0–8 repair across shared glass overlay primitives (`OverlayPortal`, `Select`, `Combobox`, `Popover`, `Tooltip`, `Dialog`), responsive Orbital Showroom, 3D facial/planetary calibration + uniform 6-body eye comparison modal across all 6 companions (`sun`, `moon`, `earth`, `mars`, `saturn`, `neptune`), bounded wide `workArea` patrol with live `PatrolMotionState` & `patrolRestMs`, STT/TTS pipeline reliability & optional neural TTS gating, multi-format attachment hardening with stage errors & retry, full 5-scenario assistant capabilities, real Electron UI screenshot inspection, and Windows packaging QA.

---

## 1. Automated Verification Commands (Latest Run After All Source Edits)

| Check | Command | Exit Code | Verified Scope & Result |
| :--- | :--- | :---: | :--- |
| Native `<select>` Audit | `rg -n "<select" src/renderer/` | `0` | **0 live `<select>` controls** in renderer (only doc comment match in `ModelPicker.tsx:4`) |
| Static Lint | `npm run lint` (`eslint src/`) | `0` | Passed cleanly across `src/` |
| TypeScript Check | `npm run typecheck` (`tsc --noEmit`) | `0` | Passed cleanly with zero type errors |
| Production Bundle | `npm run build` (`electron-vite build`) | `0` | Built main (`1,037.38 kB`), preloads (`2.70 kB`, `16.32 kB`), renderer + pet + textures + `pdf.worker.min` in `6.43s` |
| Automated Test Suite | `npm test` (`vitest run`) | `0` | **29 / 29 test files passed · 132 / 132 tests passed** (`7.59s`, zero skipped) |
| Live Electron Screenshots | `capturePage()` across main (`1366×768` at 1.25× Windows DPI) & pet (`420×445`) | `0` | **7 real production screenshots** captured in `docs/qa/captures/` and visually verified |
| Default Packaged Dir | `npm run package:dir` (`electron-builder --win --dir`) | `0` | **Passed:** packaged `release\win-unpacked\Zack AI.exe` with resource/icon editing via `winCodeSign-2.6.0` (Developer Mode enabled) |
| Windows NSIS Installer | `npm run package` (`electron-builder --win`) | `0` | **Passed:** built `release\Zack AI Setup 0.1.0.exe` (`114,698,800` bytes), `.blockmap` (`120,081` bytes), and `latest.yml` (`343` bytes) with `warningsAsErrors: true` (`signatures` skipped since no CSC cert configured) |

---

## 2. Test Suite Coverage Summary (`29 Files · 132 Tests`)

- **Security Suites (`6 files · 27 tests`):**
  - `tests/security/ipc-validator.test.ts` (4) · `secure-storage.test.ts` (4) · `path-guard.test.ts` (5) · `skills-and-knowledge.test.ts` (5) · `sync-rls-and-secrets.test.ts` (3)
  - `tests/security/computer-use-safety.test.ts` (6 — UIA password redaction + UAC, Windows Security, Credential Manager, and checkout/payment target blocks)
- **Unit Suites (`20 files · 96 tests`):**
  - `tests/unit/ui-overlay-positioning.test.ts` (4 — viewport clamping, top 46px titlebar clearance, edge flip, RTL mirroring)
  - `tests/unit/celestial-engine.test.ts` (7 — 6 companion `EyeStyleDefinition` profiles, recessed eye rig builds, disposal/guards)
  - `tests/unit/pet-bounds.test.ts` (7 — wide `workArea` patrol zones, exclusion-zone filtering, monitor disconnect/resolution shrink re-clamping, fixed preset dimensions & glide timing, interaction/mode priority)
  - `tests/unit/voice-service.test.ts` (8 — character voice overrides, speed/pitch scaling, `cloudTtsOptIn` gating for OpenAI neural TTS, SAPI fallback reporting)
  - `tests/unit/file-capabilities-and-parsers.test.ts` (5 — OOXML path normalization, PDF/DOCX/XLSX/PPTX/MD/CSV parsing, corrupt ZIP / magic-header `failureStage`, empty-text scanned PDF tracking, oversized file rejection)
  - `tests/unit/web-research-and-routing.test.ts` (4 — SSRF private/loopback/metadata IP & DNS rebinding blocks, DDG HTML citation parser, `web_search` / `web_fetch_page` tool registration, offline `web_research` block & manual `requireTools` fallback/rejection)
  - `tests/unit/agent-orchestrator.test.ts` (7 — bounded agent step loop, command runner default-off/allowlist, compact `- / +` line diff preview in `writeFileTool.preview`, replan/verify/rollback)
  - Plus `provider-registry` (4), `adapters-and-ollama` (5), `model-router` (4), `rollback-journal` (3), `observation-session` (3), `characters-and-study` (4), `memory-service` (5), `sync-engine` (4), `preferences-store` (4), `i18n-locales` (3 — strict EN/AR key parity), `pdf-retrieval-and-memory` (4), `installer-and-release` (5), `phase1-correctness` (6).
- **Integration & E2E (`3 files · 9 tests`):**
  - `tests/integration/hardening-and-recovery.test.ts` (3)
  - `tests/integration/assistant-capabilities-e2e.test.ts` (5 — end-to-end verification of all 5 required capabilities: Chat + speaker attribution, Web Research SSRF + HTTPS citations, PDF `%PDF-` + page-cited Q&A, Coding read -> diff preview -> approval -> bounded `workspace_command` -> rollback, and Computer Assistance session -> password redaction -> UAC block -> verified action -> pause/stop)
  - `tests/e2e/electron-startup.e2e.test.ts` (1 · `6670ms` — real compiled Electron main & pet startup, IPC registration, and clean shutdown).

---

## 3. Captured Electron Production Screenshots (`1366×768` at 1.25× DPI)

All screenshots were captured directly from the built `dist-electron/` + `dist/` Electron bundle via `BrowserWindow.webContents.capturePage()`:

- [`01-chat-workspace-1366x768.png`](captures/01-chat-workspace-1366x768.png) — Main RTL workspace, integrated Earth 3D viewport, header controls, and unobstructed bottom composer.
- [`02-model-picker-portal.png`](captures/02-model-picker-portal.png) — `ModelPicker` anchored in `OverlayPortal` beneath trigger with frosted glass depth and zero overlap on composer controls.
- [`03-tools-popover-portal.png`](captures/03-tools-popover-portal.png) — Composer Tools `Popover` (`OverlayPortal`) opening upward without clipping, exposing Local Knowledge RAG and Live HTTPS Web Search toggles.
- [`04-orbital-showroom-1366x768.png`](captures/04-orbital-showroom-1366x768.png) — Responsive Orbital Showroom hero view with flanking companions, unclipped 6-tab dock strip (`الأرض (Earth) ✓`), and collapsible details deck with zero forced page scroll.
- [`05-compare-6-companions-dialog.png`](captures/05-compare-6-companions-dialog.png) — Phase 3.3 `Dialog` showing all 6 companions (`Earth`, `Moon`, `Sun`, `Neptune`, `Saturn`, `Mars`) side-by-side at uniform camera framing & expression controls.
- [`06-companion-settings-patrol.png`](captures/06-companion-settings-patrol.png) — `CompanionSettings` showing `patrolRange`, `patrolSpeed`, aligned `patrolRestMs` (`7s` default), and live `PatrolMotionState` readout (`resting`).
- [`07-desktop-pet-overlay.png`](captures/07-desktop-pet-overlay.png) — Standalone transparent Electron desktop pet overlay window.

> [!NOTE]
> Visual inspection caught and verified fixes for two real defects between capture passes: (1) aligning `CompanionSettings` `patrolRestMs` options to `DEFAULT_PATROL_REST_MS = 7000` (fixing ellipsis truncation) and (2) replacing the wide active pill inside the narrow 6-tab orbital dock with a compact `✓` badge so labels remain unclipped at `1366×768`.

---

## 4. Remaining Hardware, Network & Host-Privilege `NOT RUN` Items

| Area | Status | Reason / Verification Needed |
| :--- | :---: | :--- |
| **Live Microphone & Physical Speaker Audibility** | `NOT RUN` | STT/TTS pipelines, watchdogs, character attribution on messages, and `cloudTtsOptIn` gating passed Vitest (`8/8`); live microphone recording, Windows SAPI Arabic pronunciation quality, and hardware output switching require physical audio hardware + API key. |
| **Live External Internet Query (`html.duckduckgo.com`)** | `NOT RUN` | SSRF blocks, DDG HTML parser, metadata extraction, and offline failure notice passed (`4/4` mocked/DNS-checked); live external DNS resolution was offline in this CLI sandbox (`ENOTFOUND`). |
| **Manual Multi-Monitor Drag & Taskbar Hover Check** | `Partial` | Headless/E2E multi-monitor disconnect clamping, exclusion zones, fixed bounds, and `07-desktop-pet-overlay.png` passed; live mouse dragging across physical multi-monitor edges & DPI changes should be verified interactively on Windows desktop. |
| **Interactive NSIS Install / Update / Uninstall UI Check** | `NOT RUN` | `npm run package` compiled and verified `release\Zack AI Setup 0.1.0.exe` cleanly (`exit code 0`); interactive Windows wizard click-through, update upgrade, and uninstall retention of `%APPDATA%\zack-ai` require manual execution on Windows desktop. |
