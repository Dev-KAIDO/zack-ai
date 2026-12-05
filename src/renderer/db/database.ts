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
  ParsedAttachmentKind,
  PersonalityMode,
  StudyBookmark,
  StudyNote,
  SyncRecordSnapshot,
  ZackBackupBundle,
} from '../../shared/types';

export interface AttachedDocumentRecord {
  id: string;
  conversationId: string;
  fileName: string;
  mimeType: string;
  byteLength: number;
  kind: ParsedAttachmentKind;
  status: 'ready' | 'unsupported' | 'error';
  failureStage?: 'validation' | 'ipc' | 'parser' | 'pdf-index' | 'persistence';
  extractedText?: string;
  truncated?: boolean;
  dataBase64?: string;
  itemCount?: number;
  numPages?: number;
  pages?: Array<{ pageNumber: number; text: string }>;
  ocrPages?: number[];
  warning?: string;
  error?: string;
  updatedAt: number;
}

export interface ConversationRecord {
  id: string;
  title: string;
  personality: PersonalityMode;
  createdAt: number;
  updatedAt: number;
  model?: string;
  providerId?: string;
  version?: number;
  deletedAt?: number | null;
}

export interface MessageRecord extends ChatMessage {
  conversationId: string;
  version?: number;
  deletedAt?: number | null;
}

class ZackDatabase extends Dexie {
  conversations!: Table<ConversationRecord, string>;
  messages!: Table<MessageRecord, string>;
  studyBookmarks!: Table<StudyBookmark, string>;
  studyNotes!: Table<StudyNote, string>;
  attachedDocs!: Table<AttachedDocumentRecord, string>;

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
    this.version(3).stores({
      conversations: 'id, updatedAt, deletedAt',
      messages: 'id, conversationId, timestamp, deletedAt',
      studyBookmarks: 'id, docKey, pageNumber',
      studyNotes: 'id, docKey, pageNumber',
    });
    this.version(4).stores({
      conversations: 'id, updatedAt, deletedAt',
      messages: 'id, conversationId, timestamp, deletedAt',
      studyBookmarks: 'id, docKey, pageNumber',
      studyNotes: 'id, docKey, pageNumber',
      attachedDocs: 'id, conversationId, updatedAt',
    });
  }
}

export const db = new ZackDatabase();

function enqueueSyncSafe(item: {
  entityType: 'conversation' | 'message';
  entityId: string;
  operation: 'upsert' | 'delete';
  payload: Record<string, unknown>;
}): void {
  if (typeof window !== 'undefined') {
    void window.electronAPI?.sync?.enqueue?.(item).catch(() => {});
  }
}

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
    version: 1,
    deletedAt: null,
  };

  await db.conversations.add(record);
  enqueueSyncSafe({
    entityType: 'conversation',
    entityId: record.id,
    operation: 'upsert',
    payload: { ...record },
  });
  return { ...record, messages: [] };
}

export async function getConversation(id: string): Promise<Conversation | undefined> {
  const conv = await db.conversations.get(id);
  if (!conv || conv.deletedAt) return undefined;

  const msgs = await db.messages.where('conversationId').equals(id).sortBy('timestamp');
  const messages: ChatMessage[] = msgs
    .filter((m) => !m.deletedAt)
    .map(({ conversationId: _cid, version: _v, deletedAt: _d, ...msg }) => msg);

  return {
    ...conv,
    messages,
  };
}

export async function getAllConversations(): Promise<Conversation[]> {
  const records = await db.conversations.orderBy('updatedAt').reverse().toArray();
  return records.filter((r) => !r.deletedAt).map((rec) => ({ ...rec, messages: [] }));
}

