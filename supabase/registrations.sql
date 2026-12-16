-- Gamers Cave: tournament registration (16 Dec 2026).
-- Adds tournament settings, the registrations table (no direct public access) and two public RPCs.

alter table public.gc_tournaments
  add column if not exists event_date date,
  add column if not exists format text check (format is null or length(format) <= 60),
  add column if not exists max_players int not null default 8 check (max_players between 1 and 256),
  add column if not exists registration_open boolean not null default true;

create table if not exists public.gc_registrations (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.gc_tournaments(id) on delete cascade,
  player_name text not null check (length(player_name) between 2 and 60),
  gamer_tag text check (gamer_tag is null or length(gamer_tag) <= 40),
  whatsapp text not null check (whatsapp ~ '^\+27[0-9]{9}$'),
  consent boolean not null check (consent),
  status text not null default 'registered' check (status in ('registered','waitlist','cancelled')),
  created_at timestamptz not null default now()
);
create index if not exists gc_registrations_tournament_idx on public.gc_registrations (tournament_id, status);
-- One active registration per phone number per tournament (a cancelled one may register again).
create unique index if not exists gc_registrations_active_phone_idx on public.gc_registrations (tournament_id, whatsapp) where status <> 'cancelled';

alter table public.gc_registrations enable row level security;
revoke all on public.gc_registrations from anon, authenticated;
grant select, update, delete on public.gc_registrations to authenticated;

create policy gc_registrations_select_admin on public.gc_registrations for select to authenticated
  using ((select gc_private.is_gc_admin()));
create policy gc_registrations_update_admin on public.gc_registrations for update to authenticated
  using ((select gc_private.is_gc_admin())) with check ((select gc_private.is_gc_admin()));
create policy gc_registrations_delete_admin on public.gc_registrations for delete to authenticated
  using ((select gc_private.is_gc_admin()));

