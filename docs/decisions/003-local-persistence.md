# ADR-003: Local Data Persistence

**Date:** 2026-11-23  
**Status:** Accepted  
**Deciders:** Development Team

## Context

The Master Plan v3.0 (§14.1) specifies:
> Use Dexie.js / IndexedDB for structured local data, subject to Electron renderer storage behavior and migration tests.

Conversations must survive app restarts. Cloud sync is optional and comes in Phase 9.

## Decision

### Storage Layer: Dexie.js

Using Dexie.js v4 wrapping IndexedDB in the Renderer process:

```typescript
class ZackDatabase extends Dexie {
  conversations!: Table<ConversationRecord>;
  messages!: Table<MessageRecord>;

  constructor() {
    super('zack-ai-db');
    this.version(1).stores({
      conversations: 'id, updatedAt',
      messages: 'id, conversationId, timestamp',
    });
  }
}
```

### Schema (Version 1)

**conversations:**
- `id` (string, primary key) — UUID
- `title` (string)
- `personality` (PersonalityMode)
- `createdAt` (number, timestamp)
- `updatedAt` (number, timestamp, indexed)
- `model?` (string)
- `providerId?` (string)

**messages:**
- `id` (string, primary key) — UUID
- `conversationId` (string, indexed)
- `role` ('user' | 'assistant' | 'system')
- `content` (string)
- `mood?` (string)
- `timestamp` (number, indexed)

### State Management: Zustand

Chat state in Zustand store (non-persisted — loads from Dexie on startup):
- Current conversation and messages
- Streaming state
- Conversation list for sidebar

### Why Renderer-Side Storage?

- Dexie/IndexedDB runs naturally in Renderer
- No IPC overhead for read/write operations
- UI reads data directly — instant display
- Main Process stays focused on AI and system operations

## Consequences

- Conversations persist across app restarts
- No cloud dependency for basic functionality
- Schema migrations supported via Dexie versioning
- Future cloud sync can read from and write to the same schema
