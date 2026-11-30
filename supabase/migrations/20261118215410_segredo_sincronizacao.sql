-- Etapa 4.6 · Segredo da sincronização guardado no Vault do Supabase.
-- O valor é gerado aqui dentro e nunca sai do banco: o agendador lê do Vault
-- pra chamar o painel, e o painel confere pelo banco (função abaixo).

create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'sync_secret') then
    perform vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'sync_secret',
      'Segredo da rota /api/sync do painel (Etapa 4.6)'
    );
  end if;
end $$;

-- Confere o segredo recebido pela rota. Só o servidor (service_role) pode chamar.
create or replace function public.check_sync_secret(token text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(length(token) >= 32, false) and exists (
    select 1 from vault.decrypted_secrets s
    where s.name = 'sync_secret' and s.decrypted_secret = token
  );
$$;

revoke execute on function public.check_sync_secret(text) from public, anon, authenticated;
grant execute on function public.check_sync_secret(text) to service_role;
