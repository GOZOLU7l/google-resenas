-- ReseñaTap · esquema inicial
-- Ejecuta este archivo completo en Supabase → SQL Editor (o con `npx supabase db push`).
-- Es re-ejecutable: puedes correrlo varias veces sin errores ni pérdida de datos.

create extension if not exists vector with schema extensions;

-- ───────────────────────── Tablas ─────────────────────────

create table if not exists public.companies (
  id              uuid primary key default gen_random_uuid(),
  slug            text not null unique check (slug ~ '^[a-z0-9-]{3,60}$'),
  name            text not null check (char_length(name) between 1 and 80),
  type            text not null default 'restaurant',
  google_link     text not null default '',
  logo            text,
  primary_color   text not null default '#4f46e5',
  secondary_color text not null default '#0f172a',
  active          boolean not null default true,
  created_at      timestamptz not null default now()
);

create table if not exists public.profiles (
  user_id    uuid primary key references auth.users on delete cascade,
  role       text not null check (role in ('admin', 'company')),
  company_id uuid references public.companies on delete cascade,
  email      text,
  created_at timestamptz not null default now(),
  check (role = 'admin' or company_id is not null)
);
create index if not exists profiles_company_idx on public.profiles (company_id);

create table if not exists public.designs (
  id         text primary key,
  company_id uuid not null references public.companies on delete cascade,
  name       text not null default '',
  data       jsonb not null,
  updated_at timestamptz not null default now()
);
create index if not exists designs_company_idx on public.designs (company_id);

create table if not exists public.reviews (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null references public.companies on delete cascade,
  rating         smallint not null check (rating between 1 and 5),
  comment        text not null default '' check (char_length(comment) <= 2000),
  customer_name  text check (char_length(customer_name) <= 80),
  source         text not null default 'form' check (source in ('form', 'admin')),
  went_to_google boolean not null default false,
  embedding      extensions.vector(768),
  created_at     timestamptz not null default now()
);
create index if not exists reviews_company_date_idx on public.reviews (company_id, created_at desc);
create index if not exists reviews_embedding_idx on public.reviews using hnsw (embedding extensions.vector_cosine_ops);

-- ───────────────────────── Funciones auxiliares ─────────────────────────

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where user_id = auth.uid() and role = 'admin');
$$;

create or replace function public.my_company_id() returns uuid
language sql stable security definer set search_path = public as $$
  select company_id from profiles where user_id = auth.uid();
$$;

-- ───────────────────────── Seguridad por filas (RLS) ─────────────────────────

alter table public.companies enable row level security;
alter table public.profiles  enable row level security;
alter table public.designs   enable row level security;
alter table public.reviews   enable row level security;

-- Empresas: el admin gestiona todo; cada empresa solo ve la suya.
drop policy if exists companies_select on public.companies;
create policy companies_select on public.companies for select to authenticated
  using (public.is_admin() or id = public.my_company_id());
drop policy if exists companies_admin_write on public.companies;
create policy companies_admin_write on public.companies for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Perfiles: cada usuario ve el suyo; el admin ve todos. Se escriben solo desde la función admin-users.
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- Diseños (carteles): los gestiona el admin; la empresa puede verlos.
drop policy if exists designs_select on public.designs;
create policy designs_select on public.designs for select to authenticated
  using (public.is_admin() or company_id = public.my_company_id());
drop policy if exists designs_admin_write on public.designs;
create policy designs_admin_write on public.designs for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Reseñas: la empresa ve las suyas; el admin gestiona todas.
-- Los clientes (anónimos) NO tienen acceso directo: envían reseñas solo vía submit_review().
drop policy if exists reviews_select on public.reviews;
create policy reviews_select on public.reviews for select to authenticated
  using (public.is_admin() or company_id = public.my_company_id());
drop policy if exists reviews_admin_write on public.reviews;
create policy reviews_admin_write on public.reviews for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ───────────────────────── Funciones públicas (formulario de reseña) ─────────────────────────

create or replace function public.get_public_company(p_slug text)
returns table (id uuid, name text, type text, logo text, google_link text, primary_color text)
language sql stable security definer set search_path = public as $$
  select c.id, c.name, c.type, c.logo, c.google_link, c.primary_color
  from companies c where c.slug = p_slug and c.active;
$$;

create or replace function public.submit_review(p_slug text, p_rating int, p_comment text, p_name text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_company uuid;
  v_id uuid;
begin
  select id into v_company from companies where slug = p_slug and active;
  if v_company is null then raise exception 'Empresa no encontrada'; end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then raise exception 'Puntuación inválida'; end if;
  -- Freno básico contra spam: máximo 30 reseñas por empresa cada 10 minutos.
  if (select count(*) from reviews where company_id = v_company and created_at > now() - interval '10 minutes') >= 30 then
    raise exception 'Demasiadas reseñas en poco tiempo. Inténtalo más tarde.';
  end if;
  insert into reviews (company_id, rating, comment, customer_name, source)
  values (v_company, p_rating, left(coalesce(trim(p_comment), ''), 2000), nullif(left(trim(coalesce(p_name, '')), 80), ''), 'form')
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.mark_went_to_google(p_review uuid)
returns void
language sql security definer set search_path = public as $$
  update reviews set went_to_google = true
  where id = p_review and created_at > now() - interval '1 hour';
$$;

revoke all on function public.get_public_company(text) from public;
revoke all on function public.submit_review(text, int, text, text) from public;
revoke all on function public.mark_went_to_google(uuid) from public;
grant execute on function public.get_public_company(text) to anon, authenticated;
grant execute on function public.submit_review(text, int, text, text) to anon, authenticated;
grant execute on function public.mark_went_to_google(uuid) to anon, authenticated;

-- ───────────────────────── Búsqueda vectorial (solo servidor) ─────────────────────────

create or replace function public.match_reviews(p_company uuid, p_query extensions.vector(768), p_count int default 12)
returns table (id uuid, rating smallint, comment text, customer_name text, created_at timestamptz, similarity float)
language sql stable set search_path = public, extensions as $$
  select r.id, r.rating, r.comment, r.customer_name, r.created_at, 1 - (r.embedding <=> p_query) as similarity
  from reviews r
  where r.company_id = p_company and r.embedding is not null
  order by r.embedding <=> p_query
  limit least(p_count, 50);
$$;

revoke all on function public.match_reviews(uuid, extensions.vector, int) from public, anon, authenticated;
grant execute on function public.match_reviews(uuid, extensions.vector, int) to service_role;

-- ───────────────────────── Primer administrador ─────────────────────────
-- 1) Crea tu usuario en Supabase → Authentication → Users → "Add user" (con contraseña).
-- 2) Ejecuta esto cambiando el correo:
--
-- insert into public.profiles (user_id, role, email)
-- select id, 'admin', email from auth.users where email = 'TU-CORREO@ejemplo.com';
