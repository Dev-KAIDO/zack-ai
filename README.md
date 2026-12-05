<div align="center">

<a href="#-solar-system-companion-cast">
  <img src="docs/assets/hero-banner.jpg" alt="Zack AI — Interactive Windows Desktop AI Companion" width="100%" />
</a>

<br /><br />

<img src="docs/assets/typing-subtitle.svg" alt="Local-First Desktop AI • AR/EN Bilingual • Three.js 3D Solar Cast • Bounded Agent" width="880" />

<br /><br />

<!-- Language Switcher -->
<p>
  <a href="README.md"><img src="https://img.shields.io/badge/Language-🇺🇸_English-4f8cff?style=for-the-badge" alt="English README" /></a>
  <a href="README.ar.md"><img src="https://img.shields.io/badge/اللغة-🇸🇦_العربية-ffd700?style=for-the-badge&labelColor=0d1033" alt="Arabic README" /></a>
</p>

<!-- Core Project Badges -->
<p>
  <img src="https://img.shields.io/badge/Version-0.1.0-4f8cff?style=flat-square&logo=semanticrelease&logoColor=white" alt="Version 0.1.0" />
  <img src="https://img.shields.io/badge/Platform-Windows_10_%2F_11-0078D6?style=flat-square&logo=windows&logoColor=white" alt="Windows 10/11" />
  <img src="https://img.shields.io/badge/Electron-35.0-47848F?style=flat-square&logo=electron&logoColor=white" alt="Electron 35" />
  <img src="https://img.shields.io/badge/React-19.0-61DAFB?style=flat-square&logo=react&logoColor=0a0a1a" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5.7" />
  <img src="https://img.shields.io/badge/Three.js-0.187-ffffff?style=flat-square&logo=threedotjs&logoColor=black" alt="Three.js 0.187" />
  <img src="docs/assets/vitest-badge" alt="" style="display:none" /><img src="https://img.shields.io/badge/Vitest-132_Passing_%2829_Suites%29-6E9F18?style=flat-square&logo=vitest&logoColor=white" alt="Vitest 132 Passing" />
  <img src="https://img.shields.io/badge/License-MIT-ffd700?style=flat-square" alt="MIT License" />
</p>

<!-- Quick Anchor Navigation -->
<p>
  <a href="#-solar-system-companion-cast"><b>🪐 Solar Cast</b></a> •
  <a href="#-core-capabilities"><b>✨ Capabilities</b></a> •
  <a href="#-architecture--security"><b>🏗️ Architecture</b></a> •
  <a href="#-quick-start"><b>🚀 Quick Start</b></a> •
  <a href="#-verification--scripts"><b>🧪 Verification</b></a> •
  <a href="#-documentation-hub"><b>📚 Docs</b></a>
</p>

</div>

<p align="center">
  <img src="docs/assets/orbit-divider.svg" alt="" width="100%" />
</p>

> [!NOTE]
> **Local-First by Design:** Zack AI runs **100% locally without requiring any account or sign-in**. Conversations, bookmarks, and study notes stay on your machine, provider API keys never leave the Electron Main Process (`safeStorage`), and optional cloud sync or screen/agent actions remain strictly opt-in.

**Zack AI** is a bilingual (**Arabic / English**, full **RTL / LTR**) interactive desktop AI companion for Windows built with **Electron**, **React**, **TypeScript**, and **Three.js**. It pairs a unified **true 3D** celestial companion stage and always-on-top desktop overlay with multi-provider AI routing, an iterative bounded agent, interval/UIA-verified screen guidance, a push-to-talk voice loop, whole-document PDF.js study retrieval, local BM25/IDF knowledge indexing, and optional encrypted cloud sync.

---

## 🪐 Solar System Companion Cast

<div align="center">
  <img src="docs/assets/solar-cast.jpg" alt="Zack AI Solar System Companion Cast: Sun, Moon, Earth, Mars" width="100%" />
</div>

<br />

Under **Zack AI**'s unified brand architecture (legacy `'zack'` preferences migrate cleanly to **Earth**), **six extensible celestial companions** share your providers, permissions, memory, and tools while bringing distinct Three.js shaders/CC-BY-4.0 textures, sculpted 3D integrated orbital eyes, Arabic & English personality prompts, and per-character voice profiles (`src/shared/characters/catalog.ts`):