-- Normalise a South African phone number to +27XXXXXXXXX, or return null if it isn't one.
create or replace function gc_private.normalise_sa_phone(p text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare d text;
begin
  if p is null then return null; end if;
  d := regexp_replace(p, '[^0-9+]', '', 'g');
  if d ~ '^\+27[0-9]{9}$' then return d; end if;
  d := regexp_replace(d, '\+', '', 'g');
  if d ~ '^0027[0-9]{9}$' then return '+' || substr(d, 3); end if;
  if d ~ '^27[0-9]{9}$' then return '+' || d; end if;
  if d ~ '^0[0-9]{9}$' then return '+27' || substr(d, 2); end if;
  return null;
end;
$$;
revoke all on function gc_private.normalise_sa_phone(text) from public, anon, authenticated;

-- Is registration open for this tournament right now?
create or replace function gc_private.gc_registration_state(t public.gc_tournaments)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when t.status = 'closed' or not t.registration_open then 'closed'
    when t.starts_at is not null and now() >= t.starts_at then 'closed'
    when t.starts_at is null and t.event_date is not null and t.event_date < (now() at time zone 'Africa/Johannesburg')::date then 'closed'
    when t.starts_at is null and t.event_date is null and (t.created_at at time zone 'Africa/Johannesburg')::date < (now() at time zone 'Africa/Johannesburg')::date then 'closed'
    else 'open'
  end;
$$;
revoke all on function gc_private.gc_registration_state(public.gc_tournaments) from public, anon, authenticated;

-- Public registration. Returns jsonb: {ok:true, spot:n, max_players:n} or {ok:false, code:..., message:...}.
create or replace function public.gc_register(p_tournament_id uuid, p_name text, p_gamer_tag text, p_whatsapp text, p_consent boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  t public.gc_tournaments%rowtype;
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_tag text := nullif(btrim(regexp_replace(coalesce(p_gamer_tag, ''), '\s+', ' ', 'g')), '');
  v_phone text;
  v_taken int;
begin
  -- Lock the tournament row so simultaneous registrations are counted one at a time.
  select * into t from public.gc_tournaments where id = p_tournament_id for update;
  if not found or not t.published then
    return jsonb_build_object('ok', false, 'code', 'unavailable', 'message', 'Registration is not available for this tournament.');
  end if;
  if gc_private.gc_registration_state(t) <> 'open' then
    return jsonb_build_object('ok', false, 'code', 'closed', 'message', 'Registration closed.');
  end if;

  if length(v_name) < 2 or length(v_name) > 60 then
    return jsonb_build_object('ok', false, 'code', 'invalid_name', 'message', 'Please enter your name (2 to 60 characters).');
  end if;
  if v_tag is not null and length(v_tag) > 40 then
    return jsonb_build_object('ok', false, 'code', 'invalid_tag', 'message', 'Gamer tag can be at most 40 characters.');
  end if;
  v_phone := gc_private.normalise_sa_phone(p_whatsapp);
  if v_phone is null then
    return jsonb_build_object('ok', false, 'code', 'invalid_phone', 'message', 'Please enter a valid South African WhatsApp number, e.g. 068 533 0489.');
  end if;
  if p_consent is distinct from true then
    return jsonb_build_object('ok', false, 'code', 'consent_required', 'message', 'Please tick the box to agree that we may contact you about this tournament.');
  end if;

  if exists (select 1 from public.gc_registrations r where r.tournament_id = t.id and r.whatsapp = v_phone and r.status <> 'cancelled') then
    return jsonb_build_object('ok', false, 'code', 'duplicate', 'message', 'This WhatsApp number is already registered for this tournament.');
  end if;

  select count(*) into v_taken from public.gc_registrations r where r.tournament_id = t.id and r.status = 'registered';
  if v_taken >= t.max_players then
    return jsonb_build_object('ok', false, 'code', 'full', 'message', 'Tournament full.');
  end if;

  insert into public.gc_registrations (tournament_id, player_name, gamer_tag, whatsapp, consent, status)
  values (t.id, v_name, v_tag, v_phone, true, 'registered');

  return jsonb_build_object('ok', true, 'spot', v_taken + 1, 'max_players', t.max_players);
exception
  when unique_violation then
    return jsonb_build_object('ok', false, 'code', 'duplicate', 'message', 'This WhatsApp number is already registered for this tournament.');
end;
$$;
revoke all on function public.gc_register(uuid, text, text, text, boolean) from public;
grant execute on function public.gc_register(uuid, text, text, text, boolean) to anon, authenticated;

-- Public spots counter: counts and state only, no personal data. Only published tournaments.
create or replace function public.gc_tournament_spots(p_tournament_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  t public.gc_tournaments%rowtype;
  v_taken int;
  v_state text;
begin
  select * into t from public.gc_tournaments where id = p_tournament_id and published;
  if not found then return null; end if;
  select count(*) into v_taken from public.gc_registrations r where r.tournament_id = t.id and r.status = 'registered';
  v_state := gc_private.gc_registration_state(t);
  if v_state = 'open' and v_taken >= t.max_players then v_state := 'full'; end if;
  return jsonb_build_object('taken', v_taken, 'max_players', t.max_players, 'state', v_state);
end;
$$;
revoke all on function public.gc_tournament_spots(uuid) from public;
grant execute on function public.gc_tournament_spots(uuid) to anon, authenticated;

-- The Reconciliation Day Cup: created hidden; published after testing.
insert into public.gc_tournaments (title, game, event_date, format, starts_at, entry_fee, prize, status, sort_order, published, max_players, registration_open)
select 'Reconciliation Day Cup', 'EA Sports FC 25', date '2026-12-16', '8 players, knockout', null, null, null, 'upcoming', 10, false, 8, true
where not exists (select 1 from public.gc_tournaments where title = 'Reconciliation Day Cup');

-- Security advisor: keep SECURITY DEFINER functions out of the exposed public schema.

-- Move the SECURITY DEFINER logic into the private schema (not exposed to the API).
alter function public.gc_register(uuid, text, text, text, boolean) set schema gc_private;
alter function public.gc_tournament_spots(uuid) set schema gc_private;
revoke all on function gc_private.gc_register(uuid, text, text, text, boolean) from public;
revoke all on function gc_private.gc_tournament_spots(uuid) from public;
grant usage on schema gc_private to anon;
grant execute on function gc_private.gc_register(uuid, text, text, text, boolean) to anon, authenticated;
grant execute on function gc_private.gc_tournament_spots(uuid) to anon, authenticated;

-- Public API entry points: SECURITY INVOKER wrappers, so the exposed schema has no SECURITY DEFINER functions.
create or replace function public.gc_register(p_tournament_id uuid, p_name text, p_gamer_tag text, p_whatsapp text, p_consent boolean)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select gc_private.gc_register(p_tournament_id, p_name, p_gamer_tag, p_whatsapp, p_consent);
$$;
revoke all on function public.gc_register(uuid, text, text, text, boolean) from public;
grant execute on function public.gc_register(uuid, text, text, text, boolean) to anon, authenticated;

create or replace function public.gc_tournament_spots(p_tournament_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select gc_private.gc_tournament_spots(p_tournament_id);
$$;
revoke all on function public.gc_tournament_spots(uuid) from public;
grant execute on function public.gc_tournament_spots(uuid) to anon, authenticated;
