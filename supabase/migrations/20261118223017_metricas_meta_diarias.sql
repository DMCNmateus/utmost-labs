-- Métricas do Meta por anúncio e por dia (no fuso da conta de anúncio):
-- impressões, alcance, frequência, cliques no link e todos os eventos do pixel
-- atribuídos ao anúncio (lista completa em "actions", pra métricas personalizadas).
create table public.ad_insights_daily (
  ad_id text not null references public.ads (id) on delete cascade,
  date date not null,                          -- dia no fuso da conta
  account_id text not null references public.ad_accounts (id) on delete cascade,
  spend numeric(14, 4) not null default 0,
  impressions integer,
  reach integer,
  frequency numeric(10, 4),
  link_clicks integer,                         -- inline_link_clicks
  landing_page_views integer,                  -- landing_page_view
  initiate_checkouts integer,                  -- pixel: Initiates Checkout
  purchases integer,                           -- pixel: Purchases
  purchase_value numeric(14, 2),               -- valor das compras informado pelo pixel
  actions jsonb,                               -- todos os eventos: { "action_type": valor }
  synced_at timestamptz not null default now(),
  primary key (ad_id, date)
);
create index ad_insights_daily_date_idx on public.ad_insights_daily (date);
create index ad_insights_daily_account_idx on public.ad_insights_daily (account_id, date);

alter table public.ad_insights_daily enable row level security;
revoke all on public.ad_insights_daily from anon;
create policy owner_read on public.ad_insights_daily for select to authenticated using ((select private.is_owner()));

-- métricas personalizadas que você cria na tela de Campanhas
alter table public.settings add column if not exists custom_metrics jsonb not null default '[]'::jsonb;
