# ADR-001: Application Architecture

**Date:** 2026-11-23  
**Status:** Accepted  
**Deciders:** Development Team

## Context

Zack AI is an interactive desktop AI companion built with Electron. We need to establish the foundational architecture that supports:
- Secure separation between Main Process, Preload, and Renderer
- Multiple windows (Chat + Pet Overlay)
- AI Provider abstraction
- Local-first data persistence

## Decision

### Process Architecture (Electron)

```
┌─────────────────────────────────────────────────────┐
│                    Main Process                      │
│  ┌──────────┐ ┌──────────┐ ┌──────────────────────┐ │
│  │ Windows  │ │   Tray   │ │   Provider Registry  │ │
│  │ Manager  │ │          │ │  ┌────────────────┐   │ │
│  └──────────┘ └──────────┘ │  │ GeminiAdapter  │   │ │
│                            │  │ (future: more) │   │ │
│  ┌──────────────────────┐  │  └────────────────┘   │ │
│  │    IPC Handlers      │  │  ┌────────────────┐   │ │
│  │  + Sender Validation │  │  │ SecureStorage  │   │ │
│  └──────────────────────┘  │  │ (safeStorage)  │   │ │
│                            │  └────────────────┘   │ │
│                            └──────────────────────┘ │
└──────────┬──────────────────────────┬───────────────┘
           │ contextBridge            │ contextBridge
    ┌──────▼──────┐           ┌──────▼──────┐
    │   Preload   │           │   Preload   │
    │  (main-wnd) │           │  (pet-wnd)  │
    └──────┬──────┘           └──────┬──────┘
    ┌──────▼──────┐           ┌──────▼──────┐
    │  Renderer   │           │  Pet Window │
    │  React UI   │           │  PixiJS     │
    │  Dexie DB   │           │  Character  │
    └─────────────┘           └─────────────┘
```

### Security Boundaries

1. **contextIsolation: true** — Renderer cannot access Node.js
2. **nodeIntegration: false** — No direct Node.js in renderer
3. **contextBridge** — Only explicitly exposed APIs available
4. **IPC Sender Validation** — Every handler validates the sender origin
5. **safeStorage** — API keys encrypted at OS level
6. **CSP** — Content Security Policy restricts resource loading

### Module Organization (Main Process)

```
src/main/
├── index.ts                    # Slim entry point (~80 lines)
├── windows/
│   ├── main-window.ts          # Chat window factory
│   └── pet-window.ts           # Pet overlay factory
├── tray/
│   └── tray.ts                 # System tray setup
├── ipc/
│   ├── validator.ts            # Sender validation
│   ├── window-handlers.ts      # Window control IPC
│   ├── pet-handlers.ts         # Pet window IPC
│   ├── chat-handlers.ts        # Chat ↔ Pet bridge
│   └── ai-handlers.ts          # AI provider IPC
└── providers/
    ├── types.ts                # AIProvider interface
    ├── registry.ts             # Provider registry
    ├── secure-storage.ts       # safeStorage wrapper
    └── adapters/
        └── gemini-adapter.ts   # Google Gemini
```

### State Management

- **Main Process**: Provider registry, secure storage, window references
- **Renderer**: Zustand for UI state, Dexie/IndexedDB for persistent data
- **IPC Bridge**: Typed channels with validation

## Consequences

- Clear separation of concerns enables independent testing
- Provider abstraction allows adding new AI providers without changing UI
- Local-first data ensures the app works offline (minus AI features)
- IPC validation prevents potential security issues from compromised renderers
