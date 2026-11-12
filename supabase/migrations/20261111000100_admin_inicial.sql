-- Rol de administrador general para la cuenta inicial (si existe en Authentication → Users).
insert into public.profiles (user_id, role, email)
select id, 'admin', email from auth.users where lower(email) = 'admin@gmail.coom'
on conflict (user_id) do update set role = 'admin', company_id = null;
