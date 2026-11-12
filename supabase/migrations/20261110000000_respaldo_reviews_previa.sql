-- Si el proyecto ya tenía una tabla "reviews" ajena a la app (sin company_id), se guarda como "reviews_respaldo".
-- No borra datos. Si no existe o ya es la de la app, no hace nada.
do $$ begin
  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'reviews')
     and not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'reviews' and column_name = 'company_id')
     and not exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'reviews_respaldo') then
    alter table public.reviews rename to reviews_respaldo;
  end if;
end $$;
