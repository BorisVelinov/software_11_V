-- ПътУвай: схема на базата данни.
-- Пуска се веднъж: Supabase Dashboard → SQL Editor, или `npx supabase db push`.
--
-- Всички записи минават през Python бекенда (връзка като postgres, без RLS).
-- Браузърът (ключ publishable/anon) има само права за четене, ограничени с RLS.

-- ---------------------------------------------------------------- таблици

create table public.users (
  id text primary key,
  display_name text not null default '',
  photo_url text not null default '',
  email text not null default '',
  email_verified boolean not null default false,
  phone text not null default '',
  phone_verified boolean not null default false,
  city text not null default '',
  bio text not null default '',
  birth_year integer,
  languages text[] not null default '{bg}',
  preferences jsonb not null default '{}',
  rating_as_driver jsonb not null default '{"avg": 0, "count": 0}',
  rating_as_passenger jsonb not null default '{"avg": 0, "count": 0}',
  trips_completed integer not null default 0,
  late_cancellations integer not null default 0,
  cancellation_rate double precision not null default 0,
  created_at timestamptz not null default now(),
  blocked_user_ids text[] not null default '{}',
  role text not null default 'user',
  disabled boolean not null default false,
  onboarded boolean not null default false
);

create table public.vehicles (
  id text primary key,
  user_id text not null,
  make text not null,
  model text not null,
  color text not null,
  year integer not null,
  seats integer not null,
  plate text not null,
  photo_url text not null default '',
  consumption double precision,
  created_at timestamptz not null default now()
);

create table public.trips (
  id text primary key,
  driver_id text not null,
  driver_snapshot jsonb not null,
  vehicle_id text not null,
  stops jsonb not null,
  route_geometry text not null,
  route_geohashes text[] not null,
  distance_km double precision not null,
  duration_min integer not null,
  departure_at timestamptz not null,
  arrival_at timestamptz not null,
  seats_total integer not null,
  segment_seats jsonb not null,
  segment_prices jsonb not null,
  suggested_price_cents integer not null,
  currency text not null default 'EUR',
  booking_mode text not null default 'instant',
  preferences jsonb not null default '{}',
  note text not null default '',
  status text not null default 'active',
  hidden boolean not null default false,
  recurring_group_id text,
  origin_city text not null,
  destination_city text not null,
  created_at timestamptz not null default now()
);