export async function updateConversationTitle(id: string, title: string): Promise<void> {
  const existing = await db.conversations.get(id);
  const nextVersion = (existing?.version ?? 1) + 1;
  const updatedAt = Date.now();
  await db.conversations.update(id, {
    title,
    updatedAt,
    version: nextVersion,
  });
  if (existing) {
    enqueueSyncSafe({
      entityType: 'conversation',
      entityId: id,
      operation: 'upsert',
      payload: { ...existing, title, updatedAt, version: nextVersion },
    });
  }
}

export async function addMessage(conversationId: string, message: ChatMessage): Promise<string> {
  const record: MessageRecord = {
    ...message,
    conversationId,
    version: 1,
    deletedAt: null,
  };

  await db.transaction('rw', db.messages, db.conversations, async () => {
    await db.messages.add(record);
    await db.conversations.update(conversationId, { updatedAt: message.timestamp || Date.now() });
  });

  enqueueSyncSafe({
    entityType: 'message',
    entityId: record.id,
    operation: 'upsert',
    payload: { ...record },
  });

  return message.id;
}

export async function updateMessageContent(
  conversationId: string,
  messageId: string,
  content: string
): Promise<void> {
  const existing = await db.messages.get(messageId);
  const nextVersion = (existing?.version ?? 1) + 1;
  const updatedAt = Date.now();
  await db.transaction('rw', db.messages, db.conversations, async () => {
    await db.messages.update(messageId, { content, timestamp: updatedAt, version: nextVersion });
    await db.conversations.update(conversationId, { updatedAt });
  });
  if (existing) {
    enqueueSyncSafe({
      entityType: 'message',
      entityId: messageId,
      operation: 'upsert',
      payload: { ...existing, content, timestamp: updatedAt, version: nextVersion },
    });
  }
}

export async function deleteMessagesByIds(
  conversationId: string,
  messageIds: string[]
): Promise<void> {
  if (messageIds.length === 0) return;
  const existing = await db.messages.bulkGet(messageIds);
  await db.transaction('rw', db.messages, db.conversations, async () => {
    await db.messages.bulkDelete(messageIds);
    await db.conversations.update(conversationId, { updatedAt: Date.now() });
  });
  for (let i = 0; i < messageIds.length; i++) {
    const rec = existing[i];
    enqueueSyncSafe({
      entityType: 'message',
      entityId: messageIds[i],
      operation: 'delete',
      payload: rec ? { ...rec } : { id: messageIds[i], conversationId },
    });
  }
}

export async function deleteConversation(id: string): Promise<void> {
  const existing = await db.conversations.get(id);
  await db.transaction('rw', db.messages, db.conversations, db.attachedDocs, async () => {
    await db.messages.where('conversationId').equals(id).delete();
    await db.attachedDocs.where('conversationId').equals(id).delete();
    await db.conversations.delete(id);
  });
  enqueueSyncSafe({
    entityType: 'conversation',
    entityId: id,
    operation: 'delete',
    payload: existing ? { ...existing } : { id },
  });
}

export async function getAttachedDocsForConversation(
  conversationId: string
): Promise<AttachedDocumentRecord[]> {
  return db.attachedDocs.where('conversationId').equals(conversationId).sortBy('updatedAt');
}

export async function upsertAttachedDoc(doc: AttachedDocumentRecord): Promise<void> {
  await db.attachedDocs.put(doc);
}