| Companion | Classification | Role & Specialty | Visual Signature |
| :---: | :--- | :--- | :--- |
| 🌍 **Earth (Primary Default)** | Planet | Balanced daily companion & patient explainer | Textured oceans & land, clouds, city lights, integrated 3D eyes & atmospheric rim |
| ☀️ **Sun** | Star | High-energy motivation, crisp summaries & study momentum | Convective photosphere granulation, sunspots, integrated eyes & premultiplied GLSL corona |
| 🌙 **Moon** | Natural Satellite | Calm deep-focus reading, quiet explanations & low distraction | Cratered lunar relief, soft horizon luminescence & serene 3D eyes |
| 🔴 **Mars** | Planet | Bold active-recall partner for quizzes & fast execution | Iron-oxide cratered basalt, ochre limb atmosphere & stylized Phobos/Deimos orbital motif |
| 🪐 **Saturn** | Planet | Architectural planning, structured summaries & long-horizon synthesis | Banded golden gas giant with concentric Cassini-division translucent ring system |
| 🔵 **Neptune** | Planet | Deep exploratory research, nuanced analysis & serene focus | Deep cerulean ice giant with banded cloud currents & cool azure aurora limb |

<details>
<summary><b>🎮 Interactive Overlay Behaviors, Sizing, Bounded Motion & Smart Bubbles</b></summary>

- **Global Summon Hotkey:** Press <kbd>Ctrl</kbd>+<kbd>Space</kbd> anywhere on Windows to summon or hide the main workspace while Zack stays alive in the system tray.
- **Scalable Transparent Overlay:** Choose **Compact / Medium / Large** companion sizing cleanly preserving center point and work-area clamping, with zero window frame or corona-box clipping (`CustomBlending` premultiplied alpha + `backgroundColor: '#00000000'`).
- **Bounded Autonomous Movement & Drag Priority:** Gently drifts across safe resting corner/edge waypoints while yielding immediately (`25s` manual cooldown) whenever dragged or clicked, pausing in `focus` / `quiet` / `hidden` / `reducedMotion` modes.
- **Smart Edge-Aware Speech Bubbles:** Automatically aligns top/bottom & inward horizontally without covering the planet's eyes or clipping monitor edges, with configurable delay/duration and click-to-dismiss.
- **5 Interaction Modes & 10+ States:** `normal` · `focus` · `playful` · `quiet` · `hidden` — plus **Quiet Hours**, **Rich Markdown & Message Action Toolbar** (`Copy`, `Regenerate`, `Edit & Resend`, `Stop`, saved speaker attribution), and OS `prefers-reduced-motion` support.

</details>

<p align="center">
  <img src="docs/assets/orbit-divider.svg" alt="" width="100%" />
</p>

