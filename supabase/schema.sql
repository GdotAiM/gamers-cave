-- Gamers Cave backend: gc_ tables and the "gamers-cave" bucket in the shared Supabase project (hazrgbwbhqvudhikiegd).
-- Does NOT touch public.works, public.admins or the "works" bucket.
-- NEVER commit the service_role / secret key. Only the publishable key lives in supabase-config.js.

-- Private schema (not exposed to the Data API) for the admin check.
create schema if not exists gc_private;
revoke all on schema gc_private from public, anon;
grant usage on schema gc_private to authenticated;

-- ---------- tables ----------
create table public.gc_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.gc_settings (
  id smallint primary key default 1 check (id = 1),
  tagline text not null,
  address text not null,
  address_lines text[] not null default '{}',
  map_query text not null,
  hours text not null,
  hours_time text not null,
  hours_days text not null,
  whatsapp text not null check (whatsapp ~ '^[0-9]{8,15}$'),
  phone_display text not null,
  socials text,
  age_policy text,
  points_note text,
  announcement text,
  announcement_enabled boolean not null default false,
  playstation_stations int check (playstation_stations is null or playstation_stations >= 0),
  console text,
  tv_stations int check (tv_stations is null or tv_stations >= 0),
  racing_sim boolean not null default true,
  mission_price numeric(10,2) not null check (mission_price >= 0),
  mission_points numeric(6,2) not null check (mission_points >= 0),
  mission_games text[] not null default '{}',
  updated_at timestamptz not null default now()
);

create table public.gc_games (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 80),
  category text not null check (category in ('quick','mission','racing')),
  price numeric(10,2) not null check (price >= 0),
  points numeric(6,2) check (points is null or points >= 0),
  unit_label text check (unit_label is null or length(unit_label) <= 30),
  tag text check (tag is null or length(tag) <= 40),
  provisional boolean not null default false,
  sort_order int not null default 0,
  published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index gc_games_published_sort_idx on public.gc_games (sort_order, created_at) where published;

create table public.gc_combos (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 80),
  description text check (description is null or length(description) <= 200),
  snack_price numeric(10,2) not null check (snack_price >= 0),
  drink_price numeric(10,2) not null check (drink_price >= 0),
  sort_order int not null default 0,
  published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index gc_combos_published_sort_idx on public.gc_combos (sort_order, created_at) where published;

create table public.gc_membership (
  id smallint primary key default 1 check (id = 1),
  name text not null,
  price numeric(10,2) not null check (price >= 0),
  period text not null default 'month',
  rules text[] not null default '{}',
  updated_at timestamptz not null default now()
);

create table public.gc_tournaments (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 120),
  game text check (game is null or length(game) <= 80),
  starts_at timestamptz,
  entry_fee numeric(10,2) check (entry_fee is null or entry_fee >= 0),
  prize text check (prize is null or length(prize) <= 200),
  status text not null default 'upcoming' check (status in ('upcoming','closed')),
  sort_order int not null default 0,
  published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index gc_tournaments_published_sort_idx on public.gc_tournaments (sort_order, starts_at) where published;

create table public.gc_photos (
  id uuid primary key default gen_random_uuid(),
  image_path text not null check (length(image_path) between 1 and 300),
  caption text check (caption is null or length(caption) <= 160),
  alt text check (alt is null or length(alt) <= 300),
  width int check (width is null or width > 0),
  height int check (height is null or height > 0),
  sort_order int not null default 0,
  published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index gc_photos_published_sort_idx on public.gc_photos (sort_order, created_at) where published;

-- ---------- admin check ----------
create or replace function gc_private.is_gc_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.gc_admins a
    where a.user_id = (select auth.uid())
  );
$$;
revoke all on function gc_private.is_gc_admin() from public, anon;
grant execute on function gc_private.is_gc_admin() to authenticated;

create or replace function gc_private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function gc_private.touch_updated_at() from public, anon, authenticated;

-- ---------- RLS + grants ----------
alter table public.gc_admins enable row level security;
revoke all on public.gc_admins from anon, authenticated;
grant select on public.gc_admins to authenticated;
create policy gc_admins_select_self on public.gc_admins for select to authenticated
  using (user_id = (select auth.uid()));

do $$
declare t text;
begin
  foreach t in array array['gc_settings','gc_games','gc_combos','gc_membership','gc_tournaments','gc_photos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to anon, authenticated', t);
    execute format('grant insert, update, delete on public.%I to authenticated', t);
    execute format('create trigger %I before update on public.%I for each row execute function gc_private.touch_updated_at()', t || '_touch', t);
  end loop;
  -- Single-row tables are never inserted or deleted from the admin page.
  foreach t in array array['gc_settings','gc_membership'] loop
    execute format('revoke insert, delete on public.%I from authenticated', t);
  end loop;
end $$;

-- Public rows: anon sees everything except unpublished rows of tables that have "published".
create policy gc_settings_select_anon on public.gc_settings for select to anon using (true);
create policy gc_membership_select_anon on public.gc_membership for select to anon using (true);
create policy gc_games_select_anon on public.gc_games for select to anon using (published);
create policy gc_combos_select_anon on public.gc_combos for select to anon using (published);
create policy gc_tournaments_select_anon on public.gc_tournaments for select to anon using (published);
create policy gc_photos_select_anon on public.gc_photos for select to anon using (published);

do $$
declare t text; pub text;
begin
  foreach t in array array['gc_settings','gc_games','gc_combos','gc_membership','gc_tournaments','gc_photos'] loop
    pub := case when t in ('gc_settings','gc_membership') then 'true' else 'published' end;
    execute format('create policy %I on public.%I for select to authenticated using (%s or (select gc_private.is_gc_admin()))', t || '_select_authenticated', t, pub);
    if t not in ('gc_settings','gc_membership') then
      execute format('create policy %I on public.%I for insert to authenticated with check ((select gc_private.is_gc_admin()))', t || '_insert_admin', t);
      execute format('create policy %I on public.%I for delete to authenticated using ((select gc_private.is_gc_admin()))', t || '_delete_admin', t);
    end if;
    execute format('create policy %I on public.%I for update to authenticated using ((select gc_private.is_gc_admin())) with check ((select gc_private.is_gc_admin()))', t || '_update_admin', t);
  end loop;
end $$;

-- ---------- storage ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gamers-cave', 'gamers-cave', true, 5242880, array['image/webp','image/jpeg','image/png']);

create policy gc_objects_select_admin on storage.objects for select to authenticated
  using (bucket_id = 'gamers-cave' and (select gc_private.is_gc_admin()));
create policy gc_objects_insert_admin on storage.objects for insert to authenticated
  with check (bucket_id = 'gamers-cave' and (select gc_private.is_gc_admin()));
create policy gc_objects_update_admin on storage.objects for update to authenticated
  using (bucket_id = 'gamers-cave' and (select gc_private.is_gc_admin()))
  with check (bucket_id = 'gamers-cave' and (select gc_private.is_gc_admin()));
create policy gc_objects_delete_admin on storage.objects for delete to authenticated
  using (bucket_id = 'gamers-cave' and (select gc_private.is_gc_admin()));
