/**
 * Local Database — Dexie.js / IndexedDB persistence layer.
 *
 * Stores conversations and messages locally in the renderer process (ADR-003).
 * Uses versioned schemas so future migrations remain predictable.
 *
 * @module renderer/db/database
 */

import Dexie, { type Table } from 'dexie';
import type { ChatMessage, Conversation, PersonalityMode } from '../../shared/types';

export interface ConversationRecord {
  id: string;
  title: string;
  personality: PersonalityMode;
  createdAt: number;
  updatedAt: number;
  model?: string;
  providerId?: string;
}

export interface MessageRecord extends ChatMessage {
  conversationId: string;
}

class ZackDatabase extends Dexie {
  conversations!: Table<ConversationRecord, string>;
  messages!: Table<MessageRecord, string>;

  constructor() {
    super('zack-ai-db');
    this.version(1).stores({
      conversations: 'id, updatedAt',
      messages: 'id, conversationId, timestamp',
    });
  }
}

export const db = new ZackDatabase();

/**
 * Create and persist a new conversation record.
 */
export async function createConversation(
  title = 'محادثة جديدة',
  personality: PersonalityMode = 'playful',
  model?: string,
  providerId?: string
): Promise<Conversation> {
  const now = Date.now();
  const record: ConversationRecord = {
    id: crypto.randomUUID(),
    title,
    personality,
    createdAt: now,
    updatedAt: now,
    model,
    providerId,
  };

  await db.conversations.add(record);
  return { ...record, messages: [] };
}

/**
 * Retrieve a single conversation along with all of its messages sorted chronologically.
 */
export async function getConversation(id: string): Promise<Conversation | undefined> {
  const conv = await db.conversations.get(id);
  if (!conv) return undefined;

  const msgs = await db.messages.where('conversationId').equals(id).sortBy('timestamp');
  const messages: ChatMessage[] = msgs.map(({ conversationId: _cid, ...msg }) => msg);

  return {
    ...conv,
    messages,
  };
}

/**
 * Retrieve all conversation summaries ordered by most recently updated.
 */
export async function getAllConversations(): Promise<Conversation[]> {
  const records = await db.conversations.orderBy('updatedAt').reverse().toArray();
  return records.map((rec) => ({ ...rec, messages: [] }));
}

/**
 * Update a conversation's title and timestamp.
 */
export async function updateConversationTitle(id: string, title: string): Promise<void> {
  await db.conversations.update(id, {
    title,
    updatedAt: Date.now(),
  });
}

/**
 * Append a message to a conversation and bump `updatedAt`.
 */
export async function addMessage(conversationId: string, message: ChatMessage): Promise<string> {
  const record: MessageRecord = {
    ...message,
    conversationId,
  };

  await db.transaction('rw', db.messages, db.conversations, async () => {
    await db.messages.add(record);
    await db.conversations.update(conversationId, { updatedAt: message.timestamp || Date.now() });
  });

  return message.id;
}

/**
 * Delete a conversation and all of its messages atomically.
 */
export async function deleteConversation(id: string): Promise<void> {
  await db.transaction('rw', db.messages, db.conversations, async () => {
    await db.messages.where('conversationId').equals(id).delete();
    await db.conversations.delete(id);
  });
}
