-- Socle PostgreSQL autonome : schémas, comptes de l’équipe et identité de la requête.
create schema if not exists fidelia;
create schema if not exists fidelia_private;

-- Comptes de l’équipe (gérants, vendeurs, administrateurs). Connexion par lien e-mail.
create table fidelia.users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email) and char_length(email) between 3 and 254),
  email_confirmed_at timestamptz, created_at timestamptz not null default now()
);
create table fidelia.login_tokens (
  hash text primary key, email text not null, created_at timestamptz not null default now(),
  expires_at timestamptz not null, consumed_at timestamptz
);
create index login_tokens_rate on fidelia.login_tokens(email, created_at desc);

-- L’application ouvre une transaction et déclare l’utilisateur avec set_config('fidelia.user_id', …, true).
create function fidelia_private.uid() returns uuid language sql stable set search_path = '' as $$
  select nullif(current_setting('fidelia.user_id', true), '')::uuid
$$;