export async function deleteAttachedDoc(id: string): Promise<void> {
  await db.attachedDocs.delete(id);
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

export async function exportLocalBackupPayload(): Promise<{
  conversations: Conversation[];
  studyBookmarks: StudyBookmark[];
  studyNotes: StudyNote[];
}> {
  const [convRecords, msgRecords, studyBookmarks, studyNotes] = await Promise.all([
    db.conversations.toArray(),
    db.messages.toArray(),
    db.studyBookmarks.toArray(),
    db.studyNotes.toArray(),
  ]);

  const byConv = new Map<string, ChatMessage[]>();
  for (const m of msgRecords) {
    if (m.deletedAt) continue;
    const { conversationId, version: _v, deletedAt: _d, ...chatMsg } = m;
    const list = byConv.get(conversationId) ?? [];
    list.push(chatMsg);
    byConv.set(conversationId, list);
  }

  const conversations: Conversation[] = convRecords
    .filter((c) => !c.deletedAt)
    .map((c) => ({
      id: c.id,
      title: c.title,
      personality: c.personality,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
      model: c.model,
      providerId: c.providerId,
      messages: (byConv.get(c.id) ?? []).sort((a, b) => a.timestamp - b.timestamp),
    }));

  return { conversations, studyBookmarks, studyNotes };
}

export async function collectLocalSyncSnapshots(): Promise<SyncRecordSnapshot[]> {
  const [convs, msgs] = await Promise.all([db.conversations.toArray(), db.messages.toArray()]);
  const snapshots: SyncRecordSnapshot[] = [];
  for (const c of convs) {
    snapshots.push({
      id: c.id,
      entityType: 'conversation',
      version: c.version ?? 1,
      checksum: '',
      updatedAt: c.updatedAt,
      deletedAt: c.deletedAt ?? null,
      payload: { ...c },
    });
  }
  for (const m of msgs) {
    snapshots.push({
      id: m.id,
      entityType: 'message',
      version: m.version ?? 1,
      checksum: '',
      updatedAt: m.timestamp,
      deletedAt: m.deletedAt ?? null,
      payload: { ...m },
    });
  }
  return snapshots;
}

export async function applyRemoteSyncRecords(records: SyncRecordSnapshot[]): Promise<void> {
  if (records.length === 0) return;
  await db.transaction('rw', db.conversations, db.messages, async () => {
    for (const r of records) {
      if (r.entityType === 'conversation') {
        if (r.deletedAt) {
          await db.messages.where('conversationId').equals(r.id).delete();
          await db.conversations.delete(r.id);
        } else {
          await db.conversations.put({
            id: r.id,
            title: String(r.payload.title ?? 'Conversation'),
            personality: (r.payload.personality as PersonalityMode) ?? 'playful',
            createdAt: Number(r.payload.createdAt ?? r.updatedAt),
            updatedAt: Number(r.payload.updatedAt ?? r.updatedAt),
            model: r.payload.model ? String(r.payload.model) : undefined,
            providerId: r.payload.providerId ? String(r.payload.providerId) : undefined,
            version: r.version,
            deletedAt: null,
          });
        }
      } else if (r.entityType === 'message') {
        if (r.deletedAt) {
          await db.messages.delete(r.id);
        } else {
          await db.messages.put({
            id: r.id,
            conversationId: String(r.payload.conversationId),
            role: (r.payload.role as ChatMessage['role']) ?? 'user',
            content: String(r.payload.content ?? ''),
            mood: r.payload.mood ? String(r.payload.mood) : undefined,
            timestamp: Number(r.payload.timestamp ?? r.updatedAt),
            version: r.version,
            deletedAt: null,
          });
        }
      }
    }
  });
}

export async function restoreFromBackupBundle(bundle: ZackBackupBundle): Promise<void> {
  await db.transaction(
    'rw',
    db.conversations,
    db.messages,
    db.studyBookmarks,
    db.studyNotes,
    async () => {
      for (const conv of bundle.conversations) {
        await db.conversations.put({
          id: conv.id,
          title: conv.title,
          personality: conv.personality,
          createdAt: conv.createdAt,
          updatedAt: conv.updatedAt,
          model: conv.model,
          providerId: conv.providerId,
          version: 1,
          deletedAt: null,
        });
        for (const msg of conv.messages) {
          await db.messages.put({
            ...msg,
            conversationId: conv.id,
            version: 1,
            deletedAt: null,
          });
        }
      }
      for (const bm of bundle.studyBookmarks) {
        await db.studyBookmarks.put(bm);
      }
      for (const note of bundle.studyNotes) {
        await db.studyNotes.put(note);
      }
    }
  );
}
