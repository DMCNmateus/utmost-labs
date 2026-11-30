-- Etapa 8 · Histórico de tudo que o painel muda no Meta (ligar/pausar).
-- Só o servidor grava; você lê pelo painel.
create table public.meta_actions (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  actor_email text not null,
  level text not null check (level in ('campaign', 'adset', 'ad')),
  object_id text not null,
  object_name text,
  account_id text,
  action text not null check (action in ('ACTIVE', 'PAUSED')),
  status_before text,
  status_after text,
  ok boolean not null default false,
  error text
);
create index meta_actions_created_idx on public.meta_actions (created_at desc);
create index meta_actions_object_idx on public.meta_actions (object_id);

alter table public.meta_actions enable row level security;
revoke all on public.meta_actions from anon;
create policy owner_read on public.meta_actions for select to authenticated using ((select private.is_owner()));
