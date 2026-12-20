-- =============================================================================
-- CarPing MVP - initial schema
--
-- Privacy principles enforced here:
--   * Sign-in identity (email) lives in auth.users (never exposed by the PostgREST API).
--   * Every relationship is expressed with internal user_id / vehicle_id.
--   * Clients never SELECT other users' vehicles, locations, pings or senders.
--   * Sensitive decisions (eligibility, distance, rate limits, push) run in
--     Edge Functions with the service role, or in SECURITY DEFINER functions.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Extensions & schemas
-- -----------------------------------------------------------------------------
create extension if not exists pg_cron with schema extensions;  -- chat TTL job

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Enums
-- -----------------------------------------------------------------------------
-- Owner's distance limit in metres for who may reach the car. NULL = any distance.
-- Allowed steps are kept in sync with DISTANCE_STEPS_M in supabase/functions/_shared/rules.ts.

-- Parked kinds are only allowed while the target is parked; driving kinds only
-- while the target is driving (enforced by the eligibility rules).
create type public.ping_kind as enum (
  'blocked',           -- parked: blocked in
  'lights_on',         -- parked: lights are on
  'window_open',       -- parked: window open
  'scratched',         -- parked: hit / scratched
  'guard_or_tow',      -- parked: parking officer / tow
  'signal_on',         -- driving: turn signal still on (TTS)
  'lights_off',        -- driving: lights are off (TTS)
  'door_or_trunk_open' -- driving: door / trunk open (TTS)
);

create type public.call_status as enum ('ringing', 'active', 'ended', 'rejected', 'missed');

-- -----------------------------------------------------------------------------
-- Profiles (public, anonymous: no phone, no email)
-- -----------------------------------------------------------------------------
create table public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  nickname     text check (char_length(nickname) between 2 and 24),
  is_suspended boolean not null default false,
  created_at   timestamptz not null default now()
);

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- -----------------------------------------------------------------------------
-- Private secrets (push tokens). Not in an exposed schema.
-- -----------------------------------------------------------------------------
create table private.user_secrets (
  user_id               uuid primary key references auth.users(id) on delete cascade,
  push_token            text,
  push_token_updated_at timestamptz
);

