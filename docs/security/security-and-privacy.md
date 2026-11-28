# Zack AI — Security, Privacy & Recovery Guide

## 1. Electron Security Boundaries
- **Renderer isolation:** `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true` are enforced on both the Main Window and Pet Overlay Window (`src/main/windows/main-window.ts`, `src/main/windows/pet-window.ts`).
- **Preload Allowlist:** Renderers only access explicit typed methods on `window.electronAPI` and `window.petAPI` exposed via `contextBridge` — never Node primitives (`fs`, `child_process`) or raw provider credentials.
- **IPC Validation:** Every `ipcMain` listener verifies sender origin (`validateSender`) and validates payloads before running Main Process operations.
- **Navigation Hardening & CSP:** Both HTML entry points enforce strict Content Security Policy headers (`connect-src 'self'`), block in-app external navigation, and deny untrusted `window.open` targets (`hardenWindowNavigation`).

## 2. Credentials & Local vs Cloud Data Boundaries
- **OS Credential Storage (`safeStorage`):** AI provider keys (Gemini, OpenAI, Anthropic) and Supabase session tokens / public `anon` keys are encrypted using OS DPAPI via Electron `safeStorage` inside the Main Process (`zack-secrets`) and never exposed to renderers, backups, or crash logs.
- **Honest Scope:** `safeStorage` protects stored secrets, while local conversations and IndexedDB bookmarks/notes (`zack-ai-db`) live unencrypted in Chromium IndexedDB on the user's Windows profile.
- **No `service_role` in Client:** Supabase `service_role` JWTs are explicitly rejected (`assertNotServiceRoleJwt`), and all cloud tables (`supabase/migrations/0001_initial_sync_schema.sql`) enforce strict Row-Level Security (`auth.uid() = user_id`).
- **Crash Reports:** Optional local crash dumps (`crash-reporter.ts`) run regex scrubbing to redact `AIza...`, `sk-...`, `Bearer ...`, private keys, and passwords before writing JSON reports locally; nothing is uploaded automatically.

## 3. Agent & Computer Assistance Safety
- **Approved Directories Only:** File tools canonicalize paths via `fs.realpathSync`, resolve symlinks/junctions, reject UNC/reserved Windows device paths, and fail outside approved roots (`path-guard.ts`).
- **Risk-Tiered Approvals & Rollback:** Write, overwrite, move, delete, and app-launch operations require explicit approval previews and record reversible operations in `RollbackJournal`.
- **Bounded Screen Observation:** Screen/window capture is off by default, requires an explicit user trigger or time-bounded session with a persistent Stop banner, redacts UI Automation password fields, and blocks automation targeting password controls.
- **Untrusted Skills & Knowledge Separation:** Skills are isolated inside `<UNTRUSTED_SKILL_DATA>` boundaries and intersected with the central tool allowlist; local folder indexes stay strictly separated from personal memories.

## 4. Recovery & Update Delivery
- **Interrupted Tasks:** Agent tasks interrupted during unexpected shutdowns recover cleanly on startup to `interrupted` state rather than silently re-running risky steps.
- **Display & Sleep Recovery:** Monitor connect/disconnect, DPI scaling changes, and Windows sleep/resume re-clamp the pet overlay into valid screen work areas and safely pause screen capture sessions.
- **Updates (`AppUpdaterService`):** Updates do not force automatic restarts (`autoDownload = false`, `autoInstallOnAppQuit = false`); users trigger checks/downloads explicitly in **Settings → Privacy, Sync & Health**. If an issue occurs, users can export a secret-free JSON backup before updating and restore cleanly on a previous installer release.
