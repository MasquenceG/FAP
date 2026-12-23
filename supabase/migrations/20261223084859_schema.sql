-- Le schéma de FAP. Il vit hors de `public` : la Data API de Supabase ne l'expose pas, et RLS est activé sans
-- aucune policy, donc même exposé par erreur il resterait fermé. Seule l'Edge Function `api` y accède.
create schema fap;
revoke all on schema fap from public;

create table fap.members (
  id int primary key,
  name text not null unique,
  icon text not null,
  is_admin boolean not null default false,
  -- Secret du lien personnel. Tient lieu d'identifiant : il n'y a pas de mot de passe.
  access_key text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  -- Jour de la dernière relance envoyée : jamais plus d'une par jour.
  last_reminded_on date,
  birth_month int,
  birth_day int,
  -- Anniversaire (la date de la fête) pour lequel chaque rappel est déjà parti.
  birthday_week_notified_for date,
  birthday_day_notified_for date,
  check ((birth_month is null) = (birth_day is null))
);

-- Les 5 membres du groupe. La liste est fixe : pas d'inscription.
insert into fap.members (id, name, icon, is_admin) values
  (1, 'Masquence', 'pc', true),
  (2, 'Mammouth', 'mammoth', false),
  (3, 'Rider', 'helmet', false),
  (4, 'Quent', 'joint', false),
  (5, 'Kiki', 'parachute', false);

-- Réglages techniques : clés VAPID (générées par l'API à la première demande) et secret du cron.
create table fap.app_settings (
  key text primary key,
  value text not null
);

insert into fap.app_settings (key, value)
values ('cron.secret', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''));

create table fap.push_subscriptions (
  id int generated always as identity primary key,
  member_id int not null references fap.members,
  endpoint text not null unique check (char_length(endpoint) <= 1000),
  p256dh text not null,
  auth text not null
);
create index on fap.push_subscriptions (member_id);

-- Dispo déclarée sur un créneau. Sans ligne, on ne sait pas.
create table fap.availabilities (
  member_id int not null references fap.members,
  date date not null,
  part text not null check (part in ('day', 'evening')),
  is_free boolean not null,
  primary key (member_id, date, part)
);
create index on fap.availabilities (date);

create table fap.polls (
  id int generated always as identity primary key,
  title text not null check (char_length(title) <= 60),
  created_by_id int not null references fap.members,
  created_at timestamptz not null,
  status text not null default 'open' check (status in ('open', 'locked', 'cancelled')),
  locked_slot_id int,
  host_id int references fap.members
);
create index on fap.polls (created_by_id);
create index on fap.polls (host_id);

create table fap.poll_slots (
  id int generated always as identity primary key,
  poll_id int not null references fap.polls on delete cascade,
  date date not null,
  part text not null check (part in ('day', 'evening')),
  unique (poll_id, date, part)
);
alter table fap.polls add foreign key (locked_slot_id) references fap.poll_slots;
create index on fap.polls (locked_slot_id);

create table fap.votes (
  slot_id int not null references fap.poll_slots on delete cascade,
  member_id int not null references fap.members,
  answer text not null check (answer in ('yes', 'maybe', 'no')),
  primary key (slot_id, member_id)
);
create index on fap.votes (member_id);

-- La fiche « chez moi » : au plus une par membre.
create table fap.places (
  member_id int primary key references fap.members,
  name text not null check (char_length(name) <= 60),
  address text not null check (char_length(address) <= 200),
  -- Couchages en plus du lit de l'hôte.
  beds int not null,
  parking text not null check (char_length(parking) <= 200)
);

create table fap.event_guests (
  poll_id int not null references fap.polls on delete cascade,
  member_id int not null references fap.members,
  count int not null,
  primary key (poll_id, member_id)
);
create index on fap.event_guests (member_id);

-- « Qui amène quoi ».
create table fap.event_items (
  id int generated always as identity primary key,
  poll_id int not null references fap.polls on delete cascade,
  label text not null check (char_length(label) <= 80),
  member_id int references fap.members,
  created_by_id int not null references fap.members
);
create index on fap.event_items (poll_id);
create index on fap.event_items (member_id);
create index on fap.event_items (created_by_id);

