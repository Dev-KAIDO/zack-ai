# Zack AI — Phased Implementation & Evolution Plan (Snapshot `a11a735`)

- **Authority:** Antigravity Master Prompt (`2026-12-13`), Arabic Detailed Plan, and 7 Uploaded Visual References (`e1d90890`, `94dfac86`, `bb1f257f`, `40b7cc44`, `49961cea`, `3dd0f2a2`, `559b90bb`)
- **Starting Baseline:** `a11a7354fb6a20530c5e0f39662f15bf456d2ff4` (`0.1.0`) — incremental evolution completed with zero schema resets (`zack-ai-db` `v4` preserved; `electron-store` keys backward-compatible).

---

## Phase Gates Status (All Complete — `2026-12-19`)

- **Phase 0 (Completed):** Baseline verification (`npm ci`, `lint`, `typecheck`, `test`, `build`), `%APPDATA%\zack-ai` backup, live Windows Electron reproduction & captures, and baseline docs.
- **Phase 1 — Transparent Desktop Companion & Tray Lifecycle (Completed):** Tray Exit vs close-to-tray lifecycle, pure-white edge contrast with `0` corner alpha, DPI size stabilization on Windows scaling, and invariant hover/click hit-box bounds.
- **Phase 2 — Autonomous Wide Movement (Completed):** Anti-repetition quadrant patrol memory, `25s` manual drag priority cooldown, bubble hover pause, `workArea` boundary enforcement, and movement preview verification.
- **Phase 3 — Orbital Showroom, Instant Texture Readiness & Expressive 3D Eyes (Completed):** Pre-warmed 3D textures (`prewarmCelestialTextures`), non-overlapping orbital depth (`0.42` inward pull + `0.82` elevation), expanded `.orbital-showroom-stage`, and curved 3D eyes across all 6 companions (`sun`, `moon`, `earth`, `mars`, `saturn`, `neptune`).
- **Phase 4 — Space-Glass UI & Starry Calm Alignment (Completed):** Calm Milky Way night sky + frosted glass tokens, sticky tooltip fix, viewport/RTL portal bounds, and conversation/draft/scroll restoration across Settings navigation.
- **Phase 5 — Computer Assistance Directly Inside Chat (Completed):** Excluded Zack windows from capture sources, added `Inspect once` & `Start temporary observation` inline Chat controls, redacted UIA passwords, blocked dangerous targets (`UAC`), and purged transient capture buffers on stop/expiry.
- **Phase 6 — Unified Files & Contextual PDF Workflow (Completed):** Unified Attachment workflow (`ChatAttachmentsBar.tsx`), Supported Formats `<Dialog>`, stage-tagged parser diagnostics, DOCX/UTF-8 BOM fixes, and `pdfjs-dist/legacy/build` runtime fix restoring PDF rendering on Chromium 134 / Electron 35.
- **Phase 7 — Assistant Capabilities & Voice Reliability (Completed):** Untrusted web delimiters (`<untrusted_web_results>` / `<untrusted_web_page>`), partial reply preservation on `cancelStream()`, async `speakText` race cancellation, `MediaRecorder` error track cleanup, loud browser speech-idle diagnostics, device hot-plug hooks, and explicit OpenAI Neural TTS opt-in notices.
- **Phase 8 — Regression, Verification, Docs & Packaging (Completed):** Fixed compact `1024×640` / `150% DPI` welcome hero fitting, validated `100%` / `125%` / `150%` DPI matrix, sleep/wake recovery, cross-restart persistence, IPC sender validation (`103/103` guarded), compiled `release/win-unpacked/Zack AI.exe` & `release/Zack AI Setup 0.1.0.exe`, and finalized `CHANGELOG.md`, `TEST_EVIDENCE.md`, and `KNOWN_LIMITATIONS.md`.
