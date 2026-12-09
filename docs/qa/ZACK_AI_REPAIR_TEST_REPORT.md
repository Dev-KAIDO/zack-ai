# Zack AI — Repair & Visual Polish QA Report

- **Date:** 2026-12-06
- **App Version:** `0.1.0` (preserved; `deleteAppDataOnUninstall: false` preserved)
- **Baseline Snapshot Backup:** Saved offline in session scratch directory (`appdata-backup/zack-ai-20261205`, 75 files) before modifying source files.
- **Target Scope:** Phases 0–8 repair pass on Zack AI covering: unified layered deep-space nebula backdrop & smoky translucent glass system (`tokens.css`, `globals.css`, `ui-primitives.css`, `App.tsx`); borderless transparent chat hero companion & 2D fallback (`CelestialViewport.tsx`, `ChatView.tsx`); persistent `Back to Chat` / `المحادثة` navigation preserving active conversation, composer draft, and open contextual drawer (`SettingsView.tsx`, `Sidebar.tsx`, `CharactersView.tsx`, `chat-store.ts`); provider-specific API key placeholders (`ApiKeySettings.tsx`, `en.ts`, `ar.ts`) with clean RTL/LTR bidi handling; stage-responsive Orbital Showroom camera framing, observatory orbital tracks/ticks, restrained corner HUD telemetry pills, click-only dock focus, & deferred cloud alpha initialization (`orbital-math.ts`, `OrbitalShowroomEngine.ts`, `OrbitalShowroom.tsx`, `body-builder.ts`); organic recessed pigment-integrated celestial eyes across all 6 bodies & single-context `CelestialComparisonEngine` (`eye-system.ts`, `catalog.ts`, `CelestialComparisonEngine.ts`, `CelestialComparisonGrid.tsx`); Windows fractional-DPI-tolerant `setPosition` patrol movement & explicit `Preview movement` / `اختبار الحركة` control (`pet-handlers.ts`, `CompanionSettings.tsx`); CSP `media-src 'self' blob:` audio fix, active output target indicator, & single-settlement WAV error guard (`src/renderer/index.html`, `audio-engine.ts`, `VoiceSettings.tsx`); multi-resolution QA (`1280×720`, `1366×768`, emulated `1600×900` / `1920×1080`); and Windows NSIS/dir packaging.

---

## 1. Automated Verification Commands (Latest Pass)

| Check | Command | Exit Code | Verified Scope & Result |
| :--- | :--- | :---: | :--- |
| Native `<select>` Audit | `rg -n "<select" src/renderer/` | `0` | **0 live `<select>` controls** in renderer (custom frosted `Select` / `Combobox` primitives used throughout) |
| Static Lint | `npm run lint` (`eslint src/`) | `0` | Passed cleanly across `src/` (0 errors, 0 warnings) |
| TypeScript Check | `npm run typecheck` (`tsc --noEmit`) | `0` | Passed cleanly with zero type errors |
| Production Bundle | `npm run build` (`electron-vite build`) | `0` | Built main (`1,039.04 kB`), preloads (`2.70 kB`, `16.45 kB`), renderer + pet + textures + `pdf.worker.min` in `13.25s` |
| Automated Test Suite | `npm test` (`vitest run`) | `0` | **29 / 29 test files passed · 135 / 135 tests passed** (`8.66s`, zero skipped) |
| Live Electron Multi-Res QA | Native `1280×720` & `1366×768` (`1.25×` DPI) + Device-Emulated `1600×900` & `1920×1080` | `0` | `docOverflow: false`, `composerVisible: true`, `stageVisible: true`, `clippedTabs: 0` across all 6 tested viewport states |
| Live Electron Voice Probe | Windows SAPI (`en`) + Browser Fallback (`ar`) inside built Electron | `0` | English SAPI synthesized `269,220 B` WAV (`Microsoft David Desktop`) and started playback with zero `MEDIA_ELEMENT_ERROR` after `media-src 'self' blob:` CSP fix; Arabic honestly reported missing local OneCore/SAPI Arabic voice |
| Live Electron Pet Preview | `IPC.PET_PREVIEW_MOVEMENT` glide probe | `0` | Desktop pet glided `341px` (`(1176, 216)` -> `(900, 16)`) cleanly within `workArea` and snapped/maintained preset bounds |
| Default Packaged Dir | `npm run package:dir` (`electron-builder --win --dir`) | `0` | Packaged `release\win-unpacked\Zack AI.exe` cleanly |
| Windows NSIS Installer | `npm run package` (`electron-builder --win`) | `0` | Built `release\Zack AI Setup 0.1.0.exe` (`114,703,892` bytes), `.blockmap` (`119,898` bytes), and `latest.yml` (`343` bytes) |

