create table if not exists schema_migrations (
  name text primary key,
  applied_at timestamptz not null default now()
);

create table if not exists viewers (
  sub text primary key,
  email text not null default '',
  name text not null default '',
  app_role text not null default 'member',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists policies (
  id integer primary key default 1,
  zero_data_retention boolean not null default false,
  pii_redaction boolean not null default false,
  local_only boolean not null default false,
  default_keigo text not null default 'polite',
  default_profile text not null default 'slack',
  updated_at timestamptz not null default now(),
  constraint policies_singleton check (id = 1)
);

create table if not exists glossary_terms (
  id text primary key,
  owner_sub text,
  scope text not null default 'personal',
  term text not null,
  aliases text not null default '[]',
  phonetic text not null default '[]',
  definition text not null default '',
  locale text not null default 'any',
  created_at timestamptz not null default now()
);

create table if not exists dictation_history (
  id text primary key,
  owner_sub text not null,
  source_lang text not null,
  target_lang text not null,
  profile text not null,
  raw_text text,
  polished_text text,
  word_count integer not null default 0,
  time_saved_seconds integer not null default 0,
  fillers_removed integer not null default 0,
  pii_redacted integer not null default 0,
  zdr boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists audit_logs (
  id text primary key,
  actor_sub text not null,
  actor_email text not null default '',
  action text not null,
  resource text not null,
  detail text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists router_endpoints (
  id text primary key,
  name text not null,
  kind text not null,
  base_url text not null,
  model text not null default '',
  locality text not null default 'cloud',
  enabled boolean not null default true,
  last_status text not null default 'unknown',
  last_checked_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists sso_config (
  id integer primary key default 1,
  oidc_issuer text not null default '',
  oidc_client_id text not null default '',
  saml_metadata_url text not null default '',
  scim_enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint sso_singleton check (id = 1)
);

create table if not exists scim_users (
  id text primary key,
  user_name text not null,
  display_name text not null default '',
  active boolean not null default true,
  role text not null default 'member',
  created_at timestamptz not null default now()
);

insert into policies (id) values (1) on conflict (id) do nothing;
insert into sso_config (id) values (1) on conflict (id) do nothing;
