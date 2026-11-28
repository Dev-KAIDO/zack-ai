-- Zack AI — Initial Optional Cloud Sync Schema & Strict Row-Level Security
-- Master Plan v3.0 (§14.3, §14.4, §17 Phase 9)
--
-- Security baseline:
--   1. Only user-owned non-secret entities sync (never API keys or raw credentials).
--   2. Every table enables RLS and enforces auth.uid() = user_id.
--   3. Messages enforce matching conversation ownership under the same user_id.
--   4. Conflict detection uses stable UUIDs, monotonic per-record versions, tombstones
--      (deleted_at), and content checksums rather than trusting client clocks alone.

create extension if not exists "pgcrypto";

-- ── Conversations ──
create table if not exists public.zack_conversations (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  personality text not null default 'playful',
  model text,
  provider_id text,
  version integer not null default 1 check (version >= 1),
  checksum text not null,
  deleted_at bigint,
  created_at bigint not null,
  updated_at bigint not null,
  last_idempotency_key text
);

create index if not exists idx_zack_conversations_user_updated
  on public.zack_conversations (user_id, updated_at desc);

-- ── Messages ──
create table if not exists public.zack_messages (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid not null references public.zack_conversations(id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null,
  mood text,
  timestamp_ms bigint not null,
  version integer not null default 1 check (version >= 1),
  checksum text not null,
  deleted_at bigint,
  updated_at bigint not null,
  last_idempotency_key text
);

create index if not exists idx_zack_messages_conv_ts
  on public.zack_messages (user_id, conversation_id, timestamp_ms asc);

-- ── Cloud-Eligible Memories (explicit opt-in only) ──
create table if not exists public.zack_memories (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null check (category in ('preferences', 'project', 'episodic')),
  title text not null,
  content text not null,
  source text not null default 'manual',
  sync_scope text not null default 'cloud_eligible' check (sync_scope = 'cloud_eligible'),
  version integer not null default 1 check (version >= 1),
  checksum text not null,
  deleted_at bigint,
  created_at bigint not null,
  updated_at bigint not null,
  last_idempotency_key text
);

create index if not exists idx_zack_memories_user_updated
  on public.zack_memories (user_id, updated_at desc);

-- ══════════════════════════════════════════════════
-- Row-Level Security (RLS)
-- ══════════════════════════════════════════════════

alter table public.zack_conversations enable row level security;
alter table public.zack_messages enable row level security;
alter table public.zack_memories enable row level security;

-- Conversations policies
create policy "conversations_select_own"
  on public.zack_conversations for select
  using (auth.uid() = user_id);

create policy "conversations_insert_own"
  on public.zack_conversations for insert
  with check (auth.uid() = user_id);

create policy "conversations_update_own"
  on public.zack_conversations for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "conversations_delete_own"
  on public.zack_conversations for delete
  using (auth.uid() = user_id);

-- Messages policies (enforces both user_id match AND owning conversation match)
create policy "messages_select_own"
  on public.zack_messages for select
  using (
    auth.uid() = user_id
    and exists (
      select 1 from public.zack_conversations c
      where c.id = conversation_id and c.user_id = auth.uid()
    )
  );

create policy "messages_insert_own"
  on public.zack_messages for insert
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.zack_conversations c
      where c.id = conversation_id and c.user_id = auth.uid()
    )
  );

create policy "messages_update_own"
  on public.zack_messages for update
  using (
    auth.uid() = user_id
    and exists (
      select 1 from public.zack_conversations c
      where c.id = conversation_id and c.user_id = auth.uid()
    )
  )
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.zack_conversations c
      where c.id = conversation_id and c.user_id = auth.uid()
    )
  );

create policy "messages_delete_own"
  on public.zack_messages for delete
  using (auth.uid() = user_id);

-- Memories policies
create policy "memories_select_own"
  on public.zack_memories for select
  using (auth.uid() = user_id);

create policy "memories_insert_own"
  on public.zack_memories for insert
  with check (auth.uid() = user_id and sync_scope = 'cloud_eligible');

create policy "memories_update_own"
  on public.zack_memories for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id and sync_scope = 'cloud_eligible');

create policy "memories_delete_own"
  on public.zack_memories for delete
  using (auth.uid() = user_id);
