-- ReseñaTap v2 · plataforma SaaS multiempresa
-- Roles: ADMINISTRADOR_GENERAL y EMPRESA. Aislamiento por empresa con RLS en todas las tablas.
-- Migra la empresa y el administrador de la versión 1 y se detiene si hubiera diseños o reseñas que perder.
begin;

create extension if not exists vector with schema extensions;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ───────────────────────── 0. Datos de la versión 1 ─────────────────────────

do $$ begin
  if to_regclass('public.designs') is not null and (select count(*) from public.designs) > 0 then
    raise exception 'Hay diseños en el esquema v1: expórtalos antes de migrar.';
  end if;
  if to_regclass('public.reviews') is not null
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'reviews' and column_name = 'company_id')
     and (select count(*) from public.reviews) > 0 then
    raise exception 'Hay reseñas en el esquema v1: expórtalas antes de migrar.';
  end if;
end $$;

create temp table _v1_companies as select * from public.companies;
create temp table _v1_profiles as select * from public.profiles;

drop table if exists public.reviews cascade;
drop table if exists public.designs cascade;
drop table if exists public.profiles cascade;
drop table if exists public.companies cascade;
drop function if exists public.get_public_company(text);
drop function if exists public.submit_review(text, int, text, text);
drop function if exists public.mark_went_to_google(uuid);
drop function if exists public.match_reviews(uuid, extensions.vector, int);
drop function if exists public.is_admin();
drop function if exists public.my_company_id();

-- ───────────────────────── 1. Tablas ─────────────────────────