## ✨ Core Capabilities

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🧠 Multi-Provider AI & Smart Router</h3>
      <ul>
        <li><b>Unified <code>AIProvider</code> Registry:</b> Supports <b>Google Gemini</b> (live model discovery + automatic 404 fallback), <b>OpenAI</b> & OpenAI-compatible endpoints, <b>Anthropic Claude</b>, and local offline <b>Ollama</b> (<code>127.0.0.1:11434</code>).</li>
        <li><b>Capability Routing:</b> Scores models by task type (<code>chat</code>, <code>coding</code>, <code>reasoning</code>, <code>vision</code>, <code>document_analysis</code>, <code>web_research</code>, <code>tool_planning</code>) or manual selection, with opt-in SSRF-guarded HTTPS web research citations.</li>
        <li><b>Budget & Privacy Guards:</b> Daily token/USD budget caps, hardware RAM caveats for Ollama, and sensitive-data routing to local models.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>🤖 Bounded Agent & Safe Tools</h3>
      <ul>
        <li><b>Plan → Approve → Execute → Verify:</b> Multi-step orchestrator with bounded max steps, wall-clock timeout, and <code>AbortSignal</code> cancellation.</li>
        <li><b>Canonical Path Guard:</b> Realpath resolution + symlink/junction traversal checks, UNC/device rejection, and Windows reserved-name blocking inside user-approved roots only.</li>
        <li><b>Risk Approvals & Rollback:</b> Explicit line-level diff previews before write/move/delete/launch actions, reversible <code>RollbackJournal</code> undo, and full security <code>AuditLog</code>.</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🖥️ Guided Screen Assistance</h3>
      <ul>
        <li><b>Opt-In & Time-Bounded:</b> Off by default; supports one-time capture or timed window/screen observation sessions with a persistent <b>Pause / Stop</b> top banner.</li>
        <li><b>UIA Password Redaction:</b> Automatically masks Windows UI Automation password controls and blocks automated input targeting password fields.</li>
        <li><b>Multimodal Guidance:</b> Produces actionable step-by-step screen guidance and verified low/medium-risk actions with post-action capture.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>🎤 Bilingual Voice Loop & Lip-Sync</h3>
      <ul>
        <li><b>Arabic &amp; English Voice:</b> Push-to-talk / hold-to-talk microphone capture (pointer-capture race-safe cancel) via <b>Gemini Cloud STT</b> (requires internet + API key) and offline <b>Windows SAPI (SSML pitch) / Browser Speech</b> TTS across all 6 companions.</li>
        <li><b>Barge-In & Device Control:</b> Interrupt playback mid-sentence, toggle auto-speak, tune speed/volume, and pick input/output audio devices.</li>
        <li><b>Luminescence Speech Telemetry:</b> Streams viseme cues or labeled RMS acoustic / speech-boundary envelopes (<code>speech-telemetry.ts</code>) onto 3D atmosphere &amp; corona glow across both windows.</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>📚 PDF.js Study Workspace</h3>
      <ul>
        <li><b>Integrated PDF Reader:</b> Local rendering via <code>pdfjs-dist</code> with selectable text layer, zoom, page navigation, and full-text search.</li>
        <li><b>Persistent Study Notes:</b> Bookmarks and highlighted quote annotations saved locally in Dexie v2 (<code>zack-ai-db</code>).</li>
        <li><b>Page-Cited AI Tutoring:</b> Summarize pages, explain selected passages, generate interactive self-check quizzes, and read aloud with citations.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>🧩 Memory, Skills & Knowledge Base</h3>
      <ul>
        <li><b>Selective Memory Center:</b> User-controlled <code>preferences</code>, <code>project</code>, and <code>episodic</code> memories with automatic secret blocking.</li>
        <li><b>Integrity-Checked Skills:</b> 8 built-in skills + custom skill installs verified by SHA-256 hash and isolated inside <code>&lt;UNTRUSTED_SKILL_DATA&gt;</code> boundaries.</li>
        <li><b>Local Folder Indexing:</b> Incremental line-cited search across approved folders, kept strictly isolated from personal memory.</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>☁️ Optional Cloud Sync & Backups</h3>
      <ul>
        <li><b>Supabase + Strict RLS:</b> Opt-in sync for conversations, messages, and <code>cloud_eligible</code> memories enforced by PostgreSQL <code>auth.uid() = user_id</code> policies.</li>
        <li><b>Offline Resilience:</b> Durable sync queue with idempotency keys, tombstone deletes, and 3-way conflict resolution (<code>keep_local</code>, <code>keep_remote</code>, <code>preserve_both</code>).</li>
        <li><b>Secret-Free Portability:</b> Export and restore complete JSON bundles (<code>ZackBackupBundle</code>) with zero API keys or session tokens included.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>🛡️ Diagnostics, Privacy & Updates</h3>
      <ul>
        <li><b>Redacted Crash Dumps:</b> Local-only crash reports scrub <code>AIza...</code>, <code>sk-...</code>, <code>Bearer</code> tokens, private keys, and passwords before saving.</li>
        <li><b>Runtime Health Snapshot:</b> Live startup latency, RSS/heap memory, CPU metrics, and connected display scaling info.</li>
        <li><b>Consent-First Updater:</b> Explicit user-triggered GitHub Releases updates (<code>autoDownload = false</code>, <code>autoInstallOnAppQuit = false</code>).</li>
      </ul>
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/assets/orbit-divider.svg" alt="" width="100%" />
</p>

## 🏗️ Architecture & Security

Zack AI enforces strict process isolation between Chromium renderers and Windows OS capabilities. Renderers have **zero Node.js access** and never touch provider API keys.