-- -----------------------------------------------------------------------------
-- Vehicles (license plate = normalized 7-8 digits)
-- -----------------------------------------------------------------------------
create function public.normalize_plate(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(upper(coalesce(p, '')), '[^0-9]', '', 'g')
$$;

create table public.vehicles (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null references public.profiles(id) on delete cascade,
  plate           text not null unique,
  distance_limit_m integer default 300,
  parked_lat      double precision,
  parked_lng      double precision,
  parked_at       timestamptz,
  created_at      timestamptz not null default now(),
  constraint plate_format      check (plate ~ '^[0-9]{7,8}$'),
  constraint distance_step      check (distance_limit_m is null or distance_limit_m in (50, 100, 150, 200, 250, 300, 400, 500, 750, 1000)),
  constraint parked_pair       check ((parked_lat is null) = (parked_lng is null)),
  constraint parked_lat_range  check (parked_lat is null or parked_lat between -90 and 90),
  constraint parked_lng_range  check (parked_lng is null or parked_lng between -180 and 180)
);

create index vehicles_owner_idx on public.vehicles (owner_id);

create function public.vehicles_normalize_plate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.plate := public.normalize_plate(new.plate);
  return new;
end;
$$;

create trigger vehicles_normalize
  before insert or update of plate on public.vehicles
  for each row execute function public.vehicles_normalize_plate();

-- -----------------------------------------------------------------------------
-- Live location: ONE row per user, no history. Written only via RPC.
-- mode is derived in the database: > 15 km/h => driving.
-- -----------------------------------------------------------------------------
create table public.user_locations (
  user_id    uuid primary key references public.profiles(id) on delete cascade,
  lat        double precision not null check (lat between -90 and 90),
  lng        double precision not null check (lng between -180 and 180),
  speed_mps  double precision check (speed_mps is null or speed_mps >= 0),
  mode       text generated always as (
               case when coalesce(speed_mps, 0) * 3.6 > 15 then 'driving' else 'parked' end
             ) stored,
  updated_at timestamptz not null default now()
);

create function public.report_location(p_lat double precision, p_lng double precision, p_speed_mps double precision)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_speed double precision := p_speed_mps;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  -- Discard physically impossible speeds (> 250 km/h) instead of trusting them.
  if v_speed is not null and (v_speed < 0 or v_speed > 70) then
    v_speed := null;
  end if;
  insert into public.user_locations (user_id, lat, lng, speed_mps, updated_at)
  values (auth.uid(), p_lat, p_lng, v_speed, now())
  on conflict (user_id) do update
    set lat = excluded.lat, lng = excluded.lng,
        speed_mps = excluded.speed_mps, updated_at = excluded.updated_at;
end;
$$;

-- -----------------------------------------------------------------------------
-- Blocks & reports (anonymity preserved: receivers never learn sender_id)
-- -----------------------------------------------------------------------------
create table public.blocks (
  id         uuid not null default gen_random_uuid() unique,  -- opaque handle for unblock
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

-- -----------------------------------------------------------------------------
-- Quick pings
-- -----------------------------------------------------------------------------
create table public.quick_pings (
  id         uuid primary key default gen_random_uuid(),
  sender_id  uuid not null references public.profiles(id) on delete cascade,
  vehicle_id uuid not null references public.vehicles(id) on delete cascade,
  kind       public.ping_kind not null,
  created_at timestamptz not null default now()
);

create index quick_pings_vehicle_idx on public.quick_pings (vehicle_id, created_at desc);
create index quick_pings_sender_idx  on public.quick_pings (sender_id, created_at desc);

create table public.reports (
  id               uuid primary key default gen_random_uuid(),
  reporter_id      uuid not null references public.profiles(id) on delete cascade,
  reported_user_id uuid not null references public.profiles(id) on delete cascade,
  ping_id          uuid references public.quick_pings(id) on delete set null,
  reason           text check (char_length(reason) <= 500),
  created_at       timestamptz not null default now(),
  unique (reporter_id, ping_id)
);

create function public.reports_auto_suspend()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- 3 distinct reporters within 7 days => automatic suspension (MVP heuristic)
  if (
    select count(distinct r.reporter_id) from public.reports r
    where r.reported_user_id = new.reported_user_id
      and r.created_at > now() - interval '7 days'
  ) >= 3 then
    update public.profiles set is_suspended = true where id = new.reported_user_id;
  end if;
  return new;
end;
$$;

create trigger reports_after_insert
  after insert on public.reports
  for each row execute function public.reports_auto_suspend();

-- -----------------------------------------------------------------------------
-- Chat (ephemeral: messages expire after 24h) and call sessions
-- -----------------------------------------------------------------------------
create table public.conversations (
  id         uuid primary key default gen_random_uuid(),
  user_a     uuid not null references public.profiles(id) on delete cascade,
  user_b     uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  check (user_a < user_b),
  unique (user_a, user_b)
);

create table public.messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id       uuid not null references public.profiles(id) on delete cascade,
  body            text not null check (char_length(body) between 1 and 1000),
  created_at      timestamptz not null default now(),
  expires_at      timestamptz not null default (now() + interval '24 hours')
);

create index messages_conversation_idx on public.messages (conversation_id, created_at);
create index messages_expires_idx      on public.messages (expires_at);

create table public.calls (
  id         uuid primary key default gen_random_uuid(),
  caller_id  uuid not null references public.profiles(id) on delete cascade,
  callee_id  uuid not null references public.profiles(id) on delete cascade,
  status     public.call_status not null default 'ringing',
  created_at timestamptz not null default now(),
  ended_at   timestamptz,
  check (caller_id <> callee_id)
);

-- Reports can also come from a call or a chat (added after both tables exist).
alter table public.reports
  add column call_id         uuid references public.calls(id) on delete set null,
  add column conversation_id uuid references public.conversations(id) on delete set null,
  add constraint reports_one_per_call unique (reporter_id, call_id);

-- -----------------------------------------------------------------------------
-- Rate limiting (fixed window, atomic). Service role only.
-- -----------------------------------------------------------------------------
create table public.rate_limit_buckets (
  key          text primary key,
  window_start timestamptz not null,
  hits         integer not null default 0
);

create function public.consume_rate_limit(p_key text, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now  timestamptz := now();
  v_hits integer;
begin
  insert into public.rate_limit_buckets as b (key, window_start, hits)
  values (p_key, v_now, 1)
  on conflict (key) do update set
    window_start = case when b.window_start < v_now - make_interval(secs => p_window_seconds)
                        then v_now else b.window_start end,
    hits         = case when b.window_start < v_now - make_interval(secs => p_window_seconds)
                        then 1 else b.hits + 1 end
  returning hits into v_hits;

  return v_hits <= p_limit;
end;
$$;

-- -----------------------------------------------------------------------------
-- Helper functions used by RLS / Edge Functions
-- -----------------------------------------------------------------------------
create function public.is_chat_participant(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.conversations c
    where c.id = p_conversation_id and auth.uid() in (c.user_a, c.user_b)
  )
$$;

-- Chat is allowed only if: conversation exists, no participant is driving
-- (fresh location, mode = driving), and no block exists in either direction.
create function public.chat_allowed(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.conversations c where c.id = p_conversation_id)
  and not exists (
    select 1 from public.conversations c
    join public.user_locations l on l.user_id in (c.user_a, c.user_b)
    where c.id = p_conversation_id
      and l.mode = 'driving'
      and l.updated_at > now() - interval '120 seconds'
  )
  and not exists (
    select 1 from public.conversations c
    join public.blocks b
      on (b.blocker_id = c.user_a and b.blocked_id = c.user_b)
      or (b.blocker_id = c.user_b and b.blocked_id = c.user_a)
    where c.id = p_conversation_id
  )
$$;

-- Owner-only: list received pings WITHOUT sender identity.
create function public.list_received_pings(p_limit integer default 50)
returns table (id uuid, kind public.ping_kind, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select qp.id, qp.kind, qp.created_at
  from public.quick_pings qp
  join public.vehicles v on v.id = qp.vehicle_id
  where v.owner_id = auth.uid()
  order by qp.created_at desc
  limit least(greatest(p_limit, 1), 100)
$$;

-- Owner blocks the sender of one of their pings, and/or reports it.
-- The owner never sees the sender's id; the server resolves it.
create function public.report_ping(p_ping_id uuid, p_reason text default null, p_block boolean default true)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sender uuid;
  v_owner  uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  select qp.sender_id, v.owner_id into v_sender, v_owner
  from public.quick_pings qp
  join public.vehicles v on v.id = qp.vehicle_id
  where qp.id = p_ping_id;

  if v_owner is null or v_owner <> auth.uid() then
    raise exception 'not found' using errcode = 'P0002';
  end if;

  insert into public.reports (reporter_id, reported_user_id, ping_id, reason)
  values (auth.uid(), v_sender, p_ping_id, left(p_reason, 500))
  on conflict (reporter_id, ping_id) do nothing;

  if p_block then
    insert into public.blocks (blocker_id, blocked_id)
    values (auth.uid(), v_sender)
    on conflict do nothing;
  end if;
end;
$$;

-- Owner updates the call status (callee: accept/reject; either: end).
create function public.update_call_status(p_call_id uuid, p_status public.call_status)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.calls%rowtype;
begin
  select * into c from public.calls where id = p_call_id;
  if not found or auth.uid() not in (c.caller_id, c.callee_id) then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  if p_status in ('active', 'rejected') and auth.uid() <> c.callee_id then
    raise exception 'only callee can accept or reject' using errcode = '42501';
  end if;
  update public.calls
    set status = p_status,
        ended_at = case when p_status in ('ended', 'rejected', 'missed') then now() else ended_at end
  where id = p_call_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Blocking from calls and chats, and managing blocks.
-- Blocks take effect in both directions: once blocked, the other person cannot
-- ping, open a chat with, call, or message the blocker, and gets the same generic
-- "unavailable" answer as for any other blocked case.
-- -----------------------------------------------------------------------------
create function private.block_peer(
  p_blocker uuid, p_blocked uuid, p_reason text,
  p_ping uuid, p_call uuid, p_conv uuid, p_report boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_blocker = p_blocked then
    raise exception 'cannot block yourself' using errcode = '22023';
  end if;
  insert into public.blocks (blocker_id, blocked_id)
  values (p_blocker, p_blocked)
  on conflict (blocker_id, blocked_id) do nothing;

  if p_report then
    insert into public.reports (reporter_id, reported_user_id, ping_id, call_id, conversation_id, reason)
    values (p_blocker, p_blocked, p_ping, p_call, p_conv, left(p_reason, 500))
    on conflict do nothing;
  end if;
end;
$$;

-- Either participant of a call can block the other side. An open call is ended.
create function public.block_call_peer(p_call_id uuid, p_report boolean default true, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c    public.calls%rowtype;
  peer uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select * into c from public.calls where id = p_call_id;
  if not found or auth.uid() not in (c.caller_id, c.callee_id) then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  peer := case when auth.uid() = c.caller_id then c.callee_id else c.caller_id end;

  update public.calls set status = 'ended', ended_at = now()
  where id = p_call_id and status in ('ringing', 'active');

  perform private.block_peer(auth.uid(), peer, p_reason, null, p_call_id, null, p_report);
end;
$$;

-- Either participant of a chat can block the other side. Chat is blocked by chat_allowed().
create function public.block_conversation_peer(p_conversation_id uuid, p_report boolean default true, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  cv   public.conversations%rowtype;
  peer uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select * into cv from public.conversations where id = p_conversation_id;
  if not found or auth.uid() not in (cv.user_a, cv.user_b) then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  peer := case when auth.uid() = cv.user_a then cv.user_b else cv.user_a end;

  perform private.block_peer(auth.uid(), peer, p_reason, null, null, p_conversation_id, p_report);
end;
$$;

-- The caller's own blocks. Returns only an opaque id and the date, never a user id.
create function public.list_my_blocks()
returns table (id uuid, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select b.id, b.created_at from public.blocks b
  where b.blocker_id = auth.uid()
  order by b.created_at desc
$$;

create function public.unblock_by_id(p_block_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.blocks where id = p_block_id and blocker_id = auth.uid();
  if not found then
    raise exception 'not found' using errcode = 'P0002';
  end if;
end;
$$;

-- Service role only: push token lookup (private schema is not API-exposed).
create function public.get_push_token(p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.push_token from private.user_secrets s where s.user_id = p_user_id
$$;

-- Authenticated user stores their Expo push token.
create function public.register_push_token(p_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if p_token !~ '^ExponentPushToken\[.+\]$' then
    raise exception 'invalid push token' using errcode = '22023';
  end if;
  insert into private.user_secrets (user_id, push_token, push_token_updated_at)
  values (auth.uid(), p_token, now())
  on conflict (user_id) do update
    set push_token = excluded.push_token, push_token_updated_at = now();
end;
$$;

-- -----------------------------------------------------------------------------
-- Function privileges: nothing is callable by anon by default.
-- -----------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;

-- Service role (Edge Functions)
grant execute on function public.consume_rate_limit(text, integer, integer) to service_role;
grant execute on function public.get_push_token(uuid) to service_role;
grant execute on function public.normalize_plate(text) to service_role;

-- Authenticated clients (RPCs + helpers used by RLS policies)
grant execute on function public.report_location(double precision, double precision, double precision) to authenticated;
grant execute on function public.list_received_pings(integer) to authenticated;
grant execute on function public.report_ping(uuid, text, boolean) to authenticated;
grant execute on function public.update_call_status(uuid, public.call_status) to authenticated;
grant execute on function public.register_push_token(text) to authenticated;
grant execute on function public.block_call_peer(uuid, boolean, text) to authenticated;
grant execute on function public.block_conversation_peer(uuid, boolean, text) to authenticated;
grant execute on function public.list_my_blocks() to authenticated;
grant execute on function public.unblock_by_id(uuid) to authenticated;
-- private.block_peer is internal: no client grant (private schema is not API-exposed,
-- and PUBLIC has execute by default, so revoke it explicitly).
revoke execute on function private.block_peer(uuid, uuid, text, uuid, uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.is_chat_participant(uuid) to authenticated;
grant execute on function public.chat_allowed(uuid) to authenticated;
grant execute on function public.normalize_plate(text) to authenticated;
-- Trigger-only functions (handle_new_user, reports_auto_suspend,
-- vehicles_normalize_plate) keep no client grants.

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------
alter table public.profiles          enable row level security;
alter table public.vehicles          enable row level security;
alter table public.user_locations    enable row level security;
alter table public.blocks            enable row level security;
alter table public.quick_pings       enable row level security;
alter table public.reports           enable row level security;
alter table public.conversations     enable row level security;
alter table public.messages          enable row level security;
alter table public.calls             enable row level security;
alter table public.rate_limit_buckets enable row level security;  -- no policies: service role only

-- Table privileges: least privilege on top of RLS. Supabase's default grants are
-- broad, so revoke everything and grant back only what each client role needs.
revoke all on all tables in schema public from anon, authenticated;
grant select on public.profiles, public.vehicles, public.quick_pings,
                public.reports, public.conversations, public.messages, public.calls
  to authenticated;
grant insert, delete on public.vehicles to authenticated;
grant insert on public.messages to authenticated;

-- profiles: self read; only nickname is writable by the client.
create policy profiles_self_select on public.profiles
  for select to authenticated using (id = auth.uid());
revoke update on public.profiles from authenticated;
grant  update (nickname) on public.profiles to authenticated;
create policy profiles_self_update on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- vehicles: owner only. Other users find vehicles via the ping-eligibility
-- Edge Function, which never returns owner data.
create policy vehicles_owner_select on public.vehicles
  for select to authenticated using (owner_id = auth.uid());
create policy vehicles_owner_insert on public.vehicles
  for insert to authenticated with check (
    owner_id = auth.uid()
    and (select count(*) from public.vehicles v where v.owner_id = auth.uid()) < 5
  );
create policy vehicles_owner_delete on public.vehicles
  for delete to authenticated using (owner_id = auth.uid());
revoke update on public.vehicles from authenticated;
grant  update (distance_limit_m, parked_lat, parked_lng, parked_at) on public.vehicles to authenticated;
create policy vehicles_owner_update on public.vehicles
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- user_locations, blocks, rate limits: no client policies (RPC / service role only).

-- quick_pings: the sender sees what they sent (no receiver identity is exposed).
-- Receivers use list_received_pings() (no sender identity). Inserts: Edge only.
create policy quick_pings_sender_select on public.quick_pings
  for select to authenticated using (sender_id = auth.uid());

-- reports: reporter sees their own reports.
create policy reports_reporter_select on public.reports
  for select to authenticated using (reporter_id = auth.uid());

-- conversations: participants see their conversation. Created only by open-chat.
create policy conversations_participant_select on public.conversations
  for select to authenticated using (auth.uid() in (user_a, user_b));

-- messages: participants read non-expired messages; insert only when chat is allowed
-- (no driving participant, no block). This enforces the rule at DB level too.
create policy messages_participant_select on public.messages
  for select to authenticated using (
    public.is_chat_participant(conversation_id) and expires_at > now()
  );
create policy messages_participant_insert on public.messages
  for insert to authenticated with check (
    sender_id = auth.uid()
    and public.is_chat_participant(conversation_id)
    and public.chat_allowed(conversation_id)
  );

-- calls: participants see their calls. Created by start-call; status via RPC.
create policy calls_participant_select on public.calls
  for select to authenticated using (auth.uid() in (caller_id, callee_id));

-- -----------------------------------------------------------------------------
-- Chat TTL: purge expired messages every 10 minutes (pg_cron).
-- -----------------------------------------------------------------------------
select cron.schedule(
  'carping-expire-messages',
  '*/10 * * * *',
  $$ delete from public.messages where expires_at < now() $$
);

-- -----------------------------------------------------------------------------
-- OPTIONAL (enable when using private Realtime channels for WebRTC signaling).
-- Topic format: 'call:<call_id>'. Verify the realtime.messages API against your
-- Supabase version before enabling.
--
-- create policy call_signaling_participants on realtime.messages
--   for select to authenticated using (
--     exists (
--       select 1 from public.calls c
--       where c.id::text = substring(realtime.topic() from 6)
--         and auth.uid() in (c.caller_id, c.callee_id)
--     )
--   );
-- -----------------------------------------------------------------------------