---

## 2. Test Suite Coverage Summary (`29 Files · 135 Tests`)

- **Security Suites (`6 files · 27 tests`):**
  - `tests/security/ipc-validator.test.ts` (4) · `secure-storage.test.ts` (4) · `path-guard.test.ts` (5) · `skills-and-knowledge.test.ts` (5) · `sync-rls-and-secrets.test.ts` (3)
  - `tests/security/computer-use-safety.test.ts` (6 — UIA password redaction + UAC, Windows Security, Credential Manager, and checkout/payment target blocks)
- **Unit Suites (`20 files · 99 tests`):**
  - `tests/unit/ui-overlay-positioning.test.ts` (4 — viewport clamping, top 46px titlebar clearance, edge flip, RTL mirroring)
  - `tests/unit/celestial-engine.test.ts` (8 — 6 companion organic eye calibrations, stage-responsive `computeOrbitalCameraFraming`, single-context `CelestialComparisonEngine` + fallback/disposal, WebGL disposal guards)
  - `tests/unit/pet-bounds.test.ts` (8 — wide `workArea` patrol zones, exclusion-zone filtering, monitor disconnect/resolution shrink re-clamping, DPI-tolerant `movePetWindowSafely` using `setPosition` & deduplicated integer coords, fixed preset dimensions & glide timing, interaction/mode priority)
  - `tests/unit/voice-service.test.ts` (9 — character voice overrides, speed/pitch scaling, `cloudTtsOptIn` gating for OpenAI neural TTS, SAPI fallback reporting, single-error WAV playback settlement)
  - `tests/unit/file-capabilities-and-parsers.test.ts` (5 — OOXML path normalization, PDF/DOCX/XLSX/PPTX/MD/CSV parsing, corrupt ZIP / magic-header `failureStage`, empty-text scanned PDF tracking, oversized file rejection)
  - `tests/unit/web-research-and-routing.test.ts` (4 — SSRF private/loopback/metadata IP & DNS rebinding blocks, DDG HTML citation parser, `web_search` / `web_fetch_page` tool registration, offline `web_research` block & manual `requireTools` fallback/rejection)
  - `tests/unit/agent-orchestrator.test.ts` (7 — bounded agent step loop, command runner default-off/allowlist, compact `- / +` line diff preview in `writeFileTool.preview`, replan/verify/rollback)
  - Plus `provider-registry` (4), `adapters-and-ollama` (5), `model-router` (4), `rollback-journal` (3), `observation-session` (3), `characters-and-study` (4), `memory-service` (5), `sync-engine` (4), `preferences-store` (4), `i18n-locales` (3 — strict EN/AR key parity), `pdf-retrieval-and-memory` (4), `installer-and-release` (5), `phase1-correctness` (6).
- **Integration & E2E (`3 files · 9 tests`):**
  - `tests/integration/hardening-and-recovery.test.ts` (3 — diagnostics, IPC channel uniqueness, strict CSP including `media-src 'self' blob:` & window isolation checks)
  - `tests/integration/assistant-capabilities-e2e.test.ts` (5 — end-to-end verification of Chat + speaker attribution, Web Research SSRF + HTTPS citations, PDF `%PDF-` + page-cited Q&A, Coding read -> diff preview -> approval -> bounded `workspace_command` -> rollback, and Computer Assistance session -> password redaction -> UAC block -> verified action -> pause/stop)
  - `tests/e2e/electron-startup.e2e.test.ts` (1 — real compiled Electron main & pet startup, IPC registration, and clean shutdown).

---

## 3. Captured Electron Production Screenshots (`docs/qa/captures/`)

All canonical captures were rendered directly from the compiled production bundle (`dist-electron/` + `dist/`) via `BrowserWindow.webContents.capturePage()` at `1366×768` (`1.25×` Windows DPI):