create table public.profiles (
  user_id    uuid primary key references auth.users on delete cascade,
  role       text not null check (role in ('ADMINISTRADOR_GENERAL', 'EMPRESA')),
  status     text not null default 'active' check (status in ('active', 'suspended')),
  email      text,
  full_name  text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.companies (
  id                 uuid primary key default gen_random_uuid(),
  business_name      text not null check (char_length(business_name) between 1 and 120),
  legal_name         text check (char_length(legal_name) <= 160),
  tax_id             text check (char_length(tax_id) <= 40),
  industry           text not null default 'other',
  email              text check (char_length(email) <= 160),
  phone              text check (char_length(phone) <= 40),
  address            text check (char_length(address) <= 200),
  city               text check (char_length(city) <= 80),
  country            text check (char_length(country) <= 80),
  logo_url           text,
  maps_url           text check (maps_url is null or maps_url ~* '^https://'),
  review_url         text check (review_url is null or review_url = '' or review_url ~* '^https://'),
  google_location_id text,
  primary_color      text not null default '#4f46e5' check (primary_color ~* '^#[0-9a-f]{6}$'),
  secondary_color    text not null default '#0f172a' check (secondary_color ~* '^#[0-9a-f]{6}$'),
  status             text not null default 'active' check (status in ('active', 'suspended')),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table public.company_users (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  user_id    uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  unique (company_id, user_id)
);
create index company_users_user_idx on public.company_users (user_id);

create table public.company_locations (
  id                 uuid primary key default gen_random_uuid(),
  company_id         uuid not null references public.companies on delete cascade,
  location_name      text not null check (char_length(location_name) between 1 and 120),
  google_location_id text,
  maps_url           text check (maps_url is null or maps_url ~* '^https://'),
  review_url         text check (review_url is null or review_url ~* '^https://'),
  created_at         timestamptz not null default now()
);
create index company_locations_company_idx on public.company_locations (company_id);

create table public.review_links (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references public.companies on delete cascade,
  location_id     uuid references public.company_locations on delete cascade,
  slug            text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 10) check (slug ~ '^[a-z0-9-]{6,40}$'),
  destination_url text not null check (destination_url ~* '^https://'),
  is_active       boolean not null default true,
  created_at      timestamptz not null default now()
);
create index review_links_company_idx on public.review_links (company_id);

create table public.qr_codes (
  id             text primary key,
  company_id     uuid not null references public.companies on delete cascade,
  review_link_id uuid references public.review_links on delete set null,
  location_id    uuid references public.company_locations on delete set null,
  name           text not null default '',
  qr_content     text not null default '',
  status         text not null default 'draft' check (status in ('draft', 'active', 'archived')),
  design_data    jsonb not null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index qr_codes_company_idx on public.qr_codes (company_id);

create table public.nfc_tags (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null references public.companies on delete cascade,
  review_link_id uuid not null references public.review_links on delete cascade,
  qr_code_id     text references public.qr_codes on delete set null,
  tag_identifier text check (char_length(tag_identifier) <= 80),
  status         text not null default 'pending' check (status in ('pending', 'programmed', 'disabled')),
  created_at     timestamptz not null default now()
);
create unique index nfc_tags_identifier_uq on public.nfc_tags (company_id, tag_identifier) where tag_identifier is not null;
create index nfc_tags_company_idx on public.nfc_tags (company_id);

create table public.scan_events (
  id             bigint generated always as identity primary key,
  company_id     uuid not null references public.companies on delete cascade,
  review_link_id uuid references public.review_links on delete cascade,
  event_type     text not null check (event_type in ('qr', 'nfc', 'link')),
  device         text,
  created_at     timestamptz not null default now()
);
create index scan_events_company_date_idx on public.scan_events (company_id, created_at desc);
create index scan_events_link_idx on public.scan_events (review_link_id, created_at desc);

create table public.google_connections (
  id                       uuid primary key default gen_random_uuid(),
  company_id               uuid not null unique references public.companies on delete cascade,
  google_account_reference text,
  connection_status        text not null default 'pending' check (connection_status in ('pending', 'connected', 'revoked', 'error')),
  last_sync_at             timestamptz,
  last_error               text,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);

-- Tokens OAuth: fuera del esquema expuesto, cifrados por la Edge Function y sin acceso desde el navegador.
create table private.google_tokens (
  company_id   uuid primary key references public.companies on delete cascade,
  token_cipher text not null,
  updated_at   timestamptz not null default now()
);
alter table private.google_tokens enable row level security;

-- Caché temporal de Google Business Profile: máximo 30 días (política de Google), sin copias permanentes.
create table public.google_review_cache (
  id                 uuid primary key default gen_random_uuid(),
  company_id         uuid not null references public.companies on delete cascade,
  location_id        uuid not null references public.company_locations on delete cascade,
  google_review_id   text not null,
  rating             smallint not null check (rating between 1 and 5),
  comment            text,
  reviewer_name      text,
  reply_comment      text,
  reply_at           timestamptz,
  published_at       timestamptz,
  google_updated_at  timestamptz,
  fetched_at         timestamptz not null default now(),
  expires_at         timestamptz not null default (now() + interval '30 days'),
  unique (location_id, google_review_id),
  check (expires_at <= fetched_at + interval '30 days')
);
create index google_review_cache_company_idx on public.google_review_cache (company_id, published_at desc);
create index google_review_cache_expiry_idx on public.google_review_cache (expires_at);

create table public.google_location_summary (
  location_id   uuid primary key references public.company_locations on delete cascade,
  company_id    uuid not null references public.companies on delete cascade,
  average_rating numeric(3, 2),
  total_reviews int,
  fetched_at    timestamptz not null default now(),
  expires_at    timestamptz not null default (now() + interval '30 days'),
  check (expires_at <= fetched_at + interval '30 days')
);

-- Comentarios de primera parte (con consentimiento del cliente).
create table public.first_party_feedback (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null references public.companies on delete cascade,
  review_link_id uuid references public.review_links on delete set null,
  rating         smallint not null check (rating between 1 and 5),
  comment        text not null default '' check (char_length(comment) <= 2000),
  customer_name  text check (char_length(customer_name) <= 80),
  source         text not null default 'form' check (source in ('form', 'manual', 'import')),
  consent_status text not null default 'granted' check (consent_status in ('granted', 'revoked')),
  indexed_at     timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index first_party_feedback_company_idx on public.first_party_feedback (company_id, created_at desc);

create table public.company_documents (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  title      text not null check (char_length(title) between 1 and 160),
  content    text not null check (char_length(content) between 1 and 60000),
  indexed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index company_documents_company_idx on public.company_documents (company_id);

create table public.review_embeddings (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies on delete cascade,
  feedback_id uuid references public.first_party_feedback on delete cascade,
  document_id uuid references public.company_documents on delete cascade,
  chunk_index int not null default 0,
  content     text not null,
  embedding   extensions.vector(768) not null,
  model_name  text not null,
  created_at  timestamptz not null default now(),
  check (num_nonnulls(feedback_id, document_id) = 1)
);
create index review_embeddings_company_idx on public.review_embeddings (company_id);
create index review_embeddings_feedback_idx on public.review_embeddings (feedback_id);
create index review_embeddings_document_idx on public.review_embeddings (document_id);
create index review_embeddings_hnsw_idx on public.review_embeddings using hnsw (embedding extensions.vector_cosine_ops);

create table public.chat_sessions (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  user_id    uuid not null references auth.users on delete cascade,
  title      text not null default 'Nueva conversación',
  created_at timestamptz not null default now(),
  unique (id, company_id)
);
create index chat_sessions_user_idx on public.chat_sessions (user_id, created_at desc);

create table public.chat_messages (
  id         uuid primary key default gen_random_uuid(),
  session_id uuid not null,
  company_id uuid not null,
  role       text not null check (role in ('user', 'assistant')),
  content    text not null,
  sources    jsonb,
  created_at timestamptz not null default now(),
  foreign key (session_id, company_id) references public.chat_sessions (id, company_id) on delete cascade
);
create index chat_messages_session_idx on public.chat_messages (session_id, created_at);

create table public.audit_logs (
  id            bigint generated always as identity primary key,
  actor_user_id uuid,
  company_id    uuid,
  action        text not null,
  entity        text,
  entity_id     text,
  details       jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now()
);
create index audit_logs_date_idx on public.audit_logs (created_at desc);
create index audit_logs_company_idx on public.audit_logs (company_id, created_at desc);

-- ───────────────────────── 2. Migración de datos v1 ─────────────────────────

insert into public.companies (id, business_name, industry, review_url, primary_color, secondary_color, status, created_at)
select id, name, type, case when trim(google_link) ~* '^https://' then trim(google_link) end, primary_color, secondary_color,
       case when active then 'active' else 'suspended' end, created_at
from _v1_companies;

insert into public.profiles (user_id, role, email, created_at)
select user_id, case when role = 'admin' then 'ADMINISTRADOR_GENERAL' else 'EMPRESA' end, email, created_at
from _v1_profiles;

insert into public.company_users (company_id, user_id)
select company_id, user_id from _v1_profiles
where role = 'company' and company_id in (select id from public.companies);

drop table _v1_companies;
drop table _v1_profiles;

-- ───────────────────────── 3. Funciones de autorización ─────────────────────────

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles
                 where user_id = auth.uid() and role = 'ADMINISTRADOR_GENERAL' and status = 'active');
$$;

-- Pertenece a la empresa, con usuario activo y empresa activa.
create or replace function public.is_member(p_company uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.company_users cu
    join public.profiles p on p.user_id = cu.user_id
    join public.companies c on c.id = cu.company_id
    where cu.user_id = auth.uid() and cu.company_id = p_company
      and p.role = 'EMPRESA' and p.status = 'active' and c.status = 'active');
$$;

create or replace function public.can_access(p_company uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or public.is_member(p_company);
$$;

-- Estado de la cuenta que inicia sesión (permite mostrar "suspendida" en lugar de un error genérico).
create or replace function public.my_account_state()
returns table (role text, status text, company_id uuid, company_name text, company_status text)
language sql stable security definer set search_path = public as $$
  select p.role, p.status, cu.company_id, c.business_name, c.status
  from public.profiles p
  left join lateral (select * from public.company_users x where x.user_id = p.user_id order by x.created_at limit 1) cu on true
  left join public.companies c on c.id = cu.company_id
  where p.user_id = auth.uid();
$$;

-- ───────────────────────── 4. Triggers de integridad ─────────────────────────

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

create trigger trg_touch_profiles  before update on public.profiles  for each row execute function public.touch_updated_at();
create trigger trg_touch_companies before update on public.companies for each row execute function public.touch_updated_at();
create trigger trg_touch_qr_codes  before update on public.qr_codes  for each row execute function public.touch_updated_at();
create trigger trg_touch_feedback  before update on public.first_party_feedback for each row execute function public.touch_updated_at();
create trigger trg_touch_documents before update on public.company_documents    for each row execute function public.touch_updated_at();
create trigger trg_touch_gconn     before update on public.google_connections   for each row execute function public.touch_updated_at();

-- Una empresa no puede cambiar su propio estado ni datos fiscales/Google: solo el administrador.
create or replace function public.protect_company_fields() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() and auth.uid() is not null then
    new.status := old.status;
    new.legal_name := old.legal_name;
    new.tax_id := old.tax_id;
    new.maps_url := old.maps_url;
    new.review_url := old.review_url;
    new.google_location_id := old.google_location_id;
  end if;
  return new;
end $$;
create trigger trg_protect_company before update on public.companies for each row execute function public.protect_company_fields();

-- Al registrar una empresa con enlace de reseñas se crea su ubicación principal y su enlace de redirección.
create or replace function public.company_after_insert() returns trigger language plpgsql security definer set search_path = public as $$
declare v_loc uuid;
begin
  if coalesce(trim(new.review_url), '') ~* '^https://' then
    insert into public.company_locations (company_id, location_name, google_location_id, maps_url, review_url)
    values (new.id, 'Principal', nullif(new.google_location_id, ''), nullif(new.maps_url, ''), trim(new.review_url))
    returning id into v_loc;
    insert into public.review_links (company_id, location_id, destination_url) values (new.id, v_loc, trim(new.review_url));
  end if;
  return null;
end $$;
create trigger trg_company_after_insert after insert on public.companies for each row execute function public.company_after_insert();

-- Los vectores solo pueden pertenecer a la misma empresa que su fuente.
create or replace function public.check_embedding_company() returns trigger language plpgsql as $$
declare v_company uuid;
begin
  if new.feedback_id is not null then
    select company_id into v_company from public.first_party_feedback where id = new.feedback_id;
  else
    select company_id into v_company from public.company_documents where id = new.document_id;
  end if;
  if v_company is distinct from new.company_id then
    raise exception 'El vector no pertenece a la empresa de su fuente.' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger trg_check_embedding before insert or update on public.review_embeddings for each row execute function public.check_embedding_company();

-- Si cambia el contenido de un comentario o se revoca el consentimiento, se eliminan sus vectores.
create or replace function public.feedback_before_update() returns trigger language plpgsql as $$
begin
  if new.comment is distinct from old.comment or new.rating is distinct from old.rating or new.consent_status is distinct from old.consent_status then
    new.indexed_at := null;
  end if;
  return new;
end $$;
create trigger trg_feedback_before_update before update on public.first_party_feedback for each row execute function public.feedback_before_update();

create or replace function public.feedback_after_update() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.comment is distinct from old.comment or new.rating is distinct from old.rating or new.consent_status is distinct from old.consent_status then
    delete from public.review_embeddings where feedback_id = new.id;
  end if;
  return null;
end $$;
create trigger trg_feedback_after_update after update on public.first_party_feedback for each row execute function public.feedback_after_update();

create or replace function public.document_before_update() returns trigger language plpgsql as $$
begin
  if new.content is distinct from old.content or new.title is distinct from old.title then new.indexed_at := null; end if;
  return new;
end $$;
create trigger trg_document_before_update before update on public.company_documents for each row execute function public.document_before_update();

create or replace function public.document_after_update() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.content is distinct from old.content or new.title is distinct from old.title then
    delete from public.review_embeddings where document_id = new.id;
  end if;
  return null;
end $$;
create trigger trg_document_after_update after update on public.company_documents for each row execute function public.document_after_update();

-- Auditoría de cambios hechos por usuarios (las Edge Functions registran las suyas).
create or replace function public.log_audit() returns trigger language plpgsql security definer set search_path = public as $$
declare v jsonb; v_company uuid;
begin
  if auth.uid() is null then return null; end if;
  if tg_op = 'DELETE' then v := to_jsonb(old); else v := to_jsonb(new); end if;
  v_company := case when tg_table_name = 'companies' then (v ->> 'id')::uuid else nullif(v ->> 'company_id', '')::uuid end;
  insert into public.audit_logs (actor_user_id, company_id, action, entity, entity_id, details)
  values (auth.uid(), v_company, lower(tg_op) || ':' || tg_table_name, tg_table_name, v ->> 'id',
          case when tg_table_name = 'companies' then jsonb_build_object('name', v ->> 'business_name', 'status', v ->> 'status') else '{}'::jsonb end);
  return null;
end $$;
create trigger trg_audit_companies after insert or update or delete on public.companies         for each row execute function public.log_audit();
create trigger trg_audit_locations after insert or update or delete on public.company_locations for each row execute function public.log_audit();
create trigger trg_audit_links     after insert or update or delete on public.review_links       for each row execute function public.log_audit();
create trigger trg_audit_nfc       after insert or update or delete on public.nfc_tags           for each row execute function public.log_audit();
create trigger trg_audit_qr        after insert or delete           on public.qr_codes           for each row execute function public.log_audit();
create trigger trg_audit_docs      after insert or delete           on public.company_documents  for each row execute function public.log_audit();

-- ───────────────────────── 5. Seguridad por filas (RLS) ─────────────────────────

alter table public.profiles               enable row level security;
alter table public.companies              enable row level security;
alter table public.company_users          enable row level security;
alter table public.company_locations      enable row level security;
alter table public.review_links           enable row level security;
alter table public.qr_codes               enable row level security;
alter table public.nfc_tags               enable row level security;
alter table public.scan_events            enable row level security;
alter table public.google_connections     enable row level security;
alter table public.google_review_cache    enable row level security;
alter table public.google_location_summary enable row level security;
alter table public.first_party_feedback   enable row level security;
alter table public.company_documents      enable row level security;
alter table public.review_embeddings      enable row level security;
alter table public.chat_sessions          enable row level security;
alter table public.chat_messages          enable row level security;
alter table public.audit_logs             enable row level security;

-- profiles: cada usuario ve el suyo; el administrador ve todos. Se escriben solo desde Edge Functions.
create policy profiles_select on public.profiles for select to authenticated using (user_id = auth.uid() or public.is_admin());

-- companies: el administrador gestiona todo; la empresa ve y edita (campos limitados) la suya.
create policy companies_select on public.companies for select to authenticated using (public.can_access(id));
create policy companies_insert on public.companies for insert to authenticated with check (public.is_admin());
create policy companies_update on public.companies for update to authenticated using (public.can_access(id)) with check (public.can_access(id));
create policy companies_delete on public.companies for delete to authenticated using (public.is_admin());

-- company_users: lectura para administrador y miembros; escritura solo vía Edge Function.
create policy company_users_select on public.company_users for select to authenticated using (public.can_access(company_id));

-- Ubicaciones, enlaces, carteles y etiquetas NFC: la empresa los consulta; el administrador los gestiona.
create policy locations_select on public.company_locations for select to authenticated using (public.can_access(company_id));
create policy locations_insert on public.company_locations for insert to authenticated with check (public.is_admin());
create policy locations_update on public.company_locations for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy locations_delete on public.company_locations for delete to authenticated using (public.is_admin());

create policy links_select on public.review_links for select to authenticated using (public.can_access(company_id));
create policy links_insert on public.review_links for insert to authenticated with check (public.is_admin());
create policy links_update on public.review_links for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy links_delete on public.review_links for delete to authenticated using (public.is_admin());

create policy qr_select on public.qr_codes for select to authenticated using (public.can_access(company_id));
create policy qr_insert on public.qr_codes for insert to authenticated with check (public.is_admin());
create policy qr_update on public.qr_codes for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy qr_delete on public.qr_codes for delete to authenticated using (public.is_admin());

create policy nfc_select on public.nfc_tags for select to authenticated using (public.can_access(company_id));
create policy nfc_insert on public.nfc_tags for insert to authenticated with check (public.is_admin());
create policy nfc_update on public.nfc_tags for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy nfc_delete on public.nfc_tags for delete to authenticated using (public.is_admin());

-- Escaneos y conexión con Google: solo lectura (los escribe el servidor).
create policy scans_select on public.scan_events for select to authenticated using (public.can_access(company_id));
create policy gconn_select on public.google_connections for select to authenticated using (public.can_access(company_id));

-- Caché de Google: únicamente la propia empresa, y solo mientras no haya caducado. El administrador de la plataforma no accede al contenido.
create policy gcache_select on public.google_review_cache for select to authenticated using (public.is_member(company_id) and expires_at > now());
create policy gsummary_select on public.google_location_summary for select to authenticated using (public.can_access(company_id) and expires_at > now());

-- Comentarios de primera parte.
create policy feedback_select on public.first_party_feedback for select to authenticated using (public.can_access(company_id));
create policy feedback_insert on public.first_party_feedback for insert to authenticated
  with check (public.can_access(company_id) and source = 'manual' and consent_status = 'granted');
create policy feedback_delete on public.first_party_feedback for delete to authenticated using (public.can_access(company_id));

-- Documentos propios.
create policy documents_select on public.company_documents for select to authenticated using (public.can_access(company_id));
create policy documents_insert on public.company_documents for insert to authenticated with check (public.can_access(company_id));
create policy documents_update on public.company_documents for update to authenticated using (public.can_access(company_id)) with check (public.can_access(company_id));
create policy documents_delete on public.company_documents for delete to authenticated using (public.can_access(company_id));

-- Vectores: lectura acotada a la empresa; solo el servidor los escribe.
create policy embeddings_select on public.review_embeddings for select to authenticated using (public.can_access(company_id));

-- Conversaciones: cada usuario ve solo las suyas dentro de empresas a las que tiene acceso.
create policy chat_sessions_select on public.chat_sessions for select to authenticated using (user_id = auth.uid() and public.can_access(company_id));
create policy chat_sessions_insert on public.chat_sessions for insert to authenticated with check (user_id = auth.uid() and public.can_access(company_id));
create policy chat_sessions_delete on public.chat_sessions for delete to authenticated using (user_id = auth.uid() and public.can_access(company_id));
create policy chat_messages_select on public.chat_messages for select to authenticated
  using (public.can_access(company_id) and exists (select 1 from public.chat_sessions s where s.id = session_id and s.user_id = auth.uid()));

-- Auditoría: solo el administrador general.
create policy audit_select on public.audit_logs for select to authenticated using (public.is_admin());

-- ───────────────────────── 6. Funciones públicas y de servidor ─────────────────────────

-- Datos mínimos para mostrar el formulario público de comentarios.
create or replace function public.get_feedback_form(p_slug text)
returns table (company_name text, logo_url text, primary_color text, review_url text)
language sql stable security definer set search_path = public as $$
  select c.business_name, c.logo_url, c.primary_color, l.destination_url
  from public.review_links l join public.companies c on c.id = l.company_id
  where l.slug = p_slug and l.is_active and c.status = 'active';
$$;

create or replace function public.submit_feedback(p_slug text, p_rating int, p_comment text, p_name text, p_consent boolean)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_link public.review_links; v_id uuid;
begin
  if p_consent is distinct from true then raise exception 'Debes aceptar el tratamiento de tu comentario para enviarlo.'; end if;
  select l.* into v_link from public.review_links l join public.companies c on c.id = l.company_id
   where l.slug = p_slug and l.is_active and c.status = 'active';
  if v_link.id is null then raise exception 'Enlace no disponible'; end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then raise exception 'Puntuación inválida'; end if;
  if (select count(*) from public.first_party_feedback where company_id = v_link.company_id and created_at > now() - interval '10 minutes') >= 30 then
    raise exception 'Demasiados comentarios en poco tiempo. Inténtalo más tarde.';
  end if;
  insert into public.first_party_feedback (company_id, review_link_id, rating, comment, customer_name, source, consent_status)
  values (v_link.company_id, v_link.id, p_rating, left(coalesce(trim(p_comment), ''), 2000), nullif(left(trim(coalesce(p_name, '')), 80), ''), 'form', 'granted')
  returning id into v_id;
  return v_id;
end $$;

-- Búsqueda semántica restringida a una empresa. SECURITY INVOKER: la RLS impide ver vectores ajenos aunque se pase otro p_company.
create or replace function public.match_review_embeddings(p_company uuid, p_query extensions.vector(768), p_count int default 12)
returns table (id uuid, source text, source_id uuid, content text, similarity float, created_at timestamptz)
language sql stable security invoker set search_path = public, extensions as $$
  select e.id,
         case when e.feedback_id is not null then 'feedback' else 'document' end,
         coalesce(e.feedback_id, e.document_id),
         e.content,
         1 - (e.embedding <=> p_query),
         e.created_at
  from public.review_embeddings e
  where e.company_id = p_company
  order by e.embedding <=> p_query
  limit least(greatest(p_count, 1), 30);
$$;
do $$ begin
  alter function public.match_review_embeddings(uuid, extensions.vector, int) set hnsw.iterative_scan = 'relaxed_order';
exception when others then null;
end $$;

-- Tokens de Google (solo service_role).
create or replace function public.store_google_token(p_company uuid, p_cipher text) returns void
language sql security definer set search_path = private, public as $$
  insert into private.google_tokens (company_id, token_cipher) values (p_company, p_cipher)
  on conflict (company_id) do update set token_cipher = excluded.token_cipher, updated_at = now();
$$;
create or replace function public.get_google_token(p_company uuid) returns text
language sql stable security definer set search_path = private, public as $$
  select token_cipher from private.google_tokens where company_id = p_company;
$$;
create or replace function public.delete_google_token(p_company uuid) returns void
language sql security definer set search_path = private, public as $$
  delete from private.google_tokens where company_id = p_company;
$$;

create or replace function public.purge_expired_google_cache() returns void
language sql security definer set search_path = public as $$
  delete from public.google_review_cache where expires_at <= now();
  delete from public.google_location_summary where expires_at <= now();
$$;

do $$ begin
  begin
    create extension if not exists pg_cron;
    perform cron.schedule('purge-google-cache', '17 * * * *', 'select public.purge_expired_google_cache()');
  exception when others then
    raise notice 'pg_cron no disponible (%): la caché de Google también se purga en cada sincronización.', sqlerrm;
  end;
end $$;

-- ───────────────────────── 7. Estadísticas ─────────────────────────

create or replace function public.admin_dashboard_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  select jsonb_build_object(
    'companies_total',     (select count(*) from public.companies),
    'companies_active',    (select count(*) from public.companies where status = 'active'),
    'companies_suspended', (select count(*) from public.companies where status = 'suspended'),
    'posters',             (select count(*) from public.qr_codes),
    'review_links',        (select count(*) from public.review_links where is_active),
    'nfc_tags',            (select count(*) from public.nfc_tags),
    'users',               (select count(*) from public.profiles where role = 'EMPRESA'),
    'feedback_total',      (select count(*) from public.first_party_feedback where consent_status = 'granted'),
    'scans_total',         (select count(*) from public.scan_events),
    'scans_30d',           (select count(*) from public.scan_events where created_at >= now() - interval '30 days'),
    'scans_qr',            (select count(*) from public.scan_events where event_type = 'qr'),
    'scans_nfc',           (select count(*) from public.scan_events where event_type = 'nfc'),
    'google_by_status',    coalesce((select jsonb_object_agg(connection_status, n) from (select connection_status, count(*) n from public.google_connections group by 1) s), '{}'::jsonb),
    'scans_by_day',        coalesce((
        select jsonb_agg(jsonb_build_object('day', to_char(g.d, 'YYYY-MM-DD'), 'qr', coalesce(s.qr, 0), 'nfc', coalesce(s.nfc, 0), 'link', coalesce(s.link, 0)) order by g.d)
        from generate_series((current_date - 29)::timestamp, current_date::timestamp, interval '1 day') g(d)
        left join (select created_at::date d,
                          count(*) filter (where event_type = 'qr') qr, count(*) filter (where event_type = 'nfc') nfc, count(*) filter (where event_type = 'link') link
                   from public.scan_events where created_at >= current_date - 29 group by 1) s on s.d = g.d::date), '[]'::jsonb),
    'companies_by_month',  coalesce((
        select jsonb_agg(jsonb_build_object('month', m, 'n', n) order by m)
        from (select to_char(created_at, 'YYYY-MM') m, count(*) n from public.companies where created_at >= now() - interval '12 months' group by 1) s), '[]'::jsonb),
    'top_companies',       coalesce((
        select jsonb_agg(jsonb_build_object('company_id', company_id, 'name', name, 'scans', n) order by n desc)
        from (select e.company_id, c.business_name name, count(*) n from public.scan_events e join public.companies c on c.id = e.company_id
              where e.created_at >= now() - interval '30 days' group by 1, 2 order by n desc limit 8) s), '[]'::jsonb)
  ) into r;
  return r;
end $$;

create or replace function public.company_dashboard_stats(p_company uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.can_access(p_company) then raise exception 'No autorizado' using errcode = '42501'; end if;
  select jsonb_build_object(
    'scans_total',    (select count(*) from public.scan_events where company_id = p_company),
    'scans_30d',      (select count(*) from public.scan_events where company_id = p_company and created_at >= now() - interval '30 days'),
    'scans_qr',       (select count(*) from public.scan_events where company_id = p_company and event_type = 'qr'),
    'scans_nfc',      (select count(*) from public.scan_events where company_id = p_company and event_type = 'nfc'),
    'scans_by_day',   coalesce((
        select jsonb_agg(jsonb_build_object('day', to_char(g.d, 'YYYY-MM-DD'), 'qr', coalesce(s.qr, 0), 'nfc', coalesce(s.nfc, 0), 'link', coalesce(s.link, 0)) order by g.d)
        from generate_series((current_date - 29)::timestamp, current_date::timestamp, interval '1 day') g(d)
        left join (select created_at::date d,
                          count(*) filter (where event_type = 'qr') qr, count(*) filter (where event_type = 'nfc') nfc, count(*) filter (where event_type = 'link') link
                   from public.scan_events where company_id = p_company and created_at >= current_date - 29 group by 1) s on s.d = g.d::date), '[]'::jsonb),
    'posters',        (select count(*) from public.qr_codes where company_id = p_company),
    'links',          (select count(*) from public.review_links where company_id = p_company and is_active),
    'nfc_tags',       (select count(*) from public.nfc_tags where company_id = p_company),
    'feedback_total', (select count(*) from public.first_party_feedback where company_id = p_company and consent_status = 'granted'),
    'feedback_avg',   (select round(avg(rating)::numeric, 2) from public.first_party_feedback where company_id = p_company and consent_status = 'granted'),
    'feedback_dist',  (select jsonb_build_object('1', count(*) filter (where rating = 1), '2', count(*) filter (where rating = 2), '3', count(*) filter (where rating = 3),
                                                 '4', count(*) filter (where rating = 4), '5', count(*) filter (where rating = 5))
                       from public.first_party_feedback where company_id = p_company and consent_status = 'granted'),
    'sentiment',      (select jsonb_build_object('positive', count(*) filter (where rating >= 4), 'neutral', count(*) filter (where rating = 3), 'negative', count(*) filter (where rating <= 2))
                       from public.first_party_feedback where company_id = p_company and consent_status = 'granted'),
    'feedback_by_week', coalesce((
        select jsonb_agg(jsonb_build_object('week', to_char(w, 'YYYY-MM-DD'), 'avg', a, 'n', n) order by w)
        from (select date_trunc('week', created_at)::date w, round(avg(rating)::numeric, 2) a, count(*) n
              from public.first_party_feedback where company_id = p_company and consent_status = 'granted' and created_at >= now() - interval '12 weeks' group by 1) s), '[]'::jsonb),
    'google', coalesce((select jsonb_build_object('status', connection_status, 'last_sync_at', last_sync_at, 'last_error', last_error)
                        from public.google_connections where company_id = p_company), jsonb_build_object('status', 'not_configured'))
  ) into r;
  return r;
end $$;

-- ───────────────────────── 8. Almacenamiento de logotipos ─────────────────────────

do $$ begin
  if to_regnamespace('storage') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('logos', 'logos', true, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
    on conflict (id) do nothing;
    execute 'drop policy if exists logos_insert on storage.objects';
    execute 'drop policy if exists logos_delete on storage.objects';
    execute $p$create policy logos_insert on storage.objects for insert to authenticated
      with check (bucket_id = 'logos' and public.can_access(((storage.foldername(name))[1])::uuid))$p$;
    execute $p$create policy logos_delete on storage.objects for delete to authenticated
      using (bucket_id = 'logos' and public.can_access(((storage.foldername(name))[1])::uuid))$p$;
  end if;
end $$;

-- ───────────────────────── 9. Permisos ─────────────────────────

revoke all on all tables in schema public from anon;
revoke all on all functions in schema public from public, anon;

grant execute on function public.is_admin(), public.is_member(uuid), public.can_access(uuid), public.my_account_state(),
                          public.admin_dashboard_stats(), public.company_dashboard_stats(uuid),
                          public.match_review_embeddings(uuid, extensions.vector, int) to authenticated;
grant execute on function public.get_feedback_form(text), public.submit_feedback(text, int, text, text, boolean) to anon, authenticated;

revoke all on function public.store_google_token(uuid, text), public.get_google_token(uuid), public.delete_google_token(uuid),
                       public.purge_expired_google_cache() from public, anon, authenticated;
grant execute on function public.store_google_token(uuid, text), public.get_google_token(uuid), public.delete_google_token(uuid),
                          public.purge_expired_google_cache() to service_role;

notify pgrst, 'reload schema';

commit;