-- Semaine de vacances, du samedi au samedi. Sans ligne, on ne sait pas.
create table fap.week_availabilities (
  member_id int not null references fap.members,
  week_start date not null,
  status text not null check (status in ('possible', 'impossible', 'booked')),
  primary key (member_id, week_start)
);

create table fap.trips (
  id int generated always as identity primary key,
  title text not null check (char_length(title) <= 60),
  kind text not null check (kind in ('summer', 'ski')),
  status text not null default 'planning' check (status in ('planning', 'ready', 'done', 'cancelled')),
  stage text not null default 'dates'
    check (stage in ('dates', 'budget', 'destination', 'lodging', 'transport', 'checklist')),
  created_at timestamptz not null,
  -- Quand l'étape en cours s'est ouverte : on ne relance pas le jour même.
  stage_opened_at timestamptz not null,
  week_start date,
  budget_per_person int,
  destination text,
  -- Le logement retenu. Simple identifiant, sans clé étrangère : l'option dépend déjà du voyage.
  chosen_lodging_id int,
  final_cost int,
  album_url text
);

create table fap.trip_members (
  trip_id int not null references fap.trips on delete cascade,
  member_id int not null references fap.members,
  going boolean not null default true,
  guest_count int not null default 0,
  ski_level text check (ski_level in ('beginner', 'intermediate', 'advanced', 'expert')),
  needs_rental boolean not null default false,
  needs_pass boolean not null default false,
  primary key (trip_id, member_id)
);
create index on fap.trip_members (member_id);

create table fap.trip_options (
  id int generated always as identity primary key,
  trip_id int not null references fap.trips on delete cascade,
  stage text not null check (stage in ('dates', 'budget', 'destination', 'lodging')),
  label text not null check (char_length(label) <= 80),
  created_by_id int not null references fap.members,
  week_start date,
  -- Budget par personne, prix total d'un logement, ou forfait 6 jours d'une station.
  amount int,
  url text,
  note text
);
create index on fap.trip_options (trip_id);
create index on fap.trip_options (created_by_id);

create table fap.trip_votes (
  option_id int not null references fap.trip_options on delete cascade,
  member_id int not null references fap.members,
  primary key (option_id, member_id)
);
create index on fap.trip_votes (member_id);

create table fap.trip_cars (
  id int generated always as identity primary key,
  trip_id int not null references fap.trips on delete cascade,
  driver_id int not null references fap.members,
  -- Places passagers, sans compter le conducteur.
  seats int not null,
  unique (trip_id, driver_id)
);
create index on fap.trip_cars (driver_id);

create table fap.trip_seats (
  car_id int not null references fap.trip_cars on delete cascade,
  member_id int not null references fap.members,
  primary key (car_id, member_id)
);
create index on fap.trip_seats (member_id);

create table fap.trip_tasks (
  id int generated always as identity primary key,
  trip_id int not null references fap.trips on delete cascade,
  label text not null check (char_length(label) <= 100),
  assignee_id int references fap.members,
  due_date date,
  done boolean not null default false
);
create index on fap.trip_tasks (trip_id);
create index on fap.trip_tasks (assignee_id);

-- Les commandements : pas d'historique, seule la liste actuelle existe.
create table fap.rules (
  id int generated always as identity primary key,
  text text not null check (char_length(text) <= 140),
  position int not null
);

-- Un cadeau acheté pour un membre (qui ne doit rien en voir), que les autres remboursent.
create table fap.gift_pots (
  id int generated always as identity primary key,
  for_member_id int not null references fap.members,
  title text not null check (char_length(title) <= 80),
  buyer_id int not null references fap.members,
  amount int not null,
  created_at timestamptz not null,
  closed boolean not null default false
);
create index on fap.gift_pots (for_member_id);
create index on fap.gift_pots (buyer_id);

create table fap.gift_shares (
  pot_id int not null references fap.gift_pots on delete cascade,
  member_id int not null references fap.members,
  paid boolean not null default false,
  primary key (pot_id, member_id)
);
create index on fap.gift_shares (member_id);

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'fap' loop
    execute format('alter table fap.%I enable row level security', t);
  end loop;
end $$;
