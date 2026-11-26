# ADR-002: AI Provider Abstraction

**Date:** 2026-11-23  
**Status:** Accepted  
**Deciders:** Development Team

## Context

The Master Plan v3.0 (§6) requires that:
> Do not bind the chat, agent, memory, or UI directly to the Gemini SDK. Create a provider abstraction.

The application must support multiple AI providers (Gemini, OpenAI, Anthropic, local models) through a consistent interface.

## Decision

### Provider Interface

Every AI provider implements the `AIProvider` interface:

```typescript
interface AIProvider {
  readonly id: string;        // e.g. "gemini"
  readonly name: string;      // e.g. "Google Gemini"
  
  isConfigured(): Promise<boolean>;
  configure(apiKey: string): Promise<void>;
  removeCredentials(): Promise<void>;
  getModels(): AIModelInfo[];
  
  chat(request): Promise<response>;
  chatStream(request, onChunk, signal?): Promise<response>;
}
```

### Registry Pattern

`ProviderRegistry` manages all registered providers:
- Registration at app startup
- Lookup by ID
- Discovery of configured providers
- Default provider selection

### Credential Security

- API keys stored via Electron `safeStorage` (OS-level encryption)
- Keys NEVER leave the Main Process
- Renderer requests AI through IPC — never touches the SDK directly
- Keys not logged, not in crash reports, not synced to cloud

### Streaming Architecture

```
Renderer                    Main Process
   │                           │
   │── ai:chat ──────────────►│ 
   │   {requestId, messages}   │
   │                           │── chatStream() ──► AI Provider
   │                           │
   │◄── ai:chat:chunk ────────│◄── chunk ──────────
   │   {requestId, chunk}      │
   │◄── ai:chat:chunk ────────│◄── chunk ──────────
   │                           │
   │◄── ai:chat:done ─────────│◄── done ───────────
   │   {requestId, fullText}   │
   │                           │
   │── ai:chat:cancel ───────►│── abort signal ──► Provider
```

### Model Selection (Phase 1)

Manual selection with auto-fallback:
1. User selects a model in settings or uses default
2. If not specified, use the provider's default model
3. Auto-routing (Phase 8) will add intelligent selection later

### Initial Provider: Google Gemini

Models available:
- `gemini-2.5-flash` — Default, good balance of speed and quality
- `gemini-2.5-pro` — Most capable for complex tasks
- `gemini-2.0-flash` — Fastest, good for simple tasks

## Consequences

- Adding a new provider requires only implementing `AIProvider` and registering it
- UI code never imports any AI SDK — fully decoupled
- Streaming is handled per-request with cancellation support
- Provider credentials are secure by design
- Future model routing can be built on top without changing existing code
