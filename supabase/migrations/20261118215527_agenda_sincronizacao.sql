-- Etapa 4.6 · A cada 15 minutos o Supabase chama a rota de sincronização do painel.
-- O segredo e o endereço do painel são lidos do Vault na hora da chamada; não aparecem no
-- texto do agendamento. Antes, grave o endereço do SEU painel (veja o README):
--   select vault.create_secret('https://seu-painel.vercel.app', 'app_url');

create or replace function private.call_sync()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  secret text;
  app_url text;
  req bigint;
begin
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'sync_secret';
  if secret is null then
    raise exception 'sync_secret não encontrado no Vault';
  end if;
  select decrypted_secret into app_url from vault.decrypted_secrets where name = 'app_url';
  if app_url is null then
    raise exception 'app_url não encontrado no Vault (endereço do painel, ex.: https://seu-painel.vercel.app)';
  end if;
  select net.http_post(
    url := rtrim(app_url, '/') || '/api/sync?days=3',
    headers := jsonb_build_object('Authorization', 'Bearer ' || secret, 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 300000
  ) into req;
  return req;
end;
$$;

revoke execute on function private.call_sync() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'utms-labs-sync';
select cron.schedule('utms-labs-sync', '*/15 * * * *', $$select private.call_sync()$$);