create table public.bookings (
  id text primary key,
  trip_id text not null,
  passenger_id text not null,
  driver_id text not null,
  passenger_name text not null default '',
  passenger_photo_url text not null default '',
  from_stop_index integer not null,
  to_stop_index integer not null,
  seats integer not null,
  price_cents integer not null,
  original_price_cents integer not null,
  price_change_pending integer,
  status text not null default 'pending',
  note text not null default '',
  expired boolean not null default false,
  expires_at timestamptz,
  departure_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.conversations (
  id text primary key,
  type text not null,
  trip_id text not null,
  participant_ids text[] not null,
  participants jsonb not null default '{}',
  title text not null default '',
  last_message text not null default '',
  last_message_at timestamptz not null default now(),
  unread jsonb not null default '{}'
);

create table public.messages (
  id text primary key,
  conversation_id text not null,
  sender_id text not null,
  text text not null,
  created_at timestamptz not null default now(),
  read_by text[] not null default '{}'
);

create table public.notifications (
  id text primary key,
  user_id text not null,
  type text not null,
  payload jsonb not null default '{}',
  read boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.reviews (
  id text primary key,
  trip_id text not null,
  booking_id text not null,
  author_id text not null,
  author_name text not null default '',
  target_id text not null,
  role text not null,
  stars integer not null check (stars between 1 and 5),
  text text not null default '',
  tags text[] not null default '{}',
  published boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.saved_searches (
  id text primary key,
  user_id text not null,
  from_place jsonb not null,
  to_place jsonb not null,
  date text,
  radius_km integer not null default 10,
  from_cells text[] not null default '{}',
  created_at timestamptz not null default now()
);

create table public.reports (
  id text primary key,
  reporter_id text not null,
  target_type text not null,
  target_id text not null,
  reason text not null,
  status text not null default 'open',
  created_at timestamptz not null default now()
);

create table public.app_config (
  id text primary key,
  fuel_price_per_liter double precision not null,
  default_consumption double precision not null,
  price_cap_multiplier double precision not null,
  default_radius_km integer not null
);

-- Кеш на картовата услуга и броячи за лимити; изтеклите редове се трият от cron.
create table public.cache_geocode (
  id text primary key,
  value jsonb not null,
  expires_at timestamptz not null
);

create table public.cache_routes (
  id text primary key,
  value jsonb not null,
  expires_at timestamptz not null
);

create table public.rate_limits (
  id text primary key,
  window_start timestamptz not null,
  count integer not null,
  expires_at timestamptz not null
);

-- ---------------------------------------------------------------- индекси

create index trips_status_departure on public.trips (status, hidden, departure_at);
create index trips_status_arrival on public.trips (status, arrival_at);
create index trips_driver on public.trips (driver_id, departure_at);
create index trips_departure on public.trips (departure_at);
create index trips_route_geohashes on public.trips using gin (route_geohashes);
create index vehicles_user on public.vehicles (user_id);
create index bookings_trip on public.bookings (trip_id);
create index bookings_passenger on public.bookings (passenger_id);
create index bookings_driver on public.bookings (driver_id);
create index bookings_status_expires on public.bookings (status, expires_at);
create index conversations_participants on public.conversations using gin (participant_ids);
create index conversations_trip on public.conversations (trip_id);
create index messages_conversation on public.messages (conversation_id, created_at);
create index notifications_user on public.notifications (user_id, created_at desc);
create index reviews_target on public.reviews (target_id, published);
create index reviews_booking on public.reviews (booking_id);
create index reviews_published_created on public.reviews (published, created_at);
create index saved_searches_user on public.saved_searches (user_id);
create index saved_searches_cells on public.saved_searches using gin (from_cells);
create index reports_status on public.reports (status, created_at);
create index cache_geocode_expires on public.cache_geocode (expires_at);
create index cache_routes_expires on public.cache_routes (expires_at);
create index rate_limits_expires on public.rate_limits (expires_at);

-- ---------------------------------------------------------------- права и RLS

-- Браузърът само чете; дори при грешка в политика не може да пише.
revoke all on all tables in schema public from anon, authenticated;
grant select on
  public.users, public.vehicles, public.trips, public.bookings, public.conversations,
  public.messages, public.notifications, public.reviews, public.saved_searches
to anon, authenticated;

alter table public.users enable row level security;
alter table public.vehicles enable row level security;
alter table public.trips enable row level security;
alter table public.bookings enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;
alter table public.reviews enable row level security;
alter table public.saved_searches enable row level security;
-- Само за бекенда: RLS без политики забранява всичко на клиента.
alter table public.reports enable row level security;
alter table public.app_config enable row level security;
alter table public.cache_geocode enable row level security;
alter table public.cache_routes enable row level security;
alter table public.rate_limits enable row level security;

-- Профилът съдържа телефон и имейл: вижда го само собственикът.
-- Публичният профил идва от API-то.
create policy users_own on public.users
  for select to authenticated using (id = (select auth.uid())::text);

create policy vehicles_own on public.vehicles
  for select to authenticated using (user_id = (select auth.uid())::text);

create policy trips_visible on public.trips
  for select to anon, authenticated
  using (hidden = false or driver_id = (select auth.uid())::text);

create policy bookings_participants on public.bookings
  for select to authenticated
  using ((select auth.uid())::text in (passenger_id, driver_id));

create policy conversations_participants on public.conversations
  for select to authenticated
  using ((select auth.uid())::text = any (participant_ids));

create policy messages_participants on public.messages
  for select to authenticated
  using (
    exists (
      select 1 from public.conversations c
      where c.id = conversation_id and (select auth.uid())::text = any (c.participant_ids)
    )
  );

create policy notifications_own on public.notifications
  for select to authenticated using (user_id = (select auth.uid())::text);

create policy saved_searches_own on public.saved_searches
  for select to authenticated using (user_id = (select auth.uid())::text);

create policy reviews_published on public.reviews
  for select to anon, authenticated using (published = true);

-- ---------------------------------------------------------------- Realtime

alter publication supabase_realtime add table
  public.trips, public.bookings, public.conversations, public.messages, public.notifications;
