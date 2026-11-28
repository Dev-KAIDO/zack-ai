/**
 * Local Database — Dexie.js / IndexedDB persistence layer.
 *
 * Version 1: conversations, messages
 * Version 2: studyBookmarks, studyNotes (for built-in PDF viewer & study sessions)
 *
 * @module renderer/db/database
 */

import Dexie, { type Table } from 'dexie';
import type {
  ChatMessage,
  Conversation,
  PersonalityMode,
  StudyBookmark,
  StudyNote,
} from '../../shared/types';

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
  studyBookmarks!: Table<StudyBookmark, string>;
  studyNotes!: Table<StudyNote, string>;

  constructor() {
    super('zack-ai-db');
    this.version(1).stores({
      conversations: 'id, updatedAt',
      messages: 'id, conversationId, timestamp',
    });
    this.version(2).stores({
      conversations: 'id, updatedAt',
      messages: 'id, conversationId, timestamp',
      studyBookmarks: 'id, docKey, pageNumber',
      studyNotes: 'id, docKey, pageNumber',
    });
  }
}

export const db = new ZackDatabase();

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

export async function getAllConversations(): Promise<Conversation[]> {
  const records = await db.conversations.orderBy('updatedAt').reverse().toArray();
  return records.map((rec) => ({ ...rec, messages: [] }));
}

export async function updateConversationTitle(id: string, title: string): Promise<void> {
  await db.conversations.update(id, {
    title,
    updatedAt: Date.now(),
  });
}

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

export async function deleteConversation(id: string): Promise<void> {
  await db.transaction('rw', db.messages, db.conversations, async () => {
    await db.messages.where('conversationId').equals(id).delete();
    await db.conversations.delete(id);
  });
}

export async function getBookmarksForDoc(docKey: string): Promise<StudyBookmark[]> {
  return db.studyBookmarks.where('docKey').equals(docKey).sortBy('pageNumber');
}

export async function addStudyBookmark(bookmark: StudyBookmark): Promise<void> {
  await db.studyBookmarks.put(bookmark);
}

export async function removeStudyBookmark(id: string): Promise<void> {
  await db.studyBookmarks.delete(id);
}

export async function getNotesForDoc(docKey: string): Promise<StudyNote[]> {
  return db.studyNotes.where('docKey').equals(docKey).sortBy('pageNumber');
}

export async function addStudyNote(note: StudyNote): Promise<void> {
  await db.studyNotes.put(note);
}

export async function removeStudyNote(id: string): Promise<void> {
  await db.studyNotes.delete(id);
}
