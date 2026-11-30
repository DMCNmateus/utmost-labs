-- Move a checagem do dono pra um schema fora da API pública (/rest/v1/rpc)
-- e acrescenta os índices das duas chaves estrangeiras que faltavam.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.allowed_emails a
    where a.email = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

revoke execute on function private.is_owner() from public, anon;
grant execute on function private.is_owner() to authenticated;

do $$
declare
  p record;
begin
  for p in
    select tablename, policyname, cmd from pg_policies where schemaname = 'public'
  loop
    if p.cmd = 'SELECT' then
      execute format('alter policy %I on public.%I using ((select private.is_owner()))', p.policyname, p.tablename);
    else
      execute format(
        'alter policy %I on public.%I using ((select private.is_owner())) with check ((select private.is_owner()))',
        p.policyname, p.tablename);
    end if;
  end loop;
end $$;

create index checkout_events_webhook_event_idx on public.checkout_events (webhook_event_id);
create index sales_first_event_idx on public.sales (first_event_id);