```mermaid
flowchart TB
  subgraph OS["Windows Host & External Services"]
    DPAPI["🔐 Windows DPAPI (safeStorage)"]
    FS["📁 Approved Local Roots"]
    AI["🤖 Gemini · OpenAI · Claude · Ollama"]
    SUPA["☁️ Optional Supabase (RLS)"]
  end

  subgraph MAIN["Electron Main Process (Node.js)"]
    WIN["Windows & Tray Manager"]
    IPC["IPC Handlers + Sender Validator"]
    ROUTE["Provider Registry & Model Router"]
    AGENT["Agent Orchestrator + Path Guard + Rollback"]
    COMP["Screen Capture & UIA Redactor"]
    VOICE["Voice STT / TTS + Lip-Sync"]
    SYNC["Sync Engine & Redacted Diagnostics"]
  end

  subgraph PRELOAD["Typed Preload Bridges (contextBridge)"]
    P1["window.electronAPI"]
    P2["window.petAPI"]
  end

  subgraph RENDERER["Sandboxed Renderers (contextIsolation: true, sandbox: true)"]
    UI["⚛️ React 19 + Zustand + Dexie v4 + PDF.js + 3D Showroom"]
    PET["🪐 Three.js 3D Desktop Overlay (Sun · Moon · Earth · Mars · Saturn · Neptune)"]
  end

  UI <--> P1
  PET <--> P2
  P1 <--> IPC
  P2 <--> IPC
  IPC --> WIN & ROUTE & AGENT & COMP & VOICE & SYNC
  ROUTE --> DPAPI & AI
  AGENT --> FS
  SYNC --> SUPA
```

<details>
<summary><b>🔄 Agent Execution & Approval Pipeline (Diagram)</b></summary>

```mermaid
stateDiagram-v2
  [*] --> queued
  queued --> planning: ProviderAgentPlanner
  planning --> awaiting_approval: Medium / High Risk Tool
  planning --> running: Low Risk Read-Only Tool
  awaiting_approval --> running: User Approves Preview
  awaiting_approval --> cancelled: User Rejects
  running --> verifying: Execute + PathGuard + RollbackJournal
  verifying --> completed: Post-Action Check Passed
  verifying --> failed: Verification Failed
  running --> interrupted: Unexpected App Shutdown
```

</details>

<details>
<summary><b>📂 Project Structure, Safe Tools & Built-in Skills</b></summary>

```text
zack-ai/
├── .github/workflows/ci.yml        # Automated Windows CI (lint, typecheck, test, build)
├── build/                          # Windows icons & NSIS MUI2 artwork (icon.ico, BMPs, installer.nsh)
├── docs/
│   ├── assets/                     # Hero banner, artwork & CC BY 4.0 ASSET_SOURCES.md register
│   ├── decisions/                  # ADRs 001–004 (Architecture, Providers, Persistence, NSIS)
│   └── security/                   # Security, Privacy & Recovery Guide
├── src/
│   ├── main/
│   │   ├── agent/                  # Iterative observe/verify/replan orchestrator & TaskStore
│   │   ├── computer-use/           # Interval/manual capture, UIA redaction & semantic verifier
│   │   ├── diagnostics/            # Runtime profiler & redacted crash reporter
│   │   ├── ipc/                    # Sender-validated IPC handlers across 12 modules
│   │   ├── knowledge/              # Overlapping BM25/IDF local folder indexer
│   │   ├── memory/                 # Selective personal memory & opt-in candidate curation
│   │   ├── providers/              # Gemini, OpenAI, Anthropic, Ollama + ModelRouter + safeStorage
│   │   ├── security/               # PathSecurityError realpath guard & PermissionPolicyService
│   │   ├── skills/                 # Fail-closed SHA-256 skill registry + 8 built-in definitions
│   │   ├── storage/                # Electron-store companion, quality & voice preferences
│   │   ├── sync/                   # Offline queue, tombstones & 3-way conflict resolver
│   │   ├── tools/                  # 10 allowlisted tools (incl. opt-in workspace command) & RollbackJournal
│   │   ├── tray/                   # Windows System Tray integration
│   │   ├── updater/                # Opt-in GitHub Releases AppUpdaterService
│   │   ├── voice/                  # Gemini STT, character SAPI TTS & Web Speech fallback
│   │   └── windows/                # Sandboxed Main & Pet BrowserWindow factories
│   ├── pet/                        # Unified Three.js 3D desktop overlay & pointer interaction
│   ├── preload/                    # Typed contextBridge wrappers (main-preload, pet-preload)
│   ├── renderer/                   # React 19 workspace, Orbital Showroom, Dexie v4, AR/EN i18n
│   └── shared/                     # Shared contracts, Three.js celestial kernel & Solar Cast catalog
├── supabase/migrations/            # PostgreSQL sync tables + strict RLS policies
└── tests/                          # 25 test suites / 99 tests (unit, security, integration, e2e)
```

