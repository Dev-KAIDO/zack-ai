# 🪐 Zack AI — Interactive Windows Desktop Companion

Zack AI is a local-first Windows desktop AI companion built with **Electron**, **React**, **TypeScript**, and **PixiJS**, featuring:

- **🪐 Solar System Companion Cast:** Animated 2.5D PixiJS desktop overlay (`Zack`, `Sun`, `Moon`, `Earth`, `Mars`) with expressions, lip-sync animation, Normal / Study Focus / Playful / Quiet / Hidden modes, quiet hours, reduced motion, and multi-monitor/sleep bounds recovery.
- **🧠 Provider-Independent AI & Auto Routing:** Unified `AIProvider` registry supporting Google Gemini, OpenAI / OpenAI-compatible APIs, Anthropic Claude, and optional local Ollama inference — with capability-based routing, manual override, daily budget caps, privacy-aware sensitive routing, and honest offline handling.
- **🤖 Bounded Agent Runtime & Safe Tools:** Multi-step planner, canonical symlink/traversal path guard (`approvedRoots`), risk-tiered approval previews, reversible rollback journal, and security audit log.
- **🖥️ Guided Screen Assistance:** Opt-in, time-limited screenshot and window inspection with visible Stop banners, password-field redaction, and verified low/medium risk actions.
- **🎤 Voice Loop (AR/EN):** Push-to-talk / hold-to-talk microphone transcription, Windows SAPI / browser TTS synthesis, barge-in interruption, and mouth lip-sync.
- **📚 PDF Study Workspace:** Built-in PDF.js reader with selectable text, page search, Dexie bookmarks & notes, and page-cited AI explanations/quizzes.
- **🧩 Memory, Modular Skills & Local Knowledge Index:** Selective user-controlled personal memory (secrets blocked automatically), SHA-256 integrity-checked skills isolated in untrusted blocks, and incremental line-cited local folder indexing.
- **☁️ Optional Cloud Sync & Privacy Center:** Works 100% locally without sign-in; optional Supabase sync with RLS policies, durable offline queue, tombstones, 3-way conflict resolution, secret-free JSON backup/restore, and redacted local crash reporting.

## Quick Start

```bash
npm install
npm run dev
```

## Verification & Build Scripts

```bash
npm run lint         # ESLint v9 check across src/
npm run typecheck    # Strict TypeScript check (tsc --noEmit)
npm run test         # Vitest unit, integration, security & E2E smoke tests
npm run build        # Production Electron + Vite build (dist/ & dist-electron/)
npm run package:dir  # Unpacked Windows build (release/win-unpacked/)
npm run package      # Windows NSIS installer (release/)
```

## Documentation
- [Security, Privacy & Recovery Guide](docs/security/security-and-privacy.md)
- [Architecture Decision Records](docs/decisions/001-architecture.md)
- [Provider Abstraction](docs/decisions/002-provider-abstraction.md)
- [Local Persistence](docs/decisions/003-local-persistence.md)

## License
MIT