- [`01-chat-workspace-1366x768.png`](captures/01-chat-workspace-1366x768.png) — Unified deep-space nebula backdrop, frosted translucent surfaces, floating borderless Earth hero with organic recessed eyes, persistent `Chat` nav button, and unobstructed composer.
- [`02-model-picker-portal.png`](captures/02-model-picker-portal.png) — `ModelPicker` anchored in `OverlayPortal` with smoky translucent glass backdrop and clear contrast.
- [`03-tools-popover-portal.png`](captures/03-tools-popover-portal.png) — Composer Tools `Popover` opening upward cleanly over frosted glass, exposing attachments, Local Knowledge RAG, Live HTTPS Web Search, Study, Tasks, and Screen Assist.
- [`04-orbital-showroom-1366x768.png`](captures/04-orbital-showroom-1366x768.png) — Stage-responsive Orbital Showroom with full unclipped foreground Earth, flanking Moon/Mars, observatory track guides, restrained corner HUD telemetry pills, click-only dock strip, and compact collapsible details deck.
- [`05-compare-6-companions-dialog.png`](captures/05-compare-6-companions-dialog.png) — Single-context `CelestialComparisonEngine` rendering all 6 textured companions (`Earth`, `Moon`, `Sun`, `Neptune`, `Saturn`, `Mars`) side-by-side with recessed pigment-integrated eyes at uniform camera framing & lighting.
- [`06-companion-settings-patrol.png`](captures/06-companion-settings-patrol.png) — `CompanionSettings` showing `Preview movement` (`اختبار الحركة`), live patrol state badge (`يتنقّل عبر الشاشة`), and balanced scrollbar margin.
- [`07-desktop-pet-overlay.png`](captures/07-desktop-pet-overlay.png) — Standalone transparent Electron desktop companion overlay (`420×445` at `1.25×` DPI) with proportioned recessed eyes.
- [`08-settings-back-to-chat-1366x768.png`](captures/08-settings-back-to-chat-1366x768.png) — Provider Settings displaying prominent `Back to Chat` (`العودة إلى المحادثة`) navigation action and provider-specific API key hints (`AIza...`, `sk-...`, `sk-ant-...`).

> [!NOTE]
> Multi-resolution responsive checks also inspected real captures at native `1280×720` (`workArea`-safe) plus device-emulated `1600×900` and `1920×1080` logical viewports (emulated because this host monitor work area is `1536×824` DIPs at `1.25×` Windows scaling). Live verification caught and resolved multiple real bugs during the pass: seven simultaneous WebGL contexts causing `GPU state invalid` in the Compare modal (replaced with single-context `CelestialComparisonEngine`), pre-texture white diffuse wash in Showroom (`primaryColor` & `opacity: 0` clouds before load), Windows fractional DPI `±3px` rounding creeping out of `setPosition` (`±4px` tolerance), and renderer CSP blocking `WindowsSapiTTSProvider` WAV `blob:` audio (`media-src 'self' blob:;`).

---

## 4. Remaining Hardware, Network & Host-Privilege `NOT RUN` Items

| Area | Status | Reason / Verification Needed |
| :--- | :---: | :--- |
| **Live Cloud LLM & Live Mic Transcription** | `NOT RUN` | Offline unit/integration suites and live Electron UI flows passed; live cloud model replies (Gemini / OpenAI / Anthropic) and real hardware microphone STT capture require user API keys, physical mic speech, and external network connectivity. |
| **OS Arabic Speech Pack Audibility** | `NOT RUN` | Windows SAPI English offline WAV (`Microsoft David Desktop`, `269,220 B`) synthesized and played back cleanly in Electron; Arabic offline speech requires installing a Windows Arabic Speech voice pack or enabling optional OpenAI Cloud TTS (`en-US` only present on this machine). |
| **Live External Internet Query (`html.duckduckgo.com`)** | `NOT RUN` | SSRF guards, offline gate, and HTML parser passed offline Vitest checks; live public internet query routing requires external DNS/HTTPS connectivity. |
| **Manual Multi-Monitor Drag & Physical DPI Change** | `Partial` | Single-monitor `1.25×` DPI clamping, `movePetWindowSafely` unit tests, and live `Preview movement` glide (`341px`) passed; interactive cursor dragging across physical multi-monitor monitor seams requires dual hardware displays. |
| **Interactive NSIS Install / Update / Uninstall UI Click-Through** | `NOT RUN` | `npm run package:dir` and `npm run package` compiled `release\Zack AI Setup 0.1.0.exe` cleanly; interactive Windows UAC/wizard click-through, upgrade migration, and uninstall retention of `%APPDATA%\zack-ai` require manual execution on Windows desktop. |