**Allowlisted Agent Tools (`10`):** `list_directory` · `read_file` · `search_files` · `create_file` · `write_file` · `move_file` · `delete_file` · `get_system_info` · `launch_app` · `run_workspace_command` *(disabled by default; opt-in bounded dev/test commands)*

**Built-in Skills (`8`):** `windows-admin` · `file-organization` · `python-dev` · `web-dev` · `pdf-analysis` · `research-assistant` · `data-analysis` · `study-revision`

</details>

<p align="center">
  <img src="docs/assets/orbit-divider.svg" alt="" width="100%" />
</p>

## 🧰 Tech Stack

<div align="center">

| Layer | Technologies |
| :--- | :--- |
| **Desktop & Runtime** | ![Electron](https://img.shields.io/badge/Electron_35-47848F?style=for-the-badge&logo=electron&logoColor=white) ![Node.js](https://img.shields.io/badge/Node.js_22-339933?style=for-the-badge&logo=nodedotjs&logoColor=white) ![Windows](https://img.shields.io/badge/NSIS_Installer-0078D6?style=for-the-badge&logo=windows&logoColor=white) |
| **UI & 3D Graphics** | ![React](https://img.shields.io/badge/React_19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB) ![TypeScript](https://img.shields.io/badge/TypeScript_5.7-3178C6?style=for-the-badge&logo=typescript&logoColor=white) ![Three.js](https://img.shields.io/badge/Three.js_0.187-000000?style=for-the-badge&logo=threedotjs&logoColor=white) ![TailwindCSS](https://img.shields.io/badge/Tailwind_CSS_4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white) |
| **State, Data & Docs** | ![Zustand](https://img.shields.io/badge/Zustand_5-443E38?style=for-the-badge&logo=react&logoColor=white) ![Dexie](https://img.shields.io/badge/Dexie_4_%28IndexedDB%29-0F172A?style=for-the-badge) ![PDF.js](https://img.shields.io/badge/PDF.js-EC1C24?style=for-the-badge&logo=adobeacrobatreader&logoColor=white) ![i18next](https://img.shields.io/badge/i18next_AR%2FEN-26A69A?style=for-the-badge&logo=i18next&logoColor=white) |
| **AI & Optional Cloud** | ![Gemini](https://img.shields.io/badge/Google_Gemini-4285F4?style=for-the-badge&logo=googlegemini&logoColor=white) ![OpenAI](https://img.shields.io/badge/OpenAI_Compatible-412991?style=for-the-badge&logo=openai&logoColor=white) ![Anthropic](https://img.shields.io/badge/Anthropic_Claude-191919?style=for-the-badge&logo=anthropic&logoColor=white) ![Ollama](https://img.shields.io/badge/Ollama_Local-000000?style=for-the-badge&logo=ollama&logoColor=white) ![Supabase](https://img.shields.io/badge/Supabase_RLS-3FCF8E?style=for-the-badge&logo=supabase&logoColor=white) |
| **Quality & Build** | ![Vite](https://img.shields.io/badge/Electron--Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white) ![Vitest](https://img.shields.io/badge/Vitest_3-6E9F18?style=for-the-badge&logo=vitest&logoColor=white) ![ESLint](https://img.shields.io/badge/ESLint_9-4B32C3?style=for-the-badge&logo=eslint&logoColor=white) |

</div>

<p align="center">
  <img src="docs/assets/orbit-divider.svg" alt="" width="100%" />
</p>

## 🚀 Quick Start

### Prerequisites
- **Windows 10 / 11** (x64)
- **Node.js 22+** & **npm**
- *(Optional)* API key for **Gemini**, **OpenAI**, or **Anthropic** (entered directly inside **Settings → API Keys** and encrypted via Windows DPAPI) — **or** local **[Ollama](https://ollama.com/download)** for 100% offline inference.

### Installation & Launch

```bash
# 1. Clone the repository
git clone https://github.com/Dev-KAIDO/zack-ai.git
cd zack-ai

# 2. Install dependencies
npm install

# 3. Start Zack AI in development mode
npm run dev
```

> [!TIP]
> You can configure API keys, local Ollama endpoints, companion characters, voice devices, and optional Supabase sync directly from the in-app **Settings** tabs — or copy [`.env.example`](.env.example) to `.env` for local environment defaults.

<p align="center">
  <img src="docs/assets/orbit-divider.svg" alt="" width="100%" />
</p>

## 🧪 Verification & Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Launch Electron + Vite hot-reload development environment |
| `npm run lint` | Run ESLint v9 static checks across `src/` |
| `npm run typecheck` | Run strict TypeScript checking (`tsc --noEmit`) |
| `npm run test` | Run all **29 test suites / 132 tests** (unit, security, integration & E2E smoke) |
| `npm run build` | Compile production bundles into `dist/` and `dist-electron/` |
| `npm run package:dir` | Build unpacked Windows desktop directory (`release/win-unpacked/`) |
| `npm run package` | Package Windows NSIS setup installer (`release/Zack AI Setup 0.1.0.exe`) |

<details>
<summary><b>🛡️ Security & Test Suite Breakdown (29 Files · 132 Tests)</b></summary>

- **Security Suites (`6`):** `ipc-validator`, `secure-storage`, `path-guard`, `computer-use-safety`, `skills-and-knowledge`, `sync-rls-and-secrets`
- **Unit Suites (`20`):** `provider-registry`, `adapters-and-ollama`, `model-router`, `agent-orchestrator`, `rollback-journal`, `observation-session`, `voice-service`, `characters-and-study`, `memory-service`, `sync-engine`, `pet-bounds`, `preferences-store`, `i18n-locales`, `file-capabilities-and-parsers`, `pdf-retrieval-and-memory`, `celestial-engine`, `installer-and-release`, `phase1-correctness`, `ui-overlay-positioning`, `web-research-and-routing`
- **Integration & E2E (`3`):** `hardening-and-recovery`, `assistant-capabilities-e2e`, `electron-startup.e2e`
- **Automated CI:** Runs on every push/PR to `main` and `develop` via [`.github/workflows/ci.yml`](.github/workflows/ci.yml) on `windows-latest` with Node 22.

</details>

## 📚 Documentation Hub

- 🔐 **[Security, Privacy & Recovery Guide](docs/security/security-and-privacy.md)** — Isolation boundaries, DPAPI storage, path guards, UIA redaction, crash scrubbing & update recovery
- 🏛️ **[ADR-001: Application Architecture](docs/decisions/001-architecture.md)** — Process boundaries, preload bridges & module organization
- 🔌 **[ADR-002: AI Provider Abstraction](docs/decisions/002-provider-abstraction.md)** — Unified `AIProvider` contract, streaming & credential isolation
- 💾 **[ADR-003: Local Data Persistence](docs/decisions/003-local-persistence.md)** — Dexie v4 / IndexedDB schema & Zustand state lifecycle
- 🪟 **[ADR-004: Windows NSIS Installer & RTL](docs/decisions/004-windows-installer.md)** — MUI2 branding, Arabic RTL callbacks & user-data preservation
- 🎨 **[Celestial & Installer Asset Provenance](docs/assets/ASSET_SOURCES.md)** — CC BY 4.0 textures, modifications & SHA-256 inventory
- 📝 **[Changelog](CHANGELOG.md)** — Phase-by-phase engineering history and verified milestones
- 🗄️ **[Supabase RLS Migration](supabase/migrations/0001_initial_sync_schema.sql)** — Optional PostgreSQL schema & Row-Level Security policies

---

<div align="center">

<p>
  <b>Built with 🪐 by <a href="https://github.com/Dev-KAIDO">Dev-KAIDO</a></b> • Released under the <b>MIT License</b>
</p>

<sub>If Zack AI helped or inspired you, consider giving the repository a ⭐</sub>

</div>
