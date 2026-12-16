-- Приятелства: покана от един потребител до друг, която става приятелство след приемане.
-- id е двойката потребители, подредена и свързана с „_“, затова за двама души има един ред.
--
-- Чатът между приятели е обикновен ред в conversations с type = 'friend' и празен trip_id.

create table public.friendships (
  id text primary key,
  user_ids text[] not null,
  requester_id text not null,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now()
);

create index friendships_users on public.friendships using gin (user_ids);

-- Само за бекенда: RLS без политики и без права забранява всичко на клиента.
alter table public.friendships enable row level security;
revoke all on public.friendships from anon, authenticated;
